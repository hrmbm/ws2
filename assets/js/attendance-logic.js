// Pure Attendance Normalization, Upload Deduplication, Cuti, Directory Delta & Staff Payroll Attendance Logic
import {
  DEFAULT_OPS_SETTINGS,
  STAFF_ATTENDANCE_CODE_ORDER,
  DEFAULT_STAFF_CODEBOOK,
  normalizeOpsSettings,
  calculateEkstraMeal,
  calculateEkstraMealUnits,
  formatStaffMealCellBadge
} from './ops-settings-logic.js';
import {
  normalizeCompanyEntity,
  isReholzCompanyEntity,
  normalizeHomeBase,
  isEmployeeActive,
  parseExternalDateToIso,
  formatDmyDash
} from './workspace-logic.js';

export {
  normalizeCompanyEntity,
  isReholzCompanyEntity,
  normalizeHomeBase,
  isEmployeeActive,
  STAFF_ATTENDANCE_CODE_ORDER,
  DEFAULT_STAFF_CODEBOOK,
  calculateEkstraMealUnits,
  formatStaffMealCellBadge
};

export function normKey(v = '') {
  return String(v || '').trim().replace(/\s+/g, ' ').toUpperCase();
}

export function compactNik(v = '') {
  return String(v || '').trim().replace(/\s+/g, '').toUpperCase();
}

export function pad2(n) {
  return String(Math.trunc(Number(n) || 0)).padStart(2, '0');
}

