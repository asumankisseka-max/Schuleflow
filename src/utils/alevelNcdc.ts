import type {
  ALevelConstructEvaluation,
  ALevelItemEvaluation,
  ALevelLevelBand,
  ALevelNcdc2026Config,
  ALevelNcdcGradeRange,
  ALevelPolicyConfig,
  ALevelSubjectConstructConfig,
  ALevelSubjectFrameworkConfig,
  MarkEntryItem,
  SubjectCategory,
} from '../types';

export interface ComputedScoreBand {
  levelId: string;
  levelName: string;
  weight: number;
  minScore: number;
  maxScore: number;
}

export interface NcdcSubjectEvaluation {
  constructResults: ALevelConstructEvaluation[];
  avgConstructWeight: number;
  grade: string;
  gradeLabel: string;
  gradeDescription: string;
  totalScore: number;
  totalMin: number;
  totalMax: number;
  normalizedPercentage: number;
  passed: boolean;
  uacePointsEquivalent: number;
}

export const DEFAULT_ALEVEL_LEVEL_BANDS: ALevelLevelBand[] = [
  {
    id: 'elementary',
    name: 'Elementary',
    weight: 1,
    defaultDescriptor:
      'Demonstrates limited grasp of concepts and applies skills only with substantial guided support.',
  },
  {
    id: 'basic',
    name: 'Basic',
    weight: 2,
    defaultDescriptor:
      'Demonstrates foundational understanding and applies core concepts in familiar situations.',
  },
  {
    id: 'satisfactory',
    name: 'Satisfactory',
    weight: 3,
    defaultDescriptor:
      'Demonstrates adequate competency and accurately applies subject knowledge to structured contexts.',
  },
  {
    id: 'outstanding',
    name: 'Outstanding',
    weight: 4,
    defaultDescriptor:
      'Demonstrates high proficiency, sound reasoning, and effective application in complex contexts.',
  },
  {
    id: 'exceptional',
    name: 'Exceptional',
    weight: 5,
    defaultDescriptor:
      'Demonstrates extraordinary mastery by synthesising concepts innovatively and accurately.',
  },
];

export const DEFAULT_ALEVEL_NCDC_GRADE_RANGES: ALevelNcdcGradeRange[] = [
  {
    grade: 'A',
    minAvgWeight: 4.6,
    maxAvgWeight: 5.0,
    label: 'Exceptional',
    description: 'Extraordinary mastery across subject constructs',
  },
  {
    grade: 'B',
    minAvgWeight: 3.7,
    maxAvgWeight: 4.5,
    label: 'Outstanding',
    description: 'High level of competency across subject constructs',
  },
  {
    grade: 'C',
    minAvgWeight: 2.8,
    maxAvgWeight: 3.6,
    label: 'Satisfactory',
    description: 'Adequate achievement meeting expected standards',
  },
  {
    grade: 'D',
    minAvgWeight: 1.9,
    maxAvgWeight: 2.7,
    label: 'Basic',
    description: 'Minimum foundational competency demonstrated',
  },
  {
    grade: 'E',
    minAvgWeight: 1.0,
    maxAvgWeight: 1.8,
    label: 'Elementary',
    description: 'Below basic competency; requires targeted support',
  },
];

function makeDescriptors(subjectArea: string): Record<string, string> {
  return {
    elementary: `Shows sparse awareness of ${subjectArea} and struggles to connect concepts to scenario requirements.`,
    basic: `Identifies basic facts in ${subjectArea} and performs routine steps with partial accuracy.`,
    satisfactory: `Applies core principles of ${subjectArea} accurately to solve familiar real-world tasks.`,
    outstanding: `Analyses and integrates ${subjectArea} logically with strong evidence and precision.`,
    exceptional: `Synthesises ${subjectArea} creatively and rigorously to resolve unfamiliar complex scenarios.`,
  };
}

