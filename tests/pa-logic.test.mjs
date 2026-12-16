import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { read } from '../node_modules/xlsx/xlsx.mjs';
import {
  PA_ASPECTS,
  parseIndonesianMonthIndex,
  normalizeMonthlyRecapList,
  calculateDisciplineScore,
  aggregateOneYearAttendanceForEmployee,
  buildPaRecordSummary,
  filterEmployeesForPaScope
} from '../assets/js/pa-logic.js';
import {
  normalizeUserPaScopes,
  resolvePaScopeForProfile
} from '../assets/js/workspace-logic.js';
import {
  parseZipEntries,
  buildPaWorkbookBuffer
} from '../scripts/pa-xlsx-exporter.mjs';
import {
  loadMonthlyAttendanceRecaps,
  savePerformanceAppraisal
} from '../assets/js/views/ops-core.js';

test('parseIndonesianMonthIndex & normalizeMonthlyRecapList normalize and deduplicate HRMS recaps', () => {
  assert.equal(parseIndonesianMonthIndex('JANUARI'), 1);
  assert.equal(parseIndonesianMonthIndex('Nopember'), 11);
  assert.equal(parseIndonesianMonthIndex('DES'), 12);
  assert.equal(parseIndonesianMonthIndex('invalid'), 0);

  const normalized = normalizeMonthlyRecapList([
    { TAHUN: 2026, BULAN: 'JANUARI', NIK: '2401001', NAMA: 'Budi', DEPARTEMENT: 'PRODUKSI', H: 22, T: 1, S: 1 },
    { TAHUN: 2026, BULAN: 'Januari', NIK: '2401001', NAMA: 'Budi', DEPARTEMENT: 'PRODUKSI', H: 23, T: 2, S: 1 },
    { TAHUN: 2026, BULAN: 'FEBRUARI', NIK: '2401001', NAMA: 'Budi', DEPARTEMENT: 'PRODUKSI', H: 20, I: 1, CT: 1 }
  ]);

  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].month, 1);
  assert.equal(normalized[0].t_days, 2);
  assert.equal(normalized[1].month, 2);
  assert.equal(normalized[1].i_days, 1);
  assert.equal(normalized[1].ct_days, 1);
});

test('aggregateOneYearAttendanceForEmployee merges Jan-Nov HRMS recaps and Dec daily summary', () => {
  const emp = { employee_no: '2401001', full_name: 'Budi Santoso', department: 'PRODUKSI' };
  const recaps = normalizeMonthlyRecapList([
    { year: 2026, month: 1, employee_no: '2401001', t_days: 2, s_days: 1, h_days: 20 },
    { year: 2026, month: 2, employee_no: '2401001', t_days: 1, a_days: 1, pc_days: 1, pa_days: 1 },
    { year: 2026, month: 12, employee_no: '2401001', t_days: 99 } // Month 12 recap ignored in favor of Dec Workspace daily
  ]);

  const decSummaryRow = {
    employee_no: '2401001',
    counts: { H: 18, T: 3, PA: 1, DS: 1, S: 1, I: 1, A: 0, CT: 2, PC: 0, L: 4 }
  };

  const agg = aggregateOneYearAttendanceForEmployee({
    employee: emp,
    year: 2026,
    monthlyRecaps: recaps,
    decemberSummaryRow: decSummaryRow
  });

  assert.deepEqual(agg.months_covered, [1, 2, 12]);
  assert.equal(agg.terlambat, 6); // 2 + 1 + 3
  assert.equal(agg.mangkir, 1);
  assert.equal(agg.sdr, 2); // 1 + 1
  assert.equal(agg.p_gaji, 1);
  assert.equal(agg.p_cuti, 1);
  assert.equal(agg.pulang_awal, 3); // 1 PA + (1 PA + 1 DS)
  assert.equal(agg.cuti, 2);
});

