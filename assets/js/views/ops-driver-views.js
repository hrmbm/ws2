// Operational Driver Views: Manual Schedule, Attendance Reconciliation + Overnight Abnormal Case,
// Driver Reports, Vehicle Reports, and Driver Schedule Import/Template Actions
import { compactNik } from '../attendance-logic.js?v=20261124-hrga-workspace-22';
import {
  getLocalTodayIso,
  getLocalCurrentMonthKey,
  getCurrentDriverHalfPeriod,
  formatDmyDash
} from '../workspace-logic.js?v=20261124-hrga-workspace-22';
import {
  formatAppError,
  enhanceSearchableSelect,
  renderChunkedRows
} from '../common.js?v=20261124-hrga-workspace-22';
import { recordWorkspaceActivity } from '../activity-log.js?v=20261124-hrga-workspace-22';
import {
  OPS_SETTINGS_KEY,
  DRIVER_ADJUSTMENTS_KEY,
  loadOpsState,
  invalidateOpsStateCache,
  saveDemoOpsState,
  syncOpsStateCache,
  getAllKnownEmployees,
  loadDriverLogicModule,
  loadDriverReportsModule,
  loadOpsSeedModule,
  esc,
  fmtIdr,
  showInlineBanner,
  exportSheetXlsx,
  exportMultiSheetObjectsXlsx,
  getOpsDataRevision
} from './ops-core.js?v=20261124-hrga-workspace-22';

const _driverRecMemo = new Map();

function reconcileDriverMemoized({
  monthKey,
  halfPeriod,
  drivers,
  schedules,
  rawEvents,
  reconciliations,
  calendarDays,
  settings,
  reconcileDriverSchedulesAndAttendance
}) {
  const key = [
    getOpsDataRevision(),
    monthKey,
    halfPeriod,
    drivers?.length || 0,
    schedules?.length || 0,
    rawEvents?.length || 0,
    reconciliations?.length || 0,
    calendarDays?.length || 0
  ].join('|');
  if (_driverRecMemo.has(key)) {
    return _driverRecMemo.get(key);
  }
  const result = reconcileDriverSchedulesAndAttendance({
    monthKey,
    halfPeriod,
    drivers,
    schedules,
    rawEvents,
    reconciliations,
    calendarDays,
    settings
  });
  if (_driverRecMemo.size > 12) _driverRecMemo.clear();
  _driverRecMemo.set(key, result);
  return result;
}

