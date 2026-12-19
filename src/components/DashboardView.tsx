import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  Mail,
  Phone,
  Plus,
  Receipt,
} from 'lucide-react';
import type {
  AssessmentComponent,
  CurriculumScope,
  ExaminationPeriod,
  SchoolDatabase,
  UserAccount,
  WorkspaceTab,
} from '../types';
import {
  buildExamClassView,
  calculateClassPerformance,
  filterStudentsOfferingSubject,
} from '../utils/calculations';
import {
  canApproveOrPublishResults,
  isSchoolAdminRole,
  isTeachingRole,
  normalizeUserRole,
  ROLE_DISPLAY_NAMES,
} from '../utils/rbac';
import { DashboardAnalyticsSection } from './dashboard/DashboardAnalyticsSection';
import {
  computeDeadlineInfo,
  computeMarksheetStats,
  teacherMatchesId,
} from './dashboard/dashboardHelpers';
import { useSchoolContext } from '../context/SchoolContext';
import { AttendanceDashboardCard } from './attendance/AttendanceDashboardCard';
import { DosNoticesPanel } from './dashboard/DosNoticesPanel';
import { TeacherLauncherPanel } from './dashboard/TeacherLauncherPanel';

interface DashboardViewProps {
  db: SchoolDatabase;
  currentUser: UserAccount;
  activeExam: ExaminationPeriod | null;
  curriculumScope?: CurriculumScope;
  onNavigate: (tab: WorkspaceTab) => void;
  onSelectClassAndNavigate: (
    classId: string,
    tab: WorkspaceTab,
    subjectId?: string,
    assessment?: AssessmentComponent,
    examId?: string
  ) => void;
  onApproveCorrectionRequest?: (requestId: string, reviewNote?: string) => Promise<void>;
  onRejectCorrectionRequest?: (requestId: string, reviewNote?: string) => Promise<void>;
  onAcknowledgeCorrectionNotice?: (requestId: string) => Promise<void>;
}