export function excelSerialToIsoDate(serial, { minYear = 1900, maxYear = 2100 } = {}) {
  const n = Number(serial);
  if (!Number.isFinite(n) || n < 1000 || n > 100000) return null;
  // Excel epoch: 1899-12-30 in UTC to avoid TZ drift
  const wholeDays = Math.floor(n + 1e-6);
  const ms = Date.UTC(1899, 11, 30) + wholeDays * 86400000;
  const d = new Date(ms);
  const yyyy = d.getUTCFullYear();
  if (yyyy < minYear || yyyy > maxYear) return null;
  return `${yyyy}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function parseExcelOrTextDate(raw) {
  return parseExternalDateToIso(raw, { allowExcelSerial: true });
}

function buildValidCalendarIso(year, month, day, { minYear = 1900, maxYear = 2199 } = {}) {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  if (y < minYear || y > maxYear || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const utc = new Date(Date.UTC(y, m - 1, d));
  if (utc.getUTCFullYear() !== y || utc.getUTCMonth() !== m - 1 || utc.getUTCDate() !== d) {
    return null;
  }
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

export function parseAttendanceDateTime(raw, { minYear = 2000, maxYear = 2100, preferDmy = false } = {}) {
  if (raw === null || raw === undefined || raw === '') return null;
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return null;
    const yyyy = raw.getUTCFullYear();
    if (yyyy < minYear || yyyy > maxYear) return null;
    const iso = buildValidCalendarIso(yyyy, raw.getUTCMonth() + 1, raw.getUTCDate(), { minYear, maxYear });
    if (!iso) return null;
    return {
      date: iso,
      time: `${pad2(raw.getUTCHours())}:${pad2(raw.getUTCMinutes())}:${pad2(raw.getUTCSeconds())}`
    };
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const totalSeconds = Math.round(raw * 86400);
    const wholeDays = Math.floor(totalSeconds / 86400);
    const secOfDay = ((totalSeconds % 86400) + 86400) % 86400;
    const isoDate = excelSerialToIsoDate(wholeDays, { minYear, maxYear });
    if (!isoDate) return null;
    const hh = Math.floor(secOfDay / 3600);
    const mm = Math.floor((secOfDay % 3600) / 60);
    const ss = secOfDay % 60;
    return { date: isoDate, time: `${pad2(hh)}:${pad2(mm)}:${pad2(ss)}` };
  }

  const str = String(raw).trim();
  if (!str || str === '-' || str === '—' || /^#(REF|VALUE|NAME|DIV|N\/A)/i.test(str)) return null;

  // Slash format M/D/YYYY or D/M/YYYY h:mm[:ss] [AM|PM] (sheet-level preferDmy resolves ambiguous 01..12 dates)
  const slashMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*(AM|PM)?$/i);
  if (slashMatch) {
    const p1 = Number(slashMatch[1]);
    const p2 = Number(slashMatch[2]);
    const yyyy = Number(slashMatch[3]);
    let hh = Number(slashMatch[4]);
    const mm = Number(slashMatch[5]);
    const ss = Number(slashMatch[6] || 0);
    const ampm = (slashMatch[7] || '').toUpperCase();
    if (ampm === 'PM') {
      if (hh < 1 || hh > 12) return null;
      if (hh < 12) hh += 12;
    } else if (ampm === 'AM') {
      if (hh < 1 || hh > 12) return null;
      if (hh === 12) hh = 0;
    }
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) return null;
    let month = p1;
    let day = p2;
    if (p1 > 12 && p2 <= 12) {
      day = p1;
      month = p2;
    } else if (p2 > 12 && p1 <= 12) {
      month = p1;
      day = p2;
    } else if (preferDmy && !ampm) {
      day = p1;
      month = p2;
    }
    const isoDate = buildValidCalendarIso(yyyy, month, day, { minYear, maxYear });
    if (!isoDate) return null;
    return {
      date: isoDate,
      time: `${pad2(hh)}:${pad2(mm)}:${pad2(ss)}`
    };
  }

  // ISO style YYYY-MM-DD [T| ]HH:mm[:ss][.sss][AM|PM][Z|offset]
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s]+(\d{1,2})[:.](\d{2})(?:[:.](\d{2})(?:\.\d+)?)?\s*(AM|PM)?(?:\s*(?:Z|[+-]\d{2}:?\d{2}))?)?$/i);
  if (isoMatch) {
    const isoDate = buildValidCalendarIso(isoMatch[1], isoMatch[2], isoMatch[3], { minYear, maxYear });
    if (!isoDate) return null;
    if (isoMatch[4] === undefined) {
      return { date: isoDate, time: '' };
    }
    let hh = Number(isoMatch[4]);
    const mm = Number(isoMatch[5]);
    const ss = Number(isoMatch[6] || 0);
    const ampm = (isoMatch[7] || '').toUpperCase();
    if (ampm === 'PM') {
      if (hh < 1 || hh > 12) return null;
      if (hh < 12) hh += 12;
    } else if (ampm === 'AM') {
      if (hh < 1 || hh > 12) return null;
      if (hh === 12) hh = 0;
    }
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) return null;
    return { date: isoDate, time: `${pad2(hh)}:${pad2(mm)}:${pad2(ss)}` };
  }

  // DD-MM-YYYY or DD/MM/YYYY HH:mm[:ss] [AM|PM]
  const dmyMatch = str.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*(AM|PM)?$/i);
  if (dmyMatch) {
    const isoDate = buildValidCalendarIso(dmyMatch[3], dmyMatch[2], dmyMatch[1], { minYear, maxYear });
    if (!isoDate) return null;
    let hh = Number(dmyMatch[4]);
    const mm = Number(dmyMatch[5]);
    const ss = Number(dmyMatch[6] || 0);
    const ampm = (dmyMatch[7] || '').toUpperCase();
    if (ampm === 'PM') {
      if (hh < 1 || hh > 12) return null;
      if (hh < 12) hh += 12;
    } else if (ampm === 'AM') {
      if (hh < 1 || hh > 12) return null;
      if (hh === 12) hh = 0;
    }
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) return null;
    return {
      date: isoDate,
      time: `${pad2(hh)}:${pad2(mm)}:${pad2(ss)}`
    };
  }

  const onlyDate = parseExcelOrTextDate(str);
  if (onlyDate) {
    const yyyy = Number(onlyDate.slice(0, 4));
    if (yyyy >= minYear && yyyy <= maxYear) return { date: onlyDate, time: '' };
  }
  return null;
}

export function inspectTimeValue(raw) {
  if (raw === null || raw === undefined || raw === '') {
    return { kind: 'empty', value: '' };
  }
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) {
      return { kind: 'invalid', value: '', raw: String(raw) };
    }
    return {
      kind: 'valid',
      value: `${pad2(raw.getUTCHours())}:${pad2(raw.getUTCMinutes())}:${pad2(raw.getUTCSeconds())}`
    };
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0 || raw >= 1) {
      return { kind: 'invalid', value: '', raw: String(raw) };
    }
    const totalSec = Math.min(86399, Math.round(raw * 86400));
    const hh = Math.floor(totalSec / 3600);
    const mm = Math.floor((totalSec % 3600) / 60);
    const ss = totalSec % 60;
    return { kind: 'valid', value: `${pad2(hh)}:${pad2(mm)}:${pad2(ss)}` };
  }
  const s = String(raw).trim();
  if (!s || s === '-' || s === '—' || /^belum\s+clock\s*(in|out)$/i.test(s)) {
    return { kind: 'empty', value: '' };
  }
  const m = s.match(/^(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?:\s*(AM|PM))?$/i);
  if (!m) {
    return { kind: 'invalid', value: '', raw: s };
  }
  let hh = Number(m[1]);
  const mm = Number(m[2]);
  const ss = Number(m[3] || 0);
  const ampm = (m[4] || '').toUpperCase();
  if (ampm === 'PM') {
    if (hh < 1 || hh > 12) return { kind: 'invalid', value: '', raw: s };
    if (hh < 12) hh += 12;
  } else if (ampm === 'AM') {
    if (hh < 1 || hh > 12) return { kind: 'invalid', value: '', raw: s };
    if (hh === 12) hh = 0;
  }
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) {
    return { kind: 'invalid', value: '', raw: s };
  }
  return { kind: 'valid', value: `${pad2(hh)}:${pad2(mm)}:${pad2(ss)}` };
}

export function normalizeTimeString(raw) {
  const res = inspectTimeValue(raw);
  return res.kind === 'valid' ? res.value : '';
}

export function timeToSeconds(raw) {
  const norm = normalizeTimeString(raw);
  if (!norm) return null;
  const [hh, mm, ss] = norm.split(':').map(Number);
  return hh * 3600 + mm * 60 + ss;
}

export function isTimeAfter(hms, cutoffHms) {
  if (!hms || !cutoffHms) return false;
  return normalizeTimeString(hms) > normalizeTimeString(cutoffHms);
}

function normalizeSettingsFast(settings = DEFAULT_OPS_SETTINGS) {
  if (settings && settings._isNormalizedOpsSettings === true) return settings;
  const norm = normalizeOpsSettings(settings);
  try {
    Object.defineProperty(norm, '_isNormalizedOpsSettings', { value: true, enumerable: false });
  } catch {}
  return norm;
}

const REHOLZ_H_CODES = new Set([
  'H', 'H_LIBUR', 'HADIR', 'M',
  'DL1', 'DL2', 'DL3', 'DL4', 'DLL',
  'P', 'P1', 'P2', 'P3', 'P4', 'PL'
]);
export const REHOLZ_OFF_CODES = new Set(['O', 'OFF', 'LIBUR', 'DAYOFF', 'DAY OFF']);
export const REHOLZ_L_CODES = new Set(['L', 'SDL1', 'SDL2', 'SDL3', 'SDL4', 'SDLL']);
const REHOLZ_S_CODES = new Set(['S', 'SDR', 'STD', 'SDR-DL1', 'SDR-DL2', 'SDR-DL3', 'SDR-DL4', 'SDR-DLL']);
const REHOLZ_I_CODES = new Set(['I', 'ITB', 'BPJS']);
const REHOLZ_CT_CODES = new Set(['CT', 'CUTI', 'CUTI TAHUNAN']);
export const REHOLZ_CI_CODES = new Set([
  'CI', 'CBA', 'CH', 'CIH', 'CIM', 'CK', 'CKA', 'CKM', 'CKTN',
  'CL', 'CM', 'CMA', 'CRM', 'CTPDP', 'CTSPB',
  'DLKA1', 'DLKA2', 'DLKA3', 'DLKA4', 'OTL'
]);

export function normalizeReholzAttendanceCode(raw = '') {
  const code = normKey(raw);
  if (!code || code === '-' || code === '—') return '';
  if (REHOLZ_H_CODES.has(code)) return 'H';
  if (REHOLZ_OFF_CODES.has(code)) return 'OFF';
  if (REHOLZ_L_CODES.has(code)) return 'L';
  if (REHOLZ_S_CODES.has(code)) return 'S';
  if (REHOLZ_CT_CODES.has(code)) return 'CT';
  if (REHOLZ_CI_CODES.has(code)) return 'CI';
  if (REHOLZ_I_CODES.has(code)) return 'I';
  if (code === 'PC') return 'PC';
  if (code === 'A' || code === 'T' || code === 'PA' || code === 'DS' || code === 'PERLU_PEMERIKSAAN_HR') {
    return code;
  }
  // Kode time off Reholz lain = Cuti Istimewa -> masuk ke CI (tidak mengurangi cuti tahunan)
  return 'CI';
}

export function isReholzEmployeeRecord(emp = null, ev = null) {
  if (emp && (isReholzCompanyEntity(emp.company_entity || '') || /RADIN|REHOLZ/.test(String(emp.department || '').toUpperCase()))) {
    return true;
  }
  if (ev) {
    if (ev.source_type === 'radin_xlsx') return true;
    const rawOrg = `${ev.department || ''} ${ev.home_base || ''} ${ev.raw_payload?.org || ''} ${ev.raw_payload?.branch || ''}`.toUpperCase();
    if (/RADIN|REHOLZ/.test(rawOrg)) return true;
  }
  return false;
}

export function isReholzKetOntime(ev = null) {
  const ket = String(ev?.raw_payload?.ket ?? ev?.ket ?? '').trim();
  return /^on\s*[\s_-]*time$/i.test(ket);
}

export function isAutoDayOffEvent(ev = null) {
  if (!ev || typeof ev !== 'object') return false;
  const p = ev.raw_payload && typeof ev.raw_payload === 'object' ? ev.raw_payload : {};
  const shift = String(p.shift || '');
  const shiftCode = String(p.shiftCode || '');
  if (!(/DAYOFF|OFF|LIBUR/i.test(shift) || /DAYOFF/i.test(shiftCode))) return false;
  const san = sanitizePunchPair(ev.check_in || '', ev.check_out || '');
  if (san.check_in || san.check_out) return false;
  const rawC = normKey(p.rawCode ?? p._source?.rawCode ?? '');
  const timeO = normKey(p.timeOff ?? p._source?.rawTimeOff ?? '');
  if (rawC && rawC !== '-' && rawC !== '—') return false;
  if (timeO && timeO !== '-' && timeO !== '—') return false;
  const st = normKey(ev.source_status || ev.raw_code || '');
  return !st || st === '-' || st === '—' || st === 'L' || st === 'O' || st === 'OFF' || st === 'LIBUR';
}

export function normalizeStaffAttendanceCode(raw = '', { isReholz = false } = {}) {
  const code = normKey(raw);
  if (!code) return '';
  if (REHOLZ_H_CODES.has(code)) return 'H';
  if (REHOLZ_OFF_CODES.has(code)) return 'OFF';
  if (REHOLZ_L_CODES.has(code)) return 'L';
  if (REHOLZ_S_CODES.has(code)) return 'S';
  if (REHOLZ_CT_CODES.has(code)) return 'CT';
  if (REHOLZ_CI_CODES.has(code)) return 'CI';
  if (REHOLZ_I_CODES.has(code)) return 'I';
  if (code === 'PC') return 'PC';
  if (code === 'OFF' || STAFF_ATTENDANCE_CODE_ORDER.includes(code)) return code;
  if (code === 'PERLU_PEMERIKSAAN_HR' || code === '-' || code === '—') return code;
  return isReholz ? 'CI' : code;
}

export function getStaffAdjustmentPriorityRank(dayInfo = {}, effectiveCode = null) {
  const code = String(effectiveCode ?? dayInfo?.code ?? '').trim().toUpperCase();
  const inVal = String(dayInfo?.check_in || '').trim();
  const outVal = String(dayInfo?.check_out || '').trim();
  const flags = Array.isArray(dayInfo?.ruleFlags) ? dayInfo.ruleFlags : [];
  const nonPunchCodes = new Set(['OFF', 'L', 'S', 'I', 'A', 'CT', 'CI', 'PC', 'DS', '-']);

  if (!inVal && !outVal && !nonPunchCodes.has(code)) {
    return 1; // 1. Kosong Absen Keduanya
  }
  if ((Boolean(inVal) !== Boolean(outVal)) && (!nonPunchCodes.has(code) || code === 'H' || code === 'T' || code === 'PA')) {
    return 2; // 2. Kosong Absen Salah Satu
  }
  if (code === 'T' || flags.includes('T')) return 3;   // 3. Terlambat
  if (code === 'PA' || flags.includes('PA')) return 4; // 4. Pulang Awal
  if (code === 'H') return 5;                          // 5. Hadir
  if (code === 'PC' || code === 'DS') return 6;
  if (code === 'CT' || code === 'CI' || code === 'S' || code === 'I' || code === 'A') return 7;
  return 8;
}

export function computeSimpleHashHex(input = '') {
  const s = typeof input === 'string' ? input : JSON.stringify(input);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 255);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export async function computeFileSha256Hex(input, fallbackSeed = '') {
  let bytes = null;
  if (input instanceof ArrayBuffer) {
    bytes = new Uint8Array(input);
  } else if (ArrayBuffer.isView(input)) {
    bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  } else if (typeof input === 'string') {
    bytes = new TextEncoder().encode(input);
  }
  if (bytes && globalThis.crypto?.subtle?.digest) {
    try {
      const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    } catch {}
  }
  if (bytes) {
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    let h3 = 0x517cc1b7;
    let h4 = 0x27d4eb2f;
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      h1 = Math.imul(h1 ^ b, 0x01000193);
      h2 = Math.imul(h2 ^ (b + (i & 255)), 0x85ebca6b);
      h3 = Math.imul(h3 ^ (b + ((i >>> 8) & 255)), 0xc2b2ae35);
      h4 = Math.imul(h4 ^ ((b << 1) | (b >>> 7)), 0x165667b1);
    }
    return [h1, h2, h3, h4].map(n => (n >>> 0).toString(16).padStart(8, '0')).join('');
  }
  return computeSimpleHashHex(String(fallbackSeed || ''));
}

function findHeaderRowIndex(rows, requiredPatterns, maxScan = 40) {
  for (let i = 0; i < Math.min(rows.length, maxScan); i++) {
    const cells = Array.isArray(rows[i]) ? rows[i].map(c => normKey(c)).filter(Boolean) : [];
    if (!cells.length) continue;
    const line = cells.join('|');
    if (requiredPatterns.every(rx => cells.some(c => rx.test(c)) || rx.test(line))) return i;
  }
  return -1;
}

function detectSlashDmyInColumn(rows = [], start = 0, colIdx = 3) {
  let dmyEvidence = 0;
  let mdyEvidence = 0;
  for (let r = start; r < rows.length; r++) {
    const raw = rows[r]?.[colIdx];
    if (typeof raw !== 'string') continue;
    const m = raw.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
    if (!m) continue;
    const p1 = Number(m[1]);
    const p2 = Number(m[2]);
    if (p1 > 12 && p2 <= 12) dmyEvidence++;
    else if (p2 > 12 && p1 <= 12) mdyEvidence++;
  }
  return dmyEvidence > 0 && mdyEvidence === 0;
}

const ATTENDANCE_TARIFF_LEGEND_RX = /^(uang\s+makan|pulsa\s+per\s+hari|transport\s+per\s+hari|tarif\s+piket)/i;

function readCellWithHeaderGuard(row, detectedIdx, fallbackIdx, hasHeader) {
  if (detectedIdx >= 0) return row[detectedIdx];
  return hasHeader ? '' : row[fallbackIdx];
}

function rawCellText(v) {
  return String(v ?? '').trim();
}

export function parseLaporanTransaksiWithAudit(aoa = [], { sheetName = '' } = {}) {
  const rows = Array.isArray(aoa) ? aoa : [];
  const idx = findHeaderRowIndex(rows, [/NIK/, /NAMA/, /WAKTU/]);
  const hasHeader = idx >= 0;
  const start = hasHeader ? idx + 1 : 0;
  const header = hasHeader ? rows[idx].map(normKey) : ['NO. ID', 'NIK', 'NAMA', 'WAKTU', 'STATUS', 'STATUS BARU', 'PENGECUALIAN', 'OPERASI'];
  const col = key => header.findIndex(h => h === key || h.includes(key));
  const cNoId = col('NO. ID');
  const cNik = col('NIK');
  const cNama = col('NAMA');
  const cWaktu = col('WAKTU');
  const cStatus = col('STATUS');
  const cStatusNew = col('STATUS BARU');
  const cExc = col('PENGECUALIAN');
  const cOperasi = col('OPERASI');
  const timeColIdx = hasHeader ? cWaktu : (cWaktu >= 0 ? cWaktu : 3);
  const preferDmy = timeColIdx >= 0 ? detectSlashDmyInColumn(rows, start, timeColIdx) : false;

  const parsedRows = [];
  const rejectedRows = [];
  const skippedLegendRows = [];
  const warnings = [];
  let dataRowCount = 0;

  for (let r = start; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row) || !row.some(v => String(v ?? '').trim() !== '')) continue;
    dataRowCount++;
    const excelRow = r + 1;

    const rawNik = rawCellText(readCellWithHeaderGuard(row, cNik, 1, hasHeader));
    const rawPin = rawCellText(readCellWithHeaderGuard(row, cNoId, 0, hasHeader));
    const nama = rawCellText(readCellWithHeaderGuard(row, cNama, 2, hasHeader));
    const rawTime = timeColIdx >= 0 ? row[timeColIdx] : '';

    if (ATTENDANCE_TARIFF_LEGEND_RX.test(rawNik) || ATTENDANCE_TARIFF_LEGEND_RX.test(nama)) {
      skippedLegendRows.push({
        sheet_name: sheetName,
        excel_row: excelRow,
        reason: 'Baris legenda tarif dilewati',
        raw: { nik: rawNik, nama, waktu: rawCellText(rawTime) }
      });
      continue;
    }

    if (!rawNik && !rawPin && !nama) {
      rejectedRows.push({
        sheet_name: sheetName,
        excel_row: excelRow,
        employee_no: '',
        employee_name: '',
        raw_date: rawCellText(rawTime),
        reason: 'Identitas karyawan kosong (NIK/PIN/Nama)'
      });
      continue;
    }

    const dt = parseAttendanceDateTime(rawTime, { minYear: 2000, maxYear: 2100, preferDmy });
    if (!dt) {
      rejectedRows.push({
        sheet_name: sheetName,
        excel_row: excelRow,
        employee_no: rawNik || rawPin,
        employee_name: nama,
        raw_date: rawCellText(rawTime),
        reason: `Format tanggal/waktu tidak valid: "${rawCellText(rawTime)}"`
      });
      continue;
    }

    const st = rawCellText(readCellWithHeaderGuard(row, cStatus, 4, hasHeader));
    const stNew = rawCellText(readCellWithHeaderGuard(row, cStatusNew, 5, hasHeader));
    const exc = rawCellText(readCellWithHeaderGuard(row, cExc, 6, hasHeader));
    const operasi = rawCellText(readCellWithHeaderGuard(row, cOperasi, 7, hasHeader));
    const effective = (stNew || st).toLowerCase();
    const isOut = effective.includes('keluar') || effective.includes('out');

    parsedRows.push({
      source_type: 'mitra_transaksi',
      sheet_name: sheetName,
      excel_row: excelRow,
      employee_no: rawNik || rawPin,
      machine_pin: rawPin,
      employee_name: nama,
      work_date: dt.date,
      punch_time: dt.time,
      direction: isOut ? 'OUT' : 'IN',
      raw_code: exc && exc.toUpperCase() !== 'OK' ? exc : (stNew || st || 'IN'),
      raw_payload: {
        st,
        stNew,
        exc,
        operasi,
        _source: {
          sheetName,
          excelRow,
          rawNik,
          rawPin,
          rawName: nama,
          rawWaktu: rawCellText(rawTime),
          rawStatus: st,
          rawStatusNew: stNew,
          rawExc: exc
        }
      }
    });
  }

  return {
    sourceType: 'mitra_transaksi',
    sheetName,
    headerRowIndex: idx,
    physicalRowCount: rows.length,
    dataRowCount,
    parsedRows,
    rejectedRows,
    skippedLegendRows,
    warnings
  };
}

export function parseLaporanTransaksiRows(aoa = [], options = {}) {
  return parseLaporanTransaksiWithAudit(aoa, options).parsedRows;
}

export function parseDataPresensiWithAudit(aoa = [], { sheetName = '' } = {}) {
  const rows = Array.isArray(aoa) ? aoa : [];
  const idx = findHeaderRowIndex(rows, [/NAMA/, /TGL\/WAKTU|WAKTU/]);
  const hasHeader = idx >= 0;
  const start = hasHeader ? idx + 1 : 0;
  const header = hasHeader ? rows[idx].map(normKey) : ['DEPARTEMEN', 'NAMA', 'NO.ID', 'TGL/WAKTU', 'LOKASI ID', 'NO.PIN', 'KODE VERIFIKASI', 'NO.KARTU'];
  const col = rx => header.findIndex(h => rx.test(h));
  const cDept = col(/DEPARTEMEN/);
  const cNama = col(/^NAMA$/);
  const cNoId = col(/NO\.?\s*ID/);
  const cWaktu = col(/TGL\s*\/\s*WAKTU|WAKTU/);
  const cLokasi = col(/LOKASI/);
  const cPin = col(/NO\.?\s*PIN|^PIN$/);
  const cVerif = col(/KODE VERIFIKASI|VERIFIKASI/);
  const cKartu = col(/NO\.?\s*KARTU/);
  const timeColIdx = hasHeader ? cWaktu : (cWaktu >= 0 ? cWaktu : 3);
  const preferDmy = timeColIdx >= 0 ? detectSlashDmyInColumn(rows, start, timeColIdx) : false;

  const parsedRows = [];
  const rejectedRows = [];
  const skippedLegendRows = [];
  const warnings = [];
  let dataRowCount = 0;

  for (let r = start; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row) || !row.some(v => String(v ?? '').trim() !== '')) continue;
    dataRowCount++;
    const excelRow = r + 1;

    const dept = rawCellText(readCellWithHeaderGuard(row, cDept, 0, hasHeader));
    const nama = rawCellText(readCellWithHeaderGuard(row, cNama, 1, hasHeader));
    const rawPin = rawCellText(readCellWithHeaderGuard(row, cNoId, 2, hasHeader));
    const empNik = rawCellText(readCellWithHeaderGuard(row, cPin, 5, hasHeader));
    const rawTime = timeColIdx >= 0 ? row[timeColIdx] : '';

    if (ATTENDANCE_TARIFF_LEGEND_RX.test(empNik) || ATTENDANCE_TARIFF_LEGEND_RX.test(rawPin) || ATTENDANCE_TARIFF_LEGEND_RX.test(nama)) {
      skippedLegendRows.push({
        sheet_name: sheetName,
        excel_row: excelRow,
        reason: 'Baris legenda tarif dilewati',
        raw: { empNik, rawPin, nama }
      });
      continue;
    }

    if (!empNik && !rawPin && !nama) {
      rejectedRows.push({
        sheet_name: sheetName,
        excel_row: excelRow,
        employee_no: '',
        employee_name: '',
        raw_date: rawCellText(rawTime),
        reason: 'Identitas karyawan kosong (NIK/PIN/Nama)'
      });
      continue;
    }

    const dt = parseAttendanceDateTime(rawTime, { minYear: 2000, maxYear: 2100, preferDmy });
    if (!dt) {
      rejectedRows.push({
        sheet_name: sheetName,
        excel_row: excelRow,
        employee_no: empNik || rawPin,
        employee_name: nama,
        raw_date: rawCellText(rawTime),
        reason: `Format tanggal/waktu tidak valid: "${rawCellText(rawTime)}"`
      });
      continue;
    }

    const lokasiId = rawCellText(readCellWithHeaderGuard(row, cLokasi, 4, hasHeader));
    const verifikasi = rawCellText(readCellWithHeaderGuard(row, cVerif, 6, hasHeader));
    const noKartu = rawCellText(readCellWithHeaderGuard(row, cKartu, 7, hasHeader));

    parsedRows.push({
      source_type: 'mitra_presensi',
      sheet_name: sheetName,
      excel_row: excelRow,
      employee_no: empNik || rawPin,
      machine_pin: rawPin,
      employee_name: nama,
      department: dept,
      work_date: dt.date,
      punch_time: dt.time,
      direction: dt.time >= '12:00:00' ? 'OUT' : 'IN',
      raw_code: 'M',
      raw_payload: {
        dept,
        rawPin,
        empNik,
        lokasiId,
        verifikasi,
        noKartu,
        _source: {
          sheetName,
          excelRow,
          rawDept: dept,
          rawName: nama,
          rawNoId: rawPin,
          rawNoPin: empNik,
          rawWaktu: rawCellText(rawTime)
        }
      }
    });
  }

  return {
    sourceType: 'mitra_presensi',
    sheetName,
    headerRowIndex: idx,
    physicalRowCount: rows.length,
    dataRowCount,
    parsedRows,
    rejectedRows,
    skippedLegendRows,
    warnings
  };
}

export function parseDataPresensiRows(aoa = [], options = {}) {
  return parseDataPresensiWithAudit(aoa, options).parsedRows;
}

export function parseRadinAttendanceWithAudit(aoa = [], { sheetName = '' } = {}) {
  const rows = Array.isArray(aoa) ? aoa : [];
  const idx = findHeaderRowIndex(rows, [/EMPLOYEE ID/, /DATE/, /FULL NAME/]);
  const hasHeader = idx >= 0;
  const start = hasHeader ? idx + 1 : 0;
  const header = hasHeader ? rows[idx].map(normKey) : [];
  const col = rx => header.findIndex(h => rx.test(h));
  const cId = hasHeader ? col(/EMPLOYEE ID/) : 0;
  const cDate = hasHeader ? col(/^DATE/) : 1;
  const cName = hasHeader ? col(/FULL NAME/) : 2;
  const cCode = hasHeader ? col(/ATTENDANCE CODE/) : 3;
  const cIn = hasHeader ? col(/^CHECK IN$/) : 4;
  const cOut = hasHeader ? col(/^CHECK OUT$/) : 5;
  const cOff = hasHeader ? col(/TIME OFF CODE/) : 12;
  const cOrg = hasHeader ? col(/ORGANIZATION/) : 17;
  const cKet = hasHeader ? col(/^(KET|KETERANGAN|REMARK|NOTE)$/) : -1;

  const parsedRows = [];
  const rejectedRows = [];
  const skippedLegendRows = [];
  const warnings = [];
  let dataRowCount = 0;

  for (let r = start; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row) || !row.some(v => String(v ?? '').trim() !== '')) continue;
    dataRowCount++;
    const excelRow = r + 1;

    const nik = rawCellText(cId >= 0 ? row[cId] : '');
    const name = rawCellText(cName >= 0 ? row[cName] : '');
    const rawDateCell = cDate >= 0 ? row[cDate] : '';

    if (ATTENDANCE_TARIFF_LEGEND_RX.test(nik) || ATTENDANCE_TARIFF_LEGEND_RX.test(name)) {
      skippedLegendRows.push({
        sheet_name: sheetName,
        excel_row: excelRow,
        reason: 'Baris legenda tarif dilewati',
        raw: { nik, name, date: rawCellText(rawDateCell) }
      });
      continue;
    }

    if (!nik && !name) {
      rejectedRows.push({
        sheet_name: sheetName,
        excel_row: excelRow,
        employee_no: '',
        employee_name: '',
        raw_date: rawCellText(rawDateCell),
        reason: 'Identitas karyawan kosong (Employee ID & Full Name)'
      });
      continue;
    }

    const workDate = parseExcelOrTextDate(rawDateCell);
    if (!workDate || workDate < '2000-01-01' || workDate > '2100-12-31') {
      rejectedRows.push({
        sheet_name: sheetName,
        excel_row: excelRow,
        employee_no: nik,
        employee_name: name,
        raw_date: rawCellText(rawDateCell),
        reason: `Tanggal tidak valid atau di luar rentang: "${rawCellText(rawDateCell)}"`
      });
      continue;
    }

    const rawCodeCell = rawCellText(cCode >= 0 ? row[cCode] : '');
    const rawInCell = cIn >= 0 ? row[cIn] : '';
    const rawOutCell = cOut >= 0 ? row[cOut] : '';
    const rawOffCell = rawCellText(cOff >= 0 ? row[cOff] : '');
    const org = rawCellText(cOrg >= 0 ? row[cOrg] : '');
    const ket = cKet >= 0 ? rawCellText(row[cKet]) : '';

    const inInspect = inspectTimeValue(rawInCell);
    const outInspect = inspectTimeValue(rawOutCell);
    if (inInspect.kind === 'invalid' || outInspect.kind === 'invalid') {
      const badParts = [];
      if (inInspect.kind === 'invalid') badParts.push(`Check In "${inInspect.raw}"`);
      if (outInspect.kind === 'invalid') badParts.push(`Check Out "${outInspect.raw}"`);
      rejectedRows.push({
        sheet_name: sheetName,
        excel_row: excelRow,
        employee_no: nik,
        employee_name: name,
        raw_date: rawCellText(rawDateCell),
        reason: `Format jam tidak valid (${badParts.join(', ')})`
      });
      continue;
    }

    const attCode = normKey(rawCodeCell);
    const timeOffCode = normKey(rawOffCell);
    const checkIn = inInspect.value;
    const checkOut = outInspect.value;

    const mappedFromCode = normalizeReholzAttendanceCode(timeOffCode || attCode);
    const mappedCode = mappedFromCode || ((checkIn || checkOut) ? 'H' : '-');
    const sourceStatus = mappedCode === 'H'
      ? ((checkIn || checkOut) ? 'M' : 'H')
      : (mappedCode === '-' ? 'PERLU_PEMERIKSAAN_HR' : mappedCode);

    parsedRows.push({
      source_type: 'radin_xlsx',
      sheet_name: sheetName,
      excel_row: excelRow,
      employee_no: nik,
      employee_name: name,
      department: org,
      work_date: workDate,
      check_in: checkIn,
      check_out: checkOut,
      raw_code: mappedCode,
      source_status: sourceStatus,
      raw_payload: {
        attCode,
        timeOffCode,
        org,
        ket,
        _source: {
          sheetName,
          excelRow,
          rawNik: nik,
          rawName: name,
          rawDate: rawCellText(rawDateCell),
          rawCheckIn: rawCellText(rawInCell),
          rawCheckOut: rawCellText(rawOutCell),
          rawAttCode: rawCodeCell,
          rawTimeOff: rawOffCell,
          rawOrg: org,
          rawKet: ket
        }
      }
    });
  }

  return {
    sourceType: 'radin_xlsx',
    sheetName,
    headerRowIndex: idx,
    physicalRowCount: rows.length,
    dataRowCount,
    parsedRows,
    rejectedRows,
    skippedLegendRows,
    warnings
  };
}

export function parseRadinAttendanceRows(aoa = [], options = {}) {
  return parseRadinAttendanceWithAudit(aoa, options).parsedRows;
}

export function parseLaporanAbsensiSyncWithAudit(aoa = [], { sheetName = '' } = {}) {
  const rows = Array.isArray(aoa) ? aoa : [];
  const idx = findHeaderRowIndex(rows, [
    /^(ID KARYAWAN|NIK KARYAWAN|NIK|EMPLOYEE ID)$/,
    /^(TANGGAL|TGL|DATE)$/,
    /^(CLOCK IN|CLOCK OUT|JAM MASUK|JAM PULANG|JAM KELUAR|KODE PRESENSI|KODE|CODE|JADWAL CLOCK IN|NAMA LENGKAP|NAMA KARYAWAN)$/
  ]);
  const hasHeader = idx >= 0;
  const start = hasHeader ? idx + 1 : 0;
  const header = hasHeader
    ? rows[idx].map(normKey)
    : [
        'ID KARYAWAN', 'NAMA LENGKAP', 'CABANG', 'ORGANISASI', 'JABATAN',
        'TANGGAL', 'SHIFT', 'KODE SHIFT', 'LABEL SHIFT',
        'JADWAL CLOCK IN', 'JADWAL CLOCK OUT', 'KODE PRESENSI',
        'KODE TIME OFF', 'RINCIAN TIME OFF PER JAM', 'CLOCK IN', 'CLOCK OUT',
        'KET', 'KODE JABATAN', 'AREA'
      ];
  const col = rx => header.findIndex(h => rx.test(h));
  const cId = col(/^(ID KARYAWAN|NIK KARYAWAN|NIK|EMPLOYEE ID)$/);
  const cName = col(/^(NAMA LENGKAP|NAMA KARYAWAN|NAMA|FULL NAME)$/);
  const cBranch = col(/^(CABANG|BRANCH|HOME BASE)$/);
  const cOrg = col(/^(ORGANISASI|DEPARTEMEN|DEPARTMENT|ORG)$/);
  const cPos = col(/^(JABATAN|POSITION)$/);
  const cDate = col(/^(TANGGAL|TGL|DATE)$/);
  const cShift = col(/^SHIFT$/);
  const cShiftCode = col(/^KODE SHIFT$/);
  const cShiftLabel = col(/^(LABEL SHIFT|SHIFT LABEL)$/);
  const cSchedIn = col(/^(JADWAL CLOCK IN|SCHEDULE IN|JADWAL MASUK)$/);
  const cSchedOut = col(/^(JADWAL CLOCK OUT|SCHEDULE OUT|JADWAL KELUAR|JADWAL PULANG)$/);
  const cCode = col(/^(KODE PRESENSI|ATTENDANCE CODE|KODE|CODE)$/);
  const cTimeOff = col(/^(KODE TIME OFF|TIME OFF CODE)$/);
  const cTimeOffHourly = col(/^(RINCIAN TIME OFF PER JAM|TIME OFF DETAIL|RINCIAN TIME OFF)$/);
  const cIn = col(/^(CLOCK IN|CHECK IN|JAM MASUK)$/);
  const cOut = col(/^(CLOCK OUT|CHECK OUT|JAM PULANG|JAM KELUAR)$/);
  const cKet = col(/^(KET|KETERANGAN|REMARK|NOTE)$/);
  const cPosCode = col(/^(KODE JABATAN|POSITION CODE)$/);
  const cArea = col(/^(AREA|LOKASI|LOCATION)$/);

  const parsedRows = [];
  const rejectedRows = [];
  const skippedLegendRows = [];
  const warnings = [];
  let dataRowCount = 0;

  for (let r = start; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row) || !row.some(v => String(v ?? '').trim() !== '')) continue;
    dataRowCount++;
    const excelRow = r + 1;

    const rawDateCell = readCellWithHeaderGuard(row, cDate, 5, hasHeader);
    const nik = rawCellText(readCellWithHeaderGuard(row, cId, 0, hasHeader));
    const name = rawCellText(readCellWithHeaderGuard(row, cName, 1, hasHeader));

    if (ATTENDANCE_TARIFF_LEGEND_RX.test(nik) || ATTENDANCE_TARIFF_LEGEND_RX.test(name)) {
      skippedLegendRows.push({
        sheet_name: sheetName,
        excel_row: excelRow,
        reason: 'Baris legenda tarif dilewati',
        raw: { nik, name, date: rawCellText(rawDateCell) }
      });
      continue;
    }

    if (!nik && !name) {
      rejectedRows.push({
        sheet_name: sheetName,
        excel_row: excelRow,
        employee_no: '',
        employee_name: '',
        raw_date: rawCellText(rawDateCell),
        reason: 'Identitas karyawan kosong (ID Karyawan & Nama Lengkap)'
      });
      continue;
    }

    const workDate = parseExcelOrTextDate(rawDateCell);
    if (!workDate || workDate < '2000-01-01' || workDate > '2100-12-31') {
      rejectedRows.push({
        sheet_name: sheetName,
        excel_row: excelRow,
        employee_no: nik,
        employee_name: name,
        raw_date: rawCellText(rawDateCell),
        reason: `Tanggal tidak valid atau di luar rentang: "${rawCellText(rawDateCell)}"`
      });
      continue;
    }

    const rawInCell = readCellWithHeaderGuard(row, cIn, 14, hasHeader);
    const rawOutCell = readCellWithHeaderGuard(row, cOut, 15, hasHeader);
    const inInspect = inspectTimeValue(rawInCell);
    const outInspect = inspectTimeValue(rawOutCell);
    if (inInspect.kind === 'invalid' || outInspect.kind === 'invalid') {
      const badParts = [];
      if (inInspect.kind === 'invalid') badParts.push(`Clock In "${inInspect.raw}"`);
      if (outInspect.kind === 'invalid') badParts.push(`Clock Out "${outInspect.raw}"`);
      rejectedRows.push({
        sheet_name: sheetName,
        excel_row: excelRow,
        employee_no: nik,
        employee_name: name,
        raw_date: rawCellText(rawDateCell),
        reason: `Format jam tidak valid (${badParts.join(', ')})`
      });
      continue;
    }

    const branch = rawCellText(readCellWithHeaderGuard(row, cBranch, 2, hasHeader));
    const org = rawCellText(readCellWithHeaderGuard(row, cOrg, 3, hasHeader));
    const pos = rawCellText(readCellWithHeaderGuard(row, cPos, 4, hasHeader));
    const shiftRaw = rawCellText(readCellWithHeaderGuard(row, cShift, 6, hasHeader));
    const shiftCode = rawCellText(readCellWithHeaderGuard(row, cShiftCode, 7, hasHeader));
    const shiftLabel = rawCellText(readCellWithHeaderGuard(row, cShiftLabel, 8, hasHeader));
    const scheduleIn = rawCellText(readCellWithHeaderGuard(row, cSchedIn, 9, hasHeader));
    const scheduleOut = rawCellText(readCellWithHeaderGuard(row, cSchedOut, 10, hasHeader));
    const rawCodeVal = rawCellText(readCellWithHeaderGuard(row, cCode, 11, hasHeader));
    const rawTimeOffVal = rawCellText(readCellWithHeaderGuard(row, cTimeOff, 12, hasHeader));
    const timeOffHourly = rawCellText(readCellWithHeaderGuard(row, cTimeOffHourly, 13, hasHeader));
    const checkIn = inInspect.value;
    const checkOut = outInspect.value;
    const ket = rawCellText(readCellWithHeaderGuard(row, cKet, 16, hasHeader));
    const positionCode = rawCellText(readCellWithHeaderGuard(row, cPosCode, 17, hasHeader));
    const area = rawCellText(readCellWithHeaderGuard(row, cArea, 18, hasHeader));

    const codeUpper = normKey(rawCodeVal);
    const timeOffUpper = normKey(rawTimeOffVal);
    const isDashCode = !codeUpper || codeUpper === '-' || codeUpper === '—';
    const isDashOff = !timeOffUpper || timeOffUpper === '-' || timeOffUpper === '—';
    const isDayOffShift = /DAYOFF|OFF|LIBUR/i.test(shiftRaw) || /DAYOFF/i.test(shiftCode);
    const isReholzHint = /RADIN|REHOLZ/i.test(`${branch} ${org}`);

    let effectiveCode = '';
    let sourceStatus = '';
    if (!isDashOff) {
      effectiveCode = normalizeReholzAttendanceCode(timeOffUpper);
      sourceStatus = effectiveCode;
    } else if (!isDashCode) {
      effectiveCode = normalizeStaffAttendanceCode(codeUpper, { isReholz: isReholzHint });
      if (effectiveCode === 'H' && (checkIn || checkOut)) {
        sourceStatus = 'M';
      } else {
        sourceStatus = effectiveCode;
      }
    } else if (checkIn || checkOut) {
      effectiveCode = 'H';
      sourceStatus = 'M';
    } else if (isDayOffShift) {
      effectiveCode = 'OFF';
      sourceStatus = 'OFF';
    } else {
      effectiveCode = '-';
      sourceStatus = 'PERLU_PEMERIKSAAN_HR';
    }

    parsedRows.push({
      source_type: 'laporan_absensi_sync',
      sheet_name: sheetName,
      excel_row: excelRow,
      employee_no: nik,
      employee_name: name,
      department: org,
      home_base: branch,
      position: pos,
      work_date: workDate,
      check_in: checkIn,
      check_out: checkOut,
      raw_code: effectiveCode,
      source_status: sourceStatus,
      raw_payload: {
        branch,
        org,
        pos,
        shift: shiftRaw,
        shiftCode,
        shiftLabel,
        scheduleIn,
        scheduleOut,
        rawCode: rawCodeVal,
        timeOff: rawTimeOffVal,
        timeOffHourly,
        ket,
        positionCode,
        area,
        _source: {
          sheetName,
          excelRow,
          rawNik: nik,
          rawName: name,
          rawDate: rawCellText(rawDateCell),
          rawCheckIn: rawCellText(rawInCell),
          rawCheckOut: rawCellText(rawOutCell),
          rawCode: rawCodeVal,
          rawTimeOff: rawTimeOffVal,
          rawKet: ket,
          rawArea: area,
          rawPosCode: positionCode
        }
      }
    });
  }

  return {
    sourceType: 'laporan_absensi_sync',
    sheetName,
    headerRowIndex: idx,
    physicalRowCount: rows.length,
    dataRowCount,
    parsedRows,
    rejectedRows,
    skippedLegendRows,
    warnings
  };
}

export function parseLaporanAbsensiSyncRows(aoa = [], options = {}) {
  return parseLaporanAbsensiSyncWithAudit(aoa, options).parsedRows;
}

export function detectAttendanceWorkbookSource(sheets = []) {
  const list = Array.isArray(sheets) ? sheets : [];
  for (const item of list) {
    const sheetName = String(item?.sheetName || item?.name || '').trim();
    const aoa = Array.isArray(item?.aoa) ? item.aoa : [];
    if (!aoa.length) continue;

    const matchCells = (rxList) => {
      for (let i = 0; i < Math.min(aoa.length, 40); i++) {
        const rawRow = Array.isArray(aoa[i]) ? aoa[i] : [];
        const cols = rawRow.map(c => normKey(c)).filter(Boolean);
        if (cols.length < 2) continue;
        if (rxList.every(rx => cols.some(col => rx.test(col)))) {
          return i;
        }
      }
      return -1;
    };

    const radinHdr = matchCells([
      /^EMPLOYEE ID$/,
      /^DATE/,
      /^FULL NAME$/
    ]);
    if (radinHdr >= 0) {
      return {
        sourceType: 'radin_xlsx',
        sheetName,
        headerRowIndex: radinHdr,
        aoa,
        label: 'Karyawan Radin Export (.xlsx)'
      };
    }

    const syncHdr = matchCells([
      /^(ID KARYAWAN|NIK KARYAWAN|NIK|EMPLOYEE ID)$/,
      /^(TANGGAL|TGL|DATE)$/,
      /^(CLOCK IN|CLOCK OUT|JAM MASUK|JAM PULANG|JAM KELUAR|KODE PRESENSI|KODE|CODE|JADWAL CLOCK IN|NAMA LENGKAP|NAMA KARYAWAN)$/
    ]);
    if (syncHdr >= 0) {
      return {
        sourceType: 'laporan_absensi_sync',
        sheetName,
        headerRowIndex: syncHdr,
        aoa,
        label: 'Laporan Absensi Sync (Kolom ID Karyawan / Tanggal / Clock In-Out)'
      };
    }

    const transaksiHdr = matchCells([
      /^(NIK|NO\.?\s*ID)$/,
      /^NAMA$/,
      /^WAKTU$/
    ]);
    if (transaksiHdr >= 0) {
      return {
        sourceType: 'mitra_transaksi',
        sheetName,
        headerRowIndex: transaksiHdr,
        aoa,
        label: 'Laporan Transaksi (.xls / .xlsx)'
      };
    }

    const presensiHdr = matchCells([
      /^NAMA$/,
      /^(TGL\s*\/\s*WAKTU|NO\.?\s*PIN|NO\.?\s*ID)$/
    ]);
    if (presensiHdr >= 0) {
      return {
        sourceType: 'mitra_presensi',
        sheetName,
        headerRowIndex: presensiHdr,
        aoa,
        label: 'Data Presensi Mesin (.xls / .xlsx)'
      };
    }
  }
  return null;
}

export function parseAttendanceSheetWithAudit(sourceType = 'mitra_transaksi', aoa = [], options = {}) {
  if (sourceType === 'laporan_absensi_sync') return parseLaporanAbsensiSyncWithAudit(aoa, options);
  if (sourceType === 'mitra_presensi') return parseDataPresensiWithAudit(aoa, options);
  if (sourceType === 'radin_xlsx') return parseRadinAttendanceWithAudit(aoa, options);
  return parseLaporanTransaksiWithAudit(aoa, options);
}

export function parseAttendanceWorkbookWithAudit(sheets = [], { selectedSource = 'auto' } = {}) {
  const list = Array.isArray(sheets) ? sheets : [];
  const detected = detectAttendanceWorkbookSource(list);
  const resolvedSource = selectedSource === 'auto'
    ? (detected?.sourceType || '')
    : selectedSource;

  if (!resolvedSource) {
    return {
      sourceType: '',
      sheetName: '',
      headerRowIndex: -1,
      physicalRowCount: list.reduce((sum, s) => sum + (Array.isArray(s?.aoa) ? s.aoa.length : 0), 0),
      dataRowCount: 0,
      parsedRows: [],
      rejectedRows: [],
      skippedLegendRows: [],
      warnings: ['Format header kolom file absensi tidak dikenali.']
    };
  }

  let bestAudit = null;
  if (detected && detected.sourceType === resolvedSource && Array.isArray(detected.aoa)) {
    bestAudit = parseAttendanceSheetWithAudit(resolvedSource, detected.aoa, {
      sheetName: detected.sheetName || ''
    });
    if (bestAudit.parsedRows.length || bestAudit.rejectedRows.length) {
      return bestAudit;
    }
  }

  for (const s of list) {
    const sName = String(s?.sheetName || s?.name || '').trim();
    const audit = parseAttendanceSheetWithAudit(resolvedSource, Array.isArray(s?.aoa) ? s.aoa : [], {
      sheetName: sName
    });
    if (audit.parsedRows.length || audit.rejectedRows.length) {
      return audit;
    }
    if (!bestAudit) bestAudit = audit;
  }

  return bestAudit || {
    sourceType: resolvedSource,
    sheetName: detected?.sheetName || String(list[0]?.name || list[0]?.sheetName || ''),
    headerRowIndex: -1,
    physicalRowCount: 0,
    dataRowCount: 0,
    parsedRows: [],
    rejectedRows: [],
    skippedLegendRows: [],
    warnings: []
  };
}

export function parseAttendanceRowsBySource(sourceType = 'mitra_transaksi', aoa = [], options = {}) {
  return parseAttendanceSheetWithAudit(sourceType, aoa, options).parsedRows;
}

export function sanitizePunchPair(checkInRaw = '', checkOutRaw = '') {
  let checkIn = normalizeTimeString(checkInRaw || '');
  let checkOut = normalizeTimeString(checkOutRaw || '');
  if (checkIn && checkOut && checkIn === checkOut) {
    if (checkIn >= '12:00:00') {
      checkIn = '';
    } else {
      checkOut = '';
    }
  }
  return { check_in: checkIn, check_out: checkOut };
}

export function foldDailyPunchTimes({
  rawIn = '',
  rawOut = '',
  inPunches = [],
  outPunches = [],
  allPunches = []
} = {}) {
  const san = sanitizePunchPair(rawIn, rawOut);
  let checkIn = san.check_in;
  let checkOut = san.check_out;

  const inList = [...new Set((inPunches || []).map(normalizeTimeString).filter(Boolean))].sort();
  const outList = [...new Set((outPunches || []).map(normalizeTimeString).filter(Boolean))].sort();
  const allList = [...new Set([...(allPunches || []), checkIn, checkOut].map(normalizeTimeString).filter(Boolean))].sort();

  const hasMorningIn = Boolean(
    (checkIn && checkIn < '12:00:00')
    || inList.some(t => t < '12:00:00')
    || allList.some(t => t < '12:00:00')
  );

  if (!checkIn && !checkOut) {
    if (inList.length && outList.length) {
      const firstIn = inList[0];
      const lastOut = outList[outList.length - 1];
      const spanSec = Math.abs((timeToSeconds(lastOut) || 0) - (timeToSeconds(firstIn) || 0));
      if (!hasMorningIn && firstIn >= '12:00:00' && lastOut >= '12:00:00' && spanSec < 3600) {
        checkIn = '';
        checkOut = lastOut >= firstIn ? lastOut : firstIn;
      } else {
        checkIn = firstIn;
        checkOut = lastOut;
      }
    } else if (allList.length > 1) {
      const minPunch = allList[0];
      const maxPunch = allList[allList.length - 1];
      const spanSec = (timeToSeconds(maxPunch) || 0) - (timeToSeconds(minPunch) || 0);
      if (!hasMorningIn && minPunch >= '12:00:00' && spanSec < 3600) {
        checkIn = '';
        checkOut = maxPunch;
      } else {
        checkIn = minPunch;
        checkOut = maxPunch;
      }
    } else if (outList.length === 1 && !inList.length) {
      checkOut = outList[0];
    } else if (inList.length === 1 && !outList.length) {
      if (inList[0] >= '15:00:00') checkOut = inList[0];
      else checkIn = inList[0];
    } else if (allList.length === 1) {
      if (allList[0] >= '15:00:00') checkOut = allList[0];
      else checkIn = allList[0];
    }
  } else {
    if (!checkIn && inList.length) {
      const candIn = inList[0];
      if (!hasMorningIn && candIn >= '12:00:00') {
        const refOut = checkOut || outList[outList.length - 1] || candIn;
        const spanSec = Math.abs((timeToSeconds(refOut) || 0) - (timeToSeconds(candIn) || 0));
        if (spanSec < 3600) {
          checkOut = refOut >= candIn ? refOut : candIn;
        } else {
          checkIn = candIn;
        }
      } else {
        checkIn = candIn;
      }
    }
    if (!checkOut && outList.length) checkOut = outList[outList.length - 1];
  }

  return sanitizePunchPair(checkIn, checkOut);
}

export function mergePunchWindows(oldInRaw = '', oldOutRaw = '', incInRaw = '', incOutRaw = '') {
  const oldSan = sanitizePunchPair(oldInRaw, oldOutRaw);
  const incSan = sanitizePunchPair(incInRaw, incOutRaw);
  const oldIn = oldSan.check_in;
  const oldOut = oldSan.check_out;
  const incIn = incSan.check_in;
  const incOut = incSan.check_out;

  const inCandidates = [];
  const outCandidates = [];
  if (oldOut) outCandidates.push(oldOut);
  if (incOut) outCandidates.push(incOut);

  if (oldIn && oldIn < '12:00:00') inCandidates.push(oldIn);
  if (incIn && incIn < '12:00:00') inCandidates.push(incIn);

  if (!inCandidates.length) {
    // Only afternoon/evening check_in candidates exist: treat >= 15:00 or tight cluster as checkout
    const latePool = [oldIn, incIn].filter(Boolean).sort();
    if (latePool.length) {
      const minLate = latePool[0];
      const maxLate = latePool[latePool.length - 1];
      const refOut = outCandidates.length ? [...outCandidates].sort()[outCandidates.length - 1] : maxLate;
      const spanToOut = Math.abs((timeToSeconds(refOut) || 0) - (timeToSeconds(minLate) || 0));
      if (minLate >= '15:00:00' || (minLate >= '12:00:00' && spanToOut < 3600 && outCandidates.length > 0)) {
        outCandidates.push(...latePool);
      } else {
        inCandidates.push(minLate);
        if (maxLate !== minLate) outCandidates.push(maxLate);
      }
    }
  } else {
    // Morning check_in exists; promote any stray afternoon check_in >= 12:00 into outCandidates
    if (oldIn && oldIn >= '12:00:00') outCandidates.push(oldIn);
    if (incIn && incIn >= '12:00:00') outCandidates.push(incIn);
  }

  const finalIn = inCandidates.length ? inCandidates.sort()[0] : '';
  const finalOut = outCandidates.length ? outCandidates.sort()[outCandidates.length - 1] : '';
  return sanitizePunchPair(finalIn, finalOut);
}

function alnumNik(v = '') {
  return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function resolveAttendanceEmployeeFallback(rawNik = '', rawName = '', employees = [], identityAliases = []) {
  const empList = Array.isArray(employees) ? employees : [];
  const rawCompact = compactNik(rawNik);
  const rawAlnum = alnumNik(rawNik);
  const rawNameNorm = normKey(rawName);
  const isSecurityVendorId = /^S[-_ ]?MBM/i.test(String(rawNik || '').trim());

  const empByCompact = new Map();
  const empByAlnum = new Map();
  const empById = new Map();
  for (const e of empList) {
    if (!e?.employee_no) continue;
    empByCompact.set(compactNik(e.employee_no), e);
    empByAlnum.set(alnumNik(e.employee_no), e);
    if (e.id) empById.set(String(e.id), e);
  }

  // Tier 1: Compact or alphanumeric NIK match
  if (rawCompact && empByCompact.has(rawCompact)) return empByCompact.get(rawCompact);
  if (rawAlnum && empByAlnum.has(rawAlnum)) return empByAlnum.get(rawAlnum);

  // Tier 2: Active persisted alias match
  if (rawCompact && Array.isArray(identityAliases)) {
    const alias = identityAliases.find(a =>
      a && a.is_active !== false && compactNik(a.raw_nik_compact || a.raw_nik) === rawCompact
    );
    if (alias) {
      const byTargetNik = empByCompact.get(compactNik(alias.target_employee_no || ''));
      if (byTargetNik) return byTargetNik;
      if (alias.employee_id && empById.has(String(alias.employee_id))) return empById.get(String(alias.employee_id));
    }
  }

  // Tier 3: Unique full-name fallback (multi-word or >= 8 chars, never auto-merging S-MBM* vendor security IDs)
  if (!isSecurityVendorId && rawNameNorm) {
    const words = rawNameNorm.split(/\s+/).filter(Boolean);
    if (words.length >= 2 || rawNameNorm.length >= 8) {
      const matches = empList.filter(e => normKey(e.full_name) === rawNameNorm);
      if (matches.length === 1) return matches[0];
    }
  }
  return null;
}

export function buildAttendanceBatchResult({
  filename = 'upload.xlsx',
  sourceType = 'mitra_transaksi',
  rawPunches = [],
  fileHash = '',
  parseAudit = null,
  existingEvents = [],
  existingReviews = [],
  employees = [],
  identityAliases = [],
  settings = DEFAULT_OPS_SETTINGS
}) {
  const cfg = normalizeSettingsFast(settings);
  const priorityList = cfg.attendance.sourcePriority;
  const priorityOf = src => {
    const i = priorityList.indexOf(src);
    return i >= 0 ? i + 1 : 9;
  };

  const confirmedReviewSet = new Set(
    (existingReviews || [])
      .filter(r => r && r.is_confirmed === true && r.employee_no && r.work_date)
      .map(r => `${compactNik(r.employee_no)}|${String(r.work_date).slice(0, 10)}`)
  );

  // Group raw punches by (canonical or raw employee_no + work_date + sourceType)
  const dailyMap = new Map();
  const exceptions = [];
  const rejectedRows = Array.isArray(parseAudit?.rejectedRows) ? [...parseAudit.rejectedRows] : [];

  for (let idxRow = 0; idxRow < rawPunches.length; idxRow++) {
    const row = rawPunches[idxRow];
    const rawDisplayNik = row.employee_no || row.machine_pin || '';
    const emp = resolveAttendanceEmployeeFallback(rawDisplayNik, row.employee_name || '', employees, identityAliases);
    const displayNik = emp ? emp.employee_no : rawDisplayNik;
    const isReholzEmp = isReholzEmployeeRecord(emp, row);
    const reholzTimeOff = String(row.raw_payload?.timeOff || '').trim();
    const reholzRawAtt = String(row.raw_payload?.attCode || row.raw_payload?.rawCode || '').trim();
    const hasReholzOff = Boolean(reholzTimeOff && reholzTimeOff !== '-' && reholzTimeOff !== '—');
    const hasReholzAtt = Boolean(reholzRawAtt && reholzRawAtt !== '-' && reholzRawAtt !== '—');
    let resolvedRawCode = row.raw_code || 'M';
    let resolvedSourceStatus = row.source_status || row.raw_code || 'M';
    if (isReholzEmp && (sourceType === 'radin_xlsx' || sourceType === 'laporan_absensi_sync' || hasReholzOff || hasReholzAtt)) {
      if (hasReholzOff) {
        resolvedRawCode = normalizeReholzAttendanceCode(reholzTimeOff);
        resolvedSourceStatus = resolvedRawCode;
      } else if (hasReholzAtt) {
        resolvedRawCode = normalizeReholzAttendanceCode(reholzRawAtt);
        resolvedSourceStatus = resolvedRawCode === 'H' && (row.check_in || row.check_out || row.punch_time) ? 'M' : resolvedRawCode;
      } else if (row.raw_code && row.raw_code !== '-' && row.raw_code !== '—') {
        resolvedRawCode = normalizeReholzAttendanceCode(row.raw_code) || row.raw_code;
        resolvedSourceStatus = resolvedRawCode === 'H' && (row.check_in || row.check_out || row.punch_time)
          ? 'M'
          : (row.source_status || resolvedRawCode);
      }
    }
    if (!row.work_date || row.work_date < '2000-01-01') {
      const rejItem = {
        sheet_name: row.sheet_name || parseAudit?.sheetName || '',
        excel_row: row.excel_row || (idxRow + 1),
        employee_no: displayNik,
        employee_name: row.employee_name || '',
        work_date: '',
        reason: 'Format tanggal tidak valid'
      };
      rejectedRows.push(rejItem);
      exceptions.push(rejItem);
      continue;
    }

    const rowPair = sanitizePunchPair(row.check_in || '', row.check_out || '');
    const punchT = normalizeTimeString(row.punch_time || '');
    const traceEntry = {
      sheet: row.sheet_name || row.raw_payload?._source?.sheetName || parseAudit?.sheetName || '',
      row: row.excel_row || row.raw_payload?._source?.excelRow || null,
      raw_nik: rawDisplayNik,
      raw_name: row.employee_name || '',
      work_date: row.work_date,
      check_in: rowPair.check_in,
      check_out: rowPair.check_out,
      punch_time: punchT,
      direction: row.direction || '',
      raw_code: resolvedRawCode,
      source_status: resolvedSourceStatus
    };

    const key = `${compactNik(displayNik)}|${row.work_date}|${sourceType}`;
    let entry = dailyMap.get(key);
    if (!entry) {
      const hasEmployeeMatch = Boolean(emp);
      const preJoin = emp?.join_date && row.work_date < emp.join_date;
      const basePayload = row.raw_payload && typeof row.raw_payload === 'object' ? { ...row.raw_payload } : {};
      basePayload.sourceRows = [traceEntry];
      entry = {
        id: `ev-${computeSimpleHashHex(key)}`,
        source_type: sourceType,
        source_priority: priorityOf(sourceType),
        employee_id: emp?.id || null,
        employee_no: displayNik,
        employee_name: emp?.full_name || row.employee_name || '',
        work_date: row.work_date,
        check_in: '',
        check_out: '',
        _inPunches: [],
        _outPunches: [],
        _allPunches: [],
        raw_code: resolvedRawCode,
        source_status: resolvedSourceStatus,
        is_exception: !hasEmployeeMatch || Boolean(preJoin),
        exception_reason: !hasEmployeeMatch
          ? `NIK/PIN "${displayNik}" belum terdaftar di Employee Directory`
          : (preJoin ? `Absensi sebelum Tgl Masuk (${emp.join_date})` : ''),
        raw_payload: basePayload
      };
      dailyMap.set(key, entry);
    } else {
      if (!Array.isArray(entry.raw_payload.sourceRows)) {
        entry.raw_payload.sourceRows = [];
      }
      entry.raw_payload.sourceRows.push(traceEntry);
    }

    if (rowPair.check_in) {
      entry._inPunches.push(rowPair.check_in);
      entry._allPunches.push(rowPair.check_in);
    }
    if (rowPair.check_out) {
      entry._outPunches.push(rowPair.check_out);
      entry._allPunches.push(rowPair.check_out);
    }
    if (punchT) {
      entry._allPunches.push(punchT);
      if (row.direction === 'OUT') entry._outPunches.push(punchT);
      else if (row.direction === 'IN') entry._inPunches.push(punchT);
    }
  }

  const scoreRawEventCompleteness = ev => {
    const san = sanitizePunchPair(ev?.check_in || '', ev?.check_out || '');
    const hasIn = san.check_in ? 2 : 0;
    const hasOut = san.check_out ? 2 : 0;
    const stat = String(ev?.source_status || '').trim().toUpperCase();
    const hasStatus = stat && stat !== '-' && stat !== 'PERLU_PEMERIKSAAN_HR' ? 1 : 0;
    return hasIn + hasOut + hasStatus;
  };

  const existingFp = new Set();
  const existingByFp = new Map();
  const existingByKey = new Map();
  for (const ex of existingEvents || []) {
    if (!ex) continue;
    if (ex.fingerprint) {
      existingFp.add(ex.fingerprint);
      existingByFp.set(ex.fingerprint, ex);
    }
    if (!ex.work_date || !ex.employee_no) continue;
    const k = `${compactNik(ex.employee_no)}|${String(ex.work_date).slice(0, 10)}|${ex.source_type || sourceType}`;
    const prev = existingByKey.get(k);
    if (!prev || scoreRawEventCompleteness(ex) > scoreRawEventCompleteness(prev)) {
      existingByKey.set(k, ex);
    }
  }

  const buildCanonicalFp = ev =>
    `${compactNik(ev.employee_no)}|${ev.work_date}|${ev.source_type}|${ev.check_in || ''}|${ev.check_out || ''}|${ev.raw_code || ''}`;
  const isWeakStatus = val => {
    const s = String(val || '').trim().toUpperCase();
    return !s || s === '-' || s === '—' || s === 'PERLU_PEMERIKSAAN_HR';
  };
  const nonPunchStrongCodes = new Set(['S', 'I', 'A', 'CT', 'CI', 'PC', 'L', 'OFF', 'DS']);
  const snapshotSources = new Set(['laporan_absensi_sync', 'radin_xlsx']);
  const empByNik = new Map();
  for (const e of employees || []) {
    if (e?.employee_no) empByNik.set(compactNik(e.employee_no), e);
  }

  const accepted = [];
  const updated = [];
  const hrLockedSkipped = [];
  let duplicateCount = 0;

  for (const [key, ev] of dailyMap.entries()) {
    const folded = foldDailyPunchTimes({
      rawIn: ev.check_in,
      rawOut: ev.check_out,
      inPunches: ev._inPunches,
      outPunches: ev._outPunches,
      allPunches: ev._allPunches
    });
    ev.check_in = folded.check_in;
    ev.check_out = folded.check_out;
    delete ev._inPunches;
    delete ev._outPunches;
    delete ev._allPunches;

    // Protect HR manually confirmed rows from being overwritten by any new upload
    const empDateKey = `${compactNik(ev.employee_no)}|${ev.work_date}`;
    const rawDateKey = ev.raw_payload?.sourceRows?.[0]?.raw_nik
      ? `${compactNik(ev.raw_payload.sourceRows[0].raw_nik)}|${ev.work_date}`
      : '';
    if (confirmedReviewSet.has(empDateKey) || (rawDateKey && confirmedReviewSet.has(rawDateKey))) {
      hrLockedSkipped.push({
        employee_no: ev.employee_no,
        employee_name: ev.employee_name,
        work_date: ev.work_date,
        reason: 'Sudah disesuaikan manual HR'
      });
      continue;
    }

    const existingEv = existingByKey.get(key) || existingByFp.get(buildCanonicalFp(ev)) || null;
    if (existingEv) {
      const oldSan = sanitizePunchPair(existingEv.check_in || '', existingEv.check_out || '');
      const oldInRaw = oldSan.check_in;
      const oldOutRaw = oldSan.check_out;
      const incSan = sanitizePunchPair(ev.check_in || '', ev.check_out || '');
      const incIn = incSan.check_in;
      const incOut = incSan.check_out;

      const empMatch = (ev.employee_id && (employees || []).find(e => e.id === ev.employee_id)) || empByNik.get(compactNik(ev.employee_no)) || null;
      const isReholzHint = isReholzEmployeeRecord(empMatch, ev);
      const incNormCode = isAutoDayOffEvent(ev)
        ? 'OFF'
        : normalizeStaffAttendanceCode(ev.source_status || ev.raw_code || '', { isReholz: isReholzHint });
      const isIncNonPunch = nonPunchStrongCodes.has(incNormCode);
      const isSnapshotSource = snapshotSources.has(ev.source_type);

      let resolvedIn = oldInRaw;
      let resolvedOut = oldOutRaw;
      if (isIncNonPunch) {
        resolvedIn = incIn;
        resolvedOut = incOut;
      } else if (incIn && incOut) {
        // Complete incoming pair replaces both punches directly (supports later check_in & earlier check_out)
        resolvedIn = incIn;
        resolvedOut = incOut;
      } else if (!incIn && !incOut) {
        // Snapshot sources (Laporan Absensi Sync / Radin) clear old punches; tap logs retain prior punches
        if (isSnapshotSource) {
          resolvedIn = '';
          resolvedOut = '';
        }
      } else if (incIn && !incOut) {
        if (incIn >= '12:00:00' && oldInRaw && oldInRaw < '12:00:00') {
          resolvedIn = oldInRaw;
          resolvedOut = incIn;
        } else if (incIn < '12:00:00' && oldInRaw >= '12:00:00' && !oldOutRaw) {
          resolvedIn = incIn;
          resolvedOut = oldInRaw;
        } else {
          resolvedIn = incIn;
          resolvedOut = oldOutRaw;
        }
      } else if (!incIn && incOut) {
        if (oldInRaw && oldInRaw < '12:00:00') {
          resolvedIn = oldInRaw;
          resolvedOut = incOut;
        } else if (oldInRaw >= '12:00:00' && !oldOutRaw) {
          resolvedIn = '';
          resolvedOut = incOut;
        } else {
          resolvedIn = oldInRaw;
          resolvedOut = incOut;
        }
      }

      const finalPair = sanitizePunchPair(resolvedIn, resolvedOut);
      const mergedIn = finalPair.check_in;
      const mergedOut = finalPair.check_out;

      const oldRaw = String(existingEv.raw_code || '');
      const oldStatus = String(existingEv.source_status || '');
      const incRaw = String(ev.raw_code || '');
      const incStatus = String(ev.source_status || '');

      let mergedRaw = oldRaw;
      let mergedStatus = oldStatus;
      if (isIncNonPunch) {
        mergedRaw = incRaw || incStatus || '';
        mergedStatus = incStatus || incRaw || '';
      } else if (!incIn && !incOut && isSnapshotSource) {
        mergedRaw = incRaw || '';
        mergedStatus = incStatus || '';
      } else if (!isWeakStatus(incStatus)) {
        mergedRaw = incRaw || oldRaw;
        mergedStatus = incStatus;
      } else if ((mergedIn || mergedOut) && isWeakStatus(oldStatus)) {
        mergedRaw = !isWeakStatus(incRaw) ? incRaw : 'H';
        mergedStatus = mergedRaw === 'H' ? 'M' : mergedRaw;
      } else if (!oldStatus.trim()) {
        mergedRaw = incRaw;
        mergedStatus = incStatus;
      }

      const oldPayload = existingEv.raw_payload && typeof existingEv.raw_payload === 'object' ? existingEv.raw_payload : {};
      const incPayload = ev.raw_payload && typeof ev.raw_payload === 'object' ? ev.raw_payload : {};
      const oldKet = normKey(oldPayload.ket || '');
      const incKet = normKey(incPayload.ket || '');
      const oldOrigCode = normKey(oldPayload.rawCode || oldPayload.attCode || '');
      const incOrigCode = normKey(incPayload.rawCode || incPayload.attCode || '');
      const oldTimeOff = normKey(oldPayload.timeOff || oldPayload.timeOffCode || '');
      const incTimeOff = normKey(incPayload.timeOff || incPayload.timeOffCode || '');
      const oldArea = String(oldPayload.area || '').trim();
      const incArea = String(incPayload.area || '').trim();
      const oldShift = String(oldPayload.shift || '').trim();
      const incShift = String(incPayload.shift || '').trim();
      const oldSchedIn = String(oldPayload.scheduleIn || '').trim();
      const incSchedIn = String(incPayload.scheduleIn || '').trim();
      const oldSchedOut = String(oldPayload.scheduleOut || '').trim();
      const incSchedOut = String(incPayload.scheduleOut || '').trim();
      const changedPayload = Boolean(
        incKet !== oldKet
        || incOrigCode !== oldOrigCode
        || incTimeOff !== oldTimeOff
        || incArea !== oldArea
        || incShift !== oldShift
        || incSchedIn !== oldSchedIn
        || incSchedOut !== oldSchedOut
      );

      const changedPunches = mergedIn !== oldInRaw || mergedOut !== oldOutRaw;
      const changedStatus = mergedRaw !== oldRaw || mergedStatus !== oldStatus;
      const changedException = Boolean(existingEv.is_exception) && !ev.is_exception;
      const changedIdentity = Boolean(
        (ev.employee_id && existingEv.employee_id !== ev.employee_id)
        || compactNik(existingEv.employee_no || '') !== compactNik(ev.employee_no || '')
      );

      if (!changedPunches && !changedStatus && !changedException && !changedPayload && !changedIdentity) {
        duplicateCount++;
        continue;
      }

      const prevTrace = Array.isArray(oldPayload.sourceRows) ? oldPayload.sourceRows : [];
      const incTrace = Array.isArray(incPayload.sourceRows) ? incPayload.sourceRows : [];
      const mergedPayload = {
        ...oldPayload,
        ...incPayload,
        sourceRows: [...prevTrace, ...incTrace].slice(-20)
      };
      const mergedEv = {
        ...existingEv,
        ...ev,
        id: existingEv.id,
        employee_id: ev.employee_id || existingEv.employee_id || null,
        check_in: mergedIn,
        check_out: mergedOut,
        raw_code: mergedRaw,
        source_status: mergedStatus,
        raw_payload: mergedPayload,
        is_exception: ev.is_exception,
        exception_reason: ev.is_exception ? ev.exception_reason : '',
        created_at: new Date().toISOString()
      };
      let nextFp = buildCanonicalFp(mergedEv);
      if (existingFp.has(nextFp) && nextFp !== existingEv.fingerprint) {
        nextFp = `${nextFp}|${existingEv.id}`;
      }
      if (existingEv.fingerprint) existingFp.delete(existingEv.fingerprint);
      mergedEv.fingerprint = nextFp;
      existingFp.add(nextFp);
      existingByKey.set(key, mergedEv);

      if (mergedEv.is_exception) {
        exceptions.push({
          employee_no: mergedEv.employee_no,
          employee_name: mergedEv.employee_name,
          work_date: mergedEv.work_date,
          reason: mergedEv.exception_reason
        });
      }
      updated.push(mergedEv);
      continue;
    }

    let fp = buildCanonicalFp(ev);
    if (existingFp.has(fp)) {
      duplicateCount++;
      continue;
    }
    ev.fingerprint = fp;
    existingFp.add(fp);
    existingByKey.set(key, ev);

    if (ev.is_exception) {
      exceptions.push({
        employee_no: ev.employee_no,
        employee_name: ev.employee_name,
        work_date: ev.work_date,
        reason: ev.exception_reason
      });
    }
    accepted.push(ev);
  }

  const allTouched = [...accepted, ...updated];
  const dates = allTouched.map(a => a.work_date).filter(Boolean).sort();
  const resolvedFileHash = fileHash || computeSimpleHashHex(`${filename}|${JSON.stringify(rawPunches)}`);
  const reconciliation = {
    sheetName: parseAudit?.sheetName || '',
    headerRowIndex: Number.isInteger(parseAudit?.headerRowIndex) ? parseAudit.headerRowIndex : null,
    physicalRowCount: Number(parseAudit?.physicalRowCount ?? rawPunches.length),
    dataRowCount: Number(parseAudit?.dataRowCount ?? rawPunches.length),
    parsedValidCount: rawPunches.length,
    rejectedRowCount: rejectedRows.length,
    rejectedRows: rejectedRows.slice(0, 50),
    legendSkippedCount: Number(parseAudit?.skippedLegendRows?.length || 0),
    groupedEventCount: dailyMap.size,
    acceptedCount: accepted.length,
    updatedCount: updated.length,
    duplicateCount,
    hrLockedSkippedCount: hrLockedSkipped.length,
    exceptionCount: exceptions.length,
    warnings: Array.isArray(parseAudit?.warnings) ? parseAudit.warnings : []
  };

  const batch = {
    id: `batch-${computeSimpleHashHex(`${filename}|${resolvedFileHash}|${Date.now()}|${allTouched.length}`)}`,
    source_type: sourceType,
    filename,
    file_hash: resolvedFileHash,
    period_start: dates[0] || null,
    period_end: dates[dates.length - 1] || null,
    row_count: rawPunches.length,
    inserted_count: accepted.length + updated.length,
    duplicate_count: duplicateCount,
    exception_count: exceptions.length,
    status: exceptions.length ? 'partial_exceptions' : 'completed',
    reconciliation,
    created_at: new Date().toISOString()
  };

  return {
    batch,
    accepted,
    updated,
    continuedCount: updated.length,
    duplicateCount,
    hrLockedSkipped,
    hrLockedSkippedCount: hrLockedSkipped.length,
    exceptions,
    rejectedRows,
    reconciliation
  };
}

export function consolidateCrossSourceEvents(rawEvents = [], sourcePriority = [], rangeStart = '', rangeEnd = '') {
  const prio = Array.isArray(sourcePriority) && sourcePriority.length
    ? sourcePriority
    : DEFAULT_OPS_SETTINGS.attendance.sourcePriority;
  const priorityIndex = src => {
    const idx = prio.indexOf(src);
    return idx >= 0 ? idx : 99;
  };
  const isWeakStatus = val => {
    const s = String(val || '').trim().toUpperCase();
    return !s || s === '-' || s === '—' || s === 'PERLU_PEMERIKSAAN_HR';
  };
  const nonPunchStrongCodes = new Set(['S', 'I', 'A', 'CT', 'CI', 'PC', 'L', 'OFF', 'DS']);

  const buckets = new Map();
  for (const ev of rawEvents || []) {
    if (!ev || ev.is_exception === true) continue;
    const wd = String(ev.work_date || '').slice(0, 10);
    if (!wd) continue;
    if (rangeStart && wd < rangeStart) continue;
    if (rangeEnd && wd > rangeEnd) continue;
    const nikKey = compactNik(ev.employee_no || '');
    if (!nikKey) continue;
    const k = `${nikKey}|${wd}`;
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(ev);
  }

  const eventMap = new Map();
  for (const [k, list] of buckets.entries()) {
    const decorated = list.map(ev => {
      const san = sanitizePunchPair(ev.check_in, ev.check_out);
      const isReholz = isReholzEmployeeRecord(null, ev);
      const normCode = isAutoDayOffEvent(ev)
        ? 'OFF'
        : normalizeStaffAttendanceCode(ev.source_status || ev.raw_code || '', { isReholz });
      const isNonPunch = nonPunchStrongCodes.has(normCode);
      const hasStrongStatus = isAutoDayOffEvent(ev) || !isWeakStatus(ev.source_status || ev.raw_code);
      const hasPunch = Boolean(san.check_in || san.check_out);
      const usableRank = ((hasPunch && hasStrongStatus) || isNonPunch)
        ? 0
        : ((hasStrongStatus || hasPunch) ? 1 : 2);
      const ts = ev.created_at ? (Date.parse(ev.created_at) || 0) : 0;
      return { ev, san, isNonPunch, hasStrongStatus, usableRank, ts };
    });

    decorated.sort((a, b) => {
      if (a.usableRank !== b.usableRank) return a.usableRank - b.usableRank;
      const pDiff = priorityIndex(a.ev.source_type) - priorityIndex(b.ev.source_type);
      if (pDiff !== 0) return pDiff;
      return b.ts - a.ts;
    });

    const primaryItem = decorated[0];
    const primary = primaryItem.ev;
    let mergedIn = primaryItem.san.check_in;
    let mergedOut = primaryItem.san.check_out;

    // Only fill missing punch side(s) from secondary non-nonPunch sources; never clobber primary's punches
    if (!primaryItem.isNonPunch && (!mergedIn || !mergedOut)) {
      if (!mergedIn) {
        const morningItem = decorated.find(d => d !== primaryItem && !d.isNonPunch && d.san.check_in && d.san.check_in < '12:00:00');
        const anyInItem = morningItem || decorated.find(d => d !== primaryItem && !d.isNonPunch && d.san.check_in);
        if (anyInItem) mergedIn = anyInItem.san.check_in;
      }
      if (!mergedOut) {
        const outItem = decorated.find(d => d !== primaryItem && !d.isNonPunch && d.san.check_out);
        if (outItem) mergedOut = outItem.san.check_out;
      }
    }

    const sanitizedFinal = sanitizePunchPair(mergedIn, mergedOut);
    mergedIn = sanitizedFinal.check_in;
    mergedOut = sanitizedFinal.check_out;

    eventMap.set(k, {
      ...primary,
      check_in: mergedIn,
      check_out: mergedOut,
      raw_code: primary.raw_code || '',
      source_status: primary.source_status || '',
      raw_payload: primary.raw_payload && typeof primary.raw_payload === 'object' ? { ...primary.raw_payload } : {}
    });
  }
  return eventMap;
}

export function shiftIsoDate(isoDate = '2026-11-06', deltaDays = 0) {
  const baseMs = Date.parse(`${String(isoDate || '2026-11-06').slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(baseMs)) return '2026-11-06';
  const next = new Date(baseMs + Math.round(Number(deltaDays) || 0) * 86400000);
  return next.toISOString().slice(0, 10);
}

