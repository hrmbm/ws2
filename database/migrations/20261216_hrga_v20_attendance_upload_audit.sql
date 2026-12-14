-- ============================================================================
-- HR&GA Workspace v20 — Attendance Upload Audit & Reconciliation Fixes
-- 1. Align attendance_upload_batches_status_check with full batch lifecycle:
--    ('processing', 'completed', 'partial_exceptions', 'failed')
-- 2. Add reconciliation jsonb & error_message columns on attendance_upload_batches
-- 3. Add fail_attendance_batch_rpc for safe chunk-failure finalization
-- 4. Upgrade ingest_attendance_batch_rpc with:
--    - has_more_chunks lifecycle guard ('processing' until final chunk)
--    - explicit validation & rejection accounting (no silent row drops)
--    - safe date casting (never aborts batch on malformed single date)
--    - per-row source traceability (sheet, excel_row, sourceRows) in raw_payload
--    - cumulative reconciliation counters across chunks
-- ============================================================================

-- 1. Batch Status Lifecycle Constraint & Minimum Audit Columns
ALTER TABLE public.attendance_upload_batches
  DROP CONSTRAINT IF EXISTS attendance_upload_batches_status_check;

ALTER TABLE public.attendance_upload_batches
  ADD CONSTRAINT attendance_upload_batches_status_check
  CHECK (
    status = ANY (
      ARRAY[
        'uploaded'::text,
        'validating'::text,
        'needs_review'::text,
        'processing'::text,
        'partial_exceptions'::text,
        'completed'::text,
        'imported'::text,
        'partially_imported'::text,
        'rejected'::text,
        'failed'::text
      ]
    )
  );

ALTER TABLE public.attendance_upload_batches
  ADD COLUMN IF NOT EXISTS reconciliation jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.attendance_upload_batches
  ADD COLUMN IF NOT EXISTS error_message text;

-- 2. Safe Calendar Date & Time Validators (never throw on invalid row values)
CREATE OR REPLACE FUNCTION public.att_parse_iso_date_safe(p_val text)
RETURNS date
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_s text := trim(coalesce(p_val, ''));
BEGIN
  IF v_s !~ '^\d{4}-\d{2}-\d{2}$' THEN
    RETURN NULL;
  END IF;
  RETURN v_s::date;
