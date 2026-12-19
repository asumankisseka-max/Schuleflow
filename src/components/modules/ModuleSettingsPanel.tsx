import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Save } from 'lucide-react';
import { apiFetch } from '../../utils/apiClient';
import {
  CORE_MODULE_KEYS,
  MODULE_MAP,
  type ModuleKey,
} from '../../modules/registry';
import { ModuleSelector } from './ModuleSelector';

interface ModuleSettingsPanelProps {
  schoolId: string;
  isPlatformAdmin?: boolean;
  canEdit: boolean;
  onModulesChanged?: (enabledKeys: string[]) => void;
}

interface ModulesResponse {
  enabledModuleKeys: string[];
  autoEnabledDependencies?: string[];
}

export function ModuleSettingsPanel({
  schoolId,
  isPlatformAdmin = false,
  canEdit,
  onModulesChanged,
}: ModuleSettingsPanelProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [initialKeys, setInitialKeys] = useState<ModuleKey[]>(CORE_MODULE_KEYS);
  const [selectedKeys, setSelectedKeys] = useState<ModuleKey[]>(CORE_MODULE_KEYS);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const endpoint = isPlatformAdmin
    ? `/api/v1/platform/schools/${encodeURIComponent(schoolId)}/modules`
    : `/api/v1/schools/${encodeURIComponent(schoolId)}/modules`;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setNotice(null);
    apiFetch<ModulesResponse>(endpoint)
      .then((res) => {
        if (!active) return;
        const keys = (res.enabledModuleKeys || CORE_MODULE_KEYS) as ModuleKey[];
        setInitialKeys(keys);
        setSelectedKeys(keys);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Could not load school modules.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [endpoint]);

  const initialSet = new Set(initialKeys);
  const selectedSet = new Set(selectedKeys);
  const added = selectedKeys.filter((k) => !initialSet.has(k));
  const removed = initialKeys.filter((k) => !selectedSet.has(k));
  const hasChanges = added.length > 0 || removed.length > 0;

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updates = Object.keys(MODULE_MAP).map((key) => ({
        moduleKey: key,
        enabled: selectedSet.has(key as ModuleKey),
      }));
      const res = await apiFetch<ModulesResponse>(endpoint, {
        method: 'PUT',
        body: JSON.stringify({ modules: updates }),
      });
      const updatedKeys = (res.enabledModuleKeys || []) as ModuleKey[];
      setInitialKeys(updatedKeys);
      setSelectedKeys(updatedKeys);
      setConfirmOpen(false);
      const extra =
        res.autoEnabledDependencies && res.autoEnabledDependencies.length > 0
          ? ` Also enabled required module(s): ${res.autoEnabledDependencies
              .map((k) => MODULE_MAP[k as ModuleKey]?.label || k)
              .join(', ')}.`
          : '';
      setNotice(`Module settings saved.${extra}`);
      onModulesChanged?.(updatedKeys);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save module settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-8 text-sm text-slate-600">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading school modules...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold text-slate-900">School Modules</h3>
        <p className="text-sm text-slate-600">
          Turn optional features on or off for this school. Turning a module off hides its menu
          and blocks its actions, without deleting any stored data.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      <ModuleSelector
        selected={selectedKeys}
        onChange={(next) => {
          setSelectedKeys(next);
          setConfirmOpen(false);
          setNotice(null);
        }}
        disabledKeys={
          canEdit
            ? undefined
            : new Set(Object.keys(MODULE_MAP) as ModuleKey[])
        }
      />

      {canEdit && hasChanges && !confirmOpen && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
          <p className="text-xs text-slate-700">
            {added.length > 0 && (
              <span>
                Enabling:{' '}
                <strong>{added.map((k) => MODULE_MAP[k]?.label || k).join(', ')}</strong>.{' '}
              </span>
            )}
            {removed.length > 0 && (
              <span>
                Turning off:{' '}
                <strong>{removed.map((k) => MODULE_MAP[k]?.label || k).join(', ')}</strong>.
              </span>
            )}
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSelectedKeys(initialKeys)}
              className="min-h-[44px] sm:min-h-[38px] rounded-md border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-4 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Save className="h-3.5 w-3.5" />
              Review &amp; Save
            </button>
          </div>
        </div>
      )}

      {canEdit && confirmOpen && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 space-y-3">
          <p className="text-sm font-semibold text-slate-900">Confirm module changes</p>
          <p className="text-xs text-slate-700 leading-relaxed">
            {removed.length > 0
              ? 'Disabling a module immediately hides its pages for staff and parents and stops new entries. Existing records stay safely stored and reappear if you turn the module back on.'
              : 'Selected modules will become available to authorised roles immediately after saving.'}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-4 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Confirm &amp; Apply
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => setConfirmOpen(false)}
              className="min-h-[44px] sm:min-h-[38px] rounded-md border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
