import { useEffect, useState } from 'react';
import { CalendarCheck, Loader2, Wallet } from 'lucide-react';
import { apiFetch } from '../../utils/apiClient';

interface ParentChildExtrasPanelProps {
  studentId: string;
  showAttendance: boolean;
  showFees: boolean;
}

interface ChildAttendanceResponse {
  summary: {
    present: number;
    late: number;
    absent: number;
    excused: number;
    total: number;
    attendanceRate: number;
  };
  records: Array<{ date: string; period: string; status: string; note: string | null }>;
}

interface ChildFeesResponse {
  balanceUgx: number;
  totalBilledUgx: number;
  totalPaidUgx: number;
  payments: Array<{
    id: string;
    receiptNo: string;
    amountUgx: number;
    paymentMethod: string;
    paidAt: string;
    isReversal: boolean;
  }>;
}

export function ParentChildExtrasPanel({
  studentId,
  showAttendance,
  showFees,
}: ParentChildExtrasPanelProps) {
  const [tab, setTab] = useState<'attendance' | 'fees'>(showAttendance ? 'attendance' : 'fees');
  const [attendance, setAttendance] = useState<ChildAttendanceResponse | null>(null);
  const [fees, setFees] = useState<ChildFeesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [restrictedMsg, setRestrictedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!showAttendance && showFees) setTab('fees');
    else if (showAttendance && !showFees) setTab('attendance');
  }, [showAttendance, showFees]);

  useEffect(() => {
    if (!studentId || (!showAttendance && !showFees)) return;
    let active = true;
    setLoading(true);
    setRestrictedMsg(null);
    if (tab === 'attendance' && showAttendance) {
      apiFetch<ChildAttendanceResponse>(
        `/api/v1/parent/children/${encodeURIComponent(studentId)}/attendance`
      )
        .then((res) => {
          if (active) setAttendance(res);
        })
        .catch((err) => {
          if (active) {
            setAttendance(null);
            setRestrictedMsg(err instanceof Error ? err.message : 'Attendance unavailable.');
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else if (tab === 'fees' && showFees) {
      apiFetch<ChildFeesResponse>(`/api/v1/parent/children/${encodeURIComponent(studentId)}/fees`)
        .then((res) => {
          if (active) setFees(res);
        })
        .catch((err) => {
          if (active) {
            setFees(null);
            setRestrictedMsg(err instanceof Error ? err.message : 'Fee summary unavailable.');
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      setLoading(false);
    }
    return () => {
      active = false;
    };
  }, [studentId, tab, showAttendance, showFees]);

  if (!showAttendance && !showFees) return null;

  return (
    <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 px-3.5 py-2.5 border-b border-slate-200 bg-slate-50">
        {showAttendance && (
          <button
            type="button"
            onClick={() => setTab('attendance')}
            className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors ${
              tab === 'attendance'
                ? 'bg-blue-900 text-white'
                : 'text-slate-700 hover:bg-slate-200/70'
            }`}
          >
            <CalendarCheck className="h-3.5 w-3.5" />
            Attendance Summary
          </button>
        )}
        {showFees && (
          <button
            type="button"
            onClick={() => setTab('fees')}
            className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors ${
              tab === 'fees'
                ? 'bg-blue-900 text-white'
                : 'text-slate-700 hover:bg-slate-200/70'
            }`}
          >
            <Wallet className="h-3.5 w-3.5" />
            School Fees Balance
          </button>
        )}
      </div>

      <div className="p-3.5 sm:p-4 text-xs">
        {loading ? (
          <div className="flex items-center gap-2 py-4 text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading...
          </div>
        ) : restrictedMsg ? (
          <p className="text-slate-600">{restrictedMsg}</p>
        ) : tab === 'attendance' && attendance ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
                <p className="text-[11px] text-slate-500">Attendance Rate</p>
                <p className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                  {attendance.summary.attendanceRate}%
                </p>
              </div>
              <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
                <p className="text-[11px] text-slate-500">Present</p>
                <p className="font-mono text-lg font-bold text-emerald-700 tabular-nums">
                  {attendance.summary.present}
                </p>
              </div>
              <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
                <p className="text-[11px] text-slate-500">Late</p>
                <p className="font-mono text-lg font-bold text-amber-700 tabular-nums">
                  {attendance.summary.late}
                </p>
              </div>
              <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
                <p className="text-[11px] text-slate-500">Absent / Excused</p>
                <p className="font-mono text-lg font-bold text-rose-700 tabular-nums">
                  {attendance.summary.absent} / {attendance.summary.excused}
                </p>
              </div>
            </div>
            {attendance.records.length > 0 && (
              <div className="overflow-x-auto rounded-md border border-slate-200">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
                    <tr>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Session</th>
                      <th className="py-2 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {attendance.records.slice(0, 15).map((r, idx) => (
                      <tr key={`${r.date}-${r.period}-${idx}`}>
                        <td className="py-2 px-3 font-mono tabular-nums">{r.date}</td>
                        <td className="py-2 px-3 text-slate-600">{r.period}</td>
                        <td className="py-2 px-3 font-semibold capitalize text-slate-900">
                          {r.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : tab === 'fees' && fees ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
                <p className="text-[11px] text-slate-500">Total Billed</p>
                <p className="font-mono text-base font-bold text-slate-900 tabular-nums">
                  UGX {fees.totalBilledUgx.toLocaleString('en-UG')}
                </p>
              </div>
              <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
                <p className="text-[11px] text-slate-500">Total Paid</p>
                <p className="font-mono text-base font-bold text-emerald-700 tabular-nums">
                  UGX {fees.totalPaidUgx.toLocaleString('en-UG')}
                </p>
              </div>
              <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
                <p className="text-[11px] text-slate-500">Balance Due</p>
                <p
                  className={`font-mono text-base font-bold tabular-nums ${
                    fees.balanceUgx > 0 ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  UGX {fees.balanceUgx.toLocaleString('en-UG')}
                </p>
              </div>
            </div>
            {fees.payments.length > 0 && (
              <div className="overflow-x-auto rounded-md border border-slate-200">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
                    <tr>
                      <th className="py-2 px-3">Receipt</th>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Method</th>
                      <th className="py-2 px-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {fees.payments.slice(0, 12).map((p) => (
                      <tr key={p.id}>
                        <td className="py-2 px-3 font-mono">{p.receiptNo}</td>
                        <td className="py-2 px-3 font-mono tabular-nums text-slate-600">
                          {p.paidAt.slice(0, 10)}
                        </td>
                        <td className="py-2 px-3 capitalize text-slate-700">
                          {p.paymentMethod.replace(/_/g, ' ')}
                          {p.isReversal ? ' (Reversal)' : ''}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-mono font-semibold tabular-nums ${
                            p.isReversal ? 'text-rose-700' : 'text-slate-900'
                          }`}
                        >
                          {p.isReversal ? '-' : ''}UGX {Math.abs(p.amountUgx).toLocaleString('en-UG')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <p className="text-slate-500">No records available yet.</p>
        )}
      </div>
    </section>
  );
}
