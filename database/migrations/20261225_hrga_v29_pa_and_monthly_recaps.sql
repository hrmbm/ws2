-- HR&GA Workspace v29: Jan-Nov HRMS Monthly Attendance Recaps, Department-Scoped /PA Portal, and Performance Appraisal Schema
-- Safe to run idempotently against Supabase PostgreSQL (uses is_portal_admin() & admin_login_credentials).

-- 1. Monthly Attendance Recaps (Jan-Nov HRMS pulls + optional monthly snapshots)
CREATE TABLE IF NOT EXISTS public.staff_attendance_monthly_recaps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  year integer NOT NULL CHECK (year >= 2020 AND year <= 2100),
  month integer NOT NULL CHECK (month >= 1 AND month <= 12),
  employee_no text NOT NULL DEFAULT '',
  norm_nik text NOT NULL,
  employee_name text NOT NULL DEFAULT '',
  department text NOT NULL DEFAULT '',
  company_entity text NOT NULL DEFAULT 'MITRA',
  h_days numeric NOT NULL DEFAULT 0,
  s_days numeric NOT NULL DEFAULT 0,
  i_days numeric NOT NULL DEFAULT 0,
  a_days numeric NOT NULL DEFAULT 0,
  t_days numeric NOT NULL DEFAULT 0,
  pa_days numeric NOT NULL DEFAULT 0,
  ct_days numeric NOT NULL DEFAULT 0,
  pc_days numeric NOT NULL DEFAULT 0,
  l_days numeric NOT NULL DEFAULT 0,
  ds_days numeric NOT NULL DEFAULT 0,
  keterangan text NOT NULL DEFAULT '',
  source text NOT NULL DEFAULT 'hrms_getAbsensi',
  synced_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_att_monthly_recaps_ym_nik_uniq UNIQUE (year, month, norm_nik)
);

CREATE INDEX IF NOT EXISTS idx_staff_monthly_recaps_ym
  ON public.staff_attendance_monthly_recaps (year, month);

CREATE INDEX IF NOT EXISTS idx_staff_monthly_recaps_nik
  ON public.staff_attendance_monthly_recaps (norm_nik, year);

ALTER TABLE public.staff_attendance_monthly_recaps ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_att_monthly_recaps_admin_all" ON public.staff_attendance_monthly_recaps;
CREATE POLICY "staff_att_monthly_recaps_admin_all"
  ON public.staff_attendance_monthly_recaps
  FOR ALL
  TO authenticated
  USING ((SELECT public.is_portal_admin()))
  WITH CHECK ((SELECT public.is_portal_admin()));

-- 2. Performance Appraisals Table (Aspects 1-5 from /PA + Aspect 6 & HR finalization)
CREATE TABLE IF NOT EXISTS public.performance_appraisals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appraisal_year integer NOT NULL CHECK (appraisal_year >= 2020 AND appraisal_year <= 2100),
  employee_id uuid NULL,
  employee_no text NOT NULL DEFAULT '',
  norm_nik text NOT NULL,
  employee_name text NOT NULL DEFAULT '',
  department text NOT NULL DEFAULT '',
  position text NOT NULL DEFAULT '',
  company_entity text NOT NULL DEFAULT 'MITRA',
  scores jsonb NOT NULL DEFAULT '{}'::jsonb,
  aspect_1 integer NULL CHECK (aspect_1 IS NULL OR (aspect_1 >= 1 AND aspect_1 <= 25)),
  aspect_2 integer NULL CHECK (aspect_2 IS NULL OR (aspect_2 >= 1 AND aspect_2 <= 25)),
  aspect_3 integer NULL CHECK (aspect_3 IS NULL OR (aspect_3 >= 1 AND aspect_3 <= 10)),
  aspect_4 integer NULL CHECK (aspect_4 IS NULL OR (aspect_4 >= 1 AND aspect_4 <= 10)),
  aspect_5 integer NULL CHECK (aspect_5 IS NULL OR (aspect_5 >= 1 AND aspect_5 <= 10)),
  aspect_6 integer NULL CHECK (aspect_6 IS NULL OR (aspect_6 >= 1 AND aspect_6 <= 20)),
  attendance_1yr jsonb NOT NULL DEFAULT '{}'::jsonb,
  warnings jsonb NOT NULL DEFAULT '{}'::jsonb,
  prev_year_label text NOT NULL DEFAULT '',
  prev_year_score text NOT NULL DEFAULT '',
  prev_year_step text NOT NULL DEFAULT '',
  penilai_1 text NOT NULL DEFAULT '',
  penilai_2 text NOT NULL DEFAULT '',
  hrd_reviewer text NOT NULL DEFAULT '',
  total_score integer NULL,
  step_plus text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'finalized')),
  evaluator_user_id uuid NULL,
  evaluator_nik text NOT NULL DEFAULT '',
  evaluator_name text NOT NULL DEFAULT '',
  evaluator_notes text NOT NULL DEFAULT '',
  hr_notes text NOT NULL DEFAULT '',
  submitted_at timestamptz NULL,
  finalized_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT performance_appraisals_year_nik_uniq UNIQUE (appraisal_year, norm_nik)
);

