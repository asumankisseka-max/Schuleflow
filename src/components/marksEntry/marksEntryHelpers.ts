import type {
  ALevelNcdc2026Config,
  ALevelPolicyConfig,
  AssessmentComponent,
  CbcConfig,
  GradeBand,
  MarkEntryItem,
  StreamClass,
  SubjectDefinition,
  UserAccount,
} from '../../types';
import {
  applyRounding,
  computeCbcIdentifier,
  evaluateSubjectNcdc2026,
  hasAnyNcdcBasisScores,
  resolveGrade,
} from '../../utils/calculations';

export const PRESET_SCOPES = new Set(['all', 'u1', 'u2', 'u3', 'eot']);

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

export function getAssessmentLabel(
  scope: AssessmentComponent,
  isSingleAoi = false,
  isNcdc2026 = false
): string {
  if (scope === 'all') return 'All Assessments';
  if (scope === 'u1') return isNcdc2026 ? 'U1 (AOI)' : isSingleAoi ? 'Classwork AoI (U1)' : 'U1';
  if (scope === 'u2') return isNcdc2026 ? 'U2 (AOI)' : 'U2';
  if (scope === 'u3') return isNcdc2026 ? 'U3 (AOI)' : 'U3';
  if (scope === 'eot') return isNcdc2026 ? 'UNEB / EoT Constructs' : 'EoT Exam';
  return scope;
}

export interface StudentRowDisplayMetrics {
  isExempt: boolean;
  isMissed: boolean;
  finalDisplay: string;
  gradeDisplay: string;
  descriptorDisplay: string;
  aoi20Display: string;
  eot80Display: string;
  idDisplay: string;
  pointsDisplay: string;
}

