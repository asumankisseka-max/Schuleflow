import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import { eq, inArray, like, sql } from 'drizzle-orm';
import app from '../server.ts';
import {
  closeDbPool,
  db,
  ensureReachableDbConnection,
  withPlatformScope,
} from '../src/db/index.ts';
import {
  addStudentsWithQuotaCheck,
  deleteSchoolTenant,
  getTenantDatabase,
  recordAuditLog,
  updateSchoolSubscription,
  withTenantScope,
} from '../src/db/repository.ts';
import {
  auditLogs,
  consumedRecoveryJtis,
  rateLimitBuckets,
  students,
  users,
} from '../src/db/schema.ts';
import {
  ensureInitialTenantsSeeded,
  ensureSuperAdminSeeded,
  provisionNewSchoolTenant,
} from '../src/db/seed.ts';
import { signSessionToken, verifyPassword } from '../src/lib/passwordAuth.ts';
import {
  apiMutationRateLimiter,
  pruneExpiredSecurityRecords,
  resetRateLimitBuckets,
} from '../src/middleware/rateLimit.ts';

process.env.TEST_MODE = 'true';
process.env.DISABLE_RATE_LIMIT = 'true';

let server: http.Server;
let baseUrl = '';
const createdSchoolIds: string[] = [];
const createdAuditMarkers: string[] = [];
const createdJtis: string[] = [];
const createdSuperAdminUids: string[] = [];

async function apiJson<T = Record<string, unknown>>(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {}
): Promise<{ status: number; headers: Headers; data: T }> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'SchuleFlow-Client',
  };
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
  const text = await res.text();
  let data: T;
  try {
    data = (text ? JSON.parse(text) : {}) as T;
  } catch {
    data = { raw: text } as unknown as T;
  }
  return { status: res.status, headers: res.headers, data };
}

