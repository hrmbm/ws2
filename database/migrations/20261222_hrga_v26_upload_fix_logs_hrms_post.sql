-- ============================================================================
-- HR&GA Workspace v26 — Fix Upload Batch UPDATE-without-WHERE,
-- Secure portal_settings RLS, and Add Workspace Activity Logs
-- ============================================================================

-- 1. Fix ingest_attendance_batch_rpc: compute is_legend & reject_reason inline
--    inside CTE during INSERT INTO _v20_raw_punches (eliminates bare UPDATE
--    without WHERE blocked by pg_safeupdate on Supabase PostgreSQL)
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

    -- Resolve identity once per distinct (raw_nik, raw_name, source_type)
    WITH distinct_ids AS (
      SELECT DISTINCT raw_nik, raw_name, source_type
      FROM _v20_stage_punches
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
      is_hr_confirmed boolean,
      is_exc boolean,
      exc_reason text
    ) ON COMMIT DROP;
    TRUNCATE TABLE _v25_grouped;

    WITH raw_grouped AS (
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
    grp_meta AS (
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
          FROM public.staff_attendance_reviews r
          WHERE r.work_date = g.work_date
            AND r.is_confirmed = true
            AND public.att_norm_nik(r.employee_no) = public.att_norm_nik(COALESCE(NULLIF(g.emp_no, ''), NULLIF(g.raw_nik, ''), g.machine_pin))
        ) AS is_hr_confirmed
      FROM raw_grouped g
    ),
    grp_codes AS (
      SELECT
        gm.*,
        COALESCE(gm.folded ->> 'check_in', '') AS inc_in,
        COALESCE(gm.folded ->> 'check_out', '') AS inc_out,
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
      is_hr_confirmed, is_exc, exc_reason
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
      is_exc boolean,
      exc_reason text,
      is_changed boolean
    ) ON COMMIT DROP;
    TRUNCATE TABLE _v25_upsert_plan;

    WITH active_grp AS (
      SELECT * FROM _v25_grouped WHERE NOT is_hr_confirmed
    ),
    candidate_matches AS (
      SELECT DISTINCT ON (g.group_nik, g.work_date, g.source_type)
        g.group_nik,
        g.work_date,
        g.source_type,
        e.id AS existing_id,
        e.employee_id AS ex_employee_id,
        e.employee_no AS ex_employee_no,
        e.check_in AS ex_check_in,
        e.check_out AS ex_check_out,
        e.raw_code AS ex_raw_code,
        e.source_status AS ex_source_status,
        e.is_exception AS ex_is_exception,
        e.raw_payload AS ex_raw_payload
      FROM active_grp g
      JOIN public.attendance_raw_events e
        ON e.work_date = g.work_date
       AND e.source_type = g.source_type
       AND (
         public.att_norm_nik(e.employee_no) = g.nik_compact
         OR (g.raw_nik_compact <> '' AND public.att_norm_nik(e.employee_no) = g.raw_nik_compact)
         OR (g.emp_id IS NOT NULL AND e.employee_id = g.emp_id)
       )
      ORDER BY
        g.group_nik, g.work_date, g.source_type,
        CASE WHEN public.att_norm_nik(e.employee_no) = g.nik_compact THEN 0 ELSE 1 END,
        (CASE WHEN e.check_in <> '' THEN 1 ELSE 0 END + CASE WHEN e.check_out <> '' THEN 1 ELSE 0 END) DESC
    ),
    merged AS (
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
        COALESCE(
          cm.existing_id,
          'ev-' || substr(md5(g.nik_compact || '|' || to_char(g.work_date, 'YYYY-MM-DD') || '|' || g.source_type), 1, 16)
        ) AS target_id,
        CASE
          WHEN cm.existing_id IS NOT NULL THEN
            public.att_fold_and_merge_punches(cm.ex_check_in, cm.ex_check_out, g.inc_in, g.inc_out, g.punch_arr, g.source_type)
          ELSE NULL
        END AS merged_punches,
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
        (cm.existing_id IS NOT NULL AND upper(trim(coalesce(cm.ex_source_status, ''))) IN ('', '-', '—', 'PERLU_PEMERIKSAAN_HR')) AS old_weak,
        (upper(trim(coalesce(g.eff_source_status, ''))) IN ('', '-', '—', 'PERLU_PEMERIKSAAN_HR')) AS inc_weak
      FROM active_grp g
      LEFT JOIN candidate_matches cm
        ON cm.group_nik = g.group_nik
       AND cm.work_date = g.work_date
       AND cm.source_type = g.source_type
    ),
    finalized AS (
      SELECT
        m.group_nik,
        m.work_date,
        m.source_type,
        m.emp_id,
        m.display_nik,
        m.display_name,
        m.nik_compact,
        m.src_priority,
        m.existing_id,
        m.target_id,
        CASE WHEN m.existing_id IS NOT NULL THEN COALESCE(m.merged_punches ->> 'check_in', '') ELSE m.inc_in END AS final_in,
        CASE WHEN m.existing_id IS NOT NULL THEN COALESCE(m.merged_punches ->> 'check_out', '') ELSE m.inc_out END AS final_out,
        CASE
          WHEN m.existing_id IS NULL THEN COALESCE(m.eff_raw_code, 'M')
          WHEN NOT m.inc_weak THEN COALESCE(NULLIF(m.eff_raw_code, ''), m.ex_raw_code)
          WHEN (COALESCE(m.merged_punches ->> 'check_in', '') <> '' OR COALESCE(m.merged_punches ->> 'check_out', '') <> '') AND m.old_weak THEN
            CASE WHEN upper(trim(coalesce(m.eff_raw_code, ''))) NOT IN ('', '-', '—', 'PERLU_PEMERIKSAAN_HR') THEN m.eff_raw_code ELSE 'H' END
          WHEN trim(coalesce(m.ex_source_status, '')) = '' THEN m.eff_raw_code
          ELSE m.ex_raw_code
        END AS final_raw,
        CASE
          WHEN m.existing_id IS NULL THEN COALESCE(m.eff_source_status, 'M')
          WHEN NOT m.inc_weak THEN m.eff_source_status
          WHEN (COALESCE(m.merged_punches ->> 'check_in', '') <> '' OR COALESCE(m.merged_punches ->> 'check_out', '') <> '') AND m.old_weak THEN
            CASE
              WHEN (CASE WHEN upper(trim(coalesce(m.eff_raw_code, ''))) NOT IN ('', '-', '—', 'PERLU_PEMERIKSAAN_HR') THEN m.eff_raw_code ELSE 'H' END) = 'H' THEN 'M'
              ELSE (CASE WHEN upper(trim(coalesce(m.eff_raw_code, ''))) NOT IN ('', '-', '—', 'PERLU_PEMERIKSAAN_HR') THEN m.eff_raw_code ELSE 'H' END)
            END
          WHEN trim(coalesce(m.ex_source_status, '')) = '' THEN m.eff_source_status
          ELSE m.ex_source_status
        END AS final_status,
        CASE
          WHEN m.existing_id IS NOT NULL THEN
            COALESCE(m.ex_raw_payload, '{}'::jsonb)
              || COALESCE(m.sample_payload, '{}'::jsonb)
              || jsonb_build_object(
                'sourceRows',
                CASE
                  WHEN jsonb_typeof(m.ex_raw_payload -> 'sourceRows') = 'array'
                    THEN (m.ex_raw_payload -> 'sourceRows') || COALESCE(m.source_rows, '[]'::jsonb)
                  ELSE COALESCE(m.source_rows, '[]'::jsonb)
                END
              )
          ELSE
            COALESCE(m.sample_payload, '{}'::jsonb)
              || jsonb_build_object('sourceRows', COALESCE(m.source_rows, '[]'::jsonb))
        END AS final_payload,
        m.is_exc,
        m.exc_reason,
        m.ex_employee_id,
        m.ex_employee_no,
        m.ex_check_in,
        m.ex_check_out,
        m.ex_raw_code,
        m.ex_source_status,
        m.ex_is_exception,
        m.ex_raw_payload,
        m.sample_payload
      FROM merged m
    ),
    change_eval AS (
      SELECT
        f.*,
        f.nik_compact || '|' || to_char(f.work_date, 'YYYY-MM-DD') || '|' || f.source_type || '|' || f.final_in || '|' || f.final_out || '|' || COALESCE(f.final_raw, '') AS base_fp,
        CASE
          WHEN f.existing_id IS NULL THEN true
          ELSE (
            f.final_in IS DISTINCT FROM f.ex_check_in
            OR f.final_out IS DISTINCT FROM f.ex_check_out
            OR f.final_raw IS DISTINCT FROM f.ex_raw_code
            OR f.final_status IS DISTINCT FROM f.ex_source_status
            OR (f.ex_is_exception IS TRUE AND f.is_exc IS FALSE)
            OR (f.emp_id IS NOT NULL AND f.ex_employee_id IS DISTINCT FROM f.emp_id)
            OR public.att_norm_nik(f.ex_employee_no) IS DISTINCT FROM f.nik_compact
            OR upper(coalesce(f.sample_payload ->> 'ket', '')) IS DISTINCT FROM upper(coalesce(f.ex_raw_payload ->> 'ket', ''))
            OR upper(coalesce(f.sample_payload ->> 'rawCode', f.sample_payload ->> 'attCode', '')) IS DISTINCT FROM upper(coalesce(f.ex_raw_payload ->> 'rawCode', f.ex_raw_payload ->> 'attCode', ''))
            OR COALESCE(f.sample_payload ->> 'area', '') IS DISTINCT FROM COALESCE(f.ex_raw_payload ->> 'area', '')
          )
        END AS is_changed
      FROM finalized f
    ),
    dedup_target AS (
      SELECT DISTINCT ON (ce.target_id)
        ce.*,
        row_number() OVER (PARTITION BY ce.base_fp ORDER BY ce.work_date, ce.group_nik) AS fp_rn,
        (fp_ex.id IS NOT NULL) AS has_db_fp_conflict
      FROM change_eval ce
      LEFT JOIN public.attendance_raw_events fp_ex
        ON ce.is_changed
       AND fp_ex.fingerprint = ce.base_fp
       AND fp_ex.id <> ce.target_id
      ORDER BY ce.target_id, ce.existing_id NULLS LAST, ce.work_date ASC
    )
    INSERT INTO _v25_upsert_plan (
      group_nik, work_date, source_type, emp_id, display_nik, display_name, nik_compact,
      src_priority, existing_id, target_id, final_in, final_out, final_raw, final_status,
      final_payload, base_fp, final_fp, is_exc, exc_reason, is_changed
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
      dt.is_exc,
      dt.exc_reason,
      dt.is_changed
    FROM dedup_target dt;

    INSERT INTO public.attendance_raw_events (
      id, batch_id, source_type, source_priority, employee_id, employee_no, employee_name,
      work_date, check_in, check_out, raw_code, source_status, fingerprint,
      is_exception, exception_reason, raw_payload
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
      u.final_payload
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
      raw_payload = CASE
        WHEN EXISTS (SELECT 1 FROM _v25_upsert_plan p2 WHERE p2.target_id = public.attendance_raw_events.id AND p2.existing_id IS NOT NULL)
          THEN EXCLUDED.raw_payload
        ELSE
          COALESCE(public.attendance_raw_events.raw_payload, '{}'::jsonb)
            || COALESCE(EXCLUDED.raw_payload, '{}'::jsonb)
            || jsonb_build_object(
              'sourceRows',
              CASE
                WHEN jsonb_typeof(public.attendance_raw_events.raw_payload -> 'sourceRows') = 'array'
                  THEN (public.attendance_raw_events.raw_payload -> 'sourceRows') || COALESCE(EXCLUDED.raw_payload -> 'sourceRows', '[]'::jsonb)
                ELSE COALESCE(EXCLUDED.raw_payload -> 'sourceRows', '[]'::jsonb)
              END
            )
      END;

    DELETE FROM public.staff_attendance_reviews r
    WHERE r.is_confirmed = false
      AND EXISTS (
        SELECT 1
        FROM _v25_upsert_plan u
        WHERE u.existing_id IS NOT NULL
          AND u.is_changed
          AND NOT u.is_exc
          AND u.final_in <> ''
          AND u.final_out <> ''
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

-- 2. Harden portal_settings RLS: scope anonymous/public SELECT strictly to the 7 candidate portal keys
DROP POLICY IF EXISTS portal_settings_read_all ON public.portal_settings;
DROP POLICY IF EXISTS portal_settings_public_portal_read ON public.portal_settings;
CREATE POLICY portal_settings_public_portal_read
  ON public.portal_settings
  FOR SELECT
  TO public
  USING (
    key IN (
      'application_positions',
      'ktp_ocr_enabled',
      'job_vacancies_config',
      'apply_form_schema',
      'recruitment_scoring_config',
      'stage2_form_schema',
      'default_master_revision'
    )
  );

-- 3. Workspace Activity Logs Table + Indexes + RLS + RPCs
CREATE TABLE IF NOT EXISTS public.workspace_activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  actor_auth_id uuid NULL,
  actor_username text NOT NULL DEFAULT '',
  actor_nik text NOT NULL DEFAULT '',
  actor_name text NOT NULL DEFAULT '',
  module text NOT NULL,
  action text NOT NULL,
  status text NOT NULL CHECK (status IN ('success', 'failed')),
  target_type text NOT NULL DEFAULT '',
  target_id text NOT NULL DEFAULT '',
  summary text NOT NULL,
  error_message text NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_created
  ON public.workspace_activity_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_module
  ON public.workspace_activity_logs (module, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_status
  ON public.workspace_activity_logs (status, created_at DESC);

ALTER TABLE public.workspace_activity_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS workspace_activity_logs_admin_all ON public.workspace_activity_logs;
CREATE POLICY workspace_activity_logs_admin_all
  ON public.workspace_activity_logs
  FOR ALL
  TO authenticated
  USING ((SELECT public.is_portal_admin()))
  WITH CHECK ((SELECT public.is_portal_admin()));

CREATE OR REPLACE FUNCTION public.log_workspace_activity_rpc(
  p_module text,
  p_action text,
  p_status text DEFAULT 'success',
  p_summary text DEFAULT '',
  p_target_type text DEFAULT '',
  p_target_id text DEFAULT '',
  p_error_message text DEFAULT NULL,
  p_details jsonb DEFAULT '{}'::jsonb,
  p_actor_username text DEFAULT NULL,
  p_actor_nik text DEFAULT NULL,
  p_actor_name text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_allowed boolean := false;
  v_uid uuid := auth.uid();
  v_cred record;
  v_status text;
  v_clean_details jsonb;
  v_inserted_id uuid;
  v_created_at timestamptz;
BEGIN
  SELECT public.is_portal_admin() INTO v_allowed;
  IF NOT COALESCE(v_allowed, false) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  v_status := CASE WHEN lower(trim(COALESCE(p_status, 'success'))) = 'failed' THEN 'failed' ELSE 'success' END;

  SELECT c.username, c.employee_nik, c.display_name
  INTO v_cred
  FROM public.admin_login_credentials c
  WHERE v_uid IS NOT NULL AND c.auth_user_id = v_uid
  LIMIT 1;

  v_clean_details := CASE
    WHEN jsonb_typeof(p_details) = 'object'
      THEN p_details - 'password' - 'pin' - 'pin_encrypted' - 'token' - 'secret' - 'apikey' - 'authorization' - 'service_role_key'
    ELSE '{}'::jsonb
  END;

  INSERT INTO public.workspace_activity_logs (
    actor_auth_id,
    actor_username,
    actor_nik,
    actor_name,
    module,
    action,
    status,
    target_type,
    target_id,
    summary,
    error_message,
    details
  )
  VALUES (
    v_uid,
    COALESCE(NULLIF(trim(v_cred.username), ''), NULLIF(trim(COALESCE(p_actor_username, '')), ''), ''),
    COALESCE(NULLIF(trim(v_cred.employee_nik), ''), NULLIF(trim(COALESCE(p_actor_nik, '')), ''), ''),
    COALESCE(NULLIF(trim(v_cred.display_name), ''), NULLIF(trim(COALESCE(p_actor_name, '')), ''), ''),
    COALESCE(NULLIF(trim(COALESCE(p_module, '')), ''), 'system'),
    COALESCE(NULLIF(trim(COALESCE(p_action, '')), ''), 'action'),
    v_status,
    COALESCE(trim(COALESCE(p_target_type, '')), ''),
    COALESCE(trim(COALESCE(p_target_id, '')), ''),
    COALESCE(NULLIF(trim(COALESCE(p_summary, '')), ''), COALESCE(NULLIF(trim(COALESCE(p_action, '')), ''), 'Aktivitas sistem')),
    NULLIF(trim(COALESCE(p_error_message, '')), ''),
    v_clean_details
  )
  RETURNING id, created_at INTO v_inserted_id, v_created_at;

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_inserted_id,
    'created_at', v_created_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.list_workspace_activity_logs_rpc(
  p_limit int DEFAULT 50,
  p_offset int DEFAULT 0,
  p_module text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_query text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_allowed boolean := false;
  v_limit int := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
  v_offset int := GREATEST(COALESCE(p_offset, 0), 0);
  v_mod text := NULLIF(lower(trim(COALESCE(p_module, ''))), '');
  v_status text := NULLIF(lower(trim(COALESCE(p_status, ''))), '');
  v_q text := NULLIF(trim(COALESCE(p_query, '')), '');
  v_total bigint := 0;
  v_rows jsonb := '[]'::jsonb;
BEGIN
  SELECT public.is_portal_admin() INTO v_allowed;
  IF NOT COALESCE(v_allowed, false) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  IF v_status = 'all' THEN v_status := NULL; END IF;
  IF v_mod = 'all' THEN v_mod := NULL; END IF;

  SELECT count(*)
  INTO v_total
  FROM public.workspace_activity_logs l
  WHERE (v_mod IS NULL OR lower(l.module) = v_mod)
    AND (v_status IS NULL OR lower(l.status) = v_status)
    AND (
      v_q IS NULL
      OR l.summary ILIKE ('%' || v_q || '%')
      OR l.action ILIKE ('%' || v_q || '%')
      OR l.actor_name ILIKE ('%' || v_q || '%')
      OR l.actor_nik ILIKE ('%' || v_q || '%')
      OR l.actor_username ILIKE ('%' || v_q || '%')
      OR COALESCE(l.error_message, '') ILIKE ('%' || v_q || '%')
      OR l.target_id ILIKE ('%' || v_q || '%')
    );

  SELECT COALESCE(jsonb_agg(row_to_json(sub)::jsonb ORDER BY sub.created_at DESC), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT
      l.id,
      l.created_at,
      l.actor_auth_id,
      l.actor_username,
      l.actor_nik,
      l.actor_name,
      l.module,
      l.action,
      l.status,
      l.target_type,
      l.target_id,
      l.summary,
      l.error_message,
      l.details
    FROM public.workspace_activity_logs l
    WHERE (v_mod IS NULL OR lower(l.module) = v_mod)
      AND (v_status IS NULL OR lower(l.status) = v_status)
      AND (
        v_q IS NULL
        OR l.summary ILIKE ('%' || v_q || '%')
        OR l.action ILIKE ('%' || v_q || '%')
        OR l.actor_name ILIKE ('%' || v_q || '%')
        OR l.actor_nik ILIKE ('%' || v_q || '%')
        OR l.actor_username ILIKE ('%' || v_q || '%')
        OR COALESCE(l.error_message, '') ILIKE ('%' || v_q || '%')
        OR l.target_id ILIKE ('%' || v_q || '%')
      )
    ORDER BY l.created_at DESC
    LIMIT v_limit
    OFFSET v_offset
  ) sub;

  RETURN jsonb_build_object(
    'ok', true,
    'total', v_total,
    'limit', v_limit,
    'offset', v_offset,
    'rows', v_rows
  );
END;
$$;

REVOKE ALL ON FUNCTION public.log_workspace_activity_rpc(text, text, text, text, text, text, text, jsonb, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.log_workspace_activity_rpc(text, text, text, text, text, text, text, jsonb, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.list_workspace_activity_logs_rpc(int, int, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_workspace_activity_logs_rpc(int, int, text, text, text) TO authenticated;

ANALYZE public.workspace_activity_logs;
