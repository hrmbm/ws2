// Operational Attendance Views: Upload Center, Calendar & Holidays, Directory Delta, Annual Leave
import {
  compactNik,
  normKey,
  computeSimpleHashHex,
  computeFileSha256Hex,
  parseAttendanceWorkbookWithAudit,
  buildAttendanceBatchResult,
  detectAttendanceWorkbookSource,
  resolveAttendanceEmployeeFallback,
  computeEmployeeDirectoryDelta,
  parseCutiSpreadsheetRows,
  getIndonesianNationalHolidaysPreset,
  parseHolidayImportRows,
  shiftIsoDate,
  normalizeLeaveDateEntries,
  normalizeLeaveDbStatus,
  normalizeUuidOrNull,
  computeOneYearLeaveEligibility,
  reconcileAnnualLeaveRecords,
  parseHrmsLeavePullRows,
  isAutoDayOffEvent,
  normalizeStaffAttendanceCode
} from '../attendance-logic.js?v=20261124-hrga-workspace-22';
import {
  parseEmployeeWorksheetAoa,
  paginateRows,
  normalizeCompanyEntity,
  getLocalTodayIso,
  getLocalCurrentMonthKey,
  isEmployeeActive,
  formatDmyDash
} from '../workspace-logic.js?v=20261124-hrga-workspace-22';
import {
  formatAppError,
  enhanceSearchableSelect,
  renderChunkedRows
} from '../common.js?v=20261124-hrga-workspace-22';
import {
  HRMS_DEFAULT_WEB_APP_URL,
  normalizeHrmsConnectorConfig,
  hasCompleteHrmsConnectorConfig,
  callHrmsCloudRelayEndpoint,
  warmHrmsCloudRelay,
  canUserPostToHrms,
  buildHrmsLeavePostPayload
} from '../hrms-sync-logic.js?v=20261124-hrga-workspace-22';
import {
  recordWorkspaceActivity
} from '../activity-log.js?v=20261124-hrga-workspace-22';
import {
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
} from '../config.js?v=20261124-hrga-workspace-22';
import {
  isConfigured as isSupabaseConfigured
} from '../supabase.js?v=20261124-hrga-workspace-22';
import {
  loadOpsState,
  invalidateOpsDomain,
  invalidateOpsStateCache,
  invalidateStaffRpcCaches,
  syncOpsStateCache,
  saveDemoOpsState,
  readStoredDemoHrmsConfig,
  ensureLiveEmployeesLoaded,
  getAllKnownEmployees,
  getStaffEmployeesList,
  renderBatchStatusBadge,
  chunkPunchesByEmpDate,
  buildOpsPaginationHtml,
  bindOpsPagination,
  loadXlsx,
  esc,
  showInlineBanner,
  safeRpcCall,
  isMissingOpsRpcError,
  isEmployeeExcludedFromAttendance
} from './ops-core.js?v=20261124-hrga-workspace-22';

export async function submitAttendanceBatch({
  ctx,
  state,
  employees = [],
  filename = 'upload.xlsx',
  sourceType = 'laporan_absensi_sync',
  rawPunches = [],
  fileHash = '',
  parseAudit = null,
  fetchScopeFn = null,
  onProgress = null
}) {
  const parsedDates = rawPunches.map(p => p.work_date).filter(Boolean).sort();
  const minDate = parsedDates[0] || '';
  const maxDate = parsedDates[parsedDates.length - 1] || '';
  const resolvedFileHash = fileHash || computeSimpleHashHex(`${filename}|${JSON.stringify(rawPunches)}`);
  const baseReconciliation = {
    sheetName: parseAudit?.sheetName || '',
    headerRowIndex: Number.isInteger(parseAudit?.headerRowIndex) ? parseAudit.headerRowIndex : null,
    physicalRowCount: Number(parseAudit?.physicalRowCount ?? rawPunches.length),
    dataRowCount: Number(parseAudit?.dataRowCount ?? rawPunches.length),
    parsedValidCount: rawPunches.length,
    rejectedRowCount: Number(parseAudit?.rejectedRows?.length || 0),
    rejectedRows: Array.isArray(parseAudit?.rejectedRows) ? parseAudit.rejectedRows.slice(0, 50) : [],
    legendSkippedCount: Number(parseAudit?.skippedLegendRows?.length || 0),
    warnings: Array.isArray(parseAudit?.warnings) ? parseAudit.warnings : []
  };

  if (!ctx.isDemoMode && typeof ctx.supabase?.rpc === 'function') {
    const batchId = `batch-${computeSimpleHashHex(`${filename}|${resolvedFileHash}|${Date.now()}|${rawPunches.length}`)}`;
    const punchChunks = chunkPunchesByEmpDate(rawPunches, 1200);
    let usedBackendIngest = false;
    let batchInsertedOnServer = false;
    let totalAccepted = 0;
    let totalUpdated = 0;
    let totalDuplicates = 0;
    let totalHrLocked = 0;
    let totalExceptions = 0;
    let totalServerRejected = 0;
    let totalLegendSkipped = 0;
    const serverRejectedSamples = [];
    let finalBatch = null;

    for (let ci = 0; ci < punchChunks.length; ci++) {
      if (punchChunks.length > 1 && typeof onProgress === 'function') {
        onProgress(ci + 1, punchChunks.length);
      }
      const chunkPayload = punchChunks[ci].map(p => {
        const cleanRawPayload = p.raw_payload && typeof p.raw_payload === 'object' ? { ...p.raw_payload } : {};
        delete cleanRawPayload._source;
        delete cleanRawPayload.sourceRows;
        return {
          sheet_name: p.sheet_name || p.raw_payload?._source?.sheetName || parseAudit?.sheetName || '',
          excel_row: p.excel_row || p.raw_payload?._source?.excelRow || null,
          employee_no: p.employee_no || p.machine_pin || '',
          machine_pin: p.machine_pin || '',
          employee_name: p.employee_name || '',
          work_date: p.work_date || '',
          punch_time: p.punch_time || '',
          direction: p.direction || '',
          check_in: p.check_in || '',
          check_out: p.check_out || '',
          raw_code: p.raw_code || '',
          source_status: p.source_status || '',
          department: p.department || '',
          home_base: p.home_base || '',
          position: p.position || '',
          raw_payload: cleanRawPayload
        };
      });

      let rpcRes = null;
      let thrownErr = null;
      try {
        rpcRes = await ctx.supabase.rpc('ingest_attendance_batch_rpc', {
          p_batch: {
            id: batchId,
            source_type: sourceType,
            filename,
            file_hash: resolvedFileHash,
            period_start: minDate || null,
            period_end: maxDate || null,
            row_count: rawPunches.length,
            append_chunk: ci > 0,
            has_more_chunks: ci < punchChunks.length - 1,
            ...(ci === 0 ? { reconciliation: baseReconciliation } : {})
          },
          p_punches: chunkPayload
        });
      } catch (err) {
        thrownErr = err;
      }

      if (!thrownErr && !rpcRes?.error && rpcRes?.data?.ok) {
        usedBackendIngest = true;
        batchInsertedOnServer = true;
        finalBatch = rpcRes.data.batch || finalBatch;
        totalAccepted += Number(rpcRes.data.acceptedCount || 0);
        totalUpdated += Number(rpcRes.data.updatedCount || 0);
        totalDuplicates += Number(rpcRes.data.duplicateCount || 0);
        totalHrLocked += Number(rpcRes.data.hrLockedSkippedCount || 0);
        totalExceptions += Number(rpcRes.data.exceptionCount || 0);
        totalServerRejected += Number(rpcRes.data.rejectedCount || 0);
        totalLegendSkipped += Number(rpcRes.data.legendSkippedCount || 0);
        if (Array.isArray(rpcRes.data.rejectedRows) && rpcRes.data.rejectedRows.length) {
          serverRejectedSamples.push(...rpcRes.data.rejectedRows);
        }
      } else if (ci === 0 && !thrownErr && isMissingOpsRpcError(rpcRes?.error)) {
        usedBackendIngest = false;
        break;
      } else {
        const errObj = thrownErr || rpcRes?.error || { message: 'RPC error' };
        const errText = formatAppError(errObj);
        const failDetail = `Chunk ${ci + 1}/${punchChunks.length} gagal: ${errText}`;
        if (batchInsertedOnServer || ci > 0) {
          await safeRpcCall(ctx.supabase, 'fail_attendance_batch_rpc', {
            p_batch_id: batchId,
            p_error: failDetail
          });
        }
        return {
          ok: false,
          mode: 'server',
          batchId,
          failedChunkIndex: ci,
          totalChunks: punchChunks.length,
          errorMessage: `Gagal memproses batch di server (${failDetail})`
        };
      }
    }

    if (usedBackendIngest) {
      const totalRejected = baseReconciliation.rejectedRowCount + totalServerRejected;
      return {
        ok: true,
        mode: 'server',
        batch: finalBatch,
        acceptedCount: totalAccepted,
        updatedCount: totalUpdated,
        duplicateCount: totalDuplicates,
        hrLockedSkippedCount: totalHrLocked,
        exceptionCount: totalExceptions,
        rejectedCount: totalRejected,
        reconciliation: {
          ...baseReconciliation,
          serverRejectedCount: totalServerRejected,
          serverLegendSkippedCount: totalLegendSkipped,
          rejectedRowCount: totalRejected,
          rejectedRows: [...baseReconciliation.rejectedRows, ...serverRejectedSamples].slice(0, 50),
          acceptedCount: totalAccepted,
          updatedCount: totalUpdated,
          duplicateCount: totalDuplicates,
          hrLockedSkippedCount: totalHrLocked,
          exceptionCount: totalExceptions
        }
      };
    }
  }

  const scopeData = typeof fetchScopeFn === 'function'
    ? await fetchScopeFn(minDate, maxDate)
    : { scopeEvents: state.rawEvents || [], scopeReviews: state.staffReviews || [], identityAliases: [] };

  const result = buildAttendanceBatchResult({
    filename,
    sourceType,
    rawPunches,
    fileHash: resolvedFileHash,
    parseAudit,
    existingEvents: scopeData.scopeEvents || [],
    existingReviews: scopeData.scopeReviews || [],
    employees,
    identityAliases: scopeData.identityAliases || [],
    settings: state.settings
  });

  if (ctx.isDemoMode) {
    return { ok: true, mode: 'demo', result };
  }

  const touchedEvents = [...result.accepted, ...result.updated];
  const isResolvedAttendanceRow = u => {
    if (!u || u.is_exception) return false;
    if (u.check_in && u.check_out) return true;
    if (isAutoDayOffEvent(u)) return true;
    const normCode = normalizeStaffAttendanceCode(u.source_status || u.raw_code || '', { isReholz: u.source_type === 'radin_xlsx' });
    return ['S', 'I', 'A', 'CT', 'CI', 'PC', 'L', 'OFF', 'DS'].includes(normCode);
  };
  const completedKeys = touchedEvents
    .filter(isResolvedAttendanceRow)
    .map(u => ({ employee_no: u.employee_no, work_date: u.work_date }));

  let usedRpc = false;
  if (typeof ctx.supabase.rpc === 'function') {
    const chunkSize = 1200;
    if (!touchedEvents.length) {
      const rpcRes = await ctx.supabase.rpc('upsert_attendance_batch_rpc', {
        p_batch: result.batch,
        p_events: [],
        p_completed_keys: []
      });
      if (!rpcRes?.error) {
        usedRpc = true;
      } else if (!isMissingOpsRpcError(rpcRes.error)) {
        return {
          ok: false,
          mode: 'fallback-rpc',
          errorMessage: `Gagal menyimpan batch absensi: ${formatAppError(rpcRes.error)}`
        };
      }
    } else {
      for (let i = 0; i < touchedEvents.length; i += chunkSize) {
        const evChunk = touchedEvents.slice(i, i + chunkSize);
        const rpcRes = await ctx.supabase.rpc('upsert_attendance_batch_rpc', {
          p_batch: result.batch,
          p_events: evChunk,
          p_completed_keys: i === 0 ? completedKeys : []
        });
        if (!rpcRes?.error) {
          usedRpc = true;
        } else if (isMissingOpsRpcError(rpcRes.error)) {
          usedRpc = false;
          break;
        } else {
          return {
            ok: false,
            mode: 'fallback-rpc',
            errorMessage: `Gagal menyimpan log absensi batch: ${formatAppError(rpcRes.error)}`
          };
        }
      }
    }
  }

  if (!usedRpc) {
    const { reconciliation: _rec, error_message: _errMsg, ...legacyBatch } = result.batch;
    const { error: batErr } = await ctx.supabase.from('attendance_upload_batches').insert(legacyBatch);
    if (batErr) {
      return {
        ok: false,
        mode: 'rest',
        errorMessage: `Gagal menyimpan batch absensi: ${formatAppError(batErr)}`
      };
    }
    if (result.accepted.length) {
      for (let i = 0; i < result.accepted.length; i += 200) {
        const chunk = result.accepted.slice(i, i + 200);
        const evQuery = ctx.supabase.from('attendance_raw_events');
        const { error: evErr } = typeof evQuery.upsert === 'function'
          ? await evQuery.upsert(chunk, { onConflict: 'id' })
          : await evQuery.insert(chunk);
        if (evErr) {
          return {
            ok: false,
            mode: 'rest',
            errorMessage: `Batch tersimpan, namun sebagian log baru gagal disimpan: ${formatAppError(evErr)}`
          };
        }
      }
    }
    if (result.updated.length) {
      for (let i = 0; i < result.updated.length; i += 20) {
        const chunk = result.updated.slice(i, i + 20);
        const chunkRes = await Promise.all(
          chunk.map(u =>
            ctx.supabase.from('attendance_raw_events').update({
              batch_id: result.batch.id,
              employee_no: u.employee_no,
              employee_name: u.employee_name,
              check_in: u.check_in,
              check_out: u.check_out,
              raw_code: u.raw_code,
              source_status: u.source_status,
              fingerprint: u.fingerprint,
              raw_payload: u.raw_payload,
              is_exception: Boolean(u.is_exception),
              exception_reason: u.exception_reason || null
            }).eq('id', u.id)
          )
        );
        const firstErr = chunkRes.find(r => r?.error)?.error;
        if (firstErr) {
          return {
            ok: false,
            mode: 'rest',
            errorMessage: `Batch tersimpan, namun sebagian pembaruan lanjutan gagal disimpan: ${formatAppError(firstErr)}`
          };
        }
        const completedChunk = chunk.filter(isResolvedAttendanceRow);
        if (completedChunk.length) {
          try {
            await Promise.all(
              completedChunk.map(u =>
                ctx.supabase
                  .from('staff_attendance_reviews')
                  .delete()
                  .eq('employee_no', u.employee_no)
                  .eq('work_date', u.work_date)
                  .eq('is_confirmed', false)
              )
            );
          } catch {}
        }
      }
    }
    const completedAccepted = result.accepted.filter(isResolvedAttendanceRow);
    if (completedAccepted.length) {
      for (let i = 0; i < completedAccepted.length; i += 20) {
        const chunk = completedAccepted.slice(i, i + 20);
        try {
          await Promise.all(
            chunk.map(u =>
              ctx.supabase
                .from('staff_attendance_reviews')
                .delete()
                .eq('employee_no', u.employee_no)
                .eq('work_date', u.work_date)
                .eq('is_confirmed', false)
            )
          );
        } catch {}
      }
    }
  }

  return { ok: true, mode: usedRpc ? 'fallback-rpc' : 'rest', result };
}

