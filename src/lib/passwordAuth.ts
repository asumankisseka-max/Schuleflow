import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  scrypt as nodeScrypt,
  timingSafeEqual,
  type ScryptOptions,
} from 'node:crypto';
import { eq, lte } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { consumedRecoveryJtis } from '../db/schema.ts';
import type { GlobalRole, UserRole } from '../types.ts';

const TOKEN_PREFIX = 'sf_sess.';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const HKDF_SALT = Buffer.from('schuleflow-hkdf-salt-v2', 'utf8');
export const HKDF_INFO_SESSION = 'schuleflow:session-signing:v1';
export const HKDF_INFO_RECOVERY_REPORT = 'schuleflow:recovery-report-tokens:v1';
export const HKDF_INFO_ENVELOPE = 'schuleflow:aes-envelope:v1';

const SCRYPT_CURRENT_N = 32768;
const SCRYPT_CURRENT_R = 8;
const SCRYPT_CURRENT_P = 1;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;

export interface LocalSessionPayload {
  userId?: number;
  uid: string;
  staffId?: string;
  email: string;
  name: string;
  globalRole: GlobalRole;
  accountType?: 'staff' | 'super_admin' | 'parent';
  schoolId: string | null;
  role: UserRole;
  schoolRole: UserRole;
  iat?: number;
  exp: number;
}

let runtimeDbSecret: string | null = null;
let runtimeDbSecretOverridesShortEnv = false;
let ephemeralFallbackSecret: string | null = null;
let warnedFallbackSecret = false;

export function isProductionRuntime(): boolean {
  return process.env.NODE_ENV === 'production' && process.env.TEST_MODE !== 'true';
}

export function isManagedCloudRunRuntime(): boolean {
  const sqlHost = process.env.SQL_HOST?.trim() ?? '';
  return Boolean(
    process.env.K_SERVICE?.trim() &&
    (sqlHost.startsWith('/app/cloudsql/') || sqlHost.startsWith('/cloudsql/'))
  );
}

export function setRuntimeSessionSecret(
  secret: string,
  options?: { hardenedFromShortEnv?: boolean }
): void {
  const trimmed = secret.trim();
  if (isProductionRuntime()) {
    if (isManagedCloudRunRuntime() && trimmed.length >= 32) {
      runtimeDbSecret = trimmed;
      runtimeDbSecretOverridesShortEnv = Boolean(options?.hardenedFromShortEnv);
    }
    return;
  }
  if (trimmed.length >= 16) {
    runtimeDbSecret = trimmed;
    runtimeDbSecretOverridesShortEnv = Boolean(options?.hardenedFromShortEnv);
  }
}

export function clearRuntimeSessionSecret(): void {
  runtimeDbSecret = null;
  runtimeDbSecretOverridesShortEnv = false;
}

export function assertProductionSecrets(): void {
  if (!isProductionRuntime()) return;

  const configured = process.env.SESSION_SECRET?.trim() ?? '';
  const hasHardenedCloudRunSecret =
    isManagedCloudRunRuntime() &&
    Boolean(runtimeDbSecret && runtimeDbSecret.length >= 32) &&
    runtimeDbSecretOverridesShortEnv;

  if (configured.length > 0 && configured.length < 32 && !hasHardenedCloudRunSecret) {
    throw new Error(
      'FATAL: SESSION_SECRET must be set and at least 32 characters long in production.'
    );
  }

  const previous = process.env.SESSION_SECRET_PREVIOUS?.trim();
  if (previous && previous.length < 32 && !isManagedCloudRunRuntime()) {
    throw new Error(
      'FATAL: SESSION_SECRET_PREVIOUS must be at least 32 characters long when configured.'
    );
  }

  if (configured.length >= 32) {
    return;
  }

  if (isManagedCloudRunRuntime() && runtimeDbSecret && runtimeDbSecret.length >= 32) {
    return;
  }

  throw new Error(
    'FATAL: SESSION_SECRET must be set and at least 32 characters long in production.'
  );
}

function getCurrentMasterSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim() ?? '';

  if (isProductionRuntime()) {
    assertProductionSecrets();
    if (configured.length >= 32) {
      return configured;
    }
    if (isManagedCloudRunRuntime() && runtimeDbSecret && runtimeDbSecret.length >= 32) {
      return runtimeDbSecret;
    }
    throw new Error(
      'FATAL: SESSION_SECRET must be set and at least 32 characters long in production.'
    );
  }

  if (configured.length >= 16) {
    return configured;
  }

  if (runtimeDbSecret && runtimeDbSecret.length >= 16) {
    return runtimeDbSecret;
  }

  if (!warnedFallbackSecret) {
    warnedFallbackSecret = true;
    console.warn(
      'Warning: SESSION_SECRET is not set in dev mode; using process-local CSPRNG session secret.'
    );
  }

  if (!ephemeralFallbackSecret) {
    ephemeralFallbackSecret = randomBytes(48).toString('hex');
  }
  return ephemeralFallbackSecret;
}

