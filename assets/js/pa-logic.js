// Pure Performance Appraisal & 1-Year Attendance Aggregation Logic
// Exact alignment with Master Form PA/Form (2).xlsx (Sheet: Baru)

import { compactNik, normKey, processStaffAttendancePeriod, getStaffPayrollPeriodWindow } from './attendance-logic.js?v=20261124-hrga-workspace-22';
import {
  normalizeCompanyEntity,
  normalizeLoginIdentifier,
  isEmployeeActive
} from './workspace-logic.js?v=20261124-hrga-workspace-22';

export const PA_DEFAULT_HRD_REVIEWER = 'Diana Anita Sari';
export const PA_EVALUATOR_MAPPINGS_KEY = 'pa_evaluator_mappings_v1';
export const DEMO_PA_EVALUATOR_MAPPINGS_KEY = 'hrga_demo_pa_evaluator_mappings_v1';

export function toProperCaseName(raw = '') {
  const trimmed = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  return trimmed.split(' ').map(word => {
    if (/^[A-Za-z]\.(?:[A-Za-z]\.)+$/.test(word)) {
      return word.toUpperCase();
    }
    return word.replace(/[A-Za-zÀ-ÖØ-öø-ÿ]+/g, seg => {
      const lower = seg.toLowerCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    });
  }).join(' ');
}

export function normalizePaEvaluatorMappings(raw = {}) {
  const safe = raw && typeof raw === 'object' ? raw : {};
  const byDepartment = {};
  const byEmployeeNik = {};
  const rawDepts = safe.byDepartment && typeof safe.byDepartment === 'object' ? safe.byDepartment : {};
  for (const [deptKey, val] of Object.entries(rawDepts)) {
    const cleanDept = String(deptKey || '').trim().replace(/\s+/g, ' ').toUpperCase();
    if (!cleanDept || !val || typeof val !== 'object') continue;
    const p1 = toProperCaseName(val.penilai_1 ?? val.penilai1 ?? '');
    const p2 = toProperCaseName(val.penilai_2 ?? val.penilai2 ?? '');
    if (p1 || p2) {
      byDepartment[cleanDept] = { penilai_1: p1, penilai_2: p2 };
    }
  }
  const rawEmps = safe.byEmployeeNik && typeof safe.byEmployeeNik === 'object' ? safe.byEmployeeNik : {};
  for (const [nikKey, val] of Object.entries(rawEmps)) {
    const cleanNik = compactNik(nikKey);
    if (!cleanNik || !val || typeof val !== 'object') continue;
    const p1 = toProperCaseName(val.penilai_1 ?? val.penilai1 ?? '');
    const p2 = toProperCaseName(val.penilai_2 ?? val.penilai2 ?? '');
    if (p1 || p2) {
      byEmployeeNik[cleanNik] = { penilai_1: p1, penilai_2: p2 };
    }
  }
  return { byDepartment, byEmployeeNik };
}

export function resolveEvaluatorNamesForEmployee(employee = {}, mappings = null) {
  const normMap = normalizePaEvaluatorMappings(mappings || {});
  const empNik = compactNik(employee?.employee_no || employee?.norm_nik || '');
  const deptKey = String(employee?.department || '').trim().replace(/\s+/g, ' ').toUpperCase();
  const byEmp = empNik ? normMap.byEmployeeNik[empNik] : null;
  const byDept = deptKey ? normMap.byDepartment[deptKey] : null;
  return {
    penilai_1: toProperCaseName(byEmp?.penilai_1 || byDept?.penilai_1 || ''),
    penilai_2: toProperCaseName(byEmp?.penilai_2 || byDept?.penilai_2 || '')
  };
}

export const PA_MONTH_NAMES_ID = [
  'JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI',
  'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER'
];

export const PA_MONTH_NAMES_DISPLAY = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