export async function renderAttendanceUploadView(host, ctx) {
  const state = await loadOpsState(ctx, false, { domain: 'attendance_upload' });
  const employees = getAllKnownEmployees(ctx);
  const exceptions = (state.rawEvents || []).filter(e => e.is_exception);
  const hasRawStats = Boolean(state.rawEventStats && typeof state.rawEventStats === 'object');
  const totalSavedEvents = hasRawStats
    ? Number(state.rawEventStats.rawEventCount || 0)
    : (state.rawEvents || []).length;
  const readyRecapCount = hasRawStats
    ? Number(state.rawEventStats.readyEventCount || 0)
    : (state.rawEvents || []).filter(e => !e.is_exception).length;

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Attendance Upload Center</h2>
          </div>
          <div class="ops-actions">
            ${ctx.isDemoMode ? '<button type="button" class="btn btn-secondary" id="ops-att-demo-sample">Simulasi Upload Ulang (Dedup Check)</button>' : ''}
          </div>
        </div>
        <div class="ops-form-grid">
          <label class="ops-field">
            <span>Sumber File Absensi</span>
            <select id="ops-upload-source" class="input">
              <option value="auto" selected>Auto-Detect Kolom File</option>
              <option value="laporan_absensi_sync">Laporan Absensi Sync (.xlsx)</option>
              <option value="mitra_transaksi">1. Laporan Transaksi (.xls / .xlsx)</option>
              <option value="mitra_presensi">2. Data Presensi Mesin (.xls / .xlsx)</option>
              <option value="radin_xlsx">3. Karyawan Radin Export (.xlsx)</option>
            </select>
          </label>
          <label class="ops-field">
            <span>Pilih File Absensi</span>
            <input id="ops-upload-file" type="file" accept=".xls,.xlsx,.csv" class="input">
          </label>
          <div class="ops-field ops-field-end">
            <button type="button" class="btn btn-primary" id="ops-upload-run">Proses &amp; Simpan Batch</button>
          </div>
        </div>
      </div>

      <div class="kpi-grid ops-kpi-4">
        <div class="card kpi-card"><div class="kpi-label">Batch Terproses</div><div class="kpi-val">${(state.uploadBatches || []).length}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Total Log Tersimpan</div><div class="kpi-val">${totalSavedEvents}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Log Siap Rekap</div><div class="kpi-val">${readyRecapCount}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Antrean Pengecualian</div><div class="kpi-val ${exceptions.length ? 'text-danger' : ''}">${exceptions.length}</div></div>
      </div>

      <div class="card ops-card">
        <h3>Riwayat Batch Upload</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Waktu Upload</th>
                <th>Nama File</th>
                <th>Sumber</th>
                <th>Rentang Tanggal</th>
                <th class="num">Baris Sumber</th>
                <th class="num">Baru / Update</th>
                <th class="num">Duplikat</th>
                <th class="num">Pengecualian</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody id="ops-att-batch-tbody"></tbody>
          </table>
        </div>
      </div>

      <div class="card ops-card">
        <h3>Exception Queue (NIK Tidak Dikenal / Anomali)</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>NIK / PIN Mesin</th>
                <th>Nama File Sumber</th>
                <th>Alasan Pengecualian</th>
                <th>Petakan ke Karyawan</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody id="ops-att-exc-tbody"></tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  const empMapOptionsHtml = exceptions.length
    ? '<option value="">-- Pilih Karyawan --</option>' + employees.map(emp => `<option value="${esc(emp.employee_no)}">${esc(emp.employee_no)} — ${esc(emp.full_name)}</option>`).join('')
    : '';

  renderChunkedRows(
    host.querySelector('#ops-att-batch-tbody'),
    state.uploadBatches,
    b => {
      const rec = b?.reconciliation && typeof b.reconciliation === 'object' ? b.reconciliation : {};
      const rejCount = Number(rec.rejectedRowCount || 0);
      const dataCount = Number(rec.dataRowCount || b.row_count || 0);
      const rowDisplay = rejCount > 0 ? `${dataCount} (${rejCount} ditolak)` : `${b.row_count ?? dataCount}`;
      const hasBreakdown = rec.acceptedCount != null || rec.updatedCount != null || rec.hrLockedSkippedCount != null;
      const newCount = Number(rec.acceptedCount || 0);
      const updCount = Number(rec.updatedCount || 0);
      const hrLockCount = Number(rec.hrLockedSkippedCount || 0);
      const breakdownParts = [];
      if (hasBreakdown) {
        if (newCount) breakdownParts.push(`${newCount} baru`);
        if (updCount) breakdownParts.push(`${updCount} update`);
        if (hrLockCount) breakdownParts.push(`${hrLockCount} dikunci HR`);
      }
      return `
      <tr>
        <td data-sort-value="${esc((b.created_at || '').slice(0, 19))}">${esc(formatDmyDash(b.created_at))} ${esc(String(b.created_at || '').slice(11, 16))}</td>
        <td><b>${esc(b.filename)}</b>${b.error_message ? `<div class="muted"><small>${esc(b.error_message)}</small></div>` : ''}</td>
        <td><span class="pill">${esc(b.source_type)}</span></td>
        <td data-sort-value="${esc(b.period_start || '')}">${esc(formatDmyDash(b.period_start, '-'))} s/d ${esc(formatDmyDash(b.period_end, '-'))}</td>
        <td class="num">${esc(rowDisplay)}</td>
        <td class="num"><b>${b.inserted_count}</b>${breakdownParts.length ? `<div class="muted"><small>${esc(breakdownParts.join(' · '))}</small></div>` : ''}</td>
        <td class="num">${b.duplicate_count}</td>
        <td class="num">${b.exception_count ? `<span class="pill danger">${b.exception_count}</span>` : '<span class="pill green">0</span>'}</td>
        <td>${renderBatchStatusBadge(b.status)}</td>
      </tr>
    `;
    },
    {
      initialCount: 20,
      chunkSize: 30,
      emptyHtml: '<tr><td colspan="9" class="empty">Belum ada batch upload.</td></tr>'
    }
  );

  renderChunkedRows(
    host.querySelector('#ops-att-exc-tbody'),
    exceptions,
    ev => {
      const suggested = resolveAttendanceEmployeeFallback(ev.employee_no, ev.employee_name, employees, []);
      const suggestedNik = suggested?.employee_no || '';
      return `
      <tr>
        <td data-sort-value="${esc(ev.work_date || '')}">${esc(formatDmyDash(ev.work_date))}</td>
        <td><code>${esc(ev.employee_no)}</code></td>
        <td>${esc(ev.employee_name)} <small>(${esc(ev.source_type)})</small></td>
        <td><span class="pill gold">${esc(ev.exception_reason || 'Perlu pemetaan')}</span></td>
        <td>
          <select class="input ops-map-emp" data-ev-id="${esc(ev.id)}" data-suggested-nik="${esc(suggestedNik)}" aria-label="Pilih karyawan untuk ${esc(ev.employee_no)}">
            ${empMapOptionsHtml}
          </select>
        </td>
        <td>
          <button type="button" class="btn btn-sm btn-primary ops-resolve-exc" data-ev-id="${esc(ev.id)}">Petakan</button>
        </td>
      </tr>
    `;
    },
    {
      initialCount: 20,
      chunkSize: 25,
      emptyHtml: '<tr><td colspan="6" class="empty">Tidak ada anomali. Semua data terpetakan bersih.</td></tr>',
      onComplete: () => {
        host.querySelectorAll('.ops-map-emp').forEach(sel => {
          const suggestedNik = sel.dataset.suggestedNik || '';
          if (suggestedNik && !sel.value) sel.value = suggestedNik;
          enhanceSearchableSelect(sel, { placeholder: 'Cari NIK / nama karyawan…' });
        });
      }
    }
  );

  const setUploadButtonBusy = (busy, labelText = 'Memproses & Simpan Batch…') => {
    const runBtn = host.querySelector('#ops-upload-run');
    const fileInput = host.querySelector('#ops-upload-file');
    const srcSel = host.querySelector('#ops-upload-source');
    if (runBtn) {
      runBtn.disabled = Boolean(busy);
      runBtn.classList.toggle('is-loading', Boolean(busy));
      if (busy) {
        runBtn.setAttribute('aria-busy', 'true');
        runBtn.innerHTML = `<span class="ops-btn-spinner" aria-hidden="true"></span>${esc(labelText)}`;
      } else {
        runBtn.removeAttribute('aria-busy');
        runBtn.textContent = 'Proses & Simpan Batch';
      }
    }
    if (fileInput) fileInput.disabled = Boolean(busy);
    if (srcSel) srcSel.disabled = Boolean(busy);
  };

  const fetchFullUploadScope = async (minDate, maxDate) => {
    let scopeEvents = state.rawEvents || [];
    let scopeReviews = state.staffReviews || [];
    let identityAliases = [];
    if (ctx.isDemoMode || !ctx.supabase || !minDate || !maxDate) {
      return { scopeEvents, scopeReviews, identityAliases };
    }
    try {
      const aliasPromise = ctx.supabase
        .from('attendance_identity_aliases')
        .select('raw_nik,raw_nik_compact,raw_name,target_employee_no,employee_id,is_active')
        .eq('is_active', true);

      if (typeof ctx.supabase.rpc === 'function') {
        const [scopeRes, aliasRes] = await Promise.all([
          ctx.supabase.rpc('get_attendance_events_for_dates', {
            p_start_date: minDate,
            p_end_date: maxDate
          }),
          Promise.resolve(aliasPromise).catch(() => ({ data: [] }))
        ]);
        if (Array.isArray(aliasRes?.data)) identityAliases = aliasRes.data;
        if (!scopeRes?.error && scopeRes?.data && Array.isArray(scopeRes.data.events)) {
          return {
            scopeEvents: scopeRes.data.events,
            scopeReviews: Array.isArray(scopeRes.data.confirmedReviews) ? scopeRes.data.confirmedReviews : scopeReviews,
            identityAliases
          };
        }
      }
      const fetchPaged = async (tableName, cols) => {
        const allRows = [];
        for (let offset = 0; offset < 20000; offset += 1000) {
          let q = ctx.supabase.from(tableName).select(cols).gte('work_date', minDate).lte('work_date', maxDate);
          if (typeof q.order === 'function') q = q.order('work_date', { ascending: false }).order('id', { ascending: true });
          if (typeof q.range === 'function') q = q.range(offset, offset + 999);
          else if (typeof q.limit === 'function') q = q.limit(1000);
          const res = await q;
          if (res?.error || !Array.isArray(res?.data) || !res.data.length) break;
          allRows.push(...res.data);
          if (typeof q.range !== 'function' || res.data.length < 1000) break;
        }
        return allRows;
      };
      const [evRows, revRows, aliasRes] = await Promise.all([
        fetchPaged('attendance_raw_events', '*'),
        fetchPaged('staff_attendance_reviews', 'id,employee_no,work_date,is_confirmed'),
        Promise.resolve(aliasPromise).catch(() => ({ data: [] }))
      ]);
      if (evRows.length) scopeEvents = evRows;
      if (revRows.length) scopeReviews = revRows;
      if (Array.isArray(aliasRes?.data)) identityAliases = aliasRes.data;
    } catch {}
    return { scopeEvents, scopeReviews, identityAliases };
  };

  const mergeBatchResultIntoState = result => {
    state.uploadBatches = [result.batch, ...(state.uploadBatches || [])];
    const touchedMap = new Map([...result.accepted, ...result.updated].map(u => [u.id, u]));
    const updatedStateEvents = (state.rawEvents || []).map(ex => {
      if (touchedMap.has(ex.id)) {
        const merged = touchedMap.get(ex.id);
        touchedMap.delete(ex.id);
        return merged;
      }
      return ex;
    });
    state.rawEvents = [...touchedMap.values(), ...updatedStateEvents];
    const touchedAll = [...result.accepted, ...result.updated];
    if (touchedAll.length && Array.isArray(state.staffReviews)) {
      const completedSet = new Set(
        touchedAll
          .filter(u => {
            if (!u || u.is_exception) return false;
            if (u.check_in && u.check_out) return true;
            if (isAutoDayOffEvent(u)) return true;
            const normCode = normalizeStaffAttendanceCode(u.source_status || u.raw_code || '', { isReholz: u.source_type === 'radin_xlsx' });
            return ['S', 'I', 'A', 'CT', 'CI', 'PC', 'L', 'OFF', 'DS'].includes(normCode);
          })
          .map(u => `${compactNik(u.employee_no)}|${u.work_date}`)
      );
      if (completedSet.size) {
        state.staffReviews = state.staffReviews.filter(r =>
          r.is_confirmed === true || !completedSet.has(`${compactNik(r.employee_no)}|${r.work_date}`)
        );
      }
    }
  };

  const handleBatchSave = async (filename, sourceType, rawPunches, { fileHash = '', parseAudit = null } = {}) => {
    const out = await submitAttendanceBatch({
      ctx,
      state,
      employees,
      filename,
      sourceType,
      rawPunches,
      fileHash,
      parseAudit,
      fetchScopeFn: fetchFullUploadScope,
      onProgress: (cur, total) => setUploadButtonBusy(true, `Memproses di Server (${cur}/${total})…`)
    });

    if (!out.ok) {
      void recordWorkspaceActivity(ctx, {
        module: 'attendance',
        action: 'upload_batch',
        status: 'failed',
        target_type: 'attendance_upload_batches',
        target_id: out.batchId || filename,
        summary: `Upload absensi "${filename}" (${sourceType}, ${rawPunches.length} baris) gagal`,
        error_message: out.errorMessage || 'Gagal menyimpan batch absensi.',
        details: { filename, sourceType, parsedValidCount: rawPunches.length, mode: out.mode }
      });
      invalidateOpsDomain(['attendance_upload', 'attendance']);
      invalidateStaffRpcCaches();
      if (!ctx.isDemoMode && out.mode === 'server') {
        await loadOpsState(ctx, true, { domain: 'attendance_upload' }).catch(() => {});
        await renderAttendanceUploadView(host, ctx).catch(() => {});
      }
      showInlineBanner(host, out.errorMessage || 'Gagal menyimpan batch absensi.', 'error');
      return;
    }

    if (out.mode === 'server') {
      void recordWorkspaceActivity(ctx, {
        module: 'attendance',
        action: 'upload_batch',
        status: 'success',
        target_type: 'attendance_upload_batches',
        target_id: out.batch?.id || filename,
        summary: `Upload absensi "${filename}": ${out.acceptedCount} baru, ${out.updatedCount} update, ${out.duplicateCount} duplikat, ${out.exceptionCount} anomali`,
        details: { filename, sourceType, accepted: out.acceptedCount, updated: out.updatedCount, duplicates: out.duplicateCount, exceptions: out.exceptionCount, mode: 'server' }
      });
      invalidateOpsDomain(['attendance_upload', 'attendance']);
      invalidateStaffRpcCaches();
      await loadOpsState(ctx, true, { domain: 'attendance_upload' });
      await renderAttendanceUploadView(host, ctx);
      const summaryParts = [`${out.acceptedCount} baru masuk`];
      if (out.updatedCount) summaryParts.push(`${out.updatedCount} memperbarui data lama`);
      summaryParts.push(`${out.duplicateCount} duplikat identik dilewati`);
      if (out.hrLockedSkippedCount) summaryParts.push(`${out.hrLockedSkippedCount} dipertahankan sesuai penyesuaian HR`);
      if (out.rejectedCount) summaryParts.push(`${out.rejectedCount} baris ditolak validasi`);
      summaryParts.push(`${out.exceptionCount} pengecualian`);
      showInlineBanner(
        host,
        `Batch "${filename}" selesai (${parseAudit?.dataRowCount ?? rawPunches.length} baris sumber): ${summaryParts.join(', ')}.`,
        (out.exceptionCount || out.rejectedCount) ? 'warn' : 'ok'
      );
      return;
    }

    const { result } = out;
    if (ctx.isDemoMode) {
      mergeBatchResultIntoState(result);
      saveDemoOpsState(state);
    } else {
      mergeBatchResultIntoState(result);
      invalidateOpsDomain(['attendance']);
      invalidateStaffRpcCaches();
      syncOpsStateCache(state, ctx);
    }

    void recordWorkspaceActivity(ctx, {
      module: 'attendance',
      action: 'upload_batch',
      status: 'success',
      target_type: 'attendance_upload_batches',
      target_id: result.batch?.id || filename,
      summary: `Upload absensi "${filename}": ${result.accepted.length} baru, ${result.continuedCount} update, ${result.duplicateCount} duplikat`,
      details: { filename, sourceType, accepted: result.accepted.length, updated: result.continuedCount, duplicates: result.duplicateCount, exceptions: result.exceptions.length, mode: out.mode }
    });

    await renderAttendanceUploadView(host, ctx);
    const rejCount = result.rejectedRows?.length || 0;
    const summaryParts = [`${result.accepted.length} baru masuk`];
    if (result.continuedCount) summaryParts.push(`${result.continuedCount} memperbarui data lama`);
    summaryParts.push(`${result.duplicateCount} duplikat identik dilewati`);
    if (result.hrLockedSkippedCount) summaryParts.push(`${result.hrLockedSkippedCount} dipertahankan sesuai penyesuaian HR`);
    if (rejCount) summaryParts.push(`${rejCount} baris ditolak validasi`);
    summaryParts.push(`${result.exceptions.length} pengecualian`);
    showInlineBanner(
      host,
      `Batch "${filename}" selesai (${parseAudit?.dataRowCount ?? rawPunches.length} baris sumber): ${summaryParts.join(', ')}.`,
      (result.exceptions.length || rejCount) ? 'warn' : 'ok'
    );
  };

  const readWorkbookSheetsFromBuffer = async buf => {
    const XLSX = await loadXlsx();
    const wb = XLSX.read(buf, { type: 'array', cellDates: false });
    return wb.SheetNames.map(name => ({
      name,
      aoa: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' })
    }));
  };

  host.querySelector('#ops-upload-file')?.addEventListener('change', async e => {
    const file = e.target.files?.[0];
    const sourceSel = host.querySelector('#ops-upload-source');
    if (!file || !sourceSel) return;
    try {
      const sheets = await readWorkbookSheetsFromBuffer(await file.arrayBuffer());
      const detected = detectAttendanceWorkbookSource(sheets);
      if (detected?.sourceType) {
        sourceSel.value = detected.sourceType;
      }
    } catch {}
  });

  host.querySelector('#ops-upload-run')?.addEventListener('click', async () => {
    const file = host.querySelector('#ops-upload-file')?.files?.[0];
    const selectedSource = host.querySelector('#ops-upload-source')?.value || 'auto';
    if (!file) {
      showInlineBanner(host, 'Pilih file .xls / .xlsx terlebih dahulu.', 'error');
      return;
    }
    setUploadButtonBusy(true, 'Membaca & Memvalidasi File…');
    try {
      await new Promise(resolve => {
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(resolve, 0));
        else setTimeout(resolve, 0);
      });
      const buf = await file.arrayBuffer();
      const [fileHash, sheets] = await Promise.all([
        computeFileSha256Hex(buf, file.name),
        readWorkbookSheetsFromBuffer(buf)
      ]);
      const audit = parseAttendanceWorkbookWithAudit(sheets, { selectedSource });
      if (!audit.sourceType) {
        showInlineBanner(host, 'Format kolom file absensi tidak dikenali. Pastikan header kolom sesuai dengan format Laporan Absensi Sync, Transaksi, Presensi Mesin, atau Radin.', 'error');
        return;
      }
      if (!audit.parsedRows.length) {
        const rejNote = audit.rejectedRows.length
          ? ` ${audit.rejectedRows.length} baris ditolak (${audit.rejectedRows.slice(0, 2).map(r => `Baris ${r.excel_row}: ${r.reason}`).join('; ')}).`
          : '';
        showInlineBanner(host, `Tidak ada baris absensi valid yang ditemukan di file ini.${rejNote}`, 'error');
        return;
      }
      const sourceSel = host.querySelector('#ops-upload-source');
      if (sourceSel) sourceSel.value = audit.sourceType;
      setUploadButtonBusy(true, `Menyimpan ${audit.parsedRows.length} Baris…`);
      await handleBatchSave(file.name, audit.sourceType, audit.parsedRows, { fileHash, parseAudit: audit });
    } catch (err) {
      showInlineBanner(host, err?.message || 'Gagal membaca file absensi.', 'error');
    } finally {
      setUploadButtonBusy(false);
    }
  });

  host.querySelector('#ops-att-demo-sample')?.addEventListener('click', async () => {
    setUploadButtonBusy(true, 'Menyimpan Simulasi Batch…');
    try {
      await handleBatchSave('Input Utama - Laporan Transaksi (Re-Upload).xls', 'mitra_transaksi', [
        { employee_no: 'ST 120115', employee_name: 'SULIYANTO', work_date: '2026-11-02', punch_time: '07:07:00', raw_code: 'M' },
        { employee_no: 'ST 130117', employee_name: 'ABDUL AJIS', work_date: '2026-11-04', punch_time: '07:28:00', raw_code: 'M' }
      ]);
    } finally {
      setUploadButtonBusy(false);
    }
  });

  host.querySelector('#ops-att-exc-tbody')?.addEventListener('click', async event => {
    const btn = event.target.closest('.ops-resolve-exc');
    if (!btn || btn.disabled) return;
    const id = btn.dataset.evId;
    const sel = host.querySelector(`.ops-map-emp[data-ev-id="${id}"]`);
    const targetNik = sel?.value || '';
    if (!targetNik) {
      showInlineBanner(host, 'Pilih karyawan tujuan terlebih dahulu.', 'error');
      return;
    }
    const emp = employees.find(e => e.employee_no === targetNik);
    const applyResolved = () => {
      const targetEv = state.rawEvents.find(e => e.id === id);
      const rawNikCompact = compactNik(targetEv?.employee_no || '');
      const rawNameNorm = normKey(targetEv?.employee_name || '');
      state.rawEvents = (state.rawEvents || []).map(ev => {
        const sameExc = ev.id === id || (
          ev.is_exception &&
          rawNikCompact &&
          compactNik(ev.employee_no) === rawNikCompact &&
          (!rawNameNorm || normKey(ev.employee_name) === rawNameNorm)
        );
        if (!sameExc) return ev;
        return {
          ...ev,
          employee_id: emp?.id || ev.employee_id || null,
          employee_no: targetNik,
          employee_name: emp?.full_name || targetNik,
          is_exception: false,
          exception_reason: ''
        };
      });
    };
    if (ctx.isDemoMode) {
      applyResolved();
      saveDemoOpsState(state);
      void recordWorkspaceActivity(ctx, { module: 'attendance', action: 'resolve_exception', status: 'success', target_id: targetNik, summary: `Memetakan pengecualian absensi ke ${targetNik}` });
      await renderAttendanceUploadView(host, ctx);
      showInlineBanner(host, `Pengecualian berhasil dipetakan ke ${targetNik}.`, 'ok');
      return;
    }

    btn.disabled = true;
    const origBtnText = btn.textContent;
    btn.textContent = 'Memetakan…';

    try {
      if (typeof ctx.supabase?.rpc === 'function') {
        const rpcRes = await ctx.supabase.rpc('map_attendance_identity_rpc', {
          p_event_id: id,
          p_target_employee_no: targetNik,
          p_save_alias: true
        });
        if (!rpcRes?.error && rpcRes?.data?.ok) {
          const totalMapped = Number(rpcRes.data.resolved_count || 0) + Number(rpcRes.data.merged_count || 0);
          void recordWorkspaceActivity(ctx, { module: 'attendance', action: 'resolve_exception', status: 'success', target_id: targetNik, summary: `Memetakan ${totalMapped || 1} baris pengecualian ke ${targetNik}` });
          invalidateOpsDomain(['attendance_upload', 'attendance']);
          invalidateStaffRpcCaches();
          await loadOpsState(ctx, true, { domain: 'attendance_upload' });
          await renderAttendanceUploadView(host, ctx);
          showInlineBanner(
            host,
            `Berhasil memetakan ${totalMapped || 1} baris pengecualian ke ${targetNik} (tersimpan sebagai alias permanen).`,
            'ok'
          );
          return;
        }
        if (rpcRes?.error && !isMissingOpsRpcError(rpcRes.error)) {
          const msg = formatAppError(rpcRes.error);
          void recordWorkspaceActivity(ctx, { module: 'attendance', action: 'resolve_exception', status: 'failed', target_id: targetNik, summary: `Gagal memetakan pengecualian ke ${targetNik}`, error_message: msg });
          showInlineBanner(host, `Gagal memetakan pengecualian: ${msg}`, 'error');
          return;
        }
      }

      const { error } = await ctx.supabase.from('attendance_raw_events').update({
        employee_id: normalizeUuidOrNull(emp?.id) || null,
        employee_no: targetNik,
        employee_name: emp?.full_name || targetNik,
        is_exception: false,
        exception_reason: null
      }).eq('id', id);
      if (error) {
        const msg = formatAppError(error);
        void recordWorkspaceActivity(ctx, { module: 'attendance', action: 'resolve_exception', status: 'failed', target_id: targetNik, summary: `Gagal memetakan pengecualian ke ${targetNik}`, error_message: msg });
        showInlineBanner(host, `Gagal memetakan pengecualian: ${msg}`, 'error');
        return;
      }
      applyResolved();
      void recordWorkspaceActivity(ctx, { module: 'attendance', action: 'resolve_exception', status: 'success', target_id: targetNik, summary: `Memetakan pengecualian absensi ke ${targetNik}` });
      invalidateOpsDomain(['attendance']);
      invalidateStaffRpcCaches();
      syncOpsStateCache(state, ctx);
      await renderAttendanceUploadView(host, ctx);
      showInlineBanner(host, `Pengecualian berhasil dipetakan ke ${targetNik}.`, 'ok');
    } finally {
      if (btn.isConnected) {
        btn.disabled = false;
        btn.textContent = origBtnText;
      }
    }
  });
}

