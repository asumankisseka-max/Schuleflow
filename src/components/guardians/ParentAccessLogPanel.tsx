import { useCallback, useEffect, useState } from 'react';
import { History, Loader2, RefreshCw } from 'lucide-react';
import { apiFetch } from '../../utils/apiClient';

interface AccessLogRow {
  id: string;
  parentId?: string | null;
  parentName?: string | null;
  parentPhone?: string | null;
  studentId?: string | null;
  studentName?: string | null;
  admissionNo?: string | null;
  action: string;
  resourceId?: string | null;
  createdAt: string;
}

interface ParentAccessLogPanelProps {
  schoolId: string;
}

export function ParentAccessLogPanel({ schoolId }: ParentAccessLogPanelProps) {
  const [logs, setLogs] = useState<AccessLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ logs: AccessLogRow[] }>(
        `/api/v1/schools/${encodeURIComponent(schoolId)}/guardians/access-logs?limit=60`
      );
      setLogs(res.logs ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load access logs.');
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50">
        <div className="flex items-center gap-2 min-w-0">
          <History className="h-4 w-4 text-blue-900 shrink-0" />
          <h3 className="font-display text-sm font-bold text-slate-900 truncate">
            Recent Guardian Portal Access Log
          </h3>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void load()}
          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {error ? (
        <div className="p-4 text-xs text-red-700">{error}</div>
      ) : loading ? (
        <div className="flex items-center justify-center gap-2 p-8 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading access history...
        </div>
      ) : logs.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-500">
          No guardian access events recorded yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase">
              <tr>
                <th className="py-2.5 px-4">Time</th>
                <th className="py-2.5 px-4">Guardian</th>
                <th className="py-2.5 px-4">Student</th>
                <th className="py-2.5 px-4">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((row) => (
                <tr key={row.id}>
                  <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                    {new Date(row.createdAt).toLocaleString('en-UG')}
                  </td>
                  <td className="py-2.5 px-4 text-slate-900">
                    {row.parentName || row.parentId || '—'}
                    {row.parentPhone ? (
                      <span className="ml-1 font-mono text-[11px] text-slate-500">
                        {row.parentPhone}
                      </span>
                    ) : null}
                  </td>
                  <td className="py-2.5 px-4 text-slate-700">
                    {row.studentName || row.studentId || '—'}
                    {row.admissionNo ? (
                      <span className="ml-1 font-mono text-[11px] text-slate-500">
                        ({row.admissionNo})
                      </span>
                    ) : null}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[11px] text-slate-700">
                    {row.action.replace(/_/g, ' ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
