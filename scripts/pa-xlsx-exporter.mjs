// Lossless Master Form PA XLSX Exporter (Node built-in zlib + fs only)
// Clones Master Form PA/Form (2).xlsx (Sheet: Baru, $B$2:$X$63) and injects cell values directly into OOXML
// so 100% of borders, fills, fonts (Bookman Old Style / Calibri), row heights, column widths,
// and Legal Landscape 51% print setup are preserved pixel-by-pixel.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const DEFAULT_TEMPLATE_REL_PATH = path.join('Master Form PA', 'Form (2).xlsx');

// Standard IEEE 802.3 CRC32 table for ZIP reading/writing
const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function parseZipEntries(zipBuffer) {
  const buf = Buffer.isBuffer(zipBuffer) ? zipBuffer : Buffer.from(zipBuffer);
  // Find End of Central Directory (0x06054b50)
  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid XLSX/ZIP archive: EOCD not found.');
  }
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const totalEntries = buf.readUInt16LE(eocdOffset + 10);

  const entries = [];
  let ptr = cdOffset;
  const cdEnd = cdOffset + cdSize;
  for (let idx = 0; idx < totalEntries && ptr < cdEnd; idx++) {
    if (buf.readUInt32LE(ptr) !== 0x02014b50) {
      throw new Error('Invalid ZIP central directory header.');
    }
    const versionMadeBy = buf.readUInt16LE(ptr + 4);
    const versionNeeded = buf.readUInt16LE(ptr + 6);
    const flags = buf.readUInt16LE(ptr + 8);
    const method = buf.readUInt16LE(ptr + 10);
    const modTime = buf.readUInt16LE(ptr + 12);
    const modDate = buf.readUInt16LE(ptr + 14);
    const entryCrc = buf.readUInt32LE(ptr + 16);
    const compSize = buf.readUInt32LE(ptr + 20);
    const uncompSize = buf.readUInt32LE(ptr + 24);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const internalAttr = buf.readUInt16LE(ptr + 36);
    const externalAttr = buf.readUInt32LE(ptr + 38);
    const localHeaderOffset = buf.readUInt32LE(ptr + 42);
    const name = buf.toString('utf8', ptr + 46, ptr + 46 + nameLen);
    ptr += 46 + nameLen + extraLen + commentLen;

    if (buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error(`Invalid ZIP local header for ${name}`);
    }
    const lNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const lExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const compSlice = buf.subarray(dataStart, dataStart + compSize);

    let rawData;
    if (method === 0) {
      rawData = Buffer.from(compSlice);
    } else if (method === 8) {
      rawData = zlib.inflateRawSync(compSlice);
    } else {
      throw new Error(`Unsupported ZIP compression method ${method} for ${name}`);
    }

    entries.push({
      name,
      versionMadeBy,
      versionNeeded,
      flags: flags & ~0x0008, // clear data descriptor bit since we write known sizes cleanly
      method,
      modTime,
      modDate,
      crc: entryCrc,
      uncompSize,
      internalAttr,
      externalAttr,
      data: rawData
    });
  }
  return entries;
}

