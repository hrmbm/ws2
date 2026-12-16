import { supabase, isConfigured } from './supabase.js?v=20261124-hrga-workspace-22';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js?v=20261124-hrga-workspace-22';
import { $, esc, formatAppError } from './common.js?v=20261124-hrga-workspace-22';
import { compactNik, getStaffPayrollPeriodWindow } from './attendance-logic.js?v=20261124-hrga-workspace-22';
import {
  normalizeLoginIdentifier,
  validateLoginIdentifier,
  validatePin,
  isRootAdminAccount,
  normalizeUserMenuPermissions,
  normalizeUserPaScopes,
  resolvePaScopeForProfile,
  resolveAllowedViewsForProfile
} from './workspace-logic.js?v=20261124-hrga-workspace-22';
import {
  PA_ASPECTS,
  PA_ABSENCE_FIELDS,
  PA_DEFAULT_HRD_REVIEWER,
  clampAspectScore,
  aggregateOneYearAttendanceForEmployee,
  buildPaRecordSummary,
  filterEmployeesForPaScope,
  toProperCaseName
} from './pa-logic.js?v=20261124-hrga-workspace-22';
import {
  callStaffComputedRpc,
  loadMonthlyAttendanceRecaps,
  loadPerformanceAppraisals,
  savePerformanceAppraisal,
  loadPaEvaluatorMappings
} from './views/ops-core.js?v=20261124-hrga-workspace-22';
import { SEED_EMPLOYEES } from './ops-seed-data.js?v=20261124-hrga-workspace-22';

const USER_MENU_PERMISSIONS_KEY = 'user_menu_permissions_v1';
const USER_PA_SCOPES_KEY = 'user_pa_scopes_v1';
const PA_SUBJECTIVE_ASPECTS = PA_ASPECTS.slice(0, 5);
const PA_DISCIPLINE_ASPECT = PA_ASPECTS[5];

const isDemoMode = (() => {
  try {
    const q = new URLSearchParams(location.search);
    return q.get('demo') === '1' || q.get('autostart') === '1';
  } catch {
    return false;
  }
})();

let currentProfile = null;
let currentPaScope = { allowed: false, allDepartments: false, paOnly: false, departments: [], employeeNiks: [] };
let allEmployees = [];
let scopedEmployees = [];
let evaluatorMappings = { byDept: {}, byEmployeeNik: {} };
let monthlyRecaps = [];
let decRowByNik = new Map();
let paByNik = new Map();
let selectedYear = 2026;
let selectedDept = 'ALL';
let selectedStatus = 'ALL';
let searchQuery = '';
let selectedNik = '';
let mobileMode = 'list'; // 'list' | 'form'
let draftState = null;

function showPaToast(msg, isError = false) {
  const el = $('#pa-toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle('is-error', Boolean(isError));
  el.classList.remove('hidden');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.add('hidden'), isError ? 5200 : 3400);
}

async function resolveProfileFromSession(session) {
  const meta = session?.user?.user_metadata || {};
  let username = meta.username || '';
  let employeeNik = meta.employee_nik || '';
  let displayName = meta.display_name || '';
  let role = 'Superadmin';
  let isRootAdmin = false;

  try {
    const rpc = await supabase.rpc('get_my_admin_profile');
    const row = !rpc.error && rpc.data ? (Array.isArray(rpc.data) ? rpc.data[0] : rpc.data) : null;
    if (row) {
      username = row.username || username;
      employeeNik = row.employee_nik || employeeNik;
      displayName = row.display_name || displayName;
      role = row.role || role;
      isRootAdmin = Boolean(row.is_root_admin);
    }
  } catch {}

  displayName = displayName || session?.user?.email || 'Pimpinan Departemen';
  isRootAdmin = isRootAdmin || isRootAdminAccount({ username, employeeNik, displayName });
  return {
    userId: session?.user?.id || null,
    username,
    employeeNik,
    displayName,
    role,
    isRootAdmin
  };
}

