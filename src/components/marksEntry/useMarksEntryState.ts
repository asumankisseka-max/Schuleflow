import { useEffect, useMemo, useRef, useState } from 'react';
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
} from '../../types';
import {
  filterStudentsOfferingSubject,
  getGradingScaleForLevel,
  getMarksheetMissingBreakdown,
  getSubjectFramework,
  hasAnyNcdcBasisScores,
  isNcdc2026ActiveForExam,
  normalizeALevelNcdcConfig,
  validateMarksheetRecord,
} from '../../utils/calculations';
import {
  matchSubjectExcelRows,
  parseExcelFile,
  type SubjectExcelImportResult,
} from '../../utils/excel';
import { isTeachingRole } from '../../utils/rbac';
import { getAssessmentLabel, PRESET_SCOPES, teacherMatchesId } from './marksEntryHelpers';

export interface UseMarksEntryStateParams {
  currentUser: UserAccount;
  activeExam: ExaminationPeriod;
  exams?: ExaminationPeriod[];
  activeClass: StreamClass;
  classes: StreamClass[];
  subjects: SubjectDefinition[];
  combinations: SubjectCombination[];
  students: StudentProfile[];
  marksheets: MarksheetRecord[];
  correctionRequests: MarksheetCorrectionRequest[];
  settings: SchoolSettings;
  initialSubjectId?: string;
  initialAssessment: AssessmentComponent;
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

export function useMarksEntryState(params: UseMarksEntryStateParams) {
  const {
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
  } = params;

  const isTeacher = isTeachingRole(currentUser.role);
  const [showAllClassesForTeacher, setShowAllClassesForTeacher] = useState(false);
  const [showClosedExams, setShowClosedExams] = useState(false);

  const examPool = useMemo(() => {
    const list = exams && exams.length > 0 ? exams : [activeExam];
    return list.filter((e) => !e.archived);
  }, [exams, activeExam]);

  const inProgressExams = useMemo(() => {
    const open = examPool.filter((e) => !e.archived && !e.locked && !e.published);
    const classMatching = open.filter((e) => e.classIds.includes(activeClass.id));
    return classMatching.length > 0 ? classMatching : open;
  }, [examPool, activeClass.id]);

  const displayedExams = useMemo(() => {
    if (!showClosedExams && inProgressExams.length > 0) {
      return inProgressExams;
    }
    return examPool.length > 0 ? examPool : [activeExam];
  }, [showClosedExams, inProgressExams, examPool, activeExam]);

  useEffect(() => {
    if (
      !showClosedExams &&
      onSelectExam &&
      inProgressExams.length > 0 &&
      (activeExam.locked || activeExam.published || activeExam.archived)
    ) {
      onSelectExam(inProgressExams[0].id);
    }
  }, [
    showClosedExams,
    onSelectExam,
    inProgressExams,
    activeExam.locked,
    activeExam.published,
    activeExam.archived,
  ]);

  const teacherAssignedClasses = useMemo(() => {
    if (!isTeacher) return classes;
    const assigned = classes.filter((cls) => {
      if (teacherMatchesId(cls.classTeacherId, currentUser)) return true;
      if (currentUser.assignedClassIds.includes(cls.id)) return true;
      return cls.subjectIds.some(
        (subId) =>
          teacherMatchesId(cls.subjectTeacherMap[subId], currentUser) ||
          currentUser.assignedSubjectIds.includes(subId)
      );
    });
    return assigned.length > 0 ? assigned : classes;
  }, [classes, currentUser, isTeacher]);

  const selectableClasses =
    isTeacher && !showAllClassesForTeacher ? teacherAssignedClasses : classes;

  useEffect(() => {
    if (
      isTeacher &&
      !showAllClassesForTeacher &&
      teacherAssignedClasses.length > 0 &&
      !teacherAssignedClasses.some((c) => c.id === activeClass.id)
    ) {
      onSelectClass(teacherAssignedClasses[0].id);
    }
  }, [isTeacher, showAllClassesForTeacher, teacherAssignedClasses, activeClass.id, onSelectClass]);

  const allClassSubjects = useMemo(() => {
    const map = new Map(subjects.map((s) => [s.id, s]));
    return activeClass.subjectIds
      .map((id) => map.get(id))
      .filter((s): s is SubjectDefinition => Boolean(s));
  }, [activeClass.subjectIds, subjects]);

  const isHomeroomClassTeacher =
    currentUser.role === 'class_teacher' &&
    (teacherMatchesId(activeClass.classTeacherId, currentUser) ||
      currentUser.assignedClassIds.includes(activeClass.id));

  const teacherClassSubjects = useMemo(() => {
    if (!isTeacher || isHomeroomClassTeacher) return allClassSubjects;
    const mine = allClassSubjects.filter(
      (s) =>
        teacherMatchesId(activeClass.subjectTeacherMap[s.id], currentUser) ||
        currentUser.assignedSubjectIds.includes(s.id)
    );
    return mine.length > 0 ? mine : allClassSubjects;
  }, [
    allClassSubjects,
    isTeacher,
    isHomeroomClassTeacher,
    activeClass.subjectTeacherMap,
    currentUser,
  ]);

  const classSubjects =
    isTeacher && !showAllClassesForTeacher ? teacherClassSubjects : allClassSubjects;

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(() => {
    if (initialSubjectId && classSubjects.some((s) => s.id === initialSubjectId)) {
      return initialSubjectId;
    }
    return classSubjects[0]?.id ?? '';
  });

  const isOlevelClass = activeClass.level === 'olevel';
  const ncdcPreviewConfig = normalizeALevelNcdcConfig(settings.alevelPolicy);
  const initialIsNcdc =
    !isOlevelClass && isNcdc2026ActiveForExam(activeExam.examDate, settings.alevelPolicy);

  const [selectedAssessment, setSelectedAssessment] = useState<AssessmentComponent>(
    initialAssessment === 'all' ? (initialIsNcdc ? 'eot' : 'u1') : initialAssessment
  );

  const [customAssessments, setCustomAssessments] = useState<
    Array<{ name: string; maxMarks: number }>
  >([]);
  const [showAddCustomAssessment, setShowAddCustomAssessment] = useState(false);
  const [newAssessmentName, setNewAssessmentName] = useState('');
  const [newAssessmentMax, setNewAssessmentMax] = useState('100');

  useEffect(() => {
    const ncdcActive =
      activeClass.level === 'alevel' &&
      isNcdc2026ActiveForExam(activeExam.examDate, settings.alevelPolicy);
    setSelectedAssessment(
      initialAssessment === 'all' ? (ncdcActive ? 'eot' : 'u1') : initialAssessment
    );
  }, [
    initialAssessment,
    activeClass.id,
    activeClass.level,
    activeExam.examDate,
    settings.alevelPolicy,
    ncdcPreviewConfig.gradingFramework,
  ]);

  useEffect(() => {
    if (initialSubjectId && classSubjects.some((s) => s.id === initialSubjectId)) {
      setSelectedSubjectId(initialSubjectId);
      return;
    }
    if (!classSubjects.some((s) => s.id === selectedSubjectId)) {
      setSelectedSubjectId(classSubjects[0]?.id ?? '');
    }
  }, [initialSubjectId, classSubjects, selectedSubjectId]);

  const activeSubject = classSubjects.find((s) => s.id === selectedSubjectId) ?? classSubjects[0];

  const existingSheet = useMemo(
    () =>
      marksheets.find(
        (m) =>
          m.examId === activeExam.id &&
          m.classId === activeClass.id &&
          m.subjectId === activeSubject?.id
      ),
    [marksheets, activeExam.id, activeClass.id, activeSubject?.id]
  );

  const sheetCorrectionRequests = useMemo(() => {
    if (!activeSubject) return [];
    return correctionRequests
      .filter(
        (r) =>
          r.examId === activeExam.id &&
          r.classId === activeClass.id &&
          r.subjectId === activeSubject.id
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [correctionRequests, activeExam.id, activeClass.id, activeSubject]);

  const approvedCorrection = sheetCorrectionRequests.find((r) => r.status === 'approved');
  const pendingCorrection = sheetCorrectionRequests.find((r) => r.status === 'pending');
  const latestRejected =
    !approvedCorrection && !pendingCorrection
      ? sheetCorrectionRequests.find((r) => r.status === 'rejected')
      : undefined;

  const sheetKey = `${activeExam.id}:${activeClass.id}:${activeSubject?.id ?? ''}`;
  const [draftBuffer, setDraftBuffer] = useState<{
    key: string;
    entries: Record<string, MarkEntryItem>;
  } | null>(null);

  const currentEntries = useMemo(
    () =>
      draftBuffer && draftBuffer.key === sheetKey
        ? draftBuffer.entries
        : (existingSheet?.entries ?? {}),
    [draftBuffer, sheetKey, existingSheet?.entries]
  );

  const availableCustomAssessments = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of customAssessments) {
      map.set(c.name, c.maxMarks);
    }
    for (const entry of Object.values(currentEntries)) {
      if (entry?.custom) {
        for (const k of Object.keys(entry.custom)) {
          if (!map.has(k)) {
            map.set(k, activeClass.level === 'olevel' ? 100 : (activeSubject?.maxMarks ?? 100));
          }
        }
      }
    }
    return Array.from(map.entries()).map(([name, maxMarks]) => ({ name, maxMarks }));
  }, [customAssessments, currentEntries, activeClass.level, activeSubject?.maxMarks]);

