import { useEffect, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  CalendarClock,
  CheckCircle2,
  Lock,
  Plus,
  Trash2,
  Unlock,
} from 'lucide-react';
import type {
  CurriculumScope,
  ExamType,
  ExaminationPeriod,
  MarksheetRecord,
  StreamClass,
  UserRole,
} from '../types';
import { canApproveOrPublishResults } from '../utils/rbac';

interface ExaminationsViewProps {
  exams: ExaminationPeriod[];
  activeExamId: string | null;
  classes: StreamClass[];
  marksheets: MarksheetRecord[];
  academicYear: string;
  termName: string;
  userRole: UserRole;
  curriculumScope?: CurriculumScope;
  onSelectExam: (examId: string) => void;
  onAddExam: (exam: ExaminationPeriod) => void;
  onUpdateExam: (exam: ExaminationPeriod) => void;
  onPublishExam?: (examId: string) => void;
  onArchiveOrDeleteExam?: (examId: string, mode: 'archive' | 'restore' | 'delete') => void;
}

export function ExaminationsView({
  exams,
  activeExamId,
  classes,
  marksheets,
  academicYear,
  termName,
  userRole,
  curriculumScope = 'olevel_alevel',
  onSelectExam,
  onAddExam,
  onUpdateExam,
  onPublishExam,
  onArchiveOrDeleteExam,
}: ExaminationsViewProps) {
  const canManage = canApproveOrPublishResults(userRole);
  const allowOlevel = curriculumScope !== 'alevel_only';
  const allowAlevel = curriculumScope !== 'olevel_only';
  const scopedClasses = classes.filter((c) => (c.level === 'olevel' ? allowOlevel : allowAlevel));
  const defaultScope: 'all' | 'olevel' | 'alevel' =
    allowOlevel && allowAlevel ? 'all' : allowOlevel ? 'olevel' : 'alevel';

  const [showNew, setShowNew] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  const [name, setName] = useState('Midterm Assessment');
  const [examType, setExamType] = useState<ExamType>('Midterm');
  const [term, setTerm] = useState(termName);
  const [year, setYear] = useState(academicYear);
  const [levelScope, setLevelScope] = useState<'all' | 'olevel' | 'alevel'>(defaultScope);
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>(
    scopedClasses.map((c) => c.id)
  );
  const [examDate, setExamDate] = useState('2026-11-18');
  const [deadline, setDeadline] = useState('2026-11-28');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!showNew) {
      setSelectedClassIds(
        scopedClasses.filter((c) => levelScope === 'all' || c.level === levelScope).map((c) => c.id)
      );
      setFormError(null);
    }
  }, [showNew, levelScope, scopedClasses]);

  const openCreateForm = () => {
    setFormError(null);
    setSelectedClassIds(
      scopedClasses.filter((c) => levelScope === 'all' || c.level === levelScope).map((c) => c.id)
    );
    setShowNew(true);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Enter an examination name.');
      return;
    }
    if (selectedClassIds.length === 0) {
      setFormError('Select at least one participating class.');
      return;
    }
    setFormError(null);
    const newExam: ExaminationPeriod = {
      id: `exam-${Date.now()}`,
      name: name.trim(),
      examType,
      term: term.trim() || termName,
      academicYear: year.trim() || academicYear,
      levelScope,
      classIds: selectedClassIds,
      examDate,
      submissionDeadline: deadline,
      locked: false,
      published: false,
      createdAt: new Date().toISOString(),
    };
    onAddExam(newExam);
    onSelectExam(newExam.id);
    setShowNew(false);
  };

  const visibleExams = exams.filter((ex) => showArchived || !ex.archived);
  const hasArchivedExams = exams.some((ex) => ex.archived);

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-slate-200 bg-white p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-bold text-slate-900">Examinations</h2>
        </div>
        <div className="w-full sm:w-auto flex flex-wrap items-center justify-between sm:justify-end gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer mr-1">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
            />
            <span>Show Archived</span>
          </label>
          {canManage && (
            <button
              type="button"
              onClick={() => (showNew ? setShowNew(false) : openCreateForm())}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-900 px-3.5 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 text-xs font-medium text-white hover:bg-blue-950 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create Examination</span>
            </button>
          )}
        </div>
      </div>

      {showNew && canManage && (
        <form
          onSubmit={handleCreate}
          className="rounded-lg border border-blue-200 bg-blue-50/40 p-3.5 sm:p-5 space-y-4 text-xs"
        >
          <h3 className="font-display text-sm font-bold text-slate-900">New Examination Period</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Exam Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Assessment Type</label>
              <select
                value={examType}
                onChange={(e) => setExamType(e.target.value as ExamType)}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
              >
                <option value="BOT">Beginning of Term (BOT)</option>
                <option value="Midterm">Midterm Assessment</option>
                <option value="End of Term">End of Term</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Term &amp; Year</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                  className="w-1/2 rounded border border-slate-300 bg-white px-2.5 py-1.5"
                />
                <input
                  type="text"
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  className="w-1/2 rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Level Scope</label>
              <select
                value={levelScope}
                onChange={(e) => {
                  const sc = e.target.value as 'all' | 'olevel' | 'alevel';
                  setLevelScope(sc);
                  setSelectedClassIds(
                    scopedClasses.filter((c) => sc === 'all' || c.level === sc).map((c) => c.id)
                  );
                }}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
              >
                {allowOlevel && allowAlevel && (
                  <option value="all">All Levels (O&apos;Level &amp; A&apos;Level)</option>
                )}
                {allowOlevel && <option value="olevel">O&apos;Level Only</option>}
                {allowAlevel && <option value="alevel">A&apos;Level Only</option>}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Examination Date</label>
              <input
                type="date"
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Submission Deadline</label>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1.5">Participating Classes</label>
            {scopedClasses.length === 0 ? (
              <p className="text-xs text-amber-800 rounded border border-amber-200 bg-amber-50 px-3 py-2">
                No active classes found.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {scopedClasses.map((cls) => (
                  <label
                    key={cls.id}
                    className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1"
                  >
                    <input
                      type="checkbox"
                      checked={selectedClassIds.includes(cls.id)}
                      onChange={(e) =>
                        setSelectedClassIds((prev) =>
                          e.target.checked ? [...prev, cls.id] : prev.filter((x) => x !== cls.id)
                        )
                      }
                    />
                    <span>{cls.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          {formError && (
            <p className="text-xs font-medium text-red-700 rounded border border-red-200 bg-red-50 px-3 py-2">
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className="rounded border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={scopedClasses.length === 0 || selectedClassIds.length === 0}
              className="rounded bg-blue-900 px-4 py-1.5 font-medium text-white disabled:opacity-40"
            >
              Create Examination
            </button>
          </div>
        </form>
      )}

      {visibleExams.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-6 sm:p-10 text-center space-y-3">
          <CalendarClock className="h-8 w-8 text-blue-900 mx-auto" aria-hidden="true" />
          <h3 className="font-display text-base font-bold text-slate-900">
            No Examination Periods Yet
          </h3>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {canManage && !showNew && (
              <button
                type="button"
                onClick={openCreateForm}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-4 py-2 text-xs font-medium text-white hover:bg-blue-950"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Create Examination</span>
              </button>
            )}
            {hasArchivedExams && !showArchived && (
              <button
                type="button"
                onClick={() => setShowArchived(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <span>Show Archived Exams</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleExams.map((ex) => {
            const isActive = ex.id === activeExamId;
            const totalExpected = classes
              .filter((c) => ex.classIds.includes(c.id))
              .reduce((acc, c) => acc + c.subjectIds.length, 0);
            const examSheets = marksheets.filter((m) => m.examId === ex.id);
            const submittedCount = examSheets.filter(
              (m) => m.status === 'submitted' || m.status === 'approved' || m.status === 'published'
            ).length;

            return (
              <div
                key={ex.id}
                className={`rounded-lg border p-3.5 sm:p-5 flex flex-wrap items-center justify-between gap-4 transition-colors ${
                  isActive ? 'border-blue-700 bg-blue-50/30' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <CalendarClock className="h-4 w-4 text-blue-800" />
                    <h3 className="font-display text-base font-bold text-slate-900">{ex.name}</h3>
                    <span className="font-mono text-xs text-slate-500">
                      {ex.term} · {ex.academicYear} · {ex.examType}
                    </span>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        ex.archived
                          ? 'text-slate-500'
                          : !ex.locked && !ex.published
                            ? 'text-emerald-700'
                            : ex.published
                              ? 'text-blue-900'
                              : 'text-amber-800'
                      }`}
                    >
                      {ex.archived
                        ? 'Archived'
                        : !ex.locked && !ex.published
                          ? 'In Progress (Open for Teachers)'
                          : ex.published
                            ? 'Final Results Published'
                            : 'Locked'}
                    </span>
                    {isActive && (
                      <span className="text-xs font-semibold text-blue-800">
                        · Active Workspace Exam
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">
                    Classes:{' '}
                    {ex.classIds
                      .map((id) => classes.find((c) => c.id === id)?.name)
                      .filter(Boolean)
                      .join(', ')}{' '}
                    · Exam Date: <span className="font-mono">{ex.examDate}</span> · Deadline:{' '}
                    <span className="font-mono">{ex.submissionDeadline}</span>
                  </p>
                  <p className="text-xs font-mono tabular-nums text-slate-500">
                    Submission progress: {submittedCount} / {totalExpected} subject marksheets
                    submitted
                  </p>
                </div>

                <div className="w-full sm:w-auto flex flex-wrap items-center gap-2">
                  {!isActive && (
                    <button
                      type="button"
                      onClick={() => onSelectExam(ex.id)}
                      className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      Set Active
                    </button>
                  )}

                  {canManage && (
                    <>
                      {ex.locked || ex.published ? (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateExam({
                              ...ex,
                              locked: false,
                              published: false,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-900 hover:bg-emerald-100 whitespace-nowrap"
                        >
                          <Unlock className="h-3.5 w-3.5" />
                          <span>Reopen as In Progress</span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onUpdateExam({ ...ex, locked: true })}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                          >
                            <Lock className="h-3.5 w-3.5" />
                            <span>Lock Entry</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              onPublishExam
                                ? onPublishExam(ex.id)
                                : onUpdateExam({
                                    ...ex,
                                    published: true,
                                    locked: true,
                                  })
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-900 hover:bg-blue-100 whitespace-nowrap"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Publish Final Results</span>
                          </button>
                        </>
                      )}

                      {onArchiveOrDeleteExam && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              onArchiveOrDeleteExam(ex.id, ex.archived ? 'restore' : 'archive')
                            }
                            title={ex.archived ? 'Restore examination' : 'Archive examination'}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            {ex.archived ? (
                              <>
                                <ArchiveRestore className="h-3.5 w-3.5 text-emerald-700" />
                                <span>Restore</span>
                              </>
                            ) : (
                              <>
                                <Archive className="h-3.5 w-3.5 text-amber-700" />
                                <span>Archive</span>
                              </>
                            )}
                          </button>
                          {!ex.published && !ex.locked && examSheets.length === 0 && (
                            <button
                              type="button"
                              onClick={() => onArchiveOrDeleteExam(ex.id, 'delete')}
                              title="Delete empty examination"
                              className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
