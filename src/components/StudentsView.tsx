import {
  ArrowRightLeft,
  Download,
  FileSpreadsheet,
  GraduationCap,
  Plus,
  Search,
} from 'lucide-react';
import type {
  CurriculumScope,
  StreamClass,
  StudentProfile,
  StudentStatus,
  SubjectCombination,
  SubjectDefinition,
  UserRole,
} from '../types';
import { downloadStudentImportTemplate } from '../utils/excel';
import { StudentFormModal } from './students/StudentFormModal';
import { StudentImportModal } from './students/StudentImportModal';
import { StudentPromoteModal } from './students/StudentPromoteModal';
import { StudentsDirectoryTable } from './students/StudentsDirectoryTable';
import { useStudentsViewState } from './students/useStudentsViewState';

interface StudentsViewProps {
  students: StudentProfile[];
  classes: StreamClass[];
  subjects?: SubjectDefinition[];
  combinations: SubjectCombination[];
  schoolName: string;
  academicYear: string;
  userRole: UserRole;
  curriculumScope?: CurriculumScope;
  loadingStudents?: boolean;
  onFetchStudentPhoto?: (
    studentId: string
  ) => Promise<{ hasPhoto: boolean; photoUrl: string | null }>;
  onAddStudent: (student: StudentProfile) => void;
  onBulkAddStudents: (students: StudentProfile[]) => void;
  onUpdateStudent: (student: StudentProfile) => void;
  onDeleteStudent?: (studentId: string) => void;
  onUploadStudentPhoto?: (studentId: string, dataUrl: string) => Promise<string>;
  onBulkPromote: (
    studentIds: string[],
    options: {
      targetClassId?: string;
      targetAcademicYear?: string;
      targetStatus?: 'active' | 'transferred' | 'inactive';
      updateSchoolYear?: boolean;
      resetElectives?: boolean;
    }
  ) => void;
  onViewHistory: (studentId: string) => void;
  onViewReportCard: (classId: string, studentId: string) => void;
}

