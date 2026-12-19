import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Users,
} from 'lucide-react';
import type {
  AssessmentComponent,
  ClassPerformanceSummary,
  ExamClass,
  ExaminationPeriod,
  MarksheetCorrectionRequest,
  SchoolDatabase,
  StreamClass,
  StudentProfile,
  SubjectDefinition,
  UserAccount,
  WorkspaceTab,
} from '../../types';
import { isSchoolAdminRole } from '../../utils/rbac';
import { ClassComparisonBarChart } from '../AnalyticsCharts';
import type {
  DashboardMarksheetStats,
  DeadlineInfo,
  ExpectedMarksheetItem,
} from './dashboardHelpers';

interface DashboardAnalyticsSectionProps {
  db: SchoolDatabase;
  currentUser: UserAccount;
  activeExam: ExaminationPeriod | null;
  isTeacher: boolean;
  activeStudents: StudentProfile[];
  scopedClasses: StreamClass[];
  scopedSubjects: SubjectDefinition[];
  marksheetStats: DashboardMarksheetStats;
  correctionNotificationsCount: number;
  pendingCorrectionRequestsCount: number;
  homeroomClasses: StreamClass[];
  homeroomSheets: ExpectedMarksheetItem[];
  myAssignedSheets: ExpectedMarksheetItem[];
  myCorrectionRequests: MarksheetCorrectionRequest[];
  deadlineInfo: DeadlineInfo;
  classAnalyticsEntries: Array<{ examClass: ExamClass; summary: ClassPerformanceSummary }>;
  onNavigate: (tab: WorkspaceTab) => void;
  onSelectClassAndNavigate: (
    classId: string,
    tab: WorkspaceTab,
    subjectId?: string,
    assessment?: AssessmentComponent,
    examId?: string
  ) => void;
}