export const PA_ASPECTS = [
  {
    key: 'aspect_1',
    number: 1,
    title: 'Pencapaian Output & Efektivitas Kerja',
    subtitle: 'Penyelesaian target tepat waktu, tepat jumlah dan menjalankan pekerjaan dengan efektif',
    min: 1,
    max: 25,
    isDiscipline: false,
    owner: 'user',
    tiers: [
      { key: 'kurang', label: 'Kurang', min: 1, max: 5, text: 'Tidak pernah bisa mencapai target outup yang telah ditetapkan baik terget individu maupun target kelompok yang dipimpinnya' },
      { key: 'kurang_plus', label: 'Kurang (+)', min: 6, max: 10, text: 'Jarang mencapai target output sesuai standar tepat waktu dan jumlah' },
      { key: 'cukup', label: 'Cukup', min: 11, max: 15, text: 'Mencapai target output yang telah ditetpkan baik target individu maupun target kelompok yang dipimpinnya' },
      { key: 'cukup_plus', label: 'Cukup (+)', min: 16, max: 20, text: 'Sering melampaui target output tepat waktu secara konsisten' },
      { key: 'baik', label: 'Baik', min: 21, max: 25, text: 'Mencapai output melebihi target yang telah ditetapkan baik target individu maupun target kelompok yang dipimpinnya' }
    ],
    excelGroups: [
      { label: 'Kurang', rangeText: '1 - 5', desc: 'Tidak pernah bisa mencapai target outup yang telah ditetapkan baik terget individu maupun target kelompok yang dipimpinnya' },
      { label: 'Cukup', rangeText: '11 - 15', desc: 'Mencapai target output yang telah ditetpkan baik target individu maupun target kelompok yang dipimpinnya' },
      { label: 'Baik', rangeText: '21 - 25', desc: 'Mencapai output melebihi target yang telah ditetapkan baik target individu maupun target kelompok yang dipimpinnya' }
    ]
  },
  {
    key: 'aspect_2',
    number: 2,
    title: 'Kualitas Output',
    subtitle: 'Akurasi dan ketepatan mengikuti standard kualitas yang berlaku',
    min: 1,
    max: 25,
    isDiscipline: false,
    owner: 'user',
    tiers: [
      { key: 'kurang', label: 'Kurang', min: 1, max: 5, text: 'Kualitas output jelek sampai mendapatkan komplain dari pihak buyer atau customer (*customer = pihak lain yang menggunakan hasil kerja kita)' },
      { key: 'kurang_plus', label: 'Kurang (+)', min: 6, max: 10, text: 'Kualitas output sering memerlukan perbaikan ulang agar memenuhi standar' },
      { key: 'cukup', label: 'Cukup', min: 11, max: 15, text: 'Kualitas output terkadang tidak sesuai standard dan mendapatkan komplain dari QC inspector di sectionnya' },
      { key: 'cukup_plus', label: 'Cukup (+)', min: 16, max: 20, text: 'Kualitas output umumnya baik dan minim koreksi dari atasan/QC' },
      { key: 'baik', label: 'Baik', min: 21, max: 25, text: 'Kualitas output sesuai dengan standard kualitas yang telah ditetapkan' }
    ],
    excelGroups: [
      { label: 'Kurang', rangeText: '1 - 5', desc: 'Kualitas output jelek sampai mendapatkan komplain dari pihak buyer atau customer\n*customer = pihak lain yang menggunakan hasil kerja kita' },
      { label: 'Cukup', rangeText: '11 - 15', desc: 'Kualitas output terkadang tidak sesuai standard dan mendapatkan komplain dari QC inspector di sectionnya' },
      { label: 'Baik', rangeText: '21 - 25', desc: 'Kualitas output sesuai dengan standard kualitas yang telah ditetapkan' }
    ]
  },
  {
    key: 'aspect_3',
    number: 3,
    title: 'Problem Solving',
    subtitle: 'Kemampuan mencari solusi atas hambatan pekerjaan sehari - hari',
    min: 1,
    max: 10,
    isDiscipline: false,
    owner: 'user',
    tiers: [
      { key: 'kurang', label: 'Kurang', min: 1, max: 2, text: 'Tidak pernah menawarkan alternatif solusi atau menyelesaikan persoalan pekerjaannya secara mandiri dan lebih cenderung untuk menyalahkan keadaan atau pihak lain ketika menemui persoalan' },
      { key: 'kurang_plus', label: 'Kurang (+)', min: 3, max: 4, text: 'Memerlukan arahan penuh untuk mengidentifikasi alternatif penyelesaian masalah' },
      { key: 'cukup', label: 'Cukup', min: 5, max: 6, text: 'Mampu menemukan alternatif solusi atas persoalan pekerjaan yang dihadapi sehari - hari walaupun kadang masih ragu mengambil keputusan' },
      { key: 'cukup_plus', label: 'Cukup (+)', min: 7, max: 8, text: 'Cukup inisiatif mencari solusi dan berani mengambil keputusan terukur' },
      { key: 'baik', label: 'Baik', min: 9, max: 10, text: 'Mampu menemukan alternatif solusi atas persoalan pekerjaan yang dihadapi sehari - hari dan berani mengambil keputusan solusi secara mandiri' }
    ],
    excelGroups: [
      { label: 'Kurang', rangeText: '1 - 2', desc: 'Tidak pernah menawarkan alternatif solusi atau menyelesaikan persoalan pekerjaannya secara mandiri dan lebih cenderung untuk menyalahkan keadaan atau pihak lain ketika menemui persoalan' },
      { label: 'Cukup', rangeText: '5 - 6', desc: 'Mampu menemukan alternatif solusi atas persoalan pekerjaan yang dihadapi sehari - hari walaupun kadang masih ragu mengambil keputusan' },
      { label: 'Baik', rangeText: '9 - 10', desc: 'Mampu menemukan alternatif solusi atas persoalan pekerjaan yang dihadapi sehari - hari dan berani mengambil keputusan solusi secara mandiri' }
    ]
  },
  {
    key: 'aspect_4',
    number: 4,
    title: 'Kepatuhan Terhadap Sistem',
    subtitle: 'Disiplin terhadap SOP, dan standard kerja yang telah ditetapkan',
    min: 1,
    max: 10,
    isDiscipline: false,
    owner: 'user',
    tiers: [
      { key: 'kurang', label: 'Kurang', min: 1, max: 2, text: 'Sering melanggar SOP dan melanggar standard kerja dengan alasan yang tidak bisa dipertanggung jawabkan' },
      { key: 'kurang_plus', label: 'Kurang (+)', min: 3, max: 4, text: 'Perlu pengawasan berulang agar mengikuti SOP dan standar kerja' },
      { key: 'cukup', label: 'Cukup', min: 5, max: 6, text: 'Terkadang melangar SOP dan atau standard kerja dalam kondisi terpaksa dengan alasan yang bisa dipertanggung jawabkan' },
      { key: 'cukup_plus', label: 'Cukup (+)', min: 7, max: 8, text: 'Umumnya patuh terhadap SOP dan instruksi standar kerja' },
      { key: 'baik', label: 'Baik', min: 9, max: 10, text: 'Taat SOP dan standard kerja yang telah ditetapkan' }
    ],
    excelGroups: [
      { label: 'Kurang', rangeText: '1 - 2', desc: 'Sering melanggar SOP dan melanggar standard kerja dengan alasan yang tidak bisa dipertanggung jawabkan' },
      { label: 'Cukup', rangeText: '5 - 6', desc: 'Terkadang melangar SOP dan atau standard kerja dalam kondisi terpaksa dengan alasan yang bisa dipertanggung jawabkan' },
      { label: 'Baik', rangeText: '9 - 10', desc: 'Taat SOP dan standard kerja yang telah ditetapkan' }
    ]
  },
  {
    key: 'aspect_5',
    number: 5,
    title: 'Kolaborasi Lintas Fungsi',
    subtitle: 'Kolaborasi, komunikasi dan kerja sama dengan pekerja lain khususnya di bagian lain',
    min: 1,
    max: 10,
    isDiscipline: false,
    owner: 'user',
    tiers: [
      { key: 'kurang', label: 'Kurang', min: 1, max: 2, text: 'Sulit menjalin kolaborasi dan kerja sama dengan rekan kerja baik dibagiannya maupun karyawan dibagian lain' },
      { key: 'kurang_plus', label: 'Kurang (+)', min: 3, max: 4, text: 'Koordinasi lintas bagian masih pasif dan perlu dimediasi atasan' },
      { key: 'cukup', label: 'Cukup', min: 5, max: 6, text: 'Mampu berkolaborasi dan berkomunikasi dengan baik baik dengan rekan kerja di bagainnya maupun di bagian lain' },
      { key: 'cukup_plus', label: 'Cukup (+)', min: 7, max: 8, text: 'Aktif menjaga komunikasi harmonis serta kooperatif antar tim' },
      { key: 'baik', label: 'Baik', min: 9, max: 10, text: 'Tidak hanya mampu berkolaborasi dan berkomunikasi dengan rekan kerja tetapi mampu menjadi jembatan kolaborasi lintas bagian' }
    ],
    excelGroups: [
      { label: 'Kurang', rangeText: '1 - 2', desc: 'Sulit menjalin kolaborasi dan kerja sama dengan rekan kerja baik dibagiannya maupun karyawan dibagian lain' },
      { label: 'Cukup', rangeText: '5 - 6', desc: 'Mampu berkolaborasi dan berkomunikasi dengan baik baik dengan rekan kerja di bagainnya maupun di bagian lain' },
      { label: 'Baik', rangeText: '9 - 10', desc: 'Tidak hanya mampu berkolaborasi dan berkomunikasi dengan rekan kerja tetapi mampu menjadi jembatan kolaborasi lintas bagian' }
    ]
  },
  {
    key: 'aspect_6',
    number: 6,
    title: 'Disiplin',
    subtitle: 'Tingkat kehadiran dan keterlambatan',
    min: 1,
    max: 20,
    isDiscipline: true,
    owner: 'hr_auto',
    tiers: [
      { key: 'kurang', label: 'Kurang', min: 1, max: 4, text: 'Datang terlambat 5x atau lebih didalam 1 bulan / Izin tidak bekerja 3x atau lebih didalam 1 bulan / Izin datang siang atau pulang lebih cepat 3x atau lebih didalam 1 bulan' },
      { key: 'kurang_plus', label: 'Kurang (+)', min: 5, max: 8, text: 'Frekuensi keterlambatan atau ketidakhadiran masih cukup sering terjadi' },
      { key: 'cukup', label: 'Cukup', min: 9, max: 12, text: 'Datang terlambat maksimal 3x didalam 1 bulan / Izin tidak bekerja maksimal 2x didalam 1 bulan / Izin datang siang atau pulang lebih cepat maksimal 2x didalam 1 bulan' },
      { key: 'cukup_plus', label: 'Cukup (+)', min: 13, max: 16, text: 'Kehadiran terjaga baik dengan sedikit keterlambatan/izin' },
      { key: 'baik', label: 'Baik', min: 17, max: 20, text: 'Datang terlambat hanya 1x didalam 1 bulan atau tidak pernah sama sekali / Tidak pernah mengajukan izin tidak bekerja didalam 1 bulan / Izin datang siang atau pulang lebih cepat hanya 1x didalam 1 bulan' }
    ],
    excelGroups: [
      { label: 'Kurang', rangeText: '1 - 4', desc: 'Datang terlambat 5x atau lebih didalam 1 bulan\nIzin tidak bekerja 3xi atau lebih didalam 1 bulan\nIzin datang siang atau pulang lebih cepat 3x atau lebih didalam 1 bulan' },
      { label: 'Cukup', rangeText: '9 - 12', desc: 'Datang terlambat maksimal 3x didalam 1 bulan\nIzin tidak bekerja maksimal 2x atau lebih didalam 1 bulan\nIzin datang siang atau pulang lebih cepat maksimal 2x didalam 1 bulan' },
      { label: 'Baik', rangeText: '17 - 20', desc: 'Datang terlambat hanya 1x didalam 1 bulan atau tidak pernah sama sekali\nTidak pernah mengajukan izin tidak bekerja didalam 1 bulan\nIzin datang siang atau pulang lebih cepat hanya 1x didalam 1 bulan' }
    ]
  }
];

