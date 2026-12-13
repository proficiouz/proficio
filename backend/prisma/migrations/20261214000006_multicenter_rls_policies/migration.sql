-- Phase 5 (§9.3): Postgres Row Level Security policies (staged rollout).
--
-- Default state ('off' in pf_rls_config) is permissive: deploying this
-- migration changes NO query behavior. The Prisma extension only sets
-- app.center_id / app.mode / app.shadow_mode when RLS_MODE=shadow|enforce.
-- Flipping pf_rls_config.mode to 'shadow' logs would-be violations;
-- 'enforce' makes the policies restrictive (fail-closed when the session
-- mode is missing). Enforce requires the H8 human tasks first: separate
-- DB roles (proficio_migrator with BYPASSRLS for dumps/migrations,
-- proficio_app without BYPASSRLS), then set both the DB mode and the
-- app env RLS_MODE. See docs/DOMAIN_CUTOVER.md companion notes in
-- docs/MULTICENTER_HUMAN_TASKS.md (H8).
--
-- pf_rls_config is intentionally not part of the Prisma schema (same
-- approach as the pf_assert_same_center triggers: Prisma does not diff it).

CREATE TABLE IF NOT EXISTS pf_rls_config (mode text NOT NULL);
INSERT INTO pf_rls_config (mode)
SELECT 'off' WHERE NOT EXISTS (SELECT 1 FROM pf_rls_config);

-- Pure visibility rule for a row's centerId under an effective tenant mode.
CREATE OR REPLACE FUNCTION pf_rls_eval(
  p_center_id text, p_allow_null boolean, p_mode text, p_cid text
) RETURNS boolean LANGUAGE plpgsql STABLE AS $$
BEGIN
  IF p_mode = 'system' THEN RETURN true; END IF;
  IF p_mode = 'platform' THEN RETURN p_center_id IS NULL; END IF;
  IF p_mode = 'center' THEN
    RETURN (p_allow_null AND p_center_id IS NULL)
      OR (COALESCE(p_cid, '') <> '' AND p_center_id = p_cid);
  END IF;
  IF p_mode = 'anonymous' THEN RETURN p_allow_null AND p_center_id IS NULL; END IF;
  RETURN false;
END $$;

-- Policy predicate: combines the DB-staged mode with session settings.
CREATE OR REPLACE FUNCTION pf_rls_center_ok(
  p_center_id text, p_allow_null boolean
) RETURNS boolean LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  dbmode text;
  smode text;
  scid text;
  eff text;
  ok boolean;
BEGIN
  SELECT mode INTO dbmode FROM pf_rls_config LIMIT 1;
  IF dbmode IS NULL OR dbmode = 'off' THEN RETURN true; END IF;

  smode := current_setting('app.mode', true);
  scid := COALESCE(current_setting('app.center_id', true), '');

  IF dbmode = 'shadow' THEN
    eff := COALESCE(NULLIF(current_setting('app.shadow_mode', true), ''), 'center');
    ok := pf_rls_eval(p_center_id, p_allow_null, eff, scid);
    IF NOT ok THEN
      RAISE WARNING 'pf_rls shadow violation: center_id=% allow_null=% mode=% cid=%',
        p_center_id, p_allow_null, eff, scid;
    END IF;
    RETURN true;
  END IF;

  -- enforce: fail closed when the session carries no tenant mode.
  IF smode IS NULL OR smode = '' THEN RETURN false; END IF;
  RETURN pf_rls_eval(p_center_id, p_allow_null, smode, scid);
END $$;

DO $$
DECLARE
  t record;
BEGIN
  FOR t IN
    SELECT * FROM (VALUES
      -- DIRECT_REQUIRED (allow_null = false)
      ('Group', false), ('StudentProfile', false), ('MonthlyPointsArchive', false),
      ('ParentStudent', false), ('Attendance', false), ('Payment', false),
      ('PointsLog', false), ('TestAttempt', false), ('MockAttempt', false),
      ('Notification', false), ('VideoPurchase', false), ('MockPurchase', false),
      ('NewsEmailCampaign', false), ('MockStagedMedia', false), ('Setting', false),
      -- USER (false: centers never see the NULL-center super_admin row)
      ('User', false),
      -- LIBRARY_NULLABLE (true: NULL = platform library, visible to all)
      ('Test', true), ('MockExam', true), ('VideoLesson', true), ('Article', true),
      -- LOG_NULLABLE (false: platform mode branch still exposes NULL rows)
      ('AuditLog', false), ('EmailMessage', false)
    ) AS v(table_name, allow_null)
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t.table_name);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I',
      'pf_rls_' || lower(t.table_name), t.table_name);
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR ALL USING (pf_rls_center_ok("centerId"::text, %L)) WITH CHECK (pf_rls_center_ok("centerId"::text, %L))',
      'pf_rls_' || lower(t.table_name), t.table_name, t.allow_null, t.allow_null);
  END LOOP;
END $$;
