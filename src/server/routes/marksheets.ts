import { Router } from 'express';
import { issueReportCardVersionsForExam } from '../../db/idCardsAndParentsRepo.ts';
import {
  acknowledgeMarksheetCorrectionNotice,
  approveMarksheetCorrectionRequest,
  createMarksheetCorrectionRequest,
  queryTenantMarksheetsFiltered,
  queryTenantRemarksFiltered,
  recordAuditLog,
  rejectMarksheetCorrectionRequest,
  upsertTenantMarksheet,
  upsertTenantStudentRemark,
} from '../../db/repository.ts';
import {
  correctionRequestCreateSchema,
  correctionRequestReviewSchema,
  marksheetSchema,
  remarkSchema,
} from '../../lib/validationSchemas.ts';
import { requireAuth, requireRoles, type AuthRequest } from '../../middleware/auth.ts';
import { requireModule } from '../../middleware/moduleGate.ts';
import { requireTenantScope } from '../../middleware/tenant.ts';
import type { MarksheetRecord } from '../../types.ts';
import { validateBody } from '../middleware/validate.ts';
import { getRequestOrigin } from '../utils/requestContext.ts';

export const marksheetsRouter = Router();

marksheetsRouter.get(
  '/schools/:schoolId/marksheets',
  requireAuth,
  requireTenantScope,
  requireModule('marks_exams'),
  requireRoles('teacher', 'class_teacher', 'dos', 'headteacher', 'school_admin'),
  async (req: AuthRequest, res, next) => {
    try {
      const result = await queryTenantMarksheetsFiltered(req.schoolId!, {
        examId: typeof req.query.examId === 'string' ? req.query.examId : undefined,
        classId: typeof req.query.classId === 'string' ? req.query.classId : undefined,
        subjectId: typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        page: req.query.page ? Number(req.query.page) : 1,
        limit: req.query.limit ? Number(req.query.limit) : 100,
      });
      res.json(result);
    } catch (error: unknown) {
      next(error);
    }
  }
);

marksheetsRouter.post(
  '/schools/:schoolId/marksheets',
  requireAuth,
  requireTenantScope,
  requireModule('marks_exams'),
  requireRoles('teacher', 'class_teacher', 'dos', 'headteacher', 'school_admin'),
  validateBody(marksheetSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const { marksheet: saved, correctionNotice } = await upsertTenantMarksheet(
        req.schoolId!,
        req.body as MarksheetRecord,
        {
          uid: dbUser.uid,
          email: dbUser.email,
          staffId: dbUser.staffId,
          name: dbUser.name,
          role: dbUser.schoolRole,
        }
      );

      if (saved.status === 'published') {
        await issueReportCardVersionsForExam(
          req.schoolId!,
          saved.examId,
          {
            uid: dbUser.uid,
            email: dbUser.email,
            staffId: dbUser.staffId,
            name: dbUser.name,
            role: dbUser.schoolRole,
          },
          {
            classId: saved.classId,
            origin: getRequestOrigin(req),
            onlyIfPublished: true,
          }
        ).catch((err) => {
          console.warn('Auto report version reissue warning:', err);
        });
      }

      res.json({
        marksheet: saved,
        ...(correctionNotice ? { correctionNotice } : {}),
      });
    } catch (error: unknown) {
      next(error);
    }
  }
);

marksheetsRouter.post(
  '/schools/:schoolId/marksheets/correction-requests',
  requireAuth,
  requireTenantScope,
  requireModule('marks_exams'),
  requireRoles('teacher', 'class_teacher', 'dos', 'headteacher', 'school_admin'),
  validateBody(correctionRequestCreateSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const body = req.body as Parameters<typeof createMarksheetCorrectionRequest>[1];
      const dbUser = req.dbUser!;
      const result = await createMarksheetCorrectionRequest(req.schoolId!, body, {
        uid: dbUser.uid,
        email: dbUser.email,
        staffId: dbUser.staffId,
        name: dbUser.name,
        role: dbUser.schoolRole,
      });
      await recordAuditLog({
        userId: dbUser.uid,
        userEmail: dbUser.email,
        userRole: dbUser.schoolRole,
        schoolId: req.schoolId!,
        action: 'CORRECTION_REQUEST_SUBMITTED',
        details: `${dbUser.name} requested DOS approval to re-correct ${body.classId} / ${body.subjectId} (${body.assessmentScope}): ${body.reason}`,
      });
      res.status(201).json(result);
    } catch (error: unknown) {
      next(error);
    }
  }
);

