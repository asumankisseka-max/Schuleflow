import { z } from 'zod';

const USER_ROLES = [
  'school_admin',
  'admin',
  'dos',
  'class_teacher',
  'teacher',
  'bursar',
  'headteacher',
] as const;

export const loginSchema = z.object({
  schoolCode: z.string().trim().max(40).optional(),
  identifier: z.string().trim().min(1, 'Staff ID, email, username, or phone is required.').max(180),
  password: z.string().min(1, 'Password is required.').max(200),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.').max(200),
  newPassword: z.string().min(8, 'New password must be at least 8 characters long.').max(200),
});

export const onboardSchoolSchema = z.object({
  name: z.string().trim().min(2, 'School name is required.').max(160),
  subdomain: z.string().trim().min(2, 'School subdomain is required.').max(64),
  ministryRegNo: z.string().trim().max(80).optional(),
  subCounty: z.string().trim().max(80).optional(),
  motto: z.string().trim().max(200).default('Strive for Excellence & Integrity'),
  district: z.string().trim().min(2).max(80).default('Kampala'),
  region: z.string().trim().min(2).max(80).default('Central'),
  address: z.string().trim().min(2).max(200).default('P.O. Box, Kampala'),
  phone: z.string().trim().min(6).max(40).default('+256 700 000000'),
  email: z.string().trim().email('Valid school email is required.'),
  principalName: z.string().trim().min(2).max(120).default('Headteacher'),
  dosName: z.string().trim().min(2).max(120).default('Director of Studies'),
  adminName: z.string().trim().min(2, 'Primary School Admin name is required.').max(120),
  adminEmail: z.string().trim().email('Valid primary School Admin email is required.'),
  adminPhone: z.string().trim().max(40).optional(),
  adminUsername: z.string().trim().max(80).optional(),
  adminPassword: z.string().min(6).max(200).optional(),
  plan: z.enum(['trial', 'starter', 'standard', 'enterprise']).default('standard'),
  curriculumScope: z.enum(['olevel_only', 'alevel_only', 'olevel_alevel']).default('olevel_alevel'),
  status: z.enum(['active', 'trial', 'suspended', 'expired']).default('active'),
  subscriptionStatus: z.enum(['active', 'trial', 'suspended', 'expired']).optional(),
  licenseExpiresAt: z.string().optional(),
  academicYear: z.string().trim().min(4).max(20).default('2026'),
  termName: z.string().trim().min(2).max(40).default('Term III'),
  enabledModules: z.array(z.string().trim().min(1).max(60)).optional(),
});

export const studentProfileSchema = z.object({
  id: z.string().trim().min(1).max(120),
  studentId: z.string().trim().max(60).optional(),
  admissionNo: z.string().trim().min(1, 'Admission number is required.').max(60),
  fullName: z.string().trim().min(2, 'Student full name is required.').max(160),
  gender: z.enum(['M', 'F']),
  dateOfBirth: z.string().trim().max(40).optional(),
  classId: z.string().trim().min(1, 'Class assignment is required.').max(120),
  academicYear: z.string().trim().min(4).max(20),
  status: z.enum(['active', 'transferred', 'inactive']).default('active'),
  combinationId: z.string().trim().max(120).optional(),
  offeredSubjectIds: z.array(z.string().trim().min(1)).optional(),
  parentName: z.string().trim().max(160).optional(),
  parentContact: z.string().trim().max(40).optional(),
  photoDataUrl: z
    .string()
    .max(4_500_000)
    .refine(
      (val) => {
        const trimmed = val.trim();
        if (!trimmed) return true;
        if (trimmed.toLowerCase().startsWith('data:image/svg+xml')) return false;
        return (
          trimmed.startsWith('https://') ||
          trimmed.startsWith('http://') ||
          trimmed.startsWith('/') ||
          trimmed.startsWith('schools/') ||
          trimmed.startsWith('data:image/')
        );
      },
      { message: 'Student photo must be a PNG, JPEG, WebP, or GIF image (SVG is not allowed).' }
    )
    .optional(),
});

export const createStudentsBodySchema = z
  .object({
    students: z.array(studentProfileSchema).max(1500).optional(),
    student: studentProfileSchema.optional(),
  })
  .refine((d) => (d.students && d.students.length > 0) || Boolean(d.student), {
    message: 'Provide at least one student record.',
  });

