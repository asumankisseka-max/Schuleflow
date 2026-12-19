import { GraduationCap, X } from 'lucide-react';
import type { StreamClass, StudentProfile } from '../../types';

interface StudentPromoteModalProps {
  open: boolean;
  academicYear: string;
  students: StudentProfile[];
  scopedClasses: StreamClass[];
  promoSourceClassId: string;
  promoMode: 'promote' | 'graduate';
  promoTargetClassId: string;
  promoAcademicYear: string;
  promoUpdateSchoolYear: boolean;
  promoResetElectives: boolean;
  promoStudentIds: string[];
  promoSourceStudents: StudentProfile[];
  onClose: () => void;
  onChangeSourceClass: (srcClassId: string) => void;
  onChangeMode: (mode: 'promote' | 'graduate') => void;
  onChangeTargetClassId: (classId: string) => void;
  onChangeAcademicYear: (year: string) => void;
  onChangeUpdateSchoolYear: (v: boolean) => void;
  onChangeResetElectives: (v: boolean) => void;
  onSetPromoStudentIds: React.Dispatch<React.SetStateAction<string[]>>;
  onConfirmPromote: () => void;
}

export function StudentPromoteModal({
  open,
  academicYear,
  students,
  scopedClasses,
  promoSourceClassId,
  promoMode,
  promoTargetClassId,
  promoAcademicYear,
  promoUpdateSchoolYear,
  promoResetElectives,
  promoStudentIds,
  promoSourceStudents,
  onClose,
  onChangeSourceClass,
  onChangeMode,
  onChangeTargetClassId,
  onChangeAcademicYear,
  onChangeUpdateSchoolYear,
  onChangeResetElectives,
  onSetPromoStudentIds,
  onConfirmPromote,
}: StudentPromoteModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4">
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden max-h-[92dvh] flex flex-col">
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200">
          <div className="min-w-0">
            <h3 className="font-display text-base font-bold text-slate-900">
              End-of-Year Student Promotion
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

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Source Class (Current)
              </label>
              <select
                value={promoSourceClassId}
                onChange={(e) => onChangeSourceClass(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900"
              >
                {scopedClasses.map((c) => {
                  const activeCount = students.filter(
                    (s) => s.classId === c.id && s.status === 'active'
                  ).length;
                  return (
                    <option key={c.id} value={c.id}>
                      {c.name} ({activeCount} active)
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Promotion Action</label>
              <select
                value={promoMode}
                onChange={(e) => onChangeMode(e.target.value as 'promote' | 'graduate')}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900"
              >
                <option value="promote">Promote to Next Class</option>
                <option value="graduate">Graduate / Complete Year (Mark Inactive)</option>
              </select>
            </div>

            {promoMode === 'promote' && (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Destination Class</label>
                <select
                  value={promoTargetClassId}
                  onChange={(e) => onChangeTargetClassId(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900"
                >
                  {scopedClasses.map((c) => (
                    <option key={c.id} value={c.id} disabled={c.id === promoSourceClassId}>
                      {c.name} ({c.level === 'olevel' ? "O'Level" : "A'Level"})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Target Academic Year
              </label>
              <input
                type="text"
                value={promoAcademicYear}
                onChange={(e) => onChangeAcademicYear(e.target.value)}
                placeholder="e.g. 2027"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-slate-900"
              />
            </div>
          </div>

          <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3">
            {promoMode === 'promote' && (
              <label className="flex items-center gap-2 text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={promoResetElectives}
                  onChange={(e) => onChangeResetElectives(e.target.checked)}
                />
                <span>Reset custom subject overrides to use destination class subjects</span>
              </label>
            )}
            <label className="flex items-center gap-2 text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={promoUpdateSchoolYear}
                onChange={(e) => onChangeUpdateSchoolYear(e.target.checked)}
              />
              <span>
                Also advance school workspace academic year to{' '}
                <strong className="font-mono">{promoAcademicYear || academicYear}</strong>
              </span>
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800">
                Students in Source Class ({promoStudentIds.length}/{promoSourceStudents.length}{' '}
                selected — uncheck repeaters)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSetPromoStudentIds(promoSourceStudents.map((s) => s.id))}
                  className="text-blue-800 hover:underline font-medium"
                >
                  Select All
                </button>
                <span className="text-slate-300">·</span>
                <button
                  type="button"
                  onClick={() => onSetPromoStudentIds([])}
                  className="text-slate-600 hover:underline font-medium"
                >
                  Clear
                </button>
              </div>
            </div>

            {promoSourceStudents.length === 0 ? (
              <div className="rounded-md border border-slate-200 p-4 text-center text-slate-500">
                No active students currently enrolled in this class.
              </div>
            ) : (
              <div className="max-h-56 overflow-y-auto divide-y divide-slate-200 rounded-md border border-slate-200">
                {promoSourceStudents.map((stu) => {
                  const checked = promoStudentIds.includes(stu.id);
                  return (
                    <label
                      key={stu.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            onSetPromoStudentIds((prev) =>
                              prev.includes(stu.id)
                                ? prev.filter((id) => id !== stu.id)
                                : [...prev, stu.id]
                            )
                          }
                        />
                        <span className="font-mono font-semibold text-slate-700">
                          {stu.studentId || stu.admissionNo}
                        </span>
                        <span className="font-medium text-slate-900 truncate">{stu.fullName}</span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-500 shrink-0">
                        Year {stu.academicYear}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto rounded-md border border-slate-300 bg-white px-3.5 py-2 sm:py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={
              promoStudentIds.length === 0 ||
              (promoMode === 'promote' &&
                (!promoTargetClassId || promoTargetClassId === promoSourceClassId))
            }
            onClick={onConfirmPromote}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-900 px-4 py-2 sm:py-1.5 text-xs font-semibold text-white hover:bg-blue-950 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {promoMode === 'graduate'
                ? `Graduate ${promoStudentIds.length} Student(s)`
                : `Promote ${promoStudentIds.length} Student(s)`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