export const DEFAULT_ALEVEL_SUBJECT_FRAMEWORKS: Record<string, ALevelSubjectFrameworkConfig> = {
  P425: {
    subjectKey: 'P425',
    papers: ['Paper 1 (Pure Math)', 'Paper 2 (Applied Math)'],
    constructs: [
      {
        id: 'p425-c1',
        code: 'C1',
        title: 'Algebra, Functions & Calculus',
        paper: 'Paper 1 (Pure Math)',
        items: [
          {
            id: 'p425-c1-i1',
            label: 'Item 1 (Pure Scenario)',
            paper: 'Paper 1 (Pure Math)',
            basesCount: 5,
          },
          {
            id: 'p425-c1-i2',
            label: 'Item 2 (Calculus Modelling)',
            paper: 'Paper 1 (Pure Math)',
            basesCount: 5,
          },
        ],
        descriptors: makeDescriptors('algebraic reasoning, functions, and calculus modelling'),
      },
      {
        id: 'p425-c2',
        code: 'C2',
        title: 'Geometry, Vectors & Trigonometry',
        paper: 'Paper 1 (Pure Math)',
        items: [
          {
            id: 'p425-c2-i1',
            label: 'Item 3 (Spatial Problem)',
            paper: 'Paper 1 (Pure Math)',
            basesCount: 6,
          },
        ],
        descriptors: makeDescriptors('coordinate geometry, vectors, and trigonometric analysis'),
      },
      {
        id: 'p425-c3',
        code: 'C3',
        title: 'Mechanics, Probability & Statistics',
        paper: 'Paper 2 (Applied Math)',
        items: [
          {
            id: 'p425-c3-i1',
            label: 'Item 4 (Applied Scenario)',
            paper: 'Paper 2 (Applied Math)',
            basesCount: 5,
          },
        ],
        descriptors: makeDescriptors(
          'statistical inference, probability, and mechanical modelling'
        ),
      },
    ],
  },
  P510: {
    subjectKey: 'P510',
    papers: ['Paper 1 (Theory)', 'Paper 2 (Practical / Investigation)'],
    constructs: [
      {
        id: 'p510-c1',
        code: 'C1',
        title: 'Mechanics & Properties of Matter',
        paper: 'Paper 1 (Theory)',
        items: [{ id: 'p510-c1-i1', label: 'Item 1', paper: 'Paper 1 (Theory)', basesCount: 5 }],
        descriptors: makeDescriptors(
          'motion, forces, energy conservation, and material properties'
        ),
      },
      {
        id: 'p510-c2',
        code: 'C2',
        title: 'Thermal Physics, Waves & Optics',
        paper: 'Paper 1 (Theory)',
        items: [{ id: 'p510-c2-i1', label: 'Item 2', paper: 'Paper 1 (Theory)', basesCount: 5 }],
        descriptors: makeDescriptors('thermodynamics, wave behaviour, and optical systems'),
      },
      {
        id: 'p510-c3',
        code: 'C3',
        title: 'Electricity, Magnetism & Scientific Investigation',
        paper: 'Paper 2 (Practical / Investigation)',
        items: [
          {
            id: 'p510-c3-i1',
            label: 'Item 3',
            paper: 'Paper 2 (Practical / Investigation)',
            basesCount: 6,
          },
        ],
        descriptors: makeDescriptors('electromagnetism, experimental design, and error analysis'),
      },
    ],
  },
  P525: {
    subjectKey: 'P525',
    papers: ['Paper 1 (Physical & Inorganic)', 'Paper 2 (Organic & Practical)'],
    constructs: [
      {
        id: 'p525-c1',
        code: 'C1',
        title: 'Physical Chemistry & Energetics',
        paper: 'Paper 1 (Physical & Inorganic)',
        items: [
          {
            id: 'p525-c1-i1',
            label: 'Item 1',
            paper: 'Paper 1 (Physical & Inorganic)',
            basesCount: 5,
          },
        ],
        descriptors: makeDescriptors('chemical equilibria, kinetics, and quantitative energetics'),
      },
      {
        id: 'p525-c2',
        code: 'C2',
        title: 'Inorganic Periodicity & Synthesis',
        paper: 'Paper 1 (Physical & Inorganic)',
        items: [
          {
            id: 'p525-c2-i1',
            label: 'Item 2',
            paper: 'Paper 1 (Physical & Inorganic)',
            basesCount: 5,
          },
        ],
        descriptors: makeDescriptors(
          'periodic trends, transition chemistry, and industrial processes'
        ),
      },
      {
        id: 'p525-c3',
        code: 'C3',
        title: 'Organic Mechanisms & Laboratory Analysis',
        paper: 'Paper 2 (Organic & Practical)',
        items: [
          {
            id: 'p525-c3-i1',
            label: 'Item 3',
            paper: 'Paper 2 (Organic & Practical)',
            basesCount: 6,
          },
        ],
        descriptors: makeDescriptors('organic reaction pathways and analytical lab techniques'),
      },
    ],
  },
  P530: {
    subjectKey: 'P530',
    papers: ['Paper 1 (Theory)', 'Paper 2 (Practical)'],
    constructs: [
      {
        id: 'p530-c1',
        code: 'C1',
        title: 'Cell Biology, Genetics & Evolution',
        paper: 'Paper 1 (Theory)',
        items: [{ id: 'p530-c1-i1', label: 'Item 1', paper: 'Paper 1 (Theory)', basesCount: 5 }],
        descriptors: makeDescriptors(
          'cellular ultrastructure, molecular genetics, and inheritance'
        ),
      },
      {
        id: 'p530-c2',
        code: 'C2',
        title: 'Physiology & Homeostasis',
        paper: 'Paper 1 (Theory)',
        items: [{ id: 'p530-c2-i1', label: 'Item 2', paper: 'Paper 1 (Theory)', basesCount: 5 }],
        descriptors: makeDescriptors(
          'transport, coordination, and metabolic regulation in organisms'
        ),
      },
      {
        id: 'p530-c3',
        code: 'C3',
        title: 'Ecology & Practical Biological Investigation',
        paper: 'Paper 2 (Practical)',
        items: [{ id: 'p530-c3-i1', label: 'Item 3', paper: 'Paper 2 (Practical)', basesCount: 6 }],
        descriptors: makeDescriptors(
          'ecosystem conservation and empirical biological investigation'
        ),
      },
    ],
  },
  P220: {
    subjectKey: 'P220',
    papers: ['Paper 1 (Theory & Microeconomics)', 'Paper 2 (Uganda Economic Policy)'],
    constructs: [
      {
        id: 'p220-c1',
        code: 'C1',
        title: 'Price Theory & Market Structures',
        paper: 'Paper 1 (Theory & Microeconomics)',
        items: [
          {
            id: 'p220-c1-i1',
            label: 'Item 1',
            paper: 'Paper 1 (Theory & Microeconomics)',
            basesCount: 5,
          },
        ],
        descriptors: makeDescriptors('resource allocation, elasticity, and market equilibrium'),
      },
      {
        id: 'p220-c2',
        code: 'C2',
        title: 'Macroeconomic Indicators & Policy',
        paper: 'Paper 2 (Uganda Economic Policy)',
        items: [
          {
            id: 'p220-c2-i1',
            label: 'Item 2',
            paper: 'Paper 2 (Uganda Economic Policy)',
            basesCount: 5,
          },
        ],
        descriptors: makeDescriptors(
          'national income, inflation, monetary policy, and fiscal tools'
        ),
      },
      {
        id: 'p220-c3',
        code: 'C3',
        title: 'Development Planning & International Trade',
        paper: 'Paper 2 (Uganda Economic Policy)',
        items: [
          {
            id: 'p220-c3-i1',
            label: 'Item 3',
            paper: 'Paper 2 (Uganda Economic Policy)',
            basesCount: 5,
          },
        ],
        descriptors: makeDescriptors(
          'structural transformation, trade balance, and development strategy'
        ),
      },
    ],
  },
  P210: {
    subjectKey: 'P210',
    papers: ['Paper 1 (African History)', 'Paper 2 (World Affairs)'],
    constructs: [
      {
        id: 'p210-c1',
        code: 'C1',
        title: 'African Heritage & Nationalism',
        paper: 'Paper 1 (African History)',
        items: [
          { id: 'p210-c1-i1', label: 'Item 1', paper: 'Paper 1 (African History)', basesCount: 5 },
        ],
        descriptors: makeDescriptors(
          'historical causation, source evaluation, and African nation-building'
        ),
      },
      {
        id: 'p210-c2',
        code: 'C2',
        title: 'Modern World Diplomacy & Conflicts',
        paper: 'Paper 2 (World Affairs)',
        items: [
          { id: 'p210-c2-i1', label: 'Item 2', paper: 'Paper 2 (World Affairs)', basesCount: 5 },
        ],
        descriptors: makeDescriptors(
          'global diplomacy, socio-political revolutions, and governance'
        ),
      },
    ],
  },
  P250: {
    subjectKey: 'P250',
    papers: ['Paper 1 (Physical Geography & Mapwork)', 'Paper 2 (Human & Fieldwork)'],
    constructs: [
      {
        id: 'p250-c1',
        code: 'C1',
        title: 'Geomorphology, Climatology & Map Interpretation',
        paper: 'Paper 1 (Physical Geography & Mapwork)',
        items: [
          {
            id: 'p250-c1-i1',
            label: 'Item 1',
            paper: 'Paper 1 (Physical Geography & Mapwork)',
            basesCount: 6,
          },
        ],
        descriptors: makeDescriptors(
          'landform processes, climatic patterns, and spatial map reading'
        ),
      },
      {
        id: 'p250-c2',
        code: 'C2',
        title: 'Regional Development & Fieldwork Inquiry',
        paper: 'Paper 2 (Human & Fieldwork)',
        items: [
          {
            id: 'p250-c2-i1',
            label: 'Item 2',
            paper: 'Paper 2 (Human & Fieldwork)',
            basesCount: 5,
          },
        ],
        descriptors: makeDescriptors(
          'sustainable resource use, population dynamics, and field data analysis'
        ),
      },
    ],
  },
  S101: {
    subjectKey: 'S101',
    papers: ['Paper 1 (Essay & Logic)'],
    constructs: [
      {
        id: 's101-c1',
        code: 'C1',
        title: 'Critical Reasoning, Communication & Civic Synthesis',
        paper: 'Paper 1 (Essay & Logic)',
        items: [
          {
            id: 's101-c1-i1',
            label: 'Item 1 (Discursive Essay)',
            paper: 'Paper 1 (Essay & Logic)',
            basesCount: 5,
          },
          {
            id: 's101-c1-i2',
            label: 'Item 2 (Logic & Comprehension)',
            paper: 'Paper 1 (Essay & Logic)',
            basesCount: 5,
          },
        ],
        descriptors: makeDescriptors('logical argumentation, comprehension, and civic synthesis'),
      },
    ],
  },
  S850: {
    subjectKey: 'S850',
    papers: ['Paper 1 (Theory)', 'Paper 2 (Practical)'],
    constructs: [
      {
        id: 's850-c1',
        code: 'C1',
        title: 'Digital Productivity, Data & Systems Application',
        paper: 'Paper 2 (Practical)',
        items: [
          {
            id: 's850-c1-i1',
            label: 'Item 1 (Systems & Ethics)',
            paper: 'Paper 1 (Theory)',
            basesCount: 5,
          },
          {
            id: 's850-c1-i2',
            label: 'Item 2 (Applied Computing)',
            paper: 'Paper 2 (Practical)',
            basesCount: 6,
          },
        ],
        descriptors: makeDescriptors('applied digital tools, data management, and ICT security'),
      },
    ],
  },
  S475: {
    subjectKey: 'S475',
    papers: ['Paper 1 (Applied Math)'],
    constructs: [
      {
        id: 's475-c1',
        code: 'C1',
        title: 'Quantitative Modelling, Calculus & Statistics',
        paper: 'Paper 1 (Applied Math)',
        items: [
          { id: 's475-c1-i1', label: 'Item 1', paper: 'Paper 1 (Applied Math)', basesCount: 5 },
        ],
        descriptors: makeDescriptors(
          'quantitative modelling, applied calculus, and statistical interpretation'
        ),
      },
    ],
  },
};

