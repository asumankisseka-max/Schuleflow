import { randomBytes } from 'node:crypto';
import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { AppError, recordAuditLog, withTenantScope } from '../../db/repository.ts';
import {
  attendanceCorrections,
  attendanceRecords,
  classesStreams,
  parentAccounts,
  parentStudentLinks,
  staffTeachers,
  studentQrTokens,
  students,
} from '../../db/schema.ts';
import { sha256Hex } from '../../lib/passwordAuth.ts';
import { recordParentAccessEvent } from '../guardians/guardiansRepo.ts';
import { getSchoolModuleSettings } from '../modulesRepo.ts';

export type AttendanceStatus = 'present' | 'late' | 'absent' | 'excused';
export type AttendanceSource = 'qr' | 'manual' | 'offline_sync';

export interface AttendanceSettings {
  mode: 'daily' | 'per_lesson';
  lateAfter: string; // HH:MM e.g. '08:15'
  periods: string[]; // e.g. ['P1','P2','P3','P4','P5','P6']
}

export interface AttendanceActor {
  uid: string;
  email: string;
  name: string;
  role: string;
  staffId?: string;
}

const DEFAULT_ATTENDANCE_SETTINGS: AttendanceSettings = {
  mode: 'daily',
  lateAfter: '08:15',
  periods: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'],
};

export async function getAttendanceSettings(schoolId: string): Promise<AttendanceSettings> {
  const raw = await getSchoolModuleSettings<Partial<AttendanceSettings>>(schoolId, 'attendance');
  return {
    mode: raw?.mode === 'per_lesson' ? 'per_lesson' : 'daily',
    lateAfter:
      typeof raw?.lateAfter === 'string' && /^\d{2}:\d{2}$/.test(raw.lateAfter)
        ? raw.lateAfter
        : DEFAULT_ATTENDANCE_SETTINGS.lateAfter,
    periods:
      Array.isArray(raw?.periods) && raw.periods.length > 0
        ? raw.periods.map((p) => String(p).trim()).filter(Boolean).slice(0, 12)
        : DEFAULT_ATTENDANCE_SETTINGS.periods,
  };
}

export function determineStatusFromScanTime(
  recordedAtIso: string | undefined,
  lateAfter: string
): 'present' | 'late' {
  const now = recordedAtIso ? new Date(recordedAtIso) : new Date();
  if (Number.isNaN(now.getTime())) return 'present';
  const [cutH, cutM] = lateAfter.split(':').map((n) => Number(n));
  if (!Number.isFinite(cutH) || !Number.isFinite(cutM)) return 'present';
  // Use Uganda East Africa Time (UTC+3) when computing school arrival cutoff
  const eatMs = now.getTime() + 3 * 3600 * 1000;
  const eatDate = new Date(eatMs);
  const currentMins = eatDate.getUTCHours() * 60 + eatDate.getUTCMinutes();
  const cutoffMins = cutH * 60 + cutM;
  return currentMins > cutoffMins ? 'late' : 'present';
}

export async function assertTeacherCanAccessClass(
  schoolId: string,
  actor: AttendanceActor,
  classId: string
): Promise<void> {
  if (['school_admin', 'admin', 'dos', 'headteacher'].includes(actor.role)) {
    return;
  }
  const allowed = await withTenantScope(schoolId, async (tx) => {
    const [clsRows, staffRows] = await Promise.all([
      tx
        .select()
        .from(classesStreams)
        .where(and(eq(classesStreams.schoolId, schoolId), eq(classesStreams.id, classId)))
        .limit(1),
      tx
        .select()
        .from(staffTeachers)
        .where(eq(staffTeachers.schoolId, schoolId)),
    ]);
    const cls = clsRows[0];
    if (!cls) return false;
    const me = staffRows.find(
      (s) =>
        (actor.staffId && s.staffId?.toLowerCase() === actor.staffId.toLowerCase()) ||
        s.email.toLowerCase() === actor.email.toLowerCase()
    );
    if (!me) return false;
    if (cls.classTeacherId === me.id) return true;
    if (Array.isArray(me.assignedClassIds) && me.assignedClassIds.includes(classId)) return true;
    const mappedTeachers = Object.values(cls.subjectTeacherMap || {});
    if (mappedTeachers.includes(me.id)) return true;
    return false;
  });

  if (!allowed) {
    throw new AppError('You are not assigned to take attendance for this class.', 403);
  }
}

