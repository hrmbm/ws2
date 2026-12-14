-- ============================================================================
-- HR&GA Workspace v22 — CI / PC Leave Codes, Uploaded Punch Lock Fields,
-- Two-Way Annual Leave (CT/PC) Overlay, and Flexible Attendance Exclusions
-- ============================================================================

-- 1. Update Reholz & Staff Code Normalizers for CI (Cuti Istimewa) & PC (Potong Cuti)
CREATE OR REPLACE FUNCTION public.att_normalize_reholz_code(p_code text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_c text := upper(regexp_replace(trim(coalesce(p_code, '')), '\s+', ' ', 'g'));
BEGIN
  IF v_c = '' OR v_c IN ('-', '—') THEN
    RETURN '';
  END IF;
  IF v_c IN ('H', 'H_LIBUR', 'HADIR', 'M', 'DL1', 'DL2', 'DL3', 'DL4', 'DLL', 'P', 'P1', 'P2', 'P3', 'P4', 'PL') THEN
    RETURN 'H';
  END IF;
  IF v_c IN ('L', 'O', 'OFF', 'LIBUR', 'SDL1', 'SDL2', 'SDL3', 'SDL4', 'SDLL') THEN
    RETURN 'L';
  END IF;
  IF v_c IN ('S', 'SDR', 'STD', 'SDR-DL1', 'SDR-DL2', 'SDR-DL3', 'SDR-DL4', 'SDR-DLL') THEN
    RETURN 'S';
  END IF;
  IF v_c IN ('CT', 'CUTI', 'CUTI TAHUNAN') THEN
    RETURN 'CT';
  END IF;
  IF v_c IN (
    'CI', 'CBA', 'CH', 'CIH', 'CIM', 'CK', 'CKA', 'CKM', 'CKTN',
    'CL', 'CM', 'CMA', 'CRM', 'CTPDP', 'CTSPB',
    'DLKA1', 'DLKA2', 'DLKA3', 'DLKA4', 'OTL'
  ) THEN
    RETURN 'CI';
  END IF;
  IF v_c IN ('I', 'ITB', 'BPJS') THEN
    RETURN 'I';
  END IF;
  IF v_c = 'PC' THEN
    RETURN 'PC';
  END IF;
  IF v_c IN ('A', 'T', 'PA', 'DS', 'PERLU_PEMERIKSAAN_HR') THEN
    RETURN v_c;
  END IF;
  -- Kode time off Reholz di luar daftar standar = Cuti Istimewa -> masuk ke CI (tidak potong cuti tahunan)
  RETURN 'CI';
END;
$$;

CREATE OR REPLACE FUNCTION public.att_normalize_staff_code(p_code text, p_is_reholz boolean DEFAULT false)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_c text := upper(regexp_replace(trim(coalesce(p_code, '')), '\s+', ' ', 'g'));
BEGIN
  IF v_c = '' THEN
    RETURN '';
  END IF;
  IF v_c IN ('H', 'H_LIBUR', 'HADIR', 'M', 'DL1', 'DL2', 'DL3', 'DL4', 'DLL', 'P', 'P1', 'P2', 'P3', 'P4', 'PL') THEN
    RETURN 'H';
  END IF;
  IF v_c IN ('L', 'O', 'OFF', 'LIBUR', 'SDL1', 'SDL2', 'SDL3', 'SDL4', 'SDLL') THEN
    RETURN 'L';
  END IF;
  IF v_c IN ('S', 'SDR', 'STD', 'SDR-DL1', 'SDR-DL2', 'SDR-DL3', 'SDR-DL4', 'SDR-DLL') THEN
    RETURN 'S';
  END IF;
  IF v_c IN ('CT', 'CUTI', 'CUTI TAHUNAN') THEN
    RETURN 'CT';
  END IF;
  IF v_c IN (
    'CI', 'CBA', 'CH', 'CIH', 'CIM', 'CK', 'CKA', 'CKM', 'CKTN',
    'CL', 'CM', 'CMA', 'CRM', 'CTPDP', 'CTSPB',
    'DLKA1', 'DLKA2', 'DLKA3', 'DLKA4', 'OTL'
  ) THEN
    RETURN 'CI';
  END IF;
  IF v_c IN ('I', 'ITB', 'BPJS') THEN
    RETURN 'I';
  END IF;
  IF v_c = 'PC' THEN
    RETURN 'PC';
  END IF;
  IF v_c IN ('A', 'T', 'PA', 'DS', 'PERLU_PEMERIKSAAN_HR', '-', '—') THEN
    RETURN v_c;
  END IF;
  IF p_is_reholz THEN
    RETURN 'CI';
  END IF;
  RETURN v_c;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Normalize persisted portal_settings (`hrga_ops_settings_v1`):
--    - Ensure CI & PC exist in codebook & staffReportTotalColumns
--    - Seed default excludedEmployees with Direktur (editable in System Settings)
-- ----------------------------------------------------------------------------
UPDATE public.portal_settings
SET value = jsonb_set(
  jsonb_set(
    jsonb_set(
      COALESCE(value, '{}'::jsonb),
      '{attendance,codebook}',
      COALESCE(value #> '{attendance,codebook}', '{}'::jsonb) || jsonb_build_object(
        'CI', COALESCE(value #> '{attendance,codebook,CI}', '{"label":"Cuti Istimewa","paidWeight":1,"absenceWeight":0,"countsAsPresent":true}'::jsonb),
        'PC', COALESCE(value #> '{attendance,codebook,PC}', '{"label":"Potong Cuti","paidWeight":1,"absenceWeight":0,"countsAsPresent":true}'::jsonb)
      ),
      true
    ),
    '{attendance,staffReportTotalColumns}',
    (
      SELECT COALESCE(jsonb_agg(col), '["S","I","A","T","PA","CT","CI","PC","L","DS"]'::jsonb)
      FROM (
        SELECT col FROM jsonb_array_elements_text(
          CASE
            WHEN jsonb_typeof(value #> '{attendance,staffReportTotalColumns}') = 'array'
             AND jsonb_array_length(value #> '{attendance,staffReportTotalColumns}') > 0
            THEN value #> '{attendance,staffReportTotalColumns}'
            ELSE '["S","I","A","T","PA","CT","CI","PC","L","DS"]'::jsonb
          END
        ) AS col
        UNION
        SELECT 'CI'
        UNION
        SELECT 'PC'
      ) cols
    ),
    true
  ),
  '{attendance,excludedEmployees}',
  CASE
    WHEN jsonb_typeof(value #> '{attendance,excludedEmployees}') = 'array'
     AND jsonb_array_length(value #> '{attendance,excludedEmployees}') > 0
    THEN value #> '{attendance,excludedEmployees}'
    ELSE '[{"employee_no":"ST 000000","full_name":"TAN SYLVIA DEWI","reason":"Direktur"}]'::jsonb
  END,
  true
),
updated_at = now()
WHERE key = 'hrga_ops_settings_v1';

-- ----------------------------------------------------------------------------
-- 3. Staff Attendance Computed Engine RPC (v22):
--    - Flexible exclusions (`excludedEmployees` + `mealExceptions.excludeAttendance`)
--    - Preserves `public.is_employee_active`
--    - Returns `uploaded_check_in` / `uploaded_check_out` alongside `check_in`/`check_out`
--    - Overlays planned Annual Leave dates (`employee_leave_balances.diambil_dates`) as `CT`
--    - Tracks `CI` and `PC` counts, `totalHadir`, and meal/OT forfeits
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_staff_attendance_computed_rpc(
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
  v_start date := COALESCE(p_start_date, (now() AT TIME ZONE 'Asia/Jakarta')::date);
  v_end date := GREATEST(COALESCE(p_start_date, (now() AT TIME ZONE 'Asia/Jakarta')::date), COALESCE(p_end_date, COALESCE(p_start_date, (now() AT TIME ZONE 'Asia/Jakarta')::date)));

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
  v_sat_meal_enabled boolean := true;
  v_sat_meal_req_cutoff boolean := true;
  v_sat_meal_cutoff text := '15:00:00';
  v_sat_meal_amt int := 7500;
  v_hol_meal_enabled boolean := false;
  v_hol_meal_amt int := 10000;
  v_meal_req_checkout boolean := true;
  v_ekstra_enabled boolean := true;
  v_ekstra_min_h numeric := 2;
  v_ekstra_1st int := 6000;
  v_ekstra_2nd int := 8000;
  v_ekstra_next int := 10000;
  v_meal_auto_manual boolean := false;
  v_exempt_reholz_sby boolean := true;
  v_meal_exc_managed boolean := false;
  v_auto_no_punch text := 'PERLU_PEMERIKSAAN_HR';
  v_preserve_confirmed boolean := true;
  v_exempt_driver_late boolean := true;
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
  v_summaries jsonb := '[]'::jsonb;
BEGIN
  SELECT public.is_portal_admin() INTO v_allowed;
  IF NOT COALESCE(v_allowed, false) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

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
  v_early_meal_cutoff := public.att_norm_time(COALESCE(NULLIF(v_att ->> 'earlyLeaveMealCutoffTime', ''), '15:00'));
  v_sat_meal_enabled := COALESCE((v_att ->> 'saturdayMealEnabled')::boolean, true);
  v_sat_meal_req_cutoff := COALESCE((v_att ->> 'saturdayMealRequireCutoff')::boolean, true);
  v_sat_meal_cutoff := public.att_norm_time(COALESCE(NULLIF(v_att ->> 'saturdayMealCutoffTime', ''), '15:00'));
  v_sat_meal_amt := GREATEST(0, COALESCE((v_att ->> 'saturdayMealAllowanceAmount')::int, 7500));
  v_hol_meal_enabled := COALESCE((v_att ->> 'holidayMealEnabled')::boolean, false);
  v_hol_meal_amt := GREATEST(0, COALESCE((v_att ->> 'holidayMealAmount')::int, v_meal_amt));
  v_meal_req_checkout := COALESCE((v_att ->> 'mealRequireCheckout')::boolean, true);
  v_ekstra_enabled := COALESCE((v_att ->> 'ekstraMealEnabled')::boolean, true);
  v_ekstra_min_h := GREATEST(0.5, COALESCE((v_att ->> 'ekstraMealMinHours')::numeric, 2));
  v_ekstra_1st := GREATEST(0, COALESCE((v_att ->> 'ekstraMealFirst2hAmount')::int, 6000));
  v_ekstra_2nd := GREATEST(0, COALESCE((v_att ->> 'ekstraMealSecond2hAmount')::int, 8000));
  v_ekstra_next := GREATEST(0, COALESCE((v_att ->> 'ekstraMealNext2hAmount')::int, 10000));
  v_meal_auto_manual := COALESCE((v_att ->> 'mealAutoOnManualHadir')::boolean, false);
  v_exempt_reholz_sby := COALESCE((v_att ->> 'exemptReholzSurabayaFromMeal')::boolean, true);
  v_meal_exc_managed := COALESCE((v_att ->> 'mealExceptionsManaged')::boolean, false);
  v_auto_no_punch := CASE WHEN upper(coalesce(v_att ->> 'autoMarkNoPunchAs', '')) IN ('A', 'L', 'PERLU_PEMERIKSAAN_HR') THEN upper(v_att ->> 'autoMarkNoPunchAs') ELSE 'PERLU_PEMERIKSAAN_HR' END;
  v_preserve_confirmed := COALESCE((v_att ->> 'preserveConfirmedReviews')::boolean, true);
  v_exempt_driver_late := COALESCE((v_att ->> 'exemptDriverLateFlag')::boolean, true);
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
      EXTRACT(DAY FROM gs)::int AS day_num,
      EXTRACT(MONTH FROM gs)::int AS month_num,
      EXTRACT(DOW FROM gs)::int AS dow,
      (ARRAY['Min','Sen','Sel','Rab','Kam','Jum','Sab'])[EXTRACT(DOW FROM gs)::int + 1] AS day_short,
      (EXTRACT(DOW FROM gs)::int = 0) AS is_sunday
    FROM generate_series(v_start, v_end, interval '1 day') AS gs
  ),
  meta_agg AS (
    SELECT jsonb_agg(
      jsonb_build_object(
        'dateStr', to_char(work_date, 'YYYY-MM-DD'),
        'dayNum', day_num,
        'monthNum', month_num,
        'dow', dow,
        'dayShort', day_short,
        'isSunday', is_sunday
      )
      ORDER BY work_date
    ) AS m_json
    FROM date_series
  ),
  staff_emps AS (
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
      e.address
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
  raw_ev_sanitized AS (
    SELECT
      COALESCE(se.nik_key, public.att_norm_nik(r.employee_no)) AS nik_key,
      r.work_date,
      r.source_type,
      COALESCE(array_position(v_prio_arr, r.source_type), r.source_priority, 99) AS prio,
      CASE WHEN public.att_norm_time(r.check_in) <> '' AND public.att_norm_time(r.check_in) = public.att_norm_time(r.check_out) AND public.att_norm_time(r.check_in) >= '12:00:00' THEN '' ELSE public.att_norm_time(r.check_in) END AS s_in,
      CASE WHEN public.att_norm_time(r.check_in) <> '' AND public.att_norm_time(r.check_in) = public.att_norm_time(r.check_out) AND public.att_norm_time(r.check_in) < '12:00:00' THEN '' ELSE public.att_norm_time(r.check_out) END AS s_out,
      r.raw_code,
      r.source_status,
      r.raw_payload,
      public.att_is_reholz_ket_ontime(r.raw_payload) AS is_ket_ontime,
      (upper(trim(coalesce(r.source_status, r.raw_code, ''))) NOT IN ('', '-', '—', 'PERLU_PEMERIKSAAN_HR')) AS has_strong_status
    FROM public.attendance_raw_events r
    LEFT JOIN staff_emps se ON (r.employee_id IS NOT NULL AND se.id = r.employee_id) OR public.att_norm_nik(r.employee_no) = se.nik_key
    WHERE COALESCE(r.is_exception, false) = false
      AND r.work_date BETWEEN v_start AND v_end
  ),
  merged_ev AS (
    SELECT
      nik_key,
      work_date,
      COALESCE(min(NULLIF(s_in, '')) FILTER (WHERE s_in <> '' AND s_in < '12:00:00'), min(NULLIF(s_in, ''))) AS ev_in,
      max(NULLIF(s_out, '')) AS ev_out,
      bool_or(is_ket_ontime) AS reholz_ontime,
      (array_agg(source_type ORDER BY CASE WHEN (s_in <> '' OR s_out <> '' OR has_strong_status) THEN 0 ELSE 1 END, prio ASC))[1] AS best_source_type,
      COALESCE((array_agg(NULLIF(raw_code, '') ORDER BY CASE WHEN has_strong_status THEN 0 ELSE 1 END, prio ASC))[1], '') AS best_raw_code,
      COALESCE((array_agg(NULLIF(source_status, '') ORDER BY CASE WHEN has_strong_status THEN 0 ELSE 1 END, prio ASC))[1], '') AS best_source_status,
      bool_or(source_type = 'radin_xlsx' OR COALESCE(raw_payload ->> 'org', '') ~* '(RADIN|REHOLZ)' OR COALESCE(raw_payload ->> 'branch', '') ~* '(RADIN|REHOLZ)') AS ev_is_reholz
    FROM raw_ev_sanitized
    GROUP BY nik_key, work_date
  ),
  reviews_map AS (
    SELECT
      public.att_norm_nik(employee_no) AS nik_key,
      work_date,
      final_code,
      check_in_time,
      check_out_time,
      is_confirmed,
      reason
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
    WHERE work_date BETWEEN v_start AND v_end
  ),
  hol_sched_map AS (
    SELECT public.att_norm_nik(employee_no) AS nik_key, work_date
    FROM public.staff_conditional_holidays
    WHERE work_date BETWEEN v_start AND v_end
  ),
  leave_summary AS (
    SELECT DISTINCT ON (public.att_norm_nik(employee_no))
      public.att_norm_nik(employee_no) AS nik_key,
      remaining_leave
    FROM public.employee_leave_balances
    ORDER BY public.att_norm_nik(employee_no), updated_at DESC NULLS LAST, period_label DESC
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
         LATERAL jsonb_array_elements(
           CASE WHEN jsonb_typeof(lb.diambil_dates) = 'array' THEN lb.diambil_dates ELSE '[]'::jsonb END
         ) AS d
  ),
  planned_ct_dates AS (
    SELECT DISTINCT nik_key, date_txt::date AS ct_date
    FROM planned_ct_raw
    WHERE src <> 'PC'
      AND date_txt ~ '^\d{4}-\d{2}-\d{2}$'
      AND date_txt::date BETWEEN v_start AND v_end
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
      CASE WHEN jsonb_typeof(v_att -> 'mealExceptions') = 'array' THEN v_att -> 'mealExceptions' ELSE '[]'::jsonb END
    ) AS x
  ),
  emp_day_grid AS (
    SELECT
      se.*,
      ds.work_date,
      ds.day_num,
      ds.dow,
      ds.day_short,
      ds.is_sunday,
      (se.join_date IS NOT NULL AND ds.work_date < se.join_date) AS is_pre_join,
      (ds.dow = 6) AS is_saturday,
      (ds.is_sunday OR COALESCE(cd.day_type, '') = 'WEEKEND') AS is_weekend,
      (COALESCE(cd.day_type, '') IN ('HOLIDAY', 'CUTI_BERSAMA')) AS is_holiday,
      (hs.nik_key IS NOT NULL) AS is_sched_hol,
      (
        ds.is_sunday
        OR COALESCE(cd.day_type, '') = 'WEEKEND'
        OR (COALESCE(cd.day_type, '') IN ('HOLIDAY', 'CUTI_BERSAMA') AND hs.nik_key IS NULL)
      ) AS is_off_day,

      CASE
        WHEN se.company_entity = 'REHOLZ' THEN '08:00'
        WHEN ms.m_nik IS NOT NULL THEN CASE WHEN ds.dow = 6 THEN ms.sa_s ELSE ms.wd_s END
        WHEN ks.k_nik IS NOT NULL THEN CASE WHEN ds.dow = 6 THEN ks.sa_s ELSE ks.wd_s END
        WHEN upper(se.home_base) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)' OR upper(se.position || ' ' || se.address) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)' THEN
          CASE WHEN ds.dow = 6 THEN v_sby_sa_s ELSE v_sby_wd_s END
        ELSE
          CASE WHEN ds.dow = 6 THEN v_pasuruan_sa_s ELSE v_pasuruan_wd_s END
      END AS sched_start,
      CASE
        WHEN se.company_entity = 'REHOLZ' THEN CASE WHEN ds.dow = 6 THEN '12:00' ELSE '17:00' END
        WHEN ms.m_nik IS NOT NULL THEN CASE WHEN ds.dow = 6 THEN ms.sa_e ELSE ms.wd_e END
        WHEN ks.k_nik IS NOT NULL THEN CASE WHEN ds.dow = 6 THEN ks.sa_e ELSE ks.wd_e END
        WHEN upper(se.home_base) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)' OR upper(se.position || ' ' || se.address) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)' THEN
          CASE WHEN ds.dow = 6 THEN v_sby_sa_e ELSE v_sby_wd_e END
        ELSE
          CASE WHEN ds.dow = 6 THEN v_pasuruan_sa_e ELSE v_pasuruan_wd_e END
      END AS sched_end,

      COALESCE(me.ev_in, '') AS uploaded_check_in,
      COALESCE(me.ev_out, '') AS uploaded_check_out,
      COALESCE(NULLIF(me.ev_in, ''), NULLIF(public.att_norm_time(rv.check_in_time), ''), '') AS check_in,
      COALESCE(NULLIF(me.ev_out, ''), NULLIF(public.att_norm_time(rv.check_out_time), ''), '') AS check_out,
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
      (mov.nik_key IS NOT NULL) AS has_meal_ov,

      COALESCE(
        mex.ex_mode,
        CASE WHEN NOT v_meal_exc_managed AND v_exempt_reholz_sby AND se.company_entity = 'REHOLZ' AND upper(se.home_base) ~* '(SURABAYA|SBY)' THEN 'none' ELSE NULL END
      ) AS meal_ex_mode,
      COALESCE(mex.wd_amt, v_meal_amt) AS meal_ex_wd_amt,
      COALESCE(mex.sa_amt, v_sat_meal_amt) AS meal_ex_sa_amt,
      COALESCE(mex.inc_ekstra, false) AS meal_ex_inc_ekstra,
      COALESCE(
        mex.ex_reason,
        CASE WHEN NOT v_meal_exc_managed AND v_exempt_reholz_sby AND se.company_entity = 'REHOLZ' AND upper(se.home_base) ~* '(SURABAYA|SBY)' THEN 'Reholz Surabaya (Dikecualikan Uang Makan)' ELSE '' END
      ) AS meal_ex_reason,
      lb.remaining_leave AS remaining_leave
    FROM staff_emps se
    CROSS JOIN date_series ds
    LEFT JOIN public.attendance_calendar_days cd ON cd.cal_date = ds.work_date
    LEFT JOIN hol_sched_map hs ON hs.nik_key = se.nik_key AND hs.work_date = ds.work_date
    LEFT JOIN merged_ev me ON me.nik_key = se.nik_key AND me.work_date = ds.work_date
    LEFT JOIN reviews_map rv ON rv.nik_key = se.nik_key AND rv.work_date = ds.work_date
    LEFT JOIN meal_ov_map mov ON mov.nik_key = se.nik_key AND mov.work_date = ds.work_date
    LEFT JOIN leave_summary lb ON lb.nik_key = se.nik_key
    LEFT JOIN planned_ct_dates pct ON pct.nik_key = se.nik_key AND pct.ct_date = ds.work_date
    LEFT JOIN LATERAL (
      SELECT * FROM manual_sched_excs m
      WHERE (m.m_nik <> '' AND m.m_nik = se.nik_key) OR (m.m_name <> '' AND m.m_name = se.name_key)
      LIMIT 1
    ) ms ON true
    LEFT JOIN LATERAL (
      SELECT * FROM kiln_sched_excs k
      WHERE (k.k_nik <> '' AND k.k_nik = se.nik_key) OR (k.k_name <> '' AND k.k_name = se.name_key)
      LIMIT 1
    ) ks ON true
    LEFT JOIN LATERAL (
      SELECT * FROM meal_excs x
      WHERE (x.ex_nik <> '' AND x.ex_nik = se.nik_key) OR (x.ex_name <> '' AND x.ex_name = se.name_key)
      LIMIT 1
    ) mex ON true
  ),
  evaluated_days AS (
    SELECT
      g.*,
      (LEAST(23 * 3600 + 59 * 60, (split_part(g.sched_start, ':', 1)::int * 60 + split_part(g.sched_start, ':', 2)::int + GREATEST(0, v_late_thr - 1)) * 60) + 59) AS late_cutoff_sec,
      (LEAST(23 * 3600 + 59 * 60, (split_part(g.sched_start, ':', 1)::int * 60 + split_part(g.sched_start, ':', 2)::int + GREATEST(0, v_meal_thr - 1)) * 60) + 59) AS meal_cutoff_sec,
      ((split_part(g.sched_end, ':', 1)::int * 3600 + split_part(g.sched_end, ':', 2)::int * 60) - (v_early_thr * 60)) AS early_cutoff_sec,
      public.att_time_to_seconds(g.check_in) AS in_sec,
      public.att_time_to_seconds(g.check_out) AS out_sec,
      (g.check_in <> '')::boolean AS has_in,
      (g.check_out <> '')::boolean AS has_out,
      ((g.check_in <> '') <> (g.check_out <> '')) AS has_incomplete_pair,
      public.att_normalize_staff_code(COALESCE(NULLIF(g.ev_source_status, ''), g.ev_raw_code), g.is_reholz_day) AS raw_norm_code
    FROM emp_day_grid g
  ),
  day_results AS (
    SELECT
      e.*,
      (NOT e.is_pre_join AND NOT e.reholz_ontime AND e.has_in AND e.in_sec > e.late_cutoff_sec) AS is_late_rule,
      (NOT e.is_pre_join AND NOT e.reholz_ontime AND e.has_out AND (CASE WHEN v_early_thr = 0 THEN e.out_sec < (split_part(e.sched_end, ':', 1)::int * 3600 + split_part(e.sched_end, ':', 2)::int * 60) ELSE e.out_sec <= e.early_cutoff_sec END)) AS is_early_rule,
      CASE
        WHEN e.is_pre_join THEN '-'
        WHEN v_preserve_confirmed AND e.rev_is_confirmed AND COALESCE(e.rev_final_code, '') <> '' THEN public.att_normalize_staff_code(e.rev_final_code, e.is_reholz_day)
        WHEN e.has_planned_ct AND NOT e.is_off_day AND NOT e.has_in AND NOT e.has_out AND NOT (e.has_ev AND e.raw_norm_code IN ('S', 'I', 'A', 'CT', 'CI', 'PC', 'L', 'DS')) THEN 'CT'
        WHEN e.has_rev AND NOT e.rev_is_confirmed AND e.rev_final_code = 'PERLU_PEMERIKSAAN_HR' THEN 'PERLU_PEMERIKSAAN_HR'
        WHEN e.has_ev THEN
          CASE
            WHEN e.raw_norm_code IN ('S', 'I', 'A', 'CT', 'CI', 'PC', 'L', 'DS') THEN e.raw_norm_code
            WHEN e.has_in AND e.has_out THEN
              CASE
                WHEN e.is_off_day OR e.reholz_ontime THEN 'H'
                WHEN (e.in_sec > e.late_cutoff_sec) AND (CASE WHEN v_early_thr = 0 THEN e.out_sec < (split_part(e.sched_end, ':', 1)::int * 3600 + split_part(e.sched_end, ':', 2)::int * 60) ELSE e.out_sec <= e.early_cutoff_sec END) THEN v_late_early_prio
                WHEN (e.in_sec > e.late_cutoff_sec) THEN 'T'
                WHEN (CASE WHEN v_early_thr = 0 THEN e.out_sec < (split_part(e.sched_end, ':', 1)::int * 3600 + split_part(e.sched_end, ':', 2)::int * 60) ELSE e.out_sec <= e.early_cutoff_sec END) THEN 'PA'
                ELSE 'H'
              END
            WHEN e.has_incomplete_pair AND v_meal_req_checkout AND NOT e.reholz_ontime THEN 'PERLU_PEMERIKSAAN_HR'
            WHEN e.has_in OR e.has_out THEN
              CASE
                WHEN e.is_off_day OR e.reholz_ontime THEN 'H'
                WHEN e.has_in AND (e.in_sec > e.late_cutoff_sec) THEN 'T'
                WHEN e.has_out AND (CASE WHEN v_early_thr = 0 THEN e.out_sec < (split_part(e.sched_end, ':', 1)::int * 3600 + split_part(e.sched_end, ':', 2)::int * 60) ELSE e.out_sec <= e.early_cutoff_sec END) THEN 'PA'
                ELSE 'H'
              END
            WHEN e.raw_norm_code = 'H' THEN 'H'
            WHEN e.raw_norm_code IN ('T', 'PA') THEN CASE WHEN e.reholz_ontime THEN 'H' ELSE e.raw_norm_code END
            WHEN e.has_planned_ct AND NOT e.is_off_day THEN 'CT'
            ELSE v_auto_no_punch
          END
        WHEN e.has_rev AND COALESCE(e.rev_final_code, '') <> '' THEN public.att_normalize_staff_code(e.rev_final_code, e.is_reholz_day)
        WHEN e.is_off_day THEN 'L'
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
        WHEN d.is_pre_join OR d.in_sec IS NULL OR d.out_sec IS NULL THEN 0::numeric
        ELSE (
          WITH adj AS (
            SELECT
              d.in_sec AS i_s,
              CASE WHEN d.out_sec < 6 * 3600 AND d.in_sec >= 6 * 3600 THEN d.out_sec + 86400 ELSE d.out_sec END AS o_s,
              CASE WHEN d.is_saturday THEN 17 * 3600 ELSE (split_part(d.sched_end, ':', 1)::int * 3600 + split_part(d.sched_end, ':', 2)::int * 60) END AS anchor_s
          )
          SELECT CASE
            WHEN d.is_off_day THEN CASE WHEN adj.o_s <= adj.i_s THEN 0::numeric ELSE round(((adj.o_s - adj.i_s) / 3600.0)::numeric, 2) END
            ELSE CASE WHEN adj.o_s <= adj.anchor_s THEN 0::numeric ELSE round(((adj.o_s - adj.anchor_s) / 3600.0)::numeric, 2) END
          END FROM adj
        )
      END AS ot_hours
    FROM day_results d
  ),
  day_with_meals AS (
    SELECT
      df.*,
      ARRAY_REMOVE(ARRAY[
        CASE WHEN df.is_late_rule THEN 'T' END,
        CASE WHEN df.is_early_rule THEN 'PA' END,
        CASE WHEN df.has_incomplete_pair AND v_meal_req_checkout THEN CASE WHEN df.has_in THEN 'Tanpa Clock Out' ELSE 'Tanpa Clock In' END END
      ], NULL) AS rule_flags,
      CASE
        WHEN df.is_pre_join THEN false
        WHEN df.has_meal_ov THEN (df.ov_eligible AND (CASE WHEN df.is_saturday THEN CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_sa_amt ELSE v_sat_meal_amt END ELSE CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_meal_amt END END) > 0)
        WHEN df.meal_ex_mode = 'none' THEN false
        WHEN NOT v_meal_enabled THEN false
        WHEN df.final_code IN ('S', 'I', 'A', 'CT', 'CI', 'PC', 'DS') THEN false
        WHEN (df.final_code = 'L' AND NOT df.has_in AND NOT df.has_out) OR df.is_off_day THEN
          (v_hol_meal_enabled AND (CASE WHEN v_meal_req_checkout THEN (df.has_in AND df.has_out) ELSE (df.has_in OR df.has_out) END) AND (CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_hol_meal_amt END) > 0)
        WHEN df.final_code = 'H' AND v_meal_auto_manual AND NOT df.has_in AND NOT df.has_out THEN
          (CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_meal_amt END) > 0
        WHEN v_meal_req_checkout AND (NOT df.has_in OR NOT df.has_out) THEN false
        WHEN df.is_saturday THEN
          v_sat_meal_enabled
          AND (
            (NOT v_sat_meal_req_cutoff AND (df.has_in OR df.has_out OR (df.final_code = 'H' AND v_meal_auto_manual)))
            OR (df.out_sec IS NOT NULL AND df.out_sec >= public.att_time_to_seconds(v_sat_meal_cutoff))
          )
          AND (CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_sa_amt ELSE v_sat_meal_amt END) > 0
        WHEN v_early_meal_forfeit AND df.out_sec IS NOT NULL AND df.out_sec < public.att_time_to_seconds(v_early_meal_cutoff) THEN false
        WHEN df.has_in THEN (df.reholz_ontime OR df.in_sec <= df.meal_cutoff_sec) AND (CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_meal_amt END) > 0
        WHEN df.final_code = 'H' AND v_meal_auto_manual THEN (CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_meal_amt END) > 0
        ELSE false
      END AS meal_eligible,
      CASE
        WHEN df.is_pre_join THEN 0
        WHEN df.has_meal_ov THEN CASE WHEN df.ov_eligible THEN CASE WHEN df.is_saturday THEN CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_sa_amt ELSE v_sat_meal_amt END ELSE CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_meal_amt END END ELSE 0 END
        WHEN df.meal_ex_mode = 'none' OR NOT v_meal_enabled THEN 0
        WHEN df.final_code IN ('S', 'I', 'A', 'CT', 'CI', 'PC', 'DS') THEN 0
        WHEN (df.final_code = 'L' AND NOT df.has_in AND NOT df.has_out) OR df.is_off_day THEN
          CASE WHEN v_hol_meal_enabled AND (CASE WHEN v_meal_req_checkout THEN (df.has_in AND df.has_out) ELSE (df.has_in OR df.has_out) END) THEN CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_hol_meal_amt END ELSE 0 END
        WHEN v_meal_req_checkout AND (NOT df.has_in OR NOT df.has_out) THEN 0
        WHEN df.is_saturday THEN
          CASE WHEN v_sat_meal_enabled AND ((NOT v_sat_meal_req_cutoff AND (df.has_in OR df.has_out OR (df.final_code = 'H' AND v_meal_auto_manual))) OR (df.out_sec IS NOT NULL AND df.out_sec >= public.att_time_to_seconds(v_sat_meal_cutoff)))
          THEN CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_sa_amt ELSE v_sat_meal_amt END ELSE 0 END
        WHEN v_early_meal_forfeit AND df.out_sec IS NOT NULL AND df.out_sec < public.att_time_to_seconds(v_early_meal_cutoff) THEN 0
        WHEN df.has_in AND (df.reholz_ontime OR df.in_sec <= df.meal_cutoff_sec) THEN CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_meal_amt END
        WHEN df.final_code = 'H' AND v_meal_auto_manual THEN CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_meal_amt END
        ELSE 0
      END AS meal_amount,
      CASE
        WHEN df.is_pre_join THEN 'Belum bergabung'
        WHEN df.has_meal_ov THEN COALESCE(NULLIF(df.ov_reason, ''), CASE WHEN df.ov_eligible THEN 'Override Manual: Dapat' ELSE 'Override Manual: Tidak Dapat' END)
        WHEN df.meal_ex_mode = 'none' THEN CASE WHEN df.meal_ex_reason <> '' THEN 'Pengecualian Karyawan: ' || df.meal_ex_reason ELSE 'Pengecualian Karyawan' END
        WHEN df.final_code IN ('S', 'I', 'A', 'CT', 'CI', 'PC', 'DS') THEN 'Status ' || df.final_code
        WHEN df.is_off_day THEN CASE WHEN v_hol_meal_enabled AND df.has_in AND df.has_out THEN 'Masuk Hari Libur' ELSE 'Libur' END
        WHEN v_meal_req_checkout AND (NOT df.has_in OR NOT df.has_out) THEN
          CASE WHEN NOT df.has_in AND NOT df.has_out THEN 'Belum ada jam masuk & pulang' WHEN NOT df.has_in THEN 'Tanpa Clock In (Uang Makan Hangus)' ELSE 'Tanpa Clock Out (Uang Makan Hangus)' END
        WHEN df.is_saturday THEN
          CASE WHEN df.out_sec IS NOT NULL AND df.out_sec >= public.att_time_to_seconds(v_sat_meal_cutoff) THEN 'Sabtu >= Cutoff' ELSE 'Hari Sabtu (Tidak dapat uang makan)' END
        WHEN v_early_meal_forfeit AND df.out_sec IS NOT NULL AND df.out_sec < public.att_time_to_seconds(v_early_meal_cutoff) THEN 'Pulang Awal (Uang Makan Hangus)'
        WHEN df.reholz_ontime AND df.has_in THEN 'Ket Reholz: Ontime'
        WHEN df.has_in AND df.in_sec <= df.meal_cutoff_sec THEN 'Dapat Uang Makan'
        WHEN df.has_in THEN 'Terlambat melewati batas uang makan'
        ELSE 'Tidak ada jam masuk'
      END AS meal_reason,
      CASE
        WHEN df.is_pre_join OR NOT v_ekstra_enabled THEN 0
        WHEN df.meal_ex_mode = 'none' AND NOT df.meal_ex_inc_ekstra THEN 0
        WHEN v_meal_req_checkout AND NOT (df.has_in AND df.has_out) THEN 0
        WHEN NOT (df.final_code IN ('H', 'T', 'PA') OR (df.is_off_day AND df.has_in AND df.has_out)) THEN 0
        WHEN df.ot_hours < (v_ekstra_min_h - 0.00001) THEN 0
        ELSE (
          WITH blk AS (SELECT (1 + floor((df.ot_hours - v_ekstra_min_h + 0.00001) / 2.0)::int) AS b)
          SELECT CASE WHEN b <= 0 THEN 0 WHEN b = 1 THEN v_ekstra_1st WHEN b = 2 THEN v_ekstra_1st + v_ekstra_2nd ELSE v_ekstra_1st + v_ekstra_2nd + (b - 2) * v_ekstra_next END
          FROM blk
        )
      END AS ekstra_amount
    FROM day_final df
  ),
  per_emp AS (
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
      count(*) FILTER (WHERE dm.final_code = 'DS')::int AS cnt_ds,
      count(*) FILTER (WHERE dm.final_code = 'PERLU_PEMERIKSAAN_HR')::int AS cnt_pending,
      jsonb_agg(
        jsonb_build_object(
          'work_date', to_char(dm.work_date, 'YYYY-MM-DD'),
          'dayNum', dm.day_num,
          'dayShort', dm.day_short,
          'isOffDay', dm.is_off_day,
          'isSunday', dm.is_sunday,
          'isHoliday', dm.is_holiday,
          'check_in', dm.check_in,
          'check_out', dm.check_out,
          'uploaded_check_in', dm.uploaded_check_in,
          'uploaded_check_out', dm.uploaded_check_out,
          'scheduleStart', dm.sched_start,
          'scheduleEnd', dm.sched_end,
          'ruleFlags', to_jsonb(COALESCE(dm.rule_flags, ARRAY[]::text[])),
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
        ORDER BY dm.work_date
      ) AS days_json
    FROM day_with_meals dm
    GROUP BY dm.employee_no, dm.full_name, dm.department, dm.position, dm.home_base, dm.company_entity
  ),
  emp_summaries AS (
    SELECT
      jsonb_agg(
        jsonb_build_object(
          'employee_no', pe.employee_no,
          'employee_name', pe.employee_name,
          'department', pe.department,
          'position', pe.position,
          'home_base', pe.home_base,
          'company_entity', pe.company_entity,
          'is_driver', false,
          'scheduled_days', pe.scheduled_days,
          'counts', jsonb_build_object(
            'H', pe.cnt_h, 'S', pe.cnt_s, 'I', pe.cnt_i, 'A', pe.cnt_a,
            'T', pe.cnt_t, 'PA', pe.cnt_pa, 'CT', pe.cnt_ct, 'CI', pe.cnt_ci,
            'PC', pe.cnt_pc, 'L', pe.cnt_l, 'DS', pe.cnt_ds, 'PENDING', pe.cnt_pending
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
        ORDER BY pe.employee_name ASC
      ) AS s_json
    FROM per_emp pe
  )
  SELECT
    COALESCE(ma.m_json, '[]'::jsonb),
    COALESCE(es.s_json, '[]'::jsonb)
  INTO v_day_meta, v_summaries
  FROM meta_agg ma CROSS JOIN emp_summaries es;

  RETURN jsonb_build_object(
    'window', jsonb_build_object(
      'startDate', to_char(v_start, 'YYYY-MM-DD'),
      'endDate', to_char(v_end, 'YYYY-MM-DD'),
      'dayMeta', v_day_meta
    ),
    'summaries', v_summaries
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Staff Attendance Summary RPC (v22): aligns with flexible exclusions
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
  v_settings jsonb := '{}'::jsonb;
  v_att jsonb := '{}'::jsonb;
  v_drv jsonb := '{}'::jsonb;
  v_excluded_driver_names text[] := ARRAY['SIKUS'];
  v_excluded_att_niks text[] := ARRAY[]::text[];
  v_excluded_att_names text[] := ARRAY[]::text[];
  v_rows jsonb := '[]'::jsonb;
  v_pending_total integer := 0;
  v_confirmed_total integer := 0;
BEGIN
  SELECT public.is_portal_admin() INTO v_allowed;
  IF NOT COALESCE(v_allowed, false) THEN
    RAISE EXCEPTION 'permission denied for get_staff_attendance_summary_rpc' USING ERRCODE = '42501';
  END IF;

  SELECT value INTO v_settings
  FROM public.portal_settings
  WHERE key = 'hrga_ops_settings_v1'
  LIMIT 1;

  v_att := COALESCE(v_settings -> 'attendance', '{}'::jsonb);
  v_drv := COALESCE(v_settings -> 'driver', '{}'::jsonb);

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

-- ----------------------------------------------------------------------------
-- 5. Update Dashboard Bundle RPC (v22):
--    - Honors flexible `excludedEmployees` + `mealExceptions.excludeAttendance`
--    - Preserves `public.is_employee_active`
--    - Excludes planned `CT` & `CI`/`PC` codes from `staffPendingSelectedDate`
-- ----------------------------------------------------------------------------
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
  v_excluded_att_names text[] := ARRAY[]::text[];
  v_prio_arr text[] := ARRAY['laporan_absensi_sync', 'mitra_transaksi', 'mitra_presensi', 'radin_xlsx'];
  v_purchase_horizon text := '1w';
  v_horizon_days integer := 7;
  v_fast_max_rank integer := 30;
  v_auto_no_punch text := 'PERLU_PEMERIKSAAN_HR';
  v_meal_req_checkout boolean := true;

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

  WITH combined_excl AS (
    SELECT
      public.att_norm_nik(x ->> 'employee_no') AS nik,
      public.att_norm_name(x ->> 'full_name') AS fname
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(v_settings -> 'attendance' -> 'mealExceptions') = 'array' THEN v_settings -> 'attendance' -> 'mealExceptions' ELSE '[]'::jsonb END
    ) AS x
    WHERE COALESCE((x ->> 'excludeAttendance')::boolean, false) = true
    UNION ALL
    SELECT
      public.att_norm_nik(x ->> 'employee_no') AS nik,
      public.att_norm_name(x ->> 'full_name') AS fname
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(v_settings -> 'attendance' -> 'excludedEmployees') = 'array' THEN v_settings -> 'attendance' -> 'excludedEmployees' ELSE '[]'::jsonb END
    ) AS x
  )
  SELECT
    COALESCE(array_agg(DISTINCT nik) FILTER (WHERE nik <> ''), ARRAY[]::text[]),
    COALESCE(array_agg(DISTINCT fname) FILTER (WHERE nik = '' AND fname <> ''), ARRAY[]::text[])
  INTO v_excluded_att_niks, v_excluded_att_names
  FROM combined_excl;

  IF jsonb_typeof(v_settings -> 'attendance' -> 'sourcePriority') = 'array' AND jsonb_array_length(v_settings -> 'attendance' -> 'sourcePriority') > 0 THEN
    SELECT array_agg(val) INTO v_prio_arr FROM jsonb_array_elements_text(v_settings -> 'attendance' -> 'sourcePriority') AS val;
  END IF;

  v_purchase_horizon := lower(COALESCE(NULLIF(trim(v_settings -> 'stationery' ->> 'purchaseHorizon'), ''), '1w'));
  v_horizon_days := CASE v_purchase_horizon WHEN '2w' THEN 14 WHEN '1m' THEN 30 ELSE 7 END;
  v_fast_max_rank := GREATEST(1, COALESCE((v_settings -> 'stationery' -> 'frequencyTiers' ->> 'fastMaxRank')::integer, 30));
  v_auto_no_punch := upper(COALESCE(NULLIF(trim(v_settings -> 'attendance' ->> 'autoMarkNoPunchAs'), ''), 'PERLU_PEMERIKSAAN_HR'));
  v_meal_req_checkout := COALESCE((v_settings -> 'attendance' ->> 'mealRequireCheckout')::boolean, true);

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

  WITH classified_emps AS (
    SELECT
      e.*,
      public.is_employee_active(e.is_active, e.employment_status) AS is_active_emp,
      public.att_norm_nik(e.employee_no) AS nik_key,
      upper(trim(COALESCE(e.employment_status, ''))) AS emp_stat_up,
      (COALESCE(e.position, '') ~* '(SOPIR|DRIVER)' OR COALESCE(e.department, '') ~* '(SOPIR|DRIVER)') AS is_driver_role,
      (
        EXISTS (
          SELECT 1 FROM unnest(v_excluded_driver_names) AS ex
          WHERE trim(ex) <> '' AND (
            public.att_norm_name(e.full_name) = ex
            OR ex = ANY(regexp_split_to_array(public.att_norm_name(e.full_name), '\s+'))
          )
        )
        OR upper(COALESCE(e.employee_no, '')) LIKE '%ADMIN%'
        OR public.att_norm_nik(e.employee_no) = ANY(v_excluded_att_niks)
        OR public.att_norm_name(e.full_name) = ANY(v_excluded_att_names)
      ) AS is_excluded_att
    FROM public.employees e
  )
  SELECT
    COUNT(*) FILTER (WHERE is_active_emp),
    COUNT(*) FILTER (WHERE is_active_emp AND NOT is_driver_role AND NOT is_excluded_att),
    COUNT(*) FILTER (WHERE is_active_emp AND is_driver_role AND NOT is_excluded_att),
    COUNT(*) FILTER (
      WHERE is_active_emp
        AND e.contract_end_date IS NOT NULL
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
          THEN 'nik:' || public.att_norm_nik(ci.assigned_nik) END,
        'intv:' || ci.id::text
      ) AS dedupe_key
    FROM public.candidate_interviews ci
    WHERE ci.interview_stage = 'Final Interview'
      AND COALESCE(ci.decision, '') IN ('Accepted', 'Pass', 'Approved')
      AND NOT EXISTS (
        SELECT 1 FROM public.employees e
        WHERE public.is_employee_active(e.is_active, e.employment_status)
          AND e.contract_end_date IS NOT NULL
          AND e.contract_end_date >= v_month_start
          AND e.contract_end_date <= v_next_month_end
          AND upper(trim(COALESCE(e.employment_status, ''))) NOT IN ('TETAP', 'PERMANENT', 'RESIGN', 'NONAKTIF', 'INACTIVE', 'TERMINATED')
          AND (trim(COALESCE(e.employment_status, '')) = '' OR upper(trim(e.employment_status)) ~* '(KONTRAK|PKWT|CONTRACT)')
          AND (
            (ci.applicant_id IS NOT NULL AND e.applicant_id = ci.applicant_id)
            OR (
              NULLIF(trim(COALESCE(ci.assigned_nik, '')), '') IS NOT NULL
              AND public.att_norm_nik(e.employee_no) = public.att_norm_nik(ci.assigned_nik)
            )
          )
      )
  ) sub;

  SELECT COUNT(DISTINCT NULLIF(TRIM(vehicle_no), '')), COUNT(*)
  INTO v_vehicle_count, v_vehicle_trips
  FROM public.driver_daily_schedules;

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
      si.id, si.item_code,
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
      r.id, r.current_stock, r.warehouse_cap,
      CASE
        WHEN r.total_out <= 0 THEN 0::numeric
        ELSE CASE WHEN r.fav_rank <= v_fast_max_rank
          THEN round(ceil((r.total_out / om.observed_days) * v_horizon_days) * 1.5)
          ELSE ceil((r.total_out / om.observed_days) * v_horizon_days) END
      END AS raw_boosted
    FROM ranked_items r CROSS JOIN out_months om
  ),
  capped_calc AS (
    SELECT p.id, p.current_stock, p.warehouse_cap,
      CASE WHEN p.warehouse_cap > 0 THEN LEAST(p.raw_boosted, p.warehouse_cap) ELSE p.raw_boosted END AS period_req
    FROM plan_calc p
  )
  SELECT COUNT(*)
  INTO v_atk_restock
  FROM capped_calc c
  WHERE GREATEST(0::numeric, (CASE WHEN c.warehouse_cap > 0 THEN LEAST(c.period_req * 2, c.warehouse_cap) ELSE c.period_req * 2 END) - c.current_stock) > 0;

  SELECT COALESCE(COUNT(*), 0)
  INTO v_atk_drafts
  FROM public.portal_settings ps,
       LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(ps.value) = 'array' THEN ps.value ELSE '[]'::jsonb END) AS d
  WHERE ps.key = 'hrga_atk_pr_drafts_v1'
    AND lower(COALESCE(NULLIF(trim(d ->> 'status'), ''), 'draft')) <> 'posted';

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
      e.id,
      e.employee_no,
      public.att_norm_nik(e.employee_no) AS nik_key,
      (upper(coalesce(e.company_entity, '') || ' ' || coalesce(e.department, '')) ~* '(REHOLZ|RADIN|RML)') AS is_reholz
    FROM public.employees e
    WHERE public.is_employee_active(e.is_active, e.employment_status)
      AND upper(COALESCE(e.employee_no, '')) NOT LIKE '%ADMIN%'
      AND COALESCE(e.position, '') !~* '(SOPIR|DRIVER)'
      AND COALESCE(e.department, '') !~* '(SOPIR|DRIVER)'
      AND (e.join_date IS NULL OR e.join_date <= v_today)
      AND NOT EXISTS (
        SELECT 1 FROM unnest(v_excluded_driver_names) AS ex
        WHERE trim(ex) <> '' AND (
          public.att_norm_name(e.full_name) = ex
          OR ex = ANY(regexp_split_to_array(public.att_norm_name(e.full_name), '\s+'))
        )
      )
      AND NOT (public.att_norm_nik(e.employee_no) = ANY(v_excluded_att_niks))
      AND NOT (public.att_norm_name(e.full_name) = ANY(v_excluded_att_names))
  ),
  today_raw AS (
    SELECT
      COALESCE(st.nik_key, public.att_norm_nik(r.employee_no)) AS nik_key,
      COALESCE(array_position(v_prio_arr, r.source_type), r.source_priority, 9) AS prio,
      NULLIF(public.att_norm_time(r.check_in), '') AS s_in,
      NULLIF(public.att_norm_time(r.check_out), '') AS s_out,
      upper(trim(COALESCE(r.source_status, r.raw_code, ''))) AS raw_status,
      public.att_is_reholz_ket_ontime(r.raw_payload) AS is_ket_ontime
    FROM public.attendance_raw_events r
    LEFT JOIN staff_today st ON (r.employee_id IS NOT NULL AND st.id = r.employee_id) OR public.att_norm_nik(r.employee_no) = st.nik_key
    WHERE r.work_date = v_today AND COALESCE(r.is_exception, false) = false
  ),
  today_ev AS (
    SELECT
      nik_key,
      COALESCE(min(s_in) FILTER (WHERE s_in < '12:00:00'), min(s_in)) AS check_in,
      max(s_out) AS check_out,
      (array_agg(raw_status ORDER BY CASE WHEN raw_status NOT IN ('', '-', '—', 'PERLU_PEMERIKSAAN_HR') THEN 0 ELSE 1 END, prio ASC))[1] AS raw_status,
      bool_or(is_ket_ontime) AS is_ket_ontime
    FROM today_raw
    GROUP BY nik_key
  ),
  today_rev AS (
    SELECT
      public.att_norm_nik(s.employee_no) AS nik_key,
      COALESCE(s.is_confirmed, false) AS is_confirmed,
      upper(trim(COALESCE(s.final_code, ''))) AS final_code
    FROM public.staff_attendance_reviews s
    WHERE s.work_date = v_today
  ),
  today_leave AS (
    SELECT DISTINCT public.att_norm_nik(lb.employee_no) AS nik_key
    FROM public.employee_leave_balances lb,
         LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(lb.diambil_dates) = 'array' THEN lb.diambil_dates ELSE '[]'::jsonb END) AS d
    WHERE upper(coalesce(CASE WHEN jsonb_typeof(d) = 'object' THEN d ->> 'source' ELSE 'CT' END, 'CT')) <> 'PC'
      AND (
        CASE
          WHEN jsonb_typeof(d) = 'string' THEN trim(both '"' from d::text)
          WHEN jsonb_typeof(d) = 'object' THEN trim(coalesce(d ->> 'date', ''))
          ELSE ''
        END
      ) = to_char(v_today, 'YYYY-MM-DD')
  ),
  hol_sched AS (
    SELECT public.att_norm_nik(h.employee_no) AS nik_key
    FROM public.staff_conditional_holidays h
    WHERE h.work_date = v_today
  )
  SELECT COUNT(*)
  INTO v_staff_pending
  FROM staff_today st
  LEFT JOIN today_ev ev ON ev.nik_key = st.nik_key
  LEFT JOIN today_rev rv ON rv.nik_key = st.nik_key
  LEFT JOIN today_leave tl ON tl.nik_key = st.nik_key
  LEFT JOIN hol_sched hs ON hs.nik_key = st.nik_key
  WHERE NOT (v_today_is_offday AND hs.nik_key IS NULL)
    AND NOT (rv.is_confirmed IS TRUE AND rv.final_code <> '')
    AND tl.nik_key IS NULL
    AND (
      (rv.is_confirmed IS FALSE AND rv.final_code = 'PERLU_PEMERIKSAAN_HR')
      OR (
        ev.nik_key IS NOT NULL
        AND ev.raw_status NOT IN (
          'S', 'I', 'A', 'CT', 'CI', 'PC', 'L', 'O', 'OFF', 'LIBUR', 'DS', 'SDR', 'ITB', 'BPJS',
          'CBA', 'CH', 'CIH', 'CIM', 'CK', 'CKA', 'CKM', 'CKTN', 'CL', 'CM', 'CMA', 'CRM',
          'CTPDP', 'CTSPB', 'DLKA1', 'DLKA2', 'DLKA3', 'DLKA4', 'OTL'
        )
        AND NOT (st.is_reholz AND ev.is_ket_ontime)
        AND v_meal_req_checkout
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

REVOKE ALL ON FUNCTION public.att_normalize_reholz_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.att_normalize_reholz_code(text) TO authenticated;
REVOKE ALL ON FUNCTION public.att_normalize_staff_code(text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.att_normalize_staff_code(text, boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.get_staff_attendance_computed_rpc(date, date, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_staff_attendance_computed_rpc(date, date, text) TO authenticated;
REVOKE ALL ON FUNCTION public.get_staff_attendance_summary_rpc(date, date, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_staff_attendance_summary_rpc(date, date, text) TO authenticated;
REVOKE ALL ON FUNCTION public.get_workspace_dashboard_bundle(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_workspace_dashboard_bundle(text) TO authenticated;

NOTIFY pgrst, 'reload schema';
