import { type ChangeEvent, useEffect, useState } from 'react';
import { Check, Palette, RefreshCw, Save, Upload } from 'lucide-react';
import { useSchoolContext } from '../context/SchoolContext';
import type { IdCardDesignConfig, IdCardTemplateId, StudentIdCardRecord } from '../types';
import { processSchoolBadge } from '../utils/photo';
import {
  DEFAULT_UNIFORM_PRIMARY,
  DEFAULT_UNIFORM_SECONDARY,
  normalizeHexColor,
} from '../utils/schoolTheme';
import { StudentIdCardPreview } from './StudentIdCardPreview';

const ID_CARD_TEMPLATES: Array<{
  id: IdCardTemplateId;
  name: string;
}> = [
  {
    id: 'classic_crest',
    name: 'Classic Crest Banner',
  },
  {
    id: 'modern_stripe',
    name: 'Modern Side Stripe',
  },
  {
    id: 'vertical_badge',
    name: 'Vertical Lanyard Pass',
  },
  {
    id: 'executive_dark',
    name: 'Executive Uniform Dark',
  },
  {
    id: 'minimal_academic',
    name: 'Minimal Editorial Card',
  },
];

const UNIFORM_TRIPLETS: Array<{
  label: string;
  primary: string;
  secondary: string;
  accent: string;
}> = [
  { label: 'Navy, Gold & Teal', primary: '#1e3a8a', secondary: '#b45309', accent: '#0f766e' },
  { label: 'Forest, Gold & Slate', primary: '#065f46', secondary: '#d97706', accent: '#1e293b' },
  { label: 'Maroon, Amber & Navy', primary: '#881337', secondary: '#ca8a04', accent: '#1e3a8a' },
  {
    label: 'Royal Blue, Crimson & Charcoal',
    primary: '#1d4ed8',
    secondary: '#b91c1c',
    accent: '#0f172a',
  },
  { label: 'Plum, Gold & Forest', primary: '#5b21b6', secondary: '#d97706', accent: '#047857' },
];

