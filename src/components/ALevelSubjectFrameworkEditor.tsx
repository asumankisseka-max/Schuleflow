import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import type {
  ALevelConstructItemConfig,
  ALevelLevelBand,
  ALevelNcdc2026Config,
  ALevelSubjectConstructConfig,
  ALevelSubjectFrameworkConfig,
} from '../types';
import {
  computeNcdcScoreBands,
  DEFAULT_ALEVEL_SUBJECT_FRAMEWORKS,
  getSubjectFramework,
} from '../utils/alevelNcdc';

interface ALevelSubjectFrameworkEditorProps {
  subjectKey: string;
  subjectName: string;
  ncdcConfig: ALevelNcdc2026Config;
  levelBands: ALevelLevelBand[];
  onChange: (updated: ALevelSubjectFrameworkConfig) => void;
}

export function ALevelSubjectFrameworkEditor({
  subjectKey,
  subjectName,
  ncdcConfig,
  levelBands,
  onChange,
}: ALevelSubjectFrameworkEditorProps) {
  const normalizedKey = subjectKey.trim().toUpperCase() || 'CUSTOM';
  const framework = getSubjectFramework(
    { id: normalizedKey, code: normalizedKey, name: subjectName },
    ncdcConfig
  );
  const hasBuiltInDefault = Boolean(DEFAULT_ALEVEL_SUBJECT_FRAMEWORKS[normalizedKey]);

  const updatePapers = (nextPapers: string[]) => {
    onChange({
      ...framework,
      subjectKey: normalizedKey,
      papers: nextPapers.length > 0 ? nextPapers : ['Paper 1'],
    });
  };

  const updateConstruct = (
    constructId: string,
    updater: (c: ALevelSubjectConstructConfig) => ALevelSubjectConstructConfig
  ) => {
    onChange({
      ...framework,
      subjectKey: normalizedKey,
      constructs: framework.constructs.map((c) => (c.id === constructId ? updater(c) : c)),
    });
  };

  const addConstruct = () => {
    const nextIdx = framework.constructs.length + 1;
    const defaultPaper = framework.papers[0] || 'Paper 1';
    const newConstruct: ALevelSubjectConstructConfig = {
      id: `${normalizedKey.toLowerCase()}-c${nextIdx}-${Date.now().toString(36).slice(-3)}`,
      code: `C${nextIdx}`,
      title: `Construct ${nextIdx}`,
      paper: defaultPaper,
      items: [
        {
          id: `${normalizedKey.toLowerCase()}-c${nextIdx}-i1-${Date.now().toString(36).slice(-3)}`,
          label: `Item ${nextIdx}`,
          paper: defaultPaper,
          basesCount: 5,
        },
      ],
      descriptors: Object.fromEntries(
        levelBands.map((b) => [b.id, b.defaultDescriptor || `${b.name} competency.`])
      ),
    };
    onChange({
      ...framework,
      subjectKey: normalizedKey,
      constructs: [...framework.constructs, newConstruct],
    });
  };

  const removeConstruct = (constructId: string) => {
    if (framework.constructs.length <= 1) return;
    onChange({
      ...framework,
      subjectKey: normalizedKey,
      constructs: framework.constructs.filter((c) => c.id !== constructId),
    });
  };

  const addItemToConstruct = (constructId: string) => {
    updateConstruct(constructId, (c) => {
      const nextNum = c.items.length + 1;
      const newItem: ALevelConstructItemConfig = {
        id: `${c.id}-i${nextNum}-${Date.now().toString(36).slice(-3)}`,
        label: `Item ${nextNum}`,
        paper: c.paper || framework.papers[0] || 'Paper 1',
        basesCount: 5,
      };
      return { ...c, items: [...c.items, newItem] };
    });
  };

  const removeItemFromConstruct = (constructId: string, itemId: string) => {
    updateConstruct(constructId, (c) => {
      if (c.items.length <= 1) return c;
      return { ...c, items: c.items.filter((it) => it.id !== itemId) };
    });
  };

  const resetToBuiltIn = () => {
    const builtIn = DEFAULT_ALEVEL_SUBJECT_FRAMEWORKS[normalizedKey];
    if (builtIn) {
      onChange(JSON.parse(JSON.stringify(builtIn)) as ALevelSubjectFrameworkConfig);
    } else {
      onChange(
        getSubjectFramework(
          { id: normalizedKey, code: normalizedKey, name: subjectName },
          { ...ncdcConfig, subjectFrameworks: {} }
        )
      );
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
        <div>
          <p className="text-xs font-semibold text-slate-900">
            {subjectName} ({normalizedKey}) · {framework.constructs.length} constructs ·{' '}
            {framework.papers.length} paper{framework.papers.length === 1 ? '' : 's'}
          </p>
          <p className="text-[11px] text-slate-500">
            Each construct aggregates the bases and scores of its assessment items before applying
            band thresholds.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={resetToBuiltIn}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3 w-3" />
            <span>{hasBuiltInDefault ? 'Reset NCDC Subject Default' : 'Reset Structure'}</span>
          </button>
          <button
            type="button"
            onClick={addConstruct}
            className="inline-flex items-center gap-1 rounded bg-blue-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-950"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Construct</span>
          </button>
        </div>
      </div>

      {/* Papers per Subject */}
      <div className="rounded border border-slate-200 bg-slate-50/70 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-semibold text-slate-700">Subject Papers</label>
          <button
            type="button"
            onClick={() =>
              updatePapers([...framework.papers, `Paper ${framework.papers.length + 1}`])
            }
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3 w-3" />
            <span>Add Paper</span>
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {framework.papers.map((paperName, pIdx) => (
            <div key={pIdx} className="flex items-center gap-1.5">
              <input
                type="text"
                value={paperName}
                onChange={(e) => {
                  const next = [...framework.papers];
                  next[pIdx] = e.target.value;
                  updatePapers(next);
                }}
                className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                placeholder={`Paper ${pIdx + 1}`}
              />
              {framework.papers.length > 1 && (
                <button
                  type="button"
                  onClick={() => updatePapers(framework.papers.filter((_, idx) => idx !== pIdx))}
                  className="rounded border border-slate-200 bg-white p-1.5 text-slate-400 hover:text-red-700 hover:border-red-200"
                  title="Remove paper"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Constructs & Items & Descriptors */}
      <div className="space-y-3">
        {framework.constructs.map((construct) => {
          const totalConstructBases = construct.items.reduce(
            (acc, it) => acc + Math.max(1, it.basesCount),
            0
          );
          const constructBands = computeNcdcScoreBands(
            totalConstructBases,
            levelBands,
            ncdcConfig.basisMinScore,
            ncdcConfig.basisMaxScore
          );

          return (
            <div
              key={construct.id}
              className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Code</label>
                  <input
                    type="text"
                    value={construct.code}
                    onChange={(e) =>
                      updateConstruct(construct.id, (c) => ({ ...c, code: e.target.value }))
                    }
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs font-semibold"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Construct Title
                  </label>
                  <input
                    type="text"
                    value={construct.title}
                    onChange={(e) =>
                      updateConstruct(construct.id, (c) => ({ ...c, title: e.target.value }))
                    }
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Primary Paper
                  </label>
                  <select
                    value={construct.paper || framework.papers[0] || ''}
                    onChange={(e) =>
                      updateConstruct(construct.id, (c) => ({ ...c, paper: e.target.value }))
                    }
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    {framework.papers.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-1 flex justify-end">
                  {framework.constructs.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeConstruct(construct.id)}
                      className="rounded border border-slate-200 p-1.5 text-slate-400 hover:text-red-700 hover:border-red-200"
                      title="Remove construct"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Items for this construct */}
              <div className="rounded border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-700">
                    Assessment Items (Total Bases N ={' '}
                    <span className="font-mono tabular-nums">{totalConstructBases}</span>)
                  </span>
                  <button
                    type="button"
                    onClick={() => addItemToConstruct(construct.id)}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Add Item</span>
                  </button>
                </div>

                <div className="space-y-1.5">
                  {construct.items.map((item) => (
                    <div
                      key={item.id}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                    >
                      <div className="sm:col-span-5">
                        <input
                          type="text"
                          value={item.label}
                          onChange={(e) =>
                            updateConstruct(construct.id, (c) => ({
                              ...c,
                              items: c.items.map((it) =>
                                it.id === item.id ? { ...it, label: e.target.value } : it
                              ),
                            }))
                          }
                          placeholder="Item label"
                          className="w-full rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <select
                          value={item.paper || construct.paper || framework.papers[0] || ''}
                          onChange={(e) =>
                            updateConstruct(construct.id, (c) => ({
                              ...c,
                              items: c.items.map((it) =>
                                it.id === item.id ? { ...it, paper: e.target.value } : it
                              ),
                            }))
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        >
                          {framework.papers.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-2 flex items-center gap-1.5">
                        <label className="text-[11px] text-slate-500 shrink-0">Bases:</label>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={item.basesCount}
                          onChange={(e) =>
                            updateConstruct(construct.id, (c) => ({
                              ...c,
                              items: c.items.map((it) =>
                                it.id === item.id
                                  ? {
                                      ...it,
                                      basesCount: Math.max(
                                        1,
                                        Math.min(20, Number(e.target.value) || 1)
                                      ),
                                    }
                                  : it
                              ),
                            }))
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        {construct.items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeItemFromConstruct(construct.id, item.id)}
                            className="rounded border border-slate-200 bg-white p-1 text-slate-400 hover:text-red-700"
                            title="Remove item"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Computed construct band preview */}
                <p className="text-[11px] text-slate-600 font-mono tabular-nums pt-1">
                  Construct score bands (N={totalConstructBases}):{' '}
                  {constructBands
                    .map((b) => `${b.levelName} ${b.minScore}–${b.maxScore}`)
                    .join(' · ')}
                </p>
              </div>

              {/* Descriptors per level */}
              <details className="rounded border border-slate-200 bg-white">
                <summary className="cursor-pointer px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
                  Construct Level Descriptors (NCDC Subject Guidelines)
                </summary>
                <div className="p-3 pt-2 border-t border-slate-100 space-y-2">
                  {levelBands.map((band) => (
                    <div
                      key={band.id}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                    >
                      <span className="sm:col-span-3 text-[11px] font-semibold text-slate-700">
                        {band.name} (Wt {band.weight})
                      </span>
                      <input
                        type="text"
                        value={
                          construct.descriptors[band.id] ??
                          construct.descriptors[band.name.toLowerCase()] ??
                          ''
                        }
                        onChange={(e) =>
                          updateConstruct(construct.id, (c) => ({
                            ...c,
                            descriptors: {
                              ...c.descriptors,
                              [band.id]: e.target.value,
                            },
                          }))
                        }
                        placeholder={band.defaultDescriptor || `Descriptor for ${band.name}`}
                        className="sm:col-span-9 rounded border border-slate-300 px-2.5 py-1 text-xs"
                      />
                    </div>
                  ))}
                </div>
              </details>
            </div>
          );
        })}
      </div>
    </div>
  );
}
