import { AlertTriangle, ArrowRight, Unlock } from 'lucide-react';
import type {
  AssessmentComponent,
  ExaminationPeriod,
  MarksheetCorrectionRequest,
  StreamClass,
  SubjectDefinition,
  WorkspaceTab,
} from '../../types';
import { getScopeLabel, type ExpectedMarksheetItem } from './dashboardHelpers';

interface TeacherLauncherPanelProps {
  activeExam: ExaminationPeriod;
  launcherClass: StreamClass | undefined;
  teacherClasses: StreamClass[];
  launcherSubjects: SubjectDefinition[];
  inProgressLauncherExams: ExaminationPeriod[];
  launcherExamId: string;
  launcherSubjectId: string;
  launcherAssessment: AssessmentComponent;
  launcherOfferingCount: number;
  isSingleAoiLauncher: boolean;
  myCorrectionRequests: MarksheetCorrectionRequest[];
  myMissingMarkAlerts: ExpectedMarksheetItem[];
  allCorrectionRequests: MarksheetCorrectionRequest[];
  classMap: Map<string, StreamClass>;
  subjectMap: Map<string, SubjectDefinition>;
  onChangeExamId: (examId: string) => void;
  onChangeClassId: (classId: string) => void;
  onChangeSubjectId: (subjectId: string) => void;
  onChangeAssessment: (assessment: AssessmentComponent) => void;
  onSelectClassAndNavigate: (
    classId: string,
    tab: WorkspaceTab,
    subjectId?: string,
    assessment?: AssessmentComponent,
    examId?: string
  ) => void;
}

