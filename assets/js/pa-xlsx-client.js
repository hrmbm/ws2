// Browser-native Lossless Master Form PA XLSX Exporter
// Dynamically reads ./Master Form PA/Form (2).xlsx via GET (cache: 'no-store' so edits to master file reflect immediately),
// resolves the active visible sheet & Print_Area from workbook.xml, preserves & clones master cell styles dynamically,
// injects cell values directly into OOXML, and packages a valid ZIP archive using Web Compression Streams.

import { PA_DEFAULT_HRD_REVIEWER, toProperCaseName } from './pa-logic.js?v=20261124-hrga-workspace-22';

const TEMPLATE_URL = new URL('../../Master Form PA/Form (2).xlsx', import.meta.url).href;
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8');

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
  if (!bytes.length) return { method: 0, data: bytes };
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

  const totalLen = offset + cdLen + eocd.length;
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

function colLettersToNum(letters = '') {
  let n = 0;
  const up = String(letters || '').toUpperCase();
  for (let i = 0; i < up.length; i++) {
    n = n * 26 + (up.charCodeAt(i) - 64);
  }
  return n;
}

function parseCellRefParts(ref = '') {
  const m = String(ref || '').trim().toUpperCase().match(/^\$?([A-Z]+)\$?(\d+)$/);
  if (!m) return null;
  return { colLetters: m[1], col: colLettersToNum(m[1]), row: Number(m[2]) };
}

function parseRangeRect(rangeStr = '') {
  const clean = String(rangeStr || '').trim();
  const [startStr, endStr] = clean.split(':');
  const start = parseCellRefParts(startStr);
  const end = parseCellRefParts(endStr || startStr);
  if (!start || !end) return null;
  return {
    r1: Math.min(start.row, end.row),
    c1: Math.min(start.col, end.col),
    r2: Math.max(start.row, end.row),
    c2: Math.max(start.col, end.col)
  };
}

function rangesOverlap(a, b) {
  if (!a || !b) return false;
  return !(a.r2 < b.r1 || b.r2 < a.r1 || a.c2 < b.c1 || b.c2 < a.c1);
}

function parseXmlAttr(tagText = '', attrName = '') {
  const rx = new RegExp(`\\b${attrName}\\s*=\\s*"([^"]*)"`, 'i');
  const m = String(tagText || '').match(rx);
  return m ? m[1] : '';
}

function normalizeWorksheetTargetPath(rawTarget = '') {
  let t = String(rawTarget || '').trim().replace(/\\/g, '/');
  if (t.startsWith('/')) t = t.slice(1);
  if (t.startsWith('xl/')) return t;
  return `xl/${t}`;
}

function resolveTargetWorksheetMeta(entryMap) {
  const fallback = {
    sheetPath: 'xl/worksheets/sheet2.xml',
    relsPath: 'xl/worksheets/_rels/sheet2.xml.rels',
    printAreaRange: '$B$2:$X$63'
  };

  const wbEntry = entryMap.get('xl/workbook.xml');
  if (!wbEntry) return fallback;
  const wbXml = textDecoder.decode(wbEntry.data);

  const relMap = new Map();
  const wbRelsEntry = entryMap.get('xl/_rels/workbook.xml.rels');
  if (wbRelsEntry) {
    const wbRelsXml = textDecoder.decode(wbRelsEntry.data);
    for (const m of wbRelsXml.matchAll(/<Relationship\b[^>]*>/g)) {
      const tag = m[0];
      const id = parseXmlAttr(tag, 'Id');
      const target = parseXmlAttr(tag, 'Target');
      const type = parseXmlAttr(tag, 'Type');
      if (id && target && (!type || type.endsWith('/worksheet'))) {
        relMap.set(id, normalizeWorksheetTargetPath(target));
      }
    }
  }

  const sheets = [];
  let idx = 0;
  for (const m of wbXml.matchAll(/<sheet\b[^>]*>/g)) {
    const tag = m[0];
    const name = parseXmlAttr(tag, 'name');
    const state = parseXmlAttr(tag, 'state').toLowerCase();
    const rId = parseXmlAttr(tag, 'r:id') || parseXmlAttr(tag, 'id');
    const sheetPath = relMap.get(rId) || '';
    if (sheetPath && entryMap.has(sheetPath)) {
      sheets.push({ index: idx, name, state, rId, sheetPath });
    }
    idx += 1;
  }

  if (!sheets.length) return fallback;

  const picked =
    sheets.find(s => s.name.toLowerCase() === 'baru' && s.state !== 'hidden' && s.state !== 'veryhidden') ||
    sheets.find(s => s.name.toLowerCase() === 'baru') ||
    sheets.find(s => s.state !== 'hidden' && s.state !== 'veryhidden') ||
    sheets[0];

  const sheetFileName = picked.sheetPath.split('/').pop();
  const relsPath = `xl/worksheets/_rels/${sheetFileName}.rels`;

  let printAreaRange = fallback.printAreaRange;
  const escapedSheetName = picked.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const dnRegex = /<definedName\b([^>]*)>([\s\S]*?)<\/definedName>/g;
  for (const m of wbXml.matchAll(dnRegex)) {
    const attrs = m[1] || '';
    const dnName = parseXmlAttr(attrs, 'name');
    if (dnName !== '_xlnm.Print_Area') continue;
    const localId = parseXmlAttr(attrs, 'localSheetId');
    const body = String(m[2] || '').trim();
    const matchesByIdx = localId !== '' && Number(localId) === picked.index;
    const matchesByName = new RegExp(`^'?${escapedSheetName}'?!`, 'i').test(body);
    if (matchesByIdx || matchesByName) {
      const bangIdx = body.lastIndexOf('!');
      if (bangIdx >= 0 && body.slice(bangIdx + 1).trim()) {
        printAreaRange = body.slice(bangIdx + 1).trim();
        break;
      }
    }
  }

  return {
    sheetPath: picked.sheetPath,
    relsPath,
    printAreaRange,
    sheetName: picked.name
  };
}

