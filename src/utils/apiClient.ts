import type {
  AssessmentComponent,
  AuditLogRecord,
  AuthSessionProfile,
  BillingStatus,
  CurriculumScope,
  ExaminationPeriod,
  IdCardDesignConfig,
  IdCardTemplateId,
  MarksheetCorrectionRequest,
  MarksheetRecord,
  ParentAccountRecord,
  ParentAccountStatus,
  ParentActivationSlip,
  ParentPortalBootstrap,
  ParentResolvedReportDetail,
  PublicQrPreviewResponse,
  PublicSchoolBranding,
  ReportCardVersionSummary,
  SchoolDatabase,
  SchoolSettings,
  SchoolStatus,
  SchoolTenant,
  StreamClass,
  StudentIdCardRecord,
  StudentProfile,
  StudentQrTokenRecord,
  StudentTermRemarks,
  SubjectCombination,
  SubjectDefinition,
  SubscriptionInvoice,
  SubscriptionPlan,
  SuperAdminContact,
  UserAccount,
  VerifiedReportCardPayload,
} from '../types';

type TokenProvider = () => Promise<string | null>;

let tokenProvider: TokenProvider = async () => null;
let activeSchoolInterceptorId: string | null = null;

export function configureApiClient(getToken: TokenProvider, schoolId: string | null): void {
  tokenProvider = getToken;
  activeSchoolInterceptorId = schoolId;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  explicitSchoolId?: string | null
): Promise<T> {
  const token = await tokenProvider();
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  headers.set('X-Requested-With', 'SchuleFlow-Client');

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const tenantHeader = explicitSchoolId ?? activeSchoolInterceptorId;
  if (tenantHeader) {
    headers.set('X-School-Id', tenantHeader);
  }

  const response = await fetch(url, {
    ...options,
    credentials: 'include',
    headers,
  });

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const errMsg =
      (parsed && typeof parsed === 'object' && 'error' in parsed && typeof parsed.error === 'string'
        ? parsed.error
        : null) || `Request failed (${response.status})`;
    const errCode =
      parsed && typeof parsed === 'object' && 'code' in parsed && typeof parsed.code === 'string'
        ? parsed.code
        : undefined;
    throw new ApiError(errMsg, response.status, errCode);
  }

  return parsed as T;
}

export function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {},
  explicitSchoolId?: string | null
): Promise<T> {
  return requestJson<T>(url, options, explicitSchoolId);
}

