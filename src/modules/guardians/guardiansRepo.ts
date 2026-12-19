import { randomBytes } from 'node:crypto';
import { and, desc, eq, ilike, or } from 'drizzle-orm';
import { AppError, recordAuditLog, withTenantScope } from '../../db/repository.ts';
import {
  classesStreams,
  parentAccessLog,
  parentAccounts,
  parentStudentLinks,
  students,
} from '../../db/schema.ts';
import { revokeUserSessionsByUid } from '../../db/users.ts';
import { sha256Hex } from '../../lib/passwordAuth.ts';
import { getSchoolModuleSettings } from '../modulesRepo.ts';

export interface GuardianActor {
  uid: string;
  email: string;
  role: string;
  name?: string;
}

export interface GuardianLinkUpdateInput {
  relationship?: string;
  isPrimary?: boolean;
  status?: 'active' | 'suspended';
  suspendedReason?: string | null;
  canViewResults?: boolean;
  canViewAttendance?: boolean;
  canViewFees?: boolean;
}

export async function getMaxGuardiansPerChild(schoolId: string): Promise<number> {
  const settings = await getSchoolModuleSettings<{ maxGuardiansPerChild?: unknown }>(
    schoolId,
    'parent_portal'
  );
  const raw = Number(settings?.maxGuardiansPerChild);
  if (Number.isInteger(raw) && raw >= 1 && raw <= 12) return raw;
  return 4;
}

