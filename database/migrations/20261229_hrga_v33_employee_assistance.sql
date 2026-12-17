-- HR&GA Workspace v33: Attendance Suite -> Employee Asistance
-- Creates table public.employee_assistance_records + RLS + get_employee_assistance_bundle_rpc
-- Auto-detects employees with >= 3 days Sakit ('S') or >= 1 day Mangkir ('A') from computed attendance records
-- while supporting manual entries, multiple follow-ups (Engagement, Teguran Lisan, Surat Peringatan), feedback, and notes.

CREATE TABLE IF NOT EXISTS public.employee_assistance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NULL,
  employee_no text NOT NULL DEFAULT '',
  norm_nik text NOT NULL DEFAULT '',
  employee_name text NOT NULL DEFAULT '',
  department text NOT NULL DEFAULT '',
  alert_type text NOT NULL,
  alert_source text NOT NULL DEFAULT 'manual' CHECK (alert_source IN ('auto', 'manual')),
  trigger_code text NOT NULL DEFAULT 'MANUAL' CHECK (trigger_code IN ('S', 'A', 'MANUAL')),
  trigger_count numeric NOT NULL DEFAULT 0,
  trigger_dates jsonb NOT NULL DEFAULT '[]'::jsonb,
  period_key text NOT NULL DEFAULT '',
  follow_ups jsonb NOT NULL DEFAULT '[]'::jsonb,
  feedback text NOT NULL DEFAULT '',
  feedback_date date NULL,
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'closed', 'dismissed')),
  created_by text NULL,
  updated_by text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_employee_assistance_auto_uniq
  ON public.employee_assistance_records (norm_nik, period_key, trigger_code)
  WHERE alert_source = 'auto';

CREATE INDEX IF NOT EXISTS idx_employee_assistance_period_status
  ON public.employee_assistance_records (period_key, status, updated_at DESC);

ALTER TABLE public.employee_assistance_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS employee_assistance_admin_select ON public.employee_assistance_records;
CREATE POLICY employee_assistance_admin_select
  ON public.employee_assistance_records
  FOR SELECT
  TO authenticated
  USING ((SELECT public.is_portal_admin()));

DROP POLICY IF EXISTS employee_assistance_admin_insert ON public.employee_assistance_records;
CREATE POLICY employee_assistance_admin_insert
  ON public.employee_assistance_records
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.is_portal_admin()));

DROP POLICY IF EXISTS employee_assistance_admin_update ON public.employee_assistance_records;
CREATE POLICY employee_assistance_admin_update
  ON public.employee_assistance_records
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_portal_admin()))
  WITH CHECK ((SELECT public.is_portal_admin()));

DROP POLICY IF EXISTS employee_assistance_admin_delete ON public.employee_assistance_records;
CREATE POLICY employee_assistance_admin_delete
  ON public.employee_assistance_records
  FOR DELETE
  TO authenticated
  USING ((SELECT public.is_portal_admin()));