export async function renderAttendanceCalendarView(host, ctx) {
  const state = await loadOpsState(ctx, false, { domain: 'attendance' });
  const currentMonth = host.dataset.calMonth || getLocalCurrentMonthKey();
  const [yr, mo] = currentMonth.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
  const calMap = new Map(state.calendarDays.map(c => [c.cal_date, c]));
  const dayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

  const rowsHtml = Array.from({ length: daysInMonth }, (_, i) => {
    const dStr = `${yr}-${String(mo).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`;
    const dow = new Date(`${dStr}T00:00:00Z`).getUTCDay();
    const existing = calMap.get(dStr);
    const type = existing?.day_type || (dow === 0 ? 'WEEKEND' : 'WORKING');
    const rowBg = dow === 0 ? 'ops-cal-row-sun' : (type === 'HOLIDAY' || type === 'CUTI_BERSAMA' ? 'ops-cal-row-hol' : '');
    return `
      <tr class="${rowBg}">
        <td><b>${dStr}</b></td>
        <td>${dayNames[dow]}</td>
        <td>
          <select class="input ops-cal-type" data-date="${dStr}" aria-label="Tipe hari ${dStr}">
            <option value="WORKING" ${type === 'WORKING' ? 'selected' : ''}>WORKING (Hari Kerja)</option>
            <option value="WEEKEND" ${type === 'WEEKEND' ? 'selected' : ''}>WEEKEND (Minggu / Libur)</option>
            <option value="HOLIDAY" ${type === 'HOLIDAY' ? 'selected' : ''}>HOLIDAY (Hari Besar Nasional)</option>
            <option value="CUTI_BERSAMA" ${type === 'CUTI_BERSAMA' ? 'selected' : ''}>CUTI_BERSAMA</option>
          </select>
        </td>
        <td><input type="text" class="input ops-cal-label" data-date="${dStr}" value="${esc(existing?.label || (dow === 0 ? 'Hari Minggu' : ''))}" placeholder="Nama hari libur / operasional"></td>
        <td><input type="text" class="input ops-cal-notes" data-date="${dStr}" value="${esc(existing?.notes || '')}" placeholder="Alasan perubahan manual (opsional)"></td>
      </tr>
    `;
  }).join('');

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Calendar Settings &amp; Hari Besar Nasional</h2>
          </div>
          <div class="ops-actions">
            <input type="month" id="ops-cal-month" class="input" value="${esc(currentMonth)}" aria-label="Pilih bulan kalender">
            <button type="button" class="btn btn-secondary" id="ops-cal-preset">Import Libur Nasional ${yr}</button>
            <button type="button" class="btn btn-primary" id="ops-cal-save">Simpan Kalender Bulan Ini</button>
          </div>
        </div>
        <div class="ops-form-grid" style="margin-top:8px">
          <label class="ops-field">
            <span>Import File Hari Besar (Excel/CSV: Tanggal, Nama Libur, Jenis, Alasan)</span>
            <input type="file" id="ops-cal-import-file" accept=".xlsx,.xls,.csv" class="input">
          </label>
          <div class="ops-field ops-field-end">
            <button type="button" class="btn btn-secondary" id="ops-cal-import-run">Import File Hari Besar</button>
          </div>
        </div>
      </div>

      <div class="card ops-card">
        <div class="table-wrap">
          <table>
            <thead><tr><th>Tanggal</th><th>Hari</th><th>Jenis Hari</th><th>Keterangan</th><th>Alasan Perubahan Manual</th></tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  host.querySelector('#ops-cal-month')?.addEventListener('change', e => {
    host.dataset.calMonth = e.target.value || getLocalCurrentMonthKey();
    renderAttendanceCalendarView(host, ctx);
  });

  const saveCalendarEntries = async (entries, actionName = 'calendar_save', actionSummary = '') => {
    if (ctx.isDemoMode) {
      const map = new Map(state.calendarDays.map(c => [c.cal_date, c]));
      entries.forEach(en => map.set(en.cal_date, en));
      state.calendarDays = [...map.values()].sort((a, b) => a.cal_date.localeCompare(b.cal_date));
      saveDemoOpsState(state);
    } else {
      const { error } = await ctx.supabase.from('attendance_calendar_days').upsert(entries, { onConflict: 'cal_date' });
      if (error) {
        const msg = formatAppError(error);
        void recordWorkspaceActivity(ctx, { module: 'attendance', action: actionName, status: 'failed', target_id: currentMonth, summary: actionSummary || `Gagal menyimpan kalender ${currentMonth}`, error_message: msg });
        showInlineBanner(host, `Gagal menyimpan kalender: ${msg}`, 'error');
        return false;
      }
      invalidateOpsStateCache();
    }
    void recordWorkspaceActivity(ctx, { module: 'attendance', action: actionName, status: 'success', target_id: currentMonth, summary: actionSummary || `Menyimpan ${entries.length} entri kalender (${currentMonth})` });
    return true;
  };

  host.querySelector('#ops-cal-preset')?.addEventListener('click', async () => {
    const preset = getIndonesianNationalHolidaysPreset(yr);
    const ok = await saveCalendarEntries(preset, 'calendar_preset_import', `Import ${preset.length} Hari Besar Nasional ${yr}`);
    if (!ok) return;
    await renderAttendanceCalendarView(host, ctx);
    showInlineBanner(host, `Berhasil mengimpor ${preset.length} Hari Besar Nasional tahun ${yr}.`, 'ok');
  });

  host.querySelector('#ops-cal-import-run')?.addEventListener('click', async () => {
    const file = host.querySelector('#ops-cal-import-file')?.files?.[0];
    if (!file) {
      showInlineBanner(host, 'Pilih file Excel/CSV daftar hari besar terlebih dahulu.', 'error');
      return;
    }
    try {
      const XLSX = await loadXlsx();
      const wb = XLSX.read(await file.arrayBuffer());
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
      const parsed = parseHolidayImportRows(aoa);
      if (!parsed.length) {
        showInlineBanner(host, 'Tidak ditemukan tanggal hari besar yang valid di file tersebut.', 'error');
        return;
      }
      const ok = await saveCalendarEntries(parsed, 'calendar_file_import', `Import ${parsed.length} hari besar dari "${file.name}"`);
      if (!ok) return;
      await renderAttendanceCalendarView(host, ctx);
      showInlineBanner(host, `${parsed.length} Hari Besar berhasil diimpor dari "${file.name}".`, 'ok');
    } catch (err) {
      const msg = err?.message || 'Gagal membaca file hari besar.';
      void recordWorkspaceActivity(ctx, { module: 'attendance', action: 'calendar_file_import', status: 'failed', target_id: file.name, summary: `Gagal import hari besar dari "${file.name}"`, error_message: msg });
      showInlineBanner(host, msg, 'error');
    }
  });

  host.querySelector('#ops-cal-save')?.addEventListener('click', async () => {
    const entries = [...host.querySelectorAll('.ops-cal-type')].map(sel => {
      const date = sel.dataset.date;
      const label = host.querySelector(`.ops-cal-label[data-date="${date}"]`)?.value?.trim() || '';
      const notes = host.querySelector(`.ops-cal-notes[data-date="${date}"]`)?.value?.trim() || '';
      return { cal_date: date, day_type: sel.value, label, notes };
    });
    const ok = await saveCalendarEntries(entries, 'calendar_save', `Menyimpan kalender bulan ${currentMonth} (${entries.length} hari)`);
    if (!ok) return;
    await renderAttendanceCalendarView(host, ctx);
    showInlineBanner(host, `Kalender ${currentMonth} & alasan perubahan manual berhasil disimpan.`, 'ok');
  });
}