export const platformApi = {
  lookupSchoolByCode: (code: string) =>
    requestJson<{ school: PublicSchoolBranding }>(
      `/api/v1/auth/school-lookup?code=${encodeURIComponent(code.trim())}`,
      { method: 'GET' },
      null
    ),

  loginWithCredentials: (params: { schoolCode?: string; identifier: string; password: string }) =>
    requestJson<{ token: string; user: AuthSessionProfile; schools: SchoolTenant[] }>(
      '/api/v1/auth/login',
      {
        method: 'POST',
        body: JSON.stringify(params),
      },
      null
    ),

  logoutSession: () =>
    requestJson<{ ok: boolean }>('/api/v1/auth/logout', { method: 'POST' }, null),

  syncSession: () =>
    requestJson<{ user: AuthSessionProfile; schools: SchoolTenant[] }>(
      '/api/v1/auth/sync',
      { method: 'POST' },
      null
    ),

  changePassword: (currentPassword: string, newPassword: string) =>
    requestJson<{ token: string; user: AuthSessionProfile }>(
      '/api/v1/auth/change-password',
      {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      },
      null
    ),

  listSchools: () =>
    requestJson<{ schools: SchoolTenant[] }>('/api/v1/platform/schools', { method: 'GET' }, null),

  listAuditLogs: (params?: {
    limit?: number;
    page?: number;
    schoolId?: string;
    action?: string;
    search?: string;
  }) => {
    const query = new URLSearchParams();
    if (params?.limit) query.set('limit', String(params.limit));
    if (params?.page) query.set('page', String(params.page));
    if (params?.schoolId) query.set('schoolId', params.schoolId);
    if (params?.action) query.set('action', params.action);
    if (params?.search) query.set('search', params.search);
    const qs = query.toString();
    return requestJson<{ logs: AuditLogRecord[]; total?: number; page?: number; limit?: number }>(
      `/api/v1/platform/audit-logs${qs ? `?${qs}` : ''}`,
      { method: 'GET' },
      null
    );
  },

  onboardSchool: (payload: {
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
  }) =>
    requestJson<{ school: SchoolTenant }>(
      '/api/v1/platform/schools',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      null
    ),

  updateSchoolSubscription: (
    targetSchoolId: string,
    patch: Partial<{
      status: SchoolStatus;
      subscriptionStatus: SchoolStatus;
      licenseExpiresAt: string;
      plan: SubscriptionPlan;
      studentQuota: number;
      termFeePerStudentUgx: number;
      billingStatus: BillingStatus;
      nextBillingDate: string;
    }>
  ) =>
    requestJson<{ school: SchoolTenant }>(
      `/api/v1/platform/schools/${encodeURIComponent(targetSchoolId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
      null
    ),

  deleteSchool: (targetSchoolId: string) =>
    requestJson<{
      ok: boolean;
      deleted: { id: string; name: string; subdomain: string; ministryRegNo: string };
    }>(
      `/api/v1/platform/schools/${encodeURIComponent(targetSchoolId)}`,
      {
        method: 'DELETE',
      },
      null
    ),

  generateSchoolInvoice: (targetSchoolId: string) =>
    requestJson<{ invoice: SubscriptionInvoice }>(
      `/api/v1/platform/schools/${encodeURIComponent(targetSchoolId)}/invoices/generate`,
      { method: 'POST' },
      null
    ),

  getContact: () =>
    requestJson<{ contact: SuperAdminContact }>(
      '/api/v1/platform/contact',
      { method: 'GET' },
      null
    ),

  updateContact: (
    payload: Omit<SuperAdminContact, 'updatedAt' | 'configured'> & { syncToAccount?: boolean }
  ) =>
    requestJson<{ contact: SuperAdminContact; updatedProfile?: AuthSessionProfile }>(
      '/api/v1/platform/contact',
      { method: 'PUT', body: JSON.stringify(payload) },
      null
    ),

  listInvoices: () =>
    requestJson<{ invoices: SubscriptionInvoice[] }>(
      '/api/v1/platform/invoices',
      { method: 'GET' },
      null
    ),

  createInvoice: (payload: {
    schoolId: string;
    title: string;
    termName: string;
    academicYear: string;
    dueDate?: string;
    notes?: string;
    lineItems: Array<{ description: string; quantity: number; unitPriceUgx: number }>;
    action: 'draft' | 'issue';
  }) =>
    requestJson<{ invoice: SubscriptionInvoice }>(
      '/api/v1/platform/invoices',
      { method: 'POST', body: JSON.stringify(payload) },
      null
    ),

  updateInvoiceDraft: (
    invoiceId: string,
    payload: {
      title: string;
      termName: string;
      academicYear: string;
      dueDate?: string;
      notes?: string;
      lineItems: Array<{ description: string; quantity: number; unitPriceUgx: number }>;
      action?: 'draft' | 'issue';
    }
  ) =>
    requestJson<{ invoice: SubscriptionInvoice }>(
      `/api/v1/platform/invoices/${encodeURIComponent(invoiceId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      null
    ),

  issueInvoice: (invoiceId: string) =>
    requestJson<{ invoice: SubscriptionInvoice }>(
      `/api/v1/platform/invoices/${encodeURIComponent(invoiceId)}/issue`,
      { method: 'POST' },
      null
    ),

  updateInvoiceStatus: (invoiceId: string, status: 'paid' | 'pending' | 'overdue') =>
    requestJson<{ invoice: SubscriptionInvoice }>(
      `/api/v1/platform/invoices/${encodeURIComponent(invoiceId)}/status`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
      null
    ),

  deleteInvoiceDraft: (invoiceId: string) =>
    requestJson<{ ok: boolean; deleted: { id: string; schoolId: string } }>(
      `/api/v1/platform/invoices/${encodeURIComponent(invoiceId)}`,
      { method: 'DELETE' },
      null
    ),

  resetToBaseline: (confirmText: string) =>
    requestJson<{ ok: boolean; schoolId: string; schoolCode: string; schoolName: string }>(
      '/api/v1/platform/reset-baseline',
      { method: 'POST', body: JSON.stringify({ confirmText }) },
      null
    ),

  recoveryLookup: (payload: { identifier?: string; schoolCode?: string; fullName?: string }) =>
    requestJson<{
      recoveryToken: string;
      lookupMethod: 'identifier' | 'name_school';
      maskedEmail: string;
      maskedPhone: string | null;
      maskedUsername: string | null;
      maskedStaffId: string | null;
      schoolName: string;
      schoolContactPhone: string | null;
      schoolContactEmail: string | null;
      roleLabel: string;
      hasPhone: boolean;
    }>('/api/v1/auth/recover/lookup', { method: 'POST', body: JSON.stringify(payload) }, null),

  recoveryVerify: (recoveryToken: string, verification: string) =>
    requestJson<{
      resetToken: string;
      account: {
        name: string;
        staffId: string | null;
        schoolCode: string | null;
        email: string;
        username: string;
        phone: string | null;
        schoolId: string | null;
        schoolName: string;
        roleLabel: string;
      };
    }>(
      '/api/v1/auth/recover/verify',
      { method: 'POST', body: JSON.stringify({ recoveryToken, verification }) },
      null
    ),

  recoveryResetPassword: (resetToken: string, newPassword: string) =>
    requestJson<{ ok: boolean; email: string; phone: string | null; username: string }>(
      '/api/v1/auth/recover/reset-password',
      { method: 'POST', body: JSON.stringify({ resetToken, newPassword }) },
      null
    ),

  recoveryRequestAdmin: (recoveryToken: string, note?: string) =>
    requestJson<{ ok: boolean }>(
      '/api/v1/auth/recover/request-admin',
      { method: 'POST', body: JSON.stringify({ recoveryToken, note }) },
      null
    ),
};

export function createTenantApi(schoolId: string) {
  const base = `/api/v1/schools/${encodeURIComponent(schoolId)}`;

  return {
    bootstrap: () =>
      requestJson<{ school: SchoolTenant; db: SchoolDatabase }>(
        `${base}/bootstrap`,
        { method: 'GET' },
        schoolId
      ),

    listStudentsPaginated: (params?: {
      page?: number;
      limit?: number;
      classId?: string;
      status?: string;
      search?: string;
    }) => {
      const qs = new URLSearchParams();
      if (params?.page) qs.set('page', String(params.page));
      if (params?.limit) qs.set('limit', String(params.limit));
      if (params?.classId) qs.set('classId', params.classId);
      if (params?.status) qs.set('status', params.status);
      if (params?.search) qs.set('search', params.search);
      const qStr = qs.toString();
      return requestJson<{
        students: StudentProfile[];
        total: number;
        page: number;
        limit: number;
      }>(`${base}/students${qStr ? `?${qStr}` : ''}`, { method: 'GET' }, schoolId);
    },

    getStudentPhoto: (studentId: string) =>
      requestJson<{ hasPhoto: boolean; photoUrl: string | null }>(
        `${base}/students/${encodeURIComponent(studentId)}/photo`,
        { method: 'GET' },
        schoolId
      ),

    listMarksheetsFiltered: (params?: {
      examId?: string;
      classId?: string;
      subjectId?: string;
      status?: string;
      page?: number;
      limit?: number;
    }) => {
      const qs = new URLSearchParams();
      if (params?.examId) qs.set('examId', params.examId);
      if (params?.classId) qs.set('classId', params.classId);
      if (params?.subjectId) qs.set('subjectId', params.subjectId);
      if (params?.status) qs.set('status', params.status);
      if (params?.page) qs.set('page', String(params.page));
      if (params?.limit) qs.set('limit', String(params.limit));
      const qStr = qs.toString();
      return requestJson<{
        marksheets: MarksheetRecord[];
        total: number;
        page: number;
        limit: number;
      }>(`${base}/marksheets${qStr ? `?${qStr}` : ''}`, { method: 'GET' }, schoolId);
    },

    addStudents: (students: StudentProfile[]) =>
      requestJson<{ students: StudentProfile[] }>(
        `${base}/students`,
        { method: 'POST', body: JSON.stringify({ students }) },
        schoolId
      ),

    updateStudent: (student: StudentProfile) =>
      requestJson<{ student: StudentProfile }>(
        `${base}/students/${encodeURIComponent(student.id)}`,
        { method: 'PUT', body: JSON.stringify(student) },
        schoolId
      ),

    deleteStudent: (studentId: string) =>
      requestJson<{ ok: boolean }>(
        `${base}/students/${encodeURIComponent(studentId)}`,
        { method: 'DELETE' },
        schoolId
      ),

    promoteStudents: (
      studentIds: string[],
      options:
        | string
        | {
            targetClassId?: string;
            targetAcademicYear?: string;
            targetStatus?: 'active' | 'transferred' | 'inactive';
            updateSchoolYear?: boolean;
            resetElectives?: boolean;
          }
    ) => {
      const payload =
        typeof options === 'string'
          ? { studentIds, targetClassId: options }
          : { studentIds, ...options };
      return requestJson<{
        ok: boolean;
        updatedCount?: number;
        targetClassName?: string;
        targetAcademicYear?: string;
      }>(`${base}/students/promote`, { method: 'POST', body: JSON.stringify(payload) }, schoolId);
    },

    saveClass: (cls: StreamClass, attachToExamId?: string) =>
      requestJson<{ cls: StreamClass }>(
        `${base}/classes`,
        { method: 'PUT', body: JSON.stringify({ cls, attachToExamId }) },
        schoolId
      ),

    deleteOrArchiveClass: (classId: string, mode: 'archive' | 'restore' | 'delete') =>
      requestJson<{ mode: string; archived: boolean }>(
        `${base}/classes/${encodeURIComponent(classId)}?mode=${mode}`,
        { method: 'DELETE' },
        schoolId
      ),

    saveSubject: (sub: SubjectDefinition) =>
      requestJson<{ subject: SubjectDefinition }>(
        `${base}/subjects`,
        { method: 'PUT', body: JSON.stringify(sub) },
        schoolId
      ),

    deleteOrArchiveSubject: (subjectId: string, mode: 'archive' | 'restore' | 'delete') =>
      requestJson<{ mode: string; archived: boolean }>(
        `${base}/subjects/${encodeURIComponent(subjectId)}?mode=${mode}`,
        { method: 'DELETE' },
        schoolId
      ),

    saveCombination: (combo: SubjectCombination) =>
      requestJson<{ combination: SubjectCombination }>(
        `${base}/combinations`,
        { method: 'PUT', body: JSON.stringify(combo) },
        schoolId
      ),

    deleteCombination: (comboId: string) =>
      requestJson<{ ok: boolean }>(
        `${base}/combinations/${encodeURIComponent(comboId)}`,
        { method: 'DELETE' },
        schoolId
      ),

    saveExam: (exam: ExaminationPeriod) =>
      requestJson<{ exam: ExaminationPeriod }>(
        `${base}/examinations`,
        { method: 'PUT', body: JSON.stringify(exam) },
        schoolId
      ),

    deleteOrArchiveExam: (examId: string, mode: 'archive' | 'restore' | 'delete') =>
      requestJson<{ mode: string; archived: boolean }>(
        `${base}/examinations/${encodeURIComponent(examId)}?mode=${mode}`,
        { method: 'DELETE' },
        schoolId
      ),

    saveMarksheet: (marksheet: MarksheetRecord) =>
      requestJson<{
        marksheet: MarksheetRecord;
        correctionNotice?: MarksheetCorrectionRequest | null;
      }>(`${base}/marksheets`, { method: 'POST', body: JSON.stringify(marksheet) }, schoolId),

    requestMarksheetCorrection: (payload: {
      marksheetId?: string;
      examId: string;
      classId: string;
      subjectId: string;
      assessmentScope: AssessmentComponent;
      reason: string;
    }) =>
      requestJson<{ request: MarksheetCorrectionRequest; marksheet?: MarksheetRecord }>(
        `${base}/marksheets/correction-requests`,
        { method: 'POST', body: JSON.stringify(payload) },
        schoolId
      ),

    approveCorrectionRequest: (requestId: string, reviewNote?: string) =>
      requestJson<{ request: MarksheetCorrectionRequest; marksheet?: MarksheetRecord }>(
        `${base}/correction-requests/${encodeURIComponent(requestId)}/approve`,
        { method: 'POST', body: JSON.stringify({ reviewNote }) },
        schoolId
      ),

    rejectCorrectionRequest: (requestId: string, reviewNote?: string) =>
      requestJson<{ request: MarksheetCorrectionRequest }>(
        `${base}/correction-requests/${encodeURIComponent(requestId)}/reject`,
        { method: 'POST', body: JSON.stringify({ reviewNote }) },
        schoolId
      ),

    acknowledgeCorrectionNotice: (requestId: string) =>
      requestJson<{ request: MarksheetCorrectionRequest }>(
        `${base}/correction-requests/${encodeURIComponent(requestId)}/acknowledge`,
        { method: 'POST', body: JSON.stringify({}) },
        schoolId
      ),

    publishExam: (examId: string) =>
      requestJson<{ ok: boolean }>(
        `${base}/examinations/${encodeURIComponent(examId)}/publish`,
        { method: 'POST' },
        schoolId
      ),

    getRemarks: (params?: { examId?: string; classId?: string; studentId?: string }) => {
      const qs = new URLSearchParams();
      if (params?.examId) qs.set('examId', params.examId);
      if (params?.classId) qs.set('classId', params.classId);
      if (params?.studentId) qs.set('studentId', params.studentId);
      const qStr = qs.toString();
      return requestJson<{ remarks: Record<string, StudentTermRemarks> }>(
        `${base}/remarks${qStr ? `?${qStr}` : ''}`,
        { method: 'GET' },
        schoolId
      );
    },

    saveRemark: (
      examId: string,
      studentId: string,
      field: keyof StudentTermRemarks,
      value: string
    ) =>
      requestJson<{ ok: boolean }>(
        `${base}/remarks`,
        { method: 'PUT', body: JSON.stringify({ examId, studentId, field, value }) },
        schoolId
      ),

    saveSettings: (settings: SchoolSettings) =>
      requestJson<{
        settings: SchoolSettings;
        schoolBranding?: { logoUrl: string | null; primaryColor: string; secondaryColor: string };
      }>(`${base}/settings`, { method: 'PUT', body: JSON.stringify(settings) }, schoolId),

    saveStaff: (staff: UserAccount) =>
      requestJson<{ staff: UserAccount }>(
        `${base}/staff`,
        { method: 'PUT', body: JSON.stringify(staff) },
        schoolId
      ),

    bulkSaveStaff: (staff: UserAccount[]) =>
      requestJson<{ staff: UserAccount[] }>(
        `${base}/staff/bulk`,
        { method: 'POST', body: JSON.stringify({ staff }) },
        schoolId
      ),

    resetStaffPassword: (staffRowId: string, temporaryPassword?: string) =>
      requestJson<{
        id: string;
        staffId: string | null;
        email: string;
        name: string;
        temporaryPassword: string;
      }>(
        `${base}/staff/${encodeURIComponent(staffRowId)}/reset-password`,
        { method: 'POST', body: JSON.stringify({ temporaryPassword }) },
        schoolId
      ),

    getMediaStatus: () =>
      requestJson<{
        backend: 'postgresql';
        inlineLogoCount: number;
        inlineStudentPhotosCount: number;
        externalUrlStudentPhotosCount: number;
      }>(`${base}/media/status`, { method: 'GET' }, schoolId),

    uploadMedia: (folder: 'logos' | 'students', dataUrl: string, entityId?: string) =>
      requestJson<{
        url: string;
        storage: 'database';
      }>(
        `${base}/media/upload`,
        { method: 'POST', body: JSON.stringify({ folder, entityId, dataUrl }) },
        schoolId
      ),

    trackReports: (count: number) =>
      requestJson<{ ok: boolean }>(
        `${base}/reports/track`,
        { method: 'POST', body: JSON.stringify({ count }) },
        schoolId
      ),

    signReportTokens: (examId: string, classId: string, studentIds: string[]) =>
      requestJson<{ tokens: Record<string, string> }>(
        `${base}/reports/sign-tokens`,
        { method: 'POST', body: JSON.stringify({ examId, classId, studentIds }) },
        schoolId
      ),

    getPublishedReportTokens: (examId: string, classId: string, studentIds: string[]) =>
      requestJson<{
        tokens: Record<string, { versionId: string; versionNumber: number; qrUrl: string }>;
      }>(
        `${base}/reports/published-tokens`,
        { method: 'POST', body: JSON.stringify({ examId, classId, studentIds }) },
        schoolId
      ),

    /* Student ID Cards, Uniform Design, QR Management, Parents & Report Versions */
    getIdCardDesign: () =>
      requestJson<{ design: IdCardDesignConfig }>(
        `${base}/id-card-design`,
        { method: 'GET' },
        schoolId
      ),

    saveIdCardDesign: (design: {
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
    }) =>
      requestJson<{ design: IdCardDesignConfig }>(
        `${base}/id-card-design`,
        { method: 'PUT', body: JSON.stringify(design) },
        schoolId
      ),

    prepareIdCards: (filter: {
      classId?: string;
      stream?: string;
      studentIds?: string[];
      recordAudit?: boolean;
    }) =>
      requestJson<{
        design: IdCardDesignConfig;
        school: PublicSchoolBranding & { address: string; phone: string; academicYear: string };
        cards: StudentIdCardRecord[];
      }>(`${base}/id-cards/prepare`, { method: 'POST', body: JSON.stringify(filter) }, schoolId),

    getQrCodes: () =>
      requestJson<{
        studentTokens: StudentQrTokenRecord[];
        reportVersions: ReportCardVersionSummary[];
      }>(`${base}/qr-codes`, { method: 'GET' }, schoolId),

    revokeAndReplaceStudentQr: (studentId: string, reason: string) =>
      requestJson<{
        revokedCount: number;
        newToken: StudentQrTokenRecord;
        qrUrl: string;
      }>(
        `${base}/students/${encodeURIComponent(studentId)}/qr/revoke-replace`,
        { method: 'POST', body: JSON.stringify({ reason }) },
        schoolId
      ),

    listParents: () =>
      requestJson<{
        parents: ParentAccountRecord[];
        schoolCode: string;
        schoolName: string;
      }>(`${base}/parents`, { method: 'GET' }, schoolId),

    createParent: (payload: {
      fullName: string;
      phone: string;
      email?: string;
      studentIds: string[];
      relationship: string;
      isPrimary: boolean;
    }) =>
      requestJson<{
        parent: ParentAccountRecord;
        activationSlip: ParentActivationSlip;
      }>(`${base}/parents`, { method: 'POST', body: JSON.stringify(payload) }, schoolId),

    updateParent: (
      parentId: string,
      payload: {
        fullName: string;
        phone: string;
        email?: string;
        status?: ParentAccountStatus;
        studentIds: string[];
        relationship: string;
        isPrimary: boolean;
      }
    ) =>
      requestJson<{ parent: ParentAccountRecord }>(
        `${base}/parents/${encodeURIComponent(parentId)}`,
        { method: 'PUT', body: JSON.stringify(payload) },
        schoolId
      ),

    reissueParentActivation: (parentId: string) =>
      requestJson<{ activationSlip: ParentActivationSlip }>(
        `${base}/parents/${encodeURIComponent(parentId)}/reissue-activation`,
        { method: 'POST', body: JSON.stringify({}) },
        schoolId
      ),

    resetParentPassword: (parentId: string, newPassword?: string) =>
      requestJson<{
        parentId: string;
        username: string;
        fullName: string;
        temporaryPassword: string;
      }>(
        `${base}/parents/${encodeURIComponent(parentId)}/reset-password`,
        { method: 'POST', body: JSON.stringify({ newPassword }) },
        schoolId
      ),

    getParentAccessOverview: () =>
      requestJson<{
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
      }>(`${base}/parent-access/overview`, { method: 'GET' }, schoolId),

    issueReportVersions: (payload: { examId: string; classId?: string; studentIds?: string[] }) =>
      requestJson<{
        issuedCount: number;
        supersededCount: number;
        versions: ReportCardVersionSummary[];
      }>(
        `${base}/reports/versions/issue`,
        { method: 'POST', body: JSON.stringify(payload) },
        schoolId
      ),

    revokeReportVersion: (versionId: string, reason: string) =>
      requestJson<{ version: ReportCardVersionSummary }>(
        `${base}/reports/versions/${encodeURIComponent(versionId)}/revoke`,
        { method: 'POST', body: JSON.stringify({ reason }) },
        schoolId
      ),

    getSubscriptionOverview: () =>
      requestJson<{
        school: SchoolTenant;
        activeStudentsCount: number;
        invoices: SubscriptionInvoice[];
        superAdminContact: SuperAdminContact;
      }>(`${base}/subscription`, { method: 'GET' }, schoolId),
  };
}

export const parentApi = {
  bootstrap: () =>
    requestJson<ParentPortalBootstrap>('/api/v1/parent/bootstrap', { method: 'GET' }, null),

  listChildReports: (studentId: string) =>
    requestJson<{ reports: ReportCardVersionSummary[] }>(
      `/api/v1/parent/children/${encodeURIComponent(studentId)}/reports`,
      { method: 'GET' },
      null
    ),

  getReportDetail: (studentId: string, versionId: string) =>
    requestJson<ParentResolvedReportDetail>(
      `/api/v1/parent/children/${encodeURIComponent(studentId)}/reports/${encodeURIComponent(versionId)}`,
      { method: 'GET' },
      null
    ),

  logReportDownload: (studentId: string, versionId: string) =>
    requestJson<{ ok: boolean }>(
      `/api/v1/parent/children/${encodeURIComponent(studentId)}/reports/${encodeURIComponent(versionId)}/download-log`,
      { method: 'POST', body: JSON.stringify({}) },
      null
    ),

  resolveQr: (type: 'student' | 'report', token: string) =>
    requestJson<ParentResolvedReportDetail>(
      `/api/v1/parent/resolve-qr?type=${encodeURIComponent(type)}&token=${encodeURIComponent(token.trim())}`,
      { method: 'GET' },
      null
    ),
};

export const publicApi = {
  verifyReportCard: (token: string) =>
    requestJson<VerifiedReportCardPayload>(
      `/api/v1/public/verify-report?token=${encodeURIComponent(token.trim())}`,
      { method: 'GET' },
      null
    ),

  previewQr: (type: 'student' | 'report', token: string) =>
    requestJson<PublicQrPreviewResponse>(
      `/api/v1/public/qr-preview?type=${encodeURIComponent(type)}&token=${encodeURIComponent(token.trim())}`,
      { method: 'GET' },
      null
    ),

  activateParentAccount: (payload: {
    schoolCode: string;
    username: string;
    activationCode: string;
    newPassword: string;
  }) =>
    requestJson<{
      ok: boolean;
      token: string;
      user: AuthSessionProfile;
      schools: SchoolTenant[];
    }>('/api/v1/public/parent/activate', { method: 'POST', body: JSON.stringify(payload) }, null),
};
