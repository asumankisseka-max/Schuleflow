import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Edit3, Loader2, Save, X } from 'lucide-react';
import type { StreamClass } from '../../types';
import { apiFetch } from '../../utils/apiClient';

type AttendanceStatus = 'present' | 'late' | 'absent' | 'excused';

interface RosterStudentRow {
  studentId: string;
  fullName: string;
  admissionNo: string;
  recordId: string | null;
  status: AttendanceStatus | null;
  note: string | null;
  source: string | null;
}

interface ManualRegisterPanelProps {
  schoolId: string;
  classes: StreamClass[];
  date: string;
  period: string;
  canCorrect: boolean;
}

export function ManualRegisterPanel({
  schoolId,
  classes,
  date,
  period,
  canCorrect,
}: ManualRegisterPanelProps) {
  const [classId, setClassId] = useState(classes[0]?.id || '');
  const [rows, setRows] = useState<RosterStudentRow[]>([]);
  const [draftStatuses, setDraftStatuses] = useState<Record<string, AttendanceStatus>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [correctionTarget, setCorrectionTarget] = useState<RosterStudentRow | null>(null);
  const [correctionStatus, setCorrectionStatus] = useState<AttendanceStatus>('present');
  const [correctionReason, setCorrectionReason] = useState('');

  const loadRoster = useCallback(async () => {
    if (!classId) return;
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const qs = new URLSearchParams({ classId, date });
      if (period) qs.set('period', period);
      const res = await apiFetch<{ roster: RosterStudentRow[] }>(
        `/api/v1/schools/${encodeURIComponent(schoolId)}/attendance/roster?${qs.toString()}`
      );
      const list = res.roster ?? [];
      setRows(list);
      const next: Record<string, AttendanceStatus> = {};
      for (const r of list) next[r.studentId] = r.status ?? 'present';
      setDraftStatuses(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load class register.');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [schoolId, classId, date, period]);

  useEffect(() => {
    void loadRoster();
  }, [loadRoster]);

  const handleSaveAll = async () => {
    if (!classId || rows.length === 0) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/v1/schools/${encodeURIComponent(schoolId)}/attendance/register`, {
        method: 'POST',
        body: JSON.stringify({
          classId,
          date,
          period: period || undefined,
          entries: rows.map((r) => ({
            studentId: r.studentId,
            status: draftStatuses[r.studentId] ?? 'present',
          })),
        }),
      });
      setNotice(`Saved attendance register for ${rows.length} student(s).`);
      await loadRoster();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save attendance register.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitCorrection = async () => {
    if (!correctionTarget?.recordId) return;
    if (correctionReason.trim().length < 3) {
      setError('Enter a reason for this attendance correction.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiFetch(
        `/api/v1/schools/${encodeURIComponent(schoolId)}/attendance/${encodeURIComponent(correctionTarget.recordId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            newStatus: correctionStatus,
            reason: correctionReason.trim(),
          }),
        }
      );
      setCorrectionTarget(null);
      setCorrectionReason('');
      setNotice('Attendance correction logged.');
      await loadRoster();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Correction failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-medium text-slate-600" htmlFor="att-class-select">
            Class
          </label>
          <select
            id="att-class-select"
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
            className="min-h-[40px] rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900"
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          disabled={saving || rows.length === 0}
          onClick={() => void handleSaveAll()}
          className="min-h-[44px] sm:min-h-[40px] inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-4 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          Save Register
        </button>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {notice}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading class register...
          </div>
        ) : rows.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No students found in this class.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {rows.map((r) => {
              const current = draftStatuses[r.studentId] ?? 'present';
              return (
                <div
                  key={r.studentId}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{r.fullName}</p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {r.admissionNo}
                      {r.source ? ` · ${r.source}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['present', 'late', 'absent', 'excused'] as AttendanceStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() =>
                          setDraftStatuses((prev) => ({ ...prev, [r.studentId]: st }))
                        }
                        className={`min-h-[38px] rounded-md border px-2.5 text-xs font-medium capitalize transition-colors ${
                          current === st
                            ? st === 'present'
                              ? 'border-emerald-700 bg-emerald-700 text-white'
                              : st === 'late'
                                ? 'border-amber-600 bg-amber-600 text-white'
                                : st === 'absent'
                                  ? 'border-rose-700 bg-rose-700 text-white'
                                  : 'border-slate-700 bg-slate-700 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                    {canCorrect && r.recordId && (
                      <button
                        type="button"
                        onClick={() => {
                          setCorrectionTarget(r);
                          setCorrectionStatus(r.status ?? 'present');
                          setCorrectionReason('');
                        }}
                        className="min-h-[38px] inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 text-xs text-slate-700 hover:bg-slate-100"
                        title="Record audited correction"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Correct
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {correctionTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Correct Attendance · {correctionTarget.fullName}
              </h3>
              <button
                type="button"
                onClick={() => setCorrectionTarget(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">New Status</label>
                <select
                  value={correctionStatus}
                  onChange={(e) => setCorrectionStatus(e.target.value as AttendanceStatus)}
                  className="w-full min-h-[44px] rounded-md border border-slate-300 px-3"
                >
                  <option value="present">Present</option>
                  <option value="late">Late</option>
                  <option value="absent">Absent</option>
                  <option value="excused">Excused</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Reason for Correction (Required)
                </label>
                <textarea
                  rows={2}
                  value={correctionReason}
                  onChange={(e) => setCorrectionReason(e.target.value)}
                  placeholder="e.g. Parent called regarding medical visit"
                  className="w-full rounded-md border border-slate-300 px-3 py-2"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCorrectionTarget(null)}
                className="min-h-[40px] rounded-md border border-slate-300 px-3.5 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSubmitCorrection()}
                className="min-h-[40px] rounded-md bg-blue-900 px-4 text-xs font-semibold text-white hover:bg-blue-800"
              >
                Save Correction
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