export async function getClassAttendanceRosterForDate(
  schoolId: string,
  classId: string,
  date: string,
  period: string = ''
) {
  const cleanPeriod = period.trim();
  return withTenantScope(schoolId, async (tx) => {
    const [clsRows, stuRows, recRows] = await Promise.all([
      tx
        .select()
        .from(classesStreams)
        .where(and(eq(classesStreams.schoolId, schoolId), eq(classesStreams.id, classId)))
        .limit(1),
      tx
        .select()
        .from(students)
        .where(
          and(
            eq(students.schoolId, schoolId),
            eq(students.classId, classId),
            eq(students.status, 'active')
          )
        ),
      tx
        .select()
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.schoolId, schoolId),
            eq(attendanceRecords.classId, classId),
            eq(attendanceRecords.date, date),
            eq(attendanceRecords.period, cleanPeriod)
          )
        ),
    ]);

    if (!clsRows[0]) {
      throw new AppError('Class not found in this school.', 404);
    }

    const recMap = new Map(recRows.map((r) => [r.studentId, r]));
    const rows = stuRows
      .sort((a, b) => a.fullName.localeCompare(b.fullName))
      .map((s) => {
        const rec = recMap.get(s.id);
        return {
          studentId: s.id,
          admissionNo: s.admissionNo,
          fullName: s.fullName,
          gender: s.gender,
          recordId: rec?.id ?? null,
          status: (rec?.status as AttendanceStatus) ?? null,
          source: rec?.source ?? null,
          note: rec?.note ?? '',
          markedByName: rec?.markedByName ?? null,
          recordedAt: rec?.recordedAt ? rec.recordedAt.toISOString() : null,
        };
      });

    const summary = {
      total: rows.length,
      present: rows.filter((r) => r.status === 'present').length,
      late: rows.filter((r) => r.status === 'late').length,
      absent: rows.filter((r) => r.status === 'absent').length,
      excused: rows.filter((r) => r.status === 'excused').length,
      unmarked: rows.filter((r) => !r.status).length,
    };

    return {
      classId,
      className: clsRows[0].name,
      date,
      period: cleanPeriod,
      summary,
      students: rows,
    };
  });
}

export async function getOfflineRosterTokenHashes(schoolId: string, classId?: string) {
  return withTenantScope(schoolId, async (tx) => {
    const stuConditions = [eq(students.schoolId, schoolId), eq(students.status, 'active')];
    if (classId) stuConditions.push(eq(students.classId, classId));

    const [stuRows, tokenRows] = await Promise.all([
      tx
        .select({
          id: students.id,
          fullName: students.fullName,
          admissionNo: students.admissionNo,
          classId: students.classId,
        })
        .from(students)
        .where(and(...stuConditions)),
      tx
        .select({
          studentId: studentQrTokens.studentId,
          tokenHash: studentQrTokens.tokenHash,
        })
        .from(studentQrTokens)
        .where(and(eq(studentQrTokens.schoolId, schoolId), eq(studentQrTokens.status, 'active'))),
    ]);

    const tokenMap = new Map(tokenRows.map((t) => [t.studentId, t.tokenHash]));
    return stuRows.map((s) => ({
      studentId: s.id,
      fullName: s.fullName,
      admissionNo: s.admissionNo,
      classId: s.classId,
      tokenHash: tokenMap.get(s.id) ?? null,
    }));
  });
}

export function extractQrTokenFromRawScan(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const parsed = new URL(trimmed);
      const fromParam = parsed.searchParams.get('student_qr') || parsed.searchParams.get('token');
      if (fromParam) return fromParam.trim();
    }
  } catch {
    // treat as bare token
  }
  return trimmed;
}

