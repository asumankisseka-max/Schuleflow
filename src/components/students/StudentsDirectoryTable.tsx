import { FileText, History, Trash2, User, UserCheck, UserX } from 'lucide-react';
import type { StreamClass, StudentProfile, SubjectCombination } from '../../types';

interface StudentsDirectoryTableProps {
  canEdit: boolean;
  showAlevel: boolean;
  filteredStudents: StudentProfile[];
  selectedIds: string[];
  confirmDeleteId: string | null;
  classMap: Map<string, StreamClass>;
  comboMap: Map<string, SubjectCombination>;
  hasDeleteHandler: boolean;
  onToggleSelectAll: () => void;
  onToggleOne: (id: string) => void;
  onSetConfirmDeleteId: (id: string | null) => void;
  onOpenEditModal: (stu: StudentProfile) => void;
  onDeleteStudent?: (studentId: string) => void;
  onViewHistory: (studentId: string) => void;
  onViewReportCard: (classId: string, studentId: string) => void;
}

export function StudentsDirectoryTable({
  canEdit,
  showAlevel,
  filteredStudents,
  selectedIds,
  confirmDeleteId,
  classMap,
  comboMap,
  hasDeleteHandler,
  onToggleSelectAll,
  onToggleOne,
  onSetConfirmDeleteId,
  onOpenEditModal,
  onDeleteStudent,
  onViewHistory,
  onViewReportCard,
}: StudentsDirectoryTableProps) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      {/* Mobile Card View */}
      <div className="md:hidden divide-y divide-slate-200">
        {canEdit && filteredStudents.length > 0 && (
          <div className="flex items-center justify-between px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-xs">
            <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={
                  filteredStudents.length > 0 && selectedIds.length === filteredStudents.length
                }
                onChange={onToggleSelectAll}
              />
              <span>Select all ({filteredStudents.length})</span>
            </label>
            {selectedIds.length > 0 && (
              <span className="font-semibold text-blue-900">{selectedIds.length} selected</span>
            )}
          </div>
        )}
        {filteredStudents.length === 0 ? (
          <div className="py-10 px-4 text-center text-xs text-slate-500">
            No students match the selected filters.
          </div>
        ) : (
          filteredStudents.map((stu) => {
            const cls = classMap.get(stu.classId);
            const combo = stu.combinationId ? comboMap.get(stu.combinationId) : undefined;
            return (
              <div key={stu.id} className="p-3.5 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {canEdit && (
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(stu.id)}
                        onChange={() => onToggleOne(stu.id)}
                        aria-label={`Select ${stu.fullName}`}
                        className="mt-1 shrink-0"
                      />
                    )}
                    <div className="h-9 w-9 rounded bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                      {stu.photoDataUrl || stu.photoUrl ? (
                        <img
                          src={stu.photoDataUrl || stu.photoUrl || undefined}
                          alt={stu.fullName}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <User className="h-4 w-4 text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{stu.fullName}</div>
                      <div className="font-mono text-[11px] text-slate-600">
                        {stu.studentId || stu.admissionNo}
                        {stu.studentId && stu.admissionNo && stu.studentId !== stu.admissionNo
                          ? ` · Adm: ${stu.admissionNo}`
                          : ''}{' '}
                        · {stu.gender}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium capitalize shrink-0 ${
                      stu.status === 'active'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : stu.status === 'transferred'
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                    }`}
                  >
                    {stu.status}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                  <span>
                    <strong className="text-slate-800">{cls?.name ?? 'Unassigned'}</strong> ·{' '}
                    {cls?.level === 'olevel' ? "O'Level" : "A'Level"}
                    {showAlevel && combo ? ` · ${combo.code}` : ''}
                  </span>
                  {(stu.parentName || stu.parentContact) && (
                    <span className="text-slate-500">
                      {stu.parentName || ''}
                      {stu.parentContact ? ` (${stu.parentContact})` : ''}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onViewHistory(stu.id)}
                    className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <History className="h-3 w-3 text-blue-800" />
                    <span>History</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onViewReportCard(stu.classId, stu.id)}
                    className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <FileText className="h-3 w-3 text-slate-600" />
                    <span>Report</span>
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => onOpenEditModal(stu)}
                      className="rounded border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-blue-800 hover:bg-blue-50"
                    >
                      Edit
                    </button>
                  )}
                  {canEdit &&
                    hasDeleteHandler &&
                    (confirmDeleteId === stu.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteStudent?.(stu.id);
                            onSetConfirmDeleteId(null);
                          }}
                          className="rounded bg-red-700 px-2.5 py-1.5 text-[11px] font-medium text-white"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => onSetConfirmDeleteId(null)}
                          className="rounded border border-slate-200 bg-white px-2 py-1.5 text-[11px] text-slate-600"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSetConfirmDeleteId(stu.id)}
                        aria-label={`Delete ${stu.fullName}`}
                        className="ml-auto rounded border border-slate-200 bg-white p-1.5 text-slate-400 hover:text-red-700 hover:border-red-200"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ))}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
              {canEdit && (
                <th className="py-2.5 px-3 w-9">
                  <input
                    type="checkbox"
                    checked={
                      filteredStudents.length > 0 && selectedIds.length === filteredStudents.length
                    }
                    onChange={onToggleSelectAll}
                    aria-label="Select all students"
                  />
                </th>
              )}
              <th className="py-2.5 px-3">Student ID / Adm No.</th>
              <th className="py-2.5 px-3">Student Name</th>
              <th className="py-2.5 px-3">Gender</th>
              <th className="py-2.5 px-3">Class / Stream</th>
              {showAlevel && <th className="py-2.5 px-3">Combination</th>}
              <th className="py-2.5 px-3">Parent Contact</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filteredStudents.length === 0 ? (
              <tr>
                <td colSpan={showAlevel ? 9 : 8} className="py-10 text-center text-slate-500">
                  No students match the selected filters.
                </td>
              </tr>
            ) : (
              filteredStudents.map((stu) => {
                const cls = classMap.get(stu.classId);
                const combo = stu.combinationId ? comboMap.get(stu.combinationId) : undefined;
                return (
                  <tr key={stu.id} className="hover:bg-slate-50/70">
                    {canEdit && (
                      <td className="py-2.5 px-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(stu.id)}
                          onChange={() => onToggleOne(stu.id)}
                          aria-label={`Select ${stu.fullName}`}
                        />
                      </td>
                    )}
                    <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-slate-900">
                        {stu.studentId || stu.admissionNo}
                      </div>
                      {stu.studentId && stu.admissionNo && stu.studentId !== stu.admissionNo && (
                        <div className="text-[10px] text-slate-400">Adm: {stu.admissionNo}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2.5">
                        <div className="h-7 w-7 rounded bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                          {stu.photoDataUrl || stu.photoUrl ? (
                            <img
                              src={stu.photoDataUrl || stu.photoUrl || undefined}
                              alt={stu.fullName}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <User className="h-3.5 w-3.5 text-slate-400" />
                          )}
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900">{stu.fullName}</div>
                          {stu.dateOfBirth && (
                            <div className="text-[11px] text-slate-400 font-mono">
                              DOB: {stu.dateOfBirth}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600">{stu.gender}</td>
                    <td className="py-2.5 px-3 text-slate-800 whitespace-nowrap">
                      {cls?.name ?? 'Unassigned'}{' '}
                      <span className="text-slate-400">
                        · {cls?.level === 'olevel' ? "O'Level" : "A'Level"}
                      </span>
                    </td>
                    {showAlevel && (
                      <td className="py-2.5 px-3 font-mono text-slate-700">
                        {combo?.code ?? (cls?.level === 'olevel' ? 'CBC' : '—')}
                      </td>
                    )}
                    <td className="py-2.5 px-3 text-slate-600">
                      <div>{stu.parentName || '—'}</div>
                      {stu.parentContact && (
                        <div className="font-mono text-[11px] text-slate-400">
                          {stu.parentContact}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium capitalize ${
                          stu.status === 'active'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : stu.status === 'transferred'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-slate-100 text-slate-600 border border-slate-200'
                        }`}
                      >
                        {stu.status === 'active' ? (
                          <UserCheck className="h-3 w-3" />
                        ) : (
                          <UserX className="h-3 w-3" />
                        )}
                        {stu.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onViewHistory(stu.id)}
                          title="Academic History"
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <History className="h-3 w-3 text-blue-800" />
                          <span>History</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onViewReportCard(stu.classId, stu.id)}
                          title="Report Card"
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <FileText className="h-3 w-3 text-slate-600" />
                          <span>Report</span>
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => onOpenEditModal(stu)}
                            className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-blue-800 hover:bg-blue-50"
                          >
                            Edit
                          </button>
                        )}
                        {canEdit &&
                          hasDeleteHandler &&
                          (confirmDeleteId === stu.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteStudent?.(stu.id);
                                  onSetConfirmDeleteId(null);
                                }}
                                className="rounded bg-red-700 px-2 py-1 text-[11px] font-medium text-white hover:bg-red-800"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => onSetConfirmDeleteId(null)}
                                className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-600"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onSetConfirmDeleteId(stu.id)}
                              title="Delete student record (only if no marks recorded)"
                              className="rounded border border-slate-200 bg-white p-1 text-slate-400 hover:text-red-700 hover:border-red-200"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ))}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
