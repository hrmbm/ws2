// Browser-native Lossless Master Form PA XLSX Exporter
// Fetches ./Master Form PA/Form (2).xlsx via GET (cached in memory), clones Sheet "Baru" ($B$2:$X$63),
// injects cell values directly into OOXML, and packages a valid ZIP archive using Web Compression Streams
// so both single and batch exports work with zero server dependency (eliminates HTTP 405 on static hosts).

import { PA_DEFAULT_HRD_REVIEWER, toProperCaseName } from './pa-logic.js?v=20261124-hrga-workspace-22';

const TEMPLATE_URL = new URL('../../Master Form PA/Form (2).xlsx', import.meta.url).href;
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8');

let cachedTemplateBytes = null;
let templateFetchPromise = null;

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

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

async function runStreamTransform(bytes, streamInstance) {
  const writer = streamInstance.writable.getWriter();
  const reader = streamInstance.readable.getReader();
  const chunks = [];
  let total = 0;

  const readPromise = (async () => {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value && value.length) {
        chunks.push(value);
        total += value.length;
      }
    }
  })();

  await writer.write(bytes);
  await writer.close();
  await readPromise;

  const out = new Uint8Array(total);
  let offset = 0;
  for (const ch of chunks) {
    out.set(ch, offset);
    offset += ch.length;
  }
  return out;
}

async function inflateRawBytes(bytes) {
  if (typeof DecompressionStream === 'function') {
    return runStreamTransform(bytes, new DecompressionStream('deflate-raw'));
  }
  throw new Error('Browser tidak mendukung DecompressionStream(deflate-raw) untuk mengekspor XLSX.');
}

async function deflateRawBytes(bytes) {
  if (!bytes.length) return bytes;
  if (typeof CompressionStream === 'function') {
    try {
      const compressed = await runStreamTransform(bytes, new CompressionStream('deflate-raw'));
      if (compressed.length < bytes.length) {
        return { method: 8, data: compressed };
      }
    } catch {}
  }
  return { method: 0, data: bytes };
}

function readU16(view, off) {
  return view.getUint16(off, true);
}

function readU32(view, off) {
  return view.getUint32(off, true);
}