export const PA_ABSENCE_FIELDS = [
  { key: 'terlambat', label: 'Terlambat' },
  { key: 'mangkir', label: 'Mangkir' },
  { key: 'sdr', label: 'SDR' },
  { key: 'p_gaji', label: 'P. Gaji' },
  { key: 'p_cuti', label: 'P. Cuti' },
  { key: 'pulang_awal', label: 'Plg awal / Stgh hari' },
  { key: 'cuti', label: 'Cuti' }
];

export const PA_WARNING_TYPES = [
  { key: 'tgrn_tertulis', label: 'TgrnTertulis' },
  { key: 'sp1', label: 'SP 1' },
  { key: 'sp2', label: 'SP 2' },
  { key: 'sp3', label: 'SP 3' }
];

export function parseIndonesianMonthIndex(raw = '') {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const m = Math.trunc(raw);
    return m >= 1 && m <= 12 ? m : 0;
  }
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return 0;
  if (/^\d{1,2}$/.test(s)) {
    const n = Number(s);
    return n >= 1 && n <= 12 ? n : 0;
  }
  const map = {
    JAN: 1, JANUARI: 1, JANUARY: 1,
    FEB: 2, FEBRUARI: 2, FEBRUARY: 2, PEB: 2, PEBRUARI: 2,
    MAR: 3, MARET: 3, MARCH: 3,
    APR: 4, APRIL: 4,
    MEI: 5, MAY: 5,
    JUN: 6, JUNI: 6, JUNE: 6,
    JUL: 7, JULI: 7, JULY: 7,
    AGU: 8, AGT: 8, AGUSTUS: 8, AUG: 8, AUGUST: 8,
    SEP: 9, SEPT: 9, SEPTEMBER: 9,
    OKT: 10, OKTOBER: 10, OCT: 10, OCTOBER: 10,
    NOV: 11, NOP: 11, NOVEMBER: 11, NOPEMBER: 11,
    DES: 12, DESEMBER: 12, DEC: 12, DECEMBER: 12
  };
  return map[s] || 0;
}

