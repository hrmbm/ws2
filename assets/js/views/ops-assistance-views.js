// Attendance Suite -> Employee Asistance View (Lazy-loaded, Clean UI)

import {
  ASSISTANCE_FOLLOW_UP_TYPES,
  normalizeFollowUpList,
  detectAssistanceCandidatesFromPeriodResult,
  mergeAssistanceRecordsAndCandidates,
  buildAssistanceExportAoa
} from '../assistance-logic.js?v=20261124-hrga-workspace-22';
import {
  processStaffAttendancePeriod,
  compactNik
} from '../attendance-logic.js?v=20261124-hrga-workspace-22';
import {
  getLocalTodayIso,
  formatDmyDash,
  isEmployeeActive
} from '../workspace-logic.js?v=20261124-hrga-workspace-22';
import {
  formatAppError,
  enhanceSearchableSelect,
  enhanceDmyDateInputs,
  parseDmyToIso
} from '../common.js?v=20261124-hrga-workspace-22';
import {
  loadOpsState,
  getAllKnownEmployees,
  loadXlsx,
  esc,
  showInlineBanner,
  safeRpcCall
} from './ops-core.js?v=20261124-hrga-workspace-22';

const DEMO_ASSISTANCE_STORAGE_KEY = 'hrga_demo_employee_assistance_v1';

const uiState = {
  startDate: '',
  endDate: '',
  scope: 'period', // 'period' | 'all'
  alertFilter: 'ALL',
  search: ''
};

function defaultDateWindow() {
  const today = getLocalTodayIso();
  const monthStart = `${today.slice(0, 7)}-01`;
  return { startDate: monthStart, endDate: today };
}

