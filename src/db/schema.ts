import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

import type {
  ALevelPolicyConfig,
  CbcConfig,
  GradeBand,
  MarkEntryItem,
  MarksheetAuditEntry,
  ReportCardLayoutConfig,
  ReportCardSnapshotPayload,
} from '../types';

/* -------------------------------------------------------------------------- */
/* 1. Master Tenant Table: Schools                                            */
/* -------------------------------------------------------------------------- */
export const schools = pgTable(
  'schools',
  {
    id: text('id').primaryKey(), // e.g., 'sch-kampala-horizon'
    schoolCode: text('school_code').notNull(), // e.g., 'KHHS-101'
    name: text('name').notNull(),
    subdomain: text('subdomain').notNull().unique(), // e.g., 'kampalahorizon'
    ministryRegNo: text('ministry_reg_no').notNull().default('MoES/SEC/000'),
    subCounty: text('sub_county').notNull().default('Central Division'),
    motto: text('motto').notNull().default('Strive for Excellence & Integrity'),
    logoUrl: text('logo_url'),
    primaryColor: text('primary_color').notNull().default('#1e3a8a'),
    secondaryColor: text('secondary_color').notNull().default('#b45309'),
    address: text('address').notNull(),
    phone: text('phone').notNull(),
    email: text('email').notNull(),
    district: text('district').notNull().default('Kampala'),
    region: text('region').notNull().default('Central'),
    status: text('status').notNull().default('active'), // 'active' | 'trial' | 'suspended' | 'expired'
    subscriptionStatus: text('subscription_status').notNull().default('active'), // 'active' | 'trial' | 'suspended' | 'expired'
    licenseExpiresAt: timestamp('license_expires_at')
      .notNull()
      .default(sql`now() + interval '365 days'`),
    plan: text('plan').notNull().default('standard'), // 'starter' | 'standard' | 'enterprise'
    curriculumScope: text('curriculum_scope').notNull().default('olevel_alevel'), // 'olevel_only' | 'alevel_only' | 'olevel_alevel'
    studentQuota: integer('student_quota').notNull().default(250),
    termFeePerStudentUgx: integer('term_fee_per_student_ugx').notNull().default(4500),
    billingStatus: text('billing_status').notNull().default('paid'), // 'paid' | 'pending' | 'overdue'
    nextBillingDate: text('next_billing_date').notNull().default('2027-02-01'),
    academicYear: text('academic_year').notNull().default('2026'),
    termName: text('term_name').notNull().default('Term III'),
    principalName: text('principal_name').notNull(),
    dosName: text('dos_name').notNull(),
    reportsGeneratedCount: integer('reports_generated_count').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('schools_subdomain_idx').on(table.subdomain),
    uniqueIndex('schools_code_idx').on(table.schoolCode),
  ]
);

/* -------------------------------------------------------------------------- */
/* 2. Dynamic Grading & Report Card Configuration per School                  */
/* -------------------------------------------------------------------------- */
export const gradingConfigs = pgTable(
  'grading_configs',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .unique()
      .references(() => schools.id, { onDelete: 'cascade' }),
    cbcConfig: jsonb('cbc_config').$type<CbcConfig>().notNull(),
    alevelPolicy: jsonb('alevel_policy').$type<ALevelPolicyConfig>().notNull(),
    olevelGradingScale: jsonb('olevel_grading_scale').$type<GradeBand[]>().notNull(),
    alevelGradingScale: jsonb('alevel_grading_scale').$type<GradeBand[]>().notNull(),
    reportLayout: jsonb('report_layout').$type<ReportCardLayoutConfig>().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('grading_configs_school_idx').on(table.schoolId)]
);