export function normalizeMonthlyRecapRow(raw = {}, fallbackMeta = {}) {
  const safe = raw && typeof raw === 'object' ? raw : {};
  const empNo = String(safe.employee_no ?? safe.NIK ?? safe.nik ?? fallbackMeta.employee_no ?? '').trim();
  const norm = compactNik(safe.norm_nik || empNo);
  const year = Number(safe.year ?? safe.TAHUN ?? safe.tahun ?? fallbackMeta.year ?? 2026) || 2026;
  const month = parseIndonesianMonthIndex(safe.month ?? safe.BULAN ?? safe.bulan ?? fallbackMeta.month ?? 0);
  const toNum = v => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
  };
  return {
    year,
    month,
    employee_no: empNo,
    norm_nik: norm,
    employee_name: String(safe.employee_name ?? safe.NAMA ?? safe.nama ?? fallbackMeta.employee_name ?? '').trim(),
    department: String(safe.department ?? safe.DEPARTEMENT ?? safe.departement ?? safe.BAGIAN ?? safe.bagian ?? fallbackMeta.department ?? '').trim(),
    company_entity: normalizeCompanyEntity(safe.company_entity ?? safe.PT ?? fallbackMeta.company_entity ?? 'MITRA'),
    h_days: toNum(safe.h_days ?? safe.H ?? safe.h ?? 0),
    s_days: toNum(safe.s_days ?? safe.S ?? safe.s ?? 0),
    i_days: toNum(safe.i_days ?? safe.I ?? safe.i ?? 0),
    a_days: toNum(safe.a_days ?? safe.A ?? safe.a ?? 0),
    t_days: toNum(safe.t_days ?? safe.T ?? safe.t ?? 0),
    pa_days: toNum(safe.pa_days ?? safe.PA ?? safe.pa ?? 0),
    ct_days: toNum(safe.ct_days ?? safe.CT ?? safe.ct ?? 0),
    pc_days: toNum(safe.pc_days ?? safe.PC ?? safe.pc ?? 0),
    l_days: toNum(safe.l_days ?? safe.L ?? safe.l ?? 0),
    ds_days: toNum(safe.ds_days ?? safe.DS ?? safe.ds ?? 0),
    keterangan: String(safe.keterangan ?? safe.KETERANGAN ?? '').trim(),
    source: String(safe.source || fallbackMeta.source || 'hrms_getAbsensi').trim(),
    synced_at: safe.synced_at || new Date().toISOString()
  };
}

