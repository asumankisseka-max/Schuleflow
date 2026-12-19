import type { Dispatch, SetStateAction } from 'react';
import {
  AlertTriangle,
  KeyRound,
  Loader2,
  RefreshCw,
  Save,
  Trash2,
  UserCog,
  X,
} from 'lucide-react';
import type { AuthSessionProfile, SchoolTenant, SuperAdminContact } from '../../types';

type ContactFormState = Omit<SuperAdminContact, 'updatedAt' | 'configured'> & {
  syncToAccount: boolean;
};

interface PlatformAdminModalsProps {
  authProfile: AuthSessionProfile;
  contactEditorOpen: boolean;
  setContactEditorOpen: (v: boolean) => void;
  contactForm: ContactFormState;
  setContactForm: Dispatch<SetStateAction<ContactFormState>>;
  savingContact: boolean;
  onSaveContact: (e: React.FormEvent) => void;
  onOpenChangePassword?: () => void;
  deleteTarget: SchoolTenant | null;
  deleteConfirmText: string;
  setDeleteConfirmText: (v: string) => void;
  deleting: boolean;
  onCloseDeleteModal: () => void;
  onConfirmDeleteSchool: (e: React.FormEvent) => void;
  resetModalOpen: boolean;
  resetConfirmText: string;
  setResetConfirmText: (v: string) => void;
  resettingBaseline: boolean;
  onCloseResetModal: () => void;
  onConfirmResetBaseline: (e: React.FormEvent) => void;
}

