// Pure Stationery & ATK Inventory, Material/Department Management, Batch Ledger, 4 ATK Reports & Purchase Plan Engine
import { DEFAULT_CANONICAL_SLOCS, DEFAULT_OPS_SETTINGS, normalizeOpsSettings } from './ops-settings-logic.js';
import { formatDmyDash, parseExternalDateToIso } from './workspace-logic.js';

export function normText(v = '') {
  return String(v || '').trim().replace(/\s+/g, ' ').toUpperCase();
}

export function deriveDefaultPurchaseUnit(itemName = '', stockUnit = 'PCS') {
  const name = normText(itemName);
  const unit = normText(stockUnit) || 'PCS';
  if (unit === 'PACK' || unit === 'RIM' || unit === 'BOX') return unit;
  if (/KERTAS HVS/.test(name)) return 'RIM';
  if (/(BOLPOINT|BULPOIN|BULPOINT|PENSIL KAYU|PENSIL MEKANIK|SPIDOL|STABILLO|ISI CUTTER|ISI STAPLES|TIPEX|REFIL|STICK NOTE|AMPLOP|MAP |STOFMAP|BUKU |KWITANSI|NOTA |SHEET PROTECTOR|DOUBLETAPE|ISOLASI|ISOLASSI|LEM )/.test(name)) {
    return 'PACK';
  }
  return unit;
}

export function normalizeMaterialCode(rawCode = '', fallbackIndex = 1) {
  const clean = String(rawCode || '').trim();
  if (/^\d{5}$/.test(clean)) return clean;
  const legacyMatch = clean.match(/^ATK-(\d+)$/i);
  if (legacyMatch) {
    return String(10000 + Number(legacyMatch[1])).padStart(5, '0');
  }
  const digits = clean.replace(/\D/g, '');
  if (digits.length >= 1 && digits.length <= 5) {
    const n = Number(digits);
    if (n >= 10000 && n <= 99999) return String(n);
    if (n > 0 && n < 10000) return String(10000 + n);
  }
  return String(10000 + Math.max(1, Number(fallbackIndex) || 1)).slice(0, 5);
}

export function generateNextMaterialCode(items = []) {
  let maxNum = 10000;
  for (const it of items || []) {
    const code = normalizeMaterialCode(it?.item_code, 0);
    if (/^\d{5}$/.test(code)) {
      maxNum = Math.max(maxNum, Number(code));
    }
  }
  return String(Math.min(99999, maxNum + 1)).padStart(5, '0');
}

export function generateNextDepartmentCode(departments = []) {
  let maxNum = 100;
  for (const d of departments || []) {
    const clean = String(d?.dept_code || '').replace(/\D/g, '');
    if (clean) maxNum = Math.max(maxNum, Number(clean));
  }
  return String(Math.min(999, maxNum + 1)).padStart(3, '0');
}

export function normalizeStationeryItems(rawItems = []) {
  return (rawItems || []).map((it, idx) => {
    const unit = normText(it?.unit || 'PCS') || 'PCS';
    const itemName = String(it?.item_name || '').trim();
    const rawCap = Number(it?.warehouse_capacity ?? it?.warehouseCapacity ?? 0);
    const warehouseCapacity = Number.isFinite(rawCap) && rawCap > 0 ? Math.round(rawCap) : 0;
    return {
      ...it,
      id: it?.id || `atk-${String(idx + 1).padStart(3, '0')}`,
      item_code: normalizeMaterialCode(it?.item_code, idx + 1),
      item_name: itemName,
      unit,
      purchase_unit: normText(it?.purchase_unit || '') || deriveDefaultPurchaseUnit(itemName, unit),
      conversion_qty: Math.max(1, Number(it?.conversion_qty ?? it?.unit_conversion ?? 1) || 1),
      warehouse_capacity: warehouseCapacity,
      min_purchase_qty: Math.max(1, Number(it?.min_purchase_qty) || 1),
      opening_stock: Number(it?.opening_stock ?? it?.current_stock ?? 0),
      current_stock: Number(it?.current_stock ?? 0),
      min_stock: Number(it?.min_stock ?? 2),
      is_active: it?.is_active !== false
    };
  });
}

export function normalizeStationeryDepartments(rawDepts = [], canonicalSlocs = DEFAULT_CANONICAL_SLOCS) {
  const byName = new Map();
  if (Array.isArray(rawDepts)) {
    rawDepts.forEach((d, idx) => {
      const name = normText(typeof d === 'string' ? d : d?.name);
      if (!name) return;
      const code = /^\d{3}$/.test(String(d?.dept_code || '').trim())
        ? String(d.dept_code).trim()
        : String(101 + idx).padStart(3, '0');
      byName.set(name, {
        id: d?.id || `dept-${code}`,
        dept_code: code,
        name
      });
    });
  }
  const sourceNames = Array.isArray(canonicalSlocs) && canonicalSlocs.length
    ? canonicalSlocs.map(normText).filter(Boolean)
    : [...DEFAULT_CANONICAL_SLOCS];

  for (const name of sourceNames) {
    if (!byName.has(name)) {
      const nextCode = generateNextDepartmentCode([...byName.values()]);
      byName.set(name, {
        id: `dept-${nextCode}`,
        dept_code: nextCode,
        name
      });
    }
  }
  return [...byName.values()];
}

export function resolveCanonicalSloc(rawName = '', settings = DEFAULT_OPS_SETTINGS) {
  const cfg = normalizeOpsSettings(settings).stationery;
  const cleanRaw = normText(rawName);
  if (!cleanRaw) return 'HR GA';

  if (cfg.slocAliases && cfg.slocAliases[cleanRaw]) {
    return normText(cfg.slocAliases[cleanRaw]);
  }
  const direct = (cfg.canonicalSlocs || []).find(s => normText(s) === cleanRaw);
  if (direct) return direct;

  for (const [aliasKey, target] of Object.entries(cfg.slocAliases || {})) {
    if (cleanRaw === normText(aliasKey)) return normText(target);
  }
  return cleanRaw;
}