export const DEFAULT_ALEVEL_NCDC_CONFIG: ALevelNcdc2026Config = {
  gradingFramework: 'auto_by_date',
  effectiveDate: '2026-01-01',
  basisMinScore: 1,
  basisMaxScore: 4,
  aoiSchoolReportOnly: true,
  passMinAvgWeight: 1.9,
  levelBands: DEFAULT_ALEVEL_LEVEL_BANDS,
  gradeRanges: DEFAULT_ALEVEL_NCDC_GRADE_RANGES,
  subjectFrameworks: DEFAULT_ALEVEL_SUBJECT_FRAMEWORKS,
};

export function normalizeALevelNcdcConfig(
  policy?: ALevelPolicyConfig | null
): ALevelNcdc2026Config {
  const raw = policy?.ncdc2026;
  const levelBands =
    raw?.levelBands && raw.levelBands.length > 0
      ? [...raw.levelBands].sort((a, b) => a.weight - b.weight)
      : DEFAULT_ALEVEL_LEVEL_BANDS;
  const gradeRanges =
    raw?.gradeRanges && raw.gradeRanges.length > 0
      ? [...raw.gradeRanges].sort((a, b) => b.minAvgWeight - a.minAvgWeight)
      : DEFAULT_ALEVEL_NCDC_GRADE_RANGES;

  return {
    gradingFramework: raw?.gradingFramework ?? DEFAULT_ALEVEL_NCDC_CONFIG.gradingFramework,
    effectiveDate: raw?.effectiveDate || DEFAULT_ALEVEL_NCDC_CONFIG.effectiveDate,
    basisMinScore: Math.max(
      1,
      Number(raw?.basisMinScore ?? DEFAULT_ALEVEL_NCDC_CONFIG.basisMinScore)
    ),
    basisMaxScore: Math.max(
      2,
      Number(raw?.basisMaxScore ?? DEFAULT_ALEVEL_NCDC_CONFIG.basisMaxScore)
    ),
    aoiSchoolReportOnly: raw?.aoiSchoolReportOnly ?? true,
    passMinAvgWeight: Number(raw?.passMinAvgWeight ?? DEFAULT_ALEVEL_NCDC_CONFIG.passMinAvgWeight),
    levelBands,
    gradeRanges,
    subjectFrameworks: {
      ...DEFAULT_ALEVEL_SUBJECT_FRAMEWORKS,
      ...(raw?.subjectFrameworks ?? {}),
    },
  };
}