const ID_DAY_SHORTS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const ID_DAY_FULL = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

function formatShortIdDate(isoDate) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const dow = d.getUTCDay();
  return `${ID_DAY_FULL[dow]}, ${formatDmyDash(isoDate)}`;
}

export function getWeeklyMealPeriodWindow(anchorDateIso = '2026-11-06', settings = DEFAULT_OPS_SETTINGS) {
  const cfg = normalizeOpsSettings(settings).attendance;
  const startDow = cfg.mealPeriodStartDay ?? 5; // Default 5 = Jumat
  const lengthDays = Math.max(1, cfg.mealPeriodLengthDays ?? 7);
  const cleanAnchor = /^\d{4}-\d{2}-\d{2}$/.test(String(anchorDateIso || '').trim())
    ? String(anchorDateIso).trim()
    : '2026-11-06';
  const anchorDow = new Date(`${cleanAnchor}T00:00:00Z`).getUTCDay();
  const backDays = (anchorDow - startDow + 7) % 7;
  const startDate = shiftIsoDate(cleanAnchor, -backDays);

  const dates = [];
  const dayMeta = [];
  for (let i = 0; i < lengthDays; i++) {
    const dateStr = shiftIsoDate(startDate, i);
    const d = new Date(`${dateStr}T00:00:00Z`);
    const dow = d.getUTCDay();
    dates.push(dateStr);
    dayMeta.push({
      dateStr,
      dayNum: d.getUTCDate(),
      monthNum: d.getUTCMonth() + 1,
      dow,
      dayShort: ID_DAY_SHORTS[dow],
      dayFull: ID_DAY_FULL[dow],
      isSunday: dow === 0
    });
  }
  const endDate = dates[dates.length - 1];
  return {
    startDate,
    endDate,
    dates,
    dayMeta,
    label: `${formatShortIdDate(startDate)} s/d ${formatShortIdDate(endDate)}`
  };
}