async function loadPermissionsAndScopes() {
  if (isDemoMode || !supabase) {
    let menuPerms = {};
    let paScopes = {};
    try { menuPerms = normalizeUserMenuPermissions(JSON.parse(localStorage.getItem('hrga_demo_user_menu_perms_v1') || '{}')); } catch {}
    try { paScopes = normalizeUserPaScopes(JSON.parse(localStorage.getItem('hrga_demo_user_pa_scopes_v1') || '{}')); } catch {}
    return { menuPerms, paScopes };
  }
  const { data } = await supabase
    .from('portal_settings')
    .select('key,value')
    .in('key', [USER_MENU_PERMISSIONS_KEY, USER_PA_SCOPES_KEY]);

  let menuPerms = {};
  let paScopes = {};
  for (const row of (data || [])) {
    if (row.key === USER_MENU_PERMISSIONS_KEY) menuPerms = normalizeUserMenuPermissions(row.value || {});
    if (row.key === USER_PA_SCOPES_KEY) paScopes = normalizeUserPaScopes(row.value || {});
  }
  return { menuPerms, paScopes };
}

async function loadScopedEmployeesAndPa() {
  if (isDemoMode || !supabase) {
    allEmployees = SEED_EMPLOYEES.map(e => ({ ...e }));
  } else {
    const { data, error } = await supabase
      .from('employees')
      .select('id,employee_no,full_name,department,position,employment_status,company_entity')
      .order('full_name', { ascending: true });
    if (error) throw error;
    allEmployees = Array.isArray(data) ? data : [];
  }
  scopedEmployees = filterEmployeesForPaScope(allEmployees, currentPaScope);
  const useLiveRpc = !isDemoMode && Boolean(supabase);
  const decWindow = getStaffPayrollPeriodWindow(`${selectedYear}-12`);
  const [loadedMappings, paRows, recapsRes, decRpcRes] = await Promise.all([
    loadPaEvaluatorMappings({ isDemoMode, supabase }),
    loadPerformanceAppraisals({ isDemoMode, supabase, profile: currentProfile }, { year: selectedYear }),
    Promise.resolve(loadMonthlyAttendanceRecaps({ isDemoMode, supabase }, { year: selectedYear })).then(r => r, () => []),
    useLiveRpc
      ? Promise.resolve(callStaffComputedRpc(supabase, {
          startDate: decWindow.startDate,
          endDate: decWindow.endDate,
          entity: 'ALL',
          mode: 'report'
        })).then(r => r, () => null)
      : Promise.resolve(null)
  ]);

  evaluatorMappings = loadedMappings || { byDept: {}, byEmployeeNik: {} };
  monthlyRecaps = Array.isArray(recapsRes) ? recapsRes : [];
  decRowByNik = new Map();
  const decRows = Array.isArray(decRpcRes?.rows)
    ? decRpcRes.rows
    : (Array.isArray(decRpcRes?.data?.rows) ? decRpcRes.data.rows : []);
  for (const r of decRows) {
    const nk = compactNik(r?.employee_no || r?.norm_nik || '');
    if (nk) decRowByNik.set(nk, r);
  }

  paByNik = new Map(paRows.map(r => [compactNik(r.norm_nik || r.employee_no), r]));
  if (selectedNik && !scopedEmployees.some(e => compactNik(e.employee_no) === selectedNik)) {
    selectedNik = '';
  }
  if (!selectedNik && scopedEmployees.length && window.innerWidth >= 960) {
    selectedNik = compactNik(scopedEmployees[0].employee_no);
  }
  loadDraftForSelected();
}

function getPaStatusForEmp(emp) {
  const rec = paByNik.get(compactNik(emp?.employee_no));
  if (!rec) return { code: 'pending', label: 'Belum Dinilai', cls: 'is-pending', totalScore: null, rec: null };
  const totalScore = rec.total_score !== null && rec.total_score !== undefined
    ? Number(rec.total_score)
    : (Number(rec.user_subtotal || 0) + Number(rec.aspect_6 || 0));
  if (rec.status === 'finalized') return { code: 'submitted', label: 'Final HR', cls: 'is-submitted', totalScore, rec };
  if (rec.status === 'submitted') return { code: 'submitted', label: 'Terkirim ke HR', cls: 'is-submitted', totalScore, rec };
  return { code: 'draft', label: 'Draf Tersimpan', cls: 'is-draft', totalScore, rec };
}

