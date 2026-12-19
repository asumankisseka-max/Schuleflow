import { useMemo, useRef, useState } from 'react';
import { Camera, CheckCircle2, Loader2, RotateCcw, Trash2, TrendingUp, User } from 'lucide-react';
import { DEFAULT_REPORT_CARD_LAYOUT } from '../../data/sampleData';
import type {
  ClassPerformanceSummary,
  ExamClass,
  ReportCardLayoutConfig,
  SchoolSettings,
  StudentCalculatedResult,
} from '../../types';
import { isNcdc2026ActiveForExam, normalizeALevelNcdcConfig } from '../../utils/alevelNcdc';
import { getGradingScaleForLevel, getReportCardVisibleAssessments } from '../../utils/calculations';
import { processStudentPhoto } from '../../utils/photo';
import { CrestMark, resolveReportPalette, StudentVsClassMiniChart } from './reportCardPalette';

interface ReportCardSheetProps {
  studentResult: StudentCalculatedResult;
  examClass: ExamClass;
  summary: ClassPerformanceSummary;
  settings: SchoolSettings;
  qrDataUrl?: string;
  editable?: boolean;
  onUpdateRemark?: (
    field: 'classTeacherRemark' | 'dosRemark' | 'headTeacherRemark',
    value: string
  ) => void;
  onUpdatePhoto?: (photoDataUrl: string | undefined) => Promise<void> | void;
}

