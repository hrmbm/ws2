import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildPaWorkbookBuffer } from './scripts/pa-xlsx-exporter.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const BASE_BUILD = '20261124-hrga-workspace-22';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

const COMPRESSIBLE_EXTS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.svg']);
const BLOCKED_PREFIXES = ['/server.js', '/package.json', '/package-lock.json', '/tests/', '/database/', '/.git', '/DK/'];

function resolveStaticFilePath(reqPath) {
  let cleanPath = String(reqPath || '/').split('?')[0];
  try {
    cleanPath = decodeURIComponent(cleanPath);
  } catch {
    return null;
  }
  if (cleanPath.includes('\0')) return null;

  if (cleanPath === '/vendor/xlsx.mjs') {
    return path.join(__dirname, 'node_modules', 'xlsx', 'xlsx.mjs');
  }
  if (cleanPath === '/vendor/leaflet/leaflet.css') {
    return path.join(__dirname, 'node_modules', 'leaflet', 'dist', 'leaflet.css');
  }
  if (cleanPath === '/vendor/leaflet/leaflet-src.esm.js') {
    return path.join(__dirname, 'node_modules', 'leaflet', 'dist', 'leaflet-src.esm.js');
  }
  if (cleanPath.startsWith('/vendor/leaflet/images/')) {
    const imgName = path.basename(cleanPath);
    if (/^[a-zA-Z0-9._-]+\.(?:png|svg)$/i.test(imgName)) {
      const candidateImg = path.join(__dirname, 'node_modules', 'leaflet', 'dist', 'images', imgName);
      if (fs.existsSync(candidateImg) && fs.statSync(candidateImg).isFile()) {
        return candidateImg;
      }
    }
    return null;
  }

  const normalized = path.posix.normalize(cleanPath);
  if (normalized.startsWith('..')) return null;

  for (const prefix of BLOCKED_PREFIXES) {
    if (normalized === prefix || normalized.startsWith(prefix)) {
      return null;
    }
  }

  const rel = normalized.replace(/^\/+/, '');
  const candidate = path.join(__dirname, rel);
  if (!candidate.startsWith(__dirname)) return null;

  try {
    if (fs.existsSync(candidate)) {
      const stat = fs.statSync(candidate);
      if (stat.isFile()) return candidate;
      if (stat.isDirectory()) {
        const indexCandidate = path.join(candidate, 'index.html');
        if (fs.existsSync(indexCandidate) && fs.statSync(indexCandidate).isFile()) {
          return indexCandidate;
        }
      }
    } else if (!path.extname(candidate)) {
      const htmlCandidate = `${candidate}.html`;
      if (fs.existsSync(htmlCandidate) && fs.statSync(htmlCandidate).isFile()) {
        return htmlCandidate;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function resolveCacheControl(req) {
  const reqPath = req.path || '/';
  if (
    reqPath.startsWith('/vendor/') ||
    reqPath.startsWith('/assets/vendor/') ||
    reqPath.startsWith('/assets/img/') ||
    reqPath.startsWith('/assets/contracts/')
  ) {
    return 'public, max-age=604800, stale-while-revalidate=86400';
  }
  if (req.query?._fresh) {
    return 'no-store, no-cache, must-revalidate, max-age=0';
  }
  if (
    reqPath === '/' ||
    reqPath === '/index.html' ||
    reqPath === '/404.html' ||
    reqPath === '/sw.js' ||
    reqPath === '/manifest.webmanifest' ||
    reqPath === '/api/version' ||
    reqPath === '/version.json' ||
    reqPath === '/apply' ||
    reqPath.startsWith('/apply/') ||
    reqPath === '/form' ||
    reqPath.startsWith('/form/') ||
    reqPath === '/disc' ||
    reqPath.startsWith('/disc/') ||
    reqPath === '/pa' ||
    reqPath === '/PA' ||
    reqPath.startsWith('/pa/') ||
    reqPath.startsWith('/PA/') ||
    reqPath === '/reholz' ||
    reqPath.startsWith('/reholz/')
  ) {
    return 'no-store, no-cache, must-revalidate, max-age=0';
  }
  if (reqPath.startsWith('/assets/js/') || reqPath.startsWith('/assets/css/')) {
    return 'no-cache, must-revalidate, max-age=0';
  }
  return 'no-cache, must-revalidate, max-age=0';
}

function shouldStampVersion(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (!['.html', '.js', '.mjs'].includes(ext)) return false;
  const rel = path.relative(__dirname, filePath).replace(/\\/g, '/');
  if (rel.startsWith('node_modules/') || rel.startsWith('assets/contracts/') || rel.startsWith('templates/')) {
    return false;
  }
  return true;
}

function collectVersionedFilePaths() {
  const files = [
    path.join(__dirname, 'index.html'),
    path.join(__dirname, '404.html'),
    path.join(__dirname, 'sw.js'),
    path.join(__dirname, 'manifest.webmanifest'),
    path.join(__dirname, 'pa', 'index.html'),
    path.join(__dirname, 'apply', 'index.html'),
    path.join(__dirname, 'form', 'index.html'),
    path.join(__dirname, 'disc', 'index.html'),
    path.join(__dirname, 'reholz', 'apply', 'index.html'),
    path.join(__dirname, 'reholz', 'form', 'index.html'),
    path.join(__dirname, 'reholz', 'disc', 'index.html')
  ];
  const scanDir = (dirPath, exts) => {
    if (!fs.existsSync(dirPath)) return;
    for (const item of fs.readdirSync(dirPath, { withFileTypes: true })) {
      const fullPath = path.join(dirPath, item.name);
      if (item.isDirectory()) {
        scanDir(fullPath, exts);
      } else if (item.isFile() && exts.has(path.extname(item.name).toLowerCase())) {
        files.push(fullPath);
      }
    }
  };
  scanDir(path.join(__dirname, 'assets', 'js'), new Set(['.js', '.mjs']));
  scanDir(path.join(__dirname, 'assets', 'css'), new Set(['.css']));
  return files.filter(f => fs.existsSync(f)).sort();
}

export function createAssetCache() {
  const cache = new Map();
  let cachedVersion = '';
  let cachedVersionAt = 0;

  function computeAssetVersion({ force = false } = {}) {
    const now = Date.now();
    if (!force && cachedVersion && (now - cachedVersionAt) < 1500) {
      return cachedVersion;
    }
    const hash = crypto.createHash('sha1');
    const files = collectVersionedFilePaths();
    for (const filePath of files) {
      try {
        const stat = fs.statSync(filePath);
        const rel = path.relative(__dirname, filePath).replace(/\\/g, '/');
        hash.update(`${rel}:${stat.size}:${Math.trunc(stat.mtimeMs)};`);
      } catch {}
    }
    cachedVersion = `${BASE_BUILD}-${hash.digest('hex').slice(0, 10)}`;
    cachedVersionAt = now;
    return cachedVersion;
  }

  function ensureEntryEncoding(entry, kind) {
    if (!entry || !entry.compressible) return null;
    if (kind === 'br') {
      if (!entry.brotli) {
        entry.brotli = zlib.brotliCompressSync(entry.raw, {
          params: {
            [zlib.constants.BROTLI_PARAM_QUALITY]: 4
          }
        });
      }
      return entry.brotli;
    }
    if (kind === 'gzip') {
      if (!entry.gzip) {
        entry.gzip = zlib.gzipSync(entry.raw, { level: 6 });
      }
      return entry.gzip;
    }
    return null;
  }

  function loadEntry(filePath, liveVersion = null, { deferCompression = false } = {}) {
    const stat = fs.statSync(filePath);
    const appliedVersion = liveVersion && shouldStampVersion(filePath) ? String(liveVersion) : '';
    const existing = cache.get(filePath);
    if (
      existing &&
      existing.mtimeMs === stat.mtimeMs &&
      existing.size === stat.size &&
      existing.appliedVersion === appliedVersion
    ) {
      return existing;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    let raw = fs.readFileSync(filePath);
    if (appliedVersion) {
      let text = raw.toString('utf8');
      if (text.includes('pk-asset-version')) {
        text = text.replace(
          /<meta name="pk-asset-version" content="[^"]*">/,
          `<meta name="pk-asset-version" content="${appliedVersion}">`
        );
        text = text.replace(
          /\/\*\s*pk-asset-version:[^*]*\*\//,
          `/* pk-asset-version: ${appliedVersion} */`
        );
      }
      if (text.includes(BASE_BUILD)) {
        text = text.replaceAll(BASE_BUILD, appliedVersion);
      }
      if (text.includes('pk-asset-version')) {
        text = text.replace(
          /<meta name="pk-asset-version" content="[^"]*">/,
          `<meta name="pk-asset-version" content="${appliedVersion}">`
        );
        text = text.replace(
          /\/\*\s*pk-asset-version:[^*]*\*\//,
          `/* pk-asset-version: ${appliedVersion} */`
        );
      }
      if (text.includes('ASSET_VERSION')) {
        text = text.replace(
          /const ASSET_VERSION = '[^']*';/,
          `const ASSET_VERSION = '${appliedVersion}';`
        );
      }
      raw = Buffer.from(text, 'utf8');
    }
    const verSuffix = appliedVersion ? `-${appliedVersion.slice(-10)}` : '';
    const etag = `W/"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}${verSuffix}"`;
    const compressible = COMPRESSIBLE_EXTS.has(ext) && raw.length >= 512;
    let gzip = null;
    let brotli = null;
    if (compressible && (!deferCompression || raw.length <= 140 * 1024)) {
      gzip = zlib.gzipSync(raw, { level: 6 });
      brotli = zlib.brotliCompressSync(raw, {
        params: {
          [zlib.constants.BROTLI_PARAM_QUALITY]: 4
        }
      });
    }

    const entry = {
      filePath,
      mtimeMs: stat.mtimeMs,
      size: stat.size,
      appliedVersion,
      etag,
      contentType,
      compressible,
      raw,
      gzip,
      brotli
    };
    cache.set(filePath, entry);
    return entry;
  }

  function warmDirectory(dirPath, extensions, liveVersion = null, options = {}) {
    if (!fs.existsSync(dirPath)) return;
    const recursive = Boolean(options?.recursive);
    for (const item of fs.readdirSync(dirPath, { withFileTypes: true })) {
      const fullPath = path.join(dirPath, item.name);
      if (recursive && item.isDirectory()) {
        warmDirectory(fullPath, extensions, liveVersion, options);
      } else if (item.isFile() && extensions.has(path.extname(item.name).toLowerCase())) {
        try {
          loadEntry(fullPath, liveVersion, options);
        } catch {}
      }
    }
  }

  function warmCoreAssets() {
    const liveVersion = computeAssetVersion({ force: true });
    const coreFiles = [
      path.join(__dirname, 'index.html'),
      path.join(__dirname, '404.html'),
      path.join(__dirname, 'sw.js'),
      path.join(__dirname, 'manifest.webmanifest'),
      path.join(__dirname, 'pa', 'index.html'),
      path.join(__dirname, 'apply', 'index.html'),
      path.join(__dirname, 'form', 'index.html'),
      path.join(__dirname, 'disc', 'index.html'),
      path.join(__dirname, 'reholz', 'apply', 'index.html'),
      path.join(__dirname, 'reholz', 'form', 'index.html'),
      path.join(__dirname, 'reholz', 'disc', 'index.html'),
      path.join(__dirname, 'node_modules', 'xlsx', 'xlsx.mjs')
    ];
    for (const f of coreFiles) {
      if (fs.existsSync(f)) {
        try {
          loadEntry(f, liveVersion, { deferCompression: true });
        } catch {}
      }
    }
    warmDirectory(path.join(__dirname, 'assets', 'js'), new Set(['.js', '.mjs']), liveVersion, { deferCompression: true, recursive: true });
    warmDirectory(path.join(__dirname, 'assets', 'css'), new Set(['.css']), liveVersion, { deferCompression: true, recursive: true });
    warmDirectory(path.join(__dirname, 'assets', 'vendor'), new Set(['.js', '.mjs']), liveVersion, { deferCompression: true });
    warmDirectory(path.join(__dirname, 'assets', 'vendor', 'leaflet'), new Set(['.js', '.css']), liveVersion, { deferCompression: true });
    warmDirectory(path.join(__dirname, 'assets', 'vendor', 'leaflet', 'images'), new Set(['.png']), liveVersion, { deferCompression: true });
    warmDirectory(path.join(__dirname, 'templates'), new Set(['.html']), liveVersion, { deferCompression: true });
    warmDirectory(path.join(__dirname, 'assets', 'contracts'), new Set(['.html', '.json']), liveVersion, { deferCompression: true });
    return cache.size;
  }

  return {
    cache,
    loadEntry,
    ensureEntryEncoding,
    warmCoreAssets,
    computeAssetVersion
  };
}

export function validateHrmsUrl(raw) {
  const candidate = String(raw || process.env.HRMS_WEB_APP_URL || '').trim();
  if (!candidate) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.hostname !== 'script.google.com') return null;
    if (!/^\/macros\/s\/[A-Za-z0-9_-]+\/(?:exec|dev)$/.test(parsed.pathname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function buildGasCallbackUrl(webAppUrl) {
  const parsed = new URL(webAppUrl);
  parsed.pathname = parsed.pathname.replace(/\/(?:exec|dev)$/, '/callback');
  parsed.search = '';
  parsed.searchParams.set('nocache_id', `${Date.now()}${Math.floor(Math.random() * 1000)}`);
  parsed.searchParams.set('rt', 'j');
  parsed.searchParams.set('csid', '');
  parsed.searchParams.set('mid', '');
  parsed.searchParams.set('mctx', '');
  parsed.searchParams.set('eei', '');
  parsed.searchParams.set('func', '');
  parsed.searchParams.set('token', '');
  return parsed.toString();
}

function findGasOpExecFrame(node) {
  if (!Array.isArray(node)) return null;
  if (node[0] === 'op.exec') return node;
  for (const child of node) {
    if (Array.isArray(child)) {
      const found = findGasOpExecFrame(child);
      if (found) return found;
    }
  }
  return null;
}

export function parseGasCallbackResponse(rawText = '') {
  const cleaned = String(rawText || '').replace(/^\)\]\}'\s*/, '').trim();
  if (!cleaned || /^</.test(cleaned)) {
    return {
      ok: false,
      code: 'HRMS_RPC_PARSE_ERROR',
      error: 'Respon /callback HRMS bukan JSON RPC yang valid.'
    };
  }
  let parsed = null;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return {
      ok: false,
      code: 'HRMS_RPC_PARSE_ERROR',
      error: 'Gagal membaca format JSON RPC dari HRMS.'
    };
  }
  const opExec = findGasOpExecFrame(parsed);
  if (!opExec) {
    return {
      ok: false,
      code: 'HRMS_RPC_PARSE_ERROR',
      error: 'Frame op.exec tidak ditemukan pada respon HRMS.'
    };
  }
  if (opExec[2]) {
    const rawMsg = (Array.isArray(opExec[2])
      ? String(opExec[2][2] || opExec[2][1] || opExec[2][0] || 'ScriptError')
      : String(opExec[2] || 'ScriptError'))
      .replace(/^Error:\s*/i, '')
      .trim();
    const isAuthError = /email|password|login|token|auth|session|izin|akses|salah/i.test(rawMsg);
    return {
      ok: false,
      status: isAuthError ? 401 : 400,
      code: isAuthError ? 'HRMS_AUTH_FAILED' : 'HRMS_SCRIPT_ERROR',
      error: rawMsg || 'Eksekusi fungsi HRMS gagal.'
    };
  }
  const rawPayload = opExec[1]?.[1];
  if (typeof rawPayload === 'string') {
    try {
      return { ok: true, result: JSON.parse(rawPayload) };
    } catch {
      return { ok: true, result: rawPayload };
    }
  }
  return { ok: true, result: rawPayload ?? null };
}

export async function invokeHrmsGasRpc(webAppUrl, fnName, args = [], { fetchFn = fetch } = {}) {
  const callbackUrl = buildGasCallbackUrl(webAppUrl);
  const bodyParams = new URLSearchParams({
    request: JSON.stringify([fnName, JSON.stringify(args), null, [0], null, null, null, 0])
  });
  const res = await fetchFn(callbackUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8',
      'X-Same-Domain': '1'
    },
    body: bodyParams.toString(),
    redirect: 'follow',
    signal: AbortSignal.timeout(60000)
  });
  const text = await res.text();
  if (!res.ok) {
    return {
      ok: false,
      status: 502,
      code: 'HRMS_RPC_HTTP_ERROR',
      error: `HRMS /callback merespon HTTP ${res.status}.`
    };
  }
  return parseGasCallbackResponse(text);
}

