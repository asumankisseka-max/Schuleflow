import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSchoolContext } from '../context/SchoolContext';
import { DEFAULT_REPORT_CARD_LAYOUT } from '../data/sampleData';
import type {
  ExaminationPeriod,
  ReportCardLayoutConfig,
  SchoolDatabase,
  SchoolSettings,
  UserRole,
} from '../types';
import { buildExamClassView, calculateClassPerformance } from '../utils/calculations';
import { generateQrCodeDataUrl } from '../utils/qrCode';
import { downloadReportCardsPdf } from '../utils/reportPdf';
import { generateReportQrDataUrl } from '../utils/reportQr';
import { AlertTriangle } from 'lucide-react';
import { apiFetch } from '../utils/apiClient';
import { resolveReportPalette } from './reportCards/reportCardPalette';
import { ReportCardSheet } from './reportCards/ReportCardSheet';
import { ReportCardSidebarPanel, ReportCardToolbar } from './reportCards/ReportCardToolbar';

interface ReportCardsViewProps {
  db: SchoolDatabase;
  activeExam: ExaminationPeriod;
  activeClassId: string;
  userRole: UserRole;
  selectedStudentId: string | null;
  onSelectClass: (classId: string) => void;
  onSelectStudent: (studentId: string) => void;
  onUpdateSettings: (updated: SchoolSettings) => void;
  onUpdateStudentRemark: (
    examId: string,
    studentId: string,
    field: 'classTeacherRemark' | 'dosRemark' | 'headTeacherRemark',
    value: string
  ) => void;
  onUpdateStudentPhoto: (studentId: string, photoDataUrl: string | undefined) => void;
  onUploadStudentPhoto?: (studentId: string, dataUrl: string) => Promise<string>;
  onUploadSchoolLogo?: (dataUrl: string) => Promise<string>;
  onIncrementReportsPrinted: (count: number) => void;
}