EXCEPTION
  WHEN others THEN
    RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.att_norm_time(p_val text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_s text := trim(coalesce(p_val, ''));
  v_m text[];
  v_hh int;
  v_mm int;
  v_ss int;
  v_ampm text;
BEGIN
  IF v_s = '' OR v_s IN ('-', '—') OR v_s ~* '^belum\s+clock\s*(in|out)$' THEN
    RETURN '';
  END IF;
  v_m := regexp_match(v_s, '^(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?:\s*(AM|PM))?$', 'i');
  IF v_m IS NULL THEN
    RETURN '';
  END IF;
  v_hh := v_m[1]::int;
  v_mm := v_m[2]::int;
  v_ss := coalesce(v_m[3], '0')::int;
  v_ampm := upper(coalesce(v_m[4], ''));
  IF v_ampm = 'PM' THEN
    IF v_hh < 1 OR v_hh > 12 THEN RETURN ''; END IF;
    IF v_hh < 12 THEN v_hh := v_hh + 12; END IF;
  ELSIF v_ampm = 'AM' THEN
    IF v_hh < 1 OR v_hh > 12 THEN RETURN ''; END IF;
    IF v_hh = 12 THEN v_hh := 0; END IF;
  END IF;
  IF v_hh < 0 OR v_hh > 23 OR v_mm < 0 OR v_mm > 59 OR v_ss < 0 OR v_ss > 59 THEN
    RETURN '';
  END IF;
  RETURN lpad(v_hh::text, 2, '0') || ':' || lpad(v_mm::text, 2, '0') || ':' || lpad(v_ss::text, 2, '0');
END;
$$;

CREATE OR REPLACE FUNCTION public.att_is_valid_time_input(p_val text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_s text := trim(coalesce(p_val, ''));
BEGIN
  IF v_s = '' OR v_s IN ('-', '—') OR v_s ~* '^belum\s+clock\s*(in|out)$' THEN
    RETURN true;
  END IF;
  RETURN public.att_norm_time(v_s) <> '';
END;
$$;

-- 3. Explicit Failure Marking RPC for Chunked Upload Rollback / Transparency
CREATE OR REPLACE FUNCTION public.fail_attendance_batch_rpc(
  p_batch_id text,
  p_error text DEFAULT 'Upload chunk gagal diproses'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_allowed boolean := false;
  v_clean_id text := trim(coalesce(p_batch_id, ''));
  v_clean_err text := left(coalesce(nullif(trim(p_error), ''), 'Upload batch gagal diproses'), 1000);
  v_batch_row jsonb;
BEGIN
  SELECT public.is_portal_admin() INTO v_allowed;
  IF NOT COALESCE(v_allowed, false) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  IF v_clean_id = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'batch_id kosong');
  END IF;

  UPDATE public.attendance_upload_batches
  SET
    status = 'failed',
    error_message = v_clean_err,
    reconciliation = COALESCE(reconciliation, '{}'::jsonb) || jsonb_build_object(
      'status', 'failed',
      'failedAt', now(),
      'error', v_clean_err
    )
  WHERE id = v_clean_id;

  SELECT row_to_json(b)::jsonb INTO v_batch_row
  FROM public.attendance_upload_batches b
  WHERE b.id = v_clean_id;

  RETURN jsonb_build_object(
    'ok', true,
    'batch_id', v_clean_id,
    'batch', COALESCE(v_batch_row, '{}'::jsonb)
  );
END;
$$;

-- 4. Upgraded Batch Ingestion RPC with Lifecycle Guard, Traceability & Reconciliation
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
  v_merged_source_rows jsonb;
  v_fp text;
  v_fp_conflict text;
  v_target_id text;
  v_is_hr_confirmed boolean := false;

  v_old_weak boolean;
  v_inc_weak boolean;
  v_changed boolean := false;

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

    INSERT INTO _v20_raw_punches (
      ord, excel_row, sheet_name, raw_nik, machine_pin, raw_name, source_type,
      raw_date, work_date, raw_punch_time, punch_time, punch_time_ok, direction,
      raw_cin, check_in, cin_ok, raw_cout, check_out, cout_ok,
      raw_code, source_status, department, home_base, raw_payload
    )
    SELECT
      el.ord::int,
      CASE WHEN (el.x ->> 'excel_row') ~ '^\d+$' THEN (el.x ->> 'excel_row')::int ELSE el.ord::int END,
      COALESCE(NULLIF(trim(el.x ->> 'sheet_name'), ''), ''),
      trim(COALESCE(NULLIF(el.x ->> 'employee_no', ''), el.x ->> 'machine_pin', '')),
      trim(COALESCE(el.x ->> 'machine_pin', '')),
      trim(COALESCE(el.x ->> 'employee_name', '')),
      COALESCE(NULLIF(trim(el.x ->> 'source_type'), ''), v_src_default),
      trim(COALESCE(el.x ->> 'work_date', '')),
      public.att_parse_iso_date_safe(el.x ->> 'work_date'),
      trim(COALESCE(el.x ->> 'punch_time', '')),
      public.att_norm_time(el.x ->> 'punch_time'),
      public.att_is_valid_time_input(el.x ->> 'punch_time'),
      upper(trim(COALESCE(el.x ->> 'direction', ''))),
      trim(COALESCE(el.x ->> 'check_in', '')),
      public.att_norm_time(el.x ->> 'check_in'),
      public.att_is_valid_time_input(el.x ->> 'check_in'),
      trim(COALESCE(el.x ->> 'check_out', '')),
      public.att_norm_time(el.x ->> 'check_out'),
      public.att_is_valid_time_input(el.x ->> 'check_out'),
      trim(COALESCE(el.x ->> 'raw_code', '')),
      trim(COALESCE(el.x ->> 'source_status', '')),
      trim(COALESCE(el.x ->> 'department', '')),
      trim(COALESCE(el.x ->> 'home_base', '')),
      CASE WHEN jsonb_typeof(el.x -> 'raw_payload') = 'object' THEN el.x -> 'raw_payload' ELSE '{}'::jsonb END
    FROM jsonb_array_elements(p_punches) WITH ORDINALITY AS el(x, ord);

    UPDATE _v20_raw_punches
    SET
      is_legend = (
        raw_nik ~* '^(uang\s+makan|pulsa\s+per\s+hari|transport\s+per\s+hari|tarif\s+piket)'
        OR raw_name ~* '^(uang\s+makan|pulsa\s+per\s+hari|transport\s+per\s+hari|tarif\s+piket)'
      ),
      reject_reason = CASE
        WHEN raw_nik ~* '^(uang\s+makan|pulsa\s+per\s+hari|transport\s+per\s+hari|tarif\s+piket)'
          OR raw_name ~* '^(uang\s+makan|pulsa\s+per\s+hari|transport\s+per\s+hari|tarif\s+piket)'
          THEN 'Baris legenda tarif dilewati'
        WHEN raw_nik = '' AND machine_pin = '' AND raw_name = ''
          THEN 'Identitas karyawan kosong (NIK/PIN/Nama)'
        WHEN work_date IS NULL
          THEN 'Format tanggal tidak valid: "' || raw_date || '"'
        WHEN work_date < DATE '2000-01-01' OR work_date > (CURRENT_DATE + interval '366 days')::date
          THEN 'Tanggal di luar rentang yang diizinkan: ' || to_char(work_date, 'YYYY-MM-DD')
        WHEN NOT (punch_time_ok AND cin_ok AND cout_ok)
          THEN 'Format jam tidak valid'
        ELSE NULL
      END;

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
      ORDER BY s.work_date ASC, s.group_nik ASC
    LOOP
      v_grouped_count := v_grouped_count + 1;
      IF v_min_date IS NULL OR v_grp.work_date < v_min_date THEN v_min_date := v_grp.work_date; END IF;
      IF v_max_date IS NULL OR v_grp.work_date > v_max_date THEN v_max_date := v_grp.work_date; END IF;

      v_has_emp := (v_grp.emp_id IS NOT NULL);
      v_display_nik := COALESCE(NULLIF(v_grp.emp_no, ''), NULLIF(v_grp.raw_nik, ''), v_grp.machine_pin);
      v_display_name := COALESCE(NULLIF(v_grp.emp_name, ''), NULLIF(v_grp.raw_name, ''), v_display_nik);
      v_nik_compact := public.att_norm_nik(v_display_nik);
      v_src_priority := COALESCE(array_position(v_prio_arr, v_grp.source_type), 9);

      -- Protect HR manually confirmed rows from being overwritten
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

      IF v_is_reholz AND (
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

      -- Check exception status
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

      -- Find existing row for (canonical/raw NIK OR employee_id, work_date, source_type)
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

        v_merged_source_rows := CASE
          WHEN jsonb_typeof(v_existing.raw_payload -> 'sourceRows') = 'array'
            THEN (v_existing.raw_payload -> 'sourceRows') || COALESCE(v_grp.source_rows, '[]'::jsonb)
          ELSE COALESCE(v_grp.source_rows, '[]'::jsonb)
        END;

        v_final_payload := COALESCE(v_existing.raw_payload, '{}'::jsonb)
          || COALESCE(v_grp.sample_payload, '{}'::jsonb)
          || jsonb_build_object('sourceRows', v_merged_source_rows);

        v_changed := (
          v_final_in IS DISTINCT FROM v_existing.check_in
          OR v_final_out IS DISTINCT FROM v_existing.check_out
          OR v_final_raw IS DISTINCT FROM v_existing.raw_code
          OR v_final_status IS DISTINCT FROM v_existing.source_status
          OR (v_existing.is_exception IS TRUE AND v_is_exc IS FALSE)
          OR (v_grp.emp_id IS NOT NULL AND v_existing.employee_id IS DISTINCT FROM v_grp.emp_id)
          OR public.att_norm_nik(v_existing.employee_no) IS DISTINCT FROM v_nik_compact
          OR upper(coalesce(v_grp.sample_payload ->> 'ket', '')) IS DISTINCT FROM upper(coalesce(v_existing.raw_payload ->> 'ket', ''))
          OR upper(coalesce(v_grp.sample_payload ->> 'rawCode', v_grp.sample_payload ->> 'attCode', '')) IS DISTINCT FROM upper(coalesce(v_existing.raw_payload ->> 'rawCode', v_existing.raw_payload ->> 'attCode', ''))
          OR COALESCE(v_grp.sample_payload ->> 'area', '') IS DISTINCT FROM COALESCE(v_existing.raw_payload ->> 'area', '')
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
        -- Insert brand new event
        v_target_id := 'ev-' || substr(md5(v_nik_compact || '|' || to_char(v_grp.work_date, 'YYYY-MM-DD') || '|' || v_grp.source_type), 1, 16);
        v_fp := v_nik_compact || '|' || to_char(v_grp.work_date, 'YYYY-MM-DD') || '|' || v_grp.source_type || '|' || v_inc_in || '|' || v_inc_out || '|' || COALESCE(v_eff_raw_code, '');
        SELECT id INTO v_fp_conflict FROM public.attendance_raw_events WHERE fingerprint = v_fp AND id <> v_target_id LIMIT 1;
        IF v_fp_conflict IS NOT NULL THEN
          v_fp := v_fp || '|' || v_target_id;
        END IF;

        v_final_payload := COALESCE(v_grp.sample_payload, '{}'::jsonb)
          || jsonb_build_object('sourceRows', COALESCE(v_grp.source_rows, '[]'::jsonb));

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
          v_final_payload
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
          raw_payload = COALESCE(public.attendance_raw_events.raw_payload, '{}'::jsonb)
            || COALESCE(EXCLUDED.raw_payload, '{}'::jsonb)
            || jsonb_build_object(
              'sourceRows',
              CASE
                WHEN jsonb_typeof(public.attendance_raw_events.raw_payload -> 'sourceRows') = 'array'
                  THEN (public.attendance_raw_events.raw_payload -> 'sourceRows') || COALESCE(EXCLUDED.raw_payload -> 'sourceRows', '[]'::jsonb)
                ELSE COALESCE(EXCLUDED.raw_payload -> 'sourceRows', '[]'::jsonb)
              END
            );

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

  -- Reconcile cumulative batch counts across chunks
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

REVOKE ALL ON FUNCTION public.att_parse_iso_date_safe(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.att_norm_time(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.att_is_valid_time_input(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.fail_attendance_batch_rpc(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ingest_attendance_batch_rpc(jsonb, jsonb) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.fail_attendance_batch_rpc(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ingest_attendance_batch_rpc(jsonb, jsonb) TO authenticated;

ANALYZE public.attendance_upload_batches;
ANALYZE public.attendance_raw_events;

NOTIFY pgrst, 'reload schema';
