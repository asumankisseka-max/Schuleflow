import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Clock,
  Copy,
  CreditCard,
  Download,
  Eye,
  Globe,
  Lock,
  LogOut,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { SchoolTenant, SubscriptionInvoice, SuperAdminContact } from '../types';
import { downloadSubscriptionInvoicePdf } from '../utils/invoicePdf';
import {
  getPackageDefinition,
  isSchoolSubscriptionExpired,
  SUBSCRIPTION_PACKAGES,
} from '../utils/plans';
import { InvoiceDetailModal } from './InvoiceDetailModal';

interface BillingViewProps {
  school: SchoolTenant;
  activeStudentsCount: number;
  invoices: SubscriptionInvoice[];
  superAdminContact?: SuperAdminContact | null;
  expiredLocked?: boolean;
  onRefreshStatus?: () => Promise<void> | void;
  onLogout?: () => void;
}

export function BillingView({
  school,
  activeStudentsCount,
  invoices,
  superAdminContact,
  expiredLocked = false,
  onRefreshStatus,
  onLogout,
}: BillingViewProps) {
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<SubscriptionInvoice | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const visibleInvoices = useMemo(
    () => invoices.filter((inv) => inv.status !== 'draft'),
    [invoices]
  );

  const unpaidInvoices = useMemo(
    () => visibleInvoices.filter((inv) => inv.status === 'pending' || inv.status === 'overdue'),
    [visibleInvoices]
  );

  const resolvedContact: SuperAdminContact | null = useMemo(() => {
    if (superAdminContact?.configured) return superAdminContact;
    const fromInvoice = visibleInvoices.find((inv) => inv.superAdminContact)?.superAdminContact;
    if (fromInvoice) return fromInvoice;
    if (superAdminContact) return superAdminContact;
    return null;
  }, [superAdminContact, visibleInvoices]);

  const currentPkg = getPackageDefinition(school.plan);
  const isExpired = expiredLocked || isSchoolSubscriptionExpired(school);
  const usagePercent = Math.min(
    100,
    Math.round((activeStudentsCount / Math.max(1, school.studentQuota)) * 100)
  );
  const expiryDate = school.licenseExpiresAt ? school.licenseExpiresAt.slice(0, 10) : '—';

  const handleRefresh = async () => {
    if (!onRefreshStatus) return;
    setError(null);
    setRefreshing(true);
    try {
      await onRefreshStatus();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not refresh license status.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleCopy = async (field: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {isExpired && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 sm:p-5 flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <Lock className="h-5 w-5 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="font-display text-base font-bold text-red-950">
                School Subscription Expired — View Only
              </h2>
              <p className="text-xs text-red-900 mt-1 max-w-2xl leading-relaxed">
                <strong>{school.name}</strong>&apos;s license expired on{' '}
                <span className="font-mono font-semibold">{expiryDate}</span>. Academic modules
                (Marks Entry, Students, Results, and Report Cards) are temporarily locked until the{' '}
                <strong>Platform Super Admin</strong> renews or assigns an active subscription
                package for your school.
              </p>
            </div>
          </div>

          <div className="w-full sm:w-auto flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
            {onRefreshStatus && (
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void handleRefresh()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-900 px-3.5 py-2.5 sm:py-2 text-xs font-semibold text-white hover:bg-blue-950 disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{refreshing ? 'Checking...' : 'Check License Status'}</span>
              </button>
            )}
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-md border border-red-300 bg-white px-3.5 py-2.5 sm:py-2 text-xs font-medium text-red-900 hover:bg-red-100 whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        </div>
      )}

      {!isExpired && (
        <div className="rounded-lg border border-slate-200 bg-white p-3.5 sm:p-5 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
              School Subscription
            </h2>
          </div>
          <div className="w-full sm:w-auto flex flex-wrap items-center justify-between sm:justify-end gap-2.5 sm:gap-3">
            <div className="text-xs text-slate-600">
              Active Package: <strong className="text-slate-900">{currentPkg.name}</strong> · Valid
              until <span className="font-mono text-slate-900">{expiryDate}</span>
            </div>
            {onRefreshStatus && (
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void handleRefresh()}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 sm:py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </button>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Active Issued Invoice Notice */}
      {unpaidInvoices.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-start gap-3">
            <Receipt className="h-5 w-5 text-amber-800 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h3 className="font-display text-sm font-bold text-amber-950">
                {unpaidInvoices.length} Issued Invoice{unpaidInvoices.length === 1 ? '' : 's'}{' '}
                Awaiting Payment
              </h3>
              <p className="text-xs text-amber-900 mt-0.5">
                Latest: <strong>{unpaidInvoices[0].invoiceNumber || unpaidInvoices[0].id}</strong> —{' '}
                <span className="font-mono font-bold">
                  UGX {unpaidInvoices[0].totalAmountUgx.toLocaleString()}
                </span>
                {unpaidInvoices[0].dueDate ? ` · Due ${unpaidInvoices[0].dueDate}` : ''}.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSelectedInvoice(unpaidInvoices[0])}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-md bg-amber-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-900 whitespace-nowrap"
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>View Latest Invoice</span>
          </button>
        </div>
      )}

      {/* Platform Super Admin Contact Directory Card */}
      {resolvedContact && (
        <section className="rounded-lg border border-blue-200 bg-white overflow-hidden">
          <div className="px-3.5 sm:px-5 py-3.5 bg-blue-50/70 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-blue-950">
                Platform Super Admin Contact
              </h3>
            </div>
            {resolvedContact.officeHours && (
              <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-blue-900">
                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{resolvedContact.officeHours}</span>
              </div>
            )}
          </div>

          <div className="p-3.5 sm:p-5 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Account Officer
              </div>
              <div className="text-sm font-bold text-slate-900">{resolvedContact.name}</div>
              <div className="text-slate-600">
                {resolvedContact.title || 'Platform Super Admin'}
                {resolvedContact.organization ? ` · ${resolvedContact.organization}` : ''}
              </div>
              {resolvedContact.address && (
                <div className="inline-flex items-center gap-1 text-slate-500 pt-0.5">
                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                  <span>{resolvedContact.address}</span>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Phone &amp; WhatsApp
              </div>
              {resolvedContact.phone ? (
                <div className="flex items-center gap-2 flex-wrap">
                  <a
                    href={`tel:${resolvedContact.phone}`}
                    className="inline-flex items-center gap-1.5 font-mono font-semibold text-blue-900 hover:underline"
                  >
                    <Phone className="h-3.5 w-3.5 shrink-0" />
                    <span>{resolvedContact.phone}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopy('phone', resolvedContact.phone)}
                    className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                    aria-label="Copy Super Admin phone"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                  {copiedField === 'phone' && (
                    <span className="text-[11px] font-medium text-emerald-700">Copied</span>
                  )}
                </div>
              ) : (
                <div className="text-slate-500">Phone number not provided yet.</div>
              )}
              {resolvedContact.alternatePhone && (
                <a
                  href={`tel:${resolvedContact.alternatePhone}`}
                  className="inline-flex items-center gap-1.5 font-mono text-slate-700 hover:text-blue-900 hover:underline"
                >
                  <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span>Alt: {resolvedContact.alternatePhone}</span>
                </a>
              )}
              {resolvedContact.whatsapp && (
                <div className="flex items-center gap-1.5 font-mono text-slate-700">
                  <MessageSquare className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                  <span>WhatsApp: {resolvedContact.whatsapp}</span>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Email &amp; Settlement
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={`mailto:${resolvedContact.email}`}
                  className="inline-flex items-center gap-1.5 font-medium text-blue-900 hover:underline break-all"
                >
                  <Mail className="h-3.5 w-3.5 shrink-0" />
                  <span>{resolvedContact.email}</span>
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopy('email', resolvedContact.email)}
                  className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                  aria-label="Copy Super Admin email"
                >
                  <Copy className="h-3 w-3" />
                </button>
                {copiedField === 'email' && (
                  <span className="text-[11px] font-medium text-emerald-700">Copied</span>
                )}
              </div>
              {resolvedContact.website && (
                <div className="flex items-center gap-1.5 text-slate-700 break-all">
                  <Globe className="h-3.5 w-3.5 text-blue-800 shrink-0" />
                  <span>{resolvedContact.website}</span>
                </div>
              )}
              {resolvedContact.paymentInstructions && (
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  {resolvedContact.paymentInstructions}
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {usagePercent >= 90 && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            Your school is using <strong>{usagePercent}%</strong> of its licensed student seats (
            {activeStudentsCount} / {school.studentQuota}). Contact the Platform Super Admin to
            upgrade your school package before registering new students.
          </span>
        </div>
      )}

      {/* Issued Invoices Table */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="px-3.5 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900">Issued Invoices</h3>
          </div>
          <span className="text-xs text-slate-500 tabular-nums shrink-0">
            {visibleInvoices.length} invoice(s)
          </span>
        </div>

        {/* Mobile Invoices Cards */}
        <div className="divide-y divide-slate-200 md:hidden">
          {visibleInvoices.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No invoices have been issued to your school yet.
            </div>
          ) : (
            visibleInvoices.map((inv) => (
              <div key={inv.id} className="p-3.5 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-slate-900">
                      {inv.invoiceNumber || inv.id}
                    </div>
                    <div className="font-semibold text-slate-900 mt-0.5">
                      {inv.title || `${inv.termName} Subscription`}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {inv.termName} · {inv.academicYear} · {inv.activeStudentsCount} active
                      students
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded border px-2 py-0.5 text-[11px] font-semibold ${
                      inv.status === 'paid'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : inv.status === 'overdue'
                          ? 'bg-red-50 text-red-800 border-red-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {inv.status === 'paid'
                      ? 'Paid'
                      : inv.status === 'overdue'
                        ? 'Overdue'
                        : 'Issued · Unpaid'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50/70 px-3 py-2">
                  <div className="font-mono text-[11px] text-slate-600">
                    <div>Issued: {inv.issuedAt || '—'}</div>
                    <div>Due: {inv.dueDate || 'Upon receipt'}</div>
                  </div>
                  <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                    UGX {inv.totalAmountUgx.toLocaleString()}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedInvoice(inv)}
                    className="inline-flex items-center justify-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>View Details</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadSubscriptionInvoicePdf(inv, school, resolvedContact)}
                    className="inline-flex items-center justify-center gap-1.5 rounded border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-100"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download PDF</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Invoice #</th>
                <th className="py-3 px-4">Description / Term</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4">Issued / Due</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Document</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleInvoices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No invoices have been issued to your school yet.
                  </td>
                </tr>
              ) : (
                visibleInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {inv.invoiceNumber || inv.id}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">
                        {inv.title || `${inv.termName} Subscription`}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {inv.termName} · {inv.academicYear} · {inv.activeStudentsCount} active
                        students
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      UGX {inv.totalAmountUgx.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      <div>Issued: {inv.issuedAt || '—'}</div>
                      <div>Due: {inv.dueDate || 'Upon receipt'}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${
                          inv.status === 'paid'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : inv.status === 'overdue'
                              ? 'bg-red-50 text-red-800 border-red-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {inv.status === 'paid'
                          ? 'Paid'
                          : inv.status === 'overdue'
                            ? 'Overdue'
                            : 'Issued · Unpaid'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedInvoice(inv)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Eye className="h-3 w-3" />
                          <span>View</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadSubscriptionInvoicePdf(inv, school, resolvedContact)
                          }
                          className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-900 hover:bg-blue-100"
                        >
                          <Download className="h-3 w-3" />
                          <span>PDF</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Current License Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Current Package</span>
            <CreditCard className="h-4 w-4 text-blue-800" aria-hidden="true" />
          </div>
          <div className="font-display text-xl font-bold text-slate-900">{currentPkg.name}</div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Student Seat Capacity</span>
            <Users className="h-4 w-4 text-blue-800" aria-hidden="true" />
          </div>
          <div className="font-mono text-xl font-bold text-slate-900 tabular-nums">
            {activeStudentsCount} / {school.studentQuota}
          </div>
          <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
            <div
              className={`h-full rounded-full ${
                usagePercent >= 90 ? 'bg-amber-600' : 'bg-blue-800'
              }`}
              style={{ width: `${usagePercent}%` }}
            />
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>License Expiry</span>
            <CalendarClock className="h-4 w-4 text-blue-800" aria-hidden="true" />
          </div>
          <div
            className={`font-mono text-xl font-bold tabular-nums ${
              isExpired ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {expiryDate}
          </div>
          <div className="text-xs text-slate-500 capitalize">
            Status: {isExpired ? 'Expired' : school.subscriptionStatus || school.status}
          </div>
        </div>
      </div>

      {/* Four Subscription Packages (View-Only) */}
      <section className="rounded-lg border border-slate-200 bg-white p-3.5 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">Licensing Packages</h3>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-700">
            <ShieldCheck className="h-3.5 w-3.5 text-blue-800 shrink-0" aria-hidden="true" />
            <span>View Only · Managed by Platform Super Admin</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {SUBSCRIPTION_PACKAGES.map((pkg) => {
            const isCurrent = school.plan === pkg.id;

            return (
              <div
                key={pkg.id}
                className={`rounded-lg border p-4 flex flex-col justify-between gap-4 ${
                  isCurrent ? 'border-blue-800 bg-blue-50/40' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-display text-base font-bold text-slate-900">
                        {pkg.name}
                      </h4>
                      {isCurrent && (
                        <span className="rounded border border-blue-200 bg-blue-100/70 px-2 py-0.5 text-[11px] font-semibold text-blue-900">
                          Current Package
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="font-mono text-sm font-bold text-blue-900 tabular-nums">
                    Up to {pkg.studentQuota.toLocaleString()} Students
                  </div>

                  <ul className="space-y-1.5 text-xs text-slate-600">
                    {pkg.highlights.map((item) => (
                      <li key={item} className="flex items-start gap-1.5">
                        <Check
                          className="h-3.5 w-3.5 text-emerald-700 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-2.5 border-t border-slate-100 text-[11px] font-medium text-slate-500">
                  {isCurrent ? `Assigned to ${school.name}` : 'Assigned by Platform Super Admin'}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <InvoiceDetailModal
        invoice={selectedInvoice}
        school={school}
        fallbackContact={resolvedContact}
        onClose={() => setSelectedInvoice(null)}
      />
    </div>
  );
}
