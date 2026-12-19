import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpenCheck,
  Calendar,
  CheckCircle2,
  Download,
  FileText,
  KeyRound,
  Loader2,
  LogOut,
  QrCode,
  RefreshCw,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import {
  DEFAULT_ALEVEL_GRADING_SCALE,
  DEFAULT_ALEVEL_POLICY,
  DEFAULT_CBC_CONFIG,
  DEFAULT_OLEVEL_GRADING_SCALE,
  DEFAULT_REPORT_CARD_LAYOUT,
} from '../data/sampleData';
import type {
  ClassPerformanceSummary,
  ExamClass,
  ParentPortalBootstrap,
  ParentResolvedReportDetail,
  ReportCardSnapshotPayload,
  SchoolSettings,
} from '../types';
import { parentApi } from '../utils/apiClient';
import { generateQrCodeDataUrl } from '../utils/qrCode';
import { downloadReportCardsPdf } from '../utils/reportPdf';
import { buildSchoolThemeVars } from '../utils/schoolTheme';
import { ParentChildExtrasPanel } from './guardians/ParentChildExtrasPanel';

interface ParentPortalViewProps {
  initialQrRequest?: { type: 'student' | 'report'; token: string } | null;
  onClearInitialQr?: () => void;
  onOpenChangePassword?: () => void;
  onLogout: () => void;
}

function buildPdfArgsFromSnapshot(
  snapshot: ReportCardSnapshotPayload,
  qrDataUrl?: string
): {
  examClass: ExamClass;
  summary: ClassPerformanceSummary;
  settings: SchoolSettings;
  qrDataUrlMap: Record<string, string>;
} {
  const {
    exam,
    classInfo,
    subjects,
    studentResult,
    classSize,
    classMeanPercent,
    gradingScale,
    settingsSnapshot,
  } = snapshot;

  const settings: SchoolSettings = {
    schoolName: settingsSnapshot.schoolName,
    schoolAddress: settingsSnapshot.schoolAddress,
    schoolPhone: settingsSnapshot.schoolPhone,
    schoolEmail: settingsSnapshot.schoolEmail,
    academicYear: exam.academicYear,
    termName: exam.term,
    principalName: settingsSnapshot.principalName,
    dosName: settingsSnapshot.dosName,
    badgeDataUrl: settingsSnapshot.badgeDataUrl ?? undefined,
    uniformPrimaryColor: settingsSnapshot.primaryColor,
    uniformSecondaryColor: settingsSnapshot.secondaryColor,
    cbcConfig: DEFAULT_CBC_CONFIG,
    alevelPolicy: settingsSnapshot.alevelPolicy ?? DEFAULT_ALEVEL_POLICY,
    olevelGradingScale:
      classInfo.level === 'olevel' && gradingScale.length > 0
        ? gradingScale
        : DEFAULT_OLEVEL_GRADING_SCALE,
    alevelGradingScale:
      classInfo.level === 'alevel' && gradingScale.length > 0
        ? gradingScale
        : DEFAULT_ALEVEL_GRADING_SCALE,
    reportLayout: {
      ...DEFAULT_REPORT_CARD_LAYOUT,
      ...(settingsSnapshot.reportLayout ?? {}),
    },
  };

  const examClass: ExamClass = {
    id: `${exam.id}:${classInfo.id}`,
    examId: exam.id,
    classId: classInfo.id,
    className: classInfo.name,
    level: classInfo.level,
    examTitle: `${exam.name} · ${exam.term} ${exam.academicYear}`,
    classTeacher: classInfo.classTeacher || 'Class Teacher',
    examDate: exam.examDate,
    subjects,
    students: [
      {
        id: studentResult.studentId,
        admissionNo: studentResult.admissionNo,
        name: studentResult.name,
        gender: studentResult.gender,
        combinationCode: studentResult.combinationCode,
        combinationName: studentResult.combinationName,
        photoDataUrl: studentResult.photoDataUrl,
        marks: {},
        teacherRemark: studentResult.teacherRemark,
        dosRemark: studentResult.dosRemark,
        headTeacherRemark: studentResult.headTeacherRemark,
      },
    ],
    lastModified: exam.examDate,
  };

  const summary: ClassPerformanceSummary = {
    level: classInfo.level,
    studentResults: Array.from({ length: Math.max(1, classSize) }, () => studentResult),
    subjectSummaries: subjects.map((sub) => {
      const cell = studentResult.subjectResults[sub.id];
      const val = cell?.numericValue ?? cell?.percentage ?? 0;
      return {
        subjectId: sub.id,
        code: sub.code,
        name: sub.name,
        category: sub.category,
        teacher: sub.teacher,
        maxMarks: sub.maxMarks,
        passMark: sub.passMark,
        enteredCount: 1,
        missingCount: 0,
        exemptCount: 0,
        missedCount: 0,
        mean: val,
        meanPercent: classMeanPercent,
        median: val,
        medianPercent: classMeanPercent,
        highest: val,
        highestPercent: classMeanPercent,
        highestStudents: [studentResult.name],
        lowest: val,
        lowestPercent: classMeanPercent,
        lowestStudents: [studentResult.name],
        passCount: cell?.passed ? 1 : 0,
        failCount: cell?.passed === false ? 1 : 0,
        passRate: cell?.passed ? 100 : 0,
        stdDev: 0,
        gradeCounts: {},
      };
    }),
    classMeanPercent,
    classMedianPercent: classMeanPercent,
    passRate: studentResult.status === 'Passed' ? 100 : 0,
    passedCount: studentResult.status === 'Passed' ? 1 : 0,
    needsSupportCount: studentResult.status === 'Needs Support' ? 1 : 0,
    highestStudent: studentResult,
    topSubject: null,
    gradeDistribution: [],
    topPerformers: [studentResult],
    needsSupportStudents: [],
  };

  return {
    examClass,
    summary,
    settings,
    qrDataUrlMap: qrDataUrl ? { [studentResult.studentId]: qrDataUrl } : {},
  };
}