export async function recordAttendanceScan(
  schoolId: string,
  params: {
    rawQr?: string;
    tokenHash?: string;
    studentId?: string;
    date: string;
    period?: string;
    status?: AttendanceStatus;
    source: AttendanceSource;
    note?: string;
    idempotencyKey?: string;
    recordedAt?: string;
  },
  actor: AttendanceActor
) {
  const settings = await getAttendanceSettings(schoolId);
  const period = (params.period ?? '').trim();

  const resolvedTokenHash = params.tokenHash
    ? params.tokenHash.trim().toLowerCase()
    : params.rawQr
      ? sha256Hex(extractQrTokenFromRawScan(params.rawQr))
      : null;

  return withTenantScope(schoolId, async (tx) => {
    // Idempotency short-circuit
    if (params.idempotencyKey) {
      const existingByKey = await tx
        .select()
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.schoolId, schoolId),
            eq(attendanceRecords.idempotencyKey, params.idempotencyKey)
          )
        )
        .limit(1);
      if (existingByKey[0]) {
        const stuRow = await tx
          .select({ fullName: students.fullName, admissionNo: students.admissionNo })
          .from(students)
          .where(and(eq(students.schoolId, schoolId), eq(students.id, existingByKey[0].studentId)))
          .limit(1);
        return {
          record: existingByKey[0],
          studentName: stuRow[0]?.fullName ?? existingByKey[0].studentId,
          admissionNo: stuRow[0]?.admissionNo ?? '',
          duplicate: true,
        };
      }
    }

    let studentRow: typeof students.$inferSelect | undefined;
    if (resolvedTokenHash) {
      const tokRows = await tx
        .select()
        .from(studentQrTokens)
        .where(
          and(eq(studentQrTokens.schoolId, schoolId), eq(studentQrTokens.tokenHash, resolvedTokenHash))
        )
        .limit(1);
      const tok = tokRows[0];
      if (!tok) {
        throw new AppError('QR code not recognised for this school.', 404);
      }
      if (tok.status !== 'active') {
        throw new AppError(
          `This Student ID QR code was revoked${tok.revokedReason ? ` (${tok.revokedReason})` : ''}. Ask the school office for the replacement card.`,
          409
        );
      }
      const sRows = await tx
        .select()
        .from(students)
        .where(and(eq(students.schoolId, schoolId), eq(students.id, tok.studentId)))
        .limit(1);
      studentRow = sRows[0];
    } else if (params.studentId) {
      const sRows = await tx
        .select()
        .from(students)
        .where(and(eq(students.schoolId, schoolId), eq(students.id, params.studentId)))
        .limit(1);
      studentRow = sRows[0];
    }

    if (!studentRow) {
      throw new AppError('Student not found in this school.', 404);
    }

    const effectiveStatus: AttendanceStatus =
      params.status ?? determineStatusFromScanTime(params.recordedAt, settings.lateAfter);

    const existingSlot = await tx
      .select()
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.schoolId, schoolId),
          eq(attendanceRecords.studentId, studentRow.id),
          eq(attendanceRecords.date, params.date),
          eq(attendanceRecords.period, period)
        )
      )
      .limit(1);

    if (existingSlot[0]) {
      return {
        record: existingSlot[0],
        studentName: studentRow.fullName,
        admissionNo: studentRow.admissionNo,
        duplicate: true,
      };
    }

    const now = new Date();
    const recordedAt = params.recordedAt ? new Date(params.recordedAt) : now;
    const [inserted] = await tx
      .insert(attendanceRecords)
      .values({
        id: `att-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`,
        schoolId,
        studentId: studentRow.id,
        classId: studentRow.classId,
        date: params.date,
        period,
        status: effectiveStatus,
        source: params.source,
        markedBy: actor.uid,
        markedByName: actor.name,
        note: params.note?.trim() || null,
        idempotencyKey: params.idempotencyKey ?? null,
        recordedAt: Number.isNaN(recordedAt.getTime()) ? now : recordedAt,
        updatedAt: now,
      })
      .returning();

    return {
      record: inserted,
      studentName: studentRow.fullName,
      admissionNo: studentRow.admissionNo,
      duplicate: false,
    };
  });
}

export async function saveManualRegisterBulk(
  schoolId: string,
  params: {
    classId: string;
    date: string;
    period?: string;
    entries: Array<{ studentId: string; status: AttendanceStatus; note?: string }>;
  },
  actor: AttendanceActor
) {
  await assertTeacherCanAccessClass(schoolId, actor, params.classId);
  const period = (params.period ?? '').trim();
  const now = new Date();

  const result = await withTenantScope(schoolId, async (tx) => {
    const stuRows = await tx
      .select({ id: students.id, classId: students.classId })
      .from(students)
      .where(and(eq(students.schoolId, schoolId), eq(students.classId, params.classId)));
    const validIds = new Set(stuRows.map((s) => s.id));

    let inserted = 0;
    let updated = 0;

    for (const entry of params.entries) {
      if (!validIds.has(entry.studentId)) continue;
      const existing = await tx
        .select()
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.schoolId, schoolId),
            eq(attendanceRecords.studentId, entry.studentId),
            eq(attendanceRecords.date, params.date),
            eq(attendanceRecords.period, period)
          )
        )
        .limit(1);

      if (existing[0]) {
        if (
          existing[0].status !== entry.status ||
          (existing[0].note || '') !== (entry.note?.trim() || '')
        ) {
          await tx
            .update(attendanceRecords)
            .set({
              status: entry.status,
              note: entry.note?.trim() || null,
              markedBy: actor.uid,
              markedByName: actor.name,
              updatedAt: now,
            })
            .where(
              and(eq(attendanceRecords.schoolId, schoolId), eq(attendanceRecords.id, existing[0].id))
            );
          updated++;
        }
      } else {
        await tx.insert(attendanceRecords).values({
          id: `att-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`,
          schoolId,
          studentId: entry.studentId,
          classId: params.classId,
          date: params.date,
          period,
          status: entry.status,
          source: 'manual',
          markedBy: actor.uid,
          markedByName: actor.name,
          note: entry.note?.trim() || null,
          recordedAt: now,
          updatedAt: now,
        });
        inserted++;
      }
    }

    return { inserted, updated };
  });

  return result;
}