export async function pullEmployeesViaGasRpc(webAppUrl, email, password, { rpcFn = invokeHrmsGasRpc } = {}) {
  const loginRes = await rpcFn(webAppUrl, 'login', [email, password, { source: 'HRGA_WORKSPACE_SYNC' }]);
  if (!loginRes.ok) {
    return {
      ok: false,
      status: loginRes.status || 401,
      code: loginRes.code || 'HRMS_AUTH_FAILED',
      error: loginRes.error || 'Login ke HRMS gagal.'
    };
  }
  const loginData = loginRes.result;
  if (!loginData || !loginData.success || !loginData.token) {
    return {
      ok: false,
      status: 401,
      code: 'HRMS_AUTH_FAILED',
      error: loginData?.message || 'Email atau password HRMS salah.'
    };
  }
  const token = loginData.token;
  try {
    const empRes = await rpcFn(webAppUrl, 'getEmployees', [token]);
    if (!empRes.ok) {
      return {
        ok: false,
        status: empRes.status || 502,
        code: empRes.code || 'HRMS_PULL_FAILED',
        error: empRes.error || 'Gagal membaca data karyawan dari HRMS.'
      };
    }
    const payload = empRes.result;
    const rows = Array.isArray(payload)
      ? payload
      : (Array.isArray(payload?.data)
        ? payload.data
        : (Array.isArray(payload?.employees)
          ? payload.employees
          : (Array.isArray(payload?.rows) ? payload.rows : null)));
    if (!rows) {
      return {
        ok: false,
        status: 502,
        code: 'HRMS_INVALID_PAYLOAD',
        error: payload?.message || payload?.error || 'Format daftar karyawan dari HRMS tidak dikenali.'
      };
    }
    return {
      ok: true,
      status: 200,
      data: {
        ok: true,
        mode: 'gas_rpc',
        employees: rows,
        user: loginData.user || null,
        permissions: payload?.permissions || loginData.permissions || null,
        pulledAt: new Date().toISOString()
      }
    };
  } finally {
    await rpcFn(webAppUrl, 'logout', [token]).catch(() => {});
  }
}

