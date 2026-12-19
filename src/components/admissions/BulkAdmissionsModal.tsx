import { useState } from 'react';
import { CheckCircle2, Loader2, Upload, X } from 'lucide-react';
import { apiFetch } from '../../utils/apiClient';

interface BulkAdmissionsModalProps {
  open: boolean;
  schoolId: string;
  academicYear: string;
  termName: string;
  onClose: () => void;
  onImported: () => void;
}

interface ParsedAdmissionRow {
  fullName: string;
  gender: 'M' | 'F';
  dateOfBirth?: string;
  className: string;
  academicYear: string;
  term: string;
  guardianName?: string;
  guardianPhone?: string;
  relationship?: string;
}

interface BulkResponse {
  dryRun?: boolean;
  validCount?: number;
  errorCount?: number;
  importedCount?: number;
  errors?: Array<{ rowIndex: number; message: string }>;
}

export function BulkAdmissionsModal({
  open,
  schoolId,
  academicYear,
  termName,
  onClose,
  onImported,
}: BulkAdmissionsModalProps) {
  const [rawText, setRawText] = useState('');
  const [rows, setRows] = useState<ParsedAdmissionRow[]>([]);
  const [response, setResponse] = useState<BulkResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const parseRows = (text: string): ParsedAdmissionRow[] => {
    const out: ParsedAdmissionRow[] = [];
    for (const line of text.split(/\r?\n/)) {
      const clean = line.trim();
      if (!clean || /^full.?name/i.test(clean)) continue;
      const parts = clean.split(/[,\t]+/).map((p) => p.trim().replace(/^"|"$/g, ''));
      const fullName = parts[0] || '';
      const genderRaw = (parts[1] || 'F').toUpperCase().startsWith('M') ? 'M' : 'F';
      const className = parts[2] || '';
      if (!fullName || !className) continue;
      out.push({
        fullName,
        gender: genderRaw,
        className,
        academicYear,
        term: termName,
        guardianName: parts[3] || undefined,
        guardianPhone: parts[4] || undefined,
        relationship: 'Parent / Guardian',
      });
    }
    return out;
  };

  const handlePreview = async () => {
    const parsed = parseRows(rawText);
    if (parsed.length === 0) {
      setError('Paste rows as: FullName, Gender (M/F), ClassName, GuardianName, GuardianPhone');
      return;
    }
    setRows(parsed);
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<BulkResponse>(
        `/api/v1/schools/${encodeURIComponent(schoolId)}/admissions/bulk-import`,
        {
          method: 'POST',
          body: JSON.stringify({ dryRun: true, rows: parsed }),
        }
      );
      setResponse({ ...res, dryRun: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Preview failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async () => {
    if (rows.length === 0) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<BulkResponse>(
        `/api/v1/schools/${encodeURIComponent(schoolId)}/admissions/bulk-import`,
        {
          method: 'POST',
          body: JSON.stringify({ dryRun: false, rows }),
        }
      );
      setResponse({ ...res, dryRun: false });
      onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk import failed.');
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
              Bulk Admissions Import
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
            Paste CSV lines: <span className="font-mono">FullName, M/F, ClassName, GuardianName, GuardianPhone</span>.
          </p>

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-800">
              {error}
            </div>
          )}

          {response && !response.dryRun ? (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-emerald-900 font-semibold">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Imported {response.importedCount ?? rows.length} learner(s) successfully.
            </div>
          ) : (
            <textarea
              rows={7}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                setResponse(null);
              }}
              placeholder={'Grace Atim, F, S.1 A, Peter Atim, +256772111222\nJoel Okello, M, S.1 A, Mary Okello, +256782333444'}
              className="w-full rounded-md border border-slate-300 p-3 font-mono text-xs"
            />
          )}

          {response?.dryRun && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 space-y-1 text-blue-950">
              <p>
                Preview complete: <strong>{response.validCount ?? rows.length}</strong> valid ·{' '}
                <strong>{response.errorCount ?? 0}</strong> errors.
              </p>
              {response.errors && response.errors.length > 0 && (
                <ul className="list-disc pl-4 text-rose-800">
                  {response.errors.slice(0, 8).map((er, i) => (
                    <li key={i}>
                      Row {er.rowIndex + 1}: {er.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 px-4 py-3 border-t border-slate-200 bg-slate-50 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-md border border-slate-300 bg-white px-4 text-xs font-medium"
          >
            {response && !response.dryRun ? 'Done' : 'Cancel'}
          </button>
          {!response ? (
            <button
              type="button"
              disabled={loading}
              onClick={() => void handlePreview()}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-4 text-xs font-semibold text-white"
            >
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Preview
            </button>
          ) : response.dryRun ? (
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleConfirm()}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-4 text-xs font-semibold text-white"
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