export async function renderStaffHolidayView(host, ctx) {
  const state = await loadOpsState(ctx, false, { domain: 'attendance' });
  const employees = getAllKnownEmployees(ctx).filter(
    e => isEmployeeActive(e) && !isEmployeeExcludedFromAttendance(e, state.settings)
  );

  host.innerHTML = `
    <div class="card ops-card">
      <div class="ops-head">
        <div>
          <h2>Conditional Holiday Schedule (Staff)</h2>
        </div>
      </div>
      <div class="ops-form-grid">
        <label class="ops-field"><span>Tanggal Libur</span><input id="ops-ch-date" type="date" class="input" value="2026-11-10"></label>
        <label class="ops-field"><span>Karyawan</span>
          <select id="ops-ch-nik" class="input">
            ${employees.map(e => `<option value="${esc(e.employee_no)}">${esc(e.employee_no)} — ${esc(e.full_name)} (${esc(e.department || '-')})</option>`).join('')}
          </select>
        </label>
        <label class="ops-field"><span>Catatan / Alasan Tugas</span><input id="ops-ch-notes" type="text" class="input" placeholder="Stock opname / Pengiriman"></label>
        <div class="ops-field ops-field-end"><button type="button" class="btn btn-primary" id="ops-ch-add">Tambahkan Jadwal</button></div>
      </div>
      <div class="table-wrap" style="margin-top:14px">
        <table>
          <thead><tr><th>Tanggal</th><th>NIK</th><th>Nama</th><th>Catatan</th><th>Aksi</th></tr></thead>
          <tbody id="ops-ch-tbody"></tbody>
        </table>
      </div>
    </div>
  `;

  renderChunkedRows(
    host.querySelector('#ops-ch-tbody'),
    state.conditionalHolidays,
    h => `
      <tr>
        <td data-sort-value="${esc(h.work_date || '')}">${esc(formatDmyDash(h.work_date))}</td>
        <td><code>${esc(h.employee_no)}</code></td>
        <td>${esc(h.employee_name || h.employee_no)}</td>
        <td>${esc(h.notes || '-')}</td>
        <td><button type="button" class="btn btn-sm btn-secondary ops-ch-del" data-id="${esc(h.id)}">Hapus</button></td>
      </tr>
    `,
    {
      initialCount: 25,
      chunkSize: 35,
      emptyHtml: '<tr><td colspan="5" class="empty">Belum ada penugasan hari libur kondisional.</td></tr>'
    }
  );
  enhanceSearchableSelect(host.querySelector('#ops-ch-nik'), { placeholder: 'Ketik NIK / nama karyawan…' });

  host.querySelector('#ops-ch-add')?.addEventListener('click', async () => {
    const workDate = host.querySelector('#ops-ch-date')?.value;
    const nik = host.querySelector('#ops-ch-nik')?.value;
    const notes = host.querySelector('#ops-ch-notes')?.value?.trim() || '';
    if (!workDate || !nik) return;
    const emp = employees.find(e => e.employee_no === nik);
    const row = {
      id: `ch-${Date.now()}`,
      work_date: workDate,
      employee_no: nik,
      employee_name: emp?.full_name || nik,
      department: emp?.department || '',
      notes
    };
    if (ctx.isDemoMode) {
      state.conditionalHolidays = [row, ...state.conditionalHolidays.filter(h => !(h.work_date === workDate && h.employee_no === nik))];
      saveDemoOpsState(state);
    } else {
      const { error } = await ctx.supabase.from('staff_conditional_holidays').upsert(row, { onConflict: 'work_date,employee_no' });
      if (error) {
        const msg = formatAppError(error);
        void recordWorkspaceActivity(ctx, { module: 'attendance', action: 'conditional_holiday_add', status: 'failed', target_id: `${nik}|${workDate}`, summary: `Gagal menambah jadwal libur kondisional ${row.employee_name}`, error_message: msg });
        showInlineBanner(host, `Gagal menambah jadwal libur kondisional: ${msg}`, 'error');
        return;
      }
      state.conditionalHolidays = [row, ...state.conditionalHolidays.filter(h => !(h.work_date === workDate && h.employee_no === nik))];
      invalidateStaffRpcCaches();
      syncOpsStateCache(state, ctx);
    }
    void recordWorkspaceActivity(ctx, { module: 'attendance', action: 'conditional_holiday_add', status: 'success', target_id: `${nik}|${workDate}`, summary: `Menambah libur kondisional ${row.employee_name} (${workDate})` });
    renderStaffHolidayView(host, ctx);
  });

  host.querySelector('#ops-ch-tbody')?.addEventListener('click', async event => {
    const btn = event.target.closest('.ops-ch-del');
    if (!btn) return;
    const id = btn.dataset.id;
    if (ctx.isDemoMode) {
      state.conditionalHolidays = state.conditionalHolidays.filter(h => h.id !== id);
      saveDemoOpsState(state);
    } else {
      const { error } = await ctx.supabase.from('staff_conditional_holidays').delete().eq('id', id);
      if (error) {
        const msg = formatAppError(error);
        void recordWorkspaceActivity(ctx, { module: 'attendance', action: 'conditional_holiday_delete', status: 'failed', target_id: id, summary: 'Gagal menghapus jadwal libur kondisional', error_message: msg });
        showInlineBanner(host, `Gagal menghapus jadwal libur kondisional: ${msg}`, 'error');
        return;
      }
      state.conditionalHolidays = state.conditionalHolidays.filter(h => h.id !== id);
      invalidateStaffRpcCaches();
      syncOpsStateCache(state, ctx);
    }
    void recordWorkspaceActivity(ctx, { module: 'attendance', action: 'conditional_holiday_delete', status: 'success', target_id: id, summary: `Menghapus libur kondisional (${id})` });
    renderStaffHolidayView(host, ctx);
  });
}

