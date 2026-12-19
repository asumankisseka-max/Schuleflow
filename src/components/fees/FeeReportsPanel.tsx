import { useCallback, useEffect, useState } from 'react';
import { Download, Loader2, Printer, RotateCcw, X } from 'lucide-react';
import type { StreamClass } from '../../types';
import { apiFetch } from '../../utils/apiClient';

interface ArrearsRow {
  studentId: string;
  fullName: string;
  admissionNo: string;
  className: string;
  billedUgx: number;
  paidUgx: number;
  balanceUgx: number;
  reportHeld: boolean;
}

interface ArrearsResponse {
  totalBilledUgx: number;
  totalCollectedUgx: number;
  totalArrearsUgx: number;
  holdReportsAboveUgx: number | null;
  studentsInArrears: ArrearsRow[];
}

interface CollectionResponse {
  startDate: string;
  endDate: string;
  netTotalUgx: number;
  byMethod: Record<string, number>;
  byCashier: Record<string, number>;
  payments: Array<{
    id: string;
    receiptNo: string;
    studentName: string;
    admissionNo: string;
    amountUgx: number;
    paymentMethod: string;
    receivedByName: string;
    paidAt: string;
    isReversal: boolean;
  }>;
}

interface FeeReportsPanelProps {
  schoolId: string;
  classes: StreamClass[];
  canWrite: boolean;
  refreshKey: number;
}

