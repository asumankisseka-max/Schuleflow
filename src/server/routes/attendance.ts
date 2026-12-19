import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRoles, type AuthRequest } from '../../middleware/auth.ts';
import { requireModule } from '../../middleware/moduleGate.ts';
import { requireTenantScope } from '../../middleware/tenant.ts';
import {
  assertTeacherCanAccessClass,
  correctAttendanceRecord,
  getAttendanceDashboardSummary,
  getAttendanceReport,
  getAttendanceSettings,
  getClassAttendanceRosterForDate,
  getOfflineRosterTokenHashes,
  getParentChildAttendance,
  recordAttendanceScan,
  saveManualRegisterBulk,
} from '../../modules/attendance/attendanceRepo.ts';
import { updateSchoolModuleSettings } from '../../modules/modulesRepo.ts';
import { validateBody } from '../middleware/validate.ts';

export const attendanceRouter = Router();

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format.');
const statusEnum = z.enum(['present', 'late', 'absent', 'excused']);

const settingsSchema = z.object({
  mode: z.enum(['daily', 'per_lesson']),
  lateAfter: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM cutoff format.'),
  periods: z.array(z.string().trim().min(1).max(20)).max(12).optional(),
});

const scanSchema = z.object({
  rawQr: z.string().trim().max(1500).optional(),
  tokenHash: z.string().trim().max(128).optional(),
  studentId: z.string().trim().max(120).optional(),
  date: dateStr,
  period: z.string().trim().max(20).optional(),
  status: statusEnum.optional(),
  source: z.enum(['qr', 'manual', 'offline_sync']).default('qr'),
  note: z.string().trim().max(240).optional(),
  idempotencyKey: z.string().trim().max(120).optional(),
  recordedAt: z.string().trim().max(60).optional(),
});

const manualRegisterSchema = z.object({
  classId: z.string().trim().min(1).max(120),
  date: dateStr,
  period: z.string().trim().max(20).optional(),
  entries: z
    .array(
      z.object({
        studentId: z.string().trim().min(1).max(120),
        status: statusEnum,
        note: z.string().trim().max(240).optional(),
      })
    )
    .min(1)
    .max(500),
});

const correctionSchema = z.object({
  newStatus: statusEnum,
  reason: z.string().trim().min(3, 'Enter a reason for this correction.').max(240),
  note: z.string().trim().max(240).optional(),
});

attendanceRouter.get(
  '/schools/:schoolId/attendance/settings',
  requireAuth,
  requireTenantScope,
  requireModule('attendance'),
  requireRoles('school_admin', 'dos', 'headteacher', 'class_teacher', 'teacher'),
  async (req: AuthRequest, res, next) => {
    try {
      const settings = await getAttendanceSettings(req.schoolId!);
      res.json({ settings });
    } catch (err) {
      next(err);
    }
  }
);

attendanceRouter.put(
  '/schools/:schoolId/attendance/settings',
  requireAuth,
  requireTenantScope,
  requireModule('attendance'),
  requireRoles('school_admin', 'dos', 'headteacher'),
  validateBody(settingsSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const saved = await updateSchoolModuleSettings(
        req.schoolId!,
        'attendance',
        req.body as Record<string, unknown>,
        { uid: dbUser.uid, email: dbUser.email, role: dbUser.schoolRole }
      );
      res.json({ settings: saved.settings });
    } catch (err) {
      next(err);
    }
  }
);

attendanceRouter.get(
  '/schools/:schoolId/attendance/summary',
  requireAuth,
  requireTenantScope,
  requireModule('attendance'),
  requireRoles('school_admin', 'dos', 'headteacher', 'class_teacher', 'teacher'),
  async (req: AuthRequest, res, next) => {
    try {
      const date =
        typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
          ? req.query.date
          : new Date().toISOString().slice(0, 10);
      const summary = await getAttendanceDashboardSummary(req.schoolId!, date);
      res.json(summary);
    } catch (err) {
      next(err);
    }
  }
);

