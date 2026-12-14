-- ============================================================================
-- HR&GA Workspace v16 — Fixes:
-- 1. Allow 'laporan_absensi_sync' in attendance_upload_batches_source_type_check
-- 2. Align public.get_workspace_dashboard_bundle(p_month) 1-to-1 with client
--    Recruitment, PKWT, Staff Attendance (Today/Jakarta), Driver, & ATK logic.
-- ============================================================================

ALTER TABLE public.attendance_upload_batches
  DROP CONSTRAINT IF EXISTS attendance_upload_batches_source_type_check;

ALTER TABLE public.attendance_upload_batches
  ADD CONSTRAINT attendance_upload_batches_source_type_check
  CHECK (
    source_type = ANY (
      ARRAY[
        'laporan_absensi_sync'::text,
        'mitra_transaksi'::text,
        'mitra_presensi'::text,
        'radin_xlsx'::text,
        'cuti_xlsx'::text,
        'employee_xlsx'::text,
        'holiday_xlsx'::text
      ]
    )
  );

CREATE OR REPLACE FUNCTION public.get_workspace_dashboard_bundle(p_month text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
  v_allowed boolean := false;
  v_today date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_month_start date := date_trunc('month', v_today)::date;
  v_next_month_end date := (date_trunc('month', v_today) + interval '2 month - 1 day')::date;

  v_settings jsonb := '{}'::jsonb;
  v_mat_meta jsonb := '{}'::jsonb;
  v_excluded_driver_names text[] := ARRAY['SIKUS'];
  v_excluded_att_niks text[] := ARRAY[]::text[];
  v_purchase_horizon text := '1w';
  v_horizon_days integer := 7;
  v_fast_max_rank integer := 30;
  v_auto_no_punch text := 'PERLU_PEMERIKSAAN_HR';

  v_total_candidates bigint := 0;
  v_submitted_forms bigint := 0;
  v_total_leads bigint := 0;
  v_leads_recommended bigint := 0;
  v_awaiting_disc bigint := 0;
  v_awaiting_interview bigint := 0;
  v_uninvited_forms bigint := 0;
  v_recruitment_attention bigint := 0;

  v_total_employees bigint := 0;
  v_staff_count bigint := 0;
  v_driver_count bigint := 0;
  v_expiring_contracts bigint := 0;
  v_pass_final bigint := 0;
  v_invited_count bigint := 0;
  v_vehicle_count bigint := 0;
  v_vehicle_trips bigint := 0;
  v_atk_items bigint := 0;
  v_atk_restock bigint := 0;
  v_atk_drafts bigint := 0;
  v_staff_pending bigint := 0;
  v_today_is_offday boolean := false;
BEGIN
  SELECT public.is_portal_admin() INTO v_allowed;
  IF NOT COALESCE(v_allowed, false) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  SELECT value INTO v_settings
  FROM public.portal_settings
  WHERE key = 'hrga_ops_settings_v1'
  LIMIT 1;

  SELECT value INTO v_mat_meta
  FROM public.portal_settings
  WHERE key = 'hrga_atk_material_meta_v1'
  LIMIT 1;

  IF jsonb_typeof(v_settings -> 'driver' -> 'excludedDriverNames') = 'array' THEN
    SELECT COALESCE(array_agg(upper(regexp_replace(trim(val), '\s+', ' ', 'g'))), ARRAY['SIKUS'])
    INTO v_excluded_driver_names
    FROM jsonb_array_elements_text(v_settings -> 'driver' -> 'excludedDriverNames') AS val
    WHERE trim(val) <> '';
  END IF;

  IF jsonb_typeof(v_settings -> 'attendance' -> 'mealExceptions') = 'array' THEN
    SELECT COALESCE(array_agg(upper(regexp_replace(COALESCE(x ->> 'employee_no', ''), '\s+', '', 'g'))), ARRAY[]::text[])
    INTO v_excluded_att_niks
    FROM jsonb_array_elements(v_settings -> 'attendance' -> 'mealExceptions') AS x
    WHERE COALESCE((x ->> 'excludeAttendance')::boolean, false) = true
      AND trim(COALESCE(x ->> 'employee_no', '')) <> '';
  END IF;

  v_purchase_horizon := lower(COALESCE(NULLIF(trim(v_settings -> 'stationery' ->> 'purchaseHorizon'), ''), '1w'));
  v_horizon_days := CASE v_purchase_horizon
    WHEN '2w' THEN 14
    WHEN '1m' THEN 30
    ELSE 7
  END;
  v_fast_max_rank := GREATEST(1, COALESCE((v_settings -> 'stationery' -> 'frequencyTiers' ->> 'fastMaxRank')::integer, 30));
  v_auto_no_punch := upper(COALESCE(NULLIF(trim(v_settings -> 'attendance' ->> 'autoMarkNoPunchAs'), ''), 'PERLU_PEMERIKSAAN_HR'));

  -- Recruitment metrics (aligned 1:1 with buildDashboardAttentionItems)
  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE stage IN ('application_submitted', 'disc_completed', 'stage4_pending', 'os_sent', 'hired')),
    COUNT(*) FILTER (WHERE stage = 'application_submitted'),
    COUNT(*) FILTER (
      WHERE stage = 'disc_completed'
        AND NOT EXISTS (SELECT 1 FROM public.candidate_interviews ci WHERE ci.applicant_id = applicants.id)
    ),
    COUNT(*) FILTER (
      WHERE stage IN ('application_submitted', 'disc_completed')
        AND NOT EXISTS (SELECT 1 FROM public.invited_candidates ic WHERE ic.linked_applicant_id = applicants.id)
    )
  INTO v_total_candidates, v_submitted_forms, v_awaiting_disc, v_awaiting_interview, v_uninvited_forms
  FROM public.applicants;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (
      WHERE upper(COALESCE(recommendation, '')) IN ('RECOMMENDED', 'REKOMENDASI', 'DISARANKAN', 'QUALIFIED', 'LOLOS')
        AND NOT EXISTS (SELECT 1 FROM public.invited_candidates ic WHERE ic.linked_stage1_id = candidate_stage1_applications.id)
    )
  INTO v_total_leads, v_leads_recommended
  FROM public.candidate_stage1_applications;

  v_recruitment_attention := v_leads_recommended + v_awaiting_disc
    + CASE WHEN v_awaiting_interview > 0 THEN v_awaiting_interview ELSE v_uninvited_forms END;

  SELECT COUNT(*) INTO v_invited_count FROM public.invited_candidates;

  -- Employees, Staff, Drivers & Expiring Contracts (aligned 1:1 with getStaffEmployeesList, getEligibleDrivers & classifyExpiringContract)
  WITH classified_emps AS (
    SELECT
      e.*,
      upper(regexp_replace(COALESCE(e.employee_no, ''), '\s+', '', 'g')) AS nik_key,
      upper(regexp_replace(trim(COALESCE(e.full_name, '')), '\s+', ' ', 'g')) AS name_key,
      upper(trim(COALESCE(e.employment_status, ''))) AS emp_stat_up,
      (
        COALESCE(e.position, '') ~* '(SOPIR|DRIVER)'
        OR COALESCE(e.department, '') ~* '(SOPIR|DRIVER)'
      ) AS is_driver_role,
      (
        EXISTS (
          SELECT 1 FROM unnest(v_excluded_driver_names) AS ex
          WHERE trim(ex) <> '' AND (
            upper(regexp_replace(trim(COALESCE(e.full_name, '')), '\s+', ' ', 'g')) = ex
            OR ex = ANY(regexp_split_to_array(upper(regexp_replace(trim(COALESCE(e.full_name, '')), '\s+', ' ', 'g')), '\s+'))
          )
        )
        OR upper(COALESCE(e.employee_no, '')) LIKE '%ADMIN%'
        OR upper(regexp_replace(COALESCE(e.employee_no, ''), '\s+', '', 'g')) = ANY(v_excluded_att_niks)
      ) AS is_excluded_att
    FROM public.employees e
  )
  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE NOT is_driver_role AND NOT is_excluded_att),
    COUNT(*) FILTER (WHERE is_driver_role AND NOT is_excluded_att),
    COUNT(*) FILTER (
      WHERE e.contract_end_date IS NOT NULL
        AND e.contract_end_date >= v_month_start
        AND e.contract_end_date <= v_next_month_end
        AND emp_stat_up NOT IN ('TETAP', 'PERMANENT', 'RESIGN', 'NONAKTIF', 'INACTIVE', 'TERMINATED')
        AND (emp_stat_up = '' OR emp_stat_up ~* '(KONTRAK|PKWT|CONTRACT)')
    )
  INTO v_total_employees, v_staff_count, v_driver_count, v_expiring_contracts
  FROM classified_emps e;

  SELECT COUNT(*)
  INTO v_pass_final
  FROM (
    SELECT DISTINCT
      COALESCE(
        CASE WHEN ci.applicant_id IS NOT NULL THEN 'app:' || ci.applicant_id::text END,
        CASE WHEN NULLIF(trim(COALESCE(ci.assigned_nik, '')), '') IS NOT NULL
          THEN 'nik:' || upper(regexp_replace(ci.assigned_nik, '\s+', '', 'g')) END,
        'intv:' || ci.id::text
      ) AS dedupe_key
    FROM public.candidate_interviews ci
    WHERE ci.interview_stage = 'Final Interview'
      AND COALESCE(ci.decision, '') IN ('Accepted', 'Pass', 'Approved')
      AND NOT EXISTS (
        SELECT 1 FROM public.employees e
        WHERE e.contract_end_date IS NOT NULL
          AND e.contract_end_date >= v_month_start
          AND e.contract_end_date <= v_next_month_end
          AND upper(trim(COALESCE(e.employment_status, ''))) NOT IN ('TETAP', 'PERMANENT', 'RESIGN', 'NONAKTIF', 'INACTIVE', 'TERMINATED')
          AND (trim(COALESCE(e.employment_status, '')) = '' OR upper(trim(e.employment_status)) ~* '(KONTRAK|PKWT|CONTRACT)')
          AND (
            (ci.applicant_id IS NOT NULL AND e.applicant_id = ci.applicant_id)
            OR (
              NULLIF(trim(COALESCE(ci.assigned_nik, '')), '') IS NOT NULL
              AND upper(regexp_replace(COALESCE(e.employee_no, ''), '\s+', '', 'g'))
                = upper(regexp_replace(ci.assigned_nik, '\s+', '', 'g'))
            )
          )
      )
  ) sub;

  -- Vehicles & schedules
  SELECT COUNT(DISTINCT NULLIF(TRIM(vehicle_no), '')), COUNT(*)
  INTO v_vehicle_count, v_vehicle_trips
  FROM public.driver_daily_schedules;

  -- ATK items, usage-deficit restock count (matching buildPurchasePlanSuggestions) & draft PRs only
  SELECT COUNT(*) INTO v_atk_items FROM public.stationery_items;

  WITH out_months AS (
    SELECT GREATEST(1, COUNT(DISTINCT to_char(tx_date, 'YYYY-MM')))::numeric * 30.0 AS observed_days
    FROM public.stationery_movements
    WHERE upper(COALESCE(tx_type, '')) = 'OUT' AND tx_date IS NOT NULL
  ),
  item_out AS (
    SELECT
      m.item_code,
      COALESCE(SUM(CASE WHEN upper(COALESCE(m.tx_type, '')) = 'OUT' THEN COALESCE(m.qty, 0) ELSE 0 END), 0) AS total_out,
      COUNT(*) FILTER (WHERE upper(COALESCE(m.tx_type, '')) = 'OUT') AS out_freq
    FROM public.stationery_movements m
    GROUP BY m.item_code
  ),
  ranked_items AS (
    SELECT
      si.id,
      si.item_code,
      COALESCE(si.current_stock, 0)::numeric AS current_stock,
      COALESCE(io.total_out, 0)::numeric AS total_out,
      GREATEST(0::numeric, COALESCE((v_mat_meta -> 'capacities' ->> si.id)::numeric, (v_mat_meta -> si.id ->> 'warehouse_capacity')::numeric, 0::numeric)) AS warehouse_cap,
      row_number() OVER (ORDER BY COALESCE(io.total_out, 0) DESC, COALESCE(io.out_freq, 0) DESC, si.item_name ASC) AS fav_rank
    FROM public.stationery_items si
    LEFT JOIN item_out io ON io.item_code = si.item_code
    WHERE COALESCE(si.is_active, true) = true
  ),
  plan_calc AS (
    SELECT
      r.id,
      r.current_stock,
      r.warehouse_cap,
      CASE
        WHEN r.total_out <= 0 THEN 0::numeric
        ELSE (
          CASE WHEN r.fav_rank <= v_fast_max_rank
            THEN round(ceil((r.total_out / om.observed_days) * v_horizon_days) * 1.5)
            ELSE ceil((r.total_out / om.observed_days) * v_horizon_days)
          END
        )
      END AS raw_boosted
    FROM ranked_items r
    CROSS JOIN out_months om
  ),
  capped_calc AS (
    SELECT
      p.id,
      p.current_stock,
      p.warehouse_cap,
      CASE WHEN p.warehouse_cap > 0 THEN LEAST(p.raw_boosted, p.warehouse_cap) ELSE p.raw_boosted END AS period_req
    FROM plan_calc p
  )
  SELECT COUNT(*)
  INTO v_atk_restock
  FROM capped_calc c
  WHERE GREATEST(
    0::numeric,
    (CASE WHEN c.warehouse_cap > 0 THEN LEAST(c.period_req * 2, c.warehouse_cap) ELSE c.period_req * 2 END) - c.current_stock
  ) > 0;

  SELECT COALESCE(COUNT(*), 0)
  INTO v_atk_drafts
  FROM public.portal_settings ps,
       LATERAL jsonb_array_elements(
         CASE WHEN jsonb_typeof(ps.value) = 'array' THEN ps.value ELSE '[]'::jsonb END
       ) AS d
  WHERE ps.key = 'hrga_atk_pr_drafts_v1'
    AND lower(COALESCE(NULLIF(trim(d ->> 'status'), ''), 'draft')) <> 'posted';

  -- Staff Pending Today (Asia/Jakarta) aligned with processStaffAttendancePeriod & Staff Attendance Management
  SELECT (
    EXTRACT(DOW FROM v_today) = 0
    OR EXISTS (
      SELECT 1 FROM public.attendance_calendar_days cd
      WHERE cd.cal_date = v_today
        AND upper(COALESCE(cd.day_type, '')) IN ('WEEKEND', 'HOLIDAY', 'CUTI_BERSAMA')
    )
  ) INTO v_today_is_offday;

  WITH staff_today AS (
    SELECT
      e.employee_no,
      upper(regexp_replace(COALESCE(e.employee_no, ''), '\s+', '', 'g')) AS nik_key
    FROM public.employees e
    WHERE upper(COALESCE(e.employee_no, '')) NOT LIKE '%ADMIN%'
      AND COALESCE(e.position, '') !~* '(SOPIR|DRIVER)'
      AND COALESCE(e.department, '') !~* '(SOPIR|DRIVER)'
      AND (e.join_date IS NULL OR e.join_date <= v_today)
      AND NOT EXISTS (
        SELECT 1 FROM unnest(v_excluded_driver_names) AS ex
        WHERE trim(ex) <> '' AND (
          upper(regexp_replace(trim(COALESCE(e.full_name, '')), '\s+', ' ', 'g')) = ex
          OR ex = ANY(regexp_split_to_array(upper(regexp_replace(trim(COALESCE(e.full_name, '')), '\s+', ' ', 'g')), '\s+'))
        )
      )
      AND NOT (upper(regexp_replace(COALESCE(e.employee_no, ''), '\s+', '', 'g')) = ANY(v_excluded_att_niks))
  ),
  today_ev AS (
    SELECT DISTINCT ON (upper(regexp_replace(COALESCE(r.employee_no, ''), '\s+', '', 'g')))
      upper(regexp_replace(COALESCE(r.employee_no, ''), '\s+', '', 'g')) AS nik_key,
      NULLIF(trim(COALESCE(r.check_in, '')), '') AS check_in,
      NULLIF(trim(COALESCE(r.check_out, '')), '') AS check_out,
      upper(trim(COALESCE(r.source_status, r.raw_code, ''))) AS raw_status
    FROM public.attendance_raw_events r
    WHERE r.work_date = v_today AND COALESCE(r.is_exception, false) = false
    ORDER BY upper(regexp_replace(COALESCE(r.employee_no, ''), '\s+', '', 'g')), COALESCE(r.source_priority, 9) ASC
  ),
  today_rev AS (
    SELECT
      upper(regexp_replace(COALESCE(s.employee_no, ''), '\s+', '', 'g')) AS nik_key,
      COALESCE(s.is_confirmed, false) AS is_confirmed,
      upper(trim(COALESCE(s.final_code, ''))) AS final_code
    FROM public.staff_attendance_reviews s
    WHERE s.work_date = v_today
  ),
  hol_sched AS (
    SELECT upper(regexp_replace(COALESCE(h.employee_no, ''), '\s+', '', 'g')) AS nik_key
    FROM public.staff_conditional_holidays h
    WHERE h.work_date = v_today
  )
  SELECT COUNT(*)
  INTO v_staff_pending
  FROM staff_today st
  LEFT JOIN today_ev ev ON ev.nik_key = st.nik_key
  LEFT JOIN today_rev rv ON rv.nik_key = st.nik_key
  LEFT JOIN hol_sched hs ON hs.nik_key = st.nik_key
  WHERE NOT (v_today_is_offday AND hs.nik_key IS NULL)
    AND NOT (rv.is_confirmed IS TRUE AND rv.final_code <> '')
    AND (
      (rv.is_confirmed IS FALSE AND rv.final_code = 'PERLU_PEMERIKSAAN_HR')
      OR (
        ev.nik_key IS NOT NULL
        AND ev.raw_status NOT IN ('S', 'I', 'A', 'CT', 'CI', 'L', 'O', 'OFF', 'LIBUR', 'DS', 'SDR', 'ITB', 'BPJS')
        AND ((ev.check_in IS NULL) <> (ev.check_out IS NULL))
      )
      OR (
        ev.nik_key IS NULL
        AND (rv.final_code IS NULL OR rv.final_code = '' OR rv.final_code = 'PERLU_PEMERIKSAAN_HR')
        AND v_auto_no_punch = 'PERLU_PEMERIKSAAN_HR'
      )
    );

  RETURN jsonb_build_object(
    'totalCandidates', v_total_candidates,
    'submittedForms', v_submitted_forms,
    'totalLeads', v_total_leads,
    'leadsRecommended', v_leads_recommended,
    'awaitingDisc', v_awaiting_disc,
    'awaitingInterview', v_awaiting_interview,
    'uninvitedForms', v_uninvited_forms,
    'recruitmentAttentionCount', v_recruitment_attention,
    'totalEmployees', v_total_employees,
    'invitedCount', v_invited_count,
    'expiringContracts', v_expiring_contracts,
    'passFinalInterview', v_pass_final,
    'opsSummary', jsonb_build_object(
      'staffCount', v_staff_count,
      'staffPendingSelectedDate', v_staff_pending,
      'staffFocusDate', to_char(v_today, 'YYYY-MM-DD'),
      'driverCount', v_driver_count,
      'driverAnomalyCount', 0,
      'vehicleCount', v_vehicle_count,
      'vehicleScheduleCount', v_vehicle_trips,
      'atkItemCount', v_atk_items,
      'atkNeedBuyCount', v_atk_restock,
      'atkDraftCount', COALESCE(v_atk_drafts, 0)
    )
  );
END;
$function$;