export function StudentsView({
  students,
  classes,
  subjects = [],
  combinations,
  schoolName,
  academicYear,
  userRole,
  curriculumScope = 'olevel_alevel',
  onFetchStudentPhoto,
  onAddStudent,
  onBulkAddStudents,
  onUpdateStudent,
  onDeleteStudent,
  onUploadStudentPhoto,
  onBulkPromote,
  onViewHistory,
  onViewReportCard,
}: StudentsViewProps) {
  const state = useStudentsViewState({
    students,
    classes,
    subjects,
    combinations,
    schoolName,
    academicYear,
    userRole,
    curriculumScope,
    onFetchStudentPhoto,
    onAddStudent,
    onBulkAddStudents,
    onUpdateStudent,
  });

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-bold text-slate-900">Students</h2>
        </div>

        {state.canEdit && (
          <div className="w-full sm:w-auto grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={state.openPromoModal}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 sm:py-1.5 text-xs font-semibold text-blue-900 hover:bg-blue-100 whitespace-nowrap shrink-0"
            >
              <GraduationCap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">End-of-Year Promotion</span>
            </button>
            <button
              type="button"
              onClick={() => void downloadStudentImportTemplate(schoolName)}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 sm:py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Excel Template</span>
            </button>
            <input
              ref={state.excelInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void state.handleExcelSelect(f);
                e.currentTarget.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => state.excelInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 sm:py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet
                className="h-3.5 w-3.5 text-emerald-700 shrink-0"
                aria-hidden="true"
              />
              <span>Import Excel</span>
            </button>
            <button
              type="button"
              onClick={state.openAddModal}
              className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-900 px-3.5 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 text-xs font-medium text-white hover:bg-blue-950 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Register Student</span>
            </button>
          </div>
        )}
      </div>

      {state.importError && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
          {state.importError}
        </div>
      )}

      {/* Search & Filters */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
          <div className="relative w-full sm:flex-1 sm:min-w-[220px] sm:max-w-sm">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={state.search}
              onChange={(e) => state.setSearch(e.target.value)}
              placeholder="Search admission no, name, or parent..."
              className="w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 py-2 sm:py-1.5 text-xs text-slate-900 focus:border-blue-800 focus:outline-none"
            />
          </div>

          <select
            value={state.classFilter}
            onChange={(e) => state.setClassFilter(e.target.value)}
            className="w-full sm:w-auto min-h-[40px] sm:min-h-0 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
          >
            <option value="all">All Classes &amp; Streams</option>
            {state.scopedClasses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.level === 'olevel' ? "O'Level" : "A'Level"})
              </option>
            ))}
          </select>

          <select
            value={state.statusFilter}
            onChange={(e) => state.setStatusFilter(e.target.value as StudentStatus | 'all')}
            className="w-full sm:w-auto min-h-[40px] sm:min-h-0 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
          >
            <option value="active">Active Students</option>
            <option value="transferred">Transferred</option>
            <option value="inactive">Inactive</option>
            <option value="all">All Statuses</option>
          </select>
        </div>

        {/* Bulk Promote Bar */}
        {state.canEdit && state.selectedIds.length > 0 && (
          <div className="w-full sm:w-auto flex flex-wrap items-center gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 sm:py-1.5">
            <span className="text-xs font-semibold text-blue-900">
              {state.selectedIds.length} selected
            </span>
            <select
              value={state.promoteTargetClassId}
              onChange={(e) => state.setPromoteTargetClassId(e.target.value)}
              className="flex-1 sm:flex-initial rounded border border-blue-300 bg-white px-2 py-1.5 sm:py-1 text-xs text-slate-900"
            >
              {state.scopedClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  Move to {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                onBulkPromote(state.selectedIds, {
                  targetClassId: state.promoteTargetClassId,
                  resetElectives: true,
                });
                state.setSelectedIds([]);
              }}
              className="inline-flex items-center justify-center gap-1 rounded bg-blue-900 px-2.5 py-1.5 sm:py-1 text-xs font-medium text-white hover:bg-blue-950 whitespace-nowrap shrink-0"
            >
              <ArrowRightLeft className="h-3 w-3" />
              <span>Promote / Transfer</span>
            </button>
          </div>
        )}
      </div>

      <StudentsDirectoryTable
        canEdit={state.canEdit}
        showAlevel={state.showAlevel}
        filteredStudents={state.filteredStudents}
        selectedIds={state.selectedIds}
        confirmDeleteId={state.confirmDeleteId}
        classMap={state.classMap}
        comboMap={state.comboMap}
        hasDeleteHandler={Boolean(onDeleteStudent)}
        onToggleSelectAll={state.toggleSelectAll}
        onToggleOne={state.toggleOne}
        onSetConfirmDeleteId={state.setConfirmDeleteId}
        onOpenEditModal={state.openEditModal}
        onDeleteStudent={onDeleteStudent}
        onViewHistory={onViewHistory}
        onViewReportCard={onViewReportCard}
      />

      <StudentFormModal
        open={state.modalOpen}
        editingStudent={state.editingStudent}
        nextStudentIdPreview={state.nextStudentIdPreview}
        formError={state.formError}
        admissionNo={state.admissionNo}
        fullName={state.fullName}
        gender={state.gender}
        dateOfBirth={state.dateOfBirth}
        classId={state.classId}
        combinationId={state.combinationId}
        parentName={state.parentName}
        parentContact={state.parentContact}
        status={state.status}
        customOfferingsEnabled={state.customOfferingsEnabled}
        offeredSubjectIds={state.offeredSubjectIds}
        photoDataUrl={state.photoDataUrl}
        uploadingPhoto={state.uploadingPhoto}
        showAlevel={state.showAlevel}
        scopedClasses={state.scopedClasses}
        selectedFormClass={state.selectedFormClass}
        subjects={subjects}
        combinations={combinations}
        classMap={state.classMap}
        subjectMap={state.subjectMap}
        onClose={() => state.setModalOpen(false)}
        onSubmit={state.handleSaveStudent}
        onSetAdmissionNo={state.setAdmissionNo}
        onSetFullName={state.setFullName}
        onSetGender={state.setGender}
        onSetDateOfBirth={state.setDateOfBirth}
        onSetClassId={state.setClassId}
        onSetCombinationId={state.setCombinationId}
        onSetParentName={state.setParentName}
        onSetParentContact={state.setParentContact}
        onSetStatus={state.setStatus}
        onSetCustomOfferingsEnabled={state.setCustomOfferingsEnabled}
        onSetOfferedSubjectIds={state.setOfferedSubjectIds}
        onSetPhotoDataUrl={state.setPhotoDataUrl}
        onSetUploadingPhoto={state.setUploadingPhoto}
        onSetFormError={state.setFormError}
        onUploadStudentPhoto={onUploadStudentPhoto}
      />

      <StudentImportModal
        importRows={state.importRows}
        importClassId={state.importClassId}
        scopedClasses={state.scopedClasses}
        schoolInitials={state.schoolInitials}
        nextStudentSeqStart={state.nextStudentSeqStart}
        onChangeImportClassId={state.setImportClassId}
        onClose={() => state.setImportRows(null)}
        onConfirmImport={state.confirmBulkImport}
      />

      <StudentPromoteModal
        open={state.promoModalOpen}
        academicYear={academicYear}
        students={students}
        scopedClasses={state.scopedClasses}
        promoSourceClassId={state.promoSourceClassId}
        promoMode={state.promoMode}
        promoTargetClassId={state.promoTargetClassId}
        promoAcademicYear={state.promoAcademicYear}
        promoUpdateSchoolYear={state.promoUpdateSchoolYear}
        promoResetElectives={state.promoResetElectives}
        promoStudentIds={state.promoStudentIds}
        promoSourceStudents={state.promoSourceStudents}
        onClose={() => state.setPromoModalOpen(false)}
        onChangeSourceClass={(nextSrc) => {
          state.setPromoSourceClassId(nextSrc);
          state.suggestPromotionTarget(nextSrc);
        }}
        onChangeMode={state.setPromoMode}
        onChangeTargetClassId={state.setPromoTargetClassId}
        onChangeAcademicYear={state.setPromoAcademicYear}
        onChangeUpdateSchoolYear={state.setPromoUpdateSchoolYear}
        onChangeResetElectives={state.setPromoResetElectives}
        onSetPromoStudentIds={state.setPromoStudentIds}
        onConfirmPromote={() => {
          onBulkPromote(state.promoStudentIds, {
            targetClassId: state.promoMode === 'promote' ? state.promoTargetClassId : undefined,
            targetAcademicYear: state.promoAcademicYear.trim() || academicYear,
            targetStatus: state.promoMode === 'graduate' ? 'inactive' : 'active',
            updateSchoolYear: state.promoUpdateSchoolYear,
            resetElectives: state.promoMode === 'promote' ? state.promoResetElectives : false,
          });
          state.setPromoModalOpen(false);
        }}
      />
    </div>
  );
}