export const promoteStudentsSchema = z
  .object({
    studentIds: z.array(z.string().trim().min(1)).min(1, 'Select at least one student.'),
    targetClassId: z.string().trim().min(1).optional(),
    targetAcademicYear: z.string().trim().min(4).max(20).optional(),
    targetStatus: z.enum(['active', 'transferred', 'inactive']).optional(),
    updateSchoolYear: z.boolean().optional(),
    resetElectives: z.boolean().optional(),
  })
  .refine((d) => Boolean(d.targetClassId) || d.targetStatus !== undefined, {
    message: 'Select a target class or completion status.',
  });

export const streamClassPayloadSchema = z.object({
  cls: z.object({
    id: z.string().trim().min(1).max(120),
    name: z.string().trim().max(120).default(''),
    gradeLevel: z.string().trim().min(1, 'Grade level is required.').max(40),
    stream: z.string().trim().max(60).optional(),
    level: z.enum(['olevel', 'alevel']),
    classTeacherId: z.string().max(120).default(''),
    subjectIds: z.array(z.string()).default([]),
    subjectTeacherMap: z.record(z.string(), z.string()).default({}),
    archived: z.boolean().optional(),
  }),
  attachToExamId: z.string().trim().max(120).optional(),
});

export const subjectSchema = z.object({
  id: z.string().trim().min(1).max(120),
  code: z.string().trim().min(1, 'Subject code is required.').max(32),
  name: z.string().trim().min(1, 'Subject name is required.').max(120),
  level: z.enum(['olevel', 'alevel']),
  category: z.enum(['compulsory', 'elective', 'principal', 'subsidiary']),
  maxMarks: z.coerce.number().min(1).max(1000),
  passMark: z.coerce.number().min(0).max(1000),
  competencies: z.array(z.string()).default([]),
  archived: z.boolean().optional(),
});

export const combinationSchema = z.object({
  id: z.string().trim().min(1).max(120),
  code: z.string().trim().min(1, 'Combination code is required.').max(40),
  name: z.string().trim().min(1).max(160),
  principalSubjectIds: z.array(z.string()).min(1, 'Select at least one principal subject.'),
  subsidiarySubjectIds: z.array(z.string()).default([]),
});

export const examSchema = z.object({
  id: z.string().trim().min(1).max(120),
  name: z.string().trim().min(2, 'Exam name is required.').max(160),
  examType: z.enum(['BOT', 'Midterm', 'End of Term']),
  term: z.string().trim().min(1).max(60),
  academicYear: z.string().trim().min(4).max(20),
  levelScope: z.enum(['all', 'olevel', 'alevel']),
  classIds: z.array(z.string()).min(1, 'Select at least one class.'),
  examDate: z.string().trim().min(4).max(40),
  submissionDeadline: z.string().trim().min(4).max(40),
  locked: z.boolean().default(false),
  published: z.boolean().default(false),
  archived: z.boolean().optional(),
  createdAt: z.string().trim().min(4).max(60),
});

const markEntryItemSchema = z.object({
  u1: z.string().max(16).optional(),
  u2: z.string().max(16).optional(),
  u3: z.string().max(16).optional(),
  eot: z.string().max(16).optional(),
  mark: z.string().max(16).optional(),
  ncdcBasisScores: z
    .record(
      z.string().max(80),
      z.record(z.string().max(80), z.array(z.number().min(0).max(20).nullable()).max(30))
    )
    .optional(),
  custom: z.record(z.string().max(60), z.string().max(16)).optional(),
  competencyObservation: z.string().max(500).optional(),
  exempted: z.boolean().optional(),
  missed: z.boolean().optional(),
});

export const marksheetSchema = z.object({
  id: z.string().trim().min(1).max(160),
  examId: z.string().trim().min(1).max(120),
  classId: z.string().trim().min(1).max(120),
  subjectId: z.string().trim().min(1).max(120),
  teacherId: z.string().max(160).default(''),
  status: z.enum(['draft', 'submitted', 'returned', 'approved', 'published']),
  entries: z.record(z.string(), markEntryItemSchema),
  submittedAt: z.string().optional(),
  submittedBy: z.string().optional(),
  approvedAt: z.string().optional(),
  approvedBy: z.string().optional(),
  dosComment: z.string().max(1000).optional(),
  version: z.number().int().positive().optional(),
  lastModified: z.string().min(4).max(60),
  auditHistory: z
    .array(
      z.object({
        id: z.string(),
        timestamp: z.string(),
        actorId: z.string(),
        actorName: z.string(),
        actorRole: z.enum(USER_ROLES),
        action: z.string(),
        details: z.string(),
      })
    )
    .default([]),
});