function createStyleContext(stylesXmlText) {
  const match = stylesXmlText.match(/<cellXfs\s+count="(\d+)">([\s\S]*?)<\/cellXfs>/);
  if (!match) {
    return {
      hasCellXfs: false,
      stylesXml: stylesXmlText,
      xfList: [],
      centeredCache: new Map(),
      ensureCentered(origStyleId) {
        return origStyleId;
      },
      toXml() {
        return stylesXmlText;
      }
    };
  }

  const xfList = [];
  for (const m of match[2].matchAll(/<xf\b[\s\S]*?(?:\/>|<\/xf>)/g)) {
    xfList.push(m[0]);
  }
  const centeredCache = new Map();

  function ensureCentered(origStyleId) {
    if (origStyleId === null || origStyleId === undefined || origStyleId === '') return null;
    const idx = Number(origStyleId);
    if (!Number.isInteger(idx) || idx < 0 || idx >= xfList.length) return origStyleId;
    if (centeredCache.has(idx)) return centeredCache.get(idx);

    const xf = xfList[idx];
    if (/horizontal\s*=\s*"center"/i.test(xf) && /vertical\s*=\s*"center"/i.test(xf)) {
      centeredCache.set(idx, idx);
      return idx;
    }

    let cloned;
    if (xf.endsWith('/>')) {
      let openAttrs = xf.slice(3, -2).trim();
      if (!/\bapplyAlignment=/.test(openAttrs)) {
        openAttrs += ' applyAlignment="1"';
      } else {
        openAttrs = openAttrs.replace(/\bapplyAlignment="[^"]*"/, 'applyAlignment="1"');
      }
      cloned = `<xf ${openAttrs}><alignment horizontal="center" vertical="center"/></xf>`;
    } else {
      const openMatch = xf.match(/^<xf\b([^>]*)>([\s\S]*)<\/xf>$/);
      if (!openMatch) {
        centeredCache.set(idx, idx);
        return idx;
      }
      let openAttrs = openMatch[1].trim();
      let inner = openMatch[2] || '';
      if (!/\bapplyAlignment=/.test(openAttrs)) {
        openAttrs += ' applyAlignment="1"';
      } else {
        openAttrs = openAttrs.replace(/\bapplyAlignment="[^"]*"/, 'applyAlignment="1"');
      }
      if (/<alignment\b[^>]*\/>/.test(inner)) {
        inner = inner.replace(/<alignment\b([^>]*)\/>/, (_, alAttrs) => {
          let updatedAl = alAttrs || '';
          updatedAl = /\bhorizontal=/.test(updatedAl)
            ? updatedAl.replace(/\bhorizontal="[^"]*"/, 'horizontal="center"')
            : `${updatedAl} horizontal="center"`;
          updatedAl = /\bvertical=/.test(updatedAl)
            ? updatedAl.replace(/\bvertical="[^"]*"/, 'vertical="center"')
            : `${updatedAl} vertical="center"`;
          return `<alignment${updatedAl}/>`;
        });
      } else {
        inner += '<alignment horizontal="center" vertical="center"/>';
      }
      cloned = `<xf ${openAttrs}>${inner}</xf>`;
    }

    const newIdx = xfList.length;
    xfList.push(cloned);
    centeredCache.set(idx, newIdx);
    return newIdx;
  }

  return {
    hasCellXfs: true,
    xfList,
    centeredCache,
    ensureCentered,
    toXml() {
      return stylesXmlText.replace(
        /<cellXfs\s+count="\d+">[\s\S]*?<\/cellXfs>/,
        `<cellXfs count="${xfList.length}">${xfList.join('')}</cellXfs>`
      );
    }
  };
}