export function isNcdc2026ActiveForExam(
  examDate: string | undefined,
  policy?: ALevelPolicyConfig | null
): boolean {
  const cfg = normalizeALevelNcdcConfig(policy);
  if (cfg.gradingFramework === 'legacy_uace') return false;
  if (cfg.gradingFramework === 'ncdc_2026') return true;
  if (!examDate) return true;
  return examDate >= cfg.effectiveDate;
}

export function getSubjectFramework(
  subject: { id: string; code: string; name: string },
  config: ALevelNcdc2026Config
): ALevelSubjectFrameworkConfig {
  const codeKey = subject.code.trim().toUpperCase();
  const byCode = config.subjectFrameworks[codeKey];
  if (byCode && byCode.constructs.length > 0) return byCode;
  const byId = config.subjectFrameworks[subject.id];
  if (byId && byId.constructs.length > 0) return byId;

  return {
    subjectKey: codeKey || subject.id,
    papers: ['Paper 1'],
    constructs: [
      {
        id: `${codeKey || subject.id}-c1`.toLowerCase(),
        code: 'C1',
        title: `${subject.name} Core Construct 1`,
        paper: 'Paper 1',
        items: [
          {
            id: `${codeKey || subject.id}-c1-i1`.toLowerCase(),
            label: 'Item 1',
            paper: 'Paper 1',
            basesCount: 5,
          },
        ],
        descriptors: makeDescriptors(subject.name),
      },
      {
        id: `${codeKey || subject.id}-c2`.toLowerCase(),
        code: 'C2',
        title: `${subject.name} Core Construct 2`,
        paper: 'Paper 1',
        items: [
          {
            id: `${codeKey || subject.id}-c2-i1`.toLowerCase(),
            label: 'Item 2',
            paper: 'Paper 1',
            basesCount: 5,
          },
        ],
        descriptors: makeDescriptors(`${subject.name} application`),
      },
    ],
  };
}

