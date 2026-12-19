import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  Edit3,
  KeyRound,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useSchoolContext } from '../context/SchoolContext';
import type { ParentAccountRecord, ParentAccountStatus, ParentActivationSlip } from '../types';
import { apiFetch } from '../utils/apiClient';
import { downloadParentActivationSlipPdf } from '../utils/idCardPdf';
import { normalizeUserRole } from '../utils/rbac';
import { GuardianImportModal } from './guardians/GuardianImportModal';
import { ParentAccessLogPanel } from './guardians/ParentAccessLogPanel';

const STATUS_LABELS: Record<ParentAccountStatus, { label: string; colorClass: string }> = {
  pending_activation: { label: 'Pending Activation', colorClass: 'text-amber-700' },
  active: { label: 'Active', colorClass: 'text-emerald-700' },
  suspended: { label: 'Suspended', colorClass: 'text-rose-700' },
  deactivated: { label: 'Deactivated', colorClass: 'text-slate-500' },
};

export function ParentAccountsView() {
  const { db, tenantApi, activeSchool, activeSchoolId, authProfile } = useSchoolContext();
  const isAdmin = normalizeUserRole(authProfile?.schoolRole ?? 'teacher') === 'school_admin';
  const [parents, setParents] = useState<ParentAccountRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [studentFilter, setStudentFilter] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [maxGuardians, setMaxGuardians] = useState(4);
  const [savingMax, setSavingMax] = useState(false);
  const [editingParent, setEditingParent] = useState<ParentAccountRecord | null>(null);
  const [activationSlip, setActivationSlip] = useState<ParentActivationSlip | null>(null);
  const [tempPasswordInfo, setTempPasswordInfo] = useState<{
    fullName: string;
    username: string;
    temporaryPassword: string;
  } | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Form state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [relationship, setRelationship] = useState('Parent / Guardian');
  const [isPrimary, setIsPrimary] = useState(true);
  const [status, setStatus] = useState<ParentAccountStatus>('active');
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [studentPickerSearch, setStudentPickerSearch] = useState('');
  const [contactConsent, setContactConsent] = useState(false);
  const [receivesNotices, setReceivesNotices] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const students = useMemo(
    () =>
      (db?.students ?? [])
        .filter((s) => s.status === 'active')
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [db?.students]
  );

  const classMap = useMemo(() => new Map((db?.classes ?? []).map((c) => [c.id, c])), [db?.classes]);

  const loadParents = useCallback(async () => {
    if (!tenantApi) return;
    setLoading(true);
    try {
      const res = await tenantApi.listParents();
      setParents(res.parents);
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to load parent accounts.',
      });
    } finally {
      setLoading(false);
    }
  }, [tenantApi]);

  useEffect(() => {
    void loadParents();
  }, [loadParents]);

  useEffect(() => {
    if (!activeSchoolId) return;
    apiFetch<{ maxGuardiansPerChild: number }>(
      `/api/v1/schools/${encodeURIComponent(activeSchoolId)}/guardians/settings`
    )
      .then((res) => {
        if (typeof res.maxGuardiansPerChild === 'number') setMaxGuardians(res.maxGuardiansPerChild);
      })
      .catch(() => undefined);
  }, [activeSchoolId]);

  const handleSaveMaxGuardians = async () => {
    if (!activeSchoolId || !isAdmin) return;
    setSavingMax(true);
    try {
      await apiFetch(
        `/api/v1/schools/${encodeURIComponent(activeSchoolId)}/guardians/settings`,
        { method: 'PUT', body: JSON.stringify({ maxGuardiansPerChild: maxGuardians }) }
      );
      setStatusMessage({ type: 'ok', text: `Max guardians per child set to ${maxGuardians}.` });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save guardian limit.',
      });
    } finally {
      setSavingMax(false);
    }
  };

  const handlePatchLink = async (
    parentId: string,
    studentId: string,
    patch: {
      status?: 'active' | 'suspended';
      suspendedReason?: string | null;
      isPrimary?: boolean;
      canViewResults?: boolean;
      canViewAttendance?: boolean;
      canViewFees?: boolean;
    }
  ) => {
    if (!activeSchoolId || !isAdmin) return;
    try {
      await apiFetch(
        `/api/v1/schools/${encodeURIComponent(activeSchoolId)}/guardians/${encodeURIComponent(parentId)}/links/${encodeURIComponent(studentId)}`,
        { method: 'PATCH', body: JSON.stringify(patch) }
      );
      await loadParents();
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not update guardian link.',
      });
    }
  };

  const openCreateModal = () => {
    setEditingParent(null);
    setFullName('');
    setPhone('');
    setEmail('');
    setRelationship('Parent / Guardian');
    setIsPrimary(true);
    setStatus('active');
    setSelectedStudentIds([]);
    setStudentPickerSearch('');
    setShowForm(true);
  };

  const openEditModal = (parent: ParentAccountRecord) => {
    setEditingParent(parent);
    setFullName(parent.fullName);
    setPhone(parent.phone);
    setEmail(parent.email || '');
    setRelationship(parent.linkedChildren[0]?.relationship || 'Parent / Guardian');
    setIsPrimary(parent.linkedChildren[0]?.isPrimary ?? true);
    setStatus(parent.status);
    setSelectedStudentIds(parent.linkedChildren.map((c) => c.studentId));
    setStudentPickerSearch('');
    setContactConsent(Boolean(parent.contactConsent));
    setReceivesNotices(parent.receivesNotices !== false);
    setShowForm(true);
  };

  const toggleStudentSelection = (studentId: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId]
    );
  };

  const handleSaveParent = async (e: FormEvent) => {
    e.preventDefault();
    if (!tenantApi) return;
    if (selectedStudentIds.length === 0) {
      setStatusMessage({ type: 'err', text: 'Select at least one linked child.' });
      return;
    }

    setSubmitting(true);
    setStatusMessage(null);
    try {
      if (editingParent) {
        await tenantApi.updateParent(editingParent.id, {
          fullName,
          phone,
          email: email.trim(),
          status,
          studentIds: selectedStudentIds,
          relationship,
          isPrimary,
        });
        if (activeSchoolId && isAdmin) {
          await apiFetch(
            `/api/v1/schools/${encodeURIComponent(activeSchoolId)}/guardians/${encodeURIComponent(editingParent.id)}/preferences`,
            {
              method: 'PATCH',
              body: JSON.stringify({ contactConsent, receivesNotices }),
            }
          ).catch(() => undefined);
        }
        setShowForm(false);
        await loadParents();
        setStatusMessage({ type: 'ok', text: `Updated parent account ${editingParent.username}.` });
      } else {
        const res = await tenantApi.createParent({
          fullName,
          phone,
          email: email.trim(),
          studentIds: selectedStudentIds,
          relationship,
          isPrimary,
        });
        setShowForm(false);
        setActivationSlip(res.activationSlip);
        await loadParents();
        setStatusMessage({
          type: 'ok',
          text: `Registered ${res.parent.fullName}.`,
        });
      }
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save parent account.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickStatusToggle = async (
    parent: ParentAccountRecord,
    nextStatus: ParentAccountStatus
  ) => {
    if (!tenantApi) return;
    setStatusMessage(null);
    try {
      await tenantApi.updateParent(parent.id, {
        fullName: parent.fullName,
        phone: parent.phone,
        email: parent.email || '',
        status: nextStatus,
        studentIds: parent.linkedChildren.map((c) => c.studentId),
        relationship: parent.linkedChildren[0]?.relationship || 'Parent / Guardian',
        isPrimary: parent.linkedChildren[0]?.isPrimary ?? true,
      });
      await loadParents();
      setStatusMessage({
        type: 'ok',
        text: `${parent.fullName} status changed to ${STATUS_LABELS[nextStatus].label}.`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not update parent status.',
      });
    }
  };

  const handleReissueActivation = async (parentId: string) => {
    if (!tenantApi) return;
    setStatusMessage(null);
    try {
      const res = await tenantApi.reissueParentActivation(parentId);
      setActivationSlip(res.activationSlip);
      await loadParents();
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not reissue activation code.',
      });
    }
  };

  const handleAdminPasswordReset = async (parentId: string) => {
    if (!tenantApi) return;
    setStatusMessage(null);
    try {
      const res = await tenantApi.resetParentPassword(parentId);
      setTempPasswordInfo(res);
      await loadParents();
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to reset parent password.',
      });
    }
  };

  const filteredParents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return parents.filter((p) => {
      if (studentFilter && !p.linkedChildren.some((c) => c.studentId === studentFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        p.fullName.toLowerCase().includes(q) ||
        p.username.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        (p.email || '').toLowerCase().includes(q) ||
        p.linkedChildren.some(
          (c) => c.fullName.toLowerCase().includes(q) || c.admissionNo.toLowerCase().includes(q)
        )
      );
    });
  }, [parents, searchTerm, studentFilter]);

  const filteredStudentsForPicker = useMemo(() => {
    const q = studentPickerSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        s.admissionNo.toLowerCase().includes(q) ||
        (classMap.get(s.classId)?.name || '').toLowerCase().includes(q)
    );
  }, [students, studentPickerSearch, classMap]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Parent &amp; Guardian Accounts</h2>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs">
              <span className="text-slate-600 whitespace-nowrap">Max/child</span>
              <input
                type="number"
                min={1}
                max={12}
                value={maxGuardians}
                onChange={(e) => setMaxGuardians(Math.max(1, Math.min(12, Number(e.target.value) || 4)))}
                className="w-12 rounded border border-slate-300 px-1.5 py-1 text-center font-mono"
              />
              <button
                type="button"
                disabled={savingMax}
                onClick={() => void handleSaveMaxGuardians()}
                className="rounded border border-slate-300 px-2 py-1 font-medium text-slate-700 hover:bg-slate-100"
              >
                Save
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowImport(true)}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-4 w-4" />
              Import Legacy
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-school-primary px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-school-primary-hover"
            >
              <Plus className="h-4 w-4" />
              Register Parent / Guardian
            </button>
          </div>
        )}
      </div>

      {statusMessage && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            statusMessage.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* Printable Activation Slip Modal / Card */}
      {activationSlip && (
        <div className="rounded-xl border-2 border-slate-900 bg-white p-5 shadow-md">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">{activationSlip.fullName}</h3>
            </div>
            <button
              type="button"
              onClick={() => setActivationSlip(null)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close activation slip"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 rounded-lg bg-slate-50 p-4 sm:grid-cols-3">
            <div>
              <p className="text-[11px] font-medium text-slate-500 uppercase">School Code</p>
              <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                {activationSlip.schoolCode}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500 uppercase">Username</p>
              <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                {activationSlip.username}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500 uppercase">Activation Code</p>
              <p className="mt-0.5 font-mono text-base font-bold tracking-wider text-school-primary">
                {activationSlip.activationCode}
              </p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <span className="font-mono tabular-nums">
              Expires {new Date(activationSlip.expiresAt).toLocaleDateString('en-UG')} · Children:{' '}
              {activationSlip.linkedChildren.map((c) => c.fullName).join(', ')}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Printer className="h-3.5 w-3.5" /> Print Sheet
              </button>
              <button
                type="button"
                onClick={() =>
                  void downloadParentActivationSlipPdf(
                    activationSlip,
                    activeSchool?.primaryColor || '#1e3a8a'
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-school-primary px-3 py-1.5 font-semibold text-white hover:bg-school-primary-hover"
              >
                <Download className="h-3.5 w-3.5" /> Download PDF Slip
              </button>
            </div>
          </div>
        </div>
      )}

      {/* One-time Admin Password Reset Notice */}
      {tempPasswordInfo && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <div>
            <p className="font-bold">Temporary Password Issued for {tempPasswordInfo.fullName}</p>
            <p className="mt-0.5 text-xs">
              Username: <span className="font-mono font-semibold">{tempPasswordInfo.username}</span>{' '}
              · Temporary Password:{' '}
              <span className="font-mono font-bold underline">
                {tempPasswordInfo.temporaryPassword}
              </span>{' '}
              (parent must change on next login)
            </p>
          </div>
          <button
            type="button"
            onClick={() => setTempPasswordInfo(null)}
            className="rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-semibold text-amber-900"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search parent name, phone, username, or child…"
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs focus:border-slate-900 focus:outline-none"
          />
        </div>
        <select
          value={studentFilter}
          onChange={(e) => setStudentFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-slate-900 focus:outline-none"
        >
          <option value="">Filter by Student (All)</option>
          {students.map((s) => (
            <option key={s.id} value={s.id}>
              {s.fullName} ({s.admissionNo})
            </option>
          ))}
        </select>
      </div>

      {/* Parent Table */}
      {loading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white p-12 text-sm text-slate-500">
          <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Loading parent directory…
        </div>
      ) : filteredParents.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Users className="mx-auto mb-2 h-8 w-8 text-slate-300" />
          <p className="text-sm font-medium text-slate-700">
            No parent or guardian accounts registered yet
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Parent / Guardian</th>
                  <th className="px-4 py-3">Username &amp; Contact</th>
                  <th className="px-4 py-3">Linked Children</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredParents.map((p) => {
                  const stInfo = STATUS_LABELS[p.status] || STATUS_LABELS.active;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{p.fullName}</p>
                        <p className="text-[11px] text-slate-500">
                          {p.linkedChildren[0]?.relationship || 'Parent / Guardian'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-mono font-semibold text-slate-800">{p.username}</p>
                        <p className="font-mono tabular-nums text-[11px] text-slate-500">
                          {p.phone}
                          {p.email ? ` · ${p.email}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="space-y-1.5">
                          {p.linkedChildren.map((c) => (
                            <div key={c.studentId} className="space-y-0.5">
                              <p className="text-slate-800">
                                {c.fullName}{' '}
                                <span className="font-mono text-[11px] text-slate-500">
                                  ({c.className} · {c.admissionNo})
                                </span>
                                {c.isPrimary ? ' · Primary' : ''}
                                {c.status === 'suspended' ? (
                                  <span className="ml-1 text-rose-700 font-semibold">
                                    · Link suspended
                                  </span>
                                ) : null}
                              </p>
                              {isAdmin && (
                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] text-slate-600">
                                  <label className="inline-flex items-center gap-1 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={c.canViewResults !== false}
                                      onChange={(e) =>
                                        void handlePatchLink(p.id, c.studentId, {
                                          canViewResults: e.target.checked,
                                        })
                                      }
                                    />
                                    Results
                                  </label>
                                  <label className="inline-flex items-center gap-1 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={c.canViewAttendance !== false}
                                      onChange={(e) =>
                                        void handlePatchLink(p.id, c.studentId, {
                                          canViewAttendance: e.target.checked,
                                        })
                                      }
                                    />
                                    Attendance
                                  </label>
                                  <label className="inline-flex items-center gap-1 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={c.canViewFees !== false}
                                      onChange={(e) =>
                                        void handlePatchLink(p.id, c.studentId, {
                                          canViewFees: e.target.checked,
                                        })
                                      }
                                    />
                                    Fees
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handlePatchLink(p.id, c.studentId, {
                                        status: c.status === 'suspended' ? 'active' : 'suspended',
                                        suspendedReason:
                                          c.status === 'suspended' ? null : 'Suspended by admin',
                                      })
                                    }
                                    className="underline text-slate-500 hover:text-slate-900"
                                  >
                                    {c.status === 'suspended' ? 'Restore link' : 'Suspend link'}
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`font-semibold ${stInfo.colorClass}`}>{stInfo.label}</span>
                        {p.lastLoginAt && (
                          <p className="font-mono text-[10px] text-slate-400">
                            Last login {new Date(p.lastLoginAt).toLocaleDateString('en-UG')}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {isAdmin ? (
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                            >
                              <Edit3 className="h-3 w-3" /> Edit / Link
                            </button>
                            {p.status !== 'suspended' && p.status !== 'deactivated' && (
                              <button
                                type="button"
                                onClick={() => void handleReissueActivation(p.id)}
                                className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                                title="Issue new printable activation code"
                              >
                                <Printer className="h-3 w-3" /> Activation Slip
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleAdminPasswordReset(p.id)}
                              className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                              title="Issue temporary password without SMS"
                            >
                              <KeyRound className="h-3 w-3" /> Reset Pwd
                            </button>
                            {p.status === 'active' ? (
                              <button
                                type="button"
                                onClick={() => void handleQuickStatusToggle(p, 'suspended')}
                                className="inline-flex items-center gap-1 rounded border border-rose-200 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
                              >
                                <ShieldAlert className="h-3 w-3" /> Suspend
                              </button>
                            ) : p.status === 'suspended' || p.status === 'deactivated' ? (
                              <button
                                type="button"
                                onClick={() => void handleQuickStatusToggle(p, 'active')}
                                className="inline-flex items-center gap-1 rounded border border-emerald-200 px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50"
                              >
                                <ShieldCheck className="h-3 w-3" /> Reactivate
                              </button>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">Read-only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {editingParent
                  ? `Edit Parent: ${editingParent.fullName}`
                  : 'Register Parent / Guardian'}
              </h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveParent} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Sarah Nakato"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-slate-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Telephone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+256 772 000000"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-slate-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Email Address (Optional)
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="parent@example.com"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-slate-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Relationship
                  </label>
                  <select
                    value={relationship}
                    onChange={(e) => setRelationship(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-slate-900 focus:outline-none"
                  >
                    <option value="Mother">Mother</option>
                    <option value="Father">Father</option>
                    <option value="Parent / Guardian">Parent / Guardian</option>
                    <option value="Sponsor / Aunt / Uncle">Sponsor / Aunt / Uncle</option>
                  </select>
                </div>
              </div>

              {editingParent && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Account Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ParentAccountStatus)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-slate-900 focus:outline-none"
                  >
                    <option value="pending_activation">Pending Activation</option>
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                    <option value="deactivated">Deactivated</option>
                  </select>
                </div>
              )}

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700">
                    Link Student(s) ({selectedStudentIds.length} selected) *
                  </label>
                  <input
                    type="text"
                    value={studentPickerSearch}
                    onChange={(e) => setStudentPickerSearch(e.target.value)}
                    placeholder="Filter students…"
                    className="w-44 rounded border border-slate-300 px-2 py-1 text-[11px] focus:outline-none"
                  />
                </div>

                <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
                  {filteredStudentsForPicker.map((s) => {
                    const checked = selectedStudentIds.includes(s.id);
                    const cls = classMap.get(s.classId);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => toggleStudentSelection(s.id)}
                        className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                          checked ? 'bg-slate-900 text-white' : 'hover:bg-slate-50 text-slate-800'
                        }`}
                      >
                        <span>
                          {s.fullName}{' '}
                          <span className={checked ? 'text-slate-300' : 'text-slate-500'}>
                            · {cls?.name || s.classId} · {s.admissionNo}
                          </span>
                        </span>
                        {checked && <Check className="h-3.5 w-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={isPrimary}
                  onChange={(e) => setIsPrimary(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Primary guardian contact for linked student(s)
              </label>

              {editingParent && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={contactConsent}
                      onChange={(e) => setContactConsent(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    SMS / notice contact consent recorded
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={receivesNotices}
                      onChange={(e) => setReceivesNotices(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    Receives school notices
                  </label>
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-school-primary px-4 py-2 text-xs font-semibold text-white hover:bg-school-primary-hover disabled:opacity-50"
                >
                  {submitting
                    ? 'Saving…'
                    : editingParent
                      ? 'Save Changes'
                      : 'Register & Generate Activation Code'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {activeSchoolId && <ParentAccessLogPanel schoolId={activeSchoolId} />}

      {activeSchoolId && (
        <GuardianImportModal
          open={showImport}
          schoolId={activeSchoolId}
          onClose={() => setShowImport(false)}
          onImported={() => void loadParents()}
        />
      )}
    </div>
  );
}
