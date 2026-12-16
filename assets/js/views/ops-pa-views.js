// Staff >> Performance Appraisal View (HR Consolidation, Pixel-Exact Master Preview, Legal Print/PDF & Lossless XLSX Export)
import {
  PA_ASPECTS,
  PA_ABSENCE_FIELDS,
  PA_WARNING_TYPES,
  PA_DEFAULT_HRD_REVIEWER,
  calculateDisciplineScore,
  indexMonthlyRecapsByNik,
  aggregateOneYearAttendanceForEmployee,
  buildPaRecordSummary,
  clampAspectScore,
  suggestPaStepFromScore,
  toProperCaseName
} from '../pa-logic.js?v=20261124-hrga-workspace-22';
import {
  compactNik,
  normKey
} from '../attendance-logic.js?v=20261124-hrga-workspace-22';
import {
  isEmployeeActive,
  normalizeCompanyEntity
} from '../workspace-logic.js?v=20261124-hrga-workspace-22';
import {
  formatAppError
} from '../common.js?v=20261124-hrga-workspace-22';
import {
  loadOpsState,
  loadPaWorkspaceBundle,
  savePerformanceAppraisal,
  getAllKnownEmployees,
  getOpsDataRevision,
  showInlineBanner,
  esc,
  loadDriverReportsModule
} from './ops-core.js?v=20261124-hrga-workspace-22';

let _paXlsxClientModP = null;
const loadPaXlsxClientModule = () => (_paXlsxClientModP ??= import('../pa-xlsx-client.js?v=20261124-hrga-workspace-22'));

const PA_STATUS_META = {
  empty: { label: 'Belum Dinilai', cls: 'pa-st-empty' },
  draft: { label: 'Draf', cls: 'pa-st-draft' },
  submitted: { label: 'Dari Pimpinan', cls: 'pa-st-submitted' },
  finalized: { label: 'Final HR', cls: 'pa-st-final' }
};

function getPaStatusBadgeHtml(status = '') {
  const key = String(status || 'empty').trim().toLowerCase();
  const meta = PA_STATUS_META[key] || PA_STATUS_META.draft;
  return `<span class="pa-status-tag ${meta.cls}">${esc(meta.label)}</span>`;
}

function formatRangeHeader(rangeText = '') {
  const parts = String(rangeText || '').split('-').map(s => s.trim());
  if (parts.length === 2) {
    return `<span>${esc(parts[0])}</span><span>${esc(parts[1])}</span>`;
  }
  return `<span>${esc(rangeText)}</span><span></span>`;
}