/**
 * Step 2 & 3 band builder:
 * - Minimum = N * basisMinScore
 * - Maximum = N * basisMaxScore (4N for 1-4 scale; 5N for 1-5 scale)
 * - Band width = ceil((Maximum - Minimum) / levelCount)
 * - Five levels start at Minimum, each `bandWidth` wide, top level takes any remainder.
 */
export function computeNcdcScoreBands(
  totalBasesN: number,
  levelBands: ALevelLevelBand[] = DEFAULT_ALEVEL_LEVEL_BANDS,
  basisMinScore = 1,
  basisMaxScore = 4
): ComputedScoreBand[] {
  const n = Math.max(1, Math.round(totalBasesN));
  const sorted = [...levelBands].sort((a, b) => a.weight - b.weight);
  const count = Math.max(1, sorted.length);
  const min = n * basisMinScore;
  const max = Math.max(min, n * basisMaxScore);
  const span = Math.max(0, max - min);
  const bandWidth = Math.max(1, Math.ceil(span / count));

  const bands: ComputedScoreBand[] = [];
  for (let i = 0; i < count; i += 1) {
    const level = sorted[i];
    const isLast = i === count - 1;
    const rawFrom = min + i * bandWidth;
    if (!isLast && rawFrom > max) {
      bands.push({
        levelId: level.id,
        levelName: level.name,
        weight: level.weight,
        minScore: max,
        maxScore: max,
      });
      continue;
    }
    const minScore = Math.min(max, rawFrom);
    const maxScore = isLast ? max : Math.min(max, rawFrom + bandWidth - 1);
    bands.push({
      levelId: level.id,
      levelName: level.name,
      weight: level.weight,
      minScore,
      maxScore: Math.max(minScore, maxScore),
    });
  }

  return bands;
}

