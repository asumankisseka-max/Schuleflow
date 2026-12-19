import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });
dotenv.config();

const sqlHost = process.env.SQL_HOST?.trim();
const sqlDbName = process.env.SQL_DB_NAME?.trim();
const sqlAdminUser = (
  process.env.SQL_ADMIN_USER ||
  process.env.MIGRATION_SQL_USER ||
  process.env.SQL_USER
)?.trim();
const sqlAdminPassword = (
  process.env.SQL_ADMIN_PASSWORD ||
  process.env.MIGRATION_SQL_PASSWORD ||
  process.env.SQL_PASSWORD
)?.trim();

if (!sqlHost || !sqlDbName || !sqlAdminUser || !sqlAdminPassword) {
  throw new Error(
    'Google Cloud SQL credentials (SQL_HOST, SQL_DB_NAME, SQL_ADMIN_USER/SQL_USER, SQL_ADMIN_PASSWORD/SQL_PASSWORD) must be set.'
  );
}

const isLocalOrSocket =
  sqlHost.startsWith('/') || sqlHost === 'localhost' || sqlHost === '127.0.0.1';

const dbCredentials = {
  host: sqlHost,
  user: sqlAdminUser,
  password: sqlAdminPassword,
  database: sqlDbName,
  ssl: (isLocalOrSocket ? false : 'require') as false | 'require',
};

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials,
  verbose: true,
});
