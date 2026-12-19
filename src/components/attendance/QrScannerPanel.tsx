import { useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, CameraOff, CheckCircle2, CloudUpload, RefreshCw, UserCheck, WifiOff } from 'lucide-react';
import {
  enqueueAttendanceScan,
  extractTokenFromScanUrl,
  loadOfflineRosterCache,
  loadQueuedAttendanceScans,
  saveOfflineRosterCache,
  saveQueuedAttendanceScans,
  sha256HexBrowser,
  type OfflineRosterEntry,
  type QueuedAttendanceScan,
} from '../../lib/attendanceOffline';
import { apiFetch } from '../../utils/apiClient';

interface QrScannerPanelProps {
  schoolId: string;
  date: string;
  period: string;
  isOnline: boolean;
}

interface ScanFeedback {
  tone: 'ok' | 'warn' | 'err';
  text: string;
}

export function QrScannerPanel({ schoolId, date, period, isOnline }: QrScannerPanelProps) {
  const scannerId = 'sf-attendance-qr-reader';
  const html5Ref = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ token: string; ts: number }>({ token: '', ts: 0 });
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<ScanFeedback | null>(null);
  const [recentScans, setRecentScans] = useState<Array<{ name: string; status: string; time: string }>>([]);
  const [queue, setQueue] = useState<QueuedAttendanceScan[]>(() => loadQueuedAttendanceScans(schoolId));
  const [syncing, setSyncing] = useState(false);
  const [manualQuery, setManualQuery] = useState('');
  const [roster, setRoster] = useState<OfflineRosterEntry[]>(() => loadOfflineRosterCache(schoolId));

  const refreshOfflineRoster = useCallback(async () => {
    if (!isOnline) return;
    try {
      const res = await apiFetch<{ roster: OfflineRosterEntry[] }>(
        `/api/v1/schools/${encodeURIComponent(schoolId)}/attendance/offline-roster`
      );
      if (Array.isArray(res.roster)) {
        saveOfflineRosterCache(schoolId, res.roster);
        setRoster(res.roster);
      }
    } catch {
      // Keep previously cached roster
    }
  }, [schoolId, isOnline]);

  useEffect(() => {
    void refreshOfflineRoster();
  }, [refreshOfflineRoster]);

  const stopCamera = useCallback(async () => {
    if (html5Ref.current) {
      try {
        if (html5Ref.current.isScanning) {
          await html5Ref.current.stop();
        }
        html5Ref.current.clear();
      } catch {
        // Ignore stop errors
      }
      html5Ref.current = null;
    }
    setScanning(false);
  }, []);

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, [stopCamera]);

  const recordDecodedQr = useCallback(
    async (decodedText: string) => {
      const token = extractTokenFromScanUrl(decodedText);
      if (!token) return;

      const now = Date.now();
      if (lastScanRef.current.token === token && now - lastScanRef.current.ts < 3500) {
        return;
      }
      lastScanRef.current = { token, ts: now };

      const idempotencyKey = `${schoolId}:${date}:${period || 'daily'}:${await sha256HexBrowser(token).then((h) => h.slice(0, 16))}`;
      const recordedAt = new Date().toISOString();

      if (isOnline) {
        try {
          const res = await apiFetch<{
            duplicate?: boolean;
            studentName?: string;
            record?: { status?: string };
          }>(`/api/v1/schools/${encodeURIComponent(schoolId)}/attendance/scan`, {
            method: 'POST',
            body: JSON.stringify({
              rawQr: decodedText,
              date,
              period: period || undefined,
              source: 'qr',
              idempotencyKey,
              recordedAt,
            }),
          });
          const label = res.studentName || 'Student';
          const status = res.record?.status || 'present';
          setFeedback({
            tone: res.duplicate ? 'warn' : 'ok',
            text: res.duplicate
              ? `${label} was already checked in (${status}).`
              : `${label} marked ${status.toUpperCase()}.`,
          });
          setRecentScans((prev) => [
            { name: label, status, time: new Date().toLocaleTimeString('en-UG', { hour: '2-digit', minute: '2-digit' }) },
            ...prev.slice(0, 14),
          ]);
          return;
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Scan failed.';
          if (!/network|fetch|offline/i.test(msg)) {
            setFeedback({ tone: 'err', text: msg });
            return;
          }
        }
      }

      // Offline fallback: hash QR token and match against minimal cached roster
      const tokenHash = await sha256HexBrowser(token);
      const cached = loadOfflineRosterCache(schoolId).find((r) => r.tokenHash === tokenHash);
      const queued = enqueueAttendanceScan({
        idempotencyKey,
        schoolId,
        tokenHash,
        studentId: cached?.studentId,
        studentName: cached?.fullName,
        date,
        period: period || '',
        source: 'offline_sync',
        recordedAt,
      });
      setQueue(queued);
      setFeedback({
        tone: 'warn',
        text: cached
          ? `Offline: queued ${cached.fullName} for sync.`
          : 'Offline: scan queued and will verify when back online.',
      });
    },
    [schoolId, date, period, isOnline]
  );

  const startCamera = async () => {
    setCameraError(null);
    setFeedback(null);
    try {
      await stopCamera();
      const instance = new Html5Qrcode(scannerId);
      html5Ref.current = instance;
      await instance.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decoded) => {
          void recordDecodedQr(decoded);
        },
        () => {
          // Ignore per-frame decode misses
        }
      );
      setScanning(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not open camera.';
      setCameraError(
        /permission|denied|notallowed/i.test(msg)
          ? 'Camera access was blocked. Allow camera permission in your browser settings or use the manual check-in list below.'
          : `${msg} You can still mark learners manually below.`
      );
      setScanning(false);
    }
  };

  const handleManualMark = async (entry: OfflineRosterEntry) => {
    const idempotencyKey = `${schoolId}:${date}:${period || 'daily'}:${entry.studentId}`;
    const recordedAt = new Date().toISOString();
    if (isOnline) {
      try {
        const res = await apiFetch<{ duplicate?: boolean; record?: { status?: string } }>(
          `/api/v1/schools/${encodeURIComponent(schoolId)}/attendance/scan`,
          {
            method: 'POST',
            body: JSON.stringify({
              studentId: entry.studentId,
              date,
              period: period || undefined,
              source: 'manual',
              idempotencyKey,
              recordedAt,
            }),
          }
        );
        const st = res.record?.status || 'present';
        setFeedback({
          tone: res.duplicate ? 'warn' : 'ok',
          text: `${entry.fullName} marked ${st.toUpperCase()}.`,
        });
        setRecentScans((prev) => [
          {
            name: entry.fullName,
            status: st,
            time: new Date().toLocaleTimeString('en-UG', { hour: '2-digit', minute: '2-digit' }),
          },
          ...prev.slice(0, 14),
        ]);
        return;
      } catch (err) {
        setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Check-in failed.' });
        return;
      }
    }

    const nextQueue = enqueueAttendanceScan({
      idempotencyKey,
      schoolId,
      studentId: entry.studentId,
      studentName: entry.fullName,
      date,
      period: period || '',
      source: 'offline_sync',
      recordedAt,
    });
    setQueue(nextQueue);
    setFeedback({ tone: 'warn', text: `Offline: queued ${entry.fullName} for sync.` });
  };

  const handleSyncQueue = async () => {
    if (!isOnline || queue.length === 0) return;
    setSyncing(true);
    const remaining: QueuedAttendanceScan[] = [];
    let synced = 0;
    for (const item of queue) {
      try {
        await apiFetch(`/api/v1/schools/${encodeURIComponent(schoolId)}/attendance/scan`, {
          method: 'POST',
          body: JSON.stringify({
            tokenHash: item.tokenHash,
            studentId: item.studentId,
            date: item.date,
            period: item.period || undefined,
            source: 'offline_sync',
            idempotencyKey: item.idempotencyKey,
            recordedAt: item.recordedAt,
          }),
        });
        synced++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (/network|fetch|offline/i.test(msg)) {
          remaining.push(item);
        }
      }
    }
    saveQueuedAttendanceScans(schoolId, remaining);
    setQueue(remaining);
    setSyncing(false);
    setFeedback({
      tone: remaining.length === 0 ? 'ok' : 'warn',
      text: `Synced ${synced} scan(s).${remaining.length > 0 ? ` ${remaining.length} still pending.` : ''}`,
    });
  };

  const matchingManual = manualQuery.trim().length >= 2
    ? roster
        .filter((r) => {
          const q = manualQuery.trim().toLowerCase();
          return (
            r.fullName.toLowerCase().includes(q) || r.admissionNo.toLowerCase().includes(q)
          );
        })
        .slice(0, 8)
    : [];

  return (
    <div className="space-y-4">
      {!isOnline && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          <WifiOff className="h-4 w-4 shrink-0" />
          <span>Offline mode active. Scans are saved on this phone until internet returns.</span>
        </div>
      )}

      {queue.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-950">
          <span className="font-medium tabular-nums">
            {queue.length} offline scan(s) waiting to sync.
          </span>
          <button
            type="button"
            disabled={!isOnline || syncing}
            onClick={() => void handleSyncQueue()}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-3.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            <CloudUpload className={`h-3.5 w-3.5 ${syncing ? 'animate-pulse' : ''}`} />
            {syncing ? 'Syncing...' : 'Sync Now'}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Scan Student ID QR</h3>
              <p className="text-xs text-slate-500">
                Hold the student ID card steady inside the camera box.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void refreshOfflineRoster()}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
              title="Update offline roster cache"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Cache ({roster.length})
            </button>
          </div>

          <div
            id={scannerId}
            className="w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-950 min-h-[240px]"
          />

          <div className="flex flex-wrap gap-2">
            {!scanning ? (
              <button
                type="button"
                onClick={() => void startCamera()}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-md bg-blue-900 px-4 text-sm font-semibold text-white hover:bg-blue-800"
              >
                <Camera className="h-4 w-4" />
                Start Camera
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void stopCamera()}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
              >
                <CameraOff className="h-4 w-4" />
                Stop Camera
              </button>
            )}
          </div>

          {cameraError && (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              {cameraError}
            </div>
          )}

          {feedback && (
            <div
              className={`flex items-center gap-2 rounded-md border px-3 py-2.5 text-xs font-medium ${
                feedback.tone === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : feedback.tone === 'warn'
                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                    : 'border-red-200 bg-red-50 text-red-900'
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{feedback.text}</span>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Manual Quick Check-In</h3>
              <p className="text-xs text-slate-500">
                Fallback when a card is missing or camera cannot scan.
              </p>
            </div>
            <input
              type="text"
              value={manualQuery}
              onChange={(e) => setManualQuery(e.target.value)}
              placeholder="Search student name or admission no..."
              className="w-full min-h-[44px] rounded-md border border-slate-300 px-3 text-sm text-slate-900"
            />
            {matchingManual.length > 0 && (
              <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
                {matchingManual.map((entry) => (
                  <div
                    key={entry.studentId}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{entry.fullName}</p>
                      <p className="font-mono text-[11px] text-slate-500">{entry.admissionNo}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleManualMark(entry)}
                      className="min-h-[40px] shrink-0 inline-flex items-center gap-1 rounded-md bg-blue-900 px-3 text-xs font-semibold text-white hover:bg-blue-800"
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      Mark
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-900">Recent Scans (This Session)</h3>
            {recentScans.length === 0 ? (
              <p className="text-xs text-slate-500">No students scanned yet in this session.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-xs">
                {recentScans.map((s, idx) => (
                  <li key={`${s.name}-${idx}`} className="flex items-center justify-between py-2">
                    <span className="font-medium text-slate-900">{s.name}</span>
                    <span className="font-mono tabular-nums text-slate-600">
                      {s.status.toUpperCase()} · {s.time}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
