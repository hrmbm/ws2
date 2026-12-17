// Operational Staff Views: Staff Attendance Management & Staff Reports (Absensi + Uang Makan)
import {
  DEFAULT_OPS_SETTINGS,
  STAFF_ATTENDANCE_CODE_ORDER,
  DEFAULT_STAFF_CODEBOOK,
  formatStaffMealCellBadge,
  resolveStaffReportSummaryColumns,
  computeStaffReportSummaryMetrics,
  formatReportMetricNumber
} from '../ops-settings-logic.js?v=20261124-hrga-workspace-22';
import {
  compactNik,
  processStaffAttendancePeriod,
  getStaffPayrollPeriodWindow,
  shiftMonthKey,
  getStaffPayrollPeriodKeyForDate,
  processStaffMealAllowanceReport,
  getWeeklyMealPeriodWindow,
  shiftIsoDate,
  normalizeStaffAttendanceCode,
  consolidateCrossSourceEvents,
  resolveStaffWorkSchedule,
  evaluateStaffArrivalStatus,
  evaluateStaffDepartureStatus,
  groupMealReportByDepartment,
  isReholzEmployeeRecord,
  isReholzKetOntime,
  getStaffAdjustmentPriorityRank
} from '../attendance-logic.js?v=20261124-hrga-workspace-22';
import {
  paginateRows,
  getLocalTodayIso,
  isRootAdminAccount,
  formatDmyDash
} from '../workspace-logic.js?v=20261124-hrga-workspace-22';
import {
  formatAppError,
  renderChunkedRows,
  normalizeTime24Hm,
  formatTime24Typing
} from '../common.js?v=20261124-hrga-workspace-22';
import {
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
} from '../config.js?v=20261124-hrga-workspace-22';
import { isConfigured as isSupabaseConfigured } from '../supabase.js?v=20261124-hrga-workspace-22';
import { recordWorkspaceActivity } from '../activity-log.js?v=20261124-hrga-workspace-22';
import {
  canUserPostToHrms,
  buildHrmsAttendanceRecapPostPayload,
  normalizeHrmsConnectorConfig,
  hasCompleteHrmsConnectorConfig,
  callHrmsCloudRelayEndpoint
} from '../hrms-sync-logic.js?v=20261124-hrga-workspace-22';
import {
  PA_MONTH_NAMES_DISPLAY
} from '../pa-logic.js?v=20261124-hrga-workspace-22';
import {
  loadOpsState,
  isOpsDomainLoaded,
  getCachedOpsSettings,
  readStoredDemoHrmsConfig,
  callStaffComputedRpc,
  callStaffMealRpc,
  hydrateStaffMealRpcPayload,
  invalidateStaffReportAndMealCaches,
  syncOpsStateCache,
  saveDemoOpsState,
  loadMonthlyAttendanceRecaps,
  getAllKnownEmployees,
  getStaffEmployeesList,
  STAFF_CODE_CLASS_MAP,
  LEWAT_HARI_TAG,
  isLewatHariReason,
  fetchNextDayMorningPunchMap,
  syncPcLeaveAdjustmentsBatch,
  buildOpsPaginationHtml,
  bindOpsPagination,
  loadDriverReportsModule,
  loadXlsx,
  esc,
  fmtIdr,
  showInlineBanner,
  exportSheetXlsx
} from './ops-core.js?v=20261124-hrga-workspace-22';