REVOKE ALL ON public.employee_assistance_records FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.employee_assistance_records TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_employee_assistance_bundle_rpc(
  p_start_date date DEFAULT NULL,
  p_end_date date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_allowed boolean := false;
  v_today date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_end date := COALESCE(p_end_date, v_today);
  v_start date := COALESCE(p_start_date, date_trunc('month', COALESCE(p_end_date, v_today))::date);
  v_period_key text;
  v_comp jsonb := '{}'::jsonb;
  v_candidates jsonb := '[]'::jsonb;
  v_records jsonb := '[]'::jsonb;
  v_employees jsonb := '[]'::jsonb;
BEGIN
  SELECT public.is_portal_admin() INTO v_allowed;
  IF NOT COALESCE(v_allowed, false) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  IF v_end < v_start THEN
    v_end := v_start;
  END IF;

  v_period_key := to_char(v_start, 'YYYY-MM-DD') || '__' || to_char(v_end, 'YYYY-MM-DD');

  SET LOCAL work_mem = '32MB';

  v_comp := public.get_staff_attendance_computed_rpc(v_start, v_end, 'ALL', 'report');

  WITH summary_rows AS (
    SELECT
      (s ->> 'employee_id') AS emp_id_text,
      COALESCE(s ->> 'employee_no', '') AS employee_no,
      public.att_norm_nik(COALESCE(NULLIF(s ->> 'norm_nik', ''), s ->> 'employee_no', '')) AS norm_nik,
      COALESCE(s ->> 'employee_name', '') AS employee_name,
      COALESCE(s ->> 'department', '') AS department,
      COALESCE(s -> 'days', '[]'::jsonb) AS days_json
    FROM jsonb_array_elements(COALESCE(v_comp -> 'summaries', '[]'::jsonb)) AS s
  ),
  day_counts AS (
    SELECT
      sr.emp_id_text,
      sr.employee_no,
      sr.norm_nik,
      sr.employee_name,
      sr.department,
      COALESCE(
        array_agg(d ->> 'work_date' ORDER BY d ->> 'work_date')
        FILTER (WHERE upper(COALESCE(d ->> 'code', '')) = 'S'),
        ARRAY[]::text[]
      ) AS s_dates,
      COALESCE(
        array_agg(d ->> 'work_date' ORDER BY d ->> 'work_date')
        FILTER (WHERE upper(COALESCE(d ->> 'code', '')) = 'A'),
        ARRAY[]::text[]
      ) AS a_dates
    FROM summary_rows sr
    LEFT JOIN LATERAL jsonb_array_elements(sr.days_json) AS d ON true
    GROUP BY sr.emp_id_text, sr.employee_no, sr.norm_nik, sr.employee_name, sr.department
  ),
  alerts_expanded AS (
    SELECT
      NULLIF(dc.emp_id_text, '') AS employee_id,
      dc.employee_no,
      dc.norm_nik,
      dc.employee_name,
      dc.department,
      'Sakit >= 3 Hari'::text AS alert_type,
      'S'::text AS trigger_code,
      cardinality(dc.s_dates)::int AS trigger_count,
      to_jsonb(dc.s_dates) AS trigger_dates,
      v_period_key AS period_key
    FROM day_counts dc
    WHERE cardinality(dc.s_dates) >= 3
    UNION ALL
    SELECT
      NULLIF(dc.emp_id_text, '') AS employee_id,
      dc.employee_no,
      dc.norm_nik,
      dc.employee_name,
      dc.department,
      'Mangkir (A) >= 1 Hari'::text AS alert_type,
      'A'::text AS trigger_code,
      cardinality(dc.a_dates)::int AS trigger_count,
      to_jsonb(dc.a_dates) AS trigger_dates,
      v_period_key AS period_key
    FROM day_counts dc
    WHERE cardinality(dc.a_dates) >= 1
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'employee_id', ae.employee_id,
        'employee_no', ae.employee_no,
        'norm_nik', ae.norm_nik,
        'employee_name', ae.employee_name,
        'department', ae.department,
        'alert_type', ae.alert_type,
        'alert_source', 'auto',
        'trigger_code', ae.trigger_code,
        'trigger_count', ae.trigger_count,
        'trigger_dates', ae.trigger_dates,
        'period_key', ae.period_key
      )
      ORDER BY ae.trigger_code ASC, ae.trigger_count DESC, ae.employee_name ASC
    ),
    '[]'::jsonb
  )
  INTO v_candidates
  FROM alerts_expanded ae;

  SELECT COALESCE(
    jsonb_agg(to_jsonb(r) ORDER BY r.updated_at DESC, r.created_at DESC, r.employee_name ASC),
    '[]'::jsonb
  )
  INTO v_records
  FROM public.employee_assistance_records r;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', e.id,
        'employee_no', COALESCE(e.employee_no, ''),
        'norm_nik', public.att_norm_nik(COALESCE(e.employee_no, '')),
        'full_name', COALESCE(e.full_name, ''),
        'department', COALESCE(e.department, '')
      )
      ORDER BY e.full_name ASC, e.employee_no ASC
    ),
    '[]'::jsonb
  )
  INTO v_employees
  FROM public.employees e
  WHERE COALESCE(e.is_active, true) = true
    AND lower(COALESCE(e.employment_status, 'active')) NOT IN ('resign', 'resigned', 'inactive', 'terminated', 'nonaktif');

  RETURN jsonb_build_object(
    'version', 'v33',
    'window', jsonb_build_object(
      'startDate', to_char(v_start, 'YYYY-MM-DD'),
      'endDate', to_char(v_end, 'YYYY-MM-DD'),
      'periodKey', v_period_key
    ),
    'candidates', COALESCE(v_candidates, '[]'::jsonb),
    'records', COALESCE(v_records, '[]'::jsonb),
    'activeEmployees', COALESCE(v_employees, '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_employee_assistance_bundle_rpc(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_employee_assistance_bundle_rpc(date, date) TO authenticated, service_role;

ANALYZE public.employee_assistance_records;
NOTIFY pgrst, 'reload schema';
