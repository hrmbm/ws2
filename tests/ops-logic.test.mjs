import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { read, utils } from '../node_modules/xlsx/xlsx.mjs';
import {
  DEFAULT_VACANCIES,
  DEFAULT_RECRUITMENT_SCORING_CONFIG,
  normalizeRecruitmentScoringConfig,
  calculateCandidateScore,
  buildApplicationPdfTitle
} from '../assets/js/vacancy-logic.js';
import {
  DEFAULT_OPS_SETTINGS,
  STAFF_ATTENDANCE_CODE_ORDER,
  DEFAULT_STAFF_REPORT_TOTAL_COLUMNS,
  DEFAULT_STAFF_CODEBOOK,
  normalizeOpsSettings,
  calculateEkstraMeal,
  calculateEkstraMealUnits,
  formatStaffMealCellBadge
} from '../assets/js/ops-settings-logic.js';

function readOpsBundleText() {
  return [
    'assets/js/views/ops-att-views.js',
    'assets/js/views/ops-staff-views.js',
    'assets/js/views/ops-driver-views.js',
    'assets/js/views/ops-stationery-views.js',
    'assets/js/views/ops-settings-views.js',
    'assets/js/views/ops-core.js',
    'assets/js/ops-views.js'
  ].map(rel => fs.readFileSync(rel, 'utf8')).join('\n');
}

function readAdminBundleText() {
  return [
    'assets/js/admin.js',
    'assets/js/views/admin-contract-settings.js',
    'assets/js/views/admin-system-import.js',
    'assets/js/views/admin-recruit-vacancies.js',
    'assets/js/views/admin-recruitment-settings.js'
  ].map(rel => fs.readFileSync(rel, 'utf8')).join('\n');
}
import {
  SEED_STATIONERY_ITEMS,
  SEED_STATIONERY_MOVEMENTS,
  SEED_EMPLOYEES,
  SEED_DRIVERS,
  SEED_STAFF_SAMPLES,
  SEED_ATTENDANCE_BATCHES,
  SEED_ATTENDANCE_EVENTS,
  SEED_STAFF_REVIEWS,
  SEED_STAFF_MEAL_OVERRIDES,
  SEED_DRIVER_RECONCILIATIONS
} from '../assets/js/ops-seed-data.js';
import {
  parseExcelOrTextDate,
  parseAttendanceDateTime,
  inspectTimeValue,
  computeFileSha256Hex,
  parseLaporanTransaksiRows,
  parseDataPresensiRows,
  parseRadinAttendanceRows,
  parseRadinAttendanceWithAudit,
  parseLaporanAbsensiSyncRows,
  parseLaporanAbsensiSyncWithAudit,
  detectAttendanceWorkbookSource,
  parseAttendanceWorkbookWithAudit,
  parseAttendanceRowsBySource,
  buildAttendanceBatchResult,
  getStaffPayrollPeriodWindow,
  getWeeklyMealPeriodWindow,
  shiftMonthKey,
  getStaffPayrollPeriodKeyForDate,
  processStaffAttendancePeriod,
  processStaffMealAllowanceReport,
  computeStaffDayOvertimeHours,
  computeEmployeeDirectoryDelta,
  parseCutiSpreadsheetRows,
  evaluateCutiConfirmationGate,
  resolveStaffWorkSchedule,
  evaluateStaffArrivalStatus,
  evaluateStaffDepartureStatus,
  resolveStaffDayMealEligibility,
  isReholzSurabayaEmployee,
  resolveEmployeeMealException,
  getIndonesianNationalHolidaysPreset,
  parseHolidayImportRows,
  resolveDefaultStaffFocusDate,
  countPendingStaffForSelectedDate,
  groupMealReportByDepartment,
  isEmployeeExcludedFromAttendance,
  isEmployeeExcludedFromMeal,
  buildDefaultReholzSurabayaMealExceptions,
  normalizeReholzAttendanceCode,
  isReholzEmployeeRecord,
  isReholzKetOntime,
  normalizeStaffAttendanceCode,
  sanitizePunchPair,
  foldDailyPunchTimes,
  mergePunchWindows,
  resolveAttendanceEmployeeFallback,
  consolidateCrossSourceEvents,
  REHOLZ_CI_CODES,
  REHOLZ_OFF_CODES,
  REHOLZ_L_CODES,
  isAutoDayOffEvent,
  getStaffAdjustmentPriorityRank,
  normalizeLeaveDateEntries,
  computeOneYearLeaveEligibility,
  reconcileAnnualLeaveRecords,
  parseHrmsLeavePullRows
} from '../assets/js/attendance-logic.js';
import { normalizeTime24Hm, formatTime24Typing } from '../assets/js/common.js';
import { buildDeptPdfSheetHtml, buildSummaryPdfSheetHtml, buildStaffMealDeptPrintBlockHtml, buildStaffMealGlobalPrintSheetHtml } from '../assets/js/driver-reports.js';
import {
  isEligibleDriver,
  getEligibleDrivers,
  getDriverPeriodWindow,
  computeDriverDayMetrics,
  computeDriverWorkHours,
  validateDriverSchedules,
  generateDriverChecksheetGrid,
  lookupOvertimeTariff,
  reconcileDriverSchedulesAndAttendance,
  buildDriverTimeChecksheetData,
  terbilangRupiah,
  calculateDriverPayrollPeriod
} from '../assets/js/driver-logic.js';
import {
  resolveCanonicalSloc,
  applyStationeryTransaction,
  applyStationeryBatchTransactions,
  normalizeMaterialCode,
  generateNextMaterialCode,
  generateNextDepartmentCode,
  normalizeStationeryItems,
  normalizeStationeryDepartments,
  buildStationeryReports,
  sliceTopFavoriteItems,
  buildDepartmentUsageChartData,
  computeNextPurchasePlanWindow,
  buildPurchasePlanSuggestions,
  classifyPurchasePlanFrequency,
  buildPurchaseRequisitionWorkspaceRows,
  buildNextPrDraftCode,
  buildPurchaseRequisitionPrintData,
  buildPurchaseRequisitionXlsxSheets,
  STATIONERY_MASTER_IMPORT_HEADERS,
  STATIONERY_MASTER_SAMPLE_ROW,
  parseStationeryMasterImportRows,
  importStationeryMasterDataset,
  parseStationeryMovementImportRows,
  importStationeryMovementsDataset,
  generateOrderBarangNumber,
  normalizeStationeryOrders,
  filterStationeryOrders,
  flattenStationeryOrderLines,
  filterStationeryOrderLines,
  reversePostedOrderStockEffect,
  normalizeStationeryPrRecords,
  buildPostedPrRecord,
  unpostPrRecord,
  filterStationeryPrRecords
} from '../assets/js/stationery-logic.js';

// Helper removed (deleted obsolete Project Tambahan fixtures)

test('Recruitment scoring config, per-vacancy thresholds, and PDF title formatting work accurately', () => {
  const cfg = normalizeRecruitmentScoringConfig({ defaultMinScore: 65, scoringMode: 'percentage', requireQualificationForWa: true });
  assert.equal(cfg.defaultMinScore, 65);
  assert.equal(cfg.scoringMode, 'percentage');

  const spray = DEFAULT_VACANCIES.find(v => v.id === 'spray');
  const qual = calculateCandidateScore(spray, 'Pasuruan', 'Purwosari', {
    sprayType: 'Kayu',
    company: 'PT Maju',
    duration: 'Lebih dari 6 bulan',
    explanation: 'Finishing semprot wood'
  }, cfg);
  assert.equal(qual.totalScore, 100);
  assert.equal(qual.percentageScore, 100);
  assert.equal(qual.recommended, true);
  assert.equal(qual.recommendation, 'Direkomendasikan');

  const nonQual = calculateCandidateScore(spray, 'Malang', 'Dau', {
    sprayType: 'Besi',
    company: 'Bengkel',
    duration: 'Kurang dari 6 bulan',
    explanation: ''
  }, cfg);
  assert.equal(nonQual.totalScore, 45);
  assert.equal(nonQual.percentageScore, 45);
  assert.equal(nonQual.recommended, false);
  assert.equal(nonQual.recommendation, 'Belum Ditentukan');

  // Per-vacancy threshold in points mode
  const customSpray = { ...spray, minScore: 40, minScoreMode: 'points' };
  const overrideRes = calculateCandidateScore(customSpray, 'Malang', 'Dau', {
    sprayType: 'Besi',
    duration: 'Kurang dari 6 bulan',
    explanation: ''
  }, cfg);
  assert.equal(overrideRes.threshold, 40);
  assert.equal(overrideRes.scoringMode, 'points');
  assert.equal(overrideRes.recommended, true);

  assert.equal(buildApplicationPdfTitle({ full_name: 'Budi Santoso', position: 'CNC' }), 'Budi Santoso - CNC');
  assert.equal(buildApplicationPdfTitle({ application_data: { nama: 'Sari: Indah/Putri', posisi: 'QC*' } }), 'Sari Indah Putri - QC');
  assert.equal(normalizeRecruitmentScoringConfig().defaultMinScore, DEFAULT_RECRUITMENT_SCORING_CONFIG.defaultMinScore);
});