export function PlatformAdminModals({
  authProfile,
  contactEditorOpen,
  setContactEditorOpen,
  contactForm,
  setContactForm,
  savingContact,
  onSaveContact,
  onOpenChangePassword,
  deleteTarget,
  deleteConfirmText,
  setDeleteConfirmText,
  deleting,
  onCloseDeleteModal,
  onConfirmDeleteSchool,
  resetModalOpen,
  resetConfirmText,
  setResetConfirmText,
  resettingBaseline,
  onCloseResetModal,
  onConfirmResetBaseline,
}: PlatformAdminModalsProps) {
  return (
    <>
      {contactEditorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xl my-auto">
            <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 bg-slate-50 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-900 text-white">
                  <UserCog className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-bold text-slate-900 truncate">
                    Edit Super Admin Contacts
                  </h3>
                </div>
              </div>
              <button
                type="button"
                disabled={savingContact}
                onClick={() => setContactEditorOpen(false)}
                className="p-2 rounded text-slate-500 hover:bg-slate-200 shrink-0"
                aria-label="Close contact editor"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={onSaveContact} className="p-4 sm:p-5 space-y-4 text-xs overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={contactForm.name}
                    onChange={(e) => setContactForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. Asuman Kisseka"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Title / Designation
                  </label>
                  <input
                    type="text"
                    value={contactForm.title || ''}
                    onChange={(e) => setContactForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Platform Super Admin & Billing Director"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Organization / Platform Name
                  </label>
                  <input
                    type="text"
                    value={contactForm.organization || ''}
                    onChange={(e) =>
                      setContactForm((p) => ({ ...p, organization: e.target.value }))
                    }
                    placeholder="SchuleFlow Platform"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Public Contact Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={contactForm.email}
                    onChange={(e) => setContactForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="you@domain.com"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Primary Phone Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={contactForm.phone}
                    onChange={(e) => setContactForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="+256 7XX XXX XXX"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Alternate Phone (Optional)
                  </label>
                  <input
                    type="text"
                    value={contactForm.alternatePhone || ''}
                    onChange={(e) =>
                      setContactForm((p) => ({ ...p, alternatePhone: e.target.value }))
                    }
                    placeholder="+256 7XX XXX XXX"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    WhatsApp Number (Optional)
                  </label>
                  <input
                    type="text"
                    value={contactForm.whatsapp || ''}
                    onChange={(e) => setContactForm((p) => ({ ...p, whatsapp: e.target.value }))}
                    placeholder="+256 7XX XXX XXX"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Office Hours</label>
                  <input
                    type="text"
                    value={contactForm.officeHours || ''}
                    onChange={(e) => setContactForm((p) => ({ ...p, officeHours: e.target.value }))}
                    placeholder="Mon - Fri, 8:00 AM - 5:00 PM EAT"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Physical Office Address / City
                  </label>
                  <input
                    type="text"
                    value={contactForm.address || ''}
                    onChange={(e) => setContactForm((p) => ({ ...p, address: e.target.value }))}
                    placeholder="Kampala, Uganda"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Website / Support Link (Optional)
                  </label>
                  <input
                    type="text"
                    value={contactForm.website || ''}
                    onChange={(e) => setContactForm((p) => ({ ...p, website: e.target.value }))}
                    placeholder="https://..."
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Payment &amp; Renewal Instructions
                </label>
                <textarea
                  rows={3}
                  value={contactForm.paymentInstructions || ''}
                  onChange={(e) =>
                    setContactForm((p) => ({ ...p, paymentInstructions: e.target.value }))
                  }
                  placeholder="MTN MoMo / Airtel Money numbers, bank account details, or payment confirmation instructions..."
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-slate-900"
                />
              </div>

              <label className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={contactForm.syncToAccount}
                  onChange={(e) =>
                    setContactForm((p) => ({ ...p, syncToAccount: e.target.checked }))
                  }
                  className="h-3.5 w-3.5 rounded border-slate-300 text-blue-900"
                />
                <span>
                  Also sync my <strong>Full Name</strong> and <strong>Primary Phone</strong> to my
                  Super Admin login profile ({authProfile.email})
                </span>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
                <div>
                  {onOpenChangePassword && (
                    <button
                      type="button"
                      onClick={() => {
                        setContactEditorOpen(false);
                        onOpenChangePassword();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Change Password</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={savingContact}
                    onClick={() => setContactEditorOpen(false)}
                    className="rounded-md border border-slate-300 bg-white px-4 py-2 font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingContact}
                    className="inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-4 py-2 font-semibold text-white hover:bg-blue-950 disabled:opacity-50"
                  >
                    {savingContact ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    <span>Save Details &amp; Contacts</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4">
          <div className="w-full max-w-md max-h-[92dvh] flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden shadow-lg">
            <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 bg-red-50/70 shrink-0">
              <div className="flex items-center gap-2.5 text-red-900 min-w-0">
                <AlertTriangle className="h-5 w-5 text-red-700 shrink-0" />
                <h3 className="font-display text-sm font-bold truncate">Delete School Tenant</h3>
              </div>
              <button
                type="button"
                disabled={deleting}
                onClick={onCloseDeleteModal}
                className="p-2 rounded text-slate-500 hover:bg-slate-200 shrink-0"
                aria-label="Close delete confirmation"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={onConfirmDeleteSchool}
              className="p-4 sm:p-5 space-y-4 text-xs overflow-y-auto"
            >
              <div className="rounded-lg border border-red-200 bg-red-50/50 p-3 space-y-1 text-red-900">
                <p className="font-semibold">{deleteTarget.name}</p>
                <p className="font-mono text-[11px] text-red-800">
                  {deleteTarget.ministryRegNo || 'MoES/SEC/—'} · {deleteTarget.subdomain}
                  .schuleflow.ug
                </p>
                <p className="text-[11px] text-red-800">
                  {deleteTarget.activeStudentCount ?? 0} active students ·{' '}
                  {deleteTarget.staffCount ?? 0} staff accounts
                </p>
              </div>

              <p className="text-slate-600 leading-relaxed">
                This action is permanent and will delete the school along with all its students,
                classes, subjects, examinations, marksheets, billing records, and institutional user
                logins.
              </p>

              <div>
                <label className="block font-medium text-slate-700 mb-1.5">
                  Type{' '}
                  <span className="font-mono font-bold text-slate-900">
                    {deleteTarget.subdomain}
                  </span>{' '}
                  to confirm:
                </label>
                <input
                  type="text"
                  required
                  disabled={deleting}
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder={deleteTarget.subdomain}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-slate-900 focus:border-red-600 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={onCloseDeleteModal}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    deleting ||
                    deleteConfirmText.trim().toLowerCase() !== deleteTarget.subdomain.toLowerCase()
                  }
                  className="inline-flex items-center gap-1.5 rounded-md bg-red-700 px-4 py-2 font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                >
                  {deleting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  <span>{deleting ? 'Deleting...' : 'Permanently Delete School'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {resetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4">
          <div className="w-full max-w-md max-h-[92dvh] flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden shadow-lg">
            <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 bg-amber-50/80 shrink-0">
              <div className="flex items-center gap-2.5 text-amber-950 min-w-0">
                <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0" />
                <h3 className="font-display text-sm font-bold truncate">
                  Renew Cloud Data to Preview Baseline
                </h3>
              </div>
              <button
                type="button"
                disabled={resettingBaseline}
                onClick={onCloseResetModal}
                className="p-2 rounded text-slate-500 hover:bg-slate-200 shrink-0"
                aria-label="Close renew confirmation"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={onConfirmResetBaseline}
              className="p-4 sm:p-5 space-y-4 text-xs overflow-y-auto"
            >
              <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 space-y-1 text-amber-950">
                <p className="font-semibold">
                  Clean Baseline: Jangu International School (JIS-101)
                </p>
                <p className="text-[11px] text-amber-900">
                  Clears all existing schools, staff, students, exams, marksheets, and audit logs in
                  this database, then restores the exact preview baseline (Super Admin + JIS-101
                  with staff 001–004).
                </p>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1.5">
                  Type <span className="font-mono font-bold text-slate-900">RESET</span> to confirm:
                </label>
                <input
                  type="text"
                  required
                  disabled={resettingBaseline}
                  value={resetConfirmText}
                  onChange={(e) => setResetConfirmText(e.target.value)}
                  placeholder="RESET"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-slate-900 focus:border-amber-600 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={resettingBaseline}
                  onClick={onCloseResetModal}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resettingBaseline || resetConfirmText.trim().toUpperCase() !== 'RESET'}
                  className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-4 py-2 font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
                >
                  {resettingBaseline ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>{resettingBaseline ? 'Renewing...' : 'Renew Cloud Database'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
