// Driver Payroll Reports (Summary, Support, Indoor, Outdoor, Radin), Manual Kurang Gaji Input,
// Time Check Sheet, Audit, and Cetak-Lamaran-style Standalone Print Window
import {
  formatAppError,
  savePortalSettingsBatch,
  enhanceSearchableSelect,
  renderChunkedRows
} from './common.js?v=20261124-hrga-workspace-22';
import {
  CHECKSHEET_TIME_SLOTS,
  getEligibleDrivers,
  calculateDriverPayrollPeriod
} from './driver-logic.js?v=20261124-hrga-workspace-22';
import {
  getLocalCurrentMonthKey,
  getCurrentDriverHalfPeriod,
  formatDmyDash
} from './workspace-logic.js?v=20261124-hrga-workspace-22';
import {
  formatStaffMealCellBadge
} from './ops-settings-logic.js?v=20261124-hrga-workspace-22';

function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtRpCell(val, bold = false) {
  const n = Math.round(Number(val || 0));
  const cls = n === 0 ? 'drv-rp-zero' : 'drv-rp-val';
  const txt = n === 0
    ? '-'
    : (n < 0 ? `-${Math.abs(n).toLocaleString('id-ID')}` : n.toLocaleString('id-ID'));
  const inner = `<span>Rp</span><span>${txt}</span>`;
  return bold ? `<span class="${cls} is-bold">${inner}</span>` : `<span class="${cls}">${inner}</span>`;
}

function fmtNum(val, decimals = 1) {
  const n = Number(val || 0);
  if (!Number.isFinite(n) || Math.abs(n) < 0.0001) return '';
  return Number.isInteger(n) ? String(n) : n.toFixed(decimals).replace(/\.0+$/, '');
}

function fmtFixed1(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n) || Math.abs(n) < 0.0001) return '0.0';
  return n.toFixed(1);
}