export async function recordParentAccessEvent(
  schoolId: string,
  params: {
    parentId: string;
    studentId?: string | null;
    action:
      | 'portal_view'
      | 'report_view'
      | 'report_download'
      | 'qr_scan'
      | 'attendance_view'
      | 'fees_view';
    resourceId?: string | null;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  await withTenantScope(schoolId, async (tx) => {
    await tx.insert(parentAccessLog).values({
      id: `pal-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`,
      schoolId,
      parentId: params.parentId,
      studentId: params.studentId ?? null,
      action: params.action,
      resourceId: params.resourceId ?? null,
      metadata: params.metadata ?? {},
    });
  }).catch(() => undefined);
}

export async function listParentAccessLogs(
  schoolId: string,
  options?: { studentId?: string; parentId?: string; limit?: number }
) {
  const limit = Math.max(1, Math.min(200, options?.limit ?? 80));
  return withTenantScope(schoolId, async (tx) => {
    const conditions = [eq(parentAccessLog.schoolId, schoolId)];
    if (options?.studentId) conditions.push(eq(parentAccessLog.studentId, options.studentId));
    if (options?.parentId) conditions.push(eq(parentAccessLog.parentId, options.parentId));

    const [logs, parents, stuRows] = await Promise.all([
      tx
        .select()
        .from(parentAccessLog)
        .where(and(...conditions))
        .orderBy(desc(parentAccessLog.createdAt))
        .limit(limit),
      tx
        .select({ id: parentAccounts.id, fullName: parentAccounts.fullName, phone: parentAccounts.phone })
        .from(parentAccounts)
        .where(eq(parentAccounts.schoolId, schoolId)),
      tx
        .select({ id: students.id, fullName: students.fullName, admissionNo: students.admissionNo })
        .from(students)
        .where(eq(students.schoolId, schoolId)),
    ]);

    const pMap = new Map(parents.map((p) => [p.id, p]));
    const sMap = new Map(stuRows.map((s) => [s.id, s]));

    return logs.map((l) => ({
      id: l.id,
      parentId: l.parentId,
      parentName: pMap.get(l.parentId)?.fullName ?? 'Guardian',
      parentPhone: pMap.get(l.parentId)?.phone ?? '',
      studentId: l.studentId,
      studentName: l.studentId ? (sMap.get(l.studentId)?.fullName ?? l.studentId) : null,
      admissionNo: l.studentId ? (sMap.get(l.studentId)?.admissionNo ?? null) : null,
      action: l.action,
      resourceId: l.resourceId,
      metadata: l.metadata,
      createdAt: l.createdAt.toISOString(),
    }));
  });
}

export async function searchGuardiansByPhoneOrName(schoolId: string, query: string) {
  const clean = query.trim();
  if (clean.length < 2) return [];
  const pattern = `%${clean}%`;
  const digits = clean.replace(/[^\d]/g, '');
  const digitPattern = digits.length >= 4 ? `%${digits.slice(-9)}%` : null;

  return withTenantScope(schoolId, async (tx) => {
    const matches = await tx
      .select()
      .from(parentAccounts)
      .where(
        and(
          eq(parentAccounts.schoolId, schoolId),
          or(
            ilike(parentAccounts.fullName, pattern),
            ilike(parentAccounts.phone, pattern),
            ...(digitPattern ? [ilike(parentAccounts.phone, digitPattern)] : [])
          )
        )
      )
      .limit(20);

    const links = await tx
      .select()
      .from(parentStudentLinks)
      .where(eq(parentStudentLinks.schoolId, schoolId));
    const stuRows = await tx
      .select({ id: students.id, fullName: students.fullName, admissionNo: students.admissionNo })
      .from(students)
      .where(eq(students.schoolId, schoolId));
    const stuMap = new Map(stuRows.map((s) => [s.id, s]));

    return matches.map((p) => ({
      id: p.id,
      fullName: p.fullName,
      username: p.username,
      phone: p.phone,
      email: p.email,
      status: p.status,
      contactConsent: p.contactConsent,
      receivesNotices: p.receivesNotices,
      linkedChildren: links
        .filter((l) => l.parentId === p.id)
        .map((l) => ({
          linkId: l.id,
          studentId: l.studentId,
          fullName: stuMap.get(l.studentId)?.fullName ?? l.studentId,
          admissionNo: stuMap.get(l.studentId)?.admissionNo ?? '',
          relationship: l.relationship,
          isPrimary: l.isPrimary,
          status: l.status,
        })),
    }));
  });
}

export async function linkGuardianToStudent(
  schoolId: string,
  params: {
    parentId: string;
    studentId: string;
    relationship?: string;
    isPrimary?: boolean;
    canViewResults?: boolean;
    canViewAttendance?: boolean;
    canViewFees?: boolean;
  },
  actor: GuardianActor
) {
  const maxGuardians = await getMaxGuardiansPerChild(schoolId);

  const saved = await withTenantScope(schoolId, async (tx) => {
    const [parentRows, stuRows, existingForStudent] = await Promise.all([
      tx
        .select()
        .from(parentAccounts)
        .where(and(eq(parentAccounts.schoolId, schoolId), eq(parentAccounts.id, params.parentId)))
        .limit(1),
      tx
        .select()
        .from(students)
        .where(and(eq(students.schoolId, schoolId), eq(students.id, params.studentId)))
        .limit(1),
      tx
        .select()
        .from(parentStudentLinks)
        .where(
          and(
            eq(parentStudentLinks.schoolId, schoolId),
            eq(parentStudentLinks.studentId, params.studentId)
          )
        ),
    ]);

    if (!parentRows[0]) throw new AppError('Guardian account not found in this school.', 404);
    if (!stuRows[0]) throw new AppError('Student not found in this school.', 404);

    const existingSame = existingForStudent.find((l) => l.parentId === params.parentId);
    if (!existingSame && existingForStudent.length >= maxGuardians) {
      throw new AppError(
        `This student already has the maximum of ${maxGuardians} linked guardians. Remove or update an existing guardian first.`,
        409
      );
    }

    const wantPrimary =
      params.isPrimary !== undefined ? Boolean(params.isPrimary) : existingForStudent.length === 0;
    if (wantPrimary) {
      await tx
        .update(parentStudentLinks)
        .set({ isPrimary: false })
        .where(
          and(
            eq(parentStudentLinks.schoolId, schoolId),
            eq(parentStudentLinks.studentId, params.studentId),
            eq(parentStudentLinks.isPrimary, true)
          )
        );
    }

    if (existingSame) {
      const [upd] = await tx
        .update(parentStudentLinks)
        .set({
          relationship: params.relationship?.trim() || existingSame.relationship,
          isPrimary: wantPrimary,
          canViewResults: params.canViewResults ?? existingSame.canViewResults,
          canViewAttendance: params.canViewAttendance ?? existingSame.canViewAttendance,
          canViewFees: params.canViewFees ?? existingSame.canViewFees,
        })
        .where(and(eq(parentStudentLinks.schoolId, schoolId), eq(parentStudentLinks.id, existingSame.id)))
        .returning();
      return { link: upd, studentName: stuRows[0].fullName, parentName: parentRows[0].fullName };
    }

    const [inserted] = await tx
      .insert(parentStudentLinks)
      .values({
        id: `psl-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`,
        schoolId,
        parentId: params.parentId,
        studentId: params.studentId,
        relationship: params.relationship?.trim() || 'Parent / Guardian',
        isPrimary: wantPrimary,
        status: 'active',
        canViewResults: params.canViewResults ?? true,
        canViewAttendance: params.canViewAttendance ?? true,
        canViewFees: params.canViewFees ?? true,
      })
      .returning();
    return { link: inserted, studentName: stuRows[0].fullName, parentName: parentRows[0].fullName };
  });

  await recordAuditLog({
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    schoolId,
    action: 'GUARDIAN_STUDENT_LINKED',
    details: `Linked guardian "${saved.parentName}" to "${saved.studentName}" (primary=${saved.link.isPrimary}).`,
  });

  return saved.link;
}

export async function updateGuardianStudentLink(
  schoolId: string,
  parentId: string,
  studentId: string,
  patch: GuardianLinkUpdateInput,
  actor: GuardianActor
) {
  const result = await withTenantScope(schoolId, async (tx) => {
    const [linkRows, parentRows] = await Promise.all([
      tx
        .select()
        .from(parentStudentLinks)
        .where(
          and(
            eq(parentStudentLinks.schoolId, schoolId),
            eq(parentStudentLinks.parentId, parentId),
            eq(parentStudentLinks.studentId, studentId)
          )
        )
        .limit(1),
      tx
        .select({ uid: parentAccounts.uid, fullName: parentAccounts.fullName })
        .from(parentAccounts)
        .where(and(eq(parentAccounts.schoolId, schoolId), eq(parentAccounts.id, parentId)))
        .limit(1),
    ]);

    const existing = linkRows[0];
    if (!existing) throw new AppError('Guardian-student link not found in this school.', 404);

    if (patch.isPrimary === true) {
      await tx
        .update(parentStudentLinks)
        .set({ isPrimary: false })
        .where(
          and(
            eq(parentStudentLinks.schoolId, schoolId),
            eq(parentStudentLinks.studentId, studentId),
            eq(parentStudentLinks.isPrimary, true)
          )
        );
    }

    const nextStatus = patch.status ?? existing.status;
    if (nextStatus === 'suspended' && !patch.suspendedReason?.trim() && existing.status !== 'suspended') {
      throw new AppError('Provide a short reason when suspending a guardian link.', 400);
    }

    const now = new Date();
    const [updated] = await tx
      .update(parentStudentLinks)
      .set({
        relationship: patch.relationship?.trim() || existing.relationship,
        isPrimary: patch.isPrimary !== undefined ? patch.isPrimary : existing.isPrimary,
        status: nextStatus,
        suspendedReason:
          nextStatus === 'suspended'
            ? (patch.suspendedReason?.trim() || existing.suspendedReason || 'Suspended by school admin')
            : null,
        suspendedAt: nextStatus === 'suspended' ? existing.suspendedAt ?? now : null,
        suspendedBy: nextStatus === 'suspended' ? existing.suspendedBy ?? actor.uid : null,
        canViewResults:
          patch.canViewResults !== undefined ? patch.canViewResults : existing.canViewResults,
        canViewAttendance:
          patch.canViewAttendance !== undefined
            ? patch.canViewAttendance
            : existing.canViewAttendance,
        canViewFees: patch.canViewFees !== undefined ? patch.canViewFees : existing.canViewFees,
      })
      .where(and(eq(parentStudentLinks.schoolId, schoolId), eq(parentStudentLinks.id, existing.id)))
      .returning();

    return {
      link: updated,
      parentUid: parentRows[0]?.uid ?? null,
      parentName: parentRows[0]?.fullName ?? parentId,
      statusChanged: nextStatus !== existing.status,
    };
  });

  if (result.statusChanged && result.link.status === 'suspended' && result.parentUid) {
    await revokeUserSessionsByUid(result.parentUid);
  }

  await recordAuditLog({
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    schoolId,
    action:
      result.link.status === 'suspended' && result.statusChanged
        ? 'GUARDIAN_LINK_SUSPENDED'
        : result.statusChanged
          ? 'GUARDIAN_LINK_REACTIVATED'
          : 'GUARDIAN_LINK_UPDATED',
    details: `Updated link for guardian "${result.parentName}" / student ${studentId}: status=${result.link.status}, primary=${result.link.isPrimary}, results=${result.link.canViewResults}, attendance=${result.link.canViewAttendance}, fees=${result.link.canViewFees}${result.link.suspendedReason ? ` (Reason: ${result.link.suspendedReason})` : ''}.`,
  });

  return result.link;
}

export async function unlinkGuardianFromStudent(
  schoolId: string,
  parentId: string,
  studentId: string,
  actor: GuardianActor
) {
  await withTenantScope(schoolId, async (tx) => {
    const existing = await tx
      .select()
      .from(parentStudentLinks)
      .where(
        and(
          eq(parentStudentLinks.schoolId, schoolId),
          eq(parentStudentLinks.parentId, parentId),
          eq(parentStudentLinks.studentId, studentId)
        )
      )
      .limit(1);
    if (!existing[0]) {
      throw new AppError('Guardian-student link not found.', 404);
    }
    await tx
      .delete(parentStudentLinks)
      .where(and(eq(parentStudentLinks.schoolId, schoolId), eq(parentStudentLinks.id, existing[0].id)));
  });

  await recordAuditLog({
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    schoolId,
    action: 'GUARDIAN_LINK_REMOVED',
    details: `Unlinked guardian ${parentId} from student ${studentId}.`,
  });

  return { ok: true };
}

export async function updateGuardianContactPreferences(
  schoolId: string,
  parentId: string,
  prefs: { contactConsent?: boolean; receivesNotices?: boolean },
  actor: GuardianActor
) {
  const updated = await withTenantScope(schoolId, async (tx) => {
    const existing = await tx
      .select()
      .from(parentAccounts)
      .where(and(eq(parentAccounts.schoolId, schoolId), eq(parentAccounts.id, parentId)))
      .limit(1);
    if (!existing[0]) {
      throw new AppError('Guardian account not found.', 404);
    }
    const [saved] = await tx
      .update(parentAccounts)
      .set({
        contactConsent:
          prefs.contactConsent !== undefined ? prefs.contactConsent : existing[0].contactConsent,
        receivesNotices:
          prefs.receivesNotices !== undefined
            ? prefs.receivesNotices
            : existing[0].receivesNotices,
        updatedAt: new Date(),
      })
      .where(and(eq(parentAccounts.schoolId, schoolId), eq(parentAccounts.id, parentId)))
      .returning();
    return saved;
  });

  await recordAuditLog({
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    schoolId,
    action: 'GUARDIAN_PREFERENCES_UPDATED',
    details: `Updated consent/notices for guardian ${updated.username}: consent=${updated.contactConsent}, notices=${updated.receivesNotices}.`,
  });

  return {
    id: updated.id,
    contactConsent: updated.contactConsent,
    receivesNotices: updated.receivesNotices,
  };
}

function normalizePhoneSimple(raw?: string | null): string {
  if (!raw) return '';
  return raw.replace(/[^\d+]/g, '').trim();
}

export async function previewLegacyGuardianImport(schoolId: string) {
  return withTenantScope(schoolId, async (tx) => {
    const [stuRows, clsRows, existingParents, existingLinks] = await Promise.all([
      tx.select().from(students).where(eq(students.schoolId, schoolId)),
      tx.select().from(classesStreams).where(eq(classesStreams.schoolId, schoolId)),
      tx.select().from(parentAccounts).where(eq(parentAccounts.schoolId, schoolId)),
      tx.select().from(parentStudentLinks).where(eq(parentStudentLinks.schoolId, schoolId)),
    ]);

    const clsMap = new Map(clsRows.map((c) => [c.id, c.name]));
    const byPhone = new Map<string, typeof parentAccounts.$inferSelect>();
    for (const p of existingParents) {
      const digits = normalizePhoneSimple(p.phone).replace(/^\+/, '').slice(-9);
      if (digits.length >= 7) byPhone.set(digits, p);
    }
    const linkedSet = new Set(existingLinks.map((l) => `${l.studentId}`));

    const grouped = new Map<
      string,
      {
        phone: string;
        fullName: string;
        existingParentId: string | null;
        students: Array<{ studentId: string; fullName: string; admissionNo: string; className: string; alreadyLinked: boolean }>;
      }
    >();

    for (const stu of stuRows) {
      const name = stu.parentName?.trim() || '';
      const phone = stu.parentContact?.trim() || '';
      if (!name || !phone) continue;
      const digits = normalizePhoneSimple(phone).replace(/^\+/, '').slice(-9);
      if (digits.length < 7) continue;

      const existingParent = byPhone.get(digits);
      if (!grouped.has(digits)) {
        grouped.set(digits, {
          phone,
          fullName: existingParent?.fullName || name,
          existingParentId: existingParent?.id ?? null,
          students: [],
        });
      }
      grouped.get(digits)!.students.push({
        studentId: stu.id,
        fullName: stu.fullName,
        admissionNo: stu.admissionNo,
        className: clsMap.get(stu.classId) ?? stu.classId,
        alreadyLinked: existingParent
          ? existingLinks.some((l) => l.parentId === existingParent.id && l.studentId === stu.id)
          : linkedSet.has(stu.id),
      });
    }

    const candidates = Array.from(grouped.values()).filter((g) =>
      g.students.some((s) => !s.alreadyLinked)
    );
    return {
      totalGroups: candidates.length,
      newGuardianAccounts: candidates.filter((c) => !c.existingParentId).length,
      existingMatches: candidates.filter((c) => Boolean(c.existingParentId)).length,
      candidates,
    };
  });
}

export async function confirmLegacyGuardianImport(schoolId: string, actor: GuardianActor) {
  const preview = await previewLegacyGuardianImport(schoolId);
  let createdParents = 0;
  let createdLinks = 0;
  const maxGuardians = await getMaxGuardiansPerChild(schoolId);

  await withTenantScope(schoolId, async (tx) => {
    for (const group of preview.candidates) {
      let parentId = group.existingParentId;
      if (!parentId) {
        parentId = `par-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
        const slug = group.fullName
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')
          .slice(0, 10) || 'guardian';
        const suffix = randomBytes(2).toString('hex');
        const username = `${slug}_${suffix}`;
        const rawCode = randomBytes(4).toString('hex').toUpperCase();
        await tx.insert(parentAccounts).values({
          id: parentId,
          schoolId,
          uid: `parent:${schoolId}:${parentId}`,
          fullName: group.fullName,
          username,
          phone: group.phone,
          status: 'pending_activation',
          activationCodeHash: sha256Hex(rawCode),
          activationExpiresAt: new Date(Date.now() + 14 * 86400 * 1000),
          mustChangePassword: true,
          contactConsent: false,
          receivesNotices: false,
        });
        createdParents++;
      }

      for (const stu of group.students) {
        if (stu.alreadyLinked) continue;
        const currentLinks = await tx
          .select()
          .from(parentStudentLinks)
          .where(
            and(
              eq(parentStudentLinks.schoolId, schoolId),
              eq(parentStudentLinks.studentId, stu.studentId)
            )
          );
        if (currentLinks.length >= maxGuardians) continue;
        if (currentLinks.some((l) => l.parentId === parentId)) continue;
        const hasPrimary = currentLinks.some((l) => l.isPrimary && l.status === 'active');

        await tx.insert(parentStudentLinks).values({
          id: `psl-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`,
          schoolId,
          parentId,
          studentId: stu.studentId,
          relationship: 'Parent / Guardian',
          isPrimary: !hasPrimary,
          status: 'active',
          canViewResults: true,
          canViewAttendance: true,
          canViewFees: true,
        });
        createdLinks++;
      }
    }
  });

  await recordAuditLog({
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    schoolId,
    action: 'GUARDIANS_LEGACY_IMPORTED',
    details: `Imported ${createdParents} guardian account(s) and ${createdLinks} student link(s) from existing student contact fields.`,
  });

  return { createdParents, createdLinks };
}
