import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ALEVEL_GRADING_SCALE,
  DEFAULT_ALEVEL_POLICY,
  DEFAULT_CBC_CONFIG,
  DEFAULT_OLEVEL_GRADING_SCALE,
  DEFAULT_SCHOOL_SETTINGS,
} from '../src/data/sampleData.ts';
import {
  marksheetSchema,
  parseWithSchema,
  schoolSettingsSchema,
} from '../src/lib/validationSchemas.ts';
import type { ExamClass, MarkEntryItem, SchoolSettings } from '../src/types.ts';
import {
  computeNcdcScoreBands,
  DEFAULT_ALEVEL_LEVEL_BANDS,
  DEFAULT_ALEVEL_NCDC_CONFIG,
  evaluateSubjectNcdc2026,
  isNcdc2026ActiveForExam,
  resolveNcdcBandForScore,
  resolveNcdcSubjectGrade,
} from '../src/utils/alevelNcdc.ts';
import { calculateClassPerformance } from '../src/utils/calculations.ts';

function makeSettings(overrides?: Partial<SchoolSettings>): SchoolSettings {
  return {
    ...DEFAULT_SCHOOL_SETTINGS,
    cbcConfig: { ...DEFAULT_CBC_CONFIG },
    alevelPolicy: {
      ...DEFAULT_ALEVEL_POLICY,
      ncdc2026: {
        ...DEFAULT_ALEVEL_NCDC_CONFIG,
        subjectFrameworks: { ...DEFAULT_ALEVEL_NCDC_CONFIG.subjectFrameworks },
      },
    },
    olevelGradingScale: [...DEFAULT_OLEVEL_GRADING_SCALE],
    alevelGradingScale: [...DEFAULT_ALEVEL_GRADING_SCALE],
    ...overrides,
  };
}