function readDemoRecords() {
  try {
    const raw = JSON.parse(localStorage.getItem(DEMO_ASSISTANCE_STORAGE_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function writeDemoRecords(rows = []) {
  try {
    localStorage.setItem(DEMO_ASSISTANCE_STORAGE_KEY, JSON.stringify(Array.isArray(rows) ? rows : []));
  } catch {}
}

function actorLabel(ctx) {
  return String(
    ctx?.profile?.displayName ||
    ctx?.profile?.username ||
    ctx?.profile?.employeeNik ||
    'HR'
  ).trim();
}

async function fetchAssistanceBundle(ctx, { startDate, endDate }) {
  if (ctx?.isDemoMode || !ctx?.supabase) {
    const ops = await loadOpsState(ctx, { domain: 'all' });
    const periodResult = processStaffAttendancePeriod(
      {
        employees: getAllKnownEmployees(ctx, ops),
        rawEvents: ops.rawEvents || [],
        reviews: ops.reviews || [],
        leaveRequests: ops.leaveRequests || [],
        calendarDays: ops.calendarDays || [],
        settings: ops.settings || {}
      },
      { startDate, endDate, entityFilter: 'ALL' }
    );
    const periodKey = `${startDate}__${endDate}`;
    const candidates = detectAssistanceCandidatesFromPeriodResult(periodResult, { periodKey });
    const activeEmployees = getAllKnownEmployees(ctx, ops)
      .filter(e => isEmployeeActive(e))
      .map(e => ({
        id: e.id || null,
        employee_no: String(e.employee_no || '').trim(),
        norm_nik: compactNik(e.employee_no || ''),
        full_name: String(e.full_name || '').trim(),
        department: String(e.department || '').trim()
      }));
    return {
      window: { startDate, endDate, periodKey },
      candidates,
      records: readDemoRecords(),
      activeEmployees
    };
  }

  const rpcRes = await safeRpcCall(ctx.supabase, 'get_employee_assistance_bundle_rpc', {
    p_start_date: startDate,
    p_end_date: endDate
  });
  if (rpcRes?.error) {
    throw rpcRes.error;
  }
  const payload = rpcRes?.data && typeof rpcRes.data === 'object' ? rpcRes.data : {};
  return {
    window: payload.window || { startDate, endDate, periodKey: `${startDate}__${endDate}` },
    candidates: Array.isArray(payload.candidates) ? payload.candidates : [],
    records: Array.isArray(payload.records) ? payload.records : [],
    activeEmployees: Array.isArray(payload.activeEmployees) ? payload.activeEmployees : []
  };
}

function buildPersistPayload(row = {}, ctx) {
  const normNik = compactNik(row.norm_nik || row.employee_no);
  return {
    employee_id: row.employee_id || null,
    employee_no: String(row.employee_no || '').trim(),
    norm_nik: normNik,
    employee_name: String(row.employee_name || '').trim(),
    department: String(row.department || '').trim(),
    alert_type: String(row.alert_type || '').trim() || 'Manual Alert',
    alert_source: row.alert_source === 'auto' ? 'auto' : 'manual',
    trigger_code: ['S', 'A', 'MANUAL'].includes(String(row.trigger_code || '').toUpperCase())
      ? String(row.trigger_code).toUpperCase()
      : 'MANUAL',
    trigger_count: Number(row.trigger_count || 0),
    trigger_dates: Array.isArray(row.trigger_dates) ? row.trigger_dates : [],
    period_key: String(row.period_key || '').trim(),
    follow_ups: normalizeFollowUpList(row.follow_ups),
    feedback: String(row.feedback || '').trim(),
    feedback_date: row.feedback_date || null,
    notes: String(row.notes || '').trim(),
    status: String(row.status || 'open').trim() || 'open',
    updated_by: actorLabel(ctx),
    updated_at: new Date().toISOString()
  };
}

async function saveAssistanceRecord(ctx, row = {}) {
  const payload = buildPersistPayload(row, ctx);

  if (ctx?.isDemoMode || !ctx?.supabase) {
    const existing = readDemoRecords();
    const next = [...existing];
    const nowIso = new Date().toISOString();
    const matchIdx = !row.isUnsavedAuto && row.id
      ? next.findIndex(r => r.id === row.id)
      : (payload.alert_source === 'auto'
        ? next.findIndex(r => r.alert_source === 'auto' && r.norm_nik === payload.norm_nik && r.period_key === payload.period_key && r.trigger_code === payload.trigger_code)
        : -1);

    if (matchIdx >= 0) {
      next[matchIdx] = { ...next[matchIdx], ...payload };
    } else {
      next.unshift({
        id: `demo-ast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        created_by: actorLabel(ctx),
        created_at: nowIso,
        ...payload
      });
    }
    writeDemoRecords(next);
    return;
  }

  const isPersistedUuid = row.id && !String(row.id).startsWith('auto::');
  if (isPersistedUuid) {
    const { error } = await ctx.supabase
      .from('employee_assistance_records')
      .update(payload)
      .eq('id', row.id);
    if (error) throw error;
    return;
  }

  if (payload.alert_source === 'auto') {
    const { data: dupRow, error: dupErr } = await ctx.supabase
      .from('employee_assistance_records')
      .select('id')
      .eq('alert_source', 'auto')
      .eq('norm_nik', payload.norm_nik)
      .eq('period_key', payload.period_key)
      .eq('trigger_code', payload.trigger_code)
      .maybeSingle();
    if (!dupErr && dupRow?.id) {
      const { error: updErr } = await ctx.supabase
        .from('employee_assistance_records')
        .update(payload)
        .eq('id', dupRow.id);
      if (updErr) throw updErr;
      return;
    }
  }

  const insertPayload = {
    ...payload,
    created_by: actorLabel(ctx)
  };
  const { error } = await ctx.supabase
    .from('employee_assistance_records')
    .insert(insertPayload);
  if (error) throw error;
}

async function persistAllAutoRows(ctx, unsavedAutoRows = []) {
  if (!unsavedAutoRows.length) return 0;
  let savedCount = 0;
  for (const r of unsavedAutoRows) {
    await saveAssistanceRecord(ctx, r);
    savedCount += 1;
  }
  return savedCount;
}

async function removeOrDismissAssistanceRecord(ctx, row = {}) {
  if (!row) return;
  if (row.alert_source === 'auto') {
    await saveAssistanceRecord(ctx, { ...row, status: 'dismissed' });
    return;
  }
  if (ctx?.isDemoMode || !ctx?.supabase) {
    const filtered = readDemoRecords().filter(r => r.id !== row.id);
    writeDemoRecords(filtered);
    return;
  }
  if (row.id && !String(row.id).startsWith('auto::')) {
    const { error } = await ctx.supabase
      .from('employee_assistance_records')
      .delete()
      .eq('id', row.id);
    if (error) throw error;
  }
}

function renderFollowUpsCellHtml(followUps = []) {
  const list = normalizeFollowUpList(followUps);
  if (!list.length) return '<span class="muted">-</span>';
  return `<div class="ast-followup-stack">${list.map(item => {
    const dt = item.date ? formatDmyDash(item.date, '') : '';
    const toneClass = item.type === 'Surat Peringatan'
      ? 'ast-tag-danger'
      : (item.type === 'Teguran Lisan' ? 'ast-tag-warn' : 'ast-tag-info');
    return `<div class="ast-followup-item">
      <span class="ast-tag ${toneClass}">${esc(item.type)}</span>
      ${dt ? `<span class="ast-date-chip">${esc(dt)}</span>` : ''}
      ${item.note ? `<div class="ast-note-sub">${esc(item.note)}</div>` : ''}
    </div>`;
  }).join('')}</div>`;
}

function renderAlertCellHtml(row = {}) {
  const dates = Array.isArray(row.trigger_dates) ? row.trigger_dates : [];
  const isSick = row.trigger_code === 'S';
  const isAbsent = row.trigger_code === 'A';
  const badgeClass = isAbsent ? 'ast-tag-danger' : (isSick ? 'ast-tag-warn' : 'ast-tag-neutral');
  const datesLabel = dates.length
    ? dates.map(d => formatDmyDash(d, d)).join(', ')
    : '';
  return `<div class="ast-alert-cell">
    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
      <span class="ast-tag ${badgeClass}">${esc(row.alert_type || '-')}</span>
      ${row.isUnsavedAuto ? '<span class="ast-tag ast-tag-auto">Auto</span>' : ''}
    </div>
    ${datesLabel ? `<div class="ast-date-sub">${esc(`${dates.length} hari: ${datesLabel}`)}</div>` : ''}
  </div>`;
}

function openAssistanceModal({ row = null, activeEmployees = [], periodKey = '', onSave }) {
  document.getElementById('ast-entry-modal')?.remove();

  const isManualNew = !row;
  const target = row || {
    employee_id: null,
    employee_no: '',
    norm_nik: '',
    employee_name: '',
    department: '',
    alert_type: '',
    alert_source: 'manual',
    trigger_code: 'MANUAL',
    trigger_count: 0,
    trigger_dates: [],
    period_key: periodKey,
    follow_ups: [{ type: ASSISTANCE_FOLLOW_UP_TYPES[0], date: getLocalTodayIso(), note: '' }],
    feedback: '',
    feedback_date: '',
    notes: '',
    status: 'open',
    isUnsavedAuto: false
  };

  let followUps = normalizeFollowUpList(target.follow_ups);
  if (!followUps.length) {
    followUps = [{ type: ASSISTANCE_FOLLOW_UP_TYPES[0], date: getLocalTodayIso(), note: '' }];
  }

  const empOptionsHtml = activeEmployees.map(emp => {
    const label = emp.employee_no
      ? `${emp.employee_no} — ${emp.full_name}${emp.department ? ` (${emp.department})` : ''}`
      : `${emp.full_name}`;
    const selected = compactNik(emp.employee_no) && compactNik(emp.employee_no) === compactNik(target.employee_no);
    return `<option value="${esc(emp.employee_no)}" data-name="${esc(emp.full_name)}" data-dept="${esc(emp.department)}" data-id="${esc(emp.id || '')}" ${selected ? 'selected' : ''}>${esc(label)}</option>`;
  }).join('');

  const modal = document.createElement('div');
  modal.id = 'ast-entry-modal';
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="ast-modal-card">
      <div class="modal-head" style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
        <h3 style="margin:0;">${isManualNew ? 'Tambah Employee Asistance' : 'Tindak Lanjut & Feedback'}</h3>
        <button type="button" class="btn btn-secondary btn-sm" id="ast-modal-close">Tutup</button>
      </div>
      <form id="ast-modal-form" style="display:grid;gap:14px;margin-top:14px;">
        <div class="ast-modal-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;">
          ${isManualNew ? `
            <div style="grid-column:1 / -1;">
              <label class="field-label" for="ast-emp-select">Karyawan (Nama / NIK)</label>
              <select id="ast-emp-select" class="input" required>
                <option value="">-- Pilih Karyawan --</option>
                ${empOptionsHtml}
              </select>
            </div>
            <div>
              <label class="field-label" for="ast-manual-name">Nama Karyawan</label>
              <input id="ast-manual-name" class="input" type="text" value="${esc(target.employee_name)}" required />
            </div>
            <div>
              <label class="field-label" for="ast-manual-nik">NIK</label>
              <input id="ast-manual-nik" class="input" type="text" value="${esc(target.employee_no)}" required />
            </div>
          ` : `
            <div>
              <label class="field-label">Nama</label>
              <input class="input" type="text" value="${esc(target.employee_name || '-')}" readonly />
            </div>
            <div>
              <label class="field-label">NIK</label>
              <input class="input" type="text" value="${esc(target.employee_no || '-')}" readonly />
            </div>
          `}
          <div style="grid-column:1 / -1;">
            <label class="field-label" for="ast-alert-type">Jenis Alert</label>
            <input id="ast-alert-type" class="input" type="text" list="ast-alert-presets" value="${esc(target.alert_type)}" placeholder="Contoh: Sakit >= 3 Hari / Mangkir (A) >= 1 Hari / Konseling Khusus" ${target.alert_source === 'auto' ? 'readonly' : 'required'} />
            <datalist id="ast-alert-presets">
              <option value="Sakit >= 3 Hari"></option>
              <option value="Mangkir (A) >= 1 Hari"></option>
              <option value="Keterlambatan Berulang"></option>
              <option value="Konseling Kinerja / Kehadiran"></option>
            </datalist>
          </div>
        </div>

        <div style="border:1px solid var(--border);border-radius:10px;padding:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;">
            <strong style="font-size:13px;">Jenis Tindak Lanjut / Tanggal</strong>
            <button type="button" class="btn btn-secondary btn-sm" id="ast-add-followup">+ Tambah Tindak Lanjut</button>
          </div>
          <div id="ast-followup-rows" style="display:grid;gap:8px;"></div>
        </div>

        <div style="display:grid;grid-template-columns:2fr 1fr;gap:12px;">
          <div>
            <label class="field-label" for="ast-feedback-text">Feed Back</label>
            <textarea id="ast-feedback-text" class="input" rows="2" placeholder="Hasil / respon karyawan...">${esc(target.feedback || '')}</textarea>
          </div>
          <div>
            <label class="field-label" for="ast-feedback-date">Tanggal Feed Back</label>
            <input id="ast-feedback-date" class="input" type="date" value="${esc(target.feedback_date || '')}" />
          </div>
        </div>

        <div>
          <label class="field-label" for="ast-notes-text">Keterangan</label>
          <textarea id="ast-notes-text" class="input" rows="2" placeholder="Catatan tambahan...">${esc(target.notes || '')}</textarea>
        </div>

        <div id="ast-modal-err" style="color:var(--danger);font-size:12px;"></div>

        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">
          <button type="button" class="btn btn-secondary" id="ast-modal-cancel">Batal</button>
          <button type="submit" class="btn btn-primary" id="ast-modal-submit">Simpan</button>
        </div>
      </form>
    </div>
  `;

  document.body.appendChild(modal);
  enhanceDmyDateInputs(modal);

  const empSelect = modal.querySelector('#ast-emp-select');
  if (empSelect) {
    enhanceSearchableSelect(empSelect, { placeholder: 'Cari nama atau NIK karyawan...' });
    empSelect.addEventListener('change', () => {
      const opt = empSelect.selectedOptions?.[0];
      if (!opt) return;
      const nikInput = modal.querySelector('#ast-manual-nik');
      const nameInput = modal.querySelector('#ast-manual-name');
      if (nikInput && opt.value) nikInput.value = opt.value;
      if (nameInput && opt.dataset?.name) nameInput.value = opt.dataset.name;
    });
  }

  const rowsWrap = modal.querySelector('#ast-followup-rows');

  function syncFollowUpsFromDom() {
    const itemEls = [...rowsWrap.querySelectorAll('.ast-fu-edit-row')];
    followUps = itemEls.map(el => ({
      type: el.querySelector('.ast-fu-type')?.value || ASSISTANCE_FOLLOW_UP_TYPES[0],
      date: parseDmyToIso(el.querySelector('.ast-fu-date')?.value || '') || '',
      note: String(el.querySelector('.ast-fu-note')?.value || '').trim()
    }));
  }

  function renderFollowUpEditorRows() {
    rowsWrap.innerHTML = followUps.map((item, idx) => `
      <div class="ast-fu-edit-row" style="display:grid;grid-template-columns:180px 145px 1fr auto;gap:8px;align-items:center;">
        <select class="input ast-fu-type">
          ${ASSISTANCE_FOLLOW_UP_TYPES.map(opt => `<option value="${esc(opt)}" ${item.type === opt ? 'selected' : ''}>${esc(opt)}</option>`).join('')}
        </select>
        <input class="input ast-fu-date" type="date" value="${esc(item.date || '')}" />
        <input class="input ast-fu-note" type="text" value="${esc(item.note || '')}" placeholder="Catatan tindak lanjut (opsional)" />
        <button type="button" class="btn btn-secondary btn-sm ast-fu-del" data-idx="${idx}" title="Hapus baris" ${followUps.length <= 1 ? 'disabled' : ''}>✕</button>
      </div>
    `).join('');
    enhanceDmyDateInputs(rowsWrap);
    rowsWrap.querySelectorAll('.ast-fu-del').forEach(btn => {
      btn.addEventListener('click', () => {
        syncFollowUpsFromDom();
        const idx = Number(btn.dataset.idx);
        if (followUps.length > 1 && Number.isInteger(idx)) {
          followUps.splice(idx, 1);
          renderFollowUpEditorRows();
        }
      });
    });
  }

  renderFollowUpEditorRows();

  modal.querySelector('#ast-add-followup')?.addEventListener('click', () => {
    syncFollowUpsFromDom();
    followUps.push({ type: ASSISTANCE_FOLLOW_UP_TYPES[0], date: getLocalTodayIso(), note: '' });
    renderFollowUpEditorRows();
  });

  const closeModal = () => {
    document.removeEventListener('keydown', escHandler);
    modal.remove();
  };
  const escHandler = ev => {
    if (ev.key === 'Escape') closeModal();
  };
  document.addEventListener('keydown', escHandler);
  modal.querySelector('#ast-modal-close')?.addEventListener('click', closeModal);
  modal.querySelector('#ast-modal-cancel')?.addEventListener('click', closeModal);

  modal.querySelector('#ast-modal-form')?.addEventListener('submit', async ev => {
    ev.preventDefault();
    syncFollowUpsFromDom();
    const errEl = modal.querySelector('#ast-modal-err');
    const submitBtn = modal.querySelector('#ast-modal-submit');
    if (errEl) errEl.textContent = '';

    const selOpt = empSelect?.selectedOptions?.[0];
    const employeeNo = isManualNew
      ? String(modal.querySelector('#ast-manual-nik')?.value || '').trim()
      : target.employee_no;
    const employeeName = isManualNew
      ? String(modal.querySelector('#ast-manual-name')?.value || '').trim()
      : target.employee_name;
    const department = isManualNew
      ? String(selOpt?.dataset?.dept || '').trim()
      : target.department;
    const employeeId = isManualNew
      ? (selOpt?.dataset?.id || null)
      : target.employee_id;
    const alertType = String(modal.querySelector('#ast-alert-type')?.value || '').trim();
    const feedback = String(modal.querySelector('#ast-feedback-text')?.value || '').trim();
    const feedbackDate = parseDmyToIso(modal.querySelector('#ast-feedback-date')?.value || '') || null;
    const notes = String(modal.querySelector('#ast-notes-text')?.value || '').trim();

    if (!employeeName || !employeeNo || !alertType) {
      if (errEl) errEl.textContent = 'Nama, NIK, dan Jenis Alert wajib diisi.';
      return;
    }

    const cleanedFollowUps = normalizeFollowUpList(followUps);
    const nextRow = {
      ...target,
      employee_id: employeeId,
      employee_no: employeeNo,
      norm_nik: compactNik(employeeNo),
      employee_name: employeeName,
      department,
      alert_type: alertType,
      period_key: target.period_key || periodKey,
      follow_ups: cleanedFollowUps,
      feedback,
      feedback_date: feedbackDate,
      notes,
      status: feedback ? 'closed' : (cleanedFollowUps.length ? 'in_progress' : 'open')
    };

    try {
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Menyimpan...';
      }
      await onSave(nextRow);
      closeModal();
    } catch (err) {
      if (errEl) errEl.textContent = formatAppError(err, 'Gagal menyimpan data Employee Asistance.');
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Simpan';
      }
    }
  });
}

export async function renderEmployeeAssistanceView(host, ctx) {
  if (!uiState.startDate || !uiState.endDate) {
    const def = defaultDateWindow();
    uiState.startDate = def.startDate;
    uiState.endDate = def.endDate;
  }

  host.innerHTML = `
    <div class="ops-wrap">
      <div class="ops-card" style="padding:14px 16px;">
        <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap;">
          <div style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;">
            <div>
              <label class="field-label" for="ast-start-date">Dari Tanggal</label>
              <input id="ast-start-date" class="input" type="date" value="${esc(uiState.startDate)}" style="min-width:142px;" />
            </div>
            <div>
              <label class="field-label" for="ast-end-date">Sampai Tanggal</label>
              <input id="ast-end-date" class="input" type="date" value="${esc(uiState.endDate)}" style="min-width:142px;" />
            </div>
            <div>
              <label class="field-label" for="ast-scope">Tampilan Data</label>
              <select id="ast-scope" class="input">
                <option value="period" ${uiState.scope === 'period' ? 'selected' : ''}>Periode Dipilih + Auto Alert</option>
                <option value="all" ${uiState.scope === 'all' ? 'selected' : ''}>Semua Riwayat + Auto Alert</option>
              </select>
            </div>
            <div>
              <label class="field-label" for="ast-alert-filter">Jenis Alert</label>
              <select id="ast-alert-filter" class="input">
                <option value="ALL" ${uiState.alertFilter === 'ALL' ? 'selected' : ''}>Semua Alert</option>
                <option value="S" ${uiState.alertFilter === 'S' ? 'selected' : ''}>Sakit &gt;= 3 Hari</option>
                <option value="A" ${uiState.alertFilter === 'A' ? 'selected' : ''}>Mangkir (A) &gt;= 1 Hari</option>
                <option value="MANUAL" ${uiState.alertFilter === 'MANUAL' ? 'selected' : ''}>Input Manual</option>
              </select>
            </div>
            <div>
              <label class="field-label" for="ast-search">Cari</label>
              <input id="ast-search" class="input" type="search" value="${esc(uiState.search)}" placeholder="Nama / NIK / Alert..." style="min-width:190px;" />
            </div>
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary" id="ast-refresh-btn">Muat Ulang</button>
            <button type="button" class="btn btn-secondary hidden" id="ast-sync-auto-btn">Simpan Auto-Alert</button>
            <button type="button" class="btn btn-secondary" id="ast-export-btn">Export Excel</button>
            <button type="button" class="btn btn-primary" id="ast-add-manual-btn">+ Tambah Manual</button>
          </div>
        </div>
        <div id="ast-banner-slot" style="margin-top:10px;"></div>
      </div>

      <div class="ops-card" style="padding:0;overflow:hidden;">
        <div style="overflow-x:auto;">
          <table class="data-table" id="ast-table">
            <thead>
              <tr>
                <th style="width:52px;text-align:center;">No</th>
                <th style="min-width:180px;">Nama</th>
                <th style="min-width:110px;">NIK</th>
                <th style="min-width:210px;">Jenis Alert</th>
                <th style="min-width:230px;">Jenis Tindak lanjut / tanggal</th>
                <th style="min-width:190px;">Feed back / tanggal</th>
                <th style="min-width:170px;">Keterangan</th>
                <th style="width:120px;text-align:center;">Aksi</th>
              </tr>
            </thead>
            <tbody id="ast-tbody">
              <tr><td colspan="8" style="text-align:center;padding:24px;">Memuat data...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  enhanceDmyDateInputs(host);

  let currentBundle = {
    window: { startDate: uiState.startDate, endDate: uiState.endDate, periodKey: `${uiState.startDate}__${uiState.endDate}` },
    candidates: [],
    records: [],
    activeEmployees: []
  };
  let filteredRows = [];

  const tbody = host.querySelector('#ast-tbody');
  const syncAutoBtn = host.querySelector('#ast-sync-auto-btn');
  const bannerSlot = host.querySelector('#ast-banner-slot');

  function applyAndRenderRows() {
    const merged = mergeAssistanceRecordsAndCandidates(
      currentBundle.records,
      currentBundle.candidates,
      {
        periodKey: currentBundle.window?.periodKey || `${uiState.startDate}__${uiState.endDate}`,
        includeAllSaved: uiState.scope === 'all'
      }
    );

    const q = String(uiState.search || '').trim().toLowerCase();
    filteredRows = merged.filter(row => {
      if (uiState.alertFilter === 'S' && row.trigger_code !== 'S') return false;
      if (uiState.alertFilter === 'A' && row.trigger_code !== 'A') return false;
      if (uiState.alertFilter === 'MANUAL' && row.alert_source !== 'manual') return false;
      if (!q) return true;
      const haystack = [
        row.employee_name,
        row.employee_no,
        row.department,
        row.alert_type,
        row.feedback,
        row.notes,
        ...(row.follow_ups || []).map(f => `${f.type} ${f.date} ${f.note}`)
      ].join(' ').toLowerCase();
      return haystack.includes(q);
    });

    const unsavedAutoCount = filteredRows.filter(r => r.isUnsavedAuto).length;
    if (syncAutoBtn) {
      syncAutoBtn.classList.toggle('hidden', unsavedAutoCount === 0);
      syncAutoBtn.textContent = unsavedAutoCount > 0
        ? `Simpan Auto-Alert (${unsavedAutoCount})`
        : 'Simpan Auto-Alert';
    }

    if (!filteredRows.length) {
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:24px;" class="muted">Tidak ada data alert atau tindak lanjut pada periode ini.</td></tr>';
      return;
    }

    tbody.innerHTML = filteredRows.map((row, idx) => {
      const fbDate = row.feedback_date ? formatDmyDash(row.feedback_date, '') : '';
      const fbHtml = (row.feedback || fbDate)
        ? `<div>${row.feedback ? esc(row.feedback) : '<span class="muted">-</span>'}${fbDate ? `<div class="ast-date-chip" style="margin-top:4px;">${esc(fbDate)}</div>` : ''}</div>`
        : '<span class="muted">-</span>';

      return `
        <tr data-row-idx="${idx}">
          <td style="text-align:center;">${idx + 1}</td>
          <td>
            <div style="font-weight:600;">${esc(row.employee_name || '-')}</div>
            ${row.department ? `<div class="ast-dept-sub">${esc(row.department)}</div>` : ''}
          </td>
          <td style="font-family:var(--font-mono,monospace);font-size:12px;">${esc(row.employee_no || '-')}</td>
          <td>${renderAlertCellHtml(row)}</td>
          <td>${renderFollowUpsCellHtml(row.follow_ups)}</td>
          <td>${fbHtml}</td>
          <td>${row.notes ? esc(row.notes) : '<span class="muted">-</span>'}</td>
          <td style="text-align:center;white-space:nowrap;">
            <button type="button" class="btn btn-secondary btn-sm ast-edit-btn" data-idx="${idx}">Isi</button>
            <button type="button" class="btn btn-secondary btn-sm ast-del-btn" data-idx="${idx}" title="Hapus / Tutup">✕</button>
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.ast-edit-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const row = filteredRows[Number(btn.dataset.idx)];
        if (!row) return;
        openAssistanceModal({
          row,
          activeEmployees: currentBundle.activeEmployees,
          periodKey: currentBundle.window?.periodKey || `${uiState.startDate}__${uiState.endDate}`,
          onSave: async nextRow => {
            await saveAssistanceRecord(ctx, nextRow);
            await reloadData();
            showInlineBanner(bannerSlot, 'Data Employee Asistance berhasil disimpan.', 'success');
          }
        });
      });
    });

    tbody.querySelectorAll('.ast-del-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const row = filteredRows[Number(btn.dataset.idx)];
        if (!row) return;
        btn.disabled = true;
        try {
          await removeOrDismissAssistanceRecord(ctx, row);
          await reloadData();
        } catch (err) {
          showInlineBanner(bannerSlot, formatAppError(err, 'Gagal menghapus baris.'), 'error');
          btn.disabled = false;
        }
      });
    });
  }

  async function reloadData() {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:24px;">Memuat data...</td></tr>';
    try {
      currentBundle = await fetchAssistanceBundle(ctx, {
        startDate: uiState.startDate,
        endDate: uiState.endDate
      });
      applyAndRenderRows();
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:24px;color:var(--danger);">${esc(formatAppError(err, 'Gagal memuat data Employee Asistance.'))}</td></tr>`;
    }
  }

  host.querySelector('#ast-start-date')?.addEventListener('change', ev => {
    const iso = parseDmyToIso(ev.target.value);
    if (iso) {
      uiState.startDate = iso;
      if (uiState.endDate && uiState.endDate < uiState.startDate) uiState.endDate = uiState.startDate;
      void reloadData();
    }
  });

  host.querySelector('#ast-end-date')?.addEventListener('change', ev => {
    const iso = parseDmyToIso(ev.target.value);
    if (iso) {
      uiState.endDate = iso;
      if (uiState.startDate && uiState.endDate < uiState.startDate) uiState.startDate = uiState.endDate;
      void reloadData();
    }
  });

  host.querySelector('#ast-scope')?.addEventListener('change', ev => {
    uiState.scope = ev.target.value === 'all' ? 'all' : 'period';
    applyAndRenderRows();
  });

  host.querySelector('#ast-alert-filter')?.addEventListener('change', ev => {
    uiState.alertFilter = ev.target.value || 'ALL';
    applyAndRenderRows();
  });

  host.querySelector('#ast-search')?.addEventListener('input', ev => {
    uiState.search = ev.target.value || '';
    applyAndRenderRows();
  });

  host.querySelector('#ast-refresh-btn')?.addEventListener('click', () => {
    void reloadData();
  });

  syncAutoBtn?.addEventListener('click', async () => {
    const unsaved = filteredRows.filter(r => r.isUnsavedAuto);
    if (!unsaved.length) return;
    syncAutoBtn.disabled = true;
    try {
      const count = await persistAllAutoRows(ctx, unsaved);
      await reloadData();
      showInlineBanner(bannerSlot, `${count} alert otomatis berhasil disimpan ke database.`, 'success');
    } catch (err) {
      showInlineBanner(bannerSlot, formatAppError(err, 'Gagal menyimpan auto-alert.'), 'error');
    } finally {
      syncAutoBtn.disabled = false;
    }
  });

  host.querySelector('#ast-add-manual-btn')?.addEventListener('click', () => {
    openAssistanceModal({
      row: null,
      activeEmployees: currentBundle.activeEmployees,
      periodKey: currentBundle.window?.periodKey || `${uiState.startDate}__${uiState.endDate}`,
      onSave: async nextRow => {
        await saveAssistanceRecord(ctx, nextRow);
        await reloadData();
        showInlineBanner(bannerSlot, 'Catatan Employee Asistance ditambahkan.', 'success');
      }
    });
  });

  host.querySelector('#ast-export-btn')?.addEventListener('click', async () => {
    try {
      const XLSX = await loadXlsx();
      const aoa = buildAssistanceExportAoa(filteredRows);
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = [
        { wch: 5 },
        { wch: 28 },
        { wch: 14 },
        { wch: 30 },
        { wch: 36 },
        { wch: 28 },
        { wch: 24 }
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Employee Asistance');
      XLSX.writeFile(wb, `Employee_Asistance_${uiState.startDate}_${uiState.endDate}.xlsx`);
    } catch (err) {
      showInlineBanner(bannerSlot, formatAppError(err, 'Gagal mengekspor Excel.'), 'error');
    }
  });

  await reloadData();
}
