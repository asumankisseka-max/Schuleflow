# SchuleFlow Hardening & Maintainability Walkthrough

SchuleFlow Uganda was hardened and refactored across four phases covering authentication & CSRF protection, PostgreSQL Row-Level Security & distributed security state, private media storage & slim lazy-loaded bootstrap, and modular architecture & CI/CD tooling.

## Architecture & Security Summary

1. **Authentication, Session Revocation & CSRF Protection**
   - Removed raw session token storage from browser `localStorage` and `sessionStorage` (`src/context/SchoolContext.tsx`). Browser sessions stay in memory for Bearer calls, while page reloads rely on the `HttpOnly` `sf_session` cookie (`SameSite=None; Secure; Partitioned` over HTTPS, `SameSite=Lax` on local HTTP).
   - Persistent per-user revocation watermarks (`sva:<uid>` in `platform_runtime_config`) invalidate prior tokens on logout, password change, recovery completion, deactivation, role change, or admin reset (`src/db/users.ts`, `src/middleware/auth.ts`).
   - Recovery tokens enforce single-use `jti` consumption and require exact matching email, phone, or Staff ID (`POST /api/v1/auth/recover/verify`).
   - Legacy `scrypt$salt$hash` credentials transparently upgrade to `scrypt$v2$...` on successful login (`src/lib/passwordAuth.ts`).
   - Mutating `/api/v1/*` requests require a trusted `Origin` / `Referer` plus `X-Requested-With: SchuleFlow-Client` header (`src/server/app.ts`, `src/utils/apiClient.ts`), alongside strict security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control: no-store`).

2. **PostgreSQL Row-Level Security & Distributed Security State**
   - Drizzle migration `drizzle/0001_phase2_rls_and_security_state.sql` enables and forces `ROW LEVEL SECURITY` (`tenant_isolation` policy using `current_setting('app.current_school_id', true)`) across all 17 tenant-scoped tables.
   - All tenant queries execute inside `withTenantScope(schoolId, ...)` (`src/db/repository.ts`, `src/db/idCardsAndParentsRepo.ts`), while pre-auth lookups and super-admin operations use narrowly scoped bypass mechanisms.
   - Rate limiting, account lockouts, session watermarks, and recovery JTI nonces live in PostgreSQL (`platform_runtime_config`) instead of single-instance memory so serverless/multi-instance deployments stay consistent (`src/middleware/rateLimit.ts`, `src/db/users.ts`).
   - Cross-tenant foreign keys are rejected server-side, concurrent writes use per-school `pg_advisory_xact_lock`, and public QR report verification signs/verifies HMAC-SHA256 payloads.

3. **Database-Backed Media Validation, Slim Bootstrap & Central Error Handling**
   - Media storage (`src/lib/mediaStorage.ts`) validates and stores school crests and student photos directly in PostgreSQL, inspecting magic bytes against declared MIME types, rejecting SVG/XML uploads, and enforcing a 3 MB file limit.
   - `/bootstrap` returns slim school configuration, classes, subjects, exams, masked staff, and counts without student photo bytes or full marksheet dumps; students load via paginated endpoints (`/students`), marksheets load per exam/class on demand, remarks support exam/student filtering, and login activity is capped to the latest 100 entries.
   - Centralized Express error middleware (`src/server/app.ts`) maps typed errors (`ValidationAppError`, `ConflictError`, `PermissionError`, `NotFoundError`) with `X-Request-Id` correlation and masks unexpected `500` internal details in responses.
   - Drizzle migration `drizzle/0002_phase3_schema_consistency.sql` adds `subscription_invoices.issued_at` and `paid_at` nullable `timestamptz` columns, and `src/db/index.ts` clamps serverless pool sizes (`DB_POOL_MAX` 1–3).

4. **Maintainability, Modularity & Tooling (Phase 4)**
   - **Migrations & Seed Decoupling**: Generated Drizzle-Kit baseline + incremental migrations (`drizzle.config.ts`, `drizzle/0000_baseline.sql` .. `0002_phase3_schema_consistency.sql`), removed `ensureSchemaColumnsAndBackfill()` and request-path DDL/seeding (`requireAuth` no longer calls `ensureInitialTenantsSeeded()`), and added `npm run db:generate`, `db:migrate`, and `db:seed:dev` (`scripts/migrate.ts`, `scripts/seedDev.ts`).
   - **Modular Express Backend**: Split the monolithic `server.ts` into `src/server/app.ts`, `src/server/middleware/validate.ts` (`validateBody`), `src/server/utils/requestContext.ts`, and 10 domain routers under `src/server/routes/` (`auth`, `platform`, `schools`, `students`, `exams`, `marksheets`, `reports`, `idCards`, `parents`, `public`), with `server.ts` kept as a thin entrypoint and `npm start` executing the compiled `dist-server/server.mjs` bundle.
   - **Feature-Folder Frontend Split & Code Splitting**: Refactored `MarksEntryView`, `PlatformAdminView`, `ReportCardsView`, `DashboardView`, and `StudentsView` into feature folders under `src/components/`. Added `react-router-dom` with route-level `React.lazy` / `Suspense` across all 22 views.
   - **Spreadsheet & PDF Lazy Loading**: Replaced `xlsx@0.18.5` with dynamically imported `exceljs@4.4.0` (preserving the 10 MB size guard) in `src/utils/excel.ts`, and lazy-loaded `jspdf` / `jspdf-autotable` in `src/utils/reportPdf.ts`, `idCardPdf.ts`, and `invoicePdf.ts`.
   - **Tooling & Cleanup**: Renamed `package.json` to `schuleflow`, replaced placeholder `README.md`, removed `@google/genai`, `firebase-applet-config.json`, and committed `dev-dist/`, updated `netlify.toml` (`"postgres"`), and added ESLint (`no-explicit-any: "error"`), Prettier, GitHub Actions CI (`.github/workflows/ci.yml`), and `docker-compose.yml`.

---

## Verification Results

All checks executed against the live PostgreSQL-backed Express server and compiled build:

- **Lint & Typecheck (`npm run lint`)**: Passed (`eslint . && tsc --noEmit` — 0 errors, 0 warnings).
- **Build (`npm run build`)**: Passed — Vite emitted split chunks for all 22 lazy views plus isolated lazy chunks for `exceljs.min` (`929.38 kB`), `jspdf.es.min` (`399.68 kB`), `html2canvas` (`199.40 kB`), and `jspdf.plugin.autotable` (`30.30 kB`), alongside the compiled `dist-server/server.mjs` server bundle.
- **Automated Test Suite (`TEST_MODE=true npm test`)**: **52 / 52 tests passed across 8 suites**:
  - `tests/calculations.test.ts`: O-Level CBC weighting & single-AoI mode, A-Level UACE principal/subsidiary point caps, exact grading band boundaries, randomized input bounds & clamping properties, `ABS`/`EX` handling, tie ranking, marksheet validation, and report card column visibility.
  - `tests/offlineSync.test.ts`: Tenant+user snapshot isolation, outbox draft coalescing, FIFO reconnect sync, `409`/`403` conflict quarantine, and sign-out IndexedDB wipe.
  - `tests/phase3Hardening.test.ts`: Magic-byte MIME checks & SVG rejection, 3 MB limit, database media storage validation, slim bootstrap without photo bytes, `NotFoundError` (`404`) + masked `500` error responses, serverless pool clamping, and invoice timestamps.
  - `tests/tenantSecurity.test.ts`: Cross-tenant isolation, RBAC & optimistic locking (`409`), forced password reset, Super Admin credential separation, `SESSION_SECRET` production guard, CSRF blocking, session revocation & recovery JTI replay rejection, 1,000-entry concurrent write benchmark (`500` + `500`, `0` leakage), public HMAC report verification, real PostgreSQL `SELECT * FROM students` RLS isolation check, and `scrypt$v2` login rehash.
- **Dependency Audit (`bun audit`)**: Removed `xlsx@0.18.5` and `@google/genai`. Remaining 11 advisories are inside transitive dev/build dependencies (`esbuild`, `glob`, `minimatch`, `cross-spawn` in `eslint`/`vite-plugin-pwa`/`tsx`/`drizzle-kit`) and client-side browser export bundles (`exceljs` `unzipper`/`archiver`/`uuid` and `jspdf` `dompurify`). Server API routes do not parse spreadsheets or invoke `unzipper`/`dompurify`.

---

## Remaining Known Gaps & Operational Notes

- **Database Role & Migration Split**: Production deployments must apply schema changes via `MIGRATION_DATABASE_URL` (schema owner) running `npm run db:migrate`, while the running server's `DATABASE_URL` must connect as a non-owner `NOBYPASSRLS` role so PostgreSQL RLS policies cannot be bypassed.
- **Client-Side Excel & PDF Transitive Advisories**: Browser spreadsheet parsing (`exceljs`) runs client-side in a lazy chunk behind a 10 MB file size guard. Moving `.xlsx` parsing into a worker or strict server-side endpoint remains a future improvement if strict removal of `unzipper` from the frontend lockfile is desired.

---

## Modular Platform Expansion (Phases 1–6)

All five agreed modules were added without altering existing database columns, API routes, or core workflows:

1. **Module Framework (`src/modules/registry.ts`, `src/modules/modulesRepo.ts`, `src/middleware/moduleGate.ts`, `src/server/routes/modules.ts`)**
   - Added `school_modules` with RLS and migration `drizzle/0003_modules_guardians_attendance_fees_admissions.sql` (backfilling existing optional modules as enabled for existing schools; new modules default off).
   - Added dependency validation (`report_cards` requires `marks_exams`), plan optional-module allowlists, onboarding step **4. Modules**, Settings & Platform Admin module controls, `requireModule(...)` route gating, and UI rename **Billing → Subscription**.
2. **Guardians & Parent QR Access (`src/modules/guardians/`, `src/server/routes/guardians.ts`)**
   - Added link status/suspension metadata, per-child visibility flags (`can_view_results`, `can_view_attendance`, `can_view_fees`), single-primary enforcement (including demoting previous primary on new primary creation), `contact_consent`/`receives_notices` SMS-readiness fields, `max_guardians_per_child` limit, `parent_access_log`, legacy guardian import preview/confirm, `school_admin`-only mutation gating, activation rate limiting, and generic `401` login errors to prevent pending-account enumeration.
3. **Attendance with QR Scanning (`src/modules/attendance/`, `src/server/routes/attendance.ts`, `src/lib/attendanceOffline.ts`)**
   - Added `attendance_records` and `attendance_corrections` with RLS, `Permissions-Policy: camera=(self)`, bundled `html5-qrcode` scanning, manual fallback, offline hashed-token queue & sync (cleared on logout), audited corrections, CSV/print reports, dashboard card, and guardian read-only attendance view.
4. **School Fees — Manual UGX Ledger (`src/modules/fees/`, `src/server/routes/fees.ts`)**
   - Added integer-only UGX append-only tables (`fee_items`, `fee_structures`, `fee_structure_lines`, `fee_invoices`, `fee_invoice_lines`, `fee_receipt_sequences`, `fee_payments` with nullable `provider`/`external_reference`, `fee_ledger_entries`) with RLS, atomic sequential receipt numbering, reversal-only corrections with mandatory reason, quick QR/search payment entry, opening balance CSV preview/import, arrears & daily collection reports, `bursar` write access, and optional report card balance hold warnings.
5. **Admissions — School Admin Only (`src/modules/admissions/`, `src/server/routes/admissions.ts`)**
   - Added `admission_settings`, `admission_drafts`, and `admission_records` with RLS, atomic admission numbering, a 5-step intake wizard running inside one DB transaction (student + guardians + QR token + activation slips + optional opening invoice), duplicate warnings, printable summary/activation slips, and bulk CSV import with preview.
6. **Bug Fixes Found During Final Verification**
   - Switched `src/modules/admissions/admissionsRepo.ts` from a non-existent `encryptOpaqueSecret` import to `sealSecretToken` (`src/lib/passwordAuth.ts`).
   - Corrected reversed `AppError(message, status)` argument order across `src/modules/*`.
   - Fixed `createParentAccount` in `src/db/idCardsAndParentsRepo.ts` to clear any existing `isPrimary` flag before inserting a new primary guardian link.