/* -------------------------------------------------------------------------- */
/* 3. Authenticated Platform Users (PostgreSQL RBAC & Staff ID Login)         */
/* -------------------------------------------------------------------------- */
export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(), // local:<staffId> or env:super_admin:<email>
    staffId: text('staff_id'), // e.g., 'KHS-TCH-001' (scoped per school)
    email: text('email').notNull(),
    username: text('username'),
    phone: text('phone'),
    passwordHash: text('password_hash'),
    name: text('name').notNull(),
    globalRole: text('global_role').notNull().default('school_user'), // 'super_admin' | 'school_user'
    schoolId: text('school_id').references(() => schools.id, { onDelete: 'set null' }),
    schoolRole: text('school_role').notNull().default('teacher'), // 'school_admin' | 'dos' | 'class_teacher' | 'teacher' | 'bursar' | 'headteacher'
    active: boolean('active').notNull().default(true),
    mustChangePassword: boolean('must_change_password').notNull().default(false),
    lastLogin: timestamp('last_login').defaultNow(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('users_email_idx').on(table.email),
    index('users_username_idx').on(table.username),
    index('users_phone_idx').on(table.phone),
    index('users_school_idx').on(table.schoolId),
    uniqueIndex('users_school_staff_id_idx').on(table.schoolId, table.staffId),
  ]
);

/* -------------------------------------------------------------------------- */
/* 4. Tenant-Scoped Staff & Teachers                                          */
/* -------------------------------------------------------------------------- */
export const staffTeachers = pgTable(
  'staff_teachers',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    staffId: text('staff_id'), // e.g., '001' (short < 4 char ID, unique per school)
    name: text('name').notNull(),
    email: text('email').notNull(),
    username: text('username').notNull(),
    passwordHash: text('password_hash'),
    role: text('role').notNull(), // 'school_admin' | 'dos' | 'class_teacher' | 'teacher' | 'bursar' | 'headteacher'
    active: boolean('active').notNull().default(true),
    mustChangePassword: boolean('must_change_password').notNull().default(false),
    phone: text('phone'),
    assignedClassIds: jsonb('assigned_class_ids').$type<string[]>().notNull().default([]),
    assignedSubjectIds: jsonb('assigned_subject_ids').$type<string[]>().notNull().default([]),
    lastLogin: text('last_login'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('staff_school_idx').on(table.schoolId),
    index('staff_email_idx').on(table.schoolId, table.email),
    uniqueIndex('staff_school_staff_id_idx').on(table.schoolId, table.staffId),
  ]
);

/* -------------------------------------------------------------------------- */
/* 5. Tenant-Scoped Subjects & Combinations                                   */
/* -------------------------------------------------------------------------- */
export const subjects = pgTable(
  'subjects',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    name: text('name').notNull(),
    level: text('level').notNull(), // 'olevel' | 'alevel'
    category: text('category').notNull(), // 'compulsory' | 'elective' | 'principal' | 'subsidiary'
    maxMarks: integer('max_marks').notNull().default(100),
    passMark: integer('pass_mark').notNull().default(50),
    competencies: jsonb('competencies').$type<string[]>().notNull().default([]),
    archived: boolean('archived').notNull().default(false),
  },
  (table) => [index('subjects_school_idx').on(table.schoolId)]
);

export const subjectCombinations = pgTable(
  'subject_combinations',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    name: text('name').notNull(),
    principalSubjectIds: jsonb('principal_subject_ids').$type<string[]>().notNull().default([]),
    subsidiarySubjectIds: jsonb('subsidiary_subject_ids').$type<string[]>().notNull().default([]),
  },
  (table) => [index('combinations_school_idx').on(table.schoolId)]
);

/* -------------------------------------------------------------------------- */
/* 6. Tenant-Scoped Classes & Streams                                         */
/* -------------------------------------------------------------------------- */
export const classesStreams = pgTable(
  'classes_streams',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    gradeLevel: text('grade_level').notNull(),
    stream: text('stream').notNull(),
    level: text('level').notNull(), // 'olevel' | 'alevel'
    classTeacherId: text('class_teacher_id').notNull().default(''),
    subjectIds: jsonb('subject_ids').$type<string[]>().notNull().default([]),
    subjectTeacherMap: jsonb('subject_teacher_map')
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    archived: boolean('archived').notNull().default(false),
  },
  (table) => [index('classes_school_idx').on(table.schoolId)]
);