export async function renderDriverScheduleView(host, ctx) {
  const [state, { getEligibleDrivers, normalizeScheduleActivities, validateDriverSchedules }, { SEED_DRIVERS }] = await Promise.all([
    loadOpsState(ctx, false, { domain: 'driver_schedule' }),
    loadDriverLogicModule(),
    loadOpsSeedModule()
  ]);
  const allEmployees = getAllKnownEmployees(ctx);
  const eligibleDrivers = getEligibleDrivers(allEmployees, state.settings);
  const driverList = eligibleDrivers.length ? eligibleDrivers : getEligibleDrivers(SEED_DRIVERS, state.settings);
  const validation = validateDriverSchedules(state.driverSchedules, allEmployees, state.settings);
  const drvCfg = state.settings.driver;

  document.getElementById('ops-ds-modal')?.remove();

  host.innerHTML = `
    <div class="ops-stack">
      ${validation.conflicts.length || validation.nikWarnings.length ? `
        <div class="ops-flash-banner ops-flash-warn" role="alert">
          <b>Peringatan Validasi:</b> ${validation.conflicts.length} konflik jam bentrok, ${validation.nikWarnings.length} catatan NIK.
          ${validation.conflicts.map(c => `<div>• ${esc(c.message)}</div>`).join('')}
          ${validation.nikWarnings.map(w => `<div>• ${esc(w.message)}</div>`).join('')}
        </div>
      ` : ''}

      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Daftar Jadwal Manual Driver (${state.driverSchedules.length})</h2>
          </div>
          <div class="ops-actions">
            <button type="button" class="btn btn-primary" id="ops-ds-open-modal">+ Tambah Jadwal</button>
          </div>
        </div>

        <div class="table-wrap" style="margin-top:12px">
          <table>
            <thead>
              <tr><th>Tanggal</th><th>Driver</th><th>Departemen</th><th>Rincian Kegiatan &amp; Estimasi Jam</th><th>Aksi</th></tr>
            </thead>
            <tbody id="ops-ds-tbody"></tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  renderChunkedRows(
    host.querySelector('#ops-ds-tbody'),
    state.driverSchedules,
    s => {
      const acts = normalizeScheduleActivities(s);
      const actsHtml = acts.map(a => `
        <div class="drv-act-pill-line">
          <code>${esc(a.start_time)} – ${a.is_until_home ? 'Pulang' : esc(a.end_time)}</code>
          <span>${esc(a.activity || '-')}</span>
        </div>
      `).join('');
      return `
        <tr>
          <td data-sort-value="${esc(s.work_date || '')}"><b>${esc(formatDmyDash(s.work_date))}</b></td>
          <td><b>${esc(s.driver_name)}</b><br><small><code>${esc(s.employee_no)}</code></small></td>
          <td><span class="pill">${esc(String(s.section || 'Support').toUpperCase())}</span></td>
          <td>${actsHtml}</td>
          <td>
            <div class="ops-actions">
              <button type="button" class="btn btn-sm btn-secondary ops-ds-add-dept" data-date="${esc(s.work_date)}" data-nik="${esc(s.employee_no)}">+ Dept Lain</button>
              <button type="button" class="btn btn-sm btn-secondary ops-ds-del" data-id="${esc(s.id)}">Hapus</button>
            </div>
          </td>
        </tr>
      `;
    },
    {
      initialCount: 25,
      chunkSize: 35,
      emptyHtml: '<tr><td colspan="5" class="empty">Belum ada jadwal driver tersimpan.</td></tr>'
    }
  );

  const buildTime24Html = (prefix, label, val = '') => {
    const parts = String(val || '').match(/^(\d{1,2}):(\d{2})$/);
    const hh = parts ? parts[1].padStart(2, '0') : '';
    const mm = parts ? parts[2].padStart(2, '0') : '';
    return `
      <div class="ops-time24-group" role="group" aria-label="${esc(label)} (24 Jam)">
        <input type="text" inputmode="numeric" maxlength="2" class="input ops-time24-hh ${prefix}-hh" value="${esc(hh)}" placeholder="JJ" aria-label="${esc(label)} Jam (00-23)">
        <span class="ops-time24-sep">:</span>
        <input type="text" inputmode="numeric" maxlength="2" class="input ops-time24-mm ${prefix}-mm" value="${esc(mm)}" placeholder="MM" aria-label="${esc(label)} Menit (00-59)">
      </div>
    `;
  };

  const readTime24Value = (rowEl, prefix) => {
    const hhRaw = String(rowEl?.querySelector(`.${prefix}-hh`)?.value || '').replace(/\D/g, '');
    const mmRaw = String(rowEl?.querySelector(`.${prefix}-mm`)?.value || '').replace(/\D/g, '');
    if (!hhRaw && !mmRaw) return '';
    if (!hhRaw) return '';
    const hhNum = Math.min(23, Math.max(0, Number(hhRaw)));
    const mmNum = mmRaw === '' ? 0 : Math.min(59, Math.max(0, Number(mmRaw)));
    return `${String(hhNum).padStart(2, '0')}:${String(mmNum).padStart(2, '0')}`;
  };

  const openDriverScheduleModal = ({ preDate = getLocalTodayIso(), preDriver = '', preSection = '' } = {}) => {
    document.getElementById('ops-ds-modal')?.remove();
    const chosenDriver = preDriver || driverList[0]?.employee_no || '';
    const chosenSection = preSection || drvCfg.sections[0] || 'Support';

    const buildActivityRowHtml = idx => `
      <div class="drv-act-row drv-act-modal-row">
        <label class="ops-field drv-act-desc-wrap"><span>Kegiatan #${idx + 1}</span><input type="text" class="input drv-act-desc" placeholder="Contoh: Mengantar Direksi"></label>
        <div class="ops-field"><span>Jam Mulai (24J)</span>${buildTime24Html('drv-act-start', `Jam Mulai Kegiatan ${idx + 1}`)}</div>
        <div class="ops-field"><span>Jam Selesai (24J)</span>${buildTime24Html('drv-act-end', `Jam Selesai Kegiatan ${idx + 1}`)}</div>
        <label class="ops-check drv-act-home-wrap"><input type="checkbox" class="drv-act-home"> <span>s/d Selesai / Pulang</span></label>
        <button type="button" class="btn btn-sm btn-secondary drv-act-del" title="Hapus kegiatan">Hapus</button>
      </div>
    `;

    const modal = document.createElement('div');
    modal.id = 'ops-ds-modal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <section class="employee-modal-card ops-modal-wide" role="dialog" aria-modal="true" aria-labelledby="ops-ds-modal-title">
        <div class="employee-modal-head">
          <div>
            <small>DRIVERS · SCHEDULE INPUT (24 JAM)</small>
            <h2 id="ops-ds-modal-title">Tambah Jadwal Driver</h2>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="ops-ds-modal-close" aria-label="Tutup">×</button>
        </div>

        <div class="ops-form-grid">
          <label class="ops-field"><span>Tanggal</span><input id="ops-ds-date" type="date" class="input" value="${esc(preDate)}"></label>
          <label class="ops-field"><span>Driver</span>
            <select id="ops-ds-driver" class="input">
              ${driverList.map(d => `<option value="${esc(d.employee_no)}" ${d.employee_no === chosenDriver ? 'selected' : ''}>${esc(d.full_name)} (${esc(d.employee_no)})</option>`).join('')}
            </select>
          </label>
          <label class="ops-field"><span>Departemen</span>
            <select id="ops-ds-section" class="input">
              ${drvCfg.sections.map(sec => `<option value="${esc(sec)}" ${sec === chosenSection ? 'selected' : ''}>${esc(sec.toUpperCase())}</option>`).join('')}
            </select>
          </label>
          <label class="ops-field"><span>No. Polisi / Catatan (Opsional)</span><input id="ops-ds-nopol" type="text" class="input" placeholder="Opsional"></label>
        </div>

        <div class="drv-activities-box">
          <div class="drv-activities-head">
            <b>Kegiatan &amp; Estimasi Jam — Format 24 Jam JJ:MM (5 baris awal)</b>
            <button type="button" class="btn btn-sm btn-secondary" id="ops-ds-add-act">+ Tambah Kegiatan</button>
          </div>
          <div id="ops-ds-act-list" class="drv-act-list ops-modal-scroll">
            ${[0, 1, 2, 3, 4].map(i => buildActivityRowHtml(i)).join('')}
          </div>
        </div>

        <div id="ops-ds-modal-err" class="form-error" role="alert" style="margin-top:10px"></div>

        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-secondary" id="ops-ds-modal-cancel">Batal</button>
          <button type="button" class="btn btn-primary" id="ops-ds-add">Simpan Jadwal</button>
        </div>
      </section>
    `;
    document.body.appendChild(modal);
    enhanceSearchableSelect(modal.querySelector('#ops-ds-driver'), { placeholder: 'Cari NIK / nama driver…' });

    const closeModal = () => {
      document.removeEventListener('keydown', onEsc);
      modal.remove();
    };
    const onEsc = e => {
      if (e.key === 'Escape') closeModal();
    };
    document.addEventListener('keydown', onEsc);
    modal.addEventListener('click', e => {
      if (e.target === modal) closeModal();
    });
    modal.querySelector('#ops-ds-modal-close')?.addEventListener('click', closeModal);
    modal.querySelector('#ops-ds-modal-cancel')?.addEventListener('click', closeModal);

    const actList = modal.querySelector('#ops-ds-act-list');
    const errBox = modal.querySelector('#ops-ds-modal-err');

    actList?.addEventListener('input', e => {
      const inp = e.target;
      if (!inp.matches('.ops-time24-hh, .ops-time24-mm')) return;
      const digits = inp.value.replace(/\D/g, '').slice(0, 2);
      inp.value = digits;
      if (digits.length === 2) {
        const isHour = inp.classList.contains('ops-time24-hh');
        const maxVal = isHour ? 23 : 59;
        const clamped = Math.min(maxVal, Math.max(0, Number(digits)));
        inp.value = String(clamped).padStart(2, '0');
        if (isHour) {
          const mmInp = inp.closest('.ops-time24-group')?.querySelector('.ops-time24-mm');
          if (mmInp && !mmInp.disabled) {
            mmInp.focus();
            mmInp.select();
          }
        }
      }
    });

    actList?.addEventListener('keydown', e => {
      const inp = e.target;
      if (!inp.matches('.ops-time24-hh, .ops-time24-mm')) return;
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        const isHour = inp.classList.contains('ops-time24-hh');
        const mod = isHour ? 24 : 60;
        const cur = inp.value === '' ? (e.key === 'ArrowUp' ? 0 : mod - 1) : Number(inp.value);
        const next = (cur + (e.key === 'ArrowUp' ? 1 : -1) + mod) % mod;
        inp.value = String(next).padStart(2, '0');
      } else if (e.key === ':' && inp.classList.contains('ops-time24-hh')) {
        e.preventDefault();
        if (inp.value) inp.value = String(Math.min(23, Math.max(0, Number(inp.value)))).padStart(2, '0');
        const mmInp = inp.closest('.ops-time24-group')?.querySelector('.ops-time24-mm');
        if (mmInp && !mmInp.disabled) {
          mmInp.focus();
          mmInp.select();
        }
      }
    });

    actList?.addEventListener('focusout', e => {
      const inp = e.target;
      if (!inp.matches('.ops-time24-hh, .ops-time24-mm')) return;
      const digits = inp.value.replace(/\D/g, '');
      const isHour = inp.classList.contains('ops-time24-hh');
      if (digits !== '') {
        const clamped = Math.min(isHour ? 23 : 59, Math.max(0, Number(digits)));
        inp.value = String(clamped).padStart(2, '0');
      }
      if (isHour && digits !== '') {
        const mmInp = inp.closest('.ops-time24-group')?.querySelector('.ops-time24-mm');
        if (mmInp && mmInp.value === '' && !mmInp.disabled) {
          mmInp.value = '00';
        }
      }
    });

    actList?.addEventListener('change', e => {
      const chk = e.target.closest('.drv-act-home');
      if (!chk) return;
      const rowEl = chk.closest('.drv-act-row');
      const endHh = rowEl?.querySelector('.drv-act-end-hh');
      const endMm = rowEl?.querySelector('.drv-act-end-mm');
      [endHh, endMm].forEach(el => {
        if (!el) return;
        el.disabled = chk.checked;
        if (chk.checked) el.value = '';
      });
    });

    actList?.addEventListener('click', e => {
      const delBtn = e.target.closest('.drv-act-del');
      if (!delBtn) return;
      const rowEl = delBtn.closest('.drv-act-row');
      if (!rowEl) return;
      if (actList.querySelectorAll('.drv-act-row').length > 1) {
        rowEl.remove();
      } else {
        rowEl.querySelector('.drv-act-desc').value = '';
        rowEl.querySelectorAll('.ops-time24-hh, .ops-time24-mm').forEach(el => {
          el.value = '';
          el.disabled = false;
        });
        const chk = rowEl.querySelector('.drv-act-home');
        if (chk) chk.checked = false;
      }
    });

    modal.querySelector('#ops-ds-add-act')?.addEventListener('click', () => {
      const nextIdx = actList.querySelectorAll('.drv-act-row').length;
      const tmp = document.createElement('div');
      tmp.innerHTML = buildActivityRowHtml(nextIdx);
      const row = tmp.firstElementChild;
      if (row) actList.appendChild(row);
    });

    modal.querySelector('#ops-ds-add')?.addEventListener('click', async () => {
      errBox.textContent = '';
      const work_date = modal.querySelector('#ops-ds-date')?.value;
      const employee_no = modal.querySelector('#ops-ds-driver')?.value;
      const section = modal.querySelector('#ops-ds-section')?.value || 'Support';
      const notes = modal.querySelector('#ops-ds-nopol')?.value?.trim() || '';
      if (!work_date || !employee_no) {
        errBox.textContent = 'Tanggal dan Driver wajib diisi.';
        return;
      }

      const rawRows = [...actList.querySelectorAll('.drv-act-row')].map((r, idx) => ({
        idx: idx + 1,
        activity: r.querySelector('.drv-act-desc')?.value?.trim() || '',
        start_time: readTime24Value(r, 'drv-act-start'),
        is_until_home: Boolean(r.querySelector('.drv-act-home')?.checked),
        end_time: readTime24Value(r, 'drv-act-end')
      })).filter(r => r.activity || r.start_time || r.end_time || r.is_until_home);

      if (!rawRows.length) {
        errBox.textContent = 'Isi minimal 1 baris kegiatan dan jam mulai.';
        return;
      }
      for (const r of rawRows) {
        if (!r.start_time) {
          errBox.textContent = `Kegiatan #${r.idx}: Jam Mulai (JJ:MM) wajib diisi.`;
          return;
        }
        if (!r.is_until_home && !r.end_time) {
          errBox.textContent = `Kegiatan #${r.idx}: isi Jam Selesai (JJ:MM) atau centang "s/d Selesai / Pulang".`;
          return;
        }
      }

      const activities = rawRows.map(r => ({
        start_time: r.start_time,
        end_time: r.is_until_home ? '' : r.end_time,
        is_until_home: r.is_until_home,
        activity: r.activity
      }));

      const emp = driverList.find(d => d.employee_no === employee_no);
      const firstStart = activities[0].start_time;
      const lastAct = activities[activities.length - 1];
      const lastEnd = lastAct.is_until_home ? '' : lastAct.end_time;

      const newRow = {
        id: `ds-${Date.now()}`,
        work_date,
        employee_no,
        driver_name: emp?.full_name || employee_no,
        section,
        start_time: firstStart,
        end_time: lastEnd,
        activities,
        destination: activities.map(a => a.activity).filter(Boolean).join(' + '),
        vehicle_no: '',
        notes
      };

      const nextCheck = validateDriverSchedules([...state.driverSchedules, newRow], allEmployees, state.settings);
      if (!nextCheck.valid) {
        errBox.textContent = nextCheck.conflicts[0]?.message || 'Jadwal bentrok pada jam yang sama.';
        return;
      }

      if (ctx.isDemoMode) {
        state.driverSchedules = [newRow, ...state.driverSchedules];
        saveDemoOpsState(state);
      } else {
        const { error } = await ctx.supabase.from('driver_daily_schedules').insert(newRow);
        if (error) {
          const msg = formatAppError(error);
          void recordWorkspaceActivity(ctx, {
            module: 'driver',
            action: 'add_driver_schedule',
            status: 'failed',
            target_type: 'driver_daily_schedules',
            target_id: `${newRow.employee_no}|${newRow.work_date}`,
            summary: `Gagal menyimpan jadwal driver ${newRow.driver_name}`,
            error_message: msg
          });
          errBox.textContent = `Gagal menyimpan jadwal driver: ${msg}`;
          return;
        }
        state.driverSchedules = [newRow, ...state.driverSchedules];
        syncOpsStateCache(state, ctx);
      }
      void recordWorkspaceActivity(ctx, {
        module: 'driver',
        action: 'add_driver_schedule',
        status: 'success',
        target_type: 'driver_daily_schedules',
        target_id: newRow.id,
        summary: `Menambahkan jadwal driver ${newRow.driver_name} (${newRow.section}, ${formatDmyDash(newRow.work_date)})`
      });
      closeModal();
      await renderDriverScheduleView(host, ctx);
      showInlineBanner(host, `Jadwal ${newRow.driver_name} (${newRow.section}, ${formatDmyDash(newRow.work_date)}) berhasil disimpan.`, 'ok');
    });
  };

  host.querySelector('#ops-ds-open-modal')?.addEventListener('click', () => {
    openDriverScheduleModal({});
  });

  host.querySelector('#ops-ds-tbody')?.addEventListener('click', async event => {
    const addDeptBtn = event.target.closest('.ops-ds-add-dept');
    if (addDeptBtn) {
      openDriverScheduleModal({
        preDate: addDeptBtn.dataset.date || getLocalTodayIso(),
        preDriver: addDeptBtn.dataset.nik || '',
        preSection: 'Radin'
      });
      return;
    }
    const delBtn = event.target.closest('.ops-ds-del');
    if (delBtn) {
      const id = delBtn.dataset.id;
      if (ctx.isDemoMode) {
        state.driverSchedules = state.driverSchedules.filter(s => s.id !== id);
        saveDemoOpsState(state);
      } else {
        const { error } = await ctx.supabase.from('driver_daily_schedules').delete().eq('id', id);
        if (error) {
          const msg = formatAppError(error);
          void recordWorkspaceActivity(ctx, {
            module: 'driver',
            action: 'delete_driver_schedule',
            status: 'failed',
            target_type: 'driver_daily_schedules',
            target_id: id,
            summary: 'Gagal menghapus jadwal driver',
            error_message: msg
          });
          showInlineBanner(host, `Gagal menghapus jadwal driver: ${msg}`, 'error');
          return;
        }
        state.driverSchedules = state.driverSchedules.filter(s => s.id !== id);
        syncOpsStateCache(state, ctx);
      }
      void recordWorkspaceActivity(ctx, {
        module: 'driver',
        action: 'delete_driver_schedule',
        status: 'success',
        target_type: 'driver_daily_schedules',
        target_id: id,
        summary: `Menghapus jadwal driver (${id})`
      });
      await renderDriverScheduleView(host, ctx);
      showInlineBanner(host, 'Jadwal driver dihapus.', 'ok');
    }
  });
}

