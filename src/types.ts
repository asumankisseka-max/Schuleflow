export type EducationLevel = 'olevel' | 'alevel';

export type UserRole =
  | 'school_admin'
  | 'admin'
  | 'dos'
  | 'class_teacher'
  | 'teacher'
  | 'bursar'
  | 'headteacher'
  | 'parent';

export type CurriculumScope = 'olevel_only' | 'alevel_only' | 'olevel_alevel';

export type GlobalRole = 'super_admin' | 'school_user' | 'parent';

export type SchoolStatus = 'active' | 'trial' | 'suspended' | 'expired';

export type SubscriptionPlan = 'trial' | 'starter' | 'standard' | 'enterprise';

export type BillingStatus = 'draft' | 'paid' | 'pending' | 'overdue';

export type WorkspaceTab =
  | 'dashboard'
  | 'students'
  | 'classes'
  | 'subjects'
  | 'teachers'
  | 'examinations'
  | 'marks-entry'
  | 'marksheets'
  | 'results-analysis'
  | 'reports'
  | 'academic-history'
  | 'settings'
  | 'users'
  | 'billing'
  | 'platform-admin'
  | 'id-cards'
  | 'parent-accounts'
  | 'qr-management'
  | 'parent-report-access'
  | 'id-card-design'
  | 'parent-portal'
  | 'attendance'
  | 'fees'
  | 'admissions';

export interface UserAccount {
  id: string;
  staffId?: string;
  name: string;
  email: string;
  username: string;
  password: string;
  role: UserRole;
  active: boolean;
  mustChangePassword?: boolean;
  phone?: string;
  assignedClassIds: string[];
  assignedSubjectIds: string[];
  lastLogin?: string;
}

export interface LoginActivityRecord {
  id: string;
  userId: string;
  userName: string;
  role: UserRole;
  timestamp: string;
  action: 'login' | 'logout' | 'password_reset';
}

export type SubjectCategory = 'compulsory' | 'elective' | 'principal' | 'subsidiary';

export interface SubjectDefinition {
  id: string;
  code: string;
  name: string;
  level: EducationLevel;
  category: SubjectCategory;
  maxMarks: number;
  passMark: number;
  competencies: string[];
  archived?: boolean;
}

export interface SubjectCombination {
  id: string;
  code: string;
  name: string;
  principalSubjectIds: string[];
  subsidiarySubjectIds: string[];
}

export interface StreamClass {
  id: string;
  name: string; // e.g., "S.1" or "S.2 East"
  gradeLevel: string; // "S.1" .. "S.6"
  stream?: string; // Optional stream e.g. "East", "West", "Science", "Arts"
  level: EducationLevel;
  classTeacherId: string;
  subjectIds: string[];
  subjectTeacherMap: Record<string, string>; // subjectId -> userId
  archived?: boolean;
}

export type StudentStatus = 'active' | 'transferred' | 'inactive';

export interface StudentProfile {
  id: string;
  studentId?: string;
  admissionNo: string;
  fullName: string;
  gender: 'M' | 'F';
  dateOfBirth?: string;
  classId: string;
  academicYear: string;
  status: StudentStatus;
  combinationId?: string; // A'Level combination
  offeredSubjectIds?: string[]; // Specific subjects offered by student (electives/overrides)
  parentName?: string;
  parentContact?: string;
  photoDataUrl?: string;
  photoUrl?: string | null;
  hasPhoto?: boolean;
}

export type ExamType = 'BOT' | 'Midterm' | 'End of Term';

export interface ExaminationPeriod {
  id: string;
  name: string;
  examType: ExamType;
  term: string;
  academicYear: string;
  levelScope: 'all' | 'olevel' | 'alevel';
  classIds: string[];
  examDate: string;
  submissionDeadline: string;
  locked: boolean;
  published: boolean;
  archived?: boolean;
  createdAt: string;
}

export type MarksheetStatus = 'draft' | 'submitted' | 'returned' | 'approved' | 'published';

export interface MarksheetAuditEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  details: string;
}

export interface MarkEntryItem {
  u1?: string;
  u2?: string;
  u3?: string;
  eot?: string;
  mark?: string;
  custom?: Record<string, string>;
  /** NCDC 2026 A-Level summative exam rubric scores: constructId -> itemId -> array of basis scores (1..basisMax) */
  ncdcBasisScores?: Record<string, Record<string, Array<number | null>>>;
  competencyObservation?: string;
  exempted?: boolean;
  missed?: boolean;
}

