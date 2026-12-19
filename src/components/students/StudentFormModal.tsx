import { useRef } from 'react';
import { Camera, Trash2, User, X } from 'lucide-react';
import type {
  StreamClass,
  StudentProfile,
  StudentStatus,
  SubjectCombination,
  SubjectDefinition,
} from '../../types';
import { processStudentPhoto } from '../../utils/photo';

interface StudentFormModalProps {
  open: boolean;
  editingStudent: StudentProfile | null;
  nextStudentIdPreview: string;
  formError: string | null;
  admissionNo: string;
  fullName: string;
  gender: 'M' | 'F';
  dateOfBirth: string;
  classId: string;
  combinationId: string;
  parentName: string;
  parentContact: string;
  status: StudentStatus;
  customOfferingsEnabled: boolean;
  offeredSubjectIds: string[];
  photoDataUrl: string | undefined;
  uploadingPhoto: boolean;
  showAlevel: boolean;
  scopedClasses: StreamClass[];
  selectedFormClass: StreamClass | undefined;
  subjects: SubjectDefinition[];
  combinations: SubjectCombination[];
  classMap: Map<string, StreamClass>;
  subjectMap: Map<string, SubjectDefinition>;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  onSetAdmissionNo: (v: string) => void;
  onSetFullName: (v: string) => void;
  onSetGender: (v: 'M' | 'F') => void;
  onSetDateOfBirth: (v: string) => void;
  onSetClassId: (v: string) => void;
  onSetCombinationId: (v: string) => void;
  onSetParentName: (v: string) => void;
  onSetParentContact: (v: string) => void;
  onSetStatus: (v: StudentStatus) => void;
  onSetCustomOfferingsEnabled: (v: boolean) => void;
  onSetOfferedSubjectIds: React.Dispatch<React.SetStateAction<string[]>>;
  onSetPhotoDataUrl: (v: string | undefined) => void;
  onSetUploadingPhoto: (v: boolean) => void;
  onSetFormError: (v: string | null) => void;
  onUploadStudentPhoto?: (studentId: string, dataUrl: string) => Promise<string>;
}

