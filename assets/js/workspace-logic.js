// Pure business logic helpers for HR&GA Workspace (unit-tested via node:test)
import { computeDisc } from './disc-engine.js?v=20261124-hrga-workspace-22';
import { toProperCase } from './hris-renderer.js?v=20261124-hrga-workspace-22';
import { recalculateLeadScore } from './vacancy-logic.js?v=20261124-hrga-workspace-22';

const DISC_RESULT_CACHE = new WeakMap();

export function getMemoizedDiscResult(disc, computeFn = computeDisc) {
  if (!disc || !Array.isArray(disc.answers) || disc.answers.length !== 24) return null;
  const cached = DISC_RESULT_CACHE.get(disc);
  if (cached && cached.answersRef === disc.answers) {
    return cached.result;
  }
  let result = null;
  try {
    result = computeFn(disc.answers);
  } catch {
    result = null;
  }
  DISC_RESULT_CACHE.set(disc, { answersRef: disc.answers, result });
  return result;
}

export const PIN_REVEAL_PASSWORD = '8karakterH!';

export function normalizeCompanyEntity(value = '') {
  const upper = String(value ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
  if (!upper) return 'MITRA';
  if (upper.includes('REHOLZ') || upper.includes('RADIN') || upper === 'RML') return 'REHOLZ';
  return 'MITRA';
}

export function isReholzCompanyEntity(value = '') {
  const upper = String(value ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
  return upper.includes('REHOLZ') || upper.includes('RADIN') || upper === 'RML';
}

export function formatCompanyEntityName(value = '') {
  return normalizeCompanyEntity(value) === 'REHOLZ'
    ? 'PT Radin Mitra Lestari'
    : 'PT. Mitra Binamandiri Makmur';
}

export function resolveCompanyMasterIdFromEntity(value = '') {
  return normalizeCompanyEntity(value) === 'REHOLZ' ? 'comp-rml' : 'comp-mbm';
}

export function normalizeHomeBase(value = '') {
  const upper = String(value ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
  if (!upper) return 'PASURUAN';
  if (upper === 'SBY' || upper.includes('SURABAYA')) return 'SURABAYA';
  if (upper === 'JKT' || upper.includes('JAKARTA')) return 'JAKARTA';
  if (upper.includes('KILN')) return 'KILN DRY';
  if (upper.includes('PASURUAN')) return 'PASURUAN';
  return upper;
}

export const EMPLOYEE_TABLE_HEADERS = [
  'Nama',
  'Nik',
  'Departement',
  'Tgl Masuk',
  'Jabatan',
  'Mulai Kontrak',
  'Kontrak Berakhir',
  'Alamat',
  'Nik2',
  'Tempat Lahir',
  'Tanggal Lahir',
  'No. Telp',
  'Status',
  'Pendidikan',
  'Jenis Kelamin',
  'Agama',
  'Home Base',
  'Perusahaan'
];

export const EMPLOYEE_UI_HEADERS = [
  'Name',
  'Employee NIK',
  'Department',
  'Join Date',
  'Position',
  'Contract Start',
  'Contract End',
  'Address',
  'ID Card NIK',
  'Birth Place',
  'Birth Date',
  'Phone No.',
  'Status',
  'Education',
  'Gender',
  'Religion',
  'Home Base',
  'Company'
];

export const INVITE_SOURCES = [
  'Jobstreet',
  'Glints',
  'LinkedIn',
  'Pintarnya',
  'Threads',
  'Instagram',
  'Facebook',
  'WhatsApp Channel',
  'Other',
  'Walk In'
];

export const INVITE_STATUSES = [
  'Responded',
  'No Response'
];

export const INTERVIEW_STAGES = [
  'HR 1',
  'HR 2',
  'User 1',
  'User 2',
  'Final Interview'
];

export const INTERVIEW_STAGE_LABELS = {
  'HR 1': 'HR Interview 1',
  'HR 2': 'HR Interview 2',
  'User 1': 'User Interview 1',
  'User 2': 'User Interview 2',
  'Final Interview': 'Final Interview'
};

export const INTERVIEW_DECISIONS = [
  'Recommended',
  'Considered',
  'Not Recommended'
];

export const FINAL_INTERVIEW_DECISIONS = [
  'Accepted',
  'Rejected',
  'Holded',
  'Sent to OS'
];

export const FINAL_REJECTION_REASONS = [
  'Technical',
  'Salary',
  'Other'
];

export const CONTRACT_DURATION_OPTIONS = [
  { months: 3, label: '3 Months' },
  { months: 4, label: '4 Months' },
  { months: 5, label: '5 Months' },
  { months: 6, label: '6 Months' },
  { months: 7, label: '7 Months' },
  { months: 8, label: '8 Months' },
  { months: 9, label: '9 Months' },
  { months: 10, label: '10 Months' },
  { months: 11, label: '11 Months' },
  { months: 12, label: '1 Year (12 Months)' }
];

export const DEFAULT_INTERVIEW_PICS = {
  'HR 1': { name: 'Samsul Hariyadi' },
  'HR 2': { name: 'Diana Anita Sari' },
  'Final Interview': { name: 'Samsul Hariyadi' }
};

export const LEAD_RECOMMENDATION_OPTIONS = [
  'Pending',
  'Recommended',
  'Not Recommended'
];

const EN_MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export function normalizeInterviewDecision(value = '') {
  const raw = String(value ?? '').trim();
  const key = raw.toLowerCase();
  if (!key) return '';
  if (key === 'direkomendasikan' || key === 'recommended') return 'Recommended';
  if (key === 'dipertimbangkan' || key === 'considered') return 'Considered';
  if (key === 'tidak direkomendasikan' || key === 'not recommended') return 'Not Recommended';
  if (key === 'diterima' || key === 'accepted') return 'Accepted';
  if (key === 'ditolak' || key === 'rejected') return 'Rejected';
  if (key === 'hold' || key === 'holded' || key === 'ditunda') return 'Holded';
  if (key === 'kirim ke os' || key === 'sent to os') return 'Sent to OS';
  return raw;
}

export function normalizeLeadRecommendation(value = '') {
  const raw = String(value ?? '').trim();
  const key = raw.toLowerCase();
  if (!key || key === 'belum ditentukan' || key === 'pending') return 'Pending';
  if (key === 'direkomendasikan' || key === 'recommended') return 'Recommended';
  if (key === 'tidak direkomendasikan' || key === 'not recommended') return 'Not Recommended';
  return raw;
}

export function resolveLeadEffectiveRecommendation(lead = {}, { vacancies = [], scoringConfig = null, scoring = null } = {}) {
  const safeLead = lead && typeof lead === 'object' ? lead : {};
  const manualRec = normalizeLeadRecommendation(safeLead.recommendation);
  const liveScoring = scoring && typeof scoring === 'object'
    ? scoring
    : (Array.isArray(vacancies) && vacancies.length
      ? recalculateLeadScore(safeLead, vacancies, scoringConfig)
      : (safeLead.experience_details && typeof safeLead.experience_details === 'object' && safeLead.experience_details._scoring && typeof safeLead.experience_details._scoring === 'object'
        ? safeLead.experience_details._scoring
        : null));
  if (liveScoring && typeof liveScoring === 'object' && liveScoring.totalScore !== undefined) {
    if (!liveScoring.recommended) return 'Not Recommended';
    return manualRec === 'Not Recommended' ? 'Not Recommended' : 'Recommended';
  }
  return manualRec;
}

export function normalizeLoginIdentifier(value = '') {
  return String(value ?? '').trim().toLowerCase().replace(/\s+/g, '');
}

export function normalizeDisplayNik(value = '') {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
}

export function validateLoginIdentifier(value = '') {
  const raw = String(value ?? '').trim();
  if (raw.length < 3 || raw.length > 40) return false;
  return /^[A-Za-z0-9][A-Za-z0-9 ._-]{2,39}$/.test(raw);
}

export function validatePin(value = '') {
  return /^\d{4,12}$/.test(String(value ?? '').trim());
}

export function verifyPinRevealPassword(input = '') {
  return String(input ?? '') === PIN_REVEAL_PASSWORD;
}

export function maskPin(pin = '') {
  const len = Math.max(4, Math.min(12, String(pin || '').length || 4));
  return '•'.repeat(len);
}

export function isRootAdminAccount(profile = {}) {
  const {
    username = '',
    employeeNik = '',
    displayName = '',
    isRootAdmin = false,
    is_root_admin = false
  } = profile || {};
  if (isRootAdmin || is_root_admin) return true;
  const normUser = normalizeLoginIdentifier(username);
  const normNik = normalizeLoginIdentifier(employeeNik);
  const normDisplay = String(displayName ?? '').trim().toLowerCase();
  return normUser === 'admin' || normNik === 'admin' || normDisplay === 'administrator';
}

export function buildEmployeeUserOptionLabel(emp = {}) {
  const nik = String(emp.employee_no || '').trim();
  const name = String(emp.full_name || '').trim();
  const roleMeta = String(emp.position || emp.department || '').trim();
  const base = nik && name ? `${nik} — ${name}` : name || nik || 'Employee';
  return roleMeta ? `${base} (${roleMeta})` : base;
}

const EXTERNAL_MONTH_MAP = {
  jan: 1, januari: 1, january: 1,
  feb: 2, peb: 2, februari: 2, february: 2, pebruari: 2,
  mar: 3, mart: 3, maret: 3, march: 3,
  apr: 4, april: 4,
  mei: 5, may: 5,
  jun: 6, juni: 6, june: 6,
  jul: 7, juli: 7, july: 7,
  agu: 8, agt: 8, agustus: 8, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  okt: 10, oktober: 10, oct: 10, october: 10,
  nov: 11, nop: 11, november: 11, nopember: 11,
  des: 12, desember: 12, dec: 12, december: 12
};

function buildValidatedIsoDate(year, month, day) {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  if (y < 1900 || y > 2199 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const utc = new Date(Date.UTC(y, m - 1, d));
  if (utc.getUTCFullYear() !== y || utc.getUTCMonth() !== m - 1 || utc.getUTCDate() !== d) {
    return null;
  }
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function parseExternalDateToIso(raw, { allowExcelSerial = true } = {}) {
  if (raw === null || raw === undefined || raw === '') return null;
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return null;
    return buildValidatedIsoDate(raw.getUTCFullYear(), raw.getUTCMonth() + 1, raw.getUTCDate());
  }
  if (typeof raw === 'number') {
    if (!allowExcelSerial || !Number.isFinite(raw) || raw < 1000 || raw >= 100000) return null;
    const utcMs = Date.UTC(1899, 11, 30) + Math.floor(raw + 1e-6) * 86400000;
    const dt = new Date(utcMs);
    return buildValidatedIsoDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }

  let str = String(raw).trim();
  if (!str || str === '-' || str === '—' || /^#(REF|VALUE|NAME|DIV|N\/A)/i.test(str)) return null;
  const lower = str.toLowerCase();
  if (lower === 'null' || lower === 'undefined' || lower === 'nan') return null;

  // Excel serial passed as 5-digit text (e.g. "46098" or "46098.5")
  if (allowExcelSerial && /^\d{5}(?:\.\d+)?$/.test(str)) {
    const n = Number(str);
    if (Number.isFinite(n) && n >= 1000 && n < 100000) {
      const utcMs = Date.UTC(1899, 11, 30) + Math.floor(n + 1e-6) * 86400000;
      const dt = new Date(utcMs);
      return buildValidatedIsoDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
    }
  }

  // Strip optional leading weekday (e.g. "Senin, 08 Des 2026" or "Tue Mar 17 2026 ...")
  str = str.replace(
    /^(?:senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)[,\s]+/i,
    ''
  ).trim();

  // ISO / YMD with '-', '/' or '.' and optional time
  const ymdMatch = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|T|\s|,)/);
  if (ymdMatch) {
    return buildValidatedIsoDate(ymdMatch[1], ymdMatch[2], ymdMatch[3]);
  }

  // Compact YYYYMMDD
  const compactYmd = str.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compactYmd) {
    return buildValidatedIsoDate(compactYmd[1], compactYmd[2], compactYmd[3]);
  }

  // Numeric DMY or MDY (e.g. 08-12-2026, 08/12/2026, 08.12.2026, 08/12/26, 12/25/2026, 3/17/2026 08:30 AM)
  const numMatch = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*(AM|PM))?)?$/i);
  if (numMatch) {
    const p1 = Number(numMatch[1]);
    const p2 = Number(numMatch[2]);
    let year = Number(numMatch[3]);
    if (numMatch[3].length === 2) year += year >= 70 ? 1900 : 2000;
    const hasAmPm = Boolean(numMatch[4]);
    let day = p1;
    let month = p2;
    if (hasAmPm) {
      if (p1 <= 12 && p2 <= 31) {
        month = p1;
        day = p2;
      }
    } else if (p2 > 12 && p1 <= 12) {
      month = p1;
      day = p2;
    }
    return buildValidatedIsoDate(year, month, day);
  }

  // Day Month Year with text month (Indonesian / English short or full)
  const dmyNamed = str.match(/^(\d{1,2})[\s\-./,]+([a-zA-Z]+)[\s\-./,]+(\d{2,4})(?:\s|,|$)/);
  if (dmyNamed) {
    const month = EXTERNAL_MONTH_MAP[dmyNamed[2].toLowerCase()];
    if (month) {
      let year = Number(dmyNamed[3]);
      if (dmyNamed[3].length === 2) year += year >= 70 ? 1900 : 2000;
      return buildValidatedIsoDate(year, month, dmyNamed[1]);
    }
  }

  // Month Day Year (e.g. "Mar 17, 2026" or JS Date string "Mar 17 2026 00:00:00 GMT+0700")
  const mdyNamed = str.match(/^([a-zA-Z]+)[\s\-./]+(\d{1,2})[\s,]+(\d{2,4})(?:\s|,|$)/);
  if (mdyNamed) {
    const month = EXTERNAL_MONTH_MAP[mdyNamed[1].toLowerCase()];
    if (month) {
      let year = Number(mdyNamed[3]);
      if (mdyNamed[3].length === 2) year += year >= 70 ? 1900 : 2000;
      return buildValidatedIsoDate(year, month, mdyNamed[2]);
    }
  }

  return null;
}

export function formatEnglishDateLong(isoDate = '') {
  const iso = parseExternalDateToIso(isoDate, { allowExcelSerial: false });
  if (!iso) return '';
  const [, yearStr, monthStr, dayStr] = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/) || [];
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (month < 1 || month > 12 || day < 1 || day > 31) return '';
  return `${day} ${EN_MONTHS_LONG[month - 1]} ${yearStr}`;
}

export function formatIndonesianDateLong(isoDate = '') {
  return formatEnglishDateLong(isoDate);
}

export function formatDmyDash(value = '', fallback = '-') {
  const raw = String(value ?? '').trim();
  if (!raw || raw === '-' || raw === '—') return fallback;
  const iso = parseExternalDateToIso(value, { allowExcelSerial: true });
  if (!iso) return raw;
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return raw;
  return `${match[3]}-${match[2]}-${match[1]}`;
}

export function calculateContractDates(startDateIso = '', durationMonths = 12) {
  const match = String(startDateIso ?? '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const months = Number(durationMonths);
  if (!match || !Number.isInteger(months) || months < 3 || months > 12) {
    return null;
  }
  const startYear = Number(match[1]);
  const startMonth = Number(match[2]) - 1;
  const startDay = Number(match[3]);
  const startUtc = new Date(Date.UTC(startYear, startMonth, startDay));
  if (
    startUtc.getUTCFullYear() !== startYear ||
    startUtc.getUTCMonth() !== startMonth ||
    startUtc.getUTCDate() !== startDay
  ) {
    return null;
  }

  // Add N calendar months while clamping day-of-month, then subtract 1 day.
  // Example: 2026-03-17 + 12 months - 1 day = 2027-03-16.
  const targetMonthIndex = startMonth + months;
  const targetYear = startYear + Math.floor(targetMonthIndex / 12);
  const targetMonth = targetMonthIndex % 12;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(startDay, lastDayOfTargetMonth);
  const endUtc = new Date(Date.UTC(targetYear, targetMonth, clampedDay));
  endUtc.setUTCDate(endUtc.getUTCDate() - 1);

  const endIso = `${endUtc.getUTCFullYear()}-${String(endUtc.getUTCMonth() + 1).padStart(2, '0')}-${String(endUtc.getUTCDate()).padStart(2, '0')}`;
  const startLabel = formatEnglishDateLong(startDateIso);
  const endLabel = formatEnglishDateLong(endIso);
  return {
    startIso: startDateIso,
    endIso,
    months,
    displayRange: `${startLabel} - ${endLabel}`
  };
}

export function normalizeNikKey(value = '') {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length >= 8) return digits;
  const trimmed = String(value ?? '').trim().toLowerCase();
  return trimmed.length >= 6 ? trimmed : '';
}

export function extractDirectDisc(applicant) {
  if (!applicant) return null;
  return (Array.isArray(applicant.disc_submissions)
    ? applicant.disc_submissions[0]
    : applicant.disc_submissions) || null;
}

export function buildWorkspaceIndexes({
  applicants = [],
  employees = [],
  interviews = [],
  invitedCandidates = [],
  stage1Leads = []
} = {}) {
  const applicantById = new Map();
  const applicantOrder = new Map();
  const applicantsByNik = new Map();
  const applicantsByDuplicatedFrom = new Map();
  const applicantsByPhone = new Map();
  const applicantsByName = new Map();

  const pushMap = (map, key, val) => {
    if (!key) return;
    let bucket = map.get(key);
    if (!bucket) {
      bucket = [];
      map.set(key, bucket);
    }
    bucket.push(val);
  };

  (applicants || []).forEach((app, idx) => {
    if (!app) return;
    applicantOrder.set(app, idx);
    if (app.id) applicantById.set(app.id, app);
    const nikKey = normalizeNikKey(app.nik || app.application_data?.nik);
    if (nikKey) pushMap(applicantsByNik, nikKey, app);
    if (app.duplicated_from) pushMap(applicantsByDuplicatedFrom, app.duplicated_from, app);
    if (app.stage !== 'stage1_pending') {
      const phoneKey = normalizePhoneDigits(app.application_data?.telepon);
      if (phoneKey) pushMap(applicantsByPhone, phoneKey, app);
      const nameKey = normalizePersonName(app.full_name || app.application_data?.nama);
      if (nameKey) pushMap(applicantsByName, nameKey, app);
    }
  });

  const employeeByApplicantId = new Map();
  const employeeByNik = new Map();
  (employees || []).forEach(emp => {
    if (!emp) return;
    if (emp.applicant_id && !employeeByApplicantId.has(emp.applicant_id)) {
      employeeByApplicantId.set(emp.applicant_id, emp);
    }
    const ktpNik = normalizeNikKey(emp.ktp_nik || emp.applicant?.nik);
    if (ktpNik && !employeeByNik.has(ktpNik)) {
      employeeByNik.set(ktpNik, emp);
    }
  });

  const interviewsByApplicantId = new Map();
  const interviewsByStage1Id = new Map();
  const interviewsByNik = new Map();
  (interviews || []).forEach(row => {
    if (!row) return;
    if (row.applicant_id) pushMap(interviewsByApplicantId, row.applicant_id, row);
    if (row.stage1_id) pushMap(interviewsByStage1Id, row.stage1_id, row);
    const nikKey = normalizeNikKey(row.candidate_nik);
    if (nikKey) pushMap(interviewsByNik, nikKey, row);
  });

  const inviteByApplicantId = new Map();
  const inviteByStage1Id = new Map();
  (invitedCandidates || []).forEach(inv => {
    if (!inv) return;
    if (inv.linked_applicant_id && !inviteByApplicantId.has(inv.linked_applicant_id)) {
      inviteByApplicantId.set(inv.linked_applicant_id, inv);
    }
    if (inv.linked_stage1_id && !inviteByStage1Id.has(inv.linked_stage1_id)) {
      inviteByStage1Id.set(inv.linked_stage1_id, inv);
    }
  });

  const stage1ById = new Map();
  (stage1Leads || []).forEach(lead => {
    if (lead?.id) stage1ById.set(lead.id, lead);
  });

  return {
    applicantById,
    applicantOrder,
    applicantsByNik,
    applicantsByDuplicatedFrom,
    applicantsByPhone,
    applicantsByName,
    employeeByApplicantId,
    employeeByNik,
    interviewsByApplicantId,
    interviewsByStage1Id,
    interviewsByNik,
    inviteByApplicantId,
    inviteByStage1Id,
    stage1ById
  };
}

