import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, FilePlus2, Loader2, Plus } from 'lucide-react';
import type { StreamClass } from '../../types';
import { apiFetch } from '../../utils/apiClient';

interface FeeItemRow {
  id: string;
  code: string;
  name: string;
  defaultAmountUgx: number;
  isOptional: boolean;
  active: boolean;
}

interface FeeStructureRow {
  id: string;
  name: string;
  classId: string | null;
  term: string;
  academicYear: string;
  boardingStatus: string;
  totalUgx?: number;
}

interface FeeSetupPanelProps {
  schoolId: string;
  classes: StreamClass[];
  academicYear: string;
  termName: string;
  canWrite: boolean;
}

export function FeeSetupPanel({
  schoolId,
  classes,
  academicYear,
  termName,
  canWrite,
}: FeeSetupPanelProps) {
  const [items, setItems] = useState<FeeItemRow[]>([]);
  const [structures, setStructures] = useState<FeeStructureRow[]>([]);
  const [holdAbove, setHoldAbove] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [itemCode, setItemCode] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemAmount, setItemAmount] = useState('');

  const [structName, setStructName] = useState(`${termName} ${academicYear} Fees`);
  const [structClassId, setStructClassId] = useState('');
  const [structLines, setStructLines] = useState<Record<string, string>>({});

  const loadSetup = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [setup, settingsRes] = await Promise.all([
        apiFetch<{ items: FeeItemRow[]; structures: FeeStructureRow[] }>(
          `/api/v1/schools/${encodeURIComponent(schoolId)}/fees/setup`
        ),
        apiFetch<{ holdReportsAboveUgx: number | null }>(
          `/api/v1/schools/${encodeURIComponent(schoolId)}/fees/settings`
        ),
      ]);
      setItems(setup.items ?? []);
      setStructures(setup.structures ?? []);
      setHoldAbove(
        settingsRes.holdReportsAboveUgx !== null && settingsRes.holdReportsAboveUgx !== undefined
          ? String(settingsRes.holdReportsAboveUgx)
          : ''
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load fee setup.');
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    void loadSetup();
  }, [loadSetup]);

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Math.round(Number(itemAmount));
    if (!Number.isInteger(amount) || amount < 0) {
      setError('Enter a whole UGX amount (no decimals).');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/v1/schools/${encodeURIComponent(schoolId)}/fees/items`, {
        method: 'POST',
        body: JSON.stringify({
          code: itemCode.trim().toUpperCase(),
          name: itemName.trim(),
          defaultAmountUgx: amount,
        }),
      });
      setItemCode('');
      setItemName('');
      setItemAmount('');
      setNotice('Fee item saved.');
      await loadSetup();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save fee item.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateStructure = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = items
      .filter((it) => {
        const raw = structLines[it.id];
        return raw !== undefined && raw.trim() !== '' && Number(raw) > 0;
      })
      .map((it) => ({
        feeItemId: it.id,
        label: it.name,
        amountUgx: Math.round(Number(structLines[it.id])),
      }));
    if (lines.length === 0) {
      setError('Enter an amount for at least one fee item.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/v1/schools/${encodeURIComponent(schoolId)}/fees/structures`, {
        method: 'POST',
        body: JSON.stringify({
          name: structName.trim(),
          classId: structClassId || null,
          term: termName,
          academicYear,
          lines,
        }),
      });
      setStructLines({});
      setNotice('Fee structure created.');
      await loadSetup();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create fee structure.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateInvoices = async (structureId: string, classId: string | null) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ createdCount: number; skippedCount: number }>(
        `/api/v1/schools/${encodeURIComponent(schoolId)}/fees/invoices/generate`,
        {
          method: 'POST',
          body: JSON.stringify({
            structureId,
            classId: classId || undefined,
          }),
        }
      );
      setNotice(
        `Generated ${res.createdCount} invoice(s). Skipped ${res.skippedCount} already invoiced.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate invoices.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveHoldSetting = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const val = holdAbove.trim() === '' ? null : Math.max(0, Math.round(Number(holdAbove)));
      await apiFetch(`/api/v1/schools/${encodeURIComponent(schoolId)}/fees/settings`, {
        method: 'PUT',
        body: JSON.stringify({ holdReportsAboveUgx: val }),
      });
      setNotice(
        val === null
          ? 'Report card fee hold disabled.'
          : `Report cards will warn when balance exceeds UGX ${val.toLocaleString('en-UG')}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update setting.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading fee configuration...
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs">
      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {notice}
        </div>
      )}

      {/* Report Card Hold Policy */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
        <h3 className="text-sm font-semibold text-slate-900">Report Card Balance Hold</h3>
        <p className="text-slate-600">
          Optional: warn staff on report cards when a student owes more than the UGX amount below.
          Leave blank to turn off.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="number"
            min={0}
            step={1}
            disabled={!canWrite}
            value={holdAbove}
            onChange={(e) => setHoldAbove(e.target.value)}
            placeholder="e.g. 200000"
            className="w-44 min-h-[42px] rounded-md border border-slate-300 px-3 font-mono tabular-nums"
          />
          {canWrite && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveHoldSetting()}
              className="min-h-[42px] rounded-md bg-blue-900 px-4 font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              Save Policy
            </button>
          )}
        </div>
      </div>

      {/* Fee Items */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900">Fee Items</h3>
        {canWrite && (
          <form onSubmit={handleAddItem} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input
              type="text"
              required
              value={itemCode}
              onChange={(e) => setItemCode(e.target.value)}
              placeholder="Code (e.g. TUI)"
              className="min-h-[42px] rounded-md border border-slate-300 px-3 font-mono uppercase"
            />
            <input
              type="text"
              required
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="Name (e.g. Tuition)"
              className="min-h-[42px] rounded-md border border-slate-300 px-3"
            />
            <input
              type="number"
              required
              min={0}
              step={1}
              value={itemAmount}
              onChange={(e) => setItemAmount(e.target.value)}
              placeholder="Amount (UGX)"
              className="min-h-[42px] rounded-md border border-slate-300 px-3 font-mono tabular-nums"
            />
            <button
              type="submit"
              disabled={busy}
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-900 px-3 font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Item
            </button>
          </form>
        )}

        {items.length === 0 ? (
          <p className="text-slate-500">No fee items yet. Add tuition, boarding, or uniform items above.</p>
        ) : (
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {items.map((it) => (
              <div key={it.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                <div>
                  <span className="font-mono font-semibold text-slate-900">{it.code}</span>{' '}
                  <span className="text-slate-700">{it.name}</span>
                </div>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  UGX {it.defaultAmountUgx.toLocaleString('en-UG')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Fee Structures & Bulk Invoice Generation */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900">Fee Structures &amp; Invoicing</h3>
        {canWrite && items.length > 0 && (
          <form onSubmit={handleCreateStructure} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={structName}
                onChange={(e) => setStructName(e.target.value)}
                placeholder="Structure name"
                className="min-h-[42px] rounded-md border border-slate-300 bg-white px-3"
              />
              <select
                value={structClassId}
                onChange={(e) => setStructClassId(e.target.value)}
                className="min-h-[42px] rounded-md border border-slate-300 bg-white px-3"
              >
                <option value="">All Classes</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {items.map((it) => (
                <label
                  key={it.id}
                  className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2.5 py-2"
                >
                  <span className="truncate text-slate-700">{it.name}</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    placeholder={String(it.defaultAmountUgx)}
                    value={structLines[it.id] ?? ''}
                    onChange={(e) =>
                      setStructLines((prev) => ({ ...prev, [it.id]: e.target.value }))
                    }
                    className="w-28 rounded border border-slate-300 px-2 py-1 text-right font-mono tabular-nums"
                  />
                </label>
              ))}
            </div>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-4 font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Structure
            </button>
          </form>
        )}

        {structures.length === 0 ? (
          <p className="text-slate-500">No fee structures created yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {structures.map((st) => {
              const clsName = st.classId
                ? classes.find((c) => c.id === st.classId)?.name || st.classId
                : 'All Classes';
              return (
                <div
                  key={st.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{st.name}</p>
                    <p className="text-[11px] text-slate-500 font-mono">
                      {clsName} · {st.term} {st.academicYear}
                    </p>
                  </div>
                  {canWrite && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleGenerateInvoices(st.id, st.classId)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-3 font-semibold text-blue-900 hover:bg-blue-100 disabled:opacity-50"
                    >
                      <FilePlus2 className="h-3.5 w-3.5" />
                      Generate Invoices
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
