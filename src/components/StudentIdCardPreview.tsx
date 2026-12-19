import { useEffect, useState } from 'react';
import { QrCode, ShieldCheck, User } from 'lucide-react';
import type { IdCardDesignConfig, PublicSchoolBranding, StudentIdCardRecord } from '../types';
import { generateQrCodeDataUrl } from '../utils/qrCode';
import { getContrastTextColor, mixHex, normalizeHexColor } from '../utils/schoolTheme';

interface Props {
  card: StudentIdCardRecord;
  design: IdCardDesignConfig;
  school: Pick<PublicSchoolBranding, 'name' | 'schoolCode' | 'logoUrl'>;
}

export function StudentIdCardPreview({ card, design, school }: Props) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const primary = normalizeHexColor(design.primaryColor, '#1e3a8a');
  const secondary = normalizeHexColor(design.secondaryColor, '#b45309');
  const accent = normalizeHexColor(design.accentColor, '#0f766e');
  const primaryContrast = getContrastTextColor(primary);
  const accentContrast = getContrastTextColor(accent);
  const logoSrc = design.logoUrl || school.logoUrl || null;
  const isVertical = design.templateId === 'vertical_badge';
  const isDark = design.templateId === 'executive_dark';
  const darkSurface = mixHex(primary, '#020617', 0.45);
  const darkSurfaceText = getContrastTextColor(darkSurface);

  useEffect(() => {
    let active = true;
    generateQrCodeDataUrl(card.qrUrl, '#0f172a')
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [card.qrUrl]);

  const classLine =
    design.showStream && card.stream ? card.className : card.gradeLevel || card.className;

  if (isVertical) {
    return (
      <div
        className="relative mx-auto flex w-full max-w-[230px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
        style={{ aspectRatio: '54 / 85.6' }}
      >
        <div
          className="px-3 pb-2.5 pt-3 text-center"
          style={{
            backgroundColor: primary,
            color: primaryContrast,
            borderBottom: `3px solid ${secondary}`,
          }}
        >
          <div className="mx-auto mb-1 flex h-9 w-9 items-center justify-center overflow-hidden rounded-lg bg-white/95 p-0.5 shadow-sm">
            {logoSrc ? (
              <img src={logoSrc} alt={school.name} className="h-full w-full object-contain" />
            ) : (
              <ShieldCheck className="h-5 w-5" style={{ color: primary }} />
            )}
          </div>
          <p className="truncate text-[10px] font-bold tracking-wide uppercase">{school.name}</p>
          <p className="truncate text-[8px] font-medium opacity-85 uppercase">{design.cardTitle}</p>
        </div>

        <div className="flex flex-1 flex-col items-center justify-between px-3 py-2.5">
          {design.showPhoto && (
            <div
              className="flex h-20 w-16 items-center justify-center overflow-hidden rounded-lg border-2 bg-slate-50"
              style={{ borderColor: primary }}
            >
              {card.photoDataUrl ? (
                <img
                  src={card.photoDataUrl}
                  alt={card.fullName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <User className="h-8 w-8 text-slate-300" />
              )}
            </div>
          )}

          <div className="w-full text-center">
            <p className="truncate text-xs font-bold text-slate-900">{card.fullName}</p>
            <div className="mt-1 space-y-0.5 text-[10px] text-slate-600">
              {design.showAdmissionNo && (
                <p className="font-mono tabular-nums">Adm: {card.admissionNo}</p>
              )}
              <p>Class: {classLine}</p>
              {design.showAcademicYear && (
                <p className="font-mono tabular-nums">Year: {card.academicYear}</p>
              )}
            </div>
          </div>

          <div className="mt-1 flex flex-col items-center">
            <div className="rounded border border-slate-200 bg-white p-1">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt="Student ID QR" className="h-14 w-14" />
              ) : (
                <QrCode className="h-14 w-14 text-slate-300" />
              )}
            </div>
          </div>
        </div>

        {design.showValidityBanner && (
          <div
            className="px-2 py-1 text-center text-[8px] font-semibold tracking-wider uppercase"
            style={{ backgroundColor: accent, color: accentContrast }}
          >
            {school.schoolCode} · Verified Student ID
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className="relative mx-auto flex w-full max-w-[360px] flex-col overflow-hidden rounded-xl border shadow-sm"
      style={{
        aspectRatio: '85.6 / 54',
        backgroundColor: isDark ? darkSurface : '#ffffff',
        borderColor: isDark ? primary : '#cbd5e1',
        color: isDark ? darkSurfaceText : '#0f172a',
      }}
    >
      {/* Left vertical stripe for Modern Stripe template */}
      {design.templateId === 'modern_stripe' && (
        <>
          <div className="absolute inset-y-0 left-0 w-4" style={{ backgroundColor: primary }} />
          <div className="absolute inset-y-0 left-4 w-1" style={{ backgroundColor: secondary }} />
        </>
      )}

      {/* Header zone */}
      {design.templateId === 'classic_crest' || isDark ? (
        <div
          className="flex items-center gap-2.5 px-3 py-2"
          style={{
            backgroundColor: isDark ? darkSurface : primary,
            color: isDark ? darkSurfaceText : primaryContrast,
            borderBottom: `2.5px solid ${secondary}`,
          }}
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-md bg-white p-0.5">
            {logoSrc ? (
              <img src={logoSrc} alt={school.name} className="h-full w-full object-contain" />
            ) : (
              <ShieldCheck className="h-5 w-5" style={{ color: primary }} />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-bold tracking-wide uppercase">{school.name}</p>
            <p className="truncate text-[8.5px] opacity-85">
              {design.cardTitle}
              {design.mottoLine ? ` · ${design.mottoLine}` : ''}
            </p>
          </div>
        </div>
      ) : (
        <div
          className={`flex items-center gap-2.5 border-b border-slate-200 py-2 ${
            design.templateId === 'modern_stripe' ? 'pl-7 pr-3' : 'px-3'
          }`}
          style={
            design.templateId === 'minimal_academic'
              ? { borderTop: `4px solid ${primary}`, boxShadow: `inset 0 2px 0 ${secondary}` }
              : undefined
          }
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-white p-0.5">
            {logoSrc ? (
              <img src={logoSrc} alt={school.name} className="h-full w-full object-contain" />
            ) : (
              <ShieldCheck className="h-5 w-5" style={{ color: primary }} />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-bold uppercase" style={{ color: primary }}>
              {school.name}
            </p>
            <p className="truncate text-[8.5px] font-semibold uppercase" style={{ color: accent }}>
              {design.cardTitle}
            </p>
          </div>
        </div>
      )}

      {/* Body zone */}
      <div
        className={`flex flex-1 items-center gap-3 py-2 ${
          design.templateId === 'modern_stripe' ? 'pl-7 pr-3' : 'px-3'
        }`}
      >
        {design.showPhoto && (
          <div
            className="flex h-20 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border-2 bg-slate-50"
            style={{ borderColor: isDark ? secondary : primary }}
          >
            {card.photoDataUrl ? (
              <img
                src={card.photoDataUrl}
                alt={card.fullName}
                className="h-full w-full object-cover"
              />
            ) : (
              <User className="h-8 w-8 text-slate-300" />
            )}
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-1">
          <p className="truncate text-xs font-bold leading-tight">{card.fullName}</p>
          <div className="space-y-0.5 text-[10px] opacity-85">
            {design.showAdmissionNo && (
              <p className="font-mono tabular-nums">
                <span className="opacity-70">ADM:</span> {card.admissionNo}
              </p>
            )}
            <p className="truncate">
              <span className="opacity-70">CLASS:</span> {classLine}
            </p>
            {design.showAcademicYear && (
              <p className="font-mono tabular-nums">
                <span className="opacity-70">YEAR:</span> {card.academicYear}
              </p>
            )}
          </div>
          <p
            className="text-[8.5px] font-bold tracking-wide uppercase"
            style={{ color: isDark ? secondary : accent }}
          >
            Official Student Pass
          </p>
        </div>

        <div className="shrink-0 rounded-lg border border-slate-200 bg-white p-1 shadow-xs">
          {qrDataUrl ? (
            <img src={qrDataUrl} alt="Student ID QR" className="h-14 w-14" />
          ) : (
            <QrCode className="h-14 w-14 text-slate-300" />
          )}
        </div>
      </div>

      {/* Footer banner */}
      {design.showValidityBanner && (
        <div
          className={`py-1 text-center text-[8px] font-semibold tracking-wider uppercase ${
            design.templateId === 'modern_stripe' ? 'pl-6 pr-2' : 'px-2'
          }`}
          style={{ backgroundColor: accent, color: accentContrast }}
        >
          Scan QR to Verify Identity & Parent Reports · {school.schoolCode}
        </div>
      )}
    </div>
  );
}