export function computeStudentRowDisplay(params: {
  entry: MarkEntryItem;
  isOlevel: boolean;
  isSingleAoi: boolean;
  isNcdc2026Exam?: boolean;
  ncdcConfig?: ALevelNcdc2026Config;
  isCustomSelected: boolean;
  selectedAssessment: AssessmentComponent;
  activeCustomMax: number;
  activeClassLevel: StreamClass['level'];
  activeSubject: SubjectDefinition;
  cbc: CbcConfig;
  aPolicy: ALevelPolicyConfig;
  scale: GradeBand[];
}): StudentRowDisplayMetrics {
  const {
    entry,
    isOlevel,
    isSingleAoi,
    isNcdc2026Exam,
    ncdcConfig,
    isCustomSelected,
    selectedAssessment,
    activeCustomMax,
    activeSubject,
    cbc,
    aPolicy,
    scale,
  } = params;

  const isExempt = Boolean(entry.exempted);
  const isMissed = Boolean(entry.missed);

  let finalDisplay = '—';
  let gradeDisplay = '—';
  let descriptorDisplay = '—';
  let aoi20Display = '—';
  let eot80Display = '—';
  let idDisplay = '—';
  let pointsDisplay = '—';

  if (isExempt) {
    finalDisplay = 'EX';
    gradeDisplay = 'EX';
    descriptorDisplay = 'Exempted';
  } else if (isMissed) {
    finalDisplay = 'ABS';
    gradeDisplay = 'ABS';
    descriptorDisplay = 'Did Not Sit';
  } else if (isCustomSelected) {
    const rawC = (entry.custom?.[selectedAssessment] ?? '').trim();
    const n = rawC !== '' ? Number(rawC) : NaN;
    if (Number.isFinite(n) && n >= 0 && n <= activeCustomMax) {
      const pct = activeCustomMax > 0 ? (n / activeCustomMax) * 100 : 0;
      finalDisplay = `${pct.toFixed(1)}%`;
      const band = resolveGrade(pct, scale);
      gradeDisplay = band.grade;
      pointsDisplay = String(band.gpa);
      descriptorDisplay = band.label;
    }
  } else if (isOlevel) {
    const vals = isSingleAoi ? [entry.u1] : [entry.u1, entry.u2, entry.u3];
    const nums = vals
      .map((v) => Number((v ?? '').trim()))
      .filter(
        (n, i) =>
          (vals[i] ?? '').trim() !== '' && Number.isFinite(n) && n >= 0 && n <= cbc.aoiMaxMark
      );
    const aoiRatio =
      nums.length > 0 && cbc.aoiMaxMark > 0
        ? nums.reduce((a, b) => a + b, 0) / nums.length / cbc.aoiMaxMark
        : null;
    const aoi20 =
      aoiRatio !== null ? applyRounding(aoiRatio * cbc.formativeWeight, cbc.roundingMode) : null;
    const eotNum =
      (entry.eot ?? '').trim() !== '' &&
      Number.isFinite(Number(entry.eot)) &&
      Number(entry.eot) >= 0 &&
      Number(entry.eot) <= cbc.eotMaxMark
        ? Number(entry.eot)
        : null;
    const eot80 =
      eotNum !== null && cbc.eotMaxMark > 0
        ? applyRounding((eotNum / cbc.eotMaxMark) * cbc.summativeWeight, cbc.roundingMode)
        : null;

    if (aoi20 !== null) aoi20Display = aoi20.toFixed(1);
    if (eot80 !== null) eot80Display = eot80.toFixed(1);
    const cid = computeCbcIdentifier(aoiRatio);
    if (cid !== null) idDisplay = String(cid);

    if (aoi20 !== null && eot80 !== null) {
      const tot = applyRounding(aoi20 + eot80, cbc.roundingMode);
      finalDisplay = `${tot.toFixed(1)}%`;
      const band = resolveGrade(tot, scale);
      gradeDisplay = band.grade;
      descriptorDisplay = band.label;
    }
  } else if (isNcdc2026Exam && ncdcConfig && hasAnyNcdcBasisScores(entry)) {
    const ncdcEval = evaluateSubjectNcdc2026({
      entry,
      subject: activeSubject,
      config: ncdcConfig,
    });
    if (ncdcEval) {
      finalDisplay = `${ncdcEval.avgConstructWeight.toFixed(1)}`;
      gradeDisplay = ncdcEval.grade;
      pointsDisplay = `${ncdcEval.avgConstructWeight.toFixed(1)} wt`;
      descriptorDisplay = ncdcEval.gradeLabel;
    }
  } else {
    const activeFieldRaw =
      selectedAssessment === 'u1'
        ? (entry.u1 ?? '')
        : selectedAssessment === 'u2'
          ? (entry.u2 ?? '')
          : selectedAssessment === 'u3'
            ? (entry.u3 ?? '')
            : (entry.mark ?? entry.eot ?? '');
    const rawM = activeFieldRaw.trim();
    const n = rawM !== '' ? Number(rawM) : NaN;
    if (Number.isFinite(n) && n >= 0 && n <= activeSubject.maxMarks) {
      const pct = (n / activeSubject.maxMarks) * 100;
      finalDisplay = `${n}`;
      if (
        isNcdc2026Exam &&
        (selectedAssessment === 'u1' || selectedAssessment === 'u2' || selectedAssessment === 'u3')
      ) {
        gradeDisplay = 'AOI';
        pointsDisplay = '—';
        descriptorDisplay = 'School Report Only';
      } else if (activeSubject.category === 'subsidiary') {
        const pass = pct >= aPolicy.subsidiaryPassMark;
        gradeDisplay = pass ? 'O' : 'F';
        pointsDisplay = pass ? '1' : '0';
        descriptorDisplay = pass ? 'Subsidiary Pass' : 'Fail';
      } else {
        const band = resolveGrade(pct, scale);
        gradeDisplay = band.grade;
        pointsDisplay = String(band.gpa);
        descriptorDisplay = band.label;
      }
    }
  }

  return {
    isExempt,
    isMissed,
    finalDisplay,
    gradeDisplay,
    descriptorDisplay,
    aoi20Display,
    eot80Display,
    idDisplay,
    pointsDisplay,
  };
}
