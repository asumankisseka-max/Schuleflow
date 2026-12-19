import { useCallback, useEffect, useState } from 'react';
import { Download, Loader2, Printer } from 'lucide-react';
import type { StreamClass } from '../../types';
import { apiFetch } from '../../utils/apiClient';

interface AttendanceReportStudent {
  studentId: string;
  fullName: string;
  admissionNo: string;
  className: string;
  present: number;
  late: number;
  absent: number;
  excused: number;
  attendanceRate: number;
}

interface AttendanceReportResponse {
  totals: {
    present: number;
    late: number;
    absent: number;
    excused: number;
    total: number;
    attendanceRate: number;
  };
  students: AttendanceReportStudent[];
}

interface AttendanceReportsPanelProps {
  schoolId: string;
  classes: StreamClass[];
}

export function AttendanceReportsPanel({ schoolId, classes }: AttendanceReportsPanelProps) {
  const today = new Date().toISOString().slice(0, 10);
  const [startDate, setStartDate] = useState(`${today.slice(0, 8)}01`);
  const [endDate, setEndDate] = useState(today);
  const [classId, setClassId] = useState('');
  const [report, setReport] = useState<AttendanceReportResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ startDate, endDate });
      if (classId) qs.set('classId', classId);
      const res = await apiFetch<AttendanceReportResponse>(
        `/api/v1/schools/${encodeURIComponent(schoolId)}/attendance/reports?${qs.toString()}`
      );
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load attendance report.');
    } finally {
      setLoading(false);
    }
  }, [schoolId, startDate, endDate, classId]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const exportCsv = () => {
    if (!report) return;
    const header = ['Admission No', 'Student', 'Class', 'Present', 'Late', 'Absent', 'Excused', 'Rate %'];
    const lines = [
      header.join(','),
      ...report.students.map((s) =>
        [
          `"${s.admissionNo}"`,
          `"${s.fullName.replace(/"/g, '""')}"`,
          `"${s.className.replace(/"/g, '""')}"`,
          s.present,
          s.late,
          s.absent,
          s.excused,
          s.attendanceRate,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance_${startDate}_${endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 no-print">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 flex-1">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">From</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full min-h-[40px] rounded-md border border-slate-300 px-2.5 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">To</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full min-h-[40px] rounded-md border border-slate-300 px-2.5 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Class</label>
            <select
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              className="w-full min-h-[40px] rounded-md border border-slate-300 bg-white px-2.5 text-xs"
            >
              <option value="">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!report}
            onClick={exportCsv}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Building report...
        </div>
      ) : report ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="text-[11px] text-slate-500">Attendance Rate</p>
              <p className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                {report.totals.attendanceRate}%
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="text-[11px] text-slate-500">Present</p>
              <p className="font-mono text-xl font-bold text-emerald-700 tabular-nums">
                {report.totals.present}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="text-[11px] text-slate-500">Late</p>
              <p className="font-mono text-xl font-bold text-amber-700 tabular-nums">
                {report.totals.late}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="text-[11px] text-slate-500">Absent / Excused</p>
              <p className="font-mono text-xl font-bold text-rose-700 tabular-nums">
                {report.totals.absent} / {report.totals.excused}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase">
                <tr>
                  <th className="py-2.5 px-3">Student</th>
                  <th className="py-2.5 px-3">Class</th>
                  <th className="py-2.5 px-3 text-right">Present</th>
                  <th className="py-2.5 px-3 text-right">Late</th>
                  <th className="py-2.5 px-3 text-right">Absent</th>
                  <th className="py-2.5 px-3 text-right">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.students.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      No attendance records for this date range.
                    </td>
                  </tr>
                ) : (
                  report.students.map((s) => (
                    <tr key={s.studentId} className={s.absent >= 3 ? 'bg-rose-50/40' : ''}>
                      <td className="py-2.5 px-3 font-medium text-slate-900">
                        {s.fullName}{' '}
                        <span className="font-mono text-[11px] text-slate-500">
                          ({s.admissionNo})
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{s.className}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{s.present}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{s.late}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-700 font-semibold">
                        {s.absent}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                        {s.attendanceRate}%
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}
