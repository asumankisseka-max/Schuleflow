import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ALEVEL_GRADING_SCALE,
  DEFAULT_ALEVEL_POLICY,
  DEFAULT_CBC_CONFIG,
  DEFAULT_OLEVEL_GRADING_SCALE,
  DEFAULT_SCHOOL_SETTINGS,
} from '../src/data/sampleData.ts';
import type { ExamClass, MarkEntryItem, SchoolSettings } from '../src/types.ts';
import {
  applyRounding,
  calculateClassPerformance,
  computeCbcIdentifier,
  filterStudentsOfferingSubject,
  getMarksheetMissingBreakdown,
  getReportCardVisibleAssessments,
  resolveGrade,
  validateMarksheetRecord,
} from '../src/utils/calculations.ts';

function makeSettings(overrides?: Partial<SchoolSettings>): SchoolSettings {
  return {
    ...DEFAULT_SCHOOL_SETTINGS,
    cbcConfig: { ...DEFAULT_CBC_CONFIG },
    alevelPolicy: { ...DEFAULT_ALEVEL_POLICY },
    olevelGradingScale: [...DEFAULT_OLEVEL_GRADING_SCALE],
    alevelGradingScale: [...DEFAULT_ALEVEL_GRADING_SCALE],
    ...overrides,
  };
}