describe('Uganda A-Level NCDC 2026 Grading Structure', () => {
  it('matches NCDC worked band checks for N=5 (5-20) and N=6 (6-24) on 1-4 basis scale', () => {
    const bands5 = computeNcdcScoreBands(5, DEFAULT_ALEVEL_LEVEL_BANDS, 1, 4);
    assert.deepEqual(
      bands5.map((b) => [b.levelName, b.weight, b.minScore, b.maxScore]),
      [
        ['Elementary', 1, 5, 7],
        ['Basic', 2, 8, 10],
        ['Satisfactory', 3, 11, 13],
        ['Outstanding', 4, 14, 16],
        ['Exceptional', 5, 17, 20],
      ]
    );

    const bands6 = computeNcdcScoreBands(6, DEFAULT_ALEVEL_LEVEL_BANDS, 1, 4);
    assert.deepEqual(
      bands6.map((b) => [b.levelName, b.weight, b.minScore, b.maxScore]),
      [
        ['Elementary', 1, 6, 9],
        ['Basic', 2, 10, 13],
        ['Satisfactory', 3, 14, 17],
        ['Outstanding', 4, 18, 21],
        ['Exceptional', 5, 22, 24],
      ]
    );

    assert.equal(resolveNcdcBandForScore(24, bands6).levelName, 'Exceptional');
    assert.equal(resolveNcdcBandForScore(17, bands5).weight, 5);
    assert.equal(resolveNcdcBandForScore(13, bands6).weight, 2);
  });

  it('supports configurable 1-5 basis scoring (max=5N, band width=ceil(4N/5))', () => {
    // N=5: min=5, max=25, bandWidth=ceil(20/5)=4 => 5-8, 9-12, 13-16, 17-20, 21-25
    const bands5 = computeNcdcScoreBands(5, DEFAULT_ALEVEL_LEVEL_BANDS, 1, 5);
    assert.deepEqual(
      bands5.map((b) => [b.minScore, b.maxScore]),
      [
        [5, 8],
        [9, 12],
        [13, 16],
        [17, 20],
        [21, 25],
      ]
    );

    // N=6: min=6, max=30, bandWidth=ceil(24/5)=5 => 6-10, 11-15, 16-20, 21-25, 26-30
    const bands6 = computeNcdcScoreBands(6, DEFAULT_ALEVEL_LEVEL_BANDS, 1, 5);
    assert.deepEqual(
      bands6.map((b) => [b.minScore, b.maxScore]),
      [
        [6, 10],
        [11, 15],
        [16, 20],
        [21, 25],
        [26, 30],
      ]
    );
  });

  it('maps subject average construct weights (rounded to 1dp) across A..E boundaries', () => {
    const boundaryExpectations: Array<[number, string]> = [
      [5.0, 'A'],
      [4.6, 'A'],
      [4.5, 'B'],
      [3.7, 'B'],
      [3.6, 'C'],
      [2.8, 'C'],
      [2.7, 'D'],
      [1.9, 'D'],
      [1.8, 'E'],
      [1.0, 'E'],
    ];

    for (const [avgWeight, expected] of boundaryExpectations) {
      assert.equal(resolveNcdcSubjectGrade(avgWeight).grade, expected, `Avg weight ${avgWeight}`);
    }
  });

  it('sums multi-item construct bases & scores before grading and reproduces [3, 2, 5] -> 3.3 -> Grade C', () => {
    // P425 Mathematics default framework has:
    // - C1: Item 1 (5 bases) + Item 2 (5 bases) => combined N=10 (min=10, max=40, width=6 => 10-15, 16-21, 22-27, 28-33, 34-40)
    // - C2: Item 3 (6 bases) => N=6 (10-13 => Basic wt 2)
    // - C3: Item 4 (5 bases) => N=5 (17-20 => Exceptional wt 5)
    // Score C1: Item1=14 + Item2=11 => total 25 (in 22-27 => Satisfactory wt 3)
    // Average construct weights = (3 + 2 + 5)/3 = 3.333... -> rounded 1dp = 3.3 -> Grade C
    const entry: MarkEntryItem = {
      ncdcBasisScores: {
        'p425-c1': {
          'p425-c1-i1': [3, 3, 3, 3, 2], // 14
          'p425-c1-i2': [3, 2, 2, 2, 2], // 11 -> combined C1 = 25/40 (N=10, wt 3)
        },
        'p425-c2': {
          'p425-c2-i1': [2, 2, 2, 2, 2, 2], // 12/24 (N=6, in 10-13 => Basic wt 2)
        },
        'p425-c3': {
          'p425-c3-i1': [4, 4, 3, 3, 3], // 17/20 (N=5, in 17-20 => Exceptional wt 5)
        },
      },
    };

    const result = evaluateSubjectNcdc2026({
      entry,
      subject: { id: 'sub-math', code: 'P425', name: 'Mathematics', category: 'principal' },
      config: DEFAULT_ALEVEL_NCDC_CONFIG,
    });

    assert.ok(result);
    assert.equal(result.constructResults.length, 3);
    assert.deepEqual(
      result.constructResults.map((c) => [c.code, c.totalBases, c.totalScore, c.weight]),
      [
        ['C1', 10, 25, 3],
        ['C2', 6, 12, 2],
        ['C3', 5, 17, 5],
      ]
    );
    assert.equal(result.avgConstructWeight, 3.3);
    assert.equal(result.grade, 'C');
    assert.equal(result.gradeLabel, 'Satisfactory');
    assert.ok(result.constructResults[0].descriptor.length > 10);
  });

  it('respects effectiveDate activation cutoff and keeps AOI strictly excluded from final grade', () => {
    const settings = makeSettings();
    settings.alevelPolicy.ncdc2026 = {
      ...DEFAULT_ALEVEL_NCDC_CONFIG,
      gradingFramework: 'auto_by_date',
      effectiveDate: '2026-06-01',
    };

    assert.equal(isNcdc2026ActiveForExam('2026-05-31', settings.alevelPolicy), false);
    assert.equal(isNcdc2026ActiveForExam('2026-06-01', settings.alevelPolicy), true);

    const basisEntry: MarkEntryItem = {
      u1: '95',
      u2: '98',
      u3: '99',
      ncdcBasisScores: {
        'p425-c1': {
          'p425-c1-i1': [3, 3, 3, 3, 2],
          'p425-c1-i2': [3, 2, 2, 2, 2],
        },
        'p425-c2': {
          'p425-c2-i1': [2, 2, 2, 2, 2, 2],
        },
        'p425-c3': {
          'p425-c3-i1': [4, 4, 3, 3, 3],
        },
      },
    };

    const baseClass: ExamClass = {
      id: 'ex-ncdc:s5',
      examId: 'ex-ncdc',
      classId: 's5',
      className: 'S.5',
      level: 'alevel',
      examTitle: 'Term II',
      classTeacher: 'Ms. Namukasa',
      examDate: '2026-07-01',
      lastModified: '2026-07-01T00:00:00.000Z',
      subjects: [
        {
          id: 'sub-p425',
          code: 'P425',
          name: 'Mathematics',
          category: 'principal',
          maxMarks: 100,
          passMark: 45,
        },
      ],
      students: [
        {
          id: 'stu-1',
          admissionNo: 'AL-001',
          name: 'Wasswa Daniel',
          gender: 'M',
          marks: { 'sub-p425': '99' },
        },
      ],
    };

    const summaryWithHighAoi = calculateClassPerformance(baseClass, settings, {
      'stu-1': { 'sub-p425': basisEntry },
    });
    const summaryWithLowAoi = calculateClassPerformance(baseClass, settings, {
      'stu-1': {
        'sub-p425': {
          ...basisEntry,
          u1: '10',
          u2: '12',
          u3: '8',
        },
      },
    });

    const resHigh = summaryWithHighAoi.studentResults[0].subjectResults['sub-p425'];
    const resLow = summaryWithLowAoi.studentResults[0].subjectResults['sub-p425'];

    // AOI values are preserved for school reports, yet grade and weight come solely from UNEB/summative basis scores
    assert.equal(resHigh.u1, 95);
    assert.equal(resLow.u1, 10);
    assert.equal(resHigh.gradingMode, 'ncdc_2026');
    assert.equal(resHigh.avgConstructWeight, 3.3);
    assert.equal(resHigh.grade, 'C');
    assert.equal(resLow.avgConstructWeight, 3.3);
    assert.equal(resLow.grade, 'C');

    // Exam before effectiveDate falls back to legacy UACE percentage grading
    const legacySummary = calculateClassPerformance(
      { ...baseClass, examDate: '2026-04-15' },
      settings,
      { 'stu-1': { 'sub-p425': basisEntry } }
    );
    assert.equal(
      legacySummary.studentResults[0].subjectResults['sub-p425'].gradingMode,
      'legacy_uace'
    );
    assert.equal(legacySummary.studentResults[0].subjectResults['sub-p425'].grade, 'A');
  });

  it('validates ncdcBasisScores and ncdc2026 settings payloads with Zod schemas', () => {
    const validMarksheet = parseWithSchema(marksheetSchema, {
      id: 'ms-ncdc-1',
      examId: 'ex-1',
      classId: 'cls-s5',
      subjectId: 'sub-p425',
      teacherId: 't-1',
      status: 'draft',
      entries: {
        'stu-1': {
          u1: '78',
          ncdcBasisScores: {
            'p425-c1': {
              'p425-c1-i1': [4, 3, 4, 2, 3],
            },
          },
        },
      },
      lastModified: '2026-07-01T00:00:00.000Z',
    });
    assert.equal(validMarksheet.ok, true);

    const invalidMarksheet = parseWithSchema(marksheetSchema, {
      id: 'ms-ncdc-bad',
      examId: 'ex-1',
      classId: 'cls-s5',
      subjectId: 'sub-p425',
      teacherId: 't-1',
      status: 'draft',
      entries: {
        'stu-1': {
          ncdcBasisScores: {
            'p425-c1': {
              'p425-c1-i1': [99], // > 20 max bound
            },
          },
        },
      },
      lastModified: '2026-07-01T00:00:00.000Z',
    });
    assert.equal(invalidMarksheet.ok, false);

    const validSettings = parseWithSchema(schoolSettingsSchema, makeSettings());
    assert.equal(validSettings.ok, true);
  });
});