/* -------------------------------------------------------------------------- */
/* 7. Tenant-Scoped Students                                                  */
/* -------------------------------------------------------------------------- */
export const students = pgTable(
  'students',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    studentId: text('student_id'), // e.g., 'KHS-STD-001' (unique per school)
    admissionNo: text('admission_no').notNull(),
    fullName: text('full_name').notNull(),
    gender: text('gender').notNull(), // 'M' | 'F'
    dateOfBirth: text('date_of_birth'),
    classId: text('class_id').notNull(),
    academicYear: text('academic_year').notNull(),
    status: text('status').notNull().default('active'), // 'active' | 'transferred' | 'inactive'
    combinationId: text('combination_id'),
    offeredSubjectIds: jsonb('offered_subject_ids').$type<string[] | null>(),
    parentName: text('parent_name'),
    parentContact: text('parent_contact'),
    photoDataUrl: text('photo_data_url'),
    feesBalance: text('fees_balance').default('Cleared'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('students_school_idx').on(table.schoolId),
    index('students_school_class_idx').on(table.schoolId, table.classId),
    index('students_school_status_idx').on(table.schoolId, table.status),
    uniqueIndex('students_school_student_id_idx').on(table.schoolId, table.studentId),
  ]
);

/* -------------------------------------------------------------------------- */
/* 8. Tenant-Scoped Examinations & Marksheets                                 */
/* -------------------------------------------------------------------------- */
export const examinations = pgTable(
  'examinations',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    examType: text('exam_type').notNull(),
    term: text('term').notNull(),
    academicYear: text('academic_year').notNull(),
    levelScope: text('level_scope').notNull().default('all'),
    classIds: jsonb('class_ids').$type<string[]>().notNull().default([]),
    examDate: text('exam_date').notNull(),
    submissionDeadline: text('submission_deadline').notNull(),
    locked: boolean('locked').notNull().default(false),
    published: boolean('published').notNull().default(false),
    archived: boolean('archived').notNull().default(false),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('exams_school_idx').on(table.schoolId)]
);

export const marksheets = pgTable(
  'marksheets',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    examId: text('exam_id').notNull(),
    classId: text('class_id').notNull(),
    subjectId: text('subject_id').notNull(),
    teacherId: text('teacher_id').notNull().default(''),
    status: text('status').notNull().default('draft'),
    entries: jsonb('entries').$type<Record<string, MarkEntryItem>>().notNull().default({}),
    submittedAt: text('submitted_at'),
    submittedBy: text('submitted_by'),
    approvedAt: text('approved_at'),
    approvedBy: text('approved_by'),
    dosComment: text('dos_comment'),
    version: integer('version').notNull().default(1),
    lastModified: text('last_modified').notNull(),
    auditHistory: jsonb('audit_history').$type<MarksheetAuditEntry[]>().notNull().default([]),
  },
  (table) => [
    index('marksheets_school_idx').on(table.schoolId),
    index('marksheets_school_exam_status_idx').on(table.schoolId, table.examId, table.status),
    index('marksheets_lookup_idx').on(table.schoolId, table.examId, table.classId, table.subjectId),
  ]
);

export const studentRemarks = pgTable(
  'student_remarks',
  {
    id: text('id').primaryKey(), // `${schoolId}:${examId}:${studentId}`
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    examId: text('exam_id').notNull(),
    studentId: text('student_id').notNull(),
    classTeacherRemark: text('class_teacher_remark'),
    dosRemark: text('dos_remark'),
    headTeacherRemark: text('head_teacher_remark'),
  },
  (table) => [index('remarks_school_idx').on(table.schoolId)]
);

export const marksheetCorrectionRequests = pgTable(
  'marksheet_correction_requests',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    marksheetId: text('marksheet_id').notNull(),
    examId: text('exam_id').notNull(),
    classId: text('class_id').notNull(),
    subjectId: text('subject_id').notNull(),
    assessmentScope: text('assessment_scope').notNull().default('all'),
    requestedByUserId: text('requested_by_user_id').notNull(),
    requestedByName: text('requested_by_name').notNull(),
    requestedByStaffId: text('requested_by_staff_id'),
    reason: text('reason').notNull(),
    status: text('status').notNull().default('pending'),
    reviewedByUserId: text('reviewed_by_user_id'),
    reviewedByName: text('reviewed_by_name'),
    reviewNote: text('review_note'),
    createdAt: text('created_at').notNull(),
    reviewedAt: text('reviewed_at'),
  },
  (table) => [
    index('correction_req_school_idx').on(table.schoolId),
    index('correction_req_school_status_idx').on(table.schoolId, table.status),
    index('correction_req_lookup_idx').on(
      table.schoolId,
      table.examId,
      table.classId,
      table.subjectId
    ),
  ]
);

