import { X } from 'lucide-react';
import type { StreamClass } from '../../types';
import type { StudentDirectoryImportRow } from '../../utils/excel';
import { formatStudentId } from '../../utils/idGenerator';

interface StudentImportModalProps {
  importRows: StudentDirectoryImportRow[] | null;
  importClassId: string;
  scopedClasses: StreamClass[];
  schoolInitials: string;
  nextStudentSeqStart: number;
  onChangeImportClassId: (classId: string) => void;
  onClose: () => void;
  onConfirmImport: () => void;
}

export function StudentImportModal({
  importRows,
  importClassId,
  scopedClasses,
  schoolInitials,
  nextStudentSeqStart,
  onChangeImportClassId,
  onClose,
  onConfirmImport,
}: StudentImportModalProps) {
  if (!importRows) return null;

  const validCount = importRows.filter(
    (r) => !r.isDuplicate && !r.phoneInvalid && r.fullName
  ).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4">
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden max-h-[90dvh] flex flex-col">
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200">
          <div className="min-w-0">
            <h3 className="font-display text-base font-bold text-slate-900">
              Preview Bulk Student Import
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Assign Imported Students to Class
            </label>
            <select
              value={importClassId}
              onChange={(e) => onChangeImportClassId(e.target.value)}
              className="w-full rounded border border-slate-300 px-2.5 py-2 sm:py-1.5 text-slate-900"
            >
              {scopedClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.level === 'olevel' ? "O'Level" : "A'Level"})
                </option>
              ))}
            </select>
          </div>

          <div className="border border-slate-200 rounded overflow-x-auto">
            <table className="w-full min-w-[540px] text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-700">
                  <th className="py-2 px-3">Student ID</th>
                  <th className="py-2 px-3">Adm No</th>
                  <th className="py-2 px-3">Name</th>
                  <th className="py-2 px-3">Gender</th>
                  <th className="py-2 px-3">Parent Phone (+256)</th>
                  <th className="py-2 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {(() => {
                  let seqOffset = 0;
                  return importRows.map((row) => {
                    const isReady = !row.isDuplicate && !row.phoneInvalid && Boolean(row.fullName);
                    const projectedId = isReady
                      ? formatStudentId(schoolInitials, nextStudentSeqStart + seqOffset++)
                      : '—';
                    return (
                      <tr key={row.rowNumber}>
                        <td className="py-2 px-3 font-mono font-semibold text-blue-900">
                          {projectedId}
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-600">
                          {row.admissionNo || `Auto (${projectedId})`}
                        </td>
                        <td className="py-2 px-3">{row.fullName || 'Missing'}</td>
                        <td className="py-2 px-3 font-mono">{row.gender}</td>
                        <td className="py-2 px-3 font-mono">
                          {row.phoneInvalid ? (
                            <span className="text-red-700">{row.parentContact || 'Invalid'}</span>
                          ) : (
                            row.parentContact || '—'
                          )}
                        </td>
                        <td className="py-2 px-3">
                          {row.isDuplicate ? (
                            <span className="text-amber-700 font-medium">Duplicate / Skipped</span>
                          ) : row.phoneInvalid ? (
                            <span className="text-red-700 font-medium">Invalid Ugandan Phone</span>
                          ) : !row.fullName ? (
                            <span className="text-red-700 font-medium">Missing Name</span>
                          ) : (
                            <span className="text-emerald-700 font-medium">Ready to Import</span>
                          )}
                        </td>
                      </tr>
                    );
                  });
                })()}
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto rounded-md border border-slate-300 bg-white px-3.5 py-2 sm:py-1.5 text-xs font-medium text-slate-700"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={validCount === 0}
            onClick={onConfirmImport}
            className="w-full sm:w-auto rounded-md bg-blue-900 px-4 py-2 sm:py-1.5 text-xs font-medium text-white hover:bg-blue-950 disabled:opacity-40"
          >
            Import {validCount} Students
          </button>
        </div>
      </div>
    </div>
  );
}
