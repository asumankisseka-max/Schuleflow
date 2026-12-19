import {
  ChevronLeft,
  ChevronRight,
  Download,
  LayoutTemplate,
  Loader2,
  Printer,
  Search,
  User,
  Users,
} from 'lucide-react';
import type {
  ExamClass,
  ReportCardLayoutConfig,
  SchoolSettings,
  StreamClass,
  StudentCalculatedResult,
} from '../../types';
import { ReportCardCustomizer } from '../ReportCardCustomizer';

interface ReportCardToolbarProps {
  activeClassId: string;
  scopedClasses: StreamClass[];
  activeIndex: number;
  totalCount: number;
  orderedResults: StudentCalculatedResult[];
  leftPanelTab: 'students' | 'customize';
  downloadingPdf: 'single' | 'all' | null;
  onSelectClass: (classId: string) => void;
  onSelectStudent: (studentId: string) => void;
  onToggleCustomize: () => void;
  onDownloadPdf: (mode: 'single' | 'all') => void;
  onPrintAll: () => void;
  onPrintSingle: () => void;
}

export function ReportCardToolbar({
  activeClassId,
  scopedClasses,
  activeIndex,
  totalCount,
  orderedResults,
  leftPanelTab,
  downloadingPdf,
  onSelectClass,
  onSelectStudent,
  onToggleCustomize,
  onDownloadPdf,
  onPrintAll,
  onPrintSingle,
}: ReportCardToolbarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 mb-4 sm:mb-5 no-print">
      <div className="w-full sm:w-auto flex flex-wrap items-center gap-2">
        <select
          value={activeClassId}
          onChange={(e) => onSelectClass(e.target.value)}
          className="w-full sm:w-auto rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 min-h-[40px] sm:min-h-0"
        >
          {scopedClasses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.level === 'olevel' ? "O'Level CBC" : "A'Level"})
            </option>
          ))}
        </select>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            disabled={activeIndex <= 0}
            onClick={() => {
              if (activeIndex > 0) {
                onSelectStudent(orderedResults[activeIndex - 1].studentId);
              }
            }}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-2 sm:py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Prev</span>
          </button>
          <span className="font-mono text-xs tabular-nums text-slate-600 px-2 shrink-0">
            {activeIndex + 1} / {totalCount}
          </span>
          <button
            type="button"
            disabled={activeIndex >= totalCount - 1}
            onClick={() => {
              if (activeIndex < totalCount - 1) {
                onSelectStudent(orderedResults[activeIndex + 1].studentId);
              }
            }}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-2 sm:py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            <span>Next</span>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="w-full sm:w-auto grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onToggleCustomize}
          className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 sm:py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
            leftPanelTab === 'customize'
              ? 'border-blue-700 bg-blue-50 text-blue-900'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <LayoutTemplate className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{leftPanelTab === 'customize' ? 'Done Customizing' : 'Customize Layout'}</span>
        </button>
        <button
          type="button"
          disabled={downloadingPdf !== null}
          onClick={() => onDownloadPdf('all')}
          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 sm:py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap disabled:opacity-60"
        >
          {downloadingPdf === 'all' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>Batch PDF ({totalCount})</span>
        </button>
        <button
          type="button"
          disabled={downloadingPdf !== null}
          onClick={() => onDownloadPdf('single')}
          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 sm:py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap disabled:opacity-60"
        >
          {downloadingPdf === 'single' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>Download PDF</span>
        </button>
        <button
          type="button"
          onClick={onPrintAll}
          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 sm:py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
        >
          <Printer className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Bulk Print ({totalCount})</span>
        </button>
        <button
          type="button"
          onClick={onPrintSingle}
          className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-900 px-3.5 py-2 sm:py-1.5 text-xs font-medium text-white hover:bg-blue-950 whitespace-nowrap"
        >
          <Printer className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Print Report Card</span>
        </button>
      </div>
    </div>
  );
}

interface ReportCardSidebarPanelProps {
  leftPanelTab: 'students' | 'customize';
  search: string;
  orderedResults: StudentCalculatedResult[];
  filteredList: StudentCalculatedResult[];
  selectedStudentId: string;
  examClass: ExamClass;
  layoutConfig: ReportCardLayoutConfig;
  settings: SchoolSettings;
  onChangeTab: (tab: 'students' | 'customize') => void;
  onSearchChange: (val: string) => void;
  onSelectStudent: (studentId: string) => void;
  onUploadSchoolLogo?: (dataUrl: string) => Promise<string>;
  onUpdateLayout: (updatedLayout: ReportCardLayoutConfig) => void;
}

export function ReportCardSidebarPanel({
  leftPanelTab,
  search,
  orderedResults,
  filteredList,
  selectedStudentId,
  examClass,
  layoutConfig,
  settings,
  onChangeTab,
  onSearchChange,
  onSelectStudent,
  onUploadSchoolLogo,
  onUpdateLayout,
}: ReportCardSidebarPanelProps) {
  return (
    <div className="xl:col-span-4 min-w-0 rounded-lg border border-slate-200 bg-white p-3.5 sm:p-4 no-print">
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md border border-slate-200 mb-3">
        <button
          type="button"
          onClick={() => onChangeTab('students')}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded transition-colors ${
            leftPanelTab === 'students'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Students ({orderedResults.length})</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeTab('customize')}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded transition-colors ${
            leftPanelTab === 'customize'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <LayoutTemplate className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Customize</span>
        </button>
      </div>

      {leftPanelTab === 'students' ? (
        <>
          <div className="relative mb-3">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Find student by name or ID..."
              className="w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
            />
          </div>
          <div className="space-y-1 max-h-[600px] overflow-y-auto pr-1">
            {filteredList.map((stu) => {
              const isSelected = stu.studentId === selectedStudentId;
              return (
                <button
                  key={stu.studentId}
                  type="button"
                  onClick={() => onSelectStudent(stu.studentId)}
                  className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-xs transition-colors ${
                    isSelected
                      ? 'bg-blue-50 text-blue-950 font-medium border border-blue-200'
                      : 'text-slate-700 hover:bg-slate-50 border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {stu.photoDataUrl ? (
                      <img
                        src={stu.photoDataUrl}
                        alt=""
                        className="h-7 w-6 rounded-xs object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="h-7 w-6 rounded-xs bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                        <User className="h-3.5 w-3.5 text-slate-400" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-medium">{stu.name}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        #{stu.rank} · {stu.admissionNo}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono tabular-nums text-slate-900 font-semibold ml-2 shrink-0">
                    {examClass.level === 'olevel'
                      ? `${stu.percentage.toFixed(1)}%`
                      : `${stu.totalPoints} pts`}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <ReportCardCustomizer
          compact
          layout={layoutConfig}
          schoolPrimaryColor={settings.uniformPrimaryColor}
          schoolSecondaryColor={settings.uniformSecondaryColor}
          onUploadLogo={onUploadSchoolLogo}
          onChange={onUpdateLayout}
        />
      )}
    </div>
  );
}