export const correctionRequestCreateSchema = z.object({
  marksheetId: z.string().trim().max(160).optional(),
  examId: z.string().trim().min(1, 'Exam ID is required.').max(120),
  classId: z.string().trim().min(1, 'Class ID is required.').max(120),
  subjectId: z.string().trim().min(1, 'Subject ID is required.').max(120),
  assessmentScope: z.string().trim().min(1).max(64).default('all'),
  reason: z
    .string()
    .trim()
    .min(3, 'Please provide a brief reason for the correction request.')
    .max(500),
});

export const correctionRequestReviewSchema = z.object({
  reviewNote: z.string().trim().max(500).optional(),
});

export const remarkSchema = z.object({
  examId: z.string().trim().min(1, 'Exam ID is required.').max(120),
  studentId: z.string().trim().min(1, 'Student ID is required.').max(120),
  field: z.enum(['classTeacherRemark', 'dosRemark', 'headTeacherRemark']),
  value: z.string().max(1000),
});

export const staffSchema = z.object({
  id: z.string().trim().min(1).max(160),
  staffId: z.string().trim().max(60).optional(),
  name: z.string().trim().min(2, 'Staff full name is required.').max(160),
  email: z.string().trim().email('Valid email address is required.'),
  username: z.string().trim().min(2).max(120),
  password: z.string().max(200).default(''),
  role: z.enum(USER_ROLES),
  active: z.boolean().default(true),
  mustChangePassword: z.boolean().optional(),
  phone: z.string().trim().max(40).optional(),
  assignedClassIds: z.array(z.string()).default([]),
  assignedSubjectIds: z.array(z.string()).default([]),
  lastLogin: z.string().optional(),
});

export const bulkStaffSchema = z.object({
  staff: z.array(staffSchema).min(1, 'Provide at least one staff account.').max(300),
});

export const mediaUploadSchema = z.object({
  folder: z.enum(['logos', 'students']),
  entityId: z.string().trim().max(120).optional(),
  dataUrl: z.string().min(10, 'Image data is required.').max(4_500_000),
});

const safeImageUrlOrData = z
  .string()
  .max(4_500_000)
  .refine(
    (val) => {
      const trimmed = val.trim();
      if (!trimmed) return true;
      if (trimmed.toLowerCase().startsWith('data:image/svg+xml')) return false;
      return (
        trimmed.startsWith('https://') ||
        trimmed.startsWith('http://') ||
        trimmed.startsWith('/') ||
        trimmed.startsWith('schools/') ||
        trimmed.startsWith('data:image/')
      );
    },
    {
      message:
        'Logo URL must be an https URL, storage path, relative path, or PNG/JPEG/WebP/GIF data URL.',
    }
  );

const gradeBandSchema = z.object({
  grade: z.string().trim().min(1).max(12),
  minPercentage: z.coerce.number().min(0).max(100),
  label: z.string().trim().min(1).max(60),
  gpa: z.coerce.number().min(0).max(100),
  description: z.string().trim().max(240).optional(),
});

