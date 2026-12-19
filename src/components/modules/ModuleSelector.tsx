import { Check, Lock } from 'lucide-react';
import {
  getModuleDependencies,
  getModuleDependents,
  MODULE_MAP,
  MODULE_REGISTRY,
  type ModuleKey,
} from '../../modules/registry';

interface ModuleSelectorProps {
  selected: ModuleKey[];
  onChange: (next: ModuleKey[]) => void;
  disabledKeys?: Set<ModuleKey>;
  showCore?: boolean;
  compact?: boolean;
}

export function ModuleSelector({
  selected,
  onChange,
  disabledKeys,
  showCore = true,
  compact = false,
}: ModuleSelectorProps) {
  const selectedSet = new Set<ModuleKey>(selected);

  const toggle = (key: ModuleKey) => {
    const def = MODULE_MAP[key];
    if (!def || def.category === 'core' || disabledKeys?.has(key)) return;

    const next = new Set<ModuleKey>(selectedSet);
    if (next.has(key)) {
      const dependents = getModuleDependents(key, next);
      for (const dep of dependents) next.delete(dep);
      next.delete(key);
    } else {
      next.add(key);
      for (const dep of getModuleDependencies(key)) {
        next.add(dep);
      }
    }
    onChange(Array.from(next));
  };

  const items = showCore
    ? MODULE_REGISTRY
    : MODULE_REGISTRY.filter((m) => m.category === 'optional');

  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      {items.map((mod) => {
        const isCore = mod.category === 'core';
        const isChecked = isCore || selectedSet.has(mod.key);
        const isDisabled = isCore || Boolean(disabledKeys?.has(mod.key));
        const depLabels = mod.dependencies
          .map((d) => MODULE_MAP[d]?.label || d)
          .join(', ');

        return (
          <button
            key={mod.key}
            type="button"
            disabled={isDisabled}
            onClick={() => toggle(mod.key)}
            className={`w-full text-left flex items-start gap-3 rounded-lg border px-3.5 py-3 min-h-[44px] transition-colors ${
              isChecked
                ? 'border-blue-800/40 bg-blue-50/40'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            } ${isDisabled ? 'cursor-default opacity-90' : 'cursor-pointer'}`}
          >
            <span
              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                isChecked
                  ? 'border-blue-900 bg-blue-900 text-white'
                  : 'border-slate-300 bg-white text-transparent'
              }`}
              aria-hidden="true"
            >
              {isCore ? <Lock className="h-3 w-3" /> : <Check className="h-3.5 w-3.5" />}
            </span>

            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="text-sm font-semibold text-slate-900">{mod.label}</span>
                <span className="text-[11px] font-medium text-slate-500">
                  {isCore ? 'Core · Always on' : mod.defaultEnabled ? 'Optional · Standard' : 'Optional · New'}
                </span>
              </span>
              <span className="block text-xs text-slate-600 mt-0.5 leading-relaxed">
                {mod.description}
              </span>
              {depLabels && (
                <span className="block text-[11px] text-blue-900 mt-1">
                  Requires {depLabels} (turned on automatically when selected).
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
