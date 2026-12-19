export interface OfflineRosterEntry {
  studentId: string;
  fullName: string;
  admissionNo: string;
  classId: string;
  tokenHash: string | null;
}

export interface QueuedAttendanceScan {
  idempotencyKey: string;
  schoolId: string;
  tokenHash?: string;
  studentId?: string;
  studentName?: string;
  date: string;
  period: string;
  status?: 'present' | 'late' | 'absent' | 'excused';
  source: 'qr' | 'offline_sync';
  recordedAt: string;
}

const QUEUE_PREFIX = 'sf_att_queue_';
const ROSTER_PREFIX = 'sf_att_roster_';

export async function sha256HexBrowser(input: string): Promise<string> {
  const buf = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function extractTokenFromScanUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const u = new URL(trimmed);
      return (u.searchParams.get('student_qr') || u.searchParams.get('token') || trimmed).trim();
    }
  } catch {
    // plain token
  }
  return trimmed;
}

export function saveOfflineRosterCache(schoolId: string, entries: OfflineRosterEntry[]): void {
  try {
    // Store minimal data only: id, name, adm no, classId, hashed QR token (no raw tokens, no photos, no phones)
    const minimal = entries.map((e) => ({
      studentId: e.studentId,
      fullName: e.fullName,
      admissionNo: e.admissionNo,
      classId: e.classId,
      tokenHash: e.tokenHash,
    }));
    localStorage.setItem(`${ROSTER_PREFIX}${schoolId}`, JSON.stringify(minimal));
  } catch {
    // ignore storage quota errors on low-end devices
  }
}

export function loadOfflineRosterCache(schoolId: string): OfflineRosterEntry[] {
  try {
    const raw = localStorage.getItem(`${ROSTER_PREFIX}${schoolId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineRosterEntry[]) : [];
  } catch {
    return [];
  }
}

export function loadQueuedAttendanceScans(schoolId: string): QueuedAttendanceScan[] {
  try {
    const raw = localStorage.getItem(`${QUEUE_PREFIX}${schoolId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedAttendanceScan[]) : [];
  } catch {
    return [];
  }
}

export function saveQueuedAttendanceScans(schoolId: string, queue: QueuedAttendanceScan[]): void {
  try {
    localStorage.setItem(`${QUEUE_PREFIX}${schoolId}`, JSON.stringify(queue));
  } catch {
    // ignore storage errors
  }
}

export function enqueueAttendanceScan(scan: QueuedAttendanceScan): QueuedAttendanceScan[] {
  const current = loadQueuedAttendanceScans(scan.schoolId);
  const exists = current.some((q) => q.idempotencyKey === scan.idempotencyKey);
  const next = exists ? current : [...current, scan];
  saveQueuedAttendanceScans(scan.schoolId, next);
  return next;
}

export function clearAttendanceOfflineCache(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith(QUEUE_PREFIX) || k.startsWith(ROSTER_PREFIX))) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }
  } catch {
    // ignore
  }
}
