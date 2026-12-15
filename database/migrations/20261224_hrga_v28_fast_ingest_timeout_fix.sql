-- ============================================================================
-- HR&GA Workspace v28 — Fast Set-Based Ingest & Planner Barrier Fix
-- Fixes >125s HTTP 524 / 57014 statement_timeout regression in
-- public.ingest_attendance_batch_rpc while preserving 100% of v27
-- diff/update resolution, HR-confirmed lock protection & v26 safeupdate fixes
-- (Zero Table Schema Alterations, Zero Credentials, Security Definer RBAC)
-- ============================================================================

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
  v_has_more_chunks boolean := COALESCE((p_batch ->> 'has_more_chunks')::boolean, false);
  v_client_recon jsonb := CASE WHEN jsonb_typeof(p_batch -> 'reconciliation') = 'object' THEN p_batch -> 'reconciliation' ELSE '{}'::jsonb END;
  v_settings jsonb := '{}'::jsonb;
  v_prio_arr text[] := ARRAY['laporan_absensi_sync', 'mitra_transaksi', 'mitra_presensi', 'radin_xlsx'];

  v_received_count int := 0;
  v_valid_count int := 0;
  v_rejected_count int := 0;
  v_legend_skipped_count int := 0;
  v_grouped_count int := 0;
  v_accepted_count int := 0;
  v_updated_count int := 0;
  v_duplicate_count int := 0;
  v_hr_locked_count int := 0;
  v_rejected_items jsonb := '[]'::jsonb;
  v_exc_items jsonb := '[]'::jsonb;
  v_hr_locked_items jsonb := '[]'::jsonb;
  v_min_date date := NULL;
  v_max_date date := NULL;
  v_raw_row_count int := 0;

  v_prev_recon jsonb := '{}'::jsonb;
  v_cum_received int := 0;
  v_cum_valid int := 0;
  v_cum_rejected int := 0;
  v_cum_legend int := 0;
  v_cum_grouped int := 0;
  v_cum_accepted int := 0;
  v_cum_updated int := 0;
  v_cum_hr_locked int := 0;
  v_cum_exc_count int := 0;
  v_cum_rejected_items jsonb := '[]'::jsonb;
  v_merged_recon jsonb := '{}'::jsonb;
  v_final_batch_status text;
  v_batch_row jsonb;
