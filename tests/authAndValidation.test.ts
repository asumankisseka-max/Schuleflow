import { after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { like } from 'drizzle-orm';
import { closeDbPool, db } from '../src/db/index.ts';
import { rateLimitBuckets } from '../src/db/schema.ts';
import {
  assertProductionSecrets,
  clearRuntimeSessionSecret,
  consumeRecoveryTokenJti,
  derivePurposeKey,
  hashPassword,
  HKDF_INFO_ENVELOPE,
  HKDF_INFO_RECOVERY_REPORT,
  HKDF_INFO_SESSION,
  needsPasswordRehash,
  sealSecretToken,
  setRuntimeSessionSecret,
  signRecoveryToken,
  signReportVerifyToken,
  signSessionToken,
  unsealSecretToken,
  validatePasswordStrength,
  verifyPassword,
  verifyRecoveryToken,
  verifyReportVerifyToken,
  verifySessionToken,
} from '../src/lib/passwordAuth.ts';
import {
  loginSchema,
  marksheetSchema,
  onboardSchoolSchema,
  parseWithSchema,
  streamClassPayloadSchema,
} from '../src/lib/validationSchemas.ts';
import {
  apiMutationRateLimiter,
  createRateLimiter,
  resetRateLimitBuckets,
} from '../src/middleware/rateLimit.ts';
import {
  extractSchoolInitials,
  generateNextSchoolCode,
  generateNextStaffId,
  generateNextStudentId,
  normalizeShortStaffIdCandidate,
} from '../src/utils/idGenerator.ts';

process.env.TEST_MODE = 'true';

describe('Password Hashing, Session Tokens & ID Generation', () => {
  it('hashes and verifies passwords asynchronously with scrypt v2 timing-safe check', async () => {
    const hashed = await hashPassword('Kampala@2026');
    assert.ok(hashed.startsWith('scrypt$v2$32768$8$1$'));
    assert.equal(needsPasswordRehash(hashed), false);
    assert.equal(needsPasswordRehash('scrypt$legacySalt$deadbeef'), true);
    assert.equal(await verifyPassword('Kampala@2026', hashed), true);
    assert.equal(await verifyPassword('WrongPassword1', hashed), false);
    assert.equal(await verifyPassword('Kampala@2026', 'malformed-hash'), false);
  });

  it('enforces minimum password strength (8+ chars, letter + number)', () => {
    assert.ok(validatePasswordStrength('short1'));
    assert.ok(validatePasswordStrength('onlyletters'));
    assert.ok(validatePasswordStrength('12345678'));
    assert.equal(validatePasswordStrength('Schule2026'), null);
  });

  it('signs and verifies HMAC session tokens and rejects tampered or expired tokens', () => {
    const token = signSessionToken({
      userId: 42,
      uid: 'usr-42',
      staffId: 'KHS-TCH-001',
      email: 'teacher@khs.ac.ug',
      name: 'Teacher One',
      globalRole: 'school_user',
      schoolId: 'school-1',
      role: 'teacher',
      schoolRole: 'teacher',
    });

    const verified = verifySessionToken(token);
    assert.ok(verified);
    assert.equal(verified.schoolId, 'school-1');
    assert.equal(verified.staffId, 'KHS-TCH-001');

    // Tamper signature
    const tampered = `${token.slice(0, -3)}XYZ`;
    assert.equal(verifySessionToken(tampered), null);

    // Expired token
    const expired = signSessionToken(
      {
        uid: 'usr-42',
        email: 'teacher@khs.ac.ug',
        name: 'Teacher One',
        globalRole: 'school_user',
        schoolId: 'school-1',
        role: 'teacher',
        schoolRole: 'teacher',
      },
      -1000
    );
    assert.equal(verifySessionToken(expired), null);
  });

  it('fails fast in production when SESSION_SECRET is missing or shorter than 32 characters', () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevTestMode = process.env.TEST_MODE;
    const prevSessionSecret = process.env.SESSION_SECRET;
    const prevPreviousSecret = process.env.SESSION_SECRET_PREVIOUS;
    const prevKService = process.env.K_SERVICE;
    const prevSqlHost = process.env.SQL_HOST;

    process.env.NODE_ENV = 'production';
    delete process.env.TEST_MODE;
    delete process.env.SESSION_SECRET;
    delete process.env.SESSION_SECRET_PREVIOUS;
    delete process.env.K_SERVICE;
    clearRuntimeSessionSecret();

    try {
      // Standard self-hosted production ignores DB runtime fallback and fails fast
      setRuntimeSessionSecret('c9e17a4d8f2049b3926b8c4a17d5f0e3a8124b9c0d6e7f12');
      assert.throws(() => assertProductionSecrets(), /at least 32 characters/i);
      assert.throws(
        () =>
          signSessionToken({
            userId: 1,
            uid: 'env:super_admin:superadmin@schuleflow.ac.ug',
            email: 'superadmin@schuleflow.ac.ug',
            name: 'Platform Super Admin',
            globalRole: 'super_admin',
            schoolId: null,
            role: 'school_admin',
            schoolRole: 'school_admin',
          }),
        /SESSION_SECRET/i
      );

      // Managed Cloud Run + Cloud SQL allows >= 32 char DB-persisted secret when SESSION_SECRET is unset
      process.env.K_SERVICE = 'schuleflow';
      process.env.SQL_HOST = '/app/cloudsql/test-project:europe-west2:db';
      assert.throws(() => assertProductionSecrets(), /at least 32 characters/i);
      setRuntimeSessionSecret('c9e17a4d8f2049b3926b8c4a17d5f0e3a8124b9c0d6e7f12');
      assert.doesNotThrow(() => assertProductionSecrets());

      // Too short explicit SESSION_SECRET (< 32 chars) without hardened DB binding still fails fast
      process.env.SESSION_SECRET = 'too-short-secret-31-characters!';
      assert.equal(process.env.SESSION_SECRET.length, 31);
      assert.throws(() => assertProductionSecrets(), /at least 32 characters/i);

      // Cloud Run hardened DB binding allows startup and produces >=32-char cryptographic tokens
      setRuntimeSessionSecret('f4a21d9c0b8e7345a1c2d3e4f5061728394a5b6c7d8e9f0123456789abcdef01', {
        hardenedFromShortEnv: true,
      });
      assert.doesNotThrow(() => assertProductionSecrets());
      const hardenedToken = signSessionToken({
        userId: 1,
        uid: 'env:super_admin:superadmin@schuleflow.ac.ug',
        email: 'superadmin@schuleflow.ac.ug',
        name: 'Platform Super Admin',
        globalRole: 'super_admin',
        schoolId: null,
        role: 'school_admin',
        schoolRole: 'school_admin',
      });
      assert.ok(verifySessionToken(hardenedToken));

      // Valid >= 32 char secret succeeds
      process.env.SESSION_SECRET = 'prod-secret-key-at-least-32-chars-long-001';
      assert.doesNotThrow(() => assertProductionSecrets());
      const token = signSessionToken({
        userId: 1,
        uid: 'env:super_admin:superadmin@schuleflow.ac.ug',
        email: 'superadmin@schuleflow.ac.ug',
        name: 'Platform Super Admin',
        globalRole: 'super_admin',
        schoolId: null,
        role: 'school_admin',
        schoolRole: 'school_admin',
      });
      const verified = verifySessionToken(token);
      assert.ok(verified);
      assert.equal(verified.globalRole, 'super_admin');
    } finally {
      clearRuntimeSessionSecret();
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevTestMode === undefined) delete process.env.TEST_MODE;
      else process.env.TEST_MODE = prevTestMode;
      if (prevSessionSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = prevSessionSecret;
      if (prevPreviousSecret === undefined) delete process.env.SESSION_SECRET_PREVIOUS;
      else process.env.SESSION_SECRET_PREVIOUS = prevPreviousSecret;
      if (prevKService === undefined) delete process.env.K_SERVICE;
      else process.env.K_SERVICE = prevKService;
      if (prevSqlHost === undefined) delete process.env.SQL_HOST;
      else process.env.SQL_HOST = prevSqlHost;
    }
  });

  it('derives distinct HKDF purpose subkeys and supports SESSION_SECRET_PREVIOUS key rotation', () => {
    const prevSecret = process.env.SESSION_SECRET;
    const prevPrevious = process.env.SESSION_SECRET_PREVIOUS;
    const oldSecret = 'old-master-secret-key-at-least-32-chars-01';
    const newSecret = 'new-master-secret-key-at-least-32-chars-02';

    try {
      const kSess = derivePurposeKey(oldSecret, HKDF_INFO_SESSION);
      const kRec = derivePurposeKey(oldSecret, HKDF_INFO_RECOVERY_REPORT);
      const kEnv = derivePurposeKey(oldSecret, HKDF_INFO_ENVELOPE);
      assert.equal(kSess.length, 32);
      assert.notEqual(kSess.toString('hex'), kRec.toString('hex'));
      assert.notEqual(kSess.toString('hex'), kEnv.toString('hex'));
      assert.notEqual(kRec.toString('hex'), kEnv.toString('hex'));

      // Sign & seal under oldSecret
      process.env.SESSION_SECRET = oldSecret;
      delete process.env.SESSION_SECRET_PREVIOUS;

      const oldSession = signSessionToken({
        uid: 'usr-rot-1',
        email: 'rot@khs.ac.ug',
        name: 'Rotation User',
        globalRole: 'school_user',
        schoolId: 'school-1',
        role: 'teacher',
        schoolRole: 'teacher',
      });
      const oldReport = signReportVerifyToken({
        sid: 'school-1',
        eid: 'ex-1',
        cid: 'cls-1',
        stu: 'stu-1',
      });
      const oldSealed = sealSecretToken('opaque-qr-secret-value');

      // Rotate to newSecret while keeping oldSecret in SESSION_SECRET_PREVIOUS
      process.env.SESSION_SECRET = newSecret;
      process.env.SESSION_SECRET_PREVIOUS = oldSecret;

      assert.equal(verifySessionToken(oldSession)?.uid, 'usr-rot-1');
      assert.equal(verifyReportVerifyToken(oldReport)?.stu, 'stu-1');
      assert.equal(unsealSecretToken(oldSealed), 'opaque-qr-secret-value');

      // Newly issued tokens are signed strictly with newSecret (still valid after PREVIOUS is removed)
      const newSession = signSessionToken({
        uid: 'usr-rot-2',
        email: 'rot2@khs.ac.ug',
        name: 'Rotation User 2',
        globalRole: 'school_user',
        schoolId: 'school-1',
        role: 'teacher',
        schoolRole: 'teacher',
      });
      delete process.env.SESSION_SECRET_PREVIOUS;
      assert.equal(verifySessionToken(newSession)?.uid, 'usr-rot-2');
      assert.equal(verifySessionToken(oldSession), null);
      assert.equal(unsealSecretToken(oldSealed), null);
    } finally {
      if (prevSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = prevSecret;
      if (prevPrevious === undefined) delete process.env.SESSION_SECRET_PREVIOUS;
      else process.env.SESSION_SECRET_PREVIOUS = prevPrevious;
    }
  });

  it('generates globally unique school codes, short (<4 char) Staff IDs, and Student IDs', () => {
    assert.equal(extractSchoolInitials('Kampala Horizon High School'), 'KHHS');
    assert.equal(extractSchoolInitials('Kampala High School'), 'KHS');

    const code = generateNextSchoolCode('Kampala High School', ['KHS-101', 'SMCM-102']);
    assert.equal(code, 'KHS-103');

    const staffId = generateNextStaffId('Kampala High School', ['001', '002']);
    assert.equal(staffId, '003');
    assert.ok(staffId.length < 4);

    // Also increments cleanly past any remaining legacy prefixes
    assert.equal(generateNextStaffId('Kampala High School', ['KHS-TCH-001', '002']), '003');

    assert.equal(normalizeShortStaffIdCandidate('1'), '001');
    assert.equal(normalizeShortStaffIdCandidate('07'), '007');
    assert.equal(normalizeShortStaffIdCandidate('007'), '007');
    assert.equal(normalizeShortStaffIdCandidate('1000'), null);

    const studentId = generateNextStudentId('KHS', ['KHS-STD-001'], true);
    assert.equal(studentId, 'KHS-STD-002');
  });
});

describe('Zod Schema Validation (Optional Streams & Concurrency Versioning)', () => {
  it('accepts classes both with and without optional streams', () => {
    const noStream = parseWithSchema(streamClassPayloadSchema, {
      cls: {
        id: 'cls-s1',
        gradeLevel: 'S.1',
        level: 'olevel',
      },
    });
    assert.equal(noStream.ok, true);
    if (noStream.ok) {
      assert.equal(noStream.data.cls.stream, undefined);
    }

    const withStream = parseWithSchema(streamClassPayloadSchema, {
      cls: {
        id: 'cls-s1-e',
        gradeLevel: 'S.1',
        stream: 'East',
        level: 'olevel',
      },
    });
    assert.equal(withStream.ok, true);
    if (withStream.ok) {
      assert.equal(withStream.data.cls.stream, 'East');
    }
  });

  it('validates login, marksheet version, and school onboarding inputs', () => {
    const badLogin = parseWithSchema(loginSchema, { identifier: '', password: '' });
    assert.equal(badLogin.ok, false);

    const unifiedLogin = parseWithSchema(loginSchema, {
      identifier: 'KHHS-TCH-001',
      password: 'Password123',
    });
    assert.equal(unifiedLogin.ok, true);

    const goodSheet = parseWithSchema(marksheetSchema, {
      id: 'ms-1',
      examId: 'ex-1',
      classId: 'cls-1',
      subjectId: 'sub-1',
      status: 'draft',
      version: 2,
      entries: { 'stu-1': { u1: '3', eot: '70' } },
      lastModified: new Date().toISOString(),
    });
    assert.equal(goodSheet.ok, true);

    const badOnboard = parseWithSchema(onboardSchoolSchema, {
      name: 'A',
      subdomain: 'khs',
      email: 'not-an-email',
      adminName: 'Admin',
      adminEmail: 'admin@school.ac.ug',
    });
    assert.equal(badOnboard.ok, false);
  });
});

describe('PostgreSQL-Backed Rate Limiter & Recovery JTI Replay Guard', () => {
  beforeEach(async () => {
    await resetRateLimitBuckets();
    delete process.env.DISABLE_RATE_LIMIT;
  });

  after(async () => {
    await closeDbPool();
  });

  it('blocks requests with HTTP 429 once maxAttempts is exceeded and skips GET in apiMutationRateLimiter', async () => {
    const testApp = express();
    testApp.post(
      '/test-limit',
      createRateLimiter({
        name: 'unit_test_limit',
        windowMs: 60_000,
        maxAttempts: 2,
        message: 'Too many test requests.',
      }),
      (_req, res) => {
        res.json({ ok: true });
      }
    );
    testApp.use('/mut-only', apiMutationRateLimiter, (_req, res) => {
      res.json({ ok: true });
    });

    const server = http.createServer(testApp);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    try {
      const r1 = await fetch(`http://127.0.0.1:${port}/test-limit`, { method: 'POST' });
      const r2 = await fetch(`http://127.0.0.1:${port}/test-limit`, { method: 'POST' });
      const r3 = await fetch(`http://127.0.0.1:${port}/test-limit`, { method: 'POST' });

      assert.equal(r1.status, 200);
      assert.equal(r2.status, 200);
      assert.equal(r3.status, 429);

      // GET requests bypass apiMutationRateLimiter without consuming quota
      const g1 = await fetch(`http://127.0.0.1:${port}/mut-only`, { method: 'GET' });
      const g2 = await fetch(`http://127.0.0.1:${port}/mut-only`, { method: 'GET' });
      assert.equal(g1.status, 200);
      assert.equal(g2.status, 200);
      const afterGetBuckets = await db
        .select()
        .from(rateLimitBuckets)
        .where(like(rateLimitBuckets.bucketKey, 'api_mutation:%'));
      assert.equal(afterGetBuckets.length, 0);

      const p1 = await fetch(`http://127.0.0.1:${port}/mut-only`, { method: 'POST' });
      assert.equal(p1.status, 200);
      const afterPostBuckets = await db
        .select()
        .from(rateLimitBuckets)
        .where(like(rateLimitBuckets.bucketKey, 'api_mutation:%'));
      assert.equal(afterPostBuckets.length, 1);
      assert.equal(afterPostBuckets[0]?.count, 1);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('persists consumed recovery token JTIs in PostgreSQL to reject replay attacks', async () => {
    const recoveryToken = signRecoveryToken({
      email: 'replay-check@schuleflow.ac.ug',
      schoolId: null,
      purpose: 'password_reset',
      lookupMethod: 'identifier',
    });

    const firstVerify = await verifyRecoveryToken(recoveryToken, 'password_reset');
    assert.ok(firstVerify);

    const firstConsume = await consumeRecoveryTokenJti(firstVerify.jti, firstVerify.exp);
    assert.equal(firstConsume, true);

    // Second consume on same JTI hits PostgreSQL UNIQUE constraint -> false
    const replayConsume = await consumeRecoveryTokenJti(firstVerify.jti, firstVerify.exp);
    assert.equal(replayConsume, false);

    // verifyRecoveryToken now sees the consumed JTI in DB -> null
    const afterVerify = await verifyRecoveryToken(recoveryToken, 'password_reset');
    assert.equal(afterVerify, null);
  });
});
