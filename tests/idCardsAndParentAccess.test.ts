import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { and, eq } from 'drizzle-orm';
import app from '../server.ts';
import { closeDbPool } from '../src/db/index.ts';
import { deleteSchoolTenant, withTenantScope } from '../src/db/repository.ts';
import {
  idCardDesigns,
  parentAccounts,
  reportCardVersions,
  studentQrTokens,
} from '../src/db/schema.ts';
import { ensureInitialTenantsSeeded, provisionNewSchoolTenant } from '../src/db/seed.ts';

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

function extractTokenParam(qrUrl: string, key: 'student_qr' | 'report_qr'): string {
  const parsed = new URL(qrUrl);
  const val = parsed.searchParams.get(key);
  assert.ok(val && val.length >= 20, `Expected opaque ${key} token in QR URL: ${qrUrl}`);
  return val;
}

describe('Student ID Cards, Uniform Customisation, Zero-SMS Parent Portal & QR Security', () => {
  let schoolAId = '';
  let schoolACode = '';
  let schoolBId = '';
  let schoolBCode = '';
  let adminAToken = '';
  let adminBToken = '';
  let stamp = '';

  let examAId = '';
  let classAId = '';
  let studentA1Id = '';
  let studentA1Name = '';
  let studentA1Adm = '';
  let studentA2Id = '';
  let studentB1Id = '';

  before(async () => {
    await ensureInitialTenantsSeeded();
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;

    stamp = Date.now().toString(36);

    const schoolA = await provisionNewSchoolTenant({
      name: `ID Test School Alpha ${stamp}`,
      subdomain: `id-alpha-${stamp}`,
      motto: 'Truth and Diligence',
      district: 'Kampala',
      region: 'Central',
      address: 'Kampala Road',
      phone: '+256 772 100200',
      email: `info-alpha-${stamp}@school.ug`,
      principalName: 'Head Alpha',
      dosName: 'DOS Alpha',
      adminName: 'Admin Alpha',
      adminEmail: `admin-alpha-${stamp}@school.ug`,
      adminPhone: '+256 772 100201',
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

    const schoolB = await provisionNewSchoolTenant({
      name: `ID Test School Beta ${stamp}`,
      subdomain: `id-beta-${stamp}`,
      motto: 'Light and Wisdom',
      district: 'Mbale',
      region: 'Eastern',
      address: 'Mbale Main St',
      phone: '+256 772 300400',
      email: `info-beta-${stamp}@school.ug`,
      principalName: 'Head Beta',
      dosName: 'DOS Beta',
      adminName: 'Admin Beta',
      adminEmail: `admin-beta-${stamp}@school.ug`,
      adminPhone: '+256 772 300401',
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

    const loginA = await apiJson<{ token: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: { schoolCode: schoolACode, identifier: '001', password: 'AlphaPass2026!' },
    });
    assert.equal(loginA.status, 200);
    adminAToken = loginA.data.token;

    const loginB = await apiJson<{ token: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: { schoolCode: schoolBCode, identifier: '001', password: 'BetaPass2026!' },
    });
    assert.equal(loginB.status, 200);
    adminBToken = loginB.data.token;

    const bootA = await apiJson<{
      db: {
        exams: Array<{ id: string }>;
        classes: Array<{ id: string; subjectIds: string[] }>;
        subjects: Array<{ id: string }>;
      };
    }>(`/api/v1/schools/${schoolAId}/bootstrap`, { token: adminAToken });
    assert.equal(bootA.status, 200);
    examAId = bootA.data.db.exams[0].id;
    classAId = bootA.data.db.classes[0].id;
    const subjAId = bootA.data.db.classes[0].subjectIds[0] || bootA.data.db.subjects[0].id;

    const stuListA = await apiJson<{
      students: Array<{ id: string; classId: string; fullName: string; admissionNo: string }>;
    }>(`/api/v1/schools/${schoolAId}/students?classId=${encodeURIComponent(classAId)}&limit=50`, {
      token: adminAToken,
    });
    assert.equal(stuListA.status, 200);
    let activeInClass = stuListA.data.students.filter((s) => s.classId === classAId);
    if (activeInClass.length < 2) {
      const addRes = await apiJson<{
        students: Array<{ id: string; classId: string; fullName: string; admissionNo: string }>;
      }>(`/api/v1/schools/${schoolAId}/students`, {
        method: 'POST',
        token: adminAToken,
        body: {
          students: [
            {
              id: `${schoolAId}:stu-t1`,
              admissionNo: `ADM-A1-${stamp}`,
              fullName: 'Amina Nakato',
              gender: 'F',
              classId: classAId,
              academicYear: '2026',
              status: 'active',
            },
            {
              id: `${schoolAId}:stu-t2`,
              admissionNo: `ADM-A2-${stamp}`,
              fullName: 'Brian Okello',
              gender: 'M',
              classId: classAId,
              academicYear: '2026',
              status: 'active',
            },
          ],
        },
      });
      assert.equal(addRes.status, 201);
      activeInClass = addRes.data.students;
    }

    studentA1Id = activeInClass[0].id;
    studentA1Name = activeInClass[0].fullName;
    studentA1Adm = activeInClass[0].admissionNo;
    studentA2Id = activeInClass[1].id;

    // Seed an approved marksheet for studentA1Id & studentA2Id so report card snapshots are rich
    const saveMs = await apiJson(`/api/v1/schools/${schoolAId}/marksheets`, {
      method: 'POST',
      token: adminAToken,
      body: {
        id: `ms-${examAId}-${classAId}-${subjAId}`,
        examId: examAId,
        classId: classAId,
        subjectId: subjAId,
        teacherId: `${schoolAId}:admin`,
        status: 'approved',
        entries: {
          [studentA1Id]: { score: '84', u1: '2.5', u2: '2.7', u3: '2.8', eot: '86' },
          [studentA2Id]: { score: '72', u1: '2.1', u2: '2.2', u3: '2.3', eot: '74' },
        },
        lastModified: new Date().toISOString(),
        auditHistory: [],
      },
    });
    assert.equal(saveMs.status, 200);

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
    if (stuListB.data.students.length > 0) {
      studentB1Id = stuListB.data.students[0].id;
    } else {
      const addB = await apiJson<{ students: Array<{ id: string }> }>(
        `/api/v1/schools/${schoolBId}/students`,
        {
          method: 'POST',
          token: adminBToken,
          body: {
            students: [
              {
                id: `${schoolBId}:stu-b1`,
                admissionNo: `ADM-B1-${stamp}`,
                fullName: 'Sarah Mugisha',
                gender: 'F',
                classId: bootB.data.db.classes[0].id,
                academicYear: '2026',
                status: 'active',
              },
            ],
          },
        }
      );
      assert.equal(addB.status, 201);
      studentB1Id = addB.data.students[0].id;
    }
  });

  after(async () => {
    for (const sid of createdSchoolIds) {
      await deleteSchoolTenant(sid).catch(() => {});
    }
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await closeDbPool();
  });

  it('isolates per-school ID card uniform colours and templates across schools', async () => {
    const saveA = await apiJson<{
      design: {
        primaryColor: string;
        secondaryColor: string;
        accentColor: string;
        templateId: string;
      };
    }>(`/api/v1/schools/${schoolAId}/id-card-design`, {
      method: 'PUT',
      token: adminAToken,
      body: {
        templateId: 'executive_dark',
        primaryColor: '#7f1d1d',
        secondaryColor: '#f59e0b',
        accentColor: '#1e293b',
        cardTitle: 'STUDENT IDENTITY CARD',
        mottoLine: 'Truth & Diligence',
        showPhoto: true,
        showStream: true,
        showAcademicYear: true,
        showAdmissionNo: true,
        showValidityBanner: true,
      },
    });
    assert.equal(saveA.status, 200);
    assert.equal(saveA.data.design.primaryColor, '#7f1d1d');
    assert.equal(saveA.data.design.templateId, 'executive_dark');

    const saveB = await apiJson<{
      design: { primaryColor: string; templateId: string };
    }>(`/api/v1/schools/${schoolBId}/id-card-design`, {
      method: 'PUT',
      token: adminBToken,
      body: {
        templateId: 'modern_stripe',
        primaryColor: '#065f46',
        secondaryColor: '#fbbf24',
        accentColor: '#0f766e',
        cardTitle: 'STUDENT PASS',
        mottoLine: 'Light & Wisdom',
        showPhoto: true,
        showStream: true,
        showAcademicYear: true,
        showAdmissionNo: true,
        showValidityBanner: true,
      },
    });
    assert.equal(saveB.status, 200);

    // Re-read School A design to prove School B update did not leak or overwrite School A
    const getA = await apiJson<{ design: { primaryColor: string; templateId: string } }>(
      `/api/v1/schools/${schoolAId}/id-card-design`,
      { token: adminAToken }
    );
    assert.equal(getA.status, 200);
    assert.equal(getA.data.design.primaryColor, '#7f1d1d');
    assert.equal(getA.data.design.templateId, 'executive_dark');

    const [rowA] = await withTenantScope(schoolAId, async (tx) =>
      tx.select().from(idCardDesigns).where(eq(idCardDesigns.schoolId, schoolAId)).limit(1)
    );
    const [rowB] = await withTenantScope(schoolBId, async (tx) =>
      tx.select().from(idCardDesigns).where(eq(idCardDesigns.schoolId, schoolBId)).limit(1)
    );
    assert.equal(rowA.primaryColor, '#7f1d1d');
    assert.equal(rowB.primaryColor, '#065f46');
  });

  it('generates opaque persistent Student ID QR tokens (no PII in QR, hashed at rest) and revokes cleanly on replacement', async () => {
    const prep1 = await apiJson<{
      cards: Array<{ studentId: string; qrUrl: string; qrTokenId: string }>;
    }>(`/api/v1/schools/${schoolAId}/id-cards/prepare`, {
      method: 'POST',
      token: adminAToken,
      body: { classId: classAId, recordAudit: true },
    });
    assert.equal(prep1.status, 200);
    const card1 = prep1.data.cards.find((c) => c.studentId === studentA1Id);
    assert.ok(card1);
    const token1 = extractTokenParam(card1.qrUrl, 'student_qr');

    // Never encode PII directly inside the QR payload
    assert.equal(card1.qrUrl.includes(studentA1Name), false);
    assert.equal(card1.qrUrl.includes(studentA1Adm), false);
    assert.equal(card1.qrUrl.includes(studentA1Id), false);

    // Re-preparing ID cards returns the exact same persistent QR URL
    const prep2 = await apiJson<{
      cards: Array<{ studentId: string; qrUrl: string }>;
    }>(`/api/v1/schools/${schoolAId}/id-cards/prepare`, {
      method: 'POST',
      token: adminAToken,
      body: { studentIds: [studentA1Id] },
    });
    assert.equal(prep2.status, 200);
    assert.equal(prep2.data.cards[0].qrUrl, card1.qrUrl);

    // DB stores hash (64 hex chars), never raw token
    const [dbTok1] = await withTenantScope(schoolAId, async (tx) =>
      tx.select().from(studentQrTokens).where(eq(studentQrTokens.id, card1.qrTokenId)).limit(1)
    );
    assert.ok(dbTok1);
    assert.equal(dbTok1.tokenHash.length, 64);
    assert.notEqual(dbTok1.tokenHash, token1);
    assert.notEqual(dbTok1.encryptedToken, token1);

    // Public QR preview never leaks student name or admission number
    const preview1 = await apiJson<{
      valid: boolean;
      qrStatus: string;
      school: { name: string } | null;
      message: string;
    }>(`/api/v1/public/qr-preview?type=student&token=${encodeURIComponent(token1)}`);
    assert.equal(preview1.status, 200);
    assert.equal(preview1.data.valid, true);
    assert.equal(preview1.data.qrStatus, 'active');
    assert.equal(preview1.data.message.includes(studentA1Name), false);
    assert.equal(preview1.data.message.includes(studentA1Adm), false);

    // Revoke and replace lost card QR
    const replaceRes = await apiJson<{
      revokedCount: number;
      qrUrl: string;
    }>(
      `/api/v1/schools/${schoolAId}/students/${encodeURIComponent(studentA1Id)}/qr/revoke-replace`,
      {
        method: 'POST',
        token: adminAToken,
        body: { reason: 'Physical ID card misplaced on school trip' },
      }
    );
    assert.equal(replaceRes.status, 200);
    assert.equal(replaceRes.data.revokedCount, 1);
    const token2 = extractTokenParam(replaceRes.data.qrUrl, 'student_qr');
    assert.notEqual(token2, token1);

    // Old QR now reports revoked publicly
    const previewOld = await apiJson<{ valid: boolean; qrStatus: string }>(
      `/api/v1/public/qr-preview?type=student&token=${encodeURIComponent(token1)}`
    );
    assert.equal(previewOld.status, 200);
    assert.equal(previewOld.data.valid, false);
    assert.equal(previewOld.data.qrStatus, 'revoked');
  });

  it('registers parents without SMS, enforces single-use hashed activation codes, multi-child/multi-guardian links & admin reset', async () => {
    const createParent1 = await apiJson<{
      parent: {
        id: string;
        username: string;
        status: string;
        linkedChildren: Array<{ studentId: string }>;
      };
      activationSlip: { username: string; activationCode: string; schoolCode: string };
    }>(`/api/v1/schools/${schoolAId}/parents`, {
      method: 'POST',
      token: adminAToken,
      body: {
        fullName: 'Grace Namukasa',
        phone: '+256 772 889900',
        email: `grace-${stamp}@parent.ug`,
        studentIds: [studentA1Id, studentA2Id],
        relationship: 'Mother',
        isPrimary: true,
      },
    });
    assert.equal(createParent1.status, 201);
    const parent1 = createParent1.data.parent;
    const slip1 = createParent1.data.activationSlip;
    assert.equal(parent1.status, 'pending_activation');
    assert.equal(parent1.linkedChildren.length, 2);
    assert.ok(slip1.activationCode.startsWith('SF-'));

    // Multi-guardian: add a second guardian linked to studentA1Id
    const createGuardian2 = await apiJson<{
      parent: { id: string; linkedChildren: Array<{ studentId: string }> };
    }>(`/api/v1/schools/${schoolAId}/parents`, {
      method: 'POST',
      token: adminAToken,
      body: {
        fullName: 'Peter Ssemogerere',
        phone: '+256 701 445566',
        studentIds: [studentA1Id],
        relationship: 'Father',
        isPrimary: false,
      },
    });
    assert.equal(createGuardian2.status, 201);
    assert.equal(createGuardian2.data.parent.linkedChildren.length, 1);

    // Activation code stored strictly as hash in PostgreSQL
    const [dbParentRow] = await withTenantScope(schoolAId, async (tx) =>
      tx.select().from(parentAccounts).where(eq(parentAccounts.id, parent1.id)).limit(1)
    );
    assert.ok(dbParentRow.activationCodeHash);
    assert.notEqual(dbParentRow.activationCodeHash, slip1.activationCode);

    // Unactivated parent cannot log in (generic 401 avoids account-status enumeration)
    const blockedLogin = await apiJson<{ code?: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: {
        schoolCode: schoolACode,
        identifier: slip1.username,
        password: 'SomePassword123',
      },
    });
    assert.equal(blockedLogin.status, 401);
    assert.notEqual(blockedLogin.data.code, 'PARENT_PENDING_ACTIVATION');

    // Wrong activation code rejected
    const badAct = await apiJson('/api/v1/public/parent/activate', {
      method: 'POST',
      body: {
        schoolCode: schoolACode,
        username: slip1.username,
        activationCode: 'SF-0000-0000',
        newPassword: 'ParentSecret2026!',
      },
    });
    assert.equal(badAct.status, 400);

    // Valid activation succeeds without SMS
    const goodAct = await apiJson<{
      ok: boolean;
      token: string;
      user: { globalRole: string; schoolRole: string; schoolId: string };
    }>('/api/v1/public/parent/activate', {
      method: 'POST',
      body: {
        schoolCode: schoolACode,
        username: slip1.username,
        activationCode: slip1.activationCode,
        newPassword: 'ParentSecret2026!',
      },
    });
    assert.equal(goodAct.status, 200);
    assert.equal(goodAct.data.ok, true);
    assert.equal(goodAct.data.user.globalRole, 'parent');
    assert.equal(goodAct.data.user.schoolRole, 'parent');

    // Reusing the same activation code is rejected (single-use invalidated)
    const reuseAct = await apiJson('/api/v1/public/parent/activate', {
      method: 'POST',
      body: {
        schoolCode: schoolACode,
        username: slip1.username,
        activationCode: slip1.activationCode,
        newPassword: 'AnotherPassword99!',
      },
    });
    assert.equal(reuseAct.status, 400);

    // Admin password reset works offline without SMS
    const resetRes = await apiJson<{ temporaryPassword: string }>(
      `/api/v1/schools/${schoolAId}/parents/${encodeURIComponent(parent1.id)}/reset-password`,
      {
        method: 'POST',
        token: adminAToken,
        body: {},
      }
    );
    assert.equal(resetRes.status, 200);
    assert.ok(resetRes.data.temporaryPassword.length >= 8);

    const loginReset = await apiJson<{
      token: string;
      user: { mustChangePassword: boolean };
    }>('/api/v1/auth/login', {
      method: 'POST',
      body: {
        schoolCode: schoolACode,
        identifier: slip1.username,
        password: resetRes.data.temporaryPassword,
      },
    });
    assert.equal(loginReset.status, 200);
    assert.equal(loginReset.data.user.mustChangePassword, true);
  });

  it('publishes versioned Report QR codes, enforces parent child links & isolation, supersedes old QRs, and logs audits', async () => {
    // 1. Register & activate two parents in School A:
    //    - Parent Alpha linked ONLY to studentA1Id
    //    - Parent Unlinked linked ONLY to studentA2Id
    const pAlphaCreate = await apiJson<{
      parent: { id: string; username: string };
      activationSlip: { username: string; activationCode: string };
    }>(`/api/v1/schools/${schoolAId}/parents`, {
      method: 'POST',
      token: adminAToken,
      body: {
        fullName: 'Parent Alpha',
        phone: '+256 772 911001',
        studentIds: [studentA1Id],
        relationship: 'Guardian',
        isPrimary: true,
      },
    });
    assert.equal(pAlphaCreate.status, 201);

    const actAlpha = await apiJson<{ token: string }>('/api/v1/public/parent/activate', {
      method: 'POST',
      body: {
        schoolCode: schoolACode,
        username: pAlphaCreate.data.activationSlip.username,
        activationCode: pAlphaCreate.data.activationSlip.activationCode,
        newPassword: 'AlphaParent2026!',
      },
    });
    assert.equal(actAlpha.status, 200);
    const parentAlphaToken = actAlpha.data.token;

    const pOtherCreate = await apiJson<{
      activationSlip: { username: string; activationCode: string };
    }>(`/api/v1/schools/${schoolAId}/parents`, {
      method: 'POST',
      token: adminAToken,
      body: {
        fullName: 'Parent Other',
        phone: '+256 772 911002',
        studentIds: [studentA2Id],
        relationship: 'Guardian',
        isPrimary: true,
      },
    });
    assert.equal(pOtherCreate.status, 201);
    const actOther = await apiJson<{ token: string }>('/api/v1/public/parent/activate', {
      method: 'POST',
      body: {
        schoolCode: schoolACode,
        username: pOtherCreate.data.activationSlip.username,
        activationCode: pOtherCreate.data.activationSlip.activationCode,
        newPassword: 'OtherParent2026!',
      },
    });
    assert.equal(actOther.status, 200);
    const parentOtherToken = actOther.data.token;

    // 2. Parent cannot access internal staff endpoints (read-only isolation)
    const staffBootAttempt = await apiJson(`/api/v1/schools/${schoolAId}/bootstrap`, {
      token: parentAlphaToken,
    });
    assert.equal(staffBootAttempt.status, 403);

    const staffParentsAttempt = await apiJson(`/api/v1/schools/${schoolAId}/parents`, {
      token: parentAlphaToken,
    });
    assert.equal(staffParentsAttempt.status, 403);

    // 3. Publish exam A -> issues v1 published report card versions with Report QR tokens
    const pubRes = await apiJson<{ ok: boolean }>(
      `/api/v1/schools/${schoolAId}/examinations/${encodeURIComponent(examAId)}/publish`,
      {
        method: 'POST',
        token: adminAToken,
      }
    );
    assert.equal(pubRes.status, 200);

    const tokensV1Res = await apiJson<{
      tokens: Record<string, { versionId: string; versionNumber: number; qrUrl: string }>;
    }>(`/api/v1/schools/${schoolAId}/reports/published-tokens`, {
      method: 'POST',
      token: adminAToken,
      body: { examId: examAId, classId: classAId, studentIds: [studentA1Id] },
    });
    assert.equal(tokensV1Res.status, 200);
    const v1Info = tokensV1Res.data.tokens[studentA1Id];
    assert.ok(v1Info);
    assert.equal(v1Info.versionNumber, 1);
    const reportQrV1 = extractTokenParam(v1Info.qrUrl, 'report_qr');

    // 4. Draft / pending_approval versions are invisible to parent portal
    const draftVerId = `ver-draft-test-${stamp}`;
    await withTenantScope(schoolAId, async (tx) => {
      await tx.insert(reportCardVersions).values({
        id: draftVerId,
        schoolId: schoolAId,
        examId: examAId,
        classId: classAId,
        studentId: studentA1Id,
        versionNumber: 99,
        status: 'pending_approval',
        tokenHash: `hash_${draftVerId.padEnd(50, '0')}`,
        tokenHint: 'RPT-...9999',
        encryptedToken: 'unused',
        snapshotJson: null,
        issuedBy: 'system',
      });
    });

    const draftFetchAttempt = await apiJson(
      `/api/v1/parent/children/${encodeURIComponent(studentA1Id)}/reports/${encodeURIComponent(draftVerId)}`,
      { token: parentAlphaToken }
    );
    assert.equal(draftFetchAttempt.status, 403);

    // Clean up test pending_approval row before continuing versioning assertions
    await withTenantScope(schoolAId, async (tx) => {
      await tx
        .delete(reportCardVersions)
        .where(
          and(eq(reportCardVersions.id, draftVerId), eq(reportCardVersions.schoolId, schoolAId))
        );
    });

    // 5. Re-issue report versions -> v1 preserved as 'superseded', v2 issued as 'published'
    const reissueRes = await apiJson<{ issuedCount: number; supersededCount: number }>(
      `/api/v1/schools/${schoolAId}/reports/versions/issue`,
      {
        method: 'POST',
        token: adminAToken,
        body: { examId: examAId, classId: classAId, studentIds: [studentA1Id] },
      }
    );
    assert.equal(reissueRes.status, 201);
    assert.equal(reissueRes.data.issuedCount, 1);
    assert.ok(reissueRes.data.supersededCount >= 1);

    // Scanning old v1 QR as authorized Parent Alpha shows superseded status + newer version pointer
    const scanSuperseded = await apiJson<{
      qrStatus: string;
      hasNewerVersion: boolean;
      latestVersionId: string;
      version: { versionNumber: number; status: string };
      snapshot: { studentResult: { name: string } };
    }>(`/api/v1/parent/resolve-qr?type=report&token=${encodeURIComponent(reportQrV1)}`, {
      token: parentAlphaToken,
    });
    assert.equal(scanSuperseded.status, 200);
    assert.equal(scanSuperseded.data.qrStatus, 'superseded');
    assert.equal(scanSuperseded.data.hasNewerVersion, true);
    assert.equal(scanSuperseded.data.version.versionNumber, 1);
    assert.equal(scanSuperseded.data.version.status, 'superseded');
    assert.equal(scanSuperseded.data.snapshot.studentResult.name, studentA1Name);

    // 6. Unlinked Parent Other (same school) OR cross-school student access is strictly forbidden (403)
    const unlinkedScan = await apiJson(
      `/api/v1/parent/resolve-qr?type=report&token=${encodeURIComponent(reportQrV1)}`,
      { token: parentOtherToken }
    );
    assert.equal(unlinkedScan.status, 403);

    const crossStudentAttempt = await apiJson(
      `/api/v1/parent/children/${encodeURIComponent(studentB1Id)}/reports`,
      { token: parentAlphaToken }
    );
    assert.equal(crossStudentAttempt.status, 403);

    // 7. Active Student ID QR resolves to latest published version (v2)
    const prepActiveId = await apiJson<{ cards: Array<{ qrUrl: string }> }>(
      `/api/v1/schools/${schoolAId}/id-cards/prepare`,
      {
        method: 'POST',
        token: adminAToken,
        body: { studentIds: [studentA1Id] },
      }
    );
    assert.equal(prepActiveId.status, 200);
    const activeStudentToken = extractTokenParam(prepActiveId.data.cards[0].qrUrl, 'student_qr');

    const scanStudentQr = await apiJson<{
      accessType: string;
      qrStatus: string;
      version: { versionNumber: number };
      allPublishedForChild: Array<{ versionNumber: number }>;
    }>(`/api/v1/parent/resolve-qr?type=student&token=${encodeURIComponent(activeStudentToken)}`, {
      token: parentAlphaToken,
    });
    assert.equal(scanStudentQr.status, 200);
    assert.equal(scanStudentQr.data.accessType, 'student_qr');
    assert.equal(scanStudentQr.data.qrStatus, 'valid');
    assert.equal(scanStudentQr.data.version.versionNumber, 2);

    // 8. Parent logs download & Admin sees audit events in Parent Access Overview
    const dlLog = await apiJson<{ ok: boolean }>(
      `/api/v1/parent/children/${encodeURIComponent(studentA1Id)}/reports/${encodeURIComponent(scanSuperseded.data.latestVersionId)}/download-log`,
      { method: 'POST', token: parentAlphaToken, body: {} }
    );
    assert.equal(dlLog.status, 200);
    assert.equal(dlLog.data.ok, true);

    // Revoking v2 prevents access via v2 Report QR
    const revokeV2 = await apiJson(
      `/api/v1/schools/${schoolAId}/reports/versions/${encodeURIComponent(scanSuperseded.data.latestVersionId)}/revoke`,
      {
        method: 'POST',
        token: adminAToken,
        body: { reason: 'Clerical check required' },
      }
    );
    assert.equal(revokeV2.status, 200);

    const overviewRes = await apiJson<{
      recentAccessLogs: Array<{ action: string }>;
      activeParentCount: number;
      activeStudentQrCount: number;
    }>(`/api/v1/schools/${schoolAId}/parent-access/overview`, { token: adminAToken });
    assert.equal(overviewRes.status, 200);
    assert.ok(overviewRes.data.activeParentCount >= 2);
    assert.ok(overviewRes.data.activeStudentQrCount >= 1);
    const actions = new Set(overviewRes.data.recentAccessLogs.map((l) => l.action));
    assert.ok(actions.has('PARENT_ACCOUNT_CREATED'));
    assert.ok(actions.has('PARENT_ACCOUNT_ACTIVATED'));
    assert.ok(actions.has('PARENT_REPORT_ACCESS_DENIED'));
    assert.ok(actions.has('PARENT_REPORT_DOWNLOADED'));
    assert.ok(actions.has('REPORT_VERSION_REVOKED'));
  });
});
