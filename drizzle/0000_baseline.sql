CREATE TABLE IF NOT EXISTS "audit_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"user_email" text NOT NULL,
	"user_role" text NOT NULL,
	"school_id" text,
	"action" text NOT NULL,
	"details" text NOT NULL,
	"timestamp" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "classes_streams" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"name" text NOT NULL,
	"grade_level" text NOT NULL,
	"stream" text NOT NULL,
	"level" text NOT NULL,
	"class_teacher_id" text DEFAULT '' NOT NULL,
	"subject_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"subject_teacher_map" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"archived" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "classes_streams" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "consumed_recovery_jtis" (
	"jti" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp NOT NULL,
	"consumed_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "examinations" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"name" text NOT NULL,
	"exam_type" text NOT NULL,
	"term" text NOT NULL,
	"academic_year" text NOT NULL,
	"level_scope" text DEFAULT 'all' NOT NULL,
	"class_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"exam_date" text NOT NULL,
	"submission_deadline" text NOT NULL,
	"locked" boolean DEFAULT false NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "examinations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "grading_configs" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"cbc_config" jsonb NOT NULL,
	"alevel_policy" jsonb NOT NULL,
	"olevel_grading_scale" jsonb NOT NULL,
	"alevel_grading_scale" jsonb NOT NULL,
	"report_layout" jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "grading_configs_school_id_unique" UNIQUE("school_id")
);
--> statement-breakpoint
ALTER TABLE "grading_configs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "id_card_designs" (
	"school_id" text PRIMARY KEY NOT NULL,
	"template_id" text DEFAULT 'classic_crest' NOT NULL,
	"primary_color" text DEFAULT '#1e3a8a' NOT NULL,
	"secondary_color" text DEFAULT '#b45309' NOT NULL,
	"accent_color" text DEFAULT '#0f766e' NOT NULL,
	"logo_url" text,
	"card_title" text DEFAULT 'STUDENT IDENTITY CARD' NOT NULL,
	"motto_line" text DEFAULT '' NOT NULL,
	"show_photo" boolean DEFAULT true NOT NULL,
	"show_stream" boolean DEFAULT true NOT NULL,
	"show_academic_year" boolean DEFAULT true NOT NULL,
	"show_admission_no" boolean DEFAULT true NOT NULL,
	"show_validity_banner" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "id_card_designs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "login_activity" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"user_id" text NOT NULL,
	"user_name" text NOT NULL,
	"role" text NOT NULL,
	"timestamp" text NOT NULL,
	"action" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "login_activity" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "marksheet_correction_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"marksheet_id" text NOT NULL,
	"exam_id" text NOT NULL,
	"class_id" text NOT NULL,
	"subject_id" text NOT NULL,
	"assessment_scope" text DEFAULT 'all' NOT NULL,
	"requested_by_user_id" text NOT NULL,
	"requested_by_name" text NOT NULL,
	"requested_by_staff_id" text,
	"reason" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"reviewed_by_user_id" text,
	"reviewed_by_name" text,
	"review_note" text,
	"created_at" text NOT NULL,
	"reviewed_at" text
);
--> statement-breakpoint
ALTER TABLE "marksheet_correction_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "marksheets" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"exam_id" text NOT NULL,
	"class_id" text NOT NULL,
	"subject_id" text NOT NULL,
	"teacher_id" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"entries" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"submitted_at" text,
	"submitted_by" text,
	"approved_at" text,
	"approved_by" text,
	"dos_comment" text,
	"version" integer DEFAULT 1 NOT NULL,
	"last_modified" text NOT NULL,
	"audit_history" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "marksheets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "parent_accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"uid" text NOT NULL,
	"full_name" text NOT NULL,
	"username" text NOT NULL,
	"phone" text NOT NULL,
	"email" text,
	"password_hash" text,
	"activation_code_hash" text,
	"activation_expires_at" timestamp,
	"activation_used_at" timestamp,
	"must_change_password" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'pending_activation' NOT NULL,
	"last_login_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "parent_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "parent_student_links" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"parent_id" text NOT NULL,
	"student_id" text NOT NULL,
	"relationship" text DEFAULT 'Parent / Guardian' NOT NULL,
	"is_primary" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "parent_student_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "platform_runtime_config" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "rate_limit_buckets" (
	"bucket_key" text PRIMARY KEY NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"reset_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "report_card_versions" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"exam_id" text NOT NULL,
	"class_id" text NOT NULL,
	"student_id" text NOT NULL,
	"version_number" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'published' NOT NULL,
	"token_hash" text NOT NULL,
	"encrypted_token" text NOT NULL,
	"token_hint" text NOT NULL,
	"snapshot_json" jsonb,
	"superseded_by_version_id" text,
	"revoked_reason" text,
	"issued_by" text NOT NULL,
	"issued_at" timestamp DEFAULT now() NOT NULL,
	"approved_by" text,
	"approved_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "report_card_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "schools" (
	"id" text PRIMARY KEY NOT NULL,
	"school_code" text NOT NULL,
	"name" text NOT NULL,
	"subdomain" text NOT NULL,
	"ministry_reg_no" text DEFAULT 'MoES/SEC/000' NOT NULL,
	"sub_county" text DEFAULT 'Central Division' NOT NULL,
	"motto" text DEFAULT 'Strive for Excellence & Integrity' NOT NULL,
	"logo_url" text,
	"primary_color" text DEFAULT '#1e3a8a' NOT NULL,
	"secondary_color" text DEFAULT '#b45309' NOT NULL,
	"address" text NOT NULL,
	"phone" text NOT NULL,
	"email" text NOT NULL,
	"district" text DEFAULT 'Kampala' NOT NULL,
	"region" text DEFAULT 'Central' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"subscription_status" text DEFAULT 'active' NOT NULL,
	"license_expires_at" timestamp DEFAULT now() + interval '365 days' NOT NULL,
	"plan" text DEFAULT 'standard' NOT NULL,
	"curriculum_scope" text DEFAULT 'olevel_alevel' NOT NULL,
	"student_quota" integer DEFAULT 250 NOT NULL,
	"term_fee_per_student_ugx" integer DEFAULT 4500 NOT NULL,
	"billing_status" text DEFAULT 'paid' NOT NULL,
	"next_billing_date" text DEFAULT '2027-02-01' NOT NULL,
	"academic_year" text DEFAULT '2026' NOT NULL,
	"term_name" text DEFAULT 'Term III' NOT NULL,
	"principal_name" text NOT NULL,
	"dos_name" text NOT NULL,
	"reports_generated_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "schools_subdomain_unique" UNIQUE("subdomain")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "staff_teachers" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"staff_id" text,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"username" text NOT NULL,
	"password_hash" text,
	"role" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"must_change_password" boolean DEFAULT false NOT NULL,
	"phone" text,
	"assigned_class_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"assigned_subject_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"last_login" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "staff_teachers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "student_qr_tokens" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"student_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"encrypted_token" text NOT NULL,
	"token_hint" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"revoked_reason" text,
	"replaced_by_id" text,
	"created_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"revoked_at" timestamp,
	"revoked_by" text
);
--> statement-breakpoint
ALTER TABLE "student_qr_tokens" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "student_remarks" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"exam_id" text NOT NULL,
	"student_id" text NOT NULL,
	"class_teacher_remark" text,
	"dos_remark" text,
	"head_teacher_remark" text
);
--> statement-breakpoint
ALTER TABLE "student_remarks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "students" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"student_id" text,
	"admission_no" text NOT NULL,
	"full_name" text NOT NULL,
	"gender" text NOT NULL,
	"date_of_birth" text,
	"class_id" text NOT NULL,
	"academic_year" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"combination_id" text,
	"offered_subject_ids" jsonb,
	"parent_name" text,
	"parent_contact" text,
	"photo_data_url" text,
	"fees_balance" text DEFAULT 'Cleared',
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "students" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "subject_combinations" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"principal_subject_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"subsidiary_subject_ids" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "subject_combinations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "subjects" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"level" text NOT NULL,
	"category" text NOT NULL,
	"max_marks" integer DEFAULT 100 NOT NULL,
	"pass_mark" integer DEFAULT 50 NOT NULL,
	"competencies" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"archived" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "subjects" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "subscription_invoices" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"term_name" text NOT NULL,
	"academic_year" text NOT NULL,
	"active_students_count" integer NOT NULL,
	"licensed_quota" integer NOT NULL,
	"unit_fee_ugx" integer NOT NULL,
	"total_amount_ugx" integer NOT NULL,
	"status" text DEFAULT 'paid' NOT NULL,
	"issued_at" timestamp with time zone,
	"paid_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "subscription_invoices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"uid" text NOT NULL,
	"staff_id" text,
	"email" text NOT NULL,
	"username" text,
	"phone" text,
	"password_hash" text,
	"name" text NOT NULL,
	"global_role" text DEFAULT 'school_user' NOT NULL,
	"school_id" text,
	"school_role" text DEFAULT 'teacher' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"must_change_password" boolean DEFAULT false NOT NULL,
	"last_login" timestamp DEFAULT now(),
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "users_uid_unique" UNIQUE("uid")
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "classes_streams" ADD CONSTRAINT "classes_streams_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "examinations" ADD CONSTRAINT "examinations_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "grading_configs" ADD CONSTRAINT "grading_configs_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "id_card_designs" ADD CONSTRAINT "id_card_designs_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "login_activity" ADD CONSTRAINT "login_activity_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "marksheet_correction_requests" ADD CONSTRAINT "marksheet_correction_requests_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "marksheets" ADD CONSTRAINT "marksheets_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "parent_accounts" ADD CONSTRAINT "parent_accounts_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "parent_student_links" ADD CONSTRAINT "parent_student_links_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "parent_student_links" ADD CONSTRAINT "parent_student_links_parent_id_parent_accounts_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."parent_accounts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "parent_student_links" ADD CONSTRAINT "parent_student_links_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "report_card_versions" ADD CONSTRAINT "report_card_versions_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "report_card_versions" ADD CONSTRAINT "report_card_versions_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "staff_teachers" ADD CONSTRAINT "staff_teachers_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "student_qr_tokens" ADD CONSTRAINT "student_qr_tokens_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "student_qr_tokens" ADD CONSTRAINT "student_qr_tokens_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "student_remarks" ADD CONSTRAINT "student_remarks_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "students" ADD CONSTRAINT "students_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "subject_combinations" ADD CONSTRAINT "subject_combinations_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "subjects" ADD CONSTRAINT "subjects_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "subscription_invoices" ADD CONSTRAINT "subscription_invoices_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "users" ADD CONSTRAINT "users_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_logs_timestamp_idx" ON "audit_logs" USING btree ("timestamp");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_logs_school_idx" ON "audit_logs" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_logs_school_ts_idx" ON "audit_logs" USING btree ("school_id","timestamp");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "classes_school_idx" ON "classes_streams" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "consumed_recovery_jtis_exp_idx" ON "consumed_recovery_jtis" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "exams_school_idx" ON "examinations" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "grading_configs_school_idx" ON "grading_configs" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "activity_school_idx" ON "login_activity" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "correction_req_school_idx" ON "marksheet_correction_requests" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "correction_req_school_status_idx" ON "marksheet_correction_requests" USING btree ("school_id","status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "correction_req_lookup_idx" ON "marksheet_correction_requests" USING btree ("school_id","exam_id","class_id","subject_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marksheets_school_idx" ON "marksheets" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marksheets_school_exam_status_idx" ON "marksheets" USING btree ("school_id","exam_id","status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marksheets_lookup_idx" ON "marksheets" USING btree ("school_id","exam_id","class_id","subject_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "parent_accounts_uid_idx" ON "parent_accounts" USING btree ("uid");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "parent_accounts_school_username_idx" ON "parent_accounts" USING btree ("school_id","username");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "parent_accounts_school_phone_idx" ON "parent_accounts" USING btree ("school_id","phone");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "parent_accounts_school_status_idx" ON "parent_accounts" USING btree ("school_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "parent_student_links_unique_idx" ON "parent_student_links" USING btree ("school_id","parent_id","student_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "parent_student_links_student_idx" ON "parent_student_links" USING btree ("school_id","student_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "rate_limit_buckets_reset_idx" ON "rate_limit_buckets" USING btree ("reset_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "report_card_versions_hash_idx" ON "report_card_versions" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "report_card_versions_lookup_idx" ON "report_card_versions" USING btree ("school_id","exam_id","student_id","version_number");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "report_card_versions_status_idx" ON "report_card_versions" USING btree ("school_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "schools_subdomain_idx" ON "schools" USING btree ("subdomain");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "schools_code_idx" ON "schools" USING btree ("school_code");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "staff_school_idx" ON "staff_teachers" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "staff_email_idx" ON "staff_teachers" USING btree ("school_id","email");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "staff_school_staff_id_idx" ON "staff_teachers" USING btree ("school_id","staff_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "student_qr_tokens_hash_idx" ON "student_qr_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "student_qr_tokens_school_student_idx" ON "student_qr_tokens" USING btree ("school_id","student_id","status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "remarks_school_idx" ON "student_remarks" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "students_school_idx" ON "students" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "students_school_class_idx" ON "students" USING btree ("school_id","class_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "students_school_status_idx" ON "students" USING btree ("school_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "students_school_student_id_idx" ON "students" USING btree ("school_id","student_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "combinations_school_idx" ON "subject_combinations" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "subjects_school_idx" ON "subjects" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "invoices_school_idx" ON "subscription_invoices" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "users_email_idx" ON "users" USING btree ("email");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "users_username_idx" ON "users" USING btree ("username");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "users_phone_idx" ON "users" USING btree ("phone");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "users_school_idx" ON "users" USING btree ("school_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "users_school_staff_id_idx" ON "users" USING btree ("school_id","staff_id");--> statement-breakpoint
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "classes_streams" AS PERMISSIVE FOR ALL TO public USING (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass') WITH CHECK (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "examinations" AS PERMISSIVE FOR ALL TO public USING (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass') WITH CHECK (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "grading_configs" AS PERMISSIVE FOR ALL TO public USING (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass') WITH CHECK (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "id_card_designs" AS PERMISSIVE FOR ALL TO public USING (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass') WITH CHECK (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "login_activity" AS PERMISSIVE FOR ALL TO public USING (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass') WITH CHECK (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "marksheet_correction_requests" AS PERMISSIVE FOR ALL TO public USING (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass') WITH CHECK (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "marksheets" AS PERMISSIVE FOR ALL TO public USING (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass') WITH CHECK (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "parent_accounts" AS PERMISSIVE FOR ALL TO public USING (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass') WITH CHECK (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "parent_student_links" AS PERMISSIVE FOR ALL TO public USING (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass') WITH CHECK (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "report_card_versions" AS PERMISSIVE FOR ALL TO public USING (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass') WITH CHECK (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "staff_teachers" AS PERMISSIVE FOR ALL TO public USING (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass') WITH CHECK (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "student_qr_tokens" AS PERMISSIVE FOR ALL TO public USING (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass') WITH CHECK (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "student_remarks" AS PERMISSIVE FOR ALL TO public USING (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass') WITH CHECK (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "students" AS PERMISSIVE FOR ALL TO public USING (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass') WITH CHECK (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "subject_combinations" AS PERMISSIVE FOR ALL TO public USING (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass') WITH CHECK (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "subjects" AS PERMISSIVE FOR ALL TO public USING (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass') WITH CHECK (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "subscription_invoices" AS PERMISSIVE FOR ALL TO public USING (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass') WITH CHECK (school_id = NULLIF(current_setting('app.current_school_id', true), '') OR current_setting('app.rls_bypass', true) = 'platform_bypass');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
