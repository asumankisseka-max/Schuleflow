import { eq, ne, sql } from 'drizzle-orm';
import {
  DEFAULT_ALEVEL_GRADING_SCALE,
  DEFAULT_ALEVEL_POLICY,
  DEFAULT_CBC_CONFIG,
  DEFAULT_OLEVEL_GRADING_SCALE,
  DEFAULT_REPORT_CARD_LAYOUT,
  INITIAL_SCHOOL_DATABASE,
} from '../data/sampleData.ts';
import { createHmac, randomBytes } from 'node:crypto';
import { AppError, ConflictError, ValidationAppError } from '../lib/errors.ts';
import {
  assertProductionSecrets,
  hashPassword,
  isManagedCloudRunRuntime,
  isProductionRuntime,
  setRuntimeSessionSecret,
} from '../lib/passwordAuth.ts';
import type {
  BillingStatus,
  CurriculumScope,
  SchoolStatus,
  SchoolTenant,
  SubscriptionPlan,
} from '../types.ts';
import {
  extractSchoolInitials,
  formatStaffId,
  formatStudentId,
  generateNextSchoolCode,
  generateNextStaffId,
} from '../utils/idGenerator.ts';
import { normalizeUserRole } from '../utils/rbac.ts';
import { normalizeStoredPhone } from '../utils/validation.ts';
import { db, ensureReachableDbConnection, withPlatformScope } from './index.ts';
import {
  auditLogs,
  classesStreams,
  examinations,
  gradingConfigs,
  idCardDesigns,
  loginActivity,
  marksheetCorrectionRequests,
  marksheets,
  parentAccounts,
  parentStudentLinks,
  platformRuntimeConfig,
  reportCardVersions,
  schoolModules,
  schools,
  staffTeachers,
  studentQrTokens,
  studentRemarks,
  students,
  subjectCombinations,
  subjects,
  subscriptionInvoices,
  users,
} from './schema.ts';

let seedPromise: Promise<void> | null = null;

export interface OnboardSchoolInput {
  name: string;
  subdomain: string;
  ministryRegNo?: string;
  subCounty?: string;
  motto: string;
  district: string;
  region: string;
  address: string;
  phone: string;
  email: string;
  principalName: string;
  dosName: string;
  adminName: string;
  adminEmail: string;
  adminPhone?: string;
  adminUsername?: string;
  adminPassword?: string;
  plan: SubscriptionPlan;
  curriculumScope: CurriculumScope;
  status: SchoolStatus;
  subscriptionStatus?: SchoolStatus;
  licenseExpiresAt?: string;
  academicYear: string;
  termName: string;
  enabledModules?: string[];
}

const PLAN_QUOTAS: Record<SubscriptionPlan, { quota: number; unitFeeUgx: number }> = {
  trial: { quota: 80, unitFeeUgx: 0 },
  starter: { quota: 200, unitFeeUgx: 0 },
  standard: { quota: 500, unitFeeUgx: 0 },
  enterprise: { quota: 1500, unitFeeUgx: 0 },
};

