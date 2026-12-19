import { Router } from 'express';
import {
  createParentAccount,
  getParentAccessOverviewForSchool,
  getParentChildPublishedReports,
  getParentPortalBootstrap,
  getParentReportVersionDetail,
  listParentAccountsForSchool,
  logParentReportDownload,
  reissueParentActivationCode,
  resetParentPasswordByAdmin,
  resolveParentScannedQr,
  updateParentAccount,
} from '../../db/idCardsAndParentsRepo.ts';
import {
  createParentSchema,
  resetParentPasswordSchema,
  updateParentSchema,
} from '../../lib/validationSchemas.ts';
import { requireAuth, requireRoles, type AuthRequest } from '../../middleware/auth.ts';
import { requireModule } from '../../middleware/moduleGate.ts';
import { requireTenantScope } from '../../middleware/tenant.ts';
import { validateBody } from '../middleware/validate.ts';
import { getRequestOrigin } from '../utils/requestContext.ts';

export const parentsRouter = Router();

parentsRouter.get(
  '/schools/:schoolId/parents',
  requireAuth,
  requireTenantScope,
  requireModule('parent_portal'),
  requireRoles('school_admin', 'dos', 'headteacher'),
  async (req: AuthRequest, res, next) => {
    try {
      const data = await listParentAccountsForSchool(req.schoolId!);
      res.json(data);
    } catch (error: unknown) {
      next(error);
    }
  }
);

parentsRouter.post(
  '/schools/:schoolId/parents',
  requireAuth,
  requireTenantScope,
  requireModule('parent_portal'),
  requireRoles('school_admin'),
  validateBody(createParentSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const created = await createParentAccount(
        req.schoolId!,
        req.body as Parameters<typeof createParentAccount>[1],
        {
          uid: dbUser.uid,
          email: dbUser.email,
          staffId: dbUser.staffId,
          name: dbUser.name,
          role: dbUser.schoolRole,
        },
        getRequestOrigin(req)
      );
      res.status(201).json(created);
    } catch (error: unknown) {
      next(error);
    }
  }
);

parentsRouter.put(
  '/schools/:schoolId/parents/:parentId',
  requireAuth,
  requireTenantScope,
  requireModule('parent_portal'),
  requireRoles('school_admin'),
  validateBody(updateParentSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const parent = await updateParentAccount(
        req.schoolId!,
        req.params.parentId,
        req.body as Parameters<typeof updateParentAccount>[2],
        {
          uid: dbUser.uid,
          email: dbUser.email,
          staffId: dbUser.staffId,
          name: dbUser.name,
          role: dbUser.schoolRole,
        }
      );
      res.json({ parent });
    } catch (error: unknown) {
      next(error);
    }
  }
);

parentsRouter.post(
  '/schools/:schoolId/parents/:parentId/reissue-activation',
  requireAuth,
  requireTenantScope,
  requireModule('parent_portal'),
  requireRoles('school_admin'),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const activationSlip = await reissueParentActivationCode(
        req.schoolId!,
        req.params.parentId,
        {
          uid: dbUser.uid,
          email: dbUser.email,
          staffId: dbUser.staffId,
          name: dbUser.name,
          role: dbUser.schoolRole,
        },
        getRequestOrigin(req)
      );
      res.json({ activationSlip });
    } catch (error: unknown) {
      next(error);
    }
  }
);

parentsRouter.post(
  '/schools/:schoolId/parents/:parentId/reset-password',
  requireAuth,
  requireTenantScope,
  requireModule('parent_portal'),
  requireRoles('school_admin'),
  validateBody(resetParentPasswordSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const body = req.body as { newPassword: string };
      const dbUser = req.dbUser!;
      const result = await resetParentPasswordByAdmin(
        req.schoolId!,
        req.params.parentId,
        {
          uid: dbUser.uid,
          email: dbUser.email,
          staffId: dbUser.staffId,
          name: dbUser.name,
          role: dbUser.schoolRole,
        },
        body.newPassword
      );
      res.json(result);
    } catch (error: unknown) {
      next(error);
    }
  }
);

parentsRouter.get(
  '/schools/:schoolId/parent-access/overview',
  requireAuth,
  requireTenantScope,
  requireModule('parent_portal'),
  requireRoles('school_admin', 'dos', 'headteacher'),
  async (req: AuthRequest, res, next) => {
    try {
      const overview = await getParentAccessOverviewForSchool(req.schoolId!, getRequestOrigin(req));
      res.json(overview);
    } catch (error: unknown) {
      next(error);
    }
  }
);

/* Authenticated Read-Only Parent Portal Endpoints */
parentsRouter.get(
  '/parent/bootstrap',
  requireAuth,
  requireModule('parent_portal'),
  requireRoles('parent'),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      if (!dbUser.schoolId) {
        return res.status(403).json({ error: 'Parent account has no assigned school.' });
      }
      const data = await getParentPortalBootstrap(dbUser.schoolId, dbUser.uid);
      res.json(data);
    } catch (error: unknown) {
      next(error);
    }
  }
);

parentsRouter.get(
  '/parent/children/:studentId/reports',
  requireAuth,
  requireModule('parent_portal'),
  requireRoles('parent'),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const reports = await getParentChildPublishedReports(
        dbUser.schoolId!,
        dbUser.uid,
        req.params.studentId
      );
      res.json({ reports });
    } catch (error: unknown) {
      next(error);
    }
  }
);

parentsRouter.get(
  '/parent/children/:studentId/reports/:versionId',
  requireAuth,
  requireModule('parent_portal'),
  requireRoles('parent'),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const detail = await getParentReportVersionDetail(
        dbUser.schoolId!,
        dbUser.uid,
        req.params.studentId,
        req.params.versionId,
        getRequestOrigin(req)
      );
      res.json(detail);
    } catch (error: unknown) {
      next(error);
    }
  }
);

parentsRouter.post(
  '/parent/children/:studentId/reports/:versionId/download-log',
  requireAuth,
  requireModule('parent_portal'),
  requireRoles('parent'),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      await logParentReportDownload(
        dbUser.schoolId!,
        dbUser.uid,
        req.params.studentId,
        req.params.versionId
      );
      res.json({ ok: true });
    } catch (error: unknown) {
      next(error);
    }
  }
);

parentsRouter.get(
  '/parent/resolve-qr',
  requireAuth,
  requireModule('parent_portal'),
  requireRoles('parent'),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const typeParam =
        req.query.type === 'student' ? 'student' : req.query.type === 'report' ? 'report' : null;
      const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
      if (!typeParam || !token) {
        return res.status(400).json({ error: 'QR type and token are required.' });
      }
      const detail = await resolveParentScannedQr(dbUser.schoolId!, dbUser.uid, {
        type: typeParam,
        token,
        origin: getRequestOrigin(req),
      });
      res.json(detail);
    } catch (error: unknown) {
      next(error);
    }
  }
);
