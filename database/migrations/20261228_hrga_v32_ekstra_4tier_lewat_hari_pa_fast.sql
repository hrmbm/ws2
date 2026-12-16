-- HR&GA Workspace v32: 4-Tier Flexible Ekstra Meal, [LEWAT_HARI] Overnight Parity, & Single-RPC PA Bundle
-- 1. Updates get_staff_attendance_computed_rpc & get_staff_meal_report_rpc with:
--    - 4-tier Ekstra Meal (First 2h, Second 2h, Third 2h, Next 2h+) + legacy 3-tier guard
--    - Configurable Weekday & Saturday Ekstra Meal anchor times (default 17:00 & 15:00)
--    - [LEWAT_HARI] overnight punch priority & +86400s midnight wrap in departure, meal cutoff, and OT math
--    - Top-level 'version': 'v32' marker so frontend skips redundant loadLewatHariReviewsMap roundtrips
-- 2. Adds get_pa_workspace_bundle_rpc(p_year) for single-roundtrip PA Conclusion & Editor loading

-- 1. Staff Attendance Computed RPC v32
CREATE OR REPLACE FUNCTION public.get_staff_attendance_computed_rpc(
  p_start_date date,
  p_end_date date,
  p_entity text DEFAULT 'ALL',
  p_mode text DEFAULT 'full'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_allowed boolean := false;
  v_entity text := upper(coalesce(nullif(trim(p_entity), ''), 'ALL'));
  v_mode text := lower(coalesce(nullif(trim(p_mode), ''), 'full'));
  v_start date := COALESCE(p_start_date, (now() AT TIME ZONE 'Asia/Jakarta')::date);
  v_end date := GREATEST(
    COALESCE(p_start_date, (now() AT TIME ZONE 'Asia/Jakarta')::date),
    COALESCE(p_end_date, COALESCE(p_start_date, (now() AT TIME ZONE 'Asia/Jakarta')::date))
  );

  v_settings jsonb := '{}'::jsonb;
  v_att jsonb := '{}'::jsonb;
  v_drv jsonb := '{}'::jsonb;
  v_prio_arr text[] := ARRAY['laporan_absensi_sync', 'mitra_transaksi', 'mitra_presensi', 'radin_xlsx'];
  v_excluded_driver_names text[] := ARRAY['SIKUS'];
  v_excluded_att_niks text[] := ARRAY[]::text[];
  v_excluded_att_names text[] := ARRAY[]::text[];

  v_late_thr int := 1;
  v_early_thr int := 1;
  v_meal_thr int := 6;
  v_late_early_prio text := 'T';
  v_meal_enabled boolean := true;
  v_meal_amt int := 10000;
  v_early_meal_forfeit boolean := true;
  v_early_meal_cutoff text := '15:00:00';
  v_early_meal_cutoff_sec int := 54000;
  v_sat_meal_enabled boolean := true;
  v_sat_meal_req_cutoff boolean := true;
  v_sat_meal_cutoff text := '15:00:00';
  v_sat_meal_cutoff_sec int := 54000;
  v_sat_meal_amt int := 7500;
  v_hol_meal_enabled boolean := false;
  v_hol_meal_amt int := 10000;
  v_meal_req_checkout boolean := true;
  v_ekstra_enabled boolean := true;
  v_ekstra_min_h numeric := 2;
  v_ekstra_wd_start_sec int := 61200;
  v_ekstra_sa_start_sec int := 54000;
  v_is_legacy_3tier boolean := false;
  v_ekstra_1st int := 6000;
  v_ekstra_2nd int := 6000;
  v_ekstra_3rd int := 8000;
  v_ekstra_next int := 10000;
  v_meal_auto_manual boolean := false;
  v_exempt_reholz_sby boolean := true;
  v_meal_exc_managed boolean := false;
  v_auto_no_punch text := 'PERLU_PEMERIKSAAN_HR';
  v_preserve_confirmed boolean := true;
  v_work_basis numeric := 26;
  v_max_paid_cap numeric := 25;
  v_late_weight numeric := 0.25;
  v_warn_threshold numeric := 0.05;

  v_pasuruan_wd_s text := '07:30';
  v_pasuruan_wd_e text := '17:00';
  v_pasuruan_sa_s text := '07:30';
  v_pasuruan_sa_e text := '12:00';
  v_sby_wd_s text := '08:00';
  v_sby_wd_e text := '17:00';
  v_sby_sa_s text := '08:00';
  v_sby_sa_e text := '12:00';

  v_day_meta jsonb := '[]'::jsonb;
  v_holiday_dates jsonb := '[]'::jsonb;
  v_summaries jsonb := '[]'::jsonb;
BEGIN
  SELECT public.is_portal_admin() INTO v_allowed;
  IF NOT COALESCE(v_allowed, false) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  IF v_mode NOT IN ('full', 'manage', 'report') THEN
    v_mode := 'full';
  END IF;

  SET LOCAL work_mem = '32MB';

  SELECT value INTO v_settings
  FROM public.portal_settings
  WHERE key = 'hrga_ops_settings_v1'
  LIMIT 1;

  v_att := COALESCE(v_settings -> 'attendance', '{}'::jsonb);
  v_drv := COALESCE(v_settings -> 'driver', '{}'::jsonb);

  IF jsonb_typeof(v_att -> 'sourcePriority') = 'array' AND jsonb_array_length(v_att -> 'sourcePriority') > 0 THEN
    SELECT array_agg(val) INTO v_prio_arr FROM jsonb_array_elements_text(v_att -> 'sourcePriority') AS val;
  END IF;
  IF jsonb_typeof(v_drv -> 'excludedDriverNames') = 'array' THEN
    SELECT COALESCE(array_agg(public.att_norm_name(val)), ARRAY['SIKUS'])
    INTO v_excluded_driver_names
    FROM jsonb_array_elements_text(v_drv -> 'excludedDriverNames') AS val
    WHERE trim(val) <> '';
  END IF;

  WITH combined_excl AS (
    SELECT
      public.att_norm_nik(x ->> 'employee_no') AS nik,
      public.att_norm_name(x ->> 'full_name') AS fname
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(v_att -> 'mealExceptions') = 'array' THEN v_att -> 'mealExceptions' ELSE '[]'::jsonb END
    ) AS x
    WHERE COALESCE((x ->> 'excludeAttendance')::boolean, false) = true
    UNION ALL
    SELECT
      public.att_norm_nik(x ->> 'employee_no') AS nik,
      public.att_norm_name(x ->> 'full_name') AS fname
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(v_att -> 'excludedEmployees') = 'array' THEN v_att -> 'excludedEmployees' ELSE '[]'::jsonb END
    ) AS x
  )
  SELECT
    COALESCE(array_agg(DISTINCT nik) FILTER (WHERE nik <> ''), ARRAY[]::text[]),
    COALESCE(array_agg(DISTINCT fname) FILTER (WHERE nik = '' AND fname <> ''), ARRAY[]::text[])
  INTO v_excluded_att_niks, v_excluded_att_names
  FROM combined_excl;

  v_late_thr := GREATEST(0, COALESCE((v_att ->> 'lateThresholdMinutes')::int, 1));
  v_early_thr := GREATEST(0, COALESCE((v_att ->> 'earlyLeaveThresholdMinutes')::int, 1));
  v_meal_thr := GREATEST(1, COALESCE((v_att ->> 'mealThresholdMinutes')::int, 6));
  v_late_early_prio := CASE WHEN (v_att ->> 'lateAndEarlyPriority') = 'PA' THEN 'PA' ELSE 'T' END;
  v_meal_enabled := COALESCE((v_att ->> 'mealAllowanceEnabled')::boolean, true);
  v_meal_amt := GREATEST(0, COALESCE((v_att ->> 'mealAllowanceAmount')::int, 10000));
  v_early_meal_forfeit := COALESCE((v_att ->> 'earlyLeaveMealForfeitEnabled')::boolean, true);
  v_early_meal_cutoff := COALESCE(NULLIF(public.att_norm_time(COALESCE(NULLIF(v_att ->> 'earlyLeaveMealCutoffTime', ''), '15:00')), ''), '15:00:00');
  v_early_meal_cutoff_sec := COALESCE(public.att_time_to_seconds(v_early_meal_cutoff), 54000);
  v_sat_meal_enabled := COALESCE((v_att ->> 'saturdayMealEnabled')::boolean, true);
  v_sat_meal_req_cutoff := COALESCE((v_att ->> 'saturdayMealRequireCutoff')::boolean, true);
  v_sat_meal_cutoff := COALESCE(NULLIF(public.att_norm_time(COALESCE(NULLIF(v_att ->> 'saturdayMealCutoffTime', ''), '15:00')), ''), '15:00:00');
  v_sat_meal_cutoff_sec := COALESCE(public.att_time_to_seconds(v_sat_meal_cutoff), 54000);
  v_sat_meal_amt := GREATEST(0, COALESCE((v_att ->> 'saturdayMealAllowanceAmount')::int, 7500));
  v_hol_meal_enabled := COALESCE((v_att ->> 'holidayMealEnabled')::boolean, false);
  v_hol_meal_amt := GREATEST(0, COALESCE((v_att ->> 'holidayMealAmount')::int, v_meal_amt));
  v_meal_req_checkout := COALESCE((v_att ->> 'mealRequireCheckout')::boolean, true);

  v_ekstra_enabled := COALESCE((v_att ->> 'ekstraMealEnabled')::boolean, true);
  v_ekstra_min_h := GREATEST(0.5, COALESCE((v_att ->> 'ekstraMealMinHours')::numeric, 2));
  v_ekstra_wd_start_sec := COALESCE(
    public.att_time_to_seconds(public.att_norm_time(COALESCE(NULLIF(v_att ->> 'ekstraMealWeekdayStartTime', ''), '17:00'))),
    61200
  );
  v_ekstra_sa_start_sec := COALESCE(
    public.att_time_to_seconds(public.att_norm_time(COALESCE(NULLIF(v_att ->> 'ekstraMealSaturdayStartTime', ''), '15:00'))),
    54000
  );
  v_is_legacy_3tier := (NOT (v_att ? 'ekstraMealThird2hAmount'))
    AND COALESCE((v_att ->> 'ekstraMealSecond2hAmount')::int, 8000) = 8000;
  v_ekstra_1st := GREATEST(0, COALESCE((v_att ->> 'ekstraMealFirst2hAmount')::int, 6000));
  v_ekstra_2nd := CASE
    WHEN v_is_legacy_3tier THEN 6000
    ELSE GREATEST(0, COALESCE((v_att ->> 'ekstraMealSecond2hAmount')::int, 6000))
  END;
  v_ekstra_3rd := CASE
    WHEN v_is_legacy_3tier THEN 8000
    ELSE GREATEST(0, COALESCE((v_att ->> 'ekstraMealThird2hAmount')::int, 8000))
  END;
  v_ekstra_next := GREATEST(0, COALESCE((v_att ->> 'ekstraMealNext2hAmount')::int, 10000));

  v_meal_auto_manual := COALESCE((v_att ->> 'mealAutoOnManualHadir')::boolean, false);
  v_exempt_reholz_sby := COALESCE((v_att ->> 'exemptReholzSurabayaFromMeal')::boolean, true);
  v_meal_exc_managed := COALESCE((v_att ->> 'mealExceptionsManaged')::boolean, false);
  v_auto_no_punch := CASE WHEN upper(coalesce(v_att ->> 'autoMarkNoPunchAs', '')) IN ('A', 'L', 'PERLU_PEMERIKSAAN_HR') THEN upper(v_att ->> 'autoMarkNoPunchAs') ELSE 'PERLU_PEMERIKSAAN_HR' END;
  v_preserve_confirmed := COALESCE((v_att ->> 'preserveConfirmedReviews')::boolean, true);
  v_work_basis := GREATEST(1, COALESCE((v_att ->> 'workingDaysBasis')::numeric, 26));
  v_max_paid_cap := GREATEST(1, COALESCE((v_att ->> 'maxPaidDaysCap')::numeric, 25));
  v_late_weight := GREATEST(0, COALESCE((v_att ->> 'latePenaltyWeight')::numeric, 0.25));
  v_warn_threshold := GREATEST(0, COALESCE((v_att ->> 'warningAbsenceThreshold')::numeric, 0.05));

  v_pasuruan_wd_s := COALESCE(NULLIF(v_att -> 'workSchedules' -> 'pasuruan' ->> 'weekdayStart', ''), '07:30');
  v_pasuruan_wd_e := COALESCE(NULLIF(v_att -> 'workSchedules' -> 'pasuruan' ->> 'weekdayEnd', ''), '17:00');
  v_pasuruan_sa_s := COALESCE(NULLIF(v_att -> 'workSchedules' -> 'pasuruan' ->> 'saturdayStart', ''), '07:30');
  v_pasuruan_sa_e := COALESCE(NULLIF(v_att -> 'workSchedules' -> 'pasuruan' ->> 'saturdayEnd', ''), '12:00');

  v_sby_wd_s := COALESCE(NULLIF(v_att -> 'workSchedules' -> 'surabayaJakarta' ->> 'weekdayStart', ''), '08:00');
  v_sby_wd_e := COALESCE(NULLIF(v_att -> 'workSchedules' -> 'surabayaJakarta' ->> 'weekdayEnd', ''), '17:00');
  v_sby_sa_s := COALESCE(NULLIF(v_att -> 'workSchedules' -> 'surabayaJakarta' ->> 'saturdayStart', ''), '08:00');
  v_sby_sa_e := COALESCE(NULLIF(v_att -> 'workSchedules' -> 'surabayaJakarta' ->> 'saturdayEnd', ''), '12:00');

  WITH date_series AS (
    SELECT
      gs::date AS work_date,
      to_char(gs::date, 'YYYY-MM-DD') AS date_str,
      EXTRACT(DAY FROM gs)::int AS day_num,
      EXTRACT(MONTH FROM gs)::int AS month_num,
      EXTRACT(DOW FROM gs)::int AS dow,
      (ARRAY['Min','Sen','Sel','Rab','Kam','Jum','Sab'])[EXTRACT(DOW FROM gs)::int + 1] AS day_short,
      (EXTRACT(DOW FROM gs)::int = 0) AS is_sunday,
      (EXTRACT(DOW FROM gs)::int = 6) AS is_saturday
    FROM generate_series(v_start, v_end, interval '1 day') AS gs
  ),
  cal_days AS (
    SELECT cal_date, COALESCE(day_type, '') AS day_type
    FROM public.attendance_calendar_days
    WHERE cal_date BETWEEN v_start AND v_end
  ),
  date_ctx AS MATERIALIZED (
    SELECT
      ds.*,
      COALESCE(cd.day_type, '') AS cal_day_type,
      (ds.is_sunday OR COALESCE(cd.day_type, '') = 'WEEKEND') AS is_weekend,
      (COALESCE(cd.day_type, '') IN ('HOLIDAY', 'CUTI_BERSAMA')) AS is_holiday
    FROM date_series ds
    LEFT JOIN cal_days cd ON cd.cal_date = ds.work_date
  ),
  meta_agg AS (
    SELECT
      jsonb_agg(
        jsonb_build_object(
          'dateStr', date_str,
          'dayNum', day_num,
          'monthNum', month_num,
          'dow', dow,
          'dayShort', day_short,
          'isSunday', is_sunday
        )
        ORDER BY work_date
      ) AS m_json,
      COALESCE(jsonb_agg(date_str ORDER BY work_date) FILTER (WHERE is_holiday), '[]'::jsonb) AS h_json
    FROM date_ctx
  ),
  manual_sched_excs AS (
    SELECT
      public.att_norm_nik(x ->> 'employee_no') AS m_nik,
      public.att_norm_name(x ->> 'full_name') AS m_name,
      COALESCE(NULLIF(x ->> 'weekdayStart', ''), '07:30') AS wd_s,
      COALESCE(NULLIF(x ->> 'weekdayEnd', ''), '17:00') AS wd_e,
      COALESCE(NULLIF(x ->> 'saturdayStart', ''), '07:30') AS sa_s,
      COALESCE(NULLIF(x ->> 'saturdayEnd', ''), '12:00') AS sa_e
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(v_att -> 'workSchedules' -> 'manualExceptions') = 'array' THEN v_att -> 'workSchedules' -> 'manualExceptions' ELSE '[]'::jsonb END
    ) AS x
  ),
  ms_by_nik AS (
    SELECT DISTINCT ON (m_nik) m_nik, wd_s, wd_e, sa_s, sa_e FROM manual_sched_excs WHERE m_nik <> ''
  ),
  ms_by_name AS (
    SELECT DISTINCT ON (m_name) m_name, wd_s, wd_e, sa_s, sa_e FROM manual_sched_excs WHERE m_name <> ''
  ),
  kiln_sched_excs AS (
    SELECT
      public.att_norm_nik(x ->> 'employee_no') AS k_nik,
      public.att_norm_name(x ->> 'full_name') AS k_name,
      COALESCE(NULLIF(x ->> 'weekdayStart', ''), '07:30') AS wd_s,
      COALESCE(NULLIF(x ->> 'weekdayEnd', ''), '17:00') AS wd_e,
      COALESCE(NULLIF(x ->> 'saturdayStart', ''), '07:30') AS sa_s,
      COALESCE(NULLIF(x ->> 'saturdayEnd', ''), '12:00') AS sa_e
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(v_att -> 'workSchedules' -> 'kilnDryPersonnel') = 'array' THEN v_att -> 'workSchedules' -> 'kilnDryPersonnel' ELSE '[]'::jsonb END
    ) AS x
  ),
  ks_by_nik AS (
    SELECT DISTINCT ON (k_nik) k_nik, wd_s, wd_e, sa_s, sa_e FROM kiln_sched_excs WHERE k_nik <> ''
  ),
  ks_by_name AS (
    SELECT DISTINCT ON (k_name) k_name, wd_s, wd_e, sa_s, sa_e FROM kiln_sched_excs WHERE k_name <> ''
  ),
  meal_excs AS (
    SELECT
      public.att_norm_nik(x ->> 'employee_no') AS ex_nik,
      public.att_norm_name(x ->> 'full_name') AS ex_name,
      COALESCE(x ->> 'mode', 'none') AS ex_mode,
      COALESCE((x ->> 'weekdayAmount')::int, 0) AS wd_amt,
      COALESCE((x ->> 'saturdayAmount')::int, 0) AS sa_amt,
      COALESCE((x ->> 'includeEkstraMeal')::boolean, false) AS inc_ekstra,
      COALESCE(x ->> 'reason', '') AS ex_reason
    FROM jsonb_array_elements(
      CASE WHEN v_mode <> 'report' AND jsonb_typeof(v_att -> 'mealExceptions') = 'array' THEN v_att -> 'mealExceptions' ELSE '[]'::jsonb END
    ) AS x
  ),
  mex_by_nik AS (
    SELECT DISTINCT ON (ex_nik) ex_nik, ex_mode, wd_amt, sa_amt, inc_ekstra, ex_reason FROM meal_excs WHERE ex_nik <> ''
  ),
  mex_by_name AS (
    SELECT DISTINCT ON (ex_name) ex_name, ex_mode, wd_amt, sa_amt, inc_ekstra, ex_reason FROM meal_excs WHERE ex_name <> ''
  ),
  leave_summary AS (
    SELECT DISTINCT ON (public.att_norm_nik(employee_no))
      public.att_norm_nik(employee_no) AS nik_key,
      remaining_leave
    FROM public.employee_leave_balances
    WHERE v_mode <> 'report'
    ORDER BY public.att_norm_nik(employee_no), updated_at DESC NULLS LAST, period_label DESC
  ),
  staff_base AS (
    SELECT
      e.id,
      e.employee_no,
      public.att_norm_nik(e.employee_no) AS nik_key,
      e.full_name,
      public.att_norm_name(e.full_name) AS name_key,
      COALESCE(e.department, '') AS department,
      COALESCE(e.position, '') AS position,
      COALESCE(NULLIF(trim(e.home_base), ''), 'PASURUAN') AS home_base,
      CASE
        WHEN upper(coalesce(e.company_entity, '') || ' ' || coalesce(e.department, '')) ~* '(REHOLZ|RADIN|RML)' THEN 'REHOLZ'
        ELSE 'MITRA'
      END AS company_entity,
      e.join_date,
      COALESCE(e.address, '') AS address
    FROM public.employees e
    WHERE public.is_employee_active(e.is_active, e.employment_status)
      AND upper(coalesce(e.employee_no, '')) NOT LIKE '%ADMIN%'
      AND coalesce(e.position, '') !~* '(SOPIR|DRIVER)'
      AND coalesce(e.department, '') !~* '(SOPIR|DRIVER)'
      AND NOT EXISTS (
        SELECT 1 FROM unnest(v_excluded_driver_names) AS ex
        WHERE trim(ex) <> '' AND (
          public.att_norm_name(e.full_name) = ex
          OR ex = ANY(regexp_split_to_array(public.att_norm_name(e.full_name), '\s+'))
        )
      )
      AND NOT (public.att_norm_nik(e.employee_no) = ANY(v_excluded_att_niks))
      AND NOT (public.att_norm_name(e.full_name) = ANY(v_excluded_att_names))
      AND (
        v_entity = 'ALL'
        OR (v_entity = 'REHOLZ' AND upper(coalesce(e.company_entity, '') || ' ' || coalesce(e.department, '')) ~* '(REHOLZ|RADIN|RML)')
        OR (v_entity = 'MITRA' AND upper(coalesce(e.company_entity, '') || ' ' || coalesce(e.department, '')) !~* '(REHOLZ|RADIN|RML)')
      )
  ),
  staff_resolved_sched AS (
    SELECT
      sb.*,
      (upper(sb.home_base) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)' OR upper(sb.position || ' ' || sb.address) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)') AS is_sby_jkt,
      COALESCE(msn.wd_s, msm.wd_s) AS ms_wd_s,
      COALESCE(msn.wd_e, msm.wd_e) AS ms_wd_e,
      COALESCE(msn.sa_s, msm.sa_s) AS ms_sa_s,
      COALESCE(msn.sa_e, msm.sa_e) AS ms_sa_e,
      COALESCE(ksn.wd_s, ksm.wd_s) AS ks_wd_s,
      COALESCE(ksn.wd_e, ksm.wd_e) AS ks_wd_e,
      COALESCE(ksn.sa_s, ksm.sa_s) AS ks_sa_s,
      COALESCE(ksn.sa_e, ksm.sa_e) AS ks_sa_e,
      COALESCE(
        mxn.ex_mode, mxm.ex_mode,
        CASE WHEN v_mode <> 'report' AND NOT v_meal_exc_managed AND v_exempt_reholz_sby AND sb.company_entity = 'REHOLZ' AND upper(sb.home_base) ~* '(SURABAYA|SBY)' THEN 'none' ELSE NULL END
      ) AS meal_ex_mode,
      COALESCE(mxn.wd_amt, mxm.wd_amt, v_meal_amt) AS meal_ex_wd_amt,
      COALESCE(mxn.sa_amt, mxm.sa_amt, v_sat_meal_amt) AS meal_ex_sa_amt,
      COALESCE(mxn.inc_ekstra, mxm.inc_ekstra, false) AS meal_ex_inc_ekstra,
      COALESCE(
        mxn.ex_reason, mxm.ex_reason,
        CASE WHEN v_mode <> 'report' AND NOT v_meal_exc_managed AND v_exempt_reholz_sby AND sb.company_entity = 'REHOLZ' AND upper(sb.home_base) ~* '(SURABAYA|SBY)' THEN 'Reholz Surabaya (Dikecualikan Uang Makan)' ELSE '' END
      ) AS meal_ex_reason,
      lb.remaining_leave
    FROM staff_base sb
    LEFT JOIN leave_summary lb ON lb.nik_key = sb.nik_key
    LEFT JOIN ms_by_nik msn ON msn.m_nik = sb.nik_key
    LEFT JOIN ms_by_name msm ON msn.m_nik IS NULL AND msm.m_name = sb.name_key
    LEFT JOIN ks_by_nik ksn ON ksn.k_nik = sb.nik_key
    LEFT JOIN ks_by_name ksm ON ksn.k_nik IS NULL AND ksm.k_name = sb.name_key
    LEFT JOIN mex_by_nik mxn ON mxn.ex_nik = sb.nik_key
    LEFT JOIN mex_by_name mxm ON mxn.ex_nik IS NULL AND mxm.ex_name = sb.name_key
  ),
  staff_sched_clean AS (
    SELECT
      srs.*,
      CASE
        WHEN srs.company_entity = 'REHOLZ' THEN '08:00'
        WHEN srs.ms_wd_s IS NOT NULL THEN srs.ms_wd_s
        WHEN srs.ks_wd_s IS NOT NULL THEN srs.ks_wd_s
        WHEN srs.is_sby_jkt THEN v_sby_wd_s
        ELSE v_pasuruan_wd_s
      END AS wd_start,
      CASE
        WHEN srs.company_entity = 'REHOLZ' THEN '17:00'
        WHEN srs.ms_wd_e IS NOT NULL THEN srs.ms_wd_e
        WHEN srs.ks_wd_e IS NOT NULL THEN srs.ks_wd_e
        WHEN srs.is_sby_jkt THEN v_sby_wd_e
        ELSE v_pasuruan_wd_e
      END AS wd_end,
      CASE
        WHEN srs.company_entity = 'REHOLZ' THEN '08:00'
        WHEN srs.ms_sa_s IS NOT NULL THEN srs.ms_sa_s
        WHEN srs.ks_sa_s IS NOT NULL THEN srs.ks_sa_s
        WHEN srs.is_sby_jkt THEN v_sby_sa_s
        ELSE v_pasuruan_sa_s
      END AS sa_start,
      CASE
        WHEN srs.company_entity = 'REHOLZ' THEN '12:00'
        WHEN srs.ms_sa_e IS NOT NULL THEN srs.ms_sa_e
        WHEN srs.ks_sa_e IS NOT NULL THEN srs.ks_sa_e
        WHEN srs.is_sby_jkt THEN v_sby_sa_e
        ELSE v_pasuruan_sa_e
      END AS sa_end
    FROM staff_resolved_sched srs
  ),
  staff_emps AS MATERIALIZED (
    SELECT
      sc.*,
      COALESCE(public.att_time_to_seconds(public.att_norm_time(sc.wd_start)), 27000) AS wd_start_sec,
      COALESCE(public.att_time_to_seconds(public.att_norm_time(sc.wd_end)), 61200) AS wd_end_sec,
      COALESCE(public.att_time_to_seconds(public.att_norm_time(sc.sa_start)), 27000) AS sa_start_sec,
      COALESCE(public.att_time_to_seconds(public.att_norm_time(sc.sa_end)), 43200) AS sa_end_sec
    FROM staff_sched_clean sc
  ),
  raw_ev_sanitized AS MATERIALIZED (
    SELECT
      COALESCE(se_id.nik_key, se_nik.nik_key, public.att_norm_nik(r.employee_no)) AS nik_key,
      r.work_date,
      r.source_type,
      r.created_at,
      COALESCE(array_position(v_prio_arr, r.source_type), r.source_priority, 99) AS prio,
      ev_times.s_in,
      ev_times.s_out,
      CASE WHEN ev_flags.is_auto_off THEN 'OFF' ELSE r.raw_code END AS eff_raw_code,
      CASE WHEN ev_flags.is_auto_off THEN 'OFF' ELSE r.source_status END AS eff_source_status,
      public.att_is_reholz_ket_ontime(r.raw_payload) AS is_ket_ontime,
      (
        ev_flags.is_auto_off
        OR upper(trim(coalesce(r.source_status, r.raw_code, ''))) NOT IN ('', '-', '—', 'PERLU_PEMERIKSAAN_HR')
      ) AS has_strong_status,
      (
        r.source_type = 'radin_xlsx'
        OR COALESCE(r.raw_payload ->> 'org', '') ~* '(RADIN|REHOLZ)'
        OR COALESCE(r.raw_payload ->> 'branch', '') ~* '(RADIN|REHOLZ)'
      ) AS row_is_reholz,
      (
        ev_flags.is_auto_off
        OR public.att_normalize_staff_code(
          COALESCE(NULLIF(r.source_status, ''), r.raw_code, ''),
          (
            r.source_type = 'radin_xlsx'
            OR COALESCE(r.raw_payload ->> 'org', '') ~* '(RADIN|REHOLZ)'
            OR COALESCE(r.raw_payload ->> 'branch', '') ~* '(RADIN|REHOLZ)'
          )
        ) IN ('S', 'I', 'A', 'CT', 'CI', 'PC', 'L', 'OFF', 'DS')
      ) AS is_non_punch_strong
    FROM public.attendance_raw_events r
    CROSS JOIN LATERAL (
      SELECT
        public.att_norm_time(r.check_in) AS n_in,
        public.att_norm_time(r.check_out) AS n_out
    ) nt
    CROSS JOIN LATERAL (
      SELECT
        CASE WHEN nt.n_in <> '' AND nt.n_in = nt.n_out AND nt.n_in >= '12:00:00' THEN '' ELSE nt.n_in END AS s_in,
        CASE WHEN nt.n_in <> '' AND nt.n_in = nt.n_out AND nt.n_in < '12:00:00' THEN '' ELSE nt.n_out END AS s_out
    ) ev_times
    CROSS JOIN LATERAL (
      SELECT public.att_is_auto_day_off(r.raw_payload, r.raw_code, r.source_status, ev_times.s_in, ev_times.s_out) AS is_auto_off
    ) ev_flags
    LEFT JOIN staff_emps se_id ON r.employee_id IS NOT NULL AND se_id.id = r.employee_id
    LEFT JOIN staff_emps se_nik ON (r.employee_id IS NULL OR se_id.id IS NULL) AND se_nik.nik_key = public.att_norm_nik(r.employee_no)
    WHERE COALESCE(r.is_exception, false) = false
      AND r.work_date BETWEEN v_start AND v_end
  ),
  merged_agg AS (
    SELECT
      nik_key,
      work_date,
      (array_agg(s_in ORDER BY usable_rank ASC, prio ASC, created_at DESC NULLS LAST))[1] AS prim_in,
      (array_agg(s_out ORDER BY usable_rank ASC, prio ASC, created_at DESC NULLS LAST))[1] AS prim_out,
      (array_agg(is_non_punch_strong ORDER BY usable_rank ASC, prio ASC, created_at DESC NULLS LAST))[1] AS prim_non_punch,
      (array_agg(is_ket_ontime ORDER BY usable_rank ASC, prio ASC, created_at DESC NULLS LAST))[1] AS prim_ket_ontime,
      (array_agg(source_type ORDER BY usable_rank ASC, prio ASC, created_at DESC NULLS LAST))[1] AS best_source_type,
      COALESCE((array_agg(eff_raw_code ORDER BY usable_rank ASC, prio ASC, created_at DESC NULLS LAST))[1], '') AS best_raw_code,
      COALESCE((array_agg(eff_source_status ORDER BY usable_rank ASC, prio ASC, created_at DESC NULLS LAST))[1], '') AS best_source_status,
      (array_agg(row_is_reholz ORDER BY usable_rank ASC, prio ASC, created_at DESC NULLS LAST))[1] AS ev_is_reholz,
      COALESCE(
        (array_agg(s_in ORDER BY usable_rank ASC, prio ASC, created_at DESC NULLS LAST)
          FILTER (WHERE NOT is_non_punch_strong AND s_in <> '' AND s_in < '12:00:00'))[1],
        (array_agg(s_in ORDER BY usable_rank ASC, prio ASC, created_at DESC NULLS LAST)
          FILTER (WHERE NOT is_non_punch_strong AND s_in <> ''))[1],
        ''
      ) AS fallback_in,
      COALESCE(
        (array_agg(s_out ORDER BY usable_rank ASC, prio ASC, created_at DESC NULLS LAST)
          FILTER (WHERE NOT is_non_punch_strong AND s_out <> ''))[1],
        ''
      ) AS fallback_out
    FROM (
      SELECT
        *,
        CASE
          WHEN ((s_in <> '' OR s_out <> '') AND has_strong_status) OR is_non_punch_strong THEN 0
          WHEN has_strong_status OR (s_in <> '' OR s_out <> '') THEN 1
          ELSE 2
        END AS usable_rank
      FROM raw_ev_sanitized
    ) r_u
    GROUP BY nik_key, work_date
  ),
  merged_ev AS MATERIALIZED (
    SELECT
      ma.nik_key,
      ma.work_date,
      CASE
        WHEN raw_pair.ev_in_raw <> '' AND raw_pair.ev_in_raw = raw_pair.ev_out_raw AND raw_pair.ev_in_raw >= '12:00:00' THEN ''
        ELSE raw_pair.ev_in_raw
      END AS ev_in,
      CASE
        WHEN raw_pair.ev_in_raw <> '' AND raw_pair.ev_in_raw = raw_pair.ev_out_raw AND raw_pair.ev_in_raw < '12:00:00' THEN ''
        ELSE raw_pair.ev_out_raw
      END AS ev_out,
      COALESCE(ma.prim_ket_ontime, false) AS reholz_ontime,
      ma.best_source_type,
      ma.best_raw_code,
      ma.best_source_status,
      COALESCE(ma.ev_is_reholz, false) AS ev_is_reholz
    FROM merged_agg ma
    CROSS JOIN LATERAL (
      SELECT
        CASE
          WHEN ma.prim_non_punch THEN ma.prim_in
          WHEN ma.prim_in <> '' THEN ma.prim_in
          ELSE ma.fallback_in
        END AS ev_in_raw,
        CASE
          WHEN ma.prim_non_punch THEN ma.prim_out
          WHEN ma.prim_out <> '' THEN ma.prim_out
          ELSE ma.fallback_out
        END AS ev_out_raw
    ) raw_pair
  ),
  reviews_map AS (
    SELECT
      public.att_norm_nik(employee_no) AS nik_key,
      work_date,
      final_code,
      public.att_norm_time(check_in_time) AS rev_in_norm,
      public.att_norm_time(check_out_time) AS rev_out_norm,
      COALESCE(is_confirmed, false) AS is_confirmed,
      COALESCE(reason, '') AS reason,
      (COALESCE(reason, '') ~* '\[LEWAT_HARI\]') AS is_lewat_hari
    FROM public.staff_attendance_reviews
    WHERE work_date BETWEEN v_start AND v_end
  ),
  meal_ov_map AS (
    SELECT
      public.att_norm_nik(employee_no) AS nik_key,
      work_date,
      eligible,
      reason
    FROM public.staff_meal_overrides
    WHERE v_mode <> 'report'
      AND work_date BETWEEN v_start AND v_end
  ),
  hol_sched_map AS (
    SELECT public.att_norm_nik(employee_no) AS nik_key, work_date
    FROM public.staff_conditional_holidays
    WHERE work_date BETWEEN v_start AND v_end
  ),
  planned_ct_raw AS (
    SELECT
      public.att_norm_nik(lb.employee_no) AS nik_key,
      CASE
        WHEN jsonb_typeof(d) = 'string' THEN trim(both '"' from d::text)
        WHEN jsonb_typeof(d) = 'object' THEN trim(coalesce(d ->> 'date', ''))
        ELSE ''
      END AS date_txt,
      upper(coalesce(CASE WHEN jsonb_typeof(d) = 'object' THEN d ->> 'source' ELSE 'CT' END, 'CT')) AS src
    FROM public.employee_leave_balances lb,
         LATERAL jsonb_array_elements(lb.diambil_dates) AS d
    WHERE jsonb_typeof(lb.diambil_dates) = 'array'
      AND jsonb_array_length(lb.diambil_dates) > 0
  ),
  planned_ct_dates AS (
    SELECT DISTINCT nik_key, date_txt::date AS ct_date
    FROM planned_ct_raw
    WHERE src <> 'PC'
      AND date_txt ~ '^\d{4}-\d{2}-\d{2}$'
      AND date_txt::date BETWEEN v_start AND v_end
  ),
  emp_day_grid AS MATERIALIZED (
    SELECT
      se.employee_no,
      se.nik_key,
      se.full_name,
      se.department,
      se.position,
      se.home_base,
      se.company_entity,
      se.remaining_leave,
      se.meal_ex_mode,
      se.meal_ex_wd_amt,
      se.meal_ex_sa_amt,
      se.meal_ex_inc_ekstra,
      se.meal_ex_reason,

      dc.work_date,
      dc.date_str,
      dc.day_num,
      dc.day_short,
      dc.is_sunday,
      dc.is_saturday,
      dc.is_holiday,
      (se.join_date IS NOT NULL AND dc.work_date < se.join_date) AS is_pre_join,
      (dc.is_weekend OR (dc.is_holiday AND hs.nik_key IS NULL)) AS is_off_day,

      CASE WHEN dc.is_saturday THEN se.sa_start ELSE se.wd_start END AS sched_start,
      CASE WHEN dc.is_saturday THEN se.sa_end ELSE se.wd_end END AS sched_end,
      CASE WHEN dc.is_saturday THEN se.sa_start_sec ELSE se.wd_start_sec END AS sched_start_sec,
      CASE WHEN dc.is_saturday THEN se.sa_end_sec ELSE se.wd_end_sec END AS sched_end_sec,

      COALESCE(me.ev_in, '') AS uploaded_check_in,
      COALESCE(me.ev_out, '') AS uploaded_check_out,
      COALESCE(rv.is_lewat_hari, false) AS is_lewat_hari,
      CASE
        WHEN COALESCE(rv.is_lewat_hari, false) AND NULLIF(rv.rev_in_norm, '') IS NOT NULL THEN rv.rev_in_norm
        ELSE COALESCE(NULLIF(me.ev_in, ''), NULLIF(rv.rev_in_norm, ''), '')
      END AS check_in,
      CASE
        WHEN COALESCE(rv.is_lewat_hari, false) AND NULLIF(rv.rev_out_norm, '') IS NOT NULL THEN rv.rev_out_norm
        ELSE COALESCE(NULLIF(me.ev_out, ''), NULLIF(rv.rev_out_norm, ''), '')
      END AS check_out,
      (me.nik_key IS NOT NULL) AS has_ev,
      COALESCE(me.best_source_type, '') AS ev_source_type,
      COALESCE(me.best_raw_code, '') AS ev_raw_code,
      COALESCE(me.best_source_status, '') AS ev_source_status,
      ((se.company_entity = 'REHOLZ' OR COALESCE(me.ev_is_reholz, false)) AND COALESCE(me.reholz_ontime, false)) AS reholz_ontime,
      (se.company_entity = 'REHOLZ' OR COALESCE(me.ev_is_reholz, false)) AS is_reholz_day,

      (pct.ct_date IS NOT NULL) AS has_planned_ct,

      rv.final_code AS rev_final_code,
      COALESCE(rv.is_confirmed, false) AS rev_is_confirmed,
      COALESCE(rv.reason, '') AS rev_reason,
      (rv.nik_key IS NOT NULL) AS has_rev,

      mov.eligible AS ov_eligible,
      mov.reason AS ov_reason,
      (mov.nik_key IS NOT NULL) AS has_meal_ov
    FROM staff_emps se
    CROSS JOIN date_ctx dc
    LEFT JOIN hol_sched_map hs ON hs.nik_key = se.nik_key AND hs.work_date = dc.work_date
    LEFT JOIN merged_ev me ON me.nik_key = se.nik_key AND me.work_date = dc.work_date
    LEFT JOIN reviews_map rv ON rv.nik_key = se.nik_key AND rv.work_date = dc.work_date
    LEFT JOIN meal_ov_map mov ON mov.nik_key = se.nik_key AND mov.work_date = dc.work_date
    LEFT JOIN planned_ct_dates pct ON pct.nik_key = se.nik_key AND pct.ct_date = dc.work_date
  ),
  evaluated_days AS MATERIALIZED (
    SELECT
      g.*,
      (LEAST(86340, g.sched_start_sec + GREATEST(0, v_late_thr - 1) * 60) + 59) AS late_cutoff_sec,
      (LEAST(86340, g.sched_start_sec + GREATEST(0, v_meal_thr - 1) * 60) + 59) AS meal_cutoff_sec,
      (g.sched_end_sec - (v_early_thr * 60)) AS early_cutoff_sec,
      ts.raw_in_sec AS in_sec,
      ts.raw_out_sec AS out_sec,
      CASE
        WHEN ts.raw_out_sec IS NULL THEN NULL
        WHEN g.is_lewat_hari AND (ts.raw_out_sec < 43200 OR (ts.raw_in_sec IS NOT NULL AND ts.raw_out_sec <= ts.raw_in_sec))
          THEN ts.raw_out_sec + 86400
        WHEN ts.raw_out_sec < 21600 AND COALESCE(ts.raw_in_sec, -1) >= 21600
          THEN ts.raw_out_sec + 86400
        ELSE ts.raw_out_sec
      END AS eff_out_sec,
      CASE
        WHEN ts.raw_out_sec IS NULL THEN NULL
        WHEN (g.is_lewat_hari AND ts.raw_out_sec < 43200)
          OR (ts.raw_out_sec < 43200 AND ts.raw_in_sec IS NOT NULL AND ts.raw_out_sec < ts.raw_in_sec)
          THEN ts.raw_out_sec + 86400
        ELSE ts.raw_out_sec
      END AS eff_meal_out_sec,
      (g.check_in <> '') AS has_in,
      (g.check_out <> '') AS has_out,
      ((g.check_in <> '') <> (g.check_out <> '')) AS has_incomplete_pair,
      public.att_normalize_staff_code(COALESCE(NULLIF(g.ev_source_status, ''), g.ev_raw_code), g.is_reholz_day) AS raw_norm_code
    FROM emp_day_grid g
    CROSS JOIN LATERAL (
      SELECT
        public.att_time_to_seconds(g.check_in) AS raw_in_sec,
        public.att_time_to_seconds(g.check_out) AS raw_out_sec
    ) ts
  ),
  day_results AS MATERIALIZED (
    SELECT
      e.*,
      (NOT e.is_pre_join AND NOT e.reholz_ontime AND e.has_in AND e.in_sec > e.late_cutoff_sec) AS is_late_rule,
      (NOT e.is_pre_join AND NOT e.reholz_ontime AND e.has_out AND (CASE WHEN v_early_thr = 0 THEN e.eff_out_sec < e.sched_end_sec ELSE e.eff_out_sec <= e.early_cutoff_sec END)) AS is_early_rule,
      CASE
        WHEN e.is_pre_join THEN '-'
        WHEN v_preserve_confirmed AND e.rev_is_confirmed AND COALESCE(e.rev_final_code, '') <> '' THEN public.att_normalize_staff_code(e.rev_final_code, e.is_reholz_day)
        WHEN e.has_planned_ct AND NOT e.is_off_day AND NOT e.has_in AND NOT e.has_out AND NOT (e.has_ev AND e.raw_norm_code IN ('S', 'I', 'A', 'CT', 'CI', 'PC', 'L', 'OFF', 'DS')) THEN 'CT'
        WHEN e.has_rev AND NOT e.rev_is_confirmed AND e.rev_final_code = 'PERLU_PEMERIKSAAN_HR' THEN 'PERLU_PEMERIKSAAN_HR'
        WHEN e.has_ev THEN
          CASE
            WHEN e.raw_norm_code IN ('S', 'I', 'A', 'CT', 'CI', 'PC', 'L', 'OFF', 'DS') THEN e.raw_norm_code
            WHEN e.has_in AND e.has_out THEN
              CASE
                WHEN e.is_off_day OR e.reholz_ontime THEN 'H'
                WHEN (e.in_sec > e.late_cutoff_sec) AND (CASE WHEN v_early_thr = 0 THEN e.eff_out_sec < e.sched_end_sec ELSE e.eff_out_sec <= e.early_cutoff_sec END) THEN v_late_early_prio
                WHEN (e.in_sec > e.late_cutoff_sec) THEN 'T'
                WHEN (CASE WHEN v_early_thr = 0 THEN e.eff_out_sec < e.sched_end_sec ELSE e.eff_out_sec <= e.early_cutoff_sec END) THEN 'PA'
                ELSE 'H'
              END
            WHEN e.has_incomplete_pair AND v_meal_req_checkout AND NOT e.reholz_ontime THEN 'PERLU_PEMERIKSAAN_HR'
            WHEN e.has_in OR e.has_out THEN
              CASE
                WHEN e.is_off_day OR e.reholz_ontime THEN 'H'
                WHEN e.has_in AND (e.in_sec > e.late_cutoff_sec) THEN 'T'
                WHEN e.has_out AND (CASE WHEN v_early_thr = 0 THEN e.eff_out_sec < e.sched_end_sec ELSE e.eff_out_sec <= e.early_cutoff_sec END) THEN 'PA'
                ELSE 'H'
              END
            WHEN e.raw_norm_code = 'H' THEN 'H'
            WHEN e.raw_norm_code IN ('T', 'PA') THEN CASE WHEN e.reholz_ontime THEN 'H' ELSE e.raw_norm_code END
            WHEN e.is_off_day THEN 'OFF'
            WHEN e.has_planned_ct THEN 'CT'
            ELSE v_auto_no_punch
          END
        WHEN e.has_rev AND COALESCE(e.rev_final_code, '') <> '' AND NOT (e.is_off_day AND NOT e.rev_is_confirmed AND upper(trim(e.rev_final_code)) = 'L') THEN public.att_normalize_staff_code(e.rev_final_code, e.is_reholz_day)
        WHEN e.is_off_day THEN 'OFF'
        WHEN e.has_planned_ct THEN 'CT'
        ELSE v_auto_no_punch
      END AS final_code
    FROM evaluated_days e
  ),
  day_final AS (
    SELECT
      d.*,
      (v_preserve_confirmed AND d.rev_is_confirmed AND COALESCE(d.rev_final_code, '') <> '' AND NOT d.is_pre_join) AS is_confirmed_day,
      (NOT d.is_pre_join AND (d.final_code = 'PERLU_PEMERIKSAAN_HR')) AS needs_review_day,
      CASE
        WHEN v_mode <> 'full' THEN 0::numeric
        WHEN d.is_pre_join OR d.in_sec IS NULL OR d.eff_out_sec IS NULL THEN 0::numeric
        WHEN d.is_off_day THEN
          CASE
            WHEN d.eff_out_sec <= d.in_sec THEN 0::numeric
            ELSE round(((d.eff_out_sec - d.in_sec) / 3600.0)::numeric, 2)
          END
        ELSE
          CASE
            WHEN d.eff_out_sec <= (CASE WHEN d.is_saturday THEN v_ekstra_sa_start_sec ELSE v_ekstra_wd_start_sec END) THEN 0::numeric
            ELSE round(((d.eff_out_sec - (CASE WHEN d.is_saturday THEN v_ekstra_sa_start_sec ELSE v_ekstra_wd_start_sec END)) / 3600.0)::numeric, 2)
          END
      END AS ot_hours
    FROM day_results d
  ),
  day_with_meals AS MATERIALIZED (
    SELECT
      df.*,
      CASE
        WHEN v_mode = 'report' THEN NULL::text[]
        ELSE ARRAY_REMOVE(ARRAY[
          CASE WHEN df.is_late_rule THEN 'T' END,
          CASE WHEN df.is_early_rule THEN 'PA' END,
          CASE WHEN df.has_incomplete_pair AND v_meal_req_checkout THEN CASE WHEN df.has_in THEN 'Tanpa Clock Out' ELSE 'Tanpa Clock In' END END
        ], NULL)
      END AS rule_flags,
      CASE
        WHEN v_mode = 'report' OR df.is_pre_join THEN false
        WHEN v_mode = 'manage' AND NOT df.has_meal_ov THEN false
        WHEN df.has_meal_ov THEN (df.ov_eligible AND (CASE WHEN df.is_saturday THEN CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_sa_amt ELSE v_sat_meal_amt END ELSE CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_meal_amt END END) > 0)
        WHEN df.meal_ex_mode = 'none' OR NOT v_meal_enabled THEN false
        WHEN df.final_code IN ('S', 'I', 'A', 'CT', 'CI', 'PC', 'DS') THEN false
        WHEN (df.final_code IN ('L', 'OFF') AND NOT df.has_in AND NOT df.has_out) OR df.is_off_day THEN
          (v_hol_meal_enabled AND (CASE WHEN v_meal_req_checkout THEN (df.has_in AND df.has_out) ELSE (df.has_in OR df.has_out) END) AND (CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_hol_meal_amt END) > 0)
        WHEN df.final_code = 'H' AND v_meal_auto_manual AND NOT df.has_in AND NOT df.has_out THEN
          (CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_meal_amt END) > 0
        WHEN v_meal_req_checkout AND (NOT df.has_in OR NOT df.has_out) THEN false
        WHEN df.is_saturday THEN
          v_sat_meal_enabled
          AND ((NOT v_sat_meal_req_cutoff AND (df.has_in OR df.has_out OR (df.final_code = 'H' AND v_meal_auto_manual))) OR (df.eff_meal_out_sec IS NOT NULL AND df.eff_meal_out_sec >= v_sat_meal_cutoff_sec))
          AND (CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_sa_amt ELSE v_sat_meal_amt END) > 0
        WHEN v_early_meal_forfeit AND df.eff_meal_out_sec IS NOT NULL AND df.eff_meal_out_sec < v_early_meal_cutoff_sec THEN false
        WHEN df.has_in THEN (df.reholz_ontime OR df.in_sec <= df.meal_cutoff_sec) AND (CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_meal_amt END) > 0
        WHEN df.final_code = 'H' AND v_meal_auto_manual THEN (CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_meal_amt END) > 0
        ELSE false
      END AS meal_eligible,
      CASE
        WHEN v_mode <> 'full' OR df.is_pre_join THEN 0
        WHEN df.has_meal_ov THEN CASE WHEN df.ov_eligible THEN CASE WHEN df.is_saturday THEN CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_sa_amt ELSE v_sat_meal_amt END ELSE CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_meal_amt END END ELSE 0 END
        WHEN df.meal_ex_mode = 'none' OR NOT v_meal_enabled THEN 0
        WHEN df.final_code IN ('S', 'I', 'A', 'CT', 'CI', 'PC', 'DS') THEN 0
        WHEN (df.final_code IN ('L', 'OFF') AND NOT df.has_in AND NOT df.has_out) OR df.is_off_day THEN
          CASE WHEN v_hol_meal_enabled AND (CASE WHEN v_meal_req_checkout THEN (df.has_in AND df.has_out) ELSE (df.has_in OR df.has_out) END) THEN CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_hol_meal_amt END ELSE 0 END
        WHEN df.final_code = 'H' AND v_meal_auto_manual AND NOT df.has_in AND NOT df.has_out THEN
          CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_meal_amt END
        WHEN v_meal_req_checkout AND (NOT df.has_in OR NOT df.has_out) THEN 0
        WHEN df.is_saturday THEN
          CASE WHEN v_sat_meal_enabled AND ((NOT v_sat_meal_req_cutoff AND (df.has_in OR df.has_out OR (df.final_code = 'H' AND v_meal_auto_manual))) OR (df.eff_meal_out_sec IS NOT NULL AND df.eff_meal_out_sec >= v_sat_meal_cutoff_sec))
          THEN CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_sa_amt ELSE v_sat_meal_amt END ELSE 0 END
        WHEN v_early_meal_forfeit AND df.eff_meal_out_sec IS NOT NULL AND df.eff_meal_out_sec < v_early_meal_cutoff_sec THEN 0
        WHEN df.has_in AND (df.reholz_ontime OR df.in_sec <= df.meal_cutoff_sec) THEN CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_meal_amt END
        WHEN df.final_code = 'H' AND v_meal_auto_manual THEN CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_meal_amt END
        ELSE 0
      END AS meal_amount,
      CASE
        WHEN v_mode = 'report' THEN ''
        WHEN v_mode = 'manage' AND NOT df.has_meal_ov THEN ''
        WHEN df.is_pre_join THEN 'Belum bergabung'
        WHEN df.has_meal_ov THEN COALESCE(NULLIF(df.ov_reason, ''), CASE WHEN df.ov_eligible THEN 'Override Manual: Dapat' ELSE 'Override Manual: Tidak Dapat' END)
        WHEN df.meal_ex_mode = 'none' THEN CASE WHEN df.meal_ex_reason <> '' THEN 'Pengecualian Karyawan: ' || df.meal_ex_reason ELSE 'Pengecualian Karyawan' END
        WHEN df.final_code IN ('S', 'I', 'A', 'CT', 'CI', 'PC', 'DS') THEN 'Status ' || df.final_code
        WHEN df.is_off_day THEN CASE WHEN v_hol_meal_enabled AND df.has_in AND df.has_out THEN 'Masuk Hari Libur' ELSE 'Libur' END
        WHEN v_meal_req_checkout AND (NOT df.has_in OR NOT df.has_out) THEN
          CASE WHEN NOT df.has_in AND NOT df.has_out THEN 'Belum ada jam masuk & pulang' WHEN NOT df.has_in THEN 'Tanpa Clock In (Uang Makan Hangus)' ELSE 'Tanpa Clock Out (Uang Makan Hangus)' END
        WHEN df.is_saturday THEN
          CASE WHEN df.eff_meal_out_sec IS NOT NULL AND df.eff_meal_out_sec >= v_sat_meal_cutoff_sec THEN 'Sabtu >= Cutoff' ELSE 'Hari Sabtu (Tidak dapat uang makan)' END
        WHEN v_early_meal_forfeit AND df.eff_meal_out_sec IS NOT NULL AND df.eff_meal_out_sec < v_early_meal_cutoff_sec THEN 'Pulang Awal (Uang Makan Hangus)'
        WHEN df.reholz_ontime AND df.has_in THEN 'Ket Reholz: Ontime'
        WHEN df.has_in AND df.in_sec <= df.meal_cutoff_sec THEN 'Dapat Uang Makan'
        WHEN df.has_in THEN 'Terlambat melewati batas uang makan'
        ELSE 'Tidak ada jam masuk'
      END AS meal_reason,
      CASE
        WHEN v_mode <> 'full' OR df.is_pre_join OR NOT v_ekstra_enabled THEN 0
        WHEN df.meal_ex_mode = 'none' AND NOT df.meal_ex_inc_ekstra THEN 0
        WHEN v_meal_req_checkout AND NOT (df.has_in AND df.has_out) THEN 0
        WHEN NOT (df.final_code IN ('H', 'T', 'PA') OR (df.is_off_day AND df.has_in AND df.has_out)) THEN 0
        WHEN df.ot_hours < (v_ekstra_min_h - 0.00001) THEN 0
        ELSE CASE
          WHEN (1 + floor((df.ot_hours - v_ekstra_min_h + 0.00001) / 2.0)::int) <= 0 THEN 0
          WHEN (1 + floor((df.ot_hours - v_ekstra_min_h + 0.00001) / 2.0)::int) = 1 THEN v_ekstra_1st
          WHEN (1 + floor((df.ot_hours - v_ekstra_min_h + 0.00001) / 2.0)::int) = 2 THEN v_ekstra_1st + v_ekstra_2nd
          WHEN (1 + floor((df.ot_hours - v_ekstra_min_h + 0.00001) / 2.0)::int) = 3 THEN v_ekstra_1st + v_ekstra_2nd + v_ekstra_3rd
          ELSE v_ekstra_1st + v_ekstra_2nd + v_ekstra_3rd + ((1 + floor((df.ot_hours - v_ekstra_min_h + 0.00001) / 2.0)::int) - 3) * v_ekstra_next
        END
      END AS ekstra_amount
    FROM day_final df
  ),
  day_with_meals_sorted AS (
    SELECT *
    FROM day_with_meals
    ORDER BY full_name ASC, employee_no ASC, work_date ASC
  ),
  per_emp AS MATERIALIZED (
    SELECT
      dm.employee_no,
      dm.full_name AS employee_name,
      dm.department,
      dm.position,
      dm.home_base,
      dm.company_entity,
      max(dm.remaining_leave) AS remaining_leave,
      count(*) FILTER (WHERE NOT dm.is_pre_join AND NOT dm.is_off_day)::int AS scheduled_days,
      count(*) FILTER (WHERE dm.final_code = 'H')::int AS cnt_h,
      count(*) FILTER (WHERE dm.final_code = 'S')::int AS cnt_s,
      count(*) FILTER (WHERE dm.final_code = 'I')::int AS cnt_i,
      count(*) FILTER (WHERE dm.final_code = 'A')::int AS cnt_a,
      count(*) FILTER (WHERE dm.final_code = 'T')::int AS cnt_t,
      count(*) FILTER (WHERE dm.final_code = 'PA')::int AS cnt_pa,
      count(*) FILTER (WHERE dm.final_code = 'CT')::int AS cnt_ct,
      count(*) FILTER (WHERE dm.final_code = 'CI')::int AS cnt_ci,
      count(*) FILTER (WHERE dm.final_code = 'PC')::int AS cnt_pc,
      count(*) FILTER (WHERE dm.final_code = 'L')::int AS cnt_l,
      count(*) FILTER (WHERE dm.final_code = 'OFF')::int AS cnt_off,
      count(*) FILTER (WHERE dm.final_code = 'DS')::int AS cnt_ds,
      count(*) FILTER (WHERE dm.final_code = 'PERLU_PEMERIKSAAN_HR')::int AS cnt_pending,
      json_agg(
        CASE
          WHEN v_mode = 'report' THEN
            json_build_object(
              'work_date', dm.date_str,
              'code', dm.final_code
            )
          WHEN v_mode = 'manage' THEN
            json_strip_nulls(json_build_object(
              'work_date', dm.date_str,
              'check_in', NULLIF(dm.check_in, ''),
              'check_out', NULLIF(dm.check_out, ''),
              'uploaded_check_in', NULLIF(dm.uploaded_check_in, ''),
              'uploaded_check_out', NULLIF(dm.uploaded_check_out, ''),
              'isLewatHari', NULLIF(dm.is_lewat_hari, false),
              'isOvernight', NULLIF(dm.is_lewat_hari, false),
              'ruleFlags', CASE WHEN array_length(dm.rule_flags, 1) > 0 THEN dm.rule_flags ELSE NULL END,
              'getsMealAllowance', NULLIF(dm.meal_eligible, false),
              'mealReason', NULLIF(dm.meal_reason, ''),
              'mealOverridden', NULLIF(dm.has_meal_ov, false),
              'code', dm.final_code,
              'is_confirmed', NULLIF(dm.is_confirmed_day, false),
              'review_reason', NULLIF(CASE
                WHEN dm.rev_reason <> '' THEN dm.rev_reason
                WHEN dm.final_code = 'CT' AND dm.has_planned_ct AND NOT dm.is_confirmed_day THEN 'Cuti Tahunan (Annual Leave)'
                ELSE ''
              END, '')
            ))
          ELSE
            json_build_object(
              'work_date', dm.date_str,
              'dayNum', dm.day_num,
              'dayShort', dm.day_short,
              'isOffDay', dm.is_off_day,
              'isSunday', dm.is_sunday,
              'isHoliday', dm.is_holiday,
              'isLewatHari', dm.is_lewat_hari,
              'isOvernight', dm.is_lewat_hari,
              'check_in', dm.check_in,
              'check_out', dm.check_out,
              'uploaded_check_in', dm.uploaded_check_in,
              'uploaded_check_out', dm.uploaded_check_out,
              'scheduleStart', dm.sched_start,
              'scheduleEnd', dm.sched_end,
              'ruleFlags', COALESCE(dm.rule_flags, ARRAY[]::text[]),
              'getsMealAllowance', dm.meal_eligible,
              'mealAmount', dm.meal_amount,
              'mealReason', dm.meal_reason,
              'mealOverridden', dm.has_meal_ov,
              'overtimeHours', dm.ot_hours,
              'ekstraMealAmount', dm.ekstra_amount,
              'raw_code', dm.ev_raw_code,
              'code', dm.final_code,
              'is_confirmed', dm.is_confirmed_day,
              'needs_review', dm.needs_review_day,
              'review_reason', CASE
                WHEN dm.rev_reason <> '' THEN dm.rev_reason
                WHEN dm.final_code = 'CT' AND dm.has_planned_ct AND NOT dm.is_confirmed_day THEN 'Cuti Tahunan (Annual Leave)'
                ELSE ''
              END,
              'source_type', CASE
                WHEN dm.ev_source_type <> '' THEN dm.ev_source_type
                WHEN dm.final_code = 'CT' AND dm.has_planned_ct THEN 'annual_leave'
                WHEN dm.is_off_day THEN 'calendar'
                ELSE 'none'
              END
            )
        END
      ) AS days_json
    FROM day_with_meals_sorted dm
    GROUP BY dm.employee_no, dm.full_name, dm.department, dm.position, dm.home_base, dm.company_entity
  ),
  emp_summaries AS (
    SELECT
      json_agg(
        CASE
          WHEN v_mode = 'report' THEN
            json_build_object(
              'employee_no', pe.employee_no,
              'employee_name', pe.employee_name,
              'department', pe.department,
              'counts', json_build_object(
                'H', pe.cnt_h, 'S', pe.cnt_s, 'I', pe.cnt_i, 'A', pe.cnt_a,
                'T', pe.cnt_t, 'PA', pe.cnt_pa, 'CT', pe.cnt_ct, 'CI', pe.cnt_ci,
                'PC', pe.cnt_pc, 'L', pe.cnt_l, 'OFF', pe.cnt_off, 'DS', pe.cnt_ds, 'PENDING', pe.cnt_pending
              ),
              'days', pe.days_json
            )
          ELSE
            json_build_object(
              'employee_no', pe.employee_no,
              'employee_name', pe.employee_name,
              'department', pe.department,
              'position', pe.position,
              'home_base', pe.home_base,
              'company_entity', pe.company_entity,
              'is_driver', false,
              'scheduled_days', pe.scheduled_days,
              'counts', json_build_object(
                'H', pe.cnt_h, 'S', pe.cnt_s, 'I', pe.cnt_i, 'A', pe.cnt_a,
                'T', pe.cnt_t, 'PA', pe.cnt_pa, 'CT', pe.cnt_ct, 'CI', pe.cnt_ci,
                'PC', pe.cnt_pc, 'L', pe.cnt_l, 'OFF', pe.cnt_off, 'DS', pe.cnt_ds, 'PENDING', pe.cnt_pending
              ),
              'totalPresent', (pe.cnt_h + pe.cnt_t + pe.cnt_pa + pe.cnt_ds),
              'totalHadir', round((pe.cnt_h + pe.cnt_t + pe.cnt_pa + pe.cnt_ds + pe.cnt_ct + pe.cnt_ci + pe.cnt_pc)::numeric, 2),
              'absenPotong', pe.cnt_a,
              'totalPotonganHari', round((pe.cnt_a + pe.cnt_t * v_late_weight)::numeric, 2),
              'bobotKetidakhadiran', round((pe.cnt_a + pe.cnt_s + pe.cnt_i + pe.cnt_t * v_late_weight)::numeric, 2),
              'effectivePaidDays', round(LEAST(v_max_paid_cap, GREATEST(0::numeric, (pe.cnt_h + pe.cnt_t + pe.cnt_pa + pe.cnt_ds + pe.cnt_ct + pe.cnt_ci + pe.cnt_pc) - (pe.cnt_a + pe.cnt_t * v_late_weight)))::numeric, 2),
              'presencePct', CASE
                WHEN (CASE WHEN pe.scheduled_days > 0 THEN LEAST(pe.scheduled_days::numeric, v_work_basis) ELSE v_work_basis END) > 0
                  THEN round(((pe.cnt_h + pe.cnt_t + pe.cnt_pa + pe.cnt_ds + pe.cnt_ct + pe.cnt_ci + pe.cnt_pc)::numeric / (CASE WHEN pe.scheduled_days > 0 THEN LEAST(pe.scheduled_days::numeric, v_work_basis) ELSE v_work_basis END)) * 10000) / 100
                ELSE 100
              END,
              'evalStatus', CASE
                WHEN (
                  CASE
                    WHEN (CASE WHEN pe.scheduled_days > 0 THEN LEAST(pe.scheduled_days::numeric, v_work_basis) ELSE v_work_basis END) > 0
                      THEN ((pe.cnt_a + pe.cnt_s + pe.cnt_i + pe.cnt_t * v_late_weight)::numeric / (CASE WHEN pe.scheduled_days > 0 THEN LEAST(pe.scheduled_days::numeric, v_work_basis) ELSE v_work_basis END))
                    ELSE 0
                  END
                ) > v_warn_threshold THEN 'Perhatian / Surat Peringatan'
                ELSE 'Baik'
              END,
              'remainingLeave', pe.remaining_leave,
              'leaveCandidate', (pe.cnt_a > 0 AND COALESCE(pe.remaining_leave, 0) > 0),
              'days', pe.days_json
            )
        END
        ORDER BY pe.employee_name ASC
      )::jsonb AS s_json
    FROM per_emp pe
  )
  SELECT
    COALESCE(ma.m_json, '[]'::jsonb),
    COALESCE(ma.h_json, '[]'::jsonb),
    COALESCE(es.s_json, '[]'::jsonb)
  INTO v_day_meta, v_holiday_dates, v_summaries
  FROM meta_agg ma CROSS JOIN emp_summaries es;

  RETURN jsonb_build_object(
    'version', 'v32',
    'window', jsonb_build_object(
      'startDate', to_char(v_start, 'YYYY-MM-DD'),
      'endDate', to_char(v_end, 'YYYY-MM-DD'),
      'dayMeta', v_day_meta,
      'holidayDates', v_holiday_dates
    ),
    'summaries', v_summaries
  );
