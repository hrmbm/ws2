-- HR&GA Workspace v31: Safe Idempotent Repair for Skipped v29 Objects
-- Completes performance_appraisals table, v30 can_access_pa_record RLS policies,
-- upsert_staff_monthly_recaps RPC, and grants WITHOUT altering existing v14-v28 RPCs
-- or overwriting the 1,862 Jan-Nov 2026 rows in staff_attendance_monthly_recaps.

-- 1. Ensure performance_appraisals table & indexes exist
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

-- 2. Attach v30 Cross-Dept & Specific-NIK Scoped RLS Policies to performance_appraisals
DROP POLICY IF EXISTS "performance_appraisals_scoped_select" ON public.performance_appraisals;
CREATE POLICY "performance_appraisals_scoped_select"
  ON public.performance_appraisals
  FOR SELECT
  TO authenticated
  USING ((SELECT public.can_access_pa_record(department, COALESCE(NULLIF(norm_nik, ''), employee_no))));

DROP POLICY IF EXISTS "performance_appraisals_scoped_insert" ON public.performance_appraisals;
CREATE POLICY "performance_appraisals_scoped_insert"
  ON public.performance_appraisals
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.can_access_pa_record(department, COALESCE(NULLIF(norm_nik, ''), employee_no))));

DROP POLICY IF EXISTS "performance_appraisals_scoped_update" ON public.performance_appraisals;
CREATE POLICY "performance_appraisals_scoped_update"
  ON public.performance_appraisals
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.can_access_pa_record(department, COALESCE(NULLIF(norm_nik, ''), employee_no))))
  WITH CHECK ((SELECT public.can_access_pa_record(department, COALESCE(NULLIF(norm_nik, ''), employee_no))));

DROP POLICY IF EXISTS "performance_appraisals_admin_delete" ON public.performance_appraisals;
CREATE POLICY "performance_appraisals_admin_delete"
  ON public.performance_appraisals
  FOR DELETE
  TO authenticated
  USING ((SELECT public.is_portal_admin()) AND (SELECT public.can_access_pa_record(department, COALESCE(NULLIF(norm_nik, ''), employee_no))));

-- 3. Ensure Bulk Upsert Monthly Attendance Recaps RPC exists (from v29)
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

-- 4. Lock down anon & ensure clean authenticated grants
REVOKE ALL ON TABLE public.performance_appraisals FROM anon;
REVOKE ALL ON TABLE public.staff_attendance_monthly_recaps FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.performance_appraisals TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.staff_attendance_monthly_recaps TO authenticated;

REVOKE EXECUTE ON FUNCTION public.can_access_pa_record(text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.can_access_pa_department(text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.upsert_staff_monthly_recaps(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_pa_record(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_pa_department(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_staff_monthly_recaps(jsonb) TO authenticated;

ANALYZE public.performance_appraisals;
ANALYZE public.staff_attendance_monthly_recaps;
NOTIFY pgrst, 'reload schema';
