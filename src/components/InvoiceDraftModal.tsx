import { useEffect, useMemo, useState } from 'react';
import { Edit3, FileText, Loader2, Mail, Phone, Plus, Send, Trash2, X } from 'lucide-react';
import type { SchoolTenant, SubscriptionInvoice, SuperAdminContact } from '../types';
import { platformApi } from '../utils/apiClient';

interface LineItemDraft {
  id: string;
  description: string;
  quantity: number;
  unitPriceUgx: number;
}

interface InvoiceDraftModalProps {
  open: boolean;
  schools: SchoolTenant[];
  initialSchoolId?: string | null;
  editingDraft?: SubscriptionInvoice | null;
  superAdminContact: SuperAdminContact | null;
  onEditContact?: () => void;
  onClose: () => void;
  onSaved: (invoice: SubscriptionInvoice, action: 'draft' | 'issue') => Promise<void> | void;
}

function defaultDueDate(): string {
  const date = new Date(Date.now() + 14 * 86400000);
  return date.toISOString().slice(0, 10);
}

export function InvoiceDraftModal({
  open,
  schools,
  initialSchoolId,
  editingDraft,
  superAdminContact,
  onEditContact,
  onClose,
  onSaved,
}: InvoiceDraftModalProps) {
  const [schoolId, setSchoolId] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [termName, setTermName] = useState<string>('Term III');
  const [academicYear, setAcademicYear] = useState<string>('2026');
  const [dueDate, setDueDate] = useState<string>(defaultDueDate());
  const [notes, setNotes] = useState<string>('');
  const [lineItems, setLineItems] = useState<LineItemDraft[]>([]);
  const [submittingAction, setSubmittingAction] = useState<'draft' | 'issue' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedSchool = useMemo(
    () => schools.find((s) => s.id === schoolId) ?? schools[0] ?? null,
    [schools, schoolId]
  );

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSubmittingAction(null);

    if (editingDraft) {
      setSchoolId(editingDraft.schoolId);
      setTitle(editingDraft.title || `${editingDraft.termName} Subscription Invoice`);
      setTermName(editingDraft.termName);
      setAcademicYear(editingDraft.academicYear);
      setDueDate(editingDraft.dueDate || defaultDueDate());
      setNotes(editingDraft.notes || '');
      const existingItems =
        editingDraft.lineItems && editingDraft.lineItems.length > 0
          ? editingDraft.lineItems
          : [
              {
                description: `${editingDraft.termName} Platform Subscription`,
                quantity: Math.max(1, editingDraft.activeStudentsCount || 1),
                unitPriceUgx: editingDraft.unitFeeUgx || editingDraft.totalAmountUgx,
                amountUgx: editingDraft.totalAmountUgx,
              },
            ];
      setLineItems(
        existingItems.map((item, idx) => ({
          id: `row-${idx}-${Date.now()}`,
          description: item.description,
          quantity: item.quantity,
          unitPriceUgx: item.unitPriceUgx,
        }))
      );
      return;
    }

    const target = schools.find((s) => s.id === initialSchoolId) ?? schools[0] ?? null;
    const resolvedSchoolId = target?.id ?? '';
    const activeStudents = Math.max(1, target?.activeStudentCount ?? 1);
    const defaultFee =
      target?.termFeePerStudentUgx && target.termFeePerStudentUgx > 0
        ? target.termFeePerStudentUgx
        : 4500;

    setSchoolId(resolvedSchoolId);
    setTermName(target?.termName || 'Term III');
    setAcademicYear(target?.academicYear || '2026');
    setTitle(
      `${target?.termName || 'Term III'} ${target?.academicYear || '2026'} Platform Subscription`
    );
    setDueDate(defaultDueDate());
    setNotes(
      superAdminContact?.paymentInstructions ||
        'Please remit payment using the Super Admin contact details below and share payment confirmation for immediate license renewal.'
    );
    setLineItems([
      {
        id: `row-1-${Date.now()}`,
        description: `${target?.plan ? target.plan.charAt(0).toUpperCase() + target.plan.slice(1) : 'Standard'} Plan — Active Student License`,
        quantity: activeStudents,
        unitPriceUgx: defaultFee,
      },
    ]);
  }, [open, editingDraft, initialSchoolId, schools, superAdminContact?.paymentInstructions]);

  const handleSchoolChange = (nextId: string) => {
    setSchoolId(nextId);
    if (editingDraft) return;
    const nextSchool = schools.find((s) => s.id === nextId);
    if (!nextSchool) return;
    setTermName(nextSchool.termName || 'Term III');
    setAcademicYear(nextSchool.academicYear || '2026');
    setTitle(`${nextSchool.termName} ${nextSchool.academicYear} Platform Subscription`);
    setLineItems([
      {
        id: `row-1-${Date.now()}`,
        description: `${nextSchool.plan.charAt(0).toUpperCase() + nextSchool.plan.slice(1)} Plan — Active Student License`,
        quantity: Math.max(1, nextSchool.activeStudentCount ?? 1),
        unitPriceUgx: nextSchool.termFeePerStudentUgx > 0 ? nextSchool.termFeePerStudentUgx : 4500,
      },
    ]);
  };

  const totalAmountUgx = useMemo(
    () =>
      lineItems.reduce(
        (sum, item) =>
          sum +
          Math.max(1, Math.round(item.quantity || 0)) *
            Math.max(0, Math.round(item.unitPriceUgx || 0)),
        0
      ),
    [lineItems]
  );

  if (!open) return null;

  const updateRow = (id: string, patch: Partial<LineItemDraft>) => {
    setLineItems((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const addRow = (preset?: { description: string; quantity: number; unitPriceUgx: number }) => {
    setLineItems((prev) => [
      ...prev,
      {
        id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        description: preset?.description ?? '',
        quantity: preset?.quantity ?? 1,
        unitPriceUgx: preset?.unitPriceUgx ?? 0,
      },
    ]);
  };

  const removeRow = (id: string) => {
    setLineItems((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  };

  const handleSubmit = async (action: 'draft' | 'issue') => {
    setError(null);
    if (!schoolId) {
      setError('Please select a school.');
      return;
    }
    const cleanItems = lineItems.map((item) => ({
      description: item.description.trim(),
      quantity: Math.max(1, Math.round(Number(item.quantity) || 0)),
      unitPriceUgx: Math.max(0, Math.round(Number(item.unitPriceUgx) || 0)),
    }));
    if (cleanItems.some((item) => item.description.length < 2)) {
      setError('Every line item requires a clear description.');
      return;
    }

    setSubmittingAction(action);
    try {
      const response = editingDraft
        ? await platformApi.updateInvoiceDraft(editingDraft.id, {
            title: title.trim(),
            termName: termName.trim(),
            academicYear: academicYear.trim(),
            dueDate: dueDate.trim() || undefined,
            notes: notes.trim() || undefined,
            lineItems: cleanItems,
            action,
          })
        : await platformApi.createInvoice({
            schoolId,
            title: title.trim(),
            termName: termName.trim(),
            academicYear: academicYear.trim(),
            dueDate: dueDate.trim() || undefined,
            notes: notes.trim() || undefined,
            lineItems: cleanItems,
            action,
          });
      await onSaved(response.invoice, action);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save invoice.');
    } finally {
      setSubmittingAction(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xl my-auto">
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 bg-slate-50 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-900 text-white">
              <FileText className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
                {editingDraft
                  ? `Edit Draft Invoice (${editingDraft.invoiceNumber || editingDraft.id})`
                  : 'Draft School Invoice'}
              </h3>
            </div>
          </div>

          <button
            type="button"
            disabled={submittingAction !== null}
            onClick={onClose}
            className="p-2 rounded-md text-slate-500 hover:bg-slate-200 hover:text-slate-900 shrink-0"
            aria-label="Close invoice composer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 overflow-y-auto text-xs">
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-red-800 font-medium">
              {error}
            </div>
          )}

          {/* Target School & Invoice Header Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Recipient School</label>
              <select
                value={schoolId}
                disabled={Boolean(editingDraft) || submittingAction !== null}
                onChange={(e) => handleSchoolChange(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 disabled:bg-slate-100"
              >
                {schools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.schoolCode}) — {s.activeStudentCount ?? 0} active students
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Term</label>
              <input
                type="text"
                value={termName}
                onChange={(e) => setTermName(e.target.value)}
                placeholder="Term III"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Academic Year</label>
              <input
                type="text"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                placeholder="2026"
                className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block font-semibold text-slate-700 mb-1">Invoice Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Term III 2026 Platform Subscription Invoice"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900"
              />
            </div>
          </div>

          {/* Line Items Builder */}
          <div className="rounded-lg border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="font-display font-bold text-slate-900 text-xs">
                Invoice Line Items
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    addRow({
                      description: 'Annual Platform License Renewal',
                      quantity: 1,
                      unitPriceUgx: 500000,
                    })
                  }
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  + Annual License Preset
                </button>
                <button
                  type="button"
                  onClick={() =>
                    addRow({
                      description: 'SMS / Report Card Setup & Support',
                      quantity: 1,
                      unitPriceUgx: 150000,
                    })
                  }
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  + Support Fee Preset
                </button>
                <button
                  type="button"
                  onClick={() => addRow()}
                  className="inline-flex items-center gap-1 rounded bg-blue-900 px-3 py-1 text-[11px] font-semibold text-white hover:bg-blue-950"
                >
                  <Plus className="h-3 w-3" />
                  <span>Add Line</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-white text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 px-4">Description</th>
                    <th className="py-2.5 px-3 w-24 text-right">Qty</th>
                    <th className="py-2.5 px-3 w-40 text-right">Unit Fee (UGX)</th>
                    <th className="py-2.5 px-4 w-40 text-right">Line Total (UGX)</th>
                    <th className="py-2.5 px-3 w-12" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lineItems.map((item) => {
                    const lineTotal =
                      Math.max(1, Math.round(item.quantity || 0)) *
                      Math.max(0, Math.round(item.unitPriceUgx || 0));
                    return (
                      <tr key={item.id}>
                        <td className="py-2.5 px-4">
                          <input
                            type="text"
                            value={item.description}
                            onChange={(e) => updateRow(item.id, { description: e.target.value })}
                            placeholder="Description of charge or subscription tier"
                            className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="number"
                            min={1}
                            max={100000}
                            value={item.quantity}
                            onChange={(e) =>
                              updateRow(item.id, { quantity: Number(e.target.value) || 1 })
                            }
                            className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-right font-mono tabular-nums text-xs text-slate-900"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="number"
                            min={0}
                            step={500}
                            value={item.unitPriceUgx}
                            onChange={(e) =>
                              updateRow(item.id, { unitPriceUgx: Number(e.target.value) || 0 })
                            }
                            className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-right font-mono tabular-nums text-xs text-slate-900"
                          />
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          UGX {lineTotal.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            disabled={lineItems.length <= 1}
                            onClick={() => removeRow(item.id)}
                            className="p-1.5 rounded text-slate-400 hover:text-red-700 hover:bg-red-50 disabled:opacity-30"
                            aria-label="Remove line item"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-600">
                {selectedSchool
                  ? `${selectedSchool.name} · Active Students: ${selectedSchool.activeStudentCount ?? 0} / ${selectedSchool.studentQuota}`
                  : ''}
              </span>
              <div className="text-right">
                <span className="text-slate-500 mr-3">Invoice Total:</span>
                <span className="font-mono text-base font-bold text-blue-900 tabular-nums">
                  UGX {totalAmountUgx.toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {/* Notes & Attached Super Admin Contact Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Notes &amp; Payment Reference Instructions
              </label>
              <textarea
                rows={4}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Include mobile money merchant code, bank account, or renewal terms visible to the School Admin..."
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900"
              />
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold text-slate-900">
                  Super Admin Contact Included on Issued Invoice
                </div>
                {onEditContact && (
                  <button
                    type="button"
                    onClick={onEditContact}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Edit3 className="h-3 w-3" aria-hidden="true" />
                    <span>Edit Details</span>
                  </button>
                )}
              </div>
              {superAdminContact ? (
                <div className="space-y-1 text-slate-600">
                  <div className="font-medium text-slate-900">
                    {superAdminContact.name}
                    {superAdminContact.title ? ` · ${superAdminContact.title}` : ''}
                  </div>
                  {superAdminContact.phone ? (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Phone className="h-3.5 w-3.5 text-blue-800" />
                      <span className="font-mono">{superAdminContact.phone}</span>
                      {superAdminContact.alternatePhone && (
                        <span className="font-mono">· Alt: {superAdminContact.alternatePhone}</span>
                      )}
                      {superAdminContact.whatsapp && (
                        <span>· WhatsApp: {superAdminContact.whatsapp}</span>
                      )}
                    </div>
                  ) : (
                    <div className="text-[11px] text-amber-700 font-medium">
                      Phone number not configured.
                    </div>
                  )}
                  <div className="flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 text-blue-800" />
                    <span>{superAdminContact.email}</span>
                  </div>
                  {superAdminContact.address && (
                    <div className="text-[11px] text-slate-500">{superAdminContact.address}</div>
                  )}
                  {superAdminContact.officeHours && (
                    <div className="text-[11px] text-slate-500">
                      Hours: {superAdminContact.officeHours}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-slate-500">Super Admin contact not configured.</p>
              )}
            </div>
          </div>
        </div>

        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-t border-slate-200 bg-slate-50 flex flex-col-reverse sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5 sm:gap-3 shrink-0">
          <button
            type="button"
            disabled={submittingAction !== null}
            onClick={onClose}
            className="w-full sm:w-auto min-h-[42px] sm:min-h-0 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            Cancel
          </button>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
            <button
              type="button"
              disabled={submittingAction !== null}
              onClick={() => void handleSubmit('draft')}
              className="w-full sm:w-auto min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
            >
              {submittingAction === 'draft' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Save as Draft (Hidden from School)</span>
            </button>

            <button
              type="button"
              disabled={submittingAction !== null}
              onClick={() => void handleSubmit('issue')}
              className="w-full sm:w-auto min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950 disabled:opacity-50"
            >
              {submittingAction === 'issue' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Issue Invoice to School</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