export function ReportCardsView({
  db,
  activeExam,
  activeClassId,
  userRole: _userRole,
  selectedStudentId,
  onSelectClass,
  onSelectStudent,
  onUpdateSettings,
  onUpdateStudentRemark,
  onUpdateStudentPhoto,
  onUploadStudentPhoto,
  onUploadSchoolLogo,
  onIncrementReportsPrinted,
}: ReportCardsViewProps) {
  const { tenantApi, activeSchoolId, enabledModules } = useSchoolContext();
  const [search, setSearch] = useState('');
  const [printMode, setPrintMode] = useState<'single' | 'all'>('single');
  const [leftPanelTab, setLeftPanelTab] = useState<'students' | 'customize'>('students');
  const [downloadingPdf, setDownloadingPdf] = useState<'single' | 'all' | null>(null);
  const [qrDataUrlMap, setQrDataUrlMap] = useState<Record<string, string>>({});
  const [heldBalanceMap, setHeldBalanceMap] = useState<{
    threshold: number | null;
    held: Record<string, number>;
  }>({ threshold: null, held: {} });

  useEffect(() => {
    if (!activeSchoolId || !enabledModules.includes('fees')) {
      setHeldBalanceMap({ threshold: null, held: {} });
      return;
    }
    let active = true;
    apiFetch<{
      holdReportsAboveUgx: number | null;
      studentsInArrears: Array<{ studentId: string; balanceUgx: number; reportHeld: boolean }>;
    }>(`/api/v1/schools/${encodeURIComponent(activeSchoolId)}/fees/arrears`)
      .then((res) => {
        if (!active) return;
        const held: Record<string, number> = {};
        for (const r of res.studentsInArrears ?? []) {
          if (r.reportHeld) held[r.studentId] = r.balanceUgx;
        }
        setHeldBalanceMap({ threshold: res.holdReportsAboveUgx ?? null, held });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [activeSchoolId, enabledModules]);

  const scope = db.settings.curriculumScope ?? 'olevel_alevel';
  const scopedClasses = useMemo(() => {
    const filtered = db.classes.filter((c) =>
      scope === 'olevel_only'
        ? c.level === 'olevel'
        : scope === 'alevel_only'
          ? c.level === 'alevel'
          : true
    );
    return filtered.length > 0 ? filtered : db.classes;
  }, [db.classes, scope]);

  const activeStreamClass = scopedClasses.find((c) => c.id === activeClassId) ?? scopedClasses[0];
  const { examClass, summary } = useMemo(() => {
    const view = buildExamClassView(activeExam, activeStreamClass, db);
    const perf = calculateClassPerformance(view.examClass, db.settings, view.entryMap);
    return { examClass: view.examClass, summary: perf };
  }, [activeExam, activeStreamClass, db]);

  const orderedResults = useMemo(
    () => [...summary.studentResults].sort((a, b) => a.rank - b.rank),
    [summary.studentResults]
  );

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return orderedResults;
    return orderedResults.filter(
      (s) => s.name.toLowerCase().includes(q) || s.admissionNo.toLowerCase().includes(q)
    );
  }, [orderedResults, search]);

  const activeResult =
    orderedResults.find((s) => s.studentId === selectedStudentId) ?? orderedResults[0] ?? null;

  const activeIndex = activeResult
    ? orderedResults.findIndex((s) => s.studentId === activeResult.studentId)
    : -1;

  const layoutConfig: ReportCardLayoutConfig = useMemo(
    () => ({
      ...DEFAULT_REPORT_CARD_LAYOUT,
      ...(db.settings.reportLayout ?? {}),
    }),
    [db.settings.reportLayout]
  );
  const palette = useMemo(
    () => resolveReportPalette(layoutConfig, db.settings),
    [layoutConfig, db.settings]
  );

  const ensureQrDataUrls = useCallback(
    async (studentIds: string[]): Promise<Record<string, string>> => {
      if (layoutConfig.showQrCode === false || studentIds.length === 0 || !tenantApi) {
        return qrDataUrlMap;
      }
      const cachePrefix = `${activeExam.id}:${activeStreamClass.id}:${palette.hex}:`;
      const missingIds = studentIds.filter((id) => !qrDataUrlMap[`${cachePrefix}${id}`]);
      if (missingIds.length === 0) {
        const subset: Record<string, string> = {};
        for (const id of studentIds) {
          subset[id] = qrDataUrlMap[`${cachePrefix}${id}`];
        }
        return subset;
      }

      try {
        const [publishedRes, signedRes] = await Promise.all([
          tenantApi
            .getPublishedReportTokens(activeExam.id, activeStreamClass.id, missingIds)
            .catch(() => ({
              tokens: {} as Record<
                string,
                { versionId: string; versionNumber: number; qrUrl: string }
              >,
            })),
          tenantApi.signReportTokens(activeExam.id, activeStreamClass.id, missingIds),
        ]);

        const generatedEntries = await Promise.all(
          missingIds.map(async (sid) => {
            const publishedEntry = publishedRes.tokens[sid];
            if (publishedEntry?.qrUrl) {
              const url = await generateQrCodeDataUrl(publishedEntry.qrUrl, palette.hex);
              return [sid, url] as const;
            }
            const signedToken = signedRes.tokens[sid];
            if (signedToken) {
              const url = await generateReportQrDataUrl(signedToken, palette.hex);
              return [sid, url] as const;
            }
            return [sid, ''] as const;
          })
        );
        const nextMap = { ...qrDataUrlMap };
        for (const [sid, dataUrl] of generatedEntries) {
          if (dataUrl) {
            nextMap[`${cachePrefix}${sid}`] = dataUrl;
          }
        }
        setQrDataUrlMap(nextMap);
        const subset: Record<string, string> = {};
        for (const id of studentIds) {
          if (nextMap[`${cachePrefix}${id}`]) {
            subset[id] = nextMap[`${cachePrefix}${id}`];
          }
        }
        return subset;
      } catch {
        return {};
      }
    },
    [
      activeExam.id,
      activeStreamClass.id,
      layoutConfig.showQrCode,
      palette.hex,
      qrDataUrlMap,
      tenantApi,
    ]
  );

  useEffect(() => {
    if (activeResult && layoutConfig.showQrCode !== false) {
      void ensureQrDataUrls([activeResult.studentId]);
    }
  }, [activeResult, layoutConfig.showQrCode, ensureQrDataUrls]);

  useEffect(() => {
    const handleAfterPrint = () => setPrintMode('single');
    window.addEventListener('afterprint', handleAfterPrint);
    return () => window.removeEventListener('afterprint', handleAfterPrint);
  }, []);

  const canEditRemarks = true;
  const cachePrefix = `${activeExam.id}:${activeStreamClass.id}:${palette.hex}:`;

  const triggerPrintSingle = async () => {
    if (activeResult && layoutConfig.showQrCode !== false) {
      await ensureQrDataUrls([activeResult.studentId]);
    }
    setPrintMode('single');
    onIncrementReportsPrinted(1);
    setTimeout(() => window.print(), 60);
  };

  const triggerPrintAll = async () => {
    if (layoutConfig.showQrCode !== false) {
      await ensureQrDataUrls(orderedResults.map((s) => s.studentId));
    }
    setPrintMode('all');
    onIncrementReportsPrinted(orderedResults.length);
    setTimeout(() => window.print(), 80);
  };

  const handleDownloadPdf = async (mode: 'single' | 'all') => {
    if (!activeResult) return;
    const targets = mode === 'single' ? [activeResult] : orderedResults;
    if (targets.length === 0) return;

    setDownloadingPdf(mode);
    try {
      const qrMapForPdf =
        layoutConfig.showQrCode !== false
          ? await ensureQrDataUrls(targets.map((s) => s.studentId))
          : {};
      const safeBase =
        mode === 'single'
          ? `${activeResult.admissionNo}_${activeResult.name}_${activeExam.name}`
          : `${activeStreamClass.name}_${activeExam.name}_Batch_Reports`;
      const cleanName = safeBase.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
      await downloadReportCardsPdf({
        students: targets,
        examClass,
        summary,
        settings: db.settings,
        fileName: `${cleanName}.pdf`,
        qrDataUrlMap: qrMapForPdf,
      });
      onIncrementReportsPrinted(targets.length);
    } finally {
      setDownloadingPdf(null);
    }
  };

  if (!activeResult) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        No active students in {activeStreamClass.name}.
      </div>
    );
  }

  return (
    <div>
      {heldBalanceMap.threshold !== null &&
        heldBalanceMap.held[activeResult.studentId] !== undefined && (
          <div className="mb-3 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 no-print">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-800" />
            <span>
              Fee hold notice: <strong>{activeResult.name}</strong> has an outstanding balance of{' '}
              <span className="font-mono font-semibold tabular-nums">
                UGX {heldBalanceMap.held[activeResult.studentId].toLocaleString('en-UG')}
              </span>{' '}
              (above school threshold of UGX {heldBalanceMap.threshold.toLocaleString('en-UG')}).
            </span>
          </div>
        )}
      <div className={printMode === 'all' ? 'print:hidden' : ''}>
        <ReportCardToolbar
          activeClassId={activeStreamClass.id}
          scopedClasses={scopedClasses}
          activeIndex={activeIndex}
          totalCount={orderedResults.length}
          orderedResults={orderedResults}
          leftPanelTab={leftPanelTab}
          downloadingPdf={downloadingPdf}
          onSelectClass={onSelectClass}
          onSelectStudent={onSelectStudent}
          onToggleCustomize={() =>
            setLeftPanelTab((prev) => (prev === 'customize' ? 'students' : 'customize'))
          }
          onDownloadPdf={(mode) => void handleDownloadPdf(mode)}
          onPrintAll={() => void triggerPrintAll()}
          onPrintSingle={() => void triggerPrintSingle()}
        />

        <div className="grid grid-cols-1 xl:grid-cols-12 print:block gap-4 sm:gap-6 print:gap-0 items-start">
          <ReportCardSidebarPanel
            leftPanelTab={leftPanelTab}
            search={search}
            orderedResults={orderedResults}
            filteredList={filteredList}
            selectedStudentId={activeResult.studentId}
            examClass={examClass}
            layoutConfig={layoutConfig}
            settings={db.settings}
            onChangeTab={setLeftPanelTab}
            onSearchChange={setSearch}
            onSelectStudent={onSelectStudent}
            onUploadSchoolLogo={onUploadSchoolLogo}
            onUpdateLayout={(updatedLayout) =>
              onUpdateSettings({ ...db.settings, reportLayout: updatedLayout })
            }
          />

          <div className="xl:col-span-8 min-w-0">
            <ReportCardSheet
              studentResult={activeResult}
              examClass={examClass}
              summary={summary}
              settings={db.settings}
              qrDataUrl={qrDataUrlMap[`${cachePrefix}${activeResult.studentId}`]}
              editable={canEditRemarks}
              onUpdateRemark={(field, val) =>
                onUpdateStudentRemark(activeExam.id, activeResult.studentId, field, val)
              }
              onUpdatePhoto={async (photo) => {
                if (!photo) {
                  onUpdateStudentPhoto(activeResult.studentId, undefined);
                  return;
                }
                const storedUrl = onUploadStudentPhoto
                  ? await onUploadStudentPhoto(activeResult.studentId, photo)
                  : photo;
                onUpdateStudentPhoto(activeResult.studentId, storedUrl);
              }}
            />
          </div>
        </div>
      </div>

      {/* Batch Print Stack */}
      {printMode === 'all' && (
        <div className="hidden print:block">
          {orderedResults.map((stu, idx) => (
            <div
              key={stu.studentId}
              className={idx < orderedResults.length - 1 ? 'report-page-break' : ''}
            >
              <ReportCardSheet
                studentResult={stu}
                examClass={examClass}
                summary={summary}
                settings={db.settings}
                qrDataUrl={qrDataUrlMap[`${cachePrefix}${stu.studentId}`]}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
