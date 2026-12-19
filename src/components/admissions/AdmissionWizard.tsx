import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Plus, Save, Search, Trash2 } from 'lucide-react';
import type { StreamClass, SubjectCombination } from '../../types';
import { apiFetch } from '../../utils/apiClient';
import { AdmissionResultSheet, type AdmissionResultPayload } from './AdmissionResultSheet';

interface GuardianDraft {
  existingParentId?: string;
  fullName: string;
  phone: string;
  email: string;
  relationship: string;
  isPrimary: boolean;
  contactConsent: boolean;
  receivesNotices: boolean;
}

interface AdmissionWizardProps {
  schoolId: string;
  classes: StreamClass[];
  combinations: SubjectCombination[];
  academicYear: string;
  termName: string;
  feesEnabled: boolean;
  initialDraft?: { id: string; step: number; payload: Record<string, unknown> } | null;
  onCompleted: () => void;
  onCancel: () => void;
}

export function AdmissionWizard({
  schoolId,
  classes,
  combinations,
  academicYear: defaultYear,
  termName: defaultTerm,
  feesEnabled,
  initialDraft,
  onCompleted,
  onCancel,
}: AdmissionWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>((initialDraft?.step as 1 | 2 | 3 | 4 | 5) || 1);
  const [draftId, setDraftId] = useState<string | undefined>(initialDraft?.id);
  const [fullName, setFullName] = useState(String(initialDraft?.payload?.fullName ?? ''));
  const [gender, setGender] = useState<'M' | 'F'>(
    initialDraft?.payload?.gender === 'F' ? 'F' : 'M'
  );
  const [dateOfBirth, setDateOfBirth] = useState(String(initialDraft?.payload?.dateOfBirth ?? ''));
  const [classId, setClassId] = useState(
    String(initialDraft?.payload?.classId ?? classes[0]?.id ?? '')
  );
  const [academicYear, setAcademicYear] = useState(
    String(initialDraft?.payload?.academicYear ?? defaultYear)
  );
  const [term, setTerm] = useState(String(initialDraft?.payload?.term ?? defaultTerm));
  const [combinationId, setCombinationId] = useState(
    String(initialDraft?.payload?.combinationId ?? '')
  );
  const [customAdmissionNo, setCustomAdmissionNo] = useState(
    String(initialDraft?.payload?.customAdmissionNo ?? '')
  );
  const [guardians, setGuardians] = useState<GuardianDraft[]>(() => {
    const saved = initialDraft?.payload?.guardians;
    if (Array.isArray(saved) && saved.length > 0) return saved as GuardianDraft[];
    return [
      {
        fullName: '',
        phone: '',
        email: '',
        relationship: 'Parent / Guardian',
        isPrimary: true,
        contactConsent: false,
        receivesNotices: true,
      },
    ];
  });
  const [feeStructureId, setFeeStructureId] = useState(
    String(initialDraft?.payload?.feeStructureId ?? '')
  );
  const [feeStructures, setFeeStructures] = useState<
    Array<{ id: string; name: string; term: string; academicYear: string }>
  >([]);
  const [issueQr, setIssueQr] = useState(true);
  const [notes, setNotes] = useState(String(initialDraft?.payload?.notes ?? ''));

  const [duplicates, setDuplicates] = useState<
    Array<{ id: string; fullName: string; admissionNo: string; classId: string }>
  >([]);
  const [guardianSearch, setGuardianSearch] = useState('');
  const [guardianMatches, setGuardianMatches] = useState<
    Array<{ id: string; fullName: string; phone: string; email?: string | null }>
  >([]);
  const [submitting, setSubmitting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AdmissionResultPayload | null>(null);

  useEffect(() => {
    if (!feesEnabled) return;
    apiFetch<{ structures: Array<{ id: string; name: string; term: string; academicYear: string }> }>(
      `/api/v1/schools/${encodeURIComponent(schoolId)}/fees/setup`
    )
      .then((res) => setFeeStructures(res.structures ?? []))
      .catch(() => undefined);
  }, [schoolId, feesEnabled]);

  useEffect(() => {
    if (fullName.trim().length < 3) {
      setDuplicates([]);
      return;
    }
    const timer = setTimeout(() => {
      const qs = new URLSearchParams({ fullName: fullName.trim() });
      if (dateOfBirth) qs.set('dateOfBirth', dateOfBirth);
      if (classId) qs.set('classId', classId);
      apiFetch<{ duplicates: Array<{ id: string; fullName: string; admissionNo: string; classId: string }> }>(
        `/api/v1/schools/${encodeURIComponent(schoolId)}/admissions/duplicates?${qs.toString()}`
      )
        .then((res) => setDuplicates(res.duplicates ?? []))
        .catch(() => undefined);
    }, 350);
    return () => clearTimeout(timer);
  }, [schoolId, fullName, dateOfBirth, classId]);

  const handleSearchGuardian = async () => {
    if (guardianSearch.trim().length < 2) return;
    try {
      const res = await apiFetch<{
        guardians: Array<{ id: string; fullName: string; phone: string; email?: string | null }>;
      }>(
        `/api/v1/schools/${encodeURIComponent(schoolId)}/guardians/search?q=${encodeURIComponent(guardianSearch.trim())}`
      );
      setGuardianMatches(res.guardians ?? []);
    } catch {
      setGuardianMatches([]);
    }
  };

  const handleSaveDraft = async () => {
    setSavingDraft(true);
    setError(null);
    try {
      const res = await apiFetch<{ draft: { id: string } }>(
        `/api/v1/schools/${encodeURIComponent(schoolId)}/admissions/drafts`,
        {
          method: 'POST',
          body: JSON.stringify({
            id: draftId,
            step,
            fullName: fullName.trim(),
            payload: {
              fullName,
              gender,
              dateOfBirth,
              classId,
              academicYear,
              term,
              combinationId,
              customAdmissionNo,
              guardians,
              feeStructureId,
              notes,
            },
          }),
        }
      );
      if (res.draft?.id) setDraftId(res.draft.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save draft.');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleAdmit = async () => {
    if (!fullName.trim() || !classId) {
      setError('Learner name and class are required.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const cleanGuardians = guardians
        .filter((g) => g.fullName.trim().length >= 2 && g.phone.trim().length >= 6)
        .map((g, i) => ({
          existingParentId: g.existingParentId || undefined,
          fullName: g.fullName.trim(),
          phone: g.phone.trim(),
          email: g.email.trim() || undefined,
          relationship: g.relationship.trim() || 'Parent / Guardian',
          isPrimary: g.isPrimary || i === 0,
          contactConsent: g.contactConsent,
          receivesNotices: g.receivesNotices,
        }));

      const res = await apiFetch<AdmissionResultPayload>(
        `/api/v1/schools/${encodeURIComponent(schoolId)}/admissions`,
        {
          method: 'POST',
          body: JSON.stringify({
            fullName: fullName.trim(),
            gender,
            dateOfBirth: dateOfBirth || undefined,
            classId,
            academicYear,
            term,
            combinationId: combinationId || undefined,
            customAdmissionNo: customAdmissionNo.trim() || undefined,
            guardians: cleanGuardians,
            feeStructureId: feesEnabled && feeStructureId ? feeStructureId : undefined,
            notes: notes.trim() || undefined,
            issueQr,
            draftId,
          }),
        }
      );
      setResult(res);
      onCompleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete admission.');
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    return (
      <AdmissionResultSheet
        result={result}
        onAdmitAnother={() => {
          setResult(null);
          setDraftId(undefined);
          setFullName('');
          setDateOfBirth('');
          setCustomAdmissionNo('');
          setNotes('');
          setGuardians([
            {
              fullName: '',
              phone: '',
              email: '',
              relationship: 'Parent / Guardian',
              isPrimary: true,
              contactConsent: false,
              receivesNotices: true,
            },
          ]);
          setStep(1);
        }}
        onDone={onCancel}
      />
    );
  }

  const selectedClass = classes.find((c) => c.id === classId);
  const steps = [
    { n: 1, label: 'Learner' },
    { n: 2, label: 'Class' },
    { n: 3, label: 'Guardians' },
    { n: 4, label: 'Fees' },
    { n: 5, label: 'Review' },
  ];

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden text-xs">
      <div className="grid grid-cols-5 border-b border-slate-200 bg-slate-50">
        {steps.map((s) => (
          <button
            key={s.n}
            type="button"
            onClick={() => setStep(s.n as 1 | 2 | 3 | 4 | 5)}
            className={`py-2.5 px-1 text-center font-semibold border-b-2 transition-colors ${
              step === s.n
                ? 'border-blue-900 text-blue-900 bg-white'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {s.n}. {s.label}
          </button>
        ))}
      </div>

      <div className="p-4 sm:p-5 space-y-4">
        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-800">
            {error}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Aisha Namukasa"
                  className="w-full min-h-[44px] rounded-md border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Gender *</label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as 'M' | 'F')}
                  className="w-full min-h-[44px] rounded-md border border-slate-300 bg-white px-3"
                >
                  <option value="F">Female (F)</option>
                  <option value="M">Male (M)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Date of Birth</label>
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full min-h-[44px] rounded-md border border-slate-300 px-3 font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">
                  Custom Admission No (optional — leave blank to auto-generate)
                </label>
                <input
                  type="text"
                  value={customAdmissionNo}
                  onChange={(e) => setCustomAdmissionNo(e.target.value)}
                  placeholder="Auto-generated from school pattern"
                  className="w-full min-h-[44px] rounded-md border border-slate-300 px-3 font-mono"
                />
              </div>
            </div>

            {duplicates.length > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-1 text-amber-950">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Possible duplicate learner(s) found
                </div>
                {duplicates.map((d) => (
                  <p key={d.id} className="font-mono text-[11px]">
                    {d.fullName} ({d.admissionNo})
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Class / Stream *</label>
              <select
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                className="w-full min-h-[44px] rounded-md border border-slate-300 bg-white px-3"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Academic Year *</label>
              <input
                type="text"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="w-full min-h-[44px] rounded-md border border-slate-300 px-3 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Admission Term *</label>
              <select
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                className="w-full min-h-[44px] rounded-md border border-slate-300 bg-white px-3"
              >
                <option value="Term I">Term I</option>
                <option value="Term II">Term II</option>
                <option value="Term III">Term III</option>
              </select>
            </div>
            {selectedClass?.level === 'alevel' && (
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  A&apos;Level Combination
                </label>
                <select
                  value={combinationId}
                  onChange={(e) => setCombinationId(e.target.value)}
                  className="w-full min-h-[44px] rounded-md border border-slate-300 bg-white px-3"
                >
                  <option value="">Select later</option>
                  {combinations.map((combo) => (
                    <option key={combo.id} value={combo.id}>
                      {combo.code} — {combo.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
              <p className="font-medium text-slate-800">
                Search existing guardian by phone (links siblings automatically)
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={guardianSearch}
                  onChange={(e) => setGuardianSearch(e.target.value)}
                  placeholder="Phone or name..."
                  className="flex-1 min-h-[40px] rounded-md border border-slate-300 bg-white px-3"
                />
                <button
                  type="button"
                  onClick={() => void handleSearchGuardian()}
                  className="min-h-[40px] inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 font-medium"
                >
                  <Search className="h-3.5 w-3.5" />
                  Search
                </button>
              </div>
              {guardianMatches.length > 0 && (
                <div className="divide-y divide-slate-200 rounded border border-slate-200 bg-white">
                  {guardianMatches.map((gm) => (
                    <div
                      key={gm.id}
                      className="flex items-center justify-between gap-2 px-3 py-2"
                    >
                      <span>
                        <strong>{gm.fullName}</strong> · <span className="font-mono">{gm.phone}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setGuardians((prev) => [
                            ...prev.filter((g) => g.fullName.trim() || g.phone.trim()),
                            {
                              existingParentId: gm.id,
                              fullName: gm.fullName,
                              phone: gm.phone,
                              email: gm.email || '',
                              relationship: 'Parent / Guardian',
                              isPrimary: prev.length === 0,
                              contactConsent: false,
                              receivesNotices: true,
                            },
                          ]);
                          setGuardianMatches([]);
                          setGuardianSearch('');
                        }}
                        className="rounded border border-blue-200 bg-blue-50 px-2.5 py-1 font-semibold text-blue-900"
                      >
                        Link Existing
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {guardians.map((g, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-slate-200 p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">
                    Guardian {idx + 1}
                    {g.existingParentId ? ' (Existing Account)' : ''}
                  </span>
                  {guardians.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setGuardians((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-rose-700 hover:underline inline-flex items-center gap-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={g.fullName}
                    onChange={(e) =>
                      setGuardians((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, fullName: e.target.value } : item))
                      )
                    }
                    placeholder="Full name"
                    className="min-h-[40px] rounded-md border border-slate-300 px-2.5"
                  />
                  <input
                    type="tel"
                    value={g.phone}
                    onChange={(e) =>
                      setGuardians((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, phone: e.target.value } : item))
                      )
                    }
                    placeholder="+256772..."
                    className="min-h-[40px] rounded-md border border-slate-300 px-2.5 font-mono"
                  />
                  <input
                    type="text"
                    value={g.relationship}
                    onChange={(e) =>
                      setGuardians((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, relationship: e.target.value } : item
                        )
                      )
                    }
                    placeholder="Relationship"
                    className="min-h-[40px] rounded-md border border-slate-300 px-2.5"
                  />
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={() =>
                setGuardians((prev) => [
                  ...prev,
                  {
                    fullName: '',
                    phone: '',
                    email: '',
                    relationship: 'Guardian',
                    isPrimary: false,
                    contactConsent: false,
                    receivesNotices: true,
                  },
                ])
              }
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 font-medium text-slate-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Another Guardian
            </button>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3">
            {feesEnabled ? (
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Optional Opening Fee Invoice
                </label>
                <select
                  value={feeStructureId}
                  onChange={(e) => setFeeStructureId(e.target.value)}
                  className="w-full min-h-[44px] rounded-md border border-slate-300 bg-white px-3"
                >
                  <option value="">Skip invoice for now</option>
                  {feeStructures.map((fs) => (
                    <option key={fs.id} value={fs.id}>
                      {fs.name} ({fs.term} {fs.academicYear})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <p className="text-slate-600">
                School Fees module is currently turned off, so no opening invoice will be generated.
              </p>
            )}
            <label className="flex items-center gap-2 text-slate-700 pt-1">
              <input
                type="checkbox"
                checked={issueQr}
                onChange={(e) => setIssueQr(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              Issue Student ID QR token immediately on admission
            </label>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional admission notes"
                className="w-full rounded-md border border-slate-300 px-3 py-2"
              />
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2">
            <h4 className="text-sm font-semibold text-slate-900">Review &amp; Admit</h4>
            <p>
              <strong>Learner:</strong> {fullName || '—'} ({gender})
            </p>
            <p>
              <strong>Class:</strong> {selectedClass?.name || classId} · {term} {academicYear}
            </p>
            <p>
              <strong>Guardians:</strong>{' '}
              {guardians.filter((g) => g.fullName.trim()).length} linked
            </p>
            <p>
              <strong>Student ID QR:</strong> {issueQr ? 'Will be issued' : 'Skip for now'}
            </p>
            <p className="text-slate-500 pt-1">
              Creates the student record, links guardians, issues QR token and activation slips, and
              optionally generates an opening fee invoice in one atomic step.
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={step > 1 ? () => setStep((s) => (s - 1) as 1 | 2 | 3 | 4 | 5) : onCancel}
              className="min-h-[42px] rounded-md border border-slate-300 px-3.5 font-medium text-slate-700"
            >
              {step > 1 ? 'Back' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={savingDraft}
              onClick={() => void handleSaveDraft()}
              className="min-h-[42px] inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 font-medium text-slate-700"
            >
              <Save className="h-3.5 w-3.5" />
              {savingDraft ? 'Saving...' : 'Save Draft'}
            </button>
          </div>

          {step < 5 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s + 1) as 1 | 2 | 3 | 4 | 5)}
              className="min-h-[42px] rounded-md bg-blue-900 px-5 font-semibold text-white hover:bg-blue-800"
            >
              Continue
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleAdmit()}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-5 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              Complete Admission
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