test('Attendance parsers, Cuti #REF! handling, DK 174 canonical seeds, and cleared attendance seeds work cleanly', () => {
  // Laporan Transaksi punch parser
  const txAoa = [
    ['NO. ID', 'NIK', 'NAMA', 'WAKTU', 'STATUS', 'STATUS BARU', 'PENGECUALIAN'],
    ['101', 'ST 130116', 'ABD. KHAMID', '2026-11-02 07:14:22', 'C/Masuk', '', 'OK'],
    ['101', 'ST 130116', 'ABD. KHAMID', '2026-11-02 17:04:10', 'C/Keluar', '', 'OK']
  ];
  const txRows = parseLaporanTransaksiRows(txAoa);
  assert.equal(txRows.length, 2);
  assert.ok(txRows.every(r => /^\d{4}-\d{2}-\d{2}$/.test(r.work_date)));

  // Data Presensi summary parser
  const prAoa = [
    ['DEPARTEMEN', 'NAMA', 'NO.ID', 'TGL/WAKTU', 'LOKASI ID', 'NO.PIN'],
    ['QC OUTDOOR', 'ABDUL AJIS', '102', '2026-11-02 07:22:00', '1', 'ST 130117']
  ];
  const prRows = parseDataPresensiRows(prAoa);
  assert.equal(prRows.length, 1);
  assert.equal(prRows[0].employee_no, 'ST 130117');

  // Radin facial-clockin matrix parser
  const radAoa = [
    ['Employee ID', 'Date', 'Full Name', 'Attendance Code', 'Check In', 'Check Out', 'Organization'],
    ['ST 000002', '2026-11-11', 'FLORENCIA IRENA', 'H', '07:55', '17:05', 'MARKETING & OPERATION'],
    ['ST 000002', '2026-11-12', 'FLORENCIA IRENA', 'H', '07:58', '17:10', 'MARKETING & OPERATION']
  ];
  const radRows = parseRadinAttendanceRows(radAoa);
  assert.equal(radRows.length, 2);
  assert.ok(radRows.every(r => r.source_type === 'radin_xlsx'));

  // Cuti spreadsheet parser flags #REF! errors and normalizes company entity -> MITRA/REHOLZ
  const cutiAoa = [
    ['NO', 'NAMA', 'PT', 'TGL MASUK', '', 'JATAH CUTI', 'CUTI BERSAMA', '', 'TGL1', '', '', '', '', '', '', 'RENEWAL', 'PERIODE'],
    ['', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    [1, 'ABD. KHAMID', 'PT. Mitra Binamandiri Makmur', '2004-11-05', '', 12, 4, '', '', '', '', '', '', '', '', '2027-06-15', '2026-2027'],
    [2, 'ELIAN PURBONEGORO', 'PT Radin Mitra Lestari', '2019-11-28', '', 12, 4, '', '2026-08-10', '', '', '', '', '', '', '2026-12-20', '2026-2027'],
    ['', 'ERR ROW', 'MITRA', '#REF!', '', 12, 4, '', '', '', '', '', '', '', '', '#REF!', '']
  ];
  const { rows: cutiRows, errors: cutiErrors } = parseCutiSpreadsheetRows(cutiAoa, SEED_STAFF_SAMPLES, DEFAULT_OPS_SETTINGS);
  assert.equal(cutiRows.length, 3);
  assert.equal(cutiRows[0].pt_entity, 'MITRA');
  assert.equal(cutiRows[1].pt_entity, 'REHOLZ');
  assert.equal(cutiRows[1].remaining_leave, 7);
  assert.ok(cutiErrors.some(e => e.includes('#REF!')), 'Cuti parser must flag #REF! errors cleanly instead of NaN');
  assert.ok(cutiRows.every(r => Number.isFinite(r.remaining_leave)));

  // Canonical DK 174 & ATK 121 seed checks + cleared attendance database seeds
  assert.equal(SEED_EMPLOYEES.length, 174);
  assert.equal(SEED_DRIVERS.length, 8);
  assert.equal(SEED_STAFF_SAMPLES.length, 166);
  assert.equal(SEED_STATIONERY_ITEMS.length, 121);
  assert.equal(SEED_ATTENDANCE_BATCHES.length, 0);
  assert.equal(SEED_ATTENDANCE_EVENTS.length, 0);
  assert.equal(SEED_STAFF_REVIEWS.length, 0);
  assert.equal(SEED_STAFF_MEAL_OVERRIDES.length, 0);
  assert.equal(SEED_DRIVER_RECONCILIATIONS.length, 0);

  // Verify mixed Excel serial and dd/mm/yy date parsing
  assert.equal(parseExcelOrTextDate('20/6/26'), '2026-06-20');
  assert.equal(parseExcelOrTextDate('29/12/05'), '2005-12-29');
  assert.equal(parseExcelOrTextDate('#REF!'), null);
  assert.equal(parseAttendanceDateTime('11/10/2026 7:29:15 AM')?.time, '07:29:15');
  assert.equal(parseAttendanceDateTime('11/10/2026 4:05:00 PM')?.time, '16:05:00');
});

test('Attendance deduplication, late cutoff 07:30:59, Driver exemption, and confirmed HR review lock work properly', () => {
  const emp = [
    { employee_no: 'ST 130117', full_name: 'ABDUL AJIS', position: 'QC', home_base: 'PASURUAN', company_entity: 'PT MBM', join_date: '2013-01-17' },
    { employee_no: 'KT 190403', full_name: 'ACHMAD FAUZI', position: 'SOPIR', home_base: 'PASURUAN', company_entity: 'PT MBM', join_date: '2019-04-12' }
  ];

  const firstBatch = buildAttendanceBatchResult({
    filename: 'batch1.xls',
    sourceType: 'mitra_transaksi',
    rawPunches: [
      { employee_no: 'ST 130117', work_date: '2026-11-02', punch_time: '07:30:59', raw_code: 'IN', direction: 'IN' },
      { employee_no: 'ST 130117', work_date: '2026-11-02', punch_time: '17:00:00', raw_code: 'OUT', direction: 'OUT' },
      { employee_no: 'ST 130117', work_date: '2026-11-03', punch_time: '07:31:00', raw_code: 'IN', direction: 'IN' },
      { employee_no: 'ST 130117', work_date: '2026-11-03', punch_time: '17:00:00', raw_code: 'OUT', direction: 'OUT' },
      { employee_no: 'KT 190403', work_date: '2026-11-03', punch_time: '08:15:00', raw_code: 'IN', direction: 'IN' },
      { employee_no: 'KT 190403', work_date: '2026-11-03', punch_time: '17:00:00', raw_code: 'OUT', direction: 'OUT' },
      { employee_no: 'UNKNOWN-99', work_date: '2026-11-03', punch_time: '07:20:00', raw_code: 'IN', direction: 'IN' }
    ],
    existingEvents: [],
    employees: emp
  });
  assert.equal(firstBatch.accepted.length, 4);
  assert.equal(firstBatch.exceptions.length, 1);

  // Re-upload same punches must yield 0 accepted, 0 updated + 4 duplicates
  const dupBatch = buildAttendanceBatchResult({
    filename: 'batch1-retry.xls',
    sourceType: 'mitra_transaksi',
    rawPunches: [
      { employee_no: 'ST 130117', work_date: '2026-11-02', punch_time: '07:30:59', raw_code: 'IN', direction: 'IN' },
      { employee_no: 'ST 130117', work_date: '2026-11-02', punch_time: '17:00:00', raw_code: 'OUT', direction: 'OUT' },
      { employee_no: 'ST 130117', work_date: '2026-11-03', punch_time: '07:31:00', raw_code: 'IN', direction: 'IN' },
      { employee_no: 'ST 130117', work_date: '2026-11-03', punch_time: '17:00:00', raw_code: 'OUT', direction: 'OUT' },
      { employee_no: 'KT 190403', work_date: '2026-11-03', punch_time: '08:15:00', raw_code: 'IN', direction: 'IN' },
      { employee_no: 'KT 190403', work_date: '2026-11-03', punch_time: '17:00:00', raw_code: 'OUT', direction: 'OUT' },
      { employee_no: 'UNKNOWN-99', work_date: '2026-11-03', punch_time: '07:20:00', raw_code: 'IN', direction: 'IN' }
    ],
    existingEvents: firstBatch.accepted,
    employees: emp
  });
  assert.equal(dupBatch.accepted.length, 0);
  assert.equal(dupBatch.continuedCount, 0);
  assert.equal(dupBatch.duplicateCount, 4);

  const win = getStaffPayrollPeriodWindow('2026-11');
  assert.equal(win.startDate, '2026-11-06');
  assert.equal(win.endDate, '2026-12-05');
  assert.equal(win.dates.length, 30);

  const winOct = getStaffPayrollPeriodWindow('2026-10');
  assert.equal(winOct.startDate, '2026-10-06');
  assert.equal(winOct.endDate, '2026-11-05');
  assert.equal(winOct.dates.length, 31);

  const processed = processStaffAttendancePeriod({
    periodKey: '2026-10',
    employees: emp,
    rawEvents: firstBatch.accepted,
    calendarDays: [{ cal_date: '2026-11-01', day_type: 'WEEKEND' }],
    existingReviews: [
      { employee_no: 'ST 130117', work_date: '2026-11-04', final_code: 'CT', is_confirmed: true }
    ]
  });

  const staffSum = processed.summaries.find(s => s.employee_no === 'ST 130117');
  const drvSum = processed.summaries.find(s => s.employee_no === 'KT 190403');
  const day2 = staffSum.days.find(d => d.work_date === '2026-11-02');
  const day3 = staffSum.days.find(d => d.work_date === '2026-11-03');
  const day4 = staffSum.days.find(d => d.work_date === '2026-11-04');
  assert.equal(day2.code, 'H');
  assert.equal(day3.code, 'T');
  assert.equal(day4.code, 'CT');
  assert.equal(day4.is_confirmed, true);
  assert.ok(staffSum.counts.PENDING > 0, 'Unpunched workdays must default to PERLU_PEMERIKSAAN_HR');

  // Driver exempt from late flag T
  const drvDay3 = drvSum.days.find(d => d.work_date === '2026-11-03');
  assert.equal(drvDay3.code, 'H');
});

test('Employee Directory delta computes diff cleanly and Cuti gate respects threshold', () => {
  const existing = [
    { employee_no: 'ST 130116', full_name: 'ABD. KHAMID', department: 'PURCHASING', position: 'MMD', employment_status: 'TETAP' },
    { employee_no: 'ST 130117', full_name: 'ABDUL AJIS', department: 'QC OUTDOOR', position: 'QC', employment_status: 'TETAP' }
  ];
  const incoming = [
    { employee_no: 'ST 130116', full_name: 'ABD. KHAMID', department: 'PURCHASING', position: 'MMD', employment_status: 'TETAP' },
    { employee_no: 'KT 999999', full_name: 'BARU', department: 'HR GA', position: 'SOPIR', employment_status: 'KONTRAK' }
  ];
  const delta = computeEmployeeDirectoryDelta(incoming, existing);
  assert.equal(delta.summary.unchangedCount, 1);
  assert.equal(delta.summary.newCount, 1);
  assert.equal(delta.summary.notFoundCount, 1);

  const gateSoon = evaluateCutiConfirmationGate({ renewal_date: '2026-12-20' }, '2026-11-23');
  assert.equal(gateSoon.requiresConfirmation, true);
  assert.equal(gateSoon.daysUntilRenewal, 27);

  const gateFar = evaluateCutiConfirmationGate({ renewal_date: '2027-06-13' }, '2026-11-23');
  assert.equal(gateFar.requiresConfirmation, false);
});

test('General Staff Work Schedules, exact late/meal cutoffs (07:30:59 vs 07:31:00; 07:35:59 vs 07:36:00), and National Holidays work accurately', () => {
  const staffPasuruan = SEED_STAFF_SAMPLES.find(s => s.employee_no === 'ST 130117');
  const staffKilnDry = SEED_STAFF_SAMPLES.find(s => s.employee_no === 'ST 130116'); // ABD. KHAMID MMD
  const staffSby = SEED_STAFF_SAMPLES.find(s => s.employee_no === 'ST 210202'); // NATHANIA (REHOLZ)
  const staffMitraSby = { ...staffSby, company_entity: 'MITRA', home_base: 'SURABAYA' };
  const staffRadinPasuruan = SEED_STAFF_SAMPLES.find(s => s.employee_no === 'ST 000001'); // BRYAN SOENNARDI (PASURUAN, REHOLZ)

  // Mon-Fri vs Saturday for Pasuruan & Surabaya (MITRA)
  assert.equal(resolveStaffWorkSchedule(staffPasuruan, '2026-11-02').startTime, '07:30');
  assert.equal(resolveStaffWorkSchedule(staffPasuruan, '2026-11-07').endTime, '12:00');
  assert.equal(resolveStaffWorkSchedule(staffMitraSby, '2026-11-02').startTime, '08:00');
  assert.equal(resolveStaffWorkSchedule(staffMitraSby, '2026-11-07').endTime, '12:00');

  // Kiln Dry MMD per-person schedule (ABD. KHAMID starts 07:00)
  const kdMon = resolveStaffWorkSchedule(staffKilnDry, '2026-11-02');
  assert.equal(kdMon.ruleSource, 'kiln_dry_mmd');
  assert.equal(kdMon.startTime, '07:00');

  // REHOLZ (PT Radin Mitra Lestari) stays on radin_hold regardless of Pasuruan/Surabaya home_base
  assert.equal(resolveStaffWorkSchedule(staffSby, '2026-11-02').ruleSource, 'radin_hold');
  assert.equal(resolveStaffWorkSchedule(staffRadinPasuruan, '2026-11-02').ruleSource, 'radin_hold');

  // Manual exception override beats Pasuruan/Kiln Dry defaults
  const withExceptionSettings = normalizeOpsSettings({
    attendance: {
      workSchedules: {
        manualExceptions: [
          { id: 'ex-1', employee_no: 'ST 130117', full_name: 'ABDUL AJIS', homeBase: 'Shift Khusus QC', weekdayStart: '06:30', weekdayEnd: '15:30', saturdayStart: '06:30', saturdayEnd: '11:30', reason: 'Pengecekan awal container' }
        ]
      }
    }
  });
  const exRes = resolveStaffWorkSchedule(staffPasuruan, '2026-11-02', withExceptionSettings);
  assert.equal(exRes.ruleSource, 'manual_exception');
  assert.equal(exRes.startTime, '06:30');

  // Exact cutoffs for 07:30 schedule: 07:30:59 on-time (H), 07:31:00 late (T); 07:35:59 gets meal, 07:36:00 loses meal
  const onTime = evaluateStaffArrivalStatus({ checkInTime: '07:30:59', scheduleStart: '07:30' });
  assert.equal(onTime.isLate, false);
  assert.equal(onTime.code, 'H');
  assert.equal(onTime.getsMealAllowance, true);

  const lateButMeal = evaluateStaffArrivalStatus({ checkInTime: '07:31:00', scheduleStart: '07:30' });
  assert.equal(lateButMeal.isLate, true);
  assert.equal(lateButMeal.code, 'T');
  assert.equal(lateButMeal.getsMealAllowance, true);

  const mealEdge = evaluateStaffArrivalStatus({ checkInTime: '07:35:59', scheduleStart: '07:30' });
  assert.equal(mealEdge.isLate, true);
  assert.equal(mealEdge.getsMealAllowance, true);

  const mealLost = evaluateStaffArrivalStatus({ checkInTime: '07:36:00', scheduleStart: '07:30' });
  assert.equal(mealLost.isLate, true);
  assert.equal(mealLost.getsMealAllowance, false);

  // Manual meal allowance override
  const mealManualYes = evaluateStaffArrivalStatus({
    checkInTime: '07:45:00',
    scheduleStart: '07:30',
    manualMealOverride: { eligible: true, reason: 'Tugas luar pagi' }
  });
  assert.equal(mealManualYes.isLate, true);
  assert.equal(mealManualYes.getsMealAllowance, true);

  // National Holiday Preset & Import parsing
  const preset2026 = getIndonesianNationalHolidaysPreset(2026);
  assert.ok(preset2026.some(h => h.cal_date === '2026-08-17' && h.day_type === 'HOLIDAY'));
  const impHols = parseHolidayImportRows([
    ['Tanggal', 'Keterangan Libur', 'Tipe', 'Alasan'],
    ['2026-11-10', 'Hari Pahlawan (Koreksi)', 'HOLIDAY', 'Keputusan Manajemen']
  ]);
  assert.equal(impHols.length, 1);
  assert.equal(impHols[0].cal_date, '2026-11-10');
});

test('Driver eligibility (SIKUS excluded), period rules, overtime flooring/break, overnight reconciliation & department payroll audit match exact formulas', () => {
  // SIKUS ST 140807 is SOPIR in directory but MUST be excluded from Driver module
  const sikus = SEED_DRIVERS.find(d => d.full_name === 'SIKUS');
  assert.ok(sikus);
  assert.equal(isEligibleDriver(sikus), false);
  const eligible = getEligibleDrivers([...SEED_DRIVERS, ...SEED_STAFF_SAMPLES]);
  assert.equal(eligible.length, 7);
  assert.ok(!eligible.some(d => d.full_name === 'SIKUS'));

  // Period windows P1 (1-15) and P2 (16-end of month)
  const p1Win = getDriverPeriodWindow('2026-11', 'P1');
  const p2Win = getDriverPeriodWindow('2026-11', 'P2');
  assert.equal(p1Win.startDate, '2026-11-01');
  assert.equal(p1Win.endDate, '2026-11-15');
  assert.equal(p2Win.startDate, '2026-11-16');
  assert.equal(p2Win.endDate, '2026-11-30');

  // Overtime tariffs & floor 0.5h rule
  assert.equal(lookupOvertimeTariff(5, false), 104000);
  assert.equal(lookupOvertimeTariff(5.4, false), 104000); // floor 0.5 -> 5.0
  assert.equal(lookupOvertimeTariff(15, false), 364000);
  assert.equal(lookupOvertimeTariff(16, false), 390000);
  assert.equal(lookupOvertimeTariff(8, true), 193000);

  // Proportional < 8h floored to 1h step
  const partialDay = computeDriverDayMetrics({ workDate: '2026-11-02', startTime: '07:00', endTime: '14:45' });
  assert.equal(partialDay.normalHours, 7);
  assert.equal(partialDay.presentDays, 0.875);
  assert.equal(partialDay.normalPay, Math.round(0.875 * 147000));
  assert.equal(partialDay.overtimeHours, 0);

  // Saturday: 5h normal quota, excess > 8h deducted by 1h break (05:48 - 20:09 = 14h21m -> excess 9h21m -> floor 9h -> break -1h = 8h OT)
  const satDay = computeDriverDayMetrics({ workDate: '2026-11-07', startTime: '05:48', endTime: '20:09' });
  assert.equal(satDay.presentDays, 1);
  assert.equal(satDay.normalHours, 5);
  assert.equal(satDay.rawOvertimeHours, 9);
  assert.equal(satDay.breakDeductionHours, 1);
  assert.equal(satDay.overtimeHours, 8);
  assert.equal(satDay.normalPay, 147000);
  assert.equal(satDay.overtimePay, 182000);

  // Sunday: 0 normal days, all hours paid on Holiday OT tariff
  const sunDay = computeDriverDayMetrics({ workDate: '2026-11-08', startTime: '07:00', endTime: '15:00' });
  assert.equal(sunDay.presentDays, 0);
  assert.equal(sunDay.normalPay, 0);
  assert.equal(sunDay.overtimeHours, 8);
  assert.equal(sunDay.overtimePay, 193000);

  // National Holiday on Weekday (2026-11-10): normal 8h = 1 day + overtime on Holiday OT tariff
  const calMap = new Map([['2026-11-10', { cal_date: '2026-11-10', day_type: 'HOLIDAY', label: 'Hari Pahlawan' }]]);
  const natHol = computeDriverDayMetrics({ workDate: '2026-11-10', startTime: '07:00', endTime: '18:00', calendarMap: calMap });
  assert.equal(natHol.presentDays, 1);
  assert.equal(natHol.normalHours, 8);
  assert.equal(natHol.overtimeHours, 3);
  assert.equal(natHol.normalPay, 147000);
  assert.equal(natHol.overtimePay, 63000); // Holiday 3h tariff

  // Backward-compat helper still behaves accurately
  const work = computeDriverWorkHours('07:00', '20:00', { normalWorkHours: 8, isHoliday: false });
  assert.equal(work.normalHours, 8);
  assert.equal(work.overtimeHours, 5);

  const val = validateDriverSchedules([
    { id: '1', employee_no: 'KT 190403', driver_name: 'ACHMAD FAUZI', work_date: '2026-11-02', start_time: '07:00', end_time: '17:00', section: 'Support' },
    { id: '2', employee_no: 'KT 190403', driver_name: 'ACHMAD FAUZI', work_date: '2026-11-02', start_time: '12:00', end_time: '18:00', section: 'Indoor' },
    { id: '3', employee_no: 'ST 190905', driver_name: 'TEGUH SUSANTO', work_date: '2026-11-03', start_time: '07:00', end_time: '15:00', section: 'Radin' }
  ], eligible);
  assert.equal(val.valid, false);
  assert.equal(val.conflicts.length, 1);
  assert.equal(val.nikWarnings.length, 1);
  assert.equal(val.nikWarnings[0].suggestedNik, 'KT 190905');

  const grid = generateDriverChecksheetGrid([
    { id: '1', employee_no: 'KT 190403', work_date: '2026-11-02', start_time: '07:00', end_time: '18:00', normal_hours: 8, ritase_flag: true, is_holiday: false }
  ]);
  assert.ok(grid.rows[0].cells.includes('R'));

  // Missing checkout anomaly -> resolved as overnight (+1 day) -> included cleanly
  const driverSubset = eligible.filter(d => ['KT 190403', 'KT 021010'].includes(d.employee_no));
  const rawEvents = [
    { id: 'e1', employee_no: 'KT 190403', work_date: '2026-11-02', check_in: '07:00:00', check_out: '20:00:00', source_type: 'mitra_transaksi' },
    { id: 'e2', employee_no: 'KT 021010', work_date: '2026-11-13', check_in: '06:30:00', check_out: '', source_type: 'mitra_transaksi' }
  ];
  const schedules = [
    {
      id: 's1',
      employee_no: 'KT 190403',
      driver_name: 'ACHMAD FAUZI',
      work_date: '2026-11-02',
      section: 'Support',
      activities: [
        { start_time: '07:00', end_time: '12:00', is_until_home: false, activity: 'Antar barang' },
        { start_time: '12:00', end_time: '', is_until_home: true, activity: 'Bantu kirim' }
      ]
    },
    { id: 's2', employee_no: 'KT 021010', driver_name: 'SUGENG PURWANTO', work_date: '2026-11-13', section: 'Outdoor', start_time: '06:30', end_time: '' }
  ];

  const anomalyRec = reconcileDriverSchedulesAndAttendance({
    monthKey: '2026-11',
    halfPeriod: 'P1',
    drivers: driverSubset,
    schedules,
    rawEvents,
    reconciliations: [],
    calendarDays: [{ cal_date: '2026-11-10', day_type: 'HOLIDAY', label: 'Hari Pahlawan' }]
  });
  assert.equal(anomalyRec.anomalies.length, 1);
  assert.equal(anomalyRec.anomalies[0].anomalyType, 'MISSING_CHECKOUT');

  // Resolve Sugeng Purwanto overnight 06:30 -> +1 day 01:30 (19 hours total -> 8h normal + 11h raw OT - 1h break = 10h OT)
  const reconciliations = [
    { employee_no: 'KT 021010', work_date: '2026-11-13', checkout_date: '2026-11-14', actual_check_in: '06:30', actual_check_out: '01:30', is_overnight: true, resolved: true, notes: 'Lembur luar kota lewat hari' }
  ];

  // Period 1 (no BPJS) + Kurang Gaji per-dept
  const payrollP1 = calculateDriverPayrollPeriod({
    monthKey: '2026-11',
    halfPeriod: 'P1',
    drivers: driverSubset,
    schedules,
    rawEvents,
    reconciliations,
    adjustmentsByPeriod: {
      '2026-11-P1': {
        'KT 190403': { priorShortfall: 50000, bySection: { Support: 50000, Indoor: 0, Outdoor: 0, Radin: 0 } }
      }
    },
    calendarDays: [{ cal_date: '2026-11-10', day_type: 'HOLIDAY', label: 'Hari Pahlawan' }]
  });
  assert.equal(payrollP1.reconciliation.anomalies.length, 0);
  const fauziP1 = payrollP1.summaryRows.find(r => r.employee_no === 'KT 190403');
  const sugengP1 = payrollP1.summaryRows.find(r => r.employee_no === 'KT 021010');
  assert.equal(fauziP1.bpjsDeduction, 0);
  // 5h OT -> 2 blocks (2h + 2h) = 6,000 + 6,000 = 12,000 Ekstra Meal
  assert.equal(fauziP1.ekstraMealPay, 12000);
  assert.equal(fauziP1.grossPay, 147000 + 104000 + 12000 + 50000); // 313,000
  assert.equal(fauziP1.netPay, 313000);
  assert.equal(sugengP1.overtimeHours, 10); // 19h - 8h = 11h OT -> >8 deduct 1h = 10h OT (Rp 234,000)
  assert.equal(sugengP1.overtimePay, 234000);
  assert.equal(sugengP1.ekstraMealPay, 40000); // 10h OT -> 5 blocks = 6k + 6k + 8k + 10k + 10k

  // Ekstra Meal stepped brackets for all employees
  assert.equal(calculateEkstraMeal(1.5), 0);
  assert.equal(calculateEkstraMeal(2), 6000);
  assert.equal(calculateEkstraMeal(4), 12000);
  assert.equal(calculateEkstraMeal(6), 20000);
  assert.equal(calculateEkstraMeal(8), 30000);
  assert.equal(calculateEkstraMeal(10), 40000);

  // Summary gross MUST equal sum of Support + Indoor + Outdoor + Radin gross
  const deptGrossSum = ['Support', 'Indoor', 'Outdoor', 'Radin'].reduce((acc, sec) => acc + payrollP1.deptTotals[sec].grossPay, 0);
  assert.equal(deptGrossSum, payrollP1.summaryTotals.grossPay);

  // Time checksheet Sunday yellow + Holiday red marking
  const csSugeng = payrollP1.checksheets.find(c => c.driver.employee_no === 'KT 021010');
  assert.equal(csSugeng.dayMeta.find(d => d.dateStr === '2026-11-08').colorMark, 'yellow');
  assert.equal(csSugeng.dayMeta.find(d => d.dateStr === '2026-11-10').colorMark, 'red');

  // Period 2 applies default BPJS 207,507 automatically
  const payrollP2 = calculateDriverPayrollPeriod({
    monthKey: '2026-11',
    halfPeriod: 'P2',
    drivers: driverSubset,
    schedules: [],
    rawEvents: []
  });
  assert.equal(payrollP2.summaryRows[0].bpjsDeduction, 207507);

  // Full-month period option (1 - end of month) also applies BPJS deduction
  const fullWin = getDriverPeriodWindow('2026-11', 'FULL');
  assert.equal(fullWin.startDate, '2026-11-01');
  assert.equal(fullWin.endDate, '2026-11-30');
  assert.equal(fullWin.dates.length, 30);
  const payrollFull = calculateDriverPayrollPeriod({
    monthKey: '2026-11',
    halfPeriod: 'FULL',
    drivers: driverSubset,
    schedules: [],
    rawEvents: []
  });
  assert.equal(payrollFull.summaryRows[0].bpjsDeduction, 207507);

  // Check buildDriverTimeChecksheetData exports cleanly
  assert.equal(typeof buildDriverTimeChecksheetData, 'function');
  assert.equal(terbilangRupiah(1532500), 'Satu Juta Lima Ratus Tiga Puluh Dua Ribu Lima Ratus Rupiah');
});

test('Stationery aliases, strict non-negative ledger guard, Adjustment notes & reports work properly', () => {
  assert.equal(resolveCanonicalSloc('GUDANG'), 'INVENTORY & GUDANG');
  assert.equal(resolveCanonicalSloc('marketing'), 'MARKETING SERVICE');
  assert.equal(resolveCanonicalSloc('radin'), 'RADIN MITRA LESTARI');

  // Seeds retain all 121 Material Management definitions with stock zeroed & movements cleared
  assert.equal(SEED_STATIONERY_ITEMS.length, 121);
  assert.ok(SEED_STATIONERY_ITEMS.every(x => x.opening_stock === 0 && x.current_stock === 0));
  assert.equal(SEED_STATIONERY_MOVEMENTS.length, 0);

  const baseBinder = SEED_STATIONERY_ITEMS.find(x => x.item_name === 'BINDER CLIP 155');
  const testItems = SEED_STATIONERY_ITEMS.map(x =>
    x.id === baseBinder.id ? { ...x, opening_stock: 2, current_stock: 2 } : x
  );
  const binder155 = testItems.find(x => x.id === baseBinder.id);
  assert.equal(binder155.current_stock, 2);

  // Attempting to take 3 when stock is 2 MUST fail
  assert.throws(() => {
    applyStationeryTransaction({
      items: testItems,
      ledger: [],
      tx: { tx_type: 'OUT', item_id: binder155.id, qty: 3, sloc_raw: 'HR GA' }
    });
  }, /Stok minus diblokir/);

  // Adjustment without notes MUST fail
  assert.throws(() => {
    applyStationeryTransaction({
      items: testItems,
      ledger: [],
      tx: { tx_type: 'ADJUSTMENT', item_id: binder155.id, qty: -1, notes: '' }
    });
  }, /catatan audit/);

  // Valid IN followed by OUT
  const afterIn = applyStationeryTransaction({
    items: testItems,
    ledger: [],
    tx: { tx_type: 'IN', item_id: binder155.id, qty: 5, sloc_raw: 'HR GA', tx_date: '2026-11-10', notes: 'PO ATK' }
  });
  assert.equal(afterIn.entry.balance_after, 7);

  const afterOut = applyStationeryTransaction({
    items: afterIn.items,
    ledger: afterIn.ledger,
    tx: { tx_type: 'OUT', item_id: binder155.id, qty: 3, sloc_raw: 'GUDANG', tx_date: '2026-11-15' }
  });
  assert.equal(afterOut.entry.sloc_canonical, 'INVENTORY & GUDANG');
  assert.equal(afterOut.entry.balance_after, 4);

  const rep = buildStationeryReports({ items: afterOut.items, ledger: afterOut.ledger, monthKey: '2026-11' });
  const repItem = rep.itemReports.find(r => r.id === binder155.id);
  assert.equal(repItem.inQty, 5);
  assert.equal(repItem.outQty, 3);
  assert.equal(repItem.closingStock, 4);
  assert.ok(['FAST', 'MEDIUM', 'SLOW', 'DEAD'].includes(repItem.movingClass));
});

test('normalizeOpsSettings enforces immutable safety locks on negative stock and unapproved cuti', () => {
  const s = normalizeOpsSettings({
    stationery: { allowNegativeStock: true, purchaseHorizon: '1m' },
    cuti: { autoConvertPendingToApproved: true, confirmationDaysThreshold: 45 },
    driver: { defaultMonthlyWage: 4000000, workingDayDivisor: 25 }
  });
  assert.equal(s.stationery.allowNegativeStock, false);
  assert.equal(s.cuti.autoConvertPendingToApproved, false);
  assert.equal(s.stationery.purchaseHorizon, '1m');
  assert.equal(s.cuti.confirmationDaysThreshold, 45);
  assert.equal(s.driver.defaultDailyWage, 160000);
  assert.equal(DEFAULT_OPS_SETTINGS.driver.defaultMonthlyWage, 3675000);
});

test('Driver Support/Indoor/Outdoor have independent 3-column signatories (including DIKETAHUI)', () => {
  const customSettings = normalizeOpsSettings({
    driver: {
      signatories: {
        support: { rightName: 'KEPALA SUPPORT BARU', rightTitle: 'MGR SUPPORT' },
        indoor: { rightName: 'KEPALA INDOOR BARU', rightTitle: 'KABAG INDOOR' },
        outdoor: { rightName: 'KEPALA OUTDOOR BARU', rightTitle: 'KADEPT OUTDOOR' }
      }
    }
  });

  assert.equal(customSettings.driver.signatories.support.rightName, 'KEPALA SUPPORT BARU');
  assert.equal(customSettings.driver.signatories.indoor.rightName, 'KEPALA INDOOR BARU');
  assert.equal(customSettings.driver.signatories.outdoor.rightName, 'KEPALA OUTDOOR BARU');

  const payroll = calculateDriverPayrollPeriod({
    monthKey: '2026-11',
    halfPeriod: 'P1',
    drivers: getEligibleDrivers(SEED_DRIVERS, customSettings),
    schedules: [],
    rawEvents: [],
    settings: customSettings
  });

  const supHtml = buildDeptPdfSheetHtml('Support', payroll, customSettings);
  const indHtml = buildDeptPdfSheetHtml('Indoor', payroll, customSettings);
  const outHtml = buildDeptPdfSheetHtml('Outdoor', payroll, customSettings);

  assert.ok(supHtml.includes('drv-pdf-footer-3'));
  assert.ok(supHtml.includes('KEPALA SUPPORT BARU'));
  assert.ok(!supHtml.includes('KEPALA INDOOR BARU'));
  assert.ok(indHtml.includes('drv-pdf-footer-3'));
  assert.ok(indHtml.includes('KEPALA INDOOR BARU'));
  assert.ok(outHtml.includes('drv-pdf-footer-3'));
  assert.ok(outHtml.includes('KEPALA OUTDOOR BARU'));
});

test('Staff PA (Pulang Awal) detection, 11-code Report Absensi totals, and Friday-Thursday Rp 10.000 Report Uang Makan', () => {
  assert.deepEqual(STAFF_ATTENDANCE_CODE_ORDER, ['H', 'S', 'I', 'A', 'T', 'PA', 'CT', 'CI', 'PC', 'L', 'DS']);
  assert.deepEqual(DEFAULT_STAFF_REPORT_TOTAL_COLUMNS, ['S', 'I', 'A', 'T', 'PA', 'CT', 'CI', 'PC', 'L', 'DS']);

  // Early departure >= 1 minute before schedule end -> PA
  const paHit = evaluateStaffDepartureStatus({ checkOutTime: '16:59:00', scheduleEnd: '17:00' });
  const paOk = evaluateStaffDepartureStatus({ checkOutTime: '16:59:30', scheduleEnd: '17:00' });
  const satPa = evaluateStaffDepartureStatus({ checkOutTime: '11:58:00', scheduleEnd: '12:00' });
  assert.equal(paHit.isEarlyLeave, true);
  assert.equal(paOk.isEarlyLeave, false);
  assert.equal(satPa.isEarlyLeave, true);

  // Weekly meal period anchored on any day snaps to Friday -> Thursday
  const mealWin = getWeeklyMealPeriodWindow('2026-11-10'); // Tuesday
  assert.equal(mealWin.startDate, '2026-11-06'); // Friday
  assert.equal(mealWin.endDate, '2026-11-12'); // Thursday
  assert.equal(mealWin.dates.length, 7);

  const ajis = SEED_STAFF_SAMPLES.find(e => e.employee_no === 'ST 130117'); // Pasuruan 07:30-17:00
  const events = [
    // 2026-11-06 Fri: on time + normal out -> H, gets Rp 10,000
    { employee_no: 'ST 130117', work_date: '2026-11-06', check_in: '07:25:00', check_out: '17:05:00', source_type: 'mitra_transaksi' },
    // 2026-11-07 Sat: late 07:35:59 (<6 min) + early out 11:50:00 -> T, Saturday < 15:00 gets Rp 0
    { employee_no: 'ST 130117', work_date: '2026-11-07', check_in: '07:35:59', check_out: '11:50:00', source_type: 'mitra_transaksi' },
    // 2026-11-09 Mon: on-time in + PA out 16:40:00 (>= 15:00) -> PA, gets Rp 10,000
    { employee_no: 'ST 130117', work_date: '2026-11-09', check_in: '07:28:00', check_out: '16:40:00', source_type: 'mitra_transaksi' },
    // 2026-11-10 Tue: late >= 6m 07:36:00 -> T, Rp 0 (no override)
    { employee_no: 'ST 130117', work_date: '2026-11-10', check_in: '07:36:00', check_out: '17:00:00', source_type: 'mitra_transaksi' },
    // 2026-11-11 Wed: late >= 6m 07:45:00 -> T, manual meal allow override -> Rp 10,000
    { employee_no: 'ST 130117', work_date: '2026-11-11', check_in: '07:45:00', check_out: '17:00:00', source_type: 'mitra_transaksi' }
  ];
  const reviews = [
    { employee_no: 'ST 130117', work_date: '2026-11-12', final_code: 'CT', is_confirmed: true }
  ];
  const mealOverrides = [
    { employee_no: 'ST 130117', work_date: '2026-11-11', eligible: true, reason: 'Tugas luar pagi' }
  ];

  const attReport = processStaffAttendancePeriod({
    periodKey: '2026-11', // 2026-11-06..2026-12-05 covers 2026-11-06..12
    employees: [ajis],
    rawEvents: events,
    existingReviews: reviews,
    mealOverrides
  });
  const sum = attReport.summaries[0];
  assert.equal(sum.counts.H, 1);
  assert.equal(sum.counts.T, 3);
  assert.equal(sum.counts.PA, 1);
  assert.equal(sum.counts.CT, 1);
  assert.equal(sum.counts.L, 0, 'Sunday must be OFF and excluded from L (Diliburkan) total');
  assert.equal(sum.days.find(d => d.work_date === '2026-11-08').code, 'OFF'); // Sunday

  const mealReport = processStaffMealAllowanceReport({
    anchorDateIso: '2026-11-06',
    employees: [ajis],
    rawEvents: events,
    existingReviews: reviews,
    mealOverrides
  });
  assert.equal(mealReport.dailyAmount, 10000);
  // Eligible days: Nov 6 (H on time + >= 15:00), Nov 9 (PA on time + >= 15:00), Nov 11 (manual allow) = 3 days (Saturday < 15:00 = Rp 0)
  assert.equal(mealReport.rows[0].totalEligibleDays, 3);
  assert.equal(mealReport.rows[0].totalAmount, 30000);

  // Mon-Fri check-out < 15:00 forfeits meal allowance even when on time
  const weekdayForfeit = resolveStaffDayMealEligibility({
    workDate: '2026-11-09',
    attCode: 'PA',
    checkIn: '07:20:00',
    checkOut: '14:55:00',
    arrivalEval: { getsMealAllowance: true }
  });
  assert.equal(weekdayForfeit.eligible, false);
  assert.equal(weekdayForfeit.amount, 0);

  // Saturday check-out >= 15:00 grants Rp 7,500
  const satEligible = resolveStaffDayMealEligibility({
    workDate: '2026-11-07',
    attCode: 'H',
    checkIn: '07:25:00',
    checkOut: '15:00:00'
  });
  assert.equal(satEligible.eligible, true);
  assert.equal(satEligible.amount, 7500);

  // Staff overtime Ekstra Meal triggers when working >= 2h past anchor (17:00 weekday -> 6k/6k/8k/10k)
  const staffOtReport = processStaffMealAllowanceReport({
    anchorDateIso: '2026-11-06',
    employees: [ajis],
    rawEvents: [
      { employee_no: 'ST 130117', work_date: '2026-11-06', check_in: '07:25:00', check_out: '21:10:00', source_type: 'mitra_transaksi' }
    ]
  });
  const friDay = staffOtReport.rows[0].days.find(d => d.work_date === '2026-11-06');
  assert.equal(friDay.ekstraMealAmount, 12000); // 4h10m OT -> 6000 + 6000
  assert.equal(staffOtReport.rows[0].totalCombinedAmount, 22000);
});

test('Staff selected-date pending counter counts single date instead of full period, and Driver PDF uses Kekurangan Gaji Periode Lalu', () => {
  const sampleStaff = SEED_STAFF_SAMPLES.slice(0, 10);
  const processed = processStaffAttendancePeriod({
    periodKey: '2026-10',
    employees: sampleStaff,
    rawEvents: [
      { employee_no: sampleStaff[0].employee_no, work_date: '2026-11-02', check_in: '07:20:00', check_out: '17:05:00' }
    ],
    calendarDays: [{ cal_date: '2026-11-01', day_type: 'WEEKEND' }]
  });

  const focusDate = resolveDefaultStaffFocusDate({
    windowDates: processed.window.dates,
    dayMeta: processed.dayMeta,
    rawEvents: [{ work_date: '2026-11-02' }]
  });
  assert.equal(focusDate, '2026-11-02');
  const pendingForDay = countPendingStaffForSelectedDate({
    summaries: processed.summaries,
    focusDate
  });
  // 10 employees, 1 punched cleanly -> 9 pending on that single date (NOT 9 * 27 days)
  assert.equal(pendingForDay, 9);

  // Driver report sheet label uses Kekurangan Gaji Periode Lalu
  const payroll = calculateDriverPayrollPeriod({
    monthKey: '2026-11',
    halfPeriod: 'P1',
    drivers: getEligibleDrivers(SEED_DRIVERS, DEFAULT_OPS_SETTINGS),
    schedules: [],
    rawEvents: [],
    settings: DEFAULT_OPS_SETTINGS
  });
  const html = buildDeptPdfSheetHtml('Support', payroll, DEFAULT_OPS_SETTINGS);
  assert.ok(html.includes('KEKURANGAN<br>GAJI PERIODE LALU'));
});

test('Stationery multi-item batch input, 5-digit Material/3-digit Dept codes, Report ATK charts, and Purchase Plan Suggestions work accurately', () => {
  // Material 5-digit code & Dept 3-digit code helpers
  assert.equal(normalizeMaterialCode('ATK-007'), '10007');
  assert.equal(generateNextMaterialCode([{ item_code: '10001' }, { item_code: '10121' }]), '10122');
  const normItems = normalizeStationeryItems(SEED_STATIONERY_ITEMS);
  assert.equal(normItems.length, 121);
  assert.ok(normItems.every(it => /^\d{5}$/.test(it.item_code)));
  const pen = normItems.find(it => /BOLPOINT/i.test(it.item_name));
  assert.equal(pen.purchase_unit, 'PACK');

  const normDepts = normalizeStationeryDepartments([]);
  assert.equal(normDepts.length, 15);
  assert.ok(normDepts.every(d => /^\d{3}$/.test(d.dept_code)));
  assert.equal(generateNextDepartmentCode(normDepts), '116');

  // Multi-item batch commit for one date + type + department with optional empty notes
  const itemA = normItems[0];
  const itemB = normItems[1];
  const stocked = applyStationeryBatchTransactions({
    items: normItems,
    ledger: [],
    txDate: '2026-11-05',
    txType: 'IN',
    department: 'HR GA',
    rows: [
      { item_id: itemA.id, qty: 12, notes: '' },
      { item_id: itemB.id, qty: 8, notes: '' }
    ]
  });
  assert.equal(stocked.entries.length, 2);
  assert.equal(stocked.entries[0].reference_no, '');
  assert.equal(stocked.entries[1].notes, '');

  const batchOut = applyStationeryBatchTransactions({
    items: stocked.items,
    ledger: stocked.ledger,
    txDate: '2026-11-10',
    txType: 'OUT',
    department: 'HR GA',
    rows: [
      { item_id: itemA.id, qty: 5, notes: 'Pengambilan rutin' },
      { item_id: itemB.id, qty: 2, notes: '' }
    ]
  });
  assert.equal(batchOut.entries.length, 2);

  // Report ATK: stockPeriodik, deptOutReport, favoriteItems, sliceTopFavoriteItems
  const reports = buildStationeryReports({ items: batchOut.items, ledger: batchOut.ledger, monthKey: '2026-11' });
  const topA = reports.favoriteItems[0];
  assert.equal(topA.id, itemA.id);
  assert.equal(topA.totalOut, 5);
  assert.equal(topA.byDept['HR GA'], 5);
  assert.equal(reports.stockPeriodik.find(r => r.id === itemA.id).inQty, 12);
  assert.equal(reports.stockPeriodik.find(r => r.id === itemA.id).outQty, 5);
  assert.equal(sliceTopFavoriteItems(reports.favoriteItems, 10).length, 10);
  assert.equal(sliceTopFavoriteItems(reports.favoriteItems, 'ALL').length, 121);

  // Chart series share consistent Rank item order and multiple-of-10 Y axis
  const chartData = buildDepartmentUsageChartData({
    favoriteItems: reports.favoriteItems,
    topN: 10,
    scopeMode: 'both',
    scaleMax: 0
  });
  assert.equal(chartData.scaleMax, 10);
  assert.deepEqual(chartData.ticks, [0, 2, 4, 6, 8, 10]);
  assert.equal(chartData.globalSeries.key, 'GLOBAL');
  assert.equal(chartData.globalSeries.bars[0].item_id, itemA.id);
  assert.equal(chartData.departmentSeries[0].bars[0].item_id, itemA.id); // Same Rank #1 order in HR GA chart

  // Purchase Plan Window: Weekly (Sun-Sat), Bi-Weekly (Sun-Sat +13d), Monthly (1st-last of next month)
  const wWin = computeNextPurchasePlanWindow('1w', '2026-11-24'); // Tue Nov 24 -> next Sun Nov 29..Sat Dec 05
  assert.equal(wWin.startDate, '2026-11-29');
  assert.equal(wWin.endDate, '2026-12-05');
  const bwWin = computeNextPurchasePlanWindow('2w', '2026-11-24');
  assert.equal(bwWin.startDate, '2026-11-29');
  assert.equal(bwWin.endDate, '2026-12-12');
  const mWin = computeNextPurchasePlanWindow('1m', '2026-11-24');
  assert.equal(mWin.startDate, '2026-12-01');
  assert.equal(mWin.endDate, '2026-12-31');

  // Purchase Plan Suggestion defaults & manual overrides
  const plan = buildPurchasePlanSuggestions({
    items: batchOut.items,
    ledger: batchOut.ledger,
    purchasePeriod: '1w',
    referenceDate: '2026-11-24',
    manualOverrides: {
      [itemA.id]: { minPurchase: 3, decisionQty: '5' }
    }
  });
  const planRowA = plan.rows.find(r => r.id === itemA.id);
  assert.equal(planRowA.rank, 1);
  assert.equal(planRowA.periodRequirement, Math.ceil(planRowA.periodRequirement));
  assert.equal(planRowA.minStock, planRowA.periodRequirement * 2);
  assert.equal(planRowA.minPurchase, 3);
  assert.equal(planRowA.decisionQty, '5');
  const planRowB = plan.rows.find(r => r.id === itemB.id);
  assert.equal(planRowB.minPurchase, 1);
  assert.equal(planRowB.decisionQty, '');
});

test('ATK Master & Stock Movement spreadsheet import computes chronological IN/OUT balances cleanly and flows into reports', () => {
  // Exact 7-column ATK Master Item & Stock Awal schema including warehouse capacity
  assert.deepEqual(STATIONERY_MASTER_IMPORT_HEADERS, [
    'Kode Material',
    'Nama Item',
    'Satuan',
    'Satuan Pembelian',
    'Konversi (1 Sat Beli =)',
    'Kapasitas Gudang',
    'Saldo Awal'
  ]);
  assert.deepEqual(Object.keys(STATIONERY_MASTER_SAMPLE_ROW), STATIONERY_MASTER_IMPORT_HEADERS);

  // 1. Parse and import Master ATK (Clean Replace) supporting both new 7-col headers and legacy aliases
  const rawMaster = [
    { 'Kode Material': '10001', 'Nama Item': 'BOLPOINT HITAM', 'Satuan': 'PCS', 'Satuan Pembelian': 'PACK', 'Konversi (1 Sat Beli =)': 36, 'Kapasitas Gudang': 250, 'Saldo Awal': 50 },
    { 'Kode Material': '', 'Nama Item': 'KERTAS HVS A4', 'Satuan': 'RIM', 'Satuan Minimal Pembelian': 'RIM', 'Konversi Satuan': 1, 'Saldo Awal': 5 }
  ];
  const parsedMaster = parseStationeryMasterImportRows(rawMaster);
  assert.equal(parsedMaster.errors.length, 0);
  assert.equal(parsedMaster.rows.length, 2);
  assert.equal(parsedMaster.rows[0].opening_stock, 50);
  assert.equal(parsedMaster.rows[0].conversion_qty, 36);
  assert.equal(parsedMaster.rows[0].warehouse_capacity, 250);
  assert.equal(parsedMaster.rows[1].warehouse_capacity, 0);

  const masterRes = importStationeryMasterDataset({
    existingItems: SEED_STATIONERY_ITEMS,
    existingLedger: [{ id: 'old-mv' }],
    parsedRows: parsedMaster.rows,
    replaceExisting: true
  });
  assert.equal(masterRes.items.length, 2);
  assert.equal(masterRes.ledger.length, 0);
  assert.equal(masterRes.items[0].warehouse_capacity, 250);
  assert.equal(masterRes.items[1].item_code, '10002');

  // 2. Parse and import chronological Stock Movements (mix of ISO, DD/MM/YYYY, Excel serial date, existing + new items, auto-seed opening stock)
  const rawMovements = [
    { Tanggal: '15/11/2026', Type: 'Barang Keluar', Departemen: 'PPC INDOOR', Item: 'BOLPOINT HITAM', Qty: 12, Satuan: 'PCS', Keterangan: 'Rutin' },
    { Tanggal: '2026-11-15', Type: 'Barang Masuk', Departemen: 'PURCHASING', Item: 'BOLPOINT HITAM', Qty: 20, Satuan: 'PCS', Keterangan: 'Masuk sama tanggal' },
    { Tanggal: 46331, Type: 'Barang Keluar', Departemen: 'HR GA', Item: 'KERTAS HVS A4', Qty: 8, Satuan: 'RIM', Keterangan: 'Exceeds opening -> auto seed 3' },
    { Tanggal: '2026-11-16', Type: 'OUT', Departemen: 'FINANCE', Item: 'CLIP BINDER NO 155', Qty: 6, Satuan: 'PACK', Keterangan: 'Item baru auto-create' }
  ];
  const parsedMv = parseStationeryMovementImportRows(rawMovements);
  assert.equal(parsedMv.errors.length, 0);
  assert.equal(parsedMv.rows.length, 4);
  // Same-date IN must sort before OUT
  assert.equal(parsedMv.rows[1].tx_date, '2026-11-15');
  assert.equal(parsedMv.rows[1].tx_type, 'IN');
  assert.equal(parsedMv.rows[2].tx_date, '2026-11-15');
  assert.equal(parsedMv.rows[2].tx_type, 'OUT');

  const mvRes = importStationeryMovementsDataset({
    items: masterRes.items,
    existingLedger: [],
    parsedRows: parsedMv.rows,
    replaceLedger: true,
    autoSeedOpeningIfShort: true
  });
  assert.equal(mvRes.importedEntries.length, 4);
  assert.equal(mvRes.createdItemsCount, 1);
  assert.equal(mvRes.autoSeededCount, 2); // KERTAS HVS A4 (+3) & CLIP BINDER (+6)

  const pen = mvRes.items.find(i => i.item_name === 'BOLPOINT HITAM');
  // Opening 50 + IN 20 - OUT 12 = 58
  assert.equal(pen.current_stock, 58);

  const paper = mvRes.items.find(i => i.item_name === 'KERTAS HVS A4');
  // Opening auto-seeded 5+3=8, OUT 8 => closing 0
  assert.equal(paper.opening_stock, 8);
  assert.equal(paper.current_stock, 0);

  // Check downstream reports
  const rep = buildStationeryReports({ items: mvRes.items, ledger: mvRes.ledger, monthKey: '2026-11' });
  assert.equal(rep.totals.totalIn, 20);
  assert.equal(rep.totals.totalOut, 26);
  const favTop = rep.favoriteItems[0];
  assert.equal(favTop.item_name, 'BOLPOINT HITAM');
  assert.equal(favTop.totalOut, 12);

  const chart = buildDepartmentUsageChartData({ favoriteItems: rep.favoriteItems, topN: 10 });
  assert.equal(chart.globalSeries.bars[0].qty, 12);

  const plan = buildPurchasePlanSuggestions({ items: mvRes.items, ledger: mvRes.ledger, purchasePeriod: '1w', referenceDate: '2026-11-24' });
  assert.ok(plan.rows.length >= 2);
  assert.ok(plan.rows[0].deficit >= plan.rows[1].deficit, 'Purchase plan must be sorted by purchase priority deficit descending');
  assert.ok(plan.rows[0].periodRequirement >= 1);
  // Verify Master ATK conversion ('Konversi Satuan') & Purchase Plan convertedDecisionQty
  const rawConvMaster = [
    { 'Kode Material': '10001', 'Nama Item': 'BOLPOINT HITAM', 'Satuan': 'PCS', 'Satuan Minimal Pembelian': 'PACK', 'Konversi Satuan': 36, 'Stock Awal': 0, 'Min Stock': 10 }
  ];
  const parsedConv = parseStationeryMasterImportRows(rawConvMaster);
  assert.equal(parsedConv.errors.length, 0);
  assert.equal(parsedConv.rows[0].conversion_qty, 36);
  const convRes = importStationeryMasterDataset({
    existingItems: [],
    existingLedger: [],
    parsedRows: parsedConv.rows,
    replaceExisting: true
  });
  assert.equal(convRes.items[0].conversion_qty, 36);
  const convPlan = buildPurchasePlanSuggestions({
    items: convRes.items,
    ledger: [],
    purchasePeriod: '1w',
    referenceDate: '2026-11-24',
    manualOverrides: {
      [convRes.items[0].id]: { minPurchase: 1, decisionQty: '2' }
    }
  });
  assert.equal(convPlan.rows[0].conversionQty, 36);
  assert.equal(convPlan.rows[0].convertedDecisionQty, 72);
});

test('Cache worker and HTML entrypoints stay synchronized on build 20261124-hrga-workspace-22 without cache-first JS traps', () => {
  const swText = fs.readFileSync('sw.js', 'utf8');
  const htmlText = fs.readFileSync('index.html', 'utf8');
  const cacheText = fs.readFileSync('assets/js/cache.js', 'utf8');
  assert.ok(swText.includes("const BUILD = '20261124-hrga-workspace-22';"));
  assert.ok(htmlText.includes("const BUILD = '20261124-hrga-workspace-22';"));
  assert.ok(cacheText.includes("APP_BUILD = '20261124-hrga-workspace-22';"));
  assert.ok(!swText.includes('isImmutableVersioned'), 'sw.js must not cache-first JS/CSS files');
});

test('Flexible Uang Makan rules and per-person standing exceptions work accurately across day types and Ekstra Meal OT', () => {
  const baseAtt = DEFAULT_OPS_SETTINGS.attendance;

  // Master toggle disables all meal allowances
  const disabledRes = resolveStaffDayMealEligibility({
    workDate: '2026-11-04',
    checkIn: '07:20:00',
    checkOut: '16:30:00',
    employee: { employee_no: 'ST 1001', full_name: 'BUDI' },
    settings: { attendance: { ...baseAtt, mealAllowanceEnabled: false } }
  });
  assert.equal(disabledRes.eligible, false);
  assert.equal(disabledRes.amount, 0);

  // Holiday work meal enabled grants configured holiday rate
  const holMeal = resolveStaffDayMealEligibility({
    workDate: '2026-11-10',
    isOffDay: true,
    checkIn: '07:25:00',
    checkOut: '15:00:00',
    employee: { employee_no: 'ST 1001', full_name: 'BUDI' },
    settings: { attendance: { ...baseAtt, holidayMealEnabled: true, holidayMealAmount: 15000 } }
  });
  assert.equal(holMeal.eligible, true);
  assert.equal(holMeal.amount, 15000);

  // Early leave forfeit can be toggled off flexibly
  const earlyDepEval = evaluateStaffDepartureStatus({
    checkOutTime: '15:30:00',
    scheduleEnd: '16:00',
    workDate: '2026-11-04',
    settings: { attendance: { ...baseAtt, earlyLeaveMealForfeitEnabled: false } }
  });
  assert.equal(earlyDepEval.isEarlyLeave, true);
  const earlyAllowed = resolveStaffDayMealEligibility({
    workDate: '2026-11-04',
    checkIn: '07:20:00',
    checkOut: '15:30:00',
    departureEval: earlyDepEval,
    employee: { employee_no: 'ST 1001', full_name: 'BUDI' },
    settings: { attendance: { ...baseAtt, earlyLeaveMealForfeitEnabled: false } }
  });
  assert.equal(earlyAllowed.eligible, true);
  assert.equal(earlyAllowed.amount, 10000);

  // Saturday cutoff requirement can be disabled, OR Saturday meal disabled entirely
  const satNoCutoff = resolveStaffDayMealEligibility({
    workDate: '2026-11-07',
    checkIn: '07:20:00',
    checkOut: '12:30:00',
    employee: { employee_no: 'ST 1001', full_name: 'BUDI' },
    settings: { attendance: { ...baseAtt, saturdayMealRequireCutoff: false } }
  });
  assert.equal(satNoCutoff.eligible, true);
  assert.equal(satNoCutoff.amount, 7500);

  const satOff = resolveStaffDayMealEligibility({
    workDate: '2026-11-07',
    checkIn: '07:20:00',
    checkOut: '15:30:00',
    employee: { employee_no: 'ST 1001', full_name: 'BUDI' },
    settings: { attendance: { ...baseAtt, saturdayMealEnabled: false } }
  });
  assert.equal(satOff.eligible, false);
  assert.equal(satOff.amount, 0);

  // Standing per-person exceptions: 'none' (excluded) and 'custom_amount' (different weekday/Saturday rate)
  const flexSettings = normalizeOpsSettings({
    attendance: {
      ekstraMealMinHours: 3,
      mealExceptions: [
        { employeeNo: 'ST 9001', fullName: 'NO MEAL PERSON', mode: 'none', includeEkstraMeal: false, reason: 'Catering khusus' },
        { employeeNo: 'ST 9002', fullName: 'VIP MEAL PERSON', mode: 'custom_amount', weekdayAmount: 25000, saturdayAmount: 20000, includeEkstraMeal: true, reason: 'Tarif lapangan' }
      ]
    }
  });

  const excludedStaff = { id: 'e-exc1', employee_no: 'ST 9001', full_name: 'NO MEAL PERSON', department: 'STAFF', home_base: 'PASURUAN', employment_status: 'TETAP' };
  const customStaff = { id: 'e-exc2', employee_no: 'ST 9002', full_name: 'VIP MEAL PERSON', department: 'STAFF', home_base: 'PASURUAN', employment_status: 'TETAP' };

  // Friday 2026-11-06 -> Thursday 2026-11-12 weekly window (includes Saturday 2026-11-07)
  const report = processStaffMealAllowanceReport({
    anchorDateIso: '2026-11-06',
    employees: [excludedStaff, customStaff],
    rawEvents: [
      { employee_no: 'ST 9001', work_date: '2026-11-06', check_in: '07:20:00', check_out: '20:30:00' },
      { employee_no: 'ST 9002', work_date: '2026-11-06', check_in: '07:20:00', check_out: '20:30:00' },
      { employee_no: 'ST 9002', work_date: '2026-11-07', check_in: '07:20:00', check_out: '15:30:00' }
    ],
    settings: flexSettings
  });

  const rowExcluded = report.rows.find(r => r.employee_no === 'ST 9001');
  const rowCustom = report.rows.find(r => r.employee_no === 'ST 9002');
  assert.equal(rowExcluded.totalEligibleDays, 0);
  assert.equal(rowExcluded.totalAmount, 0);
  assert.equal(rowExcluded.totalEkstraMealAmount, 0);
  assert.equal(rowCustom.totalEligibleDays, 2);
  assert.equal(rowCustom.totalAmount, 45000); // 25,000 Friday + 20,000 Saturday
  // Friday 17:00 -> 20:30 = 3.5h >= min 3h => 6,000; Saturday 15:30 < 17:00 Ekstra Meal anchor => 0
  assert.equal(rowCustom.totalEkstraMealAmount, 6000);
  const satRowCustom = rowCustom.days.find(d => d.work_date === '2026-11-07');
  assert.equal(satRowCustom?.ekstraMealAmount, 0);

  // Ekstra Meal threshold configurable
  assert.equal(calculateEkstraMeal(2.5, { ekstraMealMinHours: 3 }), 0);
  assert.equal(calculateEkstraMeal(3, { ekstraMealMinHours: 3 }), 6000);
  assert.equal(calculateEkstraMeal(4, { ekstraMealEnabled: false }), 0);
});

test('Driver Salary Report printout wraps SUMMARY and section labels in yellow stabilo highlight', () => {
  const payroll = calculateDriverPayrollPeriod({
    monthKey: '2026-11',
    halfPeriod: 'P1',
    drivers: getEligibleDrivers(SEED_DRIVERS, DEFAULT_OPS_SETTINGS),
    schedules: [],
    rawEvents: [],
    settings: DEFAULT_OPS_SETTINGS
  });

  const deptHtml = buildDeptPdfSheetHtml('Indoor', payroll, DEFAULT_OPS_SETTINGS);
  assert.ok(deptHtml.includes('<span class="drv-section-highlight" style="background:#ffff00 !important">INDOOR</span>'));

  const sumHtml = buildSummaryPdfSheetHtml(payroll, DEFAULT_OPS_SETTINGS);
  assert.ok(sumHtml.includes('<span class="drv-section-highlight" style="background:#ffff00 !important">SUMMARY</span>'));

  const customHighlightSettings = normalizeOpsSettings({ driver: { sectionHighlightColor: '#fde047' } });
  const customHtml = buildDeptPdfSheetHtml('Support', payroll, customHighlightSettings);
  assert.ok(customHtml.includes('<span class="drv-section-highlight" style="background:#fde047 !important">SUPPORT</span>'));
});

test('ATK Plan Purchase Requisition frequency classification, non-zero + manual rows, draft headers, and 2-part print split', () => {
  // Default rank frequency tiers: 1-10 Very Fast, 11-30 Fast, 31-50 Slow, 51+ Very Slow
  assert.equal(classifyPurchasePlanFrequency(1), 'Very Fast Moving');
  assert.equal(classifyPurchasePlanFrequency(10), 'Very Fast Moving');
  assert.equal(classifyPurchasePlanFrequency(11), 'Fast Moving');
  assert.equal(classifyPurchasePlanFrequency(30), 'Fast Moving');
  assert.equal(classifyPurchasePlanFrequency(31), 'Slow Moving');
  assert.equal(classifyPurchasePlanFrequency(50), 'Slow Moving');
  assert.equal(classifyPurchasePlanFrequency(51), 'Very Slow Moving');

  // Configurable rank cutoffs and labels
  const customStk = normalizeOpsSettings({
    stationery: {
      frequencyTiers: {
        veryFastMaxRank: 5,
        veryFastLabel: 'Ultra Fast',
        fastMaxRank: 15,
        fastLabel: 'Regular Fast'
      }
    }
  }).stationery;
  assert.equal(classifyPurchasePlanFrequency(5, customStk), 'Ultra Fast');
  assert.equal(classifyPurchasePlanFrequency(6, customStk), 'Regular Fast');

  // Non-zero suggestion filtering + manual item addition
  const baseRows = [
    { id: 'i1', rank: 1, item_code: '10001', item_name: 'KERTAS A4', unit: 'RIM', purchase_unit: 'RIM', conversion_qty: 1, current_stock: 2, periodRequirement: 8, minStock: 16, deficit: 14, minPurchase: 1, decisionQty: '14', convertedDecisionQty: 14 },
    { id: 'i2', rank: 14, item_code: '10002', item_name: 'BOLPOINT HITAM', unit: 'PCS', purchase_unit: 'PACK', conversion_qty: 12, current_stock: 24, periodRequirement: 6, minStock: 12, deficit: 0, minPurchase: 1, decisionQty: '', convertedDecisionQty: 0 },
    { id: 'i3', rank: 52, item_code: '10003', item_name: 'MAP PLASTIK', unit: 'PCS', purchase_unit: 'PCS', conversion_qty: 1, current_stock: 20, periodRequirement: 0, minStock: 0, deficit: 0, minPurchase: 1, decisionQty: '', convertedDecisionQty: 0 }
  ];

  const reqOnlyNonZero = buildPurchaseRequisitionWorkspaceRows({ planRows: baseRows, manualItemIds: [] });
  assert.deepEqual(reqOnlyNonZero.rows.map(r => r.id), ['i1', 'i2']);
  assert.deepEqual(reqOnlyNonZero.availableToAdd.map(r => r.id), ['i3']);

  const reqWithManual = buildPurchaseRequisitionWorkspaceRows({ planRows: baseRows, manualItemIds: ['i3'] });
  assert.deepEqual(reqWithManual.rows.map(r => r.id), ['i1', 'i2', 'i3']);
  assert.equal(reqWithManual.rows[2].isManualAdded, true);

  // Draft code sequence increment
  assert.equal(buildNextPrDraftCode([], 'PR-ATK', '2026-11-25'), 'PR-ATK-202611-001');
  assert.equal(
    buildNextPrDraftCode([{ draftCode: 'PR-ATK-202611-001' }, { draftCode: 'PR-ATK-202611-004' }], 'PR-ATK', '2026-11-25'),
    'PR-ATK-202611-005'
  );

  // Print dataset splits Page 1 (strictly Purchase Qty Decision > 0) vs Lampiran (all non-zero + manual rows)
  const annotatedRows = reqWithManual.rows.map((r, idx) => ({
    ...r,
    purchaseUnit: r.purchase_unit,
    frequency: classifyPurchasePlanFrequency(r.rank),
    note: idx === 0 ? 'Stok habis awal bulan' : ''
  }));
  const printData = buildPurchaseRequisitionPrintData({
    reqRows: annotatedRows,
    stationerySettings: DEFAULT_OPS_SETTINGS.stationery,
    draft: {
      draftCode: 'PR-ATK-202611-001',
      title: 'Pengadaan Mingguan',
      docDate: '2026-11-25',
      preparedBy: { name: 'Ayuk Nur Khotifah', title: 'HR & GA Admin' },
      approvedBy: { name: 'Samsul Hariyadi', title: 'HR & GA Manager' }
    }
  });
  assert.equal(printData.purchaseItems.length, 1);
  assert.equal(printData.purchaseItems[0].item_code, '10001');
  assert.equal(printData.purchaseItems[0].currentStock, 2);
  assert.equal(printData.purchaseItems[0].baseUnit, 'RIM');
  assert.equal(printData.purchaseItems[0].purchaseQty, 14);
  assert.equal(printData.attachmentItems.length, 3);
  assert.equal(printData.attachmentItems[0].note, 'Stok habis awal bulan');
  assert.equal(printData.meta.signatureLayout, 'columns');
  assert.equal(printData.meta.preparedBy.name, 'Ayuk Nur Khotifah');
  assert.equal(printData.meta.approvedBy.name, 'Samsul Hariyadi');
});

test('PR Frequency uses global Rank (favRank) rather than deficit urgency Priority, and UI/Print/Settings contracts hold', () => {
  // Build 55 items: item_01 is heavily used (favRank #1) with ample stock -> low deficit priority;
  // item_55 is rarely used (favRank #55) with 0 stock -> high deficit priority (#1 when sorted by deficit)
  const items = Array.from({ length: 55 }, (_, i) => ({
    id: `stk-${i + 1}`,
    item_code: String(10001 + i),
    item_name: `ATK ITEM ${String(i + 1).padStart(2, '0')}`,
    unit: 'PCS',
    purchase_unit: 'PCS',
    conversion_qty: 1,
    opening_stock: i === 54 ? 0 : 1000,
    current_stock: i === 54 ? 0 : 1000
  }));

  const ledger = [
    // Item 1 used 200 times -> Rank #1 globally, ample stock 1000 -> deficit 0
    { item_id: 'stk-1', tx_type: 'OUT', tx_date: '2026-11-05', qty: 200, sloc_canonical: 'HR GA' },
    // Items 2..54 used decreasing amounts 150..98, ample stock 1000 -> deficit 0
    ...Array.from({ length: 53 }, (_, k) => ({
      item_id: `stk-${k + 2}`,
      tx_type: 'OUT',
      tx_date: '2026-11-05',
      qty: 150 - k,
      sloc_canonical: 'HR GA'
    })),
    // Item 55 used 10 times -> Rank #55 globally, 0 stock -> deficit > 0 -> Priority #1
    { item_id: 'stk-55', tx_type: 'OUT', tx_date: '2026-11-05', qty: 10, sloc_canonical: 'HR GA' }
  ];

  const plan = buildPurchasePlanSuggestions({
    items,
    ledger,
    purchasePeriod: '1w',
    referenceDate: '2026-11-24'
  });

  const prio1Row = plan.rows[0];
  assert.equal(prio1Row.id, 'stk-55');
  assert.equal(prio1Row.priority, 1);
  assert.equal(prio1Row.favRank, 55);
  assert.equal(prio1Row.frequency, 'Very Slow Moving');

  const topUsageRow = plan.rows.find(r => r.id === 'stk-1');
  assert.equal(topUsageRow.favRank, 1);
  assert.ok(topUsageRow.priority > 1);
  assert.equal(topUsageRow.frequency, 'Very Fast Moving');

  // Verify Dashboard removes Needs Attention panel while restoring crisp light workspace and keeping Dashboard hero/cards non-bright with eye-catching attention indicators
  const adminText = readAdminBundleText();
  assert.ok(!adminText.includes('dashboard-attention-panel'), 'Needs Attention panel must be removed from Dashboard');
  assert.ok(!adminText.includes('Needs Attention'), 'Needs Attention heading must be removed from Dashboard');

  const cssText = fs.readFileSync('assets/css/workspace.css', 'utf8');
  assert.ok(!cssText.includes('color-scheme: dark;'), 'Workspace shell must keep crisp light theme');
  assert.ok(cssText.includes('.dash-module-box.has-attention') && cssText.includes('.dash-module-att-badge'), 'Dashboard cards must style high-visibility attention indicators');
  assert.ok(cssText.includes('.icon-btn.print-doc-btn-lit'), 'Application Print buttons must include illuminated styling');

  // Verify Plan PR UI has only 3 streamlined controls, Current Stock after Nama Item, and 2-column signatures
  const opsViewsText = readOpsBundleText();
  assert.ok(opsViewsText.includes('atk-pr-controls-grid'), 'Plan PR must use compact 3-control grid');
  assert.ok(!opsViewsText.includes('id="pr-prep-name"'), 'Signatory configuration must live in System Settings, not inside Plan PR');
  assert.ok(!opsViewsText.includes('id="pr-draft-code"'), 'Draft config inputs must not clutter Plan PR workspace');
  assert.ok(opsViewsText.includes("renderSigSelector('sig-pr-l'") && opsViewsText.includes("renderSigSelector('sig-pr-r'"), 'System Settings must host 2-column PR signatories');
  assert.match(
    opsViewsText,
    /Priority<\/th>\s*<th[^>]*>Nama Item<\/th>\s*<th[^>]*>Stok Saat ini<\/th>\s*<th[^>]*>\$\{esc\(plan\.window\.requirementColumnLabel\)\}<\/th>\s*<th[^>]*>Stok Minimal<\/th>\s*<th[^>]*>Kapasitas Gudang<\/th>\s*<th[^>]*>Satuan<\/th>\s*<th[^>]*>Saran Pembelian \(Qty\)<\/th>\s*<th[^>]*>Satuan Pembelian<\/th>\s*<th[^>]*>Keterangan<\/th>\s*<th[^>]*>Keputusan Pembelian<\/th>\s*<th[^>]*>Satuan<\/th>/,
    'Plan PR table must align with Purchase Plan Suggestion columns plus Keputusan Pembelian and Satuan'
  );
  assert.ok(!opsViewsText.includes('atk-pr-sig-stacked'), 'PR print signatures must always sit side-by-side (Left Dibuat oleh, Right Menyetujui)');
});

test('Dashboard renders 6 module boxes and supports Lead Register & Invited Edit/Delete plus lit Application Print buttons', async () => {
  const adminText = readAdminBundleText();
  assert.ok(adminText.includes('dash_recruitment_grads_1795673203042.jpg'));
  assert.ok(adminText.includes('dash_pkwt_contracts_1795673205288.jpg'));
  assert.ok(adminText.includes('dash_staff_bright_1795673204438.jpg'));
  assert.ok(adminText.includes('dash_drivers_bus_park_1795673204702.jpg'));
  assert.ok(adminText.includes('dash_vehicle_supercar_1795673204825.jpg'));
  assert.ok(adminText.includes('dash_atk_stationery_1795673206455.jpg'));
  assert.ok(adminText.includes("targetView: 'contracts'"));
  assert.ok(adminText.includes("targetView: 'stationeryReports'"));
  assert.ok(!adminText.includes('dash-pulse-strip') && !adminText.includes('Active Workforce'), 'Operational snapshot strip must be removed from Dashboard');
  assert.ok(adminText.includes('dash-module-glass'), 'Dashboard must render glass module cards');

  // Lead Register must include Actions column with Edit & Delete controls (and never Remarks)
  assert.ok(adminText.includes('data-stage1-edit=') && adminText.includes('data-stage1-delete='), 'Lead Register must render Edit and Delete actions');
  assert.ok(adminText.includes('openStage1LeadModal'), 'Lead Register Edit must open openStage1LeadModal');

  // Invited must render Edit & Delete for every row (manual and auto-derived)
  assert.ok(adminText.includes('data-inv-edit="${esc(row.rowKey)}"') && adminText.includes('data-inv-delete="${esc(row.rowKey)}"'), 'Invited rows must always provide Edit and Delete actions');

  // Application Print Documents button must carry illuminated class synced with Stage pill tone
  assert.ok(adminText.includes('class="icon-btn print-doc-btn-lit ${esc(progress.tone || \'blue\')}"'), 'Application Print Documents button must carry lit stage-matched class');

  // Verify buildInvitedCandidatesViewRows honors dismissedKeys cleanly
  const { buildInvitedCandidatesViewRows } = await import('../assets/js/workspace-logic.js');
  const rows = buildInvitedCandidatesViewRows({
    manualInvites: [],
    applicants: [
      { id: 'a1', full_name: 'Candidate One', position: 'CNC', stage: 'hired', created_at: '2026-11-20T00:00:00Z' },
      { id: 'a2', full_name: 'Candidate Two', position: 'Spray', stage: 'application_submitted', created_at: '2026-11-21T00:00:00Z' }
    ],
    stage1Leads: [
      { id: 's1', full_name: 'Lead One', position: 'Las', source: 'Jobstreet', created_at: '2026-11-22T00:00:00Z' }
    ],
    dismissedKeys: ['app:a1', 'stage1:s1']
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].rowKey, 'app:a2');
});

test('Driver schedule import parser & department-separated meal report + print-only Global', async () => {
  const { buildDriverReferenceRows, parseDriverScheduleImportRows } = await import('../assets/js/driver-logic.js');
  const { processStaffMealAllowanceReport, groupMealReportByDepartment } = await import('../assets/js/attendance-logic.js');

  const employees = [
    { id: 'emp-drv-1', employee_no: 'DRV-001', full_name: 'Samsul Hadi', department: 'GA', position: 'SOPIR', status: 'Active' },
    { id: 'emp-s1', employee_no: 'STF-001', full_name: 'Rina Sari', department: 'Produksi', position: 'Operator', status: 'Active' },
    { id: 'emp-s2', employee_no: 'STF-002', full_name: 'Budianto', department: 'Warehouse', position: 'Admin', status: 'Active' },
    { id: 'emp-s3', employee_no: 'STF-003', full_name: 'Noname', department: '', position: 'Helper', status: 'Active' }
  ];

  const driverRefs = buildDriverReferenceRows(employees, { activeDrivers: [] });
  assert.ok(driverRefs.some(r => r.Nama_Driver === 'Samsul Hadi' && r.NIK === 'DRV-001'));

  const { rows: parsedSchedules, errors } = parseDriverScheduleImportRows([
    {
      Tanggal: '2026-11-24',
      NIK: 'DRV-001',
      Departemen: 'indoor',
      Kegiatan: 'Antar Direksi ke Surabaya',
      Jam_Mulai: '08:00',
      Jam_Selesai: '12:30',
      Sampai_Pulang: 'Ya',
      Catatan: 'Rapat Klien'
    },
    {
      Tanggal: '2026-11-24',
      Nama_Driver: 'Samsul Hadi',
      Departemen: 'Indoor',
      Kegiatan: 'Jemput Tamu Bandara',
      Jam_Mulai: '13:30',
      Jam_Selesai: '16:00',
      Sampai_Pulang: 'Tidak',
      Catatan: ''
    }
  ], employees, { activeDrivers: [] });

  assert.equal(errors.length, 0);
  assert.equal(parsedSchedules.length, 1);
  assert.equal(parsedSchedules[0].employee_no, 'DRV-001');
  assert.equal(parsedSchedules[0].section, 'Indoor');
  assert.equal(parsedSchedules[0].activities.length, 2);
  assert.equal(parsedSchedules[0].activities[0].is_until_home, true);
  assert.equal(parsedSchedules[0].activities[1].is_until_home, false);

  const rawEvents = [
    { employee_no: 'STF-001', work_date: '2026-11-02', check_in: '07:20:00', check_out: '19:30:00', source_type: 'presensi', source_status: 'H' },
    { employee_no: 'STF-002', work_date: '2026-11-02', check_in: '07:25:00', check_out: '17:00:00', source_type: 'presensi', source_status: 'H' },
    { employee_no: 'STF-003', work_date: '2026-11-02', check_in: '07:25:00', check_out: '17:00:00', source_type: 'presensi', source_status: 'H' }
  ];
  const mealRep = processStaffMealAllowanceReport({
    anchorDateIso: '2026-11-05',
    employees: employees.slice(1),
    rawEvents
  });
  const grouped = groupMealReportByDepartment(mealRep);
  assert.equal(grouped.departments.length, 3);
  assert.equal(grouped.departments[0].department, 'PRODUKSI');
  assert.equal(grouped.departments[1].department, 'WAREHOUSE');
  assert.equal(grouped.departments[2].department, 'TANPA DEPARTEMEN');
  assert.ok(grouped.global.grandTotalCombinedAmount > 0);
  assert.equal(
    grouped.departments.reduce((s, d) => s + d.totalCombinedAmount, 0),
    grouped.global.grandTotalCombinedAmount
  );

  // Check UI separation: screen renders stf-meal-dept-card without global screen table; Global is print-only
  const opsViewsText = readOpsBundleText();
  const adminJsText = readAdminBundleText();
  const indexHtmlText = fs.readFileSync('index.html', 'utf8');
  assert.ok(opsViewsText.includes('stf-meal-dept-card'), 'Meal screen view must separate tables by department');
  assert.ok(opsViewsText.includes('ops-srep-print-global'), 'Global meal report must be available via Print Global action');
  assert.ok(!opsViewsText.includes('ops-ds-import-bar'), 'Driver Schedule inline import must be removed from operational view');
  assert.ok(adminJsText.includes('import-ds-submit'), 'Driver Schedule import must live in System Settings -> Data Import');

  const accessGroupSlice = indexHtmlText.slice(indexHtmlText.indexOf('id="group-access"'));
  const stationeryGroupSlice = indexHtmlText.slice(indexHtmlText.indexOf('id="group-stationery"'), indexHtmlText.indexOf('id="group-access"'));
  assert.ok(accessGroupSlice.includes('data-view="stationeryMaterials"'), 'Material Management must live under SYSTEM SETTINGS');
  assert.ok(!stationeryGroupSlice.includes('data-view="stationeryMaterials"'), 'Material Management must not remain under Stationery & ATK');
});

test('Purchase plan applies 1.5x rounded multiplier for Fast/Very Fast Moving items and respects warehouse capacity limits', () => {
  const customItems = normalizeStationeryItems([
    { id: 'vf-cap', item_code: '10001', item_name: 'ITEM VERY FAST CAPPED', unit: 'PCS', purchase_unit: 'PACK', conversion_qty: 10, current_stock: 15, warehouse_capacity: 25 },
    { id: 'fm-uncap', item_code: '10002', item_name: 'ITEM FAST UNLIMITED', unit: 'PCS', purchase_unit: 'PCS', conversion_qty: 1, current_stock: 0, warehouse_capacity: 0 },
    { id: 'sm-slow', item_code: '10003', item_name: 'ITEM SLOW', unit: 'PCS', purchase_unit: 'PCS', conversion_qty: 1, current_stock: 0, warehouse_capacity: 0 }
  ]);
  // 1 month = 30 observedDays, 1w period = 7 days
  // vf-cap: out 22 -> avgDaily=22/30 -> ceil(22/30 * 7) = ceil(5.13)=6 -> 1.5x rounded = 9; minStock raw = 18; warehouseCapacity=25 -> minStock=18, currentStock=15, remainingCap=10 -> deficit=3
  // Suppose current_stock=20 -> remainingCap=5, rawMinStock=18 -> deficit=0. Let's make out=60 -> base=14 -> 1.5x=21 -> rawMin=42 capped to 25; current=15, deficit capped to remainingCap=10!
  const ledger = [
    { id: 'm1', item_id: 'vf-cap', tx_type: 'OUT', qty: 60, sloc: 'HR GA', tx_date: '2026-11-05' },
    { id: 'm2', item_id: 'fm-uncap', tx_type: 'OUT', qty: 20, sloc: 'HR GA', tx_date: '2026-11-06' }, // ceil(20/30*7)=ceil(4.66)=5 -> round(5*1.5)=8 (rank 2 -> Very Fast / Fast)
    { id: 'm3', item_id: 'sm-slow', tx_type: 'OUT', qty: 20, sloc: 'FINANCE', tx_date: '2026-11-07' } // rank 3 -> set fastMaxRank: 2 so rank 3 is Slow Moving -> multiplier 1x -> 5
  ];

  const customSettings = {
    stationery: {
      frequencyTiers: {
        veryFastMaxRank: 1,
        fastMaxRank: 2,
        slowMaxRank: 5
      }
    }
  };

  const plan = buildPurchasePlanSuggestions({
    items: customItems,
    ledger,
    purchasePeriod: '1w',
    referenceDate: '2026-11-24',
    settings: customSettings,
    manualOverrides: {
      'vf-cap': { decisionQty: '2' } // 2 PACK * 10 = 20 PCS; 15 + 20 = 35 > warehouseCapacity 25 => exceedsCapacity: true
    }
  });

  const rowVf = plan.rows.find(r => r.id === 'vf-cap');
  assert.equal(rowVf.basePeriodRequirement, 14);
  assert.equal(rowVf.frequencyMultiplier, 1.5);
  assert.equal(rowVf.periodRequirement, 21); // round(14 * 1.5) = 21 <= 25
  assert.equal(rowVf.minStock, 25); // 21*2=42 capped at warehouseCapacity 25
  assert.equal(rowVf.remainingCapacity, 10); // 25 - 15
  assert.equal(rowVf.deficit, 10); // never causes currentStock + deficit > 25
  assert.equal(rowVf.exceedsCapacity, true);

  const rowFast = plan.rows.find(r => r.id === 'fm-uncap');
  assert.equal(rowFast.basePeriodRequirement, 5);
  assert.equal(rowFast.frequencyMultiplier, 1.5);
  assert.equal(rowFast.periodRequirement, Math.round(5 * 1.5)); // 8
  assert.equal(rowFast.minStock, 16);

  const rowSlow = plan.rows.find(r => r.id === 'sm-slow');
  assert.equal(rowSlow.basePeriodRequirement, 5);
  assert.equal(rowSlow.frequencyMultiplier, 1);
  assert.equal(rowSlow.periodRequirement, 5);
  assert.equal(rowSlow.minStock, 10);

  const prWs = buildPurchaseRequisitionWorkspaceRows({
    planRows: plan.rows,
    rowOverrides: { 'vf-cap': { decisionQty: '2' } }
  });
  const prVf = prWs.rows.find(r => r.id === 'vf-cap');
  assert.equal(prVf.warehouseCapacity, 25);
  assert.equal(prVf.exceedsCapacity, true);
});

test('Global Uang Makan print renders single sheet with simple department separators and single bottom TTD', () => {
  const employees = [
    { id: 's1', employee_no: 'ST 101', full_name: 'Ani Produksi', department: 'Produksi', position: 'Operator', status: 'Active' },
    { id: 's2', employee_no: 'ST 102', full_name: 'Budi Warehouse', department: 'Warehouse', position: 'Admin', status: 'Active' },
    { id: 's3', employee_no: 'ST 103', full_name: 'Cici Finance', department: 'Finance', position: 'Staff', status: 'Active' }
  ];
  const rawEvents = [
    { employee_no: 'ST 101', work_date: '2026-11-02', check_in: '07:20:00', check_out: '16:30:00', source_type: 'presensi', source_status: 'H' },
    { employee_no: 'ST 102', work_date: '2026-11-02', check_in: '07:20:00', check_out: '16:30:00', source_type: 'presensi', source_status: 'H' },
    { employee_no: 'ST 103', work_date: '2026-11-02', check_in: '07:20:00', check_out: '16:30:00', source_type: 'presensi', source_status: 'H' }
  ];
  const mealRep = processStaffMealAllowanceReport({
    anchorDateIso: '2026-11-05',
    employees,
    rawEvents
  });
  const groupedMeal = groupMealReportByDepartment(mealRep);
  const html = buildStaffMealGlobalPrintSheetHtml({
    mealRep,
    groupedMeal,
    settings: DEFAULT_OPS_SETTINGS
  });

  // Only one outer sheet and one signature footer at the very bottom
  assert.equal(html.match(/class="stf-pdf-sheet/g)?.length, 1);
  assert.equal(html.match(/class="drv-pdf-footer"/g)?.length, 1);

  // Department separators rendered in sorted order with gap separators between departments
  assert.equal(html.match(/class="stf-print-dept-sep"/g)?.length, 3);
  assert.equal(html.match(/class="stf-print-dept-gap"/g)?.length, 2);
  const financeIdx = html.indexOf('DEPARTEMEN: FINANCE');
  const produksiIdx = html.indexOf('DEPARTEMEN: PRODUKSI');
  const warehouseIdx = html.indexOf('DEPARTEMEN: WAREHOUSE');
  const grandTotalIdx = html.indexOf('GRAND TOTAL (GLOBAL)');
  const footerIdx = html.indexOf('class="drv-pdf-footer"');
  assert.ok(financeIdx > 0 && produksiIdx > financeIdx && warehouseIdx > produksiIdx);
  assert.ok(grandTotalIdx > warehouseIdx && footerIdx > grandTotalIdx, 'TTD footer must sit at the very bottom after GRAND TOTAL');
});

test('Server cold-start optimization pre-warms asset cache with gzip/br compression, ETags, 304 support, no-stale JS/CSS headers, and live /api/version', async () => {
  const { createApp, BASE_BUILD } = await import('../server.js');
  const http = await import('node:http');
  const { app, assetCache } = createApp({ warmOnStart: true });
  assert.ok(assetCache.cache.size >= 20, 'Core JS/CSS/HTML assets must be pre-warmed in RAM');

  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    const healthRes = await fetch(`${baseUrl}/healthz`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.ok, true);
    assert.ok(healthJson.assetVersion.startsWith(BASE_BUILD));

    const verRes = await fetch(`${baseUrl}/api/version`);
    assert.equal(verRes.status, 200);
    assert.match(verRes.headers.get('cache-control') || '', /no-store/);
    const verJson = await verRes.json();
    assert.equal(verJson.ok, true);
    assert.equal(verJson.build, BASE_BUILD);
    assert.ok(verJson.assetVersion && verJson.assetVersion !== BASE_BUILD, 'assetVersion must include dynamic content/mtime hash');

    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    assert.match(htmlRes.headers.get('cache-control') || '', /no-store/);
    const htmlBody = await htmlRes.text();
    assert.ok(htmlBody.includes(verJson.assetVersion), 'Served index.html must automatically stamp live assetVersion');

    const jsRes = await fetch(`${baseUrl}/assets/js/admin.js?v=${verJson.assetVersion}`, {
      headers: { 'Accept-Encoding': 'gzip' }
    });
    assert.equal(jsRes.status, 200);
    assert.ok(jsRes.headers.get('etag'), 'JS responses must include ETag');
    const jsCacheHeader = jsRes.headers.get('cache-control') || '';
    assert.match(jsCacheHeader, /no-cache/);
    assert.match(jsCacheHeader, /must-revalidate/);
    assert.doesNotMatch(jsCacheHeader, /max-age=300|stale-while-revalidate/);

    const etag = jsRes.headers.get('etag');
    const notModifiedRes = await fetch(`${baseUrl}/assets/js/admin.js?v=${verJson.assetVersion}`, {
      headers: { 'If-None-Match': etag }
    });
    assert.equal(notModifiedRes.status, 304);

    const freshRes = await fetch(`${baseUrl}/assets/js/admin.js?_fresh=12345`, {
      headers: { 'If-None-Match': etag }
    });
    assert.equal(freshRes.status, 200, '_fresh requests must bypass 304 and return fresh payload');
    assert.match(freshRes.headers.get('cache-control') || '', /no-store/);

    const xlsxRes = await fetch(`${baseUrl}/vendor/xlsx.mjs`);
    assert.equal(xlsxRes.status, 200);
    assert.match(xlsxRes.headers.get('cache-control') || '', /max-age=604800/);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('Lead Register Q&A helper extracts dynamic questions & answers and wires Stage 1 row-click modal', async () => {
  const { buildLeadRegisterQaItems } = await import('../assets/js/workspace-logic.js');
  const { pairs, scoreSummary } = buildLeadRegisterQaItems({
    full_name: 'Rizky Pratama',
    position: 'Operator CNC',
    source: 'Jobstreet',
    city: 'Pasuruan',
    district: 'Beji',
    whatsapp: '08123456789',
    experience_years: '4',
    experience_details: {
      q_skill_custom: 'Bisa baca gambar teknik 2D/3D',
      _scoring: {
        totalScore: 40,
        maxScore: 40,
        percentageScore: 100,
        recommended: true,
        questionBreakdown: [
          { id: 'q_work_exp', label: 'Pengalaman Kerja Relevan', answer: '4 Tahun Operator CNC', points: 25, maxPoints: 25 },
          { id: 'q_skill_custom', label: 'Kemampuan Membaca Gambar', answer: 'Bisa baca gambar teknik 2D/3D', points: 15, maxPoints: 15 }
        ]
      }
    }
  });
  assert.ok(pairs.length >= 5);
  const expPair = pairs.find(p => p.question === 'Pengalaman Kerja Relevan');
  assert.equal(expPair?.answer, '4 Tahun Operator CNC');
  assert.equal(expPair?.points, 25);
  assert.ok(pairs.some(p => p.question === 'Tempat tinggal saat ini' && p.answer.includes('Pasuruan') && p.answer.includes('Beji')));
  assert.equal(scoreSummary?.totalScore, 40);
  assert.equal(scoreSummary?.recommended, true);

  const adminText = readAdminBundleText();
  const modalsText = fs.readFileSync('assets/js/admin-modals.js', 'utf8');
  assert.ok(adminText.includes('data-stage1-row='), 'Stage 1 rows must expose data-stage1-row for click-to-inspect');
  assert.ok(adminText.includes('openStage1LeadDetailModal'), 'Stage 1 row click must open Lead Q&A detail modal');
  assert.ok(modalsText.includes('stage1-lead-detail-modal'), 'Modal markup must define stage1-lead-detail-modal');
});

test('Dynamic current-date defaults & clean UI/meal printout across reports and ops views', async () => {
  const { getLocalTodayIso, getLocalCurrentMonthKey, getCurrentDriverHalfPeriod } = await import('../assets/js/workspace-logic.js');
  assert.equal(getLocalTodayIso(new Date(2027, 2, 9)), '2027-03-09');
  assert.equal(getLocalCurrentMonthKey(new Date(2027, 2, 9)), '2027-03');
  assert.equal(getCurrentDriverHalfPeriod(new Date(2027, 2, 9)), 'P1');
  assert.equal(getCurrentDriverHalfPeriod(new Date(2027, 2, 20)), 'P2');

  const mealRep = processStaffMealAllowanceReport({
    anchorDateIso: '2026-11-05',
    employees: [{ id: 's1', employee_no: 'ST 101', full_name: 'Ani', department: 'PRODUKSI', position: 'Operator', status: 'Active' }],
    rawEvents: [{ employee_no: 'ST 101', work_date: '2026-11-02', check_in: '07:20:00', check_out: '16:30:00', source_type: 'presensi', source_status: 'H' }]
  });
  const groupedMeal = groupMealReportByDepartment(mealRep);
  const mealHtml = buildStaffMealGlobalPrintSheetHtml({
    mealRep,
    groupedMeal,
    settings: DEFAULT_OPS_SETTINGS
  });
  assert.ok(!mealHtml.includes('CAKUPAN :'), 'Global meal print header must omit CAKUPAN line');
  assert.ok(!mealHtml.includes('TARIF :'), 'Global meal print header must omit TARIF guide line');

  const opsViewsText = readOpsBundleText();
  const driverReportsText = fs.readFileSync('assets/js/driver-reports.js', 'utf8');
  assert.ok(!driverReportsText.includes("'2026-11'"), 'driver-reports.js must not hardcode 2026-11 default month');
  assert.ok(!opsViewsText.includes("'2026-11-06'"), 'ops-views.js must not hardcode 2026-11-06 default anchor date');
  assert.ok(!opsViewsText.includes('TARIF : RP'), 'Single-dept meal printout must omit TARIF guide line');
  assert.ok(!opsViewsText.includes('Frequency ditentukan oleh'), 'PR Settings must omit instructional ops-sub-note');
});

test('Stock movement universal search, Root Admin edit integrity, and Report ATK / Plan PR column alignment', async () => {
  const {
    filterStationeryMovements,
    updateStationeryMovementRecord,
    computeSuggestedPurchaseInPurchaseUnit,
    enrichStockPeriodikWithPlan
  } = await import('../assets/js/stationery-logic.js');

  const baseItems = normalizeStationeryItems([
    { id: 'stk-1', item_code: '10001', item_name: 'KERTAS HVS A4', unit: 'RIM', purchase_unit: 'BOX', conversion_qty: 5, opening_stock: 10, current_stock: 12 },
    { id: 'stk-2', item_code: '10002', item_name: 'PULPEN HITAM', unit: 'PCS', purchase_unit: 'PACK', conversion_qty: 12, opening_stock: 24, current_stock: 10 }
  ]);
  const movements = [
    { id: 'mv-1', tx_date: '2026-11-10', tx_type: 'OUT', item_id: 'stk-1', item_code: '10001', item_name: 'KERTAS HVS A4', qty: 3, unit: 'RIM', sloc_canonical: 'FINANCE', notes: 'Kebutuhan audit', created_by: 'Diana' },
    { id: 'mv-2', tx_date: '2026-11-11', tx_type: 'IN', item_id: 'stk-1', item_code: '10001', item_name: 'KERTAS HVS A4', qty: 5, unit: 'RIM', sloc_canonical: 'HR GA', notes: 'Restock vendor', created_by: 'Hendra' }
  ];

  // Universal search matches department, type alias, notes, qty, creator
  assert.equal(filterStationeryMovements(movements, 'finance').length, 1);
  assert.equal(filterStationeryMovements(movements, 'audit').length, 1);
  assert.equal(filterStationeryMovements(movements, 'barang masuk').length, 1);
  assert.equal(filterStationeryMovements(movements, 'hendra').length, 1);
  assert.equal(filterStationeryMovements(movements, '').length, 2);

  // Edit movement: change mv-1 qty from OUT 3 to OUT 5 on stk-1 (net stock delta = -2 -> 12 - 2 = 10)
  const edited = updateStationeryMovementRecord({
    items: baseItems,
    ledger: movements,
    movementId: 'mv-1',
    patch: { tx_date: '2026-11-10', tx_type: 'OUT', item_id: 'stk-1', department: 'FINANCE', qty: 5, notes: 'Revisi audit' }
  });
  assert.equal(edited.items.find(i => i.id === 'stk-1').current_stock, 10);
  assert.equal(edited.updatedEntry.notes, 'Revisi audit');

  // Guard negative stock when edit would underflow current_stock
  assert.throws(() => updateStationeryMovementRecord({
    items: baseItems,
    ledger: movements,
    movementId: 'mv-1',
    patch: { tx_date: '2026-11-10', tx_type: 'OUT', item_id: 'stk-1', department: 'FINANCE', qty: 99, notes: 'Too high' }
  }), /menjadi minus/i);

  // Root Admin gating check for Unpost & draft edit in ops-views.js
  const opsViewsText = readOpsBundleText();
  assert.ok(opsViewsText.includes('isRootAdmin') && opsViewsText.includes('ops-atk-order-unpost'), 'Stock movement Unpost must be gated by Root Admin');
  assert.ok(opsViewsText.includes('ops-atk-order-edit'), 'Stock movement draft Edit must be rendered');
  assert.ok(opsViewsText.includes('ops-atk-mv-search'), 'Stock movement view must render universal search input');

  // Report ATK enrichment & Plan PR Purchase Decision defaulting + Sesuaikan Pembelian
  assert.equal(computeSuggestedPurchaseInPurchaseUnit({ deficit: 12, conversionQty: 5, currentStock: 0, warehouseCapacity: 0, minPurchaseQty: 1 }), 3); // ceil(12/5) = 3 BOX
  const plan = buildPurchasePlanSuggestions({ items: baseItems, ledger: movements, purchasePeriod: '1w', referenceDate: '2026-11-24' });
  const enriched = enrichStockPeriodikWithPlan({
    stockPeriodik: [
      { no: 1, id: 'stk-1', item_code: '10001', item_name: 'KERTAS HVS A4', unit: 'RIM', openingStock: 10, inQty: 5, outQty: 3, closingStock: 12 },
      { no: 2, id: 'stk-2', item_code: '10002', item_name: 'PULPEN HITAM', unit: 'PCS', openingStock: 24, inQty: 0, outQty: 14, closingStock: 10 }
    ],
    planRows: plan.rows
  });
  assert.equal(enriched[0].purchaseUnit, 'BOX');
  assert.ok('suggestedPurchaseQty' in enriched[0] && 'frequency' in enriched[0]);

  const periodikById = new Map(enriched.map(r => [r.id, r]));
  const prRows = buildPurchaseRequisitionWorkspaceRows({
    planRows: plan.rows,
    stockPeriodikById: periodikById,
    defaultDecisionToSuggestion: true
  });
  for (const r of prRows.rows) {
    assert.equal(Number(r.decisionQty), Number(r.suggestedPurchaseQty), 'Purchase Decision must default to Saran Pembelian');
  }
  assert.ok(opsViewsText.includes('Sesuaikan Pembelian'), 'Plan PR must include Sesuaikan Pembelian toggle button');
});

test('Lead Register dynamically recalculates scores and Q&A breakdown when vacancy or global scoring config changes', async () => {
  const { DEFAULT_VACANCIES, DEFAULT_RECRUITMENT_SCORING_CONFIG, recalculateLeadScore } = await import('../assets/js/vacancy-logic.js');
  const { buildLeadRegisterQaItems } = await import('../assets/js/workspace-logic.js');

  const lead = {
    id: 'lead-cnc-live',
    full_name: 'Rizky Pratama',
    position: 'CNC',
    source: 'Jobstreet',
    whatsapp: '081234560011',
    city: 'Pasuruan',
    district: 'Bangil',
    recommendation: 'Recommended',
    experience_details: {
      cncMachine: 'CNC Router 3-Axis',
      company: 'PT Karya Kayu',
      duration: 'Lebih dari 6 bulan',
      explanation: 'Setting dan G-code',
      // Intentionally stale historical snapshot that must be ignored once latest config is supplied
      _scoring: {
        totalScore: 50,
        maxScore: 100,
        percentageScore: 50,
        recommended: false,
        questionBreakdown: []
      }
    }
  };

  // 1. Default CNC config: Bangil is other location (10/20) + questions (25+0+45+10=80/80) = 90/100 (90%) Qualified
  const baseScore = recalculateLeadScore(lead, DEFAULT_VACANCIES, DEFAULT_RECRUITMENT_SCORING_CONFIG);
  assert.equal(baseScore.locationScore, 10);
  assert.equal(baseScore.totalScore, 90);
  assert.equal(baseScore.maxScore, 100);
  assert.equal(baseScore.percentageScore, 90);
  assert.equal(baseScore.recommended, true);

  // 2. Edit vacancy: add Pasuruan - Bangil to primaryDistricts + reduce duration option score + raise minScore to 95%
  const updatedVacancies = structuredClone(DEFAULT_VACANCIES);
  const cnc = updatedVacancies.find(v => v.id === 'cnc');
  cnc.primaryDistricts.push('Pasuruan - Bangil');
  const durQ = cnc.questions.find(q => q.id === 'duration');
  durQ.options.find(o => o.label === 'Lebih dari 6 bulan').score = 15; // max becomes 20 + 25 + 0 + 15 + 10 = 70, score = 20+25+15+10 = 70
  cnc.minScore = 95;
  cnc.minScoreMode = 'percentage';

  const afterDistrictAndOption = recalculateLeadScore(lead, updatedVacancies, DEFAULT_RECRUITMENT_SCORING_CONFIG);
  assert.equal(afterDistrictAndOption.locationScore, 20);
  assert.equal(afterDistrictAndOption.totalScore, 70);
  assert.equal(afterDistrictAndOption.maxScore, 70);
  assert.equal(afterDistrictAndOption.percentageScore, 100);
  assert.equal(afterDistrictAndOption.recommended, true);

  // 3. Switch to points mode via global scoring config with threshold 80 pts -> 70 < 80 becomes Below Min
  cnc.minScore = null;
  cnc.minScoreMode = 'inherit';
  const pointsConfig = { ...DEFAULT_RECRUITMENT_SCORING_CONFIG, scoringMode: 'points', defaultMinScore: 80 };
  const afterGlobalPoints = recalculateLeadScore(lead, updatedVacancies, pointsConfig);
  assert.equal(afterGlobalPoints.scoringMode, 'points');
  assert.equal(afterGlobalPoints.threshold, 80);
  assert.equal(afterGlobalPoints.recommended, false);

  // 4. Q&A popup breakdown reflects live updated points and maxPoints
  const { pairs, scoreSummary } = buildLeadRegisterQaItems(lead, {
    vacancies: updatedVacancies,
    scoringConfig: pointsConfig
  });
  const durPair = pairs.find(p => p.question === 'Berapa lama pengalaman?');
  assert.equal(durPair?.points, 15);
  assert.equal(durPair?.maxPoints, 15);
  const locPair = pairs.find(p => p.question === 'Tempat tinggal saat ini');
  assert.equal(locPair?.points, 20);
  assert.equal(locPair?.maxPoints, 20);
  assert.equal(scoreSummary?.totalScore, 70);
  assert.equal(scoreSummary?.recommended, false);
});

test('Auto-update version check prevents infinite reload loops and resetAllBrowserCachesAndStorage notifies SW purge', async () => {
  const {
    hasBuildMismatch,
    performLoopSafeReload,
    resetAllBrowserCachesAndStorage
  } = await import('../assets/js/cache.js');

  assert.equal(hasBuildMismatch('20261124-hrga-workspace-22', { assetVersion: '20261124-hrga-workspace-22-abc123' }), true);
  assert.equal(hasBuildMismatch('20261124-hrga-workspace-22-abc123', { assetVersion: '20261124-hrga-workspace-22-abc123' }), false);

  const sessStoreMap = new Map();
  const mockSession = {
    getItem: k => sessStoreMap.get(k) ?? null,
    setItem: (k, v) => sessStoreMap.set(k, String(v)),
    clear: () => sessStoreMap.clear()
  };
  const navigated = [];

  const first = await performLoopSafeReload({
    currentBuild: '20261124-hrga-workspace-22-old',
    nextVersion: '20261124-hrga-workspace-22-new',
    currentHref: 'http://localhost:3000/apply/?posisi=CNC',
    sessionStore: mockSession,
    cachesApi: null,
    serviceWorkerApi: null,
    navigateFn: url => navigated.push(url),
    nowMs: 99999
  });
  assert.equal(first.reloaded, true);
  assert.ok(navigated[0].includes('posisi=CNC') && navigated[0].includes('_fresh=99999'));

  // Second attempt for the same target version must not loop
  const second = await performLoopSafeReload({
    currentBuild: '20261124-hrga-workspace-22-old',
    nextVersion: '20261124-hrga-workspace-22-new',
    currentHref: 'http://localhost:3000/apply/?posisi=CNC',
    sessionStore: mockSession,
    cachesApi: null,
    serviceWorkerApi: null,
    navigateFn: url => navigated.push(url),
    nowMs: 100000
  });
  assert.equal(second.reloaded, false);
  assert.equal(second.reason, 'already_reloaded_for_version');

  const swMessages = [];
  let unregisteredCount = 0;
  const resetSummary = await resetAllBrowserCachesAndStorage({
    cachesApi: { keys: async () => ['c1'], delete: async () => true },
    serviceWorkerApi: {
      controller: { postMessage: msg => swMessages.push(msg) },
      getRegistrations: async () => [{
        active: { postMessage: msg => swMessages.push(msg) },
        unregister: async () => { unregisteredCount++; return true; }
      }]
    },
    idbFactory: null,
    localStore: { clear: () => {} },
    sessionStore: mockSession
  });
  assert.equal(resetSummary.cachesDeleted, 1);
  assert.equal(resetSummary.workersUnregistered, 1);
  assert.equal(unregisteredCount, 1);
  assert.ok(swMessages.some(m => m?.type === 'CLEAR_ALL_CACHES'));

  const swText = fs.readFileSync('sw.js', 'utf8');
  assert.ok(swText.includes('CLEAR_ALL_CACHES'), 'sw.js must listen for CLEAR_ALL_CACHES message');
  assert.ok(swText.includes("cache: 'no-store'"), 'sw.js must fetch assets/HTML with cache: no-store');
});

test('Report ATK frequency sort, All Rows defaults, Purchase Plan/PR exact columns, and Print PR PERIODE KEBUTUHAN', async () => {
  const { sortStockPeriodikByFrequency } = await import('../assets/js/stationery-logic.js');

  assert.equal(computeNextPurchasePlanWindow('1w', '2026-11-24').requirementColumnLabel, 'Kebutuhan Mingguan');
  assert.equal(computeNextPurchasePlanWindow('2w', '2026-11-24').requirementColumnLabel, 'Kebutuhan 2 Mingguan');
  assert.equal(computeNextPurchasePlanWindow('1m', '2026-11-24').requirementColumnLabel, 'Kebutuhan Bulanan');

  const sorted = sortStockPeriodikByFrequency([
    { no: 1, id: 'a', item_name: 'ZEBRA PEN', favRank: 55, outQty: 1, frequency: 'Very Slow Moving' },
    { no: 2, id: 'b', item_name: 'ALPHA TAPE', favRank: 12, outQty: 10, frequency: 'Fast Moving' },
    { no: 3, id: 'c', item_name: 'BETA PAPER', favRank: 2, outQty: 40, frequency: 'Very Fast Moving' },
    { no: 4, id: 'd', item_name: 'GAMMA CLIP', favRank: 35, outQty: 3, frequency: 'Slow Moving' },
    { no: 5, id: 'e', item_name: 'DELTA INK', favRank: 1, outQty: 60, frequency: 'Very Fast Moving' }
  ]);
  assert.deepEqual(sorted.map(r => r.id), ['e', 'c', 'b', 'd', 'a']);
  assert.deepEqual(sorted.map(r => r.no), [1, 2, 3, 4, 5]);

  const opsViewsText = readOpsBundleText();
  assert.ok(opsViewsText.includes("host.dataset.atkPageSize || 'all'"), 'Report ATK Periodik must default to All Rows');
  assert.ok(opsViewsText.includes("host.dataset.atkFavTopN || 'all'"), 'Barang Terfavorit must default to All Rows');
  assert.ok(opsViewsText.includes("host.dataset.atkPlanTopN || 'all'"), 'Purchase Plan Suggestion must default to All Rows');
  assert.ok(opsViewsText.includes('>All Rows<'), 'Pagination selector must display All Rows option');

  // Report Stock Periodik 7 columns
  assert.match(
    opsViewsText,
    /No<\/th>\s*<th[^>]*>Nama Item<\/th>\s*<th[^>]*>Stock Awal<\/th>\s*<th[^>]*>Masuk<\/th>\s*<th[^>]*>Keluar<\/th>\s*<th[^>]*>Saldo Akhir<\/th>\s*<th[^>]*>Frekuensi<\/th>/
  );
  // Purchase Plan Suggestion 10 columns
  assert.match(
    opsViewsText,
    /Priority<\/th>\s*<th[^>]*>Nama Item<\/th>\s*<th[^>]*>Stok Saat ini<\/th>\s*<th[^>]*>\$\{esc\(plan\.window\.requirementColumnLabel\)\}<\/th>\s*<th[^>]*>Stok Minimal<\/th>\s*<th[^>]*>Kapasitas Gudang<\/th>\s*<th[^>]*>Satuan<\/th>\s*<th[^>]*>Saran Pembelian \(Qty\)<\/th>\s*<th[^>]*>Satuan Pembelian<\/th>\s*<th[^>]*>Keterangan<\/th>/
  );
  // Print Purchase Requisition uses PERIODE KEBUTUHAN instead of bare PERIODE
  const printPrSlice = opsViewsText.slice(
    opsViewsText.indexOf('function buildPurchaseRequisitionPrintPagesHtml'),
    opsViewsText.indexOf('export async function renderStationeryReportsView')
  );
  assert.ok(printPrSlice.includes('<span class="drv-pdf-header-lbl">PERIODE KEBUTUHAN</span>'));
  assert.ok(!printPrSlice.includes('<span class="drv-pdf-header-lbl">PERIODE</span>'));
});

test('Leads Map kecamatan coordinates cover all 154 catalog districts and lay out jejer-jejer pins without overlap', async () => {
  const { DISTRICTS_BY_CITY } = await import('../assets/js/vacancy-logic.js');
  const {
    resolveLeadDistrictLocation,
    lookupStaticDistrictCoord,
    computeJejerPinCoordinates,
    computeJejerPixelOffset,
    filterLeadMapEntries,
    buildLeadMapDataset
  } = await import('../assets/js/lead-map-logic.js');

  // 1. Every city/district entry in DISTRICTS_BY_CITY resolves directly at district precision
  let checkedCount = 0;
  for (const [city, districts] of Object.entries(DISTRICTS_BY_CITY)) {
    for (const district of districts) {
      const hit = lookupStaticDistrictCoord(city, district);
      assert.ok(hit, `Missing static coordinate for ${city} - ${district}`);
      assert.equal(hit.precision, 'district', `Expected district precision for ${city} - ${district}`);
      assert.ok(Number.isFinite(hit.lat) && Number.isFinite(hit.lng));
      checkedCount += 1;
    }
  }
  assert.equal(checkedCount, 154);

  // Extended East Java districts also resolve cleanly
  assert.equal(lookupStaticDistrictCoord('Jember', 'Sumbersari')?.precision, 'district');
  assert.equal(lookupStaticDistrictCoord('Banyuwangi', 'Genteng')?.precision, 'district');

  // 2. Jejer-jejer side-by-side pin geometry (geographic + zoom-invariant pixel offset)
  const single = computeJejerPinCoordinates(-7.598, 112.785, 0, 1);
  assert.deepEqual({ lat: single.lat, lng: single.lng }, { lat: -7.598, lng: 112.785 });

  const row4 = [0, 1, 2, 3].map(i => computeJejerPinCoordinates(-7.598, 112.785, i, 4));
  // Centered horizontally on same latitude, strictly increasing longitude
  assert.ok(row4.every(p => p.lat === row4[0].lat));
  for (let i = 1; i < row4.length; i += 1) {
    assert.ok(row4[i].lng > row4[i - 1].lng, 'Jejer pins must advance left-to-right cleanly');
  }

  const px4 = [0, 1, 2, 3].map(i => computeJejerPixelOffset(i, 4));
  assert.deepEqual(px4.map(p => p.dx), [-51, -17, 17, 51]);
  assert.ok(px4.every(p => p.dy === 0));

  // 7 pins wrap into 2 rows with zero coordinate duplicates
  const grid7 = Array.from({ length: 7 }, (_, i) => computeJejerPinCoordinates(-7.598, 112.785, i, 7));
  const uniqueCoords = new Set(grid7.map(p => `${p.lat},${p.lng}`));
  assert.equal(uniqueCoords.size, 7);

  // 3. Location parsing & cluster building
  const customLoc = resolveLeadDistrictLocation({ city: 'Area lain', district: 'Kertosono, Nganjuk' });
  assert.equal(customLoc.city, 'Nganjuk');
  assert.equal(customLoc.district, 'Kertosono');

  const sampleEntries = [
    { row: { id: 'l1', full_name: 'A', position: 'CNC', city: 'Pasuruan', district: 'Bangil', recommendation: 'Recommended' }, unified: { tone: 'green', label: 'Qualified' }, scoreDisplay: { scoring: { recommended: true } }, searchText: 'a cnc bangil' },
    { row: { id: 'l2', full_name: 'B', position: 'Spray', city: 'Pasuruan', district: 'Bangil', recommendation: 'Pending' }, unified: { tone: 'gold', label: 'Below Min' }, scoreDisplay: { scoring: { recommended: false } }, searchText: 'b spray bangil' },
    { row: { id: 'l3', full_name: 'C', position: 'Las', city: 'Sidoarjo', district: 'Waru', recommendation: 'Recommended' }, unified: { tone: 'teal', label: 'Invited' }, scoreDisplay: { scoring: { recommended: true } }, searchText: 'c las waru' },
    { row: { id: 'l4', full_name: 'D', position: 'QC', city: 'Area lain', district: 'Kecamatan Misterius' }, unified: { tone: 'gold', label: 'Pending' }, scoreDisplay: {}, searchText: 'd qc' }
  ];
  const dataset = buildLeadMapDataset(sampleEntries, {});
  assert.equal(dataset.mappedLeads.length, 3);
  assert.equal(dataset.unmappedLeads.length, 1);
  assert.equal(dataset.districtClusters[0].count, 2);
  assert.notEqual(dataset.districtClusters[0].items[0].lng, dataset.districtClusters[0].items[1].lng);

  const onlyCnc = filterLeadMapEntries(sampleEntries, { position: 'CNC' });
  assert.equal(onlyCnc.length, 1);
  assert.equal(onlyCnc[0].row.id, 'l1');
});

test('Merged Settings & Lead Map UI wiring contracts hold across index.html, admin.js, and server.js', () => {
  const indexHtml = fs.readFileSync('index.html', 'utf8');
  const adminJs = readAdminBundleText();
  const serverJs = fs.readFileSync('server.js', 'utf8');

  // 1. Sidebar removes duplicate Recruitment >> Settings and defers Leaflet CSS to Leads Map load
  assert.ok(!indexHtml.includes('data-view="settings"'), 'index.html must not contain duplicate Recruitment >> Settings nav item');
  assert.ok(!indexHtml.includes('vendor/leaflet/leaflet.css'), 'index.html must not eagerly block initial boot with vendor/leaflet/leaflet.css');

  // 2. Duplicate renderSettings / positionManagerHtml removed and OCR + Master HTML merged into /form Fields & Sections
  assert.ok(!adminJs.includes('function renderSettings('), 'Duplicate renderSettings must be removed');
  assert.ok(!adminJs.includes('function positionManagerHtml('), 'Duplicate positionManagerHtml must be removed');

  const recruitSettingsJs = fs.readFileSync('assets/js/views/admin-recruitment-settings.js', 'utf8');
  const formTabStart = recruitSettingsJs.indexOf('function renderRecruitFormFieldsTab(');
  const formTabSlice = formTabStart >= 0 ? recruitSettingsJs.slice(formTabStart) : '';
  assert.ok(formTabSlice.includes('id="ocr-feature-toggle"'), 'ID Card Scanning (OCR) toggle must live in /form Fields & Sections');
  assert.ok(formTabSlice.includes('templateManagerHtml('), 'Application Master HTML manager must live in /form Fields & Sections');

  // 3. Lead Register exposes 2 cards: Leads Record & Leads Map using static-host-safe ./assets/vendor/leaflet bundle + CDN fallback
  assert.ok(adminJs.includes('data-stage1-card="record"') && adminJs.includes('Leads Record'));
  assert.ok(adminJs.includes('data-stage1-card="map"') && adminJs.includes('Leads Map'));
  assert.ok(adminJs.includes('./assets/vendor/leaflet/leaflet.js'));
  assert.ok(adminJs.includes('./assets/vendor/leaflet/leaflet.css'));
  assert.ok(!adminJs.includes('/vendor/leaflet/leaflet-src.esm.js'), 'Root-relative /vendor/leaflet ESM path breaks subpath static hosting');
  assert.ok(fs.existsSync('assets/vendor/leaflet/leaflet.js'), 'Minified static Leaflet JS must exist under assets/vendor/leaflet/');
  assert.ok(fs.existsSync('assets/vendor/leaflet/leaflet.css'), 'Static Leaflet CSS must exist under assets/vendor/leaflet/');
  assert.ok(fs.existsSync('assets/vendor/leaflet/images/marker-icon.png'), 'Static Leaflet marker images must exist');

  // 4. server.js still keeps legacy /vendor/leaflet/ alias and caches /assets/vendor/ long-term
  assert.ok(serverJs.includes("reqPath.startsWith('/assets/vendor/')"));
});

test('Permanent office map pins (Pasuruan & Surabaya), comma/dot coords, named candidate pins, and de-overlapped placement work accurately', async () => {
  const {
    DEFAULT_PERMANENT_MAP_PINS,
    parseGeoCoord,
    normalizePermanentMapPins,
    resolvePermanentMapPins,
    formatLeadPinName,
    resolveLeadClusterScreenPlacements
  } = await import('../assets/js/lead-map-logic.js');

  // 1. Default permanent pins match Kantor Pasuruan & Kantor Surabaya coordinates
  assert.equal(DEFAULT_PERMANENT_MAP_PINS.length, 2);
  assert.deepEqual(
    DEFAULT_PERMANENT_MAP_PINS.map(p => ({ name: p.name, lat: p.lat, lng: p.lng, active: p.active })),
    [
      { name: 'Kantor Pasuruan', lat: -7.622228, lng: 112.709341, active: true },
      { name: 'Kantor Surabaya', lat: -7.295438, lng: 112.706691, active: true }
    ]
  );

  // 2. Indonesian comma decimal & dot decimal parsing
  assert.equal(parseGeoCoord('-7,622228'), -7.622228);
  assert.equal(parseGeoCoord('112,709341'), 112.709341);
  assert.equal(parseGeoCoord('-7.295438'), -7.295438);
  assert.equal(parseGeoCoord('abc'), null);

  assert.equal(resolvePermanentMapPins(undefined).length, 2);
  assert.equal(resolvePermanentMapPins([]).length, 0);
  const normalizedCustom = normalizePermanentMapPins([
    { name: 'Gudang Gempol', lintang: '-7,561200', bujur: '112,695100', active: true },
    { name: '', lat: -7, lng: 112 }
  ]);
  assert.equal(normalizedCustom.length, 1);
  assert.equal(normalizedCustom[0].lat, -7.5612);
  assert.equal(normalizedCustom[0].lng, 112.6951);

  // 3. Candidate pin label always uses candidate name, never a number
  assert.equal(formatLeadPinName('Rizky Pratama'), 'Rizky Pratama');
  assert.equal(formatLeadPinName('Budi Santoso'), 'Budi Santoso');
  assert.equal(formatLeadPinName('Muhammad Rizky Aditya Pratama'), 'Muhammad Rizky');
  assert.equal(formatLeadPinName('Abdurrahman Wahyudinata'), 'Abdurrahman W.');
  assert.equal(formatLeadPinName(''), 'Kandidat');

  // 4. Screen-space placement keeps Kantor Pasuruan & nearby Pandaan/Bangil named pins non-overlapping at zoom 10
  const { placementsByClusterKey } = resolveLeadClusterScreenPlacements({
    fixedPins: [
      { id: 'kantor-pasuruan', name: 'Kantor Pasuruan', x: 400, y: 300 }
    ],
    clusters: [
      {
        districtKey: 'pasuruan|pandaan',
        x: 398,
        y: 319, // 19px south of Kantor Pasuruan at overview zoom
        items: [
          { name: 'Andi Wijaya', label: 'Andi Wijaya' },
          { name: 'Siti Aminah', label: 'Siti Aminah' }
        ]
      },
      {
        districtKey: 'pasuruan|bangil',
        x: 455,
        y: 283,
        items: [
          { name: 'Rizky Pratama', label: 'Rizky Pratama' },
          { name: 'Dimas Saputra', label: 'Dimas Saputra' },
          { name: 'Fajar Hidayat', label: 'Fajar Hidayat' },
          { name: 'Teguh Widodo', label: 'Teguh Widodo' }
        ]
      }
    ],
    zoom: 10
  });
  assert.equal(placementsByClusterKey['pasuruan|pandaan'].length, 2);
  assert.equal(placementsByClusterKey['pasuruan|bangil'].length, 4);
  // Two Pandaan pins sit side-by-side cleanly apart
  assert.notEqual(
    placementsByClusterKey['pasuruan|pandaan'][0].dx,
    placementsByClusterKey['pasuruan|pandaan'][1].dx
  );

  // 5. Wiring checks in admin.js
  const adminJs = readAdminBundleText();
  assert.ok(adminJs.includes("id: 'map-pins'") && adminJs.includes('renderRecruitMapPinsTab'));
  assert.ok(adminJs.includes('leads_map_permanent_pins'));
  assert.ok(adminJs.includes('lead-office-pin') && adminJs.includes('lead-pin-named'));
  assert.ok(!adminJs.includes('buildLeadPinInitials('), 'Candidate pins must display names rather than initials/numbers');
});

test('Leads Map uses strictly 2 unambiguous statuses (Qualified & Below Min) matching scoring and Lead Register Recommended', async () => {
  const {
    getLeadPinTone,
    filterLeadMapEntries,
    buildLeadMapDataset
  } = await import('../assets/js/lead-map-logic.js');

  // 1. Live scoring Qualified stays green even if unified status is Pretest : Recomended (tone blue) or Invited/Form Submitted (teal/blue)
  assert.deepEqual(
    getLeadPinTone(
      { tone: 'blue', label: 'Pretest : Recomended' },
      { scoring: { recommended: true, totalScore: 90, maxScore: 100 } },
      { recommendation: 'Recommended' }
    ),
    { tone: 'green', hex: '#15803d', label: 'Qualified' }
  );
  assert.deepEqual(
    getLeadPinTone(
      { tone: 'teal', label: 'Invited' },
      { scoring: { recommended: true, totalScore: 80, maxScore: 100 } },
      { recommendation: 'Pending' }
    ),
    { tone: 'green', hex: '#15803d', label: 'Qualified' }
  );

  // 2. Live scoring Below Min stays gold even if raw recommendation was stale 'Recommended' or unified tone is green
  assert.deepEqual(
    getLeadPinTone(
      { tone: 'green', label: 'DISC Completed' },
      { scoring: { recommended: false, totalScore: 55, maxScore: 100 } },
      { recommendation: 'Recommended' }
    ),
    { tone: 'gold', hex: '#b45309', label: 'Below Min' }
  );

  // 3. When scoring rubric is absent (null), Pretest : Recomended / recommendation=Recommended equals Qualified
  assert.deepEqual(
    getLeadPinTone(
      { tone: 'blue', label: 'Pretest : Recomended' },
      { scoring: null },
      { recommendation: 'Recommended' }
    ),
    { tone: 'green', hex: '#15803d', label: 'Qualified' }
  );
  assert.deepEqual(
    getLeadPinTone(
      { tone: 'gray', label: 'Pretest : Not Recomended' },
      { scoring: null },
      { recommendation: 'Not Recommended' }
    ),
    { tone: 'gold', hex: '#b45309', label: 'Below Min' }
  );
  assert.deepEqual(
    getLeadPinTone(
      { tone: 'gray', label: 'Pretest : Pending' },
      { scoring: null },
      { recommendation: 'Pending' }
    ),
    { tone: 'gold', hex: '#b45309', label: 'Below Min' }
  );

  // 4. Filter & cluster qualifiedCount work cleanly across both statuses
  const entries = [
    { row: { id: 'q1', full_name: 'Rizky', position: 'CNC', city: 'Pasuruan', district: 'Bangil', recommendation: 'Recommended' }, unified: { tone: 'blue', label: 'Pretest : Recomended' }, scoreDisplay: { scoring: { recommended: true } }, searchText: 'rizky cnc' },
    { row: { id: 'q2', full_name: 'Siti', position: 'QC Inspektur', city: 'Pasuruan', district: 'Bangil', recommendation: 'Recommended' }, unified: { tone: 'blue', label: 'Pretest : Recomended' }, scoreDisplay: { scoring: null }, searchText: 'siti qc' },
    { row: { id: 'b1', full_name: 'Wahyu', position: 'OP. Produksi', city: 'Pasuruan', district: 'Bangil', recommendation: 'Recommended' }, unified: { tone: 'gray', label: 'Pretest : Not Recomended' }, scoreDisplay: { scoring: { recommended: false } }, searchText: 'wahyu op' }
  ];
  assert.deepEqual(filterLeadMapEntries(entries, { tone: 'green' }).map(e => e.row.id), ['q1', 'q2']);
  assert.deepEqual(filterLeadMapEntries(entries, { tone: 'gold' }).map(e => e.row.id), ['b1']);
  const ds = buildLeadMapDataset(entries, {});
  assert.equal(ds.districtClusters[0].count, 3);
  assert.equal(ds.districtClusters[0].qualifiedCount, 2);

  // 5. UI contract in admin.js: map filter & legend only have Qualified and Below Min; popup uses pinTone
  const adminJs = readAdminBundleText();
  const mapCardSlice = adminJs.slice(
    adminJs.indexOf('function renderStage1MapCard('),
    adminJs.indexOf('async function mountStage1LeafletMap(')
  );
  assert.ok(mapCardSlice.includes('>Qualified</option>') && mapCardSlice.includes('>Below Min</option>'));
  assert.ok(!mapCardSlice.includes('value="teal"') && !mapCardSlice.includes('value="red"'));
  assert.ok(!mapCardSlice.includes('Invited / In Process') && !mapCardSlice.includes('Not Recommended / Rejected'));
  const mountSlice = adminJs.slice(
    adminJs.indexOf('async function mountStage1LeafletMap('),
    adminJs.indexOf('function bindStage1Actions(')
  );
  assert.ok(mountSlice.includes('${esc(pinTone.tone)}">${esc(pinTone.label)}'));
});

test('Extreme performance optimization: lazy bundles, non-blocking Dashboard, static-host cache guards, and /assets/vendor/ serving', async () => {
  const adminJs = readAdminBundleText();
  const swJs = fs.readFileSync('sw.js', 'utf8');
  const { fetchServerAssetVersion } = await import('../assets/js/cache.js');

  // 1. Heavy modules must be lazy-loaded, never eagerly imported at top of admin.js
  const topImports = adminJs.slice(0, adminJs.indexOf('const CONTRACT_SETTINGS_STORAGE_KEY'));
  for (const heavyMod of ['admin-modals.js', 'ops-seed-data.js', 'stationery-logic.js', 'driver-logic.js', 'lead-map-logic.js']) {
    const staticImportRe = new RegExp(`from\\s+['"][^'"]*${heavyMod.replace('.', '\\.')}`);
    assert.ok(!staticImportRe.test(topImports), `${heavyMod} must not be statically imported on initial boot`);
  }

  // 2. Dashboard uses cached summary fallback + async hydration and lazy-loads lower module cards
  assert.ok(adminJs.includes('hrga_ops_dash_summary_v2'));
  assert.ok(adminJs.includes('loading="lazy"'));

  // 3. Login screen unauthenticated branch does not eagerly preload workspace modules
  const initSlice = adminJs.slice(adminJs.indexOf('async function init()'));
  assert.ok(!initSlice.includes('scheduleIdleModulePreload()'), 'Unauthenticated Login screen must not trigger idle heavy module preloads');

  // 4. fetchServerAssetVersion skips github.io and memoizes 404/HTML static responses
  let calls = 0;
  const mockSession = (() => {
    const m = new Map();
    return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
  })();
  const ghResult = await fetchServerAssetVersion({
    hostname: 'hrmbm.github.io',
    sessionStore: mockSession,
    fetchImpl: async () => { calls++; return { ok: true }; }
  });
  assert.equal(ghResult, null);
  assert.equal(calls, 0, 'Must skip /api/version fetch on github.io static hosts');

  const notFoundRes = await fetchServerAssetVersion({
    hostname: 'example.com',
    sessionStore: mockSession,
    fetchImpl: async () => { calls++; return { ok: false, status: 404 }; }
  });
  assert.equal(notFoundRes, null);
  assert.equal(calls, 1);

  const secondCall = await fetchServerAssetVersion({
    hostname: 'example.com',
    sessionStore: mockSession,
    fetchImpl: async () => { calls++; return { ok: false, status: 404 }; }
  });
  assert.equal(secondCall, null);
  assert.equal(calls, 1, 'Subsequent /api/version checks in same session must short-circuit after static 404');

  // 5. SW & Server serve bundled /assets/vendor/leaflet/* properly
  assert.ok(swJs.includes("url.pathname.includes('/assets/vendor/')"));
  const { createApp } = await import('../server.js');
  const http = await import('node:http');
  const { app } = createApp({ warmOnStart: true });
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const leafJsRes = await fetch(`http://127.0.0.1:${port}/assets/vendor/leaflet/leaflet.js`);
    assert.equal(leafJsRes.status, 200);
    assert.match(leafJsRes.headers.get('cache-control') || '', /max-age=604800/);
    const leafCssRes = await fetch(`http://127.0.0.1:${port}/assets/vendor/leaflet/leaflet.css`);
    assert.equal(leafCssRes.status, 200);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('Report ATK dept_out & favorites use content-fit columns and Material Management supports deleting materials safely', async () => {
  const { removeStationeryMaterialFromDataset } = await import('../assets/js/stationery-logic.js');

  const items = [
    { id: 'atk-001', item_code: '10001', item_name: 'AMPLOP COKLAT UKURAN A3', unit: 'PCS', current_stock: 10 },
    { id: 'atk-002', item_code: '10002', item_name: 'BOLPOINT HITAM', unit: 'PCS', current_stock: 25 }
  ];
  const ledger = [
    { id: 'mv-1', item_id: 'atk-001', qty: 5, tx_type: 'OUT' },
    { id: 'mv-2', item_id: 'atk-002', qty: 12, tx_type: 'OUT' },
    { id: 'mv-3', item_id: 'atk-001', qty: 2, tx_type: 'IN' }
  ];
  const manualPlan = { 'atk-001': { buyQty: 3 }, 'atk-002': { buyQty: 1 } };

  const res = removeStationeryMaterialFromDataset({
    items,
    ledger,
    manualPlan,
    materialId: 'atk-001'
  });

  assert.equal(res.removedItem.id, 'atk-001');
  assert.deepEqual(res.items.map(it => it.id), ['atk-002']);
  assert.deepEqual(res.ledger.map(mv => mv.id), ['mv-2']);
  assert.equal(res.removedMovementCount, 2);
  assert.equal(res.hadManualEntry, true);
  assert.deepEqual(res.manualPlan, { 'atk-002': { buyQty: 1 } });

  assert.throws(() => removeStationeryMaterialFromDataset({
    items,
    ledger,
    manualPlan,
    materialId: 'atk-missing'
  }), /tidak ditemukan/i);

  const opsViewsText = readOpsBundleText();
  const workspaceCss = fs.readFileSync('assets/css/workspace.css', 'utf8');

  // Report ATK Tab 2 & Tab 3 use atk-matrix-fit and content-fit classes
  const stockViewSlice = opsViewsText.slice(
    opsViewsText.indexOf('export async function renderStationeryStockView'),
    opsViewsText.indexOf('function formatIndoLongDate')
  );
  const matrixMatches = stockViewSlice.match(/class="atk-matrix-table atk-matrix-fit"/g) || [];
  assert.equal(matrixMatches.length, 2, 'Both Barang Keluar Per Departemen and Barang Terfavorit must use atk-matrix-fit');
  assert.ok(stockViewSlice.includes('<th class="col-tight c">No</th>'));
  assert.ok(stockViewSlice.includes('<th class="col-tight c">Rank</th>'));
  assert.ok(!stockViewSlice.includes('<th style="width:56px">Rank</th>'), 'Rank header must not hardcode fixed width:56px');
  assert.ok(stockViewSlice.includes('<th class="num col-qty-fit">Total Qty Keluar</th>'));
  assert.ok(stockViewSlice.includes('<th class="col-tight c">Satuan</th>'));
  assert.ok(stockViewSlice.includes('class="col-dept-fit"'));

  assert.ok(workspaceCss.includes('.atk-matrix-table.atk-matrix-fit'));
  assert.ok(workspaceCss.includes('.atk-matrix-table.atk-matrix-fit .atk-sticky-item'));

  // Material Management renders Hapus button + confirmation modal + Supabase/demo cleanup
  const matViewSlice = opsViewsText.slice(
    opsViewsText.indexOf('export async function renderStationeryMaterialsView'),
    opsViewsText.indexOf('export async function getDashboardModuleSummary')
  );
  assert.ok(matViewSlice.includes('class="btn btn-sm btn-secondary mat-del-btn"'));
  assert.ok(matViewSlice.includes("modal.id = 'ops-mat-del-modal'"));
  assert.ok(matViewSlice.includes('removeStationeryMaterialFromDataset'));
  assert.ok(matViewSlice.includes(".from('stationery_movements')\n              .delete()"));
  assert.ok(matViewSlice.includes(".from('stationery_items')\n            .delete()"));
});

test('Stock Movement Order Barang auto-numbering, legacy date/dept normalization, search, and Root Admin Unpost reversal', () => {
  assert.equal(generateOrderBarangNumber('2026-11-24', []), 'OB-20261124-001');
  assert.equal(generateOrderBarangNumber('2026-11-24', ['OB-20261124-001', 'OB-20261124-004']), 'OB-20261124-005');

  const items = normalizeStationeryItems(SEED_STATIONERY_ITEMS.slice(0, 3)).map((it, idx) => ({
    ...it,
    current_stock: idx === 0 ? 10 : 8
  }));
  const itemA = items[0];
  const itemB = items[1];

  const batchOut = applyStationeryBatchTransactions({
    items,
    ledger: [],
    txDate: '2026-11-24',
    txType: 'OUT',
    department: 'HR GA',
    referenceNo: 'OB-20261124-001',
    rows: [
      { item_id: itemA.id, qty: 4, notes: 'Kebutuhan kantor' },
      { item_id: itemB.id, qty: 2, notes: 'Kebutuhan kantor' }
    ]
  });
  assert.equal(batchOut.entries.length, 2);
  assert.equal(batchOut.entries[0].reference_no, 'OB-20261124-001');

  // Legacy movements without OB reference normalize into grouped order per date per department
  const legacyMovements = [
    ...batchOut.ledger,
    {
      id: 'mv-leg-1',
      item_id: itemA.id,
      item_code: itemA.item_code,
      item_name: itemA.item_name,
      tx_type: 'OUT',
      qty: 1,
      unit: itemA.unit,
      tx_date: '2026-11-20',
      sloc_canonical: 'FINANCE',
      sloc_raw: 'FINANCE',
      balance_after: 5,
      reference_no: ''
    },
    {
      id: 'mv-leg-2',
      item_id: itemB.id,
      item_code: itemB.item_code,
      item_name: itemB.item_name,
      tx_type: 'OUT',
      qty: 1,
      unit: itemB.unit,
      tx_date: '2026-11-20',
      sloc_canonical: 'FINANCE',
      sloc_raw: 'FINANCE',
      balance_after: 5,
      reference_no: ''
    }
  ];

  const orders = normalizeStationeryOrders({
    movements: legacyMovements,
    drafts: [
      {
        id: 'draft-1',
        order_no: 'OB-20261125-001',
        tx_date: '2026-11-25',
        department: 'PACKING',
        tx_type: 'OUT',
        status: 'draft',
        lines: [{ item_id: itemA.id, item_code: itemA.item_code, item_name: itemA.item_name, qty: 2, unit: itemA.unit }]
      }
    ]
  });

  assert.equal(orders.length, 3);
  assert.equal(orders[0].order_no, 'OB-20261125-001');
  assert.equal(orders[0].status, 'draft');
  assert.equal(orders[1].order_no, 'OB-20261124-001');
  assert.equal(orders[1].item_count, 2);
  assert.equal(orders[1].status, 'posted');
  assert.equal(orders[2].order_no, 'OB-20261120-001');
  assert.equal(orders[2].department, 'F & A');
  assert.equal(orders[2].item_count, 2);
  assert.equal(orders[2].status, 'posted');

  assert.equal(filterStationeryOrders(orders, 'FINANCE').length, 1);
  assert.equal(filterStationeryOrders(orders, 'F & A').length, 1);
  assert.equal(filterStationeryOrders(orders, 'draft').length, 1);

  // Unpost posted batch order restores stock and produces editable draft with same OB number
  const postedOrder = orders.find(o => o.order_no === 'OB-20261124-001');
  const reversed = reversePostedOrderStockEffect({
    items: batchOut.items,
    ledger: batchOut.ledger,
    order: postedOrder
  });
  assert.equal(reversed.items.find(i => i.id === itemA.id).current_stock, 10);
  assert.equal(reversed.items.find(i => i.id === itemB.id).current_stock, 8);
  assert.equal(reversed.ledger.length, 0);
  assert.equal(reversed.draftOrder.status, 'draft');
  assert.equal(reversed.draftOrder.order_no, 'OB-20261124-001');
  assert.equal(reversed.draftOrder.lines.length, 2);

  const opsViewsText = readOpsBundleText();
  assert.ok(opsViewsText.includes('<th>Nomor Order Barang</th>'));
  assert.ok(opsViewsText.includes('ops-atk-order-unpost'));
  assert.ok(opsViewsText.includes('ops-atk-order-delete'));
  assert.ok(opsViewsText.includes('deleteStationeryOrderFromDataset'));
  assert.ok(opsViewsText.includes('Post</button>'));
  assert.ok(opsViewsText.includes('Simpan Draft'));
});

test('Order Barang & Purchase Requisition forbid deleting posted records until Root Admin unposts to draft', async () => {
  const { deleteStationeryOrderFromDataset, reversePostedOrderStockEffect } = await import('../assets/js/stationery-logic.js');
  const items = normalizeStationeryItems(SEED_STATIONERY_ITEMS.slice(0, 2)).map((it, idx) => ({
    ...it,
    current_stock: idx === 0 ? 10 : 8
  }));
  const batchOut = applyStationeryBatchTransactions({
    items,
    ledger: [],
    txDate: '2026-12-07',
    txType: 'OUT',
    department: 'HR GA',
    referenceNo: 'OB-20261207-001',
    rows: [
      { item_id: items[0].id, qty: 3, notes: 'Tes hapus posted' },
      { item_id: items[1].id, qty: 2, notes: 'Tes hapus posted 2' }
    ]
  });
  assert.equal(batchOut.items[0].current_stock, 7);
  assert.equal(batchOut.items[1].current_stock, 6);

  const orders = normalizeStationeryOrders({
    movements: batchOut.ledger,
    drafts: [
      {
        id: 'draft-del-1',
        order_no: 'OB-20261207-002',
        tx_date: '2026-12-07',
        department: 'PACKING',
        tx_type: 'OUT',
        status: 'draft',
        lines: [{ item_id: items[0].id, qty: 2 }]
      }
    ]
  });

  // Delete draft order keeps stock & ledger intact
  const draftOrd = orders.find(o => o.order_no === 'OB-20261207-002');
  const afterDraftDel = deleteStationeryOrderFromDataset({
    items: batchOut.items,
    ledger: batchOut.ledger,
    drafts: [draftOrd],
    order: draftOrd
  });
  assert.equal(afterDraftDel.status, 'draft');
  assert.equal(afterDraftDel.drafts.length, 0);
  assert.equal(afterDraftDel.ledger.length, 2);

  // Deleting posted order directly must fail until Root Admin unposts it to draft
  const postedOrd = orders.find(o => o.order_no === 'OB-20261207-001');
  assert.throws(
    () => deleteStationeryOrderFromDataset({
      items: batchOut.items,
      ledger: batchOut.ledger,
      drafts: [],
      order: postedOrd
    }),
    /posted tidak dapat dihapus.*Unpost/i
  );

  // Once Root Admin unposts posted order, stock reverses and draft order can be deleted cleanly
  const unposted = reversePostedOrderStockEffect({
    items: batchOut.items,
    ledger: batchOut.ledger,
    order: postedOrd
  });
  assert.equal(unposted.draftOrder.status, 'draft');
  assert.equal(unposted.items.find(i => i.id === items[0].id).current_stock, 10);
  assert.equal(unposted.items.find(i => i.id === items[1].id).current_stock, 8);
  assert.equal(unposted.ledger.length, 0);

  const afterUnpostDel = deleteStationeryOrderFromDataset({
    items: unposted.items,
    ledger: unposted.ledger,
    drafts: [unposted.draftOrder],
    order: unposted.draftOrder
  });
  assert.equal(afterUnpostDel.status, 'draft');
  assert.equal(afterUnpostDel.drafts.length, 0);

  // Verify UI hides delete when posted, gates Unpost to Root Admin, and requires confirmation for PR draft delete
  const opsViewsText = readOpsBundleText();
  const orderRowSlice = opsViewsText.slice(
    opsViewsText.indexOf('const renderOrderRowHtml = ord =>'),
    opsViewsText.indexOf('const renderLineRowHtml = ln =>')
  );
  assert.ok(orderRowSlice.includes('const deleteBtnHtml = isDraft'));
  assert.ok(orderRowSlice.includes('(!isDraft && isRootAdmin)'));

  const orderModalSlice = opsViewsText.slice(
    opsViewsText.indexOf('const openOrderDetailModal = ord =>'),
    opsViewsText.indexOf('const openTransactionModal = ')
  );
  assert.ok(orderModalSlice.includes("${isDraft ? '<button type=\"button\" class=\"btn btn-danger\" id=\"ops-atk-detail-delete\">Hapus</button>' : ''}"));
  assert.ok(orderModalSlice.includes('(!isDraft && isRootAdmin)'));
  assert.ok(orderModalSlice.includes("if (!ord || ord.status !== 'draft') return;"));

  const prSlice = opsViewsText.slice(
    opsViewsText.indexOf('const renderPrHistoryRowHtml = d =>'),
    opsViewsText.indexOf("host.querySelector('#ops-srep-atk-xlsx')")
  );
  assert.ok(prSlice.includes('if (!isRootAdmin || !target || target.status !== \'posted\') return;'));
  assert.ok(prSlice.includes('id="ops-pr-delete-draft"'));
  assert.ok(prSlice.includes("if (!target || target.status !== 'draft') return;"));
  assert.ok(prSlice.includes('triggerPrDraftDelete(target)'));
});

test('Report ATK compact Nama Item width, uniform Report 2 & 3 dept column width, grid borders, and Stock Movement Rincian Barang card', () => {
  const workspaceCss = fs.readFileSync('assets/css/workspace.css', 'utf8');
  const opsViewsText = readOpsBundleText();

  // 1. Report Stock Periodik & Purchase Plan Suggestion use atk-compact-wrap + bounded Nama Item + grid borders
  assert.ok(workspaceCss.includes('.ops-stack .atk-compact-wrap'));
  const compactSlice = workspaceCss.slice(
    workspaceCss.indexOf('.ops-stack .atk-compact-wrap'),
    workspaceCss.indexOf('.atk-pr-decision-wrap')
  );
  assert.ok(compactSlice.includes('width: auto;'), 'atk-compact-table must not stretch Nama Item to 100%');
  assert.ok(compactSlice.includes('max-width: 240px;'), 'Nama Item column must be capped cleanly');
  assert.ok(compactSlice.includes('border-bottom: 1px solid var(--line);'));
  assert.ok(!compactSlice.includes('border-right: 1px solid var(--line);'), 'Screen tables must use horizontal row lines only (no vertical column borders)');

  const stockViewSlice = opsViewsText.slice(
    opsViewsText.indexOf('export async function renderStationeryStockView'),
    opsViewsText.indexOf('function formatIndoLongDate')
  );
  assert.ok(stockViewSlice.includes('class="table-wrap atk-compact-wrap"'));
  const planViewSlice = opsViewsText.slice(
    opsViewsText.indexOf('export async function renderStationeryReportsView'),
    opsViewsText.indexOf('export async function renderStationeryMaterialsView')
  );
  assert.ok(planViewSlice.includes('class="table-wrap atk-compact-wrap"'));

  // 2. Consistent department column width across Report 2 (Barang Keluar Per Departemen) & Report 3 (Barang Terfavorit)
  const deptRuleStart = workspaceCss.indexOf('.atk-matrix-table.atk-matrix-fit th.col-dept-fit');
  const deptRuleSlice = workspaceCss.slice(deptRuleStart, deptRuleStart + 320);
  assert.ok(deptRuleSlice.includes('tfoot th.col-dept-fit'));
  assert.ok(deptRuleSlice.includes('width: 104px;'));
  assert.ok(deptRuleSlice.includes('min-width: 104px;'));
  assert.ok(deptRuleSlice.includes('max-width: 104px;'));

  // Row-only borders (no vertical column lines) on matrix & grid screen tables
  const matrixRuleSlice = workspaceCss.slice(
    workspaceCss.indexOf('.atk-matrix-table th,'),
    workspaceCss.indexOf('.atk-matrix-table thead th')
  );
  assert.ok(!matrixRuleSlice.includes('border-right: 1px solid var(--line);'));
  const gridRuleSlice = workspaceCss.slice(
    workspaceCss.indexOf('.ops-stack .atk-grid-table th,'),
    workspaceCss.indexOf('.ops-stack .atk-grid-table thead th')
  );
  assert.ok(gridRuleSlice.includes('border-bottom: 1px solid var(--line);'));
  assert.ok(!gridRuleSlice.includes('border-right: 1px solid var(--line);'));

  // Sidebar PWA install button above Sign Out must be removed
  const indexHtml = fs.readFileSync('index.html', 'utf8');
  assert.ok(!indexHtml.includes('id="pwa-install-btn-sidebar"'), 'Sidebar PWA install button above Sign Out must be removed');
  assert.ok(indexHtml.includes('id="pwa-install-btn-topbar"'), 'Topbar PWA install button remains available');

  // 3 & 4. Stock Movement Input uses Report-Driver-style 2-card switcher so only 1 table shows per view
  assert.ok(workspaceCss.includes('.ops-stack .atk-grid-table'));
  const mvViewSlice = opsViewsText.slice(
    opsViewsText.indexOf('export async function renderStationeryInputView'),
    opsViewsText.indexOf('function renderAtkBarChartSvg')
  );
  assert.ok(mvViewSlice.includes('class="drv-report-cards"'));
  assert.ok(mvViewSlice.includes('data-atk-input-card="orders"'));
  assert.ok(mvViewSlice.includes('data-atk-input-card="lines"'));
  assert.ok(mvViewSlice.includes('${activeBodyCardHtml}'));
  assert.ok(mvViewSlice.includes('Rincian Barang'));
  assert.ok(mvViewSlice.includes('id="ops-atk-lines-search"'));
  assert.ok(mvViewSlice.includes('id="ops-atk-lines-tbody"'));
  assert.ok(
    mvViewSlice.includes('<th>Tanggal</th>') &&
    mvViewSlice.includes('<th>Type</th>') &&
    mvViewSlice.includes('<th>Departemen</th>') &&
    mvViewSlice.includes('<th>Item</th>') &&
    mvViewSlice.includes('<th class="num">Qty</th>') &&
    mvViewSlice.includes('<th class="c">Satuan</th>') &&
    mvViewSlice.includes('<th>Keterangan</th>') &&
    mvViewSlice.includes('<th class="c">Status</th>')
  );

  // Functional flattening & filtering across posted and draft orders
  const sampleOrders = normalizeStationeryOrders({
    movements: [
      {
        id: 'mv-line-1',
        tx_date: '2026-12-01',
        tx_type: 'OUT',
        item_id: 'stk-1',
        item_code: '10001',
        item_name: 'KERTAS HVS A4',
        qty: 3,
        unit: 'RIM',
        sloc_canonical: 'HR GA',
        notes: 'Rutin bulanan',
        reference_no: 'OB-20261201-001'
      },
      {
        id: 'mv-line-2',
        tx_date: '2026-12-01',
        tx_type: 'IN',
        item_id: 'stk-2',
        item_code: '10002',
        item_name: 'PULPEN HITAM',
        qty: 12,
        unit: 'PCS',
        sloc_canonical: 'PURCHASING',
        notes: 'Datang vendor',
        reference_no: 'OB-20261201-002'
      }
    ],
    drafts: [
      {
        id: 'draft-line-1',
        order_no: 'OB-20261202-001',
        tx_date: '2026-12-02',
        department: 'F & A',
        tx_type: 'OUT',
        status: 'draft',
        lines: [
          { item_id: 'stk-1', item_code: '10001', item_name: 'KERTAS HVS A4', qty: 2, unit: 'RIM', notes: 'Audit' }
        ]
      }
    ]
  });

  const flatLines = flattenStationeryOrderLines(sampleOrders);
  assert.equal(flatLines.length, 3);
  assert.equal(flatLines[0].status, 'draft');
  assert.equal(flatLines[0].department, 'F & A');
  assert.equal(flatLines[0].item_name, 'KERTAS HVS A4');
  assert.equal(flatLines[0].qty, 2);
  assert.equal(flatLines[0].unit, 'RIM');
  assert.equal(flatLines[0].notes, 'Audit');
  assert.equal(flatLines[0].type_label, 'Barang Keluar');

  assert.equal(filterStationeryOrderLines(flatLines, 'posted').length, 2);
  assert.equal(filterStationeryOrderLines(flatLines, 'barang masuk').length, 1);
  assert.equal(filterStationeryOrderLines(flatLines, 'audit').length, 1);
});

test('Purchase Plan Suggestion 2-card switcher, Purchase Requisition Posting PR, snapshot trail, and Root Admin Unpost workflow', () => {
  const opsViewsText = readOpsBundleText();
  const planSlice = opsViewsText.slice(
    opsViewsText.indexOf('export async function renderStationeryReportsView'),
    opsViewsText.indexOf('export async function renderStationeryMaterialsView')
  );

  // 1. 2-card switcher mirroring Order Barang / Rincian Barang
  assert.ok(planSlice.includes('data-atk-plan-card="suggestion"'));
  assert.ok(planSlice.includes('data-atk-plan-card="history"'));
  assert.ok(planSlice.includes('1. Purchase Plan Suggestion'));
  assert.ok(planSlice.includes('2. Purchase Requisition'));
  assert.ok(planSlice.includes('id="ops-pr-history-tbody"'));
  assert.ok(planSlice.includes('id="ops-pr-history-search"'));
  assert.ok(!planSlice.includes('Draft Purchase Requisition Tersimpan'));

  // 2. Editor buttons: Kembali ke Suggestion, Simpan Draft, Posting PR, Print Purchase Requisition
  assert.ok(planSlice.includes('id="ops-pr-back"'));
  assert.ok(planSlice.includes('id="ops-pr-save-draft"'));
  assert.ok(planSlice.includes('id="ops-pr-post"'));
  assert.ok(planSlice.includes('Posting PR'));
  assert.ok(planSlice.includes('id="ops-pr-print"'));
  assert.ok(planSlice.includes('id="ops-pr-unpost"'));
  assert.ok(planSlice.includes('class="btn btn-sm btn-secondary atk-pr-unpost"'));

  // 3. Posted PR snapshot creation, normalization, filtering, and Root Admin Unpost
  const draftBase = {
    id: 'pr-1',
    draftCode: 'PR-202612-001',
    title: 'Purchase Requisition ATK (Weekly)',
    purchasePeriod: '1w',
    docDate: '2026-12-04',
    manualItemIds: ['item-manual-1'],
    rowOverrides: { 'item-1': { decisionQty: '12' } }
  };
  const reqRows = [
    {
      id: 'item-1',
      priority: 1,
      favRank: 1,
      item_code: '10001',
      item_name: 'KERTAS HVS A4',
      currentStock: 4,
      periodRequirement: 10,
      minStock: 20,
      warehouseCapacity: 50,
      unit: 'RIM',
      conversionQty: 1,
      suggestedPurchaseQty: 16,
      purchaseUnit: 'RIM',
      frequency: 'Very Fast Moving',
      frequencyMultiplier: 1.5,
      decisionQty: '12',
      convertedDecisionQty: 12,
      isDecisionAdjusted: true,
      isManualAdded: false
    },
    {
      id: 'item-manual-1',
      priority: 2,
      favRank: 8,
      item_code: '10002',
      item_name: 'STAPLES NO 10',
      currentStock: 5,
      periodRequirement: 0,
      minStock: 0,
      warehouseCapacity: 0,
      unit: 'BOX',
      conversionQty: 1,
      suggestedPurchaseQty: 0,
      purchaseUnit: 'BOX',
      frequency: 'Very Fast Moving',
      frequencyMultiplier: 1.5,
      decisionQty: '0',
      convertedDecisionQty: 0,
      isDecisionAdjusted: false,
      isManualAdded: true
    }
  ];
  const posted = buildPostedPrRecord({
    draft: draftBase,
    reqRows,
    periodWindow: {
      periodLabel: 'Weekly',
      dateRangeLabel: '2026-12-06 to 2026-12-12 (Sun - Sat)',
      requirementColumnLabel: 'Kebutuhan 1 Minggu'
    },
    postedBy: 'Samsul Hariyadi',
    nowIso: '2026-12-04T08:00:00.000Z'
  });
  assert.equal(posted.status, 'posted');
  assert.equal(posted.buyItemCount, 1);
  assert.equal(posted.attachedItemCount, 2);
  assert.equal(posted.snapshotRows.length, 2);
  assert.equal(posted.snapshotRows[0].decisionQty, '12');
  assert.equal(posted.postedBy, 'Samsul Hariyadi');

  const normalized = normalizeStationeryPrRecords([
    posted,
    { id: 'pr-legacy', draftCode: 'PR-202611-001', title: 'Legacy Draft', docDate: '2026-11-25', buyItemCount: 3, attachedItemCount: 5 }
  ]);
  assert.equal(normalized[0].status, 'posted');
  assert.equal(normalized[1].status, 'draft');
  assert.equal(filterStationeryPrRecords(normalized, 'posted').length, 1);
  assert.equal(filterStationeryPrRecords(normalized, 'KERTAS HVS').length, 1);
  assert.equal(filterStationeryPrRecords(normalized, 'PR-202611-001').length, 1);

  const unlocked = unpostPrRecord(posted, { nowIso: '2026-12-04T09:00:00.000Z' });
  assert.equal(unlocked.status, 'draft');
  assert.equal(unlocked.postedAt, '');
  assert.equal(unlocked.snapshotRows.length, 0);
  assert.equal(unlocked.rowOverrides['item-1'].decisionQty, '12');
  assert.ok(unlocked.manualItemIds.includes('item-manual-1'));
});

test('renderChunkedRows renders Frame 1 slice immediately, flushes synchronously for sort, cancels stale runs, and handles empty state', async () => {
  const { renderChunkedRows } = await import('../assets/js/common.js');

  const createMockTbody = () => ({
    innerHTML: '',
    isConnected: true,
    insertAdjacentHTML(_pos, html) {
      this.innerHTML += html;
    }
  });

  // 1. Empty array renders emptyHtml and triggers onComplete immediately
  const emptyBody = createMockTbody();
  let emptyCompleted = 0;
  renderChunkedRows(emptyBody, [], row => `<tr><td>${row}</td></tr>`, {
    emptyHtml: '<tr><td colspan="1">Kosong</td></tr>',
    onComplete: () => { emptyCompleted++; }
  });
  assert.equal(emptyBody.innerHTML, '<tr><td colspan="1">Kosong</td></tr>');
  assert.equal(emptyCompleted, 1);
  assert.equal(emptyBody._flushChunks, null);

  // 2. Synchronous Frame 1 slice + _flushChunks synchronous completion
  const rows = Array.from({ length: 12 }, (_, idx) => ({ id: idx + 1 }));
  const flushBody = createMockTbody();
  let flushCompleted = 0;
  renderChunkedRows(flushBody, rows, r => `<tr data-id="${r.id}"><td>${r.id}</td></tr>`, {
    initialCount: 4,
    chunkSize: 3,
    onComplete: () => { flushCompleted++; }
  });
  const firstMatches = flushBody.innerHTML.match(/<tr /g) || [];
  assert.equal(firstMatches.length, 4, 'Frame 1 slice must render synchronously');
  assert.equal(typeof flushBody._flushChunks, 'function');
  assert.equal(flushCompleted, 0);

  flushBody._flushChunks();
  const flushedMatches = flushBody.innerHTML.match(/<tr /g) || [];
  assert.equal(flushedMatches.length, 12, '_flushChunks must synchronously append remaining rows');
  assert.equal(flushCompleted, 1);
  assert.equal(flushBody._flushChunks, null);

  // 3. Async progressive chunk completion + newer call cancels stale token
  const asyncBody = createMockTbody();
  const renderedRuns = [];
  renderChunkedRows(asyncBody, ['old1', 'old2', 'old3', 'old4'], v => `<tr><td>${v}</td></tr>`, {
    initialCount: 1,
    chunkSize: 1,
    onComplete: () => renderedRuns.push('old')
  });
  renderChunkedRows(asyncBody, ['new1', 'new2', 'new3'], v => `<tr><td>${v}</td></tr>`, {
    initialCount: 1,
    chunkSize: 1,
    onComplete: () => renderedRuns.push('new')
  });

  await new Promise(resolve => setTimeout(resolve, 40));
  assert.ok(!asyncBody.innerHTML.includes('old'), 'Superseded render chunks must never overwrite newer render');
  assert.ok(asyncBody.innerHTML.includes('new1') && asyncBody.innerHTML.includes('new2') && asyncBody.innerHTML.includes('new3'));
  assert.deepEqual(renderedRuns, ['new']);
});

test('buildLeadRegisterQaItems produces identical output with precomputed scoring and reuses memoized question labels', async () => {
  const { buildLeadRegisterQaItems } = await import('../assets/js/workspace-logic.js');
  const { recalculateLeadScore } = await import('../assets/js/vacancy-logic.js');

  const vacancies = [
    {
      name: 'Staff Administrasi',
      questions: [
        { id: 'q_excel', label: 'Pengalaman Microsoft Excel', type: 'select' },
        { id: 'q_shift', label: 'Bersedia Shift', type: 'radio' }
      ]
    }
  ];
  const applySchema = {
    fields: [
      { id: 'f_domisili', label: 'Domisili KTP' }
    ]
  };
  const lead = {
    position: 'Staff Administrasi',
    source: 'Jobstreet',
    city: 'Pasuruan',
    district: 'Bangil',
    experience_details: {
      q_excel: 'Mahir',
      q_shift: 'Ya',
      f_domisili: 'Pasuruan'
    }
  };

  const precomputedScoring = recalculateLeadScore(lead, vacancies, DEFAULT_RECRUITMENT_SCORING_CONFIG);
  const itemsWithoutScoring = buildLeadRegisterQaItems(lead, {
    vacancies,
    applySchema,
    scoringConfig: DEFAULT_RECRUITMENT_SCORING_CONFIG
  });
  const itemsWithScoring = buildLeadRegisterQaItems(lead, {
    vacancies,
    applySchema,
    scoringConfig: DEFAULT_RECRUITMENT_SCORING_CONFIG,
    scoring: precomputedScoring
  });
  const itemsRepeat = buildLeadRegisterQaItems(lead, {
    vacancies,
    applySchema,
    scoringConfig: DEFAULT_RECRUITMENT_SCORING_CONFIG,
    scoring: precomputedScoring
  });

  assert.deepEqual(itemsWithScoring, itemsWithoutScoring);
  assert.deepEqual(itemsRepeat, itemsWithScoring);
  assert.ok(itemsWithScoring.pairs.some(p => p.question === 'Pengalaman Microsoft Excel' && p.answer === 'Mahir'));
  assert.ok(itemsWithScoring.pairs.some(p => p.question === 'Domisili KTP' && p.answer === 'Pasuruan'));
});

test('Report ATK and Purchase Plan Suggestion gate heavy plan computations on inactive tabs', () => {
  const opsViewsText = readOpsBundleText();

  const stockViewSlice = opsViewsText.slice(
    opsViewsText.indexOf('export async function renderStationeryStockView'),
    opsViewsText.indexOf('function formatIndoLongDate')
  );
  assert.ok(
    stockViewSlice.includes("if (activeTab === 'periodik') {") &&
    stockViewSlice.includes('getStationeryPlanMemoized(') &&
    stockViewSlice.includes('buildPurchasePlanSuggestions'),
    'renderStationeryStockView must only run buildPurchasePlanSuggestions on the periodik tab'
  );

  const planSlice = opsViewsText.slice(
    opsViewsText.indexOf('export async function renderStationeryReportsView'),
    opsViewsText.indexOf('export async function renderStationeryMaterialsView')
  );
  assert.ok(
    planSlice.includes('const getPlanLazy = () => {') &&
    planSlice.includes('_lazyPlan = getStationeryPlanMemoized(') &&
    planSlice.includes('buildPurchasePlanSuggestions') &&
    planSlice.includes("const plan = (mode === 'requisition' || activeCard === 'suggestion') ? getPlanLazy() : null;"),
    'renderStationeryReportsView must compute Purchase Plan Suggestions lazily only for suggestion or requisition mode'
  );
  assert.ok(
    planSlice.includes("filteredPrRecords = activeCard === 'history' ? filterStationeryPrRecords(prRecords, prSearchQuery) : [];"),
    'renderStationeryReportsView must serve PR history card directly without running suggestion plan math'
  );
});

test('Phase 15: Operational date parsers handle external text/serials and format display periods as dd-mm-yyyy', () => {
  assert.equal(parseExcelOrTextDate('08-12-2026'), '2026-12-08');
  assert.equal(parseExcelOrTextDate('8 Des 2026'), '2026-12-08');
  assert.equal(parseExcelOrTextDate(46364), '2026-12-08');

  const mealWin = getWeeklyMealPeriodWindow('2026-12-08');
  assert.match(mealWin.label, /\d{2}-\d{2}-\d{4} s\/d .*\d{2}-\d{2}-\d{4}$/);

  const drvWin = getDriverPeriodWindow('2026-12', 'P1');
  assert.equal(drvWin.headerLabel, '01-12-2026 s/d 15-12-2026');

  const planWin = computeNextPurchasePlanWindow('1w', '2026-12-08');
  assert.match(planWin.dateRangeLabel, /^\d{2}-\d{2}-\d{4} s\/d \d{2}-\d{2}-\d{4} \(/);

  const opsViewsText = readOpsBundleText();
  assert.ok(opsViewsText.includes('formatDmyDash'));
  assert.ok(opsViewsText.includes('function formatIndoLongDate'), 'Keep formatIndoLongDate test-slice anchor intact');
});

test('PR Print Page 1 uses 5 columns without Current Stock, exports XLSX, and makes Menyetujui signature configurable', () => {
  const opsViewsText = readOpsBundleText();
  const printPrSlice = opsViewsText.slice(
    opsViewsText.indexOf('function buildPurchaseRequisitionPrintPagesHtml'),
    opsViewsText.indexOf('export async function renderStationeryReportsView')
  );
  const page1Slice = printPrSlice.slice(
    printPrSlice.indexOf('const page1Html = `'),
    printPrSlice.indexOf('const attachRowsHtml =')
  );
  assert.match(
    page1Slice,
    /No<\/th>\s*<th[^>]*>Kode Material<\/th>\s*<th[^>]*>Nama Item<\/th>\s*<th[^>]*>Purchase<br>Qty<\/th>\s*<th[^>]*>Unit<\/th>/,
    'Page 1 PR table must contain strictly No, Kode Material, Nama Item, Purchase<br>Qty, Unit'
  );
  assert.ok(!page1Slice.includes('Current Stock'), 'Page 1 PR table must not include Current Stock');
  assert.ok(!page1Slice.includes('PERIODE KEBUTUHAN'), 'Page 1 PR header must omit PERIODE KEBUTUHAN per attached format');
  assert.ok(!page1Slice.includes('JUDUL'), 'Page 1 PR header must omit JUDUL per attached format');
  assert.ok(!page1Slice.includes('${prNoLabel}'), 'Page 1 PR header must omit NO. PR/NO. DRAFT per attached format');
  assert.ok(printPrSlice.includes('<th class="c">${purchaseItems.length}</th>\n          <th class="c">ITEM</th>'), 'Page 1 PR footer must place count and ITEM in separate Purchase Qty & Unit columns');
  assert.ok(printPrSlice.includes('colspan="5"'), 'Empty PR Page 1 row must span 5 columns');
  assert.ok(printPrSlice.includes('meta.showApprovedSignature'), 'PR Print must conditionally render Menyetujui signature');

  const driverReportsText = fs.readFileSync('assets/js/driver-reports.js', 'utf8');
  assert.ok(driverReportsText.includes('.atk-pr-main-table thead th') && driverReportsText.includes('#b4c6e7'), 'PR Page 1 print CSS must use #b4c6e7 header fill');

  // Verify XLSX export triggers in both PR editor and PR history rows, plus settings toggle
  const planSlice = opsViewsText.slice(
    opsViewsText.indexOf('export async function renderStationeryReportsView'),
    opsViewsText.indexOf('export async function renderStationeryMaterialsView')
  );
  assert.ok(planSlice.includes('id="ops-pr-xlsx"'), 'PR editor must include Export XLSX button');
  assert.ok(planSlice.includes('atk-draft-xlsx'), 'PR history rows must include Export XLSX button');
  assert.ok(planSlice.includes('buildPurchaseRequisitionXlsxSheets'), 'PR XLSX export must use buildPurchaseRequisitionXlsxSheets');

  assert.ok(opsViewsText.includes('id="set-stk-pr-show-approved"'));
  assert.ok(opsViewsText.includes('id="set-stk-pr-show-approved-tab5"'));

  // Default setting omits approved signature
  assert.equal(DEFAULT_OPS_SETTINGS.stationery.prConfig.showApprovedSignature, false);
  const normDefault = normalizeOpsSettings({});
  assert.equal(normDefault.stationery.prConfig.showApprovedSignature, false);
  const normEnabled = normalizeOpsSettings({ stationery: { prConfig: { showApprovedSignature: true } } });
  assert.equal(normEnabled.stationery.prConfig.showApprovedSignature, true);

  const sampleReqRows = [
    {
      id: 'i1',
      priority: 1,
      rank: 1,
      item_code: '10001',
      item_name: 'KERTAS HVS A4',
      currentStock: 4,
      periodRequirement: 10,
      minStock: 20,
      warehouseCapacity: 50,
      unit: 'RIM',
      purchaseUnit: 'RIM',
      suggestedPurchaseQty: 16,
      decisionQty: '12',
      convertedDecisionQty: 12,
      frequency: 'Very Fast Moving'
    }
  ];
  const sampleDraft = {
    status: 'posted',
    draftCode: 'PR-202612-001',
    title: 'Purchase Requisition ATK (Weekly)',
    docDate: '2026-12-09',
    locationLabel: 'Pasuruan',
    preparedBy: { name: 'AYUK NUR KHOTIFAH', title: 'STAFF HR & GA' },
    approvedBy: { name: 'SAMSUL HARIYADI', title: 'HR & GA MANAGER' }
  };
  const sampleWin = {
    periodLabel: 'Weekly',
    dateRangeLabel: '09-12-2026 s/d 15-12-2026',
    requirementColumnLabel: 'Kebutuhan 1 Minggu'
  };

  // Default: only creator signature, strictly 5 columns on Sheet 1 matching attached Page 1 layout
  const xlsxDefault = buildPurchaseRequisitionXlsxSheets({
    draft: sampleDraft,
    reqRows: sampleReqRows,
    periodWindow: sampleWin,
    stationerySettings: normDefault.stationery,
    formatDate: () => '09-12-2026'
  });
  assert.equal(xlsxDefault.filename, 'Purchase_Requisition_PR-202612-001.xlsx');
  assert.equal(xlsxDefault.sheets.length, 2);
  const s1Aoa = xlsxDefault.sheets[0].aoa;
  assert.deepEqual(s1Aoa[0], ['PT. MITRA BINAMANDIRI MAKMUR']);
  assert.deepEqual(s1Aoa[1], ['PURCHASE REQUISITION']);
  assert.deepEqual(s1Aoa[2], []);
  assert.deepEqual(s1Aoa[3], ['No', 'Kode Material', 'Nama Item', 'Purchase Qty', 'Unit']);
  assert.deepEqual(s1Aoa[4], [1, '10001', 'KERTAS HVS A4', 12, 'RIM']);
  assert.deepEqual(s1Aoa[5], ['TOTAL ITEM DIBELI', '', '', 1, 'ITEM']);
  assert.deepEqual(xlsxDefault.sheets[0].merges, [{ s: { r: 5, c: 0 }, e: { r: 5, c: 2 } }]);
  assert.ok(!s1Aoa.some(row => row.includes('PERIODE KEBUTUHAN') || row.includes('NO. PR')), 'Sheet 1 XLSX must omit PERIODE KEBUTUHAN and NO. PR per attached format');
  assert.ok(!s1Aoa.some(row => row.includes('Menyetujui,')), 'Default XLSX export must omit Menyetujui signature');
  assert.ok(s1Aoa.some(row => row.includes('Dibuat oleh,') && row.length === 1), 'Default XLSX export must render creator signature only');
  assert.equal(xlsxDefault.sheets[1].name, 'Lampiran PR');
  assert.ok(xlsxDefault.sheets[1].aoa[3].includes('PERIODE KEBUTUHAN'), 'Lampiran PR sheet keeps its original header format');

  // Enabled in settings: both creator and Menyetujui signatures appear
  const xlsxWithApproved = buildPurchaseRequisitionXlsxSheets({
    draft: sampleDraft,
    reqRows: sampleReqRows,
    periodWindow: sampleWin,
    stationerySettings: normEnabled.stationery,
    formatDate: () => '09-12-2026'
  });
  const s1WithApp = xlsxWithApproved.sheets[0].aoa;
  assert.ok(s1WithApp.some(row => row.includes('Dibuat oleh,') && row.includes('Menyetujui,')), 'Enabled setting must include both Dibuat oleh and Menyetujui in XLSX');
});

test('Phase 18.1: Auto-detect and parse real Laporan_Absensi_Sync_2026-12-06_sampai_2026-12-07.xlsx (Radin + PT MBM)', () => {
  const wbPath = 'Laporan_Absensi_Sync_2026-12-06_sampai_2026-12-07.xlsx';
  assert.ok(fs.existsSync(wbPath), 'Laporan_Absensi_Sync sample workbook must exist in repo root');
  const wb = read(fs.readFileSync(wbPath), { type: 'buffer' });
  const sheets = wb.SheetNames.map(name => ({
    name,
    aoa: utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' })
  }));

  const detected = detectAttendanceWorkbookSource(sheets);
  assert.equal(detected.sourceType, 'laporan_absensi_sync');
  assert.equal(detected.sheetName, 'Laporan Absensi');

  const matchedSheet = sheets.find(s => s.name === detected.sheetName);
  assert.ok(matchedSheet, 'Matched sheet must exist in workbook');
  const parsed = parseAttendanceRowsBySource(detected.sourceType, matchedSheet.aoa);
  assert.equal(parsed.length, 73, `Expected all 73 data rows from ${wbPath}, got ${parsed.length}`);

  const siroj = parsed.find(r => r.employee_no === 'ST 230505' && r.work_date === '2026-12-07');
  assert.ok(siroj, 'ST 230505 on 2026-12-07 must be parsed');
  assert.equal(siroj.check_in, '07:43:00');
  assert.equal(siroj.check_out, '16:01:00');
  assert.equal(siroj.raw_payload?.rawCode, 'DL1');
  assert.equal(siroj.raw_code, 'H');

  const dayOffRow = parsed.find(r => r.employee_no === 'ST 130116' && r.work_date === '2026-12-06');
  assert.ok(dayOffRow, 'Day Off row for ST 130116 must be parsed');
  assert.equal(dayOffRow.check_in, '');
  assert.equal(dayOffRow.check_out, '');
  assert.equal(dayOffRow.raw_code, 'OFF');

  const needHrRow = parsed.find(r => r.employee_no === 'SFRD2345' && r.work_date === '2026-12-07');
  assert.ok(needHrRow);
  assert.equal(needHrRow.source_status, 'PERLU_PEMERIKSAAN_HR');
  assert.ok(!parsed.some(r => String(r.check_in || '').includes('Belum') || String(r.check_out || '').includes('Belum')));

  // Verify same Sync format also parses Radin employees (RN ...) cleanly
  const radinSyncAoa = [
    matchedSheet.aoa[0],
    ['RN 20013', 'HERU RADIN', 'RADIN', 'RADIN', 'STAFF', '07-12-2026', 'Weekday', '0800-1700', '08:00-17:00', '08:00', '17:00', 'H', '', '', '08:01', 'Belum Clock Out', 'Ontime', '', '']
  ];
  assert.equal(detectAttendanceWorkbookSource([{ name: 'Laporan Absensi', aoa: radinSyncAoa }])?.sourceType, 'laporan_absensi_sync');
  const [rnRow] = parseLaporanAbsensiSyncRows(radinSyncAoa);
  assert.equal(rnRow.employee_no, 'RN 20013');
  assert.equal(rnRow.home_base, 'RADIN');
  assert.equal(rnRow.check_in, '08:01:00');
  assert.equal(rnRow.check_out, '');
});

test('Phase 18.2: Audited Mon-Fri & Saturday Ekstra Meal intervals (19:00/21:00/23:00/overnight) + payroll helpers', () => {
  const settings = DEFAULT_OPS_SETTINGS;
  const emp = { id: 'e-me', employee_no: 'ST 7777', full_name: 'STAFF AUDITED MEAL', department: 'HR GA', home_base: 'PASURUAN', employment_status: 'TETAP' };

  // Mon-Fri starts at 17:00 (19=6k, 21=12k, 23=20k, 01=30k, 03=40k)
  for (const [checkOut, expectedEkstra] of [
    ['15:00:00', 0],
    ['17:00:00', 0],
    ['18:59:00', 0],
    ['19:00:00', 6000],
    ['21:00:00', 12000],
    ['23:00:00', 20000],
    ['01:00:00', 30000],
    ['03:00:00', 40000]
  ]) {
    const ot = computeStaffDayOvertimeHours({
      isOffDay: false,
      isSaturday: false,
      checkIn: '07:25:00',
      checkOut,
      scheduleEnd: '17:00',
      settings
    });
    const got = calculateEkstraMeal(ot, settings);
    assert.equal(got, expectedEkstra, `Jumat checkout ${checkOut} (OT=${ot}h) expected ${expectedEkstra}, got ${got}`);
  }

  // Saturday starts at 15:00 (17=6k, 19=12k, 21=20k, 23=30k, 01=40k)
  for (const [checkOut, expectedEkstra] of [
    ['15:00:00', 0],
    ['16:59:00', 0],
    ['17:00:00', 6000],
    ['19:00:00', 12000],
    ['21:00:00', 20000],
    ['23:00:00', 30000],
    ['01:00:00', 40000]
  ]) {
    const ot = computeStaffDayOvertimeHours({
      isOffDay: false,
      isSaturday: true,
      checkIn: '07:25:00',
      checkOut,
      scheduleEnd: '12:00',
      settings
    });
    const got = calculateEkstraMeal(ot, settings);
    assert.equal(got, expectedEkstra, `Sabtu checkout ${checkOut} (OT=${ot}h) expected ${expectedEkstra}, got ${got}`);
  }

  // Full report check: Fri 19:00 => 10k + 6k; Sat 15:00 => 7.5k + 0
  const mealRep = processStaffMealAllowanceReport({
    anchorDateIso: '2026-12-04',
    employees: [emp],
    rawEvents: [
      { employee_no: 'ST 7777', work_date: '2026-12-04', check_in: '07:25:00', check_out: '19:00:00' },
      { employee_no: 'ST 7777', work_date: '2026-12-05', check_in: '07:25:00', check_out: '15:00:00' }
    ],
    settings
  });
  assert.equal(mealRep.rows[0].totalAmount, 17500);
  assert.equal(mealRep.rows[0].totalEkstraMealAmount, 6000);

  // Cutoff period resolver: 6 Des 2026 - 5 Jan 2027 = Desember 2026 ('2026-12')
  assert.equal(getStaffPayrollPeriodKeyForDate('2026-12-09', settings), '2026-12');
  assert.equal(getStaffPayrollPeriodKeyForDate('2026-12-05', settings), '2026-11');
  assert.equal(shiftMonthKey('2027-01', -1), '2026-12');
  assert.equal(shiftMonthKey('2026-12', 1), '2027-01');
  assert.equal(resolveDefaultStaffFocusDate({
    windowDates: ['2026-12-07', '2026-12-08', '2026-12-09'],
    dayMeta: [],
    rawEvents: [],
    todayIso: '2026-12-09'
  }), '2026-12-09');
});

test('Phase 18.3: Fixed-column 2-table-per-dept Print/PDF (including 1-row depts), clean headers, 1-column normal screen table, & version.json polling helper', async () => {
  const { fetchStaticDeployVersion } = await import('../assets/js/cache.js');

  // 1-row department in Print/PDF must STILL render 2 balanced tables inside .stf-print-split-grid with fixed <colgroup>
  const mealRepOneRow = processStaffMealAllowanceReport({
    anchorDateIso: '2026-12-04',
    employees: [
      { id: 'e1', employee_no: 'ST 1', full_name: 'ALICE', department: 'FINANCE', home_base: 'PASURUAN', employment_status: 'TETAP' }
    ],
    rawEvents: [
      { employee_no: 'ST 1', work_date: '2026-12-04', check_in: '07:20:00', check_out: '19:00:00' }
    ],
    settings: DEFAULT_OPS_SETTINGS
  });
  const groupedOne = groupMealReportByDepartment(mealRepOneRow);
  const oneDeptPrintHtml = buildStaffMealDeptPrintBlockHtml(groupedOne.departments[0], mealRepOneRow.window.dayMeta, { showDeptHeader: true });
  assert.ok(oneDeptPrintHtml.includes('stf-print-split-grid'), 'Even 1-row department printout must use 2-column side-by-side split grid');
  assert.equal(oneDeptPrintHtml.match(/class="stf-print-table stf-print-table-global stf-print-table-ultra"/g)?.length, 2);
  assert.equal(oneDeptPrintHtml.match(/<colgroup>/g)?.length, 2, 'Both left and right print tables must share fixed colgroup widths');
  assert.ok(oneDeptPrintHtml.includes('stf-print-empty-row'), 'Right table must pad matching blank rows for visual symmetry');
  assert.ok(oneDeptPrintHtml.includes('SUBTOTAL FINANCE'));

  const globalHtmlOne = buildStaffMealGlobalPrintSheetHtml({
    mealRep: mealRepOneRow,
    groupedMeal: groupedOne,
    settings: DEFAULT_OPS_SETTINGS
  });
  assert.ok(globalHtmlOne.includes('stf-print-split-grid'));
  assert.ok(!globalHtmlOne.includes('hari layak · Mkn:'), 'Global printout must omit middot summary clutter');
  assert.ok(!globalHtmlOne.includes('karyawan ·'), 'Global printout must omit middot staff summary clutter');

  // Multi-row department also renders 2 tables with fixed colgroups and zero middot clutter
  const mealRepTwoRows = processStaffMealAllowanceReport({
    anchorDateIso: '2026-12-04',
    employees: [
      { id: 'e1', employee_no: 'ST 1', full_name: 'ALICE', department: 'HR GA', home_base: 'PASURUAN', employment_status: 'TETAP' },
      { id: 'e2', employee_no: 'ST 2', full_name: 'BOB', department: 'HR GA', home_base: 'PASURUAN', employment_status: 'TETAP' }
    ],
    rawEvents: [
      { employee_no: 'ST 1', work_date: '2026-12-04', check_in: '07:20:00', check_out: '19:00:00' },
      { employee_no: 'ST 2', work_date: '2026-12-04', check_in: '07:20:00', check_out: '17:00:00' }
    ],
    settings: DEFAULT_OPS_SETTINGS
  });
  const groupedMealTwoRows = groupMealReportByDepartment(mealRepTwoRows);
  const html = buildStaffMealGlobalPrintSheetHtml({
    mealRep: mealRepTwoRows,
    groupedMeal: groupedMealTwoRows,
    settings: DEFAULT_OPS_SETTINGS
  });
  assert.ok(html.includes('stf-print-split-grid'));
  assert.ok(html.includes('stf-print-table-ultra'));
  assert.equal(html.match(/<colgroup>/g)?.length, 2);
  assert.ok(!html.includes('hari layak · Mkn:'));

  // STANDALONE_PRINT_CSS must ship split-grid + table-layout:fixed ultra rules for popup print tab
  const driverReportsJs = fs.readFileSync('assets/js/driver-reports.js', 'utf8');
  assert.ok(driverReportsJs.includes('.stf-print-split-grid'));
  assert.ok(driverReportsJs.includes('table-layout: fixed;'));

  // On-screen Uang Makan table in ops-views.js is restored to normal 1-column .stf-meal-table without middot clutter
  const opsViewsJs = readOpsBundleText();
  assert.ok(opsViewsJs.includes('class="stf-meal-table"'));
  assert.ok(!opsViewsJs.includes('stf-meal-split-grid'), 'On-screen table must remain 1-column normal layout');
  assert.ok(!opsViewsJs.includes('stf-meal-table-compact'), 'On-screen table must remain normal readable size');
  assert.ok(!opsViewsJs.includes('hari layak · Mkn:'), 'On-screen dept header must omit middot summary stats');

  // fetchStaticDeployVersion reads JSON deploy stamp and skips non-JSON HTML fallbacks
  const okVer = await fetchStaticDeployVersion({
    fetchImpl: async () => ({
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({ build: '20261124-hrga-workspace-22', assetVersion: '20261124-hrga-workspace-22-abc1234567' })
    })
  });
  assert.equal(okVer?.assetVersion, '20261124-hrga-workspace-22-abc1234567');

  const htmlFallback = await fetchStaticDeployVersion({
    fetchImpl: async () => ({
      ok: true,
      headers: { get: () => 'text/html; charset=utf-8' },
      json: async () => { throw new Error('unexpected json call'); }
    })
  });
  assert.equal(htmlFallback, null);
});

test('Phase 18.4: Exclude all Reholz Surabaya from Uang Makan & Ekstra Meal + body-portaled filter-style searchable dropdown', () => {
  const sbyReholz = { id: 'e-rhz-sby', employee_no: 'ST 210202', full_name: 'NATHANIA DEVI KARUNIA', department: 'MARKETING & OPERATION', home_base: 'SURABAYA', company_entity: 'REHOLZ', employment_status: 'KONTRAK' };
  const sbyRadinAlias = { id: 'e-rad-sby', employee_no: 'RN 9901', full_name: 'STAFF RADIN SBY', department: 'RADIN', home_base: 'SBY', company_entity: 'PT RADIN MITRA LESTARI', employment_status: 'KONTRAK' };
  const pasReholz = { id: 'e-rhz-pas', employee_no: 'ST 000001', full_name: 'BRYAN SOENNARDI', department: 'R & D', home_base: 'PASURUAN', company_entity: 'REHOLZ', employment_status: 'TETAP' };
  const sbyMitra = { id: 'e-mit-sby', employee_no: 'ST 8801', full_name: 'STAFF MITRA SBY', department: 'SALES', home_base: 'SURABAYA', company_entity: 'MITRA', employment_status: 'TETAP' };

  assert.equal(isReholzSurabayaEmployee(sbyReholz), true);
  assert.equal(isReholzSurabayaEmployee(sbyRadinAlias), true);
  assert.equal(isReholzSurabayaEmployee(pasReholz), false);
  assert.equal(isReholzSurabayaEmployee(sbyMitra), false);

  const autoEx = resolveEmployeeMealException(sbyReholz, DEFAULT_OPS_SETTINGS);
  assert.equal(autoEx?.mode, 'none');
  assert.equal(autoEx?.includeEkstraMeal, false);

  const report = processStaffMealAllowanceReport({
    anchorDateIso: '2026-12-04',
    employees: [sbyReholz, sbyRadinAlias, pasReholz, sbyMitra],
    rawEvents: [
      { employee_no: 'ST 210202', work_date: '2026-12-04', check_in: '07:20:00', check_out: '21:00:00' },
      { employee_no: 'RN 9901', work_date: '2026-12-04', check_in: '07:20:00', check_out: '19:30:00' },
      { employee_no: 'ST 000001', work_date: '2026-12-04', check_in: '07:20:00', check_out: '19:30:00' },
      { employee_no: 'ST 8801', work_date: '2026-12-04', check_in: '07:20:00', check_out: '19:30:00' }
    ],
    settings: DEFAULT_OPS_SETTINGS
  });

  const rowSbyReholz = report.rows.find(r => r.employee_no === 'ST 210202');
  const rowSbyRadin = report.rows.find(r => r.employee_no === 'RN 9901');
  const rowPasReholz = report.rows.find(r => r.employee_no === 'ST 000001');
  const rowSbyMitra = report.rows.find(r => r.employee_no === 'ST 8801');

  assert.equal(rowSbyReholz.totalEligibleDays, 0);
  assert.equal(rowSbyReholz.totalAmount, 0);
  assert.equal(rowSbyReholz.totalEkstraMealAmount, 0);
  assert.equal(rowSbyRadin.totalEligibleDays, 0);
  assert.equal(rowSbyRadin.totalAmount, 0);
  assert.equal(rowSbyRadin.totalEkstraMealAmount, 0);
  assert.equal(rowPasReholz.totalAmount, 10000);
  assert.equal(rowPasReholz.totalEkstraMealAmount, 6000);
  assert.equal(rowSbyMitra.totalAmount, 10000);

  // When rule is explicitly turned off in Settings, Reholz Surabaya becomes eligible like before
  const disabledRule = normalizeOpsSettings({ attendance: { exemptReholzSurabayaFromMeal: false } });
  const dayResOff = resolveStaffDayMealEligibility({
    employee: sbyReholz,
    workDate: '2026-12-04',
    checkIn: '07:20:00',
    checkOut: '17:00:00',
    settings: disabledRule
  });
  assert.equal(dayResOff.eligible, true);
  assert.equal(dayResOff.amount, 10000);

  // Body-portaled filter-style searchable dropdown contracts
  const commonJs = fs.readFileSync('assets/js/common.js', 'utf8');
  assert.ok(commonJs.includes('searchable-select-trigger'));
  assert.ok(commonJs.includes('searchable-select-search'));
  assert.ok(commonJs.includes('document.body.appendChild(menu)'));
});

test('Phase 19: Fixed on-screen meal table sizing, incomplete-pair meal forfeit & HR queue, excluded employee hiding, and smart upload continuation with HR lock protection', () => {
  // 1. Default setting requires checkout
  assert.equal(DEFAULT_OPS_SETTINGS.attendance.mealRequireCheckout, true);
  assert.equal(normalizeOpsSettings({}).attendance.mealRequireCheckout, true);

  // 2. Consistent on-screen meal table sizing (not print PDF) & CSS contracts
  const opsViewsJs = readOpsBundleText();
  const workspaceCss = fs.readFileSync('assets/css/workspace.css', 'utf8');
  const driverReportsJs = fs.readFileSync('assets/js/driver-reports.js', 'utf8');
  assert.ok(opsViewsJs.includes('class="stf-meal-table"'));
  assert.ok(opsViewsJs.includes('stf-meal-name-wrap'));
  assert.ok(opsViewsJs.includes('stf-meal-day-cell'));
  assert.ok(opsViewsJs.includes('<colgroup>'));
  assert.ok(!opsViewsJs.includes('stf-meal-split-grid'));
  assert.ok(!opsViewsJs.includes('stf-meal-table-compact'));
  assert.ok(workspaceCss.includes('.stf-meal-table') && workspaceCss.includes('table-layout: fixed;'));
  assert.ok(workspaceCss.includes('.stf-meal-name-text'));
  assert.ok(workspaceCss.includes('.stf-meal-day-cell'));
  assert.ok(driverReportsJs.includes('stf-print-table-ultra'), 'Print PDF layout preserved intact');

  // 3. Incomplete clockin/clockout forfeits meal & routes unconfirmed rows to PERLU_PEMERIKSAAN_HR
  const staffA = { id: 's-a', employee_no: 'ST 1001', full_name: 'BUDI STAFF', department: 'HR GA', home_base: 'PASURUAN', company_entity: 'MITRA', employment_status: 'TETAP' };
  const staffB = { id: 's-b', employee_no: 'ST 1002', full_name: 'CITRA STAFF', department: 'HR GA', home_base: 'PASURUAN', company_entity: 'MITRA', employment_status: 'TETAP' };
  const periodEval = processStaffAttendancePeriod({
    periodKey: '2026-11',
    employees: [staffA, staffB],
    rawEvents: [
      { employee_no: 'ST 1001', work_date: '2026-12-04', check_in: '07:20:00', check_out: '', source_type: 'laporan_absensi_sync', source_status: 'H' },
      { employee_no: 'ST 1002', work_date: '2026-12-04', check_in: '', check_out: '19:30:00', source_type: 'laporan_absensi_sync', source_status: 'H' }
    ],
    settings: DEFAULT_OPS_SETTINGS
  });
  const dayNoOut = periodEval.summaries.find(s => s.employee_no === 'ST 1001').days.find(d => d.work_date === '2026-12-04');
  const dayNoIn = periodEval.summaries.find(s => s.employee_no === 'ST 1002').days.find(d => d.work_date === '2026-12-04');
  assert.equal(dayNoOut.code, 'PERLU_PEMERIKSAAN_HR');
  assert.equal(dayNoOut.needs_review, true);
  assert.ok(dayNoOut.ruleFlags.includes('Tanpa Clock Out'));
  assert.equal(dayNoOut.getsMealAllowance, false);
  assert.equal(dayNoOut.mealAmount, 0);
  assert.equal(dayNoOut.ekstraMealAmount, 0);
  assert.equal(dayNoIn.code, 'PERLU_PEMERIKSAAN_HR');
  assert.ok(dayNoIn.ruleFlags.includes('Tanpa Clock In'));
  assert.equal(dayNoIn.getsMealAllowance, false);
  assert.equal(dayNoIn.mealAmount, 0);
  assert.equal(dayNoIn.ekstraMealAmount, 0);
  assert.equal(computeStaffDayOvertimeHours({ checkIn: '', checkOut: '20:00:00', isOffDay: false, isSaturday: false }), 0);

  // Manual HR adjustment restores code & meal override even without checkout
  const hrOverriddenMeal = resolveStaffDayMealEligibility({
    employee: staffA,
    workDate: '2026-12-04',
    attCode: 'H',
    checkIn: '07:20:00',
    checkOut: '',
    mealOverride: { employee_no: 'ST 1001', work_date: '2026-12-04', eligible: true, reason: 'Lupa tap pulang acc HR' },
    settings: DEFAULT_OPS_SETTINGS
  });
  assert.equal(hrOverriddenMeal.eligible, true);
  assert.equal(hrOverriddenMeal.amount, 10000);

  // 4. Excluded employees helper checks + Settings UI checkbox wiring
  const sikus = { employee_no: 'ST 140807', full_name: 'SIKUS', position: 'SOPIR', home_base: 'PASURUAN', company_entity: 'MITRA' };
  const sbyReholz = { employee_no: 'ST 210202', full_name: 'NATHANIA DEVI KARUNIA', home_base: 'SURABAYA', company_entity: 'REHOLZ' };
  const dirStaff = { employee_no: 'ST 250001', full_name: 'DIRECTOR X', position: 'DIREKTUR', home_base: 'PASURUAN', company_entity: 'MITRA' };
  const settingsWithExc = normalizeOpsSettings({
    attendance: {
      mealExceptions: [
        { employee_no: 'ST 250001', full_name: 'DIRECTOR X', mode: 'none', includeEkstraMeal: false, excludeAttendance: true, reason: 'Dikecualikan absen & makan' },
        { employee_no: 'ST 1001', full_name: 'BUDI STAFF', mode: 'none', includeEkstraMeal: false, excludeAttendance: false, reason: 'Hanya dikecualikan makan' }
      ]
    }
  });
  assert.equal(isEmployeeExcludedFromAttendance(sikus, settingsWithExc), true);
  assert.equal(isEmployeeExcludedFromMeal(sikus, settingsWithExc), true);
  assert.equal(isEmployeeExcludedFromAttendance(dirStaff, settingsWithExc), true);
  assert.equal(isEmployeeExcludedFromMeal(dirStaff, settingsWithExc), true);
  assert.equal(isEmployeeExcludedFromAttendance(staffA, settingsWithExc), false);
  assert.equal(isEmployeeExcludedFromMeal(staffA, settingsWithExc), true);
  assert.equal(isEmployeeExcludedFromAttendance(sbyReholz, settingsWithExc), false);
  assert.equal(isEmployeeExcludedFromMeal(sbyReholz, settingsWithExc), true);
  assert.ok(opsViewsJs.includes('meal-exc-att'));
  assert.ok(opsViewsJs.includes('isEmployeeExcludedFromAttendance'));
  assert.ok(opsViewsJs.includes('isEmployeeExcludedFromMeal'));

  // 5. Smart Upload Continuation + Duplicate Filtering + HR Lock Protection
  const employeesAll = [staffA, staffB];
  const upload1 = buildAttendanceBatchResult({
    filename: 'morning_sync.xlsx',
    sourceType: 'laporan_absensi_sync',
    rawPunches: [
      { employee_no: 'ST 1001', employee_name: 'BUDI STAFF', work_date: '2026-12-07', check_in: '07:22:00', check_out: '', raw_code: 'H', source_status: 'H' },
      { employee_no: 'ST 1002', employee_name: 'CITRA STAFF', work_date: '2026-12-07', check_in: '07:25:00', check_out: '17:05:00', raw_code: 'H', source_status: 'H' }
    ],
    existingEvents: [],
    existingReviews: [],
    employees: employeesAll,
    settings: DEFAULT_OPS_SETTINGS
  });
  assert.equal(upload1.accepted.length, 2);
  assert.equal(upload1.continuedCount, 0);

  // Upload 2 arrives later: ST 1001 now has check_out, ST 1002 is identical duplicate
  const upload2 = buildAttendanceBatchResult({
    filename: 'evening_sync.xlsx',
    sourceType: 'laporan_absensi_sync',
    rawPunches: [
      { employee_no: 'ST 1001', employee_name: 'BUDI STAFF', work_date: '2026-12-07', check_in: '07:22:00', check_out: '19:30:00', raw_code: 'H', source_status: 'H' },
      { employee_no: 'ST 1002', employee_name: 'CITRA STAFF', work_date: '2026-12-07', check_in: '07:25:00', check_out: '17:05:00', raw_code: 'H', source_status: 'H' }
    ],
    existingEvents: upload1.accepted,
    existingReviews: [],
    employees: employeesAll,
    settings: DEFAULT_OPS_SETTINGS
  });
  assert.equal(upload2.accepted.length, 0);
  assert.equal(upload2.continuedCount, 1);
  assert.equal(upload2.duplicateCount, 1);
  assert.equal(upload2.updated[0].id, upload1.accepted.find(e => e.employee_no === 'ST 1001').id);
  assert.equal(upload2.updated[0].check_in, '07:22:00');
  assert.equal(upload2.updated[0].check_out, '19:30:00');
  assert.notEqual(upload2.updated[0].fingerprint, upload1.accepted.find(e => e.employee_no === 'ST 1001').fingerprint);

  // Merge updated event into DB pool; Upload 3 re-sends older incomplete ST 1001 -> must NOT downgrade & counts as duplicate
  const poolAfterUpload2 = upload1.accepted.map(ev => upload2.updated.find(u => u.id === ev.id) || ev);
  const upload3 = buildAttendanceBatchResult({
    filename: 'stale_morning_retry.xlsx',
    sourceType: 'laporan_absensi_sync',
    rawPunches: [
      { employee_no: 'ST 1001', employee_name: 'BUDI STAFF', work_date: '2026-12-07', check_in: '07:22:00', check_out: '', raw_code: 'H', source_status: 'H' }
    ],
    existingEvents: poolAfterUpload2,
    existingReviews: [],
    employees: employeesAll,
    settings: DEFAULT_OPS_SETTINGS
  });
  assert.equal(upload3.accepted.length, 0);
  assert.equal(upload3.continuedCount, 0);
  assert.equal(upload3.duplicateCount, 1);

  // Upload 4 tries to alter a date confirmed manually by HR -> strictly blocked in hrLockedSkipped
  const upload4 = buildAttendanceBatchResult({
    filename: 'override_attempt.xlsx',
    sourceType: 'laporan_absensi_sync',
    rawPunches: [
      { employee_no: 'ST 1001', employee_name: 'BUDI STAFF', work_date: '2026-12-07', check_in: '08:00:00', check_out: '17:00:00', raw_code: 'H', source_status: 'H' }
    ],
    existingEvents: poolAfterUpload2,
    existingReviews: [{ employee_no: 'ST 1001', work_date: '2026-12-07', final_code: 'I', is_confirmed: true }],
    employees: employeesAll,
    settings: DEFAULT_OPS_SETTINGS
  });
  assert.equal(upload4.accepted.length, 0);
  assert.equal(upload4.continuedCount, 0);
  assert.equal(upload4.hrLockedSkippedCount, 1);
  assert.equal(upload4.hrLockedSkipped[0].employee_no, 'ST 1001');
});

test('Phase 20: Reholz vs Mitra meal dept separation & titles, Staff Attendance date range + punch editing, and visible managed Reholz Surabaya exceptions', () => {
  // 1. groupMealReportByDepartment separates MITRA vs REHOLZ even for identical department names,
  // sorts Mitra alphabetically first and Reholz together at the end, and formats titles cleanly.
  const employeesMixed = [
    { id: 'r-rd', employee_no: 'ST 000001', full_name: 'BRYAN REHOLZ RD', department: 'R & D', home_base: 'PASURUAN', company_entity: 'REHOLZ', employment_status: 'TETAP' },
    { id: 'r-ci', employee_no: 'ST 250101', full_name: 'AGUS REHOLZ CI', department: 'CONSTRUCTION INSTALATION', home_base: 'PASURUAN', company_entity: 'REHOLZ', employment_status: 'TETAP' },
    { id: 'm-rd', employee_no: 'ST 180101', full_name: 'ANDI MITRA RD', department: 'R & D', home_base: 'PASURUAN', company_entity: 'MITRA', employment_status: 'TETAP' },
    { id: 'm-pur', employee_no: 'ST 170101', full_name: 'DEWI MITRA PURCHASING', department: 'PURCHASING', home_base: 'PASURUAN', company_entity: 'MITRA', employment_status: 'TETAP' }
  ];
  const rawMixed = [
    { employee_no: 'ST 000001', work_date: '2026-12-04', check_in: '07:20:00', check_out: '17:00:00' },
    { employee_no: 'ST 250101', work_date: '2026-12-04', check_in: '07:20:00', check_out: '17:00:00' },
    { employee_no: 'ST 180101', work_date: '2026-12-04', check_in: '07:20:00', check_out: '17:00:00' },
    { employee_no: 'ST 170101', work_date: '2026-12-04', check_in: '07:20:00', check_out: '17:00:00' }
  ];
  const mealRepMixed = processStaffMealAllowanceReport({
    anchorDateIso: '2026-12-04',
    employees: employeesMixed,
    rawEvents: rawMixed,
    settings: DEFAULT_OPS_SETTINGS
  });
  const groupedMixed = groupMealReportByDepartment(mealRepMixed);
  const depts = groupedMixed.departments || [];
  assert.deepEqual(
    depts.map(g => g.department),
    [
      'PURCHASING',
      'R & D',
      'CONSTRUCTION INSTALATION - PT Radin Mitra Lestari',
      'R & D - PT Radin Mitra Lestari'
    ]
  );
  assert.deepEqual(depts.map(g => g.isReholz), [false, false, true, true]);
  assert.equal(depts[0].rows[0].employee_no, 'ST 170101');
  assert.equal(depts[1].rows[0].employee_no, 'ST 180101');
  assert.equal(depts[2].rows[0].employee_no, 'ST 250101');
  assert.equal(depts[3].rows[0].employee_no, 'ST 000001');

  const opsViewsJs = readOpsBundleText();
  assert.ok(opsViewsJs.includes('<h3>${esc(dept.department)}</h3>'), 'On-screen department header must omit DEPARTEMEN: prefix');
  assert.ok(!opsViewsJs.includes('<h3>DEPARTEMEN: ${esc(dept.department)}</h3>'));

  // 2. Staff Attendance Management: date range default today..today + editable .ops-rev-in/.ops-rev-out
  // + review.check_in_time / review.check_out_time restoring attendance & meal/OT calculation
  assert.ok(opsViewsJs.includes('id="ops-staff-date-from"'));
  assert.ok(opsViewsJs.includes('id="ops-staff-date-to"'));
  assert.ok(opsViewsJs.includes('ops-rev-in'));
  assert.ok(opsViewsJs.includes('ops-rev-out'));
  const workspaceCss = fs.readFileSync('assets/css/workspace.css', 'utf8');
  assert.ok(workspaceCss.includes('.ops-rev-time-pair'));
  assert.ok(workspaceCss.includes('.ops-rev-time-pair .input.is-missing'));

  const incompleteEmp = { id: 'emp-inc', employee_no: 'ST 3001', full_name: 'EKO STAFF', department: 'FINANCE', home_base: 'PASURUAN', company_entity: 'MITRA', employment_status: 'TETAP' };
  const punchReviews = [{
    employee_no: 'ST 3001',
    work_date: '2026-12-04',
    final_code: 'H',
    check_in_time: '07:20:00',
    check_out_time: '19:30:00',
    is_confirmed: true,
    reason: 'Tap pulang manual HR'
  }];
  const periodWithPunchFix = processStaffAttendancePeriod({
    periodKey: '2026-11',
    employees: [incompleteEmp],
    rawEvents: [{ employee_no: 'ST 3001', work_date: '2026-12-04', check_in: '07:20:00', check_out: '', source_type: 'laporan_absensi_sync', source_status: 'H' }],
    existingReviews: punchReviews,
    settings: DEFAULT_OPS_SETTINGS
  });
  const fixedDay = periodWithPunchFix.summaries[0].days.find(d => d.work_date === '2026-12-04');
  assert.equal(fixedDay.code, 'H');
  assert.equal(fixedDay.check_in, '07:20:00');
  assert.equal(fixedDay.check_out, '19:30:00');
  assert.equal(fixedDay.mealAmount, 10000);
  assert.equal(fixedDay.ekstraMealAmount, 6000);

  const mealWithPunchFix = processStaffMealAllowanceReport({
    anchorDateIso: '2026-12-04',
    employees: [incompleteEmp],
    rawEvents: [{ employee_no: 'ST 3001', work_date: '2026-12-04', check_in: '07:20:00', check_out: '', source_type: 'laporan_absensi_sync', source_status: 'H' }],
    existingReviews: punchReviews,
    settings: DEFAULT_OPS_SETTINGS
  });
  const mealDay = mealWithPunchFix.rows[0].days.find(d => d.work_date === '2026-12-04');
  assert.equal(mealDay.eligible, true);
  assert.equal(mealDay.amount, 10000);
  assert.equal(mealDay.ekstraMealAmount, 6000);
  assert.equal(mealDay.check_out, '19:30:00');

  // 3. Reholz Surabaya visible managed mealExceptions list allows deleting/editing individuals cleanly
  const sby1 = { id: 'rs-1', employee_no: 'ST 210202', full_name: 'NATHANIA DEVI KARUNIA', department: 'MARKETING & OPERATION', home_base: 'SURABAYA', company_entity: 'REHOLZ' };
  const sby2 = { id: 'rs-2', employee_no: 'ST 240504', full_name: 'OMRI GUINNESS SIMANJUNTAK', department: 'MARKETING & OPERATION', home_base: 'SURABAYA', company_entity: 'REHOLZ' };
  const builtList = buildDefaultReholzSurabayaMealExceptions([sby1, sby2, incompleteEmp]);
  assert.equal(builtList.length, 2);
  assert.equal(builtList[0].employee_no, 'ST 210202');
  assert.equal(builtList[1].employee_no, 'ST 240504');

  // When HR manages list and deletes sby1 while keeping sby2:
  const managedSettings = normalizeOpsSettings({
    attendance: {
      exemptReholzSurabayaFromMeal: true,
      mealExceptionsManaged: true,
      mealExceptions: [builtList[1]]
    }
  });
  assert.equal(managedSettings.attendance.mealExceptionsManaged, true);
  assert.equal(resolveEmployeeMealException(sby1, managedSettings), null, 'Deleted Reholz Surabaya staff must be allowed when managed list removes them');
  assert.equal(resolveEmployeeMealException(sby2, managedSettings)?.mode, 'none', 'Remaining Reholz Surabaya staff stays excluded');
});

test('Phase 21: Attendance batch check constraint + pure column auto-detect, aligned Dashboard counts, and Staff Attendance bulk save', () => {
  // 1. SQL migration v16 allows laporan_absensi_sync and aligns get_workspace_dashboard_bundle RPC
  const v16Sql = fs.readFileSync('database/migrations/20261212_hrga_v16_fixes.sql', 'utf8');
  assert.ok(v16Sql.includes('attendance_upload_batches_source_type_check'));
  assert.ok(v16Sql.includes("'laporan_absensi_sync'"));
  assert.ok(v16Sql.includes('FUNCTION public.get_workspace_dashboard_bundle'));
  assert.ok(v16Sql.includes('recruitmentAttentionCount'));
  assert.ok(v16Sql.includes('SIKUS'));

  // 2. Pure column-based auto-detect: ignores filename/sheet name, scans header rows past row 15, returns aoa, rejects unknown layouts
  const syncAoaDeep = [
    ...Array.from({ length: 19 }, (_, idx) => [`Metadata row ${idx + 1}`]),
    ['NIK Karyawan', 'Nama Karyawan', 'Tanggal', 'Jam Masuk', 'Jam Pulang', 'Kode'],
    ['ST 230505', 'SIROJUDDIN', '09-12-2026', '07:45', '17:05', 'H']
  ];
  const detectedDeep = detectAttendanceWorkbookSource([{ name: 'Sheet1_Sembarang', aoa: syncAoaDeep }]);
  assert.equal(detectedDeep?.sourceType, 'laporan_absensi_sync');
  assert.equal(detectedDeep?.headerRowIndex, 19);
  assert.ok(Array.isArray(detectedDeep?.aoa));
  const parsedDeep = parseAttendanceRowsBySource(detectedDeep.sourceType, detectedDeep.aoa);
  assert.equal(parsedDeep.length, 1);
  assert.equal(parsedDeep[0].employee_no, 'ST 230505');
  assert.equal(parsedDeep[0].check_in, '07:45:00');
  assert.equal(parsedDeep[0].check_out, '17:05:00');

  // Unrecognized columns must return null instead of silent fallback
  const unknownAoa = [
    ['Kolom A', 'Kolom B', 'Kolom C'],
    ['Foo', 'Bar', 'Baz']
  ];
  assert.equal(detectAttendanceWorkbookSource([{ name: 'Laporan Absensi', aoa: unknownAoa }]), null);

  const opsViewsJs = readOpsBundleText();
  assert.ok(opsViewsJs.includes('Auto-Detect Kolom File'));
  assert.ok(!opsViewsJs.includes("sourceType = detected?.sourceType || 'mitra_transaksi'"), 'Must never silently fall back to mitra_transaksi when columns are unrecognized');

  // 3. Dashboard consistency contracts across admin.js + ops-views.js + Dec 6–10 cutoff boundary ('2027-01')
  const adminJs = readAdminBundleText();
  assert.ok(adminJs.includes('bundle.recruitmentAttentionCount'));
  assert.ok(adminJs.includes('SIKUS'));
  assert.ok(opsViewsJs.includes('getStaffPayrollPeriodKeyForDate(staffFocusDate, state.settings)'));
  assert.ok(opsViewsJs.includes("String(d?.status || 'draft').trim().toLowerCase() !== 'posted'"));

  assert.equal(getStaffPayrollPeriodKeyForDate('2026-12-09', DEFAULT_OPS_SETTINGS), '2026-12');
  assert.equal(getStaffPayrollPeriodKeyForDate('2026-12-10', DEFAULT_OPS_SETTINGS), '2026-12');
  const cutoffStaff = { id: 'e-dec', employee_no: 'ST 9101', full_name: 'STAFF DESEMBER', department: 'HR GA', home_base: 'PASURUAN', company_entity: 'MITRA', employment_status: 'TETAP' };
  const cutoffPeriodEval = processStaffAttendancePeriod({
    periodKey: getStaffPayrollPeriodKeyForDate('2026-12-10', DEFAULT_OPS_SETTINGS),
    employees: [cutoffStaff],
    rawEvents: [],
    settings: DEFAULT_OPS_SETTINGS
  });
  assert.equal(countPendingStaffForSelectedDate({ summaries: cutoffPeriodEval.summaries, focusDate: '2026-12-10' }), 1);

  // 4. Staff Attendance Management bulk save UI/CSS/state contracts
  assert.ok(opsViewsJs.includes('id="ops-staff-save-all"'));
  assert.ok(!opsViewsJs.includes('ops-rev-confirm'), 'Per-row Simpan button class must be removed in favor of bulk save');
  assert.ok(opsViewsJs.includes('pendingEditsByKey'));
  assert.ok(opsViewsJs.includes('Simpan Penyesuaian'));
  const workspaceCss = fs.readFileSync('assets/css/workspace.css', 'utf8');
  assert.ok(workspaceCss.includes('#ops-staff-tbody tr.is-dirty-row > td'));
});

test('Phase 22: Reholz code mapping + Ket=Ontime protection, >1000-row upload dedup & loading spinner, unified HR+T/PA queue, and 24h time inputs', () => {
  // 1. Reholz Attendance Code Mapping: H/DL*/P*->H, SDL*->L, SDR*/STD->S, CT->CT, ITB->I, unknown Cuti Istimewa -> CT
  for (const c of ['H', 'DL1', 'DL2', 'DL3', 'DL4', 'DLL', 'P', 'P1', 'P2', 'P3', 'P4', 'PL']) {
    assert.equal(normalizeReholzAttendanceCode(c), 'H', `Reholz code ${c} must map to H`);
    assert.equal(normalizeStaffAttendanceCode(c, { isReholz: true }), 'H');
  }
  for (const c of ['SDL1', 'SDL2', 'SDL3', 'SDL4', 'SDLL']) {
    assert.equal(normalizeReholzAttendanceCode(c), 'L', `Reholz code ${c} must map to L`);
  }
  for (const c of ['SDR-DL1', 'SDR-DL2', 'SDR-DL3', 'SDR-DL4', 'SDR-DLL', 'SDR', 'STD']) {
    assert.equal(normalizeReholzAttendanceCode(c), 'S', `Reholz code ${c} must map to S`);
  }
  assert.equal(normalizeReholzAttendanceCode('CT'), 'CT');
  assert.equal(normalizeReholzAttendanceCode('ITB'), 'I');
  for (const c of ['CM', 'CK', 'CS', 'CI', 'CUTI MENIKAH', 'IZIN KHUSUS']) {
    assert.equal(normalizeReholzAttendanceCode(c), 'CI', `Reholz Cuti Istimewa code "${c}" must map to CI`);
    assert.equal(normalizeStaffAttendanceCode(c, { isReholz: true }), 'CI');
  }
  // Dash / blank must NOT become CT
  assert.equal(normalizeReholzAttendanceCode(''), '');
  assert.equal(normalizeReholzAttendanceCode('-'), '');
  // Mitra must NOT collapse arbitrary unknown strings like IN/OUT into CT/CI
  assert.equal(normalizeStaffAttendanceCode('CM', { isReholz: false }), 'CI');
  assert.equal(normalizeStaffAttendanceCode('IN', { isReholz: false }), 'IN');
  assert.equal(normalizeStaffAttendanceCode('OUT', { isReholz: false }), 'OUT');

  // Reholz employee detection matches directory entity even on generic departments like 'R & D'
  const empReholzRd = { id: 'r-rd', employee_no: 'ST 240101', full_name: 'STAFF REHOLZ RD', department: 'R & D', home_base: 'PASURUAN', company_entity: 'REHOLZ', employment_status: 'TETAP' };
  const empMitraRd = { id: 'm-rd', employee_no: 'ST 180101', full_name: 'STAFF MITRA RD', department: 'R & D', home_base: 'PASURUAN', company_entity: 'MITRA', employment_status: 'TETAP' };
  assert.equal(isReholzEmployeeRecord(empReholzRd), true);
  assert.equal(isReholzEmployeeRecord(empMitraRd), false);

  // Batch builder applies Cuti Istimewa -> CI for directory-matched REHOLZ on generic R & D dept
  const cutiIstimewaBatch = buildAttendanceBatchResult({
    filename: 'reholz_sync.xlsx',
    sourceType: 'laporan_absensi_sync',
    rawPunches: [
      { employee_no: 'ST 240101', employee_name: 'STAFF REHOLZ RD', work_date: '2026-12-08', check_in: '', check_out: '', raw_code: 'CM', source_status: 'CM', raw_payload: { rawCode: 'CM', ket: '' } }
    ],
    existingEvents: [],
    existingReviews: [],
    employees: [empReholzRd, empMitraRd],
    settings: DEFAULT_OPS_SETTINGS
  });
  assert.equal(cutiIstimewaBatch.accepted[0].raw_code, 'CI');
  assert.equal(cutiIstimewaBatch.accepted[0].source_status, 'CI');

  // 2. Reholz Ket = 'Ontime' overrides computed Late (T) / Early Leave (PA) in both Attendance & Meal reports
  assert.equal(isReholzKetOntime({ raw_payload: { ket: 'Ontime' } }), true);
  assert.equal(isReholzKetOntime({ raw_payload: { ket: 'Late' } }), false);
  const ketEvents = [
    // Reholz flexible hours / dinas luar: 09:10 - 15:10 on weekday with Ket = 'Ontime' -> must be H (not T or PA)
    { employee_no: 'ST 240101', work_date: '2026-12-08', check_in: '09:10:00', check_out: '15:10:00', source_type: 'laporan_absensi_sync', raw_code: 'H', source_status: 'H', raw_payload: { rawCode: 'DL2', ket: 'Ontime' } },
    // Reholz with Ket = 'Late' at 09:10 - 17:00 -> still flagged T
    { employee_no: 'ST 240101', work_date: '2026-12-09', check_in: '09:10:00', check_out: '17:00:00', source_type: 'laporan_absensi_sync', raw_code: 'H', source_status: 'H', raw_payload: { rawCode: 'H', ket: 'Late' } },
    // Mitra employee at 09:10 - 15:10 even if ket says 'Ontime' -> Mitra stays strict T/PA
    { employee_no: 'ST 180101', work_date: '2026-12-08', check_in: '09:10:00', check_out: '15:10:00', source_type: 'laporan_absensi_sync', raw_code: 'H', source_status: 'H', raw_payload: { rawCode: 'H', ket: 'Ontime' } }
  ];
  const ketEval = processStaffAttendancePeriod({
    periodKey: '2026-12',
    employees: [empReholzRd, empMitraRd],
    rawEvents: ketEvents,
    settings: DEFAULT_OPS_SETTINGS,
    dateRange: { startDate: '2026-12-08', endDate: '2026-12-09' }
  });
  const rhzDec08 = ketEval.summaries.find(s => s.employee_no === 'ST 240101').days.find(d => d.work_date === '2026-12-08');
  const rhzDec09 = ketEval.summaries.find(s => s.employee_no === 'ST 240101').days.find(d => d.work_date === '2026-12-09');
  const mtrDec08 = ketEval.summaries.find(s => s.employee_no === 'ST 180101').days.find(d => d.work_date === '2026-12-08');
  assert.equal(rhzDec08.code, 'H', 'Reholz with Ket=Ontime must resolve to H even with late/early timestamps');
  assert.deepEqual(rhzDec08.ruleFlags, [], 'Reholz with Ket=Ontime must not carry T or PA flags');
  assert.equal(rhzDec08.getsMealAllowance, true);
  assert.equal(rhzDec09.code, 'T', 'Reholz with Ket=Late at 09:10 must still evaluate as T');
  assert.equal(mtrDec08.code, 'T', 'Mitra must not be exempted by Reholz Ket=Ontime logic');

  const mealKet = processStaffMealAllowanceReport({
    anchorDateIso: '2026-12-08',
    employees: [empReholzRd, empMitraRd],
    rawEvents: ketEvents,
    settings: DEFAULT_OPS_SETTINGS
  });
  const mealRhz08 = mealKet.rows.find(r => r.employee_no === 'ST 240101').days.find(d => d.work_date === '2026-12-08');
  const mealMtr08 = mealKet.rows.find(r => r.employee_no === 'ST 180101').days.find(d => d.work_date === '2026-12-08');
  assert.equal(mealRhz08.eligible, true, 'Reholz Ket=Ontime must not lose Uang Makan for Early Leave');
  assert.equal(mealMtr08.eligible, false, 'Mitra early leave still forfeits Uang Makan');

  // 3. Re-evaluating payload ket/rawCode on overlapping upload without creating duplicates & honoring existingByFp
  const overlapBatch = buildAttendanceBatchResult({
    filename: 'sync_updated_ket.xlsx',
    sourceType: 'laporan_absensi_sync',
    rawPunches: [
      { employee_no: 'ST 240101', employee_name: 'STAFF REHOLZ RD', work_date: '2026-12-09', check_in: '09:10:00', check_out: '17:00:00', raw_code: 'DL1', source_status: 'H', raw_payload: { rawCode: 'DL1', ket: 'Ontime' } }
    ],
    existingEvents: [
      { id: 'ev-r1', employee_no: 'ST 240101', employee_name: 'STAFF REHOLZ RD', work_date: '2026-12-09', check_in: '09:10:00', check_out: '17:00:00', raw_code: 'H', source_status: 'H', source_type: 'laporan_absensi_sync', fingerprint: 'old-fp', raw_payload: { rawCode: 'H', ket: 'Late' } }
    ],
    existingReviews: [],
    employees: [empReholzRd],
    settings: DEFAULT_OPS_SETTINGS
  });
  assert.equal(overlapBatch.accepted.length, 0);
  assert.equal(overlapBatch.continuedCount, 1, 'Changed ket/rawCode in overlapping upload must update existing event rather than skipping as duplicate');
  assert.equal(overlapBatch.updated[0].id, 'ev-r1');
  assert.equal(overlapBatch.updated[0].raw_payload.ket, 'Ontime');

  // 4. 24-hour time formatting & normalization helpers
  assert.equal(normalizeTime24Hm('07:35'), '07:35');
  assert.equal(normalizeTime24Hm('1730'), '17:30');
  assert.equal(normalizeTime24Hm('8.05'), '08:05');
  assert.equal(normalizeTime24Hm('23:59'), '23:59');
  assert.equal(normalizeTime24Hm('24:00'), '');
  assert.equal(normalizeTime24Hm('12:75'), '');
  assert.equal(formatTime24Typing('0830'), '08:30');
  assert.equal(formatTime24Typing('17:4'), '17:4');

  // 5. Staff Attendance UI & Upload Spinner / RPC contracts in ops-views.js & workspace.css
  const opsViewsJs = readOpsBundleText();
  const workspaceCss = fs.readFileSync('assets/css/workspace.css', 'utf8');
  assert.ok(!opsViewsJs.includes('id="ops-staff-period"'), 'Periode month selector must be removed from Staff Attendance Management');
  assert.ok(!opsViewsJs.includes('id="ops-staff-period-prev"'), 'Periode < Prev button must be removed');
  assert.ok(!opsViewsJs.includes('id="ops-staff-period-next"'), 'Periode Next > button must be removed');
  assert.ok(!opsViewsJs.includes('value="AUTO_FLAG"'), 'Separate AUTO_FLAG filter option must be unified into PENDING');
  assert.ok(opsViewsJs.includes('Perlu Penyesuaian HR &amp; T / PA'));
  assert.ok(opsViewsJs.includes('setUploadButtonBusy'));
  assert.ok(opsViewsJs.includes('ops-btn-spinner'));
  assert.ok(opsViewsJs.includes('get_attendance_events_for_dates'));
  assert.ok(opsViewsJs.includes('upsert_attendance_batch_rpc'));
  assert.ok(opsViewsJs.includes('recomputeStaffRangeData'));
  assert.ok(opsViewsJs.includes('applyDateRangeInPlace'));
  assert.ok(opsViewsJs.includes('<table data-no-filter="true">'));
  assert.ok(!opsViewsJs.match(/type="time"[^>]*ops-rev-(in|out)/), 'Punch inputs must use strict 24h HH:mm text inputs rather than locale <input type="time">');
  assert.ok(workspaceCss.includes('@keyframes opsBtnSpin'));
  assert.ok(workspaceCss.includes('.ops-rev-time-pair .input.is-invalid-time'));
});

test('Phase 23: 5 PM multi-tap folding, check_in===check_out repair, cross-source consolidation, parser guards & identity alias rules', () => {
  // 1. Poisoned same-timestamp repair (evening >=12:00 -> checkout only; morning <12:00 -> checkin only)
  assert.deepEqual(sanitizePunchPair('17:03:00', '17:03:00'), { check_in: '', check_out: '17:03:00' });
  assert.deepEqual(sanitizePunchPair('07:19:00', '07:19:00'), { check_in: '07:19:00', check_out: '' });

  // 2. 5 PM multi-tap folding: tapping twice around 17:01 (IN) & 17:03 (OUT) without morning tap -> check_in='', check_out='17:03:00'
  const eveningOnly = foldDailyPunchTimes({
    inPunches: ['17:01:00'],
    outPunches: ['17:03:00'],
    allPunches: ['17:01:00', '17:03:00']
  });
  assert.deepEqual(eveningOnly, { check_in: '', check_out: '17:03:00' });

  // Merging evening double-taps onto an existing morning check-in preserves 07:20:00 and sets 17:03:00
  const mergedWithMorning = mergePunchWindows('07:20:00', '', '17:01:00', '17:03:00');
  assert.deepEqual(mergedWithMorning, { check_in: '07:20:00', check_out: '17:03:00' });

  // Reverse upload order (evening double-tap uploaded first, morning tap uploaded second) still yields 07:20 - 17:03
  const mergedReverse = mergePunchWindows('17:01:00', '17:03:00', '07:20:00', '');
  assert.deepEqual(mergedReverse, { check_in: '07:20:00', check_out: '17:03:00' });

  // Batch builder folds evening multi-tap and merges cleanly onto existing morning event without overwriting morning punch
  const stMorningEmp = {
    id: 'e-240401',
    employee_no: 'ST 240401',
    full_name: 'WENDYS PRATAMA',
    department: 'MARKETING & OPERATION',
    home_base: 'SURABAYA',
    company_entity: 'MITRA',
    employment_status: 'TETAP'
  };
  const eveningBatch = buildAttendanceBatchResult({
    filename: 'evening_taps.xls',
    sourceType: 'mitra_transaksi',
    rawPunches: [
      { source_type: 'mitra_transaksi', employee_no: 'ST 240401', employee_name: 'WENDYS PRATAMA', work_date: '2026-12-07', punch_time: '17:01:00', direction: 'IN', raw_code: 'IN' },
      { source_type: 'mitra_transaksi', employee_no: 'ST 240401', employee_name: 'WENDYS PRATAMA', work_date: '2026-12-07', punch_time: '17:03:00', direction: 'OUT', raw_code: 'OUT' }
    ],
    existingEvents: [
      { id: 'ev-w1', employee_no: 'ST 240401', employee_name: 'WENDYS PRATAMA', work_date: '2026-12-07', source_type: 'mitra_transaksi', check_in: '07:20:00', check_out: '', raw_code: 'IN', source_status: 'M', fingerprint: 'old-w1' }
    ],
    existingReviews: [],
    employees: [stMorningEmp],
    settings: DEFAULT_OPS_SETTINGS
  });
  assert.equal(eveningBatch.updated.length, 1);
  assert.equal(eveningBatch.updated[0].check_in, '07:20:00');
  assert.equal(eveningBatch.updated[0].check_out, '17:03:00');

  // 3. Cross-source consolidation: blank laporan_absensi_sync must NOT shadow complete mitra_transaksi punches
  const empAyuk = {
    id: 'e-260501',
    employee_no: 'ST 260501',
    full_name: 'AYUK NUR KOTIFAH',
    department: 'FINANCE & ACCOUNTING',
    home_base: 'SURABAYA',
    company_entity: 'MITRA',
    employment_status: 'TETAP'
  };
  const crossEvents = [
    {
      employee_no: 'ST 260501',
      work_date: '2026-12-08',
      source_type: 'laporan_absensi_sync',
      check_in: '',
      check_out: '',
      raw_code: '-',
      source_status: 'PERLU_PEMERIKSAAN_HR',
      raw_payload: { rawCode: '-', ket: '' }
    },
    {
      employee_no: 'ST 260501',
      work_date: '2026-12-08',
      source_type: 'mitra_transaksi',
      check_in: '07:19:00',
      check_out: '17:04:00',
      raw_code: 'M',
      source_status: 'M',
      raw_payload: {}
    }
  ];
  const consolidated = consolidateCrossSourceEvents(crossEvents, DEFAULT_OPS_SETTINGS.attendance.sourcePriority);
  const ayukMerged = consolidated.get('ST260501|2026-12-08');
  assert.equal(ayukMerged.check_in, '07:19:00');
  assert.equal(ayukMerged.check_out, '17:04:00');
  assert.equal(ayukMerged.source_status, 'M');

  const crossPeriod = processStaffAttendancePeriod({
    periodKey: '2026-12',
    employees: [empAyuk],
    rawEvents: crossEvents,
    settings: DEFAULT_OPS_SETTINGS,
    dateRange: { startDate: '2026-12-08', endDate: '2026-12-08' }
  });
  const ayukDay = crossPeriod.summaries[0].days[0];
  assert.equal(ayukDay.code, 'H');
  assert.equal(ayukDay.check_in, '07:19:00');
  assert.equal(ayukDay.check_out, '17:04:00');
  assert.equal(ayukDay.getsMealAllowance, true);

  const crossMeal = processStaffMealAllowanceReport({
    anchorDateIso: '2026-12-08',
    employees: [empAyuk],
    rawEvents: crossEvents,
    settings: DEFAULT_OPS_SETTINGS
  });
  const ayukMealDay = crossMeal.rows[0].days.find(d => d.work_date === '2026-12-08');
  assert.equal(ayukMealDay.eligible, true);
  assert.equal(ayukMealDay.amount, 10000);

  // 4. Parser guards: Radin legend rows & pre-2000 Excel serial dates rejected; sheet-level DMY disambiguation
  const radinWithLegend = parseRadinAttendanceRows([
    ['Employee ID', 'Date', 'Full Name', 'Attendance Code', 'Check In', 'Check Out', '', '', '', '', '', '', 'Time Off Code', '', '', '', '', 'Organization'],
    ['ST 240101', '2026-12-08', 'STAFF REHOLZ', 'H', '08:00', '17:00', '', '', '', '', '', '', '', '', '', '', '', 'RADIN'],
    ['Uang Makan Reguler / Harian', 10000, 'Tarif Harian', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    ['Pulsa per Hari', 20000, 'Legend', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '']
  ]);
  assert.equal(radinWithLegend.length, 1);
  assert.equal(radinWithLegend[0].work_date, '2026-12-08');

  const dmySheet = parseLaporanTransaksiRows([
    ['No. ID', 'NIK', 'Nama', 'Waktu', 'Status', 'Status Baru', 'Pengecualian'],
    ['1', 'ST 260501', 'AYUK', '15/12/2026 07:19', 'Masuk', 'Masuk', 'OK'],
    ['1', 'ST 260501', 'AYUK', '08/12/2026 17:04', 'Keluar', 'Keluar', 'OK']
  ]);
  assert.equal(dmySheet.length, 2);
  assert.equal(dmySheet[0].work_date, '2026-12-15');
  assert.equal(dmySheet[1].work_date, '2026-12-08', 'Sheet-level DMY evidence (15/12/2026) must parse 08/12/2026 as Dec 8, not Aug 12');

  // 5. Identity alias resolution vs S-MBM vendor security guard
  const empBudi = { id: 'e-budi', employee_no: 'KT 120509', full_name: 'BUDI HARTOYO' };
  const empSutiknoStaff = { id: 'e-sutikno', employee_no: 'ST 250905', full_name: 'SUTIKNO' };
  const aliasList = [{ raw_nik: 'KT 130201', raw_nik_compact: 'KT130201', target_employee_no: 'KT 120509', employee_id: 'e-budi', is_active: true }];
  assert.equal(resolveAttendanceEmployeeFallback('KT 130201', 'BUDI', [empBudi, empSutiknoStaff], aliasList)?.employee_no, 'KT 120509');
  assert.equal(resolveAttendanceEmployeeFallback('SFRD2345', 'BUDI HARTOYO', [empBudi, empSutiknoStaff], [])?.employee_no, 'KT 120509');
  assert.equal(
    resolveAttendanceEmployeeFallback('S-MBM-010', 'SUTIKNO', [empBudi, empSutiknoStaff], []),
    null,
    'Vendor security badge S-MBM-010 must NEVER auto-merge into staff employee SUTIKNO'
  );
});

test('Phase 25: Attendance Upload audit — real Excel sample (19 cols), guarded fallbacks, time/date bounds, reconciliation & full SHA-256', async () => {
  // 1. Real workbook sample end-to-end via XLSX + parseAttendanceWorkbookWithAudit
  const buf = fs.readFileSync('Laporan_Absensi_Sync_2026-12-06_sampai_2026-12-07.xlsx');
  const wb = read(buf, { type: 'buffer', cellDates: false });
  const sheets = wb.SheetNames.map(name => ({
    name,
    aoa: utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', blankrows: false })
  }));

  const audit = parseAttendanceWorkbookWithAudit(sheets, { selectedSource: 'auto' });
  assert.equal(audit.sourceType, 'laporan_absensi_sync');
  assert.equal(audit.sheetName, 'Laporan Absensi');
  assert.equal(audit.headerRowIndex, 0);
  assert.equal(audit.physicalRowCount, 74);
  assert.equal(audit.dataRowCount, 73);
  assert.equal(audit.parsedRows.length, 73);
  assert.equal(audit.rejectedRows.length, 0);
  assert.equal(audit.skippedLegendRows.length, 0);
  assert.equal(audit.dataRowCount, audit.parsedRows.length + audit.rejectedRows.length + audit.skippedLegendRows.length);

  // Verify every single parsed row maintains full traceability and canonical ISO dates (2026-12-06..07, no TZ drift)
  assert.ok(audit.parsedRows.every(r => r.sheet_name === 'Laporan Absensi' && Number.isInteger(r.excel_row) && r.excel_row >= 2));
  assert.ok(audit.parsedRows.every(r => r.work_date === '2026-12-06' || r.work_date === '2026-12-07'));
  assert.ok(audit.parsedRows.every(r => !String(r.check_in).includes('Belum') && !String(r.check_out).includes('Belum')));

  // Verify all 19 columns mapped including newly added shiftLabel, scheduleIn, scheduleOut, timeOffHourly, positionCode, area & _source
  const rowWithArea = audit.parsedRows.find(r => r.raw_payload.area === 'Dalam Kantor');
  assert.ok(rowWithArea, 'Column 19 (Area = "Dalam Kantor") must be extracted and preserved in raw_payload');
  assert.ok(rowWithArea.raw_payload.shiftLabel, 'Label Shift must be extracted');
  assert.ok(rowWithArea.raw_payload.scheduleIn && rowWithArea.raw_payload.scheduleOut, 'Jadwal Clock In & Clock Out must be extracted');
  assert.ok(audit.parsedRows.some(r => r.raw_payload.positionCode === 'STAFF'), 'Kode Jabatan must be extracted when populated');
  assert.equal(rowWithArea.raw_payload._source.sheetName, 'Laporan Absensi');
  assert.equal(rowWithArea.raw_payload._source.excelRow, rowWithArea.excel_row);
  assert.match(rowWithArea.raw_payload._source.rawDate, /^\d{2}-\d{2}-\d{4}$/);

  const dl1Row = audit.parsedRows.find(r => r.raw_payload.rawCode === 'DL1');
  assert.ok(dl1Row, 'Kode Presensi DL1 must retain original rawCode while normalizing raw_code to H');
  assert.equal(dl1Row.raw_code, 'H');

  // 2. Guarded positional fallback on minimal Sync headers (optional Cabang/Organisasi/Jabatan absent -> stay '', no column bleed)
  const minimalAudit = parseLaporanAbsensiSyncWithAudit([
    ['NIK Karyawan', 'Nama Karyawan', 'Tanggal', 'Jam Masuk', 'Jam Pulang', 'Kode'],
    ['ST 230505', 'SIROJUDDIN', '09-12-2026', '07:45', '17:05', 'H']
  ], { sheetName: 'MinimalSheet' });
  assert.equal(minimalAudit.parsedRows.length, 1);
  assert.equal(minimalAudit.parsedRows[0].home_base, '', 'Missing Cabang column must stay empty rather than bleeding index 2 (Tanggal)');
  assert.equal(minimalAudit.parsedRows[0].department, '', 'Missing Organisasi column must stay empty rather than bleeding index 3 (Jam Masuk)');
  assert.equal(minimalAudit.parsedRows[0].position, '', 'Missing Jabatan column must stay empty rather than bleeding index 4 (Jam Pulang)');
  assert.equal(minimalAudit.parsedRows[0].raw_payload.rawCode, 'H');

  // 3. Time & calendar date edge cases (reject invalid bounds cleanly instead of silently coercing)
  assert.equal(inspectTimeValue(0.3125).value, '07:30:00');
  assert.equal(inspectTimeValue('07.30').value, '07:30:00');
  assert.equal(inspectTimeValue('7:29 AM').value, '07:29:00');
  assert.equal(inspectTimeValue('Belum Clock In').kind, 'empty');
  assert.equal(inspectTimeValue('25:99').kind, 'invalid');
  assert.equal(inspectTimeValue('24:00').kind, 'invalid');
  assert.equal(parseAttendanceDateTime('2026-02-30'), null, 'Non-existent Feb 30 must be rejected');
  assert.equal(parseAttendanceDateTime(46364.999999)?.date, '2026-12-09', 'Rounding near midnight must not shift date backwards');

  // Radin '-' without punches preserves '-' + PERLU_PEMERIKSAAN_HR rather than false 'H'
  const radinDashAudit = parseRadinAttendanceWithAudit([
    ['Employee ID', 'Date', 'Full Name', 'Attendance Code', 'Check In', 'Check Out', 'Organization'],
    ['ST 000009', '2026-12-08', 'TEST RADIN', '-', '', '', 'RADIN']
  ], { sheetName: 'RadinDash' });
  assert.equal(radinDashAudit.parsedRows[0].raw_code, '-');
  assert.equal(radinDashAudit.parsedRows[0].source_status, 'PERLU_PEMERIKSAAN_HR');

  // 4. Full source-to-result row reconciliation across valid, blank identity, invalid date, invalid time & legend rows
  const mixedAudit = parseLaporanAbsensiSyncWithAudit([
    ['ID KARYAWAN', 'NAMA LENGKAP', 'TANGGAL', 'CLOCK IN', 'CLOCK OUT', 'KODE PRESENSI'],
    ['ST 1001', 'VALID USER', '07-12-2026', '07:25', '17:00', 'H'],
    ['', '', '07-12-2026', '07:25', '17:00', 'H'],
    ['ST 1002', 'BAD DATE', '31-02-2026', '07:25', '17:00', 'H'],
    ['ST 1003', 'BAD TIME', '07-12-2026', '25:99', '17:00', 'H'],
    ['Uang Makan Reguler / Harian', '', '', '', '', '']
  ], { sheetName: 'MixedTest' });
  assert.equal(mixedAudit.dataRowCount, 5);
  assert.equal(mixedAudit.parsedRows.length, 1);
  assert.equal(mixedAudit.rejectedRows.length, 3);
  assert.equal(mixedAudit.skippedLegendRows.length, 1);
  assert.equal(mixedAudit.dataRowCount, mixedAudit.parsedRows.length + mixedAudit.rejectedRows.length + mixedAudit.skippedLegendRows.length);
  assert.deepEqual(mixedAudit.rejectedRows.map(r => r.excel_row), [3, 4, 5]);

  // 5. Full-file SHA-256 hash detects single-byte edits past row 200
  const largeA = new Uint8Array(4096);
  const largeB = new Uint8Array(4096);
  largeA.fill(65);
  largeB.fill(65);
  largeB[3999] = 66;
  const hashA = await computeFileSha256Hex(largeA.buffer);
  const hashB = await computeFileSha256Hex(largeB.buffer);
  assert.match(hashA, /^[0-9a-f]{64}$/);
  assert.notEqual(hashA, hashB, 'Full-file SHA-256 must change when bytes late in file differ');

  // 6. Batch builder preserves sourceRows traceability, reconciliation summary & detects area delta on re-upload
  const emp1 = { id: 'e-1', employee_no: 'ST 1001', full_name: 'VALID USER', department: 'IT', home_base: 'PASURUAN', company_entity: 'MITRA' };
  const batch1 = buildAttendanceBatchResult({
    filename: 'mixed.xlsx',
    sourceType: 'laporan_absensi_sync',
    fileHash: hashA,
    parseAudit: mixedAudit,
    rawPunches: mixedAudit.parsedRows,
    existingEvents: [],
    existingReviews: [],
    employees: [emp1],
    settings: DEFAULT_OPS_SETTINGS
  });
  assert.equal(batch1.batch.file_hash, hashA);
  assert.equal(batch1.reconciliation.rejectedRowCount, 3);
  assert.equal(batch1.batch.reconciliation.legendSkippedCount, 1);
  assert.equal(batch1.accepted[0].raw_payload.sourceRows[0].sheet, 'MixedTest');
  assert.equal(batch1.accepted[0].raw_payload.sourceRows[0].row, 2);

  const areaUpdate = buildAttendanceBatchResult({
    filename: 'mixed_area_update.xlsx',
    sourceType: 'laporan_absensi_sync',
    rawPunches: [{
      sheet_name: 'MixedTest',
      excel_row: 2,
      employee_no: 'ST 1001',
      employee_name: 'VALID USER',
      work_date: '2026-12-07',
      check_in: '07:25:00',
      check_out: '17:00:00',
      raw_code: 'H',
      source_status: 'M',
      raw_payload: { rawCode: 'H', ket: '', area: 'Dalam Kantor' }
    }],
    existingEvents: batch1.accepted,
    existingReviews: [],
    employees: [emp1],
    settings: DEFAULT_OPS_SETTINGS
  });
  assert.equal(areaUpdate.updated.length, 1, 'Changed Area metadata on re-upload must update payload cleanly without duplicate row');
  assert.equal(areaUpdate.updated[0].raw_payload.area, 'Dalam Kantor');
  assert.equal(areaUpdate.updated[0].raw_payload.sourceRows.length, 2);

  // 7. Real 1 10 DT.xls workbook (2,410 physical rows, M/D/YYYY AM/PM, Lembur, PIN-only 5107, >1200 chunking)
  const dtBuf = fs.readFileSync('1 10 DT.xls');
  const dtWb = read(dtBuf, { type: 'buffer', cellDates: false });
  const dtSheets = dtWb.SheetNames.map(name => ({
    name,
    aoa: utils.sheet_to_json(dtWb.Sheets[name], { header: 1, defval: '', blankrows: false })
  }));
  const dtAudit = parseAttendanceWorkbookWithAudit(dtSheets, { selectedSource: 'auto' });
  assert.equal(dtAudit.sourceType, 'mitra_transaksi');
  assert.equal(dtAudit.sheetName, 'Sheet1');
  assert.equal(dtAudit.physicalRowCount, 2410);
  assert.equal(dtAudit.dataRowCount, 2409);
  assert.equal(dtAudit.parsedRows.length, 2409);
  assert.equal(dtAudit.rejectedRows.length, 0);
  const dtDates = [...new Set(dtAudit.parsedRows.map(r => r.work_date))].sort();
  assert.deepEqual(dtDates, [
    '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05',
    '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'
  ]);
  const dindaRow = dtAudit.parsedRows.find(r => r.employee_no === 'ST 200802' && r.work_date === '2026-12-09' && r.raw_payload.stNew === 'Lembur Keluar');
  assert.ok(dindaRow && dindaRow.direction === 'OUT' && dindaRow.punch_time === '17:20:00');
  const pin5107Rows = dtAudit.parsedRows.filter(r => r.machine_pin === '5107');
  assert.equal(pin5107Rows.length, 2);
  assert.ok(pin5107Rows.every(r => r.employee_no === '5107'));
});

test('Staff attendance and Uang Makan formulas completely exclude inactive employees', () => {
  const activeMitra = { id: 'act-1', employee_no: 'ST 1001', full_name: 'AKTIF MITRA', department: 'PRODUKSI', home_base: 'PASURUAN', company_entity: 'MITRA', employment_status: 'TETAP' };
  const inactiveNonaktif = { id: 'inact-1', employee_no: 'ST 1002', full_name: 'NONAKTIF USER', department: 'PRODUKSI', home_base: 'PASURUAN', company_entity: 'MITRA', employment_status: 'NONAKTIF' };
  const inactiveResign = { id: 'inact-2', employee_no: 'ST 1003', full_name: 'RESIGN USER', department: 'GA', home_base: 'SURABAYA', company_entity: 'REHOLZ', employment_status: 'RESIGN' };

  assert.equal(isEmployeeExcludedFromAttendance(activeMitra, DEFAULT_OPS_SETTINGS), false);
  assert.equal(isEmployeeExcludedFromAttendance(inactiveNonaktif, DEFAULT_OPS_SETTINGS), true);
  assert.equal(isEmployeeExcludedFromAttendance(inactiveResign, DEFAULT_OPS_SETTINGS), true);

  const rawEvents = [
    { employee_no: 'ST 1001', work_date: '2026-11-02', check_in: '07:25:00', check_out: '18:30:00', source_type: 'presensi', source_status: 'H' },
    { employee_no: 'ST 1002', work_date: '2026-11-02', check_in: '07:25:00', check_out: '19:30:00', source_type: 'presensi', source_status: 'H' },
    { employee_no: 'ST 1003', work_date: '2026-11-02', check_in: '07:25:00', check_out: '19:30:00', source_type: 'presensi', source_status: 'H' }
  ];

  const periodRes = processStaffAttendancePeriod({
    periodKey: '2026-11',
    employees: [activeMitra, inactiveNonaktif, inactiveResign],
    rawEvents,
    settings: DEFAULT_OPS_SETTINGS
  });
  assert.deepEqual(periodRes.summaries.map(r => r.employee_no), ['ST 1001']);
  assert.ok(periodRes.dailyRecords.every(d => d.employee_no === 'ST 1001'));

  const mealRes = processStaffMealAllowanceReport({
    anchorDateIso: '2026-11-05',
    employees: [activeMitra, inactiveNonaktif, inactiveResign],
    rawEvents,
    settings: DEFAULT_OPS_SETTINGS
  });
  assert.deepEqual(mealRes.rows.map(r => r.employee_no), ['ST 1001']);
  assert.equal(mealRes.grandTotalAmount, 10000);
  assert.equal(mealRes.grandTotalEkstraMealAmount, 0);
  assert.equal(mealRes.grandTotalCombinedAmount, 10000);

  const opsViewsJs = readOpsBundleText();
  assert.ok(opsViewsJs.includes('if (!isEmployeeActive(e)) return false;'));
  assert.ok(opsViewsJs.includes('activeMealNiks'));
});

test('Phase 26: Priority 1..5 sort, CI/PC leave codes, Reholz CI mapping, 1-year accrual, two-way CT/PC sync, flexible exclusions & HRMS pull', () => {
  // 1. All 19 Reholz Cuti Istimewa codes map cleanly to CI (never CT); PC maps to PC
  const requiredReholzCi = [
    'CBA', 'CH', 'CIH', 'CIM', 'CK', 'CKA', 'CKM', 'CKTN',
    'CL', 'CM', 'CMA', 'CRM', 'CTPDP', 'CTSPB',
    'DLKA1', 'DLKA2', 'DLKA3', 'DLKA4', 'OTL'
  ];
  for (const code of requiredReholzCi) {
    assert.ok(REHOLZ_CI_CODES.has(code), `REHOLZ_CI_CODES missing ${code}`);
    assert.equal(normalizeReholzAttendanceCode(code), 'CI', `${code} must normalize to CI`);
  }
  assert.equal(normalizeReholzAttendanceCode('CT'), 'CT');
  assert.equal(normalizeReholzAttendanceCode('PC'), 'PC');
  assert.equal(normalizeStaffAttendanceCode('PC'), 'PC');

  // 2. Legacy settings auto-upgrade staffReportTotalColumns with CI & PC and preserve excludedEmployees
  const upgradedSettings = normalizeOpsSettings({
    attendance: {
      staffReportTotalColumns: ['S', 'I', 'A', 'T', 'PA', 'CT', 'L', 'DS'],
      excludedEmployees: [{ employee_no: 'ST 000000', full_name: 'TAN SYLVIA DEWI', reason: 'Direktur' }]
    }
  });
  assert.ok(upgradedSettings.attendance.staffReportTotalColumns.includes('CI'));
  assert.ok(upgradedSettings.attendance.staffReportTotalColumns.includes('PC'));
  assert.equal(upgradedSettings.attendance.excludedEmployees.length, 1);
  assert.equal(upgradedSettings.attendance.excludedEmployees[0].employee_no, 'ST 000000');

  // 3. Strict 1..5 HR adjustment priority sort order
  const ranks = [
    getStaffAdjustmentPriorityRank({ check_in: '', check_out: '', code: 'PERLU_PEMERIKSAAN_HR' }),
    getStaffAdjustmentPriorityRank({ check_in: '07:20:00', check_out: '', code: 'PERLU_PEMERIKSAAN_HR' }),
    getStaffAdjustmentPriorityRank({ check_in: '07:50:00', check_out: '17:05:00', code: 'T', ruleFlags: ['T'] }),
    getStaffAdjustmentPriorityRank({ check_in: '07:20:00', check_out: '16:30:00', code: 'PA', ruleFlags: ['PA'] }),
    getStaffAdjustmentPriorityRank({ check_in: '07:20:00', check_out: '17:05:00', code: 'H' }),
    getStaffAdjustmentPriorityRank({ check_in: '', check_out: '', code: 'PC' }),
    getStaffAdjustmentPriorityRank({ check_in: '', check_out: '', code: 'CI' }),
    getStaffAdjustmentPriorityRank({ check_in: '', check_out: '', code: 'L' }),
    getStaffAdjustmentPriorityRank({ check_in: '', check_out: '', code: 'OFF' })
  ];
  assert.deepEqual(ranks, [1, 2, 3, 4, 5, 6, 7, 8, 8]);

  // 4. Flexible exclusion filters Direktur (ST 000000); CT from Annual Leave overlays Attendance & PC deducts leave without touching CI
  const dirEmp = { id: 'dir-1', employee_no: 'ST 000000', full_name: 'TAN SYLVIA DEWI', department: 'DIREKSI', company_entity: 'MITRA', employment_status: 'TETAP', join_date: '2020-01-01' };
  const staffEmp = { id: 'st-2', employee_no: 'ST 240202', full_name: 'BUDI STAFF', department: 'FINANCE', home_base: 'PASURUAN', company_entity: 'MITRA', employment_status: 'TETAP', join_date: '2024-06-01' };
  const newEmp = { id: 'st-3', employee_no: 'ST 260901', full_name: 'KARYAWAN BARU', department: 'FINANCE', home_base: 'PASURUAN', company_entity: 'MITRA', employment_status: 'KONTRAK', join_date: '2026-09-01' };

  assert.equal(isEmployeeExcludedFromAttendance(dirEmp, upgradedSettings), true);
  assert.equal(isEmployeeExcludedFromAttendance(staffEmp, upgradedSettings), false);

  const eligVeteran = computeOneYearLeaveEligibility(staffEmp.join_date, '2026-12-10', upgradedSettings);
  assert.equal(eligVeteran.eligible, true);
  assert.equal(eligVeteran.annualQuota, 12);

  const eligNewHire = computeOneYearLeaveEligibility(newEmp.join_date, '2026-12-10', upgradedSettings);
  assert.equal(eligNewHire.eligible, false);
  assert.equal(eligNewHire.annualQuota, 0);
  assert.equal(eligNewHire.renewalDate, '2027-09-01');

  const leaveRows = reconcileAnnualLeaveRecords({
    employees: [staffEmp, newEmp],
    existingBalances: [
      {
        id: 'cuti-st240202',
        employee_no: 'ST 240202',
        employee_name: 'BUDI STAFF',
        annual_quota: 12,
        cuti_bersama_used: 1,
        period_label: eligVeteran.periodLabel,
        diambil_dates: [{ date: '2026-12-10', source: 'CT', note: 'Cuti keluarga' }]
      }
    ],
    staffReviews: [
      { employee_no: 'ST 240202', work_date: '2026-12-11', final_code: 'PC', is_confirmed: true, reason: 'Potong cuti izin pribadi' },
      { employee_no: 'ST 240202', work_date: '2026-12-12', final_code: 'CI', is_confirmed: true, reason: 'Cuti menikah' }
    ],
    settings: upgradedSettings,
    asOfDate: '2026-12-10'
  });
  const budiLeave = leaveRows.find(r => r.employee_no === 'ST 240202');
  const baruLeave = leaveRows.find(r => r.employee_no === 'ST 260901');
  assert.equal(budiLeave.annual_quota, 12);
  // 12 - 1 (cuti bersama) - 1 (CT 2026-12-10) - 1 (PC 2026-12-11) = 9 (CI 2026-12-12 must NOT deduct!)
  assert.equal(budiLeave.remaining_leave, 9);
  assert.ok(budiLeave.taken_entries.some(x => x.date === '2026-12-11' && x.source === 'PC'));
  assert.ok(!budiLeave.taken_entries.some(x => x.date === '2026-12-12'));
  assert.equal(baruLeave.annual_quota, 0);
  assert.equal(baruLeave.remaining_leave, 0);

  // HRMS pull normalizes by NIK and preserves 1-year rule
  const hrmsPullOut = parseHrmsLeavePullRows([
    { nik: 'ST 240202', full_name: 'BUDI STAFF', join_date: '2024-06-01', annual_quota: 12, diambil_dates: ['2026-12-10'], remaining_leave: 11 },
    { employee_no: 'ST 260901', nama: 'KARYAWAN BARU', tgl_masuk: '2026-09-01', annual_quota: 12, diambil_dates: [] }
  ], [staffEmp, newEmp], upgradedSettings, '2026-12-10');
  assert.equal(hrmsPullOut.rows[0].employee_no, 'ST 240202');
  assert.equal(hrmsPullOut.rows[0].annual_quota, 12);
  assert.equal(hrmsPullOut.rows[1].annual_quota, 0, 'Pre-1-year HRMS row must enforce 0 quota');
  assert.equal(hrmsPullOut.underOneYearCount, 1);

  // Attendance period overlays CT from Annual Leave onto 2026-12-10, keeps uploaded_check_in immutable metadata, forfeits meal on CI/PC
  const periodEval = processStaffAttendancePeriod({
    periodKey: '2026-12',
    employees: [staffEmp],
    rawEvents: [
      { employee_no: 'ST 240202', work_date: '2026-12-08', check_in: '07:20:00', check_out: '', source_type: 'mitra_transaksi' }
    ],
    existingReviews: [
      { employee_no: 'ST 240202', work_date: '2026-12-11', final_code: 'PC', is_confirmed: true },
      { employee_no: 'ST 240202', work_date: '2026-12-12', final_code: 'CI', is_confirmed: true }
    ],
    leaveBalances: [budiLeave],
    settings: upgradedSettings,
    dateRange: { startDate: '2026-12-08', endDate: '2026-12-12' }
  });
  const s = periodEval.summaries[0];
  const d08 = s.days.find(d => d.work_date === '2026-12-08');
  const d10 = s.days.find(d => d.work_date === '2026-12-10');
  const d11 = s.days.find(d => d.work_date === '2026-12-11');
  const d12 = s.days.find(d => d.work_date === '2026-12-12');
  assert.equal(d08.uploaded_check_in, '07:20:00');
  assert.equal(d08.uploaded_check_out, '');
  assert.equal(d10.code, 'CT');
  assert.equal(d11.code, 'PC');
  assert.equal(d11.getsMealAllowance, false);
  assert.equal(d12.code, 'CI');
  assert.equal(d12.getsMealAllowance, false);
  assert.equal(s.counts.CT, 1);
  assert.equal(s.counts.PC, 1);
  assert.equal(s.counts.CI, 1);

  // 5. Server, Apps Script, and SQL v22 migration parity checks
  const serverJs = fs.readFileSync('server.js', 'utf8');
  const gasScript = fs.readFileSync('docs/hrms-sync-apps-script.gs', 'utf8');
  const sqlV22 = fs.readFileSync('database/migrations/20261218_hrga_v22_leave_ci_pc_exclusions.sql', 'utf8');
  assert.ok(serverJs.includes('/api/hrms/pull-leave'));
  assert.ok(serverJs.includes('pullLeavesViaGasRpc'));
  assert.ok(gasScript.includes('calculateAnnualLeaveEntitlement_'));
  assert.ok(gasScript.includes('getEmployeeLeaves'));
  assert.ok(gasScript.includes('hrms_sync_pull_leave'));
  assert.ok(sqlV22.includes('uploaded_check_in'));
  assert.ok(sqlV22.includes('excludedEmployees'));
  assert.ok(sqlV22.includes('CTPDP'));
});

test('Phase 27: Live HRMS getCutiKaryawan schema, __CUTI_DATE_ISO, PT->Plant mapping, DB status constraint & pullLeavesViaGasRpc', async () => {
  const { normalizeLeaveDbStatus, resolveLeavePlantDisplay } = await import('../assets/js/attendance-logic.js');
  const { pullLeavesViaGasRpc } = await import('../server.js');
  const { callHrmsCloudRelayEndpoint } = await import('../assets/js/hrms-sync-logic.js');

  const empMitraPas = {
    id: 'e-m-pas',
    employee_no: 'ST 130117',
    full_name: 'ABDUL AJIS',
    department: 'PRODUKSI',
    home_base: 'PASURUAN',
    company_entity: 'MITRA',
    employment_status: 'TETAP',
    join_date: '2005-12-29'
  };
  const empRadinSby = {
    id: 'e-r-sby',
    employee_no: 'ST 220801',
    full_name: 'STAFF RADIN SBY',
    department: 'MARKETING',
    home_base: 'SURABAYA',
    company_entity: 'REHOLZ',
    employment_status: 'KONTRAK',
    join_date: '2022-08-08'
  };
  const empNewHire = {
    id: 'e-new',
    employee_no: 'ST 260901',
    full_name: 'KARYAWAN BARU',
    department: 'FINANCE',
    home_base: 'PASURUAN',
    company_entity: 'MITRA',
    employment_status: 'KONTRAK',
    join_date: '2026-09-01'
  };

  // 1. Live HRMS getCutiKaryawan payload shape
  const liveHrmsRows = [
    {
      NO: '2',
      NIK: 'ST 130117',
      NAMA: 'ABDUL AJIS',
      PT: 'MITRA',
      'TANGGAL MASUK': '29/12/05',
      'JUMLAH CUTI': '12',
      'CUTI BERSAMA': '6',
      CT1: '20/06/26',
      CT2: '07/10/26',
      __CUTI_DATE_ISO: { CT1: '2026-06-20', CT2: '2026-10-07', CT3: '' },
      'SISA CUTI': '4',
      'PERIODE CUTI': 'Desember 2025 - Desember 2026'
    },
    {
      NO: '6',
      NIK: 'ST 220801',
      NAMA: 'STAFF RADIN SBY',
      PT: 'RADIN',
      'TANGGAL MASUK': '08/08/22',
      'JUMLAH CUTI': '12',
      'CUTI BERSAMA': '6',
      'PENGAMBILAN 1': '18/08/26',
      __CUTI_DATE_ISO: { CT1: '2026-08-18' },
      'SISA CUTI': '5'
    },
    {
      NO: '99',
      NIK: 'ST 260901',
      NAMA: 'KARYAWAN BARU',
      PT: 'MITRA',
      'TANGGAL MASUK': '01/09/26',
      'JUMLAH CUTI': '12',
      'CUTI BERSAMA': '6',
      'SISA CUTI': '6'
    }
  ];

  const parsed = parseHrmsLeavePullRows(liveHrmsRows, [empMitraPas, empRadinSby, empNewHire], {}, '2026-12-12');
  assert.equal(parsed.rows.length, 3);
  assert.equal(parsed.underOneYearCount, 1);

  const ajis = parsed.rows.find(r => r.employee_no === 'ST 130117');
  assert.deepEqual(ajis.diambil_dates, ['2026-06-20', '2026-10-07']);
  assert.equal(ajis.annual_quota, 12);
  assert.equal(ajis.cuti_bersama_used, 6);
  assert.equal(ajis.remaining_leave, 4);
  assert.equal(ajis.plant, 'PASURUAN');
  assert.equal(ajis.pt_entity, 'MITRA');
  assert.equal(ajis.status, 'active');

  const radin = parsed.rows.find(r => r.employee_no === 'ST 220801');
  assert.equal(radin.pt_entity, 'REHOLZ');
  assert.equal(radin.plant, 'SURABAYA');
  assert.deepEqual(radin.diambil_dates, ['2026-08-18']);
  assert.equal(radin.remaining_leave, 5);
  assert.equal(radin.status, 'active');

  const newHire = parsed.rows.find(r => r.employee_no === 'ST 260901');
  assert.equal(newHire.annual_quota, 0);
  assert.equal(newHire.remaining_leave, 0);
  assert.equal(newHire.status, 'pending_review');

  // DB CHECK constraint helper strictly returns 'active' | 'pending_review' | 'exception'
  assert.equal(normalizeLeaveDbStatus('ACTIVE', true), 'active');
  assert.equal(normalizeLeaveDbStatus('BELUM_1_TAHUN', false), 'pending_review');
  assert.equal(normalizeLeaveDbStatus('exception', true), 'exception');
  assert.equal(resolveLeavePlantDisplay(null, { PT: 'RADIN' }, 'REHOLZ'), 'RADIN');
  assert.equal(resolveLeavePlantDisplay(empRadinSby, { PT: 'RADIN' }, 'REHOLZ'), 'SURABAYA');

  // 2. pullLeavesViaGasRpc invokes native getCutiKaryawan(token, {}) first, then falls back cleanly to getEmployeeLeaves
  const calledFns = [];
  const rpcOut = await pullLeavesViaGasRpc('https://script.google.com/macros/s/abc/exec', 'hr@test.local', 'pass', {
    rpcFn: async (_url, fnName, args) => {
      calledFns.push({ fnName, args });
      if (fnName === 'login') return { ok: true, result: { success: true, token: 'tok-123', user: { email: 'hr@test.local' } } };
      if (fnName === 'getCutiKaryawan') return { ok: true, result: { success: true, headers: ['NO', 'NAMA', 'PT'], data: liveHrmsRows } };
      if (fnName === 'logout') return { ok: true, result: { success: true } };
      return { ok: false, error: 'unexpected' };
    }
  });
  assert.equal(rpcOut.ok, true);
  assert.equal(rpcOut.data.leaves.length, 3);
  assert.deepEqual(calledFns.map(c => c.fnName), ['login', 'getCutiKaryawan', 'logout']);

  // 3. Shared Cloud Relay endpoint routes to Supabase Edge Function hrms-proxy with pull_leave when local proxy returns 404
  const seenFetchUrls = [];
  const relayRes = await callHrmsCloudRelayEndpoint({
    proxyPath: 'api/hrms/pull-leave',
    action: 'pull_leave',
    webAppUrl: 'https://script.google.com/macros/s/abc/exec',
    payload: { email: 'hr@test.local', password: 'secret' },
    supabaseClient: { auth: { getSession: async () => ({ data: { session: { access_token: 'jwt-abc' } } }) } },
    supabaseUrl: 'https://example.supabase.co',
    supabaseAnonKey: 'anon-key',
    isSupabaseConfigured: true,
    baseHref: 'https://workspace.local/',
    fetchFn: async url => {
      seenFetchUrls.push(String(url));
      if (String(url).includes('/api/hrms/pull-leave')) {
        return new Response('Not Found', { status: 404 });
      }
      return new Response(JSON.stringify({ ok: true, leaves: liveHrmsRows }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }
  });
  assert.equal(relayRes.ok, true);
  assert.equal(relayRes.leaves.length, 3);
  assert.ok(seenFetchUrls[1].endsWith('/functions/v1/hrms-proxy'));

  // 4. normalizeUuidOrNull & non-UUID seed ID guard (emp-dk-001 must never leak into Postgres employee_id uuid)
  const { normalizeUuidOrNull } = await import('../assets/js/attendance-logic.js');
  const realUuid = 'c78fd5d4-8f27-4f13-a37e-d0490a1a2420';
  assert.equal(normalizeUuidOrNull(realUuid), realUuid);
  assert.equal(normalizeUuidOrNull('C78FD5D4-8F27-4F13-A37E-D0490A1A2420'), realUuid);
  assert.equal(normalizeUuidOrNull('emp-dk-001'), null);
  assert.equal(normalizeUuidOrNull(''), null);

  const seedLeakedEmp = { ...empMitraPas, id: 'emp-dk-001' };
  const realUuidEmp = { ...empRadinSby, id: realUuid };
  const uuidSanitizedPull = parseHrmsLeavePullRows(
    [liveHrmsRows[0], liveHrmsRows[1]],
    [seedLeakedEmp, realUuidEmp],
    {},
    '2026-12-12'
  );
  assert.equal(uuidSanitizedPull.rows.find(r => r.employee_no === 'ST 130117').employee_id, null);
  assert.equal(uuidSanitizedPull.rows.find(r => r.employee_no === 'ST 220801').employee_id, realUuid);

  const uuidSanitizedRec = reconcileAnnualLeaveRecords({
    employees: [seedLeakedEmp, realUuidEmp],
    existingBalances: [{ employee_no: 'ST 130117', employee_id: 'emp-dk-001' }],
    staffReviews: [],
    settings: {},
    asOfDate: '2026-12-12'
  });
  assert.equal(uuidSanitizedRec.find(r => r.employee_no === 'ST 130117').employee_id, null);
  assert.equal(uuidSanitizedRec.find(r => r.employee_no === 'ST 220801').employee_id, realUuid);
});

test('Phase 28: OFF (Off / Hari Libur) vs L (Diliburkan) precision across codebook, parser, period & meal reports', () => {
  assert.equal(DEFAULT_STAFF_CODEBOOK.OFF, 'Off / Hari Libur');
  assert.equal(DEFAULT_STAFF_CODEBOOK.L, 'Diliburkan');

  for (const offCode of ['O', 'OFF', 'LIBUR', 'DAYOFF', 'DAY OFF']) {
    assert.ok(REHOLZ_OFF_CODES.has(offCode));
    assert.equal(normalizeReholzAttendanceCode(offCode), 'OFF');
    assert.equal(normalizeStaffAttendanceCode(offCode, { isReholz: false }), 'OFF');
  }
  for (const lCode of ['L', 'SDL1', 'SDLL']) {
    assert.ok(REHOLZ_L_CODES.has(lCode));
    assert.equal(normalizeReholzAttendanceCode(lCode), 'L');
  }

  // Legacy Sunday Day Off upload (stored raw_code='L', shift='Day Off', rawCode='—') must classify as auto day off -> OFF
  const legacySundayEv = {
    employee_no: 'ST 130117',
    work_date: '2026-12-06',
    check_in: '',
    check_out: '',
    raw_code: 'L',
    source_status: 'L',
    raw_payload: { shift: 'Day Off', rawCode: '—', timeOff: '' }
  };
  const explicitHrDilEv = {
    employee_no: 'ST 130117',
    work_date: '2026-12-08',
    check_in: '',
    check_out: '',
    raw_code: 'L',
    source_status: 'L',
    raw_payload: { shift: '0730-1700', rawCode: 'L', timeOff: '' }
  };
  assert.equal(isAutoDayOffEvent(legacySundayEv), true);
  assert.equal(isAutoDayOffEvent(explicitHrDilEv), false);

  const emp = SEED_STAFF_SAMPLES.find(e => e.employee_no === 'ST 130117');
  const calendarDays = [
    { cal_date: '2026-12-09', day_type: 'HOLIDAY', holiday_name: 'Hari Besar Uji' }
  ];
  const evalPeriod = processStaffAttendancePeriod({
    periodKey: '2026-12',
    employees: [emp],
    calendarDays,
    rawEvents: [legacySundayEv, explicitHrDilEv],
    existingReviews: [
      // Legacy unconfirmed review row L on Sunday must automatically become OFF
      { employee_no: 'ST 130117', work_date: '2026-12-06', final_code: 'L', is_confirmed: false },
      // Confirmed HR L (Diliburkan) on Monday Dec 7 must remain L
      { employee_no: 'ST 130117', work_date: '2026-12-07', final_code: 'L', is_confirmed: true }
    ],
    settings: DEFAULT_OPS_SETTINGS,
    dateRange: { startDate: '2026-12-06', endDate: '2026-12-10' }
  });
  const sum = evalPeriod.summaries[0];
  assert.equal(sum.days.find(d => d.work_date === '2026-12-06').code, 'OFF', 'Sunday Day Off -> OFF');
  assert.equal(sum.days.find(d => d.work_date === '2026-12-07').code, 'L', 'Confirmed Diliburkan -> L');
  assert.equal(sum.days.find(d => d.work_date === '2026-12-08').code, 'L', 'Explicit L on weekday -> L');
  assert.equal(sum.days.find(d => d.work_date === '2026-12-09').code, 'OFF', 'National Holiday -> OFF');
  assert.equal(sum.counts.L, 2, 'Total L must count strictly Diliburkan days (Dec 7 & 8), never Sundays/Holidays');

  const mealEval = processStaffMealAllowanceReport({
    anchorDateIso: '2026-12-07', // spans 2026-12-04..2026-12-10
    employees: [emp],
    calendarDays,
    rawEvents: [legacySundayEv, explicitHrDilEv],
    existingReviews: [{ employee_no: 'ST 130117', work_date: '2026-12-07', final_code: 'L', is_confirmed: true }],
    settings: DEFAULT_OPS_SETTINGS
  });
  const mRow = mealEval.rows[0];
  assert.equal(mRow.days.find(d => d.work_date === '2026-12-06').attCode, 'OFF');
  assert.equal(mRow.days.find(d => d.work_date === '2026-12-07').attCode, 'L');
  assert.equal(mRow.days.find(d => d.work_date === '2026-12-08').attCode, 'L');
  assert.equal(mRow.days.find(d => d.work_date === '2026-12-09').attCode, 'OFF');
});

test('Staff Report compact UM/Ex format, no UM/Ex on Sunday/Holiday piket, and yellow highlight CSS + HTML contracts', () => {
  // 1. Compact meal cell badge formatting
  assert.equal(formatStaffMealCellBadge({ eligible: true, amount: 10000, overtimeHours: 0, ekstraMealAmount: 0, check_in: '07:11:00', check_out: '17:00:00' }, DEFAULT_OPS_SETTINGS), 'UM');
  assert.equal(formatStaffMealCellBadge({ eligible: true, amount: 10000, overtimeHours: 2, ekstraMealAmount: 6000, check_in: '07:11:00', check_out: '19:00:00' }, DEFAULT_OPS_SETTINGS), 'UM + Ex 1');
  assert.equal(formatStaffMealCellBadge({ eligible: true, amount: 10000, overtimeHours: 4, ekstraMealAmount: 14000, check_in: '07:11:00', check_out: '21:00:00' }, DEFAULT_OPS_SETTINGS), 'UM + Ex 2');
  assert.equal(formatStaffMealCellBadge({ eligible: true, amount: 7500, overtimeHours: 0, ekstraMealAmount: 0, check_in: '07:14:00', check_out: '15:02:00' }, DEFAULT_OPS_SETTINGS), 'UM');
  assert.equal(formatStaffMealCellBadge({ eligible: false, isOffDay: true, attCode: 'OFF', check_in: '08:00:00', check_out: '17:00:00', ekstraMealAmount: 6000 }, DEFAULT_OPS_SETTINGS), 'OFF');
  assert.equal(calculateEkstraMealUnits({ isSunday: true, ekstraMealAmount: 6000, overtimeHours: 2 }, DEFAULT_OPS_SETTINGS), 0);

  // 2. Sunday & Public Holiday piket punches receive ZERO meal/ekstra meal in processStaffMealAllowanceReport
  const staff = { id: 'e-piket', employee_no: 'ST 7701', full_name: 'STAFF PIKET', department: 'PRODUKSI', home_base: 'PASURUAN', company_entity: 'MITRA', employment_status: 'TETAP' };
  const mealRep = processStaffMealAllowanceReport({
    anchorDateIso: '2026-12-07', // Fri Dec 4 .. Thu Dec 10 (Sun = Dec 6, Holiday = Dec 8)
    employees: [staff],
    calendarDays: [{ cal_date: '2026-12-08', day_type: 'HOLIDAY', holiday_name: 'Libur Nasional' }],
    rawEvents: [
      { employee_no: 'ST 7701', work_date: '2026-12-04', check_in: '07:11:00', check_out: '19:00:00', source_type: 'laporan_absensi_sync', source_status: 'H' },
      { employee_no: 'ST 7701', work_date: '2026-12-05', check_in: '07:14:00', check_out: '15:02:00', source_type: 'laporan_absensi_sync', source_status: 'H' },
      { employee_no: 'ST 7701', work_date: '2026-12-06', check_in: '08:00:00', check_out: '19:00:00', source_type: 'laporan_absensi_sync', source_status: 'H' },
      { employee_no: 'ST 7701', work_date: '2026-12-07', check_in: '07:11:00', check_out: '21:00:00', source_type: 'laporan_absensi_sync', source_status: 'H' },
      { employee_no: 'ST 7701', work_date: '2026-12-08', check_in: '08:00:00', check_out: '19:00:00', source_type: 'laporan_absensi_sync', source_status: 'H' }
    ],
    settings: {
      ...DEFAULT_OPS_SETTINGS,
      attendance: { ...DEFAULT_OPS_SETTINGS.attendance, holidayMealEnabled: true, holidayMealAmount: 15000 }
    }
  });
  const row = mealRep.rows[0];
  const fri = row.days.find(d => d.work_date === '2026-12-04');
  const sat = row.days.find(d => d.work_date === '2026-12-05');
  const sun = row.days.find(d => d.work_date === '2026-12-06');
  const mon = row.days.find(d => d.work_date === '2026-12-07');
  const hol = row.days.find(d => d.work_date === '2026-12-08');

  assert.equal(formatStaffMealCellBadge(fri, DEFAULT_OPS_SETTINGS), 'UM + Ex 1');
  assert.equal(formatStaffMealCellBadge(sat, DEFAULT_OPS_SETTINGS), 'UM');
  assert.equal(formatStaffMealCellBadge(mon, DEFAULT_OPS_SETTINGS), 'UM + Ex 2');
  assert.equal(sun.eligible, false);
  assert.equal(sun.amount, 0);
  assert.equal(sun.ekstraMealAmount, 0);
  assert.equal(hol.eligible, false);
  assert.equal(hol.amount, 0);
  assert.equal(hol.ekstraMealAmount, 0);
  assert.equal(mealRep.window.dayMeta.find(m => m.dateStr === '2026-12-08')?.isHoliday, true);

  // 3. Print HTML renders compact UM/Ex badges, yellow stf-print-sun on Sunday & Holiday, and zero raw cell numbers
  const grouped = groupMealReportByDepartment(mealRep);
  const printHtml = buildStaffMealGlobalPrintSheetHtml({ mealRep, groupedMeal: grouped, settings: DEFAULT_OPS_SETTINGS });
  assert.ok(printHtml.includes('UM + Ex 1'));
  assert.ok(printHtml.includes('UM + Ex 2'));
  assert.ok(printHtml.includes('<b>UM</b>'));
  assert.ok(printHtml.includes('<td class="stf-print-sun">OFF</td>'));
  assert.ok(printHtml.includes('<th class="stf-print-sun">'));
  assert.ok(!printHtml.includes('Panduan') && !printHtml.includes('Keterangan UM'), 'UI/Print must stay clean without guide clutter');

  // 4. Screen Staff Report view + CSS enforce yellow stabilo precedence & compact badges
  const staffViewJs = fs.readFileSync('assets/js/views/ops-staff-views.js', 'utf8');
  const workspaceCss = fs.readFileSync('assets/css/workspace.css', 'utf8');
  assert.ok(staffViewJs.includes('formatStaffMealCellBadge'));
  assert.ok(staffViewJs.includes('offColDates'));
  assert.ok(workspaceCss.includes('.stf-meal-table thead th.stf-col-sun'));
  assert.ok(workspaceCss.includes('.stf-matrix-table tbody td.stf-col-sun'));
});

test('Phase 31: Centralized activity log sanitization and HRMS Cloud Relay Post Mode helpers', async () => {
  const {
    sanitizeActivityDetails,
    buildActivityLogEntry
  } = await import('../assets/js/activity-log.js');
  const {
    normalizeHrmsConnectorConfig,
    canUserPostToHrms,
    buildHrmsDirectoryPostItems,
    buildHrmsAttendanceRecapPostPayload,
    buildHrmsLeavePostPayload
  } = await import('../assets/js/hrms-sync-logic.js');

  // 1. Secret redaction & activity log normalization
  const cleanDetails = sanitizeActivityDetails({
    department: 'HRGA',
    password: 'super-secret-password',
    pin: '123456',
    nested: { apiKey: 'abc', token: 'jwt', Authorization: 'Bearer xyz', count: 12 }
  });
  assert.equal(cleanDetails.department, 'HRGA');
  assert.equal(cleanDetails.password, undefined);
  assert.equal(cleanDetails.pin, undefined);
  assert.deepEqual(cleanDetails.nested, { count: 12 });

  const logEntry = buildActivityLogEntry(
    { profile: { username: 'st 210608', employeeNik: 'st 210608', displayName: 'Diana' } },
    { module: 'hrms', action: 'post_attendance', status: 'error', summary: 'Gagal post', errorMessage: 'HTTP 502', details: { password: 'x', ok: 1 } }
  );
  assert.equal(logEntry.status, 'failed');
  assert.equal(logEntry.actor_nik, 'ST 210608');
  assert.equal(logEntry.error_message, 'HTTP 502');
  assert.deepEqual(logEntry.details, { ok: 1 });

  // 2. Flexible HRMS Post access gate (Root Admin default + selected_users override)
  const cfgRootOnly = normalizeHrmsConnectorConfig({
    webAppUrl: 'https://script.google.com/macros/s/test/exec',
    postAccessMode: 'root_admin_only',
    postAllowedNiks: ['st 250112']
  });
  assert.equal(cfgRootOnly.postAccessMode, 'root_admin_only');
  assert.deepEqual(cfgRootOnly.postAllowedNiks, ['ST 250112']);
  assert.equal(canUserPostToHrms({ isRootAdmin: true, employeeNik: 'ST 210608' }, cfgRootOnly), true);
  assert.equal(canUserPostToHrms({ isRootAdmin: false, employeeNik: 'ST 250112' }, cfgRootOnly), false);

  const cfgSelected = normalizeHrmsConnectorConfig({
    postAccessMode: 'selected_users',
    postAllowedNiks: ['ST 250112', 'st 250112', 'ST 260101']
  });
  assert.deepEqual(cfgSelected.postAllowedNiks, ['ST 250112', 'ST 260101']);
  assert.equal(canUserPostToHrms({ isRootAdmin: false, employeeNik: 'st250112' }, cfgSelected), true);
  assert.equal(canUserPostToHrms({ isRootAdmin: false, employeeNik: 'ST 999999' }, cfgSelected), false);
  assert.equal(canUserPostToHrms({ isRootAdmin: true, employeeNik: 'ST 210608' }, cfgSelected), true);

  // 3. Employee Directory diff -> Post items
  const dirPlan = buildHrmsDirectoryPostItems(
    [
      { employee_no: 'ST 1001', full_name: 'BUDI', department: 'IT', position: 'STAFF', employment_status: 'TETAP', home_base: 'PASURUAN', company_entity: 'MITRA' },
      { employee_no: 'ST 1002', full_name: 'SARI', department: 'HR', position: 'ADMIN', employment_status: 'KONTRAK', home_base: 'SURABAYA', company_entity: 'REHOLZ' }
    ],
    [
      { _rowNumber: 2, NIK: 'ST 1001', NAMA: 'BUDI', DEPARTEMENT: 'PRODUKSI', JABATAN: 'STAFF', STATUS: 'TETAP', PT: 'MITRA' }
    ],
    []
  );
  assert.equal(dirPlan.counts.updateCount, 1);
  assert.equal(dirPlan.counts.addCount, 1);
  assert.equal(dirPlan.items[0].action, 'update');
  assert.equal(dirPlan.items[1].action, 'add');

  // 4. Staff Attendance Recap Post payload
  const attRecap = buildHrmsAttendanceRecapPostPayload(
    {
      summaries: [
        {
          employee_no: 'ST 1001',
          employee_name: 'BUDI',
          department: 'IT',
          counts: { S: 1, I: 0, A: 0, T: 2, PA: 0, CT: 1, PC: 0, L: 0, DS: 0, CI: 3 }
        }
      ]
    },
    '2026-12'
  );
  assert.equal(attRecap.bulan, 'DESEMBER');
  assert.equal(attRecap.tahun, '2026');
  assert.equal(attRecap.count, 1);
  assert.equal(attRecap.rows[0][0], 'BULAN');
  assert.equal(attRecap.entries[0].t, 2);
  assert.equal(attRecap.entries[0].keterangan, 'CI:3');

  // 5. Annual Leave Post payload
  const leavePayload = buildHrmsLeavePostPayload([
    {
      employee_no: 'ST 1002',
      employee_name: 'SARI',
      pt_entity: 'REHOLZ',
      join_date: '2024-03-10',
      renewal_date: '2026-03-10',
      annual_quota: 12,
      cuti_bersama_used: 4,
      remaining_leave: 6,
      period_label: '2026',
      diambil_dates: ['2026-12-10', { date: '2026-12-08' }],
      pc_dates: ['2026-12-02']
    }
  ]);
  assert.equal(leavePayload.count, 1);
  assert.equal(leavePayload.entries[0].department, 'RADIN');
  assert.equal(leavePayload.entries[0].ct1, '2026-12-08');
  assert.equal(leavePayload.entries[0].ct2, '2026-12-10');
  assert.equal(leavePayload.entries[0].terbitCutiBaru, '10/03/26');
});

test('Phase 32: Attendance upload update/diff resolution, HR lock preservation, tap completion & cross-source isolation', () => {
  const empA = { id: 'emp-a', employee_no: 'ST 1001', full_name: 'BUDI SANTOSO', department: 'IT', home_base: 'PASURUAN', company_entity: 'MITRA', employment_status: 'TETAP' };
  const empB = { id: 'emp-b', employee_no: 'ST 1002', full_name: 'SITI AMINAH', department: 'HR', home_base: 'PASURUAN', company_entity: 'MITRA', employment_status: 'TETAP' };
  const empC = { id: 'emp-c', employee_no: 'ST 1003', full_name: 'ANDI WIJAYA', department: 'FINANCE', home_base: 'PASURUAN', company_entity: 'MITRA', employment_status: 'TETAP' };
  const empD = { id: 'emp-d', employee_no: 'ST 1004', full_name: 'DEWI LESTARI', department: 'GA', home_base: 'PASURUAN', company_entity: 'MITRA', employment_status: 'TETAP' };
  const empLocked = { id: 'emp-l', employee_no: 'ST 1005', full_name: 'RUDI HARTONO', department: 'PRODUKSI', home_base: 'PASURUAN', company_entity: 'MITRA', employment_status: 'TETAP' };
  const empReholz = { id: 'emp-r', employee_no: 'ST 061105', full_name: 'HERI PRASETYO', department: 'R & D', home_base: 'SURABAYA', company_entity: 'REHOLZ', employment_status: 'TETAP' };
  const empAyuk = { id: 'emp-ayuk', employee_no: 'ST 260501', full_name: 'AYUK', department: 'HR GA', home_base: 'PASURUAN', company_entity: 'MITRA', employment_status: 'TETAP' };
  const employees = [empA, empB, empC, empD, empLocked, empReholz, empAyuk];

  const existingEvents = [
    {
      id: 'ev-a', source_type: 'laporan_absensi_sync', employee_id: 'emp-a', employee_no: 'ST 1001', employee_name: 'BUDI SANTOSO',
      work_date: '2026-12-07', check_in: '07:20:00', check_out: '19:00:00', raw_code: 'H', source_status: 'M',
      raw_payload: { ket: 'Ontime', area: 'Pasuruan' }, fingerprint: 'ST1001|2026-12-07|laporan_absensi_sync|07:20:00|19:00:00|H'
    },
    {
      id: 'ev-b', source_type: 'laporan_absensi_sync', employee_id: 'emp-b', employee_no: 'ST 1002', employee_name: 'SITI AMINAH',
      work_date: '2026-12-07', check_in: '07:25:00', check_out: '17:05:00', raw_code: 'H', source_status: 'M',
      raw_payload: { area: 'Pasuruan' }, fingerprint: 'ST1002|2026-12-07|laporan_absensi_sync|07:25:00|17:05:00|H'
    },
    {
      id: 'ev-c', source_type: 'laporan_absensi_sync', employee_id: 'emp-c', employee_no: 'ST 1003', employee_name: 'ANDI WIJAYA',
      work_date: '2026-12-07', check_in: '15:20:00', check_out: '21:19:00', raw_code: 'H', source_status: 'M',
      raw_payload: {}, fingerprint: 'ST1003|2026-12-07|laporan_absensi_sync|15:20:00|21:19:00|H'
    },
    {
      id: 'ev-d', source_type: 'mitra_transaksi', employee_id: 'emp-d', employee_no: 'ST 1004', employee_name: 'DEWI LESTARI',
      work_date: '2026-12-07', check_in: '07:20:00', check_out: '17:00:00', raw_code: 'M', source_status: 'M',
      raw_payload: { ket: 'Ontime', area: 'Gedung A' }, fingerprint: 'ST1004|2026-12-07|mitra_transaksi|07:20:00|17:00:00|M'
    },
    {
      id: 'ev-locked', source_type: 'laporan_absensi_sync', employee_id: 'emp-l', employee_no: 'ST 1005', employee_name: 'RUDI HARTONO',
      work_date: '2026-12-07', check_in: '07:20:00', check_out: '17:00:00', raw_code: 'H', source_status: 'M',
      raw_payload: {}, fingerprint: 'ST1005|2026-12-07|laporan_absensi_sync|07:20:00|17:00:00|H'
    }
  ];

  // 1. Mixed batch: later check_in + earlier check_out, H->CT clearing punches, cleared snapshot row,
  //    cleared ket+area metadata, identical duplicate, brand new row, and HR-locked manual row
  const mixedBatch = buildAttendanceBatchResult({
    filename: 'mixed-v27.xlsx',
    sourceType: 'laporan_absensi_sync',
    employees,
    existingEvents,
    existingReviews: [
      { employee_no: 'ST 1005', work_date: '2026-12-07', final_code: 'S', is_confirmed: true }
    ],
    rawPunches: [
      // Update A: later check_in (07:45) + earlier check_out (17:00) + cleared ket
      { employee_no: 'ST 1001', employee_name: 'BUDI SANTOSO', work_date: '2026-12-07', check_in: '07:45:00', check_out: '17:00:00', raw_code: 'H', source_status: 'M', raw_payload: { ket: '', area: 'Pasuruan' } },
      // Update B: H -> CT non-punch clears punches cleanly
      { employee_no: 'ST 1002', employee_name: 'SITI AMINAH', work_date: '2026-12-07', check_in: '', check_out: '', raw_code: 'CT', source_status: 'CT', raw_payload: { timeOff: 'CT', area: 'Pasuruan' } },
      // Update C: snapshot cleared to blank / '-' / PERLU_PEMERIKSAAN_HR
      { employee_no: 'ST 1003', employee_name: 'ANDI WIJAYA', work_date: '2026-12-07', check_in: '', check_out: '', raw_code: '-', source_status: 'PERLU_PEMERIKSAAN_HR', raw_payload: {} },
      // HR-locked row must be skipped without touching accepted/updated
      { employee_no: 'ST 1005', employee_name: 'RUDI HARTONO', work_date: '2026-12-07', check_in: '08:30:00', check_out: '16:00:00', raw_code: 'H', source_status: 'M', raw_payload: {} },
      // Identical duplicate on Dec 08 after inserting first, test both identical & cleared ket on separate call below:
      // New row: Ayuk Dec 08
      { employee_no: 'ST 260501', employee_name: 'AYUK', work_date: '2026-12-08', check_in: '07:19:00', check_out: '17:04:00', raw_code: 'H', source_status: 'M', raw_payload: {} }
    ]
  });

  assert.equal(mixedBatch.accepted.length, 1);
  assert.equal(mixedBatch.updated.length, 3);
  assert.equal(mixedBatch.hrLockedSkippedCount, 1);
  assert.equal(mixedBatch.hrLockedSkipped[0].employee_no, 'ST 1005');

  const updA = mixedBatch.updated.find(u => u.employee_no === 'ST 1001');
  assert.equal(updA.check_in, '07:45:00');
  assert.equal(updA.check_out, '17:00:00');
  assert.equal(updA.raw_payload.ket, '');

  const updB = mixedBatch.updated.find(u => u.employee_no === 'ST 1002');
  assert.equal(updB.check_in, '');
  assert.equal(updB.check_out, '');
  assert.equal(updB.source_status, 'CT');

  const updC = mixedBatch.updated.find(u => u.employee_no === 'ST 1003');
  assert.equal(updC.check_in, '');
  assert.equal(updC.check_out, '');
  assert.equal(updC.raw_code, '-');
  assert.equal(updC.source_status, 'PERLU_PEMERIKSAAN_HR');

  // 2. Identical duplicate is skipped, while clearing ket/area on existing event triggers updated
  const dupRes = buildAttendanceBatchResult({
    filename: 'dup.xlsx',
    sourceType: 'mitra_transaksi',
    employees,
    existingEvents,
    rawPunches: [
      { employee_no: 'ST 1004', employee_name: 'DEWI LESTARI', work_date: '2026-12-07', check_in: '07:20:00', check_out: '17:00:00', raw_code: 'M', source_status: 'M', raw_payload: { ket: 'Ontime', area: 'Gedung A' } }
    ]
  });
  assert.equal(dupRes.duplicateCount, 1);
  assert.equal(dupRes.updated.length, 0);

  const metaClearRes = buildAttendanceBatchResult({
    filename: 'meta-clear.xlsx',
    sourceType: 'mitra_transaksi',
    employees,
    existingEvents,
    rawPunches: [
      { employee_no: 'ST 1004', employee_name: 'DEWI LESTARI', work_date: '2026-12-07', check_in: '07:20:00', check_out: '17:00:00', raw_code: 'M', source_status: 'M', raw_payload: { ket: '', area: '' } }
    ]
  });
  assert.equal(metaClearRes.updated.length, 1);
  assert.equal(metaClearRes.updated[0].raw_payload.ket, '');
  assert.equal(metaClearRes.updated[0].raw_payload.area, '');

  // Complete mitra_transaksi pair replaces later check_in & earlier check_out
  const mitraShrinkRes = buildAttendanceBatchResult({
    filename: 'mitra-shrink.xlsx',
    sourceType: 'mitra_transaksi',
    employees,
    existingEvents,
    rawPunches: [
      { employee_no: 'ST 1004', employee_name: 'DEWI LESTARI', work_date: '2026-12-07', punch_time: '07:45:00', direction: 'IN', raw_code: 'M', source_status: 'M' },
      { employee_no: 'ST 1004', employee_name: 'DEWI LESTARI', work_date: '2026-12-07', punch_time: '16:30:00', direction: 'OUT', raw_code: 'M', source_status: 'M' }
    ]
  });
  assert.equal(mitraShrinkRes.updated.length, 1);
  assert.equal(mitraShrinkRes.updated[0].check_in, '07:45:00');
  assert.equal(mitraShrinkRes.updated[0].check_out, '16:30:00');

  // 3. Preserve mergePunchWindows export & Phase 23 evening tap completion + stale_morning_retry dedup
  const winMerged = mergePunchWindows('07:20:00', '', '17:01:00', '17:03:00');
  assert.equal(winMerged.check_in, '07:20:00');
  assert.equal(winMerged.check_out, '17:03:00');

  const tapStart = buildAttendanceBatchResult({
    filename: 'tap1.xlsx',
    sourceType: 'mitra_transaksi',
    employees,
    existingEvents: [],
    rawPunches: [
      { employee_no: 'ST 1001', employee_name: 'BUDI SANTOSO', work_date: '2026-12-09', punch_time: '07:20:00', raw_code: 'M', source_status: 'M' }
    ]
  });
  assert.equal(tapStart.accepted.length, 1);

  const staleMorningRetry = buildAttendanceBatchResult({
    filename: 'tap-retry.xlsx',
    sourceType: 'mitra_transaksi',
    employees,
    existingEvents: tapStart.accepted,
    rawPunches: [
      { employee_no: 'ST 1001', employee_name: 'BUDI SANTOSO', work_date: '2026-12-09', punch_time: '07:20:00', raw_code: 'M', source_status: 'M' }
    ]
  });
  assert.equal(staleMorningRetry.duplicateCount, 1);

  const tapComplete = buildAttendanceBatchResult({
    filename: 'tap2.xlsx',
    sourceType: 'mitra_transaksi',
    employees,
    existingEvents: tapStart.accepted,
    rawPunches: [
      { employee_no: 'ST 1001', employee_name: 'BUDI SANTOSO', work_date: '2026-12-09', punch_time: '17:01:00', raw_code: 'M', source_status: 'M' },
      { employee_no: 'ST 1001', employee_name: 'BUDI SANTOSO', work_date: '2026-12-09', punch_time: '17:03:00', raw_code: 'M', source_status: 'M' }
    ]
  });
  assert.equal(tapComplete.updated.length, 1);
  assert.equal(tapComplete.updated[0].check_in, '07:20:00');
  assert.equal(tapComplete.updated[0].check_out, '17:03:00');

  // 4. Cross-source precedence: ST 061105 sync 08:14-17:01 (Late) must NOT be clobbered by mitra_transaksi 06:59;
  //    blank sync row (ST 260501) still falls back to mitra_transaksi 07:19-17:04
  const crossEvents = [
    {
      employee_no: 'ST 061105', work_date: '2026-12-07', source_type: 'laporan_absensi_sync',
      check_in: '08:14:00', check_out: '17:01:00', raw_code: 'H', source_status: 'M',
      raw_payload: { org: 'REHOLZ', ket: 'Late' }, created_at: '2026-12-10T10:00:00Z'
    },
    {
      employee_no: 'ST 061105', work_date: '2026-12-07', source_type: 'mitra_transaksi',
      check_in: '06:59:00', check_out: '', raw_code: 'M', source_status: 'M',
      raw_payload: { ket: 'Ontime' }, created_at: '2026-12-09T10:00:00Z'
    },
    {
      employee_no: 'ST 260501', work_date: '2026-12-08', source_type: 'laporan_absensi_sync',
      check_in: '', check_out: '', raw_code: '-', source_status: 'PERLU_PEMERIKSAAN_HR',
      raw_payload: {}, created_at: '2026-12-10T10:00:00Z'
    },
    {
      employee_no: 'ST 260501', work_date: '2026-12-08', source_type: 'mitra_transaksi',
      check_in: '07:19:00', check_out: '17:04:00', raw_code: 'M', source_status: 'M',
      raw_payload: {}, created_at: '2026-12-09T10:00:00Z'
    }
  ];
  const syncFirstSettings = {
    ...DEFAULT_OPS_SETTINGS,
    attendance: {
      ...DEFAULT_OPS_SETTINGS.attendance,
      sourcePriority: ['laporan_absensi_sync', 'mitra_transaksi', 'mitra_presensi', 'radin_xlsx']
    }
  };
  const consolidated = consolidateCrossSourceEvents(crossEvents, syncFirstSettings.attendance.sourcePriority, '2026-12-06', '2026-12-10');
  const heriMerged = consolidated.get('ST061105|2026-12-07');
  assert.equal(heriMerged.check_in, '08:14:00');
  assert.equal(heriMerged.check_out, '17:01:00');
  assert.equal(isReholzKetOntime(heriMerged), false);

  const ayukMerged = consolidated.get('ST260501|2026-12-08');
  assert.equal(ayukMerged.check_in, '07:19:00');
  assert.equal(ayukMerged.check_out, '17:04:00');

  const staffEval = processStaffAttendancePeriod({
    periodKey: '2026-12',
    employees: [empReholz, empAyuk],
    rawEvents: crossEvents,
    settings: syncFirstSettings,
    dateRange: { startDate: '2026-12-07', endDate: '2026-12-08' }
  });
  const heriDay = staffEval.summaries.find(s => s.employee_no === 'ST 061105').days.find(d => d.work_date === '2026-12-07');
  assert.equal(heriDay.check_in, '08:14:00');
  assert.equal(heriDay.check_out, '17:01:00');
  assert.equal(heriDay.code, 'T');

  const ayukDay = staffEval.summaries.find(s => s.employee_no === 'ST 260501').days.find(d => d.work_date === '2026-12-08');
  assert.equal(ayukDay.check_in, '07:19:00');
  assert.equal(ayukDay.check_out, '17:04:00');
  assert.equal(ayukDay.code, 'H');

  const mealEval = processStaffMealAllowanceReport({
    anchorDateIso: '2026-12-08',
    employees: [empReholz, empAyuk],
    rawEvents: crossEvents,
    settings: syncFirstSettings
  });
  const heriMeal = mealEval.rows.find(r => r.employee_no === 'ST 061105').days.find(d => d.work_date === '2026-12-07');
  assert.equal(heriMeal.check_in, '08:14:00');
  assert.equal(heriMeal.eligible, false);
  const ayukMeal = mealEval.rows.find(r => r.employee_no === 'ST 260501').days.find(d => d.work_date === '2026-12-08');
  assert.equal(ayukMeal.check_in, '07:19:00');
  assert.equal(ayukMeal.eligible, true);
  assert.equal(ayukMeal.amount, 10000);
});

test('Phase 33: formatAppError distinguishes database/gateway timeouts (57014/524) from internet disconnection', async () => {
  const { formatAppError } = await import('../assets/js/common.js');

  const stmtTimeout = formatAppError({ code: '57014', message: 'canceling statement due to statement timeout' });
  assert.match(stmtTimeout, /timeout/i);
  assert.ok(!/internet/i.test(stmtTimeout), '57014 statement timeout must not blame client internet connection');

  const cf524 = formatAppError({ status: 524, message: '524: A timeout occurred' });
  assert.match(cf524, /timeout/i);
  assert.ok(!/internet/i.test(cf524), 'HTTP 524 timeout must not blame client internet connection');

  const html524 = formatAppError({ message: '<!DOCTYPE html><html><title>524: A timeout occurred</title></html>' });
  assert.match(html524, /timeout/i);
  assert.ok(!html524.includes('<!DOCTYPE'), 'HTML error responses must never leak raw markup');

  const netErr = formatAppError({ message: 'TypeError: Failed to fetch' });
  assert.match(netErr, /koneksi internet/i);
});

test('Phase 38: Report Absensi Staff rightmost H / POT / Total columns & flexible Settings', async () => {
  const {
    normalizeOpsSettings,
    resolveStaffReportSummaryColumns,
    computeStaffReportSummaryMetrics,
    formatReportMetricNumber
  } = await import('../assets/js/ops-settings-logic.js');

  const def = normalizeOpsSettings({});
  assert.equal(def.attendance.reportSummaryShowH, true);
  assert.equal(def.attendance.reportSummaryShowPot, true);
  assert.equal(def.attendance.reportSummaryShowTotal, true);
  assert.equal(def.attendance.reportPotMultiplier, 0.5);

  const colsDefault = resolveStaffReportSummaryColumns(def);
  assert.deepEqual(colsDefault.columns.map(c => c.key), ['H', 'POT', 'TOTAL']);

  const metrics = computeStaffReportSummaryMetrics({ H: 20, L: 3 }, def);
  assert.equal(metrics.H, 20);
  assert.equal(metrics.POT, 1.5);
  assert.equal(metrics.TOTAL, 21.5);
  assert.equal(formatReportMetricNumber(metrics.POT), '1.5');
  assert.equal(formatReportMetricNumber(metrics.H), '20');

  // Custom flexible multiplier & column toggles
  const custom = normalizeOpsSettings({
    attendance: {
      reportSummaryShowH: true,
      reportSummaryShowPot: true,
      reportSummaryShowTotal: false,
      reportPotMultiplier: 1
    }
  });
  assert.deepEqual(resolveStaffReportSummaryColumns(custom).columns.map(c => c.key), ['H', 'POT']);
  const customMetrics = computeStaffReportSummaryMetrics({ H: 22, L: 2 }, custom);
  assert.equal(customMetrics.POT, 2);
  assert.equal(customMetrics.TOTAL, 24);
});

test('Phase 38: Employee Asistance auto-detection (S >= 3, A >= 1), multi follow-ups, merge & export', async () => {
  const {
    ASSISTANCE_FOLLOW_UP_TYPES,
    normalizeFollowUpList,
    detectAssistanceCandidatesFromPeriodResult,
    mergeAssistanceRecordsAndCandidates,
    buildAssistanceExportAoa
  } = await import('../assets/js/assistance-logic.js');

  assert.deepEqual(ASSISTANCE_FOLLOW_UP_TYPES, ['Engagement', 'Teguran Lisan', 'Surat Peringatan']);

  const periodResult = {
    window: { startDate: '2026-12-01', endDate: '2026-12-16' },
    summaries: [
      {
        employee_id: 'e1',
        employee_no: 'ST 1001',
        norm_nik: 'ST1001',
        employee_name: 'AHMAD SICK',
        department: 'PRODUKSI',
        days: [
          { work_date: '2026-12-02', code: 'S' },
          { work_date: '2026-12-03', code: 'S' },
          { work_date: '2026-12-04', code: 'S' }
        ]
      },
      {
        employee_id: 'e2',
        employee_no: 'ST 1002',
        norm_nik: 'ST1002',
        employee_name: 'BUDI MANGKIR',
        department: 'GUDANG',
        days: [
          { work_date: '2026-12-07', code: 'A' },
          { work_date: '2026-12-08', code: 'H' }
        ]
      },
      {
        employee_id: 'e3',
        employee_no: 'ST 1003',
        norm_nik: 'ST1003',
        employee_name: 'CITRA OK',
        department: 'HRD',
        days: [
          { work_date: '2026-12-02', code: 'S' },
          { work_date: '2026-12-03', code: 'S' }
        ]
      }
    ]
  };

  const cands = detectAssistanceCandidatesFromPeriodResult(periodResult, { periodKey: '2026-12-01__2026-12-16' });
  assert.equal(cands.length, 2);
  assert.equal(cands.find(c => c.norm_nik === 'ST1001').trigger_code, 'S');
  assert.equal(cands.find(c => c.norm_nik === 'ST1001').trigger_count, 3);
  assert.equal(cands.find(c => c.norm_nik === 'ST1002').trigger_code, 'A');
  assert.equal(cands.find(c => c.norm_nik === 'ST1002').trigger_count, 1);

  const saved = [
    {
      id: 'uuid-1',
      employee_no: 'ST 1002',
      norm_nik: 'ST1002',
      employee_name: 'BUDI MANGKIR',
      alert_type: 'Mangkir (A) >= 1 Hari',
      alert_source: 'auto',
      trigger_code: 'A',
      trigger_count: 1,
      trigger_dates: ['2026-12-07'],
      period_key: '2026-12-01__2026-12-16',
      follow_ups: [
        { type: 'Engagement', date: '2026-12-08', note: 'Klarifikasi WA' },
        { type: 'Teguran Lisan', date: '2026-12-09', note: 'Pertemuan pagi' }
      ],
      feedback: 'Berjanji hadir teratur',
      feedback_date: '2026-12-09',
      notes: 'Dipantau 1 minggu',
      status: 'closed'
    },
    {
      id: 'uuid-manual',
      employee_no: 'ST 1099',
      norm_nik: 'ST1099',
      employee_name: 'DODI MANUAL',
      alert_type: 'Konseling Kinerja',
      alert_source: 'manual',
      trigger_code: 'MANUAL',
      period_key: '2026-12-01__2026-12-16',
      follow_ups: [{ type: 'Surat Peringatan', date: '2026-12-10', note: 'SP 1' }],
      feedback: 'Diterima',
      feedback_date: '2026-12-10',
      notes: '-',
      status: 'in_progress'
    }
  ];

  const merged = mergeAssistanceRecordsAndCandidates(saved, cands, { periodKey: '2026-12-01__2026-12-16' });
  assert.equal(merged.length, 3);
  const autoUnsaved = merged.find(r => r.norm_nik === 'ST1001');
  assert.equal(autoUnsaved.isUnsavedAuto, true);
  assert.equal(autoUnsaved.alert_type, 'Sakit >= 3 Hari');
  const existingAuto = merged.find(r => r.norm_nik === 'ST1002');
  assert.equal(existingAuto.follow_ups.length, 2);
  assert.equal(existingAuto.follow_ups[1].type, 'Teguran Lisan');

  const multi = normalizeFollowUpList([
    { type: 'engagement', date: '2026-12-01' },
    { type: 'Surat Peringatan', date: '15-12-2026', note: 'SP1' }
  ]);
  assert.equal(multi.length, 2);
  assert.equal(multi[1].date, '2026-12-15');

  const aoa = buildAssistanceExportAoa(merged);
  assert.deepEqual(aoa[0], ['No', 'Nama', 'NIK', 'Jenis Alert', 'Jenis Tindak lanjut / tanggal', 'Feed back / tanggal', 'Keterangan']);
  assert.equal(aoa.length, 4);
});