export function StudentIdDesignSettingsView() {
  const { activeSchool, db, tenantApi, refreshTenantWorkspace, updateLocalActiveSchool } =
    useSchoolContext();
  const [design, setDesign] = useState<IdCardDesignConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    if (!tenantApi) return;
    setLoading(true);
    tenantApi
      .getIdCardDesign()
      .then((res) => {
        if (active) setDesign(res.design);
      })
      .catch((err) => {
        if (active) {
          setStatusMsg({
            type: 'err',
            text: err instanceof Error ? err.message : 'Failed to load ID card design settings.',
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tenantApi]);

  const handleLogoFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !design || !tenantApi) return;
    setUploadingLogo(true);
    setStatusMsg(null);
    try {
      const dataUrl = await processSchoolBadge(file);
      const uploaded = await tenantApi.uploadMedia('logos', dataUrl, activeSchool?.id);
      setDesign({ ...design, logoUrl: uploaded.url });
      setStatusMsg({ type: 'ok', text: 'School crest uploaded. Click Save Design to apply.' });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Logo upload failed.',
      });
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSave = async () => {
    if (!design || !tenantApi) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      const normalizedPrimary = normalizeHexColor(design.primaryColor, DEFAULT_UNIFORM_PRIMARY);
      const normalizedSecondary = normalizeHexColor(
        design.secondaryColor,
        DEFAULT_UNIFORM_SECONDARY
      );
      const normalizedAccent = normalizeHexColor(design.accentColor, '#0f766e');
      const res = await tenantApi.saveIdCardDesign({
        templateId: design.templateId,
        primaryColor: normalizedPrimary,
        secondaryColor: normalizedSecondary,
        accentColor: normalizedAccent,
        logoUrl: design.logoUrl,
        cardTitle: design.cardTitle,
        mottoLine: design.mottoLine,
        showPhoto: design.showPhoto,
        showStream: design.showStream,
        showAcademicYear: design.showAcademicYear,
        showAdmissionNo: design.showAdmissionNo,
        showValidityBanner: design.showValidityBanner,
      });
      setDesign(res.design);
      if (res.design.logoUrl) {
        updateLocalActiveSchool((prev) => ({ ...prev, logoUrl: res.design.logoUrl }));
      }
      await refreshTenantWorkspace(undefined, true);
      setStatusMsg({
        type: 'ok',
        text: 'ID card template and school uniform colours saved exclusively for this school.',
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not save ID card design.',
      });
    } finally {
      setSaving(false);
    }
  };

  const sampleStudent = db?.students.find((s) => s.status === 'active');
  const sampleClass = sampleStudent
    ? db?.classes.find((c) => c.id === sampleStudent.classId)
    : db?.classes[0];

  const previewCard: StudentIdCardRecord = {
    studentId: sampleStudent?.id || 'sample-1',
    admissionNo: sampleStudent?.admissionNo || 'UG-2026-001',
    fullName: sampleStudent?.fullName || 'NAMUKASA GRACE',
    gender: sampleStudent?.gender || 'F',
    classId: sampleClass?.id || 'cls-1',
    className: sampleClass?.name || 'S.3 West',
    gradeLevel: sampleClass?.gradeLevel || 'S.3',
    stream: sampleClass?.stream || 'West',
    academicYear: sampleStudent?.academicYear || activeSchool?.academicYear || '2026',
    photoDataUrl: sampleStudent?.photoUrl || sampleStudent?.photoDataUrl || null,
    qrTokenId: 'preview',
    qrTokenHint: 'sf_p…8a1c',
    qrUrl: `${typeof window !== 'undefined' ? window.location.origin : 'https://schuleflow.app'}/?student_qr=sample_preview_token_only`,
    qrStatus: 'active',
    issuedAt: new Date().toISOString(),
  };

  if (loading || !design) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white p-12 text-sm text-slate-500">
        <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Loading ID card design settings…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">ID Card Design &amp; Uniform Colours</h2>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-school-primary px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-school-primary-hover disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Saving…' : 'Save Design'}
        </button>
      </div>

      {statusMsg && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            statusMsg.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Controls Column */}
        <div className="space-y-5 lg:col-span-7">
          {/* Template Selector */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">
              1. Choose ID Card Template (5 Styles)
            </h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {ID_CARD_TEMPLATES.map((tpl) => {
                const selected = design.templateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setDesign({ ...design, templateId: tpl.id })}
                    className={`flex items-start justify-between gap-2 rounded-lg border p-3 text-left transition-all ${
                      selected
                        ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-bold text-slate-900">{tpl.name}</p>
                    </div>
                    {selected && <Check className="h-4 w-4 shrink-0 text-slate-900" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Uniform Colors */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Palette className="h-4 w-4 text-slate-500" />
                2. School Uniform Colour Palette
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {UNIFORM_TRIPLETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      setDesign({
                        ...design,
                        primaryColor: preset.primary,
                        secondaryColor: preset.secondary,
                        accentColor: preset.accent,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    title={preset.label}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: preset.primary }}
                    />
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: preset.secondary }}
                    />
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: preset.accent }}
                    />
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {(
                [
                  ['Primary Colour', 'primaryColor'],
                  ['Secondary Colour', 'secondaryColor'],
                  ['Accent Colour', 'accentColor'],
                ] as const
              ).map(([label, field]) => (
                <div key={field} className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">{label}</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={normalizeHexColor(design[field], '#1e3a8a')}
                      onChange={(e) => setDesign({ ...design, [field]: e.target.value })}
                      className="h-10 w-12 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                    />
                    <input
                      type="text"
                      value={design[field]}
                      onChange={(e) => setDesign({ ...design, [field]: e.target.value })}
                      placeholder="#1e3a8a"
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs uppercase focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Logo, Text & Field Toggles */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">
              3. School Logo &amp; Card Fields
            </h3>

            <div className="flex flex-wrap items-center gap-4">
              <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-1">
                {design.logoUrl ? (
                  <img
                    src={design.logoUrl}
                    alt="School Crest"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <span className="text-[10px] text-slate-400">No Logo</span>
                )}
              </div>
              <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                <Upload className="h-4 w-4" />
                {uploadingLogo ? 'Uploading…' : 'Upload / Update School Logo'}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleLogoFile}
                  disabled={uploadingLogo}
                  className="hidden"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Card Header Label
                </label>
                <input
                  type="text"
                  value={design.cardTitle}
                  onChange={(e) => setDesign({ ...design, cardTitle: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-slate-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Motto Line</label>
                <input
                  type="text"
                  value={design.mottoLine}
                  onChange={(e) => setDesign({ ...design, mottoLine: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-slate-900 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 pt-1">
              {(
                [
                  ['showPhoto', 'Student Photo'],
                  ['showAdmissionNo', 'Admission Number'],
                  ['showStream', 'Class Stream'],
                  ['showAcademicYear', 'Academic Year'],
                  ['showValidityBanner', 'QR Verification Strip'],
                ] as const
              ).map(([key, lbl]) => (
                <label
                  key={key}
                  className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={design[key]}
                    onChange={(e) => setDesign({ ...design, [key]: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  {lbl}
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Live Preview Column */}
        <div className="lg:col-span-5">
          <div className="sticky top-6 rounded-xl border border-slate-200 bg-slate-50 p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Live Uniform Card Preview</h3>
              <span className="font-mono text-[11px] text-slate-500">
                {design.templateId === 'vertical_badge' ? '54 × 85.6 mm' : '85.6 × 54 mm CR80'}
              </span>
            </div>

            <div className="flex min-h-[260px] items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white/80 p-5">
              <StudentIdCardPreview
                card={previewCard}
                design={design}
                school={{
                  name: activeSchool?.name || 'School Name',
                  schoolCode: activeSchool?.schoolCode || 'SCH-101',
                  logoUrl: design.logoUrl || activeSchool?.logoUrl || null,
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