END;
$$;

-- 2. Staff Meal Report RPC v32
CREATE OR REPLACE FUNCTION public.get_staff_meal_report_rpc(
  p_anchor_date date,
  p_entity text DEFAULT 'ALL'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_allowed boolean := false;
  v_att jsonb := '{}'::jsonb;
  v_drv jsonb := '{}'::jsonb;
  v_anchor date := COALESCE(p_anchor_date, (now() AT TIME ZONE 'Asia/Jakarta')::date);
  v_start_dow int := 5;
  v_length_days int := 7;
  v_back_days int := 0;
  v_start_date date;
  v_end_date date;
  v_entity text := upper(coalesce(nullif(trim(p_entity), ''), 'ALL'));

  v_prio_arr text[] := ARRAY['laporan_absensi_sync', 'mitra_transaksi', 'mitra_presensi', 'radin_xlsx'];
  v_excluded_driver_names text[] := ARRAY['SIKUS'];
  v_excluded_att_niks text[] := ARRAY[]::text[];
  v_excluded_att_names text[] := ARRAY[]::text[];
  v_none_ex_niks text[] := ARRAY[]::text[];
  v_none_ex_names text[] := ARRAY[]::text[];

  v_late_thr int := 1;
  v_early_thr int := 1;
  v_meal_thr int := 6;
  v_late_early_prio text := 'T';
  v_meal_enabled boolean := true;
  v_meal_amt int := 10000;
  v_early_meal_forfeit boolean := true;
  v_early_meal_cutoff text := '15:00:00';
  v_early_meal_cutoff_sec int := 54000;
  v_sat_meal_enabled boolean := true;
  v_sat_meal_req_cutoff boolean := true;
  v_sat_meal_cutoff text := '15:00:00';
  v_sat_meal_cutoff_sec int := 54000;
  v_sat_amt int := 7500;
  v_hol_meal_enabled boolean := false;
  v_hol_meal_amt int := 10000;
  v_meal_req_checkout boolean := true;
  v_ekstra_enabled boolean := true;
  v_ekstra_min_h numeric := 2;
  v_ekstra_wd_start_sec int := 61200;
  v_ekstra_sa_start_sec int := 54000;
  v_is_legacy_3tier boolean := false;
  v_ekstra_1st int := 6000;
  v_ekstra_2nd int := 6000;
  v_ekstra_3rd int := 8000;
  v_ekstra_next int := 10000;
  v_meal_auto_manual boolean := false;
  v_exempt_reholz_sby boolean := true;
  v_meal_exc_managed boolean := false;
  v_auto_no_punch text := 'PERLU_PEMERIKSAAN_HR';
  v_preserve_confirmed boolean := true;

  v_pasuruan_wd_s text := '07:30';
  v_pasuruan_wd_e text := '17:00';
  v_pasuruan_sa_s text := '07:30';
  v_pasuruan_sa_e text := '12:00';
  v_sby_wd_s text := '08:00';
  v_sby_wd_e text := '17:00';
  v_sby_sa_s text := '08:00';
  v_sby_sa_e text := '12:00';

  v_day_full text[] := ARRAY['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  v_dates_arr jsonb := '[]'::jsonb;
  v_day_meta jsonb := '[]'::jsonb;
  v_rows jsonb := '[]'::jsonb;
  v_daily_totals jsonb := '[]'::jsonb;
  v_grand_days int := 0;
  v_grand_amt numeric := 0;
  v_grand_ekstra numeric := 0;
  v_grand_combined numeric := 0;
BEGIN
  SELECT public.is_portal_admin() INTO v_allowed;
  IF NOT COALESCE(v_allowed, false) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  SET LOCAL work_mem = '32MB';

  SELECT value -> 'attendance', value -> 'driver'
  INTO v_att, v_drv
  FROM public.portal_settings
  WHERE key = 'hrga_ops_settings_v1'
  LIMIT 1;

  v_att := COALESCE(v_att, '{}'::jsonb);
  v_drv := COALESCE(v_drv, '{}'::jsonb);

  v_start_dow := GREATEST(0, LEAST(6, COALESCE((v_att ->> 'mealPeriodStartDay')::int, 5)));
  v_length_days := GREATEST(1, LEAST(14, COALESCE((v_att ->> 'mealPeriodLengthDays')::int, 7)));
  v_back_days := ((EXTRACT(DOW FROM v_anchor)::int - v_start_dow + 7) % 7);
  v_start_date := v_anchor - v_back_days;
  v_end_date := v_start_date + (v_length_days - 1);

  IF jsonb_typeof(v_att -> 'sourcePriority') = 'array' AND jsonb_array_length(v_att -> 'sourcePriority') > 0 THEN
    SELECT array_agg(val) INTO v_prio_arr FROM jsonb_array_elements_text(v_att -> 'sourcePriority') AS val;
  END IF;
  IF jsonb_typeof(v_drv -> 'excludedDriverNames') = 'array' THEN
    SELECT COALESCE(array_agg(public.att_norm_name(val)), ARRAY['SIKUS'])
    INTO v_excluded_driver_names
    FROM jsonb_array_elements_text(v_drv -> 'excludedDriverNames') AS val
    WHERE trim(val) <> '';
  END IF;

  WITH combined_excl AS (
    SELECT
      public.att_norm_nik(x ->> 'employee_no') AS nik,
      public.att_norm_name(x ->> 'full_name') AS fname
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(v_att -> 'mealExceptions') = 'array' THEN v_att -> 'mealExceptions' ELSE '[]'::jsonb END
    ) AS x
    WHERE COALESCE((x ->> 'excludeAttendance')::boolean, false) = true
    UNION ALL
    SELECT
      public.att_norm_nik(x ->> 'employee_no') AS nik,
      public.att_norm_name(x ->> 'full_name') AS fname
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(v_att -> 'excludedEmployees') = 'array' THEN v_att -> 'excludedEmployees' ELSE '[]'::jsonb END
    ) AS x
  )
  SELECT
    COALESCE(array_agg(DISTINCT nik) FILTER (WHERE nik <> ''), ARRAY[]::text[]),
    COALESCE(array_agg(DISTINCT fname) FILTER (WHERE nik = '' AND fname <> ''), ARRAY[]::text[])
  INTO v_excluded_att_niks, v_excluded_att_names
  FROM combined_excl;

  IF jsonb_typeof(v_att -> 'mealExceptions') = 'array' THEN
    SELECT
      COALESCE(array_agg(public.att_norm_nik(x ->> 'employee_no')) FILTER (WHERE trim(coalesce(x ->> 'employee_no', '')) <> ''), ARRAY[]::text[]),
      COALESCE(array_agg(public.att_norm_name(x ->> 'full_name')) FILTER (WHERE trim(coalesce(x ->> 'employee_no', '')) = '' AND trim(coalesce(x ->> 'full_name', '')) <> ''), ARRAY[]::text[])
    INTO v_none_ex_niks, v_none_ex_names
    FROM jsonb_array_elements(v_att -> 'mealExceptions') AS x
    WHERE COALESCE(x ->> 'mode', 'none') = 'none'
      AND NOT COALESCE((x ->> 'includeEkstraMeal')::boolean, false);
  END IF;

  v_late_thr := GREATEST(0, COALESCE((v_att ->> 'lateThresholdMinutes')::int, 1));
  v_early_thr := GREATEST(0, COALESCE((v_att ->> 'earlyLeaveThresholdMinutes')::int, 1));
  v_meal_thr := GREATEST(1, COALESCE((v_att ->> 'mealThresholdMinutes')::int, 6));
  v_late_early_prio := CASE WHEN (v_att ->> 'lateAndEarlyPriority') = 'PA' THEN 'PA' ELSE 'T' END;
  v_meal_enabled := COALESCE((v_att ->> 'mealAllowanceEnabled')::boolean, true);
  v_meal_amt := GREATEST(0, COALESCE((v_att ->> 'mealAllowanceAmount')::int, 10000));
  v_early_meal_forfeit := COALESCE((v_att ->> 'earlyLeaveMealForfeitEnabled')::boolean, true);
  v_early_meal_cutoff := COALESCE(NULLIF(public.att_norm_time(COALESCE(NULLIF(v_att ->> 'earlyLeaveMealCutoffTime', ''), '15:00')), ''), '15:00:00');
  v_early_meal_cutoff_sec := COALESCE(public.att_time_to_seconds(v_early_meal_cutoff), 54000);
  v_sat_meal_enabled := COALESCE((v_att ->> 'saturdayMealEnabled')::boolean, true);
  v_sat_meal_req_cutoff := COALESCE((v_att ->> 'saturdayMealRequireCutoff')::boolean, true);
  v_sat_meal_cutoff := COALESCE(NULLIF(public.att_norm_time(COALESCE(NULLIF(v_att ->> 'saturdayMealCutoffTime', ''), '15:00')), ''), '15:00:00');
  v_sat_meal_cutoff_sec := COALESCE(public.att_time_to_seconds(v_sat_meal_cutoff), 54000);
  v_sat_amt := GREATEST(0, COALESCE((v_att ->> 'saturdayMealAllowanceAmount')::int, 7500));
  v_hol_meal_enabled := COALESCE((v_att ->> 'holidayMealEnabled')::boolean, false);
  v_hol_meal_amt := GREATEST(0, COALESCE((v_att ->> 'holidayMealAmount')::int, v_meal_amt));
  v_meal_req_checkout := COALESCE((v_att ->> 'mealRequireCheckout')::boolean, true);

  v_ekstra_enabled := COALESCE((v_att ->> 'ekstraMealEnabled')::boolean, true);
  v_ekstra_min_h := GREATEST(0.5, COALESCE((v_att ->> 'ekstraMealMinHours')::numeric, 2));
  v_ekstra_wd_start_sec := COALESCE(
    public.att_time_to_seconds(public.att_norm_time(COALESCE(NULLIF(v_att ->> 'ekstraMealWeekdayStartTime', ''), '17:00'))),
    61200
  );
  v_ekstra_sa_start_sec := COALESCE(
    public.att_time_to_seconds(public.att_norm_time(COALESCE(NULLIF(v_att ->> 'ekstraMealSaturdayStartTime', ''), '15:00'))),
    54000
  );
  v_is_legacy_3tier := (NOT (v_att ? 'ekstraMealThird2hAmount'))
    AND COALESCE((v_att ->> 'ekstraMealSecond2hAmount')::int, 8000) = 8000;
  v_ekstra_1st := GREATEST(0, COALESCE((v_att ->> 'ekstraMealFirst2hAmount')::int, 6000));
  v_ekstra_2nd := CASE
    WHEN v_is_legacy_3tier THEN 6000
    ELSE GREATEST(0, COALESCE((v_att ->> 'ekstraMealSecond2hAmount')::int, 6000))
  END;
  v_ekstra_3rd := CASE
    WHEN v_is_legacy_3tier THEN 8000
    ELSE GREATEST(0, COALESCE((v_att ->> 'ekstraMealThird2hAmount')::int, 8000))
  END;
  v_ekstra_next := GREATEST(0, COALESCE((v_att ->> 'ekstraMealNext2hAmount')::int, 10000));

  v_meal_auto_manual := COALESCE((v_att ->> 'mealAutoOnManualHadir')::boolean, false);
  v_exempt_reholz_sby := COALESCE((v_att ->> 'exemptReholzSurabayaFromMeal')::boolean, true);
  v_meal_exc_managed := COALESCE((v_att ->> 'mealExceptionsManaged')::boolean, false);
  v_auto_no_punch := CASE WHEN upper(coalesce(v_att ->> 'autoMarkNoPunchAs', '')) IN ('A', 'L', 'PERLU_PEMERIKSAAN_HR') THEN upper(v_att ->> 'autoMarkNoPunchAs') ELSE 'PERLU_PEMERIKSAAN_HR' END;
  v_preserve_confirmed := COALESCE((v_att ->> 'preserveConfirmedReviews')::boolean, true);

  v_pasuruan_wd_s := COALESCE(NULLIF(v_att -> 'workSchedules' -> 'pasuruan' ->> 'weekdayStart', ''), '07:30');
  v_pasuruan_wd_e := COALESCE(NULLIF(v_att -> 'workSchedules' -> 'pasuruan' ->> 'weekdayEnd', ''), '17:00');
  v_pasuruan_sa_s := COALESCE(NULLIF(v_att -> 'workSchedules' -> 'pasuruan' ->> 'saturdayStart', ''), '07:30');
  v_pasuruan_sa_e := COALESCE(NULLIF(v_att -> 'workSchedules' -> 'pasuruan' ->> 'saturdayEnd', ''), '12:00');

  v_sby_wd_s := COALESCE(NULLIF(v_att -> 'workSchedules' -> 'surabayaJakarta' ->> 'weekdayStart', ''), '08:00');
  v_sby_wd_e := COALESCE(NULLIF(v_att -> 'workSchedules' -> 'surabayaJakarta' ->> 'weekdayEnd', ''), '17:00');
  v_sby_sa_s := COALESCE(NULLIF(v_att -> 'workSchedules' -> 'surabayaJakarta' ->> 'saturdayStart', ''), '08:00');
  v_sby_sa_e := COALESCE(NULLIF(v_att -> 'workSchedules' -> 'surabayaJakarta' ->> 'saturdayEnd', ''), '12:00');

  WITH date_series AS (
    SELECT
      gs::date AS work_date,
      to_char(gs::date, 'YYYY-MM-DD') AS date_str,
      EXTRACT(DAY FROM gs)::int AS day_num,
      EXTRACT(MONTH FROM gs)::int AS month_num,
      EXTRACT(DOW FROM gs)::int AS dow,
      (ARRAY['Min','Sen','Sel','Rab','Kam','Jum','Sab'])[EXTRACT(DOW FROM gs)::int + 1] AS day_short,
      (EXTRACT(DOW FROM gs)::int = 0) AS is_sunday,
      (EXTRACT(DOW FROM gs)::int = 6) AS is_saturday
    FROM generate_series(v_start_date, v_end_date, interval '1 day') AS gs
  ),
  date_ctx AS MATERIALIZED (
    SELECT
      ds.*,
      COALESCE(cd.day_type, '') AS cal_day_type,
      (ds.is_sunday OR COALESCE(cd.day_type, '') = 'WEEKEND') AS is_weekend,
      (COALESCE(cd.day_type, '') IN ('HOLIDAY', 'CUTI_BERSAMA')) AS is_holiday
    FROM date_series ds
    LEFT JOIN (
      SELECT cal_date, day_type FROM public.attendance_calendar_days
      WHERE cal_date BETWEEN v_start_date AND v_end_date
    ) cd ON cd.cal_date = ds.work_date
  ),
  meta_agg AS (
    SELECT
      jsonb_agg(date_str ORDER BY work_date) AS d_arr,
      jsonb_agg(
        jsonb_build_object(
          'dateStr', date_str,
          'dayNum', day_num,
          'monthNum', month_num,
          'dow', dow,
          'dayShort', day_short,
          'isSunday', is_sunday
        )
        ORDER BY work_date
      ) AS m_json
    FROM date_ctx
  ),
  manual_sched_excs AS (
    SELECT
      public.att_norm_nik(x ->> 'employee_no') AS m_nik,
      public.att_norm_name(x ->> 'full_name') AS m_name,
      COALESCE(NULLIF(x ->> 'weekdayStart', ''), '07:30') AS wd_s,
      COALESCE(NULLIF(x ->> 'weekdayEnd', ''), '17:00') AS wd_e,
      COALESCE(NULLIF(x ->> 'saturdayStart', ''), '07:30') AS sa_s,
      COALESCE(NULLIF(x ->> 'saturdayEnd', ''), '12:00') AS sa_e
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(v_att -> 'workSchedules' -> 'manualExceptions') = 'array' THEN v_att -> 'workSchedules' -> 'manualExceptions' ELSE '[]'::jsonb END
    ) AS x
  ),
  ms_by_nik AS (
    SELECT DISTINCT ON (m_nik) m_nik, wd_s, wd_e, sa_s, sa_e FROM manual_sched_excs WHERE m_nik <> ''
  ),
  ms_by_name AS (
    SELECT DISTINCT ON (m_name) m_name, wd_s, wd_e, sa_s, sa_e FROM manual_sched_excs WHERE m_name <> ''
  ),
  kiln_sched_excs AS (
    SELECT
      public.att_norm_nik(x ->> 'employee_no') AS k_nik,
      public.att_norm_name(x ->> 'full_name') AS k_name,
      COALESCE(NULLIF(x ->> 'weekdayStart', ''), '07:30') AS wd_s,
      COALESCE(NULLIF(x ->> 'weekdayEnd', ''), '17:00') AS wd_e,
      COALESCE(NULLIF(x ->> 'saturdayStart', ''), '07:30') AS sa_s,
      COALESCE(NULLIF(x ->> 'saturdayEnd', ''), '12:00') AS sa_e
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(v_att -> 'workSchedules' -> 'kilnDryPersonnel') = 'array' THEN v_att -> 'workSchedules' -> 'kilnDryPersonnel' ELSE '[]'::jsonb END
    ) AS x
  ),
  ks_by_nik AS (
    SELECT DISTINCT ON (k_nik) k_nik, wd_s, wd_e, sa_s, sa_e FROM kiln_sched_excs WHERE k_nik <> ''
  ),
  ks_by_name AS (
    SELECT DISTINCT ON (k_name) k_name, wd_s, wd_e, sa_s, sa_e FROM kiln_sched_excs WHERE k_name <> ''
  ),
  meal_excs AS (
    SELECT
      x AS raw_obj,
      public.att_norm_nik(x ->> 'employee_no') AS ex_nik,
      public.att_norm_name(x ->> 'full_name') AS ex_name,
      COALESCE(x ->> 'mode', 'none') AS ex_mode,
      COALESCE((x ->> 'weekdayAmount')::int, 0) AS wd_amt,
      COALESCE((x ->> 'saturdayAmount')::int, 0) AS sa_amt,
      COALESCE((x ->> 'includeEkstraMeal')::boolean, false) AS inc_ekstra,
      COALESCE(x ->> 'reason', '') AS ex_reason
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(v_att -> 'mealExceptions') = 'array' THEN v_att -> 'mealExceptions' ELSE '[]'::jsonb END
    ) AS x
  ),
  mex_by_nik AS (
    SELECT DISTINCT ON (ex_nik) ex_nik, raw_obj, ex_mode, wd_amt, sa_amt, inc_ekstra, ex_reason FROM meal_excs WHERE ex_nik <> ''
  ),
  mex_by_name AS (
    SELECT DISTINCT ON (ex_name) ex_name, raw_obj, ex_mode, wd_amt, sa_amt, inc_ekstra, ex_reason FROM meal_excs WHERE ex_name <> ''
  ),
  eligible_staff_base AS (
    SELECT
      e.id,
      e.employee_no,
      public.att_norm_nik(e.employee_no) AS nik_key,
      e.full_name,
      public.att_norm_name(e.full_name) AS name_key,
      COALESCE(e.department, '') AS department,
      COALESCE(e.position, '') AS position,
      COALESCE(NULLIF(trim(e.home_base), ''), 'PASURUAN') AS home_base,
      CASE
        WHEN upper(coalesce(e.company_entity, '') || ' ' || coalesce(e.department, '')) ~* '(REHOLZ|RADIN|RML)' THEN 'REHOLZ'
        ELSE 'MITRA'
      END AS company_entity,
      e.join_date,
      (
        upper(coalesce(NULLIF(trim(e.home_base), ''), 'PASURUAN')) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)'
        OR upper(coalesce(e.position, '') || ' ' || coalesce(e.address, '')) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)'
      ) AS is_sby_jkt
    FROM public.employees e
    WHERE public.is_employee_active(e.is_active, e.employment_status)
      AND upper(coalesce(e.employee_no, '')) NOT LIKE '%ADMIN%'
      AND coalesce(e.position, '') !~* '(SOPIR|DRIVER)'
      AND coalesce(e.department, '') !~* '(SOPIR|DRIVER)'
      AND NOT EXISTS (
        SELECT 1 FROM unnest(v_excluded_driver_names) AS ex
        WHERE trim(ex) <> '' AND (
          public.att_norm_name(e.full_name) = ex
          OR ex = ANY(regexp_split_to_array(public.att_norm_name(e.full_name), '\s+'))
        )
      )
      AND NOT (public.att_norm_nik(e.employee_no) = ANY(v_excluded_att_niks))
      AND NOT (public.att_norm_name(e.full_name) = ANY(v_excluded_att_names))
      AND NOT (public.att_norm_nik(e.employee_no) = ANY(v_none_ex_niks))
      AND NOT (public.att_norm_name(e.full_name) = ANY(v_none_ex_names))
      AND (
        v_entity = 'ALL'
        OR (v_entity = 'REHOLZ' AND upper(coalesce(e.company_entity, '') || ' ' || coalesce(e.department, '')) ~* '(REHOLZ|RADIN|RML)')
        OR (v_entity = 'MITRA' AND upper(coalesce(e.company_entity, '') || ' ' || coalesce(e.department, '')) !~* '(REHOLZ|RADIN|RML)')
      )
      AND NOT (
        NOT v_meal_exc_managed
        AND v_exempt_reholz_sby
        AND upper(coalesce(e.company_entity, '') || ' ' || coalesce(e.department, '')) ~* '(REHOLZ|RADIN|RML)'
        AND upper(coalesce(NULLIF(trim(e.home_base), ''), 'PASURUAN')) ~* '(SURABAYA|SBY)'
      )
  ),
  staff_resolved AS (
    SELECT
      sb.*,
      COALESCE(msn.wd_s, msm.wd_s) AS ms_wd_s,
      COALESCE(msn.wd_e, msm.wd_e) AS ms_wd_e,
      COALESCE(msn.sa_s, msm.sa_s) AS ms_sa_s,
      COALESCE(msn.sa_e, msm.sa_e) AS ms_sa_e,
      COALESCE(ksn.wd_s, ksm.wd_s) AS ks_wd_s,
      COALESCE(ksn.wd_e, ksm.wd_e) AS ks_wd_e,
      COALESCE(ksn.sa_s, ksm.sa_s) AS ks_sa_s,
      COALESCE(ksn.sa_e, ksm.sa_e) AS ks_sa_e,
      COALESCE(mxn.raw_obj, mxm.raw_obj) AS meal_ex_obj,
      COALESCE(mxn.ex_mode, mxm.ex_mode) AS meal_ex_mode,
      COALESCE(mxn.wd_amt, mxm.wd_amt, v_meal_amt) AS meal_ex_wd_amt,
      COALESCE(mxn.sa_amt, mxm.sa_amt, v_sat_amt) AS meal_ex_sa_amt,
      COALESCE(mxn.inc_ekstra, mxm.inc_ekstra, false) AS meal_ex_inc_ekstra,
      COALESCE(mxn.ex_reason, mxm.ex_reason, '') AS meal_ex_reason
    FROM eligible_staff_base sb
    LEFT JOIN ms_by_nik msn ON msn.m_nik = sb.nik_key
    LEFT JOIN ms_by_name msm ON msn.m_nik IS NULL AND msm.m_name = sb.name_key
    LEFT JOIN ks_by_nik ksn ON ksn.k_nik = sb.nik_key
    LEFT JOIN ks_by_name ksm ON ksn.k_nik IS NULL AND ksm.k_name = sb.name_key
    LEFT JOIN mex_by_nik mxn ON mxn.ex_nik = sb.nik_key
    LEFT JOIN mex_by_name mxm ON mxn.ex_nik IS NULL AND mxm.ex_name = sb.name_key
  ),
  staff_sched AS (
    SELECT
      sr.*,
      CASE
        WHEN sr.company_entity = 'REHOLZ' THEN '08:00'
        WHEN sr.ms_wd_s IS NOT NULL THEN sr.ms_wd_s
        WHEN sr.ks_wd_s IS NOT NULL THEN sr.ks_wd_s
        WHEN sr.is_sby_jkt THEN v_sby_wd_s
        ELSE v_pasuruan_wd_s
      END AS wd_start,
      CASE
        WHEN sr.company_entity = 'REHOLZ' THEN '17:00'
        WHEN sr.ms_wd_e IS NOT NULL THEN sr.ms_wd_e
        WHEN sr.ks_wd_e IS NOT NULL THEN sr.ks_wd_e
        WHEN sr.is_sby_jkt THEN v_sby_wd_e
        ELSE v_pasuruan_wd_e
      END AS wd_end,
      CASE
        WHEN sr.company_entity = 'REHOLZ' THEN '08:00'
        WHEN sr.ms_sa_s IS NOT NULL THEN sr.ms_sa_s
        WHEN sr.ks_sa_s IS NOT NULL THEN sr.ks_sa_s
        WHEN sr.is_sby_jkt THEN v_sby_sa_s
        ELSE v_pasuruan_sa_s
      END AS sa_start,
      CASE
        WHEN sr.company_entity = 'REHOLZ' THEN '12:00'
        WHEN sr.ms_sa_e IS NOT NULL THEN sr.ms_sa_e
        WHEN sr.ks_sa_e IS NOT NULL THEN sr.ks_sa_e
        WHEN sr.is_sby_jkt THEN v_sby_sa_e
        ELSE v_pasuruan_sa_e
      END AS sa_end
    FROM staff_resolved sr
  ),
  staff_emps AS MATERIALIZED (
    SELECT
      ss.*,
      COALESCE(public.att_time_to_seconds(public.att_norm_time(ss.wd_start)), 27000) AS wd_start_sec,
      COALESCE(public.att_time_to_seconds(public.att_norm_time(ss.wd_end)), 61200) AS wd_end_sec,
      COALESCE(public.att_time_to_seconds(public.att_norm_time(ss.sa_start)), 27000) AS sa_start_sec,
      COALESCE(public.att_time_to_seconds(public.att_norm_time(ss.sa_end)), 43200) AS sa_end_sec
    FROM staff_sched ss
  ),
  raw_ev_sanitized AS MATERIALIZED (
    SELECT
      COALESCE(se_id.nik_key, se_nik.nik_key, public.att_norm_nik(r.employee_no)) AS nik_key,
      r.work_date,
      r.source_type,
      r.created_at,
      COALESCE(array_position(v_prio_arr, r.source_type), r.source_priority, 99) AS prio,
      ev_times.s_in,
      ev_times.s_out,
      CASE WHEN ev_flags.is_auto_off THEN 'OFF' ELSE r.raw_code END AS eff_raw_code,
      CASE WHEN ev_flags.is_auto_off THEN 'OFF' ELSE r.source_status END AS eff_source_status,
      public.att_is_reholz_ket_ontime(r.raw_payload) AS is_ket_ontime,
      (
        ev_flags.is_auto_off
        OR upper(trim(coalesce(r.source_status, r.raw_code, ''))) NOT IN ('', '-', '—', 'PERLU_PEMERIKSAAN_HR')
      ) AS has_strong_status,
      (
        r.source_type = 'radin_xlsx'
        OR COALESCE(r.raw_payload ->> 'org', '') ~* '(RADIN|REHOLZ)'
        OR COALESCE(r.raw_payload ->> 'branch', '') ~* '(RADIN|REHOLZ)'
      ) AS row_is_reholz,
      (
        ev_flags.is_auto_off
        OR public.att_normalize_staff_code(
          COALESCE(NULLIF(r.source_status, ''), r.raw_code, ''),
          (
            r.source_type = 'radin_xlsx'
            OR COALESCE(r.raw_payload ->> 'org', '') ~* '(RADIN|REHOLZ)'
            OR COALESCE(r.raw_payload ->> 'branch', '') ~* '(RADIN|REHOLZ)'
          )
        ) IN ('S', 'I', 'A', 'CT', 'CI', 'PC', 'L', 'OFF', 'DS')
      ) AS is_non_punch_strong
    FROM public.attendance_raw_events r
    CROSS JOIN LATERAL (
      SELECT
        public.att_norm_time(r.check_in) AS n_in,
        public.att_norm_time(r.check_out) AS n_out
    ) nt
    CROSS JOIN LATERAL (
      SELECT
        CASE WHEN nt.n_in <> '' AND nt.n_in = nt.n_out AND nt.n_in >= '12:00:00' THEN '' ELSE nt.n_in END AS s_in,
        CASE WHEN nt.n_in <> '' AND nt.n_in = nt.n_out AND nt.n_in < '12:00:00' THEN '' ELSE nt.n_out END AS s_out
    ) ev_times
    CROSS JOIN LATERAL (
      SELECT public.att_is_auto_day_off(r.raw_payload, r.raw_code, r.source_status, ev_times.s_in, ev_times.s_out) AS is_auto_off
    ) ev_flags
    LEFT JOIN staff_emps se_id ON r.employee_id IS NOT NULL AND se_id.id = r.employee_id
    LEFT JOIN staff_emps se_nik ON (r.employee_id IS NULL OR se_id.id IS NULL) AND se_nik.nik_key = public.att_norm_nik(r.employee_no)
    WHERE COALESCE(r.is_exception, false) = false
      AND r.work_date BETWEEN v_start_date AND v_end_date
  ),
  merged_agg AS (
    SELECT
      nik_key,
      work_date,
      (array_agg(s_in ORDER BY usable_rank ASC, prio ASC, created_at DESC NULLS LAST))[1] AS prim_in,
      (array_agg(s_out ORDER BY usable_rank ASC, prio ASC, created_at DESC NULLS LAST))[1] AS prim_out,
      (array_agg(is_non_punch_strong ORDER BY usable_rank ASC, prio ASC, created_at DESC NULLS LAST))[1] AS prim_non_punch,
      (array_agg(is_ket_ontime ORDER BY usable_rank ASC, prio ASC, created_at DESC NULLS LAST))[1] AS prim_ket_ontime,
      COALESCE((array_agg(eff_raw_code ORDER BY usable_rank ASC, prio ASC, created_at DESC NULLS LAST))[1], '') AS best_raw_code,
      COALESCE((array_agg(eff_source_status ORDER BY usable_rank ASC, prio ASC, created_at DESC NULLS LAST))[1], '') AS best_source_status,
      (array_agg(row_is_reholz ORDER BY usable_rank ASC, prio ASC, created_at DESC NULLS LAST))[1] AS ev_is_reholz,
      COALESCE(
        (array_agg(s_in ORDER BY usable_rank ASC, prio ASC, created_at DESC NULLS LAST)
          FILTER (WHERE NOT is_non_punch_strong AND s_in <> '' AND s_in < '12:00:00'))[1],
        (array_agg(s_in ORDER BY usable_rank ASC, prio ASC, created_at DESC NULLS LAST)
          FILTER (WHERE NOT is_non_punch_strong AND s_in <> ''))[1],
        ''
      ) AS fallback_in,
      COALESCE(
        (array_agg(s_out ORDER BY usable_rank ASC, prio ASC, created_at DESC NULLS LAST)
          FILTER (WHERE NOT is_non_punch_strong AND s_out <> ''))[1],
        ''
      ) AS fallback_out
    FROM (
      SELECT
        *,
        CASE
          WHEN ((s_in <> '' OR s_out <> '') AND has_strong_status) OR is_non_punch_strong THEN 0
          WHEN has_strong_status OR (s_in <> '' OR s_out <> '') THEN 1
          ELSE 2
        END AS usable_rank
      FROM raw_ev_sanitized
    ) r_u
    GROUP BY nik_key, work_date
  ),
  merged_ev AS MATERIALIZED (
    SELECT
      ma.nik_key,
      ma.work_date,
      CASE
        WHEN raw_pair.ev_in_raw <> '' AND raw_pair.ev_in_raw = raw_pair.ev_out_raw AND raw_pair.ev_in_raw >= '12:00:00' THEN ''
        ELSE raw_pair.ev_in_raw
      END AS ev_in,
      CASE
        WHEN raw_pair.ev_in_raw <> '' AND raw_pair.ev_in_raw = raw_pair.ev_out_raw AND raw_pair.ev_in_raw < '12:00:00' THEN ''
        ELSE raw_pair.ev_out_raw
      END AS ev_out,
      COALESCE(ma.prim_ket_ontime, false) AS reholz_ontime,
      ma.best_raw_code,
      ma.best_source_status,
      COALESCE(ma.ev_is_reholz, false) AS ev_is_reholz
    FROM merged_agg ma
    CROSS JOIN LATERAL (
      SELECT
        CASE
          WHEN ma.prim_non_punch THEN ma.prim_in
          WHEN ma.prim_in <> '' THEN ma.prim_in
          ELSE ma.fallback_in
        END AS ev_in_raw,
        CASE
          WHEN ma.prim_non_punch THEN ma.prim_out
          WHEN ma.prim_out <> '' THEN ma.prim_out
          ELSE ma.fallback_out
        END AS ev_out_raw
    ) raw_pair
  ),
  reviews_map AS (
    SELECT
      public.att_norm_nik(employee_no) AS nik_key,
      work_date,
      final_code,
      public.att_norm_time(check_in_time) AS rev_in_norm,
      public.att_norm_time(check_out_time) AS rev_out_norm,
      COALESCE(is_confirmed, false) AS is_confirmed,
      COALESCE(reason, '') AS reason,
      (COALESCE(reason, '') ~* '\[LEWAT_HARI\]') AS is_lewat_hari
    FROM public.staff_attendance_reviews
    WHERE work_date BETWEEN v_start_date AND v_end_date
  ),
  meal_ov_map AS (
    SELECT
      public.att_norm_nik(employee_no) AS nik_key,
      work_date,
      eligible,
      reason
    FROM public.staff_meal_overrides
    WHERE work_date BETWEEN v_start_date AND v_end_date
  ),
  hol_sched_map AS (
    SELECT public.att_norm_nik(employee_no) AS nik_key, work_date
    FROM public.staff_conditional_holidays
    WHERE work_date BETWEEN v_start_date AND v_end_date
  ),
  planned_ct_dates AS (
    SELECT DISTINCT
      public.att_norm_nik(lb.employee_no) AS nik_key,
      (
        CASE
          WHEN jsonb_typeof(d) = 'string' THEN trim(both '"' from d::text)
          WHEN jsonb_typeof(d) = 'object' THEN trim(coalesce(d ->> 'date', ''))
          ELSE ''
        END
      )::date AS ct_date
    FROM public.employee_leave_balances lb,
         LATERAL jsonb_array_elements(lb.diambil_dates) AS d
    WHERE jsonb_typeof(lb.diambil_dates) = 'array'
      AND jsonb_array_length(lb.diambil_dates) > 0
      AND upper(coalesce(CASE WHEN jsonb_typeof(d) = 'object' THEN d ->> 'source' ELSE 'CT' END, 'CT')) <> 'PC'
      AND (
        CASE
          WHEN jsonb_typeof(d) = 'string' THEN trim(both '"' from d::text)
          WHEN jsonb_typeof(d) = 'object' THEN trim(coalesce(d ->> 'date', ''))
          ELSE ''
        END
      ) ~ '^\d{4}-\d{2}-\d{2}$'
      AND (
        CASE
          WHEN jsonb_typeof(d) = 'string' THEN trim(both '"' from d::text)
          WHEN jsonb_typeof(d) = 'object' THEN trim(coalesce(d ->> 'date', ''))
          ELSE ''
        END
      )::date BETWEEN v_start_date AND v_end_date
  ),
  grid AS MATERIALIZED (
    SELECT
      se.*,
      dc.work_date,
      dc.date_str,
      dc.day_num,
      dc.dow,
      dc.day_short,
      dc.is_saturday,
      (se.join_date IS NOT NULL AND dc.work_date < se.join_date) AS is_pre_join,
      (dc.is_weekend OR (dc.is_holiday AND hs.nik_key IS NULL)) AS is_off_day,

      CASE WHEN dc.is_saturday THEN se.sa_start ELSE se.wd_start END AS sched_start,
      CASE WHEN dc.is_saturday THEN se.sa_end ELSE se.wd_end END AS sched_end,
      CASE WHEN dc.is_saturday THEN se.sa_start_sec ELSE se.wd_start_sec END AS sched_start_sec,
      CASE WHEN dc.is_saturday THEN se.sa_end_sec ELSE se.wd_end_sec END AS sched_end_sec,

      COALESCE(rv.is_lewat_hari, false) AS is_lewat_hari,
      CASE
        WHEN COALESCE(rv.is_lewat_hari, false) AND NULLIF(rv.rev_in_norm, '') IS NOT NULL THEN rv.rev_in_norm
        ELSE COALESCE(NULLIF(me.ev_in, ''), NULLIF(rv.rev_in_norm, ''), '')
      END AS check_in,
      CASE
        WHEN COALESCE(rv.is_lewat_hari, false) AND NULLIF(rv.rev_out_norm, '') IS NOT NULL THEN rv.rev_out_norm
        ELSE COALESCE(NULLIF(me.ev_out, ''), NULLIF(rv.rev_out_norm, ''), '')
      END AS check_out,
      (me.nik_key IS NOT NULL) AS has_ev,
      ((se.company_entity = 'REHOLZ' OR COALESCE(me.ev_is_reholz, false)) AND COALESCE(me.reholz_ontime, false)) AS reholz_ontime,
      (se.company_entity = 'REHOLZ' OR COALESCE(me.ev_is_reholz, false)) AS is_reholz_day,
      public.att_normalize_staff_code(COALESCE(NULLIF(me.best_source_status, ''), NULLIF(me.best_raw_code, ''), ''), (se.company_entity = 'REHOLZ' OR COALESCE(me.ev_is_reholz, false))) AS raw_norm_code,

      (pct.ct_date IS NOT NULL) AS has_planned_ct,
      rv.final_code AS rev_final_code,
      COALESCE(rv.is_confirmed, false) AS rev_is_confirmed,
      COALESCE(rv.reason, '') AS rev_reason,
      (rv.nik_key IS NOT NULL) AS has_rev,

      mov.eligible AS ov_eligible,
      COALESCE(mov.reason, '') AS ov_reason,
      (mov.nik_key IS NOT NULL) AS has_meal_ov
    FROM staff_emps se
    CROSS JOIN date_ctx dc
    LEFT JOIN hol_sched_map hs ON hs.nik_key = se.nik_key AND hs.work_date = dc.work_date
    LEFT JOIN merged_ev me ON me.nik_key = se.nik_key AND me.work_date = dc.work_date
    LEFT JOIN reviews_map rv ON rv.nik_key = se.nik_key AND rv.work_date = dc.work_date
    LEFT JOIN meal_ov_map mov ON mov.nik_key = se.nik_key AND mov.work_date = dc.work_date
    LEFT JOIN planned_ct_dates pct ON pct.nik_key = se.nik_key AND pct.ct_date = dc.work_date
  ),
  eval AS MATERIALIZED (
    SELECT
      g.*,
      (LEAST(86340, g.sched_start_sec + GREATEST(0, v_late_thr - 1) * 60) + 59) AS late_cutoff_sec,
      (LEAST(86340, g.sched_start_sec + GREATEST(0, v_meal_thr - 1) * 60) + 59) AS meal_cutoff_sec,
      (g.sched_end_sec - (v_early_thr * 60)) AS early_cutoff_sec,
      ts.raw_in_sec AS in_sec,
      ts.raw_out_sec AS out_sec,
      CASE
        WHEN ts.raw_out_sec IS NULL THEN NULL
        WHEN g.is_lewat_hari AND (ts.raw_out_sec < 43200 OR (ts.raw_in_sec IS NOT NULL AND ts.raw_out_sec <= ts.raw_in_sec))
          THEN ts.raw_out_sec + 86400
        WHEN ts.raw_out_sec < 21600 AND COALESCE(ts.raw_in_sec, -1) >= 21600
          THEN ts.raw_out_sec + 86400
        ELSE ts.raw_out_sec
      END AS eff_out_sec,
      CASE
        WHEN ts.raw_out_sec IS NULL THEN NULL
        WHEN (g.is_lewat_hari AND ts.raw_out_sec < 43200)
          OR (ts.raw_out_sec < 43200 AND ts.raw_in_sec IS NOT NULL AND ts.raw_out_sec < ts.raw_in_sec)
          THEN ts.raw_out_sec + 86400
        ELSE ts.raw_out_sec
      END AS eff_meal_out_sec,
      (g.check_in <> '') AS has_in,
      (g.check_out <> '') AS has_out,
      ((g.check_in <> '') <> (g.check_out <> '')) AS has_incomplete_pair
    FROM grid g
    CROSS JOIN LATERAL (
      SELECT
        public.att_time_to_seconds(g.check_in) AS raw_in_sec,
        public.att_time_to_seconds(g.check_out) AS raw_out_sec
    ) ts
  ),
  coded AS MATERIALIZED (
    SELECT
      e.*,
      CASE
        WHEN e.is_pre_join THEN '-'
        WHEN v_preserve_confirmed AND e.rev_is_confirmed AND COALESCE(e.rev_final_code, '') <> '' THEN public.att_normalize_staff_code(e.rev_final_code, e.is_reholz_day)
        WHEN e.has_planned_ct AND NOT e.is_off_day AND NOT e.has_in AND NOT e.has_out AND NOT (e.has_ev AND e.raw_norm_code IN ('S', 'I', 'A', 'CT', 'CI', 'PC', 'L', 'OFF', 'DS')) THEN 'CT'
        WHEN e.has_rev AND NOT e.rev_is_confirmed AND e.rev_final_code = 'PERLU_PEMERIKSAAN_HR' THEN 'PERLU_PEMERIKSAAN_HR'
        WHEN e.has_ev THEN
          CASE
            WHEN e.raw_norm_code IN ('S', 'I', 'A', 'CT', 'CI', 'PC', 'L', 'OFF', 'DS') THEN e.raw_norm_code
            WHEN e.has_in AND e.has_out THEN
              CASE
                WHEN e.is_off_day OR e.reholz_ontime THEN 'H'
                WHEN (e.in_sec > e.late_cutoff_sec) AND (CASE WHEN v_early_thr = 0 THEN e.eff_out_sec < e.sched_end_sec ELSE e.eff_out_sec <= e.early_cutoff_sec END) THEN v_late_early_prio
                WHEN (e.in_sec > e.late_cutoff_sec) THEN 'T'
                WHEN (CASE WHEN v_early_thr = 0 THEN e.eff_out_sec < e.sched_end_sec ELSE e.eff_out_sec <= e.early_cutoff_sec END) THEN 'PA'
                ELSE 'H'
              END
            WHEN e.has_incomplete_pair AND v_meal_req_checkout AND NOT e.reholz_ontime THEN 'PERLU_PEMERIKSAAN_HR'
            WHEN e.has_in OR e.has_out THEN
              CASE
                WHEN e.is_off_day OR e.reholz_ontime THEN 'H'
                WHEN e.has_in AND (e.in_sec > e.late_cutoff_sec) THEN 'T'
                WHEN e.has_out AND (CASE WHEN v_early_thr = 0 THEN e.eff_out_sec < e.sched_end_sec ELSE e.eff_out_sec <= e.early_cutoff_sec END) THEN 'PA'
                ELSE 'H'
              END
            WHEN e.raw_norm_code = 'H' THEN 'H'
            WHEN e.raw_norm_code IN ('T', 'PA') THEN CASE WHEN e.reholz_ontime THEN 'H' ELSE e.raw_norm_code END
            WHEN e.is_off_day THEN 'OFF'
            WHEN e.has_planned_ct THEN 'CT'
            ELSE v_auto_no_punch
          END
        WHEN e.has_rev AND COALESCE(e.rev_final_code, '') <> '' AND NOT (e.is_off_day AND NOT e.rev_is_confirmed AND upper(trim(e.rev_final_code)) = 'L') THEN public.att_normalize_staff_code(e.rev_final_code, e.is_reholz_day)
        WHEN e.is_off_day THEN 'OFF'
        WHEN e.has_planned_ct THEN 'CT'
        ELSE v_auto_no_punch
      END AS final_code,
      CASE
        WHEN e.is_pre_join OR e.in_sec IS NULL OR e.eff_out_sec IS NULL THEN 0::numeric
        WHEN e.is_off_day THEN
          CASE
            WHEN e.eff_out_sec <= e.in_sec THEN 0::numeric
            ELSE round(((e.eff_out_sec - e.in_sec) / 3600.0)::numeric, 2)
          END
        ELSE
          CASE
            WHEN e.eff_out_sec <= (CASE WHEN e.is_saturday THEN v_ekstra_sa_start_sec ELSE v_ekstra_wd_start_sec END) THEN 0::numeric
            ELSE round(((e.eff_out_sec - (CASE WHEN e.is_saturday THEN v_ekstra_sa_start_sec ELSE v_ekstra_wd_start_sec END)) / 3600.0)::numeric, 2)
          END
      END AS ot_hours
    FROM eval e
  ),
  computed_days AS MATERIALIZED (
    SELECT
      c.*,
      CASE
        WHEN c.is_pre_join THEN false
        WHEN c.has_meal_ov THEN (c.ov_eligible AND (CASE WHEN c.is_saturday THEN CASE WHEN c.meal_ex_mode = 'custom_amount' THEN c.meal_ex_sa_amt ELSE v_sat_amt END ELSE CASE WHEN c.meal_ex_mode = 'custom_amount' THEN c.meal_ex_wd_amt ELSE v_meal_amt END END) > 0)
        WHEN c.meal_ex_mode = 'none' OR NOT v_meal_enabled THEN false
        WHEN c.final_code IN ('S', 'I', 'A', 'CT', 'CI', 'PC', 'DS') THEN false
        WHEN (c.final_code IN ('L', 'OFF') AND NOT c.has_in AND NOT c.has_out) OR c.is_off_day THEN
          (v_hol_meal_enabled AND (CASE WHEN v_meal_req_checkout THEN (c.has_in AND c.has_out) ELSE (c.has_in OR c.has_out) END) AND (CASE WHEN c.meal_ex_mode = 'custom_amount' THEN c.meal_ex_wd_amt ELSE v_hol_meal_amt END) > 0)
        WHEN c.final_code = 'H' AND v_meal_auto_manual AND NOT c.has_in AND NOT c.has_out THEN
          (CASE WHEN c.meal_ex_mode = 'custom_amount' THEN c.meal_ex_wd_amt ELSE v_meal_amt END) > 0
        WHEN v_meal_req_checkout AND (NOT c.has_in OR NOT c.has_out) THEN false
        WHEN c.is_saturday THEN
          v_sat_meal_enabled
          AND ((NOT v_sat_meal_req_cutoff AND (c.has_in OR c.has_out OR (c.final_code = 'H' AND v_meal_auto_manual))) OR (c.eff_meal_out_sec IS NOT NULL AND c.eff_meal_out_sec >= v_sat_meal_cutoff_sec))
          AND (CASE WHEN c.meal_ex_mode = 'custom_amount' THEN c.meal_ex_sa_amt ELSE v_sat_amt END) > 0
        WHEN v_early_meal_forfeit AND c.eff_meal_out_sec IS NOT NULL AND c.eff_meal_out_sec < v_early_meal_cutoff_sec THEN false
        WHEN c.has_in THEN (c.reholz_ontime OR c.in_sec <= c.meal_cutoff_sec) AND (CASE WHEN c.meal_ex_mode = 'custom_amount' THEN c.meal_ex_wd_amt ELSE v_meal_amt END) > 0
        WHEN c.final_code = 'H' AND v_meal_auto_manual THEN (CASE WHEN c.meal_ex_mode = 'custom_amount' THEN c.meal_ex_wd_amt ELSE v_meal_amt END) > 0
        ELSE false
      END AS eligible,
      CASE
        WHEN c.is_pre_join THEN 0
        WHEN c.has_meal_ov THEN CASE WHEN c.ov_eligible THEN CASE WHEN c.is_saturday THEN CASE WHEN c.meal_ex_mode = 'custom_amount' THEN c.meal_ex_sa_amt ELSE v_sat_amt END ELSE CASE WHEN c.meal_ex_mode = 'custom_amount' THEN c.meal_ex_wd_amt ELSE v_meal_amt END END ELSE 0 END
        WHEN c.meal_ex_mode = 'none' OR NOT v_meal_enabled THEN 0
        WHEN c.final_code IN ('S', 'I', 'A', 'CT', 'CI', 'PC', 'DS') THEN 0
        WHEN (c.final_code IN ('L', 'OFF') AND NOT c.has_in AND NOT c.has_out) OR c.is_off_day THEN
          CASE WHEN v_hol_meal_enabled AND (CASE WHEN v_meal_req_checkout THEN (c.has_in AND c.has_out) ELSE (c.has_in OR c.has_out) END) THEN CASE WHEN c.meal_ex_mode = 'custom_amount' THEN c.meal_ex_wd_amt ELSE v_hol_meal_amt END ELSE 0 END
        WHEN c.final_code = 'H' AND v_meal_auto_manual AND NOT c.has_in AND NOT c.has_out THEN
          CASE WHEN c.meal_ex_mode = 'custom_amount' THEN c.meal_ex_wd_amt ELSE v_meal_amt END
        WHEN v_meal_req_checkout AND (NOT c.has_in OR NOT c.has_out) THEN 0
        WHEN c.is_saturday THEN
          CASE WHEN v_sat_meal_enabled AND ((NOT v_sat_meal_req_cutoff AND (c.has_in OR c.has_out OR (c.final_code = 'H' AND v_meal_auto_manual))) OR (c.eff_meal_out_sec IS NOT NULL AND c.eff_meal_out_sec >= v_sat_meal_cutoff_sec))
          THEN CASE WHEN c.meal_ex_mode = 'custom_amount' THEN c.meal_ex_sa_amt ELSE v_sat_amt END ELSE 0 END
        WHEN v_early_meal_forfeit AND c.eff_meal_out_sec IS NOT NULL AND c.eff_meal_out_sec < v_early_meal_cutoff_sec THEN 0
        WHEN c.has_in AND (c.reholz_ontime OR c.in_sec <= c.meal_cutoff_sec) THEN CASE WHEN c.meal_ex_mode = 'custom_amount' THEN c.meal_ex_wd_amt ELSE v_meal_amt END
        WHEN c.final_code = 'H' AND v_meal_auto_manual THEN CASE WHEN c.meal_ex_mode = 'custom_amount' THEN c.meal_ex_wd_amt ELSE v_meal_amt END
        ELSE 0
      END AS amount,
      CASE
        WHEN c.is_pre_join OR NOT v_ekstra_enabled THEN 0
        WHEN c.meal_ex_mode = 'none' AND NOT c.meal_ex_inc_ekstra THEN 0
        WHEN v_meal_req_checkout AND NOT (c.has_in AND c.has_out) THEN 0
        WHEN NOT (c.final_code IN ('H', 'T', 'PA') OR (c.is_off_day AND c.has_in AND c.has_out)) THEN 0
        WHEN c.ot_hours < (v_ekstra_min_h - 0.00001) THEN 0
        ELSE CASE
          WHEN (1 + floor((c.ot_hours - v_ekstra_min_h + 0.00001) / 2.0)::int) <= 0 THEN 0
          WHEN (1 + floor((c.ot_hours - v_ekstra_min_h + 0.00001) / 2.0)::int) = 1 THEN v_ekstra_1st
          WHEN (1 + floor((c.ot_hours - v_ekstra_min_h + 0.00001) / 2.0)::int) = 2 THEN v_ekstra_1st + v_ekstra_2nd
          WHEN (1 + floor((c.ot_hours - v_ekstra_min_h + 0.00001) / 2.0)::int) = 3 THEN v_ekstra_1st + v_ekstra_2nd + v_ekstra_3rd
          ELSE v_ekstra_1st + v_ekstra_2nd + v_ekstra_3rd + ((1 + floor((c.ot_hours - v_ekstra_min_h + 0.00001) / 2.0)::int) - 3) * v_ekstra_next
        END
      END AS ekstra_amount,
      CASE
        WHEN c.is_pre_join THEN 'Belum bergabung'
        WHEN c.has_meal_ov THEN COALESCE(NULLIF(c.ov_reason, ''), CASE WHEN c.ov_eligible THEN 'Override Manual: Dapat' ELSE 'Override Manual: Tidak Dapat' END)
        WHEN c.meal_ex_mode = 'none' THEN CASE WHEN c.meal_ex_reason <> '' THEN 'Pengecualian Karyawan: ' || c.meal_ex_reason ELSE 'Pengecualian Karyawan' END
        WHEN c.final_code IN ('S', 'I', 'A', 'CT', 'CI', 'PC', 'DS') THEN 'Status ' || c.final_code
        WHEN c.is_off_day THEN CASE WHEN v_hol_meal_enabled AND c.has_in AND c.has_out THEN 'Masuk Hari Libur' ELSE 'Libur' END
        WHEN v_meal_req_checkout AND (NOT c.has_in OR NOT c.has_out) THEN
          CASE WHEN NOT c.has_in AND NOT c.has_out THEN 'Belum ada jam masuk & pulang' WHEN NOT c.has_in THEN 'Tanpa Clock In (Uang Makan Hangus)' ELSE 'Tanpa Clock Out (Uang Makan Hangus)' END
        WHEN c.is_saturday THEN
          CASE WHEN c.eff_meal_out_sec IS NOT NULL AND c.eff_meal_out_sec >= v_sat_meal_cutoff_sec THEN 'Sabtu >= Cutoff' ELSE 'Hari Sabtu (Tidak dapat uang makan)' END
        WHEN v_early_meal_forfeit AND c.eff_meal_out_sec IS NOT NULL AND c.eff_meal_out_sec < v_early_meal_cutoff_sec THEN 'Pulang Awal (Uang Makan Hangus)'
        WHEN c.reholz_ontime AND c.has_in THEN 'Ket Reholz: Ontime'
        WHEN c.has_in AND c.in_sec <= c.meal_cutoff_sec THEN 'Dapat Uang Makan'
        WHEN c.has_in THEN 'Terlambat melewati batas uang makan'
        ELSE 'Tidak ada jam masuk'
      END AS meal_reason
    FROM coded c
  ),
  computed_days_sorted AS (
    SELECT *
    FROM computed_days
    ORDER BY full_name ASC, employee_no ASC, work_date ASC
  ),
  per_emp AS MATERIALIZED (
    SELECT
      cd.employee_no,
      cd.full_name AS employee_name,
      cd.department,
      cd.home_base,
      cd.company_entity,
      (array_agg(cd.meal_ex_obj))[1] AS meal_ex_obj,
      count(*) FILTER (WHERE cd.eligible)::int AS total_eligible_days,
      COALESCE(sum(cd.amount), 0)::int AS total_amount,
      COALESCE(sum(cd.ekstra_amount), 0)::int AS total_ekstra,
      json_agg(
        json_strip_nulls(json_build_object(
          'work_date', cd.date_str,
          'isOffDay', NULLIF(cd.is_off_day, false),
          'isLewatHari', NULLIF(cd.is_lewat_hari, false),
          'isOvernight', NULLIF(cd.is_lewat_hari, false),
          'check_in', NULLIF(cd.check_in, ''),
          'check_out', NULLIF(cd.check_out, ''),
          'attCode', NULLIF(CASE WHEN cd.final_code = 'PERLU_PEMERIKSAAN_HR' THEN '' WHEN cd.final_code <> '' THEN cd.final_code WHEN cd.is_off_day THEN 'OFF' ELSE '' END, ''),
          'eligible', NULLIF(cd.eligible, false),
          'amount', NULLIF(cd.amount, 0),
          'overtimeHours', NULLIF(cd.ot_hours, 0),
          'ekstraMealAmount', NULLIF(cd.ekstra_amount, 0),
          'combinedAmount', NULLIF(cd.amount + cd.ekstra_amount, 0),
          'overridden', NULLIF(cd.has_meal_ov, false),
          'reason', NULLIF(COALESCE(NULLIF(cd.rev_reason, ''), cd.meal_reason), '')
        ))
      ) AS days_arr
    FROM computed_days_sorted cd
    GROUP BY cd.employee_no, cd.full_name, cd.department, cd.home_base, cd.company_entity
  ),
  daily_calc AS (
    SELECT
      cd.date_str,
      count(*) FILTER (WHERE cd.eligible)::int AS eligible_cnt,
      COALESCE(sum(cd.amount), 0)::int AS total_amt,
      count(*) FILTER (WHERE cd.ekstra_amount > 0)::int AS ekstra_cnt,
      COALESCE(sum(cd.ekstra_amount), 0)::int AS total_ekstra_amt,
      COALESCE(sum(cd.amount + cd.ekstra_amount), 0)::int AS total_combined_amt
    FROM computed_days cd
    GROUP BY cd.date_str
  ),
  agg_out AS (
    SELECT
      (SELECT d_arr FROM meta_agg) AS dates_arr,
      (SELECT m_json FROM meta_agg) AS day_meta,
      COALESCE((
        SELECT json_agg(
          json_strip_nulls(json_build_object(
            'employee_no', pe.employee_no,
            'employee_name', pe.employee_name,
            'department', pe.department,
            'home_base', pe.home_base,
            'company_entity', pe.company_entity,
            'mealException', pe.meal_ex_obj,
            'days', pe.days_arr,
            'totalEligibleDays', pe.total_eligible_days,
            'totalAmount', pe.total_amount,
            'totalEkstraMealAmount', pe.total_ekstra,
            'totalCombinedAmount', pe.total_amount + pe.total_ekstra
          ))
          ORDER BY pe.employee_name ASC
        )::jsonb
        FROM per_emp pe
      ), '[]'::jsonb) AS rows_json,
      COALESCE((
        SELECT json_agg(
          json_build_object(
            'dateStr', dc.date_str,
            'eligibleCount', COALESCE(dcal.eligible_cnt, 0),
            'totalAmount', COALESCE(dcal.total_amt, 0),
            'ekstraMealCount', COALESCE(dcal.ekstra_cnt, 0),
            'totalEkstraMealAmount', COALESCE(dcal.total_ekstra_amt, 0),
            'totalCombinedAmount', COALESCE(dcal.total_combined_amt, 0)
          )
          ORDER BY dc.work_date
        )::jsonb
        FROM date_ctx dc
        LEFT JOIN daily_calc dcal ON dcal.date_str = dc.date_str
      ), '[]'::jsonb) AS daily_totals_json,
      COALESCE((SELECT sum(total_eligible_days) FROM per_emp), 0)::int AS grand_days,
      COALESCE((SELECT sum(total_amount) FROM per_emp), 0)::numeric AS grand_amt,
      COALESCE((SELECT sum(total_ekstra) FROM per_emp), 0)::numeric AS grand_ekstra,
      COALESCE((SELECT sum(total_amount + total_ekstra) FROM per_emp), 0)::numeric AS grand_combined
  )
  SELECT dates_arr, day_meta, rows_json, daily_totals_json, grand_days, grand_amt, grand_ekstra, grand_combined
  INTO v_dates_arr, v_day_meta, v_rows, v_daily_totals, v_grand_days, v_grand_amt, v_grand_ekstra, v_grand_combined
  FROM agg_out;

  RETURN jsonb_build_object(
    'version', 'v32',
    'window', jsonb_build_object(
      'startDate', to_char(v_start_date, 'YYYY-MM-DD'),
      'endDate', to_char(v_end_date, 'YYYY-MM-DD'),
      'dates', COALESCE(v_dates_arr, '[]'::jsonb),
      'dayMeta', COALESCE(v_day_meta, '[]'::jsonb),
      'label', v_day_full[EXTRACT(DOW FROM v_start_date)::int + 1] || ', ' || to_char(v_start_date, 'DD-MM-YYYY')
        || ' s/d ' || v_day_full[EXTRACT(DOW FROM v_end_date)::int + 1] || ', ' || to_char(v_end_date, 'DD-MM-YYYY')
    ),
    'dailyAmount', v_meal_amt,
    'saturdayAmount', v_sat_amt,
    'rows', v_rows,
    'dailyTotals', v_daily_totals,
    'grandTotalEligibleDays', v_grand_days,
    'grandTotalAmount', v_grand_amt,
    'grandTotalEkstraMealAmount', v_grand_ekstra,
    'grandTotalCombinedAmount', v_grand_combined
  );
