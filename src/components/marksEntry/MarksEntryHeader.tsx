import type { RefObject } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Clock,
  Download,
  History,
  Lock,
  Plus,
  Save,
  Send,
  ShieldCheck,
  Unlock,
  Upload,
} from 'lucide-react';
import type {
  AssessmentComponent,
  ExaminationPeriod,
  MarkEntryItem,
  MarksheetCorrectionRequest,
  MarksheetRecord,
  MarksheetStatus,
  SchoolSettings,
  StreamClass,
  StudentProfile,
  SubjectDefinition,
} from '../../types';
import type { MarksheetMissingBreakdown } from '../../utils/calculations';
import { downloadSubjectMarksheetTemplate } from '../../utils/excel';
import { getAssessmentLabel } from './marksEntryHelpers';

interface MarksEntryHeaderProps {
  activeExam: ExaminationPeriod;
  activeClass: StreamClass;
  activeSubject: SubjectDefinition;
  settings: SchoolSettings;
  classStudents: StudentProfile[];
  totalClassActiveCount: number;
  currentEntries: Record<string, MarkEntryItem>;
  existingSheet?: MarksheetRecord;
  sheetStatus: MarksheetStatus;
  examClosed: boolean;
  isTeacher: boolean;
  isLockedForTeacher: boolean;
  isOpenWindowCorrection: boolean;
  isAssignedToCurrentTeacher: boolean;
  readOnly: boolean;
  isSingleAoi: boolean;
  isNcdc2026Exam?: boolean;
  ncdcNoticeText?: string;
  hasUnsavedChanges: boolean;
  displayedExams: ExaminationPeriod[];
  examPool: ExaminationPeriod[];
  inProgressExams: ExaminationPeriod[];
  showClosedExams: boolean;
  setShowClosedExams: (v: boolean) => void;
  showAllClassesForTeacher: boolean;
  setShowAllClassesForTeacher: (updater: (v: boolean) => boolean) => void;
  selectableClasses: StreamClass[];
  classSubjects: SubjectDefinition[];
  selectedAssessment: AssessmentComponent;
  setSelectedAssessment: (val: AssessmentComponent) => void;
  availableCustomAssessments: Array<{ name: string; maxMarks: number }>;
  showAddCustomAssessment: boolean;
  setShowAddCustomAssessment: (updater: (v: boolean) => boolean) => void;
  newAssessmentName: string;
  setNewAssessmentName: (val: string) => void;
  newAssessmentMax: string;
  setNewAssessmentMax: (val: string) => void;
  missingBreakdown: MarksheetMissingBreakdown;
  approvedCorrection?: MarksheetCorrectionRequest;
  pendingCorrection?: MarksheetCorrectionRequest;
  latestRejected?: MarksheetCorrectionRequest;
  submitWarning: string | null;
  excelError: string | null;
  fileInputRef: RefObject<HTMLInputElement | null>;
  canRequestCorrection: boolean;
  onSelectExam?: (examId: string) => void;
  onSelectClass: (classId: string) => void;
  onSelectSubject: (subjectId: string) => void;
  onOpenAuditDrawer: () => void;
  onAddCustomAssessment: (e: React.FormEvent) => void;
  onExcelUpload: (file: File) => void;
  onSaveDraft: () => void;
  onSubmitResults: () => void;
  onOpenCorrectionModal: () => void;
}

