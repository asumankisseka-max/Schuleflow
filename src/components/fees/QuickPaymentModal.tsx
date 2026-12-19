import { useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, CameraOff, CheckCircle2, Loader2, Printer, Search, X } from 'lucide-react';
import { apiFetch } from '../../utils/apiClient';

interface QuickPaymentModalProps {
  open: boolean;
  schoolId: string;
  onClose: () => void;
  onRecorded: () => void;
}

interface LookupStudent {
  id: string;
  fullName: string;
  admissionNo: string;
  className: string;
  balanceUgx: number;
}

interface ReceiptResult {
  payment: {
    id: string;
    receiptNo: string;
    amountUgx: number;
    paymentMethod: string;
    reference?: string | null;
    payerName?: string | null;
    paidAt: string;
  };
  studentName: string;
  balanceUgx: number;
}

export function QuickPaymentModal({
  open,
  schoolId,
  onClose,
  onRecorded,
}: QuickPaymentModalProps) {
  const scannerId = 'sf-fees-qr-reader';
  const html5Ref = useRef<Html5Qrcode | null>(null);
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<LookupStudent[]>([]);
  const [selected, setSelected] = useState<LookupStudent | null>(null);
  const [scanning, setScanning] = useState(false);
  const [amountUgx, setAmountUgx] = useState('');
  const [method, setMethod] = useState<
    'cash' | 'bank_deposit' | 'mobile_money_manual' | 'cheque' | 'bursary' | 'adjustment'
  >('cash');
  const [reference, setReference] = useState('');
  const [payerName, setPayerName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReceiptResult | null>(null);

  const stopCamera = useCallback(async () => {
    if (html5Ref.current) {
      try {
        if (html5Ref.current.isScanning) await html5Ref.current.stop();
        html5Ref.current.clear();
      } catch {
        // ignore
      }
      html5Ref.current = null;
    }
    setScanning(false);
  }, []);

  useEffect(() => {
    if (!open) {
      void stopCamera();
      setReceipt(null);
      setSelected(null);
      setError(null);
      setAmountUgx('');
      setReference('');
      setPayerName('');
      setMatches([]);
      setQuery('');
    }
    return () => {
      void stopCamera();
    };
  }, [open, stopCamera]);

  if (!open) return null;

  const runLookup = async (params: { q?: string; rawQr?: string }) => {
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (params.q) qs.set('q', params.q);
      if (params.rawQr) qs.set('rawQr', params.rawQr);
      const res = await apiFetch<{ students: LookupStudent[] }>(
        `/api/v1/schools/${encodeURIComponent(schoolId)}/fees/lookup?${qs.toString()}`
      );
      const list = res.students ?? [];
      setMatches(list);
      if (params.rawQr && list[0]) {
        setSelected(list[0]);
        await stopCamera();
      } else if (list.length === 0) {
        setError('No matching student found.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Student lookup failed.');
    }
  };

  const startCamera = async () => {
    setError(null);
    try {
      await stopCamera();
      const instance = new Html5Qrcode(scannerId);
      html5Ref.current = instance;
      await instance.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 200, height: 200 } },
        (decoded) => {
          void runLookup({ rawQr: decoded });
        },
        () => undefined
      );
      setScanning(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open camera.');
      setScanning(false);
    }
  };

  const handleRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const amt = Number(amountUgx);
    if (!Number.isInteger(amt) || amt <= 0) {
      setError('Enter a whole UGX amount greater than 0 (no decimals).');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<ReceiptResult>(
        `/api/v1/schools/${encodeURIComponent(schoolId)}/fees/payments`,
        {
          method: 'POST',
          body: JSON.stringify({
            studentId: selected.id,
            amountUgx: amt,
            paymentMethod: method,
            reference: reference.trim() || undefined,
            payerName: payerName.trim() || undefined,
            idempotencyKey: `pay_${Date.now()}_${selected.id}_${amt}`,
          }),
        }
      );
      setReceipt(res);
      onRecorded();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record payment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4">
      <div className="w-full max-w-lg max-h-[92dvh] flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200 bg-slate-50 shrink-0 no-print">
          <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
            {receipt ? 'Payment Receipt' : 'Record Manual Fee Payment'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-200"
            aria-label="Close payment modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-800">
              {error}
            </div>
          )}

          {receipt ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 flex items-center gap-2 text-emerald-900 font-semibold">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Payment recorded · Receipt {receipt.payment.receiptNo}
              </div>
              <div className="rounded-lg border border-slate-200 p-4 space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500">Student</span>
                  <span className="font-semibold text-slate-900">{receipt.studentName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Receipt No</span>
                  <span className="font-mono font-bold text-slate-900">
                    {receipt.payment.receiptNo}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Amount Paid</span>
                  <span className="font-mono font-bold text-emerald-800 tabular-nums">
                    UGX {receipt.payment.amountUgx.toLocaleString('en-UG')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Method</span>
                  <span className="capitalize text-slate-900">
                    {receipt.payment.paymentMethod.replace(/_/g, ' ')}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2">
                  <span className="text-slate-500">Remaining Balance</span>
                  <span className="font-mono font-bold tabular-nums text-slate-900">
                    UGX {receipt.balanceUgx.toLocaleString('en-UG')}
                  </span>
                </div>
              </div>
              <div className="flex justify-end gap-2 no-print">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[42px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-4 font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print Receipt
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[42px] rounded-md bg-blue-900 px-4 font-semibold text-white hover:bg-blue-800"
                >
                  Done
                </button>
              </div>
            </div>
          ) : !selected ? (
            <div className="space-y-3">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search name or admission no..."
                  className="flex-1 min-h-[44px] rounded-md border border-slate-300 px-3 text-sm"
                />
                <button
                  type="button"
                  onClick={() => void runLookup({ q: query })}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-4 font-semibold text-white hover:bg-blue-800"
                >
                  <Search className="h-4 w-4" />
                  Find
                </button>
              </div>

              <div
                id={scannerId}
                className={scanning ? 'w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-950 min-h-[200px]' : 'hidden'}
              />
              <button
                type="button"
                onClick={() => (scanning ? void stopCamera() : void startCamera())}
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-md border border-slate-300 bg-white font-semibold text-slate-800 hover:bg-slate-50"
              >
                {scanning ? <CameraOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
                {scanning ? 'Stop QR Camera' : 'Scan Student ID QR'}
              </button>

              {matches.length > 0 && (
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {matches.map((stu) => (
                    <button
                      key={stu.id}
                      type="button"
                      onClick={() => setSelected(stu)}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-slate-50"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">{stu.fullName}</p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {stu.className} · {stu.admissionNo}
                        </p>
                      </div>
                      <span className="font-mono font-semibold tabular-nums text-slate-900">
                        Bal: UGX {stu.balanceUgx.toLocaleString('en-UG')}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleRecord} className="space-y-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-900">{selected.fullName}</p>
                  <p className="font-mono text-[11px] text-slate-500">
                    {selected.className} · {selected.admissionNo} · Current Balance: UGX{' '}
                    {selected.balanceUgx.toLocaleString('en-UG')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="text-xs font-medium text-blue-900 underline"
                >
                  Change
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Amount (UGX) *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    step={1}
                    value={amountUgx}
                    onChange={(e) => setAmountUgx(e.target.value)}
                    placeholder="e.g. 450000"
                    className="w-full min-h-[44px] rounded-md border border-slate-300 px-3 font-mono tabular-nums text-sm"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Payment Method *</label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value as typeof method)}
                    className="w-full min-h-[44px] rounded-md border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="cash">Cash</option>
                    <option value="bank_deposit">Bank Deposit</option>
                    <option value="mobile_money_manual">Mobile Money (Manual)</option>
                    <option value="cheque">Cheque</option>
                    <option value="bursary">Bursary</option>
                    <option value="adjustment">Adjustment</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Bank Slip / Reference
                  </label>
                  <input
                    type="text"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    placeholder="Optional receipt/slip ref"
                    className="w-full min-h-[44px] rounded-md border border-slate-300 px-3 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Payer Name</label>
                  <input
                    type="text"
                    value={payerName}
                    onChange={(e) => setPayerName(e.target.value)}
                    placeholder="Parent / guardian name"
                    className="w-full min-h-[44px] rounded-md border border-slate-300 px-3"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] rounded-md border border-slate-300 px-4 font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-5 font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Payment &amp; Issue Receipt
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
