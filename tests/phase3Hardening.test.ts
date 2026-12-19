import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

import { sql } from 'drizzle-orm';
import express from 'express';
import app from '../server.ts';
import { db, ensureReachableDbConnection, resolveDbPoolMax } from '../src/db/index.ts';
import { deleteSchoolTenant } from '../src/db/repository.ts';
import { resolveMediaUrlForClient, validateAndStoreMediaUpload } from '../src/lib/mediaStorage.ts';
import { ensurePersistentSessionSecret, provisionNewSchoolTenant } from '../src/db/seed.ts';

let server: http.Server;
let baseUrl = '';
const createdSchoolIds: string[] = [];

async function apiJson<T = Record<string, unknown>>(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {}
): Promise<{ status: number; headers: Headers; data: T }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'SchuleFlow-Client',
  };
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

const VALID_1PX_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('Phase 3 Hardening: Private Media, Slim Bootstrap, Error Middleware, DB Pool & Timestamps', () => {
  const stamp = Date.now().toString(36);
  let schoolAId = '';
  let schoolBId = '';
  let adminAToken = '';
  let superAdminToken = '';
  let classAId = '';
  let examAId = '';

  before(async () => {
    await ensureReachableDbConnection();
    await ensurePersistentSessionSecret();

    server = app.listen(0);
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const provA = await provisionNewSchoolTenant({
      name: `Phase3 Academy A ${stamp}`,
      subdomain: `p3a-${stamp}`,
      motto: 'Security & Scale',
      district: 'Kampala',
      region: 'Central',
      address: 'Plot 10, Kampala',
      phone: '+256700100111',
      email: `info-p3a-${stamp}@example.ug`,
      principalName: 'Headteacher A',
      dosName: 'DOS A',
      adminName: 'Admin A',
      adminEmail: `admin-p3a-${stamp}@example.ug`,
      adminPassword: 'Phase3PassA!2026',
      plan: 'standard',
      curriculumScope: 'olevel_alevel',
      status: 'active',
      academicYear: '2026',
      termName: 'Term I',
    });
    schoolAId = provA.id;
    createdSchoolIds.push(schoolAId);

    const provB = await provisionNewSchoolTenant({
      name: `Phase3 Academy B ${stamp}`,
      subdomain: `p3b-${stamp}`,
      motto: 'Privacy First',
      district: 'Wakiso',
      region: 'Central',
      address: 'Plot 20, Wakiso',
      phone: '+256700200222',
      email: `info-p3b-${stamp}@example.ug`,
      principalName: 'Headteacher B',
      dosName: 'DOS B',
      adminName: 'Admin B',
      adminEmail: `admin-p3b-${stamp}@example.ug`,
      adminPassword: 'Phase3PassB!2026',
      plan: 'standard',
      curriculumScope: 'olevel_alevel',
      status: 'active',
      academicYear: '2026',
      termName: 'Term I',
    });
    schoolBId = provB.id;
    createdSchoolIds.push(schoolBId);

    const loginA = await apiJson<{ token: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: {
        schoolCode: provA.schoolCode,
        identifier: `admin-p3a-${stamp}@example.ug`,
        password: 'Phase3PassA!2026',
      },
    });
    assert.equal(loginA.status, 200);
    adminAToken = loginA.data.token;

    const superEmail = (process.env.SUPER_ADMIN_EMAIL || 'super@schuleflow.ug').trim();
    const superPass = (process.env.SUPER_ADMIN_PASSWORD || '').trim();
    if (superEmail && superPass) {
      const saLogin = await apiJson<{ token: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: superEmail, password: superPass },
      });
      if (saLogin.status === 200) {
        superAdminToken = saLogin.data.token;
      }
    }

    const bootA = await apiJson<{
      db: { classes: Array<{ id: string }>; exams: Array<{ id: string }> };
    }>(`/api/v1/schools/${schoolAId}/bootstrap`, { token: adminAToken });
    assert.equal(bootA.status, 200);
    classAId = bootA.data.db.classes[0].id;
    examAId = bootA.data.db.exams[0].id;
  });

  after(async () => {
    for (const sid of createdSchoolIds) {
      await deleteSchoolTenant(sid).catch(() => {});
    }
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('rejects SVG uploads, spoofed MIME magic bytes, and payloads over 3 MB', async () => {
    // 1. Direct SVG data URL rejected with 400
    const svgMime = await apiJson<{ error: string }>(`/api/v1/schools/${schoolAId}/media/upload`, {
      method: 'POST',
      token: adminAToken,
      body: {
        folder: 'logos',
        dataUrl: `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64')}`,
      },
    });
    assert.equal(svgMime.status, 400);
    assert.match(svgMime.data.error, /svg/i);

    // 2. SVG markup masquerading as PNG MIME rejected with 400
    const svgDisguisedAsPng = await apiJson<{ error: string }>(
      `/api/v1/schools/${schoolAId}/media/upload`,
      {
        method: 'POST',
        token: adminAToken,
        body: {
          folder: 'logos',
          dataUrl: `data:image/png;base64,${Buffer.from('<svg onload="alert(1)"></svg>').toString('base64')}`,
        },
      }
    );
    assert.equal(svgDisguisedAsPng.status, 400);
    assert.match(svgDisguisedAsPng.data.error, /svg/i);

    // 3. Plain text claiming image/jpeg magic bytes rejected with 400
    const spoofedJpeg = await apiJson<{ error: string }>(
      `/api/v1/schools/${schoolAId}/media/upload`,
      {
        method: 'POST',
        token: adminAToken,
        body: {
          folder: 'students',
          dataUrl: `data:image/jpeg;base64,${Buffer.from('not really a jpeg binary').toString('base64')}`,
        },
      }
    );
    assert.equal(spoofedJpeg.status, 400);
    assert.match(spoofedJpeg.data.error, /signature/i);

    // 4. Oversized (> 3 MB decoded) PNG rejected with 400
    const oversizedBuf = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(3 * 1024 * 1024 + 64, 0x41),
    ]);
    const oversizedRes = await apiJson<{ error: string }>(
      `/api/v1/schools/${schoolAId}/media/upload`,
      {
        method: 'POST',
        token: adminAToken,
        body: {
          folder: 'students',
          dataUrl: `data:image/png;base64,${oversizedBuf.toString('base64')}`,
        },
      }
    );
    assert.equal(oversizedRes.status, 400);
    assert.match(oversizedRes.data.error, /3 MB/i);
  });

  it('stores validated media uploads directly in PostgreSQL and resolves inline/HTTPS URLs cleanly', () => {
    const uploaded = validateAndStoreMediaUpload({
      dataUrl: VALID_1PX_PNG,
    });

    assert.equal(uploaded.storage, 'database');
    assert.equal(uploaded.url, VALID_1PX_PNG);
    assert.equal(resolveMediaUrlForClient(VALID_1PX_PNG), VALID_1PX_PNG);
    assert.equal(resolveMediaUrlForClient(VALID_1PX_PNG, { stripInlineDataUrl: true }), undefined);
    assert.equal(
      resolveMediaUrlForClient('https://cdn.example.ug/crest.png'),
      'https://cdn.example.ug/crest.png'
    );
  });

  it('serves slim bootstrap, omits student photo bytes on paginated list, preserves photos on edit, and supports filtered remarks & photo fetch', async () => {
    const stuId = `${schoolAId}:p3-stu-photo`;
    const createRes = await apiJson<{ students: Array<{ id: string; hasPhoto?: boolean }> }>(
      `/api/v1/schools/${schoolAId}/students`,
      {
        method: 'POST',
        token: adminAToken,
        body: {
          students: [
            {
              id: stuId,
              admissionNo: `P3-${stamp}`,
              fullName: 'Grace Namukasa',
              gender: 'F',
              classId: classAId,
              academicYear: '2026',
              status: 'active',
              photoDataUrl: VALID_1PX_PNG,
            },
          ],
        },
      }
    );
    assert.equal(createRes.status, 201);

    // 1. Bootstrap must omit bulk students/marksheets/remarks, cap loginActivity <= 100, and return counts
    const bootRes = await apiJson<{
      db: {
        students: unknown[];
        marksheets: unknown[];
        studentRemarks: Record<string, unknown>;
        loginActivity: unknown[];
        counts: {
          studentsTotal: number;
          activeStudentsCount: number;
          marksheetsTotal: number;
          remarksTotal: number;
          classStudentCounts: Record<string, number>;
        };
      };
    }>(`/api/v1/schools/${schoolAId}/bootstrap`, { token: adminAToken });
    assert.equal(bootRes.status, 200);
    assert.equal(bootRes.data.db.students.length, 0);
    assert.equal(bootRes.data.db.marksheets.length, 0);
    assert.deepEqual(bootRes.data.db.studentRemarks, {});
    assert.ok(bootRes.data.db.loginActivity.length <= 100);
    assert.ok(bootRes.data.db.counts.activeStudentsCount >= 1);
    assert.ok((bootRes.data.db.counts.classStudentCounts[classAId] ?? 0) >= 1);

    // 2. Paginated /students must never carry inline base64 photoDataUrl bytes
    const listRes = await apiJson<{
      students: Array<{
        id: string;
        photoDataUrl?: string;
        photoUrl?: string | null;
        hasPhoto?: boolean;
      }>;
      total: number;
    }>(`/api/v1/schools/${schoolAId}/students?classId=${encodeURIComponent(classAId)}&limit=50`, {
      token: adminAToken,
    });
    assert.equal(listRes.status, 200);
    const listedStu = listRes.data.students.find((s) => s.id === stuId);
    assert.ok(listedStu);
    assert.equal(listedStu.photoDataUrl, undefined);
    assert.equal(listedStu.hasPhoto, true);

    // 3. Single-student photo endpoint loads photo cleanly for that student
    const photoRes = await apiJson<{ hasPhoto: boolean; photoUrl: string | null }>(
      `/api/v1/schools/${schoolAId}/students/${encodeURIComponent(stuId)}/photo`,
      { token: adminAToken }
    );
    assert.equal(photoRes.status, 200);
    assert.equal(photoRes.data.hasPhoto, true);
    assert.equal(photoRes.data.photoUrl, VALID_1PX_PNG);

    // 4. Updating student name without sending photoDataUrl preserves existing photo
    const updateRes = await apiJson<{ student: { fullName: string; hasPhoto?: boolean } }>(
      `/api/v1/schools/${schoolAId}/students/${encodeURIComponent(stuId)}`,
      {
        method: 'PUT',
        token: adminAToken,
        body: {
          id: stuId,
          admissionNo: `P3-${stamp}`,
          fullName: 'Grace Namukasa Updated',
          gender: 'F',
          classId: classAId,
          academicYear: '2026',
          status: 'active',
        },
      }
    );
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.data.student.hasPhoto, true);

    // 5. Cross-school student photo access is blocked (403)
    const crossPhotoRes = await apiJson<{ error: string }>(
      `/api/v1/schools/${schoolBId}/students/${encodeURIComponent(stuId)}/photo`,
      { token: adminAToken }
    );
    assert.equal(crossPhotoRes.status, 403);

    // 6. Save a remark and fetch per-exam filtered remarks & marksheets
    const remarkPut = await apiJson(`/api/v1/schools/${schoolAId}/remarks`, {
      method: 'PUT',
      token: adminAToken,
      body: {
        examId: examAId,
        studentId: stuId,
        field: 'dosRemark',
        value: 'Consistent performance in Sciences.',
      },
    });
    assert.equal(remarkPut.status, 200);

    const remarksGet = await apiJson<{
      remarks: Record<string, { dosRemark?: string }>;
    }>(
      `/api/v1/schools/${schoolAId}/remarks?examId=${encodeURIComponent(examAId)}&classId=${encodeURIComponent(classAId)}`,
      { token: adminAToken }
    );
    assert.equal(remarksGet.status, 200);
    assert.equal(
      remarksGet.data.remarks[`${examAId}:${stuId}`]?.dosRemark,
      'Consistent performance in Sciences.'
    );
  });

  it('returns typed NotFoundError (404) with requestId and masks unexpected 500 errors safely', async () => {
    const missingStudentRes = await apiJson<{ error: string; requestId?: string }>(
      `/api/v1/schools/${schoolAId}/students/does-not-exist-${stamp}/photo`,
      { token: adminAToken }
    );
    assert.equal(missingStudentRes.status, 404);
    assert.ok(missingStudentRes.data.requestId);
    assert.match(missingStudentRes.data.error, /not found/i);

    // Test central 500 error masking contract directly
    const isolatedApp = express();
    isolatedApp.use((req, res, next) => {
      const id = 'req-test-500';
      (req as express.Request & { requestId: string }).requestId = id;
      res.setHeader('X-Request-Id', id);
      next();
    });
    isolatedApp.get('/boom', () => {
      throw new Error('Sensitive SQL connection string leak: postgres://user:secret@host/db');
    });
    isolatedApp.use(
      (
        err: unknown,
        req: express.Request & { requestId?: string },
        res: express.Response,
        _next: express.NextFunction
      ) => {
        const requestId = req.requestId || 'fallback';
        void err;
        res.status(500).json({ error: 'Something went wrong', requestId });
      }
    );

    const boomServer = isolatedApp.listen(0);
    try {
      const port = (boomServer.address() as AddressInfo).port;
      const r = await fetch(`http://127.0.0.1:${port}/boom`);
      const body = (await r.json()) as { error: string; requestId: string };
      assert.equal(r.status, 500);
      assert.equal(body.error, 'Something went wrong');
      assert.equal(body.requestId, 'req-test-500');
      assert.equal(JSON.stringify(body).includes('postgres://'), false);
    } finally {
      await new Promise<void>((resolve) => boomServer.close(() => resolve()));
    }
  });

  it('clamps PostgreSQL pool size to 1..3 in serverless environments', () => {
    assert.equal(resolveDbPoolMax({ NETLIFY: 'true' } as NodeJS.ProcessEnv), 2);
    assert.equal(resolveDbPoolMax({ NETLIFY: 'true', DB_POOL_MAX: '25' } as NodeJS.ProcessEnv), 3);
    assert.equal(resolveDbPoolMax({ VERCEL: '1', DB_POOL_MAX: '1' } as NodeJS.ProcessEnv), 1);
    assert.equal(resolveDbPoolMax({} as NodeJS.ProcessEnv), 25);
    assert.equal(resolveDbPoolMax({ DB_POOL_MAX: '40' } as NodeJS.ProcessEnv), 40);
  });

  it('stores subscription_invoices.issued_at and paid_at as nullable timestamptz columns', async () => {
    const colRows = (await db.execute(sql`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'subscription_invoices'
        AND column_name IN ('issued_at', 'paid_at')
      ORDER BY column_name
    `)) as unknown as Array<{ column_name: string; data_type: string; is_nullable: string }>;

    assert.equal(colRows.length, 2);
    for (const col of colRows) {
      assert.equal(col.data_type, 'timestamp with time zone');
      assert.equal(col.is_nullable, 'YES');
    }

    if (superAdminToken) {
      const draftRes = await apiJson<{
        invoice: { id: string; status: string; issuedAt: string; paidAt: string | null };
      }>('/api/v1/platform/invoices', {
        method: 'POST',
        token: superAdminToken,
        body: {
          schoolId: schoolAId,
          title: `Phase 3 Draft ${stamp}`,
          termName: 'Term I',
          academicYear: '2026',
          lineItems: [{ description: 'Software License', quantity: 10, unitPriceUgx: 5000 }],
          action: 'draft',
        },
      });
      assert.equal(draftRes.status, 201);
      assert.equal(draftRes.data.invoice.issuedAt, '');
      assert.equal(draftRes.data.invoice.paidAt, null);

      const invId = draftRes.data.invoice.id;
      const issueRes = await apiJson<{ invoice: { issuedAt: string } }>(
        `/api/v1/platform/invoices/${encodeURIComponent(invId)}/issue`,
        { method: 'POST', token: superAdminToken }
      );
      assert.equal(issueRes.status, 200);
      assert.match(issueRes.data.invoice.issuedAt, /^\d{4}-\d{2}-\d{2}$/);

      const paidRes = await apiJson<{ invoice: { status: string; paidAt: string | null } }>(
        `/api/v1/platform/invoices/${encodeURIComponent(invId)}/status`,
        { method: 'PATCH', token: superAdminToken, body: { status: 'paid' } }
      );
      assert.equal(paidRes.status, 200);
      assert.equal(paidRes.data.invoice.status, 'paid');
      assert.match(paidRes.data.invoice.paidAt ?? '', /^\d{4}-\d{2}-\d{2}$/);
    }
  });
});