function sanitizeSubdomain(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

let persistentSecretPromise: Promise<void> | null = null;

/**
 * Ensures a cryptographically strong HMAC session signing secret is available
 * across all container instances without requiring manual SESSION_SECRET env setup
 * in Cloud Run deployments. Explicit SESSION_SECRET env var always takes precedence.
 */
export async function ensurePersistentSessionSecret(): Promise<void> {
  if (persistentSecretPromise) {
    return persistentSecretPromise;
  }

  persistentSecretPromise = (async () => {
    const configured = process.env.SESSION_SECRET?.trim() ?? '';
    const shortConfiguredOnCloudRun =
      isProductionRuntime() &&
      isManagedCloudRunRuntime() &&
      configured.length > 0 &&
      configured.length < 32;

    if (isProductionRuntime()) {
      if (configured.length >= 32) {
        assertProductionSecrets();
        return;
      }
      if (!isManagedCloudRunRuntime()) {
        assertProductionSecrets();
        return;
      }
      if (shortConfiguredOnCloudRun) {
        console.warn(
          'Warning: SESSION_SECRET is shorter than 32 characters on Cloud Run; deriving hardened 256-bit runtime key with persistent DB secret.'
        );
      }
    } else if (configured.length >= 16) {
      return;
    }

    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        await ensureReachableDbConnection();
        const candidateSecret = randomBytes(48).toString('hex');
        await db
          .insert(platformRuntimeConfig)
          .values({
            key: 'session_secret',
            value: candidateSecret,
          })
          .onConflictDoNothing({ target: platformRuntimeConfig.key });

        const rows = await db
          .select({ value: platformRuntimeConfig.value })
          .from(platformRuntimeConfig)
          .where(eq(platformRuntimeConfig.key, 'session_secret'))
          .limit(1);

        const stored = rows[0]?.value?.trim();
        if (stored && stored.length >= 32) {
          const finalSecret = shortConfiguredOnCloudRun
            ? createHmac('sha256', stored)
                .update(`schuleflow:cloudrun-bind:v1:${configured}`)
                .digest('hex')
            : stored;
          setRuntimeSessionSecret(finalSecret, {
            hardenedFromShortEnv: shortConfiguredOnCloudRun,
          });
          return;
        }
      } catch (err) {
        if (attempt === 3) {
          if (isProductionRuntime()) {
            throw err;
          }
          console.warn(
            'Could not load/persist dev platform_runtime_config session_secret; using fallback secret.',
            err
          );
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
    }
  })().catch((err) => {
    persistentSecretPromise = null;
    throw err;
  });

  return persistentSecretPromise;
}

async function ensureSuperAdminSeeded(): Promise<void> {
  const envEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const targetEmail = envEmail || 'superadmin@schuleflow.ac.ug';
  const targetUsername =
    targetEmail === 'superadmin@schuleflow.ac.ug'
      ? 'superadmin'
      : targetEmail.split('@')[0] || 'superadmin';
  const envPassword = process.env.SUPER_ADMIN_PASSWORD?.trim() || '';
  const isProd = isProductionRuntime();

  if (isProd && envPassword && envPassword.length < 12) {
    throw new Error(
      'SUPER_ADMIN_PASSWORD must be at least 12 characters long when configured in production.'
    );
  }

  const resolvedDevOrEnvPassword = envPassword || (isProd ? '' : '#asu20man');
  const passwordHash = resolvedDevOrEnvPassword
    ? await hashPassword(resolvedDevOrEnvPassword)
    : null;
  const envUid = `env:super_admin:${targetEmail}`;

  await withPlatformScope('system_seed', async (tx) => {
    // 1. Remove any stale school staff rows claiming the reserved platform Super Admin email
    const collidingStaff = await tx
      .select({ id: staffTeachers.id })
      .from(staffTeachers)
      .where(sql`lower(trim(${staffTeachers.email})) = ${targetEmail}`);

    if (collidingStaff.length > 0) {
      for (const st of collidingStaff) {
        await tx.delete(users).where(eq(users.uid, `local:${st.id}`));
        await tx.delete(staffTeachers).where(eq(staffTeachers.id, st.id));
      }
    }

    // 2. Rename any school-scoped username='superadmin' so it resolves solely to Platform Super Admin
    await tx.execute(sql`
      UPDATE staff_teachers
      SET username = username || '_' || substr(md5(id), 1, 4)
      WHERE lower(trim(username)) = ${targetUsername}
    `);
    await tx.execute(sql`
      UPDATE users
      SET username = username || '_' || id::text
      WHERE global_role <> 'super_admin'
        AND lower(trim(COALESCE(username, ''))) = ${targetUsername}
    `);

    // 3. Gather all existing candidate rows for the canonical Super Admin and deduplicate cleanly
    const candidateRows = await tx
      .select()
      .from(users)
      .where(
        sql`lower(trim(${users.email})) = ${targetEmail}
            OR ${users.uid} LIKE 'env:super_admin:%'
            OR (${users.globalRole} = 'super_admin' AND lower(trim(COALESCE(${users.username}, ''))) = ${targetUsername})`
      );

    if (candidateRows.length > 0) {
      const canonical =
        candidateRows.find((r) => r.uid === envUid) ??
        candidateRows.find((r) => r.globalRole === 'super_admin') ??
        candidateRows[0];

      for (const extra of candidateRows) {
        if (extra.id !== canonical.id) {
          await tx.delete(users).where(eq(users.id, extra.id));
        }
      }

      const preservedName =
        canonical.name && canonical.name.trim().length >= 2
          ? canonical.name.trim()
          : 'Platform Super Admin';

      const nextHash =
        isProd && !envPassword && canonical.passwordHash ? canonical.passwordHash : passwordHash;

      if (!nextHash) {
        throw new Error(
          'SUPER_ADMIN_PASSWORD (>= 12 chars) is required in production because the Super Admin account has no password hash.'
        );
      }

      await tx
        .update(users)
        .set({
          uid: envUid,
          staffId: null,
          email: targetEmail,
          username: targetUsername,
          passwordHash: nextHash,
          name: preservedName,
          phone: canonical.phone ?? null,
          globalRole: 'super_admin',
          schoolId: null,
          schoolRole: 'school_admin',
          active: true,
          mustChangePassword: false,
        })
        .where(eq(users.id, canonical.id));
      return;
    }

    if (!passwordHash) {
      throw new Error(
        'SUPER_ADMIN_PASSWORD (>= 12 chars) must be set to initialize a new Super Admin in production.'
      );
    }

    await tx
      .insert(users)
      .values({
        uid: envUid,
        staffId: null,
        email: targetEmail,
        username: targetUsername,
        passwordHash,
        name: 'Platform Super Admin',
        globalRole: 'super_admin',
        schoolId: null,
        schoolRole: 'school_admin',
        active: true,
        mustChangePassword: false,
        lastLogin: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          staffId: null,
          email: targetEmail,
          username: targetUsername,
          passwordHash,
          name: 'Platform Super Admin',
          globalRole: 'super_admin',
          schoolId: null,
          schoolRole: 'school_admin',
          active: true,
          mustChangePassword: false,
        },
      });
  });
}

export { ensureSuperAdminSeeded };

