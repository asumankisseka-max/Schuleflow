import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Upload, X } from 'lucide-react';
import { apiFetch } from '../../utils/apiClient';

interface GuardianImportModalProps {
  open: boolean;
  schoolId: string;
  onClose: () => void;
  onImported: () => void;
}

interface ImportGroupCandidate {
  phone: string;
  fullName: string;
  existingParentId: string | null;
  students: Array<{
    studentId: string;
    fullName: string;
    admissionNo: string;
    className: string;
    alreadyLinked: boolean;
  }>;
}

interface ImportPreviewResponse {
  totalGroups: number;
  newGuardianAccounts: number;
  existingMatches: number;
  candidates: ImportGroupCandidate[];
}

interface ImportConfirmResponse {
  createdParents: number;
  createdLinks: number;
}

export function GuardianImportModal({
  open,
  schoolId,
  onClose,
  onImported,
}: GuardianImportModalProps) {
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
  const [result, setResult] = useState<ImportConfirmResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError(null);
    setResult(null);
    apiFetch<ImportPreviewResponse>(
      `/api/v1/schools/${encodeURIComponent(schoolId)}/guardians/import-preview`
    )
      .then((res) => {
        if (active) setPreview(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load import preview.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, schoolId]);

  if (!open) return null;

  const handleConfirm = async () => {
    setConfirming(true);
    setError(null);
    try {
      const res = await apiFetch<ImportConfirmResponse>(
        `/api/v1/schools/${encodeURIComponent(schoolId)}/guardians/import-confirm`,
        { method: 'POST' }
      );
      setResult(res);
      onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4">
      <div className="w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Upload className="h-4 w-4 text-blue-900 shrink-0" />
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
              Import Guardians from Student Records
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-200"
            aria-label="Close import modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
          <p className="text-slate-600 leading-relaxed">
            Reads parent names and phone numbers saved on existing student profiles to create and
            link guardian accounts. Siblings sharing the same phone number are grouped under one
            guardian account automatically.
          </p>

          {error && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="flex items-center gap-2 py-8 justify-center text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Scanning student records...
            </div>
          ) : result ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 space-y-2 text-emerald-900">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <CheckCircle2 className="h-4 w-4" />
                Import Complete
              </div>
              <p className="tabular-nums">
                Created <strong>{result.createdParents}</strong> guardian account(s) and{' '}
                <strong>{result.createdLinks}</strong> student link(s).
              </p>
            </div>
          ) : preview ? (
            <>
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">Phone Groups</div>
                  <div className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                    {preview.totalGroups}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">New Accounts</div>
                  <div className="font-mono text-lg font-bold text-blue-900 tabular-nums">
                    {preview.newGuardianAccounts}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">Existing Matches</div>
                  <div className="font-mono text-lg font-bold text-emerald-800 tabular-nums">
                    {preview.existingMatches}
                  </div>
                </div>
              </div>

              {preview.candidates.length === 0 ? (
                <p className="py-6 text-center text-slate-500">
                  No unimported legacy guardian records were found.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                      <tr>
                        <th className="py-2 px-3">Guardian</th>
                        <th className="py-2 px-3">Phone</th>
                        <th className="py-2 px-3">Students</th>
                        <th className="py-2 px-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {preview.candidates.slice(0, 60).map((group) => (
                        <tr key={group.phone}>
                          <td className="py-2 px-3 font-medium text-slate-900">{group.fullName}</td>
                          <td className="py-2 px-3 font-mono text-slate-700">{group.phone}</td>
                          <td className="py-2 px-3 text-slate-700">
                            {group.students
                              .filter((s) => !s.alreadyLinked)
                              .map((s) => `${s.fullName} (${s.className})`)
                              .join(', ')}
                          </td>
                          <td className="py-2 px-3 text-slate-600">
                            {group.existingParentId ? 'Link existing' : 'Create & link'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : null}
        </div>

        <div className="flex items-center justify-end gap-2 px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] sm:min-h-[38px] rounded-md border border-slate-300 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            {result ? 'Done' : 'Cancel'}
          </button>
          {!result && preview && preview.candidates.length > 0 && (
            <button
              type="button"
              disabled={confirming}
              onClick={() => void handleConfirm()}
              className="min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-4 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {confirming && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Confirm Import
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
