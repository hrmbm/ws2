import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { performance } from 'node:perf_hooks';

const ROOT = process.cwd();

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function readViewsBundle(prefix, mainFile) {
  const parts = [readText(mainFile)];
  const viewsDir = path.join(ROOT, 'assets/js/views');
  if (fs.existsSync(viewsDir)) {
    for (const name of fs.readdirSync(viewsDir).sort()) {
      if (name.startsWith(prefix) && name.endsWith('.js')) {
        parts.push(readText(path.join('assets/js/views', name)));
      }
    }
  }
  return parts.join('\n');
}

function readOpsBundleText() {
  return readViewsBundle('ops-', 'assets/js/ops-views.js');
}

function readAdminBundleText() {
  return readViewsBundle('admin-', 'assets/js/admin.js');
}

function makeMockSupabase({ rpcImpl = null } = {}) {
  const fromCalls = [];
  const rpcCalls = [];

  const makeQueryChain = table => {
    const chain = {
      select() { return chain; },
      in() { return chain; },
      eq() { return chain; },
      gte() { return chain; },
      order() { return chain; },
      limit() { return chain; },
      range() { return chain; },
      maybeSingle() {
        return Promise.resolve({ data: null, error: null });
      },
      then(onFulfilled, onRejected) {
        return Promise.resolve({ data: [], error: null }).then(onFulfilled, onRejected);
      }
    };
    fromCalls.push(table);
    return chain;
  };

  return {
    fromCalls,
    rpcCalls,
    client: {
      from(table) {
        return makeQueryChain(table);
      },
      async rpc(fn, params = {}) {
        rpcCalls.push({ fn, params });
        if (typeof rpcImpl === 'function') {
          return rpcImpl(fn, params);
        }
        return { data: null, error: { code: '42883', message: `function ${fn} does not exist` } };
      }
    }
  };
}

function makeMockHost() {
  const listeners = new Map();
  return {
    innerHTML: '',
    dataset: {},
    style: {},
    querySelector() {
      return {
        value: '',
        innerHTML: '',
        dataset: {},
        style: {},
        addEventListener() {},
        querySelector() { return null; },
        querySelectorAll() { return []; },
        closest() { return null; }
      };
    },
    querySelectorAll() {
      return [];
    },
    addEventListener(type, fn) {
      listeners.set(type, fn);
    }
  };
}

test('Phase 17.1: Self-hosted Supabase ESM bundle loads cleanly with zero esm.sh references across HTML/JS', async () => {
  const htmlFiles = [
    'index.html',
    'apply/index.html',
    'form/index.html',
    'disc/index.html',
    'reholz/apply/index.html',
    'reholz/form/index.html',
    'reholz/disc/index.html'
  ];
  for (const rel of htmlFiles) {
    const text = readText(rel);
    assert.ok(!text.includes('esm.sh'), `${rel} must not reference esm.sh`);
    assert.ok(text.includes('supabase-js.esm.js'), `${rel} must preload local supabase-js.esm.js`);
  }

  for (const file of fs.readdirSync(path.join(ROOT, 'assets/js')).filter(f => f.endsWith('.js'))) {
    const text = readText(`assets/js/${file}`);
    assert.ok(!text.includes('esm.sh'), `assets/js/${file} must not reference esm.sh`);
  }

  const mod = await import('../assets/vendor/supabase-js.esm.js');
  assert.equal(typeof mod.createClient, 'function');
  const client = mod.createClient('https://example.supabase.co', 'anon-test-key', {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  assert.equal(typeof client.from, 'function');
  assert.equal(typeof client.rpc, 'function');
});

test('Phase 17.2: GitHub Pages /ws/ subpath relativity & non-blocking parallel index boot', () => {
  const manifest = JSON.parse(readText('manifest.webmanifest'));
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  for (const icon of manifest.icons || []) {
    assert.ok(!icon.src.startsWith('/'), `Manifest icon src must be relative: ${icon.src}`);
  }

  const indexHtml = readText('index.html');
  assert.ok(indexHtml.includes('href="manifest.webmanifest"'), 'index.html manifest must be relative for GitHub Pages /ws/');
  assert.ok(indexHtml.includes('Promise.all([') && indexHtml.includes('import(cacheModUrl)') && indexHtml.includes('import(adminUrl)'), 'index.html must boot cache.js and admin.js in parallel');
  assert.ok(!indexHtml.includes("deleteDatabase('hrga-workspace-cache-db')"), 'index.html must not blindly delete IndexedDB on every BUILD bump');

  const cacheJs = readText('assets/js/cache.js');
  assert.ok(cacheJs.includes('CACHE_SCHEMA_VERSION'), 'cache.js must guard IDB freshness by schema version rather than UI BUILD');
});

test('Phase 17.3: PostgreSQL v14 RPC SQL migration includes covering indexes, SECURITY DEFINER guards & live DB schema alignment', () => {
  const sql = readText('database/migrations/20261210_hrga_v14_perf_rpcs.sql');
  const requiredRpcs = [
    'is_portal_admin',
    'get_workspace_watermarks',
    'list_applicants_lean',
    'get_applicant_detail',
    'get_workspace_dashboard_bundle',
    'list_ops_domain_bundle'
  ];
  for (const fn of requiredRpcs) {
    assert.ok(sql.includes(`FUNCTION public.${fn}`), `SQL migration missing ${fn}`);
  }
  for (const rpc of requiredRpcs.filter(name => name !== 'is_portal_admin')) {
    assert.ok(sql.includes(`GRANT EXECUTE ON FUNCTION public.${rpc}`), `SQL migration missing GRANT EXECUTE for ${rpc}`);
  }
  const adminChecks = (sql.match(/SELECT public\.is_portal_admin\(\) INTO v_allowed;/g) || []).length;
  assert.equal(adminChecks, 5, 'Every SECURITY DEFINER RPC must check public.is_portal_admin()');
  assert.ok((sql.match(/CREATE INDEX IF NOT EXISTS /g) || []).length >= 10, 'SQL migration must create all 10 covering B-tree indexes');

  // Live DB audit fixes
  assert.ok(sql.includes('DROP FUNCTION IF EXISTS public.list_applicants_lean();'), 'Must drop legacy 0-arg list_applicants_lean() to prevent PGRST203 overload collision');
  for (const key of [
    'hrga_ops_settings_v1',
    'hrga_driver_adjustments_v1',
    'hrga_atk_departments_v1',
    'hrga_atk_purchase_plan_manual_v1',
    'hrga_atk_pr_drafts_v1',
    'hrga_atk_stock_drafts_v1',
    'hrga_atk_material_meta_v1',
    'hrms_connector_config_v1'
  ]) {
    assert.ok(sql.includes(`'${key}'`), `SQL migration must reference live portal_settings key '${key}'`);
  }
  assert.ok(!sql.includes("'stationery_pr_drafts_v1'"), 'Must not reference stale placeholder stationery_pr_drafts_v1 key');
  assert.ok(!sql.includes("'hrms_connector_settings_v1'"), 'Must not reference stale placeholder hrms_connector_settings_v1 key');
  assert.ok(sql.includes('COALESCE(current_stock, 0) <= COALESCE(min_stock, 2)'), 'Dashboard restock count must match stationery min_stock threshold');
  assert.ok(sql.includes('(SELECT public.is_portal_admin())'), 'SQL migration must optimize admin RLS policies via InitPlan');
  assert.ok(sql.includes("application_data - 'ktp_foto'") && sql.includes("NULLIF(TRIM(COALESCE(ktp_path, '')), '') IS NOT NULL"), 'Legacy ktp_foto cleanup must only run when ktp_path exists');
  assert.ok(sql.includes('ANALYZE public.applicants;'), 'SQL migration must refresh planner statistics');

  const sqlV15 = readText('database/migrations/20261211_hrga_v15_backend_compute.sql');
  const v15Rpcs = [
    'get_staff_attendance_summary_rpc',
    'get_stationery_periodik_bundle',
    'get_recruitment_tracking_summary'
  ];
  for (const fn of v15Rpcs) {
    assert.ok(sqlV15.includes(`FUNCTION public.${fn}`), `v15 SQL migration missing ${fn}`);
    assert.ok(sqlV15.includes(`GRANT EXECUTE ON FUNCTION public.${fn}`), `v15 SQL migration missing GRANT EXECUTE for ${fn}`);
  }
  const v15AdminChecks = (sqlV15.match(/SELECT public\.is_portal_admin\(\) INTO v_allowed;/g) || []).length;
  assert.equal(v15AdminChecks, 3, 'Every v15 SECURITY DEFINER RPC must check public.is_portal_admin()');
  assert.ok((sqlV15.match(/CREATE INDEX IF NOT EXISTS /g) || []).length >= 3, 'v15 SQL migration must create composite indexes');
});

test('Phase 17.4: ops-views uses single-RPC fast path and strict domain isolation on fallback', async () => {
  const ops = await import('../assets/js/ops-views.js');

  // A. RPC fast path for Dashboard summary = 1 RPC, 0 table scans
  ops.invalidateOpsStateCache();
  const rpcMock = makeMockSupabase({
    rpcImpl: async (fn, params) => {
      if (fn === 'get_workspace_dashboard_bundle') {
        return {
          data: {
            opsSummary: {
              staffCount: 14,
              staffPendingSelectedDate: 2,
              staffFocusDate: '2026-12-09',
              driverCount: 5,
              driverAnomalyCount: 0,
              vehicleCount: 4,
              vehicleScheduleCount: 12,
              atkItemCount: 30,
              atkNeedBuyCount: 3,
              atkDraftCount: 1
            }
          },
          error: null
        };
      }
      if (fn === 'list_ops_domain_bundle') {
        assert.equal(params.p_domain, 'stationery');
        return {
          data: {
            settingsRows: [],
            stationeryItems: [{ id: 'i-1', item_code: '1001', item_name: 'KERTAS A4', unit: 'RIM', current_stock: 10, min_stock: 5 }],
            stationeryMovements: []
          },
          error: null
        };
      }
      return { data: null, error: { code: '42883', message: 'missing' } };
    }
  });

  const summary = await ops.getDashboardModuleSummary({
    isDemoMode: false,
    supabase: rpcMock.client,
    getEmployees: () => []
  });
  assert.equal(summary.staffCount, 14);
  assert.equal(summary.atkNeedBuyCount, 3);
  assert.equal(rpcMock.fromCalls.length, 0, 'Dashboard RPC path must perform 0 fallback table queries');
  assert.equal(rpcMock.rpcCalls.length, 1);

  // B. Stationery view with RPC hits only 1 RPC with p_domain = 'stationery'
  ops.invalidateOpsStateCache();
  rpcMock.fromCalls.length = 0;
  rpcMock.rpcCalls.length = 0;
  await ops.renderStationeryStockView(makeMockHost(), {
    isDemoMode: false,
    supabase: rpcMock.client,
    profile: { isRootAdmin: true },
    getEmployees: () => []
  });
  assert.equal(rpcMock.rpcCalls.length, 1);
  assert.equal(rpcMock.rpcCalls[0].fn, 'list_ops_domain_bundle');
  assert.equal(rpcMock.fromCalls.length, 0);

  // C. Fallback when RPCs are missing: Stationery must query ONLY portal_settings + stationery_* (never attendance/driver)
  ops.invalidateOpsStateCache();
  const restMock = makeMockSupabase();
  await ops.renderStationeryStockView(makeMockHost(), {
    isDemoMode: false,
    supabase: restMock.client,
    profile: { isRootAdmin: true },
    getEmployees: () => []
  });
  assert.deepEqual(
    restMock.fromCalls.sort(),
    ['portal_settings', 'stationery_items', 'stationery_movements'].sort(),
    'Stationery fallback must NOT query attendance or driver tables'
  );

  // D. Fallback for Vehicle Reports queries ONLY portal_settings + driver_daily_schedules (2 tables, not 12)
  ops.invalidateOpsStateCache();
  const vehMock = makeMockSupabase();
  await ops.renderVehicleReportsView(makeMockHost(), {
    isDemoMode: false,
    supabase: vehMock.client,
    profile: { isRootAdmin: true },
    getEmployees: () => []
  });
  assert.deepEqual(
    vehMock.fromCalls.sort(),
    ['driver_daily_schedules', 'portal_settings'].sort(),
    'Vehicle fallback must NOT query attendance or stationery tables'
  );
});

test('Phase 17.5: admin.js implements view-partitioned slice loader, watermarks, lazy detail hydration & schema sync', () => {
  const adminJs = readText('assets/js/admin.js');
  const cacheJs = readText('assets/js/cache.js');

  const cacheRevMatch = cacheJs.match(/CACHE_SCHEMA_VERSION\s*=\s*'([^']+)'/);
  const adminRevMatch = adminJs.match(/WORKSPACE_CACHE_SCHEMA_REV\s*=\s*'([^']+)'/);
  assert.ok(cacheRevMatch && adminRevMatch);
  assert.equal(adminRevMatch[1], cacheRevMatch[1], 'admin.js and cache.js schema revisions must match');

  const topHead = adminJs.slice(0, adminJs.indexOf('const CONTRACT_SETTINGS_STORAGE_KEY'));
  assert.ok(!topHead.includes('disc-engine.js'), 'admin.js top imports must not eagerly pull disc-engine.js');

  assert.ok(adminJs.includes('function getRequiredSlicesForView('));
  assert.ok(adminJs.includes("if (v === 'employees') return ['employees'];"));
  assert.ok(adminJs.includes("v.startsWith('attendance') || v.startsWith('stationery')"));
  assert.ok(adminJs.includes('function probeAndSyncChangedSlices('));
  assert.ok(adminJs.includes("supabase.rpc('get_workspace_watermarks')"));
  assert.ok(adminJs.includes("supabase.rpc('get_workspace_dashboard_bundle'"));
  assert.ok(adminJs.includes('async function hydrateSingleApplicantDetail('));
  assert.ok(adminJs.includes("supabase.rpc('get_applicant_detail'"));
  assert.ok(adminJs.includes("code === 'PGRST203'"), 'admin.js must safely degrade on pre-migration PGRST203 overload ambiguity');
  assert.ok(adminJs.includes('backgroundRefresh = false') && adminJs.includes('backgroundRefresh: true'), 'Session restore must hydrate menu permissions from cache without blocking RTT');
  assert.ok(adminJs.includes('prewarmDashboard'), 'Manual login must pre-fetch Dashboard RPC in parallel with admin profile checks');
});