export const schoolSettingsSchema = z.object({
  schoolName: z.string().trim().min(2).max(160),
  schoolAddress: z.string().trim().min(2).max(240),
  schoolPhone: z.string().trim().min(4).max(60),
  schoolEmail: z.string().trim().email('Valid school email is required.'),
  academicYear: z.string().trim().min(4).max(20),
  termName: z.string().trim().min(1).max(60),
  principalName: z.string().trim().min(2).max(120),
  dosName: z.string().trim().min(2).max(120),
  curriculumScope: z.enum(['olevel_only', 'alevel_only', 'olevel_alevel']).optional(),
  badgeDataUrl: safeImageUrlOrData.optional().transform((v) => v || undefined),
  uniformPrimaryColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  uniformSecondaryColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  cbcConfig: z.object({
    aoiMaxMark: z.coerce.number().min(1).max(100),
    eotMaxMark: z.coerce.number().min(1).max(100),
    formativeWeight: z.coerce.number().min(0).max(100),
    summativeWeight: z.coerce.number().min(0).max(100),
    roundingMode: z.enum(['one_decimal', 'two_decimals', 'whole']),
    aoiInputMode: z.enum(['u1_u3', 'single_aoi']),
  }),
  alevelPolicy: z.object({
    maxPrincipalsCount: z.coerce.number().int().min(1).max(6),
    maxSubsidiariesCount: z.coerce.number().int().min(0).max(4),
    subsidiaryPassMark: z.coerce.number().min(0).max(100),
    includeSubsidiaryPoints: z.boolean(),
    ncdc2026: z
      .object({
        gradingFramework: z.enum(['auto_by_date', 'ncdc_2026', 'legacy_uace']),
        effectiveDate: z.string().trim().min(4).max(32),
        basisMinScore: z.coerce.number().int().min(0).max(5),
        basisMaxScore: z.coerce.number().int().min(2).max(20),
        aoiSchoolReportOnly: z.boolean(),
        passMinAvgWeight: z.coerce.number().min(1).max(5),
        levelBands: z
          .array(
            z.object({
              id: z.string().trim().min(1).max(40),
              name: z.string().trim().min(1).max(60),
              weight: z.coerce.number().min(1).max(10),
              defaultDescriptor: z.string().trim().max(500).optional(),
            })
          )
          .min(2)
          .max(10),
        gradeRanges: z
          .array(
            z.object({
              grade: z.string().trim().min(1).max(12),
              minAvgWeight: z.coerce.number().min(0).max(10),
              maxAvgWeight: z.coerce.number().min(0).max(10),
              label: z.string().trim().min(1).max(60),
              description: z.string().trim().max(240).optional(),
            })
          )
          .min(1)
          .max(12),
        subjectFrameworks: z.record(
          z.string().max(80),
          z.object({
            subjectKey: z.string().trim().min(1).max(80),
            papers: z.array(z.string().trim().min(1).max(80)).max(12),
            constructs: z
              .array(
                z.object({
                  id: z.string().trim().min(1).max(80),
                  code: z.string().trim().min(1).max(24),
                  title: z.string().trim().min(1).max(180),
                  paper: z.string().trim().max(80).optional(),
                  items: z
                    .array(
                      z.object({
                        id: z.string().trim().min(1).max(80),
                        label: z.string().trim().min(1).max(140),
                        paper: z.string().trim().max(80).optional(),
                        basesCount: z.coerce.number().int().min(1).max(25),
                        basisLabels: z.array(z.string().trim().max(120)).max(25).optional(),
                      })
                    )
                    .max(20),
                  descriptors: z.record(z.string().max(60), z.string().max(600)),
                })
              )
              .max(20),
          })
        ),
      })
      .optional(),
  }),
  olevelGradingScale: z.array(gradeBandSchema).min(1).max(15),
  alevelGradingScale: z.array(gradeBandSchema).min(1).max(15),
  reportLayout: z.object({
    style: z.enum(['classic', 'modern', 'compact']),
    accentColor: z.enum(['school', 'navy', 'emerald', 'burgundy', 'slate', 'indigo']),
    useSchoolColors: z.boolean().optional().default(true),
    tableDensity: z.enum(['compact', 'standard', 'spacious']).optional().default('standard'),
    fontSizeScale: z.enum(['sm', 'md', 'lg']).optional().default('md'),
    headerAlignment: z.enum(['split', 'centered']),
    crestType: z.enum(['shield', 'book', 'award', 'graduation', 'custom', 'none']),
    customLogoDataUrl: safeImageUrlOrData.optional(),
    reportTitle: z.string().trim().max(160),
    schoolMotto: z.string().trim().max(240),
    schoolContact: z.string().trim().max(240),
    showStudentPhoto: z.boolean(),
    showSubjectCode: z.boolean(),
    showPassMark: z.boolean(),
    showClassAverage: z.boolean(),
    showSubjectRank: z.boolean(),
    showSubjectTeacher: z.boolean(),
    showClassPosition: z.boolean(),
    showOverallSummaryStrip: z.boolean(),
    showPerformanceChart: z.boolean(),
    showGradingKey: z.boolean(),
    showGradePoints: z.boolean().optional().default(true),
    showQrCode: z.boolean().optional().default(true),
    showWatermarkSeal: z.boolean().optional().default(false),
    showCompetenciesSection: z.boolean().optional().default(false),
    showDosComment: z.boolean(),
    showParentSignature: z.boolean().optional().default(false),
    showSchoolStampBox: z.boolean(),
    showNextTermDate: z.boolean(),
    nextTermClosingDate: z.string().trim().max(80),
    nextTermDate: z.string().trim().max(80),
    leftSignatureLabel: z.string().trim().max(80),
    rightSignatureLabel: z.string().trim().max(80),
    parentSignatureLabel: z.string().trim().max(80).optional().default(''),
    footerNote: z.string().trim().max(300),
  }),
});