describe('Pre-Deploy Hardening: Production Seeding, NAT Rate Limits, Health, Quota Locks & Audit Pagination', () => {
  const stamp = Date.now().toString(36);
  let schoolAId = '';
  let schoolBId = '';
  let classAId = '';
  let superAdminUid = '';
  let superAdminToken = '';

  before(async () => {
    await ensureReachableDbConnection();
    await ensureInitialTenantsSeeded();

    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;

    superAdminUid = `test:predeploy-sa:${stamp}`;
    createdSuperAdminUids.push(superAdminUid);
    const superAdminEmail = `predeploy-sa-${stamp}@schuleflow.ug`;
    await withPlatformScope('system_seed', async (tx) => {
      await tx.insert(users).values({
        uid: superAdminUid,
        staffId: null,
        email: superAdminEmail,
        username: `predeploy_sa_${stamp}`,
        passwordHash: 'scrypt$v2$32768$8$1$00$00',
        name: 'PreDeploy Super Admin',
        globalRole: 'super_admin',
        schoolId: null,
        schoolRole: 'school_admin',
        active: true,
      });
    });

    superAdminToken = signSessionToken({
      uid: superAdminUid,
      email: superAdminEmail,
      name: 'PreDeploy Super Admin',
      globalRole: 'super_admin',
      accountType: 'super_admin',
      schoolId: null,
      role: 'school_admin',
      schoolRole: 'school_admin',
    });

    const schoolA = await provisionNewSchoolTenant({
      name: `PreDeploy School A ${stamp}`,
      subdomain: `pda-${stamp}`,
      motto: 'Ready for Launch',
      district: 'Kampala',
      region: 'Central',
      address: 'Plot 1',
      phone: '+256701000111',
      email: `info-pda-${stamp}@example.ug`,
      principalName: 'Head A',
      dosName: 'DOS A',
      adminName: 'Admin A',
      adminEmail: `admin-pda-${stamp}@example.ug`,
      adminPassword: 'PreDeployPass!2026',
      plan: 'starter',
      curriculumScope: 'olevel_alevel',
      status: 'active',
      academicYear: '2026',
      termName: 'Term I',
    });
    schoolAId = schoolA.id;
    createdSchoolIds.push(schoolAId);
    await updateSchoolSubscription(schoolAId, { studentQuota: 2 });

    const bootA = await getTenantDatabase(schoolAId);
    classAId = bootA.classes[0]?.id ?? '';
    assert.ok(classAId, 'Expected provisioned school A to have a default class');

    const schoolB = await provisionNewSchoolTenant({
      name: `PreDeploy School B ${stamp}`,
      subdomain: `pdb-${stamp}`,
      motto: 'Verified Daily',
      district: 'Wakiso',
      region: 'Central',
      address: 'Plot 2',
      phone: '+256702000222',
      email: `info-pdb-${stamp}@example.ug`,
      principalName: 'Head B',
      dosName: 'DOS B',
      adminName: 'Admin B',
      adminEmail: `admin-pdb-${stamp}@example.ug`,
      adminPassword: 'PreDeployPassB!2026',
      plan: 'starter',
      curriculumScope: 'olevel_alevel',
      status: 'active',
      academicYear: '2026',
      termName: 'Term I',
    });
    schoolBId = schoolB.id;
    createdSchoolIds.push(schoolBId);
  });

  after(async () => {
    for (const id of createdSchoolIds) {
      await deleteSchoolTenant(id).catch(() => undefined);
    }
    if (createdSuperAdminUids.length > 0) {
      await withPlatformScope('system_seed', async (tx) => {
        await tx.delete(users).where(inArray(users.uid, createdSuperAdminUids));
      }).catch(() => undefined);
    }
    if (createdAuditMarkers.length > 0) {
      for (const marker of createdAuditMarkers) {
        await db
          .delete(auditLogs)
          .where(like(auditLogs.details, `%${marker}%`))
          .catch(() => undefined);
      }
    }
    if (createdJtis.length > 0) {
      await db
        .delete(consumedRecoveryJtis)
        .where(inArray(consumedRecoveryJtis.jti, createdJtis))
        .catch(() => undefined);
    }
    await resetRateLimitBuckets();
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await closeDbPool();
  });

  it('verifies PostgreSQL readiness in GET /api/v1/health', async () => {
    const res = await apiJson<{ ok: boolean; database: string }>('/api/v1/health');
    assert.equal(res.status, 200);
    assert.equal(res.data.ok, true);
    assert.equal(res.data.database, 'connected');
  });

  it('allows /api/v1/platform/reset-baseline for Super Admin in production testing unless DISABLE_BASELINE_RESET=true', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevTestMode = process.env.TEST_MODE;
    const prevDisableReset = process.env.DISABLE_BASELINE_RESET;
    process.env.NODE_ENV = 'production';
    delete process.env.TEST_MODE;
    delete process.env.DISABLE_BASELINE_RESET;

    try {
      const enabledCheck = await apiJson<{ error: string }>('/api/v1/platform/reset-baseline', {
        method: 'POST',
        token: superAdminToken,
        body: { confirmText: 'NOPE' },
      });
      assert.equal(enabledCheck.status, 400);
      assert.match(enabledCheck.data.error, /type RESET/i);

      process.env.DISABLE_BASELINE_RESET = 'true';
      const blockedCheck = await apiJson<{ error: string }>('/api/v1/platform/reset-baseline', {
        method: 'POST',
        token: superAdminToken,
        body: { confirmText: 'RESET' },
      });
      assert.equal(blockedCheck.status, 403);
      assert.match(blockedCheck.data.error, /disabled/i);
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevTestMode === undefined) delete process.env.TEST_MODE;
      else process.env.TEST_MODE = prevTestMode;
      if (prevDisableReset === undefined) delete process.env.DISABLE_BASELINE_RESET;
      else process.env.DISABLE_BASELINE_RESET = prevDisableReset;
    }
  });

  it('onboards a school via POST /api/v1/platform/schools and rejects duplicate subdomains with 409', async () => {
    const subSlug = `onboardcheck${stamp}`;
    const createRes = await apiJson<{
      school: { id: string; schoolCode: string; subdomain: string; adminStaffId?: string };
      error?: string;
    }>('/api/v1/platform/schools', {
      method: 'POST',
      token: superAdminToken,
      body: {
        name: 'Onboard Check High School',
        subdomain: subSlug,
        ministryRegNo: 'MoES/SEC/8891',
        subCounty: 'Makindye',
        motto: 'Truth & Service',
        district: 'Kampala',
        region: 'Central',
        address: 'Plot 14, Kampala',
        phone: '+256772000100',
        email: 'office@onboardcheck.ac.ug',
        principalName: 'Grace Namukasa',
        dosName: 'David Ssemogerere',
        adminName: 'Samuel Kato',
        adminEmail: 'admin@onboardcheck.ac.ug',
        adminUsername: 'skato',
        adminPassword: 'Password123',
        plan: 'standard',
        curriculumScope: 'olevel_alevel',
        status: 'active',
        academicYear: '2026',
        termName: 'Term III',
      },
    });
    assert.equal(createRes.status, 201, createRes.data.error);
    assert.ok(createRes.data.school?.id);
    createdSchoolIds.push(createRes.data.school.id);
    assert.equal(createRes.data.school.subdomain, subSlug);
    assert.equal(createRes.data.school.adminStaffId, '001');

    const dupRes = await apiJson<{ error: string }>('/api/v1/platform/schools', {
      method: 'POST',
      token: superAdminToken,
      body: {
        name: 'Duplicate Subdomain High School',
        subdomain: subSlug,
        email: 'office@dup.ac.ug',
        adminName: 'Samuel Kato',
        adminEmail: 'admin@dup.ac.ug',
        adminPassword: 'Password123',
      },
    });
    assert.equal(dupRes.status, 409);
    assert.match(dupRes.data.error, /already registered/i);

    const delRes = await apiJson<{ ok: boolean }>(
      `/api/v1/platform/schools/${createRes.data.school.id}`,
      {
        method: 'DELETE',
        token: superAdminToken,
      }
    );
    assert.equal(delRes.status, 200);
    assert.equal(delRes.data.ok, true);
  });

  it('enforces production Super Admin password rules without resetting existing password to dev default', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevTestMode = process.env.TEST_MODE;
    const prevSaPassword = process.env.SUPER_ADMIN_PASSWORD;

    const existingBefore = await withPlatformScope('system_seed', async (tx) => {
      const rows = await tx
        .select({ passwordHash: users.passwordHash })
        .from(users)
        .where(eq(users.globalRole, 'super_admin'))
        .limit(1);
      return rows[0]?.passwordHash ?? null;
    });
    assert.ok(existingBefore, 'Expected dev Super Admin to exist before production guard test');

    process.env.NODE_ENV = 'production';
    delete process.env.TEST_MODE;

    try {
      process.env.SUPER_ADMIN_PASSWORD = 'too-short';
      await assert.rejects(
        () => ensureSuperAdminSeeded(),
        /SUPER_ADMIN_PASSWORD must be at least 12 characters/i
      );

      // Omitting SUPER_ADMIN_PASSWORD in production preserves existing hash rather than resetting to #asu20man
      delete process.env.SUPER_ADMIN_PASSWORD;
      await ensureSuperAdminSeeded();

      const afterPreserve = await withPlatformScope('system_seed', async (tx) => {
        const rows = await tx
          .select({ passwordHash: users.passwordHash })
          .from(users)
          .where(like(users.uid, 'env:super_admin:%'))
          .limit(1);
        return rows[0]?.passwordHash ?? null;
      });
      assert.equal(afterPreserve, existingBefore);

      // Explicit >= 12-char SUPER_ADMIN_PASSWORD rotates cleanly
      process.env.SUPER_ADMIN_PASSWORD = 'ProdSuperAdmin#2026Strong!';
      await ensureSuperAdminSeeded();

      const afterRotate = await withPlatformScope('system_seed', async (tx) => {
        const rows = await tx
          .select({ passwordHash: users.passwordHash })
          .from(users)
          .where(like(users.uid, 'env:super_admin:%'))
          .limit(1);
        return rows[0]?.passwordHash ?? '';
      });
      assert.equal(await verifyPassword('ProdSuperAdmin#2026Strong!', afterRotate), true);
      assert.equal(await verifyPassword('#asu20man', afterRotate), false);
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevTestMode === undefined) delete process.env.TEST_MODE;
      else process.env.TEST_MODE = prevTestMode;
      if (prevSaPassword === undefined) delete process.env.SUPER_ADMIN_PASSWORD;
      else process.env.SUPER_ADMIN_PASSWORD = prevSaPassword;

      // Restore dev baseline Super Admin password cleanly for subsequent suites
      await ensureSuperAdminSeeded();
    }
  });

  it('isolates NAT-shared teachers per authenticated account in apiMutationRateLimiter and prunes expired JTIs', async () => {
    const prevDisableRateLimit = process.env.DISABLE_RATE_LIMIT;
    await resetRateLimitBuckets();
    delete process.env.DISABLE_RATE_LIMIT;

    const rateApp = express();
    rateApp.use('/mut', apiMutationRateLimiter, (_req, res) => {
      res.json({ ok: true });
    });
    const rateServer = http.createServer(rateApp);
    await new Promise<void>((resolve) => rateServer.listen(0, '127.0.0.1', resolve));
    const port = (rateServer.address() as AddressInfo).port;

    try {
      const teacherAToken = signSessionToken({
        uid: `nat-teacher-a-${stamp}`,
        email: `ta-${stamp}@example.ug`,
        name: 'Teacher A',
        globalRole: 'school_user',
        schoolId: schoolAId,
        role: 'teacher',
        schoolRole: 'teacher',
      });
      const teacherBToken = signSessionToken({
        uid: `nat-teacher-b-${stamp}`,
        email: `tb-${stamp}@example.ug`,
        name: 'Teacher B',
        globalRole: 'school_user',
        schoolId: schoolAId,
        role: 'teacher',
        schoolRole: 'teacher',
      });

      await fetch(`http://127.0.0.1:${port}/mut`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${teacherAToken}` },
      });
      await fetch(`http://127.0.0.1:${port}/mut`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${teacherAToken}` },
      });
      await fetch(`http://127.0.0.1:${port}/mut`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${teacherBToken}` },
      });
      await fetch(`http://127.0.0.1:${port}/mut`, {
        method: 'POST',
        headers: { Authorization: 'Bearer forged.invalid.token' },
      });

      const buckets = await db
        .select()
        .from(rateLimitBuckets)
        .where(like(rateLimitBuckets.bucketKey, 'api_mutation:%'));

      const bucketA = buckets.find((b) =>
        b.bucketKey.includes(`u:${schoolAId}:nat-teacher-a-${stamp}`)
      );
      const bucketB = buckets.find((b) =>
        b.bucketKey.includes(`u:${schoolAId}:nat-teacher-b-${stamp}`)
      );
      const ipBucket = buckets.find((b) => b.bucketKey.startsWith('api_mutation:ip:'));

      assert.equal(bucketA?.count, 2);
      assert.equal(bucketB?.count, 1);
      assert.equal(ipBucket?.count, 1);

      // Expired consumed_recovery_jtis pruning keeps active JTIs and removes expired JTIs
      const expiredJti = `expired-jti-${stamp}`;
      const activeJti = `active-jti-${stamp}`;
      createdJtis.push(expiredJti, activeJti);

      await db.insert(consumedRecoveryJtis).values([
        { jti: expiredJti, expiresAt: new Date(Date.now() - 3600_000) },
        { jti: activeJti, expiresAt: new Date(Date.now() + 3600_000) },
      ]);

      await pruneExpiredSecurityRecords();

      const remaining = await db
        .select()
        .from(consumedRecoveryJtis)
        .where(inArray(consumedRecoveryJtis.jti, [expiredJti, activeJti]));
      assert.equal(remaining.length, 1);
      assert.equal(remaining[0]?.jti, activeJti);
    } finally {
      await new Promise<void>((resolve) => rateServer.close(() => resolve()));
      await resetRateLimitBuckets();
      if (prevDisableRateLimit === undefined) delete process.env.DISABLE_RATE_LIMIT;
      else process.env.DISABLE_RATE_LIMIT = prevDisableRateLimit;
    }
  });

  it('prevents concurrent student enrollment races from exceeding school studentQuota', async () => {
    const attempts = [1, 2, 3, 4].map((idx) =>
      addStudentsWithQuotaCheck(schoolAId, [
        {
          id: `stu-race-${stamp}-${idx}`,
          admissionNo: `RACE-${stamp}-${idx}`,
          fullName: `Concurrent Student ${idx}`,
          gender: idx % 2 === 0 ? 'F' : 'M',
          classId: classAId,
          academicYear: '2026',
          status: 'active',
        },
      ])
    );

    const results = await Promise.allSettled(attempts);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    assert.equal(fulfilled.length, 2);
    assert.equal(rejected.length, 2);
    for (const rej of rejected) {
      assert.match(String(rej.reason), /quota exceeded/i);
    }

    const activeCount = await withTenantScope(schoolAId, async (tx) => {
      const rows = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(students)
        .where(eq(students.schoolId, schoolAId));
      return rows[0]?.count ?? 0;
    });
    assert.equal(activeCount, 2);
  });

  it('paginates and filters /api/v1/platform/audit-logs cleanly', async () => {
    const marker = `PREDEPLOY-MARKER-${stamp}`;
    createdAuditMarkers.push(marker);

    await recordAuditLog({
      userId: superAdminUid,
      userEmail: 'ops1@schuleflow.ug',
      userRole: 'super_admin',
      schoolId: schoolAId,
      action: 'SCHOOL_ONBOARDED',
      details: `${marker} alpha record`,
    });
    await new Promise((r) => setTimeout(r, 15));
    await recordAuditLog({
      userId: superAdminUid,
      userEmail: 'ops2@schuleflow.ug',
      userRole: 'super_admin',
      schoolId: schoolAId,
      action: 'LICENSE_UPDATED',
      details: `${marker} beta record`,
    });
    await new Promise((r) => setTimeout(r, 15));
    await recordAuditLog({
      userId: superAdminUid,
      userEmail: 'ops3@schuleflow.ug',
      userRole: 'super_admin',
      schoolId: schoolBId,
      action: 'LICENSE_UPDATED',
      details: `${marker} gamma record`,
    });

    const page1 = await apiJson<{
      logs: Array<{ id: string; details: string; schoolId: string | null }>;
      total: number;
      page: number;
      limit: number;
    }>(`/api/v1/platform/audit-logs?limit=2&page=1&search=${encodeURIComponent(marker)}`, {
      token: superAdminToken,
    });
    assert.equal(page1.status, 200);
    assert.equal(page1.data.total, 3);
    assert.equal(page1.data.page, 1);
    assert.equal(page1.data.limit, 2);
    assert.equal(page1.data.logs.length, 2);
    assert.ok(page1.data.logs[0]?.details.includes('gamma'));

    const page2 = await apiJson<{
      logs: Array<{ id: string; details: string }>;
      total: number;
      page: number;
      limit: number;
    }>(`/api/v1/platform/audit-logs?limit=2&page=2&search=${encodeURIComponent(marker)}`, {
      token: superAdminToken,
    });
    assert.equal(page2.status, 200);
    assert.equal(page2.data.total, 3);
    assert.equal(page2.data.logs.length, 1);
    assert.ok(page2.data.logs[0]?.details.includes('alpha'));

    const filtered = await apiJson<{
      logs: Array<{ id: string; details: string; schoolId: string | null; action: string }>;
      total: number;
    }>(
      `/api/v1/platform/audit-logs?schoolId=${encodeURIComponent(schoolAId)}&action=LICENSE_UPDATED&search=${encodeURIComponent(marker)}`,
      { token: superAdminToken }
    );
    assert.equal(filtered.status, 200);
    assert.equal(filtered.data.total, 1);
    assert.equal(filtered.data.logs[0]?.schoolId, schoolAId);
    assert.equal(filtered.data.logs[0]?.action, 'LICENSE_UPDATED');
    assert.ok(filtered.data.logs[0]?.details.includes('beta'));
  });
});
