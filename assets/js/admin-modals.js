import { $, esc, formatAppError, enhanceSearchableSelect } from './common.js?v=20261124-hrga-workspace-22';
import {
  INTERVIEW_STAGES,
  INTERVIEW_STAGE_LABELS,
  INTERVIEW_DECISIONS,
  FINAL_INTERVIEW_DECISIONS,
  FINAL_REJECTION_REASONS,
  CONTRACT_DURATION_OPTIONS,
  EMPLOYEE_TABLE_HEADERS,
  INVITE_SOURCES,
  INVITE_STATUSES,
  calculateContractDates,
  findDefaultInterviewer,
  hasDuplicateInterviewForStage,
  filterAvailableInterviewCandidates,
  parseEmployeeSpreadsheetRows,
  parseEmployeeWorksheetAoa,
  normalizeCompanyEntity,
  normalizeHomeBase,
  buildEmployeeUserOptionLabel,
  normalizeInterviewDecision,
  normalizeEmployeeRecordUppercase,
  parseExternalDateToIso,
  verifyPinRevealPassword,
  maskPin,
  buildLeadRegisterQaItems,
  PORTAL_MENU_GROUPS,
  ALL_CONFIGURABLE_MENU_VIEWS,
  STANDARD_DEFAULT_MENU_VIEWS,
  isRootAdminAccount,
  getStoredViewsForUser,
  getStoredPaScopeForUser
} from './workspace-logic.js?v=20261124-hrga-workspace-22';
import { DEFAULT_CANONICAL_SLOCS } from './ops-settings-logic.js?v=20261124-hrga-workspace-22';
import {
  DEFAULT_CONTRACT_SETTINGS,
  normalizeSalaryTier,
  resolveSalaryByTier,
  parseNumericCurrency
} from './contract-logic.js?v=20261124-hrga-workspace-22';
import {
  HRMS_DEFAULT_WEB_APP_URL,
  normalizeHrmsConnectorConfig,
  hasCompleteHrmsConnectorConfig,
  buildHrmsFullReplacePlan,
  callHrmsCloudRelayEndpoint,
  warmHrmsCloudRelay
} from './hrms-sync-logic.js?v=20261124-hrga-workspace-22';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js?v=20261124-hrga-workspace-22';
import { supabase, isConfigured as isSupabaseConfigured } from './supabase.js?v=20261124-hrga-workspace-22';

/**
 * Prevents accidental modal dismissal when a user highlights/drags text inside
 * a modal input and releases the mouse button outside on the backdrop.
 */
export function bindSafeModalClose(modal, onClose, { closeOnBackdrop = false } = {}) {
  let pointerStartedOnBackdrop = false;
  modal.addEventListener('pointerdown', event => {
    pointerStartedOnBackdrop = event.target === modal;
  });
  modal.addEventListener('click', event => {
    if (!closeOnBackdrop) return;
    const hasSelection = Boolean(window.getSelection?.()?.toString());
    if (pointerStartedOnBackdrop && event.target === modal && !hasSelection) {
      onClose();
    }
    pointerStartedOnBackdrop = false;
  });
  const keyHandler = event => {
    if (event.key === 'Escape' && !modal.classList.contains('hidden')) {
      onClose();
    }
  };
  document.addEventListener('keydown', keyHandler);
  return keyHandler;
}

function formatCurrencyDigits(raw = '') {
  const digits = String(raw ?? '').replace(/\D/g, '');
  return digits ? new Intl.NumberFormat('id-ID').format(Number(digits)) : '';
}

export function openDuplicateCandidateModal({ applicant, positions = [], onSave }) {
  let modal = $('#duplicate-candidate-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'duplicate-candidate-modal';
    modal.className = 'modal-backdrop hidden';
    modal.innerHTML = `<section class="employee-modal-card" role="dialog" aria-modal="true" aria-labelledby="dup-modal-title">
      <div class="employee-modal-head">
        <div>
          <small>CANDIDATE LIST · DUPLICATE POSITION</small>
          <h2 id="dup-modal-title">Duplicate Candidate to Another Position</h2>
        </div>
        <button type="button" class="modal-close" id="dup-modal-close" aria-label="Close">×</button>
      </div>
      <form id="dup-modal-form">
        <div class="employee-form-grid">
          <label>Candidate Name<input class="input" name="full_name" readonly></label>
          <label>NIK<input class="input" name="nik" readonly></label>
          <label>Current Position<input class="input" name="current_position" readonly></label>
          <label>New Target Position<select class="select" name="new_position" required></select></label>
          <label class="employee-notes">Or Enter Custom Position (Optional if not listed)<input class="input" name="custom_position" maxlength="100" placeholder="Leave blank when choosing from dropdown"></label>
        </div>
        <div id="dup-modal-error" class="form-error" role="alert"></div>
        <div class="employee-modal-actions">
          <button type="button" class="btn btn-secondary" id="dup-modal-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary" id="dup-modal-save">Duplicate &amp; Save</button>
        </div>
      </form>
    </section>`;
    document.body.append(modal);
    const close = () => modal.classList.add('hidden');
    $('#dup-modal-close', modal).addEventListener('click', close);
    $('#dup-modal-cancel', modal).addEventListener('click', close);
    bindSafeModalClose(modal, close, { closeOnBackdrop: false });
  }

  const form = $('#dup-modal-form', modal);
  const errorBox = $('#dup-modal-error', modal);
  const select = form.elements.new_position;
  const currentPos = String(applicant.position || applicant.application_data?.posisi || '').trim();
  const options = [...new Set([...positions, currentPos].filter(Boolean))];
  select.innerHTML = `<option value="">Select new position…</option>` +
    options.map(pos => {
      const same = pos.toLowerCase() === currentPos.toLowerCase();
      return `<option value="${esc(pos)}" ${same ? 'disabled' : ''}>${esc(pos)}${same ? ' (current position)' : ''}</option>`;
    }).join('');
  enhanceSearchableSelect(select, { placeholder: 'Ketik atau pilih posisi baru…' });

  form.elements.full_name.value = applicant.full_name || '';
  form.elements.nik.value = applicant.nik || '';
  form.elements.current_position.value = currentPos || '—';
  form.elements.custom_position.value = '';
  errorBox.textContent = '';

  form.onsubmit = async event => {
    event.preventDefault();
    const saveBtn = $('#dup-modal-save', modal);
    const chosen = form.elements.custom_position.value.trim() || form.elements.new_position.value.trim();
    errorBox.textContent = '';
    if (!chosen) {
      errorBox.textContent = 'Please select or enter a new target position.';
      return;
    }
    if (chosen.toLowerCase() === currentPos.toLowerCase()) {
      errorBox.textContent = 'New position must be different from the current candidate position.';
      return;
    }
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';
    try {
      await onSave(chosen);
      modal.classList.add('hidden');
    } catch (err) {
      errorBox.textContent = err.message || 'Failed to duplicate candidate.';
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Duplicate & Save';
    }
  };

  modal.classList.remove('hidden');
  select.focus();
}

