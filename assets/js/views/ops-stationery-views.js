// Operational Stationery & ATK Views: Batch Movement Input, Report ATK 4-in-1,
// Purchase Plan Suggestion + Purchase Requisition Workflow, Material Management, and Import Actions
import { DEFAULT_OPS_SETTINGS } from '../ops-settings-logic.js?v=20261124-hrga-workspace-22';
import { compactNik } from '../attendance-logic.js?v=20261124-hrga-workspace-22';
import {
  paginateRows,
  getLocalTodayIso,
  getLocalCurrentMonthKey,
  isRootAdminAccount,
  formatDmyDash
} from '../workspace-logic.js?v=20261124-hrga-workspace-22';
import {
  formatAppError,
  savePortalSettingsBatch,
  enhanceSearchableSelect,
  renderChunkedRows
} from '../common.js?v=20261124-hrga-workspace-22';
import { recordWorkspaceActivity } from '../activity-log.js?v=20261124-hrga-workspace-22';
import {
  OPS_SETTINGS_KEY,
  STATIONERY_PLAN_MANUAL_KEY,
  STATIONERY_PR_DRAFTS_KEY,
  STATIONERY_STOCK_DRAFTS_KEY,
  STATIONERY_DEPTS_KEY,
  STATIONERY_MATERIAL_META_KEY,
  ATK_STOCK_CLEANUP_KEY,
  buildFallbackStationeryDepts,
  loadStationeryLogicModule,
  loadDriverReportsModule,
  loadOpsState,
  invalidateOpsStateCache,
  saveDemoOpsState,
  syncOpsStateCache,
  getAllKnownEmployees,
  saveStoredPlanManual,
  saveStoredPrDrafts,
  saveStoredStockDrafts,
  saveStoredDepartments,
  saveStoredMaterialMeta,
  extractMaterialMetaMap,
  toSqlStationeryItemRow,
  buildOpsPaginationHtml,
  bindOpsPagination,
  esc,
  showInlineBanner,
  openPrintHtml,
  exportSheetXlsx,
  exportMultiSheetAoaXlsx,
  getOpsDataRevision
} from './ops-core.js?v=20261124-hrga-workspace-22';

const _atkOrdersMemo = new Map();
const _atkReportMemo = new Map();
const _atkPeriodikMemo = new Map();
const _atkPlanMemo = new Map();

function getOrdersMemoized({ movements, drafts, settings, normalizeStationeryOrders }) {
  const key = `${getOpsDataRevision()}|${movements?.length || 0}|${drafts?.length || 0}`;
  if (_atkOrdersMemo.has(key)) return _atkOrdersMemo.get(key);
  const res = normalizeStationeryOrders({ movements, drafts, settings });
  if (_atkOrdersMemo.size > 8) _atkOrdersMemo.clear();
  _atkOrdersMemo.set(key, res);
  return res;
}

function getStationeryReportMemoized({ normalizedItems, ledger, monthKey, settings, buildStationeryReports }) {
  const key = `${getOpsDataRevision()}|${monthKey}|${normalizedItems?.length || 0}|${ledger?.length || 0}`;
  if (_atkReportMemo.has(key)) return _atkReportMemo.get(key);
  const res = buildStationeryReports({ items: normalizedItems, ledger, monthKey, settings });
  if (_atkReportMemo.size > 16) _atkReportMemo.clear();
  _atkReportMemo.set(key, res);
  return res;
}

function getStationeryPlanMemoized({ items, ledger, purchasePeriod, manualOverrides, settings, buildPurchasePlanSuggestions, canMemoize = true }) {
  const key = `${getOpsDataRevision()}|${purchasePeriod}|${items?.length || 0}|${ledger?.length || 0}|${settings?.stationery?.purchaseHorizon || ''}`;
  if (canMemoize && _atkPlanMemo.has(key)) return _atkPlanMemo.get(key);
  const res = buildPurchasePlanSuggestions({
    items,
    ledger,
    purchasePeriod,
    referenceDate: new Date(),
    manualOverrides,
    settings
  });
  if (canMemoize) {
    if (_atkPlanMemo.size > 12) _atkPlanMemo.clear();
    _atkPlanMemo.set(key, res);
  }
  return res;
}