export function getStaffPayrollPeriodWindow(periodKey = '2026-12', settings = DEFAULT_OPS_SETTINGS) {
  const cfg = normalizeOpsSettings(settings).attendance;
  const match = String(periodKey || '').match(/^(\d{4})-(\d{2})$/);
  const year = match ? Number(match[1]) : 2026;
  const month = match ? Number(match[2]) : 12;
  const startDay = Number(cfg.cutoffStartDay || 6);
  const endDay = Number(cfg.cutoffEndDay || 5);
  const spansNextMonth = startDay > endDay;
  const endMonth = spansNextMonth ? (month === 12 ? 1 : month + 1) : month;
  const endYear = spansNextMonth && month === 12 ? year + 1 : year;
  const startDate = `${year}-${pad2(month)}-${pad2(startDay)}`;
  const endDate = `${endYear}-${pad2(endMonth)}-${pad2(endDay)}`;

  const dates = [];
  const dayMeta = [];
  const cur = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  while (cur <= end) {
    const iso = cur.toISOString().slice(0, 10);
    const dow = cur.getUTCDay();
    dates.push(iso);
    dayMeta.push({
      dateStr: iso,
      dayNum: cur.getUTCDate(),
      monthNum: cur.getUTCMonth() + 1,
      dow,
      dayShort: ID_DAY_SHORTS[dow],
      isSunday: dow === 0
    });
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return { periodKey: `${year}-${pad2(month)}`, startDate, endDate, dates, dayMeta };
}

export function shiftMonthKey(periodKey = '2026-12', deltaMonths = 0) {
  const m = String(periodKey || '').match(/^(\d{4})-(\d{2})$/);
  const baseY = m ? Number(m[1]) : 2026;
  const baseM = m ? Number(m[2]) - 1 : 11;
  const d = new Date(Date.UTC(baseY, baseM + Math.trunc(Number(deltaMonths) || 0), 1));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
}

export function getStaffPayrollPeriodKeyForDate(isoDate = '2026-12-09', settings = DEFAULT_OPS_SETTINGS) {
  const cfg = normalizeOpsSettings(settings).attendance;
  const clean = String(isoDate || '').trim().slice(0, 10);
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return shiftMonthKey('2026-12', 0);
  const baseKey = `${m[1]}-${m[2]}`;
  const day = Number(m[3]);
  const startDay = Number(cfg.cutoffStartDay || 6);
  const endDay = Number(cfg.cutoffEndDay || 5);
  if (startDay > endDay && day <= endDay) {
    return shiftMonthKey(baseKey, -1);
  }
  return baseKey;
}

export function processStaffAttendancePeriod({
  periodKey = '2026-11',
  employees = [],
  rawEvents = [],
  calendarDays = [],
  holidaySchedules = [],
  leaveBalances = [],
  existingReviews = [],
  mealOverrides = [],
  settings = DEFAULT_OPS_SETTINGS,
  dateRange = null
}) {
  const cfg = normalizeSettingsFast(settings);
  const attCfg = cfg.attendance;
  const win = getStaffPayrollPeriodWindow(periodKey, cfg);
  const rangeStart = dateRange?.startDate ? String(dateRange.startDate).slice(0, 10) : win.startDate;
  const rangeEnd = dateRange?.endDate ? String(dateRange.endDate).slice(0, 10) : win.endDate;
  const calByDate = new Map(calendarDays.map(c => [c.cal_date, c]));
  const reviewMap = new Map(
    existingReviews
      .filter(r => r && r.work_date && r.employee_no)
      .map(r => [`${compactNik(r.employee_no)}|${r.work_date}`, r])
  );
  const mealOvMap = new Map(
    mealOverrides
      .filter(m => m && m.work_date && m.employee_no)
      .map(m => [`${compactNik(m.employee_no)}|${m.work_date}`, m])
  );
  const leaveByNik = new Map();
  const plannedLeaveDateSetByNik = new Map();
  for (const lb of leaveBalances || []) {
    if (!lb || !lb.employee_no) continue;
    const nk = compactNik(lb.employee_no);
    if (!nk) continue;
    if (!leaveByNik.has(nk)) leaveByNik.set(nk, lb);
    if (!plannedLeaveDateSetByNik.has(nk)) plannedLeaveDateSetByNik.set(nk, new Set());
    const dateSet = plannedLeaveDateSetByNik.get(nk);
    const rawDates = Array.isArray(lb.diambil_dates) ? lb.diambil_dates : [];
    for (const item of rawDates) {
      const iso = typeof item === 'string'
        ? (parseExcelOrTextDate(item) || String(item).slice(0, 10))
        : (parseExcelOrTextDate(item?.date || '') || String(item?.date || '').slice(0, 10));
      const src = typeof item === 'object' && item ? String(item.source || 'CT').toUpperCase() : 'CT';
      if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) && src !== 'PC') {
        dateSet.add(iso);
      }
    }
  }
  const holidayScheduleSet = new Set(
    holidaySchedules.map(h => `${compactNik(h.employee_no)}|${h.work_date}`)
  );

  const eventMap = consolidateCrossSourceEvents(rawEvents, attCfg.sourcePriority, rangeStart, rangeEnd);

  const summaries = [];
  const dailyRecords = [];

  for (const emp of employees) {
    if (!emp || !isEmployeeActive(emp)) continue;
    const nikKey = compactNik(emp.employee_no);
    const isDriver = /SOPIR|DRIVER/i.test(String(emp.position || '')) || /SOPIR|DRIVER/i.test(String(emp.department || ''));
    const isReholzEmp = isReholzEmployeeRecord(emp, null);
    const empPlannedCtDates = plannedLeaveDateSetByNik.get(nikKey) || null;

    const counts = {
      H: 0,
      S: 0,
      I: 0,
      A: 0,
      T: 0,
      PA: 0,
      CT: 0,
      CI: 0,
      PC: 0,
      L: 0,
      DS: 0,
      PENDING: 0
    };
    let scheduledWorkDays = 0;
    const empDays = [];

    const mealEx = resolveEmployeeMealException(emp, cfg);

    for (let di = 0; di < win.dates.length; di++) {
      const dateStr = win.dates[di];
      if (dateStr < rangeStart || dateStr > rangeEnd) continue;
      const meta = win.dayMeta[di];
      if (emp.join_date && dateStr < emp.join_date) {
        empDays.push({
          work_date: dateStr,
          dayNum: meta.dayNum,
          dayShort: meta.dayShort,
          isOffDay: false,
          isSunday: meta.isSunday,
          isHoliday: false,
          uploaded_check_in: '',
          uploaded_check_out: '',
          code: '-',
          locked: true,
          source_type: '',
          ruleFlags: [],
          note: 'Belum bergabung'
        });
        continue;
      }

      const cal = calByDate.get(dateStr);
      const dayOfWeek = meta.dow;
      const isWeekend = dayOfWeek === 0 || cal?.day_type === 'WEEKEND';
      const isHoliday = cal?.day_type === 'HOLIDAY' || cal?.day_type === 'CUTI_BERSAMA';
      const isScheduledHolidayWork = holidayScheduleSet.has(`${nikKey}|${dateStr}`);
      const isOffDay = isWeekend || (isHoliday && !isScheduledHolidayWork);
      meta.isHoliday = Boolean(meta.isHoliday || isHoliday);

      const schedule = resolveStaffWorkSchedule(emp, dateStr, cfg);
      const ev = eventMap.get(`${nikKey}|${dateStr}`);
      const review = reviewMap.get(`${nikKey}|${dateStr}`);
      const mealOverride = mealOvMap.get(`${nikKey}|${dateStr}`) || null;
      const hasPlannedAnnualLeave = Boolean(empPlannedCtDates && empPlannedCtDates.has(dateStr));

      const uploadedIn = ev?.check_in || '';
      const uploadedOut = ev?.check_out || '';
      const isLewatHari = /\[LEWAT_HARI\]/i.test(String(review?.reason || ''));
      const reviewIn = normalizeTimeString(review?.check_in_time || '');
      const reviewOut = normalizeTimeString(review?.check_out_time || '');
      const checkIn = (isLewatHari && reviewIn) ? reviewIn : (uploadedIn || reviewIn || '');
      const checkOut = (isLewatHari && reviewOut) ? reviewOut : (uploadedOut || reviewOut || '');
      const reholzOntime = (isReholzEmp || isReholzEmployeeRecord(emp, ev)) && isReholzKetOntime(ev);

      const rawArrivalEval = checkIn
        ? evaluateStaffArrivalStatus({
            checkInTime: checkIn,
            scheduleStart: schedule.startTime,
            settings: cfg,
            manualMealOverride: mealOverride
          })
        : null;
      const arrivalEval = rawArrivalEval && reholzOntime
        ? {
            ...rawArrivalEval,
            isLate: false,
            code: 'H',
            getsMealAllowance: mealOverride && typeof mealOverride.eligible === 'boolean' ? mealOverride.eligible : true,
            mealReason: mealOverride?.reason || 'Ket Reholz: Ontime'
          }
        : rawArrivalEval;
      const rawDepartureEval = checkOut
        ? evaluateStaffDepartureStatus({
            checkOutTime: checkOut,
            scheduleEnd: schedule.endTime,
            workDate: dateStr,
            isOvernight: isLewatHari,
            settings: cfg
          })
        : null;
      const departureEval = rawDepartureEval && reholzOntime
        ? {
            ...rawDepartureEval,
            isEarlyLeave: false,
            isEarlyMealForfeit: false,
            code: 'H'
          }
        : rawDepartureEval;

      const hasIncompletePair = Boolean(checkIn) !== Boolean(checkOut);
      const ruleFlags = [];
      const isLateByRule = !reholzOntime && !(isDriver && attCfg.exemptDriverLateFlag) && Boolean(arrivalEval?.isLate);
      const isEarlyByRule = !reholzOntime && !(isDriver && attCfg.exemptDriverLateFlag) && Boolean(departureEval?.isEarlyLeave);
      if (isLateByRule) ruleFlags.push('T');
      if (isEarlyByRule) ruleFlags.push('PA');
      if (hasIncompletePair && attCfg.mealRequireCheckout !== false) {
        ruleFlags.push(checkIn ? 'Tanpa Clock Out' : 'Tanpa Clock In');
      }

      let finalCode = '';
      let isConfirmed = false;
      let needsReview = false;

      if (attCfg.preserveConfirmedReviews && review?.is_confirmed && review.final_code) {
        finalCode = normalizeStaffAttendanceCode(review.final_code, { isReholz: isReholzEmp });
        isConfirmed = true;
      } else if (hasPlannedAnnualLeave && !isOffDay && !checkIn && !checkOut && !(ev && ['S', 'I', 'A', 'CT', 'CI', 'PC', 'L', 'OFF', 'DS'].includes(isAutoDayOffEvent(ev) ? 'OFF' : normalizeStaffAttendanceCode(ev.source_status || ev.raw_code, { isReholz: isReholzEmp })))) {
        finalCode = 'CT';
        isConfirmed = false;
        needsReview = false;
      } else if (review && review.is_confirmed === false && review.final_code === 'PERLU_PEMERIKSAAN_HR') {
        finalCode = 'PERLU_PEMERIKSAAN_HR';
        isConfirmed = false;
        needsReview = true;
      } else if (ev) {
        const isReholz = isReholzEmp || isReholzEmployeeRecord(emp, ev);
        const rawNorm = isAutoDayOffEvent(ev)
          ? 'OFF'
          : normalizeStaffAttendanceCode(ev.source_status || ev.raw_code, { isReholz });
        if (['S', 'I', 'A', 'CT', 'CI', 'PC', 'L', 'OFF', 'DS'].includes(rawNorm)) {
          finalCode = rawNorm;
        } else if (checkIn && checkOut) {
          if (isOffDay || reholzOntime) {
            finalCode = 'H';
          } else if (isLateByRule && isEarlyByRule) {
            finalCode = attCfg.lateAndEarlyPriority === 'PA' ? 'PA' : 'T';
          } else if (isLateByRule) {
            finalCode = 'T';
          } else if (isEarlyByRule) {
            finalCode = 'PA';
          } else {
            finalCode = 'H';
          }
        } else if (hasIncompletePair && attCfg.mealRequireCheckout !== false && !reholzOntime) {
          finalCode = 'PERLU_PEMERIKSAAN_HR';
          needsReview = true;
        } else if (checkIn || checkOut) {
          if (isOffDay || reholzOntime) {
            finalCode = 'H';
          } else if (isLateByRule && isEarlyByRule) {
            finalCode = attCfg.lateAndEarlyPriority === 'PA' ? 'PA' : 'T';
          } else if (isLateByRule) {
            finalCode = 'T';
          } else if (isEarlyByRule) {
            finalCode = 'PA';
          } else {
            finalCode = 'H';
          }
        } else if (rawNorm === 'H') {
          finalCode = 'H';
        } else if (['T', 'PA'].includes(rawNorm)) {
          finalCode = reholzOntime ? 'H' : rawNorm;
        } else if (isOffDay) {
          finalCode = 'OFF';
        } else if (hasPlannedAnnualLeave) {
          finalCode = 'CT';
        } else {
          finalCode = attCfg.autoMarkNoPunchAs;
          needsReview = finalCode === 'PERLU_PEMERIKSAAN_HR';
        }
      } else if (review?.final_code && !(isOffDay && !review.is_confirmed && String(review.final_code).trim().toUpperCase() === 'L')) {
        finalCode = normalizeStaffAttendanceCode(review.final_code);
        isConfirmed = Boolean(review.is_confirmed);
      } else if (isOffDay) {
        finalCode = 'OFF';
      } else if (hasPlannedAnnualLeave) {
        finalCode = 'CT';
      } else {
        finalCode = attCfg.autoMarkNoPunchAs;
        needsReview = finalCode === 'PERLU_PEMERIKSAAN_HR';
      }

      if (!isOffDay) scheduledWorkDays++;

      if (finalCode === 'PERLU_PEMERIKSAAN_HR') {
        counts.PENDING++;
      } else if (Object.prototype.hasOwnProperty.call(counts, finalCode)) {
        counts[finalCode]++;
      }

      const mealResolution = isOffDay || finalCode === 'OFF'
        ? { eligible: false, overridden: false, amount: 0, reason: 'Libur' }
        : resolveStaffDayMealEligibility({
            employee: emp,
            workDate: dateStr,
            dow: meta.dow,
            isOffDay,
            attCode: finalCode,
            checkIn,
            checkOut,
            arrivalEval,
            departureEval,
            mealOverride,
            settings: cfg
          });
      const staffOtHours = isOffDay || finalCode === 'OFF'
        ? 0
        : computeStaffDayOvertimeHours({
            isOffDay,
            isSaturday: schedule.isSaturday,
            checkIn,
            checkOut,
            scheduleEnd: schedule.endTime,
            isOvernight: isLewatHari,
            settings: cfg
          });
      const exBlocksEkstra = mealEx?.mode === 'none' && !mealEx.includeEkstraMeal;
      const hasCompletePunchForOt = attCfg.mealRequireCheckout === false || Boolean(checkIn && checkOut);
      const ekstraMealAmount = !isOffDay && finalCode !== 'OFF' && !exBlocksEkstra && hasCompletePunchForOt && ['H', 'T', 'PA'].includes(finalCode)
        ? calculateEkstraMeal(staffOtHours, cfg)
        : 0;

      const rec = {
        employee_no: emp.employee_no,
        work_date: dateStr,
        dayNum: meta.dayNum,
        dayShort: meta.dayShort,
        isOffDay,
        isSunday: meta.isSunday,
        isHoliday,
        isLewatHari,
        isOvernight: isLewatHari,
        check_in: checkIn,
        check_out: checkOut,
        uploaded_check_in: uploadedIn,
        uploaded_check_out: uploadedOut,
        scheduleStart: schedule.startTime,
        scheduleEnd: schedule.endTime,
        ruleFlags,
        getsMealAllowance: mealResolution.eligible,
        mealAmount: mealResolution.amount,
        mealReason: mealResolution.reason,
        mealOverridden: mealResolution.overridden,
        overtimeHours: staffOtHours,
        ekstraMealAmount,
        raw_code: ev?.raw_code || '',
        code: finalCode,
        is_confirmed: isConfirmed,
        needs_review: needsReview,
        review_reason: review?.reason || (finalCode === 'CT' && hasPlannedAnnualLeave && !review?.is_confirmed ? 'Cuti Tahunan (Annual Leave)' : ''),
        source_type: ev?.source_type || (finalCode === 'CT' && hasPlannedAnnualLeave ? 'annual_leave' : (isOffDay ? 'calendar' : 'none'))
      };
      empDays.push(rec);
      dailyRecords.push(rec);
    }

    const totalPresent = counts.H + counts.T + counts.PA + counts.DS;
    const totalHadir = Math.round((counts.H + counts.T + counts.PA + counts.DS + counts.CT + counts.CI + counts.PC) * 100) / 100;
    const absenPotong = counts.A;
    const totalPotonganHari = Math.round((absenPotong + counts.T * attCfg.latePenaltyWeight) * 100) / 100;
    const bobotKetidakhadiran = Math.round((absenPotong + counts.S + counts.I + counts.T * attCfg.latePenaltyWeight) * 100) / 100;
    const basis = scheduledWorkDays > 0 ? Math.min(scheduledWorkDays, attCfg.workingDaysBasis) : attCfg.workingDaysBasis;
    const effectivePaidDays = Math.min(attCfg.maxPaidDaysCap, Math.max(0, totalHadir - totalPotonganHari));
    const presencePct = basis > 0 ? Math.round((totalHadir / basis) * 10000) / 100 : 100;
    const absenceRatio = basis > 0 ? bobotKetidakhadiran / basis : 0;
    const evalStatus = absenceRatio > attCfg.warningAbsenceThreshold ? 'Perhatian / Surat Peringatan' : 'Baik';
    const leaveBal = leaveByNik.get(nikKey) || null;

    summaries.push({
      period_key: win.periodKey,
      employee_no: emp.employee_no,
      employee_name: emp.full_name,
      department: emp.department || '',
      position: emp.position || '',
      home_base: emp.home_base || 'PASURUAN',
      company_entity: normalizeCompanyEntity(emp.company_entity || 'MITRA'),
      is_driver: isDriver,
      scheduled_days: scheduledWorkDays,
      counts,
      totalPresent,
      totalHadir,
      absenPotong,
      totalPotonganHari,
      bobotKetidakhadiran,
      effectivePaidDays: Math.round(effectivePaidDays * 100) / 100,
      presencePct,
      evalStatus,
      remainingLeave: leaveBal ? leaveBal.remaining_leave : null,
      leaveCandidate: Boolean(counts.A > 0 && leaveBal && Number(leaveBal.remaining_leave) > 0),
      days: empDays
    });
  }

  return { window: win, summaries, dailyRecords };
}

