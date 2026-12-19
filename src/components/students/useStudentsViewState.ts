import { useMemo, useRef, useState } from 'react';
import type {
  CurriculumScope,
  StreamClass,
  StudentProfile,
  StudentStatus,
  SubjectCombination,
  SubjectDefinition,
  UserRole,
} from '../../types';
import {
  parseExcelFile,
  parseStudentDirectoryExcel,
  type StudentDirectoryImportRow,
} from '../../utils/excel';
import {
  extractSchoolInitials,
  generateNextStudentId,
  getNextSequenceNumber,
} from '../../utils/idGenerator';
import { canManageAcademicSetup } from '../../utils/rbac';
import { validateUgandanPhone } from '../../utils/validation';

export interface UseStudentsViewStateArgs {
  students: StudentProfile[];
  classes: StreamClass[];
  subjects: SubjectDefinition[];
  combinations: SubjectCombination[];
  schoolName: string;
  academicYear: string;
  userRole: UserRole;
  curriculumScope: CurriculumScope;
  onFetchStudentPhoto?: (
    studentId: string
  ) => Promise<{ hasPhoto: boolean; photoUrl: string | null }>;
  onAddStudent: (student: StudentProfile) => void;
  onBulkAddStudents: (students: StudentProfile[]) => void;
  onUpdateStudent: (student: StudentProfile) => void;
}