function getVerificationMasterSecrets(): string[] {
  const current = getCurrentMasterSecret();
  const previous = process.env.SESSION_SECRET_PREVIOUS?.trim() ?? '';
  const minLen = isProductionRuntime() ? 32 : 16;
  if (previous && previous.length >= minLen && previous !== current) {
    return [current, previous];
  }
  return [current];
}

const hkdfCache = new Map<string, Buffer>();

export function derivePurposeKey(masterSecret: string, infoLabel: string): Buffer {
  const cacheKey = `${infoLabel}:${createHash('sha256').update(masterSecret).digest('hex')}`;
  const cached = hkdfCache.get(cacheKey);
  if (cached) return cached;

  const derived = Buffer.from(
    hkdfSync(
      'sha256',
      Buffer.from(masterSecret, 'utf8'),
      HKDF_SALT,
      Buffer.from(infoLabel, 'utf8'),
      32
    )
  );
  if (hkdfCache.size > 64) {
    hkdfCache.clear();
  }
  hkdfCache.set(cacheKey, derived);
  return derived;
}

function scryptAsync(
  password: string,
  salt: string,
  keylen: number,
  options: ScryptOptions = {}
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    nodeScrypt(password, salt, keylen, options, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

export function validatePasswordStrength(password: string): string | null {
  const trimmed = password.trim();
  if (trimmed.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (!/[A-Za-z]/.test(trimmed) || !/[0-9]/.test(trimmed)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt, 64, {
    N: SCRYPT_CURRENT_N,
    r: SCRYPT_CURRENT_R,
    p: SCRYPT_CURRENT_P,
    maxmem: SCRYPT_MAXMEM,
  });
  return `scrypt$v2$${SCRYPT_CURRENT_N}$${SCRYPT_CURRENT_R}$${SCRYPT_CURRENT_P}$${salt}$${derived.toString('hex')}`;
}

export function needsPasswordRehash(storedHash: string | null | undefined): boolean {
  if (!storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length === 3 && parts[0] === 'scrypt') {
    return true;
  }
  if (parts.length === 7 && parts[0] === 'scrypt' && parts[1] === 'v2') {
    const n = Number(parts[2]);
    const r = Number(parts[3]);
    const p = Number(parts[4]);
    return (
      !Number.isFinite(n) || n < SCRYPT_CURRENT_N || r < SCRYPT_CURRENT_R || p < SCRYPT_CURRENT_P
    );
  }
  return true;
}

export async function verifyPassword(
  password: string,
  storedHash: string | null | undefined
): Promise<boolean> {
  if (!storedHash || !password) return false;
  const parts = storedHash.split('$');

  try {
    // Current format: scrypt$v2$N$r$p$salt$hexHash
    if (parts.length === 7 && parts[0] === 'scrypt' && parts[1] === 'v2') {
      const n = Number(parts[2]);
      const r = Number(parts[3]);
      const p = Number(parts[4]);
      const salt = parts[5];
      const hexHash = parts[6];
      if (!salt || !hexHash || !Number.isFinite(n) || !Number.isFinite(r) || !Number.isFinite(p)) {
        return false;
      }
      const expected = Buffer.from(hexHash, 'hex');
      const derived = await scryptAsync(password, salt, expected.length || 64, {
        N: n,
        r,
        p,
        maxmem: SCRYPT_MAXMEM,
      });
      if (derived.length !== expected.length) return false;
      return timingSafeEqual(derived, expected);
    }

    // Legacy format: scrypt$salt$hexHash (Node default N=16384, r=8, p=1)
    if (parts.length === 3 && parts[0] === 'scrypt') {
      const [, salt, hexHash] = parts;
      if (!salt || !hexHash) return false;
      const expected = Buffer.from(hexHash, 'hex');
      const derived = await scryptAsync(password, salt, expected.length || 64);
      if (derived.length !== expected.length) return false;
      return timingSafeEqual(derived, expected);
    }

    return false;
  } catch {
    return false;
  }
}

export function isLocalSessionToken(token: string): boolean {
  return token.startsWith(TOKEN_PREFIX);
}

export function signSessionToken(
  payload: Omit<LocalSessionPayload, 'exp' | 'iat'> & { iat?: number },
  ttlMs = SESSION_TTL_MS
): string {
  const issuedAt = payload.iat ?? Date.now();
  const fullPayload: LocalSessionPayload = {
    ...payload,
    iat: issuedAt,
    exp: issuedAt + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const key = derivePurposeKey(getCurrentMasterSecret(), HKDF_INFO_SESSION);
  const sig = createHmac('sha256', key).update(encoded).digest('base64url');
  return `${TOKEN_PREFIX}${encoded}.${sig}`;
}

export function verifySessionToken(token: string): LocalSessionPayload | null {
  if (!token.startsWith(TOKEN_PREFIX)) return null;
  const body = token.slice(TOKEN_PREFIX.length);
  const dotIdx = body.lastIndexOf('.');
  if (dotIdx <= 0) return null;

  const encoded = body.slice(0, dotIdx);
  const sig = body.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const sigBuf = Buffer.from(sig);
  const secrets = getVerificationMasterSecrets();
  let verifiedSignature = false;

  for (const secret of secrets) {
    const key = derivePurposeKey(secret, HKDF_INFO_SESSION);
    const expectedSig = createHmac('sha256', key).update(encoded).digest('base64url');
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length === expectedBuf.length && timingSafeEqual(sigBuf, expectedBuf)) {
      verifiedSignature = true;
      break;
    }
  }

  if (!verifiedSignature) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as LocalSessionPayload;
    if (!parsed || typeof parsed.uid !== 'string' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

const RECOVERY_PREFIX = 'sf_rec.';
const RECOVERY_TTL_MS = 10 * 60 * 1000;

export type RecoveryTokenPurpose = 'lookup_verify' | 'password_reset';
export type RecoveryLookupMethod = 'identifier' | 'name_school';

export interface RecoveryTokenPayload {
  userId?: number;
  staffId?: string;
  email: string;
  schoolId: string | null;
  purpose: RecoveryTokenPurpose;
  lookupMethod: RecoveryLookupMethod;
  jti: string;
  iat: number;
  exp: number;
}

let lastJtiPruneAt = 0;

async function pruneExpiredRecoveryJtis(): Promise<void> {
  const now = Date.now();
  if (now - lastJtiPruneAt < 60_000) return;
  lastJtiPruneAt = now;
  await db
    .delete(consumedRecoveryJtis)
    .where(lte(consumedRecoveryJtis.expiresAt, new Date(now)))
    .catch(() => undefined);
}

export async function consumeRecoveryTokenJti(jti: string, exp: number): Promise<boolean> {
  await pruneExpiredRecoveryJtis();
  try {
    await db.insert(consumedRecoveryJtis).values({
      jti,
      expiresAt: new Date(exp),
    });
    return true;
  } catch (err: unknown) {
    const directCode =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';
    const causeCode =
      typeof err === 'object' &&
      err !== null &&
      'cause' in err &&
      typeof (err as { cause?: unknown }).cause === 'object' &&
      (err as { cause?: unknown }).cause !== null &&
      'code' in ((err as { cause?: { code?: unknown } }).cause ?? {})
        ? String((err as { cause?: { code?: unknown } }).cause?.code ?? '')
        : '';
    if (directCode === '23505' || causeCode === '23505') {
      return false;
    }
    throw err;
  }
}

export function signRecoveryToken(
  payload: Omit<RecoveryTokenPayload, 'exp' | 'jti' | 'iat'>,
  ttlMs = RECOVERY_TTL_MS
): string {
  const now = Date.now();
  const fullPayload: RecoveryTokenPayload = {
    ...payload,
    jti: randomBytes(12).toString('hex'),
    iat: now,
    exp: now + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const key = derivePurposeKey(getCurrentMasterSecret(), HKDF_INFO_RECOVERY_REPORT);
  const sig = createHmac('sha256', key).update(encoded).digest('base64url');
  return `${RECOVERY_PREFIX}${encoded}.${sig}`;
}

export async function verifyRecoveryToken(
  token: string,
  expectedPurpose: RecoveryTokenPurpose
): Promise<RecoveryTokenPayload | null> {
  if (!token || !token.startsWith(RECOVERY_PREFIX)) return null;
  const body = token.slice(RECOVERY_PREFIX.length);
  const dotIdx = body.lastIndexOf('.');
  if (dotIdx <= 0) return null;

  const encoded = body.slice(0, dotIdx);
  const sig = body.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const sigBuf = Buffer.from(sig);
  const secrets = getVerificationMasterSecrets();
  let verifiedSignature = false;

  for (const secret of secrets) {
    const key = derivePurposeKey(secret, HKDF_INFO_RECOVERY_REPORT);
    const expectedSig = createHmac('sha256', key).update(encoded).digest('base64url');
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length === expectedBuf.length && timingSafeEqual(sigBuf, expectedBuf)) {
      verifiedSignature = true;
      break;
    }
  }

  if (!verifiedSignature) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as RecoveryTokenPayload;
    if (
      !parsed ||
      typeof parsed.email !== 'string' ||
      parsed.purpose !== expectedPurpose ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.jti !== 'string'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) {
      return null;
    }

    const existingConsumed = await db
      .select({ jti: consumedRecoveryJtis.jti })
      .from(consumedRecoveryJtis)
      .where(eq(consumedRecoveryJtis.jti, parsed.jti))
      .limit(1);
    if (existingConsumed.length > 0) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

const REPORT_VERIFY_PREFIX = 'sf_rpt.';

export interface ReportVerifyTokenPayload {
  sid: string;
  eid: string;
  cid: string;
  stu: string;
  iat: number;
}

export function signReportVerifyToken(
  payload: Omit<ReportVerifyTokenPayload, 'iat'> & { iat?: number }
): string {
  const issuedSec = payload.iat ?? Math.floor(Date.now() / 1000);
  const compact = [payload.sid, payload.eid, payload.cid, payload.stu, issuedSec];
  const encoded = Buffer.from(JSON.stringify(compact), 'utf8').toString('base64url');
  const key = derivePurposeKey(getCurrentMasterSecret(), HKDF_INFO_RECOVERY_REPORT);
  const sig = createHmac('sha256', key)
    .update(`rpt:${encoded}`)
    .digest()
    .subarray(0, 16)
    .toString('base64url');
  return `${REPORT_VERIFY_PREFIX}${encoded}.${sig}`;
}

export function verifyReportVerifyToken(token: string): ReportVerifyTokenPayload | null {
  if (!token || !token.startsWith(REPORT_VERIFY_PREFIX)) return null;
  const body = token.slice(REPORT_VERIFY_PREFIX.length);
  const dotIdx = body.lastIndexOf('.');
  if (dotIdx <= 0) return null;

  const encoded = body.slice(0, dotIdx);
  const sig = body.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const sigBuf = Buffer.from(sig);
  const secrets = getVerificationMasterSecrets();
  let verifiedSignature = false;

  for (const secret of secrets) {
    const key = derivePurposeKey(secret, HKDF_INFO_RECOVERY_REPORT);
    const expectedSig = createHmac('sha256', key)
      .update(`rpt:${encoded}`)
      .digest()
      .subarray(0, 16)
      .toString('base64url');
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length === expectedBuf.length && timingSafeEqual(sigBuf, expectedBuf)) {
      verifiedSignature = true;
      break;
    }
  }

  if (!verifiedSignature) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!Array.isArray(parsed) || parsed.length < 5) return null;
    const [sid, eid, cid, stu, iat] = parsed;
    if (
      typeof sid !== 'string' ||
      typeof eid !== 'string' ||
      typeof cid !== 'string' ||
      typeof stu !== 'string' ||
      typeof iat !== 'number' ||
      !sid ||
      !eid ||
      !cid ||
      !stu
    ) {
      return null;
    }
    return { sid, eid, cid, stu, iat };
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Cryptographic QR Tokens, Hashing, Activation Codes & Envelope Encryption   */
/* -------------------------------------------------------------------------- */

const ACTIVATION_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function timingSafeEqualHex(
  aHex: string | null | undefined,
  bHex: string | null | undefined
): boolean {
  if (!aHex || !bHex || aHex.length !== bHex.length) return false;
  try {
    return timingSafeEqual(Buffer.from(aHex, 'hex'), Buffer.from(bHex, 'hex'));
  } catch {
    return false;
  }
}

export function generateOpaqueToken(byteLength = 24): string {
  return randomBytes(byteLength).toString('base64url');
}

export function maskOpaqueTokenHint(token: string): string {
  const clean = token.trim();
  if (clean.length <= 8) return '****';
  return `${clean.slice(0, 4)}…${clean.slice(-4)}`;
}

export function normalizeActivationCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function generateActivationCode(): string {
  const bytes = randomBytes(8);
  let chars = '';
  for (let i = 0; i < 8; i++) {
    chars += ACTIVATION_ALPHABET[bytes[i] % ACTIVATION_ALPHABET.length];
  }
  return `SF-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

export function sealSecretToken(plaintext: string): string {
  const iv = randomBytes(12);
  const key = derivePurposeKey(getCurrentMasterSecret(), HKDF_INFO_ENVELOPE);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function unsealSecretToken(sealed: string | null | undefined): string | null {
  if (!sealed || !sealed.startsWith('v1.')) return null;
  const parts = sealed.split('.');
  if (parts.length !== 4) return null;

  const iv = Buffer.from(parts[1], 'base64url');
  const tag = Buffer.from(parts[2], 'base64url');
  const data = Buffer.from(parts[3], 'base64url');

  for (const secret of getVerificationMasterSecrets()) {
    try {
      const key = derivePurposeKey(secret, HKDF_INFO_ENVELOPE);
      const decipher = createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    } catch {
      // Try next rotation key if available
    }
  }

  return null;
}