function loadDraftForSelected() {
  const emp = scopedEmployees.find(e => compactNik(e.employee_no) === selectedNik) || null;
  if (!emp) {
    draftState = null;
    return;
  }
  const existing = paByNik.get(selectedNik) || null;
  const oneYearAtt = aggregateOneYearAttendanceForEmployee({
    employee: emp,
    year: selectedYear,
    monthlyRecaps,
    decemberSummaryRow: decRowByNik.get(selectedNik) || null
  });
  const summary = buildPaRecordSummary(
    existing
      ? {
          ...existing,
          aspect_6: existing.status === 'finalized' ? existing.aspect_6 : null
        }
      : {},
    emp,
    oneYearAtt,
    evaluatorMappings
  );
  draftState = {
    employee: emp,
    aspect_1: summary.aspect_1,
    aspect_2: summary.aspect_2,
    aspect_3: summary.aspect_3,
    aspect_4: summary.aspect_4,
    aspect_5: summary.aspect_5,
    aspect_6: summary.aspect_6,
    attendance_1yr: summary.attendance_1yr,
    months_covered: oneYearAtt.months_covered || [],
    penilai_1: toProperCaseName(summary.penilai_1 || currentProfile?.displayName || ''),
    penilai_2: summary.penilai_2 || '',
    hrd_reviewer: summary.hrd_reviewer || PA_DEFAULT_HRD_REVIEWER,
    status: summary.status || 'draft'
  };
}

function computeDraftSubtotal() {
  if (!draftState) return 0;
  return PA_SUBJECTIVE_ASPECTS.reduce((sum, asp) => sum + (Number(draftState[asp.key]) || 0), 0);
}

