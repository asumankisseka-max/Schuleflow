import { randomBytes } from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { AppError, recordAuditLog, withTenantScope } from '../../db/repository.ts';
import {
  admissionDrafts,
  admissionRecords,
  admissionSettings,
  classesStreams,
  feeInvoiceLines,
  feeInvoices,
  feeLedgerEntries,
  feeStructureLines,
  feeStructures,
  parentAccounts,
  parentStudentLinks,
  schools,
  studentQrTokens,
  students,
} from '../../db/schema.ts';
import { generateOpaqueToken, sealSecretToken, sha256Hex } from '../../lib/passwordAuth.ts';
import { isSchoolModuleEnabled } from '../modulesRepo.ts';

export interface AdmissionActor {
  uid: string;
  email: string;
  name: string;
  role: string;
}

export interface AdmissionGuardianInput {
  existingParentId?: string;
  fullName: string;
  phone: string;
  email?: string;
  relationship: string;
  isPrimary?: boolean;
  contactConsent?: boolean;
  receivesNotices?: boolean;
}

export interface CompleteAdmissionInput {
  fullName: string;
  gender: 'M' | 'F';
  dateOfBirth?: string;
  classId: string;
  academicYear: string;
  term: string;
  combinationId?: string;
  customAdmissionNo?: string;
  guardians: AdmissionGuardianInput[];
  feeStructureId?: string;
  notes?: string;
  issueQr?: boolean;
  draftId?: string;
}

function formatAdmissionNo(pattern: string, schoolCode: string, year: number, seq: number): string {
  const cleanCode = (schoolCode || 'SCH').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6);
  let out = pattern
    .replace(/\{SCHOOL\}/gi, cleanCode)
    .replace(/\{YEAR\}/gi, String(year));
  const seqMatch = out.match(/\{SEQ:(\d+)\}/i);
  if (seqMatch) {
    const pad = Math.max(1, Math.min(8, Number(seqMatch[1])));
    out = out.replace(seqMatch[0], String(seq).padStart(pad, '0'));
  } else {
    out = out.replace(/\{SEQ\}/gi, String(seq).padStart(4, '0'));
  }
  return out;
}

async function allocateAdmissionNumberTx(
  tx: { execute: (q: ReturnType<typeof sql>) => Promise<unknown> },
  schoolId: string,
  schoolCode: string,
  year: number
): Promise<string> {
  const rows = (await tx.execute(sql`
    INSERT INTO ${admissionSettings} (school_id, number_pattern, next_seq, current_year, updated_at)
    VALUES (${schoolId}, '{SCHOOL}-{YEAR}-{SEQ:4}', 2, ${year}, now())
    ON CONFLICT (school_id) DO UPDATE
    SET next_seq = ${admissionSettings}.next_seq + 1,
        updated_at = now()
    RETURNING number_pattern, next_seq - 1 AS allocated_seq
  `)) as unknown as Array<{ number_pattern: string; allocated_seq: number | string }>;

  const pattern = rows[0]?.number_pattern || '{SCHOOL}-{YEAR}-{SEQ:4}';
  const seq = Number(rows[0]?.allocated_seq ?? 1);
  return formatAdmissionNo(pattern, schoolCode, year, seq);
}

export async function getOrInitAdmissionSettings(schoolId: string) {
  return withTenantScope(schoolId, async (tx) => {
    const rows = await tx
      .select()
      .from(admissionSettings)
      .where(eq(admissionSettings.schoolId, schoolId))
      .limit(1);
    if (rows[0]) return rows[0];
    const [inserted] = await tx
      .insert(admissionSettings)
      .values({
        schoolId,
        numberPattern: '{SCHOOL}-{YEAR}-{SEQ:4}',
        nextSeq: 1,
        currentYear: new Date().getFullYear(),
        defaultAcademicYear: String(new Date().getFullYear()),
        defaultTerm: 'Term I',
        requireGuardian: true,
        autoIssueQr: true,
        updatedBy: 'system',
      })
      .onConflictDoNothing()
      .returning();
    if (inserted) return inserted;
    const retry = await tx
      .select()
      .from(admissionSettings)
      .where(eq(admissionSettings.schoolId, schoolId))
      .limit(1);
    return retry[0];
  });
}

