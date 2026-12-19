import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, FileText, Loader2, Settings, Upload, UserPlus } from 'lucide-react';
import { useSchoolContext } from '../../context/SchoolContext';
import { apiFetch } from '../../utils/apiClient';
import { normalizeUserRole } from '../../utils/rbac';
import { AdmissionWizard } from './AdmissionWizard';
import { BulkAdmissionsModal } from './BulkAdmissionsModal';

interface AdmissionRecordRow {
  id: string;
  admissionNo: string;
  fullName: string;
  className?: string;
  classId: string;
  academicYear: string;
  term: string;
  source: string;
  createdAt: string;
}

interface DraftRow {
  id: string;
  step: number;
  fullName: string;
  payload: Record<string, unknown>;
  updatedAt: string;
}

export function AdmissionsView() {
  const { activeSchoolId, db, authProfile, academicYear, termName, enabledModules } =
    useSchoolContext();
  const isAdmin = normalizeUserRole(authProfile?.schoolRole ?? 'teacher') === 'school_admin';
  const feesEnabled = enabledModules.includes('fees');

  const [subTab, setSubTab] = useState<'list' | 'wizard' | 'settings'>('list');
  const [admissions, setAdmissions] = useState<AdmissionRecordRow[]>([]);
  const [drafts, setDrafts] = useState<DraftRow[]>([]);
  const [activeDraft, setActiveDraft] = useState<DraftRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);

  const [numberPattern, setNumberPattern] = useState('{SCHOOL}-{YEAR}-{SEQ:4}');
  const [requireGuardian, setRequireGuardian] = useState(false);
  const [autoIssueQr, setAutoIssueQr] = useState(true);
  const [settingsMsg, setSettingsMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!activeSchoolId || !isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const [admRes, draftRes, setRes] = await Promise.all([
        apiFetch<{ admissions: AdmissionRecordRow[] }>(
          `/api/v1/schools/${encodeURIComponent(activeSchoolId)}/admissions${qs}`
        ),
        apiFetch<{ drafts: DraftRow[] }>(
          `/api/v1/schools/${encodeURIComponent(activeSchoolId)}/admissions/drafts`
        ),
        apiFetch<{
          settings: {
            numberPattern?: string;
            requireGuardian?: boolean;
            autoIssueQr?: boolean;
          };
        }>(`/api/v1/schools/${encodeURIComponent(activeSchoolId)}/admissions/settings`),
      ]);
      setAdmissions(admRes.admissions ?? []);
      setDrafts(draftRes.drafts ?? []);
      if (setRes.settings) {
        if (setRes.settings.numberPattern) setNumberPattern(setRes.settings.numberPattern);
        if (typeof setRes.settings.requireGuardian === 'boolean') {
          setRequireGuardian(setRes.settings.requireGuardian);
        }
        if (typeof setRes.settings.autoIssueQr === 'boolean') {
          setAutoIssueQr(setRes.settings.autoIssueQr);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admissions.');
    } finally {
      setLoading(false);
    }
  }, [activeSchoolId, isAdmin, search]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSchoolId) return;
    setSettingsMsg(null);
    setError(null);
    try {
      await apiFetch(`/api/v1/schools/${encodeURIComponent(activeSchoolId)}/admissions/settings`, {
        method: 'PUT',
        body: JSON.stringify({ numberPattern, requireGuardian, autoIssueQr }),
      });
      setSettingsMsg('Admission numbering settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings.');
    }
  };

  if (!activeSchoolId || !db) return null;

  if (!isAdmin) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        Admissions is restricted to School Administrators.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 no-print">
        <div className="flex items-center gap-2 min-w-0">
          <UserPlus className="h-5 w-5 text-blue-900 shrink-0" />
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
              Admissions
            </h2>
            <p className="text-[11px] text-slate-500">
              Admin-controlled learner intake · No public self-registration
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setBulkOpen(true)}
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Upload className="h-3.5 w-3.5" />
            Bulk Import
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveDraft(null);
              setSubTab('wizard');
            }}
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-4 text-xs font-semibold text-white hover:bg-blue-800"
          >
            <UserPlus className="h-3.5 w-3.5" />
            New Admission
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-white p-1 no-print">
        <button
          type="button"
          onClick={() => setSubTab('list')}
          className={`flex-1 sm:flex-initial min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-md px-3.5 text-xs font-semibold ${
            subTab === 'list' ? 'bg-blue-900 text-white' : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <FileText className="h-3.5 w-3.5" />
          Records &amp; Drafts
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveDraft(null);
            setSubTab('wizard');
          }}
          className={`flex-1 sm:flex-initial min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-md px-3.5 text-xs font-semibold ${
            subTab === 'wizard' ? 'bg-blue-900 text-white' : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <UserPlus className="h-3.5 w-3.5" />
          Wizard
        </button>
        <button
          type="button"
          onClick={() => setSubTab('settings')}
          className={`flex-1 sm:flex-initial min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-md px-3.5 text-xs font-semibold ${
            subTab === 'settings' ? 'bg-blue-900 text-white' : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Settings className="h-3.5 w-3.5" />
          Numbering
        </button>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          {error}
        </div>
      )}

      {subTab === 'wizard' && (
        <AdmissionWizard
          schoolId={activeSchoolId}
          classes={db.classes}
          combinations={db.combinations}
          academicYear={academicYear}
          termName={termName}
          feesEnabled={feesEnabled}
          initialDraft={activeDraft}
          onCompleted={() => void loadData()}
          onCancel={() => {
            setActiveDraft(null);
            setSubTab('list');
          }}
        />
      )}

      {subTab === 'list' && (
        <div className="space-y-4 text-xs">
          {drafts.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 space-y-2">
              <p className="font-semibold text-amber-950">Saved Drafts ({drafts.length})</p>
              <div className="flex flex-wrap gap-2">
                {drafts.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      setActiveDraft(d);
                      setSubTab('wizard');
                    }}
                    className="rounded-md border border-amber-300 bg-white px-3 py-1.5 font-medium text-amber-950 hover:bg-amber-100"
                  >
                    {d.fullName || 'Untitled draft'} · Step {d.step}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 bg-slate-50">
              <h3 className="text-sm font-semibold text-slate-900">Completed Admissions</h3>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search learner or adm no..."
                className="min-h-[38px] rounded-md border border-slate-300 bg-white px-3 text-xs"
              />
            </div>

            {loading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading admissions...
              </div>
            ) : admissions.length === 0 ? (
              <div className="p-8 text-center text-slate-500">
                No admissions recorded yet. Use New Admission or Bulk Import above.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase">
                    <tr>
                      <th className="py-2.5 px-3">Admission No</th>
                      <th className="py-2.5 px-3">Learner</th>
                      <th className="py-2.5 px-3">Class</th>
                      <th className="py-2.5 px-3">Intake</th>
                      <th className="py-2.5 px-3">Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {admissions.map((row) => (
                      <tr key={row.id}>
                        <td className="py-2.5 px-3 font-mono font-semibold text-blue-900">
                          {row.admissionNo}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-900">{row.fullName}</td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {row.className || row.classId}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {row.term} {row.academicYear}
                        </td>
                        <td className="py-2.5 px-3 capitalize text-slate-500">{row.source}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 max-w-lg text-xs"
        >
          <h3 className="text-sm font-semibold text-slate-900">Admission Numbering &amp; Rules</h3>
          {settingsMsg && (
            <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-2.5 text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {settingsMsg}
            </div>
          )}
          <div>
            <label className="block font-medium text-slate-700 mb-1">Number Pattern</label>
            <input
              type="text"
              required
              value={numberPattern}
              onChange={(e) => setNumberPattern(e.target.value)}
              className="w-full min-h-[44px] rounded-md border border-slate-300 px-3 font-mono"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Supports <span className="font-mono">{'{SCHOOL}'}</span>,{' '}
              <span className="font-mono">{'{YEAR}'}</span>, and{' '}
              <span className="font-mono">{'{SEQ:4}'}</span>.
            </p>
          </div>
          <label className="flex items-center gap-2 text-slate-700">
            <input
              type="checkbox"
              checked={requireGuardian}
              onChange={(e) => setRequireGuardian(e.target.checked)}
            />
            Require at least one guardian before admitting
          </label>
          <label className="flex items-center gap-2 text-slate-700">
            <input
              type="checkbox"
              checked={autoIssueQr}
              onChange={(e) => setAutoIssueQr(e.target.checked)}
            />
            Auto-issue student ID QR token on admission
          </label>
          <button
            type="submit"
            className="min-h-[44px] rounded-md bg-blue-900 px-5 font-semibold text-white hover:bg-blue-800"
          >
            Save Settings
          </button>
        </form>
      )}

      <BulkAdmissionsModal
        open={bulkOpen}
        schoolId={activeSchoolId}
        academicYear={academicYear}
        termName={termName}
        onClose={() => setBulkOpen(false)}
        onImported={() => void loadData()}
      />
    </div>
  );
}