export async function renderEmployeeExtensionsView(host, tab, ctx) {
  await loadOpsState(ctx, false, { domain: 'attendance' });
  const employees = getAllKnownEmployees(ctx);

  if (tab === 'delta') {
    const storedDelta = ctx.getLastDelta?.() || null;
    host.innerHTML = `
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h3>Rekonsiliasi Snapshot Direktori Karyawan (Delta Check)</h3>
          </div>
          <div class="ops-actions">
            ${ctx.isDemoMode ? '<button type="button" class="btn btn-secondary" id="ops-delta-demo">Simulasi Snapshot Baru</button>' : ''}
            <input id="ops-delta-file" type="file" accept=".xls,.xlsx" class="input" style="max-width:260px">
            <button type="button" class="btn btn-primary" id="ops-delta-scan">Analisa Delta</button>
          </div>
        </div>
        ${storedDelta ? `
          <div class="kpi-grid ops-kpi-4" style="margin:12px 0">
            <div class="card kpi-card"><div class="kpi-label">Karyawan Baru</div><div class="kpi-val">${storedDelta.summary.newCount}</div></div>
            <div class="card kpi-card"><div class="kpi-label">Data Berubah</div><div class="kpi-val">${storedDelta.summary.changedCount}</div></div>
            <div class="card kpi-card"><div class="kpi-label">Identik</div><div class="kpi-val">${storedDelta.summary.unchangedCount}</div></div>
            <div class="card kpi-card"><div class="kpi-label">Konflik / Tidak Ditemukan</div><div class="kpi-val">${storedDelta.summary.conflictCount + storedDelta.summary.notFoundCount}</div></div>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Status Delta</th><th>NIK</th><th>Nama</th><th>Detail Perubahan</th></tr></thead>
              <tbody id="ops-delta-tbody"></tbody>
            </table>
          </div>
        ` : '<p class="ops-empty-hint">Belum ada snapshot absensi yang diproses.</p>'}
      </div>
    `;

    if (storedDelta) {
      const deltaChanges = storedDelta.items.filter(it => it.kind !== 'unchanged');
      renderChunkedRows(
        host.querySelector('#ops-delta-tbody'),
        deltaChanges,
        it => `
          <tr>
            <td><span class="pill ${it.kind === 'new' ? 'green' : (it.kind === 'changed' ? 'gold' : 'danger')}">${esc(it.kind.toUpperCase())}</span></td>
            <td><code>${esc(it.employee_no)}</code></td>
            <td>${esc(it.full_name)}</td>
            <td>${it.diffs.length ? it.diffs.map(d => `<div><code>${esc(d.field)}</code>: "${esc(d.from)}" → <b>"${esc(d.to)}"</b></div>`).join('') : esc(it.reason)}</td>
          </tr>
        `,
        {
          initialCount: 25,
          chunkSize: 35,
          emptyHtml: '<tr><td colspan="4" class="empty">Semua data direktori identik dengan snapshot.</td></tr>'
        }
      );
    }

    host.querySelector('#ops-delta-demo')?.addEventListener('click', () => {
      const sample = employees.slice(0, 5).map((e, i) => (
        i === 0 ? { ...e, department: 'PROCUREMENT & PURCHASING', phone: '082230164499' } : e
      ));
      sample.push({
        employee_no: 'KT 261199',
        full_name: 'KARYAWAN BARU DEMO',
        department: 'PRODUKSI INDOOR',
        position: 'OPERATOR',
        employment_status: 'KONTRAK',
        join_date: '2026-11-20',
        phone: '081234000111'
      });
      ctx.setLastDelta?.(computeEmployeeDirectoryDelta(sample, employees));
      renderEmployeeExtensionsView(host, 'delta', ctx);
    });

    host.querySelector('#ops-delta-scan')?.addEventListener('click', async () => {
      const file = host.querySelector('#ops-delta-file')?.files?.[0];
      if (!file) {
        showInlineBanner(host, 'Pilih file Excel Data Karyawan terlebih dahulu.', 'error');
        return;
      }
      const XLSX = await loadXlsx();
      const wb = XLSX.read(await file.arrayBuffer());
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
      const parsed = parseEmployeeWorksheetAoa(aoa);
      if (!parsed.rows.length) {
        showInlineBanner(host, parsed.errors[0] || 'Data karyawan valid tidak ditemukan pada worksheet.', 'error');
        return;
      }
      ctx.setLastDelta?.(computeEmployeeDirectoryDelta(parsed.rows, employees));
      renderEmployeeExtensionsView(host, 'delta', ctx);
    });
    return;
  }

  return renderStaffLeaveView(host, ctx);
}

async function callHrmsLeavePullEndpoint(ctx, cfg) {
  const norm = normalizeHrmsConnectorConfig(cfg || {});
  const webAppUrl = String(norm.webAppUrl || '').trim();
  const email = String(norm.email || '').trim();
  const password = String(norm.password || '');
  if (!webAppUrl || !email || !password) {
    throw new Error('Konfigurasi HRMS (URL, Email, Password) belum lengkap. Lengkapi kredensial HRMS terlebih dahulu.');
  }

  return callHrmsCloudRelayEndpoint({
    proxyPath: 'api/hrms/pull-leave',
    action: 'pull_leave',
    webAppUrl,
    payload: {
      action: 'hrms_sync_pull_leave',
      email,
      password
    },
    supabaseClient: ctx?.supabase || null,
    supabaseUrl: SUPABASE_URL,
    supabaseAnonKey: SUPABASE_PUBLISHABLE_KEY,
    isSupabaseConfigured,
    baseHref: new URL('../../../', import.meta.url).href
  });
}

async function callHrmsLeavePostEndpoint(ctx, cfg, entries = []) {
  const norm = normalizeHrmsConnectorConfig(cfg || {});
  const webAppUrl = String(norm.webAppUrl || '').trim();
  const email = String(norm.email || '').trim();
  const password = String(norm.password || '');
  if (!webAppUrl || !email || !password) {
    throw new Error('Konfigurasi HRMS (URL, Email, Password) belum lengkap. Lengkapi kredensial HRMS di Settings terlebih dahulu.');
  }

  return callHrmsCloudRelayEndpoint({
    proxyPath: 'api/hrms/post-leave',
    action: 'post_leave',
    webAppUrl,
    payload: {
      action: 'hrms_sync_post_leave',
      email,
      password,
      submittedBy: ctx?.profile?.employeeNik || ctx?.profile?.username || 'ADMIN',
      entries
    },
    supabaseClient: ctx?.supabase || null,
    supabaseUrl: SUPABASE_URL,
    supabaseAnonKey: SUPABASE_PUBLISHABLE_KEY,
    isSupabaseConfigured,
    baseHref: new URL('../../../', import.meta.url).href
  });
}

function openHrmsLeaveCredsModal({ mode = 'pull', initialConfig = {}, errorMessage = '', onSubmit = null } = {}) {
  const isPost = mode === 'post';
  const titleText = isPost ? 'Post Annual Leave ke HRMS (Cloud Relay)' : 'Tarik Annual Leave dari HRMS (Cloud Relay)';
  const btnText = isPost ? 'Post Cuti HRMS' : 'Tarik Cuti HRMS';
  const busyText = isPost ? 'Mengirim Cuti ke HRMS…' : 'Menarik Cuti HRMS…';
  const norm = normalizeHrmsConnectorConfig(initialConfig);
  const existing = document.getElementById('ops-leave-hrms-modal');
  if (existing) existing.remove();
  const modal = document.createElement('div');
  modal.id = 'ops-leave-hrms-modal';
  modal.className = 'modal-backdrop';
  modal.innerHTML = `<section class="employee-modal-card" style="max-width:480px" role="dialog" aria-modal="true" aria-labelledby="ops-leave-hrms-title">
    <div class="employee-modal-head">
      <div><h2 id="ops-leave-hrms-title">${esc(titleText)}</h2></div>
      <button type="button" class="modal-close" id="ops-leave-hrms-close" aria-label="Close">&times;</button>
    </div>
    <form id="ops-leave-hrms-form" class="ops-stack" autocomplete="off">
      <label class="ops-field"><span>Web App URL HRMS (/exec)</span>
        <input id="ops-leave-hrms-url" class="input" type="url" required value="${esc(norm.webAppUrl || HRMS_DEFAULT_WEB_APP_URL)}">
      </label>
      <label class="ops-field"><span>Email Admin / HR HRMS</span>
        <input id="ops-leave-hrms-email" class="input" type="email" required value="${esc(norm.email || '')}" placeholder="Email akun HRMS">
      </label>
      <label class="ops-field"><span>Password HRMS</span>
        <input id="ops-leave-hrms-pass" class="input" type="password" required value="${esc(norm.password || '')}" placeholder="Password HRMS">
      </label>
      <label class="hrms-save-creds-toggle">
        <input type="checkbox" id="ops-leave-hrms-save" checked>
        <span>Simpan alamat &amp; akun HRMS di Settings untuk sinkronisasi berikutnya</span>
      </label>
      <div id="ops-leave-modal-progress" class="hrms-progress-wrap hidden" role="status" aria-live="polite">
        <div class="hrms-progress-head">
          <span id="ops-leave-modal-progress-label" class="hrms-progress-label">Menghubungi Cloud Relay &amp; HRMS…</span>
          <span id="ops-leave-modal-progress-pct" class="hrms-progress-pct">0%</span>
        </div>
        <div class="hrms-progress-track">
          <div id="ops-leave-modal-progress-fill" class="hrms-progress-fill"></div>
        </div>
      </div>
      <div id="ops-leave-hrms-err" class="form-error">${esc(errorMessage || '')}</div>
      <div class="employee-modal-actions" style="justify-content:flex-end;margin-top:4px">
        <button type="button" class="btn btn-secondary" id="ops-leave-hrms-cancel">Batal</button>
        <button type="submit" class="btn btn-primary" id="ops-leave-hrms-submit">${esc(btnText)}</button>
      </div>
    </form>
  </section>`;
  document.body.append(modal);
  const close = () => modal.remove();
  modal.querySelector('#ops-leave-hrms-close')?.addEventListener('click', close);
  modal.querySelector('#ops-leave-hrms-cancel')?.addEventListener('click', close);
  const form = modal.querySelector('#ops-leave-hrms-form');
  const errBox = modal.querySelector('#ops-leave-hrms-err');
  const submitBtn = modal.querySelector('#ops-leave-hrms-submit');
  const modalProgressBox = modal.querySelector('#ops-leave-modal-progress');
  form?.addEventListener('submit', async ev => {
    ev.preventDefault();
    const creds = {
      webAppUrl: String(modal.querySelector('#ops-leave-hrms-url')?.value || '').trim(),
      email: String(modal.querySelector('#ops-leave-hrms-email')?.value || '').trim(),
      password: String(modal.querySelector('#ops-leave-hrms-pass')?.value || ''),
      saveToSettings: Boolean(modal.querySelector('#ops-leave-hrms-save')?.checked)
    };
    if (!creds.webAppUrl || !creds.email || !creds.password) {
      if (errBox) errBox.textContent = 'Lengkapi URL Web App, email, dan password HRMS.';
      return;
    }
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = busyText;
    }
    if (errBox) errBox.textContent = '';
    try {
      if (typeof onSubmit === 'function') await onSubmit(creds);
      close();
    } catch (err) {
      modalProgressBox?.classList.add('hidden');
      if (errBox) errBox.textContent = formatAppError(err, isPost ? 'Gagal mengirim Annual Leave ke HRMS.' : 'Gagal menarik Annual Leave dari HRMS.');
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = btnText;
      }
    }
  });
}