export async function renderStationeryInputView(host, ctx) {
  const [state, {
    normalizeStationeryItems,
    normalizeStationeryOrders,
    flattenStationeryOrderLines,
    filterStationeryOrders,
    filterStationeryOrderLines,
    deleteStationeryOrderFromDataset,
    reversePostedOrderStockEffect,
    generateOrderBarangNumber,
    resolveCanonicalSloc,
    applyStationeryBatchTransactions
  }] = await Promise.all([
    loadOpsState(ctx, false, { domain: 'stationery' }),
    loadStationeryLogicModule()
  ]);
  const departments = state.stationeryDepartments?.length
    ? state.stationeryDepartments
    : buildFallbackStationeryDepts([], state.settings.stationery.canonicalSlocs);
  const items = normalizeStationeryItems(state.stationeryItems || []);
  const itemById = new Map(items.map(it => [it.id, it]));
  const todayIso = getLocalTodayIso();
  const isRootAdmin = Boolean(ctx?.profile?.isRootAdmin || isRootAdminAccount(ctx?.profile || {}));
  const activeCard = host.dataset.atkInputCard === 'lines' ? 'lines' : 'orders';
  let mvSearchQuery = host.dataset.atkMvSearch || '';
  let linesSearchQuery = host.dataset.atkLinesSearch || '';

  document.getElementById('ops-atk-modal')?.remove();
  document.getElementById('ops-atk-edit-modal')?.remove();
  document.getElementById('ops-atk-detail-modal')?.remove();

  const persistStockDrafts = async drafts => {
    const cleanList = Array.isArray(drafts) ? drafts : [];
    state.stationeryStockDrafts = cleanList;
    saveStoredStockDrafts(cleanList);
    if (ctx.isDemoMode || !ctx.supabase) {
      saveDemoOpsState(state);
      return;
    }
    await savePortalSettingsBatch(ctx.supabase, [
      { key: STATIONERY_STOCK_DRAFTS_KEY, value: cleanList }
    ]);
    syncOpsStateCache(state, ctx);
  };

  const allOrders = getOrdersMemoized({
    movements: state.stationeryMovements,
    drafts: state.stationeryStockDrafts,
    settings: state.settings,
    normalizeStationeryOrders
  });
  const orderByKey = new Map(allOrders.map(ord => [ord.key, ord]));
  const totalLineCount = allOrders.reduce((s, ord) => s + Number(ord.item_count || ord.lines?.length || 0), 0);
  const allOrderLines = activeCard === 'lines' ? flattenStationeryOrderLines(allOrders, state.settings) : null;

  const renderOrderRowHtml = ord => {
    const isDraft = ord.status === 'draft';
    const statusBadge = isDraft
      ? '<span class="pill gold">draft</span>'
      : '<span class="pill green">posted</span>';
    const editBtnHtml = isDraft
      ? `<button type="button" class="btn btn-sm btn-secondary ops-atk-order-edit" data-order-key="${esc(ord.key)}">Edit</button>`
      : '';
    const unpostBtnHtml = (!isDraft && isRootAdmin)
      ? `<button type="button" class="btn btn-sm btn-secondary ops-atk-order-unpost" data-order-key="${esc(ord.key)}">Unpost</button>`
      : '';
    const deleteBtnHtml = isDraft
      ? `<button type="button" class="btn btn-sm btn-danger ops-atk-order-delete" data-order-key="${esc(ord.key)}">Hapus</button>`
      : '';
    return `
      <tr data-order-key="${esc(ord.key)}" class="emp-row-clickable">
        <td class="nowrap"><code>${esc(ord.order_no)}</code></td>
        <td class="nowrap" data-sort-value="${esc(ord.tx_date || '')}">${esc(formatDmyDash(ord.tx_date))}</td>
        <td class="nowrap"><b>${esc(ord.department)}</b></td>
        <td class="num nowrap"><b>${ord.item_count}</b> item</td>
        <td class="c nowrap">${statusBadge}</td>
        <td class="nowrap">
          <div class="row-actions">
            ${editBtnHtml}
            ${unpostBtnHtml}
            <button type="button" class="btn btn-sm btn-secondary ops-atk-order-view" data-order-key="${esc(ord.key)}">Detail</button>
            ${deleteBtnHtml}
          </div>
        </td>
      </tr>
    `;
  };

  const renderLineRowHtml = ln => {
    const typePillCls = ln.tx_type === 'IN' ? 'teal' : (ln.tx_type === 'ADJUSTMENT' ? 'muted' : 'gold');
    const statusBadge = ln.status === 'draft'
      ? '<span class="pill gold">draft</span>'
      : '<span class="pill green">posted</span>';
    return `
      <tr data-order-key="${esc(ln.order_key)}" class="emp-row-clickable">
        <td class="nowrap">${esc(formatDmyDash(ln.tx_date))}</td>
        <td class="nowrap"><span class="pill ${typePillCls}">${esc(ln.type_label)}</span></td>
        <td class="nowrap"><b>${esc(ln.department)}</b></td>
        <td><b>${esc(ln.item_name)}</b></td>
        <td class="num nowrap"><b>${ln.qty}</b></td>
        <td class="c nowrap">${esc(ln.unit || '-')}</td>
        <td>${esc(ln.notes || '-')}</td>
        <td class="c nowrap">${statusBadge}</td>
      </tr>
    `;
  };

  const filteredOrders = activeCard === 'orders' ? filterStationeryOrders(allOrders, mvSearchQuery) : [];
  const filteredLines = activeCard === 'lines' ? filterStationeryOrderLines(allOrderLines, linesSearchQuery) : [];

  const activeBodyCardHtml = activeCard === 'orders'
    ? `
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h3>Order Barang (<span id="ops-atk-mv-count">${filteredOrders.length}</span>)</h3>
          </div>
          <div class="ops-actions">
            <input id="ops-atk-mv-search" type="search" class="input" value="${esc(mvSearchQuery)}" placeholder="Cari nomor order, tanggal, departemen, status, item..." aria-label="Cari order barang">
          </div>
        </div>
        <div class="table-wrap atk-grid-wrap" style="margin-top:12px">
          <table class="atk-grid-table">
            <thead>
              <tr>
                <th>Nomor Order Barang</th>
                <th>Tanggal</th>
                <th>Departemen</th>
                <th class="num">Jumlah Item</th>
                <th class="c">Status</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody id="ops-atk-mv-tbody"></tbody>
          </table>
        </div>
      </div>
    `
    : `
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h3>Rincian Barang (<span id="ops-atk-lines-count">${filteredLines.length}</span>)</h3>
          </div>
          <div class="ops-actions">
            <input id="ops-atk-lines-search" type="search" class="input" value="${esc(linesSearchQuery)}" placeholder="Cari tanggal, type, departemen, item, status..." aria-label="Cari rincian barang">
          </div>
        </div>
        <div class="table-wrap atk-grid-wrap" style="margin-top:12px">
          <table class="atk-grid-table">
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Type</th>
                <th>Departemen</th>
                <th>Item</th>
                <th class="num">Qty</th>
                <th class="c">Satuan</th>
                <th>Keterangan</th>
                <th class="c">Status</th>
              </tr>
            </thead>
            <tbody id="ops-atk-lines-tbody"></tbody>
          </table>
        </div>
      </div>
    `;

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Stock Movement Input</h2>
          </div>
          <div class="ops-actions">
            <button type="button" class="btn btn-primary" id="ops-atk-open-modal">+ Tambah Transaksi</button>
          </div>
        </div>
        <div class="drv-report-cards" role="tablist" aria-label="Pilih tampilan Stock Movement">
          <button type="button" class="drv-report-card ${activeCard === 'orders' ? 'is-active' : ''}" data-atk-input-card="orders" role="tab" aria-selected="${activeCard === 'orders'}">
            <div class="drv-report-card-title">1. Order Barang (${allOrders.length})</div>
          </button>
          <button type="button" class="drv-report-card ${activeCard === 'lines' ? 'is-active' : ''}" data-atk-input-card="lines" role="tab" aria-selected="${activeCard === 'lines'}">
            <div class="drv-report-card-title">2. Rincian Barang (${totalLineCount})</div>
          </button>
        </div>
      </div>

      ${activeBodyCardHtml}
    </div>
  `;

  host.querySelectorAll('[data-atk-input-card]').forEach(btn => {
    btn.addEventListener('click', () => {
      host.dataset.atkInputCard = btn.dataset.atkInputCard || 'orders';
      renderStationeryInputView(host, ctx);
    });
  });

  const mvTbody = host.querySelector('#ops-atk-mv-tbody');
  const mvCountEl = host.querySelector('#ops-atk-mv-count');
  const paintOrdersBody = list => renderChunkedRows(mvTbody, list, renderOrderRowHtml, {
    initialCount: 25,
    chunkSize: 35,
    emptyHtml: `<tr><td colspan="6" class="empty">${mvSearchQuery.trim() ? 'Tidak ada order yang cocok dengan pencarian.' : 'Belum ada Order Barang.'}</td></tr>`
  });
  if (mvTbody) paintOrdersBody(filteredOrders);

  let mvSearchTimer = null;
  host.querySelector('#ops-atk-mv-search')?.addEventListener('input', e => {
    mvSearchQuery = e.target.value || '';
    host.dataset.atkMvSearch = mvSearchQuery;
    clearTimeout(mvSearchTimer);
    mvSearchTimer = setTimeout(() => {
      const nextFiltered = filterStationeryOrders(allOrders, mvSearchQuery);
      paintOrdersBody(nextFiltered);
      if (mvCountEl) mvCountEl.textContent = String(nextFiltered.length);
    }, 120);
  });

  const linesTbody = host.querySelector('#ops-atk-lines-tbody');
  const linesCountEl = host.querySelector('#ops-atk-lines-count');
  const paintLinesBody = list => renderChunkedRows(linesTbody, list, renderLineRowHtml, {
    initialCount: 25,
    chunkSize: 35,
    emptyHtml: `<tr><td colspan="8" class="empty">${linesSearchQuery.trim() ? 'Tidak ada rincian barang yang cocok dengan pencarian.' : 'Belum ada rincian barang.'}</td></tr>`
  });
  if (linesTbody) paintLinesBody(filteredLines);

  let linesSearchTimer = null;
  host.querySelector('#ops-atk-lines-search')?.addEventListener('input', e => {
    linesSearchQuery = e.target.value || '';
    host.dataset.atkLinesSearch = linesSearchQuery;
    clearTimeout(linesSearchTimer);
    linesSearchTimer = setTimeout(() => {
      const nextLines = filterStationeryOrderLines(allOrderLines || [], linesSearchQuery);
      paintLinesBody(nextLines);
      if (linesCountEl) linesCountEl.textContent = String(nextLines.length);
    }, 120);
  });

  const openOrderDetailModal = ord => {
    if (!ord) return;
    document.getElementById('ops-atk-detail-modal')?.remove();
    const isDraft = ord.status === 'draft';
    const modal = document.createElement('div');
    modal.id = 'ops-atk-detail-modal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <section class="employee-modal-card ops-modal-wide" role="dialog" aria-modal="true" aria-labelledby="ops-atk-detail-title">
        <div class="employee-modal-head">
          <div>
            <small>${esc(ord.order_no)} · ${esc(formatDmyDash(ord.tx_date))} · ${esc(ord.department)}</small>
            <h2 id="ops-atk-detail-title">Detail Order Barang (${ord.item_count} item · ${esc(ord.status)})</h2>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-atk-detail-close" aria-label="Tutup">×</button>
        </div>
        <div class="table-wrap ops-modal-scroll" style="margin-top:10px">
          <table class="data-table">
            <thead>
              <tr>
                <th>No</th>
                <th>Kode</th>
                <th>Item</th>
                <th>Type</th>
                <th class="num">Qty</th>
                <th>Satuan</th>
                <th>Keterangan</th>
              </tr>
            </thead>
            <tbody>
              ${(ord.lines || []).map((l, idx) => {
                const txT = String(l.tx_type || ord.tx_type || 'OUT').toUpperCase();
                const typeLabel = txT === 'IN' ? 'Barang Masuk' : (txT === 'ADJUSTMENT' ? 'Penyesuaian' : 'Barang Keluar');
                return `<tr>
                  <td class="num">${idx + 1}</td>
                  <td><code>${esc(l.item_code || '-')}</code></td>
                  <td><b>${esc(l.item_name || '-')}</b></td>
                  <td>${esc(typeLabel)}</td>
                  <td class="num"><b>${Math.abs(Number(l.qty || 0))}</b></td>
                  <td>${esc(l.unit || '-')}</td>
                  <td>${esc(l.notes || '-')}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap">
          ${isDraft ? '<button type="button" class="btn btn-danger" id="ops-atk-detail-delete">Hapus</button>' : ''}
          ${isDraft ? `<button type="button" class="btn btn-primary" id="ops-atk-detail-edit">Edit Draft</button>` : ''}
          ${(!isDraft && isRootAdmin) ? `<button type="button" class="btn btn-secondary" id="ops-atk-detail-unpost">Unpost</button>` : ''}
          <button type="button" class="btn btn-secondary" id="ops-atk-detail-ok">Tutup</button>
        </div>
      </section>
    `;
    document.body.appendChild(modal);
    const closeDetail = () => {
      document.removeEventListener('keydown', onEscDetail);
      modal.remove();
    };
    const onEscDetail = e => { if (e.key === 'Escape') closeDetail(); };
    document.addEventListener('keydown', onEscDetail);
    modal.addEventListener('click', e => { if (e.target === modal) closeDetail(); });
    modal.querySelector('#ops-atk-detail-close')?.addEventListener('click', closeDetail);
    modal.querySelector('#ops-atk-detail-ok')?.addEventListener('click', closeDetail);
    modal.querySelector('#ops-atk-detail-delete')?.addEventListener('click', async () => {
      closeDetail();
      await triggerOrderDelete(ord);
    });
    modal.querySelector('#ops-atk-detail-edit')?.addEventListener('click', () => {
      closeDetail();
      openTransactionModal(ord);
    });
    modal.querySelector('#ops-atk-detail-unpost')?.addEventListener('click', async () => {
      closeDetail();
      await triggerOrderUnpost(ord);
    });
  };

  const triggerOrderDelete = async ord => {
    if (!ord || ord.status !== 'draft') return;
    const { openConfirmDialog } = await import('../admin-modals.js?v=20261124-hrga-workspace-22');
    const confirmed = await openConfirmDialog({
      title: `Hapus Order ${ord.order_no}`,
      message: `Hapus draft order ${ord.order_no} (${formatDmyDash(ord.tx_date)} · ${ord.department}, ${ord.item_count} item)? Tindakan ini tidak dapat dibatalkan.`,
      confirmLabel: 'Hapus',
      cancelLabel: 'Batal',
      danger: true
    });
    if (!confirmed) return;

    try {
      const result = deleteStationeryOrderFromDataset({
        items: state.stationeryItems,
        ledger: state.stationeryMovements,
        drafts: state.stationeryStockDrafts,
        order: ord,
        settings: state.settings
      });

      if (!ctx.isDemoMode && ctx.supabase && result.status === 'posted') {
        if (result.removedMovementIds.length) {
          const { error: delErr } = await ctx.supabase
            .from('stationery_movements')
            .delete()
            .in('id', result.removedMovementIds);
          if (delErr) throw delErr;
        }
        const nowIso = new Date().toISOString();
        const updResults = await Promise.all(
          (result.itemUpdates || []).map(itemUpd =>
            ctx.supabase
              .from('stationery_items')
              .update({
                current_stock: itemUpd.current_stock,
                updated_at: nowIso
              })
              .eq('id', itemUpd.id)
          )
        );
        const firstErr = updResults.find(r => r?.error)?.error;
        if (firstErr) throw firstErr;
      }

      state.stationeryItems = result.items;
      state.stationeryMovements = result.ledger;
      await persistStockDrafts(result.drafts);
      syncOpsStateCache(state, ctx);
      void recordWorkspaceActivity(ctx, {
        module: 'stationery',
        action: 'delete_stock_order',
        status: 'success',
        target_type: 'stock_order',
        target_id: String(ord.order_no || ord.id || ''),
        summary: `Hapus order ATK ${ord.order_no || ''}`,
        details: { department: ord.department, status: ord.status, item_count: ord.item_count || 0 }
      });
      await renderStationeryInputView(host, ctx);
      showInlineBanner(host, `Order ${ord.order_no} berhasil dihapus.`, 'ok');
    } catch (err) {
      void recordWorkspaceActivity(ctx, {
        module: 'stationery',
        action: 'delete_stock_order',
        status: 'failed',
        target_type: 'stock_order',
        target_id: String(ord.order_no || ord.id || ''),
        summary: `Gagal hapus order ATK ${ord.order_no || ''}`,
        error_message: formatAppError(err, 'Gagal menghapus order ATK.')
      });
      showInlineBanner(host, formatAppError(err, `Gagal menghapus order ${ord.order_no}.`), 'error');
    }
  };

  const triggerOrderUnpost = async ord => {
    if (!isRootAdmin || !ord || ord.status !== 'posted') return;
    const { openConfirmDialog } = await import('../admin-modals.js?v=20261124-hrga-workspace-22');
    const confirmed = await openConfirmDialog({
      title: `Unpost Order ${ord.order_no}`,
      message: `Unpost ${ord.order_no} (${formatDmyDash(ord.tx_date)} · ${ord.department}, ${ord.item_count} item)? Stok akan dikembalikan dan order berubah menjadi Draft agar bisa diedit.`,
      confirmLabel: 'Unpost',
      danger: false
    });
    if (!confirmed) return;

    try {
      const reversed = reversePostedOrderStockEffect({
        items: state.stationeryItems,
        ledger: state.stationeryMovements,
        order: ord,
        settings: state.settings
      });

      if (ctx.isDemoMode || !ctx.supabase) {
        state.stationeryItems = reversed.items;
        state.stationeryMovements = reversed.ledger;
        const nextDrafts = [
          reversed.draftOrder,
          ...(state.stationeryStockDrafts || []).filter(d => String(d.order_no || '') !== String(ord.order_no || ''))
        ];
        await persistStockDrafts(nextDrafts);
      } else {
        if (reversed.removedMovementIds.length) {
          const { error: delErr } = await ctx.supabase
            .from('stationery_movements')
            .delete()
            .in('id', reversed.removedMovementIds);
          if (delErr) throw delErr;
        }
        const nowIso = new Date().toISOString();
        const updResults = await Promise.all(
          (reversed.itemUpdates || []).map(itemUpd =>
            ctx.supabase
              .from('stationery_items')
              .update({
                current_stock: itemUpd.current_stock,
                updated_at: nowIso
              })
              .eq('id', itemUpd.id)
          )
        );
        const firstErr = updResults.find(r => r?.error)?.error;
        if (firstErr) throw firstErr;
        state.stationeryItems = reversed.items;
        state.stationeryMovements = reversed.ledger;
        const nextDrafts = [
          reversed.draftOrder,
          ...(state.stationeryStockDrafts || []).filter(d => String(d.order_no || '') !== String(ord.order_no || ''))
        ];
        await persistStockDrafts(nextDrafts);
      }
      void recordWorkspaceActivity(ctx, {
        module: 'stationery',
        action: 'unpost_stock_order',
        status: 'success',
        target_type: 'stock_order',
        target_id: String(ord.order_no || ''),
        summary: `Unpost order ATK ${ord.order_no || ''} menjadi Draft`,
        details: { department: ord.department, item_count: ord.item_count || 0 }
      });
      await renderStationeryInputView(host, ctx);
      showInlineBanner(host, `Order ${ord.order_no} di-unpost menjadi Draft.`, 'ok');
    } catch (err) {
      void recordWorkspaceActivity(ctx, {
        module: 'stationery',
        action: 'unpost_stock_order',
        status: 'failed',
        target_type: 'stock_order',
        target_id: String(ord.order_no || ''),
        summary: `Gagal unpost order ATK ${ord.order_no || ''}`,
        error_message: formatAppError(err, 'Gagal unpost order ATK.')
      });
      showInlineBanner(host, formatAppError(err, `Gagal unpost order ${ord.order_no}.`), 'error');
    }
  };

  const openTransactionModal = (existingDraft = null) => {
    document.getElementById('ops-atk-modal')?.remove();
    const isEditingDraft = Boolean(existingDraft && existingDraft.status === 'draft');
    const draftDate = isEditingDraft ? (existingDraft.tx_date || todayIso) : todayIso;
    const draftType = isEditingDraft && existingDraft.tx_type === 'IN' ? 'IN' : 'OUT';
    const draftDept = isEditingDraft ? (existingDraft.department || 'HR GA') : (departments[0]?.name || 'HR GA');
    const allExistingOrderNos = allOrders.map(o => o.order_no);
    const modalOrderNo = isEditingDraft
      ? existingDraft.order_no
      : generateOrderBarangNumber(draftDate, allExistingOrderNos);

    const indexedItems = items.map(it => ({
      it,
      codeLc: String(it.item_code || '').toLowerCase(),
      nameLc: String(it.item_name || '').toLowerCase(),
      label: `${it.item_code} — ${it.item_name}`
    }));

    const buildBatchRowHtml = (idx, prefill = null) => {
      const matchedItem = prefill?.item_id ? itemById.get(prefill.item_id) : null;
      const itemLabel = matchedItem
        ? `${matchedItem.item_code} — ${matchedItem.item_name}`
        : (prefill?.item_name ? `${prefill.item_code || ''} — ${prefill.item_name}`.trim() : '');
      const unitLabel = matchedItem?.unit || prefill?.unit || '-';
      const qtyVal = prefill?.qty ? Math.abs(Number(prefill.qty)) : '';
      return `
      <tr class="atk-batch-row">
        <td class="num">${idx + 1}</td>
        <td>
          <div class="atk-combo-wrap">
            <input type="hidden" class="atk-batch-item" value="${esc(matchedItem?.id || prefill?.item_id || '')}">
            <input type="text" class="input atk-batch-search" value="${esc(itemLabel)}" data-committed-label="${esc(itemLabel)}" placeholder="Ketik kode atau nama item..." autocomplete="off" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-label="Cari item ATK baris ${idx + 1}">
          </div>
        </td>
        <td>
          <input type="number" min="1" step="1" class="input atk-batch-qty" value="${esc(qtyVal)}" placeholder="0" aria-label="Qty baris ${idx + 1}">
        </td>
        <td class="atk-batch-unit-cell"><span class="pill atk-batch-unit">${esc(unitLabel)}</span></td>
        <td>
          <input type="text" class="input atk-batch-notes" value="${esc(prefill?.notes || '')}" placeholder="Keterangan opsional" aria-label="Keterangan baris ${idx + 1}">
        </td>
        <td>
          <button type="button" class="btn btn-sm btn-secondary atk-batch-del">Hapus</button>
        </td>
      </tr>
    `;
    };

    const initialLines = isEditingDraft && Array.isArray(existingDraft.lines) && existingDraft.lines.length
      ? existingDraft.lines
      : [];
    const totalRowCount = Math.max(10, initialLines.length + 2);
    const initialRowsHtml = Array.from({ length: totalRowCount }, (_, idx) => buildBatchRowHtml(idx, initialLines[idx] || null)).join('');

    const modal = document.createElement('div');
    modal.id = 'ops-atk-modal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <section class="employee-modal-card ops-modal-wide" role="dialog" aria-modal="true" aria-labelledby="ops-atk-modal-title">
        <div class="employee-modal-head">
          <div>
            <small>STATIONERY &amp; ATK · NOMOR ORDER: <strong id="ops-atk-order-badge">${esc(modalOrderNo)}</strong>${isEditingDraft ? ' (DRAFT)' : ''}</small>
            <h2 id="ops-atk-modal-title">${isEditingDraft ? `Edit Draft Order · ${esc(modalOrderNo)}` : 'Tambah Transaksi Stock Movement'}</h2>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-atk-modal-close" aria-label="Tutup">×</button>
        </div>

        <div class="ops-form-grid">
          <label class="ops-field"><span>Tanggal</span><input id="ops-atk-date" type="date" class="input" value="${esc(draftDate)}"></label>
          <label class="ops-field"><span>Type</span>
            <select id="ops-atk-type" class="input">
              <option value="OUT" ${draftType === 'OUT' ? 'selected' : ''}>Barang Keluar</option>
              <option value="IN" ${draftType === 'IN' ? 'selected' : ''}>Barang Masuk</option>
            </select>
          </label>
          <label class="ops-field"><span>Departemen</span>
            <select id="ops-atk-dept" class="input">
              ${departments.map(d => `<option value="${esc(d.name)}" ${draftDept === d.name ? 'selected' : ''}>${esc(d.dept_code)} — ${esc(d.name)}</option>`).join('')}
              ${!departments.some(d => d.name === draftDept) ? `<option value="${esc(draftDept)}" selected>${esc(draftDept)}</option>` : ''}
            </select>
          </label>
        </div>

        <div class="drv-activities-head" style="margin-top:14px">
          <b>Daftar Item Transaksi</b>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-atk-add-row">+ Tambah Baris</button>
        </div>

        <div class="table-wrap ops-modal-scroll" style="margin-top:8px">
          <table class="atk-batch-table">
            <thead>
              <tr>
                <th style="width:42px">No</th>
                <th style="min-width:290px">Item</th>
                <th style="width:100px">Qty</th>
                <th style="width:90px">Satuan</th>
                <th style="min-width:190px">Keterangan (Opsional)</th>
                <th style="width:80px">Aksi</th>
              </tr>
            </thead>
            <tbody id="ops-atk-batch-body">
              ${initialRowsHtml}
            </tbody>
          </table>
        </div>

        <div id="ops-atk-combo-menu" class="atk-combo-menu hidden" role="listbox" aria-label="Saran item ATK"></div>

        <div id="ops-atk-modal-err" class="form-error" role="alert" style="margin-top:10px"></div>

        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap">
          <button type="button" class="btn btn-secondary" id="ops-atk-modal-cancel">Batal</button>
          <button type="button" class="btn btn-secondary" id="ops-atk-save-draft">Simpan Draft</button>
          <button type="button" class="btn btn-primary" id="ops-atk-submit">Post</button>
        </div>
      </section>
    `;
    document.body.appendChild(modal);

    const batchBody = modal.querySelector('#ops-atk-batch-body');
    const errBox = modal.querySelector('#ops-atk-modal-err');
    const comboMenu = modal.querySelector('#ops-atk-combo-menu');
    const dateInput = modal.querySelector('#ops-atk-date');
    const orderBadge = modal.querySelector('#ops-atk-order-badge');
    let activeSearchInp = null;
    let currentMatches = [];
    let activeMatchIdx = 0;

    if (!isEditingDraft && dateInput && orderBadge) {
      dateInput.addEventListener('change', () => {
        orderBadge.textContent = generateOrderBarangNumber(dateInput.value || todayIso, allExistingOrderNos);
      });
    }

    const closeComboMenu = () => {
      if (activeSearchInp) activeSearchInp.setAttribute('aria-expanded', 'false');
      activeSearchInp = null;
      currentMatches = [];
      activeMatchIdx = 0;
      if (comboMenu) {
        comboMenu.classList.add('hidden');
        comboMenu.innerHTML = '';
      }
    };

    const closeModal = () => {
      closeComboMenu();
      document.removeEventListener('keydown', onEsc);
      modal.remove();
    };
    const onEsc = e => {
      if (e.key === 'Escape') {
        if (comboMenu && !comboMenu.classList.contains('hidden')) {
          e.stopPropagation();
          closeComboMenu();
          return;
        }
        closeModal();
      }
    };
    document.addEventListener('keydown', onEsc);
    modal.addEventListener('click', e => {
      if (e.target === modal) closeModal();
      else if (!e.target.closest('.atk-combo-wrap') && !e.target.closest('#ops-atk-combo-menu')) {
        closeComboMenu();
      }
    });
    modal.querySelector('#ops-atk-modal-close')?.addEventListener('click', closeModal);
    modal.querySelector('#ops-atk-modal-cancel')?.addEventListener('click', closeModal);

    const renumberRows = () => {
      batchBody?.querySelectorAll('.atk-batch-row').forEach((tr, i) => {
        const noCell = tr.firstElementChild;
        if (noCell) noCell.textContent = String(i + 1);
      });
    };

    const appendBlankRow = () => {
      const idx = batchBody?.querySelectorAll('.atk-batch-row').length || 0;
      const tmp = document.createElement('tbody');
      tmp.innerHTML = buildBatchRowHtml(idx, null);
      const newRow = tmp.firstElementChild;
      if (newRow && batchBody) batchBody.appendChild(newRow);
      return newRow;
    };

    const findComboMatches = query => {
      const q = String(query || '').trim().toLowerCase();
      if (!q) return indexedItems.slice(0, 14).map(x => x.it);
      const tokens = q.split(/\s+/).filter(Boolean);
      const scored = [];
      for (const entry of indexedItems) {
        const codeMatch = entry.codeLc.includes(q);
        const tokenMatch = tokens.every(t => entry.nameLc.includes(t) || entry.codeLc.includes(t));
        if (!codeMatch && !tokenMatch) continue;
        let rank = 2;
        if (entry.codeLc.startsWith(q) || entry.nameLc.startsWith(q)) rank = 0;
        else if (codeMatch || entry.nameLc.includes(q)) rank = 1;
        scored.push({ rank, it: entry.it });
      }
      scored.sort((a, b) => a.rank - b.rank || a.it.item_name.localeCompare(b.it.item_name));
      return scored.slice(0, 15).map(s => s.it);
    };

    const highlightComboOption = idx => {
      if (!comboMenu) return;
      activeMatchIdx = currentMatches.length
        ? Math.max(0, Math.min(currentMatches.length - 1, idx))
        : 0;
      comboMenu.querySelectorAll('.atk-combo-opt').forEach((el, i) => {
        const active = i === activeMatchIdx;
        el.classList.toggle('is-active', active);
        el.setAttribute('aria-selected', active ? 'true' : 'false');
        if (active) el.scrollIntoView({ block: 'nearest' });
      });
    };

    const positionComboMenu = inp => {
      if (!comboMenu || !inp) return;
      const rect = inp.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom - 14;
      const showAbove = spaceBelow < 190 && rect.top > 220;
      comboMenu.style.left = `${Math.max(10, rect.left)}px`;
      comboMenu.style.width = `${Math.min(460, Math.max(380, rect.width))}px`;
      if (showAbove) {
        comboMenu.style.top = 'auto';
        comboMenu.style.bottom = `${Math.max(10, window.innerHeight - rect.top + 4)}px`;
      } else {
        comboMenu.style.bottom = 'auto';
        comboMenu.style.top = `${Math.min(window.innerHeight - 160, rect.bottom + 4)}px`;
      }
    };

    const renderComboMenuFor = inp => {
      if (!comboMenu || !inp) return;
      activeSearchInp = inp;
      inp.setAttribute('aria-expanded', 'true');
      currentMatches = findComboMatches(inp.value);
      activeMatchIdx = 0;
      if (!currentMatches.length) {
        comboMenu.innerHTML = '<div class="atk-combo-empty">Item tidak ditemukan</div>';
      } else {
        comboMenu.innerHTML = currentMatches.map((it, idx) => `
          <button type="button" class="atk-combo-opt ${idx === 0 ? 'is-active' : ''}" role="option" aria-selected="${idx === 0 ? 'true' : 'false'}" data-idx="${idx}" data-id="${esc(it.id)}">
            <span class="atk-combo-opt-main"><code>${esc(it.item_code)}</code> <b>${esc(it.item_name)}</b></span>
            <span class="atk-combo-opt-stock">Stok: ${it.current_stock} ${esc(it.unit)}</span>
          </button>
        `).join('');
      }
      positionComboMenu(inp);
      comboMenu.classList.remove('hidden');
    };

    const commitItemSelection = (inp, itemObj, { moveToQty = true } = {}) => {
      if (!inp || !itemObj) return;
      const rowEl = inp.closest('.atk-batch-row');
      const hiddenInp = rowEl?.querySelector('.atk-batch-item');
      const unitBadge = rowEl?.querySelector('.atk-batch-unit');
      const qtyInp = rowEl?.querySelector('.atk-batch-qty');
      if (hiddenInp) hiddenInp.value = itemObj.id;
      inp.value = `${itemObj.item_code} — ${itemObj.item_name}`;
      inp.dataset.committedLabel = inp.value;
      if (unitBadge) unitBadge.textContent = itemObj.unit || '-';
      if (qtyInp && !qtyInp.value) qtyInp.value = '1';
      closeComboMenu();
      if (moveToQty && qtyInp) {
        qtyInp.focus();
        qtyInp.select();
      }
    };

    comboMenu?.addEventListener('mousedown', e => {
      const optBtn = e.target.closest('.atk-combo-opt');
      if (!optBtn || !activeSearchInp) return;
      e.preventDefault();
      const it = itemById.get(optBtn.dataset.id);
      if (it) commitItemSelection(activeSearchInp, it, { moveToQty: true });
    });

    batchBody?.addEventListener('focusin', e => {
      const searchInp = e.target.closest('.atk-batch-search');
      if (searchInp) renderComboMenuFor(searchInp);
    });

    batchBody?.addEventListener('input', e => {
      const searchInp = e.target.closest('.atk-batch-search');
      if (!searchInp) return;
      const rowEl = searchInp.closest('.atk-batch-row');
      const hiddenInp = rowEl?.querySelector('.atk-batch-item');
      const unitBadge = rowEl?.querySelector('.atk-batch-unit');
      if (searchInp.value !== searchInp.dataset.committedLabel) {
        if (hiddenInp) hiddenInp.value = '';
        if (unitBadge) unitBadge.textContent = '-';
      }
      renderComboMenuFor(searchInp);
    });

    batchBody?.addEventListener('keydown', e => {
      const searchInp = e.target.closest('.atk-batch-search');
      if (searchInp) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (comboMenu?.classList.contains('hidden')) renderComboMenuFor(searchInp);
          else highlightComboOption(activeMatchIdx + 1);
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          highlightComboOption(activeMatchIdx - 1);
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          const chosen = currentMatches[activeMatchIdx] || currentMatches[0];
          if (chosen) {
            commitItemSelection(searchInp, chosen, { moveToQty: true });
          } else {
            const qtyInp = searchInp.closest('.atk-batch-row')?.querySelector('.atk-batch-qty');
            qtyInp?.focus();
          }
          return;
        }
        if (e.key === 'Tab' && !e.shiftKey) {
          const hiddenInp = searchInp.closest('.atk-batch-row')?.querySelector('.atk-batch-item');
          if (!hiddenInp?.value && searchInp.value.trim() && currentMatches.length) {
            e.preventDefault();
            commitItemSelection(searchInp, currentMatches[activeMatchIdx] || currentMatches[0], { moveToQty: true });
          } else {
            closeComboMenu();
          }
          return;
        }
        if (e.key === 'Escape' && comboMenu && !comboMenu.classList.contains('hidden')) {
          e.preventDefault();
          e.stopPropagation();
          closeComboMenu();
        }
        return;
      }

      const qtyInp = e.target.closest('.atk-batch-qty');
      if (qtyInp && e.key === 'Enter') {
        e.preventDefault();
        const notesInp = qtyInp.closest('.atk-batch-row')?.querySelector('.atk-batch-notes');
        notesInp?.focus();
        notesInp?.select();
        return;
      }

      const notesInp = e.target.closest('.atk-batch-notes');
      if (notesInp && e.key === 'Enter') {
        e.preventDefault();
        const rowEl = notesInp.closest('.atk-batch-row');
        let nextRow = rowEl?.nextElementSibling;
        if (!nextRow) nextRow = appendBlankRow();
        const nextSearch = nextRow?.querySelector('.atk-batch-search');
        nextSearch?.focus();
      }
    });

    batchBody?.addEventListener('click', e => {
      const delBtn = e.target.closest('.atk-batch-del');
      if (!delBtn) return;
      const rowEl = delBtn.closest('.atk-batch-row');
      if (!rowEl) return;
      if (activeSearchInp && rowEl.contains(activeSearchInp)) closeComboMenu();
      if (batchBody.querySelectorAll('.atk-batch-row').length > 1) {
        rowEl.remove();
        renumberRows();
      } else {
        const hiddenInp = rowEl.querySelector('.atk-batch-item');
        const searchInp = rowEl.querySelector('.atk-batch-search');
        const qtyInp = rowEl.querySelector('.atk-batch-qty');
        const notesInp = rowEl.querySelector('.atk-batch-notes');
        const unitBadge = rowEl.querySelector('.atk-batch-unit');
        if (hiddenInp) hiddenInp.value = '';
        if (searchInp) { searchInp.value = ''; searchInp.dataset.committedLabel = ''; }
        if (qtyInp) qtyInp.value = '';
        if (notesInp) notesInp.value = '';
        if (unitBadge) unitBadge.textContent = '-';
      }
    });

    modal.querySelector('#ops-atk-add-row')?.addEventListener('click', () => {
      const added = appendBlankRow();
      added?.querySelector('.atk-batch-search')?.focus();
    });

    const collectValidatedOrderRows = () => {
      errBox.textContent = '';
      const txDate = dateInput?.value || todayIso;
      const txType = modal.querySelector('#ops-atk-type')?.value || 'OUT';
      const department = modal.querySelector('#ops-atk-dept')?.value || 'HR GA';

      const selectedRows = [...(batchBody?.querySelectorAll('.atk-batch-row') || [])]
        .map((tr, i) => {
          let itemId = tr.querySelector('.atk-batch-item')?.value || '';
          const typedVal = tr.querySelector('.atk-batch-search')?.value?.trim() || '';
          if (!itemId && typedVal) {
            const direct = findComboMatches(typedVal);
            if (direct.length === 1) itemId = direct[0].id;
          }
          const matched = itemId ? itemById.get(itemId) : null;
          return {
            rowNo: i + 1,
            item_id: itemId,
            item_code: matched?.item_code || '',
            item_name: matched?.item_name || '',
            unit: matched?.unit || '',
            tx_type: txType,
            typedVal,
            qty: Number(tr.querySelector('.atk-batch-qty')?.value || 0),
            notes: tr.querySelector('.atk-batch-notes')?.value?.trim() || ''
          };
        })
        .filter(r => r.item_id !== '' || r.typedVal !== '');

      if (!selectedRows.length) {
        errBox.textContent = 'Pilih minimal 1 item ATK terlebih dahulu.';
        return null;
      }
      const unresolvedRow = selectedRows.find(r => !r.item_id);
      if (unresolvedRow) {
        errBox.textContent = `Baris #${unresolvedRow.rowNo}: pilih item "${unresolvedRow.typedVal}" dari daftar saran terlebih dahulu.`;
        return null;
      }
      const badQtyRow = selectedRows.find(r => !Number.isFinite(r.qty) || r.qty <= 0);
      if (badQtyRow) {
        errBox.textContent = `Baris #${badQtyRow.rowNo}: Qty harus lebih dari 0.`;
        return null;
      }

      const targetOrderNo = isEditingDraft
        ? existingDraft.order_no
        : generateOrderBarangNumber(txDate, allExistingOrderNos);

      return { txDate, txType, department, selectedRows, targetOrderNo };
    };

    modal.querySelector('#ops-atk-save-draft')?.addEventListener('click', async () => {
      const collected = collectValidatedOrderRows();
      if (!collected) return;
      const draftBtn = modal.querySelector('#ops-atk-save-draft');
      if (draftBtn) { draftBtn.disabled = true; draftBtn.textContent = 'Menyimpan…'; }
      try {
        const draftPayload = {
          id: isEditingDraft ? existingDraft.id : `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          order_no: collected.targetOrderNo,
          tx_date: collected.txDate,
          department: resolveCanonicalSloc(collected.department, state.settings),
          tx_type: collected.txType,
          status: 'draft',
          lines: collected.selectedRows.map(r => ({
            item_id: r.item_id,
            item_code: r.item_code,
            item_name: r.item_name,
            qty: r.qty,
            unit: r.unit,
            tx_type: collected.txType,
            notes: r.notes
          })),
          created_by: ctx.profile?.username || existingDraft?.created_by || 'ADMIN',
          updated_at: new Date().toISOString()
        };
        const others = (state.stationeryStockDrafts || []).filter(d =>
          String(d.id || '') !== String(draftPayload.id) &&
          String(d.order_no || '') !== String(draftPayload.order_no)
        );
        await persistStockDrafts([draftPayload, ...others]);
        void recordWorkspaceActivity(ctx, {
          module: 'stationery',
          action: 'save_stock_draft',
          status: 'success',
          target_type: 'stock_order',
          target_id: String(draftPayload.order_no || draftPayload.id || ''),
          summary: `Simpan draft order ATK ${draftPayload.order_no} (${draftPayload.lines.length} item)`,
          details: { department: draftPayload.department, tx_type: draftPayload.tx_type, count: draftPayload.lines.length }
        });
        closeModal();
        await renderStationeryInputView(host, ctx);
        showInlineBanner(host, `Draft ${draftPayload.order_no} (${draftPayload.lines.length} item) tersimpan.`, 'ok');
      } catch (err) {
        void recordWorkspaceActivity(ctx, {
          module: 'stationery',
          action: 'save_stock_draft',
          status: 'failed',
          target_type: 'stock_order',
          target_id: String(collected.targetOrderNo || ''),
          summary: `Gagal simpan draft order ATK ${collected.targetOrderNo || ''}`,
          error_message: formatAppError(err, 'Gagal menyimpan draft order.')
        });
        errBox.textContent = formatAppError(err, 'Gagal menyimpan draft order.');
        if (draftBtn) { draftBtn.disabled = false; draftBtn.textContent = 'Simpan Draft'; }
      }
    });

    modal.querySelector('#ops-atk-submit')?.addEventListener('click', async () => {
      const collected = collectValidatedOrderRows();
      if (!collected) return;
      const postBtn = modal.querySelector('#ops-atk-submit');
      if (postBtn) { postBtn.disabled = true; postBtn.textContent = 'Memposting…'; }
      try {
        const res = applyStationeryBatchTransactions({
          items,
          ledger: state.stationeryMovements,
          txDate: collected.txDate,
          txType: collected.txType,
          department: collected.department,
          referenceNo: collected.targetOrderNo,
          rows: collected.selectedRows,
          createdBy: ctx.profile?.username || 'ADMIN',
          settings: state.settings
        });

        const nextDrafts = (state.stationeryStockDrafts || []).filter(d =>
          String(d.id || '') !== String(existingDraft?.id || '') &&
          String(d.order_no || '') !== String(collected.targetOrderNo)
        );

        if (ctx.isDemoMode) {
          state.stationeryItems = res.items;
          state.stationeryMovements = res.ledger;
          await persistStockDrafts(nextDrafts);
        } else {
          const targetIds = [...new Set(res.entries.map(e => e.item_id))];
          const { data: existingDbItems } = await ctx.supabase
            .from('stationery_items')
            .select('id, item_code, item_name')
            .in('id', targetIds);
          const existingIdSet = new Set((existingDbItems || []).map(x => x.id));
          const missingItems = targetIds
            .filter(id => !existingIdSet.has(id))
            .map(id => items.find(it => it.id === id))
            .filter(Boolean)
            .map(toSqlStationeryItemRow);
          if (missingItems.length) {
            const { error: seedErr } = await ctx.supabase
              .from('stationery_items')
              .upsert(missingItems, { onConflict: 'id' });
            if (seedErr) throw seedErr;
          }
          for (const entry of res.entries) {
            const { error } = await ctx.supabase.rpc('record_stationery_transaction', {
              p_item_id: entry.item_id,
              p_tx_type: entry.tx_type,
              p_qty: entry.qty,
              p_tx_date: entry.tx_date,
              p_sloc_raw: entry.sloc_canonical,
              p_sloc_canonical: entry.sloc_canonical,
              p_reference_no: collected.targetOrderNo,
              p_notes: entry.notes,
              p_created_by: entry.created_by
            });
            if (error) throw error;
          }
          state.stationeryItems = res.items;
          state.stationeryMovements = res.ledger;
          await persistStockDrafts(nextDrafts);
        }
        void recordWorkspaceActivity(ctx, {
          module: 'stationery',
          action: 'post_stock_order',
          status: 'success',
          target_type: 'stock_order',
          target_id: String(collected.targetOrderNo || ''),
          summary: `Post order ATK ${collected.targetOrderNo} (${res.entries.length} item · ${collected.department})`,
          details: { department: collected.department, tx_type: collected.txType, count: res.entries.length }
        });
        closeModal();
        await renderStationeryInputView(host, ctx);
        showInlineBanner(host, `Order ${collected.targetOrderNo} berhasil di-Post (${res.entries.length} item · ${collected.department}).`, 'ok');
      } catch (err) {
        void recordWorkspaceActivity(ctx, {
          module: 'stationery',
          action: 'post_stock_order',
          status: 'failed',
          target_type: 'stock_order',
          target_id: String(collected.targetOrderNo || ''),
          summary: `Gagal post order ATK ${collected.targetOrderNo || ''}`,
          error_message: formatAppError(err, 'Transaksi ditolak.')
        });
        errBox.textContent = formatAppError(err, 'Transaksi ditolak.');
        if (postBtn) { postBtn.disabled = false; postBtn.textContent = 'Post'; }
      }
    });

    setTimeout(() => {
      batchBody?.querySelector('.atk-batch-search')?.focus();
    }, 30);
  };

  mvTbody?.addEventListener('click', e => {
    const editBtn = e.target.closest('.ops-atk-order-edit');
    if (editBtn) {
      const ord = orderByKey.get(editBtn.dataset.orderKey);
      if (ord && ord.status === 'draft') openTransactionModal(ord);
      return;
    }
    const unpostBtn = e.target.closest('.ops-atk-order-unpost');
    if (unpostBtn) {
      const ord = orderByKey.get(unpostBtn.dataset.orderKey);
      if (ord && ord.status === 'posted' && isRootAdmin) void triggerOrderUnpost(ord);
      return;
    }
    const viewBtn = e.target.closest('.ops-atk-order-view');
    if (viewBtn) {
      const ord = orderByKey.get(viewBtn.dataset.orderKey);
      if (ord) openOrderDetailModal(ord);
      return;
    }
    const delBtn = e.target.closest('.ops-atk-order-delete');
    if (delBtn) {
      const ord = orderByKey.get(delBtn.dataset.orderKey);
      if (ord && ord.status === 'draft') void triggerOrderDelete(ord);
      return;
    }
    if (!e.target.closest('button, a')) {
      const tr = e.target.closest('tr[data-order-key]');
      const ord = tr ? orderByKey.get(tr.dataset.orderKey) : null;
      if (ord) openOrderDetailModal(ord);
    }
  });

  linesTbody?.addEventListener('click', e => {
    if (e.target.closest('button, a')) return;
    const tr = e.target.closest('tr[data-order-key]');
    const ord = tr ? orderByKey.get(tr.dataset.orderKey) : null;
    if (ord) openOrderDetailModal(ord);
  });

  host.querySelector('#ops-atk-open-modal')?.addEventListener('click', () => openTransactionModal(null));
}

function renderAtkBarChartSvg(series, scaleMax, ticks) {
  const bars = series.bars || [];
  if (!bars.length) return '<p class="ops-empty-hint">Tidak ada item untuk ditampilkan.</p>';
  const leftPad = 230;
  const rightPad = 56;
  const topPad = 24;
  const bottomPad = 28;
  const rowH = 26;
  const plotW = 360;
  const width = leftPad + plotW + rightPad;
  const height = topPad + bars.length * rowH + bottomPad;

  const gridLines = ticks.map(t => {
    const x = leftPad + (scaleMax > 0 ? (t / scaleMax) * plotW : 0);
    return `
      <line x1="${x.toFixed(1)}" y1="${topPad - 4}" x2="${x.toFixed(1)}" y2="${height - bottomPad}" stroke="var(--line)" stroke-width="1"/>
      <text x="${x.toFixed(1)}" y="${height - 10}" font-size="10" text-anchor="middle" fill="var(--muted)">${t}</text>
    `;
  }).join('');

  const barColor = series.key === 'GLOBAL' ? '#14b8a6' : '#0ea5e9';
  const rowsSvg = bars.map((b, idx) => {
    const y = topPad + idx * rowH;
    const clampedQty = Math.min(scaleMax, Math.max(0, b.qty));
    const w = scaleMax > 0 ? Math.round((clampedQty / scaleMax) * plotW) : 0;
    const labelText = `${b.rank}. ${b.item_name}`;
    const shortLabel = labelText.length > 30 ? `${labelText.slice(0, 29)}…` : labelText;
    return `
      <text x="6" y="${y + 15}" font-size="10.5" fill="var(--ink-2)">${esc(shortLabel)}</text>
      <rect x="${leftPad}" y="${y + 4}" width="${Math.max(b.qty > 0 ? 3 : 0, w)}" height="15" rx="3" fill="${barColor}"></rect>
      <text x="${leftPad + w + 6}" y="${y + 15}" font-size="10.5" font-weight="600" fill="var(--ink)">${b.qty}</text>
    `;
  }).join('');

  return `
    <svg viewBox="0 0 ${width} ${height}" class="atk-chart-svg" role="img" aria-label="${esc(series.title)}">
      ${gridLines}
      <line x1="${leftPad}" y1="${topPad - 4}" x2="${leftPad}" y2="${height - bottomPad}" stroke="var(--line-strong)" stroke-width="1.2"/>
      ${rowsSvg}
    </svg>
  `;
}

export async function renderStationeryStockView(host, ctx) {
  const [state, {
    normalizeStationeryItems,
    buildStationeryReports,
    buildPurchasePlanSuggestions,
    enrichStockPeriodikWithPlan,
    sortStockPeriodikByFrequency,
    sliceTopFavoriteItems,
    buildDepartmentUsageChartData
  }] = await Promise.all([
    loadOpsState(ctx, false, { domain: 'stationery' }),
    loadStationeryLogicModule()
  ]);
  const currentMonthKey = getLocalCurrentMonthKey();
  const activeTab = host.dataset.atkReportTab || 'periodik';
  const periodMonth = host.dataset.atkRepMonth || currentMonthKey;
  const topNVal = activeTab === 'favorites'
    ? (host.dataset.atkFavTopN || 'all')
    : (host.dataset.atkTopN || '10');
  const scaleVal = Number(host.dataset.atkScaleMax || 0);
  const scopeVal = host.dataset.atkChartScope || 'both';
  const chartDept = host.dataset.atkChartDept || 'ALL';
  const searchQ = (host.dataset.atkSearch || '').trim().toLowerCase();

  const availableMonths = [...new Set(
    (state.stationeryMovements || [])
      .map(m => String(m.tx_date || '').slice(0, 7))
      .filter(Boolean)
  )].sort().reverse();
  if (!availableMonths.includes(currentMonthKey)) availableMonths.unshift(currentMonthKey);

  const normalizedItems = normalizeStationeryItems(state.stationeryItems);
  const reportMonthKey = periodMonth === 'ALL' ? '' : periodMonth;
  const report = getStationeryReportMemoized({
    normalizedItems,
    ledger: state.stationeryMovements,
    monthKey: reportMonthKey,
    settings: state.settings,
    buildStationeryReports
  });

  let enrichedPeriodik = [];
  if (activeTab === 'periodik') {
    const horizon = state.settings.stationery?.purchaseHorizon || '1w';
    const perKey = `${getOpsDataRevision()}|${reportMonthKey}|${horizon}|${normalizedItems.length}|${state.stationeryMovements?.length || 0}`;
    if (_atkPeriodikMemo.has(perKey)) {
      enrichedPeriodik = _atkPeriodikMemo.get(perKey);
    } else {
      const planForStock = getStationeryPlanMemoized({
        items: normalizedItems,
        ledger: state.stationeryMovements,
        purchasePeriod: horizon,
        settings: state.settings,
        buildPurchasePlanSuggestions
      });
      enrichedPeriodik = sortStockPeriodikByFrequency(
        enrichStockPeriodikWithPlan({
          stockPeriodik: report.stockPeriodik,
          planRows: planForStock.rows
        }),
        state.settings?.stationery
      );
      if (_atkPeriodikMemo.size > 12) _atkPeriodikMemo.clear();
      _atkPeriodikMemo.set(perKey, enrichedPeriodik);
    }
  }
  const depts = report.departments;

  const topOptions = [10, 15, 20, 25, 30, 35, 40, 45, 50];
  const scaleOptions = [0, 10, 20, 30, 40, 50, 60, 80, 100, 150, 200, 300, 500];
  const stkCfg = state.settings.stationery || DEFAULT_OPS_SETTINGS.stationery;
  const freqClass = f => {
    if (f === (stkCfg.frequencyTiers?.veryFastLabel || 'Very Fast Moving')) return 'green';
    if (f === (stkCfg.frequencyTiers?.fastLabel || 'Fast Moving')) return 'teal';
    if (f === (stkCfg.frequencyTiers?.slowLabel || 'Slow Moving')) return 'gold';
    return 'muted';
  };

  const periodFilterHtml = `
    <select id="ops-atk-rep-month" class="input" aria-label="Pilih periode laporan ATK">
      <option value="ALL" ${periodMonth === 'ALL' ? 'selected' : ''}>Periode Global (Semua)</option>
      ${availableMonths.map(mo => `<option value="${esc(mo)}" ${periodMonth === mo ? 'selected' : ''}>Bulan ${esc(mo)}</option>`).join('')}
    </select>
  `;

  const topNSelectHtml = `
    <select id="ops-atk-topn" class="input" aria-label="Jumlah barang terfavorit">
      <option value="all" ${topNVal === 'all' ? 'selected' : ''}>All Rows (Rank 1–Akhir)</option>
      ${topOptions.map(n => `<option value="${n}" ${topNVal === String(n) ? 'selected' : ''}>Top ${n} Barang</option>`).join('')}
    </select>
  `;

  const renderPeriodikRowHtml = r => `
    <tr>
      <td class="col-tight c">${r.no}</td>
      <td class="col-item"><b>${esc(r.item_name)}</b></td>
      <td class="num col-tight col-num-fit">${r.openingStock}</td>
      <td class="num col-tight col-num-fit">${r.inQty}</td>
      <td class="num col-tight col-num-fit">${r.outQty}</td>
      <td class="num col-tight col-num-fit"><b>${r.closingStock}</b></td>
      <td class="col-tight col-freq-fit"><span class="status-pill ${freqClass(r.frequency)}">${esc(r.frequency)}</span></td>
    </tr>
  `;

  const renderDeptOutRowHtml = r => `
    <tr>
      <td class="col-tight c">${r.no}</td>
      <td class="atk-sticky-item l"><b>${esc(r.item_name)}</b></td>
      ${depts.map(d => `<td class="num col-dept-fit">${r.byDept[d] || 0}</td>`).join('')}
      <td class="num col-tight"><b>${r.total}</b></td>
    </tr>
  `;

  const renderFavRowHtml = r => `
    <tr>
      <td class="col-tight c"><b>#${r.rank}</b></td>
      <td class="atk-sticky-item l"><b>${esc(r.item_name)}</b></td>
      <td class="num col-qty-fit"><b>${r.totalOut}</b></td>
      <td class="col-tight c">${esc(r.unit)}</td>
      ${depts.map(d => `<td class="num col-dept-fit">${r.byDept[d] || 0}</td>`).join('')}
    </tr>
  `;

  let tabBodyHtml = '';
  let periodikPaged = null;
  let initialFilteredDeptOut = [];
  let initialFavRows = [];

  if (activeTab === 'periodik') {
    const filtered = enrichedPeriodik.filter(r =>
      !searchQ || r.item_name.toLowerCase().includes(searchQ) || r.item_code.toLowerCase().includes(searchQ)
    );
    const pg = Number(host.dataset.atkPage || 1) || 1;
    const szRaw = host.dataset.atkPageSize || 'all';
    const sz = szRaw === 'all' ? 'all' : (Number(szRaw) || 'all');
    periodikPaged = paginateRows(filtered, pg, sz);
    tabBodyHtml = `
      <div class="card ops-card">
        <div class="ops-head">
          <h3>1. Report Stock Periodik (${periodMonth === 'ALL' ? 'Periode Global' : esc(periodMonth)})</h3>
          <div class="ops-actions">
            ${periodFilterHtml}
            <input id="ops-atk-search" type="search" class="input" value="${esc(host.dataset.atkSearch || '')}" placeholder="Cari nama item..." aria-label="Cari item">
            <button type="button" class="btn btn-primary" id="ops-atk-rep-xlsx">Download Excel</button>
          </div>
        </div>
        <div class="table-wrap atk-compact-wrap" style="margin-top:12px">
          <table class="atk-compact-table">
            <thead>
              <tr>
                <th class="col-tight c">No</th>
                <th class="col-item">Nama Item</th>
                <th class="num col-tight col-num-fit">Stock Awal</th>
                <th class="num col-tight col-num-fit">Masuk</th>
                <th class="num col-tight col-num-fit">Keluar</th>
                <th class="num col-tight col-num-fit">Saldo Akhir</th>
                <th class="col-tight col-freq-fit">Frekuensi</th>
              </tr>
            </thead>
            <tbody id="ops-atk-periodik-tbody"></tbody>
          </table>
        </div>
        <div id="ops-stk-pager">${buildOpsPaginationHtml(periodikPaged)}</div>
      </div>
    `;
  } else if (activeTab === 'dept_out') {
    initialFilteredDeptOut = report.deptOutReport.rows.filter(r =>
      !searchQ || r.item_name.toLowerCase().includes(searchQ) || r.item_code.toLowerCase().includes(searchQ)
    );
    tabBodyHtml = `
      <div class="card ops-card">
        <div class="ops-head">
          <h3>2. Report Barang Keluar Per Departemen (${periodMonth === 'ALL' ? 'Periode Global' : esc(periodMonth)})</h3>
          <div class="ops-actions">
            ${periodFilterHtml}
            <input id="ops-atk-search" type="search" class="input" value="${esc(host.dataset.atkSearch || '')}" placeholder="Cari nama item..." aria-label="Cari item">
            <button type="button" class="btn btn-primary" id="ops-atk-rep-xlsx">Download Excel</button>
          </div>
        </div>
        <div class="table-wrap atk-matrix-wrap" style="margin-top:12px">
          <table class="atk-matrix-table atk-matrix-fit">
            <thead>
              <tr>
                <th class="col-tight c">No</th>
                <th class="atk-sticky-item l">Nama Item</th>
                ${depts.map(d => `<th class="col-dept-fit">${esc(d)}</th>`).join('')}
                <th class="num col-tight">Total</th>
              </tr>
            </thead>
            <tbody id="ops-atk-dept-tbody"></tbody>
            <tfoot>
              <tr>
                <th colspan="2" class="l">TOTAL</th>
                ${depts.map(d => `<th class="num col-dept-fit">${report.deptOutReport.totalsByDept[d] || 0}</th>`).join('')}
                <th class="num col-tight">${report.deptOutReport.grandTotal}</th>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    `;
  } else if (activeTab === 'favorites') {
    initialFavRows = sliceTopFavoriteItems(report.favoriteItems, topNVal);
    tabBodyHtml = `
      <div class="card ops-card">
        <div class="ops-head">
          <h3>3. Barang Terfavorit (${periodMonth === 'ALL' ? 'Periode Global' : esc(periodMonth)})</h3>
          <div class="ops-actions">
            ${periodFilterHtml}
            ${topNSelectHtml}
            <button type="button" class="btn btn-primary" id="ops-atk-rep-xlsx">Download Excel</button>
          </div>
        </div>
        <div class="table-wrap atk-matrix-wrap" style="margin-top:12px">
          <table class="atk-matrix-table atk-matrix-fit">
            <thead>
              <tr>
                <th class="col-tight c">Rank</th>
                <th class="atk-sticky-item l">Item</th>
                <th class="num col-qty-fit">Total Qty Keluar</th>
                <th class="col-tight c">Satuan</th>
                ${depts.map(d => `<th class="col-dept-fit">${esc(d)}</th>`).join('')}
              </tr>
            </thead>
            <tbody id="ops-atk-fav-tbody"></tbody>
          </table>
        </div>
      </div>
    `;
  } else {
    const chartData = buildDepartmentUsageChartData({
      favoriteItems: report.favoriteItems,
      departments: depts,
      topN: topNVal,
      scaleMax: scaleVal,
      scopeMode: scopeVal,
      selectedDept: chartDept
    });
    const seriesCards = [];
    if (chartData.globalSeries) seriesCards.push(chartData.globalSeries);
    chartData.departmentSeries.forEach(ds => seriesCards.push(ds));

    tabBodyHtml = `
      <div class="card ops-card">
        <div class="ops-head">
          <h3>4. Grafik Penggunaan per Departemen (Skala 0 – ${chartData.scaleMax})</h3>
          <div class="ops-actions">
            ${periodFilterHtml}
            ${topNSelectHtml}
            <select id="ops-atk-scale" class="input" aria-label="Skala maksimum grafik">
              ${scaleOptions.map(sc => `<option value="${sc}" ${scaleVal === sc ? 'selected' : ''}>${sc === 0 ? `Skala Auto (0 – ${chartData.scaleMax})` : `Skala 0 – ${sc}`}</option>`).join('')}
            </select>
            <select id="ops-atk-scope" class="input" aria-label="Scope grafik">
              <option value="both" ${scopeVal === 'both' ? 'selected' : ''}>Gabungan (Global + Per Departemen)</option>
              <option value="global" ${scopeVal === 'global' ? 'selected' : ''}>Departemen Global</option>
              <option value="per_dept" ${scopeVal === 'per_dept' ? 'selected' : ''}>Per Departemen</option>
            </select>
            ${scopeVal !== 'global' ? `
              <select id="ops-atk-chart-dept" class="input" aria-label="Filter departemen grafik">
                <option value="ALL" ${chartDept === 'ALL' ? 'selected' : ''}>Semua Departemen (${depts.length})</option>
                ${depts.map(d => `<option value="${esc(d)}" ${chartDept === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}
              </select>
            ` : ''}
          </div>
        </div>
        <div class="atk-charts-grid">
          ${seriesCards.map(sr => `
            <div class="atk-chart-card">
              <div class="atk-chart-head">
                <b>${esc(sr.title)}</b>
                <span class="pill">${sr.totalQty} Total Keluar</span>
              </div>
              <div class="atk-chart-body">
                ${renderAtkBarChartSvg(sr, chartData.scaleMax, chartData.ticks)}
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Report ATK</h2>
          </div>
        </div>
        <div class="tab-bar" role="tablist" style="margin-top:10px">
          <button type="button" class="tab-btn ${activeTab === 'periodik' ? 'active' : ''}" data-atk-tab="periodik">1. Report Stock Periodik</button>
          <button type="button" class="tab-btn ${activeTab === 'dept_out' ? 'active' : ''}" data-atk-tab="dept_out">2. Barang Keluar Per Departemen</button>
          <button type="button" class="tab-btn ${activeTab === 'favorites' ? 'active' : ''}" data-atk-tab="favorites">3. Barang Terfavorit</button>
          <button type="button" class="tab-btn ${activeTab === 'chart' ? 'active' : ''}" data-atk-tab="chart">4. Grafik Penggunaan per Departemen</button>
        </div>
      </div>
      <div id="ops-atk-tab-body">${tabBodyHtml}</div>
    </div>
  `;

  if (activeTab === 'periodik' && periodikPaged) {
    renderChunkedRows(
      host.querySelector('#ops-atk-periodik-tbody'),
      periodikPaged.items,
      renderPeriodikRowHtml,
      { initialCount: 25, chunkSize: 30, emptyHtml: '<tr><td colspan="7" class="empty">Tidak ada data item ATK.</td></tr>' }
    );
  } else if (activeTab === 'dept_out') {
    renderChunkedRows(
      host.querySelector('#ops-atk-dept-tbody'),
      initialFilteredDeptOut,
      renderDeptOutRowHtml,
      { initialCount: 25, chunkSize: 30, emptyHtml: `<tr><td colspan="${depts.length + 3}" class="empty">Tidak ada data item ATK.</td></tr>` }
    );
  } else if (activeTab === 'favorites') {
    renderChunkedRows(
      host.querySelector('#ops-atk-fav-tbody'),
      initialFavRows,
      renderFavRowHtml,
      { initialCount: 25, chunkSize: 30, emptyHtml: `<tr><td colspan="${depts.length + 4}" class="empty">Tidak ada data barang terfavorit.</td></tr>` }
    );
  }

  host.querySelectorAll('[data-atk-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      host.dataset.atkReportTab = btn.dataset.atkTab;
      host.dataset.atkPage = '1';
      renderStationeryStockView(host, ctx);
    });
  });

  host.querySelector('#ops-atk-rep-month')?.addEventListener('change', e => {
    host.dataset.atkRepMonth = e.target.value || currentMonthKey;
    host.dataset.atkPage = '1';
    renderStationeryStockView(host, ctx);
  });

  host.querySelector('#ops-atk-topn')?.addEventListener('change', e => {
    if (activeTab === 'favorites') {
      host.dataset.atkFavTopN = e.target.value || 'all';
    } else {
      host.dataset.atkTopN = e.target.value || '10';
    }
    renderStationeryStockView(host, ctx);
  });

  host.querySelector('#ops-atk-scale')?.addEventListener('change', e => {
    host.dataset.atkScaleMax = e.target.value || '0';
    renderStationeryStockView(host, ctx);
  });

  host.querySelector('#ops-atk-scope')?.addEventListener('change', e => {
    host.dataset.atkChartScope = e.target.value || 'both';
    renderStationeryStockView(host, ctx);
  });

  host.querySelector('#ops-atk-chart-dept')?.addEventListener('change', e => {
    host.dataset.atkChartDept = e.target.value || 'ALL';
    renderStationeryStockView(host, ctx);
  });

  const paintAtkSearchBody = () => {
    const q = (host.dataset.atkSearch || '').trim().toLowerCase();
    if (activeTab === 'periodik') {
      const filtered = enrichedPeriodik.filter(r =>
        !q || r.item_name.toLowerCase().includes(q) || r.item_code.toLowerCase().includes(q)
      );
      const pg = Number(host.dataset.atkPage || 1) || 1;
      const szRaw = host.dataset.atkPageSize || 'all';
      const sz = szRaw === 'all' ? 'all' : (Number(szRaw) || 'all');
      const nextPaged = paginateRows(filtered, pg, sz);
      const tbody = host.querySelector('#ops-atk-periodik-tbody');
      if (tbody) {
        renderChunkedRows(tbody, nextPaged.items, renderPeriodikRowHtml, {
          initialCount: 25,
          chunkSize: 30,
          emptyHtml: '<tr><td colspan="7" class="empty">Tidak ada data item ATK.</td></tr>'
        });
      }
      const pagerEl = host.querySelector('#ops-stk-pager');
      if (pagerEl) {
        pagerEl.innerHTML = buildOpsPaginationHtml(nextPaged);
        bindOpsPagination(pagerEl, nextPaged, (nextPage, nextSize) => {
          host.dataset.atkPage = String(nextPage);
          host.dataset.atkPageSize = String(nextSize);
          paintAtkSearchBody();
        });
      }
    } else if (activeTab === 'dept_out') {
      const filtered = report.deptOutReport.rows.filter(r =>
        !q || r.item_name.toLowerCase().includes(q) || r.item_code.toLowerCase().includes(q)
      );
      const tbody = host.querySelector('#ops-atk-dept-tbody');
      if (tbody) {
        renderChunkedRows(tbody, filtered, renderDeptOutRowHtml, {
          initialCount: 25,
          chunkSize: 30,
          emptyHtml: `<tr><td colspan="${depts.length + 3}" class="empty">Tidak ada data item ATK.</td></tr>`
        });
      }
    }
  };

  let atkTimer = null;
  host.querySelector('#ops-atk-search')?.addEventListener('input', e => {
    host.dataset.atkSearch = e.target.value || '';
    host.dataset.atkPage = '1';
    clearTimeout(atkTimer);
    atkTimer = setTimeout(() => paintAtkSearchBody(), 120);
  });

  if (periodikPaged) {
    bindOpsPagination(host.querySelector('#ops-stk-pager'), periodikPaged, (nextPage, nextSize) => {
      host.dataset.atkPage = String(nextPage);
      host.dataset.atkPageSize = String(nextSize);
      paintAtkSearchBody();
    });
  }

  host.querySelector('#ops-atk-rep-xlsx')?.addEventListener('click', async () => {
    const labelMonth = periodMonth === 'ALL' ? 'Global' : periodMonth;
    if (activeTab === 'periodik') {
      const aoa = [
        ['No', 'Nama Item', 'Stock Awal', 'Masuk', 'Keluar', 'Saldo Akhir', 'Frekuensi'],
        ...enrichedPeriodik.map(r => [r.no, r.item_name, r.openingStock, r.inQty, r.outQty, r.closingStock, r.frequency])
      ];
      await exportSheetXlsx(`Report_Stock_Periodik_${labelMonth}.xlsx`, 'Stock Periodik', aoa);
    } else if (activeTab === 'dept_out') {
      const aoa = [
        ['No', 'Nama Item', ...depts, 'Total'],
        ...report.deptOutReport.rows.map(r => [r.no, r.item_name, ...depts.map(d => r.byDept[d] || 0), r.total]),
        ['', 'TOTAL', ...depts.map(d => report.deptOutReport.totalsByDept[d] || 0), report.deptOutReport.grandTotal]
      ];
      await exportSheetXlsx(`Report_Keluar_Per_Departemen_${labelMonth}.xlsx`, 'Keluar Per Dept', aoa);
    } else if (activeTab === 'favorites') {
      const favRows = sliceTopFavoriteItems(report.favoriteItems, topNVal);
      const aoa = [
        ['Rank', 'Item', 'Total Qty Keluar', 'Satuan', ...depts],
        ...favRows.map(r => [r.rank, r.item_name, r.totalOut, r.unit, ...depts.map(d => r.byDept[d] || 0)])
      ];
      await exportSheetXlsx(`Barang_Terfavorit_${labelMonth}.xlsx`, 'Barang Terfavorit', aoa);
    }
  });
}

function formatIndoLongDate(iso = '') {
  return formatDmyDash(iso || getLocalTodayIso());
}

async function buildPurchaseRequisitionPrintPagesHtml({ draft, reqRows, periodWindow, stationerySettings }) {
  const { buildPurchaseRequisitionPrintData } = await loadStationeryLogicModule();
  const { meta, purchaseItems, attachmentItems } = buildPurchaseRequisitionPrintData({
    draft: {
      ...draft,
      periodLabel: periodWindow.periodLabel,
      dateRangeLabel: periodWindow.dateRangeLabel
    },
    reqRows,
    stationerySettings
  });

  const buyBodyHtml = purchaseItems.length
    ? purchaseItems.map(item => `
        <tr>
          <td class="c">${item.no}</td>
          <td class="c nowrap">${esc(item.item_code)}</td>
          <td>${esc(item.item_name)}</td>
          <td class="c nowrap">${esc(item.purchaseQty)}</td>
          <td class="c nowrap">${esc(item.unit)}</td>
        </tr>
      `).join('')
    : '<tr><td colspan="5" class="c">Belum ada item dengan Purchase Qty &gt; 0.</td></tr>';

  const buyFootHtml = purchaseItems.length
    ? `
      <tfoot>
        <tr>
          <th colspan="3" class="c">TOTAL ITEM DIBELI</th>
          <th class="c">${purchaseItems.length}</th>
          <th class="c">ITEM</th>
        </tr>
      </tfoot>
    `
    : '';

  const dateLine = `${esc(meta.locationLabel)}, ${esc(formatIndoLongDate(meta.docDate))}`;
  const renderPrSigFooter = footerClass => meta.showApprovedSignature
    ? `
      <div class="${footerClass}">
        <div class="drv-pdf-sig-col">
          <div class="drv-pdf-loc">${dateLine}</div>
          <div class="drv-pdf-sig-role">${esc(meta.preparedLabel || 'Dibuat oleh,')}</div>
          <div class="drv-pdf-sig-space"></div>
          <div class="drv-pdf-sig-name">${esc(meta.preparedBy.name || '-')}</div>
          <div class="drv-pdf-sig-title">${esc(meta.preparedBy.title || '')}</div>
        </div>
        <div class="drv-pdf-sig-col drv-pdf-sig-right">
          <div class="drv-pdf-loc">&nbsp;</div>
          <div class="drv-pdf-sig-role">${esc(meta.approvedLabel || 'Menyetujui,')}</div>
          <div class="drv-pdf-sig-space"></div>
          <div class="drv-pdf-sig-name">${esc(meta.approvedBy.name || '-')}</div>
          <div class="drv-pdf-sig-title">${esc(meta.approvedBy.title || '')}</div>
        </div>
      </div>
    `
    : `
      <div class="${footerClass}">
        <div class="drv-pdf-sig-col">
          <div class="drv-pdf-loc">${dateLine}</div>
          <div class="drv-pdf-sig-role">${esc(meta.preparedLabel || 'Dibuat oleh,')}</div>
          <div class="drv-pdf-sig-space"></div>
          <div class="drv-pdf-sig-name">${esc(meta.preparedBy.name || '-')}</div>
          <div class="drv-pdf-sig-title">${esc(meta.preparedBy.title || '')}</div>
        </div>
      </div>
    `;

  const prNoLabel = draft?.status === 'posted' ? 'NO. PR' : 'NO. DRAFT';
  const page1Html = `
    <div class="drv-pdf-sheet atk-pr-sheet atk-pr-main-sheet pkwt-print-sheet">
      <div class="atk-pr-main-header">
        <div>PT. MITRA BINAMANDIRI MAKMUR</div>
        <div>${esc(meta.prTitle)}</div>
      </div>
      <table class="atk-pr-main-table">
        <colgroup>
          <col style="width:6.5%">
          <col style="width:15.5%">
          <col style="width:51.5%">
          <col style="width:13.5%">
          <col style="width:13%">
        </colgroup>
        <thead>
          <tr>
            <th>No</th>
            <th>Kode Material</th>
            <th>Nama Item</th>
            <th>Purchase<br>Qty</th>
            <th>Unit</th>
          </tr>
        </thead>
        <tbody>${buyBodyHtml}</tbody>
        ${buyFootHtml}
      </table>
      ${renderPrSigFooter('atk-pr-main-footer')}
    </div>
  `;

  const attachRowsHtml = attachmentItems.length
    ? attachmentItems.map(r => `
          <tr>
            <td class="c">#${r.priority ?? r.rank ?? '-'}</td>
            <td>${esc(r.item_name)}</td>
            <td class="num">${r.currentStock ?? 0}</td>
            <td class="num"><b>${r.periodRequirement ?? 0}</b></td>
            <td class="num">${r.minStock ?? 0}</td>
            <td class="num">${r.warehouseCapacity > 0 ? r.warehouseCapacity : 'Tak Terbatas'}</td>
            <td class="c">${esc(r.unit)}</td>
            <td class="num"><b>${r.suggestedPurchaseQty ?? 0}</b></td>
            <td class="c">${esc(r.purchaseUnit)}</td>
            <td class="nowrap">${esc(r.frequency)}</td>
            <td class="num"><b>${r.decisionQty !== '' ? esc(r.decisionQty) : ''}</b></td>
            <td class="c">${esc(r.purchaseUnit)}</td>
          </tr>
        `).join('')
    : '<tr><td colspan="12" class="c">Tidak ada barang dengan suggestion &gt; 0 pada lampiran ini.</td></tr>';

  const page2Html = `
    <div class="atk-pr-attach-sheet pkwt-print-sheet">
      <div class="drv-pdf-header atk-pr-header">
        <div>PT. MITRA BINAMANDIRI MAKMUR</div>
        <div class="atk-pr-doc-title">${esc(meta.attachmentTitle)}</div>
        <div class="drv-pdf-header-line"><span class="drv-pdf-header-lbl">${prNoLabel}</span>: ${esc(meta.draftCode)} — ${esc(meta.title)}</div>
        <div class="drv-pdf-header-line"><span class="drv-pdf-header-lbl">PERIODE KEBUTUHAN</span>: ${esc(periodWindow.periodLabel)} (${esc(periodWindow.dateRangeLabel)})</div>
      </div>
      <table class="drv-pdf-table">
        <thead>
          <tr>
            <th style="width:44px">Priority</th>
            <th>Nama Item</th>
            <th style="width:52px">Stok Saat ini</th>
            <th style="width:68px">${esc(periodWindow.requirementColumnLabel || 'Kebutuhan')}</th>
            <th style="width:52px">Stok Minimal</th>
            <th style="width:62px">Kapasitas Gudang</th>
            <th style="width:46px">Satuan</th>
            <th style="width:60px">Saran Pembelian (Qty)</th>
            <th style="width:60px">Satuan Pembelian</th>
            <th style="width:94px">Keterangan</th>
            <th style="width:62px">Keputusan Pembelian</th>
            <th style="width:46px">Satuan</th>
          </tr>
        </thead>
        <tbody>${attachRowsHtml}</tbody>
      </table>
      ${renderPrSigFooter('drv-pdf-footer')}
    </div>
  `;

  return {
    title: `${meta.prTitle} — ${meta.draftCode}`,
    pagesHtml: `${page1Html}${page2Html}`
  };
}

export async function renderStationeryReportsView(host, ctx) {
  const [state, {
    normalizeStationeryPrRecords,
    buildNextPrDraftCode,
    buildPurchasePlanSuggestions,
    buildStationeryReports,
    normalizeStationeryItems,
    sliceTopFavoriteItems,
    buildPurchaseRequisitionWorkspaceRows,
    filterStationeryPrRecords,
    buildPostedPrRecord,
    unpostPrRecord,
    buildPurchaseRequisitionXlsxSheets
  }] = await Promise.all([
    loadOpsState(ctx, false, { domain: 'stationery' }),
    loadStationeryLogicModule()
  ]);
  const allEmployees = getAllKnownEmployees(ctx);
  const stkCfg = state.settings.stationery;
  const prCfg = stkCfg.prConfig || DEFAULT_OPS_SETTINGS.stationery.prConfig;
  const isRootAdmin = Boolean(ctx?.profile?.isRootAdmin || isRootAdminAccount(ctx?.profile || {}));
  const purchasePeriod = host.dataset.atkPlanPeriod || stkCfg.purchaseHorizon || '1w';
  const topNVal = host.dataset.atkPlanTopN || 'all';
  const searchQ = (host.dataset.atkPlanSearch || '').trim().toLowerCase();
  let prSearchQuery = host.dataset.atkPrSearch || '';
  const mode = host.dataset.atkPlanMode === 'requisition' ? 'requisition' : 'list';
  const activeCard = host.dataset.atkPlanCard === 'history' ? 'history' : 'suggestion';
  const prRecords = normalizeStationeryPrRecords(state.stationeryPrDrafts);
  const prById = new Map(prRecords.map(d => [String(d.id), d]));

  const resolveEmpDefault = (nikCandidate, nameCandidate, fallbackTitle) => {
    const found = allEmployees.find(e =>
      (nikCandidate && compactNik(e.employee_no) === compactNik(nikCandidate)) ||
      (nameCandidate && String(e.full_name || '').trim().toUpperCase().includes(String(nameCandidate).trim().toUpperCase()))
    );
    return {
      nik: found?.employee_no || nikCandidate || '',
      name: found?.full_name || nameCandidate || '',
      title: found?.position || fallbackTitle || ''
    };
  };

  if (!host._prWorkingDraft) {
    const prepDef = resolveEmpDefault(prCfg.defaultPreparedNik, prCfg.defaultPreparedName, prCfg.defaultPreparedTitle);
    const appDef = resolveEmpDefault(prCfg.defaultApprovedNik, prCfg.defaultApprovedName, prCfg.defaultApprovedTitle);
    const todayIso = getLocalTodayIso();
    host._prWorkingDraft = {
      id: '',
      status: 'draft',
      draftCode: buildNextPrDraftCode(prRecords, prCfg.draftPrefix || 'PR', todayIso),
      title: prCfg.defaultDraftTitle || 'Purchase Requisition ATK',
      docDate: todayIso,
      locationLabel: prCfg.locationLabel || 'Pasuruan',
      preparedBy: prepDef,
      approvedBy: appDef,
      manualItemIds: [],
      rowOverrides: structuredClone(state.stationeryPlanManual || {}),
      snapshotRows: []
    };
  }
  const editingDecisionIds = host._prEditingDecisionIds || (host._prEditingDecisionIds = new Set());
  const isWorkingPosted = host._prWorkingDraft?.status === 'posted';

  let _lazyPlan = null;
  const getPlanLazy = () => {
    if (!_lazyPlan) {
      _lazyPlan = getStationeryPlanMemoized({
        items: state.stationeryItems,
        ledger: state.stationeryMovements,
        purchasePeriod,
        manualOverrides: mode === 'requisition'
          ? (host._prWorkingDraft.rowOverrides || {})
          : (state.stationeryPlanManual || {}),
        settings: state.settings,
        buildPurchasePlanSuggestions,
        canMemoize: mode !== 'requisition'
      });
    }
    return _lazyPlan;
  };

  let stockPeriodikByIdCache = null;
  const getStockPeriodikById = () => {
    if (!stockPeriodikByIdCache) {
      const currentStockReport = getStationeryReportMemoized({
        normalizedItems: normalizeStationeryItems(state.stationeryItems),
        ledger: state.stationeryMovements,
        monthKey: getLocalCurrentMonthKey(),
        settings: state.settings,
        buildStationeryReports
      });
      stockPeriodikByIdCache = new Map(currentStockReport.stockPeriodik.map(s => [String(s.id), s]));
    }
    return stockPeriodikByIdCache;
  };

  const plan = (mode === 'requisition' || activeCard === 'suggestion') ? getPlanLazy() : null;
  const suggestionCount = plan
    ? plan.rows.length
    : normalizeStationeryItems(state.stationeryItems).length;
  const sliced = plan ? sliceTopFavoriteItems(plan.rows, topNVal) : [];
  const visibleSuggestionRows = plan
    ? (searchQ
        ? sliced.filter(r => r.item_name.toLowerCase().includes(searchQ) || r.item_code.toLowerCase().includes(searchQ))
        : sliced)
    : [];

  const reqData = mode === 'requisition'
    ? buildPurchaseRequisitionWorkspaceRows({
        planRows: plan.rows,
        manualItemIds: host._prWorkingDraft.manualItemIds || [],
        rowOverrides: host._prWorkingDraft.rowOverrides || {},
        stationerySettings: stkCfg,
        defaultDecisionToSuggestion: true,
        stockPeriodikById: getStockPeriodikById()
      })
    : null;
  const hasSnapshotRows = isWorkingPosted && Array.isArray(host._prWorkingDraft.snapshotRows) && host._prWorkingDraft.snapshotRows.length > 0;
  const visibleReqRows = mode === 'requisition'
    ? (hasSnapshotRows ? host._prWorkingDraft.snapshotRows : reqData.rows)
    : [];
  const displayWindowDateRange = isWorkingPosted && host._prWorkingDraft.dateRangeLabel
    ? host._prWorkingDraft.dateRangeLabel
    : (plan?.window?.dateRangeLabel || '');

  const persistPrDrafts = async nextRecords => {
    const normalized = normalizeStationeryPrRecords(nextRecords);
    state.stationeryPrDrafts = normalized;
    saveStoredPrDrafts(normalized);
    if (ctx.isDemoMode) {
      saveDemoOpsState(state);
    } else if (ctx.supabase) {
      const { error } = await savePortalSettingsBatch(ctx.supabase, [{ key: STATIONERY_PR_DRAFTS_KEY, value: normalized }]);
      if (error) throw error;
      syncOpsStateCache(state, ctx);
    }
    return normalized;
  };

  const renderPrHistoryRowHtml = d => {
    const isPosted = d.status === 'posted';
    const statusBadge = isPosted
      ? '<span class="status-pill green">posted</span>'
      : '<span class="status-pill gold">draft</span>';
    const periodText = [d.periodLabel || d.purchasePeriod || '-', d.dateRangeLabel].filter(Boolean).join(' · ');
    const actionBtns = isPosted
      ? `
          <button type="button" class="btn btn-sm btn-secondary atk-draft-open" data-id="${esc(d.id)}">Detail</button>
          <button type="button" class="btn btn-sm btn-secondary atk-draft-print" data-id="${esc(d.id)}">Print PR</button>
          <button type="button" class="btn btn-sm btn-secondary atk-draft-xlsx" data-id="${esc(d.id)}">Export XLSX</button>
          ${isRootAdmin ? `<button type="button" class="btn btn-sm btn-secondary atk-pr-unpost" data-id="${esc(d.id)}">Unpost</button>` : ''}
        `
      : `
          <button type="button" class="btn btn-sm btn-secondary atk-draft-open" data-id="${esc(d.id)}">Edit</button>
          <button type="button" class="btn btn-sm btn-secondary atk-draft-print" data-id="${esc(d.id)}">Print PR</button>
          <button type="button" class="btn btn-sm btn-secondary atk-draft-xlsx" data-id="${esc(d.id)}">Export XLSX</button>
          <button type="button" class="btn btn-sm btn-secondary atk-draft-delete" data-id="${esc(d.id)}">Hapus</button>
        `;
    return `
      <tr data-pr-id="${esc(d.id)}" class="emp-row-clickable">
        <td class="nowrap"><code>${esc(d.draftCode)}</code></td>
        <td class="nowrap" data-sort-value="${esc(d.docDate || '')}">${esc(formatDmyDash(d.docDate, '-'))}</td>
        <td>
          <b>${esc(d.title)}</b>
          <small class="table-subline">${esc(periodText)}</small>
        </td>
        <td class="num nowrap"><b>${Number(d.buyItemCount || 0)}</b> / ${Number(d.attachedItemCount || 0)} item</td>
        <td class="c nowrap">${statusBadge}</td>
        <td class="nowrap"><div class="row-actions">${actionBtns}</div></td>
      </tr>
    `;
  };

  const renderPrDecisionCellHtml = r => {
    if (isWorkingPosted) {
      return `
        <div class="atk-pr-decision-wrap">
          <span class="atk-pr-decision-val${r.isDecisionAdjusted ? ' is-adjusted' : ''}"><b>${esc(r.decisionQty)}</b></span>
        </div>
      `;
    }
    const isEditing = editingDecisionIds.has(String(r.id));
    if (isEditing) {
      return `
        <div class="atk-pr-decision-wrap is-editing">
          <input type="number" min="0" step="1" class="input atk-plan-input ops-plan-dec-inp" data-item-id="${esc(r.id)}" data-sug="${esc(r.suggestedPurchaseQty)}" value="${esc(r.decisionQty)}" aria-label="Purchase decision untuk ${esc(r.item_name)}">
          <button type="button" class="btn btn-xs btn-secondary ops-pr-adjust-done" data-adjust-done="${esc(r.id)}">OK</button>
        </div>
      `;
    }
    return `
      <div class="atk-pr-decision-wrap">
        <span class="atk-pr-decision-val${r.isDecisionAdjusted ? ' is-adjusted' : ''}"><b>${esc(r.decisionQty)}</b></span>
        <button type="button" class="btn btn-xs btn-secondary ops-pr-adjust-btn" data-adjust-item="${esc(r.id)}">Sesuaikan Pembelian</button>
      </div>
    `;
  };

  const freqClass = f => {
    if (f === (stkCfg.frequencyTiers?.veryFastLabel || 'Very Fast Moving')) return 'green';
    if (f === (stkCfg.frequencyTiers?.fastLabel || 'Fast Moving')) return 'teal';
    if (f === (stkCfg.frequencyTiers?.slowLabel || 'Slow Moving')) return 'gold';
    return 'muted';
  };

  const renderReqRowHtml = r => `
    <tr data-plan-id="${esc(r.id)}">
      <td class="col-tight c nowrap">
        <b>#${r.priority ?? r.rank}</b>
        ${(!isWorkingPosted && r.isManualAdded) ? `<button type="button" class="btn btn-xs btn-secondary pr-manual-remove" data-item-id="${esc(r.id)}" title="Keluarkan item manual" style="margin-left:4px;padding:1px 6px">×</button>` : ''}
      </td>
      <td class="col-item"><b>${esc(r.item_name)}</b>${r.frequencyMultiplier === 1.5 ? ' <span class="pill teal">×1.5</span>' : ''}</td>
      <td class="num col-tight col-num-fit">${r.currentStock}</td>
      <td class="num col-tight col-num-fit"><b>${r.periodRequirement}</b></td>
      <td class="num col-tight col-num-fit">${r.minStock}</td>
      <td class="num col-tight col-num-fit">${r.warehouseCapacity > 0 ? r.warehouseCapacity : '<span class="ops-muted">Tak Terbatas</span>'}</td>
      <td class="col-tight col-unit-fit">${esc(r.unit)}</td>
      <td class="num col-tight col-num-fit"><b>${r.suggestedPurchaseQty}</b></td>
      <td class="col-tight col-unit-fit">${esc(r.purchaseUnit)}</td>
      <td class="col-tight col-freq-fit"><span class="status-pill ${freqClass(r.frequency)}">${esc(r.frequency)}</span></td>
      <td class="num col-tight atk-pr-decision-cell" data-dec-cell="${esc(r.id)}">${renderPrDecisionCellHtml(r)}</td>
      <td class="col-tight col-unit-fit">${esc(r.purchaseUnit)}</td>
    </tr>
  `;

  const renderPlanSuggestionRowHtml = r => `
    <tr data-plan-id="${esc(r.id)}">
      <td class="col-tight c"><b>#${r.priority ?? r.rank}</b></td>
      <td class="col-item"><b>${esc(r.item_name)}</b>${r.frequencyMultiplier === 1.5 ? ' <span class="pill teal">×1.5</span>' : ''}</td>
      <td class="num col-tight col-num-fit">${r.currentStock}</td>
      <td class="num col-tight col-num-fit"><b>${r.periodRequirement}</b></td>
      <td class="num col-tight col-num-fit">${r.minStock}</td>
      <td class="num col-tight col-num-fit">${r.warehouseCapacity > 0 ? r.warehouseCapacity : '<span class="ops-muted">Tak Terbatas</span>'}</td>
      <td class="col-tight col-unit-fit">${esc(r.unit)}</td>
      <td class="num col-tight col-num-fit"><b>${r.suggestedPurchaseQty}</b></td>
      <td class="col-tight col-unit-fit">${esc(r.purchaseUnit)}</td>
      <td class="col-tight col-freq-fit"><span class="status-pill ${freqClass(r.frequency)}">${esc(r.frequency)}</span></td>
    </tr>
  `;

  let filteredPrRecords = [];
  if (mode === 'requisition') {
    const workingStatusPill = isWorkingPosted
      ? '<span class="status-pill green">posted</span>'
      : '<span class="status-pill gold">draft</span>';
    const editorButtonsHtml = isWorkingPosted
      ? `
          <button type="button" class="btn btn-secondary" id="ops-pr-back">&larr; Kembali ke Suggestion</button>
          ${isRootAdmin ? '<button type="button" class="btn btn-secondary" id="ops-pr-unpost">Unpost</button>' : ''}
          <button type="button" class="btn btn-secondary" id="ops-pr-xlsx">Export XLSX</button>
          <button type="button" class="btn btn-primary" id="ops-pr-print">Print Purchase Requisition</button>
        `
      : `
          <button type="button" class="btn btn-secondary" id="ops-pr-back">&larr; Kembali ke Suggestion</button>
          ${host._prWorkingDraft?.id ? '<button type="button" class="btn btn-danger" id="ops-pr-delete-draft">Hapus</button>' : ''}
          <button type="button" class="btn btn-secondary" id="ops-pr-save-draft">Simpan Draft</button>
          <button type="button" class="btn btn-primary" id="ops-pr-post">Posting PR</button>
          <button type="button" class="btn btn-secondary" id="ops-pr-xlsx">Export XLSX</button>
          <button type="button" class="btn btn-secondary" id="ops-pr-print">Print Purchase Requisition</button>
        `;
    const disableManualAdd = isWorkingPosted || !reqData.availableToAdd.length;

    host.innerHTML = `
      <div class="ops-stack">
        <div class="card ops-card">
          <div class="ops-head">
            <div>
              <h2>Plan Purchase Requisition</h2>
              <div style="margin-top:4px;display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <code class="atk-pr-draft-code">${esc(host._prWorkingDraft.draftCode)}</code>
                ${workingStatusPill}
              </div>
            </div>
            <div class="ops-actions">
              ${editorButtonsHtml}
            </div>
          </div>

          <div class="ops-form-grid atk-pr-controls-grid" style="margin-top:12px">
            <label class="ops-field">
              <span>Purchase Period</span>
              <select id="ops-plan-period" class="input" ${isWorkingPosted ? 'disabled' : ''}>
                <option value="1w" ${purchasePeriod === '1w' ? 'selected' : ''}>Weekly</option>
                <option value="2w" ${purchasePeriod === '2w' ? 'selected' : ''}>Bi-Weekly (2 Weeks)</option>
                <option value="1m" ${purchasePeriod === '1m' ? 'selected' : ''}>Monthly</option>
              </select>
            </label>
            <label class="ops-field atk-plan-window-field">
              <span>Planning Window</span>
              <input type="text" class="input atk-plan-window-input" value="${esc(displayWindowDateRange)}" readonly>
            </label>
            <div class="ops-field">
              <span>Tambah Item Manual</span>
              <div class="atk-pr-add-manual">
                <select id="pr-manual-item-sel" class="input" ${disableManualAdd ? 'disabled' : ''}>
                  ${isWorkingPosted
                    ? '<option value="">PR sudah di-post</option>'
                    : (reqData.availableToAdd.length
                        ? '<option value="">-- Pilih item untuk ditambah --</option>' + reqData.availableToAdd.map(r => `<option value="${esc(r.id)}">Rank #${r.favRank ?? r.rank} · ${esc(r.item_name)} (Stok: ${r.currentStock} ${esc(r.unit)})</option>`).join('')
                        : '<option value="">Semua item sudah masuk daftar</option>')}
                </select>
                <button type="button" class="btn btn-secondary" id="pr-manual-item-add" ${disableManualAdd ? 'disabled' : ''}>+ Tambah</button>
              </div>
            </div>
          </div>
        </div>

        <div class="card ops-card">
          <div class="table-wrap atk-compact-wrap">
            <table class="atk-pr-table atk-compact-table">
              <thead>
                <tr>
                  <th class="col-tight c">Priority</th>
                  <th class="col-item">Nama Item</th>
                  <th class="num col-tight col-num-fit">Stok Saat ini</th>
                  <th class="num col-tight col-num-fit">${esc(plan.window.requirementColumnLabel)}</th>
                  <th class="num col-tight col-num-fit">Stok Minimal</th>
                  <th class="num col-tight col-num-fit">Kapasitas Gudang</th>
                  <th class="col-tight col-unit-fit">Satuan</th>
                  <th class="num col-tight col-num-fit">Saran Pembelian (Qty)</th>
                  <th class="col-tight col-unit-fit">Satuan Pembelian</th>
                  <th class="col-tight col-freq-fit">Keterangan</th>
                  <th class="num col-tight">Keputusan Pembelian</th>
                  <th class="col-tight col-unit-fit">Satuan</th>
                </tr>
              </thead>
              <tbody id="ops-pr-req-tbody"></tbody>
            </table>
          </div>
        </div>
      </div>
    `;
    renderChunkedRows(
      host.querySelector('#ops-pr-req-tbody'),
      visibleReqRows,
      renderReqRowHtml,
      { initialCount: 25, chunkSize: 35, emptyHtml: '<tr><td colspan="12" class="empty">Belum ada item pada Purchase Requisition.</td></tr>' }
    );
  } else {
    filteredPrRecords = activeCard === 'history' ? filterStationeryPrRecords(prRecords, prSearchQuery) : [];
    const activeBodyCardHtml = activeCard === 'history'
      ? `
        <div class="card ops-card">
          <div class="ops-head">
            <div>
              <h3>Purchase Requisition (<span id="ops-pr-history-count">${filteredPrRecords.length}</span>)</h3>
            </div>
            <div class="ops-actions">
              <input id="ops-pr-history-search" type="search" class="input" value="${esc(prSearchQuery)}" placeholder="Cari nomor PR, tanggal, judul, periode, status, item..." aria-label="Cari Purchase Requisition">
            </div>
          </div>
          <div class="table-wrap atk-grid-wrap" style="margin-top:12px">
            <table class="atk-grid-table">
              <thead>
                <tr>
                  <th>Nomor PR</th>
                  <th>Tanggal</th>
                  <th>Judul &amp; Periode</th>
                  <th class="num">Item Dibeli</th>
                  <th class="c">Status</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody id="ops-pr-history-tbody"></tbody>
            </table>
          </div>
        </div>
      `
      : `
        <div class="card ops-card">
          <div class="ops-head">
            <div>
              <h3>Purchase Plan Suggestion</h3>
            </div>
            <div class="ops-actions">
              <button type="button" class="btn btn-secondary" id="ops-srep-atk-print">Print Plan</button>
              <button type="button" class="btn btn-secondary" id="ops-srep-atk-xlsx">Export Excel</button>
            </div>
          </div>
          <div class="ops-form-grid" style="margin-top:10px">
            <label class="ops-field">
              <span>Purchase Period</span>
              <select id="ops-plan-period" class="input">
                <option value="1w" ${purchasePeriod === '1w' ? 'selected' : ''}>Weekly</option>
                <option value="2w" ${purchasePeriod === '2w' ? 'selected' : ''}>Bi-Weekly (2 Weeks)</option>
                <option value="1m" ${purchasePeriod === '1m' ? 'selected' : ''}>Monthly</option>
              </select>
            </label>
            <label class="ops-field atk-plan-window-field">
              <span>Next Planning Window</span>
              <input type="text" class="input atk-plan-window-input" id="ops-plan-window" value="${esc(plan.window.dateRangeLabel)}" readonly>
            </label>
            <label class="ops-field">
              <span>Show Rows</span>
              <select id="ops-plan-topn" class="input">
                <option value="all" ${topNVal === 'all' ? 'selected' : ''}>All Rows (${suggestionCount})</option>
                <option value="15" ${topNVal === '15' ? 'selected' : ''}>Top 15</option>
                <option value="25" ${topNVal === '25' ? 'selected' : ''}>Top 25</option>
                <option value="50" ${topNVal === '50' ? 'selected' : ''}>Top 50</option>
              </select>
            </label>
            <label class="ops-field">
              <span>Search Item</span>
              <input type="search" id="ops-plan-search" class="input" value="${esc(host.dataset.atkPlanSearch || '')}" placeholder="Filter item name...">
            </label>
          </div>
          <div class="table-wrap atk-compact-wrap" style="margin-top:12px">
            <table class="atk-compact-table">
              <thead>
                <tr>
                  <th class="col-tight c">Priority</th>
                  <th class="col-item">Nama Item</th>
                  <th class="num col-tight col-num-fit">Stok Saat ini</th>
                  <th class="num col-tight col-num-fit">${esc(plan.window.requirementColumnLabel)}</th>
                  <th class="num col-tight col-num-fit">Stok Minimal</th>
                  <th class="num col-tight col-num-fit">Kapasitas Gudang</th>
                  <th class="col-tight col-unit-fit">Satuan</th>
                  <th class="num col-tight col-num-fit">Saran Pembelian (Qty)</th>
                  <th class="col-tight col-unit-fit">Satuan Pembelian</th>
                  <th class="col-tight col-freq-fit">Keterangan</th>
                </tr>
              </thead>
              <tbody id="ops-plan-tbody"></tbody>
            </table>
          </div>
        </div>
      `;

    host.innerHTML = `
      <div class="ops-stack">
        <div class="card ops-card">
          <div class="ops-head">
            <div>
              <h2>Purchase Plan Suggestion</h2>
            </div>
            <div class="ops-actions">
              <button type="button" class="btn btn-primary" id="ops-pr-create-btn">+ Buat Plan Purchase Requisition</button>
            </div>
          </div>
          <div class="drv-report-cards" role="tablist" aria-label="Pilih tampilan Purchase Plan">
            <button type="button" class="drv-report-card ${activeCard === 'suggestion' ? 'is-active' : ''}" data-atk-plan-card="suggestion" role="tab" aria-selected="${activeCard === 'suggestion'}">
              <div class="drv-report-card-title">1. Purchase Plan Suggestion (${suggestionCount})</div>
            </button>
            <button type="button" class="drv-report-card ${activeCard === 'history' ? 'is-active' : ''}" data-atk-plan-card="history" role="tab" aria-selected="${activeCard === 'history'}">
              <div class="drv-report-card-title">2. Purchase Requisition (${prRecords.length})</div>
            </button>
          </div>
        </div>

        <div id="ops-atk-tab-body">${activeBodyCardHtml}</div>
      </div>
    `;
  }

  host.querySelectorAll('[data-atk-plan-card]').forEach(btn => {
    btn.addEventListener('click', () => {
      host.dataset.atkPlanCard = btn.dataset.atkPlanCard === 'history' ? 'history' : 'suggestion';
      renderStationeryReportsView(host, ctx);
    });
  });

  if (mode === 'requisition' && !isWorkingPosted) {
    const manualSel = host.querySelector('#pr-manual-item-sel');
    if (manualSel) {
      enhanceSearchableSelect(manualSel, { placeholder: 'Ketik nama atau rank item ATK…' });
    }
  }

  host.querySelector('#ops-plan-period')?.addEventListener('change', e => {
    if (mode === 'requisition' && isWorkingPosted) return;
    host.dataset.atkPlanPeriod = e.target.value || '1w';
    renderStationeryReportsView(host, ctx);
  });

  host.querySelector('#ops-plan-topn')?.addEventListener('change', e => {
    host.dataset.atkPlanTopN = e.target.value || 'all';
    renderStationeryReportsView(host, ctx);
  });

  const planTbody = host.querySelector('#ops-plan-tbody');
  const paintPlanSearchBody = () => {
    if (!planTbody) return;
    const q = (host.dataset.atkPlanSearch || '').trim().toLowerCase();
    const rows = q
      ? sliced.filter(r => r.item_name.toLowerCase().includes(q) || r.item_code.toLowerCase().includes(q))
      : sliced;
    renderChunkedRows(planTbody, rows, renderPlanSuggestionRowHtml, {
      initialCount: 25,
      chunkSize: 35,
      emptyHtml: '<tr><td colspan="10" class="empty">No items match the current filter.</td></tr>'
    });
  };
  if (planTbody) paintPlanSearchBody();

  let planSearchTimer = null;
  host.querySelector('#ops-plan-search')?.addEventListener('input', e => {
    host.dataset.atkPlanSearch = e.target.value || '';
    clearTimeout(planSearchTimer);
    planSearchTimer = setTimeout(() => paintPlanSearchBody(), 120);
  });

  const prHistoryTbody = host.querySelector('#ops-pr-history-tbody');
  const prHistoryCountEl = host.querySelector('#ops-pr-history-count');
  const paintPrHistoryBody = list => renderChunkedRows(prHistoryTbody, list, renderPrHistoryRowHtml, {
    initialCount: 25,
    chunkSize: 35,
    emptyHtml: `<tr><td colspan="6" class="empty">${prSearchQuery.trim() ? 'Tidak ada Purchase Requisition yang cocok dengan pencarian.' : 'Belum ada Purchase Requisition.'}</td></tr>`
  });
  if (prHistoryTbody) paintPrHistoryBody(filteredPrRecords);

  let prSearchTimer = null;
  host.querySelector('#ops-pr-history-search')?.addEventListener('input', e => {
    prSearchQuery = e.target.value || '';
    host.dataset.atkPrSearch = prSearchQuery;
    clearTimeout(prSearchTimer);
    prSearchTimer = setTimeout(() => {
      const nextFiltered = filterStationeryPrRecords(prRecords, prSearchQuery);
      paintPrHistoryBody(nextFiltered);
      if (prHistoryCountEl) prHistoryCountEl.textContent = String(nextFiltered.length);
    }, 120);
  });

  host.querySelector('#ops-pr-create-btn')?.addEventListener('click', () => {
    const prepDef = resolveEmpDefault(prCfg.defaultPreparedNik, prCfg.defaultPreparedName, prCfg.defaultPreparedTitle);
    const appDef = resolveEmpDefault(prCfg.defaultApprovedNik, prCfg.defaultApprovedName, prCfg.defaultApprovedTitle);
    const todayIso = getLocalTodayIso();
    const planWin = getPlanLazy().window;
    host._prWorkingDraft = {
      id: '',
      status: 'draft',
      draftCode: buildNextPrDraftCode(prRecords, prCfg.draftPrefix || 'PR', todayIso),
      title: `${prCfg.defaultDraftTitle || 'Purchase Requisition ATK'} (${planWin.periodLabel})`,
      docDate: todayIso,
      locationLabel: prCfg.locationLabel || 'Pasuruan',
      preparedBy: prepDef,
      approvedBy: appDef,
      manualItemIds: [],
      rowOverrides: {},
      snapshotRows: []
    };
    host._prEditingDecisionIds = new Set();
    host.dataset.atkPlanMode = 'requisition';
    renderStationeryReportsView(host, ctx);
  });

  host.querySelector('#ops-pr-back')?.addEventListener('click', () => {
    host.dataset.atkPlanMode = 'list';
    host.dataset.atkPlanCard = 'suggestion';
    renderStationeryReportsView(host, ctx);
  });

  const wdRef = host._prWorkingDraft;
  const syncDraftWithPrConfig = target => {
    const prepDef = resolveEmpDefault(prCfg.defaultPreparedNik, prCfg.defaultPreparedName, prCfg.defaultPreparedTitle);
    const appDef = resolveEmpDefault(prCfg.defaultApprovedNik, prCfg.defaultApprovedName, prCfg.defaultApprovedTitle);
    return {
      ...target,
      draftCode: String(target.draftCode || '').trim() || buildNextPrDraftCode(prRecords, prCfg.draftPrefix || 'PR', target.docDate),
      title: String(target.title || '').trim() || `${prCfg.defaultDraftTitle || 'Purchase Requisition ATK'} (${getPlanLazy().window.periodLabel})`,
      docDate: target.docDate || getLocalTodayIso(),
      locationLabel: prCfg.locationLabel || target.locationLabel || 'Pasuruan',
      preparedBy: prepDef,
      approvedBy: appDef
    };
  };

  host.querySelector('#pr-manual-item-add')?.addEventListener('click', () => {
    if (isWorkingPosted) return;
    const itemId = host.querySelector('#pr-manual-item-sel')?.value;
    if (!itemId) return;
    if (!Array.isArray(wdRef.manualItemIds)) wdRef.manualItemIds = [];
    if (!wdRef.manualItemIds.includes(itemId)) wdRef.manualItemIds.push(itemId);
    renderStationeryReportsView(host, ctx);
  });

  const updateWorkingRow = (itemId, field, value) => {
    if (isWorkingPosted) return;
    if (!wdRef.rowOverrides) wdRef.rowOverrides = {};
    const prevRow = { ...(wdRef.rowOverrides[itemId] || {}) };
    if (field === 'minPurchase') {
      prevRow.minPurchase = Math.max(1, Number(value) || 1);
    } else if (field === 'decisionQty') {
      prevRow.decisionQty = value === '' ? '' : String(Math.max(0, Number(value) || 0));
    } else if (field === 'note') {
      prevRow.note = String(value || '');
    }
    wdRef.rowOverrides[itemId] = prevRow;
  };

  const reqRowById = new Map(visibleReqRows.map(r => [String(r.id), r]));
  const prTable = host.querySelector('.atk-pr-table');
  prTable?.addEventListener('click', e => {
    if (isWorkingPosted) return;
    const remBtn = e.target.closest('.pr-manual-remove');
    if (remBtn) {
      const id = remBtn.dataset.itemId;
      wdRef.manualItemIds = (wdRef.manualItemIds || []).filter(x => x !== id);
      renderStationeryReportsView(host, ctx);
      return;
    }
    const adjBtn = e.target.closest('.ops-pr-adjust-btn');
    if (adjBtn) {
      const itemId = String(adjBtn.dataset.adjustItem || '');
      const rowObj = reqRowById.get(itemId);
      const cell = adjBtn.closest('.atk-pr-decision-cell');
      if (!rowObj || !cell) return;
      editingDecisionIds.add(itemId);
      const curDec = wdRef.rowOverrides?.[itemId]?.decisionQty ?? rowObj.decisionQty;
      cell.innerHTML = renderPrDecisionCellHtml({ ...rowObj, decisionQty: curDec });
      const inp = cell.querySelector('.ops-plan-dec-inp');
      inp?.focus();
      inp?.select();
      return;
    }
    const doneBtn = e.target.closest('.ops-pr-adjust-done');
    if (doneBtn) {
      const itemId = String(doneBtn.dataset.adjustDone || '');
      const rowObj = reqRowById.get(itemId);
      const cell = doneBtn.closest('.atk-pr-decision-cell');
      if (!rowObj || !cell) return;
      editingDecisionIds.delete(itemId);
      const curDecRaw = wdRef.rowOverrides?.[itemId]?.decisionQty;
      const curDec = curDecRaw !== undefined && curDecRaw !== '' ? String(curDecRaw) : String(rowObj.suggestedPurchaseQty);
      const isAdj = curDec !== String(rowObj.suggestedPurchaseQty);
      cell.innerHTML = renderPrDecisionCellHtml({ ...rowObj, decisionQty: curDec, isDecisionAdjusted: isAdj });
    }
  });

  prTable?.addEventListener('input', e => {
    if (isWorkingPosted) return;
    const inp = e.target.closest('.ops-plan-dec-inp');
    if (!inp) return;
    updateWorkingRow(inp.dataset.itemId, 'decisionQty', inp.value);
  });

  prTable?.addEventListener('keydown', e => {
    if (isWorkingPosted) return;
    const inp = e.target.closest('.ops-plan-dec-inp');
    if (!inp || e.key !== 'Enter') return;
    e.preventDefault();
    inp.closest('.atk-pr-decision-cell')?.querySelector('.ops-pr-adjust-done')?.click();
  });

  const buildLiveReqRowsForWorking = () => buildPurchaseRequisitionWorkspaceRows({
    planRows: getPlanLazy().rows,
    manualItemIds: wdRef.manualItemIds || [],
    rowOverrides: wdRef.rowOverrides || {},
    stationerySettings: stkCfg,
    defaultDecisionToSuggestion: true,
    stockPeriodikById: getStockPeriodikById()
  });

  host.querySelector('#ops-pr-save-draft')?.addEventListener('click', async () => {
    if (isWorkingPosted) return;
    const synced = syncDraftWithPrConfig(wdRef);
    const code = synced.draftCode;
    const title = synced.title;
    const liveReqData = buildLiveReqRowsForWorking();
    const buyItemCount = liveReqData.rows.filter(r => r.decisionQty !== '' && Number(r.decisionQty) > 0).length;
    const nowIso = new Date().toISOString();
    const draftId = wdRef.id || `pr-draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const existing = prById.get(String(draftId));
    const planWin = getPlanLazy().window;

    const record = {
      id: draftId,
      status: 'draft',
      draftCode: code,
      title,
      purchasePeriod,
      periodLabel: planWin.periodLabel,
      dateRangeLabel: planWin.dateRangeLabel,
      requirementColumnLabel: planWin.requirementColumnLabel,
      docDate: synced.docDate || getLocalTodayIso(),
      locationLabel: synced.locationLabel,
      preparedBy: synced.preparedBy,
      approvedBy: synced.approvedBy,
      manualItemIds: [...(wdRef.manualItemIds || [])],
      rowOverrides: structuredClone(wdRef.rowOverrides || {}),
      snapshotRows: [],
      buyItemCount,
      attachedItemCount: liveReqData.rows.length,
      postedAt: '',
      postedBy: '',
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso
    };
    host._prWorkingDraft = structuredClone(record);

    const nextDrafts = [record, ...prRecords.filter(d => d.id !== draftId)];
    try {
      await persistPrDrafts(nextDrafts);
      void recordWorkspaceActivity(ctx, {
        module: 'stationery',
        action: 'save_pr_draft',
        status: 'success',
        target_type: 'purchase_requisition',
        target_id: String(code || draftId),
        summary: `Simpan draft PR ${code} (${buyItemCount} item beli)`,
        details: { title, purchase_period: purchasePeriod, buy_item_count: buyItemCount }
      });
      await renderStationeryReportsView(host, ctx);
      showInlineBanner(host, `Draft "${code} — ${title}" berhasil disimpan.`, 'ok');
    } catch (err) {
      void recordWorkspaceActivity(ctx, {
        module: 'stationery',
        action: 'save_pr_draft',
        status: 'failed',
        target_type: 'purchase_requisition',
        target_id: String(code || draftId),
        summary: `Gagal simpan draft PR ${code}`,
        error_message: formatAppError(err, 'Gagal menyimpan draft PR.')
      });
      showInlineBanner(host, `Gagal menyimpan draft PR: ${formatAppError(err)}`, 'error');
    }
  });

  host.querySelector('#ops-pr-post')?.addEventListener('click', async () => {
    if (isWorkingPosted) return;
    const postBtn = host.querySelector('#ops-pr-post');
    if (postBtn) {
      postBtn.disabled = true;
      postBtn.textContent = 'Memposting…';
    }
    const synced = syncDraftWithPrConfig(wdRef);
    const liveReqData = buildLiveReqRowsForWorking();
    const nowIso = new Date().toISOString();
    const prId = wdRef.id || `pr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const existing = prById.get(String(prId));
    const postedRecord = buildPostedPrRecord({
      draft: {
        ...synced,
        id: prId,
        purchasePeriod,
        createdAt: existing?.createdAt || nowIso
      },
      reqRows: liveReqData.rows,
      periodWindow: getPlanLazy().window,
      postedBy: ctx.profile?.full_name || ctx.profile?.username || 'HR Admin',
      nowIso
    });
    const nextRecords = [postedRecord, ...prRecords.filter(d => d.id !== prId)];
    try {
      await persistPrDrafts(nextRecords);
      host._prWorkingDraft = structuredClone(postedRecord);
      host._prEditingDecisionIds = new Set();
      void recordWorkspaceActivity(ctx, {
        module: 'stationery',
        action: 'post_pr',
        status: 'success',
        target_type: 'purchase_requisition',
        target_id: String(postedRecord.draftCode || prId),
        summary: `Post Purchase Requisition ${postedRecord.draftCode}`,
        details: { title: postedRecord.title, buy_item_count: postedRecord.buyItemCount || 0 }
      });
      await renderStationeryReportsView(host, ctx);
      showInlineBanner(host, `Purchase Requisition "${postedRecord.draftCode}" berhasil di-Post.`, 'ok');
    } catch (err) {
      void recordWorkspaceActivity(ctx, {
        module: 'stationery',
        action: 'post_pr',
        status: 'failed',
        target_type: 'purchase_requisition',
        target_id: String(postedRecord.draftCode || prId),
        summary: `Gagal post PR ${postedRecord.draftCode || ''}`,
        error_message: formatAppError(err, 'Gagal memposting PR.')
      });
      if (postBtn) {
        postBtn.disabled = false;
        postBtn.textContent = 'Posting PR';
      }
      showInlineBanner(host, `Gagal memposting PR: ${formatAppError(err)}`, 'error');
    }
  });

  const triggerPrUnpost = async target => {
    if (!isRootAdmin || !target || target.status !== 'posted') return;
    const { openConfirmDialog } = await import('../admin-modals.js?v=20261124-hrga-workspace-22');
    const confirmed = await openConfirmDialog({
      title: `Unpost ${target.draftCode}`,
      message: `Unpost ${target.draftCode} (${target.title}) agar status kembali menjadi Draft dan dapat diedit?`,
      confirmLabel: 'Unpost',
      danger: false
    });
    if (!confirmed) return;

    try {
      const unlocked = unpostPrRecord(target);
      const nextRecords = [unlocked, ...prRecords.filter(d => d.id !== unlocked.id)];
      await persistPrDrafts(nextRecords);
      if (host._prWorkingDraft?.id === unlocked.id) {
        host._prWorkingDraft = structuredClone(unlocked);
        host._prEditingDecisionIds = new Set();
      }
      void recordWorkspaceActivity(ctx, {
        module: 'stationery',
        action: 'unpost_pr',
        status: 'success',
        target_type: 'purchase_requisition',
        target_id: String(unlocked.draftCode || unlocked.id),
        summary: `Unpost PR ${unlocked.draftCode} menjadi Draft`
      });
      await renderStationeryReportsView(host, ctx);
      showInlineBanner(host, `Purchase Requisition "${unlocked.draftCode}" di-unpost menjadi Draft.`, 'ok');
    } catch (err) {
      void recordWorkspaceActivity(ctx, {
        module: 'stationery',
        action: 'unpost_pr',
        status: 'failed',
        target_type: 'purchase_requisition',
        target_id: String(target.draftCode || target.id),
        summary: `Gagal unpost PR ${target.draftCode || ''}`,
        error_message: formatAppError(err, 'Gagal unpost PR.')
      });
      showInlineBanner(host, `Gagal unpost PR: ${formatAppError(err)}`, 'error');
    }
  };

  host.querySelector('#ops-pr-unpost')?.addEventListener('click', () => {
    if (!isRootAdmin || !isWorkingPosted) return;
    const target = prById.get(String(wdRef.id)) || wdRef;
    void triggerPrUnpost(target);
  });

  const triggerPrDraftDelete = async target => {
    if (!target || target.status !== 'draft') return;
    const { openConfirmDialog } = await import('../admin-modals.js?v=20261124-hrga-workspace-22');
    const confirmed = await openConfirmDialog({
      title: `Hapus Draft ${target.draftCode || 'PR'}`,
      message: `Hapus draft Purchase Requisition ${target.draftCode || ''} (${target.title || ''})? Tindakan ini tidak dapat dibatalkan.`,
      confirmLabel: 'Hapus',
      cancelLabel: 'Batal',
      danger: true
    });
    if (!confirmed) return;

    const id = String(target.id || '');
    const nextDrafts = prRecords.filter(d => d.id !== id);
    if (host._prWorkingDraft?.id === id) {
      host._prWorkingDraft = { ...host._prWorkingDraft, id: '' };
      if (mode === 'requisition') {
        host.dataset.atkPlanMode = 'list';
        host.dataset.atkPlanCard = 'history';
      }
    }
    try {
      await persistPrDrafts(nextDrafts);
      void recordWorkspaceActivity(ctx, {
        module: 'stationery',
        action: 'delete_pr_draft',
        status: 'success',
        target_type: 'purchase_requisition',
        target_id: String(target.draftCode || id),
        summary: `Hapus draft PR ${target.draftCode || id}`
      });
      await renderStationeryReportsView(host, ctx);
      showInlineBanner(host, 'Draft Purchase Requisition dihapus.', 'ok');
    } catch (err) {
      void recordWorkspaceActivity(ctx, {
        module: 'stationery',
        action: 'delete_pr_draft',
        status: 'failed',
        target_type: 'purchase_requisition',
        target_id: String(target.draftCode || id),
        summary: `Gagal hapus draft PR ${target.draftCode || id}`,
        error_message: formatAppError(err, 'Gagal menghapus draft PR.')
      });
      showInlineBanner(host, `Gagal menghapus draft PR: ${formatAppError(err)}`, 'error');
    }
  };

  host.querySelector('#ops-pr-delete-draft')?.addEventListener('click', () => {
    if (isWorkingPosted || !wdRef?.id) return;
    const target = prById.get(String(wdRef.id)) || wdRef;
    if (target && target.status === 'draft') void triggerPrDraftDelete(target);
  });

  const resolveWorkingPrintContext = () => {
    const synced = syncDraftWithPrConfig(wdRef);
    const liveReqData = hasSnapshotRows ? { rows: wdRef.snapshotRows } : buildLiveReqRowsForWorking();
    const planWin = getPlanLazy().window;
    const printWindow = hasSnapshotRows
      ? {
          ...planWin,
          periodLabel: wdRef.periodLabel || planWin.periodLabel,
          dateRangeLabel: wdRef.dateRangeLabel || planWin.dateRangeLabel,
          requirementColumnLabel: wdRef.requirementColumnLabel || planWin.requirementColumnLabel
        }
      : planWin;
    return { synced, reqRows: liveReqData.rows, printWindow };
  };

  host.querySelector('#ops-pr-print')?.addEventListener('click', async () => {
    const { synced, reqRows, printWindow } = resolveWorkingPrintContext();
    const [{ title, pagesHtml }, { openDomPrintPreview }] = await Promise.all([
      buildPurchaseRequisitionPrintPagesHtml({
        draft: synced,
        reqRows,
        periodWindow: printWindow,
        stationerySettings: stkCfg
      }),
      loadDriverReportsModule()
    ]);
    openDomPrintPreview({
      title,
      pagesHtml,
      landscape: true,
      mixed: true
    });
  });

  host.querySelector('#ops-pr-xlsx')?.addEventListener('click', async () => {
    const { synced, reqRows, printWindow } = resolveWorkingPrintContext();
    const { filename, sheets } = buildPurchaseRequisitionXlsxSheets({
      draft: synced,
      reqRows,
      periodWindow: printWindow,
      stationerySettings: stkCfg,
      formatDate: formatIndoLongDate
    });
    await exportMultiSheetAoaXlsx(filename, sheets);
  });

  const openPrRecord = target => {
    if (!target) return;
    host._prWorkingDraft = structuredClone(target);
    host._prEditingDecisionIds = new Set();
    host.dataset.atkPlanPeriod = target.purchasePeriod || '1w';
    host.dataset.atkPlanMode = 'requisition';
    renderStationeryReportsView(host, ctx);
  };

  const resolvePrRecordPrintContext = target => {
    const dPlan = buildPurchasePlanSuggestions({
      items: state.stationeryItems,
      ledger: state.stationeryMovements,
      purchasePeriod: target.purchasePeriod || '1w',
      referenceDate: new Date(),
      manualOverrides: target.rowOverrides || {},
      settings: state.settings
    });
    const useSnapshot = target.status === 'posted' && Array.isArray(target.snapshotRows) && target.snapshotRows.length > 0;
    const dReq = useSnapshot
      ? { rows: target.snapshotRows }
      : buildPurchaseRequisitionWorkspaceRows({
          planRows: dPlan.rows,
          manualItemIds: target.manualItemIds || [],
          rowOverrides: target.rowOverrides || {},
          stationerySettings: stkCfg,
          defaultDecisionToSuggestion: true,
          stockPeriodikById: getStockPeriodikById()
        });
    const dWindow = useSnapshot
      ? {
          ...dPlan.window,
          periodLabel: target.periodLabel || dPlan.window.periodLabel,
          dateRangeLabel: target.dateRangeLabel || dPlan.window.dateRangeLabel,
          requirementColumnLabel: target.requirementColumnLabel || dPlan.window.requirementColumnLabel
        }
      : dPlan.window;
    return {
      synced: syncDraftWithPrConfig(target),
      reqRows: dReq.rows,
      printWindow: dWindow
    };
  };

  const printPrRecord = async target => {
    if (!target) return;
    const { synced, reqRows, printWindow } = resolvePrRecordPrintContext(target);
    const [{ title, pagesHtml }, { openDomPrintPreview }] = await Promise.all([
      buildPurchaseRequisitionPrintPagesHtml({
        draft: synced,
        reqRows,
        periodWindow: printWindow,
        stationerySettings: stkCfg
      }),
      loadDriverReportsModule()
    ]);
    openDomPrintPreview({ title, pagesHtml, landscape: true, mixed: true });
  };

  const exportPrRecordXlsx = async target => {
    if (!target) return;
    const { synced, reqRows, printWindow } = resolvePrRecordPrintContext(target);
    const { filename, sheets } = buildPurchaseRequisitionXlsxSheets({
      draft: synced,
      reqRows,
      periodWindow: printWindow,
      stationerySettings: stkCfg,
      formatDate: formatIndoLongDate
    });
    await exportMultiSheetAoaXlsx(filename, sheets);
  };

  prHistoryTbody?.addEventListener('click', async e => {
    const openBtn = e.target.closest('.atk-draft-open');
    if (openBtn) {
      openPrRecord(prById.get(String(openBtn.dataset.id)));
      return;
    }
    const printBtn = e.target.closest('.atk-draft-print');
    if (printBtn) {
      await printPrRecord(prById.get(String(printBtn.dataset.id)));
      return;
    }
    const xlsxBtn = e.target.closest('.atk-draft-xlsx');
    if (xlsxBtn) {
      await exportPrRecordXlsx(prById.get(String(xlsxBtn.dataset.id)));
      return;
    }
    const unpostBtn = e.target.closest('.atk-pr-unpost');
    if (unpostBtn) {
      const target = prById.get(String(unpostBtn.dataset.id));
      if (target && target.status === 'posted' && isRootAdmin) {
        await triggerPrUnpost(target);
      }
      return;
    }
    const delBtn = e.target.closest('.atk-draft-delete');
    if (delBtn) {
      const id = String(delBtn.dataset.id || '');
      const target = prById.get(id);
      if (!target || target.status !== 'draft') return;
      await triggerPrDraftDelete(target);
      return;
    }
    if (e.target.closest('button, a, input, select, .row-actions')) return;
    const tr = e.target.closest('tr[data-pr-id]');
    if (tr) {
      openPrRecord(prById.get(String(tr.dataset.prId)));
    }
  });

  host.querySelector('#ops-srep-atk-xlsx')?.addEventListener('click', async () => {
    const activePlan = getPlanLazy();
    const aoa = [
      ['Purchase Period', activePlan.window.periodLabel, 'Planning Window', activePlan.window.dateRangeLabel],
      ['Priority', 'Nama Item', 'Stok Saat ini', activePlan.window.requirementColumnLabel, 'Stok Minimal', 'Kapasitas Gudang', 'Satuan', 'Saran Pembelian (Qty)', 'Satuan Pembelian', 'Keterangan'],
      ...visibleSuggestionRows.map(r => [
        r.priority ?? r.rank,
        r.item_name,
        r.currentStock,
        r.periodRequirement,
        r.minStock,
        r.warehouseCapacity > 0 ? r.warehouseCapacity : 'Tak Terbatas',
        r.unit,
        r.suggestedPurchaseQty,
        r.purchaseUnit,
        r.frequency
      ])
    ];
    await exportSheetXlsx(`Purchase_Plan_Suggestion_${activePlan.window.startDate}.xlsx`, 'Purchase Plan', aoa);
  });

  host.querySelector('#ops-srep-atk-print')?.addEventListener('click', async () => {
    const activePlan = getPlanLazy();
    const { renderTwoSignatoriesHtml } = await loadDriverReportsModule();
    const prepDef = resolveEmpDefault(prCfg.defaultPreparedNik, prCfg.defaultPreparedName, prCfg.defaultPreparedTitle);
    const appDef = resolveEmpDefault(prCfg.defaultApprovedNik, prCfg.defaultApprovedName, prCfg.defaultApprovedTitle);
    const prSig = {
      leftLabel: prCfg.preparedLabel || 'Dibuat oleh,',
      leftName: prepDef.name || '-',
      leftTitle: prepDef.title || '',
      rightLabel: prCfg.approvedLabel || 'Menyetujui,',
      rightName: appDef.name || '-',
      rightTitle: appDef.title || ''
    };
    const rowsHtml = visibleSuggestionRows.map(r => `
      <tr>
        <td class="c">#${r.priority ?? r.rank}</td>
        <td>${esc(r.item_name)}</td>
        <td class="num">${r.currentStock}</td>
        <td class="num">${r.periodRequirement}</td>
        <td class="num">${r.minStock}</td>
        <td class="num">${r.warehouseCapacity > 0 ? r.warehouseCapacity : 'Tak Terbatas'}</td>
        <td class="c">${esc(r.unit)}</td>
        <td class="num"><b>${r.suggestedPurchaseQty}</b></td>
        <td class="c">${esc(r.purchaseUnit)}</td>
        <td class="nowrap">${esc(r.frequency)}</td>
      </tr>
    `).join('');
    await openPrintHtml(
      `Purchase Plan Suggestion (${activePlan.window.periodLabel})`,
      `
        <div class="drv-pdf-header atk-pr-header">
          <div>PT. MITRA BINAMANDIRI MAKMUR</div>
          <div class="atk-pr-doc-title">PURCHASE PLAN SUGGESTION</div>
          <div class="drv-pdf-header-line"><span class="drv-pdf-header-lbl">PERIODE KEBUTUHAN</span>: ${esc(activePlan.window.periodLabel)} (${esc(activePlan.window.dateRangeLabel)})</div>
        </div>
        <table class="drv-pdf-table">
          <thead>
            <tr>
              <th style="width:44px">Priority</th>
              <th>Nama Item</th>
              <th style="width:52px">Stok Saat ini</th>
              <th style="width:70px">${esc(activePlan.window.requirementColumnLabel)}</th>
              <th style="width:52px">Stok Minimal</th>
              <th style="width:62px">Kapasitas Gudang</th>
              <th style="width:46px">Satuan</th>
              <th style="width:60px">Saran Pembelian (Qty)</th>
              <th style="width:60px">Satuan Pembelian</th>
              <th style="width:94px">Keterangan</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        ${renderTwoSignatoriesHtml(prSig, prCfg.locationLabel || 'Pasuruan', formatIndoLongDate(getLocalTodayIso()))}
      `,
      true
    );
  });
}

export async function renderStationeryMaterialsView(host, ctx) {
  const [state, stkMod] = await Promise.all([
    loadOpsState(ctx, false, { domain: 'stationery' }),
    loadStationeryLogicModule()
  ]);
  const {
    normalizeStationeryItems,
    generateNextMaterialCode,
    generateNextDepartmentCode,
    deriveDefaultPurchaseUnit,
    removeStationeryMaterialFromDataset
  } = stkMod;
  const activeTab = host.dataset.matTab || 'materials';
  const items = normalizeStationeryItems(state.stationeryItems);
  const departments = state.stationeryDepartments?.length
    ? state.stationeryDepartments
    : buildFallbackStationeryDepts([], state.settings.stationery.canonicalSlocs);
  const searchQ = (host.dataset.matSearch || '').trim().toLowerCase();
  const lastSavedMatId = host.dataset.matSavedId || '';
  const lastSavedDeptId = host.dataset.deptSavedId || '';
  const matPage = Number(host.dataset.matPage || 1) || 1;
  const matPageSize = !host.dataset.matPageSize || host.dataset.matPageSize === 'all' ? 'all' : (Number(host.dataset.matPageSize) || 'all');

  document.getElementById('ops-mat-edit-modal')?.remove();
  document.getElementById('ops-mat-del-modal')?.remove();
  document.getElementById('ops-dept-edit-modal')?.remove();

  const nextMatCode = generateNextMaterialCode(items);
  const nextDeptCode = generateNextDepartmentCode(departments);
  const unitOptions = ['PCS', 'PACK', 'RIM', 'BOX', 'SET', 'BOTOL', 'ROLL', 'BUAH'];
  const buildUnitSelectOptions = selectedVal => {
    const val = String(selectedVal || 'PCS').trim().toUpperCase();
    return [
      ...unitOptions.map(u => `<option value="${u}" ${val === u ? 'selected' : ''}>${u}</option>`),
      !unitOptions.includes(val) ? `<option value="${esc(val)}" selected>${esc(val)}</option>` : ''
    ].join('');
  };

  const filteredItems = searchQ
    ? items.filter(it => it.item_name.toLowerCase().includes(searchQ) || it.item_code.includes(searchQ))
    : items;
  const pagedItems = paginateRows(filteredItems, matPage, matPageSize);

  const persistDepartmentsState = async () => {
    state.settings.stationery.canonicalSlocs = state.stationeryDepartments.map(d => d.name);
    saveStoredDepartments(state.stationeryDepartments);
    if (ctx.isDemoMode) {
      saveDemoOpsState(state);
    } else if (ctx.supabase) {
      const { error } = await savePortalSettingsBatch(ctx.supabase, [
        { key: STATIONERY_DEPTS_KEY, value: state.stationeryDepartments },
        { key: OPS_SETTINGS_KEY, value: state.settings }
      ]);
      if (error) throw error;
      syncOpsStateCache(state, ctx);
    }
  };

  const persistMaterialUpdate = async updatedList => {
    state.stationeryItems = normalizeStationeryItems(updatedList);
    const nextMeta = extractMaterialMetaMap(state.stationeryItems, stkMod);
    saveStoredMaterialMeta(nextMeta);
    if (ctx.isDemoMode) {
      saveDemoOpsState(state);
    } else if (ctx.supabase) {
      const targetItem = state.stationeryItems.find(it => it.id === host.dataset.matSavedId);
      if (targetItem) {
        const { error: itemErr } = await ctx.supabase.from('stationery_items').upsert(toSqlStationeryItemRow(targetItem), { onConflict: 'id' });
        if (itemErr) throw itemErr;
      }
      const { error: metaErr } = await savePortalSettingsBatch(ctx.supabase, [{ key: STATIONERY_MATERIAL_META_KEY, value: nextMeta }]);
      if (metaErr) throw metaErr;
      syncOpsStateCache(state, ctx);
    }
  };

  const buildMatRowHtml = it => {
    const isSaved = it.id === lastSavedMatId;
    const capVal = Math.max(0, Number(it.warehouse_capacity) || 0);
    return `
      <tr data-mat-id="${esc(it.id)}" class="${isSaved ? 'is-row-saved' : ''}">
        <td><code>${esc(it.item_code)}</code></td>
        <td><b>${esc(it.item_name)}</b></td>
        <td>${esc(it.unit)}</td>
        <td>${esc(it.purchase_unit)}</td>
        <td><b>${Math.max(1, Number(it.conversion_qty) || 1)}</b> ${esc(it.unit)}</td>
        <td class="num">${capVal > 0 ? `<b>${capVal}</b> ${esc(it.unit)}` : '<span class="ops-muted">Tak Terbatas</span>'}</td>
        <td>
          <div class="ops-inline-actions">
            <button type="button" class="btn btn-sm btn-secondary mat-edit-btn" data-id="${esc(it.id)}" aria-label="Edit ${esc(it.item_name)}">Edit</button>
            <button type="button" class="btn btn-sm btn-secondary mat-del-btn" data-id="${esc(it.id)}" aria-label="Hapus ${esc(it.item_name)}">Hapus</button>
            ${isSaved ? '<span class="pill green mat-saved-pill">✓ Tersimpan</span>' : ''}
          </div>
        </td>
      </tr>
    `;
  };

  const buildDeptRowHtml = d => {
    const isSaved = d.id === lastSavedDeptId;
    return `
      <tr data-dept-id="${esc(d.id)}" class="${isSaved ? 'is-row-saved' : ''}">
        <td><code>${esc(d.dept_code)}</code></td>
        <td><b>${esc(d.name)}</b></td>
        <td>
          <div class="ops-inline-actions">
            <button type="button" class="btn btn-sm btn-secondary dept-edit-btn" data-id="${esc(d.id)}" aria-label="Edit ${esc(d.name)}">Edit</button>
            <button type="button" class="btn btn-sm btn-secondary dept-row-del" data-id="${esc(d.id)}" aria-label="Hapus ${esc(d.name)}">Hapus</button>
            ${isSaved ? '<span class="pill green mat-saved-pill">✓ Tersimpan</span>' : ''}
          </div>
        </td>
      </tr>
    `;
  };

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Material Management</h2>
          </div>
          <div class="ops-actions">
            <button type="button" class="btn btn-secondary" id="mat-reset-stock-btn">Reset Stok &amp; Transaksi ATK (0)</button>
          </div>
        </div>
        <div class="tab-bar" role="tablist" style="margin-top:10px">
          <button type="button" class="tab-btn ${activeTab === 'materials' ? 'active' : ''}" data-mat-tab="materials">1. Daftar Material (${items.length})</button>
          <button type="button" class="tab-btn ${activeTab === 'departments' ? 'active' : ''}" data-mat-tab="departments">2. Daftar Departemen (${departments.length})</button>
        </div>
      </div>

      ${activeTab === 'materials' ? `
        <div class="card ops-card">
          <h3>Tambah Material Baru</h3>
          <div class="ops-form-grid" style="margin-top:10px">
            <label class="ops-field">
              <span>Kode Material (5 Angka)</span>
              <input id="mat-add-code" type="text" maxlength="5" class="input" value="${esc(nextMatCode)}" placeholder="10122">
            </label>
            <label class="ops-field">
              <span>Nama Item</span>
              <input id="mat-add-name" type="text" class="input" placeholder="Nama material ATK">
            </label>
            <label class="ops-field">
              <span>Satuan</span>
              <select id="mat-add-unit" class="input">
                ${buildUnitSelectOptions('PCS')}
              </select>
            </label>
            <label class="ops-field">
              <span>Satuan Pembelian</span>
              <select id="mat-add-punit" class="input">
                ${buildUnitSelectOptions('PACK')}
              </select>
            </label>
            <label class="ops-field">
              <span>Konversi (1 Sat Beli =)</span>
              <input id="mat-add-conv" type="number" min="1" step="1" class="input" value="1" placeholder="Contoh: 36">
            </label>
            <label class="ops-field">
              <span>Kapasitas Gudang (0 = Tak Terbatas)</span>
              <input id="mat-add-cap" type="number" min="0" step="1" class="input" value="0" placeholder="Contoh: 360">
            </label>
            <div class="ops-field ops-field-end">
              <button type="button" class="btn btn-primary" id="mat-add-save">Tambah Material</button>
            </div>
          </div>
        </div>

        <div class="card ops-card">
          <div class="ops-head">
            <h3>1. Daftar Material</h3>
            <div class="ops-actions">
              <input id="mat-search" type="search" class="input" value="${esc(host.dataset.matSearch || '')}" placeholder="Cari kode atau nama material..." aria-label="Cari material">
            </div>
          </div>
          <div class="table-wrap" style="margin-top:12px">
            <table>
              <thead>
                <tr>
                  <th style="width:120px">Kode Material</th>
                  <th>Nama Item</th>
                  <th style="width:96px">Satuan</th>
                  <th style="width:140px">Satuan Pembelian</th>
                  <th style="width:170px">Konversi (1 Sat Beli =)</th>
                  <th class="num" style="width:150px">Kapasitas Gudang</th>
                  <th style="width:210px">Aksi</th>
                </tr>
              </thead>
              <tbody id="mat-tbody"></tbody>
            </table>
          </div>
          <div id="mat-pagination-slot">${buildOpsPaginationHtml(pagedItems)}</div>
        </div>
      ` : `
        <div class="card ops-card">
          <h3>Tambah Departemen Baru</h3>
          <div class="ops-form-grid" style="margin-top:10px">
            <label class="ops-field">
              <span>Kode Departemen (3 Angka)</span>
              <input id="dept-add-code" type="text" maxlength="3" class="input" value="${esc(nextDeptCode)}" placeholder="116">
            </label>
            <label class="ops-field">
              <span>Nama Departemen</span>
              <input id="dept-add-name" type="text" class="input" placeholder="NAMA DEPARTEMEN">
            </label>
            <div class="ops-field ops-field-end">
              <button type="button" class="btn btn-primary" id="dept-add-save">Tambah Departemen</button>
            </div>
          </div>
        </div>

        <div class="card ops-card">
          <h3>2. Daftar Departemen</h3>
          <div class="table-wrap" style="margin-top:12px">
            <table>
              <thead>
                <tr>
                  <th style="width:160px">Kode Departemen</th>
                  <th>Nama Departemen</th>
                  <th style="width:210px">Aksi</th>
                </tr>
              </thead>
              <tbody id="dept-tbody"></tbody>
            </table>
          </div>
        </div>
      `}
    </div>
  `;

  if (activeTab === 'materials') {
    renderChunkedRows(
      host.querySelector('#mat-tbody'),
      pagedItems.items,
      buildMatRowHtml,
      { initialCount: 25, chunkSize: 40, emptyHtml: '<tr><td colspan="7" class="empty">Tidak ada material yang cocok dengan pencarian.</td></tr>' }
    );
  } else {
    renderChunkedRows(
      host.querySelector('#dept-tbody'),
      departments,
      buildDeptRowHtml,
      { initialCount: 25, chunkSize: 40, emptyHtml: '<tr><td colspan="3" class="empty">Belum ada departemen terdaftar.</td></tr>' }
    );
  }

  const paintMaterialRowsOnly = () => {
    const q = (host.dataset.matSearch || '').trim().toLowerCase();
    const curPage = Number(host.dataset.matPage || 1) || 1;
    const curSizeRaw = host.dataset.matPageSize || 'all';
    const curSize = curSizeRaw === 'all' ? 'all' : (Number(curSizeRaw) || 'all');
    const nextFiltered = q
      ? items.filter(it => it.item_name.toLowerCase().includes(q) || it.item_code.includes(q))
      : items;
    const nextPaged = paginateRows(nextFiltered, curPage, curSize);
    const tbody = host.querySelector('#mat-tbody');
    if (tbody) {
      renderChunkedRows(tbody, nextPaged.items, buildMatRowHtml, {
        initialCount: 25,
        chunkSize: 40,
        emptyHtml: '<tr><td colspan="7" class="empty">Tidak ada material yang cocok dengan pencarian.</td></tr>'
      });
    }
    const pagerEl = host.querySelector('#mat-pagination-slot');
    if (pagerEl) {
      pagerEl.innerHTML = buildOpsPaginationHtml(nextPaged);
      bindOpsPagination(pagerEl, nextPaged, (nextPage, nextSize) => {
        host.dataset.matPage = String(nextPage);
        host.dataset.matPageSize = String(nextSize);
        paintMaterialRowsOnly();
      });
    }
  };

  bindOpsPagination(host.querySelector('#mat-pagination-slot'), pagedItems, (nextPage, nextSize) => {
    host.dataset.matPage = String(nextPage);
    host.dataset.matPageSize = String(nextSize);
    paintMaterialRowsOnly();
  });

  host.querySelectorAll('[data-mat-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      host.dataset.matTab = btn.dataset.matTab;
      renderStationeryMaterialsView(host, ctx);
    });
  });

  host.querySelector('#mat-reset-stock-btn')?.addEventListener('click', async () => {
    const btn = host.querySelector('#mat-reset-stock-btn');
    if (!btn) return;
    if (btn.dataset.armed !== '1') {
      btn.dataset.armed = '1';
      btn.textContent = 'Klik Lagi untuk Konfirmasi Reset (0)';
      setTimeout(() => {
        if (btn.isConnected) {
          btn.dataset.armed = '';
          btn.textContent = 'Reset Stok & Transaksi ATK (0)';
        }
      }, 4500);
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Mereset...';
    try {
      const res = await clearStationeryStockAndMovementsAction(ctx);
      void recordWorkspaceActivity(ctx, {
        module: 'stationery',
        action: 'reset_atk_stock',
        status: 'success',
        target_type: 'stationery_stock',
        summary: `Reset saldo & transaksi ATK (${res?.clearedItems || 0} item)`,
        details: { cleared_items: res?.clearedItems || 0 }
      });
      await renderStationeryMaterialsView(host, ctx);
      showInlineBanner(host, 'Seluruh transaksi ATK dan saldo stok berhasil dikosongkan ke 0 (Daftar Material tetap aman).', 'ok');
    } catch (err) {
      void recordWorkspaceActivity(ctx, {
        module: 'stationery',
        action: 'reset_atk_stock',
        status: 'failed',
        target_type: 'stationery_stock',
        summary: 'Gagal reset stok & transaksi ATK',
        error_message: formatAppError(err, 'Gagal mereset stok ATK.')
      });
      showInlineBanner(host, formatAppError(err, 'Gagal mereset stok ATK.'), 'error');
    }
  });

  let matSearchTimer = null;
  host.querySelector('#mat-search')?.addEventListener('input', e => {
    host.dataset.matSearch = e.target.value || '';
    host.dataset.matPage = '1';
    clearTimeout(matSearchTimer);
    matSearchTimer = setTimeout(() => paintMaterialRowsOnly(), 120);
  });

  host.querySelector('#mat-add-save')?.addEventListener('click', async () => {
    const btn = host.querySelector('#mat-add-save');
    const rawCode = host.querySelector('#mat-add-code')?.value?.trim() || nextMatCode;
    const rawName = host.querySelector('#mat-add-name')?.value?.trim().toUpperCase() || '';
    const unit = host.querySelector('#mat-add-unit')?.value || 'PCS';
    const pUnit = host.querySelector('#mat-add-punit')?.value || deriveDefaultPurchaseUnit(rawName, unit);
    const convQty = Math.max(1, Number(host.querySelector('#mat-add-conv')?.value || 1) || 1);
    const warehouseCapacity = Math.max(0, Math.round(Number(host.querySelector('#mat-add-cap')?.value || 0) || 0));
    if (!/^\d{5}$/.test(rawCode)) {
      showInlineBanner(host, 'Kode Material harus tepat 5 angka.', 'error');
      return;
    }
    if (!rawName) {
      showInlineBanner(host, 'Nama Item wajib diisi.', 'error');
      return;
    }
    if (items.some(it => it.item_code === rawCode)) {
      showInlineBanner(host, `Kode Material ${rawCode} sudah digunakan.`, 'error');
      return;
    }
    const newItem = {
      id: `atk-${Date.now()}`,
      item_code: rawCode,
      item_name: rawName,
      unit,
      purchase_unit: pUnit,
      conversion_qty: convQty,
      warehouse_capacity: warehouseCapacity,
      min_purchase_qty: 1,
      opening_stock: 0,
      current_stock: 0,
      min_stock: 2,
      is_active: true
    };
    if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan...'; }
    try {
      host.dataset.matSavedId = newItem.id;
      if (ctx.isDemoMode || !ctx.supabase) {
        state.stationeryItems = [...items, newItem];
        const nextMeta = extractMaterialMetaMap(state.stationeryItems, stkMod);
        saveStoredMaterialMeta(nextMeta);
        saveDemoOpsState(state);
      } else {
        const { error } = await ctx.supabase.from('stationery_items').insert(toSqlStationeryItemRow(newItem));
        if (error) throw error;
        state.stationeryItems = [...items, newItem];
        const nextMeta = extractMaterialMetaMap(state.stationeryItems, stkMod);
        saveStoredMaterialMeta(nextMeta);
        await savePortalSettingsBatch(ctx.supabase, [{ key: STATIONERY_MATERIAL_META_KEY, value: nextMeta }]);
        syncOpsStateCache(state, ctx);
      }
      void recordWorkspaceActivity(ctx, {
        module: 'stationery',
        action: 'add_material',
        status: 'success',
        target_type: 'stationery_item',
        target_id: rawCode,
        summary: `Tambah material ATK ${rawCode} — ${rawName}`,
        details: { unit, purchase_unit: pUnit, conversion_qty: convQty, warehouse_capacity: warehouseCapacity }
      });
      await renderStationeryMaterialsView(host, ctx);
      showInlineBanner(host, `Material "${rawCode} — ${rawName}" berhasil ditambahkan.`, 'ok');
    } catch (err) {
      void recordWorkspaceActivity(ctx, {
        module: 'stationery',
        action: 'add_material',
        status: 'failed',
        target_type: 'stationery_item',
        target_id: rawCode,
        summary: `Gagal tambah material ATK ${rawCode}`,
        error_message: formatAppError(err, 'Gagal menambahkan material.')
      });
      showInlineBanner(host, formatAppError(err, 'Gagal menambahkan material.'), 'error');
      if (btn) { btn.disabled = false; btn.textContent = 'Tambah Material'; }
    }
  });

  const openEditMaterialModal = item => {
    document.getElementById('ops-mat-edit-modal')?.remove();
    const modal = document.createElement('div');
    modal.id = 'ops-mat-edit-modal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <section class="employee-modal-card" role="dialog" aria-modal="true" aria-labelledby="ops-mat-edit-title">
        <div class="employee-modal-head">
          <div>
            <small>MATERIAL MANAGEMENT · EDIT</small>
            <h2 id="ops-mat-edit-title">Edit Material ATK</h2>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-mat-edit-close" aria-label="Tutup">×</button>
        </div>

        <div class="ops-form-grid" style="margin-top:12px">
          <label class="ops-field">
            <span>Kode Material (5 Angka)</span>
            <input id="mat-edit-code" type="text" maxlength="5" class="input" value="${esc(item.item_code)}">
          </label>
          <label class="ops-field" style="grid-column:1 / -1">
            <span>Nama Item</span>
            <input id="mat-edit-name" type="text" class="input" value="${esc(item.item_name)}">
          </label>
          <label class="ops-field">
            <span>Satuan</span>
            <select id="mat-edit-unit" class="input">${buildUnitSelectOptions(item.unit)}</select>
          </label>
          <label class="ops-field">
            <span>Satuan Pembelian</span>
            <select id="mat-edit-punit" class="input">${buildUnitSelectOptions(item.purchase_unit)}</select>
          </label>
          <label class="ops-field">
            <span>Konversi (1 Sat Beli = <span id="mat-edit-conv-unit">${esc(item.unit)}</span>)</span>
            <input id="mat-edit-conv" type="number" min="1" step="1" class="input" value="${Math.max(1, Number(item.conversion_qty) || 1)}">
          </label>
          <label class="ops-field">
            <span>Kapasitas Gudang (0 = Tak Terbatas)</span>
            <input id="mat-edit-cap" type="number" min="0" step="1" class="input" value="${Math.max(0, Number(item.warehouse_capacity) || 0)}">
          </label>
        </div>

        <div id="ops-mat-edit-err" class="form-error" role="alert" style="margin-top:10px"></div>

        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-secondary" id="ops-mat-edit-cancel">Batal</button>
          <button type="button" class="btn btn-primary" id="ops-mat-edit-save">Simpan Perubahan</button>
        </div>
      </section>
    `;
    document.body.appendChild(modal);

    const closeModal = () => {
      document.removeEventListener('keydown', onEsc);
      modal.remove();
    };
    const onEsc = e => { if (e.key === 'Escape') closeModal(); };
    document.addEventListener('keydown', onEsc);
    modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
    modal.querySelector('#ops-mat-edit-close')?.addEventListener('click', closeModal);
    modal.querySelector('#ops-mat-edit-cancel')?.addEventListener('click', closeModal);
    modal.querySelector('#mat-edit-unit')?.addEventListener('change', e => {
      const lbl = modal.querySelector('#mat-edit-conv-unit');
      if (lbl) lbl.textContent = e.target.value || 'PCS';
    });

    const saveBtn = modal.querySelector('#ops-mat-edit-save');
    const errBox = modal.querySelector('#ops-mat-edit-err');
    saveBtn?.addEventListener('click', async () => {
      errBox.textContent = '';
      const nextCode = modal.querySelector('#mat-edit-code')?.value?.trim() || '';
      const nextName = modal.querySelector('#mat-edit-name')?.value?.trim().toUpperCase() || '';
      const nextUnit = modal.querySelector('#mat-edit-unit')?.value || 'PCS';
      const nextPUnit = modal.querySelector('#mat-edit-punit')?.value || 'PCS';
      const nextConv = Math.max(1, Number(modal.querySelector('#mat-edit-conv')?.value || 1) || 1);
      const nextCap = Math.max(0, Math.round(Number(modal.querySelector('#mat-edit-cap')?.value || 0) || 0));

      if (!/^\d{5}$/.test(nextCode)) {
        errBox.textContent = 'Kode Material harus tepat 5 angka.';
        return;
      }
      if (!nextName) {
        errBox.textContent = 'Nama Item tidak boleh kosong.';
        return;
      }
      if (items.some(it => it.id !== item.id && it.item_code === nextCode)) {
        errBox.textContent = `Kode Material ${nextCode} sudah digunakan item lain.`;
        return;
      }

      saveBtn.disabled = true;
      saveBtn.textContent = 'Menyimpan...';
      try {
        host.dataset.matSavedId = item.id;
        const updatedList = items.map(it => it.id === item.id ? {
          ...it,
          item_code: nextCode,
          item_name: nextName,
          unit: nextUnit,
          purchase_unit: nextPUnit,
          conversion_qty: nextConv,
          warehouse_capacity: nextCap
        } : it);
        await persistMaterialUpdate(updatedList);
        void recordWorkspaceActivity(ctx, {
          module: 'stationery',
          action: 'edit_material',
          status: 'success',
          target_type: 'stationery_item',
          target_id: nextCode,
          summary: `Perbarui material ATK ${nextCode} — ${nextName}`,
          details: { unit: nextUnit, purchase_unit: nextPUnit, conversion_qty: nextConv, warehouse_capacity: nextCap }
        });
        closeModal();
        await renderStationeryMaterialsView(host, ctx);
        showInlineBanner(host, `Material "${nextCode} — ${nextName}" berhasil diperbarui (Kapasitas Gudang: ${nextCap > 0 ? `${nextCap} ${nextUnit}` : 'Tak Terbatas'}).`, 'ok');
      } catch (err) {
        void recordWorkspaceActivity(ctx, {
          module: 'stationery',
          action: 'edit_material',
          status: 'failed',
          target_type: 'stationery_item',
          target_id: nextCode,
          summary: `Gagal perbarui material ATK ${nextCode}`,
          error_message: formatAppError(err, 'Gagal menyimpan perubahan material.')
        });
        errBox.textContent = formatAppError(err, 'Gagal menyimpan perubahan material.');
        saveBtn.disabled = false;
        saveBtn.textContent = 'Simpan Perubahan';
      }
    });

    setTimeout(() => modal.querySelector('#mat-edit-name')?.focus(), 25);
  };

  const openEditDeptModal = dept => {
    document.getElementById('ops-dept-edit-modal')?.remove();
    const modal = document.createElement('div');
    modal.id = 'ops-dept-edit-modal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <section class="employee-modal-card" role="dialog" aria-modal="true" aria-labelledby="ops-dept-edit-title">
        <div class="employee-modal-head">
          <div>
            <small>MATERIAL MANAGEMENT · EDIT DEPARTEMEN</small>
            <h2 id="ops-dept-edit-title">Edit Departemen</h2>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-dept-edit-close" aria-label="Tutup">×</button>
        </div>

        <div class="ops-form-grid" style="margin-top:12px">
          <label class="ops-field">
            <span>Kode Departemen (3 Angka)</span>
            <input id="dept-edit-code" type="text" maxlength="3" class="input" value="${esc(dept.dept_code)}">
          </label>
          <label class="ops-field">
            <span>Nama Departemen</span>
            <input id="dept-edit-name" type="text" class="input" value="${esc(dept.name)}">
          </label>
        </div>

        <div id="ops-dept-edit-err" class="form-error" role="alert" style="margin-top:10px"></div>

        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-secondary" id="ops-dept-edit-cancel">Batal</button>
          <button type="button" class="btn btn-primary" id="ops-dept-edit-save">Simpan Perubahan</button>
        </div>
      </section>
    `;
    document.body.appendChild(modal);

    const closeModal = () => {
      document.removeEventListener('keydown', onEsc);
      modal.remove();
    };
    const onEsc = e => { if (e.key === 'Escape') closeModal(); };
    document.addEventListener('keydown', onEsc);
    modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
    modal.querySelector('#ops-dept-edit-close')?.addEventListener('click', closeModal);
    modal.querySelector('#ops-dept-edit-cancel')?.addEventListener('click', closeModal);

    const saveBtn = modal.querySelector('#ops-dept-edit-save');
    const errBox = modal.querySelector('#ops-dept-edit-err');
    saveBtn?.addEventListener('click', async () => {
      errBox.textContent = '';
      const code = modal.querySelector('#dept-edit-code')?.value?.trim() || '';
      const name = modal.querySelector('#dept-edit-name')?.value?.trim().toUpperCase() || '';
      if (!/^\d{3}$/.test(code) || !name) {
        errBox.textContent = 'Kode Departemen (3 angka) dan Nama Departemen wajib valid.';
        return;
      }
      if (departments.some(d => d.id !== dept.id && (d.dept_code === code || d.name === name))) {
        errBox.textContent = 'Kode atau Nama Departemen sudah digunakan.';
        return;
      }
      saveBtn.disabled = true;
      saveBtn.textContent = 'Menyimpan...';
      try {
        host.dataset.deptSavedId = dept.id;
        state.stationeryDepartments = departments.map(d => d.id === dept.id ? { ...d, dept_code: code, name } : d);
        await persistDepartmentsState();
        void recordWorkspaceActivity(ctx, {
          module: 'stationery',
          action: 'edit_atk_dept',
          status: 'success',
          target_type: 'stationery_department',
          target_id: code,
          summary: `Perbarui departemen ATK ${code} — ${name}`
        });
        closeModal();
        await renderStationeryMaterialsView(host, ctx);
        showInlineBanner(host, `Departemen "${code} — ${name}" berhasil diperbarui.`, 'ok');
      } catch (err) {
        void recordWorkspaceActivity(ctx, {
          module: 'stationery',
          action: 'edit_atk_dept',
          status: 'failed',
          target_type: 'stationery_department',
          target_id: code,
          summary: `Gagal perbarui departemen ATK ${code}`,
          error_message: formatAppError(err, 'Gagal menyimpan perubahan departemen.')
        });
        errBox.textContent = formatAppError(err, 'Gagal menyimpan perubahan departemen.');
        saveBtn.disabled = false;
        saveBtn.textContent = 'Simpan Perubahan';
      }
    });

    setTimeout(() => modal.querySelector('#dept-edit-name')?.focus(), 25);
  };

  const openDeleteMaterialModal = item => {
    if (items.length <= 1) {
      showInlineBanner(host, 'Minimal harus tersisa 1 material.', 'warn');
      return;
    }
    const linkedMovements = (state.stationeryMovements || []).filter(mv => String(mv.item_id || '') === String(item.id || ''));
    document.getElementById('ops-mat-del-modal')?.remove();
    const modal = document.createElement('div');
    modal.id = 'ops-mat-del-modal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <section class="employee-modal-card" role="dialog" aria-modal="true" aria-labelledby="ops-mat-del-title">
        <div class="employee-modal-head">
          <div>
            <small>MATERIAL MANAGEMENT · HAPUS</small>
            <h2 id="ops-mat-del-title">Hapus Material ATK</h2>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-mat-del-close" aria-label="Tutup">×</button>
        </div>

        <p style="margin:12px 0 8px;color:var(--ink-2)">
          Apakah Anda yakin ingin menghapus material <b>${esc(item.item_code)} — ${esc(item.item_name)}</b> (${esc(item.unit)})?
        </p>
        ${linkedMovements.length > 0 ? `
          <div class="notice warn" style="margin:10px 0 0">
            Material ini memiliki <b>${linkedMovements.length}</b> riwayat transaksi stok. Menghapus material juga akan menghapus riwayat transaksi tersebut dari ledger ATK.
          </div>
        ` : `
          <p class="ops-muted" style="margin:0;font-size:12.5px">Stok saat ini: <b>${Number(item.current_stock || 0)}</b> ${esc(item.unit)}. Belum ada transaksi terkait.</p>
        `}

        <div id="ops-mat-del-err" class="form-error" role="alert" style="margin-top:10px"></div>

        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-secondary" id="ops-mat-del-cancel">Batal</button>
          <button type="button" class="btn btn-danger" id="ops-mat-del-confirm">Hapus Material</button>
        </div>
      </section>
    `;
    document.body.appendChild(modal);

    const closeModal = () => {
      document.removeEventListener('keydown', onEsc);
      modal.remove();
    };
    const onEsc = e => { if (e.key === 'Escape') closeModal(); };
    document.addEventListener('keydown', onEsc);
    modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
    modal.querySelector('#ops-mat-del-close')?.addEventListener('click', closeModal);
    modal.querySelector('#ops-mat-del-cancel')?.addEventListener('click', closeModal);

    const delConfirmBtn = modal.querySelector('#ops-mat-del-confirm');
    const errBox = modal.querySelector('#ops-mat-del-err');
    delConfirmBtn?.addEventListener('click', async () => {
      errBox.textContent = '';
      delConfirmBtn.disabled = true;
      delConfirmBtn.textContent = 'Menghapus...';
      try {
        const res = removeStationeryMaterialFromDataset({
          items: state.stationeryItems,
          ledger: state.stationeryMovements,
          manualPlan: state.stationeryPlanManual,
          materialId: item.id
        });
        state.stationeryItems = res.items;
        state.stationeryMovements = res.ledger;
        state.stationeryPlanManual = res.manualPlan;
        const nextMeta = extractMaterialMetaMap(state.stationeryItems, stkMod);
        saveStoredMaterialMeta(nextMeta);
        if (res.hadManualEntry) {
          saveStoredPlanManual(state.stationeryPlanManual);
        }

        if (ctx.isDemoMode || !ctx.supabase) {
          saveDemoOpsState(state);
        } else {
          if (res.removedMovementCount > 0) {
            const { error: mvErr } = await ctx.supabase
              .from('stationery_movements')
              .delete()
              .eq('item_id', item.id);
            if (mvErr) throw mvErr;
          }
          const { error: itemErr } = await ctx.supabase
            .from('stationery_items')
            .delete()
            .eq('id', item.id);
          if (itemErr) throw itemErr;
          const settingsBatch = [{ key: STATIONERY_MATERIAL_META_KEY, value: nextMeta }];
          if (res.hadManualEntry) {
            settingsBatch.push({ key: STATIONERY_PLAN_MANUAL_KEY, value: state.stationeryPlanManual });
          }
          const { error: metaErr } = await savePortalSettingsBatch(ctx.supabase, settingsBatch);
          if (metaErr) throw metaErr;
          syncOpsStateCache(state, ctx);
        }

        if (host.dataset.matSavedId === item.id) {
          host.dataset.matSavedId = '';
        }
        if (matPageSize !== 'all') {
          const remainingFilteredCount = Math.max(0, filteredItems.length - 1);
          const maxPage = Math.max(1, Math.ceil(remainingFilteredCount / matPageSize));
          if (matPage > maxPage) {
            host.dataset.matPage = String(maxPage);
          }
        }
        closeModal();
        void recordWorkspaceActivity(ctx, {
          module: 'stationery',
          action: 'delete_material',
          status: 'success',
          target_type: 'stationery_item',
          target_id: String(item.item_code || item.id),
          summary: `Hapus material ATK ${item.item_code} — ${item.item_name}`,
          details: { removed_movements: res.removedMovementCount || 0 }
        });
        await renderStationeryMaterialsView(host, ctx);
        showInlineBanner(
          host,
          res.removedMovementCount > 0
            ? `Material "${item.item_code} — ${item.item_name}" beserta ${res.removedMovementCount} transaksi terkait berhasil dihapus.`
            : `Material "${item.item_code} — ${item.item_name}" berhasil dihapus.`,
          'ok'
        );
      } catch (err) {
        void recordWorkspaceActivity(ctx, {
          module: 'stationery',
          action: 'delete_material',
          status: 'failed',
          target_type: 'stationery_item',
          target_id: String(item.item_code || item.id),
          summary: `Gagal hapus material ATK ${item.item_code}`,
          error_message: formatAppError(err, 'Gagal menghapus material.')
        });
        errBox.textContent = formatAppError(err, 'Gagal menghapus material.');
        delConfirmBtn.disabled = false;
        delConfirmBtn.textContent = 'Hapus Material';
      }
    });

    setTimeout(() => modal.querySelector('#ops-mat-del-cancel')?.focus(), 25);
  };

  host.querySelector('#mat-tbody')?.addEventListener('click', e => {
    const editBtn = e.target.closest('.mat-edit-btn');
    if (editBtn) {
      const item = items.find(it => it.id === editBtn.dataset.id);
      if (item) openEditMaterialModal(item);
      return;
    }
    const delBtn = e.target.closest('.mat-del-btn');
    if (delBtn) {
      const item = items.find(it => it.id === delBtn.dataset.id);
      if (item) openDeleteMaterialModal(item);
    }
  });

  host.querySelector('#dept-add-save')?.addEventListener('click', async () => {
    const btn = host.querySelector('#dept-add-save');
    const code = host.querySelector('#dept-add-code')?.value?.trim() || nextDeptCode;
    const name = host.querySelector('#dept-add-name')?.value?.trim().toUpperCase() || '';
    if (!/^\d{3}$/.test(code)) {
      showInlineBanner(host, 'Kode Departemen harus tepat 3 angka.', 'error');
      return;
    }
    if (!name) {
      showInlineBanner(host, 'Nama Departemen wajib diisi.', 'error');
      return;
    }
    if (departments.some(d => d.dept_code === code || d.name === name)) {
      showInlineBanner(host, 'Kode atau Nama Departemen sudah terdaftar.', 'error');
      return;
    }
    const newDept = { id: `dept-${code}`, dept_code: code, name };
    if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan...'; }
    try {
      host.dataset.deptSavedId = newDept.id;
      state.stationeryDepartments = [...departments, newDept];
      await persistDepartmentsState();
      void recordWorkspaceActivity(ctx, {
        module: 'stationery',
        action: 'add_atk_dept',
        status: 'success',
        target_type: 'stationery_department',
        target_id: code,
        summary: `Tambah departemen ATK ${code} — ${name}`
      });
      await renderStationeryMaterialsView(host, ctx);
      showInlineBanner(host, `Departemen "${code} — ${name}" berhasil ditambahkan.`, 'ok');
    } catch (err) {
      void recordWorkspaceActivity(ctx, {
        module: 'stationery',
        action: 'add_atk_dept',
        status: 'failed',
        target_type: 'stationery_department',
        target_id: code,
        summary: `Gagal tambah departemen ATK ${code}`,
        error_message: formatAppError(err, 'Gagal menambahkan departemen.')
      });
      showInlineBanner(host, formatAppError(err, 'Gagal menambahkan departemen.'), 'error');
      if (btn) { btn.disabled = false; btn.textContent = 'Tambah Departemen'; }
    }
  });

  host.querySelector('#dept-tbody')?.addEventListener('click', async e => {
    const editBtn = e.target.closest('.dept-edit-btn');
    if (editBtn) {
      const dept = departments.find(d => d.id === editBtn.dataset.id);
      if (dept) openEditDeptModal(dept);
      return;
    }
    const delBtn = e.target.closest('.dept-row-del');
    if (delBtn) {
      const id = delBtn.dataset.id;
      if (departments.length <= 1) {
        showInlineBanner(host, 'Minimal harus tersisa 1 departemen.', 'warn');
        return;
      }
      try {
        const targetDept = departments.find(d => d.id === id);
        state.stationeryDepartments = departments.filter(d => d.id !== id);
        await persistDepartmentsState();
        void recordWorkspaceActivity(ctx, {
          module: 'stationery',
          action: 'delete_atk_dept',
          status: 'success',
          target_type: 'stationery_department',
          target_id: String(targetDept?.dept_code || id),
          summary: `Hapus departemen ATK ${targetDept?.dept_code || ''} ${targetDept?.name || id}`.trim()
        });
        await renderStationeryMaterialsView(host, ctx);
        showInlineBanner(host, 'Departemen berhasil dihapus.', 'ok');
      } catch (err) {
        void recordWorkspaceActivity(ctx, {
          module: 'stationery',
          action: 'delete_atk_dept',
          status: 'failed',
          target_type: 'stationery_department',
          target_id: String(id),
          summary: `Gagal hapus departemen ATK ${id}`,
          error_message: formatAppError(err, 'Gagal menghapus departemen.')
        });
        showInlineBanner(host, formatAppError(err, 'Gagal menghapus departemen.'), 'error');
      }
    }
  });
}

export async function importStationeryMasterAction(ctx, { rawRows = [], replaceExisting = false } = {}) {
  const [state, stkMod] = await Promise.all([
    loadOpsState(ctx, true, { domain: 'stationery' }),
    loadStationeryLogicModule()
  ]);
  const { parseStationeryMasterImportRows, importStationeryMasterDataset, normalizeMaterialCode } = stkMod;
  const parsed = parseStationeryMasterImportRows(rawRows);
  if (!parsed.rows.length) {
    throw new Error(parsed.errors.slice(0, 3).join(' ') || 'Tidak ada baris Master Item ATK valid.');
  }

  const res = importStationeryMasterDataset({
    existingItems: state.stationeryItems,
    existingLedger: state.stationeryMovements,
    parsedRows: parsed.rows,
    replaceExisting
  });

  const nextMeta = extractMaterialMetaMap(res.items, stkMod);
  saveStoredMaterialMeta(nextMeta);

  if (ctx.isDemoMode || !ctx.supabase) {
    state.stationeryItems = res.items;
    state.stationeryMovements = res.ledger;
    saveDemoOpsState(state);
    invalidateOpsStateCache();
  } else {
    const sb = ctx.supabase;
    let itemsToPersist = res.items;

    if (replaceExisting) {
      const { error: delMvErr } = await sb.from('stationery_movements').delete().neq('id', '');
      if (delMvErr) throw delMvErr;
      const { error: delItemErr } = await sb.from('stationery_items').delete().neq('id', '');
      if (delItemErr) throw delItemErr;
    } else {
      const { data: dbRows } = await sb.from('stationery_items').select('id, item_code, item_name');
      const byCode = new Map((dbRows || []).map(r => [normalizeMaterialCode(r.item_code, 0), r.id]));
      const byName = new Map((dbRows || []).map(r => [String(r.item_name || '').trim().toUpperCase(), r.id]));
      itemsToPersist = res.items.map(it => {
        const matchedId = byCode.get(normalizeMaterialCode(it.item_code, 0)) || byName.get(String(it.item_name || '').trim().toUpperCase());
        return matchedId ? { ...it, id: matchedId } : it;
      });
    }

    const sqlPayloads = itemsToPersist.map(toSqlStationeryItemRow);
    for (let i = 0; i < sqlPayloads.length; i += 100) {
      const batch = sqlPayloads.slice(i, i + 100);
      const { error } = await sb.from('stationery_items').upsert(batch, { onConflict: 'id' });
      if (error) throw error;
    }
    await savePortalSettingsBatch(sb, [{ key: STATIONERY_MATERIAL_META_KEY, value: nextMeta }]);
    invalidateOpsStateCache();
  }

  return {
    ...res,
    parseErrors: parsed.errors,
    parsedCount: parsed.rows.length
  };
}

export async function importStationeryMovementsAction(ctx, {
  rawRows = [],
  replaceLedger = false,
  autoSeedOpeningIfShort = true
} = {}) {
  const [state, stkMod] = await Promise.all([
    loadOpsState(ctx, true, { domain: 'stationery' }),
    loadStationeryLogicModule()
  ]);
  const { parseStationeryMovementImportRows, importStationeryMovementsDataset, normalizeMaterialCode } = stkMod;
  const parsed = parseStationeryMovementImportRows(rawRows, state.settings);
  if (!parsed.rows.length) {
    throw new Error(parsed.errors.slice(0, 3).join(' ') || 'Tidak ada transaksi Stock Movement ATK yang valid.');
  }

  const res = importStationeryMovementsDataset({
    items: state.stationeryItems,
    existingLedger: state.stationeryMovements,
    parsedRows: parsed.rows,
    replaceLedger,
    autoSeedOpeningIfShort,
    createdBy: ctx.profile?.displayName || ctx.profile?.username || 'HR Admin',
    settings: state.settings
  });

  const nextMeta = extractMaterialMetaMap(res.items, stkMod);
  saveStoredMaterialMeta(nextMeta);

  if (ctx.isDemoMode || !ctx.supabase) {
    state.stationeryItems = res.items;
    state.stationeryMovements = res.ledger;
    saveDemoOpsState(state);
    invalidateOpsStateCache();
  } else {
    const sb = ctx.supabase;
    const { data: dbRows } = await sb.from('stationery_items').select('id, item_code, item_name');
    const byCode = new Map((dbRows || []).map(r => [normalizeMaterialCode(r.item_code, 0), r.id]));
    const byName = new Map((dbRows || []).map(r => [String(r.item_name || '').trim().toUpperCase(), r.id]));

    const remappedIdMap = new Map();
    const itemsToPersist = res.items.map(it => {
      const matchedId = byCode.get(normalizeMaterialCode(it.item_code, 0)) || byName.get(String(it.item_name || '').trim().toUpperCase());
      if (matchedId && matchedId !== it.id) {
        remappedIdMap.set(it.id, matchedId);
        return { ...it, id: matchedId };
      }
      return it;
    });

    if (replaceLedger) {
      const { error: delMvErr } = await sb.from('stationery_movements').delete().neq('id', '');
      if (delMvErr) throw delMvErr;
    }

    const sqlItems = itemsToPersist.map(toSqlStationeryItemRow);
    for (let i = 0; i < sqlItems.length; i += 100) {
      const batch = sqlItems.slice(i, i + 100);
      const { error: upErr } = await sb.from('stationery_items').upsert(batch, { onConflict: 'id' });
      if (upErr) throw upErr;
    }

    const sqlMovements = res.importedEntries.map(mv => ({
      id: String(mv.id),
      tx_date: String(mv.tx_date).slice(0, 10),
      tx_type: String(mv.tx_type),
      item_id: remappedIdMap.get(mv.item_id) || String(mv.item_id),
      item_code: String(mv.item_code || ''),
      item_name: String(mv.item_name || ''),
      qty: Number(mv.qty || 0),
      unit: String(mv.unit || 'PCS'),
      sloc_raw: String(mv.sloc_raw || mv.sloc_canonical || 'HR GA'),
      sloc_canonical: String(mv.sloc_canonical || mv.sloc_raw || 'HR GA'),
      reference_no: '',
      balance_before: Number(mv.balance_before ?? 0),
      balance_after: Number(mv.balance_after ?? 0),
      notes: String(mv.notes || ''),
      created_by: String(mv.created_by || 'HR Admin')
    }));

    for (let i = 0; i < sqlMovements.length; i += 100) {
      const batch = sqlMovements.slice(i, i + 100);
      const { error: insErr } = await sb.from('stationery_movements').insert(batch);
      if (insErr) throw insErr;
    }

    await savePortalSettingsBatch(sb, [{ key: STATIONERY_MATERIAL_META_KEY, value: nextMeta }]);
    invalidateOpsStateCache();
  }

  return {
    ...res,
    parseErrors: parsed.errors,
    parsedCount: parsed.rows.length
  };
}

export async function clearStationeryStockAndMovementsAction(ctx) {
  const [state, { normalizeStationeryItems }] = await Promise.all([
    loadOpsState(ctx, true, { domain: 'stationery' }),
    loadStationeryLogicModule()
  ]);
  const zeroedItems = normalizeStationeryItems(state.stationeryItems || []).map(it => ({
    ...it,
    opening_stock: 0,
    current_stock: 0
  }));
  state.stationeryItems = zeroedItems;
  state.stationeryMovements = [];
  try { localStorage.setItem(ATK_STOCK_CLEANUP_KEY, '1'); } catch {}

  if (ctx.isDemoMode || !ctx.supabase) {
    saveDemoOpsState(state);
    invalidateOpsStateCache();
  } else {
    const sb = ctx.supabase;
    const { error: delMvErr } = await sb.from('stationery_movements').delete().neq('id', '');
    if (delMvErr) throw delMvErr;
    const { error: upItemErr } = await sb
      .from('stationery_items')
      .update({ opening_stock: 0, current_stock: 0, updated_at: new Date().toISOString() })
      .neq('id', '');
    if (upItemErr) throw upItemErr;
    invalidateOpsStateCache();
  }

  return { clearedItems: zeroedItems.length };
}