export function useStudentsViewState({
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
}: UseStudentsViewStateArgs) {
  const canEdit = canManageAcademicSetup(userRole);
  const showAlevel = curriculumScope !== 'olevel_only';

  const scopedClasses = useMemo(() => {
    const filtered = classes.filter((c) =>
      curriculumScope === 'olevel_only'
        ? c.level === 'olevel'
        : curriculumScope === 'alevel_only'
          ? c.level === 'alevel'
          : true
    );
    return filtered.length > 0 ? filtered : classes;
  }, [classes, curriculumScope]);

  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StudentStatus | 'all'>('active');

  const [editingStudent, setEditingStudent] = useState<StudentProfile | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [admissionNo, setAdmissionNo] = useState('');
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState<'M' | 'F'>('F');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [classId, setClassId] = useState(scopedClasses[0]?.id ?? '');
  const [combinationId, setCombinationId] = useState('');
  const [parentName, setParentName] = useState('');
  const [parentContact, setParentContact] = useState('');
  const [status, setStatus] = useState<StudentStatus>('active');
  const [customOfferingsEnabled, setCustomOfferingsEnabled] = useState(false);
  const [offeredSubjectIds, setOfferedSubjectIds] = useState<string[]>([]);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [promoteTargetClassId, setPromoteTargetClassId] = useState(
    scopedClasses[1]?.id ?? scopedClasses[0]?.id ?? ''
  );

  const [promoModalOpen, setPromoModalOpen] = useState(false);
  const [promoSourceClassId, setPromoSourceClassId] = useState(scopedClasses[0]?.id ?? '');
  const [promoMode, setPromoMode] = useState<'promote' | 'graduate'>('promote');
  const [promoTargetClassId, setPromoTargetClassId] = useState(
    scopedClasses[1]?.id ?? scopedClasses[0]?.id ?? ''
  );
  const [promoAcademicYear, setPromoAcademicYear] = useState(() => {
    const num = Number(academicYear);
    return Number.isFinite(num) && num > 2000 ? String(num + 1) : academicYear;
  });
  const [promoUpdateSchoolYear, setPromoUpdateSchoolYear] = useState(false);
  const [promoResetElectives, setPromoResetElectives] = useState(true);
  const [promoStudentIds, setPromoStudentIds] = useState<string[]>([]);

  const [importRows, setImportRows] = useState<StudentDirectoryImportRow[] | null>(null);
  const [importClassId, setImportClassId] = useState(scopedClasses[0]?.id ?? '');
  const [importError, setImportError] = useState<string | null>(null);

  const excelInputRef = useRef<HTMLInputElement | null>(null);

  const schoolInitials = useMemo(() => extractSchoolInitials(schoolName), [schoolName]);
  const nextStudentIdPreview = useMemo(
    () =>
      generateNextStudentId(
        schoolInitials,
        students.map((s) => s.studentId),
        true
      ),
    [schoolInitials, students]
  );
  const nextStudentSeqStart = useMemo(
    () =>
      getNextSequenceNumber(
        students.map((s) => s.studentId),
        'STD'
      ),
    [students]
  );

  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const comboMap = useMemo(() => new Map(combinations.map((c) => [c.id, c])), [combinations]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students
      .filter((s) => {
        if (classFilter !== 'all' && s.classId !== classFilter) return false;
        if (statusFilter !== 'all' && s.status !== statusFilter) return false;
        if (q) {
          return (
            s.fullName.toLowerCase().includes(q) ||
            (s.studentId ?? '').toLowerCase().includes(q) ||
            s.admissionNo.toLowerCase().includes(q) ||
            (s.parentName ?? '').toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => (a.studentId || a.admissionNo).localeCompare(b.studentId || b.admissionNo));
  }, [students, classFilter, statusFilter, search]);

  const suggestPromotionTarget = (sourceClsId: string) => {
    const src = classMap.get(sourceClsId);
    const activeInSource = students
      .filter((s) => s.classId === sourceClsId && s.status === 'active')
      .map((s) => s.id);
    setPromoStudentIds(activeInSource);

    if (!src) return;
    const gradeOrder = ['S.1', 'S.2', 'S.3', 'S.4', 'S.5', 'S.6'];
    const idx = gradeOrder.indexOf(src.gradeLevel);
    if (src.gradeLevel === 'S.6' || (src.gradeLevel === 'S.4' && !showAlevel)) {
      setPromoMode('graduate');
      return;
    }
    setPromoMode('promote');
    if (idx >= 0 && idx + 1 < gradeOrder.length) {
      const nextGrade = gradeOrder[idx + 1];
      const exactStreamMatch = scopedClasses.find(
        (c) =>
          c.id !== src.id &&
          c.gradeLevel === nextGrade &&
          (c.stream ?? '').toLowerCase() === (src.stream ?? '').toLowerCase()
      );
      const gradeMatch = scopedClasses.find((c) => c.id !== src.id && c.gradeLevel === nextGrade);
      const fallback = scopedClasses.find((c) => c.id !== src.id) ?? scopedClasses[0];
      setPromoTargetClassId((exactStreamMatch ?? gradeMatch ?? fallback)?.id ?? '');
    }
  };

  const openPromoModal = () => {
    const defaultSrc =
      (classFilter !== 'all' ? classFilter : undefined) ??
      scopedClasses.find((c) => students.some((s) => s.classId === c.id && s.status === 'active'))
        ?.id ??
      scopedClasses[0]?.id ??
      '';
    setPromoSourceClassId(defaultSrc);
    const num = Number(academicYear);
    setPromoAcademicYear(Number.isFinite(num) && num > 2000 ? String(num + 1) : academicYear);
    setPromoUpdateSchoolYear(false);
    setPromoResetElectives(true);
    suggestPromotionTarget(defaultSrc);
    setPromoModalOpen(true);
  };

  const promoSourceStudents = useMemo(
    () =>
      students
        .filter((s) => s.classId === promoSourceClassId && s.status === 'active')
        .sort((a, b) => (a.studentId || a.admissionNo).localeCompare(b.studentId || b.admissionNo)),
    [students, promoSourceClassId]
  );

  const openAddModal = () => {
    setEditingStudent(null);
    setAdmissionNo(nextStudentIdPreview);
    setFullName('');
    setGender('F');
    setDateOfBirth('');
    const defaultClass = classFilter !== 'all' ? classFilter : (scopedClasses[0]?.id ?? '');
    setClassId(defaultClass);
    setCombinationId('');
    setParentName('');
    setParentContact('');
    setStatus('active');
    setCustomOfferingsEnabled(false);
    setOfferedSubjectIds(classMap.get(defaultClass)?.subjectIds ?? []);
    setPhotoDataUrl(undefined);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (stu: StudentProfile) => {
    setEditingStudent(stu);
    setAdmissionNo(stu.admissionNo);
    setFullName(stu.fullName);
    setGender(stu.gender);
    setDateOfBirth(stu.dateOfBirth ?? '');
    setClassId(stu.classId);
    setCombinationId(stu.combinationId ?? '');
    setParentName(stu.parentName ?? '');
    setParentContact(stu.parentContact ?? '');
    setStatus(stu.status);
    const hasCustom = Boolean(stu.offeredSubjectIds && stu.offeredSubjectIds.length > 0);
    setCustomOfferingsEnabled(hasCustom);
    setOfferedSubjectIds(
      hasCustom ? (stu.offeredSubjectIds ?? []) : (classMap.get(stu.classId)?.subjectIds ?? [])
    );
    setPhotoDataUrl(stu.photoDataUrl || stu.photoUrl || undefined);
    setFormError(null);
    setModalOpen(true);
    if (stu.hasPhoto && !stu.photoDataUrl && !stu.photoUrl && onFetchStudentPhoto) {
      void onFetchStudentPhoto(stu.id)
        .then((res) => {
          if (res.photoUrl) {
            setPhotoDataUrl((prev) => prev ?? res.photoUrl ?? undefined);
          }
        })
        .catch(() => undefined);
    }
  };

  const selectedFormClass = classMap.get(classId);

  const handleSaveStudent = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAdm = admissionNo.trim();
    const cleanName = fullName.trim();
    if (!cleanAdm || !cleanName) {
      setFormError('Admission Number and Student Full Name are required.');
      return;
    }
    const duplicate = students.find(
      (s) =>
        s.admissionNo.trim().toLowerCase() === cleanAdm.toLowerCase() && s.id !== editingStudent?.id
    );
    if (duplicate) {
      setFormError(`Admission No "${cleanAdm}" is already assigned to ${duplicate.fullName}.`);
      return;
    }

    const phoneCheck = validateUgandanPhone(parentContact, false);
    if (!phoneCheck.valid) {
      setFormError(phoneCheck.error ?? 'Invalid Ugandan parent phone number.');
      return;
    }

    const resolvedOfferedSubjects =
      customOfferingsEnabled && offeredSubjectIds.length > 0 ? offeredSubjectIds : undefined;

    const payload: StudentProfile = {
      id: editingStudent?.id ?? `stu-${Date.now()}`,
      studentId: editingStudent?.studentId,
      admissionNo: cleanAdm,
      fullName: cleanName,
      gender,
      dateOfBirth: dateOfBirth || undefined,
      classId,
      academicYear,
      status,
      combinationId:
        selectedFormClass?.level === 'alevel' ? combinationId || combinations[0]?.id : undefined,
      offeredSubjectIds: resolvedOfferedSubjects,
      parentName: parentName.trim() || undefined,
      parentContact: phoneCheck.normalized || undefined,
      photoDataUrl,
    };

    if (editingStudent) {
      onUpdateStudent(payload);
    } else {
      onAddStudent(payload);
    }
    setModalOpen(false);
  };

  const handleExcelSelect = async (file: File) => {
    setImportError(null);
    try {
      const wb = await parseExcelFile(file);
      const sheet = wb.sheets[0];
      if (!sheet || sheet.rows.length < 2) {
        setImportError('The uploaded spreadsheet appears to be empty.');
        return;
      }
      const existingAdms = new Set(students.map((s) => s.admissionNo.trim().toLowerCase()));
      const parsed = parseStudentDirectoryExcel(sheet.rows, existingAdms);
      setImportRows(parsed);
    } catch {
      setImportError('Could not read Excel file. Ensure it is a valid .xlsx or .csv file.');
    }
  };

  const confirmBulkImport = () => {
    if (!importRows) return;
    const valid = importRows.filter((r) => !r.isDuplicate && !r.phoneInvalid && r.fullName);
    const targetCls = classMap.get(importClassId);
    const newStudents: StudentProfile[] = valid.map((r, idx) => ({
      id: `stu-${Date.now()}-${idx}`,
      admissionNo: r.admissionNo,
      fullName: r.fullName,
      gender: r.gender,
      dateOfBirth: r.dateOfBirth,
      classId: importClassId,
      academicYear,
      status: 'active',
      combinationId: targetCls?.level === 'alevel' ? combinations[0]?.id : undefined,
      parentName: r.parentName,
      parentContact: r.parentContact,
    }));
    onBulkAddStudents(newStudents);
    setImportRows(null);
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredStudents.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredStudents.map((s) => s.id));
    }
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return {
    canEdit,
    showAlevel,
    scopedClasses,
    search,
    setSearch,
    classFilter,
    setClassFilter,
    statusFilter,
    setStatusFilter,
    editingStudent,
    modalOpen,
    setModalOpen,
    admissionNo,
    setAdmissionNo,
    fullName,
    setFullName,
    gender,
    setGender,
    dateOfBirth,
    setDateOfBirth,
    classId,
    setClassId,
    combinationId,
    setCombinationId,
    parentName,
    setParentName,
    parentContact,
    setParentContact,
    status,
    setStatus,
    customOfferingsEnabled,
    setCustomOfferingsEnabled,
    offeredSubjectIds,
    setOfferedSubjectIds,
    photoDataUrl,
    setPhotoDataUrl,
    uploadingPhoto,
    setUploadingPhoto,
    confirmDeleteId,
    setConfirmDeleteId,
    formError,
    setFormError,
    selectedIds,
    setSelectedIds,
    promoteTargetClassId,
    setPromoteTargetClassId,
    promoModalOpen,
    setPromoModalOpen,
    promoSourceClassId,
    setPromoSourceClassId,
    promoMode,
    setPromoMode,
    promoTargetClassId,
    setPromoTargetClassId,
    promoAcademicYear,
    setPromoAcademicYear,
    promoUpdateSchoolYear,
    setPromoUpdateSchoolYear,
    promoResetElectives,
    setPromoResetElectives,
    promoStudentIds,
    setPromoStudentIds,
    importRows,
    setImportRows,
    importClassId,
    setImportClassId,
    importError,
    excelInputRef,
    schoolInitials,
    nextStudentIdPreview,
    nextStudentSeqStart,
    classMap,
    subjectMap,
    comboMap,
    filteredStudents,
    promoSourceStudents,
    selectedFormClass,
    suggestPromotionTarget,
    openPromoModal,
    openAddModal,
    openEditModal,
    handleSaveStudent,
    handleExcelSelect,
    confirmBulkImport,
    toggleSelectAll,
    toggleOne,
  };
}