export function ParentPortalView({
  initialQrRequest,
  onClearInitialQr,
  onOpenChangePassword,
  onLogout,
}: ParentPortalViewProps) {
  const [bootstrap, setBootstrap] = useState<ParentPortalBootstrap | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingReport, setLoadingReport] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [activeReport, setActiveReport] = useState<ParentResolvedReportDetail | null>(null);
  const [reportQrImg, setReportQrImg] = useState<string>('');
  const [qrBanner, setQrBanner] = useState<{
    tone: 'ok' | 'warn' | 'err';
    text: string;
    latestVersionId?: string | null;
    studentId?: string;
  } | null>(null);

  const loadReportVersion = useCallback(async (studentId: string, versionId: string) => {
    setLoadingReport(true);
    setError(null);
    try {
      const detail = await parentApi.getReportDetail(studentId, versionId);
      setActiveReport(detail);
      if (detail.version.qrUrl) {
        const img = await generateQrCodeDataUrl(detail.version.qrUrl, '#0f172a');
        setReportQrImg(img);
      } else {
        setReportQrImg('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load published report card.');
    } finally {
      setLoadingReport(false);
    }
  }, []);

  const loadPortal = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const boot = await parentApi.bootstrap();
      setBootstrap(boot);

      if (initialQrRequest?.token) {
        try {
          const resolved = await parentApi.resolveQr(initialQrRequest.type, initialQrRequest.token);
          const resolvedStudentId = resolved.version.studentId;
          setSelectedStudentId(resolvedStudentId);
          setActiveReport(resolved);
          if (resolved.version.qrUrl) {
            const img = await generateQrCodeDataUrl(resolved.version.qrUrl, '#0f172a');
            setReportQrImg(img);
          }

          if (resolved.qrStatus === 'superseded') {
            setQrBanner({
              tone: 'warn',
              text:
                resolved.message ||
                'A newer updated version of this report card has been published by the school.',
              latestVersionId: resolved.latestVersionId,
              studentId: resolvedStudentId,
            });
          } else {
            setQrBanner({
              tone: 'ok',
              text:
                resolved.accessType === 'student_qr'
                  ? `Verified via Student ID QR card. Displaying ${resolved.version.studentName}'s latest published report.`
                  : `Verified Report Card QR (Version v${resolved.version.versionNumber}).`,
            });
          }
          onClearInitialQr?.();
          return;
        } catch (qrErr) {
          setQrBanner({
            tone: 'err',
            text:
              qrErr instanceof Error
                ? qrErr.message
                : 'This QR code is invalid, revoked, or not linked to your parent account.',
          });
          onClearInitialQr?.();
        }
      }

      if (boot.children.length > 0) {
        const firstChild = boot.children[0];
        setSelectedStudentId(firstChild.child.studentId);
        if (firstChild.latestPublishedReport) {
          await loadReportVersion(firstChild.child.studentId, firstChild.latestPublishedReport.id);
        } else {
          setActiveReport(null);
        }
      } else {
        setSelectedStudentId('');
        setActiveReport(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open Parent Portal.');
    } finally {
      setLoading(false);
    }
  }, [initialQrRequest, loadReportVersion, onClearInitialQr]);

  useEffect(() => {
    void loadPortal();
  }, [loadPortal]);

  const activeChildEntry = useMemo(
    () => bootstrap?.children.find((c) => c.child.studentId === selectedStudentId) ?? null,
    [bootstrap, selectedStudentId]
  );

  const handleSelectChild = async (studentId: string) => {
    setSelectedStudentId(studentId);
    setQrBanner(null);
    const entry = bootstrap?.children.find((c) => c.child.studentId === studentId);
    if (entry?.latestPublishedReport) {
      await loadReportVersion(studentId, entry.latestPublishedReport.id);
    } else {
      setActiveReport(null);
    }
  };

  const handleDownloadPdf = async () => {
    if (!activeReport?.snapshot || !activeReport.version) return;
    setDownloadingPdf(true);
    try {
      const qrImg = activeReport.version.qrUrl
        ? await generateQrCodeDataUrl(
            activeReport.version.qrUrl,
            activeReport.snapshot.settingsSnapshot.primaryColor || '#0f172a'
          )
        : reportQrImg;
      const pdfArgs = buildPdfArgsFromSnapshot(activeReport.snapshot, qrImg);
      const stu = activeReport.snapshot.studentResult;
      const cleanName =
        `${stu.admissionNo}_${stu.name}_${activeReport.version.examName}_v${activeReport.version.versionNumber}`
          .replace(/[^a-zA-Z0-9]+/g, '_')
          .replace(/^_|_$/g, '');

      await downloadReportCardsPdf({
        students: [stu],
        examClass: pdfArgs.examClass,
        summary: pdfArgs.summary,
        settings: pdfArgs.settings,
        fileName: `${cleanName}.pdf`,
        qrDataUrlMap: pdfArgs.qrDataUrlMap,
      });

      await parentApi
        .logReportDownload(activeReport.version.studentId, activeReport.version.id)
        .catch(() => undefined);
    } finally {
      setDownloadingPdf(false);
    }
  };

  const themeVars = useMemo(
    () =>
      bootstrap
        ? buildSchoolThemeVars(bootstrap.school.primaryColor, bootstrap.school.secondaryColor)
        : undefined,
    [bootstrap]
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 p-4 text-slate-600">
        <Loader2 className="h-7 w-7 animate-spin text-blue-900" />
        <p className="text-xs font-medium">Loading your secure Parent Portal...</p>
      </div>
    );
  }

  return (
    <div style={themeVars} className="min-h-screen bg-slate-50 text-slate-900 school-themed">
      {/* Mobile-First Sticky Header */}
      <header
        className="sticky top-0 z-30 bg-white border-b-2 border-slate-200 px-3 sm:px-6 py-2.5 flex items-center justify-between gap-2"
        style={{ borderBottomColor: 'var(--school-secondary, #e2e8f0)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {bootstrap?.school.logoUrl ? (
            <div className="h-9 w-9 shrink-0 rounded-md border border-slate-200 bg-white p-0.5 overflow-hidden">
              <img
                src={bootstrap.school.logoUrl}
                alt={`${bootstrap.school.name} crest`}
                className="h-full w-full object-contain"
              />
            </div>
          ) : (
            <div className="h-9 w-9 shrink-0 rounded-md bg-blue-900 text-white flex items-center justify-center">
              <BookOpenCheck className="h-4 w-4" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate leading-tight">
              {bootstrap?.school.name || 'SchuleFlow Parent Portal'}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadPortal()}
            aria-label="Refresh reports"
            className="min-h-[44px] min-w-[44px] sm:min-w-0 sm:px-3 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5 text-xs font-medium"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          {onOpenChangePassword && (
            <button
              type="button"
              onClick={onOpenChangePassword}
              aria-label="Change password"
              className="min-h-[44px] min-w-[44px] sm:min-w-0 sm:px-3 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5 text-xs font-medium"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Password</span>
            </button>
          )}

          <button
            type="button"
            onClick={onLogout}
            aria-label="Sign Out"
            className="min-h-[44px] px-3 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 flex items-center gap-1.5 text-xs font-medium"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {qrBanner && (
          <div
            className={`rounded-lg border p-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
              qrBanner.tone === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : qrBanner.tone === 'warn'
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            <div className="flex items-start gap-2">
              {qrBanner.tone === 'ok' ? (
                <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              )}
              <span>{qrBanner.text}</span>
            </div>

            {qrBanner.latestVersionId && qrBanner.studentId && (
              <button
                type="button"
                onClick={() => {
                  const sid = qrBanner.studentId!;
                  const vid = qrBanner.latestVersionId!;
                  setQrBanner(null);
                  void loadReportVersion(sid, vid);
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-800 shrink-0 min-h-[40px]"
              >
                <span>Open Latest Report</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Linked Children Switcher */}
        {bootstrap && bootstrap.children.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-white p-8 text-center space-y-2">
            <Users className="h-7 w-7 text-slate-400 mx-auto" />
            <h2 className="font-display text-base font-bold text-slate-900">
              No Students Linked Yet
            </h2>
          </div>
        ) : (
          bootstrap && (
            <>
              <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">
                    My Linked Children ({bootstrap.children.length})
                  </span>
                  <span className="text-slate-500 font-mono text-[11px]">
                    {bootstrap.school.academicYear} · {bootstrap.school.termName}
                  </span>
                </div>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {bootstrap.children.map((entry) => {
                    const active = entry.child.studentId === selectedStudentId;
                    return (
                      <button
                        key={entry.child.studentId}
                        type="button"
                        onClick={() => void handleSelectChild(entry.child.studentId)}
                        className={`flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-left transition-colors shrink-0 min-h-[52px] ${
                          active
                            ? 'bg-blue-900 border-blue-900 text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                        }`}
                      >
                        {entry.child.photoDataUrl ? (
                          <img
                            src={entry.child.photoDataUrl}
                            alt=""
                            className="h-8 w-8 rounded object-cover border border-white/30 shrink-0"
                          />
                        ) : (
                          <div
                            className={`h-8 w-8 rounded flex items-center justify-center shrink-0 ${
                              active
                                ? 'bg-white/15 text-white'
                                : 'bg-white text-slate-500 border border-slate-200'
                            }`}
                          >
                            <User className="h-4 w-4" />
                          </div>
                        )}
                        <div>
                          <p className="text-xs font-bold leading-tight">{entry.child.fullName}</p>
                          <p
                            className={`text-[11px] font-mono ${
                              active ? 'text-blue-100' : 'text-slate-500'
                            }`}
                          >
                            {entry.child.className}
                            {entry.child.stream ? ` ${entry.child.stream}` : ''} ·{' '}
                            {entry.child.admissionNo}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {activeChildEntry && (
                <ParentChildExtrasPanel
                  studentId={activeChildEntry.child.studentId}
                  showAttendance={
                    Boolean(bootstrap.enabledModules?.includes('attendance')) &&
                    activeChildEntry.child.canViewAttendance !== false
                  }
                  showFees={
                    Boolean(bootstrap.enabledModules?.includes('fees')) &&
                    activeChildEntry.child.canViewFees !== false
                  }
                />
              )}

              {/* Term / Report History Selector */}
              {activeChildEntry && (
                <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <Calendar className="h-3.5 w-3.5 text-slate-500" />
                      <span>
                        Published Term Reports ({activeChildEntry.publishedReports.length})
                      </span>
                    </span>
                  </div>

                  {activeChildEntry.publishedReports.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">
                      No published report cards available for {activeChildEntry.child.fullName}.
                    </p>
                  ) : (
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {activeChildEntry.publishedReports.map((rep) => {
                        const isCurrent = activeReport?.version.id === rep.id;
                        return (
                          <button
                            key={rep.id}
                            type="button"
                            onClick={() =>
                              void loadReportVersion(activeChildEntry.child.studentId, rep.id)
                            }
                            className={`rounded-md border px-3 py-2 text-left text-xs shrink-0 min-h-[44px] transition-colors ${
                              isCurrent
                                ? 'border-blue-800 bg-blue-50 text-blue-950 font-semibold'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              <FileText className="h-3.5 w-3.5 shrink-0" />
                              <span>{rep.examName}</span>
                              <span className="font-mono text-[10px] opacity-75">
                                v{rep.versionNumber}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 font-normal mt-0.5">
                              {rep.term} · {rep.academicYear}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Active Report Card Display */}
              {loadingReport ? (
                <div className="rounded-lg border border-slate-200 bg-white p-10 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="h-5 w-5 animate-spin text-blue-900" />
                  <span>Loading official report card...</span>
                </div>
              ) : activeReport && activeReport.snapshot ? (
                <article className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  {/* Top Report Card Action Bar */}
                  <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Official Published Report</span>
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono text-[11px] text-slate-600">
                          Version v{activeReport.version.versionNumber}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="text-[11px] text-slate-600">
                          {activeReport.version.status.toUpperCase()}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        {activeReport.snapshot.exam.name} · {activeReport.snapshot.exam.term}{' '}
                        {activeReport.snapshot.exam.academicYear}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={downloadingPdf}
                      onClick={() => void handleDownloadPdf()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-950 disabled:opacity-60 min-h-[44px]"
                    >
                      {downloadingPdf ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Download className="h-4 w-4" />
                      )}
                      <span>{downloadingPdf ? 'Generating PDF...' : 'Download Official PDF'}</span>
                    </button>
                  </div>

                  {/* Summary Metrics */}
                  <div className="p-4 sm:p-6 space-y-5">
                    {(() => {
                      const snap = activeReport.snapshot!;
                      const hasNcdc =
                        snap.classInfo.level === 'alevel' &&
                        (snap.subjects.some(
                          (s) =>
                            snap.studentResult.subjectResults[s.id]?.gradingMode === 'ncdc_2026'
                        ) ||
                          (snap.studentResult.avgSubjectWeight !== null &&
                            snap.studentResult.avgSubjectWeight !== undefined));

                      const constructEntries = snap.subjects.flatMap((sub) => {
                        const cell = snap.studentResult.subjectResults[sub.id];
                        if (!cell?.constructResults?.length) return [];
                        return cell.constructResults.map((c) => ({
                          subjectName: sub.name,
                          subjectGrade: cell.grade,
                          construct: c,
                        }));
                      });

                      return (
                        <>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                              <p className="text-[11px] text-slate-500">Class Standing</p>
                              <p className="font-display text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                                #{snap.studentResult.rank}{' '}
                                <span className="text-xs font-normal text-slate-500">
                                  / {snap.classSize}
                                </span>
                              </p>
                            </div>

                            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                              <p className="text-[11px] text-slate-500">
                                {snap.classInfo.level === 'olevel'
                                  ? 'Overall Mean'
                                  : hasNcdc &&
                                      snap.studentResult.avgSubjectWeight !== null &&
                                      snap.studentResult.avgSubjectWeight !== undefined
                                    ? 'Avg Subject Weight'
                                    : 'UACE Points'}
                              </p>
                              <p className="font-display text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                                {snap.classInfo.level === 'olevel'
                                  ? `${snap.studentResult.percentage.toFixed(1)}%`
                                  : hasNcdc &&
                                      snap.studentResult.avgSubjectWeight !== null &&
                                      snap.studentResult.avgSubjectWeight !== undefined
                                    ? `${snap.studentResult.avgSubjectWeight.toFixed(1)} / 5.0`
                                    : `${snap.studentResult.totalPoints} pts`}
                              </p>
                            </div>

                            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                              <p className="text-[11px] text-slate-500">Grade / Descriptor</p>
                              <p className="font-display text-lg font-bold text-slate-900 mt-0.5">
                                {snap.studentResult.grade}{' '}
                                <span className="text-xs font-normal text-slate-600">
                                  ({snap.studentResult.gradeLabel})
                                </span>
                              </p>
                            </div>

                            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                              <p className="text-[11px] text-slate-500">Academic Standing</p>
                              <p className="font-display text-base font-bold text-emerald-800 mt-0.5 flex items-center gap-1">
                                <Award className="h-4 w-4 shrink-0" />
                                <span>{snap.studentResult.status}</span>
                              </p>
                            </div>
                          </div>

                          {/* Subject Marks Table */}
                          <div className="overflow-x-auto rounded-lg border border-slate-200">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                                  <th className="py-2.5 px-3">Subject</th>
                                  {snap.classInfo.level === 'olevel' ? (
                                    <>
                                      <th className="py-2.5 px-3 text-right">AoI (20%)</th>
                                      <th className="py-2.5 px-3 text-right">EOT (80%)</th>
                                      <th className="py-2.5 px-3 text-right">Total (%)</th>
                                    </>
                                  ) : (
                                    <>
                                      <th className="py-2.5 px-3 text-right">
                                        {hasNcdc ? 'Avg Wt (/5)' : 'Score'}
                                      </th>
                                      <th className="py-2.5 px-3 text-right">Points</th>
                                    </>
                                  )}
                                  <th className="py-2.5 px-3 text-center">Grade</th>
                                  <th className="py-2.5 px-3 text-right">Descriptor</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {snap.subjects.map((sub) => {
                                  const cell = snap.studentResult.subjectResults[sub.id];
                                  const aoiParts = [
                                    cell?.u1 !== null && cell?.u1 !== undefined
                                      ? `U1:${cell.u1}`
                                      : null,
                                    cell?.u2 !== null && cell?.u2 !== undefined
                                      ? `U2:${cell.u2}`
                                      : null,
                                    cell?.u3 !== null && cell?.u3 !== undefined
                                      ? `U3:${cell.u3}`
                                      : null,
                                  ].filter(Boolean);
                                  return (
                                    <tr key={sub.id}>
                                      <td className="py-2.5 px-3 font-medium text-slate-900">
                                        <div>
                                          {sub.name}{' '}
                                          <span className="font-mono text-[11px] text-slate-400">
                                            ({sub.code})
                                          </span>
                                        </div>
                                        {hasNcdc && aoiParts.length > 0 && (
                                          <div className="text-[10.5px] font-normal text-slate-500 mt-0.5">
                                            AOI (Report only · not in final grade):{' '}
                                            {aoiParts.join(', ')}
                                          </div>
                                        )}
                                      </td>
                                      {snap.classInfo.level === 'olevel' ? (
                                        <>
                                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                                            {cell?.aoiScore20 !== null &&
                                            cell?.aoiScore20 !== undefined
                                              ? cell.aoiScore20.toFixed(1)
                                              : '—'}
                                          </td>
                                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                                            {cell?.eotScore80 !== null &&
                                            cell?.eotScore80 !== undefined
                                              ? cell.eotScore80.toFixed(1)
                                              : '—'}
                                          </td>
                                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                                            {cell?.exempted
                                              ? 'EX'
                                              : cell?.missed
                                                ? 'ABS'
                                                : cell?.percentage !== null &&
                                                    cell?.percentage !== undefined
                                                  ? `${cell.percentage.toFixed(1)}%`
                                                  : '—'}
                                          </td>
                                        </>
                                      ) : (
                                        <>
                                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                                            {cell?.exempted
                                              ? 'EX'
                                              : cell?.missed
                                                ? 'ABS'
                                                : cell?.gradingMode === 'ncdc_2026' &&
                                                    cell?.avgConstructWeight !== null &&
                                                    cell?.avgConstructWeight !== undefined
                                                  ? cell.avgConstructWeight.toFixed(1)
                                                  : cell?.numericValue !== null &&
                                                      cell?.numericValue !== undefined
                                                    ? cell.numericValue
                                                    : '—'}
                                          </td>
                                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                                            {cell?.numericValue !== null &&
                                            cell?.numericValue !== undefined
                                              ? cell.points
                                              : '—'}
                                          </td>
                                        </>
                                      )}
                                      <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-900">
                                        {cell?.grade ?? '—'}
                                      </td>
                                      <td className="py-2.5 px-3 text-right text-slate-600">
                                        {cell?.gradeLabel ?? '—'}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>

                          {constructEntries.length > 0 && (
                            <div className="space-y-2">
                              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                Construct Attainment &amp; Subject Guideline Descriptors
                              </p>
                              <div className="overflow-x-auto rounded-lg border border-slate-200">
                                <table className="w-full text-left border-collapse text-[11px]">
                                  <thead>
                                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                                      <th className="py-2 px-3">Subject</th>
                                      <th className="py-2 px-3">Construct</th>
                                      <th className="py-2 px-3 text-right">Score (N)</th>
                                      <th className="py-2 px-3">Level (Wt)</th>
                                      <th className="py-2 px-3">Guideline Descriptor</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-200">
                                    {constructEntries.map((item) => (
                                      <tr key={`${item.subjectName}-${item.construct.constructId}`}>
                                        <td className="py-2 px-3 font-medium text-slate-900 whitespace-nowrap">
                                          {item.subjectName} ({item.subjectGrade})
                                        </td>
                                        <td className="py-2 px-3 text-slate-800">
                                          <span className="font-mono font-semibold">
                                            {item.construct.code}:
                                          </span>{' '}
                                          {item.construct.title}
                                        </td>
                                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                          {item.construct.totalScore}/{item.construct.maxScore} (N=
                                          {item.construct.totalBases})
                                        </td>
                                        <td className="py-2 px-3 font-medium text-slate-900 whitespace-nowrap">
                                          {item.construct.levelName} (Wt {item.construct.weight})
                                        </td>
                                        <td className="py-2 px-3 text-slate-600">
                                          {item.construct.descriptor}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}
                        </>
                      );
                    })()}

                    {/* Remarks + Authenticity QR */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                      <div className="md:col-span-9 space-y-2.5">
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                          <p className="text-[11px] font-semibold text-slate-600">
                            Class Teacher&apos;s Remark
                          </p>
                          <p className="text-xs text-slate-800 mt-1">
                            {activeReport.snapshot.studentResult.teacherRemark || '—'}
                          </p>
                        </div>

                        {activeReport.snapshot.studentResult.dosRemark && (
                          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                            <p className="text-[11px] font-semibold text-slate-600">
                              Director of Studies Comment
                            </p>
                            <p className="text-xs text-slate-800 mt-1">
                              {activeReport.snapshot.studentResult.dosRemark}
                            </p>
                          </div>
                        )}

                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                          <p className="text-[11px] font-semibold text-slate-600">
                            Headteacher&apos;s Remark
                          </p>
                          <p className="text-xs text-slate-800 mt-1">
                            {activeReport.snapshot.studentResult.headTeacherRemark || '—'}
                          </p>
                        </div>
                      </div>

                      <div className="md:col-span-3 rounded-lg border border-slate-200 bg-white p-3 flex flex-col items-center text-center">
                        {reportQrImg ? (
                          <img
                            src={reportQrImg}
                            alt="Official report QR"
                            className="h-28 w-28 object-contain"
                          />
                        ) : (
                          <QrCode className="h-16 w-16 text-slate-300 my-4" />
                        )}
                        <p className="text-[11px] font-semibold text-slate-800 mt-1">
                          Report QR Verification
                        </p>
                        <p className="font-mono text-[10px] text-slate-500 mt-0.5">
                          {activeReport.version.tokenHint} · v{activeReport.version.versionNumber}
                        </p>
                      </div>
                    </div>
                  </div>
                </article>
              ) : null}
            </>
          )
        )}
      </main>
    </div>
  );
}
