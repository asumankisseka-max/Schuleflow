import { useState } from 'react';
import {
  AlertTriangle,
  BookOpenCheck,
  CheckCircle2,
  Edit3,
  Globe,
  KeyRound,
  LogOut,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  Receipt,
  RefreshCw,
  ShieldCheck,
  UserCog,
  X,
} from 'lucide-react';
import type {
  AuditLogRecord,
  AuthSessionProfile,
  SchoolTenant,
  SubscriptionInvoice,
  SuperAdminContact,
} from '../types';
import { InvoiceDetailModal } from './InvoiceDetailModal';
import { InvoiceDraftModal } from './InvoiceDraftModal';
import { ModuleSettingsPanel } from './modules/ModuleSettingsPanel';
import { PWAInstallButton } from './PWAInstallButton';
import { SchoolOnboardingModal } from './SchoolOnboardingModal';
import { PlatformAdminModals } from './platformAdmin/PlatformAdminModals';
import { PlatformAuditLogsSection } from './platformAdmin/PlatformAuditLogsSection';
import { PlatformInvoicesSection } from './platformAdmin/PlatformInvoicesSection';
import { PlatformSchoolsSection } from './platformAdmin/PlatformSchoolsSection';
import { usePlatformAdminState } from './platformAdmin/usePlatformAdminState';

interface PlatformAdminViewProps {
  authProfile: AuthSessionProfile;
  schools: SchoolTenant[];
  auditLogs: AuditLogRecord[];
  platformInvoices: SubscriptionInvoice[];
  superAdminContact: SuperAdminContact | null;
  onRefreshPlatform: () => Promise<void>;
  onProfileUpdated?: (updatedUser: AuthSessionProfile) => void;
  onOpenChangePassword?: () => void;
  onLogout: () => Promise<void>;
}