export function processStaffMealAllowanceReport({
  anchorDateIso = '2026-11-06',
  employees = [],
  rawEvents = [],
  calendarDays = [],
  holidaySchedules = [],
  leaveBalances = [],
  existingReviews = [],
  mealOverrides = [],
  settings = DEFAULT_OPS_SETTINGS
} = {}) {
  const cfg = normalizeSettingsFast(settings);
  const attCfg = cfg.attendance;
  const win = getWeeklyMealPeriodWindow(anchorDateIso, cfg);
  const dailyAmount = Math.round(Number(attCfg.mealAllowanceAmount || 0));

  const calByDate = new Map(calendarDays.map(c => [c.cal_date, c]));
  const reviewMap = new Map(
    existingReviews
      .filter(r => r && r.work_date && r.employee_no)
      .map(r => [`${compactNik(r.employee_no)}|${r.work_date}`, r])
  );
  const mealOvMap = new Map(
    mealOverrides
      .filter(m => m && m.work_date && m.employee_no)
      .map(m => [`${compactNik(m.employee_no)}|${m.work_date}`, m])
  );
  const plannedLeaveDateSetByNik = new Map();
  for (const lb of leaveBalances || []) {
    if (!lb || !lb.employee_no) continue;
    const nk = compactNik(lb.employee_no);
    if (!nk) continue;
    if (!plannedLeaveDateSetByNik.has(nk)) plannedLeaveDateSetByNik.set(nk, new Set());
    const setRef = plannedLeaveDateSetByNik.get(nk);
    for (const item of lb.diambil_dates || []) {
      const iso = typeof item === 'string'
        ? (parseExcelOrTextDate(item) || String(item).slice(0, 10))
        : (parseExcelOrTextDate(item?.date || '') || String(item?.date || '').slice(0, 10));
      const src = typeof item === 'object' && item ? String(item.source || 'CT').toUpperCase() : 'CT';
      if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) && src !== 'PC') setRef.add(iso);
    }
  }
  const holidayScheduleSet = new Set(
    holidaySchedules.map(h => `${compactNik(h.employee_no)}|${h.work_date}`)
  );

  const eventMap = consolidateCrossSourceEvents(rawEvents, attCfg.sourcePriority, win.startDate, win.endDate);

  const dailyTotals = win.dates.map(dateStr => ({
    dateStr,
    eligibleCount: 0,
    totalAmount: 0,
    ekstraMealCount: 0,
    totalEkstraMealAmount: 0,
    totalCombinedAmount: 0
  }));
  const rows = [];
  let grandTotalEligibleDays = 0;
  let grandTotalAmount = 0;
  let grandTotalEkstraMealAmount = 0;
  let grandTotalCombinedAmount = 0;

  for (const emp of employees) {
    if (!emp || !isEmployeeActive(emp)) continue;
    const nikKey = compactNik(emp.employee_no);
    const isReholzEmp = isReholzEmployeeRecord(emp, null);
    const mealEx = resolveEmployeeMealException(emp, cfg);
    const empPlannedCt = plannedLeaveDateSetByNik.get(nikKey) || null;
    const days = [];
    let empEligibleDays = 0;
    let empTotalAmount = 0;
    let empTotalEkstraMealAmount = 0;

    for (let di = 0; di < win.dates.length; di++) {
      const dateStr = win.dates[di];
      const meta = win.dayMeta[di];
      const cal = calByDate.get(dateStr);
      const isWeekend = meta.dow === 0 || cal?.day_type === 'WEEKEND';
      const isHoliday = cal?.day_type === 'HOLIDAY' || cal?.day_type === 'CUTI_BERSAMA';
      const isScheduledHolidayWork = holidayScheduleSet.has(`${nikKey}|${dateStr}`);
      const isOffDay = isWeekend || (isHoliday && !isScheduledHolidayWork);
      meta.isSunday = meta.dow === 0;
      meta.isHoliday = Boolean(meta.isHoliday || isHoliday);
      meta.isOffDay = Boolean(meta.isOffDay || isOffDay);

      const schedule = resolveStaffWorkSchedule(emp, dateStr, cfg);
      const ev = eventMap.get(`${nikKey}|${dateStr}`);
      const review = reviewMap.get(`${nikKey}|${dateStr}`);
      const override = mealOvMap.get(`${nikKey}|${dateStr}`) || null;
      const isLewatHari = /\[LEWAT_HARI\]/i.test(String(review?.reason || ''));
      const revIn = normalizeTimeString(review?.check_in_time || '');
      const revOut = normalizeTimeString(review?.check_out_time || '');
      const checkIn = (isLewatHari && revIn) ? revIn : (ev?.check_in || revIn || '');
      const checkOut = (isLewatHari && revOut) ? revOut : (ev?.check_out || revOut || '');
      const reholzOntime = (isReholzEmp || isReholzEmployeeRecord(emp, ev)) && isReholzKetOntime(ev);
      const hasPlannedCt = Boolean(empPlannedCt && empPlannedCt.has(dateStr));

      let attCode = '';
      if (attCfg.preserveConfirmedReviews && review?.is_confirmed && review.final_code) {
        attCode = normalizeStaffAttendanceCode(review.final_code, { isReholz: isReholzEmp });
      } else if (ev) {
        const isReholz = isReholzEmp || isReholzEmployeeRecord(emp, ev);
        const rawNorm = isAutoDayOffEvent(ev)
          ? 'OFF'
          : normalizeStaffAttendanceCode(ev.source_status || ev.raw_code, { isReholz });
        if (['S', 'I', 'A', 'CT', 'CI', 'PC', 'L', 'OFF', 'DS'].includes(rawNorm)) attCode = rawNorm;
        else if (checkIn || checkOut) attCode = 'H';
        else if (isOffDay) attCode = 'OFF';
        else if (hasPlannedCt) attCode = 'CT';
      } else if (review?.final_code && !(isOffDay && !review.is_confirmed && String(review.final_code).trim().toUpperCase() === 'L')) {
        attCode = normalizeStaffAttendanceCode(review.final_code, { isReholz: isReholzEmp });
      } else if (hasPlannedCt && !isOffDay) {
        attCode = 'CT';
      } else if (isOffDay) {
        attCode = 'OFF';
      }

      const rawArrivalEval = checkIn
        ? evaluateStaffArrivalStatus({
            checkInTime: checkIn,
            scheduleStart: schedule.startTime,
            settings: cfg
          })
        : null;
      const arrivalEval = rawArrivalEval && reholzOntime
        ? {
            ...rawArrivalEval,
            isLate: false,
            code: 'H',
            getsMealAllowance: true,
            mealReason: 'Ket Reholz: Ontime'
          }
        : rawArrivalEval;
      const rawDepartureEval = checkOut
        ? evaluateStaffDepartureStatus({
            checkOutTime: checkOut,
            scheduleEnd: schedule.endTime,
            workDate: dateStr,
            isOvernight: isLewatHari,
            settings: cfg
          })
        : null;
      const departureEval = rawDepartureEval && reholzOntime
        ? {
            ...rawDepartureEval,
            isEarlyLeave: false,
            isEarlyMealForfeit: false,
            code: 'H'
          }
        : rawDepartureEval;

      let eligible = false;
      let overridden = false;
      let reason = '';
      let amount = 0;

      if (emp.join_date && dateStr < emp.join_date) {
        eligible = false;
        reason = 'Belum bergabung';
      } else if (isOffDay || attCode === 'OFF') {
        eligible = false;
        amount = 0;
        reason = 'Libur';
      } else {
        const res = resolveStaffDayMealEligibility({
          employee: emp,
          workDate: dateStr,
          dow: meta.dow,
          isOffDay,
          attCode,
          checkIn,
          checkOut,
          arrivalEval,
          departureEval,
          mealOverride: override,
          settings: cfg
        });
        eligible = res.eligible;
        overridden = res.overridden;
        reason = res.reason;
        amount = res.amount;
      }

      const staffOtHours = (emp.join_date && dateStr < emp.join_date) || isOffDay || attCode === 'OFF'
        ? 0
        : computeStaffDayOvertimeHours({
            isOffDay,
            isSaturday: schedule.isSaturday,
            checkIn,
            checkOut,
            scheduleEnd: schedule.endTime,
            isOvernight: isLewatHari,
            settings: cfg
          });
      const exBlocksEkstra = mealEx?.mode === 'none' && !mealEx.includeEkstraMeal;
      const hasCompletePunchForOt = attCfg.mealRequireCheckout === false || Boolean(checkIn && checkOut);
      const canGetOtMeal = !isOffDay &&
        attCode !== 'OFF' &&
        !exBlocksEkstra &&
        hasCompletePunchForOt &&
        !(emp.join_date && dateStr < emp.join_date) &&
        !['S', 'I', 'A', 'CT', 'CI', 'PC', 'DS', 'L', 'OFF'].includes(attCode);
      const ekstraMealAmount = canGetOtMeal ? calculateEkstraMeal(staffOtHours, cfg) : 0;

      if (eligible) {
        empEligibleDays++;
        empTotalAmount += amount;
        dailyTotals[di].eligibleCount++;
        dailyTotals[di].totalAmount += amount;
      }
      if (ekstraMealAmount > 0) {
        empTotalEkstraMealAmount += ekstraMealAmount;
        dailyTotals[di].ekstraMealCount++;
        dailyTotals[di].totalEkstraMealAmount += ekstraMealAmount;
      }
      dailyTotals[di].totalCombinedAmount += amount + ekstraMealAmount;

      days.push({
        work_date: dateStr,
        dayShort: meta.dayShort,
        dayNum: meta.dayNum,
        dow: meta.dow,
        isSunday: meta.dow === 0,
        isHoliday,
        isOffDay,
        isLewatHari,
        isOvernight: isLewatHari,
        check_in: checkIn,
        check_out: checkOut,
        scheduleStart: schedule.startTime,
        scheduleEnd: schedule.endTime,
        attCode: attCode || (isOffDay ? 'OFF' : ''),
        eligible,
        amount,
        overtimeHours: staffOtHours,
        ekstraMealAmount,
        combinedAmount: amount + ekstraMealAmount,
        overridden,
        reason
      });
    }

    const empTotalCombined = empTotalAmount + empTotalEkstraMealAmount;
    grandTotalEligibleDays += empEligibleDays;
    grandTotalAmount += empTotalAmount;
    grandTotalEkstraMealAmount += empTotalEkstraMealAmount;
    grandTotalCombinedAmount += empTotalCombined;

    rows.push({
      employee_no: emp.employee_no,
      employee_name: emp.full_name,
      department: emp.department || '',
      home_base: emp.home_base || 'PASURUAN',
      company_entity: normalizeCompanyEntity(emp.company_entity || 'MITRA'),
      mealException: mealEx || null,
      days,
      totalEligibleDays: empEligibleDays,
      totalAmount: empTotalAmount,
      totalEkstraMealAmount: empTotalEkstraMealAmount,
      totalCombinedAmount: empTotalCombined
    });
  }

  return {
    window: win,
    dailyAmount,
    saturdayAmount: Math.round(Number(attCfg.saturdayMealAllowanceAmount ?? 7500)),
    rows,
    dailyTotals,
    grandTotalEligibleDays,
    grandTotalAmount,
    grandTotalEkstraMealAmount,
    grandTotalCombinedAmount
  };
}