/* -------------------------------------------------------------------------- */
/* 9. Subscription Billing & Tenant Activity Logs                             */
/* -------------------------------------------------------------------------- */
export const subscriptionInvoices = pgTable(
  'subscription_invoices',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    termName: text('term_name').notNull(),
    academicYear: text('academic_year').notNull(),
    activeStudentsCount: integer('active_students_count').notNull(),
    licensedQuota: integer('licensed_quota').notNull(),
    unitFeeUgx: integer('unit_fee_ugx').notNull(),
    totalAmountUgx: integer('total_amount_ugx').notNull(),
    status: text('status').notNull().default('paid'), // 'draft' | 'paid' | 'pending' | 'overdue'
    issuedAt: timestamp('issued_at', { withTimezone: true }),
    paidAt: timestamp('paid_at', { withTimezone: true }),
  },
  (table) => [index('invoices_school_idx').on(table.schoolId)]
);

export const loginActivity = pgTable(
  'login_activity',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull(),
    userName: text('user_name').notNull(),
    role: text('role').notNull(),
    timestamp: text('timestamp').notNull(),
    action: text('action').notNull(),
  },
  (table) => [index('activity_school_idx').on(table.schoolId)]
);

/* -------------------------------------------------------------------------- */
/* 10. Platform-Level Administrative Audit Logs                               */
/* -------------------------------------------------------------------------- */
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    userEmail: text('user_email').notNull(),
    userRole: text('user_role').notNull(),
    schoolId: text('school_id').references(() => schools.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    details: text('details').notNull(),
    timestamp: timestamp('timestamp').defaultNow().notNull(),
  },
  (table) => [
    index('audit_logs_timestamp_idx').on(table.timestamp),
    index('audit_logs_school_idx').on(table.schoolId),
    index('audit_logs_school_ts_idx').on(table.schoolId, table.timestamp),
  ]
);

/* -------------------------------------------------------------------------- */
/* 11. Platform Runtime Configuration (e.g., Cloud Run HMAC Signing Secret)   */
/* -------------------------------------------------------------------------- */
export const platformRuntimeConfig = pgTable('platform_runtime_config', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

/* -------------------------------------------------------------------------- */
/* 12. Student ID Cards, Parent Accounts, Student/Report QR & Versioning      */
/* -------------------------------------------------------------------------- */
export const idCardDesigns = pgTable('id_card_designs', {
  schoolId: text('school_id')
    .primaryKey()
    .references(() => schools.id, { onDelete: 'cascade' }),
  templateId: text('template_id').notNull().default('classic_crest'),
  primaryColor: text('primary_color').notNull().default('#1e3a8a'),
  secondaryColor: text('secondary_color').notNull().default('#b45309'),
  accentColor: text('accent_color').notNull().default('#0f766e'),
  logoUrl: text('logo_url'),
  cardTitle: text('card_title').notNull().default('STUDENT IDENTITY CARD'),
  mottoLine: text('motto_line').notNull().default(''),
  showPhoto: boolean('show_photo').notNull().default(true),
  showStream: boolean('show_stream').notNull().default(true),
  showAcademicYear: boolean('show_academic_year').notNull().default(true),
  showAdmissionNo: boolean('show_admission_no').notNull().default(true),
  showValidityBanner: boolean('show_validity_banner').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  updatedBy: text('updated_by').notNull().default('system'),
});

export const studentQrTokens = pgTable(
  'student_qr_tokens',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    encryptedToken: text('encrypted_token').notNull(),
    tokenHint: text('token_hint').notNull(),
    status: text('status').notNull().default('active'), // 'active' | 'revoked'
    revokedReason: text('revoked_reason'),
    replacedById: text('replaced_by_id'),
    createdBy: text('created_by').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    revokedAt: timestamp('revoked_at'),
    revokedBy: text('revoked_by'),
  },
  (table) => [
    uniqueIndex('student_qr_tokens_hash_idx').on(table.tokenHash),
    index('student_qr_tokens_school_student_idx').on(table.schoolId, table.studentId, table.status),
  ]
);

