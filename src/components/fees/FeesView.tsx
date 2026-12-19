import { useState } from 'react';
import { FileBarChart, Plus, Settings, Upload, Wallet } from 'lucide-react';
import { useSchoolContext } from '../../context/SchoolContext';
import { normalizeUserRole } from '../../utils/rbac';
import { FeeReportsPanel } from './FeeReportsPanel';
import { FeeSetupPanel } from './FeeSetupPanel';
import { OpeningBalanceImportModal } from './OpeningBalanceImportModal';
import { QuickPaymentModal } from './QuickPaymentModal';

export function FeesView() {
  const { activeSchoolId, db, authProfile, academicYear, termName } = useSchoolContext();
  const role = normalizeUserRole(authProfile?.schoolRole ?? 'teacher');
  const canWrite = role === 'school_admin' || role === 'bursar';
  const [subTab, setSubTab] = useState<'reports' | 'setup'>('reports');
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  if (!activeSchoolId || !db) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 no-print">
        <div className="flex items-center gap-2 min-w-0">
          <Wallet className="h-5 w-5 text-blue-900 shrink-0" />
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
              School Fees
            </h2>
            <p className="text-[11px] text-slate-500">
              Amounts in UGX (whole shillings) · Append-only receipt ledger
            </p>
          </div>
        </div>

        {canWrite && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5" />
              Opening Balances
            </button>
            <button
              type="button"
              onClick={() => setPaymentOpen(true)}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-4 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Plus className="h-4 w-4" />
              Record Payment
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-white p-1 no-print">
        <button
          type="button"
          onClick={() => setSubTab('reports')}
          className={`flex-1 sm:flex-initial min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-md px-3.5 text-xs font-semibold ${
            subTab === 'reports' ? 'bg-blue-900 text-white' : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <FileBarChart className="h-3.5 w-3.5" />
          Arrears &amp; Collections
        </button>
        <button
          type="button"
          onClick={() => setSubTab('setup')}
          className={`flex-1 sm:flex-initial min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-md px-3.5 text-xs font-semibold ${
            subTab === 'setup' ? 'bg-blue-900 text-white' : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Settings className="h-3.5 w-3.5" />
          Items &amp; Structures
        </button>
      </div>

      {subTab === 'reports' ? (
        <FeeReportsPanel
          schoolId={activeSchoolId}
          classes={db.classes}
          canWrite={canWrite}
          refreshKey={refreshKey}
        />
      ) : (
        <FeeSetupPanel
          schoolId={activeSchoolId}
          classes={db.classes}
          academicYear={academicYear}
          termName={termName}
          canWrite={canWrite}
        />
      )}

      <QuickPaymentModal
        open={paymentOpen}
        schoolId={activeSchoolId}
        onClose={() => setPaymentOpen(false)}
        onRecorded={() => setRefreshKey((k) => k + 1)}
      />

      <OpeningBalanceImportModal
        open={importOpen}
        schoolId={activeSchoolId}
        onClose={() => setImportOpen(false)}
        onImported={() => setRefreshKey((k) => k + 1)}
      />
    </div>
  );
}