export async function updateAdmissionSettings(
  schoolId: string,
  patch: {
    numberPattern?: string;
    defaultAcademicYear?: string;
    defaultTerm?: string;
    requireGuardian?: boolean;
    autoIssueQr?: boolean;
  },
  actor: AdmissionActor
) {
  await getOrInitAdmissionSettings(schoolId);
  const updated = await withTenantScope(schoolId, async (tx) => {
    const [row] = await tx
      .update(admissionSettings)
      .set({
        ...(patch.numberPattern ? { numberPattern: patch.numberPattern.trim() } : {}),
        ...(patch.defaultAcademicYear ? { defaultAcademicYear: patch.defaultAcademicYear.trim() } : {}),
        ...(patch.defaultTerm ? { defaultTerm: patch.defaultTerm.trim() } : {}),
        ...(patch.requireGuardian !== undefined ? { requireGuardian: patch.requireGuardian } : {}),
        ...(patch.autoIssueQr !== undefined ? { autoIssueQr: patch.autoIssueQr } : {}),
        updatedBy: actor.uid,
        updatedAt: new Date(),
      })
      .where(eq(admissionSettings.schoolId, schoolId))
      .returning();
    return row;
  });

  await recordAuditLog({
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    schoolId,
    action: 'ADMISSION_SETTINGS_UPDATED',
    details: `Updated admission numbering pattern to "${updated.numberPattern}".`,
  });
  return updated;
}

export async function checkDuplicateStudent(
  schoolId: string,
  params: { fullName: string; dateOfBirth?: string; classId?: string }
) {
  const cleanName = params.fullName.trim().toLowerCase();
  if (cleanName.length < 3) return [];
  return withTenantScope(schoolId, async (tx) => {
    const all = await tx.select().from(students).where(eq(students.schoolId, schoolId));
    return all
      .filter((s) => {
        const sameName = s.fullName.trim().toLowerCase() === cleanName;
        const sameDob = Boolean(params.dateOfBirth && s.dateOfBirth && s.dateOfBirth === params.dateOfBirth);
        const sameClass = Boolean(params.classId && s.classId === params.classId);
        return sameName && (sameDob || sameClass || !params.dateOfBirth);
      })
      .map((s) => ({
        id: s.id,
        admissionNo: s.admissionNo,
        fullName: s.fullName,
        dateOfBirth: s.dateOfBirth,
        classId: s.classId,
        status: s.status,
      }));
  });
}

export async function listAdmissionDrafts(schoolId: string) {
  return withTenantScope(schoolId, async (tx) =>
    tx
      .select()
      .from(admissionDrafts)
      .where(eq(admissionDrafts.schoolId, schoolId))
      .orderBy(desc(admissionDrafts.updatedAt))
      .limit(50)
  );
}

