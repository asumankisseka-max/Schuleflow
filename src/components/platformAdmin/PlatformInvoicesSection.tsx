import {
  CheckCircle2,
  ClockAlert,
  Edit3,
  Eye,
  FileText,
  Plus,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import type { BillingStatus, SchoolTenant, SubscriptionInvoice } from '../../types';

const INVOICE_BADGE: Record<BillingStatus, string> = {
  draft: 'bg-slate-100 text-slate-700 border-slate-300',
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  paid: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  overdue: 'bg-red-50 text-red-800 border-red-200',
};

interface PlatformInvoicesSectionProps {
  schools: SchoolTenant[];
  filteredInvoices: SubscriptionInvoice[];
  invoiceFilter: 'all' | BillingStatus;
  setInvoiceFilter: (f: 'all' | BillingStatus) => void;
  invoiceSearch: string;
  setInvoiceSearch: (v: string) => void;
  busyInvoiceId: string | null;
  onOpenNewDraftModal: (schoolId?: string | null) => void;
  onOpenEditDraftModal: (invoice: SubscriptionInvoice) => void;
  onViewInvoice: (invoice: SubscriptionInvoice) => void;
  onIssueDraft: (invoice: SubscriptionInvoice) => void;
  onUpdateInvoiceStatus: (
    invoice: SubscriptionInvoice,
    status: 'paid' | 'pending' | 'overdue'
  ) => void;
  onDeleteDraft: (invoice: SubscriptionInvoice) => void;
}

export function PlatformInvoicesSection({
  schools,
  filteredInvoices,
  invoiceFilter,
  setInvoiceFilter,
  invoiceSearch,
  setInvoiceSearch,
  busyInvoiceId,
  onOpenNewDraftModal,
  onOpenEditDraftModal,
  onViewInvoice,
  onIssueDraft,
  onUpdateInvoiceStatus,
  onDeleteDraft,
}: PlatformInvoicesSectionProps) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div className="p-3.5 sm:p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
            <FileText className="h-4 w-4 text-blue-800 shrink-0" />
            <span>School Invoices</span>
          </h3>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full lg:w-auto">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md text-[11px] overflow-x-auto max-w-full">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'draft', label: 'Drafts' },
                { id: 'pending', label: 'Issued' },
                { id: 'paid', label: 'Paid' },
                { id: 'overdue', label: 'Overdue' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setInvoiceFilter(tab.id)}
                className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                  invoiceFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={invoiceSearch}
              onChange={(e) => setInvoiceSearch(e.target.value)}
              placeholder="Search invoice # or school..."
              className="w-full rounded-md border border-slate-300 pl-8 pr-3 py-2 sm:py-1.5 text-xs text-slate-900"
            />
          </div>

          <button
            type="button"
            disabled={schools.length === 0}
            onClick={() => onOpenNewDraftModal(schools[0]?.id ?? null)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1 rounded-md bg-blue-900 px-3 py-2 sm:py-1.5 text-xs font-semibold text-white hover:bg-blue-950 disabled:opacity-50 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Draft</span>
          </button>
        </div>
      </div>

      {/* Mobile Invoices Card List */}
      <div className="divide-y divide-slate-200 md:hidden">
        {filteredInvoices.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No invoices match the current filter.
          </div>
        ) : (
          filteredInvoices.map((inv) => {
            const busy = busyInvoiceId === inv.id;
            const statusLabel =
              inv.status === 'draft'
                ? 'Draft (Private)'
                : inv.status === 'pending'
                  ? 'Issued · Unpaid'
                  : inv.status === 'paid'
                    ? 'Paid'
                    : 'Overdue';
            return (
              <div key={inv.id} className="p-3.5 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-slate-900">
                      {inv.invoiceNumber || inv.id}
                    </div>
                    <div className="font-semibold text-slate-800 mt-0.5">
                      {inv.schoolName || inv.schoolId}
                      {inv.schoolCode ? ` (${inv.schoolCode})` : ''}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded border px-2 py-0.5 text-[11px] font-semibold ${
                      INVOICE_BADGE[inv.status]
                    }`}
                  >
                    {statusLabel}
                  </span>
                </div>

                <div className="text-slate-700">
                  <div className="font-medium text-slate-900">
                    {inv.title || `${inv.termName} Subscription`}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {inv.termName} · {inv.academicYear}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50/70 px-3 py-2">
                  <div className="font-mono text-[11px] text-slate-600">
                    <div>Due: {inv.dueDate || '—'}</div>
                    <div>{inv.issuedAt ? `Issued: ${inv.issuedAt}` : 'Not issued yet'}</div>
                  </div>
                  <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                    UGX {inv.totalAmountUgx.toLocaleString()}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => onViewInvoice(inv)}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Eye className="h-3 w-3" />
                    <span>View</span>
                  </button>

                  {inv.status === 'draft' && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onOpenEditDraftModal(inv)}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Edit3 className="h-3 w-3" />
                        <span>Edit Draft</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onIssueDraft(inv)}
                        className="inline-flex items-center gap-1 rounded bg-blue-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-950"
                      >
                        <Send className="h-3 w-3" />
                        <span>Issue to School</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onDeleteDraft(inv)}
                        className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-medium text-red-700 hover:bg-red-100"
                        aria-label="Delete draft invoice"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </>
                  )}

                  {(inv.status === 'pending' || inv.status === 'overdue') && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onUpdateInvoiceStatus(inv, 'paid')}
                      className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      <span>Mark Paid</span>
                    </button>
                  )}

                  {inv.status === 'pending' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onUpdateInvoiceStatus(inv, 'overdue')}
                      className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
                    >
                      <ClockAlert className="h-3 w-3" />
                      <span>Overdue</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Invoices Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <th className="py-3 px-4">Invoice #</th>
              <th className="py-3 px-4">School</th>
              <th className="py-3 px-4">Description / Term</th>
              <th className="py-3 px-4 text-right">Amount</th>
              <th className="py-3 px-4">Due / Issued</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredInvoices.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-500">
                  No invoices match the current filter.
                </td>
              </tr>
            ) : (
              filteredInvoices.map((inv) => {
                const busy = busyInvoiceId === inv.id;
                const statusLabel =
                  inv.status === 'draft'
                    ? 'Draft (Private)'
                    : inv.status === 'pending'
                      ? 'Issued · Unpaid'
                      : inv.status === 'paid'
                        ? 'Paid'
                        : 'Overdue';
                return (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {inv.invoiceNumber || inv.id}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">
                        {inv.schoolName || inv.schoolId}
                      </div>
                      {inv.schoolCode && (
                        <div className="font-mono text-[11px] text-slate-500">{inv.schoolCode}</div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">
                        {inv.title || `${inv.termName} Subscription`}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {inv.termName} · {inv.academicYear}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      UGX {inv.totalAmountUgx.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      <div>Due: {inv.dueDate || '—'}</div>
                      <div>{inv.issuedAt ? `Issued: ${inv.issuedAt}` : 'Not issued yet'}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${
                          INVOICE_BADGE[inv.status]
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onViewInvoice(inv)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                        >
                          <Eye className="h-3 w-3" />
                          <span>View</span>
                        </button>

                        {inv.status === 'draft' && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onOpenEditDraftModal(inv)}
                              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                            >
                              <Edit3 className="h-3 w-3" />
                              <span>Edit Draft</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onIssueDraft(inv)}
                              className="inline-flex items-center gap-1 rounded bg-blue-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-950 whitespace-nowrap"
                            >
                              <Send className="h-3 w-3" />
                              <span>Issue to School</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onDeleteDraft(inv)}
                              className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-100"
                              aria-label="Delete draft invoice"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </>
                        )}

                        {(inv.status === 'pending' || inv.status === 'overdue') && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onUpdateInvoiceStatus(inv, 'paid')}
                            className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            <span>Mark Paid</span>
                          </button>
                        )}

                        {inv.status === 'pending' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onUpdateInvoiceStatus(inv, 'overdue')}
                            className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100 whitespace-nowrap"
                          >
                            <ClockAlert className="h-3 w-3" />
                            <span>Overdue</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