async function ensureSeededStaffCredentials(): Promise<void> {
  await withPlatformScope('system_seed', async (tx) => {
    const [allSchools, allStaff] = await Promise.all([
      tx.select({ id: schools.id, name: schools.name }).from(schools),
      tx.select().from(staffTeachers),
    ]);
    if (allStaff.length === 0) return;

    const schoolNameMap = new Map(allSchools.map((s) => [s.id, s.name]));
    const usedStaffIdsBySchool = new Map<string, string[]>();
    for (const st of allStaff) {
      if (!st.staffId) continue;
      const list = usedStaffIdsBySchool.get(st.schoolId) ?? [];
      list.push(st.staffId);
      usedStaffIdsBySchool.set(st.schoolId, list);
    }

    const defaultHash = await hashPassword('password123');
    for (const st of allStaff) {
      const cleanEmail = st.email.trim().toLowerCase();
      if (cleanEmail === 'superadmin@schuleflow.ac.ug') continue;
      const cleanUser = st.username.trim().toLowerCase() || cleanEmail.split('@')[0];
      const normRole = normalizeUserRole(st.role);
      const normPhone = normalizeStoredPhone(st.phone);
      const needsHash = !st.passwordHash;
      const needsPhoneNorm = st.phone !== normPhone;

      let assignedStaffId = st.staffId?.trim() || null;
      if (!assignedStaffId) {
        const schoolName = schoolNameMap.get(st.schoolId) ?? 'School';
        const used = usedStaffIdsBySchool.get(st.schoolId) ?? [];
        assignedStaffId = generateNextStaffId(schoolName, used);
        used.push(assignedStaffId);
        usedStaffIdsBySchool.set(st.schoolId, used);
      }

      if (needsHash || needsPhoneNorm || st.staffId !== assignedStaffId) {
        await tx
          .update(staffTeachers)
          .set({
            ...(needsHash ? { passwordHash: defaultHash, role: normRole } : {}),
            phone: normPhone,
            staffId: assignedStaffId,
          })
          .where(eq(staffTeachers.id, st.id));
      }

      const existingUsers = await tx
        .select({
          id: users.id,
          phone: users.phone,
          staffId: users.staffId,
          passwordHash: users.passwordHash,
        })
        .from(users)
        .where(eq(users.uid, `local:${st.id}`))
        .limit(1);

      if (existingUsers.length === 0) {
        await tx
          .insert(users)
          .values({
            uid: `local:${st.id}`,
            staffId: assignedStaffId,
            email: cleanEmail,
            username: cleanUser,
            phone: normPhone,
            passwordHash: st.passwordHash ?? defaultHash,
            name: st.name,
            globalRole: 'school_user',
            schoolId: st.schoolId,
            schoolRole: normRole,
            active: st.active,
          })
          .onConflictDoNothing();
      } else if (
        (!existingUsers[0].phone && normPhone) ||
        existingUsers[0].staffId !== assignedStaffId ||
        !existingUsers[0].passwordHash
      ) {
        await tx
          .update(users)
          .set({
            ...(!existingUsers[0].phone && normPhone ? { phone: normPhone } : {}),
            ...(assignedStaffId ? { staffId: assignedStaffId } : {}),
            ...(!existingUsers[0].passwordHash
              ? { passwordHash: st.passwordHash ?? defaultHash }
              : {}),
          })
          .where(eq(users.id, existingUsers[0].id));
      }
    }
  });
}

export async function ensureInitialTenantsSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      try {
        await ensureReachableDbConnection();
        await ensurePersistentSessionSecret();

        const existing = await db.select({ id: schools.id }).from(schools).limit(1);
        if (existing.length === 0) {
          await seedJanguInternational();
        }

        await ensureSuperAdminSeeded();
        await ensureSeededStaffCredentials();
      } catch (error) {
        seedPromise = null;
        console.error('Failed to seed initial multi-tenant database:', error);
        const pgCode =
          typeof error === 'object' && error !== null && 'code' in error
            ? String((error as { code?: unknown }).code ?? '')
            : '';
        if (pgCode === '42P01') {
          throw new Error(
            'Database schema is not initialized (missing tables). Run Drizzle schema push first.',
            { cause: error }
          );
        }
        throw new Error('Failed to initialize multi-school tenant records.', { cause: error });
      }
    })();
  }
  return seedPromise;
}

export async function resetCloudDatabaseToPreviewBaseline(): Promise<{
  schoolId: string;
  schoolCode: string;
  schoolName: string;
}> {
  await ensureReachableDbConnection();
  await ensurePersistentSessionSecret();

  await withPlatformScope('system_seed', async (tx) => {
    const existingSchools = await tx.select({ id: schools.id }).from(schools);
    for (const s of existingSchools) {
      await tx.execute(
        sql`SELECT set_config('app.current_school_id', ${s.id}, true), set_config('app.rls_bypass', 'platform_bypass', true)`
      );
      await tx.delete(reportCardVersions).where(eq(reportCardVersions.schoolId, s.id));
      await tx.delete(parentStudentLinks).where(eq(parentStudentLinks.schoolId, s.id));
      await tx.delete(parentAccounts).where(eq(parentAccounts.schoolId, s.id));
      await tx.delete(studentQrTokens).where(eq(studentQrTokens.schoolId, s.id));
      await tx.delete(idCardDesigns).where(eq(idCardDesigns.schoolId, s.id));
      await tx
        .delete(marksheetCorrectionRequests)
        .where(eq(marksheetCorrectionRequests.schoolId, s.id));
      await tx.delete(studentRemarks).where(eq(studentRemarks.schoolId, s.id));
      await tx.delete(marksheets).where(eq(marksheets.schoolId, s.id));
      await tx.delete(examinations).where(eq(examinations.schoolId, s.id));
      await tx.delete(students).where(eq(students.schoolId, s.id));
      await tx.delete(classesStreams).where(eq(classesStreams.schoolId, s.id));
      await tx.delete(subjectCombinations).where(eq(subjectCombinations.schoolId, s.id));
      await tx.delete(subjects).where(eq(subjects.schoolId, s.id));
      await tx.delete(staffTeachers).where(eq(staffTeachers.schoolId, s.id));
      await tx.delete(gradingConfigs).where(eq(gradingConfigs.schoolId, s.id));
      await tx.delete(subscriptionInvoices).where(eq(subscriptionInvoices.schoolId, s.id));
      await tx.delete(loginActivity).where(eq(loginActivity.schoolId, s.id));
    }
    await tx.execute(
      sql`SELECT set_config('app.current_school_id', '', true), set_config('app.rls_bypass', 'platform_bypass', true)`
    );
    await tx.delete(auditLogs);
    await tx.delete(users).where(ne(users.globalRole, 'super_admin'));
    await tx.delete(schools);
  });

  await seedJanguInternational();
  await ensureSuperAdminSeeded();
  await ensureSeededStaffCredentials();
  seedPromise = Promise.resolve();

  return {
    schoolId: 'sch-jangu-international',
    schoolCode: 'JIS-101',
    schoolName: INITIAL_SCHOOL_DATABASE.settings.schoolName,
  };
}