export function ReportCardSheet({
  studentResult,
  examClass,
  summary,
  settings,
  qrDataUrl,
  editable,
  onUpdateRemark,
  onUpdatePhoto,
}: ReportCardSheetProps) {
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const layout: ReportCardLayoutConfig = {
    ...DEFAULT_REPORT_CARD_LAYOUT,
    ...(settings.reportLayout ?? {}),
  };
  const accent = resolveReportPalette(layout, settings);
  const isOlevel = examClass.level === 'olevel';
  const cbc = settings.cbcConfig;
  const aPolicy = settings.alevelPolicy;
  const ncdcConfig = normalizeALevelNcdcConfig(aPolicy);
  const activeScale = getGradingScaleForLevel(examClass.level, settings);
  const hasNcdcResults =
    !isOlevel &&
    (examClass.subjects.some(
      (s) => studentResult.subjectResults[s.id]?.gradingMode === 'ncdc_2026'
    ) ||
      (studentResult.assessedCount === 0 && isNcdc2026ActiveForExam(examClass.examDate, aPolicy)));
  const ncdcMaxWeight = Math.max(1, ...ncdcConfig.levelBands.map((b) => b.weight));
  const constructRows = useMemo(() => {
    if (isOlevel) return [];
    const list: Array<{
      subjectName: string;
      subjectCode: string;
      subjectGrade: string;
      avgWeight: number | null | undefined;
      construct: NonNullable<
        StudentCalculatedResult['subjectResults'][string]['constructResults']
      >[number];
    }> = [];
    for (const sub of examClass.subjects) {
      const cell = studentResult.subjectResults[sub.id];
      if (!cell?.constructResults || cell.constructResults.length === 0) continue;
      for (const c of cell.constructResults) {
        list.push({
          subjectName: sub.name,
          subjectCode: sub.code,
          subjectGrade: cell.grade,
          avgWeight: cell.avgConstructWeight,
          construct: c,
        });
      }
    }
    return list;
  }, [isOlevel, examClass.subjects, studentResult.subjectResults]);
  const showGradePoints = layout.showGradePoints !== false;
  const showQr = layout.showQrCode !== false;

  const subjectMeanPercentMap = useMemo(
    () => new Map(summary.subjectSummaries.map((s) => [s.subjectId, s.meanPercent])),
    [summary.subjectSummaries]
  );

  const subjectMeanMap = useMemo(
    () => new Map(summary.subjectSummaries.map((s) => [s.subjectId, s.mean])),
    [summary.subjectSummaries]
  );

  const studentRecord = examClass.students.find((s) => s.id === studentResult.studentId);
  const hasCustomTeacherRemark = Boolean(studentRecord?.teacherRemark?.trim());
  const hasCustomDosRemark = Boolean(studentRecord?.dosRemark?.trim());
  const hasCustomHeadRemark = Boolean(studentRecord?.headTeacherRemark?.trim());

  const isModern = layout.style === 'modern';
  const isCompact = layout.style === 'compact';
  const isCentered = layout.headerAlignment === 'centered';

  const density = layout.tableDensity ?? (isCompact ? 'compact' : 'standard');
  const cellPad =
    density === 'compact'
      ? 'py-1 px-1.5 print:py-0.5 print:px-1'
      : density === 'spacious'
        ? 'py-2.5 px-2.5 print:py-1.5 print:px-2'
        : 'py-2 px-2 print:py-1 print:px-1.5';

  const fontScale = layout.fontSizeScale ?? 'md';
  const tableTextClass =
    fontScale === 'sm'
      ? 'text-[11px] print:text-[9.5px] print:leading-tight'
      : fontScale === 'lg'
        ? 'text-[13px] print:text-[10.5px] print:leading-snug'
        : 'text-xs print:text-[10px] print:leading-tight';

  const sheetPad = isCompact ? 'p-3.5 sm:p-6' : 'p-4 sm:p-7';

  const principalSubjects = examClass.subjects.filter((s) => s.category !== 'subsidiary');
  const subsidiarySubjects = examClass.subjects.filter((s) => s.category === 'subsidiary');

  const olevelVis = useMemo(
    () => getReportCardVisibleAssessments(examClass.subjects, studentResult, 'olevel', cbc),
    [examClass.subjects, studentResult, cbc]
  );
  const alevelPrincipalVis = useMemo(
    () => getReportCardVisibleAssessments(principalSubjects, studentResult, 'alevel', cbc),
    [principalSubjects, studentResult, cbc]
  );
  const alevelSubVis = useMemo(
    () => getReportCardVisibleAssessments(subsidiarySubjects, studentResult, 'alevel', cbc),
    [subsidiarySubjects, studentResult, cbc]
  );

  const olevelAssessmentColSpan = [
    olevelVis.showU1,
    olevelVis.showU2,
    olevelVis.showU3,
    olevelVis.showAoiSummary,
    olevelVis.showEot,
  ].filter(Boolean).length;

  const handlePhotoSelect = async (file: File) => {
    if (!onUpdatePhoto) return;
    setUploadingPhoto(true);
    try {
      const processed = await processStudentPhoto(file);
      await onUpdatePhoto(processed);
    } catch {
      // Ignore unreadable image
    } finally {
      setUploadingPhoto(false);
    }
  };

  return (
    <article
      className={`report-card-sheet relative overflow-hidden mx-auto max-w-4xl rounded-lg border border-slate-300 bg-white ${sheetPad} text-slate-900 flex flex-col justify-between md:min-h-[940px] print:border-slate-400 print:rounded-none print:max-w-none print:p-3`}
    >
      {layout.showWatermarkSeal && (
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden"
        >
          <span
            className="font-display text-3xl sm:text-5xl font-bold uppercase tracking-widest -rotate-24 opacity-[0.045] text-center px-6"
            style={{ color: accent.hex }}
          >
            {settings.schoolName}
          </span>
        </div>
      )}

      <div className="relative z-10 flex-1 flex flex-col">
        {/* Institutional Letterhead */}
        {isModern ? (
          <header
            className={`rounded-md px-3.5 sm:px-5 py-3 sm:py-4 print:px-3.5 print:py-2 ${
              isCentered
                ? 'text-center'
                : 'flex flex-wrap print:flex-nowrap items-center justify-between gap-3 sm:gap-4 print:gap-3'
            }`}
            style={{
              backgroundColor: accent.hex,
              color: accent.contrastHex,
              borderBottom: `3px solid ${accent.secondaryHex}`,
            }}
          >
            <div
              className={`flex items-center gap-3 sm:gap-3.5 print:gap-2.5 ${
                isCentered ? 'justify-center flex-col' : ''
              }`}
            >
              <CrestMark
                layout={layout}
                accentHex={accent.hex}
                inverted={accent.contrastHex === '#ffffff'}
              />
              <div className="min-w-0">
                <h2 className="font-display text-lg sm:text-xl print:text-base font-bold tracking-tight leading-tight">
                  {settings.schoolName}
                </h2>
                {layout.schoolMotto && (
                  <p className="text-xs print:text-[10.5px] opacity-85 italic">
                    {layout.schoolMotto}
                  </p>
                )}
                {layout.schoolContact && (
                  <p className="text-[11px] print:text-[9.5px] opacity-80 mt-0.5 print:mt-0">
                    {layout.schoolContact}
                  </p>
                )}
              </div>
            </div>
            <div
              className={
                isCentered
                  ? 'mt-2 pt-2 print:mt-1 print:pt-1 border-t border-white/20'
                  : 'text-left sm:text-right print:text-right w-full sm:w-auto sm:shrink-0'
              }
            >
              <p className="font-display text-sm print:text-xs font-semibold">
                {layout.reportTitle || 'Official Terminal Academic Report'}
              </p>
              <p className="text-xs print:text-[10.5px] opacity-90 mt-0.5 print:mt-0">
                {isOlevel
                  ? "O'Level Competency-Based Report"
                  : hasNcdcResults
                    ? "A'Level NCDC Competency Report"
                    : "A'Level UACE Academic Report"}{' '}
                · {settings.academicYear}
              </p>
              <p className="text-[11px] print:text-[9.5px] opacity-80">{examClass.examTitle}</p>
            </div>
          </header>
        ) : (
          <header
            className={`border-b-2 pb-3.5 print:pb-2 ${
              isCentered
                ? 'text-center space-y-2 print:space-y-1'
                : 'flex flex-wrap print:flex-nowrap items-start justify-between gap-3 sm:gap-4 print:gap-3'
            }`}
            style={{
              borderBottomColor: accent.hex,
              boxShadow: `inset 0 -2px 0 ${accent.secondaryHex}`,
            }}
          >
            <div
              className={`flex items-center gap-3 sm:gap-3.5 print:gap-2.5 ${
                isCentered ? 'justify-center flex-col' : ''
              }`}
            >
              <CrestMark layout={layout} accentHex={accent.hex} />
              <div className="min-w-0">
                <h2 className="font-display text-lg sm:text-xl print:text-base font-bold tracking-tight text-slate-900 leading-tight">
                  {settings.schoolName}
                </h2>
                {layout.schoolMotto && (
                  <p className="text-xs print:text-[10.5px] text-slate-600 italic">
                    {layout.schoolMotto}
                  </p>
                )}
                <p className="text-xs print:text-[10.5px] text-slate-600 mt-0.5 print:mt-0">
                  {examClass.examTitle}
                </p>
                {layout.schoolContact && (
                  <p className="text-[11px] print:text-[9.5px] text-slate-500 mt-0.5 print:mt-0">
                    {layout.schoolContact}
                  </p>
                )}
              </div>
            </div>
            <div
              className={
                isCentered
                  ? 'pt-1 print:pt-0.5'
                  : 'text-left sm:text-right print:text-right w-full sm:w-auto sm:shrink-0'
              }
            >
              <p
                className="font-display text-sm print:text-xs font-semibold"
                style={{ color: accent.hex }}
              >
                {layout.reportTitle || 'Official Terminal Academic Report'}
              </p>
              <p className="text-xs print:text-[10.5px] text-slate-600 mt-0.5 print:mt-0">
                {isOlevel
                  ? "Lower Secondary · O'Level CBC"
                  : hasNcdcResults
                    ? "Upper Secondary · A'Level NCDC Construct Assessment"
                    : "Upper Secondary · A'Level Principal & Subsidiary"}
              </p>
              <p className="text-[11px] print:text-[9.5px] text-slate-500 font-mono">
                Exam Date: {examClass.examDate}
              </p>
            </div>
          </header>
        )}

        {/* Student Metadata + Optional Passport Photo */}
        <section
          className={`flex flex-col sm:flex-row print:flex-row sm:items-center print:items-center justify-between gap-4 print:gap-3 ${
            isCompact ? 'py-3' : 'py-4'
          } print:py-2 border-b border-slate-200 text-xs print:text-[10.5px]`}
        >
          <div className="grid grid-cols-2 sm:grid-cols-4 print:grid-cols-4 gap-4 print:gap-2.5 flex-1">
            <div>
              <span className="block text-slate-500">Student Name</span>
              <span className="mt-0.5 block text-sm print:text-xs font-semibold text-slate-900 leading-snug">
                {studentResult.name}
              </span>
              <span className="block text-[11px] print:text-[9.5px] text-slate-500">
                Gender: {studentResult.gender}
              </span>
            </div>
            <div>
              <span className="block text-slate-500">Admission No.</span>
              <span className="mt-0.5 block font-mono text-sm print:text-xs font-semibold tabular-nums text-slate-900">
                {studentResult.admissionNo}
              </span>
              {!isOlevel && studentResult.combinationCode && (
                <span className="block font-mono text-[11px] print:text-[9.5px] font-semibold text-blue-900">
                  Comb: {studentResult.combinationCode}
                </span>
              )}
            </div>
            <div>
              <span className="block text-slate-500">Class &amp; Teacher</span>
              <span className="mt-0.5 block text-sm print:text-xs font-medium text-slate-900">
                {examClass.className}
              </span>
              <span className="block text-[11px] print:text-[9.5px] text-slate-500">
                {examClass.classTeacher}
              </span>
            </div>
            <div>
              <span className="block text-slate-500">
                {layout.showClassPosition ? 'Class Position' : 'Academic Standing'}
              </span>
              {layout.showClassPosition ? (
                <span className="mt-0.5 block font-mono text-sm print:text-xs font-semibold tabular-nums text-slate-900">
                  #{studentResult.rank} of {summary.studentResults.length}
                </span>
              ) : (
                <span className="mt-0.5 block text-sm print:text-xs font-semibold text-slate-900">
                  {studentResult.status}
                </span>
              )}
            </div>
          </div>

          {layout.showStudentPhoto && (
            <div className="shrink-0 flex sm:flex-col print:flex-col items-center gap-2 print:gap-0">
              <div className="relative h-24 w-20 print:h-[66px] print:w-[54px] rounded border border-slate-300 bg-slate-50 overflow-hidden flex items-center justify-center">
                {studentResult.photoDataUrl ? (
                  <img
                    src={studentResult.photoDataUrl}
                    alt={`${studentResult.name} passport`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-slate-400 px-1 text-center">
                    <User className="h-7 w-7 print:h-5 print:w-5 stroke-[1.5]" aria-hidden="true" />
                    <span className="text-[9px] print:text-[8px] font-medium mt-1 leading-tight">
                      Passport Photo
                    </span>
                  </div>
                )}
              </div>

              {editable && onUpdatePhoto && (
                <div className="no-print flex items-center gap-1.5">
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handlePhotoSelect(f);
                      e.currentTarget.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => photoInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    {uploadingPhoto ? (
                      <Loader2 className="h-2.5 w-2.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Camera className="h-2.5 w-2.5" aria-hidden="true" />
                    )}
                    <span>
                      {uploadingPhoto
                        ? 'Saving...'
                        : studentResult.photoDataUrl
                          ? 'Change'
                          : 'Upload'}
                    </span>
                  </button>
                  {studentResult.photoDataUrl && (
                    <button
                      type="button"
                      onClick={() => void onUpdatePhoto(undefined)}
                      title="Remove photo"
                      aria-label="Remove student photo"
                      className="rounded border border-slate-300 bg-white p-0.5 text-slate-500 hover:text-red-600"
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Subject Marks Table: Distinct O'Level CBC vs A'Level Principal+Subsidiary */}
        <section
          className={`${isCompact ? 'mt-3.5 print:mt-2' : 'mt-4 print:mt-2'} flex-1 overflow-x-auto print:overflow-visible`}
        >
          {isOlevel ? (
            <table className={`w-full border-collapse text-left ${tableTextClass}`}>
              <thead>
                <tr
                  className="border-y font-semibold"
                  style={{
                    backgroundColor: accent.softBg,
                    borderColor: accent.borderTint,
                    color: '#0f172a',
                  }}
                >
                  <th className={cellPad}>Subject</th>
                  {layout.showSubjectTeacher && <th className={cellPad}>Teacher</th>}
                  {cbc.aoiInputMode === 'single_aoi' ? (
                    olevelVis.showU1 && (
                      <th className={`${cellPad} text-right`}>Classwork /{cbc.aoiMaxMark}</th>
                    )
                  ) : (
                    <>
                      {olevelVis.showU1 && <th className={`${cellPad} text-right`}>U1</th>}
                      {olevelVis.showU2 && <th className={`${cellPad} text-right`}>U2</th>}
                      {olevelVis.showU3 && <th className={`${cellPad} text-right`}>U3</th>}
                    </>
                  )}
                  {olevelVis.showAoiSummary && (
                    <th className={`${cellPad} text-right`}>AoI ({cbc.formativeWeight}%)</th>
                  )}
                  {olevelVis.showEot && (
                    <th className={`${cellPad} text-right`}>EoT ({cbc.summativeWeight}%)</th>
                  )}
                  <th className={`${cellPad} text-right`}>Total (100%)</th>
                  <th className={`${cellPad} text-center`}>ID</th>
                  {layout.showClassAverage && (
                    <th className={`${cellPad} text-right`}>Class Avg</th>
                  )}
                  {layout.showSubjectRank && <th className={`${cellPad} text-center`}>Pos.</th>}
                  <th className={`${cellPad} text-center`}>Grade</th>
                  <th className={`${cellPad} text-right`}>Descriptor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {examClass.subjects.map((sub) => {
                  const cell = studentResult.subjectResults[sub.id];
                  const classMeanPct = subjectMeanPercentMap.get(sub.id) ?? 0;
                  const isFail = cell?.passed === false;

                  return (
                    <tr key={sub.id}>
                      <td className={`${cellPad} font-medium text-slate-900`}>
                        {sub.name}{' '}
                        {layout.showSubjectCode && (
                          <span className="font-mono text-[11px] text-slate-400">({sub.code})</span>
                        )}
                      </td>
                      {layout.showSubjectTeacher && (
                        <td className={`${cellPad} text-slate-600`}>{sub.teacher || '—'}</td>
                      )}
                      {cbc.aoiInputMode === 'single_aoi' ? (
                        olevelVis.showU1 && (
                          <td
                            className={`${cellPad} text-right font-mono tabular-nums text-slate-600`}
                          >
                            {cell?.u1 !== null && cell?.u1 !== undefined ? cell.u1.toFixed(1) : '—'}
                          </td>
                        )
                      ) : (
                        <>
                          {olevelVis.showU1 && (
                            <td
                              className={`${cellPad} text-right font-mono tabular-nums text-slate-600`}
                            >
                              {cell?.u1 !== null && cell?.u1 !== undefined
                                ? cell.u1.toFixed(1)
                                : '—'}
                            </td>
                          )}
                          {olevelVis.showU2 && (
                            <td
                              className={`${cellPad} text-right font-mono tabular-nums text-slate-600`}
                            >
                              {cell?.u2 !== null && cell?.u2 !== undefined
                                ? cell.u2.toFixed(1)
                                : '—'}
                            </td>
                          )}
                          {olevelVis.showU3 && (
                            <td
                              className={`${cellPad} text-right font-mono tabular-nums text-slate-600`}
                            >
                              {cell?.u3 !== null && cell?.u3 !== undefined
                                ? cell.u3.toFixed(1)
                                : '—'}
                            </td>
                          )}
                        </>
                      )}
                      {olevelVis.showAoiSummary && (
                        <td
                          className={`${cellPad} text-right font-mono tabular-nums text-slate-800 font-medium`}
                        >
                          {cell?.aoiScore20 !== null && cell?.aoiScore20 !== undefined
                            ? cell.aoiScore20.toFixed(1)
                            : '—'}
                        </td>
                      )}
                      {olevelVis.showEot && (
                        <td
                          className={`${cellPad} text-right font-mono tabular-nums text-slate-800 font-medium`}
                        >
                          {cell?.eotScore80 !== null && cell?.eotScore80 !== undefined
                            ? cell.eotScore80.toFixed(1)
                            : '—'}
                        </td>
                      )}
                      <td
                        className={`${cellPad} text-right font-mono tabular-nums font-semibold ${
                          isFail ? 'text-red-700' : 'text-slate-900'
                        }`}
                      >
                        {cell?.exempted
                          ? 'EX'
                          : cell?.missed
                            ? 'ABS'
                            : cell?.percentage !== null && cell?.percentage !== undefined
                              ? `${cell.percentage.toFixed(1)}%`
                              : '—'}
                      </td>
                      <td
                        className={`${cellPad} text-center font-mono tabular-nums text-slate-800`}
                      >
                        {cell?.identifier ?? '—'}
                      </td>
                      {layout.showClassAverage && (
                        <td
                          className={`${cellPad} text-right font-mono tabular-nums text-slate-500`}
                        >
                          {classMeanPct.toFixed(1)}%
                        </td>
                      )}
                      {layout.showSubjectRank && (
                        <td
                          className={`${cellPad} text-center font-mono tabular-nums text-slate-700`}
                        >
                          {cell?.subjectRank ? `#${cell.subjectRank}` : '—'}
                        </td>
                      )}
                      <td
                        className={`${cellPad} text-center font-mono font-semibold text-slate-900`}
                      >
                        {cell?.grade ?? '—'}
                      </td>
                      <td className={`${cellPad} text-right text-slate-700`}>
                        {cell?.gradeLabel ?? '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr
                  className="border-t-2 font-semibold text-slate-900"
                  style={{
                    borderTopColor: accent.hex,
                    backgroundColor: accent.softBg,
                  }}
                >
                  <td className={cellPad}>Overall CBC Standing</td>
                  {layout.showSubjectTeacher && <td className={cellPad} />}
                  <td
                    colSpan={Math.max(1, olevelAssessmentColSpan)}
                    className={`${cellPad} text-right text-[11px] font-normal text-slate-500`}
                  >
                    Mean ({studentResult.assessedCount} subjects)
                  </td>
                  <td className={`${cellPad} text-right font-mono tabular-nums`}>
                    {studentResult.percentage.toFixed(1)}%
                  </td>
                  <td className={cellPad} />
                  {layout.showClassAverage && (
                    <td className={`${cellPad} text-right font-mono tabular-nums text-slate-600`}>
                      {summary.classMeanPercent.toFixed(1)}%
                    </td>
                  )}
                  {layout.showSubjectRank && (
                    <td className={`${cellPad} text-center font-mono tabular-nums`}>
                      {layout.showClassPosition ? `#${studentResult.rank}` : '—'}
                    </td>
                  )}
                  <td className={`${cellPad} text-center font-mono`}>{studentResult.grade}</td>
                  <td className={`${cellPad} text-right`}>{studentResult.gradeLabel}</td>
                </tr>
              </tfoot>
            </table>
          ) : (
            <div className="space-y-4 print:space-y-2">
              <div>
                <p className="text-[11px] print:text-[9.5px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 print:mb-1">
                  Principal Subjects{' '}
                  {studentResult.combinationCode ? `(${studentResult.combinationCode})` : ''}
                </p>
                <table className={`w-full border-collapse text-left ${tableTextClass}`}>
                  <thead>
                    <tr
                      className="border-y font-semibold"
                      style={{
                        backgroundColor: accent.softBg,
                        borderColor: accent.borderTint,
                        color: '#0f172a',
                      }}
                    >
                      <th className={cellPad}>Principal Subject</th>
                      {layout.showSubjectTeacher && <th className={cellPad}>Teacher</th>}
                      {alevelPrincipalVis.showU1 && (
                        <th className={`${cellPad} text-right`}>
                          {hasNcdcResults ? 'U1 (AOI)' : 'U1'}
                        </th>
                      )}
                      {alevelPrincipalVis.showU2 && (
                        <th className={`${cellPad} text-right`}>
                          {hasNcdcResults ? 'U2 (AOI)' : 'U2'}
                        </th>
                      )}
                      {alevelPrincipalVis.showU3 && (
                        <th className={`${cellPad} text-right`}>
                          {hasNcdcResults ? 'U3 (AOI)' : 'U3'}
                        </th>
                      )}
                      {alevelPrincipalVis.showEot && (
                        <th className={`${cellPad} text-right`}>
                          {hasNcdcResults ? `Avg Wt (/${ncdcMaxWeight})` : 'Mark (100)'}
                        </th>
                      )}
                      {layout.showClassAverage && (
                        <th className={`${cellPad} text-right`}>Class Avg</th>
                      )}
                      {layout.showSubjectRank && <th className={`${cellPad} text-center`}>Pos.</th>}
                      <th className={`${cellPad} text-center`}>Grade</th>
                      {showGradePoints && <th className={`${cellPad} text-right`}>Points</th>}
                      <th className={`${cellPad} text-right`}>Descriptor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {principalSubjects.map((sub) => {
                      const cell = studentResult.subjectResults[sub.id];
                      const classMean = subjectMeanMap.get(sub.id) ?? 0;
                      const isFail = cell?.passed === false;
                      return (
                        <tr key={sub.id}>
                          <td className={`${cellPad} font-medium text-slate-900`}>
                            {sub.name}{' '}
                            {layout.showSubjectCode && (
                              <span className="font-mono text-[11px] text-slate-400">
                                ({sub.code})
                              </span>
                            )}
                          </td>
                          {layout.showSubjectTeacher && (
                            <td className={`${cellPad} text-slate-600`}>{sub.teacher || '—'}</td>
                          )}
                          {alevelPrincipalVis.showU1 && (
                            <td
                              className={`${cellPad} text-right font-mono tabular-nums text-slate-600`}
                            >
                              {cell?.u1 !== null && cell?.u1 !== undefined
                                ? cell.u1.toFixed(1)
                                : '—'}
                            </td>
                          )}
                          {alevelPrincipalVis.showU2 && (
                            <td
                              className={`${cellPad} text-right font-mono tabular-nums text-slate-600`}
                            >
                              {cell?.u2 !== null && cell?.u2 !== undefined
                                ? cell.u2.toFixed(1)
                                : '—'}
                            </td>
                          )}
                          {alevelPrincipalVis.showU3 && (
                            <td
                              className={`${cellPad} text-right font-mono tabular-nums text-slate-600`}
                            >
                              {cell?.u3 !== null && cell?.u3 !== undefined
                                ? cell.u3.toFixed(1)
                                : '—'}
                            </td>
                          )}
                          {alevelPrincipalVis.showEot && (
                            <td
                              className={`${cellPad} text-right font-mono tabular-nums font-semibold ${
                                isFail ? 'text-red-700' : 'text-slate-900'
                              }`}
                            >
                              {cell?.exempted
                                ? 'EX'
                                : cell?.missed
                                  ? 'ABS'
                                  : cell?.gradingMode === 'ncdc_2026' &&
                                      cell?.avgConstructWeight !== null &&
                                      cell?.avgConstructWeight !== undefined
                                    ? cell.avgConstructWeight.toFixed(1)
                                    : cell?.numericValue !== null &&
                                        cell?.numericValue !== undefined
                                      ? cell.numericValue
                                      : '—'}
                            </td>
                          )}
                          {layout.showClassAverage && (
                            <td
                              className={`${cellPad} text-right font-mono tabular-nums text-slate-500`}
                            >
                              {cell?.gradingMode === 'ncdc_2026'
                                ? `${classMean.toFixed(1)}`
                                : classMean.toFixed(1)}
                            </td>
                          )}
                          {layout.showSubjectRank && (
                            <td
                              className={`${cellPad} text-center font-mono tabular-nums text-slate-700`}
                            >
                              {cell?.subjectRank ? `#${cell.subjectRank}` : '—'}
                            </td>
                          )}
                          <td
                            className={`${cellPad} text-center font-mono font-bold text-slate-900`}
                          >
                            {cell?.grade ?? '—'}
                          </td>
                          {showGradePoints && (
                            <td
                              className={`${cellPad} text-right font-mono tabular-nums font-semibold text-slate-900`}
                            >
                              {cell?.numericValue !== null && cell?.numericValue !== undefined
                                ? cell.points
                                : '—'}
                            </td>
                          )}
                          <td className={`${cellPad} text-right text-slate-700`}>
                            {cell?.gradeLabel ?? '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {subsidiarySubjects.length > 0 && (
                <div>
                  <p className="text-[11px] print:text-[9.5px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 print:mb-1">
                    Subsidiary Subjects{' '}
                    {hasNcdcResults
                      ? `(Pass Avg Wt >= ${ncdcConfig.passMinAvgWeight.toFixed(1)})`
                      : `(Pass Mark: ${aPolicy.subsidiaryPassMark}%)`}
                  </p>
                  <table className={`w-full border-collapse text-left ${tableTextClass}`}>
                    <thead>
                      <tr
                        className="border-y font-semibold"
                        style={{
                          backgroundColor: accent.softBg,
                          borderColor: accent.borderTint,
                          color: '#0f172a',
                        }}
                      >
                        <th className={cellPad}>Subsidiary Paper</th>
                        {layout.showSubjectTeacher && <th className={cellPad}>Teacher</th>}
                        {alevelSubVis.showU1 && (
                          <th className={`${cellPad} text-right`}>
                            {hasNcdcResults ? 'U1 (AOI)' : 'U1'}
                          </th>
                        )}
                        {alevelSubVis.showU2 && (
                          <th className={`${cellPad} text-right`}>
                            {hasNcdcResults ? 'U2 (AOI)' : 'U2'}
                          </th>
                        )}
                        {alevelSubVis.showU3 && (
                          <th className={`${cellPad} text-right`}>
                            {hasNcdcResults ? 'U3 (AOI)' : 'U3'}
                          </th>
                        )}
                        {alevelSubVis.showEot && (
                          <th className={`${cellPad} text-right`}>
                            {hasNcdcResults ? `Avg Wt (/${ncdcMaxWeight})` : 'Mark (100)'}
                          </th>
                        )}
                        {layout.showClassAverage && (
                          <th className={`${cellPad} text-right`}>Class Avg</th>
                        )}
                        {layout.showSubjectRank && (
                          <th className={`${cellPad} text-center`}>Pos.</th>
                        )}
                        <th className={`${cellPad} text-center`}>Grade</th>
                        {showGradePoints && <th className={`${cellPad} text-right`}>Points</th>}
                        <th className={`${cellPad} text-right`}>Standing</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {subsidiarySubjects.map((sub) => {
                        const cell = studentResult.subjectResults[sub.id];
                        const classMean = subjectMeanMap.get(sub.id) ?? 0;
                        const isFail = cell?.passed === false;
                        return (
                          <tr key={sub.id}>
                            <td className={`${cellPad} font-medium text-slate-900`}>
                              {sub.name}{' '}
                              {layout.showSubjectCode && (
                                <span className="font-mono text-[11px] text-slate-400">
                                  ({sub.code})
                                </span>
                              )}
                            </td>
                            {layout.showSubjectTeacher && (
                              <td className={`${cellPad} text-slate-600`}>{sub.teacher || '—'}</td>
                            )}
                            {alevelSubVis.showU1 && (
                              <td
                                className={`${cellPad} text-right font-mono tabular-nums text-slate-600`}
                              >
                                {cell?.u1 !== null && cell?.u1 !== undefined
                                  ? cell.u1.toFixed(1)
                                  : '—'}
                              </td>
                            )}
                            {alevelSubVis.showU2 && (
                              <td
                                className={`${cellPad} text-right font-mono tabular-nums text-slate-600`}
                              >
                                {cell?.u2 !== null && cell?.u2 !== undefined
                                  ? cell.u2.toFixed(1)
                                  : '—'}
                              </td>
                            )}
                            {alevelSubVis.showU3 && (
                              <td
                                className={`${cellPad} text-right font-mono tabular-nums text-slate-600`}
                              >
                                {cell?.u3 !== null && cell?.u3 !== undefined
                                  ? cell.u3.toFixed(1)
                                  : '—'}
                              </td>
                            )}
                            {alevelSubVis.showEot && (
                              <td
                                className={`${cellPad} text-right font-mono tabular-nums font-semibold ${
                                  isFail ? 'text-red-700' : 'text-slate-900'
                                }`}
                              >
                                {cell?.exempted
                                  ? 'EX'
                                  : cell?.missed
                                    ? 'ABS'
                                    : cell?.gradingMode === 'ncdc_2026' &&
                                        cell?.avgConstructWeight !== null &&
                                        cell?.avgConstructWeight !== undefined
                                      ? cell.avgConstructWeight.toFixed(1)
                                      : cell?.numericValue !== null &&
                                          cell?.numericValue !== undefined
                                        ? cell.numericValue
                                        : '—'}
                              </td>
                            )}
                            {layout.showClassAverage && (
                              <td
                                className={`${cellPad} text-right font-mono tabular-nums text-slate-500`}
                              >
                                {classMean.toFixed(1)}
                              </td>
                            )}
                            {layout.showSubjectRank && (
                              <td
                                className={`${cellPad} text-center font-mono tabular-nums text-slate-700`}
                              >
                                {cell?.subjectRank ? `#${cell.subjectRank}` : '—'}
                              </td>
                            )}
                            <td
                              className={`${cellPad} text-center font-mono font-bold text-slate-900`}
                            >
                              {cell?.grade ?? '—'}
                            </td>
                            {showGradePoints && (
                              <td
                                className={`${cellPad} text-right font-mono tabular-nums font-semibold text-slate-900`}
                              >
                                {cell?.numericValue !== null && cell?.numericValue !== undefined
                                  ? cell.points
                                  : '—'}
                              </td>
                            )}
                            <td className={`${cellPad} text-right text-slate-700`}>
                              {cell?.gradeLabel ?? '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {hasNcdcResults &&
                (alevelPrincipalVis.showU1 ||
                  alevelPrincipalVis.showU2 ||
                  alevelPrincipalVis.showU3 ||
                  alevelSubVis.showU1 ||
                  alevelSubVis.showU2 ||
                  alevelSubVis.showU3) && (
                  <p className="text-[10.5px] print:text-[9px] text-slate-600">
                    Topic assessments (U1–U3 AOI) are recorded for school reports only and do not
                    count toward the final NCDC grade.
                  </p>
                )}

              {constructRows.length > 0 && (
                <div>
                  <p className="text-[11px] print:text-[9.5px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 print:mb-1">
                    Construct Attainment &amp; NCDC Subject Guideline Descriptors
                  </p>
                  <table
                    className={`w-full border-collapse text-left text-[11px] print:text-[9px] print:leading-tight`}
                  >
                    <thead>
                      <tr
                        className="border-y font-semibold"
                        style={{
                          backgroundColor: accent.softBg,
                          borderColor: accent.borderTint,
                          color: '#0f172a',
                        }}
                      >
                        <th className="py-1.5 px-2 print:py-0.5 print:px-1">Subject</th>
                        <th className="py-1.5 px-2 print:py-0.5 print:px-1">Construct</th>
                        <th className="py-1.5 px-2 print:py-0.5 print:px-1 text-right">
                          Score (Bases)
                        </th>
                        <th className="py-1.5 px-2 print:py-0.5 print:px-1">Level (Wt)</th>
                        <th className="py-1.5 px-2 print:py-0.5 print:px-1">Level Descriptor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {constructRows.map((row) => (
                        <tr key={`${row.subjectCode}-${row.construct.constructId}`}>
                          <td className="py-1.5 px-2 print:py-0.5 print:px-1 font-medium text-slate-900 whitespace-nowrap">
                            {row.subjectName}{' '}
                            <span className="font-mono text-[10px] text-slate-500">
                              ({row.subjectGrade})
                            </span>
                          </td>
                          <td className="py-1.5 px-2 print:py-0.5 print:px-1 text-slate-800">
                            <span className="font-mono font-semibold text-slate-900">
                              {row.construct.code}:
                            </span>{' '}
                            {row.construct.title}
                            {row.construct.paper && (
                              <span className="block text-[10px] print:text-[8.5px] text-slate-500">
                                {row.construct.paper}
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 px-2 print:py-0.5 print:px-1 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {row.construct.totalScore}/{row.construct.maxScore} (N=
                            {row.construct.totalBases})
                          </td>
                          <td className="py-1.5 px-2 print:py-0.5 print:px-1 font-medium text-slate-900 whitespace-nowrap">
                            {row.construct.levelName}{' '}
                            <span className="font-mono text-slate-600">
                              (Wt {row.construct.weight})
                            </span>
                          </td>
                          <td className="py-1.5 px-2 print:py-0.5 print:px-1 text-slate-700">
                            {row.construct.descriptor}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Overall Result Summary Strip */}
        {layout.showOverallSummaryStrip && (
          <section
            className={`${
              isCompact ? 'mt-3.5 p-3' : 'mt-4 p-3.5'
            } print:mt-2 print:p-2 grid grid-cols-2 sm:grid-cols-4 print:grid-cols-4 gap-3 print:gap-2 border rounded-md text-xs print:text-[10px]`}
            style={{
              backgroundColor: accent.softBg,
              borderColor: accent.borderTint,
            }}
          >
            <div>
              <span className="text-slate-600">
                {isOlevel
                  ? 'Overall CBC Grade'
                  : hasNcdcResults &&
                      studentResult.avgSubjectWeight !== null &&
                      studentResult.avgSubjectWeight !== undefined
                    ? 'Overall NCDC Standing'
                    : 'Total UACE Points'}
              </span>
              <p className="mt-0.5 font-display text-base print:text-xs font-bold text-slate-900">
                {isOlevel
                  ? `${studentResult.grade} · ${studentResult.gradeLabel}`
                  : hasNcdcResults &&
                      studentResult.avgSubjectWeight !== null &&
                      studentResult.avgSubjectWeight !== undefined
                    ? `Grade ${studentResult.grade} · ${studentResult.gradeLabel}`
                    : `${studentResult.totalPoints} / ${aPolicy.maxPrincipalsCount * 6 + (aPolicy.includeSubsidiaryPoints ? aPolicy.maxSubsidiariesCount : 0)} pts`}
              </p>
            </div>
            <div>
              <span className="text-slate-600">
                {isOlevel
                  ? 'Term Average (%)'
                  : hasNcdcResults &&
                      studentResult.avgSubjectWeight !== null &&
                      studentResult.avgSubjectWeight !== undefined
                    ? 'Avg Subject Weight'
                    : 'Principal Passes'}
              </span>
              <p className="mt-0.5 font-mono text-base print:text-xs font-bold tabular-nums text-slate-900">
                {isOlevel
                  ? `${studentResult.percentage.toFixed(1)}%`
                  : hasNcdcResults &&
                      studentResult.avgSubjectWeight !== null &&
                      studentResult.avgSubjectWeight !== undefined
                    ? `${studentResult.avgSubjectWeight.toFixed(1)} / ${ncdcMaxWeight.toFixed(1)}`
                    : `${studentResult.principalPassesCount}P + ${studentResult.subsidiaryPassesCount}S`}
              </p>
            </div>
            <div>
              <span className="text-slate-600">Subjects Passed</span>
              <p className="mt-0.5 font-mono text-base print:text-xs font-bold tabular-nums text-slate-900">
                {Math.max(0, studentResult.assessedCount - studentResult.failedSubjects.length)} /{' '}
                {studentResult.subjectCount}
              </p>
            </div>
            <div>
              <span className="text-slate-600">Academic Standing</span>
              <div className="mt-0.5 flex items-center gap-1.5 font-semibold">
                {studentResult.status === 'Passed' ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 print:h-3.5 print:w-3.5 text-emerald-700 shrink-0" />
                    <span className="text-emerald-800">Passed</span>
                  </>
                ) : (
                  <>
                    <TrendingUp className="h-4 w-4 print:h-3.5 print:w-3.5 text-blue-800 shrink-0" />
                    <span className="text-slate-900">{studentResult.status}</span>
                  </>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Visual Subject Comparison Bar Chart */}
        {layout.showPerformanceChart && (
          <StudentVsClassMiniChart
            examClass={examClass}
            studentResult={studentResult}
            subjectMeanPercentMap={subjectMeanPercentMap}
            accentHex={accent.hex}
          />
        )}
      </div>

      <div className="relative z-10 mt-auto">
        {/* Remarks Section */}
        <section
          className={`${isCompact ? 'mt-3.5' : 'mt-5'} print:mt-2 grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-4 print:gap-2.5`}
        >
          <div>
            <div className="flex items-center justify-between mb-1 print:mb-0.5">
              <label className="text-xs print:text-[10px] font-semibold text-slate-700">
                Class Teacher’s Remark
              </label>
              {editable && hasCustomTeacherRemark && onUpdateRemark && (
                <button
                  type="button"
                  onClick={() => onUpdateRemark('classTeacherRemark', '')}
                  className="no-print inline-flex items-center gap-1 text-[11px] font-medium text-blue-800 hover:underline"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Auto</span>
                </button>
              )}
            </div>
            {editable && onUpdateRemark ? (
              <>
                <textarea
                  rows={isCompact ? 1 : 2}
                  value={studentResult.teacherRemark}
                  onChange={(e) => onUpdateRemark('classTeacherRemark', e.target.value)}
                  className="no-print w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-700 focus:outline-none"
                />
                <p className="hidden print:block rounded border border-slate-200 bg-slate-50/50 px-2 py-1 text-[10px] leading-snug text-slate-800">
                  {studentResult.teacherRemark}
                </p>
              </>
            ) : (
              <p className="rounded border border-slate-200 bg-slate-50/50 px-3 py-2 print:px-2 print:py-1 text-xs print:text-[10px] print:leading-snug text-slate-800">
                {studentResult.teacherRemark}
              </p>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1 print:mb-0.5">
              <label className="text-xs print:text-[10px] font-semibold text-slate-700">
                Headteacher’s Remark
              </label>
              {editable && hasCustomHeadRemark && onUpdateRemark && (
                <button
                  type="button"
                  onClick={() => onUpdateRemark('headTeacherRemark', '')}
                  className="no-print inline-flex items-center gap-1 text-[11px] font-medium text-blue-800 hover:underline"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Auto</span>
                </button>
              )}
            </div>
            {editable && onUpdateRemark ? (
              <>
                <textarea
                  rows={isCompact ? 1 : 2}
                  value={studentResult.headTeacherRemark}
                  onChange={(e) => onUpdateRemark('headTeacherRemark', e.target.value)}
                  className="no-print w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-700 focus:outline-none"
                />
                <p className="hidden print:block rounded border border-slate-200 bg-slate-50/50 px-2 py-1 text-[10px] leading-snug text-slate-800">
                  {studentResult.headTeacherRemark}
                </p>
              </>
            ) : (
              <p className="rounded border border-slate-200 bg-slate-50/50 px-3 py-2 print:px-2 print:py-1 text-xs print:text-[10px] print:leading-snug text-slate-800">
                {studentResult.headTeacherRemark}
              </p>
            )}
          </div>
        </section>

        {layout.showDosComment && (
          <section className="mt-3 print:mt-1.5">
            <div className="flex items-center justify-between mb-1 print:mb-0.5">
              <label className="text-xs print:text-[10px] font-semibold text-slate-700">
                Director of Studies (DOS) Comment
              </label>
              {editable && hasCustomDosRemark && onUpdateRemark && (
                <button
                  type="button"
                  onClick={() => onUpdateRemark('dosRemark', '')}
                  className="no-print inline-flex items-center gap-1 text-[11px] font-medium text-blue-800 hover:underline"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Auto</span>
                </button>
              )}
            </div>
            {editable && onUpdateRemark ? (
              <>
                <input
                  type="text"
                  value={studentResult.dosRemark}
                  onChange={(e) => onUpdateRemark('dosRemark', e.target.value)}
                  className="no-print w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-blue-700 focus:outline-none"
                />
                <p className="hidden print:block rounded border border-slate-200 bg-slate-50/50 px-2 py-1 text-[10px] leading-snug text-slate-800">
                  {studentResult.dosRemark}
                </p>
              </>
            ) : (
              <p className="rounded border border-slate-200 bg-slate-50/50 px-3 py-1.5 print:px-2 print:py-1 text-xs print:text-[10px] print:leading-snug text-slate-800">
                {studentResult.dosRemark}
              </p>
            )}
          </section>
        )}

        {/* Term Closing & Next Term Opening Notice */}
        {layout.showNextTermDate && (layout.nextTermDate || layout.nextTermClosingDate) && (
          <section className="mt-3 print:mt-1.5 rounded border border-slate-200 bg-slate-50 px-3 py-2 print:px-2.5 print:py-1 text-xs print:text-[10px] text-slate-700 flex flex-wrap items-center justify-between gap-2">
            {layout.nextTermClosingDate && (
              <span>
                Term Closed On:{' '}
                <strong className="font-mono text-slate-900">{layout.nextTermClosingDate}</strong>
              </span>
            )}
            {layout.nextTermDate && (
              <span>
                Next Term Begins On:{' '}
                <strong className="font-mono text-slate-900">{layout.nextTermDate}</strong>
              </span>
            )}
          </section>
        )}

        {/* Grading Key */}
        {layout.showGradingKey && (
          <section className="mt-3 pt-2.5 print:mt-2 print:pt-1.5 border-t border-slate-200 space-y-1 print:space-y-0.5 text-[11px] print:text-[9.5px] text-slate-500">
            <div className="flex flex-wrap items-center justify-between gap-2 print:gap-1">
              <span className="font-medium text-slate-600">
                {isOlevel
                  ? "O'Level CBC Grading Key:"
                  : hasNcdcResults
                    ? "A'Level NCDC 2026 Key (Avg Construct Wt):"
                    : "A'Level Principal Grading Key:"}
              </span>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 print:gap-x-2 print:gap-y-0 font-mono tabular-nums">
                {hasNcdcResults
                  ? [...ncdcConfig.gradeRanges]
                      .sort((a, b) => b.minAvgWeight - a.minAvgWeight)
                      .map((band) => (
                        <span key={band.grade}>
                          {band.grade} ({band.minAvgWeight.toFixed(1)}–
                          {band.maxAvgWeight.toFixed(1)} {band.label})
                        </span>
                      ))
                  : [...activeScale]
                      .sort((a, b) => b.minPercentage - a.minPercentage)
                      .map((band) => (
                        <span key={band.grade}>
                          {band.grade} ({band.minPercentage}%+ {band.label}
                          {!isOlevel && showGradePoints ? ` · ${band.gpa}pt` : ''})
                        </span>
                      ))}
              </div>
            </div>
            {isOlevel ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] print:text-[9.5px] text-slate-500">
                <span className="font-medium text-slate-600">CBC Identifiers (ID):</span>
                <span>
                  1 = Basic (&lt;50%) · 2 = Moderate (50–79%) · 3 = Outstanding (80%+) | AoI (
                  {cbc.formativeWeight}%) + EoT ({cbc.summativeWeight}%)
                </span>
              </div>
            ) : (
              hasNcdcResults && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] print:text-[9.5px] text-slate-500">
                  <span className="font-medium text-slate-600">Construct Levels:</span>
                  <span>
                    {[...ncdcConfig.levelBands]
                      .sort((a, b) => a.weight - b.weight)
                      .map((b) => `${b.name} (${b.weight})`)
                      .join(' · ')}{' '}
                    | UNEB/Summative only · Topic AOI excluded from final grade
                  </span>
                </div>
              )
            )}
          </section>
        )}

        {/* Signatures, Official Stamp & Verification QR Code */}
        <footer className="mt-4 pt-3 print:mt-3 print:pt-2 flex flex-wrap sm:flex-nowrap print:flex-nowrap items-end justify-between gap-4 print:gap-3 text-xs print:text-[10px]">
          <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-5 print:gap-4">
            <div>
              <div className="h-7 print:h-5 border-b border-slate-400" />
              <p className="mt-1.5 print:mt-1 font-medium text-slate-800">
                {examClass.classTeacher}
              </p>
              <p className="text-[11px] print:text-[9.5px] text-slate-500">
                {layout.leftSignatureLabel}
              </p>
            </div>
            <div>
              <div className="h-7 print:h-5 border-b border-slate-400" />
              <p className="mt-1.5 print:mt-1 font-medium text-slate-800">
                {settings.principalName}
              </p>
              <p className="text-[11px] print:text-[9.5px] text-slate-500">
                {layout.rightSignatureLabel}
              </p>
            </div>
          </div>

          <div className="flex items-end gap-3 print:gap-2.5 shrink-0">
            {layout.showSchoolStampBox && (
              <div className="h-16 w-32 print:h-14 print:w-28 rounded border border-dashed border-slate-400 flex items-center justify-center text-center text-[10px] print:text-[9px] text-slate-400 px-2">
                Official School Stamp
              </div>
            )}

            {showQr && (
              <div className="rounded border border-slate-200 bg-white p-1.5 print:p-1 flex flex-col items-center justify-center text-center">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="Report verification QR code"
                    className="h-14 w-14 print:h-12 print:w-12 object-contain"
                  />
                ) : (
                  <div className="h-14 w-14 print:h-12 print:w-12 bg-slate-100 rounded-xs flex items-center justify-center text-[9px] text-slate-400">
                    QR
                  </div>
                )}
                <span
                  className="mt-0.5 text-[8.5px] print:text-[7.5px] font-bold tracking-wide uppercase"
                  style={{ color: accent.hex }}
                >
                  Scan to verify
                </span>
              </div>
            )}
          </div>
        </footer>

        {layout.footerNote && (
          <p className="mt-3 pt-2 print:mt-1.5 print:pt-1 border-t border-slate-100 text-center text-[11px] print:text-[9.5px] text-slate-400">
            {layout.footerNote}
          </p>
        )}
      </div>
    </article>
  );
}
