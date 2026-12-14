// Operational Views: Attendance Upload, Calendar + National Holiday Import, Staff Management & Reports,
// Directory Delta & Cuti, Drivers (Schedule, Attendance Reconciliation + Overnight Abnormal Case, Reports),
// Stationery & ATK, and Grouped System Operations Settings
import {
  DEFAULT_OPS_SETTINGS,
  DEFAULT_CANONICAL_SLOCS,
  DEFAULT_WEEKDAY_OVERTIME_TARIFF,
  DEFAULT_HOLIDAY_OVERTIME_TARIFF,
  STAFF_ATTENDANCE_CODE_ORDER,
  DEFAULT_STAFF_CODEBOOK,
  normalizeOpsSettings
} from './ops-settings-logic.js?v=20261124-hrga-workspace-22';
import {
  compactNik,
  normKey,
  computeSimpleHashHex,
  computeFileSha256Hex,
  parseLaporanTransaksiRows,
  parseDataPresensiRows,
  parseRadinAttendanceRows,
  parseLaporanAbsensiSyncRows,
  detectAttendanceWorkbookSource,
  parseAttendanceRowsBySource,
  parseAttendanceWorkbookWithAudit,
  buildAttendanceBatchResult,
  consolidateCrossSourceEvents,
  resolveAttendanceEmployeeFallback,
  processStaffAttendancePeriod,
  getStaffPayrollPeriodWindow,
  shiftMonthKey,
  getStaffPayrollPeriodKeyForDate,
  processStaffMealAllowanceReport,
  getWeeklyMealPeriodWindow,
  shiftIsoDate,
  normalizeStaffAttendanceCode,
  computeEmployeeDirectoryDelta,
  parseCutiSpreadsheetRows,
  evaluateCutiConfirmationGate,
  getIndonesianNationalHolidaysPreset,
  parseHolidayImportRows,
  resolveStaffWorkSchedule,
  evaluateStaffArrivalStatus,
  evaluateStaffDepartureStatus,
  addMinutesToScheduleCutoff,
  resolveDefaultStaffFocusDate,
  countPendingStaffForSelectedDate,
  groupMealReportByDepartment,
  isEmployeeExcludedFromAttendance,
  isEmployeeExcludedFromMeal,
  isReholzSurabayaEmployee,
  buildDefaultReholzSurabayaMealExceptions,
  isReholzEmployeeRecord,
  isReholzKetOntime,
  getStaffAdjustmentPriorityRank,
  normalizeLeaveDateEntries,
  normalizeLeaveDbStatus,
  normalizeUuidOrNull,
  computeOneYearLeaveEligibility,
  reconcileAnnualLeaveRecords,
  parseHrmsLeavePullRows
} from './attendance-logic.js?v=20261124-hrga-workspace-22';

// Heavy domain chunks (~251 KB combined) lazy-loaded only when their views or actions are opened
let _seedModP = null;
let _drvLogicModP = null;
let _drvRepModP = null;
let _stkLogicModP = null;
let _cachedSeedEmployees = [];

const loadOpsSeedModule = () => (_seedModP ??= import('./ops-seed-data.js?v=20261124-hrga-workspace-22'));
const loadDriverLogicModule = () => (_drvLogicModP ??= import('./driver-logic.js?v=20261124-hrga-workspace-22'));
const loadDriverReportsModule = () => (_drvRepModP ??= import('./driver-reports.js?v=20261124-hrga-workspace-22'));
const loadStationeryLogicModule = () => (_stkLogicModP ??= import('./stationery-logic.js?v=20261124-hrga-workspace-22'));

function isEligibleDriverCheck(emp = {}, settings = DEFAULT_OPS_SETTINGS) {
  const cfg = normalizeOpsSettings(settings).driver;
  const pos = normKey(emp?.position || '');
  const kw = normKey(cfg.requiredPositionKeyword || 'SOPIR');
  if (!pos.includes(kw) && !pos.includes('DRIVER')) return false;
  const name = normKey(emp?.full_name || emp?.driver_name || '');
  const excluded = (cfg.excludedDriverNames || ['SIKUS']).map(x => normKey(x)).filter(Boolean);
  return !excluded.some(ex => name === ex || name.split(/\s+/).includes(ex));
}

function buildFallbackStationeryDepts(rawDepts = [], canonicalSlocs = DEFAULT_CANONICAL_SLOCS) {
  const norm = v => String(v || '').trim().replace(/\s+/g, ' ').toUpperCase();
  const byName = new Map();
  if (Array.isArray(rawDepts)) {
    rawDepts.forEach((d, idx) => {
      const name = norm(typeof d === 'string' ? d : d?.name);
      if (!name) return;
      const code = /^\d{3}$/.test(String(d?.dept_code || '').trim())
        ? String(d.dept_code).trim()
        : String(101 + idx).padStart(3, '0');
      byName.set(name, { id: d?.id || `dept-${code}`, dept_code: code, name });
    });
  }
  const sourceNames = Array.isArray(canonicalSlocs) && canonicalSlocs.length
    ? canonicalSlocs.map(norm).filter(Boolean)
    : [...DEFAULT_CANONICAL_SLOCS];
  let maxCode = 100;
  for (const d of byName.values()) {
    const num = Number(String(d.dept_code || '').replace(/\D/g, ''));
    if (num > maxCode) maxCode = num;
  }
  for (const name of sourceNames) {
    if (!byName.has(name)) {
      maxCode = Math.min(999, maxCode + 1);
      const nextCode = String(maxCode).padStart(3, '0');
      byName.set(name, { id: `dept-${nextCode}`, dept_code: nextCode, name });
    }
  }
  return [...byName.values()];
}
import {
  parseEmployeeWorksheetAoa,
  paginateRows,
  normalizeCompanyEntity,
  formatCompanyEntityName,
  getLocalTodayIso,
  getLocalCurrentMonthKey,
  getCurrentDriverHalfPeriod,
  isRootAdminAccount,
  isEmployeeActive,
  formatDmyDash,
  verifyPinRevealPassword
} from './workspace-logic.js?v=20261124-hrga-workspace-22';
import {
  formatAppError,
  savePortalSettingsBatch,
  enhanceSearchableSelect,
  renderChunkedRows,
  normalizeTime24Hm,
  formatTime24Typing
} from './common.js?v=20261124-hrga-workspace-22';
import {
  cacheGet,
  cacheSet,
  cacheDelete
} from './cache.js?v=20261124-hrga-workspace-22';
import {
  HRMS_DEFAULT_WEB_APP_URL,
  HRMS_CONNECTOR_SETTINGS_KEY,
  DEMO_HRMS_CONNECTOR_KEY,
  normalizeHrmsConnectorConfig,
  hasCompleteHrmsConnectorConfig,
  callHrmsCloudRelayEndpoint,
  warmHrmsCloudRelay
} from './hrms-sync-logic.js?v=20261124-hrga-workspace-22';
import {
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
} from './config.js?v=20261124-hrga-workspace-22';
import {
  isConfigured as isSupabaseConfigured
} from './supabase.js?v=20261124-hrga-workspace-22';

const DEMO_OPS_STORAGE_KEY = 'hrga_demo_ops_v3';
const OPS_SETTINGS_KEY = 'hrga_ops_settings_v1';
const DRIVER_ADJUSTMENTS_KEY = 'hrga_driver_adjustments_v1';
const STATIONERY_PLAN_MANUAL_KEY = 'hrga_atk_purchase_plan_manual_v1';
const STATIONERY_PR_DRAFTS_KEY = 'hrga_atk_pr_drafts_v1';
const STATIONERY_STOCK_DRAFTS_KEY = 'hrga_atk_stock_drafts_v1';
const STATIONERY_DEPTS_KEY = 'hrga_atk_departments_v1';
const STATIONERY_MATERIAL_META_KEY = 'hrga_atk_material_meta_v1';
const ATK_STOCK_CLEANUP_KEY = 'hrga_atk_stock_reset_v22';
const OPS_STATE_IDB_KEY = 'ops_state_snapshot';
const OPS_STATE_TTL_MS = 120000;
const OPS_STATE_IDB_MAX_AGE_MS = 15 * 60 * 1000;

function readStoredDemoHrmsConfig() {
  try {
    const raw = JSON.parse(localStorage.getItem(DEMO_HRMS_CONNECTOR_KEY) || 'null');
    return normalizeHrmsConnectorConfig(raw || {});
  } catch {
    return normalizeHrmsConnectorConfig({});
  }
}

function writeStoredDemoHrmsConfig(cfg = {}) {
  const norm = normalizeHrmsConnectorConfig(cfg);
  try {
    localStorage.setItem(DEMO_HRMS_CONNECTOR_KEY, JSON.stringify(norm));
    if (norm.webAppUrl) localStorage.setItem('hrga_hrms_webapp_url_v1', norm.webAppUrl);
  } catch {}
  return norm;
}

const OPS_ALL_DOMAINS = ['settings', 'attendance', 'driver', 'vehicle', 'stationery'];

function normalizeOpsDomainKey(domain = 'all') {
  const key = String(domain || 'all').trim().toLowerCase();
  if (['attendance', 'driver', 'vehicle', 'stationery', 'settings'].includes(key)) return key;
  return 'all';
}

function expandOpsDomainTargets(domain = 'all') {
  const key = normalizeOpsDomainKey(domain);
  if (key === 'all') return [...OPS_ALL_DOMAINS];
  if (key === 'settings') return ['settings'];
  return ['settings', key];
}

function isMissingOpsRpcError(error) {
  if (!error) return false;
  const code = String(error.code || '').toUpperCase();
  const msg = String(error.message || '').toLowerCase();
  return code === '42883' || code === 'PGRST202' || code === '404' || msg.includes('could not find the function') || msg.includes('does not exist');
}

function resolveOpsCutoffIso(daysBack = 180) {
  const d = new Date();
  d.setDate(d.getDate() - Math.max(7, Number(daysBack) || 180));
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

let opsStateCache = null;
let opsStateCacheAt = 0;
let opsStateCacheMode = '';
let opsStateLoadedDomains = new Set();
let opsStatePromise = null;
let opsStateRevalidatePromise = null;
let opsIdbPersistTimer = null;

function scheduleOpsStateIdbPersist(state) {
  if (opsIdbPersistTimer) clearTimeout(opsIdbPersistTimer);
  opsIdbPersistTimer = setTimeout(() => {
    opsIdbPersistTimer = null;
    const run = () => cacheSet(OPS_STATE_IDB_KEY, state).catch(() => {});
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(run, { timeout: 1200 });
    } else {
      run();
    }
  }, 350);
}

const STAFF_RPC_TTL_MS = 180000;
const STAFF_RPC_SWR_MAX_MS = 600000;
const staffCompRpcStore = new Map();
const staffCompInflight = new Map();
const staffMealRpcStore = new Map();
const staffMealInflight = new Map();

function invalidateStaffRpcCaches() {
  staffCompRpcStore.clear();
  staffMealRpcStore.clear();
}

function safeRpcCall(sb, fnName, params) {
  if (!sb || typeof sb.rpc !== 'function') return Promise.resolve(null);
  try {
    return Promise.resolve(sb.rpc(fnName, params)).then(res => res, () => null);
  } catch {
    return Promise.resolve(null);
  }
}

async function callStaffComputedRpc(sb, { startDate, endDate, entity = 'ALL', mode = 'full', force = false } = {}) {
  if (!sb || typeof sb.rpc !== 'function' || !startDate || !endDate) return null;
  const normEntity = entity || 'ALL';
  const normMode = mode || 'full';
  const key = `${startDate}|${endDate}|${normEntity}|${normMode}`;
  const now = Date.now();
  const cached = staffCompRpcStore.get(key);

  const runFetch = async () => {
    if (staffCompInflight.has(key)) return staffCompInflight.get(key);
    const task = (async () => {
      let rpcRes = await safeRpcCall(sb, 'get_staff_attendance_computed_rpc', {
        p_start_date: startDate,
        p_end_date: endDate,
        p_entity: normEntity,
        p_mode: normMode
      });
      if (rpcRes?.error && isMissingOpsRpcError(rpcRes.error)) {
        rpcRes = await safeRpcCall(sb, 'get_staff_attendance_computed_rpc', {
          p_start_date: startDate,
          p_end_date: endDate,
          p_entity: normEntity
        });
      }
      if (!rpcRes?.error && rpcRes?.data && Array.isArray(rpcRes.data.summaries)) {
        staffCompRpcStore.set(key, { data: rpcRes.data, at: Date.now() });
        return rpcRes.data;
      }
      return null;
    })().finally(() => {
      staffCompInflight.delete(key);
    });
    staffCompInflight.set(key, task);
    return task;
  };

  if (!force && cached) {
    const age = now - cached.at;
    if (age < STAFF_RPC_TTL_MS) return cached.data;
    if (age < STAFF_RPC_SWR_MAX_MS) {
      void runFetch();
      return cached.data;
    }
  }
  return runFetch();
}

async function callStaffMealRpc(sb, { anchorDate, entity = 'ALL', force = false } = {}) {
  if (!sb || typeof sb.rpc !== 'function' || !anchorDate) return null;
  const normEntity = entity || 'ALL';
  const key = `${anchorDate}|${normEntity}`;
  const now = Date.now();
  const cached = staffMealRpcStore.get(key);

  const runFetch = async () => {
    if (staffMealInflight.has(key)) return staffMealInflight.get(key);
    const task = (async () => {
      const rpcRes = await safeRpcCall(sb, 'get_staff_meal_report_rpc', {
        p_anchor_date: anchorDate,
        p_entity: normEntity
      });
      if (!rpcRes?.error && rpcRes?.data && Array.isArray(rpcRes.data.rows)) {
        staffMealRpcStore.set(key, { data: rpcRes.data, at: Date.now() });
        return rpcRes.data;
      }
      return null;
    })().finally(() => {
      staffMealInflight.delete(key);
    });
    staffMealInflight.set(key, task);
    return task;
  };

  if (!force && cached) {
    const age = now - cached.at;
    if (age < STAFF_RPC_TTL_MS) return cached.data;
    if (age < STAFF_RPC_SWR_MAX_MS) {
      void runFetch();
      return cached.data;
    }
  }
  return runFetch();
}

export function invalidateOpsStateCache() {
  if (opsIdbPersistTimer) {
    clearTimeout(opsIdbPersistTimer);
    opsIdbPersistTimer = null;
  }
  opsStateCache = null;
  opsStateCacheAt = 0;
  opsStateCacheMode = '';
  opsStateLoadedDomains = new Set();
  opsStatePromise = null;
  opsStateRevalidatePromise = null;
  invalidateStaffRpcCaches();
  cacheDelete(OPS_STATE_IDB_KEY).catch(() => {});
}

function syncOpsStateCache(state, ctx) {
  opsStateCache = state;
  opsStateCacheAt = Date.now();
  opsStateCacheMode = ctx?.isDemoMode ? 'demo' : (ctx?.supabase ? 'live' : 'fallback');
  if (ctx?.isDemoMode || !ctx?.supabase) {
    opsStateLoadedDomains = new Set(OPS_ALL_DOMAINS);
  }
  state._loadedDomains = [...opsStateLoadedDomains];
  opsStatePromise = null;
  opsStateRevalidatePromise = null;
  scheduleOpsStateIdbPersist(state);
}

function buildOpsPaginationHtml(paged) {
  if (!paged || paged.totalItems <= 0) return '';
  const sizeVal = paged.pageSize === 'all' ? 'all' : String(paged.pageSize);
  return `<div class="table-pagination">
    <div class="pagination-info">Showing ${paged.startIndex}–${paged.endIndex} of ${paged.totalItems}</div>
    <div class="pagination-controls">
      <label>Rows:
        <select class="select page-size-select ops-page-size" aria-label="Rows per page">
          <option value="25" ${sizeVal === '25' ? 'selected' : ''}>25</option>
          <option value="50" ${sizeVal === '50' ? 'selected' : ''}>50</option>
          <option value="100" ${sizeVal === '100' ? 'selected' : ''}>100</option>
          <option value="all" ${sizeVal === 'all' ? 'selected' : ''}>All Rows</option>
        </select>
      </label>
      <button type="button" class="btn btn-sm btn-secondary ops-page-prev" ${paged.page <= 1 ? 'disabled' : ''}>Prev</button>
      <span class="pagination-page-label">Page ${paged.page} / ${paged.totalPages}</span>
      <button type="button" class="btn btn-sm btn-secondary ops-page-next" ${paged.page >= paged.totalPages ? 'disabled' : ''}>Next</button>
    </div>
  </div>`;
}

function bindOpsPagination(slotEl, paged, onChange) {
  if (!slotEl || !paged || paged.totalItems <= 0) return;
  slotEl.querySelector('.ops-page-size')?.addEventListener('change', e => {
    const val = e.target.value;
    onChange(1, val === 'all' ? 'all' : Number(val));
  });
  slotEl.querySelector('.ops-page-prev')?.addEventListener('click', () => {
    if (paged.page > 1) onChange(paged.page - 1, paged.pageSize);
  });
  slotEl.querySelector('.ops-page-next')?.addEventListener('click', () => {
    if (paged.page < paged.totalPages) onChange(paged.page + 1, paged.pageSize);
  });
}

let xlsxModulePromise = null;
export async function loadXlsx() {
  if (!xlsxModulePromise) {
    xlsxModulePromise = import('/vendor/xlsx.mjs')
      .then(m => (m.read ? m : m.default || m))
      .catch(async () => {
        const cdn = await import('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/xlsx.mjs');
        return cdn.read ? cdn : cdn.default || cdn;
      });
  }
  return xlsxModulePromise;
}

function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtIdr(val) {
  return `Rp ${Math.round(Number(val || 0)).toLocaleString('id-ID')}`;
}

function showFloatingSavedToast(msg, tone = 'info') {
  if (typeof document === 'undefined' || !document.body) return;
  let wrap = document.getElementById('ops-toast-wrap');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = 'ops-toast-wrap';
    wrap.className = 'ops-toast-wrap';
    document.body.appendChild(wrap);
  }
  const item = document.createElement('div');
  item.className = `ops-toast-item ops-toast-${tone}`;
  item.setAttribute('role', 'status');
  item.textContent = tone === 'ok' ? `✓ ${msg}` : msg;
  wrap.appendChild(item);
  setTimeout(() => {
    item.classList.add('is-leaving');
    setTimeout(() => item.remove(), 220);
  }, 4200);
}

function showInlineBanner(host, msg, tone = 'info') {
  showFloatingSavedToast(msg, tone);
  if (!host) return;
  const old = host.querySelector('.ops-flash-banner');
  if (old) old.remove();
  const div = document.createElement('div');
  div.className = `ops-flash-banner ops-flash-${tone}`;
  div.setAttribute('role', 'status');
  div.textContent = tone === 'ok' ? `✓ ${msg}` : msg;
  host.prepend(div);
  setTimeout(() => div.remove(), 6000);
}

async function openPrintHtml(title, bodyHtml, landscape = false) {
  const { openDomPrintPreview } = await loadDriverReportsModule();
  openDomPrintPreview({
    title,
    pagesHtml: `<div class="drv-pdf-sheet">${bodyHtml}</div>`,
    landscape
  });
}

async function exportSheetXlsx(filename, sheetName, aoa) {
  const XLSX = await loadXlsx();
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, filename);
}

async function exportMultiSheetAoaXlsx(filename, sheets = []) {
  const XLSX = await loadXlsx();
  const wb = XLSX.utils.book_new();
  for (const sh of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(Array.isArray(sh?.aoa) ? sh.aoa : []);
    if (Array.isArray(sh?.cols) && sh.cols.length) ws['!cols'] = sh.cols;
    if (Array.isArray(sh?.rows) && sh.rows.length) ws['!rows'] = sh.rows;
    if (Array.isArray(sh?.merges) && sh.merges.length) ws['!merges'] = sh.merges;
    XLSX.utils.book_append_sheet(wb, ws, String(sh?.name || 'Sheet').slice(0, 31));
  }
  XLSX.writeFile(wb, filename);
}

async function exportMultiSheetObjectsXlsx(filename, sheets = []) {
  const XLSX = await loadXlsx();
  const wb = XLSX.utils.book_new();
  for (const sh of sheets) {
    const headers = Array.isArray(sh.headers) ? sh.headers : [];
    const rows = Array.isArray(sh.rows) ? sh.rows : [];
    const ws = XLSX.utils.json_to_sheet(rows, headers.length ? { header: headers } : undefined);
    const colsSource = headers.length ? headers : Object.keys(rows[0] || {});
    ws['!cols'] = colsSource.map(h => ({ wch: Math.max(14, String(h).length + 4) }));
    XLSX.utils.book_append_sheet(wb, ws, String(sh.name || 'Sheet').slice(0, 31));
  }
  XLSX.writeFile(wb, filename);
}

function downloadOpsCsvObjects(headers, rows, filename) {
  const escCsv = v => {
    const s = String(v ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [
    headers.map(escCsv).join(','),
    ...(rows || []).map(r => headers.map(h => escCsv(r?.[h] ?? '')).join(','))
  ].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function readOpsSpreadsheetObjects(file) {
  const name = String(file?.name || '');
  if (/\.csv$/i.test(name)) {
    const text = String(await file.text()).replace(/^\uFEFF/, '');
    const rows = [];
    let row = [];
    let cell = '';
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') inQuotes = false;
        else cell += ch;
      } else if (ch === '"') inQuotes = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell);
        if (row.some(c => c.trim() !== '')) rows.push(row);
        row = [];
        cell = '';
      } else cell += ch;
    }
    row.push(cell);
    if (row.some(c => c.trim() !== '')) rows.push(row);
    if (rows.length < 2) return [];
    const headers = rows[0].map(h => String(h || '').trim());
    return rows.slice(1).map(cols => {
      const obj = {};
      headers.forEach((h, idx) => { if (h) obj[h] = cols[idx] ?? ''; });
      return obj;
    });
  }
  const XLSX = await loadXlsx();
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) throw new Error('File spreadsheet kosong.');
  return XLSX.utils.sheet_to_json(wb.Sheets[firstSheet], { defval: '' });
}

// ============================================================================
// State Adapter (Demo LocalStorage + Live Supabase)
// ============================================================================
function readStoredPlanManual() {
  try {
    const raw = JSON.parse(localStorage.getItem(STATIONERY_PLAN_MANUAL_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function saveStoredPlanManual(map) {
  try {
    localStorage.setItem(STATIONERY_PLAN_MANUAL_KEY, JSON.stringify(map || {}));
  } catch {}
}

function readStoredPrDrafts() {
  try {
    const raw = JSON.parse(localStorage.getItem(STATIONERY_PR_DRAFTS_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function saveStoredPrDrafts(drafts) {
  try {
    localStorage.setItem(STATIONERY_PR_DRAFTS_KEY, JSON.stringify(Array.isArray(drafts) ? drafts : []));
  } catch {}
}

function readStoredStockDrafts() {
  try {
    const raw = JSON.parse(localStorage.getItem(STATIONERY_STOCK_DRAFTS_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function saveStoredStockDrafts(drafts) {
  try {
    localStorage.setItem(STATIONERY_STOCK_DRAFTS_KEY, JSON.stringify(Array.isArray(drafts) ? drafts : []));
  } catch {}
}

function readStoredDepartments() {
  try {
    const raw = JSON.parse(localStorage.getItem(STATIONERY_DEPTS_KEY) || 'null');
    return Array.isArray(raw) ? raw : null;
  } catch {
    return null;
  }
}

function saveStoredDepartments(depts) {
  try {
    localStorage.setItem(STATIONERY_DEPTS_KEY, JSON.stringify(depts || []));
  } catch {}
}

function readStoredMaterialMeta() {
  try {
    const raw = JSON.parse(localStorage.getItem(STATIONERY_MATERIAL_META_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function saveStoredMaterialMeta(meta) {
  try {
    localStorage.setItem(STATIONERY_MATERIAL_META_KEY, JSON.stringify(meta || {}));
  } catch {}
}

function extractMaterialMetaMap(items = [], stkMod = null) {
  const normCode = stkMod?.normalizeMaterialCode || (v => String(v || '').trim());
  const defPUnit = stkMod?.deriveDefaultPurchaseUnit || ((_, u) => String(u || 'PCS').trim().toUpperCase());
  const out = {};
  for (const it of items || []) {
    const code = normCode(it?.item_code, 0);
    if (!code) continue;
    out[code] = {
      purchase_unit: String(it?.purchase_unit || defPUnit(it?.item_name || '', it?.unit || 'PCS')).trim().toUpperCase(),
      conversion_qty: Math.max(1, Number(it?.conversion_qty ?? 1) || 1),
      warehouse_capacity: Math.max(0, Math.round(Number(it?.warehouse_capacity ?? 0) || 0)),
      min_purchase_qty: Math.max(1, Number(it?.min_purchase_qty) || 1)
    };
  }
  return out;
}

function mergeMaterialMeta(items = [], metaMap = {}, stkMod = null) {
  const normCode = stkMod?.normalizeMaterialCode || (v => String(v || '').trim());
  const normItems = stkMod?.normalizeStationeryItems || (arr => Array.isArray(arr) ? arr : []);
  return normItems(
    (items || []).map(it => {
      const code = normCode(it?.item_code, 0);
      const meta = (code && metaMap?.[code]) || (it?.item_code && metaMap?.[it.item_code]) || null;
      if (!meta) return it;
      return {
        ...it,
        purchase_unit: meta.purchase_unit || it.purchase_unit,
        conversion_qty: meta.conversion_qty ?? it.conversion_qty,
        warehouse_capacity: meta.warehouse_capacity ?? it.warehouse_capacity,
        min_purchase_qty: meta.min_purchase_qty ?? it.min_purchase_qty
      };
    })
  );
}

function toSqlStationeryItemRow(it) {
  return {
    id: String(it.id),
    item_code: String(it.item_code),
    item_name: String(it.item_name),
    unit: String(it.unit || 'PCS'),
    opening_stock: Number(it.opening_stock ?? 0),
    current_stock: Number(it.current_stock ?? 0),
    min_stock: Number(it.min_stock ?? 2),
    is_active: it.is_active !== false,
    updated_at: new Date().toISOString()
  };
}

function buildEmptyLiveOpsState() {
  const settings = normalizeOpsSettings(DEFAULT_OPS_SETTINGS);
  const stationeryDepartments = buildFallbackStationeryDepts([], settings.stationery.canonicalSlocs);
  settings.stationery.canonicalSlocs = stationeryDepartments.map(d => d.name);
  return {
    settings,
    calendarDays: [],
    uploadBatches: [],
    rawEvents: [],
    staffReviews: [],
    staffMealOverrides: [],
    conditionalHolidays: [],
    cutiBalances: [],
    driverSchedules: [],
    driverReconciliations: [],
    driverAdjustments: { kurangGajiByDriver: {} },
    stationeryItems: [],
    stationeryDepartments,
    stationeryMovements: [],
    stationeryPlanManual: readStoredPlanManual(),
    stationeryPrDrafts: readStoredPrDrafts(),
    stationeryStockDrafts: readStoredStockDrafts(),
    hrmsConfig: readStoredDemoHrmsConfig()
  };
}

async function buildInitialDemoOpsState() {
  const [seedMod, stkMod] = await Promise.all([loadOpsSeedModule(), loadStationeryLogicModule()]);
  _cachedSeedEmployees = seedMod.SEED_EMPLOYEES;
  const settings = normalizeOpsSettings(DEFAULT_OPS_SETTINGS);
  const stationeryDepartments = stkMod.normalizeStationeryDepartments(seedMod.SEED_STATIONERY_DEPARTMENTS, settings.stationery.canonicalSlocs);
  settings.stationery.canonicalSlocs = stationeryDepartments.map(d => d.name);
  return {
    settings,
    calendarDays: structuredClone(seedMod.SEED_CALENDAR_DAYS),
    uploadBatches: structuredClone(seedMod.SEED_ATTENDANCE_BATCHES),
    rawEvents: structuredClone(seedMod.SEED_ATTENDANCE_EVENTS),
    staffReviews: structuredClone(seedMod.SEED_STAFF_REVIEWS),
    staffMealOverrides: structuredClone(seedMod.SEED_STAFF_MEAL_OVERRIDES),
    conditionalHolidays: [],
    cutiBalances: structuredClone(seedMod.SEED_CUTI_BALANCES),
    driverSchedules: structuredClone(seedMod.SEED_DRIVER_SCHEDULES),
    driverReconciliations: structuredClone(seedMod.SEED_DRIVER_RECONCILIATIONS),
    driverAdjustments: structuredClone(seedMod.SEED_DRIVER_ADJUSTMENTS),
    stationeryItems: stkMod.normalizeStationeryItems(structuredClone(seedMod.SEED_STATIONERY_ITEMS)),
    stationeryDepartments,
    stationeryMovements: structuredClone(seedMod.SEED_STATIONERY_MOVEMENTS),
    stationeryPlanManual: readStoredPlanManual(),
    stationeryPrDrafts: readStoredPrDrafts(),
    stationeryStockDrafts: readStoredStockDrafts(),
    hrmsConfig: readStoredDemoHrmsConfig()
  };
}

export async function readDemoOpsState() {
  try {
    const raw = JSON.parse(localStorage.getItem(DEMO_OPS_STORAGE_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      const [seedMod, stkMod] = await Promise.all([loadOpsSeedModule(), loadStationeryLogicModule()]);
      _cachedSeedEmployees = seedMod.SEED_EMPLOYEES;
      const settings = normalizeOpsSettings(raw.settings || DEFAULT_OPS_SETTINGS);
      const rawDepts = Array.isArray(raw.stationeryDepartments) && raw.stationeryDepartments.length
        ? raw.stationeryDepartments
        : (readStoredDepartments() || seedMod.SEED_STATIONERY_DEPARTMENTS);
      const stationeryDepartments = stkMod.normalizeStationeryDepartments(rawDepts, settings.stationery.canonicalSlocs);
      settings.stationery.canonicalSlocs = stationeryDepartments.map(d => d.name);

      let atkItems = stkMod.normalizeStationeryItems(
        Array.isArray(raw.stationeryItems) && raw.stationeryItems.length ? raw.stationeryItems : seedMod.SEED_STATIONERY_ITEMS
      );
      let atkMovements = Array.isArray(raw.stationeryMovements) ? raw.stationeryMovements : structuredClone(seedMod.SEED_STATIONERY_MOVEMENTS);

      // One-time cleanup so leftover stock numbers & old sample movements start cleanly at 0
      if (!localStorage.getItem(ATK_STOCK_CLEANUP_KEY)) {
        atkItems = atkItems.map(it => ({ ...it, opening_stock: 0, current_stock: 0 }));
        atkMovements = [];
      }

      const nextState = {
        settings,
        calendarDays: Array.isArray(raw.calendarDays) ? raw.calendarDays : structuredClone(seedMod.SEED_CALENDAR_DAYS),
        uploadBatches: Array.isArray(raw.uploadBatches) ? raw.uploadBatches : structuredClone(seedMod.SEED_ATTENDANCE_BATCHES),
        rawEvents: Array.isArray(raw.rawEvents) ? raw.rawEvents : structuredClone(seedMod.SEED_ATTENDANCE_EVENTS),
        staffReviews: Array.isArray(raw.staffReviews) ? raw.staffReviews : structuredClone(seedMod.SEED_STAFF_REVIEWS),
        staffMealOverrides: Array.isArray(raw.staffMealOverrides) ? raw.staffMealOverrides : structuredClone(seedMod.SEED_STAFF_MEAL_OVERRIDES),
        conditionalHolidays: Array.isArray(raw.conditionalHolidays) ? raw.conditionalHolidays : [],
        cutiBalances: Array.isArray(raw.cutiBalances) ? raw.cutiBalances : structuredClone(seedMod.SEED_CUTI_BALANCES),
        driverSchedules: Array.isArray(raw.driverSchedules) ? raw.driverSchedules : structuredClone(seedMod.SEED_DRIVER_SCHEDULES),
        driverReconciliations: Array.isArray(raw.driverReconciliations) ? raw.driverReconciliations : structuredClone(seedMod.SEED_DRIVER_RECONCILIATIONS),
        driverAdjustments: raw.driverAdjustments && typeof raw.driverAdjustments === 'object' ? raw.driverAdjustments : structuredClone(seedMod.SEED_DRIVER_ADJUSTMENTS),
        stationeryItems: atkItems,
        stationeryDepartments,
        stationeryMovements: atkMovements,
        stationeryPlanManual: raw.stationeryPlanManual && typeof raw.stationeryPlanManual === 'object'
          ? raw.stationeryPlanManual
          : readStoredPlanManual(),
        stationeryPrDrafts: Array.isArray(raw.stationeryPrDrafts)
          ? raw.stationeryPrDrafts
          : readStoredPrDrafts(),
        stationeryStockDrafts: Array.isArray(raw.stationeryStockDrafts)
          ? raw.stationeryStockDrafts
          : readStoredStockDrafts(),
        hrmsConfig: raw.hrmsConfig && typeof raw.hrmsConfig === 'object'
          ? normalizeHrmsConnectorConfig(raw.hrmsConfig)
          : readStoredDemoHrmsConfig()
      };
      if (!localStorage.getItem(ATK_STOCK_CLEANUP_KEY)) {
        localStorage.setItem(ATK_STOCK_CLEANUP_KEY, '1');
        saveDemoOpsState(nextState);
      }
      return nextState;
    }
  } catch {}
  localStorage.setItem(ATK_STOCK_CLEANUP_KEY, '1');
  const initial = await buildInitialDemoOpsState();
  saveDemoOpsState(initial);
  return initial;
}

export function saveDemoOpsState(nextState) {
  try {
    localStorage.setItem(DEMO_OPS_STORAGE_KEY, JSON.stringify(nextState));
  } catch {}
  return nextState;
}

function applyOpsSettingsRows(state, settingsRows, materialMeta) {
  let deptRows = null;
  let nextMeta = materialMeta || readStoredMaterialMeta();
  if (Array.isArray(settingsRows)) {
    const opsRow = settingsRows.find(r => r.key === OPS_SETTINGS_KEY);
    const adjRow = settingsRows.find(r => r.key === DRIVER_ADJUSTMENTS_KEY);
    const deptRow = settingsRows.find(r => r.key === STATIONERY_DEPTS_KEY);
    const planRow = settingsRows.find(r => r.key === STATIONERY_PLAN_MANUAL_KEY);
    const draftsRow = settingsRows.find(r => r.key === STATIONERY_PR_DRAFTS_KEY);
    const stockDraftsRow = settingsRows.find(r => r.key === STATIONERY_STOCK_DRAFTS_KEY);
    const matMetaRow = settingsRows.find(r => r.key === STATIONERY_MATERIAL_META_KEY);
    const hrmsRow = settingsRows.find(r => r.key === HRMS_CONNECTOR_SETTINGS_KEY);
    if (opsRow?.value) state.settings = normalizeOpsSettings(opsRow.value);
    if (adjRow?.value && typeof adjRow.value === 'object') state.driverAdjustments = adjRow.value;
    if (Array.isArray(deptRow?.value)) deptRows = deptRow.value;
    if (planRow?.value && typeof planRow.value === 'object') state.stationeryPlanManual = planRow.value;
    if (Array.isArray(draftsRow?.value)) state.stationeryPrDrafts = draftsRow.value;
    if (Array.isArray(stockDraftsRow?.value)) state.stationeryStockDrafts = stockDraftsRow.value;
    if (matMetaRow?.value && typeof matMetaRow.value === 'object') {
      nextMeta = { ...nextMeta, ...matMetaRow.value };
    }
    if (hrmsRow?.value && typeof hrmsRow.value === 'object') {
      state.hrmsConfig = normalizeHrmsConnectorConfig(hrmsRow.value);
    }
  }
  state.stationeryDepartments = buildFallbackStationeryDepts(
    deptRows || readStoredDepartments(),
    state.settings.stationery.canonicalSlocs
  );
  state.settings.stationery.canonicalSlocs = state.stationeryDepartments.map(d => d.name);
  return nextMeta;
}

export async function fetchStaffAttendanceSummaryRpc(sb, startDate, endDate, entity = 'ALL') {
  if (!sb || typeof sb.rpc !== 'function' || !startDate || !endDate) return null;
  try {
    const { data, error } = await sb.rpc('get_staff_attendance_summary_rpc', {
      p_start_date: startDate,
      p_end_date: endDate,
      p_entity: entity || 'ALL'
    });
    if (error || !data || typeof data !== 'object') return null;
    return data;
  } catch {
    return null;
  }
}

export async function fetchStationeryPeriodikBundleRpc(sb, monthKey = null, horizon = '2w') {
  if (!sb || typeof sb.rpc !== 'function') return null;
  try {
    const { data, error } = await sb.rpc('get_stationery_periodik_bundle', {
      p_month: monthKey || null,
      p_horizon: horizon || '2w'
    });
    if (error || !data || typeof data !== 'object') return null;
    return data;
  } catch {
    return null;
  }
}

async function fetchFreshLiveOpsState(sb, domain = 'all', baseState = null) {
  const targetDomain = normalizeOpsDomainKey(domain);
  const loadedTargets = expandOpsDomainTargets(targetDomain);
  const state = baseState && typeof baseState === 'object' ? { ...baseState } : buildEmptyLiveOpsState();
  const daysBack = targetDomain === 'attendance' ? 75 : 120;
  const cutoffIso = resolveOpsCutoffIso(daysBack);

  try {
    if (typeof sb.rpc === 'function') {
      const rpcRes = await sb.rpc('list_ops_domain_bundle', { p_domain: targetDomain, p_days_back: daysBack });
      if (!rpcRes?.error && rpcRes?.data && typeof rpcRes.data === 'object') {
        const bundle = rpcRes.data;
        const materialMeta = applyOpsSettingsRows(state, bundle.settingsRows, readStoredMaterialMeta());
        if (Array.isArray(bundle.calendarDays)) state.calendarDays = bundle.calendarDays;
        if (Array.isArray(bundle.uploadBatches)) state.uploadBatches = bundle.uploadBatches;
        if (Array.isArray(bundle.rawEvents)) state.rawEvents = bundle.rawEvents;
        if (Array.isArray(bundle.staffReviews)) state.staffReviews = bundle.staffReviews;
        if (Array.isArray(bundle.conditionalHolidays)) state.conditionalHolidays = bundle.conditionalHolidays;
        if (Array.isArray(bundle.cutiBalances)) state.cutiBalances = bundle.cutiBalances;
        if (Array.isArray(bundle.staffMealOverrides)) state.staffMealOverrides = bundle.staffMealOverrides;
        if (Array.isArray(bundle.driverSchedules)) state.driverSchedules = bundle.driverSchedules;
        if (Array.isArray(bundle.driverReconciliations)) state.driverReconciliations = bundle.driverReconciliations;
        if (Array.isArray(bundle.stationeryItems) && (bundle.stationeryItems.length || state.stationeryItems.length)) {
          const stkMod = await loadStationeryLogicModule();
          state.stationeryItems = bundle.stationeryItems.length
            ? mergeMaterialMeta(bundle.stationeryItems, materialMeta, stkMod)
            : mergeMaterialMeta(state.stationeryItems, materialMeta, stkMod);
        }
        if (Array.isArray(bundle.stationeryMovements)) state.stationeryMovements = bundle.stationeryMovements;
        return { state, loadedTargets };
      }
      if (rpcRes?.error && !isMissingOpsRpcError(rpcRes.error)) {
        console.warn('Operational RPC bundle fallback:', rpcRes.error.message || rpcRes.error);
      }
    }

    const needCalendar = targetDomain === 'all' || targetDomain === 'attendance' || targetDomain === 'driver';
    const needAttendance = targetDomain === 'all' || targetDomain === 'attendance';
    const needDriver = targetDomain === 'all' || targetDomain === 'driver';
    const needVehicle = targetDomain === 'all' || targetDomain === 'driver' || targetDomain === 'vehicle';
    const needStationery = targetDomain === 'all' || targetDomain === 'stationery';

    const queryPlan = [];
    const runTask = (slotName, promise) => queryPlan.push([slotName, promise]);

    runTask('settings', sb.from('portal_settings').select('key,value').in('key', [
      OPS_SETTINGS_KEY,
      DRIVER_ADJUSTMENTS_KEY,
      STATIONERY_DEPTS_KEY,
      STATIONERY_PLAN_MANUAL_KEY,
      STATIONERY_PR_DRAFTS_KEY,
      STATIONERY_STOCK_DRAFTS_KEY,
      STATIONERY_MATERIAL_META_KEY,
      HRMS_CONNECTOR_SETTINGS_KEY
    ]));

    if (needCalendar) {
      runTask('calendarDays', sb.from('attendance_calendar_days').select('*').order('cal_date', { ascending: true }));
      const evQuery = sb.from('attendance_raw_events').select('*');
      runTask('rawEvents', (typeof evQuery.gte === 'function' ? evQuery.gte('work_date', cutoffIso) : evQuery)
        .order('work_date', { ascending: false })
        .limit(2500));
    }

    if (needAttendance) {
      runTask('uploadBatches', sb.from('attendance_upload_batches').select('*').order('created_at', { ascending: false }).limit(30));
      const revQuery = sb.from('staff_attendance_reviews').select('*');
      runTask('staffReviews', typeof revQuery.gte === 'function' ? revQuery.gte('work_date', cutoffIso) : revQuery);
      runTask('conditionalHolidays', sb.from('staff_conditional_holidays').select('*'));
      runTask('cutiBalances', sb.from('employee_leave_balances').select('*').order('employee_name', { ascending: true }));
      const mealQuery = sb.from('staff_meal_overrides').select('*');
      runTask('staffMealOverrides', typeof mealQuery.gte === 'function' ? mealQuery.gte('work_date', cutoffIso) : mealQuery);
    }

    if (needVehicle) {
      const drvQuery = sb.from('driver_daily_schedules').select('*');
      runTask('driverSchedules', (typeof drvQuery.gte === 'function' ? drvQuery.gte('work_date', cutoffIso) : drvQuery)
        .order('work_date', { ascending: false }));
    }

    if (needDriver) {
      const recQuery = sb.from('driver_attendance_reconciliations').select('*');
      runTask('driverReconciliations', typeof recQuery.gte === 'function' ? recQuery.gte('work_date', cutoffIso) : recQuery);
    }

    if (needStationery) {
      runTask('stationeryItems', sb.from('stationery_items').select('*').order('item_name', { ascending: true }));
      runTask('stationeryMovements', sb.from('stationery_movements').select('*').order('tx_date', { ascending: false }).order('created_at', { ascending: false }).limit(5000));
    }

    const settled = await Promise.allSettled(queryPlan.map(([, p]) => p));
    const results = Object.create(null);
    queryPlan.forEach(([name], i) => {
      results[name] = settled[i]?.status === 'fulfilled' ? settled[i].value : null;
    });

    const materialMeta = applyOpsSettingsRows(state, results.settings?.data, readStoredMaterialMeta());

    if (Array.isArray(results.calendarDays?.data)) state.calendarDays = results.calendarDays.data;
    if (Array.isArray(results.uploadBatches?.data)) state.uploadBatches = results.uploadBatches.data;
    if (Array.isArray(results.rawEvents?.data)) state.rawEvents = results.rawEvents.data;
    if (Array.isArray(results.staffReviews?.data)) state.staffReviews = results.staffReviews.data;
    if (Array.isArray(results.conditionalHolidays?.data)) state.conditionalHolidays = results.conditionalHolidays.data;
    if (Array.isArray(results.cutiBalances?.data)) state.cutiBalances = results.cutiBalances.data;
    if (Array.isArray(results.driverSchedules?.data)) state.driverSchedules = results.driverSchedules.data;
    if (needStationery) {
      const stkMod = await loadStationeryLogicModule();
      if (Array.isArray(results.stationeryItems?.data) && results.stationeryItems.data.length) {
        state.stationeryItems = mergeMaterialMeta(results.stationeryItems.data, materialMeta, stkMod);
      } else {
        state.stationeryItems = mergeMaterialMeta(state.stationeryItems, materialMeta, stkMod);
      }
      if (Array.isArray(results.stationeryMovements?.data)) state.stationeryMovements = results.stationeryMovements.data;
    }
    if (Array.isArray(results.driverReconciliations?.data)) state.driverReconciliations = results.driverReconciliations.data;
    if (Array.isArray(results.staffMealOverrides?.data)) state.staffMealOverrides = results.staffMealOverrides.data;
  } catch (err) {
    console.warn('Operational schema check fallback:', err?.message || err);
  }
  return { state, loadedTargets };
}

function triggerOpsBackgroundRevalidate(sb, modeKey, domain = 'all') {
  if (opsStateRevalidatePromise || opsStatePromise || !sb) return;
  const targetDomain = normalizeOpsDomainKey(domain);
  opsStateRevalidatePromise = fetchFreshLiveOpsState(sb, targetDomain, opsStateCache)
    .then(({ state: fresh, loadedTargets }) => {
      opsStateCache = fresh;
      opsStateCacheAt = Date.now();
      opsStateCacheMode = modeKey;
      loadedTargets.forEach(d => opsStateLoadedDomains.add(d));
      fresh._loadedDomains = [...opsStateLoadedDomains];
      cacheSet(OPS_STATE_IDB_KEY, fresh).catch(() => {});
      return fresh;
    })
    .catch(() => null)
    .finally(() => {
      opsStateRevalidatePromise = null;
    });
}

async function loadOpsState(ctx, force = false, options = {}) {
  const domain = normalizeOpsDomainKey(options?.domain || 'all');
  const requiredTargets = expandOpsDomainTargets(domain);
  const modeKey = ctx.isDemoMode ? 'demo' : (ctx.supabase ? 'live' : 'fallback');
  const hasAllDomainsLoaded = () => requiredTargets.every(d => opsStateLoadedDomains.has(d));

  if (!force && opsStateCache && opsStateCacheMode === modeKey && hasAllDomainsLoaded()) {
    if ((Date.now() - opsStateCacheAt) >= OPS_STATE_TTL_MS && modeKey === 'live') {
      triggerOpsBackgroundRevalidate(ctx.supabase, modeKey, domain);
    }
    return opsStateCache;
  }
  if (ctx.isDemoMode || !ctx.supabase) {
    const demoState = await readDemoOpsState();
    opsStateCache = demoState;
    opsStateCacheAt = Date.now();
    opsStateCacheMode = modeKey;
    opsStateLoadedDomains = new Set(OPS_ALL_DOMAINS);
    return demoState;
  }
  if (!force && opsStatePromise && hasAllDomainsLoaded()) {
    return opsStatePromise;
  }
  const sb = ctx.supabase;
  const fetchTask = (async () => {
    if (!force && !opsStateCache) {
      const idb = await cacheGet(OPS_STATE_IDB_KEY, { maxAgeMs: OPS_STATE_IDB_MAX_AGE_MS }).catch(() => null);
      if (idb?.value && typeof idb.value === 'object' && idb.value.settings) {
        opsStateCache = idb.value;
        opsStateCacheAt = idb.savedAt || Date.now();
        opsStateCacheMode = modeKey;
        const storedDomains = Array.isArray(idb.value._loadedDomains) && idb.value._loadedDomains.length
          ? idb.value._loadedDomains
          : OPS_ALL_DOMAINS;
        opsStateLoadedDomains = new Set(storedDomains);
        if (hasAllDomainsLoaded()) {
          if (idb.stale || (Date.now() - opsStateCacheAt) >= OPS_STATE_TTL_MS) {
            triggerOpsBackgroundRevalidate(sb, modeKey, domain);
          }
          return opsStateCache;
        }
      }
    }
    const { state, loadedTargets } = await fetchFreshLiveOpsState(sb, domain, opsStateCache);
    opsStateCache = state;
    opsStateCacheAt = Date.now();
    opsStateCacheMode = modeKey;
    loadedTargets.forEach(d => opsStateLoadedDomains.add(d));
    state._loadedDomains = [...opsStateLoadedDomains];
    cacheSet(OPS_STATE_IDB_KEY, state).catch(() => {});
    return state;
  })();

  if (domain === 'all' && !opsStatePromise) {
    opsStatePromise = fetchTask.finally(() => {
      opsStatePromise = null;
    });
    return opsStatePromise;
  }
  return fetchTask;
}

export function preloadOpsState(ctx, options = {}) {
  const domainTask = loadOpsState(ctx, false, options).catch(() => null);
  const view = String(options?.view || '');
  if (!ctx?.isDemoMode && typeof ctx?.supabase?.rpc === 'function' && view) {
    const hostEl = typeof document !== 'undefined' ? document.getElementById('main-content') : null;
    const todayIso = getLocalTodayIso();
    if (view === 'attendanceStaffManagement') {
      const df = hostEl?.dataset?.staffDateFrom || todayIso;
      const dtRaw = hostEl?.dataset?.staffDateTo || df;
      const dt = dtRaw < df ? df : dtRaw;
      const ent = hostEl?.dataset?.staffEntity || 'ALL';
      void callStaffComputedRpc(ctx.supabase, { startDate: df, endDate: dt, entity: ent, mode: 'manage' });
    } else if (view === 'attendanceStaffReports') {
      const activeCard = hostEl?.dataset?.staffRepCard || 'absensi';
      const ent = hostEl?.dataset?.staffRepEntity || 'ALL';
      if (activeCard === 'uang_makan') {
        const anchor = hostEl?.dataset?.staffMealAnchor || todayIso;
        void callStaffMealRpc(ctx.supabase, { anchorDate: anchor, entity: ent });
      } else {
        const seedSettings = opsStateCache?.settings || DEFAULT_OPS_SETTINGS;
        const periodKey = hostEl?.dataset?.staffRepPeriod || getStaffPayrollPeriodKeyForDate(todayIso, seedSettings);
        const absWin = getStaffPayrollPeriodWindow(periodKey, seedSettings);
        void callStaffComputedRpc(ctx.supabase, { startDate: absWin.startDate, endDate: absWin.endDate, entity: ent, mode: 'report' });
      }
    }
  }
  return domainTask;
}

let liveEmployeesCache = null;
let liveEmployeesFetchPromise = null;

async function ensureLiveEmployeesLoaded(ctx) {
  const fromDir = Array.isArray(ctx?.getEmployees?.()) ? ctx.getEmployees() : [];
  if (fromDir.some(e => Boolean(normalizeUuidOrNull(e?.id)))) {
    liveEmployeesCache = fromDir;
    return fromDir;
  }
  if (ctx?.isDemoMode || !ctx?.supabase) {
    if (fromDir.length) return fromDir;
    if (!_cachedSeedEmployees.length) {
      const { SEED_EMPLOYEES } = await loadOpsSeedModule();
      _cachedSeedEmployees = SEED_EMPLOYEES;
    }
    return [..._cachedSeedEmployees];
  }
  if (Array.isArray(liveEmployeesCache) && liveEmployeesCache.some(e => Boolean(normalizeUuidOrNull(e?.id)))) {
    return liveEmployeesCache;
  }
  if (!liveEmployeesFetchPromise) {
    liveEmployeesFetchPromise = (async () => {
      try {
        const all = [];
        for (let offset = 0; offset < 5000; offset += 1000) {
          let q = ctx.supabase
            .from('employees')
            .select('id,applicant_id,employee_no,full_name,department,position,employment_status,join_date,home_base,company_entity');
          if (typeof q.order === 'function') q = q.order('created_at', { ascending: false }).order('id', { ascending: true });
          if (typeof q.range === 'function') q = q.range(offset, offset + 999);
          else if (typeof q.limit === 'function') q = q.limit(1000);
          const res = await q;
          if (res?.error || !Array.isArray(res?.data) || !res.data.length) break;
          all.push(...res.data);
          if (typeof q.range !== 'function' || res.data.length < 1000) break;
        }
        if (all.length) {
          liveEmployeesCache = all;
          return all;
        }
      } catch {}
      return fromDir;
    })().finally(() => {
      liveEmployeesFetchPromise = null;
    });
  }
  return liveEmployeesFetchPromise;
}

function getAllKnownEmployees(ctx) {
  const fromDir = Array.isArray(ctx?.getEmployees?.()) ? ctx.getEmployees() : [];
  if (fromDir.length) return fromDir;
  if (!ctx?.isDemoMode && ctx?.supabase) {
    return Array.isArray(liveEmployeesCache) ? liveEmployeesCache : [];
  }
  return [..._cachedSeedEmployees];
}

// ============================================================================
// 1. ATTENDANCE UPLOAD CENTER
// ============================================================================
function renderBatchStatusBadge(status = '') {
  const s = String(status || '').trim().toLowerCase();
  if (s === 'failed') return '<span class="pill danger">Gagal</span>';
  if (s === 'processing') return '<span class="pill gold">Diproses</span>';
  if (s === 'partial_exceptions') return '<span class="pill gold">Ada Pengecualian</span>';
  return '<span class="pill green">Selesai</span>';
}

export function chunkPunchesByEmpDate(punches, maxChunkSize = 1200) {
  const byKey = new Map();
  for (const p of punches || []) {
    const k = `${compactNik(p.employee_no || p.machine_pin || '')}|${p.work_date || ''}`;
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(p);
  }
  const chunks = [];
  let cur = [];
  for (const list of byKey.values()) {
    if (cur.length && cur.length + list.length > maxChunkSize) {
      chunks.push(cur);
      cur = [];
    }
    cur.push(...list);
  }
  if (cur.length || !chunks.length) chunks.push(cur);
  return chunks;
}

export async function submitAttendanceBatch({
  ctx,
  state,
  employees = [],
  filename = 'upload.xlsx',
  sourceType = 'laporan_absensi_sync',
  rawPunches = [],
  fileHash = '',
  parseAudit = null,
  fetchScopeFn = null,
  onProgress = null
}) {
  const parsedDates = rawPunches.map(p => p.work_date).filter(Boolean).sort();
  const minDate = parsedDates[0] || '';
  const maxDate = parsedDates[parsedDates.length - 1] || '';
  const resolvedFileHash = fileHash || computeSimpleHashHex(`${filename}|${JSON.stringify(rawPunches)}`);
  const baseReconciliation = {
    sheetName: parseAudit?.sheetName || '',
    headerRowIndex: Number.isInteger(parseAudit?.headerRowIndex) ? parseAudit.headerRowIndex : null,
    physicalRowCount: Number(parseAudit?.physicalRowCount ?? rawPunches.length),
    dataRowCount: Number(parseAudit?.dataRowCount ?? rawPunches.length),
    parsedValidCount: rawPunches.length,
    rejectedRowCount: Number(parseAudit?.rejectedRows?.length || 0),
    rejectedRows: Array.isArray(parseAudit?.rejectedRows) ? parseAudit.rejectedRows.slice(0, 50) : [],
    legendSkippedCount: Number(parseAudit?.skippedLegendRows?.length || 0),
    warnings: Array.isArray(parseAudit?.warnings) ? parseAudit.warnings : []
  };

  // Fast Backend SQL Ingestion Engine (server-side alias resolution, multi-tap folding, HR lock protection)
  if (!ctx.isDemoMode && typeof ctx.supabase?.rpc === 'function') {
    const batchId = `batch-${computeSimpleHashHex(`${filename}|${resolvedFileHash}|${Date.now()}|${rawPunches.length}`)}`;
    const punchChunks = chunkPunchesByEmpDate(rawPunches, 1200);
    let usedBackendIngest = false;
    let batchInsertedOnServer = false;
    let totalAccepted = 0;
    let totalUpdated = 0;
    let totalDuplicates = 0;
    let totalHrLocked = 0;
    let totalExceptions = 0;
    let totalServerRejected = 0;
    let totalLegendSkipped = 0;
    let serverRejectedSamples = [];
    let finalBatch = null;

    for (let ci = 0; ci < punchChunks.length; ci++) {
      if (punchChunks.length > 1 && typeof onProgress === 'function') {
        onProgress(ci + 1, punchChunks.length);
      }
      const chunkPayload = punchChunks[ci].map(p => ({
        sheet_name: p.sheet_name || p.raw_payload?._source?.sheetName || parseAudit?.sheetName || '',
        excel_row: p.excel_row || p.raw_payload?._source?.excelRow || null,
        employee_no: p.employee_no || p.machine_pin || '',
        machine_pin: p.machine_pin || '',
        employee_name: p.employee_name || '',
        work_date: p.work_date || '',
        punch_time: p.punch_time || '',
        direction: p.direction || '',
        check_in: p.check_in || '',
        check_out: p.check_out || '',
        raw_code: p.raw_code || '',
        source_status: p.source_status || '',
        department: p.department || '',
        home_base: p.home_base || '',
        position: p.position || '',
        raw_payload: p.raw_payload && typeof p.raw_payload === 'object' ? p.raw_payload : {}
      }));

      let rpcRes = null;
      let thrownErr = null;
      try {
        rpcRes = await ctx.supabase.rpc('ingest_attendance_batch_rpc', {
          p_batch: {
            id: batchId,
            source_type: sourceType,
            filename,
            file_hash: resolvedFileHash,
            period_start: minDate || null,
            period_end: maxDate || null,
            row_count: rawPunches.length,
            append_chunk: ci > 0,
            has_more_chunks: ci < punchChunks.length - 1,
            ...(ci === 0 ? { reconciliation: baseReconciliation } : {})
          },
          p_punches: chunkPayload
        });
      } catch (err) {
        thrownErr = err;
      }

      if (!thrownErr && !rpcRes?.error && rpcRes?.data?.ok) {
        usedBackendIngest = true;
        batchInsertedOnServer = true;
        finalBatch = rpcRes.data.batch || finalBatch;
        totalAccepted += Number(rpcRes.data.acceptedCount || 0);
        totalUpdated += Number(rpcRes.data.updatedCount || 0);
        totalDuplicates += Number(rpcRes.data.duplicateCount || 0);
        totalHrLocked += Number(rpcRes.data.hrLockedSkippedCount || 0);
        totalExceptions += Number(rpcRes.data.exceptionCount || 0);
        totalServerRejected += Number(rpcRes.data.rejectedCount || 0);
        totalLegendSkipped += Number(rpcRes.data.legendSkippedCount || 0);
        if (Array.isArray(rpcRes.data.rejectedRows) && rpcRes.data.rejectedRows.length) {
          serverRejectedSamples.push(...rpcRes.data.rejectedRows);
        }
      } else if (ci === 0 && !thrownErr && isMissingOpsRpcError(rpcRes?.error)) {
        usedBackendIngest = false;
        break;
      } else {
        const errObj = thrownErr || rpcRes?.error || { message: 'RPC error' };
        const errText = formatAppError(errObj);
        const failDetail = `Chunk ${ci + 1}/${punchChunks.length} gagal: ${errText}`;
        if (batchInsertedOnServer || ci > 0) {
          await safeRpcCall(ctx.supabase, 'fail_attendance_batch_rpc', {
            p_batch_id: batchId,
            p_error: failDetail
          });
        }
        return {
          ok: false,
          mode: 'server',
          batchId,
          failedChunkIndex: ci,
          totalChunks: punchChunks.length,
          errorMessage: `Gagal memproses batch di server (${failDetail})`
        };
      }
    }

    if (usedBackendIngest) {
      const totalRejected = baseReconciliation.rejectedRowCount + totalServerRejected;
      return {
        ok: true,
        mode: 'server',
        batch: finalBatch,
        acceptedCount: totalAccepted,
        updatedCount: totalUpdated,
        duplicateCount: totalDuplicates,
        hrLockedSkippedCount: totalHrLocked,
        exceptionCount: totalExceptions,
        rejectedCount: totalRejected,
        reconciliation: {
          ...baseReconciliation,
          serverRejectedCount: totalServerRejected,
          serverLegendSkippedCount: totalLegendSkipped,
          rejectedRowCount: totalRejected,
          rejectedRows: [...baseReconciliation.rejectedRows, ...serverRejectedSamples].slice(0, 50),
          acceptedCount: totalAccepted,
          updatedCount: totalUpdated,
          duplicateCount: totalDuplicates,
          hrLockedSkippedCount: totalHrLocked,
          exceptionCount: totalExceptions
        }
      };
    }
  }

  const scopeData = typeof fetchScopeFn === 'function'
    ? await fetchScopeFn(minDate, maxDate)
    : { scopeEvents: state.rawEvents || [], scopeReviews: state.staffReviews || [], identityAliases: [] };

  const result = buildAttendanceBatchResult({
    filename,
    sourceType,
    rawPunches,
    fileHash: resolvedFileHash,
    parseAudit,
    existingEvents: scopeData.scopeEvents || [],
    existingReviews: scopeData.scopeReviews || [],
    employees,
    identityAliases: scopeData.identityAliases || [],
    settings: state.settings
  });

  if (ctx.isDemoMode) {
    return { ok: true, mode: 'demo', result };
  }

  const touchedEvents = [...result.accepted, ...result.updated];
  const completedKeys = result.updated
    .filter(u => u.check_in && u.check_out)
    .map(u => ({ employee_no: u.employee_no, work_date: u.work_date }));

  let usedRpc = false;
  if (typeof ctx.supabase.rpc === 'function') {
    const chunkSize = 1200;
    if (!touchedEvents.length) {
      const rpcRes = await ctx.supabase.rpc('upsert_attendance_batch_rpc', {
        p_batch: result.batch,
        p_events: [],
        p_completed_keys: []
      });
      if (!rpcRes?.error) {
        usedRpc = true;
      } else if (!isMissingOpsRpcError(rpcRes.error)) {
        return {
          ok: false,
          mode: 'fallback-rpc',
          errorMessage: `Gagal menyimpan batch absensi: ${formatAppError(rpcRes.error)}`
        };
      }
    } else {
      for (let i = 0; i < touchedEvents.length; i += chunkSize) {
        const evChunk = touchedEvents.slice(i, i + chunkSize);
        const rpcRes = await ctx.supabase.rpc('upsert_attendance_batch_rpc', {
          p_batch: result.batch,
          p_events: evChunk,
          p_completed_keys: i === 0 ? completedKeys : []
        });
        if (!rpcRes?.error) {
          usedRpc = true;
        } else if (isMissingOpsRpcError(rpcRes.error)) {
          usedRpc = false;
          break;
        } else {
          return {
            ok: false,
            mode: 'fallback-rpc',
            errorMessage: `Gagal menyimpan log absensi batch: ${formatAppError(rpcRes.error)}`
          };
        }
      }
    }
  }

  if (!usedRpc) {
    const { reconciliation: _rec, error_message: _errMsg, ...legacyBatch } = result.batch;
    const { error: batErr } = await ctx.supabase.from('attendance_upload_batches').insert(legacyBatch);
    if (batErr) {
      return {
        ok: false,
        mode: 'rest',
        errorMessage: `Gagal menyimpan batch absensi: ${formatAppError(batErr)}`
      };
    }
    if (result.accepted.length) {
      for (let i = 0; i < result.accepted.length; i += 200) {
        const chunk = result.accepted.slice(i, i + 200);
        const evQuery = ctx.supabase.from('attendance_raw_events');
        const { error: evErr } = typeof evQuery.upsert === 'function'
          ? await evQuery.upsert(chunk, { onConflict: 'id' })
          : await evQuery.insert(chunk);
        if (evErr) {
          return {
            ok: false,
            mode: 'rest',
            errorMessage: `Batch tersimpan, namun sebagian log baru gagal disimpan: ${formatAppError(evErr)}`
          };
        }
      }
    }
    if (result.updated.length) {
      for (let i = 0; i < result.updated.length; i += 20) {
        const chunk = result.updated.slice(i, i + 20);
        const chunkRes = await Promise.all(
          chunk.map(u =>
            ctx.supabase.from('attendance_raw_events').update({
              batch_id: result.batch.id,
              employee_no: u.employee_no,
              employee_name: u.employee_name,
              check_in: u.check_in,
              check_out: u.check_out,
              raw_code: u.raw_code,
              source_status: u.source_status,
              fingerprint: u.fingerprint,
              raw_payload: u.raw_payload,
              is_exception: Boolean(u.is_exception),
              exception_reason: u.exception_reason || null
            }).eq('id', u.id)
          )
        );
        const firstErr = chunkRes.find(r => r?.error)?.error;
        if (firstErr) {
          return {
            ok: false,
            mode: 'rest',
            errorMessage: `Batch tersimpan, namun sebagian pembaruan lanjutan gagal disimpan: ${formatAppError(firstErr)}`
          };
        }
        const completedChunk = chunk.filter(u => u.check_in && u.check_out);
        if (completedChunk.length) {
          await Promise.all(
            completedChunk.map(u =>
              ctx.supabase
                .from('staff_attendance_reviews')
                .delete()
                .eq('employee_no', u.employee_no)
                .eq('work_date', u.work_date)
                .eq('is_confirmed', false)
            )
          ).catch(() => {});
        }
      }
    }
  }

  return { ok: true, mode: usedRpc ? 'fallback-rpc' : 'rest', result };
}

export async function renderAttendanceUploadView(host, ctx) {
  const state = await loadOpsState(ctx, false, { domain: 'attendance' });
  const employees = getAllKnownEmployees(ctx);
  const exceptions = state.rawEvents.filter(e => e.is_exception);

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Attendance Upload Center</h2>
          </div>
          <div class="ops-actions">
            ${ctx.isDemoMode ? '<button type="button" class="btn btn-secondary" id="ops-att-demo-sample">Simulasi Upload Ulang (Dedup Check)</button>' : ''}
          </div>
        </div>
        <div class="ops-form-grid">
          <label class="ops-field">
            <span>Sumber File Absensi</span>
            <select id="ops-upload-source" class="input">
              <option value="auto" selected>Auto-Detect Kolom File</option>
              <option value="laporan_absensi_sync">Laporan Absensi Sync (.xlsx)</option>
              <option value="mitra_transaksi">1. Laporan Transaksi (.xls / .xlsx)</option>
              <option value="mitra_presensi">2. Data Presensi Mesin (.xls / .xlsx)</option>
              <option value="radin_xlsx">3. Karyawan Radin Export (.xlsx)</option>
            </select>
          </label>
          <label class="ops-field">
            <span>Pilih File Absensi</span>
            <input id="ops-upload-file" type="file" accept=".xls,.xlsx,.csv" class="input">
          </label>
          <div class="ops-field ops-field-end">
            <button type="button" class="btn btn-primary" id="ops-upload-run">Proses &amp; Simpan Batch</button>
          </div>
        </div>
      </div>

      <div class="kpi-grid ops-kpi-4">
        <div class="card kpi-card"><div class="kpi-label">Batch Terproses</div><div class="kpi-val">${state.uploadBatches.length}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Total Log Tersimpan</div><div class="kpi-val">${state.rawEvents.length}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Log Siap Rekap</div><div class="kpi-val">${state.rawEvents.filter(e => !e.is_exception).length}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Antrean Pengecualian</div><div class="kpi-val ${exceptions.length ? 'text-danger' : ''}">${exceptions.length}</div></div>
      </div>

      <div class="card ops-card">
        <h3>Riwayat Batch Upload</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Waktu Upload</th>
                <th>Nama File</th>
                <th>Sumber</th>
                <th>Rentang Tanggal</th>
                <th class="num">Baris Sumber</th>
                <th class="num">Baru / Update</th>
                <th class="num">Duplikat</th>
                <th class="num">Pengecualian</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody id="ops-att-batch-tbody"></tbody>
          </table>
        </div>
      </div>

      <div class="card ops-card">
        <h3>Exception Queue (NIK Tidak Dikenal / Anomali)</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>NIK / PIN Mesin</th>
                <th>Nama File Sumber</th>
                <th>Alasan Pengecualian</th>
                <th>Petakan ke Karyawan</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody id="ops-att-exc-tbody"></tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  const empMapOptionsHtml = exceptions.length
    ? '<option value="">-- Pilih Karyawan --</option>' + employees.map(emp => `<option value="${esc(emp.employee_no)}">${esc(emp.employee_no)} — ${esc(emp.full_name)}</option>`).join('')
    : '';

  renderChunkedRows(
    host.querySelector('#ops-att-batch-tbody'),
    state.uploadBatches,
    b => {
      const rec = b?.reconciliation && typeof b.reconciliation === 'object' ? b.reconciliation : {};
      const rejCount = Number(rec.rejectedRowCount || 0);
      const dataCount = Number(rec.dataRowCount || b.row_count || 0);
      const rowDisplay = rejCount > 0 ? `${dataCount} (${rejCount} ditolak)` : `${b.row_count ?? dataCount}`;
      return `
      <tr>
        <td data-sort-value="${esc((b.created_at || '').slice(0, 19))}">${esc(formatDmyDash(b.created_at))} ${esc(String(b.created_at || '').slice(11, 16))}</td>
        <td><b>${esc(b.filename)}</b>${b.error_message ? `<div class="muted"><small>${esc(b.error_message)}</small></div>` : ''}</td>
        <td><span class="pill">${esc(b.source_type)}</span></td>
        <td data-sort-value="${esc(b.period_start || '')}">${esc(formatDmyDash(b.period_start, '-'))} s/d ${esc(formatDmyDash(b.period_end, '-'))}</td>
        <td class="num">${esc(rowDisplay)}</td>
        <td class="num"><b>${b.inserted_count}</b></td>
        <td class="num">${b.duplicate_count}</td>
        <td class="num">${b.exception_count ? `<span class="pill danger">${b.exception_count}</span>` : '<span class="pill green">0</span>'}</td>
        <td>${renderBatchStatusBadge(b.status)}</td>
      </tr>
    `;
    },
    {
      initialCount: 20,
      chunkSize: 30,
      emptyHtml: '<tr><td colspan="9" class="empty">Belum ada batch upload.</td></tr>'
    }
  );

  renderChunkedRows(
    host.querySelector('#ops-att-exc-tbody'),
    exceptions,
    ev => {
      const suggested = resolveAttendanceEmployeeFallback(ev.employee_no, ev.employee_name, employees, []);
      const suggestedNik = suggested?.employee_no || '';
      return `
      <tr>
        <td data-sort-value="${esc(ev.work_date || '')}">${esc(formatDmyDash(ev.work_date))}</td>
        <td><code>${esc(ev.employee_no)}</code></td>
        <td>${esc(ev.employee_name)} <small>(${esc(ev.source_type)})</small></td>
        <td><span class="pill gold">${esc(ev.exception_reason || 'Perlu pemetaan')}</span></td>
        <td>
          <select class="input ops-map-emp" data-ev-id="${esc(ev.id)}" data-suggested-nik="${esc(suggestedNik)}" aria-label="Pilih karyawan untuk ${esc(ev.employee_no)}">
            ${empMapOptionsHtml}
          </select>
        </td>
        <td>
          <button type="button" class="btn btn-sm btn-primary ops-resolve-exc" data-ev-id="${esc(ev.id)}">Petakan</button>
        </td>
      </tr>
    `;
    },
    {
      initialCount: 20,
      chunkSize: 25,
      emptyHtml: '<tr><td colspan="6" class="empty">Tidak ada anomali. Semua data terpetakan bersih.</td></tr>',
      onComplete: () => {
        host.querySelectorAll('.ops-map-emp').forEach(sel => {
          const suggestedNik = sel.dataset.suggestedNik || '';
          if (suggestedNik && !sel.value) sel.value = suggestedNik;
          enhanceSearchableSelect(sel, { placeholder: 'Cari NIK / nama karyawan…' });
        });
      }
    }
  );

  const setUploadButtonBusy = (busy, labelText = 'Memproses & Simpan Batch…') => {
    const runBtn = host.querySelector('#ops-upload-run');
    const fileInput = host.querySelector('#ops-upload-file');
    const srcSel = host.querySelector('#ops-upload-source');
    if (runBtn) {
      runBtn.disabled = Boolean(busy);
      runBtn.classList.toggle('is-loading', Boolean(busy));
      if (busy) {
        runBtn.setAttribute('aria-busy', 'true');
        runBtn.innerHTML = `<span class="ops-btn-spinner" aria-hidden="true"></span>${esc(labelText)}`;
      } else {
        runBtn.removeAttribute('aria-busy');
        runBtn.textContent = 'Proses & Simpan Batch';
      }
    }
    if (fileInput) fileInput.disabled = Boolean(busy);
    if (srcSel) srcSel.disabled = Boolean(busy);
  };

  const fetchFullUploadScope = async (minDate, maxDate) => {
    let scopeEvents = state.rawEvents || [];
    let scopeReviews = state.staffReviews || [];
    let identityAliases = [];
    if (ctx.isDemoMode || !ctx.supabase || !minDate || !maxDate) {
      return { scopeEvents, scopeReviews, identityAliases };
    }
    try {
      const aliasPromise = ctx.supabase
        .from('attendance_identity_aliases')
        .select('raw_nik,raw_nik_compact,raw_name,target_employee_no,employee_id,is_active')
        .eq('is_active', true);

      if (typeof ctx.supabase.rpc === 'function') {
        const [scopeRes, aliasRes] = await Promise.all([
          ctx.supabase.rpc('get_attendance_events_for_dates', {
            p_start_date: minDate,
            p_end_date: maxDate
          }),
          Promise.resolve(aliasPromise).catch(() => ({ data: [] }))
        ]);
        if (Array.isArray(aliasRes?.data)) identityAliases = aliasRes.data;
        if (!scopeRes?.error && scopeRes?.data && Array.isArray(scopeRes.data.events)) {
          return {
            scopeEvents: scopeRes.data.events,
            scopeReviews: Array.isArray(scopeRes.data.confirmedReviews) ? scopeRes.data.confirmedReviews : scopeReviews,
            identityAliases
          };
        }
      }
      const fetchPaged = async (tableName, cols) => {
        const allRows = [];
        for (let offset = 0; offset < 20000; offset += 1000) {
          let q = ctx.supabase.from(tableName).select(cols).gte('work_date', minDate).lte('work_date', maxDate);
          if (typeof q.order === 'function') q = q.order('work_date', { ascending: false }).order('id', { ascending: true });
          if (typeof q.range === 'function') q = q.range(offset, offset + 999);
          else if (typeof q.limit === 'function') q = q.limit(1000);
          const res = await q;
          if (res?.error || !Array.isArray(res?.data) || !res.data.length) break;
          allRows.push(...res.data);
          if (typeof q.range !== 'function' || res.data.length < 1000) break;
        }
        return allRows;
      };
      const [evRows, revRows, aliasRes] = await Promise.all([
        fetchPaged('attendance_raw_events', '*'),
        fetchPaged('staff_attendance_reviews', 'id,employee_no,work_date,is_confirmed'),
        Promise.resolve(aliasPromise).catch(() => ({ data: [] }))
      ]);
      if (evRows.length) scopeEvents = evRows;
      if (revRows.length) scopeReviews = revRows;
      if (Array.isArray(aliasRes?.data)) identityAliases = aliasRes.data;
    } catch {}
    return { scopeEvents, scopeReviews, identityAliases };
  };

  const mergeBatchResultIntoState = result => {
    state.uploadBatches = [result.batch, ...(state.uploadBatches || [])];
    const touchedMap = new Map([...result.accepted, ...result.updated].map(u => [u.id, u]));
    const updatedStateEvents = (state.rawEvents || []).map(ex => {
      if (touchedMap.has(ex.id)) {
        const merged = touchedMap.get(ex.id);
        touchedMap.delete(ex.id);
        return merged;
      }
      return ex;
    });
    state.rawEvents = [...touchedMap.values(), ...updatedStateEvents];
    if (result.updated.length && Array.isArray(state.staffReviews)) {
      const completedSet = new Set(
        result.updated
          .filter(u => u.check_in && u.check_out)
          .map(u => `${compactNik(u.employee_no)}|${u.work_date}`)
      );
      if (completedSet.size) {
        state.staffReviews = state.staffReviews.filter(r =>
          r.is_confirmed === true || !completedSet.has(`${compactNik(r.employee_no)}|${r.work_date}`)
        );
      }
    }
  };

  const handleBatchSave = async (filename, sourceType, rawPunches, { fileHash = '', parseAudit = null } = {}) => {
    const out = await submitAttendanceBatch({
      ctx,
      state,
      employees,
      filename,
      sourceType,
      rawPunches,
      fileHash,
      parseAudit,
      fetchScopeFn: fetchFullUploadScope,
      onProgress: (cur, total) => setUploadButtonBusy(true, `Memproses di Server (${cur}/${total})…`)
    });

    if (!out.ok) {
      invalidateOpsStateCache();
      if (!ctx.isDemoMode && out.mode === 'server') {
        await loadOpsState(ctx, true, { domain: 'attendance' }).catch(() => {});
        await renderAttendanceUploadView(host, ctx).catch(() => {});
      }
      showInlineBanner(host, out.errorMessage || 'Gagal menyimpan batch absensi.', 'error');
      return;
    }

    if (out.mode === 'server') {
      invalidateOpsStateCache();
      await loadOpsState(ctx, true, { domain: 'attendance' });
      await renderAttendanceUploadView(host, ctx);
      const summaryParts = [`${out.acceptedCount} baru masuk`];
      if (out.updatedCount) summaryParts.push(`${out.updatedCount} memperbarui data lama`);
      summaryParts.push(`${out.duplicateCount} duplikat identik dilewati`);
      if (out.hrLockedSkippedCount) summaryParts.push(`${out.hrLockedSkippedCount} dipertahankan sesuai penyesuaian HR`);
      if (out.rejectedCount) summaryParts.push(`${out.rejectedCount} baris ditolak validasi`);
      summaryParts.push(`${out.exceptionCount} pengecualian`);
      showInlineBanner(
        host,
        `Batch "${filename}" selesai (${parseAudit?.dataRowCount ?? rawPunches.length} baris sumber): ${summaryParts.join(', ')}.`,
        (out.exceptionCount || out.rejectedCount) ? 'warn' : 'ok'
      );
      return;
    }

    const { result } = out;
    if (ctx.isDemoMode) {
      mergeBatchResultIntoState(result);
      saveDemoOpsState(state);
    } else {
      mergeBatchResultIntoState(result);
      syncOpsStateCache(state, ctx);
    }

    await renderAttendanceUploadView(host, ctx);
    const rejCount = result.rejectedRows?.length || 0;
    const summaryParts = [`${result.accepted.length} baru masuk`];
    if (result.continuedCount) summaryParts.push(`${result.continuedCount} memperbarui data lama`);
    summaryParts.push(`${result.duplicateCount} duplikat identik dilewati`);
    if (result.hrLockedSkippedCount) summaryParts.push(`${result.hrLockedSkippedCount} dipertahankan sesuai penyesuaian HR`);
    if (rejCount) summaryParts.push(`${rejCount} baris ditolak validasi`);
    summaryParts.push(`${result.exceptions.length} pengecualian`);
    showInlineBanner(
      host,
      `Batch "${filename}" selesai (${parseAudit?.dataRowCount ?? rawPunches.length} baris sumber): ${summaryParts.join(', ')}.`,
      (result.exceptions.length || rejCount) ? 'warn' : 'ok'
    );
  };

  const readWorkbookSheetsFromBuffer = async buf => {
    const XLSX = await loadXlsx();
    const wb = XLSX.read(buf, { type: 'array', cellDates: false });
    return wb.SheetNames.map(name => ({
      name,
      aoa: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' })
    }));
  };

  host.querySelector('#ops-upload-file')?.addEventListener('change', async e => {
    const file = e.target.files?.[0];
    const sourceSel = host.querySelector('#ops-upload-source');
    if (!file || !sourceSel) return;
    try {
      const sheets = await readWorkbookSheetsFromBuffer(await file.arrayBuffer());
      const detected = detectAttendanceWorkbookSource(sheets);
      if (detected?.sourceType) {
        sourceSel.value = detected.sourceType;
      }
    } catch {}
  });

  host.querySelector('#ops-upload-run')?.addEventListener('click', async () => {
    const file = host.querySelector('#ops-upload-file')?.files?.[0];
    const selectedSource = host.querySelector('#ops-upload-source')?.value || 'auto';
    if (!file) {
      showInlineBanner(host, 'Pilih file .xls / .xlsx terlebih dahulu.', 'error');
      return;
    }
    setUploadButtonBusy(true, 'Membaca & Memvalidasi File…');
    try {
      // Yield one frame so browser paints loading spinner before heavy XLSX decode
      await new Promise(resolve => {
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(resolve, 0));
        else setTimeout(resolve, 0);
      });
      const buf = await file.arrayBuffer();
      const [fileHash, sheets] = await Promise.all([
        computeFileSha256Hex(buf, file.name),
        readWorkbookSheetsFromBuffer(buf)
      ]);
      const audit = parseAttendanceWorkbookWithAudit(sheets, { selectedSource });
      if (!audit.sourceType) {
        showInlineBanner(host, 'Format kolom file absensi tidak dikenali. Pastikan header kolom sesuai dengan format Laporan Absensi Sync, Transaksi, Presensi Mesin, atau Radin.', 'error');
        return;
      }
      if (!audit.parsedRows.length) {
        const rejNote = audit.rejectedRows.length
          ? ` ${audit.rejectedRows.length} baris ditolak (${audit.rejectedRows.slice(0, 2).map(r => `Baris ${r.excel_row}: ${r.reason}`).join('; ')}).`
          : '';
        showInlineBanner(host, `Tidak ada baris absensi valid yang ditemukan di file ini.${rejNote}`, 'error');
        return;
      }
      const sourceSel = host.querySelector('#ops-upload-source');
      if (sourceSel) sourceSel.value = audit.sourceType;
      setUploadButtonBusy(true, `Menyimpan ${audit.parsedRows.length} Baris…`);
      await handleBatchSave(file.name, audit.sourceType, audit.parsedRows, { fileHash, parseAudit: audit });
    } catch (err) {
      showInlineBanner(host, err?.message || 'Gagal membaca file absensi.', 'error');
    } finally {
      setUploadButtonBusy(false);
    }
  });

  host.querySelector('#ops-att-demo-sample')?.addEventListener('click', async () => {
    setUploadButtonBusy(true, 'Menyimpan Simulasi Batch…');
    try {
      await handleBatchSave('Input Utama - Laporan Transaksi (Re-Upload).xls', 'mitra_transaksi', [
        { employee_no: 'ST 120115', employee_name: 'SULIYANTO', work_date: '2026-11-02', punch_time: '07:07:00', raw_code: 'M' },
        { employee_no: 'ST 130117', employee_name: 'ABDUL AJIS', work_date: '2026-11-04', punch_time: '07:28:00', raw_code: 'M' }
      ]);
    } finally {
      setUploadButtonBusy(false);
    }
  });

  host.querySelector('#ops-att-exc-tbody')?.addEventListener('click', async event => {
    const btn = event.target.closest('.ops-resolve-exc');
    if (!btn || btn.disabled) return;
    const id = btn.dataset.evId;
    const sel = host.querySelector(`.ops-map-emp[data-ev-id="${id}"]`);
    const targetNik = sel?.value || '';
    if (!targetNik) {
      showInlineBanner(host, 'Pilih karyawan tujuan terlebih dahulu.', 'error');
      return;
    }
    const emp = employees.find(e => e.employee_no === targetNik);
    const applyResolved = () => {
      const targetEv = state.rawEvents.find(e => e.id === id);
      const rawNikCompact = compactNik(targetEv?.employee_no || '');
      const rawNameNorm = normKey(targetEv?.employee_name || '');
      state.rawEvents = (state.rawEvents || []).map(ev => {
        const sameExc = ev.id === id || (
          ev.is_exception &&
          rawNikCompact &&
          compactNik(ev.employee_no) === rawNikCompact &&
          (!rawNameNorm || normKey(ev.employee_name) === rawNameNorm)
        );
        if (!sameExc) return ev;
        return {
          ...ev,
          employee_id: emp?.id || ev.employee_id || null,
          employee_no: targetNik,
          employee_name: emp?.full_name || targetNik,
          is_exception: false,
          exception_reason: ''
        };
      });
    };
    if (ctx.isDemoMode) {
      applyResolved();
      saveDemoOpsState(state);
      await renderAttendanceUploadView(host, ctx);
      showInlineBanner(host, `Pengecualian berhasil dipetakan ke ${targetNik}.`, 'ok');
      return;
    }

    btn.disabled = true;
    const origBtnText = btn.textContent;
    btn.textContent = 'Memetakan…';

    try {
      if (typeof ctx.supabase?.rpc === 'function') {
        const rpcRes = await ctx.supabase.rpc('map_attendance_identity_rpc', {
          p_event_id: id,
          p_target_employee_no: targetNik,
          p_save_alias: true
        });
        if (!rpcRes?.error && rpcRes?.data?.ok) {
          const totalMapped = Number(rpcRes.data.resolved_count || 0) + Number(rpcRes.data.merged_count || 0);
          invalidateOpsStateCache();
          await loadOpsState(ctx, true, { domain: 'attendance' });
          await renderAttendanceUploadView(host, ctx);
          showInlineBanner(
            host,
            `Berhasil memetakan ${totalMapped || 1} baris pengecualian ke ${targetNik} (tersimpan sebagai alias permanen).`,
            'ok'
          );
          return;
        }
        if (rpcRes?.error && !isMissingOpsRpcError(rpcRes.error)) {
          showInlineBanner(host, `Gagal memetakan pengecualian: ${formatAppError(rpcRes.error)}`, 'error');
          return;
        }
      }

      const { error } = await ctx.supabase.from('attendance_raw_events').update({
        employee_id: normalizeUuidOrNull(emp?.id) || null,
        employee_no: targetNik,
        employee_name: emp?.full_name || targetNik,
        is_exception: false,
        exception_reason: null
      }).eq('id', id);
      if (error) {
        showInlineBanner(host, `Gagal memetakan pengecualian: ${formatAppError(error)}`, 'error');
        return;
      }
      applyResolved();
      syncOpsStateCache(state, ctx);
      await renderAttendanceUploadView(host, ctx);
      showInlineBanner(host, `Pengecualian berhasil dipetakan ke ${targetNik}.`, 'ok');
    } finally {
      if (btn.isConnected) {
        btn.disabled = false;
        btn.textContent = origBtnText;
      }
    }
  });
}

// ============================================================================
// 2. ATTENDANCE CALENDAR SETTINGS (WITH NATIONAL HOLIDAY IMPORT & OVERRIDE REASON)
// ============================================================================
export async function renderAttendanceCalendarView(host, ctx) {
  const state = await loadOpsState(ctx, false, { domain: 'attendance' });
  const currentMonth = host.dataset.calMonth || getLocalCurrentMonthKey();
  const [yr, mo] = currentMonth.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
  const calMap = new Map(state.calendarDays.map(c => [c.cal_date, c]));
  const dayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

  const rowsHtml = Array.from({ length: daysInMonth }, (_, i) => {
    const dStr = `${yr}-${String(mo).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`;
    const dow = new Date(`${dStr}T00:00:00Z`).getUTCDay();
    const existing = calMap.get(dStr);
    const type = existing?.day_type || (dow === 0 ? 'WEEKEND' : 'WORKING');
    const rowBg = dow === 0 ? 'ops-cal-row-sun' : (type === 'HOLIDAY' || type === 'CUTI_BERSAMA' ? 'ops-cal-row-hol' : '');
    return `
      <tr class="${rowBg}">
        <td><b>${dStr}</b></td>
        <td>${dayNames[dow]}</td>
        <td>
          <select class="input ops-cal-type" data-date="${dStr}" aria-label="Tipe hari ${dStr}">
            <option value="WORKING" ${type === 'WORKING' ? 'selected' : ''}>WORKING (Hari Kerja)</option>
            <option value="WEEKEND" ${type === 'WEEKEND' ? 'selected' : ''}>WEEKEND (Minggu / Libur)</option>
            <option value="HOLIDAY" ${type === 'HOLIDAY' ? 'selected' : ''}>HOLIDAY (Hari Besar Nasional)</option>
            <option value="CUTI_BERSAMA" ${type === 'CUTI_BERSAMA' ? 'selected' : ''}>CUTI_BERSAMA</option>
          </select>
        </td>
        <td><input type="text" class="input ops-cal-label" data-date="${dStr}" value="${esc(existing?.label || (dow === 0 ? 'Hari Minggu' : ''))}" placeholder="Nama hari libur / operasional"></td>
        <td><input type="text" class="input ops-cal-notes" data-date="${dStr}" value="${esc(existing?.notes || '')}" placeholder="Alasan perubahan manual (opsional)"></td>
      </tr>
    `;
  }).join('');

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Calendar Settings &amp; Hari Besar Nasional</h2>
          </div>
          <div class="ops-actions">
            <input type="month" id="ops-cal-month" class="input" value="${esc(currentMonth)}" aria-label="Pilih bulan kalender">
            <button type="button" class="btn btn-secondary" id="ops-cal-preset">Import Libur Nasional ${yr}</button>
            <button type="button" class="btn btn-primary" id="ops-cal-save">Simpan Kalender Bulan Ini</button>
          </div>
        </div>
        <div class="ops-form-grid" style="margin-top:8px">
          <label class="ops-field">
            <span>Import File Hari Besar (Excel/CSV: Tanggal, Nama Libur, Jenis, Alasan)</span>
            <input type="file" id="ops-cal-import-file" accept=".xlsx,.xls,.csv" class="input">
          </label>
          <div class="ops-field ops-field-end">
            <button type="button" class="btn btn-secondary" id="ops-cal-import-run">Import File Hari Besar</button>
          </div>
        </div>
      </div>

      <div class="card ops-card">
        <div class="table-wrap">
          <table>
            <thead><tr><th>Tanggal</th><th>Hari</th><th>Jenis Hari</th><th>Keterangan</th><th>Alasan Perubahan Manual</th></tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  host.querySelector('#ops-cal-month')?.addEventListener('change', e => {
    host.dataset.calMonth = e.target.value || getLocalCurrentMonthKey();
    renderAttendanceCalendarView(host, ctx);
  });

  const saveCalendarEntries = async entries => {
    if (ctx.isDemoMode) {
      const map = new Map(state.calendarDays.map(c => [c.cal_date, c]));
      entries.forEach(en => map.set(en.cal_date, en));
      state.calendarDays = [...map.values()].sort((a, b) => a.cal_date.localeCompare(b.cal_date));
      saveDemoOpsState(state);
    } else {
      const { error } = await ctx.supabase.from('attendance_calendar_days').upsert(entries, { onConflict: 'cal_date' });
      if (error) {
        showInlineBanner(host, `Gagal menyimpan kalender: ${formatAppError(error)}`, 'error');
        return false;
      }
      invalidateOpsStateCache();
    }
    return true;
  };

  host.querySelector('#ops-cal-preset')?.addEventListener('click', async () => {
    const preset = getIndonesianNationalHolidaysPreset(yr);
    const ok = await saveCalendarEntries(preset);
    if (!ok) return;
    await renderAttendanceCalendarView(host, ctx);
    showInlineBanner(host, `Berhasil mengimpor ${preset.length} Hari Besar Nasional tahun ${yr}.`, 'ok');
  });

  host.querySelector('#ops-cal-import-run')?.addEventListener('click', async () => {
    const file = host.querySelector('#ops-cal-import-file')?.files?.[0];
    if (!file) {
      showInlineBanner(host, 'Pilih file Excel/CSV daftar hari besar terlebih dahulu.', 'error');
      return;
    }
    try {
      const XLSX = await loadXlsx();
      const wb = XLSX.read(await file.arrayBuffer());
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
      const parsed = parseHolidayImportRows(aoa);
      if (!parsed.length) {
        showInlineBanner(host, 'Tidak ditemukan tanggal hari besar yang valid di file tersebut.', 'error');
        return;
      }
      const ok = await saveCalendarEntries(parsed);
      if (!ok) return;
      await renderAttendanceCalendarView(host, ctx);
      showInlineBanner(host, `${parsed.length} Hari Besar berhasil diimpor dari "${file.name}".`, 'ok');
    } catch (err) {
      showInlineBanner(host, err?.message || 'Gagal membaca file hari besar.', 'error');
    }
  });

  host.querySelector('#ops-cal-save')?.addEventListener('click', async () => {
    const entries = [...host.querySelectorAll('.ops-cal-type')].map(sel => {
      const date = sel.dataset.date;
      const label = host.querySelector(`.ops-cal-label[data-date="${date}"]`)?.value?.trim() || '';
      const notes = host.querySelector(`.ops-cal-notes[data-date="${date}"]`)?.value?.trim() || '';
      return { cal_date: date, day_type: sel.value, label, notes };
    });
    const ok = await saveCalendarEntries(entries);
    if (!ok) return;
    await renderAttendanceCalendarView(host, ctx);
    showInlineBanner(host, `Kalender ${currentMonth} & alasan perubahan manual berhasil disimpan.`, 'ok');
  });
}

export async function renderStaffHolidayView(host, ctx) {
  const state = await loadOpsState(ctx, false, { domain: 'attendance' });
  const employees = getAllKnownEmployees(ctx).filter(
    e => isEmployeeActive(e) && !isEmployeeExcludedFromAttendance(e, state.settings)
  );

  host.innerHTML = `
    <div class="card ops-card">
      <div class="ops-head">
        <div>
          <h2>Conditional Holiday Schedule (Staff)</h2>
        </div>
      </div>
      <div class="ops-form-grid">
        <label class="ops-field"><span>Tanggal Libur</span><input id="ops-ch-date" type="date" class="input" value="2026-11-10"></label>
        <label class="ops-field"><span>Karyawan</span>
          <select id="ops-ch-nik" class="input">
            ${employees.map(e => `<option value="${esc(e.employee_no)}">${esc(e.employee_no)} — ${esc(e.full_name)} (${esc(e.department || '-')})</option>`).join('')}
          </select>
        </label>
        <label class="ops-field"><span>Catatan / Alasan Tugas</span><input id="ops-ch-notes" type="text" class="input" placeholder="Stock opname / Pengiriman"></label>
        <div class="ops-field ops-field-end"><button type="button" class="btn btn-primary" id="ops-ch-add">Tambahkan Jadwal</button></div>
      </div>
      <div class="table-wrap" style="margin-top:14px">
        <table>
          <thead><tr><th>Tanggal</th><th>NIK</th><th>Nama</th><th>Catatan</th><th>Aksi</th></tr></thead>
          <tbody id="ops-ch-tbody"></tbody>
        </table>
      </div>
    </div>
  `;

  renderChunkedRows(
    host.querySelector('#ops-ch-tbody'),
    state.conditionalHolidays,
    h => `
      <tr>
        <td data-sort-value="${esc(h.work_date || '')}">${esc(formatDmyDash(h.work_date))}</td>
        <td><code>${esc(h.employee_no)}</code></td>
        <td>${esc(h.employee_name || h.employee_no)}</td>
        <td>${esc(h.notes || '-')}</td>
        <td><button type="button" class="btn btn-sm btn-secondary ops-ch-del" data-id="${esc(h.id)}">Hapus</button></td>
      </tr>
    `,
    {
      initialCount: 25,
      chunkSize: 35,
      emptyHtml: '<tr><td colspan="5" class="empty">Belum ada penugasan hari libur kondisional.</td></tr>'
    }
  );
  enhanceSearchableSelect(host.querySelector('#ops-ch-nik'), { placeholder: 'Ketik NIK / nama karyawan…' });

  host.querySelector('#ops-ch-add')?.addEventListener('click', async () => {
    const workDate = host.querySelector('#ops-ch-date')?.value;
    const nik = host.querySelector('#ops-ch-nik')?.value;
    const notes = host.querySelector('#ops-ch-notes')?.value?.trim() || '';
    if (!workDate || !nik) return;
    const emp = employees.find(e => e.employee_no === nik);
    const row = {
      id: `ch-${Date.now()}`,
      work_date: workDate,
      employee_no: nik,
      employee_name: emp?.full_name || nik,
      department: emp?.department || '',
      notes
    };
    if (ctx.isDemoMode) {
      state.conditionalHolidays = [row, ...state.conditionalHolidays.filter(h => !(h.work_date === workDate && h.employee_no === nik))];
      saveDemoOpsState(state);
    } else {
      const { error } = await ctx.supabase.from('staff_conditional_holidays').upsert(row, { onConflict: 'work_date,employee_no' });
      if (error) {
        showInlineBanner(host, `Gagal menambah jadwal libur kondisional: ${formatAppError(error)}`, 'error');
        return;
      }
      state.conditionalHolidays = [row, ...state.conditionalHolidays.filter(h => !(h.work_date === workDate && h.employee_no === nik))];
      invalidateStaffRpcCaches();
      syncOpsStateCache(state, ctx);
    }
    renderStaffHolidayView(host, ctx);
  });

  host.querySelector('#ops-ch-tbody')?.addEventListener('click', async event => {
    const btn = event.target.closest('.ops-ch-del');
    if (!btn) return;
    const id = btn.dataset.id;
    if (ctx.isDemoMode) {
      state.conditionalHolidays = state.conditionalHolidays.filter(h => h.id !== id);
      saveDemoOpsState(state);
    } else {
      const { error } = await ctx.supabase.from('staff_conditional_holidays').delete().eq('id', id);
      if (error) {
        showInlineBanner(host, `Gagal menghapus jadwal libur kondisional: ${formatAppError(error)}`, 'error');
        return;
      }
      state.conditionalHolidays = state.conditionalHolidays.filter(h => h.id !== id);
      invalidateStaffRpcCaches();
      syncOpsStateCache(state, ctx);
    }
    renderStaffHolidayView(host, ctx);
  });
}

// ============================================================================
// 3. EMPLOYEE DIRECTORY EXTENSIONS (DELTA SNAPSHOT RECONCILIATION & CUTI)
// ============================================================================
export async function renderEmployeeExtensionsView(host, tab, ctx) {
  const state = await loadOpsState(ctx, false, { domain: 'attendance' });
  const employees = getAllKnownEmployees(ctx);

  if (tab === 'delta') {
    const storedDelta = ctx.getLastDelta?.() || null;
    host.innerHTML = `
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h3>Rekonsiliasi Snapshot Direktori Karyawan (Delta Check)</h3>
          </div>
          <div class="ops-actions">
            ${ctx.isDemoMode ? '<button type="button" class="btn btn-secondary" id="ops-delta-demo">Simulasi Snapshot Baru</button>' : ''}
            <input id="ops-delta-file" type="file" accept=".xls,.xlsx" class="input" style="max-width:260px">
            <button type="button" class="btn btn-primary" id="ops-delta-scan">Analisa Delta</button>
          </div>
        </div>
        ${storedDelta ? `
          <div class="kpi-grid ops-kpi-4" style="margin:12px 0">
            <div class="card kpi-card"><div class="kpi-label">Karyawan Baru</div><div class="kpi-val">${storedDelta.summary.newCount}</div></div>
            <div class="card kpi-card"><div class="kpi-label">Data Berubah</div><div class="kpi-val">${storedDelta.summary.changedCount}</div></div>
            <div class="card kpi-card"><div class="kpi-label">Identik</div><div class="kpi-val">${storedDelta.summary.unchangedCount}</div></div>
            <div class="card kpi-card"><div class="kpi-label">Konflik / Tidak Ditemukan</div><div class="kpi-val">${storedDelta.summary.conflictCount + storedDelta.summary.notFoundCount}</div></div>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Status Delta</th><th>NIK</th><th>Nama</th><th>Detail Perubahan</th></tr></thead>
              <tbody id="ops-delta-tbody"></tbody>
            </table>
          </div>
        ` : '<p class="ops-empty-hint">Belum ada snapshot absensi yang diproses.</p>'}
      </div>
    `;

    if (storedDelta) {
      const deltaChanges = storedDelta.items.filter(it => it.kind !== 'unchanged');
      renderChunkedRows(
        host.querySelector('#ops-delta-tbody'),
        deltaChanges,
        it => `
          <tr>
            <td><span class="pill ${it.kind === 'new' ? 'green' : (it.kind === 'changed' ? 'gold' : 'danger')}">${esc(it.kind.toUpperCase())}</span></td>
            <td><code>${esc(it.employee_no)}</code></td>
            <td>${esc(it.full_name)}</td>
            <td>${it.diffs.length ? it.diffs.map(d => `<div><code>${esc(d.field)}</code>: "${esc(d.from)}" → <b>"${esc(d.to)}"</b></div>`).join('') : esc(it.reason)}</td>
          </tr>
        `,
        {
          initialCount: 25,
          chunkSize: 35,
          emptyHtml: '<tr><td colspan="4" class="empty">Semua data direktori identik dengan snapshot.</td></tr>'
        }
      );
    }

    host.querySelector('#ops-delta-demo')?.addEventListener('click', () => {
      const sample = employees.slice(0, 5).map((e, i) => (
        i === 0 ? { ...e, department: 'PROCUREMENT & PURCHASING', phone: '082230164499' } : e
      ));
      sample.push({
        employee_no: 'KT 261199',
        full_name: 'KARYAWAN BARU DEMO',
        department: 'PRODUKSI INDOOR',
        position: 'OPERATOR',
        employment_status: 'KONTRAK',
        join_date: '2026-11-20',
        phone: '081234000111'
      });
      ctx.setLastDelta?.(computeEmployeeDirectoryDelta(sample, employees));
      renderEmployeeExtensionsView(host, 'delta', ctx);
    });

    host.querySelector('#ops-delta-scan')?.addEventListener('click', async () => {
      const file = host.querySelector('#ops-delta-file')?.files?.[0];
      if (!file) {
        showInlineBanner(host, 'Pilih file Excel Data Karyawan terlebih dahulu.', 'error');
        return;
      }
      const XLSX = await loadXlsx();
      const wb = XLSX.read(await file.arrayBuffer());
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
      const parsed = parseEmployeeWorksheetAoa(aoa);
      if (!parsed.rows.length) {
        showInlineBanner(host, parsed.errors[0] || 'Data karyawan valid tidak ditemukan pada worksheet.', 'error');
        return;
      }
      ctx.setLastDelta?.(computeEmployeeDirectoryDelta(parsed.rows, employees));
      renderEmployeeExtensionsView(host, 'delta', ctx);
    });
    return;
  }

  // Cuti Tab redirects to the dedicated Annual Leave view
  return renderStaffLeaveView(host, ctx);
}

async function callHrmsLeavePullEndpoint(ctx, cfg) {
  const norm = normalizeHrmsConnectorConfig(cfg || {});
  const webAppUrl = String(norm.webAppUrl || '').trim();
  const email = String(norm.email || '').trim();
  const password = String(norm.password || '');
  if (!webAppUrl || !email || !password) {
    throw new Error('Konfigurasi HRMS (URL, Email, Password) belum lengkap. Lengkapi kredensial HRMS terlebih dahulu.');
  }

  return callHrmsCloudRelayEndpoint({
    proxyPath: 'api/hrms/pull-leave',
    action: 'pull_leave',
    webAppUrl,
    payload: {
      action: 'hrms_sync_pull_leave',
      email,
      password
    },
    supabaseClient: ctx?.supabase || null,
    supabaseUrl: SUPABASE_URL,
    supabaseAnonKey: SUPABASE_PUBLISHABLE_KEY,
    isSupabaseConfigured,
    baseHref: new URL('../../', import.meta.url).href
  });
}

function openHrmsLeaveCredsModal({ initialConfig = {}, errorMessage = '', onSubmit = null } = {}) {
  const norm = normalizeHrmsConnectorConfig(initialConfig);
  const existing = document.getElementById('ops-leave-hrms-modal');
  if (existing) existing.remove();
  const modal = document.createElement('div');
  modal.id = 'ops-leave-hrms-modal';
  modal.className = 'modal-backdrop';
  modal.innerHTML = `<section class="employee-modal-card" style="max-width:480px" role="dialog" aria-modal="true" aria-labelledby="ops-leave-hrms-title">
    <div class="employee-modal-head">
      <div><h2 id="ops-leave-hrms-title">Tarik Annual Leave dari HRMS (Cloud Relay)</h2></div>
      <button type="button" class="modal-close" id="ops-leave-hrms-close" aria-label="Close">&times;</button>
    </div>
    <form id="ops-leave-hrms-form" class="ops-stack" autocomplete="off">
      <label class="ops-field"><span>Web App URL HRMS (/exec)</span>
        <input id="ops-leave-hrms-url" class="input" type="url" required value="${esc(norm.webAppUrl || HRMS_DEFAULT_WEB_APP_URL)}">
      </label>
      <label class="ops-field"><span>Email Admin / HR HRMS</span>
        <input id="ops-leave-hrms-email" class="input" type="email" required value="${esc(norm.email || '')}" placeholder="Email akun HRMS">
      </label>
      <label class="ops-field"><span>Password HRMS</span>
        <input id="ops-leave-hrms-pass" class="input" type="password" required value="${esc(norm.password || '')}" placeholder="Password HRMS">
      </label>
      <label class="hrms-save-creds-toggle">
        <input type="checkbox" id="ops-leave-hrms-save" checked>
        <span>Simpan alamat &amp; akun HRMS di Settings untuk sinkronisasi berikutnya</span>
      </label>
      <div id="ops-leave-modal-progress" class="hrms-progress-wrap hidden" role="status" aria-live="polite">
        <div class="hrms-progress-head">
          <span id="ops-leave-modal-progress-label" class="hrms-progress-label">Menghubungi Cloud Relay &amp; HRMS…</span>
          <span id="ops-leave-modal-progress-pct" class="hrms-progress-pct">0%</span>
        </div>
        <div class="hrms-progress-track">
          <div id="ops-leave-modal-progress-fill" class="hrms-progress-fill"></div>
        </div>
      </div>
      <div id="ops-leave-hrms-err" class="form-error">${esc(errorMessage || '')}</div>
      <div class="employee-modal-actions" style="justify-content:flex-end;margin-top:4px">
        <button type="button" class="btn btn-secondary" id="ops-leave-hrms-cancel">Batal</button>
        <button type="submit" class="btn btn-primary" id="ops-leave-hrms-submit">Tarik Cuti HRMS</button>
      </div>
    </form>
  </section>`;
  document.body.append(modal);
  const close = () => modal.remove();
  modal.querySelector('#ops-leave-hrms-close')?.addEventListener('click', close);
  modal.querySelector('#ops-leave-hrms-cancel')?.addEventListener('click', close);
  const form = modal.querySelector('#ops-leave-hrms-form');
  const errBox = modal.querySelector('#ops-leave-hrms-err');
  const submitBtn = modal.querySelector('#ops-leave-hrms-submit');
  const modalProgressBox = modal.querySelector('#ops-leave-modal-progress');
  form?.addEventListener('submit', async ev => {
    ev.preventDefault();
    const creds = {
      webAppUrl: String(modal.querySelector('#ops-leave-hrms-url')?.value || '').trim(),
      email: String(modal.querySelector('#ops-leave-hrms-email')?.value || '').trim(),
      password: String(modal.querySelector('#ops-leave-hrms-pass')?.value || ''),
      saveToSettings: Boolean(modal.querySelector('#ops-leave-hrms-save')?.checked)
    };
    if (!creds.webAppUrl || !creds.email || !creds.password) {
      if (errBox) errBox.textContent = 'Lengkapi URL Web App, email, dan password HRMS.';
      return;
    }
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Menarik Cuti HRMS…';
    }
    if (errBox) errBox.textContent = '';
    try {
      if (typeof onSubmit === 'function') await onSubmit(creds);
      close();
    } catch (err) {
      modalProgressBox?.classList.add('hidden');
      if (errBox) errBox.textContent = formatAppError(err, 'Gagal menarik Annual Leave dari HRMS.');
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Tarik Cuti HRMS';
      }
    }
  });
}

export async function persistLeaveBalanceRows(ctx, state, rows = []) {
  const existingByNik = new Map();
  for (const b of state.cutiBalances || []) {
    const nk = compactNik(b?.employee_no || '');
    if (nk && !existingByNik.has(nk)) existingByNik.set(nk, b);
  }
  const isLiveDb = !ctx?.isDemoMode && Boolean(ctx?.supabase);
  const liveEmpUuidByNik = new Map();
  if (isLiveDb) {
    const knownEmps = await ensureLiveEmployeesLoaded(ctx);
    for (const e of knownEmps || []) {
      const nk = compactNik(e?.employee_no || '');
      const uuid = normalizeUuidOrNull(e?.id);
      if (nk && uuid && !liveEmpUuidByNik.has(nk)) liveEmpUuidByNik.set(nk, uuid);
    }
  }

  const dedupedByNik = new Map();
  const nowIso = new Date().toISOString();

  for (const r of Array.isArray(rows) ? rows : []) {
    const empNo = String(r?.employee_no || '').trim();
    const nk = compactNik(empNo);
    const existing = nk ? existingByNik.get(nk) : null;
    const eligible = r?.eligible_for_leave ?? (Number(r?.annual_quota || 0) > 0);
    const rowId = String(existing?.id || r?.id || (nk ? `cuti-${nk.toLowerCase()}` : `cuti-${Date.now()}`));
    const resolvedEmployeeId = isLiveDb
      ? (normalizeUuidOrNull(r?.employee_id) || normalizeUuidOrNull(existing?.employee_id) || (nk ? liveEmpUuidByNik.get(nk) : null) || null)
      : (r?.employee_id || existing?.employee_id || null);
    const cleanJoinDate = /^\d{4}-\d{2}-\d{2}$/.test(String(r?.join_date || '').trim())
      ? String(r.join_date).trim()
      : null;
    const cleanRenewalDate = /^\d{4}-\d{2}-\d{2}$/.test(String(r?.renewal_date || '').trim())
      ? String(r.renewal_date).trim()
      : null;
    const payload = {
      id: rowId,
      employee_id: resolvedEmployeeId,
      employee_no: empNo,
      employee_name: String(r?.employee_name || existing?.employee_name || empNo).trim(),
      pt_entity: normalizeCompanyEntity(r?.pt_entity || existing?.pt_entity || 'MITRA'),
      join_date: cleanJoinDate,
      period_label: String(r?.period_label || ''),
      annual_quota: Number(r?.annual_quota || 0),
      cuti_bersama_used: Number(r?.cuti_bersama_used || 0),
      diambil_dates: Array.isArray(r?.diambil_dates) ? r.diambil_dates : [],
      pending_dates: Array.isArray(r?.pending_dates) ? r.pending_dates : [],
      remaining_leave: Number(r?.remaining_leave || 0),
      renewal_date: cleanRenewalDate,
      unmatched_employee: isLiveDb ? (!resolvedEmployeeId || Boolean(r?.unmatched_employee)) : Boolean(r?.unmatched_employee),
      confirmation_required: Boolean(r?.confirmation_required),
      status: normalizeLeaveDbStatus(r?.status || '', eligible),
      notes: String(r?.notes || ''),
      updated_at: nowIso
    };
    dedupedByNik.set(nk || rowId, payload);
  }

  const cleanRows = [...dedupedByNik.values()];
  for (const row of cleanRows) {
    const idx = (state.cutiBalances || []).findIndex(b => compactNik(b.employee_no) === compactNik(row.employee_no));
    if (idx >= 0) state.cutiBalances[idx] = { ...state.cutiBalances[idx], ...row };
    else (state.cutiBalances ||= []).push(row);
  }

  if (!isLiveDb) {
    saveDemoOpsState(state);
    return;
  }

  for (let i = 0; i < cleanRows.length; i += 100) {
    const chunk = cleanRows.slice(i, i + 100);
    const { error } = await ctx.supabase.from('employee_leave_balances').upsert(chunk, { onConflict: 'id' });
    if (error) {
      const noIdChunk = chunk.map(({ id: _omit, ...rest }) => rest);
      const fb = await ctx.supabase.from('employee_leave_balances').upsert(noIdChunk, { onConflict: 'employee_no,period_label' });
      if (fb.error) throw fb.error;
    }
  }
  invalidateStaffRpcCaches();
  syncOpsStateCache(state, ctx);
}

export async function renderStaffLeaveView(host, ctx) {
  const state = await loadOpsState(ctx, false, { domain: 'attendance' });
  if (!ctx?.isDemoMode && ctx?.supabase) {
    await ensureLiveEmployeesLoaded(ctx);
    if (Array.isArray(state.cutiBalances) && state.cutiBalances.length) {
      state.cutiBalances = state.cutiBalances.map(b => (
        b && typeof b === 'object' ? { ...b, employee_id: normalizeUuidOrNull(b.employee_id) } : b
      ));
    }
  }
  const employees = getStaffEmployeesList(ctx, state.settings, 'ALL', false);
  const todayIso = getLocalTodayIso();
  const refDate = todayIso;

  let entityFilter = host.dataset.leaveEntity || 'ALL';
  let statusFilter = host.dataset.leaveStatus || 'ALL';
  let query = host.dataset.leaveQuery || '';

  const buildRecords = () => reconcileAnnualLeaveRecords({
    employees,
    existingBalances: state.cutiBalances || [],
    staffReviews: state.staffReviews || [],
    settings: state.settings,
    asOfDate: refDate
  });

  let allRecords = buildRecords();

  const empSelectOptsHtml = (() => {
    const sorted = [...employees].sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || ''), 'id'));
    return '<option value="">-- Pilih Karyawan (NIK) --</option>' + sorted.map(e =>
      `<option value="${esc(e.employee_no)}" data-name="${esc(e.full_name)}">${esc(e.employee_no)} — ${esc(e.full_name)}</option>`
    ).join('');
  })();

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Annual Leave</h2>
          </div>
          <div class="ops-actions">
            <button type="button" class="btn btn-secondary" id="ops-leave-add-toggle">+ Input Cuti (CT)</button>
            <button type="button" class="btn btn-secondary" id="ops-leave-pull-hrms">Tarik Cuti HRMS</button>
            <input id="ops-leave-file" type="file" accept=".xls,.xlsx" class="input" style="max-width:210px" aria-label="Import file Cuti.xlsx">
            <button type="button" class="btn btn-primary" id="ops-leave-import">Import XLSX</button>
          </div>
        </div>
        <div class="ops-staff-controls-row" style="margin-top:12px">
          <label class="ops-field"><span>Perusahaan</span>
            <select id="ops-leave-entity" class="input">
              <option value="ALL" ${entityFilter === 'ALL' ? 'selected' : ''}>Semua Perusahaan</option>
              <option value="MITRA" ${entityFilter === 'MITRA' ? 'selected' : ''}>PT. Mitra Binamandiri Makmur</option>
              <option value="REHOLZ" ${entityFilter === 'REHOLZ' ? 'selected' : ''}>PT. Radin Mitra Lestari</option>
            </select>
          </label>
          <label class="ops-field"><span>Hak Cuti</span>
            <select id="ops-leave-status" class="input">
              <option value="ALL" ${statusFilter === 'ALL' ? 'selected' : ''}>Semua Staff</option>
              <option value="ELIGIBLE" ${statusFilter === 'ELIGIBLE' ? 'selected' : ''}>Sudah Hak Cuti (&ge; 1 Tahun)</option>
              <option value="BELUM_1_TAHUN" ${statusFilter === 'BELUM_1_TAHUN' ? 'selected' : ''}>Belum 1 Tahun Kerja</option>
            </select>
          </label>
          <label class="ops-field"><span>Cari NIK / Nama / Plant</span>
            <input id="ops-leave-search" type="search" class="input" value="${esc(query)}" placeholder="Ketik NIK, nama, atau plant...">
          </label>
        </div>
        <div id="ops-leave-hrms-progress" class="hrms-progress-wrap hidden" role="status" aria-live="polite">
          <div class="hrms-progress-head">
            <span id="ops-leave-progress-label" class="hrms-progress-label">Menghubungi Cloud Relay &amp; HRMS…</span>
            <span id="ops-leave-progress-pct" class="hrms-progress-pct">0%</span>
          </div>
          <div class="hrms-progress-track">
            <div id="ops-leave-progress-fill" class="hrms-progress-fill"></div>
          </div>
        </div>
      </div>

      <div id="ops-leave-add-card" class="card ops-card hidden">
        <div class="ops-head" style="margin-bottom:10px">
          <h3>Input Cuti Tahunan (CT) Terencana</h3>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-leave-add-close">Tutup</button>
        </div>
        <div class="ops-form-grid">
          <label class="ops-field"><span>Karyawan (NIK)</span>
            <select id="ops-leave-add-emp" class="input">${empSelectOptsHtml}</select>
          </label>
          <label class="ops-field"><span>Tanggal Mulai Cuti (CT)</span>
            <input id="ops-leave-add-from" type="date" class="input" value="${esc(todayIso)}">
          </label>
          <label class="ops-field"><span>Tanggal Selesai (Opsional)</span>
            <input id="ops-leave-add-to" type="date" class="input" value="${esc(todayIso)}">
          </label>
          <label class="ops-field"><span>Catatan / Alasan</span>
            <input id="ops-leave-add-note" type="text" class="input" placeholder="Contoh: Pengajuan cuti tahunan">
          </label>
          <div class="ops-field ops-field-end">
            <button type="button" class="btn btn-primary" id="ops-leave-save-ct">Simpan Cuti (CT)</button>
          </div>
        </div>
      </div>

      <div id="ops-leave-kpis" class="kpi-grid ops-kpi-4"></div>

      <div class="card ops-card">
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>NIK</th>
                <th>Nama Karyawan</th>
                <th>Plant</th>
                <th>Tgl Masuk</th>
                <th>Masa Kerja / Periode</th>
                <th class="num">Hak</th>
                <th class="num">Bersama</th>
                <th>Diambil (CT &amp; PC)</th>
                <th class="num">Sisa Cuti</th>
                <th data-no-filter="true">Aksi</th>
              </tr>
            </thead>
            <tbody id="ops-leave-tbody"></tbody>
          </table>
        </div>
        <div id="ops-leave-pager"></div>
      </div>
    </div>
  `;

  const empPickSel = host.querySelector('#ops-leave-add-emp');
  enhanceSearchableSelect(empPickSel, { placeholder: 'Cari NIK / nama karyawan…' });

  const renderDateChipHtml = (nik, entry) => {
    const isPc = entry.source === 'PC';
    const label = formatDmyDash(entry.date);
    if (isPc) {
      return `<span class="ops-leave-chip ops-leave-chip-pc" title="${esc(entry.reason || 'Potong Cuti dari Attendance Management')}">${esc(label)} <span class="ops-leave-chip-tag">PC</span></span>`;
    }
    return `<span class="ops-leave-chip" title="Cuti Tahunan (CT) — otomatis CT di Attendance">${esc(label)} <button type="button" class="ops-leave-chip-del" data-nik="${esc(nik)}" data-date="${esc(entry.date)}" title="Hapus tanggal CT">&times;</button></span>`;
  };

  const paintLeaveTable = () => {
    allRecords = buildRecords();
    const qLower = (host.dataset.leaveQuery || '').trim().toLowerCase();
    const ent = host.dataset.leaveEntity || 'ALL';
    const st = host.dataset.leaveStatus || 'ALL';

    let eligibleCount = 0;
    let underOneYearCount = 0;
    let totalPcCount = 0;
    for (const r of allRecords) {
      if (r.eligible_for_leave) eligibleCount++;
      else underOneYearCount++;
      totalPcCount += Number(r.pc_count || 0);
    }

    const kpiBox = host.querySelector('#ops-leave-kpis');
    if (kpiBox) {
      kpiBox.innerHTML = `
        <div class="card kpi-card"><div class="kpi-label">Total Staff</div><div class="kpi-val">${allRecords.length}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Hak Cuti Aktif (&ge; 1 Thn)</div><div class="kpi-val">${eligibleCount}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Belum 1 Tahun</div><div class="kpi-val">${underOneYearCount}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Potong Cuti (PC)</div><div class="kpi-val">${totalPcCount}</div></div>
      `;
    }

    let list = allRecords;
    if (ent !== 'ALL') {
      list = list.filter(r => normalizeCompanyEntity(r.pt_entity || 'MITRA') === ent);
    }
    if (st === 'ELIGIBLE') list = list.filter(r => r.eligible_for_leave);
    else if (st === 'BELUM_1_TAHUN') list = list.filter(r => !r.eligible_for_leave);
    if (qLower) {
      list = list.filter(r => {
        const companyTag = normalizeCompanyEntity(r.pt_entity || 'MITRA') === 'REHOLZ' ? 'radin reholz' : 'mitra';
        return (
          String(r.employee_no || '').toLowerCase().includes(qLower) ||
          String(r.employee_name || '').toLowerCase().includes(qLower) ||
          String(r.department || '').toLowerCase().includes(qLower) ||
          String(r.plant || r.home_base || '').toLowerCase().includes(qLower) ||
          companyTag.includes(qLower)
        );
      });
    }

    const page = Number(host.dataset.leavePage || 1) || 1;
    const sizeRaw = host.dataset.leavePageSize || 'all';
    const pageSize = sizeRaw === 'all' ? 'all' : (Number(sizeRaw) || 'all');
    const paged = paginateRows(list, page, pageSize);

    renderChunkedRows(
      host.querySelector('#ops-leave-tbody'),
      paged.items,
      r => {
        const yrs = Number(r.service_years || 0);
        const mos = Number(r.service_months || 0);
        const tenureStr = r.join_date
          ? (yrs >= 1 ? `${yrs} thn (${mos} bln)` : `${mos} bln (< 1 thn)`)
          : 'Tgl Masuk Kosong';
        const entriesHtml = (r.taken_entries || []).length
          ? `<div class="ops-leave-dates">${r.taken_entries.map(en => renderDateChipHtml(r.employee_no, en)).join('')}</div>`
          : '<span class="stf-code-muted">-</span>';
        const statusCell = r.eligible_for_leave
          ? `<small>${esc(tenureStr)}</small><br><small class="stf-code-muted">${esc(r.period_label)}</small>`
          : `<span class="pill gold">${esc(tenureStr)}</span><br><small class="stf-code-muted">${esc(r.period_label)}</small>`;
        const plantLabel = String(r.plant || r.home_base || r.pt_entity || '-').trim();
        const companyTag = normalizeCompanyEntity(r.pt_entity || 'MITRA') === 'REHOLZ' ? 'RADIN' : 'MITRA';
        const plantCellHtml = plantLabel && plantLabel !== companyTag
          ? `<b>${esc(plantLabel)}</b><br><small class="stf-code-muted">${esc(companyTag)}</small>`
          : `<b>${esc(plantLabel)}</b>`;
        return `
          <tr>
            <td class="nowrap"><code>${esc(r.employee_no || '-')}</code></td>
            <td><b>${esc(r.employee_name)}</b></td>
            <td class="nowrap">${plantCellHtml}</td>
            <td class="nowrap" data-sort-value="${esc(r.join_date || '')}">${esc(r.join_date ? formatDmyDash(r.join_date) : '-')}</td>
            <td>${statusCell}</td>
            <td class="num">${r.annual_quota}</td>
            <td class="num">${r.cuti_bersama_used}</td>
            <td>${entriesHtml}</td>
            <td class="num"><b>${r.remaining_leave}</b></td>
            <td class="nowrap">
              <button type="button" class="btn btn-sm btn-secondary ops-leave-row-add" data-nik="${esc(r.employee_no)}">+ Input CT</button>
            </td>
          </tr>
        `;
      },
      {
        initialCount: 25,
        chunkSize: 35,
        emptyHtml: '<tr><td colspan="10" class="empty">Belum ada data cuti sesuai filter.</td></tr>'
      }
    );

    const pagerEl = host.querySelector('#ops-leave-pager');
    if (pagerEl) {
      pagerEl.innerHTML = buildOpsPaginationHtml(paged);
      bindOpsPagination(pagerEl, paged, (nextPage, nextSize) => {
        host.dataset.leavePage = String(nextPage);
        host.dataset.leavePageSize = String(nextSize);
        paintLeaveTable();
      });
    }
  };

  paintLeaveTable();

  const addCard = host.querySelector('#ops-leave-add-card');
  const openAddCardForNik = (nik = '') => {
    addCard?.classList.remove('hidden');
    if (nik && empPickSel) {
      empPickSel.value = nik;
      empPickSel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    addCard?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  host.querySelector('#ops-leave-add-toggle')?.addEventListener('click', () => {
    if (addCard?.classList.contains('hidden')) openAddCardForNik('');
    else addCard?.classList.add('hidden');
  });
  host.querySelector('#ops-leave-add-close')?.addEventListener('click', () => {
    addCard?.classList.add('hidden');
  });

  host.querySelector('#ops-leave-entity')?.addEventListener('change', e => {
    host.dataset.leaveEntity = e.target.value || 'ALL';
    host.dataset.leavePage = '1';
    paintLeaveTable();
  });
  host.querySelector('#ops-leave-status')?.addEventListener('change', e => {
    host.dataset.leaveStatus = e.target.value || 'ALL';
    host.dataset.leavePage = '1';
    paintLeaveTable();
  });
  let searchTimer = null;
  host.querySelector('#ops-leave-search')?.addEventListener('input', e => {
    host.dataset.leaveQuery = e.target.value || '';
    host.dataset.leavePage = '1';
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => paintLeaveTable(), 100);
  });

  const expandIsoDates = (fromIso, toIso) => {
    const start = String(fromIso || '').slice(0, 10);
    const end = String(toIso || fromIso || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return [];
    const safeEnd = /^\d{4}-\d{2}-\d{2}$/.test(end) && end >= start ? end : start;
    const out = [];
    let cur = start;
    for (let i = 0; i < 31 && cur <= safeEnd; i++) {
      const dt = new Date(`${cur}T00:00:00Z`);
      if (dt.getUTCDay() !== 0) out.push(cur);
      cur = shiftIsoDate(cur, 1);
    }
    return out.length ? out : [start];
  };

  host.querySelector('#ops-leave-save-ct')?.addEventListener('click', async () => {
    const nik = empPickSel?.value || '';
    const dFrom = host.querySelector('#ops-leave-add-from')?.value || '';
    const dTo = host.querySelector('#ops-leave-add-to')?.value || dFrom;
    const note = host.querySelector('#ops-leave-add-note')?.value?.trim() || '';
    if (!nik || !dFrom) {
      showInlineBanner(host, 'Pilih karyawan (NIK) dan tanggal cuti terlebih dahulu.', 'error');
      return;
    }
    const targetRec = allRecords.find(r => compactNik(r.employee_no) === compactNik(nik));
    if (!targetRec) {
      showInlineBanner(host, `Karyawan dengan NIK ${nik} tidak ditemukan.`, 'error');
      return;
    }
    if (!targetRec.eligible_for_leave) {
      showInlineBanner(host, `${targetRec.employee_name} belum genap 1 tahun kerja (hak cuti belum timbul). Gunakan kode PC/I di Attendance jika perlu.`, 'warn');
      return;
    }
    const datesToAdd = expandIsoDates(dFrom, dTo);
    const mergedCt = [...new Set([...(targetRec.diambil_dates || []), ...datesToAdd])].sort();
    const totalUsed = mergedCt.length + Number(targetRec.pc_count || 0);
    const nextRemaining = Math.max(0, Number(targetRec.annual_quota || 0) - Number(targetRec.cuti_bersama_used || 0) - totalUsed);
    const rowToSave = {
      ...targetRec,
      diambil_dates: mergedCt,
      remaining_leave: nextRemaining,
      notes: note || targetRec.notes || ''
    };

    try {
      await persistLeaveBalanceRows(ctx, state, [rowToSave]);
      addCard?.classList.add('hidden');
      paintLeaveTable();
      showInlineBanner(host, `Cuti (CT) ${targetRec.employee_name} (${datesToAdd.map(formatDmyDash).join(', ')}) tersimpan & otomatis masuk Attendance Management.`, 'ok');
    } catch (err) {
      showInlineBanner(host, `Gagal menyimpan cuti: ${formatAppError(err)}`, 'error');
    }
  });

  host.querySelector('#ops-leave-tbody')?.addEventListener('click', async event => {
    const rowAddBtn = event.target.closest('.ops-leave-row-add');
    if (rowAddBtn) {
      openAddCardForNik(rowAddBtn.dataset.nik || '');
      return;
    }
    const delBtn = event.target.closest('.ops-leave-chip-del');
    if (!delBtn) return;
    const nik = delBtn.dataset.nik || '';
    const dateIso = delBtn.dataset.date || '';
    const rec = allRecords.find(r => compactNik(r.employee_no) === compactNik(nik));
    if (!rec || !dateIso) return;
    const nextCt = (rec.diambil_dates || []).filter(d => d !== dateIso);
    const totalUsed = nextCt.length + Number(rec.pc_count || 0);
    const nextRemaining = rec.eligible_for_leave
      ? Math.max(0, Number(rec.annual_quota || 0) - Number(rec.cuti_bersama_used || 0) - totalUsed)
      : 0;
    try {
      await persistLeaveBalanceRows(ctx, state, [{
        ...rec,
        diambil_dates: nextCt,
        remaining_leave: nextRemaining
      }]);
      paintLeaveTable();
      showInlineBanner(host, `Tanggal CT ${formatDmyDash(dateIso)} (${rec.employee_name}) dihapus.`, 'ok');
    } catch (err) {
      showInlineBanner(host, `Gagal menghapus tanggal CT: ${formatAppError(err)}`, 'error');
    }
  });

  host.querySelector('#ops-leave-import')?.addEventListener('click', async () => {
    const file = host.querySelector('#ops-leave-file')?.files?.[0];
    if (!file) {
      showInlineBanner(host, 'Pilih file Cuti.xlsx terlebih dahulu.', 'error');
      return;
    }
    const isLiveDb = !ctx?.isDemoMode && Boolean(ctx?.supabase);
    const knownForImport = isLiveDb ? await ensureLiveEmployeesLoaded(ctx) : getAllKnownEmployees(ctx);
    const XLSX = await loadXlsx();
    const wb = XLSX.read(await file.arrayBuffer());
    const sh = wb.Sheets[wb.SheetNames[0]];
    const aoa = XLSX.utils.sheet_to_json(sh, { header: 1, defval: '' });
    const parsed = parseCutiSpreadsheetRows(aoa, knownForImport, state.settings, sh);
    const normalized = parsed.rows.map(r => {
      const emp = knownForImport.find(e => compactNik(e.employee_no) === compactNik(r.employee_no))
        || employees.find(e => compactNik(e.employee_no) === compactNik(r.employee_no));
      const elig = computeOneYearLeaveEligibility(emp?.join_date || r.join_date || '', refDate, state.settings);
      const quota = elig.eligible ? (Number(r.annual_quota) > 0 ? Number(r.annual_quota) : elig.annualQuota) : 0;
      const bersama = elig.eligible ? Number(r.cuti_bersama_used ?? elig.cutiBersamaUsed) : 0;
      const diambil = normalizeLeaveDateEntries(r.diambil_dates || [], 'CT').filter(d => d.source !== 'PC').map(d => d.date);
      const safeEmpId = isLiveDb
        ? (normalizeUuidOrNull(emp?.id) || normalizeUuidOrNull(r.employee_id) || null)
        : (emp?.id || r.employee_id || null);
      return {
        ...r,
        id: `cuti-${compactNik(r.employee_no || emp?.employee_no || '').toLowerCase()}`,
        employee_id: safeEmpId,
        join_date: elig.joinDate || null,
        period_label: elig.periodLabel || r.period_label,
        annual_quota: quota,
        cuti_bersama_used: bersama,
        diambil_dates: diambil,
        remaining_leave: elig.eligible ? Math.max(0, quota - bersama - diambil.length) : 0,
        renewal_date: elig.renewalDate || r.renewal_date || null,
        eligible_for_leave: elig.eligible,
        status: normalizeLeaveDbStatus('', elig.eligible)
      };
    });
    try {
      await persistLeaveBalanceRows(ctx, state, normalized);
      paintLeaveTable();
      showInlineBanner(host, `Import ${normalized.length} baris Cuti selesai (${parsed.errors.length} baris error Excel dibersihkan).`, 'ok');
    } catch (err) {
      showInlineBanner(host, `Gagal menyimpan data cuti: ${formatAppError(err)}`, 'error');
    }
  });

  warmHrmsCloudRelay(SUPABASE_URL, { isSupabaseConfigured });

  let leaveProgressTimer = null;
  let leaveProgressHideTimer = null;
  let leaveProgressValue = 0;

  const setLeaveProgress = (pct, label) => {
    if (leaveProgressHideTimer) {
      clearTimeout(leaveProgressHideTimer);
      leaveProgressHideTimer = null;
    }
    leaveProgressValue = Math.max(0, Math.min(100, Math.round(pct)));
    const targets = [
      {
        box: host.querySelector('#ops-leave-hrms-progress'),
        labelEl: host.querySelector('#ops-leave-progress-label'),
        pctEl: host.querySelector('#ops-leave-progress-pct'),
        fillEl: host.querySelector('#ops-leave-progress-fill')
      },
      {
        box: document.getElementById('ops-leave-modal-progress'),
        labelEl: document.getElementById('ops-leave-modal-progress-label'),
        pctEl: document.getElementById('ops-leave-modal-progress-pct'),
        fillEl: document.getElementById('ops-leave-modal-progress-fill')
      }
    ];
    for (const t of targets) {
      if (!t.box) continue;
      t.box.classList.remove('hidden');
      if (t.labelEl && label) t.labelEl.textContent = label;
      if (t.pctEl) t.pctEl.textContent = `${leaveProgressValue}%`;
      if (t.fillEl) t.fillEl.style.setProperty('--hrms-progress', `${leaveProgressValue}%`);
    }
  };

  const startLeaveProgressTicker = (maxPct, stepPct = 2, intervalMs = 450, labelFn = null) => {
    if (leaveProgressTimer) clearInterval(leaveProgressTimer);
    leaveProgressTimer = setInterval(() => {
      if (leaveProgressValue < maxPct) {
        const next = Math.min(maxPct, leaveProgressValue + stepPct);
        setLeaveProgress(next, labelFn ? labelFn(next) : undefined);
      }
    }, intervalMs);
  };

  const stopLeaveProgressTicker = () => {
    if (leaveProgressTimer) {
      clearInterval(leaveProgressTimer);
      leaveProgressTimer = null;
    }
  };

  const hideLeaveProgress = (delayMs = 0) => {
    stopLeaveProgressTicker();
    if (leaveProgressHideTimer) {
      clearTimeout(leaveProgressHideTimer);
      leaveProgressHideTimer = null;
    }
    const doHide = () => {
      host.querySelector('#ops-leave-hrms-progress')?.classList.add('hidden');
      document.getElementById('ops-leave-modal-progress')?.classList.add('hidden');
    };
    if (delayMs > 0) leaveProgressHideTimer = setTimeout(doHide, delayMs);
    else doHide();
  };

  const executeHrmsLeavePull = async cfgToUse => {
    setLeaveProgress(10, 'Menghubungi Cloud Relay & login ke HRMS…');
    startLeaveProgressTicker(52, 3, 450, pct => (
      pct >= 26 ? 'Menarik data cuti karyawan dari HRMS…' : 'Menghubungi Cloud Relay & login ke HRMS…'
    ));
    try {
      const res = await callHrmsLeavePullEndpoint(ctx, cfgToUse);
      stopLeaveProgressTicker();
      const rawLeaves = Array.isArray(res?.leaves) ? res.leaves : (Array.isArray(res?.data) ? res.data : []);
      if (!rawLeaves.length) {
        hideLeaveProgress(0);
        showInlineBanner(host, 'Data cuti dari HRMS kosong.', 'warn');
        return;
      }

      setLeaveProgress(60, 'Memastikan daftar karyawan & UUID database…');
      const knownEmployees = (!ctx?.isDemoMode && ctx?.supabase)
        ? await ensureLiveEmployeesLoaded(ctx)
        : getAllKnownEmployees(ctx);

      setLeaveProgress(72, `Memetakan ${rawLeaves.length} baris cuti berdasarkan NIK & Plant…`);
      const parsed = parseHrmsLeavePullRows(rawLeaves, knownEmployees, state.settings, refDate);

      if (parsed.rows.length) {
        setLeaveProgress(82, `Menyimpan ${parsed.rows.length} saldo & riwayat cuti ke database…`);
        startLeaveProgressTicker(95, 2, 350);
        await persistLeaveBalanceRows(ctx, state, parsed.rows);
        stopLeaveProgressTicker();
      }

      setLeaveProgress(98, 'Memuat ulang tabel Annual Leave…');
      paintLeaveTable();
      setLeaveProgress(100, `Sinkronisasi Cuti HRMS selesai (${parsed.rows.length} karyawan)!`);
      hideLeaveProgress(2200);
      showInlineBanner(
        host,
        `Tarik Cuti HRMS selesai: ${parsed.rows.length} karyawan disinkronkan via Cloud Relay berdasarkan NIK (${parsed.underOneYearCount} belum genap 1 tahun → hak 0).`,
        'ok'
      );
    } catch (err) {
      hideLeaveProgress(0);
      throw err;
    }
  };

  host.querySelector('#ops-leave-pull-hrms')?.addEventListener('click', async e => {
    const btn = e.currentTarget;
    if (!btn || btn.disabled) return;
    btn.disabled = true;
    const origText = btn.textContent;
    btn.textContent = 'Menarik Cuti HRMS…';
    try {
      const rawCfg = (typeof ctx.getHrmsConfig === 'function' ? await ctx.getHrmsConfig() : null)
        || state.hrmsConfig
        || readStoredDemoHrmsConfig();
      const cfg = normalizeHrmsConnectorConfig(rawCfg || {});
      if (!hasCompleteHrmsConnectorConfig(cfg)) {
        hideLeaveProgress(0);
        openHrmsLeaveCredsModal({
          initialConfig: cfg,
          onSubmit: async creds => {
            const nextCfg = normalizeHrmsConnectorConfig({
              ...creds,
              updatedAt: new Date().toISOString()
            });
            if (creds.saveToSettings && typeof ctx.onSaveHrmsConfig === 'function') {
              await ctx.onSaveHrmsConfig(nextCfg).catch(() => {});
              state.hrmsConfig = nextCfg;
            }
            await executeHrmsLeavePull(nextCfg);
          }
        });
        return;
      }
      await executeHrmsLeavePull(cfg);
    } catch (err) {
      hideLeaveProgress(0);
      const msg = formatAppError(err, 'Gagal menarik Annual Leave dari HRMS.');
      if (/email|password|login|kredensial|konfigurasi hrms/i.test(msg)) {
        const rawCfg = (typeof ctx.getHrmsConfig === 'function' ? await ctx.getHrmsConfig().catch(() => null) : null)
          || state.hrmsConfig
          || readStoredDemoHrmsConfig();
        openHrmsLeaveCredsModal({
          initialConfig: rawCfg || {},
          errorMessage: msg,
          onSubmit: async creds => {
            const nextCfg = normalizeHrmsConnectorConfig({
              ...creds,
              updatedAt: new Date().toISOString()
            });
            if (creds.saveToSettings && typeof ctx.onSaveHrmsConfig === 'function') {
              await ctx.onSaveHrmsConfig(nextCfg).catch(() => {});
              state.hrmsConfig = nextCfg;
            }
            await executeHrmsLeavePull(nextCfg);
          }
        });
      } else {
        showInlineBanner(host, msg, 'error');
      }
    } finally {
      stopLeaveProgressTicker();
      btn.disabled = false;
      btn.textContent = origText;
    }
  });
}

// ============================================================================
// 4. STAFF ATTENDANCE MANAGEMENT (ADJUSTMENT CENTER) & STAFF REPORTS (ABSENSI + UANG MAKAN)
// ============================================================================
function getStaffEmployeesList(ctx, settings, entityFilter = 'ALL', includeDrivers = false, { forMeal = false } = {}) {
  return getAllKnownEmployees(ctx).filter(e => {
    if (!isEmployeeActive(e)) return false;
    if (isEmployeeExcludedFromAttendance(e, settings)) return false;
    if (!includeDrivers && (/SOPIR|DRIVER/i.test(String(e.position || '')) || isEligibleDriverCheck(e, settings))) return false;
    if (forMeal && isEmployeeExcludedFromMeal(e, settings)) return false;
    if (entityFilter && entityFilter !== 'ALL') {
      if (normalizeCompanyEntity(e.company_entity || 'MITRA') !== entityFilter) return false;
    }
    return true;
  });
}

const STAFF_CODE_CLASS_MAP = {
  H: 'stf-code-h',
  T: 'stf-code-warn',
  PA: 'stf-code-warn',
  DS: 'stf-code-warn',
  A: 'stf-code-danger',
  S: 'stf-code-info',
  I: 'stf-code-info',
  CT: 'stf-code-info',
  CI: 'stf-code-ci',
  PC: 'stf-code-pc',
  L: 'stf-code-off',
  OFF: 'stf-code-off'
};

function getStaffCodeClass(code) {
  return STAFF_CODE_CLASS_MAP[code] || 'stf-code-muted';
}

async function syncPcLeaveAdjustmentsBatch(ctx, state, changes = []) {
  if (!Array.isArray(changes) || !changes.length) return;
  const isLiveDb = !ctx?.isDemoMode && Boolean(ctx?.supabase);
  const employees = isLiveDb ? await ensureLiveEmployeesLoaded(ctx) : getAllKnownEmployees(ctx);
  const empUuidByNik = new Map();
  for (const e of employees || []) {
    const nk = compactNik(e?.employee_no || '');
    const uuid = normalizeUuidOrNull(e?.id);
    if (nk && uuid && !empUuidByNik.has(nk)) empUuidByNik.set(nk, uuid);
  }
  const reconciled = reconcileAnnualLeaveRecords({
    employees,
    existingBalances: state.cutiBalances || [],
    staffReviews: state.staffReviews || [],
    settings: state.settings
  });
  const recByNik = new Map(reconciled.map(r => [compactNik(r.employee_no), r]));
  const touchedNiks = new Set(changes.map(c => compactNik(c.nik)).filter(Boolean));
  const upserts = [];
  for (const nk of touchedNiks) {
    const rec = recByNik.get(nk);
    if (!rec) continue;
    const safeEmpId = isLiveDb
      ? (normalizeUuidOrNull(rec.employee_id) || empUuidByNik.get(nk) || null)
      : (rec.employee_id || null);
    const dbRow = {
      id: rec.id,
      employee_id: safeEmpId,
      employee_no: rec.employee_no,
      employee_name: rec.employee_name,
      pt_entity: rec.pt_entity,
      join_date: rec.join_date || null,
      period_label: rec.period_label,
      annual_quota: rec.annual_quota,
      cuti_bersama_used: rec.cuti_bersama_used,
      diambil_dates: rec.diambil_dates || [],
      pending_dates: rec.pending_dates || [],
      remaining_leave: rec.remaining_leave,
      renewal_date: rec.renewal_date || null,
      unmatched_employee: Boolean(rec.unmatched_employee),
      confirmation_required: Boolean(rec.confirmation_required),
      status: normalizeLeaveDbStatus(rec.status || '', rec.eligible_for_leave ?? (Number(rec.annual_quota || 0) > 0)),
      notes: rec.notes || '',
      updated_at: new Date().toISOString()
    };
    const existIdx = (state.cutiBalances || []).findIndex(b => compactNik(b.employee_no) === nk);
    if (existIdx >= 0) state.cutiBalances[existIdx] = { ...state.cutiBalances[existIdx], ...dbRow };
    else (state.cutiBalances ||= []).push(dbRow);
    upserts.push(dbRow);
  }
  if (!upserts.length) return;
  if (ctx.isDemoMode || !ctx.supabase) {
    saveDemoOpsState(state);
    return;
  }
  try {
    const { error } = await ctx.supabase.from('employee_leave_balances').upsert(upserts, { onConflict: 'id' });
    if (error) {
      const noIdUpserts = upserts.map(({ id: _omit, ...rest }) => rest);
      await ctx.supabase.from('employee_leave_balances').upsert(noIdUpserts, { onConflict: 'employee_no,period_label' });
    }
  } catch {
    try {
      const noIdUpserts = upserts.map(({ id: _omit, ...rest }) => rest);
      await ctx.supabase.from('employee_leave_balances').upsert(noIdUpserts, { onConflict: 'employee_no,period_label' });
    } catch {}
  }
}

export async function renderStaffManagementView(host, ctx) {
  const todayIso = getLocalTodayIso();
  if (!host.dataset.staffDateFrom) host.dataset.staffDateFrom = todayIso;
  if (!host.dataset.staffDateTo) host.dataset.staffDateTo = host.dataset.staffDateFrom;
  let dateFrom = host.dataset.staffDateFrom || todayIso;
  let dateTo = host.dataset.staffDateTo || dateFrom;
  if (dateTo < dateFrom) {
    dateTo = dateFrom;
    host.dataset.staffDateTo = dateTo;
  }

  let entityFilter = host.dataset.staffEntity || 'ALL';
  const useLiveRpc = !ctx.isDemoMode && typeof ctx.supabase?.rpc === 'function';
  let state;
  if (useLiveRpc) {
    const [loadedState] = await Promise.all([
      loadOpsState(ctx, false, { domain: 'settings' }),
      callStaffComputedRpc(ctx.supabase, {
        startDate: dateFrom,
        endDate: dateTo,
        entity: entityFilter,
        mode: 'manage'
      })
    ]);
    state = loadedState;
  } else {
    state = await loadOpsState(ctx, false, { domain: 'attendance' });
  }

  let periodKey = getStaffPayrollPeriodKeyForDate(dateFrom, state.settings);
  let statusFilter = host.dataset.staffStatus === 'AUTO_FLAG'
    ? 'PENDING'
    : (host.dataset.staffStatus || 'PENDING');
  host.dataset.staffStatus = statusFilter;
  const isSuperAdmin = Boolean(
    ctx?.profile?.isRootAdmin ||
    isRootAdminAccount(ctx?.profile || {}) ||
    /^superadmin$/i.test(String(ctx?.profile?.role || ''))
  );

  const attCfg = state.settings.attendance;
  const codebook = attCfg.codebook || DEFAULT_STAFF_CODEBOOK;
  const mealOvMap = new Map(
    (state.staffMealOverrides || [])
      .filter(m => m && m.employee_no && m.work_date)
      .map(m => [`${compactNik(m.employee_no)}|${m.work_date}`, m])
  );
  // Lazy range-scoped raw punch lookup so initial mount stays super fast
  let rawEventByKeyCache = null;
  let rawEventCacheScope = '';
  const getRawEventByKey = () => {
    const scopeKey = `${dateFrom}|${dateTo}`;
    if (!rawEventByKeyCache || rawEventCacheScope !== scopeKey) {
      rawEventByKeyCache = consolidateCrossSourceEvents(state.rawEvents || [], attCfg.sourcePriority, dateFrom, dateTo);
      rawEventCacheScope = scopeKey;
    }
    return rawEventByKeyCache;
  };
  const dmyCache = new Map();
  const formatDmyFast = iso => {
    if (!iso) return '-';
    let cached = dmyCache.get(iso);
    if (!cached) {
      cached = formatDmyDash(iso);
      dmyCache.set(iso, cached);
    }
    return cached;
  };

  let employees = [];
  let empByNik = new Map();
  let computed = { window: null, summaries: [] };
  let summaryByNik = new Map();
  let dayLookup = {};
  let staffComputeSeq = 0;

  const isDateInRange = d => Boolean(d?.work_date && d.work_date >= dateFrom && d.work_date <= dateTo);
  const isStaffDayAttention = d => Boolean(
    d && !d.is_confirmed && (
      d.code === 'PERLU_PEMERIKSAAN_HR' ||
      d.code === 'T' ||
      d.code === 'PA' ||
      (Array.isArray(d.ruleFlags) && d.ruleFlags.length > 0)
    )
  );

  const recomputeStaffRangeData = async () => {
    const seq = ++staffComputeSeq;
    dateFrom = host.dataset.staffDateFrom || todayIso;
    dateTo = host.dataset.staffDateTo || dateFrom;
    if (dateTo < dateFrom) {
      dateTo = dateFrom;
      host.dataset.staffDateTo = dateTo;
    }
    periodKey = getStaffPayrollPeriodKeyForDate(dateFrom, state.settings);
    entityFilter = host.dataset.staffEntity || 'ALL';

    employees = getStaffEmployeesList(ctx, state.settings, entityFilter, false);
    empByNik = new Map(employees.map(e => [compactNik(e.employee_no), e]));

    let nextComputed = null;
    if (useLiveRpc) {
      nextComputed = await callStaffComputedRpc(ctx.supabase, {
        startDate: dateFrom,
        endDate: dateTo,
        entity: entityFilter,
        mode: 'manage'
      });
    }
    if (seq !== staffComputeSeq) return;

    if (!nextComputed) {
      if (!ctx.isDemoMode && !opsStateLoadedDomains.has('attendance')) {
        state = await loadOpsState(ctx, false, { domain: 'attendance' });
        if (seq !== staffComputeSeq) return;
      }
      const startPk = getStaffPayrollPeriodKeyForDate(dateFrom, state.settings);
      const endPk = getStaffPayrollPeriodKeyForDate(dateTo, state.settings);
      const periodKeysToCompute = [periodKey];
      if (!periodKeysToCompute.includes(startPk)) periodKeysToCompute.push(startPk);
      let cursorPk = startPk;
      for (let guard = 0; guard < 6 && cursorPk <= endPk; guard++) {
        if (!periodKeysToCompute.includes(cursorPk)) periodKeysToCompute.push(cursorPk);
        cursorPk = shiftMonthKey(cursorPk, 1);
      }

      const periodOutputs = periodKeysToCompute.map(pk =>
        processStaffAttendancePeriod({
          periodKey: pk,
          employees,
          rawEvents: state.rawEvents,
          calendarDays: state.calendarDays,
          holidaySchedules: state.conditionalHolidays,
          leaveBalances: state.cutiBalances,
          existingReviews: state.staffReviews,
          mealOverrides: state.staffMealOverrides || [],
          settings: state.settings,
          dateRange: { startDate: dateFrom, endDate: dateTo }
        })
      );
      const baseComputed = periodOutputs[0];
      const mergedDaysByNik = new Map();
      for (const out of periodOutputs) {
        for (const s of out.summaries) {
          const nk = compactNik(s.employee_no);
          if (!mergedDaysByNik.has(nk)) mergedDaysByNik.set(nk, new Map());
          const dMap = mergedDaysByNik.get(nk);
          for (const d of s.days) dMap.set(d.work_date, d);
        }
      }
      nextComputed = {
        window: baseComputed.window,
        summaries: baseComputed.summaries.map(s => {
          const nk = compactNik(s.employee_no);
          const mergedDays = [...(mergedDaysByNik.get(nk)?.values() || s.days)].sort((a, b) =>
            String(a.work_date).localeCompare(String(b.work_date))
          );
          return { ...s, days: mergedDays };
        })
      };
    }

    if (nextComputed && getAllKnownEmployees(ctx).length > 0) {
      nextComputed = {
        ...nextComputed,
        summaries: nextComputed.summaries.filter(s => empByNik.has(compactNik(s.employee_no)))
      };
    }

    computed = nextComputed;
    summaryByNik = new Map(computed.summaries.map(s => [compactNik(s.employee_no), s]));
    dayLookup = {};
    const needsRawFallback = computed.summaries.some(sum => (sum.days || []).some(d => d && d.code !== '-' && !('uploaded_check_in' in d)));
    if (needsRawFallback && !ctx.isDemoMode && !opsStateLoadedDomains.has('attendance')) {
      state = await loadOpsState(ctx, false, { domain: 'attendance' });
      if (seq !== staffComputeSeq) return;
    }
    const fallbackRawMap = needsRawFallback ? getRawEventByKey() : null;
    for (const sum of computed.summaries) {
      const nk = compactNik(sum.employee_no);
      dayLookup[nk] = {};
      for (const d of sum.days) {
        const ov = mealOvMap.get(`${nk}|${d.work_date}`);
        const rawEv = fallbackRawMap ? fallbackRawMap.get(`${nk}|${d.work_date}`) : null;
        const upIn = 'uploaded_check_in' in d ? String(d.uploaded_check_in || '').slice(0, 5) : String(rawEv?.check_in || '').slice(0, 5);
        const upOut = 'uploaded_check_out' in d ? String(d.uploaded_check_out || '').slice(0, 5) : String(rawEv?.check_out || '').slice(0, 5);
        const mealModeVal = ov
          ? (ov.eligible ? 'allow' : 'deny')
          : (d.mealOverridden ? (d.getsMealAllowance ? 'allow' : 'deny') : 'auto');
        const mealReasonVal = ov?.reason || (d.mealOverridden ? (d.mealReason || '') : '') || d.review_reason || '';
        dayLookup[nk][d.work_date] = {
          code: d.code,
          check_in: d.check_in || '',
          check_out: d.check_out || '',
          uploaded_check_in: upIn,
          uploaded_check_out: upOut,
          ruleFlags: d.ruleFlags || [],
          is_confirmed: Boolean(d.is_confirmed),
          mealMode: mealModeVal,
          mealReason: mealReasonVal
        };
      }
    }
  };

  await recomputeStaffRangeData();

  const codeSelectOptsCache = new Map();
  const codeSelectOptionsHtml = selectedCode => {
    const cleanSel = STAFF_ATTENDANCE_CODE_ORDER.includes(selectedCode) ? selectedCode : '';
    if (codeSelectOptsCache.has(cleanSel)) return codeSelectOptsCache.get(cleanSel);
    const promptOpt = !cleanSel ? '<option value="" selected disabled>-- Pilih Kode --</option>' : '';
    const html = promptOpt + STAFF_ATTENDANCE_CODE_ORDER.map(c =>
      `<option value="${c}" ${cleanSel === c ? 'selected' : ''}>${c} — ${esc(codebook[c] || c)}</option>`
    ).join('');
    codeSelectOptsCache.set(cleanSel, html);
    return html;
  };

  const pendingEditsByKey = new Map();

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Staff Attendance Management</h2>
          </div>
          <div class="ops-actions">
            <select id="ops-staff-entity" class="input" aria-label="Filter entitas staff">
              <option value="ALL" ${entityFilter === 'ALL' ? 'selected' : ''}>Semua Perusahaan</option>
              <option value="MITRA" ${entityFilter === 'MITRA' ? 'selected' : ''}>PT. Mitra Binamandiri Makmur</option>
              <option value="REHOLZ" ${entityFilter === 'REHOLZ' ? 'selected' : ''}>PT. Radin Mitra Lestari</option>
            </select>
            <button type="button" class="btn btn-primary" id="ops-staff-save-all" disabled>Simpan Penyesuaian</button>
          </div>
        </div>

        <div class="ops-staff-controls-row">
          <div class="ops-field ops-field-stepper">
            <span>Tanggal</span>
            <div class="ops-period-stepper">
              <button type="button" class="btn btn-sm btn-secondary" id="ops-staff-focus-prev">&lt; Prev</button>
              <input id="ops-staff-date-from" type="date" class="input" value="${esc(dateFrom)}" aria-label="Dari tanggal">
              <span class="ops-range-sep">s/d</span>
              <input id="ops-staff-date-to" type="date" class="input" value="${esc(dateTo)}" aria-label="Sampai tanggal">
              <button type="button" class="btn btn-sm btn-secondary" id="ops-staff-focus-next">Next &gt;</button>
            </div>
          </div>
          <label class="ops-field"><span>Filter Status</span>
            <select id="ops-staff-status" class="input">
              <option value="PENDING" ${statusFilter === 'PENDING' ? 'selected' : ''}>Perlu Penyesuaian HR &amp; T / PA</option>
              <option value="CONFIRMED" ${statusFilter === 'CONFIRMED' ? 'selected' : ''}>Sudah Disesuaikan Manual</option>
              <option value="ALL" ${statusFilter === 'ALL' ? 'selected' : ''}>Semua Karyawan (${computed.summaries.length})</option>
            </select>
          </label>
          <label class="ops-field"><span>Cari Nama / NIK</span>
            <input id="ops-staff-search" type="search" class="input" value="${esc(host.dataset.staffQuery || '')}" placeholder="Ketik nama atau NIK...">
          </label>
        </div>
      </div>

      <div id="ops-staff-kpis" class="kpi-grid ops-kpi-4"></div>

      <div class="card ops-card">
        <div class="table-wrap">
          <table data-no-filter="true">
            <thead>
              <tr>
                <th>NIK</th>
                <th>Nama</th>
                <th>Tanggal</th>
                <th>Jam Masuk / Pulang (24j)</th>
                <th>Penyesuaian Kehadiran</th>
                <th>Uang Makan</th>
                <th>Catatan</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody id="ops-staff-tbody"></tbody>
          </table>
        </div>
        <div id="ops-staff-pager"></div>
      </div>
    </div>
  `;

  let lastBulkCount = -1;
  const syncBulkSaveButton = () => {
    const bulkBtn = host.querySelector('#ops-staff-save-all');
    if (!bulkBtn) return;
    const count = pendingEditsByKey.size;
    if (count === lastBulkCount) return;
    lastBulkCount = count;
    bulkBtn.disabled = count === 0;
    bulkBtn.textContent = count > 0 ? `Simpan Penyesuaian (${count})` : 'Simpan Penyesuaian';
  };

  const updateKpiCards = () => {
    const rangeLabel = dateFrom === dateTo
      ? formatDmyDash(dateFrom)
      : `${formatDmyDash(dateFrom)} s/d ${formatDmyDash(dateTo)}`;
    let totalUnifiedAttention = 0;
    let totalLateEarly = 0;
    let totalConfirmed = 0;
    for (const r of computed.summaries) {
      let hasAtt = false;
      let hasLe = false;
      let hasConf = false;
      for (const d of r.days) {
        if (!isDateInRange(d)) continue;
        if (isStaffDayAttention(d)) hasAtt = true;
        if (!d.is_confirmed && (d.code === 'T' || d.code === 'PA' || d.ruleFlags?.some(f => f === 'T' || f === 'PA'))) hasLe = true;
        if (d.is_confirmed) hasConf = true;
      }
      if (hasAtt) totalUnifiedAttention++;
      if (hasLe) totalLateEarly++;
      if (hasConf) totalConfirmed++;
    }

    const kpiBox = host.querySelector('#ops-staff-kpis');
    if (kpiBox) {
      kpiBox.innerHTML = `
        <div class="card kpi-card"><div class="kpi-label">Staff Non-Driver</div><div class="kpi-val">${computed.summaries.length}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Perlu Penyesuaian &amp; T / PA (${esc(rangeLabel)})</div><div class="kpi-val ${totalUnifiedAttention ? 'text-danger' : ''}">${totalUnifiedAttention}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Terlambat (T) / PA</div><div class="kpi-val">${totalLateEarly}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Disesuaikan Manual</div><div class="kpi-val">${totalConfirmed}</div></div>
      `;
    }
    const allOpt = host.querySelector('#ops-staff-status option[value="ALL"]');
    if (allOpt) allOpt.textContent = `Semua Karyawan (${computed.summaries.length})`;
  };

  const renderRowStatusHtml = (nik, isConfirmed, workDate = '') => {
    const editKey = workDate ? `${compactNik(nik)}|${workDate}` : '';
    const isDirty = Boolean(editKey && pendingEditsByKey.has(editKey));
    if (isDirty) {
      const unsavePart = (isConfirmed && isSuperAdmin)
        ? ` <button type="button" class="btn btn-sm btn-secondary ops-rev-unsave" data-nik="${esc(nik)}" title="Kembalikan ke Perlu Penyesuaian HR">Unsave</button>`
        : '';
      return `<div class="ops-rev-actions"><span class="pill gold ops-rev-dirty-badge">Siap Simpan</span>${unsavePart}</div>`;
    }
    if (isConfirmed) {
      if (!isSuperAdmin) {
        return '<span class="pill green">Tersimpan</span>';
      }
      return `
        <div class="ops-rev-actions">
          <span class="pill green">Tersimpan</span>
          <button type="button" class="btn btn-sm btn-secondary ops-rev-unsave" data-nik="${esc(nik)}" title="Kembalikan ke Perlu Penyesuaian HR">Unsave</button>
        </div>
      `;
    }
    return '<span class="pill muted">Belum</span>';
  };

  const renderPunchEditorHtml = (nik, empName, dInfo, readOnly, pendingOverride = null) => {
    const uploadedIn = normalizeTime24Hm(dInfo?.uploaded_check_in || '') || String(dInfo?.uploaded_check_in || '').slice(0, 5);
    const uploadedOut = normalizeTime24Hm(dInfo?.uploaded_check_out || '') || String(dInfo?.uploaded_check_out || '').slice(0, 5);
    const rawIn = uploadedIn || (pendingOverride ? pendingOverride.rawIn : String(dInfo?.check_in || '').slice(0, 5));
    const rawOut = uploadedOut || (pendingOverride ? pendingOverride.rawOut : String(dInfo?.check_out || '').slice(0, 5));
    const inVal = normalizeTime24Hm(rawIn) || String(rawIn || '').slice(0, 5);
    const outVal = normalizeTime24Hm(rawOut) || String(rawOut || '').slice(0, 5);
    const effCode = String(pendingOverride?.code || dInfo?.code || '').toUpperCase();
    const skipMissingHighlight = ['S', 'I', 'A', 'CT', 'CI', 'L', 'OFF'].includes(effCode);
    const inMissing = !skipMissingHighlight && !inVal;
    const outMissing = !skipMissingHighlight && !outVal;
    const inLocked = Boolean(readOnly || uploadedIn);
    const outLocked = Boolean(readOnly || uploadedOut);
    return `
      <div class="ops-rev-time-pair">
        <input type="text" inputmode="numeric" maxlength="5" placeholder="HH:mm" autocomplete="off" class="input ops-rev-in ${inMissing ? 'is-missing' : ''} ${inLocked ? 'is-locked-punch' : ''}" data-nik="${esc(nik)}" value="${esc(inVal)}" ${inLocked ? 'disabled' : ''} title="${uploadedIn ? 'Jam Masuk dari Upload Attendance (Terkunci)' : 'Jam Masuk 24 Jam (HH:mm)'}" aria-label="Jam Masuk ${esc(empName)}">
        <span class="ops-rev-time-sep">–</span>
        <input type="text" inputmode="numeric" maxlength="5" placeholder="HH:mm" autocomplete="off" class="input ops-rev-out ${outMissing ? 'is-missing' : ''} ${outLocked ? 'is-locked-punch' : ''}" data-nik="${esc(nik)}" value="${esc(outVal)}" ${outLocked ? 'disabled' : ''} title="${uploadedOut ? 'Jam Pulang dari Upload Attendance (Terkunci)' : 'Jam Pulang 24 Jam (HH:mm)'}" aria-label="Jam Pulang ${esc(empName)}">
      </div>
      ${dInfo?.ruleFlags?.length ? `<div class="ops-meta-line">Aturan: ${esc(dInfo.ruleFlags.join(' + '))}</div>` : ''}
    `;
  };

  const pickEmployeePriorityDay = (row, mode) => {
    const rangeValidDays = (row?.days || []).filter(d => d.code !== '-' && isDateInRange(d));
    const validDays = rangeValidDays.length ? rangeValidDays : (row?.days || []).filter(d => d.code !== '-');
    if (!validDays.length) return { validDays, defaultDay: null, priorityRank: 9 };
    const candidates = mode === 'CONFIRMED'
      ? (validDays.some(d => d.is_confirmed) ? validDays.filter(d => d.is_confirmed) : validDays)
      : (mode === 'PENDING' && validDays.some(d => isStaffDayAttention(d)) ? validDays.filter(d => isStaffDayAttention(d)) : validDays);
    let best = candidates[0];
    let bestRank = getStaffAdjustmentPriorityRank(best);
    for (let i = 1; i < candidates.length; i++) {
      const cand = candidates[i];
      const rank = getStaffAdjustmentPriorityRank(cand);
      if (
        rank < bestRank ||
        (rank === bestRank && Boolean(cand.is_confirmed) < Boolean(best.is_confirmed)) ||
        (rank === bestRank && Boolean(cand.is_confirmed) === Boolean(best.is_confirmed) && String(cand.work_date || '') < String(best.work_date || ''))
      ) {
        best = cand;
        bestRank = rank;
      }
    }
    return { validDays, defaultDay: best, priorityRank: bestRank };
  };

  const paintStaffRowsOnly = () => {
    const q = (host.dataset.staffQuery || '').trim().toLowerCase();
    statusFilter = host.dataset.staffStatus === 'AUTO_FLAG'
      ? 'PENDING'
      : (host.dataset.staffStatus || 'PENDING');

    let filteredSummaries = computed.summaries;
    if (q) {
      filteredSummaries = filteredSummaries.filter(r =>
        String(r.employee_name || '').toLowerCase().includes(q) ||
        String(r.employee_no || '').toLowerCase().includes(q) ||
        String(r.department || '').toLowerCase().includes(q)
      );
    }
    if (statusFilter === 'PENDING') {
      filteredSummaries = filteredSummaries.filter(r =>
        r.days.some(d => isDateInRange(d) && isStaffDayAttention(d))
      );
    } else if (statusFilter === 'CONFIRMED') {
      filteredSummaries = filteredSummaries.filter(r =>
        r.days.some(d => isDateInRange(d) && d.is_confirmed)
      );
    }

    const preparedEntries = filteredSummaries
      .map(row => ({ row, ...pickEmployeePriorityDay(row, statusFilter) }))
      .sort((a, b) =>
        (a.priorityRank - b.priorityRank) ||
        (Boolean(a.defaultDay?.is_confirmed) - Boolean(b.defaultDay?.is_confirmed)) ||
        String(a.defaultDay?.work_date || '').localeCompare(String(b.defaultDay?.work_date || '')) ||
        String(a.row.employee_name || '').localeCompare(String(b.row.employee_name || ''), 'id')
      );

    updateKpiCards();

    const staffPage = Number(host.dataset.staffPage || 1) || 1;
    const staffSizeRaw = host.dataset.staffPageSize || 'all';
    const staffSize = staffSizeRaw === 'all' ? 'all' : (Number(staffSizeRaw) || 'all');
    const staffPaged = paginateRows(preparedEntries, staffPage, staffSize);
    const tbody = host.querySelector('#ops-staff-tbody');

    const buildStaffRowHtml = entry => {
      const { row, validDays, defaultDay } = entry;
      const selDate = defaultDay?.work_date || dateFrom;
      const selDay = row.days.find(d => d.work_date === selDate) || {};
      const dayRec = dayLookup[compactNik(row.employee_no)]?.[selDate] || selDay;
      const selOv = mealOvMap.get(`${compactNik(row.employee_no)}|${selDate}`);
      const pendingOv = pendingEditsByKey.get(`${compactNik(row.employee_no)}|${selDate}`) || null;
      const effectiveCode = pendingOv ? pendingOv.code : selDay.code;
      const effectiveMealMode = pendingOv ? pendingOv.mealMode : (selOv ? (selOv.eligible ? 'allow' : 'deny') : (dayRec.mealMode || 'auto'));
      const effectiveNote = pendingOv ? pendingOv.note : (selOv?.reason || dayRec.mealReason || selDay.review_reason || '');
      const rowReadOnly = Boolean(selDay.is_confirmed && !isSuperAdmin);

      return `
        <tr data-staff-nik="${esc(row.employee_no)}" class="${pendingOv ? 'is-dirty-row' : ''}">
          <td class="nowrap"><code>${esc(row.employee_no)}</code></td>
          <td style="min-width:190px"><b>${esc(row.employee_name)}</b></td>
          <td>
            <select class="input ops-rev-date" style="min-width:170px" data-nik="${esc(row.employee_no)}" aria-label="Pilih tanggal untuk ${esc(row.employee_name)}">
              ${validDays.map(d => {
                const tag = d.code === 'PERLU_PEMERIKSAAN_HR' ? 'Belum' : d.code;
                return `<option value="${d.work_date}" ${selDate === d.work_date ? 'selected' : ''}>${formatDmyFast(d.work_date)} (${d.dayShort}) · ${tag}${d.is_confirmed ? ' ✓' : ''}</option>`;
              }).join('')}
            </select>
          </td>
          <td class="nowrap ops-rev-punch" data-nik="${esc(row.employee_no)}" style="font-variant-numeric:tabular-nums">
            ${renderPunchEditorHtml(row.employee_no, row.employee_name, dayRec, rowReadOnly, pendingOv)}
          </td>
          <td>
            <select class="input ops-rev-code" style="min-width:185px" data-nik="${esc(row.employee_no)}" ${rowReadOnly ? 'disabled' : ''} aria-label="Pilih kode kehadiran untuk ${esc(row.employee_name)}">
              ${codeSelectOptionsHtml(effectiveCode)}
            </select>
          </td>
          <td>
            <select class="input ops-rev-meal" style="min-width:160px" data-nik="${esc(row.employee_no)}" ${rowReadOnly ? 'disabled' : ''} aria-label="Status uang makan untuk ${esc(row.employee_name)}">
              <option value="auto" ${effectiveMealMode === 'auto' ? 'selected' : ''}>Auto (Sesuai Jam)</option>
              <option value="allow" ${effectiveMealMode === 'allow' ? 'selected' : ''}>Dapat (Manual)</option>
              <option value="deny" ${effectiveMealMode === 'deny' ? 'selected' : ''}>Tidak Dapat (Manual)</option>
            </select>
          </td>
          <td>
            <input type="text" class="input ops-rev-note" style="min-width:150px" data-nik="${esc(row.employee_no)}" value="${esc(effectiveNote)}" ${rowReadOnly ? 'disabled' : ''} placeholder="Catatan / alasan">
          </td>
          <td class="ops-rev-action-cell">
            ${renderRowStatusHtml(row.employee_no, Boolean(selDay.is_confirmed), selDate)}
          </td>
        </tr>
      `;
    };
    if (tbody) {
      renderChunkedRows(tbody, staffPaged.items, buildStaffRowHtml, {
        initialCount: 15,
        chunkSize: 15,
        emptyHtml: '<tr><td colspan="8" class="empty">Tidak ada data karyawan sesuai filter saat ini.</td></tr>'
      });
    }

    const pagerEl = host.querySelector('#ops-staff-pager');
    if (pagerEl) {
      pagerEl.innerHTML = buildOpsPaginationHtml(staffPaged);
      bindOpsPagination(pagerEl, staffPaged, (nextPage, nextSize) => {
        host.dataset.staffPage = String(nextPage);
        host.dataset.staffPageSize = String(nextSize);
        paintStaffRowsOnly();
      });
    }
    syncBulkSaveButton();
  };

  paintStaffRowsOnly();

  const applyDateRangeInPlace = async (nextFrom, nextTo) => {
    const cleanFrom = nextFrom || todayIso;
    const cleanTo = !nextTo || nextTo < cleanFrom ? cleanFrom : nextTo;
    host.dataset.staffDateFrom = cleanFrom;
    host.dataset.staffDateTo = cleanTo;
    host.dataset.staffPage = '1';
    const fromInp = host.querySelector('#ops-staff-date-from');
    const toInp = host.querySelector('#ops-staff-date-to');
    if (fromInp && fromInp.value !== cleanFrom) fromInp.value = cleanFrom;
    if (toInp && toInp.value !== cleanTo) toInp.value = cleanTo;
    const tbody = host.querySelector('#ops-staff-tbody');
    if (tbody) tbody.innerHTML = '<tr><td colspan="8" class="empty">Memuat data absensi…</td></tr>';
    await recomputeStaffRangeData();
    paintStaffRowsOnly();
  };

  const applyDateRangeShift = direction => {
    const msA = Date.parse(`${dateFrom}T00:00:00Z`);
    const msB = Date.parse(`${dateTo}T00:00:00Z`);
    const spanDays = Number.isFinite(msA) && Number.isFinite(msB)
      ? Math.max(1, Math.round((msB - msA) / 86400000) + 1)
      : 1;
    applyDateRangeInPlace(shiftIsoDate(dateFrom, direction * spanDays), shiftIsoDate(dateTo, direction * spanDays));
  };

  host.querySelector('#ops-staff-focus-prev')?.addEventListener('click', () => applyDateRangeShift(-1));
  host.querySelector('#ops-staff-focus-next')?.addEventListener('click', () => applyDateRangeShift(1));

  const handleDateRangeInput = () => {
    const nextFrom = host.querySelector('#ops-staff-date-from')?.value || todayIso;
    const nextTo = host.querySelector('#ops-staff-date-to')?.value || nextFrom;
    applyDateRangeInPlace(nextFrom, nextTo);
  };
  host.querySelector('#ops-staff-date-from')?.addEventListener('change', handleDateRangeInput);
  host.querySelector('#ops-staff-date-to')?.addEventListener('change', handleDateRangeInput);

  host.querySelector('#ops-staff-entity')?.addEventListener('change', async e => {
    host.dataset.staffEntity = e.target.value || 'ALL';
    host.dataset.staffPage = '1';
    const tbody = host.querySelector('#ops-staff-tbody');
    if (tbody) tbody.innerHTML = '<tr><td colspan="8" class="empty">Memuat data absensi…</td></tr>';
    await recomputeStaffRangeData();
    paintStaffRowsOnly();
  });

  host.querySelector('#ops-staff-status')?.addEventListener('change', e => {
    host.dataset.staffStatus = e.target.value || 'PENDING';
    host.dataset.staffPage = '1';
    paintStaffRowsOnly();
  });

  let searchTimer = null;
  host.querySelector('#ops-staff-search')?.addEventListener('input', e => {
    host.dataset.staffQuery = e.target.value || '';
    host.dataset.staffPage = '1';
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => paintStaffRowsOnly(), 100);
  });

  const inferCodeFromTimes = (nik, workDate, rawIn, rawOut) => {
    const nk = compactNik(nik);
    const emp = empByNik.get(nk) || summaryByNik.get(nk);
    if (!emp || !workDate || !rawIn || !rawOut) return '';
    const ev = (state.rawEvents || []).length ? (getRawEventByKey().get(`${nk}|${workDate}`) || null) : null;
    if (isReholzEmployeeRecord(emp, ev) && isReholzKetOntime(ev)) return 'H';
    const schedule = resolveStaffWorkSchedule(emp, workDate, state.settings);
    const arr = evaluateStaffArrivalStatus({ checkInTime: rawIn, scheduleStart: schedule.startTime, settings: state.settings });
    const dep = evaluateStaffDepartureStatus({ checkOutTime: rawOut, scheduleEnd: schedule.endTime, workDate, settings: state.settings });
    if (arr?.isLate && dep?.isEarlyLeave) return attCfg.lateAndEarlyPriority === 'PA' ? 'PA' : 'T';
    if (arr?.isLate) return 'T';
    if (dep?.isEarlyLeave) return 'PA';
    return 'H';
  };

  const captureRowEditState = (tr, { commitTimeFormat = false } = {}) => {
    if (!tr) return;
    const nik = tr.dataset.staffNik || '';
    const workDate = tr.querySelector('.ops-rev-date')?.value || '';
    if (!nik || !workDate) return;
    const inInp = tr.querySelector('.ops-rev-in');
    const outInp = tr.querySelector('.ops-rev-out');
    const codeSel = tr.querySelector('.ops-rev-code');
    const mealSel = tr.querySelector('.ops-rev-meal');
    const noteInp = tr.querySelector('.ops-rev-note');

    const dInfo = dayLookup[compactNik(nik)]?.[workDate] || {};
    const uploadedIn = normalizeTime24Hm(dInfo.uploaded_check_in || '') || String(dInfo.uploaded_check_in || '').slice(0, 5);
    const uploadedOut = normalizeTime24Hm(dInfo.uploaded_check_out || '') || String(dInfo.uploaded_check_out || '').slice(0, 5);

    const typedIn = uploadedIn || (inInp?.value?.trim() || '');
    const typedOut = uploadedOut || (outInp?.value?.trim() || '');
    const normIn = normalizeTime24Hm(typedIn);
    const normOut = normalizeTime24Hm(typedOut);
    if (commitTimeFormat) {
      if (inInp) {
        if (normIn) inInp.value = normIn;
        inInp.classList.toggle('is-invalid-time', Boolean(!uploadedIn && typedIn && !normIn));
      }
      if (outInp) {
        if (normOut) outInp.value = normOut;
        outInp.classList.toggle('is-invalid-time', Boolean(!uploadedOut && typedOut && !normOut));
      }
    }

    const rawIn = uploadedIn || normIn || typedIn;
    const rawOut = uploadedOut || normOut || typedOut;
    if (codeSel && !codeSel.value && normIn && normOut) {
      const inferred = inferCodeFromTimes(nik, workDate, `${normIn}:00`, `${normOut}:00`);
      if (inferred) codeSel.value = inferred;
    }

    const code = codeSel?.value || '';
    const skipMissingHighlight = ['S', 'I', 'A', 'CT', 'CI', 'L', 'OFF'].includes(String(code).toUpperCase());
    if (inInp) inInp.classList.toggle('is-missing', !skipMissingHighlight && !rawIn);
    if (outInp) outInp.classList.toggle('is-missing', !skipMissingHighlight && !rawOut);

    const mealMode = mealSel?.value || 'auto';
    const note = noteInp?.value?.trim() || '';

    const origIn = String(dInfo.check_in || '').slice(0, 5);
    const origOut = String(dInfo.check_out || '').slice(0, 5);
    const origCode = STAFF_ATTENDANCE_CODE_ORDER.includes(dInfo.code) ? dInfo.code : '';
    const origMeal = dInfo.mealMode || 'auto';
    const origNote = String(dInfo.mealReason || '').trim();

    const key = `${compactNik(nik)}|${workDate}`;
    const hasDiff = rawIn !== origIn || rawOut !== origOut || code !== origCode || mealMode !== origMeal || note !== origNote;
    const wasDirty = tr.classList.contains('is-dirty-row');

    if (hasDiff) {
      pendingEditsByKey.set(key, {
        nik,
        workDate,
        rawIn,
        rawOut,
        invalidTime: Boolean((!uploadedIn && typedIn && !normIn) || (!uploadedOut && typedOut && !normOut)),
        code,
        mealMode,
        note
      });
      if (!wasDirty) tr.classList.add('is-dirty-row');
    } else {
      pendingEditsByKey.delete(key);
      if (wasDirty) tr.classList.remove('is-dirty-row');
    }

    if (wasDirty !== hasDiff) {
      const actionCell = tr.querySelector('.ops-rev-action-cell');
      if (actionCell) {
        actionCell.innerHTML = renderRowStatusHtml(nik, Boolean(dInfo.is_confirmed), workDate);
      }
    }
    syncBulkSaveButton();
  };

  const staffTbody = host.querySelector('#ops-staff-tbody');
  staffTbody?.addEventListener('change', e => {
    const sel = e.target.closest('.ops-rev-date');
    if (sel) {
      const nik = sel.dataset.nik;
      const tr = sel.closest('tr');
      const dInfo = dayLookup[compactNik(nik)]?.[sel.value];
      if (!tr || !dInfo) return;
      const pendingOv = pendingEditsByKey.get(`${compactNik(nik)}|${sel.value}`) || null;
      const codeSel = tr.querySelector('.ops-rev-code');
      const mealSel = tr.querySelector('.ops-rev-meal');
      const noteInp = tr.querySelector('.ops-rev-note');
      const punchCell = tr.querySelector('.ops-rev-punch');
      const actionCell = tr.querySelector('.ops-rev-action-cell');
      const readOnly = Boolean(dInfo.is_confirmed && !isSuperAdmin);
      const nk = compactNik(nik);
      const empObj = empByNik.get(nk) || summaryByNik.get(nk);
      const dispName = empObj?.full_name || empObj?.employee_name || nik;
      tr.classList.toggle('is-dirty-row', Boolean(pendingOv));
      if (codeSel) {
        codeSel.innerHTML = codeSelectOptionsHtml(pendingOv ? pendingOv.code : dInfo.code);
        codeSel.disabled = readOnly;
      }
      if (mealSel) {
        mealSel.value = pendingOv ? pendingOv.mealMode : (dInfo.mealMode || 'auto');
        mealSel.disabled = readOnly;
      }
      if (noteInp) {
        noteInp.value = pendingOv ? pendingOv.note : (dInfo.mealReason || '');
        noteInp.disabled = readOnly;
      }
      if (punchCell) {
        punchCell.innerHTML = renderPunchEditorHtml(nik, dispName, dInfo, readOnly, pendingOv);
      }
      if (actionCell) {
        actionCell.innerHTML = renderRowStatusHtml(nik, Boolean(dInfo.is_confirmed), sel.value);
      }
      return;
    }

    const timeInp = e.target.closest('.ops-rev-in, .ops-rev-out');
    if (timeInp) {
      captureRowEditState(timeInp.closest('tr'), { commitTimeFormat: true });
      return;
    }

    const rowInput = e.target.closest('.ops-rev-code, .ops-rev-meal, .ops-rev-note');
    if (rowInput) {
      captureRowEditState(rowInput.closest('tr'));
    }
  });

  staffTbody?.addEventListener('input', e => {
    const timeInp = e.target.closest('.ops-rev-in, .ops-rev-out');
    if (timeInp) {
      const prev = timeInp.value;
      const formatted = formatTime24Typing(prev);
      if (formatted !== prev) timeInp.value = formatted;
      timeInp.classList.remove('is-invalid-time');
      captureRowEditState(timeInp.closest('tr'));
      return;
    }
    const noteInp = e.target.closest('.ops-rev-note');
    if (noteInp) captureRowEditState(noteInp.closest('tr'));
  });

  const updateRowSummaryState = ({ nik, workDate, nextCode, checkIn, checkOut, isConfirmed, mealRow, reasonText }) => {
    const nk = compactNik(nik);
    const sum = summaryByNik.get(nk);
    if (sum) {
      const dayObj = sum.days.find(d => d.work_date === workDate);
      if (dayObj) {
        dayObj.code = nextCode;
        if (checkIn !== undefined) dayObj.check_in = checkIn;
        if (checkOut !== undefined) dayObj.check_out = checkOut;
        dayObj.is_confirmed = isConfirmed;
        dayObj.review_reason = reasonText;
      }
    }
    if (dayLookup[nk]?.[workDate]) {
      dayLookup[nk][workDate].code = nextCode;
      if (checkIn !== undefined) dayLookup[nk][workDate].check_in = checkIn;
      if (checkOut !== undefined) dayLookup[nk][workDate].check_out = checkOut;
      dayLookup[nk][workDate].is_confirmed = isConfirmed;
      dayLookup[nk][workDate].mealMode = mealRow ? (mealRow.eligible ? 'allow' : 'deny') : 'auto';
      dayLookup[nk][workDate].mealReason = mealRow?.reason || reasonText;
    }
    if (mealRow) {
      mealOvMap.set(`${nk}|${workDate}`, mealRow);
    } else {
      mealOvMap.delete(`${nk}|${workDate}`);
    }
    invalidateStaffRpcCaches();
  };

  staffTbody?.addEventListener('click', async e => {
    const unsaveBtn = e.target.closest('.ops-rev-unsave');
    if (!unsaveBtn || !isSuperAdmin || unsaveBtn.disabled) return;
    const nik = unsaveBtn.dataset.nik;
    const tr = unsaveBtn.closest('tr');
    const workDate = tr?.querySelector('.ops-rev-date')?.value;
    if (!nik || !workDate) return;

    unsaveBtn.disabled = true;
    const origLabel = unsaveBtn.textContent;
    unsaveBtn.textContent = 'Mengembalikan…';

    const revId = `rev-${compactNik(nik)}-${workDate}`;
    const prevRec = dayLookup[compactNik(nik)]?.[workDate] || {};
    const prevWasPc = normalizeStaffAttendanceCode(prevRec.code || '') === 'PC';
    const rawEv = (state.rawEvents || []).length ? getRawEventByKey().get(`${compactNik(nik)}|${workDate}`) : null;
    const revReset = {
      id: revId,
      period_key: getStaffPayrollPeriodKeyForDate(workDate, state.settings),
      employee_no: nik,
      work_date: workDate,
      final_code: 'PERLU_PEMERIKSAAN_HR',
      check_in_time: '',
      check_out_time: '',
      reason: '',
      is_confirmed: false,
      confirmed_by: ctx.profile?.username || 'ADMIN',
      confirmed_at: new Date().toISOString()
    };

    const applyUnsaveInMemory = () => {
      pendingEditsByKey.delete(`${compactNik(nik)}|${workDate}`);
      const idx = state.staffReviews.findIndex(r => compactNik(r.employee_no) === compactNik(nik) && r.work_date === workDate);
      if (idx >= 0) state.staffReviews[idx] = revReset;
      else state.staffReviews.push(revReset);
      state.staffMealOverrides = (state.staffMealOverrides || []).filter(
        m => !(compactNik(m.employee_no) === compactNik(nik) && m.work_date === workDate)
      );
      updateRowSummaryState({
        nik,
        workDate,
        nextCode: 'PERLU_PEMERIKSAAN_HR',
        checkIn: rawEv?.check_in || prevRec.uploaded_check_in || '',
        checkOut: rawEv?.check_out || prevRec.uploaded_check_out || '',
        isConfirmed: false,
        mealRow: null,
        reasonText: ''
      });
    };

    if (ctx.isDemoMode) {
      applyUnsaveInMemory();
      saveDemoOpsState(state);
    } else {
      const { error } = await ctx.supabase.from('staff_attendance_reviews').upsert(revReset, { onConflict: 'employee_no,work_date' });
      if (error) {
        unsaveBtn.disabled = false;
        unsaveBtn.textContent = origLabel;
        showInlineBanner(host, `Gagal membatalkan simpan absensi: ${formatAppError(error)}`, 'error');
        return;
      }
      await ctx.supabase.from('staff_meal_overrides').delete().eq('employee_no', nik).eq('work_date', workDate);
      applyUnsaveInMemory();
      syncOpsStateCache(state, ctx);
    }
    if (prevWasPc) {
      await syncPcLeaveAdjustmentsBatch(ctx, state, [{ nik, workDate, action: 'remove' }]);
    }

    updateKpiCards();
    syncBulkSaveButton();

    const activeSt = host.dataset.staffStatus || 'PENDING';
    const nk = compactNik(nik);
    const empObj = empByNik.get(nk) || summaryByNik.get(nk);
    const dispName = empObj?.full_name || empObj?.employee_name || nik;
    if (activeSt === 'CONFIRMED' && tr) {
      setTimeout(() => {
        tr.remove();
        if (!staffTbody.querySelector('tr[data-staff-nik]')) {
          staffTbody.innerHTML = '<tr><td colspan="8" class="empty">Tidak ada data karyawan sesuai filter saat ini.</td></tr>';
        }
      }, 150);
    } else {
      const dateOpt = tr?.querySelector(`.ops-rev-date option[value="${workDate}"]`);
      if (dateOpt) {
        const baseMeta = dateOpt.textContent.split('·')[0].trim();
        dateOpt.textContent = `${baseMeta} · Belum`;
      }
      const actionCell = tr?.querySelector('.ops-rev-action-cell');
      if (actionCell) actionCell.innerHTML = renderRowStatusHtml(nik, false, workDate);
      const punchCell = tr?.querySelector('.ops-rev-punch');
      if (punchCell) {
        punchCell.innerHTML = renderPunchEditorHtml(nik, dispName, dayLookup[nk]?.[workDate], false);
      }
      const codeSel = tr?.querySelector('.ops-rev-code');
      const mealSel = tr?.querySelector('.ops-rev-meal');
      const noteInp = tr?.querySelector('.ops-rev-note');
      if (codeSel) codeSel.innerHTML = codeSelectOptionsHtml('PERLU_PEMERIKSAAN_HR');
      if (mealSel) mealSel.value = 'auto';
      if (noteInp) noteInp.value = '';
      tr?.classList.remove('is-dirty-row');
    }
    showInlineBanner(host, `${dispName} (${formatDmyDash(workDate)}) dikembalikan ke Perlu Penyesuaian HR.`, 'ok');
  });

  host.querySelector('#ops-staff-save-all')?.addEventListener('click', async e => {
    const bulkBtn = e.currentTarget;
    if (!bulkBtn || bulkBtn.disabled) return;
    staffTbody?.querySelectorAll('tr.is-dirty-row').forEach(tr => {
      captureRowEditState(tr, { commitTimeFormat: true });
    });
    const entries = [...pendingEditsByKey.values()];
    if (!entries.length) {
      showInlineBanner(host, 'Belum ada penyesuaian yang perlu disimpan.', 'warn');
      return;
    }

    const reviewsToSave = [];
    const mealRowsToSave = [];
    const mealRowsToDelete = [];
    const invalidNames = [];
    const normalizedEntries = [];
    const pcLeaveChanges = [];

    for (const entry of entries) {
      const nk = compactNik(entry.nik);
      const empObj = empByNik.get(nk) || summaryByNik.get(nk);
      const dispName = empObj?.full_name || empObj?.employee_name || entry.nik;
      if (entry.invalidTime) {
        invalidNames.push(`${dispName} (${formatDmyDash(entry.workDate)} — format jam 24j HH:mm)`);
        continue;
      }
      const dInfo = dayLookup[nk]?.[entry.workDate] || {};
      const lockedIn = normalizeTime24Hm(dInfo.uploaded_check_in || '') || String(dInfo.uploaded_check_in || '').slice(0, 5);
      const lockedOut = normalizeTime24Hm(dInfo.uploaded_check_out || '') || String(dInfo.uploaded_check_out || '').slice(0, 5);
      const effInRaw = lockedIn || entry.rawIn;
      const effOutRaw = lockedOut || entry.rawOut;
      const normIn = effInRaw ? normalizeTime24Hm(effInRaw) : '';
      const normOut = effOutRaw ? normalizeTime24Hm(effOutRaw) : '';
      if ((effInRaw && !normIn) || (effOutRaw && !normOut)) {
        invalidNames.push(`${dispName} (${formatDmyDash(entry.workDate)} — format jam 24j HH:mm)`);
        continue;
      }
      const manualIn = normIn ? `${normIn}:00` : '';
      const manualOut = normOut ? `${normOut}:00` : '';
      let finalCode = normalizeStaffAttendanceCode(entry.code || '');
      if (!STAFF_ATTENDANCE_CODE_ORDER.includes(finalCode) && manualIn && manualOut) {
        finalCode = inferCodeFromTimes(entry.nik, entry.workDate, manualIn, manualOut) || 'H';
      }
      if (!entry.workDate || !STAFF_ATTENDANCE_CODE_ORDER.includes(finalCode)) {
        invalidNames.push(`${dispName} (${formatDmyDash(entry.workDate)})`);
        continue;
      }

      const prevCode = normalizeStaffAttendanceCode(dInfo.code || '');
      if (finalCode === 'PC' || prevCode === 'PC') {
        pcLeaveChanges.push({
          nik: entry.nik,
          workDate: entry.workDate,
          action: finalCode === 'PC' ? 'add' : 'remove',
          reason: entry.note || 'Potong Cuti (Absensi)'
        });
      }

      const rev = {
        id: `rev-${compactNik(entry.nik)}-${entry.workDate}`,
        period_key: getStaffPayrollPeriodKeyForDate(entry.workDate, state.settings),
        employee_no: entry.nik,
        work_date: entry.workDate,
        final_code: finalCode,
        check_in_time: manualIn || '',
        check_out_time: manualOut || '',
        reason: entry.note || `Penyesuaian HR (${finalCode})`,
        is_confirmed: true,
        confirmed_by: ctx.profile?.username || 'ADMIN',
        confirmed_at: new Date().toISOString()
      };
      reviewsToSave.push(rev);

      const mealRow = entry.mealMode === 'auto'
        ? null
        : {
            id: `meal-${compactNik(entry.nik)}-${entry.workDate}`,
            employee_no: entry.nik,
            employee_name: dispName,
            work_date: entry.workDate,
            eligible: entry.mealMode === 'allow',
            reason: entry.note || (entry.mealMode === 'allow' ? 'Adjust Manual: Dapat' : 'Adjust Manual: Tidak Dapat'),
            updated_at: new Date().toISOString()
          };
      if (mealRow) mealRowsToSave.push(mealRow);
      else mealRowsToDelete.push({ employee_no: entry.nik, work_date: entry.workDate });

      normalizedEntries.push({ entry, rev, mealRow, manualIn, manualOut, finalCode });
    }

    if (invalidNames.length) {
      showInlineBanner(
        host,
        `Periksa kode kehadiran / format jam 24j (HH:mm) untuk: ${invalidNames.slice(0, 3).join(', ')}${invalidNames.length > 3 ? ` (+${invalidNames.length - 3} lainnya)` : ''}.`,
        'error'
      );
      return;
    }

    bulkBtn.disabled = true;
    bulkBtn.classList.add('is-loading');
    bulkBtn.innerHTML = `<span class="ops-btn-spinner" aria-hidden="true"></span>Menyimpan (${reviewsToSave.length})…`;

    if (!ctx.isDemoMode) {
      for (let i = 0; i < reviewsToSave.length; i += 100) {
        const chunk = reviewsToSave.slice(i, i + 100);
        const { error } = await ctx.supabase.from('staff_attendance_reviews').upsert(chunk, { onConflict: 'employee_no,work_date' });
        if (error) {
          bulkBtn.classList.remove('is-loading');
          lastBulkCount = -1;
          syncBulkSaveButton();
          showInlineBanner(host, `Gagal menyimpan penyesuaian massal: ${formatAppError(error)}`, 'error');
          return;
        }
      }
      for (let i = 0; i < mealRowsToSave.length; i += 100) {
        const chunk = mealRowsToSave.slice(i, i + 100);
        const { error } = await ctx.supabase.from('staff_meal_overrides').upsert(chunk, { onConflict: 'employee_no,work_date' });
        if (error) {
          bulkBtn.classList.remove('is-loading');
          lastBulkCount = -1;
          syncBulkSaveButton();
          showInlineBanner(host, `Absensi tersimpan, namun sebagian uang makan gagal disimpan: ${formatAppError(error)}`, 'error');
          return;
        }
      }
      if (mealRowsToDelete.length) {
        await Promise.all(
          mealRowsToDelete.map(d =>
            ctx.supabase.from('staff_meal_overrides').delete().eq('employee_no', d.employee_no).eq('work_date', d.work_date)
          )
        ).catch(() => {});
      }
    }

    for (const item of normalizedEntries) {
      const { entry, rev, mealRow, manualIn, manualOut, finalCode } = item;
      const nk = compactNik(entry.nik);
      const idx = state.staffReviews.findIndex(r => compactNik(r.employee_no) === nk && r.work_date === entry.workDate);
      if (idx >= 0) state.staffReviews[idx] = rev;
      else state.staffReviews.push(rev);

      state.staffMealOverrides = (state.staffMealOverrides || []).filter(
        m => !(compactNik(m.employee_no) === nk && m.work_date === entry.workDate)
      );
      if (mealRow) state.staffMealOverrides.push(mealRow);

      updateRowSummaryState({
        nik: entry.nik,
        workDate: entry.workDate,
        nextCode: finalCode,
        checkIn: manualIn,
        checkOut: manualOut,
        isConfirmed: true,
        mealRow,
        reasonText: rev.reason
      });
      pendingEditsByKey.delete(`${nk}|${entry.workDate}`);
    }

    if (pcLeaveChanges.length) {
      await syncPcLeaveAdjustmentsBatch(ctx, state, pcLeaveChanges);
    }

    if (ctx.isDemoMode) saveDemoOpsState(state);
    else syncOpsStateCache(state, ctx);

    bulkBtn.classList.remove('is-loading');
    lastBulkCount = -1;
    paintStaffRowsOnly();
    showInlineBanner(host, `Berhasil menyimpan ${reviewsToSave.length} penyesuaian absensi staff.`, 'ok');
  });
}

export async function renderStaffReportsView(host, ctx) {
  const activeCardBoot = host.dataset.staffRepCard || 'absensi';
  const todayIsoBoot = getLocalTodayIso();
  const entityFilterBoot = host.dataset.staffRepEntity || 'ALL';
  const useLiveRpc = !ctx.isDemoMode && typeof ctx.supabase?.rpc === 'function';

  let state;
  if (useLiveRpc) {
    const seedSettings = opsStateCache?.settings || DEFAULT_OPS_SETTINGS;
    const bootPeriod = host.dataset.staffRepPeriod || getStaffPayrollPeriodKeyForDate(todayIsoBoot, seedSettings);
    const bootMealAnchor = host.dataset.staffMealAnchor || todayIsoBoot;
    const bootAbsWin = getStaffPayrollPeriodWindow(bootPeriod, seedSettings);

    const prefetchTask = activeCardBoot === 'uang_makan'
      ? callStaffMealRpc(ctx.supabase, { anchorDate: bootMealAnchor, entity: entityFilterBoot })
      : callStaffComputedRpc(ctx.supabase, { startDate: bootAbsWin.startDate, endDate: bootAbsWin.endDate, entity: entityFilterBoot, mode: 'report' });

    const [loadedState] = await Promise.all([
      loadOpsState(ctx, false, { domain: 'settings' }),
      prefetchTask
    ]);
    state = loadedState;
  } else {
    state = await loadOpsState(ctx, false, { domain: 'attendance' });
  }

  const attCfg = state.settings.attendance;
  const codebook = attCfg.codebook || DEFAULT_STAFF_CODEBOOK;
  const legendCodes = ['H', 'S', 'I', 'A', 'T', 'PA', 'CT', 'CI', 'PC', 'L', 'OFF', 'DS'];
  const legendHtml = legendCodes
    .map(c => `<span><b>${c}</b> = ${esc(codebook[c] || DEFAULT_STAFF_CODEBOOK[c] || c)}</span>`)
    .join('');

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Staff Reports</h2>
          </div>
          <div class="ops-actions">
            <select id="ops-srep-entity" class="input" aria-label="Filter perusahaan laporan staff">
              <option value="ALL" ${(host.dataset.staffRepEntity || 'ALL') === 'ALL' ? 'selected' : ''}>Semua Perusahaan</option>
              <option value="MITRA" ${host.dataset.staffRepEntity === 'MITRA' ? 'selected' : ''}>PT. Mitra Binamandiri Makmur</option>
              <option value="REHOLZ" ${host.dataset.staffRepEntity === 'REHOLZ' ? 'selected' : ''}>PT. Radin Mitra Lestari</option>
            </select>
            <input id="ops-srep-search" type="search" class="input" value="${esc(host.dataset.staffRepQuery || '')}" placeholder="Cari Nama / NIK...">
            <span id="ops-srep-print-slot" class="ops-actions"></span>
            <button type="button" class="btn btn-primary" id="ops-srep-xlsx">Download Excel</button>
          </div>
        </div>

        <div class="drv-report-cards">
          <button type="button" class="drv-report-card ${(host.dataset.staffRepCard || 'absensi') === 'absensi' ? 'is-active' : ''}" data-staff-card="absensi">
            <div class="drv-report-card-eyebrow">LAPORAN 1</div>
            <div class="drv-report-card-title">Report Absensi Staff</div>
            <div class="drv-report-card-meta" id="ops-srep-meta-abs"></div>
          </button>
          <button type="button" class="drv-report-card ${host.dataset.staffRepCard === 'uang_makan' ? 'is-active' : ''}" data-staff-card="uang_makan">
            <div class="drv-report-card-eyebrow">LAPORAN 2</div>
            <div class="drv-report-card-title">Report Uang Makan &amp; Ekstra Meal</div>
            <div class="drv-report-card-meta" id="ops-srep-meta-meal"></div>
          </button>
        </div>
      </div>

      <div id="ops-srep-results" class="ops-stack"></div>
    </div>
  `;

  let currentReportCtx = null;
  const absReportMemo = new Map();
  const mealReportMemo = new Map();
  let reportPaintSeq = 0;

  const paintStaffReportResults = async () => {
    const paintSeq = ++reportPaintSeq;
    const activeCard = host.dataset.staffRepCard || 'absensi';
    const todayIso = getLocalTodayIso();
    const periodKey = host.dataset.staffRepPeriod || getStaffPayrollPeriodKeyForDate(todayIso, state.settings);
    host.dataset.staffRepPeriod = periodKey;
    const mealAnchor = host.dataset.staffMealAnchor || todayIso;
    const entityFilter = host.dataset.staffRepEntity || 'ALL';
    const query = (host.dataset.staffRepQuery || '').trim().toLowerCase();

    const getFilteredEmployees = ({ forMeal = false } = {}) => {
      const employeesAll = getStaffEmployeesList(ctx, state.settings, entityFilter, false, { forMeal });
      return query
        ? employeesAll.filter(e =>
            String(e.full_name || '').toLowerCase().includes(query) ||
            String(e.employee_no || '').toLowerCase().includes(query) ||
            String(e.department || '').toLowerCase().includes(query)
          )
        : employeesAll;
    };

    const totalCols = attCfg.includeHInReportTotals && !attCfg.staffReportTotalColumns.includes('H')
      ? ['H', ...attCfg.staffReportTotalColumns]
      : [...attCfg.staffReportTotalColumns];

    const absWin = getStaffPayrollPeriodWindow(periodKey, state.settings);
    const mealWin = getWeeklyMealPeriodWindow(mealAnchor, state.settings);

    const loadBackendAbsensi = async () => {
      const memoKey = `${periodKey}|${entityFilter}|${query}`;
      if (absReportMemo.has(memoKey)) return absReportMemo.get(memoKey);

      let fullComputed = null;
      if (useLiveRpc) {
        const rpcData = await callStaffComputedRpc(ctx.supabase, {
          startDate: absWin.startDate,
          endDate: absWin.endDate,
          entity: entityFilter,
          mode: 'report'
        });
        if (rpcData && Array.isArray(rpcData.summaries)) {
          fullComputed = {
            window: { ...absWin, ...(rpcData.window || {}) },
            summaries: rpcData.summaries
          };
        }
      }

      if (fullComputed) {
        const hasKnownDirectory = getAllKnownEmployees(ctx).length > 0;
        const activeStaffNiks = hasKnownDirectory
          ? new Set(getStaffEmployeesList(ctx, state.settings, entityFilter, false).map(e => compactNik(e.employee_no)))
          : null;
        const activeSummaries = activeStaffNiks
          ? fullComputed.summaries.filter(r => activeStaffNiks.has(compactNik(r.employee_no)))
          : fullComputed.summaries;
        const filteredSummaries = query
          ? activeSummaries.filter(r =>
              String(r.employee_name || '').toLowerCase().includes(query) ||
              String(r.employee_no || '').toLowerCase().includes(query) ||
              String(r.department || '').toLowerCase().includes(query)
            )
          : activeSummaries;
        const computedVal = { window: fullComputed.window, summaries: filteredSummaries };
        const absTotalsVal = {};
        totalCols.forEach(c => {
          absTotalsVal[c] = filteredSummaries.reduce((s, r) => s + Number(r.counts?.[c] || 0), 0);
        });
        const val = { computed: computedVal, absTotals: absTotalsVal };
        absReportMemo.set(memoKey, val);
        return val;
      }

      if (!ctx.isDemoMode && !opsStateLoadedDomains.has('attendance')) {
        state = await loadOpsState(ctx, false, { domain: 'attendance' });
      }
      const computedFallback = processStaffAttendancePeriod({
        periodKey,
        employees: getFilteredEmployees({ forMeal: false }),
        rawEvents: state.rawEvents,
        calendarDays: state.calendarDays,
        holidaySchedules: state.conditionalHolidays,
        leaveBalances: state.cutiBalances,
        existingReviews: state.staffReviews,
        mealOverrides: state.staffMealOverrides || [],
        settings: state.settings
      });
      const absTotalsFallback = {};
      totalCols.forEach(c => {
        absTotalsFallback[c] = computedFallback.summaries.reduce((s, r) => s + Number(r.counts?.[c] || 0), 0);
      });
      const val = { computed: computedFallback, absTotals: absTotalsFallback };
      absReportMemo.set(memoKey, val);
      return val;
    };

    const loadBackendMeal = async () => {
      const memoKey = `${mealAnchor}|${entityFilter}|${query}`;
      if (mealReportMemo.has(memoKey)) return mealReportMemo.get(memoKey);

      let fullMeal = null;
      if (useLiveRpc) {
        const mealData = await callStaffMealRpc(ctx.supabase, {
          anchorDate: mealAnchor,
          entity: entityFilter
        });
        if (mealData && Array.isArray(mealData.rows)) {
          fullMeal = {
            ...mealData,
            window: { ...mealWin, ...(mealData.window || {}) }
          };
        }
      }

      if (fullMeal) {
        let effMeal = fullMeal;
        const hasKnownDirectory = getAllKnownEmployees(ctx).length > 0;
        const activeMealNiks = hasKnownDirectory
          ? new Set(getStaffEmployeesList(ctx, state.settings, entityFilter, false, { forMeal: true }).map(e => compactNik(e.employee_no)))
          : null;
        if (hasKnownDirectory || query) {
          const rows = fullMeal.rows.filter(r => {
            if (activeMealNiks && !activeMealNiks.has(compactNik(r.employee_no))) return false;
            if (query) {
              return (
                String(r.employee_name || '').toLowerCase().includes(query) ||
                String(r.employee_no || '').toLowerCase().includes(query) ||
                String(r.department || '').toLowerCase().includes(query)
              );
            }
            return true;
          });
          const dailyTotals = (fullMeal.window?.dayMeta || []).map((meta, di) => {
            let eligibleCount = 0;
            let totalAmount = 0;
            let ekstraMealCount = 0;
            let totalEkstraMealAmount = 0;
            let totalCombinedAmount = 0;
            for (const row of rows) {
              const d = row.days?.[di];
              if (!d) continue;
              if (d.eligible) eligibleCount += 1;
              totalAmount += Number(d.amount || 0);
              if (Number(d.ekstraMealAmount || 0) > 0) ekstraMealCount += 1;
              totalEkstraMealAmount += Number(d.ekstraMealAmount || 0);
              totalCombinedAmount += Number(d.combinedAmount ?? (Number(d.amount || 0) + Number(d.ekstraMealAmount || 0)));
            }
            return {
              dateStr: meta.dateStr,
              eligibleCount,
              totalAmount,
              ekstraMealCount,
              totalEkstraMealAmount,
              totalCombinedAmount
            };
          });
          const grandTotalEligibleDays = rows.reduce((s, r) => s + Number(r.totalEligibleDays || 0), 0);
          const grandTotalAmount = rows.reduce((s, r) => s + Number(r.totalAmount || 0), 0);
          const grandTotalEkstraMealAmount = rows.reduce((s, r) => s + Number(r.totalEkstraMealAmount || 0), 0);
          const grandTotalCombinedAmount = rows.reduce((s, r) => s + Number(r.totalCombinedAmount ?? r.totalAmount ?? 0), 0);
          effMeal = {
            ...fullMeal,
            rows,
            ...(dailyTotals.length ? { dailyTotals } : {}),
            grandTotalEligibleDays,
            grandTotalAmount,
            grandTotalEkstraMealAmount,
            grandTotalCombinedAmount
          };
        }
        const groupedMealVal = groupMealReportByDepartment(effMeal);
        const val = { mealRep: effMeal, groupedMeal: groupedMealVal };
        mealReportMemo.set(memoKey, val);
        return val;
      }

      if (!ctx.isDemoMode && !opsStateLoadedDomains.has('attendance')) {
        state = await loadOpsState(ctx, false, { domain: 'attendance' });
      }
      const mealRepFallback = processStaffMealAllowanceReport({
        anchorDateIso: mealAnchor,
        employees: getFilteredEmployees({ forMeal: true }),
        rawEvents: state.rawEvents,
        calendarDays: state.calendarDays,
        holidaySchedules: state.conditionalHolidays,
        leaveBalances: state.cutiBalances,
        existingReviews: state.staffReviews,
        mealOverrides: state.staffMealOverrides || [],
        settings: state.settings
      });
      const groupedMealFallback = groupMealReportByDepartment(mealRepFallback);
      const val = { mealRep: mealRepFallback, groupedMeal: groupedMealFallback };
      mealReportMemo.set(memoKey, val);
      return val;
    };

    const absResultsLoadingEl = host.querySelector('#ops-srep-results');
    if (absResultsLoadingEl && !absResultsLoadingEl.dataset.booted) {
      absResultsLoadingEl.dataset.booted = '1';
    } else if (absResultsLoadingEl) {
      absResultsLoadingEl.innerHTML = '<div class="card ops-card"><p class="ops-empty-hint">Memuat laporan…</p></div>';
    }
    const absCtx = activeCard === 'absensi' ? await loadBackendAbsensi() : null;
    const mealCtx = activeCard === 'uang_makan' ? await loadBackendMeal() : null;
    if (paintSeq !== reportPaintSeq) return;

    const getComputedAbsensi = () => absCtx || absReportMemo.get(`${periodKey}|${entityFilter}|${query}`);
    const getComputedMeal = () => mealCtx || mealReportMemo.get(`${mealAnchor}|${entityFilter}|${query}`);
    const computed = absCtx?.computed || null;
    const absTotals = absCtx?.absTotals || {};
    const mealRep = mealCtx?.mealRep || null;
    const groupedMeal = mealCtx?.groupedMeal || null;

    const buildAbsRowHtml = (r, forPrint = false) => {
      const nameTd = forPrint ? 'l' : 'stf-sticky-name l';
      const nikTd = forPrint ? '' : 'stf-sticky-nik nowrap';
      const holCls = forPrint ? 'stf-print-hol' : 'stf-col-hol';
      const sunCls = forPrint ? 'stf-print-sun' : 'stf-col-sun';
      const days = r.days || [];
      let dayCells = '';
      for (let i = 0; i < days.length; i++) {
        const d = days[i];
        const disp = d.code === 'PERLU_PEMERIKSAAN_HR' ? '' : (d.code || '');
        const bgCls = d.isHoliday ? holCls : (d.isSunday ? sunCls : '');
        const codeCls = STAFF_CODE_CLASS_MAP[disp] || 'stf-code-muted';
        dayCells += `<td class="${bgCls} ${codeCls}" title="${esc(d.work_date)} · ${esc(disp || 'Belum diisi')}">${esc(disp || '-')}</td>`;
      }
      let totCells = '';
      for (let j = 0; j < totalCols.length; j++) {
        totCells += `<td class="num stf-tot-td">${r.counts[totalCols[j]] || 0}</td>`;
      }
      return `<tr><td class="${nameTd}"><b>${esc(r.employee_name)}</b></td><td class="${nikTd}"><code>${esc(r.employee_no)}</code></td>${dayCells}${totCells}</tr>`;
    };

    const buildAbsensiTableHtml = ({ forPrint = false } = {}) => {
      const absData = computed || getComputedAbsensi().computed;
      const totalsData = computed ? absTotals : getComputedAbsensi().absTotals;
      const cls = forPrint ? 'stf-print-table' : 'stf-matrix-table';
      const emptyAbsHtml = `<tr><td colspan="${2 + absData.window.dayMeta.length + totalCols.length}" class="empty">Tidak ada data staff.</td></tr>`;
      return `
        <table class="${cls}" data-no-filter="true">
          <thead>
            <tr>
              <th rowspan="2" class="${forPrint ? 'l' : 'stf-sticky-name l'}">Nama</th>
              <th rowspan="2" class="${forPrint ? '' : 'stf-sticky-nik'}">NIK</th>
              <th colspan="${absData.window.dayMeta.length}">Tanggal (${esc(formatDmyDash(absData.window.startDate))} s/d ${esc(formatDmyDash(absData.window.endDate))})</th>
              <th colspan="${totalCols.length}">Total</th>
            </tr>
            <tr>
              ${absData.window.dayMeta.map(m => `<th title="${esc(formatDmyDash(m.dateStr))} (${m.dayShort})" class="${m.isSunday ? (forPrint ? 'stf-print-sun' : 'stf-col-sun') : ''}">${m.dayNum}</th>`).join('')}
              ${totalCols.map(c => `<th class="stf-tot-th">${esc(c)}</th>`).join('')}
            </tr>
          </thead>
          ${forPrint
            ? `<tbody>${absData.summaries.length ? absData.summaries.map(r => buildAbsRowHtml(r, true)).join('') : emptyAbsHtml}</tbody>`
            : '<tbody id="ops-srep-abs-tbody"></tbody>'}
          ${absData.summaries.length ? `
            <tfoot>
              <tr>
                <th colspan="2" class="l">TOTAL</th>
                <th colspan="${absData.window.dayMeta.length}"></th>
                ${totalCols.map(c => `<th class="num">${totalsData[c] || 0}</th>`).join('')}
              </tr>
            </tfoot>
          ` : ''}
        </table>
      `;
    };

    const selectedMealDept = host.dataset.staffMealDept || 'ALL';
    const visibleMealDepts = groupedMeal
      ? (selectedMealDept === 'ALL'
          ? groupedMeal.departments
          : groupedMeal.departments.filter(d => d.department === selectedMealDept))
      : [];

    const buildMealRowHtml = (r, displayNo) => {
      const hasCustomRate = r.mealException?.mode === 'custom_amount';
      const customTip = hasCustomRate
        ? `${r.mealException.reason || r.mealException.note || 'Tarif khusus'}: Sen-Jum ${fmtIdr(r.mealException.weekdayAmount)} / Sabtu ${fmtIdr(r.mealException.saturdayAmount)}`
        : r.employee_name;
      const exBadge = hasCustomRate
        ? `<span class="badge warn" title="${esc(customTip)}">Khusus</span>`
        : '';
      return `
      <tr>
        <td>${displayNo}</td>
        <td class="l"><div class="stf-meal-name-wrap" title="${esc(customTip)}"><span class="stf-meal-name-text">${esc(r.employee_name)}</span>${exBadge}</div></td>
        <td class="nowrap"><code>${esc(r.employee_no)}</code></td>
        ${r.days.map(d => {
          const bgCls = d.isOffDay ? 'stf-col-sun' : '';
          const tapHint = d.check_in || d.check_out
            ? `<small>${esc((d.check_in || '--:--').slice(0, 5))}${d.check_out ? `–${esc(d.check_out.slice(0, 5))}` : ''}</small>`
            : '';
          const emHint = d.ekstraMealAmount > 0 ? `<small>+${d.ekstraMealAmount.toLocaleString('id-ID')}</small>` : '';
          const mainText = d.eligible
            ? `<span>${d.amount.toLocaleString('id-ID')}</span>${tapHint}${emHint}`
            : (d.check_in || d.check_out ? `<span>0</span>${tapHint}${emHint}` : `<span>${esc(d.attCode || '-')}</span>${emHint}`);
          const titleTip = `${d.reason}${d.ekstraMealAmount > 0 ? ` | Ekstra Meal OT (${d.overtimeHours}j): ${fmtIdr(d.ekstraMealAmount)}` : ''}`;
          return `<td class="${bgCls} ${d.eligible || d.ekstraMealAmount > 0 ? 'stf-meal-yes' : 'stf-meal-no'}" title="${esc(titleTip)}"><div class="stf-meal-day-cell">${mainText}</div></td>`;
        }).join('')}
        <td class="num"><b>${r.totalEligibleDays}</b></td>
        <td class="num nowrap">${fmtIdr(r.totalAmount)}</td>
        <td class="num nowrap">${fmtIdr(r.totalEkstraMealAmount || 0)}</td>
        <td class="num nowrap"><b>${fmtIdr(r.totalCombinedAmount ?? r.totalAmount)}</b></td>
      </tr>`;
    };

    const buildMealTableHtml = ({
      deptObj = null,
      rows = mealRep?.rows || [],
      startNumber = 1
    } = {}) => {
      const mData = mealRep || getComputedMeal().mealRep;
      const dayCount = Math.max(1, mData.window.dayMeta.length);
      const dayColPct = (44 / dayCount).toFixed(4);
      const colgroupHtml = `
        <colgroup>
          <col style="width:3.5%">
          <col style="width:16%">
          <col style="width:8.5%">
          ${mData.window.dayMeta.map(() => `<col style="width:${dayColPct}%">`).join('')}
          <col style="width:6%">
          <col style="width:7.5%">
          <col style="width:7%">
          <col style="width:7.5%">
        </colgroup>
      `;
      const tbodyHtml = `<tbody>${rows.length ? rows.map((r, idx) => buildMealRowHtml(r, startNumber + idx)).join('') : `<tr><td colspan="${7 + mData.window.dayMeta.length}" class="empty">Tidak ada data staff.</td></tr>`}</tbody>`;
      const tfootHtml = deptObj ? `
        <tfoot>
          <tr>
            <th colspan="3" class="l">SUBTOTAL ${esc(deptObj.department)}</th>
            ${(deptObj.dailyTotals || []).map(dt => `<th>${dt.eligibleCount || 0}</th>`).join('')}
            <th class="num">${deptObj.totalEligibleDays || 0}</th>
            <th class="num nowrap">${fmtIdr(deptObj.totalAmount)}</th>
            <th class="num nowrap">${fmtIdr(deptObj.totalEkstraMealAmount || 0)}</th>
            <th class="num nowrap">${fmtIdr(deptObj.totalCombinedAmount ?? deptObj.totalAmount)}</th>
          </tr>
        </tfoot>
      ` : '';
      return `
        <table class="stf-meal-table" data-no-filter="true">
          ${colgroupHtml}
          <thead>
            <tr>
              <th>No</th>
              <th class="l">Nama</th>
              <th>NIK</th>
              ${mData.window.dayMeta.map(m => `
                <th class="${m.isSunday ? 'stf-col-sun' : ''}">
                  ${esc(m.dayShort)}<br><small>${String(m.dayNum).padStart(2, '0')}/${String(m.monthNum).padStart(2, '0')}</small>
                </th>
              `).join('')}
              <th class="num">Total Hari</th>
              <th class="num">Uang Makan</th>
              <th class="num">Ekstra Meal OT</th>
              <th class="num">Total Terima</th>
            </tr>
          </thead>
          ${tbodyHtml}
          ${tfootHtml}
        </table>
      `;
    };

    const buildMealPrintSheetHtml = async ({ deptObj = null } = {}) => {
      const mCtx = mealCtx || getComputedMeal();
      const {
        renderTwoSignatoriesHtml,
        buildStaffMealDeptPrintBlockHtml,
        buildStaffMealGlobalPrintSheetHtml
      } = await loadDriverReportsModule();
      const companyLabel = deptObj
        ? (deptObj.isReholz || entityFilter === 'REHOLZ' ? 'PT. RADIN MITRA LESTARI' : 'PT. MITRA BINAMANDIRI MAKMUR')
        : (entityFilter === 'REHOLZ' ? 'PT. RADIN MITRA LESTARI' : 'PT. MITRA BINAMANDIRI MAKMUR');
      if (!deptObj) {
        return buildStaffMealGlobalPrintSheetHtml({
          mealRep: mCtx.mealRep,
          groupedMeal: mCtx.groupedMeal,
          settings: state.settings,
          companyLabel
        });
      }
      const stfSig = state.settings.driver.signatories.staffReport || state.settings.driver.signatories.summary;
      const loc = state.settings.driver.reportLocationLabel || 'PASURUAN';
      return `
        <div class="stf-pdf-sheet pkwt-print-sheet stf-pdf-sheet-compact">
          <div class="drv-pdf-header">
            <div>${esc(companyLabel)}</div>
            <div>REPORT UANG MAKAN &amp; EKSTRA MEAL STAFF</div>
            <div class="drv-pdf-header-line"><span class="drv-pdf-header-lbl">PERIODE</span>: ${esc(mCtx.mealRep.window.label)}</div>
            <div class="drv-pdf-header-line"><span class="drv-pdf-header-lbl">DEPARTEMEN</span>: ${esc(deptObj.department)}</div>
          </div>
          ${buildStaffMealDeptPrintBlockHtml(deptObj, mCtx.mealRep.window.dayMeta, { showDeptHeader: false })}
          ${renderTwoSignatoriesHtml(stfSig, loc, mCtx.mealRep.window.endDate)}
        </div>
      `;
    };

    currentReportCtx = {
      activeCard,
      periodKey,
      totalCols,
      computed,
      mealRep,
      groupedMeal,
      visibleMealDepts,
      getComputedAbsensi,
      getComputedMeal,
      buildAbsensiTableHtml,
      buildMealPrintSheetHtml
    };

    host.querySelectorAll('[data-staff-card]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.staffCard === activeCard);
    });
    const absMeta = host.querySelector('#ops-srep-meta-abs');
    if (absMeta) absMeta.textContent = `Periode ${formatDmyDash(absWin.startDate)} s/d ${formatDmyDash(absWin.endDate)}`;
    const mealMeta = host.querySelector('#ops-srep-meta-meal');
    if (mealMeta) {
      mealMeta.textContent = mealWin.label;
    }

    const printSlot = host.querySelector('#ops-srep-print-slot');
    if (printSlot) {
      printSlot.innerHTML = activeCard === 'absensi'
        ? '<button type="button" class="btn btn-secondary" id="ops-srep-print">Cetak / PDF</button>'
        : `<button type="button" class="btn btn-secondary" id="ops-srep-print-dept">Print Per Departemen</button>
           <button type="button" class="btn btn-secondary" id="ops-srep-print-global">Print Global</button>`;
    }

    const deptCardsHtml = activeCard === 'uang_makan'
      ? (visibleMealDepts.length
          ? visibleMealDepts.map(dept => `
              <div class="card ops-card stf-meal-dept-card" data-meal-dept="${esc(dept.department)}">
                <div class="drv-upah-toolbar" style="margin-bottom:8px">
                  <div>
                    <h3>${esc(dept.department)}</h3>
                  </div>
                  <div class="ops-actions">
                    <button type="button" class="btn btn-sm btn-secondary ops-meal-print-one-dept" data-dept="${esc(dept.department)}">Print Dept Ini</button>
                  </div>
                </div>
                <div class="table-wrap">
                  ${buildMealTableHtml({ deptObj: dept, rows: dept.rows, startNumber: 1 })}
                </div>
              </div>
            `).join('')
          : `<div class="card ops-card"><p class="ops-empty-hint">Tidak ada data staff pada departemen yang dipilih.</p></div>`)
      : '';

    const resultsHost = host.querySelector('#ops-srep-results');
    if (resultsHost) {
      resultsHost.innerHTML = activeCard === 'absensi' ? `
        <div class="card ops-card">
          <div class="drv-upah-toolbar">
            <div>
              <h3>1. Report Absensi Staff — ${esc(formatDmyDash(absWin.startDate))} s/d ${esc(formatDmyDash(absWin.endDate))}</h3>
              <div class="stf-legend-row">${legendHtml}</div>
            </div>
            <div class="ops-actions">
              <div class="ops-period-stepper">
                <button type="button" class="btn btn-sm btn-secondary" id="ops-srep-period-prev">&lt; Prev</button>
                <input id="ops-srep-period" type="month" class="input" value="${esc(periodKey)}" aria-label="Pilih periode payroll absensi staff">
                <button type="button" class="btn btn-sm btn-secondary" id="ops-srep-period-next">Next &gt;</button>
              </div>
            </div>
          </div>
          <div class="table-wrap stf-matrix-wrap">
            ${buildAbsensiTableHtml({ forPrint: false })}
          </div>
        </div>
      ` : `
        <div class="card ops-card">
          <div class="drv-upah-toolbar">
            <div>
              <h3>2. Report Uang Makan Staff (Per Departemen) — ${esc(mealRep.window.label)}</h3>
            </div>
            <div class="ops-actions">
              <select id="ops-meal-dept-filter" class="input" aria-label="Filter departemen uang makan">
                <option value="ALL" ${selectedMealDept === 'ALL' ? 'selected' : ''}>Semua Departemen (${groupedMeal.departments.length})</option>
                ${groupedMeal.departments.map(d => `<option value="${esc(d.department)}" ${selectedMealDept === d.department ? 'selected' : ''}>${esc(d.department)} (${d.rows.length})</option>`).join('')}
              </select>
              <div class="ops-period-stepper">
                <button type="button" class="btn btn-sm btn-secondary" id="ops-meal-prev">&lt; Prev</button>
                <input id="ops-meal-anchor" type="date" class="input" value="${esc(mealRep.window.startDate)}" aria-label="Pilih tanggal minggu uang makan">
                <button type="button" class="btn btn-sm btn-secondary" id="ops-meal-next">Next &gt;</button>
              </div>
            </div>
          </div>

          <div class="kpi-grid ops-kpi-4" style="margin-top:12px">
            <div class="card kpi-card"><div class="kpi-label">Karyawan Staff</div><div class="kpi-val">${mealRep.rows.length}</div></div>
            <div class="card kpi-card"><div class="kpi-label">Total Uang Makan Reguler</div><div class="kpi-val">${fmtIdr(mealRep.grandTotalAmount)}</div></div>
            <div class="card kpi-card"><div class="kpi-label">Total Ekstra Meal OT</div><div class="kpi-val">${fmtIdr(mealRep.grandTotalEkstraMealAmount || 0)}</div></div>
            <div class="card kpi-card"><div class="kpi-label">Grand Total Terima</div><div class="kpi-val">${fmtIdr(mealRep.grandTotalCombinedAmount ?? mealRep.grandTotalAmount)}</div></div>
          </div>
        </div>
        ${deptCardsHtml}
      `;

      if (activeCard === 'absensi') {
        renderChunkedRows(
          resultsHost.querySelector('#ops-srep-abs-tbody'),
          computed.summaries,
          r => buildAbsRowHtml(r, false),
          {
            initialCount: 20,
            chunkSize: 25,
            emptyHtml: `<tr><td colspan="${2 + computed.window.dayMeta.length + totalCols.length}" class="empty">Tidak ada data staff.</td></tr>`
          }
        );
      }

      resultsHost.querySelector('#ops-srep-period')?.addEventListener('change', e => {
        host.dataset.staffRepPeriod = e.target.value || getStaffPayrollPeriodKeyForDate(todayIso, state.settings);
        paintStaffReportResults();
      });
      resultsHost.querySelector('#ops-srep-period-prev')?.addEventListener('click', () => {
        host.dataset.staffRepPeriod = shiftMonthKey(periodKey, -1);
        paintStaffReportResults();
      });
      resultsHost.querySelector('#ops-srep-period-next')?.addEventListener('click', () => {
        host.dataset.staffRepPeriod = shiftMonthKey(periodKey, 1);
        paintStaffReportResults();
      });
      resultsHost.querySelector('#ops-meal-dept-filter')?.addEventListener('change', e => {
        host.dataset.staffMealDept = e.target.value || 'ALL';
        paintStaffReportResults();
      });
      resultsHost.querySelector('#ops-meal-anchor')?.addEventListener('change', e => {
        if (e.target.value) {
          host.dataset.staffMealAnchor = e.target.value;
          paintStaffReportResults();
        }
      });
      resultsHost.querySelector('#ops-meal-prev')?.addEventListener('click', () => {
        host.dataset.staffMealAnchor = shiftIsoDate(mealRep.window.startDate, -7);
        paintStaffReportResults();
      });
      resultsHost.querySelector('#ops-meal-next')?.addEventListener('click', () => {
        host.dataset.staffMealAnchor = shiftIsoDate(mealRep.window.startDate, 7);
        paintStaffReportResults();
      });
    }
  };

  await paintStaffReportResults();

  host.querySelectorAll('[data-staff-card]').forEach(btn => {
    btn.addEventListener('click', () => {
      host.dataset.staffRepCard = btn.dataset.staffCard;
      paintStaffReportResults();
    });
  });

  host.querySelector('#ops-srep-entity')?.addEventListener('change', e => {
    host.dataset.staffRepEntity = e.target.value || 'ALL';
    paintStaffReportResults();
  });

  let repSearchTimer = null;
  host.querySelector('#ops-srep-search')?.addEventListener('input', e => {
    host.dataset.staffRepQuery = e.target.value || '';
    clearTimeout(repSearchTimer);
    repSearchTimer = setTimeout(() => paintStaffReportResults(), 140);
  });

  host.querySelector('#ops-srep-xlsx')?.addEventListener('click', async () => {
    if (!currentReportCtx) return;
    const { activeCard, periodKey, totalCols, computed, mealRep, groupedMeal } = currentReportCtx;
    if (activeCard === 'absensi') {
      const aoa = [
        ['Nama', 'NIK', ...computed.window.dayMeta.map(m => `${String(m.dayNum).padStart(2, '0')}/${String(m.monthNum).padStart(2, '0')}`), ...totalCols],
        ...computed.summaries.map(r => [
          r.employee_name,
          r.employee_no,
          ...r.days.map(d => (d.code === 'PERLU_PEMERIKSAAN_HR' ? '' : (d.code || ''))),
          ...totalCols.map(c => r.counts[c] || 0)
        ])
      ];
      await exportSheetXlsx(`Report_Absensi_Staff_${periodKey}.xlsx`, 'Report Absensi', aoa);
    } else {
      const XLSX = await loadXlsx();
      const wb = XLSX.utils.book_new();
      const deptDayHdr = mealRep.window.dayMeta.map(m => `${m.dayShort} ${String(m.dayNum).padStart(2, '0')}/${String(m.monthNum).padStart(2, '0')}`);
      const perDeptAoa = [
        ['Departemen', 'No', 'Nama', 'NIK', ...deptDayHdr, 'Total Hari', 'Uang Makan (Rp)', 'Ekstra Meal OT (Rp)', 'Total Diterima (Rp)']
      ];
      for (const dept of groupedMeal.departments) {
        dept.rows.forEach((r, i) => {
          perDeptAoa.push([
            dept.department,
            i + 1,
            r.employee_name,
            r.employee_no,
            ...r.days.map(d => (d.amount || 0) + (d.ekstraMealAmount || 0)),
            r.totalEligibleDays,
            r.totalAmount,
            r.totalEkstraMealAmount || 0,
            r.totalCombinedAmount ?? r.totalAmount
          ]);
        });
        perDeptAoa.push([
          `SUBTOTAL ${dept.department}`,
          '',
          `${dept.rows.length} staff`,
          '',
          ...dept.dailyTotals.map(dt => dt.totalCombinedAmount || 0),
          dept.totalEligibleDays,
          dept.totalAmount,
          dept.totalEkstraMealAmount || 0,
          dept.totalCombinedAmount || 0
        ]);
      }
      const wsDept = XLSX.utils.aoa_to_sheet(perDeptAoa);
      XLSX.utils.book_append_sheet(wb, wsDept, 'Per Departemen');

      const rekapAoa = [
        ['Departemen', 'Jumlah Staff', 'Total Hari Layak', 'Uang Makan Reguler (Rp)', 'Ekstra Meal OT (Rp)', 'Total Diterima (Rp)'],
        ...groupedMeal.departments.map(d => [
          d.department,
          d.rows.length,
          d.totalEligibleDays,
          d.totalAmount,
          d.totalEkstraMealAmount || 0,
          d.totalCombinedAmount || 0
        ]),
        [
          'GRAND TOTAL',
          mealRep.rows.length,
          mealRep.grandTotalEligibleDays,
          mealRep.grandTotalAmount,
          mealRep.grandTotalEkstraMealAmount || 0,
          mealRep.grandTotalCombinedAmount ?? mealRep.grandTotalAmount
        ]
      ];
      const wsRekap = XLSX.utils.aoa_to_sheet(rekapAoa);
      XLSX.utils.book_append_sheet(wb, wsRekap, 'Rekap Departemen');
      XLSX.writeFile(wb, `Report_Uang_Makan_${mealRep.window.startDate}_${mealRep.window.endDate}.xlsx`);
    }
  });

  host.querySelector('#ops-srep-print-slot')?.addEventListener('click', async event => {
    if (!currentReportCtx) return;
    const { periodKey, computed, mealRep, visibleMealDepts, buildAbsensiTableHtml, buildMealPrintSheetHtml } = currentReportCtx;
    if (event.target.closest('#ops-srep-print')) {
      const { openDomPrintPreview, renderTwoSignatoriesHtml } = await loadDriverReportsModule();
      const stfSig = state.settings.driver.signatories.staffReport || state.settings.driver.signatories.summary;
      const loc = state.settings.driver.reportLocationLabel || 'PASURUAN';
      const sheetHtml = `
        <div class="stf-pdf-sheet pkwt-print-sheet">
          <div class="drv-pdf-header">
            <div>PT. MITRA BINAMANDIRI MAKMUR</div>
            <div>REPORT ABSENSI STAFF</div>
            <div class="drv-pdf-header-line"><span class="drv-pdf-header-lbl">PERIODE</span>: ${esc(formatDmyDash(computed.window.startDate))} s/d ${esc(formatDmyDash(computed.window.endDate))}</div>
          </div>
          ${buildAbsensiTableHtml({ forPrint: true })}
          <div class="stf-print-legend">${legendHtml}</div>
          ${renderTwoSignatoriesHtml(stfSig, loc, formatDmyDash(computed.window.endDate))}
        </div>
      `;
      openDomPrintPreview({
        title: `Report Absensi Staff — ${periodKey}`,
        pagesHtml: sheetHtml,
        landscape: true
      });
    } else if (event.target.closest('#ops-srep-print-dept')) {
      if (!visibleMealDepts.length) {
        showInlineBanner(host, 'Tidak ada data departemen untuk dicetak.', 'warn');
        return;
      }
      const { openDomPrintPreview } = await loadDriverReportsModule();
      const pagesHtml = (await Promise.all(visibleMealDepts.map(dept => buildMealPrintSheetHtml({ deptObj: dept })))).join('');
      openDomPrintPreview({
        title: `Report Uang Makan Per Departemen — ${formatDmyDash(mealRep.window.startDate)} s/d ${formatDmyDash(mealRep.window.endDate)}`,
        pagesHtml,
        landscape: true
      });
    } else if (event.target.closest('#ops-srep-print-global')) {
      const { openDomPrintPreview } = await loadDriverReportsModule();
      openDomPrintPreview({
        title: `Report Uang Makan Staff (Global) — ${formatDmyDash(mealRep.window.startDate)} s/d ${formatDmyDash(mealRep.window.endDate)}`,
        pagesHtml: await buildMealPrintSheetHtml({ deptObj: null }),
        landscape: true
      });
    }
  });

  host.querySelector('#ops-srep-results')?.addEventListener('click', async event => {
    const deptBtn = event.target.closest('.ops-meal-print-one-dept');
    if (!deptBtn || !currentReportCtx) return;
    const { mealRep, groupedMeal, buildMealPrintSheetHtml } = currentReportCtx;
    const deptName = deptBtn.dataset.dept;
    const deptObj = groupedMeal.departments.find(d => d.department === deptName);
    if (!deptObj) return;
    const { openDomPrintPreview } = await loadDriverReportsModule();
    openDomPrintPreview({
      title: `Report Uang Makan ${deptObj.department} — ${formatDmyDash(mealRep.window.startDate)} s/d ${formatDmyDash(mealRep.window.endDate)}`,
      pagesHtml: await buildMealPrintSheetHtml({ deptObj }),
      landscape: true
    });
  });
}

// ============================================================================
// 5. DRIVERS: MANUAL SCHEDULE, ATTENDANCE RECONCILIATION & REPORTS
// ============================================================================
export async function renderDriverScheduleView(host, ctx) {
  const [state, { getEligibleDrivers, normalizeScheduleActivities, validateDriverSchedules }, { SEED_DRIVERS }] = await Promise.all([
    loadOpsState(ctx, false, { domain: 'driver' }),
    loadDriverLogicModule(),
    loadOpsSeedModule()
  ]);
  const allEmployees = getAllKnownEmployees(ctx);
  const eligibleDrivers = getEligibleDrivers(allEmployees, state.settings);
  const driverList = eligibleDrivers.length ? eligibleDrivers : getEligibleDrivers(SEED_DRIVERS, state.settings);
  const validation = validateDriverSchedules(state.driverSchedules, allEmployees, state.settings);
  const drvCfg = state.settings.driver;

  document.getElementById('ops-ds-modal')?.remove();

  host.innerHTML = `
    <div class="ops-stack">
      ${validation.conflicts.length || validation.nikWarnings.length ? `
        <div class="ops-flash-banner ops-flash-warn" role="alert">
          <b>Peringatan Validasi:</b> ${validation.conflicts.length} konflik jam bentrok, ${validation.nikWarnings.length} catatan NIK.
          ${validation.conflicts.map(c => `<div>• ${esc(c.message)}</div>`).join('')}
          ${validation.nikWarnings.map(w => `<div>• ${esc(w.message)}</div>`).join('')}
        </div>
      ` : ''}

      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Daftar Jadwal Manual Driver (${state.driverSchedules.length})</h2>
          </div>
          <div class="ops-actions">
            <button type="button" class="btn btn-primary" id="ops-ds-open-modal">+ Tambah Jadwal</button>
          </div>
        </div>

        <div class="table-wrap" style="margin-top:12px">
          <table>
            <thead>
              <tr><th>Tanggal</th><th>Driver</th><th>Departemen</th><th>Rincian Kegiatan &amp; Estimasi Jam</th><th>Aksi</th></tr>
            </thead>
            <tbody id="ops-ds-tbody"></tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  renderChunkedRows(
    host.querySelector('#ops-ds-tbody'),
    state.driverSchedules,
    s => {
      const acts = normalizeScheduleActivities(s);
      const actsHtml = acts.map(a => `
        <div class="drv-act-pill-line">
          <code>${esc(a.start_time)} – ${a.is_until_home ? 'Pulang' : esc(a.end_time)}</code>
          <span>${esc(a.activity || '-')}</span>
        </div>
      `).join('');
      return `
        <tr>
          <td data-sort-value="${esc(s.work_date || '')}"><b>${esc(formatDmyDash(s.work_date))}</b></td>
          <td><b>${esc(s.driver_name)}</b><br><small><code>${esc(s.employee_no)}</code></small></td>
          <td><span class="pill">${esc(String(s.section || 'Support').toUpperCase())}</span></td>
          <td>${actsHtml}</td>
          <td>
            <div class="ops-actions">
              <button type="button" class="btn btn-sm btn-secondary ops-ds-add-dept" data-date="${esc(s.work_date)}" data-nik="${esc(s.employee_no)}">+ Dept Lain</button>
              <button type="button" class="btn btn-sm btn-secondary ops-ds-del" data-id="${esc(s.id)}">Hapus</button>
            </div>
          </td>
        </tr>
      `;
    },
    {
      initialCount: 25,
      chunkSize: 35,
      emptyHtml: '<tr><td colspan="5" class="empty">Belum ada jadwal driver tersimpan.</td></tr>'
    }
  );

  const buildTime24Html = (prefix, label, val = '') => {
    const parts = String(val || '').match(/^(\d{1,2}):(\d{2})$/);
    const hh = parts ? parts[1].padStart(2, '0') : '';
    const mm = parts ? parts[2].padStart(2, '0') : '';
    return `
      <div class="ops-time24-group" role="group" aria-label="${esc(label)} (24 Jam)">
        <input type="text" inputmode="numeric" maxlength="2" class="input ops-time24-hh ${prefix}-hh" value="${esc(hh)}" placeholder="JJ" aria-label="${esc(label)} Jam (00-23)">
        <span class="ops-time24-sep">:</span>
        <input type="text" inputmode="numeric" maxlength="2" class="input ops-time24-mm ${prefix}-mm" value="${esc(mm)}" placeholder="MM" aria-label="${esc(label)} Menit (00-59)">
      </div>
    `;
  };

  const readTime24Value = (rowEl, prefix) => {
    const hhRaw = String(rowEl?.querySelector(`.${prefix}-hh`)?.value || '').replace(/\D/g, '');
    const mmRaw = String(rowEl?.querySelector(`.${prefix}-mm`)?.value || '').replace(/\D/g, '');
    if (!hhRaw && !mmRaw) return '';
    if (!hhRaw) return '';
    const hhNum = Math.min(23, Math.max(0, Number(hhRaw)));
    const mmNum = mmRaw === '' ? 0 : Math.min(59, Math.max(0, Number(mmRaw)));
    return `${String(hhNum).padStart(2, '0')}:${String(mmNum).padStart(2, '0')}`;
  };

  const openDriverScheduleModal = ({ preDate = getLocalTodayIso(), preDriver = '', preSection = '' } = {}) => {
    document.getElementById('ops-ds-modal')?.remove();
    const chosenDriver = preDriver || driverList[0]?.employee_no || '';
    const chosenSection = preSection || drvCfg.sections[0] || 'Support';

    const buildActivityRowHtml = idx => `
      <div class="drv-act-row drv-act-modal-row">
        <label class="ops-field drv-act-desc-wrap"><span>Kegiatan #${idx + 1}</span><input type="text" class="input drv-act-desc" placeholder="Contoh: Mengantar Direksi"></label>
        <div class="ops-field"><span>Jam Mulai (24J)</span>${buildTime24Html('drv-act-start', `Jam Mulai Kegiatan ${idx + 1}`)}</div>
        <div class="ops-field"><span>Jam Selesai (24J)</span>${buildTime24Html('drv-act-end', `Jam Selesai Kegiatan ${idx + 1}`)}</div>
        <label class="ops-check drv-act-home-wrap"><input type="checkbox" class="drv-act-home"> <span>s/d Selesai / Pulang</span></label>
        <button type="button" class="btn btn-sm btn-secondary drv-act-del" title="Hapus kegiatan">Hapus</button>
      </div>
    `;

    const modal = document.createElement('div');
    modal.id = 'ops-ds-modal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <section class="employee-modal-card ops-modal-wide" role="dialog" aria-modal="true" aria-labelledby="ops-ds-modal-title">
        <div class="employee-modal-head">
          <div>
            <small>DRIVERS · SCHEDULE INPUT (24 JAM)</small>
            <h2 id="ops-ds-modal-title">Tambah Jadwal Driver</h2>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-ds-modal-close" aria-label="Tutup">×</button>
        </div>

        <div class="ops-form-grid">
          <label class="ops-field"><span>Tanggal</span><input id="ops-ds-date" type="date" class="input" value="${esc(preDate)}"></label>
          <label class="ops-field"><span>Driver</span>
            <select id="ops-ds-driver" class="input">
              ${driverList.map(d => `<option value="${esc(d.employee_no)}" ${d.employee_no === chosenDriver ? 'selected' : ''}>${esc(d.full_name)} (${esc(d.employee_no)})</option>`).join('')}
            </select>
          </label>
          <label class="ops-field"><span>Departemen</span>
            <select id="ops-ds-section" class="input">
              ${drvCfg.sections.map(sec => `<option value="${esc(sec)}" ${sec === chosenSection ? 'selected' : ''}>${esc(sec.toUpperCase())}</option>`).join('')}
            </select>
          </label>
          <label class="ops-field"><span>No. Polisi / Catatan (Opsional)</span><input id="ops-ds-nopol" type="text" class="input" placeholder="Opsional"></label>
        </div>

        <div class="drv-activities-box">
          <div class="drv-activities-head">
            <b>Kegiatan &amp; Estimasi Jam — Format 24 Jam JJ:MM (5 baris awal)</b>
            <button type="button" class="btn btn-sm btn-secondary" id="ops-ds-add-act">+ Tambah Kegiatan</button>
          </div>
          <div id="ops-ds-act-list" class="drv-act-list ops-modal-scroll">
            ${[0, 1, 2, 3, 4].map(i => buildActivityRowHtml(i)).join('')}
          </div>
        </div>

        <div id="ops-ds-modal-err" class="form-error" role="alert" style="margin-top:10px"></div>

        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-secondary" id="ops-ds-modal-cancel">Batal</button>
          <button type="button" class="btn btn-primary" id="ops-ds-add">Simpan Jadwal</button>
        </div>
      </section>
    `;
    document.body.appendChild(modal);
    enhanceSearchableSelect(modal.querySelector('#ops-ds-driver'), { placeholder: 'Cari NIK / nama driver…' });

    const closeModal = () => {
      document.removeEventListener('keydown', onEsc);
      modal.remove();
    };
    const onEsc = e => {
      if (e.key === 'Escape') closeModal();
    };
    document.addEventListener('keydown', onEsc);
    modal.addEventListener('click', e => {
      if (e.target === modal) closeModal();
    });
    modal.querySelector('#ops-ds-modal-close')?.addEventListener('click', closeModal);
    modal.querySelector('#ops-ds-modal-cancel')?.addEventListener('click', closeModal);

    const actList = modal.querySelector('#ops-ds-act-list');
    const errBox = modal.querySelector('#ops-ds-modal-err');

    // Delegated ultra-lightweight listeners for all activity rows (2-part 24h inputs + checkbox + delete)
    actList?.addEventListener('input', e => {
      const inp = e.target;
      if (!inp.matches('.ops-time24-hh, .ops-time24-mm')) return;
      const digits = inp.value.replace(/\D/g, '').slice(0, 2);
      inp.value = digits;
      if (digits.length === 2) {
        const isHour = inp.classList.contains('ops-time24-hh');
        const maxVal = isHour ? 23 : 59;
        const clamped = Math.min(maxVal, Math.max(0, Number(digits)));
        inp.value = String(clamped).padStart(2, '0');
        if (isHour) {
          const mmInp = inp.closest('.ops-time24-group')?.querySelector('.ops-time24-mm');
          if (mmInp && !mmInp.disabled) {
            mmInp.focus();
            mmInp.select();
          }
        }
      }
    });

    actList?.addEventListener('keydown', e => {
      const inp = e.target;
      if (!inp.matches('.ops-time24-hh, .ops-time24-mm')) return;
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        const isHour = inp.classList.contains('ops-time24-hh');
        const mod = isHour ? 24 : 60;
        const cur = inp.value === '' ? (e.key === 'ArrowUp' ? 0 : mod - 1) : Number(inp.value);
        const next = (cur + (e.key === 'ArrowUp' ? 1 : -1) + mod) % mod;
        inp.value = String(next).padStart(2, '0');
      } else if (e.key === ':' && inp.classList.contains('ops-time24-hh')) {
        e.preventDefault();
        if (inp.value) inp.value = String(Math.min(23, Math.max(0, Number(inp.value)))).padStart(2, '0');
        const mmInp = inp.closest('.ops-time24-group')?.querySelector('.ops-time24-mm');
        if (mmInp && !mmInp.disabled) {
          mmInp.focus();
          mmInp.select();
        }
      }
    });

    actList?.addEventListener('focusout', e => {
      const inp = e.target;
      if (!inp.matches('.ops-time24-hh, .ops-time24-mm')) return;
      const digits = inp.value.replace(/\D/g, '');
      const isHour = inp.classList.contains('ops-time24-hh');
      if (digits !== '') {
        const clamped = Math.min(isHour ? 23 : 59, Math.max(0, Number(digits)));
        inp.value = String(clamped).padStart(2, '0');
      }
      if (isHour && digits !== '') {
        const mmInp = inp.closest('.ops-time24-group')?.querySelector('.ops-time24-mm');
        if (mmInp && mmInp.value === '' && !mmInp.disabled) {
          mmInp.value = '00';
        }
      }
    });

    actList?.addEventListener('change', e => {
      const chk = e.target.closest('.drv-act-home');
      if (!chk) return;
      const rowEl = chk.closest('.drv-act-row');
      const endHh = rowEl?.querySelector('.drv-act-end-hh');
      const endMm = rowEl?.querySelector('.drv-act-end-mm');
      [endHh, endMm].forEach(el => {
        if (!el) return;
        el.disabled = chk.checked;
        if (chk.checked) el.value = '';
      });
    });

    actList?.addEventListener('click', e => {
      const delBtn = e.target.closest('.drv-act-del');
      if (!delBtn) return;
      const rowEl = delBtn.closest('.drv-act-row');
      if (!rowEl) return;
      if (actList.querySelectorAll('.drv-act-row').length > 1) {
        rowEl.remove();
      } else {
        rowEl.querySelector('.drv-act-desc').value = '';
        rowEl.querySelectorAll('.ops-time24-hh, .ops-time24-mm').forEach(el => {
          el.value = '';
          el.disabled = false;
        });
        const chk = rowEl.querySelector('.drv-act-home');
        if (chk) chk.checked = false;
      }
    });

    modal.querySelector('#ops-ds-add-act')?.addEventListener('click', () => {
      const nextIdx = actList.querySelectorAll('.drv-act-row').length;
      const tmp = document.createElement('div');
      tmp.innerHTML = buildActivityRowHtml(nextIdx);
      const row = tmp.firstElementChild;
      if (row) actList.appendChild(row);
    });

    modal.querySelector('#ops-ds-add')?.addEventListener('click', async () => {
      errBox.textContent = '';
      const work_date = modal.querySelector('#ops-ds-date')?.value;
      const employee_no = modal.querySelector('#ops-ds-driver')?.value;
      const section = modal.querySelector('#ops-ds-section')?.value || 'Support';
      const notes = modal.querySelector('#ops-ds-nopol')?.value?.trim() || '';
      if (!work_date || !employee_no) {
        errBox.textContent = 'Tanggal dan Driver wajib diisi.';
        return;
      }

      const rawRows = [...actList.querySelectorAll('.drv-act-row')].map((r, idx) => ({
        idx: idx + 1,
        activity: r.querySelector('.drv-act-desc')?.value?.trim() || '',
        start_time: readTime24Value(r, 'drv-act-start'),
        is_until_home: Boolean(r.querySelector('.drv-act-home')?.checked),
        end_time: readTime24Value(r, 'drv-act-end')
      })).filter(r => r.activity || r.start_time || r.end_time || r.is_until_home);

      if (!rawRows.length) {
        errBox.textContent = 'Isi minimal 1 baris kegiatan dan jam mulai.';
        return;
      }
      for (const r of rawRows) {
        if (!r.start_time) {
          errBox.textContent = `Kegiatan #${r.idx}: Jam Mulai (JJ:MM) wajib diisi.`;
          return;
        }
        if (!r.is_until_home && !r.end_time) {
          errBox.textContent = `Kegiatan #${r.idx}: isi Jam Selesai (JJ:MM) atau centang "s/d Selesai / Pulang".`;
          return;
        }
      }

      const activities = rawRows.map(r => ({
        start_time: r.start_time,
        end_time: r.is_until_home ? '' : r.end_time,
        is_until_home: r.is_until_home,
        activity: r.activity
      }));

      const emp = driverList.find(d => d.employee_no === employee_no);
      const firstStart = activities[0].start_time;
      const lastAct = activities[activities.length - 1];
      const lastEnd = lastAct.is_until_home ? '' : lastAct.end_time;

      const newRow = {
        id: `ds-${Date.now()}`,
        work_date,
        employee_no,
        driver_name: emp?.full_name || employee_no,
        section,
        start_time: firstStart,
        end_time: lastEnd,
        activities,
        destination: activities.map(a => a.activity).filter(Boolean).join(' + '),
        vehicle_no: '',
        notes
      };

      const nextCheck = validateDriverSchedules([...state.driverSchedules, newRow], allEmployees, state.settings);
      if (!nextCheck.valid) {
        errBox.textContent = nextCheck.conflicts[0]?.message || 'Jadwal bentrok pada jam yang sama.';
        return;
      }

      if (ctx.isDemoMode) {
        state.driverSchedules = [newRow, ...state.driverSchedules];
        saveDemoOpsState(state);
      } else {
        const { error } = await ctx.supabase.from('driver_daily_schedules').insert(newRow);
        if (error) {
          errBox.textContent = `Gagal menyimpan jadwal driver: ${formatAppError(error)}`;
          return;
        }
        state.driverSchedules = [newRow, ...state.driverSchedules];
        syncOpsStateCache(state, ctx);
      }
      closeModal();
      await renderDriverScheduleView(host, ctx);
      showInlineBanner(host, `Jadwal ${newRow.driver_name} (${newRow.section}, ${newRow.work_date}) berhasil disimpan.`, 'ok');
    });
  };

  host.querySelector('#ops-ds-open-modal')?.addEventListener('click', () => {
    openDriverScheduleModal({});
  });

  host.querySelector('#ops-ds-tbody')?.addEventListener('click', async event => {
    const addDeptBtn = event.target.closest('.ops-ds-add-dept');
    if (addDeptBtn) {
      openDriverScheduleModal({
        preDate: addDeptBtn.dataset.date || getLocalTodayIso(),
        preDriver: addDeptBtn.dataset.nik || '',
        preSection: 'Radin'
      });
      return;
    }
    const delBtn = event.target.closest('.ops-ds-del');
    if (delBtn) {
      const id = delBtn.dataset.id;
      if (ctx.isDemoMode) {
        state.driverSchedules = state.driverSchedules.filter(s => s.id !== id);
        saveDemoOpsState(state);
      } else {
        const { error } = await ctx.supabase.from('driver_daily_schedules').delete().eq('id', id);
        if (error) {
          showInlineBanner(host, `Gagal menghapus jadwal driver: ${formatAppError(error)}`, 'error');
          return;
        }
        state.driverSchedules = state.driverSchedules.filter(s => s.id !== id);
        syncOpsStateCache(state, ctx);
      }
      await renderDriverScheduleView(host, ctx);
      showInlineBanner(host, 'Jadwal driver dihapus.', 'ok');
    }
  });
}

export async function renderDriverManagementView(host, ctx) {
  const [state, { getEligibleDrivers, reconcileDriverSchedulesAndAttendance, computeDriverDayMetrics }] = await Promise.all([
    loadOpsState(ctx, false, { domain: 'driver' }),
    loadDriverLogicModule()
  ]);
  const allEmployees = getAllKnownEmployees(ctx);
  const eligibleDrivers = getEligibleDrivers(allEmployees, state.settings);
  const monthKey = host.dataset.drvRecMonth || getLocalCurrentMonthKey();
  const halfPeriod = host.dataset.drvRecHalf || getCurrentDriverHalfPeriod();
  const editingKey = host.dataset.drvEditKey || '';

  const rec = reconcileDriverSchedulesAndAttendance({
    monthKey,
    halfPeriod,
    drivers: eligibleDrivers,
    schedules: state.driverSchedules,
    rawEvents: state.rawEvents,
    reconciliations: state.driverReconciliations || [],
    calendarDays: state.calendarDays,
    settings: state.settings
  });

  const calMap = new Map((state.calendarDays || []).map(c => [c.cal_date, c]));
  const editingRow = editingKey ? rec.rows.find(r => r.key === editingKey) : null;

  const addOneDay = isoDate => {
    const dt = new Date(`${isoDate}T00:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() + 1);
    return dt.toISOString().slice(0, 10);
  };

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Cocokan Dengan Absensi &amp; Penanganan Case Abnormal Driver</h2>
          </div>
          <div class="ops-actions">
            <input type="month" id="ops-drv-rec-month" class="input" value="${esc(monthKey)}" aria-label="Pilih bulan rekonsiliasi driver">
            <select id="ops-drv-rec-half" class="input" aria-label="Pilih periode rekonsiliasi">
              <option value="P1" ${halfPeriod === 'P1' ? 'selected' : ''}>Periode 1 – 15</option>
              <option value="P2" ${halfPeriod === 'P2' ? 'selected' : ''}>Periode 16 – Akhir Bulan</option>
              <option value="FULL" ${halfPeriod === 'FULL' ? 'selected' : ''}>1 – Akhir Bulan (Penuh)</option>
            </select>
          </div>
        </div>
      </div>

      ${rec.anomalies.length ? `
        <div class="card ops-card drv-anomaly-card" role="alert">
          <div class="ops-head" style="margin-bottom:8px">
            <div>
              <h3 class="text-danger">Data Janggal Terdeteksi (${rec.anomalies.length}) — Segera Cek Sebelum Cetak Report</h3>
            </div>
          </div>
          <div class="drv-anomaly-list">
            ${rec.anomalies.map(a => `
              <div class="drv-anomaly-item">
                <div>
                  <span class="pill danger">${esc(a.anomalyType)}</span>
                  <b>${esc(a.driver_name)}</b> (${esc(formatDmyDash(a.work_date))}) · Tap: <code>${esc(a.punchIn || '-')}</code> s/d <code>${esc(a.punchOut || 'KOSONG')}</code>
                  <div class="ops-sub">${esc(a.anomalyMessage)}</div>
                </div>
                <button type="button" class="btn btn-sm btn-primary ops-drv-open-abnormal" data-key="${esc(a.key)}">Atur Case Abnormal</button>
              </div>
            `).join('')}
          </div>
        </div>
      ` : `
        <div class="ops-flash-banner ops-flash-ok">Semua data jadwal dan absensi driver pada periode <b>${esc(rec.window.headerLabel)}</b> telah bersih / terkonfirmasi tanpa anomali.</div>
      `}

      ${editingRow ? `
        <div class="card ops-card drv-abnormal-editor">
          <div class="ops-head">
            <div>
              <h3>Kalkulator &amp; Koreksi Case Abnormal — ${esc(editingRow.driver_name)} (${esc(formatDmyDash(editingRow.work_date))})</h3>
            </div>
            <button type="button" class="btn btn-sm btn-secondary" id="ops-abn-cancel">Tutup Editor</button>
          </div>
          <div class="ops-form-grid">
            <label class="ops-field"><span>Jam Masuk Aktual</span><input id="ops-abn-in" type="time" class="input" value="${esc(editingRow.effectiveIn || '06:30')}"></label>
            <label class="ops-field"><span>Tanggal Pulang Aktual</span><input id="ops-abn-out-date" type="date" class="input" value="${esc(editingRow.checkoutDate || editingRow.work_date)}"></label>
            <label class="ops-field"><span>Jam Pulang Aktual</span><input id="ops-abn-out" type="time" class="input" value="${esc(editingRow.effectiveOut || '02:00')}"></label>
            <div class="ops-field ops-field-end">
              <button type="button" class="btn btn-secondary" id="ops-abn-nextday" data-next="${esc(addOneDay(editingRow.work_date))}">Set Pulang Lewat Hari (+1)</button>
            </div>
            <label class="ops-field" style="grid-column:span 2"><span>Catatan / Alasan Case Abnormal</span><input id="ops-abn-note" type="text" class="input" value="${esc(editingRow.reconciliation?.notes || 'Lembur pengantaran luar kota lewat hari')}"></label>
          </div>
          <div id="ops-abn-preview" class="drv-abn-preview-box"></div>
          <div style="margin-top:12px;display:flex;justify-content:flex-end;gap:8px">
            <button type="button" class="btn btn-primary" id="ops-abn-save">Simpan &amp; Selesaikan Case Abnormal</button>
          </div>
        </div>
      ` : ''}

      <div class="card ops-card">
        <h3>Hasil Pencocokan Harian (${esc(rec.window.headerLabel)})</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Driver</th>
                <th>Jadwal Manual (Dept)</th>
                <th>Tap Absensi</th>
                <th>Jam Hitungan</th>
                <th class="num">Hadir</th>
                <th class="num">Lembur</th>
                <th class="num">Estimasi Upah</th>
                <th>Status</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody id="ops-drv-rec-tbody"></tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  renderChunkedRows(
    host.querySelector('#ops-drv-rec-tbody'),
    rec.rows,
    r => {
      const deptSummary = r.schedules.map(s => `${s.section} (${s.start_time || '-'}-${s.end_time || 'Pulang'})`).join(' + ') || '-';
      return `
        <tr>
          <td data-sort-value="${esc(r.work_date || '')}"><b>${esc(formatDmyDash(r.work_date))}</b><br><small>${esc(r.metrics.dayRule.dayLabel)}</small></td>
          <td><b>${esc(r.driver_name)}</b><br><small><code>${esc(r.employee_no)}</code></small></td>
          <td><small>${esc(deptSummary)}</small></td>
          <td><code>${esc(r.punchIn || '-')}</code> – <code>${esc(r.punchOut || '-')}</code></td>
          <td>
            <b>${esc(r.effectiveIn || '-')} – ${esc(r.effectiveOut || '-')}</b>
            ${r.isOvernight ? `<span class="pill gold">Lewat Hari (${esc(formatDmyDash(r.checkoutDate))})</span>` : ''}
          </td>
          <td class="num">${r.metrics.presentDays} hr<br><small>(${r.metrics.normalHours}j)</small></td>
          <td class="num"><b>${r.metrics.overtimeHours} j</b>${r.metrics.breakDeductionHours ? `<br><small>pot. ${r.metrics.breakDeductionHours}j</small>` : ''}</td>
          <td class="num"><b>${fmtIdr(r.metrics.normalPay + r.metrics.overtimePay)}</b></td>
          <td>
            ${r.anomalyType
              ? `<span class="pill danger">${esc(r.anomalyType)}</span>`
              : (r.isResolved ? '<span class="pill green">Abnormal Resolved</span>' : '<span class="pill green">Cocok</span>')}
          </td>
          <td><button type="button" class="btn btn-sm btn-secondary ops-drv-open-abnormal" data-key="${esc(r.key)}">${r.anomalyType ? 'Perbaiki' : 'Adjust'}</button></td>
        </tr>
      `;
    },
    {
      initialCount: 25,
      chunkSize: 35,
      emptyHtml: '<tr><td colspan="10" class="empty">Belum ada jadwal maupun data absensi driver pada periode ini.</td></tr>'
    }
  );

  host.querySelector('#ops-drv-rec-month')?.addEventListener('change', e => {
    host.dataset.drvRecMonth = e.target.value || getLocalCurrentMonthKey();
    delete host.dataset.drvEditKey;
    renderDriverManagementView(host, ctx);
  });
  host.querySelector('#ops-drv-rec-half')?.addEventListener('change', e => {
    host.dataset.drvRecHalf = e.target.value || getCurrentDriverHalfPeriod();
    delete host.dataset.drvEditKey;
    renderDriverManagementView(host, ctx);
  });
  const handleAbnormalOpen = event => {
    const btn = event.target.closest('.ops-drv-open-abnormal');
    if (!btn) return;
    host.dataset.drvEditKey = btn.dataset.key;
    renderDriverManagementView(host, ctx);
  };
  host.querySelector('.drv-anomaly-list')?.addEventListener('click', handleAbnormalOpen);
  host.querySelector('#ops-drv-rec-tbody')?.addEventListener('click', handleAbnormalOpen);
  host.querySelector('#ops-abn-cancel')?.addEventListener('click', () => {
    delete host.dataset.drvEditKey;
    renderDriverManagementView(host, ctx);
  });

  if (editingRow) {
    const inEl = host.querySelector('#ops-abn-in');
    const outDateEl = host.querySelector('#ops-abn-out-date');
    const outEl = host.querySelector('#ops-abn-out');
    const noteEl = host.querySelector('#ops-abn-note');
    const prevEl = host.querySelector('#ops-abn-preview');

    const updateAbnPreview = () => {
      const m = computeDriverDayMetrics({
        workDate: editingRow.work_date,
        startTime: inEl.value,
        endTime: outEl.value,
        checkoutDate: outDateEl.value,
        isOvernight: outDateEl.value > editingRow.work_date,
        calendarMap: calMap,
        settings: state.settings
      });
      prevEl.innerHTML = `
        <b>Simulasi Hitungan Otomatis:</b> Total Durasi <b>${(m.totalMinutes / 60).toFixed(2)} jam</b> &rarr;
        Hadir <b>${m.presentDays} hari (${m.normalHours}j)</b> = <b>${fmtIdr(m.normalPay)}</b> ·
        Lembur Bersih <b>${m.overtimeHours} jam</b>${m.breakDeductionHours ? ` (dikurangi istirahat ${m.breakDeductionHours}j)` : ''} = <b>${fmtIdr(m.overtimePay)}</b> ·
        Total = <b>${fmtIdr(m.normalPay + m.overtimePay)}</b>
      `;
    };

    updateAbnPreview();
    [inEl, outDateEl, outEl].forEach(el => el?.addEventListener('input', updateAbnPreview));

    host.querySelector('#ops-abn-nextday')?.addEventListener('click', btnEv => {
      outDateEl.value = btnEv.currentTarget.dataset.next;
      updateAbnPreview();
    });

    host.querySelector('#ops-abn-save')?.addEventListener('click', async () => {
      const row = {
        id: `drec-${compactNik(editingRow.employee_no)}-${editingRow.work_date}`,
        employee_no: editingRow.employee_no,
        driver_name: editingRow.driver_name,
        work_date: editingRow.work_date,
        checkout_date: outDateEl.value || editingRow.work_date,
        actual_check_in: inEl.value,
        actual_check_out: outEl.value,
        is_overnight: (outDateEl.value || editingRow.work_date) > editingRow.work_date,
        resolved: true,
        notes: noteEl.value?.trim() || 'Resolved HR',
        updated_at: new Date().toISOString()
      };

      const nextList = [...(state.driverReconciliations || [])];
      const idx = nextList.findIndex(x => compactNik(x.employee_no) === compactNik(row.employee_no) && x.work_date === row.work_date);
      if (idx >= 0) nextList[idx] = row;
      else nextList.push(row);
      state.driverReconciliations = nextList;

      if (ctx.isDemoMode) {
        saveDemoOpsState(state);
      } else {
        try {
          const { error } = await ctx.supabase.from('driver_attendance_reconciliations').upsert(row, { onConflict: 'employee_no,work_date' });
          if (error) throw error;
          syncOpsStateCache(state, ctx);
        } catch (err) {
          showInlineBanner(host, `Gagal menyimpan koreksi abnormal: ${formatAppError(err)}`, 'error');
          return;
        }
      }
      delete host.dataset.drvEditKey;
      await renderDriverManagementView(host, ctx);
      showInlineBanner(host, `Case abnormal ${row.driver_name} (${formatDmyDash(row.work_date)}) berhasil diselesaikan dan siap masuk ke Report.`, 'ok');
    });
  }
}

export async function renderDriverReportsView(host, ctx) {
  const { renderDriverReportsView: renderDriverReportsModule } = await loadDriverReportsModule();
  return renderDriverReportsModule(host, ctx, {
    loadOpsState: (reportCtx, forceFlag = false) => loadOpsState(reportCtx, forceFlag, { domain: 'driver' }),
    saveDemoOpsState,
    invalidateOpsStateCache,
    syncOpsStateCache,
    getAllKnownEmployees,
    showInlineBanner,
    exportSheetXlsx,
    OPS_SETTINGS_KEY,
    DRIVER_ADJUSTMENTS_KEY
  });
}

// ============================================================================
// 6. STATIONERY & ATK (BATCH INPUT, REPORT ATK 4-IN-1, PURCHASE PLAN SUGGESTION, MATERIAL MANAGEMENT)
// ============================================================================
export async function renderStationeryInputView(host, ctx) {
  const [state, {
    normalizeStationeryItems,
    normalizeStationeryOrders,
    flattenStationeryOrderLines,
    filterStationeryOrders,
    filterStationeryOrderLines,
    deleteStationeryOrderFromDataset,
    reversePostedOrderStockEffect,
    generateOrderBarangNumber,
    resolveCanonicalSloc,
    applyStationeryBatchTransactions
  }] = await Promise.all([
    loadOpsState(ctx, false, { domain: 'stationery' }),
    loadStationeryLogicModule()
  ]);
  const departments = state.stationeryDepartments?.length
    ? state.stationeryDepartments
    : buildFallbackStationeryDepts([], state.settings.stationery.canonicalSlocs);
  const items = normalizeStationeryItems(state.stationeryItems || []);
  const itemById = new Map(items.map(it => [it.id, it]));
  const todayIso = getLocalTodayIso();
  const isRootAdmin = Boolean(ctx?.profile?.isRootAdmin || isRootAdminAccount(ctx?.profile || {}));
  const activeCard = host.dataset.atkInputCard === 'lines' ? 'lines' : 'orders';
  let mvSearchQuery = host.dataset.atkMvSearch || '';
  let linesSearchQuery = host.dataset.atkLinesSearch || '';

  document.getElementById('ops-atk-modal')?.remove();
  document.getElementById('ops-atk-edit-modal')?.remove();
  document.getElementById('ops-atk-detail-modal')?.remove();

  const persistStockDrafts = async drafts => {
    const cleanList = Array.isArray(drafts) ? drafts : [];
    state.stationeryStockDrafts = cleanList;
    saveStoredStockDrafts(cleanList);
    if (ctx.isDemoMode || !ctx.supabase) {
      saveDemoOpsState(state);
      return;
    }
    await savePortalSettingsBatch(ctx.supabase, [
      { key: STATIONERY_STOCK_DRAFTS_KEY, value: cleanList }
    ]);
    syncOpsStateCache(state, ctx);
  };

  const allOrders = normalizeStationeryOrders({
    movements: state.stationeryMovements,
    drafts: state.stationeryStockDrafts,
    settings: state.settings
  });
  const orderByKey = new Map(allOrders.map(ord => [ord.key, ord]));
  const totalLineCount = allOrders.reduce((s, ord) => s + Number(ord.item_count || ord.lines?.length || 0), 0);
  const allOrderLines = activeCard === 'lines' ? flattenStationeryOrderLines(allOrders, state.settings) : null;

  const renderOrderRowHtml = ord => {
    const isDraft = ord.status === 'draft';
    const statusBadge = isDraft
      ? '<span class="pill gold">draft</span>'
      : '<span class="pill green">posted</span>';
    const editBtnHtml = isDraft
      ? `<button type="button" class="btn btn-sm btn-secondary ops-atk-order-edit" data-order-key="${esc(ord.key)}">Edit</button>`
      : '';
    const unpostBtnHtml = (!isDraft && isRootAdmin)
      ? `<button type="button" class="btn btn-sm btn-secondary ops-atk-order-unpost" data-order-key="${esc(ord.key)}">Unpost</button>`
      : '';
    const deleteBtnHtml = isDraft
      ? `<button type="button" class="btn btn-sm btn-danger ops-atk-order-delete" data-order-key="${esc(ord.key)}">Hapus</button>`
      : '';
    return `
      <tr data-order-key="${esc(ord.key)}" class="emp-row-clickable">
        <td class="nowrap"><code>${esc(ord.order_no)}</code></td>
        <td class="nowrap" data-sort-value="${esc(ord.tx_date || '')}">${esc(formatDmyDash(ord.tx_date))}</td>
        <td class="nowrap"><b>${esc(ord.department)}</b></td>
        <td class="num nowrap"><b>${ord.item_count}</b> item</td>
        <td class="c nowrap">${statusBadge}</td>
        <td class="nowrap">
          <div class="row-actions">
            ${editBtnHtml}
            ${unpostBtnHtml}
            <button type="button" class="btn btn-sm btn-secondary ops-atk-order-view" data-order-key="${esc(ord.key)}">Detail</button>
            ${deleteBtnHtml}
          </div>
        </td>
      </tr>
    `;
  };

  const renderLineRowHtml = ln => {
    const typePillCls = ln.tx_type === 'IN' ? 'teal' : (ln.tx_type === 'ADJUSTMENT' ? 'muted' : 'gold');
    const statusBadge = ln.status === 'draft'
      ? '<span class="pill gold">draft</span>'
      : '<span class="pill green">posted</span>';
    return `
      <tr data-order-key="${esc(ln.order_key)}" class="emp-row-clickable">
        <td class="nowrap">${esc(formatDmyDash(ln.tx_date))}</td>
        <td class="nowrap"><span class="pill ${typePillCls}">${esc(ln.type_label)}</span></td>
        <td class="nowrap"><b>${esc(ln.department)}</b></td>
        <td><b>${esc(ln.item_name)}</b></td>
        <td class="num nowrap"><b>${ln.qty}</b></td>
        <td class="c nowrap">${esc(ln.unit || '-')}</td>
        <td>${esc(ln.notes || '-')}</td>
        <td class="c nowrap">${statusBadge}</td>
      </tr>
    `;
  };

  const filteredOrders = activeCard === 'orders' ? filterStationeryOrders(allOrders, mvSearchQuery) : [];
  const filteredLines = activeCard === 'lines' ? filterStationeryOrderLines(allOrderLines, linesSearchQuery) : [];

  const activeBodyCardHtml = activeCard === 'orders'
    ? `
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h3>Order Barang (<span id="ops-atk-mv-count">${filteredOrders.length}</span>)</h3>
          </div>
          <div class="ops-actions">
            <input id="ops-atk-mv-search" type="search" class="input" value="${esc(mvSearchQuery)}" placeholder="Cari nomor order, tanggal, departemen, status, item..." aria-label="Cari order barang">
          </div>
        </div>
        <div class="table-wrap atk-grid-wrap" style="margin-top:12px">
          <table class="atk-grid-table">
            <thead>
              <tr>
                <th>Nomor Order Barang</th>
                <th>Tanggal</th>
                <th>Departemen</th>
                <th class="num">Jumlah Item</th>
                <th class="c">Status</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody id="ops-atk-mv-tbody"></tbody>
          </table>
        </div>
      </div>
    `
    : `
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h3>Rincian Barang (<span id="ops-atk-lines-count">${filteredLines.length}</span>)</h3>
          </div>
          <div class="ops-actions">
            <input id="ops-atk-lines-search" type="search" class="input" value="${esc(linesSearchQuery)}" placeholder="Cari tanggal, type, departemen, item, status..." aria-label="Cari rincian barang">
          </div>
        </div>
        <div class="table-wrap atk-grid-wrap" style="margin-top:12px">
          <table class="atk-grid-table">
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Type</th>
                <th>Departemen</th>
                <th>Item</th>
                <th class="num">Qty</th>
                <th class="c">Satuan</th>
                <th>Keterangan</th>
                <th class="c">Status</th>
              </tr>
            </thead>
            <tbody id="ops-atk-lines-tbody"></tbody>
          </table>
        </div>
      </div>
    `;

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Stock Movement Input</h2>
          </div>
          <div class="ops-actions">
            <button type="button" class="btn btn-primary" id="ops-atk-open-modal">+ Tambah Transaksi</button>
          </div>
        </div>
        <div class="drv-report-cards" role="tablist" aria-label="Pilih tampilan Stock Movement">
          <button type="button" class="drv-report-card ${activeCard === 'orders' ? 'is-active' : ''}" data-atk-input-card="orders" role="tab" aria-selected="${activeCard === 'orders'}">
            <div class="drv-report-card-title">1. Order Barang (${allOrders.length})</div>
          </button>
          <button type="button" class="drv-report-card ${activeCard === 'lines' ? 'is-active' : ''}" data-atk-input-card="lines" role="tab" aria-selected="${activeCard === 'lines'}">
            <div class="drv-report-card-title">2. Rincian Barang (${totalLineCount})</div>
          </button>
        </div>
      </div>

      ${activeBodyCardHtml}
    </div>
  `;

  host.querySelectorAll('[data-atk-input-card]').forEach(btn => {
    btn.addEventListener('click', () => {
      host.dataset.atkInputCard = btn.dataset.atkInputCard || 'orders';
      renderStationeryInputView(host, ctx);
    });
  });

  const mvTbody = host.querySelector('#ops-atk-mv-tbody');
  const mvCountEl = host.querySelector('#ops-atk-mv-count');
  const paintOrdersBody = list => renderChunkedRows(mvTbody, list, renderOrderRowHtml, {
    initialCount: 25,
    chunkSize: 35,
    emptyHtml: `<tr><td colspan="6" class="empty">${mvSearchQuery.trim() ? 'Tidak ada order yang cocok dengan pencarian.' : 'Belum ada Order Barang.'}</td></tr>`
  });
  if (mvTbody) paintOrdersBody(filteredOrders);

  let mvSearchTimer = null;
  host.querySelector('#ops-atk-mv-search')?.addEventListener('input', e => {
    mvSearchQuery = e.target.value || '';
    host.dataset.atkMvSearch = mvSearchQuery;
    clearTimeout(mvSearchTimer);
    mvSearchTimer = setTimeout(() => {
      const nextFiltered = filterStationeryOrders(allOrders, mvSearchQuery);
      paintOrdersBody(nextFiltered);
      if (mvCountEl) mvCountEl.textContent = String(nextFiltered.length);
    }, 120);
  });

  const linesTbody = host.querySelector('#ops-atk-lines-tbody');
  const linesCountEl = host.querySelector('#ops-atk-lines-count');
  const paintLinesBody = list => renderChunkedRows(linesTbody, list, renderLineRowHtml, {
    initialCount: 25,
    chunkSize: 35,
    emptyHtml: `<tr><td colspan="8" class="empty">${linesSearchQuery.trim() ? 'Tidak ada rincian barang yang cocok dengan pencarian.' : 'Belum ada rincian barang.'}</td></tr>`
  });
  if (linesTbody) paintLinesBody(filteredLines);

  let linesSearchTimer = null;
  host.querySelector('#ops-atk-lines-search')?.addEventListener('input', e => {
    linesSearchQuery = e.target.value || '';
    host.dataset.atkLinesSearch = linesSearchQuery;
    clearTimeout(linesSearchTimer);
    linesSearchTimer = setTimeout(() => {
      const nextLines = filterStationeryOrderLines(allOrderLines || [], linesSearchQuery);
      paintLinesBody(nextLines);
      if (linesCountEl) linesCountEl.textContent = String(nextLines.length);
    }, 120);
  });

  const openOrderDetailModal = ord => {
    if (!ord) return;
    document.getElementById('ops-atk-detail-modal')?.remove();
    const isDraft = ord.status === 'draft';
    const modal = document.createElement('div');
    modal.id = 'ops-atk-detail-modal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <section class="employee-modal-card ops-modal-wide" role="dialog" aria-modal="true" aria-labelledby="ops-atk-detail-title">
        <div class="employee-modal-head">
          <div>
            <small>${esc(ord.order_no)} · ${esc(formatDmyDash(ord.tx_date))} · ${esc(ord.department)}</small>
            <h2 id="ops-atk-detail-title">Detail Order Barang (${ord.item_count} item · ${esc(ord.status)})</h2>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-atk-detail-close" aria-label="Tutup">×</button>
        </div>
        <div class="table-wrap ops-modal-scroll" style="margin-top:10px">
          <table class="data-table">
            <thead>
              <tr>
                <th>No</th>
                <th>Kode</th>
                <th>Item</th>
                <th>Type</th>
                <th class="num">Qty</th>
                <th>Satuan</th>
                <th>Keterangan</th>
              </tr>
            </thead>
            <tbody>
              ${(ord.lines || []).map((l, idx) => {
                const txT = String(l.tx_type || ord.tx_type || 'OUT').toUpperCase();
                const typeLabel = txT === 'IN' ? 'Barang Masuk' : (txT === 'ADJUSTMENT' ? 'Penyesuaian' : 'Barang Keluar');
                return `<tr>
                  <td class="num">${idx + 1}</td>
                  <td><code>${esc(l.item_code || '-')}</code></td>
                  <td><b>${esc(l.item_name || '-')}</b></td>
                  <td>${esc(typeLabel)}</td>
                  <td class="num"><b>${Math.abs(Number(l.qty || 0))}</b></td>
                  <td>${esc(l.unit || '-')}</td>
                  <td>${esc(l.notes || '-')}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap">
          ${isDraft ? '<button type="button" class="btn btn-danger" id="ops-atk-detail-delete">Hapus</button>' : ''}
          ${isDraft ? `<button type="button" class="btn btn-primary" id="ops-atk-detail-edit">Edit Draft</button>` : ''}
          ${(!isDraft && isRootAdmin) ? `<button type="button" class="btn btn-secondary" id="ops-atk-detail-unpost">Unpost</button>` : ''}
          <button type="button" class="btn btn-secondary" id="ops-atk-detail-ok">Tutup</button>
        </div>
      </section>
    `;
    document.body.appendChild(modal);
    const closeDetail = () => {
      document.removeEventListener('keydown', onEscDetail);
      modal.remove();
    };
    const onEscDetail = e => { if (e.key === 'Escape') closeDetail(); };
    document.addEventListener('keydown', onEscDetail);
    modal.addEventListener('click', e => { if (e.target === modal) closeDetail(); });
    modal.querySelector('#ops-atk-detail-close')?.addEventListener('click', closeDetail);
    modal.querySelector('#ops-atk-detail-ok')?.addEventListener('click', closeDetail);
    modal.querySelector('#ops-atk-detail-delete')?.addEventListener('click', async () => {
      closeDetail();
      await triggerOrderDelete(ord);
    });
    modal.querySelector('#ops-atk-detail-edit')?.addEventListener('click', () => {
      closeDetail();
      openTransactionModal(ord);
    });
    modal.querySelector('#ops-atk-detail-unpost')?.addEventListener('click', async () => {
      closeDetail();
      await triggerOrderUnpost(ord);
    });
  };

  const triggerOrderDelete = async ord => {
    if (!ord || ord.status !== 'draft') return;
    const { openConfirmDialog } = await import('./admin-modals.js?v=20261124-hrga-workspace-22');
    const confirmed = await openConfirmDialog({
      title: `Hapus Order ${ord.order_no}`,
      message: `Hapus draft order ${ord.order_no} (${formatDmyDash(ord.tx_date)} · ${ord.department}, ${ord.item_count} item)? Tindakan ini tidak dapat dibatalkan.`,
      confirmLabel: 'Hapus',
      cancelLabel: 'Batal',
      danger: true
    });
    if (!confirmed) return;

    try {
      const result = deleteStationeryOrderFromDataset({
        items: state.stationeryItems,
        ledger: state.stationeryMovements,
        drafts: state.stationeryStockDrafts,
        order: ord,
        settings: state.settings
      });

      if (!ctx.isDemoMode && ctx.supabase && result.status === 'posted') {
        if (result.removedMovementIds.length) {
          const { error: delErr } = await ctx.supabase
            .from('stationery_movements')
            .delete()
            .in('id', result.removedMovementIds);
          if (delErr) throw delErr;
        }
        for (const itemUpd of result.itemUpdates) {
          const { error: itErr } = await ctx.supabase
            .from('stationery_items')
            .update({
              current_stock: itemUpd.current_stock,
              updated_at: new Date().toISOString()
            })
            .eq('id', itemUpd.id);
          if (itErr) throw itErr;
        }
      }

      state.stationeryItems = result.items;
      state.stationeryMovements = result.ledger;
      await persistStockDrafts(result.drafts);
      syncOpsStateCache(state, ctx);
      await renderStationeryInputView(host, ctx);
      showInlineBanner(host, `Order ${ord.order_no} berhasil dihapus.`, 'ok');
    } catch (err) {
      showInlineBanner(host, formatAppError(err, `Gagal menghapus order ${ord.order_no}.`), 'error');
    }
  };

  const triggerOrderUnpost = async ord => {
    if (!isRootAdmin || !ord || ord.status !== 'posted') return;
    const { openConfirmDialog } = await import('./admin-modals.js?v=20261124-hrga-workspace-22');
    const confirmed = await openConfirmDialog({
      title: `Unpost Order ${ord.order_no}`,
      message: `Unpost ${ord.order_no} (${formatDmyDash(ord.tx_date)} · ${ord.department}, ${ord.item_count} item)? Stok akan dikembalikan dan order berubah menjadi Draft agar bisa diedit.`,
      confirmLabel: 'Unpost',
      danger: false
    });
    if (!confirmed) return;

    try {
      const reversed = reversePostedOrderStockEffect({
        items: state.stationeryItems,
        ledger: state.stationeryMovements,
        order: ord,
        settings: state.settings
      });

      if (ctx.isDemoMode || !ctx.supabase) {
        state.stationeryItems = reversed.items;
        state.stationeryMovements = reversed.ledger;
        const nextDrafts = [
          reversed.draftOrder,
          ...(state.stationeryStockDrafts || []).filter(d => String(d.order_no || '') !== String(ord.order_no || ''))
        ];
        await persistStockDrafts(nextDrafts);
      } else {
        if (reversed.removedMovementIds.length) {
          const { error: delErr } = await ctx.supabase
            .from('stationery_movements')
            .delete()
            .in('id', reversed.removedMovementIds);
          if (delErr) throw delErr;
        }
        for (const itemUpd of reversed.itemUpdates) {
          const { error: itErr } = await ctx.supabase
            .from('stationery_items')
            .update({
              current_stock: itemUpd.current_stock,
              updated_at: new Date().toISOString()
            })
            .eq('id', itemUpd.id);
          if (itErr) throw itErr;
        }
        state.stationeryItems = reversed.items;
        state.stationeryMovements = reversed.ledger;
        const nextDrafts = [
          reversed.draftOrder,
          ...(state.stationeryStockDrafts || []).filter(d => String(d.order_no || '') !== String(ord.order_no || ''))
        ];
        await persistStockDrafts(nextDrafts);
      }
      await renderStationeryInputView(host, ctx);
      showInlineBanner(host, `Order ${ord.order_no} di-unpost menjadi Draft.`, 'ok');
    } catch (err) {
      showInlineBanner(host, formatAppError(err, `Gagal unpost order ${ord.order_no}.`), 'error');
    }
  };

  const openTransactionModal = (existingDraft = null) => {
    document.getElementById('ops-atk-modal')?.remove();
    const isEditingDraft = Boolean(existingDraft && existingDraft.status === 'draft');
    const draftDate = isEditingDraft ? (existingDraft.tx_date || todayIso) : todayIso;
    const draftType = isEditingDraft && existingDraft.tx_type === 'IN' ? 'IN' : 'OUT';
    const draftDept = isEditingDraft ? (existingDraft.department || 'HR GA') : (departments[0]?.name || 'HR GA');
    const allExistingOrderNos = allOrders.map(o => o.order_no);
    const modalOrderNo = isEditingDraft
      ? existingDraft.order_no
      : generateOrderBarangNumber(draftDate, allExistingOrderNos);

    const indexedItems = items.map(it => ({
      it,
      codeLc: String(it.item_code || '').toLowerCase(),
      nameLc: String(it.item_name || '').toLowerCase(),
      label: `${it.item_code} — ${it.item_name}`
    }));

    const buildBatchRowHtml = (idx, prefill = null) => {
      const matchedItem = prefill?.item_id ? itemById.get(prefill.item_id) : null;
      const itemLabel = matchedItem
        ? `${matchedItem.item_code} — ${matchedItem.item_name}`
        : (prefill?.item_name ? `${prefill.item_code || ''} — ${prefill.item_name}`.trim() : '');
      const unitLabel = matchedItem?.unit || prefill?.unit || '-';
      const qtyVal = prefill?.qty ? Math.abs(Number(prefill.qty)) : '';
      return `
      <tr class="atk-batch-row">
        <td class="num">${idx + 1}</td>
        <td>
          <div class="atk-combo-wrap">
            <input type="hidden" class="atk-batch-item" value="${esc(matchedItem?.id || prefill?.item_id || '')}">
            <input type="text" class="input atk-batch-search" value="${esc(itemLabel)}" data-committed-label="${esc(itemLabel)}" placeholder="Ketik kode atau nama item..." autocomplete="off" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-label="Cari item ATK baris ${idx + 1}">
          </div>
        </td>
        <td>
          <input type="number" min="1" step="1" class="input atk-batch-qty" value="${esc(qtyVal)}" placeholder="0" aria-label="Qty baris ${idx + 1}">
        </td>
        <td class="atk-batch-unit-cell"><span class="pill atk-batch-unit">${esc(unitLabel)}</span></td>
        <td>
          <input type="text" class="input atk-batch-notes" value="${esc(prefill?.notes || '')}" placeholder="Keterangan opsional" aria-label="Keterangan baris ${idx + 1}">
        </td>
        <td>
          <button type="button" class="btn btn-sm btn-secondary atk-batch-del">Hapus</button>
        </td>
      </tr>
    `;
    };

    const initialLines = isEditingDraft && Array.isArray(existingDraft.lines) && existingDraft.lines.length
      ? existingDraft.lines
      : [];
    const totalRowCount = Math.max(10, initialLines.length + 2);
    const initialRowsHtml = Array.from({ length: totalRowCount }, (_, idx) => buildBatchRowHtml(idx, initialLines[idx] || null)).join('');

    const modal = document.createElement('div');
    modal.id = 'ops-atk-modal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <section class="employee-modal-card ops-modal-wide" role="dialog" aria-modal="true" aria-labelledby="ops-atk-modal-title">
        <div class="employee-modal-head">
          <div>
            <small>STATIONERY &amp; ATK · NOMOR ORDER: <strong id="ops-atk-order-badge">${esc(modalOrderNo)}</strong>${isEditingDraft ? ' (DRAFT)' : ''}</small>
            <h2 id="ops-atk-modal-title">${isEditingDraft ? `Edit Draft Order · ${esc(modalOrderNo)}` : 'Tambah Transaksi Stock Movement'}</h2>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-atk-modal-close" aria-label="Tutup">×</button>
        </div>

        <div class="ops-form-grid">
          <label class="ops-field"><span>Tanggal</span><input id="ops-atk-date" type="date" class="input" value="${esc(draftDate)}"></label>
          <label class="ops-field"><span>Type</span>
            <select id="ops-atk-type" class="input">
              <option value="OUT" ${draftType === 'OUT' ? 'selected' : ''}>Barang Keluar</option>
              <option value="IN" ${draftType === 'IN' ? 'selected' : ''}>Barang Masuk</option>
            </select>
          </label>
          <label class="ops-field"><span>Departemen</span>
            <select id="ops-atk-dept" class="input">
              ${departments.map(d => `<option value="${esc(d.name)}" ${draftDept === d.name ? 'selected' : ''}>${esc(d.dept_code)} — ${esc(d.name)}</option>`).join('')}
              ${!departments.some(d => d.name === draftDept) ? `<option value="${esc(draftDept)}" selected>${esc(draftDept)}</option>` : ''}
            </select>
          </label>
        </div>

        <div class="drv-activities-head" style="margin-top:14px">
          <b>Daftar Item Transaksi</b>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-atk-add-row">+ Tambah Baris</button>
        </div>

        <div class="table-wrap ops-modal-scroll" style="margin-top:8px">
          <table class="atk-batch-table">
            <thead>
              <tr>
                <th style="width:42px">No</th>
                <th style="min-width:290px">Item</th>
                <th style="width:100px">Qty</th>
                <th style="width:90px">Satuan</th>
                <th style="min-width:190px">Keterangan (Opsional)</th>
                <th style="width:80px">Aksi</th>
              </tr>
            </thead>
            <tbody id="ops-atk-batch-body">
              ${initialRowsHtml}
            </tbody>
          </table>
        </div>

        <div id="ops-atk-combo-menu" class="atk-combo-menu hidden" role="listbox" aria-label="Saran item ATK"></div>

        <div id="ops-atk-modal-err" class="form-error" role="alert" style="margin-top:10px"></div>

        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap">
          <button type="button" class="btn btn-secondary" id="ops-atk-modal-cancel">Batal</button>
          <button type="button" class="btn btn-secondary" id="ops-atk-save-draft">Simpan Draft</button>
          <button type="button" class="btn btn-primary" id="ops-atk-submit">Post</button>
        </div>
      </section>
    `;
    document.body.appendChild(modal);

    const batchBody = modal.querySelector('#ops-atk-batch-body');
    const errBox = modal.querySelector('#ops-atk-modal-err');
    const comboMenu = modal.querySelector('#ops-atk-combo-menu');
    const dateInput = modal.querySelector('#ops-atk-date');
    const orderBadge = modal.querySelector('#ops-atk-order-badge');
    let activeSearchInp = null;
    let currentMatches = [];
    let activeMatchIdx = 0;

    if (!isEditingDraft && dateInput && orderBadge) {
      dateInput.addEventListener('change', () => {
        orderBadge.textContent = generateOrderBarangNumber(dateInput.value || todayIso, allExistingOrderNos);
      });
    }

    const closeComboMenu = () => {
      if (activeSearchInp) activeSearchInp.setAttribute('aria-expanded', 'false');
      activeSearchInp = null;
      currentMatches = [];
      activeMatchIdx = 0;
      if (comboMenu) {
        comboMenu.classList.add('hidden');
        comboMenu.innerHTML = '';
      }
    };

    const closeModal = () => {
      closeComboMenu();
      document.removeEventListener('keydown', onEsc);
      modal.remove();
    };
    const onEsc = e => {
      if (e.key === 'Escape') {
        if (comboMenu && !comboMenu.classList.contains('hidden')) {
          e.stopPropagation();
          closeComboMenu();
          return;
        }
        closeModal();
      }
    };
    document.addEventListener('keydown', onEsc);
    modal.addEventListener('click', e => {
      if (e.target === modal) closeModal();
      else if (!e.target.closest('.atk-combo-wrap') && !e.target.closest('#ops-atk-combo-menu')) {
        closeComboMenu();
      }
    });
    modal.querySelector('#ops-atk-modal-close')?.addEventListener('click', closeModal);
    modal.querySelector('#ops-atk-modal-cancel')?.addEventListener('click', closeModal);

    const renumberRows = () => {
      batchBody?.querySelectorAll('.atk-batch-row').forEach((tr, i) => {
        const noCell = tr.firstElementChild;
        if (noCell) noCell.textContent = String(i + 1);
      });
    };

    const appendBlankRow = () => {
      const idx = batchBody?.querySelectorAll('.atk-batch-row').length || 0;
      const tmp = document.createElement('tbody');
      tmp.innerHTML = buildBatchRowHtml(idx, null);
      const newRow = tmp.firstElementChild;
      if (newRow && batchBody) batchBody.appendChild(newRow);
      return newRow;
    };

    const findComboMatches = query => {
      const q = String(query || '').trim().toLowerCase();
      if (!q) return indexedItems.slice(0, 14).map(x => x.it);
      const tokens = q.split(/\s+/).filter(Boolean);
      const scored = [];
      for (const entry of indexedItems) {
        const codeMatch = entry.codeLc.includes(q);
        const tokenMatch = tokens.every(t => entry.nameLc.includes(t) || entry.codeLc.includes(t));
        if (!codeMatch && !tokenMatch) continue;
        let rank = 2;
        if (entry.codeLc.startsWith(q) || entry.nameLc.startsWith(q)) rank = 0;
        else if (codeMatch || entry.nameLc.includes(q)) rank = 1;
        scored.push({ rank, it: entry.it });
      }
      scored.sort((a, b) => a.rank - b.rank || a.it.item_name.localeCompare(b.it.item_name));
      return scored.slice(0, 15).map(s => s.it);
    };

    const highlightComboOption = idx => {
      if (!comboMenu) return;
      activeMatchIdx = currentMatches.length
        ? Math.max(0, Math.min(currentMatches.length - 1, idx))
        : 0;
      comboMenu.querySelectorAll('.atk-combo-opt').forEach((el, i) => {
        const active = i === activeMatchIdx;
        el.classList.toggle('is-active', active);
        el.setAttribute('aria-selected', active ? 'true' : 'false');
        if (active) el.scrollIntoView({ block: 'nearest' });
      });
    };

    const positionComboMenu = inp => {
      if (!comboMenu || !inp) return;
      const rect = inp.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom - 14;
      const showAbove = spaceBelow < 190 && rect.top > 220;
      comboMenu.style.left = `${Math.max(10, rect.left)}px`;
      comboMenu.style.width = `${Math.min(460, Math.max(380, rect.width))}px`;
      if (showAbove) {
        comboMenu.style.top = 'auto';
        comboMenu.style.bottom = `${Math.max(10, window.innerHeight - rect.top + 4)}px`;
      } else {
        comboMenu.style.bottom = 'auto';
        comboMenu.style.top = `${Math.min(window.innerHeight - 160, rect.bottom + 4)}px`;
      }
    };

    const renderComboMenuFor = inp => {
      if (!comboMenu || !inp) return;
      activeSearchInp = inp;
      inp.setAttribute('aria-expanded', 'true');
      currentMatches = findComboMatches(inp.value);
      activeMatchIdx = 0;
      if (!currentMatches.length) {
        comboMenu.innerHTML = '<div class="atk-combo-empty">Item tidak ditemukan</div>';
      } else {
        comboMenu.innerHTML = currentMatches.map((it, idx) => `
          <button type="button" class="atk-combo-opt ${idx === 0 ? 'is-active' : ''}" role="option" aria-selected="${idx === 0 ? 'true' : 'false'}" data-idx="${idx}" data-id="${esc(it.id)}">
            <span class="atk-combo-opt-main"><code>${esc(it.item_code)}</code> <b>${esc(it.item_name)}</b></span>
            <span class="atk-combo-opt-stock">Stok: ${it.current_stock} ${esc(it.unit)}</span>
          </button>
        `).join('');
      }
      positionComboMenu(inp);
      comboMenu.classList.remove('hidden');
    };

    const commitItemSelection = (inp, itemObj, { moveToQty = true } = {}) => {
      if (!inp || !itemObj) return;
      const rowEl = inp.closest('.atk-batch-row');
      const hiddenInp = rowEl?.querySelector('.atk-batch-item');
      const unitBadge = rowEl?.querySelector('.atk-batch-unit');
      const qtyInp = rowEl?.querySelector('.atk-batch-qty');
      if (hiddenInp) hiddenInp.value = itemObj.id;
      inp.value = `${itemObj.item_code} — ${itemObj.item_name}`;
      inp.dataset.committedLabel = inp.value;
      if (unitBadge) unitBadge.textContent = itemObj.unit || '-';
      if (qtyInp && !qtyInp.value) qtyInp.value = '1';
      closeComboMenu();
      if (moveToQty && qtyInp) {
        qtyInp.focus();
        qtyInp.select();
      }
    };

    comboMenu?.addEventListener('mousedown', e => {
      const optBtn = e.target.closest('.atk-combo-opt');
      if (!optBtn || !activeSearchInp) return;
      e.preventDefault();
      const it = itemById.get(optBtn.dataset.id);
      if (it) commitItemSelection(activeSearchInp, it, { moveToQty: true });
    });

    batchBody?.addEventListener('focusin', e => {
      const searchInp = e.target.closest('.atk-batch-search');
      if (searchInp) renderComboMenuFor(searchInp);
    });

    batchBody?.addEventListener('input', e => {
      const searchInp = e.target.closest('.atk-batch-search');
      if (!searchInp) return;
      const rowEl = searchInp.closest('.atk-batch-row');
      const hiddenInp = rowEl?.querySelector('.atk-batch-item');
      const unitBadge = rowEl?.querySelector('.atk-batch-unit');
      if (searchInp.value !== searchInp.dataset.committedLabel) {
        if (hiddenInp) hiddenInp.value = '';
        if (unitBadge) unitBadge.textContent = '-';
      }
      renderComboMenuFor(searchInp);
    });

    batchBody?.addEventListener('keydown', e => {
      const searchInp = e.target.closest('.atk-batch-search');
      if (searchInp) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (comboMenu?.classList.contains('hidden')) renderComboMenuFor(searchInp);
          else highlightComboOption(activeMatchIdx + 1);
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          highlightComboOption(activeMatchIdx - 1);
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          const chosen = currentMatches[activeMatchIdx] || currentMatches[0];
          if (chosen) {
            commitItemSelection(searchInp, chosen, { moveToQty: true });
          } else {
            const qtyInp = searchInp.closest('.atk-batch-row')?.querySelector('.atk-batch-qty');
            qtyInp?.focus();
          }
          return;
        }
        if (e.key === 'Tab' && !e.shiftKey) {
          const hiddenInp = searchInp.closest('.atk-batch-row')?.querySelector('.atk-batch-item');
          if (!hiddenInp?.value && searchInp.value.trim() && currentMatches.length) {
            e.preventDefault();
            commitItemSelection(searchInp, currentMatches[activeMatchIdx] || currentMatches[0], { moveToQty: true });
          } else {
            closeComboMenu();
          }
          return;
        }
        if (e.key === 'Escape' && comboMenu && !comboMenu.classList.contains('hidden')) {
          e.preventDefault();
          e.stopPropagation();
          closeComboMenu();
        }
        return;
      }

      const qtyInp = e.target.closest('.atk-batch-qty');
      if (qtyInp && e.key === 'Enter') {
        e.preventDefault();
        const notesInp = qtyInp.closest('.atk-batch-row')?.querySelector('.atk-batch-notes');
        notesInp?.focus();
        notesInp?.select();
        return;
      }

      const notesInp = e.target.closest('.atk-batch-notes');
      if (notesInp && e.key === 'Enter') {
        e.preventDefault();
        const rowEl = notesInp.closest('.atk-batch-row');
        let nextRow = rowEl?.nextElementSibling;
        if (!nextRow) nextRow = appendBlankRow();
        const nextSearch = nextRow?.querySelector('.atk-batch-search');
        nextSearch?.focus();
      }
    });

    batchBody?.addEventListener('click', e => {
      const delBtn = e.target.closest('.atk-batch-del');
      if (!delBtn) return;
      const rowEl = delBtn.closest('.atk-batch-row');
      if (!rowEl) return;
      if (activeSearchInp && rowEl.contains(activeSearchInp)) closeComboMenu();
      if (batchBody.querySelectorAll('.atk-batch-row').length > 1) {
        rowEl.remove();
        renumberRows();
      } else {
        const hiddenInp = rowEl.querySelector('.atk-batch-item');
        const searchInp = rowEl.querySelector('.atk-batch-search');
        const qtyInp = rowEl.querySelector('.atk-batch-qty');
        const notesInp = rowEl.querySelector('.atk-batch-notes');
        const unitBadge = rowEl.querySelector('.atk-batch-unit');
        if (hiddenInp) hiddenInp.value = '';
        if (searchInp) { searchInp.value = ''; searchInp.dataset.committedLabel = ''; }
        if (qtyInp) qtyInp.value = '';
        if (notesInp) notesInp.value = '';
        if (unitBadge) unitBadge.textContent = '-';
      }
    });

    modal.querySelector('#ops-atk-add-row')?.addEventListener('click', () => {
      const added = appendBlankRow();
      added?.querySelector('.atk-batch-search')?.focus();
    });

    const collectValidatedOrderRows = () => {
      errBox.textContent = '';
      const txDate = dateInput?.value || todayIso;
      const txType = modal.querySelector('#ops-atk-type')?.value || 'OUT';
      const department = modal.querySelector('#ops-atk-dept')?.value || 'HR GA';

      const selectedRows = [...(batchBody?.querySelectorAll('.atk-batch-row') || [])]
        .map((tr, i) => {
          let itemId = tr.querySelector('.atk-batch-item')?.value || '';
          const typedVal = tr.querySelector('.atk-batch-search')?.value?.trim() || '';
          if (!itemId && typedVal) {
            const direct = findComboMatches(typedVal);
            if (direct.length === 1) itemId = direct[0].id;
          }
          const matched = itemId ? itemById.get(itemId) : null;
          return {
            rowNo: i + 1,
            item_id: itemId,
            item_code: matched?.item_code || '',
            item_name: matched?.item_name || '',
            unit: matched?.unit || '',
            tx_type: txType,
            typedVal,
            qty: Number(tr.querySelector('.atk-batch-qty')?.value || 0),
            notes: tr.querySelector('.atk-batch-notes')?.value?.trim() || ''
          };
        })
        .filter(r => r.item_id !== '' || r.typedVal !== '');

      if (!selectedRows.length) {
        errBox.textContent = 'Pilih minimal 1 item ATK terlebih dahulu.';
        return null;
      }
      const unresolvedRow = selectedRows.find(r => !r.item_id);
      if (unresolvedRow) {
        errBox.textContent = `Baris #${unresolvedRow.rowNo}: pilih item "${unresolvedRow.typedVal}" dari daftar saran terlebih dahulu.`;
        return null;
      }
      const badQtyRow = selectedRows.find(r => !Number.isFinite(r.qty) || r.qty <= 0);
      if (badQtyRow) {
        errBox.textContent = `Baris #${badQtyRow.rowNo}: Qty harus lebih dari 0.`;
        return null;
      }

      const targetOrderNo = isEditingDraft
        ? existingDraft.order_no
        : generateOrderBarangNumber(txDate, allExistingOrderNos);

      return { txDate, txType, department, selectedRows, targetOrderNo };
    };

    modal.querySelector('#ops-atk-save-draft')?.addEventListener('click', async () => {
      const collected = collectValidatedOrderRows();
      if (!collected) return;
      const draftBtn = modal.querySelector('#ops-atk-save-draft');
      if (draftBtn) { draftBtn.disabled = true; draftBtn.textContent = 'Menyimpan…'; }
      try {
        const draftPayload = {
          id: isEditingDraft ? existingDraft.id : `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          order_no: collected.targetOrderNo,
          tx_date: collected.txDate,
          department: resolveCanonicalSloc(collected.department, state.settings),
          tx_type: collected.txType,
          status: 'draft',
          lines: collected.selectedRows.map(r => ({
            item_id: r.item_id,
            item_code: r.item_code,
            item_name: r.item_name,
            qty: r.qty,
            unit: r.unit,
            tx_type: collected.txType,
            notes: r.notes
          })),
          created_by: ctx.profile?.username || existingDraft?.created_by || 'ADMIN',
          updated_at: new Date().toISOString()
        };
        const others = (state.stationeryStockDrafts || []).filter(d =>
          String(d.id || '') !== String(draftPayload.id) &&
          String(d.order_no || '') !== String(draftPayload.order_no)
        );
        await persistStockDrafts([draftPayload, ...others]);
        closeModal();
        await renderStationeryInputView(host, ctx);
        showInlineBanner(host, `Draft ${draftPayload.order_no} (${draftPayload.lines.length} item) tersimpan.`, 'ok');
      } catch (err) {
        errBox.textContent = formatAppError(err, 'Gagal menyimpan draft order.');
        if (draftBtn) { draftBtn.disabled = false; draftBtn.textContent = 'Simpan Draft'; }
      }
    });

    modal.querySelector('#ops-atk-submit')?.addEventListener('click', async () => {
      const collected = collectValidatedOrderRows();
      if (!collected) return;
      const postBtn = modal.querySelector('#ops-atk-submit');
      if (postBtn) { postBtn.disabled = true; postBtn.textContent = 'Memposting…'; }
      try {
        const res = applyStationeryBatchTransactions({
          items,
          ledger: state.stationeryMovements,
          txDate: collected.txDate,
          txType: collected.txType,
          department: collected.department,
          referenceNo: collected.targetOrderNo,
          rows: collected.selectedRows,
          createdBy: ctx.profile?.username || 'ADMIN',
          settings: state.settings
        });

        const nextDrafts = (state.stationeryStockDrafts || []).filter(d =>
          String(d.id || '') !== String(existingDraft?.id || '') &&
          String(d.order_no || '') !== String(collected.targetOrderNo)
        );

        if (ctx.isDemoMode) {
          state.stationeryItems = res.items;
          state.stationeryMovements = res.ledger;
          await persistStockDrafts(nextDrafts);
        } else {
          const targetIds = [...new Set(res.entries.map(e => e.item_id))];
          const { data: existingDbItems } = await ctx.supabase
            .from('stationery_items')
            .select('id, item_code, item_name')
            .in('id', targetIds);
          const existingIdSet = new Set((existingDbItems || []).map(x => x.id));
          const missingItems = targetIds
            .filter(id => !existingIdSet.has(id))
            .map(id => items.find(it => it.id === id))
            .filter(Boolean)
            .map(toSqlStationeryItemRow);
          if (missingItems.length) {
            const { error: seedErr } = await ctx.supabase
              .from('stationery_items')
              .upsert(missingItems, { onConflict: 'id' });
            if (seedErr) throw seedErr;
          }
          for (const entry of res.entries) {
            const { error } = await ctx.supabase.rpc('record_stationery_transaction', {
              p_item_id: entry.item_id,
              p_tx_type: entry.tx_type,
              p_qty: entry.qty,
              p_tx_date: entry.tx_date,
              p_sloc_raw: entry.sloc_canonical,
              p_sloc_canonical: entry.sloc_canonical,
              p_reference_no: collected.targetOrderNo,
              p_notes: entry.notes,
              p_created_by: entry.created_by
            });
            if (error) throw error;
          }
          state.stationeryItems = res.items;
          state.stationeryMovements = res.ledger;
          await persistStockDrafts(nextDrafts);
        }
        closeModal();
        await renderStationeryInputView(host, ctx);
        showInlineBanner(host, `Order ${collected.targetOrderNo} berhasil di-Post (${res.entries.length} item · ${collected.department}).`, 'ok');
      } catch (err) {
        errBox.textContent = formatAppError(err, 'Transaksi ditolak.');
        if (postBtn) { postBtn.disabled = false; postBtn.textContent = 'Post'; }
      }
    });

    setTimeout(() => {
      batchBody?.querySelector('.atk-batch-search')?.focus();
    }, 30);
  };

  mvTbody?.addEventListener('click', e => {
    const editBtn = e.target.closest('.ops-atk-order-edit');
    if (editBtn) {
      const ord = orderByKey.get(editBtn.dataset.orderKey);
      if (ord && ord.status === 'draft') openTransactionModal(ord);
      return;
    }
    const unpostBtn = e.target.closest('.ops-atk-order-unpost');
    if (unpostBtn) {
      const ord = orderByKey.get(unpostBtn.dataset.orderKey);
      if (ord && ord.status === 'posted' && isRootAdmin) void triggerOrderUnpost(ord);
      return;
    }
    const viewBtn = e.target.closest('.ops-atk-order-view');
    if (viewBtn) {
      const ord = orderByKey.get(viewBtn.dataset.orderKey);
      if (ord) openOrderDetailModal(ord);
      return;
    }
    const delBtn = e.target.closest('.ops-atk-order-delete');
    if (delBtn) {
      const ord = orderByKey.get(delBtn.dataset.orderKey);
      if (ord && ord.status === 'draft') void triggerOrderDelete(ord);
      return;
    }
    if (!e.target.closest('button, a')) {
      const tr = e.target.closest('tr[data-order-key]');
      const ord = tr ? orderByKey.get(tr.dataset.orderKey) : null;
      if (ord) openOrderDetailModal(ord);
    }
  });

  linesTbody?.addEventListener('click', e => {
    if (e.target.closest('button, a')) return;
    const tr = e.target.closest('tr[data-order-key]');
    const ord = tr ? orderByKey.get(tr.dataset.orderKey) : null;
    if (ord) openOrderDetailModal(ord);
  });

  host.querySelector('#ops-atk-open-modal')?.addEventListener('click', () => openTransactionModal(null));
}

function renderAtkBarChartSvg(series, scaleMax, ticks) {
  const bars = series.bars || [];
  if (!bars.length) return '<p class="ops-empty-hint">Tidak ada item untuk ditampilkan.</p>';
  const leftPad = 230;
  const rightPad = 56;
  const topPad = 24;
  const bottomPad = 28;
  const rowH = 26;
  const plotW = 360;
  const width = leftPad + plotW + rightPad;
  const height = topPad + bars.length * rowH + bottomPad;

  const gridLines = ticks.map(t => {
    const x = leftPad + (scaleMax > 0 ? (t / scaleMax) * plotW : 0);
    return `
      <line x1="${x.toFixed(1)}" y1="${topPad - 4}" x2="${x.toFixed(1)}" y2="${height - bottomPad}" stroke="var(--line)" stroke-width="1"/>
      <text x="${x.toFixed(1)}" y="${height - 10}" font-size="10" text-anchor="middle" fill="var(--muted)">${t}</text>
    `;
  }).join('');

  const barColor = series.key === 'GLOBAL' ? '#14b8a6' : '#0ea5e9';
  const rowsSvg = bars.map((b, idx) => {
    const y = topPad + idx * rowH;
    const clampedQty = Math.min(scaleMax, Math.max(0, b.qty));
    const w = scaleMax > 0 ? Math.round((clampedQty / scaleMax) * plotW) : 0;
    const labelText = `${b.rank}. ${b.item_name}`;
    const shortLabel = labelText.length > 30 ? `${labelText.slice(0, 29)}…` : labelText;
    return `
      <text x="6" y="${y + 15}" font-size="10.5" fill="var(--ink-2)">${esc(shortLabel)}</text>
      <rect x="${leftPad}" y="${y + 4}" width="${Math.max(b.qty > 0 ? 3 : 0, w)}" height="15" rx="3" fill="${barColor}"></rect>
      <text x="${leftPad + w + 6}" y="${y + 15}" font-size="10.5" font-weight="600" fill="var(--ink)">${b.qty}</text>
    `;
  }).join('');

  return `
    <svg viewBox="0 0 ${width} ${height}" class="atk-chart-svg" role="img" aria-label="${esc(series.title)}">
      ${gridLines}
      <line x1="${leftPad}" y1="${topPad - 4}" x2="${leftPad}" y2="${height - bottomPad}" stroke="var(--line-strong)" stroke-width="1.2"/>
      ${rowsSvg}
    </svg>
  `;
}

export async function renderStationeryStockView(host, ctx) {
  const [state, {
    normalizeStationeryItems,
    buildStationeryReports,
    buildPurchasePlanSuggestions,
    enrichStockPeriodikWithPlan,
    sortStockPeriodikByFrequency,
    sliceTopFavoriteItems,
    buildDepartmentUsageChartData
  }] = await Promise.all([
    loadOpsState(ctx, false, { domain: 'stationery' }),
    loadStationeryLogicModule()
  ]);
  const currentMonthKey = getLocalCurrentMonthKey();
  const activeTab = host.dataset.atkReportTab || 'periodik';
  const periodMonth = host.dataset.atkRepMonth || currentMonthKey;
  const topNVal = activeTab === 'favorites'
    ? (host.dataset.atkFavTopN || 'all')
    : (host.dataset.atkTopN || '10');
  const scaleVal = Number(host.dataset.atkScaleMax || 0);
  const scopeVal = host.dataset.atkChartScope || 'both';
  const chartDept = host.dataset.atkChartDept || 'ALL';
  const searchQ = (host.dataset.atkSearch || '').trim().toLowerCase();

  const availableMonths = [...new Set(
    (state.stationeryMovements || [])
      .map(m => String(m.tx_date || '').slice(0, 7))
      .filter(Boolean)
  )].sort().reverse();
  if (!availableMonths.includes(currentMonthKey)) availableMonths.unshift(currentMonthKey);

  const normalizedItems = normalizeStationeryItems(state.stationeryItems);
  const report = buildStationeryReports({
    items: normalizedItems,
    ledger: state.stationeryMovements,
    monthKey: periodMonth === 'ALL' ? '' : periodMonth,
    settings: state.settings
  });
  let enrichedPeriodik = [];
  if (activeTab === 'periodik') {
    const planForStock = buildPurchasePlanSuggestions({
      items: normalizedItems,
      ledger: state.stationeryMovements,
      purchasePeriod: state.settings.stationery?.purchaseHorizon || '1w',
      referenceDate: new Date(),
      settings: state.settings
    });
    enrichedPeriodik = sortStockPeriodikByFrequency(
      enrichStockPeriodikWithPlan({
        stockPeriodik: report.stockPeriodik,
        planRows: planForStock.rows
      }),
      state.settings?.stationery
    );
  }
  const depts = report.departments;

  const topOptions = [10, 15, 20, 25, 30, 35, 40, 45, 50];
  const scaleOptions = [0, 10, 20, 30, 40, 50, 60, 80, 100, 150, 200, 300, 500];
  const stkCfg = state.settings.stationery || DEFAULT_OPS_SETTINGS.stationery;
  const freqClass = f => {
    if (f === (stkCfg.frequencyTiers?.veryFastLabel || 'Very Fast Moving')) return 'green';
    if (f === (stkCfg.frequencyTiers?.fastLabel || 'Fast Moving')) return 'teal';
    if (f === (stkCfg.frequencyTiers?.slowLabel || 'Slow Moving')) return 'gold';
    return 'muted';
  };

  const periodFilterHtml = `
    <select id="ops-atk-rep-month" class="input" aria-label="Pilih periode laporan ATK">
      <option value="ALL" ${periodMonth === 'ALL' ? 'selected' : ''}>Periode Global (Semua)</option>
      ${availableMonths.map(mo => `<option value="${esc(mo)}" ${periodMonth === mo ? 'selected' : ''}>Bulan ${esc(mo)}</option>`).join('')}
    </select>
  `;

  const topNSelectHtml = `
    <select id="ops-atk-topn" class="input" aria-label="Jumlah barang terfavorit">
      <option value="all" ${topNVal === 'all' ? 'selected' : ''}>All Rows (Rank 1–Akhir)</option>
      ${topOptions.map(n => `<option value="${n}" ${topNVal === String(n) ? 'selected' : ''}>Top ${n} Barang</option>`).join('')}
    </select>
  `;

  const renderPeriodikRowHtml = r => `
    <tr>
      <td class="col-tight c">${r.no}</td>
      <td class="col-item"><b>${esc(r.item_name)}</b></td>
      <td class="num col-tight col-num-fit">${r.openingStock}</td>
      <td class="num col-tight col-num-fit">${r.inQty}</td>
      <td class="num col-tight col-num-fit">${r.outQty}</td>
      <td class="num col-tight col-num-fit"><b>${r.closingStock}</b></td>
      <td class="col-tight col-freq-fit"><span class="status-pill ${freqClass(r.frequency)}">${esc(r.frequency)}</span></td>
    </tr>
  `;

  const renderDeptOutRowHtml = r => `
    <tr>
      <td class="col-tight c">${r.no}</td>
      <td class="atk-sticky-item l"><b>${esc(r.item_name)}</b></td>
      ${depts.map(d => `<td class="num col-dept-fit">${r.byDept[d] || 0}</td>`).join('')}
      <td class="num col-tight"><b>${r.total}</b></td>
    </tr>
  `;

  const renderFavRowHtml = r => `
    <tr>
      <td class="col-tight c"><b>#${r.rank}</b></td>
      <td class="atk-sticky-item l"><b>${esc(r.item_name)}</b></td>
      <td class="num col-qty-fit"><b>${r.totalOut}</b></td>
      <td class="col-tight c">${esc(r.unit)}</td>
      ${depts.map(d => `<td class="num col-dept-fit">${r.byDept[d] || 0}</td>`).join('')}
    </tr>
  `;

  let tabBodyHtml = '';
  let periodikPaged = null;
  let initialFilteredDeptOut = [];
  let initialFavRows = [];

  if (activeTab === 'periodik') {
    const filtered = enrichedPeriodik.filter(r =>
      !searchQ || r.item_name.toLowerCase().includes(searchQ) || r.item_code.toLowerCase().includes(searchQ)
    );
    const pg = Number(host.dataset.atkPage || 1) || 1;
    const szRaw = host.dataset.atkPageSize || 'all';
    const sz = szRaw === 'all' ? 'all' : (Number(szRaw) || 'all');
    periodikPaged = paginateRows(filtered, pg, sz);
    tabBodyHtml = `
      <div class="card ops-card">
        <div class="ops-head">
          <h3>1. Report Stock Periodik (${periodMonth === 'ALL' ? 'Periode Global' : esc(periodMonth)})</h3>
          <div class="ops-actions">
            ${periodFilterHtml}
            <input id="ops-atk-search" type="search" class="input" value="${esc(host.dataset.atkSearch || '')}" placeholder="Cari nama item..." aria-label="Cari item">
            <button type="button" class="btn btn-primary" id="ops-atk-rep-xlsx">Download Excel</button>
          </div>
        </div>
        <div class="table-wrap atk-compact-wrap" style="margin-top:12px">
          <table class="atk-compact-table">
            <thead>
              <tr>
                <th class="col-tight c">No</th>
                <th class="col-item">Nama Item</th>
                <th class="num col-tight col-num-fit">Stock Awal</th>
                <th class="num col-tight col-num-fit">Masuk</th>
                <th class="num col-tight col-num-fit">Keluar</th>
                <th class="num col-tight col-num-fit">Saldo Akhir</th>
                <th class="col-tight col-freq-fit">Frekuensi</th>
              </tr>
            </thead>
            <tbody id="ops-atk-periodik-tbody"></tbody>
          </table>
        </div>
        <div id="ops-stk-pager">${buildOpsPaginationHtml(periodikPaged)}</div>
      </div>
    `;
  } else if (activeTab === 'dept_out') {
    initialFilteredDeptOut = report.deptOutReport.rows.filter(r =>
      !searchQ || r.item_name.toLowerCase().includes(searchQ) || r.item_code.toLowerCase().includes(searchQ)
    );
    tabBodyHtml = `
      <div class="card ops-card">
        <div class="ops-head">
          <h3>2. Report Barang Keluar Per Departemen (${periodMonth === 'ALL' ? 'Periode Global' : esc(periodMonth)})</h3>
          <div class="ops-actions">
            ${periodFilterHtml}
            <input id="ops-atk-search" type="search" class="input" value="${esc(host.dataset.atkSearch || '')}" placeholder="Cari nama item..." aria-label="Cari item">
            <button type="button" class="btn btn-primary" id="ops-atk-rep-xlsx">Download Excel</button>
          </div>
        </div>
        <div class="table-wrap atk-matrix-wrap" style="margin-top:12px">
          <table class="atk-matrix-table atk-matrix-fit">
            <thead>
              <tr>
                <th class="col-tight c">No</th>
                <th class="atk-sticky-item l">Nama Item</th>
                ${depts.map(d => `<th class="col-dept-fit">${esc(d)}</th>`).join('')}
                <th class="num col-tight">Total</th>
              </tr>
            </thead>
            <tbody id="ops-atk-dept-tbody"></tbody>
            <tfoot>
              <tr>
                <th colspan="2" class="l">TOTAL</th>
                ${depts.map(d => `<th class="num col-dept-fit">${report.deptOutReport.totalsByDept[d] || 0}</th>`).join('')}
                <th class="num col-tight">${report.deptOutReport.grandTotal}</th>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    `;
  } else if (activeTab === 'favorites') {
    initialFavRows = sliceTopFavoriteItems(report.favoriteItems, topNVal);
    tabBodyHtml = `
      <div class="card ops-card">
        <div class="ops-head">
          <h3>3. Barang Terfavorit (${periodMonth === 'ALL' ? 'Periode Global' : esc(periodMonth)})</h3>
          <div class="ops-actions">
            ${periodFilterHtml}
            ${topNSelectHtml}
            <button type="button" class="btn btn-primary" id="ops-atk-rep-xlsx">Download Excel</button>
          </div>
        </div>
        <div class="table-wrap atk-matrix-wrap" style="margin-top:12px">
          <table class="atk-matrix-table atk-matrix-fit">
            <thead>
              <tr>
                <th class="col-tight c">Rank</th>
                <th class="atk-sticky-item l">Item</th>
                <th class="num col-qty-fit">Total Qty Keluar</th>
                <th class="col-tight c">Satuan</th>
                ${depts.map(d => `<th class="col-dept-fit">${esc(d)}</th>`).join('')}
              </tr>
            </thead>
            <tbody id="ops-atk-fav-tbody"></tbody>
          </table>
        </div>
      </div>
    `;
  } else {
    const chartData = buildDepartmentUsageChartData({
      favoriteItems: report.favoriteItems,
      departments: depts,
      topN: topNVal,
      scaleMax: scaleVal,
      scopeMode: scopeVal,
      selectedDept: chartDept
    });
    const seriesCards = [];
    if (chartData.globalSeries) seriesCards.push(chartData.globalSeries);
    chartData.departmentSeries.forEach(ds => seriesCards.push(ds));

    tabBodyHtml = `
      <div class="card ops-card">
        <div class="ops-head">
          <h3>4. Grafik Penggunaan per Departemen (Skala 0 – ${chartData.scaleMax})</h3>
          <div class="ops-actions">
            ${periodFilterHtml}
            ${topNSelectHtml}
            <select id="ops-atk-scale" class="input" aria-label="Skala maksimum grafik">
              ${scaleOptions.map(sc => `<option value="${sc}" ${scaleVal === sc ? 'selected' : ''}>${sc === 0 ? `Skala Auto (0 – ${chartData.scaleMax})` : `Skala 0 – ${sc}`}</option>`).join('')}
            </select>
            <select id="ops-atk-scope" class="input" aria-label="Scope grafik">
              <option value="both" ${scopeVal === 'both' ? 'selected' : ''}>Gabungan (Global + Per Departemen)</option>
              <option value="global" ${scopeVal === 'global' ? 'selected' : ''}>Departemen Global</option>
              <option value="per_dept" ${scopeVal === 'per_dept' ? 'selected' : ''}>Per Departemen</option>
            </select>
            ${scopeVal !== 'global' ? `
              <select id="ops-atk-chart-dept" class="input" aria-label="Filter departemen grafik">
                <option value="ALL" ${chartDept === 'ALL' ? 'selected' : ''}>Semua Departemen (${depts.length})</option>
                ${depts.map(d => `<option value="${esc(d)}" ${chartDept === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}
              </select>
            ` : ''}
          </div>
        </div>
        <div class="atk-charts-grid">
          ${seriesCards.map(sr => `
            <div class="atk-chart-card">
              <div class="atk-chart-head">
                <b>${esc(sr.title)}</b>
                <span class="pill">${sr.totalQty} Total Keluar</span>
              </div>
              <div class="atk-chart-body">
                ${renderAtkBarChartSvg(sr, chartData.scaleMax, chartData.ticks)}
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Report ATK</h2>
          </div>
        </div>
        <div class="tab-bar" role="tablist" style="margin-top:10px">
          <button type="button" class="tab-btn ${activeTab === 'periodik' ? 'active' : ''}" data-atk-tab="periodik">1. Report Stock Periodik</button>
          <button type="button" class="tab-btn ${activeTab === 'dept_out' ? 'active' : ''}" data-atk-tab="dept_out">2. Barang Keluar Per Departemen</button>
          <button type="button" class="tab-btn ${activeTab === 'favorites' ? 'active' : ''}" data-atk-tab="favorites">3. Barang Terfavorit</button>
          <button type="button" class="tab-btn ${activeTab === 'chart' ? 'active' : ''}" data-atk-tab="chart">4. Grafik Penggunaan per Departemen</button>
        </div>
      </div>
      ${tabBodyHtml}
    </div>
  `;

  if (activeTab === 'periodik' && periodikPaged) {
    renderChunkedRows(
      host.querySelector('#ops-atk-periodik-tbody'),
      periodikPaged.items,
      renderPeriodikRowHtml,
      { initialCount: 25, chunkSize: 30, emptyHtml: '<tr><td colspan="7" class="empty">Tidak ada data item ATK.</td></tr>' }
    );
  } else if (activeTab === 'dept_out') {
    renderChunkedRows(
      host.querySelector('#ops-atk-dept-tbody'),
      initialFilteredDeptOut,
      renderDeptOutRowHtml,
      { initialCount: 25, chunkSize: 30, emptyHtml: `<tr><td colspan="${depts.length + 3}" class="empty">Tidak ada data item ATK.</td></tr>` }
    );
  } else if (activeTab === 'favorites') {
    renderChunkedRows(
      host.querySelector('#ops-atk-fav-tbody'),
      initialFavRows,
      renderFavRowHtml,
      { initialCount: 25, chunkSize: 30, emptyHtml: `<tr><td colspan="${depts.length + 4}" class="empty">Tidak ada data barang terfavorit.</td></tr>` }
    );
  }

  host.querySelectorAll('[data-atk-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      host.dataset.atkReportTab = btn.dataset.atkTab;
      host.dataset.atkPage = '1';
      renderStationeryStockView(host, ctx);
    });
  });

  host.querySelector('#ops-atk-rep-month')?.addEventListener('change', e => {
    host.dataset.atkRepMonth = e.target.value || currentMonthKey;
    host.dataset.atkPage = '1';
    renderStationeryStockView(host, ctx);
  });

  host.querySelector('#ops-atk-topn')?.addEventListener('change', e => {
    if (activeTab === 'favorites') {
      host.dataset.atkFavTopN = e.target.value || 'all';
    } else {
      host.dataset.atkTopN = e.target.value || '10';
    }
    renderStationeryStockView(host, ctx);
  });

  host.querySelector('#ops-atk-scale')?.addEventListener('change', e => {
    host.dataset.atkScaleMax = e.target.value || '0';
    renderStationeryStockView(host, ctx);
  });

  host.querySelector('#ops-atk-scope')?.addEventListener('change', e => {
    host.dataset.atkChartScope = e.target.value || 'both';
    renderStationeryStockView(host, ctx);
  });

  host.querySelector('#ops-atk-chart-dept')?.addEventListener('change', e => {
    host.dataset.atkChartDept = e.target.value || 'ALL';
    renderStationeryStockView(host, ctx);
  });

  const paintAtkSearchBody = () => {
    const q = (host.dataset.atkSearch || '').trim().toLowerCase();
    if (activeTab === 'periodik') {
      const filtered = enrichedPeriodik.filter(r =>
        !q || r.item_name.toLowerCase().includes(q) || r.item_code.toLowerCase().includes(q)
      );
      const pg = Number(host.dataset.atkPage || 1) || 1;
      const szRaw = host.dataset.atkPageSize || 'all';
      const sz = szRaw === 'all' ? 'all' : (Number(szRaw) || 'all');
      const nextPaged = paginateRows(filtered, pg, sz);
      const tbody = host.querySelector('#ops-atk-periodik-tbody');
      if (tbody) {
        renderChunkedRows(tbody, nextPaged.items, renderPeriodikRowHtml, {
          initialCount: 25,
          chunkSize: 30,
          emptyHtml: '<tr><td colspan="7" class="empty">Tidak ada data item ATK.</td></tr>'
        });
      }
      const pagerEl = host.querySelector('#ops-stk-pager');
      if (pagerEl) {
        pagerEl.innerHTML = buildOpsPaginationHtml(nextPaged);
        bindOpsPagination(pagerEl, nextPaged, (nextPage, nextSize) => {
          host.dataset.atkPage = String(nextPage);
          host.dataset.atkPageSize = String(nextSize);
          paintAtkSearchBody();
        });
      }
    } else if (activeTab === 'dept_out') {
      const filtered = report.deptOutReport.rows.filter(r =>
        !q || r.item_name.toLowerCase().includes(q) || r.item_code.toLowerCase().includes(q)
      );
      const tbody = host.querySelector('#ops-atk-dept-tbody');
      if (tbody) {
        renderChunkedRows(tbody, filtered, renderDeptOutRowHtml, {
          initialCount: 25,
          chunkSize: 30,
          emptyHtml: `<tr><td colspan="${depts.length + 3}" class="empty">Tidak ada data item ATK.</td></tr>`
        });
      }
    }
  };

  let atkTimer = null;
  host.querySelector('#ops-atk-search')?.addEventListener('input', e => {
    host.dataset.atkSearch = e.target.value || '';
    host.dataset.atkPage = '1';
    clearTimeout(atkTimer);
    atkTimer = setTimeout(() => paintAtkSearchBody(), 120);
  });

  if (periodikPaged) {
    bindOpsPagination(host.querySelector('#ops-stk-pager'), periodikPaged, (nextPage, nextSize) => {
      host.dataset.atkPage = String(nextPage);
      host.dataset.atkPageSize = String(nextSize);
      paintAtkSearchBody();
    });
  }

  host.querySelector('#ops-atk-rep-xlsx')?.addEventListener('click', async () => {
    const labelMonth = periodMonth === 'ALL' ? 'Global' : periodMonth;
    if (activeTab === 'periodik') {
      const aoa = [
        ['No', 'Nama Item', 'Stock Awal', 'Masuk', 'Keluar', 'Saldo Akhir', 'Frekuensi'],
        ...enrichedPeriodik.map(r => [r.no, r.item_name, r.openingStock, r.inQty, r.outQty, r.closingStock, r.frequency])
      ];
      await exportSheetXlsx(`Report_Stock_Periodik_${labelMonth}.xlsx`, 'Stock Periodik', aoa);
    } else if (activeTab === 'dept_out') {
      const aoa = [
        ['No', 'Nama Item', ...depts, 'Total'],
        ...report.deptOutReport.rows.map(r => [r.no, r.item_name, ...depts.map(d => r.byDept[d] || 0), r.total]),
        ['', 'TOTAL', ...depts.map(d => report.deptOutReport.totalsByDept[d] || 0), report.deptOutReport.grandTotal]
      ];
      await exportSheetXlsx(`Report_Keluar_Per_Departemen_${labelMonth}.xlsx`, 'Keluar Per Dept', aoa);
    } else if (activeTab === 'favorites') {
      const favRows = sliceTopFavoriteItems(report.favoriteItems, topNVal);
      const aoa = [
        ['Rank', 'Item', 'Total Qty Keluar', 'Satuan', ...depts],
        ...favRows.map(r => [r.rank, r.item_name, r.totalOut, r.unit, ...depts.map(d => r.byDept[d] || 0)])
      ];
      await exportSheetXlsx(`Barang_Terfavorit_${labelMonth}.xlsx`, 'Barang Terfavorit', aoa);
    }
  });
}

function formatIndoLongDate(iso = '') {
  return formatDmyDash(iso || getLocalTodayIso());
}

async function buildPurchaseRequisitionPrintPagesHtml({ draft, reqRows, periodWindow, stationerySettings }) {
  const [{ buildPurchaseRequisitionPrintData }, { renderTwoSignatoriesHtml }] = await Promise.all([
    loadStationeryLogicModule(),
    loadDriverReportsModule()
  ]);
  const { meta, purchaseItems, attachmentItems } = buildPurchaseRequisitionPrintData({
    draft: {
      ...draft,
      periodLabel: periodWindow.periodLabel,
      dateRangeLabel: periodWindow.dateRangeLabel
    },
    reqRows,
    stationerySettings
  });

  const buyBodyHtml = purchaseItems.length
    ? purchaseItems.map(item => `
        <tr>
          <td class="c">${item.no}</td>
          <td class="c nowrap">${esc(item.item_code)}</td>
          <td>${esc(item.item_name)}</td>
          <td class="c nowrap">${esc(item.purchaseQty)}</td>
          <td class="c nowrap">${esc(item.unit)}</td>
        </tr>
      `).join('')
    : '<tr><td colspan="5" class="c">Belum ada item dengan Purchase Qty &gt; 0.</td></tr>';

  const buyFootHtml = purchaseItems.length
    ? `
      <tfoot>
        <tr>
          <th colspan="3" class="c">TOTAL ITEM DIBELI</th>
          <th class="c">${purchaseItems.length}</th>
          <th class="c">ITEM</th>
        </tr>
      </tfoot>
    `
    : '';

  const dateLine = `${esc(meta.locationLabel)}, ${esc(formatIndoLongDate(meta.docDate))}`;
  const renderPrSigFooter = footerClass => meta.showApprovedSignature
    ? `
      <div class="${footerClass}">
        <div class="drv-pdf-sig-col">
          <div class="drv-pdf-loc">${dateLine}</div>
          <div class="drv-pdf-sig-role">${esc(meta.preparedLabel || 'Dibuat oleh,')}</div>
          <div class="drv-pdf-sig-space"></div>
          <div class="drv-pdf-sig-name">${esc(meta.preparedBy.name || '-')}</div>
          <div class="drv-pdf-sig-title">${esc(meta.preparedBy.title || '')}</div>
        </div>
        <div class="drv-pdf-sig-col drv-pdf-sig-right">
          <div class="drv-pdf-loc">&nbsp;</div>
          <div class="drv-pdf-sig-role">${esc(meta.approvedLabel || 'Menyetujui,')}</div>
          <div class="drv-pdf-sig-space"></div>
          <div class="drv-pdf-sig-name">${esc(meta.approvedBy.name || '-')}</div>
          <div class="drv-pdf-sig-title">${esc(meta.approvedBy.title || '')}</div>
        </div>
      </div>
    `
    : `
      <div class="${footerClass}">
        <div class="drv-pdf-sig-col">
          <div class="drv-pdf-loc">${dateLine}</div>
          <div class="drv-pdf-sig-role">${esc(meta.preparedLabel || 'Dibuat oleh,')}</div>
          <div class="drv-pdf-sig-space"></div>
          <div class="drv-pdf-sig-name">${esc(meta.preparedBy.name || '-')}</div>
          <div class="drv-pdf-sig-title">${esc(meta.preparedBy.title || '')}</div>
        </div>
      </div>
    `;

  const prNoLabel = draft?.status === 'posted' ? 'NO. PR' : 'NO. DRAFT';
  const page1Html = `
    <div class="drv-pdf-sheet atk-pr-sheet atk-pr-main-sheet pkwt-print-sheet">
      <div class="atk-pr-main-header">
        <div>PT. MITRA BINAMANDIRI MAKMUR</div>
        <div>${esc(meta.prTitle)}</div>
      </div>
      <table class="atk-pr-main-table">
        <colgroup>
          <col style="width:6.5%">
          <col style="width:15.5%">
          <col style="width:51.5%">
          <col style="width:13.5%">
          <col style="width:13%">
        </colgroup>
        <thead>
          <tr>
            <th>No</th>
            <th>Kode Material</th>
            <th>Nama Item</th>
            <th>Purchase<br>Qty</th>
            <th>Unit</th>
          </tr>
        </thead>
        <tbody>${buyBodyHtml}</tbody>
        ${buyFootHtml}
      </table>
      ${renderPrSigFooter('atk-pr-main-footer')}
    </div>
  `;

  const attachRowsHtml = attachmentItems.length
    ? attachmentItems.map(r => `
          <tr>
            <td class="c">#${r.priority ?? r.rank ?? '-'}</td>
            <td>${esc(r.item_name)}</td>
            <td class="num">${r.currentStock ?? 0}</td>
            <td class="num"><b>${r.periodRequirement ?? 0}</b></td>
            <td class="num">${r.minStock ?? 0}</td>
            <td class="num">${r.warehouseCapacity > 0 ? r.warehouseCapacity : 'Tak Terbatas'}</td>
            <td class="c">${esc(r.unit)}</td>
            <td class="num"><b>${r.suggestedPurchaseQty ?? 0}</b></td>
            <td class="c">${esc(r.purchaseUnit)}</td>
            <td class="nowrap">${esc(r.frequency)}</td>
            <td class="num"><b>${r.decisionQty !== '' ? esc(r.decisionQty) : ''}</b></td>
            <td class="c">${esc(r.purchaseUnit)}</td>
          </tr>
        `).join('')
    : '<tr><td colspan="12" class="c">Tidak ada barang dengan suggestion &gt; 0 pada lampiran ini.</td></tr>';

  const page2Html = `
    <div class="atk-pr-attach-sheet pkwt-print-sheet">
      <div class="drv-pdf-header atk-pr-header">
        <div>PT. MITRA BINAMANDIRI MAKMUR</div>
        <div class="atk-pr-doc-title">${esc(meta.attachmentTitle)}</div>
        <div class="drv-pdf-header-line"><span class="drv-pdf-header-lbl">${prNoLabel}</span>: ${esc(meta.draftCode)} — ${esc(meta.title)}</div>
        <div class="drv-pdf-header-line"><span class="drv-pdf-header-lbl">PERIODE KEBUTUHAN</span>: ${esc(periodWindow.periodLabel)} (${esc(periodWindow.dateRangeLabel)})</div>
      </div>
      <table class="drv-pdf-table">
        <thead>
          <tr>
            <th style="width:44px">Priority</th>
            <th>Nama Item</th>
            <th style="width:52px">Stok Saat ini</th>
            <th style="width:68px">${esc(periodWindow.requirementColumnLabel || 'Kebutuhan')}</th>
            <th style="width:52px">Stok Minimal</th>
            <th style="width:62px">Kapasitas Gudang</th>
            <th style="width:46px">Satuan</th>
            <th style="width:60px">Saran Pembelian (Qty)</th>
            <th style="width:60px">Satuan Pembelian</th>
            <th style="width:94px">Keterangan</th>
            <th style="width:62px">Keputusan Pembelian</th>
            <th style="width:46px">Satuan</th>
          </tr>
        </thead>
        <tbody>${attachRowsHtml}</tbody>
      </table>
      ${renderPrSigFooter('drv-pdf-footer')}
    </div>
  `;

  return {
    title: `${meta.prTitle} — ${meta.draftCode}`,
    pagesHtml: `${page1Html}${page2Html}`
  };
}

export async function renderStationeryReportsView(host, ctx) {
  const [state, {
    normalizeStationeryPrRecords,
    buildNextPrDraftCode,
    buildPurchasePlanSuggestions,
    buildStationeryReports,
    normalizeStationeryItems,
    sliceTopFavoriteItems,
    buildPurchaseRequisitionWorkspaceRows,
    filterStationeryPrRecords,
    buildPostedPrRecord,
    unpostPrRecord,
    buildPurchaseRequisitionXlsxSheets
  }] = await Promise.all([
    loadOpsState(ctx, false, { domain: 'stationery' }),
    loadStationeryLogicModule()
  ]);
  const allEmployees = getAllKnownEmployees(ctx);
  const stkCfg = state.settings.stationery;
  const prCfg = stkCfg.prConfig || DEFAULT_OPS_SETTINGS.stationery.prConfig;
  const isRootAdmin = Boolean(ctx?.profile?.isRootAdmin || isRootAdminAccount(ctx?.profile || {}));
  const purchasePeriod = host.dataset.atkPlanPeriod || stkCfg.purchaseHorizon || '1w';
  const topNVal = host.dataset.atkPlanTopN || 'all';
  const searchQ = (host.dataset.atkPlanSearch || '').trim().toLowerCase();
  let prSearchQuery = host.dataset.atkPrSearch || '';
  const mode = host.dataset.atkPlanMode === 'requisition' ? 'requisition' : 'list';
  const activeCard = host.dataset.atkPlanCard === 'history' ? 'history' : 'suggestion';
  const prRecords = normalizeStationeryPrRecords(state.stationeryPrDrafts);
  const prById = new Map(prRecords.map(d => [String(d.id), d]));

  const resolveEmpDefault = (nikCandidate, nameCandidate, fallbackTitle) => {
    const found = allEmployees.find(e =>
      (nikCandidate && compactNik(e.employee_no) === compactNik(nikCandidate)) ||
      (nameCandidate && String(e.full_name || '').trim().toUpperCase().includes(String(nameCandidate).trim().toUpperCase()))
    );
    return {
      nik: found?.employee_no || nikCandidate || '',
      name: found?.full_name || nameCandidate || '',
      title: found?.position || fallbackTitle || ''
    };
  };

  if (!host._prWorkingDraft) {
    const prepDef = resolveEmpDefault(prCfg.defaultPreparedNik, prCfg.defaultPreparedName, prCfg.defaultPreparedTitle);
    const appDef = resolveEmpDefault(prCfg.defaultApprovedNik, prCfg.defaultApprovedName, prCfg.defaultApprovedTitle);
    const todayIso = getLocalTodayIso();
    host._prWorkingDraft = {
      id: '',
      status: 'draft',
      draftCode: buildNextPrDraftCode(prRecords, prCfg.draftPrefix || 'PR', todayIso),
      title: prCfg.defaultDraftTitle || 'Purchase Requisition ATK',
      docDate: todayIso,
      locationLabel: prCfg.locationLabel || 'Pasuruan',
      preparedBy: prepDef,
      approvedBy: appDef,
      manualItemIds: [],
      rowOverrides: structuredClone(state.stationeryPlanManual || {}),
      snapshotRows: []
    };
  }
  const editingDecisionIds = host._prEditingDecisionIds || (host._prEditingDecisionIds = new Set());
  const isWorkingPosted = host._prWorkingDraft?.status === 'posted';

  let _lazyPlan = null;
  const getPlanLazy = () => {
    if (!_lazyPlan) {
      _lazyPlan = buildPurchasePlanSuggestions({
        items: state.stationeryItems,
        ledger: state.stationeryMovements,
        purchasePeriod,
        referenceDate: new Date(),
        manualOverrides: mode === 'requisition'
          ? (host._prWorkingDraft.rowOverrides || {})
          : (state.stationeryPlanManual || {}),
        settings: state.settings
      });
    }
    return _lazyPlan;
  };

  let stockPeriodikByIdCache = null;
  const getStockPeriodikById = () => {
    if (!stockPeriodikByIdCache) {
      const currentStockReport = buildStationeryReports({
        items: normalizeStationeryItems(state.stationeryItems),
        ledger: state.stationeryMovements,
        monthKey: getLocalCurrentMonthKey(),
        settings: state.settings
      });
      stockPeriodikByIdCache = new Map(currentStockReport.stockPeriodik.map(s => [String(s.id), s]));
    }
    return stockPeriodikByIdCache;
  };

  const plan = (mode === 'requisition' || activeCard === 'suggestion') ? getPlanLazy() : null;
  const suggestionCount = plan
    ? plan.rows.length
    : normalizeStationeryItems(state.stationeryItems).length;
  const sliced = plan ? sliceTopFavoriteItems(plan.rows, topNVal) : [];
  const visibleSuggestionRows = plan
    ? (searchQ
        ? sliced.filter(r => r.item_name.toLowerCase().includes(searchQ) || r.item_code.toLowerCase().includes(searchQ))
        : sliced)
    : [];

  const reqData = mode === 'requisition'
    ? buildPurchaseRequisitionWorkspaceRows({
        planRows: plan.rows,
        manualItemIds: host._prWorkingDraft.manualItemIds || [],
        rowOverrides: host._prWorkingDraft.rowOverrides || {},
        stationerySettings: stkCfg,
        defaultDecisionToSuggestion: true,
        stockPeriodikById: getStockPeriodikById()
      })
    : null;
  const hasSnapshotRows = isWorkingPosted && Array.isArray(host._prWorkingDraft.snapshotRows) && host._prWorkingDraft.snapshotRows.length > 0;
  const visibleReqRows = mode === 'requisition'
    ? (hasSnapshotRows ? host._prWorkingDraft.snapshotRows : reqData.rows)
    : [];
  const displayWindowDateRange = isWorkingPosted && host._prWorkingDraft.dateRangeLabel
    ? host._prWorkingDraft.dateRangeLabel
    : (plan?.window?.dateRangeLabel || '');

  const persistPrDrafts = async nextRecords => {
    const normalized = normalizeStationeryPrRecords(nextRecords);
    state.stationeryPrDrafts = normalized;
    saveStoredPrDrafts(normalized);
    if (ctx.isDemoMode) {
      saveDemoOpsState(state);
    } else if (ctx.supabase) {
      const { error } = await savePortalSettingsBatch(ctx.supabase, [{ key: STATIONERY_PR_DRAFTS_KEY, value: normalized }]);
      if (error) throw error;
      syncOpsStateCache(state, ctx);
    }
    return normalized;
  };

  const renderPrHistoryRowHtml = d => {
    const isPosted = d.status === 'posted';
    const statusBadge = isPosted
      ? '<span class="status-pill green">posted</span>'
      : '<span class="status-pill gold">draft</span>';
    const periodText = [d.periodLabel || d.purchasePeriod || '-', d.dateRangeLabel].filter(Boolean).join(' · ');
    const actionBtns = isPosted
      ? `
          <button type="button" class="btn btn-sm btn-secondary atk-draft-open" data-id="${esc(d.id)}">Detail</button>
          <button type="button" class="btn btn-sm btn-secondary atk-draft-print" data-id="${esc(d.id)}">Print PR</button>
          <button type="button" class="btn btn-sm btn-secondary atk-draft-xlsx" data-id="${esc(d.id)}">Export XLSX</button>
          ${isRootAdmin ? `<button type="button" class="btn btn-sm btn-secondary atk-pr-unpost" data-id="${esc(d.id)}">Unpost</button>` : ''}
        `
      : `
          <button type="button" class="btn btn-sm btn-secondary atk-draft-open" data-id="${esc(d.id)}">Edit</button>
          <button type="button" class="btn btn-sm btn-secondary atk-draft-print" data-id="${esc(d.id)}">Print PR</button>
          <button type="button" class="btn btn-sm btn-secondary atk-draft-xlsx" data-id="${esc(d.id)}">Export XLSX</button>
          <button type="button" class="btn btn-sm btn-secondary atk-draft-delete" data-id="${esc(d.id)}">Hapus</button>
        `;
    return `
      <tr data-pr-id="${esc(d.id)}" class="emp-row-clickable">
        <td class="nowrap"><code>${esc(d.draftCode)}</code></td>
        <td class="nowrap" data-sort-value="${esc(d.docDate || '')}">${esc(formatDmyDash(d.docDate, '-'))}</td>
        <td>
          <b>${esc(d.title)}</b>
          <small class="table-subline">${esc(periodText)}</small>
        </td>
        <td class="num nowrap"><b>${Number(d.buyItemCount || 0)}</b> / ${Number(d.attachedItemCount || 0)} item</td>
        <td class="c nowrap">${statusBadge}</td>
        <td class="nowrap"><div class="row-actions">${actionBtns}</div></td>
      </tr>
    `;
  };

  const renderPrDecisionCellHtml = r => {
    if (isWorkingPosted) {
      return `
        <div class="atk-pr-decision-wrap">
          <span class="atk-pr-decision-val${r.isDecisionAdjusted ? ' is-adjusted' : ''}"><b>${esc(r.decisionQty)}</b></span>
        </div>
      `;
    }
    const isEditing = editingDecisionIds.has(String(r.id));
    if (isEditing) {
      return `
        <div class="atk-pr-decision-wrap is-editing">
          <input type="number" min="0" step="1" class="input atk-plan-input ops-plan-dec-inp" data-item-id="${esc(r.id)}" data-sug="${esc(r.suggestedPurchaseQty)}" value="${esc(r.decisionQty)}" aria-label="Purchase decision untuk ${esc(r.item_name)}">
          <button type="button" class="btn btn-xs btn-secondary ops-pr-adjust-done" data-adjust-done="${esc(r.id)}">OK</button>
        </div>
      `;
    }
    return `
      <div class="atk-pr-decision-wrap">
        <span class="atk-pr-decision-val${r.isDecisionAdjusted ? ' is-adjusted' : ''}"><b>${esc(r.decisionQty)}</b></span>
        <button type="button" class="btn btn-xs btn-secondary ops-pr-adjust-btn" data-adjust-item="${esc(r.id)}">Sesuaikan Pembelian</button>
      </div>
    `;
  };

  const freqClass = f => {
    if (f === (stkCfg.frequencyTiers?.veryFastLabel || 'Very Fast Moving')) return 'green';
    if (f === (stkCfg.frequencyTiers?.fastLabel || 'Fast Moving')) return 'teal';
    if (f === (stkCfg.frequencyTiers?.slowLabel || 'Slow Moving')) return 'gold';
    return 'muted';
  };

  const renderReqRowHtml = r => `
    <tr data-plan-id="${esc(r.id)}">
      <td class="col-tight c nowrap">
        <b>#${r.priority ?? r.rank}</b>
        ${(!isWorkingPosted && r.isManualAdded) ? `<button type="button" class="btn btn-xs btn-secondary pr-manual-remove" data-item-id="${esc(r.id)}" title="Keluarkan item manual" style="margin-left:4px;padding:1px 6px">×</button>` : ''}
      </td>
      <td class="col-item"><b>${esc(r.item_name)}</b>${r.frequencyMultiplier === 1.5 ? ' <span class="pill teal">×1.5</span>' : ''}</td>
      <td class="num col-tight col-num-fit">${r.currentStock}</td>
      <td class="num col-tight col-num-fit"><b>${r.periodRequirement}</b></td>
      <td class="num col-tight col-num-fit">${r.minStock}</td>
      <td class="num col-tight col-num-fit">${r.warehouseCapacity > 0 ? r.warehouseCapacity : '<span class="ops-muted">Tak Terbatas</span>'}</td>
      <td class="col-tight col-unit-fit">${esc(r.unit)}</td>
      <td class="num col-tight col-num-fit"><b>${r.suggestedPurchaseQty}</b></td>
      <td class="col-tight col-unit-fit">${esc(r.purchaseUnit)}</td>
      <td class="col-tight col-freq-fit"><span class="status-pill ${freqClass(r.frequency)}">${esc(r.frequency)}</span></td>
      <td class="num col-tight atk-pr-decision-cell" data-dec-cell="${esc(r.id)}">${renderPrDecisionCellHtml(r)}</td>
      <td class="col-tight col-unit-fit">${esc(r.purchaseUnit)}</td>
    </tr>
  `;

  const renderPlanSuggestionRowHtml = r => `
    <tr data-plan-id="${esc(r.id)}">
      <td class="col-tight c"><b>#${r.priority ?? r.rank}</b></td>
      <td class="col-item"><b>${esc(r.item_name)}</b>${r.frequencyMultiplier === 1.5 ? ' <span class="pill teal">×1.5</span>' : ''}</td>
      <td class="num col-tight col-num-fit">${r.currentStock}</td>
      <td class="num col-tight col-num-fit"><b>${r.periodRequirement}</b></td>
      <td class="num col-tight col-num-fit">${r.minStock}</td>
      <td class="num col-tight col-num-fit">${r.warehouseCapacity > 0 ? r.warehouseCapacity : '<span class="ops-muted">Tak Terbatas</span>'}</td>
      <td class="col-tight col-unit-fit">${esc(r.unit)}</td>
      <td class="num col-tight col-num-fit"><b>${r.suggestedPurchaseQty}</b></td>
      <td class="col-tight col-unit-fit">${esc(r.purchaseUnit)}</td>
      <td class="col-tight col-freq-fit"><span class="status-pill ${freqClass(r.frequency)}">${esc(r.frequency)}</span></td>
    </tr>
  `;

  let filteredPrRecords = [];
  if (mode === 'requisition') {
    const workingStatusPill = isWorkingPosted
      ? '<span class="status-pill green">posted</span>'
      : '<span class="status-pill gold">draft</span>';
    const editorButtonsHtml = isWorkingPosted
      ? `
          <button type="button" class="btn btn-secondary" id="ops-pr-back">&larr; Kembali ke Suggestion</button>
          ${isRootAdmin ? '<button type="button" class="btn btn-secondary" id="ops-pr-unpost">Unpost</button>' : ''}
          <button type="button" class="btn btn-secondary" id="ops-pr-xlsx">Export XLSX</button>
          <button type="button" class="btn btn-primary" id="ops-pr-print">Print Purchase Requisition</button>
        `
      : `
          <button type="button" class="btn btn-secondary" id="ops-pr-back">&larr; Kembali ke Suggestion</button>
          ${host._prWorkingDraft?.id ? '<button type="button" class="btn btn-danger" id="ops-pr-delete-draft">Hapus</button>' : ''}
          <button type="button" class="btn btn-secondary" id="ops-pr-save-draft">Simpan Draft</button>
          <button type="button" class="btn btn-primary" id="ops-pr-post">Posting PR</button>
          <button type="button" class="btn btn-secondary" id="ops-pr-xlsx">Export XLSX</button>
          <button type="button" class="btn btn-secondary" id="ops-pr-print">Print Purchase Requisition</button>
        `;
    const disableManualAdd = isWorkingPosted || !reqData.availableToAdd.length;

    host.innerHTML = `
      <div class="ops-stack">
        <div class="card ops-card">
          <div class="ops-head">
            <div>
              <h2>Plan Purchase Requisition</h2>
              <div style="margin-top:4px;display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <code class="atk-pr-draft-code">${esc(host._prWorkingDraft.draftCode)}</code>
                ${workingStatusPill}
              </div>
            </div>
            <div class="ops-actions">
              ${editorButtonsHtml}
            </div>
          </div>

          <div class="ops-form-grid atk-pr-controls-grid" style="margin-top:12px">
            <label class="ops-field">
              <span>Purchase Period</span>
              <select id="ops-plan-period" class="input" ${isWorkingPosted ? 'disabled' : ''}>
                <option value="1w" ${purchasePeriod === '1w' ? 'selected' : ''}>Weekly</option>
                <option value="2w" ${purchasePeriod === '2w' ? 'selected' : ''}>Bi-Weekly (2 Weeks)</option>
                <option value="1m" ${purchasePeriod === '1m' ? 'selected' : ''}>Monthly</option>
              </select>
            </label>
            <label class="ops-field atk-plan-window-field">
              <span>Planning Window</span>
              <input type="text" class="input atk-plan-window-input" value="${esc(displayWindowDateRange)}" readonly>
            </label>
            <div class="ops-field">
              <span>Tambah Item Manual</span>
              <div class="atk-pr-add-manual">
                <select id="pr-manual-item-sel" class="input" ${disableManualAdd ? 'disabled' : ''}>
                  ${isWorkingPosted
                    ? '<option value="">PR sudah di-post</option>'
                    : (reqData.availableToAdd.length
                        ? '<option value="">-- Pilih item untuk ditambah --</option>' + reqData.availableToAdd.map(r => `<option value="${esc(r.id)}">Rank #${r.favRank ?? r.rank} · ${esc(r.item_name)} (Stok: ${r.currentStock} ${esc(r.unit)})</option>`).join('')
                        : '<option value="">Semua item sudah masuk daftar</option>')}
                </select>
                <button type="button" class="btn btn-secondary" id="pr-manual-item-add" ${disableManualAdd ? 'disabled' : ''}>+ Tambah</button>
              </div>
            </div>
          </div>
        </div>

        <div class="card ops-card">
          <div class="table-wrap atk-compact-wrap">
            <table class="atk-pr-table atk-compact-table">
              <thead>
                <tr>
                  <th class="col-tight c">Priority</th>
                  <th class="col-item">Nama Item</th>
                  <th class="num col-tight col-num-fit">Stok Saat ini</th>
                  <th class="num col-tight col-num-fit">${esc(plan.window.requirementColumnLabel)}</th>
                  <th class="num col-tight col-num-fit">Stok Minimal</th>
                  <th class="num col-tight col-num-fit">Kapasitas Gudang</th>
                  <th class="col-tight col-unit-fit">Satuan</th>
                  <th class="num col-tight col-num-fit">Saran Pembelian (Qty)</th>
                  <th class="col-tight col-unit-fit">Satuan Pembelian</th>
                  <th class="col-tight col-freq-fit">Keterangan</th>
                  <th class="num col-tight">Keputusan Pembelian</th>
                  <th class="col-tight col-unit-fit">Satuan</th>
                </tr>
              </thead>
              <tbody id="ops-pr-req-tbody"></tbody>
            </table>
          </div>
        </div>
      </div>
    `;
    renderChunkedRows(
      host.querySelector('#ops-pr-req-tbody'),
      visibleReqRows,
      renderReqRowHtml,
      { initialCount: 25, chunkSize: 35, emptyHtml: '<tr><td colspan="12" class="empty">Belum ada item pada Purchase Requisition.</td></tr>' }
    );
  } else {
    filteredPrRecords = activeCard === 'history' ? filterStationeryPrRecords(prRecords, prSearchQuery) : [];
    const activeBodyCardHtml = activeCard === 'history'
      ? `
        <div class="card ops-card">
          <div class="ops-head">
            <div>
              <h3>Purchase Requisition (<span id="ops-pr-history-count">${filteredPrRecords.length}</span>)</h3>
            </div>
            <div class="ops-actions">
              <input id="ops-pr-history-search" type="search" class="input" value="${esc(prSearchQuery)}" placeholder="Cari nomor PR, tanggal, judul, periode, status, item..." aria-label="Cari Purchase Requisition">
            </div>
          </div>
          <div class="table-wrap atk-grid-wrap" style="margin-top:12px">
            <table class="atk-grid-table">
              <thead>
                <tr>
                  <th>Nomor PR</th>
                  <th>Tanggal</th>
                  <th>Judul &amp; Periode</th>
                  <th class="num">Item Dibeli</th>
                  <th class="c">Status</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody id="ops-pr-history-tbody"></tbody>
            </table>
          </div>
        </div>
      `
      : `
        <div class="card ops-card">
          <div class="ops-head">
            <div>
              <h3>Purchase Plan Suggestion</h3>
            </div>
            <div class="ops-actions">
              <button type="button" class="btn btn-secondary" id="ops-srep-atk-print">Print Plan</button>
              <button type="button" class="btn btn-secondary" id="ops-srep-atk-xlsx">Export Excel</button>
            </div>
          </div>
          <div class="ops-form-grid" style="margin-top:10px">
            <label class="ops-field">
              <span>Purchase Period</span>
              <select id="ops-plan-period" class="input">
                <option value="1w" ${purchasePeriod === '1w' ? 'selected' : ''}>Weekly</option>
                <option value="2w" ${purchasePeriod === '2w' ? 'selected' : ''}>Bi-Weekly (2 Weeks)</option>
                <option value="1m" ${purchasePeriod === '1m' ? 'selected' : ''}>Monthly</option>
              </select>
            </label>
            <label class="ops-field atk-plan-window-field">
              <span>Next Planning Window</span>
              <input type="text" class="input atk-plan-window-input" id="ops-plan-window" value="${esc(plan.window.dateRangeLabel)}" readonly>
            </label>
            <label class="ops-field">
              <span>Show Rows</span>
              <select id="ops-plan-topn" class="input">
                <option value="all" ${topNVal === 'all' ? 'selected' : ''}>All Rows (${suggestionCount})</option>
                <option value="15" ${topNVal === '15' ? 'selected' : ''}>Top 15</option>
                <option value="25" ${topNVal === '25' ? 'selected' : ''}>Top 25</option>
                <option value="50" ${topNVal === '50' ? 'selected' : ''}>Top 50</option>
              </select>
            </label>
            <label class="ops-field">
              <span>Search Item</span>
              <input type="search" id="ops-plan-search" class="input" value="${esc(host.dataset.atkPlanSearch || '')}" placeholder="Filter item name...">
            </label>
          </div>
          <div class="table-wrap atk-compact-wrap" style="margin-top:12px">
            <table class="atk-compact-table">
              <thead>
                <tr>
                  <th class="col-tight c">Priority</th>
                  <th class="col-item">Nama Item</th>
                  <th class="num col-tight col-num-fit">Stok Saat ini</th>
                  <th class="num col-tight col-num-fit">${esc(plan.window.requirementColumnLabel)}</th>
                  <th class="num col-tight col-num-fit">Stok Minimal</th>
                  <th class="num col-tight col-num-fit">Kapasitas Gudang</th>
                  <th class="col-tight col-unit-fit">Satuan</th>
                  <th class="num col-tight col-num-fit">Saran Pembelian (Qty)</th>
                  <th class="col-tight col-unit-fit">Satuan Pembelian</th>
                  <th class="col-tight col-freq-fit">Keterangan</th>
                </tr>
              </thead>
              <tbody id="ops-plan-tbody"></tbody>
            </table>
          </div>
        </div>
      `;

    host.innerHTML = `
      <div class="ops-stack">
        <div class="card ops-card">
          <div class="ops-head">
            <div>
              <h2>Purchase Plan Suggestion</h2>
            </div>
            <div class="ops-actions">
              <button type="button" class="btn btn-primary" id="ops-pr-create-btn">+ Buat Plan Purchase Requisition</button>
            </div>
          </div>
          <div class="drv-report-cards" role="tablist" aria-label="Pilih tampilan Purchase Plan">
            <button type="button" class="drv-report-card ${activeCard === 'suggestion' ? 'is-active' : ''}" data-atk-plan-card="suggestion" role="tab" aria-selected="${activeCard === 'suggestion'}">
              <div class="drv-report-card-title">1. Purchase Plan Suggestion (${suggestionCount})</div>
            </button>
            <button type="button" class="drv-report-card ${activeCard === 'history' ? 'is-active' : ''}" data-atk-plan-card="history" role="tab" aria-selected="${activeCard === 'history'}">
              <div class="drv-report-card-title">2. Purchase Requisition (${prRecords.length})</div>
            </button>
          </div>
        </div>

        ${activeBodyCardHtml}
      </div>
    `;
  }

  host.querySelectorAll('[data-atk-plan-card]').forEach(btn => {
    btn.addEventListener('click', () => {
      host.dataset.atkPlanCard = btn.dataset.atkPlanCard === 'history' ? 'history' : 'suggestion';
      renderStationeryReportsView(host, ctx);
    });
  });

  if (mode === 'requisition' && !isWorkingPosted) {
    const manualSel = host.querySelector('#pr-manual-item-sel');
    if (manualSel) {
      enhanceSearchableSelect(manualSel, { placeholder: 'Ketik nama atau rank item ATK…' });
    }
  }

  host.querySelector('#ops-plan-period')?.addEventListener('change', e => {
    if (mode === 'requisition' && isWorkingPosted) return;
    host.dataset.atkPlanPeriod = e.target.value || '1w';
    renderStationeryReportsView(host, ctx);
  });

  host.querySelector('#ops-plan-topn')?.addEventListener('change', e => {
    host.dataset.atkPlanTopN = e.target.value || 'all';
    renderStationeryReportsView(host, ctx);
  });

  const planTbody = host.querySelector('#ops-plan-tbody');
  const paintPlanSearchBody = () => {
    if (!planTbody) return;
    const q = (host.dataset.atkPlanSearch || '').trim().toLowerCase();
    const rows = q
      ? sliced.filter(r => r.item_name.toLowerCase().includes(q) || r.item_code.toLowerCase().includes(q))
      : sliced;
    renderChunkedRows(planTbody, rows, renderPlanSuggestionRowHtml, {
      initialCount: 25,
      chunkSize: 35,
      emptyHtml: '<tr><td colspan="10" class="empty">No items match the current filter.</td></tr>'
    });
  };
  if (planTbody) paintPlanSearchBody();

  let planSearchTimer = null;
  host.querySelector('#ops-plan-search')?.addEventListener('input', e => {
    host.dataset.atkPlanSearch = e.target.value || '';
    clearTimeout(planSearchTimer);
    planSearchTimer = setTimeout(() => paintPlanSearchBody(), 120);
  });

  const prHistoryTbody = host.querySelector('#ops-pr-history-tbody');
  const prHistoryCountEl = host.querySelector('#ops-pr-history-count');
  const paintPrHistoryBody = list => renderChunkedRows(prHistoryTbody, list, renderPrHistoryRowHtml, {
    initialCount: 25,
    chunkSize: 35,
    emptyHtml: `<tr><td colspan="6" class="empty">${prSearchQuery.trim() ? 'Tidak ada Purchase Requisition yang cocok dengan pencarian.' : 'Belum ada Purchase Requisition.'}</td></tr>`
  });
  if (prHistoryTbody) paintPrHistoryBody(filteredPrRecords);

  let prSearchTimer = null;
  host.querySelector('#ops-pr-history-search')?.addEventListener('input', e => {
    prSearchQuery = e.target.value || '';
    host.dataset.atkPrSearch = prSearchQuery;
    clearTimeout(prSearchTimer);
    prSearchTimer = setTimeout(() => {
      const nextFiltered = filterStationeryPrRecords(prRecords, prSearchQuery);
      paintPrHistoryBody(nextFiltered);
      if (prHistoryCountEl) prHistoryCountEl.textContent = String(nextFiltered.length);
    }, 120);
  });

  host.querySelector('#ops-pr-create-btn')?.addEventListener('click', () => {
    const prepDef = resolveEmpDefault(prCfg.defaultPreparedNik, prCfg.defaultPreparedName, prCfg.defaultPreparedTitle);
    const appDef = resolveEmpDefault(prCfg.defaultApprovedNik, prCfg.defaultApprovedName, prCfg.defaultApprovedTitle);
    const todayIso = getLocalTodayIso();
    const planWin = getPlanLazy().window;
    host._prWorkingDraft = {
      id: '',
      status: 'draft',
      draftCode: buildNextPrDraftCode(prRecords, prCfg.draftPrefix || 'PR', todayIso),
      title: `${prCfg.defaultDraftTitle || 'Purchase Requisition ATK'} (${planWin.periodLabel})`,
      docDate: todayIso,
      locationLabel: prCfg.locationLabel || 'Pasuruan',
      preparedBy: prepDef,
      approvedBy: appDef,
      manualItemIds: [],
      rowOverrides: {},
      snapshotRows: []
    };
    host._prEditingDecisionIds = new Set();
    host.dataset.atkPlanMode = 'requisition';
    renderStationeryReportsView(host, ctx);
  });

  host.querySelector('#ops-pr-back')?.addEventListener('click', () => {
    host.dataset.atkPlanMode = 'list';
    host.dataset.atkPlanCard = 'suggestion';
    renderStationeryReportsView(host, ctx);
  });

  const wdRef = host._prWorkingDraft;
  const syncDraftWithPrConfig = target => {
    const prepDef = resolveEmpDefault(prCfg.defaultPreparedNik, prCfg.defaultPreparedName, prCfg.defaultPreparedTitle);
    const appDef = resolveEmpDefault(prCfg.defaultApprovedNik, prCfg.defaultApprovedName, prCfg.defaultApprovedTitle);
    return {
      ...target,
      draftCode: String(target.draftCode || '').trim() || buildNextPrDraftCode(prRecords, prCfg.draftPrefix || 'PR', target.docDate),
      title: String(target.title || '').trim() || `${prCfg.defaultDraftTitle || 'Purchase Requisition ATK'} (${getPlanLazy().window.periodLabel})`,
      docDate: target.docDate || getLocalTodayIso(),
      locationLabel: prCfg.locationLabel || target.locationLabel || 'Pasuruan',
      preparedBy: prepDef,
      approvedBy: appDef
    };
  };

  host.querySelector('#pr-manual-item-add')?.addEventListener('click', () => {
    if (isWorkingPosted) return;
    const itemId = host.querySelector('#pr-manual-item-sel')?.value;
    if (!itemId) return;
    if (!Array.isArray(wdRef.manualItemIds)) wdRef.manualItemIds = [];
    if (!wdRef.manualItemIds.includes(itemId)) wdRef.manualItemIds.push(itemId);
    renderStationeryReportsView(host, ctx);
  });

  // Row input bindings in Requisition mode (disabled once posted)
  const updateWorkingRow = (itemId, field, value) => {
    if (isWorkingPosted) return;
    if (!wdRef.rowOverrides) wdRef.rowOverrides = {};
    const prevRow = { ...(wdRef.rowOverrides[itemId] || {}) };
    if (field === 'minPurchase') {
      prevRow.minPurchase = Math.max(1, Number(value) || 1);
    } else if (field === 'decisionQty') {
      prevRow.decisionQty = value === '' ? '' : String(Math.max(0, Number(value) || 0));
    } else if (field === 'note') {
      prevRow.note = String(value || '');
    }
    wdRef.rowOverrides[itemId] = prevRow;
  };

  const reqRowById = new Map(visibleReqRows.map(r => [String(r.id), r]));
  const prTable = host.querySelector('.atk-pr-table');
  prTable?.addEventListener('click', e => {
    if (isWorkingPosted) return;
    const remBtn = e.target.closest('.pr-manual-remove');
    if (remBtn) {
      const id = remBtn.dataset.itemId;
      wdRef.manualItemIds = (wdRef.manualItemIds || []).filter(x => x !== id);
      renderStationeryReportsView(host, ctx);
      return;
    }
    const adjBtn = e.target.closest('.ops-pr-adjust-btn');
    if (adjBtn) {
      const itemId = String(adjBtn.dataset.adjustItem || '');
      const rowObj = reqRowById.get(itemId);
      const cell = adjBtn.closest('.atk-pr-decision-cell');
      if (!rowObj || !cell) return;
      editingDecisionIds.add(itemId);
      const curDec = wdRef.rowOverrides?.[itemId]?.decisionQty ?? rowObj.decisionQty;
      cell.innerHTML = renderPrDecisionCellHtml({ ...rowObj, decisionQty: curDec });
      const inp = cell.querySelector('.ops-plan-dec-inp');
      inp?.focus();
      inp?.select();
      return;
    }
    const doneBtn = e.target.closest('.ops-pr-adjust-done');
    if (doneBtn) {
      const itemId = String(doneBtn.dataset.adjustDone || '');
      const rowObj = reqRowById.get(itemId);
      const cell = doneBtn.closest('.atk-pr-decision-cell');
      if (!rowObj || !cell) return;
      editingDecisionIds.delete(itemId);
      const curDecRaw = wdRef.rowOverrides?.[itemId]?.decisionQty;
      const curDec = curDecRaw !== undefined && curDecRaw !== '' ? String(curDecRaw) : String(rowObj.suggestedPurchaseQty);
      const isAdj = curDec !== String(rowObj.suggestedPurchaseQty);
      cell.innerHTML = renderPrDecisionCellHtml({ ...rowObj, decisionQty: curDec, isDecisionAdjusted: isAdj });
    }
  });

  prTable?.addEventListener('input', e => {
    if (isWorkingPosted) return;
    const inp = e.target.closest('.ops-plan-dec-inp');
    if (!inp) return;
    updateWorkingRow(inp.dataset.itemId, 'decisionQty', inp.value);
  });

  prTable?.addEventListener('keydown', e => {
    if (isWorkingPosted) return;
    const inp = e.target.closest('.ops-plan-dec-inp');
    if (!inp || e.key !== 'Enter') return;
    e.preventDefault();
    inp.closest('.atk-pr-decision-cell')?.querySelector('.ops-pr-adjust-done')?.click();
  });

  const buildLiveReqRowsForWorking = () => buildPurchaseRequisitionWorkspaceRows({
    planRows: getPlanLazy().rows,
    manualItemIds: wdRef.manualItemIds || [],
    rowOverrides: wdRef.rowOverrides || {},
    stationerySettings: stkCfg,
    defaultDecisionToSuggestion: true,
    stockPeriodikById: getStockPeriodikById()
  });

  // Save Draft
  host.querySelector('#ops-pr-save-draft')?.addEventListener('click', async () => {
    if (isWorkingPosted) return;
    const synced = syncDraftWithPrConfig(wdRef);
    const code = synced.draftCode;
    const title = synced.title;
    const liveReqData = buildLiveReqRowsForWorking();
    const buyItemCount = liveReqData.rows.filter(r => r.decisionQty !== '' && Number(r.decisionQty) > 0).length;
    const nowIso = new Date().toISOString();
    const draftId = wdRef.id || `pr-draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const existing = prById.get(String(draftId));
    const planWin = getPlanLazy().window;

    const record = {
      id: draftId,
      status: 'draft',
      draftCode: code,
      title,
      purchasePeriod,
      periodLabel: planWin.periodLabel,
      dateRangeLabel: planWin.dateRangeLabel,
      requirementColumnLabel: planWin.requirementColumnLabel,
      docDate: synced.docDate || getLocalTodayIso(),
      locationLabel: synced.locationLabel,
      preparedBy: synced.preparedBy,
      approvedBy: synced.approvedBy,
      manualItemIds: [...(wdRef.manualItemIds || [])],
      rowOverrides: structuredClone(wdRef.rowOverrides || {}),
      snapshotRows: [],
      buyItemCount,
      attachedItemCount: liveReqData.rows.length,
      postedAt: '',
      postedBy: '',
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso
    };
    host._prWorkingDraft = structuredClone(record);

    const nextDrafts = [record, ...prRecords.filter(d => d.id !== draftId)];
    try {
      await persistPrDrafts(nextDrafts);
      await renderStationeryReportsView(host, ctx);
      showInlineBanner(host, `Draft "${code} — ${title}" berhasil disimpan.`, 'ok');
    } catch (err) {
      showInlineBanner(host, `Gagal menyimpan draft PR: ${formatAppError(err)}`, 'error');
    }
  });

  // Posting PR
  host.querySelector('#ops-pr-post')?.addEventListener('click', async () => {
    if (isWorkingPosted) return;
    const postBtn = host.querySelector('#ops-pr-post');
    if (postBtn) {
      postBtn.disabled = true;
      postBtn.textContent = 'Memposting…';
    }
    const synced = syncDraftWithPrConfig(wdRef);
    const liveReqData = buildLiveReqRowsForWorking();
    const nowIso = new Date().toISOString();
    const prId = wdRef.id || `pr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const existing = prById.get(String(prId));
    const postedRecord = buildPostedPrRecord({
      draft: {
        ...synced,
        id: prId,
        purchasePeriod,
        createdAt: existing?.createdAt || nowIso
      },
      reqRows: liveReqData.rows,
      periodWindow: getPlanLazy().window,
      postedBy: ctx.profile?.full_name || ctx.profile?.username || 'HR Admin',
      nowIso
    });
    const nextRecords = [postedRecord, ...prRecords.filter(d => d.id !== prId)];
    try {
      await persistPrDrafts(nextRecords);
      host._prWorkingDraft = structuredClone(postedRecord);
      host._prEditingDecisionIds = new Set();
      await renderStationeryReportsView(host, ctx);
      showInlineBanner(host, `Purchase Requisition "${postedRecord.draftCode}" berhasil di-Post.`, 'ok');
    } catch (err) {
      if (postBtn) {
        postBtn.disabled = false;
        postBtn.textContent = 'Posting PR';
      }
      showInlineBanner(host, `Gagal memposting PR: ${formatAppError(err)}`, 'error');
    }
  });

  const triggerPrUnpost = async target => {
    if (!isRootAdmin || !target || target.status !== 'posted') return;
    const { openConfirmDialog } = await import('./admin-modals.js?v=20261124-hrga-workspace-22');
    const confirmed = await openConfirmDialog({
      title: `Unpost ${target.draftCode}`,
      message: `Unpost ${target.draftCode} (${target.title}) agar status kembali menjadi Draft dan dapat diedit?`,
      confirmLabel: 'Unpost',
      danger: false
    });
    if (!confirmed) return;

    try {
      const unlocked = unpostPrRecord(target);
      const nextRecords = [unlocked, ...prRecords.filter(d => d.id !== unlocked.id)];
      await persistPrDrafts(nextRecords);
      if (host._prWorkingDraft?.id === unlocked.id) {
        host._prWorkingDraft = structuredClone(unlocked);
        host._prEditingDecisionIds = new Set();
      }
      await renderStationeryReportsView(host, ctx);
      showInlineBanner(host, `Purchase Requisition "${unlocked.draftCode}" di-unpost menjadi Draft.`, 'ok');
    } catch (err) {
      showInlineBanner(host, `Gagal unpost PR: ${formatAppError(err)}`, 'error');
    }
  };

  host.querySelector('#ops-pr-unpost')?.addEventListener('click', () => {
    if (!isRootAdmin || !isWorkingPosted) return;
    const target = prById.get(String(wdRef.id)) || wdRef;
    void triggerPrUnpost(target);
  });

  const triggerPrDraftDelete = async target => {
    if (!target || target.status !== 'draft') return;
    const { openConfirmDialog } = await import('./admin-modals.js?v=20261124-hrga-workspace-22');
    const confirmed = await openConfirmDialog({
      title: `Hapus Draft ${target.draftCode || 'PR'}`,
      message: `Hapus draft Purchase Requisition ${target.draftCode || ''} (${target.title || ''})? Tindakan ini tidak dapat dibatalkan.`,
      confirmLabel: 'Hapus',
      cancelLabel: 'Batal',
      danger: true
    });
    if (!confirmed) return;

    const id = String(target.id || '');
    const nextDrafts = prRecords.filter(d => d.id !== id);
    if (host._prWorkingDraft?.id === id) {
      host._prWorkingDraft = { ...host._prWorkingDraft, id: '' };
      if (mode === 'requisition') {
        host.dataset.atkPlanMode = 'list';
        host.dataset.atkPlanCard = 'history';
      }
    }
    try {
      await persistPrDrafts(nextDrafts);
      await renderStationeryReportsView(host, ctx);
      showInlineBanner(host, 'Draft Purchase Requisition dihapus.', 'ok');
    } catch (err) {
      showInlineBanner(host, `Gagal menghapus draft PR: ${formatAppError(err)}`, 'error');
    }
  };

  host.querySelector('#ops-pr-delete-draft')?.addEventListener('click', () => {
    if (isWorkingPosted || !wdRef?.id) return;
    const target = prById.get(String(wdRef.id)) || wdRef;
    if (target && target.status === 'draft') void triggerPrDraftDelete(target);
  });

  const resolveWorkingPrintContext = () => {
    const synced = syncDraftWithPrConfig(wdRef);
    const liveReqData = hasSnapshotRows ? { rows: wdRef.snapshotRows } : buildLiveReqRowsForWorking();
    const planWin = getPlanLazy().window;
    const printWindow = hasSnapshotRows
      ? {
          ...planWin,
          periodLabel: wdRef.periodLabel || planWin.periodLabel,
          dateRangeLabel: wdRef.dateRangeLabel || planWin.dateRangeLabel,
          requirementColumnLabel: wdRef.requirementColumnLabel || planWin.requirementColumnLabel
        }
      : planWin;
    return { synced, reqRows: liveReqData.rows, printWindow };
  };

  // Print 2-part Purchase Requisition + Lampiran
  host.querySelector('#ops-pr-print')?.addEventListener('click', async () => {
    const { synced, reqRows, printWindow } = resolveWorkingPrintContext();
    const [{ title, pagesHtml }, { openDomPrintPreview }] = await Promise.all([
      buildPurchaseRequisitionPrintPagesHtml({
        draft: synced,
        reqRows,
        periodWindow: printWindow,
        stationerySettings: stkCfg
      }),
      loadDriverReportsModule()
    ]);
    openDomPrintPreview({
      title,
      pagesHtml,
      landscape: true,
      mixed: true
    });
  });

  host.querySelector('#ops-pr-xlsx')?.addEventListener('click', async () => {
    const { synced, reqRows, printWindow } = resolveWorkingPrintContext();
    const { filename, sheets } = buildPurchaseRequisitionXlsxSheets({
      draft: synced,
      reqRows,
      periodWindow: printWindow,
      stationerySettings: stkCfg,
      formatDate: formatIndoLongDate
    });
    await exportMultiSheetAoaXlsx(filename, sheets);
  });

  const openPrRecord = target => {
    if (!target) return;
    host._prWorkingDraft = structuredClone(target);
    host._prEditingDecisionIds = new Set();
    host.dataset.atkPlanPeriod = target.purchasePeriod || '1w';
    host.dataset.atkPlanMode = 'requisition';
    renderStationeryReportsView(host, ctx);
  };

  const resolvePrRecordPrintContext = target => {
    const dPlan = buildPurchasePlanSuggestions({
      items: state.stationeryItems,
      ledger: state.stationeryMovements,
      purchasePeriod: target.purchasePeriod || '1w',
      referenceDate: new Date(),
      manualOverrides: target.rowOverrides || {},
      settings: state.settings
    });
    const useSnapshot = target.status === 'posted' && Array.isArray(target.snapshotRows) && target.snapshotRows.length > 0;
    const dReq = useSnapshot
      ? { rows: target.snapshotRows }
      : buildPurchaseRequisitionWorkspaceRows({
          planRows: dPlan.rows,
          manualItemIds: target.manualItemIds || [],
          rowOverrides: target.rowOverrides || {},
          stationerySettings: stkCfg,
          defaultDecisionToSuggestion: true,
          stockPeriodikById: getStockPeriodikById()
        });
    const dWindow = useSnapshot
      ? {
          ...dPlan.window,
          periodLabel: target.periodLabel || dPlan.window.periodLabel,
          dateRangeLabel: target.dateRangeLabel || dPlan.window.dateRangeLabel,
          requirementColumnLabel: target.requirementColumnLabel || dPlan.window.requirementColumnLabel
        }
      : dPlan.window;
    return {
      synced: syncDraftWithPrConfig(target),
      reqRows: dReq.rows,
      printWindow: dWindow
    };
  };

  const printPrRecord = async target => {
    if (!target) return;
    const { synced, reqRows, printWindow } = resolvePrRecordPrintContext(target);
    const [{ title, pagesHtml }, { openDomPrintPreview }] = await Promise.all([
      buildPurchaseRequisitionPrintPagesHtml({
        draft: synced,
        reqRows,
        periodWindow: printWindow,
        stationerySettings: stkCfg
      }),
      loadDriverReportsModule()
    ]);
    openDomPrintPreview({ title, pagesHtml, landscape: true, mixed: true });
  };

  const exportPrRecordXlsx = async target => {
    if (!target) return;
    const { synced, reqRows, printWindow } = resolvePrRecordPrintContext(target);
    const { filename, sheets } = buildPurchaseRequisitionXlsxSheets({
      draft: synced,
      reqRows,
      periodWindow: printWindow,
      stationerySettings: stkCfg,
      formatDate: formatIndoLongDate
    });
    await exportMultiSheetAoaXlsx(filename, sheets);
  };

  // Purchase Requisition history table delegated actions (survives search re-renders)
  prHistoryTbody?.addEventListener('click', async e => {
    const openBtn = e.target.closest('.atk-draft-open');
    if (openBtn) {
      openPrRecord(prById.get(String(openBtn.dataset.id)));
      return;
    }
    const printBtn = e.target.closest('.atk-draft-print');
    if (printBtn) {
      await printPrRecord(prById.get(String(printBtn.dataset.id)));
      return;
    }
    const xlsxBtn = e.target.closest('.atk-draft-xlsx');
    if (xlsxBtn) {
      await exportPrRecordXlsx(prById.get(String(xlsxBtn.dataset.id)));
      return;
    }
    const unpostBtn = e.target.closest('.atk-pr-unpost');
    if (unpostBtn) {
      const target = prById.get(String(unpostBtn.dataset.id));
      if (target && target.status === 'posted' && isRootAdmin) {
        await triggerPrUnpost(target);
      }
      return;
    }
    const delBtn = e.target.closest('.atk-draft-delete');
    if (delBtn) {
      const id = String(delBtn.dataset.id || '');
      const target = prById.get(id);
      if (!target || target.status !== 'draft') return;
      await triggerPrDraftDelete(target);
      return;
    }
    if (e.target.closest('button, a, input, select, .row-actions')) return;
    const tr = e.target.closest('tr[data-pr-id]');
    if (tr) {
      openPrRecord(prById.get(String(tr.dataset.prId)));
    }
  });

  // Export & Print Plan in Suggestion mode
  host.querySelector('#ops-srep-atk-xlsx')?.addEventListener('click', async () => {
    const activePlan = getPlanLazy();
    const aoa = [
      ['Purchase Period', activePlan.window.periodLabel, 'Planning Window', activePlan.window.dateRangeLabel],
      ['Priority', 'Nama Item', 'Stok Saat ini', activePlan.window.requirementColumnLabel, 'Stok Minimal', 'Kapasitas Gudang', 'Satuan', 'Saran Pembelian (Qty)', 'Satuan Pembelian', 'Keterangan'],
      ...visibleSuggestionRows.map(r => [
        r.priority ?? r.rank,
        r.item_name,
        r.currentStock,
        r.periodRequirement,
        r.minStock,
        r.warehouseCapacity > 0 ? r.warehouseCapacity : 'Tak Terbatas',
        r.unit,
        r.suggestedPurchaseQty,
        r.purchaseUnit,
        r.frequency
      ])
    ];
    await exportSheetXlsx(`Purchase_Plan_Suggestion_${activePlan.window.startDate}.xlsx`, 'Purchase Plan', aoa);
  });

  host.querySelector('#ops-srep-atk-print')?.addEventListener('click', async () => {
    const activePlan = getPlanLazy();
    const { renderTwoSignatoriesHtml } = await loadDriverReportsModule();
    const prepDef = resolveEmpDefault(prCfg.defaultPreparedNik, prCfg.defaultPreparedName, prCfg.defaultPreparedTitle);
    const appDef = resolveEmpDefault(prCfg.defaultApprovedNik, prCfg.defaultApprovedName, prCfg.defaultApprovedTitle);
    const prSig = {
      leftLabel: prCfg.preparedLabel || 'Dibuat oleh,',
      leftName: prepDef.name || '-',
      leftTitle: prepDef.title || '',
      rightLabel: prCfg.approvedLabel || 'Menyetujui,',
      rightName: appDef.name || '-',
      rightTitle: appDef.title || ''
    };
    const rowsHtml = visibleSuggestionRows.map(r => `
      <tr>
        <td class="c">#${r.priority ?? r.rank}</td>
        <td>${esc(r.item_name)}</td>
        <td class="num">${r.currentStock}</td>
        <td class="num">${r.periodRequirement}</td>
        <td class="num">${r.minStock}</td>
        <td class="num">${r.warehouseCapacity > 0 ? r.warehouseCapacity : 'Tak Terbatas'}</td>
        <td class="c">${esc(r.unit)}</td>
        <td class="num"><b>${r.suggestedPurchaseQty}</b></td>
        <td class="c">${esc(r.purchaseUnit)}</td>
        <td class="nowrap">${esc(r.frequency)}</td>
      </tr>
    `).join('');
    await openPrintHtml(
      `Purchase Plan Suggestion (${activePlan.window.periodLabel})`,
      `
        <div class="drv-pdf-header atk-pr-header">
          <div>PT. MITRA BINAMANDIRI MAKMUR</div>
          <div class="atk-pr-doc-title">PURCHASE PLAN SUGGESTION</div>
          <div class="drv-pdf-header-line"><span class="drv-pdf-header-lbl">PERIODE KEBUTUHAN</span>: ${esc(activePlan.window.periodLabel)} (${esc(activePlan.window.dateRangeLabel)})</div>
        </div>
        <table class="drv-pdf-table">
          <thead>
            <tr>
              <th style="width:44px">Priority</th>
              <th>Nama Item</th>
              <th style="width:52px">Stok Saat ini</th>
              <th style="width:70px">${esc(activePlan.window.requirementColumnLabel)}</th>
              <th style="width:52px">Stok Minimal</th>
              <th style="width:62px">Kapasitas Gudang</th>
              <th style="width:46px">Satuan</th>
              <th style="width:60px">Saran Pembelian (Qty)</th>
              <th style="width:60px">Satuan Pembelian</th>
              <th style="width:94px">Keterangan</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        ${renderTwoSignatoriesHtml(prSig, prCfg.locationLabel || 'Pasuruan', formatIndoLongDate(getLocalTodayIso()))}
      `,
      true
    );
  });
}

export async function renderStationeryMaterialsView(host, ctx) {
  const [state, stkMod] = await Promise.all([
    loadOpsState(ctx, false, { domain: 'stationery' }),
    loadStationeryLogicModule()
  ]);
  const {
    normalizeStationeryItems,
    generateNextMaterialCode,
    generateNextDepartmentCode,
    deriveDefaultPurchaseUnit,
    removeStationeryMaterialFromDataset
  } = stkMod;
  const activeTab = host.dataset.matTab || 'materials';
  const items = normalizeStationeryItems(state.stationeryItems);
  const departments = state.stationeryDepartments?.length
    ? state.stationeryDepartments
    : buildFallbackStationeryDepts([], state.settings.stationery.canonicalSlocs);
  const searchQ = (host.dataset.matSearch || '').trim().toLowerCase();
  const lastSavedMatId = host.dataset.matSavedId || '';
  const lastSavedDeptId = host.dataset.deptSavedId || '';
  const matPage = Number(host.dataset.matPage || 1) || 1;
  const matPageSize = !host.dataset.matPageSize || host.dataset.matPageSize === 'all' ? 'all' : (Number(host.dataset.matPageSize) || 'all');

  document.getElementById('ops-mat-edit-modal')?.remove();
  document.getElementById('ops-mat-del-modal')?.remove();
  document.getElementById('ops-dept-edit-modal')?.remove();

  const nextMatCode = generateNextMaterialCode(items);
  const nextDeptCode = generateNextDepartmentCode(departments);
  const unitOptions = ['PCS', 'PACK', 'RIM', 'BOX', 'SET', 'BOTOL', 'ROLL', 'BUAH'];
  const buildUnitSelectOptions = selectedVal => {
    const val = String(selectedVal || 'PCS').trim().toUpperCase();
    return [
      ...unitOptions.map(u => `<option value="${u}" ${val === u ? 'selected' : ''}>${u}</option>`),
      !unitOptions.includes(val) ? `<option value="${esc(val)}" selected>${esc(val)}</option>` : ''
    ].join('');
  };

  const filteredItems = searchQ
    ? items.filter(it => it.item_name.toLowerCase().includes(searchQ) || it.item_code.includes(searchQ))
    : items;
  const pagedItems = paginateRows(filteredItems, matPage, matPageSize);

  const persistDepartmentsState = async () => {
    state.settings.stationery.canonicalSlocs = state.stationeryDepartments.map(d => d.name);
    saveStoredDepartments(state.stationeryDepartments);
    if (ctx.isDemoMode) {
      saveDemoOpsState(state);
    } else if (ctx.supabase) {
      const { error } = await savePortalSettingsBatch(ctx.supabase, [
        { key: STATIONERY_DEPTS_KEY, value: state.stationeryDepartments },
        { key: OPS_SETTINGS_KEY, value: state.settings }
      ]);
      if (error) throw error;
      syncOpsStateCache(state, ctx);
    }
  };

  const persistMaterialUpdate = async updatedList => {
    state.stationeryItems = normalizeStationeryItems(updatedList);
    const nextMeta = extractMaterialMetaMap(state.stationeryItems, stkMod);
    saveStoredMaterialMeta(nextMeta);
    if (ctx.isDemoMode) {
      saveDemoOpsState(state);
    } else if (ctx.supabase) {
      const targetItem = state.stationeryItems.find(it => it.id === host.dataset.matSavedId);
      if (targetItem) {
        const { error: itemErr } = await ctx.supabase.from('stationery_items').upsert(toSqlStationeryItemRow(targetItem), { onConflict: 'id' });
        if (itemErr) throw itemErr;
      }
      const { error: metaErr } = await savePortalSettingsBatch(ctx.supabase, [{ key: STATIONERY_MATERIAL_META_KEY, value: nextMeta }]);
      if (metaErr) throw metaErr;
      syncOpsStateCache(state, ctx);
    }
  };

  const buildMatRowHtml = it => {
    const isSaved = it.id === lastSavedMatId;
    const capVal = Math.max(0, Number(it.warehouse_capacity) || 0);
    return `
      <tr data-mat-id="${esc(it.id)}" class="${isSaved ? 'is-row-saved' : ''}">
        <td><code>${esc(it.item_code)}</code></td>
        <td><b>${esc(it.item_name)}</b></td>
        <td>${esc(it.unit)}</td>
        <td>${esc(it.purchase_unit)}</td>
        <td><b>${Math.max(1, Number(it.conversion_qty) || 1)}</b> ${esc(it.unit)}</td>
        <td class="num">${capVal > 0 ? `<b>${capVal}</b> ${esc(it.unit)}` : '<span class="ops-muted">Tak Terbatas</span>'}</td>
        <td>
          <div class="ops-inline-actions">
            <button type="button" class="btn btn-sm btn-secondary mat-edit-btn" data-id="${esc(it.id)}" aria-label="Edit ${esc(it.item_name)}">Edit</button>
            <button type="button" class="btn btn-sm btn-secondary mat-del-btn" data-id="${esc(it.id)}" aria-label="Hapus ${esc(it.item_name)}">Hapus</button>
            ${isSaved ? '<span class="pill green mat-saved-pill">✓ Tersimpan</span>' : ''}
          </div>
        </td>
      </tr>
    `;
  };

  const buildDeptRowHtml = d => {
    const isSaved = d.id === lastSavedDeptId;
    return `
      <tr data-dept-id="${esc(d.id)}" class="${isSaved ? 'is-row-saved' : ''}">
        <td><code>${esc(d.dept_code)}</code></td>
        <td><b>${esc(d.name)}</b></td>
        <td>
          <div class="ops-inline-actions">
            <button type="button" class="btn btn-sm btn-secondary dept-edit-btn" data-id="${esc(d.id)}" aria-label="Edit ${esc(d.name)}">Edit</button>
            <button type="button" class="btn btn-sm btn-secondary dept-row-del" data-id="${esc(d.id)}" aria-label="Hapus ${esc(d.name)}">Hapus</button>
            ${isSaved ? '<span class="pill green mat-saved-pill">✓ Tersimpan</span>' : ''}
          </div>
        </td>
      </tr>
    `;
  };

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Material Management</h2>
          </div>
          <div class="ops-actions">
            <button type="button" class="btn btn-secondary" id="mat-reset-stock-btn">Reset Stok &amp; Transaksi ATK (0)</button>
          </div>
        </div>
        <div class="tab-bar" role="tablist" style="margin-top:10px">
          <button type="button" class="tab-btn ${activeTab === 'materials' ? 'active' : ''}" data-mat-tab="materials">1. Daftar Material (${items.length})</button>
          <button type="button" class="tab-btn ${activeTab === 'departments' ? 'active' : ''}" data-mat-tab="departments">2. Daftar Departemen (${departments.length})</button>
        </div>
      </div>

      ${activeTab === 'materials' ? `
        <div class="card ops-card">
          <h3>Tambah Material Baru</h3>
          <div class="ops-form-grid" style="margin-top:10px">
            <label class="ops-field">
              <span>Kode Material (5 Angka)</span>
              <input id="mat-add-code" type="text" maxlength="5" class="input" value="${esc(nextMatCode)}" placeholder="10122">
            </label>
            <label class="ops-field">
              <span>Nama Item</span>
              <input id="mat-add-name" type="text" class="input" placeholder="Nama material ATK">
            </label>
            <label class="ops-field">
              <span>Satuan</span>
              <select id="mat-add-unit" class="input">
                ${buildUnitSelectOptions('PCS')}
              </select>
            </label>
            <label class="ops-field">
              <span>Satuan Pembelian</span>
              <select id="mat-add-punit" class="input">
                ${buildUnitSelectOptions('PACK')}
              </select>
            </label>
            <label class="ops-field">
              <span>Konversi (1 Sat Beli =)</span>
              <input id="mat-add-conv" type="number" min="1" step="1" class="input" value="1" placeholder="Contoh: 36">
            </label>
            <label class="ops-field">
              <span>Kapasitas Gudang (0 = Tak Terbatas)</span>
              <input id="mat-add-cap" type="number" min="0" step="1" class="input" value="0" placeholder="Contoh: 360">
            </label>
            <div class="ops-field ops-field-end">
              <button type="button" class="btn btn-primary" id="mat-add-save">Tambah Material</button>
            </div>
          </div>
        </div>

        <div class="card ops-card">
          <div class="ops-head">
            <h3>1. Daftar Material</h3>
            <div class="ops-actions">
              <input id="mat-search" type="search" class="input" value="${esc(host.dataset.matSearch || '')}" placeholder="Cari kode atau nama material..." aria-label="Cari material">
            </div>
          </div>
          <div class="table-wrap" style="margin-top:12px">
            <table>
              <thead>
                <tr>
                  <th style="width:120px">Kode Material</th>
                  <th>Nama Item</th>
                  <th style="width:96px">Satuan</th>
                  <th style="width:140px">Satuan Pembelian</th>
                  <th style="width:170px">Konversi (1 Sat Beli =)</th>
                  <th class="num" style="width:150px">Kapasitas Gudang</th>
                  <th style="width:210px">Aksi</th>
                </tr>
              </thead>
              <tbody id="mat-tbody"></tbody>
            </table>
          </div>
          <div id="mat-pagination-slot">${buildOpsPaginationHtml(pagedItems)}</div>
        </div>
      ` : `
        <div class="card ops-card">
          <h3>Tambah Departemen Baru</h3>
          <div class="ops-form-grid" style="margin-top:10px">
            <label class="ops-field">
              <span>Kode Departemen (3 Angka)</span>
              <input id="dept-add-code" type="text" maxlength="3" class="input" value="${esc(nextDeptCode)}" placeholder="116">
            </label>
            <label class="ops-field">
              <span>Nama Departemen</span>
              <input id="dept-add-name" type="text" class="input" placeholder="NAMA DEPARTEMEN">
            </label>
            <div class="ops-field ops-field-end">
              <button type="button" class="btn btn-primary" id="dept-add-save">Tambah Departemen</button>
            </div>
          </div>
        </div>

        <div class="card ops-card">
          <h3>2. Daftar Departemen</h3>
          <div class="table-wrap" style="margin-top:12px">
            <table>
              <thead>
                <tr>
                  <th style="width:160px">Kode Departemen</th>
                  <th>Nama Departemen</th>
                  <th style="width:210px">Aksi</th>
                </tr>
              </thead>
              <tbody id="dept-tbody"></tbody>
            </table>
          </div>
        </div>
      `}
    </div>
  `;

  if (activeTab === 'materials') {
    renderChunkedRows(
      host.querySelector('#mat-tbody'),
      pagedItems.items,
      buildMatRowHtml,
      { initialCount: 25, chunkSize: 40, emptyHtml: '<tr><td colspan="7" class="empty">Tidak ada material yang cocok dengan pencarian.</td></tr>' }
    );
  } else {
    renderChunkedRows(
      host.querySelector('#dept-tbody'),
      departments,
      buildDeptRowHtml,
      { initialCount: 25, chunkSize: 40, emptyHtml: '<tr><td colspan="3" class="empty">Belum ada departemen terdaftar.</td></tr>' }
    );
  }

  const paintMaterialRowsOnly = () => {
    const q = (host.dataset.matSearch || '').trim().toLowerCase();
    const curPage = Number(host.dataset.matPage || 1) || 1;
    const curSizeRaw = host.dataset.matPageSize || 'all';
    const curSize = curSizeRaw === 'all' ? 'all' : (Number(curSizeRaw) || 'all');
    const nextFiltered = q
      ? items.filter(it => it.item_name.toLowerCase().includes(q) || it.item_code.includes(q))
      : items;
    const nextPaged = paginateRows(nextFiltered, curPage, curSize);
    const tbody = host.querySelector('#mat-tbody');
    if (tbody) {
      renderChunkedRows(tbody, nextPaged.items, buildMatRowHtml, {
        initialCount: 25,
        chunkSize: 40,
        emptyHtml: '<tr><td colspan="7" class="empty">Tidak ada material yang cocok dengan pencarian.</td></tr>'
      });
    }
    const pagerEl = host.querySelector('#mat-pagination-slot');
    if (pagerEl) {
      pagerEl.innerHTML = buildOpsPaginationHtml(nextPaged);
      bindOpsPagination(pagerEl, nextPaged, (nextPage, nextSize) => {
        host.dataset.matPage = String(nextPage);
        host.dataset.matPageSize = String(nextSize);
        paintMaterialRowsOnly();
      });
    }
  };

  bindOpsPagination(host.querySelector('#mat-pagination-slot'), pagedItems, (nextPage, nextSize) => {
    host.dataset.matPage = String(nextPage);
    host.dataset.matPageSize = String(nextSize);
    paintMaterialRowsOnly();
  });

  host.querySelectorAll('[data-mat-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      host.dataset.matTab = btn.dataset.matTab;
      renderStationeryMaterialsView(host, ctx);
    });
  });

  host.querySelector('#mat-reset-stock-btn')?.addEventListener('click', async () => {
    const btn = host.querySelector('#mat-reset-stock-btn');
    if (!btn) return;
    if (btn.dataset.armed !== '1') {
      btn.dataset.armed = '1';
      btn.textContent = 'Klik Lagi untuk Konfirmasi Reset (0)';
      setTimeout(() => {
        if (btn.isConnected) {
          btn.dataset.armed = '';
          btn.textContent = 'Reset Stok & Transaksi ATK (0)';
        }
      }, 4500);
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Mereset...';
    try {
      await clearStationeryStockAndMovementsAction(ctx);
      await renderStationeryMaterialsView(host, ctx);
      showInlineBanner(host, 'Seluruh transaksi ATK dan saldo stok berhasil dikosongkan ke 0 (Daftar Material tetap aman).', 'ok');
    } catch (err) {
      showInlineBanner(host, formatAppError(err, 'Gagal mereset stok ATK.'), 'error');
    }
  });

  let matSearchTimer = null;
  host.querySelector('#mat-search')?.addEventListener('input', e => {
    host.dataset.matSearch = e.target.value || '';
    host.dataset.matPage = '1';
    clearTimeout(matSearchTimer);
    matSearchTimer = setTimeout(() => paintMaterialRowsOnly(), 120);
  });

  host.querySelector('#mat-add-save')?.addEventListener('click', async () => {
    const btn = host.querySelector('#mat-add-save');
    const rawCode = host.querySelector('#mat-add-code')?.value?.trim() || nextMatCode;
    const rawName = host.querySelector('#mat-add-name')?.value?.trim().toUpperCase() || '';
    const unit = host.querySelector('#mat-add-unit')?.value || 'PCS';
    const pUnit = host.querySelector('#mat-add-punit')?.value || deriveDefaultPurchaseUnit(rawName, unit);
    const convQty = Math.max(1, Number(host.querySelector('#mat-add-conv')?.value || 1) || 1);
    const warehouseCapacity = Math.max(0, Math.round(Number(host.querySelector('#mat-add-cap')?.value || 0) || 0));
    if (!/^\d{5}$/.test(rawCode)) {
      showInlineBanner(host, 'Kode Material harus tepat 5 angka.', 'error');
      return;
    }
    if (!rawName) {
      showInlineBanner(host, 'Nama Item wajib diisi.', 'error');
      return;
    }
    if (items.some(it => it.item_code === rawCode)) {
      showInlineBanner(host, `Kode Material ${rawCode} sudah digunakan.`, 'error');
      return;
    }
    const newItem = {
      id: `atk-${Date.now()}`,
      item_code: rawCode,
      item_name: rawName,
      unit,
      purchase_unit: pUnit,
      conversion_qty: convQty,
      warehouse_capacity: warehouseCapacity,
      min_purchase_qty: 1,
      opening_stock: 0,
      current_stock: 0,
      min_stock: 2,
      is_active: true
    };
    if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan...'; }
    try {
      host.dataset.matSavedId = newItem.id;
      if (ctx.isDemoMode || !ctx.supabase) {
        state.stationeryItems = [...items, newItem];
        const nextMeta = extractMaterialMetaMap(state.stationeryItems, stkMod);
        saveStoredMaterialMeta(nextMeta);
        saveDemoOpsState(state);
      } else {
        const { error } = await ctx.supabase.from('stationery_items').insert(toSqlStationeryItemRow(newItem));
        if (error) throw error;
        state.stationeryItems = [...items, newItem];
        const nextMeta = extractMaterialMetaMap(state.stationeryItems, stkMod);
        saveStoredMaterialMeta(nextMeta);
        await savePortalSettingsBatch(ctx.supabase, [{ key: STATIONERY_MATERIAL_META_KEY, value: nextMeta }]);
        syncOpsStateCache(state, ctx);
      }
      await renderStationeryMaterialsView(host, ctx);
      showInlineBanner(host, `Material "${rawCode} — ${rawName}" berhasil ditambahkan.`, 'ok');
    } catch (err) {
      showInlineBanner(host, formatAppError(err, 'Gagal menambahkan material.'), 'error');
      if (btn) { btn.disabled = false; btn.textContent = 'Tambah Material'; }
    }
  });

  const openEditMaterialModal = item => {
    document.getElementById('ops-mat-edit-modal')?.remove();
    const modal = document.createElement('div');
    modal.id = 'ops-mat-edit-modal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <section class="employee-modal-card" role="dialog" aria-modal="true" aria-labelledby="ops-mat-edit-title">
        <div class="employee-modal-head">
          <div>
            <small>MATERIAL MANAGEMENT · EDIT</small>
            <h2 id="ops-mat-edit-title">Edit Material ATK</h2>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-mat-edit-close" aria-label="Tutup">×</button>
        </div>

        <div class="ops-form-grid" style="margin-top:12px">
          <label class="ops-field">
            <span>Kode Material (5 Angka)</span>
            <input id="mat-edit-code" type="text" maxlength="5" class="input" value="${esc(item.item_code)}">
          </label>
          <label class="ops-field" style="grid-column:1 / -1">
            <span>Nama Item</span>
            <input id="mat-edit-name" type="text" class="input" value="${esc(item.item_name)}">
          </label>
          <label class="ops-field">
            <span>Satuan</span>
            <select id="mat-edit-unit" class="input">${buildUnitSelectOptions(item.unit)}</select>
          </label>
          <label class="ops-field">
            <span>Satuan Pembelian</span>
            <select id="mat-edit-punit" class="input">${buildUnitSelectOptions(item.purchase_unit)}</select>
          </label>
          <label class="ops-field">
            <span>Konversi (1 Sat Beli = <span id="mat-edit-conv-unit">${esc(item.unit)}</span>)</span>
            <input id="mat-edit-conv" type="number" min="1" step="1" class="input" value="${Math.max(1, Number(item.conversion_qty) || 1)}">
          </label>
          <label class="ops-field">
            <span>Kapasitas Gudang (0 = Tak Terbatas)</span>
            <input id="mat-edit-cap" type="number" min="0" step="1" class="input" value="${Math.max(0, Number(item.warehouse_capacity) || 0)}">
          </label>
        </div>

        <div id="ops-mat-edit-err" class="form-error" role="alert" style="margin-top:10px"></div>

        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-secondary" id="ops-mat-edit-cancel">Batal</button>
          <button type="button" class="btn btn-primary" id="ops-mat-edit-save">Simpan Perubahan</button>
        </div>
      </section>
    `;
    document.body.appendChild(modal);

    const closeModal = () => {
      document.removeEventListener('keydown', onEsc);
      modal.remove();
    };
    const onEsc = e => { if (e.key === 'Escape') closeModal(); };
    document.addEventListener('keydown', onEsc);
    modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
    modal.querySelector('#ops-mat-edit-close')?.addEventListener('click', closeModal);
    modal.querySelector('#ops-mat-edit-cancel')?.addEventListener('click', closeModal);
    modal.querySelector('#mat-edit-unit')?.addEventListener('change', e => {
      const lbl = modal.querySelector('#mat-edit-conv-unit');
      if (lbl) lbl.textContent = e.target.value || 'PCS';
    });

    const saveBtn = modal.querySelector('#ops-mat-edit-save');
    const errBox = modal.querySelector('#ops-mat-edit-err');
    saveBtn?.addEventListener('click', async () => {
      errBox.textContent = '';
      const nextCode = modal.querySelector('#mat-edit-code')?.value?.trim() || '';
      const nextName = modal.querySelector('#mat-edit-name')?.value?.trim().toUpperCase() || '';
      const nextUnit = modal.querySelector('#mat-edit-unit')?.value || 'PCS';
      const nextPUnit = modal.querySelector('#mat-edit-punit')?.value || 'PCS';
      const nextConv = Math.max(1, Number(modal.querySelector('#mat-edit-conv')?.value || 1) || 1);
      const nextCap = Math.max(0, Math.round(Number(modal.querySelector('#mat-edit-cap')?.value || 0) || 0));

      if (!/^\d{5}$/.test(nextCode)) {
        errBox.textContent = 'Kode Material harus tepat 5 angka.';
        return;
      }
      if (!nextName) {
        errBox.textContent = 'Nama Item tidak boleh kosong.';
        return;
      }
      if (items.some(it => it.id !== item.id && it.item_code === nextCode)) {
        errBox.textContent = `Kode Material ${nextCode} sudah digunakan item lain.`;
        return;
      }

      saveBtn.disabled = true;
      saveBtn.textContent = 'Menyimpan...';
      try {
        host.dataset.matSavedId = item.id;
        const updatedList = items.map(it => it.id === item.id ? {
          ...it,
          item_code: nextCode,
          item_name: nextName,
          unit: nextUnit,
          purchase_unit: nextPUnit,
          conversion_qty: nextConv,
          warehouse_capacity: nextCap
        } : it);
        await persistMaterialUpdate(updatedList);
        closeModal();
        await renderStationeryMaterialsView(host, ctx);
        showInlineBanner(host, `Material "${nextCode} — ${nextName}" berhasil diperbarui (Kapasitas Gudang: ${nextCap > 0 ? `${nextCap} ${nextUnit}` : 'Tak Terbatas'}).`, 'ok');
      } catch (err) {
        errBox.textContent = formatAppError(err, 'Gagal menyimpan perubahan material.');
        saveBtn.disabled = false;
        saveBtn.textContent = 'Simpan Perubahan';
      }
    });

    setTimeout(() => modal.querySelector('#mat-edit-name')?.focus(), 25);
  };

  const openEditDeptModal = dept => {
    document.getElementById('ops-dept-edit-modal')?.remove();
    const modal = document.createElement('div');
    modal.id = 'ops-dept-edit-modal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <section class="employee-modal-card" role="dialog" aria-modal="true" aria-labelledby="ops-dept-edit-title">
        <div class="employee-modal-head">
          <div>
            <small>MATERIAL MANAGEMENT · EDIT DEPARTEMEN</small>
            <h2 id="ops-dept-edit-title">Edit Departemen</h2>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-dept-edit-close" aria-label="Tutup">×</button>
        </div>

        <div class="ops-form-grid" style="margin-top:12px">
          <label class="ops-field">
            <span>Kode Departemen (3 Angka)</span>
            <input id="dept-edit-code" type="text" maxlength="3" class="input" value="${esc(dept.dept_code)}">
          </label>
          <label class="ops-field">
            <span>Nama Departemen</span>
            <input id="dept-edit-name" type="text" class="input" value="${esc(dept.name)}">
          </label>
        </div>

        <div id="ops-dept-edit-err" class="form-error" role="alert" style="margin-top:10px"></div>

        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-secondary" id="ops-dept-edit-cancel">Batal</button>
          <button type="button" class="btn btn-primary" id="ops-dept-edit-save">Simpan Perubahan</button>
        </div>
      </section>
    `;
    document.body.appendChild(modal);

    const closeModal = () => {
      document.removeEventListener('keydown', onEsc);
      modal.remove();
    };
    const onEsc = e => { if (e.key === 'Escape') closeModal(); };
    document.addEventListener('keydown', onEsc);
    modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
    modal.querySelector('#ops-dept-edit-close')?.addEventListener('click', closeModal);
    modal.querySelector('#ops-dept-edit-cancel')?.addEventListener('click', closeModal);

    const saveBtn = modal.querySelector('#ops-dept-edit-save');
    const errBox = modal.querySelector('#ops-dept-edit-err');
    saveBtn?.addEventListener('click', async () => {
      errBox.textContent = '';
      const code = modal.querySelector('#dept-edit-code')?.value?.trim() || '';
      const name = modal.querySelector('#dept-edit-name')?.value?.trim().toUpperCase() || '';
      if (!/^\d{3}$/.test(code) || !name) {
        errBox.textContent = 'Kode Departemen (3 angka) dan Nama Departemen wajib valid.';
        return;
      }
      if (departments.some(d => d.id !== dept.id && (d.dept_code === code || d.name === name))) {
        errBox.textContent = 'Kode atau Nama Departemen sudah digunakan.';
        return;
      }
      saveBtn.disabled = true;
      saveBtn.textContent = 'Menyimpan...';
      try {
        host.dataset.deptSavedId = dept.id;
        state.stationeryDepartments = departments.map(d => d.id === dept.id ? { ...d, dept_code: code, name } : d);
        await persistDepartmentsState();
        closeModal();
        await renderStationeryMaterialsView(host, ctx);
        showInlineBanner(host, `Departemen "${code} — ${name}" berhasil diperbarui.`, 'ok');
      } catch (err) {
        errBox.textContent = formatAppError(err, 'Gagal menyimpan perubahan departemen.');
        saveBtn.disabled = false;
        saveBtn.textContent = 'Simpan Perubahan';
      }
    });

    setTimeout(() => modal.querySelector('#dept-edit-name')?.focus(), 25);
  };

  const openDeleteMaterialModal = item => {
    if (items.length <= 1) {
      showInlineBanner(host, 'Minimal harus tersisa 1 material.', 'warn');
      return;
    }
    const linkedMovements = (state.stationeryMovements || []).filter(mv => String(mv.item_id || '') === String(item.id || ''));
    document.getElementById('ops-mat-del-modal')?.remove();
    const modal = document.createElement('div');
    modal.id = 'ops-mat-del-modal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <section class="employee-modal-card" role="dialog" aria-modal="true" aria-labelledby="ops-mat-del-title">
        <div class="employee-modal-head">
          <div>
            <small>MATERIAL MANAGEMENT · HAPUS</small>
            <h2 id="ops-mat-del-title">Hapus Material ATK</h2>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-mat-del-close" aria-label="Tutup">×</button>
        </div>

        <p style="margin:12px 0 8px;color:var(--ink-2)">
          Apakah Anda yakin ingin menghapus material <b>${esc(item.item_code)} — ${esc(item.item_name)}</b> (${esc(item.unit)})?
        </p>
        ${linkedMovements.length > 0 ? `
          <div class="notice warn" style="margin:10px 0 0">
            Material ini memiliki <b>${linkedMovements.length}</b> riwayat transaksi stok. Menghapus material juga akan menghapus riwayat transaksi tersebut dari ledger ATK.
          </div>
        ` : `
          <p class="ops-muted" style="margin:0;font-size:12.5px">Stok saat ini: <b>${Number(item.current_stock || 0)}</b> ${esc(item.unit)}. Belum ada transaksi terkait.</p>
        `}

        <div id="ops-mat-del-err" class="form-error" role="alert" style="margin-top:10px"></div>

        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-secondary" id="ops-mat-del-cancel">Batal</button>
          <button type="button" class="btn btn-danger" id="ops-mat-del-confirm">Hapus Material</button>
        </div>
      </section>
    `;
    document.body.appendChild(modal);

    const closeModal = () => {
      document.removeEventListener('keydown', onEsc);
      modal.remove();
    };
    const onEsc = e => { if (e.key === 'Escape') closeModal(); };
    document.addEventListener('keydown', onEsc);
    modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
    modal.querySelector('#ops-mat-del-close')?.addEventListener('click', closeModal);
    modal.querySelector('#ops-mat-del-cancel')?.addEventListener('click', closeModal);

    const delConfirmBtn = modal.querySelector('#ops-mat-del-confirm');
    const errBox = modal.querySelector('#ops-mat-del-err');
    delConfirmBtn?.addEventListener('click', async () => {
      errBox.textContent = '';
      delConfirmBtn.disabled = true;
      delConfirmBtn.textContent = 'Menghapus...';
      try {
        const res = removeStationeryMaterialFromDataset({
          items: state.stationeryItems,
          ledger: state.stationeryMovements,
          manualPlan: state.stationeryPlanManual,
          materialId: item.id
        });
        state.stationeryItems = res.items;
        state.stationeryMovements = res.ledger;
        state.stationeryPlanManual = res.manualPlan;
        const nextMeta = extractMaterialMetaMap(state.stationeryItems, stkMod);
        saveStoredMaterialMeta(nextMeta);
        if (res.hadManualEntry) {
          saveStoredPlanManual(state.stationeryPlanManual);
        }

        if (ctx.isDemoMode || !ctx.supabase) {
          saveDemoOpsState(state);
        } else {
          if (res.removedMovementCount > 0) {
            const { error: mvErr } = await ctx.supabase
              .from('stationery_movements')
              .delete()
              .eq('item_id', item.id);
            if (mvErr) throw mvErr;
          }
          const { error: itemErr } = await ctx.supabase
            .from('stationery_items')
            .delete()
            .eq('id', item.id);
          if (itemErr) throw itemErr;
          const settingsBatch = [{ key: STATIONERY_MATERIAL_META_KEY, value: nextMeta }];
          if (res.hadManualEntry) {
            settingsBatch.push({ key: STATIONERY_PLAN_MANUAL_KEY, value: state.stationeryPlanManual });
          }
          const { error: metaErr } = await savePortalSettingsBatch(ctx.supabase, settingsBatch);
          if (metaErr) throw metaErr;
          syncOpsStateCache(state, ctx);
        }

        if (host.dataset.matSavedId === item.id) {
          host.dataset.matSavedId = '';
        }
        if (matPageSize !== 'all') {
          const remainingFilteredCount = Math.max(0, filteredItems.length - 1);
          const maxPage = Math.max(1, Math.ceil(remainingFilteredCount / matPageSize));
          if (matPage > maxPage) {
            host.dataset.matPage = String(maxPage);
          }
        }
        closeModal();
        await renderStationeryMaterialsView(host, ctx);
        showInlineBanner(
          host,
          res.removedMovementCount > 0
            ? `Material "${item.item_code} — ${item.item_name}" beserta ${res.removedMovementCount} transaksi terkait berhasil dihapus.`
            : `Material "${item.item_code} — ${item.item_name}" berhasil dihapus.`,
          'ok'
        );
      } catch (err) {
        errBox.textContent = formatAppError(err, 'Gagal menghapus material.');
        delConfirmBtn.disabled = false;
        delConfirmBtn.textContent = 'Hapus Material';
      }
    });

    setTimeout(() => modal.querySelector('#ops-mat-del-cancel')?.focus(), 25);
  };

  // Single delegated click listener for Daftar Material
  host.querySelector('#mat-tbody')?.addEventListener('click', e => {
    const editBtn = e.target.closest('.mat-edit-btn');
    if (editBtn) {
      const item = items.find(it => it.id === editBtn.dataset.id);
      if (item) openEditMaterialModal(item);
      return;
    }
    const delBtn = e.target.closest('.mat-del-btn');
    if (delBtn) {
      const item = items.find(it => it.id === delBtn.dataset.id);
      if (item) openDeleteMaterialModal(item);
    }
  });

  host.querySelector('#dept-add-save')?.addEventListener('click', async () => {
    const btn = host.querySelector('#dept-add-save');
    const code = host.querySelector('#dept-add-code')?.value?.trim() || nextDeptCode;
    const name = host.querySelector('#dept-add-name')?.value?.trim().toUpperCase() || '';
    if (!/^\d{3}$/.test(code)) {
      showInlineBanner(host, 'Kode Departemen harus tepat 3 angka.', 'error');
      return;
    }
    if (!name) {
      showInlineBanner(host, 'Nama Departemen wajib diisi.', 'error');
      return;
    }
    if (departments.some(d => d.dept_code === code || d.name === name)) {
      showInlineBanner(host, 'Kode atau Nama Departemen sudah terdaftar.', 'error');
      return;
    }
    const newDept = { id: `dept-${code}`, dept_code: code, name };
    if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan...'; }
    try {
      host.dataset.deptSavedId = newDept.id;
      state.stationeryDepartments = [...departments, newDept];
      await persistDepartmentsState();
      await renderStationeryMaterialsView(host, ctx);
      showInlineBanner(host, `Departemen "${code} — ${name}" berhasil ditambahkan.`, 'ok');
    } catch (err) {
      showInlineBanner(host, formatAppError(err, 'Gagal menambahkan departemen.'), 'error');
      if (btn) { btn.disabled = false; btn.textContent = 'Tambah Departemen'; }
    }
  });

  // Single delegated click listener for Daftar Departemen
  host.querySelector('#dept-tbody')?.addEventListener('click', async e => {
    const editBtn = e.target.closest('.dept-edit-btn');
    if (editBtn) {
      const dept = departments.find(d => d.id === editBtn.dataset.id);
      if (dept) openEditDeptModal(dept);
      return;
    }
    const delBtn = e.target.closest('.dept-row-del');
    if (delBtn) {
      const id = delBtn.dataset.id;
      if (departments.length <= 1) {
        showInlineBanner(host, 'Minimal harus tersisa 1 departemen.', 'warn');
        return;
      }
      try {
        state.stationeryDepartments = departments.filter(d => d.id !== id);
        await persistDepartmentsState();
        await renderStationeryMaterialsView(host, ctx);
        showInlineBanner(host, 'Departemen berhasil dihapus.', 'ok');
      } catch (err) {
        showInlineBanner(host, formatAppError(err, 'Gagal menghapus departemen.'), 'error');
      }
    }
  });
}

// ============================================================================
// 6B. DASHBOARD SUMMARY HELPER & VEHICLE REPORTS
// ============================================================================
export async function getDashboardModuleSummary(ctx) {
  const currentMonthKey = getLocalCurrentMonthKey();
  if (!ctx?.isDemoMode && ctx?.supabase && !ctx?.forceClientSummary && !opsStateCacheAt) {
    try {
      const { data: bundle, error: bundleErr } = await ctx.supabase.rpc('get_workspace_dashboard_bundle', { p_month: currentMonthKey });
      if (!bundleErr && bundle?.opsSummary) {
        return bundle.opsSummary;
      }
    } catch {
      // Fall back to client computation below if RPC is unavailable
    }
  }
  const [
    state,
    { getEligibleDrivers, reconcileDriverSchedulesAndAttendance },
    { buildPurchasePlanSuggestions }
  ] = await Promise.all([
    loadOpsState(ctx),
    loadDriverLogicModule(),
    loadStationeryLogicModule()
  ]);
  const staffFocusDate = getLocalTodayIso();
  const staffPeriodKey = getStaffPayrollPeriodKeyForDate(staffFocusDate, state.settings);
  const currentHalfPeriod = getCurrentDriverHalfPeriod();
  const allEmployees = getAllKnownEmployees(ctx);
  const staffEmployees = getStaffEmployeesList(ctx, state.settings, 'ALL', false);
  const computedStaff = processStaffAttendancePeriod({
    periodKey: staffPeriodKey,
    employees: staffEmployees,
    rawEvents: state.rawEvents,
    calendarDays: state.calendarDays,
    holidaySchedules: state.conditionalHolidays,
    leaveBalances: state.cutiBalances,
    existingReviews: state.staffReviews,
    mealOverrides: state.staffMealOverrides || [],
    settings: state.settings
  });
  const staffPendingSelectedDate = countPendingStaffForSelectedDate({
    summaries: computedStaff.summaries,
    focusDate: staffFocusDate
  });

  const eligibleDrivers = getEligibleDrivers(allEmployees, state.settings);
  const recDrivers = reconcileDriverSchedulesAndAttendance({
    monthKey: currentMonthKey,
    halfPeriod: currentHalfPeriod,
    drivers: eligibleDrivers,
    schedules: state.driverSchedules,
    rawEvents: state.rawEvents,
    reconciliations: state.driverReconciliations || [],
    calendarDays: state.calendarDays,
    settings: state.settings
  });

  const vehicleUnits = new Set(
    (state.driverSchedules || [])
      .map(s => String(s.vehicle_no || '').trim())
      .filter(Boolean)
  );

  const atkPlan = buildPurchasePlanSuggestions({
    items: state.stationeryItems,
    ledger: state.stationeryMovements,
    purchasePeriod: state.settings.stationery.purchaseHorizon || '1w',
    settings: state.settings
  });
  const atkNeedBuyCount = atkPlan.rows.filter(r => r.deficit > 0).length;
  const atkDraftCount = (state.stationeryPrDrafts || []).filter(
    d => String(d?.status || 'draft').trim().toLowerCase() !== 'posted'
  ).length;

  return {
    staffCount: staffEmployees.length,
    staffPendingSelectedDate,
    staffFocusDate,
    driverCount: eligibleDrivers.length,
    driverAnomalyCount: recDrivers.anomalies.length,
    vehicleCount: vehicleUnits.size,
    vehicleScheduleCount: (state.driverSchedules || []).length,
    atkItemCount: (state.stationeryItems || []).length,
    atkNeedBuyCount,
    atkDraftCount
  };
}

export async function renderVehicleReportsView(host, ctx) {
  const [state, { normalizeScheduleActivities }] = await Promise.all([
    loadOpsState(ctx, false, { domain: 'vehicle' }),
    loadDriverLogicModule()
  ]);
  const schedules = state.driverSchedules || [];
  const deptCounts = new Map();
  schedules.forEach(s => {
    const sec = String(s.section || 'Support').toUpperCase();
    deptCounts.set(sec, (deptCounts.get(sec) || 0) + 1);
  });

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Vehicle Reports</h2>
          </div>
          <div class="ops-actions">
            <button type="button" class="btn btn-primary" id="ops-veh-xlsx">Export Excel</button>
          </div>
        </div>
      </div>

      <div class="kpi-grid ops-kpi-4">
        <div class="card kpi-card"><div class="kpi-label">Total Perjalanan Operasional</div><div class="kpi-val">${schedules.length}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Support Trips</div><div class="kpi-val">${deptCounts.get('SUPPORT') || 0}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Indoor / Outdoor Trips</div><div class="kpi-val">${(deptCounts.get('INDOOR') || 0) + (deptCounts.get('OUTDOOR') || 0)}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Radin Trips</div><div class="kpi-val">${deptCounts.get('RADIN') || 0}</div></div>
      </div>

      <div class="card ops-card">
        <h3>Riwayat Penggunaan Armada &amp; Penugasan Driver</h3>
        <div class="table-wrap" style="margin-top:10px">
          <table>
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Departemen</th>
                <th>Driver</th>
                <th>No. Polisi / Catatan</th>
                <th>Kegiatan</th>
              </tr>
            </thead>
            <tbody id="ops-veh-tbody"></tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  renderChunkedRows(
    host.querySelector('#ops-veh-tbody'),
    schedules,
    s => `
      <tr>
        <td class="nowrap" data-sort-value="${esc(s.work_date || '')}"><b>${esc(formatDmyDash(s.work_date))}</b></td>
        <td><span class="pill">${esc(String(s.section || 'Support').toUpperCase())}</span></td>
        <td><b>${esc(s.driver_name)}</b> <small><code>${esc(s.employee_no)}</code></small></td>
        <td>${esc(s.vehicle_no || s.notes || '-')}</td>
        <td>${esc(s.destination || normalizeScheduleActivities(s).map(a => a.activity).filter(Boolean).join(' + ') || '-')}</td>
      </tr>
    `,
    {
      initialCount: 25,
      chunkSize: 35,
      emptyHtml: '<tr><td colspan="5" class="empty">Belum ada data perjalanan kendaraan tercatat.</td></tr>'
    }
  );

  host.querySelector('#ops-veh-xlsx')?.addEventListener('click', async () => {
    const aoa = [
      ['Tanggal', 'Departemen', 'Driver', 'NIK', 'No. Polisi / Catatan', 'Kegiatan'],
      ...schedules.map(s => [
        s.work_date,
        String(s.section || 'Support').toUpperCase(),
        s.driver_name,
        s.employee_no,
        s.vehicle_no || s.notes || '',
        s.destination || ''
      ])
    ];
    await exportSheetXlsx('Vehicle_Operations_Report.xlsx', 'Vehicle Report', aoa);
  });
}

// ============================================================================
// 7. SYSTEM SETTINGS -> OPERATIONS & FORMULAS (GROUPED TABS, SCHEDULES, DRIVER RULES, SIGNATORIES)
// ============================================================================
export async function renderOpsSettingsView(host, ctx) {
  const state = await loadOpsState(ctx, false, { domain: 'settings' });
  const s = state.settings;
  const ws = s.attendance.workSchedules;
  const sig = s.driver.signatories;
  const hrmsCfg = normalizeHrmsConnectorConfig(state.hrmsConfig || {});
  const employees = getAllKnownEmployees(ctx)
    .filter(e => isEmployeeActive(e))
    .sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || '')));
  const activeTab = host.dataset.opsSetTab || 'schedules';
  const effectiveMealExceptions = (!s.attendance.mealExceptionsManaged &&
    s.attendance.exemptReholzSurabayaFromMeal !== false &&
    !(s.attendance.mealExceptions || []).length)
    ? buildDefaultReholzSurabayaMealExceptions(employees)
    : (s.attendance.mealExceptions || []);

  const empOptions = (selectedNik = '') => {
    const normSel = compactNik(selectedNik);
    return `<option value="">-- Pilih dari Employee Directory --</option>` + employees.map(e =>
      `<option value="${esc(e.employee_no)}" data-name="${esc(e.full_name)}" data-pos="${esc(e.position || '')}" title="${esc(formatCompanyEntityName(e.company_entity || ''))}" ${compactNik(e.employee_no) === normSel ? 'selected' : ''}>${esc(e.full_name)} (${esc(e.employee_no)} · ${esc(normalizeCompanyEntity(e.company_entity || ''))} · ${esc(e.home_base || 'PASURUAN')})</option>`
    ).join('');
  };

  const buildMealExcRowHtml = (mex = {}) => `
    <tr class="meal-exc-row" data-auto-rule="${esc(mex.autoRule || '')}">
      <td><select class="input meal-exc-emp">${empOptions(mex.employee_no || '')}</select></td>
      <td>
        <select class="input meal-exc-mode">
          <option value="none" ${mex.mode !== 'custom_amount' ? 'selected' : ''}>Tidak Dapat (Rp 0)</option>
          <option value="custom_amount" ${mex.mode === 'custom_amount' ? 'selected' : ''}>Nominal Khusus</option>
        </select>
      </td>
      <td><input type="number" min="0" class="input meal-exc-wd" value="${mex.mode === 'custom_amount' ? (mex.weekdayAmount ?? 0) : 0}" ${mex.mode !== 'custom_amount' ? 'disabled' : ''}></td>
      <td><input type="number" min="0" class="input meal-exc-sat" value="${mex.mode === 'custom_amount' ? (mex.saturdayAmount ?? 0) : 0}" ${mex.mode !== 'custom_amount' ? 'disabled' : ''}></td>
      <td>
        <label class="ops-check" style="margin:0;white-space:nowrap">
          <input type="checkbox" class="meal-exc-ekstra" ${mex.includeEkstraMeal ? 'checked' : ''}>
          <span>Tetap dapat OT</span>
        </label>
      </td>
      <td>
        <label class="ops-check" style="margin:0;white-space:nowrap">
          <input type="checkbox" class="meal-exc-att" ${mex.excludeAttendance ? 'checked' : ''}>
          <span>Kecualikan Absen</span>
        </label>
      </td>
      <td><input type="text" class="input meal-exc-reason" value="${esc(mex.reason || '')}" placeholder="Contoh: Tunjangan makan bulanan"></td>
      <td><button type="button" class="btn btn-sm btn-secondary meal-exc-del">Hapus</button></td>
    </tr>
  `;

  const renderSigSelector = (prefix, roleLabel, nikVal, nameVal, titleVal) => `
    <div class="ops-sig-editor-box">
      <label class="ops-field"><span>Label Kolom</span><input type="text" class="input" id="${prefix}-label" value="${esc(roleLabel)}"></label>
      <label class="ops-field"><span>Pilih Karyawan (Directory)</span>
        <select class="input ops-sig-emp-pick" data-target-prefix="${prefix}">
          ${empOptions(nikVal)}
        </select>
      </label>
      <label class="ops-field"><span>Nama Penandatangan</span><input type="text" class="input" id="${prefix}-name" value="${esc(nameVal)}"></label>
      <label class="ops-field"><span>Jabatan Cetak</span><input type="text" class="input" id="${prefix}-title" value="${esc(titleVal)}"></label>
      <input type="hidden" id="${prefix}-nik" value="${esc(nikVal)}">
    </div>
  `;

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>System &amp; Settings — Operations, Formulas &amp; Workflows</h2>
          </div>
          <div class="ops-actions">
            <button type="button" class="btn btn-secondary" id="ops-set-reset">Reset Default</button>
            <button type="button" class="btn btn-primary" id="ops-set-save">Simpan Konfigurasi</button>
          </div>
        </div>
        <div class="tab-bar" role="tablist" style="margin-top:12px">
          <button type="button" class="tab-btn ${activeTab === 'schedules' ? 'active' : ''}" data-tab="schedules">Jadwal Kerja &amp; Staff</button>
          <button type="button" class="tab-btn ${activeTab === 'driver' ? 'active' : ''}" data-tab="driver">Driver &amp; Tarif Lembur</button>
          <button type="button" class="tab-btn ${activeTab === 'signatories' ? 'active' : ''}" data-tab="signatories">Penandatangan Laporan</button>
          <button type="button" class="tab-btn ${activeTab === 'cuti' ? 'active' : ''}" data-tab="cuti">Cuti Policy</button>
          <button type="button" class="tab-btn ${activeTab === 'stationery' ? 'active' : ''}" data-tab="stationery">Stationery &amp; Departemen</button>
          <button type="button" class="tab-btn ${activeTab === 'hrms' ? 'active' : ''}" data-tab="hrms">Integrasi HRMS</button>
        </div>
      </div>

      <!-- TAB 1: JADWAL KERJA & STAFF -->
      <div class="ops-stack ${activeTab === 'schedules' ? '' : 'hidden'}" data-panel="schedules">
        <div class="card ops-card">
          <h3>Jadwal Kerja Standar Staff — PT. Mitra Binamandiri Makmur</h3>
          <div class="ops-schedule-blocks" style="margin-top:12px">
            <div class="ops-subbox">
              <h4>1. Home Base Pasuruan</h4>
              <div class="ops-form-grid">
                <label class="ops-field"><span>Senin – Jumat Masuk</span><input id="ws-pas-wd-s" type="time" class="input" value="${esc(ws.pasuruan.weekdayStart)}"></label>
                <label class="ops-field"><span>Senin – Jumat Pulang</span><input id="ws-pas-wd-e" type="time" class="input" value="${esc(ws.pasuruan.weekdayEnd)}"></label>
                <label class="ops-field"><span>Sabtu Masuk</span><input id="ws-pas-sat-s" type="time" class="input" value="${esc(ws.pasuruan.saturdayStart)}"></label>
                <label class="ops-field"><span>Sabtu Pulang</span><input id="ws-pas-sat-e" type="time" class="input" value="${esc(ws.pasuruan.saturdayEnd)}"></label>
              </div>
            </div>
            <div class="ops-subbox">
              <h4>2. Home Base Surabaya &amp; Jakarta</h4>
              <div class="ops-form-grid">
                <label class="ops-field"><span>Senin – Jumat Masuk</span><input id="ws-sby-wd-s" type="time" class="input" value="${esc(ws.surabayaJakarta.weekdayStart)}"></label>
                <label class="ops-field"><span>Senin – Jumat Pulang</span><input id="ws-sby-wd-e" type="time" class="input" value="${esc(ws.surabayaJakarta.weekdayEnd)}"></label>
                <label class="ops-field"><span>Sabtu Masuk</span><input id="ws-sby-sat-s" type="time" class="input" value="${esc(ws.surabayaJakarta.saturdayStart)}"></label>
                <label class="ops-field"><span>Sabtu Pulang</span><input id="ws-sby-sat-e" type="time" class="input" value="${esc(ws.surabayaJakarta.saturdayEnd)}"></label>
              </div>
            </div>
          </div>
        </div>

        <div class="card ops-card">
          <div class="ops-head">
            <div>
              <h3>3. Home Base Kiln Dry — Jadwal Khusus Per Personil (Jabatan MMD)</h3>
            </div>
            <button type="button" class="btn btn-sm btn-secondary" id="ws-kiln-add">+ Tambah Personil Kiln Dry</button>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Karyawan (MMD)</th><th>Sen–Jum Masuk</th><th>Sen–Jum Pulang</th><th>Sabtu Masuk</th><th>Sabtu Pulang</th><th>Catatan</th><th>Aksi</th></tr></thead>
              <tbody id="ws-kiln-tbody">
                ${ws.kilnDryPersonnel.map((k, idx) => `
                  <tr class="ws-kiln-row" data-idx="${idx}">
                    <td>
                      <select class="input ws-kiln-emp">${empOptions(k.employee_no)}</select>
                    </td>
                    <td><input type="time" class="input ws-kiln-wds" value="${esc(k.weekdayStart)}"></td>
                    <td><input type="time" class="input ws-kiln-wde" value="${esc(k.weekdayEnd)}"></td>
                    <td><input type="time" class="input ws-kiln-ss" value="${esc(k.saturdayStart)}"></td>
                    <td><input type="time" class="input ws-kiln-se" value="${esc(k.saturdayEnd)}"></td>
                    <td><input type="text" class="input ws-kiln-note" value="${esc(k.notes || '')}"></td>
                    <td><button type="button" class="btn btn-sm btn-secondary ws-kiln-del">Hapus</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card ops-card">
          <div class="ops-head">
            <div>
              <h3>4. Pengecualian Jadwal Manual Per Karyawan</h3>
            </div>
            <button type="button" class="btn btn-sm btn-secondary" id="ws-exc-add">+ Tambah Pengecualian Manual</button>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Karyawan</th><th>Label Home Base</th><th>Sen–Jum Masuk</th><th>Sen–Jum Pulang</th><th>Sabtu Masuk</th><th>Sabtu Pulang</th><th>Alasan Pengecualian</th><th>Aksi</th></tr></thead>
              <tbody id="ws-exc-tbody">
                ${ws.manualExceptions.length ? ws.manualExceptions.map(ex => `
                  <tr class="ws-exc-row">
                    <td><select class="input ws-exc-emp">${empOptions(ex.employee_no)}</select></td>
                    <td><input type="text" class="input ws-exc-hb" value="${esc(ex.homeBase || 'Pengecualian Manual')}"></td>
                    <td><input type="time" class="input ws-exc-wds" value="${esc(ex.weekdayStart)}"></td>
                    <td><input type="time" class="input ws-exc-wde" value="${esc(ex.weekdayEnd)}"></td>
                    <td><input type="time" class="input ws-exc-ss" value="${esc(ex.saturdayStart)}"></td>
                    <td><input type="time" class="input ws-exc-se" value="${esc(ex.saturdayEnd)}"></td>
                    <td><input type="text" class="input ws-exc-reason" value="${esc(ex.reason || '')}" placeholder="Alasan khusus"></td>
                    <td><button type="button" class="btn btn-sm btn-secondary ws-exc-del">Hapus</button></td>
                  </tr>
                `).join('') : '<tr class="ws-exc-empty"><td colspan="8" class="empty">Belum ada pengecualian manual jadwal staff. Klik "+ Tambah Pengecualian Manual".</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card ops-card">
          <h3>5. Ambang Terlambat, Pulang Awal, Uang Makan &amp; Parameter Staff</h3>
          <div class="ops-form-grid">
            <label class="ops-field"><span>Batas Terlambat (&ge; N mnt dr masuk)</span><input id="set-att-late-min" type="number" class="input" value="${s.attendance.lateThresholdMinutes}"></label>
            <label class="ops-field"><span>Batas Pulang Awal PA (&ge; N mnt sblm pulang)</span><input id="set-att-early-min" type="number" class="input" value="${s.attendance.earlyLeaveThresholdMinutes}"></label>
            <label class="ops-field"><span>Prioritas Jika T &amp; PA Bersamaan</span>
              <select id="set-att-late-pa-prio" class="input">
                <option value="T" ${s.attendance.lateAndEarlyPriority === 'T' ? 'selected' : ''}>Terlambat (T) Didahulukan</option>
                <option value="PA" ${s.attendance.lateAndEarlyPriority === 'PA' ? 'selected' : ''}>Pulang Awal (PA) Didahulukan</option>
              </select>
            </label>
            <label class="ops-field"><span>Batas Hangus Uang Makan (&ge; N mnt)</span><input id="set-att-meal-min" type="number" class="input" value="${s.attendance.mealThresholdMinutes}"></label>
            <label class="ops-field"><span>Tarif Uang Makan Sen–Jum (Rp)</span><input id="set-att-meal-amt" type="number" class="input" value="${s.attendance.mealAllowanceAmount}"></label>
            <label class="ops-field"><span>Jam Min Pulang Sen–Jum Dapat Makan</span><input id="set-att-early-meal-cut" type="time" class="input" value="${esc(s.attendance.earlyLeaveMealCutoffTime || '15:00')}"></label>
            <label class="ops-field"><span>Jam Min Pulang Sabtu Dapat Makan</span><input id="set-att-sat-meal-cut" type="time" class="input" value="${esc(s.attendance.saturdayMealCutoffTime || '15:00')}"></label>
            <label class="ops-field"><span>Tarif Uang Makan Sabtu (Rp)</span><input id="set-att-sat-meal-amt" type="number" class="input" value="${s.attendance.saturdayMealAllowanceAmount ?? 7500}"></label>
            <label class="ops-field"><span>Tarif Uang Makan Hari Libur (Rp)</span><input id="set-att-hol-meal-amt" type="number" class="input" value="${s.attendance.holidayMealAmount ?? 10000}"></label>
            <label class="ops-field"><span>Min Jam OT Ekstra Meal (jam)</span><input id="set-att-em-min-hrs" type="number" step="0.5" min="0.5" max="12" class="input" value="${s.attendance.ekstraMealMinHours ?? 2}"></label>
            <label class="ops-field"><span>Ekstra Meal OT 2 Jam Ke-1 (Rp)</span><input id="set-att-em-1" type="number" class="input" value="${s.attendance.ekstraMealFirst2hAmount ?? 6000}"></label>
            <label class="ops-field"><span>Ekstra Meal OT 2 Jam Ke-2 (Rp)</span><input id="set-att-em-2" type="number" class="input" value="${s.attendance.ekstraMealSecond2hAmount ?? 8000}"></label>
            <label class="ops-field"><span>Ekstra Meal OT 2 Jam Ke-3+ (Rp)</span><input id="set-att-em-3" type="number" class="input" value="${s.attendance.ekstraMealNext2hAmount ?? 10000}"></label>
            <label class="ops-field"><span>Hari Mulai Periode Uang Makan</span>
              <select id="set-att-meal-start" class="input">
                <option value="5" ${Number(s.attendance.mealPeriodStartDay) === 5 ? 'selected' : ''}>Jumat (Jumat s/d Kamis)</option>
                <option value="1" ${Number(s.attendance.mealPeriodStartDay) === 1 ? 'selected' : ''}>Senin (Senin s/d Minggu)</option>
                <option value="6" ${Number(s.attendance.mealPeriodStartDay) === 6 ? 'selected' : ''}>Sabtu</option>
                <option value="0" ${Number(s.attendance.mealPeriodStartDay) === 0 ? 'selected' : ''}>Minggu</option>
              </select>
            </label>
            <label class="ops-field"><span>Panjang Siklus Uang Makan (hari)</span><input id="set-att-meal-len" type="number" min="1" max="14" class="input" value="${s.attendance.mealPeriodLengthDays}"></label>
            <label class="ops-field"><span>Batas Tepat Waktu Mitra</span><input id="set-att-mitra-late" type="text" class="input" value="${esc(addMinutesToScheduleCutoff(ws.pasuruan.weekdayStart, s.attendance.lateThresholdMinutes))}"></label>
            <label class="ops-field"><span>Batas Tepat Waktu Radin (HH:MM:SS)</span><input id="set-att-radin-late" type="text" class="input" value="${esc(s.attendance.radinLateCutoffTime)}"></label>
            <label class="ops-field"><span>Hari Mulai Cutoff Payroll Staff</span><input id="set-att-start" type="number" class="input" value="${s.attendance.cutoffStartDay}"></label>
            <label class="ops-field"><span>Hari Akhir Cutoff Payroll Staff</span><input id="set-att-end" type="number" class="input" value="${s.attendance.cutoffEndDay}"></label>
            <label class="ops-field"><span>Basis Hari Kerja</span><input id="set-att-basis" type="number" class="input" value="${s.attendance.workingDaysBasis}"></label>
            <label class="ops-field"><span>Batas Maks Hari Dibayar</span><input id="set-att-cap" type="number" class="input" value="${s.attendance.maxPaidDaysCap}"></label>
            <label class="ops-field"><span>Bobot Potongan Terlambat (T)</span><input id="set-att-tweight" type="number" step="0.05" class="input" value="${s.attendance.latePenaltyWeight}"></label>
            <label class="ops-field"><span>Kredit Masuk Hari Libur</span><input id="set-att-hweight" type="number" step="0.05" class="input" value="${s.attendance.holidayCreditWeight}"></label>
            <label class="ops-field"><span>Ambang SP (Rasio Ketidakhadiran)</span><input id="set-att-warn" type="number" step="0.01" class="input" value="${s.attendance.warningAbsenceThreshold}"></label>
            <label class="ops-field"><span>Default Hari Tanpa Tap</span>
              <select id="set-att-nopunch" class="input">
                <option value="PERLU_PEMERIKSAAN_HR" ${s.attendance.autoMarkNoPunchAs === 'PERLU_PEMERIKSAAN_HR' ? 'selected' : ''}>Perlu Penyesuaian HR</option>
                <option value="A" ${s.attendance.autoMarkNoPunchAs === 'A' ? 'selected' : ''}>Mangkir (A) Otomatis</option>
                <option value="L" ${s.attendance.autoMarkNoPunchAs === 'L' ? 'selected' : ''}>Diliburkan (L) Otomatis</option>
              </select>
            </label>
            <label class="ops-check"><input id="set-att-meal-enabled" type="checkbox" ${s.attendance.mealAllowanceEnabled !== false ? 'checked' : ''}> <span>Aktifkan Uang Makan Reguler</span></label>
            <label class="ops-check"><input id="set-att-early-meal-enabled" type="checkbox" ${s.attendance.earlyLeaveMealForfeitEnabled !== false ? 'checked' : ''}> <span>Sen–Jum pulang &lt; batas jam hanguskan uang makan</span></label>
            <label class="ops-check"><input id="set-att-sat-meal-enabled" type="checkbox" ${s.attendance.saturdayMealEnabled !== false ? 'checked' : ''}> <span>Aktifkan Uang Makan Hari Sabtu</span></label>
            <label class="ops-check"><input id="set-att-sat-meal-req-cut" type="checkbox" ${s.attendance.saturdayMealRequireCutoff !== false ? 'checked' : ''}> <span>Sabtu wajib pulang &ge; jam batas</span></label>
            <label class="ops-check"><input id="set-att-hol-meal-enabled" type="checkbox" ${s.attendance.holidayMealEnabled ? 'checked' : ''}> <span>Dapat Uang Makan saat masuk Hari Libur</span></label>
            <label class="ops-check"><input id="set-att-meal-req-out" type="checkbox" ${s.attendance.mealRequireCheckout ? 'checked' : ''}> <span>Wajib memiliki tap pulang untuk Uang Makan</span></label>
            <label class="ops-check"><input id="set-att-em-enabled" type="checkbox" ${s.attendance.ekstraMealEnabled !== false ? 'checked' : ''}> <span>Aktifkan Ekstra Meal Lembur (OT)</span></label>
            <label class="ops-check"><input id="set-att-exempt-reholz-sby" type="checkbox" ${s.attendance.exemptReholzSurabayaFromMeal !== false ? 'checked' : ''}> <span>Kecualikan Semua Reholz Surabaya dari Uang Makan</span></label>
            <label class="ops-check"><input id="set-att-exempt-drv" type="checkbox" ${s.attendance.exemptDriverLateFlag ? 'checked' : ''}> <span>Kecualikan Driver dari flag Terlambat (T)</span></label>
            <label class="ops-check"><input id="set-att-lock-rev" type="checkbox" ${s.attendance.preserveConfirmedReviews ? 'checked' : ''}> <span>Kunci penyesuaian HR terkonfirmasi</span></label>
            <label class="ops-check"><input id="set-att-meal-manual-h" type="checkbox" ${s.attendance.mealAutoOnManualHadir ? 'checked' : ''}> <span>Otomatis Uang Makan saat manual H tanpa tap</span></label>
            <label class="ops-check"><input id="set-att-rep-inc-h" type="checkbox" ${s.attendance.includeHInReportTotals ? 'checked' : ''}> <span>Tampilkan kolom Total H pada Report Absensi</span></label>
          </div>
          <div class="ops-subbox" style="margin-top:12px">
            <div class="ops-head" style="margin-bottom:8px">
              <div>
                <h4>Pengecualian Uang Makan Per Karyawan (Nominal Khusus / Tidak Dapat)</h4>
              </div>
              <button type="button" class="btn btn-sm btn-secondary" id="meal-exc-add">+ Tambah Pengecualian</button>
            </div>
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Karyawan</th>
                    <th>Aturan Khusus</th>
                    <th>Nominal Sen–Jum (Rp)</th>
                    <th>Nominal Sabtu (Rp)</th>
                    <th>Ekstra Meal OT</th>
                    <th>Absen</th>
                    <th>Alasan / Catatan</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody id="meal-exc-tbody">
                  ${effectiveMealExceptions.length ? effectiveMealExceptions.map(mex => buildMealExcRowHtml(mex)).join('') : '<tr class="meal-exc-empty"><td colspan="8" class="empty">Belum ada pengecualian uang makan per karyawan. Klik "+ Tambah Pengecualian".</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
          <div class="ops-subbox" style="margin-top:12px">
            <div class="ops-head" style="margin-bottom:8px">
              <div>
                <h4>Pengecualian Absensi Staff (Tidak Masuk Antrian Penyesuaian &amp; Rekap Absensi)</h4>
              </div>
              <button type="button" class="btn btn-sm btn-secondary" id="att-excl-add">+ Tambah Pengecualian Absensi</button>
            </div>
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Karyawan</th>
                    <th>Alasan / Jabatan</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody id="att-excl-tbody">
                  ${(s.attendance.excludedEmployees || []).length ? (s.attendance.excludedEmployees || []).map(ex => `
                    <tr class="att-excl-row">
                      <td><select class="input att-excl-emp">${empOptions(ex.employee_no || '')}</select></td>
                      <td><input type="text" class="input att-excl-reason" value="${esc(ex.reason || '')}" placeholder="Contoh: Direktur / Penugasan Khusus"></td>
                      <td><button type="button" class="btn btn-sm btn-secondary att-excl-del">Hapus</button></td>
                    </tr>
                  `).join('') : '<tr class="att-excl-empty"><td colspan="3" class="empty">Belum ada pengecualian khusus. Klik "+ Tambah Pengecualian Absensi".</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
          <div class="ops-subbox" style="margin-top:12px">
            <h4>Kamus Kode Kehadiran Staff (11 Kode Standar)</h4>
            <div class="ops-form-grid" style="margin-top:10px">
              ${STAFF_ATTENDANCE_CODE_ORDER.map(c => `
                <label class="ops-field"><span>Kode <code>${c}</code></span><input id="set-att-cb-${c}" type="text" class="input" value="${esc(s.attendance.codebook?.[c] || DEFAULT_STAFF_CODEBOOK[c])}"></label>
              `).join('')}
            </div>
          </div>
          <div class="ops-subbox" style="margin-top:12px">
            <h4>Adjust Manual Uang Makan (Case Tertentu)</h4>
            <div class="ops-form-grid" style="margin-top:8px">
              <label class="ops-field"><span>Karyawan</span><select id="meal-ov-emp" class="input">${empOptions('')}</select></label>
              <label class="ops-field"><span>Tanggal</span><input id="meal-ov-date" type="date" class="input" value="${esc(getLocalTodayIso())}"></label>
              <label class="ops-field"><span>Status Uang Makan</span>
                <select id="meal-ov-eligible" class="input">
                  <option value="true">Berikan Uang Makan (Override Ya)</option>
                  <option value="false">Cabut Uang Makan (Override Tidak)</option>
                </select>
              </label>
              <label class="ops-field"><span>Alasan Manual</span><input id="meal-ov-reason" type="text" class="input" placeholder="Tugas luar pagi / Finger error"></label>
              <div class="ops-field ops-field-end"><button type="button" class="btn btn-sm btn-secondary" id="meal-ov-add">Simpan Adjust Uang Makan</button></div>
            </div>
            ${state.staffMealOverrides?.length ? `
              <div class="table-wrap" style="margin-top:8px">
                <table>
                  <thead><tr><th>Tanggal</th><th>NIK</th><th>Nama</th><th>Status</th><th>Alasan</th><th>Aksi</th></tr></thead>
                  <tbody>
                    ${state.staffMealOverrides.map(m => `
                      <tr>
                        <td data-sort-value="${esc(m.work_date || '')}">${esc(formatDmyDash(m.work_date))}</td>
                        <td><code>${esc(m.employee_no)}</code></td>
                        <td>${esc(m.employee_name)}</td>
                        <td>${m.eligible ? '<span class="pill green">Dapat Uang Makan</span>' : '<span class="pill danger">Tidak Dapat</span>'}</td>
                        <td>${esc(m.reason || '-')}</td>
                        <td><button type="button" class="btn btn-sm btn-secondary meal-ov-del" data-id="${esc(m.id)}">Hapus</button></td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            ` : ''}
          </div>
        </div>
      </div>

      <!-- TAB 2: DRIVER & TARIF LEMBUR -->
      <div class="ops-stack ${activeTab === 'driver' ? '' : 'hidden'}" data-panel="driver">
        <div class="card ops-card">
          <h3>Aturan Driver, Jam Normal, Lembur &amp; Potongan BPJS</h3>
          <div class="ops-form-grid">
            <label class="ops-field"><span>Filter Jabatan Driver</span><input id="set-drv-pos" type="text" class="input" value="${esc(s.driver.requiredPositionKeyword)}"></label>
            <label class="ops-field"><span>Daftar Nama Dikecualikan (pisah koma)</span><input id="set-drv-excl" type="text" class="input" value="${esc(s.driver.excludedDriverNames.join(', '))}"></label>
            <label class="ops-field"><span>Jam Normal Senin–Jumat</span><input id="set-drv-wd-norm" type="number" class="input" value="${s.driver.weekdayNormalHours}"></label>
            <label class="ops-field"><span>Jam Normal Sabtu</span><input id="set-drv-sat-norm" type="number" class="input" value="${s.driver.saturdayNormalHours}"></label>
            <label class="ops-field"><span>Upah Bulanan Dasar (Rp)</span><input id="set-drv-monthly" type="number" class="input" value="${s.driver.defaultMonthlyWage}"></label>
            <label class="ops-field"><span>Pembagi Hari Kerja</span><input id="set-drv-div" type="number" class="input" value="${s.driver.workingDayDivisor}"></label>
            <label class="ops-field"><span>Upah Harian (=147.000)</span><input id="set-drv-daily" type="number" class="input" value="${s.driver.defaultDailyWage}"></label>
            <label class="ops-field"><span>Potongan BPJS (Rp)</span><input id="set-drv-bpjs" type="number" class="input" value="${s.driver.bpjsDefaultAmount}"></label>
            <label class="ops-field"><span>Aturan Periode Potongan BPJS</span>
              <select id="set-drv-bpjs-rule" class="input">
                <option value="period2_only" ${s.driver.bpjsPeriodRule === 'period2_only' ? 'selected' : ''}>Periode 16 – Akhir Bulan Saja</option>
                <option value="always" ${s.driver.bpjsPeriodRule === 'always' ? 'selected' : ''}>Semua Periode (P1 &amp; P2)</option>
                <option value="none" ${s.driver.bpjsPeriodRule === 'none' ? 'selected' : ''}>Tidak Dipotong</option>
              </select>
            </label>
            <label class="ops-field"><span>Potong Istirahat jika OT &gt; (jam)</span><input id="set-drv-brk-thr" type="number" step="0.5" class="input" value="${s.driver.overtimeBreakThresholdHours}"></label>
            <label class="ops-field"><span>Durasi Potongan Istirahat (jam)</span><input id="set-drv-brk-ded" type="number" step="0.5" class="input" value="${s.driver.overtimeBreakDeductionHours}"></label>
            <label class="ops-field"><span>Lokasi Cetak Laporan</span><input id="set-drv-loc" type="text" class="input" value="${esc(s.driver.reportLocationLabel)}"></label>
            <label class="ops-field"><span>Warna Stabilo Label Section (Summary/Indoor/dll)</span><input id="set-drv-sec-hl" type="color" class="input" value="${esc(s.driver.sectionHighlightColor || '#ffff00')}" style="padding:3px 6px;height:38px"></label>
            <label class="ops-field"><span>Ekstra / 0.5j OT Hari Biasa (&gt;15j)</span><input id="set-drv-wk-ext" type="number" class="input" value="${s.driver.extraWeekdayHalfHourIncrement}"></label>
            <label class="ops-field"><span>Ekstra / 0.5j OT Hari Besar (&gt;12j)</span><input id="set-drv-hol-ext" type="number" class="input" value="${s.driver.extraHolidayHalfHourIncrement}"></label>
            <label class="ops-check"><input id="set-drv-confirmed" type="checkbox" ${s.driver.payrollRulesConfirmed ? 'checked' : ''}> <span>Aturan Payroll Driver Aktif</span></label>
          </div>
        </div>

        <div class="ops-schedule-blocks">
          <div class="card ops-card">
            <div class="ops-head">
              <h3>Tabel Tarif Lembur Hari Biasa (Senin–Sabtu)</h3>
              <button type="button" class="btn btn-sm btn-secondary" id="drv-wk-tariff-add">+ Baris</button>
            </div>
            <div class="table-wrap" style="max-height:360px">
              <table>
                <thead><tr><th>Jam Ke</th><th>Nominal (Rp)</th><th>Aksi</th></tr></thead>
                <tbody id="drv-wk-tariff-tbody">
                  ${s.driver.weekdayOvertimeTariff.map(r => `
                    <tr class="drv-wk-row">
                      <td><input type="number" step="0.5" class="input drv-t-hr" value="${r.hours}"></td>
                      <td><input type="number" class="input drv-t-amt" value="${r.amount}"></td>
                      <td><button type="button" class="btn btn-sm btn-secondary drv-t-del">Hapus</button></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>

          <div class="card ops-card">
            <div class="ops-head">
              <h3>Tabel Tarif Lembur Hari Minggu / Besar</h3>
              <button type="button" class="btn btn-sm btn-secondary" id="drv-hol-tariff-add">+ Baris</button>
            </div>
            <div class="table-wrap" style="max-height:360px">
              <table>
                <thead><tr><th>Jam Ke</th><th>Nominal (Rp)</th><th>Aksi</th></tr></thead>
                <tbody id="drv-hol-tariff-tbody">
                  ${s.driver.holidayOvertimeTariff.map(r => `
                    <tr class="drv-hol-row">
                      <td><input type="number" step="0.5" class="input drv-t-hr" value="${r.hours}"></td>
                      <td><input type="number" class="input drv-t-amt" value="${r.amount}"></td>
                      <td><button type="button" class="btn btn-sm btn-secondary drv-t-del">Hapus</button></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <!-- TAB 3: PENANDATANGAN LAPORAN -->
      <div class="ops-stack ${activeTab === 'signatories' ? '' : 'hidden'}" data-panel="signatories">
        <div class="card ops-card">
          <h3>Penandatangan Laporan Summary Driver (2 Kolom)</h3>
          <div class="ops-schedule-blocks" style="margin-top:10px">
            ${renderSigSelector('sig-sum-l', sig.summary.leftLabel, sig.summary.leftNik, sig.summary.leftName, sig.summary.leftTitle)}
            ${renderSigSelector('sig-sum-r', sig.summary.rightLabel, sig.summary.rightNik, sig.summary.rightName, sig.summary.rightTitle)}
          </div>
        </div>
        <div class="card ops-card">
          <h3>Penandatangan Laporan Driver SUPPORT (3 Kolom — Dibuat, Disetujui, Diketahui)</h3>
          <div class="ops-schedule-blocks-3" style="margin-top:10px">
            ${renderSigSelector('sig-sup-l', sig.support.leftLabel, sig.support.leftNik, sig.support.leftName, sig.support.leftTitle)}
            ${renderSigSelector('sig-sup-m', sig.support.midLabel, sig.support.midNik, sig.support.midName, sig.support.midTitle)}
            ${renderSigSelector('sig-sup-r', sig.support.rightLabel, sig.support.rightNik, sig.support.rightName, sig.support.rightTitle)}
          </div>
        </div>
        <div class="card ops-card">
          <h3>Penandatangan Laporan Driver INDOOR (3 Kolom — Dibuat, Disetujui, Diketahui)</h3>
          <div class="ops-schedule-blocks-3" style="margin-top:10px">
            ${renderSigSelector('sig-ind-l', sig.indoor.leftLabel, sig.indoor.leftNik, sig.indoor.leftName, sig.indoor.leftTitle)}
            ${renderSigSelector('sig-ind-m', sig.indoor.midLabel, sig.indoor.midNik, sig.indoor.midName, sig.indoor.midTitle)}
            ${renderSigSelector('sig-ind-r', sig.indoor.rightLabel, sig.indoor.rightNik, sig.indoor.rightName, sig.indoor.rightTitle)}
          </div>
        </div>
        <div class="card ops-card">
          <h3>Penandatangan Laporan Driver OUTDOOR (3 Kolom — Dibuat, Disetujui, Diketahui)</h3>
          <div class="ops-schedule-blocks-3" style="margin-top:10px">
            ${renderSigSelector('sig-out-l', sig.outdoor.leftLabel, sig.outdoor.leftNik, sig.outdoor.leftName, sig.outdoor.leftTitle)}
            ${renderSigSelector('sig-out-m', sig.outdoor.midLabel, sig.outdoor.midNik, sig.outdoor.midName, sig.outdoor.midTitle)}
            ${renderSigSelector('sig-out-r', sig.outdoor.rightLabel, sig.outdoor.rightNik, sig.outdoor.rightName, sig.outdoor.rightTitle)}
          </div>
        </div>
        <div class="card ops-card">
          <h3>Penandatangan Laporan Driver RADIN (3 Kolom — Dibuat, Disetujui, Diketahui)</h3>
          <div class="ops-schedule-blocks-3" style="margin-top:10px">
            ${renderSigSelector('sig-rad-l', sig.radin.leftLabel, sig.radin.leftNik, sig.radin.leftName, sig.radin.leftTitle)}
            ${renderSigSelector('sig-rad-m', sig.radin.midLabel, sig.radin.midNik, sig.radin.midName, sig.radin.midTitle)}
            ${renderSigSelector('sig-rad-r', sig.radin.rightLabel, sig.radin.rightNik, sig.radin.rightName, sig.radin.rightTitle)}
          </div>
        </div>
        <div class="card ops-card">
          <h3>Penandatangan Time Check Sheet Sopir (2 Kolom)</h3>
          <div class="ops-schedule-blocks" style="margin-top:10px">
            ${renderSigSelector('sig-cs-l', sig.checksheet.leftLabel, sig.checksheet.leftNik, sig.checksheet.leftName, sig.checksheet.leftTitle)}
            ${renderSigSelector('sig-cs-r', sig.checksheet.rightLabel, sig.checksheet.rightNik, sig.checksheet.rightName, sig.checksheet.rightTitle)}
          </div>
        </div>
        <div class="card ops-card">
          <h3>Penandatangan Report Absensi &amp; Uang Makan Staff (2 Kolom)</h3>
          <div class="ops-schedule-blocks" style="margin-top:10px">
            ${renderSigSelector('sig-stf-l', sig.staffReport.leftLabel, sig.staffReport.leftNik, sig.staffReport.leftName, sig.staffReport.leftTitle)}
            ${renderSigSelector('sig-stf-r', sig.staffReport.rightLabel, sig.staffReport.rightNik, sig.staffReport.rightName, sig.staffReport.rightTitle)}
          </div>
        </div>
        <div class="card ops-card">
          <div class="ops-head">
            <h3>Penandatangan Purchase Requisition / ATK (Kiri Dibuat Oleh, Kanan Menyetujui Opsional)</h3>
            <label class="ops-check" style="margin:0">
              <input id="set-stk-pr-show-approved" type="checkbox" ${s.stationery.prConfig.showApprovedSignature ? 'checked' : ''}>
              <span>Tampilkan Tanda Tangan Menyetujui</span>
            </label>
          </div>
          <div class="ops-schedule-blocks" style="margin-top:10px">
            ${renderSigSelector('sig-pr-l', s.stationery.prConfig.preparedLabel, s.stationery.prConfig.defaultPreparedNik, s.stationery.prConfig.defaultPreparedName, s.stationery.prConfig.defaultPreparedTitle)}
            <div id="sig-pr-r-wrap" style="${s.stationery.prConfig.showApprovedSignature ? '' : 'opacity:0.55;'}">
              ${renderSigSelector('sig-pr-r', s.stationery.prConfig.approvedLabel, s.stationery.prConfig.defaultApprovedNik, s.stationery.prConfig.defaultApprovedName, s.stationery.prConfig.defaultApprovedTitle)}
            </div>
          </div>
        </div>
      </div>

      <!-- TAB 4: CUTI POLICY -->
      <div class="card ops-card ${activeTab === 'cuti' ? '' : 'hidden'}" data-panel="cuti">
        <h3>Aturan Kuota &amp; Gerbang Konfirmasi Cuti</h3>
        <div class="ops-form-grid">
          <label class="ops-field"><span>Kuota Cuti Tahunan Default</span><input id="set-cuti-quota" type="number" class="input" value="${s.cuti.defaultAnnualQuota}"></label>
          <label class="ops-field"><span>Potongan Cuti Bersama</span><input id="set-cuti-bersama" type="number" class="input" value="${s.cuti.cutiBersamaDeduction}"></label>
          <label class="ops-field"><span>Ambang Hari Peringatan Pembaruan</span><input id="set-cuti-days" type="number" class="input" value="${s.cuti.confirmationDaysThreshold}"></label>
          <label class="ops-check"><input id="set-cuti-gate" type="checkbox" ${s.cuti.enableConfirmationGate ? 'checked' : ''}> <span>Aktifkan Gerbang Konfirmasi Pembaruan Cuti</span></label>
        </div>
      </div>

      <!-- TAB 5: STATIONERY & DEPARTEMEN -->
      <div class="ops-stack ${activeTab === 'stationery' ? '' : 'hidden'}" data-panel="stationery">
        <div class="card ops-card">
          <h3>Pengaturan Stationery / ATK, Departemen &amp; Purchase Plan</h3>
          <div class="ops-form-grid">
            <label class="ops-field"><span>Horizon Rencana Pembelian</span>
              <select id="set-stk-horizon" class="input">
                <option value="1w" ${s.stationery.purchaseHorizon === '1w' ? 'selected' : ''}>1 Minggu (7 hari)</option>
                <option value="2w" ${s.stationery.purchaseHorizon === '2w' ? 'selected' : ''}>2 Minggu (14 hari)</option>
                <option value="1m" ${s.stationery.purchaseHorizon === '1m' ? 'selected' : ''}>1 Bulan (30 hari)</option>
              </select>
            </label>
            <label class="ops-field"><span>Faktor Pengaman (Safety Multiplier)</span><input id="set-stk-safety" type="number" step="0.1" class="input" value="${s.stationery.safetyStockMultiplier}"></label>
            <label class="ops-field"><span>Min Qty Fast Moving</span><input id="set-stk-fast-qty" type="number" class="input" value="${s.stationery.fastMovingMinOutQty}"></label>
            <label class="ops-field"><span>Min Frekuensi Fast Moving</span><input id="set-stk-fast-freq" type="number" class="input" value="${s.stationery.fastMovingMinFreq}"></label>
            <label class="ops-field"><span>Mode Skor ATK</span>
              <select id="set-stk-score" class="input">
                <option value="legacy_excel" ${s.stationery.scoringMode === 'legacy_excel' ? 'selected' : ''}>Legacy Excel (Qty + Freq)</option>
                <option value="weighted" ${s.stationery.scoringMode === 'weighted' ? 'selected' : ''}>Weighted (0.6 Qty + 0.4 Freq)</option>
              </select>
            </label>
            <label class="ops-field"><span>Daftar Departemen (Pisah koma)</span><input id="set-stk-slocs" type="text" class="input" value="${esc(s.stationery.canonicalSlocs.join(', '))}"></label>
          </div>
        </div>

        <div class="card ops-card">
          <h3>Aturan Ranking Frequency Otomatis (Berdasarkan Global Rank Pemakaian)</h3>
          <div class="ops-form-grid" style="margin-top:10px">
            <label class="ops-field"><span>Batas Maks. Rank 1</span><input id="set-stk-ft-vf-max" type="number" min="1" class="input" value="${s.stationery.frequencyTiers.veryFastMaxRank}"></label>
            <label class="ops-field"><span>Label Rank 1 – Batas 1</span><input id="set-stk-ft-vf-lbl" type="text" class="input" value="${esc(s.stationery.frequencyTiers.veryFastLabel)}"></label>
            <label class="ops-field"><span>Batas Maks. Rank 2</span><input id="set-stk-ft-f-max" type="number" min="2" class="input" value="${s.stationery.frequencyTiers.fastMaxRank}"></label>
            <label class="ops-field"><span>Label Rank Berikutnya (2)</span><input id="set-stk-ft-f-lbl" type="text" class="input" value="${esc(s.stationery.frequencyTiers.fastLabel)}"></label>
            <label class="ops-field"><span>Batas Maks. Rank 3</span><input id="set-stk-ft-s-max" type="number" min="3" class="input" value="${s.stationery.frequencyTiers.slowMaxRank}"></label>
            <label class="ops-field"><span>Label Rank Berikutnya (3)</span><input id="set-stk-ft-s-lbl" type="text" class="input" value="${esc(s.stationery.frequencyTiers.slowLabel)}"></label>
            <label class="ops-field"><span>Label Sisa Rank (&gt; Batas 3)</span><input id="set-stk-ft-vs-lbl" type="text" class="input" value="${esc(s.stationery.frequencyTiers.verySlowLabel)}"></label>
          </div>
        </div>

        <div class="card ops-card">
          <h3>Komponen Dokumen &amp; Cetak Purchase Requisition (PR)</h3>
          <div class="ops-form-grid" style="margin-top:10px">
            <label class="ops-field"><span>Judul Dokumen Halaman 1</span><input id="set-stk-pr-title" type="text" class="input" value="${esc(s.stationery.prConfig.prTitle)}"></label>
            <label class="ops-field"><span>Judul Dokumen Lampiran (Hal 2+)</span><input id="set-stk-pr-att-title" type="text" class="input" value="${esc(s.stationery.prConfig.attachmentTitle)}"></label>
            <label class="ops-field"><span>Default Judul Draft PR</span><input id="set-stk-pr-draft-title" type="text" class="input" value="${esc(s.stationery.prConfig.defaultDraftTitle || 'Purchase Requisition ATK')}"></label>
            <label class="ops-field"><span>Prefix Kode Draft PR</span><input id="set-stk-pr-prefix" type="text" class="input" value="${esc(s.stationery.prConfig.draftPrefix)}"></label>
            <label class="ops-field"><span>Lokasi Default Dokumen</span><input id="set-stk-pr-loc" type="text" class="input" value="${esc(s.stationery.prConfig.locationLabel)}"></label>
            <label class="ops-field"><span>Satuan Qty pada Hal 1 PR</span>
              <select id="set-stk-pr-qty-mode" class="input">
                <option value="purchase_unit" ${s.stationery.prConfig.qtyPrintMode === 'purchase_unit' ? 'selected' : ''}>Purchase Unit (PACK / RIM / dll)</option>
                <option value="converted_unit" ${s.stationery.prConfig.qtyPrintMode === 'converted_unit' ? 'selected' : ''}>Converted Unit (PCS / Stok Dasar)</option>
              </select>
            </label>
            <label class="ops-check" style="align-self:end">
              <input id="set-stk-pr-show-approved-tab5" type="checkbox" ${s.stationery.prConfig.showApprovedSignature ? 'checked' : ''}>
              <span>Tampilkan Tanda Tangan Menyetujui pada Print PR</span>
            </label>
          </div>
        </div>
      </div>

      <!-- TAB 6: INTEGRASI HRMS -->
      <div class="card ops-card ${activeTab === 'hrms' ? '' : 'hidden'}" data-panel="hrms">
        <div class="ops-head">
          <div>
            <h3>Penghubung HRMS (Auto-Sync Employee Directory)</h3>
          </div>
          <div class="ops-actions">
            <button type="button" class="btn btn-primary" id="ops-hrms-save-only">Simpan Kredensial HRMS</button>
          </div>
        </div>
        <div class="ops-form-grid" style="margin-top:12px">
          <label class="ops-field" style="grid-column:1 / -1">
            <span>Alamat Web App URL HRMS (/exec)</span>
            <input id="set-hrms-url" type="url" class="input" value="${esc(hrmsCfg.webAppUrl)}" placeholder="https://script.google.com/macros/s/.../exec" autocomplete="off">
          </label>
          <label class="ops-field">
            <span>User / Email HRMS</span>
            <input id="set-hrms-email" type="email" class="input" value="${esc(hrmsCfg.email)}" placeholder="Email akun admin/HR HRMS" autocomplete="off">
          </label>
          <div class="ops-field">
            <span>Password HRMS</span>
            <div class="pin-input-wrap">
              <input id="set-hrms-password" type="password" class="input" placeholder="Password akun HRMS" autocomplete="new-password">
              <button type="button" id="set-hrms-password-eye" class="pin-toggle-btn" aria-label="Tampilkan password HRMS" aria-pressed="false" title="Reveal Password">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- DANGER ZONE: PURGE UPLOADED ATTENDANCE -->
      <div class="card ops-card ops-danger-card">
        <div class="ops-head">
          <div>
            <h3 class="text-danger">Zona Berbahaya &mdash; Hapus Semua Data Upload Attendance</h3>
            <p class="ops-danger-note">Menghapus permanen seluruh riwayat batch upload dan log absensi mentah (penyesuaian manual HR terkonfirmasi tetap dipertahankan).</p>
          </div>
          <div class="ops-actions">
            <button type="button" class="btn btn-danger" id="ops-purge-uploaded-att-btn">Hapus Semua Upload Attendance</button>
          </div>
        </div>
      </div>
    </div>
  `;

  const hrmsUrlInput = host.querySelector('#set-hrms-url');
  const hrmsEmailInput = host.querySelector('#set-hrms-email');
  const hrmsPassInput = host.querySelector('#set-hrms-password');
  const hrmsEyeBtn = host.querySelector('#set-hrms-password-eye');
  if (hrmsPassInput) {
    hrmsPassInput.type = 'password';
    hrmsPassInput.value = hrmsCfg.password || '';
  }

  hrmsEyeBtn?.addEventListener('click', async () => {
    if (!hrmsPassInput) return;
    if (hrmsPassInput.type === 'text') {
      hrmsPassInput.type = 'password';
      hrmsEyeBtn.setAttribute('aria-pressed', 'false');
      return;
    }
    const { openPinRevealPrompt } = await import('./admin-modals.js?v=20261124-hrga-workspace-22');
    openPinRevealPrompt({
      label: 'HRMS Password',
      onUnlocked: () => {
        hrmsPassInput.type = 'text';
        hrmsEyeBtn.setAttribute('aria-pressed', 'true');
      }
    });
  });

  const collectHrmsConfigFromForm = () => normalizeHrmsConnectorConfig({
    webAppUrl: hrmsUrlInput?.value || '',
    email: hrmsEmailInput?.value || '',
    password: hrmsPassInput?.value ?? '',
    updatedAt: new Date().toISOString()
  });

  host.querySelector('#ops-hrms-save-only')?.addEventListener('click', async () => {
    const saveBtn = host.querySelector('#ops-hrms-save-only');
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Menyimpan…'; }
    try {
      const nextHrms = collectHrmsConfigFromForm();
      state.hrmsConfig = nextHrms;
      writeStoredDemoHrmsConfig(nextHrms);
      if (ctx.isDemoMode) {
        saveDemoOpsState(state);
      } else if (ctx.supabase) {
        const { error } = await savePortalSettingsBatch(ctx.supabase, [
          { key: HRMS_CONNECTOR_SETTINGS_KEY, value: nextHrms }
        ]);
        if (error) throw error;
        invalidateOpsStateCache();
      }
      ctx.onHrmsConfigUpdated?.(nextHrms);
      showInlineBanner(host, 'Kredensial penghubung HRMS tersimpan. Sinkronisasi di Employee Directory akan otomatis memakai konfigurasi ini.', 'ok');
    } catch (err) {
      showInlineBanner(host, formatAppError(err, 'Gagal menyimpan kredensial HRMS.'), 'error');
    } finally {
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = 'Simpan Kredensial HRMS'; }
    }
  });

  host.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const nextTab = btn.dataset.tab;
      if (!nextTab) return;
      host.dataset.opsSetTab = nextTab;
      host.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === nextTab));
      host.querySelectorAll('[data-panel]').forEach(panel => panel.classList.toggle('hidden', panel.dataset.panel !== nextTab));
    });
  });

  const prShowApprovedMain = host.querySelector('#set-stk-pr-show-approved');
  const prShowApprovedTab5 = host.querySelector('#set-stk-pr-show-approved-tab5');
  const prRightWrap = host.querySelector('#sig-pr-r-wrap');
  const syncPrApprovedToggle = checked => {
    const on = Boolean(checked);
    if (prShowApprovedMain) prShowApprovedMain.checked = on;
    if (prShowApprovedTab5) prShowApprovedTab5.checked = on;
    if (prRightWrap) prRightWrap.style.opacity = on ? '' : '0.55';
  };
  prShowApprovedMain?.addEventListener('change', e => syncPrApprovedToggle(e.target.checked));
  prShowApprovedTab5?.addEventListener('change', e => syncPrApprovedToggle(e.target.checked));

  // Dynamic employee picker for Signatories + searchable dropdowns across Settings
  host.querySelectorAll('.ops-sig-emp-pick').forEach(sel => {
    sel.addEventListener('change', () => {
      const opt = sel.selectedOptions[0];
      const prefix = sel.dataset.targetPrefix;
      if (!opt || !opt.value) return;
      host.querySelector(`#${prefix}-nik`).value = opt.value;
      host.querySelector(`#${prefix}-name`).value = opt.dataset.name || '';
      if (opt.dataset.pos) host.querySelector(`#${prefix}-title`).value = opt.dataset.pos;
    });
    enhanceSearchableSelect(sel, { placeholder: 'Cari NIK / nama karyawan…' });
  });
  host.querySelectorAll('.ws-kiln-emp, .ws-exc-emp, .meal-exc-emp, .att-excl-emp').forEach(sel => {
    enhanceSearchableSelect(sel, { placeholder: 'Ketik NIK / nama karyawan…' });
  });
  enhanceSearchableSelect(host.querySelector('#meal-ov-emp'), { placeholder: 'Ketik NIK / nama karyawan…' });

  const bindAttExclDel = btn => {
    btn?.addEventListener('click', () => {
      const tbodyEl = btn.closest('#att-excl-tbody');
      btn.closest('.att-excl-row')?.remove();
      if (tbodyEl && !tbodyEl.querySelector('.att-excl-row')) {
        tbodyEl.innerHTML = '<tr class="att-excl-empty"><td colspan="3" class="empty">Belum ada pengecualian khusus. Klik "+ Tambah Pengecualian Absensi".</td></tr>';
      }
    });
  };
  host.querySelectorAll('.att-excl-del').forEach(bindAttExclDel);
  host.querySelector('#att-excl-add')?.addEventListener('click', () => {
    const tbody = host.querySelector('#att-excl-tbody');
    tbody?.querySelector('.att-excl-empty')?.remove();
    const tr = document.createElement('tr');
    tr.className = 'att-excl-row';
    tr.innerHTML = `
      <td><select class="input att-excl-emp">${empOptions('')}</select></td>
      <td><input type="text" class="input att-excl-reason" placeholder="Contoh: Direktur / Penugasan Khusus"></td>
      <td><button type="button" class="btn btn-sm btn-secondary att-excl-del">Hapus</button></td>
    `;
    bindAttExclDel(tr.querySelector('.att-excl-del'));
    tbody?.appendChild(tr);
    enhanceSearchableSelect(tr.querySelector('.att-excl-emp'), { placeholder: 'Ketik NIK / nama karyawan…' });
  });

  // Repeater bindings for Kiln Dry, Manual Exceptions, Tariff tables
  host.querySelectorAll('.ws-kiln-del, .ws-exc-del, .drv-t-del').forEach(btn => {
    btn.addEventListener('click', () => btn.closest('tr')?.remove());
  });

  host.querySelector('#ws-kiln-add')?.addEventListener('click', () => {
    const tr = document.createElement('tr');
    tr.className = 'ws-kiln-row';
    tr.innerHTML = `
      <td><select class="input ws-kiln-emp">${empOptions('')}</select></td>
      <td><input type="time" class="input ws-kiln-wds" value="07:30"></td>
      <td><input type="time" class="input ws-kiln-wde" value="17:00"></td>
      <td><input type="time" class="input ws-kiln-ss" value="07:30"></td>
      <td><input type="time" class="input ws-kiln-se" value="12:00"></td>
      <td><input type="text" class="input ws-kiln-note" value="Jadwal Khusus Kiln Dry — MMD"></td>
      <td><button type="button" class="btn btn-sm btn-secondary ws-kiln-del">Hapus</button></td>
    `;
    tr.querySelector('.ws-kiln-del').addEventListener('click', () => tr.remove());
    host.querySelector('#ws-kiln-tbody')?.appendChild(tr);
    enhanceSearchableSelect(tr.querySelector('.ws-kiln-emp'), { placeholder: 'Ketik NIK / nama karyawan…' });
  });

  host.querySelector('#ws-exc-add')?.addEventListener('click', () => {
    host.querySelector('#ws-exc-tbody .ws-exc-empty')?.remove();
    const tr = document.createElement('tr');
    tr.className = 'ws-exc-row';
    tr.innerHTML = `
      <td><select class="input ws-exc-emp">${empOptions('')}</select></td>
      <td><input type="text" class="input ws-exc-hb" value="Pengecualian Manual"></td>
      <td><input type="time" class="input ws-exc-wds" value="07:30"></td>
      <td><input type="time" class="input ws-exc-wde" value="17:00"></td>
      <td><input type="time" class="input ws-exc-ss" value="07:30"></td>
      <td><input type="time" class="input ws-exc-se" value="12:00"></td>
      <td><input type="text" class="input ws-exc-reason" placeholder="Alasan khusus"></td>
      <td><button type="button" class="btn btn-sm btn-secondary ws-exc-del">Hapus</button></td>
    `;
    tr.querySelector('.ws-exc-del').addEventListener('click', () => tr.remove());
    host.querySelector('#ws-exc-tbody')?.appendChild(tr);
    enhanceSearchableSelect(tr.querySelector('.ws-exc-emp'), { placeholder: 'Ketik NIK / nama karyawan…' });
  });

  const bindMealExceptionRow = rowEl => {
    const modeSel = rowEl.querySelector('.meal-exc-mode');
    const wdInp = rowEl.querySelector('.meal-exc-wd');
    const satInp = rowEl.querySelector('.meal-exc-sat');
    const syncAmounts = () => {
      const isCustom = modeSel?.value === 'custom_amount';
      if (wdInp) wdInp.disabled = !isCustom;
      if (satInp) satInp.disabled = !isCustom;
    };
    modeSel?.addEventListener('change', () => {
      syncAmounts();
      if (modeSel.value === 'custom_amount') {
        if (wdInp && Number(wdInp.value) === 0) wdInp.value = String(s.attendance.mealAllowanceAmount ?? 10000);
        if (satInp && Number(satInp.value) === 0) satInp.value = String(s.attendance.saturdayMealAllowanceAmount ?? 7500);
      }
    });
    rowEl.querySelector('.meal-exc-del')?.addEventListener('click', () => {
      const tbodyEl = rowEl.closest('#meal-exc-tbody');
      rowEl.remove();
      if (tbodyEl && !tbodyEl.querySelector('.meal-exc-row')) {
        tbodyEl.innerHTML = '<tr class="meal-exc-empty"><td colspan="8" class="empty">Belum ada pengecualian uang makan per karyawan. Klik "+ Tambah Pengecualian".</td></tr>';
      }
    });
    syncAmounts();
  };
  host.querySelectorAll('.meal-exc-row').forEach(bindMealExceptionRow);

  host.querySelector('#meal-exc-add')?.addEventListener('click', () => {
    const tbody = host.querySelector('#meal-exc-tbody');
    tbody?.querySelector('.meal-exc-empty')?.remove();
    const wrap = document.createElement('tbody');
    wrap.innerHTML = buildMealExcRowHtml({});
    const tr = wrap.firstElementChild;
    if (!tr || !tbody) return;
    bindMealExceptionRow(tr);
    tbody.appendChild(tr);
    enhanceSearchableSelect(tr.querySelector('.meal-exc-emp'), { placeholder: 'Ketik NIK / nama karyawan…' });
  });

  host.querySelector('#set-att-exempt-reholz-sby')?.addEventListener('change', e => {
    const tbody = host.querySelector('#meal-exc-tbody');
    if (!tbody) return;
    const presetRows = buildDefaultReholzSurabayaMealExceptions(employees);
    if (e.target.checked) {
      tbody.querySelector('.meal-exc-empty')?.remove();
      const existingNiks = new Set(
        [...tbody.querySelectorAll('.meal-exc-row .meal-exc-emp')]
          .map(sel => compactNik(sel.value || ''))
          .filter(Boolean)
      );
      for (const mex of presetRows) {
        if (existingNiks.has(compactNik(mex.employee_no))) continue;
        const wrap = document.createElement('tbody');
        wrap.innerHTML = buildMealExcRowHtml(mex);
        const tr = wrap.firstElementChild;
        if (!tr) continue;
        bindMealExceptionRow(tr);
        tbody.appendChild(tr);
        enhanceSearchableSelect(tr.querySelector('.meal-exc-emp'), { placeholder: 'Ketik NIK / nama karyawan…' });
      }
    } else {
      const presetNikSet = new Set(presetRows.map(m => compactNik(m.employee_no)));
      tbody.querySelectorAll('.meal-exc-row').forEach(tr => {
        const nik = compactNik(tr.querySelector('.meal-exc-emp')?.value || '');
        const autoRule = tr.dataset.autoRule || '';
        const mode = tr.querySelector('.meal-exc-mode')?.value || 'none';
        if (autoRule === 'reholz_surabaya' || (presetNikSet.has(nik) && mode === 'none')) {
          tr.remove();
        }
      });
      if (!tbody.querySelector('.meal-exc-row')) {
        tbody.innerHTML = '<tr class="meal-exc-empty"><td colspan="8" class="empty">Belum ada pengecualian uang makan per karyawan. Klik "+ Tambah Pengecualian".</td></tr>';
      }
    }
  });

  const addTariffRow = (tbodyId, rowClass) => {
    const tr = document.createElement('tr');
    tr.className = rowClass;
    tr.innerHTML = `
      <td><input type="number" step="0.5" class="input drv-t-hr" value="0"></td>
      <td><input type="number" class="input drv-t-amt" value="0"></td>
      <td><button type="button" class="btn btn-sm btn-secondary drv-t-del">Hapus</button></td>
    `;
    tr.querySelector('.drv-t-del').addEventListener('click', () => tr.remove());
    host.querySelector(`#${tbodyId}`)?.appendChild(tr);
  };
  host.querySelector('#drv-wk-tariff-add')?.addEventListener('click', () => addTariffRow('drv-wk-tariff-tbody', 'drv-wk-row'));
  host.querySelector('#drv-hol-tariff-add')?.addEventListener('click', () => addTariffRow('drv-hol-tariff-tbody', 'drv-hol-row'));

  // Meal override actions
  host.querySelector('#meal-ov-add')?.addEventListener('click', async () => {
    const empSel = host.querySelector('#meal-ov-emp');
    const nik = empSel?.value;
    const empName = empSel?.selectedOptions?.[0]?.dataset?.name || '';
    const workDate = host.querySelector('#meal-ov-date')?.value;
    const eligible = host.querySelector('#meal-ov-eligible')?.value === 'true';
    const reason = host.querySelector('#meal-ov-reason')?.value?.trim() || '';
    if (!nik || !workDate) {
      showInlineBanner(host, 'Pilih karyawan dan tanggal untuk adjust uang makan.', 'error');
      return;
    }
    const row = {
      id: `meal-${compactNik(nik)}-${workDate}`,
      employee_no: nik,
      employee_name: empName,
      work_date: workDate,
      eligible,
      reason,
      updated_at: new Date().toISOString()
    };
    const nextList = [...(state.staffMealOverrides || [])];
    const idx = nextList.findIndex(x => compactNik(x.employee_no) === compactNik(nik) && x.work_date === workDate);
    if (idx >= 0) nextList[idx] = row;
    else nextList.push(row);
    state.staffMealOverrides = nextList;
    if (ctx.isDemoMode) saveDemoOpsState(state);
    else {
      await ctx.supabase.from('staff_meal_overrides').upsert(row, { onConflict: 'employee_no,work_date' });
      invalidateOpsStateCache();
    }
    await renderOpsSettingsView(host, ctx);
    showInlineBanner(host, `Adjust uang makan ${empName} (${workDate}) tersimpan.`, 'ok');
  });

  host.querySelectorAll('.meal-ov-del').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      state.staffMealOverrides = (state.staffMealOverrides || []).filter(m => m.id !== id);
      if (ctx.isDemoMode) saveDemoOpsState(state);
      else {
        await ctx.supabase.from('staff_meal_overrides').delete().eq('id', id);
        invalidateOpsStateCache();
      }
      renderOpsSettingsView(host, ctx);
    });
  });

  host.querySelector('#ops-set-reset')?.addEventListener('click', async () => {
    state.settings = normalizeOpsSettings(DEFAULT_OPS_SETTINGS);
    if (ctx.isDemoMode) saveDemoOpsState(state);
    else {
      const { error } = await savePortalSettingsBatch(ctx.supabase, [{ key: OPS_SETTINGS_KEY, value: state.settings }]);
      if (error) {
        showInlineBanner(host, `Gagal mereset pengaturan: ${formatAppError(error)}`, 'error');
        return;
      }
      invalidateOpsStateCache();
    }
    await renderOpsSettingsView(host, ctx);
    showInlineBanner(host, 'Seluruh parameter dikembalikan ke standar default.', 'ok');
  });

  host.querySelector('#ops-set-save')?.addEventListener('click', async () => {
    try {
      const kilnDryPersonnel = [...host.querySelectorAll('.ws-kiln-row')].map(tr => {
        const sel = tr.querySelector('.ws-kiln-emp');
        const opt = sel?.selectedOptions?.[0];
        return {
          employee_no: sel?.value || '',
          full_name: opt?.dataset?.name || '',
          position: opt?.dataset?.pos || 'MMD',
          weekdayStart: tr.querySelector('.ws-kiln-wds')?.value || '07:30',
          weekdayEnd: tr.querySelector('.ws-kiln-wde')?.value || '17:00',
          saturdayStart: tr.querySelector('.ws-kiln-ss')?.value || '07:30',
          saturdayEnd: tr.querySelector('.ws-kiln-se')?.value || '12:00',
          notes: tr.querySelector('.ws-kiln-note')?.value?.trim() || ''
        };
      }).filter(x => x.employee_no || x.full_name);

      const manualExceptions = [...host.querySelectorAll('.ws-exc-row')].map((tr, i) => {
        const sel = tr.querySelector('.ws-exc-emp');
        const opt = sel?.selectedOptions?.[0];
        return {
          id: `exc-${i + 1}`,
          employee_no: sel?.value || '',
          full_name: opt?.dataset?.name || '',
          homeBase: tr.querySelector('.ws-exc-hb')?.value?.trim() || 'Pengecualian Manual',
          weekdayStart: tr.querySelector('.ws-exc-wds')?.value || '07:30',
          weekdayEnd: tr.querySelector('.ws-exc-wde')?.value || '17:00',
          saturdayStart: tr.querySelector('.ws-exc-ss')?.value || '07:30',
          saturdayEnd: tr.querySelector('.ws-exc-se')?.value || '12:00',
          reason: tr.querySelector('.ws-exc-reason')?.value?.trim() || ''
        };
      }).filter(x => x.employee_no || x.full_name);

      const readTariffRows = (selector, fb) => {
        const rows = [...host.querySelectorAll(selector)].map(tr => ({
          hours: Number(tr.querySelector('.drv-t-hr')?.value || 0),
          amount: Math.round(Number(tr.querySelector('.drv-t-amt')?.value || 0))
        })).filter(r => Number.isFinite(r.hours) && r.hours >= 0 && r.amount >= 0);
        return rows.length ? rows : fb;
      };

      const readSig = prefix => ({
        label: host.querySelector(`#${prefix}-label`)?.value?.trim() || '',
        nik: host.querySelector(`#${prefix}-nik`)?.value?.trim() || '',
        name: host.querySelector(`#${prefix}-name`)?.value?.trim() || '',
        title: host.querySelector(`#${prefix}-title`)?.value?.trim() || ''
      });
      const readThreeSig = p => {
        const l = readSig(`${p}-l`);
        const m = readSig(`${p}-m`);
        const r = readSig(`${p}-r`);
        return {
          leftLabel: l.label, leftNik: l.nik, leftName: l.name, leftTitle: l.title,
          midLabel: m.label, midNik: m.nik, midName: m.name, midTitle: m.title,
          rightLabel: r.label, rightNik: r.nik, rightName: r.name, rightTitle: r.title
        };
      };
      const sumL = readSig('sig-sum-l');
      const sumR = readSig('sig-sum-r');
      const supportSig = readThreeSig('sig-sup');
      const indoorSig = readThreeSig('sig-ind');
      const outdoorSig = readThreeSig('sig-out');
      const radinSig = readThreeSig('sig-rad');
      const csL = readSig('sig-cs-l');
      const csR = readSig('sig-cs-r');
      const stfL = readSig('sig-stf-l');
      const stfR = readSig('sig-stf-r');
      const prL = readSig('sig-pr-l');
      const prR = readSig('sig-pr-r');

      const codebook = {};
      for (const c of STAFF_ATTENDANCE_CODE_ORDER) {
        codebook[c] = host.querySelector(`#set-att-cb-${c}`)?.value?.trim() || DEFAULT_STAFF_CODEBOOK[c];
      }
      const includeHInReportTotals = Boolean(host.querySelector('#set-att-rep-inc-h')?.checked);
      const staffReportTotalColumns = includeHInReportTotals
        ? ['H', 'S', 'I', 'A', 'T', 'PA', 'CT', 'CI', 'PC', 'L', 'DS']
        : ['S', 'I', 'A', 'T', 'PA', 'CT', 'CI', 'PC', 'L', 'DS'];

      const slocArr = host.querySelector('#set-stk-slocs').value.split(',').map(x => x.trim().toUpperCase()).filter(Boolean);
      const exclArr = host.querySelector('#set-drv-excl').value.split(',').map(x => x.trim().toUpperCase()).filter(Boolean);

      const excludedEmployees = [...host.querySelectorAll('.att-excl-row')].map(tr => {
        const sel = tr.querySelector('.att-excl-emp');
        const opt = sel?.selectedOptions?.[0];
        return {
          employee_no: sel?.value || '',
          full_name: opt?.dataset?.name || '',
          reason: tr.querySelector('.att-excl-reason')?.value?.trim() || ''
        };
      }).filter(x => x.employee_no || x.full_name);

      const mealExceptions = [...host.querySelectorAll('.meal-exc-row')].map((tr, i) => {
        const sel = tr.querySelector('.meal-exc-emp');
        const opt = sel?.selectedOptions?.[0];
        const mode = tr.querySelector('.meal-exc-mode')?.value === 'custom_amount' ? 'custom_amount' : 'none';
        return {
          id: `mexc-${i + 1}`,
          employee_no: sel?.value || '',
          full_name: opt?.dataset?.name || '',
          mode,
          weekdayAmount: mode === 'custom_amount' ? Number(tr.querySelector('.meal-exc-wd')?.value || 0) : 0,
          saturdayAmount: mode === 'custom_amount' ? Number(tr.querySelector('.meal-exc-sat')?.value || 0) : 0,
          includeEkstraMeal: Boolean(tr.querySelector('.meal-exc-ekstra')?.checked),
          excludeAttendance: Boolean(tr.querySelector('.meal-exc-att')?.checked),
          reason: tr.querySelector('.meal-exc-reason')?.value?.trim() || '',
          ...(tr.dataset.autoRule ? { autoRule: tr.dataset.autoRule } : {})
        };
      }).filter(x => x.employee_no || x.full_name);

      const next = normalizeOpsSettings({
        attendance: {
          ...s.attendance,
          cutoffStartDay: host.querySelector('#set-att-start').value,
          cutoffEndDay: host.querySelector('#set-att-end').value,
          lateThresholdMinutes: host.querySelector('#set-att-late-min').value,
          earlyLeaveThresholdMinutes: host.querySelector('#set-att-early-min').value,
          lateAndEarlyPriority: host.querySelector('#set-att-late-pa-prio').value,
          mealThresholdMinutes: host.querySelector('#set-att-meal-min').value,
          mealAllowanceEnabled: Boolean(host.querySelector('#set-att-meal-enabled')?.checked),
          mealAllowanceAmount: host.querySelector('#set-att-meal-amt').value,
          earlyLeaveMealForfeitEnabled: Boolean(host.querySelector('#set-att-early-meal-enabled')?.checked),
          earlyLeaveMealCutoffTime: host.querySelector('#set-att-early-meal-cut')?.value || '15:00',
          saturdayMealEnabled: Boolean(host.querySelector('#set-att-sat-meal-enabled')?.checked),
          saturdayMealRequireCutoff: Boolean(host.querySelector('#set-att-sat-meal-req-cut')?.checked),
          saturdayMealCutoffTime: host.querySelector('#set-att-sat-meal-cut')?.value || '15:00',
          saturdayMealAllowanceAmount: host.querySelector('#set-att-sat-meal-amt')?.value ?? 7500,
          holidayMealEnabled: Boolean(host.querySelector('#set-att-hol-meal-enabled')?.checked),
          holidayMealAmount: host.querySelector('#set-att-hol-meal-amt')?.value ?? 10000,
          mealRequireCheckout: Boolean(host.querySelector('#set-att-meal-req-out')?.checked),
          ekstraMealEnabled: Boolean(host.querySelector('#set-att-em-enabled')?.checked),
          ekstraMealMinHours: host.querySelector('#set-att-em-min-hrs')?.value ?? 2,
          ekstraMealFirst2hAmount: host.querySelector('#set-att-em-1')?.value ?? 6000,
          ekstraMealSecond2hAmount: host.querySelector('#set-att-em-2')?.value ?? 8000,
          ekstraMealNext2hAmount: host.querySelector('#set-att-em-3')?.value ?? 10000,
          mealPeriodStartDay: host.querySelector('#set-att-meal-start').value,
          mealPeriodLengthDays: host.querySelector('#set-att-meal-len').value,
          mealAutoOnManualHadir: Boolean(host.querySelector('#set-att-meal-manual-h')?.checked),
          excludedEmployees,
          mealExceptions,
          mealExceptionsManaged: true,
          exemptReholzSurabayaFromMeal: Boolean(host.querySelector('#set-att-exempt-reholz-sby')?.checked),
          includeHInReportTotals,
          staffReportTotalColumns,
          codebook,
          mitraLateCutoffTime: host.querySelector('#set-att-mitra-late').value,
          radinLateCutoffTime: host.querySelector('#set-att-radin-late').value,
          workingDaysBasis: host.querySelector('#set-att-basis').value,
          maxPaidDaysCap: host.querySelector('#set-att-cap').value,
          latePenaltyWeight: host.querySelector('#set-att-tweight').value,
          holidayCreditWeight: host.querySelector('#set-att-hweight').value,
          warningAbsenceThreshold: host.querySelector('#set-att-warn').value,
          autoMarkNoPunchAs: host.querySelector('#set-att-nopunch').value,
          exemptDriverLateFlag: host.querySelector('#set-att-exempt-drv').checked,
          preserveConfirmedReviews: host.querySelector('#set-att-lock-rev').checked,
          workSchedules: {
            pasuruan: {
              label: s.attendance.workSchedules.pasuruan.label,
              weekdayStart: host.querySelector('#ws-pas-wd-s').value,
              weekdayEnd: host.querySelector('#ws-pas-wd-e').value,
              saturdayStart: host.querySelector('#ws-pas-sat-s').value,
              saturdayEnd: host.querySelector('#ws-pas-sat-e').value
            },
            surabayaJakarta: {
              label: s.attendance.workSchedules.surabayaJakarta.label,
              weekdayStart: host.querySelector('#ws-sby-wd-s').value,
              weekdayEnd: host.querySelector('#ws-sby-wd-e').value,
              saturdayStart: host.querySelector('#ws-sby-sat-s').value,
              saturdayEnd: host.querySelector('#ws-sby-sat-e').value
            },
            kilnDryPersonnel,
            manualExceptions,
            radinPolicy: s.attendance.workSchedules.radinPolicy
          }
        },
        cuti: {
          ...s.cuti,
          defaultAnnualQuota: host.querySelector('#set-cuti-quota').value,
          cutiBersamaDeduction: host.querySelector('#set-cuti-bersama').value,
          confirmationDaysThreshold: host.querySelector('#set-cuti-days').value,
          enableConfirmationGate: host.querySelector('#set-cuti-gate').checked
        },
        driver: {
          ...s.driver,
          requiredPositionKeyword: host.querySelector('#set-drv-pos').value,
          excludedDriverNames: exclArr,
          weekdayNormalHours: host.querySelector('#set-drv-wd-norm').value,
          saturdayNormalHours: host.querySelector('#set-drv-sat-norm').value,
          defaultMonthlyWage: host.querySelector('#set-drv-monthly').value,
          workingDayDivisor: host.querySelector('#set-drv-div').value,
          defaultDailyWage: host.querySelector('#set-drv-daily').value,
          bpjsDefaultAmount: host.querySelector('#set-drv-bpjs').value,
          bpjsPeriodRule: host.querySelector('#set-drv-bpjs-rule').value,
          overtimeBreakThresholdHours: host.querySelector('#set-drv-brk-thr').value,
          overtimeBreakDeductionHours: host.querySelector('#set-drv-brk-ded').value,
          reportLocationLabel: host.querySelector('#set-drv-loc').value,
          sectionHighlightColor: host.querySelector('#set-drv-sec-hl')?.value || '#ffff00',
          extraWeekdayHalfHourIncrement: host.querySelector('#set-drv-wk-ext').value,
          extraHolidayHalfHourIncrement: host.querySelector('#set-drv-hol-ext').value,
          payrollRulesConfirmed: host.querySelector('#set-drv-confirmed').checked,
          weekdayOvertimeTariff: readTariffRows('.drv-wk-row', DEFAULT_WEEKDAY_OVERTIME_TARIFF),
          holidayOvertimeTariff: readTariffRows('.drv-hol-row', DEFAULT_HOLIDAY_OVERTIME_TARIFF),
          signatories: {
            summary: {
              leftLabel: sumL.label, leftNik: sumL.nik, leftName: sumL.name, leftTitle: sumL.title,
              rightLabel: sumR.label, rightNik: sumR.nik, rightName: sumR.name, rightTitle: sumR.title
            },
            support: supportSig,
            indoor: indoorSig,
            outdoor: outdoorSig,
            department: supportSig,
            radin: radinSig,
            checksheet: {
              leftLabel: csL.label, leftNik: csL.nik, leftName: csL.name, leftTitle: csL.title,
              rightLabel: csR.label, rightNik: csR.nik, rightName: csR.name, rightTitle: csR.title
            },
            staffReport: {
              leftLabel: stfL.label, leftNik: stfL.nik, leftName: stfL.name, leftTitle: stfL.title,
              rightLabel: stfR.label, rightNik: stfR.nik, rightName: stfR.name, rightTitle: stfR.title
            }
          }
        },
        stationery: {
          ...s.stationery,
          purchaseHorizon: host.querySelector('#set-stk-horizon').value,
          safetyStockMultiplier: host.querySelector('#set-stk-safety').value,
          fastMovingMinOutQty: host.querySelector('#set-stk-fast-qty').value,
          fastMovingMinFreq: host.querySelector('#set-stk-fast-freq').value,
          scoringMode: host.querySelector('#set-stk-score').value,
          canonicalSlocs: slocArr,
          frequencyTiers: {
            veryFastMaxRank: host.querySelector('#set-stk-ft-vf-max')?.value ?? 10,
            veryFastLabel: host.querySelector('#set-stk-ft-vf-lbl')?.value || 'Very Fast Moving',
            fastMaxRank: host.querySelector('#set-stk-ft-f-max')?.value ?? 30,
            fastLabel: host.querySelector('#set-stk-ft-f-lbl')?.value || 'Fast Moving',
            slowMaxRank: host.querySelector('#set-stk-ft-s-max')?.value ?? 50,
            slowLabel: host.querySelector('#set-stk-ft-s-lbl')?.value || 'Slow Moving',
            verySlowLabel: host.querySelector('#set-stk-ft-vs-lbl')?.value || 'Very Slow Moving'
          },
          prConfig: {
            ...s.stationery.prConfig,
            prTitle: host.querySelector('#set-stk-pr-title')?.value || 'PURCHASE REQUISITION',
            attachmentTitle: host.querySelector('#set-stk-pr-att-title')?.value || 'LAMPIRAN PURCHASE REQUISITION',
            defaultDraftTitle: host.querySelector('#set-stk-pr-draft-title')?.value || 'Purchase Requisition ATK',
            draftPrefix: host.querySelector('#set-stk-pr-prefix')?.value || 'PR',
            locationLabel: host.querySelector('#set-stk-pr-loc')?.value || 'Pasuruan',
            preparedLabel: prL.label || 'Dibuat oleh,',
            approvedLabel: prR.label || 'Menyetujui,',
            showApprovedSignature: Boolean(host.querySelector('#set-stk-pr-show-approved')?.checked),
            signatureLayout: 'columns',
            qtyPrintMode: host.querySelector('#set-stk-pr-qty-mode')?.value || 'purchase_unit',
            defaultPreparedNik: prL.nik || '',
            defaultPreparedName: prL.name || 'AYUK NUR KHOTIFAH',
            defaultPreparedTitle: prL.title || 'STAFF HR & GA',
            defaultApprovedNik: prR.nik || '',
            defaultApprovedName: prR.name || 'SAMSUL HARIYADI',
            defaultApprovedTitle: prR.title || 'HR & GA MANAGER'
          }
        }
      });

      const nextHrms = collectHrmsConfigFromForm();
      state.settings = next;
      state.hrmsConfig = nextHrms;
      state.stationeryDepartments = buildFallbackStationeryDepts(
        next.stationery.canonicalSlocs.map((name, idx) => ({
          id: `dept-${String(101 + idx)}`,
          dept_code: String(101 + idx),
          name
        })),
        next.stationery.canonicalSlocs
      );
      saveStoredDepartments(state.stationeryDepartments);
      writeStoredDemoHrmsConfig(nextHrms);
      if (ctx.isDemoMode) {
        saveDemoOpsState(state);
      } else {
        const { error } = await savePortalSettingsBatch(ctx.supabase, [
          { key: OPS_SETTINGS_KEY, value: next },
          { key: STATIONERY_DEPTS_KEY, value: state.stationeryDepartments },
          { key: HRMS_CONNECTOR_SETTINGS_KEY, value: nextHrms }
        ]);
        if (error) throw error;
        invalidateOpsStateCache();
      }
      ctx.onHrmsConfigUpdated?.(nextHrms);
      await renderOpsSettingsView(host, ctx);
      showInlineBanner(host, 'Seluruh konfigurasi berhasil disimpan.', 'ok');
    } catch (err) {
      showInlineBanner(host, formatAppError(err, 'Periksa input pengaturan sebelum menyimpan.'), 'error');
    }
  });

  host.querySelector('#ops-purge-uploaded-att-btn')?.addEventListener('click', async () => {
    const { openDangerPasswordModal } = await import('./admin-modals.js?v=20261124-hrga-workspace-22');
    openDangerPasswordModal({
      kicker: 'ZONA BERBAHAYA · VERIFIKASI PASSWORD',
      title: 'Hapus Semua Data Upload Attendance?',
      message: 'Seluruh riwayat batch upload, log mentah absensi, dan antrean pengecualian akan dihapus permanen. Penyesuaian manual HR yang terkonfirmasi dan pemetaan alias NIK tetap dipertahankan. Masukkan password otorisasi untuk melanjutkan.',
      confirmLabel: 'Hapus Semua Upload Attendance',
      onConfirm: async pwd => {
        const res = await purgeUploadedAttendanceData(ctx, pwd);
        await renderOpsSettingsView(host, ctx);
        showInlineBanner(
          host,
          `Semua data upload attendance berhasil dihapus (${Number(res?.deleted_events || 0)} log absensi & ${Number(res?.deleted_batches || 0)} batch upload).`,
          'ok'
        );
      }
    });
  });
}

export async function purgeUploadedAttendanceData(ctx, password = '') {
  if (!verifyPinRevealPassword(password)) {
    throw new Error('Password otorisasi salah.');
  }
  const state = await loadOpsState(ctx, false, { domain: 'attendance' });
  const prevEvents = Array.isArray(state.rawEvents) ? state.rawEvents.length : 0;
  const prevBatches = Array.isArray(state.uploadBatches) ? state.uploadBatches.length : 0;
  const prevUnconfirmed = (state.staffReviews || []).filter(r => r && !r.is_confirmed).length;

  try {
    localStorage.removeItem('hrga_ops_dash_summary_v2');
  } catch {}

  if (ctx?.isDemoMode || !ctx?.supabase) {
    state.rawEvents = [];
    state.uploadBatches = [];
    state.staffReviews = (state.staffReviews || []).filter(r => r && r.is_confirmed === true);
    saveDemoOpsState(state);
    syncOpsStateCache(state, ctx);
    return {
      ok: true,
      deleted_events: prevEvents,
      deleted_batches: prevBatches,
      deleted_unconfirmed_reviews: prevUnconfirmed
    };
  }

  let result = null;
  if (typeof ctx.supabase.rpc === 'function') {
    const rpcRes = await ctx.supabase.rpc('purge_uploaded_attendance_rpc', { p_password: String(password || '') });
    if (!rpcRes?.error && rpcRes?.data?.ok) {
      result = rpcRes.data;
    } else if (rpcRes?.error && !isMissingOpsRpcError(rpcRes.error)) {
      throw new Error(formatAppError(rpcRes.error, 'Gagal menghapus data upload attendance.'));
    }
  }

  if (!result) {
    const { error: evErr } = await ctx.supabase.from('attendance_raw_events').delete().not('id', 'is', null);
    if (evErr) throw new Error(formatAppError(evErr, 'Gagal menghapus log absensi.'));
    const { error: batErr } = await ctx.supabase.from('attendance_upload_batches').delete().not('id', 'is', null);
    if (batErr) throw new Error(formatAppError(batErr, 'Gagal menghapus batch upload attendance.'));
    await ctx.supabase.from('staff_attendance_reviews').delete().eq('is_confirmed', false);
    result = {
      ok: true,
      deleted_events: prevEvents,
      deleted_batches: prevBatches,
      deleted_unconfirmed_reviews: prevUnconfirmed
    };
  }

  state.rawEvents = [];
  state.uploadBatches = [];
  state.staffReviews = (state.staffReviews || []).filter(r => r && r.is_confirmed === true);
  invalidateOpsStateCache();
  return result;
}

// ============================================================================
// 7. ATK DATA IMPORT ACTIONS (Used by System Settings -> Data Import)
// ============================================================================
export async function importStationeryMasterAction(ctx, { rawRows = [], replaceExisting = false } = {}) {
  const [state, stkMod] = await Promise.all([
    loadOpsState(ctx, true, { domain: 'stationery' }),
    loadStationeryLogicModule()
  ]);
  const { parseStationeryMasterImportRows, importStationeryMasterDataset, normalizeMaterialCode } = stkMod;
  const parsed = parseStationeryMasterImportRows(rawRows);
  if (!parsed.rows.length) {
    throw new Error(parsed.errors.slice(0, 3).join(' ') || 'Tidak ada baris Master Item ATK valid.');
  }

  const res = importStationeryMasterDataset({
    existingItems: state.stationeryItems,
    existingLedger: state.stationeryMovements,
    parsedRows: parsed.rows,
    replaceExisting
  });

  const nextMeta = extractMaterialMetaMap(res.items, stkMod);
  saveStoredMaterialMeta(nextMeta);

  if (ctx.isDemoMode || !ctx.supabase) {
    state.stationeryItems = res.items;
    state.stationeryMovements = res.ledger;
    saveDemoOpsState(state);
    invalidateOpsStateCache();
  } else {
    const sb = ctx.supabase;
    let itemsToPersist = res.items;

    if (replaceExisting) {
      const { error: delMvErr } = await sb.from('stationery_movements').delete().neq('id', '');
      if (delMvErr) throw delMvErr;
      const { error: delItemErr } = await sb.from('stationery_items').delete().neq('id', '');
      if (delItemErr) throw delItemErr;
    } else {
      // Align IDs to any existing SQL rows matching item_code or item_name to avoid UNIQUE constraint errors
      const { data: dbRows } = await sb.from('stationery_items').select('id, item_code, item_name');
      const byCode = new Map((dbRows || []).map(r => [normalizeMaterialCode(r.item_code, 0), r.id]));
      const byName = new Map((dbRows || []).map(r => [String(r.item_name || '').trim().toUpperCase(), r.id]));
      itemsToPersist = res.items.map(it => {
        const matchedId = byCode.get(normalizeMaterialCode(it.item_code, 0)) || byName.get(String(it.item_name || '').trim().toUpperCase());
        return matchedId ? { ...it, id: matchedId } : it;
      });
    }

    const sqlPayloads = itemsToPersist.map(toSqlStationeryItemRow);
    for (let i = 0; i < sqlPayloads.length; i += 100) {
      const batch = sqlPayloads.slice(i, i + 100);
      const { error } = await sb.from('stationery_items').upsert(batch, { onConflict: 'id' });
      if (error) throw error;
    }
    await savePortalSettingsBatch(sb, [{ key: STATIONERY_MATERIAL_META_KEY, value: nextMeta }]);
    invalidateOpsStateCache();
  }

  return {
    ...res,
    parseErrors: parsed.errors,
    parsedCount: parsed.rows.length
  };
}

export async function importStationeryMovementsAction(ctx, {
  rawRows = [],
  replaceLedger = false,
  autoSeedOpeningIfShort = true
} = {}) {
  const [state, stkMod] = await Promise.all([
    loadOpsState(ctx, true, { domain: 'stationery' }),
    loadStationeryLogicModule()
  ]);
  const { parseStationeryMovementImportRows, importStationeryMovementsDataset, normalizeMaterialCode } = stkMod;
  const parsed = parseStationeryMovementImportRows(rawRows, state.settings);
  if (!parsed.rows.length) {
    throw new Error(parsed.errors.slice(0, 3).join(' ') || 'Tidak ada transaksi Stock Movement ATK yang valid.');
  }

  const res = importStationeryMovementsDataset({
    items: state.stationeryItems,
    existingLedger: state.stationeryMovements,
    parsedRows: parsed.rows,
    replaceLedger,
    autoSeedOpeningIfShort,
    createdBy: ctx.profile?.displayName || ctx.profile?.username || 'HR Admin',
    settings: state.settings
  });

  const nextMeta = extractMaterialMetaMap(res.items, stkMod);
  saveStoredMaterialMeta(nextMeta);

  if (ctx.isDemoMode || !ctx.supabase) {
    state.stationeryItems = res.items;
    state.stationeryMovements = res.ledger;
    saveDemoOpsState(state);
    invalidateOpsStateCache();
  } else {
    const sb = ctx.supabase;
    const { data: dbRows } = await sb.from('stationery_items').select('id, item_code, item_name');
    const byCode = new Map((dbRows || []).map(r => [normalizeMaterialCode(r.item_code, 0), r.id]));
    const byName = new Map((dbRows || []).map(r => [String(r.item_name || '').trim().toUpperCase(), r.id]));

    const remappedIdMap = new Map();
    const itemsToPersist = res.items.map(it => {
      const matchedId = byCode.get(normalizeMaterialCode(it.item_code, 0)) || byName.get(String(it.item_name || '').trim().toUpperCase());
      if (matchedId && matchedId !== it.id) {
        remappedIdMap.set(it.id, matchedId);
        return { ...it, id: matchedId };
      }
      return it;
    });

    if (replaceLedger) {
      const { error: delMvErr } = await sb.from('stationery_movements').delete().neq('id', '');
      if (delMvErr) throw delMvErr;
    }

    const sqlItems = itemsToPersist.map(toSqlStationeryItemRow);
    for (let i = 0; i < sqlItems.length; i += 100) {
      const batch = sqlItems.slice(i, i + 100);
      const { error: upErr } = await sb.from('stationery_items').upsert(batch, { onConflict: 'id' });
      if (upErr) throw upErr;
    }

    const sqlMovements = res.importedEntries.map(mv => ({
      id: String(mv.id),
      tx_date: String(mv.tx_date).slice(0, 10),
      tx_type: String(mv.tx_type),
      item_id: remappedIdMap.get(mv.item_id) || String(mv.item_id),
      item_code: String(mv.item_code || ''),
      item_name: String(mv.item_name || ''),
      qty: Number(mv.qty || 0),
      unit: String(mv.unit || 'PCS'),
      sloc_raw: String(mv.sloc_raw || mv.sloc_canonical || 'HR GA'),
      sloc_canonical: String(mv.sloc_canonical || mv.sloc_raw || 'HR GA'),
      reference_no: '',
      balance_before: Number(mv.balance_before ?? 0),
      balance_after: Number(mv.balance_after ?? 0),
      notes: String(mv.notes || ''),
      created_by: String(mv.created_by || 'HR Admin')
    }));

    for (let i = 0; i < sqlMovements.length; i += 100) {
      const batch = sqlMovements.slice(i, i + 100);
      const { error: insErr } = await sb.from('stationery_movements').insert(batch);
      if (insErr) throw insErr;
    }

    await savePortalSettingsBatch(sb, [{ key: STATIONERY_MATERIAL_META_KEY, value: nextMeta }]);
    invalidateOpsStateCache();
  }

  return {
    ...res,
    parseErrors: parsed.errors,
    parsedCount: parsed.rows.length
  };
}

export async function clearStationeryStockAndMovementsAction(ctx) {
  const [state, { normalizeStationeryItems }] = await Promise.all([
    loadOpsState(ctx, true, { domain: 'stationery' }),
    loadStationeryLogicModule()
  ]);
  const zeroedItems = normalizeStationeryItems(state.stationeryItems || []).map(it => ({
    ...it,
    opening_stock: 0,
    current_stock: 0
  }));
  state.stationeryItems = zeroedItems;
  state.stationeryMovements = [];
  try { localStorage.setItem(ATK_STOCK_CLEANUP_KEY, '1'); } catch {}

  if (ctx.isDemoMode || !ctx.supabase) {
    saveDemoOpsState(state);
    invalidateOpsStateCache();
  } else {
    const sb = ctx.supabase;
    const { error: delMvErr } = await sb.from('stationery_movements').delete().neq('id', '');
    if (delMvErr) throw delMvErr;
    const { error: upItemErr } = await sb
      .from('stationery_items')
      .update({ opening_stock: 0, current_stock: 0, updated_at: new Date().toISOString() })
      .neq('id', '');
    if (upItemErr) throw upItemErr;
    invalidateOpsStateCache();
  }

  return { clearedItems: zeroedItems.length };
}

export async function importDriverScheduleAction(ctx, { rawRows = [], replaceExisting = false } = {}) {
  const [state, { parseDriverScheduleImportRows, validateDriverSchedules }] = await Promise.all([
    loadOpsState(ctx, true, { domain: 'driver' }),
    loadDriverLogicModule()
  ]);
  const allEmployees = getAllKnownEmployees(ctx);
  const parsed = parseDriverScheduleImportRows(rawRows, allEmployees, state.settings);
  if (!parsed.rows.length) {
    throw new Error(parsed.errors.slice(0, 3).join(' ') || 'Tidak ada jadwal driver yang valid.');
  }
  if (parsed.conflicts.length) {
    throw new Error(parsed.conflicts[0]?.message || 'Terdapat bentrok jam pada file jadwal driver.');
  }

  const keyOf = row => `${row.work_date}|${compactNik(row.employee_no || '')}|${String(row.section || '').toLowerCase()}`;
  const incomingKeys = new Set(parsed.rows.map(keyOf));
  const keptExisting = replaceExisting
    ? []
    : (state.driverSchedules || []).filter(s => !incomingKeys.has(keyOf(s)));

  const mergedValidation = validateDriverSchedules([...keptExisting, ...parsed.rows], allEmployees, state.settings);
  if (!mergedValidation.valid) {
    throw new Error(mergedValidation.conflicts[0]?.message || 'Jadwal import bentrok dengan jadwal driver yang sudah tersimpan.');
  }

  if (ctx.isDemoMode || !ctx.supabase) {
    state.driverSchedules = [...parsed.rows, ...keptExisting];
    saveDemoOpsState(state);
    invalidateOpsStateCache();
  } else {
    const sb = ctx.supabase;
    if (replaceExisting) {
      const { error: delAllErr } = await sb.from('driver_daily_schedules').delete().neq('id', '');
      if (delAllErr) throw delAllErr;
    } else {
      const replaceIds = (state.driverSchedules || []).filter(s => incomingKeys.has(keyOf(s))).map(s => s.id).filter(Boolean);
      for (let i = 0; i < replaceIds.length; i += 100) {
        const { error: delErr } = await sb.from('driver_daily_schedules').delete().in('id', replaceIds.slice(i, i + 100));
        if (delErr) throw delErr;
      }
    }
    for (let i = 0; i < parsed.rows.length; i += 100) {
      const batch = parsed.rows.slice(i, i + 100);
      const { error: upErr } = await sb.from('driver_daily_schedules').upsert(batch, { onConflict: 'id' });
      if (upErr) throw upErr;
    }
    invalidateOpsStateCache();
  }

  return {
    importedCount: parsed.rows.length,
    activityCount: parsed.activityCount,
    errors: parsed.errors,
    warnings: parsed.warnings
  };
}

export async function exportDriverScheduleTemplateXlsx(ctx) {
  const [state, {
    DRIVER_SCHEDULE_IMPORT_HEADERS,
    DRIVER_REF_HEADERS,
    DRIVER_SCHEDULE_IMPORT_SAMPLE_ROWS,
    buildDriverReferenceRows
  }] = await Promise.all([
    loadOpsState(ctx, false, { domain: 'driver' }),
    loadDriverLogicModule()
  ]);
  const allEmployees = getAllKnownEmployees(ctx);
  const refRows = buildDriverReferenceRows(allEmployees, state.settings);
  await exportMultiSheetObjectsXlsx('Template_Jadwal_Driver.xlsx', [
    { name: 'Jadwal_Driver', headers: DRIVER_SCHEDULE_IMPORT_HEADERS, rows: DRIVER_SCHEDULE_IMPORT_SAMPLE_ROWS },
    { name: 'Ref_Daftar_Driver', headers: DRIVER_REF_HEADERS, rows: refRows }
  ]);
}

// Keep evaluateStaffArrivalStatus referenced cleanly
export { evaluateStaffArrivalStatus };
