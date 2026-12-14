-- ============================================================================
-- HR&GA Workspace v23 — Extreme Attendance & Bundle Performance + OFF vs L Code
-- (Zero Table Schema Alterations: Indexes, SQL Inlining, Direct Meal RPC,
--  Settings Fast-Path Bundle & Automatic Day Off -> OFF Differentiation)
-- ============================================================================

-- 1. Covering & Functional B-Tree Indexes (Zero Table Alterations)
CREATE INDEX IF NOT EXISTS idx_att_raw_work_date_active
  ON public.attendance_raw_events (work_date, employee_id)
  WHERE COALESCE(is_exception, false) = false;

CREATE INDEX IF NOT EXISTS idx_att_raw_work_date_nik_active
  ON public.attendance_raw_events (work_date, public.att_norm_nik(employee_no))
  WHERE COALESCE(is_exception, false) = false;

CREATE INDEX IF NOT EXISTS idx_staff_rev_work_date_nik
  ON public.staff_attendance_reviews (work_date, public.att_norm_nik(employee_no));

CREATE INDEX IF NOT EXISTS idx_staff_meal_ov_work_date_nik
  ON public.staff_meal_overrides (work_date, public.att_norm_nik(employee_no));

CREATE INDEX IF NOT EXISTS idx_staff_hol_work_date_nik
  ON public.staff_conditional_holidays (work_date, public.att_norm_nik(employee_no));

CREATE INDEX IF NOT EXISTS idx_leave_bal_nik_upd
  ON public.employee_leave_balances (public.att_norm_nik(employee_no), updated_at DESC NULLS LAST, period_label DESC);

CREATE INDEX IF NOT EXISTS idx_emps_nik_key
  ON public.employees (public.att_norm_nik(employee_no));