export function applyStationeryTransaction({
  items = [],
  ledger = [],
  tx = {},
  settings = DEFAULT_OPS_SETTINGS
}) {
  const cfg = normalizeOpsSettings(settings).stationery;
  const txType = normText(tx.tx_type || 'OUT');
  if (!['IN', 'OUT', 'ADJUSTMENT'].includes(txType)) {
    throw new Error(`Tipe transaksi tidak valid: ${tx.tx_type}`);
  }

  const rawQty = Number(tx.qty);
  if (!Number.isFinite(rawQty) || (txType !== 'ADJUSTMENT' && rawQty <= 0) || (txType === 'ADJUSTMENT' && rawQty === 0)) {
    throw new Error('Qty transaksi harus berupa angka valid lebih dari 0 (atau delta non-nol untuk Adjustment).');
  }
  if (txType === 'ADJUSTMENT' && cfg.requireApprovalForAdjustment && !String(tx.notes || '').trim()) {
    throw new Error('Stock Adjustment / Opname wajib menyertakan alasan / catatan audit.');
  }

  const needleId = String(tx.item_id || '').trim();
  const needleCode = normText(tx.item_code || '');
  const needleName = normText(tx.item_name || '');

  const idx = items.findIndex(it =>
    (needleId && it.id === needleId) ||
    (needleCode && normText(it.item_code) === needleCode) ||
    (needleName && normText(it.item_name) === needleName)
  );
  if (idx < 0) {
    throw new Error(`Item ATK "${tx.item_name || tx.item_code || tx.item_id || '-'}" tidak ditemukan di master item.`);
  }

  const targetItem = items[idx];
  const prevStock = Number(targetItem.current_stock || 0);
  const delta = txType === 'IN' ? Math.abs(rawQty) : (txType === 'OUT' ? -Math.abs(rawQty) : rawQty);
  const newStock = Math.round((prevStock + delta) * 100) / 100;

  if (newStock < 0) {
    throw new Error(
      `Stok "${targetItem.item_name}" tidak mencukupi (tersedia ${prevStock} ${targetItem.unit}, diminta keluar ${Math.abs(delta)} ${targetItem.unit}). Stok minus diblokir sistem.`
    );
  }

  const deptRaw = String(tx.sloc_raw || tx.department || 'HR GA').trim();
  const deptCanonical = resolveCanonicalSloc(deptRaw, settings);
  const entry = {
    id: tx.id || `mv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    tx_date: String(tx.tx_date || new Date().toISOString().slice(0, 10)).slice(0, 10),
    tx_type: txType,
    item_id: targetItem.id,
    item_code: targetItem.item_code,
    item_name: targetItem.item_name,
    qty: txType === 'ADJUSTMENT' ? delta : Math.abs(rawQty),
    unit: targetItem.unit,
    sloc_raw: deptCanonical,
    sloc_canonical: deptCanonical,
    reference_no: String(tx.reference_no || '').trim(),
    notes: String(tx.notes || '').trim(),
    created_by: String(tx.created_by || 'HR Admin').trim(),
    created_at: tx.created_at || new Date().toISOString(),
    balance_before: prevStock,
    balance_after: newStock
  };

  const nextItems = items.map((it, i) => (i === idx ? { ...it, current_stock: newStock } : it));
  const nextLedger = [entry, ...ledger];
  return { items: nextItems, ledger: nextLedger, entry };
}

export function applyStationeryBatchTransactions({
  items = [],
  ledger = [],
  txDate = '',
  txType = 'OUT',
  department = 'HR GA',
  slocRaw = '',
  referenceNo = '',
  rows = [],
  lines = [],
  createdBy = 'HR Admin',
  settings = DEFAULT_OPS_SETTINGS
}) {
  const cleanType = normText(txType || 'OUT');
  if (!['IN', 'OUT'].includes(cleanType)) {
    throw new Error('Pilih Type transaksi Barang Masuk atau Barang Keluar.');
  }
  const cleanDate = String(txDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const cleanDept = resolveCanonicalSloc(department || slocRaw || 'HR GA', settings);
  const cleanRefNo = String(referenceNo || '').trim();
  const sourceRows = Array.isArray(rows) && rows.length ? rows : (Array.isArray(lines) ? lines : []);
  const validRows = sourceRows.filter(r => r && (r.item_id || r.item_code || r.item_name));
  if (!validRows.length) {
    throw new Error('Tambahkan minimal 1 barang untuk dicatat.');
  }

  let curItems = [...items];
  let curLedger = [...ledger];
  const entries = [];

  for (let i = 0; i < validRows.length; i++) {
    const r = validRows[i];
    const res = applyStationeryTransaction({
      items: curItems,
      ledger: curLedger,
      tx: {
        id: r.id || `mv-${Date.now()}-${i + 1}-${Math.random().toString(36).slice(2, 6)}`,
        tx_date: cleanDate,
        tx_type: cleanType,
        item_id: r.item_id,
        item_code: r.item_code,
        item_name: r.item_name,
        qty: Number(r.qty),
        sloc_raw: cleanDept,
        reference_no: cleanRefNo,
        notes: String(r.notes || '').trim(),
        created_by: createdBy
      },
      settings
    });
    curItems = res.items;
    curLedger = res.ledger;
    entries.push(res.entry);
  }

  return { items: curItems, ledger: curLedger, entries };
}

export function filterStationeryMovements(ledger = [], query = '', settings = DEFAULT_OPS_SETTINGS) {
  const cleanQ = String(query || '').trim().toLowerCase();
  if (!cleanQ) return [...(ledger || [])];
  const tokens = cleanQ.split(/\s+/).filter(Boolean);
  return (ledger || []).filter(mv => {
    const deptLabel = resolveCanonicalSloc(mv?.sloc_canonical || mv?.sloc_raw || 'HR GA', settings);
    const txType = normText(mv?.tx_type || '');
    const typeLabel = txType === 'IN'
      ? 'barang masuk in'
      : (txType === 'ADJUSTMENT' ? 'adjustment penyesuaian' : 'barang keluar out');
    const haystack = [
      mv?.tx_date,
      txType,
      typeLabel,
      deptLabel,
      mv?.sloc_canonical,
      mv?.sloc_raw,
      mv?.item_code,
      mv?.item_name,
      Math.abs(Number(mv?.qty || 0)),
      mv?.qty,
      mv?.unit,
      mv?.notes,
      mv?.created_by
    ].map(v => String(v ?? '').toLowerCase()).join(' ');
    return tokens.every(tok => haystack.includes(tok));
  });
}

export function updateStationeryMovementRecord({
  items = [],
  ledger = [],
  movementId,
  patch = {},
  settings = DEFAULT_OPS_SETTINGS
}) {
  const targetId = String(movementId ?? '').trim();
  const ledgerIdx = (ledger || []).findIndex(mv => String(mv?.id ?? '').trim() === targetId);
  if (ledgerIdx < 0) {
    throw new Error('Transaksi Stock Movement tidak ditemukan.');
  }
  const oldMv = ledger[ledgerIdx];
  const nextType = normText(patch.tx_type || oldMv.tx_type || 'OUT');
  if (!['IN', 'OUT', 'ADJUSTMENT'].includes(nextType)) {
    throw new Error(`Tipe transaksi tidak valid: ${patch.tx_type || oldMv.tx_type}`);
  }
  const rawQty = Number(patch.qty !== undefined ? patch.qty : Math.abs(Number(oldMv.qty || 0)));
  if (!Number.isFinite(rawQty) || (nextType !== 'ADJUSTMENT' && rawQty <= 0) || (nextType === 'ADJUSTMENT' && rawQty === 0)) {
    throw new Error('Qty transaksi harus berupa angka valid lebih dari 0.');
  }
  const nextDate = String(patch.tx_date || oldMv.tx_date || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
    throw new Error('Tanggal transaksi tidak valid (format YYYY-MM-DD).');
  }
  const nextNotes = String(patch.notes !== undefined ? patch.notes : (oldMv.notes || '')).trim();
  const cfg = normalizeOpsSettings(settings).stationery;
  if (nextType === 'ADJUSTMENT' && cfg.requireApprovalForAdjustment && !nextNotes) {
    throw new Error('Stock Adjustment / Opname wajib menyertakan catatan.');
  }

  const nextDept = resolveCanonicalSloc(
    patch.sloc_raw ?? patch.department ?? oldMv.sloc_canonical ?? oldMv.sloc_raw ?? 'HR GA',
    settings
  );

  const curItems = normalizeStationeryItems(items);
  const oldItemIdx = curItems.findIndex(it =>
    it.id === oldMv.item_id ||
    (oldMv.item_code && normText(it.item_code) === normText(oldMv.item_code)) ||
    (oldMv.item_name && normText(it.item_name) === normText(oldMv.item_name))
  );
  if (oldItemIdx < 0) {
    throw new Error(`Item asal "${oldMv.item_name || oldMv.item_id}" tidak ditemukan di master item.`);
  }

  const needleItemId = String(patch.item_id || oldMv.item_id || '').trim();
  const needleItemCode = normText(patch.item_code || '');
  const needleItemName = normText(patch.item_name || '');
  const newItemIdx = curItems.findIndex(it =>
    (needleItemId && it.id === needleItemId) ||
    (needleItemCode && normText(it.item_code) === needleItemCode) ||
    (needleItemName && normText(it.item_name) === needleItemName)
  );
  if (newItemIdx < 0) {
    throw new Error('Item ATK tujuan tidak ditemukan di master item.');
  }

  const oldType = normText(oldMv.tx_type || 'OUT');
  const oldEffect = oldType === 'IN'
    ? Math.abs(Number(oldMv.qty || 0))
    : (oldType === 'OUT' ? -Math.abs(Number(oldMv.qty || 0)) : Number(oldMv.qty || 0));
  const newStoredQty = nextType === 'ADJUSTMENT' ? rawQty : Math.abs(rawQty);
  const newEffect = nextType === 'IN'
    ? newStoredQty
    : (nextType === 'OUT' ? -newStoredQty : newStoredQty);

  const itemUpdates = [];
  let nextItems = [...curItems];
  let balanceAfter = 0;

  if (oldItemIdx === newItemIdx) {
    const it = curItems[oldItemIdx];
    const nextStock = Math.round((Number(it.current_stock || 0) - oldEffect + newEffect) * 100) / 100;
    if (nextStock < 0) {
      throw new Error(`Perubahan ditolak karena stok "${it.item_name}" menjadi minus (${nextStock} ${it.unit}).`);
    }
    balanceAfter = nextStock;
    nextItems[oldItemIdx] = { ...it, current_stock: nextStock };
    itemUpdates.push({ id: it.id, current_stock: nextStock });
  } else {
    const oldIt = curItems[oldItemIdx];
    const newIt = curItems[newItemIdx];
    const oldNext = Math.round((Number(oldIt.current_stock || 0) - oldEffect) * 100) / 100;
    if (oldNext < 0) {
      throw new Error(`Pemindahan item ditolak karena stok "${oldIt.item_name}" menjadi minus (${oldNext} ${oldIt.unit}).`);
    }
    const newNext = Math.round((Number(newIt.current_stock || 0) + newEffect) * 100) / 100;
    if (newNext < 0) {
      throw new Error(`Stok "${newIt.item_name}" tidak mencukupi (tersedia ${newIt.current_stock} ${newIt.unit}).`);
    }
    balanceAfter = newNext;
    nextItems[oldItemIdx] = { ...oldIt, current_stock: oldNext };
    nextItems[newItemIdx] = { ...newIt, current_stock: newNext };
    itemUpdates.push({ id: oldIt.id, current_stock: oldNext });
    itemUpdates.push({ id: newIt.id, current_stock: newNext });
  }

  const targetItem = nextItems[newItemIdx];
  const updatedEntry = {
    ...oldMv,
    tx_date: nextDate,
    tx_type: nextType,
    item_id: targetItem.id,
    item_code: targetItem.item_code,
    item_name: targetItem.item_name,
    qty: newStoredQty,
    unit: targetItem.unit,
    sloc_raw: nextDept,
    sloc_canonical: nextDept,
    notes: nextNotes,
    balance_after: balanceAfter
  };

  const nextLedger = ledger.map((mv, i) => (i === ledgerIdx ? updatedEntry : mv));
  return { items: nextItems, ledger: nextLedger, updatedEntry, itemUpdates };
}


export function buildStationeryReports({
  items = [],
  ledger = [],
  monthKey = '', // '' or 'ALL' = global, or 'YYYY-MM'
  settings = DEFAULT_OPS_SETTINGS
}) {
  const cfg = normalizeOpsSettings(settings).stationery;
  const activeDepartments = [...(cfg.canonicalSlocs || [])];
  const cleanMonth = String(monthKey || '').trim();
  const monthPrefix = cleanMonth && cleanMonth !== 'ALL' ? cleanMonth : '';

  const filteredLedger = monthPrefix
    ? ledger.filter(mv => String(mv.tx_date || '').startsWith(monthPrefix))
    : ledger;

  const deptTotals = new Map();
  activeDepartments.forEach(s => deptTotals.set(s, { sloc: s, outQty: 0, inQty: 0, freq: 0 }));

  const statsByItemId = new Map();
  items.forEach(it => {
    statsByItemId.set(it.id, {
      item: it,
      inQty: 0,
      outQty: 0,
      adjQty: 0,
      afterInQty: 0,
      afterOutQty: 0,
      afterAdjQty: 0,
      outFreq: 0,
      currentStock: Number(it.current_stock ?? 0),
      byDept: {}
    });
  });

  const findStat = mv =>
    statsByItemId.get(mv.item_id) ||
    [...statsByItemId.values()].find(x => normText(x.item.item_name) === normText(mv.item_name));

  // Track movements after selected month so Stock Awal + Masuk - Keluar = Saldo Akhir accurately
  if (monthPrefix) {
    for (const mv of ledger) {
      const txMonth = String(mv.tx_date || '').slice(0, 7);
      if (!txMonth || txMonth <= monthPrefix) continue;
      const st = findStat(mv);
      if (!st) continue;
      if (mv.tx_type === 'IN') st.afterInQty += Math.abs(Number(mv.qty || 0));
      else if (mv.tx_type === 'OUT') st.afterOutQty += Math.abs(Number(mv.qty || 0));
      else if (mv.tx_type === 'ADJUSTMENT') st.afterAdjQty += Number(mv.qty || 0);
    }
  }

  for (const mv of filteredLedger) {
    const st = findStat(mv);
    const dept = resolveCanonicalSloc(mv.sloc_canonical || mv.sloc_raw || 'HR GA', settings);
    if (!deptTotals.has(dept)) {
      deptTotals.set(dept, { sloc: dept, outQty: 0, inQty: 0, freq: 0 });
    }
    const dRow = deptTotals.get(dept);

    if (mv.tx_type === 'IN') {
      const q = Math.abs(Number(mv.qty || 0));
      dRow.inQty += q;
      if (st) st.inQty += q;
    } else if (mv.tx_type === 'OUT') {
      const q = Math.abs(Number(mv.qty || 0));
      dRow.outQty += q;
      dRow.freq += 1;
      if (st) {
        st.outQty += q;
        st.outFreq += 1;
        st.byDept[dept] = (st.byDept[dept] || 0) + q;
      }
    } else if (mv.tx_type === 'ADJUSTMENT') {
      if (st) st.adjQty += Number(mv.qty || 0);
    }
  }

  const horizonDaysMap = { '1w': 7, '2w': 14, '1m': 30 };
  const horizonDays = horizonDaysMap[cfg.purchaseHorizon] || 14;
  const windowDays = Math.max(1, cfg.studyWindowMonths * 30);

  const itemReports = [];
  for (const st of statsByItemId.values()) {
    let movingClass = 'DEAD';
    if (st.outQty >= cfg.fastMovingMinOutQty && st.outFreq >= cfg.fastMovingMinFreq) {
      movingClass = 'FAST';
    } else if (st.outQty >= cfg.mediumMovingMinOutQty) {
      movingClass = 'MEDIUM';
    } else if (st.outQty > 0) {
      movingClass = 'SLOW';
    }

    const score = cfg.scoringMode === 'weighted'
      ? Math.round((st.outQty * cfg.scoringWeightQty + st.outFreq * 10 * cfg.scoringWeightFreq) * 100) / 100
      : Math.round((st.outQty + st.outFreq) * 100) / 100;

    const netAfter = st.afterInQty - st.afterOutQty + st.afterAdjQty;
    const periodClosingStock = Math.round((st.currentStock - netAfter) * 100) / 100;
    const netPeriod = st.inQty - st.outQty + st.adjQty;
    const periodOpeningStock = Math.max(0, Math.round((periodClosingStock - netPeriod) * 100) / 100);

    const activeDaysBasis = monthPrefix ? 30 : windowDays;
    const avgDailyOut = st.outQty / activeDaysBasis;
    const rawTargetStock = Math.max(
      Number(st.item.min_stock || 0),
      Math.ceil(avgDailyOut * horizonDays * cfg.safetyStockMultiplier)
    );
    const warehouseCapacity = Math.max(0, Number(st.item.warehouse_capacity) || 0);
    const targetStock = warehouseCapacity > 0 ? Math.min(rawTargetStock, warehouseCapacity) : rawTargetStock;
    const suggestedPurchase = Math.max(0, Math.ceil(targetStock - periodClosingStock));

    const deptBreakdown = {};
    activeDepartments.forEach(dep => {
      deptBreakdown[dep] = st.byDept[dep] || 0;
    });

    itemReports.push({
      id: st.item.id,
      item_code: normalizeMaterialCode(st.item.item_code),
      item_name: st.item.item_name,
      unit: st.item.unit,
      purchase_unit: st.item.purchase_unit || deriveDefaultPurchaseUnit(st.item.item_name, st.item.unit),
      conversion_qty: Math.max(1, Number(st.item.conversion_qty) || 1),
      warehouse_capacity: warehouseCapacity,
      min_purchase_qty: Math.max(1, Number(st.item.min_purchase_qty) || 1),
      openingStock: periodOpeningStock,
      inQty: st.inQty,
      outQty: st.outQty,
      adjQty: st.adjQty,
      closingStock: periodClosingStock,
      currentStock: st.currentStock,
      minStock: Number(st.item.min_stock || 0),
      outFreq: st.outFreq,
      movingClass,
      score,
      targetStock,
      suggestedPurchase,
      belowMin: periodClosingStock <= Number(st.item.min_stock || 0),
      byDept: deptBreakdown
    });
  }

  // 1. Report Stock Periodik (sorted by material name)
  const stockPeriodik = [...itemReports]
    .sort((a, b) => a.item_name.localeCompare(b.item_name))
    .map((r, idx) => ({
      no: idx + 1,
      id: r.id,
      item_code: r.item_code,
      item_name: r.item_name,
      openingStock: r.openingStock,
      unit: r.unit,
      inQty: r.inQty,
      outQty: r.outQty,
      closingStock: r.closingStock
    }));

  // 2. Report Barang Keluar Per Departemen
  const deptOutRows = [...itemReports]
    .sort((a, b) => b.outQty - a.outQty || a.item_name.localeCompare(b.item_name))
    .map((r, idx) => ({
      no: idx + 1,
      id: r.id,
      item_code: r.item_code,
      item_name: r.item_name,
      unit: r.unit,
      byDept: r.byDept,
      total: r.outQty
    }));
  const deptOutColumnTotals = {};
  activeDepartments.forEach(dep => {
    deptOutColumnTotals[dep] = deptOutRows.reduce((s, r) => s + (r.byDept[dep] || 0), 0);
  });

  // 3. Barang Terfavorit (Rank 1..N based on Total Qty Keluar)
  const favoriteItems = [...itemReports]
    .sort((a, b) => b.outQty - a.outQty || b.outFreq - a.outFreq || a.item_name.localeCompare(b.item_name))
    .map((r, idx) => ({
      rank: idx + 1,
      id: r.id,
      item_code: r.item_code,
      item_name: r.item_name,
      totalOut: r.outQty,
      outQty: r.outQty,
      outFreq: r.outFreq,
      unit: r.unit,
      purchase_unit: r.purchase_unit,
      conversion_qty: r.conversion_qty,
      warehouse_capacity: r.warehouse_capacity || 0,
      min_purchase_qty: r.min_purchase_qty,
      currentStock: r.currentStock,
      byDept: r.byDept
    }));

  itemReports.sort((a, b) => b.score - a.score || b.outQty - a.outQty || a.item_name.localeCompare(b.item_name));
  const departmentConsumption = [...deptTotals.values()].sort((a, b) => b.outQty - a.outQty || a.sloc.localeCompare(b.sloc));
  const purchasePlan = itemReports
    .filter(r => r.suggestedPurchase > 0 || (r.outQty > 0 && r.belowMin))
    .sort((a, b) => b.suggestedPurchase - a.suggestedPurchase || b.outQty - a.outQty);

  return {
    monthKey: monthPrefix || 'ALL',
    departments: activeDepartments,
    horizonDays,
    stockPeriodik,
    deptOutReport: {
      departments: activeDepartments,
      rows: deptOutRows,
      totalsByDept: deptOutColumnTotals,
      grandTotal: deptOutRows.reduce((s, r) => s + r.total, 0)
    },
    favoriteItems,
    itemReports,
    departmentConsumption,
    purchasePlan,
    totals: {
      totalItems: itemReports.length,
      totalIn: itemReports.reduce((s, r) => s + r.inQty, 0),
      totalOut: itemReports.reduce((s, r) => s + r.outQty, 0),
      fastCount: itemReports.filter(r => r.movingClass === 'FAST').length,
      lowStockCount: itemReports.filter(r => r.belowMin).length,
      purchaseItemCount: purchasePlan.length
    }
  };
}

export function sliceTopFavoriteItems(favoriteItems = [], topN = 'all') {
  if (topN === 'all' || topN === 'ALL' || !Number(topN)) {
    return [...favoriteItems];
  }
  const n = Math.max(1, Number(topN));
  return favoriteItems.slice(0, n);
}

export function buildDepartmentUsageChartData({
  favoriteItems = [],
  departments = DEFAULT_CANONICAL_SLOCS,
  topN = 10,
  scaleMax = 0, // multiple of 10, or 0 for auto multiple of 10
  scopeMode = 'both', // 'global' | 'per_dept' | 'both'
  selectedDept = 'ALL'
}) {
  const rankedItems = sliceTopFavoriteItems(favoriteItems, topN);
  const maxObserved = Math.max(
    1,
    ...rankedItems.map(r => r.totalOut || 0),
    ...rankedItems.flatMap(r => departments.map(d => r.byDept?.[d] || 0))
  );
  const autoScaleMax = Math.max(10, Math.ceil(maxObserved / 10) * 10);
  const chosenScale = Number(scaleMax) >= 10
    ? Math.ceil(Number(scaleMax) / 10) * 10
    : autoScaleMax;

  const ticks = [];
  const tickCount = 5;
  for (let i = 0; i <= tickCount; i++) {
    ticks.push(Math.round((chosenScale * i) / tickCount));
  }

  const globalSeries = {
    key: 'GLOBAL',
    title: 'Global (Semua Departemen)',
    totalQty: rankedItems.reduce((s, r) => s + (r.totalOut || 0), 0),
    bars: rankedItems.map(r => ({
      rank: r.rank,
      item_id: r.id,
      item_name: r.item_name,
      unit: r.unit,
      qty: r.totalOut || 0
    }))
  };

  const deptList = selectedDept && selectedDept !== 'ALL'
    ? departments.filter(d => d === selectedDept)
    : departments;

  const departmentSeries = deptList.map(dept => ({
    key: dept,
    title: dept,
    totalQty: rankedItems.reduce((s, r) => s + (r.byDept?.[dept] || 0), 0),
    bars: rankedItems.map(r => ({
      rank: r.rank,
      item_id: r.id,
      item_name: r.item_name,
      unit: r.unit,
      qty: r.byDept?.[dept] || 0
    }))
  }));

  return {
    scopeMode: ['global', 'per_dept', 'both'].includes(scopeMode) ? scopeMode : 'both',
    topN,
    scaleMax: chosenScale,
    ticks,
    rankedItems,
    globalSeries: scopeMode === 'per_dept' ? null : globalSeries,
    departmentSeries: scopeMode === 'global' ? [] : departmentSeries
  };
}

function toIsoDate(d) {
  return d.toISOString().slice(0, 10);
}

function addUtcDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return toIsoDate(d);
}

export function computeNextPurchasePlanWindow(purchasePeriod = '1w', referenceDate = new Date()) {
  const refIso = typeof referenceDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(referenceDate)
    ? referenceDate.slice(0, 10)
    : toIsoDate(referenceDate instanceof Date ? referenceDate : new Date());
  const refDate = new Date(`${refIso}T00:00:00Z`);
  const dow = refDate.getUTCDay(); // 0=Sun..6=Sat

  if (purchasePeriod === '1m') {
    const yr = refDate.getUTCFullYear();
    const mo = refDate.getUTCMonth(); // 0..11
    const firstNextMonth = new Date(Date.UTC(yr, mo + 1, 1));
    const lastNextMonth = new Date(Date.UTC(yr, mo + 2, 0));
    const startDate = toIsoDate(firstNextMonth);
    const endDate = toIsoDate(lastNextMonth);
    return {
      period: '1m',
      periodLabel: 'Monthly',
      requirementColumnLabel: 'Kebutuhan Bulanan',
      periodDays: 30,
      startDate,
      endDate,
      dateRangeLabel: `${formatDmyDash(startDate)} s/d ${formatDmyDash(endDate)}`
    };
  }

  // Next Sunday (always starts next week Sunday - Saturday)
  const daysToNextSunday = 7 - dow;
  const startDate = addUtcDays(refIso, daysToNextSunday);
  const periodDays = purchasePeriod === '2w' ? 14 : 7;
  const endDate = addUtcDays(startDate, periodDays - 1);

  return {
    period: purchasePeriod === '2w' ? '2w' : '1w',
    periodLabel: purchasePeriod === '2w' ? 'Bi-Weekly (2 Weeks)' : 'Weekly',
    requirementColumnLabel: purchasePeriod === '2w' ? 'Kebutuhan 2 Mingguan' : 'Kebutuhan Mingguan',
    periodDays,
    startDate,
    endDate,
    dateRangeLabel: `${formatDmyDash(startDate)} s/d ${formatDmyDash(endDate)} (Sun - Sat)`
  };
}

export function classifyPurchasePlanFrequency(rank = 1, stationerySettings = DEFAULT_OPS_SETTINGS.stationery) {
  const r = Math.max(1, Number(rank) || 999);
  const ft = stationerySettings?.frequencyTiers || DEFAULT_OPS_SETTINGS.stationery.frequencyTiers;
  const veryFastMax = Number(ft.veryFastMaxRank) || 10;
  const fastMax = Number(ft.fastMaxRank) || 30;
  const slowMax = Number(ft.slowMaxRank) || 50;
  if (r <= veryFastMax) return ft.veryFastLabel || 'Very Fast Moving';
  if (r <= fastMax) return ft.fastLabel || 'Fast Moving';
  if (r <= slowMax) return ft.slowLabel || 'Slow Moving';
  return ft.verySlowLabel || 'Very Slow Moving';
}

export function computeSuggestedPurchaseInPurchaseUnit({
  deficit = 0,
  currentStock = 0,
  warehouseCapacity = 0,
  conversionQty = 1,
  minPurchaseQty = 1
} = {}) {
  const def = Number(deficit || 0);
  if (!Number.isFinite(def) || def <= 0) return 0;
  const conv = Math.max(1, Number(conversionQty) || 1);
  const minBuy = Math.max(1, Number(minPurchaseQty) || 1);
  const cap = Math.max(0, Number(warehouseCapacity) || 0);
  const stock = Math.max(0, Number(currentStock) || 0);
  let qty = Math.max(minBuy, Math.ceil(def / conv));
  if (cap > 0) {
    const remainingCap = Math.max(0, cap - stock);
    const maxPacksAllowed = Math.floor(remainingCap / conv);
    if (maxPacksAllowed <= 0) return 0;
    qty = Math.min(qty, maxPacksAllowed);
  }
  return Math.max(0, qty);
}

export function buildPurchasePlanSuggestions({
  items = [],
  ledger = [],
  purchasePeriod = '1w',
  referenceDate = new Date(),
  manualOverrides = {},
  settings = DEFAULT_OPS_SETTINGS
}) {
  const normalizedSettings = normalizeOpsSettings(settings);
  const stkCfg = normalizedSettings.stationery;
  const normalizedItems = normalizeStationeryItems(items);
  const globalReport = buildStationeryReports({
    items: normalizedItems,
    ledger,
    monthKey: '',
    settings: normalizedSettings
  });
  const planWindow = computeNextPurchasePlanWindow(purchasePeriod, referenceDate);

  // Measure observed monthly horizon from global OUT movements (minimum 1 month = 30 days)
  const outMonths = new Set(
    (ledger || [])
      .filter(mv => normText(mv.tx_type) === 'OUT' && mv.tx_date)
      .map(mv => String(mv.tx_date).slice(0, 7))
      .filter(Boolean)
  );
  const observedDays = Math.max(1, outMonths.size) * 30;

  const fastMaxRank = Math.max(1, Number(stkCfg.frequencyTiers?.fastMaxRank) || 30);

  const mappedRows = globalReport.favoriteItems.map(fav => {
    const ov = manualOverrides?.[fav.id] || {};
    const avgDaily = (fav.totalOut || 0) / observedDays;
    const basePeriodRequirement = avgDaily > 0 ? Math.ceil(avgDaily * planWindow.periodDays) : 0;
    const favRank = Math.max(1, Number(fav.rank) || 999);
    const isFastTier = favRank <= fastMaxRank;
    const frequencyMultiplier = isFastTier ? 1.5 : 1;
    const boostedRequirement = basePeriodRequirement > 0
      ? (isFastTier ? Math.round(basePeriodRequirement * 1.5) : basePeriodRequirement)
      : 0;
    const warehouseCapacity = Math.max(0, Number(fav.warehouse_capacity) || 0);
    const periodRequirement = warehouseCapacity > 0
      ? Math.min(boostedRequirement, warehouseCapacity)
      : boostedRequirement;
    const rawMinStock = periodRequirement * 2;
    const minStock = warehouseCapacity > 0 ? Math.min(rawMinStock, warehouseCapacity) : rawMinStock;
    const currentStock = Number(fav.currentStock ?? 0);
    const remainingCapacity = warehouseCapacity > 0 ? Math.max(0, warehouseCapacity - currentStock) : null;
    const rawDeficit = Math.max(0, minStock - currentStock);
    const deficit = warehouseCapacity > 0 ? Math.min(rawDeficit, remainingCapacity) : rawDeficit;
    const conversionQty = Math.max(1, Number(fav.conversion_qty) || 1);
    const minPurchase = ov.minPurchase !== undefined && ov.minPurchase !== ''
      ? Math.max(1, Number(ov.minPurchase) || 1)
      : Math.max(1, Number(fav.min_purchase_qty) || 1);
    const suggestedPurchaseQty = computeSuggestedPurchaseInPurchaseUnit({
      deficit,
      currentStock,
      warehouseCapacity,
      conversionQty,
      minPurchaseQty: minPurchase
    });
    const decisionQty = ov.decisionQty !== undefined && ov.decisionQty !== null
      ? String(ov.decisionQty)
      : '';
    const decisionNum = Number(decisionQty);
    const convertedDecisionQty = decisionQty !== '' && Number.isFinite(decisionNum)
      ? Math.round(decisionNum * conversionQty * 100) / 100
      : '';
    const exceedsCapacity = warehouseCapacity > 0 && convertedDecisionQty !== '' && (currentStock + Number(convertedDecisionQty)) > warehouseCapacity;

    return {
      favRank,
      id: fav.id,
      item_code: fav.item_code,
      item_name: fav.item_name,
      currentStock,
      warehouseCapacity,
      remainingCapacity,
      totalGlobalOut: fav.totalOut,
      basePeriodRequirement,
      frequencyMultiplier,
      periodRequirement,
      minStock,
      deficit,
      suggestedPurchaseQty,
      unit: fav.unit,
      conversionQty,
      minPurchase,
      purchaseUnit: fav.purchase_unit,
      decisionQty,
      convertedDecisionQty,
      exceedsCapacity,
      note: String(ov.note || '')
    };
  });

  mappedRows.sort((a, b) => {
    if (b.deficit !== a.deficit) return b.deficit - a.deficit;
    if (b.periodRequirement !== a.periodRequirement) return b.periodRequirement - a.periodRequirement;
    return a.favRank - b.favRank;
  });

  const rows = mappedRows.map((r, idx) => {
    const priority = idx + 1;
    const favRank = Math.max(1, Number(r.favRank) || priority);
    return {
      ...r,
      priority,
      rank: priority,
      favRank,
      frequency: classifyPurchasePlanFrequency(favRank, stkCfg)
    };
  });

  return {
    window: planWindow,
    observedMonths: Math.max(1, outMonths.size),
    rows
  };
}

export function enrichStockPeriodikWithPlan({
  stockPeriodik = [],
  planRows = []
} = {}) {
  const planById = new Map((planRows || []).map(p => [String(p.id), p]));
  return (stockPeriodik || []).map(row => {
    const plan = planById.get(String(row.id));
    return {
      ...row,
      favRank: Number(plan?.favRank ?? 999999),
      suggestedPurchaseQty: Number(plan?.suggestedPurchaseQty ?? 0),
      purchaseUnit: plan?.purchaseUnit || row.purchase_unit || deriveDefaultPurchaseUnit(row.item_name, row.unit),
      frequency: plan?.frequency || 'Very Slow Moving',
      conversionQty: Number(plan?.conversionQty || 1),
      warehouseCapacity: Number(plan?.warehouseCapacity || 0)
    };
  });
}

export function sortStockPeriodikByFrequency(rows = [], stationerySettings = DEFAULT_OPS_SETTINGS.stationery) {
  const ft = stationerySettings?.frequencyTiers || DEFAULT_OPS_SETTINGS.stationery.frequencyTiers;
  const tierOrder = new Map([
    [ft.veryFastLabel || 'Very Fast Moving', 0],
    [ft.fastLabel || 'Fast Moving', 1],
    [ft.slowLabel || 'Slow Moving', 2],
    [ft.verySlowLabel || 'Very Slow Moving', 3]
  ]);
  return [...(rows || [])]
    .sort((a, b) => {
      const ta = tierOrder.has(a.frequency) ? tierOrder.get(a.frequency) : 99;
      const tb = tierOrder.has(b.frequency) ? tierOrder.get(b.frequency) : 99;
      if (ta !== tb) return ta - tb;
      const ra = Number.isFinite(Number(a.favRank)) ? Number(a.favRank) : 999999;
      const rb = Number.isFinite(Number(b.favRank)) ? Number(b.favRank) : 999999;
      if (ra !== rb) return ra - rb;
      if ((b.outQty || 0) !== (a.outQty || 0)) return (b.outQty || 0) - (a.outQty || 0);
      return String(a.item_name || '').localeCompare(String(b.item_name || ''));
    })
    .map((r, idx) => ({
      ...r,
      no: idx + 1
    }));
}

export function buildPurchaseRequisitionWorkspaceRows({
  planRows = [],
  manualItemIds = [],
  rowOverrides = {},
  stationerySettings = DEFAULT_OPS_SETTINGS.stationery,
  defaultDecisionToSuggestion = false,
  stockPeriodikById = null
}) {
  const manualSet = new Set((manualItemIds || []).map(id => String(id)));
  const activeRows = [];
  const availableToAdd = [];

  for (const r of planRows || []) {
    const isNonZeroSuggestion = Number(r.periodRequirement || 0) > 0 || Number(r.deficit || 0) > 0;
    const isManualAdded = manualSet.has(String(r.id));
    if (!isNonZeroSuggestion && !isManualAdded) {
      availableToAdd.push(r);
      continue;
    }

    const ov = rowOverrides?.[r.id] || {};
    const convQty = Math.max(1, Number(r.conversionQty ?? r.conversion_qty) || 1);
    const minPurchase = ov.minPurchase !== undefined && ov.minPurchase !== ''
      ? Math.max(1, Number(ov.minPurchase) || 1)
      : Math.max(1, Number(r.minPurchase) || 1);
    const suggestedPurchaseQty = Number.isFinite(Number(r.suggestedPurchaseQty))
      ? Number(r.suggestedPurchaseQty)
      : computeSuggestedPurchaseInPurchaseUnit({
          deficit: r.deficit,
          currentStock: r.currentStock,
          warehouseCapacity: r.warehouseCapacity,
          conversionQty: convQty,
          minPurchaseQty: minPurchase
        });

    const hasExplicitOverride = ov.decisionQty !== undefined && ov.decisionQty !== null && String(ov.decisionQty) !== '';
    let decisionQty = ov.decisionQty !== undefined && ov.decisionQty !== null
      ? String(ov.decisionQty)
      : String(r.decisionQty || '');
    if (defaultDecisionToSuggestion && !hasExplicitOverride && decisionQty === '') {
      decisionQty = String(suggestedPurchaseQty);
    }

    const decisionNum = Number(decisionQty);
    const convertedDecisionQty = decisionQty !== '' && Number.isFinite(decisionNum)
      ? Math.round(decisionNum * convQty * 100) / 100
      : '';
    const warehouseCapacity = Math.max(0, Number(r.warehouseCapacity) || 0);
    const currentStock = Number(r.currentStock || 0);
    const remainingCapacity = warehouseCapacity > 0 ? Math.max(0, warehouseCapacity - currentStock) : null;
    const exceedsCapacity = warehouseCapacity > 0 && convertedDecisionQty !== '' && (currentStock + Number(convertedDecisionQty)) > warehouseCapacity;
    const note = ov.note !== undefined ? String(ov.note) : String(r.note || '');
    const stockRow = stockPeriodikById instanceof Map
      ? stockPeriodikById.get(String(r.id))
      : (stockPeriodikById && typeof stockPeriodikById === 'object' ? stockPeriodikById[r.id] : null);

    const freqRank = Math.max(1, Number(r.favRank ?? r.rank) || 1);
    activeRows.push({
      ...r,
      priority: Number(r.priority ?? r.rank) || 1,
      favRank: freqRank,
      minPurchase,
      suggestedPurchaseQty,
      decisionQty,
      isDecisionAdjusted: hasExplicitOverride && String(ov.decisionQty) !== String(suggestedPurchaseQty),
      convertedDecisionQty,
      warehouseCapacity,
      remainingCapacity,
      exceedsCapacity,
      frequency: r.frequency || classifyPurchasePlanFrequency(freqRank, stationerySettings),
      note,
      openingStock: stockRow ? Number(stockRow.openingStock ?? 0) : Number(r.openingStock ?? currentStock),
      inQty: stockRow ? Number(stockRow.inQty ?? 0) : Number(r.inQty ?? 0),
      outQty: stockRow ? Number(stockRow.outQty ?? 0) : Number(r.outQty ?? 0),
      closingStock: stockRow ? Number(stockRow.closingStock ?? currentStock) : Number(r.closingStock ?? currentStock),
      isNonZeroSuggestion,
      isManualAdded: !isNonZeroSuggestion && isManualAdded
    });
  }

  return { rows: activeRows, availableToAdd };
}

export function buildNextPrDraftCode(existingDrafts = [], prefix = 'PR', docDate = '') {
  const cleanPrefix = String(prefix || 'PR').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '') || 'PR';
  const yyyymm = (/^\d{4}-\d{2}/.test(String(docDate || '')) ? String(docDate).slice(0, 7) : new Date().toISOString().slice(0, 7)).replace('-', '');
  const base = `${cleanPrefix}-${yyyymm}-`;
  let maxSeq = 0;
  for (const d of existingDrafts || []) {
    const code = String(d?.draftCode || '').trim().toUpperCase();
    if (code.startsWith(base)) {
      const seq = Number(code.slice(base.length).replace(/\D/g, ''));
      if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  return `${base}${String(maxSeq + 1).padStart(3, '0')}`;
}

export function buildPurchaseRequisitionPrintData({
  draft = {},
  reqRows = [],
  stationerySettings = DEFAULT_OPS_SETTINGS.stationery
}) {
  const prCfg = stationerySettings?.prConfig || DEFAULT_OPS_SETTINGS.stationery.prConfig;
  const useConvertedUnit = prCfg.qtyPrintMode === 'converted_unit';

  const purchaseItems = (reqRows || [])
    .filter(r => r.decisionQty !== '' && Number.isFinite(Number(r.decisionQty)) && Number(r.decisionQty) > 0)
    .map((r, idx) => {
      const qtyVal = useConvertedUnit && r.convertedDecisionQty !== ''
        ? Number(r.convertedDecisionQty)
        : Number(r.decisionQty);
      const unitLbl = useConvertedUnit ? r.unit : r.purchaseUnit;
      return {
        no: idx + 1,
        item_code: normalizeMaterialCode(r.item_code),
        item_name: r.item_name,
        currentStock: Number(r.currentStock ?? r.current_stock ?? 0),
        baseUnit: String(r.unit || '').trim(),
        purchaseQty: qtyVal,
        unit: unitLbl
      };
    });

  const attachmentItems = [...(reqRows || [])];

  return {
    meta: {
      draftCode: String(draft.draftCode || '').trim() || 'PR-DRAFT',
      title: String(draft.title || prCfg.defaultDraftTitle || 'Purchase Requisition ATK').trim(),
      periodLabel: String(draft.periodLabel || '').trim(),
      dateRangeLabel: String(draft.dateRangeLabel || '').trim(),
      docDate: String(draft.docDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
      locationLabel: String(draft.locationLabel || prCfg.locationLabel || 'Pasuruan').trim(),
      preparedLabel: String(prCfg.preparedLabel || 'Dibuat oleh,').trim(),
      approvedLabel: String(prCfg.approvedLabel || 'Menyetujui,').trim(),
      showApprovedSignature: prCfg.showApprovedSignature === true,
      signatureLayout: 'columns',
      preparedBy: {
        nik: String(draft.preparedBy?.nik || prCfg.defaultPreparedNik || '').trim(),
        name: String(draft.preparedBy?.name || prCfg.defaultPreparedName || '').trim(),
        title: String(draft.preparedBy?.title || prCfg.defaultPreparedTitle || '').trim()
      },
      approvedBy: {
        nik: String(draft.approvedBy?.nik || prCfg.defaultApprovedNik || '').trim(),
        name: String(draft.approvedBy?.name || prCfg.defaultApprovedName || '').trim(),
        title: String(draft.approvedBy?.title || prCfg.defaultApprovedTitle || '').trim()
      },
      prTitle: String(prCfg.prTitle || 'PURCHASE REQUISITION').trim(),
      attachmentTitle: String(prCfg.attachmentTitle || 'LAMPIRAN PURCHASE REQUISITION').trim()
    },
    purchaseItems,
    attachmentItems
  };
}

export function buildPurchaseRequisitionXlsxSheets({
  draft = {},
  reqRows = [],
  periodWindow = {},
  stationerySettings = DEFAULT_OPS_SETTINGS.stationery,
  formatDate = iso => String(iso || '').slice(0, 10)
} = {}) {
  const mergedDraft = {
    ...draft,
    periodLabel: periodWindow.periodLabel || draft.periodLabel || '',
    dateRangeLabel: periodWindow.dateRangeLabel || draft.dateRangeLabel || ''
  };
  const { meta, purchaseItems, attachmentItems } = buildPurchaseRequisitionPrintData({
    draft: mergedDraft,
    reqRows,
    stationerySettings
  });

  const prNoLabel = draft?.status === 'posted' ? 'NO. PR' : 'NO. DRAFT';
  const periodSummary = [meta.periodLabel, meta.dateRangeLabel ? `(${meta.dateRangeLabel})` : ''].filter(Boolean).join(' ');
  const docDateLabel = formatDate(meta.docDate);

  const page1Aoa = [
    ['PT. MITRA BINAMANDIRI MAKMUR'],
    [meta.prTitle],
    [],
    ['No', 'Kode Material', 'Nama Item', 'Purchase Qty', 'Unit']
  ];
  const page1Merges = [];

  if (purchaseItems.length) {
    for (const item of purchaseItems) {
      page1Aoa.push([item.no, item.item_code, item.item_name, item.purchaseQty, item.unit]);
    }
    const totalRowIdx = page1Aoa.length;
    page1Aoa.push(['TOTAL ITEM DIBELI', '', '', purchaseItems.length, 'ITEM']);
    page1Merges.push({ s: { r: totalRowIdx, c: 0 }, e: { r: totalRowIdx, c: 2 } });
  } else {
    page1Aoa.push(['Belum ada item dengan Purchase Qty > 0.']);
  }

  page1Aoa.push([]);
  page1Aoa.push([`${meta.locationLabel}, ${docDateLabel}`]);
  if (meta.showApprovedSignature) {
    page1Aoa.push([meta.preparedLabel || 'Dibuat oleh,', '', '', meta.approvedLabel || 'Menyetujui,']);
    page1Aoa.push([]);
    page1Aoa.push([]);
    page1Aoa.push([]);
    page1Aoa.push([meta.preparedBy.name || '-', '', '', meta.approvedBy.name || '-']);
    page1Aoa.push([meta.preparedBy.title || '', '', '', meta.approvedBy.title || '']);
  } else {
    page1Aoa.push([meta.preparedLabel || 'Dibuat oleh,']);
    page1Aoa.push([]);
    page1Aoa.push([]);
    page1Aoa.push([]);
    page1Aoa.push([meta.preparedBy.name || '-']);
    page1Aoa.push([meta.preparedBy.title || '']);
  }

  const reqColLabel = periodWindow?.requirementColumnLabel || draft?.requirementColumnLabel || 'Kebutuhan';
  const page2Aoa = [
    ['PT. MITRA BINAMANDIRI MAKMUR'],
    [meta.attachmentTitle],
    [prNoLabel, `${meta.draftCode} — ${meta.title}`],
    ['PERIODE KEBUTUHAN', periodSummary],
    [],
    [
      'Priority',
      'Nama Item',
      'Stok Saat ini',
      reqColLabel,
      'Stok Minimal',
      'Kapasitas Gudang',
      'Satuan',
      'Saran Pembelian (Qty)',
      'Satuan Pembelian',
      'Keterangan',
      'Keputusan Pembelian',
      'Satuan'
    ]
  ];

  if (attachmentItems.length) {
    for (const r of attachmentItems) {
      page2Aoa.push([
        `#${r.priority ?? r.rank ?? '-'}`,
        r.item_name,
        r.currentStock ?? 0,
        r.periodRequirement ?? 0,
        r.minStock ?? 0,
        r.warehouseCapacity > 0 ? r.warehouseCapacity : 'Tak Terbatas',
        r.unit,
        r.suggestedPurchaseQty ?? 0,
        r.purchaseUnit,
        r.frequency,
        r.decisionQty !== '' && r.decisionQty !== undefined ? Number(r.decisionQty) : '',
        r.purchaseUnit
      ]);
    }
  } else {
    page2Aoa.push(['Tidak ada barang dengan suggestion > 0 pada lampiran ini.']);
  }

  const safeCode = String(meta.draftCode || 'PR').replace(/[^A-Za-z0-9_-]/g, '_');
  return {
    filename: `Purchase_Requisition_${safeCode}.xlsx`,
    meta,
    purchaseItems,
    attachmentItems,
    sheets: [
      {
        name: 'Purchase Requisition',
        aoa: page1Aoa,
        cols: [{ wch: 6 }, { wch: 15 }, { wch: 44 }, { wch: 13 }, { wch: 12 }],
        rows: [{ hpt: 16 }, { hpt: 16 }, { hpt: 10 }, { hpt: 28 }],
        merges: page1Merges
      },
      {
        name: 'Lampiran PR',
        aoa: page2Aoa,
        cols: [
          { wch: 10 },
          { wch: 34 },
          { wch: 14 },
          { wch: 18 },
          { wch: 14 },
          { wch: 16 },
          { wch: 10 },
          { wch: 20 },
          { wch: 18 },
          { wch: 18 },
          { wch: 20 },
          { wch: 10 }
        ]
      }
    ]
  };
}