export function StudentFormModal({
  open,
  editingStudent,
  nextStudentIdPreview,
  formError,
  admissionNo,
  fullName,
  gender,
  dateOfBirth,
  classId,
  combinationId,
  parentName,
  parentContact,
  status,
  customOfferingsEnabled,
  offeredSubjectIds,
  photoDataUrl,
  uploadingPhoto,
  showAlevel,
  scopedClasses,
  selectedFormClass,
  subjects,
  combinations,
  classMap,
  subjectMap,
  onClose,
  onSubmit,
  onSetAdmissionNo,
  onSetFullName,
  onSetGender,
  onSetDateOfBirth,
  onSetClassId,
  onSetCombinationId,
  onSetParentName,
  onSetParentContact,
  onSetStatus,
  onSetCustomOfferingsEnabled,
  onSetOfferedSubjectIds,
  onSetPhotoDataUrl,
  onSetUploadingPhoto,
  onSetFormError,
  onUploadStudentPhoto,
}: StudentFormModalProps) {
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4">
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden max-h-[92dvh] flex flex-col">
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200">
          <h3 className="font-display text-base font-bold text-slate-900">
            {editingStudent ? 'Edit Student Record' : 'Register New Student'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
          {formError && (
            <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-800">
              {formError}
            </div>
          )}

          <div className="rounded-md border border-blue-200 bg-blue-50/70 px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-blue-900">
              {editingStudent ? 'Assigned School Student ID' : 'Auto-Generated Student ID'}
            </span>
            <span className="font-mono text-xs font-bold text-blue-950">
              {editingStudent
                ? editingStudent.studentId || editingStudent.admissionNo
                : nextStudentIdPreview}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-4 items-start">
            <div className="flex flex-col items-center gap-1.5 shrink-0">
              <div className="h-24 w-20 rounded border border-slate-300 bg-slate-50 overflow-hidden flex items-center justify-center">
                {photoDataUrl ? (
                  <img src={photoDataUrl} alt="Student" className="h-full w-full object-cover" />
                ) : (
                  <User className="h-7 w-7 text-slate-300" />
                )}
              </div>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.currentTarget.value = '';
                  if (!f) return;
                  onSetUploadingPhoto(true);
                  onSetFormError(null);
                  try {
                    const processed = await processStudentPhoto(f);
                    const entityId =
                      editingStudent?.id ?? `stu-${admissionNo.trim() || Date.now()}`;
                    const finalUrl = onUploadStudentPhoto
                      ? await onUploadStudentPhoto(entityId, processed)
                      : processed;
                    onSetPhotoDataUrl(finalUrl);
                  } catch (err) {
                    onSetFormError(
                      err instanceof Error ? err.message : 'Failed to process student photo.'
                    );
                  } finally {
                    onSetUploadingPhoto(false);
                  }
                }}
              />
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => photoInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <Camera className="h-3 w-3" />
                  <span>{uploadingPhoto ? 'Uploading...' : 'Photo'}</span>
                </button>
                {photoDataUrl && (
                  <button
                    type="button"
                    onClick={() => onSetPhotoDataUrl(editingStudent ? '' : undefined)}
                    className="rounded border border-slate-300 p-0.5 text-slate-500 hover:text-red-700"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 w-full">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Admission Number *</label>
                <input
                  type="text"
                  required
                  value={admissionNo}
                  onChange={(e) => onSetAdmissionNo(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => onSetFullName(e.target.value)}
                  placeholder="Surname GivenName"
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-slate-900"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Gender</label>
                <select
                  value={gender}
                  onChange={(e) => onSetGender(e.target.value as 'M' | 'F')}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-slate-900"
                >
                  <option value="F">Female (F)</option>
                  <option value="M">Male (M)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Date of Birth (Optional)
                </label>
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => onSetDateOfBirth(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-slate-900"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Class &amp; Stream</label>
              <select
                value={classId}
                onChange={(e) => {
                  const nextCid = e.target.value;
                  onSetClassId(nextCid);
                  if (!customOfferingsEnabled) {
                    onSetOfferedSubjectIds(classMap.get(nextCid)?.subjectIds ?? []);
                  }
                }}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-slate-900"
              >
                {scopedClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.level === 'olevel' ? "O'Level" : "A'Level"})
                  </option>
                ))}
              </select>
            </div>

            {showAlevel && selectedFormClass?.level === 'alevel' && (
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  A&apos;Level Combination
                </label>
                <select
                  value={combinationId}
                  onChange={(e) => onSetCombinationId(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-slate-900"
                >
                  {combinations.map((cb) => (
                    <option key={cb.id} value={cb.id}>
                      {cb.code} — {cb.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block font-medium text-slate-700 mb-1">Enrollment Status</label>
              <select
                value={status}
                onChange={(e) => onSetStatus(e.target.value as StudentStatus)}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-slate-900"
              >
                <option value="active">Active</option>
                <option value="transferred">Transferred</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          {selectedFormClass && selectedFormClass.subjectIds.length > 0 && subjects.length > 0 && (
            <div className="pt-2 border-t border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={customOfferingsEnabled}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      onSetCustomOfferingsEnabled(enabled);
                      if (enabled && offeredSubjectIds.length === 0) {
                        onSetOfferedSubjectIds(selectedFormClass.subjectIds);
                      }
                    }}
                  />
                  <span>Customize subjects offered by this student (electives)</span>
                </label>
                <span className="text-[11px] text-slate-400">
                  {customOfferingsEnabled
                    ? `${offeredSubjectIds.length} selected`
                    : selectedFormClass.level === 'alevel'
                      ? 'Uses A-Level combination'
                      : 'All class subjects'}
                </span>
              </div>

              {customOfferingsEnabled && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 rounded-md border border-slate-200 bg-slate-50 p-2.5">
                  {selectedFormClass.subjectIds.map((sid) => {
                    const sub = subjectMap.get(sid);
                    if (!sub) return null;
                    const checked = offeredSubjectIds.includes(sid);
                    return (
                      <label
                        key={sid}
                        className="inline-flex items-center gap-1.5 text-[11px] text-slate-800 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            onSetOfferedSubjectIds((prev) =>
                              prev.includes(sid) ? prev.filter((id) => id !== sid) : [...prev, sid]
                            );
                          }}
                        />
                        <span className="truncate">{sub.name}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Parent / Guardian Name
              </label>
              <input
                type="text"
                value={parentName}
                onChange={(e) => onSetParentName(e.target.value)}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-slate-900"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Parent Contact (SMS / WhatsApp)
              </label>
              <input
                type="text"
                value={parentContact}
                onChange={(e) => {
                  onSetFormError(null);
                  onSetParentContact(e.target.value);
                }}
                placeholder="+2567XXXXXXXX or 07XXXXXXXX"
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono text-slate-900"
              />
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto rounded-md border border-slate-300 px-3.5 py-2 sm:py-1.5 font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="w-full sm:w-auto rounded-md bg-blue-900 px-4 py-2 sm:py-1.5 font-medium text-white hover:bg-blue-950"
            >
              {editingStudent ? 'Save Changes' : 'Register Student'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