export function PlatformAdminView({
  authProfile,
  schools,
  auditLogs,
  platformInvoices,
  superAdminContact,
  onRefreshPlatform,
  onProfileUpdated,
  onOpenChangePassword,
  onLogout,
}: PlatformAdminViewProps) {
  const state = usePlatformAdminState({
    authProfile,
    schools,
    auditLogs,
    platformInvoices,
    superAdminContact,
    onRefreshPlatform,
    onProfileUpdated,
  });
  const [moduleTargetSchool, setModuleTargetSchool] = useState<SchoolTenant | null>(null);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-slate-50 text-slate-900">
      {/* Platform Super Admin Header (Strictly Isolated from School Academic Workspaces) */}
      <header className="sticky top-0 z-30 min-h-[56px] sm:h-16 bg-white border-b border-slate-200 px-3 sm:px-6 py-2 sm:py-0 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-900 text-white">
            <BookOpenCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-sm sm:text-lg font-bold text-slate-900 truncate leading-tight">
              Platform Administration
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 ml-auto">
          <div className="hidden lg:flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
            <ShieldCheck className="h-3.5 w-3.5 text-blue-800" />
            <span className="font-medium text-slate-800">
              {superAdminContact?.name || authProfile.name}
            </span>
            <span className="text-slate-400">·</span>
            <span className="text-slate-600">
              {superAdminContact?.title || 'Platform Super Admin'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => state.setContactEditorOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 sm:px-3 py-1.5 min-h-[38px] sm:min-h-0 text-xs font-semibold text-blue-900 hover:bg-blue-100 whitespace-nowrap"
          >
            <UserCog className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">My Profile &amp; Contacts</span>
            <span className="sm:hidden">Contacts</span>
          </button>

          <PWAInstallButton variant="header" />

          {onOpenChangePassword && (
            <button
              type="button"
              onClick={onOpenChangePassword}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Password</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void onLogout()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 sm:px-3 py-1.5 min-h-[38px] sm:min-h-0 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-3 sm:p-6 space-y-4 sm:space-y-6">
        {/* Top Action Bar */}
        <div className="rounded-lg border border-slate-200 bg-white p-3.5 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5 sm:gap-4">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
              Registered Schools
            </h2>
          </div>

          <div className="w-full lg:w-auto grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={state.refreshing}
              onClick={async () => {
                state.setRefreshing(true);
                try {
                  await onRefreshPlatform();
                } finally {
                  state.setRefreshing(false);
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 min-h-[40px] sm:min-h-0 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${state.refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => {
                state.setErrorBanner(null);
                state.setResetConfirmText('');
                state.setResetModalOpen(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 min-h-[40px] sm:min-h-0 text-xs font-medium text-amber-900 hover:bg-amber-100 whitespace-nowrap"
              title="Reset published database to clean Jangu International School preview baseline"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Renew Cloud Data</span>
            </button>
            <button
              type="button"
              disabled={schools.length === 0}
              onClick={() => state.openNewDraftModal(schools[0]?.id ?? null)}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-blue-800 bg-white px-3.5 py-2 min-h-[40px] sm:min-h-0 text-xs font-semibold text-blue-900 hover:bg-blue-50 disabled:opacity-50 whitespace-nowrap"
            >
              <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Draft Invoice</span>
            </button>
            <button
              type="button"
              onClick={() => state.setWizardOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-900 px-3.5 sm:px-4 py-2 min-h-[40px] sm:min-h-0 text-xs font-semibold text-white hover:bg-blue-950 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Onboard School</span>
            </button>
          </div>
        </div>

        {state.notice && (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{state.notice}</span>
          </div>
        )}

        {state.errorBanner && (
          <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{state.errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => state.setErrorBanner(null)}
              className="text-red-700 hover:text-red-900"
              aria-label="Dismiss error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* KPI Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">Onboarded Schools</div>
            <div className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              {state.metrics.total}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {state.metrics.activeCount} Active · {state.metrics.trialCount} Trial ·{' '}
              {state.metrics.restrictedCount} Suspended/Expired
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">Licensed Seat Utilization</div>
            <div className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              {state.metrics.totalStudents} / {state.metrics.totalQuota}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">License Enforcement</div>
            <div className="font-display text-lg font-bold text-emerald-800 mt-1">Active</div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">Audit Events</div>
            <div className="font-mono text-2xl font-bold text-blue-900 mt-1 tabular-nums">
              {auditLogs.length}
            </div>
          </div>
        </div>

        {(!superAdminContact?.configured || !superAdminContact?.phone) && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                className="h-4.5 w-4.5 text-amber-800 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div>
                <h3 className="font-display text-sm font-bold text-amber-950">
                  Update Your Super Admin Contact Details
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={() => state.setContactEditorOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-900 whitespace-nowrap"
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edit My Details &amp; Contacts</span>
            </button>
          </div>
        )}

        {/* Super Admin Profile & Contact Card */}
        <section className="rounded-lg border border-blue-200 bg-white overflow-hidden">
          <div className="px-3.5 sm:px-5 py-3.5 bg-blue-50/70 border-b border-blue-200 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-display text-sm font-bold text-blue-950 flex items-center gap-2">
                <UserCog className="h-4 w-4 text-blue-900 shrink-0" aria-hidden="true" />
                <span>Super Admin Contact Details</span>
              </h3>
            </div>
            <button
              type="button"
              onClick={() => state.setContactEditorOpen(true)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-900 px-3.5 py-2 sm:py-1.5 text-xs font-semibold text-white hover:bg-blue-950 whitespace-nowrap"
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edit My Details &amp; Contacts</span>
            </button>
          </div>

          <div className="p-3.5 sm:p-5 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="space-y-1 min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Identity &amp; Role
              </div>
              <div className="text-sm font-bold text-slate-900 break-words">
                {superAdminContact?.name || authProfile.name}
              </div>
              <div className="text-slate-600">
                {superAdminContact?.title || 'Platform Super Admin'}
                {superAdminContact?.organization ? ` · ${superAdminContact.organization}` : ''}
              </div>
              {superAdminContact?.address && (
                <div className="inline-flex items-center gap-1 text-slate-600 pt-0.5">
                  <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span>{superAdminContact.address}</span>
                </div>
              )}
            </div>

            <div className="space-y-1.5 min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Phone, WhatsApp &amp; Email
              </div>
              <div className="flex items-center flex-wrap gap-1.5 font-mono text-slate-900">
                <Phone className="h-3.5 w-3.5 text-blue-800 shrink-0" />
                <span>
                  {superAdminContact?.phone || (
                    <span className="text-amber-700 font-sans font-medium">Phone not set</span>
                  )}
                </span>
                {superAdminContact?.alternatePhone && (
                  <span className="text-slate-500">/ {superAdminContact.alternatePhone}</span>
                )}
              </div>
              {superAdminContact?.whatsapp && (
                <div className="flex items-center gap-1.5 font-mono text-slate-700 break-all">
                  <MessageSquare className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                  <span>WhatsApp: {superAdminContact.whatsapp}</span>
                </div>
              )}
              <div className="flex items-center gap-1.5 text-slate-800 break-all">
                <Mail className="h-3.5 w-3.5 text-blue-800 shrink-0" />
                <span>{superAdminContact?.email || authProfile.email}</span>
              </div>
              {superAdminContact?.website && (
                <div className="flex items-center gap-1.5 text-slate-700 break-all">
                  <Globe className="h-3.5 w-3.5 text-blue-800 shrink-0" />
                  <span>{superAdminContact.website}</span>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Hours &amp; Payment Instructions
              </div>
              {superAdminContact?.officeHours && (
                <div className="text-slate-700 font-medium">{superAdminContact.officeHours}</div>
              )}
              <p className="text-slate-600 leading-relaxed line-clamp-3">
                {superAdminContact?.paymentInstructions || 'No payment instructions configured.'}
              </p>
            </div>
          </div>
        </section>

        <PlatformSchoolsSection
          filteredSchools={state.filteredSchools}
          search={state.search}
          setSearch={state.setSearch}
          busyId={state.busyId}
          onPlanChange={(s, p) => void state.handlePlanChange(s, p)}
          onRenewLicense={(s, d) => void state.handleRenewLicense(s, d)}
          onOpenDraftModal={(id) => state.openNewDraftModal(id)}
          onManageModules={(school) => setModuleTargetSchool(school)}
          onStatusChange={(s, next) => void state.handleStatusChange(s, next)}
          onRequestDeleteSchool={(school) => {
            state.setErrorBanner(null);
            state.setDeleteConfirmText('');
            state.setDeleteTarget(school);
          }}
        />

        <PlatformInvoicesSection
          schools={schools}
          filteredInvoices={state.filteredInvoices}
          invoiceFilter={state.invoiceFilter}
          setInvoiceFilter={state.setInvoiceFilter}
          invoiceSearch={state.invoiceSearch}
          setInvoiceSearch={state.setInvoiceSearch}
          busyInvoiceId={state.busyInvoiceId}
          onOpenNewDraftModal={(id) => state.openNewDraftModal(id)}
          onOpenEditDraftModal={(inv) => state.openEditDraftModal(inv)}
          onViewInvoice={(inv) => state.setViewingInvoice(inv)}
          onIssueDraft={(inv) => void state.handleIssueDraft(inv)}
          onUpdateInvoiceStatus={(inv, st) => void state.handleInvoiceStatusUpdate(inv, st)}
          onDeleteDraft={(inv) => void state.handleDeleteDraft(inv)}
        />

        <PlatformAuditLogsSection
          filteredLogs={state.filteredLogs}
          logFilter={state.logFilter}
          setLogFilter={state.setLogFilter}
        />
      </main>

      <SchoolOnboardingModal
        open={state.wizardOpen}
        onClose={() => state.setWizardOpen(false)}
        onOnboarded={async (created) => {
          await onRefreshPlatform();
          state.setNotice(
            `Onboarded "${created.name}" (${created.schoolCode}${created.adminStaffId ? ` · Admin ${created.adminStaffId}` : ''}).`
          );
        }}
      />

      <InvoiceDraftModal
        open={state.invoiceModalOpen}
        schools={schools}
        initialSchoolId={state.invoiceTargetSchoolId}
        editingDraft={state.editingDraftInvoice}
        superAdminContact={superAdminContact}
        onEditContact={() => state.setContactEditorOpen(true)}
        onClose={() => {
          state.setInvoiceModalOpen(false);
          state.setEditingDraftInvoice(null);
        }}
        onSaved={async (savedInvoice, action) => {
          await onRefreshPlatform();
          state.setNotice(
            action === 'issue'
              ? `Issued invoice ${savedInvoice.invoiceNumber || savedInvoice.id} to ${savedInvoice.schoolName || 'school'} (UGX ${savedInvoice.totalAmountUgx.toLocaleString()}).`
              : `Saved draft invoice ${savedInvoice.invoiceNumber || savedInvoice.id} (hidden from school until issued).`
          );
        }}
      />

      <InvoiceDetailModal
        invoice={state.viewingInvoice}
        school={
          state.viewingInvoice
            ? (schools.find((s) => s.id === state.viewingInvoice!.schoolId) ?? null)
            : null
        }
        fallbackContact={superAdminContact}
        onClose={() => state.setViewingInvoice(null)}
      />

      <PlatformAdminModals
        authProfile={authProfile}
        contactEditorOpen={state.contactEditorOpen}
        setContactEditorOpen={state.setContactEditorOpen}
        contactForm={state.contactForm}
        setContactForm={state.setContactForm}
        savingContact={state.savingContact}
        onSaveContact={(e) => void state.handleSaveSuperAdminContact(e)}
        onOpenChangePassword={onOpenChangePassword}
        deleteTarget={state.deleteTarget}
        deleteConfirmText={state.deleteConfirmText}
        setDeleteConfirmText={state.setDeleteConfirmText}
        deleting={state.deleting}
        onCloseDeleteModal={() => {
          state.setDeleteTarget(null);
          state.setDeleteConfirmText('');
        }}
        onConfirmDeleteSchool={(e) => void state.handleConfirmDeleteSchool(e)}
        resetModalOpen={state.resetModalOpen}
        resetConfirmText={state.resetConfirmText}
        setResetConfirmText={state.setResetConfirmText}
        resettingBaseline={state.resettingBaseline}
        onCloseResetModal={() => {
          state.setResetModalOpen(false);
          state.setResetConfirmText('');
        }}
        onConfirmResetBaseline={(e) => void state.handleConfirmResetBaseline(e)}
      />

      {moduleTargetSchool && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4">
          <div className="w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50 shrink-0">
              <div className="min-w-0">
                <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
                  Manage Modules · {moduleTargetSchool.name}
                </h3>
                <p className="text-[11px] font-mono text-slate-500">
                  {moduleTargetSchool.schoolCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModuleTargetSchool(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-200"
                aria-label="Close modules dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4 sm:p-5 overflow-y-auto">
              <ModuleSettingsPanel
                schoolId={moduleTargetSchool.id}
                isPlatformAdmin={true}
                canEdit={true}
                onModulesChanged={() => {
                  state.setNotice(`Updated enabled modules for "${moduleTargetSchool.name}".`);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
