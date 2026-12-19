import { Award, BookOpen, GraduationCap, Shield } from 'lucide-react';
import type {
  ExamClass,
  ReportCardAccent,
  ReportCardLayoutConfig,
  SchoolSettings,
  StudentCalculatedResult,
} from '../../types';
import {
  DEFAULT_UNIFORM_PRIMARY,
  DEFAULT_UNIFORM_SECONDARY,
  getContrastTextColor,
  hexToRgba,
  normalizeHexColor,
} from '../../utils/schoolTheme';

const PRESET_ACCENT_HEX: Record<Exclude<ReportCardAccent, 'school'>, string> = {
  navy: '#1e3a8a',
  emerald: '#065f46',
  burgundy: '#881337',
  indigo: '#3730a3',
  slate: '#0f172a',
};

export interface ReportPalette {
  hex: string;
  secondaryHex: string;
  contrastHex: string;
  softBg: string;
  borderTint: string;
}

export function resolveReportPalette(
  layout: ReportCardLayoutConfig,
  settings: SchoolSettings
): ReportPalette {
  const schoolPrimary = normalizeHexColor(settings.uniformPrimaryColor, DEFAULT_UNIFORM_PRIMARY);
  const schoolSecondary = normalizeHexColor(
    settings.uniformSecondaryColor,
    DEFAULT_UNIFORM_SECONDARY
  );
  const useSchool = layout.useSchoolColors === true || layout.accentColor === 'school';
  const primaryHex = useSchool
    ? schoolPrimary
    : (PRESET_ACCENT_HEX[layout.accentColor === 'school' ? 'navy' : layout.accentColor] ??
      schoolPrimary);

  return {
    hex: primaryHex,
    secondaryHex: schoolSecondary,
    contrastHex: getContrastTextColor(primaryHex),
    softBg: hexToRgba(primaryHex, 0.06),
    borderTint: hexToRgba(primaryHex, 0.28),
  };
}

export function CrestMark({
  layout,
  accentHex,
  inverted = false,
}: {
  layout: ReportCardLayoutConfig;
  accentHex: string;
  inverted?: boolean;
}) {
  if (layout.crestType === 'none') return null;
  if (layout.crestType === 'custom' && layout.customLogoDataUrl) {
    return (
      <img
        src={layout.customLogoDataUrl}
        alt="School crest"
        className="h-12 w-12 print:h-9 print:w-9 object-contain rounded shrink-0 bg-white p-0.5"
      />
    );
  }

  const iconProps = {
    className: 'h-6 w-6 print:h-4 print:w-4',
    style: { color: inverted ? '#ffffff' : accentHex },
    'aria-hidden': true as const,
  };

  return (
    <div
      className={`flex h-11 w-11 print:h-9 print:w-9 shrink-0 items-center justify-center rounded-md border ${
        inverted ? 'border-white/25 bg-white/10' : 'border-slate-200 bg-slate-50'
      }`}
    >
      {layout.crestType === 'book' ? (
        <BookOpen {...iconProps} />
      ) : layout.crestType === 'award' ? (
        <Award {...iconProps} />
      ) : layout.crestType === 'graduation' ? (
        <GraduationCap {...iconProps} />
      ) : (
        <Shield {...iconProps} />
      )}
    </div>
  );
}

export function StudentVsClassMiniChart({
  examClass,
  studentResult,
  subjectMeanPercentMap,
  accentHex,
}: {
  examClass: ExamClass;
  studentResult: StudentCalculatedResult;
  subjectMeanPercentMap: Map<string, number>;
  accentHex: string;
}) {
  const rows = examClass.subjects.map((sub) => {
    const cell = studentResult.subjectResults[sub.id];
    return {
      id: sub.id,
      name: sub.name,
      studentPct: cell?.percentage ?? 0,
      hasValue: cell?.percentage !== null && cell?.percentage !== undefined,
      classPct: subjectMeanPercentMap.get(sub.id) ?? 0,
    };
  });

  if (rows.length === 0) return null;

  return (
    <section className="mt-4 print:mt-2 rounded-md border border-slate-200 p-3.5 print:p-2 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 print:mb-1.5">
        <span className="text-xs print:text-[10.5px] font-semibold text-slate-800">
          Subject Performance vs. Class Mean (%)
        </span>
        <div className="flex items-center gap-3 text-[11px] print:text-[9.5px] text-slate-600">
          <span className="inline-flex items-center gap-1">
            <span
              className="h-2 w-2.5 rounded-xs inline-block"
              style={{ backgroundColor: accentHex }}
            />
            Student %
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2.5 rounded-xs bg-slate-300 inline-block" />
            Class Mean %
          </span>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-3 gap-x-6 gap-y-2 print:gap-x-3 print:gap-y-1">
        {rows.map((r) => (
          <div key={r.id} className="space-y-1 print:space-y-0.5 text-[11px] print:text-[9.5px]">
            <div className="flex items-center justify-between">
              <span className="font-medium text-slate-700 truncate pr-2">{r.name}</span>
              <span className="font-mono tabular-nums text-slate-700 shrink-0">
                {r.hasValue ? `${r.studentPct.toFixed(0)}%` : '—'} vs {r.classPct.toFixed(0)}%
              </span>
            </div>
            <div className="relative h-2.5 print:h-1.5 w-full rounded-xs bg-slate-100 overflow-hidden">
              <div
                className="absolute inset-y-0 left-0 bg-slate-300/80"
                style={{ width: `${Math.min(100, Math.max(0, r.classPct))}%` }}
              />
              {r.hasValue && (
                <div
                  className="absolute top-0.5 bottom-0.5 print:top-0 print:bottom-0 left-0 rounded-r-xs"
                  style={{
                    width: `${Math.min(100, Math.max(0, r.studentPct))}%`,
                    backgroundColor: accentHex,
                  }}
                />
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