export function resolveNcdcBandForScore(
  score: number,
  bands: ComputedScoreBand[]
): ComputedScoreBand {
  const sorted = [...bands].sort((a, b) => a.weight - b.weight);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (!first || !last) {
    return {
      levelId: 'elementary',
      levelName: 'Elementary',
      weight: 1,
      minScore: 0,
      maxScore: 0,
    };
  }
  const clamped = Math.max(first.minScore, Math.min(last.maxScore, Math.round(score)));
  // Check highest-weight matching band first in case very small N collapses upper bound
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const b = sorted[i];
    if (clamped >= b.minScore && clamped <= b.maxScore) {
      return b;
    }
  }
  return clamped >= last.minScore ? last : first;
}

export function resolveNcdcSubjectGrade(
  avgWeightRounded: number,
  gradeRanges: ALevelNcdcGradeRange[] = DEFAULT_ALEVEL_NCDC_GRADE_RANGES
): ALevelNcdcGradeRange {
  const sorted = [...gradeRanges].sort((a, b) => b.minAvgWeight - a.minAvgWeight);
  for (const r of sorted) {
    if (avgWeightRounded >= r.minAvgWeight - 1e-9 && avgWeightRounded <= r.maxAvgWeight + 1e-9) {
      return r;
    }
  }
  for (const r of sorted) {
    if (avgWeightRounded >= r.minAvgWeight - 1e-9) {
      return r;
    }
  }
  return (
    sorted[sorted.length - 1] ?? {
      grade: 'E',
      minAvgWeight: 1.0,
      maxAvgWeight: 1.8,
      label: 'Elementary',
    }
  );
}

export function resolveConstructDescriptor(
  construct: ALevelSubjectConstructConfig,
  levelId: string,
  levelName: string,
  levelBands: ALevelLevelBand[]
): string {
  const direct =
    construct.descriptors?.[levelId] ||
    construct.descriptors?.[levelId.toLowerCase()] ||
    construct.descriptors?.[levelName] ||
    construct.descriptors?.[levelName.toLowerCase()];
  if (direct && direct.trim()) return direct.trim();
  const fallbackBand = levelBands.find((b) => b.id === levelId || b.name === levelName);
  return fallbackBand?.defaultDescriptor ?? `${levelName} performance in ${construct.title}.`;
}

export function hasAnyNcdcBasisScores(entry: MarkEntryItem | undefined): boolean {
  if (!entry?.ncdcBasisScores) return false;
  for (const itemsMap of Object.values(entry.ncdcBasisScores)) {
    for (const scores of Object.values(itemsMap)) {
      if (
        Array.isArray(scores) &&
        scores.some((v) => typeof v === 'number' && Number.isFinite(v))
      ) {
        return true;
      }
    }
  }
  return false;
}

