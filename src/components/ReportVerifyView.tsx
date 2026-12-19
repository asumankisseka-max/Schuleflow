import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { VerifiedReportCardPayload } from '../types';
import { publicApi } from '../utils/apiClient';
import {
  buildSchoolThemeVars,
  DEFAULT_UNIFORM_PRIMARY,
  DEFAULT_UNIFORM_SECONDARY,
} from '../utils/schoolTheme';

interface ReportVerifyViewProps {
  token: string;
  onBackToLogin: () => void;
}

export function ReportVerifyView({ token, onBackToLogin }: ReportVerifyViewProps) {
  const [loading, setLoading] = useState(true);
  const [payload, setPayload] = useState<VerifiedReportCardPayload | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMsg(null);
    setPayload(null);

    publicApi
      .verifyReportCard(token)
      .then((res) => {
        if (!active) return;
        setPayload(res);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'This QR verification code could not be authenticated.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const themeVars = buildSchoolThemeVars(
    payload?.primaryColor ?? DEFAULT_UNIFORM_PRIMARY,
    payload?.secondaryColor ?? DEFAULT_UNIFORM_SECONDARY
  );

  return (
    <div
      style={themeVars}
      className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div
          className="px-5 py-4 text-white flex items-center justify-between gap-3"
          style={{
            backgroundColor: payload?.primaryColor ?? DEFAULT_UNIFORM_PRIMARY,
            borderBottom: `3px solid ${payload?.secondaryColor ?? DEFAULT_UNIFORM_SECONDARY}`,
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            {payload?.logoUrl ? (
              <div className="h-11 w-11 rounded-md bg-white p-1 shrink-0 overflow-hidden">
                <img
                  src={payload.logoUrl}
                  alt={payload.schoolName}
                  className="h-full w-full object-contain"
                />
              </div>
            ) : (
              <div className="h-10 w-10 rounded-md bg-white/15 flex items-center justify-center shrink-0">
                <ShieldCheck className="h-5 w-5 text-white" />
              </div>
            )}
            <div className="min-w-0">
              <h1 className="font-display text-base font-bold truncate">
                {payload ? payload.schoolName : 'SchuleFlow Registry'}
              </h1>
            </div>
          </div>

          {payload?.schoolCode && (
            <span className="font-mono text-xs font-semibold bg-white/15 px-2.5 py-1 rounded shrink-0">
              {payload.schoolCode}
            </span>
          )}
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {loading ? (
            <div className="py-10 flex flex-col items-center justify-center gap-3 text-slate-600">
              <Loader2 className="h-7 w-7 animate-spin text-blue-900" />
              <p className="text-xs font-medium">Verifying report card authenticity...</p>
            </div>
          ) : errorMsg || !payload ? (
            <div className="rounded-lg border border-red-200 bg-red-50 p-4 space-y-2 text-red-900">
              <div className="flex items-center gap-2 font-display text-sm font-bold">
                <ShieldAlert className="h-5 w-5 text-red-700 shrink-0" />
                <span>Invalid or Unverified Report Card</span>
              </div>
              <p className="text-xs text-red-800">
                {errorMsg || 'This report card signature is invalid or no longer exists.'}
              </p>
            </div>
          ) : (
            <>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-emerald-950">
                  <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0" />
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide">
                      Genuine Verified Report Card
                    </p>
                  </div>
                </div>
                <span className="rounded border border-emerald-300 bg-white px-2 py-0.5 text-[10px] font-mono font-bold text-emerald-800 shrink-0">
                  {payload.published ? 'PUBLISHED' : 'OFFICIAL'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-xs">
                <div>
                  <span className="text-[11px] text-slate-500 block">Student Name</span>
                  <span className="font-semibold text-slate-900">{payload.studentName}</span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">Admission No.</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {payload.admissionNo}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">Class &amp; Level</span>
                  <span className="font-semibold text-slate-900">
                    {payload.className} ({payload.level === 'olevel' ? "O'Level CBC" : "A'Level"})
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">Examination</span>
                  <span className="font-semibold text-slate-900">
                    {payload.examName} · {payload.term} {payload.academicYear}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="rounded-md border border-slate-200 p-2.5">
                  <span className="text-[10px] text-slate-500 uppercase block">Average</span>
                  <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                    {payload.percentage.toFixed(1)}%
                  </span>
                </div>
                <div className="rounded-md border border-slate-200 p-2.5">
                  <span className="text-[10px] text-slate-500 uppercase block">Grade</span>
                  <span className="font-mono text-sm font-bold text-slate-900">
                    {payload.grade}
                  </span>
                </div>
                <div className="rounded-md border border-slate-200 p-2.5">
                  <span className="text-[10px] text-slate-500 uppercase block">Position</span>
                  <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                    {payload.rank}/{payload.classSize}
                  </span>
                </div>
                <div className="rounded-md border border-slate-200 p-2.5">
                  <span className="text-[10px] text-slate-500 uppercase block">Subjects</span>
                  <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                    {payload.assessedCount}/{payload.subjectCount}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-2 border-t border-slate-200">
                <span>
                  Result Status: <strong className="text-slate-700">{payload.status}</strong>
                </span>
                {payload.issuedAt && (
                  <span className="font-mono">Exam Date: {payload.examDate}</span>
                )}
              </div>
            </>
          )}

          <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
            <button
              type="button"
              onClick={onBackToLogin}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Go to Staff Sign In</span>
            </button>
            <span className="text-[11px] text-slate-400">Verified by SchuleFlow</span>
          </div>
        </div>
      </div>
    </div>
  );
}
