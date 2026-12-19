import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import path from 'node:path';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import postgres from 'postgres';

function resolveMigrationClient() {
  const migrationUrl = (process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL)?.trim();
  if (migrationUrl) {
    const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(migrationUrl);
    return postgres(migrationUrl, {
      prepare: false,
      max: 1,
      connect_timeout: 20,
      ssl: isLocal ? false : 'require',
    });
  }
  const host = process.env.SQL_HOST?.trim();
  const user = (
    process.env.MIGRATION_SQL_USER ||
    process.env.SQL_ADMIN_USER ||
    process.env.SQL_USER
  )?.trim();
  const password = (
    process.env.MIGRATION_SQL_PASSWORD ||
    process.env.SQL_ADMIN_PASSWORD ||
    process.env.SQL_PASSWORD
  )?.trim();
  const database = process.env.SQL_DB_NAME?.trim();

  if (!host || !user || !database) {
    throw new Error(
      'Google Cloud SQL parameters (SQL_HOST, SQL_USER/MIGRATION_SQL_USER, SQL_DB_NAME) must be set to run migrations.'
    );
  }

  const isLocalOrSocket = host.startsWith('/') || host === 'localhost' || host === '127.0.0.1';

  return postgres({
    host,
    user,
    password,
    database,
    prepare: false,
    max: 1,
    connect_timeout: 10,
    ssl: isLocalOrSocket ? false : 'require',
  });
}

async function main() {
  const client = resolveMigrationClient();
  const migrationsFolder = path.resolve(process.cwd(), 'drizzle');
  const migrations = readMigrationFiles({ migrationsFolder });

  console.log(`Checking ${migrations.length} Drizzle migration(s) in ${migrationsFolder}...`);

  try {
    await client.unsafe(`
      CREATE TABLE IF NOT EXISTS public.__drizzle_migrations (
        id serial PRIMARY KEY,
        hash text NOT NULL,
        created_at bigint
      );
    `);

    const appliedRows = (await client.unsafe(
      'SELECT hash, created_at FROM public.__drizzle_migrations ORDER BY id ASC'
    )) as Array<{ hash: string; created_at: string | number | null }>;

    const appliedHashes = new Set(appliedRows.map((row) => row.hash));
    const lastCreatedAt = appliedRows.reduce((max, row) => {
      const val = Number(row.created_at ?? 0);
      return Number.isFinite(val) && val > max ? val : max;
    }, 0);

    let appliedCount = 0;
    for (const migration of migrations) {
      if (appliedHashes.has(migration.hash) || migration.folderMillis <= lastCreatedAt) {
        continue;
      }

      console.log(`Applying migration (${new Date(migration.folderMillis).toISOString()})...`);
      await client.begin(async (tx) => {
        for (const stmt of migration.sql) {
          const trimmed = stmt.trim();
          if (!trimmed) continue;
          await tx.unsafe(trimmed);
        }
        await tx.unsafe(
          'INSERT INTO public.__drizzle_migrations (hash, created_at) VALUES ($1, $2)',
          [migration.hash, migration.folderMillis]
        );
      });
      appliedCount++;
    }

    console.log(
      appliedCount > 0
        ? `Applied ${appliedCount} Drizzle migration(s) successfully.`
        : 'Database schema is already up to date.'
    );
  } catch (err: unknown) {
    const pgCode =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';
    if (pgCode === '42501') {
      console.error(
        'Permission denied running DDL with the configured Cloud SQL role. Set MIGRATION_SQL_USER / MIGRATION_SQL_PASSWORD (or SQL_ADMIN_USER / SQL_ADMIN_PASSWORD) to a schema-owner role when running db:migrate.'
      );
    }
    throw err;
  } finally {
    await client.end({ timeout: 2 }).catch(() => undefined);
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exitCode = 1;
});