export const parentAccounts = pgTable(
  'parent_accounts',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    uid: text('uid').notNull(),
    fullName: text('full_name').notNull(),
    username: text('username').notNull(),
    phone: text('phone').notNull(),
    email: text('email'),
    passwordHash: text('password_hash'),
    activationCodeHash: text('activation_code_hash'),
    activationExpiresAt: timestamp('activation_expires_at'),
    activationUsedAt: timestamp('activation_used_at'),
    mustChangePassword: boolean('must_change_password').notNull().default(false),
    status: text('status').notNull().default('pending_activation'), // 'pending_activation' | 'active' | 'suspended' | 'deactivated'
    contactConsent: boolean('contact_consent').notNull().default(false),
    receivesNotices: boolean('receives_notices').notNull().default(false),
    lastLoginAt: timestamp('last_login_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('parent_accounts_uid_idx').on(table.uid),
    uniqueIndex('parent_accounts_school_username_idx').on(table.schoolId, table.username),
    index('parent_accounts_school_phone_idx').on(table.schoolId, table.phone),
    index('parent_accounts_school_status_idx').on(table.schoolId, table.status),
  ]
);

export const parentStudentLinks = pgTable(
  'parent_student_links',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    parentId: text('parent_id')
      .notNull()
      .references(() => parentAccounts.id, { onDelete: 'cascade' }),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    relationship: text('relationship').notNull().default('Parent / Guardian'),
    isPrimary: boolean('is_primary').notNull().default(true),
    status: text('status').notNull().default('active'), // 'active' | 'suspended'
    suspendedReason: text('suspended_reason'),
    suspendedAt: timestamp('suspended_at'),
    suspendedBy: text('suspended_by'),
    canViewResults: boolean('can_view_results').notNull().default(true),
    canViewAttendance: boolean('can_view_attendance').notNull().default(true),
    canViewFees: boolean('can_view_fees').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('parent_student_links_unique_idx').on(
      table.schoolId,
      table.parentId,
      table.studentId
    ),
    index('parent_student_links_student_idx').on(table.schoolId, table.studentId),
    index('parent_student_links_parent_idx').on(table.schoolId, table.parentId),
  ]
);

export const reportCardVersions = pgTable(
  'report_card_versions',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    examId: text('exam_id').notNull(),
    classId: text('class_id').notNull(),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull().default(1),
    status: text('status').notNull().default('published'), // 'draft' | 'pending_approval' | 'published' | 'revoked' | 'superseded'
    tokenHash: text('token_hash').notNull(),
    encryptedToken: text('encrypted_token').notNull(),
    tokenHint: text('token_hint').notNull(),
    snapshotJson: jsonb('snapshot_json').$type<ReportCardSnapshotPayload>(),
    supersededByVersionId: text('superseded_by_version_id'),
    revokedReason: text('revoked_reason'),
    issuedBy: text('issued_by').notNull(),
    issuedAt: timestamp('issued_at').defaultNow().notNull(),
    approvedBy: text('approved_by'),
    approvedAt: timestamp('approved_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('report_card_versions_hash_idx').on(table.tokenHash),
    index('report_card_versions_lookup_idx').on(
      table.schoolId,
      table.examId,
      table.studentId,
      table.versionNumber
    ),
    index('report_card_versions_status_idx').on(table.schoolId, table.status),
  ]
);

/* -------------------------------------------------------------------------- */
/* 13. Distributed Rate Limiting & Recovery JTI Replay Protection             */
/* -------------------------------------------------------------------------- */
export const rateLimitBuckets = pgTable(
  'rate_limit_buckets',
  {
    bucketKey: text('bucket_key').primaryKey(),
    count: integer('count').notNull().default(1),
    resetAt: timestamp('reset_at').notNull(),
  },
  (table) => [index('rate_limit_buckets_reset_idx').on(table.resetAt)]
);

export const consumedRecoveryJtis = pgTable(
  'consumed_recovery_jtis',
  {
    jti: text('jti').primaryKey(),
    expiresAt: timestamp('expires_at').notNull(),
    consumedAt: timestamp('consumed_at').defaultNow().notNull(),
  },
  (table) => [index('consumed_recovery_jtis_exp_idx').on(table.expiresAt)]
);