export function MarksEntryHeader({
  activeExam,
  activeClass,
  activeSubject,
  settings,
  classStudents,
  currentEntries,
  existingSheet,
  sheetStatus,
  examClosed,
  isTeacher,
  isLockedForTeacher,
  isOpenWindowCorrection,
  isAssignedToCurrentTeacher,
  readOnly,
  isSingleAoi,
  isNcdc2026Exam = false,
  ncdcNoticeText,
  hasUnsavedChanges,
  displayedExams,
  examPool,
  inProgressExams,
  showClosedExams,
  setShowClosedExams,
  showAllClassesForTeacher,
  setShowAllClassesForTeacher,
  selectableClasses,
  classSubjects,
  selectedAssessment,
  setSelectedAssessment,
  availableCustomAssessments,
  showAddCustomAssessment,
  setShowAddCustomAssessment,
  newAssessmentName,
  setNewAssessmentName,
  newAssessmentMax,
  setNewAssessmentMax,
  missingBreakdown,
  approvedCorrection,
  pendingCorrection,
  latestRejected,
  submitWarning,
  excelError,
  fileInputRef,
  canRequestCorrection,
  onSelectExam,
  onSelectClass,
  onSelectSubject,
  onOpenAuditDrawer,
  onAddCustomAssessment,
  onExcelUpload,
  onSaveDraft,
  onSubmitResults,
  onOpenCorrectionModal,
}: MarksEntryHeaderProps) {
  return (
    <>
      {/* Top Fast Click-First Selection & Action Bar */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5 sm:p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
                {activeSubject.name} · {activeClass.name}
              </h2>
              <span
                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ${
                  examClosed
                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                    : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                }`}
              >
                {examClosed ? (
                  <>
                    <Lock className="h-3 w-3" />
                    <span>Closed</span>
                  </>
                ) : (
                  <>
                    <Unlock className="h-3 w-3" />
                    <span>Open Window</span>
                  </>
                )}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {displayedExams.length > 1 && onSelectExam && (
              <select
                value={activeExam.id}
                onChange={(e) => onSelectExam(e.target.value)}
                aria-label="Examination period"
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
              >
                {displayedExams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.name} ({ex.locked || ex.published ? 'Closed' : 'Open'})
                  </option>
                ))}
              </select>
            )}
            {examPool.length > inProgressExams.length && (
              <label className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showClosedExams}
                  onChange={(e) => setShowClosedExams(e.target.checked)}
                />
                <span>Closed exams</span>
              </label>
            )}
            {isTeacher && (
              <button
                type="button"
                onClick={() => setShowAllClassesForTeacher((v) => !v)}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                {showAllClassesForTeacher ? 'My Classes Only' : 'All Classes'}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenAuditDrawer}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <History className="h-3.5 w-3.5" />
              <span>History ({existingSheet?.auditHistory.length ?? 0})</span>
            </button>
          </div>
        </div>

        {/* Fast Click Selectors: 1. Class -> 2. Subject -> 3. Assessment */}
        <div className="space-y-2.5 pt-3 border-t border-slate-200">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mr-1 w-20 shrink-0">
              1. Class
            </span>
            {selectableClasses.map((c) => {
              const active = c.id === activeClass.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectClass(c.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap border ${
                    active
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {c.name}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mr-1 w-20 shrink-0">
              2. Subject
            </span>
            {classSubjects.map((s) => {
              const active = s.id === activeSubject.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onSelectSubject(s.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap border ${
                    active
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {s.name}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mr-1 w-20 shrink-0">
              3. Assessment
            </span>
            {(
              [
                {
                  id: 'u1',
                  label: isNcdc2026Exam ? 'U1 (AOI)' : isSingleAoi ? 'Classwork AoI' : 'U1',
                },
                ...(!isSingleAoi
                  ? ([
                      { id: 'u2', label: isNcdc2026Exam ? 'U2 (AOI)' : 'U2' },
                      { id: 'u3', label: isNcdc2026Exam ? 'U3 (AOI)' : 'U3' },
                    ] as const)
                  : []),
                { id: 'eot', label: isNcdc2026Exam ? 'UNEB / EoT Constructs' : 'EoT Exam' },
                ...availableCustomAssessments.map((c) => ({
                  id: c.name,
                  label: `${c.name} (/${c.maxMarks})`,
                })),
                { id: 'all', label: 'All' },
              ] as Array<{ id: AssessmentComponent; label: string }>
            ).map((opt) => {
              const active = selectedAssessment === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSelectedAssessment(opt.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap border ${
                    active
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
            {!readOnly && (
              <button
                type="button"
                onClick={() => setShowAddCustomAssessment((v) => !v)}
                className="inline-flex items-center gap-1 rounded-md border border-dashed border-blue-700 bg-blue-50/40 px-2.5 py-1.5 text-xs font-semibold text-blue-900 hover:bg-blue-50 whitespace-nowrap"
              >
                <Plus className="h-3 w-3" />
                <span>Other Assessment</span>
              </button>
            )}
          </div>

          {showAddCustomAssessment && !readOnly && (
            <form
              onSubmit={onAddCustomAssessment}
              className="flex flex-wrap items-center gap-2 rounded-md border border-blue-200 bg-blue-50/50 p-2.5 text-xs"
            >
              <input
                type="text"
                required
                value={newAssessmentName}
                onChange={(e) => setNewAssessmentName(e.target.value)}
                placeholder="Assessment name (e.g. BOT, Practical, Quiz 1)"
                className="flex-1 min-w-[180px] rounded border border-slate-300 bg-white px-2.5 py-1.5"
              />
              <label className="inline-flex items-center gap-1.5 text-slate-700">
                <span>Max:</span>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={newAssessmentMax}
                  onChange={(e) => setNewAssessmentMax(e.target.value)}
                  className="w-20 rounded border border-slate-300 bg-white px-2 py-1.5 font-mono text-center"
                />
              </label>
              <button
                type="submit"
                className="rounded bg-blue-900 px-3 py-1.5 font-semibold text-white hover:bg-blue-950"
              >
                Add &amp; Select
              </button>
              <button
                type="button"
                onClick={() => setShowAddCustomAssessment(() => false)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-slate-700"
              >
                Cancel
              </button>
            </form>
          )}
        </div>

        {/* Status & Action Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span
              className={`inline-flex items-center gap-1 font-semibold capitalize ${
                approvedCorrection
                  ? 'text-emerald-800'
                  : sheetStatus === 'submitted' ||
                      sheetStatus === 'approved' ||
                      sheetStatus === 'published'
                    ? 'text-emerald-800'
                    : sheetStatus === 'returned'
                      ? 'text-red-700'
                      : 'text-slate-700'
              }`}
            >
              {readOnly ? (
                <Lock className="h-3.5 w-3.5" />
              ) : approvedCorrection ? (
                <Unlock className="h-3.5 w-3.5" />
              ) : null}
              {approvedCorrection
                ? 'Unlocked by DOS'
                : sheetStatus === 'approved'
                  ? 'Status: submitted'
                  : `Status: ${sheetStatus}`}
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>

            <span className="font-mono tabular-nums text-slate-600">
              {getAssessmentLabel(selectedAssessment, isSingleAoi, isNcdc2026Exam)}:{' '}
              <strong>{missingBreakdown.completedStudents}</strong>/{classStudents.length}
            </span>

            {missingBreakdown.missingStudentsCount > 0 && (
              <span className="text-amber-700 font-semibold font-mono tabular-nums">
                {missingBreakdown.missingStudentsCount} missing
              </span>
            )}
            {missingBreakdown.invalidCount > 0 && (
              <span className="text-red-700 font-semibold font-mono tabular-nums">
                {missingBreakdown.invalidCount} invalid
              </span>
            )}
            {hasUnsavedChanges && <span className="text-blue-800 font-medium">Unsaved</span>}
          </div>

          <div className="w-full sm:w-auto grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void downloadSubjectMarksheetTemplate(
                  activeClass,
                  activeSubject,
                  classStudents,
                  currentEntries,
                  settings,
                  true
                )
              }
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap min-h-[40px] sm:min-h-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Excel</span>
            </button>

            {!readOnly && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onExcelUpload(f);
                    e.currentTarget.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap min-h-[40px] sm:min-h-0"
                >
                  <Upload className="h-3.5 w-3.5 text-emerald-700" />
                  <span>Import Excel</span>
                </button>

                <button
                  type="button"
                  onClick={onSaveDraft}
                  className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap min-h-[40px] sm:min-h-0"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Save Draft</span>
                </button>

                <button
                  type="button"
                  onClick={onSubmitResults}
                  className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-950 whitespace-nowrap min-h-[42px] sm:min-h-0"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>
                    {approvedCorrection
                      ? 'Resubmit Corrected Results'
                      : isOpenWindowCorrection
                        ? 'Save Correction & Notify DOS'
                        : 'Submit & Notify DOS'}
                  </span>
                </button>
              </>
            )}

            {isLockedForTeacher &&
              isAssignedToCurrentTeacher &&
              canRequestCorrection &&
              !pendingCorrection && (
                <button
                  type="button"
                  onClick={onOpenCorrectionModal}
                  className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 rounded-md bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 whitespace-normal sm:whitespace-nowrap text-center min-h-[40px] sm:min-h-0"
                >
                  <Unlock className="h-3.5 w-3.5 shrink-0" />
                  <span>Request DOS Approval</span>
                </button>
              )}
          </div>
        </div>
      </div>

      {/* Approved Correction Unlock Banner (Closed Window) */}
      {approvedCorrection && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-950 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" />
          <span>
            Unlocked by {approvedCorrection.reviewedByName ?? 'DOS'} for{' '}
            <strong>{getAssessmentLabel(approvedCorrection.assessmentScope, isSingleAoi)}</strong>.
          </span>
        </div>
      )}

      {/* Pending DOS Approval Banner (Closed Window) */}
      {isLockedForTeacher && pendingCorrection && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 flex items-center gap-2">
          <Clock className="h-4 w-4 text-amber-700 shrink-0" />
          <span>
            Approval requested ({getAssessmentLabel(pendingCorrection.assessmentScope, isSingleAoi)}
            ) — awaiting DOS approval.
          </span>
        </div>
      )}

      {/* Declined Correction Request Notice */}
      {isLockedForTeacher && latestRejected && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-900 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-red-700 shrink-0" />
          <span>
            Request declined by {latestRejected.reviewedByName ?? 'DOS'}:{' '}
            {latestRejected.reviewNote || 'No note provided.'}
          </span>
        </div>
      )}

      {/* DOS Returned Comment */}
      {existingSheet?.dosComment && sheetStatus === 'returned' && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-900 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-red-700 shrink-0" />
          <span>Returned by DOS: {existingSheet.dosComment}</span>
        </div>
      )}

      {isNcdc2026Exam && ncdcNoticeText && (
        <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-2 text-xs text-blue-950">
          {ncdcNoticeText}
        </div>
      )}

      {/* Per-Assessment Missing Marks Alert ONLY */}
      {classStudents.length > 0 && missingBreakdown.missingStudentsCount > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50/80 px-4 py-2.5 text-xs text-amber-950 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">
              Missing {getAssessmentLabel(selectedAssessment, isSingleAoi, isNcdc2026Exam)} marks (
              {missingBreakdown.missingStudentsCount}):{' '}
              <span className="font-normal">
                {missingBreakdown.missingStudentNames.slice(0, 8).join(', ')}
                {missingBreakdown.missingStudentNames.length > 8
                  ? ` +${missingBreakdown.missingStudentNames.length - 8} more`
                  : ''}
              </span>
            </p>
          </div>
        </div>
      )}

      {!isAssignedToCurrentTeacher && (
        <div className="rounded-md border border-slate-200 bg-slate-100 px-4 py-2.5 text-xs text-slate-700">
          View-only: assigned to another teacher.
        </div>
      )}

      {(submitWarning || excelError) && (
        <div className="rounded-md border border-red-300 bg-red-50 px-4 py-2.5 text-xs text-red-900 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{submitWarning || excelError}</span>
        </div>
      )}
    </>
  );
}
