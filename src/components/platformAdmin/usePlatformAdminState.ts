import { useEffect, useMemo, useState } from 'react';
import type {
  AuditLogRecord,
  AuthSessionProfile,
  BillingStatus,
  SchoolStatus,
  SchoolTenant,
  SubscriptionInvoice,
  SubscriptionPlan,
  SuperAdminContact,
} from '../../types';
import { platformApi } from '../../utils/apiClient';

interface UsePlatformAdminStateParams {
  authProfile: AuthSessionProfile;
  schools: SchoolTenant[];
  auditLogs: AuditLogRecord[];
  platformInvoices: SubscriptionInvoice[];
  superAdminContact: SuperAdminContact | null;
  onRefreshPlatform: () => Promise<void>;
  onProfileUpdated?: (updatedUser: AuthSessionProfile) => void;
}

export function usePlatformAdminState({
  authProfile,
  schools,
  auditLogs,
  platformInvoices,
  superAdminContact,
  onRefreshPlatform,
  onProfileUpdated,
}: UsePlatformAdminStateParams) {
  const [search, setSearch] = useState('');
  const [logFilter, setLogFilter] = useState('');
  const [invoiceFilter, setInvoiceFilter] = useState<'all' | BillingStatus>('all');
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [wizardOpen, setWizardOpen] = useState(false);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [invoiceTargetSchoolId, setInvoiceTargetSchoolId] = useState<string | null>(null);
  const [editingDraftInvoice, setEditingDraftInvoice] = useState<SubscriptionInvoice | null>(null);
  const [viewingInvoice, setViewingInvoice] = useState<SubscriptionInvoice | null>(null);
  const [contactEditorOpen, setContactEditorOpen] = useState(false);
  const [contactForm, setContactForm] = useState<
    Omit<SuperAdminContact, 'updatedAt' | 'configured'> & { syncToAccount: boolean }
  >({
    name: superAdminContact?.name || authProfile.name || 'Platform Super Admin',
    title: superAdminContact?.title || 'Platform Super Admin',
    organization: superAdminContact?.organization || 'SchuleFlow Platform',
    email: superAdminContact?.email || authProfile.email || '',
    phone: superAdminContact?.phone || authProfile.phone || '',
    alternatePhone: superAdminContact?.alternatePhone || '',
    whatsapp: superAdminContact?.whatsapp || '',
    address: superAdminContact?.address || '',
    website: superAdminContact?.website || '',
    officeHours: superAdminContact?.officeHours || 'Mon - Fri, 8:00 AM - 5:00 PM EAT',
    paymentInstructions: superAdminContact?.paymentInstructions || '',
    syncToAccount: true,
  });
  const [savingContact, setSavingContact] = useState(false);
  const [busyInvoiceId, setBusyInvoiceId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SchoolTenant | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resettingBaseline, setResettingBaseline] = useState(false);

  useEffect(() => {
    if (!superAdminContact) return;
    setContactForm((prev) => ({
      name: superAdminContact.name || authProfile.name || '',
      title: superAdminContact.title || 'Platform Super Admin',
      organization: superAdminContact.organization || 'SchuleFlow Platform',
      email: superAdminContact.email || authProfile.email || '',
      phone: superAdminContact.phone || authProfile.phone || '',
      alternatePhone: superAdminContact.alternatePhone || '',
      whatsapp: superAdminContact.whatsapp || '',
      address: superAdminContact.address || '',
      website: superAdminContact.website || '',
      officeHours: superAdminContact.officeHours || '',
      paymentInstructions: superAdminContact.paymentInstructions || '',
      syncToAccount: prev.syncToAccount,
    }));
  }, [superAdminContact, authProfile.email, authProfile.name, authProfile.phone]);

  const metrics = useMemo(() => {
    const activeCount = schools.filter((s) => s.subscriptionStatus === 'active').length;
    const trialCount = schools.filter((s) => s.subscriptionStatus === 'trial').length;
    const restrictedCount = schools.filter(
      (s) => s.subscriptionStatus === 'suspended' || s.subscriptionStatus === 'expired'
    ).length;
    const totalStudents = schools.reduce((sum, s) => sum + (s.activeStudentCount ?? 0), 0);
    const totalQuota = schools.reduce((sum, s) => sum + s.studentQuota, 0);

    return {
      total: schools.length,
      activeCount,
      trialCount,
      restrictedCount,
      totalStudents,
      totalQuota,
    };
  }, [schools]);

  const filteredSchools = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return schools;
    return schools.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.schoolCode ?? '').toLowerCase().includes(q) ||
        s.subdomain.toLowerCase().includes(q) ||
        (s.ministryRegNo ?? '').toLowerCase().includes(q) ||
        (s.subCounty ?? '').toLowerCase().includes(q) ||
        s.district.toLowerCase().includes(q)
    );
  }, [schools, search]);

  const filteredLogs = useMemo(() => {
    const q = logFilter.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.userEmail.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q) ||
        (l.schoolName ?? '').toLowerCase().includes(q)
    );
  }, [auditLogs, logFilter]);

  const filteredInvoices = useMemo(() => {
    const q = invoiceSearch.trim().toLowerCase();
    return platformInvoices.filter((inv) => {
      if (invoiceFilter !== 'all' && inv.status !== invoiceFilter) return false;
      if (!q) return true;
      return (
        (inv.invoiceNumber || inv.id).toLowerCase().includes(q) ||
        (inv.title || '').toLowerCase().includes(q) ||
        (inv.schoolName || '').toLowerCase().includes(q) ||
        (inv.schoolCode || '').toLowerCase().includes(q) ||
        inv.termName.toLowerCase().includes(q)
      );
    });
  }, [platformInvoices, invoiceFilter, invoiceSearch]);

  const handleStatusChange = async (school: SchoolTenant, nextStatus: SchoolStatus) => {
    setBusyId(school.id);
    setErrorBanner(null);
    try {
      await platformApi.updateSchoolSubscription(school.id, {
        status: nextStatus,
        subscriptionStatus: nextStatus,
      });
      await onRefreshPlatform();
      setNotice(`Updated ${school.name} subscription status to "${nextStatus}".`);
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update subscription status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRenewLicense = async (school: SchoolTenant, days = 365) => {
    setBusyId(school.id);
    setErrorBanner(null);
    try {
      const baseMs = Math.max(Date.now(), new Date(school.licenseExpiresAt).getTime());
      const nextExpiry = new Date(baseMs + days * 86400000).toISOString();
      await platformApi.updateSchoolSubscription(school.id, {
        status: 'active',
        subscriptionStatus: 'active',
        licenseExpiresAt: nextExpiry,
      });
      await onRefreshPlatform();
      setNotice(`Renewed ${school.name} license through ${nextExpiry.slice(0, 10)}.`);
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to renew school license.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePlanChange = async (school: SchoolTenant, plan: SubscriptionPlan) => {
    const quotaMap: Record<SubscriptionPlan, number> = {
      trial: 80,
      starter: 200,
      standard: 500,
      enterprise: 1500,
    };
    const nextQuota = quotaMap[plan] ?? 500;
    const planLabel = plan.charAt(0).toUpperCase() + plan.slice(1);
    setBusyId(school.id);
    setErrorBanner(null);
    try {
      await platformApi.updateSchoolSubscription(school.id, {
        plan,
        studentQuota: nextQuota,
        termFeePerStudentUgx: 0,
      });
      await onRefreshPlatform();
      setNotice(`Updated ${school.name} package to ${planLabel} (${nextQuota} seats).`);
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to change school package.');
    } finally {
      setBusyId(null);
    }
  };

  const openNewDraftModal = (targetSchoolId?: string | null) => {
    setErrorBanner(null);
    setEditingDraftInvoice(null);
    setInvoiceTargetSchoolId(targetSchoolId ?? schools[0]?.id ?? null);
    setInvoiceModalOpen(true);
  };

  const openEditDraftModal = (invoice: SubscriptionInvoice) => {
    setErrorBanner(null);
    setEditingDraftInvoice(invoice);
    setInvoiceTargetSchoolId(invoice.schoolId);
    setInvoiceModalOpen(true);
  };

  const handleIssueDraft = async (invoice: SubscriptionInvoice) => {
    setBusyInvoiceId(invoice.id);
    setErrorBanner(null);
    try {
      const res = await platformApi.issueInvoice(invoice.id);
      await onRefreshPlatform();
      setNotice(
        `Issued invoice ${res.invoice.invoiceNumber || res.invoice.id} to ${res.invoice.schoolName || 'the school'} (UGX ${res.invoice.totalAmountUgx.toLocaleString()}). The School Admin can now view it.`
      );
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to issue invoice.');
    } finally {
      setBusyInvoiceId(null);
    }
  };

  const handleInvoiceStatusUpdate = async (
    invoice: SubscriptionInvoice,
    status: 'paid' | 'pending' | 'overdue'
  ) => {
    setBusyInvoiceId(invoice.id);
    setErrorBanner(null);
    try {
      const res = await platformApi.updateInvoiceStatus(invoice.id, status);
      await onRefreshPlatform();
      setNotice(
        `Updated invoice ${res.invoice.invoiceNumber || res.invoice.id} status to ${status.toUpperCase()}.`
      );
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update invoice status.');
    } finally {
      setBusyInvoiceId(null);
    }
  };

  const handleDeleteDraft = async (invoice: SubscriptionInvoice) => {
    setBusyInvoiceId(invoice.id);
    setErrorBanner(null);
    try {
      await platformApi.deleteInvoiceDraft(invoice.id);
      await onRefreshPlatform();
      setNotice(`Deleted draft invoice ${invoice.invoiceNumber || invoice.id}.`);
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to delete draft invoice.');
    } finally {
      setBusyInvoiceId(null);
    }
  };

  const handleSaveSuperAdminContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingContact(true);
    setErrorBanner(null);
    try {
      const res = await platformApi.updateContact(contactForm);
      if (res.updatedProfile && onProfileUpdated) {
        onProfileUpdated(res.updatedProfile);
      }
      await onRefreshPlatform();
      setContactEditorOpen(false);
      setNotice('Updated Super Admin profile and contact details across all schools and invoices.');
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update contact details.');
    } finally {
      setSavingContact(false);
    }
  };

  const handleConfirmDeleteSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTarget) return;
    if (deleteConfirmText.trim().toLowerCase() !== deleteTarget.subdomain.toLowerCase()) {
      setErrorBanner(`Please type "${deleteTarget.subdomain}" exactly to confirm deletion.`);
      return;
    }
    setDeleting(true);
    setErrorBanner(null);
    try {
      await platformApi.deleteSchool(deleteTarget.id);
      const removedName = deleteTarget.name;
      setDeleteTarget(null);
      setDeleteConfirmText('');
      await onRefreshPlatform();
      setNotice(`Permanently deleted "${removedName}" and all associated tenant records.`);
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to delete school tenant.');
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmResetBaseline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (resetConfirmText.trim().toUpperCase() !== 'RESET') {
      setErrorBanner('Please type RESET exactly to confirm.');
      return;
    }
    setResettingBaseline(true);
    setErrorBanner(null);
    try {
      const result = await platformApi.resetToBaseline('RESET');
      setResetModalOpen(false);
      setResetConfirmText('');
      await onRefreshPlatform();
      setNotice(
        `Cloud database renewed to clean preview baseline: ${result.schoolName} (${result.schoolCode}).`
      );
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to reset cloud database.');
    } finally {
      setResettingBaseline(false);
    }
  };

  return {
    search,
    setSearch,
    logFilter,
    setLogFilter,
    invoiceFilter,
    setInvoiceFilter,
    invoiceSearch,
    setInvoiceSearch,
    wizardOpen,
    setWizardOpen,
    invoiceModalOpen,
    setInvoiceModalOpen,
    invoiceTargetSchoolId,
    editingDraftInvoice,
    setEditingDraftInvoice,
    viewingInvoice,
    setViewingInvoice,
    contactEditorOpen,
    setContactEditorOpen,
    contactForm,
    setContactForm,
    savingContact,
    busyInvoiceId,
    busyId,
    refreshing,
    setRefreshing,
    notice,
    setNotice,
    errorBanner,
    setErrorBanner,
    deleteTarget,
    setDeleteTarget,
    deleteConfirmText,
    setDeleteConfirmText,
    deleting,
    resetModalOpen,
    setResetModalOpen,
    resetConfirmText,
    setResetConfirmText,
    resettingBaseline,
    metrics,
    filteredSchools,
    filteredLogs,
    filteredInvoices,
    handleStatusChange,
    handleRenewLicense,
    handlePlanChange,
    openNewDraftModal,
    openEditDraftModal,
    handleIssueDraft,
    handleInvoiceStatusUpdate,
    handleDeleteDraft,
    handleSaveSuperAdminContact,
    handleConfirmDeleteSchool,
    handleConfirmResetBaseline,
  };
}