-- ----------------------------------------------------------------------------
-- 2. Inlinable Pure SQL Helpers + Distinct OFF (Libur) vs L (Diliburkan)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.att_norm_time(p_val text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN trim(coalesce(p_val, '')) ~ '^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$' THEN
      lpad(split_part(trim(p_val), ':', 1), 2, '0')
      || ':' || lpad(split_part(trim(p_val), ':', 2), 2, '0')
      || ':' || CASE
        WHEN split_part(trim(p_val), ':', 3) = '' THEN '00'
        ELSE lpad(split_part(trim(p_val), ':', 3), 2, '0')
      END
    ELSE ''
  END;
$$;

CREATE OR REPLACE FUNCTION public.att_time_to_seconds(p_val text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN trim(coalesce(p_val, '')) ~ '^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$' THEN
      (split_part(trim(p_val), ':', 1)::int * 3600)
      + (split_part(trim(p_val), ':', 2)::int * 60)
      + CASE WHEN split_part(trim(p_val), ':', 3) = '' THEN 0 ELSE split_part(trim(p_val), ':', 3)::int END
    ELSE NULL::int
  END;
$$;

CREATE OR REPLACE FUNCTION public.att_normalize_reholz_code(p_code text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE upper(regexp_replace(trim(coalesce(p_code, '')), '\s+', ' ', 'g'))
    WHEN '' THEN ''
    WHEN '-' THEN ''
    WHEN '—' THEN ''
    WHEN 'H' THEN 'H'
    WHEN 'H_LIBUR' THEN 'H'
    WHEN 'HADIR' THEN 'H'
    WHEN 'M' THEN 'H'
    WHEN 'DL1' THEN 'H'
    WHEN 'DL2' THEN 'H'
    WHEN 'DL3' THEN 'H'
    WHEN 'DL4' THEN 'H'
    WHEN 'DLL' THEN 'H'
    WHEN 'P' THEN 'H'
    WHEN 'P1' THEN 'H'
    WHEN 'P2' THEN 'H'
    WHEN 'P3' THEN 'H'
    WHEN 'P4' THEN 'H'
    WHEN 'PL' THEN 'H'
    WHEN 'O' THEN 'OFF'
    WHEN 'OFF' THEN 'OFF'
    WHEN 'LIBUR' THEN 'OFF'
    WHEN 'DAYOFF' THEN 'OFF'
    WHEN 'DAY OFF' THEN 'OFF'
    WHEN 'L' THEN 'L'
    WHEN 'SDL1' THEN 'L'
    WHEN 'SDL2' THEN 'L'
    WHEN 'SDL3' THEN 'L'
    WHEN 'SDL4' THEN 'L'
    WHEN 'SDLL' THEN 'L'
    WHEN 'S' THEN 'S'
    WHEN 'SDR' THEN 'S'
    WHEN 'STD' THEN 'S'
    WHEN 'SDR-DL1' THEN 'S'
    WHEN 'SDR-DL2' THEN 'S'
    WHEN 'SDR-DL3' THEN 'S'
    WHEN 'SDR-DL4' THEN 'S'
    WHEN 'SDR-DLL' THEN 'S'
    WHEN 'CT' THEN 'CT'
    WHEN 'CUTI' THEN 'CT'
    WHEN 'CUTI TAHUNAN' THEN 'CT'
    WHEN 'CI' THEN 'CI'
    WHEN 'CBA' THEN 'CI'
    WHEN 'CH' THEN 'CI'
    WHEN 'CIH' THEN 'CI'
    WHEN 'CIM' THEN 'CI'
    WHEN 'CK' THEN 'CI'
    WHEN 'CKA' THEN 'CI'
    WHEN 'CKM' THEN 'CI'
    WHEN 'CKTN' THEN 'CI'
    WHEN 'CL' THEN 'CI'
    WHEN 'CM' THEN 'CI'
    WHEN 'CMA' THEN 'CI'
    WHEN 'CRM' THEN 'CI'
    WHEN 'CTPDP' THEN 'CI'
    WHEN 'CTSPB' THEN 'CI'
    WHEN 'DLKA1' THEN 'CI'
    WHEN 'DLKA2' THEN 'CI'
    WHEN 'DLKA3' THEN 'CI'
    WHEN 'DLKA4' THEN 'CI'
    WHEN 'OTL' THEN 'CI'
    WHEN 'I' THEN 'I'
    WHEN 'ITB' THEN 'I'
    WHEN 'BPJS' THEN 'I'
    WHEN 'PC' THEN 'PC'
    WHEN 'A' THEN 'A'
    WHEN 'T' THEN 'T'
    WHEN 'PA' THEN 'PA'
    WHEN 'DS' THEN 'DS'
    WHEN 'PERLU_PEMERIKSAAN_HR' THEN 'PERLU_PEMERIKSAAN_HR'
    ELSE 'CI'
  END;
$$;

CREATE OR REPLACE FUNCTION public.att_normalize_staff_code(p_code text, p_is_reholz boolean DEFAULT false)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE upper(regexp_replace(trim(coalesce(p_code, '')), '\s+', ' ', 'g'))
    WHEN '' THEN ''
    WHEN 'H' THEN 'H'
    WHEN 'H_LIBUR' THEN 'H'
    WHEN 'HADIR' THEN 'H'
    WHEN 'M' THEN 'H'
    WHEN 'DL1' THEN 'H'
    WHEN 'DL2' THEN 'H'
    WHEN 'DL3' THEN 'H'
    WHEN 'DL4' THEN 'H'
    WHEN 'DLL' THEN 'H'
    WHEN 'P' THEN 'H'
    WHEN 'P1' THEN 'H'
    WHEN 'P2' THEN 'H'
    WHEN 'P3' THEN 'H'
    WHEN 'P4' THEN 'H'
    WHEN 'PL' THEN 'H'
    WHEN 'O' THEN 'OFF'
    WHEN 'OFF' THEN 'OFF'
    WHEN 'LIBUR' THEN 'OFF'
    WHEN 'DAYOFF' THEN 'OFF'
    WHEN 'DAY OFF' THEN 'OFF'
    WHEN 'L' THEN 'L'
    WHEN 'SDL1' THEN 'L'
    WHEN 'SDL2' THEN 'L'
    WHEN 'SDL3' THEN 'L'
    WHEN 'SDL4' THEN 'L'
    WHEN 'SDLL' THEN 'L'
    WHEN 'S' THEN 'S'
    WHEN 'SDR' THEN 'S'
    WHEN 'STD' THEN 'S'
    WHEN 'SDR-DL1' THEN 'S'
    WHEN 'SDR-DL2' THEN 'S'
    WHEN 'SDR-DL3' THEN 'S'
    WHEN 'SDR-DL4' THEN 'S'
    WHEN 'SDR-DLL' THEN 'S'
    WHEN 'CT' THEN 'CT'
    WHEN 'CUTI' THEN 'CT'
    WHEN 'CUTI TAHUNAN' THEN 'CT'
    WHEN 'CI' THEN 'CI'
    WHEN 'CBA' THEN 'CI'
    WHEN 'CH' THEN 'CI'
    WHEN 'CIH' THEN 'CI'
    WHEN 'CIM' THEN 'CI'
    WHEN 'CK' THEN 'CI'
    WHEN 'CKA' THEN 'CI'
    WHEN 'CKM' THEN 'CI'
    WHEN 'CKTN' THEN 'CI'
    WHEN 'CL' THEN 'CI'
    WHEN 'CM' THEN 'CI'
    WHEN 'CMA' THEN 'CI'
    WHEN 'CRM' THEN 'CI'
    WHEN 'CTPDP' THEN 'CI'
    WHEN 'CTSPB' THEN 'CI'
    WHEN 'DLKA1' THEN 'CI'
    WHEN 'DLKA2' THEN 'CI'
    WHEN 'DLKA3' THEN 'CI'
    WHEN 'DLKA4' THEN 'CI'
    WHEN 'OTL' THEN 'CI'
    WHEN 'I' THEN 'I'
    WHEN 'ITB' THEN 'I'
    WHEN 'BPJS' THEN 'I'
    WHEN 'PC' THEN 'PC'
    WHEN 'A' THEN 'A'
    WHEN 'T' THEN 'T'
    WHEN 'PA' THEN 'PA'
    WHEN 'DS' THEN 'DS'
    WHEN 'PERLU_PEMERIKSAAN_HR' THEN 'PERLU_PEMERIKSAAN_HR'
    WHEN '-' THEN '-'
    WHEN '—' THEN '—'
    ELSE CASE WHEN p_is_reholz THEN 'CI' ELSE upper(regexp_replace(trim(coalesce(p_code, '')), '\s+', ' ', 'g')) END
  END;
$$;

CREATE OR REPLACE FUNCTION public.att_is_auto_day_off(
  p_raw_payload jsonb,
  p_raw_code text,
  p_source_status text,
  p_check_in text,
  p_check_out text
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT (
    trim(coalesce(p_check_in, '')) = ''
    AND trim(coalesce(p_check_out, '')) = ''
    AND coalesce(p_raw_payload ->> 'shift', '') ~* '(day\s*off|\boff\b|libur)'
    AND upper(trim(coalesce(p_raw_payload ->> 'timeOff', ''))) IN ('', '-', '—')
    AND upper(trim(coalesce(p_raw_payload ->> 'attCode', p_raw_payload ->> 'rawCode', ''))) IN ('', '-', '—', 'O', 'OFF', 'LIBUR', 'DAYOFF', 'DAY OFF')
    AND upper(trim(coalesce(p_source_status, p_raw_code, ''))) IN ('', '-', '—', 'L', 'O', 'OFF', 'LIBUR', 'DAYOFF', 'DAY OFF')
  );
$$;

-- ----------------------------------------------------------------------------
-- 3. Ingestion RPC update: Store automatic Day Off rows cleanly as OFF
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ingest_attendance_batch_rpc(
  p_batch jsonb,
  p_punches jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_allowed boolean := false;
  v_batch_id text;
  v_src_default text := COALESCE(NULLIF(trim(p_batch ->> 'source_type'), ''), 'laporan_absensi_sync');
  v_append_chunk boolean := COALESCE((p_batch ->> 'append_chunk')::boolean, false);
  v_settings jsonb := '{}'::jsonb;
  v_prio_arr text[] := ARRAY['laporan_absensi_sync', 'mitra_transaksi', 'mitra_presensi', 'radin_xlsx'];
  v_src_priority int := 1;

  v_grp record;
  v_has_emp boolean := false;
  v_display_nik text;
  v_display_name text;
  v_nik_compact text;
  v_is_reholz boolean := false;
  v_folded jsonb;
  v_inc_in text;
  v_inc_out text;
  v_eff_raw_code text;
  v_eff_source_status text;
  v_is_exc boolean := false;
  v_exc_reason text := NULL;

  v_existing record;
  v_merged_punches jsonb;
  v_final_in text;
  v_final_out text;
  v_final_raw text;
  v_final_status text;
  v_final_payload jsonb;
  v_fp text;
  v_fp_conflict text;
  v_target_id text;
  v_is_hr_confirmed boolean := false;

  v_old_weak boolean;
  v_inc_weak boolean;
  v_changed boolean := false;

  v_accepted_count int := 0;
  v_updated_count int := 0;
  v_duplicate_count int := 0;
  v_hr_locked_count int := 0;
  v_exc_items jsonb := '[]'::jsonb;
  v_hr_locked_items jsonb := '[]'::jsonb;
  v_min_date date := NULL;
  v_max_date date := NULL;
  v_raw_row_count int := 0;
  v_batch_row jsonb;
BEGIN
  SELECT public.is_portal_admin() INTO v_allowed;
  IF NOT COALESCE(v_allowed, false) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  SELECT value -> 'attendance' INTO v_settings
  FROM public.portal_settings
  WHERE key = 'hrga_ops_settings_v1'
  LIMIT 1;

  IF jsonb_typeof(v_settings -> 'sourcePriority') = 'array' AND jsonb_array_length(v_settings -> 'sourcePriority') > 0 THEN
    SELECT array_agg(val)
    INTO v_prio_arr
    FROM jsonb_array_elements_text(v_settings -> 'sourcePriority') AS val;
  END IF;

  v_batch_id := COALESCE(NULLIF(trim(p_batch ->> 'id'), ''), 'batch-' || gen_random_uuid()::text);
  v_raw_row_count := CASE
    WHEN (p_batch ->> 'row_count') IS NOT NULL THEN GREATEST(0, (p_batch ->> 'row_count')::int)
    WHEN jsonb_typeof(p_punches) = 'array' THEN jsonb_array_length(p_punches)
    ELSE 0
  END;

  IF NOT v_append_chunk THEN
    INSERT INTO public.attendance_upload_batches (
      id, file_hash, source_type, filename, period_start, period_end,
      status, row_count, inserted_count, duplicate_count, exception_count,
      exceptions, uploaded_by_name, created_at
    )
    VALUES (
      v_batch_id,
      COALESCE(p_batch ->> 'file_hash', ''),
      v_src_default,
      COALESCE(NULLIF(trim(p_batch ->> 'filename'), ''), 'upload.xlsx'),
      NULLIF(trim(COALESCE(p_batch ->> 'period_start', '')), '')::date,
      NULLIF(trim(COALESCE(p_batch ->> 'period_end', '')), '')::date,
      'processing',
      v_raw_row_count,
      0, 0, 0,
      '[]'::jsonb,
      COALESCE(p_batch ->> 'uploaded_by_name', ''),
      COALESCE(NULLIF(trim(COALESCE(p_batch ->> 'created_at', '')), '')::timestamptz, now())
    )
    ON CONFLICT (id) DO NOTHING;
  END IF;

  IF jsonb_typeof(p_punches) = 'array' AND jsonb_array_length(p_punches) > 0 THEN
    CREATE TEMP TABLE IF NOT EXISTS _v18_stage_punches (
      group_nik text,
      raw_nik text,
      machine_pin text,
      raw_name text,
      source_type text,
      work_date date,
      punch_time text,
      direction text,
      check_in text,
      check_out text,
      raw_code text,
      source_status text,
      department text,
      home_base text,
      raw_payload jsonb,
      emp_id uuid,
      emp_no text,
      emp_name text,
      emp_dept text,
      emp_home_base text,
      emp_entity text,
      emp_join_date date
    ) ON COMMIT DROP;
    TRUNCATE TABLE _v18_stage_punches;

    INSERT INTO _v18_stage_punches (
      raw_nik, machine_pin, raw_name, source_type, work_date,
      punch_time, direction, check_in, check_out, raw_code, source_status,
      department, home_base, raw_payload
    )
    SELECT
      trim(COALESCE(NULLIF(x ->> 'employee_no', ''), x ->> 'machine_pin', '')),
      trim(COALESCE(x ->> 'machine_pin', '')),
      trim(COALESCE(x ->> 'employee_name', '')),
      COALESCE(NULLIF(trim(x ->> 'source_type'), ''), v_src_default),
      CASE
        WHEN trim(COALESCE(x ->> 'work_date', '')) ~ '^\d{4}-\d{2}-\d{2}$'
          THEN (trim(x ->> 'work_date'))::date
        ELSE NULL
      END,
      public.att_norm_time(x ->> 'punch_time'),
      upper(trim(COALESCE(x ->> 'direction', ''))),
      public.att_norm_time(x ->> 'check_in'),
      public.att_norm_time(x ->> 'check_out'),
      trim(COALESCE(x ->> 'raw_code', '')),
      trim(COALESCE(x ->> 'source_status', '')),
      trim(COALESCE(x ->> 'department', '')),
      trim(COALESCE(x ->> 'home_base', '')),
      CASE WHEN jsonb_typeof(x -> 'raw_payload') = 'object' THEN x -> 'raw_payload' ELSE '{}'::jsonb END
    FROM jsonb_array_elements(p_punches) AS x
    WHERE trim(COALESCE(x ->> 'work_date', '')) ~ '^\d{4}-\d{2}-\d{2}$'
      AND (trim(x ->> 'work_date'))::date >= DATE '2000-01-01'
      AND (trim(x ->> 'work_date'))::date <= (CURRENT_DATE + interval '366 days')::date
      AND trim(COALESCE(NULLIF(x ->> 'employee_no', ''), x ->> 'machine_pin', '')) !~* '^(uang\s+makan|pulsa\s+per\s+hari|transport\s+per\s+hari|tarif\s+piket)'
      AND trim(COALESCE(NULLIF(x ->> 'employee_no', ''), x ->> 'machine_pin', x ->> 'employee_name', '')) <> '';

    WITH distinct_ids AS (
      SELECT DISTINCT raw_nik, raw_name, source_type
      FROM _v18_stage_punches
    ),
    resolved AS (
      SELECT
        d.raw_nik,
        d.raw_name,
        d.source_type,
        r.employee_id,
        r.employee_no,
        r.full_name,
        r.department,
        r.home_base,
        r.company_entity,
        r.join_date
      FROM distinct_ids d
      LEFT JOIN LATERAL public.resolve_attendance_employee(d.raw_nik, d.raw_name, d.source_type) r ON true
    )
    UPDATE _v18_stage_punches s
    SET
      emp_id = res.employee_id,
      emp_no = res.employee_no,
      emp_name = res.full_name,
      emp_dept = res.department,
      emp_home_base = res.home_base,
      emp_entity = res.company_entity,
      emp_join_date = res.join_date,
      group_nik = COALESCE(
        NULLIF(public.att_norm_nik(res.employee_no), ''),
        NULLIF(public.att_norm_nik(s.raw_nik), ''),
        NULLIF(public.att_norm_nik(s.machine_pin), ''),
        public.att_norm_name(s.raw_name)
      )
    FROM resolved res
    WHERE s.raw_nik = res.raw_nik
      AND s.raw_name = res.raw_name
      AND s.source_type = res.source_type;

    FOR v_grp IN
      SELECT
        s.group_nik,
        s.work_date,
        s.source_type,
        max(s.emp_id::text)::uuid AS emp_id,
        max(s.emp_no) AS emp_no,
        max(s.emp_name) AS emp_name,
        max(s.emp_dept) AS emp_dept,
        max(s.emp_home_base) AS emp_home_base,
        max(s.emp_entity) AS emp_entity,
        max(s.emp_join_date) AS emp_join_date,
        max(s.raw_nik) AS raw_nik,
        max(s.machine_pin) AS machine_pin,
        max(s.raw_name) AS raw_name,
        max(s.department) AS department,
        max(s.home_base) AS home_base,
        jsonb_agg(
          jsonb_build_object(
            'time', COALESCE(NULLIF(s.punch_time, ''), ''),
            'direction', s.direction
          )
        ) FILTER (WHERE s.punch_time <> '') AS punch_arr,
        min(NULLIF(s.check_in, '')) AS raw_cin,
        max(NULLIF(s.check_out, '')) AS raw_cout,
        (array_agg(s.raw_code ORDER BY CASE WHEN s.raw_code NOT IN ('', '-', '—', 'C/Masuk', 'C/Keluar') THEN 0 ELSE 1 END, length(s.raw_code) DESC))[1] AS sample_raw_code,
        (array_agg(s.source_status ORDER BY CASE WHEN s.source_status NOT IN ('', '-', '—', 'PERLU_PEMERIKSAAN_HR') THEN 0 ELSE 1 END, length(s.source_status) DESC))[1] AS sample_status,
        (array_agg(s.raw_payload ORDER BY CASE WHEN (s.raw_payload ->> 'ket') IS NOT NULL AND (s.raw_payload ->> 'ket') NOT IN ('', '-') THEN 0 ELSE 1 END))[1] AS sample_payload
      FROM _v18_stage_punches s
      WHERE s.group_nik IS NOT NULL AND s.group_nik <> ''
      GROUP BY s.group_nik, s.work_date, s.source_type
      ORDER BY s.work_date ASC, s.group_nik ASC
    LOOP
      IF v_min_date IS NULL OR v_grp.work_date < v_min_date THEN v_min_date := v_grp.work_date; END IF;
      IF v_max_date IS NULL OR v_grp.work_date > v_max_date THEN v_max_date := v_grp.work_date; END IF;

      v_has_emp := (v_grp.emp_id IS NOT NULL);
      v_display_nik := COALESCE(NULLIF(v_grp.emp_no, ''), NULLIF(v_grp.raw_nik, ''), v_grp.machine_pin);
      v_display_name := COALESCE(NULLIF(v_grp.emp_name, ''), NULLIF(v_grp.raw_name, ''), v_display_nik);
      v_nik_compact := public.att_norm_nik(v_display_nik);
      v_src_priority := COALESCE(array_position(v_prio_arr, v_grp.source_type), 9);

      SELECT EXISTS (
        SELECT 1 FROM public.staff_attendance_reviews r
        WHERE public.att_norm_nik(r.employee_no) = v_nik_compact
          AND r.work_date = v_grp.work_date
          AND r.is_confirmed = true
      ) INTO v_is_hr_confirmed;

      IF v_is_hr_confirmed THEN
        v_hr_locked_count := v_hr_locked_count + 1;
        v_hr_locked_items := v_hr_locked_items || jsonb_build_object(
          'employee_no', v_display_nik,
          'employee_name', v_display_name,
          'work_date', to_char(v_grp.work_date, 'YYYY-MM-DD'),
          'reason', 'Sudah disesuaikan manual HR'
        );
        CONTINUE;
      END IF;

      v_is_reholz := (
        v_grp.source_type = 'radin_xlsx'
        OR COALESCE(v_grp.emp_entity, '') ~* '(RADIN|REHOLZ|RML)'
        OR COALESCE(v_grp.emp_dept, '') ~* '(RADIN|REHOLZ)'
        OR COALESCE(v_grp.department, '') ~* '(RADIN|REHOLZ)'
        OR COALESCE(v_grp.home_base, '') ~* '(RADIN|REHOLZ)'
        OR COALESCE(v_grp.sample_payload ->> 'org', '') ~* '(RADIN|REHOLZ)'
        OR COALESCE(v_grp.sample_payload ->> 'branch', '') ~* '(RADIN|REHOLZ)'
      );

      v_folded := public.att_fold_and_merge_punches(
        '', '',
        COALESCE(v_grp.raw_cin, ''),
        COALESCE(v_grp.raw_cout, ''),
        v_grp.punch_arr,
        v_grp.source_type
      );
      v_inc_in := COALESCE(v_folded ->> 'check_in', '');
      v_inc_out := COALESCE(v_folded ->> 'check_out', '');

      v_eff_raw_code := COALESCE(NULLIF(v_grp.sample_raw_code, ''), 'M');
      v_eff_source_status := COALESCE(NULLIF(v_grp.sample_status, ''), v_eff_raw_code);

      IF public.att_is_auto_day_off(v_grp.sample_payload, v_eff_raw_code, v_eff_source_status, v_inc_in, v_inc_out) THEN
        v_eff_raw_code := 'OFF';
        v_eff_source_status := 'OFF';
      ELSIF v_is_reholz AND (
        v_grp.source_type IN ('radin_xlsx', 'laporan_absensi_sync')
        OR COALESCE(v_grp.sample_payload ->> 'timeOff', '') NOT IN ('', '-', '—')
        OR COALESCE(v_grp.sample_payload ->> 'attCode', v_grp.sample_payload ->> 'rawCode', '') NOT IN ('', '-', '—')
      ) THEN
        IF COALESCE(v_grp.sample_payload ->> 'timeOff', '') NOT IN ('', '-', '—') THEN
          v_eff_raw_code := public.att_normalize_reholz_code(v_grp.sample_payload ->> 'timeOff');
          v_eff_source_status := v_eff_raw_code;
        ELSIF COALESCE(v_grp.sample_payload ->> 'attCode', v_grp.sample_payload ->> 'rawCode', '') NOT IN ('', '-', '—') THEN
          v_eff_raw_code := public.att_normalize_reholz_code(COALESCE(v_grp.sample_payload ->> 'attCode', v_grp.sample_payload ->> 'rawCode', ''));
          v_eff_source_status := CASE WHEN v_eff_raw_code = 'H' AND (v_inc_in <> '' OR v_inc_out <> '') THEN 'M' ELSE v_eff_raw_code END;
        ELSIF v_eff_raw_code NOT IN ('', '-', '—') THEN
          v_eff_raw_code := COALESCE(NULLIF(public.att_normalize_reholz_code(v_eff_raw_code), ''), v_eff_raw_code);
          v_eff_source_status := CASE WHEN v_eff_raw_code = 'H' AND (v_inc_in <> '' OR v_inc_out <> '') THEN 'M' ELSE COALESCE(NULLIF(v_eff_source_status, ''), v_eff_raw_code) END;
        END IF;
      END IF;

      IF NOT v_has_emp THEN
        v_is_exc := true;
        v_exc_reason := 'NIK/PIN "' || v_display_nik || '" belum terdaftar di Employee Directory';
      ELSIF v_grp.emp_join_date IS NOT NULL AND v_grp.work_date < v_grp.emp_join_date THEN
        v_is_exc := true;
        v_exc_reason := 'Absensi sebelum Tgl Masuk (' || to_char(v_grp.emp_join_date, 'YYYY-MM-DD') || ')';
      ELSE
        v_is_exc := false;
        v_exc_reason := NULL;
      END IF;

      SELECT e.*
      INTO v_existing
      FROM public.attendance_raw_events e
      WHERE e.work_date = v_grp.work_date
        AND e.source_type = v_grp.source_type
        AND (
          public.att_norm_nik(e.employee_no) = v_nik_compact
          OR (public.att_norm_nik(v_grp.raw_nik) <> '' AND public.att_norm_nik(e.employee_no) = public.att_norm_nik(v_grp.raw_nik))
          OR (v_grp.emp_id IS NOT NULL AND e.employee_id = v_grp.emp_id)
        )
      ORDER BY CASE WHEN public.att_norm_nik(e.employee_no) = v_nik_compact THEN 0 ELSE 1 END,
               (CASE WHEN e.check_in <> '' THEN 1 ELSE 0 END + CASE WHEN e.check_out <> '' THEN 1 ELSE 0 END) DESC
      LIMIT 1;

      IF FOUND THEN
        v_merged_punches := public.att_fold_and_merge_punches(
          v_existing.check_in, v_existing.check_out,
          v_inc_in, v_inc_out,
          v_grp.punch_arr,
          v_grp.source_type
        );
        v_final_in := COALESCE(v_merged_punches ->> 'check_in', '');
        v_final_out := COALESCE(v_merged_punches ->> 'check_out', '');

        v_old_weak := upper(trim(coalesce(v_existing.source_status, ''))) IN ('', '-', '—', 'PERLU_PEMERIKSAAN_HR');
        v_inc_weak := upper(trim(coalesce(v_eff_source_status, ''))) IN ('', '-', '—', 'PERLU_PEMERIKSAAN_HR');

        IF NOT v_inc_weak THEN
          v_final_raw := COALESCE(NULLIF(v_eff_raw_code, ''), v_existing.raw_code);
          v_final_status := v_eff_source_status;
        ELSIF (v_final_in <> '' OR v_final_out <> '') AND v_old_weak THEN
          v_final_raw := CASE WHEN upper(trim(coalesce(v_eff_raw_code, ''))) NOT IN ('', '-', '—', 'PERLU_PEMERIKSAAN_HR') THEN v_eff_raw_code ELSE 'H' END;
          v_final_status := CASE WHEN v_final_raw = 'H' THEN 'M' ELSE v_final_raw END;
        ELSIF trim(coalesce(v_existing.source_status, '')) = '' THEN
          v_final_raw := v_eff_raw_code;
          v_final_status := v_eff_source_status;
        ELSE
          v_final_raw := v_existing.raw_code;
          v_final_status := v_existing.source_status;
        END IF;

        v_final_payload := COALESCE(v_existing.raw_payload, '{}'::jsonb) || COALESCE(v_grp.sample_payload, '{}'::jsonb);

        v_changed := (
          v_final_in IS DISTINCT FROM v_existing.check_in
          OR v_final_out IS DISTINCT FROM v_existing.check_out
          OR v_final_raw IS DISTINCT FROM v_existing.raw_code
          OR v_final_status IS DISTINCT FROM v_existing.source_status
          OR (v_existing.is_exception IS TRUE AND v_is_exc IS FALSE)
          OR (v_grp.emp_id IS NOT NULL AND v_existing.employee_id IS DISTINCT FROM v_grp.emp_id)
          OR public.att_norm_nik(v_existing.employee_no) IS DISTINCT FROM v_nik_compact
          OR upper(coalesce(v_grp.sample_payload ->> 'ket', '')) IS DISTINCT FROM upper(coalesce(v_existing.raw_payload ->> 'ket', ''))
        );

        IF NOT v_changed THEN
          v_duplicate_count := v_duplicate_count + 1;
        ELSE
          v_fp := v_nik_compact || '|' || to_char(v_grp.work_date, 'YYYY-MM-DD') || '|' || v_grp.source_type || '|' || v_final_in || '|' || v_final_out || '|' || v_final_raw;
          SELECT id INTO v_fp_conflict FROM public.attendance_raw_events WHERE fingerprint = v_fp AND id <> v_existing.id LIMIT 1;
          IF v_fp_conflict IS NOT NULL THEN
            v_fp := v_fp || '|' || v_existing.id;
          END IF;

          UPDATE public.attendance_raw_events
          SET
            batch_id = v_batch_id,
            source_priority = v_src_priority,
            employee_id = COALESCE(v_grp.emp_id, employee_id),
            employee_no = v_display_nik,
            employee_name = v_display_name,
            check_in = v_final_in,
            check_out = v_final_out,
            raw_code = COALESCE(v_final_raw, ''),
            source_status = COALESCE(v_final_status, ''),
            fingerprint = v_fp,
            is_exception = v_is_exc,
            exception_reason = v_exc_reason,
            raw_payload = v_final_payload
          WHERE id = v_existing.id;

          v_updated_count := v_updated_count + 1;

          IF v_is_exc THEN
            v_exc_items := v_exc_items || jsonb_build_object(
              'employee_no', v_display_nik,
              'employee_name', v_display_name,
              'work_date', to_char(v_grp.work_date, 'YYYY-MM-DD'),
              'reason', v_exc_reason
            );
          ELSIF v_final_in <> '' AND v_final_out <> '' THEN
            DELETE FROM public.staff_attendance_reviews
            WHERE public.att_norm_nik(employee_no) = v_nik_compact
              AND work_date = v_grp.work_date
              AND is_confirmed = false;
          END IF;
        END IF;
      ELSE
        v_target_id := 'ev-' || substr(md5(v_nik_compact || '|' || to_char(v_grp.work_date, 'YYYY-MM-DD') || '|' || v_grp.source_type), 1, 16);
        v_fp := v_nik_compact || '|' || to_char(v_grp.work_date, 'YYYY-MM-DD') || '|' || v_grp.source_type || '|' || v_inc_in || '|' || v_inc_out || '|' || COALESCE(v_eff_raw_code, '');
        SELECT id INTO v_fp_conflict FROM public.attendance_raw_events WHERE fingerprint = v_fp AND id <> v_target_id LIMIT 1;
        IF v_fp_conflict IS NOT NULL THEN
          v_fp := v_fp || '|' || v_target_id;
        END IF;

        INSERT INTO public.attendance_raw_events (
          id, batch_id, source_type, source_priority, employee_id, employee_no, employee_name,
          work_date, check_in, check_out, raw_code, source_status, fingerprint,
          is_exception, exception_reason, raw_payload
        )
        VALUES (
          v_target_id,
          v_batch_id,
          v_grp.source_type,
          v_src_priority,
          v_grp.emp_id,
          v_display_nik,
          v_display_name,
          v_grp.work_date,
          v_inc_in,
          v_inc_out,
          COALESCE(v_eff_raw_code, 'M'),
          COALESCE(v_eff_source_status, 'M'),
          v_fp,
          v_is_exc,
          v_exc_reason,
          COALESCE(v_grp.sample_payload, '{}'::jsonb)
        )
        ON CONFLICT (id) DO UPDATE SET
          batch_id = EXCLUDED.batch_id,
          source_priority = EXCLUDED.source_priority,
          employee_id = COALESCE(EXCLUDED.employee_id, public.attendance_raw_events.employee_id),
          employee_no = EXCLUDED.employee_no,
          employee_name = EXCLUDED.employee_name,
          check_in = EXCLUDED.check_in,
          check_out = EXCLUDED.check_out,
          raw_code = EXCLUDED.raw_code,
          source_status = EXCLUDED.source_status,
          fingerprint = EXCLUDED.fingerprint,
          is_exception = EXCLUDED.is_exception,
          exception_reason = EXCLUDED.exception_reason,
          raw_payload = public.attendance_raw_events.raw_payload || EXCLUDED.raw_payload;

        v_accepted_count := v_accepted_count + 1;

        IF v_is_exc THEN
          v_exc_items := v_exc_items || jsonb_build_object(
            'employee_no', v_display_nik,
            'employee_name', v_display_name,
            'work_date', to_char(v_grp.work_date, 'YYYY-MM-DD'),
            'reason', v_exc_reason
          );
        END IF;
      END IF;
    END LOOP;
  END IF;

  IF v_append_chunk THEN
    UPDATE public.attendance_upload_batches
    SET
      period_start = CASE WHEN v_min_date IS NULL THEN period_start WHEN period_start IS NULL THEN v_min_date ELSE least(period_start, v_min_date) END,
      period_end = CASE WHEN v_max_date IS NULL THEN period_end WHEN period_end IS NULL THEN v_max_date ELSE greatest(period_end, v_max_date) END,
      inserted_count = inserted_count + v_accepted_count + v_updated_count,
      duplicate_count = duplicate_count + v_duplicate_count,
      exception_count = exception_count + jsonb_array_length(v_exc_items),
      exceptions = COALESCE(exceptions, '[]'::jsonb) || v_exc_items,
      status = CASE WHEN (exception_count + jsonb_array_length(v_exc_items)) > 0 THEN 'partial_exceptions' ELSE 'completed' END
    WHERE id = v_batch_id;
  ELSE
    UPDATE public.attendance_upload_batches
    SET
      period_start = COALESCE(v_min_date, period_start),
      period_end = COALESCE(v_max_date, period_end),
      row_count = CASE WHEN row_count > 0 THEN row_count ELSE v_raw_row_count END,
      inserted_count = v_accepted_count + v_updated_count,
      duplicate_count = v_duplicate_count,
      exception_count = jsonb_array_length(v_exc_items),
      exceptions = v_exc_items,
      status = CASE WHEN jsonb_array_length(v_exc_items) > 0 THEN 'partial_exceptions' ELSE 'completed' END
    WHERE id = v_batch_id;
  END IF;

  SELECT row_to_json(b)::jsonb INTO v_batch_row
  FROM public.attendance_upload_batches b
  WHERE b.id = v_batch_id;

  RETURN jsonb_build_object(
    'ok', true,
    'batch_id', v_batch_id,
    'batch', COALESCE(v_batch_row, '{}'::jsonb),
    'acceptedCount', v_accepted_count,
    'updatedCount', v_updated_count,
    'continuedCount', v_updated_count,
    'duplicateCount', v_duplicate_count,
    'hrLockedSkippedCount', v_hr_locked_count,
    'hrLockedSkipped', v_hr_locked_items,
    'exceptionCount', jsonb_array_length(v_exc_items),
    'exceptions', v_exc_items
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Extreme-Optimized Staff Attendance Computed Engine RPC (v23):
--    - Precomputes cutoffs & per-employee schedules BEFORE CROSS JOIN date_series
--    - Eliminates LATERAL subqueries inside 5,000+ grid rows
--    - Splits OR join into indexed employee_id / att_norm_nik lookups
--    - Evaluates att_norm_time once per raw event row
--    - Distinct OFF (Sunday / Holiday / Auto Day Off) vs L (Diliburkan)
--    - Inlines OT & ekstra formulas (eliminates nested adj/blk subplans)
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
  v_ekstra_1st int := 6000;
  v_ekstra_2nd int := 8000;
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
  v_summaries jsonb := '[]'::jsonb;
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
  v_early_meal_cutoff := NULLIF(public.att_norm_time(COALESCE(NULLIF(v_att ->> 'earlyLeaveMealCutoffTime', ''), '15:00')), '');
  v_early_meal_cutoff := COALESCE(v_early_meal_cutoff, '15:00:00');
  v_early_meal_cutoff_sec := COALESCE(public.att_time_to_seconds(v_early_meal_cutoff), 54000);
  v_sat_meal_enabled := COALESCE((v_att ->> 'saturdayMealEnabled')::boolean, true);
  v_sat_meal_req_cutoff := COALESCE((v_att ->> 'saturdayMealRequireCutoff')::boolean, true);
  v_sat_meal_cutoff := NULLIF(public.att_norm_time(COALESCE(NULLIF(v_att ->> 'saturdayMealCutoffTime', ''), '15:00')), '');
  v_sat_meal_cutoff := COALESCE(v_sat_meal_cutoff, '15:00:00');
  v_sat_meal_cutoff_sec := COALESCE(public.att_time_to_seconds(v_sat_meal_cutoff), 54000);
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
  date_ctx AS (
    SELECT
      ds.*,
      COALESCE(cd.day_type, '') AS cal_day_type,
      (ds.is_sunday OR COALESCE(cd.day_type, '') = 'WEEKEND') AS is_weekend,
      (COALESCE(cd.day_type, '') IN ('HOLIDAY', 'CUTI_BERSAMA')) AS is_holiday
    FROM date_series ds
    LEFT JOIN cal_days cd ON cd.cal_date = ds.work_date
  ),
  meta_agg AS (
    SELECT jsonb_agg(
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
  leave_summary AS (
    SELECT DISTINCT ON (public.att_norm_nik(employee_no))
      public.att_norm_nik(employee_no) AS nik_key,
      remaining_leave
    FROM public.employee_leave_balances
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
      CASE
        WHEN sb.company_entity = 'REHOLZ' THEN '08:00'
        WHEN ms.m_nik IS NOT NULL THEN ms.wd_s
        WHEN ks.k_nik IS NOT NULL THEN ks.wd_s
        WHEN upper(sb.home_base) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)' OR upper(sb.position || ' ' || sb.address) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)' THEN v_sby_wd_s
        ELSE v_pasuruan_wd_s
      END AS wd_start,
      CASE
        WHEN sb.company_entity = 'REHOLZ' THEN '17:00'
        WHEN ms.m_nik IS NOT NULL THEN ms.wd_e
        WHEN ks.k_nik IS NOT NULL THEN ks.wd_e
        WHEN upper(sb.home_base) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)' OR upper(sb.position || ' ' || sb.address) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)' THEN v_sby_wd_e
        ELSE v_pasuruan_wd_e
      END AS wd_end,
      CASE
        WHEN sb.company_entity = 'REHOLZ' THEN '08:00'
        WHEN ms.m_nik IS NOT NULL THEN ms.sa_s
        WHEN ks.k_nik IS NOT NULL THEN ks.sa_s
        WHEN upper(sb.home_base) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)' OR upper(sb.position || ' ' || sb.address) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)' THEN v_sby_sa_s
        ELSE v_pasuruan_sa_s
      END AS sa_start,
      CASE
        WHEN sb.company_entity = 'REHOLZ' THEN '12:00'
        WHEN ms.m_nik IS NOT NULL THEN ms.sa_e
        WHEN ks.k_nik IS NOT NULL THEN ks.sa_e
        WHEN upper(sb.home_base) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)' OR upper(sb.position || ' ' || sb.address) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)' THEN v_sby_sa_e
        ELSE v_pasuruan_sa_e
      END AS sa_end,
      COALESCE(
        mex.ex_mode,
        CASE WHEN NOT v_meal_exc_managed AND v_exempt_reholz_sby AND sb.company_entity = 'REHOLZ' AND upper(sb.home_base) ~* '(SURABAYA|SBY)' THEN 'none' ELSE NULL END
      ) AS meal_ex_mode,
      COALESCE(mex.wd_amt, v_meal_amt) AS meal_ex_wd_amt,
      COALESCE(mex.sa_amt, v_sat_meal_amt) AS meal_ex_sa_amt,
      COALESCE(mex.inc_ekstra, false) AS meal_ex_inc_ekstra,
      COALESCE(
        mex.ex_reason,
        CASE WHEN NOT v_meal_exc_managed AND v_exempt_reholz_sby AND sb.company_entity = 'REHOLZ' AND upper(sb.home_base) ~* '(SURABAYA|SBY)' THEN 'Reholz Surabaya (Dikecualikan Uang Makan)' ELSE '' END
      ) AS meal_ex_reason,
      lb.remaining_leave
    FROM staff_base sb
    LEFT JOIN leave_summary lb ON lb.nik_key = sb.nik_key
    LEFT JOIN LATERAL (
      SELECT * FROM manual_sched_excs m
      WHERE (m.m_nik <> '' AND m.m_nik = sb.nik_key) OR (m.m_name <> '' AND m.m_name = sb.name_key)
      LIMIT 1
    ) ms ON true
    LEFT JOIN LATERAL (
      SELECT * FROM kiln_sched_excs k
      WHERE (k.k_nik <> '' AND k.k_nik = sb.nik_key) OR (k.k_name <> '' AND k.k_name = sb.name_key)
      LIMIT 1
    ) ks ON true
    LEFT JOIN LATERAL (
      SELECT * FROM meal_excs x
      WHERE (x.ex_nik <> '' AND x.ex_nik = sb.nik_key) OR (x.ex_name <> '' AND x.ex_name = sb.name_key)
      LIMIT 1
    ) mex ON true
  ),
  staff_emps AS (
    SELECT
      srs.*,
      COALESCE(public.att_time_to_seconds(srs.wd_start), 27000) AS wd_start_sec,
      COALESCE(public.att_time_to_seconds(srs.wd_end), 61200) AS wd_end_sec,
      COALESCE(public.att_time_to_seconds(srs.sa_start), 27000) AS sa_start_sec,
      COALESCE(public.att_time_to_seconds(srs.sa_end), 43200) AS sa_end_sec
    FROM staff_resolved_sched srs
  ),
  raw_ev_sanitized AS (
    SELECT
      COALESCE(se_id.nik_key, se_nik.nik_key, public.att_norm_nik(r.employee_no)) AS nik_key,
      r.work_date,
      r.source_type,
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
      ) AS row_is_reholz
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
  merged_ev AS (
    SELECT
      nik_key,
      work_date,
      COALESCE(min(NULLIF(s_in, '')) FILTER (WHERE s_in <> '' AND s_in < '12:00:00'), min(NULLIF(s_in, ''))) AS ev_in,
      max(NULLIF(s_out, '')) AS ev_out,
      bool_or(is_ket_ontime) AS reholz_ontime,
      (array_agg(source_type))[1] AS best_source_type,
      COALESCE((array_agg(NULLIF(eff_raw_code, '')) FILTER (WHERE NULLIF(eff_raw_code, '') IS NOT NULL))[1], '') AS best_raw_code,
      COALESCE((array_agg(NULLIF(eff_source_status, '')) FILTER (WHERE NULLIF(eff_source_status, '') IS NOT NULL))[1], '') AS best_source_status,
      bool_or(row_is_reholz) AS ev_is_reholz
    FROM (
      SELECT * FROM raw_ev_sanitized
      ORDER BY nik_key, work_date, CASE WHEN has_strong_status THEN 0 WHEN (s_in <> '' OR s_out <> '') THEN 1 ELSE 2 END, prio ASC
    ) s_ev
    GROUP BY nik_key, work_date
  ),
  reviews_map AS (
    SELECT
      public.att_norm_nik(employee_no) AS nik_key,
      work_date,
      final_code,
      public.att_norm_time(check_in_time) AS rev_in_norm,
      public.att_norm_time(check_out_time) AS rev_out_norm,
      COALESCE(is_confirmed, false) AS is_confirmed,
      COALESCE(reason, '') AS reason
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
  emp_day_grid AS (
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
      COALESCE(NULLIF(me.ev_in, ''), NULLIF(rv.rev_in_norm, ''), '') AS check_in,
      COALESCE(NULLIF(me.ev_out, ''), NULLIF(rv.rev_out_norm, ''), '') AS check_out,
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
  evaluated_days AS (
    SELECT
      g.*,
      (LEAST(86340, g.sched_start_sec + GREATEST(0, v_late_thr - 1) * 60) + 59) AS late_cutoff_sec,
      (LEAST(86340, g.sched_start_sec + GREATEST(0, v_meal_thr - 1) * 60) + 59) AS meal_cutoff_sec,
      (g.sched_end_sec - (v_early_thr * 60)) AS early_cutoff_sec,
      public.att_time_to_seconds(g.check_in) AS in_sec,
      public.att_time_to_seconds(g.check_out) AS out_sec,
      (g.check_in <> '') AS has_in,
      (g.check_out <> '') AS has_out,
      ((g.check_in <> '') <> (g.check_out <> '')) AS has_incomplete_pair,
      public.att_normalize_staff_code(COALESCE(NULLIF(g.ev_source_status, ''), g.ev_raw_code), g.is_reholz_day) AS raw_norm_code
    FROM emp_day_grid g
  ),
  day_results AS (
    SELECT
      e.*,
      (NOT e.is_pre_join AND NOT e.reholz_ontime AND e.has_in AND e.in_sec > e.late_cutoff_sec) AS is_late_rule,
      (NOT e.is_pre_join AND NOT e.reholz_ontime AND e.has_out AND (CASE WHEN v_early_thr = 0 THEN e.out_sec < e.sched_end_sec ELSE e.out_sec <= e.early_cutoff_sec END)) AS is_early_rule,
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
                WHEN (e.in_sec > e.late_cutoff_sec) AND (CASE WHEN v_early_thr = 0 THEN e.out_sec < e.sched_end_sec ELSE e.out_sec <= e.early_cutoff_sec END) THEN v_late_early_prio
                WHEN (e.in_sec > e.late_cutoff_sec) THEN 'T'
                WHEN (CASE WHEN v_early_thr = 0 THEN e.out_sec < e.sched_end_sec ELSE e.out_sec <= e.early_cutoff_sec END) THEN 'PA'
                ELSE 'H'
              END
            WHEN e.has_incomplete_pair AND v_meal_req_checkout AND NOT e.reholz_ontime THEN 'PERLU_PEMERIKSAAN_HR'
            WHEN e.has_in OR e.has_out THEN
              CASE
                WHEN e.is_off_day OR e.reholz_ontime THEN 'H'
                WHEN e.has_in AND (e.in_sec > e.late_cutoff_sec) THEN 'T'
                WHEN e.has_out AND (CASE WHEN v_early_thr = 0 THEN e.out_sec < e.sched_end_sec ELSE e.out_sec <= e.early_cutoff_sec END) THEN 'PA'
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
        WHEN d.is_pre_join OR d.in_sec IS NULL OR d.out_sec IS NULL THEN 0::numeric
        WHEN d.is_off_day THEN
          CASE
            WHEN (CASE WHEN d.out_sec < 21600 AND d.in_sec >= 21600 THEN d.out_sec + 86400 ELSE d.out_sec END) <= d.in_sec THEN 0::numeric
            ELSE round((((CASE WHEN d.out_sec < 21600 AND d.in_sec >= 21600 THEN d.out_sec + 86400 ELSE d.out_sec END) - d.in_sec) / 3600.0)::numeric, 2)
          END
        ELSE
          CASE
            WHEN (CASE WHEN d.out_sec < 21600 AND d.in_sec >= 21600 THEN d.out_sec + 86400 ELSE d.out_sec END) <= (CASE WHEN d.is_saturday THEN 61200 ELSE d.sched_end_sec END) THEN 0::numeric
            ELSE round((((CASE WHEN d.out_sec < 21600 AND d.in_sec >= 21600 THEN d.out_sec + 86400 ELSE d.out_sec END) - (CASE WHEN d.is_saturday THEN 61200 ELSE d.sched_end_sec END)) / 3600.0)::numeric, 2)
          END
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
        WHEN df.meal_ex_mode = 'none' OR NOT v_meal_enabled THEN false
        WHEN df.final_code IN ('S', 'I', 'A', 'CT', 'CI', 'PC', 'DS') THEN false
        WHEN (df.final_code IN ('L', 'OFF') AND NOT df.has_in AND NOT df.has_out) OR df.is_off_day THEN
          (v_hol_meal_enabled AND (CASE WHEN v_meal_req_checkout THEN (df.has_in AND df.has_out) ELSE (df.has_in OR df.has_out) END) AND (CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_hol_meal_amt END) > 0)
        WHEN df.final_code = 'H' AND v_meal_auto_manual AND NOT df.has_in AND NOT df.has_out THEN
          (CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_meal_amt END) > 0
        WHEN v_meal_req_checkout AND (NOT df.has_in OR NOT df.has_out) THEN false
        WHEN df.is_saturday THEN
          v_sat_meal_enabled
          AND ((NOT v_sat_meal_req_cutoff AND (df.has_in OR df.has_out OR (df.final_code = 'H' AND v_meal_auto_manual))) OR (df.out_sec IS NOT NULL AND df.out_sec >= v_sat_meal_cutoff_sec))
          AND (CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_sa_amt ELSE v_sat_meal_amt END) > 0
        WHEN v_early_meal_forfeit AND df.out_sec IS NOT NULL AND df.out_sec < v_early_meal_cutoff_sec THEN false
        WHEN df.has_in THEN (df.reholz_ontime OR df.in_sec <= df.meal_cutoff_sec) AND (CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_meal_amt END) > 0
        WHEN df.final_code = 'H' AND v_meal_auto_manual THEN (CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_meal_amt END) > 0
        ELSE false
      END AS meal_eligible,
      CASE
        WHEN df.is_pre_join THEN 0
        WHEN df.has_meal_ov THEN CASE WHEN df.ov_eligible THEN CASE WHEN df.is_saturday THEN CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_sa_amt ELSE v_sat_meal_amt END ELSE CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_meal_amt END END ELSE 0 END
        WHEN df.meal_ex_mode = 'none' OR NOT v_meal_enabled THEN 0
        WHEN df.final_code IN ('S', 'I', 'A', 'CT', 'CI', 'PC', 'DS') THEN 0
        WHEN (df.final_code IN ('L', 'OFF') AND NOT df.has_in AND NOT df.has_out) OR df.is_off_day THEN
          CASE WHEN v_hol_meal_enabled AND (CASE WHEN v_meal_req_checkout THEN (df.has_in AND df.has_out) ELSE (df.has_in OR df.has_out) END) THEN CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_hol_meal_amt END ELSE 0 END
        WHEN df.final_code = 'H' AND v_meal_auto_manual AND NOT df.has_in AND NOT df.has_out THEN
          CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_meal_amt END
        WHEN v_meal_req_checkout AND (NOT df.has_in OR NOT df.has_out) THEN 0
        WHEN df.is_saturday THEN
          CASE WHEN v_sat_meal_enabled AND ((NOT v_sat_meal_req_cutoff AND (df.has_in OR df.has_out OR (df.final_code = 'H' AND v_meal_auto_manual))) OR (df.out_sec IS NOT NULL AND df.out_sec >= v_sat_meal_cutoff_sec))
          THEN CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_sa_amt ELSE v_sat_meal_amt END ELSE 0 END
        WHEN v_early_meal_forfeit AND df.out_sec IS NOT NULL AND df.out_sec < v_early_meal_cutoff_sec THEN 0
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
          CASE WHEN df.out_sec IS NOT NULL AND df.out_sec >= v_sat_meal_cutoff_sec THEN 'Sabtu >= Cutoff' ELSE 'Hari Sabtu (Tidak dapat uang makan)' END
        WHEN v_early_meal_forfeit AND df.out_sec IS NOT NULL AND df.out_sec < v_early_meal_cutoff_sec THEN 'Pulang Awal (Uang Makan Hangus)'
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
        ELSE CASE
          WHEN (1 + floor((df.ot_hours - v_ekstra_min_h + 0.00001) / 2.0)::int) <= 0 THEN 0
          WHEN (1 + floor((df.ot_hours - v_ekstra_min_h + 0.00001) / 2.0)::int) = 1 THEN v_ekstra_1st
          WHEN (1 + floor((df.ot_hours - v_ekstra_min_h + 0.00001) / 2.0)::int) = 2 THEN v_ekstra_1st + v_ekstra_2nd
          ELSE v_ekstra_1st + v_ekstra_2nd + ((1 + floor((df.ot_hours - v_ekstra_min_h + 0.00001) / 2.0)::int) - 2) * v_ekstra_next
        END
      END AS ekstra_amount
    FROM day_final df
  ),
  day_with_meals_sorted AS (
    SELECT *
    FROM day_with_meals
    ORDER BY full_name ASC, employee_no ASC, work_date ASC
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
      json_agg(
        json_build_object(
          'work_date', dm.date_str,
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
      ) AS days_json
    FROM day_with_meals_sorted dm
    GROUP BY dm.employee_no, dm.full_name, dm.department, dm.position, dm.home_base, dm.company_entity
  ),
  emp_summaries AS (
    SELECT
      json_agg(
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
      )::jsonb AS s_json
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
-- 5. Standalone Direct Staff Meal Allowance & Ekstra Meal Report RPC (v23):
--    - Eliminates nested get_staff_attendance_computed_rpc call & JSONB loops
--    - Pre-filters exempted staff BEFORE generating the 7-day grid
--    - Preserves identical output shape with attCode='OFF' on off-days
-- ----------------------------------------------------------------------------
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
  v_ekstra_1st int := 6000;
  v_ekstra_2nd int := 8000;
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
  v_ekstra_1st := GREATEST(0, COALESCE((v_att ->> 'ekstraMealFirst2hAmount')::int, 6000));
  v_ekstra_2nd := GREATEST(0, COALESCE((v_att ->> 'ekstraMealSecond2hAmount')::int, 8000));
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
  date_ctx AS (
    SELECT
      ds.*,
      COALESCE(cd.day_type, '') AS cal_day_type,
      (ds.is_sunday OR COALESCE(cd.day_type, '') = 'WEEKEND') AS is_weekend,
      (COALESCE(cd.day_type, '') IN ('HOLIDAY', 'CUTI_BERSAMA')) AS is_holiday
    FROM date_series ds
    LEFT JOIN public.attendance_calendar_days cd ON cd.cal_date = ds.work_date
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
      COALESCE(x ->> 'reason', '') AS ex_reason,
      x AS raw_obj
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(v_att -> 'mealExceptions') = 'array' THEN v_att -> 'mealExceptions' ELSE '[]'::jsonb END
    ) AS x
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
      AND NOT (public.att_norm_nik(e.employee_no) = ANY(v_none_ex_niks))
      AND NOT (public.att_norm_name(e.full_name) = ANY(v_none_ex_names))
      AND NOT (
        NOT v_meal_exc_managed AND v_exempt_reholz_sby
        AND (upper(coalesce(e.company_entity, '') || ' ' || coalesce(e.department, '')) ~* '(REHOLZ|RADIN|RML)')
        AND (upper(coalesce(e.home_base, '')) ~* '(SURABAYA|SBY)')
      )
      AND (
        v_entity = 'ALL'
        OR (v_entity = 'REHOLZ' AND upper(coalesce(e.company_entity, '') || ' ' || coalesce(e.department, '')) ~* '(REHOLZ|RADIN|RML)')
        OR (v_entity = 'MITRA' AND upper(coalesce(e.company_entity, '') || ' ' || coalesce(e.department, '')) !~* '(REHOLZ|RADIN|RML)')
      )
  ),
  staff_sched AS (
    SELECT
      sb.*,
      CASE
        WHEN sb.company_entity = 'REHOLZ' THEN '08:00'
        WHEN ms.m_nik IS NOT NULL THEN ms.wd_s
        WHEN ks.k_nik IS NOT NULL THEN ks.wd_s
        WHEN upper(sb.home_base) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)' OR upper(sb.position || ' ' || sb.address) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)' THEN v_sby_wd_s
        ELSE v_pasuruan_wd_s
      END AS wd_start,
      CASE
        WHEN sb.company_entity = 'REHOLZ' THEN '17:00'
        WHEN ms.m_nik IS NOT NULL THEN ms.wd_e
        WHEN ks.k_nik IS NOT NULL THEN ks.wd_e
        WHEN upper(sb.home_base) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)' OR upper(sb.position || ' ' || sb.address) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)' THEN v_sby_wd_e
        ELSE v_pasuruan_wd_e
      END AS wd_end,
      CASE
        WHEN sb.company_entity = 'REHOLZ' THEN '08:00'
        WHEN ms.m_nik IS NOT NULL THEN ms.sa_s
        WHEN ks.k_nik IS NOT NULL THEN ks.sa_s
        WHEN upper(sb.home_base) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)' OR upper(sb.position || ' ' || sb.address) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)' THEN v_sby_sa_s
        ELSE v_pasuruan_sa_s
      END AS sa_start,
      CASE
        WHEN sb.company_entity = 'REHOLZ' THEN '12:00'
        WHEN ms.m_nik IS NOT NULL THEN ms.sa_e
        WHEN ks.k_nik IS NOT NULL THEN ks.sa_e
        WHEN upper(sb.home_base) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)' OR upper(sb.position || ' ' || sb.address) ~* '(SURABAYA|\bSBY\b|JAKARTA|\bJKT\b)' THEN v_sby_sa_e
        ELSE v_pasuruan_sa_e
      END AS sa_end,
      mex.raw_obj AS meal_ex_obj,
      mex.ex_mode AS meal_ex_mode,
      COALESCE(mex.wd_amt, v_meal_amt) AS meal_ex_wd_amt,
      COALESCE(mex.sa_amt, v_sat_amt) AS meal_ex_sa_amt,
      COALESCE(mex.inc_ekstra, false) AS meal_ex_inc_ekstra,
      COALESCE(mex.ex_reason, '') AS meal_ex_reason
    FROM eligible_staff_base sb
    LEFT JOIN LATERAL (
      SELECT * FROM manual_sched_excs m
      WHERE (m.m_nik <> '' AND m.m_nik = sb.nik_key) OR (m.m_name <> '' AND m.m_name = sb.name_key)
      LIMIT 1
    ) ms ON true
    LEFT JOIN LATERAL (
      SELECT * FROM kiln_sched_excs k
      WHERE (k.k_nik <> '' AND k.k_nik = sb.nik_key) OR (k.k_name <> '' AND k.k_name = sb.name_key)
      LIMIT 1
    ) ks ON true
    LEFT JOIN LATERAL (
      SELECT * FROM meal_excs x
      WHERE (x.ex_nik <> '' AND x.ex_nik = sb.nik_key) OR (x.ex_name <> '' AND x.ex_name = sb.name_key)
      LIMIT 1
    ) mex ON true
  ),
  staff_emps AS (
    SELECT
      ss.*,
      COALESCE(public.att_time_to_seconds(ss.wd_start), 27000) AS wd_start_sec,
      COALESCE(public.att_time_to_seconds(ss.wd_end), 61200) AS wd_end_sec,
      COALESCE(public.att_time_to_seconds(ss.sa_start), 27000) AS sa_start_sec,
      COALESCE(public.att_time_to_seconds(ss.sa_end), 43200) AS sa_end_sec
    FROM staff_sched ss
  ),
  raw_ev_sanitized AS (
    SELECT
      COALESCE(se_id.nik_key, se_nik.nik_key, public.att_norm_nik(r.employee_no)) AS nik_key,
      r.work_date,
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
      ) AS row_is_reholz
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
  merged_ev AS (
    SELECT
      nik_key,
      work_date,
      COALESCE(min(NULLIF(s_in, '')) FILTER (WHERE s_in <> '' AND s_in < '12:00:00'), min(NULLIF(s_in, ''))) AS ev_in,
      max(NULLIF(s_out, '')) AS ev_out,
      bool_or(is_ket_ontime) AS reholz_ontime,
      COALESCE((array_agg(NULLIF(eff_raw_code, '')) FILTER (WHERE NULLIF(eff_raw_code, '') IS NOT NULL))[1], '') AS best_raw_code,
      COALESCE((array_agg(NULLIF(eff_source_status, '')) FILTER (WHERE NULLIF(eff_source_status, '') IS NOT NULL))[1], '') AS best_source_status,
      bool_or(row_is_reholz) AS ev_is_reholz
    FROM (
      SELECT * FROM raw_ev_sanitized
      ORDER BY nik_key, work_date, CASE WHEN has_strong_status THEN 0 ELSE 1 END, prio ASC
    ) s_ev
    GROUP BY nik_key, work_date
  ),
  reviews_map AS (
    SELECT
      public.att_norm_nik(employee_no) AS nik_key,
      work_date,
      final_code,
      public.att_norm_time(check_in_time) AS rev_in_norm,
      public.att_norm_time(check_out_time) AS rev_out_norm,
      COALESCE(is_confirmed, false) AS is_confirmed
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
         LATERAL jsonb_array_elements(
           CASE WHEN jsonb_typeof(lb.diambil_dates) = 'array' THEN lb.diambil_dates ELSE '[]'::jsonb END
         ) AS d
    WHERE upper(coalesce(CASE WHEN jsonb_typeof(d) = 'object' THEN d ->> 'source' ELSE 'CT' END, 'CT')) <> 'PC'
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
  grid AS (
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

      COALESCE(NULLIF(me.ev_in, ''), NULLIF(rv.rev_in_norm, ''), '') AS check_in,
      COALESCE(NULLIF(me.ev_out, ''), NULLIF(rv.rev_out_norm, ''), '') AS check_out,
      (me.nik_key IS NOT NULL) AS has_ev,
      ((se.company_entity = 'REHOLZ' OR COALESCE(me.ev_is_reholz, false)) AND COALESCE(me.reholz_ontime, false)) AS reholz_ontime,
      (se.company_entity = 'REHOLZ' OR COALESCE(me.ev_is_reholz, false)) AS is_reholz_day,
      public.att_normalize_staff_code(COALESCE(NULLIF(me.best_source_status, ''), NULLIF(me.best_raw_code, ''), ''), (se.company_entity = 'REHOLZ' OR COALESCE(me.ev_is_reholz, false))) AS raw_norm_code,

      (pct.ct_date IS NOT NULL) AS has_planned_ct,
      rv.final_code AS rev_final_code,
      COALESCE(rv.is_confirmed, false) AS rev_is_confirmed,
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
  eval AS (
    SELECT
      g.*,
      (LEAST(86340, g.sched_start_sec + GREATEST(0, v_late_thr - 1) * 60) + 59) AS late_cutoff_sec,
      (LEAST(86340, g.sched_start_sec + GREATEST(0, v_meal_thr - 1) * 60) + 59) AS meal_cutoff_sec,
      (g.sched_end_sec - (v_early_thr * 60)) AS early_cutoff_sec,
      public.att_time_to_seconds(g.check_in) AS in_sec,
      public.att_time_to_seconds(g.check_out) AS out_sec,
      (g.check_in <> '') AS has_in,
      (g.check_out <> '') AS has_out,
      ((g.check_in <> '') <> (g.check_out <> '')) AS has_incomplete_pair
    FROM grid g
  ),
  coded AS (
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
                WHEN (e.in_sec > e.late_cutoff_sec) AND (CASE WHEN v_early_thr = 0 THEN e.out_sec < e.sched_end_sec ELSE e.out_sec <= e.early_cutoff_sec END) THEN v_late_early_prio
                WHEN (e.in_sec > e.late_cutoff_sec) THEN 'T'
                WHEN (CASE WHEN v_early_thr = 0 THEN e.out_sec < e.sched_end_sec ELSE e.out_sec <= e.early_cutoff_sec END) THEN 'PA'
                ELSE 'H'
              END
            WHEN e.has_incomplete_pair AND v_meal_req_checkout AND NOT e.reholz_ontime THEN 'PERLU_PEMERIKSAAN_HR'
            WHEN e.has_in OR e.has_out THEN
              CASE
                WHEN e.is_off_day OR e.reholz_ontime THEN 'H'
                WHEN e.has_in AND (e.in_sec > e.late_cutoff_sec) THEN 'T'
                WHEN e.has_out AND (CASE WHEN v_early_thr = 0 THEN e.out_sec < e.sched_end_sec ELSE e.out_sec <= e.early_cutoff_sec END) THEN 'PA'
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
        WHEN e.is_pre_join OR e.in_sec IS NULL OR e.out_sec IS NULL THEN 0::numeric
        WHEN e.is_off_day THEN
          CASE
            WHEN (CASE WHEN e.out_sec < 21600 AND e.in_sec >= 21600 THEN e.out_sec + 86400 ELSE e.out_sec END) <= e.in_sec THEN 0::numeric
            ELSE round((((CASE WHEN e.out_sec < 21600 AND e.in_sec >= 21600 THEN e.out_sec + 86400 ELSE e.out_sec END) - e.in_sec) / 3600.0)::numeric, 2)
          END
        ELSE
          CASE
            WHEN (CASE WHEN e.out_sec < 21600 AND e.in_sec >= 21600 THEN e.out_sec + 86400 ELSE e.out_sec END) <= (CASE WHEN e.is_saturday THEN 61200 ELSE e.sched_end_sec END) THEN 0::numeric
            ELSE round((((CASE WHEN e.out_sec < 21600 AND e.in_sec >= 21600 THEN e.out_sec + 86400 ELSE e.out_sec END) - (CASE WHEN e.is_saturday THEN 61200 ELSE e.sched_end_sec END)) / 3600.0)::numeric, 2)
          END
      END AS ot_hours
    FROM eval e
  ),
  computed_days AS (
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
          AND ((NOT v_sat_meal_req_cutoff AND (c.has_in OR c.has_out OR (c.final_code = 'H' AND v_meal_auto_manual))) OR (c.out_sec IS NOT NULL AND c.out_sec >= v_sat_meal_cutoff_sec))
          AND (CASE WHEN c.meal_ex_mode = 'custom_amount' THEN c.meal_ex_sa_amt ELSE v_sat_amt END) > 0
        WHEN v_early_meal_forfeit AND c.out_sec IS NOT NULL AND c.out_sec < v_early_meal_cutoff_sec THEN false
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
          CASE WHEN v_sat_meal_enabled AND ((NOT v_sat_meal_req_cutoff AND (c.has_in OR c.has_out OR (c.final_code = 'H' AND v_meal_auto_manual))) OR (c.out_sec IS NOT NULL AND c.out_sec >= v_sat_meal_cutoff_sec))
          THEN CASE WHEN c.meal_ex_mode = 'custom_amount' THEN c.meal_ex_sa_amt ELSE v_sat_amt END ELSE 0 END
        WHEN v_early_meal_forfeit AND c.out_sec IS NOT NULL AND c.out_sec < v_early_meal_cutoff_sec THEN 0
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
          ELSE v_ekstra_1st + v_ekstra_2nd + ((1 + floor((c.ot_hours - v_ekstra_min_h + 0.00001) / 2.0)::int) - 2) * v_ekstra_next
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
          CASE WHEN c.out_sec IS NOT NULL AND c.out_sec >= v_sat_meal_cutoff_sec THEN 'Sabtu >= Cutoff' ELSE 'Hari Sabtu (Tidak dapat uang makan)' END
        WHEN v_early_meal_forfeit AND c.out_sec IS NOT NULL AND c.out_sec < v_early_meal_cutoff_sec THEN 'Pulang Awal (Uang Makan Hangus)'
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
  per_emp AS (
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
        json_build_object(
          'work_date', cd.date_str,
          'dayShort', cd.day_short,
          'dayNum', cd.day_num,
          'dow', cd.dow,
          'isOffDay', cd.is_off_day,
          'check_in', cd.check_in,
          'check_out', cd.check_out,
          'scheduleStart', cd.sched_start,
          'scheduleEnd', cd.sched_end,
          'attCode', CASE WHEN cd.final_code = 'PERLU_PEMERIKSAAN_HR' THEN '' WHEN cd.final_code <> '' THEN cd.final_code WHEN cd.is_off_day THEN 'OFF' ELSE '' END,
          'eligible', cd.eligible,
          'amount', cd.amount,
          'overtimeHours', cd.ot_hours,
          'ekstraMealAmount', cd.ekstra_amount,
          'combinedAmount', cd.amount + cd.ekstra_amount,
          'overridden', cd.has_meal_ov,
          'reason', cd.meal_reason
        )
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
          json_build_object(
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
          )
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

-- ----------------------------------------------------------------------------
-- 6. Optimize Dashboard Bundle RPC: Split OR join & Day Off awareness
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
      COALESCE(st_id.nik_key, st_nik.nik_key, public.att_norm_nik(r.employee_no)) AS nik_key,
      COALESCE(array_position(v_prio_arr, r.source_type), r.source_priority, 9) AS prio,
      NULLIF(public.att_norm_time(r.check_in), '') AS s_in,
      NULLIF(public.att_norm_time(r.check_out), '') AS s_out,
      CASE
        WHEN public.att_is_auto_day_off(r.raw_payload, r.raw_code, r.source_status, r.check_in, r.check_out) THEN 'OFF'
        ELSE upper(trim(COALESCE(r.source_status, r.raw_code, '')))
      END AS raw_status,
      public.att_is_reholz_ket_ontime(r.raw_payload) AS is_ket_ontime
    FROM public.attendance_raw_events r
    LEFT JOIN staff_today st_id ON r.employee_id IS NOT NULL AND st_id.id = r.employee_id
    LEFT JOIN staff_today st_nik ON (r.employee_id IS NULL OR st_id.id IS NULL) AND st_nik.nik_key = public.att_norm_nik(r.employee_no)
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
          'S', 'I', 'A', 'CT', 'CI', 'PC', 'L', 'O', 'OFF', 'LIBUR', 'DAYOFF', 'DAY OFF',
          'DS', 'SDR', 'ITB', 'BPJS',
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

-- ----------------------------------------------------------------------------
-- 7. Domain-Scoped Ops Bundle RPC (v23):
--    - Adds fast 'settings' domain (<15ms, ~10KB) so Staff RPC views skip 2.3MB download
--    - Strips bulky nested raw_payload keys (sourceRows, _source) from rawEvents
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_ops_domain_bundle(
  p_domain text DEFAULT 'all',
  p_days_back integer DEFAULT 120
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_allowed boolean := false;
  v_domain text := lower(COALESCE(TRIM(p_domain), 'all'));
  v_cutoff date := CURRENT_DATE - GREATEST(COALESCE(p_days_back, 120), 7);
  v_settings jsonb := '[]'::jsonb;
  v_res jsonb := '{}'::jsonb;
BEGIN
  SELECT public.is_portal_admin() INTO v_allowed;
  IF NOT COALESCE(v_allowed, false) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('key', key, 'value', value)), '[]'::jsonb)
  INTO v_settings
  FROM public.portal_settings
  WHERE key IN (
    'hrga_ops_settings_v1',
    'hrga_driver_adjustments_v1',
    'hrga_atk_departments_v1',
    'hrga_atk_purchase_plan_manual_v1',
    'hrga_atk_pr_drafts_v1',
    'hrga_atk_stock_drafts_v1',
    'hrga_atk_material_meta_v1',
    'hrms_connector_config_v1'
  );

  v_res := jsonb_build_object('settingsRows', v_settings);

  IF v_domain = 'settings' THEN
    RETURN v_res;
  END IF;

  IF v_domain IN ('all', 'attendance', 'driver') THEN
    v_res := v_res
      || jsonb_build_object(
        'calendarDays', COALESCE((SELECT jsonb_agg(to_jsonb(t.*) ORDER BY t.cal_date ASC) FROM public.attendance_calendar_days t), '[]'::jsonb),
        'rawEvents', COALESCE((
          SELECT jsonb_agg(
            (to_jsonb(t.*) - 'raw_payload')
            || jsonb_build_object('raw_payload', COALESCE(t.raw_payload, '{}'::jsonb) - 'sourceRows' - '_source')
            ORDER BY t.work_date DESC
          )
          FROM (
            SELECT * FROM public.attendance_raw_events
            WHERE work_date >= v_cutoff
            ORDER BY work_date DESC
            LIMIT 2500
          ) t
        ), '[]'::jsonb)
      );
  END IF;

  IF v_domain IN ('all', 'attendance') THEN
    v_res := v_res
      || jsonb_build_object(
        'uploadBatches', COALESCE((SELECT jsonb_agg(to_jsonb(t.*) ORDER BY t.created_at DESC) FROM (SELECT * FROM public.attendance_upload_batches ORDER BY created_at DESC LIMIT 30) t), '[]'::jsonb),
        'staffReviews', COALESCE((SELECT jsonb_agg(to_jsonb(t.*)) FROM public.staff_attendance_reviews t WHERE work_date >= v_cutoff), '[]'::jsonb),
        'conditionalHolidays', COALESCE((SELECT jsonb_agg(to_jsonb(t.*)) FROM public.staff_conditional_holidays t), '[]'::jsonb),
        'cutiBalances', COALESCE((SELECT jsonb_agg(to_jsonb(t.*) ORDER BY t.employee_name ASC) FROM public.employee_leave_balances t), '[]'::jsonb),
        'staffMealOverrides', COALESCE((SELECT jsonb_agg(to_jsonb(t.*)) FROM public.staff_meal_overrides t WHERE work_date >= v_cutoff), '[]'::jsonb)
      );
  END IF;

  IF v_domain IN ('all', 'driver', 'vehicle') THEN
    v_res := v_res
      || jsonb_build_object(
        'driverSchedules', COALESCE((SELECT jsonb_agg(to_jsonb(t.*) ORDER BY t.work_date DESC) FROM (SELECT * FROM public.driver_daily_schedules WHERE work_date >= v_cutoff ORDER BY work_date DESC LIMIT 2500) t), '[]'::jsonb),
        'driverReconciliations', COALESCE((SELECT jsonb_agg(to_jsonb(t.*)) FROM public.driver_attendance_reconciliations t WHERE work_date >= v_cutoff), '[]'::jsonb)
      );
  END IF;

  IF v_domain IN ('all', 'stationery') THEN
    v_res := v_res
      || jsonb_build_object(
        'stationeryItems', COALESCE((SELECT jsonb_agg(to_jsonb(t.*) ORDER BY t.item_name ASC) FROM public.stationery_items t), '[]'::jsonb),
        'stationeryMovements', COALESCE((SELECT jsonb_agg(to_jsonb(t.*) ORDER BY t.tx_date DESC, t.created_at DESC) FROM (SELECT * FROM public.stationery_movements ORDER BY tx_date DESC, created_at DESC LIMIT 5000) t), '[]'::jsonb)
      );
  END IF;

  RETURN v_res;
END;
$$;

REVOKE ALL ON FUNCTION public.att_norm_time(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.att_norm_time(text) TO authenticated;
REVOKE ALL ON FUNCTION public.att_time_to_seconds(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.att_time_to_seconds(text) TO authenticated;
REVOKE ALL ON FUNCTION public.att_normalize_reholz_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.att_normalize_reholz_code(text) TO authenticated;
REVOKE ALL ON FUNCTION public.att_normalize_staff_code(text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.att_normalize_staff_code(text, boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.att_is_auto_day_off(jsonb, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.att_is_auto_day_off(jsonb, text, text, text, text) TO authenticated;

GRANT EXECUTE ON FUNCTION public.ingest_attendance_batch_rpc(jsonb, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_staff_attendance_computed_rpc(date, date, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_staff_meal_report_rpc(date, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_workspace_dashboard_bundle(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_ops_domain_bundle(text, integer) TO authenticated;

ANALYZE public.attendance_raw_events;
ANALYZE public.staff_attendance_reviews;
ANALYZE public.staff_meal_overrides;
ANALYZE public.staff_conditional_holidays;
ANALYZE public.employee_leave_balances;
ANALYZE public.employees;
ANALYZE public.portal_settings;

NOTIFY pgrst, 'reload schema';
