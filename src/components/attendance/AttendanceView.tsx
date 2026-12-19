import { useEffect, useState } from 'react';
import { CalendarCheck, CheckCircle2, ClipboardList, FileBarChart, QrCode, Settings } from 'lucide-react';
import { useSchoolContext } from '../../context/SchoolContext';
import { apiFetch } from '../../utils/apiClient';
import { normalizeUserRole } from '../../utils/rbac';
import { AttendanceReportsPanel } from './AttendanceReportsPanel';
import { ManualRegisterPanel } from './ManualRegisterPanel';
import { QrScannerPanel } from './QrScannerPanel';

interface AttendanceSettings {
  mode: 'daily' | 'per_lesson';
  lateAfter: string;
  periods: string[];
}

export function AttendanceView() {
  const { activeSchoolId, db, authProfile, isOnline } = useSchoolContext();
  const role = normalizeUserRole(authProfile?.schoolRole ?? 'teacher');
  const canManageSettings = ['school_admin', 'dos', 'headteacher'].includes(role);
  const [subTab, setSubTab] = useState<'scan' | 'register' | 'reports' | 'settings'>('scan');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [settings, setSettings] = useState<AttendanceSettings>({
    mode: 'daily',
    lateAfter: '08:30',
    periods: ['Morning', 'Afternoon'],
  });
  const [period, setPeriod] = useState('');
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeSchoolId) return;
    apiFetch<{ settings: AttendanceSettings }>(
      `/api/v1/schools/${encodeURIComponent(activeSchoolId)}/attendance/settings`
    )
      .then((res) => {
        if (res.settings) {
          setSettings(res.settings);
          if (res.settings.mode === 'per_lesson' && res.settings.periods?.[0]) {
            setPeriod(res.settings.periods[0]);
          }
        }
      })
      .catch(() => undefined);
  }, [activeSchoolId]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSchoolId) return;
    setSettingsNotice(null);
    setSettingsError(null);
    try {
      await apiFetch(`/api/v1/schools/${encodeURIComponent(activeSchoolId)}/attendance/settings`, {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      setSettingsNotice('Attendance settings saved.');
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : 'Failed to save settings.');
    }
  };

  if (!activeSchoolId || !db) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarCheck className="h-5 w-5 text-blue-900 shrink-0" />
          <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
            Attendance
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="min-h-[40px] rounded-md border border-slate-300 px-2.5 text-xs font-mono text-slate-900"
          />
          {settings.mode === 'per_lesson' && (
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="min-h-[40px] rounded-md border border-slate-300 bg-white px-2.5 text-xs"
            >
              {(settings.periods?.length ? settings.periods : ['Morning', 'Afternoon']).map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-white p-1 no-print">
        {[
          { id: 'scan', label: 'QR Scan', icon: QrCode },
          { id: 'register', label: 'Manual Register', icon: ClipboardList },
          { id: 'reports', label: 'Reports', icon: FileBarChart },
          ...(canManageSettings ? [{ id: 'settings', label: 'Settings', icon: Settings }] : []),
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as typeof subTab)}
              className={`flex-1 sm:flex-initial min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-md px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                active ? 'bg-blue-900 text-white' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {subTab === 'scan' && (
        <QrScannerPanel
          schoolId={activeSchoolId}
          date={date}
          period={settings.mode === 'per_lesson' ? period : ''}
          isOnline={isOnline}
        />
      )}

      {subTab === 'register' && (
        <ManualRegisterPanel
          schoolId={activeSchoolId}
          classes={db.classes}
          date={date}
          period={settings.mode === 'per_lesson' ? period : ''}
          canCorrect={canManageSettings}
        />
      )}

      {subTab === 'reports' && (
        <AttendanceReportsPanel schoolId={activeSchoolId} classes={db.classes} />
      )}

      {subTab === 'settings' && canManageSettings && (
        <form
          onSubmit={handleSaveSettings}
          className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 max-w-xl text-xs"
        >
          <h3 className="text-sm font-semibold text-slate-900">Attendance Policy</h3>
          {settingsError && (
            <div className="rounded-md border border-red-200 bg-red-50 p-2.5 text-red-800">
              {settingsError}
            </div>
          )}
          {settingsNotice && (
            <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-2.5 text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {settingsNotice}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Tracking Mode</label>
              <select
                value={settings.mode}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    mode: e.target.value as 'daily' | 'per_lesson',
                  }))
                }
                className="w-full min-h-[44px] rounded-md border border-slate-300 bg-white px-3"
              >
                <option value="daily">Daily roll call</option>
                <option value="per_lesson">Per session / lesson</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Late Cutoff Time (EAT)
              </label>
              <input
                type="time"
                value={settings.lateAfter}
                onChange={(e) => setSettings((prev) => ({ ...prev, lateAfter: e.target.value }))}
                className="w-full min-h-[44px] rounded-md border border-slate-300 px-3 font-mono"
              />
            </div>
          </div>
          <button
            type="submit"
            className="min-h-[44px] rounded-md bg-blue-900 px-5 text-xs font-semibold text-white hover:bg-blue-800"
          >
            Save Policy
          </button>
        </form>
      )}
    </div>
  );
}