export function normalizeMonthlyRecapList(rows = [], fallbackMeta = {}) {
  const map = new Map();
  for (const r of (Array.isArray(rows) ? rows : [])) {
    const item = normalizeMonthlyRecapRow(r, fallbackMeta);
    if (!item.norm_nik || !item.month || !item.year) continue;
    const key = `${item.year}|${String(item.month).padStart(2, '0')}|${item.norm_nik}`;
    map.set(key, item);
  }
  return [...map.values()].sort((a, b) =>
    a.year - b.year || a.month - b.month || String(a.employee_name || '').localeCompare(String(b.employee_name || ''), 'id')
  );
}

export function clampAspectScore(aspectKey = '', val) {
  const spec = PA_ASPECTS.find(a => a.key === aspectKey);
  if (!spec) return null;
  if (val === null || val === undefined || val === '') return null;
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return null;
  return Math.max(spec.min, Math.min(spec.max, n));
}

export function suggestPaStepFromScore(totalScore = 0) {
  const n = Number(totalScore);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n >= 92) return '+3';
  if (n >= 84) return '+2';
  if (n >= 75) return '+1';
  if (n >= 65) return '0';
  return '-1';
}

export function calculateDisciplineScore(att1Yr = {}, { monthsWithData = 12, warnings = {} } = {}) {
  const t = Math.max(0, Number(att1Yr?.terlambat || 0));
  const a = Math.max(0, Number(att1Yr?.mangkir || 0));
  const pg = Math.max(0, Number(att1Yr?.p_gaji || 0));
  const pc = Math.max(0, Number(att1Yr?.p_cuti || 0));
  const pa = Math.max(0, Number(att1Yr?.pulang_awal || 0));

  const w = warnings && typeof warnings === 'object' ? warnings : {};
  const spPenalty = (Number(w.sp3 || 0) > 0 ? 10 : 0)
    + (Number(w.sp2 || 0) > 0 ? 7 : 0)
    + (Number(w.sp1 || 0) > 0 ? 4 : 0)
    + (Number(w.tgrn_tertulis || 0) > 0 ? 2 : 0);

  // Aligns directly with Master Form PA Aspect 6 rubric:
  // Baik (17-20): <=1x T/bulan (~<=12/yr), 0 izin tidak bekerja, <=1x PA/DS/bulan
  // Cukup (9-12): <=3x T/bulan (~<=36/yr), <=2x izin/bulan, <=2x PA/DS/bulan
  // Kurang (1-4): >=5x T/bulan or >=3x izin/bulan or >=3x PA/DS/bulan
  const normMonths = Math.max(1, Math.min(12, Number(monthsWithData || 12)));
  const scale = 12 / normMonths;
  const eqT = t * scale;
  const eqIzin = (a * 2 + pg + pc * 0.5) * scale;
  const eqPa = pa * scale;

  let score = 20;
  // Keterlambatan penalty
  if (eqT > 0) {
    if (eqT <= 6) score -= eqT * 0.25;
    else if (eqT <= 12) score -= 1.5 + (eqT - 6) * 0.35;
    else if (eqT <= 36) score -= 3.6 + (eqT - 12) * 0.28;
    else score -= 10.3 + (eqT - 36) * 0.2;
  }
  // Izin tidak bekerja / Mangkir / Potong Gaji
  if (eqIzin > 0) {
    score -= Math.min(12, eqIzin * 0.65);
  }
  // Pulang awal / datang siang
  if (eqPa > 0) {
    if (eqPa <= 12) score -= eqPa * 0.2;
    else if (eqPa <= 24) score -= 2.4 + (eqPa - 12) * 0.35;
    else score -= 6.6 + (eqPa - 24) * 0.35;
  }
  score -= spPenalty;
  return Math.max(1, Math.min(20, Math.round(score)));
}

