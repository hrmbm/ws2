// Core Shared Operational State Adapter, Domain Bundle Loader, RPC Hydration, and Helper Utilities
import {
  DEFAULT_OPS_SETTINGS,
  DEFAULT_CANONICAL_SLOCS,
  DEFAULT_WEEKDAY_OVERTIME_TARIFF,
  DEFAULT_HOLIDAY_OVERTIME_TARIFF,
  STAFF_ATTENDANCE_CODE_ORDER,
  DEFAULT_STAFF_CODEBOOK,
  normalizeOpsSettings,
  calculateEkstraMeal,
  calculateEkstraMealUnits
} from '../ops-settings-logic.js?v=20261124-hrga-workspace-22';
import {
  compactNik,
  normKey,
  consolidateCrossSourceEvents,
  getStaffPayrollPeriodWindow,
  getStaffPayrollPeriodKeyForDate,
  isEmployeeExcludedFromAttendance,
  isEmployeeExcludedFromMeal,
  normalizeLeaveDbStatus,
  normalizeUuidOrNull,
  reconcileAnnualLeaveRecords,
  processStaffAttendancePeriod,
  computeStaffDayOvertimeHours,
  evaluateStaffArrivalStatus,
  evaluateStaffDepartureStatus,
  resolveStaffDayMealEligibility,
  countPendingStaffForSelectedDate
} from '../attendance-logic.js?v=20261124-hrga-workspace-22';
import {
  normalizeCompanyEntity,
  getLocalTodayIso,
  getLocalCurrentMonthKey,
  getCurrentDriverHalfPeriod,
  isEmployeeActive
} from '../workspace-logic.js?v=20261124-hrga-workspace-22';
import {
  savePortalSettingsBatch
} from '../common.js?v=20261124-hrga-workspace-22';
import {
  cacheGet,
  cacheSet,
  cacheDelete
} from '../cache.js?v=20261124-hrga-workspace-22';
import {
  HRMS_CONNECTOR_SETTINGS_KEY,
  DEMO_HRMS_CONNECTOR_KEY,
  normalizeHrmsConnectorConfig
} from '../hrms-sync-logic.js?v=20261124-hrga-workspace-22';
import {
  PA_EVALUATOR_MAPPINGS_KEY,
  DEMO_PA_EVALUATOR_MAPPINGS_KEY,
  normalizeMonthlyRecapList,
  normalizePaEvaluatorMappings,
  buildPaRecordSummary
} from '../pa-logic.js?v=20261124-hrga-workspace-22';

// Heavy domain chunks (~251 KB combined) lazy-loaded only when their views or actions are opened
let _seedModP = null;
let _drvLogicModP = null;
let _drvRepModP = null;
let _stkLogicModP = null;
let _cachedSeedEmployees = [];

export const loadOpsSeedModule = () => (_seedModP ??= import('../ops-seed-data.js?v=20261124-hrga-workspace-22'));
export const loadDriverLogicModule = () => (_drvLogicModP ??= import('../driver-logic.js?v=20261124-hrga-workspace-22'));
export const loadDriverReportsModule = () => (_drvRepModP ??= import('../driver-reports.js?v=20261124-hrga-workspace-22'));
export const loadStationeryLogicModule = () => (_stkLogicModP ??= import('../stationery-logic.js?v=20261124-hrga-workspace-22'));

export function getCachedSeedEmployees() {
  return _cachedSeedEmployees;
}

export function setCachedSeedEmployees(rows = []) {
  if (Array.isArray(rows)) _cachedSeedEmployees = rows;
}

export function isEligibleDriverCheck(emp = {}, settings = DEFAULT_OPS_SETTINGS) {
  const cfg = normalizeOpsSettings(settings).driver;
  const pos = normKey(emp?.position || '');
  const kw = normKey(cfg.requiredPositionKeyword || 'SOPIR');
  if (!pos.includes(kw) && !pos.includes('DRIVER')) return false;
  const name = normKey(emp?.full_name || emp?.driver_name || '');
  const excluded = (cfg.excludedDriverNames || ['SIKUS']).map(x => normKey(x)).filter(Boolean);
  return !excluded.some(ex => name === ex || name.split(/\s+/).includes(ex));
}