BEGIN
  SELECT public.is_portal_admin() INTO v_allowed;
  IF NOT COALESCE(v_allowed, false) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  SET LOCAL work_mem = '32MB';
  SET LOCAL statement_timeout = '30s';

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
  v_received_count := CASE
    WHEN jsonb_typeof(p_punches) = 'array' THEN jsonb_array_length(p_punches)
    ELSE 0
  END;
  v_raw_row_count := CASE
    WHEN (p_batch ->> 'row_count') IS NOT NULL THEN GREATEST(0, (p_batch ->> 'row_count')::int)
    ELSE v_received_count
  END;

  IF NOT v_append_chunk THEN
    INSERT INTO public.attendance_upload_batches (
      id, file_hash, source_type, filename, period_start, period_end,
      status, row_count, inserted_count, duplicate_count, exception_count,
      exceptions, reconciliation, error_message, uploaded_by_name, created_at
    )
    VALUES (
      v_batch_id,
      COALESCE(p_batch ->> 'file_hash', ''),
      v_src_default,
      COALESCE(NULLIF(trim(p_batch ->> 'filename'), ''), 'upload.xlsx'),
      public.att_parse_iso_date_safe(p_batch ->> 'period_start'),
      public.att_parse_iso_date_safe(p_batch ->> 'period_end'),
      'processing',
      v_raw_row_count,
      0, 0, 0,
      '[]'::jsonb,
      v_client_recon,
      NULL,
      COALESCE(p_batch ->> 'uploaded_by_name', ''),
      COALESCE(NULLIF(trim(COALESCE(p_batch ->> 'created_at', '')), '')::timestamptz, now())
    )
    ON CONFLICT (id) DO UPDATE SET
      status = 'processing',
      error_message = NULL;
  ELSE
    SELECT COALESCE(reconciliation, '{}'::jsonb)
    INTO v_prev_recon
    FROM public.attendance_upload_batches
    WHERE id = v_batch_id;
  END IF;

  IF v_received_count > 0 THEN
    CREATE TEMP TABLE IF NOT EXISTS _v20_raw_punches (
      ord int,
      excel_row int,
      sheet_name text,
      raw_nik text,
      machine_pin text,
      raw_name text,
      source_type text,
      raw_date text,
      work_date date,
      raw_punch_time text,
      punch_time text,
      punch_time_ok boolean,
      direction text,
      raw_cin text,
      check_in text,
      cin_ok boolean,
      raw_cout text,
      check_out text,
      cout_ok boolean,
      raw_code text,
      source_status text,
      department text,
      home_base text,
      raw_payload jsonb,
      is_legend boolean,
      reject_reason text
    ) ON COMMIT DROP;
    TRUNCATE TABLE _v20_raw_punches;

    WITH parsed_raw AS (
      SELECT
        el.ord::int AS ord,
        CASE WHEN (el.x ->> 'excel_row') ~ '^\d+$' THEN (el.x ->> 'excel_row')::int ELSE el.ord::int END AS excel_row,
        COALESCE(NULLIF(trim(el.x ->> 'sheet_name'), ''), '') AS sheet_name,
        trim(COALESCE(NULLIF(el.x ->> 'employee_no', ''), el.x ->> 'machine_pin', '')) AS raw_nik,
        trim(COALESCE(el.x ->> 'machine_pin', '')) AS machine_pin,
        trim(COALESCE(el.x ->> 'employee_name', '')) AS raw_name,
        COALESCE(NULLIF(trim(el.x ->> 'source_type'), ''), v_src_default) AS source_type,
        trim(COALESCE(el.x ->> 'work_date', '')) AS raw_date,
        public.att_parse_iso_date_safe(el.x ->> 'work_date') AS work_date,
        trim(COALESCE(el.x ->> 'punch_time', '')) AS raw_punch_time,
        public.att_norm_time(el.x ->> 'punch_time') AS punch_time,
        public.att_is_valid_time_input(el.x ->> 'punch_time') AS punch_time_ok,
        upper(trim(COALESCE(el.x ->> 'direction', ''))) AS direction,
        trim(COALESCE(el.x ->> 'check_in', '')) AS raw_cin,
        public.att_norm_time(el.x ->> 'check_in') AS check_in,
        public.att_is_valid_time_input(el.x ->> 'check_in') AS cin_ok,
        trim(COALESCE(el.x ->> 'check_out', '')) AS raw_cout,
        public.att_norm_time(el.x ->> 'check_out') AS check_out,
        public.att_is_valid_time_input(el.x ->> 'check_out') AS cout_ok,
        trim(COALESCE(el.x ->> 'raw_code', '')) AS raw_code,
        trim(COALESCE(el.x ->> 'source_status', '')) AS source_status,
        trim(COALESCE(el.x ->> 'department', '')) AS department,
        trim(COALESCE(el.x ->> 'home_base', '')) AS home_base,
        CASE WHEN jsonb_typeof(el.x -> 'raw_payload') = 'object' THEN (el.x -> 'raw_payload') - 'sourceRows' - '_source' ELSE '{}'::jsonb END AS raw_payload
      FROM jsonb_array_elements(p_punches) WITH ORDINALITY AS el(x, ord)
    )
    INSERT INTO _v20_raw_punches (
      ord, excel_row, sheet_name, raw_nik, machine_pin, raw_name, source_type,
      raw_date, work_date, raw_punch_time, punch_time, punch_time_ok, direction,
      raw_cin, check_in, cin_ok, raw_cout, check_out, cout_ok,
      raw_code, source_status, department, home_base, raw_payload,
      is_legend, reject_reason
    )
    SELECT
      pr.ord, pr.excel_row, pr.sheet_name, pr.raw_nik, pr.machine_pin, pr.raw_name, pr.source_type,
      pr.raw_date, pr.work_date, pr.raw_punch_time, pr.punch_time, pr.punch_time_ok, pr.direction,
      pr.raw_cin, pr.check_in, pr.cin_ok, pr.raw_cout, pr.check_out, pr.cout_ok,
      pr.raw_code, pr.source_status, pr.department, pr.home_base, pr.raw_payload,
      (
        pr.raw_nik ~* '^(uang\s+makan|pulsa\s+per\s+hari|transport\s+per\s+hari|tarif\s+piket)'
        OR pr.raw_name ~* '^(uang\s+makan|pulsa\s+per\s+hari|transport\s+per\s+hari|tarif\s+piket)'
      ) AS is_legend,
      CASE
        WHEN pr.raw_nik ~* '^(uang\s+makan|pulsa\s+per\s+hari|transport\s+per\s+hari|tarif\s+piket)'
          OR pr.raw_name ~* '^(uang\s+makan|pulsa\s+per\s+hari|transport\s+per\s+hari|tarif\s+piket)'
          THEN 'Baris legenda tarif dilewati'
        WHEN pr.raw_nik = '' AND pr.machine_pin = '' AND pr.raw_name = ''
          THEN 'Identitas karyawan kosong (NIK/PIN/Nama)'
        WHEN pr.work_date IS NULL
          THEN 'Format tanggal tidak valid: "' || pr.raw_date || '"'
        WHEN pr.work_date < DATE '2000-01-01' OR pr.work_date > (CURRENT_DATE + interval '366 days')::date
          THEN 'Tanggal di luar rentang yang diizinkan: ' || to_char(pr.work_date, 'YYYY-MM-DD')
        WHEN NOT (pr.punch_time_ok AND pr.cin_ok AND pr.cout_ok)
          THEN 'Format jam tidak valid'
        ELSE NULL
      END AS reject_reason
    FROM parsed_raw pr;

    SELECT
      count(*) FILTER (WHERE is_legend),
      count(*) FILTER (WHERE NOT is_legend AND reject_reason IS NOT NULL),
      count(*) FILTER (WHERE reject_reason IS NULL),
      COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'sheet_name', r.sheet_name,
            'excel_row', r.excel_row,
            'employee_no', r.raw_nik,
            'employee_name', r.raw_name,
            'work_date', r.raw_date,
            'reason', r.reject_reason
          )
          ORDER BY r.ord
        ) FILTER (WHERE NOT r.is_legend AND r.reject_reason IS NOT NULL),
        '[]'::jsonb
      )
    INTO v_legend_skipped_count, v_rejected_count, v_valid_count, v_rejected_items
    FROM _v20_raw_punches r;

    CREATE TEMP TABLE IF NOT EXISTS _v20_stage_punches (
      ord int,
      excel_row int,
      sheet_name text,
      group_nik text,
      raw_nik text,
      machine_pin text,
      raw_name text,
      source_type text,
      raw_date text,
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
    TRUNCATE TABLE _v20_stage_punches;

    INSERT INTO _v20_stage_punches (
      ord, excel_row, sheet_name, raw_nik, machine_pin, raw_name, source_type,
      raw_date, work_date, punch_time, direction, check_in, check_out,
      raw_code, source_status, department, home_base, raw_payload
    )
    SELECT
      ord, excel_row, sheet_name, raw_nik, machine_pin, raw_name, source_type,
      raw_date, work_date, punch_time, direction, check_in, check_out,
      raw_code, source_status, department, home_base, raw_payload
    FROM _v20_raw_punches
    WHERE reject_reason IS NULL;

    ANALYZE _v20_stage_punches;

    -- Resolve identity once per distinct (raw_nik, raw_name, source_type)
    WITH distinct_ids AS MATERIALIZED (
      SELECT DISTINCT raw_nik, raw_name, source_type
      FROM _v20_stage_punches
    ),
    resolved AS MATERIALIZED (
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
    UPDATE _v20_stage_punches s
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

    ANALYZE _v20_stage_punches;

    -- Bulk set-based grouping, HR-lock detection, punch folding & exception flagging
    CREATE TEMP TABLE IF NOT EXISTS _v25_grouped (
      group_nik text,
      work_date date,
      source_type text,
      emp_id uuid,
      emp_no text,
      emp_name text,
      emp_dept text,
      emp_home_base text,
      emp_entity text,
      emp_join_date date,
      raw_nik text,
      raw_nik_compact text,
      machine_pin text,
      raw_name text,
      department text,
      home_base text,
      display_nik text,
      display_name text,
      nik_compact text,
      src_priority int,
      punch_arr jsonb,
      source_rows jsonb,
      inc_in text,
      inc_out text,
      eff_raw_code text,
      eff_source_status text,
      sample_payload jsonb,
      is_reholz boolean,
      is_hr_confirmed boolean,
      is_exc boolean,
      exc_reason text
    ) ON COMMIT DROP;
    TRUNCATE TABLE _v25_grouped;

    WITH stage_dates AS MATERIALIZED (
      SELECT DISTINCT work_date
      FROM _v20_stage_punches
      WHERE work_date IS NOT NULL
    ),
    confirmed_reviews AS MATERIALIZED (
      SELECT DISTINCT
        r.work_date,
        public.att_norm_nik(r.employee_no) AS rev_nik
      FROM public.staff_attendance_reviews r
      JOIN stage_dates sd ON sd.work_date = r.work_date
      WHERE r.is_confirmed = true
    ),
    raw_grouped AS MATERIALIZED (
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
          ORDER BY s.ord
        ) FILTER (WHERE s.punch_time <> '') AS punch_arr,
        jsonb_agg(
          jsonb_build_object(
            'sheet', s.sheet_name,
            'row', s.excel_row,
            'raw_nik', s.raw_nik,
            'raw_name', s.raw_name,
            'raw_date', s.raw_date,
            'punch_time', s.punch_time,
            'direction', s.direction,
            'check_in', s.check_in,
            'check_out', s.check_out,
            'raw_code', s.raw_code,
            'source_status', s.source_status
          )
          ORDER BY s.ord
        ) AS source_rows,
        min(NULLIF(s.check_in, '')) AS raw_cin,
        max(NULLIF(s.check_out, '')) AS raw_cout,
        (array_agg(
          s.raw_code
          ORDER BY
            CASE WHEN s.raw_code IN ('', '-', '—', 'Invalid', 'Mengulang') THEN 1 ELSE 0 END,
            CASE WHEN s.raw_code IN ('C/Masuk', 'C/Keluar') THEN 1 ELSE 0 END,
            length(s.raw_code) DESC,
            s.ord
        ))[1] AS sample_raw_code,
        (array_agg(s.source_status ORDER BY CASE WHEN s.source_status NOT IN ('', '-', '—', 'PERLU_PEMERIKSAAN_HR') THEN 0 ELSE 1 END, length(s.source_status) DESC, s.ord))[1] AS sample_status,
        (array_agg(s.raw_payload ORDER BY CASE WHEN (s.raw_payload ->> 'ket') IS NOT NULL AND (s.raw_payload ->> 'ket') NOT IN ('', '-') THEN 0 ELSE 1 END, s.ord))[1] AS sample_payload
      FROM _v20_stage_punches s
      WHERE s.group_nik IS NOT NULL AND s.group_nik <> ''
      GROUP BY s.group_nik, s.work_date, s.source_type
    ),
    grp_meta AS MATERIALIZED (
      SELECT
        g.*,
        COALESCE(NULLIF(g.emp_no, ''), NULLIF(g.raw_nik, ''), g.machine_pin) AS display_nik,
        COALESCE(NULLIF(g.emp_name, ''), NULLIF(g.raw_name, ''), COALESCE(NULLIF(g.emp_no, ''), NULLIF(g.raw_nik, ''), g.machine_pin)) AS display_name,
        public.att_norm_nik(COALESCE(NULLIF(g.emp_no, ''), NULLIF(g.raw_nik, ''), g.machine_pin)) AS nik_compact,
        public.att_norm_nik(g.raw_nik) AS raw_nik_compact,
        COALESCE(array_position(v_prio_arr, g.source_type), 9) AS src_priority,
        public.att_fold_and_merge_punches('', '', COALESCE(g.raw_cin, ''), COALESCE(g.raw_cout, ''), g.punch_arr, g.source_type) AS folded,
        (
          g.source_type = 'radin_xlsx'
          OR COALESCE(g.emp_entity, '') ~* '(RADIN|REHOLZ|RML)'
          OR COALESCE(g.emp_dept, '') ~* '(RADIN|REHOLZ)'
          OR COALESCE(g.department, '') ~* '(RADIN|REHOLZ)'
          OR COALESCE(g.home_base, '') ~* '(RADIN|REHOLZ)'
          OR COALESCE(g.sample_payload ->> 'org', '') ~* '(RADIN|REHOLZ)'
          OR COALESCE(g.sample_payload ->> 'branch', '') ~* '(RADIN|REHOLZ)'
        ) AS is_reholz,
        EXISTS (
          SELECT 1
          FROM confirmed_reviews cr
          WHERE cr.work_date = g.work_date
            AND (
              cr.rev_nik = public.att_norm_nik(COALESCE(NULLIF(g.emp_no, ''), NULLIF(g.raw_nik, ''), g.machine_pin))
              OR (NULLIF(public.att_norm_nik(g.raw_nik), '') IS NOT NULL AND cr.rev_nik = public.att_norm_nik(g.raw_nik))
            )
        ) AS is_hr_confirmed
      FROM raw_grouped g
    ),
    grp_codes AS MATERIALIZED (
      SELECT
        gm.*,
        CASE
          WHEN public.att_norm_time(gm.folded ->> 'check_in') <> ''
           AND public.att_norm_time(gm.folded ->> 'check_in') = public.att_norm_time(gm.folded ->> 'check_out')
           AND public.att_norm_time(gm.folded ->> 'check_in') >= '12:00:00'
            THEN ''
          ELSE public.att_norm_time(gm.folded ->> 'check_in')
        END AS inc_in,
        CASE
          WHEN public.att_norm_time(gm.folded ->> 'check_in') <> ''
           AND public.att_norm_time(gm.folded ->> 'check_in') = public.att_norm_time(gm.folded ->> 'check_out')
           AND public.att_norm_time(gm.folded ->> 'check_in') < '12:00:00'
            THEN ''
          ELSE public.att_norm_time(gm.folded ->> 'check_out')
        END AS inc_out,
        COALESCE(NULLIF(gm.sample_raw_code, ''), 'M') AS base_raw_code,
        COALESCE(NULLIF(gm.sample_status, ''), COALESCE(NULLIF(gm.sample_raw_code, ''), 'M')) AS base_source_status,
        (
          gm.is_reholz AND (
            gm.source_type IN ('radin_xlsx', 'laporan_absensi_sync')
            OR COALESCE(gm.sample_payload ->> 'timeOff', '') NOT IN ('', '-', '—')
            OR COALESCE(gm.sample_payload ->> 'attCode', gm.sample_payload ->> 'rawCode', '') NOT IN ('', '-', '—')
          )
        ) AS apply_reholz_code
      FROM grp_meta gm
    )
    INSERT INTO _v25_grouped (
      group_nik, work_date, source_type, emp_id, emp_no, emp_name, emp_dept, emp_home_base, emp_entity, emp_join_date,
      raw_nik, raw_nik_compact, machine_pin, raw_name, department, home_base, display_nik, display_name, nik_compact,
      src_priority, punch_arr, source_rows, inc_in, inc_out, eff_raw_code, eff_source_status, sample_payload,
      is_reholz, is_hr_confirmed, is_exc, exc_reason
    )
    SELECT
      gc.group_nik,
      gc.work_date,
      gc.source_type,
      gc.emp_id,
      gc.emp_no,
      gc.emp_name,
      gc.emp_dept,
      gc.emp_home_base,
      gc.emp_entity,
      gc.emp_join_date,
      gc.raw_nik,
      gc.raw_nik_compact,
      gc.machine_pin,
      gc.raw_name,
      gc.department,
      gc.home_base,
      gc.display_nik,
      gc.display_name,
      gc.nik_compact,
      gc.src_priority,
      gc.punch_arr,
      gc.source_rows,
      gc.inc_in,
      gc.inc_out,
      CASE
        WHEN gc.apply_reholz_code AND COALESCE(gc.sample_payload ->> 'timeOff', '') NOT IN ('', '-', '—')
          THEN public.att_normalize_reholz_code(gc.sample_payload ->> 'timeOff')
        WHEN gc.apply_reholz_code AND COALESCE(gc.sample_payload ->> 'attCode', gc.sample_payload ->> 'rawCode', '') NOT IN ('', '-', '—')
          THEN public.att_normalize_reholz_code(COALESCE(gc.sample_payload ->> 'attCode', gc.sample_payload ->> 'rawCode', ''))
        WHEN gc.apply_reholz_code AND gc.base_raw_code NOT IN ('', '-', '—')
          THEN COALESCE(NULLIF(public.att_normalize_reholz_code(gc.base_raw_code), ''), gc.base_raw_code)
        ELSE gc.base_raw_code
      END AS eff_raw_code,
      CASE
        WHEN gc.apply_reholz_code AND COALESCE(gc.sample_payload ->> 'timeOff', '') NOT IN ('', '-', '—')
          THEN public.att_normalize_reholz_code(gc.sample_payload ->> 'timeOff')
        WHEN gc.apply_reholz_code AND COALESCE(gc.sample_payload ->> 'attCode', gc.sample_payload ->> 'rawCode', '') NOT IN ('', '-', '—') THEN
          CASE
            WHEN public.att_normalize_reholz_code(COALESCE(gc.sample_payload ->> 'attCode', gc.sample_payload ->> 'rawCode', '')) = 'H'
              AND (gc.inc_in <> '' OR gc.inc_out <> '') THEN 'M'
            ELSE public.att_normalize_reholz_code(COALESCE(gc.sample_payload ->> 'attCode', gc.sample_payload ->> 'rawCode', ''))
          END
        WHEN gc.apply_reholz_code AND gc.base_raw_code NOT IN ('', '-', '—') THEN
          CASE
            WHEN COALESCE(NULLIF(public.att_normalize_reholz_code(gc.base_raw_code), ''), gc.base_raw_code) = 'H'
              AND (gc.inc_in <> '' OR gc.inc_out <> '') THEN 'M'
            ELSE COALESCE(NULLIF(gc.base_source_status, ''), COALESCE(NULLIF(public.att_normalize_reholz_code(gc.base_raw_code), ''), gc.base_raw_code))
          END
        ELSE gc.base_source_status
      END AS eff_source_status,
      gc.sample_payload,
      gc.is_reholz,
      gc.is_hr_confirmed,
      CASE
        WHEN gc.emp_id IS NULL THEN true
        WHEN gc.emp_join_date IS NOT NULL AND gc.work_date < gc.emp_join_date THEN true
        ELSE false
      END AS is_exc,
      CASE
        WHEN gc.emp_id IS NULL THEN 'NIK/PIN "' || gc.display_nik || '" belum terdaftar di Employee Directory'
        WHEN gc.emp_join_date IS NOT NULL AND gc.work_date < gc.emp_join_date THEN 'Absensi sebelum Tgl Masuk (' || to_char(gc.emp_join_date, 'YYYY-MM-DD') || ')'
        ELSE NULL
      END AS exc_reason
    FROM grp_codes gc;

    ANALYZE _v25_grouped;

    SELECT
      count(*),
      min(work_date),
      max(work_date),
      count(*) FILTER (WHERE is_hr_confirmed),
      COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'employee_no', display_nik,
            'employee_name', display_name,
            'work_date', to_char(work_date, 'YYYY-MM-DD'),
            'reason', 'Sudah disesuaikan manual HR'
          )
          ORDER BY work_date ASC, group_nik ASC
        ) FILTER (WHERE is_hr_confirmed),
        '[]'::jsonb
      )
    INTO v_grouped_count, v_min_date, v_max_date, v_hr_locked_count, v_hr_locked_items
    FROM _v25_grouped;

    CREATE TEMP TABLE IF NOT EXISTS _v25_upsert_plan (
      group_nik text,
      work_date date,
      source_type text,
      emp_id uuid,
      display_nik text,
      display_name text,
      nik_compact text,
      src_priority int,
      existing_id text,
      target_id text,
      final_in text,
      final_out text,
      final_raw text,
      final_status text,
      final_payload jsonb,
      base_fp text,
      final_fp text,
      is_inc_non_punch boolean,
      is_exc boolean,
      exc_reason text,
      is_changed boolean
    ) ON COMMIT DROP;
    TRUNCATE TABLE _v25_upsert_plan;

    WITH active_grp AS MATERIALIZED (
      SELECT
        g.*,
        'ev-' || substr(md5(g.nik_compact || '|' || to_char(g.work_date, 'YYYY-MM-DD') || '|' || g.source_type), 1, 16) AS default_target_id
      FROM _v25_grouped g
      WHERE NOT g.is_hr_confirmed
    ),
    candidate_hits AS MATERIALIZED (
      -- Branch 1: Indexed lookup via (source_type, work_date, att_norm_nik(employee_no)) -> primary nik_compact
      SELECT
        g.group_nik, g.work_date, g.source_type, 0 AS match_prio,
        e.id, e.employee_id, e.employee_no, e.check_in, e.check_out,
        e.raw_code, e.source_status, e.is_exception, e.raw_payload, e.created_at
      FROM active_grp g
      JOIN public.attendance_raw_events e
        ON e.source_type = g.source_type
       AND e.work_date = g.work_date
       AND public.att_norm_nik(e.employee_no) = g.nik_compact
      UNION ALL
      -- Branch 2: Indexed lookup via (source_type, work_date, att_norm_nik(employee_no)) -> raw_nik alias
      SELECT
        g.group_nik, g.work_date, g.source_type, 1 AS match_prio,
        e.id, e.employee_id, e.employee_no, e.check_in, e.check_out,
        e.raw_code, e.source_status, e.is_exception, e.raw_payload, e.created_at
      FROM active_grp g
      JOIN public.attendance_raw_events e
        ON g.raw_nik_compact <> ''
       AND g.raw_nik_compact <> g.nik_compact
       AND e.source_type = g.source_type
       AND e.work_date = g.work_date
       AND public.att_norm_nik(e.employee_no) = g.raw_nik_compact
      UNION ALL
      -- Branch 3: Indexed lookup via (employee_id, work_date)
      SELECT
        g.group_nik, g.work_date, g.source_type, 2 AS match_prio,
        e.id, e.employee_id, e.employee_no, e.check_in, e.check_out,
        e.raw_code, e.source_status, e.is_exception, e.raw_payload, e.created_at
      FROM active_grp g
      JOIN public.attendance_raw_events e
        ON g.emp_id IS NOT NULL
       AND e.employee_id = g.emp_id
       AND e.work_date = g.work_date
       AND e.source_type = g.source_type
      UNION ALL
      -- Branch 4: Primary key fallback lookup on deterministic default_target_id
      SELECT
        g.group_nik, g.work_date, g.source_type, 3 AS match_prio,
        e.id, e.employee_id, e.employee_no, e.check_in, e.check_out,
        e.raw_code, e.source_status, e.is_exception, e.raw_payload, e.created_at
      FROM active_grp g
      JOIN public.attendance_raw_events e
        ON e.id = g.default_target_id
    ),
    candidate_matches AS MATERIALIZED (
      SELECT DISTINCT ON (h.group_nik, h.work_date, h.source_type)
        h.group_nik,
        h.work_date,
        h.source_type,
        h.id AS existing_id,
        h.employee_id AS ex_employee_id,
        h.employee_no AS ex_employee_no,
        h.check_in AS ex_check_in,
        h.check_out AS ex_check_out,
        h.raw_code AS ex_raw_code,
        h.source_status AS ex_source_status,
        h.is_exception AS ex_is_exception,
        h.raw_payload AS ex_raw_payload
      FROM candidate_hits h
      ORDER BY
        h.group_nik, h.work_date, h.source_type,
        h.match_prio ASC,
        (CASE WHEN h.check_in <> '' THEN 1 ELSE 0 END + CASE WHEN h.check_out <> '' THEN 1 ELSE 0 END) DESC,
        h.created_at DESC NULLS LAST
    ),
    prepared AS MATERIALIZED (
      SELECT
        g.group_nik,
        g.work_date,
        g.source_type,
        COALESCE(g.emp_id, cm.ex_employee_id) AS emp_id,
        g.display_nik,
        g.display_name,
        g.nik_compact,
        g.src_priority,
        cm.existing_id,
        COALESCE(cm.existing_id, g.default_target_id) AS target_id,
        CASE
          WHEN public.att_norm_time(cm.ex_check_in) <> ''
           AND public.att_norm_time(cm.ex_check_in) = public.att_norm_time(cm.ex_check_out)
           AND public.att_norm_time(cm.ex_check_in) >= '12:00:00'
            THEN ''
          ELSE public.att_norm_time(cm.ex_check_in)
        END AS old_in,
        CASE
          WHEN public.att_norm_time(cm.ex_check_in) <> ''
           AND public.att_norm_time(cm.ex_check_in) = public.att_norm_time(cm.ex_check_out)
           AND public.att_norm_time(cm.ex_check_in) < '12:00:00'
            THEN ''
          ELSE public.att_norm_time(cm.ex_check_out)
        END AS old_out,
        g.inc_in,
        g.inc_out,
        g.eff_raw_code,
        g.eff_source_status,
        g.sample_payload,
        g.source_rows,
        g.is_exc,
        g.exc_reason,
        cm.ex_employee_id,
        cm.ex_employee_no,
        cm.ex_check_in,
        cm.ex_check_out,
        cm.ex_raw_code,
        cm.ex_source_status,
        cm.ex_is_exception,
        cm.ex_raw_payload,
        (g.source_type IN ('laporan_absensi_sync', 'radin_xlsx')) AS is_snapshot_source,
        (cm.existing_id IS NOT NULL AND upper(trim(coalesce(cm.ex_source_status, ''))) IN ('', '-', '—', 'PERLU_PEMERIKSAAN_HR')) AS old_weak,
        (upper(trim(coalesce(g.eff_source_status, ''))) IN ('', '-', '—', 'PERLU_PEMERIKSAAN_HR')) AS inc_weak,
        (
          public.att_is_auto_day_off(g.sample_payload, g.eff_raw_code, g.eff_source_status, g.inc_in, g.inc_out)
          OR public.att_normalize_staff_code(COALESCE(NULLIF(g.eff_source_status, ''), g.eff_raw_code), g.is_reholz)
             IN ('S', 'I', 'A', 'CT', 'CI', 'PC', 'L', 'OFF', 'DS')
        ) AS is_inc_non_punch
      FROM active_grp g
      LEFT JOIN candidate_matches cm
        ON cm.group_nik = g.group_nik
       AND cm.work_date = g.work_date
       AND cm.source_type = g.source_type
    ),
    resolved_punches AS MATERIALIZED (
      SELECT
        p.*,
        CASE
          WHEN p.existing_id IS NULL THEN p.inc_in
          WHEN p.is_inc_non_punch THEN p.inc_in
          WHEN p.inc_in <> '' AND p.inc_out <> '' THEN p.inc_in
          WHEN p.inc_in = '' AND p.inc_out = '' THEN
            CASE WHEN p.is_snapshot_source THEN '' ELSE p.old_in END
          WHEN p.inc_in <> '' AND p.inc_out = '' THEN
            CASE
              WHEN p.inc_in >= '12:00:00' AND p.old_in <> '' AND p.old_in < '12:00:00' THEN p.old_in
              ELSE p.inc_in
            END
          ELSE
            CASE
              WHEN p.old_in <> '' AND p.old_in < '12:00:00' THEN p.old_in
              WHEN p.old_in >= '12:00:00' AND p.old_out = '' THEN ''
              ELSE p.old_in
            END
        END AS raw_final_in,
        CASE
          WHEN p.existing_id IS NULL THEN p.inc_out
          WHEN p.is_inc_non_punch THEN p.inc_out
          WHEN p.inc_in <> '' AND p.inc_out <> '' THEN p.inc_out
          WHEN p.inc_in = '' AND p.inc_out = '' THEN
            CASE WHEN p.is_snapshot_source THEN '' ELSE p.old_out END
          WHEN p.inc_in <> '' AND p.inc_out = '' THEN
            CASE
              WHEN p.inc_in >= '12:00:00' AND p.old_in <> '' AND p.old_in < '12:00:00' THEN p.inc_in
              WHEN p.inc_in < '12:00:00' AND p.old_in >= '12:00:00' AND p.old_out = '' THEN p.old_in
              ELSE p.old_out
            END
          ELSE
            p.inc_out
        END AS raw_final_out
      FROM prepared p
    ),
    finalized AS MATERIALIZED (
      SELECT
        r.group_nik,
        r.work_date,
        r.source_type,
        r.emp_id,
        r.display_nik,
        r.display_name,
        r.nik_compact,
        r.src_priority,
        r.existing_id,
        r.target_id,
        CASE
          WHEN r.raw_final_in <> '' AND r.raw_final_in = r.raw_final_out AND r.raw_final_in >= '12:00:00' THEN ''
          ELSE r.raw_final_in
        END AS final_in,
        CASE
          WHEN r.raw_final_in <> '' AND r.raw_final_in = r.raw_final_out AND r.raw_final_in < '12:00:00' THEN ''
          ELSE r.raw_final_out
        END AS final_out,
        CASE
          WHEN r.existing_id IS NULL THEN COALESCE(r.eff_raw_code, 'M')
          WHEN r.is_inc_non_punch THEN COALESCE(r.eff_raw_code, r.eff_source_status, '')
          WHEN r.inc_in = '' AND r.inc_out = '' AND r.is_snapshot_source THEN COALESCE(r.eff_raw_code, '')
          WHEN NOT r.inc_weak THEN COALESCE(NULLIF(r.eff_raw_code, ''), r.ex_raw_code)
          WHEN (r.raw_final_in <> '' OR r.raw_final_out <> '') AND r.old_weak THEN
            CASE WHEN upper(trim(coalesce(r.eff_raw_code, ''))) NOT IN ('', '-', '—', 'PERLU_PEMERIKSAAN_HR') THEN r.eff_raw_code ELSE 'H' END
          WHEN trim(coalesce(r.ex_source_status, '')) = '' THEN r.eff_raw_code
          ELSE r.ex_raw_code
        END AS final_raw,
        CASE
          WHEN r.existing_id IS NULL THEN COALESCE(r.eff_source_status, 'M')
          WHEN r.is_inc_non_punch THEN COALESCE(r.eff_source_status, r.eff_raw_code, '')
          WHEN r.inc_in = '' AND r.inc_out = '' AND r.is_snapshot_source THEN COALESCE(r.eff_source_status, '')
          WHEN NOT r.inc_weak THEN r.eff_source_status
          WHEN (r.raw_final_in <> '' OR r.raw_final_out <> '') AND r.old_weak THEN
            CASE
              WHEN (CASE WHEN upper(trim(coalesce(r.eff_raw_code, ''))) NOT IN ('', '-', '—', 'PERLU_PEMERIKSAAN_HR') THEN r.eff_raw_code ELSE 'H' END) = 'H' THEN 'M'
              ELSE (CASE WHEN upper(trim(coalesce(r.eff_raw_code, ''))) NOT IN ('', '-', '—', 'PERLU_PEMERIKSAAN_HR') THEN r.eff_raw_code ELSE 'H' END)
            END
          WHEN trim(coalesce(r.ex_source_status, '')) = '' THEN r.eff_source_status
          ELSE r.ex_source_status
        END AS final_status,
        CASE
          WHEN r.existing_id IS NOT NULL THEN
            COALESCE(r.ex_raw_payload, '{}'::jsonb)
              || COALESCE(r.sample_payload, '{}'::jsonb)
              || jsonb_build_object(
                'sourceRows',
                (
                  SELECT COALESCE(jsonb_agg(elem ORDER BY ord_idx), '[]'::jsonb)
                  FROM (
                    SELECT elem, ord_idx
                    FROM jsonb_array_elements(
                      CASE
                        WHEN jsonb_typeof(r.ex_raw_payload -> 'sourceRows') = 'array'
                          THEN (r.ex_raw_payload -> 'sourceRows') || COALESCE(r.source_rows, '[]'::jsonb)
                        ELSE COALESCE(r.source_rows, '[]'::jsonb)
                      END
                    ) WITH ORDINALITY AS t(elem, ord_idx)
                    ORDER BY ord_idx DESC
                    LIMIT 20
                  ) tail_rows
                )
              )
          ELSE
            COALESCE(r.sample_payload, '{}'::jsonb)
              || jsonb_build_object('sourceRows', COALESCE(r.source_rows, '[]'::jsonb))
        END AS final_payload,
        r.is_inc_non_punch,
        r.is_exc,
        r.exc_reason,
        r.ex_employee_id,
        r.ex_employee_no,
        r.ex_check_in,
        r.ex_check_out,
        r.ex_raw_code,
        r.ex_source_status,
        r.ex_is_exception,
        r.ex_raw_payload,
        r.sample_payload
      FROM resolved_punches r
    ),
    change_eval AS MATERIALIZED (
      SELECT
        f.*,
        f.nik_compact || '|' || to_char(f.work_date, 'YYYY-MM-DD') || '|' || f.source_type || '|' || f.final_in || '|' || f.final_out || '|' || COALESCE(f.final_raw, '') AS base_fp,
        CASE
          WHEN f.existing_id IS NULL THEN true
          ELSE (
            f.final_in IS DISTINCT FROM COALESCE(f.ex_check_in, '')
            OR f.final_out IS DISTINCT FROM COALESCE(f.ex_check_out, '')
            OR f.final_raw IS DISTINCT FROM COALESCE(f.ex_raw_code, '')
            OR f.final_status IS DISTINCT FROM COALESCE(f.ex_source_status, '')
            OR (f.ex_is_exception IS TRUE AND f.is_exc IS FALSE)
            OR (f.emp_id IS NOT NULL AND f.ex_employee_id IS DISTINCT FROM f.emp_id)
            OR public.att_norm_nik(f.ex_employee_no) IS DISTINCT FROM f.nik_compact
            OR upper(trim(coalesce(f.sample_payload ->> 'ket', ''))) IS DISTINCT FROM upper(trim(coalesce(f.ex_raw_payload ->> 'ket', '')))
            OR upper(trim(coalesce(f.sample_payload ->> 'rawCode', f.sample_payload ->> 'attCode', ''))) IS DISTINCT FROM upper(trim(coalesce(f.ex_raw_payload ->> 'rawCode', f.ex_raw_payload ->> 'attCode', '')))
            OR upper(trim(coalesce(f.sample_payload ->> 'timeOff', f.sample_payload ->> 'timeOffCode', ''))) IS DISTINCT FROM upper(trim(coalesce(f.ex_raw_payload ->> 'timeOff', f.ex_raw_payload ->> 'timeOffCode', '')))
            OR trim(coalesce(f.sample_payload ->> 'area', '')) IS DISTINCT FROM trim(coalesce(f.ex_raw_payload ->> 'area', ''))
            OR trim(coalesce(f.sample_payload ->> 'shift', '')) IS DISTINCT FROM trim(coalesce(f.ex_raw_payload ->> 'shift', ''))
            OR trim(coalesce(f.sample_payload ->> 'scheduleIn', '')) IS DISTINCT FROM trim(coalesce(f.ex_raw_payload ->> 'scheduleIn', ''))
            OR trim(coalesce(f.sample_payload ->> 'scheduleOut', '')) IS DISTINCT FROM trim(coalesce(f.ex_raw_payload ->> 'scheduleOut', ''))
          )
        END AS is_changed
      FROM finalized f
    ),
    dedup_target AS MATERIALIZED (
      SELECT DISTINCT ON (ce.target_id)
        ce.*,
        row_number() OVER (PARTITION BY ce.base_fp ORDER BY ce.work_date, ce.group_nik) AS fp_rn,
        CASE
          WHEN ce.is_changed THEN EXISTS (
            SELECT 1
            FROM public.attendance_raw_events fp_ex
            WHERE fp_ex.fingerprint = ce.base_fp
              AND fp_ex.id <> ce.target_id
          )
          ELSE false
        END AS has_db_fp_conflict
      FROM change_eval ce
      ORDER BY ce.target_id, ce.existing_id NULLS LAST, ce.work_date ASC
    )
    INSERT INTO _v25_upsert_plan (
      group_nik, work_date, source_type, emp_id, display_nik, display_name, nik_compact,
      src_priority, existing_id, target_id, final_in, final_out, final_raw, final_status,
      final_payload, base_fp, final_fp, is_inc_non_punch, is_exc, exc_reason, is_changed
    )
    SELECT
      dt.group_nik,
      dt.work_date,
      dt.source_type,
      dt.emp_id,
      dt.display_nik,
      dt.display_name,
      dt.nik_compact,
      dt.src_priority,
      dt.existing_id,
      dt.target_id,
      dt.final_in,
      dt.final_out,
      COALESCE(dt.final_raw, ''),
      COALESCE(dt.final_status, ''),
      dt.final_payload,
      dt.base_fp,
      CASE WHEN dt.has_db_fp_conflict OR dt.fp_rn > 1 THEN dt.base_fp || '|' || dt.target_id ELSE dt.base_fp END,
      dt.is_inc_non_punch,
      dt.is_exc,
      dt.exc_reason,
      dt.is_changed
    FROM dedup_target dt;

    ANALYZE _v25_upsert_plan;

    INSERT INTO public.attendance_raw_events (
      id, batch_id, source_type, source_priority, employee_id, employee_no, employee_name,
      work_date, check_in, check_out, raw_code, source_status, fingerprint,
      is_exception, exception_reason, raw_payload, created_at
    )
    SELECT
      u.target_id,
      v_batch_id,
      u.source_type,
      u.src_priority,
      u.emp_id,
      u.display_nik,
      u.display_name,
      u.work_date,
      u.final_in,
      u.final_out,
      u.final_raw,
      u.final_status,
      u.final_fp,
      u.is_exc,
      u.exc_reason,
      u.final_payload,
      now()
    FROM _v25_upsert_plan u
    WHERE u.is_changed
    ORDER BY u.work_date ASC, u.target_id ASC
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
      created_at = now(),
      raw_payload = EXCLUDED.raw_payload;

    -- Clean up stale unconfirmed HR reviews (is_confirmed = false) for both new and updated
    -- rows once resolved (complete punches OR strong non-punch absence/leave/off code).
    -- Confirmed rows (is_confirmed = true) are NEVER deleted or touched.
    DELETE FROM public.staff_attendance_reviews r
    WHERE r.is_confirmed = false
      AND EXISTS (
        SELECT 1
        FROM _v25_upsert_plan u
        WHERE u.is_changed
          AND NOT u.is_exc
          AND (
            (u.final_in <> '' AND u.final_out <> '')
            OR u.is_inc_non_punch
          )
          AND r.work_date = u.work_date
          AND public.att_norm_nik(r.employee_no) = u.nik_compact
      );

    SELECT
      count(*) FILTER (WHERE existing_id IS NULL AND is_changed),
      count(*) FILTER (WHERE existing_id IS NOT NULL AND is_changed),
      count(*) FILTER (WHERE existing_id IS NOT NULL AND NOT is_changed),
      COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'employee_no', display_nik,
            'employee_name', display_name,
            'work_date', to_char(work_date, 'YYYY-MM-DD'),
            'reason', exc_reason
          )
          ORDER BY work_date ASC, group_nik ASC
        ) FILTER (WHERE is_changed AND is_exc),
        '[]'::jsonb
      )
    INTO v_accepted_count, v_updated_count, v_duplicate_count, v_exc_items
    FROM _v25_upsert_plan;
  END IF;

  IF v_append_chunk THEN
    v_cum_received := COALESCE((v_prev_recon ->> 'serverReceivedCount')::int, 0) + v_received_count;
    v_cum_valid := COALESCE((v_prev_recon ->> 'serverValidCount')::int, 0) + v_valid_count;
    v_cum_rejected := COALESCE((v_prev_recon ->> 'serverRejectedCount')::int, 0) + v_rejected_count;
    v_cum_legend := COALESCE((v_prev_recon ->> 'serverLegendSkippedCount')::int, 0) + v_legend_skipped_count;
    v_cum_grouped := COALESCE((v_prev_recon ->> 'groupedEventCount')::int, 0) + v_grouped_count;
    v_cum_accepted := COALESCE((v_prev_recon ->> 'acceptedCount')::int, 0) + v_accepted_count;
    v_cum_updated := COALESCE((v_prev_recon ->> 'updatedCount')::int, 0) + v_updated_count;
    v_cum_hr_locked := COALESCE((v_prev_recon ->> 'hrLockedSkippedCount')::int, 0) + v_hr_locked_count;
    v_cum_rejected_items := CASE
      WHEN jsonb_typeof(v_prev_recon -> 'serverRejectedRows') = 'array'
        THEN (v_prev_recon -> 'serverRejectedRows') || v_rejected_items
      ELSE v_rejected_items
    END;
  ELSE
    v_cum_received := v_received_count;
    v_cum_valid := v_valid_count;
    v_cum_rejected := v_rejected_count;
    v_cum_legend := v_legend_skipped_count;
    v_cum_grouped := v_grouped_count;
    v_cum_accepted := v_accepted_count;
    v_cum_updated := v_updated_count;
    v_cum_hr_locked := v_hr_locked_count;
    v_cum_rejected_items := v_rejected_items;
  END IF;

  SELECT
    CASE
      WHEN v_append_chunk THEN exception_count + jsonb_array_length(v_exc_items)
      ELSE jsonb_array_length(v_exc_items)
    END
  INTO v_cum_exc_count
  FROM public.attendance_upload_batches
  WHERE id = v_batch_id;

  v_cum_exc_count := COALESCE(v_cum_exc_count, jsonb_array_length(v_exc_items));

  v_final_batch_status := CASE
    WHEN v_has_more_chunks THEN 'processing'
    WHEN v_cum_exc_count > 0 THEN 'partial_exceptions'
    ELSE 'completed'
  END;

  v_merged_recon := COALESCE(v_prev_recon, '{}'::jsonb)
    || v_client_recon
    || jsonb_build_object(
      'serverReceivedCount', v_cum_received,
      'serverValidCount', v_cum_valid,
      'serverRejectedCount', v_cum_rejected,
      'serverLegendSkippedCount', v_cum_legend,
      'serverRejectedRows', v_cum_rejected_items,
      'groupedEventCount', v_cum_grouped,
      'acceptedCount', v_cum_accepted,
      'updatedCount', v_cum_updated,
      'hrLockedSkippedCount', v_cum_hr_locked,
      'hasMoreChunks', v_has_more_chunks,
      'finalStatus', v_final_batch_status
    );

  IF v_append_chunk THEN
    UPDATE public.attendance_upload_batches
    SET
      period_start = CASE WHEN v_min_date IS NULL THEN period_start WHEN period_start IS NULL THEN v_min_date ELSE least(period_start, v_min_date) END,
      period_end = CASE WHEN v_max_date IS NULL THEN period_end WHEN period_end IS NULL THEN v_max_date ELSE greatest(period_end, v_max_date) END,
      inserted_count = inserted_count + v_accepted_count + v_updated_count,
      duplicate_count = duplicate_count + v_duplicate_count,
      exception_count = exception_count + jsonb_array_length(v_exc_items),
      exceptions = COALESCE(exceptions, '[]'::jsonb) || v_exc_items,
      reconciliation = v_merged_recon,
      status = v_final_batch_status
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
      reconciliation = v_merged_recon,
      status = v_final_batch_status
    WHERE id = v_batch_id;
  END IF;

  SELECT row_to_json(b)::jsonb INTO v_batch_row
  FROM public.attendance_upload_batches b
  WHERE b.id = v_batch_id;

  RETURN jsonb_build_object(
    'ok', true,
    'batch_id', v_batch_id,
    'batch', COALESCE(v_batch_row, '{}'::jsonb),
    'receivedCount', v_received_count,
    'validCount', v_valid_count,
    'rejectedCount', v_rejected_count,
    'rejectedRows', v_rejected_items,
    'legendSkippedCount', v_legend_skipped_count,
    'groupedCount', v_grouped_count,
    'acceptedCount', v_accepted_count,
    'updatedCount', v_updated_count,
    'continuedCount', v_updated_count,
    'duplicateCount', v_duplicate_count,
    'hrLockedSkippedCount', v_hr_locked_count,
    'hrLockedSkipped', v_hr_locked_items,
    'exceptionCount', jsonb_array_length(v_exc_items),
    'exceptions', v_exc_items,
    'reconciliation', v_merged_recon
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ingest_attendance_batch_rpc(jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ingest_attendance_batch_rpc(jsonb, jsonb) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
