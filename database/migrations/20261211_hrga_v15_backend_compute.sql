-- ============================================================================
-- HR&GA Workspace v15 — Backend Compute Offload & Composite Index Migration
-- Safe, idempotent migration: moves heavy aggregations (Staff Attendance
-- Summary, Stationery Periodik/Purchase Plan, Recruitment Tracking Funnel)
-- into PostgreSQL RPCs guarded by public.is_portal_admin().
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_att_raw_source_date
  ON public.attendance_raw_events (source_type, work_date DESC);

CREATE INDEX IF NOT EXISTS idx_att_raw_emp_date
  ON public.attendance_raw_events (employee_no, work_date DESC);

CREATE INDEX IF NOT EXISTS idx_stk_mov_item_txdate
  ON public.stationery_movements (item_code, tx_type, tx_date DESC);

-- ----------------------------------------------------------------------------
-- 1. Staff Attendance Summary RPC (per-employee & date counts computed in SQL)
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
  IF NOT v_allowed THEN
    RAISE EXCEPTION 'permission denied for get_staff_attendance_summary_rpc' USING ERRCODE = '42501';
  END IF;

  WITH non_driver_emps AS (
    SELECT
      e.employee_no,
      e.full_name,
      e.department,
      e.company_entity,
      e.home_base,
      upper(regexp_replace(coalesce(e.employee_no, ''), '\s+', '', 'g')) AS nik_key
    FROM public.employees e
    WHERE upper(coalesce(e.employee_no, '')) NOT LIKE '%ADMIN%'
      AND coalesce(e.position, '') !~* '(SOPIR|DRIVER)'
      AND coalesce(e.department, '') !~* '(SOPIR|DRIVER)'
      AND (
        v_entity = 'ALL'
        OR (v_entity = 'REHOLZ' AND coalesce(e.company_entity, '') ~* '(RADIN|REHOLZ)')
        OR (v_entity = 'MITRA' AND coalesce(e.company_entity, '') !~* '(RADIN|REHOLZ)')
      )
  ),
  ev_counts AS (
    SELECT
      upper(regexp_replace(coalesce(r.employee_no, ''), '\s+', '', 'g')) AS nik_key,
      count(DISTINCT r.work_date) AS punched_days,
      max(r.work_date) AS latest_punch_date
    FROM public.attendance_raw_events r
    WHERE r.is_exception = false
      AND r.work_date >= p_start_date
      AND r.work_date <= p_end_date
    GROUP BY 1
  ),
  rev_counts AS (
    SELECT
      upper(regexp_replace(coalesce(s.employee_no, ''), '\s+', '', 'g')) AS nik_key,
      count(*) FILTER (WHERE s.is_confirmed) AS confirmed_days,
      count(*) FILTER (WHERE NOT coalesce(s.is_confirmed, false) AND upper(coalesce(s.final_code, '')) = 'PERLU_PEMERIKSAAN_HR') AS pending_days
    FROM public.staff_attendance_reviews s
    WHERE s.work_date >= p_start_date
      AND s.work_date <= p_end_date
    GROUP BY 1
  ),
  ov_counts AS (
    SELECT
      upper(regexp_replace(coalesce(m.employee_no, ''), '\s+', '', 'g')) AS nik_key,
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

REVOKE ALL ON FUNCTION public.get_staff_attendance_summary_rpc(date, date, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_staff_attendance_summary_rpc(date, date, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Stationery / ATK Periodik & Purchase Deficit Bundle RPC (SQL-computed)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_stationery_periodik_bundle(
  p_month text DEFAULT NULL,
  p_horizon text DEFAULT '2w'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_allowed boolean := false;
  v_month text := coalesce(nullif(trim(p_month), ''), to_char(current_date, 'YYYY-MM'));
  v_month_start date;
  v_month_end date;
  v_horizon_days integer := CASE lower(coalesce(p_horizon, '2w'))
    WHEN '1w' THEN 7
    WHEN '1m' THEN 30
    ELSE 14
  END;
  v_items jsonb := '[]'::jsonb;
  v_dept_out jsonb := '[]'::jsonb;
BEGIN
  SELECT public.is_portal_admin() INTO v_allowed;
  IF NOT v_allowed THEN
    RAISE EXCEPTION 'permission denied for get_stationery_periodik_bundle' USING ERRCODE = '42501';
  END IF;

  v_month_start := to_date(v_month || '-01', 'YYYY-MM-DD');
  v_month_end := (v_month_start + interval '1 month - 1 day')::date;

  WITH item_mov AS (
    SELECT
      m.item_code,
      coalesce(sum(CASE WHEN m.tx_type = 'IN' THEN m.qty ELSE 0 END), 0) AS in_qty,
      coalesce(sum(CASE WHEN m.tx_type = 'OUT' THEN m.qty ELSE 0 END), 0) AS out_qty,
      coalesce(sum(CASE WHEN m.tx_type = 'ADJUSTMENT' THEN m.qty ELSE 0 END), 0) AS adj_qty,
      count(*) FILTER (WHERE m.tx_type = 'OUT') AS out_freq
    FROM public.stationery_movements m
    WHERE m.tx_date >= v_month_start AND m.tx_date <= v_month_end
    GROUP BY m.item_code
  ),
  ranked AS (
    SELECT
      si.id,
      si.item_code,
      si.item_name,
      si.unit,
      si.purchase_unit,
      coalesce(si.conversion_qty, 1) AS conversion_qty,
      coalesce(si.opening_stock, 0) AS opening_stock,
      coalesce(si.current_stock, 0) AS current_stock,
      coalesce(si.min_stock, 2) AS min_stock,
      coalesce(im.in_qty, 0) AS period_in_qty,
      coalesce(im.out_qty, 0) AS period_out_qty,
      coalesce(im.adj_qty, 0) AS period_adj_qty,
      coalesce(im.out_freq, 0) AS period_out_freq,
      greatest(0, ceil((coalesce(im.out_qty, 0) / 30.0) * v_horizon_days)::numeric - coalesce(si.current_stock, 0)) AS suggested_deficit,
      row_number() OVER (ORDER BY coalesce(im.out_qty, 0) DESC, coalesce(im.out_freq, 0) DESC, si.item_name ASC) AS usage_rank
    FROM public.stationery_items si
    LEFT JOIN item_mov im ON im.item_code = si.item_code
    WHERE coalesce(si.is_active, true) = true
  )
  SELECT coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) INTO v_items FROM ranked r;

  SELECT coalesce(jsonb_agg(to_jsonb(d)), '[]'::jsonb)
  INTO v_dept_out
  FROM (
    SELECT
      coalesce(nullif(trim(sloc_canonical), ''), nullif(trim(sloc_raw), ''), 'UMUM') AS department,
      count(*)::int AS tx_count,
      coalesce(sum(qty), 0) AS total_out_qty
    FROM public.stationery_movements
    WHERE tx_type = 'OUT'
      AND tx_date >= v_month_start
      AND tx_date <= v_month_end
    GROUP BY 1
    ORDER BY total_out_qty DESC
  ) d;

  RETURN jsonb_build_object(
    'month', v_month,
    'horizon_days', v_horizon_days,
    'items', v_items,
    'dept_out', v_dept_out
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_stationery_periodik_bundle(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_stationery_periodik_bundle(text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Recruitment Tracking & Funnel Aggregation RPC (SQL-computed)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_recruitment_tracking_summary(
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
  v_cv_total bigint := 0;
  v_stage1_total bigint := 0;
  v_invited_total bigint := 0;
  v_submitted_total bigint := 0;
  v_interview_total bigint := 0;
  v_hired_total bigint := 0;
  v_by_position jsonb := '[]'::jsonb;
BEGIN
  SELECT public.is_portal_admin() INTO v_allowed;
  IF NOT v_allowed THEN
    RAISE EXCEPTION 'permission denied for get_recruitment_tracking_summary' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(sum(screening_count), 0)::bigint
  INTO v_cv_total
  FROM public.cv_screenings
  WHERE (p_start_date IS NULL OR screening_date >= p_start_date)
    AND (p_end_date IS NULL OR screening_date <= p_end_date);

  SELECT count(*)::bigint
  INTO v_stage1_total
  FROM public.candidate_stage1_applications
  WHERE (p_start_date IS NULL OR created_at::date >= p_start_date)
    AND (p_end_date IS NULL OR created_at::date <= p_end_date);

  SELECT count(*)::bigint
  INTO v_invited_total
  FROM public.invited_candidates
  WHERE (p_start_date IS NULL OR invite_date >= p_start_date)
    AND (p_end_date IS NULL OR invite_date <= p_end_date);

  SELECT count(*)::bigint
  INTO v_submitted_total
  FROM public.applicants
  WHERE (p_start_date IS NULL OR created_at::date >= p_start_date)
    AND (p_end_date IS NULL OR created_at::date <= p_end_date);

  SELECT
    count(*)::bigint,
    count(*) FILTER (WHERE coalesce(decision, '') ~* '^(hired|diterima|lulus|lolos|pass|accepted)$')::bigint
  INTO v_interview_total, v_hired_total
  FROM public.candidate_interviews
  WHERE (p_start_date IS NULL OR coalesce(interview_date, created_at::date) >= p_start_date)
    AND (p_end_date IS NULL OR coalesce(interview_date, created_at::date) <= p_end_date);

  SELECT coalesce(jsonb_agg(to_jsonb(p)), '[]'::jsonb)
  INTO v_by_position
  FROM (
    SELECT
      coalesce(nullif(trim(position), ''), 'Unspecified') AS position,
      count(*)::bigint AS applicant_count
    FROM public.applicants
    WHERE (p_start_date IS NULL OR created_at::date >= p_start_date)
      AND (p_end_date IS NULL OR created_at::date <= p_end_date)
    GROUP BY 1
    ORDER BY applicant_count DESC
    LIMIT 25
  ) p;

  RETURN jsonb_build_object(
    'cv_screened', v_cv_total,
    'stage1_leads', v_stage1_total,
    'invited', v_invited_total,
    'submitted', v_submitted_total,
    'interviewed', v_interview_total,
    'hired', v_hired_total,
    'by_position', v_by_position
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_recruitment_tracking_summary(date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_recruitment_tracking_summary(date, date) TO authenticated;

ANALYZE public.attendance_raw_events;
ANALYZE public.staff_attendance_reviews;
ANALYZE public.staff_meal_overrides;
ANALYZE public.stationery_movements;