export async function correctAttendanceRecord(
  schoolId: string,
  recordId: string,
  params: { newStatus: AttendanceStatus; reason: string; note?: string },
  actor: AttendanceActor
) {
  const reason = params.reason.trim();
  if (reason.length < 3) {
    throw new AppError('Please enter a short reason for correcting this attendance mark.', 400);
  }

  const saved = await withTenantScope(schoolId, async (tx) => {
    const existingRows = await tx
      .select()
      .from(attendanceRecords)
      .where(and(eq(attendanceRecords.schoolId, schoolId), eq(attendanceRecords.id, recordId)))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) throw new AppError('Attendance record not found.', 404);

    const now = new Date();
    await tx.insert(attendanceCorrections).values({
      id: `atc-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`,
      schoolId,
      recordId: existing.id,
      studentId: existing.studentId,
      previousStatus: existing.status,
      newStatus: params.newStatus,
      reason,
      correctedBy: actor.uid,
      correctedByName: actor.name,
      correctedAt: now,
    });

    const [updated] = await tx
      .update(attendanceRecords)
      .set({
        status: params.newStatus,
        note: params.note !== undefined ? params.note.trim() || null : existing.note,
        updatedAt: now,
      })
      .where(and(eq(attendanceRecords.schoolId, schoolId), eq(attendanceRecords.id, recordId)))
      .returning();

    return { previousStatus: existing.status, record: updated };
  });

  await recordAuditLog({
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    schoolId,
    action: 'ATTENDANCE_CORRECTED',
    details: `Corrected attendance ${recordId} for student ${saved.record.studentId} (${saved.record.date}): ${saved.previousStatus} -> ${params.newStatus}. Reason: ${reason}`,
  });

  return saved.record;
}

export async function getAttendanceDashboardSummary(schoolId: string, date: string) {
  return withTenantScope(
    schoolId,
    async (tx) => {
      const [activeStuCountRows, todayRows] = await Promise.all([
        tx
          .select({ id: students.id })
          .from(students)
          .where(and(eq(students.schoolId, schoolId), eq(students.status, 'active'))),
        tx
          .select({
            studentId: attendanceRecords.studentId,
            status: attendanceRecords.status,
          })
          .from(attendanceRecords)
          .where(and(eq(attendanceRecords.schoolId, schoolId), eq(attendanceRecords.date, date))),
      ]);

      const byStudent = new Map<string, string>();
      for (const r of todayRows) {
        if (!byStudent.has(r.studentId)) {
          byStudent.set(r.studentId, r.status);
        }
      }

      let present = 0;
      let late = 0;
      let absent = 0;
      let excused = 0;
      for (const status of byStudent.values()) {
        if (status === 'present') present++;
        else if (status === 'late') late++;
        else if (status === 'absent') absent++;
        else if (status === 'excused') excused++;
      }

      const totalStudents = activeStuCountRows.length;
      const marked = present + late + absent + excused;
      const attendanceRate = marked > 0 ? Math.round(((present + late) / marked) * 100) : 0;

      return {
        date,
        totalStudents,
        marked,
        present,
        late,
        absent,
        excused,
        unmarked: Math.max(0, totalStudents - marked),
        attendanceRate,
      };
    },
    { retryOnDisconnect: true }
  );
}