export function indexMonthlyRecapsByNik(monthlyRecaps = [], year = 2026) {
  const numYear = Number(year) || 2026;
  const byNik = new Map();
  const byName = new Map();
  for (const row of (Array.isArray(monthlyRecaps) ? monthlyRecaps : [])) {
    if (!row || Number(row.year) !== numYear) continue;
    const rowNik = compactNik(row.norm_nik || row.employee_no || '');
    if (rowNik) {
      let arr = byNik.get(rowNik);
      if (!arr) {
        arr = [];
        byNik.set(rowNik, arr);
      }
      arr.push(row);
    } else {
      const rowName = normKey(row.employee_name || '');
      if (rowName) {
        let arr = byName.get(rowName);
        if (!arr) {
          arr = [];
          byName.set(rowName, arr);
        }
        arr.push(row);
      }
    }
  }
  return { year: numYear, byNik, byName };
}

export function aggregateOneYearAttendanceForEmployee(arg1 = {}, arg2 = null) {
  const opts = (arg2 && typeof arg2 === 'object')
    ? { ...arg2, employee: arg1 }
    : (arg1 && typeof arg1 === 'object' ? arg1 : {});
  const {
    employee = {},
    year = 2026,
    monthlyRecaps = [],
    recapsIndex = null,
    decemberSummaryRow = null,
    rawEvents = [],
    staffReviews = [],
    calendarDays = [],
    conditionalHolidays = [],
    opsSettings = null
  } = opts;
  const nik = compactNik(employee?.employee_no || '');
  const nameKey = normKey(employee?.full_name || employee?.employee_name || '');
  const numYear = Number(year) || 2026;

  const totals = {
    terlambat: 0,
    mangkir: 0,
    sdr: 0,
    p_gaji: 0,
    p_cuti: 0,
    pulang_awal: 0,
    cuti: 0,
    present_days: 0,
    off_days: 0,
    months_covered: []
  };

  const monthMap = new Map();
  if (recapsIndex && Number(recapsIndex.year) === numYear && recapsIndex.byNik instanceof Map) {
    const matchedRows = (nik ? recapsIndex.byNik.get(nik) : null)
      || (nameKey && recapsIndex.byName instanceof Map ? recapsIndex.byName.get(nameKey) : null)
      || [];
    for (let i = 0; i < matchedRows.length; i++) {
      const row = matchedRows[i];
      const m = Number(row.month || 0);
      if (m >= 1 && m <= 11) monthMap.set(m, row);
    }
  } else {
    for (const row of (Array.isArray(monthlyRecaps) ? monthlyRecaps : [])) {
      if (Number(row?.year) !== numYear) continue;
      const rowNik = compactNik(row?.norm_nik || row?.employee_no || '');
      const rowName = normKey(row?.employee_name || '');
      const match = (nik && rowNik && rowNik === nik) || (!rowNik && nameKey && rowName === nameKey);
      if (!match) continue;
      const m = Number(row.month || 0);
      if (m >= 1 && m <= 11) {
        monthMap.set(m, row);
      }
    }
  }

  for (let m = 1; m <= 11; m++) {
    const rec = monthMap.get(m);
    if (!rec) continue;
    totals.months_covered.push(m);
    totals.terlambat += Number(rec.t_days || 0);
    totals.mangkir += Number(rec.a_days || 0);
    totals.sdr += Number(rec.s_days || 0);
    totals.p_gaji += Number(rec.i_days || 0);
    totals.p_cuti += Number(rec.pc_days || 0);
    totals.pulang_awal += Number(rec.pa_days || 0) + Number(rec.ds_days || 0);
    totals.cuti += Number(rec.ct_days || 0);
    totals.present_days += Number(rec.h_days || 0);
    totals.off_days += Number(rec.l_days || 0);
  }

  // Merge December Workspace daily attendance if summaryRow wasn't precomputed (Periode Des YYYY: 6 Des YYYY - 5 Jan YYYY+1)
  let decRow = decemberSummaryRow;
  if (!decRow && ((Array.isArray(rawEvents) && rawEvents.length) || (Array.isArray(staffReviews) && staffReviews.length))) {
    const decWin = getStaffPayrollPeriodWindow(`${numYear}-12`, opsSettings || undefined);
    const report = processStaffAttendancePeriod({
      periodKey: `${numYear}-12`,
      employees: [employee],
      rawEvents,
      existingReviews: staffReviews,
      calendarDays,
      holidaySchedules: conditionalHolidays,
      ...(opsSettings ? { settings: opsSettings } : {}),
      dateRange: { startDate: decWin.startDate, endDate: decWin.endDate }
    });
    decRow = report?.summaries?.[0] || null;
  }

  if (decRow && decRow.counts) {
    const c = decRow.counts;
    const hasDec = Object.values(c).some(v => Number(v || 0) > 0);
    if (hasDec) totals.months_covered.push(12);
    totals.terlambat += Number(c.T || 0);
    totals.mangkir += Number(c.A || 0);
    totals.sdr += Number(c.S || 0);
    totals.p_gaji += Number(c.I || 0);
    totals.p_cuti += Number(c.PC || 0);
    totals.pulang_awal += Number(c.PA || 0) + Number(c.DS || 0);
    totals.cuti += Number(c.CT || 0);
    totals.present_days += Number(c.H || 0);
    totals.off_days += Number(c.L || 0);
  }

  for (const k of ['terlambat', 'mangkir', 'sdr', 'p_gaji', 'p_cuti', 'pulang_awal', 'cuti', 'present_days', 'off_days']) {
    totals[k] = Math.round((Number(totals[k]) || 0) * 100) / 100;
  }

  return totals;
}

