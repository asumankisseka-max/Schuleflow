import type { NextFunction, Request, Response } from 'express';
import { lte, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { consumedRecoveryJtis, rateLimitBuckets } from '../db/schema.ts';
import { verifySessionToken } from '../lib/passwordAuth.ts';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const SESSION_COOKIE_NAME = 'sf_session';

function extractClientIp(req: Request): string {
  // Rely on Express's req.ip which respects `app.set('trust proxy', 1)` instead of raw spoofable X-Forwarded-For headers
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function extractSessionTokenFromRequest(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice('Bearer '.length).trim();
    if (bearer) return bearer;
  }
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (key !== SESSION_COOKIE_NAME) continue;
    const val = part.slice(idx + 1).trim();
    if (!val) return null;
    try {
      return decodeURIComponent(val);
    } catch {
      return val;
    }
  }
  return null;
}

function resolveAuthenticatedPrincipalKey(req: Request): string | null {
  const token = extractSessionTokenFromRequest(req);
  if (!token) return null;
  const verified = verifySessionToken(token);
  if (!verified || !verified.uid) return null;
  return `u:${verified.schoolId || 'platform'}:${verified.uid}`;
}

let lastPruneAtMs = 0;

export async function pruneExpiredSecurityRecords(nowDate = new Date()): Promise<void> {
  await Promise.all([
    db
      .delete(rateLimitBuckets)
      .where(lte(rateLimitBuckets.resetAt, nowDate))
      .catch(() => undefined),
    db
      .delete(consumedRecoveryJtis)
      .where(lte(consumedRecoveryJtis.expiresAt, nowDate))
      .catch(() => undefined),
  ]);
}

async function pruneExpiredBucketsIfDue(): Promise<void> {
  const now = Date.now();
  if (now - lastPruneAtMs < 60_000) return;
  lastPruneAtMs = now;
  await pruneExpiredSecurityRecords(new Date(now));
}

export function createRateLimiter(options: {
  name: string;
  windowMs: number;
  maxAttempts: number;
  keyBuilder?: (req: Request) => string;
  scopeKeyBuilder?: (req: Request) => string;
  skip?: (req: Request) => boolean;
  message: string;
}) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (process.env.DISABLE_RATE_LIMIT === 'true') {
      return next();
    }

    if (options.skip && options.skip(req)) {
      return next();
    }

    try {
      void pruneExpiredBucketsIfDue();

      const ip = extractClientIp(req);
      const key = options.scopeKeyBuilder
        ? `${options.name}:${options.scopeKeyBuilder(req)}`
        : `${options.name}:${ip}:${options.keyBuilder ? options.keyBuilder(req) : ''}`;
      const nextResetAtIso = new Date(Date.now() + options.windowMs).toISOString();

      const rows = (await db.execute(sql`
        INSERT INTO rate_limit_buckets (bucket_key, count, reset_at)
        VALUES (${key}, 1, ${nextResetAtIso}::timestamp)
        ON CONFLICT (bucket_key) DO UPDATE
        SET
          count = CASE
            WHEN rate_limit_buckets.reset_at <= now() THEN 1
            ELSE rate_limit_buckets.count + 1
          END,
          reset_at = CASE
            WHEN rate_limit_buckets.reset_at <= now() THEN EXCLUDED.reset_at
            ELSE rate_limit_buckets.reset_at
          END
        RETURNING count, (extract(epoch FROM reset_at) * 1000)::bigint AS reset_at_ms
      `)) as unknown as Array<{ count: number | string; reset_at_ms: number | string }>;

      const row = rows[0];
      const count = row ? Number(row.count) : 1;
      const resetAtMs = row ? Number(row.reset_at_ms) : Date.now() + options.windowMs;

      if (count > options.maxAttempts) {
        const retryAfterSec = Math.max(1, Math.ceil((resetAtMs - Date.now()) / 1000));
        res.setHeader('Retry-After', String(retryAfterSec));
        return res.status(429).json({
          error: `${options.message} Try again in ${Math.ceil(retryAfterSec / 60)} minute(s).`,
        });
      }

      return next();
    } catch (error) {
      console.error('Rate limiter database check failed:', error);
      // Fail-open on transient DB error so legitimate traffic is not blackholed,
      // while logging the backend error for operators.
      return next();
    }
  };
}

export async function resetRateLimitBuckets(): Promise<void> {
  lastPruneAtMs = 0;
  await db.delete(rateLimitBuckets).catch(() => undefined);
}

export const loginRateLimiter = createRateLimiter({
  name: 'login',
  windowMs: 15 * 60 * 1000,
  maxAttempts: 12,
  keyBuilder: (req) => {
    const body = (req.body ?? {}) as { schoolCode?: unknown; identifier?: unknown };
    const code = typeof body.schoolCode === 'string' ? body.schoolCode.trim().toUpperCase() : '';
    const id = typeof body.identifier === 'string' ? body.identifier.trim().toLowerCase() : '';
    return `${code}:${id}`;
  },
  message: 'Too many sign-in attempts.',
});

export const lookupRateLimiter = createRateLimiter({
  name: 'school_lookup',
  windowMs: 5 * 60 * 1000,
  maxAttempts: 40,
  message: 'Too many school verification requests.',
});

export const recoveryRateLimiter = createRateLimiter({
  name: 'recovery',
  windowMs: 15 * 60 * 1000,
  maxAttempts: 8,
  message: 'Too many account recovery attempts.',
});

export const parentActivationRateLimiter = createRateLimiter({
  name: 'parent_activate',
  windowMs: 15 * 60 * 1000,
  maxAttempts: 8,
  keyBuilder: (req) => {
    const body = (req.body ?? {}) as { schoolCode?: unknown; username?: unknown };
    const code = typeof body.schoolCode === 'string' ? body.schoolCode.trim().toUpperCase() : '';
    const user = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    return `${code}:${user}`;
  },
  message: 'Too many parent activation attempts.',
});

export const apiMutationRateLimiter = createRateLimiter({
  name: 'api_mutation',
  windowMs: 60 * 1000,
  maxAttempts: 600,
  skip: (req) => !MUTATING_METHODS.has(req.method.toUpperCase()),
  scopeKeyBuilder: (req) => resolveAuthenticatedPrincipalKey(req) ?? `ip:${extractClientIp(req)}`,
  message: 'Too many requests from this account or network.',
});
