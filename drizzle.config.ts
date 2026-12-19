import dotenv from 'dotenv';
import { defineConfig } from 'drizzle-kit';

dotenv.config({ path: '.env.local' });
dotenv.config();

const databaseUrl = (process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL)?.trim();
const sqlHost = process.env.SQL_HOST?.trim();
const sqlDbName = process.env.SQL_DB_NAME?.trim();
const sqlUser = (
  process.env.SQL_ADMIN_USER ||
  process.env.MIGRATION_SQL_USER ||
  process.env.SQL_USER
)?.trim();
const sqlPassword = (
  process.env.SQL_ADMIN_PASSWORD ||
  process.env.MIGRATION_SQL_PASSWORD ||
  process.env.SQL_PASSWORD
)?.trim();
const isLocalOrSocket =
  Boolean(sqlHost) &&
  (sqlHost!.startsWith('/') || sqlHost === 'localhost' || sqlHost === '127.0.0.1');

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  migrations: {
    table: '__drizzle_migrations',
    schema: 'public',
  },
  ...(databaseUrl
    ? { dbCredentials: { url: databaseUrl, ssl: 'require' as const } }
    : sqlHost && sqlDbName && sqlUser
    ? {
        dbCredentials: {
          host: sqlHost,
          user: sqlUser,
          password: sqlPassword,
          database: sqlDbName,
          ssl: isLocalOrSocket ? false : 'require',
        },
      }
    : {}),
});