export function collectSiblingApplicants(applicant, applicants = [], indexes = null) {
  if (!applicant) return [];
  const targetNik = normalizeNikKey(applicant.nik || applicant.application_data?.nik);
  const directLinks = new Set([applicant.id, applicant.duplicated_from].filter(Boolean));
  const seen = new Set();
  const result = [];
  const pushUnique = item => {
    if (!item || (item.id && seen.has(item.id))) return;
    if (item.id) seen.add(item.id);
    result.push(item);
  };
  pushUnique(applicant);

  if (indexes) {
    if (targetNik) {
      for (const cand of (indexes.applicantsByNik.get(targetNik) || [])) {
        if (cand.id !== applicant.id) pushUnique(cand);
      }
    }
    if (applicant.duplicated_from) {
      const parent = indexes.applicantById.get(applicant.duplicated_from);
      if (parent && parent.id !== applicant.id) pushUnique(parent);
      for (const cand of (indexes.applicantsByDuplicatedFrom.get(applicant.duplicated_from) || [])) {
        if (cand.id !== applicant.id) pushUnique(cand);
      }
    }
    if (applicant.id) {
      for (const cand of (indexes.applicantsByDuplicatedFrom.get(applicant.id) || [])) {
        if (cand.id !== applicant.id) pushUnique(cand);
      }
    }
    return result;
  }

  for (const cand of (applicants || [])) {
    if (!cand || cand.id === applicant.id) continue;
    const candNik = normalizeNikKey(cand.nik || cand.application_data?.nik);
    const sameNik = Boolean(targetNik && candNik && candNik === targetNik);
    const linkedChain = Boolean(
      (cand.id && directLinks.has(cand.id)) ||
      (cand.duplicated_from && directLinks.has(cand.duplicated_from)) ||
      (cand.duplicated_from && applicant.id && cand.duplicated_from === applicant.id)
    );
    if (sameNik || linkedChain) {
      pushUnique(cand);
    }
  }
  return result;
}

export function resolveSharedDiscForApplicant(applicant, applicants = [], indexes = null) {
  const direct = extractDirectDisc(applicant);
  if (direct && (Array.isArray(direct.answers) ? direct.answers.length === 24 : true)) {
    return direct;
  }
  const siblings = collectSiblingApplicants(applicant, applicants, indexes);
  let fallback = direct;
  for (const sib of siblings) {
    if (sib === applicant) continue;
    const disc = extractDirectDisc(sib);
    if (!disc) continue;
    if (Array.isArray(disc.answers) && disc.answers.length === 24) {
      return disc;
    }
    if (!fallback) fallback = disc;
  }
  return fallback || null;
}

export function resolveSharedInterviewsForApplicant(applicant, applicants = [], interviews = [], indexes = null) {
  if (!applicant && !interviews?.length) return [];
  const siblings = collectSiblingApplicants(applicant, applicants, indexes);
  const siblingIds = new Set(siblings.map(s => s.id).filter(Boolean));
  if (applicant?.id) siblingIds.add(applicant.id);
  const targetNik = normalizeNikKey(applicant?.nik || applicant?.application_data?.nik);

  let matching;
  if (indexes) {
    const matchedSet = new Set();
    for (const sid of siblingIds) {
      for (const row of (indexes.interviewsByApplicantId.get(sid) || [])) {
        matchedSet.add(row);
      }
    }
    if (targetNik) {
      for (const row of (indexes.interviewsByNik.get(targetNik) || [])) {
        matchedSet.add(row);
      }
    }
    matching = [...matchedSet];
  } else {
    matching = (interviews || []).filter(row => {
      if (!row) return false;
      if (row.applicant_id && siblingIds.has(row.applicant_id)) return true;
      if (targetNik && normalizeNikKey(row.candidate_nik) === targetNik) return true;
      return false;
    });
  }

  if (!matching.length) return [];

  const direct = matching.filter(row => row.applicant_id === applicant?.id);
  const siblingOnly = matching.filter(row => row.applicant_id !== applicant?.id);

  // Per interview stage, prefer direct records on this applicant; fill missing stages from sibling NIK records.
  const directByStage = getLatestInterviewsByStage(direct);
  const siblingByStage = getLatestInterviewsByStage(siblingOnly);

  const combined = [...direct];
  for (const stage of INTERVIEW_STAGES) {
    if (!directByStage[stage] && siblingByStage[stage]) {
      combined.push(siblingByStage[stage]);
    }
  }
  return combined;
}

export function buildDuplicateCandidatePayload(applicant, newPosition, applicants = []) {
  if (!applicant || !applicant.id) {
    throw new Error('Invalid source candidate record.');
  }
  const nextPosition = String(newPosition ?? '').trim();
  const currentPosition = String(applicant.position || applicant.application_data?.posisi || '').trim();
  if (!nextPosition) {
    throw new Error('Please select a new target position for duplication.');
  }
  if (nextPosition.toLowerCase() === currentPosition.toLowerCase()) {
    throw new Error('New position must be different from the current candidate position.');
  }
  const sourceData = { ...(applicant.application_data || {}) };
  delete sourceData.ktp_foto;
  sourceData.posisi = nextPosition;
  sourceData.nama = applicant.full_name || sourceData.nama || '';
  sourceData.nik = applicant.nik || sourceData.nik || '';
  sourceData.__duplicated_from_id = applicant.id;
  sourceData.__duplicated_from_position = currentPosition;

  const resolvedDisc = resolveSharedDiscForApplicant(applicant, applicants);
  const hasDisc = Boolean(resolvedDisc?.answers);
  const rawStage = applicant.stage || 'application_submitted';
  let preservedStage = rawStage;
  if (rawStage === 'hired') {
    preservedStage = 'stage4_pending';
  } else if (hasDisc && rawStage === 'application_submitted') {
    preservedStage = 'disc_completed';
  }

  return {
    full_name: String(applicant.full_name || sourceData.nama || '').trim(),
    nik: String(applicant.nik || sourceData.nik || '').trim(),
    position: nextPosition,
    stage: preservedStage,
    application_data: sourceData,
    cv_path: applicant.cv_path || null,
    ktp_path: applicant.ktp_path || null,
    background_check_status: applicant.background_check_status || 'pending',
    disc_invited: Boolean(applicant.disc_invited || hasDisc),
    duplicated_from: applicant.id
  };
}

export function buildDuplicatedDiscPayload(sourceDisc, targetApplicantId) {
  if (!targetApplicantId || !sourceDisc || !Array.isArray(sourceDisc.answers) || sourceDisc.answers.length !== 24) {
    return null;
  }
  return {
    applicant_id: targetApplicantId,
    answers: sourceDisc.answers.map(a => ({ ...a })),
    completed_at: sourceDisc.completed_at || new Date().toISOString()
  };
}

export function buildCandidateWhatsAppHref(phone = '') {
  let digits = String(phone ?? '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith('8')) {
    digits = `62${digits}`;
  }
  return `https://wa.me/${digits}`;
}

export function buildStage1WhatsAppFinalInterviewPayload(
  lead = {},
  employees = [],
  todayIso = getLocalTodayIso(),
  linkedApplicant = null,
  existingInterview = null
) {
  const defaultPic = findDefaultInterviewer('Final Interview', employees);
  const picName = defaultPic?.name || 'Samsul Hariyadi';
  return {
    id: existingInterview?.id || null,
    source_type: linkedApplicant?.id ? 'applicant' : 'stage1',
    applicant_id: linkedApplicant?.id || existingInterview?.applicant_id || null,
    stage1_id: lead?.id || existingInterview?.stage1_id || null,
    candidate_name: String(lead?.full_name || linkedApplicant?.full_name || existingInterview?.candidate_name || '').trim(),
    candidate_nik: String(linkedApplicant?.nik || existingInterview?.candidate_nik || '').trim(),
    candidate_whatsapp: String(lead?.whatsapp || linkedApplicant?.application_data?.telepon || existingInterview?.candidate_whatsapp || '').trim(),
    applied_position: String(lead?.position || linkedApplicant?.position || existingInterview?.applied_position || '').trim(),
    interview_stage: 'Final Interview',
    interview_date: String(todayIso || getLocalTodayIso()).slice(0, 10),
    pic_employee_id: defaultPic?.employeeId || null,
    pic_nik: defaultPic?.nik || '',
    pic_name: picName,
    notes: '',
    decision: 'Sent to OS',
    rejection_reason_category: '',
    rejection_reason_detail: '',
    work_start_date: null,
    salary: null,
    salary_tier: existingInterview?.salary_tier || 'umk_or_above',
    contract_duration_months: null,
    contract_start_date: null,
    contract_end_date: null,
    official_position: '',
    official_department: '',
    assigned_nik: '',
    contract_number: ''
  };
}

export function buildDuplicatedInterviewPayloads(sourceInterviews = [], targetApplicant, createdBy = null) {
  if (!targetApplicant?.id || !Array.isArray(sourceInterviews) || !sourceInterviews.length) {
    return [];
  }
  return sourceInterviews.map(row => ({
    source_type: 'applicant',
    applicant_id: targetApplicant.id,
    stage1_id: null,
    candidate_name: targetApplicant.full_name || row.candidate_name || '',
    candidate_nik: targetApplicant.nik || row.candidate_nik || '',
    candidate_whatsapp: targetApplicant.application_data?.telepon || row.candidate_whatsapp || '',
    applied_position: targetApplicant.position || row.applied_position || '',
    interview_stage: row.interview_stage,
    interview_date: row.interview_date || (row.created_at ? String(row.created_at).slice(0, 10) : new Date().toISOString().slice(0, 10)),
    pic_employee_id: row.pic_employee_id || null,
    pic_nik: row.pic_nik || '',
    pic_name: row.pic_name || '',
    notes: row.notes || '',
    decision: normalizeInterviewDecision(row.decision),
    rejection_reason_category: row.rejection_reason_category || '',
    rejection_reason_detail: row.rejection_reason_detail || '',
    work_start_date: row.work_start_date || null,
    salary: row.salary ?? null,
    contract_duration_months: row.contract_duration_months ?? null,
    contract_start_date: row.contract_start_date || null,
    contract_end_date: row.contract_end_date || null,
    official_position: row.official_position || '',
    assigned_nik: row.assigned_nik || '',
    contract_number: row.contract_number || '',
    created_by: createdBy || row.created_by || null,
    updated_at: new Date().toISOString()
  }));
}

export function buildDuplicatedInvitePayload(sourceInvite, targetApplicant, createdBy = null) {
  if (!sourceInvite || !targetApplicant?.id) return null;
  return {
    invite_date: sourceInvite.invite_date || new Date().toISOString().slice(0, 10),
    candidate_name: targetApplicant.full_name || sourceInvite.candidate_name || '',
    applied_position: targetApplicant.position || sourceInvite.applied_position || '',
    source: sourceInvite.source || 'Other',
    status: 'Responded',
    linked_applicant_id: targetApplicant.id,
    linked_stage1_id: sourceInvite.linked_stage1_id || null,
    notes: sourceInvite.notes || '',
    created_by: createdBy || null,
    updated_at: new Date().toISOString()
  };
}

export function getLatestInterviewsByStage(interviews = []) {
  const byStage = {};
  for (const stage of INTERVIEW_STAGES) {
    byStage[stage] = null;
  }
  const sorted = [...(interviews || [])].sort((a, b) => {
    const timeA = Date.parse(a.updated_at || a.interview_date || a.created_at || '') || 0;
    const timeB = Date.parse(b.updated_at || b.interview_date || b.created_at || '') || 0;
    return timeB - timeA;
  });
  for (const row of sorted) {
    if (byStage[row.interview_stage] === null) {
      byStage[row.interview_stage] = {
        ...row,
        decision: normalizeInterviewDecision(row.decision)
      };
    }
  }
  return byStage;
}

export function deriveCandidateProgress(applicant, candidateInterviews = [], employeeRecord = null, stage1Lead = null, options = {}) {
  if (employeeRecord || applicant?.stage === 'hired') {
    return { label: 'Hired · Employee', tone: 'green', stageKey: 'hired' };
  }
  const byStage = getLatestInterviewsByStage(candidateInterviews);
  const finalInt = byStage['Final Interview'];
  if (finalInt) {
    const dec = normalizeInterviewDecision(finalInt.decision);
    if (dec === 'Accepted') return { label: 'Hired · Employee', tone: 'green', stageKey: 'hired' };
    if (dec === 'Rejected') return { label: 'Final Interview · Rejected', tone: 'gray', stageKey: 'rejected' };
    if (dec === 'Holded') return { label: 'Final Interview · Holded', tone: 'gold', stageKey: 'holded' };
    if (dec === 'Sent to OS') return { label: 'Final Interview · Sent to OS', tone: 'gold', stageKey: 'os' };
  }
  if (applicant?.stage === 'rejected') {
    return { label: 'Not Proceeding', tone: 'gray', stageKey: 'rejected' };
  }
  const activeStageOrder = ['User 2', 'User 1', 'HR 2', 'HR 1'];
  for (const stageName of activeStageOrder) {
    const item = byStage[stageName];
    if (item) {
      const dec = normalizeInterviewDecision(item.decision);
      const tone = dec === 'Recommended'
        ? 'green'
        : dec === 'Not Recommended'
          ? 'gray'
          : 'gold';
      return {
        label: `${stageName} Interview · ${dec || 'In Progress'}`,
        tone,
        stageKey: stageName
      };
    }
  }
  const sharedDisc = options?.sharedDisc || (
    options?.indexes
      ? resolveSharedDiscForApplicant(applicant, options?.applicants || [], options.indexes)
      : (Array.isArray(options?.applicants)
          ? resolveSharedDiscForApplicant(applicant, options.applicants)
          : extractDirectDisc(applicant))
  );
  const hasDisc = Boolean(sharedDisc || applicant?.stage === 'disc_completed');
  if (hasDisc) {
    return { label: 'DISC Completed', tone: 'green', stageKey: 'disc_completed' };
  }
  if (applicant?.stage === 'stage4_pending') {
    return { label: 'Interview In Progress', tone: 'gold', stageKey: 'stage4_pending' };
  }
  if (applicant?.stage === 'application_submitted') {
    return { label: 'Form Submitted', tone: 'blue', stageKey: 'application_submitted' };
  }
  if (stage1Lead) {
    const rec = resolveLeadEffectiveRecommendation(stage1Lead, {
      vacancies: options?.vacancies || [],
      scoringConfig: options?.scoringConfig || null,
      scoring: options?.scoring || null
    });
    if (rec === 'Recommended') {
      return { label: 'Pretest : Recomended', tone: 'blue', stageKey: 'stage1_pending' };
    }
    if (rec === 'Not Recommended') {
      return { label: 'Pretest : Not Recomended', tone: 'gray', stageKey: 'stage1_pending' };
    }
    return { label: 'Pretest : Pending', tone: 'gray', stageKey: 'stage1_pending' };
  }
  return { label: 'Pretest : Pending', tone: 'gray', stageKey: 'stage1_pending' };
}

function normalizePhoneDigits(phone = '') {
  const digits = String(phone ?? '').replace(/\D/g, '');
  return digits.length >= 7 ? digits.slice(-9) : '';
}

