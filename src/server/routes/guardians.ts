import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRoles, type AuthRequest } from '../../middleware/auth.ts';
import { requireModule } from '../../middleware/moduleGate.ts';
import { requireTenantScope } from '../../middleware/tenant.ts';
import {
  confirmLegacyGuardianImport,
  getMaxGuardiansPerChild,
  linkGuardianToStudent,
  listParentAccessLogs,
  previewLegacyGuardianImport,
  searchGuardiansByPhoneOrName,
  unlinkGuardianFromStudent,
  updateGuardianContactPreferences,
  updateGuardianStudentLink,
} from '../../modules/guardians/guardiansRepo.ts';
import { updateSchoolModuleSettings } from '../../modules/modulesRepo.ts';
import { validateBody } from '../middleware/validate.ts';

export const guardiansRouter = Router();

const linkSchema = z.object({
  parentId: z.string().trim().min(1).max(120),
  studentId: z.string().trim().min(1).max(120),
  relationship: z.string().trim().min(2).max(60).optional(),
  isPrimary: z.boolean().optional(),
  canViewResults: z.boolean().optional(),
  canViewAttendance: z.boolean().optional(),
  canViewFees: z.boolean().optional(),
});

const patchLinkSchema = z.object({
  relationship: z.string().trim().min(2).max(60).optional(),
  isPrimary: z.boolean().optional(),
  status: z.enum(['active', 'suspended']).optional(),
  suspendedReason: z.string().trim().max(240).nullable().optional(),
  canViewResults: z.boolean().optional(),
  canViewAttendance: z.boolean().optional(),
  canViewFees: z.boolean().optional(),
});

const prefsSchema = z.object({
  contactConsent: z.boolean().optional(),
  receivesNotices: z.boolean().optional(),
});

const settingsSchema = z.object({
  maxGuardiansPerChild: z.coerce.number().int().min(1).max(12),
});

guardiansRouter.get(
  '/schools/:schoolId/guardians/settings',
  requireAuth,
  requireTenantScope,
  requireModule('parent_portal'),
  requireRoles('school_admin', 'dos', 'headteacher'),
  async (req: AuthRequest, res, next) => {
    try {
      const maxGuardiansPerChild = await getMaxGuardiansPerChild(req.schoolId!);
      res.json({ maxGuardiansPerChild });
    } catch (err) {
      next(err);
    }
  }
);

guardiansRouter.put(
  '/schools/:schoolId/guardians/settings',
  requireAuth,
  requireTenantScope,
  requireModule('parent_portal'),
  requireRoles('school_admin'),
  validateBody(settingsSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const body = req.body as { maxGuardiansPerChild: number };
      const dbUser = req.dbUser!;
      await updateSchoolModuleSettings(
        req.schoolId!,
        'parent_portal',
        { maxGuardiansPerChild: body.maxGuardiansPerChild },
        { uid: dbUser.uid, email: dbUser.email, role: dbUser.schoolRole }
      );
      res.json({ maxGuardiansPerChild: body.maxGuardiansPerChild });
    } catch (err) {
      next(err);
    }
  }
);

guardiansRouter.get(
  '/schools/:schoolId/guardians/search',
  requireAuth,
  requireTenantScope,
  requireModule('parent_portal'),
  requireRoles('school_admin', 'dos', 'headteacher'),
  async (req: AuthRequest, res, next) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const guardians = await searchGuardiansByPhoneOrName(req.schoolId!, q);
      res.json({ guardians });
    } catch (err) {
      next(err);
    }
  }
);

guardiansRouter.post(
  '/schools/:schoolId/guardians/links',
  requireAuth,
  requireTenantScope,
  requireModule('parent_portal'),
  requireRoles('school_admin'),
  validateBody(linkSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const link = await linkGuardianToStudent(
        req.schoolId!,
        req.body as Parameters<typeof linkGuardianToStudent>[1],
        { uid: dbUser.uid, email: dbUser.email, role: dbUser.schoolRole, name: dbUser.name }
      );
      res.status(201).json({ link });
    } catch (err) {
      next(err);
    }
  }
);

guardiansRouter.patch(
  '/schools/:schoolId/guardians/:parentId/links/:studentId',
  requireAuth,
  requireTenantScope,
  requireModule('parent_portal'),
  requireRoles('school_admin'),
  validateBody(patchLinkSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const link = await updateGuardianStudentLink(
        req.schoolId!,
        req.params.parentId,
        req.params.studentId,
        req.body as Parameters<typeof updateGuardianStudentLink>[3],
        { uid: dbUser.uid, email: dbUser.email, role: dbUser.schoolRole, name: dbUser.name }
      );
      res.json({ link });
    } catch (err) {
      next(err);
    }
  }
);

guardiansRouter.delete(
  '/schools/:schoolId/guardians/:parentId/links/:studentId',
  requireAuth,
  requireTenantScope,
  requireModule('parent_portal'),
  requireRoles('school_admin'),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const result = await unlinkGuardianFromStudent(
        req.schoolId!,
        req.params.parentId,
        req.params.studentId,
        { uid: dbUser.uid, email: dbUser.email, role: dbUser.schoolRole, name: dbUser.name }
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

guardiansRouter.patch(
  '/schools/:schoolId/guardians/:parentId/preferences',
  requireAuth,
  requireTenantScope,
  requireModule('parent_portal'),
  requireRoles('school_admin'),
  validateBody(prefsSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const result = await updateGuardianContactPreferences(
        req.schoolId!,
        req.params.parentId,
        req.body as { contactConsent?: boolean; receivesNotices?: boolean },
        { uid: dbUser.uid, email: dbUser.email, role: dbUser.schoolRole, name: dbUser.name }
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

guardiansRouter.get(
  '/schools/:schoolId/guardians/access-logs',
  requireAuth,
  requireTenantScope,
  requireModule('parent_portal'),
  requireRoles('school_admin', 'headteacher', 'dos'),
  async (req: AuthRequest, res, next) => {
    try {
      const logs = await listParentAccessLogs(req.schoolId!, {
        studentId: typeof req.query.studentId === 'string' ? req.query.studentId : undefined,
        parentId: typeof req.query.parentId === 'string' ? req.query.parentId : undefined,
        limit: req.query.limit ? Number(req.query.limit) : 80,
      });
      res.json({ logs });
    } catch (err) {
      next(err);
    }
  }
);

guardiansRouter.get(
  '/schools/:schoolId/guardians/import-preview',
  requireAuth,
  requireTenantScope,
  requireModule('parent_portal'),
  requireRoles('school_admin'),
  async (req: AuthRequest, res, next) => {
    try {
      const preview = await previewLegacyGuardianImport(req.schoolId!);
      res.json(preview);
    } catch (err) {
      next(err);
    }
  }
);

guardiansRouter.post(
  '/schools/:schoolId/guardians/import-confirm',
  requireAuth,
  requireTenantScope,
  requireModule('parent_portal'),
  requireRoles('school_admin'),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const result = await confirmLegacyGuardianImport(req.schoolId!, {
        uid: dbUser.uid,
        email: dbUser.email,
        role: dbUser.schoolRole,
        name: dbUser.name,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  }
);