export function buildPaRecordSummary(record = {}, employee = {}, oneYearAttendance = null, evaluatorMappings = null) {
  const scores = record?.scores && typeof record.scores === 'object' ? record.scores : {};
  const a1 = clampAspectScore('aspect_1', record?.aspect_1 ?? scores.aspect_1);
  const a2 = clampAspectScore('aspect_2', record?.aspect_2 ?? scores.aspect_2);
  const a3 = clampAspectScore('aspect_3', record?.aspect_3 ?? scores.aspect_3);
  const a4 = clampAspectScore('aspect_4', record?.aspect_4 ?? scores.aspect_4);
  const a5 = clampAspectScore('aspect_5', record?.aspect_5 ?? scores.aspect_5);

  const att = {
    terlambat: Number(record?.attendance_1yr?.terlambat ?? oneYearAttendance?.terlambat ?? 0),
    mangkir: Number(record?.attendance_1yr?.mangkir ?? oneYearAttendance?.mangkir ?? 0),
    sdr: Number(record?.attendance_1yr?.sdr ?? oneYearAttendance?.sdr ?? 0),
    p_gaji: Number(record?.attendance_1yr?.p_gaji ?? oneYearAttendance?.p_gaji ?? 0),
    p_cuti: Number(record?.attendance_1yr?.p_cuti ?? oneYearAttendance?.p_cuti ?? 0),
    pulang_awal: Number(record?.attendance_1yr?.pulang_awal ?? oneYearAttendance?.pulang_awal ?? 0),
    cuti: Number(record?.attendance_1yr?.cuti ?? oneYearAttendance?.cuti ?? 0)
  };
  const warnings = {
    tgrn_tertulis: Number(record?.warnings?.tgrn_tertulis || 0),
    sp1: Number(record?.warnings?.sp1 || 0),
    sp2: Number(record?.warnings?.sp2 || 0),
    sp3: Number(record?.warnings?.sp3 || 0)
  };

  const monthsCount = Array.isArray(oneYearAttendance?.months_covered)
    ? Math.max(1, oneYearAttendance.months_covered.length)
    : 12;
  const autoA6 = calculateDisciplineScore(att, { monthsWithData: monthsCount, warnings });
  const a6 = clampAspectScore('aspect_6', record?.aspect_6 ?? scores.aspect_6) ?? autoA6;

  const userSubtotal = (a1 || 0) + (a2 || 0) + (a3 || 0) + (a4 || 0) + (a5 || 0);
  const userComplete = [a1, a2, a3, a4, a5].every(v => v !== null);
  const hasAnyScore = [a1, a2, a3, a4, a5].some(v => v !== null);
  const totalScore = userComplete
    ? (userSubtotal + a6)
    : (hasAnyScore ? (userSubtotal + a6) : (record?.total_score !== null && record?.total_score !== undefined ? Number(record.total_score) : null));
  const autoStep = totalScore !== null ? suggestPaStepFromScore(totalScore) : '';
  const stepPlus = String(record?.step_plus ?? autoStep).trim() || autoStep;

  const mappedEvaluators = resolveEvaluatorNamesForEmployee(
    {
      employee_no: record?.norm_nik || record?.employee_no || employee?.employee_no || '',
      department: record?.department || employee?.department || ''
    },
    evaluatorMappings
  );
  const rawP1 = String(record?.penilai_1 ?? record?.evaluator_name ?? '').trim();
  const rawP2 = String(record?.penilai_2 ?? '').trim();
  const rawHrd = String(record?.hrd_reviewer ?? '').trim();

  return {
    appraisal_year: Number(record?.appraisal_year || 2026),
    employee_id: record?.employee_id || employee?.id || null,
    employee_no: String(record?.employee_no || employee?.employee_no || '').trim(),
    norm_nik: compactNik(record?.norm_nik || record?.employee_no || employee?.employee_no || ''),
    employee_name: String(record?.employee_name || employee?.full_name || '').trim(),
    department: String(record?.department || employee?.department || '').trim(),
    position: String(record?.position || employee?.position || '').trim(),
    company_entity: normalizeCompanyEntity(record?.company_entity || employee?.company_entity || 'MITRA'),
    aspect_1: a1,
    aspect_2: a2,
    aspect_3: a3,
    aspect_4: a4,
    aspect_5: a5,
    aspect_6: a6,
    auto_aspect_6: autoA6,
    user_subtotal: userSubtotal,
    user_complete: userComplete,
    total_score: totalScore,
    step_plus: stepPlus,
    attendance_1yr: att,
    warnings,
    prev_year_label: String(record?.prev_year_label || '2025').trim(),
    prev_year_score: String(record?.prev_year_score || '').trim(),
    prev_year_step: String(record?.prev_year_step || '').trim(),
    penilai_1: toProperCaseName(rawP1) || mappedEvaluators.penilai_1 || '',
    penilai_2: toProperCaseName(rawP2) || mappedEvaluators.penilai_2 || '',
    hrd_reviewer: toProperCaseName(rawHrd) || PA_DEFAULT_HRD_REVIEWER,
    status: String(record?.status || 'draft').trim(),
    evaluator_notes: String(record?.evaluator_notes || '').trim(),
    hr_notes: String(record?.hr_notes || '').trim(),
    submitted_at: record?.submitted_at || null,
    finalized_at: record?.finalized_at || null,
    updated_at: record?.updated_at || null
  };
}

