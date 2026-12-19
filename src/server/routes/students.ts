import { Router } from 'express';
import { revokeAndReplaceStudentQr } from '../../db/idCardsAndParentsRepo.ts';
import {
  addStudentsWithQuotaCheck,
  bulkPromoteTenantStudents,
  deleteTenantStudent,
  getTenantStudentPhoto,
  queryTenantStudentsPaginated,
  recordAuditLog,
  updateTenantStudent,
} from '../../db/repository.ts';
import {
  createStudentsBodySchema,
  promoteStudentsSchema,
  revokeStudentQrSchema,
  studentProfileSchema,
} from '../../lib/validationSchemas.ts';
import { requireAuth, requireRoles, type AuthRequest } from '../../middleware/auth.ts';
import { requireTenantScope } from '../../middleware/tenant.ts';
import type { StudentProfile } from '../../types.ts';
import { validateBody } from '../middleware/validate.ts';
import { getRequestOrigin } from '../utils/requestContext.ts';

export const studentsRouter = Router();

studentsRouter.get(
  '/schools/:schoolId/students',
  requireAuth,
  requireTenantScope,
  requireRoles('school_admin', 'dos', 'headteacher', 'class_teacher', 'teacher', 'bursar'),
  async (req: AuthRequest, res, next) => {
    try {
      const result = await queryTenantStudentsPaginated(req.schoolId!, {
        page: req.query.page ? Number(req.query.page) : 1,
        limit: req.query.limit ? Number(req.query.limit) : 50,
        classId: typeof req.query.classId === 'string' ? req.query.classId : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
      });
      res.json(result);
    } catch (error: unknown) {
      next(error);
    }
  }
);

studentsRouter.get(
  '/schools/:schoolId/students/:studentId/photo',
  requireAuth,
  requireTenantScope,
  requireRoles('school_admin', 'dos', 'headteacher', 'class_teacher', 'teacher', 'bursar'),
  async (req: AuthRequest, res, next) => {
    try {
      const photo = await getTenantStudentPhoto(req.schoolId!, req.params.studentId);
      res.json(photo);
    } catch (error: unknown) {
      next(error);
    }
  }
);

studentsRouter.post(
  '/schools/:schoolId/students',
  requireAuth,
  requireTenantScope,
  requireRoles('school_admin', 'dos', 'headteacher'),
  validateBody(createStudentsBodySchema),
  async (req: AuthRequest, res, next) => {
    try {
      const body = req.body as { students?: StudentProfile[]; student?: StudentProfile };
      const items = (body.students ?? (body.student ? [body.student] : [])) as StudentProfile[];
      const saved = await addStudentsWithQuotaCheck(req.schoolId!, items);
      res.status(201).json({ students: saved });
    } catch (error: unknown) {
      next(error);
    }
  }
);

studentsRouter.put(
  '/schools/:schoolId/students/:studentId',
  requireAuth,
  requireTenantScope,
  requireRoles('school_admin', 'dos', 'headteacher'),
  validateBody(studentProfileSchema, {
    mapInput: (req) => ({
      ...((req.body ?? {}) as Record<string, unknown>),
      id: req.params.studentId,
    }),
  }),
  async (req: AuthRequest, res, next) => {
    try {
      const updated = await updateTenantStudent(req.schoolId!, req.body as StudentProfile);
      res.json({ student: updated });
    } catch (error: unknown) {
      next(error);
    }
  }
);

studentsRouter.delete(
  '/schools/:schoolId/students/:studentId',
  requireAuth,
  requireTenantScope,
  requireRoles('school_admin', 'dos', 'headteacher'),
  async (req: AuthRequest, res, next) => {
    try {
      await deleteTenantStudent(req.schoolId!, req.params.studentId);
      res.json({ ok: true });
    } catch (error: unknown) {
      next(error);
    }
  }
);

studentsRouter.post(
  '/schools/:schoolId/students/promote',
  requireAuth,
  requireTenantScope,
  requireRoles('school_admin', 'dos', 'headteacher'),
  validateBody(promoteStudentsSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const schoolId = req.schoolId!;
      const body = req.body as {
        studentIds: string[];
        targetClassId?: string;
        targetAcademicYear?: string;
        targetStatus?: 'active' | 'transferred' | 'inactive';
        updateSchoolYear?: boolean;
        resetElectives?: boolean;
      };
      const result = await bulkPromoteTenantStudents(schoolId, body.studentIds, {
        targetClassId: body.targetClassId,
        targetAcademicYear: body.targetAcademicYear,
        targetStatus: body.targetStatus,
        updateSchoolYear: body.updateSchoolYear,
        resetElectives: body.resetElectives,
      });
      await recordAuditLog({
        userId: req.dbUser!.uid,
        userEmail: req.dbUser!.email,
        userRole: req.dbUser!.schoolRole,
        schoolId,
        action: 'STUDENTS_PROMOTED',
        details: `${req.dbUser!.name} promoted/updated ${result.updatedCount} student(s)${
          result.targetClassName ? ` to ${result.targetClassName}` : ''
        }${result.targetAcademicYear ? ` (${result.targetAcademicYear})` : ''}${
          result.targetStatus ? ` [status: ${result.targetStatus}]` : ''
        }.`,
      });
      res.json({ ok: true, ...result });
    } catch (error: unknown) {
      next(error);
    }
  }
);

studentsRouter.post(
  '/schools/:schoolId/students/:studentId/qr/revoke-replace',
  requireAuth,
  requireTenantScope,
  requireRoles('school_admin', 'dos', 'headteacher'),
  validateBody(revokeStudentQrSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const body = req.body as { reason: string };
      const dbUser = req.dbUser!;
      const result = await revokeAndReplaceStudentQr(
        req.schoolId!,
        req.params.studentId,
        body.reason,
        {
          uid: dbUser.uid,
          email: dbUser.email,
          staffId: dbUser.staffId,
          name: dbUser.name,
          role: dbUser.schoolRole,
        },
        getRequestOrigin(req)
      );
      res.json(result);
    } catch (error: unknown) {
      next(error);
    }
  }
);
