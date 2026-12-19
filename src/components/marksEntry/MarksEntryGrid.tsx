import { useState } from 'react';
import type {
  ALevelNcdc2026Config,
  ALevelPolicyConfig,
  ALevelSubjectFrameworkConfig,
  AssessmentComponent,
  CbcConfig,
  GradeBand,
  MarkEntryItem,
  StreamClass,
  StudentProfile,
  SubjectCombination,
  SubjectDefinition,
} from '../../types';
import { evaluateSubjectNcdc2026, hasAnyNcdcBasisScores } from '../../utils/alevelNcdc';
import { computeStudentRowDisplay } from './marksEntryHelpers';

interface MarksEntryGridProps {
  activeClass: StreamClass;
  activeSubject: SubjectDefinition;
  classStudents: StudentProfile[];
  currentEntries: Record<string, MarkEntryItem>;
  scopedIssuesByStudent: Map<string, string[]>;
  comboMap: Map<string, SubjectCombination>;
  selectedAssessment: AssessmentComponent;
  availableCustomAssessments: Array<{ name: string; maxMarks: number }>;
  isCustomSelected: boolean;
  activeCustomMax: number;
  isOlevel: boolean;
  isSingleAoi: boolean;
  isNcdc2026Exam?: boolean;
  ncdcConfig?: ALevelNcdc2026Config;
  subjectFramework?: ALevelSubjectFrameworkConfig;
  readOnly: boolean;
  cbc: CbcConfig;
  aPolicy: ALevelPolicyConfig;
  scale: GradeBand[];
  onUpdateEntry: (studentId: string, patch: Partial<MarkEntryItem>) => void;
  onUpdateCustomMark: (studentId: string, assessmentName: string, val: string) => void;
  onUpdateNcdcBasisScore?: (
    studentId: string,
    constructId: string,
    itemId: string,
    basisIndex: number,
    basesCount: number,
    score: number | null
  ) => void;
  onScoreKeyDown: (
    e: React.KeyboardEvent<HTMLInputElement>,
    colKey: string,
    rowIdx: number
  ) => void;
}

