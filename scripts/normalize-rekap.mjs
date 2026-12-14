import fs from 'node:fs';
import { read, utils, write } from '../node_modules/xlsx/xlsx.mjs';
import { QUESTIONS, computeDisc } from '../assets/js/disc-engine.js';
import {
  CANDIDATE_IMPORT_HEADERS,
  DISC_IMPORT_HEADERS,
  parseCandidateImportRows,
  parseDiscImportRows,
  parseSpreadsheetDateToIso,
  parseSpreadsheetTimestampToIso
} from '../assets/js/workspace-logic.js';

const LETTERS = ['A', 'B', 'C', 'D'];
const DISC_HEADERS_WITH_DATE = [...DISC_IMPORT_HEADERS, 'Completed Date'];

const NONE_RE = /^(tidak\s*ada|tidak|tdk\s*ada|nihil|none|no|-+|_+|\.+|0)$/i;
function cleanStr(val) {
  return String(val ?? '').replace(/\s+/g, ' ').trim();
}
function nonEmptyMeaningful(val) {
  const s = cleanStr(val);
  if (!s || NONE_RE.test(s)) return '';
  return s;
}
function normalizePhone(val) {
  const raw = nonEmptyMeaningful(val);
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) return `0${digits.slice(2)}`;
  if (digits.startsWith('8')) return `0${digits}`;
  return digits;
}
function normalizeGender(val) {
  const s = cleanStr(val);
  if (!s) return '';
  if (/^l/i.test(s)) return 'Laki-laki';
  if (/^(p|w|f)/i.test(s)) return 'Perempuan';
  return s;
}
function normalizeNationality(val) {
  const s = cleanStr(val).toLowerCase();
  if (!s) return 'WNI';
  if (s === 'wni' || s.includes('indo') || s === 'islam') return 'WNI';
  if (s === 'wna') return 'WNA';
  return cleanStr(val);
}
function normalizeReligion(val) {
  const s = cleanStr(val);
  if (!s) return '';
  if (s.toLowerCase() === 'kristen') return 'Kristen Protestan';
  return s;
}
function normalizeBloodType(val) {
  const s = cleanStr(val);
  if (!s) return '';
  if (/belum|tidak/i.test(s)) return 'Tidak tahu';
  return s.toUpperCase();
}
function normalizeNameKey(val) {
  return cleanStr(val).toLowerCase().replace(/[^a-z0-9]/g, '');
}
function excelSerialToDateOnly(val) {
  return parseSpreadsheetDateToIso(val) || '';
}
function computeAgeFromIso(birthIso, refIso) {
  const m = String(birthIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const by = Number(m[1]);
  if (by < 1945 || by > 2012) return '';
  const r = String(refIso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  const ry = r ? Number(r[1]) : 2026;
  const rm = r ? Number(r[2]) : 11;
  const rd = r ? Number(r[3]) : 1;
  let age = ry - by;
  const bm = Number(m[2]);
  const bd = Number(m[3]);
  if (rm < bm || (rm === bm && rd < bd)) age -= 1;
  return age >= 15 && age <= 75 ? String(age) : '';
}
function deriveLatestEducation(row) {
  if (nonEmptyMeaningful(row[80])) return 'S1';
  if (nonEmptyMeaningful(row[76])) return 'D3';
  if (nonEmptyMeaningful(row[72])) return 'SMA / SMK';
  if (nonEmptyMeaningful(row[69])) return 'SMP / Sederajat';
  if (nonEmptyMeaningful(row[65])) return 'SD / Sederajat';
  return '';
}

function forceTextColumns(ws, colNames = []) {
  const range = utils.decode_range(ws['!ref'] || 'A1');
  const headers = [];
  for (let c = range.s.c; c <= range.e.c; c++) {
    const addr = utils.encode_cell({ r: range.s.r, c });
    headers[c] = ws[addr]?.v ?? '';
  }
  const targetCols = new Set(
    headers.map((h, idx) => (colNames.includes(h) ? idx : -1)).filter(idx => idx >= 0)
  );
  for (let r = range.s.r + 1; r <= range.e.r; r++) {
    for (const c of targetCols) {
      const addr = utils.encode_cell({ r, c });
      if (ws[addr] && ws[addr].v !== '') {
        ws[addr].t = 's';
        ws[addr].v = String(ws[addr].v);
        ws[addr].z = '@';
      }
    }
  }
}

// 1. Read source workbooks
const wbApplicant = read(fs.readFileSync('Rekap Applicant Form.xlsx'));
const wbDisc = read(fs.readFileSync('Rekap DISC.xlsx'));

const appSheetName = wbApplicant.SheetNames[0];
const rawAppMatrix = utils.sheet_to_json(wbApplicant.Sheets[appSheetName], { header: 1, defval: '' });
const validAppRows = rawAppMatrix
  .slice(1)
  .map((row, idx) => ({ excelRow: idx + 2, row }))
  .filter(({ row }) => row.some(cell => cleanStr(cell) !== ''));

const candidateReadyRows = [];
const candidateReviewRows = [];
const applicantMatchPool = [];

for (const { excelRow, row } of validAppRows) {
  const fullName = cleanStr(row[2]);
  const position = cleanStr(row[1]);
  const rawKtp = cleanStr(row[13]);
  const ktpDigits = rawKtp.replace(/\D/g, '');
  const submittedIso = parseSpreadsheetTimestampToIso(row[0]) || '';
  const submittedDateOnly = submittedIso.slice(0, 10);
  const birthIso = excelSerialToDateOnly(row[6]);

  applicantMatchPool.push({
    excelRow,
    fullName,
    nameKey: normalizeNameKey(fullName),
    rawKtp,
    ktpDigits,
    position,
    submittedIso
  });

  const reviewNotes = [];
  if (!fullName) reviewNotes.push('Nama lengkap kosong');
  if (!position) reviewNotes.push('Posisi kosong');
  if (ktpDigits.length !== 16) {
    reviewNotes.push(ktpDigits ? `No. KTP ${ktpDigits.length} digit (harus 16 digit)` : 'No. KTP kosong');
  }
  if (/^\d{4}/.test(birthIso) && Number(birthIso.slice(0, 4)) >= 2020) {
    reviewNotes.push(`Tahun lahir tidak wajar di data sumber (${birthIso})`);
  }

  if (ktpDigits.length !== 16 || !fullName || !position) {
    candidateReviewRows.push({
      'Baris Sumber': excelRow,
      'Full Name': fullName,
      Position: position,
      'Raw KTP': rawKtp,
      'Panjang Digit': ktpDigits.length,
      Email: cleanStr(row[15]),
      'Phone / WhatsApp': normalizePhone(row[14]),
      'Submitted Date': submittedDateOnly,
      Keterangan: reviewNotes.join('; ')
    });
    continue;
  }

  const asalAddr = cleanStr(row[3]);
  const domAddr = cleanStr(row[4]);
  const diffDomicile = Boolean(asalAddr && domAddr && asalAddr.toLowerCase() !== domAddr.toLowerCase());

  const siblings = [0, 1, 2].map(i => {
    const base = 29 + i * 5;
    const nama = nonEmptyMeaningful(row[base]);
    if (!nama) return null;
    return {
      nama,
      lp: normalizeGender(row[base + 1]),
      umur: nonEmptyMeaningful(row[base + 2]),
      pendidikan: nonEmptyMeaningful(row[base + 3]),
      pekerjaan: nonEmptyMeaningful(row[base + 4])
    };
  }).filter(Boolean);

  const children = [0, 1, 2].map(i => {
    const base = 50 + i * 5;
    const nama = nonEmptyMeaningful(row[base]);
    if (!nama) return null;
    return {
      nama,
      lp: normalizeGender(row[base + 1]),
      umur: nonEmptyMeaningful(row[base + 2]),
      pendidikan: nonEmptyMeaningful(row[base + 3]),
      pekerjaan: nonEmptyMeaningful(row[base + 4])
    };
  }).filter(Boolean);

  const languages = [0, 1, 2].map(i => {
    const base = 84 + i * 4;
    const lang = nonEmptyMeaningful(row[base]);
    if (!lang) return null;
    return {
      lang,
      bicara: cleanStr(row[base + 1]),
      baca: cleanStr(row[base + 2]),
      tulis: cleanStr(row[base + 3])
    };
  }).filter(Boolean);

  const works = [0, 1, 2].map(i => {
    const base = 97 + i * 7;
    const comp = nonEmptyMeaningful(row[base]);
    const jabatan = nonEmptyMeaningful(row[base + 1]);
    if (!comp && !jabatan) return null;
    return {
      comp,
      jabatan,
      usaha: nonEmptyMeaningful(row[base + 2]),
      jumlah: nonEmptyMeaningful(row[base + 3]),
      atasan: nonEmptyMeaningful(row[base + 4]),
      gaji: nonEmptyMeaningful(row[base + 5]),
      alasan: nonEmptyMeaningful(row[base + 6])
    };
  }).filter(Boolean);

  const out = Object.fromEntries(CANDIDATE_IMPORT_HEADERS.map(h => [h, '']));
  out['Full Name'] = fullName;
  out['NIK (16 Digits)'] = ktpDigits;
  out.Position = position;
  out.Stage = 'application_submitted';
  out.Source = 'Jobstreet';
  out['Submitted Date'] = submittedIso;
  out['Birth Place'] = cleanStr(row[5]);
  out['Birth Date'] = birthIso;
  out.Age = computeAgeFromIso(birthIso, submittedDateOnly);
  out.Gender = normalizeGender(row[7]);
  out['Blood Type'] = normalizeBloodType(row[10]);
  out.Religion = normalizeReligion(row[11]);
  out.Nationality = normalizeNationality(row[12]);
  out['ID Card Address'] = asalAddr || domAddr;
  out['Different Domicile'] = diffDomicile ? 'true' : 'false';
  out['Domicile Address'] = domAddr || asalAddr;
  out['Phone / WhatsApp'] = normalizePhone(row[14]);
  out.Email = cleanStr(row[15]);
  out['Height (cm)'] = cleanStr(row[8]);
  out['Weight (kg)'] = cleanStr(row[9]);
  out['Vehicle Type'] = cleanStr(row[16]);
  out['Vehicle Brand'] = cleanStr(row[17]);
  out['Vehicle Ownership'] = cleanStr(row[18]);
  out['Driver License (SIM)'] = cleanStr(row[19]);
  out['Residence Status'] = cleanStr(row[20]);

  out["Father's Name"] = nonEmptyMeaningful(row[21]);
  out["Father's Age"] = nonEmptyMeaningful(row[22]);
  out["Father's Education"] = nonEmptyMeaningful(row[23]);
  out["Father's Occupation"] = nonEmptyMeaningful(row[24]);
  out["Mother's Name"] = nonEmptyMeaningful(row[25]);
  out["Mother's Age"] = nonEmptyMeaningful(row[26]);
  out["Mother's Education"] = nonEmptyMeaningful(row[27]);
  out["Mother's Occupation"] = nonEmptyMeaningful(row[28]);

  out['Siblings Count'] = String(siblings.length);
  siblings.forEach((sib, idx) => {
    const n = idx + 1;
    out[`Sibling ${n} · Name`] = sib.nama;
    out[`Sibling ${n} · Gender`] = sib.lp;
    out[`Sibling ${n} · Age`] = sib.umur;
    out[`Sibling ${n} · Education`] = sib.pendidikan;
    out[`Sibling ${n} · Occupation`] = sib.pekerjaan;
  });

  out['Marital Status'] = cleanStr(row[44]);
  out['Spouse · Name'] = nonEmptyMeaningful(row[45]);
  out['Spouse · Gender'] = normalizeGender(row[46]);
  out['Spouse · Age'] = nonEmptyMeaningful(row[47]);
  out['Spouse · Education'] = nonEmptyMeaningful(row[48]);
  out['Spouse · Occupation'] = nonEmptyMeaningful(row[49]);

  out['Children Count'] = String(children.length);
  children.forEach((ch, idx) => {
    const n = idx + 1;
    out[`Child ${n} · Name`] = ch.nama;
    out[`Child ${n} · Gender`] = ch.lp;
    out[`Child ${n} · Age`] = ch.umur;
    out[`Child ${n} · Education`] = ch.pendidikan;
    out[`Child ${n} · Occupation`] = ch.pekerjaan;
  });

  out['Latest Education'] = deriveLatestEducation(row);
  out['SD · School'] = nonEmptyMeaningful(row[65]);
  out['SD · City'] = nonEmptyMeaningful(row[66]);
  out['SD · Graduation Year'] = nonEmptyMeaningful(row[68]);
  out['SMP · School'] = nonEmptyMeaningful(row[69]);
  out['SMP · City'] = nonEmptyMeaningful(row[70]);
  out['SMP · Graduation Year'] = nonEmptyMeaningful(row[71]);
  out['SMA/SMK · School'] = nonEmptyMeaningful(row[72]);
  out['SMA/SMK · City'] = nonEmptyMeaningful(row[73]);
  out['SMA/SMK · Major'] = nonEmptyMeaningful(row[74]);
  out['SMA/SMK · Graduation Year'] = nonEmptyMeaningful(row[75]);
  out['Diploma · Institution'] = nonEmptyMeaningful(row[76]);
  out['Diploma · City'] = nonEmptyMeaningful(row[77]);
  out['Diploma · Major'] = nonEmptyMeaningful(row[78]);
  out['Diploma · Graduation Year'] = nonEmptyMeaningful(row[79]);
  out['University · Name'] = nonEmptyMeaningful(row[80]);
  out['University · City'] = nonEmptyMeaningful(row[81]);
  out['University · Major'] = nonEmptyMeaningful(row[82]);
  out['University · Graduation Year'] = nonEmptyMeaningful(row[83]);

  out['Languages Count'] = String(languages.length);
  languages.forEach((lg, idx) => {
    const n = idx + 1;
    out[`Bahasa ${n}`] = lg.lang;
    out[`Language ${n} · Speaking`] = lg.bicara;
    out[`Language ${n} · Reading`] = lg.baca;
    out[`Language ${n} · Writing`] = lg.tulis;
  });

  out['Hobbies & Interests'] = nonEmptyMeaningful(row[96]);

  out['Work History Count'] = String(works.length);
  works.forEach((wk, idx) => {
    const n = idx + 1;
    out[`Work Experience ${n} · Company Name`] = wk.comp;
    out[`Work Experience ${n} · Position`] = wk.jabatan;
    out[`Work Experience ${n} · Industry`] = wk.usaha;
    out[`Work Experience ${n} · Employees`] = wk.jumlah;
    out[`Work Experience ${n} · Supervisor`] = wk.atasan;
    out[`Work Experience ${n} · Last Salary`] = wk.gaji;
    out[`Work Experience ${n} · Reason for Leaving`] = wk.alasan;
  });

  out['Available Start Date'] = excelSerialToDateOnly(row[118]);
  out['Expected Salary'] = cleanStr(row[119]);
  out['Expected Benefits'] = nonEmptyMeaningful(row[120]);

  out['Emergency Contact Name'] = nonEmptyMeaningful(row[121]);
  out['Emergency Contact Address'] = nonEmptyMeaningful(row[122]);
  out['Emergency Contact Phone'] = normalizePhone(row[123]);
  out['Emergency Contact Occupation'] = nonEmptyMeaningful(row[124]);
  out['Emergency Contact Relationship'] = nonEmptyMeaningful(row[125]);

  out['Emergency Contact 2 · Name'] = nonEmptyMeaningful(row[126]);
  out['Emergency Contact 2 · Address'] = nonEmptyMeaningful(row[127]);
  out['Emergency Contact 2 · Phone'] = normalizePhone(row[128]);
  out['Emergency Contact 2 · Occupation'] = nonEmptyMeaningful(row[129]);
  out['Emergency Contact 2 · Relationship'] = nonEmptyMeaningful(row[130]);

  out['Company Knowledge'] = cleanStr(row[131]);
  out['Self Description'] = cleanStr(row[132]);
  out['Planned Contribution'] = cleanStr(row[133]);
  out['Declaration Agreement'] = cleanStr(row[134]) ? 'true' : 'false';
  out['Signature Name'] = cleanStr(row[135]) || fullName;
  out['Declaration Date'] = submittedDateOnly;

  candidateReadyRows.push(out);

  if (reviewNotes.length) {
    candidateReviewRows.push({
      'Baris Sumber': excelRow,
      'Full Name': fullName,
      Position: position,
      'Raw KTP': rawKtp,
      'Panjang Digit': ktpDigits.length,
      Email: cleanStr(row[15]),
      'Phone / WhatsApp': normalizePhone(row[14]),
      'Submitted Date': submittedDateOnly,
      Keterangan: `Tetap terimport (${reviewNotes.join('; ')})`
    });
  }
}

// 2. Write Normalized Candidate List XLSX
const wbCandOut = utils.book_new();
const wsCandMain = utils.json_to_sheet(candidateReadyRows, { header: CANDIDATE_IMPORT_HEADERS });
forceTextColumns(wsCandMain, ['NIK (16 Digits)', 'Phone / WhatsApp', 'Emergency Contact Phone', 'Emergency Contact 2 · Phone']);
wsCandMain['!cols'] = CANDIDATE_IMPORT_HEADERS.map(h => ({ wch: Math.min(40, Math.max(16, h.length + 3)) }));
utils.book_append_sheet(wbCandOut, wsCandMain, 'Candidate List');

const wsCandRev = utils.json_to_sheet(candidateReviewRows);
forceTextColumns(wsCandRev, ['Raw KTP', 'Phone / WhatsApp']);
wsCandRev['!cols'] = [
  { wch: 13 }, { wch: 28 }, { wch: 24 }, { wch: 22 }, { wch: 14 },
  { wch: 28 }, { wch: 16 }, { wch: 15 }, { wch: 46 }
];
utils.book_append_sheet(wbCandOut, wsCandRev, 'Perlu_Review_KTP');
fs.writeFileSync('Normalized_Candidate_List_Import.xlsx', write(wbCandOut, { type: 'buffer', bookType: 'xlsx' }));

// 3. Process Rekap DISC.xlsx
function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return dp[m][n];
}

const rawDiscMatrix = utils.sheet_to_json(wbDisc.Sheets['Responden'], { header: 1, defval: '' });
const rawHasilMatrix = utils.sheet_to_json(wbDisc.Sheets['Hasil'], { header: 1, defval: '' });
const hasilByNameKey = new Map();
for (const r of rawHasilMatrix.slice(1)) {
  const nk = normalizeNameKey(r[1]);
  if (nk && !hasilByNameKey.has(nk)) {
    hasilByNameKey.set(nk, cleanStr(r[30]));
  }
}

const discReadyRows = [];
const discReviewRows = [];
let hasilMatchCount = 0;
let hasilMismatchCount = 0;

const validDiscRows = rawDiscMatrix
  .slice(1)
  .map((row, idx) => ({ excelRow: idx + 2, row }))
  .filter(({ row }) => row.some(cell => cleanStr(cell) !== ''));

for (const { excelRow, row } of validDiscRows) {
  const fullName = cleanStr(row[1]);
  const nk = normalizeNameKey(fullName);
  const completedIso = parseSpreadsheetTimestampToIso(row[0]) || '';

  let matchedApp = applicantMatchPool.find(a => a.nameKey === nk) || null;
  let matchMethod = matchedApp ? 'Exact/Normalized' : '';
  if (!matchedApp && nk.length >= 10) {
    let best = null;
    let bestDist = Infinity;
    for (const a of applicantMatchPool) {
      const dist = levenshtein(nk, a.nameKey);
      if (dist <= 2 && dist < bestDist) {
        best = a;
        bestDist = dist;
      }
    }
    if (best) {
      matchedApp = best;
      matchMethod = `Fuzzy (edit=${bestDist}: ${best.fullName})`;
    }
  }

  // Map 24 questions from text to A/B/C/D
  const letterPairs = [];
  const answerObjs = [];
  const qErrors = [];
  for (let q = 0; q < 24; q++) {
    const mostText = cleanStr(row[4 + q * 2]).toLowerCase();
    const leastText = cleanStr(row[5 + q * 2]).toLowerCase();
    const opts = QUESTIONS[q].map(o => cleanStr(o).toLowerCase());
    const mostIdx = opts.indexOf(mostText);
    const leastIdx = opts.indexOf(leastText);
    if (mostIdx < 0 || leastIdx < 0 || mostIdx === leastIdx) {
      qErrors.push(`Q${q + 1}`);
    }
    letterPairs.push({ p: LETTERS[mostIdx] || '', k: LETTERS[leastIdx] || '' });
    answerObjs.push({ most: mostIdx, least: leastIdx });
  }

  if (qErrors.length) {
    discReviewRows.push({
      'Baris Sumber': excelRow,
      'Full Name': fullName,
      'Completed Date': completedIso.slice(0, 10),
      'Matched Applicant': matchedApp?.fullName || '',
      'Raw KTP': matchedApp?.rawKtp || '',
      Keterangan: `Jawaban invalid pada ${qErrors.join(', ')}`
    });
    continue;
  }

  const discRes = computeDisc(answerObjs);
  const expectedDom = hasilByNameKey.get(nk);
  if (expectedDom) {
    if (expectedDom === discRes.hurufDominan) hasilMatchCount++;
    else hasilMismatchCount++;
  }

  if (!matchedApp || matchedApp.ktpDigits.length !== 16) {
    discReviewRows.push({
      'Baris Sumber': excelRow,
      'Full Name': fullName,
      'Completed Date': completedIso.slice(0, 10),
      'Dominant DISC': discRes.hurufDominan,
      'Matched Applicant': matchedApp?.fullName || '-',
      'Raw KTP': matchedApp?.rawKtp || '-',
      Keterangan: !matchedApp
        ? 'Kandidat belum ada di Rekap Applicant Form.xlsx (NIK tidak diketahui)'
        : `NIK di Applicant Form tidak valid (${matchedApp.ktpDigits.length} digit: ${matchedApp.rawKtp || 'kosong'})`
    });
    continue;
  }

  const out = {
    'NIK (16 Digits)': matchedApp.ktpDigits,
    'Full Name': matchedApp.fullName || fullName
  };
  for (let q = 1; q <= 24; q++) {
    out[`Q${q}_P`] = letterPairs[q - 1].p;
    out[`Q${q}_K`] = letterPairs[q - 1].k;
  }
  out['Completed Date'] = completedIso;
  discReadyRows.push(out);
}

const wbDiscOut = utils.book_new();
const wsDiscMain = utils.json_to_sheet(discReadyRows, { header: DISC_HEADERS_WITH_DATE });
forceTextColumns(wsDiscMain, ['NIK (16 Digits)']);
wsDiscMain['!cols'] = [
  { wch: 20 },
  { wch: 30 },
  ...Array.from({ length: 48 }, () => ({ wch: 7 })),
  { wch: 24 }
];
utils.book_append_sheet(wbDiscOut, wsDiscMain, 'DISC Assessment');

const wsDiscRev = utils.json_to_sheet(discReviewRows);
forceTextColumns(wsDiscRev, ['Raw KTP']);
wsDiscRev['!cols'] = [
  { wch: 13 }, { wch: 28 }, { wch: 15 }, { wch: 14 }, { wch: 28 }, { wch: 20 }, { wch: 48 }
];
utils.book_append_sheet(wbDiscOut, wsDiscRev, 'Perlu_Review_NIK');
fs.writeFileSync('Normalized_DISC_Assessment_Import.xlsx', write(wbDiscOut, { type: 'buffer', bookType: 'xlsx' }));

// 4. Round-trip verification using actual importer parsers
const checkCandWb = read(fs.readFileSync('Normalized_Candidate_List_Import.xlsx'), { cellDates: false });
const rawCandCheck = utils.sheet_to_json(checkCandWb.Sheets['Candidate List'], { defval: '' });
const parsedCand = parseCandidateImportRows(rawCandCheck);

const checkDiscWb = read(fs.readFileSync('Normalized_DISC_Assessment_Import.xlsx'), { cellDates: false });
const rawDiscCheck = utils.sheet_to_json(checkDiscWb.Sheets['DISC Assessment'], { defval: '' });
const parsedDisc = parseDiscImportRows(rawDiscCheck);

console.log(JSON.stringify({
  applicantSourceTotal: validAppRows.length,
  candidateReady: candidateReadyRows.length,
  candidateParsedValid: parsedCand.rows.length,
  candidateParseErrors: parsedCand.errors,
  candidateReviewRows,
  discSourceTotal: validDiscRows.length,
  discReady: discReadyRows.length,
  discParsedValid: parsedDisc.rows.length,
  discParseErrors: parsedDisc.errors,
  hasilMatchCount,
  hasilMismatchCount,
  discReviewRows
}, null, 2));
