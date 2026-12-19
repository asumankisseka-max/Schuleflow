import { Router } from 'express';
import { issueReportCardVersionsForExam } from '../../db/idCardsAndParentsRepo.ts';
import {
  archiveOrDeleteTenantExam,
  publishAllApprovedTenantMarksheets,
  upsertTenantExam,
} from '../../db/repository.ts';
import { examSchema } from '../../lib/validationSchemas.ts';
import { requireAuth, requireRoles, type AuthRequest } from '../../middleware/auth.ts';
import { requireModule } from '../../middleware/moduleGate.ts';
import { requireTenantScope } from '../../middleware/tenant.ts';
import type { ExaminationPeriod } from '../../types.ts';
import { validateBody } from '../middleware/validate.ts';
import { getRequestOrigin } from '../utils/requestContext.ts';

export const examsRouter = Router();

examsRouter.put(
  '/schools/:schoolId/examinations',
  requireAuth,
  requireTenantScope,
  requireModule('marks_exams'),
  requireRoles('school_admin', 'dos', 'headteacher'),
  validateBody(examSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const ex = req.body as ExaminationPeriod;
      await upsertTenantExam(req.schoolId!, ex);
      res.json({ exam: ex });
    } catch (error: unknown) {
      next(error);
    }
  }
);

examsRouter.delete(
  '/schools/:schoolId/examinations/:examId',
  requireAuth,
  requireTenantScope,
  requireModule('marks_exams'),
  requireRoles('school_admin', 'dos', 'headteacher'),
  async (req: AuthRequest, res, next) => {
    try {
      const rawMode = typeof req.query.mode === 'string' ? req.query.mode : 'delete';
      const mode = rawMode === 'archive' || rawMode === 'restore' ? rawMode : 'delete';
      const result = await archiveOrDeleteTenantExam(req.schoolId!, req.params.examId, mode);
      res.json(result);
    } catch (error: unknown) {
      next(error);
    }
  }
);

examsRouter.post(
  '/schools/:schoolId/examinations/:examId/publish',
  requireAuth,
  requireTenantScope,
  requireModule('marks_exams'),
  requireRoles('dos', 'headteacher', 'school_admin'),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      await publishAllApprovedTenantMarksheets(req.schoolId!, req.params.examId, {
        id: dbUser.uid,
        name: dbUser.name,
        role: dbUser.schoolRole,
      });
      const versionResult = await issueReportCardVersionsForExam(
        req.schoolId!,
        req.params.examId,
        {
          uid: dbUser.uid,
          email: dbUser.email,
          staffId: dbUser.staffId,
          name: dbUser.name,
          role: dbUser.schoolRole,
        },
        {
          origin: getRequestOrigin(req),
          onlyIfPublished: true,
        }
      );
      res.json({
        ok: true,
        issuedReportVersions: versionResult.issuedCount,
        supersededReportVersions: versionResult.supersededCount,
      });
    } catch (error: unknown) {
      next(error);
    }
  }
);