function buildCellTag(cellRef, sAttr, value, type = 'auto') {
  if (value === null || value === undefined || value === '') {
    return `<c r="${cellRef}"${sAttr}/>`;
  }
  const isNumeric = type === 'number' || (type === 'auto' && typeof value === 'number' && Number.isFinite(value));
  if (isNumeric) {
    const numVal = Number(value);
    if (!Number.isFinite(numVal)) {
      return `<c r="${cellRef}"${sAttr}/>`;
    }
    return `<c r="${cellRef}"${sAttr}><v>${numVal}</v></c>`;
  }
  const escaped = escapeXmlText(String(value));
  return `<c r="${cellRef}"${sAttr} t="inlineStr"><is><t xml:space="preserve">${escaped}</t></is></c>`;
}

function setCellValueInSheetXml(xmlText, cellRef, { value, type = 'auto', styleOverride = null, styleResolver = null } = {}) {
  const cellRegex = new RegExp(`<c\\s+r="${cellRef}"([^/>]*)(?:/>|>[\\s\\S]*?</c>)`);
  const match = xmlText.match(cellRegex);

  if (match) {
    const attrs = match[1] || '';
    const origStyleMatch = attrs.match(/\bs="(\d+)"/);
    const origStyleId = origStyleMatch ? origStyleMatch[1] : '';
    let resolvedStyle = styleOverride !== null && styleOverride !== undefined
      ? String(styleOverride)
      : origStyleId;
    if (typeof styleResolver === 'function' && origStyleId !== '') {
      const nextStyle = styleResolver(origStyleId);
      if (nextStyle !== null && nextStyle !== undefined && nextStyle !== '') {
        resolvedStyle = String(nextStyle);
      }
    }
    const sAttr = resolvedStyle ? ` s="${resolvedStyle}"` : '';
    const replacement = buildCellTag(cellRef, sAttr, value, type);
    return xmlText.replace(cellRegex, () => replacement);
  }

  // If the cell was removed from XML (e.g. cleared in Excel), insert it cleanly into <row r="ROW">
  if (value === null || value === undefined || value === '') {
    return xmlText;
  }
  const refParts = parseCellRefParts(cellRef);
  if (!refParts) return xmlText;

  const sAttr = styleOverride !== null && styleOverride !== undefined ? ` s="${styleOverride}"` : '';
  const newCellTag = buildCellTag(cellRef, sAttr, value, type);
  const rowRegex = new RegExp(`(<row\\b[^>]*\\br="${refParts.row}"[^>]*>)([\\s\\S]*?)(</row>)`);
  const rowMatch = xmlText.match(rowRegex);
  if (!rowMatch) return xmlText;

  const rowInner = rowMatch[2] || '';
  let inserted = false;
  let resultInner = '';
  let lastIndex = 0;
  for (const cm of rowInner.matchAll(/<c\s+r="([A-Z]+\d+)"[^>]*(?:\/>|>[\s\S]*?<\/c>)/g)) {
    const cParts = parseCellRefParts(cm[1]);
    if (!inserted && cParts && cParts.col > refParts.col) {
      resultInner += rowInner.slice(lastIndex, cm.index) + newCellTag;
      lastIndex = cm.index;
      inserted = true;
      break;
    }
  }
  if (!inserted) {
    resultInner = rowInner + newCellTag;
  } else {
    resultInner += rowInner.slice(lastIndex);
  }
  return xmlText.replace(rowRegex, () => `${rowMatch[1]}${resultInner}${rowMatch[3]}`);
}