export function FeeReportsPanel({ schoolId, classes, canWrite, refreshKey }: FeeReportsPanelProps) {
  const today = new Date().toISOString().slice(0, 10);
  const [classId, setClassId] = useState('');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [arrears, setArrears] = useState<ArrearsResponse | null>(null);
  const [collections, setCollections] = useState<CollectionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reverseTarget, setReverseTarget] = useState<{ id: string; receiptNo: string } | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reversing, setReversing] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const aqs = classId ? `?classId=${encodeURIComponent(classId)}` : '';
      const cqs = new URLSearchParams({ startDate, endDate }).toString();
      const [arrRes, colRes] = await Promise.all([
        apiFetch<ArrearsResponse>(
          `/api/v1/schools/${encodeURIComponent(schoolId)}/fees/arrears${aqs}`
        ),
        apiFetch<CollectionResponse>(
          `/api/v1/schools/${encodeURIComponent(schoolId)}/fees/collections?${cqs}`
        ),
      ]);
      setArrears(arrRes);
      setCollections(colRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load fee reports.');
    } finally {
      setLoading(false);
    }
  }, [schoolId, classId, startDate, endDate]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, refreshKey]);

  const exportArrearsCsv = () => {
    if (!arrears) return;
    const header = ['Admission No', 'Student', 'Class', 'Billed UGX', 'Paid UGX', 'Balance UGX'];
    const lines = [
      header.join(','),
      ...arrears.studentsInArrears.map((r) =>
        [
          `"${r.admissionNo}"`,
          `"${r.fullName.replace(/"/g, '""')}"`,
          `"${r.className.replace(/"/g, '""')}"`,
          r.billedUgx,
          r.paidUgx,
          r.balanceUgx,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fee_arrears_${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmReverse = async () => {
    if (!reverseTarget || reverseReason.trim().length < 3) {
      setError('Enter a reason for reversing this receipt.');
      return;
    }
    setReversing(true);
    setError(null);
    try {
      await apiFetch(
        `/api/v1/schools/${encodeURIComponent(schoolId)}/fees/payments/${encodeURIComponent(reverseTarget.id)}/reverse`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: reverseReason.trim() }),
        }
      );
      setReverseTarget(null);
      setReverseReason('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reversal failed.');
    } finally {
      setReversing(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading arrears and collections...
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs">
      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-800">
          {error}
        </div>
      )}

      {arrears && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-lg border border-slate-200 bg-white p-3.5">
            <p className="text-[11px] text-slate-500">Total Billed</p>
            <p className="font-mono text-lg font-bold text-slate-900 tabular-nums">
              UGX {arrears.totalBilledUgx.toLocaleString('en-UG')}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-3.5">
            <p className="text-[11px] text-slate-500">Total Collected</p>
            <p className="font-mono text-lg font-bold text-emerald-700 tabular-nums">
              UGX {arrears.totalCollectedUgx.toLocaleString('en-UG')}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-3.5">
            <p className="text-[11px] text-slate-500">Outstanding Arrears</p>
            <p className="font-mono text-lg font-bold text-rose-700 tabular-nums">
              UGX {arrears.totalArrearsUgx.toLocaleString('en-UG')}
            </p>
          </div>
        </div>
      )}

      {/* Arrears Table */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 bg-slate-50 no-print">
          <h3 className="text-sm font-semibold text-slate-900">Students in Arrears</h3>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              className="min-h-[38px] rounded-md border border-slate-300 bg-white px-2.5 text-xs"
            >
              <option value="">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={exportArrearsCsv}
              className="min-h-[38px] inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[38px] inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase">
              <tr>
                <th className="py-2.5 px-3">Student</th>
                <th className="py-2.5 px-3">Class</th>
                <th className="py-2.5 px-3 text-right">Billed</th>
                <th className="py-2.5 px-3 text-right">Paid</th>
                <th className="py-2.5 px-3 text-right">Balance (UGX)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!arrears || arrears.studentsInArrears.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    No students currently in arrears.
                  </td>
                </tr>
              ) : (
                arrears.studentsInArrears.map((r) => (
                  <tr key={r.studentId}>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      {r.fullName}{' '}
                      <span className="font-mono text-[11px] text-slate-500">({r.admissionNo})</span>
                      {r.reportHeld && (
                        <span className="ml-1.5 text-[10px] font-semibold text-rose-700">
                          · Report hold
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{r.className}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {r.billedUgx.toLocaleString('en-UG')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {r.paidUgx.toLocaleString('en-UG')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-700 tabular-nums">
                      {r.balanceUgx.toLocaleString('en-UG')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Daily Collections */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 bg-slate-50 no-print">
          <h3 className="text-sm font-semibold text-slate-900">Daily Collections &amp; Receipts</h3>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="min-h-[38px] rounded-md border border-slate-300 px-2 font-mono text-xs"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="min-h-[38px] rounded-md border border-slate-300 px-2 font-mono text-xs"
            />
          </div>
        </div>
        {collections && (
          <div className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-600">Net Collected (after reversals)</span>
              <span className="font-mono text-base font-bold text-emerald-800 tabular-nums">
                UGX {collections.netTotalUgx.toLocaleString('en-UG')}
              </span>
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase">
                  <tr>
                    <th className="py-2 px-3">Receipt</th>
                    <th className="py-2 px-3">Student</th>
                    <th className="py-2 px-3">Method</th>
                    <th className="py-2 px-3">Cashier</th>
                    <th className="py-2 px-3 text-right">Amount (UGX)</th>
                    {canWrite && <th className="py-2 px-3 text-right no-print">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {collections.payments.length === 0 ? (
                    <tr>
                      <td colSpan={canWrite ? 6 : 5} className="py-6 text-center text-slate-500">
                        No payments in selected date range.
                      </td>
                    </tr>
                  ) : (
                    collections.payments.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2 px-3 font-mono font-semibold">{p.receiptNo}</td>
                        <td className="py-2 px-3 text-slate-900">{p.studentName}</td>
                        <td className="py-2 px-3 capitalize text-slate-700">
                          {p.paymentMethod.replace(/_/g, ' ')}
                          {p.isReversal ? ' (Reversal)' : ''}
                        </td>
                        <td className="py-2 px-3 text-slate-600">{p.receivedByName}</td>
                        <td
                          className={`py-2 px-3 text-right font-mono font-semibold tabular-nums ${
                            p.isReversal ? 'text-rose-700' : 'text-slate-900'
                          }`}
                        >
                          {p.isReversal ? '-' : ''}
                          {Math.abs(p.amountUgx).toLocaleString('en-UG')}
                        </td>
                        {canWrite && (
                          <td className="py-2 px-3 text-right no-print">
                            {!p.isReversal && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReverseTarget({ id: p.id, receiptNo: p.receiptNo });
                                  setReverseReason('');
                                }}
                                className="inline-flex items-center gap-1 rounded border border-rose-200 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
                              >
                                <RotateCcw className="h-3 w-3" />
                                Reverse
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {reverseTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Reverse Receipt {reverseTarget.receiptNo}
              </h3>
              <button
                type="button"
                onClick={() => setReverseTarget(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Financial entries are append-only. Reversing creates a compensating entry and keeps
              the original receipt in the audit trail.
            </p>
            <textarea
              rows={2}
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder="Enter reason for reversal (required)"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReverseTarget(null)}
                className="min-h-[40px] rounded-md border border-slate-300 px-3.5 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={reversing}
                onClick={() => void handleConfirmReverse()}
                className="min-h-[40px] rounded-md bg-rose-700 px-4 text-xs font-semibold text-white hover:bg-rose-800"
              >
                Confirm Reversal
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