test('calculateDisciplineScore aligns with Master Form PA Aspect 6 rubric and SP penalties', () => {
  const perfect = calculateDisciplineScore({ terlambat: 0, mangkir: 0, p_gaji: 0, p_cuti: 0, pulang_awal: 0 }, { monthsWithData: 12 });
  assert.equal(perfect, 20);

  const moderate = calculateDisciplineScore({ terlambat: 18, mangkir: 1, p_gaji: 2, pulang_awal: 4 }, { monthsWithData: 12 });
  assert.ok(moderate >= 9 && moderate <= 15, `expected moderate score 9..15, got ${moderate}`);

  const severe = calculateDisciplineScore({ terlambat: 65, mangkir: 10, p_gaji: 6, pulang_awal: 12 }, { monthsWithData: 12 });
  assert.ok(severe >= 1 && severe <= 5, `expected severe score 1..5, got ${severe}`);

  const withSp2 = calculateDisciplineScore(
    { terlambat: 0, mangkir: 0, p_gaji: 0, p_cuti: 0, pulang_awal: 0 },
    { monthsWithData: 12, warnings: { sp2: 1 } }
  );
  assert.equal(withSp2, 13);
});

test('buildPaRecordSummary aggregates Aspects 1-5 + Auto Aspect 6 and suggests step', () => {
  const summary = buildPaRecordSummary(
    {
      appraisal_year: 2026,
      aspect_1: 23,
      aspect_2: 22,
      aspect_3: 9,
      aspect_4: 9,
      aspect_5: 9,
      penilai_1: 'Kepala Produksi',
      status: 'submitted'
    },
    { employee_no: '2401001', full_name: 'Siti Aminah', department: 'FINISHING', position: 'Operator' },
    { terlambat: 0, mangkir: 0, sdr: 0, p_gaji: 0, p_cuti: 0, pulang_awal: 0, cuti: 0, months_covered: [1, 2, 3, 4] }
  );

  assert.equal(PA_ASPECTS.length, 6);
  assert.equal(summary.user_complete, true);
  assert.equal(summary.user_subtotal, 72);
  assert.equal(summary.aspect_6, 20);
  assert.equal(summary.total_score, 92);
  assert.equal(summary.step_plus, '+3');
});

test('department scoping restricts /PA portal visibility strictly to assigned departments', () => {
  const employees = [
    { employee_no: '2401001', full_name: 'Andi', department: 'FINISHING', employment_status: 'Aktif' },
    { employee_no: '2401002', full_name: 'Budi', department: 'CNC', employment_status: 'Aktif' },
    { employee_no: '2401003', full_name: 'Cici', department: 'FINISHING', employment_status: 'Resign' },
    { employee_no: 'ADMIN01', full_name: 'System Admin', department: 'FINISHING', employment_status: 'Aktif' }
  ];

  const scopedScopes = normalizeUserPaScopes({
    '2409001': { enabled: true, paOnly: true, allDepartments: false, departments: ['finishing'] }
  });
  const permMap = {
    '2409001': ['paPortal']
  };
  const deptHeadScope = resolvePaScopeForProfile(
    { employeeNik: '2409001', username: '2409001', role: 'hr_admin' },
    permMap,
    scopedScopes
  );

  assert.equal(deptHeadScope.allowed, true);
  assert.equal(deptHeadScope.paOnly, true);
  assert.equal(deptHeadScope.allDepartments, false);

  const visible = filterEmployeesForPaScope(employees, deptHeadScope);
  assert.equal(visible.length, 1);
  assert.equal(visible[0].employee_no, '2401001');
});