export function groupMealReportByDepartment(mealReport = null) {
  const base = mealReport && typeof mealReport === 'object'
    ? mealReport
    : {
        window: { dayMeta: [] },
        dailyAmount: 0,
        saturdayAmount: 0,
        rows: [],
        dailyTotals: [],
        grandTotalEligibleDays: 0,
        grandTotalAmount: 0,
        grandTotalEkstraMealAmount: 0,
        grandTotalCombinedAmount: 0
      };
  const dayCount = Array.isArray(base.window?.dayMeta) ? base.window.dayMeta.length : 0;
  const groupsMap = new Map();

  for (const row of base.rows || []) {
    const rawDept = String(row?.department || '').trim().toUpperCase() || 'TANPA DEPARTEMEN';
    const isReholz = isReholzCompanyEntity(row?.company_entity || '') || /RADIN|REHOLZ/.test(rawDept);
    const displayDept = isReholz
      ? (rawDept.includes('PT RADIN MITRA LESTARI') ? rawDept : `${rawDept} - PT Radin Mitra Lestari`)
      : rawDept;
    const groupKey = `${isReholz ? 'REHOLZ' : 'MITRA'}|${rawDept}`;

    if (!groupsMap.has(groupKey)) {
      groupsMap.set(groupKey, {
        department: displayDept,
        rawDepartment: rawDept,
        company_entity: isReholz ? 'REHOLZ' : 'MITRA',
        isReholz,
        rows: [],
        dailyTotals: Array.from({ length: dayCount }, (_, i) => ({
          work_date: base.window?.dayMeta?.[i]?.dateStr || '',
          eligibleCount: 0,
          totalAmount: 0,
          ekstraMealCount: 0,
          totalEkstraMealAmount: 0,
          totalCombinedAmount: 0
        })),
        totalEligibleDays: 0,
        totalAmount: 0,
        totalEkstraMealAmount: 0,
        totalCombinedAmount: 0
      });
    }
    const g = groupsMap.get(groupKey);
    g.rows.push(row);
    g.totalEligibleDays += Number(row.totalEligibleDays || 0);
    g.totalAmount += Number(row.totalAmount || 0);
    g.totalEkstraMealAmount += Number(row.totalEkstraMealAmount || 0);
    g.totalCombinedAmount += Number(row.totalCombinedAmount ?? row.totalAmount ?? 0);

    (row.days || []).forEach((d, idx) => {
      const dt = g.dailyTotals[idx];
      if (!dt) return;
      if (d.eligible) {
        dt.eligibleCount += 1;
        dt.totalAmount += Number(d.amount || 0);
      }
      if ((d.ekstraMealAmount || 0) > 0) {
        dt.ekstraMealCount += 1;
        dt.totalEkstraMealAmount += Number(d.ekstraMealAmount || 0);
      }
      dt.totalCombinedAmount += Number(d.amount || 0) + Number(d.ekstraMealAmount || 0);
    });
  }

  const departments = [...groupsMap.values()].sort((a, b) => {
    if (a.isReholz !== b.isReholz) return a.isReholz ? 1 : -1;
    if (a.rawDepartment === 'TANPA DEPARTEMEN' && b.rawDepartment !== 'TANPA DEPARTEMEN') return 1;
    if (b.rawDepartment === 'TANPA DEPARTEMEN' && a.rawDepartment !== 'TANPA DEPARTEMEN') return -1;
    return a.rawDepartment.localeCompare(b.rawDepartment, 'id');
  });

  return {
    departments,
    global: base
  };
}

export function computeEmployeeDirectoryDelta(incomingRows = [], existingEmployees = []) {
  const existingByNik = new Map(existingEmployees.map(e => [compactNik(e.employee_no), e]));
  const incomingKeys = new Set();
  const compareFields = [
    'full_name',
    'department',
    'position',
    'employment_status',
    'join_date',
    'contract_start_date',
    'contract_end_date',
    'address',
    'phone',
    'home_base',
    'company_entity'
  ];

  const items = [];
  let newCount = 0;
  let changedCount = 0;
  let unchangedCount = 0;
  let conflictCount = 0;

  for (const row of incomingRows) {
    const nikKey = compactNik(row.employee_no || '');
    if (!nikKey) continue;
    if (incomingKeys.has(nikKey)) {
      conflictCount++;
      items.push({
        kind: 'conflict',
        employee_no: row.employee_no,
        full_name: row.full_name,
        reason: 'NIK duplikat di file snapshot baru',
        diffs: [],
        incoming: row,
        existing: existingByNik.get(nikKey) || null
      });
      continue;
    }
    incomingKeys.add(nikKey);
    const existing = existingByNik.get(nikKey);
    if (!existing) {
      newCount++;
      items.push({
        kind: 'new',
        employee_no: row.employee_no,
        full_name: row.full_name,
        reason: 'Karyawan baru di snapshot',
        diffs: compareFields.filter(f => row[f]).map(f => ({ field: f, from: '', to: row[f] })),
        incoming: row,
        existing: null
      });
      continue;
    }

    const diffs = [];
    for (const f of compareFields) {
      let a = String(existing[f] ?? '').trim();
      let b = String(row[f] ?? '').trim();
      if (f === 'home_base') {
        a = normalizeHomeBase(a || 'PASURUAN');
        b = normalizeHomeBase(b || 'PASURUAN');
      } else if (f === 'company_entity') {
        a = normalizeCompanyEntity(a || 'MITRA');
        b = normalizeCompanyEntity(b || 'MITRA');
      }
      if (a !== b) diffs.push({ field: f, from: a, to: b });
    }
    if (diffs.length) {
      changedCount++;
      items.push({
        kind: 'changed',
        employee_no: row.employee_no,
        full_name: row.full_name,
        reason: `${diffs.length} kolom berubah`,
        diffs,
        incoming: row,
        existing
      });
    } else {
      unchangedCount++;
      items.push({
        kind: 'unchanged',
        employee_no: row.employee_no,
        full_name: row.full_name,
        reason: 'Identik',
        diffs: [],
        incoming: row,
        existing
      });
    }
  }

  let notFoundCount = 0;
  for (const ex of existingEmployees) {
    const key = compactNik(ex.employee_no);
    if (key && !incomingKeys.has(key)) {
      notFoundCount++;
      items.push({
        kind: 'not_found',
        employee_no: ex.employee_no,
        full_name: ex.full_name,
        reason: 'Tidak ada pada snapshot terbaru (mungkin resign / tidak diekspor)',
        diffs: [],
        incoming: null,
        existing: ex
      });
    }
  }

  return {
    items,
    summary: { newCount, changedCount, unchangedCount, conflictCount, notFoundCount }
  };
}

export function parseCutiSpreadsheetRows(aoa = [], employees = [], settings = DEFAULT_OPS_SETTINGS, sheet = null) {
  const cfg = normalizeOpsSettings(settings).cuti;
  const headerIdx = findHeaderRowIndex(aoa, [/NAMA/, /CUTI/]);
  const start = headerIdx >= 0 ? headerIdx + 2 : 2;
  const empByName = new Map(employees.map(e => [normKey(e.full_name), e]));
  const rows = [];
  const errors = [];
  let seenNumericNo = false;

  for (let i = start; i < aoa.length; i++) {
    const r = aoa[i];
    if (!Array.isArray(r) || !r[1]) continue;
    const rawName = String(r[1] || '').trim();
    if (!rawName || /^JUMLAH|^TOTAL/i.test(rawName)) continue;

    if (Number.isFinite(Number(r[0])) && String(r[0] ?? '').trim() !== '') {
      seenNumericNo = true;
    }

    // Detect spreadsheet formula errors (#REF! etc.) both from string values, SheetJS cell metadata, or blank No column
    const rowNum = i + 1;
    const sheetHasErr = sheet
      ? ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q'].some(col => {
        const cell = sheet[`${col}${rowNum}`];
        return cell && (cell.t === 'e' || /^#(REF|VALUE|NAME|DIV|N\/A)/i.test(String(cell.w || cell.v || '')));
      })
      : false;
    const rowHasRefErr = sheetHasErr
      || r.some(cell => typeof cell === 'string' && /^#(REF|VALUE|NAME|DIV|N\/A)!/i.test(cell.trim()))
      || (seenNumericNo && String(r[0] ?? '').trim() === '');
    if (rowHasRefErr) {
      errors.push(`Baris ${rowNum} (${rawName}) mengandung error Excel (#REF!), nilai dihitung ulang bersih oleh sistem.`);
    }

    const emp = empByName.get(normKey(rawName)) || null;
    const joinDate = parseExcelOrTextDate(r[3]);
    const renewalDate = parseExcelOrTextDate(r[15]);
    const annualQuota = Number.isFinite(Number(r[5])) ? Number(r[5]) : cfg.defaultAnnualQuota;
    const bersama = Number.isFinite(Number(r[6])) ? Number(r[6]) : cfg.cutiBersamaDeduction;

    const diambilDates = [];
    for (let c = 8; c <= 13; c++) {
      const parsedCt = parseExcelOrTextDate(r[c]);
      if (parsedCt) diambilDates.push(parsedCt);
    }

    const remaining = Math.max(0, annualQuota - bersama - diambilDates.length);
    rows.push({
      id: `cuti-imp-${i}`,
      employee_no: emp?.employee_no || '',
      employee_name: rawName,
      pt_entity: emp ? normalizeCompanyEntity(emp.company_entity) : normalizeCompanyEntity(r[2] || 'MITRA'),
      join_date: joinDate,
      period_label: String(r[16] || '').trim(),
      annual_quota: annualQuota,
      cuti_bersama_used: bersama,
      diambil_dates: diambilDates,
      pending_dates: [],
      remaining_leave: remaining,
      renewal_date: renewalDate,
      unmatched_employee: !emp
    });
  }

  return { rows, errors };
}

export function evaluateCutiConfirmationGate(leaveRow, referenceDateIso = '2026-11-23', settings = DEFAULT_OPS_SETTINGS) {
  const cfg = normalizeOpsSettings(settings).cuti;
  if (!cfg.enableConfirmationGate || !leaveRow?.renewal_date) {
    return { requiresConfirmation: false, daysUntilRenewal: null };
  }
  const refMs = Date.parse(`${referenceDateIso}T00:00:00Z`);
  const renMs = Date.parse(`${leaveRow.renewal_date}T00:00:00Z`);
  if (!Number.isFinite(refMs) || !Number.isFinite(renMs)) {
    return { requiresConfirmation: false, daysUntilRenewal: null };
  }
  const days = Math.round((renMs - refMs) / 86400000);
  const requiresConfirmation = days <= cfg.confirmationDaysThreshold;
  return { requiresConfirmation, daysUntilRenewal: days };
}

export function addMinutesToScheduleCutoff(hhmm = '07:30', thresholdMinutes = 1) {
  const m = String(hhmm || '07:30').trim().match(/^(\d{1,2}):(\d{2})/);
  const baseMin = m ? (Number(m[1]) * 60 + Number(m[2])) : (7 * 60 + 30);
  const offset = Math.max(0, Math.round(Number(thresholdMinutes) || 0) - 1);
  const totalMin = Math.min(23 * 60 + 59, baseMin + offset);
  const hh = Math.floor(totalMin / 60);
  const mm = totalMin % 60;
  return `${pad2(hh)}:${pad2(mm)}:59`;
}

export function resolveStaffWorkSchedule(emp = {}, workDate = '2026-11-02', settings = DEFAULT_OPS_SETTINGS) {
  const cfg = normalizeSettingsFast(settings);
  const ws = cfg.attendance.workSchedules;
  const dow = workDate ? new Date(`${workDate}T00:00:00Z`).getUTCDay() : 1;
  const isSaturday = dow === 6;
  const isSunday = dow === 0;
  const nikKey = compactNik(emp?.employee_no || '');
  const nameKey = normKey(emp?.full_name || '');
  const isReholz = isReholzCompanyEntity(emp?.company_entity || '') ||
    /RADIN|REHOLZ/.test(String(emp?.department || '').toUpperCase());

  // 1. PT Radin Mitra Lestari (ReHolz) — holds phase 2 regardless of Pasuruan / Surabaya station
  if (isReholz) {
    return {
      ruleSource: 'radin_hold',
      homeBase: 'PT RADIN MITRA LESTARI (REHOLZ)',
      isSunday,
      isSaturday,
      startTime: '08:00',
      endTime: isSaturday ? '12:00' : '17:00',
      note: ws.radinPolicy.notes
    };
  }

  // 2. Manual per-employee exception takes top priority for PT MBM Staff
  const manual = (ws.manualExceptions || []).find(ex =>
    (ex.employee_no && compactNik(ex.employee_no) === nikKey) ||
    (ex.full_name && normKey(ex.full_name) === nameKey)
  );
  if (manual) {
    return {
      ruleSource: 'manual_exception',
      homeBase: manual.homeBase || 'Pengecualian Manual',
      isSunday,
      isSaturday,
      startTime: isSaturday ? manual.saturdayStart : manual.weekdayStart,
      endTime: isSaturday ? manual.saturdayEnd : manual.weekdayEnd,
      note: manual.reason || 'Pengecualian manual jadwal staff'
    };
  }

  // 3. Kiln Dry MMD per-person schedule
  const kiln = (ws.kilnDryPersonnel || []).find(k =>
    (k.employee_no && compactNik(k.employee_no) === nikKey) ||
    (k.full_name && normKey(k.full_name) === nameKey)
  );
  if (kiln) {
    return {
      ruleSource: 'kiln_dry_mmd',
      homeBase: 'Kiln Dry (MMD)',
      isSunday,
      isSaturday,
      startTime: isSaturday ? kiln.saturdayStart : kiln.weekdayStart,
      endTime: isSaturday ? kiln.saturdayEnd : kiln.weekdayEnd,
      note: kiln.notes || 'Jadwal Khusus Kiln Dry'
    };
  }

  // 4. Surabaya & Jakarta vs Pasuruan Home Base (PT. Mitra Binamandiri Makmur)
  const canonHomeBase = normalizeHomeBase(emp?.home_base || '');
  const isSbyJkt = canonHomeBase === 'SURABAYA' || canonHomeBase === 'JAKARTA' ||
    /SURABAYA|\bSBY\b|JAKARTA|\bJKT\b/.test(`${emp?.position || ''} ${emp?.address || ''}`.toUpperCase());
  const block = isSbyJkt ? ws.surabayaJakarta : ws.pasuruan;
  return {
    ruleSource: isSbyJkt ? 'surabaya_jakarta' : 'pasuruan',
    homeBase: block.label,
    isSunday,
    isSaturday,
    startTime: isSaturday ? block.saturdayStart : block.weekdayStart,
    endTime: isSaturday ? block.saturdayEnd : block.weekdayEnd,
    note: ''
  };
}

export function computeStaffDayOvertimeHours({
  isOffDay = false,
  isSaturday = false,
  checkIn = '',
  checkOut = '',
  scheduleEnd = '17:00',
  ekstraAnchorEnd = '',
  isOvernight = false,
  settings = null
} = {}) {
  let outSec = timeToSeconds(checkOut);
  const inSec = timeToSeconds(checkIn);
  if (inSec === null || outSec === null) return 0;
  if (isOvernight ? (outSec <= inSec || outSec < 12 * 3600) : (outSec < 6 * 3600 && inSec >= 6 * 3600)) {
    outSec += 86400;
  }
  if (isOffDay) {
    if (outSec <= inSec) return 0;
    return Math.round(((outSec - inSec) / 3600) * 100) / 100;
  }
  const attCfg = settings?.attendance
    ? normalizeSettingsFast(settings).attendance
    : (settings && typeof settings === 'object' ? settings : DEFAULT_OPS_SETTINGS.attendance);
  const satStart = attCfg?.ekstraMealSaturdayStartTime || '15:00';
  const wdStart = attCfg?.ekstraMealWeekdayStartTime || scheduleEnd || '17:00';
  const effectiveAnchor = ekstraAnchorEnd || (isSaturday ? satStart : wdStart);
  const endSec = timeToSeconds(effectiveAnchor);
  if (endSec === null || outSec <= endSec) return 0;
  return Math.round(((outSec - endSec) / 3600) * 100) / 100;
}

export function isReholzSurabayaEmployee(employee = null) {
  if (!employee) return false;
  const entity = normalizeCompanyEntity(employee.company_entity || '');
  const deptUpper = String(employee.department || '').toUpperCase();
  const isReholz = entity === 'REHOLZ' || /RADIN|REHOLZ/.test(deptUpper);
  if (!isReholz) return false;
  const rawHb = String(employee.home_base || employee.branch || employee.cabang || '').trim();
  if (!rawHb) return false;
  return normalizeHomeBase(rawHb) === 'SURABAYA';
}

