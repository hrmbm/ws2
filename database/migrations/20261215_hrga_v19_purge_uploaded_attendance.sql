-- ============================================================================
-- HR&GA Workspace v19 — Password-Protected Purge Uploaded Attendance RPC
-- Safely clears all uploaded attendance batches & raw events while preserving
-- confirmed HR adjustments (is_confirmed = true), aliases, and settings.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.purge_uploaded_attendance_rpc(
  p_password text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_allowed boolean := false;
  v_expected_sha256 CONSTANT text := '723a70a8e5e0c7edbc19c9085d5fcdce8843da2880bfbdcb524814112cf88172';
  v_provided_sha256 text;
  v_deleted_events int := 0;
  v_deleted_batches int := 0;
  v_deleted_unconfirmed_reviews int := 0;
BEGIN
  SELECT public.is_portal_admin() INTO v_allowed;
  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Forbidden: portal admin role required' USING ERRCODE = '42501';
  END IF;

  v_provided_sha256 := encode(sha256(convert_to(coalesce(p_password, ''), 'UTF8')), 'hex');
  IF v_provided_sha256 <> v_expected_sha256 THEN
    RAISE EXCEPTION 'Password otorisasi salah.' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.attendance_raw_events WHERE true;
  GET DIAGNOSTICS v_deleted_events = ROW_COUNT;

  DELETE FROM public.attendance_upload_batches WHERE true;
  GET DIAGNOSTICS v_deleted_batches = ROW_COUNT;

  DELETE FROM public.staff_attendance_reviews WHERE is_confirmed = false;
  GET DIAGNOSTICS v_deleted_unconfirmed_reviews = ROW_COUNT;

  ANALYZE public.attendance_raw_events;
  ANALYZE public.attendance_upload_batches;
  ANALYZE public.staff_attendance_reviews;

  RETURN jsonb_build_object(
    'ok', true,
    'deleted_events', v_deleted_events,
    'deleted_batches', v_deleted_batches,
    'deleted_unconfirmed_reviews', v_deleted_unconfirmed_reviews
  );
END;
$$;

REVOKE ALL ON FUNCTION public.purge_uploaded_attendance_rpc(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purge_uploaded_attendance_rpc(text) TO authenticated;

NOTIFY pgrst, 'reload schema';
