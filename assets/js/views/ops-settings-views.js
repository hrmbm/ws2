// Operations System Settings & Uploaded Attendance Purge View
import {
  compactNik,
  addMinutesToScheduleCutoff,
  buildDefaultReholzSurabayaMealExceptions
} from '../attendance-logic.js?v=20261124-hrga-workspace-22';
import {
  normalizeCompanyEntity,
  formatCompanyEntityName,
  getLocalTodayIso,
  isEmployeeActive,
  formatDmyDash,
  verifyPinRevealPassword,
  isRootAdminAccount,
  normalizeLoginIdentifier,
  normalizeUserMenuPermissions,
  normalizeUserPaScopes,
  getStoredViewsForUser,
  getStoredPaScopeForUser,
  STANDARD_DEFAULT_MENU_VIEWS,
  resolvePaScopeForProfile
} from '../workspace-logic.js?v=20261124-hrga-workspace-22';
import {
  filterEmployeesForPaScope,
  toProperCaseName,
  normalizePaEvaluatorMappings
} from '../pa-logic.js?v=20261124-hrga-workspace-22';
import {
  DEFAULT_CANONICAL_SLOCS,
  normalizeOpsSettings
} from '../ops-settings-logic.js?v=20261124-hrga-workspace-22';
import {
  formatAppError,
  savePortalSettingsBatch,
  enhanceSearchableSelect
} from '../common.js?v=20261124-hrga-workspace-22';
import {
  HRMS_CONNECTOR_SETTINGS_KEY,
  normalizeHrmsConnectorConfig,
  canUserPostToHrms
} from '../hrms-sync-logic.js?v=20261124-hrga-workspace-22';
import {
  ACTIVITY_MODULE_LABELS,
  fetchWorkspaceActivityLogs,
  formatActivityTimestamp,
  recordWorkspaceActivity
} from '../activity-log.js?v=20261124-hrga-workspace-22';
import {
  OPS_SETTINGS_KEY,
  STATIONERY_DEPTS_KEY,
  DEFAULT_OPS_SETTINGS,
  DEFAULT_WEEKDAY_OVERTIME_TARIFF,
  DEFAULT_HOLIDAY_OVERTIME_TARIFF,
  STAFF_ATTENDANCE_CODE_ORDER,
  DEFAULT_STAFF_CODEBOOK,
  esc,
  writeStoredDemoHrmsConfig,
  buildFallbackStationeryDepts,
  saveStoredDepartments,
  loadOpsState,
  invalidateOpsStateCache,
  invalidateOpsDomain,
  invalidateStaffRpcCaches,
  saveDemoOpsState,
  syncOpsStateCache,
  getAllKnownEmployees,
  showInlineBanner,
  isMissingOpsRpcError,
  safeRpcCall,
  loadPaEvaluatorMappings,
  savePaEvaluatorMappings
} from './ops-core.js?v=20261124-hrga-workspace-22';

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
          <button type="button" class="tab-btn ${activeTab === 'pa' ? 'active' : ''}" data-tab="pa">Portal /PA &amp; Penilai</button>
          <button type="button" class="tab-btn ${activeTab === 'logs' ? 'active' : ''}" data-tab="logs">Log Aktivitas</button>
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
            <label class="ops-field"><span>Mulai Hitung Ekstra Meal Sen–Jum</span><input id="set-att-em-wd-start" type="time" class="input" value="${esc(s.attendance.ekstraMealWeekdayStartTime || '17:00')}"></label>
            <label class="ops-field"><span>Mulai Hitung Ekstra Meal Sabtu</span><input id="set-att-em-sat-start" type="time" class="input" value="${esc(s.attendance.ekstraMealSaturdayStartTime || '15:00')}"></label>
            <label class="ops-field"><span>Ekstra Meal OT 2 Jam Ke-1 (Rp)</span><input id="set-att-em-1" type="number" class="input" value="${s.attendance.ekstraMealFirst2hAmount ?? 6000}"></label>
            <label class="ops-field"><span>Ekstra Meal OT 2 Jam Ke-2 (Rp)</span><input id="set-att-em-2" type="number" class="input" value="${s.attendance.ekstraMealSecond2hAmount ?? 6000}"></label>
            <label class="ops-field"><span>Ekstra Meal OT 2 Jam Ke-3 (Rp)</span><input id="set-att-em-3" type="number" class="input" value="${s.attendance.ekstraMealThird2hAmount ?? 8000}"></label>
            <label class="ops-field"><span>Ekstra Meal OT 2 Jam Ke-4+ (Rp)</span><input id="set-att-em-4" type="number" class="input" value="${s.attendance.ekstraMealNext2hAmount ?? 10000}"></label>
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
            <label class="ops-field"><span>Pengali POT Report Staff (L &times; N)</span><input id="set-att-pot-mult" type="number" step="0.05" min="0" max="5" class="input" value="${s.attendance.reportPotMultiplier ?? 0.5}"></label>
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
            <label class="ops-check"><input id="set-att-rep-inc-h" type="checkbox" ${s.attendance.includeHInReportTotals ? 'checked' : ''}> <span>Tampilkan kolom H pada grup kode Report Absensi</span></label>
            <label class="ops-check"><input id="set-att-rep-sum-h" type="checkbox" ${s.attendance.reportSummaryShowH !== false ? 'checked' : ''}> <span>Tampilkan kolom akhir H pada Report Absensi</span></label>
            <label class="ops-check"><input id="set-att-rep-sum-pot" type="checkbox" ${s.attendance.reportSummaryShowPot !== false ? 'checked' : ''}> <span>Tampilkan kolom akhir POT pada Report Absensi</span></label>
            <label class="ops-check"><input id="set-att-rep-sum-total" type="checkbox" ${s.attendance.reportSummaryShowTotal !== false ? 'checked' : ''}> <span>Tampilkan kolom akhir Total (H + POT)</span></label>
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

        <div class="ops-subbox" style="margin-top:16px">
          <div class="ops-head" style="margin-bottom:8px">
            <div>
              <h4>Hak Akses Mode Post ke HRMS (Cloud Relay)</h4>
            </div>
            ${!isRootAdminAccount(ctx.profile || {}) ? '<span class="pill">Dikelola Root Admin</span>' : ''}
          </div>
          <div class="ops-form-grid">
            <label class="ops-field">
              <span>Kebijakan Akses Post Data Matang (Directory, Rekap Absensi, Annual Leave)</span>
              <select id="set-hrms-post-mode" class="input" ${!isRootAdminAccount(ctx.profile || {}) ? 'disabled' : ''}>
                <option value="root_admin_only" ${hrmsCfg.postAccessMode !== 'selected_users' ? 'selected' : ''}>Hanya Root Admin (Default)</option>
                <option value="selected_users" ${hrmsCfg.postAccessMode === 'selected_users' ? 'selected' : ''}>Root Admin + Admin Terpilih</option>
              </select>
            </label>
            <div class="ops-field">
              <span>Status Akses Akun Anda</span>
              <div style="padding:8px 0">
                ${canUserPostToHrms(ctx.profile, hrmsCfg)
                  ? '<span class="pill green">Diizinkan Post ke HRMS</span>'
                  : '<span class="pill muted">Pull Saja (Belum Diizinkan Post)</span>'}
              </div>
            </div>
          </div>
          <div id="set-hrms-post-users-wrap" class="${hrmsCfg.postAccessMode === 'selected_users' ? '' : 'hidden'}" style="margin-top:10px">
            <div id="set-hrms-post-users-list" class="ops-form-grid"></div>
          </div>
        </div>
      </div>

      <!-- TAB 7: PORTAL /PA & PENILAI -->
      <div class="card ops-card ${activeTab === 'pa' ? '' : 'hidden'}" data-panel="pa">
        <div class="ops-head">
          <div>
            <h3>Konfigurasi Penilai Portal /PA</h3>
          </div>
          <div class="ops-actions">
            ${isRootAdminAccount(ctx.profile || {})
              ? '<button type="button" class="btn btn-primary" id="ops-pa-scope-save">Simpan Konfigurasi /PA</button>'
              : '<span class="pill">Dikelola Root Admin</span>'}
          </div>
        </div>

        <div class="ops-form-grid" style="margin-top:12px">
          <label class="ops-field">
            <span>Pilih Akun Penilai (Atasan)</span>
            <select id="ops-pa-user-select" class="input">
              <option value="">Memuat daftar user…</option>
            </select>
          </label>
          <div class="ops-field">
            <span>Cakupan Karyawan Aktif</span>
            <div id="ops-pa-matched-summary" style="padding:8px 0;font-weight:600">—</div>
          </div>
        </div>

        <div id="ops-pa-editor" class="ops-subbox" style="margin-top:12px">
          <div style="display:flex;flex-wrap:wrap;gap:18px;margin-bottom:12px">
            <label class="ops-check" style="margin:0">
              <input type="checkbox" id="ops-pa-cfg-enabled">
              <span>Aktifkan Portal /PA</span>
            </label>
            <label class="ops-check" style="margin:0">
              <input type="checkbox" id="ops-pa-cfg-only">
              <span>Hanya Portal /PA</span>
            </label>
            <label class="ops-check" style="margin:0">
              <input type="checkbox" id="ops-pa-cfg-all-depts">
              <span>Semua Departemen</span>
            </label>
          </div>

          <div class="ops-subbox" style="background:var(--surface,#fff);margin-bottom:12px">
            <div class="ops-head" style="margin-bottom:8px">
              <h4>Akses Multi-Departemen</h4>
              <div class="ops-actions">
                <button type="button" class="btn btn-sm btn-secondary" id="ops-pa-dept-all">Pilih Semua</button>
                <button type="button" class="btn btn-sm btn-secondary" id="ops-pa-dept-clear">Kosongkan</button>
              </div>
            </div>
            <div id="ops-pa-depts-grid" class="ops-pa-depts-grid"></div>
          </div>

          <div class="ops-subbox" style="background:var(--surface,#fff)">
            <div class="ops-head" style="margin-bottom:8px">
              <h4>Karyawan Khusus (Lintas Departemen)</h4>
            </div>
            <div class="ops-pa-emp-picker-row">
              <select id="ops-pa-emp-pick" class="input">
                ${empOptions('')}
              </select>
              <button type="button" class="btn btn-secondary" id="ops-pa-emp-add">+ Tambah</button>
            </div>
            <div id="ops-pa-emp-chips" class="ops-pa-emp-chips"></div>
          </div>
        </div>

        <div class="table-wrap" style="margin-top:14px">
          <table data-no-filter="true">
            <thead>
              <tr>
                <th>NIK</th>
                <th>Nama Penilai</th>
                <th>Mode</th>
                <th>Departemen</th>
                <th>Karyawan Khusus</th>
                <th class="num">Total Ternilai</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody id="ops-pa-summary-tbody">
              <tr><td colspan="7" class="empty">Memuat daftar penilai…</td></tr>
            </tbody>
          </table>
        </div>

        <div class="ops-subbox" style="margin-top:16px">
          <div class="ops-head" style="margin-bottom:8px">
            <div>
              <h4>Pemetaan Penilai I &amp; Penilai II (Laporan PA &amp; Excel)</h4>
            </div>
            <div class="ops-actions">
              <button type="button" class="btn btn-primary btn-sm" id="ops-pa-map-save">Simpan Pemetaan Penilai</button>
            </div>
          </div>
          <datalist id="ops-pa-person-datalist">
            ${employees.map(e => `<option value="${esc(toProperCaseName(e.full_name || ''))}"></option>`).join('')}
          </datalist>
          <div class="table-wrap">
            <table data-no-filter="true">
              <thead>
                <tr>
                  <th>Departemen</th>
                  <th>Penilai I (Atasan Langsung)</th>
                  <th>Penilai II (1 Tingkat Diatas)</th>
                </tr>
              </thead>
              <tbody id="ops-pa-dept-map-tbody">
                <tr><td colspan="3" class="empty">Memuat pemetaan departemen…</td></tr>
              </tbody>
            </table>
          </div>
          <div class="ops-head" style="margin-top:14px;margin-bottom:8px">
            <h4>Pengecualian Penilai Per Karyawan</h4>
            <button type="button" class="btn btn-sm btn-secondary" id="ops-pa-emp-map-add">+ Tambah Karyawan</button>
          </div>
          <div class="table-wrap">
            <table data-no-filter="true">
              <thead>
                <tr>
                  <th>Karyawan</th>
                  <th>Penilai I (Atasan Langsung)</th>
                  <th>Penilai II (1 Tingkat Diatas)</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody id="ops-pa-emp-map-tbody"></tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- TAB 8: LOG AKTIVITAS -->
      <div class="card ops-card ${activeTab === 'logs' ? '' : 'hidden'}" data-panel="logs">
        <div class="ops-head">
          <div>
            <h3>Log Aktivitas Workspace</h3>
          </div>
          <div class="ops-actions">
            <button type="button" class="btn btn-secondary btn-sm" id="ops-logs-refresh">Muat Ulang</button>
          </div>
        </div>
        <div class="ops-form-grid" style="margin-top:12px">
          <label class="ops-field">
            <span>Status</span>
            <select id="ops-logs-status" class="input">
              <option value="all">Semua Status</option>
              <option value="success">Berhasil</option>
              <option value="failed">Gagal</option>
            </select>
          </label>
          <label class="ops-field">
            <span>Modul</span>
            <select id="ops-logs-module" class="input">
              <option value="all">Semua Modul</option>
              ${Object.entries(ACTIVITY_MODULE_LABELS).map(([k, lbl]) => `<option value="${esc(k)}">${esc(lbl)}</option>`).join('')}
            </select>
          </label>
          <label class="ops-field">
            <span>Cari Pengguna / Ringkasan / Error</span>
            <input id="ops-logs-search" type="search" class="input" placeholder="Ketik NIK, nama, aksi, atau pesan error…">
          </label>
          <label class="ops-field">
            <span>Baris per Halaman</span>
            <select id="ops-logs-limit" class="input">
              <option value="25">25 baris</option>
              <option value="50" selected>50 baris</option>
              <option value="100">100 baris</option>
            </select>
          </label>
        </div>
        <div class="table-wrap" style="margin-top:12px">
          <table data-no-filter="true">
            <thead>
              <tr>
                <th>Waktu</th>
                <th>Pengguna</th>
                <th>Modul</th>
                <th>Aktivitas</th>
                <th>Status</th>
                <th>Ringkasan &amp; Detail</th>
              </tr>
            </thead>
            <tbody id="ops-logs-tbody">
              <tr><td colspan="6" class="empty">Memuat log aktivitas…</td></tr>
            </tbody>
          </table>
        </div>
        <div id="ops-logs-pager" class="ops-head" style="margin-top:10px">
          <span id="ops-logs-summary" class="muted"></span>
          <div class="ops-actions">
            <button type="button" class="btn btn-sm btn-secondary" id="ops-logs-prev" disabled>&lt; Prev</button>
            <button type="button" class="btn btn-sm btn-secondary" id="ops-logs-next" disabled>Next &gt;</button>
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
    const { openPinRevealPrompt } = await import('../admin-modals.js?v=20261124-hrga-workspace-22');
    openPinRevealPrompt({
      label: 'HRMS Password',
      onUnlocked: () => {
        hrmsPassInput.type = 'text';
        hrmsEyeBtn.setAttribute('aria-pressed', 'true');
      }
    });
  });

  const isCallerRoot = isRootAdminAccount(ctx.profile || {});
  const postModeSel = host.querySelector('#set-hrms-post-mode');
  const postUsersWrap = host.querySelector('#set-hrms-post-users-wrap');
  const postUsersList = host.querySelector('#set-hrms-post-users-list');
  const allowedNikSet = new Set((hrmsCfg.postAllowedNiks || []).map(x => normalizeLoginIdentifier(x)));

  const loadPostUsersList = async () => {
    if (!postUsersList) return;
    let users = [];
    if (typeof ctx.getPortalUsers === 'function') {
      try {
        users = await ctx.getPortalUsers();
      } catch {
        users = [];
      }
    } else if (!ctx.isDemoMode && typeof ctx.supabase?.rpc === 'function') {
      const res = await safeRpcCall(ctx.supabase, 'list_portal_users');
      users = Array.isArray(res?.data) ? res.data : [];
    }
    const nonRootUsers = (Array.isArray(users) ? users : []).filter(u => !isRootAdminAccount(u));
    if (!nonRootUsers.length) {
      postUsersList.innerHTML = '<div class="muted" style="grid-column:1/-1">Belum ada admin non-root terdaftar. Root Admin selalu memiliki akses Post ke HRMS.</div>';
      return;
    }
    postUsersList.innerHTML = nonRootUsers.map(u => {
      const nikVal = String(u.employee_nik || u.username || '').trim();
      const normNik = normalizeLoginIdentifier(nikVal);
      const checked = allowedNikSet.has(normNik) || allowedNikSet.has(normalizeLoginIdentifier(u.username || ''));
      return `
        <label class="ops-check" style="margin:0">
          <input type="checkbox" class="set-hrms-post-user-cb" value="${esc(nikVal)}" ${checked ? 'checked' : ''} ${!isCallerRoot ? 'disabled' : ''}>
          <span><b>${esc(nikVal)}</b> — ${esc(u.display_name || '-')} <small class="muted">(${esc(u.role || 'Admin')})</small></span>
        </label>
      `;
    }).join('');
  };

  postModeSel?.addEventListener('change', () => {
    const showList = postModeSel.value === 'selected_users';
    postUsersWrap?.classList.toggle('hidden', !showList);
    if (showList && !postUsersList?.dataset.loaded) {
      postUsersList.dataset.loaded = '1';
      void loadPostUsersList();
    }
  });
  if (hrmsCfg.postAccessMode === 'selected_users') {
    if (postUsersList) postUsersList.dataset.loaded = '1';
    void loadPostUsersList();
  }

  const collectHrmsConfigFromForm = () => {
    let postAccessMode = hrmsCfg.postAccessMode || 'root_admin_only';
    let postAllowedNiks = Array.isArray(hrmsCfg.postAllowedNiks) ? [...hrmsCfg.postAllowedNiks] : [];
    if (isCallerRoot && postModeSel) {
      postAccessMode = postModeSel.value === 'selected_users' ? 'selected_users' : 'root_admin_only';
      if (postUsersList?.dataset.loaded === '1') {
        postAllowedNiks = [...host.querySelectorAll('.set-hrms-post-user-cb:checked')]
          .map(cb => cb.value)
          .filter(Boolean);
      }
    }
    return normalizeHrmsConnectorConfig({
      webAppUrl: hrmsUrlInput?.value || '',
      email: hrmsEmailInput?.value || '',
      password: hrmsPassInput?.value ?? '',
      postAccessMode,
      postAllowedNiks,
      updatedAt: new Date().toISOString()
    });
  };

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
        syncOpsStateCache(state, ctx);
      }
      ctx.onHrmsConfigUpdated?.(nextHrms);
      void recordWorkspaceActivity(ctx, {
        module: 'hrms',
        action: 'save_hrms_connector',
        status: 'success',
        target_type: 'portal_settings',
        target_id: HRMS_CONNECTOR_SETTINGS_KEY,
        summary: `Menyimpan konektor HRMS (Mode Post: ${nextHrms.postAccessMode === 'selected_users' ? `Admin Terpilih (${nextHrms.postAllowedNiks.length})` : 'Root Admin Only'})`,
        details: { postAccessMode: nextHrms.postAccessMode, allowedCount: nextHrms.postAllowedNiks.length, hasUrl: Boolean(nextHrms.webAppUrl) }
      });
      showInlineBanner(host, 'Kredensial & izin Mode Post HRMS tersimpan.', 'ok');
    } catch (err) {
      const msg = formatAppError(err, 'Gagal menyimpan kredensial HRMS.');
      void recordWorkspaceActivity(ctx, {
        module: 'hrms',
        action: 'save_hrms_connector',
        status: 'failed',
        summary: 'Gagal menyimpan kredensial HRMS',
        error_message: msg
      });
      showInlineBanner(host, msg, 'error');
    } finally {
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = 'Simpan Kredensial HRMS'; }
    }
  });

  const paUserSel = host.querySelector('#ops-pa-user-select');
  const paMatchedEl = host.querySelector('#ops-pa-matched-summary');
  const paEnabledInp = host.querySelector('#ops-pa-cfg-enabled');
  const paOnlyInp = host.querySelector('#ops-pa-cfg-only');
  const paAllDeptsInp = host.querySelector('#ops-pa-cfg-all-depts');
  const paDeptsGrid = host.querySelector('#ops-pa-depts-grid');
  const paEmpPickSel = host.querySelector('#ops-pa-emp-pick');
  const paEmpAddBtn = host.querySelector('#ops-pa-emp-add');
  const paEmpChipsEl = host.querySelector('#ops-pa-emp-chips');
  const paSummaryTbody = host.querySelector('#ops-pa-summary-tbody');
  const paSaveBtn = host.querySelector('#ops-pa-scope-save');
  const paDeptMapTbody = host.querySelector('#ops-pa-dept-map-tbody');
  const paEmpMapTbody = host.querySelector('#ops-pa-emp-map-tbody');
  const paEmpMapAddBtn = host.querySelector('#ops-pa-emp-map-add');
  const paMapSaveBtn = host.querySelector('#ops-pa-map-save');

  let paPortalUsers = [];
  let draftPaScopes = {};
  let draftMenuPerms = {};
  let draftEvaluatorMappings = { byDept: {}, byEmployeeNik: {} };
  let selectedPaUserKey = String(host.dataset.opsPaUserKey || '').trim();
  let paConfigLoaded = false;
  let paConfigDirty = false;
  let paMapLoaded = false;
  let paMapDirty = false;

  const activeNonAdminEmps = employees.filter(e => !/ADMIN/i.test(String(e.employee_no || '')));
  const empByCompactNik = new Map(activeNonAdminEmps.map(e => [compactNik(e.employee_no || ''), e]));

  const getUserScopeKey = u => normalizeLoginIdentifier(u?.employee_nik || u?.username || '');

  const buildAllPaDepts = () => {
    const set = new Set(DEFAULT_CANONICAL_SLOCS.map(d => String(d).trim().toUpperCase()));
    for (const e of activeNonAdminEmps) {
      const d = String(e.department || '').trim().replace(/\s+/g, ' ').toUpperCase();
      if (d && d !== '-' && d !== '—') set.add(d);
    }
    for (const sc of Object.values(draftPaScopes || {})) {
      for (const d of (sc?.departments || [])) {
        const clean = String(d || '').trim().replace(/\s+/g, ' ').toUpperCase();
        if (clean && clean !== '*') set.add(clean);
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'id'));
  };

  const getCurrentUserPaScopeDraft = user => {
    if (!user) return { enabled: false, paOnly: false, allDepartments: false, departments: [], employeeNiks: [] };
    const stored = getStoredPaScopeForUser(user, draftPaScopes);
    const storedViews = getStoredViewsForUser(user, draftMenuPerms);
    const effectiveViews = Array.isArray(storedViews) && storedViews.length ? storedViews : STANDARD_DEFAULT_MENU_VIEWS;
    if (stored) {
      return {
        enabled: stored.enabled !== false,
        paOnly: Boolean(stored.paOnly),
        allDepartments: Boolean(stored.allDepartments),
        departments: [...(stored.departments || [])],
        employeeNiks: [...(stored.employeeNiks || [])]
      };
    }
    return {
      enabled: effectiveViews.includes('paPortal') || effectiveViews.includes('performanceAppraisal'),
      paOnly: false,
      allDepartments: effectiveViews.includes('performanceAppraisal'),
      departments: [],
      employeeNiks: []
    };
  };

  const setDraftScopeForUser = (user, nextScope) => {
    if (!user) return;
    const empKey = normalizeLoginIdentifier(user.employee_nik || '');
    const userKey = normalizeLoginIdentifier(user.username || '');
    const cleanScope = {
      enabled: Boolean(nextScope.enabled),
      allDepartments: Boolean(nextScope.allDepartments),
      paOnly: Boolean(nextScope.enabled && nextScope.paOnly),
      departments: nextScope.allDepartments ? [] : [...(nextScope.departments || [])],
      employeeNiks: nextScope.allDepartments ? [] : [...(nextScope.employeeNiks || [])]
    };
    if (empKey) draftPaScopes[empKey] = cleanScope;
    if (userKey) draftPaScopes[userKey] = cleanScope;

    const existingViews = getStoredViewsForUser(user, draftMenuPerms);
    let nextViews = Array.isArray(existingViews) && existingViews.length
      ? [...existingViews]
      : [...STANDARD_DEFAULT_MENU_VIEWS];
    if (cleanScope.enabled) {
      if (cleanScope.paOnly) {
        nextViews = ['paPortal'];
      } else if (!nextViews.includes('paPortal')) {
        nextViews.push('paPortal');
      }
    } else {
      nextViews = nextViews.filter(v => v !== 'paPortal');
      if (!nextViews.length) nextViews = ['dashboard'];
    }
    if (empKey) draftMenuPerms[empKey] = nextViews;
    if (userKey) draftMenuPerms[userKey] = nextViews;
    paConfigDirty = true;
  };

  const paintPaSummaryTable = () => {
    if (!paSummaryTbody) return;
    if (!paPortalUsers.length) {
      paSummaryTbody.innerHTML = '<tr><td colspan="7" class="empty">Belum ada akun non-root di User Management.</td></tr>';
      return;
    }
    paSummaryTbody.innerHTML = paPortalUsers.map(u => {
      const uKey = getUserScopeKey(u);
      const resolved = resolvePaScopeForProfile({ ...u, isRootAdmin: false }, draftMenuPerms, draftPaScopes);
      const matchedCount = resolved.allowed ? filterEmployeesForPaScope(activeNonAdminEmps, resolved).length : 0;
      const modeLabel = !resolved.allowed
        ? '<span class="pill muted">Nonaktif</span>'
        : (resolved.paOnly ? '<span class="pill green">Khusus /PA</span>' : '<span class="pill">Workspace + /PA</span>');
      const deptLabel = !resolved.allowed
        ? '—'
        : (resolved.allDepartments
            ? 'Semua Departemen'
            : (resolved.departments.length ? resolved.departments.join(', ') : '—'));
      const empCount = Array.isArray(resolved.employeeNiks) ? resolved.employeeNiks.length : 0;
      const empLabel = empCount
        ? resolved.employeeNiks.map(nk => empByCompactNik.get(nk)?.full_name || nk).join(', ')
        : '—';
      const isActive = uKey === selectedPaUserKey;
      return `
        <tr class="${isActive ? 'stf-row-selected' : ''}">
          <td><code>${esc(u.employee_nik || u.username)}</code></td>
          <td><b>${esc(u.display_name || '-')}</b></td>
          <td>${modeLabel}</td>
          <td>${esc(deptLabel)}</td>
          <td>${esc(empLabel)}</td>
          <td class="num"><b>${matchedCount}</b></td>
          <td><button type="button" class="btn btn-sm btn-secondary ops-pa-pick-row" data-pa-user="${esc(uKey)}">${isActive ? 'Dipilih' : 'Atur'}</button></td>
        </tr>
      `;
    }).join('');
  };

  const paintPaEditorForSelected = () => {
    const user = paPortalUsers.find(u => getUserScopeKey(u) === selectedPaUserKey) || paPortalUsers[0] || null;
    if (!user) {
      if (paMatchedEl) paMatchedEl.textContent = 'Belum ada akun user non-root.';
      if (paDeptsGrid) paDeptsGrid.innerHTML = '';
      if (paEmpChipsEl) paEmpChipsEl.innerHTML = '';
      paintPaSummaryTable();
      return;
    }
    selectedPaUserKey = getUserScopeKey(user);
    host.dataset.opsPaUserKey = selectedPaUserKey;
    if (paUserSel && paUserSel.value !== selectedPaUserKey) {
      paUserSel.value = selectedPaUserKey;
      paUserSel._searchable?.sync?.();
    }

    const sc = getCurrentUserPaScopeDraft(user);
    const canEditPa = isCallerRoot;
    if (paEnabledInp) { paEnabledInp.checked = sc.enabled; paEnabledInp.disabled = !canEditPa; }
    if (paOnlyInp) { paOnlyInp.checked = sc.paOnly; paOnlyInp.disabled = !canEditPa || !sc.enabled; }
    if (paAllDeptsInp) { paAllDeptsInp.checked = sc.allDepartments; paAllDeptsInp.disabled = !canEditPa || !sc.enabled; }

    const allDepts = buildAllPaDepts();
    const selDeptSet = new Set(sc.departments || []);
    if (paDeptsGrid) {
      paDeptsGrid.innerHTML = allDepts.map(d => `
        <label class="ops-check" style="margin:0">
          <input type="checkbox" class="ops-pa-dept-cb" value="${esc(d)}" ${selDeptSet.has(d) ? 'checked' : ''} ${(!canEditPa || !sc.enabled || sc.allDepartments) ? 'disabled' : ''}>
          <span>${esc(d)}</span>
        </label>
      `).join('');
    }

    const specNiks = Array.isArray(sc.employeeNiks) ? sc.employeeNiks : [];
    if (paEmpPickSel) paEmpPickSel.disabled = !canEditPa || !sc.enabled || sc.allDepartments;
    if (paEmpAddBtn) paEmpAddBtn.disabled = !canEditPa || !sc.enabled || sc.allDepartments;
    if (paEmpChipsEl) {
      paEmpChipsEl.innerHTML = specNiks.length
        ? specNiks.map(nk => {
            const emp = empByCompactNik.get(nk);
            const lbl = emp ? `${emp.full_name} (${emp.employee_no} · ${emp.department || '-'})` : nk;
            return `
              <span class="ops-pa-emp-chip">
                <span>${esc(lbl)}</span>
                ${canEditPa && sc.enabled && !sc.allDepartments ? `<button type="button" class="ops-pa-chip-del" data-pa-del-nik="${esc(nk)}" aria-label="Hapus">×</button>` : ''}
              </span>
            `;
          }).join('')
        : '<span class="muted">Belum ada karyawan khusus dipilih.</span>';
    }

    const resolvedPreview = resolvePaScopeForProfile({ ...user, isRootAdmin: false }, draftMenuPerms, draftPaScopes);
    const matchedCount = resolvedPreview.allowed ? filterEmployeesForPaScope(activeNonAdminEmps, resolvedPreview).length : 0;
    if (paMatchedEl) {
      paMatchedEl.textContent = resolvedPreview.allowed
        ? `${matchedCount} karyawan aktif`
        : 'Portal /PA nonaktif untuk akun ini';
    }
    paintPaSummaryTable();
  };

  const initPaConfigPanel = async () => {
    try {
      let users = [];
      if (typeof ctx.getPortalUsers === 'function') {
        users = await ctx.getPortalUsers().catch(() => []);
      } else if (!ctx.isDemoMode && typeof ctx.supabase?.rpc === 'function') {
        const res = await safeRpcCall(ctx.supabase, 'list_portal_users');
        users = Array.isArray(res?.data) ? res.data : [];
      }
      paPortalUsers = (Array.isArray(users) ? users : []).filter(u => !isRootAdminAccount(u));

      if (typeof ctx.getUserPaScopes === 'function') {
        draftPaScopes = structuredClone(normalizeUserPaScopes(await Promise.resolve(ctx.getUserPaScopes()).catch(() => ({}))));
      } else if (ctx.isDemoMode || !ctx.supabase) {
        try { draftPaScopes = normalizeUserPaScopes(JSON.parse(localStorage.getItem('hrga_demo_user_pa_scopes_v1') || '{}')); } catch { draftPaScopes = {}; }
      } else {
        const { data } = await ctx.supabase.from('portal_settings').select('value').eq('key', 'user_pa_scopes_v1').maybeSingle();
        draftPaScopes = normalizeUserPaScopes(data?.value || {});
      }

      if (typeof ctx.getUserMenuPermissions === 'function') {
        draftMenuPerms = structuredClone(normalizeUserMenuPermissions(await Promise.resolve(ctx.getUserMenuPermissions()).catch(() => ({}))));
      } else if (ctx.isDemoMode || !ctx.supabase) {
        try { draftMenuPerms = normalizeUserMenuPermissions(JSON.parse(localStorage.getItem('hrga_demo_user_menu_perms_v1') || '{}')); } catch { draftMenuPerms = {}; }
      } else {
        const { data } = await ctx.supabase.from('portal_settings').select('value').eq('key', 'user_menu_permissions_v1').maybeSingle();
        draftMenuPerms = normalizeUserMenuPermissions(data?.value || {});
      }

      const loadedMap = await loadPaEvaluatorMappings(ctx);
      draftEvaluatorMappings = {
        byDept: { ...(loadedMap?.byDept || {}) },
        byEmployeeNik: { ...(loadedMap?.byEmployeeNik || {}) }
      };
      paMapLoaded = true;
      paintPaMappingsUi();

      if (paUserSel) {
        paUserSel.innerHTML = paPortalUsers.length
          ? paPortalUsers.map(u => {
              const k = getUserScopeKey(u);
              return `<option value="${esc(k)}">${esc(u.display_name || '-')} (${esc(u.employee_nik || u.username)})</option>`;
            }).join('')
          : '<option value="">Belum ada user non-root</option>';
        if (!selectedPaUserKey || !paPortalUsers.some(u => getUserScopeKey(u) === selectedPaUserKey)) {
          selectedPaUserKey = paPortalUsers[0] ? getUserScopeKey(paPortalUsers[0]) : '';
        }
        paUserSel.value = selectedPaUserKey;
        enhanceSearchableSelect(paUserSel, { placeholder: 'Pilih akun penilai…' });
      }
      enhanceSearchableSelect(paEmpPickSel, { placeholder: 'Cari karyawan lintas departemen…' });
      paConfigLoaded = true;
      paintPaEditorForSelected();
    } catch {
      if (paMatchedEl) paMatchedEl.textContent = 'Gagal memuat daftar user.';
    }
  };

  const paintPaMappingsUi = () => {
    const allDepts = buildAllPaDepts();
    if (paDeptMapTbody) {
      paDeptMapTbody.innerHTML = allDepts.length
        ? allDepts.map(dept => {
            const entry = draftEvaluatorMappings.byDept[dept] || {};
            return `
              <tr class="ops-pa-dept-map-row" data-dept="${esc(dept)}">
                <td><strong>${esc(dept)}</strong></td>
                <td><input type="text" list="ops-pa-person-datalist" class="input ops-pa-map-p1" value="${esc(entry.penilai_1 || '')}" placeholder="Kosongkan jika belum dipetakan"></td>
                <td><input type="text" list="ops-pa-person-datalist" class="input ops-pa-map-p2" value="${esc(entry.penilai_2 || '')}" placeholder="Kosongkan jika belum dipetakan"></td>
              </tr>
            `;
          }).join('')
        : '<tr><td colspan="3" class="empty">Belum ada departemen.</td></tr>';
    }
    if (paEmpMapTbody) {
      const empRows = Object.entries(draftEvaluatorMappings.byEmployeeNik || {});
      paEmpMapTbody.innerHTML = empRows.length
        ? empRows.map(([nk, entry]) => `
            <tr class="ops-pa-emp-map-row">
              <td><select class="input ops-pa-emp-map-sel">${empOptions(nk)}</select></td>
              <td><input type="text" list="ops-pa-person-datalist" class="input ops-pa-map-p1" value="${esc(entry?.penilai_1 || '')}" placeholder="Penilai I (Proper Case)"></td>
              <td><input type="text" list="ops-pa-person-datalist" class="input ops-pa-map-p2" value="${esc(entry?.penilai_2 || '')}" placeholder="Penilai II (Proper Case)"></td>
              <td><button type="button" class="btn btn-sm btn-secondary ops-pa-emp-map-del">Hapus</button></td>
            </tr>
          `).join('')
        : '<tr class="ops-pa-emp-map-empty"><td colspan="4" class="empty">Belum ada pengecualian penilai per karyawan.</td></tr>';
      paEmpMapTbody.querySelectorAll('.ops-pa-emp-map-sel').forEach(sel => {
        enhanceSearchableSelect(sel, { placeholder: 'Pilih karyawan…' });
      });
    }
  };

  const collectPaMappingsFromDom = () => {
    const raw = { byDept: {}, byEmployeeNik: {} };
    paDeptMapTbody?.querySelectorAll('.ops-pa-dept-map-row').forEach(tr => {
      const dept = tr.dataset.dept || '';
      const p1 = toProperCaseName(tr.querySelector('.ops-pa-map-p1')?.value || '');
      const p2 = toProperCaseName(tr.querySelector('.ops-pa-map-p2')?.value || '');
      if (dept && (p1 || p2)) {
        raw.byDept[dept] = { penilai_1: p1, penilai_2: p2 };
      }
    });
    paEmpMapTbody?.querySelectorAll('.ops-pa-emp-map-row').forEach(tr => {
      const nk = compactNik(tr.querySelector('.ops-pa-emp-map-sel')?.value || '');
      const p1 = toProperCaseName(tr.querySelector('.ops-pa-map-p1')?.value || '');
      const p2 = toProperCaseName(tr.querySelector('.ops-pa-map-p2')?.value || '');
      if (nk && (p1 || p2)) {
        raw.byEmployeeNik[nk] = { penilai_1: p1, penilai_2: p2 };
      }
    });
    return normalizePaEvaluatorMappings(raw);
  };

  const commitPaMappingsSave = async ({ silentBanner = false } = {}) => {
    if (!paMapLoaded) return;
    const normalized = collectPaMappingsFromDom();
    draftEvaluatorMappings = normalized;
    await savePaEvaluatorMappings(ctx, normalized);
    paMapDirty = false;
    paintPaMappingsUi();
    void recordWorkspaceActivity(ctx, {
      module: 'settings',
      action: 'save_pa_evaluator_mappings',
      status: 'success',
      target_type: 'portal_settings',
      target_id: 'pa_evaluator_mappings_v1',
      summary: `Menyimpan pemetaan Penilai I & II (${Object.keys(normalized.byDept).length} dept, ${Object.keys(normalized.byEmployeeNik).length} karyawan)`
    });
    if (!silentBanner) {
      showInlineBanner(host, 'Pemetaan Penilai I & Penilai II berhasil disimpan.', 'ok');
    }
  };

  const commitPaScopeSave = async ({ silentBanner = false } = {}) => {
    if (!isCallerRoot || !paConfigLoaded) return;
    const cleanScopes = normalizeUserPaScopes(draftPaScopes);
    const cleanPerms = normalizeUserMenuPermissions(draftMenuPerms);
    if (typeof ctx.saveUserPaScopesAndMenuPerms === 'function') {
      await ctx.saveUserPaScopesAndMenuPerms(cleanScopes, cleanPerms);
    } else if (ctx.isDemoMode || !ctx.supabase) {
      try {
        localStorage.setItem('hrga_demo_user_pa_scopes_v1', JSON.stringify(cleanScopes));
        localStorage.setItem('hrga_demo_user_menu_perms_v1', JSON.stringify(cleanPerms));
      } catch {}
    } else {
      const { error } = await savePortalSettingsBatch(ctx.supabase, [
        { key: 'user_pa_scopes_v1', value: cleanScopes },
        { key: 'user_menu_permissions_v1', value: cleanPerms }
      ]);
      if (error) throw error;
    }
    paConfigDirty = false;
    void recordWorkspaceActivity(ctx, {
      module: 'settings',
      action: 'save_pa_scopes',
      status: 'success',
      target_type: 'portal_settings',
      target_id: 'user_pa_scopes_v1',
      summary: `Menyimpan konfigurasi penilai Portal /PA (${Object.keys(cleanScopes).length} kunci)`
    });
    if (!silentBanner) {
      showInlineBanner(host, 'Konfigurasi penilai Portal /PA berhasil disimpan.', 'ok');
    }
  };

  const updateSelectedPaUserScope = mutator => {
    const user = paPortalUsers.find(u => getUserScopeKey(u) === selectedPaUserKey);
    if (!user || !isCallerRoot) return;
    const next = getCurrentUserPaScopeDraft(user);
    mutator(next);
    setDraftScopeForUser(user, next);
    paintPaEditorForSelected();
  };

  paUserSel?.addEventListener('change', () => {
    selectedPaUserKey = paUserSel.value || '';
    paintPaEditorForSelected();
  });
  paEnabledInp?.addEventListener('change', () => {
    updateSelectedPaUserScope(sc => {
      sc.enabled = paEnabledInp.checked;
      if (!sc.enabled) sc.paOnly = false;
    });
  });
  paOnlyInp?.addEventListener('change', () => {
    updateSelectedPaUserScope(sc => {
      sc.paOnly = paOnlyInp.checked;
      if (sc.paOnly) sc.enabled = true;
    });
  });
  paAllDeptsInp?.addEventListener('change', () => {
    updateSelectedPaUserScope(sc => {
      sc.allDepartments = paAllDeptsInp.checked;
      if (sc.allDepartments) sc.enabled = true;
    });
  });
  paDeptsGrid?.addEventListener('change', e => {
    if (!e.target.classList?.contains('ops-pa-dept-cb')) return;
    const checkedDepts = [...paDeptsGrid.querySelectorAll('.ops-pa-dept-cb:checked')].map(cb => cb.value);
    updateSelectedPaUserScope(sc => {
      sc.enabled = true;
      sc.allDepartments = false;
      sc.departments = checkedDepts;
    });
  });
  host.querySelector('#ops-pa-dept-all')?.addEventListener('click', () => {
    updateSelectedPaUserScope(sc => {
      sc.enabled = true;
      sc.allDepartments = false;
      sc.departments = buildAllPaDepts();
    });
  });
  host.querySelector('#ops-pa-dept-clear')?.addEventListener('click', () => {
    updateSelectedPaUserScope(sc => {
      sc.allDepartments = false;
      sc.departments = [];
    });
  });
  paEmpAddBtn?.addEventListener('click', () => {
    const pickedNik = compactNik(paEmpPickSel?.value || '');
    if (!pickedNik) return;
    updateSelectedPaUserScope(sc => {
      sc.enabled = true;
      sc.allDepartments = false;
      if (!sc.employeeNiks.includes(pickedNik)) sc.employeeNiks.push(pickedNik);
    });
    if (paEmpPickSel) {
      paEmpPickSel.value = '';
      paEmpPickSel._searchable?.sync?.();
    }
  });
  paEmpChipsEl?.addEventListener('click', e => {
    const delBtn = e.target.closest('[data-pa-del-nik]');
    if (!delBtn) return;
    const nik = delBtn.dataset.paDelNik;
    updateSelectedPaUserScope(sc => {
      sc.employeeNiks = sc.employeeNiks.filter(x => x !== nik);
    });
  });
  paSummaryTbody?.addEventListener('click', e => {
    const pickBtn = e.target.closest('[data-pa-user]');
    if (!pickBtn) return;
    selectedPaUserKey = pickBtn.dataset.paUser || '';
    paintPaEditorForSelected();
  });
  paDeptMapTbody?.addEventListener('change', e => {
    if (e.target.matches('.ops-pa-map-p1, .ops-pa-map-p2')) {
      e.target.value = toProperCaseName(e.target.value);
      paMapDirty = true;
    }
  });
  paEmpMapTbody?.addEventListener('change', e => {
    if (e.target.matches('.ops-pa-map-p1, .ops-pa-map-p2')) {
      e.target.value = toProperCaseName(e.target.value);
      paMapDirty = true;
    } else if (e.target.matches('.ops-pa-emp-map-sel')) {
      paMapDirty = true;
    }
  });
  paEmpMapAddBtn?.addEventListener('click', () => {
    if (!paEmpMapTbody) return;
    paEmpMapTbody.querySelector('.ops-pa-emp-map-empty')?.remove();
    const tr = document.createElement('tr');
    tr.className = 'ops-pa-emp-map-row';
    tr.innerHTML = `
      <td><select class="input ops-pa-emp-map-sel">${empOptions('')}</select></td>
      <td><input type="text" list="ops-pa-person-datalist" class="input ops-pa-map-p1" value="" placeholder="Penilai I (Proper Case)"></td>
      <td><input type="text" list="ops-pa-person-datalist" class="input ops-pa-map-p2" value="" placeholder="Penilai II (Proper Case)"></td>
      <td><button type="button" class="btn btn-sm btn-secondary ops-pa-emp-map-del">Hapus</button></td>
    `;
    paEmpMapTbody.appendChild(tr);
    enhanceSearchableSelect(tr.querySelector('.ops-pa-emp-map-sel'), { placeholder: 'Pilih karyawan…' });
    paMapDirty = true;
  });
  paEmpMapTbody?.addEventListener('click', e => {
    if (!e.target.classList?.contains('ops-pa-emp-map-del')) return;
    e.target.closest('.ops-pa-emp-map-row')?.remove();
    paMapDirty = true;
  });
  paMapSaveBtn?.addEventListener('click', async () => {
    paMapSaveBtn.disabled = true;
    paMapSaveBtn.textContent = 'Menyimpan…';
    try {
      await commitPaMappingsSave({ silentBanner: false });
    } catch (err) {
      showInlineBanner(host, formatAppError(err, 'Gagal menyimpan pemetaan penilai.'), 'error');
    } finally {
      paMapSaveBtn.disabled = false;
      paMapSaveBtn.textContent = 'Simpan Pemetaan Penilai';
    }
  });

  paSaveBtn?.addEventListener('click', async () => {
    paSaveBtn.disabled = true;
    paSaveBtn.textContent = 'Menyimpan…';
    try {
      await commitPaScopeSave({ silentBanner: false });
      if (paMapLoaded && paMapDirty) {
        await commitPaMappingsSave({ silentBanner: true });
      }
    } catch (err) {
      showInlineBanner(host, formatAppError(err, 'Gagal menyimpan konfigurasi /PA.'), 'error');
    } finally {
      paSaveBtn.disabled = false;
      paSaveBtn.textContent = 'Simpan Konfigurasi /PA';
    }
  });

  const paInitPromise = initPaConfigPanel();
  if (activeTab === 'pa') {
    await paInitPromise;
  }

  let logsOffset = 0;
  let logsTotal = 0;
  let logsSearchTimer = null;
  const loadAndRenderActivityLogs = async () => {
    const tbody = host.querySelector('#ops-logs-tbody');
    const summaryEl = host.querySelector('#ops-logs-summary');
    const prevBtn = host.querySelector('#ops-logs-prev');
    const nextBtn = host.querySelector('#ops-logs-next');
    if (!tbody) return;
    const statusVal = host.querySelector('#ops-logs-status')?.value || 'all';
    const moduleVal = host.querySelector('#ops-logs-module')?.value || 'all';
    const queryVal = host.querySelector('#ops-logs-search')?.value || '';
    const limitVal = Number(host.querySelector('#ops-logs-limit')?.value || 50) || 50;

    tbody.innerHTML = '<tr><td colspan="6" class="empty">Memuat log aktivitas…</td></tr>';
    try {
      const res = await fetchWorkspaceActivityLogs(ctx, {
        limit: limitVal,
        offset: logsOffset,
        module: moduleVal,
        status: statusVal,
        query: queryVal
      });
      const rows = Array.isArray(res?.rows) ? res.rows : [];
      logsTotal = Number(res?.total || 0);
      if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="empty">Belum ada log aktivitas sesuai filter.</td></tr>';
      } else {
        tbody.innerHTML = rows.map(r => {
          const modLbl = ACTIVITY_MODULE_LABELS[r.module] || r.module || 'system';
          const actorName = r.actor_name || r.actor_username || r.actor_nik || 'System';
          const actorNik = r.actor_nik || r.actor_username || '';
          const statusPill = r.status === 'failed'
            ? '<span class="pill danger">Gagal</span>'
            : '<span class="pill green">Berhasil</span>';
          const errHtml = r.error_message ? `<div class="text-danger"><small>${esc(r.error_message)}</small></div>` : '';
          const targetHtml = r.target_id ? ` <small class="muted">(${esc(r.target_id)})</small>` : '';
          return `
            <tr>
              <td class="nowrap"><small>${esc(formatActivityTimestamp(r.created_at))}</small></td>
              <td><b>${esc(actorName)}</b>${actorNik ? `<br><small class="muted"><code>${esc(actorNik)}</code></small>` : ''}</td>
              <td><span class="pill">${esc(modLbl)}</span></td>
              <td><code>${esc(r.action || '-')}</code></td>
              <td>${statusPill}</td>
              <td>${esc(r.summary || '-')}${targetHtml}${errHtml}</td>
            </tr>
          `;
        }).join('');
      }
      const startRow = logsTotal ? logsOffset + 1 : 0;
      const endRow = Math.min(logsTotal, logsOffset + rows.length);
      if (summaryEl) summaryEl.textContent = `Menampilkan ${startRow}–${endRow} dari ${logsTotal} aktivitas`;
      if (prevBtn) prevBtn.disabled = logsOffset <= 0;
      if (nextBtn) nextBtn.disabled = logsOffset + limitVal >= logsTotal;
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="6" class="empty text-danger">${esc(formatAppError(err, 'Gagal memuat log aktivitas.'))}</td></tr>`;
    }
  };

  host.querySelector('#ops-logs-refresh')?.addEventListener('click', () => void loadAndRenderActivityLogs());
  host.querySelector('#ops-logs-status')?.addEventListener('change', () => { logsOffset = 0; void loadAndRenderActivityLogs(); });
  host.querySelector('#ops-logs-module')?.addEventListener('change', () => { logsOffset = 0; void loadAndRenderActivityLogs(); });
  host.querySelector('#ops-logs-limit')?.addEventListener('change', () => { logsOffset = 0; void loadAndRenderActivityLogs(); });
  host.querySelector('#ops-logs-search')?.addEventListener('input', () => {
    logsOffset = 0;
    clearTimeout(logsSearchTimer);
    logsSearchTimer = setTimeout(() => void loadAndRenderActivityLogs(), 220);
  });
  host.querySelector('#ops-logs-prev')?.addEventListener('click', () => {
    const limitVal = Number(host.querySelector('#ops-logs-limit')?.value || 50) || 50;
    logsOffset = Math.max(0, logsOffset - limitVal);
    void loadAndRenderActivityLogs();
  });
  host.querySelector('#ops-logs-next')?.addEventListener('click', () => {
    const limitVal = Number(host.querySelector('#ops-logs-limit')?.value || 50) || 50;
    if (logsOffset + limitVal < logsTotal) {
      logsOffset += limitVal;
      void loadAndRenderActivityLogs();
    }
  });

  if (activeTab === 'logs') {
    void loadAndRenderActivityLogs();
  }

  host.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const nextTab = btn.dataset.tab;
      if (!nextTab) return;
      host.dataset.opsSetTab = nextTab;
      host.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === nextTab));
      host.querySelectorAll('[data-panel]').forEach(panel => panel.classList.toggle('hidden', panel.dataset.panel !== nextTab));
      if (nextTab === 'logs') {
        void loadAndRenderActivityLogs();
      } else if (nextTab === 'pa') {
        void paInitPromise.then(() => paintPaEditorForSelected());
      }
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
      const { error } = await ctx.supabase.from('staff_meal_overrides').upsert(row, { onConflict: 'employee_no,work_date' });
      if (error) {
        const msg = formatAppError(error, 'Gagal menyimpan adjust uang makan.');
        void recordWorkspaceActivity(ctx, { module: 'settings', action: 'save_meal_override', status: 'failed', target_id: nik, summary: `Gagal adjust uang makan ${empName}`, error_message: msg });
        showInlineBanner(host, msg, 'error');
        return;
      }
      syncOpsStateCache(state, ctx);
      invalidateStaffRpcCaches();
    }
    void recordWorkspaceActivity(ctx, {
      module: 'settings',
      action: 'save_meal_override',
      status: 'success',
      target_type: 'staff_meal_overrides',
      target_id: row.id,
      summary: `Adjust uang makan ${empName} (${workDate}): ${eligible ? 'Dapat' : 'Tidak Dapat'}`
    });
    await renderOpsSettingsView(host, ctx);
    showInlineBanner(host, `Adjust uang makan ${empName} (${workDate}) tersimpan.`, 'ok');
  });

  host.querySelectorAll('.meal-ov-del').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      state.staffMealOverrides = (state.staffMealOverrides || []).filter(m => m.id !== id);
      if (ctx.isDemoMode) saveDemoOpsState(state);
      else {
        const { error } = await ctx.supabase.from('staff_meal_overrides').delete().eq('id', id);
        if (error) {
          void recordWorkspaceActivity(ctx, { module: 'settings', action: 'delete_meal_override', status: 'failed', target_id: id, summary: 'Gagal menghapus adjust uang makan', error_message: formatAppError(error) });
          showInlineBanner(host, formatAppError(error, 'Gagal menghapus adjust uang makan.'), 'error');
          return;
        }
        syncOpsStateCache(state, ctx);
        invalidateStaffRpcCaches();
      }
      void recordWorkspaceActivity(ctx, { module: 'settings', action: 'delete_meal_override', status: 'success', target_id: id, summary: `Menghapus adjust uang makan (${id})` });
      renderOpsSettingsView(host, ctx);
    });
  });

  host.querySelector('#ops-set-reset')?.addEventListener('click', async () => {
    state.settings = normalizeOpsSettings(DEFAULT_OPS_SETTINGS);
    if (ctx.isDemoMode) saveDemoOpsState(state);
    else {
      const { error } = await savePortalSettingsBatch(ctx.supabase, [{ key: OPS_SETTINGS_KEY, value: state.settings }]);
      if (error) {
        const msg = formatAppError(error);
        void recordWorkspaceActivity(ctx, { module: 'settings', action: 'reset_ops_settings', status: 'failed', summary: 'Gagal mereset konfigurasi ke default', error_message: msg });
        showInlineBanner(host, `Gagal mereset pengaturan: ${msg}`, 'error');
        return;
      }
      invalidateOpsDomain(['settings']);
      syncOpsStateCache(state, ctx);
    }
    void recordWorkspaceActivity(ctx, { module: 'settings', action: 'reset_ops_settings', status: 'success', summary: 'Mengembalikan seluruh konfigurasi System Settings ke default' });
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
          ekstraMealWeekdayStartTime: host.querySelector('#set-att-em-wd-start')?.value || '17:00',
          ekstraMealSaturdayStartTime: host.querySelector('#set-att-em-sat-start')?.value || '15:00',
          ekstraMealFirst2hAmount: host.querySelector('#set-att-em-1')?.value ?? 6000,
          ekstraMealSecond2hAmount: host.querySelector('#set-att-em-2')?.value ?? 6000,
          ekstraMealThird2hAmount: host.querySelector('#set-att-em-3')?.value ?? 8000,
          ekstraMealNext2hAmount: host.querySelector('#set-att-em-4')?.value ?? 10000,
          mealPeriodStartDay: host.querySelector('#set-att-meal-start').value,
          mealPeriodLengthDays: host.querySelector('#set-att-meal-len').value,
          mealAutoOnManualHadir: Boolean(host.querySelector('#set-att-meal-manual-h')?.checked),
          excludedEmployees,
          mealExceptions,
          mealExceptionsManaged: true,
          exemptReholzSurabayaFromMeal: Boolean(host.querySelector('#set-att-exempt-reholz-sby')?.checked),
          includeHInReportTotals,
          staffReportTotalColumns,
          reportSummaryShowH: Boolean(host.querySelector('#set-att-rep-sum-h')?.checked),
          reportSummaryShowPot: Boolean(host.querySelector('#set-att-rep-sum-pot')?.checked),
          reportSummaryShowTotal: Boolean(host.querySelector('#set-att-rep-sum-total')?.checked),
          reportPotMultiplier: host.querySelector('#set-att-pot-mult')?.value ?? 0.5,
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
        invalidateOpsDomain(['settings']);
        syncOpsStateCache(state, ctx);
      }
      if (isCallerRoot && paConfigLoaded && paConfigDirty) {
        await commitPaScopeSave({ silentBanner: true });
      }
      if (paMapLoaded && paMapDirty) {
        await commitPaMappingsSave({ silentBanner: true });
      }
      ctx.onHrmsConfigUpdated?.(nextHrms);
      void recordWorkspaceActivity(ctx, {
        module: 'settings',
        action: 'save_ops_settings',
        status: 'success',
        target_type: 'portal_settings',
        target_id: OPS_SETTINGS_KEY,
        summary: `Menyimpan konfigurasi System Settings (${host.dataset.opsSetTab || 'schedules'})`,
        details: { postAccessMode: nextHrms.postAccessMode, deptCount: state.stationeryDepartments.length }
      });
      await renderOpsSettingsView(host, ctx);
      showInlineBanner(host, 'Seluruh konfigurasi berhasil disimpan.', 'ok');
    } catch (err) {
      const msg = formatAppError(err, 'Periksa input pengaturan sebelum menyimpan.');
      void recordWorkspaceActivity(ctx, {
        module: 'settings',
        action: 'save_ops_settings',
        status: 'failed',
        summary: 'Gagal menyimpan konfigurasi System Settings',
        error_message: msg
      });
      showInlineBanner(host, msg, 'error');
    }
  });

  host.querySelector('#ops-purge-uploaded-att-btn')?.addEventListener('click', async () => {
    const { openDangerPasswordModal } = await import('../admin-modals.js?v=20261124-hrga-workspace-22');
    openDangerPasswordModal({
      kicker: 'ZONA BERBAHAYA · VERIFIKASI PASSWORD',
      title: 'Hapus Semua Data Upload Attendance?',
      message: 'Seluruh riwayat batch upload, log mentah absensi, dan antrean pengecualian akan dihapus permanen. Penyesuaian manual HR yang terkonfirmasi dan pemetaan alias NIK tetap dipertahankan. Masukkan password otorisasi untuk melanjutkan.',
      confirmLabel: 'Hapus Semua Upload Attendance',
      onConfirm: async pwd => {
        try {
          const res = await purgeUploadedAttendanceData(ctx, pwd);
          void recordWorkspaceActivity(ctx, {
            module: 'settings',
            action: 'purge_uploaded_attendance',
            status: 'success',
            summary: `Menghapus seluruh data upload attendance (${Number(res?.deleted_events || 0)} log, ${Number(res?.deleted_batches || 0)} batch)`,
            details: res
          });
          await renderOpsSettingsView(host, ctx);
          showInlineBanner(
            host,
            `Semua data upload attendance berhasil dihapus (${Number(res?.deleted_events || 0)} log absensi & ${Number(res?.deleted_batches || 0)} batch upload).`,
            'ok'
          );
        } catch (err) {
          void recordWorkspaceActivity(ctx, {
            module: 'settings',
            action: 'purge_uploaded_attendance',
            status: 'failed',
            summary: 'Gagal menghapus semua data upload attendance',
            error_message: formatAppError(err)
          });
          throw err;
        }
      }
    });
  });
}

export async function purgeUploadedAttendanceData(ctx, password = '') {
  if (!verifyPinRevealPassword(password)) {
    throw new Error('Password otorisasi salah.');
  }
  const state = await loadOpsState(ctx, false, { domain: 'attendance_upload' });
  const prevEvents = Number(state.rawEventStats?.rawEventCount ?? (Array.isArray(state.rawEvents) ? state.rawEvents.length : 0));
  const prevBatches = Array.isArray(state.uploadBatches) ? state.uploadBatches.length : 0;
  const prevUnconfirmed = (state.staffReviews || []).filter(r => r && !r.is_confirmed).length;

  try {
    localStorage.removeItem('hrga_ops_dash_summary_v2');
  } catch {}

  if (ctx?.isDemoMode || !ctx?.supabase) {
    state.rawEvents = [];
    state.rawEventStats = { rawEventCount: 0, readyEventCount: 0 };
    state.uploadBatches = [];
    state.staffReviews = (state.staffReviews || []).filter(r => r && r.is_confirmed === true);
    saveDemoOpsState(state);
    syncOpsStateCache(state, ctx);
    invalidateStaffRpcCaches();
    return {
      ok: true,
      deleted_events: prevEvents,
      deleted_batches: prevBatches,
      deleted_unconfirmed_reviews: prevUnconfirmed
    };
  }

  let result = null;
  if (typeof ctx.supabase.rpc === 'function') {
    const rpcRes = await safeRpcCall(ctx.supabase, 'purge_uploaded_attendance_rpc', { p_password: String(password || '') });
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
  state.rawEventStats = { rawEventCount: 0, readyEventCount: 0 };
  state.uploadBatches = [];
  state.staffReviews = (state.staffReviews || []).filter(r => r && r.is_confirmed === true);
  invalidateOpsDomain(['attendance', 'attendance_upload']);
  invalidateOpsStateCache();
  return result;
}