export function buildFallbackStationeryDepts(rawDepts = [], canonicalSlocs = DEFAULT_CANONICAL_SLOCS) {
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

export const DEMO_OPS_STORAGE_KEY = 'hrga_demo_ops_v3';
export const OPS_SETTINGS_KEY = 'hrga_ops_settings_v1';
export const DRIVER_ADJUSTMENTS_KEY = 'hrga_driver_adjustments_v1';
export const STATIONERY_PLAN_MANUAL_KEY = 'hrga_atk_purchase_plan_manual_v1';
export const STATIONERY_PR_DRAFTS_KEY = 'hrga_atk_pr_drafts_v1';
export const STATIONERY_STOCK_DRAFTS_KEY = 'hrga_atk_stock_drafts_v1';
export const STATIONERY_DEPTS_KEY = 'hrga_atk_departments_v1';
export const STATIONERY_MATERIAL_META_KEY = 'hrga_atk_material_meta_v1';
export const STAFF_MONTHLY_RECAPS_KEY = 'hrga_staff_monthly_recaps_v1';
export const PA_RECORDS_SETTINGS_KEY = 'hrga_pa_records_v1';
export { PA_EVALUATOR_MAPPINGS_KEY, DEMO_PA_EVALUATOR_MAPPINGS_KEY };
export const ATK_STOCK_CLEANUP_KEY = 'hrga_atk_stock_reset_v22';
export const OPS_STATE_IDB_KEY = 'ops_state_snapshot';
export const OPS_STATE_TTL_MS = 120000;
export const OPS_STATE_IDB_MAX_AGE_MS = 15 * 60 * 1000;

export function readStoredDemoHrmsConfig() {
  try {
    const raw = JSON.parse(localStorage.getItem(DEMO_HRMS_CONNECTOR_KEY) || 'null');
    return normalizeHrmsConnectorConfig(raw || {});
  } catch {
    return normalizeHrmsConnectorConfig({});
  }
}

export function writeStoredDemoHrmsConfig(cfg = {}) {
  const norm = normalizeHrmsConnectorConfig(cfg);
  try {
    localStorage.setItem(DEMO_HRMS_CONNECTOR_KEY, JSON.stringify(norm));
    if (norm.webAppUrl) localStorage.setItem('hrga_hrms_webapp_url_v1', norm.webAppUrl);
  } catch {}
  return norm;
}

export const OPS_ALL_DOMAINS = ['settings', 'attendance', 'driver', 'vehicle', 'stationery'];

export function normalizeOpsDomainKey(domain = 'all') {
  const key = String(domain || 'all').trim().toLowerCase();
  if (['attendance', 'attendance_upload', 'driver', 'driver_schedule', 'vehicle', 'stationery', 'settings'].includes(key)) {
    return key;
  }
  return 'all';
}

export function expandOpsDomainTargets(domain = 'all') {
  const key = normalizeOpsDomainKey(domain);
  if (key === 'all') return [...OPS_ALL_DOMAINS, 'attendance_upload', 'driver_schedule'];
  if (key === 'settings') return ['settings'];
  if (key === 'attendance') return ['settings', 'attendance', 'attendance_upload'];
  if (key === 'driver') return ['settings', 'driver', 'driver_schedule'];
  return ['settings', key];
}

export function isMissingOpsRpcError(error) {
  if (!error) return false;
  const code = String(error.code || '').toUpperCase();
  const msg = String(error.message || '').toLowerCase();
  return code === '42883' || code === 'PGRST202' || code === '404' || msg.includes('could not find the function') || msg.includes('does not exist');
}

export function resolveOpsCutoffIso(daysBack = 180) {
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
let opsDataRevision = 0;

export function getOpsStateCache() {
  return opsStateCache;
}

export function getCachedOpsSettings() {
  return opsStateCache?.settings || DEFAULT_OPS_SETTINGS;
}

export function hasWarmOpsCache() {
  return Boolean(opsStateCacheAt);
}

export function isOpsDomainLoaded(domain) {
  return opsStateLoadedDomains.has(domain);
}

export function getOpsDataRevision() {
  return opsDataRevision;
}

export function bumpOpsDataRevision() {
  opsDataRevision++;
  return opsDataRevision;
}

export function scheduleOpsStateIdbPersist(state) {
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
export const LEWAT_HARI_TAG = '[LEWAT_HARI]';
export function isLewatHariReason(reason = '') {
  return /\[LEWAT_HARI\]/i.test(String(reason || ''));
}

const staffCompRpcStore = new Map();
const staffCompInflight = new Map();
const staffMealRpcStore = new Map();
const staffMealInflight = new Map();
const lewatHariMapCache = new Map();

export function invalidateStaffRpcCaches() {
  staffCompRpcStore.clear();
  staffMealRpcStore.clear();
  lewatHariMapCache.clear();
  bumpOpsDataRevision();
}

export function invalidateStaffReportAndMealCaches() {
  for (const k of staffCompRpcStore.keys()) {
    if (!k.endsWith('|manage')) {
      staffCompRpcStore.delete(k);
    }
  }
  staffMealRpcStore.clear();
  lewatHariMapCache.clear();
  bumpOpsDataRevision();
}

export async function loadLewatHariReviewsMap(sb, startDate, endDate, { force = false } = {}) {
  const out = new Map();
  if (!sb || typeof sb.from !== 'function' || !startDate || !endDate) return out;
  const cacheKey = `${startDate}|${endDate}`;
  const cached = lewatHariMapCache.get(cacheKey);
  if (!force && cached && Date.now() - cached.at < STAFF_RPC_TTL_MS) {
    return cached.data;
  }
  try {
    const query = sb
      .from('staff_attendance_reviews')
      .select('employee_no, work_date, final_code, check_in_time, check_out_time, reason, is_confirmed')
      .gte('work_date', startDate)
      .lte('work_date', endDate)
      .ilike('reason', `%${LEWAT_HARI_TAG}%`);
    const res = await Promise.resolve(query).then(r => r, () => null);
    if (!res?.error && Array.isArray(res?.data)) {
      for (const row of res.data) {
        if (!row?.employee_no || !row?.work_date) continue;
        out.set(`${compactNik(row.employee_no)}|${String(row.work_date).slice(0, 10)}`, row);
      }
      lewatHariMapCache.set(cacheKey, { data: out, at: Date.now() });
    }
  } catch {}
  return out;
}

export async function fetchNextDayMorningPunchMap(sb, nextDates = [], employeeNos = []) {
  const out = new Map();
  if (!sb || typeof sb.from !== 'function') return out;
  const cleanDates = [...new Set((Array.isArray(nextDates) ? nextDates : [nextDates]).map(d => String(d || '').slice(0, 10)).filter(Boolean))];
  if (!cleanDates.length) return out;
  try {
    let q = sb
      .from('attendance_raw_events')
      .select('employee_no, work_date, check_in, check_out, source_type')
      .in('work_date', cleanDates);
    const cleanNiks = [...new Set((Array.isArray(employeeNos) ? employeeNos : []).map(x => String(x || '').trim()).filter(Boolean))];
    if (cleanNiks.length && cleanNiks.length <= 50) {
      q = q.in('employee_no', cleanNiks);
    }
    const res = await Promise.resolve(q).then(r => r, () => null);
    if (!res?.error && Array.isArray(res?.data)) {
      for (const ev of res.data) {
        if (!ev?.employee_no || !ev?.work_date) continue;
        const times = [String(ev.check_in || '').trim(), String(ev.check_out || '').trim()]
          .map(t => t.slice(0, 8))
          .filter(t => /^\d{2}:\d{2}/.test(t) && t < '12:00:00')
          .sort();
        if (!times.length) continue;
        const k = `${compactNik(ev.employee_no)}|${String(ev.work_date).slice(0, 10)}`;
        const prev = out.get(k);
        if (!prev || times[0] < prev) out.set(k, times[0].slice(0, 5));
      }
    }
  } catch {}
  return out;
}

const UTC_DAY_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export function hydrateStaffComputedRpcPayload(data, settings = null, lewatHariMap = null) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.summaries)) return data;
  const win = data.window && typeof data.window === 'object' ? data.window : {};
  const holidaySet = new Set(Array.isArray(win.holidayDates) ? win.holidayDates : []);
  const dayMetaByDate = new Map();

  if (Array.isArray(win.dayMeta)) {
    for (const metaEntry of win.dayMeta) {
      if (!metaEntry || typeof metaEntry !== 'object') continue;
      const cleanIso = String(metaEntry.dateStr || metaEntry.work_date || '');
      if (!cleanIso) continue;
      const dt = new Date(`${cleanIso}T00:00:00Z`);
      const dow = Number.isNaN(dt.getTime()) ? 0 : dt.getUTCDay();
      const isSun = metaEntry.isSunday ?? (dow === 0);
      const isHol = Boolean(metaEntry.isHoliday) || holidaySet.has(cleanIso);
      if (isHol) holidaySet.add(cleanIso);
      metaEntry.dateStr = cleanIso;
      if (!('dayNum' in metaEntry)) metaEntry.dayNum = Number(cleanIso.slice(8, 10) || 0);
      if (!('monthNum' in metaEntry)) metaEntry.monthNum = Number(cleanIso.slice(5, 7) || 0);
      if (!('dayShort' in metaEntry)) metaEntry.dayShort = UTC_DAY_SHORT[dow];
      metaEntry.isSunday = Boolean(isSun);
      metaEntry.isHoliday = isHol;
      if (!('isOffDay' in metaEntry)) metaEntry.isOffDay = Boolean(isSun || isHol);
      dayMetaByDate.set(cleanIso, metaEntry);
    }
  } else {
    const rawDayMeta = win.dayMeta && typeof win.dayMeta === 'object' ? win.dayMeta : {};
    for (const iso of Array.isArray(win.dates) ? win.dates : []) {
      const cleanIso = String(iso || '');
      if (!cleanIso) continue;
      const metaEntry = rawDayMeta[cleanIso] || {};
      const dt = new Date(`${cleanIso}T00:00:00Z`);
      const dow = Number.isNaN(dt.getTime()) ? 0 : dt.getUTCDay();
      const isSun = Boolean(metaEntry.isSunday ?? (dow === 0));
      const isHol = Boolean(metaEntry.isHoliday) || holidaySet.has(cleanIso);
      if (isHol) holidaySet.add(cleanIso);
      dayMetaByDate.set(cleanIso, {
        dateStr: cleanIso,
        dayNum: metaEntry.dayNum ?? Number(cleanIso.slice(8, 10) || 0),
        monthNum: metaEntry.monthNum ?? Number(cleanIso.slice(5, 7) || 0),
        dayShort: metaEntry.dayShort ?? UTC_DAY_SHORT[dow],
        isSunday: isSun,
        isHoliday: isHol,
        isOffDay: Boolean(metaEntry.isOffDay ?? (isSun || isHol))
      });
    }
  }

  for (const s of data.summaries) {
    if (!s || !Array.isArray(s.days)) continue;
    const nk = compactNik(s.employee_no || '');
    for (const d of s.days) {
      if (!d || typeof d !== 'object') continue;
      const iso = String(d.work_date || '');
      let m = dayMetaByDate.get(iso);
      if (!m && iso) {
        const dt = new Date(`${iso}T00:00:00Z`);
        const dow = Number.isNaN(dt.getTime()) ? 0 : dt.getUTCDay();
        m = {
          dateStr: iso,
          dayNum: Number(iso.slice(8, 10) || 0),
          monthNum: Number(iso.slice(5, 7) || 0),
          dayShort: UTC_DAY_SHORT[dow],
          isSunday: dow === 0,
          isHoliday: holidaySet.has(iso),
          isOffDay: dow === 0 || holidaySet.has(iso)
        };
        dayMetaByDate.set(iso, m);
      }
      if (!('dayNum' in d)) d.dayNum = m?.dayNum ?? Number(iso.slice(8, 10) || 0);
      if (!('dayShort' in d)) d.dayShort = m?.dayShort ?? '';
      d.isSunday = Boolean(('isSunday' in d ? d.isSunday : false) || m?.isSunday);
      d.isHoliday = Boolean(('isHoliday' in d ? d.isHoliday : false) || m?.isHoliday || holidaySet.has(iso));
      d.isOffDay = Boolean(
        ('isOffDay' in d ? d.isOffDay : false) ||
        d.isSunday ||
        d.isHoliday ||
        String(d.code || '').trim().toUpperCase() === 'OFF'
      );
      if (!('check_in' in d)) d.check_in = '';
      if (!('check_out' in d)) d.check_out = '';
      if (!('uploaded_check_in' in d)) d.uploaded_check_in = '';
      if (!('uploaded_check_out' in d)) d.uploaded_check_out = '';
      if (!('review_reason' in d)) d.review_reason = '';
      if (!('ruleFlags' in d)) d.ruleFlags = [];
      if (!('is_confirmed' in d)) d.is_confirmed = false;
      if (!('getsMealAllowance' in d)) d.getsMealAllowance = false;
      if (!('mealOverridden' in d)) d.mealOverridden = false;
      if (!('mealReason' in d)) d.mealReason = '';

      const lhRev = lewatHariMap instanceof Map ? lewatHariMap.get(`${nk}|${iso}`) : null;
      const isLh = Boolean(d.isLewatHari || d.isOvernight || isLewatHariReason(d.review_reason) || lhRev);
      if (lhRev) {
        if (lhRev.check_out_time) d.check_out = String(lhRev.check_out_time).slice(0, 8);
        if (lhRev.check_in_time && !d.check_in) d.check_in = String(lhRev.check_in_time).slice(0, 8);
        if (lhRev.reason) d.review_reason = lhRev.reason;
      }
      d.isLewatHari = isLh;
      d.isOvernight = isLh;
    }
  }
  return data;
}