test('Phase 17.6 & 18: sw.js uses Network-First for static assets on *.github.io and server.js starts fast with lazy heavy compression', async () => {
  const swJs = readText('sw.js');
  assert.ok(swJs.includes('\\.github\\.io$'), 'sw.js must scope static asset caching to *.github.io');
  assert.ok(!swJs.includes('isImmutableVersioned'), 'sw.js must preserve existing test contract');
  assert.ok(swJs.includes("cache: 'no-store'"), 'sw.js must retain no-store for local dev hosts');
  assert.ok(swJs.includes("cache: 'no-cache'"), 'sw.js must use Network-First (no-cache) on *.github.io static assets so new commits arrive immediately');

  const { createApp } = await import('../server.js');
  const t0 = performance.now();
  const { app, assetCache } = createApp({ warmOnStart: true });
  const elapsedMs = performance.now() - t0;

  assert.ok(assetCache.cache.size >= 20, 'server must pre-warm at least 20 core entries');
  assert.ok(elapsedMs < 600, `server cold startup must stay fast (took ${elapsedMs.toFixed(1)}ms)`);

  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const vendorRes = await fetch(`http://127.0.0.1:${port}/assets/vendor/supabase-js.esm.js`, {
      headers: { 'Accept-Encoding': 'gzip' }
    });
    assert.equal(vendorRes.status, 200);
    assert.match(vendorRes.headers.get('cache-control') || '', /max-age=604800/);
    const body = await vendorRes.text();
    assert.ok(body.includes('createClient'));
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('Phase 17.7: Clean UI check ensures zero telemetry/debug badges were added', () => {
  const indexHtml = readText('index.html');
  const adminJs = readText('assets/js/admin.js');
  for (const banned of ['latency-badge', 'debug-telemetry', 'perf-overlay', 'fps-counter']) {
    assert.ok(!indexHtml.includes(banned), `index.html must remain clean without ${banned}`);
    assert.ok(!adminJs.includes(banned), `admin.js must remain clean without ${banned}`);
  }
});

test('Phase 22: SQL v17 compact-NIK indexes + full-scope/atomic batch RPCs and UI table filter fast-path', () => {
  const sqlV17 = readText('database/migrations/20261213_hrga_v17_att_opt.sql');
  assert.ok(sqlV17.includes('idx_att_raw_nik_compact_date'));
  assert.ok(sqlV17.includes('idx_staff_rev_nik_compact_date'));
  assert.ok(sqlV17.includes('idx_employees_nik_compact'));
  assert.ok(sqlV17.includes('FUNCTION public.get_attendance_events_for_dates'));
  assert.ok(sqlV17.includes('FUNCTION public.upsert_attendance_batch_rpc'));
  assert.ok(sqlV17.includes('GRANT EXECUTE ON FUNCTION public.get_attendance_events_for_dates'));
  assert.ok(sqlV17.includes('GRANT EXECUTE ON FUNCTION public.upsert_attendance_batch_rpc'));
  const v17AdminChecks = (sqlV17.match(/SELECT public\.is_portal_admin\(\) INTO v_allowed;/g) || []).length;
  assert.equal(v17AdminChecks, 2, 'Both v17 SECURITY DEFINER RPCs must verify public.is_portal_admin()');
  assert.ok(sqlV17.includes('AND r.is_confirmed = true'), 'v17 upsert RPC must enforce HR adjustment lock server-side');

  const commonJs = readText('assets/js/common.js');
  assert.ok(commonJs.includes('data-no-filter'), 'Excel filter engine must skip data-no-filter tables like Staff Attendance');
  assert.ok(commonJs.includes('normalizeTime24Hm') && commonJs.includes('formatTime24Typing'));
});

test('Phase 23: SQL v18 backend attendance engine RPCs, alias table, 5 PM protection & ops-views RPC wiring', () => {
  const sqlV18 = readText('database/migrations/20261214_hrga_v18_backend_attendance_engine.sql');
  assert.ok(sqlV18.includes('CREATE TABLE IF NOT EXISTS public.attendance_identity_aliases'));
  assert.ok(sqlV18.includes('CREATE POLICY att_aliases_admin_all'));
  const requiredV18Rpcs = [
    'att_fold_and_merge_punches',
    'resolve_attendance_employee',
    'ingest_attendance_batch_rpc',
    'map_attendance_identity_rpc',
    'get_staff_attendance_computed_rpc',
    'get_staff_meal_report_rpc',
    'get_workspace_dashboard_bundle',
    'reconcile_attendance_backend_rpc'
  ];
  for (const fn of requiredV18Rpcs) {
    assert.ok(sqlV18.includes(`FUNCTION public.${fn}`), `SQL v18 migration missing ${fn}`);
  }
  const v18AdminChecks = (sqlV18.match(/SELECT public\.is_portal_admin\(\) INTO v_allowed;/g) || []).length;
  assert.equal(v18AdminChecks, 5, 'All 5 external-facing v18 SECURITY DEFINER compute/mutation RPCs must verify public.is_portal_admin()');
  assert.ok(sqlV18.includes('AND r.is_confirmed = true'), 'v18 ingest RPC must preserve HR confirmed adjustments server-side');
  assert.ok(sqlV18.includes('COALESCE(cd.day_type, \'\')'), 'v18 compute RPC must avoid NULL booleans from LEFT JOIN calendar days');

  const opsViewsJs = readOpsBundleText();
  for (const rpcName of [
    'ingest_attendance_batch_rpc',
    'map_attendance_identity_rpc',
    'get_staff_attendance_computed_rpc',
    'get_staff_meal_report_rpc'
  ]) {
    assert.ok(opsViewsJs.includes(rpcName), `ops-views bundle must wire ${rpcName}`);
  }
});

test('Phase 24: System Settings danger purge uploaded attendance RPC, password gate, and HR lock preservation', async () => {
  const sqlV19 = readText('database/migrations/20261215_hrga_v19_purge_uploaded_attendance.sql');
  assert.ok(sqlV19.includes('FUNCTION public.purge_uploaded_attendance_rpc'));
  assert.ok(sqlV19.includes('SELECT public.is_portal_admin() INTO v_allowed;'));
  assert.ok(sqlV19.includes('sha256('));
  assert.ok(!sqlV19.includes('8karakterH!'), 'SQL migration must verify SHA-256 hash rather than storing plaintext password literal');
  assert.ok(sqlV19.includes('DELETE FROM public.attendance_raw_events WHERE true;'));
  assert.ok(sqlV19.includes('DELETE FROM public.attendance_upload_batches WHERE true;'));
  assert.ok(sqlV19.includes('DELETE FROM public.staff_attendance_reviews WHERE is_confirmed = false;'));

  const opsViewsJs = readOpsBundleText();
  const modalsJs = readText('assets/js/admin-modals.js');
  const workspaceCss = readText('assets/css/workspace.css');
  assert.ok(opsViewsJs.includes('id="ops-purge-uploaded-att-btn"'));
  assert.ok(opsViewsJs.includes('ops-danger-card'));
  assert.ok(opsViewsJs.includes('purge_uploaded_attendance_rpc'));
  assert.ok(modalsJs.includes('export function openDangerPasswordModal'));
  assert.ok(modalsJs.includes('verifyPinRevealPassword'));
  assert.ok(workspaceCss.includes('.ops-danger-card'));

  const ops = await import('../assets/js/ops-views.js');
  ops.invalidateOpsStateCache();
  const rpcMock = makeMockSupabase({
    rpcImpl: async (fn, params) => {
      if (fn === 'list_ops_domain_bundle') {
        return {
          data: {
            settingsRows: [],
            rawEvents: [{ id: 'ev-1', employee_no: 'ST 1', work_date: '2026-12-08' }],
            uploadBatches: [{ id: 'b-1', filename: 'test.xlsx' }],
            staffReviews: [
              { id: 'r-confirmed', is_confirmed: true, employee_no: 'ST 1', work_date: '2026-12-08', final_code: 'CT' },
              { id: 'r-pending', is_confirmed: false, employee_no: 'ST 2', work_date: '2026-12-08', final_code: 'PERLU_PEMERIKSAAN_HR' }
            ]
          },
          error: null
        };
      }
      if (fn === 'purge_uploaded_attendance_rpc') {
        assert.equal(params.p_password, '8karakterH!');
        return {
          data: { ok: true, deleted_events: 1, deleted_batches: 1, deleted_unconfirmed_reviews: 1 },
          error: null
        };
      }
      return { data: null, error: { code: '42883', message: 'missing' } };
    }
  });

  await assert.rejects(
    () => ops.purgeUploadedAttendanceData({ isDemoMode: false, supabase: rpcMock.client }, 'salah'),
    /Password otorisasi salah/
  );
  assert.ok(!rpcMock.rpcCalls.some(c => c.fn === 'purge_uploaded_attendance_rpc'), 'Wrong password must fail before invoking backend purge RPC');

  const purged = await ops.purgeUploadedAttendanceData({ isDemoMode: false, supabase: rpcMock.client }, '8karakterH!');
  assert.equal(purged.ok, true);
  assert.equal(purged.deleted_events, 1);
  assert.equal(purged.deleted_batches, 1);
  assert.ok(rpcMock.rpcCalls.some(c => c.fn === 'purge_uploaded_attendance_rpc'));
});

test('Phase 25: SQL v20 batch status constraint, reconciliation columns, chunked ingest lifecycle & fail_attendance_batch_rpc', async () => {
  const sqlV20 = readText('database/migrations/20261216_hrga_v20_attendance_upload_audit.sql');
  assert.ok(sqlV20.includes('attendance_upload_batches_status_check'));
  for (const st of ["'processing'", "'completed'", "'partial_exceptions'", "'failed'"]) {
    assert.ok(sqlV20.includes(st), `v20 SQL must allow status ${st}`);
  }
  assert.ok(sqlV20.includes('ADD COLUMN IF NOT EXISTS reconciliation jsonb'));
  assert.ok(sqlV20.includes('ADD COLUMN IF NOT EXISTS error_message text'));
  assert.ok(sqlV20.includes('FUNCTION public.att_parse_iso_date_safe(text)'));
  assert.ok(sqlV20.includes('FUNCTION public.fail_attendance_batch_rpc(text, text)'));
  assert.ok(sqlV20.includes('FUNCTION public.ingest_attendance_batch_rpc(jsonb, jsonb)'));
  assert.ok(sqlV20.includes('has_more_chunks'));
  assert.ok(sqlV20.includes('_v20_raw_punches'));
  assert.ok(sqlV20.includes('sourceRows'));
  assert.ok(sqlV20.includes('GRANT EXECUTE ON FUNCTION public.fail_attendance_batch_rpc(text, text) TO authenticated;'));
  assert.ok(sqlV20.includes('GRANT EXECUTE ON FUNCTION public.ingest_attendance_batch_rpc(jsonb, jsonb) TO authenticated;'));
  const v20AdminChecks = (sqlV20.match(/SELECT public\.is_portal_admin\(\) INTO v_allowed;/g) || []).length;
  assert.equal(v20AdminChecks, 2, 'Both external v20 SECURITY DEFINER RPCs must verify public.is_portal_admin()');

  const ops = await import('../assets/js/ops-views.js');

  // 1. Multi-chunk (>1200 rows) backend RPC upload sends has_more_chunks=true on chunk 0 and false on final chunk
  const largePunches = Array.from({ length: 1205 }, (_, i) => ({
    sheet_name: 'Laporan Absensi',
    excel_row: i + 2,
    employee_no: `ST ${String(10000 + i)}`,
    employee_name: `KARYAWAN ${i + 1}`,
    work_date: '2026-12-07',
    check_in: '07:25:00',
    check_out: '17:00:00',
    raw_code: 'H',
    source_status: 'M',
    raw_payload: { area: 'Dalam Kantor' }
  }));
  const chunks = ops.chunkPunchesByEmpDate(largePunches, 1200);
  assert.equal(chunks.length, 2);

  const multiChunkMock = makeMockSupabase({
    rpcImpl: async (fn, params) => {
      if (fn === 'ingest_attendance_batch_rpc') {
        const chunkLen = Array.isArray(params.p_punches) ? params.p_punches.length : 0;
        return {
          data: {
            ok: true,
            batch: {
              id: params.p_batch.id,
              status: params.p_batch.has_more_chunks ? 'processing' : 'completed',
              reconciliation: params.p_batch.reconciliation || {}
            },
            acceptedCount: chunkLen,
            updatedCount: 0,
            duplicateCount: 0,
            hrLockedSkippedCount: 0,
            exceptionCount: 0,
            rejectedCount: 0,
            legendSkippedCount: 0
          },
          error: null
        };
      }
      return { data: null, error: { code: '42883', message: 'missing' } };
    }
  });
  const okMulti = await ops.submitAttendanceBatch({
    ctx: { isDemoMode: false, supabase: multiChunkMock.client },
    state: { settings: {}, rawEvents: [], staffReviews: [] },
    employees: [],
    filename: 'multi.xlsx',
    sourceType: 'laporan_absensi_sync',
    rawPunches: largePunches,
    fileHash: 'a'.repeat(64),
    parseAudit: { sheetName: 'Laporan Absensi', headerRowIndex: 0, physicalRowCount: 1206, dataRowCount: 1205, rejectedRows: [], skippedLegendRows: [] }
  });
  assert.equal(okMulti.ok, true);
  assert.equal(okMulti.mode, 'server');
  assert.equal(okMulti.acceptedCount, 1205);
  const ingestCalls = multiChunkMock.rpcCalls.filter(c => c.fn === 'ingest_attendance_batch_rpc');
  assert.equal(ingestCalls.length, 2);
  assert.equal(ingestCalls[0].params.p_batch.append_chunk, false);
  assert.equal(ingestCalls[0].params.p_batch.has_more_chunks, true);
  assert.equal(ingestCalls[0].params.p_punches[0].excel_row, 2);
  assert.equal(ingestCalls[0].params.p_punches[0].sheet_name, 'Laporan Absensi');
  assert.equal(ingestCalls[1].params.p_batch.append_chunk, true);
  assert.equal(ingestCalls[1].params.p_batch.has_more_chunks, false);
  assert.equal(okMulti.batch.status, 'completed');

  // 2. Chunk 2 failure automatically invokes fail_attendance_batch_rpc and never reports ok=true
  let chunkAttempt = 0;
  const failChunkMock = makeMockSupabase({
    rpcImpl: async (fn, params) => {
      if (fn === 'ingest_attendance_batch_rpc') {
        chunkAttempt++;
        if (chunkAttempt === 1) {
          return { data: { ok: true, batch: { id: params.p_batch.id, status: 'processing' }, acceptedCount: 1200 }, error: null };
        }
        return { data: null, error: { message: 'chunk 2 timeout' } };
      }
      if (fn === 'fail_attendance_batch_rpc') {
        return { data: { ok: true, id: params.p_batch_id, status: 'failed' }, error: null };
      }
      return { data: null, error: { code: '42883', message: 'missing' } };
    }
  });
  const failOut = await ops.submitAttendanceBatch({
    ctx: { isDemoMode: false, supabase: failChunkMock.client },
    state: { settings: {}, rawEvents: [], staffReviews: [] },
    employees: [],
    filename: 'fail_chunk2.xlsx',
    sourceType: 'laporan_absensi_sync',
    rawPunches: largePunches,
    fileHash: 'b'.repeat(64)
  });
  assert.equal(failOut.ok, false);
  const failRpcCall = failChunkMock.rpcCalls.find(c => c.fn === 'fail_attendance_batch_rpc');
  assert.ok(failRpcCall, 'Failed mid-chunk upload must call fail_attendance_batch_rpc');
  assert.match(failRpcCall.params.p_error, /Chunk 2\/2 gagal/);

  // 3. Fallback when v18/v20 RPCs are missing uses fetchScopeFn aliases and strips v20 batch columns on legacy REST insert
  const insertedPayloads = [];
  const restFallbackClient = {
    async rpc(fn) {
      return { data: null, error: { code: '42883', message: `function ${fn} does not exist` } };
    },
    from(table) {
      return {
        insert(payload) {
          insertedPayloads.push({ table, payload });
          return Promise.resolve({ error: null });
        },
        upsert(payload) {
          insertedPayloads.push({ table, payload });
          return Promise.resolve({ error: null });
        }
      };
    }
  };
  const fbOut = await ops.submitAttendanceBatch({
    ctx: { isDemoMode: false, supabase: restFallbackClient },
    state: { settings: {}, rawEvents: [], staffReviews: [] },
    employees: [{ id: 'emp-alias', employee_no: 'ST 1001', full_name: 'ALIASES USER', department: 'IT' }],
    filename: 'fallback.xlsx',
    sourceType: 'laporan_absensi_sync',
    rawPunches: [{
      sheet_name: 'Sheet1',
      excel_row: 2,
      employee_no: 'OLD-01',
      employee_name: 'ALIASES USER',
      work_date: '2026-12-07',
      check_in: '07:20:00',
      check_out: '17:00:00',
      raw_code: 'H',
      source_status: 'M',
      raw_payload: {}
    }],
    fetchScopeFn: async () => ({
      scopeEvents: [],
      scopeReviews: [],
      identityAliases: [{ raw_nik: 'OLD-01', raw_nik_compact: 'OLD-01', target_employee_no: 'ST 1001', employee_id: 'emp-alias', is_active: true }]
    })
  });
  assert.equal(fbOut.ok, true);
  assert.equal(fbOut.mode, 'rest');
  assert.equal(fbOut.result.accepted[0].employee_no, 'ST 1001', 'Fallback must resolve identity aliases');
  const legacyBatchInsert = insertedPayloads.find(x => x.table === 'attendance_upload_batches');
  assert.ok(legacyBatchInsert && !('reconciliation' in legacyBatchInsert.payload) && !('error_message' in legacyBatchInsert.payload), 'Legacy REST fallback must strip v20 columns');
});

test('Phase 26: Restructured sidebar, clean Directory, Staff Management priority/punch-lock, Annual Leave NIK key & SQL v22', () => {
  const indexHtml = readText('index.html');
  const wsLogic = readText('assets/js/workspace-logic.js');
  const adminJs = readAdminBundleText();
  const opsViewsJs = readOpsBundleText();
  const wsCss = readText('assets/css/workspace.css');

  // 1. Attendance Suite -> Staff contains 7 items including performanceAppraisal; Calendar & Conditional Holiday live in SYSTEM SETTINGS
  const staffSubMatch = indexHtml.match(/id="subgroup-staff"[\s\S]*?data-collapse-target="subgroup-drivers"/);
  assert.ok(staffSubMatch, 'index.html must contain #subgroup-staff');
  const staffViews = [...staffSubMatch[0].matchAll(/data-view="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(staffViews, [
    'employees',
    'contracts',
    'attendanceStaffLeave',
    'attendanceUpload',
    'attendanceStaffManagement',
    'attendanceStaffReports',
    'performanceAppraisal',
    'employeeAssistance'
  ]);
  const sysGroupMatch = indexHtml.match(/id="group-access"[\s\S]*?<\/nav>/);
  assert.ok(sysGroupMatch && sysGroupMatch[0].includes('data-view="attendanceCalendar"') && sysGroupMatch[0].includes('data-view="attendanceStaffHoliday"'));
  assert.ok(wsLogic.includes("'attendanceStaffLeave'"));

  // 2. Employee Directory removed Snapshot Delta Check and Saldo Cuti subtabs
  assert.ok(!adminJs.includes('Snapshot Delta Check'));
  assert.ok(!adminJs.includes('Saldo Cuti &amp; Import Cuti'));

  // 3. Staff Management lazy punch lookup, priority sort, yellow empty border & read-only uploaded punches
  assert.ok(opsViewsJs.includes('getStaffAdjustmentPriorityRank'));
  assert.ok(opsViewsJs.includes('is-locked-punch'));
  assert.ok(opsViewsJs.includes('syncPcLeaveAdjustmentsBatch'));
  assert.ok(opsViewsJs.includes('renderStaffLeaveView'));
  assert.ok(opsViewsJs.includes('att-excl-tbody'));
  assert.ok(wsCss.includes('.stf-code-ci') && wsCss.includes('.stf-code-pc'));
  assert.ok(wsCss.includes('.ops-leave-chip-pc'));
});

test('Phase 27: Cloud Relay parity across Directory & Annual Leave, Plant column, and getCutiKaryawan proxy', () => {
  const hrmsSyncJs = readText('assets/js/hrms-sync-logic.js');
  const adminModalsJs = readText('assets/js/admin-modals.js');
  const opsViewsJs = readOpsBundleText();
  const edgeProxyTs = readText('supabase/functions/hrms-proxy/index.ts');
  const serverJs = readText('server.js');

  assert.ok(hrmsSyncJs.includes('export async function callHrmsCloudRelayEndpoint'));
  assert.ok(adminModalsJs.includes('callHrmsCloudRelayEndpoint'));
  assert.ok(opsViewsJs.includes('callHrmsCloudRelayEndpoint'));
  assert.ok(edgeProxyTs.includes('getCutiKaryawan'));
  assert.ok(serverJs.includes('getCutiKaryawan'));
  assert.ok(opsViewsJs.includes('<th>Plant</th>') && !opsViewsJs.includes('<th>PT</th>'));
  assert.ok(!opsViewsJs.includes("'BELUM_1_TAHUN'") || opsViewsJs.includes('normalizeLeaveDbStatus'));
});

test('Phase 27B: Annual Leave UUID resolution guard (no emp-dk-001) & HRMS pull progress bar', async () => {
  const opsViewsJs = readOpsBundleText();
  const adminJs = readAdminBundleText();
  const { persistLeaveBalanceRows } = await import('../assets/js/ops-views.js');

  // 1. Progress bar markup & live employee UUID helpers exist in ops-views bundle
  assert.ok(opsViewsJs.includes('id="ops-leave-hrms-progress"'));
  assert.ok(opsViewsJs.includes('id="ops-leave-progress-fill"'));
  assert.ok(opsViewsJs.includes('id="ops-leave-modal-progress"'));
  assert.ok(opsViewsJs.includes('setLeaveProgress('));
  assert.ok(opsViewsJs.includes('ensureLiveEmployeesLoaded'));

  // 2. admin.js loadCachedWorkspaceSnapshot never treats empty loadedSlices as all slices
  assert.ok(adminJs.includes('const hasMetaSlices = Array.isArray(meta.loadedSlices);'));

  // 3. persistLeaveBalanceRows resolves real UUID from Supabase employees table and never sends emp-dk-001
  const realUuid = 'c78fd5d4-8f27-4f13-a37e-d0490a1a2420';
  const upsertedBatches = [];
  const fakeSb = {
    from(table) {
      if (table === 'employees') {
        const res = Promise.resolve({
          data: [{ id: realUuid, employee_no: 'ST 130117', full_name: 'ABDUL AJIS' }],
          error: null
        });
        const q = {
          select: () => q,
          order: () => q,
          range: () => res,
          limit: () => res,
          then: (resolve, reject) => res.then(resolve, reject)
        };
        return q;
      }
      if (table === 'employee_leave_balances') {
        return {
          async upsert(rows) {
            upsertedBatches.push(rows);
            return { error: null };
          }
        };
      }
      return { upsert: async () => ({ error: null }) };
    }
  };

  await persistLeaveBalanceRows(
    { isDemoMode: false, supabase: fakeSb, getEmployees: () => [] },
    { cutiBalances: [] },
    [
      {
        employee_id: 'emp-dk-001',
        employee_no: 'ST 130117',
        employee_name: 'ABDUL AJIS',
        pt_entity: 'MITRA',
        annual_quota: 12,
        cuti_bersama_used: 6,
        diambil_dates: ['2026-06-20'],
        remaining_leave: 5
      },
      {
        employee_id: 'emp-dk-999',
        employee_no: 'ST 999999',
        employee_name: 'UNMATCHED USER',
        pt_entity: 'MITRA',
        annual_quota: 0,
        cuti_bersama_used: 0,
        diambil_dates: [],
        remaining_leave: 0
      }
    ]
  );

  assert.equal(upsertedBatches.length, 1);
  const ajisDb = upsertedBatches[0].find(r => r.employee_no === 'ST 130117');
  const unmatchedDb = upsertedBatches[0].find(r => r.employee_no === 'ST 999999');
  assert.equal(ajisDb.employee_id, realUuid, 'Must resolve real Postgres UUID for matched employee');
  assert.equal(unmatchedDb.employee_id, null, 'Must strip non-UUID seed ID to null rather than failing Postgres uuid cast');
});

test('Phase 28: SQL v23 extreme RPC optimization + OFF code, parallel settings load (no attendance waterfall), & PWA subpath/stamp hardening', async () => {
  const sqlV23 = readText('database/migrations/20261219_hrga_v23_perf_and_off_code.sql');
  const opsViewsJs = readOpsBundleText();
  const adminJs = readAdminBundleText();
  const commonJs = readText('assets/js/common.js');
  const swJs = readText('sw.js');
  const stampScriptJs = readText('scripts/stamp-version.mjs');
  const workflowYml = readText('.github/workflows/stamp-version.yml');

  // 1. SQL v23 zero-table-alteration optimizations & OFF code
  assert.ok(!/ALTER\s+TABLE\s+/i.test(sqlV23) && !/CREATE\s+TABLE\s+/i.test(sqlV23), 'SQL v23 must NOT alter or create any tables');
  assert.ok(sqlV23.includes("SET LOCAL work_mem = '32MB'"));
  assert.ok(/LANGUAGE sql\s+IMMUTABLE/i.test(sqlV23));
  assert.ok(sqlV23.includes('CREATE OR REPLACE FUNCTION public.att_is_auto_day_off'));
  assert.ok(sqlV23.includes("WHEN e.is_off_day THEN 'OFF'"));
  assert.ok(sqlV23.includes("v_domain = 'settings'"));
  const mealRpcStart = sqlV23.indexOf('CREATE OR REPLACE FUNCTION public.get_staff_meal_report_rpc');
  const mealRpcEnd = sqlV23.indexOf('$$;', mealRpcStart);
  assert.ok(!sqlV23.slice(mealRpcStart, mealRpcEnd).includes('get_staff_attendance_computed_rpc'),
    'get_staff_meal_report_rpc must run direct SQL query without invoking monthly attendance compute RPC');

  // 2. admin.js routes Staff Attendance Management & Reports to light 'settings' bundle instead of 1.3MB 'attendance' bundle
  assert.ok(adminJs.includes("if (v === 'attendanceStaffManagement' || v === 'attendanceStaffReports') return 'settings';"));

  // 3. Matrix DOM bypass in common.js and explicit data-no-filter="true" in ops-views.js
  assert.ok(commonJs.includes('.stf-matrix-table') && commonJs.includes('.stf-meal-table'));
  assert.ok(commonJs.includes("filtersInitialized === '1'"));
  assert.ok(opsViewsJs.includes('data-no-filter="true"'));

  // 4. Live RPC fast-path in renderStaffManagementView & renderStaffReportsView uses domain:'settings' ONLY (never loads full attendance rawEvents)
  const ops = await import('../assets/js/ops-views.js');
  const rpcCalls = [];
  const fakeRpcClient = {
    rpc(fnName, params = {}) {
      // Strictly mirror @supabase/supabase-js v2 PostgrestFilterBuilder: .then() only, NO .catch()!
      const promise = Promise.resolve().then(() => {
        rpcCalls.push({ fnName, params });
        if (fnName === 'list_ops_domain_bundle') {
          return { data: { settings: {} }, error: null };
        }
        if (fnName === 'get_staff_attendance_computed_rpc') {
          return {
            data: {
              periodKey: '2026-12',
              startDate: '2026-11-06',
              endDate: '2026-12-05',
              totalCount: 1,
              summaries: [{
                employee_id: 'emp-1',
                employee_no: 'ST 130117',
                full_name: 'ABDUL AJIS',
                department: 'PRODUKSI',
                home_base: 'PASURUAN',
                company_entity: 'MITRA',
                employment_status: 'TETAP',
                counts: { H: 1, S: 0, I: 0, A: 0, T: 0, PA: 0, CT: 0, CI: 0, PC: 0, L: 0, OFF: 1, DS: 0 },
                days: [{
                  work_date: '2026-12-06',
                  code: 'OFF',
                  source_code: 'OFF',
                  ruleFlags: [],
                  check_in: '',
                  check_out: '',
                  uploaded_check_in: '',
                  uploaded_check_out: '',
                  hasManualReview: false,
                  needsHrReview: false,
                  overtimeHours: 0,
                  ekstraUnits: 0,
                  ekstraAmount: 0,
                  getsMealAllowance: false,
                  mealOverridden: false
                }],
                totals: { lateCount: 0, earlyLeaveCount: 0, overtimeHours: 0, ekstraUnits: 0, ekstraAmount: 0, mealEligibleDays: 0, mealTotalAmount: 0 }
              }],
              queue: [],
              dateRange: { startDate: '2026-11-06', endDate: '2026-12-05' },
              periodWindow: { startDate: '2026-11-06', endDate: '2026-12-05', label: 'Des 2026' }
            },
            error: null
          };
        }
        if (fnName === 'get_staff_meal_report_rpc') {
          return {
            data: {
              startDate: '2026-12-04',
              endDate: '2026-12-10',
              dates: ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'],
              dailyAmount: 10000,
              totalRows: 1,
              grandTotalDays: 1,
              grandTotalAmount: 10000,
              rows: [{
                employee_id: 'emp-1',
                employee_no: 'ST 130117',
                full_name: 'ABDUL AJIS',
                department: 'PRODUKSI',
                home_base: 'PASURUAN',
                company_entity: 'MITRA',
                employment_status: 'TETAP',
                totalEligibleDays: 1,
                totalAmount: 10000,
                days: [{ work_date: '2026-12-06', attCode: 'OFF', check_in: '', check_out: '', eligible: false, manualOverride: false, note: 'Libur / Off' }]
              }]
            },
            error: null
          };
        }
        return { data: null, error: null };
      });
      return {
        then: (onFulfilled, onRejected) => promise.then(onFulfilled, onRejected)
      };
    },
    from() {
      const q = { select: () => q, eq: () => q, gte: () => q, lte: () => q, order: () => q, range: async () => ({ data: [], error: null }), limit: async () => ({ data: [], error: null }) };
      return q;
    }
  };

  ops.invalidateOpsStateCache();
  await ops.renderStaffManagementView(makeMockHost(), {
    isDemoMode: false,
    supabase: fakeRpcClient,
    profile: { isRootAdmin: true },
    getEmployees: () => []
  });
  await ops.renderStaffReportsView(makeMockHost(), {
    isDemoMode: false,
    supabase: fakeRpcClient,
    profile: { isRootAdmin: true },
    getEmployees: () => []
  });

  const domainsLoaded = rpcCalls.filter(c => c.fnName === 'list_ops_domain_bundle').map(c => c.params?.p_domain);
  assert.ok(domainsLoaded.includes('settings'), 'Staff Management/Reports must load settings domain');
  assert.ok(!domainsLoaded.includes('attendance'), 'Staff Management/Reports fast-path must NOT download 1.3MB attendance bundle');

  // 5. Subpath-safe PWA SW rules + idempotent sw.js stamp
  assert.ok(swJs.includes("url.pathname.includes('/api/')"));
  assert.ok(swJs.includes("url.pathname.endsWith('/version.json')"));
  assert.ok(swJs.includes("pk-asset-version:"));
  assert.ok(stampScriptJs.includes('pk-asset-version:') && workflowYml.includes('sw.js'));
});

test('Phase 29: Fix .rpc().catch crash, SQL v24 p_mode + MATERIALIZED, zero-waterfall Staff load, 251KB lazy chunking & sw.js ASSET_VERSION', async () => {
  const opsViewsJs = readOpsBundleText();
  const adminJs = readAdminBundleText();
  const commonJs = readText('assets/js/common.js');
  const swJs = readText('sw.js');
  const serverJs = readText('server.js');
  const stampScriptJs = readText('scripts/stamp-version.mjs');
  const sqlV24 = readText('database/migrations/20261220_hrga_v24_extreme_staff_perf.sql');

  // 1. No direct .rpc(...).catch or .from(...).catch anywhere in ops-views or admin bundles (unless wrapped in Promise.resolve/Promise.all)
  const findDirectSupabaseCatch = (code) => {
    const hits = [];
    const rx = /\.(rpc|from)\s*\(/g;
    let m;
    while ((m = rx.exec(code)) !== null) {
      const before = code.slice(Math.max(0, m.index - 40), m.index);
      if (/Promise\.(resolve|all|allSettled|race)\s*\([\s\S]*$/.test(before)) continue;
      if (m[1] === 'from' && before.endsWith('.storage')) continue;
      let i = rx.lastIndex - 1;
      let depth = 0;
      while (i < code.length) {
        const ch = code[i];
        if (ch === '(') depth++;
        else if (ch === ')') {
          depth--;
          if (depth === 0) {
            const after = code.slice(i + 1).match(/^\s*\.\s*([a-zA-Z0-9_$]+)\s*\(/);
            if (!after || after[1] === 'then') break;
            if (after[1] === 'catch') {
              hits.push(code.slice(m.index, i + 1 + after[0].length));
              break;
            }
            i = i + 1 + after[0].length - 1;
            continue;
          }
        }
        i++;
      }
    }
    return hits;
  };
  assert.deepEqual(findDirectSupabaseCatch(opsViewsJs), [], 'ops-views bundle must never call .rpc(...).catch or .from(...).catch directly');
  assert.deepEqual(findDirectSupabaseCatch(adminJs), [], 'admin bundle must never call .rpc(...).catch or .from(...).catch directly');
  assert.ok(opsViewsJs.includes('function safeRpcCall('), 'ops-views bundle must guard Supabase thenables via safeRpcCall');

  // 2. SQL v24 extreme performance: p_mode, AS MATERIALIZED, OFF counts, zero table alterations
  assert.ok(!/ALTER\s+TABLE\s+/i.test(sqlV24) && !/CREATE\s+TABLE\s+/i.test(sqlV24), 'SQL v24 must NOT alter or create tables');
  assert.ok(sqlV24.includes("p_mode text DEFAULT 'full'"), 'SQL v24 must support p_mode payload pruning');
  assert.ok(sqlV24.includes('AS MATERIALIZED'), 'SQL v24 must use AS MATERIALIZED planner barriers');
  assert.ok(sqlV24.includes("count(*) FILTER (WHERE dm.final_code = 'OFF')::int AS cnt_off"), 'SQL v24 must aggregate OFF counts');

  // 3. admin.js avoids blocking Staff Management & Reports on full employees download & forwards view hint
  assert.ok(/if \(v === 'attendanceStaffManagement' \|\| v === 'attendanceStaffReports'\) \{\s*return \[\];\s*\}/.test(adminJs), 'admin.js must not block Staff Attendance/Reports on employees slice');
  assert.ok(adminJs.includes('preloadOpsState?.(opsCtx, { domain: resolveOpsDomainForView(view), view })'), 'admin.js must pass view hint to preloadOpsState');

  // 4. ops-views bundle uses module-level SWR RPC stores, p_mode manage/report, and lazy dynamic imports for 251KB modules
  assert.ok(opsViewsJs.includes('staffCompRpcStore') && opsViewsJs.includes('staffMealRpcStore'));
  assert.ok(opsViewsJs.includes("mode: 'manage'") && opsViewsJs.includes("mode: 'report'"));
  assert.ok(!/from\s+['"]\.?\.?\/ops-seed-data\.js/.test(opsViewsJs), 'ops-views bundle must lazy-load ops-seed-data.js');
  assert.ok(!/from\s+['"]\.?\.?\/driver-logic\.js/.test(opsViewsJs), 'ops-views bundle must lazy-load driver-logic.js');
  assert.ok(!/from\s+['"]\.?\.?\/driver-reports\.js/.test(opsViewsJs), 'ops-views bundle must lazy-load driver-reports.js');
  assert.ok(!/from\s+['"]\.?\.?\/stationery-logic\.js/.test(opsViewsJs), 'ops-views bundle must lazy-load stationery-logic.js');
  assert.ok(opsViewsJs.includes("ops-seed-data.js"));
  assert.ok(opsViewsJs.includes("driver-logic.js"));
  assert.ok(opsViewsJs.includes("driver-reports.js"));
  assert.ok(opsViewsJs.includes("stationery-logic.js"));

  // 5. common.js fast-exits MutationObserver before iterating children on matrix tables
  assert.ok(commonJs.includes("targetEl.closest?.('.th-filter-popover, [data-no-filter=\"true\"], .stf-matrix-table, .stf-meal-table')"));

  // 6. PWA ASSET_VERSION stamping across sw.js, stamp-version.mjs & server.js
  assert.ok(swJs.includes('const ASSET_VERSION ='));
  assert.ok(swJs.includes('hrga-workspace-app-assets-${ASSET_VERSION}'));
  assert.ok(swJs.includes("type: 'SW_UPDATED', version: ASSET_VERSION"));
  assert.ok(stampScriptJs.includes('const ASSET_VERSION ='));
  assert.ok(serverJs.includes("text.includes('ASSET_VERSION')"));

  // 7. Behavioral check: p_mode='manage' and p_mode='report' pass cleanly with strict thenable RPC mock
  const ops = await import('../assets/js/ops-views.js');
  const seenRpc = [];
  const strictThenableClient = {
    rpc(fnName, params = {}) {
      const p = Promise.resolve().then(() => {
        seenRpc.push({ fnName, params });
        if (fnName === 'list_ops_domain_bundle') return { data: { settings: {} }, error: null };
        if (fnName === 'get_staff_attendance_computed_rpc') {
          return {
            data: {
              periodKey: '2026-12',
              startDate: '2026-12-13',
              endDate: '2026-12-13',
              totalCount: 1,
              summaries: [{
                employee_id: 'emp-1', employee_no: 'ST 130117', full_name: 'ABDUL AJIS',
                department: 'PRODUKSI', company_entity: 'MITRA',
                counts: { H: 0, S: 0, I: 0, A: 0, T: 0, PA: 0, CT: 0, CI: 0, PC: 0, L: 0, OFF: 1, DS: 0 },
                days: [{ work_date: '2026-12-13', code: 'OFF', source_code: 'OFF', check_in: '', check_out: '', uploaded_check_in: '', uploaded_check_out: '', is_confirmed: false, mealOverridden: false, getsMealAllowance: false }]
              }]
            },
            error: null
          };
        }
        return { data: null, error: null };
      });
      return { then: (res, rej) => p.then(res, rej) };
    },
    from() {
      const q = { select: () => q, in: () => q, eq: () => q, gte: () => q, lte: () => q, order: () => q, range: async () => ({ data: [], error: null }), limit: async () => ({ data: [], error: null }) };
      return q;
    }
  };
  ops.invalidateOpsStateCache();
  await ops.renderStaffManagementView(makeMockHost(), { isDemoMode: false, supabase: strictThenableClient, profile: { isRootAdmin: true }, getEmployees: () => [] });
  await ops.renderStaffReportsView(makeMockHost(), { isDemoMode: false, supabase: strictThenableClient, profile: { isRootAdmin: true }, getEmployees: () => [] });
  const modes = seenRpc.filter(x => x.fnName === 'get_staff_attendance_computed_rpc').map(x => x.params?.p_mode);
  assert.ok(modes.includes('manage'), 'Staff Management must request p_mode: manage');
  assert.ok(modes.includes('report'), 'Staff Reports must request p_mode: report');
});

test('Phase 30: Modular facade code-splitting, v25 hydration & slim domains, selective admin invalidation, and non-blocking PWA stamp', async () => {
  // 1. Thin facade ops-views.js (< 8 KB) preserves all 35 public exports + modular views/ chunks exist
  const facadeText = readText('assets/js/ops-views.js');
  assert.ok(Buffer.byteLength(facadeText, 'utf8') < 8 * 1024, 'ops-views.js facade must remain < 8 KB');
  const opsMod = await import('../assets/js/ops-views.js');
  assert.equal(Object.keys(opsMod).length, 35, 'ops-views.js facade must preserve all 35 public exports');

  for (const relChunk of [
    'assets/js/views/ops-core.js',
    'assets/js/views/ops-att-views.js',
    'assets/js/views/ops-staff-views.js',
    'assets/js/views/ops-driver-views.js',
    'assets/js/views/ops-stationery-views.js',
    'assets/js/views/ops-settings-views.js',
    'assets/js/views/admin-contract-settings.js',
    'assets/js/views/admin-system-import.js',
    'assets/js/views/admin-recruit-vacancies.js',
    'assets/js/views/admin-recruitment-settings.js'
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, relChunk)), `Missing modular chunk ${relChunk}`);
    assert.ok(fs.statSync(path.join(ROOT, relChunk)).size > 1000, `Chunk ${relChunk} must be non-trivial`);
  }

  // 2. Slim domains, memoized tabs, no post-upload triple waterfall, filter fast-path & selective admin refresh
  const opsCoreJs = readText('assets/js/views/ops-core.js');
  const opsAttJs = readText('assets/js/views/ops-att-views.js');
  const opsStkJs = readText('assets/js/views/ops-stationery-views.js');
  const adminCoreJs = readText('assets/js/admin.js');
  const commonJs = readText('assets/js/common.js');

  assert.ok(opsCoreJs.includes("'attendance_upload'") && opsCoreJs.includes("'driver_schedule'"));
  assert.ok(opsCoreJs.includes('invalidateStaffReportAndMealCaches'));
  assert.ok(opsAttJs.includes("domain: 'attendance_upload'"));
  assert.ok(opsStkJs.includes('id="ops-atk-tab-body"'));
  assert.ok(commonJs.includes('hasEverFiltered'));
  assert.ok(adminCoreJs.includes('async function refreshWorkspaceSlices('));
  assert.ok(!adminCoreJs.includes("window.alert") && !opsCoreJs.includes("window.open"));

  // 3. Recursive asset stamping in stamp-version.mjs, server.js, package.json & non-blocking candidate portal checks
  const stampJs = readText('scripts/stamp-version.mjs');
  const serverJs = readText('server.js');
  const pkgJson = JSON.parse(readText('package.json'));
  assert.ok(stampJs.includes('scanDir') && stampJs.includes('item.isDirectory()'));
  assert.ok(serverJs.includes('item.isDirectory()') && serverJs.includes('recursive'));
  assert.ok(String(pkgJson.scripts?.lint || '').includes('assets/js/views'));
  assert.ok(String(pkgJson.scripts?.build || '').includes('esbuild'));

  for (const portalRel of ['apply/index.html', 'form/index.html', 'reholz/form/index.html', 'assets/js/apply-stage1.js', 'assets/js/disc.js']) {
    const portalText = readText(portalRel);
    assert.ok(!/await\s+(?:cacheMod\.)?checkCandidatePortalUpdate/.test(portalText), `${portalRel} must not block startup with await checkCandidatePortalUpdate`);
  }

  // 4. Behavioral check: v25 array dayMeta hydration & holiday/Sunday meal suppression
  const compHydrated = opsCoreJs && (await import('../assets/js/views/ops-core.js')).hydrateStaffComputedRpcPayload({
    window: {
      startDate: '2026-12-06',
      endDate: '2026-12-07',
      holidayDates: ['2026-12-07'],
      dayMeta: [
        { dateStr: '2026-12-06', dayNum: 6, monthNum: 12, dow: 0, dayShort: 'Min', isSunday: true },
        { dateStr: '2026-12-07', dayNum: 7, monthNum: 12, dow: 1, dayShort: 'Sen', isSunday: false }
      ]
    },
    summaries: [{
      employee_no: 'ST 1',
      days: [
        { work_date: '2026-12-06', code: 'OFF' },
        { work_date: '2026-12-07', code: 'OFF' }
      ]
    }]
  });
  assert.equal(compHydrated.window.dayMeta[0].isSunday, true);
  assert.equal(compHydrated.window.dayMeta[1].isHoliday, true);
  assert.equal(compHydrated.summaries[0].days[1].isHoliday, true);
  assert.equal(compHydrated.summaries[0].days[1].isOffDay, true);

  const { hydrateStaffMealRpcPayload } = await import('../assets/js/views/ops-core.js');
  const mealHydrated = hydrateStaffMealRpcPayload({
    window: {
      startDate: '2026-12-05',
      endDate: '2026-12-07',
      holidayDates: ['2026-12-07'],
      dayMeta: [
        { dateStr: '2026-12-05', dayNum: 5, monthNum: 12, dow: 6, dayShort: 'Sab', isSunday: false },
        { dateStr: '2026-12-06', dayNum: 6, monthNum: 12, dow: 0, dayShort: 'Min', isSunday: true },
        { dateStr: '2026-12-07', dayNum: 7, monthNum: 12, dow: 1, dayShort: 'Sen', isSunday: false }
      ]
    },
    dailyTotals: [
      { dateStr: '2026-12-05', eligibleCount: 1, totalAmount: 7500, totalEkstraMealAmount: 6000, totalCombinedAmount: 13500 },
      { dateStr: '2026-12-06', eligibleCount: 0, totalAmount: 0, totalEkstraMealAmount: 6000, totalCombinedAmount: 6000 },
      { dateStr: '2026-12-07', eligibleCount: 1, totalAmount: 10000, totalEkstraMealAmount: 6000, totalCombinedAmount: 16000 }
    ],
    grandTotalEligibleDays: 2,
    grandTotalAmount: 17500,
    grandTotalEkstraMealAmount: 18000,
    grandTotalCombinedAmount: 35500,
    rows: [{
      employee_no: 'ST 1',
      totalEligibleDays: 2,
      totalAmount: 17500,
      totalEkstraMealAmount: 18000,
      totalCombinedAmount: 35500,
      days: [
        { work_date: '2026-12-05', attCode: 'H', check_in: '07:14:00', check_out: '17:02:00', eligible: true, amount: 7500, overtimeHours: 2.0, ekstraMealAmount: 6000 },
        { work_date: '2026-12-06', attCode: 'OFF', isOffDay: true, check_in: '08:00:00', check_out: '17:00:00', eligible: false, amount: 0, overtimeHours: 2.0, ekstraMealAmount: 6000 },
        { work_date: '2026-12-07', attCode: 'H', check_in: '07:11:00', check_out: '19:00:00', eligible: true, amount: 10000, overtimeHours: 2.0, ekstraMealAmount: 6000 }
      ]
    }]
  });
  assert.equal(mealHydrated.rows[0].days[0].ekstraUnits, 1);
  assert.equal(mealHydrated.rows[0].days[1].ekstraMealAmount, 0, 'Sunday piket must NOT grant ekstra meal');
  assert.equal(mealHydrated.rows[0].days[2].amount, 0, 'National Holiday piket must NOT grant regular meal');
  assert.equal(mealHydrated.rows[0].days[2].ekstraMealAmount, 0, 'National Holiday piket must NOT grant ekstra meal');
  assert.equal(mealHydrated.rows[0].days[2].attCode, 'OFF');
  assert.equal(mealHydrated.rows[0].totalEligibleDays, 1);
  assert.equal(mealHydrated.rows[0].totalAmount, 7500);
  assert.equal(mealHydrated.rows[0].totalEkstraMealAmount, 6000);
  assert.equal(mealHydrated.grandTotalCombinedAmount, 13500);
});

test('Phase 31: SQL v26 batch upload fix, RLS hardening, System Settings activity log, Cloud Relay Post authorization, and secret hygiene', async () => {
  const facadeText = readText('assets/js/ops-views.js');
  assert.ok(Buffer.byteLength(facadeText, 'utf8') < 8 * 1024, 'ops-views.js facade must remain < 8 KB');
  const opsMod = await import('../assets/js/ops-views.js');
  assert.equal(Object.keys(opsMod).length, 35, 'ops-views.js facade must preserve exact 35 exports');

  const sqlV26 = readText('database/migrations/20261222_hrga_v26_upload_fix_logs_hrms_post.sql');
  assert.ok(sqlV26.includes('CREATE OR REPLACE FUNCTION public.ingest_attendance_batch_rpc'), 'v26 must update ingest_attendance_batch_rpc');
  assert.ok(!/UPDATE\s+_v20_raw_punches\b/i.test(sqlV26), 'v26 must not execute bare UPDATE on _v20_raw_punches');
  assert.ok(sqlV26.includes('portal_settings_public_portal_read'), 'v26 must restrict anon portal_settings access');
  assert.ok(sqlV26.includes('CREATE TABLE IF NOT EXISTS public.workspace_activity_logs'));
  assert.ok(sqlV26.includes('log_workspace_activity_rpc') && sqlV26.includes('list_workspace_activity_logs_rpc'));

  const edgeProxyTs = readText('supabase/functions/hrms-proxy/index.ts');
  assert.ok(edgeProxyTs.includes('isCallerAllowedToPost') && edgeProxyTs.includes('FORBIDDEN_POST'));
  assert.ok(edgeProxyTs.includes('post_attendance') && edgeProxyTs.includes('post_leave'));
  assert.ok(edgeProxyTs.includes('postAttendanceViaGasRpc') && edgeProxyTs.includes('postLeavesViaGasRpc'));

  const serverJs = readText('server.js');
  assert.ok(serverJs.includes('/api/hrms/post-attendance') && serverJs.includes('/api/hrms/post-leave'));

  const settingsJs = readText('assets/js/views/ops-settings-views.js');
  const staffJs = readText('assets/js/views/ops-staff-views.js');
  const attJs = readText('assets/js/views/ops-att-views.js');
  const stkJs = readText('assets/js/views/ops-stationery-views.js');
  const drvJs = readText('assets/js/views/ops-driver-views.js');
  const adminJs = readText('assets/js/admin.js');

  assert.ok(settingsJs.includes('data-tab="logs"') && settingsJs.includes('id="ops-logs-tbody"'));
  assert.ok(settingsJs.includes('id="set-hrms-post-mode"') && settingsJs.includes('id="set-hrms-post-users-list"'));
  assert.ok(adminJs.includes('id="post-hrms-employees"') && adminJs.includes('canUserPostToHrms'));
  assert.ok(staffJs.includes('id="ops-srep-post-hrms"') && staffJs.includes('canUserPostToHrms'));
  assert.ok(attJs.includes('id="ops-leave-post-hrms"') && attJs.includes('canUserPostToHrms'));
  assert.ok(!/const\s+\w+\s*=\s*buildHrmsLeavePostPayload\(/.test(attJs), 'ops-att-views must destructure { entries } from buildHrmsLeavePostPayload');

  // Ensure none of the view modules directly chain .rpc(...).catch or .from(...).catch
  const allViewsText = [settingsJs, staffJs, attJs, stkJs, drvJs, adminJs].join('\n');
  assert.ok(!/\.\s*(?:rpc|from)\s*\([^)]*\)\s*\.\s*catch\s*\(/m.test(allViewsText));

  // Verify zero accidental secret tokens inside source files
  const scanDirs = ['assets/js', 'database/migrations', 'supabase', 'docs', 'scripts'];
  const secretMarkers = ['sbp_' + 'fc1506', '2VvsOOs', 'postgres.' + 'osjikdsebniwnzancsjl'];
  for (const relDir of scanDirs) {
    const absDir = path.join(ROOT, relDir);
    if (!fs.existsSync(absDir)) continue;
    const walk = dir => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, ent.name);
        if (ent.isDirectory()) walk(p);
        else {
          const txt = fs.readFileSync(p, 'utf8');
          for (const m of secretMarkers) {
            assert.ok(!txt.includes(m), `Secret marker found in ${path.relative(ROOT, p)}`);
          }
        }
      };
      walk(absDir);
    }
  }
});

test('Phase 32: SQL v27 attendance update/diff, HR-lock isolation, primary-first cross-source merge & UI summary', async () => {
  const facadeText = readText('assets/js/ops-views.js');
  assert.ok(Buffer.byteLength(facadeText, 'utf8') < 8 * 1024, 'ops-views.js facade must remain < 8 KB');
  const opsMod = await import('../assets/js/ops-views.js');
  assert.equal(Object.keys(opsMod).length, 35, 'ops-views.js facade must preserve exact 35 exports');

  const sqlV27 = readText('database/migrations/20261223_hrga_v27_attendance_upload_update_diff.sql');
  assert.ok(!/ALTER\s+TABLE\s+/i.test(sqlV27) && !/CREATE\s+TABLE\s+/i.test(sqlV27), 'v27 must NOT alter or create tables');
  assert.ok(sqlV27.includes('CREATE OR REPLACE FUNCTION public.ingest_attendance_batch_rpc'));
  assert.ok(sqlV27.includes('CREATE OR REPLACE FUNCTION public.upsert_attendance_batch_rpc'));
  assert.ok(sqlV27.includes('CREATE OR REPLACE FUNCTION public.get_staff_attendance_computed_rpc'));
  assert.ok(sqlV27.includes('CREATE OR REPLACE FUNCTION public.get_staff_meal_report_rpc'));
  assert.ok(sqlV27.includes("p_mode text DEFAULT 'full'") && sqlV27.includes('AS MATERIALIZED'), 'v27 must preserve v25 p_mode & AS MATERIALIZED optimizations');
  assert.ok(sqlV27.includes('created_at = now()'), 'v27 must refresh created_at on update');
  assert.ok(sqlV27.includes('usable_rank'), 'v27 compute/meal RPCs must rank primary vs secondary sources deterministically');
  assert.ok(sqlV27.includes('r.is_confirmed = false') && sqlV27.includes('r.is_confirmed = true'), 'v27 must protect is_confirmed=true while clearing stale is_confirmed=false reviews');
  assert.ok(sqlV27.includes('public.att_norm_nik(r.employee_no) = public.att_norm_nik(g.raw_nik)'), 'v27 HR lock must also match by raw_nik');
  assert.ok(!/FROM\s+public\.staff_attendance_reviews\s+r[\s\S]{0,300}r\.employee_id/.test(sqlV27), 'staff_attendance_reviews has no employee_id column');

  const attViewsJs = readText('assets/js/views/ops-att-views.js');
  assert.ok(attViewsJs.includes('baru`') && attViewsJs.includes('update`') && attViewsJs.includes('dikunci HR`') && attViewsJs.includes("breakdownParts.join(' · ')"));
  assert.ok(attViewsJs.includes('is_confirmed === false') || attViewsJs.includes('.is_confirmed'));
});

test('Phase 33: SQL v28 fast ingest planner barriers (AS MATERIALIZED, ANALYZE, indexed UNION ALL) & timeout error handling', async () => {
  const sqlV28 = readText('database/migrations/20261224_hrga_v28_fast_ingest_timeout_fix.sql');
  assert.ok(!/ALTER\s+TABLE\s+/i.test(sqlV28) && !/CREATE\s+TABLE\s+/i.test(sqlV28), 'v28 must NOT alter or create tables');
  assert.ok(!/UPDATE\s+_v20_raw_punches\b/i.test(sqlV28), 'v28 must preserve v26 safeupdate fix');
  assert.ok(sqlV28.includes('CREATE OR REPLACE FUNCTION public.ingest_attendance_batch_rpc'));
  assert.ok(sqlV28.includes("SET LOCAL statement_timeout = '30s'"));
  assert.ok(sqlV28.includes('ANALYZE _v25_grouped;') && sqlV28.includes('ANALYZE _v25_upsert_plan;'));
  assert.ok(sqlV28.includes('active_grp AS MATERIALIZED') && sqlV28.includes('candidate_hits AS MATERIALIZED'));
  assert.ok(sqlV28.includes('candidate_matches AS MATERIALIZED') && sqlV28.includes('dedup_target AS MATERIALIZED'));
  assert.ok(sqlV28.includes('UNION ALL') && sqlV28.includes('e.id = g.default_target_id'), 'v28 must split OR lookup into indexed UNION ALL branches');
  assert.ok(!sqlV28.includes('FROM _v25_upsert_plan p2'), 'v28 must avoid correlated p2 subquery inside ON CONFLICT DO UPDATE');

  const commonJs = readText('assets/js/common.js');
  assert.ok(commonJs.includes("code === '57014'") && commonJs.includes('status === 524'));
});

test('Phase 36: Period Des 2026 (6 Des-5 Jan), flexible 4-tier Ekstra Meal, Lewat Hari overnight adjustment & global dd-mm-yyyy helpers', async () => {
  const settingsMod = await import('../assets/js/ops-settings-logic.js');
  const attMod = await import('../assets/js/attendance-logic.js');
  const opsCoreMod = await import('../assets/js/views/ops-core.js');
  const commonMod = await import('../assets/js/common.js');

  // 1. Period window: 6 Des YYYY - 5 Jan (YYYY+1) === YYYY-12
  const decWin = attMod.getStaffPayrollPeriodWindow('2026-12');
  assert.equal(decWin.startDate, '2026-12-06');
  assert.equal(decWin.endDate, '2027-01-05');
  assert.equal(attMod.getStaffPayrollPeriodKeyForDate('2026-12-06'), '2026-12');
  assert.equal(attMod.getStaffPayrollPeriodKeyForDate('2026-12-25'), '2026-12');
  assert.equal(attMod.getStaffPayrollPeriodKeyForDate('2027-01-05'), '2026-12');
  assert.equal(attMod.getStaffPayrollPeriodKeyForDate('2027-01-06'), '2027-01');

  // 2. Flexible 4-tier Ekstra Meal & Saturday 15:00 vs Weekday 17:00
  const cfg = settingsMod.DEFAULT_OPS_SETTINGS;
  assert.equal(cfg.attendance.ekstraMealWeekdayStartTime, '17:00');
  assert.equal(cfg.attendance.ekstraMealSaturdayStartTime, '15:00');
  assert.equal(settingsMod.calculateEkstraMeal(2, cfg), 6000);
  assert.equal(settingsMod.calculateEkstraMeal(4, cfg), 12000);
  assert.equal(settingsMod.calculateEkstraMeal(6, cfg), 20000);
  assert.equal(settingsMod.calculateEkstraMeal(8, cfg), 30000);
  assert.equal(settingsMod.calculateEkstraMeal(10, cfg), 40000);

  // Overnight Lewat Hari: Friday check_in 07:20 -> next morning 01:05 => 8.08h OT (6k+6k+8k+10k = 30k)
  const lhOt = attMod.computeStaffDayOvertimeHours({
    isOffDay: false,
    isSaturday: false,
    checkIn: '07:20:00',
    checkOut: '01:05:00',
    isOvernight: true,
    settings: cfg
  });
  assert.equal(lhOt, 8.08);
  assert.equal(settingsMod.calculateEkstraMeal(lhOt, cfg), 30000);

  // RPC meal hydration recomputes 4-tier ekstra meal + Lewat Hari overlay cleanly
  const lhMap = new Map([
    ['ST1001|2026-12-11', { employee_no: 'ST 1001', work_date: '2026-12-11', final_code: 'H', check_in_time: '07:20', check_out_time: '01:05', reason: '[LEWAT_HARI] Lembur muat', is_confirmed: true }]
  ]);
  const hydratedMeal = opsCoreMod.hydrateStaffMealRpcPayload({
    window: {
      startDate: '2026-12-11',
      endDate: '2026-12-11',
      dayMeta: [{ dateStr: '2026-12-11', dayNum: 11, monthNum: 12, dow: 5, dayShort: 'Jum', isSunday: false }]
    },
    dailyTotals: [{ dateStr: '2026-12-11', eligibleCount: 0, totalAmount: 0, totalEkstraMealAmount: 0, totalCombinedAmount: 0 }],
    rows: [{
      employee_no: 'ST 1001',
      days: [{ work_date: '2026-12-11', attCode: 'H', check_in: '07:20:00', check_out: '', eligible: false, amount: 0, overtimeHours: 0, ekstraMealAmount: 0 }]
    }]
  }, cfg, lhMap);
  const d11 = hydratedMeal.rows[0].days[0];
  assert.equal(d11.isLewatHari, true);
  assert.equal(d11.check_out, '01:05');
  assert.equal(d11.overtimeHours, 8.08);
  assert.equal(d11.ekstraMealAmount, 30000);
  assert.equal(d11.ekstraUnits, 4);

  // 3. UI & dd-mm-yyyy helpers
  const staffViewsJs = readText('assets/js/views/ops-staff-views.js');
  assert.ok(staffViewsJs.includes('value="LEWAT_HARI"'));
  assert.ok(staffViewsJs.includes('resolveNextDayMorningPunch'));
  assert.equal(commonMod.formatDmyTyping('15122026'), '15-12-2026');
  assert.equal(commonMod.parseDmyToIso('15-12-2026'), '2026-12-15');
  assert.equal(commonMod.parseDmyToIso('31-02-2026'), '');
  const commonJsSrc = readText('assets/js/common.js');
  assert.ok(commonJsSrc.includes('enhanceDmyDateInputs'));
});

test('Phase 37: SQL v32 4-tier Ekstra Meal + [LEWAT_HARI] overnight alignment, get_pa_workspace_bundle_rpc & v32 frontend short-circuit', async () => {
  const sqlV32 = readText('database/migrations/20261228_hrga_v32_ekstra_4tier_lewat_hari_pa_fast.sql');
  assert.ok(!/ALTER\s+TABLE\s+/i.test(sqlV32) && !/CREATE\s+TABLE\s+/i.test(sqlV32), 'v32 must NOT alter or create tables');
  assert.ok(sqlV32.includes('CREATE OR REPLACE FUNCTION public.get_staff_attendance_computed_rpc'));
  assert.ok(sqlV32.includes('CREATE OR REPLACE FUNCTION public.get_staff_meal_report_rpc'));
  assert.ok(sqlV32.includes('CREATE OR REPLACE FUNCTION public.get_pa_workspace_bundle_rpc'));
  assert.ok(sqlV32.includes('ekstraMealWeekdayStartTime') && sqlV32.includes('ekstraMealSaturdayStartTime'));
  assert.ok(sqlV32.includes('ekstraMealThird2hAmount') && sqlV32.includes('v_is_legacy_3tier'));
  assert.ok(sqlV32.includes('LEWAT_HARI') && sqlV32.includes('eff_out_sec') && sqlV32.includes('eff_meal_out_sec'));
  assert.ok(sqlV32.includes("'isLewatHari'") && sqlV32.includes("'version', 'v32'"));
  assert.ok(sqlV32.includes('public.can_access_pa_record('), 'get_pa_workspace_bundle_rpc must enforce can_access_pa_record scope');
  assert.ok(sqlV32.includes('GRANT EXECUTE ON FUNCTION public.get_pa_workspace_bundle_rpc(integer) TO authenticated'));
  const v32AdminChecks = (sqlV32.match(/SELECT public\.is_portal_admin\(\) INTO v_allowed;/g) || []).length;
  assert.equal(v32AdminChecks, 3, 'All 3 v32 SECURITY DEFINER RPCs must verify public.is_portal_admin()');

  const opsCoreSrc = readText('assets/js/views/ops-core.js');
  assert.ok(opsCoreSrc.includes("rpcRes.data.version === 'v32'") && opsCoreSrc.includes("rpcRes.data.version !== 'v32'"));
  assert.ok(opsCoreSrc.includes('get_pa_workspace_bundle_rpc'));

  const cssSrc = readText('assets/css/workspace.css');
  assert.ok(cssSrc.includes('.pa-roster-table tbody tr.pa-roster-row') && cssSrc.includes('content-visibility: auto'));
  assert.ok(cssSrc.includes('.pa-master-wrap') && cssSrc.includes('contain: layout style'));
});

test('Phase 38: formatDmyFast hoist, Recruitment Settings cleanup, Employee Asistance v33 & ops-views 35-export budget', async () => {
  // 1. ops-views.js budget preserved at exact 35 exports and < 8 KB
  const facadeText = readText('assets/js/ops-views.js');
  assert.ok(Buffer.byteLength(facadeText, 'utf8') < 8 * 1024, 'ops-views.js facade must remain < 8 KB');
  const opsMod = await import('../assets/js/ops-views.js');
  assert.equal(Object.keys(opsMod).length, 35, 'ops-views.js facade must preserve exact 35 public exports');

  // 2. formatDmyFast hoisted to top-level in ops-staff-views.js and accessible to renderStaffReportsView
  const staffViewsJs = readText('assets/js/views/ops-staff-views.js');
  const fnIdx = staffViewsJs.indexOf('function formatDmyFast(');
  const mgmtIdx = staffViewsJs.indexOf('export async function renderStaffManagementView(');
  assert.ok(fnIdx > 0 && fnIdx < mgmtIdx, 'formatDmyFast must be defined at module top-level before renderStaffManagementView');
  assert.ok(staffViewsJs.includes('summaryCols') && staffViewsJs.includes('stf-summary-end-th'));

  // 3. Recruitment Settings duplicate removed from admin.js & delegated to admin-recruitment-settings.js
  const adminCoreJs = readText('assets/js/admin.js');
  assert.ok(!adminCoreJs.includes('STAGE2_SECTION_META'), 'Stale STAGE2_SECTION_META code must be removed from admin.js');
  assert.ok(!adminCoreJs.includes('function renderRecruitTabBody'), 'Duplicate renderRecruitTabBody must be removed from admin.js');
  assert.ok(adminCoreJs.includes('loadAdminRecruitmentSettingsModule'), 'admin.js must delegate Recruitment Settings to admin-recruitment-settings.js');
  assert.ok(fs.statSync(path.join(ROOT, 'assets/js/admin.js')).size < 390 * 1024, 'Trimmed admin.js must stay lean (< 390 KB)');

  // 4. Employee Asistance wiring, UI columns, & SQL v33 security checks
  const indexHtml = readText('index.html');
  const wsLogic = readText('assets/js/workspace-logic.js');
  const astViewsJs = readText('assets/js/views/ops-assistance-views.js');
  const sqlV33 = readText('database/migrations/20261229_hrga_v33_employee_assistance.sql');

  assert.ok(indexHtml.includes('data-view="employeeAssistance"'));
  assert.ok(wsLogic.includes("view: 'employeeAssistance'"));
  assert.ok(adminCoreJs.includes('loadOpsAssistanceModule') && adminCoreJs.includes("view === 'employeeAssistance'"));
  assert.ok(astViewsJs.includes('Engagement') || astViewsJs.includes('ASSISTANCE_FOLLOW_UP_TYPES'));
  assert.ok(astViewsJs.includes('Jenis Tindak lanjut / tanggal') && astViewsJs.includes('Feed back / tanggal'));
  assert.ok(!astViewsJs.includes('window.alert') && !astViewsJs.includes('window.open'));

  assert.ok(sqlV33.includes('CREATE TABLE IF NOT EXISTS public.employee_assistance_records'));
  assert.ok(sqlV33.includes('ENABLE ROW LEVEL SECURITY') && sqlV33.includes('is_portal_admin()'));
  assert.ok(sqlV33.includes('REVOKE ALL ON FUNCTION public.get_employee_assistance_bundle_rpc(date, date) FROM PUBLIC, anon'));
  assert.ok(sqlV33.includes('Sakit >= 3 Hari') && sqlV33.includes('Mangkir (A) >= 1 Hari'));
});