export function DashboardAnalyticsSection({
  db,
  currentUser,
  activeExam,
  isTeacher,
  activeStudents,
  scopedClasses,
  scopedSubjects,
  marksheetStats,
  correctionNotificationsCount,
  pendingCorrectionRequestsCount,
  homeroomClasses,
  homeroomSheets,
  myAssignedSheets,
  myCorrectionRequests,
  deadlineInfo,
  classAnalyticsEntries,
  onNavigate,
  onSelectClassAndNavigate,
}: DashboardAnalyticsSectionProps) {
  return (
    <>
      {/* 4-Card Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-lg border border-slate-200 bg-white p-3.5 sm:p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Students</span>
            <Users className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-xl sm:text-2xl font-bold tabular-nums text-slate-900">
            {db.counts?.activeStudentsCount ?? activeStudents.length}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {scopedClasses.length} classes · {scopedSubjects.length} subjects
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3.5 sm:p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Marksheets Submitted</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-xl sm:text-2xl font-bold tabular-nums text-slate-900">
            {marksheetStats.submittedOrBeyond}/{marksheetStats.totalExpected}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {Math.max(0, marksheetStats.totalExpected - marksheetStats.submittedOrBeyond)} pending ·{' '}
            {marksheetStats.incompleteResults} missing scores
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3.5 sm:p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>DOS Notifications &amp; Unlocks</span>
            <ClipboardCheck className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-xl sm:text-2xl font-bold tabular-nums text-amber-700">
            {correctionNotificationsCount + pendingCorrectionRequestsCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {correctionNotificationsCount} submission alerts · {pendingCorrectionRequestsCount}{' '}
            unlock requests
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3.5 sm:p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Reports Printed</span>
            <FileText className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-xl sm:text-2xl font-bold tabular-nums text-slate-900">
            {db.reportsGeneratedCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {!activeExam
              ? 'No active exam'
              : activeExam.published
                ? 'Results published'
                : activeExam.locked
                  ? 'Exam locked'
                  : 'Open for marks entry'}
          </p>
        </div>
      </div>

      {/* School Admin Quick Setup Shortcuts */}
      {isSchoolAdminRole(currentUser.role) && (
        <section className="rounded-lg border border-slate-200 bg-white p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900">Quick Actions</h3>
          </div>
          <div className="w-full sm:w-auto flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('examinations')}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <CalendarClock className="h-3.5 w-3.5 text-blue-800" aria-hidden="true" />
              <span>Exams</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('users')}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <Users className="h-3.5 w-3.5 text-blue-800" aria-hidden="true" />
              <span>Staff Accounts</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-blue-800" aria-hidden="true" />
              <span>Students</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('classes')}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <GraduationCap className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
              <span>Classes</span>
            </button>
          </div>
        </section>
      )}

      {/* Class Teacher Homeroom Panel */}
      {activeExam && currentUser.role === 'class_teacher' && (
        <section className="rounded-lg border border-blue-200 bg-white p-3.5 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">My Homeroom Class</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('marks-entry')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-800 hover:underline whitespace-nowrap"
            >
              <span>Open Marks Entry</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {homeroomClasses.length === 0 ? (
            <p className="text-xs text-slate-500 rounded-md border border-slate-200 bg-slate-50 p-3">
              No homeroom classes assigned.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {homeroomClasses.map((cls) => {
                const clsStudentCount =
                  db.counts?.classStudentCounts?.[cls.id] ??
                  activeStudents.filter((s) => s.classId === cls.id).length;
                const sheets = homeroomSheets.filter((s) => s.classId === cls.id);
                const pendingCount = sheets.filter((s) => s.hasMissingMarks).length;
                return (
                  <div
                    key={cls.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/60 p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-display text-sm font-bold text-slate-900">{cls.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {cls.level === 'olevel'
                            ? "O'Level CBC (AoI U1–U3 + EoT)"
                            : "A'Level UACE"}{' '}
                          · <span className="font-mono">{clsStudentCount} students</span>
                        </p>
                      </div>
                      <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-900">
                        {pendingCount > 0 ? `${pendingCount} with missing` : 'All sheets complete'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectClassAndNavigate(cls.id, 'marks-entry')}
                        className="inline-flex items-center gap-1 rounded bg-blue-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-950"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                        <span>Enter CA &amp; Marks</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectClassAndNavigate(cls.id, 'reports')}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        <span>Class Teacher Remarks</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {homeroomSheets.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2 border-t border-slate-200">
              {homeroomSheets.slice(0, 6).map((item) => (
                <button
                  key={`${item.classId}-${item.subjectId}`}
                  type="button"
                  onClick={() =>
                    onSelectClassAndNavigate(item.classId, 'marks-entry', item.subjectId)
                  }
                  className="flex items-center justify-between rounded-md border border-slate-200 bg-white p-2.5 text-left hover:border-blue-300 hover:bg-blue-50/40 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {item.className} · {item.subjectName}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {item.hasMissingMarks
                        ? item.missingBreakdown.summaryText || `${item.incompleteCount} missing`
                        : 'Ready for review'}
                    </p>
                  </div>
                  <span className="shrink-0 ml-2 font-mono text-[10px] font-semibold uppercase text-slate-600">
                    {item.status === 'missing_sheet' ? 'Pending' : item.status}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Teacher-Focused "My Classes & Deadlines" Panel */}
      {activeExam && isTeacher && (
        <section className="rounded-lg border border-slate-200 bg-white p-3.5 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                My Classes &amp; Deadlines ({activeExam.name})
              </h3>
              <p className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                <CalendarClock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>Submission deadline:</span>
                <span className="font-mono tabular-nums font-semibold text-slate-700">
                  {activeExam.submissionDeadline}
                </span>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    deadlineInfo.overdue
                      ? 'font-semibold text-red-700'
                      : deadlineInfo.urgent
                        ? 'font-semibold text-amber-700'
                        : 'text-slate-600'
                  }
                >
                  {deadlineInfo.label}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('marks-entry')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-800 hover:underline whitespace-nowrap shrink-0"
            >
              <span>Open Marks Entry</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {myAssignedSheets.length === 0 ? (
            <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
              No assigned marksheets for {activeExam.name}.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-md overflow-hidden">
              {myAssignedSheets.map((item) => {
                const isDone =
                  item.status === 'submitted' ||
                  item.status === 'approved' ||
                  item.status === 'published';
                const isReturned = item.status === 'returned';
                const hasApprovedUnlock = myCorrectionRequests.some(
                  (r) =>
                    r.examId === activeExam.id &&
                    r.classId === item.classId &&
                    r.subjectId === item.subjectId &&
                    r.status === 'approved'
                );
                return (
                  <div
                    key={`${item.classId}-${item.subjectId}`}
                    className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-slate-900">
                          {item.className} · {item.subjectName}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-slate-600">
                          {item.completedCount}/{item.totalStudents} complete
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span
                          className={`text-[11px] font-semibold uppercase ${
                            hasApprovedUnlock
                              ? 'text-emerald-700'
                              : isReturned
                                ? 'text-red-700'
                                : isDone
                                  ? 'text-blue-800'
                                  : deadlineInfo.overdue
                                    ? 'text-red-700'
                                    : 'text-amber-700'
                          }`}
                        >
                          {hasApprovedUnlock
                            ? 'Unlocked by DOS'
                            : item.status === 'missing_sheet'
                              ? deadlineInfo.overdue
                                ? 'Overdue · Not Started'
                                : 'Not Started'
                              : item.status}
                        </span>
                      </div>

                      {item.hasMissingMarks && (
                        <p className="text-[11px] text-amber-800">
                          Missing: {item.missingBreakdown.summaryText}
                        </p>
                      )}

                      {isReturned && item.dosComment && (
                        <p className="text-[11px] text-red-700 flex items-start gap-1.5">
                          <AlertTriangle
                            className="h-3.5 w-3.5 shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <span>DOS Comment: {item.dosComment}</span>
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        onSelectClassAndNavigate(item.classId, 'marks-entry', item.subjectId, 'all')
                      }
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0"
                    >
                      <span>
                        {hasApprovedUnlock
                          ? 'Re-edit & Resubmit'
                          : isDone && !(activeExam.locked || activeExam.published)
                            ? 'Edit / Resubmit'
                            : isDone
                              ? 'View / Request Approval'
                              : isReturned
                                ? 'Fix & Resubmit'
                                : 'Enter Marks'}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Charts Row: Academic Performance + Marks Submission Progress */}
      {activeExam && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-6">
          <section className="xl:col-span-7 min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-white p-3.5 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Performance Overview ({activeExam.name})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('results-analysis')}
                className="text-xs font-semibold text-blue-800 hover:underline whitespace-nowrap"
              >
                Full Analysis
              </button>
            </div>
            <ClassComparisonBarChart
              entries={classAnalyticsEntries}
              activeClassId=""
              onSelectClass={(cid) => onSelectClassAndNavigate(cid, 'results-analysis')}
            />
          </section>

          <section className="xl:col-span-5 min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-white p-3.5 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Marks Submission Progress
                </h3>
              </div>
            </div>

            <div className="space-y-3.5">
              {marksheetStats.classProgress.map((cp) => (
                <div
                  key={cp.cls.id}
                  className="rounded-md border border-slate-200 p-3 space-y-2 hover:bg-slate-50/60 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => onSelectClassAndNavigate(cp.cls.id, 'marksheets')}
                      className="font-semibold text-slate-900 hover:text-blue-800 text-left min-w-0 truncate"
                    >
                      {cp.cls.name}{' '}
                      <span className="font-normal text-slate-500">
                        ({cp.cls.level === 'olevel' ? "O'Level CBC" : "A'Level"})
                      </span>
                    </button>
                    <span className="font-mono tabular-nums text-slate-700 font-semibold shrink-0">
                      {cp.pctDone}% submitted
                    </span>
                  </div>

                  <div className="flex h-2.5 w-full overflow-hidden rounded bg-slate-100">
                    {cp.total > 0 && (
                      <>
                        <div
                          style={{
                            width: `${((cp.approved + cp.submitted) / cp.total) * 100}%`,
                          }}
                          className="bg-emerald-600"
                          title={`Submitted: ${cp.approved + cp.submitted}`}
                        />
                        <div
                          style={{ width: `${(cp.draftOrReturned / cp.total) * 100}%` }}
                          className="bg-amber-400"
                          title={`Draft / Pending: ${cp.draftOrReturned}`}
                        />
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-slate-500 font-mono tabular-nums">
                    <span>{cp.approved + cp.submitted} submitted</span>
                    <span>{cp.draftOrReturned} draft/not started</span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