describe('Uganda O-Level CBC & A-Level UACE Calculation Engine', () => {
  it('computes CBC identifiers and rounding modes accurately', () => {
    assert.equal(computeCbcIdentifier(null), null);
    assert.equal(computeCbcIdentifier(0.85), 3);
    assert.equal(computeCbcIdentifier(0.8), 3);
    assert.equal(computeCbcIdentifier(0.65), 2);
    assert.equal(computeCbcIdentifier(0.5), 2);
    assert.equal(computeCbcIdentifier(0.49), 1);

    assert.equal(applyRounding(74.46, 'whole'), 74);
    assert.equal(applyRounding(74.46, 'one_decimal'), 74.5);
    assert.equal(applyRounding(74.467, 'two_decimals'), 74.47);
  });

  it('weights O-Level formative AoI (20%) and EoT (80%) in u1_u3 mode', () => {
    const settings = makeSettings();
    const examClass: ExamClass = {
      id: 'ex:s1',
      examId: 'ex-1',
      classId: 'cls-s1',
      className: 'S.1',
      level: 'olevel',
      examTitle: 'End of Term III',
      classTeacher: 'Ms. Kiconco',
      examDate: '2026-11-10',
      subjects: [
        {
          id: 'sub-math',
          code: 'MTC',
          name: 'Mathematics',
          category: 'compulsory',
          maxMarks: 100,
          passMark: 50,
        },
        {
          id: 'sub-eng',
          code: 'ENG',
          name: 'English Language',
          category: 'compulsory',
          maxMarks: 100,
          passMark: 50,
        },
      ],
      students: [
        {
          id: 'stu-1',
          admissionNo: 'KHS-STD-001',
          name: 'Nakato Grace',
          gender: 'F',
          marks: {},
          cbcMarks: {
            // AoI avg = (3 + 2.4 + 2.7)/3 = 2.7; ratio = 0.9; AoI/20 = 18.0; EoT = 75 -> 60.0; total = 78.0 (B)
            'sub-math': { u1: '3', u2: '2.4', u3: '2.7', eot: '75' },
            // EX exempted
            'sub-eng': { u1: '', u2: '', u3: '', eot: '' },
          },
        },
        {
          id: 'stu-2',
          admissionNo: 'KHS-STD-002',
          name: 'Okello Moses',
          gender: 'M',
          marks: {},
          cbcMarks: {
            // AoI avg = 1.5; ratio = 0.5; AoI/20 = 10.0; EoT = 90 -> 72.0; total = 82.0 (A)
            'sub-math': { u1: '1.5', u2: '1.5', u3: '1.5', eot: '90' },
            'sub-eng': { u1: '2', u2: '2', u3: '2', eot: '60' },
          },
        },
      ],
      lastModified: new Date().toISOString(),
    };

    const entryMap: Record<string, Record<string, MarkEntryItem>> = {
      'stu-1': {
        'sub-eng': { exempted: true, competencyObservation: 'Medical exemption approved' },
      },
      'stu-2': {},
    };

    const summary = calculateClassPerformance(examClass, settings, entryMap);
    const grace = summary.studentResults.find((s) => s.studentId === 'stu-1');
    const moses = summary.studentResults.find((s) => s.studentId === 'stu-2');

    assert.ok(grace);
    assert.ok(moses);

    const graceMath = grace.subjectResults['sub-math'];
    assert.equal(graceMath.aoiScore20, 18);
    assert.equal(graceMath.eotScore80, 60);
    assert.equal(graceMath.numericValue, 78);
    assert.equal(graceMath.identifier, 3);
    assert.equal(graceMath.grade, 'B');

    const graceEng = grace.subjectResults['sub-eng'];
    assert.equal(graceEng.grade, 'EX');
    assert.equal(graceEng.exempted, true);
    assert.equal(grace.failedSubjects.length, 0);

    // Grace has 78% overall (1 assessed subject), Moses has (82 + 61.3)/2 = 71.7%
    assert.equal(grace.rank, 1);
    assert.equal(moses.rank, 2);
  });

  it('supports single_aoi mode where u1 alone defines formative AoI', () => {
    const settings = makeSettings({
      cbcConfig: { ...DEFAULT_CBC_CONFIG, aoiInputMode: 'single_aoi' },
    });
    const examClass: ExamClass = {
      id: 'ex:s2',
      examId: 'ex-1',
      classId: 'cls-s2',
      className: 'S.2',
      level: 'olevel',
      examTitle: 'BOT',
      classTeacher: 'Mr. Ssempijja',
      examDate: '2026-10-01',
      subjects: [
        {
          id: 'sub-bio',
          code: 'BIO',
          name: 'Biology',
          category: 'compulsory',
          maxMarks: 100,
          passMark: 50,
        },
      ],
      students: [
        {
          id: 'stu-a',
          admissionNo: 'KHS-STD-010',
          name: 'Namuli Ruth',
          gender: 'F',
          marks: {},
          cbcMarks: {
            // u2/u3 should be ignored in single_aoi mode; u1 = 3 -> 20.0, eot = 50 -> 40.0 => 60.0 (C)
            'sub-bio': { u1: '3', u2: '0', u3: '0', eot: '50' },
          },
        },
      ],
      lastModified: new Date().toISOString(),
    };

    const summary = calculateClassPerformance(examClass, settings);
    const res = summary.studentResults[0].subjectResults['sub-bio'];
    assert.equal(res.aoiScore20, 20);
    assert.equal(res.eotScore80, 40);
    assert.equal(res.numericValue, 60);
    assert.equal(res.grade, 'C');
  });

  it('computes A-Level UACE principal (max 6 pts) + subsidiary (max 1 pt) totals', () => {
    const settings = makeSettings();
    const examClass: ExamClass = {
      id: 'ex:s6',
      examId: 'ex-1',
      classId: 'cls-s6',
      className: 'S.6',
      level: 'alevel',
      examTitle: 'Mock UACE',
      classTeacher: 'Mr. Kato',
      examDate: '2026-11-12',
      subjects: [
        {
          id: 'p-phy',
          code: 'PHY',
          name: 'Physics',
          category: 'principal',
          maxMarks: 100,
          passMark: 45,
        },
        {
          id: 'p-chm',
          code: 'CHM',
          name: 'Chemistry',
          category: 'principal',
          maxMarks: 100,
          passMark: 45,
        },
        {
          id: 'p-mat',
          code: 'MTC',
          name: 'Mathematics',
          category: 'principal',
          maxMarks: 100,
          passMark: 45,
        },
        {
          id: 's-gp',
          code: 'GP',
          name: 'General Paper',
          category: 'subsidiary',
          maxMarks: 100,
          passMark: 50,
        },
      ],
      students: [
        {
          id: 'stu-al1',
          admissionNo: 'KHS-STD-200',
          name: 'Wasswa Brian',
          gender: 'M',
          // A(6) + B(5) + C(4) + GP Pass(1) = 16 pts
          marks: { 'p-phy': '84', 'p-chm': '73', 'p-mat': '64', 's-gp': '68' },
        },
        {
          id: 'stu-al2',
          admissionNo: 'KHS-STD-201',
          name: 'Babirye Joan',
          gender: 'F',
          // E(2) + F(0) + O(1) + GP Fail(0) = 3 pts -> Needs Support
          marks: { 'p-phy': '46', 'p-chm': '28', 'p-mat': '38', 's-gp': '42' },
        },
      ],
      lastModified: new Date().toISOString(),
    };

    const summary = calculateClassPerformance(examClass, settings);
    const brian = summary.studentResults.find((s) => s.studentId === 'stu-al1');
    const joan = summary.studentResults.find((s) => s.studentId === 'stu-al2');

    assert.ok(brian);
    assert.ok(joan);
    assert.equal(brian.totalPoints, 16);
    assert.equal(brian.principalPassesCount, 3);
    assert.equal(brian.subsidiaryPassesCount, 1);
    assert.equal(brian.status, 'Passed');
    assert.equal(brian.rank, 1);

    assert.equal(joan.totalPoints, 3);
    assert.equal(joan.principalPassesCount, 1);
    assert.equal(joan.status, 'Needs Support');
    assert.equal(joan.rank, 2);

    assert.equal(resolveGrade(80, DEFAULT_ALEVEL_GRADING_SCALE).grade, 'A');
  });

  it('flags missing and out-of-range scores during marksheet validation', () => {
    const settings = makeSettings();
    const students = [
      {
        id: 'stu-1',
        admissionNo: 'A1',
        fullName: 'Alice',
        gender: 'F' as const,
        classId: 'c1',
        academicYear: '2026',
        status: 'active' as const,
      },
      {
        id: 'stu-2',
        admissionNo: 'A2',
        fullName: 'Bob',
        gender: 'M' as const,
        classId: 'c1',
        academicYear: '2026',
        status: 'active' as const,
      },
    ];

    const summary = validateMarksheetRecord(
      {
        id: 'ms-1',
        examId: 'ex-1',
        classId: 'c1',
        subjectId: 's1',
        teacherId: 't1',
        status: 'draft',
        entries: {
          'stu-1': { u1: '4.5', eot: '80' }, // u1 > 3 out_of_range
          'stu-2': { u1: '2', eot: '' }, // missing eot
        },
        lastModified: new Date().toISOString(),
        auditHistory: [],
      },
      students,
      'olevel',
      100,
      settings
    );

    assert.equal(summary.isReadyForSubmission, false);
    assert.equal(summary.invalidCount, 1);
    assert.equal(summary.missingCount, 1);
  });

  it('filters students strictly by subject offerings & A-Level combinations and computes missing marks breakdown', () => {
    const settings = makeSettings();
    const olevelClass = {
      id: 'cls-s2',
      name: 'S.2 East',
      gradeLevel: 'S.2',
      level: 'olevel' as const,
      classTeacherId: 't1',
      subjectIds: ['sub-math', 'sub-geo'],
      subjectTeacherMap: {},
    };
    const alevelClass = {
      id: 'cls-s5',
      name: 'S.5 Science',
      gradeLevel: 'S.5',
      level: 'alevel' as const,
      classTeacherId: 't1',
      subjectIds: ['sub-a-math', 'sub-a-bio'],
      subjectTeacherMap: {},
    };
    const combinations = [
      {
        id: 'comb-pcm',
        code: 'PCM/ICT',
        name: 'Physics Chemistry Mathematics',
        principalSubjectIds: ['sub-a-math'],
        subsidiarySubjectIds: [],
      },
      {
        id: 'comb-bcm',
        code: 'BCM/ICT',
        name: 'Biology Chemistry Mathematics',
        principalSubjectIds: ['sub-a-bio'],
        subsidiarySubjectIds: [],
      },
    ];
    const students = [
      {
        id: 'stu-1',
        admissionNo: 'S1',
        fullName: 'Grace Namukasa',
        gender: 'F' as const,
        classId: 'cls-s2',
        academicYear: '2026',
        status: 'active' as const,
        offeredSubjectIds: ['sub-math'], // drops sub-geo
      },
      {
        id: 'stu-2',
        admissionNo: 'S2',
        fullName: 'Peter Okello',
        gender: 'M' as const,
        classId: 'cls-s2',
        academicYear: '2026',
        status: 'active' as const,
      },
      {
        id: 'stu-3',
        admissionNo: 'S3',
        fullName: 'A-Level Math Student',
        gender: 'M' as const,
        classId: 'cls-s5',
        academicYear: '2026',
        status: 'active' as const,
        combinationId: 'comb-pcm',
      },
      {
        id: 'stu-4',
        admissionNo: 'S4',
        fullName: 'A-Level Bio Student',
        gender: 'F' as const,
        classId: 'cls-s5',
        academicYear: '2026',
        status: 'active' as const,
        combinationId: 'comb-bcm',
      },
    ];

    const geoStudents = filterStudentsOfferingSubject(
      students,
      'sub-geo',
      olevelClass,
      combinations
    );
    assert.deepEqual(
      geoStudents.map((s) => s.id),
      ['stu-2']
    );

    const aMathStudents = filterStudentsOfferingSubject(
      students,
      'sub-a-math',
      alevelClass,
      combinations
    );
    assert.deepEqual(
      aMathStudents.map((s) => s.id),
      ['stu-3']
    );

    // Partial U1-only marksheet triggers missing breakdown for U2, U3, EoT
    const mathStudents = filterStudentsOfferingSubject(
      students,
      'sub-math',
      olevelClass,
      combinations
    );
    const partialBreakdown = getMarksheetMissingBreakdown(
      {
        id: 'ms-partial',
        examId: 'ex-1',
        classId: 'cls-s2',
        subjectId: 'sub-math',
        teacherId: 't1',
        status: 'submitted',
        entries: {
          'stu-1': { u1: '2.5' },
          'stu-2': { u1: '3', u2: '2.5', u3: '2.8', eot: '78' },
        },
        lastModified: new Date().toISOString(),
        auditHistory: [],
      },
      mathStudents,
      'olevel',
      100,
      settings
    );

    assert.equal(partialBreakdown.totalStudents, 2);
    assert.equal(partialBreakdown.completedStudents, 1);
    assert.equal(partialBreakdown.missingStudentsCount, 1);
    assert.deepEqual(partialBreakdown.missingStudentNames, ['Grace Namukasa']);
    assert.equal(partialBreakdown.missingByAssessment.u1, 0);
    assert.equal(partialBreakdown.missingByAssessment.u2, 1);
    assert.equal(partialBreakdown.missingByAssessment.u3, 1);
    assert.equal(partialBreakdown.missingByAssessment.eot, 1);
    assert.ok(partialBreakdown.summaryText.includes('U2: 1 missing'));
  });

  it('validates A-Level U1/U2/U3 scores within maxMarks while permitting partial U1-only sheets', () => {
    const settings = makeSettings();
    const students = [
      {
        id: 'stu-al1',
        admissionNo: 'AL-1',
        fullName: 'Kato Brian',
        gender: 'M' as const,
        classId: 'cls-s5',
        academicYear: '2026',
        status: 'active' as const,
      },
      {
        id: 'stu-al2',
        admissionNo: 'AL-2',
        fullName: 'Namono Sarah',
        gender: 'F' as const,
        classId: 'cls-s5',
        academicYear: '2026',
        status: 'active' as const,
      },
    ];

    const summary = validateMarksheetRecord(
      {
        id: 'ms-alevel',
        examId: 'ex-1',
        classId: 'cls-s5',
        subjectId: 'sub-phy',
        teacherId: 't1',
        status: 'draft',
        entries: {
          'stu-al1': { u1: '78' }, // Valid U1-only entry; missing EoT flagged without invalidCount
          'stu-al2': { u1: '112', eot: '84' }, // Out-of-range U1 > 100
        },
        lastModified: new Date().toISOString(),
        auditHistory: [],
      },
      students,
      'alevel',
      100,
      settings
    );

    assert.equal(summary.invalidCount, 1);
    assert.equal(summary.missingCount, 1);
    assert.equal(
      summary.issues.some(
        (i) => i.studentId === 'stu-al2' && i.field === 'U1' && i.type === 'out_of_range'
      ),
      true
    );
    assert.equal(
      summary.issues.some(
        (i) => i.studentId === 'stu-al1' && i.field === 'EoT Mark' && i.type === 'missing'
      ),
      true
    );
  });

  it('shows only assessments actually made on O-Level and A-Level report cards', () => {
    const settings = makeSettings();
    const olevelExamClass: ExamClass = {
      id: 'ex:s1-vis',
      examId: 'ex-vis',
      classId: 'cls-s1-vis',
      className: 'S.1',
      level: 'olevel',
      examTitle: 'Term Test',
      classTeacher: 'Teacher X',
      examDate: '2026-11-12',
      lastModified: '2026-11-12T00:00:00.000Z',
      subjects: [
        {
          id: 'sub-math',
          code: 'MTC',
          name: 'Mathematics',
          category: 'compulsory',
          maxMarks: 100,
          passMark: 50,
        },
        {
          id: 'sub-eng',
          code: 'ENG',
          name: 'English',
          category: 'compulsory',
          maxMarks: 100,
          passMark: 50,
        },
      ],
      students: [
        {
          id: 'stu-u1-eot',
          admissionNo: 'U1',
          name: 'U1 And EoT Only',
          gender: 'F',
          marks: {},
          cbcMarks: {
            'sub-math': { u1: '2.6', u2: '', u3: '', eot: '76' },
            'sub-eng': { u1: '2.4', u2: '', u3: '', eot: '70' },
          },
        },
        {
          id: 'stu-eot-only',
          admissionNo: 'U2',
          name: 'EoT Only Student',
          gender: 'M',
          marks: {},
          cbcMarks: {
            'sub-math': { u1: '', u2: '', u3: '', eot: '82' },
            'sub-eng': { u1: '', u2: '', u3: '', eot: '68' },
          },
        },
        {
          id: 'stu-u1-u2',
          admissionNo: 'U3',
          name: 'U1 And U2 Only',
          gender: 'F',
          marks: {},
          cbcMarks: {
            'sub-math': { u1: '2.5', u2: '2.8', u3: '', eot: '' },
            'sub-eng': { u1: '2.0', u2: '2.2', u3: '', eot: '' },
          },
        },
      ],
    };

    const oSummary = calculateClassPerformance(olevelExamClass, settings);
    const visU1Eot = getReportCardVisibleAssessments(
      olevelExamClass.subjects,
      oSummary.studentResults.find((r) => r.studentId === 'stu-u1-eot')!,
      'olevel',
      settings.cbcConfig
    );
    assert.deepEqual(visU1Eot, {
      showU1: true,
      showU2: false,
      showU3: false,
      showAoiSummary: true,
      showEot: true,
    });

    const visEotOnly = getReportCardVisibleAssessments(
      olevelExamClass.subjects,
      oSummary.studentResults.find((r) => r.studentId === 'stu-eot-only')!,
      'olevel',
      settings.cbcConfig
    );
    assert.deepEqual(visEotOnly, {
      showU1: false,
      showU2: false,
      showU3: false,
      showAoiSummary: false,
      showEot: true,
    });

    const visU1U2 = getReportCardVisibleAssessments(
      olevelExamClass.subjects,
      oSummary.studentResults.find((r) => r.studentId === 'stu-u1-u2')!,
      'olevel',
      settings.cbcConfig
    );
    assert.deepEqual(visU1U2, {
      showU1: true,
      showU2: true,
      showU3: false,
      showAoiSummary: true,
      showEot: false,
    });

    // A'Level with U1 + EoT recorded in entryMap
    const alevelExamClass: ExamClass = {
      id: 'ex:s5-vis',
      examId: 'ex-vis',
      classId: 'cls-s5-vis',
      className: 'S.5',
      level: 'alevel',
      examTitle: 'End of Term',
      classTeacher: 'Teacher Y',
      examDate: '2026-11-12',
      lastModified: '2026-11-12T00:00:00.000Z',
      subjects: [
        {
          id: 'sub-phy',
          code: 'PHY',
          name: 'Physics',
          category: 'principal',
          maxMarks: 100,
          passMark: 50,
        },
      ],
      students: [
        {
          id: 'stu-a1',
          admissionNo: 'A1',
          name: 'A-Level U1+EoT',
          gender: 'M',
          marks: { 'sub-phy': '84' },
        },
      ],
    };
    const entryMap: Record<string, Record<string, MarkEntryItem>> = {
      'stu-a1': {
        'sub-phy': { u1: '78', eot: '84', mark: '84' },
      },
    };
    const aSummary = calculateClassPerformance(alevelExamClass, settings, entryMap);
    const visALevel = getReportCardVisibleAssessments(
      alevelExamClass.subjects,
      aSummary.studentResults[0],
      'alevel',
      settings.cbcConfig
    );
    assert.deepEqual(visALevel, {
      showU1: true,
      showU2: false,
      showU3: false,
      showAoiSummary: false,
      showEot: true,
    });
    assert.equal(aSummary.studentResults[0].subjectResults['sub-phy'].u1, 78);
    assert.equal(aSummary.studentResults[0].subjectResults['sub-phy'].eotScore, 84);
  });

  it('scopes missing marks breakdown strictly to the selected assessment and supports custom assessments', () => {
    const settings = makeSettings();
    const students = [
      {
        id: 'stu-s1',
        admissionNo: 'S1',
        fullName: 'Amina Namuli',
        gender: 'F' as const,
        classId: 'cls-1',
        academicYear: '2026',
        status: 'active' as const,
      },
      {
        id: 'stu-s2',
        admissionNo: 'S2',
        fullName: 'Brian Kato',
        gender: 'M' as const,
        classId: 'cls-1',
        academicYear: '2026',
        status: 'active' as const,
      },
    ];

    const sheet = {
      id: 'ms-scoped',
      examId: 'ex-1',
      classId: 'cls-1',
      subjectId: 'sub-math',
      teacherId: 't1',
      status: 'draft' as const,
      entries: {
        'stu-s1': { u1: '2.8', u2: '2.5', custom: { Midterm: '44' } },
        'stu-s2': { u1: '2.2' },
      },
      lastModified: new Date().toISOString(),
      auditHistory: [],
    };

    // Inspecting U1 only: both students entered U1 -> zero missing alerts despite missing U2, U3, EoT
    const u1Only = getMarksheetMissingBreakdown(sheet, students, 'olevel', 100, settings, 'u1');
    assert.equal(u1Only.missingStudentsCount, 0);
    assert.equal(u1Only.completedStudents, 2);
    assert.equal(u1Only.summaryText, '');

    // Inspecting U2 only: only Brian Kato is missing U2; U3 and EoT stay 0
    const u2Only = getMarksheetMissingBreakdown(sheet, students, 'olevel', 100, settings, 'u2');
    assert.equal(u2Only.missingStudentsCount, 1);
    assert.deepEqual(u2Only.missingStudentNames, ['Brian Kato']);
    assert.equal(u2Only.missingByAssessment.u2, 1);
    assert.equal(u2Only.missingByAssessment.u3, 0);
    assert.equal(u2Only.missingByAssessment.eot, 0);
    assert.equal(u2Only.summaryText, 'U2: 1 missing');

    // Inspecting custom assessment "Midterm" (max 50): only Brian Kato is missing
    const customOnly = getMarksheetMissingBreakdown(
      sheet,
      students,
      'olevel',
      100,
      settings,
      'Midterm',
      50
    );
    assert.equal(customOnly.missingStudentsCount, 1);
    assert.deepEqual(customOnly.missingStudentNames, ['Brian Kato']);
    assert.equal(customOnly.completedStudents, 1);
    assert.equal(customOnly.summaryText, 'Midterm: 1 missing');
  });

  it('respects exact grade band boundaries across O-Level and A-Level scales', () => {
    // O-Level boundaries: A>=80, B>=70, C>=60, D>=50, E>=0
    const oBoundaries: Array<[number, string, number]> = [
      [100, 'A', 4.0],
      [80, 'A', 4.0],
      [79.9, 'B', 3.5],
      [70, 'B', 3.5],
      [69.9, 'C', 3.0],
      [60, 'C', 3.0],
      [59.9, 'D', 2.0],
      [50, 'D', 2.0],
      [49.9, 'E', 1.0],
      [0, 'E', 1.0],
    ];
    for (const [pct, expectedGrade, expectedGpa] of oBoundaries) {
      const band = resolveGrade(pct, DEFAULT_OLEVEL_GRADING_SCALE);
      assert.equal(band.grade, expectedGrade, `O-Level ${pct}%`);
      assert.equal(band.gpa, expectedGpa, `O-Level GPA at ${pct}%`);
    }

    // A-Level boundaries: A>=80(6), B>=70(5), C>=60(4), D>=50(3), E>=45(2), O>=35(1), F>=0(0)
    const aBoundaries: Array<[number, string, number]> = [
      [80, 'A', 6],
      [79.9, 'B', 5],
      [70, 'B', 5],
      [60, 'C', 4],
      [50, 'D', 3],
      [45, 'E', 2],
      [44.9, 'O', 1],
      [35, 'O', 1],
      [34.9, 'F', 0],
      [0, 'F', 0],
    ];
    for (const [pct, expectedGrade, expectedPts] of aBoundaries) {
      const band = resolveGrade(pct, DEFAULT_ALEVEL_GRADING_SCALE);
      assert.equal(band.grade, expectedGrade, `A-Level ${pct}%`);
      assert.equal(band.gpa, expectedPts, `A-Level points at ${pct}%`);
    }

    // CBC identifier boundaries: >=0.8 -> 3, >=0.5 -> 2, <0.5 -> 1
    assert.equal(computeCbcIdentifier(0), 1);
    assert.equal(computeCbcIdentifier(0.4999), 1);
    assert.equal(computeCbcIdentifier(0.5), 2);
    assert.equal(computeCbcIdentifier(0.7999), 2);
    assert.equal(computeCbcIdentifier(0.8), 3);
    assert.equal(computeCbcIdentifier(1.0), 3);
  });

  it('enforces O-Level CBC bounds, clamping, missed (ABS), and rounding invariants across randomized inputs', () => {
    const settings = makeSettings();
    let seed = 1337;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    for (let trial = 0; trial < 25; trial += 1) {
      const u1 = Number((nextRand() * 3).toFixed(2));
      const u2 = Number((nextRand() * 3).toFixed(2));
      const u3 = Number((nextRand() * 3).toFixed(2));
      const eot = Number((nextRand() * 100).toFixed(1));

      const examClass: ExamClass = {
        id: `ex:prop-${trial}`,
        examId: 'ex-prop',
        classId: 'cls-prop',
        className: 'S.3',
        level: 'olevel',
        examTitle: 'Property Check',
        classTeacher: 'Ms. Tester',
        examDate: '2026-11-01',
        lastModified: '2026-11-01T00:00:00.000Z',
        subjects: [
          {
            id: 'sub-1',
            code: 'MTC',
            name: 'Mathematics',
            category: 'compulsory',
            maxMarks: 100,
            passMark: 50,
          },
          {
            id: 'sub-2',
            code: 'ENG',
            name: 'English',
            category: 'compulsory',
            maxMarks: 100,
            passMark: 50,
          },
        ],
        students: [
          {
            id: 'stu-rand',
            admissionNo: 'R-1',
            name: 'Random Learner',
            gender: 'F',
            marks: {},
            cbcMarks: {
              'sub-1': { u1: String(u1), u2: String(u2), u3: String(u3), eot: String(eot) },
              'sub-2': { u1: '99', u2: '99', u3: '99', eot: '150' }, // Clamped to maxMarks (3 and 100)
            },
          },
          {
            id: 'stu-abs',
            admissionNo: 'R-2',
            name: 'Absent Learner',
            gender: 'M',
            marks: {},
            cbcMarks: {
              'sub-1': { u1: '', u2: '', u3: '', eot: '' },
              'sub-2': { u1: '', u2: '', u3: '', eot: '' },
            },
          },
        ],
      };

      const entryMap: Record<string, Record<string, MarkEntryItem>> = {
        'stu-rand': {},
        'stu-abs': {
          'sub-1': { missed: true },
          'sub-2': { missed: true },
        },
      };

      const summary = calculateClassPerformance(examClass, settings, entryMap);
      const randRes = summary.studentResults.find((s) => s.studentId === 'stu-rand')!;
      const absRes = summary.studentResults.find((s) => s.studentId === 'stu-abs')!;

      const sub1 = randRes.subjectResults['sub-1'];
      assert.ok(sub1.numericValue !== null && sub1.numericValue >= 0 && sub1.numericValue <= 100);
      assert.ok(sub1.aoiScore20 !== null && sub1.aoiScore20 >= 0 && sub1.aoiScore20 <= 20);
      assert.ok(sub1.eotScore80 !== null && sub1.eotScore80 >= 0 && sub1.eotScore80 <= 80);
      assert.ok(sub1.percentage !== null && sub1.percentage >= 0 && sub1.percentage <= 100);
      assert.equal(sub1.passed, sub1.percentage >= 50);

      // Clamped extreme values cap cleanly at 100 (20 + 80)
      const sub2 = randRes.subjectResults['sub-2'];
      assert.equal(sub2.aoiScore20, 20);
      assert.equal(sub2.eotScore80, 80);
      assert.equal(sub2.numericValue, 100);
      assert.equal(sub2.grade, 'A');

      // Missed student stays In Progress with ABS grade and zero assessed count
      assert.equal(absRes.status, 'In Progress');
      assert.equal(absRes.assessedCount, 0);
      assert.equal(absRes.subjectResults['sub-1'].grade, 'ABS');
      assert.equal(absRes.subjectResults['sub-1'].missed, true);
    }
  });

  it('caps A-Level totalPoints to configured top principals and subsidiaries and handles tied ranks deterministically', () => {
    const settings = makeSettings({
      alevelPolicy: {
        maxPrincipalsCount: 3,
        maxSubsidiariesCount: 1,
        subsidiaryPassMark: 50,
        includeSubsidiaryPoints: true,
      },
    });

    const examClass: ExamClass = {
      id: 'ex:s6-cap',
      examId: 'ex-cap',
      classId: 'cls-s6-cap',
      className: 'S.6',
      level: 'alevel',
      examTitle: 'UACE Mock',
      classTeacher: 'Mr. Mukasa',
      examDate: '2026-11-15',
      lastModified: '2026-11-15T00:00:00.000Z',
      subjects: [
        { id: 'p1', code: 'MTC', name: 'Math', category: 'principal', maxMarks: 100, passMark: 45 },
        {
          id: 'p2',
          code: 'PHY',
          name: 'Physics',
          category: 'principal',
          maxMarks: 100,
          passMark: 45,
        },
        {
          id: 'p3',
          code: 'CHM',
          name: 'Chemistry',
          category: 'principal',
          maxMarks: 100,
          passMark: 45,
        },
        {
          id: 'p4',
          code: 'ECO',
          name: 'Economics',
          category: 'principal',
          maxMarks: 100,
          passMark: 45,
        },
        {
          id: 's1',
          code: 'GP',
          name: 'General Paper',
          category: 'subsidiary',
          maxMarks: 100,
          passMark: 50,
        },
        {
          id: 's2',
          code: 'ICT',
          name: 'Sub ICT',
          category: 'subsidiary',
          maxMarks: 100,
          passMark: 50,
        },
      ],
      students: [
        {
          id: 'stu-over',
          admissionNo: 'U1',
          name: 'Zara Namutebi',
          gender: 'F',
          // 4 principals all A(6) + 2 subs both Pass(1) -> must cap at 3*6 + 1*1 = 19 pts
          marks: { p1: '85', p2: '82', p3: '80', p4: '90', s1: '70', s2: '65' },
        },
        {
          id: 'stu-tie-a',
          admissionNo: 'U2',
          name: 'Alpha Kato',
          gender: 'M',
          // Exact tie with stu-tie-b: 3 principals at 75(B=5) + 50(sub Pass=1) = 16 pts
          marks: { p1: '75', p2: '75', p3: '75', s1: '50' },
          offeredSubjectIds: ['p1', 'p2', 'p3', 's1'],
        },
        {
          id: 'stu-tie-b',
          admissionNo: 'U3',
          name: 'Beta Opio',
          gender: 'M',
          marks: { p1: '75', p2: '75', p3: '75', s1: '50' },
          offeredSubjectIds: ['p1', 'p2', 'p3', 's1'],
        },
        {
          id: 'stu-pending',
          admissionNo: 'U4',
          name: 'Unassessed Student',
          gender: 'F',
          marks: {},
        },
      ],
    };

    const summary = calculateClassPerformance(examClass, settings);
    const over = summary.studentResults.find((s) => s.studentId === 'stu-over')!;
    const tieA = summary.studentResults.find((s) => s.studentId === 'stu-tie-a')!;
    const tieB = summary.studentResults.find((s) => s.studentId === 'stu-tie-b')!;
    const pending = summary.studentResults.find((s) => s.studentId === 'stu-pending')!;

    assert.equal(over.totalPoints, 19);
    assert.ok(over.totalPoints <= 20);
    assert.equal(over.rank, 1);

    assert.equal(tieA.totalPoints, 16);
    assert.equal(tieB.totalPoints, 16);
    assert.equal(tieA.rank, 2);
    assert.equal(tieB.rank, 2);
    assert.equal(pending.rank, 4);
    assert.equal(pending.status, 'In Progress');
  });
});
