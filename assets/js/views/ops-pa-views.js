// Staff >> Performance Appraisal View (HR Consolidation, Pixel-Exact Master Preview, Legal Print/PDF & Lossless XLSX Export)
import {
  PA_ASPECTS,
  PA_ABSENCE_FIELDS,
  PA_WARNING_TYPES,
  PA_DEFAULT_HRD_REVIEWER,
  calculateDisciplineScore,
  aggregateOneYearAttendanceForEmployee,
  buildPaRecordSummary,
  clampAspectScore,
  suggestPaStepFromScore,
  toProperCaseName
} from '../pa-logic.js?v=20261124-hrga-workspace-22';
import {
  compactNik,
  normKey,
  getStaffPayrollPeriodWindow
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
  loadMonthlyAttendanceRecaps,
  loadPerformanceAppraisals,
  savePerformanceAppraisal,
  loadPaEvaluatorMappings,
  getAllKnownEmployees,
  callStaffComputedRpc,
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

export async function renderStaffPerformanceAppraisalView(host, ctx) {
  const currentYear = Number(host.dataset.paYear || 2026);
  host.dataset.paYear = String(currentYear);
  const entityFilter = host.dataset.paEntity || 'ALL';
  const deptFilter = host.dataset.paDept || 'ALL';
  const statusFilter = host.dataset.paStatus || 'ALL';
  const searchQuery = String(host.dataset.paQuery || '').trim();
  const activeCard = host.dataset.paCard === 'manual' ? 'manual' : 'conclusion';
  host.dataset.paCard = activeCard;

  const useLiveRpc = !ctx.isDemoMode && typeof ctx.supabase?.rpc === 'function';
  const decWindow = getStaffPayrollPeriodWindow(`${currentYear}-12`);
  const [state, evaluatorMappings, monthlyRecaps, paRecords, decRpcRes] = await Promise.all([
    loadOpsState(ctx, false, { domain: ctx.isDemoMode ? 'attendance' : 'settings' }),
    loadPaEvaluatorMappings(ctx),
    loadMonthlyAttendanceRecaps(ctx, { year: currentYear }),
    loadPerformanceAppraisals(ctx, { year: currentYear }),
    useLiveRpc
      ? Promise.resolve(callStaffComputedRpc(ctx.supabase, {
          startDate: decWindow.startDate,
          endDate: decWindow.endDate,
          entity: 'ALL',
          mode: 'report'
        })).then(r => r, () => null)
      : Promise.resolve(null)
  ]);

  const decRowByNik = new Map();
  const decRows = Array.isArray(decRpcRes?.rows)
    ? decRpcRes.rows
    : (Array.isArray(decRpcRes?.data?.rows) ? decRpcRes.data.rows : []);
  for (const r of decRows) {
    const nk = compactNik(r?.employee_no || r?.norm_nik || '');
    if (nk) decRowByNik.set(nk, r);
  }

  const allEmployees = getAllKnownEmployees(ctx)
    .filter(e => e && isEmployeeActive(e) && !/ADMIN/i.test(String(e.employee_no || '')))
    .sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || ''), 'id'));

  const paByNik = new Map();
  for (const rec of (paRecords || [])) {
    const nk = compactNik(rec.norm_nik || rec.employee_no || '');
    if (nk) paByNik.set(nk, rec);
  }

  const computeEmployeeRow = emp => {
    const nikKey = compactNik(emp.employee_no || '');
    const saved = paByNik.get(nikKey) || null;
    const decSummaryRow = decRowByNik.get(nikKey) || null;
    const oneYearAtt = aggregateOneYearAttendanceForEmployee({
      employee: emp,
      year: currentYear,
      monthlyRecaps,
      decemberSummaryRow: decSummaryRow,
      rawEvents: state?.rawEvents || [],
      staffReviews: state?.staffReviews || [],
      calendarDays: state?.calendarDays || [],
      conditionalHolidays: state?.conditionalHolidays || [],
      opsSettings: state?.settings || null
    });

    const summary = buildPaRecordSummary(
      saved ? { ...saved, appraisal_year: currentYear } : { appraisal_year: currentYear, status: 'empty' },
      emp,
      oneYearAtt,
      evaluatorMappings
    );
    const hasSaved = Boolean(saved);
    const displayStatus = hasSaved ? (saved.status || 'draft') : 'empty';
    return {
      employee: emp,
      nikKey,
      hasSaved,
      displayStatus,
      oneYearAtt,
      summary: {
        ...summary,
        status: displayStatus
      }
    };
  };

  const allEntries = allEmployees.map(computeEmployeeRow);
  const departments = [...new Set(allEmployees.map(e => String(e.department || '').trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'id'));

  const filteredEntries = allEntries.filter(entry => {
    if (entityFilter !== 'ALL' && normalizeCompanyEntity(entry.employee.company_entity || 'MITRA') !== entityFilter) {
      return false;
    }
    if (deptFilter !== 'ALL' && String(entry.employee.department || '').trim().toUpperCase() !== deptFilter.toUpperCase()) {
      return false;
    }
    if (statusFilter !== 'ALL' && entry.displayStatus !== statusFilter) {
      return false;
    }
    if (searchQuery) {
      const q = normKey(searchQuery);
      const hay = normKey(`${entry.employee.full_name} ${entry.employee.employee_no} ${entry.employee.department} ${entry.employee.position}`);
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  let selectedNik = host.dataset.paSelectedNik || '';
  let activeEntry = filteredEntries.find(e => e.nikKey === selectedNik) || filteredEntries[0] || null;
  if (activeEntry) {
    selectedNik = activeEntry.nikKey;
    host.dataset.paSelectedNik = selectedNik;
  }

  const submittedCount = allEntries.filter(e => e.displayStatus === 'submitted').length;
  const finalizedCount = allEntries.filter(e => e.displayStatus === 'finalized').length;
  const monthsCoveredSet = new Set();
  for (const r of (monthlyRecaps || [])) {
    if (Number(r.month) >= 1 && Number(r.month) <= 11) monthsCoveredSet.add(Number(r.month));
  }

  const formatScoreCell = val => (val !== null && val !== undefined && val !== '' ? String(val) : '—');
  const conclusionRowsHtml = filteredEntries.length
    ? filteredEntries.map((entry, idx) => {
        const s = entry.summary;
        return `
          <tr data-pa-nik="${esc(entry.nikKey)}">
            <td class="num">${idx + 1}</td>
            <td><strong>${esc(s.employee_name || '-')}</strong></td>
            <td><code>${esc(s.employee_no || '-')}</code></td>
            <td>${esc(s.department || '-')}</td>
            <td class="num">${formatScoreCell(s.aspect_1)}</td>
            <td class="num">${formatScoreCell(s.aspect_2)}</td>
            <td class="num">${formatScoreCell(s.aspect_3)}</td>
            <td class="num">${formatScoreCell(s.aspect_4)}</td>
            <td class="num">${formatScoreCell(s.aspect_5)}</td>
            <td class="num"><strong>${formatScoreCell(s.aspect_6)}</strong></td>
            <td class="num"><strong>${formatScoreCell(s.total_score)}</strong></td>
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
      }).join('')
    : '<tr><td colspan="15" class="empty">Tidak ada data karyawan.</td></tr>';

  const manualCardHtml = `
    <div class="pa-admin-split">
      <div class="card ops-card pa-roster-card">
        <div class="ops-head" style="margin-bottom:8px;">
          <div>
            <h3>Daftar Karyawan (${filteredEntries.length})</h3>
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
            <tbody id="paRosterTbody">
              ${filteredEntries.length
                ? filteredEntries.map(entry => {
                    const s = entry.summary;
                    const isSel = activeEntry && activeEntry.nikKey === entry.nikKey;
                    const a15Text = s.user_complete ? String(s.user_subtotal) : `${s.user_subtotal}*`;
                    return `
                      <tr class="pa-roster-row ${isSel ? 'is-selected' : ''}" data-pa-nik="${esc(entry.nikKey)}">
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
                      </tr>
                    `;
                  }).join('')
                : '<tr><td colspan="7" class="empty">Tidak ada data.</td></tr>'}
            </tbody>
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

  const conclusionCardHtml = `
    <div class="card ops-card">
      <div class="ops-head" style="margin-bottom:10px;">
        <div>
          <h3>PA Conclusion (${filteredEntries.length})</h3>
        </div>
        <div class="ops-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="paConclPrintBatchBtn">Print Batch (Legal)</button>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table pa-conclusion-table">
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
          <tbody id="paConclusionTbody">${conclusionRowsHtml}</tbody>
        </table>
      </div>
    </div>
  `;

  host.innerHTML = `
    <div class="ops-stack">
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

        <div class="ops-kpi-4" style="margin-bottom:12px;">
          <div class="card kpi-card">
            <div class="kpi-label">Karyawan Aktif</div>
            <div class="kpi-val">${allEntries.length}</div>
          </div>
          <div class="card kpi-card">
            <div class="kpi-label">Dari Pimpinan (/PA)</div>
            <div class="kpi-val">${submittedCount}</div>
          </div>
          <div class="card kpi-card">
            <div class="kpi-label">Final HR</div>
            <div class="kpi-val">${finalizedCount}</div>
          </div>
          <div class="card kpi-card">
            <div class="kpi-label">Bulan HRMS Jan–Nov</div>
            <div class="kpi-val">${monthsCoveredSet.size} / 11</div>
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
              ${departments.map(d => `<option value="${esc(d)}" ${deptFilter.toUpperCase() === d.toUpperCase() ? 'selected' : ''}>${esc(d)}</option>`).join('')}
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
            <div class="drv-report-card-eyebrow">RINGKASAN</div>
            <div class="drv-report-card-title">PA Conclusion</div>
            <div class="drv-report-card-meta">${filteredEntries.length} karyawan · Poin per aspek, Total, Penilai I &amp; II</div>
          </button>
          <button type="button" class="drv-report-card ${activeCard === 'manual' ? 'is-active' : ''}" data-pa-card="manual">
            <div class="drv-report-card-eyebrow">EDITOR &amp; PREVIEW</div>
            <div class="drv-report-card-title">Penyesuaian Manual</div>
            <div class="drv-report-card-meta">Ubah skor, absensi, penilai, preview &amp; cetak Master Form</div>
          </button>
        </div>
      </div>

      ${activeCard === 'manual' ? manualCardHtml : conclusionCardHtml}
    </div>
  `;

  host.querySelectorAll('.drv-report-card[data-pa-card]').forEach(btn => {
    btn.addEventListener('click', () => {
      const nextCard = btn.dataset.paCard === 'manual' ? 'manual' : 'conclusion';
      if (nextCard === host.dataset.paCard) return;
      host.dataset.paCard = nextCard;
      void renderStaffPerformanceAppraisalView(host, ctx);
    });
  });

  host.querySelector('#paYearFilter')?.addEventListener('change', e => {
    host.dataset.paYear = e.target.value || '2026';
    void renderStaffPerformanceAppraisalView(host, ctx);
  });
  host.querySelector('#paEntityFilter')?.addEventListener('change', e => {
    host.dataset.paEntity = e.target.value || 'ALL';
    void renderStaffPerformanceAppraisalView(host, ctx);
  });
  host.querySelector('#paDeptFilter')?.addEventListener('change', e => {
    host.dataset.paDept = e.target.value || 'ALL';
    void renderStaffPerformanceAppraisalView(host, ctx);
  });
  host.querySelector('#paStatusFilter')?.addEventListener('change', e => {
    host.dataset.paStatus = e.target.value || 'ALL';
    void renderStaffPerformanceAppraisalView(host, ctx);
  });
  let searchTimer = null;
  host.querySelector('#paSearchInput')?.addEventListener('input', e => {
    host.dataset.paQuery = e.target.value || '';
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => void renderStaffPerformanceAppraisalView(host, ctx), 180);
  });

  host.querySelector('#paExportBatchBtn')?.addEventListener('click', async () => {
    const recordsToExport = filteredEntries.map(e => e.summary);
    await exportPaRecordsToMasterXlsx(host, recordsToExport);
  });

  if (activeCard === 'conclusion') {
    const conclTbody = host.querySelector('#paConclusionTbody');
    conclTbody?.addEventListener('click', async ev => {
      const editBtn = ev.target.closest('.pa-concl-edit');
      if (editBtn) {
        host.dataset.paSelectedNik = editBtn.dataset.paNik || '';
        host.dataset.paCard = 'manual';
        await renderStaffPerformanceAppraisalView(host, ctx);
        return;
      }
      const xlsxBtn = ev.target.closest('.pa-concl-xlsx');
      if (xlsxBtn) {
        const matched = filteredEntries.find(e => e.nikKey === xlsxBtn.dataset.paNik);
        if (matched) await exportPaRecordsToMasterXlsx(host, [matched.summary]);
      }
    });

    host.querySelector('#paConclPrintBatchBtn')?.addEventListener('click', async () => {
      if (!filteredEntries.length) return;
      try {
        const drvRep = await loadDriverReportsModule();
        const pagesHtml = `
          ${buildPaStandalonePrintStyle()}
          ${filteredEntries.map(e => `<section class="pa-print-sheet">${buildMasterPaSheetHtml(e.summary)}</section>`).join('')}
        `;
        drvRep.openDomPrintPreview({
          title: `Performance Appraisal Batch ${currentYear} (${filteredEntries.length} Karyawan)`,
          pagesHtml,
          mixed: true
        });
      } catch (err) {
        showInlineBanner(host, `Gagal membuka cetak PDF PA: ${formatAppError(err)}`, 'error');
      }
    });
  } else {
    host.querySelector('#paRosterTbody')?.addEventListener('click', ev => {
      const tr = ev.target.closest('.pa-roster-row');
      if (!tr) return;
      const nik = tr.getAttribute('data-pa-nik') || '';
      if (!nik || nik === host.dataset.paSelectedNik) return;
      host.dataset.paSelectedNik = nik;
      host.querySelectorAll('.pa-roster-row').forEach(r => r.classList.toggle('is-selected', r === tr));
      const matched = filteredEntries.find(e => e.nikKey === nik);
      const detailPane = host.querySelector('#paDetailPane');
      if (matched && detailPane) {
        detailPane.innerHTML = renderPaDetailPaneHtml(matched);
        bindPaDetailEvents(host, ctx, detailPane, matched, evaluatorMappings, () => renderStaffPerformanceAppraisalView(host, ctx));
      }
    });

    if (activeEntry) {
      const detailPane = host.querySelector('#paDetailPane');
      if (detailPane) {
        bindPaDetailEvents(host, ctx, detailPane, activeEntry, evaluatorMappings, () => renderStaffPerformanceAppraisalView(host, ctx));
      }
    }
  }
}

function renderPaDetailPaneHtml(entry) {
  const s = entry.summary;
  const att = s.attendance_1yr || {};
  const warn = s.warnings || {};

  return `
    <div class="card ops-card">
      <div class="ops-head">
        <div>
          <h3>${esc(s.employee_name)} · ${getPaStatusBadgeHtml(entry.displayStatus)}</h3>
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
      <div class="pa-master-wrap" id="paMasterPreviewHost">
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

function bindPaDetailEvents(host, ctx, detailPane, entry, evaluatorMappings, onSaved) {
  const form = detailPane.querySelector('#paHrEditForm');
  const previewHost = detailPane.querySelector('#paMasterPreviewHost');
  const totalInp = form?.querySelector('[name="total_score"]');
  const stepInp = form?.querySelector('[name="step_plus"]');
  const a6Inp = form?.querySelector('[data-pa-field="aspect_6"]');
  let manualStepTouched = false;

  const refreshLivePreview = (recalcAutoA6 = false) => {
    if (!form || !previewHost) return;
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
      a6Inp.value = String(calculateDisciplineScore(att, { monthsWithData, warnings }));
    }
    const updated = collectPaDraftFromDetailPane(detailPane, entry, evaluatorMappings);
    if (totalInp) totalInp.value = updated.total_score !== null && updated.total_score !== undefined ? String(updated.total_score) : '';
    if (stepInp && !manualStepTouched && updated.total_score !== null) {
      const suggested = suggestPaStepFromScore(updated.total_score);
      stepInp.value = suggested;
      updated.step_plus = suggested;
    }
    previewHost.innerHTML = buildMasterPaSheetHtml(updated);
  };

  stepInp?.addEventListener('input', () => {
    manualStepTouched = true;
    refreshLivePreview(false);
  });

  form?.querySelectorAll('[name="penilai_1"], [name="penilai_2"], [name="hrd_reviewer"]').forEach(inp => {
    inp.addEventListener('blur', () => {
      inp.value = toProperCaseName(inp.value);
      refreshLivePreview(false);
    });
  });

  form?.querySelectorAll('input:not([name="step_plus"]):not([name="total_score"]), select').forEach(el => {
    el.addEventListener('input', () => {
      const isAttOrWarn = el.hasAttribute('data-pa-att') || el.hasAttribute('data-pa-warn');
      refreshLivePreview(isAttOrWarn);
    });
    el.addEventListener('change', () => {
      const isAttOrWarn = el.hasAttribute('data-pa-att') || el.hasAttribute('data-pa-warn');
      refreshLivePreview(isAttOrWarn);
    });
  });

  detailPane.querySelector('#paResetAutoA6Btn')?.addEventListener('click', () => {
    refreshLivePreview(true);
  });

  form?.addEventListener('submit', async e => {
    e.preventDefault();
    const payload = collectPaDraftFromDetailPane(detailPane, entry, evaluatorMappings);
    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    try {
      await savePerformanceAppraisal(ctx, payload);
      await onSaved();
      showInlineBanner(host, `Performance Appraisal untuk ${payload.employee_name} berhasil disimpan.`, 'ok');
    } catch (err) {
      showInlineBanner(host, `Gagal menyimpan Performance Appraisal: ${formatAppError(err)}`, 'error');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  detailPane.querySelector('#paDownloadSingleXlsxBtn')?.addEventListener('click', async () => {
    const current = collectPaDraftFromDetailPane(detailPane, entry, evaluatorMappings);
    await exportPaRecordsToMasterXlsx(host, [current]);
  });

  detailPane.querySelector('#paPrintLegalBtn')?.addEventListener('click', async () => {
    const current = collectPaDraftFromDetailPane(detailPane, entry, evaluatorMappings);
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
  });
}
