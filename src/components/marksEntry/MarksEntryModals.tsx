import { CheckCircle2, FileSpreadsheet, X } from 'lucide-react';
import type {
  AssessmentComponent,
  ExaminationPeriod,
  MarksheetRecord,
  StreamClass,
  SubjectDefinition,
} from '../../types';
import type { SubjectExcelImportResult } from '../../utils/excel';
import { getAssessmentLabel } from './marksEntryHelpers';

interface MarksEntryModalsProps {
  activeClass: StreamClass;
  activeExam: ExaminationPeriod;
  activeSubject: SubjectDefinition;
  isSingleAoi: boolean;
  availableCustomAssessments: Array<{ name: string; maxMarks: number }>;
  existingSheet?: MarksheetRecord;
  correctionModalOpen: boolean;
  correctionScope: AssessmentComponent;
  correctionReason: string;
  correctionSubmitting: boolean;
  correctionError: string | null;
  setCorrectionModalOpen: (v: boolean) => void;
  setCorrectionScope: (v: AssessmentComponent) => void;
  setCorrectionReason: (v: string) => void;
  setCorrectionError: (v: string | null) => void;
  onSubmitCorrectionRequest: (e: React.FormEvent) => void;
  excelPreview: SubjectExcelImportResult | null;
  setExcelPreview: (v: SubjectExcelImportResult | null) => void;
  onApplyExcelPreview: () => void;
  showAuditDrawer: boolean;
  setShowAuditDrawer: (v: boolean) => void;
}

export function MarksEntryModals({
  activeSubject,
  isSingleAoi,
  availableCustomAssessments,
  existingSheet,
  correctionModalOpen,
  correctionScope,
  correctionReason,
  correctionSubmitting,
  correctionError,
  setCorrectionModalOpen,
  setCorrectionScope,
  setCorrectionReason,
  setCorrectionError,
  onSubmitCorrectionRequest,
  excelPreview,
  setExcelPreview,
  onApplyExcelPreview,
  showAuditDrawer,
  setShowAuditDrawer,
}: MarksEntryModalsProps) {
  return (
    <>
      {correctionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4">
          <div className="w-full max-w-md max-h-[90dvh] flex flex-col rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 shrink-0">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Request DOS Correction Approval
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCorrectionModalOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={onSubmitCorrectionRequest} className="p-5 space-y-4 text-xs">
              {correctionError && (
                <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-800">
                  {correctionError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Assessment Component to Correct
                </label>
                <select
                  value={correctionScope}
                  onChange={(e) => setCorrectionScope(e.target.value as AssessmentComponent)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                >
                  <option value="all">{getAssessmentLabel('all', isSingleAoi)}</option>
                  <option value="u1">{getAssessmentLabel('u1', isSingleAoi)}</option>
                  {!isSingleAoi && (
                    <option value="u2">{getAssessmentLabel('u2', isSingleAoi)}</option>
                  )}
                  {!isSingleAoi && (
                    <option value="u3">{getAssessmentLabel('u3', isSingleAoi)}</option>
                  )}
                  <option value="eot">{getAssessmentLabel('eot', isSingleAoi)}</option>
                  {availableCustomAssessments.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Reason for Re-correcting Submitted Marks *
                </label>
                <textarea
                  rows={3}
                  required
                  value={correctionReason}
                  onChange={(e) => {
                    setCorrectionReason(e.target.value);
                    setCorrectionError(null);
                  }}
                  placeholder="e.g. Need to enter missing U3 mark for Okot Emmanuel or correct mark transcription error."
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-800 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setCorrectionModalOpen(false)}
                  className="rounded-md border border-slate-300 bg-white px-3.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={correctionSubmitting}
                  className="rounded-md bg-blue-900 px-4 py-1.5 font-semibold text-white hover:bg-blue-950 disabled:opacity-50"
                >
                  {correctionSubmitting ? 'Sending Request...' : 'Send Request to DOS'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {excelPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4">
          <div className="w-full max-w-3xl rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden max-h-[90dvh] flex flex-col">
            <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <FileSpreadsheet className="h-5 w-5 text-emerald-700 shrink-0" />
                <div className="min-w-0">
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Confirm Excel Marksheet Import · {activeSubject.name}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExcelPreview(null)}
                className="p-2 text-slate-400 hover:text-slate-700 shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto text-xs space-y-3">
              <div className="border border-slate-200 rounded overflow-x-auto">
                <table className="w-full min-w-[480px] text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-700">
                      <th className="py-2 px-3">Row</th>
                      <th className="py-2 px-3">Adm No</th>
                      <th className="py-2 px-3">Excel Name</th>
                      <th className="py-2 px-3">Matched Student</th>
                      <th className="py-2 px-3">Validation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {excelPreview.rows.map((r) => (
                      <tr key={r.rowNumber}>
                        <td className="py-2 px-3 font-mono text-slate-500">{r.rowNumber}</td>
                        <td className="py-2 px-3 font-mono">{r.admissionNo || '—'}</td>
                        <td className="py-2 px-3">{r.studentName}</td>
                        <td className="py-2 px-3 font-medium">
                          {r.matchedStudentName ?? <span className="text-red-700">No match</span>}
                        </td>
                        <td className="py-2 px-3">
                          {r.status === 'matched' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Ready
                            </span>
                          ) : (
                            <span className="text-red-700">{r.reason}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 shrink-0">
              <button
                type="button"
                onClick={() => setExcelPreview(null)}
                className="w-full sm:w-auto rounded-md border border-slate-300 bg-white px-3.5 py-2 sm:py-1.5 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={excelPreview.matchedCount === 0}
                onClick={onApplyExcelPreview}
                className="w-full sm:w-auto rounded-md bg-blue-900 px-4 py-2 sm:py-1.5 text-xs font-medium text-white hover:bg-blue-950 disabled:opacity-40"
              >
                Apply {excelPreview.matchedCount} Matched Rows
              </button>
            </div>
          </div>
        </div>
      )}

      {showAuditDrawer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden max-h-[90dvh] flex flex-col">
            <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 shrink-0">
              <h3 className="font-display text-base font-bold text-slate-900">
                Marksheet Audit Trail · {activeSubject.name}
              </h3>
              <button
                type="button"
                onClick={() => setShowAuditDrawer(false)}
                className="p-2 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-xs">
              {!existingSheet || existingSheet.auditHistory.length === 0 ? (
                <p className="text-slate-500">No saved events for this marksheet yet.</p>
              ) : (
                [...existingSheet.auditHistory].reverse().map((ev) => (
                  <div key={ev.id} className="rounded-md border border-slate-200 p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900">{ev.action}</span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {new Date(ev.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-slate-600">{ev.details}</p>
                    <p className="text-[11px] text-slate-400">
                      By {ev.actorName} ({ev.actorRole.toUpperCase()})
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
