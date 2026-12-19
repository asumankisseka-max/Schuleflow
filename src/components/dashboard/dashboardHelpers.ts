import type {
  AssessmentComponent,
  ExaminationPeriod,
  SchoolDatabase,
  StreamClass,
  StudentProfile,
  SubjectDefinition,
  UserAccount,
} from '../../types';
import {
  filterStudentsOfferingSubject,
  getMarksheetMissingBreakdown,
  type MarksheetMissingBreakdown,
} from '../../utils/calculations';

export interface ExpectedMarksheetItem {
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  status: 'missing_sheet' | 'draft' | 'submitted' | 'returned' | 'approved' | 'published';
  completedCount: number;
  totalStudents: number;
  incompleteCount: number;
  missingBreakdown: MarksheetMissingBreakdown;
  hasMissingMarks: boolean;
  dosComment?: string;
}

export interface ClassProgressItem {
  cls: StreamClass;
  total: number;
  approved: number;
  submitted: number;
  draftOrReturned: number;
  pctDone: number;
}

export interface DashboardMarksheetStats {
  expectedList: ExpectedMarksheetItem[];
  totalExpected: number;
  submittedOrBeyond: number;
  pendingApprovals: number;
  approvedCount: number;
  returnedCount: number;
  incompleteResults: number;
  classProgress: ClassProgressItem[];
}

export interface DeadlineInfo {
  label: string;
  overdue: boolean;
  urgent: boolean;
}

export function teacherMatchesId(mappedId: string | undefined, user: UserAccount): boolean {
  if (!mappedId) return false;
  const clean = mappedId.trim();
  if (!clean) return false;
  if (clean === user.id) return true;
  if (user.staffId && clean === user.staffId) return true;
  const userSuffix = user.id.includes(':') ? user.id.split(':').slice(1).join(':') : user.id;
  const cleanSuffix = clean.includes(':') ? clean.split(':').slice(1).join(':') : clean;
  return cleanSuffix === userSuffix;
}

export function getScopeLabel(scope: AssessmentComponent): string {
  if (scope === 'all') return 'Full Marksheet';
  if (scope === 'u1') return 'U1 (Activity 1)';
  if (scope === 'u2') return 'U2 (Activity 2)';
  if (scope === 'u3') return 'U3 (Activity 3)';
  if (scope === 'eot') return 'End of Term (EoT)';
  return scope;
}

export function computeDeadlineInfo(activeExam: ExaminationPeriod | null): DeadlineInfo {
  if (!activeExam) return { label: 'No active exam', overdue: false, urgent: false };
  const raw = activeExam.submissionDeadline?.trim();
  if (!raw) return { label: 'No deadline set', overdue: false, urgent: false };
  const dueMs = new Date(`${raw}T23:59:59`).getTime();
  if (Number.isNaN(dueMs)) return { label: raw, overdue: false, urgent: false };
  const diffDays = Math.ceil((dueMs - Date.now()) / 86400000);
  if (diffDays < 0) {
    return {
      label: `Overdue by ${Math.abs(diffDays)}d`,
      overdue: true,
      urgent: true,
    };
  }
  if (diffDays === 0) {
    return { label: 'Due today', overdue: false, urgent: true };
  }
  if (diffDays <= 3) {
    return { label: `${diffDays}d remaining`, overdue: false, urgent: true };
  }
  return { label: `${diffDays}d remaining`, overdue: false, urgent: false };
}

export function computeMarksheetStats(params: {
  activeExam: ExaminationPeriod | null;
  participatingClasses: StreamClass[];
  activeStudents: StudentProfile[];
  subjectMap: Map<string, SubjectDefinition>;
  userMap: Map<string, UserAccount>;
  db: SchoolDatabase;
}): DashboardMarksheetStats {
  const { activeExam, participatingClasses, activeStudents, subjectMap, userMap, db } = params;
  const expectedList: ExpectedMarksheetItem[] = [];

  if (!activeExam) {
    return {
      expectedList,
      totalExpected: 0,
      submittedOrBeyond: 0,
      pendingApprovals: 0,
      approvedCount: 0,
      returnedCount: 0,
      incompleteResults: 0,
      classProgress: [],
    };
  }

  for (const cls of participatingClasses) {
    for (const subId of cls.subjectIds) {
      const sub = subjectMap.get(subId);
      if (!sub || sub.archived) continue;
      const offeringStudents = filterStudentsOfferingSubject(
        activeStudents,
        subId,
        cls,
        db.combinations
      );
      const ms = db.marksheets.find(
        (m) => m.examId === activeExam.id && m.classId === cls.id && m.subjectId === subId
      );
      const breakdown = getMarksheetMissingBreakdown(
        ms,
        offeringStudents,
        cls.level,
        sub.maxMarks,
        db.settings
      );
      const teacherId = ms?.teacherId ?? cls.subjectTeacherMap[subId] ?? '';
      const teacherName = userMap.get(teacherId)?.name ?? 'Unassigned';

      expectedList.push({
        classId: cls.id,
        className: cls.name,
        subjectId: subId,
        subjectName: sub.name,
        teacherId,
        teacherName,
        status: ms ? ms.status : 'missing_sheet',
        completedCount: breakdown.completedStudents,
        totalStudents: breakdown.totalStudents,
        incompleteCount: breakdown.missingStudentsCount + breakdown.invalidCount,
        missingBreakdown: breakdown,
        hasMissingMarks:
          breakdown.totalStudents > 0 &&
          (breakdown.missingStudentsCount > 0 || Boolean(breakdown.summaryText)),
        dosComment: ms?.dosComment,
      });
    }
  }

  const totalExpected = expectedList.length;
  const submittedOrBeyond = expectedList.filter(
    (x) => x.status === 'submitted' || x.status === 'approved' || x.status === 'published'
  ).length;
  const pendingApprovals = expectedList.filter((x) => x.status === 'submitted').length;
  const approvedCount = expectedList.filter(
    (x) => x.status === 'approved' || x.status === 'published'
  ).length;
  const returnedCount = expectedList.filter((x) => x.status === 'returned').length;
  const incompleteResults = expectedList.reduce(
    (acc, x) => acc + x.missingBreakdown.missingStudentsCount,
    0
  );

  const classProgress = participatingClasses.map((cls) => {
    const items = expectedList.filter((x) => x.classId === cls.id);
    const approved = items.filter(
      (x) => x.status === 'approved' || x.status === 'published'
    ).length;
    const submitted = items.filter((x) => x.status === 'submitted').length;
    const draftOrReturned = items.length - approved - submitted;
    const pctDone =
      items.length > 0 ? Math.round(((approved + submitted) / items.length) * 100) : 0;
    return {
      cls,
      total: items.length,
      approved,
      submitted,
      draftOrReturned,
      pctDone,
    };
  });

  return {
    expectedList,
    totalExpected,
    submittedOrBeyond,
    pendingApprovals,
    approvedCount,
    returnedCount,
    incompleteResults,
    classProgress,
  };
}