export async function persistLeaveBalanceRows(ctx, state, rows = []) {
  const existingByNik = new Map();
  for (const b of state.cutiBalances || []) {
    const nk = compactNik(b?.employee_no || '');
    if (nk && !existingByNik.has(nk)) existingByNik.set(nk, b);
  }
  const isLiveDb = !ctx?.isDemoMode && Boolean(ctx?.supabase);
  const liveEmpUuidByNik = new Map();
  if (isLiveDb) {
    const knownEmps = await ensureLiveEmployeesLoaded(ctx);
    for (const e of knownEmps || []) {
      const nk = compactNik(e?.employee_no || '');
      const uuid = normalizeUuidOrNull(e?.id);
      if (nk && uuid && !liveEmpUuidByNik.has(nk)) liveEmpUuidByNik.set(nk, uuid);
    }
  }

  const dedupedByNik = new Map();
  const nowIso = new Date().toISOString();

  for (const r of Array.isArray(rows) ? rows : []) {
    const empNo = String(r?.employee_no || '').trim();
    const nk = compactNik(empNo);
    const existing = nk ? existingByNik.get(nk) : null;
    const eligible = r?.eligible_for_leave ?? (Number(r?.annual_quota || 0) > 0);
    const rowId = String(existing?.id || r?.id || (nk ? `cuti-${nk.toLowerCase()}` : `cuti-${Date.now()}`));
    const resolvedEmployeeId = isLiveDb
      ? (normalizeUuidOrNull(r?.employee_id) || normalizeUuidOrNull(existing?.employee_id) || (nk ? liveEmpUuidByNik.get(nk) : null) || null)
      : (r?.employee_id || existing?.employee_id || null);
    const cleanJoinDate = /^\d{4}-\d{2}-\d{2}$/.test(String(r?.join_date || '').trim())
      ? String(r.join_date).trim()
      : null;
    const cleanRenewalDate = /^\d{4}-\d{2}-\d{2}$/.test(String(r?.renewal_date || '').trim())
      ? String(r.renewal_date).trim()
      : null;
    const payload = {
      id: rowId,
      employee_id: resolvedEmployeeId,
      employee_no: empNo,
      employee_name: String(r?.employee_name || existing?.employee_name || empNo).trim(),
      pt_entity: normalizeCompanyEntity(r?.pt_entity || existing?.pt_entity || 'MITRA'),
      join_date: cleanJoinDate,
      period_label: String(r?.period_label || ''),
      annual_quota: Number(r?.annual_quota || 0),
      cuti_bersama_used: Number(r?.cuti_bersama_used || 0),
      diambil_dates: Array.isArray(r?.diambil_dates) ? r.diambil_dates : [],
      pending_dates: Array.isArray(r?.pending_dates) ? r.pending_dates : [],
      remaining_leave: Number(r?.remaining_leave || 0),
      renewal_date: cleanRenewalDate,
      unmatched_employee: isLiveDb ? (!resolvedEmployeeId || Boolean(r?.unmatched_employee)) : Boolean(r?.unmatched_employee),
      confirmation_required: Boolean(r?.confirmation_required),
      status: normalizeLeaveDbStatus(r?.status || '', eligible),
      notes: String(r?.notes || ''),
      updated_at: nowIso
    };
    dedupedByNik.set(nk || rowId, payload);
  }

  const cleanRows = [...dedupedByNik.values()];
  for (const row of cleanRows) {
    const idx = (state.cutiBalances || []).findIndex(b => compactNik(b.employee_no) === compactNik(row.employee_no));
    if (idx >= 0) state.cutiBalances[idx] = { ...state.cutiBalances[idx], ...row };
    else (state.cutiBalances ||= []).push(row);
  }

  if (!isLiveDb) {
    saveDemoOpsState(state);
    return;
  }

  for (let i = 0; i < cleanRows.length; i += 100) {
    const chunk = cleanRows.slice(i, i + 100);
    const { error } = await ctx.supabase.from('employee_leave_balances').upsert(chunk, { onConflict: 'id' });
    if (error) {
      const noIdChunk = chunk.map(({ id: _omit, ...rest }) => rest);
      const fb = await ctx.supabase.from('employee_leave_balances').upsert(noIdChunk, { onConflict: 'employee_no,period_label' });
      if (fb.error) throw fb.error;
    }
  }
  invalidateStaffRpcCaches();
  syncOpsStateCache(state, ctx);
}

