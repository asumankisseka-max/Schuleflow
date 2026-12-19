import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { scrypt as nodeScrypt, randomBytes } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import app from '../server.ts';
import { closeDbPool, db } from '../src/db/index.ts';
import { deleteSchoolTenant, withTenantScope } from '../src/db/repository.ts';
import { staffTeachers, users } from '../src/db/schema.ts';
import { ensureInitialTenantsSeeded, provisionNewSchoolTenant } from '../src/db/seed.ts';
import {
  assertProductionSecrets,
  hashPassword,
  needsPasswordRehash,
} from '../src/lib/passwordAuth.ts';
import { validateAndStoreMediaUpload } from '../src/lib/mediaStorage.ts';

process.env.TEST_MODE = 'true';
process.env.DISABLE_RATE_LIMIT = 'true';

let server: http.Server;
let baseUrl = '';
const createdSchoolIds: string[] = [];

async function apiJson<T = Record<string, unknown>>(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

describe('Multi-Tenant Security, RBAC, Optimistic Locking & Archival API Integration', () => {
  let schoolAId = '';
  let schoolACode = '';
  let schoolBId = '';
  let schoolBCode = '';
  let adminAToken = '';
  let adminAEmail = '';
  let teacherAToken = '';
  let teacherAId = '';
  let teacherAStaffId = '';
  let superAdminEmail = '';
  let superAdminUid = '';
  let stamp = '';
  let examAId = '';
  let classAId = '';
  let subjectAId = '';
  let unassignedSubjectAId = '';

  before(async () => {
    await ensureInitialTenantsSeeded();
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;

    stamp = Date.now().toString(36);
    superAdminEmail = `test-superadmin-${stamp}@schuleflow.ug`;
    superAdminUid = `test:superadmin:${stamp}`;
    await db.insert(users).values({
      uid: superAdminUid,
      staffId: null,
      email: superAdminEmail,
      username: `sa_${stamp}`,
      passwordHash: await hashPassword('SuperAdminPass2026!'),
      name: 'Test Super Admin',
      globalRole: 'super_admin',
      schoolId: null,
      schoolRole: 'school_admin',
      active: true,
    });

    const schoolA = await provisionNewSchoolTenant({
      name: `Test Horizon Academy ${stamp}`,
      subdomain: `tha-${stamp}`,
      motto: 'Integrity First',
      district: 'Kampala',
      region: 'Central',
      address: 'Kampala',
      phone: '+256 772 111222',
      email: `info-${stamp}@tha.ac.ug`,
      principalName: 'Headteacher A',
      dosName: 'DOS A',
      adminName: 'Admin Alpha',
      adminEmail: `admin-${stamp}@tha.ac.ug`,
      adminPhone: '+256 772 333444',
      adminPassword: 'AlphaPass2026!',
      plan: 'standard',
      curriculumScope: 'olevel_only',
      status: 'active',
      academicYear: '2026',
      termName: 'Term III',
    });
    createdSchoolIds.push(schoolA.id);
    schoolAId = schoolA.id;
    schoolACode = schoolA.schoolCode;
    adminAEmail = `admin-${stamp}@tha.ac.ug`;

    const schoolB = await provisionNewSchoolTenant({
      name: `Test Nile College ${stamp}`,
      subdomain: `tnc-${stamp}`,
      motto: 'Knowledge Power',
      district: 'Jinja',
      region: 'Eastern',
      address: 'Jinja',
      phone: '+256 772 555666',
      email: `info-${stamp}@tnc.ac.ug`,
      principalName: 'Headteacher B',
      dosName: 'DOS B',
      adminName: 'Admin Beta',
      adminEmail: `admin-${stamp}@tnc.ac.ug`,
      adminPhone: '+256 772 777888',
      adminPassword: 'BetaPass2026!',
      plan: 'standard',
      curriculumScope: 'olevel_only',
      status: 'active',
      academicYear: '2026',
      termName: 'Term III',
    });
    createdSchoolIds.push(schoolB.id);
    schoolBId = schoolB.id;
    schoolBCode = schoolB.schoolCode;

    // Login Admin A with single-flow identifier + password (no schoolCode or mode required)
    const loginRes = await apiJson<{
      token: string;
      user: { uid: string; schoolId: string | null };
    }>('/api/v1/auth/login', {
      method: 'POST',
      body: {
        identifier: adminAEmail,
        password: 'AlphaPass2026!',
      },
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.data.user.schoolId, schoolAId);
    adminAToken = loginRes.data.token;

    // Bootstrap School A to obtain seeded IDs
    const bootRes = await apiJson<{
      db: {
        exams: Array<{ id: string }>;
        classes: Array<{ id: string }>;
        subjects: Array<{ id: string }>;
      };
    }>(`/api/v1/schools/${schoolAId}/bootstrap`, { token: adminAToken });
    assert.equal(bootRes.status, 200);
    examAId = bootRes.data.db.exams[0].id;
    classAId = bootRes.data.db.classes[0].id;
    subjectAId = bootRes.data.db.subjects[0].id;
    unassignedSubjectAId = bootRes.data.db.subjects[1].id;

    // Create Teacher A assigned only to classAId & subjectAId
    teacherAId = `${schoolAId}:usr-tch-test`;
    const staffSave = await apiJson<{ staff: { staffId: string; id: string } }>(
      `/api/v1/schools/${schoolAId}/staff`,
      {
        method: 'PUT',
        token: adminAToken,
        body: {
          id: teacherAId,
          name: 'Teacher Test',
          email: `teacher-${stamp}@tha.ac.ug`,
          username: `t_${stamp}`,
          password: 'TeacherPass2026!',
          role: 'teacher',
          active: true,
          phone: '+256 772 909090',
          assignedClassIds: [classAId],
          assignedSubjectIds: [subjectAId],
        },
      }
    );
    assert.equal(staffSave.status, 200);
    teacherAStaffId = staffSave.data.staff.staffId;
    assert.ok(teacherAStaffId.length > 0 && teacherAStaffId.length < 4);

    // Attempting to sign in with bare short numeric ID without School ID requires School ID (409)
    const bareShortLogin = await apiJson<{ code?: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: {
        identifier: teacherAStaffId,
        password: 'TeacherPass2026!',
      },
    });
    assert.equal(bareShortLogin.status, 409);
    assert.equal(bareShortLogin.data.code, 'SCHOOL_CODE_REQUIRED');

    // Login Teacher A using School ID + short Staff ID (both padded '005' and unpadded '5')
    const shortUnpaddedLogin = await apiJson<{ token: string; user: { schoolId: string | null } }>(
      '/api/v1/auth/login',
      {
        method: 'POST',
        body: {
          schoolCode: schoolACode,
          identifier: String(Number(teacherAStaffId)),
          password: 'TeacherPass2026!',
        },
      }
    );
    assert.equal(shortUnpaddedLogin.status, 200);
    assert.equal(shortUnpaddedLogin.data.user.schoolId, schoolAId);

    const teacherLogin = await apiJson<{ token: string; user: { schoolId: string | null } }>(
      '/api/v1/auth/login',
      {
        method: 'POST',
        body: {
          schoolCode: schoolACode,
          identifier: teacherAStaffId,
          password: 'TeacherPass2026!',
        },
      }
    );
    assert.equal(teacherLogin.status, 200);
    assert.equal(teacherLogin.data.user.schoolId, schoolAId);
    teacherAToken = teacherLogin.data.token;
  });

  after(async () => {
    if (superAdminUid) {
      await db
        .delete(users)
        .where(eq(users.uid, superAdminUid))
        .catch(() => {});
    }
    for (const sid of createdSchoolIds) {
      await deleteSchoolTenant(sid).catch(() => {});
    }
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await closeDbPool();
  });

  it('enforces strict cross-tenant isolation (School A cannot read School B)', async () => {
    const crossBoot = await apiJson(`/api/v1/schools/${schoolBId}/bootstrap`, {
      token: adminAToken,
    });
    assert.equal(crossBoot.status, 403);

    const crossStudents = await apiJson(`/api/v1/schools/${schoolBId}/students`, {
      token: adminAToken,
    });
    assert.equal(crossStudents.status, 403);
  });

  it('supports streamless classes, archiving/restoring, and safe delete', async () => {
    const streamlessId = `${schoolAId}:cls-nostream`;
    const createCls = await apiJson<{ cls: { id: string; name: string; stream?: string } }>(
      `/api/v1/schools/${schoolAId}/classes`,
      {
        method: 'PUT',
        token: adminAToken,
        body: {
          cls: {
            id: streamlessId,
            gradeLevel: 'S.3',
            level: 'olevel',
            classTeacherId: '',
            subjectIds: [subjectAId],
            subjectTeacherMap: {},
          },
        },
      }
    );
    assert.equal(createCls.status, 200);
    assert.equal(createCls.data.cls.name, 'S.3');

    const archiveRes = await apiJson<{ archived: boolean }>(
      `/api/v1/schools/${schoolAId}/classes/${encodeURIComponent(streamlessId)}?mode=archive`,
      { method: 'DELETE', token: adminAToken }
    );
    assert.equal(archiveRes.status, 200);
    assert.equal(archiveRes.data.archived, true);

    const restoreRes = await apiJson<{ archived: boolean }>(
      `/api/v1/schools/${schoolAId}/classes/${encodeURIComponent(streamlessId)}?mode=restore`,
      { method: 'DELETE', token: adminAToken }
    );
    assert.equal(restoreRes.status, 200);
    assert.equal(restoreRes.data.archived, false);

    const deleteRes = await apiJson<{ mode: string }>(
      `/api/v1/schools/${schoolAId}/classes/${encodeURIComponent(streamlessId)}?mode=delete`,
      { method: 'DELETE', token: adminAToken }
    );
    assert.equal(deleteRes.status, 200);
    assert.equal(deleteRes.data.mode, 'delete');
  });

  it('enforces teacher marksheet RBAC and optimistic locking (409 Conflict)', async () => {
    // Teacher cannot edit an unassigned subject
    const unassignedAttempt = await apiJson(`/api/v1/schools/${schoolAId}/marksheets`, {
      method: 'POST',
      token: teacherAToken,
      body: {
        id: `ms-${examAId}-${classAId}-${unassignedSubjectAId}`,
        examId: examAId,
        classId: classAId,
        subjectId: unassignedSubjectAId,
        teacherId: teacherAId,
        status: 'draft',
        entries: {},
        lastModified: new Date().toISOString(),
        auditHistory: [],
      },
    });
    assert.equal(unassignedAttempt.status, 403);

    // Teacher cannot self-approve a marksheet
    const selfApproveAttempt = await apiJson(`/api/v1/schools/${schoolAId}/marksheets`, {
      method: 'POST',
      token: teacherAToken,
      body: {
        id: `ms-${examAId}-${classAId}-${subjectAId}`,
        examId: examAId,
        classId: classAId,
        subjectId: subjectAId,
        teacherId: teacherAId,
        status: 'approved',
        entries: {},
        lastModified: new Date().toISOString(),
        auditHistory: [],
      },
    });
    assert.equal(selfApproveAttempt.status, 403);

    // First valid save inserts with version = 1
    const firstSave = await apiJson<{ marksheet: { version: number } }>(
      `/api/v1/schools/${schoolAId}/marksheets`,
      {
        method: 'POST',
        token: teacherAToken,
        body: {
          id: `ms-${examAId}-${classAId}-${subjectAId}`,
          examId: examAId,
          classId: classAId,
          subjectId: subjectAId,
          teacherId: teacherAId,
          status: 'draft',
          entries: {},
          lastModified: new Date().toISOString(),
          auditHistory: [],
        },
      }
    );
    assert.equal(firstSave.status, 200);
    assert.equal(firstSave.data.marksheet.version, 1);

    // Second valid save with version = 1 increments to version = 2
    const secondSave = await apiJson<{ marksheet: { version: number } }>(
      `/api/v1/schools/${schoolAId}/marksheets`,
      {
        method: 'POST',
        token: teacherAToken,
        body: {
          id: `ms-${examAId}-${classAId}-${subjectAId}`,
          examId: examAId,
          classId: classAId,
          subjectId: subjectAId,
          teacherId: teacherAId,
          status: 'draft',
          version: 1,
          entries: {},
          lastModified: new Date().toISOString(),
          auditHistory: [],
        },
      }
    );
    assert.equal(secondSave.status, 200);
    assert.equal(secondSave.data.marksheet.version, 2);

    // Submitting stale version: 1 fails with 409 Conflict
    const staleSave = await apiJson(`/api/v1/schools/${schoolAId}/marksheets`, {
      method: 'POST',
      token: adminAToken,
      body: {
        id: `ms-${examAId}-${classAId}-${subjectAId}`,
        examId: examAId,
        classId: classAId,
        subjectId: subjectAId,
        teacherId: teacherAId,
        status: 'draft',
        version: 1,
        entries: {},
        lastModified: new Date().toISOString(),
        auditHistory: [],
      },
    });
    assert.equal(staleSave.status, 409);
  });

  it('forces mandatory password change after admin temporary password reset', async () => {
    const resetRes = await apiJson<{ temporaryPassword: string; staffId: string }>(
      `/api/v1/schools/${schoolAId}/staff/${encodeURIComponent(teacherAId)}/reset-password`,
      {
        method: 'POST',
        token: adminAToken,
        body: {},
      }
    );
    assert.equal(resetRes.status, 200);
    assert.ok(resetRes.data.temporaryPassword.length >= 8);

    // Sign in with temporary password -> mustChangePassword should be true
    const tempLogin = await apiJson<{
      token: string;
      user: { mustChangePassword?: boolean };
    }>('/api/v1/auth/login', {
      method: 'POST',
      body: {
        schoolCode: schoolACode,
        identifier: resetRes.data.staffId,
        password: resetRes.data.temporaryPassword,
        mode: 'school',
      },
    });
    assert.equal(tempLogin.status, 200);
    assert.equal(tempLogin.data.user.mustChangePassword, true);

    // Complete mandatory password change
    const changeRes = await apiJson<{
      token: string;
      user: { mustChangePassword?: boolean };
    }>('/api/v1/auth/change-password', {
      method: 'POST',
      token: tempLogin.data.token,
      body: {
        currentPassword: resetRes.data.temporaryPassword,
        newPassword: 'NewPersonalPass2026!',
      },
    });
    assert.equal(changeRes.status, 200);
    assert.ok(changeRes.data.token);
    assert.equal(changeRes.data.user.mustChangePassword, false);

    // Verify new password signs in cleanly without mustChangePassword flag (and update teacherAToken since reset revoked prior sessions)
    const finalLogin = await apiJson<{ token: string; user: { mustChangePassword?: boolean } }>(
      '/api/v1/auth/login',
      {
        method: 'POST',
        body: {
          schoolCode: schoolACode,
          identifier: resetRes.data.staffId,
          password: 'NewPersonalPass2026!',
          mode: 'school',
        },
      }
    );
    assert.equal(finalLogin.status, 200);
    assert.equal(finalLogin.data.user.mustChangePassword, false);
    teacherAToken = finalLogin.data.token;
  });

  it('exposes database-backed media storage status & upload validation endpoint', async () => {
    const statusRes = await apiJson<{
      backend: string;
      inlineLogoCount: number;
      inlineStudentPhotosCount: number;
      externalUrlStudentPhotosCount: number;
    }>(`/api/v1/schools/${schoolAId}/media/status`, { token: adminAToken });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.backend, 'postgresql');

    const samplePngDataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const uploadRes = await apiJson<{ url: string; storage: string }>(
      `/api/v1/schools/${schoolAId}/media/upload`,
      {
        method: 'POST',
        token: adminAToken,
        body: {
          folder: 'logos',
          entityId: 'school-logo',
          dataUrl: samplePngDataUrl,
        },
      }
    );
    assert.equal(uploadRes.status, 201);
    assert.equal(uploadRes.data.storage, 'database');
    assert.equal(uploadRes.data.url, samplePngDataUrl);

    const validatedDirect = validateAndStoreMediaUpload({ dataUrl: samplePngDataUrl });
    assert.equal(validatedDirect.storage, 'database');
    assert.equal(validatedDirect.url, samplePngDataUrl);
  });

  it('automatically separates Super Admin from schools via credentials and enforces strict isolation & disambiguation', async () => {
    // 1. Seeded Super Admin & test Super Admin log in using ONLY identifier + password (no mode, no schoolCode)
    const oldSaPwdRejected = await apiJson('/api/v1/auth/login', {
      method: 'POST',
      body: {
        identifier: 'superadmin@schuleflow.ac.ug',
        password: 'admin@schuleflow',
      },
    });
    assert.equal(oldSaPwdRejected.status, 401);

    const defaultSaLogin = await apiJson<{
      token: string;
      user: { email: string; globalRole: string; schoolId: string | null };
    }>('/api/v1/auth/login', {
      method: 'POST',
      body: {
        identifier: 'superadmin@schuleflow.ac.ug',
        password: '#asu20man',
      },
    });
    assert.equal(defaultSaLogin.status, 200);
    assert.equal(defaultSaLogin.data.user.email, 'superadmin@schuleflow.ac.ug');
    assert.equal(defaultSaLogin.data.user.globalRole, 'super_admin');
    assert.equal(defaultSaLogin.data.user.schoolId, null);

    const saLogin = await apiJson<{
      token: string;
      user: { globalRole: string; schoolId: string | null };
    }>('/api/v1/auth/login', {
      method: 'POST',
      body: {
        identifier: superAdminEmail,
        password: 'SuperAdminPass2026!',
      },
    });
    assert.equal(saLogin.status, 200);
    assert.equal(saLogin.data.user.globalRole, 'super_admin');
    assert.equal(saLogin.data.user.schoolId, null);

    // Super Admin can access platform endpoints, but is strictly blocked (403) from school tenant routes
    const saPlatform = await apiJson('/api/v1/platform/schools', { token: saLogin.data.token });
    assert.equal(saPlatform.status, 200);
    const saBlockedFromSchool = await apiJson(`/api/v1/schools/${schoolAId}/bootstrap`, {
      token: saLogin.data.token,
    });
    assert.equal(saBlockedFromSchool.status, 403);

    // School Admin is strictly blocked (403) from platform admin routes
    const schoolBlockedFromPlatform = await apiJson('/api/v1/platform/schools', {
      token: adminAToken,
    });
    assert.equal(schoolBlockedFromPlatform.status, 403);

    const schoolBlockedFromReset = await apiJson('/api/v1/platform/reset-baseline', {
      method: 'POST',
      token: adminAToken,
      body: { confirmText: 'RESET' },
    });
    assert.equal(schoolBlockedFromReset.status, 403);

    const invalidResetConfirm = await apiJson('/api/v1/platform/reset-baseline', {
      method: 'POST',
      token: saLogin.data.token,
      body: { confirmText: 'NOPE' },
    });
    assert.equal(invalidResetConfirm.status, 400);

    // 2. Unknown identifier & wrong password return uniform 401
    const unknownRes = await apiJson<{ error: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: {
        identifier: `nobody-${stamp}@example.com`,
        password: 'WrongPassword123!',
      },
    });
    const wrongPwdRes = await apiJson<{ error: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: {
        identifier: superAdminEmail,
        password: 'WrongPassword123!',
      },
    });
    assert.equal(unknownRes.status, 401);
    assert.equal(wrongPwdRes.status, 401);
    assert.equal(unknownRes.data.error, wrongPwdRes.data.error);

    // 3. Multi-school credential collision safely requires School Code disambiguation (409)
    const loginB = await apiJson<{ token: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: {
        identifier: `admin-${stamp}@tnc.ac.ug`,
        password: 'BetaPass2026!',
      },
    });
    assert.equal(loginB.status, 200);
    const adminBToken = loginB.data.token;

    const sharedEmail = `shared-${stamp}@educator.ug`;
    const sharedPwd = 'SharedPass2026!';
    const saveSharedA = await apiJson(`/api/v1/schools/${schoolAId}/staff`, {
      method: 'PUT',
      token: adminAToken,
      body: {
        id: `${schoolAId}:usr-shared`,
        name: 'Shared Educator A',
        email: sharedEmail,
        username: `shared_a_${stamp}`,
        password: sharedPwd,
        role: 'teacher',
        active: true,
        assignedClassIds: [],
        assignedSubjectIds: [],
      },
    });
    const saveSharedB = await apiJson(`/api/v1/schools/${schoolBId}/staff`, {
      method: 'PUT',
      token: adminBToken,
      body: {
        id: `${schoolBId}:usr-shared`,
        name: 'Shared Educator B',
        email: sharedEmail,
        username: `shared_b_${stamp}`,
        password: sharedPwd,
        role: 'dos',
        active: true,
        assignedClassIds: [],
        assignedSubjectIds: [],
      },
    });
    assert.equal(saveSharedA.status, 200);
    assert.equal(saveSharedB.status, 200);

    // Without School Code -> refuses ambiguity with 409 SCHOOL_CODE_REQUIRED
    const ambiguousLogin = await apiJson<{ code?: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: {
        identifier: sharedEmail,
        password: sharedPwd,
      },
    });
    assert.equal(ambiguousLogin.status, 409);
    assert.equal(ambiguousLogin.data.code, 'SCHOOL_CODE_REQUIRED');

    // With School B's code -> signs strictly into School B
    const disambiguatedLogin = await apiJson<{
      user: { schoolId: string | null; schoolCode: string | null; schoolRole: string };
    }>('/api/v1/auth/login', {
      method: 'POST',
      body: {
        schoolCode: schoolBCode,
        identifier: sharedEmail,
        password: sharedPwd,
      },
    });
    assert.equal(disambiguatedLogin.status, 200);
    assert.equal(disambiguatedLogin.data.user.schoolId, schoolBId);
    assert.equal(disambiguatedLogin.data.user.schoolCode, schoolBCode);
    assert.equal(disambiguatedLogin.data.user.schoolRole, 'dos');

    // 4. School staff API rejects reserving superadmin email or username
    const reservedAttempt = await apiJson(`/api/v1/schools/${schoolAId}/staff`, {
      method: 'PUT',
      token: adminAToken,
      body: {
        id: `${schoolAId}:usr-reserved`,
        name: 'Should Be Rejected',
        email: 'superadmin@schuleflow.ac.ug',
        username: 'superadmin',
        password: 'ValidPass2026!',
        role: 'teacher',
        active: true,
        assignedClassIds: [],
        assignedSubjectIds: [],
      },
    });
    assert.equal(reservedAttempt.status, 400);

    // 5. Even if a legacy database has a school_user row with the same email/password as a super_admin,
    // Super Admin login without schoolCode succeeds directly instead of returning 409 SCHOOL_CODE_REQUIRED
    const legacySchoolCollisionUid = `test:legacy-collision:${stamp}`;
    await db.insert(users).values({
      uid: legacySchoolCollisionUid,
      staffId: '998',
      email: superAdminEmail,
      username: `sa_school_${stamp}`,
      passwordHash: await hashPassword('SuperAdminPass2026!'),
      name: 'Legacy Colliding Row',
      globalRole: 'school_user',
      schoolId: schoolAId,
      schoolRole: 'teacher',
      active: true,
    });
    try {
      const saDirectLogin = await apiJson<{
        user: { globalRole: string; schoolId: string | null };
      }>('/api/v1/auth/login', {
        method: 'POST',
        body: {
          identifier: superAdminEmail,
          password: 'SuperAdminPass2026!',
        },
      });
      assert.equal(saDirectLogin.status, 200);
      assert.equal(saDirectLogin.data.user.globalRole, 'super_admin');
      assert.equal(saDirectLogin.data.user.schoolId, null);
    } finally {
      await db.delete(users).where(eq(users.uid, legacySchoolCollisionUid));
    }
  });

  it('requires SESSION_SECRET in production, enforces SameSite=Lax + security headers, and relaxes iframe headers only when EMBEDDED_MODE=true', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevTestMode = process.env.TEST_MODE;
    const prevSessionSecret = process.env.SESSION_SECRET;
    const prevEmbedded = process.env.EMBEDDED_MODE;
    const prevKService = process.env.K_SERVICE;

    process.env.NODE_ENV = 'production';
    delete process.env.TEST_MODE;
    delete process.env.SESSION_SECRET;
    delete process.env.EMBEDDED_MODE;
    delete process.env.K_SERVICE;

    try {
      assert.throws(() => assertProductionSecrets(), /at least 32 characters/i);
      if (prevKService !== undefined) process.env.K_SERVICE = prevKService;

      process.env.SESSION_SECRET = 'schuleflow-production-test-secret-key-32-plus-chars';

      const prodLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-proto': 'https',
        },
        body: JSON.stringify({
          identifier: superAdminEmail,
          password: 'SuperAdminPass2026!',
        }),
      });
      assert.equal(prodLoginRes.status, 200);
      const prodLoginData = (await prodLoginRes.json()) as {
        token: string;
        user: { email: string; globalRole: string };
      };
      assert.ok(prodLoginData.token);
      assert.equal(prodLoginData.user.globalRole, 'super_admin');

      // Default production mode: SameSite=Lax, X-Frame-Options=SAMEORIGIN, HSTS, CSP-Report-Only
      const defaultSetCookie = prodLoginRes.headers.get('set-cookie') ?? '';
      assert.match(defaultSetCookie, /SameSite=Lax/i);
      assert.doesNotMatch(defaultSetCookie, /SameSite=None/i);
      assert.equal(prodLoginRes.headers.get('x-frame-options'), 'SAMEORIGIN');
      assert.match(prodLoginRes.headers.get('strict-transport-security') ?? '', /max-age=31536000/);
      assert.match(
        prodLoginRes.headers.get('content-security-policy-report-only') ?? '',
        /frame-ancestors 'self'(?! https:\/\/aistudio)/
      );

      // With EMBEDDED_MODE=true over HTTPS: SameSite=None; Secure; Partitioned & frame-ancestors includes AI Studio
      process.env.EMBEDDED_MODE = 'true';
      const embeddedLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-proto': 'https',
        },
        body: JSON.stringify({
          identifier: superAdminEmail,
          password: 'SuperAdminPass2026!',
        }),
      });
      assert.equal(embeddedLoginRes.status, 200);
      const embeddedCookie = embeddedLoginRes.headers.get('set-cookie') ?? '';
      assert.match(embeddedCookie, /SameSite=None/i);
      assert.match(embeddedCookie, /Secure/i);
      assert.match(embeddedCookie, /Partitioned/i);
      assert.equal(embeddedLoginRes.headers.get('x-frame-options'), null);
      assert.match(
        embeddedLoginRes.headers.get('content-security-policy-report-only') ?? '',
        /frame-ancestors 'self' https:\/\/aistudio\.google\.com/
      );

      const syncRes = await apiJson<{ user: { email: string } }>('/api/v1/auth/sync', {
        method: 'POST',
        token: prodLoginData.token,
        body: {},
      });
      assert.equal(syncRes.status, 200);
      assert.equal(syncRes.data.user.email, superAdminEmail);
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevTestMode === undefined) delete process.env.TEST_MODE;
      else process.env.TEST_MODE = prevTestMode;
      if (prevSessionSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = prevSessionSecret;
      if (prevEmbedded === undefined) delete process.env.EMBEDDED_MODE;
      else process.env.EMBEDDED_MODE = prevEmbedded;
      if (prevKService === undefined) delete process.env.K_SERVICE;
      else process.env.K_SERVICE = prevKService;
    }
  });

  it('supports open-window edits with DOS notifications and enforces DOS approval unlock when exam window is closed', async () => {
    // Ensure at least 2 active students offering subjectAId exist in classAId
    const seedStuRes = await apiJson<{
      students: Array<{ id: string; classId: string; offeredSubjectIds?: string[] }>;
    }>(`/api/v1/schools/${schoolAId}/students`, {
      method: 'POST',
      token: adminAToken,
      body: {
        students: [
          {
            id: `${schoolAId}:stu-corr-1`,
            admissionNo: `ADM-${stamp}-1`,
            fullName: 'Student Correction One',
            gender: 'F',
            classId: classAId,
            academicYear: '2026',
            status: 'active',
            offeredSubjectIds: [subjectAId],
          },
          {
            id: `${schoolAId}:stu-corr-2`,
            admissionNo: `ADM-${stamp}-2`,
            fullName: 'Student Correction Two',
            gender: 'M',
            classId: classAId,
            academicYear: '2026',
            status: 'active',
            offeredSubjectIds: [subjectAId],
          },
        ],
      },
    });
    assert.equal(seedStuRes.status, 201);
    assert.deepEqual(seedStuRes.data.students[0].offeredSubjectIds, [subjectAId]);

    // Verify slim bootstrap (empty students/marksheets/remarks, counts present) and load class students & marksheets lazily
    const bootRes = await apiJson<{
      db: {
        exams: Array<{
          id: string;
          name: string;
          term: string;
          academicYear: string;
          startDate: string;
          endDate: string;
          classIds: string[];
          locked: boolean;
          published: boolean;
        }>;
        students: unknown[];
        marksheets: unknown[];
        counts?: { activeStudentsCount: number };
      };
    }>(`/api/v1/schools/${schoolAId}/bootstrap`, { token: teacherAToken });
    assert.equal(bootRes.status, 200);
    assert.equal(bootRes.data.db.students.length, 0);
    assert.equal(bootRes.data.db.marksheets.length, 0);
    assert.ok((bootRes.data.db.counts?.activeStudentsCount ?? 0) >= 2);

    const [stuListRes, msListRes] = await Promise.all([
      apiJson<{
        students: Array<{
          id: string;
          classId: string;
          status: string;
          offeredSubjectIds?: string[];
        }>;
      }>(
        `/api/v1/schools/${schoolAId}/students?classId=${encodeURIComponent(classAId)}&status=active&limit=100`,
        {
          token: teacherAToken,
        }
      ),
      apiJson<{
        marksheets: Array<{
          id: string;
          examId: string;
          classId: string;
          subjectId: string;
          version?: number;
        }>;
      }>(
        `/api/v1/schools/${schoolAId}/marksheets?examId=${encodeURIComponent(examAId)}&classId=${encodeURIComponent(classAId)}`,
        {
          token: teacherAToken,
        }
      ),
    ]);
    assert.equal(stuListRes.status, 200);
    assert.equal(msListRes.status, 200);

    const activeExamObj = bootRes.data.db.exams.find((e) => e.id === examAId)!;
    const classStudents = stuListRes.data.students.filter(
      (s) => s.classId === classAId && s.status === 'active'
    );
    assert.ok(classStudents.length >= 2);
    const existingMs = msListRes.data.marksheets.find(
      (m) => m.examId === examAId && m.classId === classAId && m.subjectId === subjectAId
    );
    const currentVersion = existingMs?.version ?? 2;

    // 1. Open exam window: teacher submits initial results cleanly
    const partialEntries: Record<
      string,
      { u1?: string; u2?: string; u3?: string; eot?: string; custom?: Record<string, string> }
    > = {
      [classStudents[0].id]: { u1: '2.6', u2: '2.4' },
      [classStudents[1].id]: { u1: '2.1' },
    };

    const directSubmit = await apiJson<{
      marksheet: { id: string; status: string; version: number; entries: typeof partialEntries };
    }>(`/api/v1/schools/${schoolAId}/marksheets`, {
      method: 'POST',
      token: teacherAToken,
      body: {
        id: existingMs?.id ?? `ms-${examAId}-${classAId}-${subjectAId}`,
        examId: examAId,
        classId: classAId,
        subjectId: subjectAId,
        teacherId: teacherAId,
        status: 'submitted',
        submittedAt: new Date().toISOString(),
        submittedBy: teacherAId,
        version: currentVersion,
        entries: partialEntries,
        lastModified: new Date().toISOString(),
        auditHistory: [],
      },
    });
    assert.equal(directSubmit.status, 200);
    assert.equal(directSubmit.data.marksheet.status, 'submitted');

    // 2. While exam window is OPEN, teacher edits submitted marks directly without DOS approval -> succeeds & notifies DOS!
    const openWindowCorrection = await apiJson<{
      marksheet: { id: string; status: string; version: number; entries: typeof partialEntries };
    }>(`/api/v1/schools/${schoolAId}/marksheets`, {
      method: 'POST',
      token: teacherAToken,
      body: {
        id: directSubmit.data.marksheet.id,
        examId: examAId,
        classId: classAId,
        subjectId: subjectAId,
        teacherId: teacherAId,
        status: 'submitted',
        submittedAt: new Date().toISOString(),
        submittedBy: teacherAId,
        version: directSubmit.data.marksheet.version,
        entries: {
          ...partialEntries,
          [classStudents[1].id]: { u1: '2.1', u2: '2.7', custom: { Quiz1: '18' } },
        },
        lastModified: new Date().toISOString(),
        auditHistory: [],
      },
    });
    assert.equal(openWindowCorrection.status, 200);
    assert.equal(openWindowCorrection.data.marksheet.entries[classStudents[1].id].u2, '2.7');
    assert.equal(
      openWindowCorrection.data.marksheet.entries[classStudents[1].id].custom?.Quiz1,
      '18'
    );

    // DOS sees the automatic correction notification identifying Teacher Test
    const bootNotif = await apiJson<{
      db: {
        correctionRequests?: Array<{
          id: string;
          status: string;
          requestedByName: string;
          requestedByStaffId?: string;
          reason: string;
        }>;
      };
    }>(`/api/v1/schools/${schoolAId}/bootstrap`, { token: adminAToken });
    assert.equal(bootNotif.status, 200);
    const dosNotice = bootNotif.data.db.correctionRequests?.find((r) => r.status === 'notified');
    assert.ok(dosNotice);
    assert.equal(dosNotice.requestedByName, 'Teacher Test');
    assert.equal(dosNotice.requestedByStaffId, teacherAStaffId);
    assert.ok(dosNotice.reason.includes('Open-window correction'));

    // DOS acknowledges notification -> transitions to 'acknowledged'
    const ackRes = await apiJson<{ request: { id: string; status: string } }>(
      `/api/v1/schools/${schoolAId}/correction-requests/${encodeURIComponent(dosNotice.id)}/acknowledge`,
      {
        method: 'POST',
        token: adminAToken,
        body: {},
      }
    );
    assert.equal(ackRes.status, 200);
    assert.equal(ackRes.data.request.status, 'acknowledged');

    // 3. Close the examination window (locked: true) -> teacher can NO LONGER edit without DOS approval
    const lockExamRes = await apiJson(`/api/v1/schools/${schoolAId}/examinations`, {
      method: 'PUT',
      token: adminAToken,
      body: {
        ...activeExamObj,
        locked: true,
      },
    });
    assert.equal(lockExamRes.status, 200);

    const closedWindowAttempt = await apiJson(`/api/v1/schools/${schoolAId}/marksheets`, {
      method: 'POST',
      token: teacherAToken,
      body: {
        id: openWindowCorrection.data.marksheet.id,
        examId: examAId,
        classId: classAId,
        subjectId: subjectAId,
        teacherId: teacherAId,
        status: 'submitted',
        version: openWindowCorrection.data.marksheet.version,
        entries: partialEntries,
        lastModified: new Date().toISOString(),
        auditHistory: [],
      },
    });
    assert.equal(closedWindowAttempt.status, 403);

    // 4. Teacher cannot request correction for an unassigned subject
    const unauthorizedReq = await apiJson(
      `/api/v1/schools/${schoolAId}/marksheets/correction-requests`,
      {
        method: 'POST',
        token: teacherAToken,
        body: {
          examId: examAId,
          classId: classAId,
          subjectId: unassignedSubjectAId,
          assessmentScope: 'u2',
          reason: 'Should fail for unassigned subject',
        },
      }
    );
    assert.equal(unauthorizedReq.status, 403);

    // 5. Teacher submits valid DOS unlock request while exam window is closed
    const createReq = await apiJson<{
      request: { id: string; status: string; assessmentScope: string };
    }>(`/api/v1/schools/${schoolAId}/marksheets/correction-requests`, {
      method: 'POST',
      token: teacherAToken,
      body: {
        marksheetId: openWindowCorrection.data.marksheet.id,
        examId: examAId,
        classId: classAId,
        subjectId: subjectAId,
        assessmentScope: 'u2',
        reason: 'Need to enter late U2 score after window closed',
      },
    });
    assert.equal(createReq.status, 201);
    assert.equal(createReq.data.request.status, 'pending');
    const reqId = createReq.data.request.id;

    // Duplicate pending request is rejected with 400
    const duplicateReq = await apiJson(
      `/api/v1/schools/${schoolAId}/marksheets/correction-requests`,
      {
        method: 'POST',
        token: teacherAToken,
        body: {
          marksheetId: openWindowCorrection.data.marksheet.id,
          examId: examAId,
          classId: classAId,
          subjectId: subjectAId,
          assessmentScope: 'u2',
          reason: 'Duplicate request should be rejected',
        },
      }
    );
    assert.equal(duplicateReq.status, 400);

    // Teacher cannot self-approve correction request
    const selfApprove = await apiJson(
      `/api/v1/schools/${schoolAId}/correction-requests/${encodeURIComponent(reqId)}/approve`,
      {
        method: 'POST',
        token: teacherAToken,
        body: {},
      }
    );
    assert.equal(selfApprove.status, 403);

    // 6. DOS approves request -> marksheet unlocks to 'draft' even though window is closed
    const dosApprove = await apiJson<{
      request: { id: string; status: string };
      marksheet?: { id: string; status: string; version: number };
    }>(`/api/v1/schools/${schoolAId}/correction-requests/${encodeURIComponent(reqId)}/approve`, {
      method: 'POST',
      token: adminAToken,
      body: { reviewNote: 'Approved for closed-window amendment.' },
    });
    assert.equal(dosApprove.status, 200);
    assert.equal(dosApprove.data.request.status, 'approved');
    assert.equal(dosApprove.data.marksheet?.status, 'draft');

    // 7. Teacher resubmits the unlocked marksheet -> request transitions to 'completed'
    const resubmit = await apiJson<{
      marksheet: {
        status: string;
        version: number;
        entries: Record<string, { u1?: string; u2?: string }>;
      };
    }>(`/api/v1/schools/${schoolAId}/marksheets`, {
      method: 'POST',
      token: teacherAToken,
      body: {
        id: openWindowCorrection.data.marksheet.id,
        examId: examAId,
        classId: classAId,
        subjectId: subjectAId,
        teacherId: teacherAId,
        status: 'submitted',
        submittedAt: new Date().toISOString(),
        submittedBy: teacherAId,
        version: dosApprove.data.marksheet!.version,
        entries: {
          ...partialEntries,
          [classStudents[1].id]: { u1: '2.1', u2: '2.9' },
        },
        lastModified: new Date().toISOString(),
        auditHistory: [],
      },
    });
    assert.equal(resubmit.status, 200);
    assert.equal(resubmit.data.marksheet.status, 'submitted');
    assert.equal(resubmit.data.marksheet.entries[classStudents[1].id].u2, '2.9');

    const afterBoot = await apiJson<{
      db: {
        correctionRequests?: Array<{ id: string; status: string }>;
      };
    }>(`/api/v1/schools/${schoolAId}/bootstrap`, { token: teacherAToken });
    assert.equal(afterBoot.status, 200);
    const completedReq = afterBoot.data.db.correctionRequests?.find((r) => r.id === reqId);
    assert.equal(completedReq?.status, 'completed');

    // 8. While closed, subsequent direct edit is blocked again; declined request keeps sheet locked
    const postResubmitOverwrite = await apiJson(`/api/v1/schools/${schoolAId}/marksheets`, {
      method: 'POST',
      token: teacherAToken,
      body: {
        id: openWindowCorrection.data.marksheet.id,
        examId: examAId,
        classId: classAId,
        subjectId: subjectAId,
        teacherId: teacherAId,
        status: 'submitted',
        version: resubmit.data.marksheet.version,
        entries: partialEntries,
        lastModified: new Date().toISOString(),
        auditHistory: [],
      },
    });
    assert.equal(postResubmitOverwrite.status, 403);

    const req2 = await apiJson<{ request: { id: string } }>(
      `/api/v1/schools/${schoolAId}/marksheets/correction-requests`,
      {
        method: 'POST',
        token: teacherAToken,
        body: {
          marksheetId: openWindowCorrection.data.marksheet.id,
          examId: examAId,
          classId: classAId,
          subjectId: subjectAId,
          assessmentScope: 'eot',
          reason: 'Requesting EoT edit after deadline',
        },
      }
    );
    assert.equal(req2.status, 201);

    const dosReject = await apiJson<{ request: { status: string } }>(
      `/api/v1/schools/${schoolAId}/correction-requests/${encodeURIComponent(req2.data.request.id)}/reject`,
      {
        method: 'POST',
        token: adminAToken,
        body: { reviewNote: 'Deadline closed.' },
      }
    );
    assert.equal(dosReject.status, 200);
    assert.equal(dosReject.data.request.status, 'rejected');

    const stillLocked = await apiJson(`/api/v1/schools/${schoolAId}/marksheets`, {
      method: 'POST',
      token: teacherAToken,
      body: {
        id: openWindowCorrection.data.marksheet.id,
        examId: examAId,
        classId: classAId,
        subjectId: subjectAId,
        teacherId: teacherAId,
        status: 'submitted',
        version: resubmit.data.marksheet.version,
        entries: partialEntries,
        lastModified: new Date().toISOString(),
        auditHistory: [],
      },
    });
    assert.equal(stillLocked.status, 403);

    // Re-open exam window cleanly for subsequent tests
    await apiJson(`/api/v1/schools/${schoolAId}/examinations`, {
      method: 'PUT',
      token: adminAToken,
      body: {
        ...activeExamObj,
        locked: false,
      },
    });
  });

  it('supports end-of-year student promotion, elective reset, academic year advance, and graduating finalists', async () => {
    const destClassId = `${schoolAId}:cls-promo-target`;
    const createDest = await apiJson<{ cls: { id: string } }>(
      `/api/v1/schools/${schoolAId}/classes`,
      {
        method: 'PUT',
        token: adminAToken,
        body: {
          cls: {
            id: destClassId,
            gradeLevel: 'S.4',
            stream: 'North',
            level: 'olevel',
            classTeacherId: '',
            subjectIds: [subjectAId, unassignedSubjectAId],
            subjectTeacherMap: {},
          },
        },
      }
    );
    assert.equal(createDest.status, 200);

    const stu1Id = `${schoolAId}:stu-corr-1`;
    const stu2Id = `${schoolAId}:stu-corr-2`;

    // Promote stu1 to S.4 North for 2027, reset custom electives, and advance school year
    const promoRes = await apiJson<{
      updatedCount: number;
      targetClassName?: string;
      targetAcademicYear?: string;
    }>(`/api/v1/schools/${schoolAId}/students/promote`, {
      method: 'POST',
      token: adminAToken,
      body: {
        studentIds: [stu1Id],
        targetClassId: destClassId,
        targetAcademicYear: '2027',
        resetElectives: true,
        updateSchoolYear: true,
      },
    });
    assert.equal(promoRes.status, 200);
    assert.equal(promoRes.data.updatedCount, 1);
    assert.equal(promoRes.data.targetAcademicYear, '2027');

    // Graduate stu2 (mark inactive)
    const gradRes = await apiJson<{ updatedCount: number; targetStatus?: string }>(
      `/api/v1/schools/${schoolAId}/students/promote`,
      {
        method: 'POST',
        token: adminAToken,
        body: {
          studentIds: [stu2Id],
          targetStatus: 'inactive',
          targetAcademicYear: '2027',
        },
      }
    );
    assert.equal(gradRes.status, 200);
    assert.equal(gradRes.data.updatedCount, 1);
    assert.equal(gradRes.data.targetStatus, 'inactive');

    const bootAfter = await apiJson<{
      db: {
        settings: { academicYear: string };
      };
    }>(`/api/v1/schools/${schoolAId}/bootstrap`, { token: adminAToken });
    assert.equal(bootAfter.status, 200);
    assert.equal(bootAfter.data.db.settings.academicYear, '2027');

    const studentsAfter = await apiJson<{
      students: Array<{
        id: string;
        classId: string;
        academicYear: string;
        status: string;
        offeredSubjectIds?: string[];
      }>;
    }>(`/api/v1/schools/${schoolAId}/students?limit=200`, { token: adminAToken });
    assert.equal(studentsAfter.status, 200);

    const promotedStu1 = studentsAfter.data.students.find((s) => s.id === stu1Id);
    assert.ok(promotedStu1);
    assert.equal(promotedStu1.classId, destClassId);
    assert.equal(promotedStu1.academicYear, '2027');
    assert.equal(promotedStu1.offeredSubjectIds, undefined);

    const graduatedStu2 = studentsAfter.data.students.find((s) => s.id === stu2Id);
    assert.ok(graduatedStu2);
    assert.equal(graduatedStu2.status, 'inactive');
    assert.equal(graduatedStu2.academicYear, '2027');
  });

  it('blocks CSRF cross-origin requests, enforces server-side session revocation on logout & password change, and rejects recovery token replay', async () => {
    // 1. Cross-origin state-changing request must be rejected with 403 + nosniff header present
    const csrfCrossOrigin = await fetch(`${baseUrl}/api/v1/schools/${schoolAId}/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminAToken}`,
        Origin: 'https://attacker.example',
      },
      body: JSON.stringify({ schoolName: 'Hijacked School' }),
    });
    assert.equal(csrfCrossOrigin.status, 403);
    assert.equal(csrfCrossOrigin.headers.get('x-content-type-options'), 'nosniff');

    // Cookie-only mutation without Origin or X-Requested-With is blocked with 403
    const csrfCookieOnly = await fetch(`${baseUrl}/api/v1/schools/${schoolAId}/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `sf_session=${adminAToken}`,
      },
      body: JSON.stringify({ schoolName: 'Cookie Hijack' }),
    });
    assert.equal(csrfCookieOnly.status, 403);

    // 2. Session revocation on logout + password change (using a dedicated temporary staff account)
    const revStaffId = `${schoolAId}:usr-rev-test`;
    const createRevStaff = await apiJson<{ staff: { staffId: string } }>(
      `/api/v1/schools/${schoolAId}/staff`,
      {
        method: 'PUT',
        token: adminAToken,
        body: {
          id: revStaffId,
          name: 'Revocation Test Teacher',
          email: `rev-${stamp}@tha.ac.ug`,
          username: `rev_${stamp}`,
          password: 'InitPass2026!',
          role: 'teacher',
          active: true,
          phone: '+256 772 616161',
          assignedClassIds: [classAId],
          assignedSubjectIds: [subjectAId],
        },
      }
    );
    assert.equal(createRevStaff.status, 200);

    const revLogin1 = await apiJson<{ token: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: {
        schoolCode: schoolACode,
        identifier: createRevStaff.data.staff.staffId,
        password: 'InitPass2026!',
      },
    });
    assert.equal(revLogin1.status, 200);
    const token1 = revLogin1.data.token;

    await new Promise((r) => setTimeout(r, 15));
    const logoutRes = await apiJson('/api/v1/auth/logout', {
      method: 'POST',
      token: token1,
    });
    assert.equal(logoutRes.status, 200);

    // Token1 must be rejected immediately after logout
    const afterLogoutSync = await apiJson('/api/v1/auth/sync', {
      method: 'POST',
      token: token1,
    });
    assert.equal(afterLogoutSync.status, 401);

    // Log in again and change password -> old token invalid, new token valid
    const revLogin2 = await apiJson<{ token: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: {
        schoolCode: schoolACode,
        identifier: createRevStaff.data.staff.staffId,
        password: 'InitPass2026!',
      },
    });
    assert.equal(revLogin2.status, 200);
    const oldToken = revLogin2.data.token;

    await new Promise((r) => setTimeout(r, 15));
    const changePwdRes = await apiJson<{ token: string }>('/api/v1/auth/change-password', {
      method: 'POST',
      token: oldToken,
      body: {
        currentPassword: 'InitPass2026!',
        newPassword: 'UpdatedPass2026!',
      },
    });
    assert.equal(changePwdRes.status, 200);
    const newToken = changePwdRes.data.token;
    assert.ok(newToken);

    const staleTokenCheck = await apiJson('/api/v1/auth/sync', {
      method: 'POST',
      token: oldToken,
    });
    assert.equal(staleTokenCheck.status, 401);

    const freshTokenCheck = await apiJson('/api/v1/auth/sync', {
      method: 'POST',
      token: newToken,
    });
    assert.equal(freshTokenCheck.status, 200);

    // 3. Recovery verification blocks weak 4-digit phone suffix, succeeds on full registered phone, and resetToken is single-use
    const lookupRes = await apiJson<{ recoveryToken: string }>('/api/v1/auth/recover/lookup', {
      method: 'POST',
      body: {
        schoolCode: schoolACode,
        identifier: createRevStaff.data.staff.staffId,
      },
    });
    assert.equal(lookupRes.status, 200);

    const weakSuffixVerify = await apiJson('/api/v1/auth/recover/verify', {
      method: 'POST',
      body: {
        recoveryToken: lookupRes.data.recoveryToken,
        verification: '6161',
      },
    });
    assert.equal(weakSuffixVerify.status, 401);

    const verifyRes = await apiJson<{ resetToken: string }>('/api/v1/auth/recover/verify', {
      method: 'POST',
      body: {
        recoveryToken: lookupRes.data.recoveryToken,
        verification: '+256 772 616161',
      },
    });
    assert.equal(verifyRes.status, 200);

    const firstReset = await apiJson('/api/v1/auth/recover/reset-password', {
      method: 'POST',
      body: {
        resetToken: verifyRes.data.resetToken,
        newPassword: 'RecoveredOnce2026!',
      },
    });
    assert.equal(firstReset.status, 200);

    const replayReset = await apiJson('/api/v1/auth/recover/reset-password', {
      method: 'POST',
      body: {
        resetToken: verifyRes.data.resetToken,
        newPassword: 'HijackedAgain2026!',
      },
    });
    assert.equal(replayReset.status, 401);
  });

  it('rejects cross-tenant foreign IDs and invalid payloads via strict Zod schemas & DB scoping', async () => {
    // Super Admin cannot inspect internal school bootstrap directly (403); use School B Admin to fetch School B IDs
    const [saLogin, adminBLogin] = await Promise.all([
      apiJson<{ token: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: {
          identifier: superAdminEmail,
          password: 'SuperAdminPass2026!',
        },
      }),
      apiJson<{ token: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: {
          schoolCode: schoolBCode,
          identifier: `admin-${stamp}@tnc.ac.ug`,
          password: 'BetaPass2026!',
        },
      }),
    ]);
    assert.equal(saLogin.status, 200);
    assert.equal(adminBLogin.status, 200);

    const saCrossBoot = await apiJson(`/api/v1/schools/${schoolBId}/bootstrap`, {
      token: saLogin.data.token,
    });
    assert.equal(saCrossBoot.status, 403);

    const bootB = await apiJson<{
      db: {
        exams: Array<{ id: string }>;
        classes: Array<{ id: string }>;
        subjects: Array<{ id: string }>;
      };
    }>(`/api/v1/schools/${schoolBId}/bootstrap`, { token: adminBLogin.data.token });
    assert.equal(bootB.status, 200);
    const schoolBClassId = bootB.data.db.classes[0].id;
    const schoolBExamId = bootB.data.db.exams[0].id;
    const schoolBSubjectId = bootB.data.db.subjects[0].id;

    // 1. Admin A tries to save a marksheet referencing School B's class/exam -> 400
    const crossFkMarksheet = await apiJson(`/api/v1/schools/${schoolAId}/marksheets`, {
      method: 'POST',
      token: adminAToken,
      body: {
        id: `${schoolAId}:ms-cross-fk`,
        examId: schoolBExamId,
        classId: schoolBClassId,
        subjectId: schoolBSubjectId,
        teacherId: teacherAId,
        status: 'draft',
        entries: {},
        lastModified: new Date().toISOString(),
        auditHistory: [],
      },
    });
    assert.equal(crossFkMarksheet.status, 400);

    // 2. Admin A tries to register a student with School B's classId -> 400
    const crossFkStudent = await apiJson(`/api/v1/schools/${schoolAId}/students`, {
      method: 'POST',
      token: adminAToken,
      body: {
        students: [
          {
            id: `${schoolAId}:stu-cross-fk`,
            admissionNo: 'FK-01',
            fullName: 'Cross Tenant Student',
            gender: 'F',
            classId: schoolBClassId,
            academicYear: '2026',
            status: 'active',
          },
        ],
      },
    });
    assert.equal(crossFkStudent.status, 400);

    // 3. Invalid negative report count -> 400
    const invalidTrack = await apiJson(`/api/v1/schools/${schoolAId}/reports/track`, {
      method: 'POST',
      token: adminAToken,
      body: { count: -10 },
    });
    assert.equal(invalidTrack.status, 400);

    // 4. Invalid settings schoolName (empty string) -> 400
    const invalidSettings = await apiJson(`/api/v1/schools/${schoolAId}/settings`, {
      method: 'PUT',
      token: adminAToken,
      body: { schoolName: '' },
    });
    assert.equal(invalidSettings.status, 400);
  });

  it('handles 1,000 concurrent multi-school entries simultaneously without data loss or cross-tenant leakage', async () => {
    const saLogin = await apiJson<{ token: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: {
        identifier: superAdminEmail,
        password: 'SuperAdminPass2026!',
      },
    });
    assert.equal(saLogin.status, 200);
    const saToken = saLogin.data.token;

    // Raise quotas for high-volume benchmark across both schools
    const [qA, qB, adminBLogin] = await Promise.all([
      apiJson(`/api/v1/platform/schools/${schoolAId}`, {
        method: 'PATCH',
        token: saToken,
        body: { studentQuota: 2000 },
      }),
      apiJson(`/api/v1/platform/schools/${schoolBId}`, {
        method: 'PATCH',
        token: saToken,
        body: { studentQuota: 2000 },
      }),
      apiJson<{ token: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: {
          schoolCode: schoolBCode,
          identifier: `admin-${stamp}@tnc.ac.ug`,
          password: 'BetaPass2026!',
        },
      }),
    ]);
    assert.equal(qA.status, 200);
    assert.equal(qB.status, 200);
    assert.equal(adminBLogin.status, 200);
    const adminBToken = adminBLogin.data.token;

    const bootB = await apiJson<{ db: { classes: Array<{ id: string }> } }>(
      `/api/v1/schools/${schoolBId}/bootstrap`,
      { token: adminBToken }
    );
    assert.equal(bootB.status, 200);
    const classBId = bootB.data.db.classes[0].id;

    // Dispatch 1,000 student entries concurrently across School A (500) and School B (500) in parallel waves
    const totalPerSchool = 500;
    const waveSize = 100; // 100 concurrent HTTP requests at a time across both schools
    const statuses: number[] = [];

    for (let offset = 0; offset < totalPerSchool; offset += waveSize) {
      const wavePromises: Array<Promise<{ status: number }>> = [];
      for (let i = 0; i < waveSize; i++) {
        const idx = offset + i;
        wavePromises.push(
          apiJson(`/api/v1/schools/${schoolAId}/students`, {
            method: 'POST',
            token: adminAToken,
            body: {
              students: [
                {
                  id: `${schoolAId}:stu-scale-a-${idx}`,
                  admissionNo: `SCALE-A-${idx}`,
                  fullName: `Scale Student A ${idx}`,
                  gender: idx % 2 === 0 ? 'F' : 'M',
                  classId: classAId,
                  academicYear: '2026',
                  status: 'active',
                },
              ],
            },
          })
        );
        wavePromises.push(
          apiJson(`/api/v1/schools/${schoolBId}/students`, {
            method: 'POST',
            token: adminBToken,
            body: {
              students: [
                {
                  id: `${schoolBId}:stu-scale-b-${idx}`,
                  admissionNo: `SCALE-B-${idx}`,
                  fullName: `Scale Student B ${idx}`,
                  gender: idx % 2 === 0 ? 'M' : 'F',
                  classId: classBId,
                  academicYear: '2026',
                  status: 'active',
                },
              ],
            },
          })
        );
      }
      const waveResults = await Promise.all(wavePromises);
      for (const r of waveResults) {
        statuses.push(r.status);
      }
    }

    assert.equal(statuses.length, 1000);
    const failedCount = statuses.filter((s) => s !== 200 && s !== 201).length;
    assert.equal(failedCount, 0);

    // Verify exact tenant counts and zero cross-tenant leakage
    const [listA, listB] = await Promise.all([
      apiJson<{ total: number; students: Array<{ id: string }> }>(
        `/api/v1/schools/${schoolAId}/students?limit=20&search=SCALE-`,
        { token: adminAToken }
      ),
      apiJson<{ total: number; students: Array<{ id: string }> }>(
        `/api/v1/schools/${schoolBId}/students?limit=20&search=SCALE-`,
        { token: adminBToken }
      ),
    ]);
    assert.equal(listA.status, 200);
    assert.equal(listB.status, 200);
    assert.equal(listA.data.total, 500);
    assert.equal(listB.data.total, 500);
    assert.equal(
      listA.data.students.some((s) => s.id.startsWith(`${schoolBId}:`)),
      false
    );
    assert.equal(
      listB.data.students.some((s) => s.id.startsWith(`${schoolAId}:`)),
      false
    );
  });

  it('allows Super Admin to draft & issue school invoices with contact details while hiding drafts from schools', async () => {
    const saLogin = await apiJson<{ token: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: {
        identifier: superAdminEmail,
        password: 'SuperAdminPass2026!',
      },
    });
    assert.equal(saLogin.status, 200);
    const saToken = saLogin.data.token;

    // 1. School Admin cannot access or update platform Super Admin contact or draft invoices
    const deniedContact = await apiJson('/api/v1/platform/contact', {
      method: 'PUT',
      token: adminAToken,
      body: {
        name: 'Rogue Admin',
        email: 'rogue@school.ac.ug',
        phone: '+256700000000',
      },
    });
    assert.equal(deniedContact.status, 403);

    const deniedDraft = await apiJson('/api/v1/platform/invoices', {
      method: 'POST',
      token: adminAToken,
      body: {
        schoolId: schoolAId,
        title: 'Unauthorized Draft',
        termName: 'Term 2',
        academicYear: '2026',
        lineItems: [{ description: 'Test fee', quantity: 1, unitPriceUgx: 10000 }],
        action: 'draft',
      },
    });
    assert.equal(deniedDraft.status, 403);

    // 2. Super Admin updates full profile & platform contact details
    const contactRes = await apiJson<{
      contact: {
        name: string;
        title?: string;
        organization?: string;
        email: string;
        phone: string;
        alternatePhone?: string;
        whatsapp?: string;
        address?: string;
        website?: string;
        officeHours?: string;
        paymentInstructions?: string;
        configured?: boolean;
      };
      updatedProfile?: { name: string; phone?: string };
    }>('/api/v1/platform/contact', {
      method: 'PUT',
      token: saToken,
      body: {
        name: 'Asuman Kisseka',
        title: 'Founder & Platform Super Admin',
        organization: 'SchuleFlow Systems Uganda',
        email: 'billing@schuleflow.ac.ug',
        phone: '+256 772 998877',
        alternatePhone: '+256 701 112233',
        whatsapp: '+256 772 998877',
        address: 'Kampala, Uganda',
        website: 'https://schuleflow.ac.ug',
        officeHours: 'Mon-Fri 8:00 AM - 6:00 PM EAT',
        paymentInstructions: 'MTN MoMo Merchant Code: 123456 · Reference school code.',
        syncToAccount: true,
      },
    });
    assert.equal(contactRes.status, 200);
    assert.equal(contactRes.data.contact.name, 'Asuman Kisseka');
    assert.equal(contactRes.data.contact.title, 'Founder & Platform Super Admin');
    assert.equal(contactRes.data.contact.organization, 'SchuleFlow Systems Uganda');
    assert.equal(contactRes.data.contact.phone, '+256 772 998877');
    assert.equal(contactRes.data.contact.alternatePhone, '+256 701 112233');
    assert.equal(contactRes.data.contact.address, 'Kampala, Uganda');
    assert.equal(contactRes.data.contact.configured, true);
    assert.equal(contactRes.data.updatedProfile?.name, 'Asuman Kisseka');
    assert.equal(contactRes.data.updatedProfile?.phone, '+256 772 998877');

    // 3. Super Admin creates a draft invoice for School A
    const createDraftRes = await apiJson<{
      invoice: {
        id: string;
        status: string;
        totalAmountUgx: number;
        invoiceNumber?: string;
      };
    }>('/api/v1/platform/invoices', {
      method: 'POST',
      token: saToken,
      body: {
        schoolId: schoolAId,
        title: 'Term 2 Platform Subscription',
        termName: 'Term 2',
        academicYear: '2026',
        dueDate: '2026-07-15',
        notes: 'Draft review before issuing to school',
        lineItems: [
          { description: 'Student License Fee', quantity: 100, unitPriceUgx: 3000 },
          { description: 'SMS Gateway Add-on', quantity: 1, unitPriceUgx: 50000 },
        ],
        action: 'draft',
      },
    });
    assert.equal(createDraftRes.status, 201);
    assert.equal(createDraftRes.data.invoice.status, 'draft');
    assert.equal(createDraftRes.data.invoice.totalAmountUgx, 350000);
    const draftId = createDraftRes.data.invoice.id;

    // 4. Super Admin edits the draft invoice line items before issuing
    const updateDraftRes = await apiJson<{
      invoice: { id: string; status: string; totalAmountUgx: number; title?: string };
    }>(`/api/v1/platform/invoices/${draftId}`, {
      method: 'PATCH',
      token: saToken,
      body: {
        title: 'Term 2 Platform Subscription (Final)',
        termName: 'Term 2',
        academicYear: '2026',
        dueDate: '2026-07-20',
        notes: 'Payable within 14 days.',
        lineItems: [
          { description: 'Student License Fee', quantity: 120, unitPriceUgx: 3000 },
          { description: 'SMS Gateway Add-on', quantity: 1, unitPriceUgx: 40000 },
        ],
        action: 'draft',
      },
    });
    assert.equal(updateDraftRes.status, 200);
    assert.equal(updateDraftRes.data.invoice.status, 'draft');
    assert.equal(updateDraftRes.data.invoice.totalAmountUgx, 400000);

    // 5. Draft invoice is strictly hidden from School Admin in both bootstrap and subscription endpoints
    const [bootBefore, subBefore] = await Promise.all([
      apiJson<{ db: { invoices?: Array<{ id: string; status: string }> } }>(
        `/api/v1/schools/${schoolAId}/bootstrap`,
        { token: adminAToken }
      ),
      apiJson<{ invoices: Array<{ id: string; status: string }> }>(
        `/api/v1/schools/${schoolAId}/subscription`,
        { token: adminAToken }
      ),
    ]);
    assert.equal(bootBefore.status, 200);
    assert.equal(subBefore.status, 200);
    assert.equal(
      (bootBefore.data.db.invoices ?? []).some(
        (inv) => inv.id === draftId || inv.status === 'draft'
      ),
      false
    );
    assert.equal(
      subBefore.data.invoices.some((inv) => inv.id === draftId || inv.status === 'draft'),
      false
    );

    // 6. Super Admin issues the invoice to School A
    const issueRes = await apiJson<{
      invoice: {
        id: string;
        status: string;
        totalAmountUgx: number;
        superAdminContact?: { phone: string; email: string };
      };
    }>(`/api/v1/platform/invoices/${draftId}/issue`, {
      method: 'POST',
      token: saToken,
    });
    assert.equal(issueRes.status, 200);
    assert.equal(issueRes.data.invoice.status, 'pending');
    assert.equal(issueRes.data.invoice.totalAmountUgx, 400000);
    assert.equal(issueRes.data.invoice.superAdminContact?.phone, '+256 772 998877');

    // 7. Super Admin edits contact phone/address AFTER issuing; School Admin immediately sees updated contact on issued invoice
    const editContactAfterIssue = await apiJson<{
      contact: { phone: string; address?: string };
    }>('/api/v1/platform/contact', {
      method: 'PUT',
      token: saToken,
      body: {
        name: 'Asuman Kisseka',
        title: 'Founder & Platform Super Admin',
        organization: 'SchuleFlow Systems Uganda',
        email: 'billing@schuleflow.ac.ug',
        phone: '+256 788 554433',
        alternatePhone: '+256 701 112233',
        whatsapp: '+256 788 554433',
        address: 'Ntinda, Kampala',
        website: 'https://schuleflow.ac.ug',
        officeHours: 'Mon-Fri 8:00 AM - 6:00 PM EAT',
        paymentInstructions: 'MTN MoMo Merchant Code: 123456 · Reference school code.',
        syncToAccount: true,
      },
    });
    assert.equal(editContactAfterIssue.status, 200);
    assert.equal(editContactAfterIssue.data.contact.phone, '+256 788 554433');

    // 8. School Admin immediately sees the issued invoice and updated Super Admin contact in bootstrap & subscription
    const [bootAfter, subAfter] = await Promise.all([
      apiJson<{
        db: {
          invoices?: Array<{
            id: string;
            status: string;
            totalAmountUgx: number;
            title?: string;
            superAdminContact?: { name: string; phone: string; email: string; address?: string };
          }>;
          superAdminContact?: { name: string; phone: string; email: string; address?: string };
        };
      }>(`/api/v1/schools/${schoolAId}/bootstrap`, { token: adminAToken }),
      apiJson<{
        invoices: Array<{
          id: string;
          status: string;
          totalAmountUgx: number;
          superAdminContact?: { name: string; phone: string; email: string; address?: string };
        }>;
        superAdminContact?: { name: string; phone: string; email: string; address?: string };
      }>(`/api/v1/schools/${schoolAId}/subscription`, { token: adminAToken }),
    ]);
    assert.equal(bootAfter.status, 200);
    assert.equal(subAfter.status, 200);

    const bootIssued = (bootAfter.data.db.invoices ?? []).find((inv) => inv.id === draftId);
    assert.ok(bootIssued);
    assert.equal(bootIssued.status, 'pending');
    assert.equal(bootIssued.totalAmountUgx, 400000);
    assert.equal(bootIssued.title, 'Term 2 Platform Subscription (Final)');
    assert.equal(bootIssued.superAdminContact?.phone, '+256 788 554433');
    assert.equal(bootIssued.superAdminContact?.address, 'Ntinda, Kampala');
    assert.equal(bootAfter.data.db.superAdminContact?.email, 'billing@schuleflow.ac.ug');
    assert.equal(bootAfter.data.db.superAdminContact?.phone, '+256 788 554433');

    const subIssued = subAfter.data.invoices.find((inv) => inv.id === draftId);
    assert.ok(subIssued);
    assert.equal(subIssued.status, 'pending');
    assert.equal(subIssued.totalAmountUgx, 400000);
    assert.equal(subAfter.data.superAdminContact?.phone, '+256 788 554433');

    // 9. Editing or deleting an already-issued invoice is rejected with 409 Conflict
    const editIssuedRes = await apiJson(`/api/v1/platform/invoices/${draftId}`, {
      method: 'PATCH',
      token: saToken,
      body: {
        title: 'Tampered',
        termName: 'Term 2',
        academicYear: '2026',
        lineItems: [{ description: 'Item', quantity: 1, unitPriceUgx: 100 }],
      },
    });
    assert.equal(editIssuedRes.status, 409);

    const deleteIssuedRes = await apiJson(`/api/v1/platform/invoices/${draftId}`, {
      method: 'DELETE',
      token: saToken,
    });
    assert.equal(deleteIssuedRes.status, 409);
  });

  it('signs HMAC report verification tokens and authenticates genuine report cards publicly without auth', async () => {
    const stuRes = await apiJson<{
      students: Array<{ id: string; classId: string; status: string; fullName: string }>;
    }>(
      `/api/v1/schools/${schoolAId}/students?classId=${encodeURIComponent(classAId)}&status=active&limit=50`,
      {
        token: adminAToken,
      }
    );
    assert.equal(stuRes.status, 200);
    const targetStudent = stuRes.data.students.find(
      (s) => s.classId === classAId && s.status === 'active'
    );
    assert.ok(targetStudent);

    const signRes = await apiJson<{ tokens: Record<string, string> }>(
      `/api/v1/schools/${schoolAId}/reports/sign-tokens`,
      {
        method: 'POST',
        token: adminAToken,
        body: {
          examId: examAId,
          classId: classAId,
          studentIds: [targetStudent.id],
        },
      }
    );
    assert.equal(signRes.status, 200);
    const token = signRes.data.tokens[targetStudent.id];
    assert.ok(token && token.startsWith('sf_rpt.'));

    // Public verification endpoint succeeds without Bearer token
    const verifyRes = await apiJson<{
      valid: boolean;
      studentName: string;
      schoolName: string;
      schoolCode: string;
    }>(`/api/v1/public/verify-report?token=${encodeURIComponent(token)}`);
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.data.valid, true);
    assert.equal(verifyRes.data.studentName, targetStudent.fullName);
    assert.equal(verifyRes.data.schoolCode, schoolACode);

    // Tampered token is rejected cleanly with 400
    const tamperedRes = await apiJson(
      `/api/v1/public/verify-report?token=${encodeURIComponent(`${token}tampered`)}`
    );
    assert.equal(tamperedRes.status, 400);
  });

  it('enforces strict tenant isolation so School A never accesses or receives School B student records', async () => {
    const [loginARes, loginBRes] = await Promise.all([
      apiJson<{ token: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: {
          identifier: adminAEmail,
          password: 'AlphaPass2026!',
        },
      }),
      apiJson<{ token: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: {
          identifier: `admin-${stamp}@tnc.ac.ug`,
          password: 'BetaPass2026!',
        },
      }),
    ]);
    assert.equal(loginARes.status, 200);
    assert.equal(loginBRes.status, 200);
    const adminAToken = loginARes.data.token;
    const adminBToken = loginBRes.data.token;

    // Ensure School B has at least one student row in DB
    const [bootB, stuListB] = await Promise.all([
      apiJson<{ db: { classes: Array<{ id: string }> } }>(
        `/api/v1/schools/${schoolBId}/bootstrap`,
        { token: adminBToken }
      ),
      apiJson<{ students: Array<{ id: string }> }>(
        `/api/v1/schools/${schoolBId}/students?limit=10`,
        { token: adminBToken }
      ),
    ]);
    assert.equal(bootB.status, 200);
    assert.equal(stuListB.status, 200);
    if (stuListB.data.students.length === 0) {
      const seedB = await apiJson(`/api/v1/schools/${schoolBId}/students`, {
        method: 'POST',
        token: adminBToken,
        body: {
          students: [
            {
              id: `${schoolBId}:rls-probe-b`,
              admissionNo: `RLS-B-${stamp}`,
              fullName: 'School B Isolation Probe',
              classId: bootB.data.db.classes[0].id,
              gender: 'F',
              status: 'active',
            },
          ],
        },
      });
      assert.equal(seedB.status, 201);
    }

    // 1. School A student endpoint returns only School A rows and never leaks School B rows
    const listARes = await apiJson<{ students: Array<{ id: string; schoolId?: string }> }>(
      `/api/v1/schools/${schoolAId}/students?limit=100`,
      { token: adminAToken }
    );
    assert.equal(listARes.status, 200);
    assert.ok(listARes.data.students.length > 0);
    assert.equal(
      listARes.data.students.some(
        (r) => r.id.startsWith(`${schoolBId}:`) || r.schoolId === schoolBId
      ),
      false
    );

    // 2. Cross-tenant API access to School B using School A's token is rejected with 403
    const crossTenantRes = await apiJson(`/api/v1/schools/${schoolBId}/students?limit=10`, {
      token: adminAToken,
    });
    assert.equal(crossTenantRes.status, 403);

    // 3. Unauthenticated request without session context is rejected with 401
    const unauthRes = await apiJson(`/api/v1/schools/${schoolAId}/students?limit=10`);
    assert.equal(unauthRes.status, 401);
  });

  it('transparently rehashes legacy scrypt$salt$hash credentials to scrypt$v2$... on successful login', async () => {
    const legacyEmail = `legacy-rehash-${stamp}@schoola.ug`;
    const legacyPwd = 'LegacyPass2026!';
    const salt = randomBytes(16).toString('hex');
    const derived = await new Promise<Buffer>((resolve, reject) => {
      nodeScrypt(legacyPwd, salt, 64, (err, key) => {
        if (err) reject(err);
        else resolve(key);
      });
    });
    const legacyHash = `scrypt$${salt}$${derived.toString('hex')}`;
    assert.equal(needsPasswordRehash(legacyHash), true);

    const legacyStaffId = `${schoolAId}:legacy-rehash-${stamp}`;
    await withTenantScope(schoolAId, async (tx) => {
      await tx.insert(staffTeachers).values({
        id: legacyStaffId,
        schoolId: schoolAId,
        staffId: '887',
        name: 'Legacy Rehash Teacher',
        email: legacyEmail,
        username: `legacy_rehash_${stamp}`,
        passwordHash: legacyHash,
        role: 'teacher',
        active: true,
        mustChangePassword: false,
        assignedClassIds: [],
        assignedSubjectIds: [],
      });
    });

    const loginRes = await apiJson<{ token: string; user: { email: string } }>(
      '/api/v1/auth/login',
      {
        method: 'POST',
        body: {
          schoolCode: schoolACode,
          identifier: legacyEmail,
          password: legacyPwd,
        },
      }
    );
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.data.user.email, legacyEmail);

    const [upgradedStaff] = await withTenantScope(schoolAId, async (tx) =>
      tx
        .select({ passwordHash: staffTeachers.passwordHash })
        .from(staffTeachers)
        .where(and(eq(staffTeachers.schoolId, schoolAId), eq(staffTeachers.id, legacyStaffId)))
        .limit(1)
    );
    assert.ok(upgradedStaff?.passwordHash);
    assert.ok(upgradedStaff.passwordHash.startsWith('scrypt$v2$32768$8$1$'));
    assert.equal(needsPasswordRehash(upgradedStaff.passwordHash), false);

    // Subsequent login works against upgraded v2 hash
    const secondLogin = await apiJson('/api/v1/auth/login', {
      method: 'POST',
      body: {
        schoolCode: schoolACode,
        identifier: legacyEmail,
        password: legacyPwd,
      },
    });
    assert.equal(secondLogin.status, 200);
  });
});