export function buildMasterPaSheetHtml(record = {}) {
  const summary = buildPaRecordSummary(record);
  const year = Number(summary.appraisal_year || 2026);
  const att = summary.attendance_1yr || {};
  const warn = summary.warnings || {};
  const prevLabel = String(summary.prev_year_label || (year - 1)).trim();

  const scoreByKey = {
    aspect_1: summary.aspect_1,
    aspect_2: summary.aspect_2,
    aspect_3: summary.aspect_3,
    aspect_4: summary.aspect_4,
    aspect_5: summary.aspect_5,
    aspect_6: summary.aspect_6
  };

  const renderAspectRows = spec => {
    const groups = spec.excelGroups || [];
    const g0 = groups[0] || {};
    const g1 = groups[1] || {};
    const g2 = groups[2] || {};
    const scoreVal = scoreByKey[spec.key];
    const scoreDisplay = scoreVal !== null && scoreVal !== undefined && scoreVal !== '' ? String(scoreVal) : '';
    const scoreCellClass = spec.isDiscipline ? 'pa-m-score is-blue' : 'pa-m-score';

    return `
      <tr class="pa-m-asp-range">
        <th rowspan="2" class="pa-m-asp-title">${esc(spec.title)}</th>
        <th class="pa-m-range-cell">${formatRangeHeader(g0.rangeText)}</th>
        <th class="pa-m-range-cell">${formatRangeHeader(g1.rangeText)}</th>
        <th class="pa-m-range-cell">${formatRangeHeader(g2.rangeText)}</th>
        <td class="pa-m-score-spacer">&nbsp;</td>
      </tr>
      <tr class="pa-m-asp-pm">
        <th><span>-</span><span>+</span></th>
        <th><span>-</span><span>+</span></th>
        <th><span>-</span><span>+</span></th>
        <td class="pa-m-score-spacer">&nbsp;</td>
      </tr>
      <tr class="pa-m-asp-body">
        <td class="pa-m-asp-sub">${esc(spec.subtitle)}</td>
        <td class="pa-m-crit-desc">${esc(g0.desc || '').replace(/\n/g, '<br>')}</td>
        <td class="pa-m-crit-desc">${esc(g1.desc || '').replace(/\n/g, '<br>')}</td>
        <td class="pa-m-crit-desc">${esc(g2.desc || '').replace(/\n/g, '<br>')}</td>
        <td class="${scoreCellClass}">${esc(scoreDisplay)}</td>
      </tr>
    `;
  };

  const fmtWarnVal = v => {
    const n = Number(v || 0);
    return n > 0 ? String(n) : '-';
  };
  const fmtAttVal = v => {
    const n = Number(v || 0);
    return Number.isFinite(n) ? (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '')) : '0';
  };

  return `
    <div class="pa-master-sheet">
      <div class="pa-master-header-band">
        <div class="pa-master-year-box">${esc(String(year))}</div>
        <div class="pa-master-title-box">
          <div class="pa-master-title-top">FORMULIR</div>
          <div class="pa-master-title-main">EVALUASI KINERJA</div>
        </div>
      </div>

      <table class="pa-master-meta-table">
        <colgroup>
          <col style="width:12%">
          <col style="width:2%">
          <col style="width:66%">
          <col style="width:20%">
        </colgroup>
        <tbody>
          <tr>
            <td class="pa-m-meta-lbl">Nama</td>
            <td class="pa-m-meta-colon">:</td>
            <td class="pa-m-meta-val">${esc(summary.employee_name || '-')}</td>
            <td class="pa-m-meta-side"></td>
          </tr>
          <tr>
            <td class="pa-m-meta-lbl">NIK</td>
            <td class="pa-m-meta-colon">:</td>
            <td class="pa-m-meta-val">${esc(summary.employee_no || '-')}</td>
            <td class="pa-m-meta-side"></td>
          </tr>
          <tr>
            <td class="pa-m-meta-lbl">Departemen</td>
            <td class="pa-m-meta-colon">:</td>
            <td class="pa-m-meta-val">${esc(summary.department || '-')}</td>
            <td class="pa-m-meta-side"></td>
          </tr>
          <tr>
            <td class="pa-m-meta-lbl">Jabatan</td>
            <td class="pa-m-meta-colon">:</td>
            <td class="pa-m-meta-val">${esc(summary.position || '-')}</td>
            <td class="pa-m-meta-side"></td>
          </tr>
        </tbody>
      </table>

      <table class="pa-master-eval-table">
        <colgroup>
          <col style="width:21%">
          <col style="width:22.5%">
          <col style="width:22.5%">
          <col style="width:22.5%">
          <col style="width:11.5%">
        </colgroup>
        <thead>
          <tr>
            <th rowspan="2" class="pa-m-th-gray">Aspek Yang Dinilai</th>
            <th colspan="3" class="pa-m-th-gray">Kriteria Penilaian</th>
            <th rowspan="2" class="pa-m-th-gray">Nilai</th>
          </tr>
          <tr>
            <th class="pa-m-th-sub">Kurang</th>
            <th class="pa-m-th-sub">Cukup</th>
            <th class="pa-m-th-sub">Baik</th>
          </tr>
        </thead>
        <tbody>
          ${PA_ASPECTS.map(renderAspectRows).join('')}
        </tbody>
      </table>

      <div class="pa-master-footer-grid">
        <div class="pa-master-footer-left">
          <table class="pa-m-signers-table">
            <colgroup>
              <col style="width:53%">
              <col style="width:4%">
              <col style="width:43%">
            </colgroup>
            <tbody>
              <tr>
                <td>Penilai I (Atasan Langsung)</td>
                <td>:</td>
                <td class="pa-m-line-val">${esc(summary.penilai_1 || '')}</td>
              </tr>
              <tr>
                <td>Penilai II (Atasan satu tingkat diatas)</td>
                <td>:</td>
                <td class="pa-m-line-val">${esc(summary.penilai_2 || '')}</td>
              </tr>
              <tr>
                <td>Mengetahui HRD</td>
                <td>:</td>
                <td class="pa-m-line-val">${esc(summary.hrd_reviewer || '')}</td>
              </tr>
            </tbody>
          </table>

          <table class="pa-m-prev-table">
            <colgroup>
              <col style="width:56%">
              <col style="width:4%">
              <col style="width:20%">
              <col style="width:20%">
            </colgroup>
            <thead>
              <tr>
                <th colspan="2"></th>
                <th>NILAI</th>
                <th>(+) STEP</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td class="pa-m-prev-lbl">Hasil Penilaian Tahun Lalu (${esc(prevLabel || '………')})</td>
                <td>:</td>
                <td class="pa-m-prev-val">${esc(summary.prev_year_score || '')}</td>
                <td class="pa-m-prev-val">${esc(summary.prev_year_step || '')}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="pa-master-footer-mid">
          <table class="pa-m-warn-table">
            <thead>
              <tr>
                <th colspan="4" class="pa-m-warn-title">Jenis Teguran / Surat Peringatan (Dalam 1 tahun)</th>
              </tr>
              <tr>
                <th>TgrnTertulis</th>
                <th>SP 1</th>
                <th>SP 2</th>
                <th>SP 3</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>${esc(fmtWarnVal(warn.tgrn_tertulis))}</td>
                <td>${esc(fmtWarnVal(warn.sp1))}</td>
                <td>${esc(fmtWarnVal(warn.sp2))}</td>
                <td>${esc(fmtWarnVal(warn.sp3))}</td>
              </tr>
            </tbody>
          </table>

          <table class="pa-m-att-table">
            <thead>
              <tr>
                <th colspan="7" class="pa-m-att-title">Jumlah Hari Absen selama 1 tahun</th>
              </tr>
              <tr>
                <th>Terlambat</th>
                <th>Mangkir</th>
                <th>SDR</th>
                <th>P. Gaji</th>
                <th>P. Cuti</th>
                <th>Plg awal / Stgh hari</th>
                <th>Cuti</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>${esc(fmtAttVal(att.terlambat))}</td>
                <td>${esc(fmtAttVal(att.mangkir))}</td>
                <td>${esc(fmtAttVal(att.sdr))}</td>
                <td>${esc(fmtAttVal(att.p_gaji))}</td>
                <td>${esc(fmtAttVal(att.p_cuti))}</td>
                <td>${esc(fmtAttVal(att.pulang_awal))}</td>
                <td>${esc(fmtAttVal(att.cuti))}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="pa-master-footer-right">
          <table class="pa-m-total-table">
            <tbody>
              <tr>
                <th>Total Nilai</th>
              </tr>
              <tr>
                <td class="pa-m-total-val">${summary.total_score !== null && summary.total_score !== undefined ? esc(String(summary.total_score)) : ''}</td>
              </tr>
              <tr>
                <th>(+) Step</th>
              </tr>
              <tr>
                <td class="pa-m-step-val">${esc(summary.step_plus || '')}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

function buildPaStandalonePrintStyle() {
  return `
    <style>
      @page paLegal { size: legal landscape; margin: 6mm 7mm; }
      .pa-print-sheet {
        page: paLegal;
        width: 342mm;
        min-height: 202mm;
        max-width: calc(100vw - 32px);
        padding: 5mm 6mm;
        background: #ffffff;
        box-shadow: 0 18px 46px rgba(0, 0, 0, .38);
        color: #000000;
      }
      .pa-master-sheet {
        font-family: Calibri, Arial, Helvetica, sans-serif;
        color: #000000;
        background: #ffffff;
        border: 1.5px solid #000000;
        padding: 8px 10px;
      }
      .pa-master-header-band {
        display: grid;
        grid-template-columns: 110px 1fr;
        align-items: center;
        border-bottom: 1.5px solid #000000;
        padding-bottom: 6px;
        margin-bottom: 6px;
      }
      .pa-master-year-box {
        font-family: 'Bookman Old Style', Georgia, serif;
        font-size: 20px;
        font-weight: 700;
        text-align: center;
        border-right: 1px solid #000000;
        padding-right: 8px;
        font-variant-numeric: tabular-nums;
      }
      .pa-master-title-box {
        text-align: center;
      }
      .pa-master-title-top {
        font-family: 'Bookman Old Style', Georgia, serif;
        font-size: 13px;
        font-weight: 700;
        letter-spacing: 0.08em;
      }
      .pa-master-title-main {
        font-family: 'Bookman Old Style', Georgia, serif;
        font-size: 17px;
        font-weight: 700;
        letter-spacing: 0.05em;
      }
      .pa-master-meta-table {
        width: 100%;
        border-collapse: collapse;
        margin-bottom: 7px;
        font-size: 10.5px;
      }
      .pa-master-meta-table td {
        padding: 2px 6px;
        border: 1px solid #94a3b8;
      }
      .pa-m-meta-lbl { font-weight: 700; background: #ffffff; }
      .pa-m-meta-colon { text-align: center; font-weight: 700; background: #ffffff; }
      .pa-m-meta-val { background: #ddebf7 !important; font-weight: 700; color: #000000; }
      .pa-m-meta-side { border: 0 !important; background: transparent !important; }
      .pa-master-eval-table {
        width: 100%;
        border-collapse: collapse;
        table-layout: fixed;
        font-size: 9px;
        line-height: 1.24;
      }
      .pa-master-eval-table th,
      .pa-master-eval-table td {
        border: 1px solid #000000;
        padding: 3px 5px;
        color: #000000;
        vertical-align: middle;
      }
      .pa-m-th-gray {
        background: #d9d9d9 !important;
        font-weight: 700;
        text-align: center;
        font-size: 10px;
      }
      .pa-m-th-sub {
        background: #ededed !important;
        font-weight: 700;
        text-align: center;
        font-size: 9.5px;
      }
      .pa-m-asp-range th {
        background: #f8fafc !important;
        font-size: 8.5px;
        font-weight: 700;
        padding: 2px 5px;
      }
      .pa-m-asp-title {
        text-align: left;
        font-size: 9.5px !important;
        font-weight: 700;
        background: #f1f5f9 !important;
      }
      .pa-m-range-cell > span,
      .pa-m-asp-pm th > span {
        display: inline-block;
        width: 50%;
        text-align: center;
      }
      .pa-m-asp-pm th {
        background: #ffffff !important;
        font-size: 8.5px;
        font-weight: 700;
        padding: 1px 5px;
      }
      .pa-m-score-spacer {
        background: #f8fafc !important;
        padding: 1px !important;
      }
      .pa-m-asp-sub {
        font-size: 8.5px;
        vertical-align: top !important;
      }
      .pa-m-crit-desc {
        font-size: 8.4px;
        vertical-align: top !important;
      }
      .pa-m-score {
        text-align: center;
        font-size: 14px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        background: #ffffff !important;
      }
      .pa-m-score.is-blue {
        background: #ddebf7 !important;
      }
      .pa-master-footer-grid {
        display: grid;
        grid-template-columns: 1.25fr 1.5fr 0.42fr;
        gap: 8px;
        margin-top: 8px;
        align-items: start;
      }
      .pa-m-signers-table,
      .pa-m-prev-table,
      .pa-m-warn-table,
      .pa-m-att-table,
      .pa-m-total-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 8.8px;
        font-variant-numeric: tabular-nums;
      }
      .pa-m-signers-table td {
        padding: 3px 4px;
        border-bottom: 1px solid #cbd5e1;
      }
      .pa-m-line-val {
        font-weight: 600;
      }
      .pa-m-prev-table {
        margin-top: 6px;
      }
      .pa-m-prev-table th,
      .pa-m-prev-table td {
        border: 1px solid #000000;
        padding: 2.5px 4px;
        text-align: center;
      }
      .pa-m-prev-table thead th { background: #ededed !important; font-weight: 700; }
      .pa-m-prev-lbl { text-align: left !important; font-weight: 600; }
      .pa-m-prev-val { font-weight: 700; }
      .pa-m-warn-table th,
      .pa-m-warn-table td,
      .pa-m-att-table th,
      .pa-m-att-table td,
      .pa-m-total-table th,
      .pa-m-total-table td {
        border: 1px solid #000000;
        padding: 2.5px 4px;
        text-align: center;
      }
      .pa-m-warn-title { background: #d9d9d9 !important; font-weight: 700; }
      .pa-m-warn-table thead tr:nth-child(2) th { background: #f8fafc !important; font-weight: 700; }
      .pa-m-att-table { margin-top: 6px; }
      .pa-m-att-title { background: #ddebf7 !important; font-weight: 700; }
      .pa-m-att-table thead tr:nth-child(2) th { background: #f8fafc !important; font-weight: 700; font-size: 8px; }
      .pa-m-att-table tbody td { background: #ddebf7 !important; font-weight: 700; }
      .pa-m-total-table th { background: #d9d9d9 !important; font-weight: 700; }
      .pa-m-total-val,
      .pa-m-step-val {
        font-size: 16px;
        font-weight: 700;
        height: 28px;
        background: #ddebf7 !important;
      }
      @media print {
        .pa-print-sheet {
          page: paLegal;
          width: 100% !important;
          min-height: 0 !important;
          max-width: none !important;
          box-shadow: none !important;
          padding: 0 !important;
          margin: 0 !important;
          page-break-after: always;
          break-after: page;
        }
        .pa-print-sheet:last-child {
          page-break-after: auto;
          break-after: auto;
        }
      }
    </style>
  `;
}

function triggerBlobDownload(blob, fileName = 'Performance_Appraisal.xlsx') {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function exportPaRecordsToMasterXlsx(host, records = [], fileName = '') {
  const cleanRecords = (Array.isArray(records) ? records : [records]).filter(Boolean);
  if (!cleanRecords.length) {
    showInlineBanner(host, 'Tidak ada data Performance Appraisal untuk diekspor.', 'error');
    return;
  }
  try {
    const { generateMasterPaXlsxBlob } = await loadPaXlsxClientModule();
    const blob = await generateMasterPaXlsxBlob(cleanRecords);
    const fallbackName = cleanRecords.length === 1
      ? `PA_${cleanRecords[0].appraisal_year || 2026}_${cleanRecords[0].employee_no || ''}_${cleanRecords[0].employee_name || 'Karyawan'}.xlsx`
      : `PA_Batch_${cleanRecords[0].appraisal_year || 2026}_${cleanRecords.length}_Karyawan.xlsx`;
    triggerBlobDownload(blob, (fileName || fallbackName).replace(/[^A-Za-z0-9._-]+/g, '_'));
    showInlineBanner(host, `File Excel Master PA (${cleanRecords.length} karyawan) berhasil diunduh.`, 'ok');
  } catch (err) {
    showInlineBanner(host, `Gagal mengekspor Master Form PA (.xlsx): ${formatAppError(err, 'Gagal memproses template Excel')}`, 'error');
  }
}

const formatPaScoreCell = val => (val !== null && val !== undefined && val !== '' ? String(val) : '—');

function buildConclusionRowsHtml(entries = []) {
  if (!entries.length) {
    return '<tr><td colspan="15" class="empty">Tidak ada data karyawan.</td></tr>';
  }
  const chunks = new Array(entries.length);
  for (let idx = 0; idx < entries.length; idx++) {
    const entry = entries[idx];
    const s = entry.summary;
    chunks[idx] = `
      <tr data-pa-nik="${esc(entry.nikKey)}">
        <td class="num">${idx + 1}</td>
        <td><strong>${esc(s.employee_name || '-')}</strong></td>
        <td><code>${esc(s.employee_no || '-')}</code></td>
        <td>${esc(s.department || '-')}</td>
        <td class="num">${formatPaScoreCell(s.aspect_1)}</td>
        <td class="num">${formatPaScoreCell(s.aspect_2)}</td>
        <td class="num">${formatPaScoreCell(s.aspect_3)}</td>
        <td class="num">${formatPaScoreCell(s.aspect_4)}</td>
        <td class="num">${formatPaScoreCell(s.aspect_5)}</td>
        <td class="num"><strong>${formatPaScoreCell(s.aspect_6)}</strong></td>
        <td class="num"><strong>${formatPaScoreCell(s.total_score)}</strong></td>
        <td>${esc(s.penilai_1 || '')}</td>
        <td>${esc(s.penilai_2 || '')}</td>
        <td>${getPaStatusBadgeHtml(entry.displayStatus)}</td>
        <td>
          <div class="pa-concl-actions">
            <button type="button" class="btn btn-sm btn-secondary pa-concl-edit" data-pa-nik="${esc(entry.nikKey)}">Edit</button>
            <button type="button" class="btn btn-sm btn-ghost pa-concl-xlsx" data-pa-nik="${esc(entry.nikKey)}">Excel</button>
          </div>
        </td>
      </tr>
    `;
  }
  return chunks.join('');
}

function buildRosterRowInnerHtml(entry) {
  const s = entry.summary;
  const a15Text = s.user_complete ? String(s.user_subtotal) : `${s.user_subtotal}*`;
  return `
    <td>
      <div class="pa-roster-name">${esc(s.employee_name || '-')}</div>
      <div class="pa-roster-sub">${esc(s.employee_no || '-')} · ${esc(s.position || '-')}</div>
    </td>
    <td>${esc(s.department || '-')}</td>
    <td class="num">${esc(a15Text)}</td>
    <td class="num"><strong>${s.aspect_6 ?? '-'}</strong></td>
    <td class="num"><strong>${s.total_score ?? '-'}</strong></td>
    <td>${esc(s.step_plus || '-')}</td>
    <td>${getPaStatusBadgeHtml(entry.displayStatus)}</td>
  `;
}

function buildRosterRowsHtml(entries = [], selectedNik = '') {
  if (!entries.length) {
    return '<tr><td colspan="7" class="empty">Tidak ada data.</td></tr>';
  }
  const chunks = new Array(entries.length);
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const isSel = selectedNik && selectedNik === entry.nikKey;
    chunks[i] = `<tr class="pa-roster-row ${isSel ? 'is-selected' : ''}" data-pa-nik="${esc(entry.nikKey)}">${buildRosterRowInnerHtml(entry)}</tr>`;
  }
  return chunks.join('');
}

function filterPaEntries(allEntries = [], { entityFilter = 'ALL', deptFilter = 'ALL', statusFilter = 'ALL', searchQuery = '' } = {}) {
  const q = searchQuery ? normKey(searchQuery) : '';
  const deptUpper = deptFilter !== 'ALL' ? deptFilter.toUpperCase() : '';
  return allEntries.filter(entry => {
    if (entityFilter !== 'ALL' && entry.entityNorm !== entityFilter) return false;
    if (deptUpper && entry.deptUpper !== deptUpper) return false;
    if (statusFilter !== 'ALL' && entry.displayStatus !== statusFilter) return false;
    if (q && !entry.searchHay.includes(q)) return false;
    return true;
  });
}

async function fetchCompiledPaDataset(ctx, year) {
  const [state, bundle] = await Promise.all([
    loadOpsState(ctx, false, { domain: ctx.isDemoMode ? 'attendance' : 'settings' }),
    loadPaWorkspaceBundle(ctx, { year })
  ]);

  const evaluatorMappings = bundle?.evaluatorMappings || { byDepartment: {}, byEmployeeNik: {} };
  const monthlyRecaps = Array.isArray(bundle?.monthlyRecaps) ? bundle.monthlyRecaps : [];
  const paRecords = Array.isArray(bundle?.paRecords) ? bundle.paRecords : [];
  const decRows = Array.isArray(bundle?.decemberRows) ? bundle.decemberRows : [];

  const recapsIndex = indexMonthlyRecapsByNik(monthlyRecaps, year);
  const decRowByNik = new Map();
  for (const r of decRows) {
    const nk = compactNik(r?.employee_no || r?.norm_nik || '');
    if (nk) decRowByNik.set(nk, r);
  }

  const paByNik = new Map();
  for (const rec of paRecords) {
    const nk = compactNik(rec.norm_nik || rec.employee_no || '');
    if (nk) paByNik.set(nk, rec);
  }

  const allEmployees = getAllKnownEmployees(ctx)
    .filter(e => e && isEmployeeActive(e) && !/ADMIN/i.test(String(e.employee_no || '')))
    .sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || ''), 'id'));

  const allEntries = new Array(allEmployees.length);
  const entryByNik = new Map();
  const deptSet = new Set();

  for (let i = 0; i < allEmployees.length; i++) {
    const emp = allEmployees[i];
    const nikKey = compactNik(emp.employee_no || '');
    const saved = paByNik.get(nikKey) || null;
    const decSummaryRow = decRowByNik.get(nikKey) || null;
    const oneYearAtt = aggregateOneYearAttendanceForEmployee({
      employee: emp,
      year,
      recapsIndex,
      decemberSummaryRow: decSummaryRow,
      rawEvents: state?.rawEvents || [],
      staffReviews: state?.staffReviews || [],
      calendarDays: state?.calendarDays || [],
      conditionalHolidays: state?.conditionalHolidays || [],
      opsSettings: state?.settings || null
    });
    const summary = buildPaRecordSummary(
      saved ? { ...saved, appraisal_year: year } : { appraisal_year: year, status: 'empty' },
      emp,
      oneYearAtt,
      evaluatorMappings
    );
    const hasSaved = Boolean(saved);
    const displayStatus = hasSaved ? (saved.status || 'draft') : 'empty';
    const deptTrim = String(emp.department || '').trim();
    if (deptTrim) deptSet.add(deptTrim);

    const entry = {
      employee: emp,
      nikKey,
      entityNorm: normalizeCompanyEntity(emp.company_entity || 'MITRA'),
      deptUpper: deptTrim.toUpperCase(),
      searchHay: normKey(`${emp.full_name} ${emp.employee_no} ${emp.department} ${emp.position}`),
      hasSaved,
      displayStatus,
      oneYearAtt,
      summary: {
        ...summary,
        status: displayStatus
      }
    };
    allEntries[i] = entry;
    if (nikKey) entryByNik.set(nikKey, entry);
  }

  const departments = [...deptSet].sort((a, b) => a.localeCompare(b, 'id'));
  return {
    year,
    dataRev: getOpsDataRevision(),
    isDemoMode: Boolean(ctx.isDemoMode),
    evaluatorMappings,
    allEntries,
    entryByNik,
    departments
  };
}

export async function renderStaffPerformanceAppraisalView(host, ctx) {
  const currentYear = Number(host.dataset.paYear || 2026);
  host.dataset.paYear = String(currentYear);
  host.dataset.paEntity = host.dataset.paEntity || 'ALL';
  host.dataset.paDept = host.dataset.paDept || 'ALL';
  host.dataset.paStatus = host.dataset.paStatus || 'ALL';
  host.dataset.paQuery = host.dataset.paQuery || '';
  const initialCard = host.dataset.paCard === 'manual' ? 'manual' : 'conclusion';
  host.dataset.paCard = initialCard;

  let ctrl = host.__paCtrl;
  const revNow = getOpsDataRevision();
  const needsReload = !ctrl
    || ctrl.year !== currentYear
    || ctrl.isDemoMode !== Boolean(ctx.isDemoMode)
    || ctrl.ctxRef !== ctx
    || ctrl.dataRev !== revNow
    || !host.querySelector('#paWorkspaceRoot');

  if (needsReload) {
    const prevTimer = ctrl?.previewTimer;
    if (prevTimer) clearTimeout(prevTimer);
    if (ctrl?.previewRaf && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(ctrl.previewRaf);
    }

    const dataset = await fetchCompiledPaDataset(ctx, currentYear);
    ctrl = {
      ...dataset,
      ctxRef: ctx,
      filteredEntries: [],
      conclusionDirty: true,
      manualDirty: true,
      manualRenderedOnce: false,
      conclusionRenderedOnce: false,
      previewTimer: null,
      previewRaf: 0,
      manualStepTouched: false
    };
    host.__paCtrl = ctrl;
  }

  const applyFiltersAndUpdateList = () => {
    const entityFilter = host.dataset.paEntity || 'ALL';
    const deptFilter = host.dataset.paDept || 'ALL';
    const statusFilter = host.dataset.paStatus || 'ALL';
    const searchQuery = String(host.dataset.paQuery || '').trim();
    ctrl.filteredEntries = filterPaEntries(ctrl.allEntries, {
      entityFilter,
      deptFilter,
      statusFilter,
      searchQuery
    });
    const curSel = host.dataset.paSelectedNik || '';
    const activeEntry = ctrl.filteredEntries.find(e => e.nikKey === curSel) || ctrl.filteredEntries[0] || null;
    host.dataset.paSelectedNik = activeEntry ? activeEntry.nikKey : '';
    ctrl.conclusionDirty = true;
    ctrl.manualDirty = true;
  };

  const renderConclusionSection = () => {
    const sec = host.querySelector('#paConclusionSection');
    if (!sec) return;
    if (!ctrl.conclusionRenderedOnce) {
      sec.innerHTML = `
        <div class="card ops-card">
          <div class="ops-head" style="margin-bottom:10px;">
            <div>
              <h3>PA Conclusion (<span id="paConclCount">${ctrl.filteredEntries.length}</span>)</h3>
            </div>
            <div class="ops-actions">
              <button type="button" class="btn btn-secondary btn-sm" id="paConclPrintBatchBtn">Print Batch (Legal)</button>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table pa-conclusion-table" data-no-filter="true">
              <thead>
                <tr>
                  <th class="num">No</th>
                  <th>Nama</th>
                  <th>NIK</th>
                  <th>Dept</th>
                  <th class="num">A1</th>
                  <th class="num">A2</th>
                  <th class="num">A3</th>
                  <th class="num">A4</th>
                  <th class="num">A5</th>
                  <th class="num">A6</th>
                  <th class="num">Total Poin</th>
                  <th>Penilai I</th>
                  <th>Penilai II</th>
                  <th>Status</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody id="paConclusionTbody">${buildConclusionRowsHtml(ctrl.filteredEntries)}</tbody>
            </table>
          </div>
        </div>
      `;
      ctrl.conclusionRenderedOnce = true;
    } else if (ctrl.conclusionDirty) {
      const cntEl = sec.querySelector('#paConclCount');
      const tbodyEl = sec.querySelector('#paConclusionTbody');
      if (cntEl) cntEl.textContent = String(ctrl.filteredEntries.length);
      if (tbodyEl) tbodyEl.innerHTML = buildConclusionRowsHtml(ctrl.filteredEntries);
    }
    ctrl.conclusionDirty = false;
  };

  const selectManualEmployee = (nik, { scrollRoster = false } = {}) => {
    const matched = ctrl.filteredEntries.find(e => e.nikKey === nik)
      || ctrl.entryByNik.get(nik)
      || ctrl.filteredEntries[0]
      || null;
    const nextNik = matched ? matched.nikKey : '';
    host.dataset.paSelectedNik = nextNik;

    if (ctrl.previewTimer) {
      clearTimeout(ctrl.previewTimer);
      ctrl.previewTimer = null;
    }
    if (ctrl.previewRaf && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(ctrl.previewRaf);
      ctrl.previewRaf = 0;
    }
    ctrl.manualStepTouched = false;

    const rosterTbody = host.querySelector('#paRosterTbody');
    if (rosterTbody) {
      const prevRow = rosterTbody.querySelector('tr.pa-roster-row.is-selected');
      if (prevRow && prevRow.getAttribute('data-pa-nik') !== nextNik) {
        prevRow.classList.remove('is-selected');
      }
      const nextRow = nextNik ? rosterTbody.querySelector(`tr.pa-roster-row[data-pa-nik="${CSS?.escape ? CSS.escape(nextNik) : nextNik}"]`) : null;
      if (nextRow) {
        nextRow.classList.add('is-selected');
        if (scrollRoster && typeof nextRow.scrollIntoView === 'function') {
          nextRow.scrollIntoView({ block: 'nearest' });
        }
      }
    }

    const detailPane = host.querySelector('#paDetailPane');
    if (detailPane) {
      detailPane.innerHTML = matched
        ? renderPaDetailPaneHtml(matched)
        : '<div class="card ops-card"><p class="ops-sub">Belum ada karyawan terpilih.</p></div>';
    }
  };

  const renderManualSection = () => {
    const sec = host.querySelector('#paManualSection');
    if (!sec) return;
    const selectedNik = host.dataset.paSelectedNik || '';
    const activeEntry = ctrl.filteredEntries.find(e => e.nikKey === selectedNik)
      || ctrl.filteredEntries[0]
      || null;
    const activeNik = activeEntry ? activeEntry.nikKey : '';
    if (activeNik) host.dataset.paSelectedNik = activeNik;

    if (!ctrl.manualRenderedOnce) {
      sec.innerHTML = `
        <div class="pa-admin-split">
          <div class="card ops-card pa-roster-card">
            <div class="ops-head" style="margin-bottom:8px;">
              <div>
                <h3>Daftar Karyawan (<span id="paRosterCount">${ctrl.filteredEntries.length}</span>)</h3>
              </div>
            </div>
            <div class="table-wrap pa-roster-table-wrap">
              <table class="data-table pa-roster-table" data-no-filter="true">
                <thead>
                  <tr>
                    <th>Karyawan</th>
                    <th>Dept</th>
                    <th class="num">A1–A5</th>
                    <th class="num">Disiplin</th>
                    <th class="num">Total</th>
                    <th>Step</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody id="paRosterTbody">${buildRosterRowsHtml(ctrl.filteredEntries, activeNik)}</tbody>
              </table>
            </div>
          </div>

          <div class="pa-detail-col" id="paDetailPane">
            ${activeEntry ? renderPaDetailPaneHtml(activeEntry) : `
              <div class="card ops-card">
                <p class="ops-sub">Belum ada karyawan terpilih.</p>
              </div>
            `}
          </div>
        </div>
      `;
      ctrl.manualRenderedOnce = true;
    } else if (ctrl.manualDirty) {
      const cntEl = sec.querySelector('#paRosterCount');
      const rosterTbody = sec.querySelector('#paRosterTbody');
      if (cntEl) cntEl.textContent = String(ctrl.filteredEntries.length);
      if (rosterTbody) rosterTbody.innerHTML = buildRosterRowsHtml(ctrl.filteredEntries, activeNik);
      selectManualEmployee(activeNik);
    }
    ctrl.manualDirty = false;
  };

  const switchCard = nextCard => {
    const mode = nextCard === 'manual' ? 'manual' : 'conclusion';
    host.dataset.paCard = mode;
    host.querySelectorAll('.drv-report-card[data-pa-card]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.paCard === mode);
    });
    const conclSec = host.querySelector('#paConclusionSection');
    const manSec = host.querySelector('#paManualSection');
    if (mode === 'manual') {
      conclSec?.classList.add('hidden');
      renderManualSection();
      manSec?.classList.remove('hidden');
    } else {
      manSec?.classList.add('hidden');
      renderConclusionSection();
      conclSec?.classList.remove('hidden');
    }
  };

  const renderVisibleSection = () => {
    if (host.dataset.paCard === 'manual') {
      renderManualSection();
    } else {
      renderConclusionSection();
    }
  };

  applyFiltersAndUpdateList();

  if (!host.querySelector('#paWorkspaceRoot')) {
    const entityFilter = host.dataset.paEntity || 'ALL';
    const deptFilter = host.dataset.paDept || 'ALL';
    const statusFilter = host.dataset.paStatus || 'ALL';
    const searchQuery = String(host.dataset.paQuery || '').trim();
    const activeCard = host.dataset.paCard === 'manual' ? 'manual' : 'conclusion';

    host.innerHTML = `
      <div class="ops-stack" id="paWorkspaceRoot">
        <div class="card ops-card">
          <div class="ops-head">
            <div>
              <h2>Performance Appraisal (${currentYear})</h2>
            </div>
            <div class="ops-actions">
              <a class="btn btn-ghost btn-sm" href="./pa/" target="_blank" rel="noopener">Buka Portal /PA ↗</a>
              <button type="button" class="btn btn-primary btn-sm" id="paExportBatchBtn">Export Batch Excel (.xlsx)</button>
            </div>
          </div>

          <div class="ops-form-grid">
            <label class="ops-field">
              <span>Tahun Penilaian</span>
              <select class="select" id="paYearFilter">
                ${[currentYear - 1, currentYear, currentYear + 1].map(y => `
                  <option value="${y}" ${y === currentYear ? 'selected' : ''}>${y}</option>
                `).join('')}
              </select>
            </label>
            <label class="ops-field">
              <span>Entitas</span>
              <select class="select" id="paEntityFilter">
                <option value="ALL" ${entityFilter === 'ALL' ? 'selected' : ''}>Semua Entitas</option>
                <option value="MITRA" ${entityFilter === 'MITRA' ? 'selected' : ''}>PT. Mitra Binamandiri Makmur</option>
                <option value="REHOLZ" ${entityFilter === 'REHOLZ' ? 'selected' : ''}>PT. Reholz</option>
              </select>
            </label>
            <label class="ops-field">
              <span>Departemen</span>
              <select class="select" id="paDeptFilter">
                <option value="ALL" ${deptFilter === 'ALL' ? 'selected' : ''}>Semua Departemen</option>
                ${ctrl.departments.map(d => `<option value="${esc(d)}" ${deptFilter.toUpperCase() === d.toUpperCase() ? 'selected' : ''}>${esc(d)}</option>`).join('')}
              </select>
            </label>
            <label class="ops-field">
              <span>Status PA</span>
              <select class="select" id="paStatusFilter">
                <option value="ALL" ${statusFilter === 'ALL' ? 'selected' : ''}>Semua Status</option>
                <option value="submitted" ${statusFilter === 'submitted' ? 'selected' : ''}>Dari Pimpinan</option>
                <option value="draft" ${statusFilter === 'draft' ? 'selected' : ''}>Draf</option>
                <option value="finalized" ${statusFilter === 'finalized' ? 'selected' : ''}>Final HR</option>
                <option value="empty" ${statusFilter === 'empty' ? 'selected' : ''}>Belum Dinilai</option>
              </select>
            </label>
            <label class="ops-field">
              <span>Cari Karyawan</span>
              <input type="search" class="input" id="paSearchInput" placeholder="Nama / NIK / Jabatan..." value="${esc(searchQuery)}">
            </label>
          </div>

          <div class="drv-report-cards" role="tablist" aria-label="Tampilan Performance Appraisal">
            <button type="button" class="drv-report-card ${activeCard === 'conclusion' ? 'is-active' : ''}" data-pa-card="conclusion">
              <div class="drv-report-card-eyebrow">Ringkasan</div>
              <div class="drv-report-card-title">PA Conclusion</div>
            </button>
            <button type="button" class="drv-report-card ${activeCard === 'manual' ? 'is-active' : ''}" data-pa-card="manual">
              <div class="drv-report-card-eyebrow">Editor</div>
              <div class="drv-report-card-title">Penyesuaian Manual</div>
            </button>
          </div>
        </div>

        <section id="paConclusionSection" class="${activeCard === 'manual' ? 'hidden' : ''}" data-no-dmy-wrap="true"></section>
        <section id="paManualSection" class="${activeCard === 'manual' ? '' : 'hidden'}" data-no-dmy-wrap="true"></section>
      </div>
    `;

    const rootEl = host.querySelector('#paWorkspaceRoot');
    rootEl?.querySelectorAll('.drv-report-card[data-pa-card]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextCard = btn.dataset.paCard === 'manual' ? 'manual' : 'conclusion';
        if (nextCard === host.dataset.paCard) return;
        switchCard(nextCard);
      });
    });

    rootEl?.querySelector('#paYearFilter')?.addEventListener('change', e => {
      host.dataset.paYear = e.target.value || '2026';
      host.__paCtrl = null;
      void renderStaffPerformanceAppraisalView(host, ctx);
    });
    rootEl?.querySelector('#paEntityFilter')?.addEventListener('change', e => {
      host.dataset.paEntity = e.target.value || 'ALL';
      applyFiltersAndUpdateList();
      renderVisibleSection();
    });
    rootEl?.querySelector('#paDeptFilter')?.addEventListener('change', e => {
      host.dataset.paDept = e.target.value || 'ALL';
      applyFiltersAndUpdateList();
      renderVisibleSection();
    });
    rootEl?.querySelector('#paStatusFilter')?.addEventListener('change', e => {
      host.dataset.paStatus = e.target.value || 'ALL';
      applyFiltersAndUpdateList();
      renderVisibleSection();
    });

    let searchTimer = null;
    rootEl?.querySelector('#paSearchInput')?.addEventListener('input', e => {
      host.dataset.paQuery = e.target.value || '';
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        applyFiltersAndUpdateList();
        renderVisibleSection();
      }, 90);
    });

    rootEl?.querySelector('#paExportBatchBtn')?.addEventListener('click', async () => {
      const recordsToExport = ctrl.filteredEntries.map(e => e.summary);
      await exportPaRecordsToMasterXlsx(host, recordsToExport);
    });

    // Delegated Conclusion events (bound once)
    const conclSec = rootEl?.querySelector('#paConclusionSection');
    conclSec?.addEventListener('click', async ev => {
      if (ev.target.closest('#paConclPrintBatchBtn')) {
        if (!ctrl.filteredEntries.length) return;
        try {
          const drvRep = await loadDriverReportsModule();
          const pagesHtml = `
            ${buildPaStandalonePrintStyle()}
            ${ctrl.filteredEntries.map(e => `<section class="pa-print-sheet">${buildMasterPaSheetHtml(e.summary)}</section>`).join('')}
          `;
          drvRep.openDomPrintPreview({
            title: `Performance Appraisal Batch ${ctrl.year} (${ctrl.filteredEntries.length} Karyawan)`,
            pagesHtml,
            mixed: true
          });
        } catch (err) {
          showInlineBanner(host, `Gagal membuka cetak PDF PA: ${formatAppError(err)}`, 'error');
        }
        return;
      }

      const editBtn = ev.target.closest('.pa-concl-edit');
      if (editBtn) {
        const nik = editBtn.dataset.paNik || '';
        host.dataset.paSelectedNik = nik;
        switchCard('manual');
        selectManualEmployee(nik, { scrollRoster: true });
        return;
      }

      const xlsxBtn = ev.target.closest('.pa-concl-xlsx');
      if (xlsxBtn) {
        const matched = ctrl.entryByNik.get(xlsxBtn.dataset.paNik || '');
        if (matched) await exportPaRecordsToMasterXlsx(host, [matched.summary]);
      }
    });

    // Delegated Editor & Roster events (bound once -> 0 listener churn on row switch)
    const manSec = rootEl?.querySelector('#paManualSection');
    const getActiveDetailEntry = () => {
      const detailPane = manSec?.querySelector('#paDetailPane');
      const nik = detailPane?.querySelector('[data-pa-detail-nik]')?.getAttribute('data-pa-detail-nik')
        || host.dataset.paSelectedNik
        || '';
      const entry = ctrl.entryByNik.get(nik) || ctrl.filteredEntries[0] || null;
      return { detailPane, entry };
    };

    const schedulePreviewRender = (detailPane, updatedSummary) => {
      if (ctrl.previewTimer) clearTimeout(ctrl.previewTimer);
      if (ctrl.previewRaf && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(ctrl.previewRaf);
        ctrl.previewRaf = 0;
      }
      ctrl.previewTimer = setTimeout(() => {
        ctrl.previewTimer = null;
        const doPaint = () => {
          ctrl.previewRaf = 0;
          const previewHost = detailPane?.querySelector('#paMasterPreviewHost');
          if (!previewHost || !previewHost.isConnected) return;
          previewHost.innerHTML = buildMasterPaSheetHtml(updatedSummary);
        };
        if (typeof requestAnimationFrame === 'function') {
          ctrl.previewRaf = requestAnimationFrame(doPaint);
        } else {
          doPaint();
        }
      }, 150);
    };

    const handleEditorMutate = (detailPane, entry, recalcAutoA6) => {
      const form = detailPane?.querySelector('#paHrEditForm');
      if (!form || !entry) return null;
      const totalInp = form.querySelector('[name="total_score"]');
      const stepInp = form.querySelector('[name="step_plus"]');
      const a6Inp = form.querySelector('[data-pa-field="aspect_6"]');
      if (recalcAutoA6 && a6Inp) {
        const att = {};
        form.querySelectorAll('[data-pa-att]').forEach(inp => {
          att[inp.getAttribute('data-pa-att')] = Math.max(0, Number(inp.value || 0));
        });
        const warnings = {};
        form.querySelectorAll('[data-pa-warn]').forEach(inp => {
          warnings[inp.getAttribute('data-pa-warn')] = Math.max(0, Math.round(Number(inp.value || 0)));
        });
        const monthsWithData = Array.isArray(entry.oneYearAtt?.months_covered) && entry.oneYearAtt.months_covered.length
          ? entry.oneYearAtt.months_covered.length
          : 12;
        const nextAutoA6 = calculateDisciplineScore(att, { monthsWithData, warnings });
        a6Inp.value = String(nextAutoA6);
        const autoBtn = form.querySelector('#paResetAutoA6Btn');
        if (autoBtn) autoBtn.textContent = `Auto (${nextAutoA6})`;
      }
      const updated = collectPaDraftFromDetailPane(detailPane, entry, ctrl.evaluatorMappings);
      if (totalInp) totalInp.value = updated.total_score !== null && updated.total_score !== undefined ? String(updated.total_score) : '';
      if (stepInp && !ctrl.manualStepTouched && updated.total_score !== null) {
        const suggested = suggestPaStepFromScore(updated.total_score);
        stepInp.value = suggested;
        updated.step_plus = suggested;
      }
      schedulePreviewRender(detailPane, updated);
      return updated;
    };

    manSec?.addEventListener('click', async ev => {
      const rosterRow = ev.target.closest('.pa-roster-row');
      if (rosterRow) {
        const nik = rosterRow.getAttribute('data-pa-nik') || '';
        if (!nik || nik === host.dataset.paSelectedNik) return;
        selectManualEmployee(nik);
        return;
      }

      if (ev.target.closest('#paResetAutoA6Btn')) {
        const { detailPane, entry } = getActiveDetailEntry();
        handleEditorMutate(detailPane, entry, true);
        return;
      }

      if (ev.target.closest('#paDownloadSingleXlsxBtn')) {
        const { detailPane, entry } = getActiveDetailEntry();
        if (!detailPane || !entry) return;
        const current = collectPaDraftFromDetailPane(detailPane, entry, ctrl.evaluatorMappings);
        await exportPaRecordsToMasterXlsx(host, [current]);
        return;
      }

      if (ev.target.closest('#paPrintLegalBtn')) {
        const { detailPane, entry } = getActiveDetailEntry();
        if (!detailPane || !entry) return;
        const current = collectPaDraftFromDetailPane(detailPane, entry, ctrl.evaluatorMappings);
        try {
          const drvRep = await loadDriverReportsModule();
          const pagesHtml = `
            ${buildPaStandalonePrintStyle()}
            <section class="pa-print-sheet">${buildMasterPaSheetHtml(current)}</section>
          `;
          drvRep.openDomPrintPreview({
            title: `Performance Appraisal ${current.appraisal_year} - ${current.employee_name} (${current.employee_no})`,
            pagesHtml,
            mixed: true
          });
        } catch (err) {
          showInlineBanner(host, `Gagal membuka cetak PDF PA: ${formatAppError(err)}`, 'error');
        }
      }
    });

    manSec?.addEventListener('input', ev => {
      const el = ev.target;
      if (!el?.closest?.('#paHrEditForm')) return;
      const { detailPane, entry } = getActiveDetailEntry();
      if (!detailPane || !entry) return;
      if (el.getAttribute('name') === 'step_plus') {
        ctrl.manualStepTouched = true;
        handleEditorMutate(detailPane, entry, false);
        return;
      }
      if (el.getAttribute('name') === 'total_score') return;
      const isAttOrWarn = el.hasAttribute('data-pa-att') || el.hasAttribute('data-pa-warn');
      handleEditorMutate(detailPane, entry, isAttOrWarn);
    });

    manSec?.addEventListener('change', ev => {
      const el = ev.target;
      if (!el?.closest?.('#paHrEditForm')) return;
      const { detailPane, entry } = getActiveDetailEntry();
      if (!detailPane || !entry) return;
      const isAttOrWarn = el.hasAttribute('data-pa-att') || el.hasAttribute('data-pa-warn');
      handleEditorMutate(detailPane, entry, isAttOrWarn);
    });

    manSec?.addEventListener('focusout', ev => {
      const el = ev.target;
      if (!el?.matches?.('[name="penilai_1"], [name="penilai_2"], [name="hrd_reviewer"]')) return;
      const proper = toProperCaseName(el.value);
      if (proper !== el.value) el.value = proper;
      const { detailPane, entry } = getActiveDetailEntry();
      if (detailPane && entry) handleEditorMutate(detailPane, entry, false);
    });

    manSec?.addEventListener('submit', async ev => {
      const form = ev.target.closest('#paHrEditForm');
      if (!form) return;
      ev.preventDefault();
      const { detailPane, entry } = getActiveDetailEntry();
      if (!detailPane || !entry) return;

      if (ctrl.previewTimer) {
        clearTimeout(ctrl.previewTimer);
        ctrl.previewTimer = null;
      }
      const payload = collectPaDraftFromDetailPane(detailPane, entry, ctrl.evaluatorMappings);
      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      try {
        const savedSummary = await savePerformanceAppraisal(ctx, payload);
        const nextStatus = savedSummary.status || payload.status || 'draft';
        entry.hasSaved = true;
        entry.displayStatus = nextStatus;
        entry.summary = { ...savedSummary, status: nextStatus };
        ctrl.dataRev = getOpsDataRevision();
        ctrl.conclusionDirty = true;

        const rosterRow = manSec.querySelector(`#paRosterTbody tr[data-pa-nik="${CSS?.escape ? CSS.escape(entry.nikKey) : entry.nikKey}"]`);
        if (rosterRow) rosterRow.innerHTML = buildRosterRowInnerHtml(entry);

        const badgeHost = detailPane.querySelector('#paDetailTitleBadge');
        if (badgeHost) badgeHost.innerHTML = `${esc(entry.summary.employee_name)} · ${getPaStatusBadgeHtml(entry.displayStatus)}`;

        const previewHost = detailPane.querySelector('#paMasterPreviewHost');
        if (previewHost) previewHost.innerHTML = buildMasterPaSheetHtml(entry.summary);

        showInlineBanner(host, `Performance Appraisal untuk ${payload.employee_name} berhasil disimpan.`, 'ok');
      } catch (err) {
        showInlineBanner(host, `Gagal menyimpan Performance Appraisal: ${formatAppError(err)}`, 'error');
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  switchCard(host.dataset.paCard);
}

function renderPaDetailPaneHtml(entry) {
  const s = entry.summary;
  const att = s.attendance_1yr || {};
  const warn = s.warnings || {};

  return `
    <div class="card ops-card" data-pa-detail-nik="${esc(entry.nikKey)}">
      <div class="ops-head">
        <div>
          <h3 id="paDetailTitleBadge">${esc(s.employee_name)} · ${getPaStatusBadgeHtml(entry.displayStatus)}</h3>
          <p class="ops-sub">
            NIK: <strong>${esc(s.employee_no || '-')}</strong> · Dept: <strong>${esc(s.department || '-')}</strong>
          </p>
        </div>
        <div class="ops-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="paPrintLegalBtn">Print / PDF Legal Landscape</button>
          <button type="button" class="btn btn-primary btn-sm" id="paDownloadSingleXlsxBtn">Download Excel (.xlsx)</button>
        </div>
      </div>

      <form id="paHrEditForm" class="pa-hr-edit-form">
        <div class="pa-hr-section-title">1. Skor Aspek Penilaian (A1–A5 &amp; Disiplin A6)</div>
        <div class="pa-hr-scores-grid">
          ${PA_ASPECTS.map(spec => {
            const val = s[spec.key];
            return `
              <label class="ops-field">
                <span>${spec.number}. ${esc(spec.title)} (${spec.min}–${spec.max})</span>
                <div class="pa-score-input-row">
                  <input type="number" class="input pa-score-num" data-pa-field="${spec.key}" min="${spec.min}" max="${spec.max}" value="${val !== null && val !== undefined ? val : ''}" placeholder="-">
                  ${spec.isDiscipline ? `<button type="button" class="btn btn-ghost btn-sm" id="paResetAutoA6Btn" title="Reset ke perhitungan otomatis absensi 1 tahun">Auto (${s.auto_aspect_6})</button>` : ''}
                </div>
              </label>
            `;
          }).join('')}
        </div>

        <div class="pa-hr-section-title">2. Absensi 1 Tahun, Teguran/SP, Penilai &amp; Total Nilai</div>
        <div class="pa-hr-meta-grid">
          ${PA_ABSENCE_FIELDS.map(f => `
            <label class="ops-field">
              <span>${esc(f.label)}</span>
              <input type="number" step="0.5" min="0" class="input" data-pa-att="${f.key}" value="${Number(att[f.key] || 0)}">
            </label>
          `).join('')}
          ${PA_WARNING_TYPES.map(w => `
            <label class="ops-field">
              <span>${esc(w.label)}</span>
              <input type="number" min="0" class="input" data-pa-warn="${w.key}" value="${Number(warn[w.key] || 0)}">
            </label>
          `).join('')}
          <label class="ops-field">
            <span>Penilai I (Atasan Langsung)</span>
            <input type="text" class="input" name="penilai_1" value="${esc(s.penilai_1 || '')}" placeholder="">
          </label>
          <label class="ops-field">
            <span>Penilai II (1 Tingkat Diatas)</span>
            <input type="text" class="input" name="penilai_2" value="${esc(s.penilai_2 || '')}" placeholder="">
          </label>
          <label class="ops-field">
            <span>Mengetahui HRD</span>
            <input type="text" class="input" name="hrd_reviewer" value="${esc(s.hrd_reviewer || PA_DEFAULT_HRD_REVIEWER)}" placeholder="${esc(PA_DEFAULT_HRD_REVIEWER)}">
          </label>
          <label class="ops-field">
            <span>Tahun Penilaian Lalu</span>
            <input type="text" class="input" name="prev_year_label" value="${esc(s.prev_year_label || String((s.appraisal_year || 2026) - 1))}" placeholder="2025">
          </label>
          <label class="ops-field">
            <span>Nilai Tahun Lalu</span>
            <input type="text" class="input" name="prev_year_score" value="${esc(s.prev_year_score || '')}" placeholder="Contoh: 82">
          </label>
          <label class="ops-field">
            <span>(+) Step Tahun Lalu</span>
            <input type="text" class="input" name="prev_year_step" value="${esc(s.prev_year_step || '')}" placeholder="Contoh: +1">
          </label>
          <label class="ops-field">
            <span>Total Nilai</span>
            <input type="number" class="input" name="total_score" readonly value="${s.total_score ?? ''}">
          </label>
          <label class="ops-field">
            <span>(+) Step Saat Ini</span>
            <input type="text" class="input" name="step_plus" value="${esc(s.step_plus || '')}" placeholder="+1 / +2 / 0">
          </label>
          <label class="ops-field">
            <span>Status HR</span>
            <select class="select" name="status">
              <option value="draft" ${s.status === 'draft' || s.status === 'empty' ? 'selected' : ''}>Draf</option>
              <option value="submitted" ${s.status === 'submitted' ? 'selected' : ''}>Dari Pimpinan</option>
              <option value="finalized" ${s.status === 'finalized' ? 'selected' : ''}>Final HR</option>
            </select>
          </label>
        </div>

        <div class="pa-hr-save-bar">
          <button type="submit" class="btn btn-primary">Simpan &amp; Terapkan ke Master Form</button>
        </div>
      </form>
    </div>

    <div class="card ops-card">
      <div class="ops-head" style="margin-bottom:8px;">
        <div>
          <h3>Preview Master Form PA</h3>
        </div>
      </div>
      <div class="pa-master-wrap" id="paMasterPreviewHost" data-no-dmy-wrap="true">
        ${buildMasterPaSheetHtml(s)}
      </div>
    </div>
  `;
}

function collectPaDraftFromDetailPane(detailPane, baseEntry, evaluatorMappings = null) {
  const form = detailPane.querySelector('#paHrEditForm');
  const next = {
    ...baseEntry.summary,
    attendance_1yr: { ...(baseEntry.summary.attendance_1yr || {}) },
    warnings: { ...(baseEntry.summary.warnings || {}) }
  };

  form.querySelectorAll('[data-pa-field]').forEach(inp => {
    const k = inp.getAttribute('data-pa-field');
    next[k] = clampAspectScore(k, inp.value);
  });
  form.querySelectorAll('[data-pa-att]').forEach(inp => {
    const k = inp.getAttribute('data-pa-att');
    next.attendance_1yr[k] = Math.max(0, Number(inp.value || 0));
  });
  form.querySelectorAll('[data-pa-warn]').forEach(inp => {
    const k = inp.getAttribute('data-pa-warn');
    next.warnings[k] = Math.max(0, Math.round(Number(inp.value || 0)));
  });

  next.penilai_1 = toProperCaseName(form.querySelector('[name="penilai_1"]')?.value || '');
  next.penilai_2 = toProperCaseName(form.querySelector('[name="penilai_2"]')?.value || '');
  next.hrd_reviewer = toProperCaseName(form.querySelector('[name="hrd_reviewer"]')?.value || '') || PA_DEFAULT_HRD_REVIEWER;
  next.prev_year_label = form.querySelector('[name="prev_year_label"]')?.value.trim() || '';
  next.prev_year_score = form.querySelector('[name="prev_year_score"]')?.value.trim() || '';
  next.prev_year_step = form.querySelector('[name="prev_year_step"]')?.value.trim() || '';
  next.step_plus = form.querySelector('[name="step_plus"]')?.value.trim() || '';
  next.status = form.querySelector('[name="status"]')?.value || 'draft';

  return buildPaRecordSummary(next, baseEntry.employee, baseEntry.oneYearAtt, evaluatorMappings);
}