/* -------------------------------------------------------------------------- */
/* 14. Per-School Module Framework                                            */
/* -------------------------------------------------------------------------- */
export const schoolModules = pgTable(
  'school_modules',
  {
    id: text('id').primaryKey(), // `${schoolId}:${moduleKey}`
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    moduleKey: text('module_key').notNull(),
    enabled: boolean('enabled').notNull().default(false),
    settings: jsonb('settings').$type<Record<string, unknown>>().notNull().default({}),
    enabledAt: timestamp('enabled_at'),
    enabledBy: text('enabled_by'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('school_modules_school_key_idx').on(table.schoolId, table.moduleKey),
    index('school_modules_school_idx').on(table.schoolId),
  ]
);

/* -------------------------------------------------------------------------- */
/* 15. Parent / Guardian Access Log                                           */
/* -------------------------------------------------------------------------- */
export const parentAccessLog = pgTable(
  'parent_access_log',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    parentId: text('parent_id')
      .notNull()
      .references(() => parentAccounts.id, { onDelete: 'cascade' }),
    studentId: text('student_id').references(() => students.id, { onDelete: 'set null' }),
    action: text('action').notNull(), // 'portal_view' | 'report_view' | 'report_download' | 'qr_scan' | 'attendance_view' | 'fees_view'
    resourceId: text('resource_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('parent_access_log_school_ts_idx').on(table.schoolId, table.createdAt),
    index('parent_access_log_parent_idx').on(table.schoolId, table.parentId),
    index('parent_access_log_student_idx').on(table.schoolId, table.studentId),
  ]
);

/* -------------------------------------------------------------------------- */
/* 16. Attendance Module (QR & Manual Register + Corrections)                 */
/* -------------------------------------------------------------------------- */
export const attendanceRecords = pgTable(
  'attendance_records',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    classId: text('class_id').notNull(),
    date: text('date').notNull(), // YYYY-MM-DD
    period: text('period').notNull().default(''), // '' = daily register, or 'P1', 'P2', etc.
    status: text('status').notNull(), // 'present' | 'late' | 'absent' | 'excused'
    source: text('source').notNull().default('manual'), // 'qr' | 'manual' | 'offline_sync'
    markedBy: text('marked_by').notNull(),
    markedByName: text('marked_by_name').notNull(),
    note: text('note'),
    idempotencyKey: text('idempotency_key'),
    recordedAt: timestamp('recorded_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('attendance_records_unique_slot_idx').on(
      table.schoolId,
      table.studentId,
      table.date,
      table.period
    ),
    index('attendance_records_school_class_date_idx').on(
      table.schoolId,
      table.classId,
      table.date
    ),
    index('attendance_records_school_student_date_idx').on(
      table.schoolId,
      table.studentId,
      table.date
    ),
  ]
);

export const attendanceCorrections = pgTable(
  'attendance_corrections',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    recordId: text('record_id')
      .notNull()
      .references(() => attendanceRecords.id, { onDelete: 'cascade' }),
    studentId: text('student_id').notNull(),
    previousStatus: text('previous_status').notNull(),
    newStatus: text('new_status').notNull(),
    reason: text('reason').notNull(),
    correctedBy: text('corrected_by').notNull(),
    correctedByName: text('corrected_by_name').notNull(),
    correctedAt: timestamp('corrected_at').defaultNow().notNull(),
  },
  (table) => [
    index('attendance_corrections_school_idx').on(table.schoolId),
    index('attendance_corrections_record_idx').on(table.schoolId, table.recordId),
  ]
);

/* -------------------------------------------------------------------------- */
/* 17. School Fees Module (Integer UGX, Append-Only Ledger)                   */
/* -------------------------------------------------------------------------- */
export const feeItems = pgTable(
  'fee_items',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    defaultAmountUgx: integer('default_amount_ugx').notNull().default(0),
    isOptional: boolean('is_optional').notNull().default(false),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('fee_items_school_code_idx').on(table.schoolId, table.code),
    index('fee_items_school_idx').on(table.schoolId),
  ]
);

