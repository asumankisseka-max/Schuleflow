import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  FileCheck2,
  History,
  Loader2,
  QrCode,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { useSchoolContext } from '../context/SchoolContext';
import type { ReportCardVersionSummary, StudentQrTokenRecord } from '../types';

export type ReportAndQrSection = 'reports' | 'student-qr' | 'audit';

interface Props {
  initialSection?: ReportAndQrSection;
}

function formatTimestamp(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-UG', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-UG', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function ParentReportAccessView({ initialSection = 'reports' }: Props) {
  const { db, tenantApi } = useSchoolContext();
  const [section, setSection] = useState<ReportAndQrSection>(initialSection);
  const [loading, setLoading] = useState(true);
  const [versions, setVersions] = useState<ReportCardVersionSummary[]>([]);
  const [studentTokens, setStudentTokens] = useState<StudentQrTokenRecord[]>([]);
  const [recentAccessLogs, setRecentAccessLogs] = useState<
    Array<{
      id: string;
      userId: string;
      userEmail: string;
      userRole: string;
      action: string;
      details: string;
      timestamp: string;
    }>
  >([]);
  const [counts, setCounts] = useState({
    parentCount: 0,
    activeParentCount: 0,
    activeStudentQrCount: 0,
  });

  const [selectedExamId, setSelectedExamId] = useState<string>('');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [issuing, setIssuing] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [revokeTarget, setRevokeTarget] = useState<
    | { kind: 'student'; item: StudentQrTokenRecord }
    | { kind: 'report'; item: ReportCardVersionSummary }
    | null
  >(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [revoking, setRevoking] = useState(false);

  useEffect(() => {
    setSection(initialSection);
    setStatusFilter('all');
  }, [initialSection]);

  const exams = useMemo(() => (db?.exams ?? []).filter((e) => !e.archived), [db?.exams]);
  const classes = useMemo(() => (db?.classes ?? []).filter((c) => !c.archived), [db?.classes]);

  useEffect(() => {
    if (!selectedExamId && exams.length > 0) {
      const publishedFirst = exams.find((e) => e.published) ?? exams[exams.length - 1];
      setSelectedExamId(publishedFirst.id);
    }
  }, [exams, selectedExamId]);

  const loadAll = useCallback(async () => {
    if (!tenantApi) return;
    setLoading(true);
    try {
      const [overviewRes, qrRes] = await Promise.all([
        tenantApi.getParentAccessOverview(),
        tenantApi.getQrCodes(),
      ]);
      setVersions(
        qrRes.reportVersions.length >= overviewRes.versions.length
          ? qrRes.reportVersions
          : overviewRes.versions
      );
      setStudentTokens(qrRes.studentTokens);
      setRecentAccessLogs(overviewRes.recentAccessLogs);
      setCounts({
        parentCount: overviewRes.parentCount,
        activeParentCount: overviewRes.activeParentCount,
        activeStudentQrCount: overviewRes.activeStudentQrCount,
      });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to load reports and QR access data.',
      });
    } finally {
      setLoading(false);
    }
  }, [tenantApi]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleIssueVersions = async () => {
    if (!tenantApi || !selectedExamId) return;
    setIssuing(true);
    setBanner(null);
    try {
      const res = await tenantApi.issueReportVersions({
        examId: selectedExamId,
        ...(selectedClassId ? { classId: selectedClassId } : {}),
      });
      setBanner({
        type: 'ok',
        text: `Issued ${res.issuedCount} report card version(s) with unique QR tokens${
          res.supersededCount > 0 ? ` (${res.supersededCount} previous version(s) superseded)` : ''
        }.`,
      });
      await loadAll();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to publish report versions.',
      });
    } finally {
      setIssuing(false);
    }
  };

  const handleConfirmRevoke = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantApi || !revokeTarget || !revokeReason.trim()) return;
    setRevoking(true);
    setBanner(null);
    try {
      if (revokeTarget.kind === 'student') {
        const res = await tenantApi.revokeAndReplaceStudentQr(
          revokeTarget.item.studentId,
          revokeReason.trim()
        );
        setBanner({
          type: 'ok',
          text: `Revoked ${revokeTarget.item.studentName}'s previous ID QR and issued replacement ${res.newToken.tokenHint}.`,
        });
      } else {
        const res = await tenantApi.revokeReportVersion(revokeTarget.item.id, revokeReason.trim());
        setBanner({
          type: 'ok',
          text: `Revoked report v${res.version.versionNumber} for ${revokeTarget.item.studentName}.`,
        });
      }
      setRevokeTarget(null);
      setRevokeReason('');
      await loadAll();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update QR status.',
      });
    } finally {
      setRevoking(false);
    }
  };

  const studentCounts = useMemo(() => {
    const active = studentTokens.filter((t) => t.status === 'active').length;
    const revoked = studentTokens.filter((t) => t.status === 'revoked').length;
    return { active, revoked, total: studentTokens.length };
  }, [studentTokens]);

  const reportCounts = useMemo(() => {
    const published = versions.filter((v) => v.status === 'published').length;
    const superseded = versions.filter((v) => v.status === 'superseded').length;
    const revoked = versions.filter((v) => v.status === 'revoked').length;
    return { published, superseded, revoked, total: versions.length };
  }, [versions]);

  const filteredReportVersions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return versions.filter((v) => {
      if (statusFilter !== 'all' && v.status !== statusFilter) return false;
      if (!q) return true;
      return (
        v.studentName.toLowerCase().includes(q) ||
        v.admissionNo.toLowerCase().includes(q) ||
        v.examName.toLowerCase().includes(q) ||
        v.className.toLowerCase().includes(q) ||
        v.tokenHint.toLowerCase().includes(q)
      );
    });
  }, [versions, search, statusFilter]);

  const filteredStudentTokens = useMemo(() => {
    const q = search.trim().toLowerCase();
    return studentTokens.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.studentName.toLowerCase().includes(q) ||
        t.admissionNo.toLowerCase().includes(q) ||
        t.className.toLowerCase().includes(q) ||
        t.tokenHint.toLowerCase().includes(q)
      );
    });
  }, [studentTokens, search, statusFilter]);

  return (
    <div className="space-y-4">
      {/* Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Active Parents</span>
            <Users className="h-4 w-4 text-blue-900" />
          </div>
          <p className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {counts.activeParentCount}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Registered Parents</span>
            <Users className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {counts.parentCount}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Active Student ID QRs</span>
            <QrCode className="h-4 w-4 text-emerald-700" />
          </div>
          <p className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {studentCounts.active || counts.activeStudentQrCount}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Published Report QRs</span>
            <FileCheck2 className="h-4 w-4 text-blue-900" />
          </div>
          <p className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {reportCounts.published}
          </p>
        </div>
      </div>

      {/* Section Switcher + Refresh */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="inline-flex w-full sm:w-auto flex-wrap rounded-lg border border-slate-200 bg-white p-1 gap-1">
          <button
            type="button"
            onClick={() => {
              setSection('reports');
              setStatusFilter('all');
            }}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors min-h-[38px] ${
              section === 'reports'
                ? 'bg-blue-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>Report Versions &amp; QRs ({reportCounts.published})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSection('student-qr');
              setStatusFilter('all');
            }}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors min-h-[38px] ${
              section === 'student-qr'
                ? 'bg-blue-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <QrCode className="h-3.5 w-3.5" />
            <span>Student ID QRs ({studentCounts.active})</span>
          </button>

          <button
            type="button"
            onClick={() => setSection('audit')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors min-h-[38px] ${
              section === 'audit'
                ? 'bg-blue-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span>Access Audit Log ({recentAccessLogs.length})</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 min-h-[38px] self-start sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {banner && (
        <div
          className={`rounded-md border px-4 py-2.5 text-xs flex items-center gap-2 ${
            banner.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {banner.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {section === 'reports' && (
        <div className="space-y-4">
          {/* Publish / Issue Report QRs */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Publish &amp; Version Parent Report Access
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Examination Period
                </label>
                <select
                  value={selectedExamId}
                  onChange={(e) => setSelectedExamId(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-blue-800 focus:outline-none min-h-[40px]"
                >
                  {exams.length === 0 && <option value="">No examination periods</option>}
                  {exams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name} · {ex.term} ({ex.academicYear})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Class Scope
                </label>
                <select
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-blue-800 focus:outline-none min-h-[40px]"
                >
                  <option value="">All Classes with Approved Marks</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => void handleIssueVersions()}
                  disabled={issuing || !selectedExamId}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950 disabled:opacity-50 min-h-[40px]"
                >
                  {issuing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {issuing ? 'Issuing Report Versions...' : 'Issue / Refresh Report QRs'}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Search + Status Filter */}
          <div className="flex flex-col sm:flex-row gap-2 justify-between">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student, exam, token..."
                className="w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 py-2 text-xs text-slate-900 focus:border-blue-800 focus:outline-none min-h-[40px]"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-blue-800 focus:outline-none min-h-[40px]"
            >
              <option value="all">All Statuses ({reportCounts.total})</option>
              <option value="published">Published ({reportCounts.published})</option>
              <option value="superseded">Superseded ({reportCounts.superseded})</option>
              <option value="revoked">Revoked ({reportCounts.revoked})</option>
              <option value="draft">Draft</option>
              <option value="pending_approval">Pending Approval</option>
            </select>
          </div>

          {/* Report Versions & QRs Table */}
          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            {loading ? (
              <div className="p-10 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-blue-900" />
                <span>Loading report card QR versions...</span>
              </div>
            ) : filteredReportVersions.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                No report card QR versions match this filter.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600 sticky top-0">
                      <th className="py-2.5 px-3.5">Student</th>
                      <th className="py-2.5 px-3.5">Exam &amp; Term</th>
                      <th className="py-2.5 px-3.5">Ver.</th>
                      <th className="py-2.5 px-3.5">Token Hint</th>
                      <th className="py-2.5 px-3.5">Status</th>
                      <th className="py-2.5 px-3.5">Issued</th>
                      <th className="py-2.5 px-3.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredReportVersions.map((ver) => (
                      <tr key={ver.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3.5">
                          <p className="font-semibold text-slate-900">{ver.studentName}</p>
                          <p className="font-mono text-[11px] text-slate-500">
                            {ver.admissionNo} · {ver.className}
                          </p>
                        </td>
                        <td className="py-2.5 px-3.5 text-slate-700">
                          <p className="font-medium text-slate-900">{ver.examName}</p>
                          <p className="text-[11px] text-slate-500">
                            {ver.term} · {ver.academicYear}
                          </p>
                        </td>
                        <td className="py-2.5 px-3.5 font-mono font-semibold text-slate-900">
                          v{ver.versionNumber}
                        </td>
                        <td className="py-2.5 px-3.5 font-mono text-slate-800">{ver.tokenHint}</td>
                        <td className="py-2.5 px-3.5">
                          <span
                            className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${
                              ver.status === 'published'
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : ver.status === 'superseded'
                                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                  : ver.status === 'revoked'
                                    ? 'bg-red-50 text-red-800 border border-red-200'
                                    : 'bg-slate-100 text-slate-700 border border-slate-200'
                            }`}
                          >
                            {ver.status.replace('_', ' ')}
                          </span>
                          {ver.revokedReason && (
                            <p className="text-[11px] text-slate-500 mt-0.5 max-w-[180px] truncate">
                              {ver.revokedReason}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-3.5 font-mono text-[11px] text-slate-600 tabular-nums">
                          {formatShortDate(ver.issuedAt)}
                        </td>
                        <td className="py-2.5 px-3.5 text-right">
                          {ver.status !== 'revoked' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setRevokeTarget({ kind: 'report', item: ver });
                                setRevokeReason('');
                              }}
                              className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                            >
                              <Ban className="h-3 w-3" />
                              <span>Revoke</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">Revoked</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'student-qr' && (
        <div className="space-y-4">
          {/* Search + Status Filter */}
          <div className="flex flex-col sm:flex-row gap-2 justify-between">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student, ID, token..."
                className="w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 py-2 text-xs text-slate-900 focus:border-blue-800 focus:outline-none min-h-[40px]"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-blue-800 focus:outline-none min-h-[40px]"
            >
              <option value="all">All Statuses ({studentCounts.total})</option>
              <option value="active">Active ({studentCounts.active})</option>
              <option value="revoked">Revoked ({studentCounts.revoked})</option>
            </select>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            {loading ? (
              <div className="p-10 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-blue-900" />
                <span>Loading student ID QR ledger...</span>
              </div>
            ) : filteredStudentTokens.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                No Student ID QR tokens match this filter.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600 sticky top-0">
                      <th className="py-2.5 px-3.5">Student</th>
                      <th className="py-2.5 px-3.5">Class</th>
                      <th className="py-2.5 px-3.5">Opaque Token Hint</th>
                      <th className="py-2.5 px-3.5">Status</th>
                      <th className="py-2.5 px-3.5">Issued</th>
                      <th className="py-2.5 px-3.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredStudentTokens.map((tok) => (
                      <tr key={tok.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3.5">
                          <p className="font-semibold text-slate-900">{tok.studentName}</p>
                          <p className="font-mono text-[11px] text-slate-500">{tok.admissionNo}</p>
                        </td>
                        <td className="py-2.5 px-3.5 text-slate-700">
                          {tok.className}
                          {tok.stream ? ` · ${tok.stream}` : ''}
                        </td>
                        <td className="py-2.5 px-3.5 font-mono text-slate-800">{tok.tokenHint}</td>
                        <td className="py-2.5 px-3.5">
                          <span
                            className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${
                              tok.status === 'active'
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-red-50 text-red-800 border border-red-200'
                            }`}
                          >
                            {tok.status === 'active' ? 'Active' : 'Revoked'}
                          </span>
                          {tok.revokedReason && (
                            <p className="text-[11px] text-slate-500 mt-0.5 max-w-[200px] truncate">
                              {tok.revokedReason}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-3.5 font-mono text-[11px] text-slate-600 tabular-nums">
                          {formatShortDate(tok.createdAt)}
                          {tok.revokedAt ? ` (Revoked ${formatShortDate(tok.revokedAt)})` : ''}
                        </td>
                        <td className="py-2.5 px-3.5 text-right">
                          {tok.status === 'active' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setRevokeTarget({ kind: 'student', item: tok });
                                setRevokeReason('');
                              }}
                              className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                            >
                              <Ban className="h-3 w-3" />
                              <span>Revoke &amp; Replace</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">Replaced</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'audit' && (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <History className="h-3.5 w-3.5 text-slate-500" />
              <span>Parent &amp; QR Security Audit Log</span>
            </span>
          </div>

          {recentAccessLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No parent access or QR audit activity recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[540px] overflow-y-auto">
              {recentAccessLogs.map((log) => (
                <div key={log.id} className="p-3.5 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-blue-900">
                      {log.action}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {formatTimestamp(log.timestamp)}
                    </span>
                  </div>
                  <p className="text-slate-700">{log.details}</p>
                  <p className="text-[11px] text-slate-500">
                    Actor: <span className="font-mono">{log.userEmail}</span> ({log.userRole})
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Unified Revoke Modal */}
      {revokeTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                {revokeTarget.kind === 'student'
                  ? 'Revoke & Replace Student ID QR'
                  : 'Revoke Report Card QR Version'}
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                {revokeTarget.kind === 'student'
                  ? `Invalidates ${revokeTarget.item.studentName}'s current ID card QR and issues a new cryptographic token immediately.`
                  : `Blocks report card v${revokeTarget.item.versionNumber} for ${revokeTarget.item.studentName}. Scanning this QR will return a revocation notice.`}
              </p>
            </div>
            <form onSubmit={handleConfirmRevoke} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Audit Reason *
                </label>
                <input
                  type="text"
                  required
                  value={revokeReason}
                  onChange={(e) => setRevokeReason(e.target.value)}
                  placeholder="e.g. Lost physical ID card, or marks revision needed"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-800 focus:outline-none min-h-[40px]"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRevokeTarget(null)}
                  disabled={revoking}
                  className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={revoking || revokeReason.trim().length < 3}
                  className="inline-flex items-center gap-1.5 rounded-md bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                >
                  {revoking && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>
                    {revokeTarget.kind === 'student' ? 'Revoke & Replace' : 'Revoke Version'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