function normalizePersonName(name = '') {
  return String(name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function findMatchingApplicantForLead(lead, { applicants = [], interviews = [], invitedCandidates = [], indexes = null } = {}) {
  if (!lead) return null;
  if (indexes) {
    const invMatch = indexes.inviteByStage1Id.get(lead.id);
    if (invMatch?.linked_applicant_id) {
      const app = indexes.applicantById.get(invMatch.linked_applicant_id);
      if (app) return app;
    }
    const intList = indexes.interviewsByStage1Id.get(lead.id) || [];
    for (const row of intList) {
      if (row.applicant_id) {
        const app = indexes.applicantById.get(row.applicant_id);
        if (app) return app;
      }
    }
    const leadPhone = normalizePhoneDigits(lead.whatsapp);
    const leadName = normalizePersonName(lead.full_name);
    const leadPos = String(lead.position || '').trim().toLowerCase();

    const phoneCandidates = leadPhone ? (indexes.applicantsByPhone.get(leadPhone) || []) : [];
    const nameCandidates = leadName ? (indexes.applicantsByName.get(leadName) || []) : [];
    if (!phoneCandidates.length && !nameCandidates.length) return null;

    const matchSet = new Set([...phoneCandidates, ...nameCandidates]);
    const matches = [...matchSet].sort((a, b) => (indexes.applicantOrder.get(a) ?? 0) - (indexes.applicantOrder.get(b) ?? 0));
    const exactPos = matches.find(a => String(a.position || '').trim().toLowerCase() === leadPos);
    return exactPos || matches[0] || null;
  }

  const invMatch = (invitedCandidates || []).find(inv => inv.linked_stage1_id === lead.id && inv.linked_applicant_id);
  if (invMatch) {
    const app = applicants.find(a => a.id === invMatch.linked_applicant_id);
    if (app) return app;
  }
  const intMatch = (interviews || []).find(i => i.stage1_id === lead.id && i.applicant_id);
  if (intMatch) {
    const app = applicants.find(a => a.id === intMatch.applicant_id);
    if (app) return app;
  }
  const leadPhone = normalizePhoneDigits(lead.whatsapp);
  const leadName = normalizePersonName(lead.full_name);
  const leadPos = String(lead.position || '').trim().toLowerCase();

  const matches = (applicants || []).filter(a => {
    if (a.stage === 'stage1_pending') return false;
    const appPhone = normalizePhoneDigits(a.application_data?.telepon);
    const appName = normalizePersonName(a.full_name || a.application_data?.nama);
    if (leadPhone && appPhone && leadPhone === appPhone) return true;
    return Boolean(leadName && appName && leadName === appName);
  });
  if (!matches.length) return null;
  const exactPos = matches.find(a => String(a.position || '').trim().toLowerCase() === leadPos);
  return exactPos || matches[0];
}

export function resolveLeadUnifiedStatus(lead, { applicants = [], interviews = [], employees = [], invitedCandidates = [], indexes = null } = {}) {
  const linkedApplicant = findMatchingApplicantForLead(lead, { applicants, interviews, invitedCandidates, indexes });
  const stage1Ints = indexes
    ? (indexes.interviewsByStage1Id.get(lead?.id) || [])
    : (interviews || []).filter(i => i.stage1_id === lead?.id);
  const appInts = linkedApplicant ? resolveSharedInterviewsForApplicant(linkedApplicant, applicants, interviews, indexes) : [];
  const mergedMap = new Map();
  [...stage1Ints, ...appInts].forEach(i => {
    mergedMap.set(i.id || `${i.interview_stage}:${i.updated_at || i.created_at}`, i);
  });
  const emp = linkedApplicant
    ? ((Array.isArray(linkedApplicant.employees) ? linkedApplicant.employees[0] : linkedApplicant.employees) ||
        (indexes
          ? (indexes.employeeByApplicantId.get(linkedApplicant.id) || null)
          : (employees || []).find(e => e.applicant_id === linkedApplicant.id)) || null)
    : null;
  const progress = deriveCandidateProgress(
    linkedApplicant || { stage: 'stage1_pending' },
    [...mergedMap.values()],
    emp,
    lead,
    { applicants, indexes }
  );
  return { ...progress, linkedApplicant };
}

export function buildInvitedCandidatesViewRows({ manualInvites = [], applicants = [], stage1Leads = [], indexes = null, dismissedKeys = [] } = {}) {
  const idx = indexes || buildWorkspaceIndexes({ applicants, invitedCandidates: manualInvites, stage1Leads });
  const dismissedSet = dismissedKeys instanceof Set ? dismissedKeys : new Set(Array.isArray(dismissedKeys) ? dismissedKeys : []);
  const linkedIds = new Set();
  const linkedStage1Ids = new Set();
  (manualInvites || []).forEach(inv => {
    if (inv.linked_applicant_id) linkedIds.add(inv.linked_applicant_id);
    if (inv.linked_stage1_id) linkedStage1Ids.add(inv.linked_stage1_id);
  });

  const matchedLeadByApplicantId = new Map();
  const matchedStage1Ids = new Set();

  for (const lead of (stage1Leads || [])) {
    const matchedApp = findMatchingApplicantForLead(lead, { applicants, invitedCandidates: manualInvites, indexes: idx });
    if (matchedApp) {
      matchedStage1Ids.add(lead.id);
      const existingLead = matchedLeadByApplicantId.get(matchedApp.id);
      if (!existingLead || (!String(existingLead.source || '').trim() && String(lead.source || '').trim())) {
        matchedLeadByApplicantId.set(matchedApp.id, lead);
      }
    }
  }

  const rows = [];

  for (const inv of (manualInvites || [])) {
    const linkedApp = inv.linked_applicant_id
      ? (idx.applicantById.get(inv.linked_applicant_id) || null)
      : null;
    const linkedLead = inv.linked_stage1_id ? (idx.stage1ById.get(inv.linked_stage1_id) || null) : null;
    const resolvedStatus = (linkedApp || linkedLead)
      ? 'Responded'
      : (inv.status === 'Responded' ? 'Responded' : 'No Response');
    const fallbackLeadSource = linkedApp
      ? String(matchedLeadByApplicantId.get(linkedApp.id)?.source || '').trim()
      : String(linkedLead?.source || '').trim();

    rows.push({
      rowKey: `manual:${inv.id}`,
      manualId: inv.id,
      linkedApplicantId: inv.linked_applicant_id || null,
      linkedStage1Id: inv.linked_stage1_id || null,
      isManual: true,
      isAutoOnly: false,
      inviteDate: inv.invite_date || String(inv.created_at || '').slice(0, 10),
      candidateName: linkedApp?.full_name || linkedLead?.full_name || inv.candidate_name || '—',
      appliedPosition: inv.applied_position || linkedApp?.position || linkedLead?.position || '—',
      source: inv.source || fallbackLeadSource || (linkedApp ? 'Jobstreet' : 'Lead Register'),
      status: resolvedStatus,
      notes: inv.notes || '',
      isDuplicated: Boolean(linkedApp?.duplicated_from),
      applicantRef: linkedApp
    });
  }

  for (const app of (applicants || [])) {
    if (app.stage === 'stage1_pending') continue;
    if (linkedIds.has(app.id)) continue;
    const rowKey = `app:${app.id}`;
    if (dismissedSet.has(rowKey)) continue;
    const leadSource = String(matchedLeadByApplicantId.get(app.id)?.source || '').trim();
    rows.push({
      rowKey,
      manualId: null,
      linkedApplicantId: app.id,
      linkedStage1Id: matchedLeadByApplicantId.get(app.id)?.id || null,
      isManual: false,
      isAutoOnly: true,
      inviteDate: String(app.created_at || '').slice(0, 10),
      candidateName: app.full_name || app.application_data?.nama || '—',
      appliedPosition: app.position || app.application_data?.posisi || '—',
      source: leadSource || 'Jobstreet',
      status: 'Responded',
      notes: '',
      isDuplicated: Boolean(app.duplicated_from),
      applicantRef: app
    });
  }

  for (const lead of (stage1Leads || [])) {
    if (linkedStage1Ids.has(lead.id) || matchedStage1Ids.has(lead.id)) continue;
    const rowKey = `stage1:${lead.id}`;
    if (dismissedSet.has(rowKey)) continue;
    const leadSource = String(lead.source || '').trim();
    rows.push({
      rowKey,
      manualId: null,
      linkedApplicantId: null,
      linkedStage1Id: lead.id,
      isManual: false,
      isAutoOnly: true,
      inviteDate: String(lead.created_at || '').slice(0, 10),
      candidateName: lead.full_name || '—',
      appliedPosition: lead.position || '—',
      source: leadSource || 'Lead Register',
      status: 'Responded',
      notes: 'Lead Register',
      isDuplicated: false,
      applicantRef: null,
      stage1Ref: lead
    });
  }

  return rows.sort((a, b) => {
    const dateDiff = String(b.inviteDate || '').localeCompare(String(a.inviteDate || ''));
    if (dateDiff !== 0) return dateDiff;
    return String(a.candidateName || '').localeCompare(String(b.candidateName || ''), 'en');
  });
}

export function normalizeIsoDateOnly(raw = '') {
  return parseExternalDateToIso(raw, { allowExcelSerial: true }) || '';
}

export function isIsoDateInRange(isoDate = '', { startDate = '', endDate = '' } = {}) {
  const from = normalizeIsoDateOnly(startDate);
  const to = normalizeIsoDateOnly(endDate);
  if (!from && !to) return true;
  const target = normalizeIsoDateOnly(isoDate);
  if (!target) return false;
  if (from && target < from) return false;
  if (to && target > to) return false;
  return true;
}

export function formatDateRangeLabel({ startDate = '', endDate = '' } = {}) {
  const from = normalizeIsoDateOnly(startDate);
  const to = normalizeIsoDateOnly(endDate);
  if (!from && !to) return '';
  if (from && to) return `${formatDmyDash(from)} s.d. ${formatDmyDash(to)}`;
  if (from) return `Mulai ${formatDmyDash(from)}`;
  return `Sampai ${formatDmyDash(to)}`;
}

export function resolveCvScreeningDate(row = {}) {
  return normalizeIsoDateOnly(row?.screening_date || row?.updated_at || row?.created_at || '');
}

export function aggregateCvScreeningBySource(screenings = [], options = {}) {
  const { startDate = '', endDate = '' } = options || {};
  const hasDateFilter = Boolean(normalizeIsoDateOnly(startDate) || normalizeIsoDateOnly(endDate));
  const byKey = new Map();
  for (const row of (screenings || [])) {
    const position = String(row.position || '').trim();
    const source = String(row.source || '').trim();
    if (!source) continue;
    const explicitDate = normalizeIsoDateOnly(row.screening_date || '');
    const effectiveDate = resolveCvScreeningDate(row);
    if (hasDateFilter && !isIsoDateInRange(effectiveDate, { startDate, endDate })) continue;
    const key = explicitDate
      ? `${position.toLowerCase()}||${source.toLowerCase()}||${explicitDate}`
      : `${position.toLowerCase()}||${source.toLowerCase()}`;
    const count = Math.max(0, Number.parseInt(row.screening_count, 10) || 0);
    const prev = byKey.get(key);
    if (prev) {
      prev.screeningCount += count;
      if (row.notes && !prev.notes) prev.notes = row.notes;
      if (effectiveDate && (!prev.screeningDate || effectiveDate > prev.screeningDate)) {
        prev.screeningDate = effectiveDate;
      }
    } else {
      byKey.set(key, {
        id: row.id || null,
        rowKey: key,
        position,
        source,
        screeningCount: count,
        screeningDate: explicitDate || effectiveDate,
        screening_date: explicitDate || effectiveDate,
        notes: row.notes || '',
        updatedAt: row.updated_at || row.created_at || ''
      });
    }
  }
  const items = [...byKey.values()].sort((a, b) => {
    const dateCmp = String(b.screeningDate || '').localeCompare(String(a.screeningDate || ''));
    if (dateCmp !== 0) return dateCmp;
    const posCmp = (a.position || '\uffff').localeCompare(b.position || '\uffff', 'en');
    if (posCmp !== 0) return posCmp;
    const idxA = INVITE_SOURCES.indexOf(a.source);
    const idxB = INVITE_SOURCES.indexOf(b.source);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.source.localeCompare(b.source, 'en');
  });
  const totalCount = items.reduce((sum, item) => sum + item.screeningCount, 0);
  return { items, totalCount };
}

export function buildUnifiedTrackingRows({
  applicants = [],
  stage1Leads = [],
  interviews = [],
  employees = [],
  invitedCandidates = [],
  indexes = null,
  vacancies = [],
  scoringConfig = null
} = {}) {
  const idx = indexes || buildWorkspaceIndexes({ applicants, employees, interviews, invitedCandidates, stage1Leads });
  const rows = [];
  const inviteByApplicantId = idx.inviteByApplicantId;
  const inviteByStage1Id = idx.inviteByStage1Id;

  const leadByApplicantId = new Map();
  const matchedStage1Set = new Set();
  const seenStage1Ids = new Set();
  for (const s of (stage1Leads || [])) {
    seenStage1Ids.add(s.id);
    const matched = findMatchingApplicantForLead(s, { applicants, interviews, invitedCandidates, indexes: idx });
    if (matched) {
      matchedStage1Set.add(s.id);
      const prev = leadByApplicantId.get(matched.id);
      if (!prev || (!String(prev.source || '').trim() && String(s.source || '').trim())) {
        leadByApplicantId.set(matched.id, s);
      }
    }
  }

  const resolvePretestMeta = lead => {
    if (!lead) return { label: '', tone: 'gray', date: '', rec: '' };
    const rec = resolveLeadEffectiveRecommendation(lead, { vacancies, scoringConfig });
    const date = String(lead.created_at || '').slice(0, 10);
    if (rec === 'Recommended') {
      return { label: 'Pretest : Recomended', tone: 'blue', date, rec };
    }
    if (rec === 'Not Recommended') {
      return { label: 'Pretest : Not Recomended', tone: 'gray', date, rec };
    }
    return { label: 'Pretest : Pending', tone: 'gray', date, rec };
  };

  const getDisc = a => resolveSharedDiscForApplicant(a, applicants, idx);
  const getEmp = a => (Array.isArray(a.employees) ? a.employees[0] : a.employees) ||
    idx.employeeByApplicantId.get(a.id) || null;

  const formatInterviewStageCell = item => {
    if (!item) return null;
    const dec = normalizeInterviewDecision(item.decision);
    return {
      date: item.interview_date || String(item.created_at || '').slice(0, 10),
      decision: dec,
      picName: item.pic_name || '',
      notes: item.notes || ''
    };
  };

  const resolveLatestStageDecision = byStage => {
    for (const st of ['User 2', 'User 1', 'HR 2', 'HR 1']) {
      if (byStage[st]) return byStage[st];
    }
    return null;
  };

  for (const a of (applicants || [])) {
    if (a.stage === 'stage1_pending') continue;
    const ints = resolveSharedInterviewsForApplicant(a, applicants, interviews, idx);
    const byStage = getLatestInterviewsByStage(ints);
    const emp = getEmp(a);
    const disc = getDisc(a);
    const linkedInv = inviteByApplicantId.get(a.id) || null;
    const matchedLead = leadByApplicantId.get(a.id) || null;
    const pretestMeta = resolvePretestMeta(matchedLead);
    const finalInt = byStage['Final Interview'];
    const finalDec = finalInt ? normalizeInterviewDecision(finalInt.decision) : '';
    const latestPreFinal = resolveLatestStageDecision(byStage);
    const latestPreFinalDec = latestPreFinal ? normalizeInterviewDecision(latestPreFinal.decision) : '';
    const leadRec = pretestMeta.rec;

    let decisionLabel = 'In Progress';
    let decisionTone = 'gold';
    let rejectionReason = '';
    let decisionDate = '';
    if (emp || a.stage === 'hired' || finalDec === 'Accepted') {
      decisionLabel = 'Accepted';
      decisionTone = 'green';
      decisionDate = finalInt
        ? (finalInt.interview_date || String(finalInt.updated_at || finalInt.created_at || '').slice(0, 10))
        : '';
    } else if (finalDec === 'Rejected' || a.stage === 'rejected') {
      decisionLabel = 'Rejected';
      decisionTone = 'gray';
      rejectionReason = [finalInt?.rejection_reason_category, finalInt?.rejection_reason_detail]
        .filter(Boolean).join(' · ');
      decisionDate = finalInt
        ? (finalInt.interview_date || String(finalInt.updated_at || finalInt.created_at || '').slice(0, 10))
        : '';
    } else if (finalDec === 'Holded') {
      decisionLabel = 'Holded';
      decisionTone = 'gold';
      decisionDate = finalInt
        ? (finalInt.interview_date || String(finalInt.updated_at || finalInt.created_at || '').slice(0, 10))
        : '';
    } else if (finalDec === 'Sent to OS' || a.stage === 'os_sent') {
      decisionLabel = 'Sent to OS';
      decisionTone = 'gold';
      decisionDate = finalInt
        ? (finalInt.interview_date || String(finalInt.updated_at || finalInt.created_at || '').slice(0, 10))
        : '';
    } else if (latestPreFinalDec === 'Not Recommended' || (!latestPreFinal && leadRec === 'Not Recommended')) {
      decisionLabel = 'Not Recommended';
      decisionTone = 'gray';
      decisionDate = latestPreFinal
        ? (latestPreFinal.interview_date || String(latestPreFinal.updated_at || latestPreFinal.created_at || '').slice(0, 10))
        : '';
    }

    const joinDate = emp?.join_date || finalInt?.work_start_date || '';
    const resolvedSource = linkedInv?.source || String(matchedLead?.source || '').trim() || 'Jobstreet';
    const hrTestDone = Boolean(disc || a.stage === 'disc_completed');
    const discDate = disc?.completed_at ? String(disc.completed_at).slice(0, 10) : '';
    const hrTestLabel = hrTestDone ? 'DISC Completed' : pretestMeta.label;
    const hrTestTone = hrTestDone ? 'green' : pretestMeta.tone;
    const hrTestDate = hrTestDone ? discDate : pretestMeta.date;

    rows.push({
      id: `app:${a.id}`,
      name: a.full_name || '—',
      position: a.position || a.application_data?.posisi || '',
      sub: '',
      inviteDate: linkedInv?.invite_date || String(a.created_at || '').slice(0, 10),
      inviteStatus: 'Responded',
      inviteSource: resolvedSource,
      formSubmittedDate: String(a.created_at || '').slice(0, 10),
      hrTestDate,
      hrTestDone,
      hrTestLabel,
      hrTestTone,
      hrPretestLabel: pretestMeta.label,
      hrPretestTone: pretestMeta.tone,
      hrPretestDate: pretestMeta.date,
      hr1: formatInterviewStageCell(byStage['HR 1']),
      hr2: formatInterviewStageCell(byStage['HR 2']),
      user1: formatInterviewStageCell(byStage['User 1']),
      user2: formatInterviewStageCell(byStage['User 2']),
      finalInt: formatInterviewStageCell(finalInt),
      decision: decisionLabel,
      decisionTone,
      rejectionReason,
      decisionDate,
      joinDate
    });
  }

  for (const s of (stage1Leads || [])) {
    if (matchedStage1Set.has(s.id)) continue;
    const ints = idx.interviewsByStage1Id.get(s.id) || [];
    const byStage = getLatestInterviewsByStage(ints);
    const linkedInv = inviteByStage1Id.get(s.id) || null;
    const invStatus = linkedInv ? (linkedInv.status === 'Responded' ? 'Responded' : 'No Response') : 'Responded';
    const finalInt = byStage['Final Interview'];
    const finalDec = finalInt ? normalizeInterviewDecision(finalInt.decision) : '';
    const latestPreFinal = resolveLatestStageDecision(byStage);
    const latestPreFinalDec = latestPreFinal ? normalizeInterviewDecision(latestPreFinal.decision) : '';
    const pretestMeta = resolvePretestMeta(s);
    const leadRec = pretestMeta.rec;
    let decisionLabel = 'In Progress';
    let decisionTone = 'gold';
    let rejectionReason = '';
    let decisionDate = '';
    if (finalDec === 'Accepted') {
      decisionLabel = 'Accepted';
      decisionTone = 'green';
      decisionDate = finalInt ? (finalInt.interview_date || String(finalInt.updated_at || finalInt.created_at || '').slice(0, 10)) : '';
    } else if (finalDec === 'Rejected') {
      decisionLabel = 'Rejected';
      decisionTone = 'gray';
      rejectionReason = [finalInt?.rejection_reason_category, finalInt?.rejection_reason_detail].filter(Boolean).join(' · ');
      decisionDate = finalInt ? (finalInt.interview_date || String(finalInt.updated_at || finalInt.created_at || '').slice(0, 10)) : '';
    } else if (finalDec === 'Holded') {
      decisionLabel = 'Holded';
      decisionTone = 'gold';
      decisionDate = finalInt ? (finalInt.interview_date || String(finalInt.updated_at || finalInt.created_at || '').slice(0, 10)) : '';
    } else if (finalDec === 'Sent to OS') {
      decisionLabel = 'Sent to OS';
      decisionTone = 'gold';
      decisionDate = finalInt ? (finalInt.interview_date || String(finalInt.updated_at || finalInt.created_at || '').slice(0, 10)) : '';
    } else if (latestPreFinalDec === 'Not Recommended' || (!latestPreFinal && leadRec === 'Not Recommended')) {
      decisionLabel = 'Not Recommended';
      decisionTone = 'gray';
      decisionDate = latestPreFinal ? (latestPreFinal.interview_date || String(latestPreFinal.updated_at || latestPreFinal.created_at || '').slice(0, 10)) : '';
    } else if (invStatus === 'No Response') {
      decisionLabel = 'No Response';
      decisionTone = 'gray';
    }

    const leadSource = String(linkedInv?.source || s.source || '').trim();

    rows.push({
      id: `stage1:${s.id}`,
      name: s.full_name || '—',
      position: s.position || '',
      sub: '',
      inviteDate: String(s.created_at || '').slice(0, 10),
      inviteStatus: invStatus,
      inviteSource: leadSource || 'Lead Register',
      formSubmittedDate: '',
      hrTestDate: pretestMeta.date,
      hrTestDone: false,
      hrTestLabel: pretestMeta.label,
      hrTestTone: pretestMeta.tone,
      hrPretestLabel: pretestMeta.label,
      hrPretestTone: pretestMeta.tone,
      hrPretestDate: pretestMeta.date,
      hr1: formatInterviewStageCell(byStage['HR 1']),
      hr2: formatInterviewStageCell(byStage['HR 2']),
      user1: formatInterviewStageCell(byStage['User 1']),
      user2: formatInterviewStageCell(byStage['User 2']),
      finalInt: formatInterviewStageCell(finalInt),
      decision: decisionLabel,
      decisionTone,
      rejectionReason,
      decisionDate,
      joinDate: finalInt?.work_start_date || ''
    });
  }

  for (const inv of (invitedCandidates || [])) {
    if (inv.linked_applicant_id) continue;
    if (inv.linked_stage1_id && seenStage1Ids.has(inv.linked_stage1_id)) continue;
    const isResponded = inv.status === 'Responded';
    rows.push({
      id: `inv:${inv.id}`,
      name: inv.candidate_name || '—',
      position: inv.applied_position || '',
      sub: '',
      inviteDate: inv.invite_date || String(inv.created_at || '').slice(0, 10),
      inviteStatus: isResponded ? 'Responded' : 'No Response',
      inviteSource: inv.source || '—',
      formSubmittedDate: '',
      hrTestDate: '',
      hrTestDone: false,
      hrTestLabel: '',
      hrTestTone: 'gray',
      hrPretestLabel: '',
      hrPretestTone: 'gray',
      hrPretestDate: '',
      hr1: null,
      hr2: null,
      user1: null,
      user2: null,
      finalInt: null,
      decision: isResponded ? 'In Progress' : 'No Response',
      decisionTone: isResponded ? 'gold' : 'gray',
      rejectionReason: '',
      decisionDate: '',
      joinDate: ''
    });
  }

  return rows;
}

export function filterTrackingRowsByDateRange(rows = [], { startDate = '', endDate = '' } = {}) {
  const from = normalizeIsoDateOnly(startDate);
  const to = normalizeIsoDateOnly(endDate);
  if (!from && !to) return Array.isArray(rows) ? rows : [];
  return (rows || []).filter(row => {
    const candidateDates = [
      row?.inviteDate,
      row?.formSubmittedDate,
      row?.hrTestDate,
      row?.hr1?.date,
      row?.hr2?.date,
      row?.user1?.date,
      row?.user2?.date,
      row?.finalInt?.date,
      row?.decisionDate,
      row?.joinDate
    ].map(normalizeIsoDateOnly).filter(Boolean);
    return candidateDates.some(d => isIsoDateInRange(d, { startDate: from, endDate: to }));
  });
}

export function buildRecruitmentConclusionSummary({
  positions = [],
  cvScreenings = [],
  invitedCandidates = [],
  stage1Leads = [],
  applicants = [],
  interviews = [],
  employees = [],
  indexes = null,
  vacancies = [],
  scoringConfig = null,
  startDate = '',
  endDate = ''
} = {}) {
  const idx = indexes || buildWorkspaceIndexes({ applicants, employees, interviews, invitedCandidates, stage1Leads });
  const range = {
    startDate: normalizeIsoDateOnly(startDate),
    endDate: normalizeIsoDateOnly(endDate)
  };
  const hasDateFilter = Boolean(range.startDate || range.endDate);
  const buckets = new Map();
  const ensureBucket = (rawPos = '') => {
    const clean = String(rawPos || '').trim();
    const display = clean && clean !== '—' ? clean : 'Unspecified';
    const key = display.toLowerCase();
    if (!buckets.has(key)) {
      buckets.set(key, {
        position: display,
        cvScreeningCount: 0,
        invitedCount: 0,
        hrTestCandidates: new Set(),
        hrCandidates: new Set(),
        userCandidates: new Set(),
        finalCandidates: new Set(),
        acceptedCandidates: new Set()
      });
    }
    return buckets.get(key);
  };

  for (const pos of (positions || [])) {
    if (String(pos || '').trim()) ensureBucket(pos);
  }

  const applicantById = idx.applicantById;
  const leadById = idx.stage1ById;
  const matchedAppByStage1Id = new Map();
  const matchedLeadByApplicantId = new Map();
  for (const lead of (stage1Leads || [])) {
    const matched = findMatchingApplicantForLead(lead, { applicants, interviews, invitedCandidates, indexes: idx });
    if (matched) {
      matchedAppByStage1Id.set(lead.id, matched);
      const prev = matchedLeadByApplicantId.get(matched.id);
      if (!prev || (!String(prev.source || '').trim() && String(lead.source || '').trim())) {
        matchedLeadByApplicantId.set(matched.id, lead);
      }
    }
  }

  // 1. CV Screening tally per Position
  for (const scr of (cvScreenings || [])) {
    if (hasDateFilter && !isIsoDateInRange(resolveCvScreeningDate(scr), range)) continue;
    const b = ensureBucket(scr.position);
    b.cvScreeningCount += Math.max(0, Number.parseInt(scr.screening_count, 10) || 0);
  }

  // 2. Invited count per Position (deduplicated view rows)
  const invitedRows = buildInvitedCandidatesViewRows({ manualInvites: invitedCandidates, applicants, stage1Leads, indexes: idx });
  for (const row of invitedRows) {
    if (hasDateFilter && !isIsoDateInRange(row.inviteDate, range)) continue;
    ensureBucket(row.appliedPosition).invitedCount += 1;
  }

  // 3. HR Test (DISC Completed + HR Pretest) & Interview / Accepted from applicants (including shared same-NIK continuity)
  const hiredEmpByApplicantId = new Map((employees || []).filter(e => e.applicant_id).map(e => [e.applicant_id, e]));
  const coveredDirectInterviewIds = new Set();

  for (const app of (applicants || [])) {
    if (app.stage === 'stage1_pending') continue;
    const pos = String(app.position || app.application_data?.posisi || '').trim();
    const bucket = ensureBucket(pos);
    const candKey = `app:${app.id}`;
    const resolvedDisc = resolveSharedDiscForApplicant(app, applicants, idx);
    const hasDisc = Boolean(resolvedDisc || app.stage === 'disc_completed');
    const discDate = normalizeIsoDateOnly(resolvedDisc?.completed_at || app.created_at || '');
    const matchedLead = matchedLeadByApplicantId.get(app.id) || null;
    if (hasDisc) {
      if (!hasDateFilter || isIsoDateInRange(discDate, range)) {
        bucket.hrTestCandidates.add(candKey);
      }
    } else if (matchedLead) {
      // Ensure effective recommendation aligns with Lead Register scoring
      resolveLeadEffectiveRecommendation(matchedLead, { vacancies, scoringConfig });
      const leadDate = normalizeIsoDateOnly(matchedLead.created_at || '');
      if (!hasDateFilter || isIsoDateInRange(leadDate, range)) {
        bucket.hrTestCandidates.add(candKey);
      }
    }

    const sharedInts = resolveSharedInterviewsForApplicant(app, applicants, interviews, idx);
    let hasAcceptedIntInRange = false;
    for (const row of sharedInts) {
      if (row.applicant_id === app.id && row.id) coveredDirectInterviewIds.add(row.id);
      const intDate = normalizeIsoDateOnly(row.interview_date || row.created_at || '');
      if (hasDateFilter && !isIsoDateInRange(intDate, range)) continue;
      if (row.interview_stage === 'HR 1' || row.interview_stage === 'HR 2') {
        bucket.hrCandidates.add(candKey);
      } else if (row.interview_stage === 'User 1' || row.interview_stage === 'User 2') {
        bucket.userCandidates.add(candKey);
      } else if (row.interview_stage === 'Final Interview') {
        bucket.finalCandidates.add(candKey);
        if (normalizeInterviewDecision(row.decision) === 'Accepted') {
          bucket.acceptedCandidates.add(candKey);
          hasAcceptedIntInRange = true;
        }
      }
    }

    const empRec = hiredEmpByApplicantId.get(app.id);
    if ((app.stage === 'hired' || Boolean(empRec)) && !hasAcceptedIntInRange) {
      const hiredDate = normalizeIsoDateOnly(empRec?.join_date || app.created_at || '');
      if (!hasDateFilter || isIsoDateInRange(hiredDate, range)) {
        bucket.acceptedCandidates.add(candKey);
      }
    }
  }

  // 3b. Unmatched Stage 1 Lead Register entries with HR Pretest (Pretest : Recomended / Not Recomended / Pending)
  for (const lead of (stage1Leads || [])) {
    if (matchedAppByStage1Id.has(lead.id)) continue;
    const pos = String(lead.position || '').trim();
    resolveLeadEffectiveRecommendation(lead, { vacancies, scoringConfig });
    const leadDate = normalizeIsoDateOnly(lead.created_at || '');
    if (hasDateFilter && !isIsoDateInRange(leadDate, range)) continue;
    ensureBucket(pos).hrTestCandidates.add(`stage1:${lead.id}`);
  }

  // 4. Remaining standalone/stage1 interviews not covered by applicant buckets
  for (const row of (interviews || [])) {
    if (row.id && coveredDirectInterviewIds.has(row.id)) continue;
    if (row.applicant_id && applicantById.has(row.applicant_id)) continue;
    const linkedApp = row.stage1_id ? matchedAppByStage1Id.get(row.stage1_id) : null;
    if (linkedApp) continue;
    const intDate = normalizeIsoDateOnly(row.interview_date || row.created_at || '');
    if (hasDateFilter && !isIsoDateInRange(intDate, range)) continue;
    const linkedLead = row.stage1_id ? leadById.get(row.stage1_id) : null;
    const rawPos = String(linkedLead?.position || row.applied_position || '').trim();

    const bucket = ensureBucket(rawPos);
    const candKey = row.applicant_id
      ? `app:${row.applicant_id}`
      : row.stage1_id
        ? `stage1:${row.stage1_id}`
        : `name:${normalizePersonName(row.candidate_name)}`;

    if (row.interview_stage === 'HR 1' || row.interview_stage === 'HR 2') {
      bucket.hrCandidates.add(candKey);
    } else if (row.interview_stage === 'User 1' || row.interview_stage === 'User 2') {
      bucket.userCandidates.add(candKey);
    } else if (row.interview_stage === 'Final Interview') {
      bucket.finalCandidates.add(candKey);
      if (normalizeInterviewDecision(row.decision) === 'Accepted') {
        bucket.acceptedCandidates.add(candKey);
      }
    }
  }

  const ordered = [...buckets.values()].filter(b => {
    const hasActivity = b.cvScreeningCount > 0 || b.invitedCount > 0 || b.hrTestCandidates.size > 0 ||
      b.hrCandidates.size > 0 || b.userCandidates.size > 0 || b.finalCandidates.size > 0 || b.acceptedCandidates.size > 0;
    if (hasDateFilter) return hasActivity;
    if (b.position !== 'Unspecified') return true;
    return hasActivity;
  });

  const rows = ordered.map((b, idx) => ({
    no: idx + 1,
    position: b.position,
    cvScreeningCount: b.cvScreeningCount,
    invitedCount: b.invitedCount,
    hrTestCount: b.hrTestCandidates.size,
    hrInterviewCount: b.hrCandidates.size,
    userInterviewCount: b.userCandidates.size,
    finalInterviewCount: b.finalCandidates.size,
    acceptedCount: b.acceptedCandidates.size
  }));

  const totals = rows.reduce((acc, r) => ({
    cvScreeningCount: acc.cvScreeningCount + r.cvScreeningCount,
    invitedCount: acc.invitedCount + r.invitedCount,
    hrTestCount: acc.hrTestCount + r.hrTestCount,
    hrInterviewCount: acc.hrInterviewCount + r.hrInterviewCount,
    userInterviewCount: acc.userInterviewCount + r.userInterviewCount,
    finalInterviewCount: acc.finalInterviewCount + r.finalInterviewCount,
    acceptedCount: acc.acceptedCount + r.acceptedCount
  }), {
    cvScreeningCount: 0,
    invitedCount: 0,
    hrTestCount: 0,
    hrInterviewCount: 0,
    userInterviewCount: 0,
    finalInterviewCount: 0,
    acceptedCount: 0
  });

  return { rows, totals };
}

export function buildConclusionSummaryFromTrackingRows({
  rows: trackingRows = [],
  cvScreenings = [],
  startDate = '',
  endDate = ''
} = {}) {
  const range = {
    startDate: normalizeIsoDateOnly(startDate),
    endDate: normalizeIsoDateOnly(endDate)
  };
  const hasDateFilter = Boolean(range.startDate || range.endDate);
  const buckets = new Map();
  const ensureBucket = (rawPos = '') => {
    const clean = String(rawPos || '').trim();
    const display = clean && clean !== '—' ? clean : 'Unspecified';
    const key = display.toLowerCase();
    if (!buckets.has(key)) {
      buckets.set(key, {
        position: display,
        cvScreeningCount: 0,
        invitedCount: 0,
        hrTestCount: 0,
        hrInterviewCount: 0,
        userInterviewCount: 0,
        finalInterviewCount: 0,
        acceptedCount: 0
      });
    }
    return buckets.get(key);
  };

  for (const r of (trackingRows || [])) {
    const subFirst = String(r?.sub || '').split('·')[0]?.trim() || '';
    const b = ensureBucket(r?.position || subFirst);
    const inRange = d => !hasDateFilter || isIsoDateInRange(normalizeIsoDateOnly(d), range);
    if (inRange(r?.inviteDate)) b.invitedCount += 1;
    if ((r?.hrTestLabel || r?.hrTestDone) && inRange(r?.hrTestDate)) b.hrTestCount += 1;
    if ((r?.hr1 || r?.hr2) && (!hasDateFilter || [r?.hr1?.date, r?.hr2?.date].some(d => d && isIsoDateInRange(normalizeIsoDateOnly(d), range)))) {
      b.hrInterviewCount += 1;
    }
    if ((r?.user1 || r?.user2) && (!hasDateFilter || [r?.user1?.date, r?.user2?.date].some(d => d && isIsoDateInRange(normalizeIsoDateOnly(d), range)))) {
      b.userInterviewCount += 1;
    }
    if (r?.finalInt && inRange(r?.finalInt?.date)) {
      b.finalInterviewCount += 1;
    }
    if (r?.decision === 'Accepted' && (!hasDateFilter || [r?.finalInt?.date, r?.decisionDate, r?.joinDate].some(d => d && isIsoDateInRange(normalizeIsoDateOnly(d), range)))) {
      b.acceptedCount += 1;
    }
  }

  for (const scr of (cvScreenings || [])) {
    if (hasDateFilter && !isIsoDateInRange(resolveCvScreeningDate(scr), range)) continue;
    const clean = String(scr.position || '').trim();
    const key = (clean && clean !== '—' ? clean : 'Unspecified').toLowerCase();
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.cvScreeningCount += Math.max(0, Number.parseInt(scr.screening_count, 10) || 0);
    }
  }

  const rows = [...buckets.values()].map((b, idx) => ({
    no: idx + 1,
    ...b
  }));

  const totals = rows.reduce((acc, r) => ({
    cvScreeningCount: acc.cvScreeningCount + r.cvScreeningCount,
    invitedCount: acc.invitedCount + r.invitedCount,
    hrTestCount: acc.hrTestCount + r.hrTestCount,
    hrInterviewCount: acc.hrInterviewCount + r.hrInterviewCount,
    userInterviewCount: acc.userInterviewCount + r.userInterviewCount,
    finalInterviewCount: acc.finalInterviewCount + r.finalInterviewCount,
    acceptedCount: acc.acceptedCount + r.acceptedCount
  }), {
    cvScreeningCount: 0,
    invitedCount: 0,
    hrTestCount: 0,
    hrInterviewCount: 0,
    userInterviewCount: 0,
    finalInterviewCount: 0,
    acceptedCount: 0
  });

  return { rows, totals };
}

export function findDefaultInterviewer(stage, employees = []) {
  const def = DEFAULT_INTERVIEW_PICS[stage];
  if (!def) return null;
  const target = def.name.toLowerCase();
  const match = (employees || []).find(emp => {
    const empName = String(emp.full_name || emp.applicant?.full_name || '').toLowerCase();
    return empName.includes(target);
  });
  if (!match) return null;
  return {
    employeeId: match.id,
    nik: match.employee_no || '',
    name: match.full_name || def.name
  };
}

export function resolveInterviewCandidateIdentity(item = {}) {
  if (!item || typeof item !== 'object') return '';
  if (item.applicant_id) return `applicant:${String(item.applicant_id).trim()}`;
  if (item.stage1_id) return `stage1:${String(item.stage1_id).trim()}`;
  const nik = String(item.candidate_nik || item.nik || '').replace(/\D/g, '');
  if (nik) return `nik:${nik}`;
  const name = normalizePersonName(item.candidate_name || item.full_name || '');
  const phone = normalizePhoneDigits(item.candidate_whatsapp || item.whatsapp || item.telepon || '');
  return name ? `name:${name}|${phone}` : '';
}

function normalizeAppliedPositionKey(pos = '') {
  return String(pos || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function extractInterviewMatchFields(item = {}) {
  return {
    appId: item.applicant_id ? String(item.applicant_id).trim() : '',
    s1Id: item.stage1_id ? String(item.stage1_id).trim() : '',
    nik: String(item.candidate_nik || item.nik || '').replace(/\D/g, ''),
    name: normalizePersonName(item.candidate_name || item.full_name || ''),
    phone: normalizePhoneDigits(item.candidate_whatsapp || item.whatsapp || item.telepon || '')
  };
}

function matchExtractedCandidates(a, b) {
  if (!a || !b) return false;
  if (a.appId && b.appId) return a.appId === b.appId;
  if (a.s1Id && b.s1Id) return a.s1Id === b.s1Id;
  if (a.nik && b.nik && a.nik === b.nik) return true;
  if (!a.name || !b.name || a.name !== b.name) return false;
  if (a.phone && b.phone) return a.phone === b.phone;
  return true;
}

export function doInterviewCandidatesMatch(a = {}, b = {}) {
  if (!a || !b) return false;
  return matchExtractedCandidates(extractInterviewMatchFields(a), extractInterviewMatchFields(b));
}

function buildInterviewDuplicateBucketIndex(interviews = [], excludeId = null) {
  const buckets = new Map();
  const excludeStr = excludeId !== null && excludeId !== undefined && excludeId !== '' ? String(excludeId) : '';
  for (let i = 0; i < (interviews || []).length; i += 1) {
    const row = interviews[i];
    if (!row) continue;
    if (excludeStr && String(row.id ?? '') === excludeStr) continue;
    const stage = String(row.interview_stage || '').trim();
    if (!stage) continue;
    const pos = normalizeAppliedPositionKey(row.applied_position || '');
    const key = `${stage}\0${pos}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        appIds: new Set(),
        s1Ids: new Set(),
        rows: []
      };
      buckets.set(key, bucket);
    }
    const fields = extractInterviewMatchFields(row);
    if (fields.appId) bucket.appIds.add(fields.appId);
    if (fields.s1Id) bucket.s1Ids.add(fields.s1Id);
    bucket.rows.push(fields);
  }
  return buckets;
}

function checkCandidateDuplicateInIndex(buckets, stage, candFields, appliedPosition) {
  if (!buckets.size || !stage || !candFields) return false;
  const key = `${String(stage).trim()}\0${normalizeAppliedPositionKey(appliedPosition ?? '')}`;
  const bucket = buckets.get(key);
  if (!bucket) return false;
  if (candFields.appId && bucket.appIds.has(candFields.appId)) return true;
  if (candFields.s1Id && bucket.s1Ids.has(candFields.s1Id)) return true;
  for (let i = 0; i < bucket.rows.length; i += 1) {
    if (matchExtractedCandidates(bucket.rows[i], candFields)) return true;
  }
  return false;
}

export function hasDuplicateInterviewForStage({
  interviews = [],
  stage = '',
  candidate = null,
  appliedPosition = '',
  excludeId = null
} = {}) {
  const targetStage = String(stage || '').trim();
  if (!targetStage || !candidate) return false;
  const excludeStr = excludeId !== null && excludeId !== undefined && excludeId !== '' ? String(excludeId) : '';
  const targetPos = normalizeAppliedPositionKey(appliedPosition ?? candidate?.applied_position ?? '');
  const candFields = extractInterviewMatchFields(candidate);
  return (interviews || []).some(row => {
    if (!row) return false;
    if (excludeStr && String(row.id ?? '') === excludeStr) return false;
    if (String(row.interview_stage || '').trim() !== targetStage) return false;
    if (normalizeAppliedPositionKey(row.applied_position || '') !== targetPos) return false;
    return matchExtractedCandidates(extractInterviewMatchFields(row), candFields);
  });
}

export function filterAvailableInterviewCandidates({
  candidates = [],
  interviews = [],
  stages = [],
  existing = null
} = {}) {
  const stageList = (Array.isArray(stages) ? stages : [stages])
    .map(s => String(s || '').trim())
    .filter(Boolean);
  if (!stageList.length) return Array.isArray(candidates) ? candidates : [];
  const existingKey = existing
    ? ((existing.source_type === 'stage1' || (!existing.applicant_id && existing.stage1_id))
      ? `stage1:${existing.stage1_id}`
      : `applicant:${existing.applicant_id}`)
    : '';
  const dupIndex = buildInterviewDuplicateBucketIndex(interviews, existing?.id || null);
  return (candidates || []).filter(cand => {
    if (!cand) return false;
    if (existingKey && cand.key === existingKey) return true;
    const candFields = extractInterviewMatchFields(cand);
    return stageList.some(st => !checkCandidateDuplicateInIndex(dupIndex, st, candFields, cand.applied_position));
  });
}

export function parseSpreadsheetDateToIso(raw) {
  return parseExternalDateToIso(raw, { allowExcelSerial: true });
}

export function parseSpreadsheetTimestampToIso(raw) {
  if (raw === null || raw === undefined) return null;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString();
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 1000 && raw < 100000) {
    const utcMs = Date.UTC(1899, 11, 30) + Math.round(raw * 86400000);
    return new Date(utcMs).toISOString();
  }
  const str = String(raw).trim();
  if (!str || str === '-' || str === '—') return null;
  if (/^\d{4}-\d{2}-\d{2}T/.test(str)) {
    const parsed = new Date(str);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  const ymdDt = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (ymdDt) {
    const iso = buildValidatedIsoDate(ymdDt[1], ymdDt[2], ymdDt[3]);
    if (iso) {
      return `${iso}T${String(ymdDt[4]).padStart(2, '0')}:${String(ymdDt[5]).padStart(2, '0')}:${String(ymdDt[6] || '0').padStart(2, '0')}.000Z`;
    }
  }
  const numDt = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?$/i);
  if (numDt) {
    const dateIso = parseExternalDateToIso(str, { allowExcelSerial: false });
    if (dateIso) {
      let hh = Number(numDt[4]);
      const mm = Number(numDt[5]);
      const ss = Number(numDt[6] || 0);
      const ampm = String(numDt[7] || '').toUpperCase();
      if (ampm === 'PM' && hh < 12) hh += 12;
      if (ampm === 'AM' && hh === 12) hh = 0;
      if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59 && ss >= 0 && ss <= 59) {
        return `${dateIso}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}.000Z`;
      }
    }
  }
  const dateOnly = parseSpreadsheetDateToIso(str);
  return dateOnly ? `${dateOnly}T00:00:00.000Z` : null;
}

function normalizeHeaderKey(key = '') {
  return String(key ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

const EMPLOYEE_HEADER_MAP = {
  nama: 'full_name',
  name: 'full_name',
  fullname: 'full_name',
  namalengkap: 'full_name',
  nik: 'employee_no',
  employeenik: 'employee_no',
  employeeno: 'employee_no',
  nokaryawan: 'employee_no',
  nomorkaryawan: 'employee_no',
  departement: 'department',
  departemen: 'department',
  department: 'department',
  tglmasuk: 'join_date',
  tanggalmasuk: 'join_date',
  joindate: 'join_date',
  jabatan: 'position',
  posisi: 'position',
  position: 'position',
  mulaikontrak: 'contract_start_date',
  contractstart: 'contract_start_date',
  kontrakberakhir: 'contract_end_date',
  contractend: 'contract_end_date',
  alamat: 'address',
  address: 'address',
  nik2: 'ktp_nik',
  idcardnik: 'ktp_nik',
  nikktp: 'ktp_nik',
  noktp: 'ktp_nik',
  tempatlahir: 'birth_place',
  birthplace: 'birth_place',
  tanggallahir: 'birth_date',
  tgllahir: 'birth_date',
  birthdate: 'birth_date',
  notelp: 'phone',
  phoneno: 'phone',
  phone: 'phone',
  telepon: 'phone',
  hp: 'phone',
  status: 'employment_status',
  statuskaryawan: 'employment_status',
  pendidikan: 'education',
  education: 'education',
  jeniskelamin: 'gender',
  kelamin: 'gender',
  gender: 'gender',
  agama: 'religion',
  religion: 'religion',
  homebase: 'home_base',
  lokasi: 'home_base',
  location: 'home_base',
  perusahaan: 'company_entity',
  company: 'company_entity',
  companyentity: 'company_entity',
  pt: 'company_entity',
  entity: 'company_entity'
};

export function normalizeEmploymentStatus(value = '') {
  const upper = String(value ?? '').trim().toUpperCase();
  if (!upper) return 'KONTRAK';
  if (['TETAP', 'KONTRAK', 'HARIAN', 'PROBATION', 'AKTIF', 'NONAKTIF'].includes(upper)) {
    return upper;
  }
  return upper.slice(0, 30);
}

const INACTIVE_EMPLOYMENT_STATUSES = new Set([
  'NONAKTIF',
  'NON AKTIF',
  'TIDAK AKTIF',
  'INACTIVE',
  'RESIGN',
  'RESIGNED',
  'TERMINATED',
  'KELUAR',
  'BERHENTI',
  'PHK',
  'PENSIUN',
  'OUT',
  'EX',
  'OFFBOARDED'
]);

export function isEmployeeActive(employee = null) {
  if (!employee || typeof employee !== 'object') return false;
  if (employee.is_active === false || employee.active === false) return false;
  const rawStatus = employee.employment_status ?? employee.STATUS ?? employee.status ?? '';
  const statusUpper = String(rawStatus).trim().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').toUpperCase();
  if (!statusUpper) return true;
  if (INACTIVE_EMPLOYMENT_STATUSES.has(statusUpper)) return false;
  if (/^(?:NON\s*AKTIF|TIDAK\s*AKTIF|INACTIVE|RESIGN|TERMINATED|KELUAR|BERHENTI|PHK|PENSIUN)\b/.test(statusUpper)) {
    return false;
  }
  return true;
}

export function filterActiveEmployees(employees = []) {
  return (employees || []).filter(emp => isEmployeeActive(emp));
}

export function parseEmployeeSpreadsheetRows(rawRows = []) {
  const parsed = [];
  const errors = [];

  (rawRows || []).forEach((row, index) => {
    const mapped = {};
    for (const [rawKey, rawValue] of Object.entries(row || {})) {
      const target = EMPLOYEE_HEADER_MAP[normalizeHeaderKey(rawKey)];
      if (target) mapped[target] = rawValue;
    }
    const fullName = String(mapped.full_name ?? '').trim();
    const employeeNo = normalizeDisplayNik(mapped.employee_no ?? '');
    if (!fullName && !employeeNo) return;
    if (!employeeNo) {
      errors.push(`Row ${index + 2}: NIK column is required (${fullName || 'unnamed'}).`);
      return;
    }
    if (!fullName) {
      errors.push(`Row ${index + 2}: Name column is required (NIK ${employeeNo}).`);
      return;
    }
    const ktpNikRaw = String(mapped.ktp_nik ?? '').replace(/\D/g, '');
    parsed.push({
      full_name: fullName,
      employee_no: employeeNo,
      department: String(mapped.department ?? '').trim(),
      join_date: parseSpreadsheetDateToIso(mapped.join_date),
      position: String(mapped.position ?? '').trim(),
      contract_start_date: parseSpreadsheetDateToIso(mapped.contract_start_date),
      contract_end_date: parseSpreadsheetDateToIso(mapped.contract_end_date),
      address: String(mapped.address ?? '').trim(),
      ktp_nik: ktpNikRaw || String(mapped.ktp_nik ?? '').trim(),
      birth_place: String(mapped.birth_place ?? '').trim(),
      birth_date: parseSpreadsheetDateToIso(mapped.birth_date),
      phone: String(mapped.phone ?? '').trim(),
      employment_status: normalizeEmploymentStatus(mapped.employment_status),
      education: String(mapped.education ?? '').trim(),
      gender: String(mapped.gender ?? '').trim(),
      religion: String(mapped.religion ?? '').trim(),
      home_base: normalizeHomeBase(mapped.home_base ?? 'PASURUAN'),
      company_entity: normalizeCompanyEntity(mapped.company_entity ?? 'MITRA')
    });
  });

  return { rows: parsed, errors };
}

export function parseEmployeeWorksheetAoa(aoa = []) {
  if (!Array.isArray(aoa) || !aoa.length) return { rows: [], errors: [], headerRowIndex: -1 };
  let headerIdx = -1;
  for (let i = 0; i < Math.min(aoa.length, 15); i++) {
    const row = Array.isArray(aoa[i]) ? aoa[i] : [];
    const keys = new Set(row.map(c => normalizeHeaderKey(c)).filter(Boolean));
    if ((keys.has('nama') || keys.has('name') || keys.has('fullname')) &&
        (keys.has('nik') || keys.has('employeenik') || keys.has('employeeno'))) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx < 0) {
    return { rows: [], errors: ['Header kolom Nama & Nik tidak ditemukan pada worksheet.'], headerRowIndex: -1 };
  }
  const headers = (aoa[headerIdx] || []).map(h => String(h ?? '').trim());
  const objects = [];
  for (let r = headerIdx + 1; r < aoa.length; r++) {
    const rowArr = aoa[r];
    if (!Array.isArray(rowArr) || !rowArr.some(v => String(v ?? '').trim() !== '')) continue;
    const obj = {};
    headers.forEach((h, colIdx) => {
      if (h) obj[h] = rowArr[colIdx] ?? '';
    });
    objects.push(obj);
  }
  const res = parseEmployeeSpreadsheetRows(objects);
  return { ...res, headerRowIndex: headerIdx };
}

export function stripAddressTypePrefix(street = '', addressType = '') {
  const cleanStreet = String(street ?? '').trim().replace(/\s+/g, ' ');
  if (!cleanStreet) return '';
  const cleanType = String(addressType ?? '').trim().replace(/\s+/g, ' ');
  if (!cleanType) return cleanStreet;
  const escapedType = cleanType.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rx = new RegExp(`^${escapedType}(?:[.:/\\-\\s]+)(.+)$`, 'i');
  const match = cleanStreet.match(rx);
  return match && match[1] ? match[1].trim() : cleanStreet;
}

export function normalizeEmployeeGender(value = '') {
  const clean = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  const key = clean.toLowerCase();
  if (key === 'l' || key === 'laki-laki' || key === 'laki - laki' || key === 'male' || key === 'pria') {
    return 'Laki-laki';
  }
  if (key === 'p' || key === 'perempuan' || key === 'female' || key === 'wanita') {
    return 'Perempuan';
  }
  return toProperCase(clean);
}

export function formatEmployeeExportRow(employee, applicant = null) {
  const appData = applicant?.application_data || {};
  const up = v => String(v ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
  const genderLabel = normalizeEmployeeGender(employee.gender || appData.gender || '');
  return {
    Nama: up(employee.full_name || applicant?.full_name || appData.nama || ''),
    Nik: up(employee.employee_no || ''),
    Departement: up(employee.department || ''),
    'Tgl Masuk': formatDmyDash(employee.join_date || ''),
    Jabatan: up(employee.position || applicant?.position || ''),
    'Mulai Kontrak': formatDmyDash(employee.contract_start_date || ''),
    'Kontrak Berakhir': formatDmyDash(employee.contract_end_date || ''),
    Alamat: toProperCase(employee.address || appData.alamat_asal || appData.domisili || ''),
    Nik2: String(employee.ktp_nik || applicant?.nik || appData.nik || '').trim(),
    'Tempat Lahir': toProperCase(employee.birth_place || appData.tempat_lahir || ''),
    'Tanggal Lahir': formatDmyDash(employee.birth_date || appData.tanggal_lahir || ''),
    'No. Telp': String(employee.phone || appData.telepon || '').trim(),
    Status: up(employee.employment_status || ''),
    Pendidikan: up(employee.education || appData.pendidikan_terakhir || ''),
    'Jenis Kelamin': genderLabel,
    Agama: toProperCase(employee.religion || appData.agama || ''),
    'Home Base': normalizeHomeBase(employee.home_base || ''),
    Perusahaan: normalizeCompanyEntity(employee.company_entity || '')
  };
}

export const LEAD_IMPORT_HEADERS = [
  'Applicant Name',
  'Position',
  'Source',
  'WhatsApp No.',
  'Recommendation'
];

export const LEAD_IMPORT_SAMPLE_ROW = {
  'Applicant Name': 'Rizky Pratama',
  Position: 'CNC',
  Source: 'Jobstreet',
  'WhatsApp No.': '081234567890',
  Recommendation: 'Recommended'
};

const LEAD_IMPORT_HEADER_MAP = {
  applicantname: 'full_name',
  fullname: 'full_name',
  name: 'full_name',
  nama: 'full_name',
  namalengkap: 'full_name',
  namapelamar: 'full_name',
  position: 'position',
  posisi: 'position',
  jabatan: 'position',
  source: 'source',
  sumber: 'source',
  whatsapp: 'whatsapp',
  whatsappno: 'whatsapp',
  nowhatsapp: 'whatsapp',
  notelp: 'whatsapp',
  telepon: 'whatsapp',
  phone: 'whatsapp',
  hp: 'whatsapp',
  recommendation: 'recommendation',
  rekomendasi: 'recommendation',
  remarks: 'recommendation',
  date: 'created_at',
  tanggal: 'created_at',
  tgl: 'created_at',
  createdat: 'created_at',
  applieddate: 'created_at',
  tanggaldaftar: 'created_at',
  tanggallamar: 'created_at',
  tgllamar: 'created_at'
};

export function parseLeadImportRows(rawRows = []) {
  const rows = [];
  const errors = [];

  (rawRows || []).forEach((rawRow, idx) => {
    const mapped = {};
    for (const [key, val] of Object.entries(rawRow || {})) {
      const target = LEAD_IMPORT_HEADER_MAP[normalizeHeaderKey(key)];
      if (target) mapped[target] = val;
    }

    const fullName = String(mapped.full_name ?? '').trim();
    const position = String(mapped.position ?? '').trim();
    if (!fullName && !position) return;
    if (!fullName) {
      errors.push(`Row ${idx + 2}: Applicant Name is required.`);
      return;
    }
    if (!position) {
      errors.push(`Row ${idx + 2}: Position is required (${fullName}).`);
      return;
    }

    const rawPhone = String(mapped.whatsapp ?? '').trim();
    const digits = rawPhone.replace(/\D/g, '');
    const whatsapp = digits.startsWith('62')
      ? `0${digits.slice(2)}`
      : (digits.startsWith('8') ? `0${digits}` : (digits || rawPhone));

    const rec = normalizeLeadRecommendation(mapped.recommendation || 'Pending');
    const status = rec === 'Recommended' ? 'invited' : rec === 'Not Recommended' ? 'rejected' : 'reviewed';
    const createdAtIso = parseSpreadsheetTimestampToIso(mapped.created_at);

    rows.push({
      full_name: fullName,
      position,
      source: String(mapped.source ?? '').trim() || 'Jobstreet',
      whatsapp,
      recommendation: rec,
      status,
      ...(createdAtIso ? { created_at: createdAtIso } : {})
    });
  });

  return { rows, errors };
}

const CANDIDATE_STAGE2_COLUMN_DEFS = [
  ['tempat_lahir', 'Birth Place', ['tempatlahir']],
  ['tanggal_lahir', 'Birth Date', ['tanggallahir', 'tgllahir']],
  ['umur', 'Age', ['usia', 'umur']],
  ['gender', 'Gender', ['jeniskelamin', 'kelamin']],
  ['gol_darah', 'Blood Type', ['goldarah', 'golongandarah']],
  ['agama', 'Religion', ['agama']],
  ['warga_negara', 'Nationality', ['warganegara', 'kewarganegaraan']],
  ['alamat_asal', 'ID Card Address', ['alamatasal', 'alamatktp', 'alamatsesuaiktp']],
  ['alamat_provinsi', 'ID Card Province', ['alamatprovinsi', 'provinsi']],
  ['alamat_kota_nama', 'ID Card City / Regency', ['alamatkota', 'alamatkotanama', 'kabupaten', 'kota']],
  ['alamat_kecamatan', 'District', ['alamatkecamatan', 'kecamatan']],
  ['alamat_desa', 'Village', ['alamatdesa', 'desa', 'kelurahan', 'desakelurahan']],
  ['alamat_jalan', 'Street / Hamlet', ['alamatjalan', 'namajalan', 'jalan']],
  ['alamat_rt', 'RT', ['alamatrt', 'rt']],
  ['alamat_rw', 'RW', ['alamatrw', 'rw']],
  ['alamat_kodepos', 'Postal Code', ['alamatkodepos', 'kodepos']],
  ['domisili_berbeda', 'Different Domicile', ['domisiliberbeda']],
  ['domisili', 'Domicile Address', ['domisili', 'alamat', 'address', 'alamatdomisili']],
  ['telepon', 'Phone / WhatsApp', ['phonewhatsapp', 'phone', 'whatsapp', 'telepon', 'notelp', 'hp', 'whatsappphone']],
  ['email', 'Email', ['email']],
  ['tinggi', 'Height (cm)', ['tinggi', 'tinggibadan']],
  ['berat', 'Weight (kg)', ['berat', 'beratbadan']],
  ['kendaraan_jenis', 'Vehicle Type', ['kendaraanjenis', 'jeniskendaraan']],
  ['kendaraan_merk', 'Vehicle Brand', ['kendaraanmerk', 'merkkendaraan']],
  ['kendaraan_milik', 'Vehicle Ownership', ['kendaraanmilik', 'pemilikkendaraan']],
  ['sim', 'Driver License (SIM)', ['sim', 'simyangdimiliki']],
  ['tempat_tinggal', 'Residence Status', ['tempattinggal', 'statustempattinggal']],
  ['ayah_nama', "Father's Name", ['ayahnama', 'namaayah']],
  ['ayah_umur', "Father's Age", ['ayahumur', 'umurayah']],
  ['ayah_pendidikan', "Father's Education", ['ayahpendidikan', 'pendidikanayah']],
  ['ayah_pekerjaan', "Father's Occupation", ['ayahpekerjaan', 'pekerjaanayah']],
  ['ibu_nama', "Mother's Name", ['ibunama', 'namaibu']],
  ['ibu_umur', "Mother's Age", ['ibuumur', 'umuribu']],
  ['ibu_pendidikan', "Mother's Education", ['ibupendidikan', 'pendidikanibu']],
  ['ibu_pekerjaan', "Mother's Occupation", ['ibupekerjaan', 'pekerjaanibu']],
  ['saudara_count', 'Siblings Count', ['saudaracount', 'jumlahsaudara']],
  ['saudara2_nama', 'Sibling 1 · Name', ['saudara2nama', 'saudara1nama']],
  ['saudara2_lp', 'Sibling 1 · Gender', ['saudara2lp', 'saudara1lp']],
  ['saudara2_umur', 'Sibling 1 · Age', ['saudara2umur', 'saudara1umur']],
  ['saudara2_pendidikan', 'Sibling 1 · Education', ['saudara2pendidikan', 'saudara1pendidikan']],
  ['saudara2_pekerjaan', 'Sibling 1 · Occupation', ['saudara2pekerjaan', 'saudara1pekerjaan']],
  ['saudara3_nama', 'Sibling 2 · Name', ['saudara3nama']],
  ['saudara3_lp', 'Sibling 2 · Gender', ['saudara3lp']],
  ['saudara3_umur', 'Sibling 2 · Age', ['saudara3umur']],
  ['saudara3_pendidikan', 'Sibling 2 · Education', ['saudara3pendidikan']],
  ['saudara3_pekerjaan', 'Sibling 2 · Occupation', ['saudara3pekerjaan']],
  ['saudara4_nama', 'Sibling 3 · Name', ['saudara4nama']],
  ['saudara4_lp', 'Sibling 3 · Gender', ['saudara4lp']],
  ['saudara4_umur', 'Sibling 3 · Age', ['saudara4umur']],
  ['saudara4_pendidikan', 'Sibling 3 · Education', ['saudara4pendidikan']],
  ['saudara4_pekerjaan', 'Sibling 3 · Occupation', ['saudara4pekerjaan']],
  ['status_kawin', 'Marital Status', ['statuskawin', 'statuspernikahan']],
  ['pasangan_nama', 'Spouse · Name', ['pasangannama', 'namapasangan']],
  ['pasangan_lp', 'Spouse · Gender', ['pasanganlp']],
  ['pasangan_umur', 'Spouse · Age', ['pasanganumur']],
  ['pasangan_pendidikan', 'Spouse · Education', ['pasanganpendidikan']],
  ['pasangan_pekerjaan', 'Spouse · Occupation', ['pasanganpekerjaan']],
  ['anak_count', 'Children Count', ['anakcount', 'jumlahanak']],
  ['anak1_nama', 'Child 1 · Name', ['anak1nama']],
  ['anak1_lp', 'Child 1 · Gender', ['anak1lp']],
  ['anak1_umur', 'Child 1 · Age', ['anak1umur']],
  ['anak1_pendidikan', 'Child 1 · Education', ['anak1pendidikan']],
  ['anak1_pekerjaan', 'Child 1 · Occupation', ['anak1pekerjaan']],
  ['anak2_nama', 'Child 2 · Name', ['anak2nama']],
  ['anak2_lp', 'Child 2 · Gender', ['anak2lp']],
  ['anak2_umur', 'Child 2 · Age', ['anak2umur']],
  ['anak2_pendidikan', 'Child 2 · Education', ['anak2pendidikan']],
  ['anak2_pekerjaan', 'Child 2 · Occupation', ['anak2pekerjaan']],
  ['anak3_nama', 'Child 3 · Name', ['anak3nama']],
  ['anak3_lp', 'Child 3 · Gender', ['anak3lp']],
  ['anak3_umur', 'Child 3 · Age', ['anak3umur']],
  ['anak3_pendidikan', 'Child 3 · Education', ['anak3pendidikan']],
  ['anak3_pekerjaan', 'Child 3 · Occupation', ['anak3pekerjaan']],
  ['pendidikan_terakhir', 'Latest Education', ['lasteducation', 'pendidikan', 'pendidikanterakhir']],
  ['sd_instansi', 'SD · School', ['sdinstansi']],
  ['sd_kota', 'SD · City', ['sdkota']],
  ['sd_lulus', 'SD · Graduation Year', ['sdlulus']],
  ['smp_instansi', 'SMP · School', ['smpinstansi']],
  ['smp_kota', 'SMP · City', ['smpkota']],
  ['smp_lulus', 'SMP · Graduation Year', ['smplulus']],
  ['sma_instansi', 'SMA/SMK · School', ['smainstansi']],
  ['sma_kota', 'SMA/SMK · City', ['smakota']],
  ['sma_jurusan', 'SMA/SMK · Major', ['smajurusan']],
  ['sma_lulus', 'SMA/SMK · Graduation Year', ['smalulus']],
  ['diploma_instansi', 'Diploma · Institution', ['diplomainstansi']],
  ['diploma_kota', 'Diploma · City', ['diplomakota']],
  ['diploma_jurusan', 'Diploma · Major', ['diplomajurusan']],
  ['diploma_lulus', 'Diploma · Graduation Year', ['diplomalulus']],
  ['universitas_instansi', 'University · Name', ['universitasinstansi']],
  ['universitas_kota', 'University · City', ['universitaskota']],
  ['universitas_jurusan', 'University · Major', ['universitasjurusan']],
  ['universitas_lulus', 'University · Graduation Year', ['universitaslulus']],
  ['bahasa_count', 'Languages Count', ['bahasacount', 'jumlahbahasa']],
  ['bahasa1', 'Bahasa 1', ['language1', 'bahasa1']],
  ['bahasa1_bicara', 'Language 1 · Speaking', ['bahasa1bicara']],
  ['bahasa1_baca', 'Language 1 · Reading', ['bahasa1baca']],
  ['bahasa1_tulis', 'Language 1 · Writing', ['bahasa1tulis']],
  ['bahasa1_lainnya', 'Language 1 · Language Note', ['bahasa1lainnya']],
  ['bahasa2', 'Bahasa 2', ['language2', 'bahasa2']],
  ['bahasa2_bicara', 'Language 2 · Speaking', ['bahasa2bicara']],
  ['bahasa2_baca', 'Language 2 · Reading', ['bahasa2baca']],
  ['bahasa2_tulis', 'Language 2 · Writing', ['bahasa2tulis']],
  ['bahasa2_lainnya', 'Language 2 · Language Note', ['bahasa2lainnya']],
  ['bahasa3', 'Bahasa 3', ['language3', 'bahasa3']],
  ['bahasa3_bicara', 'Language 3 · Speaking', ['bahasa3bicara']],
  ['bahasa3_baca', 'Language 3 · Reading', ['bahasa3baca']],
  ['bahasa3_tulis', 'Language 3 · Writing', ['bahasa3tulis']],
  ['bahasa3_lainnya', 'Language 3 · Language Note', ['bahasa3lainnya']],
  ['bahasa4', 'Bahasa 4', ['language4', 'bahasa4']],
  ['bahasa4_bicara', 'Language 4 · Speaking', ['bahasa4bicara']],
  ['bahasa4_baca', 'Language 4 · Reading', ['bahasa4baca']],
  ['bahasa4_tulis', 'Language 4 · Writing', ['bahasa4tulis']],
  ['bahasa4_lainnya', 'Language 4 · Language Note', ['bahasa4lainnya']],
  ['hobby', 'Hobbies & Interests', ['hobby', 'hobi']],
  ['kerja_count', 'Work History Count', ['kerjacount', 'jumlahpengalamankerja']],
  ['kerja1_perusahaan', 'Work Experience 1 · Company Name', ['kerja1perusahaan']],
  ['kerja1_periode_mulai', 'Work Experience 1 · Start', ['kerja1periodemulai']],
  ['kerja1_periode_selesai', 'Work Experience 1 · End', ['kerja1periodeselesai']],
  ['kerja1_jabatan', 'Work Experience 1 · Position', ['kerja1jabatan']],
  ['kerja1_usaha', 'Work Experience 1 · Industry', ['kerja1usaha']],
  ['kerja1_jumlah', 'Work Experience 1 · Employees', ['kerja1jumlah']],
  ['kerja1_atasan', 'Work Experience 1 · Supervisor', ['kerja1atasan']],
  ['kerja1_gaji', 'Work Experience 1 · Last Salary', ['kerja1gaji']],
  ['kerja1_alasan', 'Work Experience 1 · Reason for Leaving', ['kerja1alasan']],
  ['kerja2_perusahaan', 'Work Experience 2 · Company Name', ['kerja2perusahaan']],
  ['kerja2_periode_mulai', 'Work Experience 2 · Start', ['kerja2periodemulai']],
  ['kerja2_periode_selesai', 'Work Experience 2 · End', ['kerja2periodeselesai']],
  ['kerja2_jabatan', 'Work Experience 2 · Position', ['kerja2jabatan']],
  ['kerja2_usaha', 'Work Experience 2 · Industry', ['kerja2usaha']],
  ['kerja2_jumlah', 'Work Experience 2 · Employees', ['kerja2jumlah']],
  ['kerja2_atasan', 'Work Experience 2 · Supervisor', ['kerja2atasan']],
  ['kerja2_gaji', 'Work Experience 2 · Last Salary', ['kerja2gaji']],
  ['kerja2_alasan', 'Work Experience 2 · Reason for Leaving', ['kerja2alasan']],
  ['kerja3_perusahaan', 'Work Experience 3 · Company Name', ['kerja3perusahaan']],
  ['kerja3_periode_mulai', 'Work Experience 3 · Start', ['kerja3periodemulai']],
  ['kerja3_periode_selesai', 'Work Experience 3 · End', ['kerja3periodeselesai']],
  ['kerja3_jabatan', 'Work Experience 3 · Position', ['kerja3jabatan']],
  ['kerja3_usaha', 'Work Experience 3 · Industry', ['kerja3usaha']],
  ['kerja3_jumlah', 'Work Experience 3 · Employees', ['kerja3jumlah']],
  ['kerja3_atasan', 'Work Experience 3 · Supervisor', ['kerja3atasan']],
  ['kerja3_gaji', 'Work Experience 3 · Last Salary', ['kerja3gaji']],
  ['kerja3_alasan', 'Work Experience 3 · Reason for Leaving', ['kerja3alasan']],
  ['mulai_kerja', 'Available Start Date', ['mulaikerja']],
  ['gaji_harapan', 'Expected Salary', ['gajiharapan']],
  ['fasilitas_harapan', 'Expected Benefits', ['fasilitasharapan']],
  ['referensi1_nama', 'Emergency Contact Name', ['referensi1nama']],
  ['referensi1_alamat', 'Emergency Contact Address', ['referensi1alamat']],
  ['referensi1_telepon', 'Emergency Contact Phone', ['referensi1telepon']],
  ['referensi1_pekerjaan', 'Emergency Contact Occupation', ['referensi1pekerjaan']],
  ['referensi1_hubungan', 'Emergency Contact Relationship', ['referensi1hubungan']],
  ['referensi2_nama', 'Emergency Contact 2 · Name', ['referensi2nama']],
  ['referensi2_alamat', 'Emergency Contact 2 · Address', ['referensi2alamat']],
  ['referensi2_telepon', 'Emergency Contact 2 · Phone', ['referensi2telepon']],
  ['referensi2_pekerjaan', 'Emergency Contact 2 · Occupation', ['referensi2pekerjaan']],
  ['referensi2_hubungan', 'Emergency Contact 2 · Relationship', ['referensi2hubungan']],
  ['jawaban1', 'Company Knowledge', ['jawaban1']],
  ['jawaban2', 'Self Description', ['jawaban2']],
  ['jawaban3', 'Planned Contribution', ['jawaban3']],
  ['setuju', 'Declaration Agreement', ['setuju']],
  ['nama_terang', 'Signature Name', ['namaterang', 'tandatangandigital']],
  ['tanggal_persetujuan', 'Declaration Date', ['tanggalpersetujuan']]
];

export const CANDIDATE_IMPORT_HEADERS = [
  'Full Name',
  'NIK (16 Digits)',
  'Position',
  'Stage',
  'Source',
  'Submitted Date',
  ...CANDIDATE_STAGE2_COLUMN_DEFS.map(([, label]) => label)
];

export const CANDIDATE_IMPORT_SAMPLE_ROW = (() => {
  const sample = {
    'Full Name': 'Budi Santoso',
    'NIK (16 Digits)': '3514122006840004',
    Position: 'Spray',
    Stage: 'application_submitted',
    Source: 'Jobstreet',
    'Submitted Date': ''
  };
  for (const [, label] of CANDIDATE_STAGE2_COLUMN_DEFS) {
    sample[label] = '';
  }
  sample['Birth Place'] = 'Pasuruan';
  sample['Birth Date'] = '20-06-1994';
  sample.Gender = 'Laki-laki';
  sample.Religion = 'Islam';
  sample.Nationality = 'WNI';
  sample['ID Card Province'] = 'JAWA TIMUR';
  sample['ID Card City / Regency'] = 'PASURUAN';
  sample.District = 'Gempol';
  sample.Village = 'Randupitu';
  sample['Street / Hamlet'] = 'Dusun Randupitu';
  sample.RT = '002';
  sample.RW = '005';
  sample['Different Domicile'] = 'false';
  sample['Domicile Address'] = 'Ds. Randupitu RT 02 RW 05, Kec. Gempol, Kab. Pasuruan';
  sample['Phone / WhatsApp'] = '081234567891';
  sample.Email = 'budi.santoso@example.com';
  sample['Marital Status'] = 'Menikah';
  sample["Father's Name"] = 'Suharto';
  sample["Mother's Name"] = 'Siti Aminah';
  sample['Latest Education'] = 'SMK';
  sample['Work Experience 1 · Company Name'] = 'PT Karya Mandiri';
  sample['Work Experience 1 · Position'] = 'Operator Produksi';
  sample['Declaration Agreement'] = 'true';
  return sample;
})();

const CANDIDATE_IMPORT_HEADER_MAP = (() => {
  const map = {
    fullname: 'full_name',
    name: 'full_name',
    nama: 'full_name',
    namalengkap: 'full_name',
    applicant: 'full_name',
    nik: 'nik',
    nik16digits: 'nik',
    noktp: 'nik',
    ktp: 'nik',
    position: 'position',
    appliedposition: 'position',
    posisi: 'position',
    jabatan: 'position',
    stage: 'stage',
    tahap: 'stage',
    status: 'stage',
    source: 'source',
    sumber: 'source',
    sumberinfo: 'source',
    sumberinformasi: 'source',
    submitteddate: 'created_at',
    timestamp: 'created_at',
    createdat: 'created_at',
    tanggalmelamar: 'created_at',
    tglmelamar: 'created_at'
  };
  for (const [key, label, aliases] of CANDIDATE_STAGE2_COLUMN_DEFS) {
    map[normalizeHeaderKey(key)] = key;
    map[normalizeHeaderKey(label)] = key;
    for (const alias of aliases || []) {
      map[normalizeHeaderKey(alias)] = key;
    }
  }
  return map;
})();

const VALID_APPLICANT_STAGES = new Set([
  'application_submitted',
  'disc_completed',
  'stage4_pending',
  'os_sent',
  'hired',
  'rejected'
]);

function normalizeCandidateStageImport(raw) {
  const val = String(raw ?? '').trim().toLowerCase().replace(/\s+/g, '_');
  if (VALID_APPLICANT_STAGES.has(val)) return val;
  if (val.includes('disc')) return 'disc_completed';
  if (val.includes('hired') || val.includes('karyawan') || val.includes('accepted')) return 'hired';
  if (val.includes('reject') || val.includes('tolak')) return 'rejected';
  if (val.includes('os')) return 'os_sent';
  if (val.includes('interview') || val.includes('stage4')) return 'stage4_pending';
  return 'application_submitted';
}

function normalizeCandidateGenderCode(raw) {
  const genderRaw = String(raw ?? '').trim();
  if (!genderRaw) return '';
  if (/^l/i.test(genderRaw)) return 'L';
  if (/^(p|w|f)/i.test(genderRaw)) return 'P';
  return genderRaw;
}

function normalizeCandidateBoolImport(raw, defaultValue = false) {
  if (typeof raw === 'boolean') return raw;
  const val = String(raw ?? '').trim().toLowerCase();
  if (!val) return defaultValue;
  if (['true', 'yes', 'ya', '1', 'y'].includes(val)) return true;
  if (['false', 'no', 'tidak', '0', 'n'].includes(val)) return false;
  return defaultValue;
}

const CANDIDATE_DATE_FIELDS = new Set(['tanggal_lahir', 'mulai_kerja', 'tanggal_persetujuan']);
const CANDIDATE_GENDER_FIELDS = new Set([
  'gender', 'pasangan_lp', 'saudara2_lp', 'saudara3_lp', 'saudara4_lp', 'anak1_lp', 'anak2_lp', 'anak3_lp'
]);
const CANDIDATE_NUMERIC_FIELDS = new Set([
  'umur', 'tinggi', 'berat', 'ayah_umur', 'ibu_umur',
  'saudara_count', 'saudara2_umur', 'saudara3_umur', 'saudara4_umur',
  'pasangan_umur', 'anak_count', 'anak1_umur', 'anak2_umur', 'anak3_umur',
  'bahasa_count', 'kerja_count', 'kerja1_jumlah', 'kerja2_jumlah', 'kerja3_jumlah'
]);

export function parseCandidateImportRows(rawRows = []) {
  const rows = [];
  const errors = [];

  (rawRows || []).forEach((rawRow, idx) => {
    const mapped = {};
    for (const [key, val] of Object.entries(rawRow || {})) {
      const target = CANDIDATE_IMPORT_HEADER_MAP[normalizeHeaderKey(key)];
      if (target && (mapped[target] === undefined || String(mapped[target] ?? '').trim() === '')) {
        mapped[target] = val;
      }
    }

    const fullName = String(mapped.full_name ?? '').trim();
    const nikDigits = String(mapped.nik ?? '').replace(/\D/g, '');
    const position = String(mapped.position ?? '').trim();
    if (!fullName && !nikDigits && !position) return;

    if (!fullName) {
      errors.push(`Row ${idx + 2}: Full Name is required.`);
      return;
    }
    if (nikDigits.length !== 16) {
      errors.push(`Row ${idx + 2}: NIK must contain exactly 16 digits (${fullName}).`);
      return;
    }
    if (!position) {
      errors.push(`Row ${idx + 2}: Position is required (${fullName}).`);
      return;
    }

    const normalizeIdPhone = rawVal => {
      const rawPhone = String(rawVal ?? '').trim();
      const phoneDigits = rawPhone.replace(/\D/g, '');
      if (!phoneDigits) return rawPhone;
      return phoneDigits.startsWith('62')
        ? `0${phoneDigits.slice(2)}`
        : (phoneDigits.startsWith('8') ? `0${phoneDigits}` : phoneDigits);
    };
    const phone = normalizeIdPhone(mapped.telepon);
    const createdAtIso = parseSpreadsheetTimestampToIso(mapped.created_at);

    const stage = normalizeCandidateStageImport(mapped.stage);
    const sourceVal = String(mapped.source ?? '').trim() || 'Jobstreet';

    const appData = {
      nama: fullName,
      nik: nikDigits,
      posisi: position,
      sumber_info: sourceVal,
      sumber_informasi: sourceVal
    };

    for (const [fieldKey] of CANDIDATE_STAGE2_COLUMN_DEFS) {
      const rawVal = mapped[fieldKey];
      if (fieldKey === 'telepon') {
        appData.telepon = phone;
        continue;
      }
      if (fieldKey === 'referensi1_telepon' || fieldKey === 'referensi2_telepon') {
        appData[fieldKey] = normalizeIdPhone(rawVal);
        continue;
      }
      if (fieldKey === 'domisili_berbeda') {
        appData.domisili_berbeda = normalizeCandidateBoolImport(rawVal, false);
        continue;
      }
      if (fieldKey === 'setuju') {
        appData.setuju = normalizeCandidateBoolImport(rawVal, true);
        continue;
      }
      if (CANDIDATE_DATE_FIELDS.has(fieldKey)) {
        appData[fieldKey] = parseSpreadsheetDateToIso(rawVal) || String(rawVal ?? '').trim();
        continue;
      }
      if (CANDIDATE_GENDER_FIELDS.has(fieldKey)) {
        appData[fieldKey] = normalizeCandidateGenderCode(rawVal);
        continue;
      }
      if (CANDIDATE_NUMERIC_FIELDS.has(fieldKey)) {
        const cleanStr = String(rawVal ?? '').trim();
        if (!cleanStr) {
          appData[fieldKey] = '';
        } else {
          const num = Number(cleanStr.replace(/[^\d.-]/g, ''));
          appData[fieldKey] = Number.isFinite(num) ? num : cleanStr;
        }
        continue;
      }
      appData[fieldKey] = String(rawVal ?? '').trim();
    }

    const assembledAddress = [
      appData.alamat_jalan,
      (appData.alamat_rt || appData.alamat_rw) ? `RT ${appData.alamat_rt || '-'} RW ${appData.alamat_rw || '-'}` : '',
      appData.alamat_desa,
      appData.alamat_kecamatan ? `Kec. ${appData.alamat_kecamatan}` : '',
      appData.alamat_kota_nama,
      appData.alamat_provinsi,
      appData.alamat_kodepos
    ].filter(Boolean).join(', ');

    appData.alamat_asal = appData.alamat_asal || assembledAddress || appData.domisili || '';
    if (!appData.domisili && appData.alamat_asal) {
      appData.domisili = appData.alamat_asal;
    }
    if (!appData.tanggal_persetujuan && createdAtIso) {
      appData.tanggal_persetujuan = createdAtIso.slice(0, 10);
    }

    const rowOut = {
      full_name: fullName,
      nik: nikDigits,
      position,
      stage,
      application_data: appData
    };
    if (createdAtIso) rowOut.created_at = createdAtIso;
    rows.push(rowOut);
  });

  return { rows, errors };
}

export const DISC_IMPORT_HEADERS = [
  'NIK (16 Digits)',
  'Full Name',
  ...Array.from({ length: 24 }, (_, i) => [`Q${i + 1}_P`, `Q${i + 1}_K`]).flat()
];

export const DISC_IMPORT_SAMPLE_ROW = (() => {
  const sample = {
    'NIK (16 Digits)': '3514122006840004',
    'Full Name': 'Budi Santoso'
  };
  for (let i = 1; i <= 24; i++) {
    sample[`Q${i}_P`] = 'A';
    sample[`Q${i}_K`] = 'B';
  }
  return sample;
})();

function parseDiscChoiceIndex(raw) {
  if (raw === null || raw === undefined) return -1;
  const str = String(raw).trim().toUpperCase();
  if (!str) return -1;
  if (str === 'A' || str === '0') return 0;
  if (str === 'B' || str === '1') return 1;
  if (str === 'C' || str === '2') return 2;
  if (str === 'D' || str === '3') return 3;
  const num = Number(str);
  if (Number.isInteger(num) && num >= 1 && num <= 4) return num - 1;
  return -1;
}

export function parseDiscImportRows(rawRows = []) {
  const rows = [];
  const errors = [];

  (rawRows || []).forEach((rawRow, idx) => {
    const normalized = {};
    for (const [key, val] of Object.entries(rawRow || {})) {
      normalized[normalizeHeaderKey(key)] = val;
    }

    const rawNik = normalized.nik16digits ?? normalized.nik ?? normalized.noktp ?? normalized.ktp ?? '';
    const nikDigits = String(rawNik).replace(/\D/g, '');
    const fullName = String(normalized.fullname ?? normalized.name ?? normalized.nama ?? normalized.namalengkap ?? '').trim();

    if (!nikDigits && !fullName && !normalized.q1p && !normalized.answers) return;

    if (nikDigits.length !== 16) {
      errors.push(`Row ${idx + 2}: NIK must contain exactly 16 digits.`);
      return;
    }

    let answers = null;
    if (normalized.answers !== undefined && String(normalized.answers).trim() !== '') {
      try {
        const parsed = typeof normalized.answers === 'string' ? JSON.parse(normalized.answers) : normalized.answers;
        if (Array.isArray(parsed) && parsed.length === 24) {
          answers = parsed.map(item => ({
            most: parseDiscChoiceIndex(item?.most ?? item?.p ?? item?.P),
            least: parseDiscChoiceIndex(item?.least ?? item?.k ?? item?.K)
          }));
        }
      } catch {}
    }

    if (!answers) {
      answers = [];
      for (let q = 1; q <= 24; q++) {
        const rawMost = normalized[`q${q}p`] ?? normalized[`q${q}most`] ?? normalized[`p${q}`] ?? normalized[`soal${q}p`];
        const rawLeast = normalized[`q${q}k`] ?? normalized[`q${q}least`] ?? normalized[`k${q}`] ?? normalized[`soal${q}k`];
        answers.push({
          most: parseDiscChoiceIndex(rawMost),
          least: parseDiscChoiceIndex(rawLeast)
        });
      }
    }

    const completedAtIso = parseSpreadsheetTimestampToIso(
      normalized.completeddate ?? normalized.completedat ?? normalized.timestamp ?? normalized.tanggal ?? normalized.tanggaltes
    );

    try {
      const result = computeDisc(answers);
      const rowOut = {
        nik: nikDigits,
        full_name: fullName,
        answers,
        result
      };
      if (completedAtIso) rowOut.completed_at = completedAtIso;
      rows.push(rowOut);
    } catch (err) {
      errors.push(`Row ${idx + 2} (${nikDigits}): ${err.message || 'Invalid DISC answers.'}`);
    }
  });

  return { rows, errors };
}

export function buildTrackingExportRows(rows = []) {
  return (rows || []).map((row, idx) => {
    const formSubmitted = row.formSubmittedDate
      ? formatDmyDash(row.formSubmittedDate)
      : (row.formSubmitted ? 'Submitted' : '-');
    const hrTestLabel = row.hrTestLabel || (row.hrTestDone ? 'DISC Completed' : '');
    const hrTest = hrTestLabel
      ? (row.hrTestDate ? `${hrTestLabel} (${formatDmyDash(row.hrTestDate)})` : hrTestLabel)
      : (row.discTrait ? `${row.discTrait}${row.discPattern ? ` (${row.discPattern})` : ''}` : '-');
    const fmtStage = cell => cell ? `${cell.decision || ''}${cell.date ? ` (${formatDmyDash(cell.date)})` : ''}`.trim() : '-';

    return {
      No: idx + 1,
      'Candidate Name': row.name || row.fullName || '',
      Position: row.position || '',
      Source: row.inviteSource || row.source || '',
      'Invite Status': row.inviteStatus || row.inviteNote || '',
      'Invite Date': (row.inviteDate || row.invitedAt) ? formatDmyDash(row.inviteDate || row.invitedAt) : '',
      'Form Submitted': formSubmitted,
      'HR Test (DISC)': hrTest,
      'HR Interview 1': fmtStage(row.hr1),
      'HR Interview 2': fmtStage(row.hr2),
      'User Interview 1': fmtStage(row.user1),
      'User Interview 2': fmtStage(row.user2),
      'Final Interview': row.finalInt ? fmtStage(row.finalInt) : (row.finalRow?.final_decision || '-'),
      Decision: row.decision || row.progress?.label || '',
      'Rejection Reason': row.rejectionReason || row.finalRow?.rejection_reason || '',
      'Decision Date': row.decisionDate ? formatDmyDash(row.decisionDate) : '',
      'Join Date': row.joinDate
        ? formatDmyDash(row.joinDate)
        : (row.finalRow?.contract_start_date ? formatDmyDash(row.finalRow.contract_start_date) : '')
    };
  });
}

export function buildConclusionExportRows(summary = {}) {
  if (Array.isArray(summary.rows)) {
    const mapped = summary.rows.map(r => ({
      No: r.no,
      Position: r.position || '',
      'CV Screening': r.cvScreeningCount || 0,
      Invited: r.invitedCount || 0,
      'HR Test': r.hrTestCount || 0,
      'HR Interview': r.hrInterviewCount || 0,
      'User Interview': r.userInterviewCount || 0,
      'Final Interview': r.finalInterviewCount || 0,
      Accepted: r.acceptedCount || 0
    }));
    if (summary.totals) {
      mapped.push({
        No: 'TOTAL',
        Position: 'All Positions',
        'CV Screening': summary.totals.cvScreeningCount || 0,
        Invited: summary.totals.invitedCount || 0,
        'HR Test': summary.totals.hrTestCount || 0,
        'HR Interview': summary.totals.hrInterviewCount || 0,
        'User Interview': summary.totals.userInterviewCount || 0,
        'Final Interview': summary.totals.finalInterviewCount || 0,
        Accepted: summary.totals.acceptedCount || 0
      });
    }
    return mapped;
  }

  return (summary.categories || []).map(cat => ({
    Category: cat.label,
    Count: cat.count,
    Share: summary.totalCandidates > 0
      ? `${Math.round((cat.count / summary.totalCandidates) * 100)}%`
      : '0%'
  }));
}

export function paginateRows(rows = [], page = 1, pageSize = 'all') {
  const list = Array.isArray(rows) ? rows : [];
  const totalItems = list.length;
  if (pageSize === 'all' || String(pageSize).toLowerCase() === 'all' || Number(pageSize) <= 0) {
    return {
      items: list,
      totalItems,
      page: 1,
      pageSize: 'all',
      totalPages: 1,
      startIndex: totalItems ? 1 : 0,
      endIndex: totalItems
    };
  }
  const size = Math.max(1, Number.parseInt(pageSize, 10) || 50);
  const totalPages = Math.max(1, Math.ceil(totalItems / size));
  const safePage = Math.min(Math.max(1, Number.parseInt(page, 10) || 1), totalPages);
  const offset = (safePage - 1) * size;
  const items = list.slice(offset, offset + size);
  return {
    items,
    totalItems,
    page: safePage,
    pageSize: size,
    totalPages,
    startIndex: totalItems ? offset + 1 : 0,
    endIndex: offset + items.length
  };
}

export function preserveCaretCurrencyValue(rawValue = '', selectionStart = null) {
  const raw = String(rawValue ?? '');
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) {
    return { formatted: '', digits: '', caretPos: 0 };
  }
  const formatted = Number(digits).toLocaleString('id-ID');
  if (selectionStart === null || selectionStart === undefined || !Number.isFinite(Number(selectionStart))) {
    return { formatted, digits, caretPos: formatted.length };
  }
  const clampedStart = Math.max(0, Math.min(raw.length, Number(selectionStart)));
  let digitsBeforeCaret = 0;
  for (let i = 0; i < clampedStart; i++) {
    if (/\d/.test(raw[i])) digitsBeforeCaret += 1;
  }
  if (digitsBeforeCaret <= 0) {
    return { formatted, digits, caretPos: 0 };
  }
  let seen = 0;
  let caretPos = formatted.length;
  for (let i = 0; i < formatted.length; i++) {
    if (/\d/.test(formatted[i])) {
      seen += 1;
      if (seen === digitsBeforeCaret) {
        caretPos = i + 1;
        break;
      }
    }
  }
  return { formatted, digits, caretPos };
}

export function normalizeEmployeeRecordUppercase(emp = {}) {
  const clean = v => (v === null || v === undefined ? v : String(v).trim().replace(/\s+/g, ' '));
  const up = v => (v === null || v === undefined ? v : clean(v).toUpperCase());
  const upOpt = v => (v === null || v === undefined || clean(v) === '' ? v : up(v));
  const properOpt = v => (v === null || v === undefined || clean(v) === '' ? v : toProperCase(clean(v)));
  const genderOpt = v => (v === null || v === undefined || clean(v) === '' ? v : normalizeEmployeeGender(clean(v)));
  const out = { ...emp };
  if ('employee_no' in out) out.employee_no = up(out.employee_no || '');
  if ('full_name' in out) out.full_name = up(out.full_name || '');
  if ('department' in out) out.department = up(out.department || '');
  if ('position' in out) out.position = up(out.position || '');
  if ('address' in out) out.address = clean(out.address || '') ? toProperCase(clean(out.address || '')) : '';
  if ('birth_place' in out) out.birth_place = properOpt(out.birth_place);
  if ('education' in out) out.education = upOpt(out.education);
  if ('gender' in out) out.gender = genderOpt(out.gender);
  if ('religion' in out) out.religion = properOpt(out.religion);
  if ('notes' in out) out.notes = clean(out.notes);
  if ('employment_status' in out) out.employment_status = up(out.employment_status || 'KONTRAK');
  if ('home_base' in out) out.home_base = normalizeHomeBase(out.home_base || 'PASURUAN');
  if ('company_entity' in out) out.company_entity = normalizeCompanyEntity(out.company_entity || 'MITRA');
  return out;
}

export const normalizeEmployeeRecordCasing = normalizeEmployeeRecordUppercase;

export function findStage1LeadById(rows = [], targetId = '') {
  const key = String(targetId ?? '').trim();
  if (!key || !Array.isArray(rows)) return null;
  return rows.find(item => item && String(item.id ?? '').trim() === key) || null;
}

export async function deleteStage1LeadRemote(supabaseClient, record) {
  if (!supabaseClient) {
    throw new Error('Koneksi database Supabase tidak tersedia.');
  }
  const id = record?.id;
  if (id === null || id === undefined || String(id).trim() === '') {
    throw new Error('ID Lead Register tidak valid.');
  }

  let deletedViaRpc = false;
  let directError = null;
  let directCount = 0;

  try {
    const res = await supabaseClient
      .from('candidate_stage1_applications')
      .delete()
      .eq('id', id)
      .select('id');
    directError = res?.error || null;
    if (!directError && Array.isArray(res?.data)) {
      directCount = res.data.length;
    }
  } catch (err) {
    directError = err;
  }

  if (directError || directCount === 0) {
    const rpcRes = await supabaseClient.rpc('delete_stage1_application', { p_id: String(id) });
    if (rpcRes?.error) {
      if (directError) throw directError;
      const rpcMsg = String(rpcRes.error?.message || '').toLowerCase();
      if (rpcMsg.includes('delete_stage1_application') && (rpcMsg.includes('could not find') || rpcMsg.includes('does not exist'))) {
        throw new Error('Penghapusan Lead Register ditolak oleh aturan database (0 baris terhapus). Jalankan migrasi SQL terbaru database/migrations/20261126_hrga_v11_stage1_delete_rls.sql di Supabase SQL Editor.');
      }
      throw rpcRes.error;
    }
    const rpcDeleted = typeof rpcRes?.data === 'number'
      ? rpcRes.data
      : (rpcRes?.data === true ? 1 : Number(rpcRes?.data || 0));
    if (rpcDeleted <= 0) {
      if (directError) throw directError;
      throw new Error('Data Lead Register tidak dapat dihapus di database (0 baris terhapus). Jalankan database/migrations/20261126_hrga_v11_stage1_delete_rls.sql di Supabase SQL Editor atau muat ulang data.');
    }
    deletedViaRpc = true;
  }

  const cvPath = String(record?.cv_path || '').trim();
  if (cvPath && !cvPath.startsWith('demo-cv/') && typeof supabaseClient.storage?.from === 'function') {
    try {
      await supabaseClient.storage.from('candidate-stage1-cv').remove([cvPath]);
    } catch {}
  }

  return { deleted: true, viaRpc: deletedViaRpc };
}

export function getLocalTodayIso(now = new Date()) {
  const dt = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalCurrentMonthKey(now = new Date()) {
  return getLocalTodayIso(now).slice(0, 7);
}

const MONTH_NAMES_ID_FULL = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

export function getMonthDateBounds(monthKey = '', now = new Date()) {
  const raw = String(monthKey || '').trim().toLowerCase();
  if (raw === 'all' || raw === '') {
    return { monthKey: 'all', startDate: '', endDate: '', lastDay: 0 };
  }
  const match = raw.match(/^(\d{4})-(\d{2})$/);
  const effective = match ? raw : getLocalCurrentMonthKey(now);
  const [, yStr, mStr] = effective.match(/^(\d{4})-(\d{2})$/);
  const year = Number(yStr);
  const month = Number(mStr);
  if (!year || month < 1 || month > 12) {
    return { monthKey: 'all', startDate: '', endDate: '', lastDay: 0 };
  }
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const ym = `${yStr}-${mStr}`;
  return {
    monthKey: ym,
    startDate: `${ym}-01`,
    endDate: `${ym}-${String(lastDay).padStart(2, '0')}`,
    lastDay
  };
}

export function formatMonthPeriodOptionLabel(monthKey = '') {
  const raw = String(monthKey || '').trim().toLowerCase();
  if (!raw || raw === 'all') return 'All Periode';
  const match = raw.match(/^(\d{4})-(\d{2})$/);
  if (!match) return raw;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return raw;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthName = MONTH_NAMES_ID_FULL[month - 1] || match[2];
  return `${monthName} ${year} (1–${lastDay})`;
}

export function collectAvailableMonthKeys(dateValues = [], currentMonth = getLocalCurrentMonthKey()) {
  const set = new Set();
  if (/^\d{4}-\d{2}$/.test(String(currentMonth || ''))) {
    set.add(String(currentMonth));
  }
  for (const val of (dateValues || [])) {
    const iso = normalizeIsoDateOnly(val);
    if (iso && iso.length >= 7) {
      const ym = iso.slice(0, 7);
      const m = Number(ym.slice(5, 7));
      if (m >= 1 && m <= 12) set.add(ym);
    }
  }
  return [...set].sort((a, b) => b.localeCompare(a));
}

export function detectMonthKeyFromDateRange({ startDate = '', endDate = '' } = {}) {
  const from = normalizeIsoDateOnly(startDate);
  const to = normalizeIsoDateOnly(endDate);
  if (!from && !to) return 'all';
  if (from && to && from.slice(0, 7) === to.slice(0, 7)) {
    const bounds = getMonthDateBounds(from.slice(0, 7));
    if (from === bounds.startDate && to === bounds.endDate) {
      return bounds.monthKey;
    }
  }
  return 'custom';
}

export function filterRecordsByMonthPeriod(rows = [], monthKey = 'all', getDateFn = r => r?.created_at) {
  const list = Array.isArray(rows) ? rows : [];
  const raw = String(monthKey || '').trim().toLowerCase();
  if (!raw || raw === 'all') return list;
  if (!/^\d{4}-\d{2}$/.test(raw)) return list;
  return list.filter(row => {
    const val = getDateFn(row);
    if (!val) return false;
    const str = typeof val === 'string' ? val.trim() : '';
    if (str.length >= 7 && str[4] === '-' && /^\d{4}-\d{2}/.test(str)) {
      return str.slice(0, 7) === raw;
    }
    const iso = normalizeIsoDateOnly(val);
    return iso.slice(0, 7) === raw;
  });
}

export function getCurrentDriverHalfPeriod(now = new Date()) {
  const dt = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  return dt.getDate() <= 15 ? 'P1' : 'P2';
}

const _qaLabelMapCache = new WeakMap();
const _QA_NULL_KEY = {};
const _QA_EMPTY_ARR = [];

function getMemoizedQaLabelMap(applySchema, vacancies, posLc) {
  const schemaKey = applySchema && typeof applySchema === 'object' ? applySchema : _QA_NULL_KEY;
  const vacKey = Array.isArray(vacancies) ? vacancies : _QA_EMPTY_ARR;
  let byVac = _qaLabelMapCache.get(schemaKey);
  if (!byVac) {
    byVac = new WeakMap();
    _qaLabelMapCache.set(schemaKey, byVac);
  }
  const vacSig = `${vacKey.length}:${Array.isArray(applySchema?.fields) ? applySchema.fields.length : 0}`;
  let entry = byVac.get(vacKey);
  if (!entry || entry.sig !== vacSig) {
    entry = { sig: vacSig, byPos: new Map() };
    byVac.set(vacKey, entry);
  }
  let cached = entry.byPos.get(posLc);
  if (cached) return cached;

  const questionLabelMap = new Map();
  if (Array.isArray(applySchema?.fields)) {
    for (const f of applySchema.fields) {
      if (f?.id && f?.label) questionLabelMap.set(String(f.id), String(f.label));
    }
  }
  const matchedVac = vacKey.find(v => String(v?.name || '').trim().toLowerCase() === posLc);
  if (Array.isArray(matchedVac?.questions)) {
    for (const q of matchedVac.questions) {
      if (q?.id && q?.label) questionLabelMap.set(String(q.id), String(q.label));
    }
  }
  for (const vac of vacKey) {
    for (const q of (Array.isArray(vac?.questions) ? vac.questions : [])) {
      if (q?.id && q?.label && !questionLabelMap.has(String(q.id))) {
        questionLabelMap.set(String(q.id), String(q.label));
      }
    }
  }
  entry.byPos.set(posLc, questionLabelMap);
  return questionLabelMap;
}

export function buildLeadRegisterQaItems(lead = {}, { vacancies = [], applySchema = null, scoringConfig = null, scoring = null } = {}) {
  const safeLead = lead && typeof lead === 'object' ? lead : {};
  const exp = safeLead.experience_details && typeof safeLead.experience_details === 'object'
    ? safeLead.experience_details
    : {};

  const liveScoring = scoring && typeof scoring === 'object'
    ? scoring
    : (Array.isArray(vacancies) && vacancies.length
      ? recalculateLeadScore(safeLead, vacancies, scoringConfig)
      : null);
  const activeScoring = liveScoring || (exp._scoring && typeof exp._scoring === 'object' ? exp._scoring : null);

  const posLc = String(safeLead.position || '').trim().toLowerCase();
  const questionLabelMap = getMemoizedQaLabelMap(applySchema, vacancies, posLc);

  const formatAnswer = val => {
    if (Array.isArray(val)) return val.map(x => String(x ?? '').trim()).filter(Boolean).join(', ');
    if (val && typeof val === 'object') return JSON.stringify(val);
    return String(val ?? '').trim();
  };
  const humanizeKey = key => String(key || '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, ch => ch.toUpperCase());

  const pairs = [];
  const seenQuestions = new Set();
  const pushPair = (question, answer, meta = {}) => {
    const qText = String(question || '').trim();
    const aText = formatAnswer(answer);
    if (!qText || !aText) return;
    const normQ = qText.toLowerCase();
    if (seenQuestions.has(normQ)) return;
    seenQuestions.add(normQ);
    pairs.push({
      question: qText,
      answer: aText,
      points: meta.points ?? null,
      maxPoints: meta.maxPoints ?? null
    });
  };

  if (safeLead.position) pushPair('Posisi yang dilamar', safeLead.position);
  if (safeLead.source || exp.sumber_informasi) {
    pushPair('Sumber Informasi', safeLead.source || exp.sumber_informasi);
  }
  const locText = [String(safeLead.city || '').trim(), String(safeLead.district || '').trim()]
    .filter(Boolean)
    .join(' — ');
  if (locText) {
    const hasLocScore = activeScoring && Number.isFinite(Number(activeScoring.maxLocationScore)) && Number(activeScoring.maxLocationScore) > 0;
    pushPair('Tempat tinggal saat ini', locText, hasLocScore ? {
      points: Number(activeScoring.locationScore || 0),
      maxPoints: Number(activeScoring.maxLocationScore || 0)
    } : {});
  }
  if (safeLead.whatsapp) pushPair('Nomor WhatsApp aktif', safeLead.whatsapp);

  const coveredKeys = new Set(['_scoring', 'sumber_informasi', 'position', 'infoSource', 'name', 'location', 'whatsapp']);
  const breakdown = Array.isArray(activeScoring?.questionBreakdown) ? activeScoring.questionBreakdown : [];
  for (const item of breakdown) {
    if (!item) continue;
    const key = String(item.id || '').trim();
    if (key) coveredKeys.add(key);
    const label = String(item.label || questionLabelMap.get(key) || humanizeKey(key)).trim();
    const ptsVal = item.points !== undefined && item.points !== null ? item.points : item.score;
    pushPair(label, item.answer, {
      points: Number.isFinite(Number(ptsVal)) ? Number(ptsVal) : null,
      maxPoints: Number.isFinite(Number(item.maxPoints)) ? Number(item.maxPoints) : null
    });
  }

  for (const [k, v] of Object.entries(exp)) {
    if (coveredKeys.has(k)) continue;
    const label = questionLabelMap.get(k) || humanizeKey(k);
    pushPair(label, v);
  }

  const scoreSummary = activeScoring && activeScoring.totalScore !== undefined
    ? {
        totalScore: Number(activeScoring.totalScore || 0),
        maxScore: Number(activeScoring.maxScore || 0),
        percentageScore: Number(activeScoring.percentageScore ?? (Number(activeScoring.maxScore) > 0 ? Math.round((Number(activeScoring.totalScore || 0) / Number(activeScoring.maxScore)) * 100) : 0)),
        recommended: Boolean(activeScoring.recommended)
      }
    : null;

  return { pairs, scoreSummary };
}

export function extractLeadQaAnswers(lead = {}, options = {}) {
  const { pairs } = buildLeadRegisterQaItems(lead, options);
  const metaLabels = new Set([
    'posisi yang dilamar',
    'sumber informasi',
    'tempat tinggal saat ini',
    'nomor whatsapp aktif'
  ]);
  return pairs.filter(item => !metaLabels.has(String(item.question || '').trim().toLowerCase()));
}

export const PORTAL_MENU_GROUPS = [
  {
    id: 'general',
    label: 'General',
    items: [
      { view: 'dashboard', label: 'Dashboard' },
      { view: 'paPortal', label: 'Portal /PA (Penilaian Departemen)' }
    ]
  },
  {
    id: 'recruitment',
    label: 'Recruitment',
    items: [
      { view: 'invited', label: 'Invited' },
      { view: 'stage1', label: 'Lead Register' },
      { view: 'stage2', label: 'Candidate List' },
      { view: 'stage3', label: 'DISC Assessment' },
      { view: 'interview', label: 'Interview' },
      { view: 'tracking', label: 'Tracking & Report' },
      { view: 'print', label: 'Application Print' }
    ]
  },
  {
    id: 'attendance',
    label: 'Attendance & HR',
    items: [
      { view: 'employees', label: 'Staff · Employee Directory' },
      { view: 'contracts', label: 'Staff · Contracts' },
      { view: 'attendanceStaffLeave', label: 'Staff · Annual Leave' },
      { view: 'attendanceUpload', label: 'Staff · Attendance Upload' },
      { view: 'attendanceStaffManagement', label: 'Staff · Attendance Management' },
      { view: 'attendanceStaffReports', label: 'Staff · Reports' },
      { view: 'performanceAppraisal', label: 'Staff · Performance Appraisal' },
      { view: 'employeeAssistance', label: 'Staff · Employee Asistance' },
      { view: 'attendanceDriverSchedule', label: 'Drivers · Manual Schedule' },
      { view: 'attendanceDriverManagement', label: 'Drivers · Attendance Management' },
      { view: 'attendanceDriverReports', label: 'Drivers · Reports' }
    ]
  },
  {
    id: 'vehicle',
    label: 'Vehicle Management',
    items: [
      { view: 'vehicleDatabase', label: 'Vehicle Database' },
      { view: 'vehicleExpenses', label: 'Vehicle Expenses' },
      { view: 'vehicleReports', label: 'Vehicle Reports' }
    ]
  },
  {
    id: 'stationery',
    label: 'Stationery & ATK',
    items: [
      { view: 'stationeryInput', label: 'Stock Movement Input' },
      { view: 'stationeryStock', label: 'Report ATK' },
      { view: 'stationeryReports', label: 'Purchase Plan Suggestion' }
    ]
  },
  {
    id: 'access',
    label: 'System Settings',
    items: [
      { view: 'contractSettings', label: 'Contract Settings' },
      { view: 'recruitmentSettings', label: 'Recruitment Settings' },
      { view: 'opsSettings', label: 'Operations & Formulas' },
      { view: 'stationeryMaterials', label: 'Material Management' },
      { view: 'attendanceCalendar', label: 'Calendar Settings' },
      { view: 'attendanceStaffHoliday', label: 'Conditional Holiday Schedule' },
      { view: 'systemImport', label: 'Data Import' }
    ]
  }
];

export const ALL_CONFIGURABLE_MENU_VIEWS = PORTAL_MENU_GROUPS.flatMap(g => g.items.map(it => it.view));

const ALL_CONFIGURABLE_MENU_SET = new Set(ALL_CONFIGURABLE_MENU_VIEWS);

export const STANDARD_DEFAULT_MENU_VIEWS = PORTAL_MENU_GROUPS
  .filter(g => g.id !== 'access')
  .flatMap(g => g.items.map(it => it.view));

export function getUserMenuPermissionKey(account = {}) {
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

export function normalizeUserMenuPermissions(raw = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [rawKey, rawList] of Object.entries(raw)) {
    const key = normalizeLoginIdentifier(rawKey);
    if (!key || !Array.isArray(rawList)) continue;
    const seen = new Set();
    const cleaned = [];
    for (const v of rawList) {
      const view = String(v || '').trim();
      if (ALL_CONFIGURABLE_MENU_SET.has(view) && !seen.has(view)) {
        seen.add(view);
        cleaned.push(view);
      }
    }
    out[key] = cleaned;
  }
  return out;
}

export function getStoredViewsForUser(user = {}, permMap = {}) {
  const normalizedMap = normalizeUserMenuPermissions(permMap);
  const candidateKeys = [
    normalizeLoginIdentifier(user?.employee_nik || user?.employeeNik || ''),
    normalizeLoginIdentifier(user?.username || ''),
    normalizeLoginIdentifier(user?.userId || user?.id || '')
  ].filter(Boolean);

  for (const key of candidateKeys) {
    if (Object.prototype.hasOwnProperty.call(normalizedMap, key)) {
      return normalizedMap[key];
    }
  }
  return null;
}

export function resolveAllowedViewsForProfile(profile = {}, permMap = {}) {
  if (isRootAdminAccount(profile)) {
    return new Set([...ALL_CONFIGURABLE_MENU_VIEWS, 'userManagement']);
  }
  const explicit = getStoredViewsForUser(profile, permMap);
  if (Array.isArray(explicit)) {
    if (explicit.length > 0) return new Set(explicit);
    return new Set(['dashboard']);
  }
  return new Set(STANDARD_DEFAULT_MENU_VIEWS);
}

export function isViewAllowedForProfile(view = '', profile = {}, permMap = {}) {
  const canonical = view === 'settings' ? 'recruitmentSettings' : String(view || '').trim();
  if (!canonical) return false;
  if (canonical === 'userManagement') return isRootAdminAccount(profile);
  const allowed = resolveAllowedViewsForProfile(profile, permMap);
  return allowed.has(canonical);
}

export function normalizeUserPaScopes(raw = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [rawKey, val] of Object.entries(raw)) {
    const key = normalizeLoginIdentifier(rawKey);
    if (!key || !val || typeof val !== 'object') continue;
    const seen = new Set();
    const departments = [];
    for (const d of (Array.isArray(val.departments) ? val.departments : [])) {
      const clean = String(d || '').trim().replace(/\s+/g, ' ').toUpperCase();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        departments.push(clean);
      }
    }
    const seenNiks = new Set();
    const employeeNiks = [];
    for (const n of (Array.isArray(val.employeeNiks) ? val.employeeNiks : [])) {
      const cleanNik = String(n || '').trim().replace(/\s+/g, '').toUpperCase();
      if (cleanNik && !seenNiks.has(cleanNik)) {
        seenNiks.add(cleanNik);
        employeeNiks.push(cleanNik);
      }
    }
    out[key] = {
      enabled: val.enabled !== false,
      allDepartments: Boolean(val.allDepartments),
      paOnly: Boolean(val.paOnly),
      departments,
      employeeNiks
    };
  }
  return out;
}

export function getStoredPaScopeForUser(user = {}, scopeMap = {}) {
  const normalizedMap = normalizeUserPaScopes(scopeMap);
  const candidateKeys = [
    normalizeLoginIdentifier(user?.employee_nik || user?.employeeNik || ''),
    normalizeLoginIdentifier(user?.username || ''),
    normalizeLoginIdentifier(user?.userId || user?.id || '')
  ].filter(Boolean);
  for (const key of candidateKeys) {
    if (Object.prototype.hasOwnProperty.call(normalizedMap, key)) {
      return normalizedMap[key];
    }
  }
  return null;
}

export function resolvePaScopeForProfile(profile = {}, permMap = {}, scopeMap = {}) {
  if (isRootAdminAccount(profile)) {
    return { allowed: true, allDepartments: true, paOnly: false, departments: [], employeeNiks: [] };
  }
  const allowedViews = resolveAllowedViewsForProfile(profile, permMap);
  const explicitScope = getStoredPaScopeForUser(profile, scopeMap);
  const hasFullHrPa = allowedViews.has('performanceAppraisal');
  const hasPaPortal = allowedViews.has('paPortal') || Boolean(explicitScope?.enabled);
  const nonGeneralViews = [...allowedViews].filter(v => v !== 'paPortal' && v !== 'dashboard');
  const paOnly = Boolean(explicitScope?.paOnly) || (hasPaPortal && nonGeneralViews.length === 0 && !allowedViews.has('dashboard'));

  if (hasFullHrPa && (!explicitScope || explicitScope.allDepartments || (!explicitScope.departments.length && !explicitScope.employeeNiks.length))) {
    return { allowed: true, allDepartments: true, paOnly: false, departments: [], employeeNiks: [] };
  }
  if (explicitScope) {
    return {
      allowed: hasPaPortal || hasFullHrPa,
      allDepartments: Boolean(explicitScope.allDepartments) || explicitScope.departments.includes('*'),
      paOnly,
      departments: explicitScope.departments,
      employeeNiks: explicitScope.employeeNiks || []
    };
  }
  return {
    allowed: hasPaPortal || hasFullHrPa,
    allDepartments: hasFullHrPa,
    paOnly,
    departments: [],
    employeeNiks: []
  };
}