test('buildPaWorkbookBuffer preserves Master Form PA sheet structure and Legal Landscape setup for single & batch exports', () => {
  const sampleRec1 = buildPaRecordSummary(
    {
      appraisal_year: 2026,
      employee_no: '2401001',
      employee_name: 'Budi Santoso',
      department: 'FINISHING',
      position: 'Leader Finishing',
      aspect_1: 22,
      aspect_2: 21,
      aspect_3: 8,
      aspect_4: 9,
      aspect_5: 8,
      aspect_6: 18,
      total_score: 86,
      step_plus: '+2',
      penilai_1: 'Hendra Wijaya',
      penilai_2: 'Rudy Santoso',
      hrd_reviewer: 'Samsul Hariyadi',
      prev_year_label: '2025',
      prev_year_score: '82',
      prev_year_step: '+1',
      warnings: { tgrn_tertulis: 0, sp1: 1, sp2: 0, sp3: 0 },
      attendance_1yr: { terlambat: 3, mangkir: 0, sdr: 2, p_gaji: 0, p_cuti: 1, pulang_awal: 1, cuti: 4 }
    }
  );

  const singleBuf = buildPaWorkbookBuffer([sampleRec1], { rootDir: process.cwd() });
  assert.ok(Buffer.isBuffer(singleBuf) && singleBuf.length > 5000);

  const singleWb = read(singleBuf);
  assert.ok(singleWb.SheetNames.includes('Baru'));
  const baruWs = singleWb.Sheets['Baru'];
  assert.equal(baruWs['C3']?.v, 2026);
  assert.equal(baruWs['F6']?.v, 'Budi Santoso');
  assert.equal(baruWs['F7']?.v, '2401001');
  assert.equal(baruWs['T16']?.v, 22);
  assert.equal(baruWs['T48']?.v, 18);
  assert.equal(baruWs['T53']?.v, 86);
  assert.equal(baruWs['T56']?.v, '+2');
  assert.equal(baruWs['K58']?.v, 3);
  assert.equal(baruWs['M54']?.v, 1);
  assert.equal(baruWs['K54']?.v, '-');

  const zipEntries = parseZipEntries(singleBuf);
  const sheet2Xml = zipEntries.find(e => e.name === 'xl/worksheets/sheet2.xml')?.data.toString('utf8') || '';
  assert.match(sheet2Xml, /paperSize="5"/);
  assert.match(sheet2Xml, /scale="51"/);
  assert.match(sheet2Xml, /orientation="landscape"/);

  const sampleRec2 = buildPaRecordSummary({
    ...sampleRec1,
    employee_no: '2401002',
    employee_name: 'Dewi Lestari',
    department: 'PACKING',
    total_score: 91,
    step_plus: '+2'
  });

  const batchBuf = buildPaWorkbookBuffer([sampleRec1, sampleRec2], { rootDir: process.cwd() });
  const batchWb = read(batchBuf);
  assert.equal(batchWb.SheetNames.length, 2);
  assert.equal(batchWb.Sheets[batchWb.SheetNames[0]]['F6']?.v, 'Budi Santoso');
  assert.equal(batchWb.Sheets[batchWb.SheetNames[1]]['F6']?.v, 'Dewi Lestari');
});

test('Phase 34: normalizeMonthlyRecapList maps live HRMS BAGIAN field and cross-dept + employeeNiks scoping works cleanly', () => {
  const recaps = normalizeMonthlyRecapList([
    { TAHUN: 2026, BULAN: 'MARET', NIK: 'ST 240101', NAMA: 'Andrianto', BAGIAN: 'PURCHASING', H: 24, T: 1 }
  ]);
  assert.equal(recaps.length, 1);
  assert.equal(recaps[0].department, 'PURCHASING');
  assert.equal(recaps[0].norm_nik, 'ST240101');

  const employees = [
    { employee_no: 'ST 240101', full_name: 'Buyer One', department: 'PURCHASING', employment_status: 'Aktif' },
    { employee_no: 'ST 240102', full_name: 'Tech One', department: 'MAINTENANCE', employment_status: 'Aktif' },
    { employee_no: 'ST 240103', full_name: 'Named Staff', department: 'QC', employment_status: 'Aktif' },
    { employee_no: 'ST 240104', full_name: 'Other QC', department: 'QC', employment_status: 'Aktif' }
  ];

  const scopes = normalizeUserPaScopes({
    ANDRIANTO: {
      enabled: true,
      paOnly: false,
      allDepartments: false,
      departments: ['PURCHASING', 'MAINTENANCE'],
      employeeNiks: ['st 240103']
    }
  });
  const resolved = resolvePaScopeForProfile(
    { employeeNik: 'ANDRIANTO', username: 'ANDRIANTO', role: 'hr_admin' },
    { ANDRIANTO: ['paPortal'] },
    scopes
  );

  assert.equal(resolved.allowed, true);
  assert.deepEqual(resolved.departments, ['PURCHASING', 'MAINTENANCE']);
  assert.deepEqual(resolved.employeeNiks, ['ST240103']);

  const visible = filterEmployeesForPaScope(employees, resolved);
  assert.deepEqual(visible.map(e => e.employee_no), ['ST 240101', 'ST 240102', 'ST 240103']);
});