END;
$$;

-- 3. Single-RPC PA Workspace Bundle
CREATE OR REPLACE FUNCTION public.get_pa_workspace_bundle_rpc(
  p_year integer DEFAULT 2026
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_allowed boolean := false;
  v_year integer := GREATEST(2020, LEAST(2100, COALESCE(p_year, 2026)));
  v_settings jsonb := '{}'::jsonb;
  v_att jsonb := '{}'::jsonb;
  v_cutoff_start integer := 6;
  v_cutoff_end integer := 5;
  v_dec_start date;
  v_dec_end date;
  v_eval_map jsonb := '{}'::jsonb;
  v_recaps jsonb := '[]'::jsonb;
  v_pa_rows jsonb := '[]'::jsonb;
  v_pa_settings jsonb := '[]'::jsonb;
  v_dec_rpc jsonb := '{}'::jsonb;
  v_dec_rows jsonb := '[]'::jsonb;
BEGIN
  SELECT public.is_portal_admin() INTO v_allowed;
  IF NOT COALESCE(v_allowed, false) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  SET LOCAL work_mem = '32MB';

  SELECT value INTO v_settings
  FROM public.portal_settings
  WHERE key = 'hrga_ops_settings_v1'
  LIMIT 1;

  v_att := COALESCE(v_settings -> 'attendance', '{}'::jsonb);
  v_cutoff_start := GREATEST(1, LEAST(28, COALESCE((v_att ->> 'cutoffStartDay')::integer, 6)));
  v_cutoff_end := GREATEST(1, LEAST(28, COALESCE((v_att ->> 'cutoffEndDay')::integer, 5)));

  IF v_cutoff_start > v_cutoff_end THEN
    v_dec_start := make_date(v_year, 12, v_cutoff_start);
    v_dec_end := make_date(v_year + 1, 1, v_cutoff_end);
  ELSE
    v_dec_start := make_date(v_year, 12, v_cutoff_start);
    v_dec_end := make_date(v_year, 12, v_cutoff_end);
  END IF;

  SELECT COALESCE(value, '{}'::jsonb)
  INTO v_eval_map
  FROM public.portal_settings
  WHERE key = 'pa_evaluator_mappings_v1'
  LIMIT 1;

  SELECT COALESCE(jsonb_agg(to_jsonb(r) ORDER BY r.month ASC, r.norm_nik ASC), '[]'::jsonb)
  INTO v_recaps
  FROM public.staff_attendance_monthly_recaps r
  WHERE r.year = v_year;

  SELECT COALESCE(jsonb_agg(to_jsonb(p) ORDER BY p.employee_name ASC), '[]'::jsonb)
  INTO v_pa_rows
  FROM public.performance_appraisals p
  WHERE p.appraisal_year = v_year
    AND public.can_access_pa_record(p.department, COALESCE(NULLIF(p.norm_nik, ''), p.employee_no));

  IF jsonb_array_length(v_pa_rows) = 0 THEN
    SELECT value INTO v_pa_settings
    FROM public.portal_settings
    WHERE key = 'hrga_pa_records_v1'
    LIMIT 1;

    IF jsonb_typeof(v_pa_settings) = 'array' AND jsonb_array_length(v_pa_settings) > 0 THEN
      SELECT COALESCE(jsonb_agg(el), '[]'::jsonb)
      INTO v_pa_rows
      FROM jsonb_array_elements(v_pa_settings) AS el
      WHERE COALESCE((el ->> 'appraisal_year')::integer, 2026) = v_year;
    END IF;
  END IF;

  v_dec_rpc := public.get_staff_attendance_computed_rpc(v_dec_start, v_dec_end, 'ALL', 'report');
  v_dec_rows := COALESCE(v_dec_rpc -> 'summaries', '[]'::jsonb);

  RETURN jsonb_build_object(
    'version', 'v32',
    'year', v_year,
    'decemberWindow', COALESCE(v_dec_rpc -> 'window', '{}'::jsonb),
    'evaluatorMappings', COALESCE(v_eval_map, '{}'::jsonb),
    'monthlyRecaps', COALESCE(v_recaps, '[]'::jsonb),
    'paRecords', COALESCE(v_pa_rows, '[]'::jsonb),
    'decemberRows', COALESCE(v_dec_rows, '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_staff_attendance_computed_rpc(date, date, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_staff_attendance_computed_rpc(date, date, text, text) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_staff_meal_report_rpc(date, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_staff_meal_report_rpc(date, text) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_pa_workspace_bundle_rpc(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_pa_workspace_bundle_rpc(integer) TO authenticated, service_role;

ANALYZE public.staff_attendance_reviews;
ANALYZE public.staff_attendance_monthly_recaps;
ANALYZE public.performance_appraisals;

NOTIFY pgrst, 'reload schema';