CREATE INDEX IF NOT EXISTS idx_performance_appraisals_year_dept
  ON public.performance_appraisals (appraisal_year, department);

CREATE INDEX IF NOT EXISTS idx_performance_appraisals_status
  ON public.performance_appraisals (appraisal_year, status);

ALTER TABLE public.performance_appraisals ENABLE ROW LEVEL SECURITY;

-- 3. Helper: Department Scope Verification for /PA and HR Appraisal Review
CREATE OR REPLACE FUNCTION public.can_access_pa_department(p_department text DEFAULT '')
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_allowed boolean := false;
  v_uid uuid := auth.uid();
  v_username text := '';
  v_emp_nik text := '';
  v_display text := '';
  v_perm_map jsonb := '{}'::jsonb;
  v_scope_map jsonb := '{}'::jsonb;
  v_user_views jsonb := NULL;
  v_user_scope jsonb := NULL;
  v_target_dept text := upper(regexp_replace(TRIM(COALESCE(p_department, '')), '\s+', ' ', 'g'));
  v_dept_item text;
BEGIN
  SELECT public.is_portal_admin() INTO v_allowed;
  IF NOT COALESCE(v_allowed, false) THEN
    RETURN false;
  END IF;

  SELECT
    lower(regexp_replace(TRIM(COALESCE(alc.username, '')), '\s+', '', 'g')),
    lower(regexp_replace(TRIM(COALESCE(alc.employee_nik, '')), '\s+', '', 'g')),
    lower(TRIM(COALESCE(alc.display_name, '')))
  INTO v_username, v_emp_nik, v_display
  FROM public.admin_login_credentials alc
  WHERE (v_uid IS NOT NULL AND alc.auth_user_id = v_uid)
     OR (
       NULLIF(split_part(lower(COALESCE(auth.jwt() ->> 'email', '')), '@', 1), '') IS NOT NULL
       AND lower(COALESCE(alc.username, '')) = split_part(lower(COALESCE(auth.jwt() ->> 'email', '')), '@', 1)
     )
  LIMIT 1;

  -- Root Admin or legacy admin_users entry without restricted credentials
  IF v_username = 'admin' OR v_emp_nik = 'admin' OR v_display = 'administrator' OR (v_username = '' AND v_uid IS NOT NULL) THEN
    RETURN true;
  END IF;

  SELECT COALESCE(value, '{}'::jsonb) INTO v_perm_map
  FROM public.portal_settings WHERE key = 'user_menu_permissions_v1' LIMIT 1;

  v_user_views := COALESCE(
    v_perm_map -> v_emp_nik,
    v_perm_map -> v_username,
    v_perm_map -> (v_uid::text)
  );

  -- HR users with full Staff >> Performance Appraisal view access can inspect/finalize all departments
  IF jsonb_typeof(v_user_views) = 'array' AND v_user_views ? 'performanceAppraisal' THEN
    RETURN true;
  END IF;

  SELECT COALESCE(value, '{}'::jsonb) INTO v_scope_map
  FROM public.portal_settings WHERE key = 'user_pa_scopes_v1' LIMIT 1;

  v_user_scope := COALESCE(
    v_scope_map -> v_emp_nik,
    v_scope_map -> v_username,
    v_scope_map -> (v_uid::text)
  );

  IF jsonb_typeof(v_user_scope) = 'object' THEN
    IF COALESCE((v_user_scope ->> 'allDepartments')::boolean, false) THEN
      RETURN true;
    END IF;
    IF jsonb_typeof(v_user_scope -> 'departments') = 'array' THEN
      FOR v_dept_item IN
        SELECT upper(regexp_replace(TRIM(value), '\s+', ' ', 'g'))
        FROM jsonb_array_elements_text(v_user_scope -> 'departments')
      LOOP
        IF v_dept_item = '*' OR (v_target_dept <> '' AND v_dept_item = v_target_dept) THEN
          RETURN true;
        END IF;
      END LOOP;
    END IF;
    RETURN false;
  END IF;

  -- Legacy user with full HR views if no explicit PA scope restriction exists
  IF jsonb_typeof(v_user_views) IS NULL THEN
    RETURN true;
  END IF;

  RETURN false;
END;
$$;

DROP POLICY IF EXISTS "performance_appraisals_scoped_select" ON public.performance_appraisals;
CREATE POLICY "performance_appraisals_scoped_select"
  ON public.performance_appraisals
  FOR SELECT
  TO authenticated
  USING ((SELECT public.can_access_pa_department(department)));

