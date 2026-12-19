import { Router } from 'express';
import {
  archiveOrDeleteTenantClass,
  archiveOrDeleteTenantSubject,
  bulkUpsertTenantStaff,
  deleteTenantCombination,
  getSchoolMediaStorageSummary,
  getSchoolSubscriptionOverview,
  getTenantDatabase,
  recordAuditLog,
  resetTenantStaffPasswordByAdmin,
  updateTenantSettingsAndGrading,
  upsertTenantClass,
  upsertTenantCombination,
  upsertTenantStaffMember,
  upsertTenantSubject,
} from '../../db/repository.ts';
import { validateAndStoreMediaUpload } from '../../lib/mediaStorage.ts';
import {
  bulkStaffSchema,
  combinationSchema,
  mediaUploadSchema,
  schoolSettingsSchema,
  staffSchema,
  streamClassPayloadSchema,
  subjectSchema,
} from '../../lib/validationSchemas.ts';
import { requireAuth, requireRoles, type AuthRequest } from '../../middleware/auth.ts';
import { requireTenantScope, requireTenantScopeWithOptions } from '../../middleware/tenant.ts';
import type {
  SchoolSettings,
  StreamClass,
  SubjectCombination,
  SubjectDefinition,
  UserAccount,
} from '../../types.ts';
import { validateBody } from '../middleware/validate.ts';

export const schoolsRouter = Router();

schoolsRouter.get(
  '/schools/:schoolId/bootstrap',
  requireAuth,
  requireTenantScope,
  requireRoles('school_admin', 'dos', 'class_teacher', 'teacher', 'bursar', 'headteacher'),
  async (req: AuthRequest, res, next) => {
    try {
      const schoolId = req.schoolId!;
      const tenantDb = await getTenantDatabase(schoolId);
      res.json({
        school: req.school,
        db: tenantDb,
      });
    } catch (error: unknown) {
      next(error);
    }
  }
);

schoolsRouter.put(
  '/schools/:schoolId/classes',
  requireAuth,
  requireTenantScope,
  requireRoles('school_admin', 'dos', 'headteacher'),
  validateBody(streamClassPayloadSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const body = req.body as { cls: StreamClass; attachToExamId?: string };
      const savedCls = await upsertTenantClass(req.schoolId!, body.cls, body.attachToExamId);
      res.json({ cls: savedCls });
    } catch (error: unknown) {
      next(error);
    }
  }
);

schoolsRouter.delete(
  '/schools/:schoolId/classes/:classId',
  requireAuth,
  requireTenantScope,
  requireRoles('school_admin', 'dos', 'headteacher'),
  async (req: AuthRequest, res, next) => {
    try {
      const rawMode = typeof req.query.mode === 'string' ? req.query.mode : 'delete';
      const mode = rawMode === 'archive' || rawMode === 'restore' ? rawMode : 'delete';
      const result = await archiveOrDeleteTenantClass(req.schoolId!, req.params.classId, mode);
      res.json(result);
    } catch (error: unknown) {
      next(error);
    }
  }
);

schoolsRouter.put(
  '/schools/:schoolId/subjects',
  requireAuth,
  requireTenantScope,
  requireRoles('school_admin', 'dos', 'headteacher'),
  validateBody(subjectSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const sub = req.body as SubjectDefinition;
      await upsertTenantSubject(req.schoolId!, sub);
      res.json({ subject: sub });
    } catch (error: unknown) {
      next(error);
    }
  }
);

schoolsRouter.delete(
  '/schools/:schoolId/subjects/:subjectId',
  requireAuth,
  requireTenantScope,
  requireRoles('school_admin', 'dos', 'headteacher'),
  async (req: AuthRequest, res, next) => {
    try {
      const rawMode = typeof req.query.mode === 'string' ? req.query.mode : 'delete';
      const mode = rawMode === 'archive' || rawMode === 'restore' ? rawMode : 'delete';
      const result = await archiveOrDeleteTenantSubject(req.schoolId!, req.params.subjectId, mode);
      res.json(result);
    } catch (error: unknown) {
      next(error);
    }
  }
);

schoolsRouter.put(
  '/schools/:schoolId/combinations',
  requireAuth,
  requireTenantScope,
  requireRoles('school_admin', 'dos', 'headteacher'),
  validateBody(combinationSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const combo = req.body as SubjectCombination;
      await upsertTenantCombination(req.schoolId!, combo);
      res.json({ combination: combo });
    } catch (error: unknown) {
      next(error);
    }
  }
);

schoolsRouter.delete(
  '/schools/:schoolId/combinations/:comboId',
  requireAuth,
  requireTenantScope,
  requireRoles('school_admin', 'dos', 'headteacher'),
  async (req: AuthRequest, res, next) => {
    try {
      await deleteTenantCombination(req.schoolId!, req.params.comboId);
      res.json({ ok: true });
    } catch (error: unknown) {
      next(error);
    }
  }
);

schoolsRouter.put(
  '/schools/:schoolId/settings',
  requireAuth,
  requireTenantScope,
  requireRoles('school_admin', 'dos', 'headteacher'),
  validateBody(schoolSettingsSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const updatedSettings = req.body as SchoolSettings;
      const schoolBranding = await updateTenantSettingsAndGrading(req.schoolId!, updatedSettings);
      res.json({ settings: updatedSettings, schoolBranding });
    } catch (error: unknown) {
      next(error);
    }
  }
);

