import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  generateActivationCode,
  generateOpaqueToken,
  hashPassword,
  maskOpaqueTokenHint,
  normalizeActivationCode,
  sealSecretToken,
  sha256Hex,
  timingSafeEqualHex,
  unsealSecretToken,
  validatePasswordStrength,
} from '../lib/passwordAuth.ts';
import { normalizeMediaRefForStorage, resolveMediaUrlForClient } from '../lib/mediaStorage.ts';
import type {
  GradeBand,
  IdCardDesignConfig,
  IdCardTemplateId,
  ParentAccountRecord,
  ParentAccountStatus,
  ParentActivationSlip,
  ParentChildReportOverview,
  ParentLinkedChildSummary,
  ParentPortalBootstrap,
  ParentResolvedReportDetail,
  PublicQrPreviewResponse,
  PublicSchoolBranding,
  ReportCardSnapshotPayload,
  ReportCardVersionStatus,
  ReportCardVersionSummary,
  StudentIdCardRecord,
  StudentQrTokenRecord,
} from '../types.ts';
import { buildExamClassView, calculateClassPerformance } from '../utils/calculations.ts';
import {
  DEFAULT_UNIFORM_PRIMARY,
  DEFAULT_UNIFORM_SECONDARY,
  normalizeHexColor,
} from '../utils/schoolTheme.ts';
import { normalizeStoredPhone } from '../utils/validation.ts';
import { db, withPlatformScope, type DbTransaction } from './index.ts';
import {
  auditLogs,
  classesStreams,
  examinations,
  gradingConfigs,
  idCardDesigns,
  parentAccounts,
  parentStudentLinks,
  reportCardVersions,
  schools,
  studentQrTokens,
  students,
} from './schema.ts';
import {
  getExamReportWorkspaceData,
  NotFoundError,
  PermissionError,
  recordAuditLog,
  type TenantActorContext,
  ValidationAppError,
  validateAndNormalizeMediaRef,
  withTenantScope,
} from './repository.ts';
import { revokeUserSessionsByUid } from './users.ts';

function normalizeOriginUrl(origin?: string): string {
  const clean = (origin || '').trim().replace(/\/+$/, '');
  if (clean && (clean.startsWith('https://') || clean.startsWith('http://'))) {
    return clean;
  }
  return '';
}

export function buildStudentQrUrl(rawToken: string, origin?: string): string {
  const base = normalizeOriginUrl(origin);
  const path = `/?student_qr=${encodeURIComponent(rawToken)}`;
  return base ? `${base}${path}` : path;
}

export function buildReportQrUrl(rawToken: string, origin?: string): string {
  const base = normalizeOriginUrl(origin);
  const path = `/?report_qr=${encodeURIComponent(rawToken)}`;
  return base ? `${base}${path}` : path;
}

function resolveMediaRef(raw: string | null | undefined): string | null {
  return resolveMediaUrlForClient(raw) ?? null;
}

function toPublicBranding(row: typeof schools.$inferSelect): PublicSchoolBranding {
  return {
    id: row.id,
    schoolCode: row.schoolCode,
    name: row.name,
    subdomain: row.subdomain,
    district: row.district,
    logoUrl: resolveMediaRef(row.logoUrl),
    primaryColor: normalizeHexColor(row.primaryColor, DEFAULT_UNIFORM_PRIMARY),
    secondaryColor: normalizeHexColor(row.secondaryColor, DEFAULT_UNIFORM_SECONDARY),
  };
}

async function resolvePublicBranding(
  row: typeof schools.$inferSelect
): Promise<PublicSchoolBranding> {
  return toPublicBranding(row);
}

function mapIdCardDesignRow(
  row: typeof idCardDesigns.$inferSelect | undefined,
  school: typeof schools.$inferSelect,
  fallbackLogoUrl?: string | null
): IdCardDesignConfig {
  const primary = normalizeHexColor(
    row?.primaryColor ?? school.primaryColor,
    DEFAULT_UNIFORM_PRIMARY
  );
  const secondary = normalizeHexColor(
    row?.secondaryColor ?? school.secondaryColor,
    DEFAULT_UNIFORM_SECONDARY
  );
  const accent = normalizeHexColor(row?.accentColor ?? '#0f766e', '#0f766e');
  const rawLogo = row?.logoUrl ?? school.logoUrl ?? fallbackLogoUrl ?? null;
  return {
    schoolId: school.id,
    templateId: (row?.templateId as IdCardTemplateId) || 'classic_crest',
    primaryColor: primary,
    secondaryColor: secondary,
    accentColor: accent,
    logoUrl: resolveMediaRef(rawLogo),
    cardTitle: row?.cardTitle || 'STUDENT IDENTITY CARD',
    mottoLine: row?.mottoLine ?? school.motto ?? '',
    showPhoto: row?.showPhoto ?? true,
    showStream: row?.showStream ?? true,
    showAcademicYear: row?.showAcademicYear ?? true,
    showAdmissionNo: row?.showAdmissionNo ?? true,
    showValidityBanner: row?.showValidityBanner ?? true,
    updatedAt: (row?.updatedAt ?? new Date()).toISOString(),
    updatedBy: row?.updatedBy || 'system',
  };
}

function resolveSnapshotMediaUrls(
  snapshot: ReportCardSnapshotPayload | null | undefined
): ReportCardSnapshotPayload | null {
  if (!snapshot) return null;
  return {
    ...snapshot,
    studentResult: snapshot.studentResult
      ? {
          ...snapshot.studentResult,
          photoDataUrl: resolveMediaUrlForClient(snapshot.studentResult.photoDataUrl),
        }
      : snapshot.studentResult,
    settingsSnapshot: snapshot.settingsSnapshot
      ? {
          ...snapshot.settingsSnapshot,
          badgeDataUrl: resolveMediaRef(snapshot.settingsSnapshot.badgeDataUrl),
          reportLayout: snapshot.settingsSnapshot.reportLayout
            ? {
                ...snapshot.settingsSnapshot.reportLayout,
                customLogoDataUrl: resolveMediaUrlForClient(
                  snapshot.settingsSnapshot.reportLayout.customLogoDataUrl
                ),
              }
            : snapshot.settingsSnapshot.reportLayout,
        }
      : snapshot.settingsSnapshot,
  };
}

/* -------------------------------------------------------------------------- */
/* 1. Per-School ID Card Design Customisation                                 */
/* -------------------------------------------------------------------------- */

export async function getOrInitSchoolIdCardDesign(schoolId: string): Promise<IdCardDesignConfig> {
  return withTenantScope(schoolId, async (tx) => {
    const [schoolRows, designRows, gcRows] = await Promise.all([
      tx.select().from(schools).where(eq(schools.id, schoolId)).limit(1),
      tx.select().from(idCardDesigns).where(eq(idCardDesigns.schoolId, schoolId)).limit(1),
      tx.select().from(gradingConfigs).where(eq(gradingConfigs.schoolId, schoolId)).limit(1),
    ]);
    const school = schoolRows[0];
    if (!school) {
      throw new NotFoundError('School not found.');
    }
    const fallbackLogo = school.logoUrl ?? gcRows[0]?.reportLayout?.customLogoDataUrl ?? null;

    if (designRows[0]) {
      return mapIdCardDesignRow(designRows[0], school, fallbackLogo);
    }

    const defaultPrimary = normalizeHexColor(school.primaryColor, DEFAULT_UNIFORM_PRIMARY);
    const defaultSecondary = normalizeHexColor(school.secondaryColor, DEFAULT_UNIFORM_SECONDARY);
    const normalizedFallbackLogo = normalizeMediaRefForStorage(fallbackLogo);
    const [inserted] = await tx
      .insert(idCardDesigns)
      .values({
        schoolId,
        templateId: 'classic_crest',
        primaryColor: defaultPrimary,
        secondaryColor: defaultSecondary,
        accentColor: '#0f766e',
        logoUrl: normalizedFallbackLogo,
        cardTitle: 'STUDENT IDENTITY CARD',
        mottoLine: school.motto || 'Strive for Excellence & Integrity',
        showPhoto: true,
        showStream: true,
        showAcademicYear: true,
        showAdmissionNo: true,
        showValidityBanner: true,
        updatedBy: 'system',
      })
      .onConflictDoUpdate({
        target: idCardDesigns.schoolId,
        set: { updatedAt: new Date() },
      })
      .returning();

    return mapIdCardDesignRow(inserted, school, fallbackLogo);
  });
}

export async function upsertSchoolIdCardDesign(
  schoolId: string,
  input: {
    templateId: IdCardTemplateId;
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
    logoUrl?: string | null;
    cardTitle: string;
    mottoLine: string;
    showPhoto: boolean;
    showStream: boolean;
    showAcademicYear: boolean;
    showAdmissionNo: boolean;
    showValidityBanner: boolean;
  },
  actor: TenantActorContext
): Promise<IdCardDesignConfig> {
  return withTenantScope(schoolId, async (tx) => {
    const schoolRows = await tx.select().from(schools).where(eq(schools.id, schoolId)).limit(1);
    const school = schoolRows[0];
    if (!school) {
      throw new NotFoundError('School not found.');
    }

    const primaryColor = normalizeHexColor(input.primaryColor, DEFAULT_UNIFORM_PRIMARY);
    const secondaryColor = normalizeHexColor(input.secondaryColor, DEFAULT_UNIFORM_SECONDARY);
    const accentColor = normalizeHexColor(input.accentColor, '#0f766e');
    const resolvedLogoUrl =
      input.logoUrl === undefined
        ? normalizeMediaRefForStorage(school.logoUrl)
        : validateAndNormalizeMediaRef(input.logoUrl);

    const [saved] = await tx
      .insert(idCardDesigns)
      .values({
        schoolId,
        templateId: input.templateId,
        primaryColor,
        secondaryColor,
        accentColor,
        logoUrl: resolvedLogoUrl,
        cardTitle: input.cardTitle.trim() || 'STUDENT IDENTITY CARD',
        mottoLine: input.mottoLine.trim(),
        showPhoto: Boolean(input.showPhoto),
        showStream: Boolean(input.showStream),
        showAcademicYear: Boolean(input.showAcademicYear),
        showAdmissionNo: Boolean(input.showAdmissionNo),
        showValidityBanner: Boolean(input.showValidityBanner),
        updatedAt: new Date(),
        updatedBy: actor.uid,
      })
      .onConflictDoUpdate({
        target: idCardDesigns.schoolId,
        set: {
          templateId: input.templateId,
          primaryColor,
          secondaryColor,
          accentColor,
          logoUrl: resolvedLogoUrl,
          cardTitle: input.cardTitle.trim() || 'STUDENT IDENTITY CARD',
          mottoLine: input.mottoLine.trim(),
          showPhoto: Boolean(input.showPhoto),
          showStream: Boolean(input.showStream),
          showAcademicYear: Boolean(input.showAcademicYear),
          showAdmissionNo: Boolean(input.showAdmissionNo),
          showValidityBanner: Boolean(input.showValidityBanner),
          updatedAt: new Date(),
          updatedBy: actor.uid,
        },
      })
      .returning();

    if (resolvedLogoUrl && resolvedLogoUrl !== school.logoUrl) {
      await tx
        .update(schools)
        .set({ logoUrl: resolvedLogoUrl, updatedAt: new Date() })
        .where(eq(schools.id, schoolId));
    }

    return mapIdCardDesignRow(saved, school, resolvedLogoUrl);
  });
}