export function hydrateStaffMealRpcPayload(data, settings = null, lewatHariMap = null) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.rows)) return data;
  const effSettings = normalizeOpsSettings(settings || getCachedOpsSettings());
  const attCfg = effSettings.attendance;
  const win = data.window && typeof data.window === 'object' ? data.window : {};
  const holidaySet = new Set(Array.isArray(win.holidayDates) ? win.holidayDates : []);
  const dayMetaByDate = new Map();

  if (Array.isArray(win.dayMeta)) {
    for (const metaEntry of win.dayMeta) {
      if (!metaEntry || typeof metaEntry !== 'object') continue;
      const iso = String(metaEntry.dateStr || metaEntry.work_date || '');
      if (!iso) continue;
      const dt = new Date(`${iso}T00:00:00Z`);
      const dow = Number.isNaN(dt.getTime()) ? 0 : dt.getUTCDay();
      const isSun = Boolean(metaEntry.isSunday ?? (dow === 0));
      const isHol = Boolean(metaEntry.isHoliday) || holidaySet.has(iso);
      if (isHol) holidaySet.add(iso);
      metaEntry.dateStr = iso;
      if (!('dayNum' in metaEntry)) metaEntry.dayNum = Number(iso.slice(8, 10) || 0);
      if (!('monthNum' in metaEntry)) metaEntry.monthNum = Number(iso.slice(5, 7) || 0);
      if (!('dayShort' in metaEntry)) metaEntry.dayShort = UTC_DAY_SHORT[dow];
      metaEntry.isSunday = isSun;
      metaEntry.isHoliday = isHol;
      metaEntry.isOffDay = Boolean(metaEntry.isOffDay || isSun || isHol);
      dayMetaByDate.set(iso, metaEntry);
    }
  }

  const dailyBuckets = new Map();
  let grandEligibleDays = 0;
  let grandAmount = 0;
  let grandEkstra = 0;
  let grandCombined = 0;

  const nonWorkingCodes = new Set(['S', 'I', 'A', 'CT', 'CI', 'PC', 'DS', 'L', 'OFF']);

  for (const r of data.rows) {
    if (!r || typeof r !== 'object') continue;
    const nk = compactNik(r.employee_no || '');
    const rNameKey = normKey(r.employee_name || '');
    const mealEx = Array.isArray(attCfg.mealExceptions)
      ? attCfg.mealExceptions.find(x =>
          (nk && x.employee_no && compactNik(x.employee_no) === nk) ||
          (rNameKey && x.full_name && normKey(x.full_name) === rNameKey)
        ) || null
      : null;
    const isReholzSby = attCfg.exemptReholzSurabayaFromMeal !== false &&
      /REHOLZ|RADIN/i.test(String(r.company_entity || r.department || '')) &&
      /SURABAYA/i.test(String(r.home_base || ''));
    const exBlocksEkstra = mealEx ? (mealEx.mode === 'none' && !mealEx.includeEkstraMeal) : isReholzSby;

    let empEligible = 0;
    let empAmount = 0;
    let empEkstra = 0;

    if (Array.isArray(r.days)) {
      for (const d of r.days) {
        if (!d || typeof d !== 'object') continue;
        const iso = String(d.work_date || '');
        let m = dayMetaByDate.get(iso);
        if (!m && iso) {
          const dt = new Date(`${iso}T00:00:00Z`);
          const dow = Number.isNaN(dt.getTime()) ? 0 : dt.getUTCDay();
          m = {
            dateStr: iso,
            dayNum: Number(iso.slice(8, 10) || 0),
            monthNum: Number(iso.slice(5, 7) || 0),
            dayShort: UTC_DAY_SHORT[dow],
            dow,
            isSunday: dow === 0,
            isHoliday: holidaySet.has(iso),
            isOffDay: dow === 0 || holidaySet.has(iso)
          };
          dayMetaByDate.set(iso, m);
        }
        const dt = iso ? new Date(`${iso}T00:00:00Z`) : null;
        const dow = m?.dow ?? d.dow ?? (dt && !Number.isNaN(dt.getTime()) ? dt.getUTCDay() : 1);
        if (!('dayNum' in d)) d.dayNum = m?.dayNum ?? Number(iso.slice(8, 10) || 0);
        if (!('monthNum' in d)) d.monthNum = m?.monthNum ?? Number(iso.slice(5, 7) || 0);
        if (!('dayShort' in d)) d.dayShort = m?.dayShort ?? UTC_DAY_SHORT[dow];
        if (!('check_in' in d)) d.check_in = '';
        if (!('check_out' in d)) d.check_out = '';
        if (!('reason' in d)) d.reason = '';
        if (!('overtimeHours' in d)) d.overtimeHours = 0;

        const lhRev = lewatHariMap instanceof Map ? lewatHariMap.get(`${nk}|${iso}`) : null;
        const isLewatHari = Boolean(d.isLewatHari || d.isOvernight || isLewatHariReason(d.reason || d.review_reason) || lhRev);
        if (lhRev) {
          if (lhRev.check_out_time) d.check_out = String(lhRev.check_out_time).slice(0, 8);
          if (lhRev.check_in_time && !d.check_in) d.check_in = String(lhRev.check_in_time).slice(0, 8);
          if (lhRev.reason) d.reason = lhRev.reason;
        }
        d.isLewatHari = isLewatHari;
        d.isOvernight = isLewatHari;

        const codeUp = String(d.attCode || '').trim().toUpperCase();
        const isSun = Boolean(d.isSunday ?? m?.isSunday);
        const isHol = Boolean(d.isHoliday || m?.isHoliday || holidaySet.has(iso));
        const isOff = Boolean(d.isOffDay || isSun || isHol || codeUp === 'OFF');

        d.isSunday = isSun;
        d.isHoliday = isHol;
        d.isOffDay = isOff;

        if (isOff) {
          d.eligible = false;
          d.amount = 0;
          d.mealAmount = 0;
          d.ekstraMealAmount = 0;
          d.overtimeMealAmount = 0;
          d.combinedAmount = 0;
          d.overtimeHours = 0;
          d.ekstraUnits = 0;
          d.attCode = 'OFF';
          d.reason = 'Libur';
        } else {
          let eligible = Boolean(d.eligible);
          let amt = Math.round(Number(d.amount ?? d.mealAmount ?? 0));
          const isAbsence = nonWorkingCodes.has(codeUp);
          const hasCompletePunch = attCfg.mealRequireCheckout === false
            ? Boolean(d.check_in || d.check_out)
            : Boolean(d.check_in && d.check_out);

          // For overnight [LEWAT_HARI] edits where SQL may have treated early morning check_out as PA/forfeit, recalculate meal eligibility safely
          if (isLewatHari && !isAbsence && hasCompletePunch && !exBlocksEkstra && !eligible) {
            const synthEmp = {
              employee_no: r.employee_no,
              full_name: r.employee_name,
              department: r.department,
              home_base: r.home_base,
              company_entity: r.company_entity
            };
            const arrEval = evaluateStaffArrivalStatus({ checkInTime: d.check_in, scheduleStart: d.scheduleStart || '07:30', settings: effSettings });
            const depEval = evaluateStaffDepartureStatus({ checkOutTime: d.check_out, scheduleEnd: d.scheduleEnd || (dow === 6 ? '12:00' : '17:00'), workDate: iso, isOvernight: true, settings: effSettings });
            const resolved = resolveStaffDayMealEligibility({
              employee: synthEmp,
              workDate: iso,
              dow,
              isOffDay: false,
              attCode: codeUp || 'H',
              checkIn: d.check_in,
              checkOut: d.check_out,
              arrivalEval: arrEval,
              departureEval: depEval,
              settings: effSettings
            });
            eligible = Boolean(resolved.eligible);
            amt = Math.round(Number(resolved.amount || 0));
          }

          let otHours = 0;
          let eksAmt = 0;
          if (!isAbsence && hasCompletePunch) {
            if (d.check_in && d.check_out) {
              otHours = computeStaffDayOvertimeHours({
                isOffDay: false,
                isSaturday: dow === 6,
                checkIn: d.check_in,
                checkOut: d.check_out,
                scheduleEnd: d.scheduleEnd || (dow === 6 ? '12:00' : '17:00'),
                isOvernight: isLewatHari,
                settings: effSettings
              });
            } else {
              otHours = Number(d.overtimeHours || 0);
            }
            if (!exBlocksEkstra && attCfg.ekstraMealEnabled !== false) {
              eksAmt = calculateEkstraMeal(otHours, effSettings);
            }
          }

          d.eligible = eligible;
          d.attCode = String(d.attCode || '') || '-';
          d.amount = amt;
          d.mealAmount = amt;
          d.overtimeHours = otHours;
          d.ekstraMealAmount = eksAmt;
          d.overtimeMealAmount = eksAmt;
          d.combinedAmount = amt + eksAmt;
          d.ekstraUnits = calculateEkstraMealUnits(d, effSettings);

          if (eligible) empEligible += 1;
          empAmount += amt;
          empEkstra += eksAmt;

          if (iso) {
            const b = dailyBuckets.get(iso) || { eligibleCount: 0, totalAmount: 0, ekstraMealCount: 0, totalEkstraMealAmount: 0, totalCombinedAmount: 0 };
            if (eligible) b.eligibleCount += 1;
            b.totalAmount += amt;
            if (eksAmt > 0) b.ekstraMealCount += 1;
            b.totalEkstraMealAmount += eksAmt;
            b.totalCombinedAmount += amt + eksAmt;
            dailyBuckets.set(iso, b);
          }
        }
      }

      r.totalEligibleDays = empEligible;
      r.totalAmount = empAmount;
      r.totalMealAmount = empAmount;
      r.totalEkstraMealAmount = empEkstra;
      r.totalOvertimeMealAmount = empEkstra;
      r.totalCombinedAmount = empAmount + empEkstra;
    }

    grandEligibleDays += Number(r.totalEligibleDays || 0);
    grandAmount += Number(r.totalAmount || 0);
    grandEkstra += Number(r.totalEkstraMealAmount || 0);
    grandCombined += Number(r.totalCombinedAmount ?? ((r.totalAmount || 0) + (r.totalEkstraMealAmount || 0)));
  }

  if (Array.isArray(data.dailyTotals)) {
    for (const dt of data.dailyTotals) {
      if (!dt || typeof dt !== 'object') continue;
      const b = dailyBuckets.get(String(dt.dateStr || '')) || { eligibleCount: 0, totalAmount: 0, ekstraMealCount: 0, totalEkstraMealAmount: 0, totalCombinedAmount: 0 };
      dt.eligibleCount = b.eligibleCount;
      dt.totalAmount = b.totalAmount;
      dt.ekstraMealCount = b.ekstraMealCount;
      dt.totalEkstraMealAmount = b.totalEkstraMealAmount;
      dt.totalCombinedAmount = b.totalCombinedAmount;
    }
  }

  if ('grandTotalEligibleDays' in data) data.grandTotalEligibleDays = grandEligibleDays;
  if ('grandTotalAmount' in data) data.grandTotalAmount = grandAmount;
  if ('grandTotalEkstraMealAmount' in data) data.grandTotalEkstraMealAmount = grandEkstra;
  if ('grandTotalCombinedAmount' in data) data.grandTotalCombinedAmount = grandCombined;
  return data;
}