function ensureMergesInSheetXml(xmlText, extraRefs = []) {
  const blockMatch = xmlText.match(/<mergeCells\s+count="(\d+)">([\s\S]*?)<\/mergeCells>/);
  const existingRefs = [];
  const existingRects = [];
  const seen = new Set();

  if (blockMatch) {
    for (const m of blockMatch[2].matchAll(/<mergeCell\s+ref="([^"]+)"\s*\/>/g)) {
      const ref = m[1];
      if (!seen.has(ref)) {
        seen.add(ref);
        existingRefs.push(ref);
        const rect = parseRangeRect(ref);
        if (rect) existingRects.push(rect);
      }
    }
  }

  for (const ref of extraRefs) {
    if (!ref || seen.has(ref)) continue;
    const candidateRect = parseRangeRect(ref);
    if (!candidateRect) continue;
    const overlapsExisting = existingRects.some(rect => rangesOverlap(rect, candidateRect));
    if (overlapsExisting) continue;
    seen.add(ref);
    existingRefs.push(ref);
    existingRects.push(candidateRect);
  }

  if (!existingRefs.length) return xmlText;
  const inner = existingRefs.map(r => `<mergeCell ref="${r}"/>`).join('');
  if (blockMatch) {
    return xmlText.replace(
      /<mergeCells\s+count="\d+">[\s\S]*?<\/mergeCells>/,
      `<mergeCells count="${existingRefs.length}">${inner}</mergeCells>`
    );
  }

  const mergeBlock = `<mergeCells count="${existingRefs.length}">${inner}</mergeCells>`;
  if (/<pageMargins\b/.test(xmlText)) {
    return xmlText.replace(/<pageMargins\b/, `${mergeBlock}<pageMargins`);
  }
  return xmlText.replace('</worksheet>', `${mergeBlock}</worksheet>`);
}

