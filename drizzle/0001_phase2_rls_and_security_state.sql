-- SchuleFlow Phase 2 Migration:
-- 1. Distributed state tables (rate_limit_buckets, consumed_recovery_jtis)
-- 2. Real PostgreSQL Row-Level Security (ENABLE + FORCE RLS) on all 17 tenant tables
-- 3. Narrowly-scoped platform/pre-auth bypass policy + SECURITY DEFINER helpers
--
-- DEPLOYMENT NOTE (NON-OWNER, NON-SUPERUSER RUNTIME ROLE):
-- In production PostgreSQL, the application's DATABASE_URL MUST connect as a
-- dedicated non-owner, non-superuser role with NOBYPASSRLS (e.g. `schuleflow_app`):
--
--   CREATE ROLE schuleflow_app LOGIN PASSWORD '...' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
--   GRANT USAGE ON SCHEMA public TO schuleflow_app;
--   GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO schuleflow_app;
--   GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO schuleflow_app;
--   GRANT EXECUTE ON FUNCTION sf_platform_school_stats(), sf_public_qr_preview(text, text) TO schuleflow_app;
--
-- Optionally, for super-admin/platform-only administrative pools:
--   CREATE ROLE schuleflow_platform LOGIN PASSWORD '...' NOSUPERUSER NOCREATEDB NOCREATEROLE BYPASSRLS;
--
-- Because every tenant table below has both ENABLE and FORCE ROW LEVEL SECURITY,
-- even a table owner (such as ai_studio_admin in managed preview environments)
-- is constrained by `tenant_isolation` unless `app.rls_bypass` is explicitly set
-- transaction-locally (`set_config(..., true)`) inside `withPlatformScope()`.

CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_key text PRIMARY KEY,
  count integer NOT NULL DEFAULT 1,
  reset_at timestamp NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_limit_buckets_reset_idx ON rate_limit_buckets (reset_at);

CREATE TABLE IF NOT EXISTS consumed_recovery_jtis (
  jti text PRIMARY KEY,
  expires_at timestamp NOT NULL,
  consumed_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS consumed_recovery_jtis_exp_idx ON consumed_recovery_jtis (expires_at);

-- Helper macro via DO block to apply ENABLE + FORCE RLS and tenant_isolation policy
-- consistently across all 17 tenant-scoped tables with school_id.
DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY[
    'staff_teachers',
    'subjects',
    'subject_combinations',
    'classes_streams',
    'students',
    'examinations',
    'marksheets',
    'student_remarks',
    'marksheet_correction_requests',
    'subscription_invoices',
    'login_activity',
    'grading_configs',
    'id_card_designs',
    'student_qr_tokens',
    'parent_accounts',
    'parent_student_links',
    'report_card_versions'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I
       USING (
         school_id = NULLIF(current_setting(''app.current_school_id'', true), '''')
         OR current_setting(''app.rls_bypass'', true) = ''platform_bypass''
       )
       WITH CHECK (
         school_id = NULLIF(current_setting(''app.current_school_id'', true), '''')
         OR current_setting(''app.rls_bypass'', true) = ''platform_bypass''
       )',
      tbl
    );
  END LOOP;
END
$$;

-- Narrow SECURITY DEFINER function for Super Admin school aggregate counts (no PII)
CREATE OR REPLACE FUNCTION sf_platform_school_stats()
RETURNS TABLE (
  school_id text,
  active_student_count integer,
  staff_count integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM set_config('app.rls_bypass', 'platform_bypass', true);
  RETURN QUERY
  SELECT
    s.id AS school_id,
    COALESCE((
      SELECT count(*)::int FROM students st WHERE st.school_id = s.id AND st.status = 'active'
    ), 0) AS active_student_count,
    COALESCE((
      SELECT count(*)::int FROM staff_teachers sf WHERE sf.school_id = s.id
    ), 0) AS staff_count
  FROM schools s;
END;
$$;

-- Narrow SECURITY DEFINER function for public zero-PII QR verification lookup by token hash
CREATE OR REPLACE FUNCTION sf_public_qr_preview(p_type text, p_token_hash text)
RETURNS TABLE (
  school_id text,
  qr_status text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM set_config('app.rls_bypass', 'platform_bypass', true);
  IF p_type = 'student' THEN
    RETURN QUERY
    SELECT t.school_id, t.status AS qr_status
    FROM student_qr_tokens t
    WHERE t.token_hash = p_token_hash
    LIMIT 1;
  ELSIF p_type = 'report' THEN
    RETURN QUERY
    SELECT r.school_id, r.status AS qr_status
    FROM report_card_versions r
    WHERE r.token_hash = p_token_hash
    LIMIT 1;
  END IF;
END;
$$;
