import { Download, Globe, Mail, MapPin, MessageSquare, Phone, Receipt, X } from 'lucide-react';
import type { SchoolTenant, SubscriptionInvoice, SuperAdminContact } from '../types';
import { downloadSubscriptionInvoicePdf } from '../utils/invoicePdf';

interface InvoiceDetailModalProps {
  invoice: SubscriptionInvoice | null;
  school?: Pick<
    SchoolTenant,
    'name' | 'schoolCode' | 'address' | 'phone' | 'email' | 'ministryRegNo'
  > | null;
  fallbackContact?: SuperAdminContact | null;
  onClose: () => void;
}

export function InvoiceDetailModal({
  invoice,
  school,
  fallbackContact,
  onClose,
}: InvoiceDetailModalProps) {
  if (!invoice) return null;

  const contact =
    (fallbackContact?.configured ? fallbackContact : null) ??
    invoice.superAdminContact ??
    fallbackContact ??
    null;
  const lineItems =
    invoice.lineItems && invoice.lineItems.length > 0
      ? invoice.lineItems
      : [
          {
            description: `${invoice.title || invoice.termName} (${invoice.activeStudentsCount} active students)`,
            quantity: Math.max(1, invoice.activeStudentsCount || 1),
            unitPriceUgx: invoice.unitFeeUgx || invoice.totalAmountUgx,
            amountUgx: invoice.totalAmountUgx,
          },
        ];

  const statusLabel =
    invoice.status === 'paid'
      ? 'Paid'
      : invoice.status === 'overdue'
        ? 'Overdue'
        : invoice.status === 'draft'
          ? 'Draft (Not Issued)'
          : 'Issued · Awaiting Payment';

  const statusStyle =
    invoice.status === 'paid'
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : invoice.status === 'overdue'
        ? 'bg-red-50 text-red-800 border-red-200'
        : invoice.status === 'draft'
          ? 'bg-slate-100 text-slate-700 border-slate-300'
          : 'bg-amber-50 text-amber-800 border-amber-200';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xl my-auto">
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 bg-slate-50 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-900 text-white">
              <Receipt className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
                  {invoice.title || `${invoice.termName} Subscription Invoice`}
                </h3>
                <span
                  className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${statusStyle}`}
                >
                  {statusLabel}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-md text-slate-500 hover:bg-slate-200 hover:text-slate-900 shrink-0"
            aria-label="Close invoice details"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-5 overflow-y-auto text-xs">
          {/* Billed To & Invoice Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Billed To
              </div>
              <div className="font-semibold text-slate-900 text-sm">
                {school?.name || invoice.schoolName || 'School Tenant'}
                {(school?.schoolCode || invoice.schoolCode) && (
                  <span className="ml-2 font-mono text-xs text-blue-900">
                    ({school?.schoolCode || invoice.schoolCode})
                  </span>
                )}
              </div>
              {school?.ministryRegNo && (
                <div className="text-slate-600 font-mono text-[11px]">
                  MoES Reg: {school.ministryRegNo}
                </div>
              )}
              {school?.address && <div className="text-slate-600">{school.address}</div>}
              {(school?.email || school?.phone) && (
                <div className="text-slate-600">
                  {school?.email}
                  {school?.phone ? ` · ${school.phone}` : ''}
                </div>
              )}
            </div>

            <div className="space-y-1 sm:text-right">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Invoice Metadata
              </div>
              <div className="font-mono text-slate-800">
                Invoice #: <strong>{invoice.invoiceNumber || invoice.id}</strong>
              </div>
              <div className="font-mono text-slate-600">
                Issued: {invoice.issuedAt || 'Draft (Not Issued)'}
              </div>
              <div className="font-mono text-slate-600">
                Due Date: {invoice.dueDate || 'Upon receipt'}
              </div>
              {invoice.paidAt && (
                <div className="font-mono text-emerald-700 font-semibold">
                  Paid: {invoice.paidAt}
                </div>
              )}
            </div>
          </div>

          {/* Line Items Table */}
          <div className="rounded-lg border border-slate-200 overflow-x-auto">
            <table className="w-full min-w-[480px] text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-4">Description</th>
                  <th className="py-2.5 px-3 text-right">Qty</th>
                  <th className="py-2.5 px-3 text-right">Unit Fee</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lineItems.map((item, idx) => (
                  <tr key={`${item.description}-${idx}`}>
                    <td className="py-3 px-4 font-medium text-slate-900">{item.description}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {item.quantity}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      UGX {item.unitPriceUgx.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      UGX {item.amountUgx.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200 bg-slate-50">
                  <td colSpan={3} className="py-3 px-4 text-right font-semibold text-slate-700">
                    Total Amount Due
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-base font-bold text-blue-900 tabular-nums whitespace-nowrap">
                    UGX {invoice.totalAmountUgx.toLocaleString()}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {invoice.notes && (
            <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-1">
              <div className="font-semibold text-slate-900">Notes &amp; Terms</div>
              <p className="text-slate-600 leading-relaxed whitespace-pre-line">{invoice.notes}</p>
            </div>
          )}

          {/* Platform Super Admin Contact Details */}
          {contact && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-4 space-y-2.5">
              <div className="font-display text-sm font-bold text-blue-950">
                Platform Super Admin Contact &amp; Settlement Details
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-slate-700">
                <div className="space-y-1">
                  <div className="font-semibold text-slate-900">{contact.name}</div>
                  {(contact.title || contact.organization) && (
                    <div className="text-[11px] text-slate-600">
                      {contact.title}
                      {contact.title && contact.organization ? ' · ' : ''}
                      {contact.organization}
                    </div>
                  )}
                  {contact.address && (
                    <div className="flex items-center gap-1 text-[11px] text-slate-600">
                      <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                      <span>{contact.address}</span>
                    </div>
                  )}
                  {contact.officeHours && (
                    <div className="text-[11px] text-slate-600">
                      Availability: {contact.officeHours}
                    </div>
                  )}
                </div>
                <div className="space-y-1.5">
                  {contact.phone && (
                    <a
                      href={`tel:${contact.phone}`}
                      className="flex items-center gap-1.5 font-mono text-blue-900 hover:underline"
                    >
                      <Phone className="h-3.5 w-3.5 shrink-0" />
                      <span>{contact.phone}</span>
                    </a>
                  )}
                  {contact.alternatePhone && (
                    <a
                      href={`tel:${contact.alternatePhone}`}
                      className="flex items-center gap-1.5 font-mono text-slate-700 hover:text-blue-900 hover:underline"
                    >
                      <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span>Alt: {contact.alternatePhone}</span>
                    </a>
                  )}
                  <a
                    href={`mailto:${contact.email}`}
                    className="flex items-center gap-1.5 text-blue-900 hover:underline"
                  >
                    <Mail className="h-3.5 w-3.5 shrink-0" />
                    <span>{contact.email}</span>
                  </a>
                  {contact.whatsapp && (
                    <div className="flex items-center gap-1.5 font-mono text-slate-700">
                      <MessageSquare className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                      <span>WhatsApp: {contact.whatsapp}</span>
                    </div>
                  )}
                  {contact.website && (
                    <div className="flex items-center gap-1.5 text-slate-700 break-all">
                      <Globe className="h-3.5 w-3.5 shrink-0 text-blue-800" />
                      <span>{contact.website}</span>
                    </div>
                  )}
                </div>
              </div>
              {contact.paymentInstructions && (
                <div className="pt-2 border-t border-blue-200/70 text-slate-700 leading-relaxed">
                  <strong>Payment Instructions:</strong> {contact.paymentInstructions}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-t border-slate-200 bg-slate-50 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto min-h-[42px] sm:min-h-0 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            Close
          </button>

          <button
            type="button"
            onClick={() => downloadSubscriptionInvoicePdf(invoice, school, fallbackContact)}
            className="w-full sm:w-auto min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download Invoice PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
}