// ============================================================================
// ATK / Stationery Data Import (Master Item & Stock Movement)
// ============================================================================
export const STATIONERY_MASTER_IMPORT_HEADERS = [
  'Kode Material',
  'Nama Item',
  'Satuan',
  'Satuan Pembelian',
  'Konversi (1 Sat Beli =)',
  'Kapasitas Gudang',
  'Saldo Awal'
];

export const STATIONERY_MASTER_SAMPLE_ROW = {
  'Kode Material': '10016',
  'Nama Item': 'BOLPOINT HITAM',
  'Satuan': 'PCS',
  'Satuan Pembelian': 'PACK',
  'Konversi (1 Sat Beli =)': 36,
  'Kapasitas Gudang': 360,
  'Saldo Awal': 0
};

export const STATIONERY_MOVEMENT_IMPORT_HEADERS = [
  'Tanggal',
  'Type',
  'Departemen',
  'Item',
  'Qty',
  'Satuan',
  'Keterangan'
];

export const STATIONERY_MOVEMENT_SAMPLE_ROWS = [
  { Tanggal: '2026-11-01', Type: 'Barang Masuk', Departemen: 'HR GA', Item: 'BOLPOINT HITAM', Qty: 100, Satuan: 'PCS', Keterangan: 'Stok awal masuk November' },
  { Tanggal: '2026-11-02', Type: 'Barang Keluar', Departemen: 'HR GA', Item: 'BOLPOINT HITAM', Qty: 15, Satuan: 'PCS', Keterangan: 'Kebutuhan HR GA' },
  { Tanggal: '2026-11-03', Type: 'Barang Keluar', Departemen: 'PPC INDOOR', Item: 'BOLPOINT HITAM', Qty: 20, Satuan: 'PCS', Keterangan: 'Operasional PPC Indoor' },
  { Tanggal: '2026-11-04', Type: 'Barang Masuk', Departemen: 'PURCHASING', Item: 'KERTAS HVS FOLIO 70GRAM', Qty: 30, Satuan: 'RIM', Keterangan: 'PO ATK Bulanan' },
  { Tanggal: '2026-11-05', Type: 'Barang Keluar', Departemen: 'MARKETING SERVICE', Item: 'KERTAS HVS FOLIO 70GRAM', Qty: 12, Satuan: 'RIM', Keterangan: 'Cetak dokumen marketing' },
  { Tanggal: '2026-11-06', Type: 'Barang Keluar', Departemen: 'PRODUKSI INDOOR', Item: 'ISI CUTTER BESAR', Qty: 10, Satuan: 'PCS', Keterangan: 'Packing indoor' }
];

