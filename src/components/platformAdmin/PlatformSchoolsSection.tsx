import {
  Ban,
  Blocks,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClockAlert,
  Receipt,
  RefreshCw,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import type { SchoolStatus, SchoolTenant, SubscriptionPlan } from '../../types';

const STATUS_BADGE: Record<SchoolStatus, string> = {
  active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  trial: 'bg-amber-50 text-amber-800 border-amber-200',
  suspended: 'bg-red-50 text-red-800 border-red-200',
  expired: 'bg-slate-100 text-slate-700 border-slate-300',
};

interface PlatformSchoolsSectionProps {
  filteredSchools: SchoolTenant[];
  search: string;
  setSearch: (v: string) => void;
  busyId: string | null;
  onPlanChange: (school: SchoolTenant, plan: SubscriptionPlan) => void;
  onRenewLicense: (school: SchoolTenant, days?: number) => void;
  onOpenDraftModal: (schoolId: string) => void;
  onManageModules: (school: SchoolTenant) => void;
  onStatusChange: (school: SchoolTenant, nextStatus: SchoolStatus) => void;
  onRequestDeleteSchool: (school: SchoolTenant) => void;
}

export function PlatformSchoolsSection({
  filteredSchools,
  search,
  setSearch,
  busyId,
  onPlanChange,
  onRenewLicense,
  onOpenDraftModal,
  onManageModules,
  onStatusChange,
  onRequestDeleteSchool,
}: PlatformSchoolsSectionProps) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div className="p-3.5 sm:p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
          <Building2 className="h-4 w-4 text-blue-800 shrink-0" />
          <span>School &amp; License Management</span>
        </h3>

        <div className="relative w-full sm:w-72">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search school, MoES reg no, district..."
            className="w-full rounded-md border border-slate-300 pl-8 pr-3 py-2 sm:py-1.5 text-xs text-slate-900"
          />
        </div>
      </div>

      {/* Mobile Schools Card List */}
      <div className="divide-y divide-slate-200 md:hidden">
        {filteredSchools.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No schools match your search filter.
          </div>
        ) : (
          filteredSchools.map((school) => {
            const enrolled = school.activeStudentCount ?? 0;
            const expiryDate = school.licenseExpiresAt.slice(0, 10);
            const isPastExpiry = new Date(school.licenseExpiresAt).getTime() < Date.now();
            const effectiveStatus = school.subscriptionStatus || school.status;

            return (
              <div key={school.id} className="p-3.5 space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-semibold text-sm text-slate-900">{school.name}</span>
                      <span className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-blue-900">
                        {school.schoolCode}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 mt-0.5 break-all">
                      {school.ministryRegNo || 'MoES/SEC/—'} · {school.subdomain}.schuleflow.ug
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {school.subCounty || 'Central Division'}, {school.district}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded border px-2 py-0.5 text-[11px] font-semibold capitalize ${STATUS_BADGE[effectiveStatus]}`}
                  >
                    {effectiveStatus}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 rounded-md border border-slate-200 bg-slate-50/70 p-2.5">
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                      Package Plan
                    </div>
                    <select
                      value={school.plan}
                      disabled={busyId === school.id}
                      onChange={(e) => onPlanChange(school, e.target.value as SubscriptionPlan)}
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-800"
                    >
                      <option value="trial">Trial (80)</option>
                      <option value="starter">Starter (200)</option>
                      <option value="standard">Standard (500)</option>
                      <option value="enterprise">Enterprise (1500)</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Seats &amp; Expiry
                    </div>
                    <div className="font-mono text-[11px] font-semibold text-slate-800 tabular-nums">
                      {enrolled} / {school.studentQuota} seats
                    </div>
                    <div
                      className={`font-mono text-[11px] tabular-nums font-medium ${
                        isPastExpiry ? 'text-red-700' : 'text-slate-600'
                      }`}
                    >
                      Exp: {expiryDate}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={busyId === school.id}
                    onClick={() => onRenewLicense(school, 365)}
                    className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-medium text-blue-900 hover:bg-blue-100"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Renew +1 Yr</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === school.id}
                    onClick={() => onOpenDraftModal(school.id)}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Receipt className="h-3 w-3" />
                    <span>Draft Invoice</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === school.id}
                    onClick={() => onManageModules(school)}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Blocks className="h-3 w-3" />
                    <span>Modules</span>
                  </button>
                  {effectiveStatus !== 'active' && (
                    <button
                      type="button"
                      disabled={busyId === school.id}
                      onClick={() => onStatusChange(school, 'active')}
                      className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      <span>Activate</span>
                    </button>
                  )}
                  {effectiveStatus !== 'suspended' && (
                    <button
                      type="button"
                      disabled={busyId === school.id}
                      onClick={() => onStatusChange(school, 'suspended')}
                      className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-red-700 hover:bg-red-50"
                    >
                      <Ban className="h-3 w-3" />
                      <span>Suspend</span>
                    </button>
                  )}
                  {effectiveStatus !== 'expired' && (
                    <button
                      type="button"
                      disabled={busyId === school.id}
                      onClick={() => onStatusChange(school, 'expired')}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <ClockAlert className="h-3 w-3" />
                      <span>Expire</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyId === school.id}
                    onClick={() => onRequestDeleteSchool(school)}
                    className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 px-2.5 py-1.5 text-[11px] font-medium text-red-800 hover:bg-red-100"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Schools Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <th className="py-3 px-4">School &amp; MoES Reg No</th>
              <th className="py-3 px-4">Sub-county / District</th>
              <th className="py-3 px-4">Package &amp; Seats</th>
              <th className="py-3 px-4">License Expiry</th>
              <th className="py-3 px-4">Subscription Status</th>
              <th className="py-3 px-4 text-right">License Controls</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredSchools.map((school) => {
              const enrolled = school.activeStudentCount ?? 0;
              const expiryDate = school.licenseExpiresAt.slice(0, 10);
              const isPastExpiry = new Date(school.licenseExpiresAt).getTime() < Date.now();
              const effectiveStatus = school.subscriptionStatus || school.status;

              return (
                <tr key={school.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-slate-900">{school.name}</span>
                      <span className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-blue-900">
                        {school.schoolCode}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {school.ministryRegNo || 'MoES/SEC/—'} · {school.subdomain}.schuleflow.ug
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {school.email} · {school.phone}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-slate-700">
                    <div>{school.subCounty || 'Central Division'}</div>
                    <div className="text-[11px] text-slate-500">
                      {school.district} · {school.region}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <select
                      value={school.plan}
                      disabled={busyId === school.id}
                      onChange={(e) => onPlanChange(school, e.target.value as SubscriptionPlan)}
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800"
                    >
                      <option value="trial">Trial (80)</option>
                      <option value="starter">Starter (200)</option>
                      <option value="standard">Standard (500)</option>
                      <option value="enterprise">Enterprise (1500)</option>
                    </select>
                    <div className="flex items-center gap-1 font-mono text-[11px] text-slate-500 mt-1 tabular-nums">
                      <Users className="h-3 w-3 text-slate-400" />
                      <span>
                        {enrolled} / {school.studentQuota} seats · {school.staffCount ?? 0} staff
                      </span>
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <div
                      className={`inline-flex items-center gap-1 font-mono tabular-nums font-medium ${
                        isPastExpiry ? 'text-red-700' : 'text-slate-800'
                      }`}
                    >
                      <CalendarClock className="h-3.5 w-3.5 text-slate-400" />
                      <span>{expiryDate}</span>
                    </div>
                    {isPastExpiry && (
                      <div className="text-[10px] font-semibold text-red-700 mt-0.5">Past due</div>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold capitalize ${STATUS_BADGE[effectiveStatus]}`}
                    >
                      {effectiveStatus}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === school.id}
                        onClick={() => onRenewLicense(school, 365)}
                        className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-900 hover:bg-blue-100 whitespace-nowrap"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Renew +1 Yr</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyId === school.id}
                        onClick={() => onOpenDraftModal(school.id)}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                      >
                        <Receipt className="h-3 w-3" />
                        <span>Draft Invoice</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyId === school.id}
                        onClick={() => onManageModules(school)}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                      >
                        <Blocks className="h-3 w-3" />
                        <span>Modules</span>
                      </button>

                      {effectiveStatus !== 'active' && (
                        <button
                          type="button"
                          disabled={busyId === school.id}
                          onClick={() => onStatusChange(school, 'active')}
                          className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          <span>Activate</span>
                        </button>
                      )}

                      {effectiveStatus !== 'suspended' && (
                        <button
                          type="button"
                          disabled={busyId === school.id}
                          onClick={() => onStatusChange(school, 'suspended')}
                          className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50"
                        >
                          <Ban className="h-3 w-3" />
                          <span>Suspend</span>
                        </button>
                      )}

                      {effectiveStatus !== 'expired' && (
                        <button
                          type="button"
                          disabled={busyId === school.id}
                          onClick={() => onStatusChange(school, 'expired')}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <ClockAlert className="h-3 w-3" />
                          <span>Expire</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={busyId === school.id}
                        onClick={() => onRequestDeleteSchool(school)}
                        className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 px-2.5 py-1 text-[11px] font-medium text-red-800 hover:bg-red-100"
                        title={`Delete ${school.name}`}
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