export function openInterviewModal({
  stage,
  existing = null,
  candidates = [],
  employees = [],
  interviews = [],
  currUmkAmount = DEFAULT_CONTRACT_SETTINGS.currUmkAmount,
  onSave,
  onPrintPkwt = null
}) {
  let modal = $('#interview-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'interview-modal';
    modal.className = 'modal-backdrop hidden';
    modal.innerHTML = `<section class="employee-modal-card" role="dialog" aria-modal="true" aria-labelledby="int-modal-title">
      <div class="employee-modal-head">
        <div>
          <small id="int-modal-kicker">INTERVIEW PIPELINE</small>
          <h2 id="int-modal-title">Add Interview Candidate</h2>
        </div>
        <button type="button" class="modal-close" id="int-modal-close" aria-label="Close">×</button>
      </div>
      <form id="int-modal-form" novalidate>
        <div class="employee-form-grid">
          <label class="employee-notes">Select Candidate (Candidate List &amp; Lead Register)
            <select class="select" name="candidate_key" required></select>
          </label>
          <label class="employee-notes">Interview Date
            <input class="input" type="date" name="interview_date" required>
          </label>
          <div class="employee-notes" id="int-slots-section">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px">
              <span style="font-size:12px;font-weight:700;letter-spacing:.03em;text-transform:uppercase;color:#334155">Interviewer &amp; Pos Tahap</span>
              <button type="button" class="btn btn-secondary btn-xs" id="int-add-interviewer-btn">+ Tambah Interviewer</button>
            </div>
            <div id="int-slots-list" style="display:flex;flex-direction:column;gap:12px"></div>
          </div>
        </div>
        <div id="int-modal-error" class="form-error" role="alert"></div>
        <div class="employee-modal-actions">
          <button type="button" class="btn btn-secondary hidden" id="int-modal-print-pkwt">Print PKWT</button>
          <button type="button" class="btn btn-secondary" id="int-modal-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary" id="int-modal-save">Save</button>
        </div>
      </form>
    </section>`;
    document.body.append(modal);
    const close = () => modal.classList.add('hidden');
    $('#int-modal-close', modal).addEventListener('click', close);
    $('#int-modal-cancel', modal).addEventListener('click', close);
    bindSafeModalClose(modal, close, { closeOnBackdrop: false });
  }

  const form = $('#int-modal-form', modal);
  const errorBox = $('#int-modal-error', modal);
  const candSelect = form.elements.candidate_key;
  const dateInput = form.elements.interview_date;
  const addInterviewerBtn = $('#int-add-interviewer-btn', modal);
  const slotsList = $('#int-slots-list', modal);
  const printPkwtBtn = $('#int-modal-print-pkwt', modal);
  const saveBtnEl = $('#int-modal-save', modal);
  const resolvedUmkAmount = parseNumericCurrency(currUmkAmount) || DEFAULT_CONTRACT_SETTINGS.currUmkAmount;
  const toInputIsoDate = rawVal => parseExternalDateToIso(rawVal, { allowExcelSerial: true }) || '';

  $('#int-modal-kicker', modal).textContent = 'INTERVIEW PIPELINE';
  $('#int-modal-title', modal).textContent = `${existing ? 'Edit' : 'Add Candidate'} · ${INTERVIEW_STAGE_LABELS[stage] || stage}`;
  errorBox.textContent = '';
  if (saveBtnEl) {
    saveBtnEl.disabled = false;
    saveBtnEl.textContent = 'Save';
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  dateInput.value = toInputIsoDate(existing?.interview_date) ||
    toInputIsoDate(existing?.created_at) ||
    todayIso;

  if (addInterviewerBtn) {
    addInterviewerBtn.classList.toggle('hidden', Boolean(existing));
  }

  const safeCandidates = (candidates || []).filter(Boolean);
  const candidateByKey = new Map();
  for (let i = 0; i < safeCandidates.length; i += 1) {
    const c = safeCandidates[i];
    if (c.key) candidateByKey.set(c.key, c);
  }

  const picEmpIdSet = new Set();
  const picValueByLowerName = new Map();
  const picOptionHtmlChunks = [];
  for (let i = 0; i < (employees || []).length; i += 1) {
    const emp = employees[i];
    if (!emp || emp.id === undefined || emp.id === null) continue;
    const value = `emp:${emp.id}`;
    const empName = emp.full_name || emp.employee_no || '';
    const empNik = emp.employee_no || '';
    const label = `${empName} — ${empNik}${emp.position ? ` (${emp.position})` : ''}`;
    picEmpIdSet.add(String(emp.id));
    if (empName) {
      const lower = String(empName).trim().toLowerCase();
      if (!picValueByLowerName.has(lower)) picValueByLowerName.set(lower, value);
    }
    picOptionHtmlChunks.push(
      `<option value="${esc(value)}" data-emp-id="${esc(emp.id)}" data-nik="${esc(empNik)}" data-name="${esc(empName)}">${esc(label)}</option>`
    );
  }
  const picBaseOptionsHtml = `<option value="">${picOptionHtmlChunks.length ? 'Select PIC Interviewer (Employee Directory)…' : 'Employee Directory is empty…'}</option>${picOptionHtmlChunks.join('')}`;

  const resolveExistingCandidateKey = row => {
    if (!row) return '';
    return (row.source_type === 'stage1' || (!row.applicant_id && row.stage1_id))
      ? `stage1:${row.stage1_id}`
      : `applicant:${row.applicant_id}`;
  };

  const getSelectedCandidate = () => {
    const val = candSelect.value;
    if (!val) return null;
    const found = candidateByKey.get(val);
    if (found) return found;
    if (existing) {
      return {
        key: resolveExistingCandidateKey(existing),
        source_type: existing.source_type || (existing.stage1_id && !existing.applicant_id ? 'stage1' : 'applicant'),
        applicant_id: existing.applicant_id,
        stage1_id: existing.stage1_id,
        candidate_name: existing.candidate_name,
        candidate_nik: existing.candidate_nik,
        candidate_whatsapp: existing.candidate_whatsapp,
        applied_position: existing.applied_position
      };
    }
    return null;
  };

  const getSlotCards = () => [...slotsList.querySelectorAll('.int-slot-card')];
  const getActiveStages = () => {
    const picked = getSlotCards().map(card => card.querySelector('.int-slot-stage')?.value).filter(Boolean);
    return picked.length ? picked : [stage];
  };

  const refreshCandidateDropdown = (preserveValue = '') => {
    const activeStages = existing ? [stage] : [getActiveStages()[0] || stage];
    const eligible = filterAvailableInterviewCandidates({
      candidates: safeCandidates,
      interviews,
      stages: activeStages,
      existing
    });
    const eligibleKeySet = new Set();
    const placeholder = eligible.length
      ? 'Select candidate…'
      : 'Semua kandidat pada tahap & posisi ini sudah terjadwal';
    const optionsHtml = [`<option value="">${placeholder}</option>`];
    for (let i = 0; i < eligible.length; i += 1) {
      const c = eligible[i];
      eligibleKeySet.add(c.key);
      const sourceBadge = c.source_type === 'stage1' ? 'Lead Register' : 'Candidate List';
      optionsHtml.push(
        `<option value="${esc(c.key)}">[${sourceBadge}] ${esc(c.candidate_name)} — ${esc(c.applied_position || 'Unspecified')}${c.candidate_nik ? ` (${esc(c.candidate_nik)})` : ''}</option>`
      );
    }
    candSelect.innerHTML = optionsHtml.join('');

    if (existing) {
      const existingKey = resolveExistingCandidateKey(existing);
      if (!eligibleKeySet.has(existingKey)) {
        const opt = document.createElement('option');
        opt.value = existingKey;
        opt.textContent = `${existing.candidate_name || 'Candidate'} — ${existing.applied_position || '—'}`;
        candSelect.append(opt);
      }
      candSelect.value = existingKey;
    } else if (preserveValue && eligibleKeySet.has(preserveValue)) {
      candSelect.value = preserveValue;
    } else {
      candSelect.value = '';
    }
    enhanceSearchableSelect(candSelect, { placeholder: 'Ketik nama / NIK / posisi kandidat…' });
  };

  const applyPicValueForStage = (picSelect, slotStage, existingRow = null) => {
    picSelect.innerHTML = picBaseOptionsHtml;
    const defaultPic = findDefaultInterviewer(slotStage, employees);
    if (existingRow?.pic_employee_id && picEmpIdSet.has(String(existingRow.pic_employee_id))) {
      picSelect.value = `emp:${existingRow.pic_employee_id}`;
    } else if (existingRow?.pic_name) {
      const matchVal = picValueByLowerName.get(String(existingRow.pic_name).trim().toLowerCase());
      if (matchVal) {
        picSelect.value = matchVal;
      } else {
        const opt = document.createElement('option');
        opt.value = `custom:${existingRow.pic_name}`;
        opt.dataset.name = existingRow.pic_name;
        opt.dataset.nik = existingRow.pic_nik || '';
        opt.textContent = existingRow.pic_name;
        picSelect.append(opt);
        picSelect.value = opt.value;
      }
    } else if (defaultPic?.employeeId && picEmpIdSet.has(String(defaultPic.employeeId))) {
      picSelect.value = `emp:${defaultPic.employeeId}`;
    } else if (slotStage === 'Final Interview') {
      const opt = document.createElement('option');
      opt.value = 'custom:Samsul Hariyadi';
      opt.dataset.name = 'Samsul Hariyadi';
      opt.dataset.nik = '';
      opt.textContent = 'Samsul Hariyadi';
      picSelect.append(opt);
      picSelect.value = opt.value;
    } else {
      picSelect.value = '';
    }
    enhanceSearchableSelect(picSelect, { placeholder: 'Ketik nama atau NIK PIC…' });
  };

  const populateDecisionSelect = (decSelect, slotStage, currentValue = '') => {
    const isFinalSlot = slotStage === 'Final Interview';
    const decisions = isFinalSlot ? FINAL_INTERVIEW_DECISIONS : INTERVIEW_DECISIONS;
    decSelect.innerHTML = `<option value="">Select decision…</option>` +
      decisions.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
    const norm = currentValue ? normalizeInterviewDecision(currentValue) : '';
    decSelect.value = decisions.includes(norm) ? norm : '';
  };

  const syncPrintPkwtVisibility = () => {
    if (!printPkwtBtn) return;
    const acceptedFinalCard = getSlotCards().find(card => {
      const st = card.querySelector('.int-slot-stage')?.value;
      const dec = normalizeInterviewDecision(card.querySelector('.int-slot-decision')?.value || '');
      return st === 'Final Interview' && dec === 'Accepted';
    });
    printPkwtBtn.classList.toggle('hidden', !(acceptedFinalCard && typeof onPrintPkwt === 'function'));
  };

  const syncAllSlotsState = () => {
    const cand = getSelectedCandidate();
    const cards = getSlotCards();
    const stageCounts = new Map();
    cards.forEach(c => {
      const st = c.querySelector('.int-slot-stage')?.value || '';
      if (st) stageCounts.set(st, (stageCounts.get(st) || 0) + 1);
    });

    cards.forEach((card, idx) => {
      const badge = card.querySelector('.int-slot-title');
      if (badge) badge.textContent = `Interviewer #${idx + 1}`;
      const removeBtn = card.querySelector('.int-slot-remove');
      if (removeBtn) removeBtn.classList.toggle('hidden', idx === 0 || Boolean(existing));

      const st = card.querySelector('.int-slot-stage')?.value || '';
      const warnEl = card.querySelector('.int-slot-dup-warn');
      if (warnEl) {
        let warnMsg = '';
        if (st && (stageCounts.get(st) || 0) > 1) {
          warnMsg = `Tahap ${INTERVIEW_STAGE_LABELS[st] || st} dipilih lebih dari 1 kali pada form ini.`;
        } else if (cand && st && hasDuplicateInterviewForStage({
          interviews,
          stage: st,
          candidate: cand,
          appliedPosition: cand.applied_position,
          excludeId: idx === 0 ? existing?.id : null
        })) {
          warnMsg = `${cand.candidate_name} (${cand.applied_position || 'Unspecified'}) sudah tercatat di ${INTERVIEW_STAGE_LABELS[st] || st}.`;
        }
        warnEl.textContent = warnMsg;
        warnEl.classList.toggle('hidden', !warnMsg);
      }
    });

    if (addInterviewerBtn && !existing) {
      addInterviewerBtn.disabled = cards.length >= INTERVIEW_STAGES.length;
    }
    syncPrintPkwtVisibility();
  };

  const createSlotCard = (slotStage, existingRow = null, isPrimary = false) => {
    const card = document.createElement('div');
    card.className = 'int-slot-card';
    card.style.cssText = 'border:1px solid #cbd5e1;border-radius:10px;padding:12px;background:#f8fafc;display:flex;flex-direction:column;gap:10px';
    const initialSalaryTier = normalizeSalaryTier(existingRow?.salary_tier, existingRow?.salary, resolvedUmkAmount);
    const initialSalaryVal = (initialSalaryTier === 'below_umk' && existingRow?.salary) ? formatCurrencyDigits(existingRow.salary) : '';

    card.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <strong class="int-slot-title" style="font-size:12.5px;color:#0f172a">Interviewer</strong>
        <button type="button" class="icon-btn danger int-slot-remove hidden">Hapus</button>
      </div>
      <div class="employee-form-grid" style="padding:0">
        <label>Pos / Tahap Interview
          <select class="select int-slot-stage" required>
            ${INTERVIEW_STAGES.map(st => `<option value="${esc(st)}">${esc(INTERVIEW_STAGE_LABELS[st] || st)}</option>`).join('')}
          </select>
        </label>
        <label>PIC Interviewer (Employee Directory)
          <select class="select int-slot-pic" required></select>
        </label>
        <label class="employee-notes">Decision
          <select class="select int-slot-decision" required></select>
        </label>
        <label class="employee-notes">Interviewer Notes
          <textarea class="textarea int-slot-notes" rows="2" maxlength="2000" placeholder="Interview assessment notes…"></textarea>
        </label>
        <div class="int-slot-final-reject employee-notes hidden">
          <div class="employee-form-grid" style="padding-top:0">
            <label class="employee-notes">Rejection Reason
              <select class="select int-slot-rej-cat">
                <option value="">Select reason…</option>
                ${FINAL_REJECTION_REASONS.map(r => `<option value="${esc(r)}">${esc(r)}</option>`).join('')}
              </select>
            </label>
            <label class="int-slot-rej-detail-wrap employee-notes hidden">Reason Details (Optional)
              <textarea class="textarea int-slot-rej-detail" rows="2" maxlength="1000" placeholder="Provide additional rejection context if needed…"></textarea>
            </label>
          </div>
        </div>
        <div class="int-slot-final-accept employee-notes hidden">
          <div class="employee-form-grid" style="padding-top:0">
            <label>Join / Start Date
              <input class="input int-slot-work-start" type="date">
            </label>
            <label>Salary Rule
              <select class="select int-slot-salary-tier">
                <option value="umk_or_above">1 rangkap</option>
                <option value="below_umk">5 rangkap</option>
              </select>
            </label>
            <label class="int-slot-salary-wrap hidden employee-notes">Manual Salary (IDR)
              <input class="input int-slot-salary" type="text" inputmode="numeric" placeholder="Nominal gaji">
            </label>
            <label>Contract Duration
              <select class="select int-slot-duration">
                <option value="">Select contract duration…</option>
                ${CONTRACT_DURATION_OPTIONS.map(o => `<option value="${o.months}">${esc(o.label)}</option>`).join('')}
              </select>
            </label>
            <label>Contract Period (Auto)
              <input class="input contract-range-preview int-slot-range-display" type="text" readonly placeholder="Select join date &amp; duration">
            </label>
            <label>Official Position Title
              <input class="input int-slot-off-pos" type="text" maxlength="120" placeholder="Matches applied position">
            </label>
            <label>Official Departemen Title
              <input class="input int-slot-off-dept" type="text" maxlength="120" placeholder="e.g., PRODUCTION / OFFICE / DRIVER">
            </label>
            <label class="employee-notes">Employee NIK
              <input class="input int-slot-nik" type="text" maxlength="40" placeholder="e.g., ST 260706">
            </label>
          </div>
        </div>
      </div>
      <div class="int-slot-dup-warn form-error hidden" role="status" style="margin:0"></div>
    `;

    const stageSel = card.querySelector('.int-slot-stage');
    const picSel = card.querySelector('.int-slot-pic');
    const decSel = card.querySelector('.int-slot-decision');
    const notesEl = card.querySelector('.int-slot-notes');
    const rejGroup = card.querySelector('.int-slot-final-reject');
    const rejCatSel = card.querySelector('.int-slot-rej-cat');
    const rejDetailWrap = card.querySelector('.int-slot-rej-detail-wrap');
    const rejDetailEl = card.querySelector('.int-slot-rej-detail');
    const accGroup = card.querySelector('.int-slot-final-accept');
    const workStartEl = card.querySelector('.int-slot-work-start');
    const salaryTierSel = card.querySelector('.int-slot-salary-tier');
    const salaryWrap = card.querySelector('.int-slot-salary-wrap');
    const salaryEl = card.querySelector('.int-slot-salary');
    const durationSel = card.querySelector('.int-slot-duration');
    const rangeDisplayEl = card.querySelector('.int-slot-range-display');
    const offPosEl = card.querySelector('.int-slot-off-pos');
    const offDeptEl = card.querySelector('.int-slot-off-dept');
    const assignedNikEl = card.querySelector('.int-slot-nik');
    const removeBtn = card.querySelector('.int-slot-remove');

    stageSel.value = slotStage;
    if (existing && isPrimary) {
      stageSel.disabled = true;
    }

    let picTouched = Boolean(existingRow?.pic_employee_id || existingRow?.pic_name);
    applyPicValueForStage(picSel, slotStage, existingRow);
    populateDecisionSelect(decSel, slotStage, existingRow?.decision || '');

    notesEl.value = existingRow?.notes || '';
    rejCatSel.value = existingRow?.rejection_reason_category || '';
    rejDetailEl.value = existingRow?.rejection_reason_detail || '';
    workStartEl.value = toInputIsoDate(existingRow?.work_start_date) || dateInput.value || todayIso;
    salaryTierSel.value = initialSalaryTier;
    salaryEl.value = initialSalaryVal;
    durationSel.value = existingRow?.contract_duration_months ? String(existingRow.contract_duration_months) : '12';
    offPosEl.value = existingRow?.official_position || '';
    offDeptEl.value = existingRow?.official_department || '';
    assignedNikEl.value = existingRow?.assigned_nik || '';

    const syncRange = () => {
      const calc = calculateContractDates(workStartEl.value, Number(durationSel.value));
      rangeDisplayEl.value = calc ? calc.displayRange : '';
    };
    const syncTierUi = () => {
      const tier = salaryTierSel.value === 'below_umk' ? 'below_umk' : 'umk_or_above';
      salaryWrap.classList.toggle('hidden', tier !== 'below_umk');
    };
    const syncFinalUi = () => {
      const st = stageSel.value;
      const dec = normalizeInterviewDecision(decSel.value);
      const isFinalSlot = st === 'Final Interview';
      rejGroup.classList.toggle('hidden', !(isFinalSlot && dec === 'Rejected'));
      accGroup.classList.toggle('hidden', !(isFinalSlot && dec === 'Accepted'));
      rejDetailWrap.classList.toggle('hidden', !rejCatSel.value);
      if (isFinalSlot && dec === 'Accepted') {
        if (!offPosEl.value.trim()) {
          const selectedCand = getSelectedCandidate();
          if (selectedCand?.applied_position) {
            offPosEl.value = selectedCand.applied_position;
          }
        }
        syncTierUi();
        syncRange();
      }
      syncPrintPkwtVisibility();
    };

    stageSel.addEventListener('change', () => {
      const nextStage = stageSel.value;
      const prevDec = decSel.value;
      if (!picTouched) {
        applyPicValueForStage(picSel, nextStage, null);
      }
      populateDecisionSelect(decSel, nextStage, prevDec);
      if (isPrimary && !existing) {
        refreshCandidateDropdown(candSelect.value);
      }
      syncFinalUi();
      syncAllSlotsState();
    });
    picSel.addEventListener('change', () => {
      picTouched = Boolean(picSel.value);
    });
    decSel.addEventListener('change', syncFinalUi);
    rejCatSel.addEventListener('change', syncFinalUi);
    workStartEl.addEventListener('change', syncRange);
    durationSel.addEventListener('change', syncRange);
    salaryTierSel.addEventListener('change', syncTierUi);
    salaryEl.addEventListener('input', () => {
      salaryEl.value = formatCurrencyDigits(salaryEl.value);
    });
    removeBtn.addEventListener('click', () => {
      card.remove();
      syncAllSlotsState();
    });

    syncFinalUi();
    return card;
  };

  slotsList.innerHTML = '';
  slotsList.append(createSlotCard(stage, existing, true));
  refreshCandidateDropdown(existing ? resolveExistingCandidateKey(existing) : '');
  syncAllSlotsState();

  const pickNextUnusedStage = () => {
    const used = new Set(getActiveStages());
    const cand = getSelectedCandidate();
    for (const st of INTERVIEW_STAGES) {
      if (used.has(st)) continue;
      if (cand && hasDuplicateInterviewForStage({ interviews, stage: st, candidate: cand, appliedPosition: cand.applied_position })) {
        continue;
      }
      return st;
    }
    return INTERVIEW_STAGES.find(st => !used.has(st)) || INTERVIEW_STAGES[0];
  };

  if (addInterviewerBtn) {
    addInterviewerBtn.onclick = () => {
      if (existing) return;
      const nextStage = pickNextUnusedStage();
      slotsList.append(createSlotCard(nextStage, null, false));
      syncAllSlotsState();
    };
  }

  candSelect.onchange = () => {
    const selectedCand = getSelectedCandidate();
    if (selectedCand && !existing) {
      getSlotCards().forEach(card => {
        const offPosEl = card.querySelector('.int-slot-off-pos');
        if (card.querySelector('.int-slot-stage')?.value === 'Final Interview' && offPosEl && !offPosEl.value.trim()) {
          offPosEl.value = selectedCand.applied_position || '';
        }
      });
    }
    syncAllSlotsState();
  };

  const collectAndValidateSlotPayload = (card, cand, interviewDate, idx) => {
    const slotStage = card.querySelector('.int-slot-stage')?.value || '';
    const picSelectEl = card.querySelector('.int-slot-pic');
    const picOpt = picSelectEl?.selectedOptions?.[0];
    const dec = normalizeInterviewDecision(card.querySelector('.int-slot-decision')?.value || '');
    const notes = card.querySelector('.int-slot-notes')?.value?.trim() || '';

    if (!slotStage) throw new Error(`Pilih pos tahap interview untuk Interviewer #${idx + 1}.`);
    if (!picOpt || !picOpt.value) throw new Error(`Pilih PIC Interviewer untuk Interviewer #${idx + 1}.`);
    if (!dec) throw new Error(`Pilih Decision untuk Interviewer #${idx + 1}.`);

    const isDup = hasDuplicateInterviewForStage({
      interviews,
      stage: slotStage,
      candidate: cand,
      appliedPosition: cand.applied_position,
      excludeId: idx === 0 ? existing?.id : null
    });
    if (isDup) {
      throw new Error(`${cand.candidate_name} untuk posisi ${cand.applied_position || 'Unspecified'} sudah terdaftar di ${INTERVIEW_STAGE_LABELS[slotStage] || slotStage}.`);
    }

    const isFinalSlot = slotStage === 'Final Interview';
    let extra = {
      rejection_reason_category: '',
      rejection_reason_detail: '',
      work_start_date: null,
      salary: null,
      salary_tier: 'umk_or_above',
      contract_duration_months: null,
      contract_start_date: null,
      contract_end_date: null,
      official_position: '',
      official_department: '',
      assigned_nik: '',
      contract_number: (idx === 0 ? existing?.contract_number : '') || ''
    };

    if (isFinalSlot && dec === 'Rejected') {
      const cat = card.querySelector('.int-slot-rej-cat')?.value || '';
      if (!cat) throw new Error('Please choose a rejection reason (Technical, Salary, or Other).');
      extra.rejection_reason_category = cat;
      extra.rejection_reason_detail = card.querySelector('.int-slot-rej-detail')?.value?.trim() || '';
    }

    if (isFinalSlot && dec === 'Accepted') {
      const workStart = card.querySelector('.int-slot-work-start')?.value || '';
      const dur = Number(card.querySelector('.int-slot-duration')?.value);
      const calc = calculateContractDates(workStart, dur);
      const salaryTier = card.querySelector('.int-slot-salary-tier')?.value === 'below_umk' ? 'below_umk' : 'umk_or_above';
      const salaryInputEl = card.querySelector('.int-slot-salary');
      const manualSalaryNum = Number(String(salaryInputEl?.value || '').replace(/\D/g, ''));
      const officialPos = card.querySelector('.int-slot-off-pos')?.value?.trim() || '';
      const officialDept = card.querySelector('.int-slot-off-dept')?.value?.trim() || '';
      const nik = card.querySelector('.int-slot-nik')?.value?.trim().toUpperCase() || '';
      if (!calc) throw new Error('Please complete Join Date and Contract Duration.');
      if (!officialPos) throw new Error('Official Position Title is required.');
      if (!nik) throw new Error('Employee NIK is required before saving.');
      if (salaryTier === 'below_umk' && (!manualSalaryNum || manualSalaryNum >= resolvedUmkAmount)) {
        salaryInputEl?.focus();
        throw new Error(`Gaji manual di bawah UMK harus diisi dan kurang dari Rp ${resolvedUmkAmount.toLocaleString('id-ID')}.`);
      }
      const resolvedSalary = resolveSalaryByTier({
        salaryTier,
        manualSalary: manualSalaryNum,
        currUmkAmount: resolvedUmkAmount
      });
      extra = {
        ...extra,
        work_start_date: workStart,
        salary: resolvedSalary,
        salary_tier: salaryTier,
        contract_duration_months: dur,
        contract_start_date: calc.startIso,
        contract_end_date: calc.endIso,
        official_position: officialPos,
        official_department: officialDept,
        assigned_nik: nik
      };
    }

    return {
      id: idx === 0 ? (existing?.id || null) : null,
      source_type: cand.source_type,
      applicant_id: cand.applicant_id || null,
      stage1_id: cand.stage1_id || null,
      candidate_name: cand.candidate_name,
      candidate_nik: cand.candidate_nik || '',
      candidate_whatsapp: cand.candidate_whatsapp || '',
      applied_position: cand.applied_position || '',
      interview_stage: slotStage,
      interview_date: interviewDate,
      pic_employee_id: picOpt.dataset.empId || null,
      pic_nik: picOpt.dataset.nik || '',
      pic_name: picOpt.dataset.name || picOpt.textContent,
      notes,
      decision: dec,
      ...extra
    };
  };

  if (printPkwtBtn) {
    printPkwtBtn.onclick = () => {
      if (typeof onPrintPkwt !== 'function') return;
      const cand = getSelectedCandidate();
      if (!cand) {
        errorBox.textContent = 'Please select a candidate first.';
        return;
      }
      const acceptedCard = getSlotCards().find(card => {
        const st = card.querySelector('.int-slot-stage')?.value;
        const dec = normalizeInterviewDecision(card.querySelector('.int-slot-decision')?.value || '');
        return st === 'Final Interview' && dec === 'Accepted';
      });
      if (!acceptedCard) return;
      const workStart = acceptedCard.querySelector('.int-slot-work-start')?.value || '';
      const dur = Number(acceptedCard.querySelector('.int-slot-duration')?.value) || 12;
      const calc = calculateContractDates(workStart, dur);
      const salaryTier = acceptedCard.querySelector('.int-slot-salary-tier')?.value === 'below_umk' ? 'below_umk' : 'umk_or_above';
      const salaryInputEl = acceptedCard.querySelector('.int-slot-salary');
      const manualSalaryNum = Number(String(salaryInputEl?.value || '').replace(/\D/g, ''));
      if (salaryTier === 'below_umk' && (!manualSalaryNum || manualSalaryNum >= resolvedUmkAmount)) {
        errorBox.textContent = `Gaji manual di bawah UMK harus lebih besar dari 0 dan kurang dari Rp ${resolvedUmkAmount.toLocaleString('id-ID')}.`;
        salaryInputEl?.focus();
        return;
      }
      const resolvedSalary = resolveSalaryByTier({
        salaryTier,
        manualSalary: manualSalaryNum,
        currUmkAmount: resolvedUmkAmount
      });
      onPrintPkwt({
        id: existing?.id || null,
        applicant_id: cand.applicant_id || null,
        candidate_name: cand.candidate_name,
        candidate_nik: cand.candidate_nik || '',
        candidate_whatsapp: cand.candidate_whatsapp || '',
        applied_position: cand.applied_position || '',
        official_position: acceptedCard.querySelector('.int-slot-off-pos')?.value?.trim() || cand.applied_position || '',
        official_department: acceptedCard.querySelector('.int-slot-off-dept')?.value?.trim() || '',
        assigned_nik: acceptedCard.querySelector('.int-slot-nik')?.value?.trim().toUpperCase() || '',
        contract_number: existing?.contract_number || '',
        work_start_date: workStart,
        contract_duration_months: dur,
        contract_start_date: calc?.startIso || workStart,
        contract_end_date: calc?.endIso || '',
        salary_tier: salaryTier,
        salary: resolvedSalary
      }, cand);
    };
  }

  form.onsubmit = async event => {
    event.preventDefault();
    errorBox.textContent = '';
    const saveBtn = $('#int-modal-save', modal);
    const cand = getSelectedCandidate();
    if (!cand) { errorBox.textContent = 'Please select a candidate.'; return; }
    const interviewDate = dateInput.value;
    if (!interviewDate) { errorBox.textContent = 'Please select an interview date.'; return; }

    const cards = getSlotCards();
    if (!cards.length) { errorBox.textContent = 'Minimal harus ada 1 interviewer.'; return; }

    const seenStages = new Set();
    const entries = [];
    try {
      for (let i = 0; i < cards.length; i += 1) {
        const entry = collectAndValidateSlotPayload(cards[i], cand, interviewDate, i);
        if (seenStages.has(entry.interview_stage)) {
          throw new Error(`Tahap ${INTERVIEW_STAGE_LABELS[entry.interview_stage] || entry.interview_stage} duplikat di form ini. Setiap tahap cukup 1 baris.`);
        }
        seenStages.add(entry.interview_stage);
        entries.push(entry);
      }
    } catch (validationErr) {
      errorBox.textContent = validationErr.message || 'Periksa kembali data interviewer.';
      return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';
    try {
      await onSave(entries, cand);
      modal.classList.add('hidden');
    } catch (err) {
      errorBox.textContent = formatAppError(err, 'Gagal menyimpan data interview.');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save';
    }
  };

  modal.classList.remove('hidden');
  try {
    candSelect.focus();
  } catch {}
}

export function openInvitedCandidateModal({
  existing = null,
  positions = [],
  applicants = [],
  linkedApplicantIds = new Set(),
  onSave
}) {
  let modal = $('#invited-candidate-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'invited-candidate-modal';
    modal.className = 'modal-backdrop hidden';
    modal.innerHTML = `<section class="employee-modal-card" role="dialog" aria-modal="true" aria-labelledby="inv-modal-title">
      <div class="employee-modal-head">
        <div>
          <small>RECRUITMENT · INVITED CANDIDATES</small>
          <h2 id="inv-modal-title">Add Invited Candidate</h2>
        </div>
        <button type="button" class="modal-close" id="inv-modal-close" aria-label="Close">×</button>
      </div>
      <form id="inv-modal-form">
        <div class="employee-form-grid">
          <label>Date
            <input class="input" type="date" name="invite_date" required>
          </label>
          <label>Source
            <select class="select" name="source" required></select>
          </label>
          <label>Candidate Name
            <input class="input" type="text" name="candidate_name" required maxlength="120" placeholder="Enter candidate full name">
          </label>
          <label>Applied Position (Settings)
            <select class="select" name="applied_position" required></select>
          </label>
          <label class="employee-notes">Status
            <select class="select" name="status" required></select>
          </label>
          <label id="inv-link-wrap" class="employee-notes hidden">Link to Candidate List Record
            <select class="select" name="linked_applicant_id"></select>
          </label>
          <label class="employee-notes">Notes (Optional)
            <input class="input" type="text" name="notes" maxlength="300" placeholder="Optional invitation note…">
          </label>
        </div>
        <div id="inv-modal-error" class="form-error" role="alert"></div>
        <div class="employee-modal-actions">
          <button type="button" class="btn btn-secondary" id="inv-modal-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary" id="inv-modal-save">Save</button>
        </div>
      </form>
    </section>`;
    document.body.append(modal);
    const close = () => modal.classList.add('hidden');
    $('#inv-modal-close', modal).addEventListener('click', close);
    $('#inv-modal-cancel', modal).addEventListener('click', close);
    bindSafeModalClose(modal, close, { closeOnBackdrop: false });
  }

  const form = $('#inv-modal-form', modal);
  const errorBox = $('#inv-modal-error', modal);
  const posSelect = form.elements.applied_position;
  const sourceSelect = form.elements.source;
  const statusSelect = form.elements.status;
  const linkWrap = $('#inv-link-wrap', modal);
  const linkSelect = form.elements.linked_applicant_id;

  form.reset();
  errorBox.textContent = '';

  const isLinkingAuto = Boolean(existing?.isAutoOnly);
  $('#inv-modal-title', modal).textContent = existing
    ? (isLinkingAuto ? 'Update Candidate Source & Invite Record' : 'Edit Invited Candidate')
    : 'Add Invited Candidate';

  const currentPos = String(existing?.appliedPosition || '').trim();
  const posOptions = [...new Set([...(positions || []), currentPos].filter(pos => pos && pos !== '—'))];
  posSelect.innerHTML = `<option value="">Select position…</option>` +
    posOptions.map(pos => `<option value="${esc(pos)}">${esc(pos)}</option>`).join('');

  const sourceChoices = [...new Set([...INVITE_SOURCES, ...(existing?.source && existing.source !== '—' ? [existing.source] : [])])];
  sourceSelect.innerHTML = sourceChoices.map(src => `<option value="${esc(src)}">${esc(src)}</option>`).join('');
  statusSelect.innerHTML = INVITE_STATUSES.map(st => `<option value="${esc(st)}">${esc(st)}</option>`).join('');

  const availableApplicants = (applicants || []).filter(a => a.stage !== 'stage1_pending');
  linkSelect.innerHTML = `<option value="">Select candidate from Candidate List…</option>` +
    availableApplicants.map(a => {
      const alreadyLinkedElsewhere = linkedApplicantIds.has(a.id) && a.id !== existing?.linkedApplicantId;
      const suffix = alreadyLinkedElsewhere ? ' [Already Linked]' : '';
      return `<option value="${esc(a.id)}" ${alreadyLinkedElsewhere ? 'disabled' : ''}>${esc(a.full_name)} — ${esc(a.position || '—')}${a.nik ? ` (${esc(a.nik)})` : ''}${suffix}</option>`;
    }).join('');

  form.elements.invite_date.value = existing?.inviteDate || new Date().toISOString().slice(0, 10);
  form.elements.candidate_name.value = existing?.candidateName && existing.candidateName !== '—' ? existing.candidateName : '';
  posSelect.value = currentPos && currentPos !== '—' ? currentPos : '';
  sourceSelect.value = sourceChoices.includes(existing?.source) ? existing.source : 'Jobstreet';
  statusSelect.value = existing?.status === 'Responded' ? 'Responded' : 'No Response';
  linkSelect.value = existing?.linkedApplicantId || '';
  form.elements.notes.value = existing?.notes || '';
  enhanceSearchableSelect(posSelect, { placeholder: 'Ketik atau pilih posisi…' });
  enhanceSearchableSelect(linkSelect, { placeholder: 'Ketik nama / NIK kandidat…' });

  const hasStage1Link = Boolean(existing?.linkedStage1Id);
  const syncLinkVisibility = () => {
    const isResponded = statusSelect.value === 'Responded';
    linkWrap.classList.toggle('hidden', !isResponded);
    linkSelect.required = isResponded && !hasStage1Link;
  };
  statusSelect.onchange = syncLinkVisibility;

  linkSelect.onchange = () => {
    const matched = availableApplicants.find(a => a.id === linkSelect.value);
    if (matched) {
      form.elements.candidate_name.value = matched.full_name || form.elements.candidate_name.value;
      if (matched.position && [...posSelect.options].some(o => o.value === matched.position)) {
        posSelect.value = matched.position;
        posSelect._searchable?.sync();
      }
    }
  };
  syncLinkVisibility();

  form.onsubmit = async event => {
    event.preventDefault();
    errorBox.textContent = '';
    const saveBtn = $('#inv-modal-save', modal);
    const inviteDate = form.elements.invite_date.value;
    const candidateName = form.elements.candidate_name.value.trim();
    const appliedPosition = posSelect.value.trim();
    const source = sourceSelect.value;
    const status = statusSelect.value;
    const linkedApplicantId = status === 'Responded' ? (linkSelect.value || null) : null;
    const linkedStage1Id = existing?.linkedStage1Id || null;

    if (!inviteDate) { errorBox.textContent = 'Please select an invitation date.'; return; }
    if (!candidateName) { errorBox.textContent = 'Candidate name is required.'; return; }
    if (!appliedPosition) { errorBox.textContent = 'Please select the applied position.'; return; }
    if (status === 'Responded' && !linkedApplicantId && !linkedStage1Id) {
      errorBox.textContent = 'Please connect this Responded entry to a candidate in Candidate List to avoid duplicates.';
      linkSelect.focus();
      return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';
    try {
      await onSave({
        id: existing?.manualId || null,
        invite_date: inviteDate,
        candidate_name: candidateName,
        applied_position: appliedPosition,
        source,
        status,
        linked_applicant_id: linkedApplicantId,
        linked_stage1_id: linkedStage1Id,
        notes: form.elements.notes.value.trim()
      });
      modal.classList.add('hidden');
    } catch (err) {
      errorBox.textContent = err.message || 'Failed to save invited candidate.';
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save';
    }
  };

  modal.classList.remove('hidden');
  form.elements.candidate_name.focus();
}

export function openStage1LeadDetailModal({
  lead,
  vacancies = [],
  applySchema = null,
  scoringConfig = null,
  statusLabel = '',
  statusTone = 'muted',
  onEdit = null
} = {}) {
  if (!lead) return;
  let modal = $('#stage1-lead-detail-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'stage1-lead-detail-modal';
    modal.className = 'modal-backdrop hidden';
    modal.innerHTML = `<section class="employee-modal-card lead-qa-modal-card" role="dialog" aria-modal="true" aria-labelledby="s1-qa-title">
      <div class="employee-modal-head">
        <div>
          <small>LEAD REGISTER</small>
          <h2 id="s1-qa-title">Jawaban Kandidat</h2>
          <p id="s1-qa-sub" class="lead-qa-sub"></p>
        </div>
        <button type="button" class="modal-close" id="s1-qa-close" aria-label="Close">×</button>
      </div>
      <div id="s1-qa-meta" class="lead-qa-meta"></div>
      <div id="s1-qa-body" class="lead-qa-list"></div>
      <div class="employee-modal-actions">
        <button type="button" class="btn btn-secondary hidden" id="s1-qa-edit">Edit Lead</button>
        <button type="button" class="btn btn-primary" id="s1-qa-done">Tutup</button>
      </div>
    </section>`;
    document.body.append(modal);
    const close = () => modal.classList.add('hidden');
    $('#s1-qa-close', modal).addEventListener('click', close);
    $('#s1-qa-done', modal).addEventListener('click', close);
    bindSafeModalClose(modal, close, { closeOnBackdrop: true });
  }

  const { pairs, scoreSummary } = buildLeadRegisterQaItems(lead, { vacancies, applySchema, scoringConfig });
  $('#s1-qa-title', modal).textContent = lead.full_name || 'Kandidat';
  $('#s1-qa-sub', modal).textContent = lead.position || '-';

  const metaPills = [];
  if (statusLabel) {
    metaPills.push(`<span class="status-pill ${esc(statusTone || 'muted')}">${esc(statusLabel)}</span>`);
  }
  if (scoreSummary) {
    const scoreTone = scoreSummary.recommended ? 'green' : 'gold';
    const scoreText = `${scoreSummary.totalScore}/${scoreSummary.maxScore} (${scoreSummary.percentageScore}%) · ${scoreSummary.recommended ? 'Qualified' : 'Below Min'}`;
    metaPills.push(`<span class="status-pill ${scoreTone}">Skor: ${esc(scoreText)}</span>`);
  }
  const metaBox = $('#s1-qa-meta', modal);
  metaBox.innerHTML = metaPills.join('');
  metaBox.classList.toggle('hidden', metaPills.length === 0);

  const bodyEl = $('#s1-qa-body', modal);
  bodyEl.innerHTML = pairs.length
    ? pairs.map(item => `
        <div class="lead-qa-item">
          <div class="lead-qa-q-row">
            <span class="lead-qa-q">${esc(item.question)}</span>
            ${item.maxPoints !== null && item.maxPoints !== undefined
              ? `<span class="lead-qa-pts">${esc(item.points ?? 0)}/${esc(item.maxPoints)}</span>`
              : ''}
          </div>
          <div class="lead-qa-a">${esc(item.answer)}</div>
        </div>
      `).join('')
    : '<div class="lead-qa-empty">Belum ada pertanyaan dan jawaban yang tercatat untuk kandidat ini.</div>';

  const editBtn = $('#s1-qa-edit', modal);
  if (typeof onEdit === 'function') {
    editBtn.classList.remove('hidden');
    editBtn.onclick = () => {
      modal.classList.add('hidden');
      onEdit();
    };
  } else {
    editBtn.classList.add('hidden');
    editBtn.onclick = null;
  }

  modal.classList.remove('hidden');
}

export function openStage1LeadModal({ lead, positions = [], onSave }) {
  if (!lead) return;
  let modal = $('#stage1-lead-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'stage1-lead-modal';
    modal.className = 'modal-backdrop hidden';
    modal.innerHTML = `<section class="employee-modal-card" style="width:min(540px,100%)" role="dialog" aria-modal="true" aria-labelledby="s1-modal-title">
      <div class="employee-modal-head">
        <div>
          <small>LEAD REGISTER</small>
          <h2 id="s1-modal-title">Edit Lead Record</h2>
        </div>
        <button type="button" class="modal-close" id="s1-modal-close" aria-label="Close">×</button>
      </div>
      <form id="s1-modal-form">
        <div class="employee-form-grid">
          <label class="employee-notes">Applicant Name
            <input class="input" type="text" name="full_name" required maxlength="120" placeholder="Full name">
          </label>
          <label>Applied Position
            <select class="select" name="position" required></select>
          </label>
          <label>Source
            <select class="select" name="source" required></select>
          </label>
          <label>WhatsApp No.
            <input class="input" type="text" name="whatsapp" maxlength="40" placeholder="08xxxxxxxxxx">
          </label>
          <label>Lead Recommendation
            <select class="select" name="recommendation">
              <option value="Pending">Pending</option>
              <option value="Recommended">Recommended</option>
              <option value="Not Recommended">Not Recommended</option>
            </select>
          </label>
          <div id="s1-modal-answers" class="employee-notes upload-preview-box hidden" style="margin-top:4px"></div>
        </div>
        <div id="s1-modal-error" class="form-error" role="alert"></div>
        <div class="employee-modal-actions">
          <button type="button" class="btn btn-secondary" id="s1-modal-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary" id="s1-modal-save">Save Changes</button>
        </div>
      </form>
    </section>`;
    document.body.append(modal);
    const close = () => modal.classList.add('hidden');
    $('#s1-modal-close', modal).addEventListener('click', close);
    $('#s1-modal-cancel', modal).addEventListener('click', close);
    bindSafeModalClose(modal, close, { closeOnBackdrop: false });
  }

  const form = $('#s1-modal-form', modal);
  const errorBox = $('#s1-modal-error', modal);
  const posSelect = form.elements.position;
  const srcSelect = form.elements.source;
  const recSelect = form.elements.recommendation;

  form.reset();
  errorBox.textContent = '';

  const currentPos = String(lead.position || '').trim();
  const posOptions = [...new Set([...(positions || []), currentPos].filter(pos => pos && pos !== '—' && pos !== '-'))];
  posSelect.innerHTML = `<option value="">Select position…</option>` +
    posOptions.map(pos => `<option value="${esc(pos)}">${esc(pos)}</option>`).join('');

  const currentSource = String(lead.source || '').trim();
  const srcOptions = [...new Set([...INVITE_SOURCES, ...(currentSource && currentSource !== '-' ? [currentSource] : [])])];
  srcSelect.innerHTML = srcOptions.map(src => `<option value="${esc(src)}">${esc(src)}</option>`).join('');

  form.elements.full_name.value = lead.full_name || '';
  posSelect.value = currentPos || '';
  srcSelect.value = srcOptions.includes(currentSource) ? currentSource : (srcOptions[0] || 'Jobstreet');
  form.elements.whatsapp.value = lead.whatsapp || '';
  const recVal = ['Pending', 'Recommended', 'Not Recommended'].includes(lead.recommendation) ? lead.recommendation : 'Pending';
  recSelect.value = recVal;
  enhanceSearchableSelect(posSelect, { placeholder: 'Ketik atau pilih posisi…' });
  $('#s1-modal-title', modal).textContent = `Edit Lead · ${lead.full_name || 'Candidate'}`;

  const answersBox = $('#s1-modal-answers', modal);
  if (answersBox) {
    const detailLines = [];
    const locParts = [String(lead.city || '').trim(), String(lead.district || '').trim()].filter(Boolean);
    if (locParts.length) {
      detailLines.push(`<div><b>Tempat tinggal saat ini:</b> ${esc(locParts.join(' — '))}</div>`);
    }
    const exp = lead.experience_details && typeof lead.experience_details === 'object' ? lead.experience_details : {};
    const breakdown = Array.isArray(exp._scoring?.questionBreakdown) ? exp._scoring.questionBreakdown : [];
    const coveredIds = new Set();
    for (const item of breakdown) {
      if (!item || !item.label) continue;
      coveredIds.add(item.id);
      const ansText = Array.isArray(item.answer) ? item.answer.join(', ') : String(item.answer ?? '').trim();
      if (ansText) {
        detailLines.push(`<div><b>${esc(item.label)}:</b> ${esc(ansText)}</div>`);
      }
    }
    for (const [k, v] of Object.entries(exp)) {
      if (k === '_scoring' || k === 'sumber_informasi' || coveredIds.has(k)) continue;
      const ansText = Array.isArray(v) ? v.join(', ') : String(v ?? '').trim();
      if (ansText) {
        detailLines.push(`<div><b>${esc(k)}:</b> ${esc(ansText)}</div>`);
      }
    }
    if (detailLines.length) {
      answersBox.innerHTML = `<div style="font-size:12px;line-height:1.5;display:grid;gap:4px">${detailLines.join('')}</div>`;
      answersBox.classList.remove('hidden');
    } else {
      answersBox.innerHTML = '';
      answersBox.classList.add('hidden');
    }
  }

  form.onsubmit = async event => {
    event.preventDefault();
    errorBox.textContent = '';
    const saveBtn = $('#s1-modal-save', modal);
    const fullName = form.elements.full_name.value.trim();
    const position = posSelect.value.trim();
    const source = srcSelect.value;
    const whatsapp = form.elements.whatsapp.value.trim();
    const recommendation = recSelect.value;

    if (fullName.length < 2) {
      errorBox.textContent = 'Applicant name must be at least 2 characters.';
      form.elements.full_name.focus();
      return;
    }
    if (!position) {
      errorBox.textContent = 'Please select an applied position.';
      posSelect.focus();
      return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';
    try {
      await onSave({
        id: lead.id,
        full_name: fullName,
        position,
        source,
        whatsapp,
        recommendation
      });
      modal.classList.add('hidden');
    } catch (err) {
      errorBox.textContent = formatAppError(err, 'Failed to update lead record.');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Changes';
    }
  };

  modal.classList.remove('hidden');
  form.elements.full_name.focus();
}

export function openCvScreeningModal({ existing = null, positions = [], onSave }) {
  let modal = $('#cv-screening-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'cv-screening-modal';
    modal.className = 'modal-backdrop hidden';
    modal.innerHTML = `<section class="employee-modal-card" style="width:min(480px,100%)" role="dialog" aria-modal="true" aria-labelledby="cv-scr-title">
      <div class="employee-modal-head">
        <div>
          <small>RECRUITMENT · CV SCREENING</small>
          <h2 id="cv-scr-title">Update CV Screening Count</h2>
        </div>
        <button type="button" class="modal-close" id="cv-scr-close" aria-label="Close">×</button>
      </div>
      <form id="cv-scr-form">
        <div class="employee-form-grid">
          <label class="employee-notes">Date
            <input class="input" type="date" name="screening_date" required>
          </label>
          <label class="employee-notes">Position
            <select class="select" name="position" required></select>
          </label>
          <label class="employee-notes">Source
            <select class="select" name="source" required></select>
          </label>
          <label class="employee-notes">Screening Count
            <input class="input" type="number" name="screening_count" min="0" step="1" required placeholder="0">
          </label>
          <label class="employee-notes">Notes (Optional)
            <input class="input" type="text" name="notes" maxlength="250" placeholder="Optional note…">
          </label>
        </div>
        <div id="cv-scr-error" class="form-error" role="alert"></div>
        <div class="employee-modal-actions">
          <button type="button" class="btn btn-secondary" id="cv-scr-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary" id="cv-scr-save">Save Count</button>
        </div>
      </form>
    </section>`;
    document.body.append(modal);
    const close = () => modal.classList.add('hidden');
    $('#cv-scr-close', modal).addEventListener('click', close);
    $('#cv-scr-cancel', modal).addEventListener('click', close);
    bindSafeModalClose(modal, close, { closeOnBackdrop: false });
  }

  const form = $('#cv-scr-form', modal);
  const errorBox = $('#cv-scr-error', modal);
  form.reset();
  errorBox.textContent = '';

  const fallbackDate = String(
    existing?.screeningDate ||
    existing?.screening_date ||
    existing?.updatedAt ||
    existing?.updated_at ||
    existing?.created_at ||
    new Date().toISOString()
  ).slice(0, 10);
  form.elements.screening_date.value = /^\d{4}-\d{2}-\d{2}$/.test(fallbackDate)
    ? fallbackDate
    : new Date().toISOString().slice(0, 10);

  const positionSelect = form.elements.position;
  const existingPos = String(existing?.position || '').trim();
  const posList = [...new Set([...(positions || []), ...(existingPos ? [existingPos] : [])].filter(Boolean))];
  positionSelect.innerHTML = `<option value="">Select position…</option>` +
    posList.map(pos => `<option value="${esc(pos)}">${esc(pos)}</option>`).join('');
  positionSelect.value = existingPos || '';
  positionSelect.disabled = Boolean(existing?.id && existingPos);
  enhanceSearchableSelect(positionSelect, { placeholder: 'Ketik atau pilih posisi…' });

  const sourceSelect = form.elements.source;
  const sourceList = [...new Set([...INVITE_SOURCES, ...(existing?.source ? [existing.source] : [])])];
  sourceSelect.innerHTML = sourceList.map(src => `<option value="${esc(src)}">${esc(src)}</option>`).join('');
  sourceSelect.value = existing?.source || 'Jobstreet';
  sourceSelect.disabled = Boolean(existing?.id && existingPos);

  form.elements.screening_count.value = existing ? String(existing.screeningCount ?? existing.screening_count ?? 0) : '';
  form.elements.notes.value = existing?.notes || '';
  $('#cv-scr-title', modal).textContent = existing
    ? `Edit Screening · ${existingPos ? `${existingPos} · ` : ''}${existing.source}`
    : 'Add CV Screening Count';

  form.onsubmit = async event => {
    event.preventDefault();
    errorBox.textContent = '';
    const saveBtn = $('#cv-scr-save', modal);
    const screeningDate = form.elements.screening_date.value.trim();
    const position = positionSelect.disabled ? existingPos : positionSelect.value.trim();
    const source = sourceSelect.disabled ? (existing?.source || '') : sourceSelect.value;
    const count = Number.parseInt(form.elements.screening_count.value, 10);
    if (!screeningDate) { errorBox.textContent = 'Please select a date.'; form.elements.screening_date.focus(); return; }
    if (!position) { errorBox.textContent = 'Please select a position.'; positionSelect.focus(); return; }
    if (!source) { errorBox.textContent = 'Please select a source.'; sourceSelect.focus(); return; }
    if (!Number.isInteger(count) || count < 0) {
      errorBox.textContent = 'Screening count must be 0 or higher.';
      return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';
    try {
      await onSave({
        id: existing?.id || null,
        screening_date: screeningDate,
        position,
        source,
        screening_count: count,
        notes: form.elements.notes.value.trim()
      });
      modal.classList.add('hidden');
    } catch (err) {
      errorBox.textContent = err.message || 'Failed to save CV screening record.';
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Count';
    }
  };

  modal.classList.remove('hidden');
  (existing && existingPos ? form.elements.screening_count : positionSelect).focus();
}

export function openFullEmployeeModal({ employee = null, applicant = null, onSave }) {
  let modal = $('#employee-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'employee-modal';
    modal.className = 'modal-backdrop hidden';
    modal.innerHTML = `<section class="employee-modal-card" style="width:min(760px,100%)" role="dialog" aria-modal="true" aria-labelledby="employee-modal-title">
      <div class="employee-modal-head">
        <div><small>EMPLOYEE DIRECTORY</small><h2 id="employee-modal-title">Employee Record</h2></div>
        <button type="button" class="modal-close" id="employee-modal-close" aria-label="Close">×</button>
      </div>
      <form id="employee-form">
        <div class="employee-form-grid">
          <label>Name<input class="input" name="full_name" required maxlength="120"></label>
          <label>Employee NIK<input class="input" name="employee_no" required maxlength="40" placeholder="e.g., ST 130116"></label>
          <label>Department<input class="input" name="department" maxlength="120"></label>
          <label>Position<input class="input" name="position" maxlength="120"></label>
          <label>Join Date<input class="input" type="date" name="join_date"></label>
          <label>Status<select class="select" name="employment_status">
            <option value="TETAP">TETAP (Permanent)</option>
            <option value="KONTRAK">KONTRAK (Contract)</option>
            <option value="HARIAN">HARIAN (Daily)</option>
            <option value="Probation">Probation</option>
            <option value="Nonaktif">Inactive</option>
          </select></label>
          <label>Contract Start<input class="input" type="date" name="contract_start_date"></label>
          <label>Contract End<input class="input" type="date" name="contract_end_date"></label>
          <label class="employee-notes">Address<input class="input" name="address" maxlength="300"></label>
          <label>ID Card NIK (16 Digits)<input class="input" name="ktp_nik" maxlength="20" inputmode="numeric"></label>
          <label>Phone No.<input class="input" name="phone" maxlength="30"></label>
          <label>Birth Place<input class="input" name="birth_place" maxlength="100"></label>
          <label>Birth Date<input class="input" type="date" name="birth_date"></label>
          <label>Education<input class="input" name="education" maxlength="60" placeholder="SMA / SMK / S1 / SMP"></label>
          <label>Gender<select class="select" name="gender">
            <option value="">Select…</option>
            <option value="Laki-laki">Male (Laki-laki)</option>
            <option value="Perempuan">Female (Perempuan)</option>
          </select></label>
          <label>Religion<input class="input" name="religion" maxlength="40" placeholder="Islam / Christian / etc."></label>
          <label>Home Base<select class="select" name="home_base">
            <option value="PASURUAN">PASURUAN</option>
            <option value="SURABAYA">SURABAYA</option>
            <option value="JAKARTA">JAKARTA</option>
            <option value="KILN DRY">KILN DRY</option>
          </select></label>
          <label>Company<select class="select" name="company_entity">
            <option value="MITRA">MITRA — PT. Mitra Binamandiri Makmur</option>
            <option value="REHOLZ">REHOLZ — PT Radin Mitra Lestari</option>
          </select></label>
          <label>Notes<input class="input" name="notes" maxlength="500"></label>
        </div>
        <div id="employee-form-error" class="form-error" role="alert"></div>
        <div class="employee-modal-actions">
          <button type="button" class="btn btn-secondary" id="employee-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary" id="employee-save">Save Record</button>
        </div>
      </form>
    </section>`;
    document.body.append(modal);
    const close = () => modal.classList.add('hidden');
    $('#employee-modal-close', modal).addEventListener('click', close);
    $('#employee-cancel', modal).addEventListener('click', close);
    bindSafeModalClose(modal, close, { closeOnBackdrop: false });
  }

  const form = $('#employee-form', modal);
  const errorBox = $('#employee-form-error', modal);
  form.reset();
  errorBox.textContent = '';
  const appData = applicant?.application_data || {};
  const genderRaw = employee?.gender || appData.gender || '';
  const genderNormalized = genderRaw === 'L' ? 'Laki-laki' : genderRaw === 'P' ? 'Perempuan' : genderRaw;

  form.elements.full_name.value = employee?.full_name || applicant?.full_name || appData.nama || '';
  form.elements.employee_no.value = employee?.employee_no || '';
  form.elements.department.value = employee?.department || '';
  form.elements.position.value = employee?.position || applicant?.position || '';
  form.elements.join_date.value = employee?.join_date || new Date().toISOString().slice(0, 10);
  const statusVal = String(employee?.employment_status || 'KONTRAK').toUpperCase();
  if ([...form.elements.employment_status.options].some(o => o.value.toUpperCase() === statusVal)) {
    form.elements.employment_status.value = [...form.elements.employment_status.options].find(o => o.value.toUpperCase() === statusVal).value;
  } else {
    const opt = document.createElement('option');
    opt.value = employee?.employment_status || 'KONTRAK';
    opt.textContent = opt.value;
    form.elements.employment_status.append(opt);
    form.elements.employment_status.value = opt.value;
  }
  form.elements.contract_start_date.value = employee?.contract_start_date || '';
  form.elements.contract_end_date.value = employee?.contract_end_date || '';
  form.elements.address.value = employee?.address || appData.alamat_asal || appData.domisili || '';
  form.elements.ktp_nik.value = employee?.ktp_nik || applicant?.nik || appData.nik || '';
  form.elements.phone.value = employee?.phone || appData.telepon || '';
  form.elements.birth_place.value = employee?.birth_place || appData.tempat_lahir || '';
  form.elements.birth_date.value = employee?.birth_date || appData.tanggal_lahir || '';
  form.elements.education.value = employee?.education || appData.pendidikan_terakhir || '';
  form.elements.gender.value = genderNormalized || '';
  form.elements.religion.value = employee?.religion || appData.agama || '';
  const hbVal = normalizeHomeBase(employee?.home_base || 'PASURUAN');
  if (![...form.elements.home_base.options].some(o => o.value === hbVal)) {
    const opt = document.createElement('option');
    opt.value = hbVal;
    opt.textContent = hbVal;
    form.elements.home_base.append(opt);
  }
  form.elements.home_base.value = hbVal;
  form.elements.company_entity.value = normalizeCompanyEntity(employee?.company_entity || 'MITRA');
  form.elements.notes.value = employee?.notes || '';

  $('#employee-modal-title', modal).textContent = employee ? `Edit Employee · ${form.elements.full_name.value}` : 'Add Employee';

  form.onsubmit = async event => {
    event.preventDefault();
    const saveBtn = $('#employee-save', modal);
    errorBox.textContent = '';
    const fd = Object.fromEntries(new FormData(form).entries());
    if (!fd.full_name.trim() || !fd.employee_no.trim()) {
      errorBox.textContent = 'Name and Employee NIK are required.';
      return;
    }
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';
    try {
      await onSave(normalizeEmployeeRecordUppercase({
        id: employee?.id || null,
        applicant_id: employee?.applicant_id || applicant?.id || null,
        full_name: fd.full_name.trim(),
        employee_no: fd.employee_no.trim().toUpperCase(),
        department: fd.department.trim(),
        position: fd.position.trim(),
        join_date: fd.join_date || null,
        employment_status: fd.employment_status,
        contract_start_date: fd.contract_start_date || null,
        contract_end_date: fd.contract_end_date || null,
        address: fd.address.trim(),
        ktp_nik: fd.ktp_nik.trim(),
        phone: fd.phone.trim(),
        birth_place: fd.birth_place.trim(),
        birth_date: fd.birth_date || null,
        education: fd.education.trim(),
        gender: fd.gender,
        religion: fd.religion.trim(),
        home_base: normalizeHomeBase(fd.home_base),
        company_entity: normalizeCompanyEntity(fd.company_entity),
        notes: fd.notes.trim()
      }));
      modal.classList.add('hidden');
    } catch (err) {
      errorBox.textContent = formatAppError(err, 'Gagal menyimpan data karyawan.');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Record';
    }
  };

  modal.classList.remove('hidden');
  form.elements.full_name.focus();
}

export function openEmployeeUploadModal({ onImport, onDownloadTemplate }) {
  let modal = $('#employee-upload-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'employee-upload-modal';
    modal.className = 'modal-backdrop hidden';
    modal.innerHTML = `<section class="employee-modal-card" style="width:min(720px,100%)" role="dialog" aria-modal="true" aria-labelledby="emp-upload-title">
      <div class="employee-modal-head">
        <div><small>EMPLOYEE DIRECTORY · IMPORT DATA</small><h2 id="emp-upload-title">Upload Employee Data (XLSX / CSV)</h2></div>
        <button type="button" class="modal-close" id="emp-upload-close" aria-label="Close">×</button>
      </div>
      <div class="upload-preview-box">
        <b>Required Spreadsheet Format (18 Columns):</b>
        <div style="margin-top:6px;color:var(--muted);line-height:1.5">${esc(EMPLOYEE_TABLE_HEADERS.join(' · '))}</div>
        <div style="margin-top:10px">
          <button type="button" class="btn btn-secondary btn-xs" id="emp-download-template">Download XLSX Template ↓</button>
        </div>
      </div>
      <div style="margin-top:14px">
        <label class="field-label" for="emp-upload-file" style="margin-top:0">Select File (.xlsx, .xls, .csv)</label>
        <input id="emp-upload-file" class="input" type="file" accept=".xlsx,.xls,.csv">
      </div>
      <div id="emp-upload-preview" class="upload-preview-box hidden"></div>
      <div id="emp-upload-error" class="form-error" role="alert"></div>
      <div class="employee-modal-actions">
        <button type="button" class="btn btn-secondary" id="emp-upload-cancel">Cancel</button>
        <button type="button" class="btn btn-primary" id="emp-upload-confirm" disabled>Import to Employee Directory</button>
      </div>
    </section>`;
    document.body.append(modal);
    const close = () => modal.classList.add('hidden');
    $('#emp-upload-close', modal).addEventListener('click', close);
    $('#emp-upload-cancel', modal).addEventListener('click', close);
    bindSafeModalClose(modal, close, { closeOnBackdrop: false });
  }

  let parsedRows = [];
  const fileInput = $('#emp-upload-file', modal);
  const previewBox = $('#emp-upload-preview', modal);
  const errorBox = $('#emp-upload-error', modal);
  const confirmBtn = $('#emp-upload-confirm', modal);

  fileInput.value = '';
  previewBox.classList.add('hidden');
  previewBox.innerHTML = '';
  errorBox.textContent = '';
  confirmBtn.disabled = true;

  $('#emp-download-template', modal).onclick = () => onDownloadTemplate();

  fileInput.onchange = async () => {
    const file = fileInput.files?.[0];
    parsedRows = [];
    confirmBtn.disabled = true;
    errorBox.textContent = '';
    previewBox.classList.add('hidden');
    if (!file) return;
    try {
      const XLSX = await import('/vendor/xlsx.mjs')
        .then(m => (m.read ? m : m.default || m))
        .catch(() => import('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm'));
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array', cellDates: false });
      const sheetName = wb.SheetNames[0];
      if (!sheetName) throw new Error('No worksheet found in the selected file.');
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: '' });
      const { rows, errors } = parseEmployeeWorksheetAoa(aoa);
      if (errors.length) {
        errorBox.textContent = errors.slice(0, 3).join(' ');
      }
      if (!rows.length) {
        if (!errorBox.textContent) errorBox.textContent = 'No valid employee rows found.';
        return;
      }
      parsedRows = rows;
      confirmBtn.disabled = false;
      previewBox.classList.remove('hidden');
      previewBox.innerHTML = `<b>${rows.length} rows ready to import</b> (matched by unique NIK):<div style="margin-top:6px;max-height:140px;overflow:auto">${rows.slice(0, 8).map(r => `<div>• <b>${esc(r.employee_no)}</b> — ${esc(r.full_name)} (${esc(r.department || '—')} · ${esc(r.home_base || 'PASURUAN')} · ${esc(r.company_entity || 'MITRA')})</div>`).join('')}${rows.length > 8 ? `<div>… and ${rows.length - 8} more rows.</div>` : ''}</div>`;
    } catch (err) {
      errorBox.textContent = formatAppError(err, 'Gagal membaca file spreadsheet.');
    }
  };

  confirmBtn.onclick = async () => {
    if (!parsedRows.length) return;
    confirmBtn.disabled = true;
    confirmBtn.textContent = 'Importing…';
    errorBox.textContent = '';
    try {
      await onImport(parsedRows);
      modal.classList.add('hidden');
    } catch (err) {
      errorBox.textContent = formatAppError(err, 'Gagal mengimpor data karyawan.');
    } finally {
      confirmBtn.disabled = false;
      confirmBtn.textContent = 'Import to Employee Directory';
    }
  };

  modal.classList.remove('hidden');
}

export function openUserModal({ existing = null, employees = [], menuPermissionsMap = {}, paScopesMap = {}, onSave }) {
  let modal = $('#user-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'user-modal';
    modal.className = 'modal-backdrop hidden';
    modal.innerHTML = `<section class="employee-modal-card" style="width:min(760px,96vw)" role="dialog" aria-modal="true" aria-labelledby="user-modal-title">
      <div class="employee-modal-head">
        <div><small>USER MANAGEMENT</small><h2 id="user-modal-title">Add User</h2></div>
        <button type="button" class="modal-close" id="user-modal-close" aria-label="Close">×</button>
      </div>
      <form id="user-modal-form">
        <div class="employee-form-grid">
          <label class="employee-notes" id="user-emp-select-wrap">Select Employee (Employee Directory)
            <select class="select" name="employee_id"></select>
          </label>
          <label>Employee NIK<input class="input" name="nik" required maxlength="32" placeholder="Auto-filled from Employee Directory"></label>
          <label>Employee Name<input class="input" name="full_name" required maxlength="100" placeholder="Auto-filled from Employee Directory"></label>
          <label>Role<select class="select" name="role"><option value="Superadmin">Superadmin</option></select></label>
          <label>PIN (4–12 Digits)
            <div class="pin-input-wrap" style="margin-top:6px">
              <input class="input" name="pin" type="password" inputmode="numeric" maxlength="12" style="margin-top:0" placeholder="Enter numeric PIN">
              <button type="button" id="user-pin-eye" class="pin-toggle-btn" aria-label="Reveal PIN">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
              </button>
            </div>
          </label>
          <div class="employee-notes" id="user-menu-perm-section">
            <div class="user-perm-panel">
              <div class="user-perm-head">
                <strong>Akses Menu Workspace (<span id="user-perm-selected-count">0</span> / ${ALL_CONFIGURABLE_MENU_VIEWS.length})</strong>
                <div class="user-perm-tools" id="user-perm-tools">
                  <button type="button" class="btn btn-secondary btn-xs" id="user-perm-all">Pilih Semua</button>
                  <button type="button" class="btn btn-secondary btn-xs" id="user-perm-standard">Akses Standar</button>
                  <button type="button" class="btn btn-secondary btn-xs" id="user-perm-clear">Dashboard Saja</button>
                </div>
              </div>
              <div id="user-perm-root-note" class="subtle hidden" style="font-size:12px">Akun Root Admin selalu memiliki akses penuh ke seluruh menu.</div>
              <div class="user-perm-groups" id="user-perm-groups">
                ${PORTAL_MENU_GROUPS.map(group => `
                  <div class="user-perm-group" data-perm-group="${esc(group.id)}">
                    <div class="user-perm-group-title">
                      <span>${esc(group.label)}</span>
                      <button type="button" class="icon-btn" style="padding:1px 6px;font-size:10.5px" data-perm-group-toggle="${esc(group.id)}">Semua</button>
                    </div>
                    ${group.items.map(item => `
                      <label class="user-perm-item">
                        <input type="checkbox" name="menu_perm" value="${esc(item.view)}">
                        <span>${esc(item.label)}</span>
                      </label>
                    `).join('')}
                  </div>
                `).join('')}
              </div>
            </div>
          </div>
          <div class="employee-notes" id="user-pa-scope-section">
            <div class="user-perm-panel">
              <div class="user-perm-head">
                <strong>Akses Portal /PA &amp; Departemen Kelolaan</strong>
                <div class="user-perm-tools" id="user-pa-tools">
                  <button type="button" class="btn btn-secondary btn-xs" id="user-pa-select-all">Semua Dept</button>
                  <button type="button" class="btn btn-secondary btn-xs" id="user-pa-clear-depts">Kosongkan Dept</button>
                </div>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:14px;margin:8px 0">
                <label class="user-perm-item">
                  <input type="checkbox" id="user-pa-enabled">
                  <span>Aktifkan Portal /PA</span>
                </label>
                <label class="user-perm-item">
                  <input type="checkbox" id="user-pa-only">
                  <span>Hanya Portal /PA</span>
                </label>
                <label class="user-perm-item">
                  <input type="checkbox" id="user-pa-all-depts">
                  <span>Akses Semua Departemen</span>
                </label>
              </div>
              <div id="user-pa-depts-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(165px,1fr));gap:6px;max-height:165px;overflow-y:auto;padding-top:4px"></div>
            </div>
          </div>
        </div>
        <div id="user-modal-error" class="form-error" role="alert"></div>
        <div class="employee-modal-actions">
          <button type="button" class="btn btn-secondary" id="user-modal-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary" id="user-modal-save">Save User</button>
        </div>
      </form>
    </section>`;
    document.body.append(modal);
    const close = () => modal.classList.add('hidden');
    $('#user-modal-close', modal).addEventListener('click', close);
    $('#user-modal-cancel', modal).addEventListener('click', close);
    bindSafeModalClose(modal, close, { closeOnBackdrop: false });
  }

  const form = $('#user-modal-form', modal);
  const errorBox = $('#user-modal-error', modal);
  const eyeBtn = $('#user-pin-eye', modal);
  const empSelectWrap = $('#user-emp-select-wrap', modal);
  const empSelect = form.elements.employee_id;
  const permGroupsEl = $('#user-perm-groups', modal);
  const permToolsEl = $('#user-perm-tools', modal);
  const permRootNote = $('#user-perm-root-note', modal);
  const permCountEl = $('#user-perm-selected-count', modal);
  form.reset();
  errorBox.textContent = '';

  const permCheckboxes = [...modal.querySelectorAll('input[name="menu_perm"]')];
  const updatePermCount = () => {
    const count = permCheckboxes.filter(cb => cb.checked).length;
    if (permCountEl) permCountEl.textContent = String(count);
  };
  const applyAllowedViews = viewsList => {
    const allowedSet = new Set(Array.isArray(viewsList) ? viewsList : []);
    permCheckboxes.forEach(cb => {
      cb.checked = allowedSet.has(cb.value);
    });
    updatePermCount();
  };

  const editingRoot = Boolean(existing && isRootAdminAccount(existing));
  if (editingRoot) {
    permToolsEl?.classList.add('hidden');
    permGroupsEl?.classList.add('hidden');
    permRootNote?.classList.remove('hidden');
    applyAllowedViews(ALL_CONFIGURABLE_MENU_VIEWS);
  } else {
    permToolsEl?.classList.remove('hidden');
    permGroupsEl?.classList.remove('hidden');
    permRootNote?.classList.add('hidden');
    const savedViews = existing ? getStoredViewsForUser(existing, menuPermissionsMap) : null;
    applyAllowedViews(Array.isArray(savedViews) && savedViews.length ? savedViews : STANDARD_DEFAULT_MENU_VIEWS);
  }

  const paScopeSection = $('#user-pa-scope-section', modal);
  const paEnabledCb = $('#user-pa-enabled', modal);
  const paOnlyCb = $('#user-pa-only', modal);
  const paAllDeptsCb = $('#user-pa-all-depts', modal);
  const paDeptsGrid = $('#user-pa-depts-grid', modal);

  const deptSet = new Set(DEFAULT_CANONICAL_SLOCS.map(d => String(d).trim().toUpperCase()));
  for (const emp of (employees || [])) {
    const d = String(emp?.department || '').trim().replace(/\s+/g, ' ').toUpperCase();
    if (d && d !== '-' && d !== '—') deptSet.add(d);
  }
  const existingPaScope = existing ? getStoredPaScopeForUser(existing, paScopesMap) : null;
  for (const d of (existingPaScope?.departments || [])) {
    const clean = String(d || '').trim().replace(/\s+/g, ' ').toUpperCase();
    if (clean && clean !== '*') deptSet.add(clean);
  }
  const allDeptChoices = [...deptSet].sort((a, b) => a.localeCompare(b, 'id'));
  if (paDeptsGrid) {
    paDeptsGrid.innerHTML = allDeptChoices.map(dept => `
      <label class="user-perm-item">
        <input type="checkbox" name="pa_dept" value="${esc(dept)}">
        <span>${esc(dept)}</span>
      </label>
    `).join('');
  }
  const paDeptCheckboxes = [...modal.querySelectorAll('input[name="pa_dept"]')];

  const paPortalMenuCb = permCheckboxes.find(cb => cb.value === 'paPortal');
  const syncPaUiState = () => {
    const isPaOn = Boolean(paEnabledCb?.checked);
    const isAllDepts = Boolean(paAllDeptsCb?.checked);
    if (paOnlyCb) {
      paOnlyCb.disabled = !isPaOn;
      if (!isPaOn) paOnlyCb.checked = false;
    }
    if (paAllDeptsCb) paAllDeptsCb.disabled = !isPaOn;
    paDeptCheckboxes.forEach(cb => {
      cb.disabled = !isPaOn || isAllDepts;
    });
    if (paPortalMenuCb && !editingRoot) {
      paPortalMenuCb.checked = isPaOn;
      updatePermCount();
    }
  };

  if (editingRoot) {
    paScopeSection?.classList.add('hidden');
  } else {
    paScopeSection?.classList.remove('hidden');
    const savedViewsList = existing ? getStoredViewsForUser(existing, menuPermissionsMap) : null;
    const effectiveViews = Array.isArray(savedViewsList) && savedViewsList.length
      ? savedViewsList
      : STANDARD_DEFAULT_MENU_VIEWS;
    const paEnabledInit = existingPaScope
      ? existingPaScope.enabled !== false
      : effectiveViews.includes('paPortal');
    if (paEnabledCb) paEnabledCb.checked = paEnabledInit;
    if (paOnlyCb) paOnlyCb.checked = Boolean(existingPaScope?.paOnly);
    if (paAllDeptsCb) paAllDeptsCb.checked = Boolean(existingPaScope?.allDepartments);
    const selectedDeptSet = new Set(existingPaScope?.departments || []);
    paDeptCheckboxes.forEach(cb => {
      cb.checked = selectedDeptSet.has(cb.value);
    });
    syncPaUiState();
  }

  permCheckboxes.forEach(cb => {
    cb.onchange = () => {
      if (cb.value === 'paPortal' && paEnabledCb && !editingRoot) {
        paEnabledCb.checked = cb.checked;
        syncPaUiState();
      } else {
        updatePermCount();
      }
    };
  });
  $('#user-perm-all', modal).onclick = () => {
    applyAllowedViews(ALL_CONFIGURABLE_MENU_VIEWS);
    if (paEnabledCb && !editingRoot) { paEnabledCb.checked = true; syncPaUiState(); }
  };
  $('#user-perm-standard', modal).onclick = () => {
    applyAllowedViews(STANDARD_DEFAULT_MENU_VIEWS);
    if (paEnabledCb && !editingRoot) { paEnabledCb.checked = STANDARD_DEFAULT_MENU_VIEWS.includes('paPortal'); syncPaUiState(); }
  };
  $('#user-perm-clear', modal).onclick = () => {
    applyAllowedViews(['dashboard']);
    if (paEnabledCb && !editingRoot) { paEnabledCb.checked = false; syncPaUiState(); }
  };
  modal.querySelectorAll('[data-perm-group-toggle]').forEach(btn => {
    btn.onclick = () => {
      const grp = btn.closest('[data-perm-group]');
      const cbs = [...(grp?.querySelectorAll('input[name="menu_perm"]') || [])];
      const allChecked = cbs.length > 0 && cbs.every(c => c.checked);
      cbs.forEach(c => { c.checked = !allChecked; });
      if (paPortalMenuCb && paEnabledCb && !editingRoot) {
        paEnabledCb.checked = paPortalMenuCb.checked;
        syncPaUiState();
      } else {
        updatePermCount();
      }
    };
  });

  paEnabledCb?.addEventListener('change', syncPaUiState);
  paAllDeptsCb?.addEventListener('change', syncPaUiState);
  paOnlyCb?.addEventListener('change', () => {
    if (paOnlyCb.checked && paEnabledCb && !editingRoot) {
      paEnabledCb.checked = true;
      applyAllowedViews(['paPortal']);
      syncPaUiState();
    }
  });
  $('#user-pa-select-all', modal).onclick = () => {
    if (paEnabledCb) paEnabledCb.checked = true;
    if (paAllDeptsCb) paAllDeptsCb.checked = false;
    paDeptCheckboxes.forEach(cb => { cb.checked = true; });
    syncPaUiState();
  };
  $('#user-pa-clear-depts', modal).onclick = () => {
    if (paAllDeptsCb) paAllDeptsCb.checked = false;
    paDeptCheckboxes.forEach(cb => { cb.checked = false; });
    syncPaUiState();
  };

  const eligibleEmployees = [...(employees || [])]
    .filter(emp => String(emp.employee_no || '').trim().length >= 3)
    .sort((a, b) => String(a.full_name || a.employee_no || '').localeCompare(String(b.full_name || b.employee_no || ''), 'en'));

  if (!existing) {
    empSelectWrap.classList.remove('hidden');
    empSelect.required = true;
    empSelect.innerHTML = `<option value="">${eligibleEmployees.length ? 'Select employee from Employee Directory…' : 'Employee Directory is empty…'}</option>` +
      eligibleEmployees.map(emp => `<option value="${esc(emp.id)}" data-nik="${esc(emp.employee_no || '')}" data-name="${esc(emp.full_name || '')}">${esc(buildEmployeeUserOptionLabel(emp))}</option>`).join('');
    empSelect.value = '';
    enhanceSearchableSelect(empSelect, { placeholder: 'Ketik nama atau NIK karyawan…' });
    form.elements.nik.readOnly = true;
    form.elements.full_name.readOnly = true;
    if (!eligibleEmployees.length) {
      errorBox.textContent = 'Employee Directory is empty. Add employees in Employee Directory first.';
    }
    empSelect.onchange = () => {
      const opt = empSelect.selectedOptions[0];
      form.elements.nik.value = opt?.dataset.nik || '';
      form.elements.full_name.value = opt?.dataset.name || '';
      errorBox.textContent = '';
    };
  } else {
    empSelectWrap.classList.add('hidden');
    empSelect.required = false;
    empSelect.innerHTML = '';
    empSelect.onchange = null;
    form.elements.nik.value = existing.employee_nik || '';
    form.elements.nik.readOnly = true;
    form.elements.full_name.value = existing.display_name || '';
    form.elements.full_name.readOnly = true;
  }

  $('#user-modal-title', modal).textContent = existing ? `Edit User · ${existing.employee_nik}` : 'Add User (Employee Directory)';
  form.elements.role.value = 'Superadmin';
  form.elements.pin.type = 'password';
  form.elements.pin.required = !existing;
  form.elements.pin.placeholder = existing ? 'Leave blank to keep current PIN' : 'Enter 4–12 numeric digits';

  eyeBtn.onclick = () => {
    if (form.elements.pin.type === 'text') {
      form.elements.pin.type = 'password';
      return;
    }
    openPinRevealPrompt({
      label: form.elements.nik.value || 'User',
      onUnlocked: () => {
        form.elements.pin.type = 'text';
      }
    });
  };

  form.onsubmit = async event => {
    event.preventDefault();
    const saveBtn = $('#user-modal-save', modal);
    errorBox.textContent = '';
    if (!existing && !empSelect.value) {
      errorBox.textContent = 'Please select an employee from Employee Directory first.';
      empSelect.focus();
      return;
    }
    const nik = form.elements.nik.value.trim();
    const fullName = form.elements.full_name.value.trim();
    const pin = form.elements.pin.value.trim();
    if (nik.length < 3) { errorBox.textContent = 'Employee NIK must be at least 3 characters.'; return; }
    if (fullName.length < 2) { errorBox.textContent = 'Employee Name is required.'; return; }
    if ((!existing || pin) && !/^\d{4,12}$/.test(pin)) {
      errorBox.textContent = 'PIN must be 4–12 numeric digits.';
      return;
    }
    const paEnabled = editingRoot ? true : Boolean(paEnabledCb?.checked);
    const paOnly = !editingRoot && paEnabled && Boolean(paOnlyCb?.checked);
    const paAllDepts = editingRoot ? true : Boolean(paAllDeptsCb?.checked);
    const paDepartments = editingRoot
      ? []
      : paDeptCheckboxes.filter(cb => cb.checked).map(cb => cb.value);

    const preservedEmployeeNiks = editingRoot ? [] : (Array.isArray(existingPaScope?.employeeNiks) ? existingPaScope.employeeNiks : []);

    if (!editingRoot && paEnabled && !paAllDepts && !paDepartments.length && !preservedEmployeeNiks.length) {
      errorBox.textContent = 'Pilih minimal 1 departemen kelolaan atau karyawan khusus untuk Portal /PA.';
      return;
    }

    let allowedViews = editingRoot
      ? [...ALL_CONFIGURABLE_MENU_VIEWS]
      : permCheckboxes.filter(cb => cb.checked).map(cb => cb.value);
    if (!editingRoot && paEnabled && !allowedViews.includes('paPortal')) {
      allowedViews = [...allowedViews, 'paPortal'];
    }
    if (!editingRoot && !paEnabled) {
      allowedViews = allowedViews.filter(v => v !== 'paPortal');
    }
    if (!editingRoot && !allowedViews.length) {
      errorBox.textContent = 'Pilih minimal 1 menu yang dapat diakses oleh user.';
      return;
    }
    const paScope = editingRoot
      ? { enabled: true, allDepartments: true, paOnly: false, departments: [], employeeNiks: [] }
      : {
          enabled: paEnabled,
          allDepartments: paAllDepts,
          paOnly,
          departments: paAllDepts ? [] : paDepartments,
          employeeNiks: paAllDepts ? [] : preservedEmployeeNiks
        };

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';
    try {
      await onSave({ nik, full_name: fullName, role: 'Superadmin', pin, allowed_views: allowedViews, pa_scope: paScope });
      modal.classList.add('hidden');
    } catch (err) {
      errorBox.textContent = err.message || 'Failed to save user.';
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save User';
    }
  };

  modal.classList.remove('hidden');
  (existing ? form.elements.pin : empSelect).focus();
}

export function openPwaInstallGuideModal({ isIOS = false } = {}) {
  let modal = $('#pwa-guide-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'pwa-guide-modal';
    modal.className = 'modal-backdrop hidden';
    modal.innerHTML = `<section class="employee-modal-card" style="width:min(440px,95vw)" role="dialog" aria-modal="true" aria-labelledby="pwa-guide-title">
      <div class="employee-modal-head">
        <div><small>INSTALL APLIKASI</small><h2 id="pwa-guide-title">Pasang HR&amp;GA Workspace</h2></div>
        <button type="button" class="modal-close" id="pwa-guide-close" aria-label="Close">×</button>
      </div>
      <div id="pwa-guide-body" style="font-size:13.5px;line-height:1.6;color:var(--ink-2)"></div>
      <div class="employee-modal-actions">
        <button type="button" class="btn btn-primary" id="pwa-guide-ok">Tutup</button>
      </div>
    </section>`;
    document.body.append(modal);
    const close = () => modal.classList.add('hidden');
    $('#pwa-guide-close', modal).addEventListener('click', close);
    $('#pwa-guide-ok', modal).addEventListener('click', close);
    bindSafeModalClose(modal, close, { closeOnBackdrop: true });
  }
  const bodyEl = $('#pwa-guide-body', modal);
  if (isIOS) {
    bodyEl.innerHTML = `
      <p style="margin:0 0 10px">Untuk menginstall aplikasi di iPhone / iPad:</p>
      <ol style="margin:0;padding-left:18px">
        <li>Ketuk ikon <b>Share</b> di bilah bawah/atas Safari.</li>
        <li>Pilih <b>Add to Home Screen</b> (Tambah ke Layar Utama).</li>
      </ol>`;
  } else {
    bodyEl.innerHTML = `
      <p style="margin:0 0 10px">Untuk menginstall aplikasi ke Desktop atau HP:</p>
      <ol style="margin:0;padding-left:18px">
        <li><b>Desktop (Chrome / Edge):</b> Klik ikon <b>Install</b> di sisi kanan address bar atau menu browser &rarr; <b>Install HR&amp;GA Workspace</b>.</li>
        <li><b>Android (Chrome):</b> Buka menu <b>⋮</b> &rarr; <b>Tambahkan ke layar utama / Install app</b>.</li>
      </ol>`;
  }
  modal.classList.remove('hidden');
  $('#pwa-guide-ok', modal)?.focus();
}

export function openPinRevealPrompt({ label = '', onUnlocked }) {
  let modal = $('#pin-reveal-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'pin-reveal-modal';
    modal.className = 'modal-backdrop hidden';
    modal.innerHTML = `<section class="employee-modal-card" style="width:min(420px,100%)" role="dialog" aria-modal="true" aria-labelledby="pin-reveal-title">
      <div class="employee-modal-head">
        <div><small>PIN SECURITY VERIFICATION</small><h2 id="pin-reveal-title">Unlock User PIN</h2></div>
        <button type="button" class="modal-close" id="pin-reveal-close" aria-label="Close">×</button>
      </div>
      <form id="pin-reveal-form">
        <p class="subtle" id="pin-reveal-desc" style="margin:0 0 12px"></p>
        <label class="field-label" for="pin-reveal-password" style="margin-top:0">Authorization Password</label>
        <input id="pin-reveal-password" class="input" type="password" required placeholder="Enter unlock password">
        <div id="pin-reveal-error" class="form-error" role="alert"></div>
        <div class="employee-modal-actions">
          <button type="button" class="btn btn-secondary" id="pin-reveal-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary" id="pin-reveal-submit">Unlock PIN</button>
        </div>
      </form>
    </section>`;
    document.body.append(modal);
    const close = () => modal.classList.add('hidden');
    $('#pin-reveal-close', modal).addEventListener('click', close);
    $('#pin-reveal-cancel', modal).addEventListener('click', close);
    bindSafeModalClose(modal, close, { closeOnBackdrop: false });
  }

  const form = $('#pin-reveal-form', modal);
  const pwdInput = $('#pin-reveal-password', modal);
  const errorBox = $('#pin-reveal-error', modal);
  $('#pin-reveal-desc', modal).textContent = `Enter password to reveal PIN ${label ? `(${label})` : ''}.`;
  pwdInput.value = '';
  errorBox.textContent = '';

  form.onsubmit = async event => {
    event.preventDefault();
    const pwd = pwdInput.value;
    if (!verifyPinRevealPassword(pwd)) {
      errorBox.textContent = 'Incorrect unlock password.';
      pwdInput.focus();
      return;
    }
    const btn = $('#pin-reveal-submit', modal);
    btn.disabled = true;
    btn.textContent = 'Unlocking…';
    try {
      await onUnlocked(pwd);
      modal.classList.add('hidden');
    } catch (err) {
      errorBox.textContent = err.message || 'Unable to reveal PIN.';
    } finally {
      btn.disabled = false;
      btn.textContent = 'Unlock PIN';
    }
  };

  modal.classList.remove('hidden');
  pwdInput.focus();
}

export function openDangerPasswordModal({
  kicker = 'ZONA BERBAHAYA · VERIFIKASI PASSWORD',
  title = 'Konfirmasi Hapus Data',
  message = '',
  confirmLabel = 'Hapus Permanen',
  cancelLabel = 'Batal',
  onConfirm
} = {}) {
  let modal = $('#danger-password-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'danger-password-modal';
    modal.className = 'modal-backdrop hidden';
    modal.style.zIndex = '1460';
    modal.innerHTML = `<section class="employee-modal-card ops-danger-modal-card" style="width:min(460px,100%)" role="dialog" aria-modal="true" aria-labelledby="danger-auth-title">
      <div class="employee-modal-head">
        <div><small id="danger-auth-kicker" class="text-danger"></small><h2 id="danger-auth-title"></h2></div>
        <button type="button" class="modal-close" id="danger-auth-close" aria-label="Close">×</button>
      </div>
      <form id="danger-auth-form">
        <p class="subtle" id="danger-auth-desc" style="margin:0 0 12px;line-height:1.5"></p>
        <label class="field-label" for="danger-auth-password" style="margin-top:0">Password Otorisasi</label>
        <input id="danger-auth-password" class="input" type="password" required autocomplete="off" placeholder="Masukkan password konfirmasi">
        <div id="danger-auth-error" class="form-error" role="alert"></div>
        <div class="employee-modal-actions">
          <button type="button" class="btn btn-secondary" id="danger-auth-cancel"></button>
          <button type="submit" class="btn btn-danger" id="danger-auth-submit"></button>
        </div>
      </form>
    </section>`;
    document.body.append(modal);
    const close = () => modal.classList.add('hidden');
    $('#danger-auth-close', modal).addEventListener('click', close);
    $('#danger-auth-cancel', modal).addEventListener('click', close);
    bindSafeModalClose(modal, close, { closeOnBackdrop: false });
  }

  const form = $('#danger-auth-form', modal);
  const pwdInput = $('#danger-auth-password', modal);
  const errorBox = $('#danger-auth-error', modal);
  const cancelBtn = $('#danger-auth-cancel', modal);
  const submitBtn = $('#danger-auth-submit', modal);

  $('#danger-auth-kicker', modal).textContent = kicker;
  $('#danger-auth-title', modal).textContent = title;
  $('#danger-auth-desc', modal).textContent = message;
  cancelBtn.textContent = cancelLabel;
  submitBtn.textContent = confirmLabel;
  submitBtn.disabled = false;
  pwdInput.value = '';
  errorBox.textContent = '';

  form.onsubmit = async event => {
    event.preventDefault();
    const pwd = pwdInput.value;
    if (!verifyPinRevealPassword(pwd)) {
      errorBox.textContent = 'Password otorisasi salah.';
      pwdInput.focus();
      pwdInput.select?.();
      return;
    }
    submitBtn.disabled = true;
    submitBtn.textContent = 'Menghapus…';
    errorBox.textContent = '';
    try {
      await onConfirm?.(pwd);
      modal.classList.add('hidden');
    } catch (err) {
      errorBox.textContent = err?.message || 'Gagal menjalankan aksi.';
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = confirmLabel;
    }
  };

  modal.classList.remove('hidden');
  pwdInput.focus();
}

export function openConfirmDialog({
  title = 'Confirm Action',
  message = 'Proceed with this action?',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false
} = {}) {
  return new Promise(resolve => {
    let modal = $('#workspace-confirm-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'workspace-confirm-modal';
      modal.className = 'modal-backdrop hidden';
      modal.style.zIndex = '1450';
      modal.innerHTML = `<section class="employee-modal-card" style="width:min(440px,100%)" role="dialog" aria-modal="true" aria-labelledby="ws-confirm-title">
        <div class="employee-modal-head">
          <div><small>CONFIRMATION</small><h2 id="ws-confirm-title"></h2></div>
          <button type="button" class="modal-close" id="ws-confirm-close" aria-label="Close">×</button>
        </div>
        <p id="ws-confirm-message" style="margin:4px 0 18px;font-size:13.5px;color:var(--ink-2);line-height:1.5"></p>
        <div class="employee-modal-actions">
          <button type="button" class="btn btn-secondary" id="ws-confirm-cancel"></button>
          <button type="button" class="btn btn-primary" id="ws-confirm-ok"></button>
        </div>
      </section>`;
      document.body.append(modal);
    }
    const titleEl = $('#ws-confirm-title', modal);
    const msgEl = $('#ws-confirm-message', modal);
    const okBtn = $('#ws-confirm-ok', modal);
    const cancelBtn = $('#ws-confirm-cancel', modal);
    const closeBtn = $('#ws-confirm-close', modal);

    titleEl.textContent = title;
    msgEl.textContent = message;
    cancelBtn.textContent = cancelLabel;
    okBtn.textContent = confirmLabel;
    okBtn.className = `btn ${danger ? 'btn-danger' : 'btn-primary'}`;

    const finish = result => {
      modal.classList.add('hidden');
      resolve(result);
    };
    okBtn.onclick = () => finish(true);
    cancelBtn.onclick = () => finish(false);
    closeBtn.onclick = () => finish(false);

    modal.classList.remove('hidden');
    cancelBtn.focus();
  });
}

export function openHrmsSyncModal({
  employees = [],
  applicants = [],
  currentProfile = null,
  savedConfig = null,
  onSaveConfig = null,
  onOpenSettings = null,
  onReplaceAll = null,
  onApplyLocal = null,
  onCompleted = null
} = {}) {
  let modal = $('#hrms-sync-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'hrms-sync-modal';
    modal.className = 'modal-backdrop hidden';
    modal.innerHTML = `<section class="employee-modal-card hrms-sync-modal-card" role="dialog" aria-modal="true" aria-labelledby="hrms-sync-title">
      <div class="employee-modal-head">
        <div><h2 id="hrms-sync-title">Tarik Employee Directory dari HRMS</h2></div>
        <button type="button" class="modal-close" id="hrms-sync-close" aria-label="Close">&times;</button>
      </div>
      <div id="hrms-conn-saved-bar" class="hrms-conn-saved-bar hidden">
        <div class="hrms-conn-saved-info">
          <span class="status-pill green">HRMS Terhubung</span>
          <span id="hrms-saved-account-label" style="font-size:12.5px;font-weight:600;color:var(--ink)"></span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px">
          <button type="button" class="btn btn-primary btn-xs" id="hrms-saved-repull">Tarik &amp; Sinkronkan Ulang</button>
          <button type="button" class="btn btn-secondary btn-xs" id="hrms-saved-edit">Edit Koneksi</button>
          <button type="button" class="btn btn-secondary btn-xs" id="hrms-saved-settings">Settings HRMS</button>
        </div>
      </div>
      <form id="hrms-conn-form" class="hrms-conn-grid" autocomplete="off">
        <div class="hrms-conn-field">
          <label for="hrms-url">Web App URL HRMS (/exec)</label>
          <input id="hrms-url" class="input" type="url" required placeholder="https://script.google.com/macros/s/.../exec">
        </div>
        <div class="hrms-conn-field">
          <label for="hrms-email">Email Admin / HR HRMS</label>
          <input id="hrms-email" class="input" type="email" required placeholder="Email akun HRMS">
        </div>
        <div class="hrms-conn-field">
          <label for="hrms-password">Password HRMS</label>
          <div class="pin-input-wrap">
            <input id="hrms-password" class="input" type="password" required placeholder="Password HRMS">
            <button type="button" id="hrms-password-eye" class="pin-toggle-btn" aria-label="Tampilkan password HRMS" aria-pressed="false" title="Reveal Password">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
            </button>
          </div>
        </div>
        <button type="submit" class="btn btn-primary" id="hrms-pull-btn">Tarik &amp; Ganti Directory</button>
        <label class="hrms-save-creds-toggle" style="grid-column:1 / -1">
          <input type="checkbox" id="hrms-save-creds-cb">
          <span>Simpan alamat &amp; akun HRMS di Settings untuk sinkronisasi berikutnya</span>
        </label>
      </form>
      <div id="hrms-sync-progress" class="hrms-progress-wrap hidden" role="status" aria-live="polite">
        <div class="hrms-progress-head">
          <span id="hrms-progress-label" class="hrms-progress-label">Menghubungi HRMS…</span>
          <span id="hrms-progress-pct" class="hrms-progress-pct">0%</span>
        </div>
        <div class="hrms-progress-track">
          <div id="hrms-progress-fill" class="hrms-progress-fill"></div>
        </div>
      </div>
      <div id="hrms-sync-error" class="form-error" style="margin-top:8px"></div>
      <div id="hrms-sync-status" class="upload-preview-box hidden" style="margin-top:8px"></div>
      <div id="hrms-sync-toolbar" class="hrms-sync-toolbar hidden">
        <div class="hrms-filter-tabs" id="hrms-filter-tabs" role="tablist"></div>
        <div class="hrms-sync-actions-bar">
          <input id="hrms-sync-search" class="input" type="search" placeholder="Cari nama / NIK / departemen…" style="width:240px;height:32px">
        </div>
      </div>
      <div id="hrms-sync-results" class="hrms-sync-body"></div>
      <div id="hrms-sync-footer" class="hrms-sync-footer hidden">
        <div id="hrms-sync-summary-line" class="hrms-sync-summary-line"></div>
        <div class="employee-modal-actions" style="margin:0">
          <button type="button" class="btn btn-primary" id="hrms-cancel-btn">Tutup</button>
        </div>
      </div>
    </section>`;
    document.body.append(modal);
  }

  const URL_STORE_KEY = 'hrga_hrms_webapp_url_v1';
  const EMAIL_STORE_KEY = 'hrga_hrms_email_v1';
  const closeModal = () => modal.classList.add('hidden');
  $('#hrms-sync-close', modal).onclick = closeModal;
  $('#hrms-cancel-btn', modal).onclick = closeModal;
  bindSafeModalClose(modal, closeModal);

  const savedBar = $('#hrms-conn-saved-bar', modal);
  const savedLabel = $('#hrms-saved-account-label', modal);
  const savedRepullBtn = $('#hrms-saved-repull', modal);
  const savedEditBtn = $('#hrms-saved-edit', modal);
  const savedSettingsBtn = $('#hrms-saved-settings', modal);
  const connFormEl = $('#hrms-conn-form', modal);
  const urlInput = $('#hrms-url', modal);
  const emailInput = $('#hrms-email', modal);
  const passInput = $('#hrms-password', modal);
  const passEyeBtn = $('#hrms-password-eye', modal);
  const saveCredsCb = $('#hrms-save-creds-cb', modal);
  const pullBtn = $('#hrms-pull-btn', modal);
  const progressBox = $('#hrms-sync-progress', modal);
  const progressLabel = $('#hrms-progress-label', modal);
  const progressPct = $('#hrms-progress-pct', modal);
  const progressFill = $('#hrms-progress-fill', modal);
  const errBox = $('#hrms-sync-error', modal);
  const statusBox = $('#hrms-sync-status', modal);
  const toolbar = $('#hrms-sync-toolbar', modal);
  const tabsHost = $('#hrms-filter-tabs', modal);
  const searchInput = $('#hrms-sync-search', modal);
  const resultsHost = $('#hrms-sync-results', modal);
  const footer = $('#hrms-sync-footer', modal);
  const summaryLine = $('#hrms-sync-summary-line', modal);

  const normSaved = savedConfig && typeof savedConfig === 'object'
    ? normalizeHrmsConnectorConfig(savedConfig)
    : null;
  const hasSavedCreds = Boolean(normSaved && hasCompleteHrmsConnectorConfig(normSaved));

  if (hasSavedCreds) {
    urlInput.value = normSaved.webAppUrl;
    emailInput.value = normSaved.email;
    passInput.value = normSaved.password;
  } else {
    try {
      urlInput.value = normSaved?.webAppUrl || localStorage.getItem(URL_STORE_KEY) || HRMS_DEFAULT_WEB_APP_URL;
      emailInput.value = normSaved?.email || sessionStorage.getItem(EMAIL_STORE_KEY) || '';
    } catch {
      urlInput.value = normSaved?.webAppUrl || HRMS_DEFAULT_WEB_APP_URL;
      emailInput.value = normSaved?.email || '';
    }
    passInput.value = normSaved?.password || '';
  }
  passInput.type = 'password';
  passEyeBtn?.setAttribute('aria-pressed', 'false');
  if (saveCredsCb) saveCredsCb.checked = hasSavedCreds;

  if (hasSavedCreds) {
    savedLabel.textContent = normSaved.email;
    savedBar?.classList.remove('hidden');
    connFormEl?.classList.add('hidden');
  } else {
    savedBar?.classList.add('hidden');
    connFormEl?.classList.remove('hidden');
  }
  if (savedSettingsBtn) {
    savedSettingsBtn.classList.toggle('hidden', typeof onOpenSettings !== 'function');
  }

  errBox.textContent = '';
  progressBox?.classList.add('hidden');
  statusBox.classList.add('hidden');
  toolbar.classList.add('hidden');
  footer.classList.add('hidden');
  resultsHost.innerHTML = '';

  let currentEmployees = Array.isArray(employees) ? [...employees] : [];
  let comparison = null;
  let lastCounts = null;
  let activeFilter = 'actionable';
  let searchQuery = '';
  let isPulling = false;

  if (passEyeBtn) {
    passEyeBtn.onclick = () => {
      if (passInput.type === 'text') {
        passInput.type = 'password';
        passEyeBtn.setAttribute('aria-pressed', 'false');
        return;
      }
      openPinRevealPrompt({
        label: 'HRMS Password',
        onUnlocked: () => {
          passInput.type = 'text';
          passEyeBtn.setAttribute('aria-pressed', 'true');
        }
      });
    };
  }

  if (savedEditBtn) {
    savedEditBtn.onclick = () => {
      connFormEl?.classList.remove('hidden');
      savedBar?.classList.add('hidden');
      emailInput.focus();
    };
  }
  if (savedSettingsBtn) {
    savedSettingsBtn.onclick = () => {
      closeModal();
      if (typeof onOpenSettings === 'function') onOpenSettings();
    };
  }

  const getFilteredItems = () => {
    if (!comparison) return [];
    let list = comparison.items;
    if (activeFilter === 'actionable') {
      list = list.filter(it => it.kind !== 'identical');
    } else if (activeFilter !== 'all') {
      list = list.filter(it => it.kind === activeFilter);
    }
    if (searchQuery) {
      list = list.filter(it => {
        const hay = `${it.full_name} ${it.employee_no} ${it.workspaceEmployee?.department || ''} ${it.hrmsEmployee?.department || ''} ${it.workspaceEmployee?.company_entity || ''} ${it.hrmsEmployee?.company_entity || ''}`.toLowerCase();
        return hay.includes(searchQuery);
      });
    }
    return list;
  };

  const renderFilterTabs = () => {
    if (!comparison) return;
    const s = comparison.summary;
    const changedCount = s.diffCount + s.workspaceOnlyCount + s.hrmsOnlyCount;
    const tabs = [
      { id: 'actionable', label: `Semua Perubahan (${changedCount})` },
      { id: 'diff', label: `Diperbarui (${s.diffCount})` },
      { id: 'hrms_only', label: `Ditambahkan (${s.hrmsOnlyCount})` },
      { id: 'workspace_only', label: `Dihapus (${s.workspaceOnlyCount})` },
      { id: 'identical', label: `Identik (${s.identicalCount})` }
    ];
    tabsHost.innerHTML = tabs
      .map(t => `<button type="button" class="hrms-filter-tab ${activeFilter === t.id ? 'active' : ''}" data-hrms-filter="${t.id}">${esc(t.label)}</button>`)
      .join('');
    tabsHost.querySelectorAll('[data-hrms-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        activeFilter = btn.dataset.hrmsFilter;
        renderFilterTabs();
        renderResults();
      });
    });
  };

  const refreshFooter = () => {
    if (!comparison || !lastCounts) return;
    summaryLine.textContent = `Total Aktif HRMS: ${lastCounts.totalHrms} · Diperbarui: ${lastCounts.diffUpdatedCount} · Ditambahkan: ${lastCounts.insertedCount} · Dihapus: ${lastCounts.deletedCount}`;
  };

  const renderResults = () => {
    const items = getFilteredItems();
    if (!items.length) {
      resultsHost.innerHTML = `<div class="upload-preview-box">Tidak ada data pada filter ini.</div>`;
      refreshFooter();
      return;
    }

    resultsHost.innerHTML = items.map(item => {
      if (item.kind === 'identical') {
        return `<div class="hrms-diff-card">
          <div class="hrms-diff-head">
            <div class="hrms-diff-ident">
              <b>${esc(item.full_name || '-')}</b>
              <span>NIK ${esc(item.employee_no || '-')} · ${esc(item.hrmsEmployee?.department || item.workspaceEmployee?.department || '-')}</span>
            </div>
            <span class="status-pill gray">Identik · 18 Kolom Cocok</span>
          </div>
        </div>`;
      }

      if (item.kind === 'workspace_only') {
        return `<div class="hrms-diff-card" data-item-id="${esc(item.id)}">
          <div class="hrms-diff-head">
            <div class="hrms-diff-ident">
              <b>${esc(item.full_name || '-')}</b>
              <span>NIK ${esc(item.employee_no || '-')} · ${esc(item.workspaceEmployee?.department || '-')} · ${esc(item.workspaceEmployee?.company_entity || '-')}</span>
            </div>
            <span class="status-pill red">Dihapus dari Directory (Tidak ada di HRMS)</span>
          </div>
        </div>`;
      }

      if (item.kind === 'hrms_only') {
        return `<div class="hrms-diff-card" data-item-id="${esc(item.id)}">
          <div class="hrms-diff-head">
            <div class="hrms-diff-ident">
              <b>${esc(item.full_name || '-')}</b>
              <span>NIK ${esc(item.employee_no || '-')} · ${esc(item.hrmsEmployee?.department || '-')} · ${esc(item.hrmsEmployee?.company_entity || '-')}</span>
            </div>
            <span class="status-pill green">Ditambahkan dari HRMS</span>
          </div>
        </div>`;
      }

      const rowsHtml = item.diffs.map(diff => `<tr>
        <td><b>${esc(diff.label)}</b></td>
        <td class="hrms-val-ws">${esc(diff.workspaceDisplay)}</td>
        <td class="hrms-val-hr">${esc(diff.hrmsDisplay)}</td>
      </tr>`).join('');

      return `<div class="hrms-diff-card" data-item-id="${esc(item.id)}">
        <div class="hrms-diff-head">
          <div class="hrms-diff-ident">
            <b>${esc(item.full_name || '-')}</b>
            <span>NIK ${esc(item.employee_no || '-')} · ${esc(item.hrmsEmployee?.department || item.workspaceEmployee?.department || '-')}</span>
          </div>
          <span class="status-pill amber">${item.diffs.length} Kolom Diperbarui</span>
        </div>
        <table class="hrms-diff-table">
          <thead><tr><th>KOLOM</th><th>SEBELUMNYA</th><th>HRMS (DITERAPKAN)</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>`;
    }).join('');

    refreshFooter();
  };

  searchInput.oninput = () => {
    searchQuery = searchInput.value.trim().toLowerCase();
    renderResults();
  };

  const callHrmsSyncEndpoint = (proxyPath, webAppUrl, payload) => callHrmsCloudRelayEndpoint({
    proxyPath,
    action: String(proxyPath || '').includes('/post') ? 'post' : 'pull',
    webAppUrl,
    payload,
    supabaseClient: supabase,
    supabaseUrl: SUPABASE_URL,
    supabaseAnonKey: SUPABASE_PUBLISHABLE_KEY,
    isSupabaseConfigured,
    baseHref: new URL('../../', import.meta.url).href
  });

  let progressTimer = null;
  let progressValue = 0;

  const setProgress = (pct, label) => {
    progressValue = Math.max(0, Math.min(100, Math.round(pct)));
    progressBox?.classList.remove('hidden');
    if (progressLabel && label) progressLabel.textContent = label;
    if (progressPct) progressPct.textContent = `${progressValue}%`;
    if (progressFill) progressFill.style.setProperty('--hrms-progress', `${progressValue}%`);
  };

  const startProgressTicker = (maxPct, stepPct = 2, intervalMs = 450, labelFn = null) => {
    if (progressTimer) clearInterval(progressTimer);
    progressTimer = setInterval(() => {
      if (progressValue < maxPct) {
        const next = Math.min(maxPct, progressValue + stepPct);
        setProgress(next, labelFn ? labelFn(next) : undefined);
      }
    }, intervalMs);
  };

  const stopProgressTicker = () => {
    if (progressTimer) {
      clearInterval(progressTimer);
      progressTimer = null;
    }
  };

  const setBusy = busy => {
    isPulling = busy;
    pullBtn.disabled = busy;
    pullBtn.textContent = busy ? 'Menarik & Mengganti Directory…' : 'Tarik & Ganti Directory';
    if (savedRepullBtn) {
      savedRepullBtn.disabled = busy;
      savedRepullBtn.textContent = busy ? 'Menyinkronkan…' : 'Tarik & Sinkronkan Ulang';
    }
    if (savedEditBtn) savedEditBtn.disabled = busy;
    if (savedSettingsBtn) savedSettingsBtn.disabled = busy;
    if (urlInput) urlInput.disabled = busy;
    if (emailInput) emailInput.disabled = busy;
    if (passInput) passInput.disabled = busy;
  };

  const executeHrmsPull = async (webAppUrl, email, password, { saveIfChecked = true } = {}) => {
    if (isPulling) return;
    errBox.textContent = '';
    statusBox.classList.add('hidden');
    if (!webAppUrl || !email || !password) {
      errBox.textContent = 'Lengkapi URL Web App, email, dan password HRMS.';
      return;
    }

    try {
      localStorage.setItem(URL_STORE_KEY, webAppUrl);
      sessionStorage.setItem(EMAIL_STORE_KEY, email);
    } catch {}

    setBusy(true);
    setProgress(10, 'Menghubungi & login ke HRMS…');
    startProgressTicker(48, 3, 450, pct => (
      pct >= 25 ? 'Menarik seluruh data karyawan dari HRMS…' : 'Menghubungi & login ke HRMS…'
    ));

    try {
      const json = await callHrmsSyncEndpoint('api/hrms/pull', webAppUrl, {
        action: 'hrms_sync_pull',
        email,
        password
      });
      stopProgressTicker();
      setProgress(56, 'Menyiapkan data & membandingkan Employee Directory…');

      if (saveIfChecked && saveCredsCb?.checked && typeof onSaveConfig === 'function') {
        await onSaveConfig({ webAppUrl, email, password, updatedAt: new Date().toISOString() }).catch(() => {});
        if (savedLabel) savedLabel.textContent = email;
      }
      const hrmsRows = Array.isArray(json.employees) ? json.employees : [];
      const plan = buildHrmsFullReplacePlan(hrmsRows, currentEmployees, applicants);
      if (!plan.canReplace || !plan.finalEmployees.length) {
        throw new Error('HRMS mengembalikan 0 karyawan valid. Penggantian 100% Employee Directory dibatalkan agar data tidak hilang.');
      }

      setProgress(68, `Mengganti 100% Employee Directory (${plan.counts.totalHrms} karyawan)…`);
      startProgressTicker(88, 2, 400);

      if (typeof onReplaceAll === 'function') {
        const replaced = await onReplaceAll(plan);
        currentEmployees = Array.isArray(replaced) ? replaced : plan.finalEmployees;
      } else if (typeof onApplyLocal === 'function') {
        await onApplyLocal(plan.toUpdate, plan.toInsert, plan.toDelete);
        currentEmployees = plan.finalEmployees;
      } else {
        currentEmployees = plan.finalEmployees;
      }
      stopProgressTicker();

      setProgress(93, 'Memuat ulang Employee Directory & menyinkronkan absensi…');
      comparison = plan.comparison;
      lastCounts = plan.counts;
      const summaryText = `Directory 100% diganti dengan HRMS (${plan.counts.totalHrms} karyawan). Diperbarui: ${plan.counts.diffUpdatedCount} · Ditambahkan: ${plan.counts.insertedCount} · Dihapus: ${plan.counts.deletedCount} · Identik: ${plan.counts.identicalCount}.`;
      statusBox.textContent = summaryText;
      statusBox.classList.remove('hidden');
      toolbar.classList.remove('hidden');
      footer.classList.remove('hidden');
      const s = comparison.summary;
      activeFilter = (s.diffCount + s.workspaceOnlyCount + s.hrmsOnlyCount) > 0 ? 'actionable' : 'identical';
      renderFilterTabs();
      renderResults();

      if (typeof onCompleted === 'function') {
        await onCompleted({
          localChanges: plan.counts.diffUpdatedCount + plan.counts.insertedCount + plan.counts.deletedCount,
          remoteProposals: 0,
          totalHrms: plan.counts.totalHrms,
          summaryText
        });
      }

      setProgress(100, 'Sinkronisasi 100% selesai!');
      setTimeout(() => {
        if (!isPulling) progressBox?.classList.add('hidden');
      }, 650);
    } catch (err) {
      stopProgressTicker();
      progressBox?.classList.add('hidden');
      errBox.textContent = formatAppError(err, 'Gagal menarik dan menyinkronkan data HRMS.');
      if (hasSavedCreds) {
        connFormEl?.classList.remove('hidden');
      }
    } finally {
      stopProgressTicker();
      setBusy(false);
    }
  };

  if (savedRepullBtn) {
    savedRepullBtn.onclick = () => {
      void executeHrmsPull(urlInput.value.trim(), emailInput.value.trim(), passInput.value, { saveIfChecked: false });
    };
  }

  connFormEl.onsubmit = async event => {
    event.preventDefault();
    await executeHrmsPull(urlInput.value.trim(), emailInput.value.trim(), passInput.value, { saveIfChecked: true });
  };

  modal.classList.remove('hidden');
  warmHrmsCloudRelay(SUPABASE_URL, { isSupabaseConfigured });
  if (hasSavedCreds) {
    void executeHrmsPull(normSaved.webAppUrl, normSaved.email, normSaved.password, { saveIfChecked: false });
  } else {
    emailInput.focus();
  }
}

export { maskPin };