const STANDALONE_PRINT_CSS = `
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  html, body {
    margin: 0;
    padding: 0;
    background: #1e293b;
    color: #000000;
    font-family: Arial, Helvetica, sans-serif;
  }
  .print-app-toolbar {
    position: sticky;
    top: 0;
    z-index: 80;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 22px;
    background: #0f172a;
    color: #f8fafc;
    border-bottom: 1px solid rgba(255,255,255,.14);
    font-family: 'Plus Jakarta Sans', Arial, sans-serif;
  }
  .print-app-toolbar-title { font-size: 13px; font-weight: 600; }
  .print-app-toolbar-actions { display: flex; gap: 8px; }
  .print-app-toolbar button {
    border: 1px solid rgba(255,255,255,.24);
    border-radius: 7px;
    padding: 7px 14px;
    font: 600 12.5px inherit;
    cursor: pointer;
    background: rgba(255,255,255,.08);
    color: #fff;
  }
  .print-app-toolbar button.primary { background: #0d5c6b; border-color: #0d5c6b; }
  .drv-print-canvas {
    padding: 20px 16px 40px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 20px;
  }
  .drv-pdf-sheet {
    width: 210mm;
    min-height: 297mm;
    max-width: calc(100vw - 32px);
    padding: 14mm 10mm;
    background: #ffffff;
    box-shadow: 0 18px 46px rgba(0,0,0,.38);
    font-size: 9.5px;
    line-height: 1.28;
    color: #000000;
  }
  .drv-pdf-header {
    font-weight: 700;
    font-size: 10px;
    text-transform: uppercase;
    margin-bottom: 10px;
    line-height: 1.4;
    color: #000000;
  }
  .drv-pdf-header-line {
    display: flex;
    align-items: baseline;
  }
  .drv-pdf-header-lbl {
    display: inline-block;
    width: 96px;
  }
  .drv-pdf-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 9px;
    font-variant-numeric: tabular-nums;
    color: #000000;
  }
  .drv-pdf-table th,
  .drv-pdf-table td {
    border: 1px solid #000000;
    padding: 4px 5px;
    vertical-align: middle;
    color: #000000;
    background: #ffffff;
  }
  .drv-pdf-table thead th {
    background: #ffffff;
    font-weight: 700;
    text-align: center;
    line-height: 1.22;
  }
  .drv-pdf-table tfoot th {
    background: #ffffff;
    font-weight: 700;
  }
  .drv-pdf-table td.c, .drv-pdf-table th.c { text-align: center; }
  .drv-pdf-table td.nowrap { white-space: nowrap; }
  .drv-pdf-table td.num, .drv-pdf-table th.num { text-align: right; white-space: nowrap; }
  .drv-rp-val, .drv-rp-zero {
    display: flex;
    justify-content: space-between;
    gap: 5px;
    width: 100%;
    white-space: nowrap;
  }
  .drv-rp-val.is-bold { font-weight: 700; }
  .drv-rp-zero { color: #000000; }
  .drv-empty-row td { height: 21px; }
  .drv-pdf-footer {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    margin-top: 26px;
    font-size: 9.5px;
    color: #000000;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .drv-pdf-footer-3 {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 24px;
  }
  .drv-pdf-sig-col {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    min-width: 150px;
  }
  .drv-pdf-sig-right {
    align-items: center;
    text-align: center;
    min-width: 150px;
  }
  .drv-pdf-sig-center {
    align-items: center;
    text-align: center;
  }
  .drv-pdf-loc { margin-bottom: 2px; }
  .drv-pdf-sig-role { font-weight: 400; color: #000000; }
  .drv-pdf-sig-space { height: 78px; }
  .drv-pdf-sig-name { font-weight: 700; text-decoration: underline; text-underline-offset: 2px; color: #000000; }
  .drv-pdf-sig-title { font-weight: 400; margin-top: 2px; color: #000000; }
  .drv-section-highlight {
    display: inline-block;
    background: #ffff00 !important;
    color: #000000 !important;
    padding: 1px 6px;
    font-weight: 700;
    border-radius: 2px;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  .atk-pr-header {
    padding-bottom: 8px;
    margin-bottom: 12px;
    border-bottom: 1.5px solid #000000;
  }
  .atk-pr-header .drv-pdf-header-lbl {
    width: 136px;
    flex-shrink: 0;
    white-space: nowrap;
  }
  .atk-pr-doc-title {
    font-size: 12.5px;
    font-weight: 700;
    letter-spacing: 0.03em;
    margin: 2px 0 6px;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .atk-pr-sheet .drv-pdf-table { font-size: 9.5px; }
  .atk-pr-sheet .drv-pdf-table th, .atk-pr-sheet .drv-pdf-table td { padding: 6px 8px; }
  .atk-pr-main-sheet {
    padding: 13mm 17mm;
    font-family: Calibri, 'Segoe UI', Arial, sans-serif;
    font-size: 10px;
    line-height: 1.25;
    color: #000000;
  }
  .atk-pr-main-header {
    font-family: Calibri, 'Segoe UI', Arial, sans-serif;
    font-size: 11px;
    font-weight: 400;
    line-height: 1.38;
    text-transform: uppercase;
    color: #000000;
    margin-bottom: 13px;
    padding: 0;
    border: 0;
  }
  .atk-pr-main-table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    font-family: Calibri, 'Segoe UI', Arial, sans-serif;
    font-size: 10px;
    line-height: 1.24;
    color: #000000;
  }
  .atk-pr-main-table th,
  .atk-pr-main-table td {
    border: 1px solid #000000;
    padding: 2.2px 6px;
    vertical-align: middle;
    color: #000000;
    background: #ffffff;
  }
  .atk-pr-main-table thead th {
    background: #b4c6e7 !important;
    font-weight: 700;
    font-size: 10px;
    line-height: 1.22;
    text-align: center;
    padding: 3.5px 5px;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  .atk-pr-main-table tbody td {
    font-weight: 400;
  }
  .atk-pr-main-table tfoot th {
    background: #ffffff;
    font-weight: 400;
    text-align: center;
    padding: 2.2px 6px;
  }
  .atk-pr-main-table td.c, .atk-pr-main-table th.c { text-align: center; }
  .atk-pr-main-table td.nowrap { white-space: nowrap; }
  .atk-pr-main-footer {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    margin-top: 14px;
    font-family: Calibri, 'Segoe UI', Arial, sans-serif;
    font-size: 10px;
    line-height: 1.35;
    color: #000000;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .atk-pr-main-footer .drv-pdf-sig-col { min-width: 150px; }
  .atk-pr-main-footer .drv-pdf-loc { margin-bottom: 1px; }
  .atk-pr-main-footer .drv-pdf-sig-space { height: 62px; }
  .atk-pr-main-footer .drv-pdf-sig-name { font-weight: 700; text-decoration: underline; text-underline-offset: 2px; }
  .atk-pr-main-footer .drv-pdf-sig-title { font-weight: 400; margin-top: 1px; }
  .atk-pr-attach-sheet {
    width: 297mm;
    min-height: 210mm;
    max-width: calc(100vw - 32px);
    padding: 10mm 9mm;
    background: #ffffff;
    box-shadow: 0 18px 46px rgba(0,0,0,.38);
    font-size: 8.5px;
    line-height: 1.25;
    color: #000000;
  }
  .atk-pr-attach-sheet .drv-pdf-table { font-size: 8.2px; }
  .atk-pr-attach-sheet .drv-pdf-table th, .atk-pr-attach-sheet .drv-pdf-table td { padding: 4px 5px; }
  .atk-pr-attach-sheet .drv-pdf-table thead { display: table-header-group; }
  .atk-pr-attach-sheet .drv-pdf-table tr { page-break-inside: avoid; break-inside: avoid; }

  .cs-landscape-page {
    width: 297mm;
    min-height: 210mm;
    max-width: calc(100vw - 32px);
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8mm;
    padding: 8mm 8mm;
    background: #ffffff;
    box-shadow: 0 18px 46px rgba(0,0,0,.38);
    align-items: start;
  }
  .cs-sheet-box {
    border: 1px solid #000000;
    padding: 4mm 4mm 5mm;
    background: #ffffff;
    color: #000000;
    font-size: 8.5px;
  }
  .cs-sheet-empty { border: 0; background: transparent; }
  .cs-sheet-title {
    text-align: center;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.02em;
    margin-bottom: 6px;
  }
  .cs-sheet-meta {
    font-size: 8.5px;
    margin-bottom: 6px;
    line-height: 1.4;
  }
  .cs-sheet-meta div span {
    display: inline-block;
    width: 72px;
    font-weight: 700;
  }
  .cs-grid-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 8px;
    font-variant-numeric: tabular-nums;
    color: #000000;
  }
  .cs-grid-table th,
  .cs-grid-table td {
    border: 1px solid #000000;
    padding: 1.5px 2px;
    text-align: center;
    height: 16px;
    color: #000000;
    background: #ffffff;
  }
  .cs-th-waktu { width: 88px; font-weight: 700; }
  .cs-th-day { min-width: 15px; font-weight: 700; background: #ffffff !important; }
  .cs-th-total { width: 28px; font-weight: 700; }
  .cs-waktu {
    text-align: center !important;
    white-space: nowrap;
    font-weight: 400;
    background: #ffffff;
  }
  .cs-cell { font-weight: 400; }
  .cs-vlabel {
    width: 24px;
    padding: 2px 1px !important;
    background: #ffffff;
    vertical-align: middle;
  }
  .cs-vlabel span {
    display: inline-block;
    writing-mode: vertical-rl;
    transform: rotate(180deg);
    font-size: 7px;
    font-weight: 700;
    line-height: 1.1;
    text-align: center;
    white-space: nowrap;
  }
  .cs-sec-label {
    text-align: center !important;
    font-weight: 400;
    width: 50px;
    font-size: 7.5px;
    background: #ffffff;
  }
  .cs-tot-col { background: #ffffff; font-weight: 400; }
  .cs-col-sun { background: #ffff00 !important; }
  .cs-col-hol { background: #fca5a5 !important; }
  .cs-note-row {
    margin-top: 6px;
    font-size: 8px;
    line-height: 1.45;
  }
  .cs-note-row > b {
    display: inline-block;
    width: 44px;
    vertical-align: top;
  }
  .cs-note-grid {
    display: inline-grid;
    grid-template-columns: auto auto;
    column-gap: 24px;
    row-gap: 2px;
    vertical-align: top;
  }
  .cs-sig-row {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    margin-top: 12px;
    font-size: 8.5px;
  }
  .cs-sig-block { min-width: 120px; }
  .cs-sig-right { text-align: center; }
  .cs-sig-gap { height: 68px; }
  .cs-sig-name { font-weight: 400; text-decoration: underline; text-underline-offset: 2px; color: #000000; }
  .cs-sig-title { font-weight: 700; margin-top: 1px; color: #000000; }

  .stf-pdf-sheet {
    width: 297mm;
    min-height: 210mm;
    max-width: calc(100vw - 32px);
    padding: 10mm 9mm;
    background: #ffffff;
    box-shadow: 0 18px 46px rgba(0,0,0,.38);
    font-size: 9px;
    line-height: 1.25;
    color: #000000;
  }
  .stf-print-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 8px;
    font-variant-numeric: tabular-nums;
    color: #000000;
  }
  .stf-print-table th,
  .stf-print-table td {
    border: 1px solid #000000;
    padding: 3px 3px;
    text-align: center;
    vertical-align: middle;
    color: #000000;
    background: #ffffff;
  }
  .stf-print-table th.l, .stf-print-table td.l { text-align: left; white-space: nowrap; padding: 3px 5px; }
  .stf-print-table th.num, .stf-print-table td.num { text-align: right; white-space: nowrap; padding: 3px 5px; }
  .stf-print-table thead th { font-weight: 700; background: #ffffff; color: #000000; }
  .stf-print-table tfoot th { font-weight: 700; background: #ffffff; color: #000000; }
  .stf-print-sun { background: #fef9c3 !important; }
  .stf-print-hol { background: #fee2e2 !important; }
  .stf-print-table-global thead { display: table-header-group; }
  .stf-print-table-global tfoot { display: table-row-group; }
  .stf-print-table-global tr { page-break-inside: avoid; break-inside: avoid; }
  .stf-print-dept-gap td {
    border-left: 0 !important;
    border-right: 0 !important;
    border-top: 0 !important;
    border-bottom: 1.5px solid #000000 !important;
    height: 6px !important;
    padding: 0 !important;
    background: #ffffff !important;
  }
  .stf-print-dept-sep th {
    background: #f1f5f9 !important;
    text-align: left !important;
    font-weight: 700;
    font-size: 8.2px;
    padding: 4px 6px !important;
    border-top: 1.6px solid #000000 !important;
    letter-spacing: 0.02em;
  }
  .stf-print-dept-meta { font-weight: 400; color: #334155; margin-left: 6px; }
  .stf-pdf-sheet-compact {
    padding: 8mm 7mm;
    font-size: 8px;
  }
  .stf-pdf-sheet-compact .drv-pdf-header {
    margin-bottom: 5px;
    font-size: 9px;
    line-height: 1.3;
  }
  .stf-pdf-sheet-compact .drv-pdf-footer {
    margin-top: 10px;
    font-size: 8.5px;
  }
  .stf-pdf-sheet-compact .drv-pdf-sig-space {
    height: 46px;
  }
  .stf-print-split-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 4mm;
    align-items: start;
    width: 100%;
  }
  .stf-print-dept-block {
    margin-bottom: 4px;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .stf-print-dept-block .stf-print-dept-sep {
    background: #f1f5f9 !important;
    border: 0.75px solid #000000;
    border-bottom: 0;
    padding: 2.5px 6px;
    font-size: 7.4px;
    font-weight: 700;
    letter-spacing: 0.02em;
    text-transform: uppercase;
  }
  .stf-print-dept-gap-block {
    margin: 4px 0 3px;
  }
  .stf-print-dept-gap-block .stf-print-dept-gap {
    border-top: 1px solid #000000;
    height: 1px;
  }
  .stf-print-table-ultra {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    font-size: 6px;
    line-height: 1.12;
    font-variant-numeric: tabular-nums;
    background: #ffffff;
  }
  .stf-print-table-ultra th,
  .stf-print-table-ultra td {
    border: 0.75px solid #000000;
    padding: 1.5px 1.5px;
    text-align: center;
    vertical-align: middle;
    color: #000000;
    background: #ffffff;
    overflow: hidden;
  }
  .stf-print-table-ultra thead th {
    font-weight: 700;
    line-height: 1.15;
    padding: 2px 1.5px;
  }
  .stf-print-table-ultra th.l,
  .stf-print-table-ultra td.l {
    text-align: left;
    padding: 1.5px 3px;
    white-space: normal;
    word-break: break-word;
    line-height: 1.1;
  }
  .stf-print-table-ultra td.nik {
    white-space: nowrap;
    text-overflow: ellipsis;
    font-size: 5.5px;
  }
  .stf-print-table-ultra td.num,
  .stf-print-table-ultra th.num {
    text-align: right;
    white-space: nowrap;
    padding: 1.5px 2.5px;
  }
  .stf-print-table-ultra small {
    font-size: 5px;
  }
  .stf-p-tap {
    font-size: 4.7px;
    line-height: 1.05;
    letter-spacing: -0.02em;
    white-space: nowrap;
    color: #1e293b;
  }
  .stf-p-eks {
    font-size: 4.9px;
    line-height: 1.05;
    font-weight: 700;
    white-space: nowrap;
  }
  .stf-print-empty-row td {
    height: 16px;
    color: transparent;
  }
  .stf-print-dept-sub th {
    background: #f8fafc !important;
    font-weight: 700;
    font-size: 6px;
    padding: 2px 2.5px !important;
  }
  .stf-print-table th.stf-print-sun,
  .stf-print-table td.stf-print-sun,
  .stf-print-table-ultra th.stf-print-sun,
  .stf-print-table-ultra td.stf-print-sun {
    background: #fef9c3 !important;
    color: #854d0e !important;
  }
  .stf-print-grand-table {
    margin-top: 6px;
    font-size: 7px;
  }
  .stf-print-grand-table th {
    background: #f1f5f9 !important;
    font-weight: 700;
    padding: 3px 6px !important;
    border: 0.75px solid #000000;
  }
  .stf-print-legend {
    margin-top: 8px;
    font-size: 8px;
    color: #000000;
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }


  @page drvPortrait { size: A4 portrait; margin: 10mm 8mm; }
  @page atkPrPortrait { size: A4 portrait; margin: 13mm 17mm; }
  @page drvLandscape { size: A4 landscape; margin: 7mm 7mm; }
  @media print {
    html, body { background: #ffffff !important; height: auto !important; overflow: visible !important; }
    .print-app-toolbar { display: none !important; }
    .drv-print-canvas { padding: 0 !important; gap: 0 !important; display: block !important; }
    .drv-pdf-sheet {
      page: drvPortrait;
      width: 100% !important;
      min-height: 0 !important;
      max-width: none !important;
      box-shadow: none !important;
      padding: 0 !important;
      margin: 0 !important;
      page-break-after: always;
      break-after: page;
    }
    .drv-pdf-sheet.atk-pr-main-sheet {
      page: atkPrPortrait;
    }
    .cs-landscape-page {
      page: drvLandscape;
      width: 100% !important;
      min-height: 0 !important;
      max-width: none !important;
      box-shadow: none !important;
      padding: 0 !important;
      margin: 0 !important;
      gap: 6mm !important;
      page-break-after: always;
      break-after: page;
    }
    .stf-pdf-sheet, .atk-pr-attach-sheet {
      page: drvLandscape;
      width: 100% !important;
      min-height: 0 !important;
      max-width: none !important;
      box-shadow: none !important;
      padding: 0 !important;
      margin: 0 !important;
      page-break-after: always;
      break-after: page;
    }
    .drv-pdf-sheet:last-child, .cs-landscape-page:last-child, .stf-pdf-sheet:last-child, .atk-pr-attach-sheet:last-child {
      page-break-after: auto;
      break-after: auto;
    }
  }
`;

