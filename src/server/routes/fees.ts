import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRoles, type AuthRequest } from '../../middleware/auth.ts';
import { requireModule } from '../../middleware/moduleGate.ts';
import { requireTenantScope } from '../../middleware/tenant.ts';
import {
  createFeeStructure,
  createSingleCustomInvoice,
  generateInvoicesFromStructure,
  getDailyCollectionReport,
  getFeeArrearsAndSummary,
  getFeesSettings,
  getParentChildFees,
  getStudentFeeStatement,
  importOpeningBalances,
  listFeeSetup,
  lookupStudentByQrOrSearch,
  recordManualPayment,
  reverseFeePayment,
  upsertFeeItem,
} from '../../modules/fees/feesRepo.ts';
import { updateSchoolModuleSettings } from '../../modules/modulesRepo.ts';
import { validateBody } from '../middleware/validate.ts';

export const feesRouter = Router();

const ugxInt = z.number().int().finite();
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format.');

const settingsSchema = z.object({
  holdReportsAboveUgx: z.union([z.number().int().min(0), z.null()]),
});

const feeItemSchema = z.object({
  id: z.string().trim().max(120).optional(),
  code: z.string().trim().min(1).max(24),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(240).optional(),
  defaultAmountUgx: ugxInt.min(0),
  isOptional: z.boolean().optional(),
  active: z.boolean().optional(),
});

const feeStructureSchema = z.object({
  name: z.string().trim().min(2).max(120),
  classId: z.string().trim().max(120).nullable().optional(),
  term: z.string().trim().min(1).max(40),
  academicYear: z.string().trim().min(4).max(20),
  boardingStatus: z.enum(['all', 'day', 'boarding']).optional(),
  lines: z
    .array(
      z.object({
        feeItemId: z.string().trim().min(1).max(120),
        label: z.string().trim().max(120).optional(),
        amountUgx: ugxInt.min(0),
      })
    )
    .min(1),
});

const generateInvoicesSchema = z.object({
  structureId: z.string().trim().min(1).max(120),
  classId: z.string().trim().max(120).optional(),
  studentIds: z.array(z.string().trim().min(1).max(120)).max(1500).optional(),
  dueDate: z.string().trim().max(40).optional(),
});

const customInvoiceSchema = z.object({
  studentId: z.string().trim().min(1).max(120),
  term: z.string().trim().min(1).max(40),
  academicYear: z.string().trim().min(4).max(20),
  dueDate: z.string().trim().max(40).optional(),
  notes: z.string().trim().max(240).optional(),
  lines: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(120),
        amountUgx: ugxInt.min(1),
        feeItemId: z.string().trim().max(120).optional(),
      })
    )
    .min(1),
});

const paymentSchema = z.object({
  studentId: z.string().trim().min(1).max(120),
  invoiceId: z.string().trim().max(120).nullable().optional(),
  amountUgx: ugxInt.min(1),
  paymentMethod: z.enum([
    'cash',
    'bank_deposit',
    'mobile_money_manual',
    'cheque',
    'bursary',
    'adjustment',
  ]),
  reference: z.string().trim().max(120).optional(),
  payerName: z.string().trim().max(160).optional(),
  notes: z.string().trim().max(300).optional(),
  paidAt: z.string().trim().max(60).optional(),
  provider: z.string().trim().max(60).nullable().optional(),
  externalReference: z.string().trim().max(120).nullable().optional(),
  idempotencyKey: z.string().trim().max(120).nullable().optional(),
});

const reversalSchema = z.object({
  reason: z.string().trim().min(3, 'Enter a reversal reason.').max(300),
});

const openingBalanceSchema = z.object({
  dryRun: z.boolean().default(true),
  rows: z
    .array(
      z.object({
        admissionNo: z.string().trim().min(1).max(60),
        amountUgx: z.number().int().finite(),
        description: z.string().trim().max(160).optional(),
      })
    )
    .min(1)
    .max(2000),
});