export async function getAttendanceReport(
  schoolId: string,
  params: { classId?: string; startDate: string; endDate: string }
) {
  return withTenantScope(schoolId, async (tx) => {
    const stuConditions = [eq(students.schoolId, schoolId), eq(students.status, 'active')];
    if (params.classId) stuConditions.push(eq(students.classId, params.classId));

    const recConditions = [
      eq(attendanceRecords.schoolId, schoolId),
      gte(attendanceRecords.date, params.startDate),
      lte(attendanceRecords.date, params.endDate),
    ];
    if (params.classId) recConditions.push(eq(attendanceRecords.classId, params.classId));

    const [stuRows, clsRows, recRows] = await Promise.all([
      tx.select().from(students).where(and(...stuConditions)),
      tx.select().from(classesStreams).where(eq(classesStreams.schoolId, schoolId)),
      tx
        .select()
        .from(attendanceRecords)
        .where(and(...recConditions))
        .orderBy(desc(attendanceRecords.date)),
    ]);

    const clsMap = new Map(clsRows.map((c) => [c.id, c.name]));
    const studentSummaries = stuRows
      .sort((a, b) => a.fullName.localeCompare(b.fullName))
      .map((s) => {
        const recs = recRows.filter((r) => r.studentId === s.id);
        const present = recs.filter((r) => r.status === 'present').length;
        const late = recs.filter((r) => r.status === 'late').length;
        const absent = recs.filter((r) => r.status === 'absent').length;
        const excused = recs.filter((r) => r.status === 'excused').length;
        const total = present + late + absent + excused;
        const rate = total > 0 ? Math.round(((present + late) / total) * 100) : 0;
        return {
          studentId: s.id,
          admissionNo: s.admissionNo,
          fullName: s.fullName,
          className: clsMap.get(s.classId) ?? s.classId,
          present,
          late,
          absent,
          excused,
          total,
          rate,
        };
      });

    const absentees = recRows
      .filter((r) => r.status === 'absent')
      .map((r) => {
        const stu = stuRows.find((s) => s.id === r.studentId);
        return {
          date: r.date,
          studentName: stu?.fullName ?? r.studentId,
          admissionNo: stu?.admissionNo ?? '',
          className: clsMap.get(r.classId) ?? r.classId,
          period: r.period,
          note: r.note ?? '',
        };
      });

    return {
      startDate: params.startDate,
      endDate: params.endDate,
      students: studentSummaries,
      absentees,
      repeatedAbsentees: studentSummaries.filter((s) => s.absent >= 3),
    };
  });
}

export async function getParentChildAttendance(
  schoolId: string,
  parentUid: string,
  studentId: string
) {
  const result = await withTenantScope(schoolId, async (tx) => {
    const parentRows = await tx
      .select()
      .from(parentAccounts)
      .where(and(eq(parentAccounts.schoolId, schoolId), eq(parentAccounts.uid, parentUid)))
      .limit(1);
    const parent = parentRows[0];
    if (!parent || parent.status !== 'active') {
      throw new AppError('Active parent account required.', 403);
    }

    const linkRows = await tx
      .select()
      .from(parentStudentLinks)
      .where(
        and(
          eq(parentStudentLinks.schoolId, schoolId),
          eq(parentStudentLinks.parentId, parent.id),
          eq(parentStudentLinks.studentId, studentId)
        )
      )
      .limit(1);
    const link = linkRows[0];
    if (!link || link.status !== 'active') {
      throw new AppError('This child is not linked to your account. Please contact the school.', 403);
    }
    if (!link.canViewAttendance) {
      throw new AppError('Attendance visibility is restricted for this guardian link.', 403);
    }

    const records = await tx
      .select()
      .from(attendanceRecords)
      .where(and(eq(attendanceRecords.schoolId, schoolId), eq(attendanceRecords.studentId, studentId)))
      .orderBy(desc(attendanceRecords.date))
      .limit(90);

    const present = records.filter((r) => r.status === 'present').length;
    const late = records.filter((r) => r.status === 'late').length;
    const absent = records.filter((r) => r.status === 'absent').length;
    const excused = records.filter((r) => r.status === 'excused').length;
    const total = present + late + absent + excused;

    return {
      parentId: parent.id,
      summary: {
        present,
        late,
        absent,
        excused,
        total,
        attendanceRate: total > 0 ? Math.round(((present + late) / total) * 100) : 0,
      },
      records: records.map((r) => ({
        date: r.date,
        period: r.period,
        status: r.status,
        note: r.note,
      })),
    };
  });

  await recordParentAccessEvent(schoolId, {
    parentId: result.parentId,
    studentId,
    action: 'attendance_view',
  });

  return { summary: result.summary, records: result.records };
}