/* -------------------------------------------------------------------------- */
/* 2. Student ID Card Generation & Persistent Student QR Management           */
/* -------------------------------------------------------------------------- */

export async function prepareStudentIdCards(
  schoolId: string,
  filter: { classId?: string; stream?: string; studentIds?: string[]; origin?: string },
  actor: TenantActorContext
): Promise<{
  design: IdCardDesignConfig;
  school: PublicSchoolBranding & { address: string; phone: string; academicYear: string };
  cards: StudentIdCardRecord[];
}> {
  const design = await getOrInitSchoolIdCardDesign(schoolId);

  return withTenantScope(schoolId, async (tx) => {
    const [schoolRows, classRows, studentRows, activeTokens] = await Promise.all([
      tx.select().from(schools).where(eq(schools.id, schoolId)).limit(1),
      tx.select().from(classesStreams).where(eq(classesStreams.schoolId, schoolId)),
      tx.select().from(students).where(eq(students.schoolId, schoolId)),
      tx
        .select()
        .from(studentQrTokens)
        .where(and(eq(studentQrTokens.schoolId, schoolId), eq(studentQrTokens.status, 'active'))),
    ]);

    const school = schoolRows[0];
    if (!school) {
      throw new NotFoundError('School not found.');
    }

    const classById = new Map(classRows.map((c) => [c.id, c]));
    const activeTokenByStudentId = new Map(activeTokens.map((t) => [t.studentId, t]));

    const explicitIds = filter.studentIds?.length ? new Set(filter.studentIds) : null;
    const streamFilter = filter.stream?.trim().toLowerCase() || '';

    const targetStudents = studentRows
      .filter((s) => {
        if (explicitIds) return explicitIds.has(s.id);
        if (s.status !== 'active') return false;
        if (filter.classId && s.classId !== filter.classId) return false;
        if (streamFilter) {
          const cls = classById.get(s.classId);
          if (!cls || (cls.stream || '').trim().toLowerCase() !== streamFilter) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName));

    const cards: StudentIdCardRecord[] = [];
    for (const stu of targetStudents) {
      const cls = classById.get(stu.classId);
      let tokenRow = activeTokenByStudentId.get(stu.id);
      let rawToken = tokenRow ? unsealSecretToken(tokenRow.encryptedToken) : null;

      if (!tokenRow || !rawToken) {
        if (tokenRow) {
          // Existing encrypted secret could not be unsealed (e.g. rotated secret) — revoke & replace cleanly
          await tx
            .update(studentQrTokens)
            .set({
              status: 'revoked',
              revokedReason: 'Automatic cryptographic key rotation replacement',
              revokedAt: new Date(),
              revokedBy: actor.uid,
            })
            .where(eq(studentQrTokens.id, tokenRow.id));
        }

        rawToken = generateOpaqueToken(24);
        const tokenHash = sha256Hex(rawToken);
        const encryptedToken = sealSecretToken(rawToken);
        const tokenHint = maskOpaqueTokenHint(rawToken);
        const newId = `sqr-${Date.now().toString(36)}-${generateOpaqueToken(6)}`;

        const [inserted] = await tx
          .insert(studentQrTokens)
          .values({
            id: newId,
            schoolId,
            studentId: stu.id,
            tokenHash,
            encryptedToken,
            tokenHint,
            status: 'active',
            createdBy: actor.uid,
          })
          .returning();
        tokenRow = inserted;
        activeTokenByStudentId.set(stu.id, inserted);
      }

      cards.push({
        studentId: stu.id,
        studentCode: stu.studentId ?? null,
        admissionNo: stu.admissionNo,
        fullName: stu.fullName,
        gender: stu.gender === 'F' ? 'F' : 'M',
        classId: stu.classId,
        className: cls?.name || stu.classId,
        gradeLevel: cls?.gradeLevel || '',
        stream: cls?.stream || '',
        academicYear: stu.academicYear || school.academicYear,
        photoDataUrl: resolveMediaRef(stu.photoDataUrl),
        qrTokenId: tokenRow.id,
        qrTokenHint: tokenRow.tokenHint,
        qrUrl: buildStudentQrUrl(rawToken, filter.origin),
        qrStatus: 'active',
        issuedAt: tokenRow.createdAt.toISOString(),
      });
    }

    const branding = toPublicBranding(school);
    return {
      design,
      school: {
        ...branding,
        logoUrl: design.logoUrl ?? branding.logoUrl ?? null,
        address: school.address,
        phone: school.phone,
        academicYear: school.academicYear,
      },
      cards,
    };
  });
}

export async function ensureActiveStudentQrToken(
  schoolId: string,
  studentId: string,
  actorUid: string
): Promise<{ row: typeof studentQrTokens.$inferSelect; rawToken: string }> {
  return withTenantScope(schoolId, async (tx) => {
    const [existingRows, stuRows] = await Promise.all([
      tx
        .select()
        .from(studentQrTokens)
        .where(
          and(
            eq(studentQrTokens.schoolId, schoolId),
            eq(studentQrTokens.studentId, studentId),
            eq(studentQrTokens.status, 'active')
          )
        )
        .limit(1),
      tx
        .select({ id: students.id })
        .from(students)
        .where(and(eq(students.schoolId, schoolId), eq(students.id, studentId)))
        .limit(1),
    ]);

    if (!stuRows[0]) {
      throw new NotFoundError('Student not found in this school.');
    }

    const existing = existingRows[0];
    const unsealed = existing ? unsealSecretToken(existing.encryptedToken) : null;
    if (existing && unsealed) {
      return { row: existing, rawToken: unsealed };
    }

    if (existing) {
      await tx
        .update(studentQrTokens)
        .set({
          status: 'revoked',
          revokedReason: 'Automatic token refresh',
          revokedAt: new Date(),
          revokedBy: actorUid,
        })
        .where(eq(studentQrTokens.id, existing.id));
    }

    const rawToken = generateOpaqueToken(24);
    const [inserted] = await tx
      .insert(studentQrTokens)
      .values({
        id: `sqr-${Date.now().toString(36)}-${generateOpaqueToken(6)}`,
        schoolId,
        studentId,
        tokenHash: sha256Hex(rawToken),
        encryptedToken: sealSecretToken(rawToken),
        tokenHint: maskOpaqueTokenHint(rawToken),
        status: 'active',
        createdBy: actorUid,
      })
      .returning();

    return { row: inserted, rawToken };
  });
}

export async function revokeAndReplaceStudentQr(
  schoolId: string,
  studentId: string,
  reason: string,
  actor: TenantActorContext,
  origin?: string
): Promise<{
  revokedCount: number;
  newToken: StudentQrTokenRecord;
  qrUrl: string;
}> {
  const result = await withTenantScope(schoolId, async (tx) => {
    const stuRows = await tx
      .select()
      .from(students)
      .where(and(eq(students.schoolId, schoolId), eq(students.id, studentId)))
      .limit(1);
    const stu = stuRows[0];
    if (!stu) {
      throw new NotFoundError('Student not found in this school.');
    }

    const clsRows = await tx
      .select()
      .from(classesStreams)
      .where(and(eq(classesStreams.schoolId, schoolId), eq(classesStreams.id, stu.classId)))
      .limit(1);
    const cls = clsRows[0];

    const newId = `sqr-${Date.now().toString(36)}-${generateOpaqueToken(6)}`;
    const rawToken = generateOpaqueToken(24);
    const tokenHash = sha256Hex(rawToken);
    const encryptedToken = sealSecretToken(rawToken);
    const tokenHint = maskOpaqueTokenHint(rawToken);

    const prevActive = await tx
      .select({ id: studentQrTokens.id })
      .from(studentQrTokens)
      .where(
        and(
          eq(studentQrTokens.schoolId, schoolId),
          eq(studentQrTokens.studentId, studentId),
          eq(studentQrTokens.status, 'active')
        )
      );

    if (prevActive.length > 0) {
      await tx
        .update(studentQrTokens)
        .set({
          status: 'revoked',
          revokedReason: reason.trim(),
          replacedById: newId,
          revokedAt: new Date(),
          revokedBy: actor.uid,
        })
        .where(
          and(
            eq(studentQrTokens.schoolId, schoolId),
            eq(studentQrTokens.studentId, studentId),
            eq(studentQrTokens.status, 'active')
          )
        );
    }

    const [inserted] = await tx
      .insert(studentQrTokens)
      .values({
        id: newId,
        schoolId,
        studentId,
        tokenHash,
        encryptedToken,
        tokenHint,
        status: 'active',
        createdBy: actor.uid,
      })
      .returning();

    return {
      revokedCount: prevActive.length,
      qrUrl: buildStudentQrUrl(rawToken, origin),
      newToken: {
        id: inserted.id,
        schoolId,
        studentId: stu.id,
        studentName: stu.fullName,
        admissionNo: stu.admissionNo,
        className: cls?.name || stu.classId,
        stream: cls?.stream || '',
        tokenHint: inserted.tokenHint,
        status: 'active' as const,
        revokedReason: null,
        replacedById: null,
        createdBy: inserted.createdBy,
        createdAt: inserted.createdAt.toISOString(),
        revokedAt: null,
        revokedBy: null,
      },
    };
  });

  await recordAuditLog({
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    schoolId,
    action: 'STUDENT_QR_REPLACED',
    details: `Revoked ${result.revokedCount} prior ID QR token(s) and issued replacement ${result.newToken.tokenHint} for ${result.newToken.studentName} (${result.newToken.admissionNo}). Reason: ${reason.trim()}`,
  });

  return result;
}

export async function listSchoolQrManagementData(
  schoolId: string,
  origin?: string
): Promise<{
  studentTokens: StudentQrTokenRecord[];
  reportVersions: ReportCardVersionSummary[];
}> {
  return withTenantScope(schoolId, async (tx) => {
    const [tokenRows, stuRows, clsRows, versionRows, examRows] = await Promise.all([
      tx
        .select()
        .from(studentQrTokens)
        .where(eq(studentQrTokens.schoolId, schoolId))
        .orderBy(desc(studentQrTokens.createdAt)),
      tx.select().from(students).where(eq(students.schoolId, schoolId)),
      tx.select().from(classesStreams).where(eq(classesStreams.schoolId, schoolId)),
      tx
        .select()
        .from(reportCardVersions)
        .where(eq(reportCardVersions.schoolId, schoolId))
        .orderBy(desc(reportCardVersions.issuedAt))
        .limit(500),
      tx.select().from(examinations).where(eq(examinations.schoolId, schoolId)),
    ]);

    const stuMap = new Map(stuRows.map((s) => [s.id, s]));
    const clsMap = new Map(clsRows.map((c) => [c.id, c]));
    const examMap = new Map(examRows.map((e) => [e.id, e]));

    const studentTokens: StudentQrTokenRecord[] = tokenRows.map((t) => {
      const stu = stuMap.get(t.studentId);
      const cls = stu ? clsMap.get(stu.classId) : undefined;
      return {
        id: t.id,
        schoolId: t.schoolId,
        studentId: t.studentId,
        studentName: stu?.fullName || 'Unknown Student',
        admissionNo: stu?.admissionNo || '',
        className: cls?.name || stu?.classId || '',
        stream: cls?.stream || '',
        tokenHint: t.tokenHint,
        status: t.status === 'revoked' ? 'revoked' : 'active',
        revokedReason: t.revokedReason,
        replacedById: t.replacedById,
        createdBy: t.createdBy,
        createdAt: t.createdAt.toISOString(),
        revokedAt: t.revokedAt ? t.revokedAt.toISOString() : null,
        revokedBy: t.revokedBy,
      };
    });

    const reportVersions: ReportCardVersionSummary[] = versionRows.map((v) =>
      mapReportVersionRow(
        v,
        examMap.get(v.examId),
        clsMap.get(v.classId),
        stuMap.get(v.studentId),
        origin
      )
    );

    return { studentTokens, reportVersions };
  });
}

/* -------------------------------------------------------------------------- */
/* 3. Parent Account Management & Zero-SMS Offline Activation                 */
/* -------------------------------------------------------------------------- */

function buildUsernameSlug(fullName: string): string {
  const parts = fullName
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'parent';
  if (parts.length === 1) return parts[0].slice(0, 14);
  return `${parts[0].slice(0, 8)}.${parts[parts.length - 1].slice(0, 8)}`;
}

async function generateUniqueParentUsername(
  tx: DbTransaction,
  schoolId: string,
  fullName: string
): Promise<string> {
  const base = buildUsernameSlug(fullName);
  const existingRows = await tx
    .select({ username: parentAccounts.username })
    .from(parentAccounts)
    .where(eq(parentAccounts.schoolId, schoolId));
  const used = new Set(existingRows.map((r) => r.username.toLowerCase()));

  if (!used.has(base)) return base;
  for (let i = 10; i < 9999; i++) {
    const suffix = Math.floor(100 + Math.random() * 900);
    const candidate = `${base}${suffix}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base}.${Date.now().toString(36).slice(-4)}`;
}

function buildLinkedChildrenList(
  links: Array<typeof parentStudentLinks.$inferSelect>,
  stuMap: Map<string, typeof students.$inferSelect>,
  clsMap: Map<string, typeof classesStreams.$inferSelect>
): ParentLinkedChildSummary[] {
  const list: ParentLinkedChildSummary[] = [];
  for (const lnk of links) {
    const stu = stuMap.get(lnk.studentId);
    if (!stu) continue;
    const cls = clsMap.get(stu.classId);
    list.push({
      studentId: stu.id,
      studentCode: stu.studentId ?? null,
      admissionNo: stu.admissionNo,
      fullName: stu.fullName,
      classId: stu.classId,
      className: cls?.name || stu.classId,
      stream: cls?.stream || '',
      academicYear: stu.academicYear,
      photoDataUrl: resolveMediaRef(stu.photoDataUrl),
      relationship: lnk.relationship,
      isPrimary: lnk.isPrimary,
      status: (lnk.status as 'active' | 'suspended') || 'active',
      suspendedReason: lnk.suspendedReason ?? null,
      suspendedAt: lnk.suspendedAt ? lnk.suspendedAt.toISOString() : null,
      suspendedBy: lnk.suspendedBy ?? null,
      canViewResults: lnk.canViewResults ?? true,
      canViewAttendance: lnk.canViewAttendance ?? true,
      canViewFees: lnk.canViewFees ?? true,
    });
  }
  return list;
}

export async function listParentAccountsForSchool(schoolId: string): Promise<{
  parents: ParentAccountRecord[];
  schoolCode: string;
  schoolName: string;
}> {
  return withTenantScope(schoolId, async (tx) => {
    const [schoolRows, parentRows, linkRows, stuRows, clsRows] = await Promise.all([
      tx.select().from(schools).where(eq(schools.id, schoolId)).limit(1),
      tx
        .select()
        .from(parentAccounts)
        .where(eq(parentAccounts.schoolId, schoolId))
        .orderBy(desc(parentAccounts.createdAt)),
      tx.select().from(parentStudentLinks).where(eq(parentStudentLinks.schoolId, schoolId)),
      tx.select().from(students).where(eq(students.schoolId, schoolId)),
      tx.select().from(classesStreams).where(eq(classesStreams.schoolId, schoolId)),
    ]);

    const school = schoolRows[0];
    if (!school) throw new NotFoundError('School not found.');

    const stuMap = new Map(stuRows.map((s) => [s.id, s]));
    const clsMap = new Map(clsRows.map((c) => [c.id, c]));
    const linksByParent = new Map<string, Array<typeof parentStudentLinks.$inferSelect>>();
    for (const lnk of linkRows) {
      const arr = linksByParent.get(lnk.parentId) ?? [];
      arr.push(lnk);
      linksByParent.set(lnk.parentId, arr);
    }

    const parents: ParentAccountRecord[] = parentRows.map((p) => ({
      id: p.id,
      schoolId: p.schoolId,
      uid: p.uid,
      fullName: p.fullName,
      username: p.username,
      phone: p.phone,
      email: p.email ?? null,
      status: p.status as ParentAccountStatus,
      mustChangePassword: Boolean(p.mustChangePassword),
      activationExpiresAt: p.activationExpiresAt ? p.activationExpiresAt.toISOString() : null,
      activationUsedAt: p.activationUsedAt ? p.activationUsedAt.toISOString() : null,
      lastLoginAt: p.lastLoginAt ? p.lastLoginAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
      linkedChildren: buildLinkedChildrenList(linksByParent.get(p.id) ?? [], stuMap, clsMap),
    }));

    return {
      parents,
      schoolCode: school.schoolCode,
      schoolName: school.name,
    };
  });
}

export async function createParentAccount(
  schoolId: string,
  input: {
    fullName: string;
    phone: string;
    email?: string;
    studentIds: string[];
    relationship: string;
    isPrimary: boolean;
  },
  actor: TenantActorContext,
  origin?: string
): Promise<{
  parent: ParentAccountRecord;
  activationSlip: ParentActivationSlip;
}> {
  const uniqueStudentIds = Array.from(
    new Set(input.studentIds.map((s) => s.trim()).filter(Boolean))
  );
  if (uniqueStudentIds.length === 0) {
    throw new ValidationAppError('Select at least one student to link to this parent/guardian.');
  }

  const normalizedPhone = normalizeStoredPhone(input.phone) ?? input.phone.trim();
  const cleanEmail = input.email?.trim().toLowerCase() || null;
  const activationCode = generateActivationCode();
  const activationCodeHash = sha256Hex(normalizeActivationCode(activationCode));
  const expiresAt = new Date(Date.now() + 14 * 86400 * 1000);

  const created = await withTenantScope(schoolId, async (tx) => {
    const [schoolRows, matchedStudents, clsRows] = await Promise.all([
      tx.select().from(schools).where(eq(schools.id, schoolId)).limit(1),
      tx
        .select()
        .from(students)
        .where(and(eq(students.schoolId, schoolId), inArray(students.id, uniqueStudentIds))),
      tx.select().from(classesStreams).where(eq(classesStreams.schoolId, schoolId)),
    ]);

    const school = schoolRows[0];
    if (!school) throw new NotFoundError('School not found.');

    if (matchedStudents.length !== uniqueStudentIds.length) {
      throw new ValidationAppError(
        'One or more selected students do not belong to this school workspace.'
      );
    }

    const parentId = `par-${Date.now().toString(36)}-${generateOpaqueToken(4)}`;
    const uid = `parent:${schoolId}:${parentId}`;
    const username = await generateUniqueParentUsername(tx, schoolId, input.fullName);

    const [insertedParent] = await tx
      .insert(parentAccounts)
      .values({
        id: parentId,
        schoolId,
        uid,
        fullName: input.fullName.trim(),
        username,
        phone: normalizedPhone,
        email: cleanEmail,
        passwordHash: null,
        activationCodeHash,
        activationExpiresAt: expiresAt,
        activationUsedAt: null,
        mustChangePassword: false,
        status: 'pending_activation',
      })
      .returning();

    const insertedLinks: Array<typeof parentStudentLinks.$inferSelect> = [];
    for (const sid of uniqueStudentIds) {
      if (input.isPrimary) {
        await tx
          .update(parentStudentLinks)
          .set({ isPrimary: false })
          .where(
            and(
              eq(parentStudentLinks.schoolId, schoolId),
              eq(parentStudentLinks.studentId, sid),
              eq(parentStudentLinks.isPrimary, true)
            )
          );
      }
      const [lnk] = await tx
        .insert(parentStudentLinks)
        .values({
          id: `psl-${Date.now().toString(36)}-${generateOpaqueToken(5)}`,
          schoolId,
          parentId,
          studentId: sid,
          relationship: input.relationship.trim() || 'Parent / Guardian',
          isPrimary: Boolean(input.isPrimary),
          status: 'active',
        })
        .returning();
      insertedLinks.push(lnk);
    }

    const stuMap = new Map(matchedStudents.map((s) => [s.id, s]));
    const clsMap = new Map(clsRows.map((c) => [c.id, c]));
    const linkedChildren = buildLinkedChildrenList(insertedLinks, stuMap, clsMap);

    const parentRecord: ParentAccountRecord = {
      id: insertedParent.id,
      schoolId,
      uid: insertedParent.uid,
      fullName: insertedParent.fullName,
      username: insertedParent.username,
      phone: insertedParent.phone,
      email: insertedParent.email ?? null,
      status: insertedParent.status as ParentAccountStatus,
      mustChangePassword: false,
      activationExpiresAt: expiresAt.toISOString(),
      activationUsedAt: null,
      lastLoginAt: null,
      createdAt: insertedParent.createdAt.toISOString(),
      updatedAt: insertedParent.updatedAt.toISOString(),
      linkedChildren,
    };

    const portalBase = normalizeOriginUrl(origin);
    const activationSlip: ParentActivationSlip = {
      parentId: insertedParent.id,
      schoolId,
      schoolCode: school.schoolCode,
      schoolName: school.name,
      fullName: insertedParent.fullName,
      username: insertedParent.username,
      phone: insertedParent.phone,
      activationCode,
      expiresAt: expiresAt.toISOString(),
      portalUrl: portalBase ? `${portalBase}/?activate_parent=1` : '/?activate_parent=1',
      linkedChildren: linkedChildren.map((c) => ({
        fullName: c.fullName,
        admissionNo: c.admissionNo,
        className: c.className,
        relationship: c.relationship,
      })),
    };

    return { parent: parentRecord, activationSlip };
  });

  await recordAuditLog({
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    schoolId,
    action: 'PARENT_ACCOUNT_CREATED',
    details: `Registered parent account ${created.parent.username} (${created.parent.fullName}) linked to ${created.parent.linkedChildren.length} student(s).`,
  });

  return created;
}

export async function updateParentAccount(
  schoolId: string,
  parentId: string,
  input: {
    fullName: string;
    phone: string;
    email?: string;
    status?: ParentAccountStatus;
    studentIds: string[];
    relationship: string;
    isPrimary: boolean;
  },
  actor: TenantActorContext
): Promise<ParentAccountRecord> {
  const uniqueStudentIds = Array.from(
    new Set(input.studentIds.map((s) => s.trim()).filter(Boolean))
  );
  if (uniqueStudentIds.length === 0) {
    throw new ValidationAppError('Select at least one linked student.');
  }
  const normalizedPhone = normalizeStoredPhone(input.phone) ?? input.phone.trim();
  const cleanEmail = input.email?.trim().toLowerCase() || null;

  const updated = await withTenantScope(schoolId, async (tx) => {
    const [existingRows, matchedStudents, clsRows] = await Promise.all([
      tx
        .select()
        .from(parentAccounts)
        .where(and(eq(parentAccounts.schoolId, schoolId), eq(parentAccounts.id, parentId)))
        .limit(1),
      tx
        .select()
        .from(students)
        .where(and(eq(students.schoolId, schoolId), inArray(students.id, uniqueStudentIds))),
      tx.select().from(classesStreams).where(eq(classesStreams.schoolId, schoolId)),
    ]);

    const existing = existingRows[0];
    if (!existing) {
      throw new NotFoundError('Parent account not found in this school.');
    }
    if (matchedStudents.length !== uniqueStudentIds.length) {
      throw new ValidationAppError('Selected students must belong to this school workspace.');
    }

    const nextStatus = input.status ?? (existing.status as ParentAccountStatus);
    const [savedParent] = await tx
      .update(parentAccounts)
      .set({
        fullName: input.fullName.trim(),
        phone: normalizedPhone,
        email: cleanEmail,
        status: nextStatus,
        updatedAt: new Date(),
      })
      .where(and(eq(parentAccounts.schoolId, schoolId), eq(parentAccounts.id, parentId)))
      .returning();

    const existingLinks = await tx
      .select()
      .from(parentStudentLinks)
      .where(
        and(eq(parentStudentLinks.schoolId, schoolId), eq(parentStudentLinks.parentId, parentId))
      );
    const existingByStudent = new Map(existingLinks.map((l) => [l.studentId, l]));
    const nextStudentSet = new Set(uniqueStudentIds);

    // Delete only links that were explicitly removed
    for (const prev of existingLinks) {
      if (!nextStudentSet.has(prev.studentId)) {
        await tx
          .delete(parentStudentLinks)
          .where(
            and(
              eq(parentStudentLinks.schoolId, schoolId),
              eq(parentStudentLinks.id, prev.id)
            )
          );
      }
    }

    const insertedLinks: Array<typeof parentStudentLinks.$inferSelect> = [];
    for (const sid of uniqueStudentIds) {
      if (input.isPrimary) {
        // Ensure single primary active guardian per student
        await tx
          .update(parentStudentLinks)
          .set({ isPrimary: false })
          .where(
            and(
              eq(parentStudentLinks.schoolId, schoolId),
              eq(parentStudentLinks.studentId, sid),
              eq(parentStudentLinks.isPrimary, true)
            )
          );
      }
      const prev = existingByStudent.get(sid);
      if (prev) {
        const [upd] = await tx
          .update(parentStudentLinks)
          .set({
            relationship: input.relationship.trim() || prev.relationship || 'Parent / Guardian',
            isPrimary: Boolean(input.isPrimary),
          })
          .where(and(eq(parentStudentLinks.schoolId, schoolId), eq(parentStudentLinks.id, prev.id)))
          .returning();
        if (upd) insertedLinks.push(upd);
      } else {
        const [lnk] = await tx
          .insert(parentStudentLinks)
          .values({
            id: `psl-${Date.now().toString(36)}-${generateOpaqueToken(5)}`,
            schoolId,
            parentId,
            studentId: sid,
            relationship: input.relationship.trim() || 'Parent / Guardian',
            isPrimary: Boolean(input.isPrimary),
            status: 'active',
            canViewResults: true,
            canViewAttendance: true,
            canViewFees: true,
          })
          .returning();
        insertedLinks.push(lnk);
      }
    }

    const stuMap = new Map(matchedStudents.map((s) => [s.id, s]));
    const clsMap = new Map(clsRows.map((c) => [c.id, c]));
    return {
      parent: {
        id: savedParent.id,
        schoolId,
        uid: savedParent.uid,
        fullName: savedParent.fullName,
        username: savedParent.username,
        phone: savedParent.phone,
        email: savedParent.email ?? null,
        status: savedParent.status as ParentAccountStatus,
        mustChangePassword: Boolean(savedParent.mustChangePassword),
        contactConsent: Boolean(savedParent.contactConsent),
        receivesNotices: Boolean(savedParent.receivesNotices),
        activationExpiresAt: savedParent.activationExpiresAt
          ? savedParent.activationExpiresAt.toISOString()
          : null,
        activationUsedAt: savedParent.activationUsedAt
          ? savedParent.activationUsedAt.toISOString()
          : null,
        lastLoginAt: savedParent.lastLoginAt ? savedParent.lastLoginAt.toISOString() : null,
        createdAt: savedParent.createdAt.toISOString(),
        updatedAt: savedParent.updatedAt.toISOString(),
        linkedChildren: buildLinkedChildrenList(insertedLinks, stuMap, clsMap),
      },
      shouldRevokeSessions: nextStatus === 'suspended' || nextStatus === 'deactivated',
    };
  });

  if (updated.shouldRevokeSessions) {
    await revokeUserSessionsByUid(updated.parent.uid);
  }

  await recordAuditLog({
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    schoolId,
    action: 'PARENT_ACCOUNT_UPDATED',
    details: `Updated parent ${updated.parent.username} (${updated.parent.status}) with ${updated.parent.linkedChildren.length} linked student(s).`,
  });

  return updated.parent;
}

export async function reissueParentActivationCode(
  schoolId: string,
  parentId: string,
  actor: TenantActorContext,
  origin?: string
): Promise<ParentActivationSlip> {
  const activationCode = generateActivationCode();
  const activationCodeHash = sha256Hex(normalizeActivationCode(activationCode));
  const expiresAt = new Date(Date.now() + 14 * 86400 * 1000);

  const slip = await withTenantScope(schoolId, async (tx) => {
    const [schoolRows, parentRows, linkRows, stuRows, clsRows] = await Promise.all([
      tx.select().from(schools).where(eq(schools.id, schoolId)).limit(1),
      tx
        .select()
        .from(parentAccounts)
        .where(and(eq(parentAccounts.schoolId, schoolId), eq(parentAccounts.id, parentId)))
        .limit(1),
      tx
        .select()
        .from(parentStudentLinks)
        .where(
          and(eq(parentStudentLinks.schoolId, schoolId), eq(parentStudentLinks.parentId, parentId))
        ),
      tx.select().from(students).where(eq(students.schoolId, schoolId)),
      tx.select().from(classesStreams).where(eq(classesStreams.schoolId, schoolId)),
    ]);

    const school = schoolRows[0];
    const parent = parentRows[0];
    if (!school || !parent) {
      throw new NotFoundError('Parent account not found in this school.');
    }
    if (parent.status === 'deactivated' || parent.status === 'suspended') {
      throw new ValidationAppError(
        'Reactivate this suspended/deactivated account before issuing a new activation code.'
      );
    }

    await tx
      .update(parentAccounts)
      .set({
        activationCodeHash,
        activationExpiresAt: expiresAt,
        activationUsedAt: null,
        updatedAt: new Date(),
      })
      .where(and(eq(parentAccounts.schoolId, schoolId), eq(parentAccounts.id, parentId)));

    const stuMap = new Map(stuRows.map((s) => [s.id, s]));
    const clsMap = new Map(clsRows.map((c) => [c.id, c]));
    const linked = buildLinkedChildrenList(linkRows, stuMap, clsMap);
    const portalBase = normalizeOriginUrl(origin);

    return {
      parentUid: parent.uid,
      slip: {
        parentId: parent.id,
        schoolId,
        schoolCode: school.schoolCode,
        schoolName: school.name,
        fullName: parent.fullName,
        username: parent.username,
        phone: parent.phone,
        activationCode,
        expiresAt: expiresAt.toISOString(),
        portalUrl: portalBase ? `${portalBase}/?activate_parent=1` : '/?activate_parent=1',
        linkedChildren: linked.map((c) => ({
          fullName: c.fullName,
          admissionNo: c.admissionNo,
          className: c.className,
          relationship: c.relationship,
        })),
      },
    };
  });

  await revokeUserSessionsByUid(slip.parentUid);

  await recordAuditLog({
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    schoolId,
    action: 'PARENT_ACTIVATION_CODE_ISSUED',
    details: `Issued new printable activation code for parent ${slip.slip.username} (${slip.slip.fullName}).`,
  });

  return slip.slip;
}

export async function resetParentPasswordByAdmin(
  schoolId: string,
  parentId: string,
  actor: TenantActorContext,
  providedPassword?: string
): Promise<{ parentId: string; username: string; fullName: string; temporaryPassword: string }> {
  const tempPassword =
    providedPassword?.trim() ||
    `SF${generateOpaqueToken(5)
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 6)}9!`;

  const strengthErr = validatePasswordStrength(tempPassword);
  if (strengthErr) {
    throw new ValidationAppError(strengthErr);
  }

  const res = await withTenantScope(schoolId, async (tx) => {
    const existingRows = await tx
      .select()
      .from(parentAccounts)
      .where(and(eq(parentAccounts.schoolId, schoolId), eq(parentAccounts.id, parentId)))
      .limit(1);
    const parent = existingRows[0];
    if (!parent) {
      throw new NotFoundError('Parent account not found.');
    }

    const nextHash = await hashPassword(tempPassword);
    await tx
      .update(parentAccounts)
      .set({
        passwordHash: nextHash,
        activationCodeHash: null,
        mustChangePassword: true,
        status: 'active',
        updatedAt: new Date(),
      })
      .where(and(eq(parentAccounts.schoolId, schoolId), eq(parentAccounts.id, parentId)));

    await revokeUserSessionsByUid(parent.uid);

    return {
      parentId: parent.id,
      username: parent.username,
      fullName: parent.fullName,
      temporaryPassword: tempPassword,
    };
  });

  await recordAuditLog({
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    schoolId,
    action: 'PARENT_PASSWORD_ADMIN_RESET',
    details: `Administrator reset password for parent ${res.username} (${res.fullName}); password change required on next sign-in.`,
  });

  return res;
}

export async function activateParentAccountSelfService(params: {
  schoolCode: string;
  username: string;
  activationCode: string;
  newPassword: string;
}): Promise<{
  schoolId: string;
  schoolCode: string;
  parent: typeof parentAccounts.$inferSelect;
}> {
  const strengthErr = validatePasswordStrength(params.newPassword);
  if (strengthErr) {
    throw new ValidationAppError(strengthErr);
  }

  const cleanSchoolCode = params.schoolCode.trim().toUpperCase();
  const cleanUsername = params.username.trim().toLowerCase();
  const cleanCodeHash = sha256Hex(normalizeActivationCode(params.activationCode));

  const schoolRows = await db
    .select()
    .from(schools)
    .where(sql`upper(trim(${schools.schoolCode})) = ${cleanSchoolCode}`)
    .limit(1);
  const school = schoolRows[0];
  if (!school) {
    throw new ValidationAppError('Invalid school code, username, or activation code.');
  }

  const passwordHash = await hashPassword(params.newPassword.trim());
  const now = new Date();

  const updated = await withTenantScope(school.id, async (tx) => {
    const parentRows = await tx
      .select()
      .from(parentAccounts)
      .where(
        and(
          eq(parentAccounts.schoolId, school.id),
          sql`lower(trim(${parentAccounts.username})) = ${cleanUsername}`
        )
      )
      .limit(1);
    const parent = parentRows[0];
    if (!parent) {
      throw new ValidationAppError('Invalid school code, username, or activation code.');
    }

    if (parent.status === 'suspended' || parent.status === 'deactivated') {
      throw new PermissionError(
        'This parent account is currently suspended or deactivated. Contact the school office.'
      );
    }

    if (!parent.activationCodeHash || parent.activationUsedAt) {
      throw new ValidationAppError(
        'This activation code has already been used or cleared. Request a fresh slip from the school.'
      );
    }

    if (!parent.activationExpiresAt || Date.now() > parent.activationExpiresAt.getTime()) {
      throw new ValidationAppError(
        'This activation code has expired. Request a new activation sheet from the school office.'
      );
    }

    if (!timingSafeEqualHex(cleanCodeHash, parent.activationCodeHash)) {
      throw new ValidationAppError('Invalid school code, username, or activation code.');
    }

    const [updatedRow] = await tx
      .update(parentAccounts)
      .set({
        passwordHash,
        activationCodeHash: null,
        activationUsedAt: now,
        status: 'active',
        mustChangePassword: false,
        lastLoginAt: now,
        updatedAt: now,
      })
      .where(and(eq(parentAccounts.schoolId, school.id), eq(parentAccounts.id, parent.id)))
      .returning();
    return updatedRow;
  });

  await revokeUserSessionsByUid(updated.uid, now.getTime() - 1);

  await recordAuditLog({
    userId: updated.uid,
    userEmail: updated.email || updated.username,
    userRole: 'parent',
    schoolId: school.id,
    action: 'PARENT_ACCOUNT_ACTIVATED',
    details: `Parent ${updated.fullName} (${updated.username}) completed self-service account activation without SMS.`,
  });

  return {
    schoolId: school.id,
    schoolCode: school.schoolCode,
    parent: updated,
  };
}

/* -------------------------------------------------------------------------- */
/* 4. Report Card Versioning & QR Token Lifecycle                             */
/* -------------------------------------------------------------------------- */

function mapReportVersionRow(
  row: typeof reportCardVersions.$inferSelect,
  exam?: { name: string; term: string; academicYear: string } | null,
  cls?: { name: string } | null,
  stu?: { fullName: string; admissionNo: string } | null,
  origin?: string
): ReportCardVersionSummary {
  const snapshot = row.snapshotJson;
  const unsealed = row.status === 'published' ? unsealSecretToken(row.encryptedToken) : null;
  return {
    id: row.id,
    schoolId: row.schoolId,
    examId: row.examId,
    examName: exam?.name || snapshot?.exam?.name || row.examId,
    term: exam?.term || snapshot?.exam?.term || '',
    academicYear: exam?.academicYear || snapshot?.exam?.academicYear || '',
    classId: row.classId,
    className: cls?.name || snapshot?.classInfo?.name || row.classId,
    studentId: row.studentId,
    studentName: stu?.fullName || snapshot?.studentResult?.name || 'Student',
    admissionNo: stu?.admissionNo || snapshot?.studentResult?.admissionNo || '',
    versionNumber: row.versionNumber,
    status: row.status as ReportCardVersionStatus,
    tokenHint: row.tokenHint,
    qrUrl: unsealed ? buildReportQrUrl(unsealed, origin) : null,
    supersededByVersionId: row.supersededByVersionId ?? null,
    revokedReason: row.revokedReason ?? null,
    issuedBy: row.issuedBy,
    issuedAt: row.issuedAt.toISOString(),
    approvedBy: row.approvedBy ?? null,
    approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function issueReportCardVersionsForExam(
  schoolId: string,
  examId: string,
  actor: TenantActorContext,
  options?: {
    classId?: string;
    studentIds?: string[];
    origin?: string;
    onlyIfPublished?: boolean;
  }
): Promise<{
  issuedCount: number;
  supersededCount: number;
  versions: ReportCardVersionSummary[];
}> {
  const workspace = await getExamReportWorkspaceData(
    schoolId,
    examId,
    options?.classId,
    options?.studentIds
  );
  const { school, exam, settings } = workspace;

  const design = await getOrInitSchoolIdCardDesign(schoolId);
  const targetClasses = workspace.classes.filter((cls) => {
    if (options?.classId && cls.id !== options.classId) return false;
    if (!exam.classIds.includes(cls.id)) return false;
    return true;
  });

  const tenantDbView = {
    users: workspace.users,
    loginActivity: [],
    subjects: workspace.subjects,
    combinations: workspace.combinations,
    classes: workspace.classes,
    students: workspace.students,
    exams: [exam],
    marksheets: workspace.marksheets,
    studentRemarks: workspace.studentRemarks,
    settings,
    reportsGeneratedCount: school.reportsGeneratedCount,
  };

  const explicitStudents = options?.studentIds?.length ? new Set(options.studentIds) : null;
  let issuedCount = 0;
  let supersededCount = 0;
  const createdSummaries: ReportCardVersionSummary[] = [];

  await withTenantScope(schoolId, async (tx) => {
    for (const cls of targetClasses) {
      const classMarksheets = workspace.marksheets.filter(
        (m) => m.examId === exam.id && m.classId === cls.id
      );

      let targetStatus: ReportCardVersionStatus;
      const hasPublishedSheet = classMarksheets.some((m) => m.status === 'published');
      const hasSubmittedOrApprovedSheet = classMarksheets.some(
        (m) => m.status === 'submitted' || m.status === 'approved'
      );

      if (exam.published || hasPublishedSheet) {
        targetStatus = 'published';
      } else if (hasSubmittedOrApprovedSheet) {
        targetStatus = 'pending_approval';
      } else {
        targetStatus = 'draft';
      }

      if (options?.onlyIfPublished && targetStatus !== 'published') {
        continue;
      }

      const { examClass, entryMap } = buildExamClassView(exam, cls, tenantDbView);
      if (examClass.students.length === 0) continue;

      const summary = calculateClassPerformance(examClass, settings, entryMap);
      const gradingScale: GradeBand[] =
        cls.level === 'alevel' ? settings.alevelGradingScale : settings.olevelGradingScale;

      for (const sr of summary.studentResults) {
        if (explicitStudents && !explicitStudents.has(sr.studentId)) continue;

        const existingVersions = await tx
          .select()
          .from(reportCardVersions)
          .where(
            and(
              eq(reportCardVersions.schoolId, schoolId),
              eq(reportCardVersions.examId, exam.id),
              eq(reportCardVersions.studentId, sr.studentId)
            )
          )
          .orderBy(desc(reportCardVersions.versionNumber));

        const maxVersion = existingVersions[0]?.versionNumber ?? 0;
        const nextVersionNumber = maxVersion + 1;
        const newVersionId = `rcv-${Date.now().toString(36)}-${generateOpaqueToken(6)}`;
        const rawToken = generateOpaqueToken(24);
        const tokenHash = sha256Hex(rawToken);
        const encryptedToken = sealSecretToken(rawToken);
        const tokenHint = maskOpaqueTokenHint(rawToken);

        const prevPublished = existingVersions.filter(
          (v) => v.status === 'published' || v.status === 'pending_approval' || v.status === 'draft'
        );
        for (const prev of prevPublished) {
          await tx
            .update(reportCardVersions)
            .set({
              status: prev.status === 'published' ? 'superseded' : 'revoked',
              supersededByVersionId: newVersionId,
              revokedReason:
                prev.status === 'published'
                  ? `Superseded by report version v${nextVersionNumber}`
                  : 'Replaced by newer report version',
              updatedAt: new Date(),
            })
            .where(eq(reportCardVersions.id, prev.id));
          if (prev.status === 'published') {
            supersededCount += 1;
          }
        }

        const storedPhotoRef = normalizeMediaRefForStorage(sr.photoDataUrl);
        const storedBadgeRef =
          normalizeMediaRefForStorage(settings.badgeDataUrl || design.logoUrl || school.logoUrl) ||
          null;
        const storedCustomLogoRef = normalizeMediaRefForStorage(
          settings.reportLayout.customLogoDataUrl
        );

        const snapshot: ReportCardSnapshotPayload = {
          exam: {
            id: exam.id,
            name: exam.name,
            examType: exam.examType,
            term: exam.term,
            academicYear: exam.academicYear,
            examDate: exam.examDate,
          },
          classInfo: {
            id: cls.id,
            name: cls.name,
            level: cls.level,
            classTeacher: examClass.classTeacher,
          },
          subjects: examClass.subjects,
          studentResult: {
            ...sr,
            photoDataUrl: storedPhotoRef ?? undefined,
          },
          classSize: summary.studentResults.length,
          classMeanPercent: summary.classMeanPercent,
          gradingScale,
          settingsSnapshot: {
            schoolName: settings.schoolName || school.name,
            schoolAddress: settings.schoolAddress || school.address,
            schoolPhone: settings.schoolPhone || school.phone,
            schoolEmail: settings.schoolEmail || school.email,
            principalName: settings.principalName || school.principalName,
            dosName: settings.dosName || school.dosName,
            badgeDataUrl: storedBadgeRef,
            primaryColor: normalizeHexColor(
              settings.uniformPrimaryColor || school.primaryColor,
              DEFAULT_UNIFORM_PRIMARY
            ),
            secondaryColor: normalizeHexColor(
              settings.uniformSecondaryColor || school.secondaryColor,
              DEFAULT_UNIFORM_SECONDARY
            ),
            alevelPolicy: settings.alevelPolicy,
            reportLayout: {
              ...settings.reportLayout,
              customLogoDataUrl: storedCustomLogoRef ?? undefined,
            },
          },
        };

        const now = new Date();
        const [inserted] = await tx
          .insert(reportCardVersions)
          .values({
            id: newVersionId,
            schoolId,
            examId: exam.id,
            classId: cls.id,
            studentId: sr.studentId,
            versionNumber: nextVersionNumber,
            status: targetStatus,
            tokenHash,
            encryptedToken,
            tokenHint,
            snapshotJson: snapshot,
            issuedBy: actor.name || actor.uid,
            issuedAt: now,
            approvedBy: targetStatus === 'published' ? actor.name || actor.uid : null,
            approvedAt: targetStatus === 'published' ? now : null,
          })
          .returning();

        issuedCount += 1;
        createdSummaries.push(
          mapReportVersionRow(
            inserted,
            exam,
            cls,
            { fullName: sr.name, admissionNo: sr.admissionNo },
            options?.origin
          )
        );
      }
    }
  });

  if (issuedCount > 0) {
    await recordAuditLog({
      userId: actor.uid,
      userEmail: actor.email,
      userRole: actor.role,
      schoolId,
      action: 'REPORT_VERSIONS_ISSUED',
      details: `Issued ${issuedCount} versioned report QR record(s) for ${exam.name} (${supersededCount} prior published report(s) superseded).`,
    });
  }

  return {
    issuedCount,
    supersededCount,
    versions: createdSummaries,
  };
}

export async function revokeReportCardVersion(
  schoolId: string,
  versionId: string,
  reason: string,
  actor: TenantActorContext
): Promise<ReportCardVersionSummary> {
  const updated = await withTenantScope(schoolId, async (tx) => {
    const existingRows = await tx
      .select()
      .from(reportCardVersions)
      .where(and(eq(reportCardVersions.schoolId, schoolId), eq(reportCardVersions.id, versionId)))
      .limit(1);
    const row = existingRows[0];
    if (!row) {
      throw new NotFoundError('Report card version not found in this school.');
    }

    const [saved] = await tx
      .update(reportCardVersions)
      .set({
        status: 'revoked',
        revokedReason: reason.trim(),
        updatedAt: new Date(),
      })
      .where(and(eq(reportCardVersions.schoolId, schoolId), eq(reportCardVersions.id, versionId)))
      .returning();

    return mapReportVersionRow(saved);
  });

  await recordAuditLog({
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    schoolId,
    action: 'REPORT_VERSION_REVOKED',
    details: `Revoked report version v${updated.versionNumber} (${updated.tokenHint}) for ${updated.studentName}. Reason: ${reason.trim()}`,
  });

  return updated;
}

export async function getPublishedReportTokensForClass(
  schoolId: string,
  examId: string,
  classId: string,
  studentIds: string[],
  origin?: string
): Promise<Record<string, { versionId: string; versionNumber: number; qrUrl: string }>> {
  const rows = await withTenantScope(schoolId, async (tx) =>
    tx
      .select()
      .from(reportCardVersions)
      .where(
        and(
          eq(reportCardVersions.schoolId, schoolId),
          eq(reportCardVersions.examId, examId),
          eq(reportCardVersions.classId, classId),
          eq(reportCardVersions.status, 'published')
        )
      )
      .orderBy(desc(reportCardVersions.versionNumber))
  );

  const targetSet = new Set(studentIds);
  const result: Record<string, { versionId: string; versionNumber: number; qrUrl: string }> = {};
  for (const row of rows) {
    if (!targetSet.has(row.studentId) || result[row.studentId]) continue;
    const rawToken = unsealSecretToken(row.encryptedToken);
    if (!rawToken) continue;
    result[row.studentId] = {
      versionId: row.id,
      versionNumber: row.versionNumber,
      qrUrl: buildReportQrUrl(rawToken, origin),
    };
  }
  return result;
}

export async function getParentAccessOverviewForSchool(
  schoolId: string,
  origin?: string
): Promise<{
  versions: ReportCardVersionSummary[];
  recentAccessLogs: Array<{
    id: string;
    userId: string;
    userEmail: string;
    userRole: string;
    action: string;
    details: string;
    timestamp: string;
  }>;
  parentCount: number;
  activeParentCount: number;
  activeStudentQrCount: number;
}> {
  return withTenantScope(schoolId, async (tx) => {
    const [versionRows, examRows, clsRows, stuRows, parentRows, studentQrRows, logsRows] =
      await Promise.all([
        tx
          .select()
          .from(reportCardVersions)
          .where(eq(reportCardVersions.schoolId, schoolId))
          .orderBy(desc(reportCardVersions.issuedAt))
          .limit(500),
        tx.select().from(examinations).where(eq(examinations.schoolId, schoolId)),
        tx.select().from(classesStreams).where(eq(classesStreams.schoolId, schoolId)),
        tx.select().from(students).where(eq(students.schoolId, schoolId)),
        tx
          .select({ status: parentAccounts.status })
          .from(parentAccounts)
          .where(eq(parentAccounts.schoolId, schoolId)),
        tx
          .select({ id: studentQrTokens.id })
          .from(studentQrTokens)
          .where(and(eq(studentQrTokens.schoolId, schoolId), eq(studentQrTokens.status, 'active'))),
        tx
          .select()
          .from(auditLogs)
          .where(
            and(
              eq(auditLogs.schoolId, schoolId),
              inArray(auditLogs.action, [
                'PARENT_ACCOUNT_CREATED',
                'PARENT_ACCOUNT_UPDATED',
                'PARENT_ACCOUNT_ACTIVATED',
                'PARENT_ACTIVATION_CODE_ISSUED',
                'PARENT_PASSWORD_ADMIN_RESET',
                'PARENT_REPORT_VIEWED',
                'PARENT_REPORT_DOWNLOADED',
                'PARENT_REPORT_ACCESS_DENIED',
                'PARENT_QR_SCANNED',
                'PARENT_QR_SCANNED_REVOKED',
                'PARENT_QR_ACCESS_DENIED',
                'STUDENT_QR_REPLACED',
                'REPORT_VERSIONS_ISSUED',
                'REPORT_VERSION_REVOKED',
              ])
            )
          )
          .orderBy(desc(auditLogs.timestamp))
          .limit(100),
      ]);

    const examMap = new Map(examRows.map((e) => [e.id, e]));
    const clsMap = new Map(clsRows.map((c) => [c.id, c]));
    const stuMap = new Map(stuRows.map((s) => [s.id, s]));

    return {
      versions: versionRows.map((v) =>
        mapReportVersionRow(
          v,
          examMap.get(v.examId),
          clsMap.get(v.classId),
          stuMap.get(v.studentId),
          origin
        )
      ),
      recentAccessLogs: logsRows.map((l) => ({
        id: l.id,
        userId: l.userId,
        userEmail: l.userEmail,
        userRole: l.userRole,
        action: l.action,
        details: l.details,
        timestamp: l.timestamp.toISOString(),
      })),
      parentCount: parentRows.length,
      activeParentCount: parentRows.filter((p) => p.status === 'active').length,
      activeStudentQrCount: studentQrRows.length,
    };
  });
}

/* -------------------------------------------------------------------------- */
/* 5. Public Non-PII QR Preview & Authenticated Parent Portal Services        */
/* -------------------------------------------------------------------------- */

export async function getPublicQrPreview(params: {
  type: 'student' | 'report';
  token: string;
}): Promise<PublicQrPreviewResponse> {
  const cleanToken = params.token.trim();
  if (!cleanToken || cleanToken.length < 12 || cleanToken.length > 512) {
    return {
      valid: false,
      type: params.type,
      qrStatus: 'invalid',
      message: 'QR verification code is invalid or incomplete.',
      school: null,
    };
  }

  const hash = sha256Hex(cleanToken);

  if (params.type === 'student') {
    const rows = await withPlatformScope('public_qr_preview', async (tx) =>
      tx
        .select({
          tokenStatus: studentQrTokens.status,
          school: schools,
        })
        .from(studentQrTokens)
        .innerJoin(schools, eq(studentQrTokens.schoolId, schools.id))
        .where(eq(studentQrTokens.tokenHash, hash))
        .limit(1)
    );

    const row = rows[0];
    if (!row) {
      return {
        valid: false,
        type: 'student',
        qrStatus: 'invalid',
        message: 'Student ID QR code could not be recognised.',
        school: null,
      };
    }

    if (row.tokenStatus === 'revoked') {
      return {
        valid: false,
        type: 'student',
        qrStatus: 'revoked',
        message:
          'This Student ID QR card has been revoked by the school (lost or replaced). Sign in or contact the school office.',
        school: await resolvePublicBranding(row.school),
      };
    }

    return {
      valid: true,
      type: 'student',
      qrStatus: 'active',
      message:
        'Valid Student ID QR detected. Sign in with your Parent / Guardian account to view academic reports.',
      school: await resolvePublicBranding(row.school),
    };
  }

  const rows = await withPlatformScope('public_qr_preview', async (tx) =>
    tx
      .select({
        status: reportCardVersions.status,
        school: schools,
      })
      .from(reportCardVersions)
      .innerJoin(schools, eq(reportCardVersions.schoolId, schools.id))
      .where(eq(reportCardVersions.tokenHash, hash))
      .limit(1)
  );

  const row = rows[0];
  if (!row) {
    return {
      valid: false,
      type: 'report',
      qrStatus: 'invalid',
      message: 'Report card QR verification code could not be recognised.',
      school: null,
    };
  }

  const status = row.status as ReportCardVersionStatus;
  if (status === 'revoked') {
    return {
      valid: false,
      type: 'report',
      qrStatus: 'revoked',
      message:
        'This report card version has been revoked by the school. Sign in to the Parent Portal to view any valid updated report.',
      school: await resolvePublicBranding(row.school),
    };
  }
  if (status === 'superseded') {
    return {
      valid: true,
      type: 'report',
      qrStatus: 'superseded',
      message:
        'A newer corrected version of this report card is available. Sign in as a linked parent to inspect this archive or open the latest report.',
      school: await resolvePublicBranding(row.school),
    };
  }
  if (status !== 'published') {
    return {
      valid: false,
      type: 'report',
      qrStatus: 'not_published',
      message: 'This report card is not yet approved and published for parent viewing.',
      school: await resolvePublicBranding(row.school),
    };
  }

  return {
    valid: true,
    type: 'report',
    qrStatus: 'published',
    message:
      'Authentic Report Card QR detected. Sign in with your linked Parent / Guardian account to open this report.',
    school: await resolvePublicBranding(row.school),
  };
}

export async function getParentPortalBootstrap(
  schoolId: string,
  parentUid: string
): Promise<ParentPortalBootstrap> {
  return withTenantScope(schoolId, async (tx) => {
    const [schoolRows, parentRows] = await Promise.all([
      tx.select().from(schools).where(eq(schools.id, schoolId)).limit(1),
      tx
        .select()
        .from(parentAccounts)
        .where(and(eq(parentAccounts.schoolId, schoolId), eq(parentAccounts.uid, parentUid)))
        .limit(1),
    ]);

    const school = schoolRows[0];
    const parent = parentRows[0];
    if (!school || !parent) {
      throw new PermissionError('Parent account not found in this school.');
    }

    const linkRows = await tx
      .select()
      .from(parentStudentLinks)
      .where(
        and(
          eq(parentStudentLinks.schoolId, schoolId),
          eq(parentStudentLinks.parentId, parent.id),
          eq(parentStudentLinks.status, 'active')
        )
      );

    const linkedStudentIds = linkRows.map((l) => l.studentId);
    let childrenOverview: ParentChildReportOverview[] = [];

    if (linkedStudentIds.length > 0) {
      const [stuRows, clsRows, examRows, versionRows] = await Promise.all([
        tx
          .select()
          .from(students)
          .where(and(eq(students.schoolId, schoolId), inArray(students.id, linkedStudentIds))),
        tx.select().from(classesStreams).where(eq(classesStreams.schoolId, schoolId)),
        tx.select().from(examinations).where(eq(examinations.schoolId, schoolId)),
        tx
          .select()
          .from(reportCardVersions)
          .where(
            and(
              eq(reportCardVersions.schoolId, schoolId),
              inArray(reportCardVersions.studentId, linkedStudentIds),
              eq(reportCardVersions.status, 'published')
            )
          )
          .orderBy(desc(reportCardVersions.issuedAt)),
      ]);

      const stuMap = new Map(stuRows.map((s) => [s.id, s]));
      const clsMap = new Map(clsRows.map((c) => [c.id, c]));
      const examMap = new Map(examRows.map((e) => [e.id, e]));

      const linkedList = buildLinkedChildrenList(linkRows, stuMap, clsMap);
      childrenOverview = linkedList.map((child) => {
        const allowResults = child.canViewResults !== false;
        const childVersions = allowResults
          ? versionRows
              .filter((v) => v.studentId === child.studentId)
              .map((v) =>
                mapReportVersionRow(
                  v,
                  examMap.get(v.examId),
                  clsMap.get(v.classId),
                  stuMap.get(v.studentId)
                )
              )
          : [];
        return {
          child,
          latestPublishedReport: childVersions[0] ?? null,
          publishedReports: childVersions,
        };
      });

      return {
        parent: {
          id: parent.id,
          uid: parent.uid,
          fullName: parent.fullName,
          username: parent.username,
          phone: parent.phone,
          email: parent.email ?? null,
          status: parent.status as ParentAccountStatus,
          mustChangePassword: Boolean(parent.mustChangePassword),
        },
        school: {
          ...toPublicBranding(school),
          motto: school.motto,
          address: school.address,
          phone: school.phone,
          email: school.email,
          academicYear: school.academicYear,
          termName: school.termName,
        },
        children: childrenOverview,
      };
    }

    return {
      parent: {
        id: parent.id,
        uid: parent.uid,
        fullName: parent.fullName,
        username: parent.username,
        phone: parent.phone,
        email: parent.email ?? null,
        status: parent.status as ParentAccountStatus,
        mustChangePassword: Boolean(parent.mustChangePassword),
      },
      school: {
        ...toPublicBranding(school),
        motto: school.motto,
        address: school.address,
        phone: school.phone,
        email: school.email,
        academicYear: school.academicYear,
        termName: school.termName,
      },
      children: childrenOverview,
    };
  });
}

async function assertParentLinkedToStudentTx(
  tx: DbTransaction,
  schoolId: string,
  parentUid: string,
  studentId: string
): Promise<{
  parent: typeof parentAccounts.$inferSelect;
  link: typeof parentStudentLinks.$inferSelect;
}> {
  const parentRows = await tx
    .select()
    .from(parentAccounts)
    .where(and(eq(parentAccounts.schoolId, schoolId), eq(parentAccounts.uid, parentUid)))
    .limit(1);
  const parent = parentRows[0];
  if (!parent || parent.status !== 'active') {
    throw new PermissionError('Active parent account required.');
  }

  const linkRows = await tx
    .select()
    .from(parentStudentLinks)
    .where(
      and(
        eq(parentStudentLinks.schoolId, schoolId),
        eq(parentStudentLinks.parentId, parent.id),
        eq(parentStudentLinks.studentId, studentId)
      )
    )
    .limit(1);
  const link = linkRows[0];
  if (!link || link.status !== 'active') {
    await recordAuditLog({
      userId: parent.uid,
      userEmail: parent.email || parent.username,
      userRole: 'parent',
      schoolId,
      action: 'PARENT_REPORT_ACCESS_DENIED',
      details: `Blocked parent ${parent.username} from accessing unlinked or suspended student link ${studentId}.`,
    });
    throw new PermissionError('This child is not linked to your account. Please contact the school.');
  }

  return { parent, link };
}

async function fetchParentChildPublishedReportsTx(
  tx: DbTransaction,
  schoolId: string,
  studentId: string
): Promise<ReportCardVersionSummary[]> {
  const [versions, examRows, clsRows, stuRows] = await Promise.all([
    tx
      .select()
      .from(reportCardVersions)
      .where(
        and(
          eq(reportCardVersions.schoolId, schoolId),
          eq(reportCardVersions.studentId, studentId),
          eq(reportCardVersions.status, 'published')
        )
      )
      .orderBy(desc(reportCardVersions.issuedAt)),
    tx.select().from(examinations).where(eq(examinations.schoolId, schoolId)),
    tx.select().from(classesStreams).where(eq(classesStreams.schoolId, schoolId)),
    tx
      .select()
      .from(students)
      .where(and(eq(students.schoolId, schoolId), eq(students.id, studentId))),
  ]);

  const examMap = new Map(examRows.map((e) => [e.id, e]));
  const clsMap = new Map(clsRows.map((c) => [c.id, c]));
  const stu = stuRows[0];

  return versions.map((v) =>
    mapReportVersionRow(v, examMap.get(v.examId), clsMap.get(v.classId), stu)
  );
}

export async function getParentChildPublishedReports(
  schoolId: string,
  parentUid: string,
  studentId: string
): Promise<ReportCardVersionSummary[]> {
  return withTenantScope(schoolId, async (tx) => {
    await assertParentLinkedToStudentTx(tx, schoolId, parentUid, studentId);
    return fetchParentChildPublishedReportsTx(tx, schoolId, studentId);
  });
}

export async function getParentReportVersionDetail(
  schoolId: string,
  parentUid: string,
  studentId: string,
  versionId: string,
  origin?: string
): Promise<ParentResolvedReportDetail> {
  const detail = await withTenantScope(schoolId, async (tx) => {
    const { parent } = await assertParentLinkedToStudentTx(tx, schoolId, parentUid, studentId);

    const rowRows = await tx
      .select()
      .from(reportCardVersions)
      .where(
        and(
          eq(reportCardVersions.schoolId, schoolId),
          eq(reportCardVersions.studentId, studentId),
          eq(reportCardVersions.id, versionId)
        )
      )
      .limit(1);
    const row = rowRows[0];
    if (!row) {
      throw new NotFoundError('Report card version not found.');
    }

    if (row.status !== 'published') {
      throw new PermissionError('Only approved and published report cards can be viewed.');
    }

    const allPublished = await fetchParentChildPublishedReportsTx(tx, schoolId, studentId);
    const latestForExam = allPublished.find((r) => r.examId === row.examId);
    const hasNewer = Boolean(latestForExam && latestForExam.id !== row.id);

    return {
      parent,
      row,
      detail: {
        accessType: 'portal' as const,
        qrStatus: 'valid' as const,
        hasNewerVersion: hasNewer,
        latestVersionId: latestForExam?.id ?? row.id,
        version: mapReportVersionRow(row, null, null, null, origin),
        snapshot: resolveSnapshotMediaUrls(row.snapshotJson),
        allPublishedForChild: allPublished,
      },
    };
  });

  await recordAuditLog({
    userId: detail.parent.uid,
    userEmail: detail.parent.email || detail.parent.username,
    userRole: 'parent',
    schoolId,
    action: 'PARENT_REPORT_VIEWED',
    details: `Parent ${detail.parent.username} viewed published report v${detail.row.versionNumber} for student ${studentId} (exam ${detail.row.examId}).`,
  });

  return detail.detail;
}

export async function logParentReportDownload(
  schoolId: string,
  parentUid: string,
  studentId: string,
  versionId: string
): Promise<void> {
  const { parent, versionNumber } = await withTenantScope(schoolId, async (tx) => {
    const { parent: parentRow } = await assertParentLinkedToStudentTx(
      tx,
      schoolId,
      parentUid,
      studentId
    );
    const rows = await tx
      .select()
      .from(reportCardVersions)
      .where(
        and(
          eq(reportCardVersions.schoolId, schoolId),
          eq(reportCardVersions.studentId, studentId),
          eq(reportCardVersions.id, versionId),
          eq(reportCardVersions.status, 'published')
        )
      )
      .limit(1);
    if (!rows[0]) {
      throw new PermissionError('Report is not available for download.');
    }
    return { parent: parentRow, versionNumber: rows[0].versionNumber };
  });

  await recordAuditLog({
    userId: parent.uid,
    userEmail: parent.email || parent.username,
    userRole: 'parent',
    schoolId,
    action: 'PARENT_REPORT_DOWNLOADED',
    details: `Parent ${parent.username} downloaded PDF for report v${versionNumber} (student ${studentId}).`,
  });
}

export async function resolveParentScannedQr(
  schoolId: string,
  parentUid: string,
  params: { type: 'student' | 'report'; token: string; origin?: string }
): Promise<
  | ParentResolvedReportDetail
  | { qrStatus: 'revoked'; revokedReason: string | null; message: string; studentId?: string }
> {
  const cleanToken = params.token.trim();
  if (!cleanToken) {
    throw new ValidationAppError('Missing QR code token.');
  }

  const tokenHash = sha256Hex(cleanToken);

  return withTenantScope(schoolId, async (tx) => {
    const parentRows = await tx
      .select()
      .from(parentAccounts)
      .where(and(eq(parentAccounts.schoolId, schoolId), eq(parentAccounts.uid, parentUid)))
      .limit(1);
    const parent = parentRows[0];
    if (!parent || parent.status !== 'active') {
      throw new PermissionError('Active parent account required.');
    }

    if (params.type === 'student') {
      const tokenRows = await tx
        .select()
        .from(studentQrTokens)
        .where(
          and(eq(studentQrTokens.schoolId, schoolId), eq(studentQrTokens.tokenHash, tokenHash))
        )
        .limit(1);
      const tokenRow = tokenRows[0];
      if (!tokenRow) {
        throw new ValidationAppError('Student ID QR code is invalid or unknown.');
      }

      await assertParentLinkedToStudentTx(tx, schoolId, parentUid, tokenRow.studentId);

      if (tokenRow.status === 'revoked') {
        await recordAuditLog({
          userId: parent.uid,
          userEmail: parent.email || parent.username,
          userRole: 'parent',
          schoolId,
          action: 'PARENT_QR_SCANNED_REVOKED',
          details: `Parent ${parent.username} scanned revoked Student ID QR (${tokenRow.tokenHint}) for student ${tokenRow.studentId}.`,
        });
        throw new PermissionError(
          `This Student ID card QR code was revoked${tokenRow.revokedReason ? ` (${tokenRow.revokedReason})` : ''}. Please use the replacement ID card.`
        );
      }

      const published = await fetchParentChildPublishedReportsTx(tx, schoolId, tokenRow.studentId);
      if (published.length === 0) {
        throw new ValidationAppError(
          'Student ID verified, but no approved report card has been published for this student yet.'
        );
      }

      const latest = published[0];
      const [latestDbRow] = await tx
        .select()
        .from(reportCardVersions)
        .where(and(eq(reportCardVersions.schoolId, schoolId), eq(reportCardVersions.id, latest.id)))
        .limit(1);

      await recordAuditLog({
        userId: parent.uid,
        userEmail: parent.email || parent.username,
        userRole: 'parent',
        schoolId,
        action: 'PARENT_QR_SCANNED',
        details: `Parent ${parent.username} scanned Student ID QR (${tokenRow.tokenHint}) for student ${tokenRow.studentId}.`,
      });

      return {
        accessType: 'student_qr',
        qrStatus: 'valid',
        message: 'Verified via Student ID QR code.',
        hasNewerVersion: false,
        latestVersionId: latest.id,
        version: latest,
        snapshot: resolveSnapshotMediaUrls(latestDbRow?.snapshotJson),
        allPublishedForChild: published,
      };
    }

    // Report QR scan (strictly tenant-isolated via withTenantScope + schoolId filter)
    const rcvRows = await tx
      .select()
      .from(reportCardVersions)
      .where(
        and(eq(reportCardVersions.schoolId, schoolId), eq(reportCardVersions.tokenHash, tokenHash))
      )
      .limit(1);
    const rcv = rcvRows[0];
    if (!rcv) {
      throw new ValidationAppError('Report card QR code is invalid or unknown.');
    }

    await assertParentLinkedToStudentTx(tx, schoolId, parentUid, rcv.studentId);

    if (rcv.status === 'draft' || rcv.status === 'pending_approval') {
      await recordAuditLog({
        userId: parent.uid,
        userEmail: parent.email || parent.username,
        userRole: 'parent',
        schoolId,
        action: 'PARENT_QR_ACCESS_DENIED',
        details: `Blocked access to unpublished (${rcv.status}) report QR ${rcv.tokenHint} for student ${rcv.studentId}.`,
      });
      throw new PermissionError('This report card has not yet been approved and published.');
    }

    const allPublished = await fetchParentChildPublishedReportsTx(tx, schoolId, rcv.studentId);
    const latestForExam =
      allPublished.find((r) => r.examId === rcv.examId) ?? allPublished[0] ?? null;

    if (rcv.status === 'revoked') {
      await recordAuditLog({
        userId: parent.uid,
        userEmail: parent.email || parent.username,
        userRole: 'parent',
        schoolId,
        action: 'PARENT_QR_SCANNED_REVOKED',
        details: `Parent ${parent.username} scanned revoked report QR v${rcv.versionNumber} (${rcv.tokenHint}).`,
      });
      throw new PermissionError(
        `This report card has been revoked${rcv.revokedReason ? `: ${rcv.revokedReason}` : '.'}`
      );
    }

    if (rcv.status === 'superseded') {
      await recordAuditLog({
        userId: parent.uid,
        userEmail: parent.email || parent.username,
        userRole: 'parent',
        schoolId,
        action: 'PARENT_QR_SCANNED',
        details: `Parent ${parent.username} scanned superseded report QR v${rcv.versionNumber} (${rcv.tokenHint}); indicated newer report ${latestForExam?.id ?? 'available'}.`,
      });
      return {
        accessType: 'report_qr',
        qrStatus: 'superseded',
        message: `This report card (v${rcv.versionNumber}) has been superseded by a newer corrected report. Audit archive shown below.`,
        hasNewerVersion: true,
        latestVersionId: latestForExam?.id ?? rcv.supersededByVersionId ?? null,
        version: mapReportVersionRow(rcv, null, null, null, params.origin),
        snapshot: resolveSnapshotMediaUrls(rcv.snapshotJson),
        allPublishedForChild: allPublished,
      };
    }

    const hasNewer = Boolean(latestForExam && latestForExam.id !== rcv.id);
    await recordAuditLog({
      userId: parent.uid,
      userEmail: parent.email || parent.username,
      userRole: 'parent',
      schoolId,
      action: 'PARENT_QR_SCANNED',
      details: `Parent ${parent.username} scanned published report QR v${rcv.versionNumber} (${rcv.tokenHint}) for student ${rcv.studentId}.`,
    });

    return {
      accessType: 'report_qr',
      qrStatus: 'valid',
      message: hasNewer
        ? 'This report version is verified, and a newer report card is also available.'
        : 'Verified authentic published report card.',
      hasNewerVersion: hasNewer,
      latestVersionId: latestForExam?.id ?? rcv.id,
      version: mapReportVersionRow(rcv, null, null, null, params.origin),
      snapshot: resolveSnapshotMediaUrls(rcv.snapshotJson),
      allPublishedForChild: allPublished,
    };
  });
}