  const isCustomSelected = !PRESET_SCOPES.has(selectedAssessment);
  const activeCustomMeta = availableCustomAssessments.find((c) => c.name === selectedAssessment);
  const activeCustomMax =
    activeCustomMeta?.maxMarks ??
    (activeClass.level === 'olevel' ? 100 : (activeSubject?.maxMarks ?? 100));

  const [showAuditDrawer, setShowAuditDrawer] = useState(false);
  const [excelPreview, setExcelPreview] = useState<SubjectExcelImportResult | null>(null);
  const [excelError, setExcelError] = useState<string | null>(null);
  const [submitWarning, setSubmitWarning] = useState<string | null>(null);

  const [correctionModalOpen, setCorrectionModalOpen] = useState(false);
  const [correctionScope, setCorrectionScope] = useState<AssessmentComponent>('all');
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionSubmitting, setCorrectionSubmitting] = useState(false);
  const [correctionError, setCorrectionError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const classStudents = useMemo(() => {
    if (!activeSubject) return [];
    return filterStudentsOfferingSubject(
      students,
      activeSubject.id,
      activeClass,
      combinations
    ).sort((a, b) => a.admissionNo.localeCompare(b.admissionNo));
  }, [students, activeSubject, activeClass, combinations]);

  const totalClassActiveCount = useMemo(
    () => students.filter((s) => s.classId === activeClass.id && s.status === 'active').length,
    [students, activeClass.id]
  );

  const comboMap = useMemo(() => new Map(combinations.map((c) => [c.id, c])), [combinations]);

  const isOlevel = activeClass.level === 'olevel';
  const cbc = settings.cbcConfig;
  const aPolicy = settings.alevelPolicy;
  const ncdcConfig = useMemo(() => normalizeALevelNcdcConfig(aPolicy), [aPolicy]);
  const isNcdc2026Exam = useMemo(
    () => !isOlevel && isNcdc2026ActiveForExam(activeExam.examDate, aPolicy),
    [isOlevel, activeExam.examDate, aPolicy]
  );
  const activeSubjectFramework = useMemo(
    () =>
      !isOlevel && activeSubject
        ? getSubjectFramework(
            { id: activeSubject.id, code: activeSubject.code, name: activeSubject.name },
            ncdcConfig
          )
        : undefined,
    [isOlevel, activeSubject, ncdcConfig]
  );
  const scale = getGradingScaleForLevel(activeClass.level, settings);
  const isSingleAoi = isOlevel && cbc.aoiInputMode === 'single_aoi';

  const sheetStatus = existingSheet?.status ?? 'draft';
  const examClosed = Boolean(activeExam.locked || activeExam.published);
  const isLockedByWorkflow = isTeacher && (examClosed || sheetStatus === 'published');
  const isLockedForTeacher = isLockedByWorkflow && !approvedCorrection;
  const isOpenWindowCorrection =
    !examClosed && (sheetStatus === 'submitted' || sheetStatus === 'approved');

  const isAssignedToCurrentTeacher =
    !isTeacher ||
    isHomeroomClassTeacher ||
    Boolean(
      activeSubject &&
      (teacherMatchesId(activeClass.subjectTeacherMap[activeSubject.id], currentUser) ||
        currentUser.assignedSubjectIds.includes(activeSubject.id))
    );

  const readOnly = isLockedForTeacher || !isAssignedToCurrentTeacher;

  const virtualSheet: MarksheetRecord = useMemo(
    () => ({
      id: existingSheet?.id ?? `ms-${sheetKey}`,
      examId: activeExam.id,
      classId: activeClass.id,
      subjectId: activeSubject?.id ?? '',
      teacherId: existingSheet?.teacherId ?? currentUser.id,
      status: sheetStatus,
      entries: currentEntries,
      version: existingSheet?.version,
      lastModified: existingSheet?.lastModified ?? new Date().toISOString(),
      auditHistory: existingSheet?.auditHistory ?? [],
    }),
    [
      existingSheet,
      sheetKey,
      activeExam.id,
      activeClass.id,
      activeSubject?.id,
      currentUser.id,
      sheetStatus,
      currentEntries,
    ]
  );

  const fullValidation = useMemo(
    () =>
      validateMarksheetRecord(
        virtualSheet,
        classStudents,
        activeClass.level,
        activeSubject?.maxMarks ?? 100,
        settings
      ),
    [virtualSheet, classStudents, activeClass.level, activeSubject?.maxMarks, settings]
  );

  const missingBreakdown = useMemo(
    () =>
      getMarksheetMissingBreakdown(
        virtualSheet,
        classStudents,
        activeClass.level,
        activeSubject?.maxMarks ?? 100,
        settings,
        selectedAssessment,
        activeCustomMax
      ),
    [
      virtualSheet,
      classStudents,
      activeClass.level,
      activeSubject?.maxMarks,
      settings,
      selectedAssessment,
      activeCustomMax,
    ]
  );

  const scopedIssuesByStudent = useMemo(() => {
    const map = new Map<string, string[]>();
    if (selectedAssessment === 'all') {
      fullValidation.issues.forEach((iss) => {
        const arr = map.get(iss.studentId) ?? [];
        arr.push(`${iss.field}: ${iss.message}`);
        map.set(iss.studentId, arr);
      });
      return map;
    }

    const activeLabel = getAssessmentLabel(selectedAssessment, isSingleAoi);
    const maxCap = isCustomSelected
      ? activeCustomMax
      : isOlevel
        ? selectedAssessment === 'eot'
          ? cbc.eotMaxMark
          : cbc.aoiMaxMark
        : (activeSubject?.maxMarks ?? 100);

    for (const stu of classStudents) {
      const entry = currentEntries[stu.id];
      if (entry?.exempted || entry?.missed) continue;

      if (
        !isOlevel &&
        isNcdc2026Exam &&
        selectedAssessment === 'eot' &&
        hasAnyNcdcBasisScores(entry)
      ) {
        let badBasis = false;
        for (const itemsMap of Object.values(entry?.ncdcBasisScores ?? {})) {
          for (const arr of Object.values(itemsMap)) {
            if (!Array.isArray(arr)) continue;
            for (const val of arr) {
              if (
                val !== null &&
                val !== undefined &&
                (!Number.isFinite(val) ||
                  val < ncdcConfig.basisMinScore ||
                  val > ncdcConfig.basisMaxScore)
              ) {
                badBasis = true;
              }
            }
          }
        }
        if (badBasis) {
          map.set(stu.id, [
            `Basis score must be ${ncdcConfig.basisMinScore}–${ncdcConfig.basisMaxScore}`,
          ]);
        }
        continue;
      }

      const raw = isCustomSelected
        ? (entry?.custom?.[selectedAssessment] ?? '').trim()
        : selectedAssessment === 'u1'
          ? (entry?.u1 ?? '').trim()
          : selectedAssessment === 'u2'
            ? (entry?.u2 ?? '').trim()
            : selectedAssessment === 'u3'
              ? (entry?.u3 ?? '').trim()
              : isOlevel
                ? (entry?.eot ?? '').trim()
                : (entry?.mark ?? entry?.eot ?? '').trim();
      if (!raw) {
        map.set(stu.id, [`${activeLabel}: Missing mark`]);
      } else {
        const n = Number(raw);
        if (!Number.isFinite(n) || n < 0 || n > maxCap) {
          map.set(stu.id, [`${activeLabel}: Enter 0–${maxCap}`]);
        }
      }
    }
    return map;
  }, [
    selectedAssessment,
    fullValidation.issues,
    isSingleAoi,
    isCustomSelected,
    activeCustomMax,
    isOlevel,
    isNcdc2026Exam,
    ncdcConfig.basisMinScore,
    ncdcConfig.basisMaxScore,
    cbc.eotMaxMark,
    cbc.aoiMaxMark,
    activeSubject?.maxMarks,
    classStudents,
    currentEntries,
  ]);

  const updateEntry = (studentId: string, patch: Partial<MarkEntryItem>) => {
    if (readOnly) return;
    setSubmitWarning(null);
    const prev = currentEntries[studentId] ?? {};
    const nextEntries: Record<string, MarkEntryItem> = {
      ...currentEntries,
      [studentId]: { ...prev, ...patch },
    };
    setDraftBuffer({ key: sheetKey, entries: nextEntries });
  };

  const updateCustomMark = (studentId: string, assessmentName: string, val: string) => {
    if (readOnly) return;
    setSubmitWarning(null);
    const prev = currentEntries[studentId] ?? {};
    const nextEntries: Record<string, MarkEntryItem> = {
      ...currentEntries,
      [studentId]: {
        ...prev,
        custom: { ...(prev.custom ?? {}), [assessmentName]: val },
      },
    };
    setDraftBuffer({ key: sheetKey, entries: nextEntries });
  };

  const updateNcdcBasisScore = (
    studentId: string,
    constructId: string,
    itemId: string,
    basisIndex: number,
    basesCount: number,
    score: number | null
  ) => {
    if (readOnly) return;
    setSubmitWarning(null);
    const prev = currentEntries[studentId] ?? {};
    const prevConstructs = prev.ncdcBasisScores ?? {};
    const prevItems = prevConstructs[constructId] ?? {};
    const prevArr = Array.isArray(prevItems[itemId]) ? [...prevItems[itemId]] : [];
    while (prevArr.length < basesCount) prevArr.push(null);
    prevArr[basisIndex] = score;

    const nextEntries: Record<string, MarkEntryItem> = {
      ...currentEntries,
      [studentId]: {
        ...prev,
        ncdcBasisScores: {
          ...prevConstructs,
          [constructId]: {
            ...prevItems,
            [itemId]: prevArr,
          },
        },
      },
    };
    setDraftBuffer({ key: sheetKey, entries: nextEntries });
  };

  const handleScoreKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    colKey: string,
    rowIdx: number
  ) => {
    if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const delta = e.key === 'ArrowUp' ? -1 : 1;
    const safeCol =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(colKey)
        : colKey.replace(/"/g, '\\"');
    const nextEl = document.querySelector<HTMLInputElement>(
      `input[data-score-col="${safeCol}"][data-score-row="${rowIdx + delta}"]`
    );
    if (nextEl) {
      nextEl.focus();
      nextEl.select();
    }
  };

  const handleAddCustomAssessment = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newAssessmentName.trim();
    if (!clean) return;
    const maxNum = Math.max(1, Math.min(1000, Number(newAssessmentMax) || 100));
    setCustomAssessments((prev) =>
      prev.some((c) => c.name.toLowerCase() === clean.toLowerCase())
        ? prev.map((c) =>
            c.name.toLowerCase() === clean.toLowerCase() ? { ...c, maxMarks: maxNum } : c
          )
        : [...prev, { name: clean, maxMarks: maxNum }]
    );
    setSelectedAssessment(clean);
    setNewAssessmentName('');
    setShowAddCustomAssessment(false);
  };

  const handleSaveDraft = () => {
    if (!activeSubject || readOnly) return;
    onSaveMarksheetEntries(
      activeExam.id,
      activeClass.id,
      activeSubject.id,
      currentEntries,
      'Saved marksheet draft'
    );
    setDraftBuffer(null);
  };

  const handleSubmitResults = () => {
    if (!activeSubject || readOnly) return;
    if (classStudents.length === 0) {
      setSubmitWarning('No active students in this class offer this subject.');
      return;
    }
    if (missingBreakdown.invalidCount > 0) {
      setSubmitWarning(
        `Cannot submit: ${missingBreakdown.invalidCount} score(s) in ${getAssessmentLabel(
          selectedAssessment,
          isSingleAoi
        )} are invalid or out of range.`
      );
      return;
    }
    const missingSummary =
      missingBreakdown.missingStudentsCount > 0 || missingBreakdown.summaryText
        ? missingBreakdown.summaryText ||
          `${getAssessmentLabel(selectedAssessment, isSingleAoi)}: ${missingBreakdown.missingStudentsCount} missing`
        : undefined;

    onSubmitMarksheet(
      activeExam.id,
      activeClass.id,
      activeSubject.id,
      currentEntries,
      missingSummary
    );
    setDraftBuffer(null);
    setSubmitWarning(null);
  };

  const handleOpenCorrectionModal = () => {
    setCorrectionScope(selectedAssessment);
    setCorrectionReason('');
    setCorrectionError(null);
    setCorrectionModalOpen(true);
  };

  const handleSubmitCorrectionRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSubject || !onRequestCorrection) return;
    const cleanReason = correctionReason.trim();
    if (cleanReason.length < 5) {
      setCorrectionError('Please provide a clear reason (at least 5 characters) for DOS approval.');
      return;
    }
    setCorrectionSubmitting(true);
    setCorrectionError(null);
    try {
      await onRequestCorrection(
        activeExam.id,
        activeClass.id,
        activeSubject.id,
        correctionScope,
        cleanReason
      );
      setCorrectionModalOpen(false);
    } catch (err: unknown) {
      setCorrectionError(err instanceof Error ? err.message : 'Unable to send correction request.');
    } finally {
      setCorrectionSubmitting(false);
    }
  };

  const handleExcelUpload = async (file: File) => {
    if (!activeSubject) return;
    setExcelError(null);
    try {
      const wb = await parseExcelFile(file);
      const sheet = wb.sheets[0];
      if (!sheet || sheet.rows.length < 2) {
        setExcelError('The uploaded Excel file is empty or has no data rows.');
        return;
      }
      const matched = matchSubjectExcelRows(
        sheet.rows,
        classStudents,
        activeClass.level,
        activeSubject.maxMarks,
        settings
      );
      setExcelPreview(matched);
    } catch {
      setExcelError('Unable to parse Excel file. Please upload a valid .xlsx, .xls, or .csv file.');
    }
  };

  const applyExcelPreview = () => {
    if (!excelPreview || readOnly) return;
    const merged: Record<string, MarkEntryItem> = { ...currentEntries };
    excelPreview.rows.forEach((row) => {
      if (row.status === 'matched' && row.matchedStudentId) {
        merged[row.matchedStudentId] = {
          ...merged[row.matchedStudentId],
          ...row.entry,
          exempted: false,
          missed: false,
        };
      }
    });
    setDraftBuffer({ key: sheetKey, entries: merged });
    setExcelPreview(null);
  };

  const hasUnsavedChanges = Boolean(draftBuffer && draftBuffer.key === sheetKey);

  return {
    isTeacher,
    showAllClassesForTeacher,
    setShowAllClassesForTeacher,
    showClosedExams,
    setShowClosedExams,
    examPool,
    inProgressExams,
    displayedExams,
    selectableClasses,
    classSubjects,
    selectedSubjectId,
    setSelectedSubjectId,
    activeSubject,
    selectedAssessment,
    setSelectedAssessment,
    showAddCustomAssessment,
    setShowAddCustomAssessment,
    newAssessmentName,
    setNewAssessmentName,
    newAssessmentMax,
    setNewAssessmentMax,
    availableCustomAssessments,
    isCustomSelected,
    activeCustomMax,
    existingSheet,
    approvedCorrection,
    pendingCorrection,
    latestRejected,
    currentEntries,
    showAuditDrawer,
    setShowAuditDrawer,
    excelPreview,
    setExcelPreview,
    excelError,
    submitWarning,
    correctionModalOpen,
    setCorrectionModalOpen,
    correctionScope,
    setCorrectionScope,
    correctionReason,
    setCorrectionReason,
    correctionSubmitting,
    correctionError,
    setCorrectionError,
    fileInputRef,
    classStudents,
    totalClassActiveCount,
    comboMap,
    isOlevel,
    isNcdc2026Exam,
    ncdcConfig,
    activeSubjectFramework,
    cbc,
    aPolicy,
    scale,
    isSingleAoi,
    sheetStatus,
    examClosed,
    isLockedForTeacher,
    isOpenWindowCorrection,
    isAssignedToCurrentTeacher,
    readOnly,
    missingBreakdown,
    scopedIssuesByStudent,
    hasUnsavedChanges,
    updateEntry,
    updateCustomMark,
    updateNcdcBasisScore,
    handleScoreKeyDown,
    handleAddCustomAssessment,
    handleSaveDraft,
    handleSubmitResults,
    handleOpenCorrectionModal,
    handleSubmitCorrectionRequest,
    handleExcelUpload,
    applyExcelPreview,
  };
}
