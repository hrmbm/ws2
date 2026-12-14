-- ============================================================================
-- HR&GA Workspace v17 — Attendance Performance Indexes & Atomic Batch RPCs
-- 1. Compact-NIK expression indexes on attendance_raw_events, staff_attendance_reviews, employees
-- 2. public.get_attendance_events_for_dates(p_start_date, p_end_date) (bypasses PostgREST 1000-row cap)
-- 3. public.upsert_attendance_batch_rpc(p_batch, p_events, p_completed_keys) (atomic, 23505-safe, protects HR confirmed pool)
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_att_raw_nik_compact_date
  ON public.attendance_raw_events ((upper(regexp_replace(employee_no, '\s+', '', 'g'))), work_date DESC);

CREATE INDEX IF NOT EXISTS idx_staff_rev_nik_compact_date
  ON public.staff_attendance_reviews ((upper(regexp_replace(employee_no, '\s+', '', 'g'))), work_date DESC);

CREATE INDEX IF NOT EXISTS idx_employees_nik_compact
  ON public.employees ((upper(regexp_replace(employee_no, '\s+', '', 'g'))));

CREATE OR REPLACE FUNCTION public.get_attendance_events_for_dates(
  p_start_date date,
  p_end_date date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
  v_allowed boolean := false;
  v_events jsonb := '[]'::jsonb;
  v_reviews jsonb := '[]'::jsonb;
BEGIN
  SELECT public.is_portal_admin() INTO v_allowed;
  IF NOT COALESCE(v_allowed, false) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  IF p_start_date IS NULL OR p_end_date IS NULL THEN
    RETURN jsonb_build_object('events', '[]'::jsonb, 'confirmedReviews', '[]'::jsonb);
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(ev)), '[]'::jsonb)
  INTO v_events
  FROM (
    SELECT
      id, batch_id, source_type, source_priority, employee_id,
      employee_no, employee_name, work_date, check_in, check_out,
      raw_code, source_status, fingerprint, is_exception, exception_reason,
      raw_payload, created_at
    FROM public.attendance_raw_events
    WHERE work_date BETWEEN p_start_date AND p_end_date
    ORDER BY work_date DESC, employee_no ASC
  ) ev;

  SELECT COALESCE(jsonb_agg(row_to_json(rv)), '[]'::jsonb)
  INTO v_reviews
  FROM (
    SELECT employee_no, work_date, is_confirmed, final_code
    FROM public.staff_attendance_reviews
    WHERE work_date BETWEEN p_start_date AND p_end_date
      AND is_confirmed = true
  ) rv;

  RETURN jsonb_build_object(
    'events', v_events,
    'confirmedReviews', v_reviews
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.upsert_attendance_batch_rpc(
  p_batch jsonb,
  p_events jsonb DEFAULT '[]'::jsonb,
  p_completed_keys jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
  v_allowed boolean := false;
  v_batch_id text;
  v_ev jsonb;
  v_existing_id text;
  v_target_id text;
  v_nik_compact text;
  v_work_date date;
  v_src text;
  v_fp text;
  v_fp_conflict_id text;
  v_is_hr_confirmed boolean := false;
  v_inserted_count integer := 0;
  v_updated_count integer := 0;
  v_skipped_hr_count integer := 0;
  v_key jsonb;
  v_k_nik text;
  v_k_date date;
BEGIN
  SELECT public.is_portal_admin() INTO v_allowed;
  IF NOT COALESCE(v_allowed, false) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  v_batch_id := COALESCE(NULLIF(trim(p_batch ->> 'id'), ''), 'batch-' || gen_random_uuid()::text);

  INSERT INTO public.attendance_upload_batches (
    id,
    file_hash,
    source_type,
    filename,
    period_start,
    period_end,
    status,
    row_count,
    inserted_count,
    duplicate_count,
    exception_count,
    exceptions,
    uploaded_by_name,
    created_at
  )
  VALUES (
    v_batch_id,
    COALESCE(p_batch ->> 'file_hash', ''),
    COALESCE(NULLIF(trim(p_batch ->> 'source_type'), ''), 'laporan_absensi_sync'),
    COALESCE(p_batch ->> 'filename', 'upload.xlsx'),
    NULLIF(trim(COALESCE(p_batch ->> 'period_start', '')), '')::date,
    NULLIF(trim(COALESCE(p_batch ->> 'period_end', '')), '')::date,
    COALESCE(NULLIF(trim(p_batch ->> 'status'), ''), 'completed'),
    COALESCE((p_batch ->> 'row_count')::integer, 0),
    COALESCE((p_batch ->> 'inserted_count')::integer, 0),
    COALESCE((p_batch ->> 'duplicate_count')::integer, 0),
    COALESCE((p_batch ->> 'exception_count')::integer, 0),
    COALESCE(p_batch -> 'exceptions', '[]'::jsonb),
    COALESCE(p_batch ->> 'uploaded_by_name', ''),
    COALESCE(NULLIF(trim(COALESCE(p_batch ->> 'created_at', '')), '')::timestamptz, now())
  )
  ON CONFLICT (id) DO NOTHING;

  IF jsonb_typeof(p_events) = 'array' THEN
    FOR v_ev IN SELECT value FROM jsonb_array_elements(p_events)
    LOOP
      v_nik_compact := upper(regexp_replace(COALESCE(v_ev ->> 'employee_no', ''), '\s+', '', 'g'));
      v_work_date := NULLIF(trim(COALESCE(v_ev ->> 'work_date', '')), '')::date;
      v_src := COALESCE(NULLIF(trim(v_ev ->> 'source_type'), ''), COALESCE(p_batch ->> 'source_type', 'mitra_transaksi'));

      IF v_nik_compact = '' OR v_work_date IS NULL THEN
        CONTINUE;
      END IF;

      -- Server-side isolation guard: never touch records manually confirmed by HR
      SELECT EXISTS (
        SELECT 1
        FROM public.staff_attendance_reviews r
        WHERE upper(regexp_replace(r.employee_no, '\s+', '', 'g')) = v_nik_compact
          AND r.work_date = v_work_date
          AND r.is_confirmed = true
      ) INTO v_is_hr_confirmed;

      IF v_is_hr_confirmed THEN
        v_skipped_hr_count := v_skipped_hr_count + 1;
        CONTINUE;
      END IF;

      v_target_id := COALESCE(NULLIF(trim(v_ev ->> 'id'), ''), 'ev-' || gen_random_uuid()::text);
      v_fp := COALESCE(
        NULLIF(trim(v_ev ->> 'fingerprint'), ''),
        v_nik_compact || '|' || to_char(v_work_date, 'YYYY-MM-DD') || '|' || v_src || '|' || COALESCE(v_ev ->> 'check_in', '') || '|' || COALESCE(v_ev ->> 'check_out', '') || '|' || COALESCE(v_ev ->> 'raw_code', '')
      );

      SELECT id INTO v_existing_id
      FROM public.attendance_raw_events
      WHERE id = v_target_id
         OR (
           upper(regexp_replace(employee_no, '\s+', '', 'g')) = v_nik_compact
           AND work_date = v_work_date
           AND source_type = v_src
         )
         OR fingerprint = v_fp
      ORDER BY CASE WHEN id = v_target_id THEN 0 ELSE 1 END
      LIMIT 1;

      IF v_existing_id IS NOT NULL THEN
        SELECT id INTO v_fp_conflict_id
        FROM public.attendance_raw_events
        WHERE fingerprint = v_fp
          AND id <> v_existing_id
        LIMIT 1;

        IF v_fp_conflict_id IS NOT NULL THEN
          v_fp := v_fp || '|' || v_existing_id;
        END IF;

        UPDATE public.attendance_raw_events
        SET
          batch_id = v_batch_id,
          source_priority = COALESCE((v_ev ->> 'source_priority')::integer, source_priority),
          employee_no = COALESCE(NULLIF(trim(v_ev ->> 'employee_no'), ''), employee_no),
          employee_name = COALESCE(NULLIF(trim(v_ev ->> 'employee_name'), ''), employee_name),
          check_in = COALESCE(v_ev ->> 'check_in', ''),
          check_out = COALESCE(v_ev ->> 'check_out', ''),
          raw_code = COALESCE(NULLIF(trim(v_ev ->> 'raw_code'), ''), raw_code),
          source_status = COALESCE(NULLIF(trim(v_ev ->> 'source_status'), ''), source_status),
          fingerprint = v_fp,
          is_exception = COALESCE((v_ev ->> 'is_exception')::boolean, false),
          exception_reason = NULLIF(COALESCE(v_ev ->> 'exception_reason', ''), ''),
          raw_payload = COALESCE(v_ev -> 'raw_payload', raw_payload, '{}'::jsonb)
        WHERE id = v_existing_id;

        v_updated_count := v_updated_count + 1;
      ELSE
        SELECT id INTO v_fp_conflict_id
        FROM public.attendance_raw_events
        WHERE fingerprint = v_fp
        LIMIT 1;

        IF v_fp_conflict_id IS NOT NULL THEN
          v_fp := v_fp || '|' || v_target_id;
        END IF;

        INSERT INTO public.attendance_raw_events (
          id,
          batch_id,
          source_type,
          source_priority,
          employee_no,
          employee_name,
          work_date,
          check_in,
          check_out,
          raw_code,
          source_status,
          fingerprint,
          is_exception,
          exception_reason,
          raw_payload
        )
        VALUES (
          v_target_id,
          v_batch_id,
          v_src,
          COALESCE((v_ev ->> 'source_priority')::integer, 1),
          COALESCE(v_ev ->> 'employee_no', ''),
          COALESCE(v_ev ->> 'employee_name', ''),
          v_work_date,
          COALESCE(v_ev ->> 'check_in', ''),
          COALESCE(v_ev ->> 'check_out', ''),
          COALESCE(v_ev ->> 'raw_code', 'M'),
          COALESCE(v_ev ->> 'source_status', 'M'),
          v_fp,
          COALESCE((v_ev ->> 'is_exception')::boolean, false),
          NULLIF(COALESCE(v_ev ->> 'exception_reason', ''), ''),
          COALESCE(v_ev -> 'raw_payload', '{}'::jsonb)
        )
        ON CONFLICT (id) DO UPDATE SET
          batch_id = EXCLUDED.batch_id,
          source_priority = EXCLUDED.source_priority,
          employee_no = EXCLUDED.employee_no,
          employee_name = EXCLUDED.employee_name,
          check_in = EXCLUDED.check_in,
          check_out = EXCLUDED.check_out,
          raw_code = EXCLUDED.raw_code,
          source_status = EXCLUDED.source_status,
          fingerprint = EXCLUDED.fingerprint,
          is_exception = EXCLUDED.is_exception,
          exception_reason = EXCLUDED.exception_reason,
          raw_payload = EXCLUDED.raw_payload;

        v_inserted_count := v_inserted_count + 1;
      END IF;
    END LOOP;
  END IF;

  IF jsonb_typeof(p_completed_keys) = 'array' THEN
    FOR v_key IN SELECT value FROM jsonb_array_elements(p_completed_keys)
    LOOP
      v_k_nik := upper(regexp_replace(COALESCE(v_key ->> 'employee_no', ''), '\s+', '', 'g'));
      v_k_date := NULLIF(trim(COALESCE(v_key ->> 'work_date', '')), '')::date;
      IF v_k_nik <> '' AND v_k_date IS NOT NULL THEN
        DELETE FROM public.staff_attendance_reviews
        WHERE upper(regexp_replace(employee_no, '\s+', '', 'g')) = v_k_nik
          AND work_date = v_k_date
          AND is_confirmed = false;
      END IF;
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'batch_id', v_batch_id,
    'inserted_count', v_inserted_count,
    'updated_count', v_updated_count,
    'skipped_hr_count', v_skipped_hr_count
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_attendance_events_for_dates(date, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_attendance_batch_rpc(jsonb, jsonb, jsonb) TO authenticated;

ANALYZE public.attendance_raw_events;
ANALYZE public.staff_attendance_reviews;
ANALYZE public.employees;

NOTIFY pgrst, 'reload schema';