export const updateSchoolSubscriptionSchema = z.object({
  status: z.enum(['active', 'trial', 'suspended', 'expired']).optional(),
  subscriptionStatus: z.enum(['active', 'trial', 'suspended', 'expired']).optional(),
  licenseExpiresAt: z.string().trim().max(60).optional(),
  plan: z.enum(['trial', 'starter', 'standard', 'enterprise']).optional(),
  studentQuota: z.coerce.number().int().min(1).max(20000).optional(),
  termFeePerStudentUgx: z.coerce.number().int().min(0).max(500000).optional(),
  billingStatus: z.enum(['draft', 'paid', 'pending', 'overdue']).optional(),
  nextBillingDate: z.string().trim().max(40).optional(),
});

export const superAdminContactSchema = z.object({
  name: z.string().trim().min(2, 'Full name is required.').max(120),
  title: z.string().trim().max(120).optional(),
  organization: z.string().trim().max(140).optional(),
  email: z.string().trim().email('Valid contact email is required.').max(180),
  phone: z.string().trim().min(5, 'Primary phone number is required.').max(40),
  alternatePhone: z.string().trim().max(40).optional(),
  whatsapp: z.string().trim().max(40).optional(),
  address: z.string().trim().max(240).optional(),
  website: z.string().trim().max(200).optional(),
  officeHours: z.string().trim().max(120).optional(),
  paymentInstructions: z.string().trim().max(1000).optional(),
  syncToAccount: z.boolean().optional(),
});

export const invoiceLineItemSchema = z.object({
  description: z.string().trim().min(2, 'Line item description is required.').max(200),
  quantity: z.coerce.number().int().min(1).max(100000),
  unitPriceUgx: z.coerce.number().int().min(0).max(100_000_000),
});

export const platformInvoiceDraftSchema = z.object({
  schoolId: z.string().trim().min(1, 'Select a school.').max(120),
  title: z.string().trim().min(2, 'Invoice title is required.').max(160),
  termName: z.string().trim().min(1, 'Term name is required.').max(60),
  academicYear: z.string().trim().min(4, 'Academic year is required.').max(20),
  dueDate: z.string().trim().max(40).optional(),
  notes: z.string().trim().max(1000).optional(),
  lineItems: z.array(invoiceLineItemSchema).min(1, 'Add at least one invoice line item.').max(25),
  action: z.enum(['draft', 'issue']).default('draft'),
});

export const platformInvoiceUpdateSchema = z.object({
  title: z.string().trim().min(2, 'Invoice title is required.').max(160),
  termName: z.string().trim().min(1, 'Term name is required.').max(60),
  academicYear: z.string().trim().min(4, 'Academic year is required.').max(20),
  dueDate: z.string().trim().max(40).optional(),
  notes: z.string().trim().max(1000).optional(),
  lineItems: z.array(invoiceLineItemSchema).min(1, 'Add at least one invoice line item.').max(25),
  action: z.enum(['draft', 'issue']).optional(),
});

export const platformInvoiceStatusSchema = z.object({
  status: z.enum(['paid', 'pending', 'overdue']),
});

export const trackReportsSchema = z.object({
  count: z.coerce.number().int().min(1).max(1000).default(1),
});

export const signReportTokensSchema = z.object({
  examId: z.string().trim().min(1).max(120),
  classId: z.string().trim().min(1).max(120),
  studentIds: z.array(z.string().trim().min(1).max(120)).min(1).max(300),
});

export const recoveryLookupSchema = z
  .object({
    identifier: z.string().trim().max(180).optional(),
    schoolCode: z.string().trim().max(40).optional(),
    fullName: z.string().trim().max(160).optional(),
  })
  .refine(
    (d) =>
      Boolean(d.identifier?.trim()) ||
      (Boolean(d.schoolCode?.trim()) && Boolean(d.fullName?.trim())),
    { message: 'Enter your Staff ID, email, or phone — or enter your School Code and full name.' }
  );

export const recoveryVerifySchema = z.object({
  recoveryToken: z.string().trim().min(10).max(2000),
  verification: z.string().trim().min(1, 'Verification details are required.').max(200),
});