export async function parseZipBytes(zipBytes) {
  const bytes = zipBytes instanceof Uint8Array ? zipBytes : new Uint8Array(zipBytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (readU32(view, i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Template XLSX tidak valid (EOCD tidak ditemukan).');
  }

  const cdSize = readU32(view, eocdOffset + 12);
  const cdOffset = readU32(view, eocdOffset + 16);
  const totalEntries = readU16(view, eocdOffset + 10);

  const entries = [];
  let ptr = cdOffset;
  const cdEnd = cdOffset + cdSize;
  for (let idx = 0; idx < totalEntries && ptr < cdEnd; idx++) {
    if (readU32(view, ptr) !== 0x02014b50) {
      throw new Error('Header Central Directory ZIP tidak valid.');
    }
    const versionMadeBy = readU16(view, ptr + 4);
    const versionNeeded = readU16(view, ptr + 6);
    const flags = readU16(view, ptr + 8);
    const method = readU16(view, ptr + 10);
    const modTime = readU16(view, ptr + 12);
    const modDate = readU16(view, ptr + 14);
    const entryCrc = readU32(view, ptr + 16);
    const compSize = readU32(view, ptr + 20);
    const uncompSize = readU32(view, ptr + 24);
    const nameLen = readU16(view, ptr + 28);
    const extraLen = readU16(view, ptr + 30);
    const commentLen = readU16(view, ptr + 32);
    const internalAttr = readU16(view, ptr + 36);
    const externalAttr = readU32(view, ptr + 38);
    const localHeaderOffset = readU32(view, ptr + 42);
    const name = textDecoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    if (readU32(view, localHeaderOffset) !== 0x04034b50) {
      throw new Error(`Header lokal ZIP tidak valid untuk ${name}`);
    }
    const lNameLen = readU16(view, localHeaderOffset + 26);
    const lExtraLen = readU16(view, localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const compSlice = bytes.subarray(dataStart, dataStart + compSize);

    let rawData;
    if (method === 0) {
      rawData = new Uint8Array(compSlice);
    } else if (method === 8) {
      rawData = await inflateRawBytes(compSlice);
    } else {
      throw new Error(`Metode kompresi ZIP ${method} tidak didukung untuk ${name}`);
    }

    entries.push({
      name,
      versionMadeBy,
      versionNeeded,
      flags: flags & ~0x0008,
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

export async function buildZipBytes(entries = []) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = textEncoder.encode(String(entry.name || ''));
    const raw = entry.data instanceof Uint8Array
      ? entry.data
      : textEncoder.encode(String(entry.data || ''));
    const entryCrc = crc32(raw);
    const { method, data: payload } = await deflateRawBytes(raw);

    const lfh = new Uint8Array(30);
    const lfhView = new DataView(lfh.buffer);
    lfhView.setUint32(0, 0x04034b50, true);
    lfhView.setUint16(4, entry.versionNeeded || 20, true);
    lfhView.setUint16(6, 0, true);
    lfhView.setUint16(8, method, true);
    lfhView.setUint16(10, entry.modTime || 0, true);
    lfhView.setUint16(12, entry.modDate || 0x5421, true);
    lfhView.setUint32(14, entryCrc, true);
    lfhView.setUint32(18, payload.length, true);
    lfhView.setUint32(22, raw.length, true);
    lfhView.setUint16(26, nameBytes.length, true);
    lfhView.setUint16(28, 0, true);

    localParts.push(lfh, nameBytes, payload);

    const cdh = new Uint8Array(46);
    const cdhView = new DataView(cdh.buffer);
    cdhView.setUint32(0, 0x02014b50, true);
    cdhView.setUint16(4, entry.versionMadeBy || 20, true);
    cdhView.setUint16(6, entry.versionNeeded || 20, true);
    cdhView.setUint16(8, 0, true);
    cdhView.setUint16(10, method, true);
    cdhView.setUint16(12, entry.modTime || 0, true);
    cdhView.setUint16(14, entry.modDate || 0x5421, true);
    cdhView.setUint32(16, entryCrc, true);
    cdhView.setUint32(20, payload.length, true);
    cdhView.setUint32(24, raw.length, true);
    cdhView.setUint16(28, nameBytes.length, true);
    cdhView.setUint16(30, 0, true);
    cdhView.setUint16(32, 0, true);
    cdhView.setUint16(34, 0, true);
    cdhView.setUint16(36, entry.internalAttr || 0, true);
    cdhView.setUint32(38, entry.externalAttr || 0, true);
    cdhView.setUint32(42, offset, true);

    cdParts.push(cdh, nameBytes);
    offset += lfh.length + nameBytes.length + payload.length;
  }

  let cdLen = 0;
  for (const p of cdParts) cdLen += p.length;

  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(4, 0, true);
  eocdView.setUint16(6, 0, true);
  eocdView.setUint16(8, entries.length, true);
  eocdView.setUint16(10, entries.length, true);
  eocdView.setUint32(12, cdLen, true);
  eocdView.setUint32(16, offset, true);
  eocdView.setUint16(20, 0, true);

  let totalLen = offset + cdLen + eocd.length;
  const out = new Uint8Array(totalLen);
  let cursor = 0;
  for (const p of localParts) { out.set(p, cursor); cursor += p.length; }
  for (const p of cdParts) { out.set(p, cursor); cursor += p.length; }
  out.set(eocd, cursor);
  return out;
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

function appendCenteredScoreStyles(stylesXmlText) {
  const match = stylesXmlText.match(/<cellXfs\s+count="(\d+)">([\s\S]*?)<\/cellXfs>/);
  if (!match) {
    return { stylesXml: stylesXmlText, styleIds: {} };
  }
  const origCount = Number(match[1]);
  const baseBody = match[2];
  const extraXfs = [
    '<xf numFmtId="0" fontId="9" fillId="0" borderId="1" xfId="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>',
    '<xf numFmtId="0" fontId="9" fillId="0" borderId="4" xfId="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>',
    '<xf numFmtId="0" fontId="9" fillId="5" borderId="1" xfId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>',
    '<xf numFmtId="0" fontId="10" fillId="3" borderId="5" xfId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
  ];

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

  xml = ensureMergesInSheetXml(xml, [
    'F6:R6', 'F7:R7', 'F8:R8', 'F9:R9',
    'F53:I53', 'F54:I54', 'F55:I55',
    'T36:W39', 'T42:W45',
    'K54:L54', 'M54:N54', 'O54:P54', 'Q54:R54',
    'P58:Q58',
    'T53:W54', 'T56:W57'
  ]);

  xml = setCellValueInSheetXml(xml, 'M8', { value: '' });

  xml = setCellValueInSheetXml(xml, 'C3', { value: year, type: 'number' });
  xml = setCellValueInSheetXml(xml, 'F6', { value: String(record.employee_name || '-') });
  xml = setCellValueInSheetXml(xml, 'F7', { value: String(record.employee_no || '-') });
  xml = setCellValueInSheetXml(xml, 'F8', { value: String(record.department || '-') });
  xml = setCellValueInSheetXml(xml, 'F9', { value: String(record.position || '-') });

  const numOrBlank = v => (v === null || v === undefined || v === '' ? '' : Number(v));
  xml = setCellValueInSheetXml(xml, 'T16', { value: numOrBlank(record.aspect_1), type: 'number', styleOverride: styleIds.scoreTopWhite });
  xml = setCellValueInSheetXml(xml, 'T22', { value: numOrBlank(record.aspect_2), type: 'number', styleOverride: styleIds.scoreTopWhite });
  xml = setCellValueInSheetXml(xml, 'T30', { value: numOrBlank(record.aspect_3), type: 'number', styleOverride: styleIds.scoreTopWhite });
  xml = setCellValueInSheetXml(xml, 'T36', { value: numOrBlank(record.aspect_4), type: 'number', styleOverride: styleIds.scoreLeftWhite });
  xml = setCellValueInSheetXml(xml, 'T42', { value: numOrBlank(record.aspect_5), type: 'number', styleOverride: styleIds.scoreLeftWhite });
  xml = setCellValueInSheetXml(xml, 'T48', { value: numOrBlank(record.aspect_6), type: 'number', styleOverride: styleIds.scoreTopBlue });

  xml = setCellValueInSheetXml(xml, 'F53', { value: toProperCaseName(record.penilai_1 || '') });
  xml = setCellValueInSheetXml(xml, 'F54', { value: toProperCaseName(record.penilai_2 || '') });
  xml = setCellValueInSheetXml(xml, 'F55', { value: toProperCaseName(record.hrd_reviewer || PA_DEFAULT_HRD_REVIEWER) });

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

  const formatWarn = v => {
    const n = Number(v || 0);
    return n > 0 ? n : '-';
  };
  xml = setCellValueInSheetXml(xml, 'K54', { value: formatWarn(warn.tgrn_tertulis), styleOverride: styleIds.warningCenter });
  xml = setCellValueInSheetXml(xml, 'M54', { value: formatWarn(warn.sp1), styleOverride: styleIds.warningCenter });
  xml = setCellValueInSheetXml(xml, 'O54', { value: formatWarn(warn.sp2), styleOverride: styleIds.warningCenter });
  xml = setCellValueInSheetXml(xml, 'Q54', { value: formatWarn(warn.sp3), styleOverride: styleIds.warningCenter });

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

  xml = setCellValueInSheetXml(xml, 'T53', { value: numOrBlank(record.total_score), type: 'number' });
  xml = setCellValueInSheetXml(xml, 'T56', { value: String(record.step_plus ?? '') });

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

export async function fetchMasterPaTemplateBytes(url = TEMPLATE_URL) {
  if (cachedTemplateBytes) return cachedTemplateBytes;
  if (!templateFetchPromise) {
    templateFetchPromise = fetch(url, { cache: 'force-cache' })
      .then(async res => {
        if (!res.ok) {
          throw new Error(`Template Master Form PA tidak dapat dimuat (HTTP ${res.status}).`);
        }
        const buf = await res.arrayBuffer();
        cachedTemplateBytes = new Uint8Array(buf);
        return cachedTemplateBytes;
      })
      .finally(() => {
        templateFetchPromise = null;
      });
  }
  return templateFetchPromise;
}

export async function buildPaWorkbookBytesFromTemplate(templateZipBytes, recordsInput = []) {
  const records = (Array.isArray(recordsInput) ? recordsInput : [recordsInput]).filter(Boolean);
  if (!records.length) {
    throw new Error('Tidak ada data Performance Appraisal untuk diekspor.');
  }

  const entries = await parseZipBytes(templateZipBytes);
  const entryMap = new Map(entries.map(e => [e.name, e]));

  const sheet2Entry = entryMap.get('xl/worksheets/sheet2.xml');
  const stylesEntry = entryMap.get('xl/styles.xml');
  if (!sheet2Entry || !stylesEntry) {
    throw new Error('Struktur sheet Baru pada Master Form PA tidak valid.');
  }

  const templateSheetXml = textDecoder.decode(sheet2Entry.data);
  const { stylesXml, styleIds } = appendCenteredScoreStyles(textDecoder.decode(stylesEntry.data));
  stylesEntry.data = textEncoder.encode(stylesXml);

  if (records.length === 1) {
    const filledXml = populatePaSheetXml(templateSheetXml, records[0], styleIds);
    sheet2Entry.data = textEncoder.encode(filledXml);
    return buildZipBytes(entries);
  }

  const sheet2RelsEntry = entryMap.get('xl/worksheets/_rels/sheet2.xml.rels');
  const sheet2RelsData = sheet2RelsEntry ? new Uint8Array(sheet2RelsEntry.data) : null;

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
      data: textEncoder.encode(sheetXml)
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
        data: sheet2RelsData
      });
    }
    sheetMetaList.push({ sheetIndex, sheetName, rId: `rIdSheet${sheetIndex}`, target: `worksheets/sheet${sheetIndex}.xml` });
  });

  const wbEntry = baseEntries.find(e => e.name === 'xl/workbook.xml');
  if (wbEntry) {
    let wbXml = textDecoder.decode(wbEntry.data);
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
    wbEntry.data = textEncoder.encode(wbXml);
  }

  const relsEntry = baseEntries.find(e => e.name === 'xl/_rels/workbook.xml.rels');
  if (relsEntry) {
    let relsXml = textDecoder.decode(relsEntry.data);
    relsXml = relsXml.replace(/<Relationship[^>]+Type="[^"]*\/worksheet"[^>]*\/>/g, '');
    relsXml = relsXml.replace(/<Relationship[^>]+Type="[^"]*\/calcChain"[^>]*\/>/g, '');
    const wsRels = sheetMetaList.map(m =>
      `<Relationship Id="${m.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="${m.target}"/>`
    ).join('');
    relsXml = relsXml.replace('</Relationships>', `${wsRels}</Relationships>`);
    relsEntry.data = textEncoder.encode(relsXml);
  }

  const ctEntry = baseEntries.find(e => e.name === '[Content_Types].xml');
  if (ctEntry) {
    let ctXml = textDecoder.decode(ctEntry.data);
    ctXml = ctXml.replace(/<Override PartName="\/xl\/worksheets\/sheet\d+\.xml"[^>]*\/>/g, '');
    ctXml = ctXml.replace(/<Override PartName="\/xl\/calcChain\.xml"[^>]*\/>/g, '');
    const wsOverrides = sheetMetaList.map(m =>
      `<Override PartName="/xl/worksheets/sheet${m.sheetIndex}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    ).join('');
    ctXml = ctXml.replace('</Types>', `${wsOverrides}</Types>`);
    ctEntry.data = textEncoder.encode(ctXml);
  }

  return buildZipBytes(baseEntries);
}

export async function generateMasterPaXlsxBlob(records = [], templateUrl = TEMPLATE_URL) {
  const tplBytes = await fetchMasterPaTemplateBytes(templateUrl);
  const outBytes = await buildPaWorkbookBytesFromTemplate(tplBytes, records);
  return new Blob([outBytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
}