export function buildStandalonePrintHtml({ title = 'Cetak Laporan', pagesHtml = '', landscape = false, mixed = false }) {
  const defaultPageRule = mixed
    ? ''
    : `@page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: ${landscape ? '7mm 7mm' : '10mm 8mm'}; }`;
  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <title>${esc(title)}</title>
  <style>${STANDALONE_PRINT_CSS}\n${defaultPageRule}</style>
</head>
<body>
  <div class="print-app-toolbar">
    <span class="print-app-toolbar-title">${esc(title)}</span>
    <div class="print-app-toolbar-actions">
      <button type="button" onclick="window.close()">Close</button>
      <button type="button" class="primary" onclick="window.print()">Print / Save PDF ↗</button>
    </div>
  </div>
  <main class="drv-print-canvas">${pagesHtml}</main>
  <script>
    (function () {
      var fontWait = (document.fonts && document.fonts.ready)
        ? document.fonts.ready.catch(function () {})
        : Promise.resolve();
      Promise.race([
        fontWait,
        new Promise(function (resolve) { setTimeout(resolve, 200); })
      ]).then(function () {
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            try { window.print(); } catch (_) {}
          });
        });
      });
    })();
  </script>
</body>
</html>`;
}

// Replicates Cetak Lamaran (printApplication) & Tracking Report (printTrackingReport):
// Opens clean standalone print tab directly with sticky Print/Save PDF toolbar and auto-print,
// falling back to #pkwt-print-stage if browser popup blocker blocks window.open.
export function openDomPrintPreview({ title = 'Cetak Laporan', pagesHtml = '', landscape = false, mixed = false }) {
  const fullHtml = buildStandalonePrintHtml({ title, pagesHtml, landscape, mixed });
  let tab = null;
  try {
    tab = window.open('', '_blank');
  } catch {
    tab = null;
  }

  if (tab && !tab.closed) {
    try {
      tab.document.open();
      tab.document.write(fullHtml);
      tab.document.close();
      tab.document.title = title;
      try { tab.focus(); } catch {}
      return;
    } catch {
      try { tab.close(); } catch {}
    }
  }

  // Fallback to in-page #pkwt-print-stage if popup was blocked
  let stage = document.getElementById('pkwt-print-stage');
  if (!stage) {
    stage = document.createElement('div');
    stage.id = 'pkwt-print-stage';
    document.body.appendChild(stage);
  }
  let pageRule = document.getElementById('ops-dynamic-page-style');
  if (!pageRule) {
    pageRule = document.createElement('style');
    pageRule.id = 'ops-dynamic-page-style';
    document.head.appendChild(pageRule);
  }
  pageRule.textContent = mixed
    ? `@media print {
        @page drvPortrait { size: A4 portrait; margin: 10mm 8mm; }
        @page atkPrPortrait { size: A4 portrait; margin: 13mm 17mm; }
        @page drvLandscape { size: A4 landscape; margin: 7mm 7mm; }
        #pkwt-print-stage .drv-pdf-sheet { page: drvPortrait; }
        #pkwt-print-stage .drv-pdf-sheet.atk-pr-main-sheet { page: atkPrPortrait; }
        #pkwt-print-stage .cs-landscape-page, #pkwt-print-stage .atk-pr-attach-sheet { page: drvLandscape; }
      }`
    : `@media print { @page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: ${landscape ? '7mm 7mm' : '10mm 8mm'}; } }`;

  stage.innerHTML = pagesHtml;
  document.body.classList.add('pkwt-printing');

  const cleanup = () => {
    document.body.classList.remove('pkwt-printing');
    stage.innerHTML = '';
    if (pageRule) pageRule.textContent = '';
  };
  window.addEventListener('afterprint', cleanup, { once: true });
  setTimeout(cleanup, 12000);
  requestAnimationFrame(() => {
    setTimeout(() => {
      try { window.print(); } catch {}
    }, 60);
  });
}

export function renderTwoSignatoriesHtml(sig, locationLabel, printDateLabel) {
  const formattedPrintDate = formatDmyDash(printDateLabel, String(printDateLabel || ''));
  return `
    <div class="drv-pdf-footer">
      <div class="drv-pdf-sig-col">
        <div class="drv-pdf-loc">${esc(locationLabel)}, ${esc(formattedPrintDate)}</div>
        <div class="drv-pdf-sig-role">${esc(sig.leftLabel)}</div>
        <div class="drv-pdf-sig-space"></div>
        <div class="drv-pdf-sig-name">${esc(sig.leftName)}</div>
        <div class="drv-pdf-sig-title">${esc(sig.leftTitle)}</div>
      </div>
      <div class="drv-pdf-sig-col drv-pdf-sig-right">
        <div class="drv-pdf-loc">&nbsp;</div>
        <div class="drv-pdf-sig-role">${esc(sig.rightLabel)}</div>
        <div class="drv-pdf-sig-space"></div>
        <div class="drv-pdf-sig-name">${esc(sig.rightName)}</div>
        <div class="drv-pdf-sig-title">${esc(sig.rightTitle)}</div>
      </div>
    </div>
  `;
}

export function renderThreeSignatoriesHtml(sig, locationLabel, printDateLabel) {
  const formattedPrintDate = formatDmyDash(printDateLabel, String(printDateLabel || ''));
  return `
    <div class="drv-pdf-footer drv-pdf-footer-3">
      <div class="drv-pdf-sig-col">
        <div class="drv-pdf-loc">${esc(locationLabel)}, ${esc(formattedPrintDate)}</div>
        <div class="drv-pdf-sig-role">${esc(sig.leftLabel)}</div>
        <div class="drv-pdf-sig-space"></div>
        <div class="drv-pdf-sig-name">${esc(sig.leftName)}</div>
        <div class="drv-pdf-sig-title">${esc(sig.leftTitle)}</div>
      </div>
      <div class="drv-pdf-sig-col drv-pdf-sig-center">
        <div class="drv-pdf-loc">&nbsp;</div>
        <div class="drv-pdf-sig-role">${esc(sig.midLabel)}</div>
        <div class="drv-pdf-sig-space"></div>
        <div class="drv-pdf-sig-name">${esc(sig.midName)}</div>
        <div class="drv-pdf-sig-title">${esc(sig.midTitle)}</div>
      </div>
      <div class="drv-pdf-sig-col drv-pdf-sig-center">
        <div class="drv-pdf-loc">&nbsp;</div>
        <div class="drv-pdf-sig-role">${esc(sig.rightLabel)}</div>
        <div class="drv-pdf-sig-space"></div>
        <div class="drv-pdf-sig-name">${esc(sig.rightName)}</div>
        <div class="drv-pdf-sig-title">${esc(sig.rightTitle)}</div>
      </div>
    </div>
  `;
}

function buildSummaryTableHtml(payroll, { includeFillerRows = true } = {}) {
  const win = payroll.window;
  const rows = payroll.summaryRows;
  const minRows = includeFillerRows ? Math.max(rows.length, 7) : rows.length;
  const fillerCount = Math.max(0, minRows - rows.length);
  const tot = payroll.summaryTotals;

  const bodyRows = rows.map((r, idx) => `
    <tr>
      <td class="c">${idx + 1}</td>
      <td class="nowrap">${esc(r.driver_name)}</td>
      <td class="c nowrap">${esc(r.employee_no)}</td>
      <td class="num">${fmtRpCell(r.monthlyWage)}</td>
      <td class="c">${fmtFixed1(r.presentDays)}</td>
      <td class="c">${fmtFixed1(r.overtimeHours)}</td>
      <td class="num">${fmtRpCell(r.normalPay)}</td>
      <td class="num">${fmtRpCell(r.overtimePay)}</td>
      <td class="num">${fmtRpCell(r.ekstraMealPay)}</td>
      <td class="num">${fmtRpCell(r.priorShortfall)}</td>
      <td class="num">${fmtRpCell(r.grossPay)}</td>
      <td class="num">${fmtRpCell(r.bpjsDeduction)}</td>
      <td class="num">${fmtRpCell(r.netPay)}</td>
    </tr>
  `).join('') + Array.from({ length: fillerCount }, () => `
    <tr class="drv-empty-row">
      <td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td>
    </tr>
  `).join('');

  return `
    <table class="drv-pdf-table drv-pdf-table-summary">
      <thead>
        <tr>
          <th rowspan="3" style="width:24px">NO</th>
          <th rowspan="3">NAMA</th>
          <th rowspan="3" style="width:68px">NIK</th>
          <th rowspan="3" style="width:74px">UPAH PER<br>BULAN</th>
          <th colspan="5">${esc(win.headerLabel)}</th>
          <th rowspan="3" style="width:88px">KEKURANGAN<br>GAJI PERIODE LALU</th>
          <th rowspan="3" style="width:74px">UPAH BRUTO</th>
          <th rowspan="3" style="width:72px">JUMLAH<br>POT. BPJS</th>
          <th rowspan="3" style="width:74px">UPAH NETTO</th>
        </tr>
        <tr>
          <th colspan="2">TOTAL</th>
          <th colspan="3">TOTAL UPAH</th>
        </tr>
        <tr>
          <th style="width:40px">HADIR</th>
          <th style="width:46px">LEMBUR</th>
          <th style="width:68px">HADIR (RP)</th>
          <th style="width:68px">LEMBUR</th>
          <th style="width:66px">EKSTRA<br>MEAL</th>
        </tr>
      </thead>
      <tbody>${bodyRows}</tbody>
      <tfoot>
        <tr>
          <th colspan="4" class="c">TOTAL</th>
          <th class="c">${fmtFixed1(tot.presentDays)}</th>
          <th class="c">${fmtFixed1(tot.overtimeHours)}</th>
          <th class="num">${fmtRpCell(tot.normalPay, true)}</th>
          <th class="num">${fmtRpCell(tot.overtimePay, true)}</th>
          <th class="num">${fmtRpCell(tot.ekstraMealPay, true)}</th>
          <th class="num">${fmtRpCell(tot.priorShortfall, true)}</th>
          <th class="num">${fmtRpCell(tot.grossPay, true)}</th>
          <th class="num">${fmtRpCell(tot.bpjsDeduction, true)}</th>
          <th class="num">${fmtRpCell(tot.netPay, true)}</th>
        </tr>
      </tfoot>
    </table>
  `;
}

export function buildSummaryPdfSheetHtml(payroll, settings) {
  const drvCfg = settings.driver;
  const win = payroll.window;
  const hlBg = drvCfg.sectionHighlightColor !== '' ? (drvCfg.sectionHighlightColor || '#ffff00') : '';
  const summaryLabel = hlBg
    ? `<span class="drv-section-highlight" style="background:${esc(hlBg)} !important">SUMMARY</span>`
    : 'SUMMARY';
  return `
    <div class="drv-pdf-sheet pkwt-print-sheet">
      <div class="drv-pdf-header">
        <div>PT. MITRA BINAMANDIRI MAKMUR</div>
        <div>LAPORAN GAJI DRIVER</div>
        <div>${summaryLabel}</div>
        <div class="drv-pdf-header-line"><span class="drv-pdf-header-lbl">PERIODE</span>: ${esc(win.headerLabel)}</div>
      </div>
      ${buildSummaryTableHtml(payroll, { includeFillerRows: true })}
      ${renderTwoSignatoriesHtml(drvCfg.signatories.summary, drvCfg.reportLocationLabel, win.printDateLabel)}
    </div>
  `;
}

function buildDeptTableHtml(sectionName, payroll, { includeFillerRows = true } = {}) {
  const win = payroll.window;
  const rows = payroll.deptTables[sectionName] || [];
  const tot = payroll.deptTotals[sectionName] || { presentDays: 0, normalHours: 0, overtimeHours: 0, normalPay: 0, overtimePay: 0, ekstraMealPay: 0, priorShortfall: 0, grossPay: 0 };
  const minRows = includeFillerRows ? Math.max(rows.length, 6) : Math.max(rows.length, 1);
  const fillerCount = Math.max(0, minRows - rows.length);

  const bodyRows = rows.map((r, idx) => `
    <tr>
      <td class="c">${idx + 1}</td>
      <td class="nowrap">${esc(r.driver_name)}</td>
      <td class="c nowrap">${esc(r.employee_no)}</td>
      <td class="c">${fmtFixed1(r.presentDays)}</td>
      <td class="c">${fmtFixed1(r.overtimeHours)}</td>
      <td class="num">${fmtRpCell(r.normalPay)}</td>
      <td class="num">${fmtRpCell(r.overtimePay)}</td>
      <td class="num">${fmtRpCell(r.ekstraMealPay)}</td>
      <td class="num">${fmtRpCell(r.priorShortfall)}</td>
      <td class="num">${fmtRpCell(r.grossPay)}</td>
    </tr>
  `).join('') + Array.from({ length: fillerCount }, () => `
    <tr class="drv-empty-row">
      <td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td>
    </tr>
  `).join('');

  return `
    <table class="drv-pdf-table drv-pdf-table-dept">
      <thead>
        <tr>
          <th rowspan="3" style="width:26px">NO</th>
          <th rowspan="3">NAMA</th>
          <th rowspan="3" style="width:76px">NIK</th>
          <th colspan="5">${esc(win.headerLabel)}</th>
          <th rowspan="3" style="width:96px">KEKURANGAN<br>GAJI PERIODE LALU</th>
          <th rowspan="3" style="width:84px">UPAH BRUTO</th>
        </tr>
        <tr>
          <th colspan="2">TOTAL</th>
          <th colspan="3">TOTAL UPAH</th>
        </tr>
        <tr>
          <th style="width:48px">HADIR</th>
          <th style="width:54px">LEMBUR</th>
          <th style="width:78px">HADIR (RP)</th>
          <th style="width:78px">LEMBUR (RP)</th>
          <th style="width:74px">EKSTRA<br>MEAL</th>
        </tr>
      </thead>
      <tbody>${bodyRows}</tbody>
      <tfoot>
        <tr>
          <th colspan="3" class="c">TOTAL</th>
          <th class="c">${fmtFixed1(tot.presentDays)}</th>
          <th class="c">${fmtFixed1(tot.overtimeHours)}</th>
          <th class="num">${fmtRpCell(tot.normalPay, true)}</th>
          <th class="num">${fmtRpCell(tot.overtimePay, true)}</th>
          <th class="num">${fmtRpCell(tot.ekstraMealPay, true)}</th>
          <th class="num">${fmtRpCell(tot.priorShortfall, true)}</th>
          <th class="num">${fmtRpCell(tot.grossPay, true)}</th>
        </tr>
      </tfoot>
    </table>
  `;
}

export function buildDeptPdfSheetHtml(sectionName, payroll, settings) {
  const drvCfg = settings.driver;
  const win = payroll.window;
  const key = String(sectionName || '').trim().toLowerCase();
  const sigKey = ['support', 'indoor', 'outdoor', 'radin'].includes(key) ? key : 'support';
  const sectionSig = drvCfg.signatories?.[sigKey] || drvCfg.signatories?.department || drvCfg.signatories?.radin;
  const hlBg = drvCfg.sectionHighlightColor !== '' ? (drvCfg.sectionHighlightColor || '#ffff00') : '';
  const secLabel = hlBg
    ? `<span class="drv-section-highlight" style="background:${esc(hlBg)} !important">${esc(sectionName.toUpperCase())}</span>`
    : esc(sectionName.toUpperCase());
  return `
    <div class="drv-pdf-sheet pkwt-print-sheet">
      <div class="drv-pdf-header">
        <div>PT. MITRA BINAMANDIRI MAKMUR</div>
        <div>LAPORAN GAJI DRIVER</div>
        <div>${secLabel}</div>
        <div class="drv-pdf-header-line"><span class="drv-pdf-header-lbl">PERIODE</span>: ${esc(win.headerLabel)}</div>
      </div>
      ${buildDeptTableHtml(sectionName, payroll, { includeFillerRows: true })}
      ${renderThreeSignatoriesHtml(sectionSig, drvCfg.reportLocationLabel, win.printDateLabel)}
    </div>
  `;
}

function buildSingleChecksheetCardHtml(cs, settings, { forPrint = true } = {}) {
  const sig = settings.driver.signatories.checksheet;
  const colClass = mark => (mark === 'yellow' ? 'cs-col-sun' : (mark === 'red' ? 'cs-col-hol' : ''));
  const dayCount = cs.dayMeta.length;

  const slotRowsHtml = cs.timeRows.map(tr => `
    <tr>
      <td colspan="2" class="cs-waktu">${esc(tr.label)}</td>
      ${tr.cells.map((code, i) => `<td class="cs-cell ${colClass(cs.dayMeta[i]?.colorMark)}">${esc(code)}</td>`).join('')}
      <td class="cs-total-blank"></td>
    </tr>
  `).join('');

  const normalRowsHtml = cs.normalRows.map((nr, idx) => `
    <tr>
      ${idx === 0 ? `<td rowspan="${cs.normalRows.length}" class="cs-vlabel"><span>TOTAL JAM<br>NORMAL</span></td>` : ''}
      <td class="cs-sec-label">${esc(nr.label)}</td>
      ${nr.dailyValues.map((v, i) => `<td class="cs-cell ${colClass(cs.dayMeta[i]?.colorMark)}">${v > 0 ? esc(fmtNum(v, 2)) : ''}</td>`).join('')}
      <td class="cs-cell cs-tot-col">${esc(fmtNum(nr.total, 2) || '0')}</td>
    </tr>
  `).join('');

  const otRowsHtml = cs.overtimeRows.map((or, idx) => `
    <tr>
      ${idx === 0 ? `<td rowspan="${cs.overtimeRows.length}" class="cs-vlabel"><span>TOTAL<br>LEMBUR</span></td>` : ''}
      <td class="cs-sec-label">${esc(or.label)}</td>
      ${or.dailyValues.map((v, i) => `<td class="cs-cell ${colClass(cs.dayMeta[i]?.colorMark)}">${v > 0 ? esc(fmtNum(v, 1)) : ''}</td>`).join('')}
      <td class="cs-cell cs-tot-col">${esc(fmtNum(or.total, 1) || '0')}</td>
    </tr>
  `).join('');

  const footerPrintHtml = forPrint ? `
      <div class="cs-note-row">
        <b>NOTE :</b>
        <div class="cs-note-grid">
          <span>I = INDOOR</span><span>S = SUPPORT</span>
          <span>O = OUTDOOR</span><span>R = RADIN</span>
        </div>
      </div>
      <div class="cs-sig-row">
        <div class="cs-sig-block">
          <div class="cs-sig-role">${esc(sig.leftLabel)}</div>
          <div class="cs-sig-gap"></div>
          <div class="cs-sig-name">${esc(sig.leftName)}</div>
          <div class="cs-sig-title">${esc(sig.leftTitle)}</div>
        </div>
        <div class="cs-sig-block cs-sig-right">
          <div class="cs-sig-role">${esc(sig.rightLabel)}</div>
          <div class="cs-sig-gap"></div>
          <div class="cs-sig-name">${esc(sig.rightName)}</div>
          <div class="cs-sig-title">${esc(sig.rightTitle)}</div>
        </div>
      </div>
  ` : '';

  return `
    <div class="cs-sheet-box">
      <div class="cs-sheet-title">TIME CHECKSHEET SOPIR</div>
      <div class="cs-sheet-meta">
        <div><span>NAMA SOPIR</span>: ${esc(cs.driver.full_name)}</div>
        <div><span>PERIODE</span>: ${esc(cs.periodWindow.checksheetLabel)}</div>
      </div>
      <table class="cs-grid-table">
        <thead>
          <tr>
            <th rowspan="2" colspan="2" class="cs-th-waktu">WAKTU</th>
            <th colspan="${dayCount}">TANGGAL</th>
            <th rowspan="2" class="cs-th-total">TOTAL</th>
          </tr>
          <tr>
            ${cs.dayMeta.map(d => `<th class="cs-th-day">${d.dayNum}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${slotRowsHtml}
          ${normalRowsHtml}
          ${otRowsHtml}
        </tbody>
      </table>
      ${footerPrintHtml}
    </div>
  `;
}

function buildChecksheetsPrintHtml(checksheets, settings) {
  const pairs = [];
  for (let i = 0; i < checksheets.length; i += 2) {
    const a = buildSingleChecksheetCardHtml(checksheets[i], settings, { forPrint: true });
    const b = checksheets[i + 1] ? buildSingleChecksheetCardHtml(checksheets[i + 1], settings, { forPrint: true }) : '<div class="cs-sheet-box cs-sheet-empty"></div>';
    pairs.push(`<div class="cs-landscape-page pkwt-print-sheet">${a}${b}</div>`);
  }
  return pairs.join('');
}

export async function renderDriverReportsView(host, ctx, helpers) {
  const {
    loadOpsState,
    saveDemoOpsState,
    invalidateOpsStateCache,
    syncOpsStateCache,
    getAllKnownEmployees,
    showInlineBanner,
    exportSheetXlsx,
    DRIVER_ADJUSTMENTS_KEY
  } = helpers;

  const state = await loadOpsState(ctx);
  const allEmployees = getAllKnownEmployees(ctx);
  const eligibleDrivers = getEligibleDrivers(allEmployees, state.settings);
  const monthKey = host.dataset.drvRepMonth || getLocalCurrentMonthKey();
  const halfPeriod = host.dataset.drvRepHalf || getCurrentDriverHalfPeriod();
  const activeCard = host.dataset.drvRepCard || 'upah';
  const activeUpahTab = host.dataset.drvUpahTab || 'summary';
  const csFilterNik = host.dataset.drvCsFilter || 'ALL';

  const payroll = calculateDriverPayrollPeriod({
    monthKey,
    halfPeriod,
    drivers: eligibleDrivers,
    schedules: state.driverSchedules,
    rawEvents: state.rawEvents,
    reconciliations: state.driverReconciliations || [],
    adjustmentsByPeriod: state.driverAdjustments,
    calendarDays: state.calendarDays,
    settings: state.settings
  });

  const win = payroll.window;
  const periodAdj = state.driverAdjustments?.[win.periodKey] || {};
  const anomalies = payroll.reconciliation.anomalies;

  const renderUpahActionHtml = () => {
    if (activeUpahTab === 'summary') {
      return '<button type="button" class="btn btn-secondary" id="drv-print-summary">Print Summary</button>';
    }
    if (['Support', 'Indoor', 'Outdoor', 'Radin'].includes(activeUpahTab)) {
      return `<button type="button" class="btn btn-secondary" id="drv-print-dept" data-sec="${esc(activeUpahTab)}">Print ${esc(activeUpahTab)}</button>`;
    }
    if (activeUpahTab === 'kurang_gaji') {
      return '<button type="button" class="btn btn-primary" id="drv-adj-save-all">Simpan Penyesuaian</button>';
    }
    const deptSumGross = ['Support', 'Indoor', 'Outdoor', 'Radin'].reduce((s, k) => s + (payroll.deptTotals[k]?.grossPay || 0), 0);
    const matchedAll = deptSumGross === payroll.summaryTotals.grossPay;
    return `<span class="pill ${matchedAll ? 'green' : 'danger'}">${matchedAll ? 'Rekonsiliasi Cocok' : 'Selisih Rekonsiliasi'}</span>`;
  };

  const renderUpahBodyHtml = () => {
    if (activeUpahTab === 'summary') {
      return `<div class="table-wrap">${buildSummaryTableHtml(payroll, { includeFillerRows: false })}</div>`;
    }
    if (['Support', 'Indoor', 'Outdoor', 'Radin'].includes(activeUpahTab)) {
      return `<div class="table-wrap">${buildDeptTableHtml(activeUpahTab, payroll, { includeFillerRows: false })}</div>`;
    }
    if (activeUpahTab === 'kurang_gaji') {
      const isP2 = win.halfPeriod === 'P2' || win.halfPeriod === 'FULL';
      return `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>NIK</th>
                <th>Nama Driver</th>
                <th class="num">Support (Rp)</th>
                <th class="num">Indoor (Rp)</th>
                <th class="num">Outdoor (Rp)</th>
                <th class="num">Radin (Rp)</th>
                <th class="num">Total Kekurangan Gaji Periode Lalu</th>
                <th class="num">BPJS (${isP2 ? 'Aktif' : 'Non BPJS'})</th>
              </tr>
            </thead>
            <tbody id="drv-adj-tbody">
              ${eligibleDrivers.map(d => {
                const adj = periodAdj[d.employee_no] || {};
                const bySec = adj.bySection || {};
                const sVal = Number(bySec.Support || 0);
                const iVal = Number(bySec.Indoor || 0);
                const oVal = Number(bySec.Outdoor || 0);
                const rVal = Number(bySec.Radin || 0);
                const totalSf = bySec && Object.keys(bySec).length ? (sVal + iVal + oVal + rVal) : Number(adj.priorShortfall || 0);
                const bpjsVal = adj.bpjsOverride !== undefined && adj.bpjsOverride !== ''
                  ? Number(adj.bpjsOverride)
                  : (isP2 ? state.settings.driver.bpjsDefaultAmount : 0);
                return `
                  <tr data-adj-nik="${esc(d.employee_no)}">
                    <td class="nowrap"><code>${esc(d.employee_no)}</code></td>
                    <td class="nowrap"><b>${esc(d.full_name)}</b></td>
                    <td class="num"><input type="number" class="input drv-sf-input" data-sec="Support" value="${sVal}" style="width:105px" aria-label="Kurang gaji Support ${esc(d.full_name)}"></td>
                    <td class="num"><input type="number" class="input drv-sf-input" data-sec="Indoor" value="${iVal}" style="width:105px" aria-label="Kurang gaji Indoor ${esc(d.full_name)}"></td>
                    <td class="num"><input type="number" class="input drv-sf-input" data-sec="Outdoor" value="${oVal}" style="width:105px" aria-label="Kurang gaji Outdoor ${esc(d.full_name)}"></td>
                    <td class="num"><input type="number" class="input drv-sf-input" data-sec="Radin" value="${rVal}" style="width:105px" aria-label="Kurang gaji Radin ${esc(d.full_name)}"></td>
                    <td class="num nowrap"><b>Rp ${totalSf.toLocaleString('id-ID')}</b></td>
                    <td class="num"><input type="number" class="input drv-bpjs-input" value="${bpjsVal}" style="width:115px" aria-label="BPJS ${esc(d.full_name)}"></td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    return `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Tanggal</th>
              <th>Driver</th>
              <th>Jam Kerja</th>
              <th class="num">Hadir</th>
              <th class="num">Lembur</th>
              <th class="num">Ekstra Meal</th>
              <th class="num">Upah</th>
              <th>Departemen</th>
            </tr>
          </thead>
          <tbody id="drv-audit-tbody"></tbody>
        </table>
      </div>
    `;
  };

  const renderAuditRowHtml = r => {
    const splitText = Object.values(r.bySection)
      .filter(s => s.presentDays > 0 || s.overtimeHours > 0)
      .map(s => `${s.code}: ${s.presentDays.toFixed(1)}h / OT ${s.overtimeHours}j`)
      .join(' · ');
    const dayPayTotal = r.metrics.normalPay + r.metrics.overtimePay + (r.metrics.ekstraMealPay || 0);
    return `
      <tr>
        <td class="nowrap" data-sort-value="${esc(r.work_date)}"><b>${esc(formatDmyDash(r.work_date))}</b>${r.isOvernight ? ' <span class="pill gold">Lewat Hari</span>' : ''}</td>
        <td class="nowrap"><b>${esc(r.driver_name)}</b></td>
        <td class="nowrap">${esc(r.effectiveIn || '-')} – ${esc(r.effectiveOut || '-')}</td>
        <td class="num">${fmtFixed1(r.metrics.presentDays)}</td>
        <td class="num">${fmtFixed1(r.metrics.overtimeHours)}</td>
        <td class="num nowrap">Rp ${(r.metrics.ekstraMealPay || 0).toLocaleString('id-ID')}</td>
        <td class="num nowrap"><b>Rp ${dayPayTotal.toLocaleString('id-ID')}</b></td>
        <td>${esc(splitText || '-')}</td>
      </tr>
    `;
  };

  const shownChecksheets = csFilterNik === 'ALL'
    ? payroll.checksheets
    : payroll.checksheets.filter(c => c.driver.employee_no === csFilterNik);

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Laporan Driver</h2>
          </div>
          <div class="ops-actions">
            <input type="month" id="drv-rep-month" class="input" value="${esc(monthKey)}" aria-label="Pilih bulan laporan driver">
            <select id="drv-rep-half" class="input" aria-label="Pilih periode payroll driver">
              <option value="P1" ${halfPeriod === 'P1' ? 'selected' : ''}>1 – 15 (Non BPJS)</option>
              <option value="P2" ${halfPeriod === 'P2' ? 'selected' : ''}>16 – Akhir Bulan (Pot. BPJS)</option>
              <option value="FULL" ${halfPeriod === 'FULL' ? 'selected' : ''}>1 – Akhir Bulan (Pot. BPJS)</option>
            </select>
            <button type="button" class="btn btn-secondary" id="drv-rep-xlsx">Download Excel</button>
            <button type="button" class="btn btn-primary" id="drv-rep-print-all">Print Semua</button>
          </div>
        </div>

        ${anomalies.length ? `
          <div class="ops-flash-banner ops-flash-error" role="alert">
            <b>Peringatan (${anomalies.length} Data Janggal):</b> Masih ada absensi driver belum diselesaikan di Attendance Management.
          </div>
        ` : ''}

        <div class="drv-report-cards">
          <button type="button" class="drv-report-card ${activeCard === 'upah' ? 'is-active' : ''}" data-card="upah">
            <div class="drv-report-card-title">1. Laporan Upah Driver</div>
          </button>
          <button type="button" class="drv-report-card ${activeCard === 'checksheet' ? 'is-active' : ''}" data-card="checksheet">
            <div class="drv-report-card-title">2. Time Check Sheet</div>
          </button>
        </div>
      </div>

      ${activeCard === 'upah' ? `
        <div class="card ops-card">
          <div class="drv-upah-toolbar">
            <div class="tab-bar" role="tablist">
              <button type="button" class="tab-btn ${activeUpahTab === 'summary' ? 'active' : ''}" data-upah-tab="summary">Summary</button>
              <button type="button" class="tab-btn ${activeUpahTab === 'Support' ? 'active' : ''}" data-upah-tab="Support">Support</button>
              <button type="button" class="tab-btn ${activeUpahTab === 'Indoor' ? 'active' : ''}" data-upah-tab="Indoor">Indoor</button>
              <button type="button" class="tab-btn ${activeUpahTab === 'Outdoor' ? 'active' : ''}" data-upah-tab="Outdoor">Outdoor</button>
              <button type="button" class="tab-btn ${activeUpahTab === 'Radin' ? 'active' : ''}" data-upah-tab="Radin">Radin</button>
              <button type="button" class="tab-btn ${activeUpahTab === 'kurang_gaji' ? 'active' : ''}" data-upah-tab="kurang_gaji">Kekurangan Gaji Periode Lalu &amp; BPJS</button>
              <button type="button" class="tab-btn ${activeUpahTab === 'audit' ? 'active' : ''}" data-upah-tab="audit">Audit</button>
            </div>
            <div class="ops-actions">${renderUpahActionHtml()}</div>
          </div>
          ${renderUpahBodyHtml()}
        </div>
      ` : `
        <div class="card ops-card">
          <div class="drv-upah-toolbar">
            <div></div>
            <div class="ops-actions">
              <select id="drv-cs-filter" class="input" aria-label="Filter sopir checksheet">
                <option value="ALL" ${csFilterNik === 'ALL' ? 'selected' : ''}>Semua Sopir (${payroll.checksheets.length})</option>
                ${payroll.checksheets.map(c => `<option value="${esc(c.driver.employee_no)}" ${csFilterNik === c.driver.employee_no ? 'selected' : ''}>${esc(c.driver.full_name)}</option>`).join('')}
              </select>
              <button type="button" class="btn btn-primary" id="drv-print-cs">Print Time Checksheet</button>
            </div>
          </div>
          <div class="cs-screen-grid">
            ${shownChecksheets.map(c => buildSingleChecksheetCardHtml(c, state.settings, { forPrint: false })).join('')}
          </div>
        </div>
      `}
    </div>
  `;

  if (activeCard === 'upah' && activeUpahTab === 'audit') {
    renderChunkedRows(
      host.querySelector('#drv-audit-tbody'),
      payroll.reconciliation.rows,
      renderAuditRowHtml,
      {
        initialCount: 25,
        chunkSize: 35,
        emptyHtml: '<tr><td colspan="8" class="empty">Belum ada aktivitas driver pada periode ini.</td></tr>'
      }
    );
  }

  host.querySelector('#drv-rep-month')?.addEventListener('change', e => {
    host.dataset.drvRepMonth = e.target.value || getLocalCurrentMonthKey();
    renderDriverReportsView(host, ctx, helpers);
  });
  host.querySelector('#drv-rep-half')?.addEventListener('change', e => {
    host.dataset.drvRepHalf = e.target.value || getCurrentDriverHalfPeriod();
    renderDriverReportsView(host, ctx, helpers);
  });
  const csFilterSel = host.querySelector('#drv-cs-filter');
  csFilterSel?.addEventListener('change', e => {
    host.dataset.drvCsFilter = e.target.value || 'ALL';
    renderDriverReportsView(host, ctx, helpers);
  });
  if (csFilterSel) enhanceSearchableSelect(csFilterSel, { placeholder: 'Cari / pilih sopir…' });

  host.querySelectorAll('.drv-report-card').forEach(btn => {
    btn.addEventListener('click', () => {
      host.dataset.drvRepCard = btn.dataset.card;
      renderDriverReportsView(host, ctx, helpers);
    });
  });

  host.querySelectorAll('[data-upah-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      host.dataset.drvUpahTab = btn.dataset.upahTab;
      renderDriverReportsView(host, ctx, helpers);
    });
  });

  host.querySelector('#drv-print-summary')?.addEventListener('click', () => {
    openDomPrintPreview({
      title: `Laporan Gaji Driver Summary — ${win.headerLabel}`,
      pagesHtml: buildSummaryPdfSheetHtml(payroll, state.settings),
      landscape: false
    });
  });

  host.querySelector('#drv-print-dept')?.addEventListener('click', btnEv => {
    const sec = btnEv.currentTarget.dataset.sec || 'Support';
    openDomPrintPreview({
      title: `Laporan Gaji Driver ${sec} — ${win.headerLabel}`,
      pagesHtml: buildDeptPdfSheetHtml(sec, payroll, state.settings),
      landscape: false
    });
  });

  host.querySelector('#drv-print-cs')?.addEventListener('click', () => {
    openDomPrintPreview({
      title: `Time Check Sheet Sopir — ${win.checksheetLabel}`,
      pagesHtml: buildChecksheetsPrintHtml(shownChecksheets, state.settings),
      landscape: true
    });
  });

  host.querySelector('#drv-rep-print-all')?.addEventListener('click', () => {
    const upahAll = [
      buildSummaryPdfSheetHtml(payroll, state.settings),
      ...['Support', 'Indoor', 'Outdoor', 'Radin'].map(sec => buildDeptPdfSheetHtml(sec, payroll, state.settings))
    ].join('');
    const csAll = buildChecksheetsPrintHtml(payroll.checksheets, state.settings);
    openDomPrintPreview({
      title: `Paket Lengkap Laporan Driver (${win.headerLabel})`,
      pagesHtml: `${upahAll}${csAll}`,
      landscape: true,
      mixed: true
    });
  });

  host.querySelector('#drv-rep-xlsx')?.addEventListener('click', async () => {
    const aoa = [
      ['NO', 'NAMA', 'NIK', 'UPAH PER BULAN', 'HADIR', 'LEMBUR', 'HADIR (RP)', 'LEMBUR (RP)', 'EKSTRA MEAL (RP)', 'KEKURANGAN GAJI PERIODE LALU', 'UPAH BRUTO', 'POT. BPJS', 'UPAH NETTO'],
      ...payroll.summaryRows.map((r, i) => [
        i + 1, r.driver_name, r.employee_no, r.monthlyWage, Number(r.presentDays.toFixed(1)), Number(r.overtimeHours.toFixed(1)),
        r.normalPay, r.overtimePay, r.ekstraMealPay || 0, r.priorShortfall, r.grossPay, r.bpjsDeduction, r.netPay
      ])
    ];
    await exportSheetXlsx(`Laporan_Upah_Driver_${win.periodKey}.xlsx`, 'Summary Upah', aoa);
  });

  host.querySelector('#drv-adj-save-all')?.addEventListener('click', async () => {
    const nextPeriodMap = { ...(state.driverAdjustments?.[win.periodKey] || {}) };
    const isP2 = win.halfPeriod === 'P2' || win.halfPeriod === 'FULL';
    const defaultBpjs = isP2 ? state.settings.driver.bpjsDefaultAmount : 0;

    host.querySelectorAll('tr[data-adj-nik]').forEach(tr => {
      const nik = tr.dataset.adjNik;
      const bySection = {};
      let sumSf = 0;
      tr.querySelectorAll('.drv-sf-input').forEach(inp => {
        const val = Math.round(Number(inp.value || 0));
        bySection[inp.dataset.sec] = val;
        sumSf += val;
      });
      const bpjsVal = Math.round(Number(tr.querySelector('.drv-bpjs-input')?.value ?? defaultBpjs));
      nextPeriodMap[nik] = {
        priorShortfall: sumSf,
        bySection,
        bpjsOverride: bpjsVal === defaultBpjs ? '' : bpjsVal
      };
    });

    const nextAllAdj = {
      ...(state.driverAdjustments || {}),
      [win.periodKey]: nextPeriodMap
    };
    state.driverAdjustments = nextAllAdj;

    if (ctx.isDemoMode) {
      saveDemoOpsState(state);
    } else {
      const { error } = await savePortalSettingsBatch(ctx.supabase, [{ key: DRIVER_ADJUSTMENTS_KEY, value: nextAllAdj }]);
      if (error) {
        showInlineBanner(host, `Gagal menyimpan penyesuaian kurang gaji: ${formatAppError(error, 'Periksa izin akses Supabase')}`, 'error');
        return;
      }
      if (typeof syncOpsStateCache === 'function') syncOpsStateCache(state, ctx);
      else invalidateOpsStateCache();
    }
    await renderDriverReportsView(host, ctx, helpers);
    showInlineBanner(host, `Penyesuaian Kekurangan Gaji Periode Lalu & BPJS periode ${win.periodKey} berhasil disimpan.`, 'ok');
  });
}

function buildStaffMealPrintColgroupHtml(dayCount = 7) {
  const safeDays = Math.max(1, Number(dayCount || 7));
  const dayPct = (45.5 / safeDays).toFixed(3);
  return `
    <colgroup>
      <col style="width:3.2%">
      <col style="width:17.3%">
      <col style="width:9.0%">
      ${Array.from({ length: safeDays }, () => `<col style="width:${dayPct}%">`).join('')}
      <col style="width:3.5%">
      <col style="width:7.0%">
      <col style="width:6.8%">
      <col style="width:7.7%">
    </colgroup>
  `;
}

export function buildStaffMealDeptPrintBlockHtml(dept, dayMeta = [], { showDeptHeader = true, settings = null } = {}) {
  const fmtCompactNum = val => Math.round(Number(val || 0)).toLocaleString('id-ID');
  const rows = Array.isArray(dept?.rows) ? dept.rows : [];
  const totalColsCount = 7 + dayMeta.length;
  const colgroupHtml = buildStaffMealPrintColgroupHtml(dayMeta.length);

  const offColDates = new Set();
  dayMeta.forEach((m, di) => {
    if (!m?.dateStr) return;
    if (m.isSunday || m.isHoliday || m.isOffDay) {
      offColDates.add(m.dateStr);
      return;
    }
    if (rows.length > 0) {
      let offCount = 0;
      for (const row of rows) {
        const d = row.days?.[di];
        if (d && (d.isOffDay || d.isSunday || d.isHoliday || String(d.attCode || '').trim().toUpperCase() === 'OFF')) {
          offCount++;
        }
      }
      if (offCount >= Math.max(1, Math.ceil(rows.length * 0.8))) {
        offColDates.add(m.dateStr);
      }
    }
  });

  const renderCompactThead = () => `
    <thead>
      <tr>
        <th>No</th>
        <th class="l">Nama</th>
        <th>NIK</th>
        ${dayMeta.map(m => {
          const isSunOrHol = Boolean(m.isSunday || m.isHoliday || m.isOffDay || offColDates.has(m.dateStr));
          return `
          <th class="${isSunOrHol ? 'stf-print-sun' : ''}">
            ${esc(m.dayShort)}<br><small>${String(m.dayNum).padStart(2, '0')}/${String(m.monthNum).padStart(2, '0')}</small>
          </th>
        `;
        }).join('')}
        <th class="num">Hr</th>
        <th class="num">Mkn</th>
        <th class="num">Eks</th>
        <th class="num">Tot</th>
      </tr>
    </thead>
  `;

  const renderStaffRow = (r, displayNo) => {
    const exBadge = r.mealException
      ? (r.mealException.mode === 'custom_amount'
          ? ` <small>(${fmtCompactNum(r.mealException.weekdayAmount)}/${fmtCompactNum(r.mealException.saturdayAmount)})</small>`
          : ' <small>(Rp 0)</small>')
      : '';
    return `
      <tr>
        <td>${displayNo}</td>
        <td class="l"><b>${esc(r.employee_name)}</b>${exBadge}</td>
        <td class="nik">${esc(r.employee_no)}</td>
        ${(r.days || []).map(d => {
          const isOffCell = Boolean(
            d.isOffDay ||
            d.isSunday ||
            d.isHoliday ||
            offColDates.has(d.work_date) ||
            String(d.attCode || '').trim().toUpperCase() === 'OFF'
          );
          const bgCls = isOffCell ? 'stf-print-sun' : '';
          if (isOffCell) {
            return `<td class="${bgCls}">OFF</td>`;
          }
          const badgeText = formatStaffMealCellBadge(d, settings);
          const tapHint = d.check_in || d.check_out
            ? `<div class="stf-p-tap">${esc((d.check_in || '--:--').slice(0, 5))}${d.check_out ? `–${esc(d.check_out.slice(0, 5))}` : ''}</div>`
            : '';
          return `<td class="${bgCls}"><b>${esc(badgeText)}</b>${tapHint}</td>`;
        }).join('')}
        <td class="num"><b>${r.totalEligibleDays || 0}</b></td>
        <td class="num">${fmtCompactNum(r.totalAmount)}</td>
        <td class="num">${fmtCompactNum(r.totalEkstraMealAmount || 0)}</td>
        <td class="num"><b>${fmtCompactNum(r.totalCombinedAmount ?? r.totalAmount)}</b></td>
      </tr>
    `;
  };

  const renderEmptyFillerRows = count => Array.from({ length: count }, () => `
    <tr class="stf-print-empty-row">
      ${Array.from({ length: totalColsCount }, () => '<td>&nbsp;</td>').join('')}
    </tr>
  `).join('');

  const mid = Math.ceil(rows.length / 2);
  const leftRows = rows.slice(0, mid);
  const rightRows = rows.slice(mid);
  const pairHeight = Math.max(leftRows.length, 1);
  const leftPad = Math.max(0, pairHeight - leftRows.length);
  const rightPad = Math.max(0, pairHeight - rightRows.length);

  const subtotalTfootHtml = `
    <tfoot>
      <tr class="stf-print-dept-sub">
        <th colspan="${3 + dayMeta.length}" class="l">SUBTOTAL ${esc(dept?.department || '')}</th>
        <th class="num">${dept?.totalEligibleDays || 0}</th>
        <th class="num">${fmtCompactNum(dept?.totalAmount)}</th>
        <th class="num">${fmtCompactNum(dept?.totalEkstraMealAmount || 0)}</th>
        <th class="num">${fmtCompactNum(dept?.totalCombinedAmount ?? dept?.totalAmount)}</th>
      </tr>
    </tfoot>
  `;

  return `
    <div class="stf-print-dept-block">
      ${showDeptHeader ? `<div class="stf-print-dept-sep">DEPARTEMEN: ${esc(dept?.department || '')}</div>` : ''}
      <div class="stf-print-split-grid">
        <table class="stf-print-table stf-print-table-global stf-print-table-ultra">
          ${colgroupHtml}
          ${renderCompactThead()}
          <tbody>
            ${leftRows.map((r, i) => renderStaffRow(r, i + 1)).join('')}
            ${renderEmptyFillerRows(leftPad)}
          </tbody>
        </table>
        <table class="stf-print-table stf-print-table-global stf-print-table-ultra">
          ${colgroupHtml}
          ${renderCompactThead()}
          <tbody>
            ${rightRows.map((r, i) => renderStaffRow(r, mid + i + 1)).join('')}
            ${renderEmptyFillerRows(rightPad)}
          </tbody>
          ${subtotalTfootHtml}
        </table>
      </div>
    </div>
  `;
}

export function buildStaffMealGlobalPrintSheetHtml({
  mealRep,
  groupedMeal,
  settings,
  companyLabel = 'PT. MITRA BINAMANDIRI MAKMUR'
} = {}) {
  const fmtIdrLocal = val => `Rp ${Math.round(Number(val || 0)).toLocaleString('id-ID')}`;
  const drvCfg = settings?.driver || {};
  const stfSig = drvCfg.signatories?.staffReport || drvCfg.signatories?.summary || {
    leftLabel: 'Dibuat oleh,',
    leftName: 'Ayuk Nur Khotifah',
    leftTitle: 'HR & GA Admin',
    rightLabel: 'Mengetahui / Menyetujui,',
    rightName: 'Samsul Hariyadi',
    rightTitle: 'HR & GA Manager'
  };
  const loc = drvCfg.reportLocationLabel || 'PASURUAN';
  const dayMeta = Array.isArray(mealRep?.window?.dayMeta) ? mealRep.window.dayMeta : [];
  const departments = Array.isArray(groupedMeal?.departments) ? groupedMeal.departments : [];

  const mainBodyHtml = !departments.length
    ? `
      <table class="stf-print-table stf-print-table-global stf-print-table-ultra">
        <tbody><tr><td class="empty">Tidak ada data staff.</td></tr></tbody>
      </table>
    `
    : `
      ${departments.map((dept, deptIdx) => `
        ${deptIdx > 0 ? '<div class="stf-print-dept-gap-block"><div class="stf-print-dept-gap"></div></div>' : ''}
        ${buildStaffMealDeptPrintBlockHtml(dept, dayMeta, { showDeptHeader: true, settings })}
      `).join('')}
      <table class="stf-print-table stf-print-table-ultra stf-print-grand-table">
        <tbody>
          <tr>
            <th class="l" style="width:44%">GRAND TOTAL (GLOBAL)</th>
            <th class="num" style="width:12%">Hari Layak: ${mealRep?.grandTotalEligibleDays || 0}</th>
            <th class="num" style="width:15%">Uang Makan: ${fmtIdrLocal(mealRep?.grandTotalAmount)}</th>
            <th class="num" style="width:14%">Ekstra Meal: ${fmtIdrLocal(mealRep?.grandTotalEkstraMealAmount || 0)}</th>
            <th class="num" style="width:15%">Total: ${fmtIdrLocal(mealRep?.grandTotalCombinedAmount ?? mealRep?.grandTotalAmount)}</th>
          </tr>
        </tbody>
      </table>
    `;

  return `
    <div class="stf-pdf-sheet pkwt-print-sheet stf-pdf-sheet-compact">
      <div class="drv-pdf-header">
        <div>${esc(companyLabel)}</div>
        <div>REPORT UANG MAKAN &amp; EKSTRA MEAL STAFF (GLOBAL)</div>
        <div class="drv-pdf-header-line"><span class="drv-pdf-header-lbl">PERIODE</span>: ${esc(mealRep?.window?.label || '')}</div>
      </div>
      ${mainBodyHtml}
      ${renderTwoSignatoriesHtml(stfSig, loc, (mealRep?.window?.endDate && /^\d{4}-\d{2}-\d{2}$/.test(mealRep.window.endDate)) ? mealRep.window.endDate.split('-').reverse().join('-') : (mealRep?.window?.endDate || ''))}
    </div>
  `;
}

export { CHECKSHEET_TIME_SLOTS };