function populatePaSheetXml(templateSheetXml, record = {}, styleCtx = null) {
  let xml = templateSheetXml;

  const year = Number(record.appraisal_year || 2026);
  const att = record.attendance_1yr && typeof record.attendance_1yr === 'object' ? record.attendance_1yr : {};
  const warn = record.warnings && typeof record.warnings === 'object' ? record.warnings : {};
  const centerResolver = styleCtx && typeof styleCtx.ensureCentered === 'function'
    ? origId => styleCtx.ensureCentered(origId)
    : null;

  // Add default merges only if they do NOT overlap any existing/customized merges in Master Excel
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
  xml = setCellValueInSheetXml(xml, 'T16', { value: numOrBlank(record.aspect_1), type: 'number', styleResolver: centerResolver });
  xml = setCellValueInSheetXml(xml, 'T22', { value: numOrBlank(record.aspect_2), type: 'number', styleResolver: centerResolver });
  xml = setCellValueInSheetXml(xml, 'T30', { value: numOrBlank(record.aspect_3), type: 'number', styleResolver: centerResolver });
  xml = setCellValueInSheetXml(xml, 'T36', { value: numOrBlank(record.aspect_4), type: 'number', styleResolver: centerResolver });
  xml = setCellValueInSheetXml(xml, 'T42', { value: numOrBlank(record.aspect_5), type: 'number', styleResolver: centerResolver });
  xml = setCellValueInSheetXml(xml, 'T48', { value: numOrBlank(record.aspect_6), type: 'number', styleResolver: centerResolver });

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
  xml = setCellValueInSheetXml(xml, 'K54', { value: formatWarn(warn.tgrn_tertulis), styleResolver: centerResolver });
  xml = setCellValueInSheetXml(xml, 'M54', { value: formatWarn(warn.sp1), styleResolver: centerResolver });
  xml = setCellValueInSheetXml(xml, 'O54', { value: formatWarn(warn.sp2), styleResolver: centerResolver });
  xml = setCellValueInSheetXml(xml, 'Q54', { value: formatWarn(warn.sp3), styleResolver: centerResolver });

  const zeroOrNum = v => {
    const n = Number(v || 0);
    return Number.isFinite(n) ? n : 0;
  };
  xml = setCellValueInSheetXml(xml, 'K58', { value: zeroOrNum(att.terlambat), type: 'number', styleResolver: centerResolver });
  xml = setCellValueInSheetXml(xml, 'L58', { value: zeroOrNum(att.mangkir), type: 'number', styleResolver: centerResolver });
  xml = setCellValueInSheetXml(xml, 'M58', { value: zeroOrNum(att.sdr), type: 'number', styleResolver: centerResolver });
  xml = setCellValueInSheetXml(xml, 'N58', { value: zeroOrNum(att.p_gaji), type: 'number', styleResolver: centerResolver });
  xml = setCellValueInSheetXml(xml, 'O58', { value: zeroOrNum(att.p_cuti), type: 'number', styleResolver: centerResolver });
  xml = setCellValueInSheetXml(xml, 'P58', { value: zeroOrNum(att.pulang_awal), type: 'number' });
  xml = setCellValueInSheetXml(xml, 'R58', { value: zeroOrNum(att.cuti), type: 'number', styleResolver: centerResolver });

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
  const separator = url.includes('?') ? '&' : '?';
  const freshUrl = `${url}${separator}_t=${Date.now()}`;
  const res = await fetch(freshUrl, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Template Master Form PA tidak dapat dimuat (HTTP ${res.status}).`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

export async function buildPaWorkbookBytesFromTemplate(templateZipBytes, recordsInput = []) {
  const records = (Array.isArray(recordsInput) ? recordsInput : [recordsInput]).filter(Boolean);
  if (!records.length) {
    throw new Error('Tidak ada data Performance Appraisal untuk diekspor.');
  }

  const entries = await parseZipBytes(templateZipBytes);
  const entryMap = new Map(entries.map(e => [e.name, e]));

  const targetMeta = resolveTargetWorksheetMeta(entryMap);
  const targetSheetEntry = entryMap.get(targetMeta.sheetPath);
  const stylesEntry = entryMap.get('xl/styles.xml');
  if (!targetSheetEntry || !stylesEntry) {
    throw new Error('Struktur sheet aktif pada Master Form PA tidak valid.');
  }

  const templateSheetXml = textDecoder.decode(targetSheetEntry.data);
  const styleCtx = createStyleContext(textDecoder.decode(stylesEntry.data));

  if (records.length === 1) {
    const filledXml = populatePaSheetXml(templateSheetXml, records[0], styleCtx);
    targetSheetEntry.data = textEncoder.encode(filledXml);
    stylesEntry.data = textEncoder.encode(styleCtx.toXml());
    return buildZipBytes(entries);
  }

  const targetRelsEntry = entryMap.get(targetMeta.relsPath);
  const targetRelsData = targetRelsEntry ? new Uint8Array(targetRelsEntry.data) : null;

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
    const sheetXml = populatePaSheetXml(templateSheetXml, rec, styleCtx);
    const partPath = `xl/worksheets/sheet${sheetIndex}.xml`;
    baseEntries.push({
      name: partPath,
      versionMadeBy: targetSheetEntry.versionMadeBy,
      versionNeeded: targetSheetEntry.versionNeeded,
      method: 8,
      modTime: targetSheetEntry.modTime,
      modDate: targetSheetEntry.modDate,
      internalAttr: 0,
      externalAttr: 0,
      data: textEncoder.encode(sheetXml)
    });
    if (targetRelsData) {
      baseEntries.push({
        name: `xl/worksheets/_rels/sheet${sheetIndex}.xml.rels`,
        versionMadeBy: targetSheetEntry.versionMadeBy,
        versionNeeded: targetSheetEntry.versionNeeded,
        method: 8,
        modTime: targetSheetEntry.modTime,
        modDate: targetSheetEntry.modDate,
        internalAttr: 0,
        externalAttr: 0,
        data: targetRelsData
      });
    }
    sheetMetaList.push({ sheetIndex, sheetName, rId: `rIdSheet${sheetIndex}`, target: `worksheets/sheet${sheetIndex}.xml` });
  });

  // Update xl/styles.xml with any cloned centered style variants
  const stylesBaseEntry = baseEntries.find(e => e.name === 'xl/styles.xml');
  if (stylesBaseEntry) {
    stylesBaseEntry.data = textEncoder.encode(styleCtx.toXml());
  }

  const printAreaRange = targetMeta.printAreaRange || '$B$2:$X$63';
  const wbEntry = baseEntries.find(e => e.name === 'xl/workbook.xml');
  if (wbEntry) {
    let wbXml = textDecoder.decode(wbEntry.data);
    const sheetsTag = `<sheets>${sheetMetaList.map(m =>
      `<sheet name="${escapeXmlAttr(m.sheetName)}" sheetId="${m.sheetIndex}" r:id="${m.rId}"/>`
    ).join('')}</sheets>`;
    const definedNamesTag = `<definedNames>${sheetMetaList.map((m, idx) => {
      const safeRefName = m.sheetName.replace(/'/g, "''");
      return `<definedName name="_xlnm.Print_Area" localSheetId="${idx}">'${escapeXmlText(safeRefName)}'!${escapeXmlText(printAreaRange)}</definedName>`;
    }).join('')}</definedNames>`;
    wbXml = wbXml.replace(/<workbookView\b[^>]*\/>/, '<workbookView xWindow="-120" yWindow="-120" windowWidth="29040" windowHeight="15720" firstSheet="0" activeTab="0"/>');
    wbXml = wbXml.replace(/<sheets>[\s\S]*?<\/sheets>/, sheetsTag);
    if (/<definedNames>[\s\S]*?<\/definedNames>/.test(wbXml)) {
      wbXml = wbXml.replace(/<definedNames>[\s\S]*?<\/definedNames>/, definedNamesTag);
    } else {
      wbXml = wbXml.replace('</workbook>', `${definedNamesTag}</workbook>`);
    }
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