const FEES_READ_ROLES = ['school_admin', 'bursar', 'headteacher', 'dos'] as const;
const FEES_WRITE_ROLES = ['school_admin', 'bursar'] as const;

feesRouter.get(
  '/schools/:schoolId/fees/settings',
  requireAuth,
  requireTenantScope,
  requireModule('fees'),
  requireRoles(...FEES_READ_ROLES),
  async (req: AuthRequest, res, next) => {
    try {
      const settings = await getFeesSettings(req.schoolId!);
      res.json({ settings });
    } catch (err) {
      next(err);
    }
  }
);

feesRouter.put(
  '/schools/:schoolId/fees/settings',
  requireAuth,
  requireTenantScope,
  requireModule('fees'),
  requireRoles('school_admin'),
  validateBody(settingsSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const saved = await updateSchoolModuleSettings(
        req.schoolId!,
        'fees',
        req.body as Record<string, unknown>,
        { uid: dbUser.uid, email: dbUser.email, role: dbUser.schoolRole }
      );
      res.json({ settings: saved.settings });
    } catch (err) {
      next(err);
    }
  }
);

feesRouter.get(
  '/schools/:schoolId/fees/setup',
  requireAuth,
  requireTenantScope,
  requireModule('fees'),
  requireRoles(...FEES_READ_ROLES),
  async (req: AuthRequest, res, next) => {
    try {
      const data = await listFeeSetup(req.schoolId!);
      res.json(data);
    } catch (err) {
      next(err);
    }
  }
);

feesRouter.put(
  '/schools/:schoolId/fees/items',
  requireAuth,
  requireTenantScope,
  requireModule('fees'),
  requireRoles(...FEES_WRITE_ROLES),
  validateBody(feeItemSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const item = await upsertFeeItem(
        req.schoolId!,
        req.body as Parameters<typeof upsertFeeItem>[1],
        { uid: dbUser.uid, email: dbUser.email, name: dbUser.name, role: dbUser.schoolRole }
      );
      res.json({ item });
    } catch (err) {
      next(err);
    }
  }
);

feesRouter.post(
  '/schools/:schoolId/fees/structures',
  requireAuth,
  requireTenantScope,
  requireModule('fees'),
  requireRoles(...FEES_WRITE_ROLES),
  validateBody(feeStructureSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const structure = await createFeeStructure(
        req.schoolId!,
        req.body as Parameters<typeof createFeeStructure>[1],
        { uid: dbUser.uid, email: dbUser.email, name: dbUser.name, role: dbUser.schoolRole }
      );
      res.status(201).json({ structure });
    } catch (err) {
      next(err);
    }
  }
);

feesRouter.post(
  '/schools/:schoolId/fees/invoices/generate',
  requireAuth,
  requireTenantScope,
  requireModule('fees'),
  requireRoles(...FEES_WRITE_ROLES),
  validateBody(generateInvoicesSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const result = await generateInvoicesFromStructure(
        req.schoolId!,
        req.body as Parameters<typeof generateInvoicesFromStructure>[1],
        { uid: dbUser.uid, email: dbUser.email, name: dbUser.name, role: dbUser.schoolRole }
      );
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  }
);

feesRouter.post(
  '/schools/:schoolId/fees/invoices',
  requireAuth,
  requireTenantScope,
  requireModule('fees'),
  requireRoles(...FEES_WRITE_ROLES),
  validateBody(customInvoiceSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const invoice = await createSingleCustomInvoice(
        req.schoolId!,
        req.body as Parameters<typeof createSingleCustomInvoice>[1],
        { uid: dbUser.uid, email: dbUser.email, name: dbUser.name, role: dbUser.schoolRole }
      );
      res.status(201).json({ invoice });
    } catch (err) {
      next(err);
    }
  }
);