test('Phase 34: Jan-Nov HRMS seed migration v30, pull button removal, and read-only Aspect 6 in /PA', () => {
  const root = process.cwd();
  const sqlPath = path.join(root, 'database', 'migrations', '20261226_hrga_v30_hrms_jan_nov_seed_and_pa_scopes.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');

  assert.match(sql, /INSERT INTO public\.staff_attendance_monthly_recaps/);
  assert.match(sql, /can_access_pa_record\(/);
  assert.match(sql, /employeeNiks/);
  assert.match(sql, /regexp_replace\([^,]+,\s*'\\s\+'/);
  assert.doesNotMatch(sql, /regexp_replace\([^,]+,\s*'s\+'/);
  assert.doesNotMatch(sql, /staffhr3@gmail\.com|hr3456/i);

  const rowTuples = sql.match(/\(\s*2026\s*,\s*(?:[1-9]|10|11)\s*,/g) || [];
  assert.equal(rowTuples.length, 1862);

  const staffViewSrc = fs.readFileSync(path.join(root, 'assets', 'js', 'views', 'ops-staff-views.js'), 'utf8');
  assert.doesNotMatch(staffViewSrc, /ops-srep-pull-hrms-recap|Tarik Rekap Jan/);

  const paPortalSrc = fs.readFileSync(path.join(root, 'assets', 'js', 'pa-portal.js'), 'utf8');
  assert.match(paPortalSrc, /pa-aspect-card is-locked/);
  assert.match(paPortalSrc, /Nilai Aspek 6 \(Read-Only\)/);
  assert.doesNotMatch(paPortalSrc, /data-score-input="aspect_6"|data-pick-aspect="aspect_6"|data-step-aspect="aspect_6"/);
});

test('Phase 35: loadMonthlyAttendanceRecaps paginates past 1000-row cap, savePerformanceAppraisal normalizes empty status, and v31 SQL integrity', async () => {
  const allRows = Array.from({ length: 1862 }, (_, idx) => ({
    year: 2026,
    month: (idx % 11) + 1,
    employee_no: `ST ${10000 + idx}`,
    norm_nik: `ST${10000 + idx}`,
    employee_name: `Karyawan ${idx}`,
    department: 'FINISHING',
    h_days: 20
  }));

  let rangeCalls = 0;
  const mockSupabase = {
    from(table) {
      assert.equal(table, 'staff_attendance_monthly_recaps');
      const state = { from: 0, to: 999 };
      const chain = {
        select() { return chain; },
        eq() { return chain; },
        order() { return chain; },
        range(f, t) {
          rangeCalls += 1;
          state.from = f;
          state.to = t;
          return chain;
        },
        then(resolve, reject) {
          return Promise.resolve({ data: allRows.slice(state.from, state.to + 1), error: null }).then(resolve, reject);
        }
      };
      return chain;
    }
  };

  const loaded = await loadMonthlyAttendanceRecaps({ isDemoMode: false, supabase: mockSupabase }, { year: 2026 });
  assert.equal(rangeCalls, 2);
  assert.equal(loaded.length, 1862);
  assert.deepEqual([...new Set(loaded.map(r => r.month))].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);

  let upsertedPayload = null;
  const mockPaSupabase = {
    from(table) {
      assert.equal(table, 'performance_appraisals');
      return {
        upsert(payload) {
          upsertedPayload = payload;
          return {
            select() {
              return {
                maybeSingle() {
                  return Promise.resolve({ data: payload, error: null });
                }
              };
            }
          };
        }
      };
    }
  };
  await savePerformanceAppraisal(
    { isDemoMode: false, supabase: mockPaSupabase, profile: { employeeNik: 'ADMIN', displayName: 'Administrator' } },
    { appraisal_year: 2026, employee_no: 'ST 10001', employee_name: 'Tes', status: 'empty', aspect_6: 18 }
  );
  assert.equal(upsertedPayload.status, 'draft');

  const v31 = fs.readFileSync(path.join(process.cwd(), 'database', 'migrations', '20261227_hrga_v31_pa_table_repair_and_recap_rpc.sql'), 'utf8');
  assert.match(v31, /CREATE TABLE IF NOT EXISTS public\.performance_appraisals/);
  assert.match(v31, /can_access_pa_record\(department, COALESCE\(NULLIF\(norm_nik, ''\), employee_no\)\)/);
  assert.match(v31, /CREATE OR REPLACE FUNCTION public\.upsert_staff_monthly_recaps/);
  assert.match(v31, /REVOKE ALL ON TABLE public\.performance_appraisals FROM anon/);
});


