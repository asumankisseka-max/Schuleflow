import { Activity, Search } from 'lucide-react';
import type { AuditLogRecord } from '../../types';

interface PlatformAuditLogsSectionProps {
  filteredLogs: AuditLogRecord[];
  logFilter: string;
  setLogFilter: (v: string) => void;
}

export function PlatformAuditLogsSection({
  filteredLogs,
  logFilter,
  setLogFilter,
}: PlatformAuditLogsSectionProps) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div className="p-3.5 sm:p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
            <Activity className="h-4 w-4 text-blue-800 shrink-0" />
            <span>Audit Logs</span>
          </h3>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={logFilter}
            onChange={(e) => setLogFilter(e.target.value)}
            placeholder="Filter action, user, school..."
            className="w-full rounded-md border border-slate-300 pl-8 pr-3 py-2 sm:py-1.5 text-xs text-slate-900"
          />
        </div>
      </div>

      {/* Mobile Audit Cards */}
      <div className="divide-y divide-slate-100 md:hidden max-h-[60vh] overflow-y-auto">
        {filteredLogs.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No platform audit events recorded yet.
          </div>
        ) : (
          filteredLogs.map((log) => (
            <div key={log.id} className="p-3.5 space-y-1 text-xs">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-mono text-[11px] font-semibold text-blue-900">
                  {log.action}
                </span>
                <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                  {new Date(log.timestamp).toLocaleString()}
                </span>
              </div>
              <div className="text-slate-900 font-medium break-all">
                {log.userEmail}{' '}
                <span className="text-[10px] text-slate-500 uppercase">· {log.userRole}</span>
              </div>
              <div className="text-[11px] text-slate-600">
                {log.schoolName ?? 'Platform Global'}
              </div>
              {log.details && <div className="text-slate-600 pt-0.5">{log.details}</div>}
            </div>
          ))
        )}
      </div>

      {/* Desktop Audit Table */}
      <div className="hidden md:block overflow-x-auto max-h-96 overflow-y-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="py-2.5 px-4">Timestamp</th>
              <th className="py-2.5 px-4">Event Action</th>
              <th className="py-2.5 px-4">Actor</th>
              <th className="py-2.5 px-4">Institution</th>
              <th className="py-2.5 px-4">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredLogs.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-500">
                  No platform audit events recorded yet.
                </td>
              </tr>
            ) : (
              filteredLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                    {new Date(log.timestamp).toLocaleString()}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[11px] font-semibold text-blue-900 whitespace-nowrap">
                    {log.action}
                  </td>
                  <td className="py-2.5 px-4">
                    <div className="text-slate-900 font-medium">{log.userEmail}</div>
                    <div className="text-[10px] text-slate-500 uppercase">{log.userRole}</div>
                  </td>
                  <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                    {log.schoolName ?? 'Platform Global'}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600">{log.details}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
