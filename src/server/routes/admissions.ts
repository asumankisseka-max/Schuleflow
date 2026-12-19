import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRoles, type AuthRequest } from '../../middleware/auth.ts';
import { requireModule } from '../../middleware/moduleGate.ts';
import { requireTenantScope } from '../../middleware/tenant.ts';
import {
  bulkImportAdmissions,
  checkDuplicateStudent,
  completeAdmissionTransaction,
  deleteAdmissionDraft,
  getOrInitAdmissionSettings,
  listAdmissionDrafts,
  listAdmissions,
  saveAdmissionDraft,
  updateAdmissionSettings,
} from '../../modules/admissions/admissionsRepo.ts';
import { validateBody } from '../middleware/validate.ts';

export const admissionsRouter = Router();

const settingsSchema = z.object({
  numberPattern: z.string().trim().min(3).max(60).optional(),
  defaultAcademicYear: z.string().trim().min(4).max(20).optional(),
  defaultTerm: z.string().trim().min(1).max(40).optional(),
  requireGuardian: z.boolean().optional(),
  autoIssueQr: z.boolean().optional(),
});

const draftSchema = z.object({
  id: z.string().trim().max(120).optional(),
  step: z.number().int().min(1).max(5),
  fullName: z.string().trim().max(160).default(''),
  payload: z.record(z.string(), z.unknown()).default({}),
});

const completeSchema = z.object({
  fullName: z.string().trim().min(2).max(160),
  gender: z.enum(['M', 'F']),
  dateOfBirth: z.string().trim().max(40).optional(),
  classId: z.string().trim().min(1).max(120),
  academicYear: z.string().trim().min(4).max(20),
  term: z.string().trim().min(1).max(40),
  combinationId: z.string().trim().max(120).optional(),
  customAdmissionNo: z.string().trim().max(60).optional(),
  guardians: z
    .array(
      z.object({
        existingParentId: z.string().trim().max(120).optional(),
        fullName: z.string().trim().min(2).max(160),
        phone: z.string().trim().min(6).max(40),
        email: z.string().trim().max(180).optional(),
        relationship: z.string().trim().min(2).max(60).default('Parent / Guardian'),
        isPrimary: z.boolean().optional(),
        contactConsent: z.boolean().optional(),
        receivesNotices: z.boolean().optional(),
      })
    )
    .max(6)
    .default([]),
  feeStructureId: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(400).optional(),
  issueQr: z.boolean().default(true),
  draftId: z.string().trim().max(120).optional(),
});

const bulkSchema = z.object({
  dryRun: z.boolean().default(true),
  rows: z
    .array(
      z.object({
        fullName: z.string().trim().max(160),
        gender: z.enum(['M', 'F']),
        dateOfBirth: z.string().trim().max(40).optional(),
        className: z.string().trim().max(120),
        academicYear: z.string().trim().max(20).default('2026'),
        term: z.string().trim().max(40).default('Term I'),
        guardianName: z.string().trim().max(160).optional(),
        guardianPhone: z.string().trim().max(40).optional(),
        relationship: z.string().trim().max(60).optional(),
      })
    )
    .min(1)
    .max(500),
});

// STRICTLY school_admin ONLY for every admissions route
admissionsRouter.use(
  '/schools/:schoolId/admissions',
  requireAuth,
  requireTenantScope,
  requireModule('admissions'),
  requireRoles('school_admin')
);

admissionsRouter.get('/schools/:schoolId/admissions/settings', async (req: AuthRequest, res, next) => {
  try {
    const settings = await getOrInitAdmissionSettings(req.schoolId!);
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

admissionsRouter.put(
  '/schools/:schoolId/admissions/settings',
  validateBody(settingsSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const settings = await updateAdmissionSettings(
        req.schoolId!,
        req.body as Parameters<typeof updateAdmissionSettings>[1],
        { uid: dbUser.uid, email: dbUser.email, name: dbUser.name, role: dbUser.schoolRole }
      );
      res.json({ settings });
    } catch (err) {
      next(err);
    }
  }
);

admissionsRouter.get('/schools/:schoolId/admissions/duplicates', async (req: AuthRequest, res, next) => {
  try {
    const duplicates = await checkDuplicateStudent(req.schoolId!, {
      fullName: typeof req.query.fullName === 'string' ? req.query.fullName : '',
      dateOfBirth: typeof req.query.dateOfBirth === 'string' ? req.query.dateOfBirth : undefined,
      classId: typeof req.query.classId === 'string' ? req.query.classId : undefined,
    });
    res.json({ duplicates });
  } catch (err) {
    next(err);
  }
});

admissionsRouter.get('/schools/:schoolId/admissions/drafts', async (req: AuthRequest, res, next) => {
  try {
    const drafts = await listAdmissionDrafts(req.schoolId!);
    res.json({ drafts });
  } catch (err) {
    next(err);
  }
});

admissionsRouter.post(
  '/schools/:schoolId/admissions/drafts',
  validateBody(draftSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const draft = await saveAdmissionDraft(
        req.schoolId!,
        req.body as Parameters<typeof saveAdmissionDraft>[1],
        { uid: dbUser.uid, email: dbUser.email, name: dbUser.name, role: dbUser.schoolRole }
      );
      res.json({ draft });
    } catch (err) {
      next(err);
    }
  }
);

admissionsRouter.delete(
  '/schools/:schoolId/admissions/drafts/:draftId',
  async (req: AuthRequest, res, next) => {
    try {
      const result = await deleteAdmissionDraft(req.schoolId!, req.params.draftId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

admissionsRouter.post(
  '/schools/:schoolId/admissions',
  validateBody(completeSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const result = await completeAdmissionTransaction(
        req.schoolId!,
        req.body as Parameters<typeof completeAdmissionTransaction>[1],
        { uid: dbUser.uid, email: dbUser.email, name: dbUser.name, role: dbUser.schoolRole },
        'wizard'
      );
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  }
);

admissionsRouter.get('/schools/:schoolId/admissions', async (req: AuthRequest, res, next) => {
  try {
    const admissions = await listAdmissions(req.schoolId!, {
      classId: typeof req.query.classId === 'string' ? req.query.classId : undefined,
      academicYear: typeof req.query.academicYear === 'string' ? req.query.academicYear : undefined,
      term: typeof req.query.term === 'string' ? req.query.term : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
    });
    res.json({ admissions });
  } catch (err) {
    next(err);
  }
});

admissionsRouter.post(
  '/schools/:schoolId/admissions/bulk-import',
  validateBody(bulkSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const body = req.body as Parameters<typeof bulkImportAdmissions>[1] extends infer R
        ? { dryRun: boolean; rows: R }
        : never;
      const result = await bulkImportAdmissions(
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