export function buildZipBuffer(entries = []) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(String(entry.name || ''), 'utf8');
    const raw = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data || '', 'utf8');
    const entryCrc = crc32(raw);
    const comp = raw.length > 0 ? zlib.deflateRawSync(raw, { level: 6 }) : raw;
    const useDeflate = raw.length > 0 && comp.length < raw.length;
    const method = useDeflate ? 8 : 0;
    const payload = useDeflate ? comp : raw;

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(entry.versionNeeded || 20, 4);
    lfh.writeUInt16LE(0, 6);
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(entry.modTime || 0, 10);
    lfh.writeUInt16LE(entry.modDate || 0x5421, 12);
    lfh.writeUInt32LE(entryCrc, 14);
    lfh.writeUInt32LE(payload.length, 18);
    lfh.writeUInt32LE(raw.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    localParts.push(lfh, nameBuf, payload);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(entry.versionMadeBy || 20, 4);
    cdh.writeUInt16LE(entry.versionNeeded || 20, 6);
    cdh.writeUInt16LE(0, 8);
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt16LE(entry.modTime || 0, 12);
    cdh.writeUInt16LE(entry.modDate || 0x5421, 14);
    cdh.writeUInt32LE(entryCrc, 16);
    cdh.writeUInt32LE(payload.length, 20);
    cdh.writeUInt32LE(raw.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt16LE(0, 34);
    cdh.writeUInt16LE(entry.internalAttr || 0, 36);
    cdh.writeUInt32LE(entry.externalAttr || 0, 38);
    cdh.writeUInt32LE(offset, 42);

    cdParts.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + payload.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

function escapeXmlText(val = '') {
  return String(val ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeXmlAttr(val = '') {
  return escapeXmlText(val).replace(/"/g, '&quot;');
}

function setCellValueInSheetXml(xmlText, cellRef, { value, type = 'auto', styleOverride = null } = {}) {
  const cellRegex = new RegExp(`<c\\s+r="${cellRef}"([^/>]*)(?:/>|>[\\s\\S]*?</c>)`);
  const match = xmlText.match(cellRegex);
  if (!match) return xmlText;

  const attrs = match[1] || '';
  const origStyleMatch = attrs.match(/\bs="(\d+)"/);
  const styleId = styleOverride !== null && styleOverride !== undefined
    ? String(styleOverride)
    : (origStyleMatch ? origStyleMatch[1] : '');
  const sAttr = styleId ? ` s="${styleId}"` : '';

  if (value === null || value === undefined || value === '') {
    return xmlText.replace(cellRegex, () => `<c r="${cellRef}"${sAttr}/>`);
  }

  const isNumeric = type === 'number' || (type === 'auto' && typeof value === 'number' && Number.isFinite(value));
  if (isNumeric) {
    const numVal = Number(value);
    if (!Number.isFinite(numVal)) {
      return xmlText.replace(cellRegex, () => `<c r="${cellRef}"${sAttr}/>`);
    }
    return xmlText.replace(cellRegex, () => `<c r="${cellRef}"${sAttr}><v>${numVal}</v></c>`);
  }

  const escaped = escapeXmlText(String(value));
  return xmlText.replace(
    cellRegex,
    () => `<c r="${cellRef}"${sAttr} t="inlineStr"><is><t xml:space="preserve">${escaped}</t></is></c>`
  );
}

function ensureMergesInSheetXml(xmlText, extraRefs = []) {
  const blockMatch = xmlText.match(/<mergeCells\s+count="(\d+)">([\s\S]*?)<\/mergeCells>/);
  if (!blockMatch) return xmlText;

  const existingRefs = [];
  const seen = new Set();
  for (const m of blockMatch[2].matchAll(/<mergeCell\s+ref="([^"]+)"\s*\/>/g)) {
    const ref = m[1];
    if (!seen.has(ref)) {
      seen.add(ref);
      existingRefs.push(ref);
    }
  }
  for (const ref of extraRefs) {
    if (ref && !seen.has(ref)) {
      seen.add(ref);
      existingRefs.push(ref);
    }
  }
  const inner = existingRefs.map(r => `<mergeCell ref="${r}"/>`).join('');
  return xmlText.replace(
    /<mergeCells\s+count="\d+">[\s\S]*?<\/mergeCells>/,
    `<mergeCells count="${existingRefs.length}">${inner}</mergeCells>`
  );
}

// Appends 3 centered bold score cellXfs + 1 centered blue 10pt xf to xl/styles.xml
// preserving all existing style indices 100% untouched.
function appendCenteredScoreStyles(stylesXmlText) {
  const match = stylesXmlText.match(/<cellXfs\s+count="(\d+)">([\s\S]*?)<\/cellXfs>/);
  if (!match) {
    return { stylesXml: stylesXmlText, styleIds: {} };
  }
  const origCount = Number(match[1]);
  const baseBody = match[2];
  const extraXfs = [
    // Aspect 1-3 top/left bordered white score box: fontId=9 (Calibri 14pt bold), borderId=1 (top+left thin), centered
    '<xf numFmtId="0" fontId="9" fillId="0" borderId="1" xfId="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>',
    // Aspect 4-5 left bordered white score box: fontId=9 (Calibri 14pt bold), borderId=4 (left thin), centered
    '<xf numFmtId="0" fontId="9" fillId="0" borderId="4" xfId="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>',
    // Aspect 6 (Disiplin) pale-blue score box: fontId=9 (Calibri 14pt bold), fillId=5 (pale blue), borderId=1 (top+left thin), centered
    '<xf numFmtId="0" fontId="9" fillId="5" borderId="1" xfId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>',
    // Teguran/SP box: fontId=10 (Calibri 10pt), fillId=3 (indexed 9 white), borderId=5 (full thin grid), centered
    '<xf numFmtId="0" fontId="10" fillId="3" borderId="5" xfId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
  ];

  // Inspect existing xf[96] for N58's centered blue style; reuse s="96" for K58..R58
  const newCount = origCount + extraXfs.length;
  const updated = stylesXmlText.replace(
    /<cellXfs\s+count="\d+">[\s\S]*?<\/cellXfs>/,
    `<cellXfs count="${newCount}">${baseBody}${extraXfs.join('')}</cellXfs>`
  );
  return {
    stylesXml: updated,
    styleIds: {
      scoreTopWhite: origCount,
      scoreLeftWhite: origCount + 1,
      scoreTopBlue: origCount + 2,
      warningCenter: origCount + 3,
      absenceCenterBlue: 96
    }
  };
}

function populatePaSheetXml(templateSheetXml, record = {}, styleIds = {}) {
  let xml = templateSheetXml;

  const year = Number(record.appraisal_year || 2026);
  const att = record.attendance_1yr && typeof record.attendance_1yr === 'object' ? record.attendance_1yr : {};
  const warn = record.warnings && typeof record.warnings === 'object' ? record.warnings : {};

  // Ensure merges for multi-column text/score boxes so centered/long text never clips
  xml = ensureMergesInSheetXml(xml, [
    'F6:R6', 'F7:R7', 'F8:R8', 'F9:R9',
    'F53:I53', 'F54:I54', 'F55:I55',
    'T36:W39', 'T42:W45',
    'K54:L54', 'M54:N54', 'O54:P54', 'Q54:R54',
    'P58:Q58',
    'T53:W54', 'T56:W57'
  ]);

  // Clear stray space in M8 before merging F8:R8
  xml = setCellValueInSheetXml(xml, 'M8', { value: '' });

  // Year + Identity block
  xml = setCellValueInSheetXml(xml, 'C3', { value: year, type: 'number' });
  xml = setCellValueInSheetXml(xml, 'F6', { value: String(record.employee_name || '-') });
  xml = setCellValueInSheetXml(xml, 'F7', { value: String(record.employee_no || '-') });
  xml = setCellValueInSheetXml(xml, 'F8', { value: String(record.department || '-') });
  xml = setCellValueInSheetXml(xml, 'F9', { value: String(record.position || '-') });

  // Aspect 1-6 scores
  const numOrBlank = v => (v === null || v === undefined || v === '' ? '' : Number(v));
  xml = setCellValueInSheetXml(xml, 'T16', { value: numOrBlank(record.aspect_1), type: 'number', styleOverride: styleIds.scoreTopWhite });
  xml = setCellValueInSheetXml(xml, 'T22', { value: numOrBlank(record.aspect_2), type: 'number', styleOverride: styleIds.scoreTopWhite });
  xml = setCellValueInSheetXml(xml, 'T30', { value: numOrBlank(record.aspect_3), type: 'number', styleOverride: styleIds.scoreTopWhite });
  xml = setCellValueInSheetXml(xml, 'T36', { value: numOrBlank(record.aspect_4), type: 'number', styleOverride: styleIds.scoreLeftWhite });
  xml = setCellValueInSheetXml(xml, 'T42', { value: numOrBlank(record.aspect_5), type: 'number', styleOverride: styleIds.scoreLeftWhite });
  xml = setCellValueInSheetXml(xml, 'T48', { value: numOrBlank(record.aspect_6), type: 'number', styleOverride: styleIds.scoreTopBlue });

  // Bottom Reviewers
  const proper = s => String(s || '').trim().replace(/\s+/g, ' ').split(' ').filter(Boolean).map(w =>
    /^[A-Za-z]\.(?:[A-Za-z]\.)+$/.test(w) ? w.toUpperCase() : w.replace(/[A-Za-zÀ-ÖØ-öø-ÿ]+/g, seg => seg.charAt(0).toUpperCase() + seg.slice(1).toLowerCase())
  ).join(' ');
  xml = setCellValueInSheetXml(xml, 'F53', { value: proper(record.penilai_1 || '') });
  xml = setCellValueInSheetXml(xml, 'F54', { value: proper(record.penilai_2 || '') });
  xml = setCellValueInSheetXml(xml, 'F55', { value: proper(record.hrd_reviewer || 'Diana Anita Sari') });

  // Previous Year Result
  const prevLabel = String(record.prev_year_label || (year - 1)).trim();
  xml = setCellValueInSheetXml(xml, 'C58', {
    value: prevLabel ? `Hasil Penilaian Tahun Lalu (${prevLabel})` : 'Hasil Penilaian Tahun Lalu (……….…)'
  });
  const prevScore = String(record.prev_year_score ?? '').trim();
  const prevStep = String(record.prev_year_step ?? '').trim();
  xml = setCellValueInSheetXml(xml, 'F58', {
    value: prevScore !== '' && Number.isFinite(Number(prevScore)) ? Number(prevScore) : prevScore,
    type: prevScore !== '' && Number.isFinite(Number(prevScore)) ? 'number' : 'string'
  });
  xml = setCellValueInSheetXml(xml, 'G58', { value: prevStep });

  // Jenis Teguran / SP (K54:L54, M54:N54, O54:P54, Q54:R54)
  const formatWarn = v => {
    const n = Number(v || 0);
    return n > 0 ? n : '-';
  };
  xml = setCellValueInSheetXml(xml, 'K54', { value: formatWarn(warn.tgrn_tertulis), styleOverride: styleIds.warningCenter });
  xml = setCellValueInSheetXml(xml, 'M54', { value: formatWarn(warn.sp1), styleOverride: styleIds.warningCenter });
  xml = setCellValueInSheetXml(xml, 'O54', { value: formatWarn(warn.sp2), styleOverride: styleIds.warningCenter });
  xml = setCellValueInSheetXml(xml, 'Q54', { value: formatWarn(warn.sp3), styleOverride: styleIds.warningCenter });

  // Jumlah Hari Absen selama 1 tahun (K58..R58)
  const zeroOrNum = v => {
    const n = Number(v || 0);
    return Number.isFinite(n) ? n : 0;
  };
  xml = setCellValueInSheetXml(xml, 'K58', { value: zeroOrNum(att.terlambat), type: 'number', styleOverride: styleIds.absenceCenterBlue });
  xml = setCellValueInSheetXml(xml, 'L58', { value: zeroOrNum(att.mangkir), type: 'number', styleOverride: styleIds.absenceCenterBlue });
  xml = setCellValueInSheetXml(xml, 'M58', { value: zeroOrNum(att.sdr), type: 'number', styleOverride: styleIds.absenceCenterBlue });
  xml = setCellValueInSheetXml(xml, 'N58', { value: zeroOrNum(att.p_gaji), type: 'number', styleOverride: styleIds.absenceCenterBlue });
  xml = setCellValueInSheetXml(xml, 'O58', { value: zeroOrNum(att.p_cuti), type: 'number', styleOverride: styleIds.absenceCenterBlue });
  xml = setCellValueInSheetXml(xml, 'P58', { value: zeroOrNum(att.pulang_awal), type: 'number' });
  xml = setCellValueInSheetXml(xml, 'R58', { value: zeroOrNum(att.cuti), type: 'number', styleOverride: styleIds.absenceCenterBlue });

  // Total Nilai & (+) Step
  xml = setCellValueInSheetXml(xml, 'T53', { value: numOrBlank(record.total_score), type: 'number' });
  xml = setCellValueInSheetXml(xml, 'T56', { value: String(record.step_plus ?? '') });

  // Strip active calcChain references by removing formula cache dependency if any (none in B2:X63)
  return xml;
}

function makeUniqueSheetName(record, idx, usedNames) {
  const nik = String(record.employee_no || '').replace(/[\\/*?:[\]]/g, '').trim();
  const name = String(record.employee_name || '').replace(/[\\/*?:[\]]/g, '').trim();
  let raw = nik && name ? `${nik} ${name}` : (nik || name || `PA_${idx + 1}`);
  raw = raw.replace(/\s+/g, ' ').trim();
  if (!raw) raw = `PA_${idx + 1}`;
  let candidate = raw.slice(0, 31);
  let counter = 2;
  while (usedNames.has(candidate.toUpperCase())) {
    const suffix = `_${counter++}`;
    candidate = `${raw.slice(0, 31 - suffix.length)}${suffix}`;
  }
  usedNames.add(candidate.toUpperCase());
  return candidate;
}

export function buildPaWorkbookBuffer(recordsInput = [], { rootDir = process.cwd(), templatePath = '' } = {}) {
  const records = (Array.isArray(recordsInput) ? recordsInput : [recordsInput]).filter(Boolean);
  if (!records.length) {
    throw new Error('Tidak ada data Performance Appraisal untuk diekspor.');
  }

  const resolvedTemplate = templatePath || path.join(rootDir, DEFAULT_TEMPLATE_REL_PATH);
  if (!fs.existsSync(resolvedTemplate)) {
    throw new Error(`Template Master Form PA tidak ditemukan: ${resolvedTemplate}`);
  }

  const templateBuf = fs.readFileSync(resolvedTemplate);
  const entries = parseZipEntries(templateBuf);
  const entryMap = new Map(entries.map(e => [e.name, e]));

  const sheet2Entry = entryMap.get('xl/worksheets/sheet2.xml');
  const stylesEntry = entryMap.get('xl/styles.xml');
  if (!sheet2Entry || !stylesEntry) {
    throw new Error('Struktur sheet Baru pada Master Form PA tidak valid.');
  }

  const templateSheetXml = sheet2Entry.data.toString('utf8');
  const { stylesXml, styleIds } = appendCenteredScoreStyles(stylesEntry.data.toString('utf8'));
  stylesEntry.data = Buffer.from(stylesXml, 'utf8');

  // Single employee export: keep exact sheet2 ("Baru") structure intact!
  if (records.length === 1) {
    const filledXml = populatePaSheetXml(templateSheetXml, records[0], styleIds);
    sheet2Entry.data = Buffer.from(filledXml, 'utf8');
    return buildZipBuffer(entries);
  }

  // Batch multi-employee export: clone sheet2 ("Baru") into sheet1..sheetN cleanly
  const sheet2RelsEntry = entryMap.get('xl/worksheets/_rels/sheet2.xml.rels');
  const sheet2RelsData = sheet2RelsEntry ? Buffer.from(sheet2RelsEntry.data) : null;

  // Keep non-worksheet, non-workbook-meta entries intact
  const baseEntries = entries.filter(e =>
    !e.name.startsWith('xl/worksheets/sheet') &&
    !e.name.startsWith('xl/worksheets/_rels/sheet') &&
    e.name !== 'xl/calcChain.xml'
  );

  const usedNames = new Set();
  const sheetMetaList = [];
  records.forEach((rec, idx) => {
    const sheetIndex = idx + 1;
    const sheetName = makeUniqueSheetName(rec, idx, usedNames);
    const sheetXml = populatePaSheetXml(templateSheetXml, rec, styleIds);
    const partPath = `xl/worksheets/sheet${sheetIndex}.xml`;
    baseEntries.push({
      name: partPath,
      versionMadeBy: sheet2Entry.versionMadeBy,
      versionNeeded: sheet2Entry.versionNeeded,
      method: 8,
      modTime: sheet2Entry.modTime,
      modDate: sheet2Entry.modDate,
      internalAttr: 0,
      externalAttr: 0,
      data: Buffer.from(sheetXml, 'utf8')
    });
    if (sheet2RelsData) {
      baseEntries.push({
        name: `xl/worksheets/_rels/sheet${sheetIndex}.xml.rels`,
        versionMadeBy: sheet2Entry.versionMadeBy,
        versionNeeded: sheet2Entry.versionNeeded,
        method: 8,
        modTime: sheet2Entry.modTime,
        modDate: sheet2Entry.modDate,
        internalAttr: 0,
        externalAttr: 0,
        data: Buffer.from(sheet2RelsData)
      });
    }
    sheetMetaList.push({ sheetIndex, sheetName, rId: `rIdSheet${sheetIndex}`, target: `worksheets/sheet${sheetIndex}.xml` });
  });

  // Update xl/workbook.xml
  const wbEntry = baseEntries.find(e => e.name === 'xl/workbook.xml');
  if (wbEntry) {
    let wbXml = wbEntry.data.toString('utf8');
    const sheetsTag = `<sheets>${sheetMetaList.map(m =>
      `<sheet name="${escapeXmlAttr(m.sheetName)}" sheetId="${m.sheetIndex}" r:id="${m.rId}"/>`
    ).join('')}</sheets>`;
    const definedNamesTag = `<definedNames>${sheetMetaList.map((m, idx) => {
      const safeRefName = m.sheetName.replace(/'/g, "''");
      return `<definedName name="_xlnm.Print_Area" localSheetId="${idx}">'${escapeXmlText(safeRefName)}'!$B$2:$X$63</definedName>`;
    }).join('')}</definedNames>`;
    wbXml = wbXml.replace(/<workbookView\b[^>]*\/>/, '<workbookView xWindow="-120" yWindow="-120" windowWidth="29040" windowHeight="15720" firstSheet="0" activeTab="0"/>');
    wbXml = wbXml.replace(/<sheets>[\s\S]*?<\/sheets>/, sheetsTag);
    wbXml = wbXml.replace(/<definedNames>[\s\S]*?<\/definedNames>/, definedNamesTag);
    wbEntry.data = Buffer.from(wbXml, 'utf8');
  }

  // Update xl/_rels/workbook.xml.rels
  const relsEntry = baseEntries.find(e => e.name === 'xl/_rels/workbook.xml.rels');
  if (relsEntry) {
    let relsXml = relsEntry.data.toString('utf8');
    relsXml = relsXml.replace(/<Relationship[^>]+Type="[^"]*\/worksheet"[^>]*\/>/g, '');
    relsXml = relsXml.replace(/<Relationship[^>]+Type="[^"]*\/calcChain"[^>]*\/>/g, '');
    const wsRels = sheetMetaList.map(m =>
      `<Relationship Id="${m.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="${m.target}"/>`
    ).join('');
    relsXml = relsXml.replace('</Relationships>', `${wsRels}</Relationships>`);
    relsEntry.data = Buffer.from(relsXml, 'utf8');
  }

  // Update [Content_Types].xml
  const ctEntry = baseEntries.find(e => e.name === '[Content_Types].xml');
  if (ctEntry) {
    let ctXml = ctEntry.data.toString('utf8');
    ctXml = ctXml.replace(/<Override PartName="\/xl\/worksheets\/sheet\d+\.xml"[^>]*\/>/g, '');
    ctXml = ctXml.replace(/<Override PartName="\/xl\/calcChain\.xml"[^>]*\/>/g, '');
    const wsOverrides = sheetMetaList.map(m =>
      `<Override PartName="/xl/worksheets/sheet${m.sheetIndex}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    ).join('');
    ctXml = ctXml.replace('</Types>', `${wsOverrides}</Types>`);
    ctEntry.data = Buffer.from(ctXml, 'utf8');
  }

  return buildZipBuffer(baseEntries);
}