export function isEmployeeExcludedFromAttendance(employee = null, settingsOrAttCfg = DEFAULT_OPS_SETTINGS) {
  if (!employee) return false;
  if (!isEmployeeActive(employee)) return true;
  if (/ADMIN/i.test(String(employee.employee_no || ''))) return true;
  const cfg = settingsOrAttCfg?.attendance ? normalizeSettingsFast(settingsOrAttCfg) : null;
  const att = cfg ? cfg.attendance : settingsOrAttCfg;
  const drv = cfg ? cfg.driver : settingsOrAttCfg?.driver;

  const excludedNames = Array.isArray(drv?.excludedDriverNames) ? drv.excludedDriverNames : [];
  const nameKey = normKey(employee.full_name || employee.employee_name || '');
  if (nameKey && excludedNames.some(ex => {
    const x = normKey(ex);
    return x && (nameKey === x || nameKey.split(/\s+/).includes(x));
  })) {
    return true;
  }

  const nikKey = compactNik(employee.employee_no || '');
  const excludedAttList = Array.isArray(att?.excludedEmployees) ? att.excludedEmployees : [];
  if (excludedAttList.some(ex =>
    (nikKey && ex.employee_no && compactNik(ex.employee_no) === nikKey) ||
    (nameKey && ex.full_name && normKey(ex.full_name) === nameKey)
  )) {
    return true;
  }

  const list = Array.isArray(att?.mealExceptions) ? att.mealExceptions : [];
  const exRow = list.find(ex =>
    (nikKey && ex.employee_no && compactNik(ex.employee_no) === nikKey) ||
    (nameKey && ex.full_name && normKey(ex.full_name) === nameKey)
  );
  return Boolean(exRow?.excludeAttendance);
}

export function buildDefaultReholzSurabayaMealExceptions(employees = []) {
  const seen = new Set();
  const rows = [];
  const sorted = [...(employees || [])].sort((a, b) =>
    String(a?.full_name || a?.employee_name || '').localeCompare(String(b?.full_name || b?.employee_name || ''), 'id')
  );
  for (const emp of sorted) {
    if (!emp || /ADMIN/i.test(String(emp.employee_no || ''))) continue;
    if (!isReholzSurabayaEmployee(emp)) continue;
    const nikKey = compactNik(emp.employee_no || '');
    if (!nikKey || seen.has(nikKey)) continue;
    seen.add(nikKey);
    rows.push({
      id: `mexc-rhz-${nikKey}`,
      employee_no: String(emp.employee_no || '').trim(),
      full_name: String(emp.full_name || emp.employee_name || '').trim(),
      mode: 'none',
      weekdayAmount: 0,
      saturdayAmount: 0,
      includeEkstraMeal: false,
      excludeAttendance: false,
      reason: 'Reholz Surabaya (Dikecualikan Uang Makan)',
      autoRule: 'reholz_surabaya'
    });
  }
  return rows;
}

export function resolveEmployeeMealException(employee = null, settingsOrAttCfg = DEFAULT_OPS_SETTINGS) {
  if (!employee) return null;
  const att = settingsOrAttCfg?.attendance
    ? normalizeSettingsFast(settingsOrAttCfg).attendance
    : settingsOrAttCfg;
  const list = Array.isArray(att?.mealExceptions) ? att.mealExceptions : [];
  const nikKey = compactNik(employee.employee_no || '');
  const nameKey = normKey(employee.full_name || employee.employee_name || '');
  const manualMatch = list.length
    ? (list.find(ex =>
        (nikKey && ex.employee_no && compactNik(ex.employee_no) === nikKey) ||
        (nameKey && ex.full_name && normKey(ex.full_name) === nameKey)
      ) || null)
    : null;
  if (manualMatch) return manualMatch;
  if (!att?.mealExceptionsManaged && att?.exemptReholzSurabayaFromMeal !== false && isReholzSurabayaEmployee(employee)) {
    return {
      employee_no: employee.employee_no || '',
      full_name: employee.full_name || employee.employee_name || '',
      mode: 'none',
      weekdayAmount: 0,
      saturdayAmount: 0,
      includeEkstraMeal: false,
      excludeAttendance: false,
      reason: 'Reholz Surabaya (Dikecualikan Uang Makan)',
      autoRule: 'reholz_surabaya'
    };
  }
  return null;
}

export function isEmployeeExcludedFromMeal(employee = null, settingsOrAttCfg = DEFAULT_OPS_SETTINGS) {
  if (!employee) return false;
  if (isEmployeeExcludedFromAttendance(employee, settingsOrAttCfg)) return true;
  const ex = resolveEmployeeMealException(employee, settingsOrAttCfg);
  if (!ex) return false;
  return ex.mode === 'none' && !ex.includeEkstraMeal;
}

export function resolveStaffDayMealEligibility({
  employee = null,
  workDate = '',
  dow = null,
  isOffDay = false,
  attCode = '',
  checkIn = '',
  checkOut = '',
  arrivalEval = null,
  departureEval = null,
  mealOverride = null,
  settings = DEFAULT_OPS_SETTINGS
} = {}) {
  const attCfg = normalizeSettingsFast(settings).attendance;
  const resolvedDow = typeof dow === 'number'
    ? dow
    : (workDate ? new Date(`${workDate}T00:00:00Z`).getUTCDay() : 1);
  const mealEx = employee ? resolveEmployeeMealException(employee, attCfg) : null;
  const hasCustomAmount = mealEx?.mode === 'custom_amount';
  const weekdayAmount = hasCustomAmount
    ? Math.max(0, Math.round(Number(mealEx.weekdayAmount ?? 0)))
    : Math.round(Number(attCfg.mealAllowanceAmount ?? 10000));
  const saturdayAmount = hasCustomAmount
    ? Math.max(0, Math.round(Number(mealEx.saturdayAmount ?? 0)))
    : Math.round(Number(attCfg.saturdayMealAllowanceAmount ?? 7500));
  const holidayAmount = hasCustomAmount
    ? weekdayAmount
    : Math.round(Number(attCfg.holidayMealAmount ?? attCfg.mealAllowanceAmount ?? 10000));
  const customHint = hasCustomAmount
    ? `Tarif Khusus${mealEx.reason ? ` (${mealEx.reason})` : ''}`
    : '';

  if (mealOverride && typeof mealOverride.eligible === 'boolean') {
    const rawEligible = Boolean(mealOverride.eligible);
    const amount = rawEligible ? (resolvedDow === 6 ? saturdayAmount : weekdayAmount) : 0;
    const eligible = rawEligible && amount > 0;
    return {
      eligible,
      overridden: true,
      amount,
      reason: mealOverride.reason || (eligible ? 'Override Manual: Dapat' : 'Override Manual: Tidak Dapat')
    };
  }

  if (mealEx?.mode === 'none') {
    return {
      eligible: false,
      overridden: false,
      exceptionMode: 'none',
      amount: 0,
      reason: mealEx.reason
        ? `Pengecualian Karyawan: ${mealEx.reason}`
        : 'Pengecualian Karyawan (Tidak Dapat Uang Makan)'
    };
  }

  if (attCfg.mealAllowanceEnabled === false) {
    return {
      eligible: false,
      overridden: false,
      amount: 0,
      reason: 'Uang Makan Reguler Dinonaktifkan'
    };
  }

  if (['S', 'I', 'A', 'CT', 'CI', 'PC', 'DS'].includes(attCode)) {
    return { eligible: false, overridden: false, amount: 0, reason: `Status ${attCode}` };
  }

  if (((attCode === 'L' || attCode === 'OFF') && !checkIn && !checkOut) || isOffDay) {
    const completeHolPair = attCfg.mealRequireCheckout === false ? Boolean(checkIn || checkOut) : Boolean(checkIn && checkOut);
    if (attCfg.holidayMealEnabled && completeHolPair) {
      if (holidayAmount <= 0) {
        return { eligible: false, overridden: false, amount: 0, reason: customHint || 'Tarif Libur Rp 0' };
      }
      return {
        eligible: true,
        overridden: false,
        amount: holidayAmount,
        reason: customHint || `Masuk Hari Libur (Rp ${holidayAmount.toLocaleString('id-ID')})`
      };
    }
    return { eligible: false, overridden: false, amount: 0, reason: 'Libur' };
  }

  if (attCode === 'H' && attCfg.mealAutoOnManualHadir && !checkIn && !checkOut) {
    if (weekdayAmount <= 0) {
      return { eligible: false, overridden: false, amount: 0, reason: customHint || 'Tarif Khusus Rp 0' };
    }
    return { eligible: true, overridden: false, amount: weekdayAmount, reason: customHint || 'Hadir Manual (H)' };
  }

  if (attCfg.mealRequireCheckout !== false && (!checkIn || !checkOut)) {
    return {
      eligible: false,
      overridden: false,
      amount: 0,
      reason: !checkIn
        ? (!checkOut ? 'Belum ada jam masuk & pulang' : 'Tanpa Clock In (Uang Makan Hangus)')
        : 'Tanpa Clock Out (Uang Makan Hangus)'
    };
  }

  // Hari Sabtu: fleksibel aktif/nonaktif & syarat jam pulang >= cutoff
  if (resolvedDow === 6) {
    if (attCfg.saturdayMealEnabled === false) {
      return {
        eligible: false,
        overridden: false,
        amount: 0,
        reason: 'Uang makan hari Sabtu dinonaktifkan'
      };
    }
    const satCutoff = normalizeTimeString(`${attCfg.saturdayMealCutoffTime || '15:00'}:00`);
    const satCutoffSec = timeToSeconds(satCutoff);
    const inSecSat = timeToSeconds(checkIn);
    let outSec = timeToSeconds(checkOut);
    if (outSec !== null && (departureEval?.isOvernight || (outSec < 12 * 3600 && inSecSat !== null && outSec < inSecSat))) {
      outSec += 86400;
    }
    const satPresent = Boolean(checkIn || checkOut || (attCode === 'H' && attCfg.mealAutoOnManualHadir));
    if (attCfg.saturdayMealRequireCutoff === false && satPresent) {
      if (saturdayAmount <= 0) {
        return { eligible: false, overridden: false, amount: 0, reason: customHint || 'Tarif Khusus Sabtu Rp 0' };
      }
      return {
        eligible: true,
        overridden: false,
        amount: saturdayAmount,
        reason: customHint || `Sabtu hadir (Tanpa batas jam pulang · Rp ${saturdayAmount.toLocaleString('id-ID')})`
      };
    }
    if (departureEval?.isSaturdayMealEligible || (outSec !== null && satCutoffSec !== null && outSec >= satCutoffSec)) {
      if (saturdayAmount <= 0) {
        return { eligible: false, overridden: false, amount: 0, reason: customHint || 'Tarif Khusus Sabtu Rp 0' };
      }
      return {
        eligible: true,
        overridden: false,
        amount: saturdayAmount,
        reason: customHint || `Sabtu pulang >= ${String(attCfg.saturdayMealCutoffTime || '15:00')} (Rp ${saturdayAmount.toLocaleString('id-ID')})`
      };
    }
    return {
      eligible: false,
      overridden: false,
      amount: 0,
      reason: checkOut
        ? `Sabtu pulang < ${String(attCfg.saturdayMealCutoffTime || '15:00')} (Tidak dapat uang makan)`
        : 'Hari Sabtu (Tidak dapat uang makan)'
    };
  }

  // Senin - Jumat: pulang < cutoff uang makan hangus (bila aturan aktif)
  if (attCfg.earlyLeaveMealForfeitEnabled !== false) {
    const earlyCutoff = normalizeTimeString(`${attCfg.earlyLeaveMealCutoffTime || '15:00'}:00`);
    const earlyCutoffSec = timeToSeconds(earlyCutoff);
    const inSecWd = timeToSeconds(checkIn);
    let outSec = timeToSeconds(checkOut);
    if (outSec !== null && (departureEval?.isOvernight || (outSec < 12 * 3600 && inSecWd !== null && outSec < inSecWd))) {
      outSec += 86400;
    }
    if (outSec !== null && earlyCutoffSec !== null && outSec < earlyCutoffSec) {
      return {
        eligible: false,
        overridden: false,
        amount: 0,
        reason: `Pulang < ${String(attCfg.earlyLeaveMealCutoffTime || '15:00')} (Uang Makan Hangus)`
      };
    }
  }

  if (checkIn) {
    const evalArrival = arrivalEval || evaluateStaffArrivalStatus({ checkInTime: checkIn, settings: attCfg });
    const eligible = Boolean(evalArrival?.getsMealAllowance) && weekdayAmount > 0;
    return {
      eligible,
      overridden: false,
      amount: eligible ? weekdayAmount : 0,
      reason: eligible && customHint
        ? `${evalArrival?.mealReason || 'Hadir'} · ${customHint}`
        : (evalArrival?.mealReason || (weekdayAmount <= 0 ? (customHint || 'Tarif Khusus Rp 0') : ''))
    };
  }

  if (attCode === 'H' && attCfg.mealAutoOnManualHadir) {
    if (weekdayAmount <= 0) {
      return { eligible: false, overridden: false, amount: 0, reason: customHint || 'Tarif Khusus Rp 0' };
    }
    return { eligible: true, overridden: false, amount: weekdayAmount, reason: customHint || 'Hadir Manual (H)' };
  }

  return { eligible: false, overridden: false, amount: 0, reason: 'Tidak ada jam masuk' };
}

export function evaluateStaffDepartureStatus({
  checkOutTime = '',
  scheduleEnd = '17:00',
  workDate = '',
  isOvernight = false,
  settings = DEFAULT_OPS_SETTINGS
} = {}) {
  const cfg = normalizeSettingsFast(settings).attendance;
  const normOut = normalizeTimeString(checkOutTime);
  const endSec = timeToSeconds(scheduleEnd);
  if (!normOut || endSec === null) {
    return { hasPunch: false, isEarlyLeave: false, isEarlyMealForfeit: false, isSaturdayMealEligible: false, isOvernight: false, code: '' };
  }
  let outSec = timeToSeconds(normOut);
  const effOvernight = Boolean(isOvernight && outSec < 12 * 3600);
  if (effOvernight) outSec += 86400;
  const thrSec = Math.max(0, Math.round(Number(cfg.earlyLeaveThresholdMinutes ?? 1))) * 60;
  const isEarlyLeave = thrSec === 0 ? (outSec < endSec) : (outSec <= endSec - thrSec);
  const dow = workDate ? new Date(`${workDate}T00:00:00Z`).getUTCDay() : null;
  const earlyMealSec = timeToSeconds(`${cfg.earlyLeaveMealCutoffTime || '15:00'}:00`);
  const satMealSec = timeToSeconds(`${cfg.saturdayMealCutoffTime || '15:00'}:00`);
  const isEarlyMealForfeit = dow !== 6 && earlyMealSec !== null && outSec < earlyMealSec;
  const isSaturdayMealEligible = dow === 6 && satMealSec !== null && outSec >= satMealSec;
  return {
    hasPunch: true,
    isEarlyLeave,
    isEarlyMealForfeit,
    isSaturdayMealEligible,
    isOvernight: Boolean(isOvernight),
    code: isEarlyLeave ? 'PA' : 'H',
    earlyCutoffSec: endSec - thrSec
  };
}

export function evaluateStaffArrivalStatus({
  checkInTime = '',
  scheduleStart = '07:30',
  settings = DEFAULT_OPS_SETTINGS,
  manualMealOverride = null // null | { eligible: boolean, reason: string }
} = {}) {
  const cfg = normalizeSettingsFast(settings).attendance;
  const normIn = normalizeTimeString(checkInTime);
  const lateCutoff = addMinutesToScheduleCutoff(scheduleStart, cfg.lateThresholdMinutes);
  const mealCutoff = addMinutesToScheduleCutoff(scheduleStart, cfg.mealThresholdMinutes);

  if (!normIn) {
    return {
      hasPunch: false,
      isLate: false,
      code: 'PENDING',
      lateCutoff,
      mealCutoff,
      getsMealAllowance: manualMealOverride ? Boolean(manualMealOverride.eligible) : false,
      mealOverridden: Boolean(manualMealOverride),
      mealReason: manualMealOverride?.reason || 'Belum ada jam masuk'
    };
  }

  const isLate = isTimeAfter(normIn, lateCutoff);
  const autoMeal = !isTimeAfter(normIn, mealCutoff);
  const getsMealAllowance = manualMealOverride && typeof manualMealOverride.eligible === 'boolean'
    ? manualMealOverride.eligible
    : autoMeal;

  return {
    hasPunch: true,
    isLate,
    code: isLate ? 'T' : 'H',
    lateCutoff,
    mealCutoff,
    getsMealAllowance,
    mealOverridden: Boolean(manualMealOverride),
    mealReason: manualMealOverride?.reason || (autoMeal ? `Tap <= ${mealCutoff} (Dapat Uang Makan)` : `Tap > ${mealCutoff} (Tidak Dapat Uang Makan)`)
  };
}

export function getIndonesianNationalHolidaysPreset(year = 2026) {
  const y = Number(year) || 2026;
  const presets = {
    2026: [
      { cal_date: '2026-01-01', day_type: 'HOLIDAY', label: 'Tahun Baru 2026 Masehi', notes: 'Libur Nasional' },
      { cal_date: '2026-01-16', day_type: 'HOLIDAY', label: 'Isra Mikraj Nabi Muhammad SAW', notes: 'Libur Nasional' },
      { cal_date: '2026-02-17', day_type: 'HOLIDAY', label: 'Tahun Baru Imlek 2577 Kongzili', notes: 'Libur Nasional' },
      { cal_date: '2026-03-19', day_type: 'HOLIDAY', label: 'Hari Suci Nyepi (Tahun Baru Saka 1948)', notes: 'Libur Nasional' },
      { cal_date: '2026-03-20', day_type: 'HOLIDAY', label: 'Hari Raya Idul Fitri 1447 H (Hari 1)', notes: 'Libur Nasional' },
      { cal_date: '2026-03-21', day_type: 'HOLIDAY', label: 'Hari Raya Idul Fitri 1447 H (Hari 2)', notes: 'Libur Nasional' },
      { cal_date: '2026-04-03', day_type: 'HOLIDAY', label: 'Wafat Yesus Kristus', notes: 'Libur Nasional' },
      { cal_date: '2026-05-01', day_type: 'HOLIDAY', label: 'Hari Buruh Internasional', notes: 'Libur Nasional' },
      { cal_date: '2026-05-14', day_type: 'HOLIDAY', label: 'Kenaikan Yesus Kristus', notes: 'Libur Nasional' },
      { cal_date: '2026-05-27', day_type: 'HOLIDAY', label: 'Hari Raya Idul Adha 1447 H', notes: 'Libur Nasional' },
      { cal_date: '2026-05-31', day_type: 'HOLIDAY', label: 'Hari Raya Waisak 2570 BE', notes: 'Libur Nasional' },
      { cal_date: '2026-06-01', day_type: 'HOLIDAY', label: 'Hari Lahir Pancasila', notes: 'Libur Nasional' },
      { cal_date: '2026-06-16', day_type: 'HOLIDAY', label: '1 Muharam Tahun Baru Islam 1448 H', notes: 'Libur Nasional' },
      { cal_date: '2026-08-17', day_type: 'HOLIDAY', label: 'Proklamasi Kemerdekaan RI', notes: 'Libur Nasional' },
      { cal_date: '2026-08-25', day_type: 'HOLIDAY', label: 'Maulid Nabi Muhammad SAW', notes: 'Libur Nasional' },
      { cal_date: '2026-12-25', day_type: 'HOLIDAY', label: 'Kelahiran Yesus Kristus (Natal)', notes: 'Libur Nasional' }
    ]
  };
  if (presets[y]) return presets[y];
  return [
    { cal_date: `${y}-01-01`, day_type: 'HOLIDAY', label: `Tahun Baru ${y} Masehi`, notes: 'Libur Nasional' },
    { cal_date: `${y}-05-01`, day_type: 'HOLIDAY', label: 'Hari Buruh Internasional', notes: 'Libur Nasional' },
    { cal_date: `${y}-06-01`, day_type: 'HOLIDAY', label: 'Hari Lahir Pancasila', notes: 'Libur Nasional' },
    { cal_date: `${y}-08-17`, day_type: 'HOLIDAY', label: 'Proklamasi Kemerdekaan RI', notes: 'Libur Nasional' },
    { cal_date: `${y}-12-25`, day_type: 'HOLIDAY', label: 'Hari Raya Natal', notes: 'Libur Nasional' }
  ];
}

export function parseHolidayImportRows(aoa = []) {
  if (!Array.isArray(aoa) || !aoa.length) return [];
  const headerIdx = findHeaderRowIndex(aoa, [/TANGGAL|DATE/, /KETERANGAN|NAMA|LIBUR|LABEL/]);
  const start = headerIdx >= 0 ? headerIdx + 1 : 0;
  const header = headerIdx >= 0 ? aoa[headerIdx].map(normKey) : [];
  const findCol = rx => (header.length ? header.findIndex(h => rx.test(h)) : -1);
  const cDate = findCol(/TANGGAL|DATE/);
  const cLabel = findCol(/KETERANGAN|NAMA|LIBUR|LABEL/);
  const cType = findCol(/JENIS|TIPE|TYPE/);
  const cNotes = findCol(/ALASAN|CATATAN|NOTE/);

  const rows = [];
  for (let i = start; i < aoa.length; i++) {
    const r = aoa[i];
    if (!Array.isArray(r) || !r.some(v => String(v ?? '').trim() !== '')) continue;
    const rawDate = cDate >= 0 ? r[cDate] : r[0];
    const calDate = parseExcelOrTextDate(rawDate);
    if (!calDate) continue;
    const label = String((cLabel >= 0 ? r[cLabel] : r[1]) ?? '').trim();
    const rawType = normKey(cType >= 0 ? r[cType] : (r[2] || 'HOLIDAY'));
    let dayType = 'HOLIDAY';
    if (/CUTI/.test(rawType)) dayType = 'CUTI_BERSAMA';
    else if (/WEEKEND|MINGGU/.test(rawType)) dayType = 'WEEKEND';
    else if (/WORKING|KERJA|NORMAL/.test(rawType)) dayType = 'WORKING';
    const notes = String((cNotes >= 0 ? r[cNotes] : r[3]) ?? '').trim() || 'Import Hari Besar Nasional';
    rows.push({
      cal_date: calDate,
      day_type: dayType,
      label: label || 'Hari Besar Nasional',
      notes
    });
  }
  return rows;
}