marksheetsRouter.post(
  '/schools/:schoolId/correction-requests/:requestId/approve',
  requireAuth,
  requireTenantScope,
  requireModule('marks_exams'),
  requireRoles('dos', 'headteacher', 'school_admin'),
  validateBody(correctionRequestReviewSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const body = req.body as { reviewNote?: string };
      const dbUser = req.dbUser!;
      const result = await approveMarksheetCorrectionRequest(
        req.schoolId!,
        req.params.requestId,
        {
          uid: dbUser.uid,
          email: dbUser.email,
          staffId: dbUser.staffId,
          name: dbUser.name,
          role: dbUser.schoolRole,
        },
        body.reviewNote
      );
      await recordAuditLog({
        userId: dbUser.uid,
        userEmail: dbUser.email,
        userRole: dbUser.schoolRole,
        schoolId: req.schoolId!,
        action: 'CORRECTION_REQUEST_APPROVED',
        details: `${dbUser.name} approved correction request ${req.params.requestId} for ${result.request.requestedByName}. Marksheet unlocked for resubmission.`,
      });
      res.json(result);
    } catch (error: unknown) {
      next(error);
    }
  }
);

marksheetsRouter.post(
  '/schools/:schoolId/correction-requests/:requestId/reject',
  requireAuth,
  requireTenantScope,
  requireModule('marks_exams'),
  requireRoles('dos', 'headteacher', 'school_admin'),
  validateBody(correctionRequestReviewSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const body = req.body as { reviewNote?: string };
      const dbUser = req.dbUser!;
      const result = await rejectMarksheetCorrectionRequest(
        req.schoolId!,
        req.params.requestId,
        {
          uid: dbUser.uid,
          email: dbUser.email,
          staffId: dbUser.staffId,
          name: dbUser.name,
          role: dbUser.schoolRole,
        },
        body.reviewNote
      );
      await recordAuditLog({
        userId: dbUser.uid,
        userEmail: dbUser.email,
        userRole: dbUser.schoolRole,
        schoolId: req.schoolId!,
        action: 'CORRECTION_REQUEST_DECLINED',
        details: `${dbUser.name} declined correction request ${req.params.requestId} for ${result.request.requestedByName}.`,
      });
      res.json(result);
    } catch (error: unknown) {
      next(error);
    }
  }
);

marksheetsRouter.post(
  '/schools/:schoolId/correction-requests/:requestId/acknowledge',
  requireAuth,
  requireTenantScope,
  requireModule('marks_exams'),
  requireRoles('dos', 'headteacher', 'school_admin'),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const result = await acknowledgeMarksheetCorrectionNotice(
        req.schoolId!,
        req.params.requestId,
        {
          uid: dbUser.uid,
          email: dbUser.email,
          staffId: dbUser.staffId,
          name: dbUser.name,
          role: dbUser.schoolRole,
        }
      );
      res.json(result);
    } catch (error: unknown) {
      next(error);
    }
  }
);

marksheetsRouter.get(
  '/schools/:schoolId/remarks',
  requireAuth,
  requireTenantScope,
  requireModule('marks_exams'),
  requireRoles('teacher', 'class_teacher', 'dos', 'headteacher', 'school_admin'),
  async (req: AuthRequest, res, next) => {
    try {
      const remarks = await queryTenantRemarksFiltered(req.schoolId!, {
        examId: typeof req.query.examId === 'string' ? req.query.examId : undefined,
        classId: typeof req.query.classId === 'string' ? req.query.classId : undefined,
        studentId: typeof req.query.studentId === 'string' ? req.query.studentId : undefined,
      });
      res.json({ remarks });
    } catch (error: unknown) {
      next(error);
    }
  }
);

marksheetsRouter.put(
  '/schools/:schoolId/remarks',
  requireAuth,
  requireTenantScope,
  requireModule('marks_exams'),
  requireRoles('class_teacher', 'dos', 'headteacher', 'school_admin'),
  validateBody(remarkSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const body = req.body as {
        examId: string;
        studentId: string;
        field: 'classTeacherRemark' | 'dosRemark' | 'headTeacherRemark';
        value: string;
      };
      const dbUser = req.dbUser!;
      await upsertTenantStudentRemark(
        req.schoolId!,
        body.examId,
        body.studentId,
        body.field,
        body.value,
        {
          uid: dbUser.uid,
          email: dbUser.email,
          staffId: dbUser.staffId,
          role: dbUser.schoolRole,
        }
      );
      res.json({ ok: true });
    } catch (error: unknown) {
      next(error);
    }
  }
);
