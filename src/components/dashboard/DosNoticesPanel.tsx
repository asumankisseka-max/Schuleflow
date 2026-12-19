import {
  ArrowRight,
  BellRing,
  CheckCircle2,
  Clock,
  ShieldAlert,
  Unlock,
  XCircle,
} from 'lucide-react';
import type {
  AssessmentComponent,
  MarksheetCorrectionRequest,
  StreamClass,
  SubjectDefinition,
  WorkspaceTab,
} from '../../types';
import { getScopeLabel, type ExpectedMarksheetItem } from './dashboardHelpers';

interface DosNoticesPanelProps {
  correctionNotifications: MarksheetCorrectionRequest[];
  pendingCorrectionRequests: MarksheetCorrectionRequest[];
  dosMissingMarkAlerts: ExpectedMarksheetItem[];
  classMap: Map<string, StreamClass>;
  subjectMap: Map<string, SubjectDefinition>;
  busyRequestId: string | null;
  hasAcknowledgeHandler: boolean;
  onNavigate: (tab: WorkspaceTab) => void;
  onSelectClassAndNavigate: (
    classId: string,
    tab: WorkspaceTab,
    subjectId?: string,
    assessment?: AssessmentComponent,
    examId?: string
  ) => void;
  onApproveClick: (requestId: string) => void;
  onRejectClick: (requestId: string) => void;
  onAcknowledgeClick: (requestId: string) => void;
}

export function DosNoticesPanel({
  correctionNotifications,
  pendingCorrectionRequests,
  dosMissingMarkAlerts,
  classMap,
  subjectMap,
  busyRequestId,
  hasAcknowledgeHandler,
  onNavigate,
  onSelectClassAndNavigate,
  onApproveClick,
  onRejectClick,
  onAcknowledgeClick,
}: DosNoticesPanelProps) {
  return (
    <>
      {correctionNotifications.length > 0 && (
        <section className="rounded-lg border border-blue-200 bg-blue-50/70 p-3.5 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-blue-950">
              <BellRing className="h-4 w-4 text-blue-800 shrink-0" aria-hidden="true" />
              <h3 className="font-display text-base font-bold">
                Submission &amp; Correction Notifications ({correctionNotifications.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('marksheets')}
              className="text-xs font-semibold text-blue-900 hover:underline whitespace-nowrap"
            >
              Open Submissions
            </button>
          </div>

          <div className="divide-y divide-blue-100 border border-blue-200 rounded-md bg-white overflow-hidden">
            {correctionNotifications.map((notif) => {
              const clsName = classMap.get(notif.classId)?.name ?? notif.classId;
              const subName = subjectMap.get(notif.subjectId)?.name ?? notif.subjectId;
              const isBusy = busyRequestId === notif.id;
              return (
                <div
                  key={notif.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                >
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">
                        {notif.requestedByName}
                        {notif.requestedByStaffId ? ` (${notif.requestedByStaffId})` : ''}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="font-semibold text-blue-900">
                        {clsName} · {subName}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-600">{getScopeLabel(notif.assessmentScope)}</span>
                    </div>
                    <p className="text-slate-700">{notif.reason}</p>
                    <p className="text-[11px] font-mono text-slate-400">
                      {notif.reason.toLowerCase().includes('correction')
                        ? 'Corrected'
                        : 'Submitted'}{' '}
                      {new Date(notif.createdAt).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onSelectClassAndNavigate(notif.classId, 'marksheets', notif.subjectId)
                      }
                      className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Inspect
                    </button>
                    {hasAcknowledgeHandler && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onAcknowledgeClick(notif.id)}
                        className="inline-flex items-center gap-1 rounded-md bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-950 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isBusy ? 'Saving...' : 'Mark Seen'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {pendingCorrectionRequests.length > 0 && (
        <section className="rounded-lg border border-slate-200 bg-white p-3.5 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <Clock className="h-5 w-5 text-blue-900 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Closed-Window Unlock Requests ({pendingCorrectionRequests.length} pending)
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('marksheets')}
              className="text-xs font-semibold text-blue-800 hover:underline whitespace-nowrap"
            >
              Open Review Queue
            </button>
          </div>

          <div className="divide-y divide-slate-200 border border-slate-200 rounded-md overflow-hidden">
            {pendingCorrectionRequests.map((req) => {
              const clsName = classMap.get(req.classId)?.name ?? req.classId;
              const subName = subjectMap.get(req.subjectId)?.name ?? req.subjectId;
              const isBusy = busyRequestId === req.id;
              return (
                <div
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-4 bg-white px-4 py-3 text-xs"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">
                        {req.requestedByName}
                        {req.requestedByStaffId ? ` (${req.requestedByStaffId})` : ''}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="font-semibold text-blue-900">
                        {clsName} · {subName}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-600">{getScopeLabel(req.assessmentScope)}</span>
                    </div>
                    <p className="text-slate-700">Reason: &ldquo;{req.reason}&rdquo;</p>
                    <p className="text-[11px] font-mono text-slate-400">
                      Requested {new Date(req.createdAt).toLocaleString()}
                    </p>
                  </div>

                  <div className="w-full sm:w-auto flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onRejectClick(req.id)}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                    >
                      <XCircle className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
                      <span>Decline</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onApproveClick(req.id)}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isBusy ? 'Approving...' : 'Approve & Unlock'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {dosMissingMarkAlerts.length > 0 && (
        <section className="rounded-lg border border-amber-300 bg-amber-50/50 p-3.5 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h3 className="font-display text-base font-bold text-amber-950">
                  Missing Marks ({dosMissingMarkAlerts.length} subject
                  {dosMissingMarkAlerts.length === 1 ? '' : 's'})
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('marksheets')}
              className="text-xs font-semibold text-amber-950 hover:underline whitespace-nowrap"
            >
              Inspect All in Queue
            </button>
          </div>

          <div className="divide-y divide-amber-200 border border-amber-200 rounded-md bg-white overflow-hidden">
            {dosMissingMarkAlerts.slice(0, 8).map((item) => {
              const previewNames = item.missingBreakdown.missingStudentNames.slice(0, 3).join(', ');
              const extraCount = Math.max(0, item.missingBreakdown.missingStudentNames.length - 3);
              return (
                <div
                  key={`${item.classId}-${item.subjectId}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs"
                >
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">
                        {item.className} · {item.subjectName}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-600">{item.teacherName}</span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono text-[11px] font-semibold text-amber-800">
                        {item.missingBreakdown.summaryText ||
                          `${item.missingBreakdown.missingStudentsCount} missing`}
                      </span>
                    </div>
                    {previewNames && (
                      <p className="text-[11px] text-slate-500">
                        Missing: {previewNames}
                        {extraCount > 0 ? ` +${extraCount} more` : ''} · Sheet status:{' '}
                        <strong className="uppercase text-slate-700">
                          {item.status === 'missing_sheet' ? 'Not Started' : item.status}
                        </strong>
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onSelectClassAndNavigate(item.classId, 'marksheets', item.subjectId)
                    }
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <span>Inspect</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}