export function safeRpcCall(sb, fnName, params) {
  if (!sb || typeof sb.rpc !== 'function') return Promise.resolve(null);
  try {
    return Promise.resolve(sb.rpc(fnName, params)).then(res => res, () => null);
  } catch {
    return Promise.resolve(null);
  }
}

export async function callStaffComputedRpc(sb, { startDate, endDate, entity = 'ALL', mode = 'full', force = false } = {}) {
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
        const lhMap = rpcRes.data.version === 'v32'
          ? null
          : await loadLewatHariReviewsMap(sb, startDate, endDate, { force });
        const hydrated = hydrateStaffComputedRpcPayload(rpcRes.data, getCachedOpsSettings(), lhMap);
        staffCompRpcStore.set(key, { data: hydrated, at: Date.now() });
        return hydrated;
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

export async function callStaffMealRpc(sb, { anchorDate, entity = 'ALL', force = false } = {}) {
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
        const winStart = rpcRes.data.window?.startDate || '';
        const winEnd = rpcRes.data.window?.endDate || '';
        const lhMap = (rpcRes.data.version !== 'v32' && winStart && winEnd)
          ? await loadLewatHariReviewsMap(sb, winStart, winEnd, { force })
          : null;
        const hydrated = hydrateStaffMealRpcPayload(rpcRes.data, getCachedOpsSettings(), lhMap);
        staffMealRpcStore.set(key, { data: hydrated, at: Date.now() });
        return hydrated;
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
  invalidatePaWorkspaceCaches();
  cacheDelete(OPS_STATE_IDB_KEY).catch(() => {});
}

export function invalidateOpsDomain(domains = []) {
  const list = Array.isArray(domains) ? domains : [domains];
  const expanded = new Set(list.flatMap(d => expandOpsDomainTargets(d)));
  expanded.forEach(d => {
    if (d !== 'settings' || list.includes('settings')) {
      opsStateLoadedDomains.delete(d);
    }
  });
  if (opsStateCache && typeof opsStateCache === 'object') {
    opsStateCache._loadedDomains = [...opsStateLoadedDomains];
  }
  if (expanded.has('attendance') || expanded.has('attendance_upload') || expanded.has('settings')) {
    invalidateStaffRpcCaches();
  } else {
    bumpOpsDataRevision();
  }
}

export function syncOpsStateCache(state, ctx) {
  opsStateCache = state;
  opsStateCacheAt = Date.now();
  opsStateCacheMode = ctx?.isDemoMode ? 'demo' : (ctx?.supabase ? 'live' : 'fallback');
  if (ctx?.isDemoMode || !ctx?.supabase) {
    opsStateLoadedDomains = new Set(expandOpsDomainTargets('all'));
  }
  state._loadedDomains = [...opsStateLoadedDomains];
  opsStatePromise = null;
  opsStateRevalidatePromise = null;
  bumpOpsDataRevision();
  scheduleOpsStateIdbPersist(state);
}

export function buildOpsPaginationHtml(paged) {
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

export function bindOpsPagination(slotEl, paged, onChange) {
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

export function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function fmtIdr(val) {
  return `Rp ${Math.round(Number(val || 0)).toLocaleString('id-ID')}`;
}

export function showFloatingSavedToast(msg, tone = 'info') {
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

export function showInlineBanner(host, msg, tone = 'info') {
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

export async function openPrintHtml(title, bodyHtml, landscape = false) {
  const { openDomPrintPreview } = await loadDriverReportsModule();
  openDomPrintPreview({
    title,
    pagesHtml: `<div class="drv-pdf-sheet">${bodyHtml}</div>`,
    landscape
  });
}

export async function exportSheetXlsx(filename, sheetName, aoa) {
  const XLSX = await loadXlsx();
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, filename);
}

export async function exportMultiSheetAoaXlsx(filename, sheets = []) {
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

export async function exportMultiSheetObjectsXlsx(filename, sheets = []) {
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

export function downloadOpsCsvObjects(headers, rows, filename) {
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

export async function readOpsSpreadsheetObjects(file) {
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
export function readStoredPlanManual() {
  try {
    const raw = JSON.parse(localStorage.getItem(STATIONERY_PLAN_MANUAL_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

export function saveStoredPlanManual(map) {
  try {
    localStorage.setItem(STATIONERY_PLAN_MANUAL_KEY, JSON.stringify(map || {}));
  } catch {}
}

export function readStoredPrDrafts() {
  try {
    const raw = JSON.parse(localStorage.getItem(STATIONERY_PR_DRAFTS_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function saveStoredPrDrafts(drafts) {
  try {
    localStorage.setItem(STATIONERY_PR_DRAFTS_KEY, JSON.stringify(Array.isArray(drafts) ? drafts : []));
  } catch {}
}

export function readStoredStockDrafts() {
  try {
    const raw = JSON.parse(localStorage.getItem(STATIONERY_STOCK_DRAFTS_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function saveStoredStockDrafts(drafts) {
  try {
    localStorage.setItem(STATIONERY_STOCK_DRAFTS_KEY, JSON.stringify(Array.isArray(drafts) ? drafts : []));
  } catch {}
}

export function readStoredDepartments() {
  try {
    const raw = JSON.parse(localStorage.getItem(STATIONERY_DEPTS_KEY) || 'null');
    return Array.isArray(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function saveStoredDepartments(depts) {
  try {
    localStorage.setItem(STATIONERY_DEPTS_KEY, JSON.stringify(depts || []));
  } catch {}
}

export function readStoredMaterialMeta() {
  try {
    const raw = JSON.parse(localStorage.getItem(STATIONERY_MATERIAL_META_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

export function saveStoredMaterialMeta(meta) {
  try {
    localStorage.setItem(STATIONERY_MATERIAL_META_KEY, JSON.stringify(meta || {}));
  } catch {}
}

export function extractMaterialMetaMap(items = [], stkMod = null) {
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

export function mergeMaterialMeta(items = [], metaMap = {}, stkMod = null) {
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

export function toSqlStationeryItemRow(it) {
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

export function buildEmptyLiveOpsState() {
  const settings = normalizeOpsSettings(DEFAULT_OPS_SETTINGS);
  const stationeryDepartments = buildFallbackStationeryDepts([], settings.stationery.canonicalSlocs);
  settings.stationery.canonicalSlocs = stationeryDepartments.map(d => d.name);
  return {
    settings,
    calendarDays: [],
    uploadBatches: [],
    rawEvents: [],
    rawEventStats: null,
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
    rawEventStats: null,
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

      if (!localStorage.getItem(ATK_STOCK_CLEANUP_KEY)) {
        atkItems = atkItems.map(it => ({ ...it, opening_stock: 0, current_stock: 0 }));
        atkMovements = [];
      }

      const nextState = {
        settings,
        calendarDays: Array.isArray(raw.calendarDays) ? raw.calendarDays : structuredClone(seedMod.SEED_CALENDAR_DAYS),
        uploadBatches: Array.isArray(raw.uploadBatches) ? raw.uploadBatches : structuredClone(seedMod.SEED_ATTENDANCE_BATCHES),
        rawEvents: Array.isArray(raw.rawEvents) ? raw.rawEvents : structuredClone(seedMod.SEED_ATTENDANCE_EVENTS),
        rawEventStats: null,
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
  bumpOpsDataRevision();
  return nextState;
}

export function applyOpsSettingsRows(state, settingsRows, materialMeta) {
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

export async function fetchFreshLiveOpsState(sb, domain = 'all', baseState = null) {
  const targetDomain = normalizeOpsDomainKey(domain);
  const loadedTargets = expandOpsDomainTargets(targetDomain);
  const state = baseState && typeof baseState === 'object' ? { ...baseState } : buildEmptyLiveOpsState();
  const daysBack = (targetDomain === 'attendance' || targetDomain === 'attendance_upload') ? 75 : 120;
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
        if (bundle.rawEventStats && typeof bundle.rawEventStats === 'object') {
          state.rawEventStats = bundle.rawEventStats;
        } else if (bundle.rawEventCount !== undefined || bundle.readyEventCount !== undefined) {
          state.rawEventStats = {
            rawEventCount: Number(bundle.rawEventCount || 0),
            readyEventCount: Number(bundle.readyEventCount || 0)
          };
        } else if (targetDomain === 'all' || targetDomain === 'attendance' || targetDomain === 'attendance_upload') {
          state.rawEventStats = null;
        }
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
    const needUploadSlim = targetDomain === 'attendance_upload';
    const needDriver = targetDomain === 'all' || targetDomain === 'driver';
    const needVehicle = targetDomain === 'all' || targetDomain === 'driver' || targetDomain === 'driver_schedule' || targetDomain === 'vehicle';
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
    } else if (needUploadSlim) {
      runTask('uploadBatches', sb.from('attendance_upload_batches').select('*').order('created_at', { ascending: false }).limit(30));
      const excQuery = sb.from('attendance_raw_events').select('*');
      runTask('rawEvents', (typeof excQuery.eq === 'function' ? excQuery.eq('is_exception', true) : excQuery)
        .order('work_date', { ascending: false })
        .limit(500));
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
    if (Array.isArray(results.rawEvents?.data)) {
      state.rawEvents = results.rawEvents.data;
      if (needCalendar) state.rawEventStats = null;
    }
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

export function triggerOpsBackgroundRevalidate(sb, modeKey, domain = 'all') {
  if (opsStateRevalidatePromise || opsStatePromise || !sb) return;
  const targetDomain = normalizeOpsDomainKey(domain);
  opsStateRevalidatePromise = fetchFreshLiveOpsState(sb, targetDomain, opsStateCache)
    .then(({ state: fresh, loadedTargets }) => {
      opsStateCache = fresh;
      opsStateCacheAt = Date.now();
      opsStateCacheMode = modeKey;
      loadedTargets.forEach(d => opsStateLoadedDomains.add(d));
      fresh._loadedDomains = [...opsStateLoadedDomains];
      bumpOpsDataRevision();
      cacheSet(OPS_STATE_IDB_KEY, fresh).catch(() => {});
      return fresh;
    })
    .catch(() => null)
    .finally(() => {
      opsStateRevalidatePromise = null;
    });
}

export async function loadOpsState(ctx, force = false, options = {}) {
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
    opsStateLoadedDomains = new Set(expandOpsDomainTargets('all'));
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
    bumpOpsDataRevision();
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

export async function ensureLiveEmployeesLoaded(ctx) {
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

export function getAllKnownEmployees(ctx) {
  const fromDir = Array.isArray(ctx?.getEmployees?.()) ? ctx.getEmployees() : [];
  if (fromDir.length) return fromDir;
  if (!ctx?.isDemoMode && ctx?.supabase) {
    return Array.isArray(liveEmployeesCache) ? liveEmployeesCache : [];
  }
  return [..._cachedSeedEmployees];
}

export function renderBatchStatusBadge(status = '') {
  const s = String(status || '').trim().toLowerCase();
  if (s === 'failed') return '<span class="pill danger">Gagal</span>';
  if (s === 'processing') return '<span class="pill gold">Diproses</span>';
  if (s === 'partial_exceptions') return '<span class="pill gold">Ada Pengecualian</span>';
  return '<span class="pill green">Tersimpan</span>';
}

export function chunkPunchesByEmpDate(punches, maxChunkSize = 1200) {
  if (!Array.isArray(punches) || !punches.length) return [];
  const groups = new Map();
  for (const p of punches) {
    const key = `${compactNik(p.employee_no || p.machine_pin || '') || normKey(p.employee_name || '')}|${p.work_date || ''}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  const chunks = [];
  let current = [];
  for (const grp of groups.values()) {
    if (current.length > 0 && current.length + grp.length > maxChunkSize) {
      chunks.push(current);
      current = [];
    }
    current.push(...grp);
  }
  if (current.length) chunks.push(current);
  return chunks;
}

export function getStaffEmployeesList(ctx, settings, entityFilter = 'ALL', includeDrivers = false, { forMeal = false } = {}) {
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

export const STAFF_CODE_CLASS_MAP = {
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

export function getStaffCodeClass(code) {
  return STAFF_CODE_CLASS_MAP[code] || 'stf-code-muted';
}

export async function syncPcLeaveAdjustmentsBatch(ctx, state, changes = []) {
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

export async function getDashboardModuleSummary(ctx) {
  const currentMonthKey = getLocalCurrentMonthKey();
  if (!ctx?.isDemoMode && ctx?.supabase && !ctx?.forceClientSummary && !opsStateCacheAt) {
    try {
      const rpcRes = await safeRpcCall(ctx.supabase, 'get_workspace_dashboard_bundle', { p_month: currentMonthKey });
      if (!rpcRes?.error && rpcRes?.data?.opsSummary) {
        return rpcRes.data.opsSummary;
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

let monthlyRecapsCache = new Map();
let monthlyRecapsInflight = new Map();
let paRecordsCache = new Map();
let paRecordsInflight = new Map();
let paBundleCache = new Map();
let paBundleInflight = new Map();

export function invalidatePaWorkspaceCaches() {
  monthlyRecapsCache.clear();
  monthlyRecapsInflight.clear();
  paRecordsCache.clear();
  paRecordsInflight.clear();
  paBundleCache.clear();
  paBundleInflight.clear();
}

export async function loadMonthlyAttendanceRecaps(ctx, { year = 2026, force = false } = {}) {
  const numYear = Number(year) || 2026;
  const isDemo = Boolean(ctx?.isDemoMode || !ctx?.supabase);
  if (isDemo) {
    try {
      const raw = JSON.parse(localStorage.getItem(STAFF_MONTHLY_RECAPS_KEY) || '[]');
      return normalizeMonthlyRecapList(Array.isArray(raw) ? raw : []).filter(r => r.year === numYear);
    } catch {
      return [];
    }
  }
  const cacheKey = `live|${numYear}`;
  const cached = monthlyRecapsCache.get(cacheKey);
  if (!force && cached && cached.sb === ctx.supabase && Date.now() - cached.at < STAFF_RPC_TTL_MS) {
    return cached.data;
  }
  if (!force && monthlyRecapsInflight.has(cacheKey)) {
    const inflight = monthlyRecapsInflight.get(cacheKey);
    if (inflight.sb === ctx.supabase) return inflight.promise;
  }

  const task = (async () => {
    const merged = [];
    try {
      const pageSize = 1000;
      let offset = 0;
      while (true) {
        let query = ctx.supabase
          .from('staff_attendance_monthly_recaps')
          .select('*')
          .eq('year', numYear)
          .order('month', { ascending: true });
        if (typeof query?.order === 'function') {
          query = query.order('norm_nik', { ascending: true });
        }
        const canRange = typeof query?.range === 'function';
        if (canRange) {
          query = query.range(offset, offset + pageSize - 1);
        }
        const res = await query;
        if (res?.error || !Array.isArray(res?.data) || !res.data.length) break;
        merged.push(...res.data);
        if (!canRange || res.data.length < pageSize) break;
        offset += pageSize;
      }
    } catch {}
    if (!merged.length) {
      try {
        const { data } = await ctx.supabase
          .from('portal_settings')
          .select('value')
          .eq('key', STAFF_MONTHLY_RECAPS_KEY)
          .maybeSingle();
        if (Array.isArray(data?.value)) {
          merged.push(...data.value);
        }
      } catch {}
    }
    const list = normalizeMonthlyRecapList(merged).filter(r => r.year === numYear);
    monthlyRecapsCache.set(cacheKey, { sb: ctx.supabase, data: list, at: Date.now() });
    return list;
  })().finally(() => {
    monthlyRecapsInflight.delete(cacheKey);
  });
  monthlyRecapsInflight.set(cacheKey, { sb: ctx.supabase, promise: task });
  return task;
}

export async function saveMonthlyAttendanceRecaps(ctx, rawRows = []) {
  const normalized = normalizeMonthlyRecapList(rawRows);
  if (!normalized.length) return [];
  monthlyRecapsCache.clear();
  paBundleCache.clear();
  if (ctx?.isDemoMode || !ctx?.supabase) {
    let existing = [];
    try {
      existing = JSON.parse(localStorage.getItem(STAFF_MONTHLY_RECAPS_KEY) || '[]');
    } catch { existing = []; }
    const combined = normalizeMonthlyRecapList([...(Array.isArray(existing) ? existing : []), ...normalized]);
    try { localStorage.setItem(STAFF_MONTHLY_RECAPS_KEY, JSON.stringify(combined)); } catch {}
    bumpOpsDataRevision();
    return normalized;
  }

  let savedToTable = false;
  try {
    if (typeof ctx.supabase.rpc === 'function') {
      const { error } = await ctx.supabase.rpc('upsert_staff_monthly_recaps', { p_rows: normalized });
      if (!error) savedToTable = true;
    }
    if (!savedToTable) {
      const chunkSize = 200;
      for (let i = 0; i < normalized.length; i += chunkSize) {
        const chunk = normalized.slice(i, i + chunkSize).map(r => ({
          ...r,
          updated_at: new Date().toISOString()
        }));
        const { error } = await ctx.supabase
          .from('staff_attendance_monthly_recaps')
          .upsert(chunk, { onConflict: 'year,month,norm_nik' });
        if (error) throw error;
      }
      savedToTable = true;
    }
  } catch {}

  if (!savedToTable) {
    let existing = [];
    try {
      const { data } = await ctx.supabase
        .from('portal_settings')
        .select('value')
        .eq('key', STAFF_MONTHLY_RECAPS_KEY)
        .maybeSingle();
      if (Array.isArray(data?.value)) existing = data.value;
    } catch {}
    const combined = normalizeMonthlyRecapList([...existing, ...normalized]);
    await savePortalSettingsBatch(ctx.supabase, [{ key: STAFF_MONTHLY_RECAPS_KEY, value: combined }]);
  }
  bumpOpsDataRevision();
  return normalized;
}

let paMappingsCache = null;
let paMappingsCacheAt = 0;
let paMappingsCacheMode = '';

export function invalidatePaEvaluatorMappingsCache() {
  paMappingsCache = null;
  paMappingsCacheAt = 0;
  paRecordsCache.clear();
  paBundleCache.clear();
}

export async function loadPaEvaluatorMappings(ctx, force = false) {
  const mode = ctx?.isDemoMode || !ctx?.supabase ? 'demo' : 'live';
  if (!force && paMappingsCache && paMappingsCacheMode === mode && Date.now() - paMappingsCacheAt < 60000) {
    return paMappingsCache;
  }
  let raw = {};
  if (mode === 'demo') {
    try {
      raw = JSON.parse(localStorage.getItem(DEMO_PA_EVALUATOR_MAPPINGS_KEY) || '{}');
    } catch {
      raw = {};
    }
  } else {
    try {
      const { data } = await ctx.supabase
        .from('portal_settings')
        .select('value')
        .eq('key', PA_EVALUATOR_MAPPINGS_KEY)
        .maybeSingle();
      raw = data?.value || {};
    } catch {
      raw = {};
    }
  }
  const normalized = normalizePaEvaluatorMappings(raw);
  paMappingsCache = normalized;
  paMappingsCacheAt = Date.now();
  paMappingsCacheMode = mode;
  return normalized;
}

export async function savePaEvaluatorMappings(ctx, rawMappings = {}) {
  const normalized = normalizePaEvaluatorMappings(rawMappings);
  const mode = ctx?.isDemoMode || !ctx?.supabase ? 'demo' : 'live';
  if (mode === 'demo') {
    try {
      localStorage.setItem(DEMO_PA_EVALUATOR_MAPPINGS_KEY, JSON.stringify(normalized));
    } catch {}
  } else {
    const { error } = await savePortalSettingsBatch(ctx.supabase, [
      { key: PA_EVALUATOR_MAPPINGS_KEY, value: normalized }
    ]);
    if (error) throw error;
  }
  paMappingsCache = normalized;
  paMappingsCacheAt = Date.now();
  paMappingsCacheMode = mode;
  paRecordsCache.clear();
  paBundleCache.clear();
  bumpOpsDataRevision();
  return normalized;
}

export async function loadPerformanceAppraisals(ctx, { year = 2026, evaluatorMappings = null, force = false } = {}) {
  const numYear = Number(year) || 2026;
  if (ctx?.isDemoMode || !ctx?.supabase) {
    try {
      const raw = JSON.parse(localStorage.getItem(PA_RECORDS_SETTINGS_KEY) || '[]');
      return (Array.isArray(raw) ? raw : [])
        .filter(r => Number(r?.appraisal_year || 2026) === numYear)
        .map(r => buildPaRecordSummary(r, null, null, evaluatorMappings));
    } catch {
      return [];
    }
  }

  const cacheKey = `live|${numYear}`;
  const cached = paRecordsCache.get(cacheKey);
  if (!force && cached && cached.sb === ctx.supabase && Date.now() - cached.at < STAFF_RPC_TTL_MS) {
    return evaluatorMappings
      ? cached.raw.map(r => buildPaRecordSummary(r, null, null, evaluatorMappings))
      : cached.summarized;
  }
  if (!force && paRecordsInflight.has(cacheKey)) {
    const inflight = paRecordsInflight.get(cacheKey);
    if (inflight.sb === ctx.supabase) {
      const rawRows = await inflight.promise;
      return evaluatorMappings
        ? rawRows.map(r => buildPaRecordSummary(r, null, null, evaluatorMappings))
        : rawRows.map(r => buildPaRecordSummary(r, null, null, null));
    }
  }

  const task = (async () => {
    let rows = [];
    let tableReadOk = false;
    try {
      const pageSize = 1000;
      let offset = 0;
      while (true) {
        let query = ctx.supabase
          .from('performance_appraisals')
          .select('*')
          .eq('appraisal_year', numYear)
          .order('employee_name', { ascending: true });
        const canRange = typeof query?.range === 'function';
        if (canRange) {
          query = query.range(offset, offset + pageSize - 1);
        }
        const res = await query;
        if (res?.error || !Array.isArray(res?.data)) break;
        tableReadOk = true;
        if (!res.data.length) break;
        rows.push(...res.data);
        if (!canRange || res.data.length < pageSize) break;
        offset += pageSize;
      }
    } catch {}
    if (!tableReadOk || !rows.length) {
      try {
        const { data } = await ctx.supabase
          .from('portal_settings')
          .select('value')
          .eq('key', PA_RECORDS_SETTINGS_KEY)
          .maybeSingle();
        if (Array.isArray(data?.value) && data.value.length) {
          const map = new Map();
          for (const r of [...data.value, ...rows]) {
            if (Number(r?.appraisal_year || 2026) !== numYear) continue;
            const k = `${r.appraisal_year}|${compactNik(r.norm_nik || r.employee_no || '')}`;
            if (k) map.set(k, r);
          }
          rows = [...map.values()];
        }
      } catch {}
    }
    const summarized = rows.map(r => buildPaRecordSummary(r, null, null, null));
    paRecordsCache.set(cacheKey, { sb: ctx.supabase, raw: rows, summarized, at: Date.now() });
    return rows;
  })().finally(() => {
    paRecordsInflight.delete(cacheKey);
  });
  paRecordsInflight.set(cacheKey, { sb: ctx.supabase, promise: task });

  const rawRows = await task;
  return evaluatorMappings
    ? rawRows.map(r => buildPaRecordSummary(r, null, null, evaluatorMappings))
    : (paRecordsCache.get(cacheKey)?.summarized || rawRows.map(r => buildPaRecordSummary(r, null, null, null)));
}

export async function loadPaWorkspaceBundle(ctx, { year = 2026, force = false } = {}) {
  const numYear = Number(year) || 2026;
  const isLiveRpc = !ctx?.isDemoMode && typeof ctx?.supabase?.rpc === 'function';
  if (isLiveRpc) {
    const cacheKey = `live|${numYear}`;
    const cached = paBundleCache.get(cacheKey);
    if (!force && cached && cached.sb === ctx.supabase && Date.now() - cached.at < STAFF_RPC_TTL_MS) {
      return cached.data;
    }
    if (!force && paBundleInflight.has(cacheKey)) {
      const inflight = paBundleInflight.get(cacheKey);
      if (inflight.sb === ctx.supabase) return inflight.promise;
    }

    const task = (async () => {
      const rpcRes = await safeRpcCall(ctx.supabase, 'get_pa_workspace_bundle_rpc', { p_year: numYear });
      if (!rpcRes?.error && rpcRes?.data && typeof rpcRes.data === 'object' && Array.isArray(rpcRes.data.monthlyRecaps)) {
        const raw = rpcRes.data;
        const evaluatorMappings = normalizePaEvaluatorMappings(raw.evaluatorMappings || {});
        const monthlyRecaps = normalizeMonthlyRecapList(raw.monthlyRecaps).filter(r => r.year === numYear);
        const paRaw = Array.isArray(raw.paRecords) ? raw.paRecords : [];
        const paRecords = paRaw.map(r => buildPaRecordSummary(r, null, null, evaluatorMappings));
        const decemberRows = Array.isArray(raw.decemberRows) ? raw.decemberRows : [];
        const bundle = { evaluatorMappings, monthlyRecaps, paRecords, decemberRows, source: 'rpc' };

        paMappingsCache = evaluatorMappings;
        paMappingsCacheAt = Date.now();
        paMappingsCacheMode = 'live';
        monthlyRecapsCache.set(cacheKey, { sb: ctx.supabase, data: monthlyRecaps, at: Date.now() });
        paRecordsCache.set(cacheKey, {
          sb: ctx.supabase,
          raw: paRaw,
          summarized: paRaw.map(r => buildPaRecordSummary(r, null, null, null)),
          at: Date.now()
        });
        paBundleCache.set(cacheKey, { sb: ctx.supabase, data: bundle, at: Date.now() });
        return bundle;
      }
      return null;
    })().finally(() => {
      paBundleInflight.delete(cacheKey);
    });
    paBundleInflight.set(cacheKey, { sb: ctx.supabase, promise: task });

    const rpcBundle = await task;
    if (rpcBundle) return rpcBundle;
  }

  const decWindow = getStaffPayrollPeriodWindow(`${numYear}-12`);
  const [evaluatorMappings, monthlyRecaps, paRecords, decRpcRes] = await Promise.all([
    loadPaEvaluatorMappings(ctx, force),
    loadMonthlyAttendanceRecaps(ctx, { year: numYear, force }),
    loadPerformanceAppraisals(ctx, { year: numYear, force }),
    isLiveRpc
      ? Promise.resolve(callStaffComputedRpc(ctx.supabase, {
          startDate: decWindow.startDate,
          endDate: decWindow.endDate,
          entity: 'ALL',
          mode: 'report',
          force
        })).then(r => r, () => null)
      : Promise.resolve(null)
  ]);
  const decemberRows = Array.isArray(decRpcRes?.summaries)
    ? decRpcRes.summaries
    : (Array.isArray(decRpcRes?.rows)
      ? decRpcRes.rows
      : (Array.isArray(decRpcRes?.data?.rows) ? decRpcRes.data.rows : []));
  return { evaluatorMappings, monthlyRecaps, paRecords, decemberRows, source: 'fallback' };
}

export async function savePerformanceAppraisal(ctx, rawRecord = {}) {
  const summary = buildPaRecordSummary(rawRecord);
  const nowIso = new Date().toISOString();
  const payload = {
    appraisal_year: summary.appraisal_year,
    employee_id: normalizeUuidOrNull(summary.employee_id),
    employee_no: summary.employee_no,
    norm_nik: summary.norm_nik,
    employee_name: summary.employee_name,
    department: summary.department,
    position: summary.position,
    company_entity: summary.company_entity,
    scores: {
      aspect_1: summary.aspect_1,
      aspect_2: summary.aspect_2,
      aspect_3: summary.aspect_3,
      aspect_4: summary.aspect_4,
      aspect_5: summary.aspect_5,
      aspect_6: summary.aspect_6
    },
    aspect_1: summary.aspect_1,
    aspect_2: summary.aspect_2,
    aspect_3: summary.aspect_3,
    aspect_4: summary.aspect_4,
    aspect_5: summary.aspect_5,
    aspect_6: summary.aspect_6,
    attendance_1yr: summary.attendance_1yr,
    warnings: summary.warnings,
    prev_year_label: summary.prev_year_label,
    prev_year_score: summary.prev_year_score,
    prev_year_step: summary.prev_year_step,
    penilai_1: summary.penilai_1,
    penilai_2: summary.penilai_2,
    hrd_reviewer: summary.hrd_reviewer,
    total_score: summary.total_score,
    step_plus: summary.step_plus,
    status: ['draft', 'submitted', 'finalized'].includes(summary.status) ? summary.status : 'draft',
    evaluator_nik: String(rawRecord?.evaluator_nik || ctx?.profile?.employeeNik || ctx?.profile?.username || '').trim(),
    evaluator_name: String(rawRecord?.evaluator_name || ctx?.profile?.displayName || summary.penilai_1 || '').trim(),
    evaluator_notes: summary.evaluator_notes,
    hr_notes: summary.hr_notes,
    submitted_at: summary.status === 'submitted' || summary.status === 'finalized'
      ? (summary.submitted_at || nowIso)
      : summary.submitted_at,
    finalized_at: summary.status === 'finalized'
      ? (summary.finalized_at || nowIso)
      : summary.finalized_at,
    updated_at: nowIso
  };

  paRecordsCache.delete(`live|${payload.appraisal_year}`);
  paBundleCache.delete(`live|${payload.appraisal_year}`);

  if (ctx?.isDemoMode || !ctx?.supabase) {
    let list = [];
    try { list = JSON.parse(localStorage.getItem(PA_RECORDS_SETTINGS_KEY) || '[]'); } catch { list = []; }
    const next = Array.isArray(list) ? list.filter(r => !(Number(r.appraisal_year) === payload.appraisal_year && compactNik(r.norm_nik || r.employee_no) === payload.norm_nik)) : [];
    next.push(payload);
    try { localStorage.setItem(PA_RECORDS_SETTINGS_KEY, JSON.stringify(next)); } catch {}
    bumpOpsDataRevision();
    return buildPaRecordSummary(payload);
  }

  let savedToTable = false;
  try {
    const { data, error } = await ctx.supabase
      .from('performance_appraisals')
      .upsert(payload, { onConflict: 'appraisal_year,norm_nik' })
      .select()
      .maybeSingle();
    if (!error) {
      savedToTable = true;
      bumpOpsDataRevision();
      if (data) return buildPaRecordSummary(data);
    }
  } catch {}

  if (!savedToTable) {
    let list = [];
    try {
      const { data } = await ctx.supabase
        .from('portal_settings')
        .select('value')
        .eq('key', PA_RECORDS_SETTINGS_KEY)
        .maybeSingle();
      if (Array.isArray(data?.value)) list = data.value;
    } catch {}
    const next = list.filter(r => !(Number(r?.appraisal_year) === payload.appraisal_year && compactNik(r?.norm_nik || r?.employee_no) === payload.norm_nik));
    next.push(payload);
    await savePortalSettingsBatch(ctx.supabase, [{ key: PA_RECORDS_SETTINGS_KEY, value: next }]);
  }
  bumpOpsDataRevision();
  return buildPaRecordSummary(payload);
}

export { DEFAULT_OPS_SETTINGS, DEFAULT_WEEKDAY_OVERTIME_TARIFF, DEFAULT_HOLIDAY_OVERTIME_TARIFF, STAFF_ATTENDANCE_CODE_ORDER, DEFAULT_STAFF_CODEBOOK, consolidateCrossSourceEvents, isEmployeeExcludedFromAttendance };