DROP POLICY IF EXISTS "performance_appraisals_scoped_insert" ON public.performance_appraisals;
CREATE POLICY "performance_appraisals_scoped_insert"
  ON public.performance_appraisals
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.can_access_pa_department(department)));

DROP POLICY IF EXISTS "performance_appraisals_scoped_update" ON public.performance_appraisals;
CREATE POLICY "performance_appraisals_scoped_update"
  ON public.performance_appraisals
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.can_access_pa_department(department)))
  WITH CHECK ((SELECT public.can_access_pa_department(department)));

DROP POLICY IF EXISTS "performance_appraisals_admin_delete" ON public.performance_appraisals;
CREATE POLICY "performance_appraisals_admin_delete"
  ON public.performance_appraisals
  FOR DELETE
  TO authenticated
  USING ((SELECT public.is_portal_admin()) AND (SELECT public.can_access_pa_department(department)));

-- 4. Bulk Upsert Monthly Attendance Recaps RPC
CREATE OR REPLACE FUNCTION public.upsert_staff_monthly_recaps(p_rows jsonb DEFAULT '[]'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_allowed boolean := false;
  v_item jsonb;
  v_count integer := 0;
BEGIN
  SELECT public.is_portal_admin() INTO v_allowed;
  IF NOT COALESCE(v_allowed, false) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(p_rows) <> 'array' THEN
    RETURN jsonb_build_object('ok', true, 'upserted', 0);
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_rows)
  LOOP
    INSERT INTO public.staff_attendance_monthly_recaps (
      year, month, employee_no, norm_nik, employee_name, department, company_entity,
      h_days, s_days, i_days, a_days, t_days, pa_days, ct_days, pc_days, l_days, ds_days,
      keterangan, source, synced_at, updated_at
    )
    VALUES (
      GREATEST(2020, LEAST(2100, COALESCE((v_item ->> 'year')::integer, 2026))),
      GREATEST(1, LEAST(12, COALESCE((v_item ->> 'month')::integer, 1))),
      TRIM(COALESCE(v_item ->> 'employee_no', '')),
      upper(regexp_replace(TRIM(COALESCE(v_item ->> 'norm_nik', v_item ->> 'employee_no', '')), '\s+', '', 'g')),
      TRIM(COALESCE(v_item ->> 'employee_name', '')),
      TRIM(COALESCE(v_item ->> 'department', '')),
      TRIM(COALESCE(v_item ->> 'company_entity', 'MITRA')),
      COALESCE((v_item ->> 'h_days')::numeric, 0),
      COALESCE((v_item ->> 's_days')::numeric, 0),
      COALESCE((v_item ->> 'i_days')::numeric, 0),
      COALESCE((v_item ->> 'a_days')::numeric, 0),
      COALESCE((v_item ->> 't_days')::numeric, 0),
      COALESCE((v_item ->> 'pa_days')::numeric, 0),
      COALESCE((v_item ->> 'ct_days')::numeric, 0),
      COALESCE((v_item ->> 'pc_days')::numeric, 0),
      COALESCE((v_item ->> 'l_days')::numeric, 0),
      COALESCE((v_item ->> 'ds_days')::numeric, 0),
      COALESCE(v_item ->> 'keterangan', ''),
      COALESCE(NULLIF(TRIM(v_item ->> 'source'), ''), 'hrms_getAbsensi'),
      now(),
      now()
    )
    ON CONFLICT (year, month, norm_nik) DO UPDATE SET
      employee_no = COALESCE(NULLIF(EXCLUDED.employee_no, ''), staff_attendance_monthly_recaps.employee_no),
      employee_name = COALESCE(NULLIF(EXCLUDED.employee_name, ''), staff_attendance_monthly_recaps.employee_name),
      department = COALESCE(NULLIF(EXCLUDED.department, ''), staff_attendance_monthly_recaps.department),
      company_entity = COALESCE(NULLIF(EXCLUDED.company_entity, ''), staff_attendance_monthly_recaps.company_entity),
      h_days = EXCLUDED.h_days,
      s_days = EXCLUDED.s_days,
      i_days = EXCLUDED.i_days,
      a_days = EXCLUDED.a_days,
      t_days = EXCLUDED.t_days,
      pa_days = EXCLUDED.pa_days,
      ct_days = EXCLUDED.ct_days,
      pc_days = EXCLUDED.pc_days,
      l_days = EXCLUDED.l_days,
      ds_days = EXCLUDED.ds_days,
      keterangan = EXCLUDED.keterangan,
      source = EXCLUDED.source,
      synced_at = now(),
      updated_at = now();
    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'upserted', v_count);
END;
$$;

GRANT EXECUTE ON FUNCTION public.can_access_pa_department(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_staff_monthly_recaps(jsonb) TO authenticated;

ANALYZE public.staff_attendance_monthly_recaps;
ANALYZE public.performance_appraisals;
NOTIFY pgrst, 'reload schema';
