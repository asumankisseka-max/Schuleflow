import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckSquare, Download, Palette, Printer, RefreshCw, Search, Square } from 'lucide-react';
import { useSchoolContext } from '../context/SchoolContext';
import type {
  IdCardDesignConfig,
  PublicSchoolBranding,
  StudentIdCardRecord,
  WorkspaceTab,
} from '../types';
import { downloadStudentIdCardsPdf } from '../utils/idCardPdf';
import { StudentIdCardPreview } from './StudentIdCardPreview';

interface Props {
  onNavigateTab?: (tab: WorkspaceTab) => void;
}

export function StudentIdCardsView({ onNavigateTab }: Props) {
  const { db, tenantApi, activeSchool } = useSchoolContext();
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedStream, setSelectedStream] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [cards, setCards] = useState<StudentIdCardRecord[]>([]);
  const [design, setDesign] = useState<IdCardDesignConfig | null>(null);
  const [schoolInfo, setSchoolInfo] = useState<
    (PublicSchoolBranding & { address?: string; phone?: string; academicYear?: string }) | null
  >(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const classes = useMemo(() => (db?.classes ?? []).filter((c) => !c.archived), [db?.classes]);

  const streams = useMemo(
    () => Array.from(new Set(classes.map((c) => (c.stream || '').trim()).filter(Boolean))).sort(),
    [classes]
  );

  const loadCards = useCallback(
    async (recordAudit = false) => {
      if (!tenantApi) return;
      setLoading(true);
      setStatusMessage(null);
      try {
        const res = await tenantApi.prepareIdCards({
          ...(selectedClassId ? { classId: selectedClassId } : {}),
          ...(selectedStream ? { stream: selectedStream } : {}),
          ...(recordAudit ? { recordAudit: true } : {}),
        });
        setCards(res.cards);
        setDesign(res.design);
        setSchoolInfo(res.school);
        setSelectedIds(new Set());
      } catch (err) {
        setStatusMessage({
          type: 'err',
          text: err instanceof Error ? err.message : 'Failed to prepare student ID cards.',
        });
      } finally {
        setLoading(false);
      }
    },
    [tenantApi, selectedClassId, selectedStream]
  );

  useEffect(() => {
    void loadCards(false);
  }, [loadCards]);

  const filteredCards = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return cards;
    return cards.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.admissionNo.toLowerCase().includes(q) ||
        c.className.toLowerCase().includes(q)
    );
  }, [cards, searchTerm]);

  const selectedCards = useMemo(() => {
    if (selectedIds.size === 0) return filteredCards;
    return filteredCards.filter((c) => selectedIds.has(c.studentId));
  }, [filteredCards, selectedIds]);

  const toggleSelect = (studentId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filteredCards.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredCards.map((c) => c.studentId)));
    }
  };

  const handleDownloadPdf = async (targetCards: StudentIdCardRecord[], label: string) => {
    if (!design || !schoolInfo || targetCards.length === 0) return;
    setExportingPdf(true);
    setStatusMessage(null);
    try {
      await tenantApi?.prepareIdCards({
        studentIds: targetCards.map((c) => c.studentId),
        recordAudit: true,
      });
      await downloadStudentIdCardsPdf({
        cards: targetCards,
        design,
        school: schoolInfo,
        fileName: `${activeSchool?.schoolCode || 'School'}_ID_Cards_${label}.pdf`,
      });
      setStatusMessage({
        type: 'ok',
        text: `Downloaded PDF for ${targetCards.length} student ID card(s).`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'PDF generation failed.',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleReplaceLostCard = async (card: StudentIdCardRecord) => {
    if (!tenantApi) return;
    setReplacingId(card.studentId);
    setStatusMessage(null);
    try {
      await tenantApi.revokeAndReplaceStudentQr(
        card.studentId,
        'Lost or damaged Student ID card replaced from ID Cards panel'
      );
      await loadCards(false);
      setStatusMessage({
        type: 'ok',
        text: `Issued replacement QR code for ${card.fullName} and revoked the previous ID card QR.`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to replace ID card QR.',
      });
    } finally {
      setReplacingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Student ID Cards</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('id-card-design')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Palette className="h-4 w-4" />
              Design Settings
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            disabled={selectedCards.length === 0}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Printer className="h-4 w-4" />
            Print Cards
          </button>
          <button
            type="button"
            onClick={() =>
              void handleDownloadPdf(
                selectedCards,
                selectedIds.size > 0
                  ? 'Selected'
                  : selectedClassId
                    ? classes.find((c) => c.id === selectedClassId)?.name || 'Class'
                    : 'All'
              )
            }
            disabled={exportingPdf || selectedCards.length === 0}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-school-primary px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-school-primary-hover disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            {exportingPdf
              ? 'Generating PDF…'
              : selectedIds.size > 0
                ? `Download ${selectedIds.size} Selected PDF`
                : `Download Bulk PDF (${filteredCards.length})`}
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            statusMessage.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* Filter Bar */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search student name or admission number…"
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs focus:border-slate-900 focus:outline-none"
          />
        </div>

        <select
          value={selectedClassId}
          onChange={(e) => setSelectedClassId(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-slate-900 focus:outline-none"
        >
          <option value="">All Classes</option>
          {classes.map((cls) => (
            <option key={cls.id} value={cls.id}>
              {cls.name}
            </option>
          ))}
        </select>

        <select
          value={selectedStream}
          onChange={(e) => setSelectedStream(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-slate-900 focus:outline-none"
        >
          <option value="">All Streams</option>
          {streams.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>

      {/* Bulk selection bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <button
          type="button"
          onClick={toggleSelectAll}
          className="inline-flex items-center gap-1.5 font-medium text-slate-700 hover:text-slate-900"
        >
          {selectedIds.size > 0 && selectedIds.size === filteredCards.length ? (
            <CheckSquare className="h-4 w-4 text-school-primary" />
          ) : (
            <Square className="h-4 w-4 text-slate-400" />
          )}
          {selectedIds.size > 0
            ? `${selectedIds.size} of ${filteredCards.length} selected`
            : `Select cards (${filteredCards.length} ready)`}
        </button>
        <span className="font-mono tabular-nums text-[11px] text-slate-500">
          Template: {design?.templateId ?? 'classic_crest'} · School: {activeSchool?.schoolCode}
        </span>
      </div>

      {loading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white p-12 text-sm text-slate-500">
          <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Preparing student ID cards…
        </div>
      ) : filteredCards.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
          No active students match your current filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredCards.map((card) => {
            const isSelected = selectedIds.has(card.studentId);
            return (
              <div
                key={card.studentId}
                className={`rounded-xl border bg-white p-4 transition-all ${
                  isSelected ? 'border-slate-900 ring-1 ring-slate-900' : 'border-slate-200'
                }`}
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => toggleSelect(card.studentId)}
                    className="inline-flex items-center gap-2 text-left text-xs font-semibold text-slate-800"
                  >
                    {isSelected ? (
                      <CheckSquare className="h-4 w-4 text-school-primary" />
                    ) : (
                      <Square className="h-4 w-4 text-slate-400" />
                    )}
                    <span className="truncate">{card.fullName}</span>
                  </button>
                  <span className="font-mono text-[11px] tabular-nums text-slate-500">
                    QR {card.qrTokenHint}
                  </span>
                </div>

                {design && schoolInfo && (
                  <StudentIdCardPreview card={card} design={design} school={schoolInfo} />
                )}

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => void handleDownloadPdf([card], card.admissionNo)}
                    disabled={exportingPdf}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Single PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReplaceLostCard(card)}
                    disabled={replacingId === card.studentId}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${
                        replacingId === card.studentId ? 'animate-spin' : ''
                      }`}
                    />
                    Replace Lost Card
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