export function MarksEntryGrid({
  activeClass,
  activeSubject,
  classStudents,
  currentEntries,
  scopedIssuesByStudent,
  comboMap,
  selectedAssessment,
  availableCustomAssessments,
  isCustomSelected,
  activeCustomMax,
  isOlevel,
  isSingleAoi,
  isNcdc2026Exam = false,
  ncdcConfig,
  subjectFramework,
  readOnly,
  cbc,
  aPolicy,
  scale,
  onUpdateEntry,
  onUpdateCustomMark,
  onUpdateNcdcBasisScore,
  onScoreKeyDown,
}: MarksEntryGridProps) {
  const [selectedConstructFilter, setSelectedConstructFilter] = useState<string>('all');
  const showOlevelU1 = selectedAssessment === 'all' || selectedAssessment === 'u1';
  const showOlevelU2 =
    !isSingleAoi && (selectedAssessment === 'all' || selectedAssessment === 'u2');
  const showOlevelU3 =
    !isSingleAoi && (selectedAssessment === 'all' || selectedAssessment === 'u3');
  const showOlevelEot = selectedAssessment === 'all' || selectedAssessment === 'eot';

  const showAlevelU1 = selectedAssessment === 'all' || selectedAssessment === 'u1';
  const showAlevelU2 = selectedAssessment === 'all' || selectedAssessment === 'u2';
  const showAlevelU3 = selectedAssessment === 'all' || selectedAssessment === 'u3';
  const showAlevelEot = selectedAssessment === 'all' || selectedAssessment === 'eot';

  const useNcdcRubricGrid =
    !isOlevel &&
    !isCustomSelected &&
    isNcdc2026Exam &&
    Boolean(ncdcConfig) &&
    Boolean(subjectFramework) &&
    Boolean(onUpdateNcdcBasisScore) &&
    (selectedAssessment === 'eot' || selectedAssessment === 'all');

  if (classStudents.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="p-8 sm:p-10 text-center text-xs text-slate-500">
          No active students in <strong>{activeClass.name}</strong> offer{' '}
          <strong>{activeSubject.name}</strong>.
        </div>
      </div>
    );
  }

  if (useNcdcRubricGrid && ncdcConfig && subjectFramework && onUpdateNcdcBasisScore) {
    const scoreOptions: number[] = [];
    for (let s = ncdcConfig.basisMinScore; s <= ncdcConfig.basisMaxScore; s += 1) {
      scoreOptions.push(s);
    }
    const visibleConstructs =
      selectedConstructFilter === 'all'
        ? subjectFramework.constructs
        : subjectFramework.constructs.filter((c) => c.id === selectedConstructFilter);
    const constructsToRender =
      visibleConstructs.length > 0 ? visibleConstructs : subjectFramework.constructs;

    return (
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        {/* Construct Filter & Scale Bar */}
        <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mr-1">
              Construct:
            </span>
            <button
              type="button"
              onClick={() => setSelectedConstructFilter('all')}
              className={`rounded px-2.5 py-1 font-semibold border ${
                selectedConstructFilter === 'all'
                  ? 'bg-blue-900 text-white border-blue-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              All ({subjectFramework.constructs.length})
            </button>
            {subjectFramework.constructs.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedConstructFilter(c.id)}
                className={`rounded px-2.5 py-1 font-semibold border ${
                  selectedConstructFilter === c.id
                    ? 'bg-blue-900 text-white border-blue-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {c.code}: {c.title}
              </button>
            ))}
          </div>
          <span className="font-mono text-[11px] text-slate-600">
            Basis Scale: {ncdcConfig.basisMinScore} (Weakest) – {ncdcConfig.basisMaxScore}{' '}
            (Strongest)
          </span>
        </div>

        <div className="divide-y divide-slate-200">
          {classStudents.map((stu, rowIdx) => {
            const entry = currentEntries[stu.id] ?? {};
            const rowIssues = scopedIssuesByStudent.get(stu.id) ?? [];
            const combo = stu.combinationId ? comboMap.get(stu.combinationId) : undefined;
            const isExempt = Boolean(entry.exempted);
            const isMissed = Boolean(entry.missed);
            const hasBasis = hasAnyNcdcBasisScores(entry);
            const ncdcEval =
              !isExempt && !isMissed && hasBasis
                ? evaluateSubjectNcdc2026({
                    entry,
                    subject: activeSubject,
                    config: ncdcConfig,
                  })
                : null;
            const hasInvalid = rowIssues.some((msg) => !msg.includes('Missing'));

            return (
              <div
                key={stu.id}
                className={`p-3.5 sm:p-4 space-y-3 text-xs ${
                  hasInvalid ? 'bg-red-50/50' : 'bg-white'
                }`}
              >
                {/* Student Header & Live NCDC Grade */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-slate-600 tabular-nums">
                        {stu.admissionNo}
                      </span>
                      <span className="font-display text-sm font-bold text-slate-900">
                        {stu.fullName}
                      </span>
                      {combo?.code && (
                        <span className="font-mono text-[11px] text-slate-500">{combo.code}</span>
                      )}
                    </div>
                    {rowIssues.length > 0 && (
                      <p
                        className={`text-[11px] mt-0.5 ${hasInvalid ? 'text-red-700' : 'text-amber-800'}`}
                      >
                        {rowIssues[0]}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {isExempt ? (
                      <span className="font-mono font-bold text-slate-700">EX · Exempted</span>
                    ) : isMissed ? (
                      <span className="font-mono font-bold text-red-700">ABS · Did Not Sit</span>
                    ) : ncdcEval ? (
                      <div className="flex flex-wrap items-center gap-2.5 font-mono tabular-nums text-xs">
                        <span className="text-slate-600">
                          Score:{' '}
                          <strong>
                            {ncdcEval.totalScore}/{ncdcEval.totalMax}
                          </strong>
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-700">
                          Avg Wt: <strong>{ncdcEval.avgConstructWeight.toFixed(1)}</strong>
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="text-sm font-bold text-blue-950">
                          Grade {ncdcEval.grade} ({ncdcEval.gradeLabel})
                        </span>
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-500">
                        Score bases below to compute construct weights &amp; grade
                      </span>
                    )}

                    <select
                      disabled={readOnly}
                      value={isExempt ? 'exempt' : isMissed ? 'missed' : 'normal'}
                      onChange={(e) => {
                        const v = e.target.value;
                        onUpdateEntry(stu.id, {
                          exempted: v === 'exempt',
                          missed: v === 'missed',
                        });
                      }}
                      aria-label={`Attendance for ${stu.fullName}`}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] text-slate-700 disabled:bg-slate-100"
                    >
                      <option value="normal">Sat Exam</option>
                      <option value="missed">Did Not Sit</option>
                      <option value="exempt">Exempted</option>
                    </select>
                  </div>
                </div>

                {/* School Topic Assessments (AOI — Report Only) when All is selected */}
                {selectedAssessment === 'all' && !isExempt && !isMissed && (
                  <div className="flex flex-wrap items-center gap-3 rounded border border-slate-200 bg-slate-50 px-3 py-2">
                    <span className="text-[11px] font-semibold text-slate-600">
                      Topic AOI (School Report Only · Excluded from Final Grade):
                    </span>
                    {(['u1', 'u2', 'u3'] as const).map((field) => (
                      <label key={field} className="inline-flex items-center gap-1.5">
                        <span className="font-mono text-[11px] text-slate-600">
                          {field.toUpperCase()}:
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          data-score-col={`ncdc-${field}`}
                          data-score-row={rowIdx}
                          onKeyDown={(e) => onScoreKeyDown(e, `ncdc-${field}`, rowIdx)}
                          disabled={readOnly}
                          value={entry[field] ?? ''}
                          placeholder={`0–${activeSubject.maxMarks}`}
                          onChange={(e) => onUpdateEntry(stu.id, { [field]: e.target.value })}
                          className="w-16 rounded border border-slate-300 bg-white px-2 py-1 text-center font-mono tabular-nums text-xs"
                        />
                      </label>
                    ))}
                  </div>
                )}

                {/* Construct -> Items -> Bases Matrix */}
                {!isExempt && !isMissed && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {constructsToRender.map((construct) => {
                      const cEval = ncdcEval?.constructResults.find(
                        (cr) => cr.constructId === construct.id
                      );
                      return (
                        <div
                          key={construct.id}
                          className="rounded-md border border-slate-200 bg-slate-50/50 p-3 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900">
                                {construct.code} · {construct.title}
                              </p>
                              {construct.paper && (
                                <p className="text-[11px] text-slate-500">{construct.paper}</p>
                              )}
                            </div>
                            {cEval ? (
                              <span className="font-mono text-[11px] font-semibold text-blue-950 tabular-nums shrink-0">
                                {cEval.totalScore}/{cEval.maxScore} (N={cEval.totalBases}) ·{' '}
                                {cEval.levelName} (Wt {cEval.weight})
                              </span>
                            ) : (
                              <span className="font-mono text-[11px] text-slate-400 shrink-0">
                                Pending
                              </span>
                            )}
                          </div>

                          <div className="space-y-2">
                            {construct.items.map((item) => {
                              const rawArr = entry.ncdcBasisScores?.[construct.id]?.[item.id] ?? [];
                              const iEval = cEval?.items.find((ir) => ir.itemId === item.id);
                              return (
                                <div
                                  key={item.id}
                                  className="rounded border border-slate-200 bg-white p-2.5 space-y-1.5"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                    <span className="font-medium text-slate-800">
                                      {item.label}{' '}
                                      <span className="font-mono text-slate-400">
                                        (N={item.basesCount})
                                      </span>
                                    </span>
                                    {iEval ? (
                                      <span className="font-mono tabular-nums font-semibold text-slate-700">
                                        {iEval.rawScore}/{iEval.maxScore} · {iEval.levelName} (Wt{' '}
                                        {iEval.weight})
                                      </span>
                                    ) : null}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2">
                                    {Array.from({ length: item.basesCount }, (_, bIdx) => {
                                      const currentVal = rawArr[bIdx] ?? null;
                                      return (
                                        <div
                                          key={bIdx}
                                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-1"
                                        >
                                          <span className="font-mono text-[10px] font-semibold text-slate-500 px-1">
                                            B{bIdx + 1}
                                          </span>
                                          {scoreOptions.map((opt) => {
                                            const active = currentVal === opt;
                                            return (
                                              <button
                                                key={opt}
                                                type="button"
                                                disabled={readOnly}
                                                onClick={() =>
                                                  onUpdateNcdcBasisScore(
                                                    stu.id,
                                                    construct.id,
                                                    item.id,
                                                    bIdx,
                                                    item.basesCount,
                                                    active ? null : opt
                                                  )
                                                }
                                                className={`min-h-[30px] min-w-[28px] rounded px-1.5 font-mono text-xs font-semibold tabular-nums transition-colors ${
                                                  active
                                                    ? 'bg-blue-900 text-white'
                                                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-blue-50'
                                                } disabled:opacity-50`}
                                              >
                                                {opt}
                                              </button>
                                            );
                                          })}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {cEval?.descriptor && (
                            <p className="text-[11px] text-slate-600 leading-snug pt-0.5">
                              <strong>{cEval.levelName}:</strong> {cEval.descriptor}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Optional Direct Percentage Fallback if no NCDC basis scores entered */}
                {!isExempt && !isMissed && !hasBasis && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 pt-1">
                    <span>Legacy % fallback (only if not scoring rubric bases):</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      disabled={readOnly}
                      value={entry.mark ?? entry.eot ?? ''}
                      placeholder={`0–${activeSubject.maxMarks}`}
                      onChange={(e) =>
                        onUpdateEntry(stu.id, {
                          mark: e.target.value,
                          eot: e.target.value,
                        })
                      }
                      className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-center font-mono tabular-nums text-xs text-slate-800"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      {/* Mobile Marks Entry Cards */}
      <div className="divide-y divide-slate-200 md:hidden">
        {classStudents.map((stu, rowIdx) => {
          const entry = currentEntries[stu.id] ?? {};
          const rowIssues = scopedIssuesByStudent.get(stu.id) ?? [];
          const combo = stu.combinationId ? comboMap.get(stu.combinationId) : undefined;
          const display = computeStudentRowDisplay({
            entry,
            isOlevel,
            isSingleAoi,
            isNcdc2026Exam,
            ncdcConfig,
            isCustomSelected,
            selectedAssessment,
            activeCustomMax,
            activeClassLevel: activeClass.level,
            activeSubject,
            cbc,
            aPolicy,
            scale,
          });
          const {
            isExempt,
            isMissed,
            finalDisplay,
            gradeDisplay,
            descriptorDisplay,
            aoi20Display,
            eot80Display,
            idDisplay,
            pointsDisplay,
          } = display;
          const hasInvalid = rowIssues.some((msg) => !msg.includes('Missing'));

          return (
            <div
              key={stu.id}
              className={`p-3.5 space-y-3 text-xs ${
                hasInvalid ? 'bg-red-50/60' : rowIssues.length > 0 ? 'bg-amber-50/40' : 'bg-white'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 truncate">{stu.fullName}</p>
                  <p className="font-mono text-[11px] text-slate-500">
                    {stu.admissionNo}
                    {!isOlevel && combo?.code ? ` · ${combo.code}` : ''}
                  </p>
                </div>
                <select
                  disabled={readOnly}
                  value={isExempt ? 'exempt' : isMissed ? 'missed' : 'normal'}
                  onChange={(e) => {
                    const v = e.target.value;
                    onUpdateEntry(stu.id, {
                      exempted: v === 'exempt',
                      missed: v === 'missed',
                    });
                  }}
                  aria-label={`Attendance for ${stu.fullName}`}
                  className="rounded border border-slate-300 bg-white px-2 py-1.5 text-[11px] text-slate-700 disabled:bg-slate-100 min-h-[36px] shrink-0"
                >
                  <option value="normal">Sat Exam</option>
                  <option value="missed">Did Not Sit</option>
                  <option value="exempt">Exempted</option>
                </select>
              </div>

              {rowIssues.length > 0 && (
                <p
                  className={`text-[11px] font-medium ${hasInvalid ? 'text-red-700' : 'text-amber-800'}`}
                >
                  {rowIssues[0]}
                </p>
              )}

              {isCustomSelected ? (
                <>
                  {(() => {
                    const val = entry.custom?.[selectedAssessment] ?? '';
                    const num = Number(val);
                    const bad =
                      val.trim() !== '' &&
                      (!Number.isFinite(num) || num < 0 || num > activeCustomMax);
                    return (
                      <label className="block">
                        <span className="block text-[11px] font-medium text-slate-600 mb-1">
                          {selectedAssessment} (/{activeCustomMax})
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          data-score-col={`m-custom-${selectedAssessment}`}
                          data-score-row={rowIdx}
                          onKeyDown={(e) =>
                            onScoreKeyDown(e, `m-custom-${selectedAssessment}`, rowIdx)
                          }
                          disabled={readOnly || isExempt || isMissed}
                          value={isExempt || isMissed ? '' : val}
                          placeholder={`0–${activeCustomMax}`}
                          onChange={(e) =>
                            onUpdateCustomMark(stu.id, selectedAssessment, e.target.value)
                          }
                          className={`w-full min-h-[42px] rounded border px-2.5 py-2 text-center font-mono tabular-nums text-xs focus:outline-none ${
                            bad
                              ? 'border-red-500 bg-red-50 text-red-900'
                              : 'border-slate-300 bg-white text-slate-900 focus:border-blue-800'
                          } disabled:bg-slate-100 disabled:text-slate-400`}
                        />
                      </label>
                    );
                  })()}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-slate-50 border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] tabular-nums">
                    <span>
                      Score: <strong>{finalDisplay}</strong>
                    </span>
                    <span>
                      Grade: <strong>{gradeDisplay}</strong>
                    </span>
                    <span>{descriptorDisplay}</span>
                  </div>
                </>
              ) : isOlevel ? (
                <>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(['u1', 'u2', 'u3'] as const).map((field) => {
                      if (field === 'u1' && !showOlevelU1) return null;
                      if (field === 'u2' && !showOlevelU2) return null;
                      if (field === 'u3' && !showOlevelU3) return null;
                      const val = entry[field] ?? '';
                      const num = Number(val);
                      const bad =
                        val.trim() !== '' &&
                        (!Number.isFinite(num) || num < 0 || num > cbc.aoiMaxMark);
                      const label =
                        field === 'u1'
                          ? isSingleAoi
                            ? `Classwork (/${cbc.aoiMaxMark})`
                            : `U1 (/${cbc.aoiMaxMark})`
                          : `${field.toUpperCase()} (/${cbc.aoiMaxMark})`;
                      return (
                        <label key={field} className="block">
                          <span className="block text-[11px] font-medium text-slate-600 mb-1">
                            {label}
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            data-score-col={`m-${field}`}
                            data-score-row={rowIdx}
                            onKeyDown={(e) => onScoreKeyDown(e, `m-${field}`, rowIdx)}
                            disabled={readOnly || isExempt || isMissed}
                            value={isExempt || isMissed ? '' : val}
                            placeholder={`0–${cbc.aoiMaxMark}`}
                            onChange={(e) => onUpdateEntry(stu.id, { [field]: e.target.value })}
                            className={`w-full min-h-[42px] rounded border px-2.5 py-2 text-center font-mono tabular-nums text-xs focus:outline-none ${
                              bad
                                ? 'border-red-500 bg-red-50 text-red-900'
                                : 'border-slate-300 bg-white text-slate-900 focus:border-blue-800'
                            } disabled:bg-slate-100 disabled:text-slate-400`}
                          />
                        </label>
                      );
                    })}

                    {showOlevelEot && (
                      <label className="block">
                        <span className="block text-[11px] font-medium text-slate-600 mb-1">
                          EoT Exam (/{cbc.eotMaxMark})
                        </span>
                        {(() => {
                          const val = entry.eot ?? '';
                          const num = Number(val);
                          const bad =
                            val.trim() !== '' &&
                            (!Number.isFinite(num) || num < 0 || num > cbc.eotMaxMark);
                          return (
                            <input
                              type="text"
                              inputMode="decimal"
                              data-score-col="m-eot"
                              data-score-row={rowIdx}
                              onKeyDown={(e) => onScoreKeyDown(e, 'm-eot', rowIdx)}
                              disabled={readOnly || isExempt || isMissed}
                              value={isExempt || isMissed ? '' : val}
                              placeholder={`0–${cbc.eotMaxMark}`}
                              onChange={(e) => onUpdateEntry(stu.id, { eot: e.target.value })}
                              className={`w-full min-h-[42px] rounded border px-2.5 py-2 text-center font-mono tabular-nums text-xs focus:outline-none ${
                                bad
                                  ? 'border-red-500 bg-red-50 text-red-900'
                                  : 'border-slate-300 bg-white text-slate-900 focus:border-blue-800'
                              } disabled:bg-slate-100 disabled:text-slate-400`}
                            />
                          );
                        })()}
                      </label>
                    )}

                    {selectedAssessment === 'all' &&
                      availableCustomAssessments.map((c) => {
                        const val = entry.custom?.[c.name] ?? '';
                        const num = Number(val);
                        const bad =
                          val.trim() !== '' &&
                          (!Number.isFinite(num) || num < 0 || num > c.maxMarks);
                        return (
                          <label key={c.name} className="block">
                            <span className="block text-[11px] font-medium text-slate-600 mb-1">
                              {c.name} (/{c.maxMarks})
                            </span>
                            <input
                              type="text"
                              inputMode="decimal"
                              data-score-col={`m-custom-${c.name}`}
                              data-score-row={rowIdx}
                              onKeyDown={(e) => onScoreKeyDown(e, `m-custom-${c.name}`, rowIdx)}
                              disabled={readOnly || isExempt || isMissed}
                              value={isExempt || isMissed ? '' : val}
                              placeholder={`0–${c.maxMarks}`}
                              onChange={(e) => onUpdateCustomMark(stu.id, c.name, e.target.value)}
                              className={`w-full min-h-[42px] rounded border px-2.5 py-2 text-center font-mono tabular-nums text-xs focus:outline-none ${
                                bad
                                  ? 'border-red-500 bg-red-50 text-red-900'
                                  : 'border-slate-300 bg-white text-slate-900 focus:border-blue-800'
                              } disabled:bg-slate-100 disabled:text-slate-400`}
                            />
                          </label>
                        );
                      })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-slate-50 border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] tabular-nums">
                    <span>
                      AoI: <strong>{aoi20Display}</strong>
                    </span>
                    <span>
                      EoT: <strong>{eot80Display}</strong>
                    </span>
                    <span>
                      Final: <strong>{finalDisplay}</strong>
                    </span>
                    <span>
                      ID: <strong>{idDisplay}</strong>
                    </span>
                    <span>
                      Grade: <strong>{gradeDisplay}</strong>
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(['u1', 'u2', 'u3'] as const).map((field) => {
                      const visible =
                        (field === 'u1' && showAlevelU1) ||
                        (field === 'u2' && showAlevelU2) ||
                        (field === 'u3' && showAlevelU3);
                      if (!visible) return null;
                      const val = entry[field] ?? '';
                      const num = Number(val);
                      const bad =
                        val.trim() !== '' &&
                        (!Number.isFinite(num) || num < 0 || num > activeSubject.maxMarks);
                      return (
                        <label key={field} className="block">
                          <span className="block text-[11px] font-medium text-slate-600 mb-1">
                            {field.toUpperCase()} (/{activeSubject.maxMarks})
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            data-score-col={`m-${field}`}
                            data-score-row={rowIdx}
                            onKeyDown={(e) => onScoreKeyDown(e, `m-${field}`, rowIdx)}
                            disabled={readOnly || isExempt || isMissed}
                            value={isExempt || isMissed ? '' : val}
                            placeholder={`0–${activeSubject.maxMarks}`}
                            onChange={(e) => onUpdateEntry(stu.id, { [field]: e.target.value })}
                            className={`w-full min-h-[42px] rounded border px-2.5 py-2 text-center font-mono tabular-nums text-xs focus:outline-none ${
                              bad
                                ? 'border-red-500 bg-red-50 text-red-900'
                                : 'border-slate-300 bg-white text-slate-900 focus:border-blue-800'
                            } disabled:bg-slate-100 disabled:text-slate-400`}
                          />
                        </label>
                      );
                    })}

                    {showAlevelEot && (
                      <label className="block">
                        <span className="block text-[11px] font-medium text-slate-600 mb-1">
                          EoT Mark (/{activeSubject.maxMarks})
                        </span>
                        {(() => {
                          const val = entry.mark ?? entry.eot ?? '';
                          const num = Number(val);
                          const bad =
                            val.trim() !== '' &&
                            (!Number.isFinite(num) || num < 0 || num > activeSubject.maxMarks);
                          return (
                            <input
                              type="text"
                              inputMode="decimal"
                              data-score-col="m-eot"
                              data-score-row={rowIdx}
                              onKeyDown={(e) => onScoreKeyDown(e, 'm-eot', rowIdx)}
                              disabled={readOnly || isExempt || isMissed}
                              value={isExempt || isMissed ? '' : val}
                              placeholder={`0–${activeSubject.maxMarks}`}
                              onChange={(e) =>
                                onUpdateEntry(stu.id, {
                                  mark: e.target.value,
                                  eot: e.target.value,
                                })
                              }
                              className={`w-full min-h-[42px] rounded border px-2.5 py-2 text-center font-mono tabular-nums text-xs focus:outline-none ${
                                bad
                                  ? 'border-red-500 bg-red-50 text-red-900'
                                  : 'border-slate-300 bg-white text-slate-900 focus:border-blue-800'
                              } disabled:bg-slate-100 disabled:text-slate-400`}
                            />
                          );
                        })()}
                      </label>
                    )}

                    {selectedAssessment === 'all' &&
                      availableCustomAssessments.map((c) => {
                        const val = entry.custom?.[c.name] ?? '';
                        const num = Number(val);
                        const bad =
                          val.trim() !== '' &&
                          (!Number.isFinite(num) || num < 0 || num > c.maxMarks);
                        return (
                          <label key={c.name} className="block">
                            <span className="block text-[11px] font-medium text-slate-600 mb-1">
                              {c.name} (/{c.maxMarks})
                            </span>
                            <input
                              type="text"
                              inputMode="decimal"
                              data-score-col={`m-custom-${c.name}`}
                              data-score-row={rowIdx}
                              onKeyDown={(e) => onScoreKeyDown(e, `m-custom-${c.name}`, rowIdx)}
                              disabled={readOnly || isExempt || isMissed}
                              value={isExempt || isMissed ? '' : val}
                              placeholder={`0–${c.maxMarks}`}
                              onChange={(e) => onUpdateCustomMark(stu.id, c.name, e.target.value)}
                              className={`w-full min-h-[42px] rounded border px-2.5 py-2 text-center font-mono tabular-nums text-xs focus:outline-none ${
                                bad
                                  ? 'border-red-500 bg-red-50 text-red-900'
                                  : 'border-slate-300 bg-white text-slate-900 focus:border-blue-800'
                              } disabled:bg-slate-100 disabled:text-slate-400`}
                            />
                          </label>
                        );
                      })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-[11px]">
                    <span className="font-mono">
                      Grade: <strong>{gradeDisplay}</strong>
                    </span>
                    <span className="font-mono tabular-nums">
                      Points: <strong>{pointsDisplay}</strong>
                    </span>
                    <span className="text-slate-600">{descriptorDisplay}</span>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
              <th className="py-2.5 px-3">Adm No.</th>
              <th className="py-2.5 px-3">Student Name</th>
              {!isOlevel && <th className="py-2.5 px-3">Comb.</th>}
              {isCustomSelected ? (
                <>
                  <th className="py-2.5 px-3 text-center">
                    {selectedAssessment} (/{activeCustomMax})
                  </th>
                  <th className="py-2.5 px-3 text-right">%</th>
                  <th className="py-2.5 px-3 text-center">Grade</th>
                </>
              ) : isOlevel ? (
                <>
                  {showOlevelU1 && (
                    <th className="py-2.5 px-2 text-center">
                      {isSingleAoi ? `Classwork (/${cbc.aoiMaxMark})` : `U1 (/${cbc.aoiMaxMark})`}
                    </th>
                  )}
                  {showOlevelU2 && (
                    <th className="py-2.5 px-2 text-center">U2 (/{cbc.aoiMaxMark})</th>
                  )}
                  {showOlevelU3 && (
                    <th className="py-2.5 px-2 text-center">U3 (/{cbc.aoiMaxMark})</th>
                  )}
                  <th className="py-2.5 px-2 text-right">AoI ({cbc.formativeWeight}%)</th>
                  {showOlevelEot && (
                    <th className="py-2.5 px-2 text-center">EoT Exam (/{cbc.eotMaxMark})</th>
                  )}
                  <th className="py-2.5 px-2 text-right">EoT ({cbc.summativeWeight}%)</th>
                  {selectedAssessment === 'all' &&
                    availableCustomAssessments.map((c) => (
                      <th key={c.name} className="py-2.5 px-2 text-center">
                        {c.name} (/{c.maxMarks})
                      </th>
                    ))}
                  <th className="py-2.5 px-3 text-right">Final</th>
                  <th className="py-2.5 px-2 text-center">ID</th>
                  <th className="py-2.5 px-2 text-center">Grade</th>
                </>
              ) : (
                <>
                  {showAlevelU1 && (
                    <th className="py-2.5 px-2 text-center">U1 (/{activeSubject.maxMarks})</th>
                  )}
                  {showAlevelU2 && (
                    <th className="py-2.5 px-2 text-center">U2 (/{activeSubject.maxMarks})</th>
                  )}
                  {showAlevelU3 && (
                    <th className="py-2.5 px-2 text-center">U3 (/{activeSubject.maxMarks})</th>
                  )}
                  {showAlevelEot && (
                    <th className="py-2.5 px-3 text-center">
                      EoT Mark (/{activeSubject.maxMarks})
                    </th>
                  )}
                  {selectedAssessment === 'all' &&
                    availableCustomAssessments.map((c) => (
                      <th key={c.name} className="py-2.5 px-2 text-center">
                        {c.name} (/{c.maxMarks})
                      </th>
                    ))}
                  <th className="py-2.5 px-3 text-center">Grade</th>
                  <th className="py-2.5 px-3 text-center">Points</th>
                  <th className="py-2.5 px-3">Descriptor</th>
                </>
              )}
              <th className="py-2.5 px-3 text-center">Attendance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {classStudents.map((stu, rowIdx) => {
              const entry = currentEntries[stu.id] ?? {};
              const rowIssues = scopedIssuesByStudent.get(stu.id) ?? [];
              const combo = stu.combinationId ? comboMap.get(stu.combinationId) : undefined;
              const display = computeStudentRowDisplay({
                entry,
                isOlevel,
                isSingleAoi,
                isNcdc2026Exam,
                ncdcConfig,
                isCustomSelected,
                selectedAssessment,
                activeCustomMax,
                activeClassLevel: activeClass.level,
                activeSubject,
                cbc,
                aPolicy,
                scale,
              });
              const {
                isExempt,
                isMissed,
                finalDisplay,
                gradeDisplay,
                descriptorDisplay,
                aoi20Display,
                eot80Display,
                idDisplay,
                pointsDisplay,
              } = display;
              const hasInvalid = rowIssues.some((msg) => !msg.includes('Missing'));

              return (
                <tr
                  key={stu.id}
                  className={
                    hasInvalid
                      ? 'bg-red-50/60'
                      : rowIssues.length > 0
                        ? 'bg-amber-50/40'
                        : 'hover:bg-slate-50/60'
                  }
                >
                  <td className="py-2 px-3 font-mono font-medium tabular-nums text-slate-700 whitespace-nowrap">
                    {stu.admissionNo}
                  </td>
                  <td className="py-2 px-3 font-medium text-slate-900 whitespace-nowrap">
                    <div>{stu.fullName}</div>
                    {rowIssues.length > 0 && (
                      <div className="text-[10px] text-amber-800 font-normal">{rowIssues[0]}</div>
                    )}
                  </td>
                  {!isOlevel && (
                    <td className="py-2 px-3 font-mono text-slate-500">{combo?.code ?? '—'}</td>
                  )}

                  {isCustomSelected ? (
                    <>
                      <td className="py-1.5 px-3 text-center">
                        {(() => {
                          const val = entry.custom?.[selectedAssessment] ?? '';
                          const num = Number(val);
                          const bad =
                            val.trim() !== '' &&
                            (!Number.isFinite(num) || num < 0 || num > activeCustomMax);
                          return (
                            <input
                              type="text"
                              inputMode="decimal"
                              data-score-col={`d-custom-${selectedAssessment}`}
                              data-score-row={rowIdx}
                              onKeyDown={(e) =>
                                onScoreKeyDown(e, `d-custom-${selectedAssessment}`, rowIdx)
                              }
                              disabled={readOnly || isExempt || isMissed}
                              value={isExempt || isMissed ? '' : val}
                              placeholder={`0–${activeCustomMax}`}
                              onChange={(e) =>
                                onUpdateCustomMark(stu.id, selectedAssessment, e.target.value)
                              }
                              className={`w-24 rounded border px-2 py-1 text-center font-mono tabular-nums text-xs focus:outline-none ${
                                bad
                                  ? 'border-red-500 bg-red-50 text-red-900'
                                  : 'border-slate-300 bg-white text-slate-900 focus:border-blue-800'
                              } disabled:bg-slate-100 disabled:text-slate-400`}
                            />
                          );
                        })()}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums text-slate-800">
                        {finalDisplay}
                      </td>
                      <td className="py-2 px-3 text-center font-mono font-bold text-slate-900">
                        {gradeDisplay}
                      </td>
                    </>
                  ) : isOlevel ? (
                    <>
                      {(['u1', 'u2', 'u3'] as const).map((field) => {
                        if (field === 'u1' && !showOlevelU1) return null;
                        if (field === 'u2' && !showOlevelU2) return null;
                        if (field === 'u3' && !showOlevelU3) return null;
                        const val = entry[field] ?? '';
                        const num = Number(val);
                        const bad =
                          val.trim() !== '' &&
                          (!Number.isFinite(num) || num < 0 || num > cbc.aoiMaxMark);
                        return (
                          <td key={field} className="py-1.5 px-1.5 text-center">
                            <input
                              type="text"
                              inputMode="decimal"
                              data-score-col={`d-${field}`}
                              data-score-row={rowIdx}
                              onKeyDown={(e) => onScoreKeyDown(e, `d-${field}`, rowIdx)}
                              disabled={readOnly || isExempt || isMissed}
                              value={isExempt || isMissed ? '' : val}
                              placeholder={`0–${cbc.aoiMaxMark}`}
                              onChange={(e) => onUpdateEntry(stu.id, { [field]: e.target.value })}
                              className={`w-16 rounded border px-1.5 py-1 text-center font-mono tabular-nums text-xs focus:outline-none ${
                                bad
                                  ? 'border-red-500 bg-red-50 text-red-900'
                                  : 'border-slate-300 bg-white text-slate-900 focus:border-blue-800'
                              } disabled:bg-slate-100 disabled:text-slate-400`}
                            />
                          </td>
                        );
                      })}

                      <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700">
                        {aoi20Display}
                      </td>

                      {showOlevelEot && (
                        <td className="py-1.5 px-1.5 text-center">
                          {(() => {
                            const val = entry.eot ?? '';
                            const num = Number(val);
                            const bad =
                              val.trim() !== '' &&
                              (!Number.isFinite(num) || num < 0 || num > cbc.eotMaxMark);
                            return (
                              <input
                                type="text"
                                inputMode="decimal"
                                data-score-col="d-eot"
                                data-score-row={rowIdx}
                                onKeyDown={(e) => onScoreKeyDown(e, 'd-eot', rowIdx)}
                                disabled={readOnly || isExempt || isMissed}
                                value={isExempt || isMissed ? '' : val}
                                placeholder={`0–${cbc.eotMaxMark}`}
                                onChange={(e) => onUpdateEntry(stu.id, { eot: e.target.value })}
                                className={`w-16 rounded border px-1.5 py-1 text-center font-mono tabular-nums text-xs focus:outline-none ${
                                  bad
                                    ? 'border-red-500 bg-red-50 text-red-900'
                                    : 'border-slate-300 bg-white text-slate-900 focus:border-blue-800'
                                } disabled:bg-slate-100 disabled:text-slate-400`}
                              />
                            );
                          })()}
                        </td>
                      )}

                      <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700">
                        {eot80Display}
                      </td>

                      {selectedAssessment === 'all' &&
                        availableCustomAssessments.map((c) => {
                          const val = entry.custom?.[c.name] ?? '';
                          const num = Number(val);
                          const bad =
                            val.trim() !== '' &&
                            (!Number.isFinite(num) || num < 0 || num > c.maxMarks);
                          return (
                            <td key={c.name} className="py-1.5 px-1.5 text-center">
                              <input
                                type="text"
                                inputMode="decimal"
                                data-score-col={`d-custom-${c.name}`}
                                data-score-row={rowIdx}
                                onKeyDown={(e) => onScoreKeyDown(e, `d-custom-${c.name}`, rowIdx)}
                                disabled={readOnly || isExempt || isMissed}
                                value={isExempt || isMissed ? '' : val}
                                placeholder={`0–${c.maxMarks}`}
                                onChange={(e) => onUpdateCustomMark(stu.id, c.name, e.target.value)}
                                className={`w-16 rounded border px-1.5 py-1 text-center font-mono tabular-nums text-xs focus:outline-none ${
                                  bad
                                    ? 'border-red-500 bg-red-50 text-red-900'
                                    : 'border-slate-300 bg-white text-slate-900 focus:border-blue-800'
                                } disabled:bg-slate-100 disabled:text-slate-400`}
                              />
                            </td>
                          );
                        })}

                      <td className="py-2 px-3 text-right font-mono font-bold tabular-nums text-slate-900">
                        {finalDisplay}
                      </td>
                      <td className="py-2 px-2 text-center font-mono text-slate-700">
                        {idDisplay}
                      </td>
                      <td className="py-2 px-2 text-center font-mono font-bold text-slate-900">
                        {gradeDisplay}
                      </td>
                    </>
                  ) : (
                    <>
                      {(['u1', 'u2', 'u3'] as const).map((field) => {
                        const visible =
                          (field === 'u1' && showAlevelU1) ||
                          (field === 'u2' && showAlevelU2) ||
                          (field === 'u3' && showAlevelU3);
                        if (!visible) return null;
                        const val = entry[field] ?? '';
                        const num = Number(val);
                        const bad =
                          val.trim() !== '' &&
                          (!Number.isFinite(num) || num < 0 || num > activeSubject.maxMarks);
                        return (
                          <td key={field} className="py-1.5 px-3 text-center">
                            <input
                              type="text"
                              inputMode="decimal"
                              data-score-col={`d-${field}`}
                              data-score-row={rowIdx}
                              onKeyDown={(e) => onScoreKeyDown(e, `d-${field}`, rowIdx)}
                              disabled={readOnly || isExempt || isMissed}
                              value={isExempt || isMissed ? '' : val}
                              placeholder={`0–${activeSubject.maxMarks}`}
                              onChange={(e) => onUpdateEntry(stu.id, { [field]: e.target.value })}
                              className={`w-20 rounded border px-2 py-1 text-center font-mono tabular-nums text-xs focus:outline-none ${
                                bad
                                  ? 'border-red-500 bg-red-50 text-red-900'
                                  : 'border-slate-300 bg-white text-slate-900 focus:border-blue-800'
                              } disabled:bg-slate-100 disabled:text-slate-400`}
                            />
                          </td>
                        );
                      })}

                      {showAlevelEot && (
                        <td className="py-1.5 px-3 text-center">
                          {(() => {
                            const val = entry.mark ?? entry.eot ?? '';
                            const num = Number(val);
                            const bad =
                              val.trim() !== '' &&
                              (!Number.isFinite(num) || num < 0 || num > activeSubject.maxMarks);
                            return (
                              <input
                                type="text"
                                inputMode="decimal"
                                data-score-col="d-eot"
                                data-score-row={rowIdx}
                                onKeyDown={(e) => onScoreKeyDown(e, 'd-eot', rowIdx)}
                                disabled={readOnly || isExempt || isMissed}
                                value={isExempt || isMissed ? '' : val}
                                placeholder={`0–${activeSubject.maxMarks}`}
                                onChange={(e) =>
                                  onUpdateEntry(stu.id, {
                                    mark: e.target.value,
                                    eot: e.target.value,
                                  })
                                }
                                className={`w-20 rounded border px-2 py-1 text-center font-mono tabular-nums text-xs focus:outline-none ${
                                  bad
                                    ? 'border-red-500 bg-red-50 text-red-900'
                                    : 'border-slate-300 bg-white text-slate-900 focus:border-blue-800'
                                } disabled:bg-slate-100 disabled:text-slate-400`}
                              />
                            );
                          })()}
                        </td>
                      )}

                      {selectedAssessment === 'all' &&
                        availableCustomAssessments.map((c) => {
                          const val = entry.custom?.[c.name] ?? '';
                          const num = Number(val);
                          const bad =
                            val.trim() !== '' &&
                            (!Number.isFinite(num) || num < 0 || num > c.maxMarks);
                          return (
                            <td key={c.name} className="py-1.5 px-2 text-center">
                              <input
                                type="text"
                                inputMode="decimal"
                                data-score-col={`d-custom-${c.name}`}
                                data-score-row={rowIdx}
                                onKeyDown={(e) => onScoreKeyDown(e, `d-custom-${c.name}`, rowIdx)}
                                disabled={readOnly || isExempt || isMissed}
                                value={isExempt || isMissed ? '' : val}
                                placeholder={`0–${c.maxMarks}`}
                                onChange={(e) => onUpdateCustomMark(stu.id, c.name, e.target.value)}
                                className={`w-20 rounded border px-2 py-1 text-center font-mono tabular-nums text-xs focus:outline-none ${
                                  bad
                                    ? 'border-red-500 bg-red-50 text-red-900'
                                    : 'border-slate-300 bg-white text-slate-900 focus:border-blue-800'
                                } disabled:bg-slate-100 disabled:text-slate-400`}
                              />
                            </td>
                          );
                        })}

                      <td className="py-2 px-3 text-center font-mono font-bold text-slate-900">
                        {gradeDisplay}
                      </td>
                      <td className="py-2 px-3 text-center font-mono tabular-nums text-slate-800">
                        {pointsDisplay}
                      </td>
                      <td className="py-2 px-3 text-slate-600">{descriptorDisplay}</td>
                    </>
                  )}

                  <td className="py-2 px-3 text-center whitespace-nowrap">
                    <select
                      disabled={readOnly}
                      value={isExempt ? 'exempt' : isMissed ? 'missed' : 'normal'}
                      onChange={(e) => {
                        const v = e.target.value;
                        onUpdateEntry(stu.id, {
                          exempted: v === 'exempt',
                          missed: v === 'missed',
                        });
                      }}
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-700 disabled:bg-slate-100"
                    >
                      <option value="normal">Sat Exam</option>
                      <option value="missed">Did Not Sit</option>
                      <option value="exempt">Exempted</option>
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