async function seedJanguInternational() {
  const schoolId = 'sch-jangu-international';
  const base = INITIAL_SCHOOL_DATABASE;
  const initials = extractSchoolInitials(base.settings.schoolName);

  await withPlatformScope('system_seed', async (tx) => {
    await tx.execute(
      sql`SELECT set_config('app.current_school_id', ${schoolId}, true), set_config('app.rls_bypass', 'platform_bypass', true)`
    );
    await tx.insert(schools).values({
      id: schoolId,
      schoolCode: `${initials}-101`,
      name: base.settings.schoolName,
      subdomain: 'janguinternational',
      motto: base.settings.reportLayout.schoolMotto,
      logoUrl: null,
      primaryColor: '#1e3a8a',
      secondaryColor: '#b45309',
      address: base.settings.schoolAddress,
      phone: base.settings.schoolPhone,
      email: base.settings.schoolEmail,
      district: 'Kampala',
      region: 'Central',
      status: 'active',
      plan: 'standard',
      studentQuota: 250,
      termFeePerStudentUgx: 4500,
      billingStatus: 'paid',
      nextBillingDate: '2027-02-01',
      academicYear: base.settings.academicYear,
      termName: base.settings.termName,
      principalName: base.settings.principalName,
      dosName: base.settings.dosName,
      reportsGeneratedCount: base.reportsGeneratedCount,
    });

    await tx.insert(gradingConfigs).values({
      id: `gc-${schoolId}`,
      schoolId,
      cbcConfig: base.settings.cbcConfig,
      alevelPolicy: base.settings.alevelPolicy,
      olevelGradingScale: base.settings.olevelGradingScale,
      alevelGradingScale: base.settings.alevelGradingScale,
      reportLayout: base.settings.reportLayout,
    });

    await tx.insert(staffTeachers).values(
      base.users.map((u, idx) => ({
        id: `${schoolId}:${u.id}`,
        schoolId,
        staffId: formatStaffId(initials, idx + 1),
        name: u.name,
        email: u.email,
        username: u.username,
        role: u.role,
        active: u.active,
        phone: normalizeStoredPhone(u.phone),
        assignedClassIds: u.assignedClassIds,
        assignedSubjectIds: u.assignedSubjectIds,
        lastLogin: u.lastLogin ?? null,
      }))
    );

    await tx.insert(subjects).values(
      base.subjects.map((s) => ({
        id: s.id,
        schoolId,
        code: s.code,
        name: s.name,
        level: s.level,
        category: s.category,
        maxMarks: s.maxMarks,
        passMark: s.passMark,
        competencies: s.competencies,
      }))
    );

    await tx.insert(subjectCombinations).values(
      base.combinations.map((c) => ({
        id: c.id,
        schoolId,
        code: c.code,
        name: c.name,
        principalSubjectIds: c.principalSubjectIds,
        subsidiarySubjectIds: c.subsidiarySubjectIds,
      }))
    );

    await tx.insert(classesStreams).values(
      base.classes.map((c) => ({
        id: c.id,
        schoolId,
        name: c.name,
        gradeLevel: c.gradeLevel,
        stream: (c.stream ?? '').trim(),
        level: c.level,
        classTeacherId: `${schoolId}:${c.classTeacherId}`,
        subjectIds: c.subjectIds,
        subjectTeacherMap: Object.fromEntries(
          Object.entries(c.subjectTeacherMap).map(([subId, tid]) => [subId, `${schoolId}:${tid}`])
        ),
      }))
    );

    await tx.insert(students).values(
      base.students.map((stu, idx) => ({
        id: stu.id,
        schoolId,
        studentId: formatStudentId(initials, idx + 1),
        admissionNo: stu.admissionNo,
        fullName: stu.fullName,
        gender: stu.gender,
        dateOfBirth: stu.dateOfBirth ?? null,
        classId: stu.classId,
        academicYear: stu.academicYear,
        status: stu.status,
        combinationId: stu.combinationId ?? null,
        parentName: stu.parentName ?? null,
        parentContact: stu.parentContact ?? null,
        photoDataUrl: stu.photoDataUrl ?? null,
      }))
    );

    await tx.insert(examinations).values(
      base.exams.map((ex) => ({
        id: ex.id,
        schoolId,
        name: ex.name,
        examType: ex.examType,
        term: ex.term,
        academicYear: ex.academicYear,
        levelScope: ex.levelScope,
        classIds: ex.classIds,
        examDate: ex.examDate,
        submissionDeadline: ex.submissionDeadline,
        locked: ex.locked,
        published: ex.published,
        createdAt: ex.createdAt,
      }))
    );

    await tx.insert(marksheets).values(
      base.marksheets.map((m) => ({
        id: `${schoolId}:${m.id}`,
        schoolId,
        examId: m.examId,
        classId: m.classId,
        subjectId: m.subjectId,
        teacherId: `${schoolId}:${m.teacherId}`,
        status: m.status,
        entries: m.entries,
        submittedAt: m.submittedAt ?? null,
        submittedBy: m.submittedBy ? `${schoolId}:${m.submittedBy}` : null,
        approvedAt: m.approvedAt ?? null,
        approvedBy: m.approvedBy ? `${schoolId}:${m.approvedBy}` : null,
        dosComment: m.dosComment ?? null,
        lastModified: m.lastModified,
        auditHistory: m.auditHistory,
      }))
    );

    await tx.insert(subscriptionInvoices).values([
      {
        id: `inv-${schoolId}-2026-t2`,
        schoolId,
        termName: 'Term II',
        academicYear: '2026',
        activeStudentsCount: 28,
        licensedQuota: 250,
        unitFeeUgx: 4500,
        totalAmountUgx: 28 * 4500,
        status: 'paid',
        issuedAt: new Date('2026-05-15T00:00:00.000Z'),
        paidAt: new Date('2026-05-22T00:00:00.000Z'),
      },
      {
        id: `inv-${schoolId}-2026-t3`,
        schoolId,
        termName: 'Term III',
        academicYear: '2026',
        activeStudentsCount: base.students.length,
        licensedQuota: 250,
        unitFeeUgx: 4500,
        totalAmountUgx: base.students.length * 4500,
        status: 'paid',
        issuedAt: new Date('2026-09-12T00:00:00.000Z'),
        paidAt: new Date('2026-09-18T00:00:00.000Z'),
      },
    ]);

    await tx.insert(loginActivity).values(
      base.loginActivity.map((log) => ({
        id: `${schoolId}:${log.id}`,
        schoolId,
        userId: `${schoolId}:${log.userId}`,
        userName: log.userName,
        role: log.role,
        timestamp: log.timestamp,
        action: log.action,
      }))
    );
  });
}

