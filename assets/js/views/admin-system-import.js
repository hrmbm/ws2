import { $, esc, formatAppError } from '../common.js?v=20261124-hrga-workspace-22';
import {
  formatDmyDash,
  LEAD_IMPORT_HEADERS,
  LEAD_IMPORT_SAMPLE_ROW,
  parseLeadImportRows,
  CANDIDATE_IMPORT_HEADERS,
  CANDIDATE_IMPORT_SAMPLE_ROW,
  parseCandidateImportRows,
  DISC_IMPORT_HEADERS,
  DISC_IMPORT_SAMPLE_ROW,
  parseDiscImportRows
} from '../workspace-logic.js?v=20261124-hrga-workspace-22';
import {
  DISTRICTS_BY_CITY,
  RECRUIT_VACANCY_IMPORT_HEADERS,
  RECRUIT_QUESTION_IMPORT_HEADERS,
  RECRUIT_CITY_REF_HEADERS,
  calculateVacancyMaxScore,
  buildRecruitmentExportSheets,
  parseRecruitmentImportRows
} from '../vacancy-logic.js?v=20261124-hrga-workspace-22';
import { recordWorkspaceActivity } from '../activity-log.js?v=20261124-hrga-workspace-22';

let fallbackXlsxPromise = null;
function defaultLoadXlsxLib() {
  return (fallbackXlsxPromise ??= (() => {
    const isStaticPagesHost = typeof location !== 'undefined' && /\.github\.io$/i.test(location.hostname || '');
    const cdnLoad = () => import('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm');
    if (isStaticPagesHost) return cdnLoad();
    const localHref = new URL('../vendor/xlsx.mjs', import.meta.url).href;
    return import(localHref)
      .then(m => (m.read ? m : m.default || m))
      .catch(() => cdnLoad());
  })());
}

export function downloadCsvFile(headers, sampleRowOrRows, filename) {
  const escapeCell = v => {
    const s = String(v ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const sampleList = Array.isArray(sampleRowOrRows) ? sampleRowOrRows : [sampleRowOrRows];
  const csv = [
    headers.map(escapeCell).join(','),
    ...sampleList.map(row => headers.map(h => escapeCell(row?.[h] ?? '')).join(','))
  ].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function parseCsvTextToObjects(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  const clean = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some(c => c.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some(c => c.trim() !== '')) rows.push(row);
  if (rows.length < 2) return [];
  const headers = rows[0].map(h => String(h || '').trim());
  return rows.slice(1).map(cols => {
    const obj = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = cols[idx] ?? '';
    });
    return obj;
  });
}

export async function readSpreadsheetWorkbookSheets(file, loadXlsxLib = defaultLoadXlsxLib) {
  if (/\.csv$/i.test(file.name)) {
    const rows = parseCsvTextToObjects(await file.text());
    return { sheetsByName: { Sheet1: rows }, firstSheetRows: rows };
  }
  const XLSX = await loadXlsxLib();
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellDates: false });
  if (!wb.SheetNames.length) throw new Error('No worksheet found in uploaded file.');
  const sheetsByName = {};
  for (const name of wb.SheetNames) {
    sheetsByName[name] = XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: '' });
  }
  return {
    sheetsByName,
    firstSheetRows: sheetsByName[wb.SheetNames[0]] || []
  };
}

export async function readSpreadsheetFileObjects(file, loadXlsxLib = defaultLoadXlsxLib) {
  const { firstSheetRows } = await readSpreadsheetWorkbookSheets(file, loadXlsxLib);
  return firstSheetRows;
}

export async function downloadMultiSheetXlsx(sheets = [], filename = 'export.xlsx', { loadXlsxLib = defaultLoadXlsxLib, say = null } = {}) {
  try {
    const XLSX = await loadXlsxLib();
    const wb = XLSX.utils.book_new();
    for (const sheet of sheets) {
      const headers = Array.isArray(sheet.headers) ? sheet.headers : [];
      const rows = Array.isArray(sheet.rows) && sheet.rows.length
        ? sheet.rows
        : (headers.length ? [Object.fromEntries(headers.map(h => [h, '']))] : []);
      const ws = XLSX.utils.json_to_sheet(rows, headers.length ? { header: headers } : undefined);
      if (headers.length) {
        ws['!cols'] = headers.map(h => ({ wch: Math.min(44, Math.max(14, String(h).length + 4)) }));
      }
      XLSX.utils.book_append_sheet(wb, ws, String(sheet.name || 'Sheet').slice(0, 31));
    }
    XLSX.writeFile(wb, filename);
    if (typeof say === 'function') say(`Downloaded ${filename}.`);
  } catch (err) {
    if (typeof say === 'function') say(formatAppError(err, 'Failed to generate XLSX file.'));
  }
}

export async function downloadSpreadsheetTemplateXlsx(headers, sampleRowOrRows, sheetName, filename, opts = {}) {
  const sampleList = Array.isArray(sampleRowOrRows) ? sampleRowOrRows : [sampleRowOrRows];
  await downloadMultiSheetXlsx([{ name: sheetName, headers, rows: sampleList }], filename, opts);
}