export function resolveDefaultStaffFocusDate({
  windowDates = [],
  dayMeta = [],
  rawEvents = [],
  todayIso = ''
} = {}) {
  const validDates = new Set(windowDates || []);
  const cleanToday = String(todayIso || '').trim().slice(0, 10);
  if (cleanToday && validDates.has(cleanToday)) {
    return cleanToday;
  }
  const eventDates = (rawEvents || [])
    .map(ev => String(ev?.work_date || '').slice(0, 10))
    .filter(d => d && validDates.has(d))
    .sort();
  if (eventDates.length) {
    return eventDates[eventDates.length - 1];
  }
  const workdays = (dayMeta || []).filter(m => !m.isSunday);
  if (workdays.length) {
    return workdays[workdays.length - 1].dateStr;
  }
  return (windowDates && windowDates[0]) || '2026-11-05';
}

export function countPendingStaffForSelectedDate({
  summaries = [],
  focusDate = 'ALL'
} = {}) {
  const cleanFocus = String(focusDate || 'ALL').trim();
  let count = 0;
  for (const row of summaries || []) {
    const validDays = (row?.days || []).filter(d => d.code !== '-');
    if (!validDays.length) continue;
    let targetDay = null;
    if (cleanFocus && cleanFocus !== 'ALL') {
      targetDay = row.days.find(d => d.work_date === cleanFocus) || null;
    } else {
      targetDay =
        validDays.find(d => d.code === 'PERLU_PEMERIKSAAN_HR' || d.code === 'T' || d.code === 'PA') ||
        validDays[0];
    }
    if (targetDay && targetDay.code === 'PERLU_PEMERIKSAAN_HR' && !targetDay.is_confirmed) {
      count += 1;
    }
  }
  return count;
}

// ============================================================================
// ANNUAL LEAVE (1-YEAR SERVICE ACCRUAL, PC TWO-WAY SYNC & HRMS PULL)
// ============================================================================
function addYearsUtcIso(isoDate = '', deltaYears = 1) {
  const clean = String(isoDate || '').trim().slice(0, 10);
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const y = Number(m[1]) + Math.trunc(Number(deltaYears) || 0);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const maxDay = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return `${y}-${pad2(mo)}-${pad2(Math.min(d, maxDay))}`;
}

export function normalizeLeaveDateEntries(rawDates = [], defaultSource = 'CT') {
  const byDate = new Map();
  for (const item of Array.isArray(rawDates) ? rawDates : []) {
    if (!item) continue;
    const rawDate = typeof item === 'string' ? item : (item.date || item.work_date || '');
    const iso = (/^\d{4}-\d{2}-\d{2}$/.test(String(rawDate).trim())
      ? String(rawDate).trim()
      : parseExcelOrTextDate(rawDate)) || '';
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) continue;
    const src = typeof item === 'object' && item
      ? (String(item.source || item.code || defaultSource).trim().toUpperCase() === 'PC' ? 'PC' : 'CT')
      : (defaultSource === 'PC' ? 'PC' : 'CT');
    const prev = byDate.get(iso);
    if (!prev || src === 'PC') {
      byDate.set(iso, {
        date: iso,
        source: src,
        reason: typeof item === 'object' && item ? String(item.reason || '').trim() : ''
      });
    }
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function computeOneYearLeaveEligibility(joinDateInput, asOfDateIso = '', settings = DEFAULT_OPS_SETTINGS) {
  const cfg = normalizeSettingsFast(settings).cuti;
  const refIso = /^\d{4}-\d{2}-\d{2}$/.test(String(asOfDateIso || '').trim())
    ? String(asOfDateIso).trim()
    : new Date().toISOString().slice(0, 10);
  const joinIso = (/^\d{4}-\d{2}-\d{2}$/.test(String(joinDateInput || '').trim())
    ? String(joinDateInput).trim()
    : parseExcelOrTextDate(joinDateInput)) || '';

  if (!joinIso) {
    return {
      hasJoinDate: false,
      eligible: false,
      joinDate: '',
      serviceYears: 0,
      serviceMonths: 0,
      periodStart: '',
      periodEnd: '',
      renewalDate: '',
      periodLabel: 'Tgl Masuk Belum Diisi',
      annualQuota: 0,
      cutiBersamaUsed: 0
    };
  }

  const firstAnniv = addYearsUtcIso(joinIso, 1);
  const jMs = Date.parse(`${joinIso}T00:00:00Z`);
  const rMs = Date.parse(`${refIso}T00:00:00Z`);
  const serviceMonths = Number.isFinite(jMs) && Number.isFinite(rMs) && rMs >= jMs
    ? Math.max(0, Math.floor((rMs - jMs) / (30.4375 * 86400000)))
    : 0;

  if (refIso < firstAnniv) {
    return {
      hasJoinDate: true,
      eligible: false,
      joinDate: joinIso,
      serviceYears: 0,
      serviceMonths,
      periodStart: joinIso,
      periodEnd: shiftIsoDate(firstAnniv, -1),
      renewalDate: firstAnniv,
      periodLabel: `Masa Kerja < 1 Tahun (Timbul ${formatDmyDash(firstAnniv)})`,
      annualQuota: 0,
      cutiBersamaUsed: 0
    };
  }

  let cycleYears = 1;
  while (cycleYears < 60 && addYearsUtcIso(joinIso, cycleYears + 1) <= refIso) {
    cycleYears += 1;
  }
  const cycleStart = addYearsUtcIso(joinIso, cycleYears);
  const cycleNext = addYearsUtcIso(joinIso, cycleYears + 1);
  const cycleEnd = shiftIsoDate(cycleNext, -1);

  return {
    hasJoinDate: true,
    eligible: true,
    joinDate: joinIso,
    serviceYears: cycleYears,
    serviceMonths,
    periodStart: cycleStart,
    periodEnd: cycleEnd,
    renewalDate: cycleNext,
    periodLabel: `${formatDmyDash(cycleStart)} s/d ${formatDmyDash(cycleEnd)}`,
    annualQuota: Math.max(0, Number(cfg.defaultAnnualQuota ?? 12)),
    cutiBersamaUsed: Math.max(0, Number(cfg.cutiBersamaDeduction ?? 6))
  };
}

const UUID_FORMAT_RX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizeUuidOrNull(value) {
  const s = String(value ?? '').trim();
  if (!s) return null;
  return UUID_FORMAT_RX.test(s) ? s.toLowerCase() : null;
}

export function normalizeLeaveDbStatus(status = '', eligible = true) {
  const s = String(status || '').trim().toLowerCase();
  if (s === 'active' || s === 'pending_review' || s === 'exception') return s;
  return eligible ? 'active' : 'pending_review';
}

export function resolveLeavePlantDisplay(emp = null, raw = {}, ptEntity = 'MITRA') {
  const normPt = normalizeCompanyEntity(
    ptEntity ||
    emp?.company_entity ||
    raw?.PT ||
    raw?.pt ||
    raw?.pt_entity ||
    raw?.PERUSAHAAN ||
    'MITRA'
  );
  const rawPlant =
    raw?.PLANT ??
    raw?.plant ??
    raw?.['HOME BASE'] ??
    raw?.home_base ??
    emp?.home_base ??
    '';
  const cleanPlant = String(rawPlant || '').trim();
  if (cleanPlant) {
    return normalizeHomeBase(cleanPlant) || cleanPlant.toUpperCase();
  }
  return normPt === 'REHOLZ' ? 'RADIN' : 'MITRA';
}

export function reconcileAnnualLeaveRecords({
  employees = [],
  existingBalances = [],
  staffReviews = [],
  settings = DEFAULT_OPS_SETTINGS,
  asOfDate = ''
} = {}) {
  const cfg = normalizeSettingsFast(settings);
  const refIso = /^\d{4}-\d{2}-\d{2}$/.test(String(asOfDate || '').trim())
    ? String(asOfDate).trim()
    : new Date().toISOString().slice(0, 10);

  const existingByNik = new Map();
  for (const row of existingBalances || []) {
    if (!row) continue;
    const nk = compactNik(row.employee_no || '');
    if (nk && !existingByNik.has(nk)) existingByNik.set(nk, row);
  }

  const pcByNik = new Map();
  for (const rev of staffReviews || []) {
    if (!rev || rev.is_confirmed !== true) continue;
    const code = normalizeStaffAttendanceCode(rev.final_code || '');
    if (code !== 'PC') continue;
    const wd = String(rev.work_date || '').slice(0, 10);
    const nk = compactNik(rev.employee_no || '');
    if (!nk || !wd) continue;
    if (!pcByNik.has(nk)) pcByNik.set(nk, []);
    pcByNik.get(nk).push({ date: wd, source: 'PC', reason: String(rev.reason || 'Potong Cuti (Absensi)').trim() });
  }

  const records = [];
  const seenNiks = new Set();

  const staffList = (employees || []).filter(emp => {
    if (!emp || !isEmployeeActive(emp)) return false;
    if (/ADMIN/i.test(String(emp.employee_no || ''))) return false;
    if (/SOPIR|DRIVER/i.test(String(emp.position || '')) || /SOPIR|DRIVER/i.test(String(emp.department || ''))) return false;
    return true;
  });

  for (const emp of staffList) {
    const nk = compactNik(emp.employee_no || '');
    if (!nk || seenNiks.has(nk)) continue;
    seenNiks.add(nk);

    const existing = existingByNik.get(nk) || null;
    const joinDate = emp.join_date || existing?.join_date || '';
    const elig = computeOneYearLeaveEligibility(joinDate, refIso, cfg);

    const storedManualEntries = normalizeLeaveDateEntries(existing?.diambil_dates || [], 'CT')
      .filter(e => e.source !== 'PC');
    const allPcEntries = normalizeLeaveDateEntries(pcByNik.get(nk) || [], 'PC');
    const activePcEntries = elig.eligible && elig.periodStart && elig.periodEnd
      ? allPcEntries.filter(p => p.date >= elig.periodStart && p.date <= elig.periodEnd)
      : allPcEntries;

    const mergedMap = new Map();
    for (const ct of storedManualEntries) {
      mergedMap.set(ct.date, { ...ct, source: 'CT' });
    }
    for (const pc of activePcEntries) {
      mergedMap.set(pc.date, { ...pc, source: 'PC' });
    }
    const mergedEntries = [...mergedMap.values()].sort((a, b) => a.date.localeCompare(b.date));
    const ctCount = mergedEntries.filter(x => x.source === 'CT').length;
    const pcCount = mergedEntries.filter(x => x.source === 'PC').length;

    const annualQuota = elig.eligible
      ? (existing && Number.isFinite(Number(existing.annual_quota)) && Number(existing.annual_quota) > 0 && existing.period_label === elig.periodLabel
          ? Number(existing.annual_quota)
          : elig.annualQuota)
      : 0;
    const cutiBersama = elig.eligible
      ? (existing && Number.isFinite(Number(existing.cuti_bersama_used)) && existing.period_label === elig.periodLabel
          ? Number(existing.cuti_bersama_used)
          : elig.cutiBersamaUsed)
      : 0;
    const pendingEntries = normalizeLeaveDateEntries(existing?.pending_dates || [], 'CT');
    const remainingLeave = elig.eligible
      ? Math.max(0, annualQuota - cutiBersama - mergedEntries.length)
      : 0;
    const ptEntity = normalizeCompanyEntity(emp.company_entity || existing?.pt_entity || 'MITRA');
    const plant = resolveLeavePlantDisplay(emp, existing || {}, ptEntity);

    records.push({
      id: existing?.id || `cuti-${nk.toLowerCase()}`,
      employee_id: normalizeUuidOrNull(emp.id) || normalizeUuidOrNull(existing?.employee_id) || null,
      employee_no: emp.employee_no || existing?.employee_no || '',
      employee_name: emp.full_name || existing?.employee_name || '',
      pt_entity: ptEntity,
      plant,
      home_base: plant,
      department: emp.department || '',
      join_date: elig.joinDate || null,
      service_years: elig.serviceYears,
      service_months: elig.serviceMonths,
      eligible_for_leave: elig.eligible,
      period_label: elig.periodLabel,
      period_start: elig.periodStart,
      period_end: elig.periodEnd,
      annual_quota: annualQuota,
      cuti_bersama_used: cutiBersama,
      diambil_dates: mergedEntries.filter(e => e.source === 'CT').map(e => e.date),
      taken_entries: mergedEntries,
      ct_count: ctCount,
      pc_count: pcCount,
      pending_dates: pendingEntries.map(e => e.date),
      remaining_leave: remainingLeave,
      renewal_date: elig.renewalDate || null,
      unmatched_employee: false,
      confirmation_required: Boolean(existing?.confirmation_required),
      status: normalizeLeaveDbStatus(existing?.status || '', elig.eligible),
      notes: existing?.notes || ''
    });
  }

  // Keep any unmatched historical rows from existingBalances if present
  for (const ex of existingBalances || []) {
    const nk = compactNik(ex?.employee_no || '');
    if (!nk || seenNiks.has(nk)) continue;
    seenNiks.add(nk);
    const taken = normalizeLeaveDateEntries(ex.diambil_dates || [], 'CT');
    const elig = computeOneYearLeaveEligibility(ex.join_date || '', refIso, cfg);
    const annualQuota = elig.eligible ? Number(ex.annual_quota ?? elig.annualQuota) : 0;
    const cutiBersama = elig.eligible ? Number(ex.cuti_bersama_used ?? elig.cutiBersamaUsed) : 0;
    const rem = elig.eligible ? Math.max(0, annualQuota - cutiBersama - taken.length) : 0;
    const ptEntity = normalizeCompanyEntity(ex.pt_entity || 'MITRA');
    const plant = resolveLeavePlantDisplay(null, ex, ptEntity);
    records.push({
      ...ex,
      employee_id: normalizeUuidOrNull(ex.employee_id) || null,
      pt_entity: ptEntity,
      plant,
      home_base: plant,
      eligible_for_leave: elig.eligible,
      service_years: elig.serviceYears,
      service_months: elig.serviceMonths,
      period_label: elig.periodLabel || ex.period_label || '',
      annual_quota: annualQuota,
      cuti_bersama_used: cutiBersama,
      diambil_dates: taken.map(e => e.date),
      taken_entries: taken,
      ct_count: taken.filter(e => e.source === 'CT').length,
      pc_count: taken.filter(e => e.source === 'PC').length,
      remaining_leave: rem,
      renewal_date: elig.renewalDate || ex.renewal_date || null,
      unmatched_employee: true,
      status: normalizeLeaveDbStatus(ex.status || '', false)
    });
  }

  return records.sort((a, b) =>
    String(a.employee_no || '').localeCompare(String(b.employee_no || ''), 'id') ||
    String(a.employee_name || '').localeCompare(String(b.employee_name || ''), 'id')
  );
}

export function parseHrmsLeavePullRows(rawRows = [], employees = [], settings = DEFAULT_OPS_SETTINGS, asOfDate = '') {
  const cfg = normalizeSettingsFast(settings);
  const empByNik = new Map();
  const empByName = new Map();
  for (const emp of employees || []) {
    if (!emp) continue;
    const nk = compactNik(emp.employee_no || '');
    if (nk && !empByNik.has(nk)) empByNik.set(nk, emp);
    const nm = normKey(emp.full_name || '');
    if (nm) {
      if (!empByName.has(nm)) empByName.set(nm, []);
      empByName.get(nm).push(emp);
    }
  }

  const refIso = /^\d{4}-\d{2}-\d{2}$/.test(String(asOfDate || '').trim())
    ? String(asOfDate).trim()
    : new Date().toISOString().slice(0, 10);

  const rows = [];
  const unmatched = [];
  const seenNiks = new Set();
  let underOneYearCount = 0;

  for (const raw of Array.isArray(rawRows) ? rawRows : []) {
    if (!raw || typeof raw !== 'object') continue;
    const rawNik = String(raw.NIK ?? raw.nik ?? raw.employee_no ?? raw.employeeNik ?? '').trim();
    const rawName = String(raw.NAMA ?? raw.nama ?? raw['NAMA KARYAWAN'] ?? raw['NAMA PEGAWAI'] ?? raw.full_name ?? raw.employee_name ?? raw.name ?? '').trim();
    const nk = compactNik(rawNik);
    let emp = nk ? (empByNik.get(nk) || null) : null;
    if (!emp && !nk && rawName) {
      const nameHits = empByName.get(normKey(rawName)) || [];
      if (nameHits.length === 1) emp = nameHits[0];
    }

    if (!emp && !nk) {
      if (rawName) unmatched.push({ employee_no: rawNik, employee_name: rawName });
      continue;
    }

    const resolvedNik = emp?.employee_no || rawNik;
    const resolvedNk = compactNik(resolvedNik);
    if (!resolvedNk || seenNiks.has(resolvedNk)) continue;
    seenNiks.add(resolvedNk);

    const joinRaw =
      emp?.join_date ||
      raw.join_date ||
      raw.tgl_masuk ||
      raw['TANGGAL MASUK'] ||
      raw['TGL MASUK'] ||
      raw.tglMasuk ||
      '';
    const elig = computeOneYearLeaveEligibility(joinRaw, refIso, cfg);
    if (!elig.eligible) underOneYearCount += 1;

    const rawDatesList = [];
    if (Array.isArray(raw.diambil_dates)) rawDatesList.push(...raw.diambil_dates);
    if (Array.isArray(raw.dates)) rawDatesList.push(...raw.dates);

    // Prefer HRMS authoritative __CUTI_DATE_ISO map per CT1..CT12 slot first, then fallback to display fields
    const isoMap = raw.__CUTI_DATE_ISO && typeof raw.__CUTI_DATE_ISO === 'object' ? raw.__CUTI_DATE_ISO : null;
    for (let slot = 1; slot <= 12; slot++) {
      const isoSlotVal = isoMap
        ? (isoMap[`CT${slot}`] || isoMap[`CT ${slot}`] || isoMap[`PENGAMBILAN ${slot}`] || isoMap[`PENGAMBILAN${slot}`] || '')
        : '';
      if (isoSlotVal) {
        rawDatesList.push(isoSlotVal);
        continue;
      }
      const slotRaw =
        raw[`CT${slot}`] ??
        raw[`CT ${slot}`] ??
        raw[`PENGAMBILAN ${slot}`] ??
        raw[`PENGAMBILAN${slot}`] ??
        raw[`Tgl ${slot}`] ??
        raw[`tgl${slot}`] ??
        '';
      if (slotRaw) {
        String(slotRaw).split(/[,;\n]+/).forEach(part => {
          const t = part.trim();
          if (t) rawDatesList.push(t);
        });
      }
    }
    for (const k of ['tanggal_cuti', 'tanggal']) {
      if (raw[k]) {
        String(raw[k]).split(/[,;\n]+/).forEach(part => {
          const t = part.trim();
          if (t) rawDatesList.push(t);
        });
      }
    }

    const cleanCtDates = normalizeLeaveDateEntries(rawDatesList, 'CT').map(d => d.date);
    const rawQuotaNum = Number(raw.annual_quota ?? raw['JUMLAH CUTI'] ?? raw['Jumlah Cuti'] ?? raw['HAK CUTI'] ?? raw['Hak Cuti']);
    const annualQuota = elig.eligible
      ? (Number.isFinite(rawQuotaNum) && rawQuotaNum > 0 ? rawQuotaNum : elig.annualQuota)
      : 0;
    const rawBersama = Number(raw.cuti_bersama_used ?? raw['CUTI BERSAMA'] ?? raw['Cuti Bersama'] ?? raw.cuti_bersama ?? raw.bersama);
    const cutiBersama = elig.eligible
      ? (Number.isFinite(rawBersama) && rawBersama >= 0
          ? Math.max(0, Math.min(annualQuota, rawBersama))
          : elig.cutiBersamaUsed)
      : 0;
    const remaining = elig.eligible
      ? Math.max(0, annualQuota - cutiBersama - cleanCtDates.length)
      : 0;

    const rawPtVal = raw.pt_entity ?? raw.PT ?? raw.pt ?? raw.PERUSAHAAN ?? raw.DEPARTEMENT ?? raw.DEPARTMENT ?? '';
    const ptEntity = normalizeCompanyEntity(emp?.company_entity || rawPtVal || 'MITRA');
    const plant = resolveLeavePlantDisplay(emp, raw, ptEntity);

    rows.push({
      id: `cuti-${resolvedNk.toLowerCase()}`,
      employee_id: normalizeUuidOrNull(emp?.id) || null,
      employee_no: resolvedNik,
      employee_name: emp?.full_name || rawName || resolvedNik,
      pt_entity: ptEntity,
      plant,
      home_base: plant,
      join_date: elig.joinDate || null,
      eligible_for_leave: elig.eligible,
      period_label: elig.periodLabel || String(raw['PERIODE CUTI'] || raw['Periode Cuti'] || raw.period_label || '').trim(),
      annual_quota: annualQuota,
      cuti_bersama_used: cutiBersama,
      diambil_dates: cleanCtDates,
      pending_dates: [],
      remaining_leave: remaining,
      renewal_date: elig.renewalDate || parseExcelOrTextDate(raw['TERBIT CUTI BARU'] || raw['Terbit Cuti Baru'] || raw.renewal_date) || null,
      unmatched_employee: !emp,
      status: normalizeLeaveDbStatus('', elig.eligible && Boolean(emp)),
      notes: 'Tarik dari HRMS (NIK)'
    });
  }

  return { rows, unmatched, underOneYearCount };
}