export function DashboardView({
  db,
  currentUser,
  activeExam,
  curriculumScope = 'olevel_alevel',
  onNavigate,
  onSelectClassAndNavigate,
  onApproveCorrectionRequest,
  onRejectCorrectionRequest,
  onAcknowledgeCorrectionNotice,
}: DashboardViewProps) {
  const { activeSchoolId, enabledModules } = useSchoolContext();
  const isTeacher = isTeachingRole(currentUser.role);
  const canReviewAsDos = canApproveOrPublishResults(currentUser.role);
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);

  const scopedClasses = useMemo(() => {
    const activeOnly = db.classes.filter((c) => !c.archived);
    const filtered = activeOnly.filter((c) =>
      curriculumScope === 'olevel_only'
        ? c.level === 'olevel'
        : curriculumScope === 'alevel_only'
          ? c.level === 'alevel'
          : true
    );
    return filtered.length > 0 ? filtered : activeOnly;
  }, [db.classes, curriculumScope]);

  const scopedSubjects = useMemo(() => {
    const activeOnly = db.subjects.filter((s) => !s.archived);
    const filtered = activeOnly.filter((s) =>
      curriculumScope === 'olevel_only'
        ? s.level === 'olevel'
        : curriculumScope === 'alevel_only'
          ? s.level === 'alevel'
          : true
    );
    return filtered.length > 0 ? filtered : activeOnly;
  }, [db.subjects, curriculumScope]);

  const activeStudents = useMemo(
    () => db.students.filter((s) => s.status === 'active'),
    [db.students]
  );

  const participatingClasses = useMemo(
    () => (activeExam ? scopedClasses.filter((c) => activeExam.classIds.includes(c.id)) : []),
    [scopedClasses, activeExam]
  );

  const userMap = useMemo(() => new Map(db.users.map((u) => [u.id, u])), [db.users]);
  const subjectMap = useMemo(() => new Map(db.subjects.map((s) => [s.id, s])), [db.subjects]);
  const classMap = useMemo(() => new Map(db.classes.map((c) => [c.id, c])), [db.classes]);

  const teacherClasses = useMemo(() => {
    if (!isTeacher) return scopedClasses;
    const assigned = scopedClasses.filter((cls) => {
      if (teacherMatchesId(cls.classTeacherId, currentUser)) return true;
      if (currentUser.assignedClassIds.includes(cls.id)) return true;
      return cls.subjectIds.some(
        (subId) =>
          teacherMatchesId(cls.subjectTeacherMap[subId], currentUser) ||
          currentUser.assignedSubjectIds.includes(subId)
      );
    });
    return assigned.length > 0 ? assigned : scopedClasses;
  }, [isTeacher, scopedClasses, currentUser]);

  const [launcherClassId, setLauncherClassId] = useState<string>(teacherClasses[0]?.id ?? '');
  useEffect(() => {
    if (!teacherClasses.some((c) => c.id === launcherClassId)) {
      setLauncherClassId(teacherClasses[0]?.id ?? '');
    }
  }, [teacherClasses, launcherClassId]);

  const launcherClass = useMemo(
    () => teacherClasses.find((c) => c.id === launcherClassId) ?? teacherClasses[0],
    [teacherClasses, launcherClassId]
  );

  const launcherSubjects = useMemo(() => {
    if (!launcherClass) return [];
    const allInClass = launcherClass.subjectIds
      .map((id) => subjectMap.get(id))
      .filter((s): s is NonNullable<typeof s> => Boolean(s && !s.archived));
    if (!isTeacher) return allInClass;
    const isHomeroom =
      currentUser.role === 'class_teacher' &&
      (teacherMatchesId(launcherClass.classTeacherId, currentUser) ||
        currentUser.assignedClassIds.includes(launcherClass.id));
    if (isHomeroom) return allInClass;
    const mine = allInClass.filter(
      (s) =>
        teacherMatchesId(launcherClass.subjectTeacherMap[s.id], currentUser) ||
        currentUser.assignedSubjectIds.includes(s.id)
    );
    return mine.length > 0 ? mine : allInClass;
  }, [launcherClass, subjectMap, isTeacher, currentUser]);

  const [launcherSubjectId, setLauncherSubjectId] = useState<string>(launcherSubjects[0]?.id ?? '');
  useEffect(() => {
    if (!launcherSubjects.some((s) => s.id === launcherSubjectId)) {
      setLauncherSubjectId(launcherSubjects[0]?.id ?? '');
    }
  }, [launcherSubjects, launcherSubjectId]);

  const [launcherAssessment, setLauncherAssessment] = useState<AssessmentComponent>('u1');

  const inProgressLauncherExams = useMemo(() => {
    const open = db.exams.filter((e) => !e.archived && !e.locked && !e.published);
    const fallback = activeExam ? [activeExam] : [];
    if (!launcherClass) return open.length > 0 ? open : fallback;
    const matching = open.filter((e) => e.classIds.includes(launcherClass.id));
    if (matching.length > 0) return matching;
    return open.length > 0 ? open : fallback;
  }, [db.exams, launcherClass, activeExam]);

  const [launcherExamId, setLauncherExamId] = useState<string>(
    inProgressLauncherExams[0]?.id ?? activeExam?.id ?? ''
  );
  useEffect(() => {
    const fallbackId = activeExam?.id ?? '';
    if (!inProgressLauncherExams.some((e) => e.id === launcherExamId)) {
      setLauncherExamId(inProgressLauncherExams[0]?.id ?? fallbackId);
    }
  }, [inProgressLauncherExams, launcherExamId, activeExam]);

  const launcherOfferingCount = useMemo(() => {
    if (!launcherClass || !launcherSubjectId) return 0;
    return filterStudentsOfferingSubject(
      activeStudents,
      launcherSubjectId,
      launcherClass,
      db.combinations
    ).length;
  }, [activeStudents, launcherClass, launcherSubjectId, db.combinations]);

  const deadlineInfo = useMemo(() => computeDeadlineInfo(activeExam), [activeExam]);

  const marksheetStats = useMemo(
    () =>
      computeMarksheetStats({
        activeExam,
        participatingClasses,
        activeStudents,
        subjectMap,
        userMap,
        db,
      }),
    [participatingClasses, activeStudents, subjectMap, userMap, db, activeExam]
  );

  const classAnalyticsEntries = useMemo(() => {
    if (!activeExam) return [];
    return participatingClasses.map((cls) => {
      const { examClass, entryMap } = buildExamClassView(activeExam, cls, db);
      const summary = calculateClassPerformance(examClass, db.settings, entryMap);
      return { examClass, summary };
    });
  }, [participatingClasses, activeExam, db]);

  const homeroomClasses = useMemo(() => {
    if (currentUser.role !== 'class_teacher') return [];
    return scopedClasses.filter(
      (c) =>
        teacherMatchesId(c.classTeacherId, currentUser) ||
        currentUser.assignedClassIds.includes(c.id)
    );
  }, [scopedClasses, currentUser]);

  const homeroomSheets = useMemo(() => {
    if (currentUser.role !== 'class_teacher') return [];
    const hrIds = new Set(homeroomClasses.map((c) => c.id));
    return marksheetStats.expectedList.filter((item) => hrIds.has(item.classId));
  }, [marksheetStats.expectedList, homeroomClasses, currentUser.role]);

  const myAssignedSheets = useMemo(() => {
    if (!isTeacher) return [];
    const priority: Record<string, number> = {
      returned: 0,
      missing_sheet: 1,
      draft: 2,
      submitted: 3,
      approved: 4,
      published: 5,
    };
    return marksheetStats.expectedList
      .filter(
        (item) =>
          teacherMatchesId(item.teacherId, currentUser) ||
          currentUser.assignedSubjectIds.includes(item.subjectId) ||
          currentUser.assignedClassIds.includes(item.classId)
      )
      .sort((a, b) => (priority[a.status] ?? 9) - (priority[b.status] ?? 9));
  }, [marksheetStats.expectedList, isTeacher, currentUser]);

  const myMissingMarkAlerts = useMemo(
    () => myAssignedSheets.filter((item) => item.hasMissingMarks),
    [myAssignedSheets]
  );

  const dosMissingMarkAlerts = useMemo(
    () =>
      marksheetStats.expectedList
        .filter((item) => item.hasMissingMarks)
        .sort((a, b) => {
          const aPri = a.status === 'submitted' ? 0 : 1;
          const bPri = b.status === 'submitted' ? 0 : 1;
          if (aPri !== bPri) return aPri - bPri;
          return b.missingBreakdown.missingStudentsCount - a.missingBreakdown.missingStudentsCount;
        }),
    [marksheetStats.expectedList]
  );

  const allCorrectionRequests = useMemo(() => db.correctionRequests ?? [], [db.correctionRequests]);
  const pendingCorrectionRequests = useMemo(
    () =>
      allCorrectionRequests
        .filter((r) => r.status === 'pending')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [allCorrectionRequests]
  );

  const correctionNotifications = useMemo(
    () =>
      allCorrectionRequests
        .filter((r) => r.status === 'notified')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [allCorrectionRequests]
  );

  const myCorrectionRequests = useMemo(() => {
    if (!isTeacher) return [];
    return allCorrectionRequests
      .filter(
        (r) =>
          r.status !== 'notified' &&
          r.status !== 'acknowledged' &&
          (teacherMatchesId(r.requestedByUserId, currentUser) ||
            (currentUser.staffId && r.requestedByStaffId === currentUser.staffId))
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [allCorrectionRequests, isTeacher, currentUser]);

  const handleApproveClick = async (requestId: string) => {
    if (!onApproveCorrectionRequest) return;
    setBusyRequestId(requestId);
    try {
      await onApproveCorrectionRequest(requestId);
    } finally {
      setBusyRequestId(null);
    }
  };

  const handleRejectClick = async (requestId: string) => {
    if (!onRejectCorrectionRequest) return;
    setBusyRequestId(requestId);
    try {
      await onRejectCorrectionRequest(requestId);
    } finally {
      setBusyRequestId(null);
    }
  };

  const handleAcknowledgeClick = async (requestId: string) => {
    if (!onAcknowledgeCorrectionNotice) return;
    setBusyRequestId(requestId);
    try {
      await onAcknowledgeCorrectionNotice(requestId);
    } finally {
      setBusyRequestId(null);
    }
  };

  const isSingleAoiLauncher =
    launcherClass?.level === 'olevel' && db.settings.cbcConfig.aoiInputMode === 'single_aoi';

  const canSeeBillingAlert =
    isSchoolAdminRole(currentUser.role) || normalizeUserRole(currentUser.role) === 'headteacher';
  const unpaidIssuedInvoices = useMemo(
    () => (db.invoices ?? []).filter((inv) => inv.status === 'pending' || inv.status === 'overdue'),
    [db.invoices]
  );
  const latestUnpaidInvoice = unpaidIssuedInvoices[0] ?? null;
  const contact =
    (db.superAdminContact?.configured ? db.superAdminContact : null) ??
    latestUnpaidInvoice?.superAdminContact ??
    db.superAdminContact ??
    null;

  return (
    <div className="space-y-4 sm:space-y-6">
      {activeSchoolId &&
        enabledModules.includes('attendance') &&
        ['school_admin', 'dos', 'headteacher', 'class_teacher', 'teacher'].includes(
          normalizeUserRole(currentUser.role)
        ) && (
          <AttendanceDashboardCard
            schoolId={activeSchoolId}
            onOpenAttendance={() => onNavigate('attendance')}
          />
        )}
      {/* Welcome Banner */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5 sm:p-5 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-blue-800">
            {ROLE_DISPLAY_NAMES[normalizeUserRole(currentUser.role)]}
          </p>
          <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 mt-0.5">
            Welcome, {currentUser.name}
          </h2>
          {activeExam ? (
            <p className="text-xs text-slate-500 mt-1">
              Active Examination: <strong className="text-slate-800">{activeExam.name}</strong> ·{' '}
              {activeExam.term} {activeExam.academicYear} · Deadline:{' '}
              <span className="font-mono text-slate-700">{activeExam.submissionDeadline}</span>
            </p>
          ) : (
            <p className="text-xs text-slate-500 mt-1">No active examination period.</p>
          )}
        </div>

        <div className="w-full sm:w-auto flex flex-wrap items-center gap-2">
          {!activeExam && canReviewAsDos && (
            <button
              type="button"
              onClick={() => onNavigate('examinations')}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-950 whitespace-nowrap min-h-[40px] sm:min-h-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create Examination</span>
            </button>
          )}
          {activeExam && (isTeacher || currentUser.role === 'dos') && (
            <button
              type="button"
              onClick={() => onNavigate('marks-entry')}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-950 whitespace-nowrap min-h-[40px] sm:min-h-0"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {currentUser.role === 'class_teacher' ? 'Enter CA & Exam Marks' : 'Enter Marks'}
              </span>
            </button>
          )}
          {activeExam && canReviewAsDos && (
            <button
              type="button"
              onClick={() => onNavigate('marksheets')}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap min-h-[40px] sm:min-h-0"
            >
              <ClipboardCheck className="h-3.5 w-3.5 text-blue-800" aria-hidden="true" />
              <span>Review Submissions ({marksheetStats.pendingApprovals})</span>
            </button>
          )}
          {activeExam && (
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap min-h-[40px] sm:min-h-0"
            >
              <FileText className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
              <span>Report Cards</span>
            </button>
          )}
        </div>
      </div>

      {/* Issued Subscription Invoice & Super Admin Contact Notice */}
      {canSeeBillingAlert && latestUnpaidInvoice && (
        <section
          className={`rounded-lg border p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4 ${
            latestUnpaidInvoice.status === 'overdue'
              ? 'border-red-300 bg-red-50/70'
              : 'border-amber-300 bg-amber-50/70'
          }`}
        >
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div
              className={`h-9 w-9 rounded-md flex items-center justify-center shrink-0 ${
                latestUnpaidInvoice.status === 'overdue'
                  ? 'bg-red-100 text-red-700'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              <Receipt className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-sm font-bold text-slate-900">
                  {unpaidIssuedInvoices.length === 1
                    ? `Invoice ${latestUnpaidInvoice.invoiceNumber ?? latestUnpaidInvoice.id} Issued (${latestUnpaidInvoice.title || `${latestUnpaidInvoice.termName} ${latestUnpaidInvoice.academicYear}`})`
                    : `${unpaidIssuedInvoices.length} Issued Invoices Awaiting Payment`}
                </h3>
                <span className="font-mono text-xs font-bold tabular-nums text-slate-900">
                  UGX {latestUnpaidInvoice.totalAmountUgx.toLocaleString()}
                </span>
                {latestUnpaidInvoice.dueDate && (
                  <span className="text-[11px] font-medium text-slate-600">
                    · Due {latestUnpaidInvoice.dueDate}
                  </span>
                )}
              </div>
              {contact && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-700">
                  <span>
                    Super Admin Contact: <strong className="text-slate-900">{contact.name}</strong>
                  </span>
                  {contact.phone && (
                    <a
                      href={`tel:${contact.phone}`}
                      className="inline-flex items-center gap-1 font-medium text-blue-900 hover:underline"
                    >
                      <Phone className="h-3 w-3" aria-hidden="true" />
                      <span>{contact.phone}</span>
                    </a>
                  )}
                  {contact.email && (
                    <a
                      href={`mailto:${contact.email}`}
                      className="inline-flex items-center gap-1 font-medium text-blue-900 hover:underline break-all"
                    >
                      <Mail className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>{contact.email}</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('billing')}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-950 whitespace-normal sm:whitespace-nowrap text-center shrink-0 min-h-[40px] sm:min-h-0"
          >
            <span>View Invoice &amp; Super Admin Contact</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </button>
        </section>
      )}

      {/* Empty Exam Callout */}
      {!activeExam && (
        <section className="rounded-lg border border-blue-200 bg-blue-50/50 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <CalendarClock className="h-5 w-5 text-blue-900 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                No Active Examination Period
              </h3>
            </div>
          </div>
          {canReviewAsDos && (
            <button
              type="button"
              onClick={() => onNavigate('examinations')}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-950 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create Examination</span>
            </button>
          )}
        </section>
      )}

      {activeExam && isTeacher && (
        <TeacherLauncherPanel
          activeExam={activeExam}
          launcherClass={launcherClass}
          teacherClasses={teacherClasses}
          launcherSubjects={launcherSubjects}
          inProgressLauncherExams={inProgressLauncherExams}
          launcherExamId={launcherExamId}
          launcherSubjectId={launcherSubjectId}
          launcherAssessment={launcherAssessment}
          launcherOfferingCount={launcherOfferingCount}
          isSingleAoiLauncher={isSingleAoiLauncher}
          myCorrectionRequests={myCorrectionRequests}
          myMissingMarkAlerts={myMissingMarkAlerts}
          allCorrectionRequests={allCorrectionRequests}
          classMap={classMap}
          subjectMap={subjectMap}
          onChangeExamId={setLauncherExamId}
          onChangeClassId={setLauncherClassId}
          onChangeSubjectId={setLauncherSubjectId}
          onChangeAssessment={setLauncherAssessment}
          onSelectClassAndNavigate={onSelectClassAndNavigate}
        />
      )}

      {activeExam && canReviewAsDos && (
        <DosNoticesPanel
          correctionNotifications={correctionNotifications}
          pendingCorrectionRequests={pendingCorrectionRequests}
          dosMissingMarkAlerts={dosMissingMarkAlerts}
          classMap={classMap}
          subjectMap={subjectMap}
          busyRequestId={busyRequestId}
          hasAcknowledgeHandler={Boolean(onAcknowledgeCorrectionNotice)}
          onNavigate={onNavigate}
          onSelectClassAndNavigate={onSelectClassAndNavigate}
          onApproveClick={(id) => void handleApproveClick(id)}
          onRejectClick={(id) => void handleRejectClick(id)}
          onAcknowledgeClick={(id) => void handleAcknowledgeClick(id)}
        />
      )}

      <DashboardAnalyticsSection
        db={db}
        currentUser={currentUser}
        activeExam={activeExam}
        isTeacher={isTeacher}
        activeStudents={activeStudents}
        scopedClasses={scopedClasses}
        scopedSubjects={scopedSubjects}
        marksheetStats={marksheetStats}
        correctionNotificationsCount={correctionNotifications.length}
        pendingCorrectionRequestsCount={pendingCorrectionRequests.length}
        homeroomClasses={homeroomClasses}
        homeroomSheets={homeroomSheets}
        myAssignedSheets={myAssignedSheets}
        myCorrectionRequests={myCorrectionRequests}
        deadlineInfo={deadlineInfo}
        classAnalyticsEntries={classAnalyticsEntries}
        onNavigate={onNavigate}
        onSelectClassAndNavigate={onSelectClassAndNavigate}
      />
    </div>
  );
}