export function TeacherLauncherPanel({
  activeExam,
  launcherClass,
  teacherClasses,
  launcherSubjects,
  inProgressLauncherExams,
  launcherExamId,
  launcherSubjectId,
  launcherAssessment,
  launcherOfferingCount,
  isSingleAoiLauncher,
  myCorrectionRequests,
  myMissingMarkAlerts,
  allCorrectionRequests,
  classMap,
  subjectMap,
  onChangeExamId,
  onChangeClassId,
  onChangeSubjectId,
  onChangeAssessment,
  onSelectClassAndNavigate,
}: TeacherLauncherPanelProps) {
  return (
    <>
      {launcherClass && (
        <section className="rounded-lg border border-blue-200 bg-white p-3.5 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">Quick Marks Entry</h3>
            </div>
            <span className="font-mono text-xs font-semibold tabular-nums text-blue-900">
              {launcherOfferingCount} student{launcherOfferingCount === 1 ? '' : 's'} offering
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div>
              <label
                htmlFor="dash-launch-exam"
                className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1"
              >
                1. Examination (In Progress)
              </label>
              <select
                id="dash-launch-exam"
                value={launcherExamId}
                onChange={(e) => onChangeExamId(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900"
              >
                {inProgressLauncherExams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.name} ({ex.term}) ·{' '}
                    {ex.published ? 'Published' : ex.locked ? 'Locked' : 'In Progress'}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="dash-launch-class"
                className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1"
              >
                2. Class
              </label>
              <select
                id="dash-launch-class"
                value={launcherClass.id}
                onChange={(e) => onChangeClassId(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900"
              >
                {teacherClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.level === 'olevel' ? "O'Level" : "A'Level"})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="dash-launch-subject"
                className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1"
              >
                3. Subject
              </label>
              <select
                id="dash-launch-subject"
                value={launcherSubjectId}
                onChange={(e) => onChangeSubjectId(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900"
              >
                {launcherSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="dash-launch-assessment"
                className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1"
              >
                4. Assessment
              </label>
              <select
                id="dash-launch-assessment"
                value={launcherAssessment}
                onChange={(e) => onChangeAssessment(e.target.value as AssessmentComponent)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900"
              >
                <option value="u1">
                  {isSingleAoiLauncher ? 'Classwork AoI (U1)' : 'U1 — Activity 1'}
                </option>
                {!isSingleAoiLauncher && <option value="u2">U2 — Activity 2</option>}
                {!isSingleAoiLauncher && <option value="u3">U3 — Activity 3</option>}
                <option value="eot">End of Term (EoT Exam)</option>
                <option value="all">All Assessments (U1–U3 &amp; EoT)</option>
              </select>
            </div>

            <button
              type="button"
              disabled={!launcherSubjectId}
              onClick={() =>
                onSelectClassAndNavigate(
                  launcherClass.id,
                  'marks-entry',
                  launcherSubjectId,
                  launcherAssessment,
                  launcherExamId
                )
              }
              className="w-full lg:w-auto sm:col-span-2 lg:col-span-1 inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950 disabled:opacity-40 whitespace-nowrap shrink-0 min-h-[40px] lg:min-h-[36px]"
            >
              <span>Load Students &amp; Enter Marks</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {myCorrectionRequests.length > 0 && (
        <section className="rounded-lg border border-slate-200 bg-white p-3.5 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Correction Requests
              </h3>
            </div>
          </div>

          <div className="divide-y divide-slate-200 border border-slate-200 rounded-md overflow-hidden">
            {myCorrectionRequests.slice(0, 5).map((req) => {
              const clsName = classMap.get(req.classId)?.name ?? req.classId;
              const subName = subjectMap.get(req.subjectId)?.name ?? req.subjectId;
              const isApproved = req.status === 'approved';
              const isPending = req.status === 'pending';
              return (
                <div
                  key={req.id}
                  className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs ${
                    isApproved ? 'bg-emerald-50/70' : 'bg-white'
                  }`}
                >
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">
                        {clsName} · {subName}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-600">{getScopeLabel(req.assessmentScope)}</span>
                      <span className="text-slate-400">·</span>
                      <span
                        className={`font-semibold uppercase text-[11px] ${
                          isApproved
                            ? 'text-emerald-700'
                            : isPending
                              ? 'text-amber-700'
                              : req.status === 'completed'
                                ? 'text-blue-800'
                                : 'text-red-700'
                        }`}
                      >
                        {isApproved
                          ? 'Unlocked by DOS'
                          : isPending
                            ? 'Awaiting DOS Approval'
                            : req.status === 'completed'
                              ? 'Resubmitted'
                              : 'Declined'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 truncate">
                      Reason: {req.reason}
                      {req.reviewNote ? ` · DOS Note: ${req.reviewNote}` : ''}
                    </p>
                  </div>

                  {isApproved && (
                    <button
                      type="button"
                      onClick={() =>
                        onSelectClassAndNavigate(
                          req.classId,
                          'marks-entry',
                          req.subjectId,
                          req.assessmentScope
                        )
                      }
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                    >
                      <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Re-edit &amp; Resubmit</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {myMissingMarkAlerts.length > 0 && (
        <section className="rounded-lg border border-amber-300 bg-amber-50/60 p-3.5 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                className="h-5 w-5 text-amber-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div>
                <h3 className="font-display text-base font-bold text-amber-950">
                  Missing Marks ({myMissingMarkAlerts.length} subject
                  {myMissingMarkAlerts.length === 1 ? '' : 's'})
                </h3>
              </div>
            </div>
          </div>

          <div className="divide-y divide-amber-200 border border-amber-200 rounded-md bg-white overflow-hidden">
            {myMissingMarkAlerts.map((item) => {
              const isSubmittedOrLocked =
                item.status === 'submitted' ||
                item.status === 'approved' ||
                item.status === 'published';
              const hasUnlockedReq = allCorrectionRequests.some(
                (r) =>
                  r.examId === activeExam.id &&
                  r.classId === item.classId &&
                  r.subjectId === item.subjectId &&
                  r.status === 'approved'
              );
              const previewNames = item.missingBreakdown.missingStudentNames.slice(0, 3).join(', ');
              const extraCount = Math.max(0, item.missingBreakdown.missingStudentNames.length - 3);
              return (
                <div
                  key={`${item.classId}-${item.subjectId}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                >
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">
                        {item.className} · {item.subjectName}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono text-[11px] font-semibold text-amber-800">
                        {item.missingBreakdown.summaryText ||
                          `${item.missingBreakdown.missingStudentsCount} missing`}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-[11px] uppercase font-semibold text-slate-600">
                        {item.status === 'missing_sheet' ? 'Not Started' : item.status}
                      </span>
                    </div>
                    {previewNames && (
                      <p className="text-[11px] text-slate-600">
                        Missing for:{' '}
                        <span className="font-medium text-slate-800">{previewNames}</span>
                        {extraCount > 0 ? ` +${extraCount} more` : ''}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onSelectClassAndNavigate(item.classId, 'marks-entry', item.subjectId, 'all')
                    }
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100 whitespace-nowrap"
                  >
                    <span>
                      {(activeExam.locked || activeExam.published) &&
                      isSubmittedOrLocked &&
                      !hasUnlockedReq
                        ? 'Request DOS Approval'
                        : isSubmittedOrLocked
                          ? 'Edit / Resubmit'
                          : 'Enter Missing Marks'}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}