feesRouter.get(
  '/schools/:schoolId/fees/lookup',
  requireAuth,
  requireTenantScope,
  requireModule('fees'),
  requireRoles(...FEES_READ_ROLES),
  async (req: AuthRequest, res, next) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const qr = typeof req.query.qr === 'string' ? req.query.qr : undefined;
      const studentsList = await lookupStudentByQrOrSearch(req.schoolId!, q, qr);
      res.json({ students: studentsList });
    } catch (err) {
      next(err);
    }
  }
);

feesRouter.get(
  '/schools/:schoolId/fees/students/:studentId/statement',
  requireAuth,
  requireTenantScope,
  requireModule('fees'),
  requireRoles(...FEES_READ_ROLES),
  async (req: AuthRequest, res, next) => {
    try {
      const statement = await getStudentFeeStatement(req.schoolId!, req.params.studentId);
      res.json(statement);
    } catch (err) {
      next(err);
    }
  }
);

feesRouter.post(
  '/schools/:schoolId/fees/payments',
  requireAuth,
  requireTenantScope,
  requireModule('fees'),
  requireRoles(...FEES_WRITE_ROLES),
  validateBody(paymentSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const result = await recordManualPayment(
        req.schoolId!,
        req.body as Parameters<typeof recordManualPayment>[1],
        { uid: dbUser.uid, email: dbUser.email, name: dbUser.name, role: dbUser.schoolRole }
      );
      res.status(result.duplicate ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  }
);

feesRouter.post(
  '/schools/:schoolId/fees/payments/:paymentId/reverse',
  requireAuth,
  requireTenantScope,
  requireModule('fees'),
  requireRoles(...FEES_WRITE_ROLES),
  validateBody(reversalSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const body = req.body as { reason: string };
      const result = await reverseFeePayment(
        req.schoolId!,
        req.params.paymentId,
        body.reason,
        { uid: dbUser.uid, email: dbUser.email, name: dbUser.name, role: dbUser.schoolRole }
      );
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  }
);

feesRouter.get(
  '/schools/:schoolId/fees/arrears',
  requireAuth,
  requireTenantScope,
  requireModule('fees'),
  requireRoles(...FEES_READ_ROLES),
  async (req: AuthRequest, res, next) => {
    try {
      const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : undefined;
      const report = await getFeeArrearsAndSummary(req.schoolId!, classId || undefined);
      res.json(report);
    } catch (err) {
      next(err);
    }
  }
);

feesRouter.get(
  '/schools/:schoolId/fees/collections',
  requireAuth,
  requireTenantScope,
  requireModule('fees'),
  requireRoles(...FEES_READ_ROLES),
  async (req: AuthRequest, res, next) => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const startDate =
        typeof req.query.startDate === 'string' && dateStr.safeParse(req.query.startDate).success
          ? req.query.startDate
          : today;
      const endDate =
        typeof req.query.endDate === 'string' && dateStr.safeParse(req.query.endDate).success
          ? req.query.endDate
          : today;
      const report = await getDailyCollectionReport(req.schoolId!, startDate, endDate);
      res.json(report);
    } catch (err) {
      next(err);
    }
  }
);

feesRouter.post(
  '/schools/:schoolId/fees/opening-balances/import',
  requireAuth,
  requireTenantScope,
  requireModule('fees'),
  requireRoles(...FEES_WRITE_ROLES),
  validateBody(openingBalanceSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const body = req.body as {
        dryRun: boolean;
        rows: Array<{ admissionNo: string; amountUgx: number; description?: string }>;
      };
      const result = await importOpeningBalances(
        req.schoolId!,
        body.rows,
        body.dryRun,
        { uid: dbUser.uid, email: dbUser.email, name: dbUser.name, role: dbUser.schoolRole }
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

feesRouter.get(
  '/parent/children/:studentId/fees',
  requireAuth,
  requireModule('parent_portal'),
  requireModule('fees'),
  requireRoles('parent'),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const data = await getParentChildFees(dbUser.schoolId!, dbUser.uid, req.params.studentId);
      res.json(data);
    } catch (err) {
      next(err);
    }
  }
);