export async function renderSystemImportView(content, ctx, opsCtx = null) {
  const loadXlsxLib = ctx.loadXlsxLib || defaultLoadXlsxLib;
  const say = ctx.say || (() => {});
  const [stationeryMod, driverMod] = await Promise.all([
    ctx.loadStationeryLogicModule(),
    ctx.loadDriverLogicModule()
  ]);
  const {
    STATIONERY_MASTER_IMPORT_HEADERS,
    STATIONERY_MASTER_SAMPLE_ROW,
    STATIONERY_MOVEMENT_IMPORT_HEADERS,
    STATIONERY_MOVEMENT_SAMPLE_ROWS,
    parseStationeryMasterImportRows,
    parseStationeryMovementImportRows
  } = stationeryMod;
  const {
    DRIVER_SCHEDULE_IMPORT_HEADERS,
    DRIVER_SCHEDULE_IMPORT_SAMPLE_ROWS,
    parseDriverScheduleImportRows
  } = driverMod;

  content.innerHTML = `<div class="import-cards-grid">
    <section class="panel" id="card-import-recruitment">
      <div class="panel-head">
        <h3>/apply Vacancies, Scoring &amp; Branching Import</h3>
        <span class="status-pill green">XLSX + Ref Kota/Kec</span>
      </div>
      <div class="import-card-body">
        <div class="import-schema-chips">
          ${RECRUIT_VACANCY_IMPORT_HEADERS.map(h => `<span class="import-schema-chip">${esc(h)}</span>`).join('')}
          ${RECRUIT_QUESTION_IMPORT_HEADERS.slice(1).map(h => `<span class="import-schema-chip">${esc(h)}</span>`).join('')}
          <span class="import-schema-chip">+ Sheet Ref_Kota_Kecamatan</span>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-secondary btn-xs" id="dl-recruit-xlsx">Download Template XLSX (+ Ref Kota-Kecamatan) ↓</button>
          <button type="button" class="btn btn-secondary btn-xs" id="dl-recruit-export-xlsx">Export Config Aktif XLSX ↓</button>
        </div>
        <label class="confirm-box" style="margin:0">
          <input type="checkbox" id="import-recruit-replace">
          <span>Ganti seluruh daftar lowongan /apply (non-centang = gabung &amp; perbarui berdasarkan Position)</span>
        </label>
        <div class="import-drop-row">
          <input id="import-recruit-file" class="input" type="file" accept=".xlsx,.xls,.csv">
          <button type="button" class="btn btn-primary" id="import-recruit-submit" disabled>Import Vacancies</button>
        </div>
        <div id="import-recruit-preview" class="upload-preview-box hidden"></div>
        <div id="import-recruit-warn" class="form-warning" role="status"></div>
        <div id="import-recruit-error" class="form-error" role="alert"></div>
      </div>
    </section>

    <section class="panel" id="card-import-driver-schedule">
      <div class="panel-head">
        <h3>Driver Manual Schedule Import</h3>
        <span class="status-pill green">Driver / XLSX / CSV</span>
      </div>
      <div class="import-card-body">
        <div class="import-schema-chips">
          ${DRIVER_SCHEDULE_IMPORT_HEADERS.map(h => `<span class="import-schema-chip">${esc(h)}</span>`).join('')}
          <span class="import-schema-chip">+ Sheet Ref_Daftar_Driver</span>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-secondary btn-xs" id="dl-ds-xlsx">Download XLSX Template (+ Ref Driver) ↓</button>
          <button type="button" class="btn btn-secondary btn-xs" id="dl-ds-csv">Download CSV Template ↓</button>
        </div>
        <label class="confirm-box" style="margin:0">
          <input type="checkbox" id="import-ds-replace">
          <span>Timpa jadwal lama pada tanggal yang sama di file ini</span>
        </label>
        <div class="import-drop-row">
          <input id="import-ds-file" class="input" type="file" accept=".xlsx,.xls,.csv">
          <button type="button" class="btn btn-primary" id="import-ds-submit" disabled>Import Jadwal Driver</button>
        </div>
        <div id="import-ds-preview" class="upload-preview-box hidden"></div>
        <div id="import-ds-result" class="upload-preview-box hidden"></div>
        <div id="import-ds-warn" class="form-warning" role="status"></div>
        <div id="import-ds-error" class="form-error" role="alert"></div>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h3>Candidate List Import</h3>
        <span class="status-pill blue">XLSX / CSV</span>
      </div>
      <div class="import-card-body">
        <details class="schema-details">
          <summary>Lihat seluruh ${CANDIDATE_IMPORT_HEADERS.length} kolom Candidate List</summary>
          <div class="import-schema-chips">
            ${CANDIDATE_IMPORT_HEADERS.map(h => `<span class="import-schema-chip">${esc(h)}</span>`).join('')}
          </div>
        </details>
        <div class="row-actions">
          <button type="button" class="btn btn-secondary btn-xs" id="dl-cand-xlsx">Download XLSX Template ↓</button>
          <button type="button" class="btn btn-secondary btn-xs" id="dl-cand-csv">Download CSV Template ↓</button>
        </div>
        <div class="import-drop-row">
          <input id="import-cand-file" class="input" type="file" accept=".xlsx,.xls,.csv">
          <button type="button" class="btn btn-primary" id="import-cand-submit" disabled>Import Candidates</button>
        </div>
        <div id="import-cand-preview" class="upload-preview-box hidden"></div>
        <div id="import-cand-warn" class="form-warning" role="status"></div>
        <div id="import-cand-error" class="form-error" role="alert"></div>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h3>Lead Register Import</h3>
        <span class="status-pill blue">XLSX / CSV</span>
      </div>
      <div class="import-card-body">
        <div class="import-schema-chips">
          ${LEAD_IMPORT_HEADERS.map(h => `<span class="import-schema-chip">${esc(h)}</span>`).join('')}
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-secondary btn-xs" id="dl-lead-xlsx">Download XLSX Template ↓</button>
          <button type="button" class="btn btn-secondary btn-xs" id="dl-lead-csv">Download CSV Template ↓</button>
        </div>
        <div class="import-drop-row">
          <input id="import-lead-file" class="input" type="file" accept=".xlsx,.xls,.csv">
          <button type="button" class="btn btn-primary" id="import-lead-submit" disabled>Import Leads</button>
        </div>
        <div id="import-lead-preview" class="upload-preview-box hidden"></div>
        <div id="import-lead-warn" class="form-warning" role="status"></div>
        <div id="import-lead-error" class="form-error" role="alert"></div>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h3>DISC Assessment Import</h3>
        <span class="status-pill blue">XLSX / CSV</span>
      </div>
      <div class="import-card-body">
        <div class="import-schema-chips">
          ${DISC_IMPORT_HEADERS.slice(0, 8).map(h => `<span class="import-schema-chip">${esc(h)}</span>`).join('')}
          <span class="import-schema-chip">… Q24_P / Q24_K (${DISC_IMPORT_HEADERS.length} cols)</span>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-secondary btn-xs" id="dl-disc-xlsx">Download XLSX Template ↓</button>
          <button type="button" class="btn btn-secondary btn-xs" id="dl-disc-csv">Download CSV Template ↓</button>
        </div>
        <div class="import-drop-row">
          <input id="import-disc-file" class="input" type="file" accept=".xlsx,.xls,.csv">
          <button type="button" class="btn btn-primary" id="import-disc-submit" disabled>Import DISC Results</button>
        </div>
        <div id="import-disc-preview" class="upload-preview-box hidden"></div>
        <div id="import-disc-warn" class="form-warning" role="status"></div>
        <div id="import-disc-error" class="form-error" role="alert"></div>
      </div>
    </section>

    <section class="panel" id="card-import-atk-master">
      <div class="panel-head">
        <h3>ATK Master Item &amp; Stock Awal Import</h3>
        <span class="status-pill green">ATK / XLSX / CSV</span>
      </div>
      <div class="import-card-body">
        <div class="import-schema-chips">
          ${STATIONERY_MASTER_IMPORT_HEADERS.map(h => `<span class="import-schema-chip">${esc(h)}</span>`).join('')}
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-secondary btn-xs" id="dl-atk-master-xlsx">Download XLSX Template ↓</button>
          <button type="button" class="btn btn-secondary btn-xs" id="dl-atk-master-csv">Download CSV Template ↓</button>
        </div>
        <label class="confirm-box" style="margin:0">
          <input type="checkbox" id="import-atk-master-replace">
          <span>Reset &amp; ganti seluruh Master ATK dan riwayat stok lama (mulai bersih dari file ini)</span>
        </label>
        <div class="import-drop-row">
          <input id="import-atk-master-file" class="input" type="file" accept=".xlsx,.xls,.csv">
          <button type="button" class="btn btn-primary" id="import-atk-master-submit" disabled>Import Master ATK</button>
        </div>
        <div id="import-atk-master-preview" class="upload-preview-box hidden"></div>
        <div id="import-atk-master-result" class="upload-preview-box hidden"></div>
        <div id="import-atk-master-warn" class="form-warning" role="status"></div>
        <div id="import-atk-master-error" class="form-error" role="alert"></div>
      </div>
    </section>

    <section class="panel" id="card-import-atk-movements">
      <div class="panel-head">
        <h3>ATK Stock Movement Import (Masuk / Keluar)</h3>
        <span class="status-pill green">ATK / XLSX / CSV</span>
      </div>
      <div class="import-card-body">
        <div class="import-schema-chips">
          ${STATIONERY_MOVEMENT_IMPORT_HEADERS.map(h => `<span class="import-schema-chip">${esc(h)}</span>`).join('')}
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-secondary btn-xs" id="dl-atk-mv-xlsx">Download Sample XLSX ↓</button>
          <button type="button" class="btn btn-secondary btn-xs" id="dl-atk-mv-csv">Download Sample CSV ↓</button>
        </div>
        <label class="confirm-box" style="margin:0">
          <input type="checkbox" id="import-atk-mv-replace">
          <span>Reset riwayat transaksi lama &amp; hitung ulang stok dari file ini</span>
        </label>
        <label class="confirm-box" style="margin:0">
          <input type="checkbox" id="import-atk-mv-autoseed" checked>
          <span>Auto sesuaikan Stock Awal jika histori Keluar melebihi saldo awal</span>
        </label>
        <div class="import-drop-row">
          <input id="import-atk-mv-file" class="input" type="file" accept=".xlsx,.xls,.csv">
          <button type="button" class="btn btn-primary" id="import-atk-mv-submit" disabled>Import Movement ATK</button>
        </div>
        <div id="import-atk-mv-preview" class="upload-preview-box hidden"></div>
        <div id="import-atk-mv-result" class="upload-preview-box hidden"></div>
        <div id="import-atk-mv-warn" class="form-warning" role="status"></div>
        <div id="import-atk-mv-error" class="form-error" role="alert"></div>
      </div>
    </section>
  </div>`;

  const xlsxOpts = { loadXlsxLib, say };

  $('#dl-cand-xlsx', content).addEventListener('click', () =>
    downloadSpreadsheetTemplateXlsx(CANDIDATE_IMPORT_HEADERS, CANDIDATE_IMPORT_SAMPLE_ROW, 'Candidate List', 'Template_Candidate_List.xlsx', xlsxOpts)
  );
  $('#dl-cand-csv', content).addEventListener('click', () =>
    downloadCsvFile(CANDIDATE_IMPORT_HEADERS, CANDIDATE_IMPORT_SAMPLE_ROW, 'Template_Candidate_List.csv')
  );
  $('#dl-lead-xlsx', content).addEventListener('click', () =>
    downloadSpreadsheetTemplateXlsx(LEAD_IMPORT_HEADERS, LEAD_IMPORT_SAMPLE_ROW, 'Lead Register', 'Template_Lead_Register.xlsx', xlsxOpts)
  );
  $('#dl-lead-csv', content).addEventListener('click', () =>
    downloadCsvFile(LEAD_IMPORT_HEADERS, LEAD_IMPORT_SAMPLE_ROW, 'Template_Lead_Register.csv')
  );
  $('#dl-disc-xlsx', content).addEventListener('click', () =>
    downloadSpreadsheetTemplateXlsx(DISC_IMPORT_HEADERS, DISC_IMPORT_SAMPLE_ROW, 'DISC Assessment', 'Template_DISC_Assessment.xlsx', xlsxOpts)
  );
  $('#dl-disc-csv', content).addEventListener('click', () =>
    downloadCsvFile(DISC_IMPORT_HEADERS, DISC_IMPORT_SAMPLE_ROW, 'Template_DISC_Assessment.csv')
  );

  let parsedCandidates = [];
  const candFile = $('#import-cand-file', content);
  const candSubmit = $('#import-cand-submit', content);
  const candPreview = $('#import-cand-preview', content);
  const candWarn = $('#import-cand-warn', content);
  const candError = $('#import-cand-error', content);

  candFile.addEventListener('change', async () => {
    parsedCandidates = [];
    candSubmit.disabled = true;
    candWarn.textContent = '';
    candError.textContent = '';
    candPreview.classList.add('hidden');
    const file = candFile.files?.[0];
    if (!file) return;
    try {
      const raw = await readSpreadsheetFileObjects(file, loadXlsxLib);
      const { rows, errors } = parseCandidateImportRows(raw);
      if (!rows.length) {
        candError.textContent = errors.length ? errors.slice(0, 3).join(' ') : 'Tidak ada baris kandidat yang valid.';
        return;
      }
      if (errors.length) {
        candWarn.textContent = `${errors.length} baris dilewati saat membaca file (${errors.slice(0, 2).join('; ')}).`;
      }
      parsedCandidates = rows;
      candSubmit.disabled = false;
      candPreview.classList.remove('hidden');
      candPreview.innerHTML = `<b>${rows.length} candidate row(s) ready</b><div style="margin-top:6px;max-height:140px;overflow:auto">${rows.slice(0, 8).map(r => `<div>• <b>${esc(r.full_name)}</b> (${esc(r.nik)}) — ${esc(r.position)}</div>`).join('')}${rows.length > 8 ? `<div>… and ${rows.length - 8} more</div>` : ''}</div>`;
    } catch (err) {
      candError.textContent = formatAppError(err, 'Gagal membaca file Candidate List.');
    }
  });

  candSubmit.addEventListener('click', async () => {
    if (!parsedCandidates.length) return;
    candSubmit.disabled = true;
    candSubmit.textContent = 'Importing…';
    candWarn.textContent = '';
    candError.textContent = '';
    try {
      const existingApplicants = ctx.getApplicants();
      const existingKeys = new Set(existingApplicants.map(a => `${String(a.nik || '').trim()}|${String(a.position || '').trim().toLowerCase()}`));
      const toInsert = parsedCandidates.filter(r => !existingKeys.has(`${r.nik}|${r.position.toLowerCase()}`));
      const skipped = parsedCandidates.length - toInsert.length;

      if (toInsert.length) {
        if (ctx.isDemoMode || !ctx.supabase) {
          const nowIso = new Date().toISOString();
          const newRows = toInsert.map((r, idx) => ({
            id: `app-imp-${Date.now()}-${idx}`,
            ...r,
            disc_submissions: [],
            created_at: r.created_at || nowIso
          }));
          ctx.setApplicants([...newRows, ...existingApplicants]);
          ctx.bumpDataRevision();
        } else {
          for (let i = 0; i < toInsert.length; i += 100) {
            const batch = toInsert.slice(i, i + 100);
            const { error } = await ctx.supabase.from('applicants').insert(batch);
            if (error) throw error;
          }
          await ctx.refreshWorkspaceSlices(['applicants'], { includeAnswers: true, includeFullForm: true });
        }
      }
      parsedCandidates = [];
      candFile.value = '';
      candPreview.classList.add('hidden');
      if (skipped) {
        candWarn.textContent = `${skipped} data duplikat (NIK & posisi sudah ada) dilewati.`;
      }
      void recordWorkspaceActivity(ctx, {
        module: 'import',
        action: 'import_candidates',
        status: 'success',
        target_type: 'applicants',
        summary: `Import ${toInsert.length} kandidat ke Candidate List (${skipped} duplikat dilewati)`,
        details: { inserted: toInsert.length, skipped }
      });
      say(`Imported ${toInsert.length} candidate(s)${skipped ? ` (${skipped} duplicate skipped)` : ''}.`);
    } catch (err) {
      const msg = formatAppError(err, 'Gagal mengimport data kandidat.');
      void recordWorkspaceActivity(ctx, { module: 'import', action: 'import_candidates', status: 'failed', target_type: 'applicants', summary: 'Gagal import Candidate List', error_message: msg });
      candError.textContent = msg;
    } finally {
      candSubmit.disabled = true;
      candSubmit.textContent = 'Import Candidates';
    }
  });

  let parsedLeads = [];
  const leadFile = $('#import-lead-file', content);
  const leadSubmit = $('#import-lead-submit', content);
  const leadPreview = $('#import-lead-preview', content);
  const leadWarn = $('#import-lead-warn', content);
  const leadError = $('#import-lead-error', content);

  leadFile.addEventListener('change', async () => {
    parsedLeads = [];
    leadSubmit.disabled = true;
    leadWarn.textContent = '';
    leadError.textContent = '';
    leadPreview.classList.add('hidden');
    const file = leadFile.files?.[0];
    if (!file) return;
    try {
      const raw = await readSpreadsheetFileObjects(file, loadXlsxLib);
      const { rows, errors } = parseLeadImportRows(raw);
      if (!rows.length) {
        leadError.textContent = errors.length ? errors.slice(0, 3).join(' ') : 'Tidak ada baris Lead Register yang valid.';
        return;
      }
      if (errors.length) {
        leadWarn.textContent = `${errors.length} baris dilewati saat membaca file (${errors.slice(0, 2).join('; ')}).`;
      }
      parsedLeads = rows;
      leadSubmit.disabled = false;
      leadPreview.classList.remove('hidden');
      leadPreview.innerHTML = `<b>${rows.length} lead row(s) ready</b><div style="margin-top:6px;max-height:140px;overflow:auto">${rows.slice(0, 8).map(r => `<div>• <b>${esc(r.full_name)}</b> — ${esc(r.position)} (${esc(r.source)})</div>`).join('')}${rows.length > 8 ? `<div>… and ${rows.length - 8} more</div>` : ''}</div>`;
    } catch (err) {
      leadError.textContent = formatAppError(err, 'Gagal membaca file Lead Register.');
    }
  });

  leadSubmit.addEventListener('click', async () => {
    if (!parsedLeads.length) return;
    leadSubmit.disabled = true;
    leadSubmit.textContent = 'Importing…';
    leadWarn.textContent = '';
    leadError.textContent = '';
    try {
      if (ctx.isDemoMode || !ctx.supabase) {
        const nowIso = new Date().toISOString();
        const newRows = parsedLeads.map((r, idx) => ({
          id: `lead-imp-${Date.now()}-${idx}`,
          ...r,
          created_at: nowIso
        }));
        ctx.setStage1Leads([...newRows, ...ctx.getStage1Leads()]);
        ctx.bumpDataRevision();
      } else {
        for (let i = 0; i < parsedLeads.length; i += 100) {
          const batch = parsedLeads.slice(i, i + 100);
          const { error } = await ctx.supabase.from('candidate_stage1_applications').insert(batch);
          if (error) throw error;
        }
        await ctx.refreshWorkspaceSlices(['stage1']);
      }
      const importedCount = parsedLeads.length;
      parsedLeads = [];
      leadFile.value = '';
      leadPreview.classList.add('hidden');
      void recordWorkspaceActivity(ctx, {
        module: 'import',
        action: 'import_leads',
        status: 'success',
        target_type: 'candidate_stage1_applications',
        summary: `Import ${importedCount} data Lead Register`,
        details: { inserted: importedCount }
      });
      say(`Imported ${importedCount} lead record(s) into Lead Register.`);
    } catch (err) {
      const msg = formatAppError(err, 'Gagal mengimport Lead Register.');
      void recordWorkspaceActivity(ctx, { module: 'import', action: 'import_leads', status: 'failed', target_type: 'candidate_stage1_applications', summary: 'Gagal import Lead Register', error_message: msg });
      leadError.textContent = msg;
    } finally {
      leadSubmit.disabled = true;
      leadSubmit.textContent = 'Import Leads';
    }
  });

  let parsedDiscRows = [];
  const discFile = $('#import-disc-file', content);
  const discSubmit = $('#import-disc-submit', content);
  const discPreview = $('#import-disc-preview', content);
  const discWarn = $('#import-disc-warn', content);
  const discError = $('#import-disc-error', content);

  discFile.addEventListener('change', async () => {
    parsedDiscRows = [];
    discSubmit.disabled = true;
    discWarn.textContent = '';
    discError.textContent = '';
    discPreview.classList.add('hidden');
    const file = discFile.files?.[0];
    if (!file) return;
    try {
      const raw = await readSpreadsheetFileObjects(file, loadXlsxLib);
      const { rows, errors } = parseDiscImportRows(raw);
      if (!rows.length) {
        discError.textContent = errors.length ? errors.slice(0, 3).join(' ') : 'Tidak ada baris DISC assessment yang valid.';
        return;
      }
      if (errors.length) {
        discWarn.textContent = `${errors.length} baris dilewati saat membaca file (${errors.slice(0, 2).join('; ')}).`;
      }
      parsedDiscRows = rows;
      discSubmit.disabled = false;
      discPreview.classList.remove('hidden');
      const currentApplicants = ctx.getApplicants();
      discPreview.innerHTML = `<b>${rows.length} DISC row(s) ready</b><div style="margin-top:6px;max-height:140px;overflow:auto">${rows.slice(0, 8).map(r => {
        const matched = currentApplicants.find(a => String(a.nik || '').replace(/\D/g, '') === r.nik);
        return `<div>• <b>${esc(matched?.full_name || r.full_name || r.nik)}</b> (${esc(r.nik)}) — Dominant ${esc(r.result?.hurufDominan || '-')} ${matched ? '<span class="status-pill green">Matched</span>' : '<span class="status-pill gold">NIK not found</span>'}</div>`;
      }).join('')}${rows.length > 8 ? `<div>… and ${rows.length - 8} more</div>` : ''}</div>`;
    } catch (err) {
      discError.textContent = formatAppError(err, 'Gagal membaca file DISC assessment.');
    }
  });

  discSubmit.addEventListener('click', async () => {
    if (!parsedDiscRows.length) return;
    discSubmit.disabled = true;
    discSubmit.textContent = 'Importing…';
    discWarn.textContent = '';
    discError.textContent = '';
    try {
      const currentApplicants = ctx.getApplicants();
      const appByNik = new Map();
      currentApplicants.forEach(a => {
        const digits = String(a.nik || '').replace(/\D/g, '');
        if (digits && !appByNik.has(digits)) appByNik.set(digits, a);
      });

      const unmatched = [];
      const matchedPairs = [];
      const nowIso = new Date().toISOString();

      parsedDiscRows.forEach(row => {
        const matchedApp = appByNik.get(row.nik);
        if (!matchedApp) {
          unmatched.push(row.nik);
          return;
        }
        matchedPairs.push({ row, app: matchedApp });
      });

      if (!matchedPairs.length) {
        throw new Error('Tidak ada NIK yang cocok dengan kandidat di Candidate List.');
      }

      if (ctx.isDemoMode || !ctx.supabase) {
        const pairByAppId = new Map(matchedPairs.map(p => [p.app.id, p.row]));
        ctx.setApplicants(currentApplicants.map(a => {
          const imported = pairByAppId.get(a.id);
          if (!imported) return a;
          return {
            ...a,
            stage: a.stage === 'application_submitted' ? 'disc_completed' : a.stage,
            disc_submissions: [{
              id: `disc-imp-${Date.now()}`,
              applicant_id: a.id,
              answers: imported.answers,
              completed_at: imported.completed_at || nowIso
            }]
          };
        }));
        ctx.bumpDataRevision();
      } else {
        const upsertRows = matchedPairs.map(({ row, app }) => ({
          applicant_id: app.id,
          answers: row.answers,
          completed_at: row.completed_at || nowIso
        }));
        for (let i = 0; i < upsertRows.length; i += 100) {
          const batch = upsertRows.slice(i, i + 100);
          const { error } = await ctx.supabase.from('disc_submissions').upsert(batch, { onConflict: 'applicant_id' });
          if (error) throw error;
        }
        const promoteIds = matchedPairs
          .map(p => p.app)
          .filter(a => a.stage === 'application_submitted')
          .map(a => a.id);
        if (promoteIds.length) {
          await ctx.supabase.from('applicants')
            .update({ stage: 'disc_completed', updated_at: nowIso })
            .in('id', promoteIds);
        }
        await ctx.refreshWorkspaceSlices(['applicants'], { includeAnswers: true, includeFullForm: true });
      }

      const importedCount = matchedPairs.length;
      parsedDiscRows = [];
      discFile.value = '';
      discPreview.classList.add('hidden');
      if (unmatched.length) {
        discWarn.textContent = `${unmatched.length} NIK belum terdaftar di Candidate List dilewati: ${unmatched.slice(0, 4).join(', ')}${unmatched.length > 4 ? '…' : ''}`;
      }
      void recordWorkspaceActivity(ctx, {
        module: 'import',
        action: 'import_disc',
        status: 'success',
        target_type: 'disc_submissions',
        summary: `Import ${importedCount} hasil DISC assessment${unmatched.length ? ` (${unmatched.length} tidak cocok)` : ''}`,
        details: { imported: importedCount, unmatched: unmatched.length }
      });
      say(`Imported ${importedCount} DISC assessment(s)${unmatched.length ? ` (${unmatched.length} unmatched NIK skipped)` : ''}.`);
    } catch (err) {
      const msg = formatAppError(err, 'Gagal mengimport hasil DISC assessment.');
      void recordWorkspaceActivity(ctx, { module: 'import', action: 'import_disc', status: 'failed', target_type: 'disc_submissions', summary: 'Gagal import DISC assessment', error_message: msg });
      discError.textContent = msg;
    } finally {
      discSubmit.disabled = true;
      discSubmit.textContent = 'Import DISC Results';
    }
  });

  // ---- Card 4: ATK Master Item & Stock Awal Import ----
  const resolvedOpsCtx = opsCtx || ctx.buildOpsCtx();

  $('#dl-atk-master-xlsx', content).addEventListener('click', () =>
    downloadSpreadsheetTemplateXlsx(STATIONERY_MASTER_IMPORT_HEADERS, STATIONERY_MASTER_SAMPLE_ROW, 'Master ATK', 'Template_ATK_Master_Item.xlsx', xlsxOpts)
  );
  $('#dl-atk-master-csv', content).addEventListener('click', () =>
    downloadCsvFile(STATIONERY_MASTER_IMPORT_HEADERS, STATIONERY_MASTER_SAMPLE_ROW, 'Template_ATK_Master_Item.csv')
  );

  let rawAtkMasterRows = [];
  const atkMasterFile = $('#import-atk-master-file', content);
  const atkMasterSubmit = $('#import-atk-master-submit', content);
  const atkMasterPreview = $('#import-atk-master-preview', content);
  const atkMasterResult = $('#import-atk-master-result', content);
  const atkMasterWarn = $('#import-atk-master-warn', content);
  const atkMasterError = $('#import-atk-master-error', content);
  const atkMasterReplace = $('#import-atk-master-replace', content);

  atkMasterFile.addEventListener('change', async () => {
    rawAtkMasterRows = [];
    atkMasterSubmit.disabled = true;
    atkMasterWarn.textContent = '';
    atkMasterError.textContent = '';
    atkMasterPreview.classList.add('hidden');
    atkMasterResult.classList.add('hidden');
    const file = atkMasterFile.files?.[0];
    if (!file) return;
    try {
      const raw = await readSpreadsheetFileObjects(file, loadXlsxLib);
      const { rows, errors } = parseStationeryMasterImportRows(raw);
      if (!rows.length) {
        atkMasterError.textContent = errors.length ? errors.slice(0, 3).join(' ') : 'Tidak ada baris Master Item ATK yang valid.';
        return;
      }
      if (errors.length) {
        atkMasterWarn.textContent = `${errors.length} baris dilewati saat membaca file (${errors.slice(0, 2).join('; ')}).`;
      }
      rawAtkMasterRows = raw;
      atkMasterSubmit.disabled = false;
      atkMasterPreview.classList.remove('hidden');
      atkMasterPreview.innerHTML = `<b>${rows.length} master item ATK siap diimport</b><div style="margin-top:6px;max-height:140px;overflow:auto">${rows.slice(0, 8).map(r => `<div>• <code>${esc(r.raw_code || 'AUTO')}</code> <b>${esc(r.item_name)}</b> — Saldo Awal: ${r.opening_stock} ${esc(r.unit)} · 1 ${esc(r.purchase_unit)} = ${r.conversion_qty || 1} ${esc(r.unit)} · Kapasitas: ${r.warehouse_capacity > 0 ? `${r.warehouse_capacity} ${esc(r.unit)}` : 'Tak Terbatas'}</div>`).join('')}${rows.length > 8 ? `<div>… dan ${rows.length - 8} item lainnya</div>` : ''}</div>`;
    } catch (err) {
      atkMasterError.textContent = formatAppError(err, 'Gagal membaca file Master ATK.');
    }
  });

  atkMasterSubmit.addEventListener('click', async () => {
    if (!rawAtkMasterRows.length) return;
    atkMasterSubmit.disabled = true;
    atkMasterSubmit.textContent = 'Importing…';
    atkMasterWarn.textContent = '';
    atkMasterError.textContent = '';
    atkMasterResult.classList.add('hidden');
    try {
      const mod = await ctx.loadOpsViewsModule();
      const res = await mod.importStationeryMasterAction(resolvedOpsCtx, {
        rawRows: rawAtkMasterRows,
        replaceExisting: Boolean(atkMasterReplace?.checked)
      });
      rawAtkMasterRows = [];
      atkMasterFile.value = '';
      atkMasterPreview.classList.add('hidden');
      atkMasterResult.classList.remove('hidden');
      atkMasterResult.innerHTML = `
        <b>Berhasil import ${res.parsedCount} Master Item ATK</b> (${res.insertedCount} baru, ${res.updatedCount} diperbarui).
        <div class="row-actions" style="margin-top:8px">
          <button type="button" class="btn btn-secondary btn-xs" data-jump-view="stationeryMaterials">Buka Material Management →</button>
          <button type="button" class="btn btn-secondary btn-xs" data-jump-view="stationeryStock">Buka Report ATK →</button>
        </div>`;
      atkMasterResult.querySelectorAll('[data-jump-view]').forEach(b => b.addEventListener('click', () => ctx.loadView(b.dataset.jumpView)));
      if (res.errors?.length) {
        atkMasterWarn.textContent = `${res.errors.length} baris dilewati (${res.errors.slice(0, 2).join('; ')}).`;
      }
      void recordWorkspaceActivity(ctx, {
        module: 'import',
        action: 'import_atk_master',
        status: 'success',
        target_type: 'stationery_items',
        summary: `Import ${res.parsedCount} Master Item ATK (${res.insertedCount} baru, ${res.updatedCount} diperbarui)`
      });
      say(`Master Item ATK berhasil diimport (${res.insertedCount} baru, ${res.updatedCount} diperbarui).`);
    } catch (err) {
      const msg = formatAppError(err, 'Gagal mengimport Master ATK.');
      void recordWorkspaceActivity(ctx, { module: 'import', action: 'import_atk_master', status: 'failed', target_type: 'stationery_items', summary: 'Gagal import Master ATK', error_message: msg });
      atkMasterError.textContent = msg;
      atkMasterSubmit.disabled = false;
    } finally {
      if (!rawAtkMasterRows.length) atkMasterSubmit.disabled = true;
      atkMasterSubmit.textContent = 'Import Master ATK';
    }
  });

  // ---- Card 5: ATK Stock Movement Import (Barang Masuk / Keluar) ----
  $('#dl-atk-mv-xlsx', content).addEventListener('click', () =>
    downloadSpreadsheetTemplateXlsx(STATIONERY_MOVEMENT_IMPORT_HEADERS, STATIONERY_MOVEMENT_SAMPLE_ROWS, 'Stock Movement', 'Template_ATK_Stock_Movement.xlsx', xlsxOpts)
  );
  $('#dl-atk-mv-csv', content).addEventListener('click', () =>
    downloadCsvFile(STATIONERY_MOVEMENT_IMPORT_HEADERS, STATIONERY_MOVEMENT_SAMPLE_ROWS, 'Template_ATK_Stock_Movement.csv')
  );

  let rawAtkMvRows = [];
  const atkMvFile = $('#import-atk-mv-file', content);
  const atkMvSubmit = $('#import-atk-mv-submit', content);
  const atkMvPreview = $('#import-atk-mv-preview', content);
  const atkMvResult = $('#import-atk-mv-result', content);
  const atkMvWarn = $('#import-atk-mv-warn', content);
  const atkMvError = $('#import-atk-mv-error', content);
  const atkMvReplace = $('#import-atk-mv-replace', content);
  const atkMvAutoseed = $('#import-atk-mv-autoseed', content);

  atkMvFile.addEventListener('change', async () => {
    rawAtkMvRows = [];
    atkMvSubmit.disabled = true;
    atkMvWarn.textContent = '';
    atkMvError.textContent = '';
    atkMvPreview.classList.add('hidden');
    atkMvResult.classList.add('hidden');
    const file = atkMvFile.files?.[0];
    if (!file) return;
    try {
      const raw = await readSpreadsheetFileObjects(file, loadXlsxLib);
      const { rows, errors } = parseStationeryMovementImportRows(raw);
      if (!rows.length) {
        atkMvError.textContent = errors.length ? errors.slice(0, 3).join(' ') : 'Tidak ada baris transaksi Stock Movement yang valid.';
        return;
      }
      if (errors.length) {
        atkMvWarn.textContent = `${errors.length} baris dilewati saat membaca file (${errors.slice(0, 2).join('; ')}).`;
      }
      rawAtkMvRows = raw;
      atkMvSubmit.disabled = false;
      const inRows = rows.filter(r => r.tx_type === 'IN');
      const outRows = rows.filter(r => r.tx_type === 'OUT');
      const totalInQty = inRows.reduce((s, r) => s + r.qty, 0);
      const totalOutQty = outRows.reduce((s, r) => s + r.qty, 0);
      const uniqueItems = new Set(rows.map(r => r.item_name));
      const minDate = formatDmyDash(rows[0]?.tx_date, '-');
      const maxDate = formatDmyDash(rows[rows.length - 1]?.tx_date, '-');

      atkMvPreview.classList.remove('hidden');
      atkMvPreview.innerHTML = `
        <b>${rows.length} transaksi siap diimport</b> (${uniqueItems.size} jenis item · ${esc(minDate)} s/d ${esc(maxDate)})
        <div style="margin-top:4px;font-size:12px">Masuk: <b>${inRows.length}</b> trx (${totalInQty} qty) · Keluar: <b>${outRows.length}</b> trx (${totalOutQty} qty)</div>
        <div style="margin-top:6px;max-height:140px;overflow:auto">${rows.slice(0, 8).map(r => `<div>• ${esc(formatDmyDash(r.tx_date))} · <b>${r.tx_type === 'IN' ? 'Masuk' : 'Keluar'}</b> · ${esc(r.department)} · <b>${esc(r.item_name)}</b> (${r.qty} ${esc(r.unit || '')})</div>`).join('')}${rows.length > 8 ? `<div>… dan ${rows.length - 8} transaksi lainnya</div>` : ''}</div>`;
    } catch (err) {
      atkMvError.textContent = formatAppError(err, 'Gagal membaca file Stock Movement ATK.');
    }
  });

  atkMvSubmit.addEventListener('click', async () => {
    if (!rawAtkMvRows.length) return;
    atkMvSubmit.disabled = true;
    atkMvSubmit.textContent = 'Importing…';
    atkMvWarn.textContent = '';
    atkMvError.textContent = '';
    atkMvResult.classList.add('hidden');
    try {
      const mod = await ctx.loadOpsViewsModule();
      const res = await mod.importStationeryMovementsAction(resolvedOpsCtx, {
        rawRows: rawAtkMvRows,
        replaceLedger: Boolean(atkMvReplace?.checked),
        autoSeedOpeningIfShort: Boolean(atkMvAutoseed?.checked ?? true)
      });
      rawAtkMvRows = [];
      atkMvFile.value = '';
      atkMvPreview.classList.add('hidden');
      atkMvResult.classList.remove('hidden');
      atkMvResult.innerHTML = `
        <b>Berhasil import ${res.importedEntries.length} transaksi ATK</b> (${res.createdItemsCount} item baru dibuat${res.autoSeededCount ? `, ${res.autoSeededCount} Stock Awal disesuaikan otomatis` : ''}).
        <div class="row-actions" style="margin-top:8px">
          <button type="button" class="btn btn-secondary btn-xs" data-jump-view="stationeryStock">Buka Report ATK →</button>
          <button type="button" class="btn btn-secondary btn-xs" data-jump-view="stationeryReports">Buka Purchase Plan Suggestion →</button>
          <button type="button" class="btn btn-secondary btn-xs" data-jump-view="stationeryInput">Stock Movement Input →</button>
        </div>`;
      atkMvResult.querySelectorAll('[data-jump-view]').forEach(b => b.addEventListener('click', () => ctx.loadView(b.dataset.jumpView)));
      if (res.errors?.length) {
        atkMvWarn.textContent = `${res.errors.length} baris dilewati (${res.errors.slice(0, 2).join('; ')}).`;
      }
      void recordWorkspaceActivity(ctx, {
        module: 'import',
        action: 'import_atk_movements',
        status: 'success',
        target_type: 'stationery_movements',
        summary: `Import ${res.importedEntries.length} transaksi Stock Movement ATK`
      });
      say(`Berhasil import ${res.importedEntries.length} transaksi ATK.`);
    } catch (err) {
      const msg = formatAppError(err, 'Gagal mengimport transaksi Stock Movement ATK.');
      void recordWorkspaceActivity(ctx, { module: 'import', action: 'import_atk_movements', status: 'failed', target_type: 'stationery_movements', summary: 'Gagal import transaksi Stock Movement ATK', error_message: msg });
      atkMvError.textContent = msg;
      atkMvSubmit.disabled = false;
    } finally {
      if (!rawAtkMvRows.length) atkMvSubmit.disabled = true;
      atkMvSubmit.textContent = 'Import Movement ATK';
    }
  });

  // ---- Card 6: Recruitment /apply Vacancies, Scoring & Branching Import ----
  $('#dl-recruit-xlsx', content).addEventListener('click', async () => {
    await ctx.loadRecruitmentConfig();
    const sheets = buildRecruitmentExportSheets(ctx.getRecruitVacancies(), DISTRICTS_BY_CITY);
    await downloadMultiSheetXlsx([
      { name: 'Vacancies', headers: RECRUIT_VACANCY_IMPORT_HEADERS, rows: sheets.vacancyRows },
      { name: 'Questions', headers: RECRUIT_QUESTION_IMPORT_HEADERS, rows: sheets.questionRows },
      { name: 'Ref_Kota_Kecamatan', headers: RECRUIT_CITY_REF_HEADERS, rows: sheets.districtRefRows }
    ], 'Template_Apply_Vacancies_Scoring.xlsx', xlsxOpts);
  });

  $('#dl-recruit-export-xlsx', content).addEventListener('click', async () => {
    await ctx.loadRecruitmentConfig();
    const sheets = buildRecruitmentExportSheets(ctx.getRecruitVacancies(), DISTRICTS_BY_CITY);
    await downloadMultiSheetXlsx([
      { name: 'Vacancies', headers: RECRUIT_VACANCY_IMPORT_HEADERS, rows: sheets.vacancyRows },
      { name: 'Questions', headers: RECRUIT_QUESTION_IMPORT_HEADERS, rows: sheets.questionRows },
      { name: 'Ref_Kota_Kecamatan', headers: RECRUIT_CITY_REF_HEADERS, rows: sheets.districtRefRows }
    ], `Apply_Vacancies_Config_${new Date().toISOString().slice(0, 10)}.xlsx`, xlsxOpts);
  });

  let parsedRecruitVacancies = [];
  const recFile = $('#import-recruit-file', content);
  const recSubmit = $('#import-recruit-submit', content);
  const recPreview = $('#import-recruit-preview', content);
  const recWarn = $('#import-recruit-warn', content);
  const recError = $('#import-recruit-error', content);
  const recReplace = $('#import-recruit-replace', content);

  recFile.addEventListener('change', async () => {
    parsedRecruitVacancies = [];
    recSubmit.disabled = true;
    recWarn.textContent = '';
    recError.textContent = '';
    recPreview.classList.add('hidden');
    const file = recFile.files?.[0];
    if (!file) return;
    try {
      await ctx.loadRecruitmentConfig();
      const { sheetsByName, firstSheetRows } = await readSpreadsheetWorkbookSheets(file, loadXlsxLib);
      const sheetNames = Object.keys(sheetsByName);
      const vacKey = sheetNames.find(n => /^vacanc/i.test(n)) || sheetNames[0];
      const qKey = sheetNames.find(n => /^question|^pertanyaan/i.test(n));
      const { vacancies, errors, warnings } = parseRecruitmentImportRows(
        sheetsByName[vacKey] || firstSheetRows,
        qKey ? sheetsByName[qKey] : [],
        ctx.getRecruitVacancies()
      );
      if (!vacancies.length) {
        recError.textContent = errors.length ? errors.slice(0, 3).join(' ') : 'Tidak ada lowongan yang valid dalam file.';
        return;
      }
      const notes = [...(errors || []), ...(warnings || [])];
      if (notes.length) {
        recWarn.textContent = `${notes.length} catatan: ${notes.slice(0, 2).join('; ')}`;
      }
      parsedRecruitVacancies = vacancies;
      recSubmit.disabled = false;
      recPreview.classList.remove('hidden');
      recPreview.innerHTML = `<b>${vacancies.length} posisi /apply siap diimport</b><div style="margin-top:6px;max-height:140px;overflow:auto">${vacancies.map(v => `<div>• <b>${esc(v.name)}</b> — ${v.primaryDistricts.length} lokasi utama · ${v.questions.length} pertanyaan (Max ${calculateVacancyMaxScore(v)} pts)</div>`).join('')}</div>`;
    } catch (err) {
      recError.textContent = formatAppError(err, 'Gagal membaca file konfigurasi /apply.');
    }
  });

  recSubmit.addEventListener('click', async () => {
    if (!parsedRecruitVacancies.length) return;
    recSubmit.disabled = true;
    recSubmit.textContent = 'Importing…';
    recWarn.textContent = '';
    recError.textContent = '';
    try {
      await ctx.loadRecruitmentConfig();
      const replaceAll = Boolean(recReplace?.checked);
      const existingVacancies = ctx.getRecruitVacancies();
      let nextList;
      if (replaceAll) {
        nextList = parsedRecruitVacancies;
      } else {
        const byName = new Map(existingVacancies.map(v => [v.name.toLowerCase(), v]));
        parsedRecruitVacancies.forEach(v => byName.set(v.name.toLowerCase(), v));
        nextList = [...byName.values()];
      }
      await ctx.persistRecruitVacancies(nextList);
      const count = parsedRecruitVacancies.length;
      parsedRecruitVacancies = [];
      recFile.value = '';
      recPreview.classList.add('hidden');
      void recordWorkspaceActivity(ctx, {
        module: 'import',
        action: 'import_recruitment_vacancies',
        status: 'success',
        target_type: 'portal_settings',
        summary: `Import ${count} konfigurasi lowongan /apply`,
        details: { count, replaceAll }
      });
      say(`Berhasil import ${count} posisi /apply ke Recruitment Settings.`);
    } catch (err) {
      const msg = formatAppError(err, 'Gagal mengimport konfigurasi /apply.');
      void recordWorkspaceActivity(ctx, { module: 'import', action: 'import_recruitment_vacancies', status: 'failed', target_type: 'portal_settings', summary: 'Gagal import lowongan /apply', error_message: msg });
      recError.textContent = msg;
      recSubmit.disabled = false;
    } finally {
      if (!parsedRecruitVacancies.length) recSubmit.disabled = true;
      recSubmit.textContent = 'Import Vacancies';
    }
  });

  // ---- Card 7: Driver Manual Schedule Import ----
  $('#dl-ds-xlsx', content).addEventListener('click', async () => {
    const mod = await ctx.loadOpsViewsModule();
    await mod.exportDriverScheduleTemplateXlsx(resolvedOpsCtx);
    say('Downloaded Template_Jadwal_Driver.xlsx.');
  });
  $('#dl-ds-csv', content).addEventListener('click', () =>
    downloadCsvFile(DRIVER_SCHEDULE_IMPORT_HEADERS, DRIVER_SCHEDULE_IMPORT_SAMPLE_ROWS, 'Template_Jadwal_Driver.csv')
  );

  let rawDsRows = [];
  const dsFile = $('#import-ds-file', content);
  const dsSubmit = $('#import-ds-submit', content);
  const dsPreview = $('#import-ds-preview', content);
  const dsResult = $('#import-ds-result', content);
  const dsWarn = $('#import-ds-warn', content);
  const dsError = $('#import-ds-error', content);
  const dsReplace = $('#import-ds-replace', content);

  dsFile.addEventListener('change', async () => {
    rawDsRows = [];
    dsSubmit.disabled = true;
    dsWarn.textContent = '';
    dsError.textContent = '';
    dsPreview.classList.add('hidden');
    dsResult.classList.add('hidden');
    const file = dsFile.files?.[0];
    if (!file) return;
    try {
      const mod = await ctx.loadOpsViewsModule();
      const opsSettings = mod.getCachedOpsSettings ? mod.getCachedOpsSettings(resolvedOpsCtx) : {};
      const { sheetsByName, firstSheetRows } = await readSpreadsheetWorkbookSheets(file, loadXlsxLib);
      const sheetNames = Object.keys(sheetsByName);
      const dsKey = sheetNames.find(n => /^jadwal|^driver_sched|^schedule/i.test(n)) || sheetNames[0];
      const raw = sheetsByName[dsKey] || firstSheetRows;
      const { rows: schedules, errors, warnings, conflicts } = parseDriverScheduleImportRows(raw, ctx.getEmployees(), opsSettings);
      if (!schedules.length) {
        dsError.textContent = errors.length ? errors.slice(0, 3).join(' ') : 'Tidak ada jadwal driver yang valid.';
        return;
      }
      if (conflicts?.length) {
        dsError.textContent = conflicts[0]?.message || 'Terdapat bentrok jam pada file jadwal driver.';
        return;
      }
      const notes = [...errors, ...warnings];
      if (notes.length) {
        dsWarn.textContent = `${notes.length} catatan: ${notes.slice(0, 2).join('; ')}`;
      }
      rawDsRows = raw;
      dsSubmit.disabled = false;
      dsPreview.classList.remove('hidden');
      dsPreview.innerHTML = `<b>${schedules.length} jadwal driver siap diimport</b><div style="margin-top:6px;max-height:140px;overflow:auto">${schedules.slice(0, 8).map(s => `<div>• ${esc(formatDmyDash(s.work_date))} · <b>${esc(s.driver_name)}</b> (${esc(s.section)}) · ${(s.activities || []).length} kegiatan</div>`).join('')}${schedules.length > 8 ? `<div>… dan ${schedules.length - 8} jadwal lainnya</div>` : ''}</div>`;
    } catch (err) {
      dsError.textContent = formatAppError(err, 'Gagal membaca file jadwal driver.');
    }
  });

  dsSubmit.addEventListener('click', async () => {
    if (!rawDsRows.length) return;
    dsSubmit.disabled = true;
    dsSubmit.textContent = 'Importing…';
    dsWarn.textContent = '';
    dsError.textContent = '';
    dsResult.classList.add('hidden');
    try {
      const mod = await ctx.loadOpsViewsModule();
      const res = await mod.importDriverScheduleAction(resolvedOpsCtx, {
        rawRows: rawDsRows,
        replaceExisting: Boolean(dsReplace?.checked)
      });
      rawDsRows = [];
      dsFile.value = '';
      dsPreview.classList.add('hidden');
      dsResult.classList.remove('hidden');
      dsResult.innerHTML = `
        <b>Berhasil import ${res.importedCount} jadwal driver</b> (${res.activityCount || 0} kegiatan).
        <div class="row-actions" style="margin-top:8px">
          <button type="button" class="btn btn-secondary btn-xs" data-jump-view="attendanceDriverSchedule">Buka Manual Driver Schedules →</button>
          <button type="button" class="btn btn-secondary btn-xs" data-jump-view="attendanceDriverReports">Buka Driver Reports →</button>
        </div>`;
      dsResult.querySelectorAll('[data-jump-view]').forEach(b => b.addEventListener('click', () => ctx.loadView(b.dataset.jumpView)));
      if (res.errors?.length || res.warnings?.length) {
        dsWarn.textContent = [...(res.errors || []), ...(res.warnings || [])].slice(0, 2).join('; ');
      }
      say(`Berhasil import ${res.importedCount} jadwal driver.`);
    } catch (err) {
      const msg = formatAppError(err, 'Gagal mengimport jadwal driver.');
      void recordWorkspaceActivity(ctx, { module: 'import', action: 'import_driver_schedule', status: 'failed', target_type: 'driver_daily_schedules', summary: 'Gagal import jadwal driver', error_message: msg });
      dsError.textContent = msg;
      dsSubmit.disabled = false;
    } finally {
      if (!rawDsRows.length) dsSubmit.disabled = true;
      dsSubmit.textContent = 'Import Jadwal Driver';
    }
  });
}