attendanceRouter.get(
  '/schools/:schoolId/attendance/roster',
  requireAuth,
  requireTenantScope,
  requireModule('attendance'),
  requireRoles('school_admin', 'dos', 'headteacher', 'class_teacher', 'teacher'),
  async (req: AuthRequest, res, next) => {
    try {
      const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : '';
      const date =
        typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
          ? req.query.date
          : new Date().toISOString().slice(0, 10);
      const period = typeof req.query.period === 'string' ? req.query.period : '';
      if (!classId) {
        return res.status(400).json({ error: 'classId is required.' });
      }
      const dbUser = req.dbUser!;
      await assertTeacherCanAccessClass(
        req.schoolId!,
        {
          uid: dbUser.uid,
          email: dbUser.email,
          name: dbUser.name,
          role: dbUser.schoolRole,
          staffId: dbUser.staffId,
        },
        classId
      );
      const data = await getClassAttendanceRosterForDate(req.schoolId!, classId, date, period);
      res.json(data);
    } catch (err) {
      next(err);
    }
  }
);

attendanceRouter.get(
  '/schools/:schoolId/attendance/offline-roster',
  requireAuth,
  requireTenantScope,
  requireModule('attendance'),
  requireRoles('school_admin', 'dos', 'headteacher', 'class_teacher', 'teacher'),
  async (req: AuthRequest, res, next) => {
    try {
      const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : undefined;
      const roster = await getOfflineRosterTokenHashes(req.schoolId!, classId || undefined);
      res.json({ roster });
    } catch (err) {
      next(err);
    }
  }
);

attendanceRouter.post(
  '/schools/:schoolId/attendance/scan',
  requireAuth,
  requireTenantScope,
  requireModule('attendance'),
  requireRoles('school_admin', 'dos', 'headteacher', 'class_teacher', 'teacher'),
  validateBody(scanSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const body = req.body as Parameters<typeof recordAttendanceScan>[1];
      const result = await recordAttendanceScan(req.schoolId!, body, {
        uid: dbUser.uid,
        email: dbUser.email,
        name: dbUser.name,
        role: dbUser.schoolRole,
        staffId: dbUser.staffId,
      });
      res.status(result.duplicate ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  }
);

attendanceRouter.post(
  '/schools/:schoolId/attendance/register',
  requireAuth,
  requireTenantScope,
  requireModule('attendance'),
  requireRoles('school_admin', 'dos', 'headteacher', 'class_teacher', 'teacher'),
  validateBody(manualRegisterSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const result = await saveManualRegisterBulk(
        req.schoolId!,
        req.body as Parameters<typeof saveManualRegisterBulk>[1],
        {
          uid: dbUser.uid,
          email: dbUser.email,
          name: dbUser.name,
          role: dbUser.schoolRole,
          staffId: dbUser.staffId,
        }
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

attendanceRouter.patch(
  '/schools/:schoolId/attendance/:recordId',
  requireAuth,
  requireTenantScope,
  requireModule('attendance'),
  requireRoles('school_admin', 'dos', 'headteacher'),
  validateBody(correctionSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const record = await correctAttendanceRecord(
        req.schoolId!,
        req.params.recordId,
        req.body as Parameters<typeof correctAttendanceRecord>[2],
        {
          uid: dbUser.uid,
          email: dbUser.email,
          name: dbUser.name,
          role: dbUser.schoolRole,
          staffId: dbUser.staffId,
        }
      );
      res.json({ record });
    } catch (err) {
      next(err);
    }
  }
);

attendanceRouter.get(
  '/schools/:schoolId/attendance/reports',
  requireAuth,
  requireTenantScope,
  requireModule('attendance'),
  requireRoles('school_admin', 'dos', 'headteacher', 'class_teacher', 'teacher'),
  async (req: AuthRequest, res, next) => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const startDate =
        typeof req.query.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.startDate)
          ? req.query.startDate
          : today.slice(0, 8) + '01';
      const endDate =
        typeof req.query.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.endDate)
          ? req.query.endDate
          : today;
      const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : undefined;
      const report = await getAttendanceReport(req.schoolId!, {
        classId: classId || undefined,
        startDate,
        endDate,
      });
      res.json(report);
    } catch (err) {
      next(err);
    }
  }
);

attendanceRouter.get(
  '/parent/children/:studentId/attendance',
  requireAuth,
  requireModule('parent_portal'),
  requireModule('attendance'),
  requireRoles('parent'),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const data = await getParentChildAttendance(
        dbUser.schoolId!,
        dbUser.uid,
        req.params.studentId
      );
      res.json(data);
    } catch (err) {
      next(err);
    }
  }
);