export async function provisionNewSchoolTenant(input: OnboardSchoolInput): Promise<SchoolTenant> {
  const cleanSub = sanitizeSubdomain(input.subdomain || input.name);
  if (!cleanSub) {
    throw new ValidationAppError('A valid school subdomain slug is required.');
  }

  const initials = extractSchoolInitials(input.name.trim());
  const adminCode = formatStaffId(initials, 1);
  const dosCode = formatStaffId(initials, 2);
  const classTeacherCode = formatStaffId(initials, 3);
  const bursarCode = formatStaffId(initials, 4);

  const scope: CurriculumScope = input.curriculumScope || 'olevel_alevel';
  const includeOlevel = scope === 'olevel_only' || scope === 'olevel_alevel';
  const includeAlevel = scope === 'alevel_only' || scope === 'olevel_alevel';

  const schoolId = `sch-${cleanSub}-${randomBytes(3).toString('hex')}`;
  const { quota, unitFeeUgx } = PLAN_QUOTAS[input.plan] ?? PLAN_QUOTAS.standard;
  const adminStaffRowId = `${schoolId}:usr-admin`;
  const dosStaffRowId = `${schoolId}:usr-dos`;
  const classTeacherStaffRowId = `${schoolId}:usr-classteacher`;
  const bursarStaffRowId = `${schoolId}:usr-bursar`;
  const examId = `${schoolId}:exam-${input.academicYear || '2026'}-t3`;

  const scopedSubjects = INITIAL_SCHOOL_DATABASE.subjects
    .filter(
      (s) => (includeOlevel && s.level === 'olevel') || (includeAlevel && s.level === 'alevel')
    )
    .map((s) => ({
      id: `${schoolId}:${s.id}`,
      schoolId,
      code: s.code,
      name: s.name,
      level: s.level,
      category: s.category,
      maxMarks: s.maxMarks,
      passMark: s.passMark,
      competencies: s.competencies,
    }));

  const olevelSubIds = scopedSubjects.filter((s) => s.level === 'olevel').map((s) => s.id);

  const scopedCombinations = includeAlevel
    ? INITIAL_SCHOOL_DATABASE.combinations.map((c) => ({
        id: `${schoolId}:${c.id}`,
        schoolId,
        code: c.code,
        name: c.name,
        principalSubjectIds: c.principalSubjectIds.map((pid) => `${schoolId}:${pid}`),
        subsidiarySubjectIds: c.subsidiarySubjectIds.map((sid) => `${schoolId}:${sid}`),
      }))
    : [];

  const alevelSciSubIds = scopedSubjects
    .filter(
      (s) => s.level === 'alevel' && ['P425', 'P510', 'P525', 'S101', 'S850'].includes(s.code)
    )
    .map((s) => s.id);
  const alevelArtsSubIds = scopedSubjects
    .filter(
      (s) => s.level === 'alevel' && ['P210', 'P220', 'P250', 'S101', 'S475'].includes(s.code)
    )
    .map((s) => s.id);

  const mapTeachers = (subIds: string[]) =>
    Object.fromEntries(subIds.map((id) => [id, dosStaffRowId]));

  const seededClasses = [
    ...(includeOlevel
      ? [
          {
            id: `${schoolId}:cls-s1-east`,
            schoolId,
            name: 'S.1 East',
            gradeLevel: 'S.1',
            stream: 'East',
            level: 'olevel',
            classTeacherId: classTeacherStaffRowId,
            subjectIds: olevelSubIds.slice(0, 6),
            subjectTeacherMap: mapTeachers(olevelSubIds.slice(0, 6)),
          },
          {
            id: `${schoolId}:cls-s2-east`,
            schoolId,
            name: 'S.2 East',
            gradeLevel: 'S.2',
            stream: 'East',
            level: 'olevel',
            classTeacherId: classTeacherStaffRowId,
            subjectIds: olevelSubIds.slice(0, 6),
            subjectTeacherMap: mapTeachers(olevelSubIds.slice(0, 6)),
          },
          {
            id: `${schoolId}:cls-s3-west`,
            schoolId,
            name: 'S.3 West',
            gradeLevel: 'S.3',
            stream: 'West',
            level: 'olevel',
            classTeacherId: dosStaffRowId,
            subjectIds: olevelSubIds,
            subjectTeacherMap: mapTeachers(olevelSubIds),
          },
          {
            id: `${schoolId}:cls-s4-west`,
            schoolId,
            name: 'S.4 West',
            gradeLevel: 'S.4',
            stream: 'West',
            level: 'olevel',
            classTeacherId: dosStaffRowId,
            subjectIds: olevelSubIds,
            subjectTeacherMap: mapTeachers(olevelSubIds),
          },
        ]
      : []),
    ...(includeAlevel
      ? [
          {
            id: `${schoolId}:cls-s5-sci`,
            schoolId,
            name: 'S.5 Science',
            gradeLevel: 'S.5',
            stream: 'Science',
            level: 'alevel',
            classTeacherId: includeOlevel ? dosStaffRowId : classTeacherStaffRowId,
            subjectIds: alevelSciSubIds,
            subjectTeacherMap: mapTeachers(alevelSciSubIds),
          },
          {
            id: `${schoolId}:cls-s6-arts`,
            schoolId,
            name: 'S.6 Arts',
            gradeLevel: 'S.6',
            stream: 'Arts',
            level: 'alevel',
            classTeacherId: dosStaffRowId,
            subjectIds: alevelArtsSubIds,
            subjectTeacherMap: mapTeachers(alevelArtsSubIds),
          },
        ]
      : []),
  ];

  const classIds = seededClasses.map((c) => c.id);

  const effectiveStatus: SchoolStatus = input.subscriptionStatus ?? input.status ?? 'active';
  const defaultDays = effectiveStatus === 'trial' ? 30 : 365;
  const parsedExpiry = input.licenseExpiresAt ? new Date(input.licenseExpiresAt) : null;
  const licenseExpiryDate =
    parsedExpiry && !Number.isNaN(parsedExpiry.getTime())
      ? parsedExpiry
      : new Date(Date.now() + defaultDays * 86400000);

  const adminEmailClean = input.adminEmail.trim().toLowerCase();
  const adminUsernameClean = (
    input.adminUsername?.trim() ||
    adminEmailClean.split('@')[0] ||
    'schooladmin'
  ).toLowerCase();
  if (adminEmailClean === 'superadmin@schuleflow.ac.ug' || adminUsernameClean === 'superadmin') {
    throw new ValidationAppError(
      'superadmin@schuleflow.ac.ug and username "superadmin" are reserved for the Platform Super Admin.'
    );
  }
  const schoolPhoneClean =
    normalizeStoredPhone(input.phone) ?? (input.phone.trim() || '+256700000000');
  const adminPhoneClean = normalizeStoredPhone(input.adminPhone) ?? schoolPhoneClean;
  const adminUsedDefaultPwd = !input.adminPassword?.trim();
  const adminPasswordHash = await hashPassword(input.adminPassword?.trim() || 'SchuleFlow2026!');
  const defaultStaffHash = await hashPassword('SchuleFlow2026!');

  try {
    const row = await withPlatformScope('system_seed', async (tx) => {
      await tx.execute(
        sql`SELECT set_config('app.current_school_id', ${schoolId}, true), set_config('app.rls_bypass', 'platform_bypass', true)`
      );
      const existingSub = await tx
        .select({ id: schools.id })
        .from(schools)
        .where(sql`lower(${schools.subdomain}) = ${cleanSub}`)
        .limit(1);

      if (existingSub.length > 0) {
        throw new ConflictError(`Subdomain "${cleanSub}" is already registered to another school.`);
      }

      const existingCodesRows = await tx.select({ schoolCode: schools.schoolCode }).from(schools);
      const schoolCode = generateNextSchoolCode(
        input.name.trim(),
        existingCodesRows.map((r) => r.schoolCode)
      );

      const [insertedSchool] = await tx
        .insert(schools)
        .values({
          id: schoolId,
          schoolCode,
          name: input.name.trim(),
          subdomain: cleanSub,
          ministryRegNo:
            input.ministryRegNo?.trim() || `MoES/SEC/${Date.now().toString().slice(-4)}`,
          subCounty: input.subCounty?.trim() || 'Central Division',
          motto: input.motto.trim() || 'Strive for Excellence & Integrity',
          logoUrl: null,
          primaryColor: '#1e3a8a',
          secondaryColor: '#b45309',
          address: input.address.trim() || `${input.district}, Uganda`,
          phone: schoolPhoneClean,
          email: input.email.trim() || adminEmailClean,
          district: input.district.trim() || 'Kampala',
          region: input.region.trim() || 'Central',
          status: effectiveStatus,
          subscriptionStatus: effectiveStatus,
          licenseExpiresAt: licenseExpiryDate,
          plan: input.plan,
          curriculumScope: scope,
          studentQuota: quota,
          termFeePerStudentUgx: unitFeeUgx,
          billingStatus: (effectiveStatus === 'trial' ? 'pending' : 'paid') as BillingStatus,
          nextBillingDate: licenseExpiryDate.toISOString().slice(0, 10),
          academicYear: input.academicYear || '2026',
          termName: input.termName || 'Term III',
          principalName: input.principalName.trim() || input.adminName.trim(),
          dosName: input.dosName.trim() || input.adminName.trim(),
          reportsGeneratedCount: 0,
        })
        .returning();

      await tx.insert(gradingConfigs).values({
        id: `gc-${schoolId}`,
        schoolId,
        cbcConfig: DEFAULT_CBC_CONFIG,
        alevelPolicy: DEFAULT_ALEVEL_POLICY,
        olevelGradingScale: DEFAULT_OLEVEL_GRADING_SCALE,
        alevelGradingScale: DEFAULT_ALEVEL_GRADING_SCALE,
        reportLayout: {
          ...DEFAULT_REPORT_CARD_LAYOUT,
          schoolMotto: input.motto.trim() || 'Strive for Excellence & Integrity',
          schoolContact: `${input.address.trim() || input.district} · ${schoolPhoneClean}`,
        },
      });

      await tx.insert(staffTeachers).values([
        {
          id: adminStaffRowId,
          schoolId,
          staffId: adminCode,
          name: input.adminName.trim(),
          email: adminEmailClean,
          username: adminUsernameClean,
          passwordHash: adminPasswordHash,
          role: 'school_admin',
          active: true,
          mustChangePassword: adminUsedDefaultPwd,
          phone: adminPhoneClean,
          assignedClassIds: [],
          assignedSubjectIds: [],
        },
        {
          id: dosStaffRowId,
          schoolId,
          staffId: dosCode,
          name: input.dosName.trim() || 'Director of Studies',
          email: `dos@${cleanSub}.ac.ug`,
          username: `dos_${cleanSub}`,
          passwordHash: defaultStaffHash,
          role: 'dos',
          active: true,
          mustChangePassword: true,
          phone: null,
          assignedClassIds: classIds,
          assignedSubjectIds: scopedSubjects.map((s) => s.id),
        },
        {
          id: classTeacherStaffRowId,
          schoolId,
          staffId: classTeacherCode,
          name: 'Class Teacher (Homeroom)',
          email: `classteacher@${cleanSub}.ac.ug`,
          username: `teacher_${cleanSub}`,
          passwordHash: defaultStaffHash,
          role: 'class_teacher',
          active: true,
          mustChangePassword: true,
          phone: null,
          assignedClassIds: classIds.slice(0, 2),
          assignedSubjectIds: scopedSubjects.slice(0, 3).map((s) => s.id),
        },
        {
          id: bursarStaffRowId,
          schoolId,
          staffId: bursarCode,
          name: 'School Bursar',
          email: `bursar@${cleanSub}.ac.ug`,
          username: `bursar_${cleanSub}`,
          passwordHash: defaultStaffHash,
          role: 'bursar',
          active: true,
          mustChangePassword: true,
          phone: null,
          assignedClassIds: [],
          assignedSubjectIds: [],
        },
      ]);

      await tx
        .insert(users)
        .values([
          {
            uid: `local:${adminStaffRowId}`,
            staffId: adminCode,
            email: adminEmailClean,
            username: adminUsernameClean,
            phone: adminPhoneClean,
            passwordHash: adminPasswordHash,
            name: input.adminName.trim(),
            globalRole: 'school_user',
            schoolId,
            schoolRole: 'school_admin',
            active: true,
            mustChangePassword: adminUsedDefaultPwd,
          },
          {
            uid: `local:${dosStaffRowId}`,
            staffId: dosCode,
            email: `dos@${cleanSub}.ac.ug`,
            username: `dos_${cleanSub}`,
            phone: null,
            passwordHash: defaultStaffHash,
            name: input.dosName.trim() || 'Director of Studies',
            globalRole: 'school_user',
            schoolId,
            schoolRole: 'dos',
            active: true,
            mustChangePassword: true,
          },
          {
            uid: `local:${classTeacherStaffRowId}`,
            staffId: classTeacherCode,
            email: `classteacher@${cleanSub}.ac.ug`,
            username: `teacher_${cleanSub}`,
            phone: null,
            passwordHash: defaultStaffHash,
            name: 'Class Teacher (Homeroom)',
            globalRole: 'school_user',
            schoolId,
            schoolRole: 'class_teacher',
            active: true,
            mustChangePassword: true,
          },
          {
            uid: `local:${bursarStaffRowId}`,
            staffId: bursarCode,
            email: `bursar@${cleanSub}.ac.ug`,
            username: `bursar_${cleanSub}`,
            phone: null,
            passwordHash: defaultStaffHash,
            name: 'School Bursar',
            globalRole: 'school_user',
            schoolId,
            schoolRole: 'bursar',
            active: true,
            mustChangePassword: true,
          },
        ])
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            schoolId,
            active: true,
          },
        });

      if (scopedSubjects.length > 0) {
        await tx.insert(subjects).values(scopedSubjects);
      }

      if (scopedCombinations.length > 0) {
        await tx.insert(subjectCombinations).values(scopedCombinations);
      }

      if (seededClasses.length > 0) {
        await tx.insert(classesStreams).values(seededClasses);
      }

      await tx.insert(examinations).values([
        {
          id: examId,
          schoolId,
          name: `${input.termName || 'Term III'} End of Term`,
          examType: 'End of Term',
          term: input.termName || 'Term III',
          academicYear: input.academicYear || '2026',
          levelScope:
            scope === 'olevel_only' ? 'olevel' : scope === 'alevel_only' ? 'alevel' : 'all',
          classIds,
          examDate: new Date().toISOString().slice(0, 10),
          submissionDeadline: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
          locked: false,
          published: false,
          createdAt: new Date().toISOString(),
        },
      ]);

      await tx.insert(subscriptionInvoices).values([
        {
          id: `inv-${schoolId}-${randomBytes(3).toString('hex')}`,
          schoolId,
          termName: input.termName || 'Term III',
          academicYear: input.academicYear || '2026',
          activeStudentsCount: 0,
          licensedQuota: quota,
          unitFeeUgx: unitFeeUgx,
          totalAmountUgx: 0,
          status: effectiveStatus === 'trial' ? 'pending' : 'paid',
          issuedAt: new Date(),
          paidAt: effectiveStatus === 'trial' ? null : new Date(),
        },
      ]);

      const coreKeys = ['dashboard', 'students', 'classes_subjects', 'users_roles', 'settings'];
      const defaultOptKeys = ['marks_exams', 'report_cards', 'id_cards', 'parent_portal'];
      const allKnownKeys = [...coreKeys, ...defaultOptKeys, 'attendance', 'fees', 'admissions'];
      const requested =
        Array.isArray(input.enabledModules) && input.enabledModules.length > 0
          ? input.enabledModules
          : defaultOptKeys;
      const enabledSet = new Set<string>([...coreKeys]);
      for (const k of requested) {
        if (allKnownKeys.includes(k)) {
          enabledSet.add(k);
          if (k === 'report_cards') enabledSet.add('marks_exams');
        }
      }
      const modNow = new Date();
      await tx.insert(schoolModules).values(
        allKnownKeys.map((moduleKey) => ({
          id: `${schoolId}:${moduleKey}`,
          schoolId,
          moduleKey,
          enabled: enabledSet.has(moduleKey),
          settings: {},
          enabledAt: enabledSet.has(moduleKey) ? modNow : null,
          enabledBy: enabledSet.has(moduleKey) ? 'onboarding' : null,
          updatedAt: modNow,
        }))
      );

      return insertedSchool;
    });

    return {
      id: row.id,
      schoolCode: row.schoolCode,
      name: row.name,
      subdomain: row.subdomain,
      ministryRegNo: row.ministryRegNo,
      subCounty: row.subCounty,
      motto: row.motto,
      logoUrl: row.logoUrl,
      address: row.address,
      phone: row.phone,
      email: row.email,
      district: row.district,
      region: row.region,
      status: (row.subscriptionStatus || row.status) as SchoolStatus,
      subscriptionStatus: (row.subscriptionStatus || row.status) as SchoolStatus,
      licenseExpiresAt: row.licenseExpiresAt.toISOString(),
      plan: row.plan as SubscriptionPlan,
      curriculumScope: row.curriculumScope as CurriculumScope,
      studentQuota: row.studentQuota,
      termFeePerStudentUgx: row.termFeePerStudentUgx,
      billingStatus: row.billingStatus as BillingStatus,
      nextBillingDate: row.nextBillingDate,
      academicYear: row.academicYear,
      termName: row.termName,
      principalName: row.principalName,
      dosName: row.dosName,
      reportsGeneratedCount: row.reportsGeneratedCount,
      activeStudentCount: 0,
      staffCount: 4,
      adminStaffId: adminCode,
      createdAt: row.createdAt.toISOString(),
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    const rawErr =
      typeof error === 'object' && error !== null
        ? (error as {
            code?: unknown;
            message?: unknown;
            table?: unknown;
            table_name?: unknown;
            constraint_name?: unknown;
            constraint?: unknown;
            cause?: {
              code?: unknown;
              table?: unknown;
              table_name?: unknown;
              constraint_name?: unknown;
              constraint?: unknown;
              message?: unknown;
              detail?: unknown;
            };
          })
        : null;
    const pgCode = String(rawErr?.code ?? rawErr?.cause?.code ?? '');
    const pgMessage = String(rawErr?.cause?.message ?? rawErr?.message ?? '');
    const pgTable = String(
      rawErr?.table_name ?? rawErr?.table ?? rawErr?.cause?.table_name ?? rawErr?.cause?.table ?? ''
    );
    const pgConstraint = String(
      rawErr?.constraint_name ??
        rawErr?.constraint ??
        rawErr?.cause?.constraint_name ??
        rawErr?.cause?.constraint ??
        ''
    );

    console.error('Failed to onboard school tenant:', {
      pgCode,
      pgTable,
      pgConstraint,
      pgMessage,
      error,
    });

    if (pgCode === '23505') {
      if (pgConstraint.includes('subdomain')) {
        throw new ConflictError(`Subdomain "${cleanSub}" is already registered to another school.`);
      }
      if (pgConstraint.includes('school_code') || pgConstraint.includes('code')) {
        throw new ConflictError(
          'The generated school code conflicted with an existing school. Please submit again.'
        );
      }
      throw new ConflictError(
        'A duplicate school or administrator record already exists for these details.'
      );
    }
    if (pgCode === '42P01' || pgCode === '42703') {
      throw new AppError(
        'Database schema needs to be synced before onboarding a school. Please republish or run schema update.',
        500,
        'SCHEMA_MISMATCH',
        { cause: error }
      );
    }
    if (pgCode === '42501') {
      const isRlsPolicyError = pgMessage.toLowerCase().includes('row-level security');
      throw new AppError(
        isRlsPolicyError
          ? 'Database row-level security policy restricted school onboarding. Please republish to sync database policies and try again.'
          : 'Cloud SQL database user lacks write permissions required to onboard a school. Verify Cloud SQL SQL_USER write permissions and try again.',
        500,
        'DB_PERMISSION_DENIED',
        { cause: error }
      );
    }
    if (pgCode === '22P02' || pgCode === '23502' || pgCode === '23514') {
      throw new ValidationAppError('One or more school onboarding fields have an invalid value.');
    }

    throw new AppError(
      'Could not onboard the school right now. Please verify the details and try again.',
      500,
      'ONBOARDING_FAILED',
      { cause: error }
    );
  }
}
