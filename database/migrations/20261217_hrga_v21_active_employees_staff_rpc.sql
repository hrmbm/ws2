-- ============================================================================
-- HR&GA Workspace v21 — Active-Only Staff Summary & Canonical Active Sync
-- Aligns backend Staff Attendance Summary RPC and is_employee_active() with
-- the live public.employees.is_active + employment_status schema.
-- Safe & idempotent: preserves live replace_employees_from_hrms_rpc,
-- get_staff_attendance_computed_rpc, get_staff_meal_report_rpc, and
-- get_workspace_dashboard_bundle already using public.is_employee_active().
-- ============================================================================

ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.is_employee_active(
  p_is_active boolean,
  p_status text DEFAULT ''::text
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT COALESCE(p_is_active, true)
    AND NOT (
      upper(trim(coalesce(p_status, ''))) ~ '(NON\s*-?\s*AKTIF|TIDAK\s*-?\s*AKTIF|INACTIVE|RESIGN|KELUAR|BERHENTI|TERMINATED|PHK|PENSIUN|OFFBOARDED)'
      OR upper(regexp_replace(trim(coalesce(p_status, '')), '\s+', ' ', 'g')) IN ('OFF', 'OUT', 'EX')
    );
$$;

-- Sync persisted is_active flag with canonical active-status rule
UPDATE public.employees
SET is_active = public.is_employee_active(true, employment_status)
WHERE is_active IS DISTINCT FROM public.is_employee_active(true, employment_status);

-- ----------------------------------------------------------------------------
-- Staff Attendance Summary RPC (v21: active employees only)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_staff_attendance_summary_rpc(
  p_start_date date,
  p_end_date date,
  p_entity text DEFAULT 'ALL'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_allowed boolean := false;
  v_entity text := upper(coalesce(nullif(trim(p_entity), ''), 'ALL'));
  v_rows jsonb := '[]'::jsonb;
  v_pending_total integer := 0;
  v_confirmed_total integer := 0;
BEGIN
  SELECT public.is_portal_admin() INTO v_allowed;
  IF NOT COALESCE(v_allowed, false) THEN
    RAISE EXCEPTION 'permission denied for get_staff_attendance_summary_rpc' USING ERRCODE = '42501';
  END IF;

  WITH non_driver_emps AS (
    SELECT
      e.employee_no,
      e.full_name,
      e.department,
      e.company_entity,
      e.home_base,
      public.att_norm_nik(e.employee_no) AS nik_key
    FROM public.employees e
    WHERE public.is_employee_active(e.is_active, e.employment_status)
      AND upper(coalesce(e.employee_no, '')) NOT LIKE '%ADMIN%'
      AND coalesce(e.position, '') !~* '(SOPIR|DRIVER)'
      AND coalesce(e.department, '') !~* '(SOPIR|DRIVER)'
      AND (
        v_entity = 'ALL'
        OR (v_entity = 'REHOLZ' AND upper(coalesce(e.company_entity, '') || ' ' || coalesce(e.department, '')) ~* '(REHOLZ|RADIN|RML)')
        OR (v_entity = 'MITRA' AND upper(coalesce(e.company_entity, '') || ' ' || coalesce(e.department, '')) !~* '(REHOLZ|RADIN|RML)')
      )
  ),
  ev_counts AS (
    SELECT
      public.att_norm_nik(r.employee_no) AS nik_key,
      count(DISTINCT r.work_date) AS punched_days,
      max(r.work_date) AS latest_punch_date
    FROM public.attendance_raw_events r
    WHERE COALESCE(r.is_exception, false) = false
      AND r.work_date >= p_start_date
      AND r.work_date <= p_end_date
    GROUP BY 1
  ),
  rev_counts AS (
    SELECT
      public.att_norm_nik(s.employee_no) AS nik_key,
      count(*) FILTER (WHERE s.is_confirmed) AS confirmed_days,
      count(*) FILTER (WHERE NOT coalesce(s.is_confirmed, false) AND upper(coalesce(s.final_code, '')) = 'PERLU_PEMERIKSAAN_HR') AS pending_days
    FROM public.staff_attendance_reviews s
    WHERE s.work_date >= p_start_date
      AND s.work_date <= p_end_date
    GROUP BY 1
  ),
  ov_counts AS (
    SELECT
      public.att_norm_nik(m.employee_no) AS nik_key,
      count(*) AS override_days
    FROM public.staff_meal_overrides m
    WHERE m.work_date >= p_start_date
      AND m.work_date <= p_end_date
    GROUP BY 1
  ),
  merged AS (
    SELECT
      n.employee_no,
      n.full_name,
      n.department,
      n.company_entity,
      n.home_base,
      coalesce(ev.punched_days, 0)::int AS punched_days,
      ev.latest_punch_date,
      coalesce(rv.confirmed_days, 0)::int AS confirmed_days,
      coalesce(rv.pending_days, 0)::int AS pending_days,
      coalesce(ov.override_days, 0)::int AS override_days
    FROM non_driver_emps n
    LEFT JOIN ev_counts ev ON ev.nik_key = n.nik_key
    LEFT JOIN rev_counts rv ON rv.nik_key = n.nik_key
    LEFT JOIN ov_counts ov ON ov.nik_key = n.nik_key
    ORDER BY n.full_name ASC
  )
  SELECT
    coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb),
    coalesce(sum(m.pending_days), 0)::int,
    coalesce(sum(m.confirmed_days), 0)::int
  INTO v_rows, v_pending_total, v_confirmed_total
  FROM merged m;

  RETURN jsonb_build_object(
    'start_date', p_start_date,
    'end_date', p_end_date,
    'entity', v_entity,
    'pending_total', v_pending_total,
    'confirmed_total', v_confirmed_total,
    'rows', v_rows
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_employee_active(boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_employee_active(boolean, text) TO authenticated;
REVOKE ALL ON FUNCTION public.get_staff_attendance_summary_rpc(date, date, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_staff_attendance_summary_rpc(date, date, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