export async function postAttendanceViaGasRpc(
  webAppUrl,
  email,
  password,
  { bulan = '', tahun = '', rows = [], entries = [] } = {},
  { rpcFn = invokeHrmsGasRpc } = {}
) {
  const loginRes = await rpcFn(webAppUrl, 'login', [email, password, { source: 'HRGA_WORKSPACE_SYNC' }]);
  if (!loginRes.ok) {
    return {
      ok: false,
      status: loginRes.status || 401,
      code: loginRes.code || 'HRMS_AUTH_FAILED',
      error: loginRes.error || 'Login ke HRMS gagal.'
    };
  }
  const loginData = loginRes.result;
  if (!loginData || !loginData.success || !loginData.token) {
    return {
      ok: false,
      status: 401,
      code: 'HRMS_AUTH_FAILED',
      error: loginData?.message || 'Email atau password HRMS salah.'
    };
  }
  const token = loginData.token;
  const normNik = v => String(v ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

  try {
    if (Array.isArray(rows) && rows.length > 1) {
      const bulkRes = await rpcFn(webAppUrl, 'uploadAbsensiData', [token, { bulan, tahun, rows }]);
      const bulkObj = bulkRes?.result;
      if (bulkRes.ok && (!bulkObj || bulkObj.success !== false)) {
        const rowCount = Math.max(0, rows.length - 1);
        return {
          ok: true,
          status: 200,
          data: {
            ok: true,
            mode: 'gas_rpc_bulk_attendance',
            batchId: `ATT-${Date.now()}`,
            bulan,
            tahun,
            appliedCount: Number(bulkObj?.count || bulkObj?.inserted || bulkObj?.updated || rowCount),
            message: bulkObj?.message || `Rekap absensi ${bulan} ${tahun} (${rowCount} karyawan) berhasil di-post ke HRMS.`
          }
        };
      }
      if (!entries.length) {
        return {
          ok: false,
          status: bulkRes.status || 400,
          code: 'HRMS_ATTENDANCE_POST_FAILED',
          error: bulkObj?.message || bulkRes.error || 'Gagal mengunggah rekap absensi ke HRMS.'
        };
      }
    }

    const existingRes = await rpcFn(webAppUrl, 'getAbsensi', [token, { bulan, tahun }, null]).catch(() => null);
    const existingRows = Array.isArray(existingRes?.result)
      ? existingRes.result
      : (Array.isArray(existingRes?.result?.data) ? existingRes.result.data : []);
    const rowNumByKey = new Map();
    for (const r of existingRows) {
      const rNik = normNik(r?.NIK ?? r?.nik ?? '');
      const rBulan = String(r?.BULAN ?? r?.bulan ?? '').trim().toUpperCase();
      const rTahun = String(r?.TAHUN ?? r?.tahun ?? '').trim();
      const rn = Number(r?._rowNumber);
      if (rNik && Number.isFinite(rn) && rn > 0) {
        rowNumByKey.set(`${rNik}|${rBulan || bulan}|${rTahun || tahun}`, rn);
      }
    }

    let appliedCount = 0;
    const errors = [];
    const chunkSize = 5;
    for (let i = 0; i < entries.length; i += chunkSize) {
      const slice = entries.slice(i, i + chunkSize);
      const batchRes = await Promise.all(slice.map(async ent => {
        const nik = String(ent.nik || '').trim();
        const key = `${normNik(nik)}|${String(bulan || '').toUpperCase()}|${tahun}`;
        const payload = {
          rowNumber: Number(ent.rowNumber || rowNumByKey.get(key) || 0),
          bulan,
          tahun,
          nik,
          nama: String(ent.nama || '').trim(),
          departement: String(ent.departement || '').trim(),
          s: Number(ent.s || 0),
          i: Number(ent.i || 0),
          a: Number(ent.a || 0),
          t: Number(ent.t || 0),
          pa: Number(ent.pa || 0),
          ct: Number(ent.ct || 0),
          pc: Number(ent.pc || 0),
          l: Number(ent.l || 0),
          ds: Number(ent.ds || 0),
          keterangan: String(ent.keterangan || '')
        };
        const r = await rpcFn(webAppUrl, 'saveAbsensi', [token, payload]);
        if (!r.ok || r.result?.success === false) {
          return { ok: false, nik, error: r.result?.message || r.error || 'Gagal menyimpan baris absensi.' };
        }
        return { ok: true, nik };
      }));
      for (const item of batchRes) {
        if (item.ok) appliedCount += 1;
        else errors.push({ nik: item.nik, error: item.error });
      }
    }

    if (appliedCount === 0 && errors.length > 0) {
      return {
        ok: false,
        status: 400,
        code: 'HRMS_ATTENDANCE_POST_FAILED',
        error: errors[0].error,
        data: { ok: false, errors }
      };
    }

    return {
      ok: true,
      status: 200,
      data: {
        ok: true,
        mode: 'gas_rpc_attendance',
        batchId: `ATT-${Date.now()}`,
        bulan,
        tahun,
        appliedCount,
        errors
      }
    };
  } finally {
    await rpcFn(webAppUrl, 'logout', [token]).catch(() => {});
  }
}

export async function postLeavesViaGasRpc(
  webAppUrl,
  email,
  password,
  entries = [],
  { rpcFn = invokeHrmsGasRpc } = {}
) {
  const loginRes = await rpcFn(webAppUrl, 'login', [email, password, { source: 'HRGA_WORKSPACE_SYNC' }]);
  if (!loginRes.ok) {
    return {
      ok: false,
      status: loginRes.status || 401,
      code: loginRes.code || 'HRMS_AUTH_FAILED',
      error: loginRes.error || 'Login ke HRMS gagal.'
    };
  }
  const loginData = loginRes.result;
  if (!loginData || !loginData.success || !loginData.token) {
    return {
      ok: false,
      status: 401,
      code: 'HRMS_AUTH_FAILED',
      error: loginData?.message || 'Email atau password HRMS salah.'
    };
  }
  const token = loginData.token;
  const normNik = v => String(v ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

  try {
    const existingRes = await rpcFn(webAppUrl, 'getCutiKaryawan', [token, {}]).catch(() => null);
    const existingPayload = existingRes?.result;
    const existingRows = Array.isArray(existingPayload)
      ? existingPayload
      : (Array.isArray(existingPayload?.data)
        ? existingPayload.data
        : (Array.isArray(existingPayload?.leaves) ? existingPayload.leaves : []));
    const rowNumByNik = new Map();
    for (const r of existingRows) {
      const k = normNik(r?.NIK ?? r?.nik ?? r?.employee_no ?? '');
      const rn = Number(r?._rowNumber);
      if (k && Number.isFinite(rn) && rn > 0 && !rowNumByNik.has(k)) {
        rowNumByNik.set(k, rn);
      }
    }

    let updatedCount = 0;
    let addedCount = 0;
    const errors = [];
    const chunkSize = 5;

    for (let i = 0; i < entries.length; i += chunkSize) {
      const slice = entries.slice(i, i + chunkSize);
      const batchRes = await Promise.all(slice.map(async entry => {
        const nik = String(entry.nik || '').trim();
        const k = normNik(nik);
        const existingRowNumber = Number(entry.rowNumber) || rowNumByNik.get(k) || 0;
        const gasPayload = {
          rowNumber: existingRowNumber,
          nik,
          nama: String(entry.nama || '').trim(),
          department: String(entry.department || 'MITRA').trim(),
          tanggalMasuk: String(entry.tanggalMasuk || ''),
          bulanMasuk: String(entry.bulanMasuk || ''),
          jumlahCuti: Number(entry.jumlahCuti || 0),
          cutiBerjalan: Number(entry.cutiBerjalan || 0),
          cutiBisaDiambil: Number(entry.cutiBisaDiambil || 0),
          ct1: String(entry.ct1 || ''),
          ct2: String(entry.ct2 || ''),
          ct3: String(entry.ct3 || ''),
          ct4: String(entry.ct4 || ''),
          ct5: String(entry.ct5 || ''),
          ct6: String(entry.ct6 || ''),
          sisaCuti: Number(entry.sisaCuti || 0),
          terbitCutiBaru: String(entry.terbitCutiBaru || ''),
          periodeCuti: String(entry.periodeCuti || '')
        };
        const r = await rpcFn(webAppUrl, 'saveCutiKaryawan', [token, gasPayload]);
        if (!r.ok || r.result?.success === false) {
          return { ok: false, nik, isUpdate: existingRowNumber > 0, error: r.result?.message || r.error || 'Gagal menyimpan cuti ke HRMS.' };
        }
        return { ok: true, nik, isUpdate: existingRowNumber > 0 };
      }));

      for (const item of batchRes) {
        if (item.ok) {
          if (item.isUpdate) updatedCount += 1;
          else addedCount += 1;
        } else {
          errors.push({ nik: item.nik, error: item.error });
        }
      }
    }

    const appliedCount = updatedCount + addedCount;
    if (appliedCount === 0 && errors.length > 0) {
      return {
        ok: false,
        status: 400,
        code: 'HRMS_LEAVE_POST_FAILED',
        error: errors[0].error,
        data: { ok: false, errors }
      };
    }

    return {
      ok: true,
      status: 200,
      data: {
        ok: true,
        mode: 'gas_rpc_leave',
        batchId: `LEAVE-${Date.now()}`,
        appliedCount,
        updatedCount,
        addedCount,
        errors
      }
    };
  } finally {
    await rpcFn(webAppUrl, 'logout', [token]).catch(() => {});
  }
}

export async function pullLeavesViaGasRpc(webAppUrl, email, password, { rpcFn = invokeHrmsGasRpc } = {}) {
  const loginRes = await rpcFn(webAppUrl, 'login', [email, password, { source: 'HRGA_WORKSPACE_SYNC' }]);
  if (!loginRes.ok) {
    return {
      ok: false,
      status: loginRes.status || 401,
      code: loginRes.code || 'HRMS_AUTH_FAILED',
      error: loginRes.error || 'Login ke HRMS gagal.'
    };
  }
  const loginData = loginRes.result;
  if (!loginData || !loginData.success || !loginData.token) {
    return {
      ok: false,
      status: 401,
      code: 'HRMS_AUTH_FAILED',
      error: loginData?.message || 'Email atau password HRMS salah.'
    };
  }
  const token = loginData.token;
  try {
    let leaveRes = await rpcFn(webAppUrl, 'getCutiKaryawan', [token, {}]);
    if (!leaveRes.ok) {
      const legacyRes = await rpcFn(webAppUrl, 'getEmployeeLeaves', [token]).catch(() => null);
      if (legacyRes?.ok) leaveRes = legacyRes;
    }
    if (!leaveRes.ok) {
      return {
        ok: false,
        status: leaveRes.status || 502,
        code: leaveRes.code || 'HRMS_LEAVE_PULL_FAILED',
        error: leaveRes.error || 'Fungsi getCutiKaryawan / getEmployeeLeaves belum merespon di HRMS.'
      };
    }
    const payload = leaveRes.result;
    const rows = Array.isArray(payload)
      ? payload
      : (Array.isArray(payload?.data)
        ? payload.data
        : (Array.isArray(payload?.leaves)
          ? payload.leaves
          : (Array.isArray(payload?.cuti)
            ? payload.cuti
            : (Array.isArray(payload?.rows) ? payload.rows : null))));
    if (!rows) {
      return {
        ok: false,
        status: 502,
        code: 'HRMS_INVALID_PAYLOAD',
        error: payload?.message || payload?.error || 'Format data cuti dari HRMS tidak dikenali.'
      };
    }
    return {
      ok: true,
      status: 200,
      data: {
        ok: true,
        mode: 'gas_rpc_leave',
        leaves: rows,
        headers: !Array.isArray(payload) && Array.isArray(payload?.headers) ? payload.headers : null,
        user: loginData.user || null,
        pulledAt: new Date().toISOString()
      }
    };
  } finally {
    await rpcFn(webAppUrl, 'logout', [token]).catch(() => {});
  }
}

export async function postEmployeesViaGasRpc(webAppUrl, email, password, items = [], { rpcFn = invokeHrmsGasRpc } = {}) {
  const loginRes = await rpcFn(webAppUrl, 'login', [email, password, { source: 'HRGA_WORKSPACE_SYNC' }]);
  if (!loginRes.ok) {
    return {
      ok: false,
      status: loginRes.status || 401,
      code: loginRes.code || 'HRMS_AUTH_FAILED',
      error: loginRes.error || 'Login ke HRMS gagal.'
    };
  }
  const loginData = loginRes.result;
  if (!loginData || !loginData.success || !loginData.token) {
    return {
      ok: false,
      status: 401,
      code: 'HRMS_AUTH_FAILED',
      error: loginData?.message || 'Email atau password HRMS salah.'
    };
  }
  const token = loginData.token;
  const normNik = v => String(v ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

  try {
    const existingRes = await rpcFn(webAppUrl, 'getEmployees', [token]);
    const existingRows = Array.isArray(existingRes?.result)
      ? existingRes.result
      : (Array.isArray(existingRes?.result?.data) ? existingRes.result.data : []);
    const rowNumByNik = new Map();
    for (const r of existingRows) {
      const k = normNik(r?.NIK ?? r?.nik ?? r?.employee_no ?? '');
      const rn = Number(r?._rowNumber);
      if (k && Number.isFinite(rn) && rn > 0 && !rowNumByNik.has(k)) {
        rowNumByNik.set(k, rn);
      }
    }

    let updatedCount = 0;
    let addedCount = 0;
    const errors = [];

    for (const item of items || []) {
      const action = String(item?.action || '').toLowerCase();
      const rowData = item?.proposedRow || item?.data || null;
      if (!rowData || typeof rowData !== 'object') {
        errors.push({ nik: item?.nik || '', action, error: 'Payload baris HRMS kosong.' });
        continue;
      }
      if (action === 'update') {
        const nikKey = normNik(item?.nik || rowData?.NIK || rowData?.nik || '');
        const resolvedRowNum = Number(item?.rowNumber) || rowNumByNik.get(nikKey) || 0;
        if (!resolvedRowNum) {
          errors.push({ nik: item?.nik || nikKey, action, error: 'Nomor baris HRMS (_rowNumber) tidak ditemukan.' });
          continue;
        }
        const updRes = await rpcFn(webAppUrl, 'updateEmployee', [token, resolvedRowNum, rowData]);
        if (!updRes.ok || updRes.result?.success === false) {
          errors.push({ nik: item?.nik || nikKey, action, error: updRes.result?.message || updRes.error || 'Gagal memperbarui baris HRMS.' });
        } else {
          updatedCount += 1;
        }
      } else if (action === 'add') {
        const addRes = await rpcFn(webAppUrl, 'addEmployee', [token, rowData]);
        if (!addRes.ok || addRes.result?.success === false) {
          errors.push({ nik: item?.nik || rowData?.NIK || '', action, error: addRes.result?.message || addRes.error || 'Gagal menambah baris HRMS.' });
        } else {
          addedCount += 1;
        }
      } else {
        errors.push({ nik: item?.nik || '', action, error: `Aksi tidak didukung: ${action}` });
      }
    }

    const appliedCount = updatedCount + addedCount;
    if (appliedCount === 0 && errors.length > 0) {
      return {
        ok: false,
        status: 400,
        code: 'HRMS_POST_FAILED',
        error: errors[0].error,
        data: { ok: false, errors }
      };
    }

    return {
      ok: true,
      status: 200,
      data: {
        ok: true,
        mode: 'gas_rpc',
        batchId: `RPC-${Date.now()}`,
        appliedCount,
        updatedCount,
        addedCount,
        errors
      }
    };
  } finally {
    await rpcFn(webAppUrl, 'logout', [token]).catch(() => {});
  }
}

export async function pullAttendanceRecapViaGasRpc(
  webAppUrl,
  email,
  password,
  {
    year = '2026',
    months = ['JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI', 'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER']
  } = {},
  { rpcFn = invokeHrmsGasRpc } = {}
) {
  const loginRes = await rpcFn(webAppUrl, 'login', [email, password, { source: 'HRGA_WORKSPACE_SYNC' }]);
  if (!loginRes.ok) {
    return {
      ok: false,
      status: loginRes.status || 401,
      code: loginRes.code || 'HRMS_AUTH_FAILED',
      error: loginRes.error || 'Login ke HRMS gagal.'
    };
  }
  const loginData = loginRes.result;
  if (!loginData || !loginData.success || !loginData.token) {
    return {
      ok: false,
      status: 401,
      code: 'HRMS_AUTH_FAILED',
      error: loginData?.message || 'Email atau password HRMS salah.'
    };
  }
  const token = loginData.token;
  const targetYear = String(year || '2026').trim();
  const cleanMonths = (Array.isArray(months) && months.length ? months : ['JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI', 'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER'])
    .map(m => String(m || '').trim().toUpperCase())
    .filter(Boolean);

  try {
    const allRows = [];
    const byMonth = {};
    for (const bulan of cleanMonths) {
      const attRes = await rpcFn(webAppUrl, 'getAbsensi', [token, { bulan, tahun: targetYear }, null]);
      if (!attRes.ok) {
        return {
          ok: false,
          status: attRes.status || 502,
          code: attRes.code || 'HRMS_ATTENDANCE_PULL_FAILED',
          error: attRes.error || `Gagal membaca rekap absensi ${bulan} ${targetYear} dari HRMS.`
        };
      }
      const payload = attRes.result;
      const rows = Array.isArray(payload)
        ? payload
        : (Array.isArray(payload?.data)
          ? payload.data
          : (Array.isArray(payload?.rows) ? payload.rows : []));
      byMonth[bulan] = rows.length;
      for (const row of rows) {
        if (row && typeof row === 'object') {
          allRows.push({
            ...row,
            BULAN: row.BULAN ?? row.bulan ?? bulan,
            TAHUN: row.TAHUN ?? row.tahun ?? targetYear
          });
        }
      }
    }
    return {
      ok: true,
      status: 200,
      data: {
        ok: true,
        mode: 'gas_rpc_pull_attendance',
        year: Number(targetYear) || 2026,
        months: cleanMonths,
        byMonth,
        rows: allRows,
        pulledAt: new Date().toISOString()
      }
    };
  } finally {
    await rpcFn(webAppUrl, 'logout', [token]).catch(() => {});
  }
}

export function createApp({ warmOnStart = true } = {}) {
  const app = express();
  app.disable('x-powered-by');
  const assetCache = createAssetCache();
  if (warmOnStart) {
    assetCache.warmCoreAssets();
  }

  app.get('/healthz', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      build: BASE_BUILD,
      assetVersion: assetCache.computeAssetVersion(),
      cachedAssets: assetCache.cache.size,
      uptime: Math.round(process.uptime())
    });
  });

  const handleVersion = (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.json({
      ok: true,
      build: BASE_BUILD,
      assetVersion: assetCache.computeAssetVersion()
    });
  };
  app.get('/api/version', handleVersion);
  app.get('/version.json', handleVersion);

  // ReHolz candidate portal route aliases & trailing-slash normalization
  const redirectWithQuery = (req, res, targetPath) => {
    const qIndex = req.originalUrl.indexOf('?');
    const qs = qIndex >= 0 ? req.originalUrl.slice(qIndex) : '';
    return res.redirect(302, `${targetPath}${qs}`);
  };
  app.get(['/apply/reholz', '/apply/reholz/'], (req, res) => redirectWithQuery(req, res, '/reholz/apply/'));
  app.get(['/form/reholz', '/form/reholz/'], (req, res) => redirectWithQuery(req, res, '/reholz/form/'));
  app.get(['/disc/reholz', '/disc/reholz/'], (req, res) => redirectWithQuery(req, res, '/reholz/disc/'));
  app.get(['/pa', '/pa/', '/PA', '/PA/'], (req, res, next) => {
    if (req.path === '/pa/') return next();
    return redirectWithQuery(req, res, '/pa/');
  });
  app.get(['/reholz/apply', '/reholz/form', '/reholz/disc'], (req, res, next) => {
    if (!req.path.endsWith('/')) return redirectWithQuery(req, res, `${req.path}/`);
    return next();
  });

  // HRMS Apps Script sync proxy endpoints (supports unmodified GAS /callback RPC & optional HrgaSync.gs doPost)
  app.use('/api/hrms', (req, res, next) => {
    const origin = String(req.headers.origin || '').trim();
    if (/^https:\/\/[a-z0-9-]+\.github\.io$/i.test(origin) || /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, apikey');
    }
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    return next();
  });
  app.use('/api/hrms', express.json({ limit: '6mb' }));

  const forwardToHrms = async (webAppUrl, payload) => {
    const upstreamRes = await fetch(webAppUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'follow',
      signal: AbortSignal.timeout(25000)
    });
    const text = await upstreamRes.text();
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      const trimmed = text.trim();
      const isHtml = /^</.test(trimmed) || /<html/i.test(trimmed);
      return {
        ok: false,
        status: 502,
        code: isHtml ? 'HRMS_ENDPOINT_NOT_READY' : 'HRMS_INVALID_JSON',
        error: isHtml
          ? 'Web App HRMS belum membalas JSON sync.'
          : 'Respon HRMS bukan JSON yang valid.'
      };
    }
    if (!parsed || parsed.ok !== true) {
      const isWebhookOnly = parsed && parsed.received === true && !Object.prototype.hasOwnProperty.call(parsed, 'ok');
      return {
        ok: false,
        status: isWebhookOnly ? 502 : (parsed?.status === 401 ? 401 : 400),
        code: isWebhookOnly ? 'HRMS_SYNC_NOT_INSTALLED' : (parsed?.code || 'HRMS_ERROR'),
        error: isWebhookOnly
          ? 'Endpoint doPost sync khusus belum terpasang di HRMS.'
          : (parsed?.error || parsed?.message || 'Permintaan ke HRMS gagal diproses.')
      };
    }
    return { ok: true, status: 200, data: parsed };
  };

  app.post('/api/hrms/pull', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const webAppUrl = validateHrmsUrl(body.webAppUrl);
    const email = String(body.email || process.env.HRMS_EMAIL || '').trim();
    const password = String(body.password || process.env.HRMS_PASSWORD || '');

    if (!webAppUrl) {
      return res.status(400).json({ ok: false, error: 'URL Web App Google Apps Script HRMS tidak valid.' });
    }
    if (!email || !password) {
      return res.status(400).json({ ok: false, error: 'Email dan password HRMS wajib diisi.' });
    }

    try {
      const rpcRes = await pullEmployeesViaGasRpc(webAppUrl, email, password);
      if (rpcRes.ok) {
        return res.json(rpcRes.data);
      }
      if (rpcRes.code === 'HRMS_AUTH_FAILED' || rpcRes.status === 401) {
        return res.status(401).json({ ok: false, code: rpcRes.code, error: rpcRes.error });
      }
      // Fallback to custom HrgaSync.gs doPost only if /callback RPC isn't available
      const fallback = await forwardToHrms(webAppUrl, {
        action: 'hrms_sync_pull',
        email,
        password
      }).catch(() => null);
      if (fallback?.ok) {
        return res.json(fallback.data);
      }
      return res.status(rpcRes.status || 502).json({
        ok: false,
        code: rpcRes.code || 'HRMS_PULL_FAILED',
        error: rpcRes.error || fallback?.error || 'Gagal menarik data karyawan dari HRMS.'
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        code: 'HRMS_NETWORK_ERROR',
        error: err?.name === 'TimeoutError'
          ? 'Koneksi ke Google Apps Script HRMS timeout. Coba lagi.'
          : (err?.message || 'Gagal menghubungi server HRMS.')
      });
    }
  });

  app.post('/api/hrms/pull-leave', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const webAppUrl = validateHrmsUrl(body.webAppUrl);
    const email = String(body.email || process.env.HRMS_EMAIL || '').trim();
    const password = String(body.password || process.env.HRMS_PASSWORD || '');

    if (!webAppUrl) {
      return res.status(400).json({ ok: false, error: 'URL Web App Google Apps Script HRMS tidak valid.' });
    }
    if (!email || !password) {
      return res.status(400).json({ ok: false, error: 'Email dan password HRMS wajib diisi.' });
    }

    try {
      const rpcRes = await pullLeavesViaGasRpc(webAppUrl, email, password);
      if (rpcRes.ok) {
        return res.json(rpcRes.data);
      }
      if (rpcRes.code === 'HRMS_AUTH_FAILED' || rpcRes.status === 401) {
        return res.status(401).json({ ok: false, code: rpcRes.code, error: rpcRes.error });
      }
      const fallback = await forwardToHrms(webAppUrl, {
        action: 'hrms_sync_pull_leave',
        email,
        password
      }).catch(() => null);
      if (fallback?.ok) {
        return res.json(fallback.data);
      }
      return res.status(rpcRes.status || 502).json({
        ok: false,
        code: rpcRes.code || 'HRMS_LEAVE_PULL_FAILED',
        error: rpcRes.error || fallback?.error || 'Gagal menarik data cuti dari HRMS.'
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        code: 'HRMS_NETWORK_ERROR',
        error: err?.name === 'TimeoutError'
          ? 'Koneksi ke Google Apps Script HRMS timeout. Coba lagi.'
          : (err?.message || 'Gagal menghubungi server HRMS.')
      });
    }
  });

  app.post('/api/hrms/post', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const webAppUrl = validateHrmsUrl(body.webAppUrl);
    const email = String(body.email || process.env.HRMS_EMAIL || '').trim();
    const password = String(body.password || process.env.HRMS_PASSWORD || '');
    const items = Array.isArray(body.items) ? body.items : [];
    const submittedBy = String(body.submittedBy || email || 'HR&GA Workspace').trim();

    if (!webAppUrl) {
      return res.status(400).json({ ok: false, error: 'URL Web App Google Apps Script HRMS tidak valid.' });
    }
    if (!email || !password) {
      return res.status(400).json({ ok: false, error: 'Email dan password HRMS wajib diisi.' });
    }
    if (!items.length) {
      return res.status(400).json({ ok: false, error: 'Tidak ada item perubahan untuk dikirim ke HRMS.' });
    }

    try {
      const doPostRes = await forwardToHrms(webAppUrl, {
        action: 'hrms_sync_post',
        email,
        password,
        submittedBy,
        sourceApp: 'HR&GA Workspace',
        submittedAt: new Date().toISOString(),
        items
      });
      if (doPostRes.ok) {
        return res.json(doPostRes.data);
      }
      if (doPostRes.code !== 'HRMS_SYNC_NOT_INSTALLED' && doPostRes.code !== 'HRMS_ENDPOINT_NOT_READY') {
        return res.status(doPostRes.status).json({ ok: false, code: doPostRes.code, error: doPostRes.error });
      }
      // Fallback: apply updates/additions directly through unmodified HRMS /callback RPC
      const rpcRes = await postEmployeesViaGasRpc(webAppUrl, email, password, items);
      if (!rpcRes.ok) {
        return res.status(rpcRes.status || 400).json({ ok: false, code: rpcRes.code, error: rpcRes.error, details: rpcRes.data || null });
      }
      return res.json(rpcRes.data);
    } catch (err) {
      return res.status(502).json({
        ok: false,
        code: 'HRMS_NETWORK_ERROR',
        error: err?.name === 'TimeoutError'
          ? 'Koneksi ke Google Apps Script HRMS timeout. Coba lagi.'
          : (err?.message || 'Gagal mengirim perubahan ke HRMS.')
      });
    }
  });

  app.post('/api/hrms/post-attendance', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const webAppUrl = validateHrmsUrl(body.webAppUrl);
    const email = String(body.email || process.env.HRMS_EMAIL || '').trim();
    const password = String(body.password || process.env.HRMS_PASSWORD || '');
    const bulan = String(body.bulan || '').trim().toUpperCase();
    const tahun = String(body.tahun || '').trim();
    const rows = Array.isArray(body.rows) ? body.rows : [];
    const entries = Array.isArray(body.entries) ? body.entries : [];

    if (!webAppUrl) {
      return res.status(400).json({ ok: false, error: 'URL Web App Google Apps Script HRMS tidak valid.' });
    }
    if (!email || !password) {
      return res.status(400).json({ ok: false, error: 'Email dan password HRMS wajib diisi.' });
    }
    if (!bulan || !tahun || (rows.length <= 1 && !entries.length)) {
      return res.status(400).json({ ok: false, error: 'Data rekap absensi bulanan kosong atau periode tidak valid.' });
    }

    try {
      const rpcRes = await postAttendanceViaGasRpc(webAppUrl, email, password, { bulan, tahun, rows, entries });
      if (rpcRes.ok) {
        return res.json(rpcRes.data);
      }
      if (rpcRes.code === 'HRMS_AUTH_FAILED' || rpcRes.status === 401) {
        return res.status(401).json({ ok: false, code: rpcRes.code, error: rpcRes.error });
      }
      const fallback = await forwardToHrms(webAppUrl, {
        action: 'hrms_sync_post_attendance',
        email,
        password,
        bulan,
        tahun,
        rows,
        entries
      }).catch(() => null);
      if (fallback?.ok) {
        return res.json(fallback.data);
      }
      return res.status(rpcRes.status || 400).json({ ok: false, code: rpcRes.code, error: rpcRes.error, details: rpcRes.data || null });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        code: 'HRMS_NETWORK_ERROR',
        error: err?.name === 'TimeoutError'
          ? 'Koneksi ke Google Apps Script HRMS timeout. Coba lagi.'
          : (err?.message || 'Gagal mengirim rekap absensi ke HRMS.')
      });
    }
  });

  app.post('/api/hrms/post-leave', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const webAppUrl = validateHrmsUrl(body.webAppUrl);
    const email = String(body.email || process.env.HRMS_EMAIL || '').trim();
    const password = String(body.password || process.env.HRMS_PASSWORD || '');
    const entries = Array.isArray(body.entries) ? body.entries : [];

    if (!webAppUrl) {
      return res.status(400).json({ ok: false, error: 'URL Web App Google Apps Script HRMS tidak valid.' });
    }
    if (!email || !password) {
      return res.status(400).json({ ok: false, error: 'Email dan password HRMS wajib diisi.' });
    }
    if (!entries.length) {
      return res.status(400).json({ ok: false, error: 'Data Annual Leave kosong.' });
    }

    try {
      const rpcRes = await postLeavesViaGasRpc(webAppUrl, email, password, entries);
      if (rpcRes.ok) {
        return res.json(rpcRes.data);
      }
      if (rpcRes.code === 'HRMS_AUTH_FAILED' || rpcRes.status === 401) {
        return res.status(401).json({ ok: false, code: rpcRes.code, error: rpcRes.error });
      }
      const fallback = await forwardToHrms(webAppUrl, {
        action: 'hrms_sync_post_leave',
        email,
        password,
        entries
      }).catch(() => null);
      if (fallback?.ok) {
        return res.json(fallback.data);
      }
      return res.status(rpcRes.status || 400).json({ ok: false, code: rpcRes.code, error: rpcRes.error, details: rpcRes.data || null });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        code: 'HRMS_NETWORK_ERROR',
        error: err?.name === 'TimeoutError'
          ? 'Koneksi ke Google Apps Script HRMS timeout. Coba lagi.'
          : (err?.message || 'Gagal mengirim Annual Leave ke HRMS.')
      });
    }
  });

  app.post('/api/hrms/pull-attendance', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const webAppUrl = validateHrmsUrl(body.webAppUrl);
    const email = String(body.email || process.env.HRMS_EMAIL || '').trim();
    const password = String(body.password || process.env.HRMS_PASSWORD || '');
    const year = String(body.year || body.tahun || '2026').trim();
    const months = Array.isArray(body.months) && body.months.length
      ? body.months
      : (body.bulan ? [String(body.bulan)] : undefined);

    if (!webAppUrl) {
      return res.status(400).json({ ok: false, error: 'URL Web App Google Apps Script HRMS tidak valid.' });
    }
    if (!email || !password) {
      return res.status(400).json({ ok: false, error: 'Email dan password HRMS wajib diisi (atau set HRMS_EMAIL & HRMS_PASSWORD di environment server).' });
    }

    try {
      const rpcRes = await pullAttendanceRecapViaGasRpc(webAppUrl, email, password, { year, months });
      if (rpcRes.ok) {
        return res.json(rpcRes.data);
      }
      if (rpcRes.code === 'HRMS_AUTH_FAILED' || rpcRes.status === 401) {
        return res.status(401).json({ ok: false, code: rpcRes.code, error: rpcRes.error });
      }
      return res.status(rpcRes.status || 502).json({
        ok: false,
        code: rpcRes.code || 'HRMS_ATTENDANCE_PULL_FAILED',
        error: rpcRes.error || 'Gagal menarik rekap absensi bulanan dari HRMS.'
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        code: 'HRMS_NETWORK_ERROR',
        error: err?.name === 'TimeoutError'
          ? 'Koneksi ke Google Apps Script HRMS timeout. Coba lagi.'
          : (err?.message || 'Gagal menghubungi server HRMS.')
      });
    }
  });

  app.use('/api/pa', express.json({ limit: '8mb' }));
  app.post('/api/pa/export-xlsx', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const authHeader = String(req.headers.authorization || '').trim();
    const bearerToken = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!bearerToken) {
      return res.status(401).json({ ok: false, error: 'Sesi login diperlukan untuk mengekspor file Excel PA.' });
    }

    try {
      const cfgPath = path.join(__dirname, 'assets', 'js', 'config.js');
      const cfgText = fs.existsSync(cfgPath) ? fs.readFileSync(cfgPath, 'utf8') : '';
      const urlMatch = cfgText.match(/SUPABASE_URL\s*=\s*'([^']+)'/);
      const keyMatch = cfgText.match(/SUPABASE_PUBLISHABLE_KEY\s*=\s*'([^']+)'/);
      const supabaseUrl = process.env.SUPABASE_URL || urlMatch?.[1] || '';
      const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY || keyMatch?.[1] || '';
      if (!supabaseUrl || !supabaseKey) {
        return res.status(500).json({ ok: false, error: 'Konfigurasi Supabase belum tersedia di server.' });
      }
      const userRes = await fetch(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/user`, {
        method: 'GET',
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${bearerToken}`
        },
        signal: AbortSignal.timeout(8000)
      });
      if (!userRes.ok) {
        return res.status(401).json({ ok: false, error: 'Token sesi tidak valid atau sudah kedaluwarsa.' });
      }
      const user = await userRes.json().catch(() => null);
      if (!user?.id || user?.is_anonymous === true) {
        return res.status(403).json({ ok: false, error: 'Akun tidak memiliki izin ekspor PA.' });
      }
    } catch {
      return res.status(502).json({ ok: false, error: 'Gagal memverifikasi sesi login.' });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const records = Array.isArray(body.records)
      ? body.records
      : (body.record && typeof body.record === 'object' ? [body.record] : []);
    if (!records.length) {
      return res.status(400).json({ ok: false, error: 'Data Performance Appraisal kosong.' });
    }

    try {
      const xlsxBuffer = buildPaWorkbookBuffer(records, { rootDir: __dirname });
      const rawName = String(body.fileName || (records.length === 1
        ? `PA_${records[0].appraisal_year || 2026}_${records[0].employee_no || ''}_${records[0].employee_name || 'Karyawan'}.xlsx`
        : `PA_Batch_${records[0].appraisal_year || 2026}_${records.length}_Karyawan.xlsx`));
      const safeFileName = rawName.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'Performance_Appraisal.xlsx';
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
      res.setHeader('Content-Length', String(xlsxBuffer.length));
      return res.status(200).end(xlsxBuffer);
    } catch (err) {
      return res.status(500).json({ ok: false, error: err?.message || 'Gagal menyusun file Master Form PA.' });
    }
  });

  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return next();
    }
    const filePath = resolveStaticFilePath(req.path);
    if (!filePath) {
      return next();
    }
    try {
      const liveVersion = assetCache.computeAssetVersion();
      const entry = assetCache.loadEntry(filePath, liveVersion);
      const cacheControl = resolveCacheControl(req);
      res.setHeader('Content-Type', entry.contentType);
      res.setHeader('ETag', entry.etag);
      res.setHeader('Cache-Control', cacheControl);
      if (cacheControl.includes('no-store') || cacheControl.includes('no-cache')) {
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
      }

      if (!req.query?._fresh) {
        const ifNoneMatch = String(req.headers['if-none-match'] || '').trim();
        if (ifNoneMatch && (ifNoneMatch === entry.etag || ifNoneMatch === '*')) {
          return res.status(304).end();
        }
      }

      if (entry.compressible) {
        res.setHeader('Vary', 'Accept-Encoding');
        const acceptEncoding = String(req.headers['accept-encoding'] || '').toLowerCase();
        if (/\bbr\b/.test(acceptEncoding)) {
          const brBuf = assetCache.ensureEntryEncoding(entry, 'br');
          if (brBuf) {
            res.setHeader('Content-Encoding', 'br');
            res.setHeader('Content-Length', String(brBuf.length));
            return res.status(200).end(req.method === 'HEAD' ? undefined : brBuf);
          }
        }
        if (/\bgzip\b/.test(acceptEncoding)) {
          const gzBuf = assetCache.ensureEntryEncoding(entry, 'gzip');
          if (gzBuf) {
            res.setHeader('Content-Encoding', 'gzip');
            res.setHeader('Content-Length', String(gzBuf.length));
            return res.status(200).end(req.method === 'HEAD' ? undefined : gzBuf);
          }
        }
      }

      res.setHeader('Content-Length', String(entry.raw.length));
      return res.status(200).end(req.method === 'HEAD' ? undefined : entry.raw);
    } catch {
      return next();
    }
  });

  app.use((req, res) => {
    res.status(404).sendFile(path.join(__dirname, '404.html'));
  });

  return { app, assetCache };
}

const isDirectEntry = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirectEntry) {
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = '0.0.0.0';
  const { app, assetCache } = createApp({ warmOnStart: true });
  app.listen(PORT, HOST, () => {
    console.log(`HR&GA Workspace static server listening on http://${HOST}:${PORT} (${assetCache.cache.size} pre-warmed assets)`);
  });
}
