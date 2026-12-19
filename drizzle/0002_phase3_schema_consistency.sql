-- SchuleFlow Phase 3 Schema Consistency Migration:
-- Align subscription_invoices.issued_at and paid_at with timestamptz
-- and make issued_at nullable so draft invoices store NULL instead of empty strings.

DO $$
DECLARE
  v_issued_type text;
  v_paid_type text;
BEGIN
  SELECT data_type INTO v_issued_type
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'subscription_invoices'
    AND column_name = 'issued_at';

  IF v_issued_type IN ('text', 'character varying') THEN
    ALTER TABLE subscription_invoices ALTER COLUMN issued_at DROP NOT NULL;
    UPDATE subscription_invoices SET issued_at = NULL WHERE btrim(COALESCE(issued_at, '')) = '';
    ALTER TABLE subscription_invoices
      ALTER COLUMN issued_at TYPE timestamptz
      USING CASE
        WHEN btrim(COALESCE(issued_at, '')) = '' THEN NULL
        ELSE (btrim(issued_at))::timestamptz
      END;
  ELSIF v_issued_type IS NOT NULL THEN
    ALTER TABLE subscription_invoices ALTER COLUMN issued_at DROP NOT NULL;
  END IF;

  SELECT data_type INTO v_paid_type
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'subscription_invoices'
    AND column_name = 'paid_at';

  IF v_paid_type IN ('text', 'character varying') THEN
    UPDATE subscription_invoices SET paid_at = NULL WHERE btrim(COALESCE(paid_at, '')) = '';
    ALTER TABLE subscription_invoices
      ALTER COLUMN paid_at TYPE timestamptz
      USING CASE
        WHEN btrim(COALESCE(paid_at, '')) = '' THEN NULL
        ELSE (btrim(paid_at))::timestamptz
      END;
  END IF;
END
$$;