export const feeStructures = pgTable(
  'fee_structures',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    classId: text('class_id'), // null = all classes
    term: text('term').notNull(),
    academicYear: text('academic_year').notNull(),
    boardingStatus: text('boarding_status').notNull().default('all'), // 'all' | 'day' | 'boarding'
    active: boolean('active').notNull().default(true),
    createdBy: text('created_by').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('fee_structures_school_idx').on(table.schoolId),
    index('fee_structures_lookup_idx').on(table.schoolId, table.academicYear, table.term),
  ]
);

export const feeStructureLines = pgTable(
  'fee_structure_lines',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    structureId: text('structure_id')
      .notNull()
      .references(() => feeStructures.id, { onDelete: 'cascade' }),
    feeItemId: text('fee_item_id')
      .notNull()
      .references(() => feeItems.id, { onDelete: 'restrict' }),
    label: text('label').notNull(),
    amountUgx: integer('amount_ugx').notNull(),
  },
  (table) => [
    index('fee_structure_lines_school_idx').on(table.schoolId),
    index('fee_structure_lines_structure_idx').on(table.schoolId, table.structureId),
  ]
);

export const feeInvoices = pgTable(
  'fee_invoices',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    invoiceNo: text('invoice_no').notNull(),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    structureId: text('structure_id'),
    term: text('term').notNull(),
    academicYear: text('academic_year').notNull(),
    dueDate: text('due_date'),
    totalUgx: integer('total_ugx').notNull(),
    status: text('status').notNull().default('unpaid'), // 'unpaid' | 'partial' | 'paid' | 'void'
    notes: text('notes'),
    issuedBy: text('issued_by').notNull(),
    issuedAt: timestamp('issued_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('fee_invoices_school_no_idx').on(table.schoolId, table.invoiceNo),
    index('fee_invoices_school_student_idx').on(table.schoolId, table.studentId),
    index('fee_invoices_school_term_idx').on(table.schoolId, table.academicYear, table.term),
  ]
);

export const feeInvoiceLines = pgTable(
  'fee_invoice_lines',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    invoiceId: text('invoice_id')
      .notNull()
      .references(() => feeInvoices.id, { onDelete: 'cascade' }),
    feeItemId: text('fee_item_id'),
    label: text('label').notNull(),
    amountUgx: integer('amount_ugx').notNull(),
  },
  (table) => [
    index('fee_invoice_lines_school_idx').on(table.schoolId),
    index('fee_invoice_lines_invoice_idx').on(table.schoolId, table.invoiceId),
  ]
);

export const feeReceiptSequences = pgTable(
  'fee_receipt_sequences',
  {
    id: text('id').primaryKey(), // `${schoolId}:${year}`
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    year: integer('year').notNull(),
    nextSeq: integer('next_seq').notNull().default(1),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('fee_receipt_seq_school_year_idx').on(table.schoolId, table.year)]
);

export const feePayments = pgTable(
  'fee_payments',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    receiptNo: text('receipt_no').notNull(),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    invoiceId: text('invoice_id'),
    amountUgx: integer('amount_ugx').notNull(),
    paymentMethod: text('payment_method').notNull(), // 'cash' | 'bank_deposit' | 'mobile_money_manual' | 'cheque' | 'bursary' | 'adjustment'
    reference: text('reference'),
    provider: text('provider'), // reserved nullable for future payment providers
    externalReference: text('external_reference'), // reserved nullable unique per (school_id, provider, external_reference)
    paidAt: timestamp('paid_at').defaultNow().notNull(),
    receivedBy: text('received_by').notNull(),
    receivedByName: text('received_by_name').notNull(),
    payerName: text('payer_name'),
    notes: text('notes'),
    isReversal: boolean('is_reversal').notNull().default(false),
    reversesPaymentId: text('reverses_payment_id'),
    reversalReason: text('reversal_reason'),
    idempotencyKey: text('idempotency_key'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('fee_payments_school_receipt_idx').on(table.schoolId, table.receiptNo),
    index('fee_payments_school_student_idx').on(table.schoolId, table.studentId),
    index('fee_payments_school_paid_at_idx').on(table.schoolId, table.paidAt),
  ]
);

