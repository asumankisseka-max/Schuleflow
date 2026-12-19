import { randomBytes } from 'node:crypto';
import { and, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { AppError, recordAuditLog, withTenantScope } from '../../db/repository.ts';
import {
  classesStreams,
  feeInvoiceLines,
  feeInvoices,
  feeItems,
  feeLedgerEntries,
  feePayments,
  feeStructureLines,
  feeStructures,
  parentAccounts,
  parentStudentLinks,
  schools,
  studentQrTokens,
  students,
} from '../../db/schema.ts';
import { sha256Hex } from '../../lib/passwordAuth.ts';
import { recordParentAccessEvent } from '../guardians/guardiansRepo.ts';
import { getSchoolModuleSettings } from '../modulesRepo.ts';
import { allocateNextReceiptNumber } from './receiptSequence.ts';

export type PaymentMethod =
  | 'cash'
  | 'bank_deposit'
  | 'mobile_money_manual'
  | 'cheque'
  | 'bursary'
  | 'adjustment';

export interface FeesActor {
  uid: string;
  email: string;
  name: string;
  role: string;
}

export interface FeesModuleSettings {
  holdReportsAboveUgx: number | null; // null = disabled
}

function assertWholeUgx(amount: number, label = 'Amount', allowZero = false): number {
  if (!Number.isFinite(amount) || !Number.isInteger(amount)) {
    throw new AppError(`${label} must be a whole UGX shilling integer (no decimals).`, 400);
  }
  if (allowZero ? amount < 0 : amount <= 0) {
    throw new AppError(
      allowZero ? `${label} cannot be negative.` : `${label} must be greater than UGX 0.`,
      400
    );
  }
  return amount;
}

export function formatUgx(amount: number): string {
  const n = Math.trunc(Number(amount) || 0);
  const sign = n < 0 ? '-' : '';
  return `${sign}UGX ${Math.abs(n).toLocaleString('en-UG')}`;
}

export async function getFeesSettings(schoolId: string): Promise<FeesModuleSettings> {
  const raw = await getSchoolModuleSettings<{ holdReportsAboveUgx?: unknown }>(schoolId, 'fees');
  const val = raw?.holdReportsAboveUgx;
  if (val === null || val === undefined || val === '') {
    return { holdReportsAboveUgx: null };
  }
  const num = Number(val);
  return {
    holdReportsAboveUgx: Number.isInteger(num) && num >= 0 ? num : null,
  };
}

export async function listFeeSetup(schoolId: string) {
  return withTenantScope(schoolId, async (tx) => {
    const [items, structures, lines, classes] = await Promise.all([
      tx.select().from(feeItems).where(eq(feeItems.schoolId, schoolId)).orderBy(feeItems.code),
      tx
        .select()
        .from(feeStructures)
        .where(eq(feeStructures.schoolId, schoolId))
        .orderBy(desc(feeStructures.createdAt)),
      tx.select().from(feeStructureLines).where(eq(feeStructureLines.schoolId, schoolId)),
      tx.select().from(classesStreams).where(eq(classesStreams.schoolId, schoolId)),
    ]);

    const clsMap = new Map(classes.map((c) => [c.id, c.name]));

    return {
      items,
      structures: structures.map((st) => {
        const stLines = lines.filter((l) => l.structureId === st.id);
        return {
          ...st,
          className: st.classId ? (clsMap.get(st.classId) ?? st.classId) : 'All classes',
          totalUgx: stLines.reduce((sum, l) => sum + l.amountUgx, 0),
          lines: stLines,
        };
      }),
    };
  });
}

export async function upsertFeeItem(
  schoolId: string,
  input: {
    id?: string;
    code: string;
    name: string;
    description?: string;
    defaultAmountUgx: number;
    isOptional?: boolean;
    active?: boolean;
  },
  actor: FeesActor
) {
  const amount = assertWholeUgx(input.defaultAmountUgx, 'Default amount', true);
  const code = input.code.trim().toUpperCase();
  const id = input.id?.trim() || `fi-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
  const now = new Date();

  const saved = await withTenantScope(schoolId, async (tx) => {
    const existing = await tx
      .select()
      .from(feeItems)
      .where(and(eq(feeItems.schoolId, schoolId), eq(feeItems.id, id)))
      .limit(1);

    if (existing[0]) {
      const [upd] = await tx
        .update(feeItems)
        .set({
          code,
          name: input.name.trim(),
          description: input.description?.trim() || null,
          defaultAmountUgx: amount,
          isOptional: Boolean(input.isOptional),
          active: input.active ?? true,
          updatedAt: now,
        })
        .where(and(eq(feeItems.schoolId, schoolId), eq(feeItems.id, id)))
        .returning();
      return upd;
    }

    const [ins] = await tx
      .insert(feeItems)
      .values({
        id,
        schoolId,
        code,
        name: input.name.trim(),
        description: input.description?.trim() || null,
        defaultAmountUgx: amount,
        isOptional: Boolean(input.isOptional),
        active: input.active ?? true,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    return ins;
  });

  await recordAuditLog({
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    schoolId,
    action: 'FEE_ITEM_SAVED',
    details: `Saved fee item ${saved.code} (${saved.name}) default ${formatUgx(saved.defaultAmountUgx)}.`,
  });

  return saved;
}

export async function createFeeStructure(
  schoolId: string,
  input: {
    name: string;
    classId?: string | null;
    term: string;
    academicYear: string;
    boardingStatus?: 'all' | 'day' | 'boarding';
    lines: Array<{ feeItemId: string; label?: string; amountUgx: number }>;
  },
  actor: FeesActor
) {
  if (!input.lines.length) {
    throw new AppError('Add at least one fee item line to the structure.', 400);
  }
  const validatedLines = input.lines.map((l) => ({
    ...l,
    amountUgx: assertWholeUgx(l.amountUgx, l.label || 'Fee line amount', true),
  }));

  const structureId = `fs-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
  const now = new Date();

  const saved = await withTenantScope(schoolId, async (tx) => {
    const items = await tx
      .select()
      .from(feeItems)
      .where(
        and(
          eq(feeItems.schoolId, schoolId),
          inArray(
            feeItems.id,
            validatedLines.map((l) => l.feeItemId)
          )
        )
      );
    const itemMap = new Map(items.map((i) => [i.id, i]));

    const [st] = await tx
      .insert(feeStructures)
      .values({
        id: structureId,
        schoolId,
        name: input.name.trim(),
        classId: input.classId?.trim() || null,
        term: input.term.trim(),
        academicYear: input.academicYear.trim(),
        boardingStatus: input.boardingStatus ?? 'all',
        active: true,
        createdBy: actor.uid,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const lineRows = [];
    for (const l of validatedLines) {
      const item = itemMap.get(l.feeItemId);
      if (!item) throw new AppError(`Fee item ${l.feeItemId} not found in this school.`, 400);
      const [inserted] = await tx
        .insert(feeStructureLines)
        .values({
          id: `fsl-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`,
          schoolId,
          structureId,
          feeItemId: item.id,
          label: l.label?.trim() || item.name,
          amountUgx: l.amountUgx,
        })
        .returning();
      lineRows.push(inserted);
    }

    return { ...st, lines: lineRows, totalUgx: lineRows.reduce((s, r) => s + r.amountUgx, 0) };
  });

  await recordAuditLog({
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    schoolId,
    action: 'FEE_STRUCTURE_CREATED',
    details: `Created fee structure "${saved.name}" (${saved.term} ${saved.academicYear}) totaling ${formatUgx(saved.totalUgx)}.`,
  });

  return saved;
}

export async function generateInvoicesFromStructure(
  schoolId: string,
  params: {
    structureId: string;
    classId?: string;
    studentIds?: string[];
    dueDate?: string;
  },
  actor: FeesActor
) {
  const result = await withTenantScope(schoolId, async (tx) => {
    const [stRows, stLines, schoolRows] = await Promise.all([
      tx
        .select()
        .from(feeStructures)
        .where(and(eq(feeStructures.schoolId, schoolId), eq(feeStructures.id, params.structureId)))
        .limit(1),
      tx
        .select()
        .from(feeStructureLines)
        .where(
          and(
            eq(feeStructureLines.schoolId, schoolId),
            eq(feeStructureLines.structureId, params.structureId)
          )
        ),
      tx.select({ schoolCode: schools.schoolCode }).from(schools).where(eq(schools.id, schoolId)).limit(1),
    ]);

    const structure = stRows[0];
    if (!structure) throw new AppError('Fee structure not found.', 404);
    if (stLines.length === 0) throw new AppError('Fee structure has no line items.', 400);

    const totalUgx = stLines.reduce((s, l) => s + l.amountUgx, 0);
    const targetClassId = params.classId || structure.classId || undefined;

    const stuConditions = [eq(students.schoolId, schoolId), eq(students.status, 'active')];
    if (targetClassId) stuConditions.push(eq(students.classId, targetClassId));
    if (params.studentIds && params.studentIds.length > 0) {
      stuConditions.push(inArray(students.id, params.studentIds));
    }

    const targetStudents = await tx.select().from(students).where(and(...stuConditions));
    const existingInvoices = await tx
      .select({ studentId: feeInvoices.studentId })
      .from(feeInvoices)
      .where(
        and(
          eq(feeInvoices.schoolId, schoolId),
          eq(feeInvoices.structureId, structure.id),
          eq(feeInvoices.term, structure.term),
          eq(feeInvoices.academicYear, structure.academicYear)
        )
      );
    const alreadyInvoiced = new Set(existingInvoices.map((i) => i.studentId));
    const schoolCode = (schoolRows[0]?.schoolCode || 'SCH').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6);

    let createdCount = 0;
    let skippedCount = 0;
    const now = new Date();

    for (const stu of targetStudents) {
      if (alreadyInvoiced.has(stu.id)) {
        skippedCount++;
        continue;
      }
      const invId = `inv-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
      const invNo = `INV-${schoolCode}-${structure.academicYear}-${randomBytes(3).toString('hex').toUpperCase()}`;

      await tx.insert(feeInvoices).values({
        id: invId,
        schoolId,
        invoiceNo: invNo,
        studentId: stu.id,
        structureId: structure.id,
        term: structure.term,
        academicYear: structure.academicYear,
        dueDate: params.dueDate || null,
        totalUgx,
        status: 'unpaid',
        notes: structure.name,
        issuedBy: actor.uid,
        issuedAt: now,
      });

      for (const l of stLines) {
        await tx.insert(feeInvoiceLines).values({
          id: `il-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`,
          schoolId,
          invoiceId: invId,
          feeItemId: l.feeItemId,
          label: l.label,
          amountUgx: l.amountUgx,
        });
      }

      await tx.insert(feeLedgerEntries).values({
        id: `fle-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`,
        schoolId,
        studentId: stu.id,
        entryType: 'invoice',
        direction: 'debit',
        amountUgx: totalUgx,
        invoiceId: invId,
        description: `${structure.name} (${structure.term} ${structure.academicYear})`,
        term: structure.term,
        academicYear: structure.academicYear,
        createdBy: actor.uid,
        createdByName: actor.name,
        createdAt: now,
      });

      createdCount++;
    }

    return { createdCount, skippedCount, totalUgxPerStudent: totalUgx };
  });

  await recordAuditLog({
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    schoolId,
    action: 'FEE_INVOICES_GENERATED',
    details: `Generated ${result.createdCount} invoice(s) (${result.skippedCount} skipped) from structure ${params.structureId} at ${formatUgx(result.totalUgxPerStudent)} each.`,
  });

  return result;
}

export async function createSingleCustomInvoice(
  schoolId: string,
  params: {
    studentId: string;
    term: string;
    academicYear: string;
    dueDate?: string;
    notes?: string;
    lines: Array<{ label: string; amountUgx: number; feeItemId?: string }>;
  },
  actor: FeesActor
) {
  if (!params.lines.length) {
    throw new AppError('Add at least one invoice line.', 400);
  }
  const validated = params.lines.map((l) => ({
    ...l,
    label: l.label.trim(),
    amountUgx: assertWholeUgx(l.amountUgx, l.label, false),
  }));
  const totalUgx = validated.reduce((s, l) => s + l.amountUgx, 0);

  return withTenantScope(schoolId, async (tx) => {
    const [stuRows, schoolRows] = await Promise.all([
      tx
        .select()
        .from(students)
        .where(and(eq(students.schoolId, schoolId), eq(students.id, params.studentId)))
        .limit(1),
      tx.select({ schoolCode: schools.schoolCode }).from(schools).where(eq(schools.id, schoolId)).limit(1),
    ]);
    if (!stuRows[0]) throw new AppError('Student not found in this school.', 404);

    const schoolCode = (schoolRows[0]?.schoolCode || 'SCH').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6);
    const invId = `inv-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
    const invNo = `INV-${schoolCode}-${params.academicYear}-${randomBytes(3).toString('hex').toUpperCase()}`;
    const now = new Date();

    const [inv] = await tx
      .insert(feeInvoices)
      .values({
        id: invId,
        schoolId,
        invoiceNo: invNo,
        studentId: params.studentId,
        term: params.term,
        academicYear: params.academicYear,
        dueDate: params.dueDate || null,
        totalUgx,
        status: 'unpaid',
        notes: params.notes?.trim() || null,
        issuedBy: actor.uid,
        issuedAt: now,
      })
      .returning();

    for (const l of validated) {
      await tx.insert(feeInvoiceLines).values({
        id: `il-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`,
        schoolId,
        invoiceId: invId,
        feeItemId: l.feeItemId || null,
        label: l.label,
        amountUgx: l.amountUgx,
      });
    }

    await tx.insert(feeLedgerEntries).values({
      id: `fle-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`,
      schoolId,
      studentId: params.studentId,
      entryType: 'invoice',
      direction: 'debit',
      amountUgx: totalUgx,
      invoiceId: invId,
      description: params.notes?.trim() || `Term invoice (${params.term} ${params.academicYear})`,
      term: params.term,
      academicYear: params.academicYear,
      createdBy: actor.uid,
      createdByName: actor.name,
      createdAt: now,
    });

    return inv;
  });
}

export async function recordManualPayment(
  schoolId: string,
  params: {
    studentId: string;
    invoiceId?: string | null;
    amountUgx: number;
    paymentMethod: PaymentMethod;
    reference?: string;
    payerName?: string;
    notes?: string;
    paidAt?: string;
    provider?: string | null;
    externalReference?: string | null;
    idempotencyKey?: string | null;
  },
  actor: FeesActor
) {
  const amountUgx = assertWholeUgx(params.amountUgx, 'Payment amount', false);
  const year = new Date().getFullYear();

  const saved = await withTenantScope(schoolId, async (tx) => {
    if (params.idempotencyKey) {
      const existing = await tx
        .select()
        .from(feePayments)
        .where(
          and(
            eq(feePayments.schoolId, schoolId),
            eq(feePayments.idempotencyKey, params.idempotencyKey)
          )
        )
        .limit(1);
      if (existing[0]) {
        return { payment: existing[0], duplicate: true, studentName: existing[0].studentId, balanceUgx: 0 };
      }
    }

    const [stuRows, schoolRows] = await Promise.all([
      tx
        .select()
        .from(students)
        .where(and(eq(students.schoolId, schoolId), eq(students.id, params.studentId)))
        .limit(1),
      tx.select({ schoolCode: schools.schoolCode, name: schools.name }).from(schools).where(eq(schools.id, schoolId)).limit(1),
    ]);

    const stu = stuRows[0];
    if (!stu) throw new AppError('Student not found in this school.', 404);
    const schoolCode = schoolRows[0]?.schoolCode || 'SCH';

    const receiptNo = await allocateNextReceiptNumber(tx, schoolId, schoolCode, year);
    const paymentId = `pay-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
    const now = new Date();
    const paidAt = params.paidAt ? new Date(params.paidAt) : now;

    const [payment] = await tx
      .insert(feePayments)
      .values({
        id: paymentId,
        schoolId,
        receiptNo,
        studentId: stu.id,
        invoiceId: params.invoiceId || null,
        amountUgx,
        paymentMethod: params.paymentMethod,
        reference: params.reference?.trim() || null,
        provider: params.provider?.trim() || null,
        externalReference: params.externalReference?.trim() || null,
        paidAt: Number.isNaN(paidAt.getTime()) ? now : paidAt,
        receivedBy: actor.uid,
        receivedByName: actor.name,
        payerName: params.payerName?.trim() || null,
        notes: params.notes?.trim() || null,
        isReversal: false,
        idempotencyKey: params.idempotencyKey || null,
        createdAt: now,
      })
      .returning();

    await tx.insert(feeLedgerEntries).values({
      id: `fle-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`,
      schoolId,
      studentId: stu.id,
      entryType: 'payment',
      direction: 'credit',
      amountUgx,
      invoiceId: params.invoiceId || null,
      paymentId,
      description: `Payment (${params.paymentMethod.replace(/_/g, ' ')}) · Receipt ${receiptNo}${params.reference ? ` · Ref: ${params.reference.trim()}` : ''}`,
      reason: params.notes?.trim() || null,
      createdBy: actor.uid,
      createdByName: actor.name,
      createdAt: now,
    });

    const balRows = (await tx.execute(sql`
      SELECT COALESCE(SUM(CASE WHEN direction = 'debit' THEN amount_ugx ELSE -amount_ugx END), 0)::int AS bal
      FROM ${feeLedgerEntries}
      WHERE school_id = ${schoolId} AND student_id = ${stu.id}
    `)) as unknown as Array<{ bal: number | string }>;
    const balanceUgx = Number(balRows[0]?.bal ?? 0);

    return { payment, duplicate: false, studentName: stu.fullName, balanceUgx };
  });

  if (!saved.duplicate) {
    await recordAuditLog({
      userId: actor.uid,
      userEmail: actor.email,
      userRole: actor.role,
      schoolId,
      action: 'FEE_PAYMENT_RECORDED',
      details: `Recorded payment ${saved.payment.receiptNo} of ${formatUgx(amountUgx)} (${params.paymentMethod}) for ${saved.studentName}. New balance: ${formatUgx(saved.balanceUgx)}.`,
    });
  }

  return saved;
}

export async function reverseFeePayment(
  schoolId: string,
  paymentId: string,
  reason: string,
  actor: FeesActor
) {
  const cleanReason = reason.trim();
  if (cleanReason.length < 3) {
    throw new AppError('A clear reason is required to reverse a payment.', 400);
  }

  const result = await withTenantScope(schoolId, async (tx) => {
    const [origRows, existingReversal, schoolRows] = await Promise.all([
      tx
        .select()
        .from(feePayments)
        .where(and(eq(feePayments.schoolId, schoolId), eq(feePayments.id, paymentId)))
        .limit(1),
      tx
        .select()
        .from(feePayments)
        .where(
          and(
            eq(feePayments.schoolId, schoolId),
            eq(feePayments.reversesPaymentId, paymentId),
            eq(feePayments.isReversal, true)
          )
        )
        .limit(1),
      tx.select({ schoolCode: schools.schoolCode }).from(schools).where(eq(schools.id, schoolId)).limit(1),
    ]);

    const orig = origRows[0];
    if (!orig) throw new AppError('Payment not found in this school.', 404);
    if (orig.isReversal) throw new AppError('Cannot reverse a reversal entry.', 400);
    if (existingReversal[0]) {
      throw new AppError(`Payment ${orig.receiptNo} has already been reversed.`, 409);
    }

    const schoolCode = schoolRows[0]?.schoolCode || 'SCH';
    const reversalReceiptNo = await allocateNextReceiptNumber(tx, schoolId, schoolCode);
    const revId = `rev-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
    const now = new Date();

    const [revPayment] = await tx
      .insert(feePayments)
      .values({
        id: revId,
        schoolId,
        receiptNo: reversalReceiptNo,
        studentId: orig.studentId,
        invoiceId: orig.invoiceId,
        amountUgx: orig.amountUgx,
        paymentMethod: 'adjustment',
        reference: `REV-${orig.receiptNo}`,
        paidAt: now,
        receivedBy: actor.uid,
        receivedByName: actor.name,
        notes: cleanReason,
        isReversal: true,
        reversesPaymentId: orig.id,
        reversalReason: cleanReason,
        createdAt: now,
      })
      .returning();

    const origEntry = await tx
      .select()
      .from(feeLedgerEntries)
      .where(and(eq(feeLedgerEntries.schoolId, schoolId), eq(feeLedgerEntries.paymentId, orig.id)))
      .limit(1);

    await tx.insert(feeLedgerEntries).values({
      id: `fle-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`,
      schoolId,
      studentId: orig.studentId,
      entryType: 'reversal',
      direction: 'debit',
      amountUgx: orig.amountUgx,
      invoiceId: orig.invoiceId,
      paymentId: revId,
      reversesEntryId: origEntry[0]?.id ?? null,
      description: `Reversal of receipt ${orig.receiptNo}`,
      reason: cleanReason,
      createdBy: actor.uid,
      createdByName: actor.name,
      createdAt: now,
    });

    return { originalReceiptNo: orig.receiptNo, reversal: revPayment };
  });

  await recordAuditLog({
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    schoolId,
    action: 'FEE_PAYMENT_REVERSED',
    details: `Reversed receipt ${result.originalReceiptNo} (${formatUgx(result.reversal.amountUgx)}) via ${result.reversal.receiptNo}. Reason: ${cleanReason}`,
  });

  return result;
}

export async function getStudentFeeStatement(schoolId: string, studentId: string) {
  return withTenantScope(schoolId, async (tx) => {
    const [stuRows, clsRows, schoolRows, ledgerRows, invoiceRows, paymentRows] = await Promise.all([
      tx
        .select()
        .from(students)
        .where(and(eq(students.schoolId, schoolId), eq(students.id, studentId)))
        .limit(1),
      tx.select().from(classesStreams).where(eq(classesStreams.schoolId, schoolId)),
      tx.select().from(schools).where(eq(schools.id, schoolId)).limit(1),
      tx
        .select()
        .from(feeLedgerEntries)
        .where(and(eq(feeLedgerEntries.schoolId, schoolId), eq(feeLedgerEntries.studentId, studentId)))
        .orderBy(feeLedgerEntries.createdAt),
      tx
        .select()
        .from(feeInvoices)
        .where(and(eq(feeInvoices.schoolId, schoolId), eq(feeInvoices.studentId, studentId)))
        .orderBy(desc(feeInvoices.issuedAt)),
      tx
        .select()
        .from(feePayments)
        .where(and(eq(feePayments.schoolId, schoolId), eq(feePayments.studentId, studentId)))
        .orderBy(desc(feePayments.paidAt)),
    ]);

    const stu = stuRows[0];
    if (!stu) throw new AppError('Student not found in this school.', 404);
    const clsMap = new Map(clsRows.map((c) => [c.id, c.name]));

    let runningBalance = 0;
    let totalDebits = 0;
    let totalCredits = 0;
    const entriesWithBalance = ledgerRows.map((e) => {
      if (e.direction === 'debit') {
        runningBalance += e.amountUgx;
        totalDebits += e.amountUgx;
      } else {
        runningBalance -= e.amountUgx;
        totalCredits += e.amountUgx;
      }
      return {
        ...e,
        createdAt: e.createdAt.toISOString(),
        runningBalanceUgx: runningBalance,
      };
    });

    const reversedIds = new Set(
      paymentRows.filter((p) => p.isReversal && p.reversesPaymentId).map((p) => p.reversesPaymentId!)
    );

    return {
      school: schoolRows[0]
        ? {
            name: schoolRows[0].name,
            schoolCode: schoolRows[0].schoolCode,
            address: schoolRows[0].address,
            phone: schoolRows[0].phone,
          }
        : null,
      student: {
        id: stu.id,
        fullName: stu.fullName,
        admissionNo: stu.admissionNo,
        classId: stu.classId,
        className: clsMap.get(stu.classId) ?? stu.classId,
      },
      summary: {
        totalBilledUgx: totalDebits,
        totalPaidUgx: totalCredits,
        balanceUgx: runningBalance,
      },
      invoices: invoiceRows.map((i) => ({ ...i, issuedAt: i.issuedAt.toISOString() })),
      payments: paymentRows.map((p) => ({
        ...p,
        paidAt: p.paidAt.toISOString(),
        createdAt: p.createdAt.toISOString(),
        reversed: reversedIds.has(p.id),
      })),
      ledger: entriesWithBalance,
    };
  });
}

export async function lookupStudentByQrOrSearch(schoolId: string, query: string, rawQr?: string) {
  return withTenantScope(schoolId, async (tx) => {
    const clsRows = await tx.select().from(classesStreams).where(eq(classesStreams.schoolId, schoolId));
    const clsMap = new Map(clsRows.map((c) => [c.id, c.name]));

    let targetStudents: Array<typeof students.$inferSelect> = [];
    if (rawQr?.trim()) {
      let cleanToken = rawQr.trim();
      try {
        if (cleanToken.startsWith('http://') || cleanToken.startsWith('https://')) {
          const u = new URL(cleanToken);
          cleanToken = (u.searchParams.get('student_qr') || u.searchParams.get('token') || cleanToken).trim();
        }
      } catch {
        // plain
      }
      const tokenHash = sha256Hex(cleanToken);
      const tokRows = await tx
        .select()
        .from(studentQrTokens)
        .where(and(eq(studentQrTokens.schoolId, schoolId), eq(studentQrTokens.tokenHash, tokenHash)))
        .limit(1);
      if (tokRows[0]) {
        targetStudents = await tx
          .select()
          .from(students)
          .where(and(eq(students.schoolId, schoolId), eq(students.id, tokRows[0].studentId)))
          .limit(1);
      }
    } else {
      const q = query.trim().toLowerCase();
      const all = await tx
        .select()
        .from(students)
        .where(and(eq(students.schoolId, schoolId), eq(students.status, 'active')));
      targetStudents = all
        .filter(
          (s) =>
            !q ||
            s.fullName.toLowerCase().includes(q) ||
            s.admissionNo.toLowerCase().includes(q)
        )
        .slice(0, 20);
    }

    if (targetStudents.length === 0) return [];

    const stuIds = targetStudents.map((s) => s.id);
    const entries = await tx
      .select({
        studentId: feeLedgerEntries.studentId,
        direction: feeLedgerEntries.direction,
        amountUgx: feeLedgerEntries.amountUgx,
      })
      .from(feeLedgerEntries)
      .where(and(eq(feeLedgerEntries.schoolId, schoolId), inArray(feeLedgerEntries.studentId, stuIds)));

    const balMap = new Map<string, number>();
    for (const e of entries) {
      const prev = balMap.get(e.studentId) ?? 0;
      balMap.set(e.studentId, prev + (e.direction === 'debit' ? e.amountUgx : -e.amountUgx));
    }

    return targetStudents.map((s) => ({
      studentId: s.id,
      fullName: s.fullName,
      admissionNo: s.admissionNo,
      classId: s.classId,
      className: clsMap.get(s.classId) ?? s.classId,
      balanceUgx: balMap.get(s.id) ?? 0,
    }));
  });
}

export async function getFeeArrearsAndSummary(schoolId: string, classId?: string) {
  return withTenantScope(schoolId, async (tx) => {
    const stuConditions = [eq(students.schoolId, schoolId), eq(students.status, 'active')];
    if (classId) stuConditions.push(eq(students.classId, classId));

    const [stuRows, clsRows, ledgerRows, settings] = await Promise.all([
      tx.select().from(students).where(and(...stuConditions)),
      tx.select().from(classesStreams).where(eq(classesStreams.schoolId, schoolId)),
      tx.select().from(feeLedgerEntries).where(eq(feeLedgerEntries.schoolId, schoolId)),
      getFeesSettings(schoolId),
    ]);
    const clsMap = new Map(clsRows.map((c) => [c.id, c.name]));

    const balMap = new Map<string, { billed: number; paid: number; bal: number }>();
    for (const e of ledgerRows) {
      const cur = balMap.get(e.studentId) ?? { billed: 0, paid: 0, bal: 0 };
      if (e.direction === 'debit') {
        cur.billed += e.amountUgx;
        cur.bal += e.amountUgx;
      } else {
        cur.paid += e.amountUgx;
        cur.bal -= e.amountUgx;
      }
      balMap.set(e.studentId, cur);
    }

    const rows = stuRows.map((s) => {
      const b = balMap.get(s.id) ?? { billed: 0, paid: 0, bal: 0 };
      return {
        studentId: s.id,
        fullName: s.fullName,
        admissionNo: s.admissionNo,
        classId: s.classId,
        className: clsMap.get(s.classId) ?? s.classId,
        billedUgx: b.billed,
        paidUgx: b.paid,
        balanceUgx: b.bal,
        reportHeld:
          settings.holdReportsAboveUgx !== null && b.bal > settings.holdReportsAboveUgx,
      };
    });

    const totalBilledUgx = rows.reduce((s, r) => s + r.billedUgx, 0);
    const totalCollectedUgx = rows.reduce((s, r) => s + r.paidUgx, 0);
    const totalArrearsUgx = rows.reduce((s, r) => s + Math.max(0, r.balanceUgx), 0);

    return {
      totalBilledUgx,
      totalCollectedUgx,
      totalArrearsUgx,
      holdReportsAboveUgx: settings.holdReportsAboveUgx,
      studentsInArrears: rows.filter((r) => r.balanceUgx > 0).sort((a, b) => b.balanceUgx - a.balanceUgx),
      allBalances: rows,
    };
  });
}

export async function getDailyCollectionReport(
  schoolId: string,
  startDate: string,
  endDate: string
) {
  const start = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endDate}T23:59:59.999Z`);

  return withTenantScope(schoolId, async (tx) => {
    const [payments, stuRows] = await Promise.all([
      tx
        .select()
        .from(feePayments)
        .where(
          and(
            eq(feePayments.schoolId, schoolId),
            gte(feePayments.paidAt, start),
            lte(feePayments.paidAt, end)
          )
        )
        .orderBy(desc(feePayments.paidAt)),
      tx
        .select({ id: students.id, fullName: students.fullName, admissionNo: students.admissionNo })
        .from(students)
        .where(eq(students.schoolId, schoolId)),
    ]);
    const stuMap = new Map(stuRows.map((s) => [s.id, s]));

    const byMethod: Record<string, number> = {};
    const byCashier: Record<string, number> = {};
    let netTotalUgx = 0;

    for (const p of payments) {
      const signed = p.isReversal ? -p.amountUgx : p.amountUgx;
      netTotalUgx += signed;
      byMethod[p.paymentMethod] = (byMethod[p.paymentMethod] ?? 0) + signed;
      byCashier[p.receivedByName] = (byCashier[p.receivedByName] ?? 0) + signed;
    }

    return {
      startDate,
      endDate,
      netTotalUgx,
      byMethod,
      byCashier,
      payments: payments.map((p) => ({
        ...p,
        studentName: stuMap.get(p.studentId)?.fullName ?? p.studentId,
        admissionNo: stuMap.get(p.studentId)?.admissionNo ?? '',
        paidAt: p.paidAt.toISOString(),
        createdAt: p.createdAt.toISOString(),
      })),
    };
  });
}

export async function importOpeningBalances(
  schoolId: string,
  rows: Array<{ admissionNo: string; amountUgx: number; description?: string }>,
  dryRun: boolean,
  actor: FeesActor
) {
  const result = await withTenantScope(schoolId, async (tx) => {
    const stuRows = await tx.select().from(students).where(eq(students.schoolId, schoolId));
    const byAdmNo = new Map(stuRows.map((s) => [s.admissionNo.trim().toUpperCase(), s]));

    const previewRows: Array<{
      admissionNo: string;
      studentName: string | null;
      amountUgx: number;
      direction: 'debit' | 'credit';
      status: 'ok' | 'error';
      error?: string;
    }> = [];

    let importedCount = 0;
    const now = new Date();

    for (const r of rows) {
      const adm = String(r.admissionNo || '').trim().toUpperCase();
      const rawAmt = Number(r.amountUgx);
      const stu = byAdmNo.get(adm);
      if (!adm || !stu) {
        previewRows.push({
          admissionNo: adm || '(empty)',
          studentName: null,
          amountUgx: 0,
          direction: 'debit',
          status: 'error',
          error: 'Student admission number not found.',
        });
        continue;
      }
      if (!Number.isInteger(rawAmt) || rawAmt === 0) {
        previewRows.push({
          admissionNo: adm,
          studentName: stu.fullName,
          amountUgx: rawAmt,
          direction: 'debit',
          status: 'error',
          error: 'Amount must be a non-zero whole UGX integer.',
        });
        continue;
      }
      const direction: 'debit' | 'credit' = rawAmt > 0 ? 'debit' : 'credit';
      const absAmt = Math.abs(rawAmt);
      previewRows.push({
        admissionNo: adm,
        studentName: stu.fullName,
        amountUgx: absAmt,
        direction,
        status: 'ok',
      });

      if (!dryRun) {
        await tx.insert(feeLedgerEntries).values({
          id: `fle-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`,
          schoolId,
          studentId: stu.id,
          entryType: 'opening_balance',
          direction,
          amountUgx: absAmt,
          description: r.description?.trim() || 'Opening balance brought forward',
          createdBy: actor.uid,
          createdByName: actor.name,
          createdAt: now,
        });
        importedCount++;
      }
    }

    return {
      dryRun,
      importedCount,
      validCount: previewRows.filter((p) => p.status === 'ok').length,
      errorCount: previewRows.filter((p) => p.status === 'error').length,
      rows: previewRows,
    };
  });

  if (!dryRun && result.importedCount > 0) {
    await recordAuditLog({
      userId: actor.uid,
      userEmail: actor.email,
      userRole: actor.role,
      schoolId,
      action: 'FEE_OPENING_BALANCES_IMPORTED',
      details: `Imported ${result.importedCount} opening balance entries.`,
    });
  }

  return result;
}

export async function getParentChildFees(schoolId: string, parentUid: string, studentId: string) {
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
    if (!link.canViewFees) {
      throw new AppError('Fee balance visibility is restricted for this guardian link.', 403);
    }

    const ledgerRows = await tx
      .select()
      .from(feeLedgerEntries)
      .where(and(eq(feeLedgerEntries.schoolId, schoolId), eq(feeLedgerEntries.studentId, studentId)))
      .orderBy(desc(feeLedgerEntries.createdAt))
      .limit(60);

    const payments = await tx
      .select({
        id: feePayments.id,
        receiptNo: feePayments.receiptNo,
        amountUgx: feePayments.amountUgx,
        paymentMethod: feePayments.paymentMethod,
        paidAt: feePayments.paidAt,
        isReversal: feePayments.isReversal,
      })
      .from(feePayments)
      .where(and(eq(feePayments.schoolId, schoolId), eq(feePayments.studentId, studentId)))
      .orderBy(desc(feePayments.paidAt))
      .limit(30);

    let totalBilledUgx = 0;
    let totalPaidUgx = 0;
    for (const e of ledgerRows) {
      if (e.direction === 'debit') totalBilledUgx += e.amountUgx;
      else totalPaidUgx += e.amountUgx;
    }

    return {
      parentId: parent.id,
      balanceUgx: totalBilledUgx - totalPaidUgx,
      totalBilledUgx,
      totalPaidUgx,
      payments: payments.map((p) => ({
        ...p,
        paidAt: p.paidAt.toISOString(),
      })),
    };
  });

  await recordParentAccessEvent(schoolId, {
    parentId: result.parentId,
    studentId,
    action: 'fees_view',
  });

  return {
    balanceUgx: result.balanceUgx,
    totalBilledUgx: result.totalBilledUgx,
    totalPaidUgx: result.totalPaidUgx,
    payments: result.payments,
  };
}