export async function saveAdmissionDraft(
  schoolId: string,
  params: { id?: string; step: number; fullName: string; payload: Record<string, unknown> },
  actor: AdmissionActor
) {
  const id = params.id?.trim() || `adm-d-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
  const now = new Date();
  return withTenantScope(schoolId, async (tx) => {
    const [saved] = await tx
      .insert(admissionDrafts)
      .values({
        id,
        schoolId,
        step: Math.max(1, Math.min(5, params.step)),
        fullName: params.fullName.trim(),
        payload: params.payload,
        createdBy: actor.uid,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [admissionDrafts.id],
        set: {
          step: Math.max(1, Math.min(5, params.step)),
          fullName: params.fullName.trim(),
          payload: params.payload,
          updatedAt: now,
        },
      })
      .returning();
    return saved;
  });
}

export async function deleteAdmissionDraft(schoolId: string, draftId: string) {
  await withTenantScope(schoolId, async (tx) => {
    await tx
      .delete(admissionDrafts)
      .where(and(eq(admissionDrafts.schoolId, schoolId), eq(admissionDrafts.id, draftId)));
  });
  return { ok: true };
}

export async function completeAdmissionTransaction(
  schoolId: string,
  input: CompleteAdmissionInput,
  actor: AdmissionActor,
  entrySource: 'wizard' | 'bulk_import' = 'wizard'
) {
  const feesEnabled = input.feeStructureId
    ? await isSchoolModuleEnabled(schoolId, 'fees')
    : false;
  const year = Number(input.academicYear) || new Date().getFullYear();

  const result = await withTenantScope(schoolId, async (tx) => {
    const [schoolRows, clsRows] = await Promise.all([
      tx.select().from(schools).where(eq(schools.id, schoolId)).limit(1),
      tx
        .select()
        .from(classesStreams)
        .where(and(eq(classesStreams.schoolId, schoolId), eq(classesStreams.id, input.classId)))
        .limit(1),
    ]);

    const school = schoolRows[0];
    const cls = clsRows[0];
    if (!school) throw new AppError('School not found.', 404);
    if (!cls) throw new AppError('Selected class does not belong to this school.', 400);

    const admissionNo = input.customAdmissionNo?.trim()
      ? input.customAdmissionNo.trim().toUpperCase()
      : await allocateAdmissionNumberTx(tx, schoolId, school.schoolCode, year);

    const existingAdm = await tx
      .select({ id: students.id })
      .from(students)
      .where(and(eq(students.schoolId, schoolId), eq(students.admissionNo, admissionNo)))
      .limit(1);
    if (existingAdm[0]) {
      throw new AppError(`Admission number "${admissionNo}" is already in use.`, 409);
    }

    const studentId = `stu-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
    const primaryGuardian = input.guardians.find((g) => g.isPrimary) ?? input.guardians[0];

    const [createdStudent] = await tx
      .insert(students)
      .values({
        id: studentId,
        schoolId,
        studentId: admissionNo,
        admissionNo,
        fullName: input.fullName.trim(),
        gender: input.gender,
        dateOfBirth: input.dateOfBirth?.trim() || null,
        classId: cls.id,
        academicYear: input.academicYear.trim(),
        status: 'active',
        combinationId: input.combinationId?.trim() || null,
        parentName: primaryGuardian?.fullName?.trim() || null,
        parentContact: primaryGuardian?.phone?.trim() || null,
        feesBalance: 'Cleared',
      })
      .returning();

    // Guardians & activation codes
    const guardianIds: string[] = [];
    const activationSlips: Array<{
      parentId: string;
      fullName: string;
      username: string;
      phone: string;
      activationCode: string | null;
      isExisting: boolean;
    }> = [];

    for (let i = 0; i < input.guardians.length; i++) {
      const g = input.guardians[i];
      let parentId = g.existingParentId?.trim() || null;
      let isExisting = false;
      let activationCode: string | null = null;
      let username = '';

      if (parentId) {
        const found = await tx
          .select()
          .from(parentAccounts)
          .where(and(eq(parentAccounts.schoolId, schoolId), eq(parentAccounts.id, parentId)))
          .limit(1);
        if (found[0]) {
          isExisting = true;
          username = found[0].username;
        } else {
          parentId = null;
        }
      }

      if (!parentId) {
        parentId = `par-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
        const slug =
          g.fullName
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '')
            .slice(0, 10) || 'guardian';
        username = `${slug}_${randomBytes(2).toString('hex')}`;
        activationCode = randomBytes(4).toString('hex').toUpperCase();
        await tx.insert(parentAccounts).values({
          id: parentId,
          schoolId,
          uid: `parent:${schoolId}:${parentId}`,
          fullName: g.fullName.trim(),
          username,
          phone: g.phone.trim(),
          email: g.email?.trim() || null,
          status: 'pending_activation',
          activationCodeHash: sha256Hex(activationCode),
          activationExpiresAt: new Date(Date.now() + 14 * 86400 * 1000),
          mustChangePassword: true,
          contactConsent: Boolean(g.contactConsent),
          receivesNotices: Boolean(g.receivesNotices),
        });
      }

      guardianIds.push(parentId);
      const isPrimary = g.isPrimary !== undefined ? g.isPrimary : i === 0;
      await tx.insert(parentStudentLinks).values({
        id: `psl-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`,
        schoolId,
        parentId,
        studentId,
        relationship: g.relationship?.trim() || 'Parent / Guardian',
        isPrimary,
        status: 'active',
        canViewResults: true,
        canViewAttendance: true,
        canViewFees: true,
      });

      activationSlips.push({
        parentId,
        fullName: g.fullName.trim(),
        username,
        phone: g.phone.trim(),
        activationCode,
        isExisting,
      });
    }

    // Student QR token
    let qrTokenId: string | null = null;
    let qrTokenHint: string | null = null;
    if (input.issueQr !== false) {
      const rawToken = `sft_${generateOpaqueToken(18)}`;
      const tokHash = sha256Hex(rawToken);
      qrTokenHint = `...${rawToken.slice(-6)}`;
      qrTokenId = `sqr-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
      await tx.insert(studentQrTokens).values({
        id: qrTokenId,
        schoolId,
        studentId,
        tokenHash: tokHash,
        encryptedToken: sealSecretToken(rawToken),
        tokenHint: qrTokenHint,
        status: 'active',
        createdBy: actor.uid,
      });
    }

    // Optional opening fee invoice if Fees module is enabled
    let openingInvoiceId: string | null = null;
    let openingInvoiceTotalUgx: number | null = null;
    if (feesEnabled && input.feeStructureId) {
      const [stRows, stLines] = await Promise.all([
        tx
          .select()
          .from(feeStructures)
          .where(and(eq(feeStructures.schoolId, schoolId), eq(feeStructures.id, input.feeStructureId)))
          .limit(1),
        tx
          .select()
          .from(feeStructureLines)
          .where(
            and(
              eq(feeStructureLines.schoolId, schoolId),
              eq(feeStructureLines.structureId, input.feeStructureId)
            )
          ),
      ]);
      if (stRows[0] && stLines.length > 0) {
        openingInvoiceId = `inv-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
        openingInvoiceTotalUgx = stLines.reduce((s, l) => s + l.amountUgx, 0);
        const cleanCode = school.schoolCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6);
        const invNo = `INV-${cleanCode}-${year}-${randomBytes(3).toString('hex').toUpperCase()}`;
        const now = new Date();
        await tx.insert(feeInvoices).values({
          id: openingInvoiceId,
          schoolId,
          invoiceNo: invNo,
          studentId,
          structureId: stRows[0].id,
          term: input.term,
          academicYear: input.academicYear,
          totalUgx: openingInvoiceTotalUgx,
          status: 'unpaid',
          notes: `Admission opening invoice — ${stRows[0].name}`,
          issuedBy: actor.uid,
          issuedAt: now,
        });
        for (const l of stLines) {
          await tx.insert(feeInvoiceLines).values({
            id: `il-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`,
            schoolId,
            invoiceId: openingInvoiceId,
            feeItemId: l.feeItemId,
            label: l.label,
            amountUgx: l.amountUgx,
          });
        }
        await tx.insert(feeLedgerEntries).values({
          id: `fle-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`,
          schoolId,
          studentId,
          entryType: 'invoice',
          direction: 'debit',
          amountUgx: openingInvoiceTotalUgx,
          invoiceId: openingInvoiceId,
          description: `Opening fee invoice (${stRows[0].name})`,
          term: input.term,
          academicYear: input.academicYear,
          createdBy: actor.uid,
          createdByName: actor.name,
          createdAt: now,
        });
      }
    }

    // Record admission record
    const admissionRecordId = `adm-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
    const [admissionRecord] = await tx
      .insert(admissionRecords)
      .values({
        id: admissionRecordId,
        schoolId,
        admissionNo,
        studentId,
        classId: cls.id,
        academicYear: input.academicYear.trim(),
        term: input.term.trim(),
        entrySource,
        openingInvoiceId,
        guardianIds,
        qrTokenId,
        admittedBy: actor.uid,
        admittedByName: actor.name,
        notes: input.notes?.trim() || null,
      })
      .returning();

    if (input.draftId) {
      await tx
        .delete(admissionDrafts)
        .where(and(eq(admissionDrafts.schoolId, schoolId), eq(admissionDrafts.id, input.draftId)));
    }

    return {
      admission: admissionRecord,
      student: createdStudent,
      className: cls.name,
      schoolName: school.name,
      schoolCode: school.schoolCode,
      qrTokenHint,
      activationSlips,
      openingInvoiceId,
      openingInvoiceTotalUgx,
    };
  });

  await recordAuditLog({
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    schoolId,
    action: entrySource === 'bulk_import' ? 'STUDENT_ADMITTED_BULK' : 'STUDENT_ADMITTED',
    details: `Admitted ${result.student.fullName} (${result.admission.admissionNo}) into ${result.className} with ${result.activationSlips.length} guardian(s).`,
  });

  return result;
}

export async function listAdmissions(
  schoolId: string,
  filters?: { classId?: string; academicYear?: string; term?: string; search?: string }
) {
  return withTenantScope(schoolId, async (tx) => {
    const conditions = [eq(admissionRecords.schoolId, schoolId)];
    if (filters?.classId) conditions.push(eq(admissionRecords.classId, filters.classId));
    if (filters?.academicYear) conditions.push(eq(admissionRecords.academicYear, filters.academicYear));
    if (filters?.term) conditions.push(eq(admissionRecords.term, filters.term));

    const [records, stuRows, clsRows] = await Promise.all([
      tx
        .select()
        .from(admissionRecords)
        .where(and(...conditions))
        .orderBy(desc(admissionRecords.admittedAt))
        .limit(300),
      tx.select().from(students).where(eq(students.schoolId, schoolId)),
      tx.select().from(classesStreams).where(eq(classesStreams.schoolId, schoolId)),
    ]);

    const stuMap = new Map(stuRows.map((s) => [s.id, s]));
    const clsMap = new Map(clsRows.map((c) => [c.id, c.name]));
    const q = filters?.search?.trim().toLowerCase() || '';

    return records
      .map((r) => {
        const stu = stuMap.get(r.studentId);
        return {
          id: r.id,
          admissionNo: r.admissionNo,
          studentId: r.studentId,
          fullName: stu?.fullName ?? r.studentId,
          gender: stu?.gender ?? 'M',
          classId: r.classId,
          className: clsMap.get(r.classId) ?? r.classId,
          academicYear: r.academicYear,
          term: r.term,
          entrySource: r.entrySource,
          guardianCount: Array.isArray(r.guardianIds) ? r.guardianIds.length : 0,
          hasQr: Boolean(r.qrTokenId),
          hasOpeningInvoice: Boolean(r.openingInvoiceId),
          admittedByName: r.admittedByName,
          admittedAt: r.admittedAt.toISOString(),
        };
      })
      .filter(
        (row) =>
          !q ||
          row.fullName.toLowerCase().includes(q) ||
          row.admissionNo.toLowerCase().includes(q) ||
          row.className.toLowerCase().includes(q)
      );
  });
}

export async function bulkImportAdmissions(
  schoolId: string,
  rows: Array<{
    fullName: string;
    gender: 'M' | 'F';
    dateOfBirth?: string;
    className: string;
    academicYear: string;
    term: string;
    guardianName?: string;
    guardianPhone?: string;
    relationship?: string;
  }>,
  dryRun: boolean,
  actor: AdmissionActor
) {
  const classes = await withTenantScope(schoolId, async (tx) =>
    tx.select().from(classesStreams).where(eq(classesStreams.schoolId, schoolId))
  );
  const byName = new Map(classes.map((c) => [c.name.trim().toLowerCase(), c]));
  const byId = new Map(classes.map((c) => [c.id, c]));

  const results: Array<{
    rowNumber: number;
    fullName: string;
    className: string;
    status: 'ok' | 'error';
    error?: string;
    admissionNo?: string;
  }> = [];

  let importedCount = 0;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const rowNumber = i + 1;
    const name = String(r.fullName || '').trim();
    const clsKey = String(r.className || '').trim().toLowerCase();
    const cls = byName.get(clsKey) || byId.get(String(r.className || '').trim());

    if (name.length < 2) {
      results.push({ rowNumber, fullName: name || '(empty)', className: r.className, status: 'error', error: 'Full name is required.' });
      continue;
    }
    if (!['M', 'F'].includes(r.gender)) {
      results.push({ rowNumber, fullName: name, className: r.className, status: 'error', error: 'Gender must be M or F.' });
      continue;
    }
    if (!cls) {
      results.push({ rowNumber, fullName: name, className: r.className, status: 'error', error: `Class "${r.className}" not found.` });
      continue;
    }

    if (dryRun) {
      results.push({ rowNumber, fullName: name, className: cls.name, status: 'ok' });
      continue;
    }

    try {
      const guardians: AdmissionGuardianInput[] =
        r.guardianName?.trim() && r.guardianPhone?.trim()
          ? [
              {
                fullName: r.guardianName.trim(),
                phone: r.guardianPhone.trim(),
                relationship: r.relationship?.trim() || 'Parent / Guardian',
                isPrimary: true,
              },
            ]
          : [];
      const created = await completeAdmissionTransaction(
        schoolId,
        {
          fullName: name,
          gender: r.gender,
          dateOfBirth: r.dateOfBirth,
          classId: cls.id,
          academicYear: r.academicYear || String(new Date().getFullYear()),
          term: r.term || 'Term I',
          guardians,
          issueQr: true,
        },
        actor,
        'bulk_import'
      );
      results.push({
        rowNumber,
        fullName: name,
        className: cls.name,
        status: 'ok',
        admissionNo: created.admission.admissionNo,
      });
      importedCount++;
    } catch (err) {
      results.push({
        rowNumber,
        fullName: name,
        className: cls.name,
        status: 'error',
        error: err instanceof Error ? err.message : 'Failed to admit student.',
      });
    }
  }

  return {
    dryRun,
    importedCount,
    validCount: results.filter((r) => r.status === 'ok').length,
    errorCount: results.filter((r) => r.status === 'error').length,
    rows: results,
  };
}
