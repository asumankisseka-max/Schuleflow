import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.ts';

type PostgresClient = ReturnType<typeof postgres>;
type DrizzleDb = ReturnType<typeof drizzle<typeof schema>>;
export type DbTransaction = Parameters<Parameters<DrizzleDb['transaction']>[0]>[0];

export type PlatformBypassReason =
  | 'super_admin_stats'
  | 'super_admin_billing'
  | 'super_admin_delete_school'
  | 'pre_auth_login'
  | 'pre_auth_recovery'
  | 'pre_auth_session_load'
  | 'public_qr_preview'
  | 'system_seed';

declare global {
  var _postgresClient: PostgresClient | undefined;
  var _drizzleDbInstance: DrizzleDb | undefined;
}

/**
 * Resolves the PostgreSQL connection pool size (`max`) for `postgres-js`.
 * Configurable via `DB_POOL_MAX` (defaults to 25 on Cloud Run / Node Express, clamped 1..100).
 */
export function resolveDbPoolMax(env: NodeJS.ProcessEnv = process.env): number {
  const isServerless = Boolean(env.NETLIFY || env.VERCEL);
  const raw = Number(env.DB_POOL_MAX);
  const hasCustom = Number.isFinite(raw) && raw > 0;
  if (isServerless) {
    return Math.max(1, Math.min(3, hasCustom ? Math.floor(raw) : 2));
  }
  return Math.max(1, Math.min(100, hasCustom ? Math.floor(raw) : 25));
}

const TRANSIENT_CONN_ERROR_CODES = new Set([
  'CONNECTION_CLOSED',
  'CONNECTION_ENDED',
  'CONNECTION_DESTROYED',
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'ENOENT',
  '08000',
  '08003',
  '08006',
  '57P01',
  '57P02',
  '57P03',
]);

export function isTransientDbConnectionError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current != null; depth++) {
    if (typeof current === 'object') {
      const code =
        'code' in current && typeof (current as { code?: unknown }).code === 'string'
          ? (current as { code: string }).code
          : '';
      if (TRANSIENT_CONN_ERROR_CODES.has(code)) {
        return true;
      }
      const message =
        current instanceof Error
          ? current.message
          : 'message' in current && typeof (current as { message?: unknown }).message === 'string'
            ? (current as { message: string }).message
            : '';
      if (
        /CONNECTION_CLOSED|CONNECTION_ENDED|CONNECTION_DESTROYED|ECONNRESET|EPIPE|socket hang up|terminating connection due to administrator command/i.test(
          message
        )
      ) {
        return true;
      }
      current = (current as { cause?: unknown }).cause;
    } else {
      break;
    }
  }
  return false;
}

export async function runWithConnectionRetry<T>(
  fn: () => Promise<T>,
  options: { retries?: number; delayMs?: number } = {}
): Promise<T> {
  const retries = options.retries ?? 2;
  const delayMs = options.delayMs ?? 150;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt >= retries || !isTransientDbConnectionError(error)) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs * (attempt + 1)));
    }
  }
  throw lastError;
}

function buildDatabaseUrlClient(url: string): PostgresClient {
  const poolMax = resolveDbPoolMax();
  const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  return postgres(url, {
    prepare: false,
    max: poolMax,
    idle_timeout: 20,
    max_lifetime: 1800,
    connect_timeout: 15,
    keep_alive: 30,
    ssl: isLocal ? false : 'require',
  });
}

function buildCloudSqlClient(): PostgresClient {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    return buildDatabaseUrlClient(databaseUrl);
  }
  const host = process.env.SQL_HOST?.trim();
  const user = process.env.SQL_USER?.trim();
  const password = process.env.SQL_PASSWORD?.trim();
  const database = process.env.SQL_DB_NAME?.trim();

  if (!host || !user || !database) {
    throw new Error(
      'Google Cloud SQL configuration missing: SQL_HOST, SQL_USER, and SQL_DB_NAME must be configured.'
    );
  }

  const isUnixSocket = host.startsWith('/');
  const isLocalOrSocket = isUnixSocket || host === 'localhost' || host === '127.0.0.1';
  const poolMax = resolveDbPoolMax();

  return postgres({
    host,
    user,
    password,
    database,
    prepare: false,
    max: poolMax,
    // Recycle idle/long-lived Unix sockets before Cloud SQL Auth Proxy drops them.
    idle_timeout: isUnixSocket ? 10 : 20,
    max_lifetime: isUnixSocket ? 300 : 1800,
    connect_timeout: 15,
    keep_alive: 30,
    ssl: isLocalOrSocket ? false : 'require',
  });
}

export const createClient = (): PostgresClient => {
  if (!global._postgresClient) {
    global._postgresClient = buildCloudSqlClient();
  }
  return global._postgresClient;
};

const initialClient = createClient();
if (!global._drizzleDbInstance) {
  global._drizzleDbInstance = drizzle(initialClient, { schema });
}

export async function ensureReachableDbConnection(): Promise<void> {
  await runWithConnectionRetry(async () => {
    const activeClient = createClient();
    await activeClient.unsafe('SELECT 1');
  });
}

export const db: DrizzleDb = new Proxy({} as DrizzleDb, {
  get(_target, prop) {
    const instance = global._drizzleDbInstance!;
    const value = Reflect.get(instance as unknown as Record<PropertyKey, unknown>, prop, instance);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
});

/**
 * Narrowly-scoped transaction wrapper ONLY for Platform Super Admin cross-tenant queries,
 * pre-authentication lookups, public zero-PII QR previews, and system seed/migrations.
 * Uses transaction-local `set_config(..., true)` so bypass state cannot leak across pool checkouts.
 */
export async function withPlatformScope<T>(
  _reason: PlatformBypassReason,
  fn: (tx: DbTransaction) => Promise<T>,
  options?: { retryOnDisconnect?: boolean }
): Promise<T> {
  const exec = () =>
    db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT set_config('app.current_school_id', '', true), set_config('app.rls_bypass', 'platform_bypass', true)`
      );
      return fn(tx);
    });
  return options?.retryOnDisconnect ? runWithConnectionRetry(exec) : exec();
}

export async function closeDbPool(): Promise<void> {
  if (global._postgresClient) {
    await global._postgresClient.end({ timeout: 2 }).catch(() => undefined);
    global._postgresClient = undefined;
    global._drizzleDbInstance = undefined;
  }
}
