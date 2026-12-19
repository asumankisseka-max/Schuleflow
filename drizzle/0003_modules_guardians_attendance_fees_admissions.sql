-- Phase 1-5 additive migration: Module framework, Guardians, Attendance, School Fees, Admissions
-- Safe on databases with existing data. Enables & forces tenant_isolation RLS on every new table.

-- 1. Module Framework
CREATE TABLE IF NOT EXISTS "school_modules" (
  "id" text PRIMARY KEY NOT NULL,
  "school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "module_key" text NOT NULL,
  "enabled" boolean DEFAULT false NOT NULL,
  "settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "enabled_at" timestamp,
  "enabled_by" text,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "school_modules_school_key_idx" ON "school_modules" ("school_id", "module_key");
CREATE INDEX IF NOT EXISTS "school_modules_school_idx" ON "school_modules" ("school_id");

-- 2. Guardians & Parent Access Log
ALTER TABLE "parent_accounts" ADD COLUMN IF NOT EXISTS "contact_consent" boolean DEFAULT false NOT NULL;
ALTER TABLE "parent_accounts" ADD COLUMN IF NOT EXISTS "receives_notices" boolean DEFAULT false NOT NULL;

ALTER TABLE "parent_student_links" ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'active' NOT NULL;
ALTER TABLE "parent_student_links" ADD COLUMN IF NOT EXISTS "suspended_reason" text;
ALTER TABLE "parent_student_links" ADD COLUMN IF NOT EXISTS "suspended_at" timestamp;
ALTER TABLE "parent_student_links" ADD COLUMN IF NOT EXISTS "suspended_by" text;
ALTER TABLE "parent_student_links" ADD COLUMN IF NOT EXISTS "can_view_results" boolean DEFAULT true NOT NULL;
ALTER TABLE "parent_student_links" ADD COLUMN IF NOT EXISTS "can_view_attendance" boolean DEFAULT true NOT NULL;
ALTER TABLE "parent_student_links" ADD COLUMN IF NOT EXISTS "can_view_fees" boolean DEFAULT true NOT NULL;
CREATE INDEX IF NOT EXISTS "parent_student_links_parent_idx" ON "parent_student_links" ("school_id", "parent_id");

-- Ensure at most one active primary guardian per child (only enforced on clean data)
CREATE UNIQUE INDEX IF NOT EXISTS "parent_student_links_single_primary_idx"
  ON "parent_student_links" ("school_id", "student_id")
  WHERE "is_primary" = true AND "status" = 'active';

CREATE TABLE IF NOT EXISTS "parent_access_log" (
  "id" text PRIMARY KEY NOT NULL,
  "school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "parent_id" text NOT NULL REFERENCES "parent_accounts"("id") ON DELETE CASCADE,
  "student_id" text REFERENCES "students"("id") ON DELETE SET NULL,
  "action" text NOT NULL,
  "resource_id" text,
  "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "parent_access_log_school_ts_idx" ON "parent_access_log" ("school_id", "created_at");
CREATE INDEX IF NOT EXISTS "parent_access_log_parent_idx" ON "parent_access_log" ("school_id", "parent_id");
CREATE INDEX IF NOT EXISTS "parent_access_log_student_idx" ON "parent_access_log" ("school_id", "student_id");

-- 3. Attendance Module
CREATE TABLE IF NOT EXISTS "attendance_records" (
  "id" text PRIMARY KEY NOT NULL,
  "school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "student_id" text NOT NULL REFERENCES "students"("id") ON DELETE CASCADE,
  "class_id" text NOT NULL,
  "date" text NOT NULL,
  "period" text DEFAULT '' NOT NULL,
  "status" text NOT NULL,
  "source" text DEFAULT 'manual' NOT NULL,
  "marked_by" text NOT NULL,
  "marked_by_name" text NOT NULL,
  "note" text,
  "idempotency_key" text,
  "recorded_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "attendance_records_unique_slot_idx" ON "attendance_records" ("school_id", "student_id", "date", "period");
CREATE UNIQUE INDEX IF NOT EXISTS "attendance_records_idempotency_idx" ON "attendance_records" ("school_id", "idempotency_key") WHERE "idempotency_key" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "attendance_records_school_class_date_idx" ON "attendance_records" ("school_id", "class_id", "date");
CREATE INDEX IF NOT EXISTS "attendance_records_school_student_date_idx" ON "attendance_records" ("school_id", "student_id", "date");

CREATE TABLE IF NOT EXISTS "attendance_corrections" (
  "id" text PRIMARY KEY NOT NULL,
  "school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "record_id" text NOT NULL REFERENCES "attendance_records"("id") ON DELETE CASCADE,
  "student_id" text NOT NULL,
  "previous_status" text NOT NULL,
  "new_status" text NOT NULL,
  "reason" text NOT NULL,
  "corrected_by" text NOT NULL,
  "corrected_by_name" text NOT NULL,
  "corrected_at" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "attendance_corrections_school_idx" ON "attendance_corrections" ("school_id");
CREATE INDEX IF NOT EXISTS "attendance_corrections_record_idx" ON "attendance_corrections" ("school_id", "record_id");

-- 4. School Fees Module (Whole UGX Integers, Append-Only Ledger)
CREATE TABLE IF NOT EXISTS "fee_items" (
  "id" text PRIMARY KEY NOT NULL,
  "school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "code" text NOT NULL,
  "name" text NOT NULL,
  "description" text,
  "default_amount_ugx" integer DEFAULT 0 NOT NULL,
  "is_optional" boolean DEFAULT false NOT NULL,
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "fee_items_school_code_idx" ON "fee_items" ("school_id", "code");
CREATE INDEX IF NOT EXISTS "fee_items_school_idx" ON "fee_items" ("school_id");

CREATE TABLE IF NOT EXISTS "fee_structures" (
  "id" text PRIMARY KEY NOT NULL,
  "school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "class_id" text,
  "term" text NOT NULL,
  "academic_year" text NOT NULL,
  "boarding_status" text DEFAULT 'all' NOT NULL,
  "active" boolean DEFAULT true NOT NULL,
  "created_by" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "fee_structures_school_idx" ON "fee_structures" ("school_id");
CREATE INDEX IF NOT EXISTS "fee_structures_lookup_idx" ON "fee_structures" ("school_id", "academic_year", "term");

CREATE TABLE IF NOT EXISTS "fee_structure_lines" (
  "id" text PRIMARY KEY NOT NULL,
  "school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "structure_id" text NOT NULL REFERENCES "fee_structures"("id") ON DELETE CASCADE,
  "fee_item_id" text NOT NULL REFERENCES "fee_items"("id") ON DELETE RESTRICT,
  "label" text NOT NULL,
  "amount_ugx" integer NOT NULL
);
CREATE INDEX IF NOT EXISTS "fee_structure_lines_school_idx" ON "fee_structure_lines" ("school_id");
CREATE INDEX IF NOT EXISTS "fee_structure_lines_structure_idx" ON "fee_structure_lines" ("school_id", "structure_id");

CREATE TABLE IF NOT EXISTS "fee_invoices" (
  "id" text PRIMARY KEY NOT NULL,
  "school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "invoice_no" text NOT NULL,
  "student_id" text NOT NULL REFERENCES "students"("id") ON DELETE CASCADE,
  "structure_id" text,
  "term" text NOT NULL,
  "academic_year" text NOT NULL,
  "due_date" text,
  "total_ugx" integer NOT NULL,
  "status" text DEFAULT 'unpaid' NOT NULL,
  "notes" text,
  "issued_by" text NOT NULL,
  "issued_at" timestamp DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "fee_invoices_school_no_idx" ON "fee_invoices" ("school_id", "invoice_no");
CREATE INDEX IF NOT EXISTS "fee_invoices_school_student_idx" ON "fee_invoices" ("school_id", "student_id");
CREATE INDEX IF NOT EXISTS "fee_invoices_school_term_idx" ON "fee_invoices" ("school_id", "academic_year", "term");

CREATE TABLE IF NOT EXISTS "fee_invoice_lines" (
  "id" text PRIMARY KEY NOT NULL,
  "school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "invoice_id" text NOT NULL REFERENCES "fee_invoices"("id") ON DELETE CASCADE,
  "fee_item_id" text,
  "label" text NOT NULL,
  "amount_ugx" integer NOT NULL
);
CREATE INDEX IF NOT EXISTS "fee_invoice_lines_school_idx" ON "fee_invoice_lines" ("school_id");
CREATE INDEX IF NOT EXISTS "fee_invoice_lines_invoice_idx" ON "fee_invoice_lines" ("school_id", "invoice_id");

CREATE TABLE IF NOT EXISTS "fee_receipt_sequences" (
  "id" text PRIMARY KEY NOT NULL,
  "school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "year" integer NOT NULL,
  "next_seq" integer DEFAULT 1 NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "fee_receipt_seq_school_year_idx" ON "fee_receipt_sequences" ("school_id", "year");

CREATE TABLE IF NOT EXISTS "fee_payments" (
  "id" text PRIMARY KEY NOT NULL,
  "school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "receipt_no" text NOT NULL,
  "student_id" text NOT NULL REFERENCES "students"("id") ON DELETE CASCADE,
  "invoice_id" text,
  "amount_ugx" integer NOT NULL,
  "payment_method" text NOT NULL,
  "reference" text,
  "provider" text,
  "external_reference" text,
  "paid_at" timestamp DEFAULT now() NOT NULL,
  "received_by" text NOT NULL,
  "received_by_name" text NOT NULL,
  "payer_name" text,
  "notes" text,
  "is_reversal" boolean DEFAULT false NOT NULL,
  "reverses_payment_id" text,
  "reversal_reason" text,
  "idempotency_key" text,
  "created_at" timestamp DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "fee_payments_school_receipt_idx" ON "fee_payments" ("school_id", "receipt_no");
CREATE UNIQUE INDEX IF NOT EXISTS "fee_payments_provider_ext_ref_idx" ON "fee_payments" ("school_id", "provider", "external_reference") WHERE "provider" IS NOT NULL AND "external_reference" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "fee_payments_idempotency_idx" ON "fee_payments" ("school_id", "idempotency_key") WHERE "idempotency_key" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "fee_payments_school_student_idx" ON "fee_payments" ("school_id", "student_id");
CREATE INDEX IF NOT EXISTS "fee_payments_school_paid_at_idx" ON "fee_payments" ("school_id", "paid_at");

CREATE TABLE IF NOT EXISTS "fee_ledger_entries" (
  "id" text PRIMARY KEY NOT NULL,
  "school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "student_id" text NOT NULL REFERENCES "students"("id") ON DELETE CASCADE,
  "entry_type" text NOT NULL,
  "direction" text NOT NULL,
  "amount_ugx" integer NOT NULL,
  "invoice_id" text,
  "payment_id" text,
  "reverses_entry_id" text,
  "description" text NOT NULL,
  "reason" text,
  "term" text,
  "academic_year" text,
  "created_by" text NOT NULL,
  "created_by_name" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "fee_ledger_school_student_idx" ON "fee_ledger_entries" ("school_id", "student_id", "created_at");
CREATE INDEX IF NOT EXISTS "fee_ledger_school_created_idx" ON "fee_ledger_entries" ("school_id", "created_at");

-- 5. Admissions Module (School Admin Only)
CREATE TABLE IF NOT EXISTS "admission_settings" (
  "school_id" text PRIMARY KEY NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "number_pattern" text DEFAULT '{SCHOOL}-{YEAR}-{SEQ:4}' NOT NULL,
  "next_seq" integer DEFAULT 1 NOT NULL,
  "current_year" integer DEFAULT 2026 NOT NULL,
  "default_academic_year" text DEFAULT '2026' NOT NULL,
  "default_term" text DEFAULT 'Term I' NOT NULL,
  "require_guardian" boolean DEFAULT true NOT NULL,
  "auto_issue_qr" boolean DEFAULT true NOT NULL,
  "updated_by" text DEFAULT 'system' NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "admission_drafts" (
  "id" text PRIMARY KEY NOT NULL,
  "school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "step" integer DEFAULT 1 NOT NULL,
  "full_name" text DEFAULT '' NOT NULL,
  "payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_by" text NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "admission_drafts_school_idx" ON "admission_drafts" ("school_id");

CREATE TABLE IF NOT EXISTS "admission_records" (
  "id" text PRIMARY KEY NOT NULL,
  "school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE,
  "admission_no" text NOT NULL,
  "student_id" text NOT NULL REFERENCES "students"("id") ON DELETE CASCADE,
  "class_id" text NOT NULL,
  "academic_year" text NOT NULL,
  "term" text NOT NULL,
  "entry_source" text DEFAULT 'wizard' NOT NULL,
  "opening_invoice_id" text,
  "guardian_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "qr_token_id" text,
  "admitted_by" text NOT NULL,
  "admitted_by_name" text NOT NULL,
  "notes" text,
  "admitted_at" timestamp DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "admission_records_school_no_idx" ON "admission_records" ("school_id", "admission_no");
CREATE INDEX IF NOT EXISTS "admission_records_school_ts_idx" ON "admission_records" ("school_id", "admitted_at");
CREATE INDEX IF NOT EXISTS "admission_records_school_class_idx" ON "admission_records" ("school_id", "class_id");

-- 6. Enable & Force Row-Level Security (tenant_isolation) on every new tenant table
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'school_modules',
    'parent_access_log',
    'attendance_records',
    'attendance_corrections',
    'fee_items',
    'fee_structures',
    'fee_structure_lines',
    'fee_invoices',
    'fee_invoice_lines',
    'fee_receipt_sequences',
    'fee_payments',
    'fee_ledger_entries',
    'admission_settings',
    'admission_drafts',
    'admission_records'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', tbl);
    EXECUTE format(
      $p$CREATE POLICY tenant_isolation ON %I
        USING (
          school_id = NULLIF(current_setting('app.current_school_id', true), '')
          OR current_setting('app.rls_bypass', true) = 'platform_bypass'
        )
        WITH CHECK (
          school_id = NULLIF(current_setting('app.current_school_id', true), '')
          OR current_setting('app.rls_bypass', true) = 'platform_bypass'
        )$p$,
      tbl
    );
  END LOOP;
END $$;

-- 7. Backfill school_modules for all existing schools (enable existing optional modules; new modules OFF)
DO $$
BEGIN
  PERFORM set_config('app.rls_bypass', 'platform_bypass', true);
  INSERT INTO "school_modules" ("id", "school_id", "module_key", "enabled", "settings", "enabled_at", "enabled_by", "updated_at")
  SELECT
    s.id || ':' || m.module_key,
    s.id,
    m.module_key,
    m.default_on,
    '{}'::jsonb,
    CASE WHEN m.default_on THEN now() ELSE NULL END,
    CASE WHEN m.default_on THEN 'migration_0003' ELSE NULL END,
    now()
  FROM "schools" s
  CROSS JOIN (
    VALUES
      ('dashboard', true),
      ('students', true),
      ('classes_subjects', true),
      ('users_roles', true),
      ('settings', true),
      ('marks_exams', true),
      ('report_cards', true),
      ('id_cards', true),
      ('parent_portal', true),
      ('attendance', false),
      ('fees', false),
      ('admissions', false)
  ) AS m(module_key, default_on)
  ON CONFLICT ("school_id", "module_key") DO NOTHING;
END $$;
