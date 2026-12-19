import { CheckCircle2, Printer, QrCode, UserPlus } from 'lucide-react';

export interface AdmissionResultPayload {
  student: {
    id: string;
    fullName: string;
    admissionNo: string;
    className?: string;
    classId?: string;
  };
  qrTokenHint?: string | null;
  activationSlips?: Array<{
    parentName: string;
    phone: string;
    username: string;
    activationCode: string;
    schoolCode?: string;
  }>;
  invoice?: { invoiceNumber?: string; totalAmountUgx?: number } | null;
}

interface AdmissionResultSheetProps {
  result: AdmissionResultPayload;
  onAdmitAnother: () => void;
  onDone: () => void;
}

export function AdmissionResultSheet({
  result,
  onAdmitAnother,
  onDone,
}: AdmissionResultSheetProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2 text-emerald-800">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Learner Admitted Successfully
            </h3>
            <p className="text-xs text-slate-600">
              Admission No:{' '}
              <span className="font-mono font-bold text-slate-900">
                {result.student.admissionNo}
              </span>
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 font-semibold text-slate-800 hover:bg-slate-50 no-print"
        >
          <Printer className="h-3.5 w-3.5" />
          Print Summary &amp; Slips
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] text-slate-500">Learner</p>
          <p className="font-semibold text-slate-900 mt-0.5">{result.student.fullName}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] text-slate-500">Admission Number</p>
          <p className="font-mono font-bold text-blue-900 mt-0.5">{result.student.admissionNo}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] text-slate-500">Student ID QR</p>
          <p className="font-mono text-slate-800 mt-0.5 flex items-center gap-1">
            <QrCode className="h-3.5 w-3.5 text-slate-500" />
            {result.qrTokenHint || 'Issued'}
          </p>
        </div>
      </div>

      {result.invoice && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] text-slate-500">Opening Fee Invoice</p>
          <p className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
            {result.invoice.invoiceNumber || 'Invoice created'}
            {typeof result.invoice.totalAmountUgx === 'number'
              ? ` · UGX ${result.invoice.totalAmountUgx.toLocaleString('en-UG')}`
              : ''}
          </p>
        </div>
      )}

      {result.activationSlips && result.activationSlips.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-sm font-semibold text-slate-900">Guardian Activation Slips</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {result.activationSlips.map((slip, idx) => (
              <div
                key={`${slip.username}-${idx}`}
                className="rounded-lg border border-slate-300 p-3.5 space-y-1"
              >
                <p className="font-semibold text-slate-900">{slip.parentName}</p>
                <p className="font-mono text-slate-600">{slip.phone}</p>
                {slip.schoolCode && (
                  <p className="font-mono text-slate-700">School Code: {slip.schoolCode}</p>
                )}
                <p className="font-mono text-slate-700">Username: {slip.username}</p>
                <p className="font-mono font-bold text-blue-900">
                  Activation Code: {slip.activationCode}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-200 no-print">
        <button
          type="button"
          onClick={onDone}
          className="min-h-[42px] rounded-md border border-slate-300 bg-white px-4 font-semibold text-slate-700 hover:bg-slate-50"
        >
          View Admissions List
        </button>
        <button
          type="button"
          onClick={onAdmitAnother}
          className="min-h-[42px] inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-4 font-semibold text-white hover:bg-blue-800"
        >
          <UserPlus className="h-3.5 w-3.5" />
          Admit Another Learner
        </button>
      </div>
    </div>
  );
}
