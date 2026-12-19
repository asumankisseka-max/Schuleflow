import type {
  AssessmentComponent,
  ExaminationPeriod,
  MarkEntryItem,
  MarksheetCorrectionRequest,
  MarksheetRecord,
  SchoolSettings,
  StreamClass,
  StudentProfile,
  SubjectCombination,
  SubjectDefinition,
  UserAccount,
} from '../types';
import { MarksEntryGrid } from './marksEntry/MarksEntryGrid';
import { MarksEntryHeader } from './marksEntry/MarksEntryHeader';
import { MarksEntryModals } from './marksEntry/MarksEntryModals';
import { useMarksEntryState } from './marksEntry/useMarksEntryState';

interface MarksEntryViewProps {
  currentUser: UserAccount;
  activeExam: ExaminationPeriod;
  exams?: ExaminationPeriod[];
  activeClass: StreamClass;
  classes: StreamClass[];
  subjects: SubjectDefinition[];
  combinations: SubjectCombination[];
  students: StudentProfile[];
  marksheets: MarksheetRecord[];
  correctionRequests?: MarksheetCorrectionRequest[];
  settings: SchoolSettings;
  initialSubjectId?: string;
  initialAssessment?: AssessmentComponent;
  onSelectExam?: (examId: string) => void;
  onSelectClass: (classId: string) => void;
  onSaveMarksheetEntries: (
    examId: string,
    classId: string,
    subjectId: string,
    entries: Record<string, MarkEntryItem>,
    actionNote?: string
  ) => void;
  onSubmitMarksheet: (
    examId: string,
    classId: string,
    subjectId: string,
    entries: Record<string, MarkEntryItem>,
    missingSummary?: string
  ) => void;
  onRequestCorrection?: (
    examId: string,
    classId: string,
    subjectId: string,
    assessmentScope: AssessmentComponent,
    reason: string
  ) => Promise<void>;
}