const dmyCache = new Map();
function formatDmyFast(iso) {
  if (!iso) return '-';
  let cached = dmyCache.get(iso);
  if (!cached) {
    cached = formatDmyDash(iso);
    if (dmyCache.size > 4096) dmyCache.clear();
    dmyCache.set(iso, cached);
  }
  return cached;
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

  let employees = [];
  let empByNik = new Map();
  let computed = { window: null, summaries: [] };
  let summaryByNik = new Map();
  let dayLookup = {};
  let staffComputeSeq = 0;
  const priorityDayMemo = new Map();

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
    priorityDayMemo.clear();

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
      if (!ctx.isDemoMode && !isOpsDomainLoaded('attendance')) {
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
    if (needsRawFallback && !ctx.isDemoMode && !isOpsDomainLoaded('attendance')) {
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
          isLewatHari: Boolean(d.isLewatHari || d.isOvernight || isLewatHariReason(d.review_reason)),
          mealMode: mealModeVal,
          mealReason: mealReasonVal
        };
      }
    }
  };

  await recomputeStaffRangeData();

  const nextMorningPunchCache = new Map();
  const findNextMorningLocal = (nik, workDate) => {
    const nextDate = shiftIsoDate(workDate, 1);
    const nk = compactNik(nik);
    const cacheKey = `${nk}|${nextDate}`;
    if (nextMorningPunchCache.has(cacheKey)) return nextMorningPunchCache.get(cacheKey);
    const candidates = [];
    for (const ev of state.rawEvents || []) {
      if (compactNik(ev?.employee_no || '') !== nk || String(ev?.work_date || '').slice(0, 10) !== nextDate) continue;
      for (const rawT of [ev.check_in, ev.check_out]) {
        const hm = normalizeTime24Hm(rawT || '');
        if (hm && hm < '12:00') candidates.push(hm);
      }
    }
    const sumNext = summaryByNik.get(nk)?.days?.find(d => d.work_date === nextDate);
    if (sumNext) {
      for (const rawT of [sumNext.uploaded_check_in, sumNext.check_in, sumNext.uploaded_check_out]) {
        const hm = normalizeTime24Hm(rawT || '');
        if (hm && hm < '12:00') candidates.push(hm);
      }
    }
    candidates.sort();
    if (candidates.length) {
      nextMorningPunchCache.set(cacheKey, candidates[0]);
      return candidates[0];
    }
    return '';
  };

  const resolveNextDayMorningPunch = async (nik, workDate) => {
    const localHit = findNextMorningLocal(nik, workDate);
    if (localHit) return localHit;
    const nextDate = shiftIsoDate(workDate, 1);
    const nk = compactNik(nik);
    const cacheKey = `${nk}|${nextDate}`;
    if (nextMorningPunchCache.has(cacheKey)) return nextMorningPunchCache.get(cacheKey);
    if (useLiveRpc) {
      const fetched = await fetchNextDayMorningPunchMap(ctx.supabase, [nextDate], [nik]);
      const hit = fetched.get(cacheKey) || '';
      nextMorningPunchCache.set(cacheKey, hit);
      return hit;
    }
    nextMorningPunchCache.set(cacheKey, '');
    return '';
  };

  const codeSelectOptsCache = new Map();
  const codeSelectOptionsHtml = selectedCode => {
    const cleanSel = selectedCode === 'LEWAT_HARI'
      ? 'LEWAT_HARI'
      : (STAFF_ATTENDANCE_CODE_ORDER.includes(selectedCode) ? selectedCode : '');
    if (codeSelectOptsCache.has(cleanSel)) return codeSelectOptsCache.get(cleanSel);
    const promptOpt = !cleanSel ? '<option value="" selected disabled>-- Pilih Kode --</option>' : '';
    const html = promptOpt + STAFF_ATTENDANCE_CODE_ORDER.map(c =>
      `<option value="${c}" ${cleanSel === c ? 'selected' : ''}>${c} — ${esc(codebook[c] || c)}</option>`
    ).join('') +
      `<option value="LEWAT_HARI" ${cleanSel === 'LEWAT_HARI' ? 'selected' : ''}>Lewat Hari (Transaksi Hari Ini)</option>`;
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
    const isLewatHari = pendingOverride
      ? pendingOverride.code === 'LEWAT_HARI'
      : Boolean(dInfo?.isLewatHari);
    const uploadedIn = normalizeTime24Hm(dInfo?.uploaded_check_in || '') || String(dInfo?.uploaded_check_in || '').slice(0, 5);
    const uploadedOut = normalizeTime24Hm(dInfo?.uploaded_check_out || '') || String(dInfo?.uploaded_check_out || '').slice(0, 5);
    const rawIn = uploadedIn || (pendingOverride ? pendingOverride.rawIn : String(dInfo?.check_in || '').slice(0, 5));
    const rawOut = pendingOverride
      ? (isLewatHari ? pendingOverride.rawOut : (uploadedOut || pendingOverride.rawOut))
      : (isLewatHari ? (String(dInfo?.check_out || '').slice(0, 5) || uploadedOut) : (uploadedOut || String(dInfo?.check_out || '').slice(0, 5)));
    const inVal = normalizeTime24Hm(rawIn) || String(rawIn || '').slice(0, 5);
    const outVal = normalizeTime24Hm(rawOut) || String(rawOut || '').slice(0, 5);
    const effCode = String(pendingOverride?.code || dInfo?.code || '').toUpperCase();
    const skipMissingHighlight = ['S', 'I', 'A', 'CT', 'CI', 'L', 'OFF'].includes(effCode);
    const inMissing = !skipMissingHighlight && !inVal;
    const outMissing = !skipMissingHighlight && !outVal;
    const inLocked = Boolean(readOnly || uploadedIn);
    const outLocked = Boolean(readOnly || (!isLewatHari && uploadedOut));
    return `
      <div class="ops-rev-time-pair">
        <input type="text" inputmode="numeric" maxlength="5" placeholder="HH:mm" autocomplete="off" class="input ops-rev-in ${inMissing ? 'is-missing' : ''} ${inLocked ? 'is-locked-punch' : ''}" data-nik="${esc(nik)}" value="${esc(inVal)}" ${inLocked ? 'disabled' : ''} title="${uploadedIn ? 'Jam Masuk dari Upload Attendance (Terkunci)' : 'Jam Masuk 24 Jam (HH:mm)'}" aria-label="Jam Masuk ${esc(empName)}">
        <span class="ops-rev-time-sep">–</span>
        <input type="text" inputmode="numeric" maxlength="5" placeholder="HH:mm" autocomplete="off" class="input ops-rev-out ${outMissing ? 'is-missing' : ''} ${outLocked ? 'is-locked-punch' : ''}" data-nik="${esc(nik)}" value="${esc(outVal)}" ${outLocked ? 'disabled' : ''} title="${isLewatHari ? 'Jam Keluar Pagi H+1 (Boleh edit manual)' : (uploadedOut ? 'Jam Pulang dari Upload Attendance (Terkunci)' : 'Jam Pulang 24 Jam (HH:mm)')}" aria-label="Jam Pulang ${esc(empName)}">
      </div>
      ${dInfo?.ruleFlags?.length ? `<div class="ops-meta-line">Aturan: ${esc(dInfo.ruleFlags.join(' + '))}</div>` : ''}
    `;
  };

  const pickEmployeePriorityDay = (row, mode) => {
    const memoKey = `${compactNik(row?.employee_no || '')}|${mode}|${dateFrom}|${dateTo}`;
    const cached = priorityDayMemo.get(memoKey);
    if (cached) return cached;
    const rangeValidDays = (row?.days || []).filter(d => d.code !== '-' && isDateInRange(d));
    const validDays = rangeValidDays.length ? rangeValidDays : (row?.days || []).filter(d => d.code !== '-');
    if (!validDays.length) {
      const res = { validDays, defaultDay: null, priorityRank: 9 };
      priorityDayMemo.set(memoKey, res);
      return res;
    }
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
    const res = { validDays, defaultDay: best, priorityRank: bestRank };
    priorityDayMemo.set(memoKey, res);
    return res;
  };

  const buildStaffRowHtml = entry => {
    const { row, validDays, defaultDay } = entry;
    const selDate = defaultDay?.work_date || dateFrom;
    const selDay = row.days.find(d => d.work_date === selDate) || {};
    const dayRec = dayLookup[compactNik(row.employee_no)]?.[selDate] || selDay;
    const selOv = mealOvMap.get(`${compactNik(row.employee_no)}|${selDate}`);
    const pendingOv = pendingEditsByKey.get(`${compactNik(row.employee_no)}|${selDate}`) || null;
    const isRowLewatHari = Boolean(dayRec.isLewatHari || selDay.isLewatHari);
    const effectiveCode = pendingOv ? pendingOv.code : (isRowLewatHari ? 'LEWAT_HARI' : selDay.code);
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

  const inferCodeFromTimes = (nik, workDate, rawIn, rawOut, { isOvernight = false } = {}) => {
    const nk = compactNik(nik);
    const emp = empByNik.get(nk) || summaryByNik.get(nk);
    if (!emp || !workDate || !rawIn || !rawOut) return '';
    const ev = (state.rawEvents || []).length ? (getRawEventByKey().get(`${nk}|${workDate}`) || null) : null;
    if (isReholzEmployeeRecord(emp, ev) && isReholzKetOntime(ev)) return 'H';
    const schedule = resolveStaffWorkSchedule(emp, workDate, state.settings);
    const arr = evaluateStaffArrivalStatus({ checkInTime: rawIn, scheduleStart: schedule.startTime, settings: state.settings });
    const dep = evaluateStaffDepartureStatus({ checkOutTime: rawOut, scheduleEnd: schedule.endTime, workDate, isOvernight, settings: state.settings });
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
    const isLewatHariCode = codeSel?.value === 'LEWAT_HARI';
    const lockOutByUpload = Boolean(!isLewatHariCode && uploadedOut);

    const typedIn = uploadedIn || (inInp?.value?.trim() || '');
    const typedOut = lockOutByUpload ? uploadedOut : (outInp?.value?.trim() || '');
    const normIn = normalizeTime24Hm(typedIn);
    const normOut = normalizeTime24Hm(typedOut);
    if (commitTimeFormat) {
      if (inInp) {
        if (normIn) inInp.value = normIn;
        inInp.classList.toggle('is-invalid-time', Boolean(!uploadedIn && typedIn && !normIn));
      }
      if (outInp) {
        if (normOut) outInp.value = normOut;
        outInp.classList.toggle('is-invalid-time', Boolean(!lockOutByUpload && typedOut && !normOut));
      }
    }

    const rawIn = uploadedIn || normIn || typedIn;
    const rawOut = lockOutByUpload ? uploadedOut : (normOut || typedOut);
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
    const origCode = dInfo.isLewatHari ? 'LEWAT_HARI' : (STAFF_ATTENDANCE_CODE_ORDER.includes(dInfo.code) ? dInfo.code : '');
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
        invalidTime: Boolean((!uploadedIn && typedIn && !normIn) || (!lockOutByUpload && typedOut && !normOut)),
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

  const syncRowCellsForDate = (tr, nik, workDate) => {
    const nk = compactNik(nik);
    const dInfo = dayLookup[nk]?.[workDate];
    if (!tr || !dInfo) return;
    const pendingOv = pendingEditsByKey.get(`${nk}|${workDate}`) || null;
    const codeSel = tr.querySelector('.ops-rev-code');
    const mealSel = tr.querySelector('.ops-rev-meal');
    const noteInp = tr.querySelector('.ops-rev-note');
    const punchCell = tr.querySelector('.ops-rev-punch');
    const actionCell = tr.querySelector('.ops-rev-action-cell');
    const readOnly = Boolean(dInfo.is_confirmed && !isSuperAdmin);
    const empObj = empByNik.get(nk) || summaryByNik.get(nk);
    const dispName = empObj?.full_name || empObj?.employee_name || nik;
    tr.classList.toggle('is-dirty-row', Boolean(pendingOv));
    if (codeSel) {
      const selCode = pendingOv ? pendingOv.code : (dInfo.isLewatHari ? 'LEWAT_HARI' : dInfo.code);
      codeSel.innerHTML = codeSelectOptionsHtml(selCode);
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
      actionCell.innerHTML = renderRowStatusHtml(nik, Boolean(dInfo.is_confirmed), workDate);
    }
  };

  const staffTbody = host.querySelector('#ops-staff-tbody');
  staffTbody?.addEventListener('change', async e => {
    const sel = e.target.closest('.ops-rev-date');
    if (sel) {
      syncRowCellsForDate(sel.closest('tr'), sel.dataset.nik, sel.value);
      return;
    }

    const timeInp = e.target.closest('.ops-rev-in, .ops-rev-out');
    if (timeInp) {
      captureRowEditState(timeInp.closest('tr'), { commitTimeFormat: true });
      return;
    }

    const codeSel = e.target.closest('.ops-rev-code');
    if (codeSel) {
      const tr = codeSel.closest('tr');
      const nik = tr?.dataset.staffNik || '';
      const workDate = tr?.querySelector('.ops-rev-date')?.value || '';
      const nk = compactNik(nik);
      const dInfo = dayLookup[nk]?.[workDate] || {};
      const readOnly = Boolean(dInfo.is_confirmed && !isSuperAdmin);
      const outInp = tr?.querySelector('.ops-rev-out');
      const uploadedOut = normalizeTime24Hm(dInfo.uploaded_check_out || '') || String(dInfo.uploaded_check_out || '').slice(0, 5);
      if (outInp) {
        if (codeSel.value === 'LEWAT_HARI') {
          outInp.disabled = readOnly;
          outInp.classList.remove('is-locked-punch');
          outInp.title = 'Jam Keluar Pagi H+1 (Boleh edit manual)';
          const morningOut = await resolveNextDayMorningPunch(nik, workDate);
          if (morningOut) {
            outInp.value = morningOut;
          } else if (!dInfo.isLewatHari && (!outInp.value || outInp.value === uploadedOut)) {
            outInp.value = '';
          }
        } else {
          const outLocked = Boolean(readOnly || uploadedOut);
          outInp.disabled = outLocked;
          outInp.classList.toggle('is-locked-punch', outLocked);
          outInp.title = uploadedOut ? 'Jam Pulang dari Upload Attendance (Terkunci)' : 'Jam Pulang 24 Jam (HH:mm)';
          if (uploadedOut) outInp.value = uploadedOut;
        }
      }
      captureRowEditState(tr);
      return;
    }

    const rowInput = e.target.closest('.ops-rev-meal, .ops-rev-note');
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

  const updateRowSummaryState = ({ nik, workDate, nextCode, checkIn, checkOut, isConfirmed, isLewatHari, mealRow, reasonText }) => {
    const nk = compactNik(nik);
    for (const memoKey of priorityDayMemo.keys()) {
      if (memoKey.startsWith(`${nk}|`)) priorityDayMemo.delete(memoKey);
    }
    const sum = summaryByNik.get(nk);
    if (sum) {
      const dayObj = sum.days.find(d => d.work_date === workDate);
      if (dayObj) {
        dayObj.code = nextCode;
        if (checkIn !== undefined) dayObj.check_in = checkIn;
        if (checkOut !== undefined) dayObj.check_out = checkOut;
        dayObj.is_confirmed = isConfirmed;
        if (typeof isLewatHari === 'boolean') {
          dayObj.isLewatHari = isLewatHari;
          dayObj.isOvernight = isLewatHari;
        }
        dayObj.review_reason = reasonText;
      }
    }
    if (dayLookup[nk]?.[workDate]) {
      dayLookup[nk][workDate].code = nextCode;
      if (checkIn !== undefined) dayLookup[nk][workDate].check_in = checkIn;
      if (checkOut !== undefined) dayLookup[nk][workDate].check_out = checkOut;
      dayLookup[nk][workDate].is_confirmed = isConfirmed;
      if (typeof isLewatHari === 'boolean') {
        dayLookup[nk][workDate].isLewatHari = isLewatHari;
      }
      dayLookup[nk][workDate].mealMode = mealRow ? (mealRow.eligible ? 'allow' : 'deny') : 'auto';
      dayLookup[nk][workDate].mealReason = mealRow?.reason || reasonText;
    }
    if (mealRow) {
      mealOvMap.set(`${nk}|${workDate}`, mealRow);
    } else {
      mealOvMap.delete(`${nk}|${workDate}`);
    }
    invalidateStaffReportAndMealCaches();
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
        const msg = formatAppError(error);
        void recordWorkspaceActivity(ctx, {
          module: 'staff',
          action: 'unsave_attendance_review',
          status: 'failed',
          target_type: 'staff_attendance_reviews',
          target_id: `${nik}|${workDate}`,
          summary: `Gagal membuka kunci absensi ${nik} (${workDate})`,
          error_message: msg
        });
        showInlineBanner(host, `Gagal membatalkan simpan absensi: ${msg}`, 'error');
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
      syncRowCellsForDate(tr, nik, workDate);
    }
    void recordWorkspaceActivity(ctx, {
      module: 'staff',
      action: 'unsave_attendance_review',
      status: 'success',
      target_type: 'staff_attendance_reviews',
      target_id: `${nik}|${workDate}`,
      summary: `Membuka kembali kunci absensi ${dispName} (${formatDmyDash(workDate)})`
    });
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
      const isLewatHariEntry = entry.code === 'LEWAT_HARI';
      const lockedIn = normalizeTime24Hm(dInfo.uploaded_check_in || '') || String(dInfo.uploaded_check_in || '').slice(0, 5);
      const lockedOut = normalizeTime24Hm(dInfo.uploaded_check_out || '') || String(dInfo.uploaded_check_out || '').slice(0, 5);
      const effInRaw = lockedIn || entry.rawIn;
      const effOutRaw = isLewatHariEntry ? entry.rawOut : (lockedOut || entry.rawOut);
      const normIn = effInRaw ? normalizeTime24Hm(effInRaw) : '';
      const normOut = effOutRaw ? normalizeTime24Hm(effOutRaw) : '';
      if ((effInRaw && !normIn) || (effOutRaw && !normOut)) {
        invalidNames.push(`${dispName} (${formatDmyDash(entry.workDate)} — format jam 24j HH:mm)`);
        continue;
      }
      const manualIn = normIn ? `${normIn}:00` : '';
      const manualOut = normOut ? `${normOut}:00` : '';
      let finalCode = '';
      if (isLewatHariEntry) {
        if (!manualOut) {
          invalidNames.push(`${dispName} (${formatDmyDash(entry.workDate)} — isi jam keluar H+1)`);
          continue;
        }
        finalCode = manualIn
          ? (inferCodeFromTimes(entry.nik, entry.workDate, manualIn, manualOut, { isOvernight: true }) || 'H')
          : 'H';
      } else {
        finalCode = normalizeStaffAttendanceCode(entry.code || '');
        if (!STAFF_ATTENDANCE_CODE_ORDER.includes(finalCode) && manualIn && manualOut) {
          finalCode = inferCodeFromTimes(entry.nik, entry.workDate, manualIn, manualOut) || 'H';
        }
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

      const cleanNote = String(entry.note || '').trim();
      const baseReason = cleanNote || `Penyesuaian HR (${finalCode})`;
      const revReason = isLewatHariEntry
        ? (isLewatHariReason(baseReason) ? baseReason : `${LEWAT_HARI_TAG} ${baseReason}`)
        : baseReason.replace(/\[LEWAT_HARI\]\s*/gi, '').trim();

      const rev = {
        id: `rev-${compactNik(entry.nik)}-${entry.workDate}`,
        period_key: getStaffPayrollPeriodKeyForDate(entry.workDate, state.settings),
        employee_no: entry.nik,
        work_date: entry.workDate,
        final_code: finalCode,
        check_in_time: manualIn || '',
        check_out_time: manualOut || '',
        reason: revReason,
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
            reason: cleanNote || (entry.mealMode === 'allow' ? 'Adjust Manual: Dapat' : 'Adjust Manual: Tidak Dapat'),
            updated_at: new Date().toISOString()
          };
      if (mealRow) mealRowsToSave.push(mealRow);
      else mealRowsToDelete.push({ employee_no: entry.nik, work_date: entry.workDate });

      normalizedEntries.push({ entry, rev, mealRow, manualIn, manualOut, finalCode, isLewatHariEntry });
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
          const msg = formatAppError(error);
          void recordWorkspaceActivity(ctx, {
            module: 'staff',
            action: 'save_attendance_reviews',
            status: 'failed',
            target_type: 'staff_attendance_reviews',
            summary: `Gagal menyimpan ${reviewsToSave.length} penyesuaian absensi staff`,
            error_message: msg
          });
          showInlineBanner(host, `Gagal menyimpan penyesuaian massal: ${msg}`, 'error');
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
          const msg = formatAppError(error);
          void recordWorkspaceActivity(ctx, {
            module: 'staff',
            action: 'save_attendance_reviews',
            status: 'failed',
            target_type: 'staff_meal_overrides',
            summary: `Absensi tersimpan (${reviewsToSave.length}), namun gagal menyimpan penyesuaian uang makan`,
            error_message: msg
          });
          showInlineBanner(host, `Absensi tersimpan, namun sebagian uang makan gagal disimpan: ${msg}`, 'error');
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
      const { entry, rev, mealRow, manualIn, manualOut, finalCode, isLewatHariEntry } = item;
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
        isLewatHari: Boolean(isLewatHariEntry),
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

    const rowByCompactNik = new Map();
    staffTbody?.querySelectorAll('tr[data-staff-nik]').forEach(tr => {
      rowByCompactNik.set(compactNik(tr.dataset.staffNik || ''), tr);
    });
    const activeSt = host.dataset.staffStatus || 'PENDING';
    const touchedNiks = new Set();
    let needFullRepaint = !staffTbody;
    for (const item of normalizedEntries) {
      const { entry, finalCode } = item;
      const nk = compactNik(entry.nik);
      touchedNiks.add(nk);
      const tr = rowByCompactNik.get(nk);
      if (!tr) continue;
      const dateSel = tr.querySelector('.ops-rev-date');
      const opt = dateSel?.querySelector(`option[value="${entry.workDate}"]`);
      if (opt) {
        const baseMeta = opt.textContent.split('·')[0].trim();
        opt.textContent = `${baseMeta} · ${finalCode} ✓`;
      }
      const sum = summaryByNik.get(nk);
      if (activeSt === 'PENDING') {
        const stillAttention = sum ? sum.days.some(d => isDateInRange(d) && isStaffDayAttention(d)) : false;
        if (!stillAttention) {
          tr.remove();
          rowByCompactNik.delete(nk);
          continue;
        }
        if (dateSel && dateSel.value === entry.workDate && sum) {
          const nextPick = pickEmployeePriorityDay(sum, 'PENDING');
          if (nextPick?.defaultDay?.work_date) {
            dateSel.value = nextPick.defaultDay.work_date;
          }
        }
      }
      if (dateSel) {
        syncRowCellsForDate(tr, entry.nik, dateSel.value);
      }
    }

    if (!needFullRepaint && staffTbody && !staffTbody.querySelector('tr[data-staff-nik]') && touchedNiks.size) {
      const staffSizeRaw = host.dataset.staffPageSize || 'all';
      if (staffSizeRaw !== 'all') {
        needFullRepaint = true;
      } else {
        staffTbody.innerHTML = '<tr><td colspan="8" class="empty">Tidak ada data karyawan sesuai filter saat ini.</td></tr>';
      }
    }

    if (needFullRepaint) {
      paintStaffRowsOnly();
    } else {
      updateKpiCards();
      syncBulkSaveButton();
    }
    void recordWorkspaceActivity(ctx, {
      module: 'staff',
      action: 'save_attendance_reviews',
      status: 'success',
      target_type: 'staff_attendance_reviews',
      summary: `Menyimpan ${reviewsToSave.length} penyesuaian absensi staff`,
      details: { savedCount: reviewsToSave.length, mealOverridesCount: mealRowsToSave.length, pcLeaveChangesCount: pcLeaveChanges.length }
    });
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
    const seedSettings = getCachedOpsSettings();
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
    const summaryColsMeta = resolveStaffReportSummaryColumns(state.settings);
    const summaryCols = summaryColsMeta.columns;

    const absWin = getStaffPayrollPeriodWindow(periodKey, state.settings);
    const mealWin = getWeeklyMealPeriodWindow(mealAnchor, state.settings);
    const [repYearNum, repMonthNum] = periodKey.split('-').map(n => Number(n));
    const isHistoricalMonthlyMode = Boolean(
      activeCard === 'absensi' &&
      Number.isFinite(repYearNum) &&
      Number.isFinite(repMonthNum) &&
      ((repYearNum < 2026) || (repYearNum === 2026 && repMonthNum >= 1 && repMonthNum <= 11))
    );

    const loadHistoricalMonthlyAbsensi = async () => {
      const memoKey = `HIST|${periodKey}|${entityFilter}|${query}`;
      if (absReportMemo.has(memoKey)) return absReportMemo.get(memoKey);

      const allRecaps = await loadMonthlyAttendanceRecaps(ctx, { year: repYearNum });
      const empByNik = new Map(
        getAllKnownEmployees(ctx).map(e => [compactNik(e?.employee_no || ''), e])
      );
      const monthRecaps = allRecaps
        .filter(r => Number(r.month) === repMonthNum)
        .map(r => {
          const emp = empByNik.get(compactNik(r.norm_nik || r.employee_no || '')) || null;
          return {
            ...r,
            employee_name: emp?.full_name || r.employee_name || r.employee_no,
            department: emp?.department || r.department || '-',
            company_entity: emp?.company_entity || r.company_entity || 'MITRA'
          };
        })
        .filter(r => {
          if (entityFilter && entityFilter !== 'ALL' && r.company_entity !== entityFilter) return false;
          if (query) {
            return (
              String(r.employee_name || '').toLowerCase().includes(query) ||
              String(r.employee_no || '').toLowerCase().includes(query) ||
              String(r.department || '').toLowerCase().includes(query)
            );
          }
          return true;
        })
        .sort((a, b) => String(a.employee_name || '').localeCompare(String(b.employee_name || ''), 'id'));

      const recapCodes = ['S', 'I', 'A', 'T', 'PA', 'CT', 'PC', 'L', 'DS'];
      const totals = {
        S: monthRecaps.reduce((s, r) => s + Number(r.s_days || 0), 0),
        I: monthRecaps.reduce((s, r) => s + Number(r.i_days || 0), 0),
        A: monthRecaps.reduce((s, r) => s + Number(r.a_days || 0), 0),
        T: monthRecaps.reduce((s, r) => s + Number(r.t_days || 0), 0),
        PA: monthRecaps.reduce((s, r) => s + Number(r.pa_days || 0), 0),
        CT: monthRecaps.reduce((s, r) => s + Number(r.ct_days || 0), 0),
        PC: monthRecaps.reduce((s, r) => s + Number(r.pc_days || 0), 0),
        L: monthRecaps.reduce((s, r) => s + Number(r.l_days || 0), 0),
        DS: monthRecaps.reduce((s, r) => s + Number(r.ds_days || 0), 0)
      };
      const summaryTotals = { H: 0, POT: 0, TOTAL: 0 };
      monthRecaps.forEach(r => {
        const sm = computeStaffReportSummaryMetrics(r, state.settings);
        summaryTotals.H = Math.round((summaryTotals.H + sm.H) * 100) / 100;
        summaryTotals.POT = Math.round((summaryTotals.POT + sm.POT) * 100) / 100;
        summaryTotals.TOTAL = Math.round((summaryTotals.TOTAL + sm.TOTAL) * 100) / 100;
      });

      const val = {
        isHistoricalMonthly: true,
        monthLabel: `${PA_MONTH_NAMES_DISPLAY[repMonthNum - 1] || repMonthNum} ${repYearNum}`,
        recapCodes,
        monthlyRows: monthRecaps,
        monthlyTotals: totals,
        summaryTotals,
        computed: null,
        absTotals: totals
      };
      absReportMemo.set(memoKey, val);
      return val;
    };

    const loadBackendAbsensi = async () => {
      if (isHistoricalMonthlyMode) {
        return loadHistoricalMonthlyAbsensi();
      }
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
        const summaryTotalsVal = { H: 0, POT: 0, TOTAL: 0 };
        filteredSummaries.forEach(r => {
          const sm = computeStaffReportSummaryMetrics(r.counts, state.settings);
          summaryTotalsVal.H = Math.round((summaryTotalsVal.H + sm.H) * 100) / 100;
          summaryTotalsVal.POT = Math.round((summaryTotalsVal.POT + sm.POT) * 100) / 100;
          summaryTotalsVal.TOTAL = Math.round((summaryTotalsVal.TOTAL + sm.TOTAL) * 100) / 100;
        });
        const val = { computed: computedVal, absTotals: absTotalsVal, summaryTotals: summaryTotalsVal };
        absReportMemo.set(memoKey, val);
        return val;
      }

      if (!ctx.isDemoMode && !isOpsDomainLoaded('attendance')) {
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
      const summaryTotalsFallback = { H: 0, POT: 0, TOTAL: 0 };
      computedFallback.summaries.forEach(r => {
        const sm = computeStaffReportSummaryMetrics(r.counts, state.settings);
        summaryTotalsFallback.H = Math.round((summaryTotalsFallback.H + sm.H) * 100) / 100;
        summaryTotalsFallback.POT = Math.round((summaryTotalsFallback.POT + sm.POT) * 100) / 100;
        summaryTotalsFallback.TOTAL = Math.round((summaryTotalsFallback.TOTAL + sm.TOTAL) * 100) / 100;
      });
      const val = { computed: computedFallback, absTotals: absTotalsFallback, summaryTotals: summaryTotalsFallback };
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
          const calHolidayDates = (state.calendarDays || [])
            .filter(c => c?.cal_date && (c.day_type === 'HOLIDAY' || c.day_type === 'CUTI_BERSAMA'))
            .map(c => c.cal_date);
          fullMeal = hydrateStaffMealRpcPayload({
            ...mealData,
            window: {
              ...mealWin,
              ...(mealData.window || {}),
              holidayDates: [...new Set([
                ...(Array.isArray(mealData.window?.holidayDates) ? mealData.window.holidayDates : []),
                ...calHolidayDates
              ])]
            }
          }, state.settings);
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

      if (!ctx.isDemoMode && !isOpsDomainLoaded('attendance')) {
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

    const calHolidayDates = new Set(
      (state.calendarDays || [])
        .filter(c => c?.cal_date && (c.day_type === 'HOLIDAY' || c.day_type === 'CUTI_BERSAMA'))
        .map(c => c.cal_date)
    );

    const resolveAbsHolidayAndOffCols = absData => {
      const holSet = new Set([
        ...calHolidayDates,
        ...(Array.isArray(absData?.window?.holidayDates) ? absData.window.holidayDates : [])
      ]);
      const metas = absData?.window?.dayMeta || [];
      const rows = absData?.summaries || [];
      const offColDates = new Set();
      metas.forEach((m, di) => {
        if (!m?.dateStr) return;
        if (m.isHoliday) holSet.add(m.dateStr);
        if (m.isSunday || m.isOffDay || holSet.has(m.dateStr)) {
          offColDates.add(m.dateStr);
          return;
        }
        if (rows.length > 0) {
          let offCount = 0;
          for (const row of rows) {
            const d = row.days?.[di];
            if (d && (d.isHoliday || d.isSunday || d.isOffDay || String(d.code || '').trim().toUpperCase() === 'OFF')) {
              offCount++;
            }
          }
          if (offCount >= Math.max(1, Math.ceil(rows.length * 0.8))) {
            offColDates.add(m.dateStr);
          }
        }
      });
      return { holSet, offColDates };
    };

    const absColMeta = computed ? resolveAbsHolidayAndOffCols(computed) : { holSet: calHolidayDates, offColDates: new Set() };

    const buildAbsRowHtml = (r, forPrint = false, colMeta = absColMeta) => {
      const nameTd = forPrint ? 'l' : 'stf-sticky-name l';
      const nikTd = forPrint ? '' : 'stf-sticky-nik nowrap';
      const sunCls = forPrint ? 'stf-print-sun' : 'stf-col-sun';
      const days = r.days || [];
      let dayCells = '';
      for (let i = 0; i < days.length; i++) {
        const d = days[i];
        const disp = d.code === 'PERLU_PEMERIKSAAN_HR' ? '' : (d.code || '');
        const isYellowDay = Boolean(
          d.isSunday ||
          d.isHoliday ||
          d.isOffDay ||
          colMeta.holSet.has(d.work_date) ||
          colMeta.offColDates.has(d.work_date) ||
          disp === 'OFF'
        );
        const bgCls = isYellowDay ? sunCls : '';
        const codeCls = STAFF_CODE_CLASS_MAP[disp] || 'stf-code-muted';
        dayCells += `<td class="${bgCls} ${codeCls}" title="${esc(formatDmyFast(d.work_date))} · ${esc(disp || 'Belum diisi')}">${esc(disp || '-')}</td>`;
      }
      let totCells = '';
      for (let j = 0; j < totalCols.length; j++) {
        totCells += `<td class="num stf-tot-td">${r.counts[totalCols[j]] || 0}</td>`;
      }
      if (summaryCols.length) {
        const sm = computeStaffReportSummaryMetrics(r.counts, state.settings);
        for (let k = 0; k < summaryCols.length; k++) {
          const sc = summaryCols[k];
          const val = formatReportMetricNumber(sm[sc.key]);
          totCells += `<td class="num stf-tot-td stf-summary-end-td">${sc.key === 'TOTAL' ? `<b>${val}</b>` : val}</td>`;
        }
      }
      return `<tr><td class="${nameTd}"><b>${esc(r.employee_name)}</b></td><td class="${nikTd}"><code>${esc(r.employee_no)}</code></td>${dayCells}${totCells}</tr>`;
    };

    const buildAbsensiTableHtml = ({ forPrint = false } = {}) => {
      const absData = computed || getComputedAbsensi().computed;
      const totalsData = computed ? absTotals : getComputedAbsensi().absTotals;
      const sumTotals = absCtx?.summaryTotals || getComputedAbsensi().summaryTotals || { H: 0, POT: 0, TOTAL: 0 };
      const colMeta = resolveAbsHolidayAndOffCols(absData);
      const cls = forPrint ? 'stf-print-table' : 'stf-matrix-table';
      const sunCls = forPrint ? 'stf-print-sun' : 'stf-col-sun';
      const totalSpanCount = 2 + absData.window.dayMeta.length + totalCols.length + summaryCols.length;
      const emptyAbsHtml = `<tr><td colspan="${totalSpanCount}" class="empty">Tidak ada data staff.</td></tr>`;
      return `
        <table class="${cls}" data-no-filter="true">
          <thead>
            <tr>
              <th rowspan="2" class="${forPrint ? 'l' : 'stf-sticky-name l'}">Nama</th>
              <th rowspan="2" class="${forPrint ? '' : 'stf-sticky-nik'}">NIK</th>
              <th colspan="${absData.window.dayMeta.length}">Tanggal (${esc(formatDmyDash(absData.window.startDate))} s/d ${esc(formatDmyDash(absData.window.endDate))})</th>
              <th colspan="${totalCols.length}">Total</th>
              ${summaryCols.map(c => `<th rowspan="2" class="num stf-tot-th stf-summary-end-th" title="${c.key === 'POT' ? `L x ${esc(formatReportMetricNumber(summaryColsMeta.multiplier))}` : (c.key === 'TOTAL' ? 'H + POT' : 'Jumlah Hadir')}">${esc(c.label)}</th>`).join('')}
            </tr>
            <tr>
              ${absData.window.dayMeta.map(m => {
                const isSunOrHol = Boolean(
                  m.isSunday ||
                  m.isHoliday ||
                  m.isOffDay ||
                  colMeta.holSet.has(m.dateStr) ||
                  colMeta.offColDates.has(m.dateStr)
                );
                return `<th title="${esc(formatDmyDash(m.dateStr))} (${m.dayShort})" class="${isSunOrHol ? sunCls : ''}">${m.dayNum}</th>`;
              }).join('')}
              ${totalCols.map(c => `<th class="stf-tot-th">${esc(c)}</th>`).join('')}
            </tr>
          </thead>
          ${forPrint
            ? `<tbody>${absData.summaries.length ? absData.summaries.map(r => buildAbsRowHtml(r, true, colMeta)).join('') : emptyAbsHtml}</tbody>`
            : '<tbody id="ops-srep-abs-tbody"></tbody>'}
          ${absData.summaries.length ? `
            <tfoot>
              <tr>
                <th colspan="2" class="l">TOTAL</th>
                <th colspan="${absData.window.dayMeta.length}"></th>
                ${totalCols.map(c => `<th class="num">${totalsData[c] || 0}</th>`).join('')}
                ${summaryCols.map(c => `<th class="num stf-summary-end-td">${esc(formatReportMetricNumber(sumTotals[c.key] || 0))}</th>`).join('')}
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

    const resolveMealOffColumns = mData => {
      const holSet = new Set([
        ...calHolidayDates,
        ...(Array.isArray(mData?.window?.holidayDates) ? mData.window.holidayDates : [])
      ]);
      const metas = mData?.window?.dayMeta || [];
      const allRows = mData?.rows || [];
      const offColDates = new Set();
      metas.forEach((m, di) => {
        if (!m?.dateStr) return;
        if (m.isHoliday) holSet.add(m.dateStr);
        if (m.isSunday || m.isOffDay || holSet.has(m.dateStr)) {
          offColDates.add(m.dateStr);
          return;
        }
        if (allRows.length > 0) {
          let offCount = 0;
          for (const row of allRows) {
            const d = row.days?.[di];
            if (d && (d.isOffDay || d.isSunday || d.isHoliday || String(d.attCode || '').trim().toUpperCase() === 'OFF')) {
              offCount++;
            }
          }
          if (offCount >= Math.max(1, Math.ceil(allRows.length * 0.8))) {
            offColDates.add(m.dateStr);
          }
        }
      });
      return { holSet, offColDates };
    };

    const buildMealRowHtml = (r, displayNo, mealColMeta = { holSet: calHolidayDates, offColDates: new Set() }) => {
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
          const isOffCell = Boolean(
            d.isOffDay ||
            d.isSunday ||
            d.isHoliday ||
            mealColMeta.holSet.has(d.work_date) ||
            mealColMeta.offColDates.has(d.work_date) ||
            String(d.attCode || '').trim().toUpperCase() === 'OFF'
          );
          const bgCls = isOffCell ? 'stf-col-sun' : '';
          if (isOffCell) {
            return `<td class="${bgCls} stf-meal-no" title="Libur"><div class="stf-meal-day-cell"><span>OFF</span></div></td>`;
          }
          const badgeText = formatStaffMealCellBadge(d, state.settings);
          const tapHint = d.check_in || d.check_out
            ? `<small>${esc((d.check_in || '--:--').slice(0, 5))}${d.check_out ? `–${esc(d.check_out.slice(0, 5))}` : ''}</small>`
            : '';
          const mainText = `<span>${esc(badgeText)}</span>${tapHint}`;
          const titleTip = `${d.reason || badgeText}${d.ekstraMealAmount > 0 ? ` | Ekstra Meal OT (${d.overtimeHours}j): ${fmtIdr(d.ekstraMealAmount)}` : ''}`;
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
      const mealColMeta = resolveMealOffColumns(mData);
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
      const tbodyHtml = `<tbody>${rows.length ? rows.map((r, idx) => buildMealRowHtml(r, startNumber + idx, mealColMeta)).join('') : `<tr><td colspan="${7 + mData.window.dayMeta.length}" class="empty">Tidak ada data staff.</td></tr>`}</tbody>`;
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
              ${mData.window.dayMeta.map(m => {
                const isSunOrHol = Boolean(
                  m.isSunday ||
                  m.isHoliday ||
                  m.isOffDay ||
                  mealColMeta.holSet.has(m.dateStr) ||
                  mealColMeta.offColDates.has(m.dateStr)
                );
                return `
                <th class="${isSunOrHol ? 'stf-col-sun' : ''}">
                  ${esc(m.dayShort)}<br><small>${String(m.dayNum).padStart(2, '0')}/${String(m.monthNum).padStart(2, '0')}</small>
                </th>
              `;
              }).join('')}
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
          ${buildStaffMealDeptPrintBlockHtml(deptObj, mCtx.mealRep.window.dayMeta, { showDeptHeader: false, settings: state.settings })}
          ${renderTwoSignatoriesHtml(stfSig, loc, formatDmyDash(mCtx.mealRep.window.endDate))}
        </div>
      `;
    };

    const isHistoricalView = Boolean(absCtx?.isHistoricalMonthly);
    const buildHistoricalAbsensiTableHtml = ({ forPrint = false } = {}) => {
      const hCtx = absCtx || {};
      const rows = hCtx.monthlyRows || [];
      const totals = hCtx.monthlyTotals || {};
      const sumTotals = hCtx.summaryTotals || { H: 0, POT: 0, TOTAL: 0 };
      const cls = forPrint ? 'stf-print-table' : 'stf-matrix-table';
      const emptyMsg = rows.length
        ? ''
        : `<tr><td colspan="${14 + summaryCols.length}" class="empty">Belum ada data rekap absensi untuk bulan ${esc(hCtx.monthLabel || periodKey)}.</td></tr>`;
      return `
        <table class="${cls}" data-no-filter="true">
          <thead>
            <tr>
              <th>No</th>
              <th class="l">Nama</th>
              <th>NIK</th>
              <th class="l">Departemen</th>
              <th class="num stf-tot-th">S</th>
              <th class="num stf-tot-th">I</th>
              <th class="num stf-tot-th">A</th>
              <th class="num stf-tot-th">T</th>
              <th class="num stf-tot-th">PA</th>
              <th class="num stf-tot-th">CT</th>
              <th class="num stf-tot-th">PC</th>
              <th class="num stf-tot-th">L</th>
              <th class="num stf-tot-th">DS</th>
              <th class="l">Keterangan</th>
              ${summaryCols.map(c => `<th class="num stf-tot-th stf-summary-end-th" title="${c.key === 'POT' ? `L x ${esc(formatReportMetricNumber(summaryColsMeta.multiplier))}` : (c.key === 'TOTAL' ? 'H + POT' : 'Jumlah Hadir')}">${esc(c.label)}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${rows.length ? rows.map((r, idx) => {
              const sm = computeStaffReportSummaryMetrics(r, state.settings);
              return `
              <tr>
                <td>${idx + 1}</td>
                <td class="l"><b>${esc(r.employee_name)}</b></td>
                <td class="nowrap"><code>${esc(r.employee_no)}</code></td>
                <td class="l">${esc(r.department || '-')}</td>
                <td class="num stf-tot-td">${r.s_days || 0}</td>
                <td class="num stf-tot-td">${r.i_days || 0}</td>
                <td class="num stf-tot-td">${r.a_days || 0}</td>
                <td class="num stf-tot-td">${r.t_days || 0}</td>
                <td class="num stf-tot-td">${r.pa_days || 0}</td>
                <td class="num stf-tot-td">${r.ct_days || 0}</td>
                <td class="num stf-tot-td">${r.pc_days || 0}</td>
                <td class="num stf-tot-td">${r.l_days || 0}</td>
                <td class="num stf-tot-td">${r.ds_days || 0}</td>
                <td class="l">${esc(r.keterangan || '-')}</td>
                ${summaryCols.map(c => `<td class="num stf-tot-td stf-summary-end-td">${c.key === 'TOTAL' ? `<b>${esc(formatReportMetricNumber(sm[c.key]))}</b>` : esc(formatReportMetricNumber(sm[c.key]))}</td>`).join('')}
              </tr>`;
            }).join('') : emptyMsg}
          </tbody>
          ${rows.length ? `
            <tfoot>
              <tr>
                <th colspan="4" class="l">TOTAL (${rows.length} karyawan)</th>
                <th class="num">${totals.S || 0}</th>
                <th class="num">${totals.I || 0}</th>
                <th class="num">${totals.A || 0}</th>
                <th class="num">${totals.T || 0}</th>
                <th class="num">${totals.PA || 0}</th>
                <th class="num">${totals.CT || 0}</th>
                <th class="num">${totals.PC || 0}</th>
                <th class="num">${totals.L || 0}</th>
                <th class="num">${totals.DS || 0}</th>
                <th></th>
                ${summaryCols.map(c => `<th class="num stf-summary-end-td">${esc(formatReportMetricNumber(sumTotals[c.key] || 0))}</th>`).join('')}
              </tr>
            </tfoot>
          ` : ''}
        </table>
      `;
    };

    currentReportCtx = {
      activeCard,
      periodKey,
      isHistoricalMonthly: isHistoricalView,
      historicalMonthLabel: absCtx?.monthLabel || periodKey,
      monthlyRows: absCtx?.monthlyRows || [],
      totalCols,
      summaryCols,
      computed,
      mealRep,
      groupedMeal,
      visibleMealDepts,
      getComputedAbsensi,
      getComputedMeal,
      buildAbsensiTableHtml,
      buildHistoricalAbsensiTableHtml,
      buildMealPrintSheetHtml
    };

    host.querySelectorAll('[data-staff-card]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.staffCard === activeCard);
    });
    const absMeta = host.querySelector('#ops-srep-meta-abs');
    if (absMeta) {
      absMeta.textContent = isHistoricalView
        ? `Rekap Bulanan HRMS · ${absCtx?.monthLabel || periodKey}`
        : `Periode ${formatDmyDash(absWin.startDate)} s/d ${formatDmyDash(absWin.endDate)}`;
    }
    const mealMeta = host.querySelector('#ops-srep-meta-meal');
    if (mealMeta) {
      mealMeta.textContent = mealWin.label;
    }

    const hrmsCfgGate = normalizeHrmsConnectorConfig(state.hrmsConfig || readStoredDemoHrmsConfig() || {});
    const canPostAtt = canUserPostToHrms(ctx.profile, hrmsCfgGate);
    const printSlot = host.querySelector('#ops-srep-print-slot');
    if (printSlot) {
      printSlot.innerHTML = activeCard === 'absensi'
        ? `${!isHistoricalView && canPostAtt ? '<button type="button" class="btn btn-secondary" id="ops-srep-post-hrms">Post ke HRMS</button>' : ''}<button type="button" class="btn btn-secondary" id="ops-srep-print">Cetak / PDF</button>`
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
      resultsHost.innerHTML = activeCard === 'absensi' ? (isHistoricalView ? `
        <div class="card ops-card">
          <div class="drv-upah-toolbar">
            <div>
              <h3>1. Rekap Absensi Staff — ${esc(absCtx?.monthLabel || periodKey)}</h3>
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
            ${buildHistoricalAbsensiTableHtml({ forPrint: false })}
          </div>
        </div>
      ` : `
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
      `) : `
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

      if (activeCard === 'absensi' && !isHistoricalView) {
        renderChunkedRows(
          resultsHost.querySelector('#ops-srep-abs-tbody'),
          computed.summaries,
          r => buildAbsRowHtml(r, false),
          {
            initialCount: 20,
            chunkSize: 25,
            emptyHtml: `<tr><td colspan="${2 + computed.window.dayMeta.length + totalCols.length + summaryCols.length}" class="empty">Tidak ada data staff.</td></tr>`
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
    const { activeCard, periodKey, isHistoricalMonthly, historicalMonthLabel, monthlyRows, totalCols, summaryCols = [], computed, mealRep, groupedMeal } = currentReportCtx;
    if (activeCard === 'absensi') {
      if (isHistoricalMonthly) {
        const aoa = [
          ['No', 'Nama', 'NIK', 'Departemen', 'S', 'I', 'A', 'T', 'PA', 'CT', 'PC', 'L', 'DS', 'Keterangan', ...summaryCols.map(c => c.label)],
          ...(monthlyRows || []).map((r, i) => {
            const sm = computeStaffReportSummaryMetrics(r, state.settings);
            return [
              i + 1,
              r.employee_name,
              r.employee_no,
              r.department || '-',
              r.s_days || 0,
              r.i_days || 0,
              r.a_days || 0,
              r.t_days || 0,
              r.pa_days || 0,
              r.ct_days || 0,
              r.pc_days || 0,
              r.l_days || 0,
              r.ds_days || 0,
              r.keterangan || '',
              ...summaryCols.map(c => sm[c.key] ?? 0)
            ];
          })
        ];
        await exportSheetXlsx(`Rekap_Absensi_HRMS_${historicalMonthLabel.replace(/\s+/g, '_')}.xlsx`, 'Rekap HRMS', aoa);
        return;
      }
      const aoa = [
        ['Nama', 'NIK', ...computed.window.dayMeta.map(m => `${String(m.dayNum).padStart(2, '0')}/${String(m.monthNum).padStart(2, '0')}`), ...totalCols, ...summaryCols.map(c => c.label)],
        ...computed.summaries.map(r => {
          const sm = computeStaffReportSummaryMetrics(r.counts, state.settings);
          return [
            r.employee_name,
            r.employee_no,
            ...r.days.map(d => (d.code === 'PERLU_PEMERIKSAAN_HR' ? '' : (d.code || ''))),
            ...totalCols.map(c => r.counts[c] || 0),
            ...summaryCols.map(c => sm[c.key] ?? 0)
          ];
        })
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
    const {
      periodKey,
      isHistoricalMonthly,
      historicalMonthLabel,
      computed,
      mealRep,
      visibleMealDepts,
      buildAbsensiTableHtml,
      buildHistoricalAbsensiTableHtml,
      buildMealPrintSheetHtml
    } = currentReportCtx;
    const postHrmsBtn = event.target.closest('#ops-srep-post-hrms');
    if (postHrmsBtn) {
      if (postHrmsBtn.disabled) return;
      const rawCfg = (typeof ctx.getHrmsConfig === 'function' ? await Promise.resolve(ctx.getHrmsConfig()).catch(() => null) : null)
        || state.hrmsConfig
        || readStoredDemoHrmsConfig()
        || {};
      const cfg = normalizeHrmsConnectorConfig(rawCfg);
      if (!canUserPostToHrms(ctx.profile, cfg)) {
        showInlineBanner(host, 'Mode Post ke HRMS hanya aktif untuk Root Admin atau admin yang diizinkan di System Settings.', 'error');
        return;
      }
      if (!hasCompleteHrmsConnectorConfig(cfg)) {
        showInlineBanner(host, 'Lengkapi URL, Email, dan Password HRMS pada System & Settings -> Integrasi HRMS terlebih dahulu.', 'warn');
        return;
      }
      const recap = buildHrmsAttendanceRecapPostPayload(computed, periodKey);
      if (!recap.count) {
        showInlineBanner(host, 'Belum ada data rekap absensi staff pada periode ini untuk dikirim ke HRMS.', 'warn');
        return;
      }
      const { openConfirmDialog } = await import('../admin-modals.js?v=20261124-hrga-workspace-22');
      const confirmed = await openConfirmDialog({
        title: 'Post Rekap Absensi ke HRMS (Cloud Relay)',
        message: `Kirim rekap absensi ${recap.bulan} ${recap.tahun} (${recap.count} karyawan staff) ke HRMS melalui Cloud Relay?`,
        confirmLabel: 'Post ke HRMS'
      });
      if (!confirmed) return;

      postHrmsBtn.disabled = true;
      const origLabel = postHrmsBtn.textContent;
      postHrmsBtn.textContent = 'Mengirim ke HRMS…';
      try {
        const res = await callHrmsCloudRelayEndpoint({
          proxyPath: 'api/hrms/post-attendance',
          action: 'post_attendance',
          webAppUrl: cfg.webAppUrl,
          payload: {
            action: 'hrms_sync_post_attendance',
            email: cfg.email,
            password: cfg.password,
            submittedBy: ctx.profile?.employeeNik || ctx.profile?.username || 'ADMIN',
            bulan: recap.bulan,
            tahun: recap.tahun,
            periodKey: recap.periodKey,
            rows: recap.rows,
            entries: recap.entries
          },
          supabaseClient: ctx?.supabase || null,
          supabaseUrl: SUPABASE_URL,
          supabaseAnonKey: SUPABASE_PUBLISHABLE_KEY,
          isSupabaseConfigured,
          baseHref: new URL('../../../', import.meta.url).href
        });
        const summary = `Post Rekap Absensi ${recap.bulan} ${recap.tahun} (${res?.appliedCount ?? recap.count} karyawan) ke HRMS berhasil.`;
        void recordWorkspaceActivity(ctx, {
          module: 'hrms',
          action: 'post_attendance',
          status: 'success',
          target_type: 'staff_attendance_report',
          target_id: recap.periodKey,
          summary,
          details: { bulan: recap.bulan, tahun: recap.tahun, sentCount: recap.count, mode: res?.mode || 'cloud_relay' }
        });
        showInlineBanner(host, summary, 'ok');
      } catch (err) {
        const msg = formatAppError(err, 'Gagal mengirim Rekap Absensi ke HRMS.');
        void recordWorkspaceActivity(ctx, {
          module: 'hrms',
          action: 'post_attendance',
          status: 'failed',
          target_type: 'staff_attendance_report',
          target_id: recap.periodKey,
          summary: `Gagal post Rekap Absensi ${recap.bulan} ${recap.tahun} ke HRMS`,
          error_message: msg
        });
        showInlineBanner(host, msg, 'error');
      } finally {
        postHrmsBtn.disabled = false;
        postHrmsBtn.textContent = origLabel;
      }
      return;
    }
    if (event.target.closest('#ops-srep-print')) {
      const { openDomPrintPreview, renderTwoSignatoriesHtml } = await loadDriverReportsModule();
      const stfSig = state.settings.driver.signatories.staffReport || state.settings.driver.signatories.summary;
      const loc = state.settings.driver.reportLocationLabel || 'PASURUAN';
      if (isHistoricalMonthly) {
        const sheetHtml = `
          <div class="stf-pdf-sheet pkwt-print-sheet">
            <div class="drv-pdf-header">
              <div>PT. MITRA BINAMANDIRI MAKMUR</div>
              <div>REKAP ABSENSI BULANAN STAFF (HRMS)</div>
              <div class="drv-pdf-header-line"><span class="drv-pdf-header-lbl">PERIODE</span>: ${esc(historicalMonthLabel)}</div>
            </div>
            ${buildHistoricalAbsensiTableHtml({ forPrint: true })}
            <div class="stf-print-legend">${legendHtml}</div>
            ${renderTwoSignatoriesHtml(stfSig, loc, historicalMonthLabel)}
          </div>
        `;
        openDomPrintPreview({
          title: `Rekap Absensi Staff HRMS — ${historicalMonthLabel}`,
          pagesHtml: sheetHtml,
          landscape: true
        });
        return;
      }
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
