# SchuleFlow Uganda

Multi-tenant secondary school academic, examination, report card, and student ID management platform built for Uganda's O-Level Competency-Based Curriculum (CBC) and A-Level (UACE) standards.

## Tech Stack

- **Backend**: Node.js 22, Express (`src/server/`), Drizzle ORM, `postgres-js`, Google Cloud SQL for PostgreSQL (with `ENABLE` + `FORCE ROW LEVEL SECURITY`)
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, `react-router-dom` (route-level `React.lazy`), ExcelJS, jsPDF
- **Authentication & Media**: 100% PostgreSQL-backed authentication (`scrypt$v2`, HMAC sessions, `HttpOnly` cookies, DB-persisted revocation/rate-limits) and validated PostgreSQL media storage (magic-byte MIME checks, SVG rejection, 3 MB limit).
- **Primary Deployment & Database Target**: Google Cloud Run + Google Cloud SQL (via Cloud SQL Auth Proxy Unix socket `/app/cloudsql/...`).

## Development & Testing Setup

### 1. Configure Environment Variables

In Google AI Studio / Cloud Run, Google Cloud SQL credentials (`SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`) are injected automatically. For custom environments, copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

| Variable                                                 | Required           | Description                                                                                                            |
| -------------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `SQL_HOST` / `SQL_DB_NAME` / `SQL_USER` / `SQL_PASSWORD` | Yes                | Google Cloud SQL PostgreSQL connection parameters (Unix socket `/app/cloudsql/<project>:<region>:<instance>` or host). |
| `MIGRATION_SQL_USER` / `MIGRATION_SQL_PASSWORD`          | Optional           | Schema-owner Cloud SQL role used when running `npm run db:migrate`.                                                    |
| `DB_POOL_MAX`                                            | No                 | Max `postgres-js` connections per worker (defaults to `25` on Cloud Run / Node).                                       |
| `SESSION_SECRET`                                         | Yes (prod)         | Cryptographically random HMAC secret, at least 32 characters.                                                          |
| `SESSION_SECRET_PREVIOUS`                                | No                 | Previous secret accepted temporarily during zero-downtime secret rotation.                                             |
| `EMBEDDED_MODE`                                          | No                 | Set `true` only when embedding inside a third-party iframe (uses `SameSite=None; Secure; Partitioned`).                |
| `CORS_ORIGIN`                                            | Recommended (prod) | Canonical origin URL allowed for cross-origin / proxy `Origin` checks.                                                 |
| `SUPER_ADMIN_EMAIL`                                      | Recommended        | Platform Super Admin email identifier.                                                                                 |
| `SUPER_ADMIN_PASSWORD`                                   | Prod bootstrap     | Initial/rotated Super Admin password (at least 12 characters in production; never falls back to dev defaults).         |

### 2. Install Dependencies, Migrate, & Seed

```bash
npm install
npm run db:migrate
npm run db:seed:dev
```

### 3. Run Dev Server

```bash
npm run dev
```

The server listens on `http://localhost:3000`.

## Database & Migrations

Migrations live in `./drizzle/` and are managed with `drizzle-kit`:

- Generate a migration after modifying `src/db/schema.ts`:
  ```bash
  npm run db:generate
  ```
- Apply pending migrations:
  ```bash
  npm run db:migrate
  ```
- Seed initial demo data and default admin accounts in development:
  ```bash
  npm run db:seed:dev
  ```

> **Production Database Role Note**: Production traffic should connect as a non-owner, non-superuser Cloud SQL role (`NOSUPERUSER NOBYPASSRLS`) so `ENABLE` + `FORCE ROW LEVEL SECURITY` policies in `drizzle/0001_phase2_rls_and_security_state.sql` are strictly enforced.

## Scripts & Verification

```bash
npm run lint          # ESLint + strict tsc --noEmit
npm run format:check  # Prettier verification
npm test              # Node test runner integration & unit suites
npm run build         # Vite frontend bundle (dist/) + compiled Express server (dist-server/server.mjs)
npm run smoke:prod    # Boots compiled dist-server/server.mjs in production mode & verifies /health, SPA, auth
npm start             # Starts compiled production server from dist-server/server.mjs
```

## Optional & Core Modules

SchuleFlow uses a per-school module system (`src/modules/registry.ts`, `school_modules` table with RLS) so schools can enable only what they need during onboarding, in **Settings → School Modules**, or from Platform Admin:

- **Core (always enabled)**: Dashboard, Students, Classes & Subjects, Users & Roles, School Settings.
- **Optional (existing)**: Examinations & Marks (`marks_exams`), Report Cards (`report_cards`, depends on `marks_exams`), Student ID Cards (`id_cards`), Parent Portal & Guardians (`parent_portal`).
- **Optional (new — default off for new schools)**:
  - **Attendance (`attendance`)**: Daily or per-lesson attendance with EAT late-arrival cutoff, camera QR scanning (`html5-qrcode`, offline hashed-token queue & sync), manual register fallback, audited corrections, CSV/print reports, dashboard summary card, and guardian read-only view.
  - **School Fees (`fees`)**: Whole-shilling integer UGX append-only ledger (`fee_items`, `fee_structures`, `fee_invoices`, `fee_payments`, `fee_ledger_entries`), atomic sequential receipt numbers, reversal entries with mandatory reasons, quick payment via QR/search, CSV opening balance import preview, arrears & daily collection reports, and optional report card balance hold warning. Accessible to School Admin and Bursar roles.
  - **Admissions (`admissions`)**: School Admin-only 5-step intake wizard creating student, guardians, QR token, activation slips, and optional opening fee invoice in a single transaction, plus atomic admission numbering, drafts, duplicate warnings, printable summary sheets, and CSV bulk import with preview.

> **UI Note**: School subscription screens are labeled **Subscription** in the UI while preserving existing internal routes, files, and database table names. Database changes for all five modules live in `drizzle/0003_modules_guardians_attendance_fees_admissions.sql`.