schoolsRouter.put(
  '/schools/:schoolId/staff',
  requireAuth,
  requireTenantScope,
  requireRoles('school_admin'),
  validateBody(staffSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const saved = await upsertTenantStaffMember(req.schoolId!, req.body as UserAccount);
      await recordAuditLog({
        userId: req.dbUser!.uid,
        userEmail: req.dbUser!.email,
        userRole: req.dbUser!.schoolRole,
        schoolId: req.schoolId!,
        action: 'STAFF_ACCOUNT_SAVED',
        details: `Saved staff user ${saved.email} (${saved.staffId ?? saved.id}, ${saved.role}) within ${req.school?.name ?? req.schoolId}.`,
      });
      res.json({ staff: saved });
    } catch (error: unknown) {
      next(error);
    }
  }
);

schoolsRouter.post(
  '/schools/:schoolId/staff/bulk',
  requireAuth,
  requireTenantScope,
  requireRoles('school_admin'),
  validateBody(bulkStaffSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const body = req.body as { staff: UserAccount[] };
      const saved = await bulkUpsertTenantStaff(req.schoolId!, body.staff);
      await recordAuditLog({
        userId: req.dbUser!.uid,
        userEmail: req.dbUser!.email,
        userRole: req.dbUser!.schoolRole,
        schoolId: req.schoolId!,
        action: 'STAFF_BULK_IMPORTED',
        details: `Imported ${saved.length} staff user(s) into ${req.school?.name ?? req.schoolId}.`,
      });
      res.status(201).json({
        staff: saved.map((s) => ({ ...s, password: '********' })),
      });
    } catch (error: unknown) {
      next(error);
    }
  }
);

schoolsRouter.post(
  '/schools/:schoolId/staff/:staffRowId/reset-password',
  requireAuth,
  requireTenantScope,
  requireRoles('school_admin'),
  async (req: AuthRequest, res, next) => {
    try {
      const { temporaryPassword } = (req.body ?? {}) as { temporaryPassword?: string };
      const result = await resetTenantStaffPasswordByAdmin(
        req.schoolId!,
        req.params.staffRowId,
        temporaryPassword
      );
      await recordAuditLog({
        userId: req.dbUser!.uid,
        userEmail: req.dbUser!.email,
        userRole: req.dbUser!.schoolRole,
        schoolId: req.schoolId!,
        action: 'STAFF_PASSWORD_ADMIN_RESET',
        details: `Administrator reset password for ${result.name} (${result.staffId ?? result.email}). Password change forced on next sign-in.`,
      });
      res.json(result);
    } catch (error: unknown) {
      next(error);
    }
  }
);

schoolsRouter.get(
  '/schools/:schoolId/media/status',
  requireAuth,
  requireTenantScope,
  requireRoles('school_admin', 'dos', 'headteacher', 'class_teacher', 'teacher'),
  async (req: AuthRequest, res, next) => {
    try {
      const summary = await getSchoolMediaStorageSummary(req.schoolId!);
      res.json(summary);
    } catch (error: unknown) {
      next(error);
    }
  }
);

schoolsRouter.post(
  '/schools/:schoolId/media/upload',
  requireAuth,
  requireTenantScope,
  requireRoles('school_admin', 'dos', 'headteacher', 'class_teacher', 'teacher'),
  validateBody(mediaUploadSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const body = req.body as {
        folder: 'logos' | 'students';
        entityId: string;
        dataUrl: string;
      };
      const uploaded = validateAndStoreMediaUpload({
        dataUrl: body.dataUrl,
      });
      res.status(201).json(uploaded);
    } catch (error: unknown) {
      next(error);
    }
  }
);

schoolsRouter.post(
  '/schools/:schoolId/billing/invoices',
  requireAuth,
  requireTenantScope,
  (_req: AuthRequest, res) => {
    res.status(403).json({
      error: 'Only the Platform Super Admin can manage school subscription packages and licensing.',
    });
  }
);

schoolsRouter.post(
  '/schools/:schoolId/billing/invoices/:invoiceId/pay',
  requireAuth,
  requireTenantScope,
  (_req: AuthRequest, res) => {
    res.status(403).json({
      error: 'Only the Platform Super Admin can manage school subscription packages and licensing.',
    });
  }
);

schoolsRouter.get(
  '/schools/:schoolId/subscription',
  requireAuth,
  requireTenantScopeWithOptions({ allowExpired: true }),
  requireRoles('school_admin', 'dos', 'class_teacher', 'teacher', 'bursar', 'headteacher'),
  async (req: AuthRequest, res, next) => {
    try {
      const overview = await getSchoolSubscriptionOverview(req.schoolId!);
      res.json({
        school: req.school,
        activeStudentsCount: overview.activeStudentsCount,
        invoices: overview.invoices,
        superAdminContact: overview.superAdminContact,
      });
    } catch (error: unknown) {
      next(error);
    }
  }
);

schoolsRouter.post(
  '/schools/:schoolId/subscription/subscribe',
  requireAuth,
  requireTenantScopeWithOptions({ allowExpired: true }),
  (_req: AuthRequest, res) => {
    res.status(403).json({
      error: 'Only the Platform Super Admin can change or renew school subscription packages.',
    });
  }
);