export function MarksEntryView({
  currentUser,
  activeExam,
  exams,
  activeClass,
  classes,
  subjects,
  combinations,
  students,
  marksheets,
  correctionRequests = [],
  settings,
  initialSubjectId,
  initialAssessment = 'all',
  onSelectExam,
  onSelectClass,
  onSaveMarksheetEntries,
  onSubmitMarksheet,
  onRequestCorrection,
}: MarksEntryViewProps) {
  const state = useMarksEntryState({
    currentUser,
    activeExam,
    exams,
    activeClass,
    classes,
    subjects,
    combinations,
    students,
    marksheets,
    correctionRequests,
    settings,
    initialSubjectId,
    initialAssessment,
    onSelectExam,
    onSelectClass,
    onSaveMarksheetEntries,
    onSubmitMarksheet,
    onRequestCorrection,
  });

  if (!state.activeSubject) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        No subjects are assigned for marks entry in {activeClass.name}.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <MarksEntryHeader
        activeExam={activeExam}
        activeClass={activeClass}
        activeSubject={state.activeSubject}
        settings={settings}
        classStudents={state.classStudents}
        totalClassActiveCount={state.totalClassActiveCount}
        currentEntries={state.currentEntries}
        existingSheet={state.existingSheet}
        sheetStatus={state.sheetStatus}
        examClosed={state.examClosed}
        isTeacher={state.isTeacher}
        isLockedForTeacher={state.isLockedForTeacher}
        isOpenWindowCorrection={state.isOpenWindowCorrection}
        isAssignedToCurrentTeacher={state.isAssignedToCurrentTeacher}
        readOnly={state.readOnly}
        isSingleAoi={state.isSingleAoi}
        isNcdc2026Exam={state.isNcdc2026Exam}
        ncdcNoticeText={
          state.isNcdc2026Exam
            ? `NCDC 2026 Rubric Active (Effective ${state.ncdcConfig.effectiveDate}): Basis scale ${state.ncdcConfig.basisMinScore}–${state.ncdcConfig.basisMaxScore}. ${
                state.ncdcConfig.aoiSchoolReportOnly
                  ? 'Topic AOI marks (U1–U3) are for school reports only and excluded from the final UNEB grade.'
                  : ''
              }`
            : undefined
        }
        hasUnsavedChanges={state.hasUnsavedChanges}
        displayedExams={state.displayedExams}
        examPool={state.examPool}
        inProgressExams={state.inProgressExams}
        showClosedExams={state.showClosedExams}
        setShowClosedExams={state.setShowClosedExams}
        showAllClassesForTeacher={state.showAllClassesForTeacher}
        setShowAllClassesForTeacher={state.setShowAllClassesForTeacher}
        selectableClasses={state.selectableClasses}
        classSubjects={state.classSubjects}
        selectedAssessment={state.selectedAssessment}
        setSelectedAssessment={state.setSelectedAssessment}
        availableCustomAssessments={state.availableCustomAssessments}
        showAddCustomAssessment={state.showAddCustomAssessment}
        setShowAddCustomAssessment={state.setShowAddCustomAssessment}
        newAssessmentName={state.newAssessmentName}
        setNewAssessmentName={state.setNewAssessmentName}
        newAssessmentMax={state.newAssessmentMax}
        setNewAssessmentMax={state.setNewAssessmentMax}
        missingBreakdown={state.missingBreakdown}
        approvedCorrection={state.approvedCorrection}
        pendingCorrection={state.pendingCorrection}
        latestRejected={state.latestRejected}
        submitWarning={state.submitWarning}
        excelError={state.excelError}
        fileInputRef={state.fileInputRef}
        canRequestCorrection={Boolean(onRequestCorrection)}
        onSelectExam={onSelectExam}
        onSelectClass={onSelectClass}
        onSelectSubject={state.setSelectedSubjectId}
        onOpenAuditDrawer={() => state.setShowAuditDrawer(true)}
        onAddCustomAssessment={state.handleAddCustomAssessment}
        onExcelUpload={(f) => void state.handleExcelUpload(f)}
        onSaveDraft={state.handleSaveDraft}
        onSubmitResults={state.handleSubmitResults}
        onOpenCorrectionModal={state.handleOpenCorrectionModal}
      />

      <MarksEntryGrid
        activeClass={activeClass}
        activeSubject={state.activeSubject}
        classStudents={state.classStudents}
        currentEntries={state.currentEntries}
        scopedIssuesByStudent={state.scopedIssuesByStudent}
        comboMap={state.comboMap}
        selectedAssessment={state.selectedAssessment}
        availableCustomAssessments={state.availableCustomAssessments}
        isCustomSelected={state.isCustomSelected}
        activeCustomMax={state.activeCustomMax}
        isOlevel={state.isOlevel}
        isSingleAoi={state.isSingleAoi}
        isNcdc2026Exam={state.isNcdc2026Exam}
        ncdcConfig={state.ncdcConfig}
        subjectFramework={state.activeSubjectFramework}
        readOnly={state.readOnly}
        cbc={state.cbc}
        aPolicy={state.aPolicy}
        scale={state.scale}
        onUpdateEntry={state.updateEntry}
        onUpdateCustomMark={state.updateCustomMark}
        onUpdateNcdcBasisScore={state.updateNcdcBasisScore}
        onScoreKeyDown={state.handleScoreKeyDown}
      />

      <MarksEntryModals
        activeClass={activeClass}
        activeExam={activeExam}
        activeSubject={state.activeSubject}
        isSingleAoi={state.isSingleAoi}
        availableCustomAssessments={state.availableCustomAssessments}
        existingSheet={state.existingSheet}
        correctionModalOpen={state.correctionModalOpen}
        correctionScope={state.correctionScope}
        correctionReason={state.correctionReason}
        correctionSubmitting={state.correctionSubmitting}
        correctionError={state.correctionError}
        setCorrectionModalOpen={state.setCorrectionModalOpen}
        setCorrectionScope={state.setCorrectionScope}
        setCorrectionReason={state.setCorrectionReason}
        setCorrectionError={state.setCorrectionError}
        onSubmitCorrectionRequest={(e) => void state.handleSubmitCorrectionRequest(e)}
        excelPreview={state.excelPreview}
        setExcelPreview={state.setExcelPreview}
        onApplyExcelPreview={state.applyExcelPreview}
        showAuditDrawer={state.showAuditDrawer}
        setShowAuditDrawer={state.setShowAuditDrawer}
      />
    </div>
  );
}
