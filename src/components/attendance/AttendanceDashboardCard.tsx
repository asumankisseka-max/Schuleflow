import { useEffect, useState } from 'react';
import { CalendarCheck } from 'lucide-react';
import { apiFetch } from '../../utils/apiClient';

interface AttendanceDashboardCardProps {
  schoolId: string;
  onOpenAttendance: () => void;
}

interface SummaryPayload {
  present: number;
  late: number;
  absent: number;
  excused: number;
  totalMarked: number;
  attendanceRate: number;
}

export function AttendanceDashboardCard({
  schoolId,
  onOpenAttendance,
}: AttendanceDashboardCardProps) {
  const [summary, setSummary] = useState<SummaryPayload | null>(null);

  useEffect(() => {
    let active = true;
    const today = new Date().toISOString().slice(0, 10);
    apiFetch<SummaryPayload>(
      `/api/v1/schools/${encodeURIComponent(schoolId)}/attendance/summary?date=${today}`
    )
      .then((res) => {
        if (active) setSummary(res);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [schoolId]);

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <CalendarCheck className="h-5 w-5 text-blue-900 shrink-0" />
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-900">Today&apos;s Attendance</p>
          {summary ? (
            <p className="font-mono text-xs text-slate-600 tabular-nums mt-0.5">
              {summary.attendanceRate}% present · {summary.present} Present · {summary.late} Late ·{' '}
              {summary.absent} Absent
            </p>
          ) : (
            <p className="text-xs text-slate-500 mt-0.5">Open Attendance to scan or take register.</p>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={onOpenAttendance}
        className="min-h-[40px] rounded-md border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
      >
        Open Attendance
      </button>
    </div>
  );
}