export async function renderStaffLeaveView(host, ctx) {
  const state = await loadOpsState(ctx, false, { domain: 'attendance' });
  if (!ctx?.isDemoMode && ctx?.supabase) {
    await ensureLiveEmployeesLoaded(ctx);
    if (Array.isArray(state.cutiBalances) && state.cutiBalances.length) {
      state.cutiBalances = state.cutiBalances.map(b => (
        b && typeof b === 'object' ? { ...b, employee_id: normalizeUuidOrNull(b.employee_id) } : b
      ));
    }
  }
  const employees = getStaffEmployeesList(ctx, state.settings, 'ALL', false);
  const todayIso = getLocalTodayIso();
  const refDate = todayIso;

  const entityFilter = host.dataset.leaveEntity || 'ALL';
  const statusFilter = host.dataset.leaveStatus || 'ALL';
  const query = host.dataset.leaveQuery || '';

  const buildRecords = () => reconcileAnnualLeaveRecords({
    employees,
    existingBalances: state.cutiBalances || [],
    staffReviews: state.staffReviews || [],
    settings: state.settings,
    asOfDate: refDate
  });

  let allRecords = buildRecords();

  const empSelectOptsHtml = (() => {
    const sorted = [...employees].sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || ''), 'id'));
    return '<option value="">-- Pilih Karyawan (NIK) --</option>' + sorted.map(e =>
      `<option value="${esc(e.employee_no)}" data-name="${esc(e.full_name)}">${esc(e.employee_no)} — ${esc(e.full_name)}</option>`
    ).join('');
  })();

  const hrmsCfgForGate = normalizeHrmsConnectorConfig(
    (typeof ctx.getHrmsConfig === 'function' ? await Promise.resolve(ctx.getHrmsConfig()).catch(() => null) : null) ||
    state.hrmsConfig ||
    readStoredDemoHrmsConfig() ||
    {}
  );
  const canPostLeave = canUserPostToHrms(ctx.profile, hrmsCfgForGate);

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Annual Leave</h2>
          </div>
          <div class="ops-actions">
            <button type="button" class="btn btn-secondary" id="ops-leave-add-toggle">+ Input Cuti (CT)</button>
            <button type="button" class="btn btn-secondary" id="ops-leave-pull-hrms">Tarik Cuti HRMS</button>
            ${canPostLeave ? '<button type="button" class="btn btn-secondary" id="ops-leave-post-hrms">Post Cuti HRMS</button>' : ''}
            <input id="ops-leave-file" type="file" accept=".xls,.xlsx" class="input" style="max-width:210px" aria-label="Import file Cuti.xlsx">
            <button type="button" class="btn btn-primary" id="ops-leave-import">Import XLSX</button>
          </div>
        </div>
        <div class="ops-staff-controls-row" style="margin-top:12px">
          <label class="ops-field"><span>Perusahaan</span>
            <select id="ops-leave-entity" class="input">
              <option value="ALL" ${entityFilter === 'ALL' ? 'selected' : ''}>Semua Perusahaan</option>
              <option value="MITRA" ${entityFilter === 'MITRA' ? 'selected' : ''}>PT. Mitra Binamandiri Makmur</option>
              <option value="REHOLZ" ${entityFilter === 'REHOLZ' ? 'selected' : ''}>PT. Radin Mitra Lestari</option>
            </select>
          </label>
          <label class="ops-field"><span>Hak Cuti</span>
            <select id="ops-leave-status" class="input">
              <option value="ALL" ${statusFilter === 'ALL' ? 'selected' : ''}>Semua Staff</option>
              <option value="ELIGIBLE" ${statusFilter === 'ELIGIBLE' ? 'selected' : ''}>Sudah Hak Cuti (&ge; 1 Tahun)</option>
              <option value="BELUM_1_TAHUN" ${statusFilter === 'BELUM_1_TAHUN' ? 'selected' : ''}>Belum 1 Tahun Kerja</option>
            </select>
          </label>
          <label class="ops-field"><span>Cari NIK / Nama / Plant</span>
            <input id="ops-leave-search" type="search" class="input" value="${esc(query)}" placeholder="Ketik NIK, nama, atau plant...">
          </label>
        </div>
        <div id="ops-leave-hrms-progress" class="hrms-progress-wrap hidden" role="status" aria-live="polite">
          <div class="hrms-progress-head">
            <span id="ops-leave-progress-label" class="hrms-progress-label">Menghubungi Cloud Relay &amp; HRMS…</span>
            <span id="ops-leave-progress-pct" class="hrms-progress-pct">0%</span>
          </div>
          <div class="hrms-progress-track">
            <div id="ops-leave-progress-fill" class="hrms-progress-fill"></div>
          </div>
        </div>
      </div>

      <div id="ops-leave-add-card" class="card ops-card hidden">
        <div class="ops-head" style="margin-bottom:10px">
          <h3>Input Cuti Tahunan (CT) Terencana</h3>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-leave-add-close">Tutup</button>
        </div>
        <div class="ops-form-grid">
          <label class="ops-field"><span>Karyawan (NIK)</span>
            <select id="ops-leave-add-emp" class="input">${empSelectOptsHtml}</select>
          </label>
          <label class="ops-field"><span>Tanggal Mulai Cuti (CT)</span>
            <input id="ops-leave-add-from" type="date" class="input" value="${esc(todayIso)}">
          </label>
          <label class="ops-field"><span>Tanggal Selesai (Opsional)</span>
            <input id="ops-leave-add-to" type="date" class="input" value="${esc(todayIso)}">
          </label>
          <label class="ops-field"><span>Catatan / Alasan</span>
            <input id="ops-leave-add-note" type="text" class="input" placeholder="Contoh: Pengajuan cuti tahunan">
          </label>
          <div class="ops-field ops-field-end">
            <button type="button" class="btn btn-primary" id="ops-leave-save-ct">Simpan Cuti (CT)</button>
          </div>
        </div>
      </div>

      <div id="ops-leave-kpis" class="kpi-grid ops-kpi-4"></div>

      <div class="card ops-card">
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>NIK</th>
                <th>Nama Karyawan</th>
                <th>Plant</th>
                <th>Tgl Masuk</th>
                <th>Masa Kerja / Periode</th>
                <th class="num">Hak</th>
                <th class="num">Bersama</th>
                <th>Diambil (CT &amp; PC)</th>
                <th class="num">Sisa Cuti</th>
                <th data-no-filter="true">Aksi</th>
              </tr>
            </thead>
            <tbody id="ops-leave-tbody"></tbody>
          </table>
        </div>
        <div id="ops-leave-pager"></div>
      </div>
    </div>
  `;

  const empPickSel = host.querySelector('#ops-leave-add-emp');
  enhanceSearchableSelect(empPickSel, { placeholder: 'Cari NIK / nama karyawan…' });

  const renderDateChipHtml = (nik, entry) => {
    const isPc = entry.source === 'PC';
    const label = formatDmyDash(entry.date);
    if (isPc) {
      return `<span class="ops-leave-chip ops-leave-chip-pc" title="${esc(entry.reason || 'Potong Cuti dari Attendance Management')}">${esc(label)} <span class="ops-leave-chip-tag">PC</span></span>`;
    }
    return `<span class="ops-leave-chip" title="Cuti Tahunan (CT) — otomatis CT di Attendance">${esc(label)} <button type="button" class="ops-leave-chip-del" data-nik="${esc(nik)}" data-date="${esc(entry.date)}" title="Hapus tanggal CT">&times;</button></span>`;
  };

  const paintLeaveTable = () => {
    allRecords = buildRecords();
    const qLower = (host.dataset.leaveQuery || '').trim().toLowerCase();
    const ent = host.dataset.leaveEntity || 'ALL';
    const st = host.dataset.leaveStatus || 'ALL';

    let eligibleCount = 0;
    let underOneYearCount = 0;
    let totalPcCount = 0;
    for (const r of allRecords) {
      if (r.eligible_for_leave) eligibleCount++;
      else underOneYearCount++;
      totalPcCount += Number(r.pc_count || 0);
    }

    const kpiBox = host.querySelector('#ops-leave-kpis');
    if (kpiBox) {
      kpiBox.innerHTML = `
        <div class="card kpi-card"><div class="kpi-label">Total Staff</div><div class="kpi-val">${allRecords.length}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Hak Cuti Aktif (&ge; 1 Thn)</div><div class="kpi-val">${eligibleCount}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Belum 1 Tahun</div><div class="kpi-val">${underOneYearCount}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Potong Cuti (PC)</div><div class="kpi-val">${totalPcCount}</div></div>
      `;
    }

    let list = allRecords;
    if (ent !== 'ALL') {
      list = list.filter(r => normalizeCompanyEntity(r.pt_entity || 'MITRA') === ent);
    }
    if (st === 'ELIGIBLE') list = list.filter(r => r.eligible_for_leave);
    else if (st === 'BELUM_1_TAHUN') list = list.filter(r => !r.eligible_for_leave);
    if (qLower) {
      list = list.filter(r => {
        const companyTag = normalizeCompanyEntity(r.pt_entity || 'MITRA') === 'REHOLZ' ? 'radin reholz' : 'mitra';
        return (
          String(r.employee_no || '').toLowerCase().includes(qLower) ||
          String(r.employee_name || '').toLowerCase().includes(qLower) ||
          String(r.department || '').toLowerCase().includes(qLower) ||
          String(r.plant || r.home_base || '').toLowerCase().includes(qLower) ||
          companyTag.includes(qLower)
        );
      });
    }

    const page = Number(host.dataset.leavePage || 1) || 1;
    const sizeRaw = host.dataset.leavePageSize || 'all';
    const pageSize = sizeRaw === 'all' ? 'all' : (Number(sizeRaw) || 'all');
    const paged = paginateRows(list, page, pageSize);

    renderChunkedRows(
      host.querySelector('#ops-leave-tbody'),
      paged.items,
      r => {
        const yrs = Number(r.service_years || 0);
        const mos = Number(r.service_months || 0);
        const tenureStr = r.join_date
          ? (yrs >= 1 ? `${yrs} thn (${mos} bln)` : `${mos} bln (< 1 thn)`)
          : 'Tgl Masuk Kosong';
        const entriesHtml = (r.taken_entries || []).length
          ? `<div class="ops-leave-dates">${r.taken_entries.map(en => renderDateChipHtml(r.employee_no, en)).join('')}</div>`
          : '<span class="stf-code-muted">-</span>';
        const statusCell = r.eligible_for_leave
          ? `<small>${esc(tenureStr)}</small><br><small class="stf-code-muted">${esc(r.period_label)}</small>`
          : `<span class="pill gold">${esc(tenureStr)}</span><br><small class="stf-code-muted">${esc(r.period_label)}</small>`;
        const plantLabel = String(r.plant || r.home_base || r.pt_entity || '-').trim();
        const companyTag = normalizeCompanyEntity(r.pt_entity || 'MITRA') === 'REHOLZ' ? 'RADIN' : 'MITRA';
        const plantCellHtml = plantLabel && plantLabel !== companyTag
          ? `<b>${esc(plantLabel)}</b><br><small class="stf-code-muted">${esc(companyTag)}</small>`
          : `<b>${esc(plantLabel)}</b>`;
        return `
          <tr>
            <td class="nowrap"><code>${esc(r.employee_no || '-')}</code></td>
            <td><b>${esc(r.employee_name)}</b></td>
            <td class="nowrap">${plantCellHtml}</td>
            <td class="nowrap" data-sort-value="${esc(r.join_date || '')}">${esc(r.join_date ? formatDmyDash(r.join_date) : '-')}</td>
            <td>${statusCell}</td>
            <td class="num">${r.annual_quota}</td>
            <td class="num">${r.cuti_bersama_used}</td>
            <td>${entriesHtml}</td>
            <td class="num"><b>${r.remaining_leave}</b></td>
            <td class="nowrap">
              <button type="button" class="btn btn-sm btn-secondary ops-leave-row-add" data-nik="${esc(r.employee_no)}">+ Input CT</button>
            </td>
          </tr>
        `;
      },
      {
        initialCount: 25,
        chunkSize: 35,
        emptyHtml: '<tr><td colspan="10" class="empty">Belum ada data cuti sesuai filter.</td></tr>'
      }
    );

    const pagerEl = host.querySelector('#ops-leave-pager');
    if (pagerEl) {
      pagerEl.innerHTML = buildOpsPaginationHtml(paged);
      bindOpsPagination(pagerEl, paged, (nextPage, nextSize) => {
        host.dataset.leavePage = String(nextPage);
        host.dataset.leavePageSize = String(nextSize);
        paintLeaveTable();
      });
    }
  };

  paintLeaveTable();

  const addCard = host.querySelector('#ops-leave-add-card');
  const openAddCardForNik = (nik = '') => {
    addCard?.classList.remove('hidden');
    if (nik && empPickSel) {
      empPickSel.value = nik;
      empPickSel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    addCard?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  host.querySelector('#ops-leave-add-toggle')?.addEventListener('click', () => {
    if (addCard?.classList.contains('hidden')) openAddCardForNik('');
    else addCard?.classList.add('hidden');
  });
  host.querySelector('#ops-leave-add-close')?.addEventListener('click', () => {
    addCard?.classList.add('hidden');
  });

  host.querySelector('#ops-leave-entity')?.addEventListener('change', e => {
    host.dataset.leaveEntity = e.target.value || 'ALL';
    host.dataset.leavePage = '1';
    paintLeaveTable();
  });
  host.querySelector('#ops-leave-status')?.addEventListener('change', e => {
    host.dataset.leaveStatus = e.target.value || 'ALL';
    host.dataset.leavePage = '1';
    paintLeaveTable();
  });
  let searchTimer = null;
  host.querySelector('#ops-leave-search')?.addEventListener('input', e => {
    host.dataset.leaveQuery = e.target.value || '';
    host.dataset.leavePage = '1';
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => paintLeaveTable(), 100);
  });

  const expandIsoDates = (fromIso, toIso) => {
    const start = String(fromIso || '').slice(0, 10);
    const end = String(toIso || fromIso || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return [];
    const safeEnd = /^\d{4}-\d{2}-\d{2}$/.test(end) && end >= start ? end : start;
    const out = [];
    let cur = start;
    for (let i = 0; i < 31 && cur <= safeEnd; i++) {
      const dt = new Date(`${cur}T00:00:00Z`);
      if (dt.getUTCDay() !== 0) out.push(cur);
      cur = shiftIsoDate(cur, 1);
    }
    return out.length ? out : [start];
  };

  host.querySelector('#ops-leave-save-ct')?.addEventListener('click', async () => {
    const nik = empPickSel?.value || '';
    const dFrom = host.querySelector('#ops-leave-add-from')?.value || '';
    const dTo = host.querySelector('#ops-leave-add-to')?.value || dFrom;
    const note = host.querySelector('#ops-leave-add-note')?.value?.trim() || '';
    if (!nik || !dFrom) {
      showInlineBanner(host, 'Pilih karyawan (NIK) dan tanggal cuti terlebih dahulu.', 'error');
      return;
    }
    const targetRec = allRecords.find(r => compactNik(r.employee_no) === compactNik(nik));
    if (!targetRec) {
      showInlineBanner(host, `Karyawan dengan NIK ${nik} tidak ditemukan.`, 'error');
      return;
    }
    if (!targetRec.eligible_for_leave) {
      showInlineBanner(host, `${targetRec.employee_name} belum genap 1 tahun kerja (hak cuti belum timbul). Gunakan kode PC/I di Attendance jika perlu.`, 'warn');
      return;
    }
    const datesToAdd = expandIsoDates(dFrom, dTo);
    const mergedCt = [...new Set([...(targetRec.diambil_dates || []), ...datesToAdd])].sort();
    const totalUsed = mergedCt.length + Number(targetRec.pc_count || 0);
    const nextRemaining = Math.max(0, Number(targetRec.annual_quota || 0) - Number(targetRec.cuti_bersama_used || 0) - totalUsed);
    const rowToSave = {
      ...targetRec,
      diambil_dates: mergedCt,
      remaining_leave: nextRemaining,
      notes: note || targetRec.notes || ''
    };

    try {
      await persistLeaveBalanceRows(ctx, state, [rowToSave]);
      void recordWorkspaceActivity(ctx, {
        module: 'leave',
        action: 'save_leave_ct',
        status: 'success',
        target_id: targetRec.employee_no,
        summary: `Input cuti (CT) ${targetRec.employee_name} (${datesToAdd.join(', ')})`
      });
      addCard?.classList.add('hidden');
      paintLeaveTable();
      showInlineBanner(host, `Cuti (CT) ${targetRec.employee_name} (${datesToAdd.map(formatDmyDash).join(', ')}) tersimpan & otomatis masuk Attendance Management.`, 'ok');
    } catch (err) {
      const msg = formatAppError(err);
      void recordWorkspaceActivity(ctx, { module: 'leave', action: 'save_leave_ct', status: 'failed', target_id: targetRec.employee_no, summary: `Gagal menyimpan cuti ${targetRec.employee_name}`, error_message: msg });
      showInlineBanner(host, `Gagal menyimpan cuti: ${msg}`, 'error');
    }
  });

  host.querySelector('#ops-leave-tbody')?.addEventListener('click', async event => {
    const rowAddBtn = event.target.closest('.ops-leave-row-add');
    if (rowAddBtn) {
      openAddCardForNik(rowAddBtn.dataset.nik || '');
      return;
    }
    const delBtn = event.target.closest('.ops-leave-chip-del');
    if (!delBtn) return;
    const nik = delBtn.dataset.nik || '';
    const dateIso = delBtn.dataset.date || '';
    const rec = allRecords.find(r => compactNik(r.employee_no) === compactNik(nik));
    if (!rec || !dateIso) return;
    const nextCt = (rec.diambil_dates || []).filter(d => d !== dateIso);
    const totalUsed = nextCt.length + Number(rec.pc_count || 0);
    const nextRemaining = rec.eligible_for_leave
      ? Math.max(0, Number(rec.annual_quota || 0) - Number(rec.cuti_bersama_used || 0) - totalUsed)
      : 0;
    try {
      await persistLeaveBalanceRows(ctx, state, [{
        ...rec,
        diambil_dates: nextCt,
        remaining_leave: nextRemaining
      }]);
      void recordWorkspaceActivity(ctx, { module: 'leave', action: 'delete_leave_ct', status: 'success', target_id: rec.employee_no, summary: `Menghapus tanggal CT ${dateIso} (${rec.employee_name})` });
      paintLeaveTable();
      showInlineBanner(host, `Tanggal CT ${formatDmyDash(dateIso)} (${rec.employee_name}) dihapus.`, 'ok');
    } catch (err) {
      const msg = formatAppError(err);
      void recordWorkspaceActivity(ctx, { module: 'leave', action: 'delete_leave_ct', status: 'failed', target_id: rec.employee_no, summary: `Gagal menghapus tanggal CT ${dateIso}`, error_message: msg });
      showInlineBanner(host, `Gagal menghapus tanggal CT: ${msg}`, 'error');
    }
  });

  host.querySelector('#ops-leave-import')?.addEventListener('click', async () => {
    const file = host.querySelector('#ops-leave-file')?.files?.[0];
    if (!file) {
      showInlineBanner(host, 'Pilih file Cuti.xlsx terlebih dahulu.', 'error');
      return;
    }
    const isLiveDb = !ctx?.isDemoMode && Boolean(ctx?.supabase);
    const knownForImport = isLiveDb ? await ensureLiveEmployeesLoaded(ctx) : getAllKnownEmployees(ctx);
    const XLSX = await loadXlsx();
    const wb = XLSX.read(await file.arrayBuffer());
    const sh = wb.Sheets[wb.SheetNames[0]];
    const aoa = XLSX.utils.sheet_to_json(sh, { header: 1, defval: '' });
    const parsed = parseCutiSpreadsheetRows(aoa, knownForImport, state.settings, sh);
    const normalized = parsed.rows.map(r => {
      const emp = knownForImport.find(e => compactNik(e.employee_no) === compactNik(r.employee_no))
        || employees.find(e => compactNik(e.employee_no) === compactNik(r.employee_no));
      const elig = computeOneYearLeaveEligibility(emp?.join_date || r.join_date || '', refDate, state.settings);
      const quota = elig.eligible ? (Number(r.annual_quota) > 0 ? Number(r.annual_quota) : elig.annualQuota) : 0;
      const bersama = elig.eligible ? Number(r.cuti_bersama_used ?? elig.cutiBersamaUsed) : 0;
      const diambil = normalizeLeaveDateEntries(r.diambil_dates || [], 'CT').filter(d => d.source !== 'PC').map(d => d.date);
      const safeEmpId = isLiveDb
        ? (normalizeUuidOrNull(emp?.id) || normalizeUuidOrNull(r.employee_id) || null)
        : (emp?.id || r.employee_id || null);
      return {
        ...r,
        id: `cuti-${compactNik(r.employee_no || emp?.employee_no || '').toLowerCase()}`,
        employee_id: safeEmpId,
        join_date: elig.joinDate || null,
        period_label: elig.periodLabel || r.period_label,
        annual_quota: quota,
        cuti_bersama_used: bersama,
        diambil_dates: diambil,
        remaining_leave: elig.eligible ? Math.max(0, quota - bersama - diambil.length) : 0,
        renewal_date: elig.renewalDate || r.renewal_date || null,
        eligible_for_leave: elig.eligible,
        status: normalizeLeaveDbStatus('', elig.eligible)
      };
    });
    try {
      await persistLeaveBalanceRows(ctx, state, normalized);
      void recordWorkspaceActivity(ctx, { module: 'leave', action: 'import_leave_xlsx', status: 'success', target_id: file.name, summary: `Import ${normalized.length} baris Annual Leave dari "${file.name}"` });
      paintLeaveTable();
      showInlineBanner(host, `Import ${normalized.length} baris Cuti selesai (${parsed.errors.length} baris error Excel dibersihkan).`, 'ok');
    } catch (err) {
      const msg = formatAppError(err);
      void recordWorkspaceActivity(ctx, { module: 'leave', action: 'import_leave_xlsx', status: 'failed', target_id: file.name, summary: `Gagal import Annual Leave dari "${file.name}"`, error_message: msg });
      showInlineBanner(host, `Gagal menyimpan data cuti: ${msg}`, 'error');
    }
  });

  warmHrmsCloudRelay(SUPABASE_URL, { isSupabaseConfigured });

  let leaveProgressTimer = null;
  let leaveProgressHideTimer = null;
  let leaveProgressValue = 0;

  const setLeaveProgress = (pct, label) => {
    if (leaveProgressHideTimer) {
      clearTimeout(leaveProgressHideTimer);
      leaveProgressHideTimer = null;
    }
    leaveProgressValue = Math.max(0, Math.min(100, Math.round(pct)));
    const targets = [
      {
        box: host.querySelector('#ops-leave-hrms-progress'),
        labelEl: host.querySelector('#ops-leave-progress-label'),
        pctEl: host.querySelector('#ops-leave-progress-pct'),
        fillEl: host.querySelector('#ops-leave-progress-fill')
      },
      {
        box: document.getElementById('ops-leave-modal-progress'),
        labelEl: document.getElementById('ops-leave-modal-progress-label'),
        pctEl: document.getElementById('ops-leave-modal-progress-pct'),
        fillEl: document.getElementById('ops-leave-modal-progress-fill')
      }
    ];
    for (const t of targets) {
      if (!t.box) continue;
      t.box.classList.remove('hidden');
      if (t.labelEl && label) t.labelEl.textContent = label;
      if (t.pctEl) t.pctEl.textContent = `${leaveProgressValue}%`;
      if (t.fillEl) t.fillEl.style.setProperty('--hrms-progress', `${leaveProgressValue}%`);
    }
  };

  const startLeaveProgressTicker = (maxPct, stepPct = 2, intervalMs = 450, labelFn = null) => {
    if (leaveProgressTimer) clearInterval(leaveProgressTimer);
    leaveProgressTimer = setInterval(() => {
      if (leaveProgressValue < maxPct) {
        const next = Math.min(maxPct, leaveProgressValue + stepPct);
        setLeaveProgress(next, labelFn ? labelFn(next) : undefined);
      }
    }, intervalMs);
  };

  const stopLeaveProgressTicker = () => {
    if (leaveProgressTimer) {
      clearInterval(leaveProgressTimer);
      leaveProgressTimer = null;
    }
  };

  const hideLeaveProgress = (delayMs = 0) => {
    stopLeaveProgressTicker();
    if (leaveProgressHideTimer) {
      clearTimeout(leaveProgressHideTimer);
      leaveProgressHideTimer = null;
    }
    const doHide = () => {
      host.querySelector('#ops-leave-hrms-progress')?.classList.add('hidden');
      document.getElementById('ops-leave-modal-progress')?.classList.add('hidden');
    };
    if (delayMs > 0) leaveProgressHideTimer = setTimeout(doHide, delayMs);
    else doHide();
  };

  const executeHrmsLeavePull = async cfgToUse => {
    setLeaveProgress(10, 'Menghubungi Cloud Relay & login ke HRMS…');
    startLeaveProgressTicker(52, 3, 450, pct => (
      pct >= 26 ? 'Menarik data cuti karyawan dari HRMS…' : 'Menghubungi Cloud Relay & login ke HRMS…'
    ));
    try {
      const res = await callHrmsLeavePullEndpoint(ctx, cfgToUse);
      stopLeaveProgressTicker();
      const rawLeaves = Array.isArray(res?.leaves) ? res.leaves : (Array.isArray(res?.data) ? res.data : []);
      if (!rawLeaves.length) {
        hideLeaveProgress(0);
        showInlineBanner(host, 'Data cuti dari HRMS kosong.', 'warn');
        return;
      }

      setLeaveProgress(60, 'Memastikan daftar karyawan & UUID database…');
      const knownEmployees = (!ctx?.isDemoMode && ctx?.supabase)
        ? await ensureLiveEmployeesLoaded(ctx)
        : getAllKnownEmployees(ctx);

      setLeaveProgress(72, `Memetakan ${rawLeaves.length} baris cuti berdasarkan NIK & Plant…`);
      const parsed = parseHrmsLeavePullRows(rawLeaves, knownEmployees, state.settings, refDate);

      if (parsed.rows.length) {
        setLeaveProgress(82, `Menyimpan ${parsed.rows.length} saldo & riwayat cuti ke database…`);
        startLeaveProgressTicker(95, 2, 350);
        await persistLeaveBalanceRows(ctx, state, parsed.rows);
        stopLeaveProgressTicker();
      }

      setLeaveProgress(98, 'Memuat ulang tabel Annual Leave…');
      paintLeaveTable();
      setLeaveProgress(100, `Sinkronisasi Cuti HRMS selesai (${parsed.rows.length} karyawan)!`);
      hideLeaveProgress(2200);
      void recordWorkspaceActivity(ctx, {
        module: 'hrms',
        action: 'pull_leave',
        status: 'success',
        summary: `Tarik ${parsed.rows.length} data Annual Leave dari HRMS via Cloud Relay`,
        details: { count: parsed.rows.length, underOneYear: parsed.underOneYearCount }
      });
      showInlineBanner(
        host,
        `Tarik Cuti HRMS selesai: ${parsed.rows.length} karyawan disinkronkan via Cloud Relay berdasarkan NIK (${parsed.underOneYearCount} belum genap 1 tahun → hak 0).`,
        'ok'
      );
    } catch (err) {
      void recordWorkspaceActivity(ctx, {
        module: 'hrms',
        action: 'pull_leave',
        status: 'failed',
        summary: 'Gagal menarik Annual Leave dari HRMS via Cloud Relay',
        error_message: formatAppError(err)
      });
      hideLeaveProgress(0);
      throw err;
    }
  };

  host.querySelector('#ops-leave-pull-hrms')?.addEventListener('click', async e => {
    const btn = e.currentTarget;
    if (!btn || btn.disabled) return;
    btn.disabled = true;
    const origText = btn.textContent;
    btn.textContent = 'Menarik Cuti HRMS…';
    try {
      const rawCfg = (typeof ctx.getHrmsConfig === 'function' ? await ctx.getHrmsConfig() : null)
        || state.hrmsConfig
        || readStoredDemoHrmsConfig();
      const cfg = normalizeHrmsConnectorConfig(rawCfg || {});
      if (!hasCompleteHrmsConnectorConfig(cfg)) {
        hideLeaveProgress(0);
        openHrmsLeaveCredsModal({
          mode: 'pull',
          initialConfig: cfg,
          onSubmit: async creds => {
            const nextCfg = normalizeHrmsConnectorConfig({
              ...cfg,
              ...creds,
              updatedAt: new Date().toISOString()
            });
            if (creds.saveToSettings && typeof ctx.onSaveHrmsConfig === 'function') {
              await Promise.resolve(ctx.onSaveHrmsConfig(nextCfg)).catch(() => {});
              state.hrmsConfig = nextCfg;
            }
            await executeHrmsLeavePull(nextCfg);
          }
        });
        return;
      }
      await executeHrmsLeavePull(cfg);
    } catch (err) {
      hideLeaveProgress(0);
      const msg = formatAppError(err, 'Gagal menarik Annual Leave dari HRMS.');
      if (/email|password|login|kredensial|konfigurasi hrms/i.test(msg)) {
        const rawCfg = (typeof ctx.getHrmsConfig === 'function' ? await Promise.resolve(ctx.getHrmsConfig()).catch(() => null) : null)
          || state.hrmsConfig
          || readStoredDemoHrmsConfig();
        openHrmsLeaveCredsModal({
          mode: 'pull',
          initialConfig: rawCfg || {},
          errorMessage: msg,
          onSubmit: async creds => {
            const nextCfg = normalizeHrmsConnectorConfig({
              ...(rawCfg || {}),
              ...creds,
              updatedAt: new Date().toISOString()
            });
            if (creds.saveToSettings && typeof ctx.onSaveHrmsConfig === 'function') {
              await Promise.resolve(ctx.onSaveHrmsConfig(nextCfg)).catch(() => {});
              state.hrmsConfig = nextCfg;
            }
            await executeHrmsLeavePull(nextCfg);
          }
        });
      } else {
        showInlineBanner(host, msg, 'error');
      }
    } finally {
      stopLeaveProgressTicker();
      btn.disabled = false;
      btn.textContent = origText;
    }
  });

  const executeHrmsLeavePost = async cfgToUse => {
    const matureRecords = buildRecords();
    const { entries = [] } = buildHrmsLeavePostPayload(matureRecords);
    if (!entries.length) {
      showInlineBanner(host, 'Belum ada data Annual Leave matang untuk dikirim ke HRMS.', 'warn');
      return;
    }
    setLeaveProgress(12, `Menghubungi Cloud Relay & login HRMS (${entries.length} karyawan)…`);
    startLeaveProgressTicker(82, 3, 450, pct => (
      pct >= 30 ? `Mengirim ${entries.length} data Annual Leave ke HRMS…` : 'Menghubungi Cloud Relay & login HRMS…'
    ));
    try {
      const res = await callHrmsLeavePostEndpoint(ctx, cfgToUse, entries);
      stopLeaveProgressTicker();
      setLeaveProgress(100, `Post Annual Leave ke HRMS selesai!`);
      hideLeaveProgress(2200);
      const updatedCount = Number(res?.updatedCount || 0);
      const insertedCount = Number(res?.insertedCount || 0);
      const skippedCount = Number(res?.skippedCount || 0);
      const summary = `Post Cuti HRMS selesai: ${updatedCount} diperbarui, ${insertedCount} ditambahkan${skippedCount ? `, ${skippedCount} dilewati` : ''}.`;
      void recordWorkspaceActivity(ctx, {
        module: 'hrms',
        action: 'post_leave',
        status: 'success',
        target_type: 'employee_leave_balances',
        summary,
        details: { sentCount: entries.length, updatedCount, insertedCount, skippedCount }
      });
      showInlineBanner(host, summary, 'ok');
    } catch (err) {
      void recordWorkspaceActivity(ctx, {
        module: 'hrms',
        action: 'post_leave',
        status: 'failed',
        target_type: 'employee_leave_balances',
        summary: `Gagal post ${entries.length} data Annual Leave ke HRMS`,
        error_message: formatAppError(err)
      });
      hideLeaveProgress(0);
      throw err;
    }
  };

  host.querySelector('#ops-leave-post-hrms')?.addEventListener('click', async e => {
    const btn = e.currentTarget;
    if (!btn || btn.disabled) return;
    const rawCfg = (typeof ctx.getHrmsConfig === 'function' ? await Promise.resolve(ctx.getHrmsConfig()).catch(() => null) : null)
      || state.hrmsConfig
      || readStoredDemoHrmsConfig();
    const cfg = normalizeHrmsConnectorConfig(rawCfg || {});
    if (!canUserPostToHrms(ctx.profile, cfg)) {
      showInlineBanner(host, 'Mode Post ke HRMS hanya aktif untuk Root Admin atau admin yang diizinkan di System Settings.', 'error');
      return;
    }
    const { entries: entriesPreview = [] } = buildHrmsLeavePostPayload(buildRecords());
    if (!entriesPreview.length) {
      showInlineBanner(host, 'Belum ada data Annual Leave matang untuk dikirim ke HRMS.', 'warn');
      return;
    }
    const { openConfirmDialog } = await import('../admin-modals.js?v=20261124-hrga-workspace-22');
    const confirmed = await openConfirmDialog({
      title: 'Post Annual Leave ke HRMS (Cloud Relay)',
      message: `Kirim ${entriesPreview.length} data Annual Leave yang sudah matang ke spreadsheet HRMS?`,
      confirmLabel: 'Post ke HRMS'
    });
    if (!confirmed) return;

    btn.disabled = true;
    const origText = btn.textContent;
    btn.textContent = 'Mengirim ke HRMS…';
    try {
      if (!hasCompleteHrmsConnectorConfig(cfg)) {
        hideLeaveProgress(0);
        openHrmsLeaveCredsModal({
          mode: 'post',
          initialConfig: cfg,
          onSubmit: async creds => {
            const nextCfg = normalizeHrmsConnectorConfig({
              ...cfg,
              ...creds,
              updatedAt: new Date().toISOString()
            });
            if (creds.saveToSettings && typeof ctx.onSaveHrmsConfig === 'function') {
              await Promise.resolve(ctx.onSaveHrmsConfig(nextCfg)).catch(() => {});
              state.hrmsConfig = nextCfg;
            }
            await executeHrmsLeavePost(nextCfg);
          }
        });
        return;
      }
      await executeHrmsLeavePost(cfg);
    } catch (err) {
      hideLeaveProgress(0);
      const msg = formatAppError(err, 'Gagal mengirim Annual Leave ke HRMS.');
      showInlineBanner(host, msg, 'error');
    } finally {
      stopLeaveProgressTicker();
      btn.disabled = false;
      btn.textContent = origText;
    }
  });
}
