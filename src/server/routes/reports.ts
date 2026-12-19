import { Router } from 'express';
import {
  getPublishedReportTokensForClass,
  issueReportCardVersionsForExam,
  revokeReportCardVersion,
} from '../../db/idCardsAndParentsRepo.ts';
import { incrementTenantReportsGenerated, signReportTokensForClass } from '../../db/repository.ts';
import {
  issueReportVersionsSchema,
  revokeReportVersionSchema,
  signReportTokensSchema,
  trackReportsSchema,
} from '../../lib/validationSchemas.ts';
import { requireAuth, requireRoles, type AuthRequest } from '../../middleware/auth.ts';
import { requireModule } from '../../middleware/moduleGate.ts';
import { requireTenantScope } from '../../middleware/tenant.ts';
import { validateBody } from '../middleware/validate.ts';
import { getRequestOrigin } from '../utils/requestContext.ts';

export const reportsRouter = Router();

reportsRouter.post(
  '/schools/:schoolId/reports/track',
  requireAuth,
  requireTenantScope,
  requireModule('report_cards'),
  requireRoles('school_admin', 'dos', 'class_teacher', 'teacher', 'headteacher'),
  validateBody(trackReportsSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const body = req.body as { count: number };
      await incrementTenantReportsGenerated(req.schoolId!, body.count);
      res.json({ ok: true });
    } catch (error: unknown) {
      next(error);
    }
  }
);

reportsRouter.post(
  '/schools/:schoolId/reports/sign-tokens',
  requireAuth,
  requireTenantScope,
  requireModule('report_cards'),
  requireRoles('school_admin', 'dos', 'class_teacher', 'teacher', 'headteacher'),
  validateBody(signReportTokensSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const body = req.body as { examId: string; classId: string; studentIds: string[] };
      const tokens = await signReportTokensForClass(
        req.schoolId!,
        body.examId,
        body.classId,
        body.studentIds
      );
      res.json({ tokens });
    } catch (error: unknown) {
      next(error);
    }
  }
);

reportsRouter.post(
  '/schools/:schoolId/reports/versions/issue',
  requireAuth,
  requireTenantScope,
  requireModule('report_cards'),
  requireRoles('school_admin', 'dos', 'headteacher'),
  validateBody(issueReportVersionsSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const body = req.body as { examId: string; classId?: string; studentIds?: string[] };
      const dbUser = req.dbUser!;
      const result = await issueReportCardVersionsForExam(
        req.schoolId!,
        body.examId,
        {
          uid: dbUser.uid,
          email: dbUser.email,
          staffId: dbUser.staffId,
          name: dbUser.name,
          role: dbUser.schoolRole,
        },
        {
          classId: body.classId,
          studentIds: body.studentIds,
          origin: getRequestOrigin(req),
        }
      );
      res.status(201).json(result);
    } catch (error: unknown) {
      next(error);
    }
  }
);

reportsRouter.post(
  '/schools/:schoolId/reports/versions/:versionId/revoke',
  requireAuth,
  requireTenantScope,
  requireModule('report_cards'),
  requireRoles('school_admin', 'dos', 'headteacher'),
  validateBody(revokeReportVersionSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const body = req.body as { reason: string };
      const dbUser = req.dbUser!;
      const version = await revokeReportCardVersion(
        req.schoolId!,
        req.params.versionId,
        body.reason,
        {
          uid: dbUser.uid,
          email: dbUser.email,
          staffId: dbUser.staffId,
          name: dbUser.name,
          role: dbUser.schoolRole,
        }
      );
      res.json({ version });
    } catch (error: unknown) {
      next(error);
    }
  }
);

reportsRouter.post(
  '/schools/:schoolId/reports/published-tokens',
  requireAuth,
  requireTenantScope,
  requireModule('report_cards'),
  requireRoles('school_admin', 'dos', 'class_teacher', 'teacher', 'headteacher'),
  validateBody(signReportTokensSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const body = req.body as { examId: string; classId: string; studentIds: string[] };
      const tokens = await getPublishedReportTokensForClass(
        req.schoolId!,
        body.examId,
        body.classId,
        body.studentIds,
        getRequestOrigin(req)
      );
      res.json({ tokens });
    } catch (error: unknown) {
      next(error);
    }
  }
);