function renderPortal() {
  const main = $('#pa-main');
  if (!main) return;

  const totalEmp = scopedEmployees.length;
  const submittedCount = scopedEmployees.filter(e => getPaStatusForEmp(e).code === 'submitted').length;
  const progressEl = $('#pa-progress-label');
  if (progressEl) progressEl.textContent = `${submittedCount} / ${totalEmp} terkirim`;

  const specificCount = Array.isArray(currentPaScope.employeeNiks) ? currentPaScope.employeeNiks.length : 0;
  let deptScopeText = 'Belum ada cakupan';
  if (currentPaScope.allDepartments) {
    deptScopeText = 'Semua Departemen';
  } else {
    const scopeParts = [];
    if (currentPaScope.departments.length) scopeParts.push(currentPaScope.departments.join(', '));
    if (specificCount) scopeParts.push(`+${specificCount} staf khusus`);
    if (scopeParts.length) deptScopeText = scopeParts.join(' · ');
  }
  const scopeSummaryEl = $('#pa-scope-summary');
  if (scopeSummaryEl) scopeSummaryEl.textContent = deptScopeText;

  if (!currentPaScope.allowed) {
    main.innerHTML = `<div class="pa-empty-state">
      <h2 style="margin:0;color:var(--pa-ink)">Akses Portal /PA Belum Aktif</h2>
    </div>`;
    return;
  }

  if (!totalEmp) {
    main.innerHTML = `<div class="pa-empty-state">
      <h2 style="margin:0 0 6px;color:var(--pa-ink)">Tidak Ada Karyawan</h2>
      <p style="margin:0">Cakupan akun: <b>${esc(deptScopeText)}</b></p>
    </div>`;
    return;
  }

  const depts = [...new Set(scopedEmployees.map(e => String(e.department || '-').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));
  const filteredEmps = scopedEmployees.filter(e => {
    if (selectedDept !== 'ALL' && String(e.department || '-').trim() !== selectedDept) return false;
    const st = getPaStatusForEmp(e);
    if (selectedStatus !== 'ALL' && st.code !== selectedStatus) return false;
    if (searchQuery) {
      const hay = `${e.full_name} ${e.employee_no} ${e.department} ${e.position}`.toLowerCase();
      if (!hay.includes(searchQuery)) return false;
    }
    return true;
  });

  const pendingCount = scopedEmployees.filter(e => getPaStatusForEmp(e).code === 'pending').length;
  const showFormMobile = mobileMode === 'form' && Boolean(draftState);

  const rosterHtml = `
    <section class="pa-roster-pane ${showFormMobile ? 'pa-mobile-hidden' : ''}" aria-label="Daftar Karyawan Departemen">
      <div class="pa-roster-head">
        <div class="pa-roster-stats">
          <div class="pa-stat-box"><span>Total Staf</span><b>${totalEmp}</b></div>
          <div class="pa-stat-box"><span>Terkirim</span><b>${submittedCount}</b></div>
          <div class="pa-stat-box"><span>Belum</span><b>${pendingCount}</b></div>
        </div>
        <div class="pa-roster-filters">
          <input id="pa-search-emp" type="search" class="input" value="${esc(searchQuery)}" placeholder="Cari nama atau NIK karyawan…">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <select id="pa-filter-dept" class="select" aria-label="Filter Departemen">
              <option value="ALL">Semua Dept</option>
              ${depts.map(d => `<option value="${esc(d)}" ${selectedDept === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}
            </select>
            <select id="pa-filter-status" class="select" aria-label="Filter Status">
              <option value="ALL" ${selectedStatus === 'ALL' ? 'selected' : ''}>Semua Status</option>
              <option value="pending" ${selectedStatus === 'pending' ? 'selected' : ''}>Belum Dinilai</option>
              <option value="draft" ${selectedStatus === 'draft' ? 'selected' : ''}>Draf</option>
              <option value="submitted" ${selectedStatus === 'submitted' ? 'selected' : ''}>Terkirim</option>
            </select>
          </div>
        </div>
      </div>
      <div class="pa-roster-list" id="pa-roster-list">
        ${filteredEmps.length ? filteredEmps.map(emp => {
          const nk = compactNik(emp.employee_no);
          const st = getPaStatusForEmp(emp);
          const isActive = nk === selectedNik;
          return `
            <button type="button" class="pa-emp-row ${isActive ? 'is-active' : ''}" data-select-nik="${esc(nk)}">
              <div class="pa-emp-row-info">
                <div class="pa-emp-row-name">${esc(emp.full_name || emp.employee_no)}</div>
                <div class="pa-emp-row-meta">${esc(emp.employee_no)} · ${esc(emp.position || emp.department || '-')}</div>
              </div>
              <div class="pa-emp-row-right">
                <span class="pa-status-text ${st.cls}">${esc(st.label)}</span>
                <span class="pa-score-mini tabular-nums">${st.totalScore !== null ? `${st.totalScore} / 100` : '— / 100'}</span>
              </div>
            </button>
          `;
        }).join('') : `<div class="pa-empty-state" style="border:0;border-radius:0">Tidak ada data.</div>`}
      </div>
    </section>
  `;

  let formHtml = '';
  if (!draftState) {
    formHtml = `<section class="pa-form-pane ${!showFormMobile ? 'pa-mobile-hidden' : ''}">
      <div class="pa-empty-state">Pilih karyawan untuk menilai.</div>
    </section>`;
  } else {
    const emp = draftState.employee;
    const subtotal = computeDraftSubtotal();
    const a6Val = Number.isFinite(Number(draftState.aspect_6)) ? Number(draftState.aspect_6) : null;
    const totalScore = subtotal + (a6Val ?? 0);
    const isFinalized = draftState.status === 'finalized';

    const aspectCardsHtml = PA_SUBJECTIVE_ASPECTS.map(asp => {
      const val = draftState[asp.key];
      const numVal = val === null || val === undefined || val === '' ? '' : Number(val);
      return `
        <article class="pa-aspect-card" data-aspect-card="${esc(asp.key)}">
          <div class="pa-aspect-head">
            <div class="pa-aspect-title-group">
              <span class="pa-aspect-num">${asp.number}</span>
              <div>
                <h3>${esc(asp.title)}</h3>
                <p class="pa-aspect-sub">${esc(asp.subtitle)}</p>
              </div>
            </div>
            <span class="pa-aspect-max">Maks ${asp.max}</span>
          </div>
          <div class="pa-tiers-grid">
            ${asp.tiers.map(t => {
              const active = Number.isFinite(numVal) && numVal >= t.min && numVal <= t.max;
              const mid = Math.round((t.min + t.max) / 2);
              return `
                <button type="button" class="pa-tier-btn ${active ? 'is-selected' : ''}" data-pick-aspect="${esc(asp.key)}" data-pick-score="${mid}" ${isFinalized ? 'disabled' : ''}>
                  <div class="pa-tier-top">
                    <span>${esc(t.label)}</span>
                    <span class="pa-tier-range">${t.min}–${t.max}</span>
                  </div>
                  <div class="pa-tier-desc">${esc(t.text)}</div>
                </button>
              `;
            }).join('')}
          </div>
          <div class="pa-score-stepper">
            <label for="pa-input-${esc(asp.key)}">Nilai Aspek ${asp.number} (${asp.min}–${asp.max})</label>
            <div class="pa-stepper-controls">
              <button type="button" class="pa-step-btn" data-step-aspect="${esc(asp.key)}" data-step-delta="-1" aria-label="Kurangi nilai" ${isFinalized ? 'disabled' : ''}>−</button>
              <input id="pa-input-${esc(asp.key)}" type="number" inputmode="numeric" class="input pa-score-input" min="${asp.min}" max="${asp.max}" data-score-input="${esc(asp.key)}" value="${esc(numVal)}" placeholder="—" ${isFinalized ? 'readonly' : ''}>
              <button type="button" class="pa-step-btn" data-step-aspect="${esc(asp.key)}" data-step-delta="1" aria-label="Tambah nilai" ${isFinalized ? 'disabled' : ''}>+</button>
            </div>
          </div>
        </article>
      `;
    }).join('');

    const att = draftState.attendance_1yr || {};
    const aspect6CardHtml = `
      <article class="pa-aspect-card is-locked" data-aspect-card="aspect_6" aria-label="Aspek 6 Disiplin (Read-Only)">
        <div class="pa-aspect-head">
          <div class="pa-aspect-title-group">
            <span class="pa-aspect-num">${PA_DISCIPLINE_ASPECT.number}</span>
            <div>
              <h3>${esc(PA_DISCIPLINE_ASPECT.title)}</h3>
              <p class="pa-aspect-sub">${esc(PA_DISCIPLINE_ASPECT.subtitle)}</p>
            </div>
          </div>
          <span class="pa-aspect-max">Terkunci · Maks ${PA_DISCIPLINE_ASPECT.max}</span>
        </div>
        <div class="pa-tiers-grid">
          ${PA_DISCIPLINE_ASPECT.tiers.map(t => {
            const active = a6Val !== null && a6Val >= t.min && a6Val <= t.max;
            return `
              <div class="pa-tier-btn is-readonly ${active ? 'is-selected' : ''}">
                <div class="pa-tier-top">
                  <span>${esc(t.label)}</span>
                  <span class="pa-tier-range">${t.min}–${t.max}</span>
                </div>
                <div class="pa-tier-desc">${esc(t.text)}</div>
              </div>
            `;
          }).join('')}
        </div>
        <div class="pa-att-mini-grid">
          ${PA_ABSENCE_FIELDS.map(f => `
            <div class="pa-att-mini-cell">
              <span>${esc(f.label)}</span>
              <b>${esc(Number(att[f.key] || 0))}</b>
            </div>
          `).join('')}
        </div>
        <div class="pa-locked-score-row">
          <span>Nilai Aspek 6 (Read-Only)</span>
          <span class="pa-locked-score-val">${a6Val !== null ? `${a6Val} / 20` : '— / 20'}</span>
        </div>
      </article>
    `;

    formHtml = `
      <section class="pa-form-pane ${!showFormMobile ? 'pa-mobile-hidden' : ''}" aria-label="Formulir Penilaian Karyawan">
        <div class="pa-mobile-back-row">
          <button type="button" id="pa-back-to-list" class="btn btn-secondary pa-mobile-back-btn">← Daftar Karyawan</button>
          <span class="pa-status-text ${getPaStatusForEmp(emp).cls}">${esc(getPaStatusForEmp(emp).label)}</span>
        </div>

        <div class="pa-emp-banner">
          <div>
            <h2>${esc(emp.full_name || emp.employee_no)}</h2>
            <div class="pa-emp-banner-meta">${esc(emp.employee_no)} · ${esc(emp.department || '-')} · ${esc(emp.position || '-')}</div>
          </div>
          <div class="pa-emp-banner-score">
            <span>Total Nilai (Aspek 1–6)</span>
            <b id="pa-banner-subtotal" class="tabular-nums">${totalScore} / 100</b>
          </div>
        </div>

        ${isFinalized ? `<div class="pa-hr-note-box" style="background:var(--pa-green-soft);border-color:#bbf7d0;color:var(--pa-green)"><b>Status: Final HR</b></div>` : ''}

        ${aspectCardsHtml}
        ${aspect6CardHtml}

        <div class="pa-meta-card">
          <label>Penilai I (Pimpinan Departemen)
            <input type="text" id="pa-penilai-1" class="input" value="${esc(draftState.penilai_1)}" placeholder="Nama pimpinan penilai" ${isFinalized ? 'readonly' : ''}>
          </label>
        </div>

        <div class="pa-sticky-bar">
          <div class="pa-sticky-score">
            <span>Total Nilai (Aspek 1–6)</span>
            <b id="pa-sticky-subtotal" class="tabular-nums">${totalScore} / 100 (A1–5: ${subtotal} · A6: ${a6Val ?? 0})</b>
          </div>
          <div class="pa-sticky-actions">
            ${isFinalized ? '' : `
              <button type="button" id="pa-save-draft" class="btn btn-secondary">Simpan Draf</button>
              <button type="button" id="pa-submit-final" class="btn btn-primary">Kirim ke HR</button>
            `}
          </div>
        </div>
      </section>
    `;
  }

  main.innerHTML = `<div class="pa-workspace-grid">${rosterHtml}${formHtml}</div>`;
  bindPortalEvents();
}

function syncScoreDomOnly(aspectKey) {
  if (!draftState) return;
  const asp = PA_SUBJECTIVE_ASPECTS.find(a => a.key === aspectKey);
  if (!asp) return;
  const val = draftState[aspectKey];
  const numVal = val === null || val === undefined || val === '' ? '' : Number(val);
  const inputEl = $(`[data-score-input="${aspectKey}"]`);
  if (inputEl && document.activeElement !== inputEl) {
    inputEl.value = numVal === '' ? '' : String(numVal);
  }
  const card = $(`[data-aspect-card="${aspectKey}"]`);
  if (card) {
    const btns = card.querySelectorAll('[data-pick-aspect]');
    asp.tiers.forEach((t, idx) => {
      const btn = btns[idx];
      if (!btn) return;
      const active = Number.isFinite(numVal) && numVal !== '' && numVal >= t.min && numVal <= t.max;
      btn.classList.toggle('is-selected', active);
    });
  }
  const sub = computeDraftSubtotal();
  const a6 = Number(draftState.aspect_6) || 0;
  const total = sub + a6;
  const b1 = $('#pa-banner-subtotal');
  const b2 = $('#pa-sticky-subtotal');
  if (b1) b1.textContent = `${total} / 100`;
  if (b2) b2.textContent = `${total} / 100 (A1–5: ${sub} · A6: ${a6})`;
}

async function handleSavePa(targetStatus) {
  if (!draftState || !draftState.employee) return;
  const missingAspects = PA_SUBJECTIVE_ASPECTS.filter(a => draftState[a.key] === null || draftState[a.key] === undefined || draftState[a.key] === '');
  if (targetStatus === 'submitted' && missingAspects.length) {
    showPaToast(`Lengkapi nilai ${missingAspects.map(a => `Aspek ${a.number}`).join(', ')} sebelum mengirim ke HR.`, true);
    return;
  }

  const draftBtn = $('#pa-save-draft');
  const submitBtn = $('#pa-submit-final');
  if (draftBtn) draftBtn.disabled = true;
  if (submitBtn) submitBtn.disabled = true;

  try {
    const emp = draftState.employee;
    const existing = paByNik.get(compactNik(emp.employee_no)) || {};
    const saved = await savePerformanceAppraisal(
      { isDemoMode, supabase, profile: currentProfile },
      {
        ...existing,
        appraisal_year: selectedYear,
        employee_id: emp.id || existing.employee_id || null,
        employee_no: emp.employee_no,
        employee_name: emp.full_name,
        department: emp.department || '',
        position: emp.position || '',
        company_entity: emp.company_entity || 'MITRA',
        aspect_1: draftState.aspect_1,
        aspect_2: draftState.aspect_2,
        aspect_3: draftState.aspect_3,
        aspect_4: draftState.aspect_4,
        aspect_5: draftState.aspect_5,
        aspect_6: existing.status === 'finalized' ? (existing.aspect_6 ?? draftState.aspect_6) : draftState.aspect_6,
        attendance_1yr: existing.status === 'finalized' ? (existing.attendance_1yr ?? draftState.attendance_1yr) : draftState.attendance_1yr,
        penilai_1: toProperCaseName(draftState.penilai_1 || currentProfile?.displayName || ''),
        penilai_2: existing.penilai_2 || draftState.penilai_2 || '',
        hrd_reviewer: existing.hrd_reviewer || draftState.hrd_reviewer || PA_DEFAULT_HRD_REVIEWER,
        evaluator_nik: currentProfile?.employeeNik || currentProfile?.username || '',
        evaluator_name: toProperCaseName(currentProfile?.displayName || ''),
        status: targetStatus === 'submitted' ? 'submitted' : (existing.status === 'submitted' ? 'submitted' : 'draft')
      }
    );
    paByNik.set(compactNik(emp.employee_no), saved);
    loadDraftForSelected();
    showPaToast(targetStatus === 'submitted'
      ? `Penilaian ${emp.full_name} berhasil dikirim ke HR.`
      : `Draf penilaian ${emp.full_name} tersimpan.`);
    renderPortal();
  } catch (err) {
    showPaToast(formatAppError(err, 'Gagal menyimpan penilaian.'), true);
  } finally {
    if (draftBtn) draftBtn.disabled = false;
    if (submitBtn) submitBtn.disabled = false;
  }
}

function bindPortalEvents() {
  const searchEl = $('#pa-search-emp');
  if (searchEl) {
    searchEl.oninput = e => {
      searchQuery = String(e.target.value || '').trim().toLowerCase();
      renderPortal();
      const restored = $('#pa-search-emp');
      if (restored) {
        restored.focus();
        const len = restored.value.length;
        try { restored.setSelectionRange(len, len); } catch {}
      }
    };
  }
  $('#pa-filter-dept')?.addEventListener('change', e => {
    selectedDept = e.target.value || 'ALL';
    renderPortal();
  });
  $('#pa-filter-status')?.addEventListener('change', e => {
    selectedStatus = e.target.value || 'ALL';
    renderPortal();
  });
  $('#pa-roster-list')?.addEventListener('click', ev => {
    const row = ev.target.closest('[data-select-nik]');
    if (!row) return;
    selectedNik = row.dataset.selectNik || '';
    mobileMode = 'form';
    loadDraftForSelected();
    renderPortal();
  });
  $('#pa-back-to-list')?.addEventListener('click', () => {
    mobileMode = 'list';
    renderPortal();
  });

  document.querySelectorAll('[data-pick-aspect]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!draftState) return;
      const key = btn.dataset.pickAspect;
      const score = Number(btn.dataset.pickScore);
      draftState[key] = clampAspectScore(key, score);
      syncScoreDomOnly(key);
    });
  });

  document.querySelectorAll('[data-step-aspect]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!draftState) return;
      const key = btn.dataset.stepAspect;
      const delta = Number(btn.dataset.stepDelta || 0);
      const asp = PA_SUBJECTIVE_ASPECTS.find(a => a.key === key);
      if (!asp) return;
      const cur = Number(draftState[key]);
      const base = Number.isFinite(cur) && draftState[key] !== null ? cur : Math.ceil((asp.min + asp.max) / 2);
      draftState[key] = clampAspectScore(key, base + delta);
      syncScoreDomOnly(key);
    });
  });

  document.querySelectorAll('[data-score-input]').forEach(inp => {
    inp.addEventListener('input', () => {
      if (!draftState) return;
      const key = inp.dataset.scoreInput;
      if (inp.value === '') {
        draftState[key] = null;
      } else {
        draftState[key] = clampAspectScore(key, inp.value);
      }
      syncScoreDomOnly(key);
    });
  });

  $('#pa-penilai-1')?.addEventListener('input', e => {
    if (draftState) draftState.penilai_1 = e.target.value;
  });
  $('#pa-penilai-1')?.addEventListener('blur', e => {
    if (draftState) {
      e.target.value = toProperCaseName(e.target.value);
      draftState.penilai_1 = e.target.value;
    }
  });

  $('#pa-save-draft')?.addEventListener('click', () => void handleSavePa('draft'));
  $('#pa-submit-final')?.addEventListener('click', () => void handleSavePa('submitted'));
}

async function openPaShell(profile) {
  currentProfile = profile;
  const { menuPerms, paScopes } = await loadPermissionsAndScopes();
  currentPaScope = resolvePaScopeForProfile(profile, menuPerms, paScopes);

  const allowedViews = resolveAllowedViewsForProfile(profile, menuPerms);
  const wsLink = $('#pa-workspace-link');
  const hasWorkspaceViews = profile.isRootAdmin || (!currentPaScope.paOnly && [...allowedViews].some(v => v !== 'paPortal'));
  if (wsLink) wsLink.classList.toggle('hidden', !hasWorkspaceViews);

  const nameEl = $('#pa-user-name');
  if (nameEl) nameEl.textContent = profile.displayName || profile.employeeNik || 'Pimpinan';

  $('#pa-login-view')?.classList.add('hidden');
  $('#pa-shell')?.classList.remove('hidden');

  await loadScopedEmployeesAndPa();
  renderPortal();
}

function bindAuthEvents() {
  $('#pa-toggle-pin')?.addEventListener('click', () => {
    const input = $('#pa-login-pin');
    const btn = $('#pa-toggle-pin');
    if (!input || !btn) return;
    const isText = input.type === 'text';
    input.type = isText ? 'password' : 'text';
    btn.setAttribute('aria-pressed', String(!isText));
  });

  $('#pa-login-form')?.addEventListener('submit', async ev => {
    ev.preventDefault();
    const errBox = $('#pa-login-error');
    const submitBtn = $('#pa-login-submit');
    const rawUser = String($('#pa-login-user')?.value || '').trim();
    const pin = String($('#pa-login-pin')?.value || '').trim();
    if (errBox) errBox.textContent = '';

    if (!isConfigured && !isDemoMode) {
      if (errBox) errBox.textContent = 'Konfigurasi Supabase belum tersedia.';
      return;
    }
    if (!validateLoginIdentifier(rawUser)) {
      if (errBox) errBox.textContent = 'Masukkan Employee NIK yang valid (minimal 3 karakter).';
      return;
    }
    if (!validatePin(pin)) {
      if (errBox) errBox.textContent = 'PIN harus 4–12 digit angka.';
      return;
    }

    const normalizedUser = normalizeLoginIdentifier(rawUser);
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Memeriksa akun…'; }
    try {
      const response = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/functions/v1/admin-login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_PUBLISHABLE_KEY
        },
        body: JSON.stringify({ username: normalizedUser, pin })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.session?.access_token || !result.session?.refresh_token) {
        throw new Error(result.error || 'Employee NIK atau PIN salah.');
      }
      const { data, error } = await supabase.auth.setSession({
        access_token: result.session.access_token,
        refresh_token: result.session.refresh_token
      });
      if (error) throw error;
      const profile = await resolveProfileFromSession(data.session);
      await openPaShell(profile);
      $('#pa-login-pin').value = '';
    } catch (err) {
      if (errBox) errBox.textContent = formatAppError(err, 'Login Portal /PA gagal.');
    } finally {
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Masuk ke Portal /PA'; }
    }
  });

  $('#pa-year-select')?.addEventListener('change', async e => {
    selectedYear = Number(e.target.value) || 2026;
    await loadScopedEmployeesAndPa();
    renderPortal();
  });

  $('#pa-logout-btn')?.addEventListener('click', async () => {
    try { await supabase?.auth?.signOut?.({ scope: 'local' }); } catch {}
    currentProfile = null;
    $('#pa-shell')?.classList.add('hidden');
    $('#pa-login-view')?.classList.remove('hidden');
  });
}

async function boot() {
  bindAuthEvents();
  if (isDemoMode) {
    await openPaShell({
      userId: 'demo-pa-head',
      username: 'ST 210608',
      employeeNik: 'ST 210608',
      displayName: 'Diana Anita Sari (Demo)',
      role: 'Superadmin',
      isRootAdmin: true
    });
    return;
  }
  if (!isConfigured || !supabase) return;
  const { data: { session } } = await supabase.auth.getSession();
  if (session) {
    try {
      const profile = await resolveProfileFromSession(session);
      await openPaShell(profile);
    } catch {}
  }
}

void boot();