function getCellCI(row, candidates = []) {
  if (!row || typeof row !== 'object') return '';
  const map = new Map();
  for (const [k, v] of Object.entries(row)) {
    const cleanKey = String(k || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (cleanKey && !map.has(cleanKey)) map.set(cleanKey, v);
  }
  for (const c of candidates) {
    const cleanC = String(c || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (map.has(cleanC)) {
      const val = map.get(cleanC);
      if (val !== undefined && val !== null && String(val).trim() !== '') return val;
    }
  }
  return '';
}

function parseImportDateValue(raw) {
  return parseExternalDateToIso(raw, { allowExcelSerial: true }) || '';
}

function parseImportTxType(raw) {
  const txt = normText(raw);
  if (!txt) return '';
  if (txt === 'IN' || txt.includes('MASUK')) return 'IN';
  if (txt === 'OUT' || txt.includes('KELUAR')) return 'OUT';
  if (txt === 'ADJUSTMENT' || txt === 'ADJUST' || txt.includes('PENYESUAIAN')) return 'ADJUSTMENT';
  return '';
}

export function parseStationeryMasterImportRows(rawRows = []) {
  const rows = [];
  const errors = [];
  (rawRows || []).forEach((raw, idx) => {
    const rowNo = idx + 2;
    const itemName = normText(getCellCI(raw, ['Nama Item', 'Item', 'Item Name', 'Nama Barang', 'Material']));
    if (!itemName) {
      errors.push(`Baris ${rowNo}: Nama Item kosong.`);
      return;
    }
    const rawCode = String(getCellCI(raw, ['Kode Material', 'Item Code', 'Kode', 'Code']) || '').trim();
    const unit = normText(getCellCI(raw, ['Satuan', 'Unit', 'Satuan Stock']) || 'PCS') || 'PCS';
    const purchaseUnit = normText(getCellCI(raw, ['Satuan Pembelian', 'Satuan Minimal Pembelian', 'Purchase Unit', 'Satuan Beli']) || '') || deriveDefaultPurchaseUnit(itemName, unit);
    const convRaw = getCellCI(raw, ['Konversi (1 Sat Beli =)', 'Konversi (1 Sat. Beli =)', 'Konversi Satuan', 'Conversion Qty', 'Isi per Satuan', 'Isi Satuan', 'Konversi']);
    const conversionQty = Math.max(1, Number(String(convRaw !== '' ? convRaw : 1).replace(/,/g, '.')) || 1);
    const capRaw = getCellCI(raw, ['Kapasitas Gudang', 'Warehouse Capacity', 'Kapasitas', 'Max Stock', 'Max Capacity']);
    const warehouseCapacity = Math.max(0, Math.round(Number(String(capRaw !== '' ? capRaw : 0).replace(/,/g, '.')) || 0));
    const openingRaw = getCellCI(raw, ['Saldo Awal', 'Stock Awal', 'Opening Stock', 'Current Stock', 'Stok Awal', 'Stok']);
    const openingStock = Math.max(0, Number(String(openingRaw || 0).replace(/,/g, '.')) || 0);
    const minRaw = getCellCI(raw, ['Min Stock', 'Minimum Stock', 'Minimal Stock', 'Min Stok']);
    const minStock = Math.max(0, Number(String(minRaw !== '' ? minRaw : 2).replace(/,/g, '.')) || 2);
    const minPurchaseRaw = getCellCI(raw, ['Min Purchase', 'Minimal Pembelian', 'Min Pembelian']);
    const minPurchaseQty = Math.max(1, Number(String(minPurchaseRaw !== '' ? minPurchaseRaw : 1).replace(/,/g, '.')) || 1);

    rows.push({
      raw_code: rawCode,
      item_name: itemName,
      unit,
      purchase_unit: purchaseUnit,
      conversion_qty: conversionQty,
      warehouse_capacity: warehouseCapacity,
      opening_stock: openingStock,
      min_stock: minStock,
      min_purchase_qty: minPurchaseQty
    });
  });
  return { rows, errors };
}

export function importStationeryMasterDataset({
  existingItems = [],
  existingLedger = [],
  parsedRows = [],
  replaceExisting = false
}) {
  if (!parsedRows.length) {
    throw new Error('Tidak ada baris Master Item ATK yang valid untuk diimport.');
  }
  const baseItems = replaceExisting ? [] : normalizeStationeryItems(existingItems);
  const byName = new Map(baseItems.map(it => [normText(it.item_name), { ...it }]));
  const byCode = new Map(baseItems.map(it => [it.item_code, { ...it }]));
  const resultList = [...baseItems];

  let insertedCount = 0;
  let updatedCount = 0;

  for (const r of parsedRows) {
    const cleanName = normText(r.item_name);
    const desiredCode = /^\d{5}$/.test(String(r.raw_code || '').trim())
      ? String(r.raw_code).trim()
      : '';
    const existing = byName.get(cleanName) || (desiredCode ? byCode.get(desiredCode) : null);

    if (existing) {
      existing.item_name = cleanName;
      if (desiredCode && !byCode.has(desiredCode)) existing.item_code = desiredCode;
      existing.unit = r.unit || existing.unit;
      existing.purchase_unit = r.purchase_unit || existing.purchase_unit;
      existing.conversion_qty = Math.max(1, Number(r.conversion_qty ?? existing.conversion_qty ?? 1));
      if (r.warehouse_capacity !== undefined) {
        existing.warehouse_capacity = Math.max(0, Math.round(Number(r.warehouse_capacity) || 0));
      }
      existing.opening_stock = Number(r.opening_stock ?? existing.opening_stock);
      if (replaceExisting) {
        existing.current_stock = Number(r.opening_stock ?? 0);
      } else {
        existing.current_stock = Number(r.opening_stock ?? existing.current_stock);
      }
      existing.min_stock = Number(r.min_stock ?? existing.min_stock);
      existing.min_purchase_qty = Math.max(1, Number(r.min_purchase_qty ?? existing.min_purchase_qty ?? 1));
      updatedCount += 1;
    } else {
      const nextCode = desiredCode || generateNextMaterialCode(resultList);
      const newItem = {
        id: `atk-${nextCode}-${Math.random().toString(36).slice(2, 6)}`,
        item_code: nextCode,
        item_name: cleanName,
        unit: r.unit || 'PCS',
        purchase_unit: r.purchase_unit || deriveDefaultPurchaseUnit(cleanName, r.unit || 'PCS'),
        conversion_qty: Math.max(1, Number(r.conversion_qty) || 1),
        warehouse_capacity: Math.max(0, Math.round(Number(r.warehouse_capacity) || 0)),
        min_purchase_qty: Math.max(1, Number(r.min_purchase_qty) || 1),
        opening_stock: Number(r.opening_stock || 0),
        current_stock: Number(r.opening_stock || 0),
        min_stock: Number(r.min_stock ?? 2),
        is_active: true
      };
      resultList.push(newItem);
      byName.set(cleanName, newItem);
      byCode.set(newItem.item_code, newItem);
      insertedCount += 1;
    }
  }

  return {
    items: normalizeStationeryItems(resultList),
    ledger: replaceExisting ? [] : existingLedger,
    insertedCount,
    updatedCount
  };
}

export function parseStationeryMovementImportRows(rawRows = [], settings = DEFAULT_OPS_SETTINGS) {
  const rows = [];
  const errors = [];
  (rawRows || []).forEach((raw, idx) => {
    const rowNo = idx + 2;
    const txDate = parseImportDateValue(getCellCI(raw, ['Tanggal', 'Date', 'Tgl', 'Transaction Date']));
    const txType = parseImportTxType(getCellCI(raw, ['Type', 'Tipe', 'Jenis', 'Jenis Transaksi', 'Tx Type']));
    const deptRaw = String(getCellCI(raw, ['Departemen', 'Dept', 'Department', 'Bagian', 'Unit Kerja']) || 'HR GA').trim();
    const deptCanonical = resolveCanonicalSloc(deptRaw, settings);
    const itemRef = String(getCellCI(raw, ['Item', 'Nama Item', 'Item Name', 'Nama Barang', 'Material']) || '').trim();
    const codeRef = String(getCellCI(raw, ['Kode Material', 'Kode', 'Item Code']) || '').trim();
    const qtyVal = Number(String(getCellCI(raw, ['Qty', 'Jumlah', 'Quantity']) || '').replace(/,/g, '.'));
    const unitVal = normText(getCellCI(raw, ['Satuan', 'Unit']) || '');
    const notes = String(getCellCI(raw, ['Keterangan', 'Notes', 'Catatan', 'Remark']) || '').trim();

    if (!txDate) {
      errors.push(`Baris ${rowNo}: Tanggal tidak valid.`);
      return;
    }
    if (!txType) {
      errors.push(`Baris ${rowNo}: Type harus Barang Masuk atau Barang Keluar.`);
      return;
    }
    if (!itemRef && !codeRef) {
      errors.push(`Baris ${rowNo}: Item wajib diisi.`);
      return;
    }
    if (!Number.isFinite(qtyVal) || qtyVal <= 0) {
      errors.push(`Baris ${rowNo}: Qty harus > 0.`);
      return;
    }

    rows.push({
      tx_date: txDate,
      tx_type: txType,
      department: deptCanonical,
      item_name: normText(itemRef),
      item_code: codeRef,
      qty: qtyVal,
      unit: unitVal,
      notes
    });
  });

  // Sort chronologically; on equal date process IN before OUT
  rows.sort((a, b) => {
    const d = a.tx_date.localeCompare(b.tx_date);
    if (d !== 0) return d;
    const rank = t => (t === 'IN' ? 0 : 1);
    return rank(a.tx_type) - rank(b.tx_type);
  });

  return { rows, errors };
}

export function importStationeryMovementsDataset({
  items = [],
  existingLedger = [],
  parsedRows = [],
  replaceLedger = false,
  autoSeedOpeningIfShort = true,
  createdBy = 'HR Admin',
  settings = DEFAULT_OPS_SETTINGS
}) {
  if (!parsedRows.length) {
    throw new Error('Tidak ada transaksi Stock Movement valid untuk diimport.');
  }

  let curItems = normalizeStationeryItems(items).map(it => ({
    ...it,
    current_stock: replaceLedger ? Number(it.opening_stock ?? 0) : Number(it.current_stock ?? 0)
  }));
  let curLedger = replaceLedger ? [] : [...existingLedger];

  const findItemIdx = (r) => {
    const cleanCode = normalizeMaterialCode(r.item_code || '', 0);
    const cleanName = normText(r.item_name);
    let idx = curItems.findIndex(it =>
      (cleanName && normText(it.item_name) === cleanName) ||
      (r.item_code && it.item_code === cleanCode)
    );
    if (idx === -1 && cleanName) {
      // Also allow partial/case-insensitive exact prefix or substring only on exact name normalized
      idx = curItems.findIndex(it => normText(it.item_name) === cleanName);
    }
    return idx;
  };

  let createdItemsCount = 0;
  let autoSeededCount = 0;
  const importedEntries = [];
  const createdItems = [];

  for (let i = 0; i < parsedRows.length; i++) {
    const r = parsedRows[i];
    let idx = findItemIdx(r);
    if (idx === -1) {
      const nextCode = /^\d{5}$/.test(String(r.item_code || '').trim())
        ? String(r.item_code).trim()
        : generateNextMaterialCode(curItems);
      const unit = r.unit || 'PCS';
      const newItem = {
        id: `atk-${nextCode}-${Math.random().toString(36).slice(2, 6)}`,
        item_code: nextCode,
        item_name: r.item_name || `ITEM ${nextCode}`,
        unit,
        purchase_unit: deriveDefaultPurchaseUnit(r.item_name || '', unit),
        conversion_qty: 1,
        warehouse_capacity: 0,
        min_purchase_qty: 1,
        opening_stock: 0,
        current_stock: 0,
        min_stock: 2,
        is_active: true
      };
      curItems.push(newItem);
      createdItems.push(newItem);
      createdItemsCount += 1;
      idx = curItems.length - 1;
    }

    const targetItem = curItems[idx];
    if (r.tx_type === 'OUT' && autoSeedOpeningIfShort && targetItem.current_stock < r.qty) {
      const shortfall = Number((r.qty - targetItem.current_stock).toFixed(2));
      curItems[idx] = {
        ...targetItem,
        opening_stock: Number((Number(targetItem.opening_stock || 0) + shortfall).toFixed(2)),
        current_stock: Number((Number(targetItem.current_stock || 0) + shortfall).toFixed(2))
      };
      autoSeededCount += 1;
    }

    const res = applyStationeryTransaction({
      items: curItems,
      ledger: curLedger,
      tx: {
        id: `mv-imp-${Date.now()}-${i + 1}-${Math.random().toString(36).slice(2, 6)}`,
        tx_date: r.tx_date,
        tx_type: r.tx_type,
        item_id: curItems[idx].id,
        item_code: curItems[idx].item_code,
        item_name: curItems[idx].item_name,
        qty: r.qty,
        sloc_raw: r.department,
        notes: r.notes,
        created_by: createdBy
      },
      settings
    });
    curItems = res.items;
    curLedger = res.ledger;
    importedEntries.push(res.entry);
  }

  return {
    items: curItems,
    ledger: curLedger,
    importedEntries,
    createdItems,
    createdItemsCount,
    autoSeededCount
  };
}

export function removeStationeryMaterialFromDataset({
  items = [],
  ledger = [],
  manualPlan = {},
  materialId = ''
} = {}) {
  const targetId = String(materialId || '').trim();
  const list = Array.isArray(items) ? items : [];
  const target = list.find(it => String(it?.id || '') === targetId) || null;
  if (!target) {
    throw new Error('Material ATK tidak ditemukan.');
  }
  const nextItems = normalizeStationeryItems(list.filter(it => String(it?.id || '') !== targetId));
  const rawLedger = Array.isArray(ledger) ? ledger : [];
  const removedMovements = rawLedger.filter(mv => String(mv?.item_id || '') === targetId);
  const nextLedger = rawLedger.filter(mv => String(mv?.item_id || '') !== targetId);
  const nextManualPlan = manualPlan && typeof manualPlan === 'object' ? { ...manualPlan } : {};
  const hadManualEntry = Object.prototype.hasOwnProperty.call(nextManualPlan, targetId);
  if (hadManualEntry) delete nextManualPlan[targetId];
  return {
    removedItem: target,
    items: nextItems,
    ledger: nextLedger,
    manualPlan: nextManualPlan,
    removedMovementCount: removedMovements.length,
    hadManualEntry
  };
}

export function generateOrderBarangNumber(txDate = '', existingOrderNos = []) {
  const dateDigits = String(txDate || new Date().toISOString().slice(0, 10))
    .replace(/\D/g, '')
    .slice(0, 8);
  const yyyymmdd = dateDigits.length === 8 ? dateDigits : new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const prefix = `OB-${yyyymmdd}-`;
  let maxSeq = 0;
  for (const raw of existingOrderNos || []) {
    const code = String(raw || '').trim().toUpperCase();
    if (code.startsWith(prefix)) {
      const seq = Number(code.slice(prefix.length).replace(/\D/g, ''));
      if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export function normalizeStationeryOrders({
  movements = [],
  drafts = [],
  settings = DEFAULT_OPS_SETTINGS
} = {}) {
  const explicitGroups = new Map();
  const legacyGroups = new Map();
  const usedOrderNos = new Set();

  for (const d of (Array.isArray(drafts) ? drafts : [])) {
    if (d?.order_no) usedOrderNos.add(String(d.order_no).trim().toUpperCase());
  }

  for (const mv of (Array.isArray(movements) ? movements : [])) {
    if (!mv) continue;
    const txDate = String(mv.tx_date || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
    const dept = resolveCanonicalSloc(mv.sloc_canonical || mv.sloc_raw || 'HR GA', settings);
    const explicitRef = String(mv.reference_no || '').trim();
    const isOrderRef = /^OB-\d{8}-\d+/i.test(explicitRef);

    if (isOrderRef) {
      const upperRef = explicitRef.toUpperCase();
      usedOrderNos.add(upperRef);
      if (!explicitGroups.has(upperRef)) {
        explicitGroups.set(upperRef, {
          key: upperRef,
          order_no: upperRef,
          tx_date: txDate,
          department: dept,
          status: 'posted',
          is_legacy: false,
          lines: [],
          created_by: mv.created_by || 'HR Admin',
          updated_at: mv.created_at || txDate
        });
      }
      explicitGroups.get(upperRef).lines.push(mv);
    } else {
      const legacyKey = `${txDate}|${dept}`;
      if (!legacyGroups.has(legacyKey)) {
        legacyGroups.set(legacyKey, {
          key: `legacy:${legacyKey}`,
          order_no: '',
          tx_date: txDate,
          department: dept,
          status: 'posted',
          is_legacy: true,
          lines: [],
          created_by: mv.created_by || 'HR Admin',
          updated_at: mv.created_at || txDate
        });
      }
      legacyGroups.get(legacyKey).lines.push(mv);
    }
  }

  // Deterministically assign OB-YYYYMMDD-NNN per date per department for legacy movements
  const sortedLegacy = [...legacyGroups.values()].sort((a, b) => {
    const dCmp = a.tx_date.localeCompare(b.tx_date);
    if (dCmp !== 0) return dCmp;
    return a.department.localeCompare(b.department);
  });
  for (const grp of sortedLegacy) {
    const orderNo = generateOrderBarangNumber(grp.tx_date, [...usedOrderNos]);
    usedOrderNos.add(orderNo);
    grp.order_no = orderNo;
  }

  const finalizeGroup = (grp, isDraft = false) => {
    const lines = Array.isArray(grp.lines) ? grp.lines : [];
    const types = new Set(lines.map(l => normText(l.tx_type || grp.tx_type || 'OUT')).filter(Boolean));
    const txType = types.size === 1 ? [...types][0] : (types.size > 1 ? 'MIXED' : normText(grp.tx_type || 'OUT'));
    return {
      id: grp.id || grp.order_no,
      key: grp.key || grp.order_no,
      order_no: grp.order_no,
      tx_date: String(grp.tx_date || '').slice(0, 10),
      department: resolveCanonicalSloc(grp.department || 'HR GA', settings),
      tx_type: txType,
      item_count: lines.length,
      total_qty: lines.reduce((sum, l) => sum + Math.abs(Number(l.qty || 0)), 0),
      status: isDraft ? 'draft' : 'posted',
      is_legacy: Boolean(grp.is_legacy),
      lines,
      created_by: grp.created_by || 'HR Admin',
      updated_at: grp.updated_at || grp.tx_date || ''
    };
  };

  const draftOrders = (Array.isArray(drafts) ? drafts : [])
    .filter(d => d && Array.isArray(d.lines))
    .map(d => {
      const orderNo = String(d.order_no || '').trim().toUpperCase() || generateOrderBarangNumber(d.tx_date, [...usedOrderNos]);
      usedOrderNos.add(orderNo);
      return finalizeGroup({ ...d, order_no: orderNo, key: `draft:${d.id || orderNo}` }, true);
    });

  const postedOrders = [
    ...[...explicitGroups.values()].map(g => finalizeGroup(g, false)),
    ...sortedLegacy.map(g => finalizeGroup(g, false))
  ];

  return [...draftOrders, ...postedOrders].sort((a, b) => {
    const dCmp = String(b.tx_date || '').localeCompare(String(a.tx_date || ''));
    if (dCmp !== 0) return dCmp;
    if (a.status !== b.status) return a.status === 'draft' ? -1 : 1;
    return String(b.order_no || '').localeCompare(String(a.order_no || ''));
  });
}

export function filterStationeryOrders(orders = [], query = '') {
  const cleanQ = String(query || '').trim().toLowerCase();
  if (!cleanQ) return [...(orders || [])];
  const tokens = cleanQ.split(/\s+/).filter(Boolean);
  return (orders || []).filter(ord => {
    const lineText = (ord.lines || [])
      .map(l => `${l.item_code || ''} ${l.item_name || ''} ${l.notes || ''} ${l.tx_type || ''} ${l.sloc_raw || ''} ${l.sloc_canonical || ''}`)
      .join(' ');
    const hay = [
      ord.order_no,
      ord.tx_date,
      ord.department,
      ord.item_count,
      ord.status,
      ord.tx_type,
      ord.created_by,
      lineText
    ].map(v => String(v ?? '').toLowerCase()).join(' ');
    return tokens.every(tok => hay.includes(tok));
  });
}

export function flattenStationeryOrderLines(orders = [], settings = DEFAULT_OPS_SETTINGS) {
  const flat = [];
  for (const ord of (Array.isArray(orders) ? orders : [])) {
    if (!ord) continue;
    const ordStatus = ord.status === 'draft' ? 'draft' : 'posted';
    const ordDept = resolveCanonicalSloc(ord.department || 'HR GA', settings);
    const ordDate = String(ord.tx_date || '').slice(0, 10);
    for (let idx = 0; idx < (ord.lines || []).length; idx++) {
      const l = ord.lines[idx];
      if (!l) continue;
      const lineType = normText(l.tx_type || ord.tx_type || 'OUT');
      const typeLabel = lineType === 'IN'
        ? 'Barang Masuk'
        : (lineType === 'ADJUSTMENT' ? 'Penyesuaian' : 'Barang Keluar');
      const dept = resolveCanonicalSloc(l.sloc_canonical || l.sloc_raw || ordDept, settings);
      flat.push({
        id: l.id || `${ord.key}-line-${idx + 1}`,
        order_key: ord.key,
        order_no: ord.order_no,
        tx_date: String(l.tx_date || ordDate).slice(0, 10),
        tx_type: lineType,
        type_label: typeLabel,
        department: dept,
        sloc_raw: String(l.sloc_raw || l.sloc_canonical || dept).trim(),
        item_id: l.item_id || '',
        item_code: String(l.item_code || '').trim(),
        item_name: String(l.item_name || '-').trim(),
        qty: Math.abs(Number(l.qty || 0)),
        unit: String(l.unit || '-').trim() || '-',
        notes: String(l.notes || '').trim(),
        status: ordStatus
      });
    }
  }
  return flat.sort((a, b) => {
    const dCmp = String(b.tx_date || '').localeCompare(String(a.tx_date || ''));
    if (dCmp !== 0) return dCmp;
    if (a.status !== b.status) return a.status === 'draft' ? -1 : 1;
    const oCmp = String(b.order_no || '').localeCompare(String(a.order_no || ''));
    if (oCmp !== 0) return oCmp;
    return String(a.item_name || '').localeCompare(String(b.item_name || ''));
  });
}

export function filterStationeryOrderLines(lines = [], query = '') {
  const cleanQ = String(query || '').trim().toLowerCase();
  if (!cleanQ) return [...(lines || [])];
  const tokens = cleanQ.split(/\s+/).filter(Boolean);
  return (lines || []).filter(ln => {
    const hay = [
      ln.tx_date,
      ln.type_label,
      ln.tx_type,
      ln.department,
      ln.sloc_raw,
      ln.item_name,
      ln.item_code,
      ln.qty,
      ln.unit,
      ln.notes,
      ln.status,
      ln.order_no
    ].map(v => String(v ?? '').toLowerCase()).join(' ');
    return tokens.every(tok => hay.includes(tok));
  });
}

export function reversePostedOrderStockEffect({
  items = [],
  ledger = [],
  order = {},
  settings = DEFAULT_OPS_SETTINGS
} = {}) {
  if (!order || order.status !== 'posted' || !Array.isArray(order.lines) || !order.lines.length) {
    throw new Error('Order tidak dalam status posted atau tidak memiliki item.');
  }

  const lineIdSet = new Set(order.lines.map(l => String(l.id || '')).filter(Boolean));
  const curItems = normalizeStationeryItems(items).map(it => ({ ...it }));
  const itemUpdatesMap = new Map();

  for (const line of order.lines) {
    const itemIdx = curItems.findIndex(it =>
      (line.item_id && String(it.id) === String(line.item_id)) ||
      (line.item_code && normText(it.item_code) === normText(line.item_code)) ||
      (line.item_name && normText(it.item_name) === normText(line.item_name))
    );
    if (itemIdx < 0) continue;

    const target = curItems[itemIdx];
    const txType = normText(line.tx_type || 'OUT');
    const qtyVal = Math.abs(Number(line.qty || 0));
    let reverseDelta = 0;
    if (txType === 'IN') reverseDelta = -qtyVal;
    else if (txType === 'OUT') reverseDelta = qtyVal;
    else if (txType === 'ADJUSTMENT') reverseDelta = -Number(line.qty || 0);

    const nextStock = Math.round((Number(target.current_stock || 0) + reverseDelta) * 100) / 100;
    if (nextStock < 0) {
      throw new Error(
        `Unpost ditolak: stok "${target.item_name}" sudah terpakai (sisa ${target.current_stock} ${target.unit}, butuh dikembalikan ${qtyVal} ${target.unit}).`
      );
    }
    curItems[itemIdx] = { ...target, current_stock: nextStock };
    itemUpdatesMap.set(target.id, { id: target.id, current_stock: nextStock });
  }

  const nextLedger = (ledger || []).filter(mv => !lineIdSet.has(String(mv?.id || '')));
  const firstType = normText(order.lines[0]?.tx_type || 'OUT');
  const draftType = firstType === 'IN' ? 'IN' : 'OUT';
  const draftOrder = {
    id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    order_no: order.order_no,
    tx_date: String(order.tx_date || new Date().toISOString().slice(0, 10)).slice(0, 10),
    department: resolveCanonicalSloc(order.department || 'HR GA', settings),
    tx_type: draftType,
    status: 'draft',
    lines: order.lines.map(l => ({
      item_id: l.item_id,
      item_code: l.item_code,
      item_name: l.item_name,
      qty: Math.abs(Number(l.qty || 0)),
      unit: l.unit,
      tx_type: normText(l.tx_type || draftType),
      notes: String(l.notes || '').trim()
    })),
    created_by: order.created_by || 'HR Admin',
    updated_at: new Date().toISOString()
  };

  return {
    items: curItems,
    ledger: nextLedger,
    removedMovementIds: [...lineIdSet],
    itemUpdates: [...itemUpdatesMap.values()],
    draftOrder
  };
}

export function normalizeStationeryPrRecords(records = []) {
  const list = Array.isArray(records) ? records : [];
  return list
    .filter(r => r && typeof r === 'object')
    .map(r => {
      const status = String(r.status || '').trim().toLowerCase() === 'posted' ? 'posted' : 'draft';
      const snapshotRows = Array.isArray(r.snapshotRows)
        ? r.snapshotRows.map((row, idx) => ({
            id: String(row?.id || ''),
            priority: Number(row?.priority ?? row?.rank) || (idx + 1),
            favRank: Number(row?.favRank ?? row?.rank) || (idx + 1),
            item_code: normalizeMaterialCode(row?.item_code || ''),
            item_name: String(row?.item_name || '').trim(),
            currentStock: Number(row?.currentStock ?? 0),
            periodRequirement: Number(row?.periodRequirement ?? 0),
            minStock: Number(row?.minStock ?? 0),
            warehouseCapacity: Number(row?.warehouseCapacity ?? 0),
            unit: String(row?.unit || '').trim(),
            conversionQty: Math.max(1, Number(row?.conversionQty) || 1),
            suggestedPurchaseQty: Number(row?.suggestedPurchaseQty ?? 0),
            purchaseUnit: String(row?.purchaseUnit || row?.unit || '').trim(),
            frequency: String(row?.frequency || '').trim(),
            frequencyMultiplier: Number(row?.frequencyMultiplier || 1),
            decisionQty: row?.decisionQty !== undefined && row?.decisionQty !== null ? String(row.decisionQty) : '0',
            convertedDecisionQty: row?.convertedDecisionQty !== undefined && row?.convertedDecisionQty !== null ? row.convertedDecisionQty : '',
            isDecisionAdjusted: Boolean(row?.isDecisionAdjusted),
            isManualAdded: Boolean(row?.isManualAdded),
            note: String(row?.note || '')
          }))
        : [];
      const buyItemCount = snapshotRows.length
        ? snapshotRows.filter(row => row.decisionQty !== '' && Number(row.decisionQty) > 0).length
        : Number(r.buyItemCount || 0);
      const attachedItemCount = snapshotRows.length
        ? snapshotRows.length
        : Number(r.attachedItemCount || 0);
      return {
        ...r,
        id: String(r.id || '').trim() || `pr-draft-${Date.now()}`,
        draftCode: String(r.draftCode || '').trim() || 'PR-DRAFT',
        title: String(r.title || 'Purchase Requisition ATK').trim(),
        purchasePeriod: ['1w', '2w', '1m'].includes(r.purchasePeriod) ? r.purchasePeriod : '1w',
        periodLabel: String(r.periodLabel || '').trim(),
        dateRangeLabel: String(r.dateRangeLabel || '').trim(),
        requirementColumnLabel: String(r.requirementColumnLabel || '').trim(),
        docDate: String(r.docDate || '').slice(0, 10),
        manualItemIds: Array.isArray(r.manualItemIds) ? r.manualItemIds.map(id => String(id)) : [],
        rowOverrides: r.rowOverrides && typeof r.rowOverrides === 'object' ? structuredClone(r.rowOverrides) : {},
        snapshotRows,
        buyItemCount,
        attachedItemCount,
        status,
        postedAt: String(r.postedAt || '').trim(),
        postedBy: String(r.postedBy || '').trim(),
        createdAt: String(r.createdAt || '').trim(),
        updatedAt: String(r.updatedAt || r.postedAt || r.docDate || '').trim()
      };
    })
    .sort((a, b) => {
      const timeA = String(a.updatedAt || a.postedAt || a.docDate || '');
      const timeB = String(b.updatedAt || b.postedAt || b.docDate || '');
      const tCmp = timeB.localeCompare(timeA);
      if (tCmp !== 0) return tCmp;
      if (a.status !== b.status) return a.status === 'draft' ? -1 : 1;
      return String(b.draftCode || '').localeCompare(String(a.draftCode || ''));
    });
}

export function buildPostedPrRecord({
  draft = {},
  reqRows = [],
  periodWindow = {},
  postedBy = '',
  nowIso = new Date().toISOString()
} = {}) {
  const snapshotRows = (Array.isArray(reqRows) ? reqRows : []).map((r, idx) => ({
    id: String(r.id || ''),
    priority: Number(r.priority ?? r.rank) || (idx + 1),
    favRank: Number(r.favRank ?? r.rank) || (idx + 1),
    item_code: normalizeMaterialCode(r.item_code || ''),
    item_name: String(r.item_name || '').trim(),
    currentStock: Number(r.currentStock ?? 0),
    periodRequirement: Number(r.periodRequirement ?? 0),
    minStock: Number(r.minStock ?? 0),
    warehouseCapacity: Number(r.warehouseCapacity ?? 0),
    unit: String(r.unit || '').trim(),
    conversionQty: Math.max(1, Number(r.conversionQty) || 1),
    suggestedPurchaseQty: Number(r.suggestedPurchaseQty ?? 0),
    purchaseUnit: String(r.purchaseUnit || r.unit || '').trim(),
    frequency: String(r.frequency || '').trim(),
    frequencyMultiplier: Number(r.frequencyMultiplier || 1),
    decisionQty: r.decisionQty !== undefined && r.decisionQty !== null ? String(r.decisionQty) : '0',
    convertedDecisionQty: r.convertedDecisionQty !== undefined && r.convertedDecisionQty !== null ? r.convertedDecisionQty : '',
    isDecisionAdjusted: Boolean(r.isDecisionAdjusted),
    isManualAdded: Boolean(r.isManualAdded),
    note: String(r.note || '')
  }));
  const buyItemCount = snapshotRows.filter(r => r.decisionQty !== '' && Number(r.decisionQty) > 0).length;
  return {
    ...draft,
    id: String(draft.id || '').trim() || `pr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    draftCode: String(draft.draftCode || '').trim() || 'PR-DRAFT',
    title: String(draft.title || 'Purchase Requisition ATK').trim(),
    purchasePeriod: draft.purchasePeriod || '1w',
    periodLabel: String(periodWindow.periodLabel || draft.periodLabel || '').trim(),
    dateRangeLabel: String(periodWindow.dateRangeLabel || draft.dateRangeLabel || '').trim(),
    requirementColumnLabel: String(periodWindow.requirementColumnLabel || draft.requirementColumnLabel || '').trim(),
    docDate: String(draft.docDate || nowIso.slice(0, 10)).slice(0, 10),
    manualItemIds: [...(Array.isArray(draft.manualItemIds) ? draft.manualItemIds : [])],
    rowOverrides: structuredClone(draft.rowOverrides || {}),
    snapshotRows,
    buyItemCount,
    attachedItemCount: snapshotRows.length,
    status: 'posted',
    postedAt: nowIso,
    postedBy: String(postedBy || '').trim() || 'HR Admin',
    createdAt: draft.createdAt || nowIso,
    updatedAt: nowIso
  };
}

export function unpostPrRecord(record = {}, { nowIso = new Date().toISOString() } = {}) {
  if (!record || typeof record !== 'object') {
    throw new Error('Data Purchase Requisition tidak ditemukan.');
  }
  const nextOverrides = record.rowOverrides && typeof record.rowOverrides === 'object'
    ? structuredClone(record.rowOverrides)
    : {};
  const nextManualIds = new Set(Array.isArray(record.manualItemIds) ? record.manualItemIds.map(id => String(id)) : []);

  if (Array.isArray(record.snapshotRows)) {
    for (const row of record.snapshotRows) {
      const id = String(row?.id || '').trim();
      if (!id) continue;
      if (row.isManualAdded) nextManualIds.add(id);
      if (row.isDecisionAdjusted || (nextOverrides[id] && nextOverrides[id].decisionQty !== undefined)) {
        nextOverrides[id] = {
          ...(nextOverrides[id] || {}),
          decisionQty: row.decisionQty !== undefined && row.decisionQty !== null ? String(row.decisionQty) : ''
        };
      }
    }
  }

  return {
    ...record,
    status: 'draft',
    manualItemIds: [...nextManualIds],
    rowOverrides: nextOverrides,
    snapshotRows: [],
    postedAt: '',
    postedBy: '',
    updatedAt: nowIso
  };
}

export function filterStationeryPrRecords(records = [], query = '') {
  const cleanQ = String(query || '').trim().toLowerCase();
  if (!cleanQ) return [...(records || [])];
  const tokens = cleanQ.split(/\s+/).filter(Boolean);
  return (records || []).filter(rec => {
    const itemText = (rec.snapshotRows || [])
      .map(r => `${r.item_code || ''} ${r.item_name || ''}`)
      .join(' ');
    const hay = [
      rec.draftCode,
      rec.title,
      rec.docDate,
      rec.periodLabel,
      rec.dateRangeLabel,
      rec.status,
      rec.postedBy,
      rec.preparedBy?.name,
      rec.buyItemCount,
      rec.attachedItemCount,
      itemText
    ].map(v => String(v ?? '').toLowerCase()).join(' ');
    return tokens.every(tok => hay.includes(tok));
  });
}

export function deleteStationeryOrderFromDataset({
  items = [],
  ledger = [],
  drafts = [],
  order = {}
} = {}) {
  if (!order || typeof order !== 'object' || !order.order_no) {
    throw new Error('Data Order Barang tidak ditemukan.');
  }
  if (order.status !== 'draft') {
    throw new Error('Order Barang berstatus posted tidak dapat dihapus. Lakukan Unpost terlebih dahulu.');
  }
  const orderNoKey = String(order.order_no || '');
  const nextDrafts = (Array.isArray(drafts) ? drafts : []).filter(d =>
    String(d?.order_no || '') !== orderNoKey && String(d?.id || '') !== String(order.id || '')
  );

  return {
    status: 'draft',
    items: normalizeStationeryItems(items),
    ledger: Array.isArray(ledger) ? [...ledger] : [],
    drafts: nextDrafts,
    removedMovementIds: [],
    itemUpdates: []
  };
}