export async function renderDriverManagementView(host, ctx) {
  const [state, { getEligibleDrivers, reconcileDriverSchedulesAndAttendance, computeDriverDayMetrics }] = await Promise.all([
    loadOpsState(ctx, false, { domain: 'driver' }),
    loadDriverLogicModule()
  ]);
  const allEmployees = getAllKnownEmployees(ctx);
  const eligibleDrivers = getEligibleDrivers(allEmployees, state.settings);
  const monthKey = host.dataset.drvRecMonth || getLocalCurrentMonthKey();
  const halfPeriod = host.dataset.drvRecHalf || getCurrentDriverHalfPeriod();
  const editingKey = host.dataset.drvEditKey || '';

  const rec = reconcileDriverMemoized({
    monthKey,
    halfPeriod,
    drivers: eligibleDrivers,
    schedules: state.driverSchedules,
    rawEvents: state.rawEvents,
    reconciliations: state.driverReconciliations || [],
    calendarDays: state.calendarDays,
    settings: state.settings,
    reconcileDriverSchedulesAndAttendance
  });

  const calMap = new Map((state.calendarDays || []).map(c => [c.cal_date, c]));
  const editingRow = editingKey ? rec.rows.find(r => r.key === editingKey) : null;

  const addOneDay = isoDate => {
    const dt = new Date(`${isoDate}T00:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() + 1);
    return dt.toISOString().slice(0, 10);
  };

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Cocokan Dengan Absensi &amp; Penanganan Case Abnormal Driver</h2>
          </div>
          <div class="ops-actions">
            <input type="month" id="ops-drv-rec-month" class="input" value="${esc(monthKey)}" aria-label="Pilih bulan rekonsiliasi driver">
            <select id="ops-drv-rec-half" class="input" aria-label="Pilih periode rekonsiliasi">
              <option value="P1" ${halfPeriod === 'P1' ? 'selected' : ''}>Periode 1 – 15</option>
              <option value="P2" ${halfPeriod === 'P2' ? 'selected' : ''}>Periode 16 – Akhir Bulan</option>
              <option value="FULL" ${halfPeriod === 'FULL' ? 'selected' : ''}>1 – Akhir Bulan (Penuh)</option>
            </select>
          </div>
        </div>
      </div>

      ${rec.anomalies.length ? `
        <div class="card ops-card drv-anomaly-card" role="alert">
          <div class="ops-head" style="margin-bottom:8px">
            <div>
              <h3 class="text-danger">Data Janggal Terdeteksi (${rec.anomalies.length}) — Segera Cek Sebelum Cetak Report</h3>
            </div>
          </div>
          <div class="drv-anomaly-list">
            ${rec.anomalies.map(a => `
              <div class="drv-anomaly-item">
                <div>
                  <span class="pill danger">${esc(a.anomalyType)}</span>
                  <b>${esc(a.driver_name)}</b> (${esc(formatDmyDash(a.work_date))}) · Tap: <code>${esc(a.punchIn || '-')}</code> s/d <code>${esc(a.punchOut || 'KOSONG')}</code>
                  <div class="ops-sub">${esc(a.anomalyMessage)}</div>
                </div>
                <button type="button" class="btn btn-sm btn-primary ops-drv-open-abnormal" data-key="${esc(a.key)}">Atur Case Abnormal</button>
              </div>
            `).join('')}
          </div>
        </div>
      ` : `
        <div class="ops-flash-banner ops-flash-ok">Semua data jadwal dan absensi driver pada periode <b>${esc(rec.window.headerLabel)}</b> telah bersih / terkonfirmasi tanpa anomali.</div>
      `}

      ${editingRow ? `
        <div class="card ops-card drv-abnormal-editor">
          <div class="ops-head">
            <div>
              <h3>Kalkulator &amp; Koreksi Case Abnormal — ${esc(editingRow.driver_name)} (${esc(formatDmyDash(editingRow.work_date))})</h3>
            </div>
            <button type="button" class="btn btn-sm btn-secondary" id="ops-abn-cancel">Tutup Editor</button>
          </div>
          <div class="ops-form-grid">
            <label class="ops-field"><span>Jam Masuk Aktual</span><input id="ops-abn-in" type="time" class="input" value="${esc(editingRow.effectiveIn || '06:30')}"></label>
            <label class="ops-field"><span>Tanggal Pulang Aktual</span><input id="ops-abn-out-date" type="date" class="input" value="${esc(editingRow.checkoutDate || editingRow.work_date)}"></label>
            <label class="ops-field"><span>Jam Pulang Aktual</span><input id="ops-abn-out" type="time" class="input" value="${esc(editingRow.effectiveOut || '02:00')}"></label>
            <div class="ops-field ops-field-end">
              <button type="button" class="btn btn-secondary" id="ops-abn-nextday" data-next="${esc(addOneDay(editingRow.work_date))}">Set Pulang Lewat Hari (+1)</button>
            </div>
            <label class="ops-field" style="grid-column:span 2"><span>Catatan / Alasan Case Abnormal</span><input id="ops-abn-note" type="text" class="input" value="${esc(editingRow.reconciliation?.notes || 'Lembur pengantaran luar kota lewat hari')}"></label>
          </div>
          <div id="ops-abn-preview" class="drv-abn-preview-box"></div>
          <div style="margin-top:12px;display:flex;justify-content:flex-end;gap:8px">
            <button type="button" class="btn btn-primary" id="ops-abn-save">Simpan &amp; Selesaikan Case Abnormal</button>
          </div>
        </div>
      ` : ''}

      <div class="card ops-card">
        <h3>Hasil Pencocokan Harian (${esc(rec.window.headerLabel)})</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Driver</th>
                <th>Jadwal Manual (Dept)</th>
                <th>Tap Absensi</th>
                <th>Jam Hitungan</th>
                <th class="num">Hadir</th>
                <th class="num">Lembur</th>
                <th class="num">Estimasi Upah</th>
                <th>Status</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody id="ops-drv-rec-tbody"></tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  renderChunkedRows(
    host.querySelector('#ops-drv-rec-tbody'),
    rec.rows,
    r => {
      const deptSummary = r.schedules.map(s => `${s.section} (${s.start_time || '-'}-${s.end_time || 'Pulang'})`).join(' + ') || '-';
      return `
        <tr>
          <td data-sort-value="${esc(r.work_date || '')}"><b>${esc(formatDmyDash(r.work_date))}</b><br><small>${esc(r.metrics.dayRule.dayLabel)}</small></td>
          <td><b>${esc(r.driver_name)}</b><br><small><code>${esc(r.employee_no)}</code></small></td>
          <td><small>${esc(deptSummary)}</small></td>
          <td><code>${esc(r.punchIn || '-')}</code> – <code>${esc(r.punchOut || '-')}</code></td>
          <td>
            <b>${esc(r.effectiveIn || '-')} – ${esc(r.effectiveOut || '-')}</b>
            ${r.isOvernight ? `<span class="pill gold">Lewat Hari (${esc(formatDmyDash(r.checkoutDate))})</span>` : ''}
          </td>
          <td class="num">${r.metrics.presentDays} hr<br><small>(${r.metrics.normalHours}j)</small></td>
          <td class="num"><b>${r.metrics.overtimeHours} j</b>${r.metrics.breakDeductionHours ? `<br><small>pot. ${r.metrics.breakDeductionHours}j</small>` : ''}</td>
          <td class="num"><b>${fmtIdr(r.metrics.normalPay + r.metrics.overtimePay)}</b></td>
          <td>
            ${r.anomalyType
              ? `<span class="pill danger">${esc(r.anomalyType)}</span>`
              : (r.isResolved ? '<span class="pill green">Abnormal Resolved</span>' : '<span class="pill green">Cocok</span>')}
          </td>
          <td><button type="button" class="btn btn-sm btn-secondary ops-drv-open-abnormal" data-key="${esc(r.key)}">${r.anomalyType ? 'Perbaiki' : 'Adjust'}</button></td>
        </tr>
      `;
    },
    {
      initialCount: 25,
      chunkSize: 35,
      emptyHtml: '<tr><td colspan="10" class="empty">Belum ada jadwal maupun data absensi driver pada periode ini.</td></tr>'
    }
  );

  host.querySelector('#ops-drv-rec-month')?.addEventListener('change', e => {
    host.dataset.drvRecMonth = e.target.value || getLocalCurrentMonthKey();
    delete host.dataset.drvEditKey;
    renderDriverManagementView(host, ctx);
  });
  host.querySelector('#ops-drv-rec-half')?.addEventListener('change', e => {
    host.dataset.drvRecHalf = e.target.value || getCurrentDriverHalfPeriod();
    delete host.dataset.drvEditKey;
    renderDriverManagementView(host, ctx);
  });
  const handleAbnormalOpen = event => {
    const btn = event.target.closest('.ops-drv-open-abnormal');
    if (!btn) return;
    host.dataset.drvEditKey = btn.dataset.key;
    renderDriverManagementView(host, ctx);
  };
  host.querySelector('.drv-anomaly-list')?.addEventListener('click', handleAbnormalOpen);
  host.querySelector('#ops-drv-rec-tbody')?.addEventListener('click', handleAbnormalOpen);
  host.querySelector('#ops-abn-cancel')?.addEventListener('click', () => {
    delete host.dataset.drvEditKey;
    renderDriverManagementView(host, ctx);
  });

  if (editingRow) {
    const inEl = host.querySelector('#ops-abn-in');
    const outDateEl = host.querySelector('#ops-abn-out-date');
    const outEl = host.querySelector('#ops-abn-out');
    const noteEl = host.querySelector('#ops-abn-note');
    const prevEl = host.querySelector('#ops-abn-preview');

    const updateAbnPreview = () => {
      const m = computeDriverDayMetrics({
        workDate: editingRow.work_date,
        startTime: inEl.value,
        endTime: outEl.value,
        checkoutDate: outDateEl.value,
        isOvernight: outDateEl.value > editingRow.work_date,
        calendarMap: calMap,
        settings: state.settings
      });
      prevEl.innerHTML = `
        <b>Simulasi Hitungan Otomatis:</b> Total Durasi <b>${(m.totalMinutes / 60).toFixed(2)} jam</b> &rarr;
        Hadir <b>${m.presentDays} hari (${m.normalHours}j)</b> = <b>${fmtIdr(m.normalPay)}</b> ·
        Lembur Bersih <b>${m.overtimeHours} jam</b>${m.breakDeductionHours ? ` (dikurangi istirahat ${m.breakDeductionHours}j)` : ''} = <b>${fmtIdr(m.overtimePay)}</b> ·
        Total = <b>${fmtIdr(m.normalPay + m.overtimePay)}</b>
      `;
    };

    updateAbnPreview();
    [inEl, outDateEl, outEl].forEach(el => el?.addEventListener('input', updateAbnPreview));

    host.querySelector('#ops-abn-nextday')?.addEventListener('click', btnEv => {
      outDateEl.value = btnEv.currentTarget.dataset.next;
      updateAbnPreview();
    });

    host.querySelector('#ops-abn-save')?.addEventListener('click', async () => {
      const row = {
        id: `drec-${compactNik(editingRow.employee_no)}-${editingRow.work_date}`,
        employee_no: editingRow.employee_no,
        driver_name: editingRow.driver_name,
        work_date: editingRow.work_date,
        checkout_date: outDateEl.value || editingRow.work_date,
        actual_check_in: inEl.value,
        actual_check_out: outEl.value,
        is_overnight: (outDateEl.value || editingRow.work_date) > editingRow.work_date,
        resolved: true,
        notes: noteEl.value?.trim() || 'Resolved HR',
        updated_at: new Date().toISOString()
      };

      const nextList = [...(state.driverReconciliations || [])];
      const idx = nextList.findIndex(x => compactNik(x.employee_no) === compactNik(row.employee_no) && x.work_date === row.work_date);
      if (idx >= 0) nextList[idx] = row;
      else nextList.push(row);
      state.driverReconciliations = nextList;

      if (ctx.isDemoMode) {
        saveDemoOpsState(state);
      } else {
        try {
          const { error } = await ctx.supabase.from('driver_attendance_reconciliations').upsert(row, { onConflict: 'employee_no,work_date' });
          if (error) throw error;
          syncOpsStateCache(state, ctx);
        } catch (err) {
          const msg = formatAppError(err);
          void recordWorkspaceActivity(ctx, {
            module: 'driver',
            action: 'resolve_driver_abnormal',
            status: 'failed',
            target_type: 'driver_attendance_reconciliations',
            target_id: `${row.employee_no}|${row.work_date}`,
            summary: `Gagal menyimpan koreksi abnormal driver ${row.driver_name}`,
            error_message: msg
          });
          showInlineBanner(host, `Gagal menyimpan koreksi abnormal: ${msg}`, 'error');
          return;
        }
      }
      void recordWorkspaceActivity(ctx, {
        module: 'driver',
        action: 'resolve_driver_abnormal',
        status: 'success',
        target_type: 'driver_attendance_reconciliations',
        target_id: `${row.employee_no}|${row.work_date}`,
        summary: `Menyelesaikan case abnormal driver ${row.driver_name} (${formatDmyDash(row.work_date)})`
      });
      delete host.dataset.drvEditKey;
      await renderDriverManagementView(host, ctx);
      showInlineBanner(host, `Case abnormal ${row.driver_name} (${formatDmyDash(row.work_date)}) berhasil diselesaikan dan siap masuk ke Report.`, 'ok');
    });
  }
}

export async function renderDriverReportsView(host, ctx) {
  const { renderDriverReportsView: renderDriverReportsModule } = await loadDriverReportsModule();
  return renderDriverReportsModule(host, ctx, {
    loadOpsState: (reportCtx, forceFlag = false) => loadOpsState(reportCtx, forceFlag, { domain: 'driver' }),
    saveDemoOpsState,
    invalidateOpsStateCache,
    syncOpsStateCache,
    getAllKnownEmployees,
    showInlineBanner,
    exportSheetXlsx,
    OPS_SETTINGS_KEY,
    DRIVER_ADJUSTMENTS_KEY
  });
}

export async function renderVehicleReportsView(host, ctx) {
  const [state, { normalizeScheduleActivities }] = await Promise.all([
    loadOpsState(ctx, false, { domain: 'vehicle' }),
    loadDriverLogicModule()
  ]);
  const schedules = state.driverSchedules || [];
  const deptCounts = new Map();
  schedules.forEach(s => {
    const sec = String(s.section || 'Support').toUpperCase();
    deptCounts.set(sec, (deptCounts.get(sec) || 0) + 1);
  });

  host.innerHTML = `
    <div class="ops-stack">
      <div class="card ops-card">
        <div class="ops-head">
          <div>
            <h2>Vehicle Reports</h2>
          </div>
          <div class="ops-actions">
            <button type="button" class="btn btn-primary" id="ops-veh-xlsx">Export Excel</button>
          </div>
        </div>
      </div>

      <div class="kpi-grid ops-kpi-4">
        <div class="card kpi-card"><div class="kpi-label">Total Perjalanan Operasional</div><div class="kpi-val">${schedules.length}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Support Trips</div><div class="kpi-val">${deptCounts.get('SUPPORT') || 0}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Indoor / Outdoor Trips</div><div class="kpi-val">${(deptCounts.get('INDOOR') || 0) + (deptCounts.get('OUTDOOR') || 0)}</div></div>
        <div class="card kpi-card"><div class="kpi-label">Radin Trips</div><div class="kpi-val">${deptCounts.get('RADIN') || 0}</div></div>
      </div>

      <div class="card ops-card">
        <h3>Riwayat Penggunaan Armada &amp; Penugasan Driver</h3>
        <div class="table-wrap" style="margin-top:10px">
          <table>
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Departemen</th>
                <th>Driver</th>
                <th>No. Polisi / Catatan</th>
                <th>Kegiatan</th>
              </tr>
            </thead>
            <tbody id="ops-veh-tbody"></tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  renderChunkedRows(
    host.querySelector('#ops-veh-tbody'),
    schedules,
    s => `
      <tr>
        <td class="nowrap" data-sort-value="${esc(s.work_date || '')}"><b>${esc(formatDmyDash(s.work_date))}</b></td>
        <td><span class="pill">${esc(String(s.section || 'Support').toUpperCase())}</span></td>
        <td><b>${esc(s.driver_name)}</b> <small><code>${esc(s.employee_no)}</code></small></td>
        <td>${esc(s.vehicle_no || s.notes || '-')}</td>
        <td>${esc(s.destination || normalizeScheduleActivities(s).map(a => a.activity).filter(Boolean).join(' + ') || '-')}</td>
      </tr>
    `,
    {
      initialCount: 25,
      chunkSize: 35,
      emptyHtml: '<tr><td colspan="5" class="empty">Belum ada data perjalanan kendaraan tercatat.</td></tr>'
    }
  );

  host.querySelector('#ops-veh-xlsx')?.addEventListener('click', async () => {
    const aoa = [
      ['Tanggal', 'Departemen', 'Driver', 'NIK', 'No. Polisi / Catatan', 'Kegiatan'],
      ...schedules.map(s => [
        s.work_date,
        String(s.section || 'Support').toUpperCase(),
        s.driver_name,
        s.employee_no,
        s.vehicle_no || s.notes || '',
        s.destination || ''
      ])
    ];
    await exportSheetXlsx('Vehicle_Operations_Report.xlsx', 'Vehicle Report', aoa);
  });
}

export async function importDriverScheduleAction(ctx, { rawRows = [], replaceExisting = false } = {}) {
  const [state, { parseDriverScheduleImportRows, validateDriverSchedules }] = await Promise.all([
    loadOpsState(ctx, true, { domain: 'driver_schedule' }),
    loadDriverLogicModule()
  ]);
  const allEmployees = getAllKnownEmployees(ctx);
  const parsed = parseDriverScheduleImportRows(rawRows, allEmployees, state.settings);
  if (!parsed.rows.length) {
    throw new Error(parsed.errors.slice(0, 3).join(' ') || 'Tidak ada jadwal driver yang valid.');
  }
  if (parsed.conflicts.length) {
    throw new Error(parsed.conflicts[0]?.message || 'Terdapat bentrok jam pada file jadwal driver.');
  }

  const keyOf = row => `${row.work_date}|${compactNik(row.employee_no || '')}|${String(row.section || '').toLowerCase()}`;
  const incomingKeys = new Set(parsed.rows.map(keyOf));
  const keptExisting = replaceExisting
    ? []
    : (state.driverSchedules || []).filter(s => !incomingKeys.has(keyOf(s)));

  const mergedValidation = validateDriverSchedules([...keptExisting, ...parsed.rows], allEmployees, state.settings);
  if (!mergedValidation.valid) {
    throw new Error(mergedValidation.conflicts[0]?.message || 'Jadwal import bentrok dengan jadwal driver yang sudah tersimpan.');
  }

  if (ctx.isDemoMode || !ctx.supabase) {
    state.driverSchedules = [...parsed.rows, ...keptExisting];
    saveDemoOpsState(state);
    invalidateOpsStateCache();
  } else {
    const sb = ctx.supabase;
    if (replaceExisting) {
      const { error: delAllErr } = await sb.from('driver_daily_schedules').delete().neq('id', '');
      if (delAllErr) throw delAllErr;
    } else {
      const replaceIds = (state.driverSchedules || []).filter(s => incomingKeys.has(keyOf(s))).map(s => s.id).filter(Boolean);
      for (let i = 0; i < replaceIds.length; i += 100) {
        const { error: delErr } = await sb.from('driver_daily_schedules').delete().in('id', replaceIds.slice(i, i + 100));
        if (delErr) throw delErr;
      }
    }
    for (let i = 0; i < parsed.rows.length; i += 100) {
      const batch = parsed.rows.slice(i, i + 100);
      const { error: upErr } = await sb.from('driver_daily_schedules').upsert(batch, { onConflict: 'id' });
      if (upErr) throw upErr;
    }
    invalidateOpsStateCache();
  }

  void recordWorkspaceActivity(ctx, {
    module: 'import',
    action: 'import_driver_schedule',
    status: 'success',
    target_type: 'driver_daily_schedules',
    summary: `Import ${parsed.rows.length} jadwal driver (${parsed.activityCount || 0} kegiatan)`,
    details: { importedCount: parsed.rows.length, activityCount: parsed.activityCount || 0, replaceExisting }
  });

  return {
    importedCount: parsed.rows.length,
    activityCount: parsed.activityCount,
    errors: parsed.errors,
    warnings: parsed.warnings
  };
}

export async function exportDriverScheduleTemplateXlsx(ctx) {
  const [state, {
    DRIVER_SCHEDULE_IMPORT_HEADERS,
    DRIVER_REF_HEADERS,
    DRIVER_SCHEDULE_IMPORT_SAMPLE_ROWS,
    buildDriverReferenceRows
  }] = await Promise.all([
    loadOpsState(ctx, false, { domain: 'driver_schedule' }),
    loadDriverLogicModule()
  ]);
  const allEmployees = getAllKnownEmployees(ctx);
  const refRows = buildDriverReferenceRows(allEmployees, state.settings);
  await exportMultiSheetObjectsXlsx('Template_Jadwal_Driver.xlsx', [
    { name: 'Jadwal_Driver', headers: DRIVER_SCHEDULE_IMPORT_HEADERS, rows: DRIVER_SCHEDULE_IMPORT_SAMPLE_ROWS },
    { name: 'Ref_Daftar_Driver', headers: DRIVER_REF_HEADERS, rows: refRows }
  ]);
}