export const recoveryResetPasswordSchema = z.object({
  resetToken: z.string().trim().min(10).max(2000),
  newPassword: z.string().min(8, 'New password must be at least 8 characters long.').max(200),
});

export const recoveryRequestAdminSchema = z.object({
  recoveryToken: z.string().trim().min(10).max(2000),
  note: z.string().trim().max(500).optional(),
});

/* -------------------------------------------------------------------------- */
/* Student ID Cards, Uniform Design, Parent Accounts & Report Version Schemas */
/* -------------------------------------------------------------------------- */

const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Colour must be a valid 6-digit hex code like #1E3A8A.');

export const idCardDesignSchema = z.object({
  templateId: z.enum([
    'classic_crest',
    'modern_stripe',
    'vertical_badge',
    'executive_dark',
    'minimal_academic',
  ]),
  primaryColor: hexColorSchema,
  secondaryColor: hexColorSchema,
  accentColor: hexColorSchema,
  logoUrl: safeImageUrlOrData.nullable().optional(),
  cardTitle: z.string().trim().min(2).max(80).default('STUDENT IDENTITY CARD'),
  mottoLine: z.string().trim().max(160).default(''),
  showPhoto: z.boolean().default(true),
  showStream: z.boolean().default(true),
  showAcademicYear: z.boolean().default(true),
  showAdmissionNo: z.boolean().default(true),
  showValidityBanner: z.boolean().default(true),
});

export const prepareIdCardsSchema = z.object({
  classId: z.string().trim().max(120).optional(),
  stream: z.string().trim().max(80).optional(),
  studentIds: z.array(z.string().trim().min(1).max(120)).max(1500).optional(),
});

export const revokeStudentQrSchema = z.object({
  reason: z.string().trim().min(3, 'Enter a short reason (e.g. Lost ID card).').max(240),
});

export const createParentSchema = z.object({
  fullName: z.string().trim().min(2, 'Parent / guardian full name is required.').max(160),
  phone: z.string().trim().min(6, 'Valid phone number is required.').max(40),
  email: z
    .string()
    .trim()
    .email('Provide a valid email address.')
    .max(180)
    .optional()
    .or(z.literal('')),
  studentIds: z
    .array(z.string().trim().min(1).max(120))
    .min(1, 'Link at least one student.')
    .max(20),
  relationship: z.string().trim().min(2).max(60).default('Parent / Guardian'),
  isPrimary: z.boolean().default(true),
});

export const updateParentSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required.').max(160),
  phone: z.string().trim().min(6, 'Phone number is required.').max(40),
  email: z
    .string()
    .trim()
    .email('Provide a valid email address.')
    .max(180)
    .optional()
    .or(z.literal('')),
  status: z.enum(['pending_activation', 'active', 'suspended', 'deactivated']).optional(),
  studentIds: z
    .array(z.string().trim().min(1).max(120))
    .min(1, 'Link at least one student.')
    .max(20),
  relationship: z.string().trim().min(2).max(60).default('Parent / Guardian'),
  isPrimary: z.boolean().default(true),
});

export const resetParentPasswordSchema = z.object({
  newPassword: z.string().min(8).max(200).optional(),
});

export const publicParentActivateSchema = z.object({
  schoolCode: z.string().trim().min(2, 'School Code is required.').max(40),
  username: z.string().trim().min(2, 'Username is required.').max(120),
  activationCode: z.string().trim().min(6, 'Activation code is required.').max(40),
  newPassword: z.string().min(8, 'Password must be at least 8 characters long.').max(200),
});

export const issueReportVersionsSchema = z.object({
  examId: z.string().trim().min(1, 'Exam ID is required.').max(120),
  classId: z.string().trim().max(120).optional(),
  studentIds: z.array(z.string().trim().min(1).max(120)).max(1500).optional(),
});

export const revokeReportVersionSchema = z.object({
  reason: z.string().trim().min(3, 'Enter a revocation reason.').max(300),
});

export function parseWithSchema<T>(
  schema: z.ZodType<T>,
  data: unknown
): { ok: true; data: T } | { ok: false; error: string } {
  const result = schema.safeParse(data);
  if (result.success) {
    return { ok: true, data: result.data };
  }
  const first = result.error.issues[0];
  const path = first?.path?.length ? `${first.path.join('.')}: ` : '';
  return {
    ok: false,
    error: `${path}${first?.message || 'Invalid request payload.'}`,
  };
}
