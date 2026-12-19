import { useState } from 'react';
import { CheckCircle2, Loader2, Upload, X } from 'lucide-react';
import { apiFetch } from '../../utils/apiClient';

interface OpeningBalanceImportModalProps {
  open: boolean;
  schoolId: string;
  onClose: () => void;
  onImported: () => void;
}

interface ParsedRow {
  admissionNo: string;
  amountUgx: number;
  description?: string;
}

interface ImportPreviewResponse {
  dryRun: boolean;
  matchedCount?: number;
  unmatchedCount?: number;
  importedCount?: number;
  results?: Array<{ admissionNo: string; status: string; message?: string; amountUgx?: number }>;
}

export function OpeningBalanceImportModal({
  open,
  schoolId,
  onClose,
  onImported,
}: OpeningBalanceImportModalProps) {
  const [rawText, setRawText] = useState('');
  const [parsedRows, setParsedRows] = useState<ParsedRow[]>([]);
  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const parseCsvText = (text: string): ParsedRow[] => {
    const out: ParsedRow[] = [];
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      if (/^admission/i.test(line)) continue;
      const parts = line.split(/[,\t]+/).map((p) => p.trim().replace(/^"|"$/g, ''));
      const admissionNo = parts[0];
      const amt = Math.round(Number((parts[1] || '').replace(/[^\d-]/g, '')));
      if (!admissionNo || !Number.isInteger(amt)) continue;
      out.push({
        admissionNo,
        amountUgx: amt,
        description: parts[2] || 'Opening balance',
      });
    }
    return out;
  };

  const handlePreview = async () => {
    const rows = parseCsvText(rawText);
    if (rows.length === 0) {
      setError('Paste lines in the format: ADMISSION_NO, AMOUNT_UGX, DESCRIPTION');
      return;
    }
    setParsedRows(rows);
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<ImportPreviewResponse>(
        `/api/v1/schools/${encodeURIComponent(schoolId)}/fees/opening-balances/import`,
        {
          method: 'POST',
          body: JSON.stringify({ dryRun: true, rows }),
        }
      );
      setPreview(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Preview failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async () => {
    if (parsedRows.length === 0) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<ImportPreviewResponse>(
        `/api/v1/schools/${encodeURIComponent(schoolId)}/fees/opening-balances/import`,
        {
          method: 'POST',
          body: JSON.stringify({ dryRun: false, rows: parsedRows }),
        }
      );
      setPreview(res);
      onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4">
      <div className="w-full max-w-xl max-h-[90dvh] flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200 bg-slate-50 shrink-0">
          <div className="flex items-center gap-2">
            <Upload className="h-4 w-4 text-blue-900" />
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
              Import Opening Fee Balances
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto text-xs">
          <p className="text-slate-600">
            Paste CSV rows as <span className="font-mono">AdmissionNo, AmountUGX, Description</span>.
            Positive numbers are balances owed (debit); negative numbers are credits.
          </p>

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-800">
              {error}
            </div>
          )}

          {!preview || preview.dryRun ? (
            <textarea
              rows={7}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                setPreview(null);
              }}
              placeholder={'JIS/2026/001, 250000, Term II balance\nJIS/2026/002, 120000, Term II balance'}
              className="w-full rounded-md border border-slate-300 p-3 font-mono text-xs"
            />
          ) : (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-emerald-900 font-semibold">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Opening balances imported ({preview.importedCount ?? parsedRows.length} entries).
            </div>
          )}

          {preview && preview.dryRun && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-blue-950">
              Preview ready: <strong>{parsedRows.length}</strong> parsed row(s).
              {typeof preview.matchedCount === 'number' && (
                <span>
                  {' '}
                  Matched: <strong>{preview.matchedCount}</strong> · Unmatched:{' '}
                  <strong>{preview.unmatchedCount ?? 0}</strong>.
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 px-4 py-3 border-t border-slate-200 bg-slate-50 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-md border border-slate-300 bg-white px-4 text-xs font-medium text-slate-700"
          >
            {preview && !preview.dryRun ? 'Done' : 'Cancel'}
          </button>
          {(!preview || !preview.dryRun) && !preview ? (
            <button
              type="button"
              disabled={loading}
              onClick={() => void handlePreview()}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-4 text-xs font-semibold text-white hover:bg-blue-800"
            >
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Preview
            </button>
          ) : preview?.dryRun ? (
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleConfirm()}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Confirm Import
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