export function evaluateSubjectNcdc2026(params: {
  entry: MarkEntryItem | undefined;
  subject: { id: string; code: string; name: string; category: SubjectCategory };
  config: ALevelNcdc2026Config;
}): NcdcSubjectEvaluation | null {
  const { entry, subject, config } = params;
  if (!entry?.ncdcBasisScores) return null;

  const framework = getSubjectFramework(subject, config);
  const constructResults: ALevelConstructEvaluation[] = [];

  for (const construct of framework.constructs) {
    const constructScores = entry.ncdcBasisScores[construct.id];
    if (!constructScores) continue;

    const itemEvaluations: ALevelItemEvaluation[] = [];
    let constructTotalBases = 0;
    let constructTotalScore = 0;

    for (const item of construct.items) {
      const rawArr = constructScores[item.id];
      if (!Array.isArray(rawArr)) continue;

      const slice = rawArr.slice(0, item.basesCount);
      if (slice.length < item.basesCount) continue;
      if (
        slice.some(
          (v) =>
            v === null ||
            v === undefined ||
            !Number.isFinite(v) ||
            v < config.basisMinScore ||
            v > config.basisMaxScore
        )
      ) {
        continue;
      }

      const itemScore = slice.reduce<number>((acc, v) => acc + Number(v), 0);
      const itemBands = computeNcdcScoreBands(
        item.basesCount,
        config.levelBands,
        config.basisMinScore,
        config.basisMaxScore
      );
      const itemBand = resolveNcdcBandForScore(itemScore, itemBands);

      itemEvaluations.push({
        itemId: item.id,
        label: item.label,
        paper: item.paper ?? construct.paper,
        basesCount: item.basesCount,
        rawScore: itemScore,
        minScore: item.basesCount * config.basisMinScore,
        maxScore: item.basesCount * config.basisMaxScore,
        levelId: itemBand.levelId,
        levelName: itemBand.levelName,
        weight: itemBand.weight,
      });

      constructTotalBases += item.basesCount;
      constructTotalScore += itemScore;
    }

    if (itemEvaluations.length === 0 || constructTotalBases === 0) continue;

    // Step 3: Add bases and scores across items testing the construct, apply Step 2 to totals
    const constructBands = computeNcdcScoreBands(
      constructTotalBases,
      config.levelBands,
      config.basisMinScore,
      config.basisMaxScore
    );
    const constructBand = resolveNcdcBandForScore(constructTotalScore, constructBands);
    const descriptor = resolveConstructDescriptor(
      construct,
      constructBand.levelId,
      constructBand.levelName,
      config.levelBands
    );

    constructResults.push({
      constructId: construct.id,
      code: construct.code,
      title: construct.title,
      paper: construct.paper,
      totalBases: constructTotalBases,
      totalScore: constructTotalScore,
      minScore: constructTotalBases * config.basisMinScore,
      maxScore: constructTotalBases * config.basisMaxScore,
      levelId: constructBand.levelId,
      levelName: constructBand.levelName,
      weight: constructBand.weight,
      descriptor,
      items: itemEvaluations,
    });
  }

  if (constructResults.length === 0) return null;

  // Step 4: Average construct weights, rounded to 1 decimal place
  const rawAvg = constructResults.reduce((acc, c) => acc + c.weight, 0) / constructResults.length;
  const avgConstructWeight = Math.round(rawAvg * 10) / 10;
  const gradeBand = resolveNcdcSubjectGrade(avgConstructWeight, config.gradeRanges);

  const totalScore = constructResults.reduce((acc, c) => acc + c.totalScore, 0);
  const totalMin = constructResults.reduce((acc, c) => acc + c.minScore, 0);
  const totalMax = constructResults.reduce((acc, c) => acc + c.maxScore, 0);

  const maxWeight = Math.max(1, ...config.levelBands.map((b) => b.weight));
  const normalizedPercentage = Number(((avgConstructWeight / maxWeight) * 100).toFixed(1));
  const passed =
    subject.category === 'subsidiary'
      ? avgConstructWeight >= config.passMinAvgWeight
      : avgConstructWeight >= config.passMinAvgWeight;

  const pointsByGrade: Record<string, number> = {
    A: 6,
    B: 5,
    C: 4,
    D: 3,
    E: 2,
    O: 1,
    F: 0,
  };
  const uacePointsEquivalent =
    subject.category === 'subsidiary'
      ? passed
        ? 1
        : 0
      : (pointsByGrade[gradeBand.grade.toUpperCase()] ?? Math.round(avgConstructWeight));

  return {
    constructResults,
    avgConstructWeight,
    grade: gradeBand.grade,
    gradeLabel: gradeBand.label,
    gradeDescription: gradeBand.description ?? gradeBand.label,
    totalScore,
    totalMin,
    totalMax,
    normalizedPercentage,
    passed,
    uacePointsEquivalent,
  };
}