export type AssessmentComponent = 'all' | 'u1' | 'u2' | 'u3' | 'eot' | (string & {});

export type CorrectionRequestStatus =
  'pending' | 'approved' | 'rejected' | 'completed' | 'notified' | 'acknowledged';

export interface MarksheetCorrectionRequest {
  id: string;
  schoolId: string;
  marksheetId: string;
  examId: string;
  classId: string;
  subjectId: string;
  assessmentScope: AssessmentComponent;
  requestedByUserId: string;
  requestedByName: string;
  requestedByStaffId?: string;
  reason: string;
  status: CorrectionRequestStatus;
  reviewedByUserId?: string;
  reviewedByName?: string;
  reviewNote?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface MarksheetRecord {
  id: string;
  examId: string;
  classId: string;
  subjectId: string;
  teacherId: string;
  status: MarksheetStatus;
  entries: Record<string, MarkEntryItem>; // studentId -> MarkEntryItem
  submittedAt?: string;
  submittedBy?: string;
  approvedAt?: string;
  approvedBy?: string;
  dosComment?: string;
  version?: number;
  lastModified: string;
  auditHistory: MarksheetAuditEntry[];
}

export interface StudentTermRemarks {
  classTeacherRemark?: string;
  dosRemark?: string;
  headTeacherRemark?: string;
}

export interface GradeBand {
  grade: string;
  minPercentage: number;
  label: string;
  gpa: number;
  description?: string;
}

export interface CbcConfig {
  aoiMaxMark: number; // Default 3
  eotMaxMark: number; // Default 100
  formativeWeight: number; // Default 20
  summativeWeight: number; // Default 80
  roundingMode: 'one_decimal' | 'two_decimals' | 'whole';
  aoiInputMode: 'u1_u3' | 'single_aoi';
}

export type ALevelGradingFrameworkMode = 'auto_by_date' | 'ncdc_2026' | 'legacy_uace';

export interface ALevelLevelBand {
  id: string;
  name: string; // e.g. Elementary, Basic, Satisfactory, Outstanding, Exceptional
  weight: number; // 1..5
  defaultDescriptor?: string;
}

export interface ALevelNcdcGradeRange {
  grade: string; // A, B, C, D, E
  minAvgWeight: number; // e.g. 4.6
  maxAvgWeight: number; // e.g. 5.0
  label: string; // e.g. Exceptional
  description?: string;
}

export interface ALevelConstructItemConfig {
  id: string;
  label: string; // e.g. Item 1 (Scenario Task)
  paper?: string; // e.g. Paper 1
  basesCount: number; // N bases of assessment
  basisLabels?: string[];
}

export interface ALevelSubjectConstructConfig {
  id: string;
  code: string; // e.g. C1
  title: string; // e.g. Mechanics & Properties of Matter
  paper?: string; // e.g. Paper 1
  items: ALevelConstructItemConfig[];
  /** Construct level descriptors keyed by level band id (or name), sourced from NCDC subject guidelines */
  descriptors: Record<string, string>;
}

export interface ALevelSubjectFrameworkConfig {
  subjectKey: string; // Subject code (e.g. P425) or subjectId
  papers: string[]; // e.g. ['Paper 1', 'Paper 2']
  constructs: ALevelSubjectConstructConfig[];
}

export interface ALevelNcdc2026Config {
  gradingFramework: ALevelGradingFrameworkMode;
  effectiveDate: string; // YYYY-MM-DD (e.g. '2026-01-01' or '2028-01-01')
  basisMinScore: number; // Default 1 (Weakest)
  basisMaxScore: number; // Default 4 (1-4 N=5 max 20 / N=6 max 24) or 5 (1-5 max 5N)
  aoiSchoolReportOnly: boolean; // True: AOI shown on school reports only, never in final grade
  passMinAvgWeight: number; // Default 1.9 (Grade D+)
  levelBands: ALevelLevelBand[];
  gradeRanges: ALevelNcdcGradeRange[];
  /** Keyed by uppercase subject code or subject id */
  subjectFrameworks: Record<string, ALevelSubjectFrameworkConfig>;
}

export interface ALevelPolicyConfig {
  maxPrincipalsCount: number; // Default 3
  maxSubsidiariesCount: number; // Default 2
  subsidiaryPassMark: number; // Default 50
  includeSubsidiaryPoints: boolean; // Default true
  ncdc2026?: ALevelNcdc2026Config;
}

export type ReportCardStyle = 'classic' | 'modern' | 'compact';
export type ReportCardCrest = 'shield' | 'book' | 'award' | 'graduation' | 'custom' | 'none';
export type ReportCardAccent = 'school' | 'navy' | 'emerald' | 'burgundy' | 'slate' | 'indigo';

export interface ReportCardLayoutConfig {
  style: ReportCardStyle;
  accentColor: ReportCardAccent;
  useSchoolColors?: boolean;
  tableDensity?: 'compact' | 'standard' | 'spacious';
  fontSizeScale?: 'sm' | 'md' | 'lg';
  headerAlignment: 'split' | 'centered';
  crestType: ReportCardCrest;
  customLogoDataUrl?: string;
  reportTitle: string;
  schoolMotto: string;
  schoolContact: string;
  showStudentPhoto: boolean;
  showSubjectCode: boolean;
  showPassMark: boolean;
  showClassAverage: boolean;
  showSubjectRank: boolean;
  showSubjectTeacher: boolean;
  showClassPosition: boolean;
  showOverallSummaryStrip: boolean;
  showPerformanceChart: boolean;
  showGradingKey: boolean;
  showGradePoints?: boolean;
  showQrCode?: boolean;
  showWatermarkSeal?: boolean;
  showCompetenciesSection: boolean;
  showDosComment: boolean;
  showParentSignature: boolean;
  showSchoolStampBox: boolean;
  showNextTermDate: boolean;
  nextTermClosingDate: string;
  nextTermDate: string;
  leftSignatureLabel: string;
  rightSignatureLabel: string;
  parentSignatureLabel: string;
  footerNote: string;
}

export interface VerifiedReportCardPayload {
  valid: boolean;
  schoolName: string;
  schoolCode: string;
  motto: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  studentName: string;
  admissionNo: string;
  className: string;
  level: EducationLevel;
  examName: string;
  term: string;
  academicYear: string;
  examDate: string;
  percentage: number;
  grade: string;
  gradeLabel: string;
  totalPoints: number;
  rank: number;
  classSize: number;
  status: string;
  assessedCount: number;
  subjectCount: number;
  issuedAt: string;
  published: boolean;
}

export interface SchoolSettings {
  schoolName: string;
  schoolAddress: string;
  schoolPhone: string;
  schoolEmail: string;
  academicYear: string;
  termName: string;
  principalName: string;
  dosName: string;
  curriculumScope?: CurriculumScope;
  badgeDataUrl?: string;
  uniformPrimaryColor?: string;
  uniformSecondaryColor?: string;
  cbcConfig: CbcConfig;
  alevelPolicy: ALevelPolicyConfig;
  olevelGradingScale: GradeBand[];
  alevelGradingScale: GradeBand[];
  reportLayout: ReportCardLayoutConfig;
}

export interface SchoolTenant {
  id: string;
  schoolCode: string;
  name: string;
  subdomain: string;
  ministryRegNo?: string;
  subCounty?: string;
  motto: string;
  logoUrl?: string | null;
  primaryColor?: string;
  secondaryColor?: string;
  address: string;
  phone: string;
  email: string;
  district: string;
  region: string;
  status: SchoolStatus;
  subscriptionStatus: SchoolStatus;
  licenseExpiresAt: string;
  plan: SubscriptionPlan;
  curriculumScope?: CurriculumScope;
  studentQuota: number;
  termFeePerStudentUgx: number;
  billingStatus: BillingStatus;
  nextBillingDate: string;
  academicYear: string;
  termName: string;
  principalName: string;
  dosName: string;
  reportsGeneratedCount: number;
  activeStudentCount?: number;
  staffCount?: number;
  adminStaffId?: string;
  createdAt?: string;
}

export interface PublicSchoolBranding {
  id: string;
  schoolCode: string;
  name: string;
  subdomain: string;
  district: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
}

export interface AuditLogRecord {
  id: string;
  userId: string;
  userEmail: string;
  userRole: string;
  schoolId: string | null;
  schoolName?: string | null;
  action: string;
  details: string;
  timestamp: string;
}

export interface SuperAdminContact {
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
  updatedAt?: string;
}

export interface InvoiceLineItem {
  description: string;
  quantity: number;
  unitPriceUgx: number;
  amountUgx: number;
}

export interface SubscriptionInvoice {
  id: string;
  schoolId: string;
  schoolName?: string;
  schoolCode?: string;
  invoiceNumber?: string;
  title?: string;
  termName: string;
  academicYear: string;
  activeStudentsCount: number;
  licensedQuota: number;
  unitFeeUgx: number;
  totalAmountUgx: number;
  lineItems?: InvoiceLineItem[];
  notes?: string;
  dueDate?: string | null;
  status: BillingStatus;
  issuedAt: string;
  paidAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
  superAdminContact?: SuperAdminContact | null;
}

export interface AuthSessionProfile {
  userId?: number;
  uid: string;
  staffId?: string;
  schoolCode?: string | null;
  email: string;
  username?: string;
  phone?: string;
  name: string;
  globalRole: GlobalRole;
  accountType?: 'staff' | 'super_admin' | 'parent';
  schoolId: string | null;
  schoolRole: UserRole;
  active: boolean;
  mustChangePassword?: boolean;
}

export interface SchoolDatabaseCounts {
  studentsTotal: number;
  activeStudentsCount: number;
  marksheetsTotal: number;
  remarksTotal: number;
  classStudentCounts: Record<string, number>;
}

export interface SchoolDatabase {
  users: UserAccount[];
  loginActivity: LoginActivityRecord[];
  subjects: SubjectDefinition[];
  combinations: SubjectCombination[];
  classes: StreamClass[];
  students: StudentProfile[];
  exams: ExaminationPeriod[];
  marksheets: MarksheetRecord[];
  correctionRequests?: MarksheetCorrectionRequest[];
  studentRemarks: Record<string, StudentTermRemarks>; // key `${examId}:${studentId}`
  settings: SchoolSettings;
  reportsGeneratedCount: number;
  counts?: SchoolDatabaseCounts;
  invoices?: SubscriptionInvoice[];
  superAdminContact?: SuperAdminContact | null;
  enabledModules?: string[];
  moduleSettings?: Record<string, Record<string, unknown>>;
}

/* -------------------------------------------------------------------------- */
/* Computed Result & Validation Models (consumed by Analytics & Report Cards) */
/* -------------------------------------------------------------------------- */

export interface SubjectConfig {
  id: string;
  code: string;
  name: string;
  category: SubjectCategory;
  maxMarks: number;
  passMark: number;
  teacher?: string;
  competencies?: string[];
}

export interface CbcSubjectMarks {
  u1: string;
  u2: string;
  u3: string;
  eot: string;
}

export interface StudentRecord {
  id: string;
  admissionNo: string;
  name: string;
  gender: 'M' | 'F';
  combinationCode?: string;
  combinationName?: string;
  offeredSubjectIds?: string[];
  photoDataUrl?: string;
  marks: Record<string, string>;
  cbcMarks?: Record<string, CbcSubjectMarks>;
  teacherRemark?: string;
  dosRemark?: string;
  headTeacherRemark?: string;
}

export interface ExamClass {
  id: string;
  examId: string;
  classId: string;
  className: string;
  level: EducationLevel;
  examTitle: string;
  classTeacher: string;
  examDate: string;
  subjects: SubjectConfig[];
  students: StudentRecord[];
  lastModified: string;
}

export interface ALevelItemEvaluation {
  itemId: string;
  label: string;
  paper?: string;
  basesCount: number;
  rawScore: number;
  minScore: number;
  maxScore: number;
  levelId: string;
  levelName: string;
  weight: number;
}

export interface ALevelConstructEvaluation {
  constructId: string;
  code: string;
  title: string;
  paper?: string;
  totalBases: number;
  totalScore: number;
  minScore: number;
  maxScore: number;
  levelId: string;
  levelName: string;
  weight: number;
  descriptor: string;
  items: ALevelItemEvaluation[];
}

export interface SubjectStudentResult {
  subjectId: string;
  category: SubjectCategory;
  rawValue: string;
  numericValue: number | null;
  maxMarks: number;
  percentage: number | null;
  grade: string;
  gradeLabel: string;
  points: number;
  passed: boolean | null;
  subjectRank?: number | null;
  exempted: boolean;
  missed: boolean;
  competencyObservation?: string;
  // O'Level CBC breakdown
  u1: number | null;
  u2: number | null;
  u3: number | null;
  aoiAverage: number | null;
  aoiScore20: number | null;
  identifier: number | null; // 1 = Basic, 2 = Moderate, 3 = Outstanding
  eotScore: number | null;
  eotScore80: number | null;
  // A'Level NCDC 2026 construct-based breakdown
  gradingMode?: 'legacy_uace' | 'ncdc_2026';
  avgConstructWeight?: number | null;
  constructResults?: ALevelConstructEvaluation[];
}

export interface StudentCalculatedResult {
  studentId: string;
  admissionNo: string;
  name: string;
  gender: 'M' | 'F';
  combinationCode?: string;
  combinationName?: string;
  photoDataUrl?: string;
  subjectResults: Record<string, SubjectStudentResult>;
  totalObtained: number;
  totalMax: number;
  assessedCount: number;
  subjectCount: number;
  percentage: number;
  grade: string;
  gradeLabel: string;
  gpa: number;
  totalPoints: number;
  principalPassesCount: number;
  subsidiaryPassesCount: number;
  passedAll: boolean;
  failedSubjects: string[];
  status: 'Passed' | 'Needs Support' | 'In Progress';
  rank: number;
  autoRemark: string;
  teacherRemark: string;
  dosRemark: string;
  headTeacherRemark: string;
  /** Average construct weight across NCDC 2026 assessed subjects when applicable */
  avgSubjectWeight?: number | null;
}

export interface SubjectSummary {
  subjectId: string;
  code: string;
  name: string;
  category: SubjectCategory;
  teacher?: string;
  maxMarks: number;
  passMark: number;
  enteredCount: number;
  missingCount: number;
  exemptCount: number;
  missedCount: number;
  mean: number;
  meanPercent: number;
  median: number;
  medianPercent: number;
  highest: number;
  highestPercent: number;
  highestStudents: string[];
  lowest: number;
  lowestPercent: number;
  lowestStudents: string[];
  passCount: number;
  failCount: number;
  passRate: number;
  stdDev: number;
  gradeCounts: Record<string, number>;
}

export interface ClassPerformanceSummary {
  level: EducationLevel;
  studentResults: StudentCalculatedResult[];
  subjectSummaries: SubjectSummary[];
  classMeanPercent: number;
  classMedianPercent: number;
  passRate: number;
  passedCount: number;
  needsSupportCount: number;
  highestStudent: StudentCalculatedResult | null;
  topSubject: SubjectSummary | null;
  gradeDistribution: Array<{
    grade: string;
    label: string;
    count: number;
    percent: number;
  }>;
  topPerformers: StudentCalculatedResult[];
  needsSupportStudents: StudentCalculatedResult[];
}

export interface MarkValidationIssue {
  studentId: string;
  admissionNo: string;
  studentName: string;
  field: string;
  type: 'missing' | 'out_of_range' | 'invalid_number';
  message: string;
}

export interface MarksheetValidationSummary {
  isReadyForSubmission: boolean;
  totalStudents: number;
  completedCount: number;
  missingCount: number;
  invalidCount: number;
  exemptOrMissedCount: number;
  issues: MarkValidationIssue[];
}

export interface StudentTermHistoryPoint {
  examId: string;
  examName: string;
  term: string;
  academicYear: string;
  examDate: string;
  className: string;
  level: EducationLevel;
  percentage: number;
  grade: string;
  totalPoints: number;
  rank: number;
  classSize: number;
  subjectScores: Array<{
    subjectId: string;
    subjectCode: string;
    subjectName: string;
    score: number | null;
    grade: string;
  }>;
}

/* -------------------------------------------------------------------------- */
/* Student ID Cards, Uniform Design, QR Tokens & Parent Report Access Module  */
/* -------------------------------------------------------------------------- */

export type IdCardTemplateId =
  'classic_crest' | 'modern_stripe' | 'vertical_badge' | 'executive_dark' | 'minimal_academic';

export interface IdCardDesignConfig {
  schoolId: string;
  templateId: IdCardTemplateId;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  logoUrl: string | null;
  cardTitle: string;
  mottoLine: string;
  showPhoto: boolean;
  showStream: boolean;
  showAcademicYear: boolean;
  showAdmissionNo: boolean;
  showValidityBanner: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface StudentIdCardRecord {
  studentId: string;
  studentCode?: string | null;
  admissionNo: string;
  fullName: string;
  gender: 'M' | 'F';
  classId: string;
  className: string;
  gradeLevel: string;
  stream: string;
  academicYear: string;
  photoDataUrl: string | null;
  qrTokenId: string;
  qrTokenHint: string;
  qrUrl: string;
  qrStatus: 'active' | 'revoked';
  issuedAt: string;
}

export interface StudentQrTokenRecord {
  id: string;
  schoolId: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  className: string;
  stream: string;
  tokenHint: string;
  status: 'active' | 'revoked';
  revokedReason?: string | null;
  replacedById?: string | null;
  createdBy: string;
  createdAt: string;
  revokedAt?: string | null;
  revokedBy?: string | null;
}

export type ParentAccountStatus = 'pending_activation' | 'active' | 'suspended' | 'deactivated';

export interface ParentLinkedChildSummary {
  studentId: string;
  studentCode?: string | null;
  admissionNo: string;
  fullName: string;
  classId: string;
  className: string;
  stream: string;
  academicYear: string;
  photoDataUrl?: string | null;
  relationship: string;
  isPrimary: boolean;
  status?: 'active' | 'suspended';
  suspendedReason?: string | null;
  suspendedAt?: string | null;
  suspendedBy?: string | null;
  canViewResults?: boolean;
  canViewAttendance?: boolean;
  canViewFees?: boolean;
}

export interface ParentAccountRecord {
  id: string;
  schoolId: string;
  uid: string;
  fullName: string;
  username: string;
  phone: string;
  email?: string | null;
  status: ParentAccountStatus;
  mustChangePassword: boolean;
  contactConsent?: boolean;
  receivesNotices?: boolean;
  activationExpiresAt?: string | null;
  activationUsedAt?: string | null;
  lastLoginAt?: string | null;
  createdAt: string;
  updatedAt: string;
  linkedChildren: ParentLinkedChildSummary[];
}

export interface ParentActivationSlip {
  parentId: string;
  schoolId: string;
  schoolCode: string;
  schoolName: string;
  fullName: string;
  username: string;
  phone: string;
  activationCode: string;
  expiresAt: string;
  portalUrl: string;
  linkedChildren: Array<{
    fullName: string;
    admissionNo: string;
    className: string;
    relationship: string;
  }>;
}

export type ReportCardVersionStatus =
  'draft' | 'pending_approval' | 'published' | 'revoked' | 'superseded';

export interface ReportCardVersionSummary {
  id: string;
  schoolId: string;
  examId: string;
  examName: string;
  term: string;
  academicYear: string;
  classId: string;
  className: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  versionNumber: number;
  status: ReportCardVersionStatus;
  tokenHint: string;
  qrUrl?: string | null;
  supersededByVersionId?: string | null;
  revokedReason?: string | null;
  issuedBy: string;
  issuedAt: string;
  approvedBy?: string | null;
  approvedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReportCardSnapshotPayload {
  exam: {
    id: string;
    name: string;
    examType: ExamType;
    term: string;
    academicYear: string;
    examDate: string;
  };
  classInfo: {
    id: string;
    name: string;
    level: EducationLevel;
    classTeacher: string;
  };
  subjects: SubjectConfig[];
  studentResult: StudentCalculatedResult;
  classSize: number;
  classMeanPercent: number;
  gradingScale: GradeBand[];
  settingsSnapshot: {
    schoolName: string;
    schoolAddress: string;
    schoolPhone: string;
    schoolEmail: string;
    principalName: string;
    dosName: string;
    badgeDataUrl?: string | null;
    primaryColor: string;
    secondaryColor: string;
    alevelPolicy?: ALevelPolicyConfig;
    reportLayout: ReportCardLayoutConfig;
  };
}

export interface ParentChildReportOverview {
  child: ParentLinkedChildSummary;
  latestPublishedReport: ReportCardVersionSummary | null;
  publishedReports: ReportCardVersionSummary[];
}

export interface ParentPortalBootstrap {
  parent: {
    id: string;
    uid: string;
    fullName: string;
    username: string;
    phone: string;
    email?: string | null;
    status: ParentAccountStatus;
    mustChangePassword: boolean;
  };
  school: PublicSchoolBranding & {
    motto: string;
    address: string;
    phone: string;
    email: string;
    academicYear: string;
    termName: string;
  };
  children: ParentChildReportOverview[];
  enabledModules?: string[];
}

export interface ParentResolvedReportDetail {
  accessType: 'student_qr' | 'report_qr' | 'portal';
  qrStatus: 'valid' | 'revoked' | 'superseded' | 'not_published';
  message?: string;
  hasNewerVersion: boolean;
  latestVersionId?: string | null;
  version: ReportCardVersionSummary;
  snapshot: ReportCardSnapshotPayload | null;
  allPublishedForChild: ReportCardVersionSummary[];
}

export interface PublicQrPreviewResponse {
  valid: boolean;
  type: 'student' | 'report';
  qrStatus: 'active' | 'published' | 'revoked' | 'superseded' | 'not_published' | 'invalid';
  message: string;
  school: PublicSchoolBranding | null;
}