export function filterEmployeesForPaScope(employees = [], paScope = { allDepartments: false, departments: [], employeeNiks: [] }) {
  const list = (Array.isArray(employees) ? employees : []).filter(e =>
    e && isEmployeeActive(e) && !/ADMIN/i.test(String(e.employee_no || ''))
  );
  if (paScope?.allDepartments) return list;
  const allowedDepts = new Set(
    (Array.isArray(paScope?.departments) ? paScope.departments : [])
      .map(d => String(d || '').trim().replace(/\s+/g, ' ').toUpperCase())
      .filter(Boolean)
  );
  const allowedNiks = new Set(
    (Array.isArray(paScope?.employeeNiks) ? paScope.employeeNiks : [])
      .map(n => compactNik(n))
      .filter(Boolean)
  );
  if (allowedDepts.has('*')) return list;
  if (!allowedDepts.size && !allowedNiks.size) return [];
  return list.filter(emp => {
    const dept = String(emp.department || '').trim().replace(/\s+/g, ' ').toUpperCase();
    const empNik = compactNik(emp.employee_no || '');
    return (Boolean(dept) && allowedDepts.has(dept)) || (Boolean(empNik) && allowedNiks.has(empNik));
  });
}

export function normalizePaUserScopeKey(account = {}) {
  const candidates = [
    account?.employee_nik,
    account?.employeeNik,
    account?.username,
    account?.userId,
    account?.id
  ];
  for (const raw of candidates) {
    const norm = normalizeLoginIdentifier(raw || '');
    if (norm) return norm;
  }
  return '';
}