export const feeLedgerEntries = pgTable(
  'fee_ledger_entries',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    entryType: text('entry_type').notNull(), // 'invoice' | 'opening_balance' | 'payment' | 'reversal' | 'waiver' | 'adjustment'
    direction: text('direction').notNull(), // 'debit' | 'credit'
    amountUgx: integer('amount_ugx').notNull(),
    invoiceId: text('invoice_id'),
    paymentId: text('payment_id'),
    reversesEntryId: text('reverses_entry_id'),
    description: text('description').notNull(),
    reason: text('reason'),
    term: text('term'),
    academicYear: text('academic_year'),
    createdBy: text('created_by').notNull(),
    createdByName: text('created_by_name').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('fee_ledger_school_student_idx').on(table.schoolId, table.studentId, table.createdAt),
    index('fee_ledger_school_created_idx').on(table.schoolId, table.createdAt),
  ]
);

/* -------------------------------------------------------------------------- */
/* 18. Admissions Module (School Admin Only)                                  */
/* -------------------------------------------------------------------------- */
export const admissionSettings = pgTable('admission_settings', {
  schoolId: text('school_id')
    .primaryKey()
    .references(() => schools.id, { onDelete: 'cascade' }),
  numberPattern: text('number_pattern').notNull().default('{SCHOOL}-{YEAR}-{SEQ:4}'),
  nextSeq: integer('next_seq').notNull().default(1),
  currentYear: integer('current_year').notNull().default(2026),
  defaultAcademicYear: text('default_academic_year').notNull().default('2026'),
  defaultTerm: text('default_term').notNull().default('Term I'),
  requireGuardian: boolean('require_guardian').notNull().default(true),
  autoIssueQr: boolean('auto_issue_qr').notNull().default(true),
  updatedBy: text('updated_by').notNull().default('system'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const admissionDrafts = pgTable(
  'admission_drafts',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    step: integer('step').notNull().default(1),
    fullName: text('full_name').notNull().default(''),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    createdBy: text('created_by').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('admission_drafts_school_idx').on(table.schoolId)]
);

export const admissionRecords = pgTable(
  'admission_records',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    admissionNo: text('admission_no').notNull(),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    classId: text('class_id').notNull(),
    academicYear: text('academic_year').notNull(),
    term: text('term').notNull(),
    entrySource: text('entry_source').notNull().default('wizard'), // 'wizard' | 'bulk_import'
    openingInvoiceId: text('opening_invoice_id'),
    guardianIds: jsonb('guardian_ids').$type<string[]>().notNull().default([]),
    qrTokenId: text('qr_token_id'),
    admittedBy: text('admitted_by').notNull(),
    admittedByName: text('admitted_by_name').notNull(),
    notes: text('notes'),
    admittedAt: timestamp('admitted_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('admission_records_school_no_idx').on(table.schoolId, table.admissionNo),
    index('admission_records_school_ts_idx').on(table.schoolId, table.admittedAt),
    index('admission_records_school_class_idx').on(table.schoolId, table.classId),
  ]
);

/* -------------------------------------------------------------------------- */
/* Drizzle Relations                                                          */
/* -------------------------------------------------------------------------- */
export const schoolsRelations = relations(schools, ({ one, many }) => ({
  gradingConfig: one(gradingConfigs, {
    fields: [schools.id],
    references: [gradingConfigs.schoolId],
  }),
  idCardDesign: one(idCardDesigns, {
    fields: [schools.id],
    references: [idCardDesigns.schoolId],
  }),
  schoolModules: many(schoolModules),
  staffTeachers: many(staffTeachers),
  subjects: many(subjects),
  combinations: many(subjectCombinations),
  classes: many(classesStreams),
  students: many(students),
  examinations: many(examinations),
  marksheets: many(marksheets),
  invoices: many(subscriptionInvoices),
  studentQrTokens: many(studentQrTokens),
  parentAccounts: many(parentAccounts),
  parentStudentLinks: many(parentStudentLinks),
  parentAccessLog: many(parentAccessLog),
  reportCardVersions: many(reportCardVersions),
  attendanceRecords: many(attendanceRecords),
  feeItems: many(feeItems),
  feeInvoices: many(feeInvoices),
  feePayments: many(feePayments),
  feeLedgerEntries: many(feeLedgerEntries),
  admissionRecords: many(admissionRecords),
}));
