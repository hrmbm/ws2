-- ============================================================================
-- HR&GA Workspace v18 — Backend-First Attendance Engine, Canonical Identity
-- Aliases, 5 PM Multi-Tap Protection, Cross-Source Merge & Compute RPCs
-- ============================================================================

-- 1. Persistent NIK / Machine PIN / Exact Name Alias Registry
CREATE TABLE IF NOT EXISTS public.attendance_identity_aliases (
  id text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  raw_nik text NOT NULL DEFAULT '',
  raw_nik_compact text NOT NULL DEFAULT '',
  raw_name text NOT NULL DEFAULT '',
  raw_name_norm text NOT NULL DEFAULT '',
  source_type text NOT NULL DEFAULT '',
  employee_id uuid NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  target_employee_no text NOT NULL,
  target_employee_name text NOT NULL DEFAULT '',
  match_note text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_by text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_att_alias_nik_source
  ON public.attendance_identity_aliases (raw_nik_compact, source_type)
  WHERE is_active = true AND raw_nik_compact <> '';

CREATE INDEX IF NOT EXISTS idx_att_alias_name_source
  ON public.attendance_identity_aliases (raw_name_norm, source_type)
  WHERE is_active = true AND raw_name_norm <> '';

CREATE INDEX IF NOT EXISTS idx_att_alias_emp_id
  ON public.attendance_identity_aliases (employee_id);

CREATE INDEX IF NOT EXISTS idx_att_raw_emp_id_date
  ON public.attendance_raw_events (employee_id, work_date DESC);

ALTER TABLE public.attendance_identity_aliases ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS att_aliases_admin_all ON public.attendance_identity_aliases;
CREATE POLICY att_aliases_admin_all
  ON public.attendance_identity_aliases
  FOR ALL
  TO authenticated
  USING ((SELECT public.is_portal_admin()))
  WITH CHECK ((SELECT public.is_portal_admin()));

-- ----------------------------------------------------------------------------
-- 2. Pure Normalization, Reholz Code Mapping & Safe Punch-Folding Helpers
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.att_norm_nik(p_val text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT upper(regexp_replace(coalesce(p_val, ''), '\s+', '', 'g'));
$$;

CREATE OR REPLACE FUNCTION public.att_alnum_nik(p_val text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT upper(regexp_replace(coalesce(p_val, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

CREATE OR REPLACE FUNCTION public.att_norm_name(p_val text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT upper(regexp_replace(trim(coalesce(p_val, '')), '\s+', ' ', 'g'));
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
BEGIN
  IF v_s = '' OR v_s IN ('-', '—') OR v_s ~* '^belum\s+clock\s*(in|out)$' THEN
    RETURN '';
  END IF;
  v_m := regexp_match(v_s, '^(\d{1,2}):(\d{2})(?::(\d{2}))?$');
  IF v_m IS NULL THEN
    RETURN '';
  END IF;
  v_hh := v_m[1]::int;
  v_mm := v_m[2]::int;
  v_ss := coalesce(v_m[3], '0')::int;
  IF v_hh < 0 OR v_hh > 23 OR v_mm < 0 OR v_mm > 59 OR v_ss < 0 OR v_ss > 59 THEN
    RETURN '';
  END IF;
  RETURN lpad(v_hh::text, 2, '0') || ':' || lpad(v_mm::text, 2, '0') || ':' || lpad(v_ss::text, 2, '0');
END;
$$;

CREATE OR REPLACE FUNCTION public.att_time_to_seconds(p_val text)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_norm text := public.att_norm_time(p_val);
  v_parts text[];
BEGIN
  IF v_norm = '' THEN
    RETURN NULL;
  END IF;
  v_parts := string_to_array(v_norm, ':');
  RETURN (v_parts[1]::int * 3600) + (v_parts[2]::int * 60) + v_parts[3]::int;
END;
$$;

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
  IF v_c IN ('CT', 'CI') THEN
    RETURN 'CT';
  END IF;
  IF v_c IN ('I', 'ITB', 'BPJS') THEN
    RETURN 'I';
  END IF;
  IF v_c = 'PC' THEN
    RETURN 'PA';
  END IF;
  IF v_c IN ('A', 'T', 'PA', 'DS', 'PERLU_PEMERIKSAAN_HR') THEN
    RETURN v_c;
  END IF;
  -- Kode izin lain di luar daftar Reholz = Cuti Istimewa -> masuk CT
  RETURN 'CT';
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
  IF v_c IN ('CT', 'CI') THEN
    RETURN 'CT';
  END IF;
  IF v_c IN ('I', 'ITB', 'BPJS') THEN
    RETURN 'I';
  END IF;
  IF v_c = 'PC' THEN
    RETURN 'PA';
  END IF;
  IF v_c IN ('A', 'T', 'PA', 'DS', 'PERLU_PEMERIKSAAN_HR', '-', '—') THEN
    RETURN v_c;
  END IF;
  IF p_is_reholz THEN
    RETURN 'CT';
  END IF;
  RETURN v_c;
END;
$$;

CREATE OR REPLACE FUNCTION public.att_is_reholz_ket_ontime(p_payload jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT trim(coalesce(p_payload ->> 'ket', '')) ~* '^on\s*[\s_-]*time$';
$$;

-- Safe punch folding & re-upload merging:
--   - Repairs poisoned rows where check_in = check_out
--   - Prevents clustered afternoon/evening taps (>= 12:00:00, span < 60m, e.g. 17:01 & 17:03)
--     from ever populating check_in or overwriting an existing morning (< 12:00) check_in
--   - Merges morning (< 12:00) + afternoon (>= 12:00) across incremental uploads safely
CREATE OR REPLACE FUNCTION public.att_fold_and_merge_punches(
  p_old_in text,
  p_old_out text,
  p_inc_in text,
  p_inc_out text,
  p_punches jsonb DEFAULT NULL,
  p_source_type text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_old_in text := public.att_norm_time(p_old_in);
  v_old_out text := public.att_norm_time(p_old_out);
  v_inc_in text := public.att_norm_time(p_inc_in);
  v_inc_out text := public.att_norm_time(p_inc_out);

  v_all text[];
  v_in_list text[];
  v_out_list text[];
  v_min_t text;
  v_max_t text;
  v_min_sec int;
  v_max_sec int;
  v_first_dir text := '';

  v_merged_in text;
  v_merged_out text;
  v_promoted_out text := '';
  v_is_authoritative boolean := coalesce(p_source_type, '') IN ('laporan_absensi_sync', 'radin_xlsx');
BEGIN
  -- 1. Sanitize duplicate same-timestamp pair in old row
  IF v_old_in <> '' AND v_old_in = v_old_out THEN
    IF v_old_in >= '12:00:00' THEN
      v_old_in := '';
    ELSE
      v_old_out := '';
    END IF;
  END IF;

  -- 2. Sanitize duplicate same-timestamp pair in pre-folded incoming pair
  IF v_inc_in <> '' AND v_inc_in = v_inc_out THEN
    IF v_inc_in >= '12:00:00' THEN
      v_inc_in := '';
    ELSE
      v_inc_out := '';
    END IF;
  END IF;

  -- Also sanitize clustered evening pre-folded pair (e.g. 17:01 / 17:03)
  IF v_inc_in <> '' AND v_inc_out <> '' AND v_inc_in >= '12:00:00' AND v_inc_out >= '12:00:00' THEN
    v_min_sec := public.att_time_to_seconds(v_inc_in);
    v_max_sec := public.att_time_to_seconds(v_inc_out);
    IF v_min_sec IS NOT NULL AND v_max_sec IS NOT NULL AND abs(v_max_sec - v_min_sec) < 3600 THEN
      v_inc_out := greatest(v_inc_in, v_inc_out);
      v_inc_in := '';
    END IF;
  END IF;

  -- 3. Fold raw punch array if provided and explicit incoming pair isn't already split
  IF jsonb_typeof(p_punches) = 'array' AND jsonb_array_length(p_punches) > 0 THEN
    WITH raw_p AS (
      SELECT DISTINCT
        public.att_norm_time(coalesce(x ->> 'time', x ->> 'punch_time', '')) AS t,
        upper(trim(coalesce(x ->> 'direction', ''))) AS dir
      FROM jsonb_array_elements(p_punches) AS x
    ),
    valid_p AS (
      SELECT t, dir FROM raw_p WHERE t <> ''
    )
    SELECT
      array_agg(DISTINCT t ORDER BY t),
      array_agg(DISTINCT t ORDER BY t) FILTER (WHERE dir = 'IN'),
      array_agg(DISTINCT t ORDER BY t) FILTER (WHERE dir = 'OUT'),
      (SELECT dir FROM valid_p ORDER BY t ASC LIMIT 1)
    INTO v_all, v_in_list, v_out_list, v_first_dir
    FROM valid_p;

    IF array_length(v_all, 1) >= 1 THEN
      v_min_t := v_all[1];
      v_max_t := v_all[array_length(v_all, 1)];
      v_min_sec := public.att_time_to_seconds(v_min_t);
      v_max_sec := public.att_time_to_seconds(v_max_t);

      IF array_length(v_all, 1) = 1 THEN
        IF v_first_dir = 'OUT' OR v_min_t >= '15:00:00' OR (v_first_dir <> 'IN' AND v_min_t >= '12:00:00') THEN
          IF v_inc_out = '' OR v_min_t > v_inc_out THEN v_inc_out := v_min_t; END IF;
        ELSE
          IF v_inc_in = '' OR v_min_t < v_inc_in THEN v_inc_in := v_min_t; END IF;
        END IF;
      ELSIF v_min_t >= '12:00:00' AND (v_max_sec - v_min_sec) < 3600 THEN
        -- Clustered evening taps (e.g. 17:01 & 17:03) => check_out ONLY, never overwrite morning check_in
        v_inc_in := '';
        v_inc_out := greatest(v_inc_out, v_max_t);
      ELSIF v_min_t < '12:00:00' AND v_max_t < '12:00:00' AND (v_max_sec - v_min_sec) < 3600 THEN
        -- Clustered morning taps (e.g. 07:19 & 07:20) => earliest check_in ONLY
        v_inc_in := CASE WHEN v_inc_in = '' THEN v_min_t ELSE least(v_inc_in, v_min_t) END;
      ELSIF (v_max_sec - v_min_sec) >= 3600 THEN
        v_inc_in := CASE WHEN v_inc_in = '' THEN v_min_t ELSE least(v_inc_in, v_min_t) END;
        v_inc_out := CASE WHEN v_inc_out = '' THEN v_max_t ELSE greatest(v_inc_out, v_max_t) END;
      ELSE
        -- Short < 1h span mid-day with both taps
        IF v_max_t >= '15:00:00' THEN
          v_inc_in := '';
          v_inc_out := greatest(v_inc_out, v_max_t);
        ELSE
          v_inc_in := CASE WHEN v_inc_in = '' THEN v_min_t ELSE least(v_inc_in, v_min_t) END;
        END IF;
      END IF;
    END IF;
  END IF;

  -- 4. Merge sanitized (old_in, old_out) + folded (inc_in, inc_out)
  v_merged_in := v_old_in;
  v_merged_out := v_old_out;

  -- Handle case where old row held a poisoned >=12:00 check_in (with blank out) & morning check_in arrives later
  IF v_old_in <> '' AND v_old_in >= '12:00:00' AND v_inc_in <> '' AND v_inc_in < '12:00:00' THEN
    v_promoted_out := v_old_in;
    v_merged_in := v_inc_in;
  ELSIF v_old_in <> '' AND v_old_in < '12:00:00' THEN
    -- Preserve morning check_in; never let >=12:00 incoming check_in replace morning punch!
    IF v_inc_in <> '' AND v_inc_in < '12:00:00' THEN
      v_merged_in := CASE WHEN v_is_authoritative THEN v_inc_in ELSE least(v_old_in, v_inc_in) END;
    ELSIF v_inc_in <> '' AND v_inc_in >= '12:00:00' THEN
      -- Demote accidental evening check_in into check_out candidate
      v_promoted_out := v_inc_in;
    END IF;
  ELSE
    -- v_old_in is empty or >= 12:00
    IF v_inc_in <> '' THEN
      IF v_inc_in >= '12:00:00' AND v_old_in >= '12:00:00' THEN
        IF abs(public.att_time_to_seconds(v_inc_in) - public.att_time_to_seconds(v_old_in)) < 3600 THEN
          v_promoted_out := greatest(v_old_in, v_inc_in);
          v_merged_in := '';
        END IF;
      ELSE
        v_merged_in := v_inc_in;
      END IF;
    ELSIF v_old_in >= '15:00:00' AND (v_inc_out <> '' OR v_old_out = '') THEN
      -- Self-heal lonely >=15:00 timestamp stored previously in check_in
      v_promoted_out := v_old_in;
      v_merged_in := '';
    END IF;
  END IF;

  -- Merge check_out (greatest non-overnight time; preserve authoritative sync/radin out when paired with morning in)
  IF v_promoted_out <> '' THEN
    v_merged_out := CASE WHEN v_merged_out = '' THEN v_promoted_out ELSE greatest(v_merged_out, v_promoted_out) END;
  END IF;

  IF v_inc_out <> '' THEN
    IF v_merged_out = '' THEN
      v_merged_out := v_inc_out;
    ELSIF v_is_authoritative AND v_inc_in <> '' AND v_inc_in < '12:00:00' THEN
      v_merged_out := greatest(v_merged_out, v_inc_out);
    ELSIF v_inc_out < '06:00:00' AND v_merged_in >= '06:00:00' AND v_merged_out >= '06:00:00' THEN
      -- Overnight overtime checkout (00:00..05:59) supersedes same-evening earlier tap
      v_merged_out := v_inc_out;
    ELSIF v_merged_out < '06:00:00' AND v_merged_in >= '06:00:00' AND v_inc_out >= '06:00:00' THEN
      -- Keep existing overnight checkout
      v_merged_out := v_merged_out;
    ELSE
      v_merged_out := greatest(v_merged_out, v_inc_out);
    END IF;
  END IF;

  -- Also check if v_old_in was promoted / matches v_merged_out
  IF v_merged_in <> '' AND v_merged_in = v_merged_out THEN
    IF v_merged_in >= '12:00:00' THEN
      v_merged_in := '';
    ELSE
      v_merged_out := '';
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'check_in', coalesce(v_merged_in, ''),
    'check_out', coalesce(v_merged_out, '')
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. 3-Tier Canonical Identity Resolver
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resolve_attendance_employee(
  p_raw_nik text,
  p_raw_name text,
  p_source_type text DEFAULT ''
)
RETURNS TABLE (
  employee_id uuid,
  employee_no text,
  full_name text,
  department text,
  "position" text,
  home_base text,
  company_entity text,
  join_date date,
  resolution_tier text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_nik_compact text := public.att_norm_nik(p_raw_nik);
  v_nik_alnum text := public.att_alnum_nik(p_raw_nik);
  v_name_norm text := public.att_norm_name(p_raw_name);
  v_src text := trim(coalesce(p_source_type, ''));
  v_emp record;
  v_match_cnt int := 0;
BEGIN
  -- Tier 1A: Exact compact NIK (whitespace stripped, case insensitive)
  IF v_nik_compact <> '' THEN
    SELECT e.id, e.employee_no, e.full_name, e.department, e.position, e.home_base, e.company_entity, e.join_date
    INTO v_emp
    FROM public.employees e
    WHERE public.att_norm_nik(e.employee_no) = v_nik_compact
    ORDER BY e.created_at ASC
    LIMIT 1;

    IF FOUND THEN
      RETURN QUERY SELECT v_emp.id, v_emp.employee_no, v_emp.full_name, v_emp.department, v_emp.position, v_emp.home_base, v_emp.company_entity, v_emp.join_date, 'tier1_exact_nik'::text;
      RETURN;
    END IF;
  END IF;

  -- Tier 2: Explicit persistent alias registry (NIK compact first, then exact source name if scoped)
  IF v_nik_compact <> '' THEN
    SELECT e.id, e.employee_no, e.full_name, e.department, e.position, e.home_base, e.company_entity, e.join_date
    INTO v_emp
    FROM public.attendance_identity_aliases a
    JOIN public.employees e
      ON (a.employee_id IS NOT NULL AND e.id = a.employee_id)
      OR (a.employee_id IS NULL AND public.att_norm_nik(e.employee_no) = public.att_norm_nik(a.target_employee_no))
    WHERE a.is_active = true
      AND a.raw_nik_compact = v_nik_compact
      AND (a.source_type = '' OR a.source_type = v_src)
    ORDER BY CASE WHEN a.source_type = v_src THEN 0 ELSE 1 END, a.updated_at DESC
    LIMIT 1;

    IF FOUND THEN
      RETURN QUERY SELECT v_emp.id, v_emp.employee_no, v_emp.full_name, v_emp.department, v_emp.position, v_emp.home_base, v_emp.company_entity, v_emp.join_date, 'tier2_alias_nik'::text;
      RETURN;
    END IF;
  END IF;

  IF v_name_norm <> '' THEN
    SELECT e.id, e.employee_no, e.full_name, e.department, e.position, e.home_base, e.company_entity, e.join_date
    INTO v_emp
    FROM public.attendance_identity_aliases a
    JOIN public.employees e
      ON (a.employee_id IS NOT NULL AND e.id = a.employee_id)
      OR (a.employee_id IS NULL AND public.att_norm_nik(e.employee_no) = public.att_norm_nik(a.target_employee_no))
    WHERE a.is_active = true
      AND a.raw_nik_compact = ''
      AND a.raw_name_norm = v_name_norm
      AND (a.source_type = '' OR a.source_type = v_src)
    ORDER BY CASE WHEN a.source_type = v_src THEN 0 ELSE 1 END, a.updated_at DESC
    LIMIT 1;

    IF FOUND THEN
      RETURN QUERY SELECT v_emp.id, v_emp.employee_no, v_emp.full_name, v_emp.department, v_emp.position, v_emp.home_base, v_emp.company_entity, v_emp.join_date, 'tier2_alias_name'::text;
      RETURN;
    END IF;
  END IF;

  -- Tier 1B: Unambiguous alphanumeric NIK match (punctuation ignored, skipping vendor S-MBM IDs)
  IF v_nik_alnum <> '' AND v_nik_alnum !~ '^SMBM' THEN
    SELECT COUNT(*)
    INTO v_match_cnt
    FROM public.employees e
    WHERE public.att_alnum_nik(e.employee_no) = v_nik_alnum;

    IF v_match_cnt = 1 THEN
      SELECT e.id, e.employee_no, e.full_name, e.department, e.position, e.home_base, e.company_entity, e.join_date
      INTO v_emp
      FROM public.employees e
      WHERE public.att_alnum_nik(e.employee_no) = v_nik_alnum
      LIMIT 1;
      RETURN QUERY SELECT v_emp.id, v_emp.employee_no, v_emp.full_name, v_emp.department, v_emp.position, v_emp.home_base, v_emp.company_entity, v_emp.join_date, 'tier1_alnum_nik'::text;
      RETURN;
    END IF;
  END IF;

  -- Tier 3: Safe unique full-name match (exclude vendor/security S-MBM-* prefix so single names never mis-link)
  IF v_name_norm <> ''
     AND v_nik_compact !~ '^S-?MBM'
     AND (length(v_name_norm) >= 8 OR array_length(regexp_split_to_array(v_name_norm, '\s+'), 1) >= 2) THEN
    SELECT COUNT(*)
    INTO v_match_cnt
    FROM public.employees e
    WHERE public.att_norm_name(e.full_name) = v_name_norm;

    IF v_match_cnt = 1 THEN
      SELECT e.id, e.employee_no, e.full_name, e.department, e.position, e.home_base, e.company_entity, e.join_date
      INTO v_emp
      FROM public.employees e
      WHERE public.att_norm_name(e.full_name) = v_name_norm
      LIMIT 1;
      RETURN QUERY SELECT v_emp.id, v_emp.employee_no, v_emp.full_name, v_emp.department, v_emp.position, v_emp.home_base, v_emp.company_entity, v_emp.join_date, 'tier3_unique_name'::text;
      RETURN;
    END IF;
  END IF;

  RETURN;
END;
$$;

-- Seed initial confirmed cross-system aliases (safe & idempotent)
INSERT INTO public.attendance_identity_aliases (
  id, raw_nik, raw_nik_compact, raw_name, raw_name_norm, source_type,
  employee_id, target_employee_no, target_employee_name, match_note, created_by
)
SELECT
  'alias-kt130201-kt120509',
  'KT 130201',
  'KT130201',
  'BUDI HARTOYO',
  'BUDI HARTOYO',
  '',
  e.id,
  e.employee_no,
  e.full_name,
  'Sinkron NIK mesin KT 130201 ke KT 120509',
  'SYSTEM_MIGRATION_V18'
FROM public.employees e
WHERE public.att_norm_nik(e.employee_no) = 'KT120509'
ON CONFLICT (raw_nik_compact, source_type) WHERE is_active = true AND raw_nik_compact <> '' DO UPDATE SET
  employee_id = EXCLUDED.employee_id,
  target_employee_no = EXCLUDED.target_employee_no,
  target_employee_name = EXCLUDED.target_employee_name,
  updated_at = now();

INSERT INTO public.attendance_identity_aliases (
  id, raw_nik, raw_nik_compact, raw_name, raw_name_norm, source_type,
  employee_id, target_employee_no, target_employee_name, match_note, created_by
)
SELECT
  'alias-sfrd2345-st260903',
  'SFRD2345',
  'SFRD2345',
  'SAMSUL HARIYADI',
  'SAMSUL HARIYADI',
  '',
  e.id,
  e.employee_no,
  e.full_name,
  'Sinkron NIK sync SFRD2345 ke ST 260903',
  'SYSTEM_MIGRATION_V18'
FROM public.employees e
WHERE public.att_norm_nik(e.employee_no) = 'ST260903'
ON CONFLICT (raw_nik_compact, source_type) WHERE is_active = true AND raw_nik_compact <> '' DO UPDATE SET
  employee_id = EXCLUDED.employee_id,
  target_employee_no = EXCLUDED.target_employee_no,
  target_employee_name = EXCLUDED.target_employee_name,
  updated_at = now();

-- ----------------------------------------------------------------------------
-- 4. Backend-First Batch Ingestion RPC (Identity + Punch Folding + Upsert)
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
  v_emp record;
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

    -- Resolve identity once per distinct (raw_nik, raw_name, source_type)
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
        -- Insert brand new event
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

  -- Finalize or accumulate batch summary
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
-- 5. Retroactive Exception Mapper & Persistent Alias Creator RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.map_attendance_identity_rpc(
  p_event_id text,
  p_target_employee_no text,
  p_save_alias boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_allowed boolean := false;
  v_ev record;
  v_emp record;
  v_raw_nik text;
  v_raw_nik_compact text;
  v_raw_name text;
  v_raw_name_norm text;
  v_target_compact text := public.att_norm_nik(p_target_employee_no);

  v_item record;
  v_existing record;
  v_merged jsonb;
  v_fp text;
  v_fp_conflict text;
  v_new_in text;
  v_new_out text;
  v_resolved_count int := 0;
  v_merged_count int := 0;
  v_is_pre_join boolean := false;
BEGIN
  SELECT public.is_portal_admin() INTO v_allowed;
  IF NOT COALESCE(v_allowed, false) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_ev FROM public.attendance_raw_events WHERE id = p_event_id LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found: %', p_event_id USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_emp
  FROM public.employees
  WHERE public.att_norm_nik(employee_no) = v_target_compact
  LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target employee NIK not found: %', p_target_employee_no USING ERRCODE = 'P0002';
  END IF;

  v_raw_nik := trim(coalesce(v_ev.employee_no, ''));
  v_raw_nik_compact := public.att_norm_nik(v_raw_nik);
  v_raw_name := trim(coalesce(v_ev.employee_name, ''));
  v_raw_name_norm := public.att_norm_name(v_raw_name);

  IF COALESCE(p_save_alias, true) AND v_raw_nik_compact <> '' AND v_raw_nik_compact <> v_target_compact THEN
    INSERT INTO public.attendance_identity_aliases (
      id, raw_nik, raw_nik_compact, raw_name, raw_name_norm, source_type,
      employee_id, target_employee_no, target_employee_name, match_note, created_by
    )
    VALUES (
      'alias-' || substr(md5(v_raw_nik_compact || '->' || v_target_compact), 1, 16),
      v_raw_nik,
      v_raw_nik_compact,
      v_raw_name,
      v_raw_name_norm,
      '',
      v_emp.id,
      v_emp.employee_no,
      v_emp.full_name,
      'Dipetakan dari Exception Queue UI',
      'HR_ADMIN'
    )
    ON CONFLICT (raw_nik_compact, source_type) WHERE is_active = true AND raw_nik_compact <> '' DO UPDATE SET
      employee_id = EXCLUDED.employee_id,
      target_employee_no = EXCLUDED.target_employee_no,
      target_employee_name = EXCLUDED.target_employee_name,
      raw_name = COALESCE(NULLIF(EXCLUDED.raw_name, ''), public.attendance_identity_aliases.raw_name),
      raw_name_norm = COALESCE(NULLIF(EXCLUDED.raw_name_norm, ''), public.attendance_identity_aliases.raw_name_norm),
      updated_at = now();
  END IF;

  -- Retroactively resolve this row + all sibling exception rows matching raw_nik_compact (+ name when generic)
  FOR v_item IN
    SELECT *
    FROM public.attendance_raw_events e
    WHERE e.id = p_event_id
       OR (
         e.is_exception = true
         AND v_raw_nik_compact <> ''
         AND public.att_norm_nik(e.employee_no) = v_raw_nik_compact
         AND (v_raw_name_norm = '' OR public.att_norm_name(e.employee_name) = v_raw_name_norm)
       )
    ORDER BY e.work_date ASC, e.id ASC
  LOOP
    v_is_pre_join := (v_emp.join_date IS NOT NULL AND v_item.work_date < v_emp.join_date);

    SELECT e.* INTO v_existing
    FROM public.attendance_raw_events e
    WHERE e.id <> v_item.id
      AND e.work_date = v_item.work_date
      AND e.source_type = v_item.source_type
      AND (
        public.att_norm_nik(e.employee_no) = v_target_compact
        OR e.employee_id = v_emp.id
      )
    ORDER BY (CASE WHEN e.check_in <> '' THEN 1 ELSE 0 END + CASE WHEN e.check_out <> '' THEN 1 ELSE 0 END) DESC
    LIMIT 1;

    IF FOUND THEN
      v_merged := public.att_fold_and_merge_punches(
        v_existing.check_in, v_existing.check_out,
        v_item.check_in, v_item.check_out,
        NULL,
        v_item.source_type
      );
      v_new_in := COALESCE(v_merged ->> 'check_in', '');
      v_new_out := COALESCE(v_merged ->> 'check_out', '');
      v_fp := v_target_compact || '|' || to_char(v_existing.work_date, 'YYYY-MM-DD') || '|' || v_existing.source_type || '|' || v_new_in || '|' || v_new_out || '|' || COALESCE(v_existing.raw_code, '');
      SELECT id INTO v_fp_conflict FROM public.attendance_raw_events WHERE fingerprint = v_fp AND id <> v_existing.id AND id <> v_item.id LIMIT 1;
      IF v_fp_conflict IS NOT NULL THEN
        v_fp := v_fp || '|' || v_existing.id;
      END IF;

      -- Delete duplicate exception row first to free fingerprint if identical
      DELETE FROM public.attendance_raw_events WHERE id = v_item.id;

      UPDATE public.attendance_raw_events
      SET
        employee_id = v_emp.id,
        employee_no = v_emp.employee_no,
        employee_name = v_emp.full_name,
        check_in = v_new_in,
        check_out = v_new_out,
        fingerprint = v_fp,
        is_exception = v_is_pre_join,
        exception_reason = CASE WHEN v_is_pre_join THEN 'Absensi sebelum Tgl Masuk (' || to_char(v_emp.join_date, 'YYYY-MM-DD') || ')' ELSE NULL END,
        raw_payload = COALESCE(v_existing.raw_payload, '{}'::jsonb) || COALESCE(v_item.raw_payload, '{}'::jsonb)
      WHERE id = v_existing.id;

      v_merged_count := v_merged_count + 1;
    ELSE
      v_merged := public.att_fold_and_merge_punches(
        v_item.check_in, v_item.check_out,
        '', '', NULL, v_item.source_type
      );
      v_new_in := COALESCE(v_merged ->> 'check_in', '');
      v_new_out := COALESCE(v_merged ->> 'check_out', '');
      v_fp := v_target_compact || '|' || to_char(v_item.work_date, 'YYYY-MM-DD') || '|' || v_item.source_type || '|' || v_new_in || '|' || v_new_out || '|' || COALESCE(v_item.raw_code, '');
      SELECT id INTO v_fp_conflict FROM public.attendance_raw_events WHERE fingerprint = v_fp AND id <> v_item.id LIMIT 1;
      IF v_fp_conflict IS NOT NULL THEN
        v_fp := v_fp || '|' || v_item.id;
      END IF;

      UPDATE public.attendance_raw_events
      SET
        employee_id = v_emp.id,
        employee_no = v_emp.employee_no,
        employee_name = v_emp.full_name,
        check_in = v_new_in,
        check_out = v_new_out,
        fingerprint = v_fp,
        is_exception = v_is_pre_join,
        exception_reason = CASE WHEN v_is_pre_join THEN 'Absensi sebelum Tgl Masuk (' || to_char(v_emp.join_date, 'YYYY-MM-DD') || ')' ELSE NULL END
      WHERE id = v_item.id;

      v_resolved_count := v_resolved_count + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'target_employee_no', v_emp.employee_no,
    'target_employee_name', v_emp.full_name,
    'resolved_count', v_resolved_count,
    'merged_count', v_merged_count
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. Consolidated Backend Staff Attendance Computation RPC (Cross-Source Merge)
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
  IF jsonb_typeof(v_att -> 'mealExceptions') = 'array' THEN
    SELECT COALESCE(array_agg(public.att_norm_nik(x ->> 'employee_no')), ARRAY[]::text[])
    INTO v_excluded_att_niks
    FROM jsonb_array_elements(v_att -> 'mealExceptions') AS x
    WHERE COALESCE((x ->> 'excludeAttendance')::boolean, false) = true
      AND trim(COALESCE(x ->> 'employee_no', '')) <> '';
  END IF;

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
    WHERE upper(coalesce(e.employee_no, '')) NOT LIKE '%ADMIN%'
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
      AND (
        v_entity = 'ALL'
        OR (v_entity = 'REHOLZ' AND upper(coalesce(e.company_entity, '') || ' ' || coalesce(e.department, '')) ~* '(REHOLZ|RADIN|RML)')
        OR (v_entity = 'MITRA' AND upper(coalesce(e.company_entity, '') || ' ' || coalesce(e.department, '')) !~* '(REHOLZ|RADIN|RML)')
      )
  ),
  -- Cross-source merged events per (nik_key, work_date)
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

      -- Resolve schedule start / end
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

      COALESCE(NULLIF(public.att_norm_time(rv.check_in_time), ''), me.ev_in, '') AS check_in,
      COALESCE(NULLIF(public.att_norm_time(rv.check_out_time), ''), me.ev_out, '') AS check_out,
      (me.nik_key IS NOT NULL) AS has_ev,
      COALESCE(me.best_source_type, '') AS ev_source_type,
      COALESCE(me.best_raw_code, '') AS ev_raw_code,
      COALESCE(me.best_source_status, '') AS ev_source_status,
      ((se.company_entity = 'REHOLZ' OR COALESCE(me.ev_is_reholz, false)) AND COALESCE(me.reholz_ontime, false)) AS reholz_ontime,
      (se.company_entity = 'REHOLZ' OR COALESCE(me.ev_is_reholz, false)) AS is_reholz_day,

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
    LEFT JOIN public.employee_leave_balances lb ON public.att_norm_nik(lb.employee_no) = se.nik_key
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
      -- Cutoffs (in seconds)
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
        WHEN e.has_rev AND NOT e.rev_is_confirmed AND e.rev_final_code = 'PERLU_PEMERIKSAAN_HR' THEN 'PERLU_PEMERIKSAAN_HR'
        WHEN e.has_ev THEN
          CASE
            WHEN e.raw_norm_code IN ('S', 'I', 'A', 'CT', 'L', 'DS') THEN e.raw_norm_code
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
            ELSE v_auto_no_punch
          END
        WHEN e.has_rev AND COALESCE(e.rev_final_code, '') <> '' THEN public.att_normalize_staff_code(e.rev_final_code, e.is_reholz_day)
        WHEN e.is_off_day THEN 'L'
        ELSE v_auto_no_punch
      END AS final_code
    FROM evaluated_days e
  ),
  day_final AS (
    SELECT
      d.*,
      (v_preserve_confirmed AND d.rev_is_confirmed AND COALESCE(d.rev_final_code, '') <> '' AND NOT d.is_pre_join) AS is_confirmed_day,
      (NOT d.is_pre_join AND (
        (d.final_code = 'PERLU_PEMERIKSAAN_HR')
      )) AS needs_review_day,
      -- Overtime hours (anchor 17:00 on Saturdays too, overnight rollover)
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
      -- Meal eligibility
      CASE
        WHEN df.is_pre_join THEN false
        WHEN df.has_meal_ov THEN (df.ov_eligible AND (CASE WHEN df.is_saturday THEN CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_sa_amt ELSE v_sat_meal_amt END ELSE CASE WHEN df.meal_ex_mode = 'custom_amount' THEN df.meal_ex_wd_amt ELSE v_meal_amt END END) > 0)
        WHEN df.meal_ex_mode = 'none' THEN false
        WHEN NOT v_meal_enabled THEN false
        WHEN df.final_code IN ('S', 'I', 'A', 'CT', 'DS') THEN false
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
        WHEN df.final_code IN ('S', 'I', 'A', 'CT', 'DS') THEN 0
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
        WHEN df.final_code IN ('S', 'I', 'A', 'CT', 'DS') THEN 'Status ' || df.final_code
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
      -- Ekstra meal amount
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
          'review_reason', dm.rev_reason,
          'source_type', CASE WHEN dm.ev_source_type <> '' THEN dm.ev_source_type WHEN dm.is_off_day THEN 'calendar' ELSE 'none' END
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
            'T', pe.cnt_t, 'PA', pe.cnt_pa, 'CT', pe.cnt_ct, 'L', pe.cnt_l,
            'DS', pe.cnt_ds, 'PENDING', pe.cnt_pending
          ),
          'totalPresent', (pe.cnt_h + pe.cnt_t + pe.cnt_pa + pe.cnt_ds),
          'totalHadir', round((pe.cnt_h + pe.cnt_t + pe.cnt_pa + pe.cnt_ds + pe.cnt_ct)::numeric, 2),
          'absenPotong', pe.cnt_a,
          'totalPotonganHari', round((pe.cnt_a + pe.cnt_t * v_late_weight)::numeric, 2),
          'bobotKetidakhadiran', round((pe.cnt_a + pe.cnt_s + pe.cnt_i + pe.cnt_t * v_late_weight)::numeric, 2),
          'effectivePaidDays', round(LEAST(v_max_paid_cap, GREATEST(0::numeric, (pe.cnt_h + pe.cnt_t + pe.cnt_pa + pe.cnt_ds + pe.cnt_ct) - (pe.cnt_a + pe.cnt_t * v_late_weight)))::numeric, 2),
          'presencePct', CASE
            WHEN (CASE WHEN pe.scheduled_days > 0 THEN LEAST(pe.scheduled_days::numeric, v_work_basis) ELSE v_work_basis END) > 0
              THEN round(((pe.cnt_h + pe.cnt_t + pe.cnt_pa + pe.cnt_ds + pe.cnt_ct)::numeric / (CASE WHEN pe.scheduled_days > 0 THEN LEAST(pe.scheduled_days::numeric, v_work_basis) ELSE v_work_basis END)) * 10000) / 100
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
-- 7. Consolidated Backend Staff Meal Allowance & Ekstra Meal Report RPC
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
  v_settings jsonb := '{}'::jsonb;
  v_att jsonb := '{}'::jsonb;
  v_anchor date := COALESCE(p_anchor_date, (now() AT TIME ZONE 'Asia/Jakarta')::date);
  v_start_dow int := 5;
  v_length_days int := 7;
  v_back_days int := 0;
  v_start_date date;
  v_end_date date;
  v_entity text := upper(coalesce(nullif(trim(p_entity), ''), 'ALL'));

  v_meal_amt int := 10000;
  v_sat_amt int := 7500;
  v_none_ex_niks text[] := ARRAY[]::text[];
  v_none_ex_names text[] := ARRAY[]::text[];
  v_exempt_reholz_sby boolean := true;
  v_meal_exc_managed boolean := false;

  v_computed jsonb;
  v_day_names text[] := ARRAY['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  v_day_full text[] := ARRAY['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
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

  SELECT value -> 'attendance' INTO v_att
  FROM public.portal_settings
  WHERE key = 'hrga_ops_settings_v1'
  LIMIT 1;

  v_att := COALESCE(v_att, '{}'::jsonb);
  v_start_dow := GREATEST(0, LEAST(6, COALESCE((v_att ->> 'mealPeriodStartDay')::int, 5)));
  v_length_days := GREATEST(1, LEAST(14, COALESCE((v_att ->> 'mealPeriodLengthDays')::int, 7)));
  v_back_days := ((EXTRACT(DOW FROM v_anchor)::int - v_start_dow + 7) % 7);
  v_start_date := v_anchor - v_back_days;
  v_end_date := v_start_date + (v_length_days - 1);

  v_meal_amt := GREATEST(0, COALESCE((v_att ->> 'mealAllowanceAmount')::int, 10000));
  v_sat_amt := GREATEST(0, COALESCE((v_att ->> 'saturdayMealAllowanceAmount')::int, 7500));
  v_exempt_reholz_sby := COALESCE((v_att ->> 'exemptReholzSurabayaFromMeal')::boolean, true);
  v_meal_exc_managed := COALESCE((v_att ->> 'mealExceptionsManaged')::boolean, false);

  IF jsonb_typeof(v_att -> 'mealExceptions') = 'array' THEN
    SELECT
      COALESCE(array_agg(public.att_norm_nik(x ->> 'employee_no')) FILTER (WHERE trim(coalesce(x ->> 'employee_no', '')) <> ''), ARRAY[]::text[]),
      COALESCE(array_agg(public.att_norm_name(x ->> 'full_name')) FILTER (WHERE trim(coalesce(x ->> 'full_name', '')) <> ''), ARRAY[]::text[])
    INTO v_none_ex_niks, v_none_ex_names
    FROM jsonb_array_elements(v_att -> 'mealExceptions') AS x
    WHERE COALESCE(x ->> 'mode', 'none') = 'none'
      AND NOT COALESCE((x ->> 'includeEkstraMeal')::boolean, false);
  END IF;

  v_computed := public.get_staff_attendance_computed_rpc(v_start_date, v_end_date, v_entity);

  WITH custom_ex AS (
    SELECT
      public.att_norm_nik(x ->> 'employee_no') AS ex_nik,
      public.att_norm_name(x ->> 'full_name') AS ex_name,
      x AS obj
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(v_att -> 'mealExceptions') = 'array' THEN v_att -> 'mealExceptions' ELSE '[]'::jsonb END
    ) AS x
  ),
  raw_rows AS (
    SELECT
      s,
      public.att_norm_nik(s ->> 'employee_no') AS nk,
      public.att_norm_name(s ->> 'employee_name') AS nm,
      upper(coalesce(s ->> 'company_entity', '') || ' ' || coalesce(s ->> 'department', '')) ~* '(REHOLZ|RADIN|RML)' AS is_reholz,
      upper(coalesce(s ->> 'home_base', '')) ~* '(SURABAYA|SBY)' AS is_sby
    FROM jsonb_array_elements(COALESCE(v_computed -> 'summaries', '[]'::jsonb)) AS s
  ),
  eligible_staff AS (
    SELECT
      r.s,
      (SELECT ce.obj FROM custom_ex ce WHERE (ce.ex_nik <> '' AND ce.ex_nik = r.nk) OR (ce.ex_name <> '' AND ce.ex_name = r.nm) LIMIT 1) AS meal_ex
    FROM raw_rows r
    WHERE NOT (r.nk = ANY(v_none_ex_niks) OR r.nm = ANY(v_none_ex_names))
      AND NOT (NOT v_meal_exc_managed AND v_exempt_reholz_sby AND r.is_reholz AND r.is_sby)
  ),
  emp_meal AS (
    SELECT
      es.s ->> 'employee_no' AS employee_no,
      es.s ->> 'employee_name' AS employee_name,
      es.s ->> 'department' AS department,
      es.s ->> 'home_base' AS home_base,
      es.s ->> 'company_entity' AS company_entity,
      es.meal_ex,
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'work_date', d ->> 'work_date',
            'dayShort', d ->> 'dayShort',
            'dayNum', (d ->> 'dayNum')::int,
            'dow', EXTRACT(DOW FROM (d ->> 'work_date')::date)::int,
            'isOffDay', (d ->> 'isOffDay')::boolean,
            'check_in', COALESCE(d ->> 'check_in', ''),
            'check_out', COALESCE(d ->> 'check_out', ''),
            'scheduleStart', COALESCE(d ->> 'scheduleStart', ''),
            'scheduleEnd', COALESCE(d ->> 'scheduleEnd', ''),
            'attCode', CASE WHEN COALESCE(d ->> 'code', '') = 'PERLU_PEMERIKSAAN_HR' THEN '' WHEN COALESCE(d ->> 'code', '') <> '' THEN d ->> 'code' WHEN (d ->> 'isOffDay')::boolean THEN 'L' ELSE '' END,
            'eligible', COALESCE((d ->> 'getsMealAllowance')::boolean, false),
            'amount', COALESCE((d ->> 'mealAmount')::int, 0),
            'overtimeHours', COALESCE((d ->> 'overtimeHours')::numeric, 0),
            'ekstraMealAmount', COALESCE((d ->> 'ekstraMealAmount')::int, 0),
            'combinedAmount', COALESCE((d ->> 'mealAmount')::int, 0) + COALESCE((d ->> 'ekstraMealAmount')::int, 0),
            'overridden', COALESCE((d ->> 'mealOverridden')::boolean, false),
            'reason', COALESCE(d ->> 'mealReason', '')
          )
          ORDER BY (d ->> 'work_date')
        )
        FROM jsonb_array_elements(es.s -> 'days') AS d
      ) AS days_arr
    FROM eligible_staff es
  ),
  emp_totals AS (
    SELECT
      em.*,
      COALESCE((SELECT count(*) FROM jsonb_array_elements(em.days_arr) x WHERE (x ->> 'eligible')::boolean), 0)::int AS total_eligible_days,
      COALESCE((SELECT sum((x ->> 'amount')::int) FROM jsonb_array_elements(em.days_arr) x), 0)::int AS total_amount,
      COALESCE((SELECT sum((x ->> 'ekstraMealAmount')::int) FROM jsonb_array_elements(em.days_arr) x), 0)::int AS total_ekstra
    FROM emp_meal em
  ),
  daily_calc AS (
    SELECT
      d ->> 'work_date' AS date_str,
      count(*) FILTER (WHERE (d ->> 'eligible')::boolean)::int AS eligible_cnt,
      COALESCE(sum((d ->> 'amount')::int), 0)::int AS total_amt,
      count(*) FILTER (WHERE (d ->> 'ekstraMealAmount')::int > 0)::int AS ekstra_cnt,
      COALESCE(sum((d ->> 'ekstraMealAmount')::int), 0)::int AS total_ekstra_amt,
      COALESCE(sum((d ->> 'combinedAmount')::int), 0)::int AS total_combined_amt
    FROM emp_totals et,
         LATERAL jsonb_array_elements(et.days_arr) AS d
    GROUP BY d ->> 'work_date'
  )
  SELECT
    COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'employee_no', et.employee_no,
          'employee_name', et.employee_name,
          'department', et.department,
          'home_base', et.home_base,
          'company_entity', et.company_entity,
          'mealException', et.meal_ex,
          'days', et.days_arr,
          'totalEligibleDays', et.total_eligible_days,
          'totalAmount', et.total_amount,
          'totalEkstraMealAmount', et.total_ekstra,
          'totalCombinedAmount', et.total_amount + et.total_ekstra
        )
        ORDER BY et.employee_name ASC
      )
      FROM emp_totals et
    ), '[]'::jsonb),
    COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'dateStr', m ->> 'dateStr',
          'eligibleCount', COALESCE(dc.eligible_cnt, 0),
          'totalAmount', COALESCE(dc.total_amt, 0),
          'ekstraMealCount', COALESCE(dc.ekstra_cnt, 0),
          'totalEkstraMealAmount', COALESCE(dc.total_ekstra_amt, 0),
          'totalCombinedAmount', COALESCE(dc.total_combined_amt, 0)
        )
        ORDER BY (m ->> 'dateStr')
      )
      FROM jsonb_array_elements(v_computed -> 'window' -> 'dayMeta') AS m
      LEFT JOIN daily_calc dc ON dc.date_str = (m ->> 'dateStr')
    ), '[]'::jsonb),
    COALESCE((SELECT sum(total_eligible_days) FROM emp_totals), 0)::int,
    COALESCE((SELECT sum(total_amount) FROM emp_totals), 0)::numeric,
    COALESCE((SELECT sum(total_ekstra) FROM emp_totals), 0)::numeric,
    COALESCE((SELECT sum(total_amount + total_ekstra) FROM emp_totals), 0)::numeric
  INTO v_rows, v_daily_totals, v_grand_days, v_grand_amt, v_grand_ekstra, v_grand_combined;

  RETURN jsonb_build_object(
    'window', jsonb_build_object(
      'startDate', to_char(v_start_date, 'YYYY-MM-DD'),
      'endDate', to_char(v_end_date, 'YYYY-MM-DD'),
      'dates', (SELECT jsonb_agg(m ->> 'dateStr' ORDER BY (m ->> 'dateStr')) FROM jsonb_array_elements(v_computed -> 'window' -> 'dayMeta') m),
      'dayMeta', COALESCE(v_computed -> 'window' -> 'dayMeta', '[]'::jsonb),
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
-- 8. Update Dashboard Bundle RPC to use Cross-Source Merging & Alias Linkage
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

  IF jsonb_typeof(v_settings -> 'attendance' -> 'mealExceptions') = 'array' THEN
    SELECT COALESCE(array_agg(public.att_norm_nik(x ->> 'employee_no')), ARRAY[]::text[])
    INTO v_excluded_att_niks
    FROM jsonb_array_elements(v_settings -> 'attendance' -> 'mealExceptions') AS x
    WHERE COALESCE((x ->> 'excludeAttendance')::boolean, false) = true
      AND trim(COALESCE(x ->> 'employee_no', '')) <> '';
  END IF;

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
          THEN 'nik:' || public.att_norm_nik(ci.assigned_nik) END,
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

  -- Staff Pending Today (Asia/Jakarta) using cross-source merge & Reholz Ket=Ontime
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
    WHERE upper(COALESCE(e.employee_no, '')) NOT LIKE '%ADMIN%'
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
  LEFT JOIN hol_sched hs ON hs.nik_key = st.nik_key
  WHERE NOT (v_today_is_offday AND hs.nik_key IS NULL)
    AND NOT (rv.is_confirmed IS TRUE AND rv.final_code <> '')
    AND (
      (rv.is_confirmed IS FALSE AND rv.final_code = 'PERLU_PEMERIKSAAN_HR')
      OR (
        ev.nik_key IS NOT NULL
        AND ev.raw_status NOT IN ('S', 'I', 'A', 'CT', 'CI', 'L', 'O', 'OFF', 'LIBUR', 'DS', 'SDR', 'ITB', 'BPJS')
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
-- 9. Live Database Hygiene & Retrospective Reconciliation RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reconcile_attendance_backend_rpc()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_deleted_legend int := 0;
  v_repaired_same int := 0;
  v_linked_aliases int := 0;
  v_merged_aliases int := 0;
  v_cleared_reviews int := 0;

  v_row_id text;
  v_row public.attendance_raw_events%ROWTYPE;
  v_res record;
  v_target_compact text;
  v_existing record;
  v_merged jsonb;
  v_new_in text;
  v_new_out text;
  v_fp text;
  v_fp_conflict text;
  v_is_pre_join boolean;
BEGIN
  -- 1. Purge historical tariff legend rows misparsed as 1910-1954 dates
  DELETE FROM public.attendance_raw_events
  WHERE work_date < DATE '2000-01-01'
     OR employee_no ~* '^(uang\s+makan|pulsa\s+per\s+hari|transport\s+per\s+hari|tarif\s+piket)';
  GET DIAGNOSTICS v_deleted_legend = ROW_COUNT;

  -- 2. Resolve unlinked employee_id & saved aliases safely across all events
  FOR v_row_id IN
    SELECT e.id
    FROM public.attendance_raw_events e
    ORDER BY e.work_date ASC, e.source_type ASC, e.id ASC
  LOOP
    SELECT * INTO v_row FROM public.attendance_raw_events WHERE id = v_row_id;
    IF NOT FOUND THEN
      CONTINUE;
    END IF;
    SELECT * INTO v_res
    FROM public.resolve_attendance_employee(v_row.employee_no, v_row.employee_name, v_row.source_type)
    LIMIT 1;

    IF FOUND AND v_res.employee_id IS NOT NULL THEN
      v_target_compact := public.att_norm_nik(v_res.employee_no);
      v_is_pre_join := (v_res.join_date IS NOT NULL AND v_row.work_date < v_res.join_date);

      -- Check if target (canonical nik, work_date, source_type) already has another row
      SELECT x.* INTO v_existing
      FROM public.attendance_raw_events x
      WHERE x.id <> v_row.id
        AND x.work_date = v_row.work_date
        AND x.source_type = v_row.source_type
        AND (
          public.att_norm_nik(x.employee_no) = v_target_compact
          OR x.employee_id = v_res.employee_id
        )
      ORDER BY (CASE WHEN x.check_in <> '' THEN 1 ELSE 0 END + CASE WHEN x.check_out <> '' THEN 1 ELSE 0 END) DESC
      LIMIT 1;

      IF FOUND THEN
        v_merged := public.att_fold_and_merge_punches(
          v_existing.check_in, v_existing.check_out,
          v_row.check_in, v_row.check_out,
          NULL, v_row.source_type
        );
        v_new_in := COALESCE(v_merged ->> 'check_in', '');
        v_new_out := COALESCE(v_merged ->> 'check_out', '');
        v_fp := v_target_compact || '|' || to_char(v_existing.work_date, 'YYYY-MM-DD') || '|' || v_existing.source_type || '|' || v_new_in || '|' || v_new_out || '|' || COALESCE(v_existing.raw_code, '');
        SELECT id INTO v_fp_conflict FROM public.attendance_raw_events WHERE fingerprint = v_fp AND id <> v_existing.id AND id <> v_row.id LIMIT 1;
        IF v_fp_conflict IS NOT NULL THEN v_fp := v_fp || '|' || v_existing.id; END IF;

        DELETE FROM public.attendance_raw_events WHERE id = v_row.id;

        UPDATE public.attendance_raw_events
        SET
          employee_id = v_res.employee_id,
          employee_no = v_res.employee_no,
          employee_name = v_res.full_name,
          check_in = v_new_in,
          check_out = v_new_out,
          fingerprint = v_fp,
          is_exception = v_is_pre_join,
          exception_reason = CASE WHEN v_is_pre_join THEN 'Absensi sebelum Tgl Masuk (' || to_char(v_res.join_date, 'YYYY-MM-DD') || ')' ELSE NULL END,
          raw_payload = COALESCE(v_existing.raw_payload, '{}'::jsonb) || COALESCE(v_row.raw_payload, '{}'::jsonb)
        WHERE id = v_existing.id;

        v_merged_aliases := v_merged_aliases + 1;
      ELSIF v_row.employee_id IS DISTINCT FROM v_res.employee_id
         OR public.att_norm_nik(v_row.employee_no) IS DISTINCT FROM v_target_compact
         OR (v_row.is_exception IS TRUE AND NOT v_is_pre_join)
         OR (v_row.check_in <> '' AND v_row.check_in = v_row.check_out) THEN

        v_merged := public.att_fold_and_merge_punches(
          v_row.check_in, v_row.check_out, '', '', NULL, v_row.source_type
        );
        v_new_in := COALESCE(v_merged ->> 'check_in', '');
        v_new_out := COALESCE(v_merged ->> 'check_out', '');
        IF v_new_in IS DISTINCT FROM v_row.check_in OR v_new_out IS DISTINCT FROM v_row.check_out THEN
          v_repaired_same := v_repaired_same + 1;
        END IF;

        v_fp := v_target_compact || '|' || to_char(v_row.work_date, 'YYYY-MM-DD') || '|' || v_row.source_type || '|' || v_new_in || '|' || v_new_out || '|' || COALESCE(v_row.raw_code, '');
        SELECT id INTO v_fp_conflict FROM public.attendance_raw_events WHERE fingerprint = v_fp AND id <> v_row.id LIMIT 1;
        IF v_fp_conflict IS NOT NULL THEN v_fp := v_fp || '|' || v_row.id; END IF;

        UPDATE public.attendance_raw_events
        SET
          employee_id = v_res.employee_id,
          employee_no = v_res.employee_no,
          employee_name = v_res.full_name,
          check_in = v_new_in,
          check_out = v_new_out,
          fingerprint = v_fp,
          is_exception = v_is_pre_join,
          exception_reason = CASE WHEN v_is_pre_join THEN 'Absensi sebelum Tgl Masuk (' || to_char(v_res.join_date, 'YYYY-MM-DD') || ')' ELSE NULL END
        WHERE id = v_row.id;

        v_linked_aliases := v_linked_aliases + 1;
      END IF;
    ELSE
      -- Unmatched exception row: still repair check_in = check_out poison
      IF v_row.check_in <> '' AND v_row.check_in = v_row.check_out THEN
        v_merged := public.att_fold_and_merge_punches(
          v_row.check_in, v_row.check_out, '', '', NULL, v_row.source_type
        );
        v_new_in := COALESCE(v_merged ->> 'check_in', '');
        v_new_out := COALESCE(v_merged ->> 'check_out', '');
        v_fp := public.att_norm_nik(v_row.employee_no) || '|' || to_char(v_row.work_date, 'YYYY-MM-DD') || '|' || v_row.source_type || '|' || v_new_in || '|' || v_new_out || '|' || COALESCE(v_row.raw_code, '');
        SELECT id INTO v_fp_conflict FROM public.attendance_raw_events WHERE fingerprint = v_fp AND id <> v_row.id LIMIT 1;
        IF v_fp_conflict IS NOT NULL THEN v_fp := v_fp || '|' || v_row.id; END IF;

        UPDATE public.attendance_raw_events
        SET check_in = v_new_in, check_out = v_new_out, fingerprint = v_fp
        WHERE id = v_row.id;
        v_repaired_same := v_repaired_same + 1;
      END IF;
    END IF;
  END LOOP;

  -- 3. Remove stale unconfirmed PERLU_PEMERIKSAAN_HR reviews where merged cross-source punches are complete
  WITH complete_days AS (
    SELECT
      public.att_norm_nik(employee_no) AS nik_key,
      work_date
    FROM public.attendance_raw_events
    WHERE is_exception = false
    GROUP BY public.att_norm_nik(employee_no), work_date
    HAVING bool_or(check_in <> '') AND bool_or(check_out <> '')
  )
  DELETE FROM public.staff_attendance_reviews r
  USING complete_days cd
  WHERE r.is_confirmed = false
    AND public.att_norm_nik(r.employee_no) = cd.nik_key
    AND r.work_date = cd.work_date;
  GET DIAGNOSTICS v_cleared_reviews = ROW_COUNT;

  RETURN jsonb_build_object(
    'ok', true,
    'deleted_legend_rows', v_deleted_legend,
    'repaired_same_in_out', v_repaired_same,
    'linked_or_updated', v_linked_aliases,
    'merged_alias_collisions', v_merged_aliases,
    'cleared_stale_reviews', v_cleared_reviews
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 10. Permissions, Initial Data Reconciliation & Planner Analyze
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.resolve_attendance_employee(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ingest_attendance_batch_rpc(jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.map_attendance_identity_rpc(text, text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_staff_attendance_computed_rpc(date, date, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_staff_meal_report_rpc(date, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_workspace_dashboard_bundle(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reconcile_attendance_backend_rpc() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.resolve_attendance_employee(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ingest_attendance_batch_rpc(jsonb, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.map_attendance_identity_rpc(text, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_staff_attendance_computed_rpc(date, date, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_staff_meal_report_rpc(date, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_workspace_dashboard_bundle(text) TO authenticated;

-- Execute one-time cleanup & historical reconciliation
SELECT public.reconcile_attendance_backend_rpc();

ANALYZE public.attendance_identity_aliases;
ANALYZE public.attendance_raw_events;
ANALYZE public.staff_attendance_reviews;
ANALYZE public.employees;

NOTIFY pgrst, 'reload schema';
