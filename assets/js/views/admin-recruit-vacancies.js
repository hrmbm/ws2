import { $, $$, esc, formatAppError } from '../common.js?v=20261124-hrga-workspace-22';
import {
  DISTRICTS_BY_CITY,
  APPLY_INFO_SOURCES,
  QUESTION_TYPES,
  normalizeVacancy,
  normalizeDistrictToken,
  calculateVacancyMaxScore,
  RECRUIT_VACANCY_IMPORT_HEADERS,
  RECRUIT_QUESTION_IMPORT_HEADERS,
  RECRUIT_CITY_REF_HEADERS,
  extractActivePositionNames,
  buildRecruitmentExportSheets,
  parseRecruitmentImportRows,
  buildShareUrl
} from '../vacancy-logic.js?v=20261124-hrga-workspace-22';
import {
  readSpreadsheetWorkbookSheets,
  downloadMultiSheetXlsx
} from './admin-system-import.js?v=20261124-hrga-workspace-22';

const RECRUIT_Q_TYPE_LABELS = {
  dropdown: 'Dropdown (Choices + Score)',
  radio: 'Radio Choice (Single + Score)',
  checkbox: 'Checkbox (Multi-Select + Score)',
  text: 'Short Text',
  textarea: 'Long Text (Paragraph)',
  number: 'Number'
};

function debounce(fn, delay = 180) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

async function copyToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  document.execCommand('copy');
  area.remove();
}

let recruitSearchQuery = '';
let recruitEditingVacancyId = null;
let recruitDraftVacancy = null;
let recruitPickerCityFilter = 'All';
let recruitPickerSearch = '';
let cachedCatalogDistrictTokens = null;

function formatShowWhenConditionText(q, allQuestions = []) {
  if (!q?.showWhen?.questionId) return 'Selalu tampil';
  const parentIdx = allQuestions.findIndex(item => item.id === q.showWhen.questionId);
  const parentTag = parentIdx >= 0 ? `Q${parentIdx + 1}` : q.showWhen.questionId;
  const opMap = { equals: '=', not_equals: '≠', includes: 'berisi' };
  const opSymbol = opMap[q.showWhen.operator] || '=';
  return `Jika ${parentTag} ${opSymbol} "${q.showWhen.value}"`;
}

function renderRecruitDistrictSummary(list = []) {
  if (!list.length) return '<span class="loc-empty">Belum ditentukan</span>';
  if (list.length <= 6) return `<div class="loc-district-list">${list.map(d => esc(d)).join(', ')}</div>`;
  const preview = list.slice(0, 6).map(d => esc(d)).join(', ');
  return `<div class="loc-district-list">${preview} <span class="recruit-more-badge">+${list.length - 6} kecamatan</span></div>`;
}

function renderVacancyMappingTable(v, effMin, effMode, maxScore) {
  const rows = [];
  rows.push(`
    <tr>
      <td class="map-col-code">LOC-1</td>
      <td class="map-col-text">Lokasi Utama <span class="map-sub-muted">(${v.primaryDistricts.length} kecamatan)</span></td>
      <td class="map-col-cond">Selalu dihitung</td>
      <td class="map-col-num num">+${esc(v.primaryLocationScore)}</td>
    </tr>
    <tr>
      <td class="map-col-code">LOC-2</td>
      <td class="map-col-text">${esc(v.otherLocationLabel)}</td>
      <td class="map-col-cond">Jika di luar lokasi utama</td>
      <td class="map-col-num num">+${esc(v.otherLocationScore)}</td>
    </tr>
  `);

  (v.questions || []).forEach((q, qIdx) => {
    const condText = formatShowWhenConditionText(q, v.questions);
    const hasCond = Boolean(q.showWhen?.questionId);
    const condBadge = hasCond
      ? `<span class="q-branch-pill">↳ ${esc(condText)}</span>`
      : '<span class="map-sub-muted">Selalu tampil</span>';
    const isChoice = ['dropdown', 'radio', 'checkbox'].includes(q.type);
    if (isChoice && (q.options || []).length) {
      (q.options || []).forEach((opt, optIdx) => {
        const optCode = String.fromCharCode(65 + (optIdx % 26));
        rows.push(`
          <tr class="${hasCond ? 'is-branched-row' : ''}">
            <td class="map-col-code">${optIdx === 0 ? `Q${qIdx + 1}` : ''}<span class="map-opt-code">${optCode}</span></td>
            <td class="map-col-text">${optIdx === 0 ? `<b>${esc(q.label)}</b><br>` : ''}<span class="map-opt-label">${esc(opt.label)}</span></td>
            <td class="map-col-cond">${optIdx === 0 ? condBadge : ''}</td>
            <td class="map-col-num num">${Number(opt.score) >= 0 ? '+' : ''}${esc(opt.score)}</td>
          </tr>
        `);
      });
    } else {
      rows.push(`
        <tr class="${hasCond ? 'is-branched-row' : ''}">
          <td class="map-col-code">Q${qIdx + 1}</td>
          <td class="map-col-text"><b>${esc(q.label)}</b> <span class="map-sub-muted">(${esc(q.type)})</span></td>
          <td class="map-col-cond">${condBadge}</td>
          <td class="map-col-num num">${Number(q.filledScore) ? `+${esc(q.filledScore)}` : '0'}</td>
        </tr>
      `);
    }
  });

  return `
    <table class="recruit-map-table">
      <thead>
        <tr>
          <th class="map-col-code">KODE</th>
          <th class="map-col-text">KRITERIA / JAWABAN (TEKS)</th>
          <th class="map-col-cond">KONDISI CABANG</th>
          <th class="map-col-num num">SKOR (PTS)</th>
        </tr>
      </thead>
      <tbody>${rows.join('')}</tbody>
      <tfoot>
        <tr>
          <td colspan="2" class="map-foot-label">Ambang Minimal &amp; Skor Maksimal</td>
          <td class="map-col-cond">Min: <b class="num">${esc(effMin)} ${esc(effMode)}</b></td>
          <td class="map-col-num num"><b>Max ${esc(maxScore)}</b></td>
        </tr>
      </tfoot>
    </table>
  `;
}

function getRecruitCatalogDistrictTokens() {
  if (cachedCatalogDistrictTokens) return cachedCatalogDistrictTokens;
  const tokens = [];
  for (const [city, districts] of Object.entries(DISTRICTS_BY_CITY)) {
    for (const d of districts) {
      tokens.push({ city, district: d, token: normalizeDistrictToken(city, d) });
    }
  }
  cachedCatalogDistrictTokens = tokens;
  return tokens;
}

function getFilteredDistrictTokens() {
  const search = recruitPickerSearch.trim().toLowerCase();
  return getRecruitCatalogDistrictTokens().filter(item => {
    if (recruitPickerCityFilter !== 'All' && item.city !== recruitPickerCityFilter) return false;
    if (search && !item.token.toLowerCase().includes(search)) return false;
    return true;
  });
}

function updateVacancyModalMaxScoreBadge(modal) {
  if (!modal || !recruitDraftVacancy) return;
  const badge = $('#v-modal-max-badge', modal);
  if (!badge) return;
  const primScore = Number($('#v-primary-score', modal)?.value ?? recruitDraftVacancy.primaryLocationScore ?? 0);
  const othScore = Number($('#v-other-score', modal)?.value ?? recruitDraftVacancy.otherLocationScore ?? 0);
  const tempVacancy = {
    ...recruitDraftVacancy,
    primaryLocationScore: Number.isFinite(primScore) ? primScore : 0,
    otherLocationScore: Number.isFinite(othScore) ? othScore : 0
  };
  badge.textContent = `Max: ${calculateVacancyMaxScore(tempVacancy)} pts`;
}

function renderRecruitSelectedDistrictTags(modal) {
  if (!modal || !recruitDraftVacancy) return;
  const tagsEl = $('#district-selected-tags', modal);
  const countEl = $('#district-selected-count', modal);
  if (countEl) countEl.textContent = `${recruitDraftVacancy.primaryDistricts.length} dipilih`;
  tagsEl.innerHTML = recruitDraftVacancy.primaryDistricts.map(token => `
    <span class="district-selected-tag">
      ${esc(token)}
      <button type="button" data-remove-district="${esc(token)}" aria-label="Remove ${esc(token)}">&times;</button>
    </span>
  `).join('');
}

function renderRecruitDistrictPicker(modal) {
  if (!modal || !recruitDraftVacancy) return;
  const listEl = $('#district-picker-list', modal);
  const selectedSet = new Set(recruitDraftVacancy.primaryDistricts);
  const items = getFilteredDistrictTokens();

  const selectCityBtn = $('#district-select-filtered', modal);
  if (selectCityBtn) {
    selectCityBtn.textContent = recruitPickerCityFilter === 'All'
      ? `+ Pilih Semua (${items.length})`
      : `+ Semua ${recruitPickerCityFilter} (${items.length})`;
  }

  listEl.innerHTML = items.length
    ? items.map(item => `
        <label class="district-chip">
          <input type="checkbox" value="${esc(item.token)}" ${selectedSet.has(item.token) ? 'checked' : ''}>
          <span>${esc(item.token)}</span>
        </label>
      `).join('')
    : '<div class="loc-empty" style="grid-column:1/-1;padding:8px">No matching districts found.</div>';

  renderRecruitSelectedDistrictTags(modal);
}

function syncRecruitQuestionsFromDom(modal) {
  if (!modal || !recruitDraftVacancy) return;
  const items = $$('.q-builder-item', modal);
  if (!items.length) return;

  recruitDraftVacancy.questions = items.map((itemEl, idx) => {
    const existing = recruitDraftVacancy.questions[idx] || {};
    const label = itemEl.querySelector('[data-q-prop="label"]')?.value ?? existing.label ?? '';
    const type = itemEl.querySelector('[data-q-prop="type"]')?.value ?? existing.type ?? 'text';
    const required = itemEl.querySelector('[data-q-prop="required"]')?.checked !== false;
    const placeholder = itemEl.querySelector('[data-q-prop="placeholder"]')?.value ?? '';
    const filledScore = Number(itemEl.querySelector('[data-q-prop="filledScore"]')?.value ?? 0);
    const hasOptions = ['dropdown', 'radio', 'checkbox'].includes(type);

    const swOp = itemEl.querySelector('[data-q-sw="operator"]')?.value || 'always';
    const swParent = itemEl.querySelector('[data-q-sw="parent"]')?.value || '';
    const swVal = itemEl.querySelector('[data-q-sw="value"]')?.value ?? '';
    const showWhen = swOp !== 'always' && swParent && swParent !== existing.id
      ? { questionId: swParent, operator: swOp, value: swVal }
      : null;

    const options = hasOptions
      ? $$('.q-option-row', itemEl).map(row => ({
          label: row.querySelector('[data-opt-label]')?.value || '',
          score: Number(row.querySelector('[data-opt-score]')?.value || 0)
        }))
      : [];

    return {
      id: existing.id || `q_${idx + 1}`,
      label,
      type,
      required,
      placeholder,
      filledScore: Number.isFinite(filledScore) ? filledScore : 0,
      options,
      showWhen
    };
  });
}

function renderRecruitQuestionBuilder(modal) {
  if (!modal || !recruitDraftVacancy) return;
  const bodyEl = $('.vacancy-modal-body', modal);
  const prevScrollTop = bodyEl ? bodyEl.scrollTop : 0;
  const host = $('#q-builder-list', modal);

  if (!recruitDraftVacancy.questions.length) {
    host.innerHTML = '<div class="loc-empty" style="padding:10px 0">No questions added. Click "+ Add Question" to add position-specific screening prompts.</div>';
    updateVacancyModalMaxScoreBadge(modal);
    return;
  }

  host.innerHTML = recruitDraftVacancy.questions.map((q, idx) => {
    const hasOptions = ['dropdown', 'radio', 'checkbox'].includes(q.type);
    const otherQuestions = recruitDraftVacancy.questions
      .map((cand, cIdx) => ({ cand, cIdx }))
      .filter(({ cand }) => cand.id !== q.id);
    const sw = q.showWhen && q.showWhen.questionId ? q.showWhen : null;
    const swOpValue = sw ? (sw.operator || 'equals') : 'always';
    const swParentObj = sw ? recruitDraftVacancy.questions.find(p => p.id === sw.questionId) : null;
    const swParentHasOptions = swParentObj && ['dropdown', 'radio', 'checkbox'].includes(swParentObj.type) && (swParentObj.options || []).length > 0;

    const swValueControl = swOpValue === 'always'
      ? ''
      : (swParentHasOptions
          ? `<select class="select" data-q-sw="value">
              <option value="">-- Pilih Jawaban Pemicu --</option>
              ${swParentObj.options.map(opt => `<option value="${esc(opt.label)}" ${sw?.value === opt.label ? 'selected' : ''}>${esc(opt.label)}</option>`).join('')}
            </select>`
          : `<input class="input" data-q-sw="value" value="${esc(sw?.value || '')}" placeholder="Nilai jawaban pemicu...">`);

    const optionRows = (q.options || []).map((opt, optIdx) => {
      const code = String.fromCharCode(65 + (optIdx % 26));
      return `
        <tr class="q-option-row" data-opt-index="${optIdx}">
          <td class="q-opt-code-cell">${code}</td>
          <td><input class="input" data-opt-label value="${esc(opt.label)}" placeholder="Teks Jawaban ${code}"></td>
          <td><input class="input num" data-opt-score type="number" step="0.5" value="${esc(opt.score)}" placeholder="0"></td>
          <td class="q-opt-branch-cell">
            <button type="button" class="btn btn-secondary btn-xs" data-branch-opt="${optIdx}" title="Tambah pertanyaan lanjutan jika kandidat memilih jawaban ${code}">+ Cabang</button>
          </td>
          <td class="q-opt-del-cell">
            <button type="button" class="q-option-del" data-del-opt="${optIdx}" aria-label="Remove choice">&times;</button>
          </td>
        </tr>
      `;
    }).join('');

    return `
      <div class="q-builder-item ${sw ? 'is-conditional-child' : ''}" data-q-index="${idx}">
        <div class="q-builder-top">
          <div class="q-builder-title-wrap">
            <span class="q-builder-index">Q${idx + 1}</span>
            ${sw ? `<span class="q-branch-pill">${esc(formatShowWhenConditionText(q, recruitDraftVacancy.questions))}</span>` : '<span class="q-always-pill">Pertanyaan Utama</span>'}
          </div>
          <div class="q-builder-controls">
            <button type="button" class="icon-btn" data-move-q="-1" ${idx === 0 ? 'disabled' : ''} title="Move Up">↑</button>
            <button type="button" class="icon-btn" data-move-q="1" ${idx === recruitDraftVacancy.questions.length - 1 ? 'disabled' : ''} title="Move Down">↓</button>
            <button type="button" class="icon-btn danger-action" data-del-q>Delete</button>
          </div>
        </div>

        <div class="q-branch-bar">
          <label class="q-branch-lbl">Kondisi Tampil:</label>
          <select class="select" data-q-sw="operator">
            <option value="always" ${swOpValue === 'always' ? 'selected' : ''}>Selalu tampil</option>
            <option value="equals" ${swOpValue === 'equals' ? 'selected' : ''} ${!otherQuestions.length ? 'disabled' : ''}>Tampil jika jawaban =</option>
            <option value="not_equals" ${swOpValue === 'not_equals' ? 'selected' : ''} ${!otherQuestions.length ? 'disabled' : ''}>Tampil jika jawaban ≠</option>
            <option value="includes" ${swOpValue === 'includes' ? 'selected' : ''} ${!otherQuestions.length ? 'disabled' : ''}>Tampil jika berisi teks</option>
          </select>
          ${swOpValue !== 'always' ? `
            <select class="select" data-q-sw="parent">
              <option value="">-- Pilih Pertanyaan Induk --</option>
              ${otherQuestions.map(({ cand, cIdx }) => `<option value="${esc(cand.id)}" ${sw?.questionId === cand.id ? 'selected' : ''}>Q${cIdx + 1} · ${esc(cand.label || '(Belum dinamai)')}</option>`).join('')}
            </select>
            ${swValueControl}
          ` : ''}
        </div>

        <div class="q-builder-fields">
          <div class="v-field">
            <label>Pertanyaan (Ditampilkan ke Kandidat)</label>
            <input class="input" data-q-prop="label" value="${esc(q.label)}" placeholder="Contoh: Pernah mengoperasikan mesin apa?">
          </div>
          <div class="v-field">
            <label>Tipe Input</label>
            <select class="select" data-q-prop="type">
              ${QUESTION_TYPES.map(t => `<option value="${esc(t.value)}" ${q.type === t.value ? 'selected' : ''}>${esc(RECRUIT_Q_TYPE_LABELS[t.value] || t.label)}</option>`).join('')}
            </select>
          </div>
          <label class="v-check-inline">
            <input type="checkbox" data-q-prop="required" ${q.required !== false ? 'checked' : ''}>
            <span>Required</span>
          </label>
        </div>

        ${hasOptions ? `
          <div class="q-options-box">
            <table class="q-options-table">
              <thead>
                <tr>
                  <th class="q-opt-code-cell">KODE</th>
                  <th>PILIHAN JAWABAN (TEKS)</th>
                  <th class="num" style="width:96px">SKOR (PTS)</th>
                  <th style="width:96px">CABANG</th>
                  <th style="width:34px"></th>
                </tr>
              </thead>
              <tbody>${optionRows}</tbody>
            </table>
            <button type="button" class="btn btn-secondary btn-xs" data-add-opt style="margin-top:6px">+ Add Option</button>
          </div>
        ` : `
          <div class="q-nonoption-box">
            <div class="v-field">
              <label>Input Placeholder</label>
              <input class="input" data-q-prop="placeholder" value="${esc(q.placeholder || '')}" placeholder="Contoh: Sebutkan nama pabrik atau jenis keahlian">
            </div>
            <div class="v-field">
              <label>Skor Jika Diisi (pts)</label>
              <input class="input num" data-q-prop="filledScore" type="number" step="0.5" value="${esc(q.filledScore ?? 0)}">
            </div>
          </div>
        `}
      </div>
    `;
  }).join('');

  updateVacancyModalMaxScoreBadge(modal);
  if (bodyEl) bodyEl.scrollTop = prevScrollTop;
}

function openRecruitVacancyModal(id, host, ctx) {
  let backdrop = $('#vacancy-modal');
  if (!backdrop) {
    backdrop = document.createElement('div');
    backdrop.id = 'vacancy-modal';
    backdrop.className = 'modal-backdrop hidden';
    backdrop.innerHTML = `
      <div class="employee-modal-card vacancy-modal-card" role="dialog" aria-modal="true" aria-labelledby="v-modal-title">
        <div class="employee-modal-head">
          <div>
            <small id="v-modal-kicker">VACANCY &amp; SCORING (/apply)</small>
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
              <h2 id="v-modal-title" style="margin:0">Edit Vacancy</h2>
              <span id="v-modal-max-badge" class="recruit-max-badge">Max: 0 pts</span>
            </div>
          </div>
          <button type="button" class="modal-close" id="v-modal-close" aria-label="Close">&times;</button>
        </div>

        <form id="v-modal-form" class="vacancy-modal-form" novalidate>
          <div class="vacancy-modal-body">
            <div class="v-form-section">
              <div class="v-form-section-head"><h3>Position Information</h3></div>
              <div class="v-grid-eq">
                <div class="v-field">
                  <label for="v-name">Position Name</label>
                  <input id="v-name" class="input" required placeholder="Example: Spray, QC Staff, Warehouse Admin">
                </div>
                <div class="v-field">
                  <label>Visibility on /apply</label>
                  <label class="v-check-inline">
                    <input id="v-active" type="checkbox" checked>
                    <span>Active (Show in candidate vacancy dropdown)</span>
                  </label>
                </div>
                <div class="v-field">
                  <label for="v-min-score">Min Qualification Override (Blank = Global Default)</label>
                  <input id="v-min-score" class="input num" type="number" step="0.5" min="0" placeholder="Inherit global">
                </div>
                <div class="v-field">
                  <label for="v-min-mode">Threshold Mode</label>
                  <select id="v-min-mode" class="select">
                    <option value="inherit">Inherit Global Setting</option>
                    <option value="percentage">Percentage (%)</option>
                    <option value="points">Raw Points</option>
                  </select>
                </div>
              </div>
            </div>

            <div class="v-form-section">
              <div class="v-form-section-head">
                <h3>Primary Location Criteria &amp; Scoring</h3>
                <span id="district-selected-count" class="vacancy-count">0 dipilih</span>
              </div>
              <div class="v-grid-2" style="margin-bottom:14px">
                <div class="v-field">
                  <label>Primary Districts (Catalog Kota &amp; Kecamatan)</label>
                  <div class="district-picker-controls">
                    <select id="district-city-filter" class="select">
                      <option value="All">All Cities / Regencies</option>
                      ${Object.keys(DISTRICTS_BY_CITY).map(city => `<option value="${esc(city)}">${esc(city)}</option>`).join('')}
                    </select>
                    <input id="district-search" class="input" type="search" placeholder="Filter district…">
                    <button type="button" class="btn btn-secondary btn-xs" id="district-select-filtered">+ Pilih Semua</button>
                    <button type="button" class="btn btn-secondary btn-xs" id="district-clear-all">Clear</button>
                  </div>
                  <div id="district-picker-list" class="district-picker-list"></div>
                  <div class="district-custom-row">
                    <input id="district-custom-input" class="input" placeholder="Add custom district / area…">
                    <button type="button" class="btn btn-secondary btn-xs" id="district-custom-add">Add</button>
                  </div>
                  <div id="district-selected-tags" class="district-selected-tags"></div>
                </div>
                <div class="v-field">
                  <label for="v-primary-score">Primary Location Score (pts)</label>
                  <input id="v-primary-score" class="input num" type="number" step="0.5" value="10">
                </div>
              </div>

              <div class="v-grid-2">
                <div class="v-field">
                  <label for="v-other-label">Other Location Label</label>
                  <input id="v-other-label" class="input" value="Area selain lokasi utama">
                </div>
                <div class="v-field">
                  <label for="v-other-score">Other Location Score (pts)</label>
                  <input id="v-other-score" class="input num" type="number" step="0.5" value="5">
                </div>
              </div>
            </div>

            <div class="v-form-section">
              <div class="v-form-section-head">
                <h3>Screening Questions, Branching &amp; Score Weights</h3>
                <button type="button" class="btn btn-secondary btn-xs" id="add-question-btn">+ Add Question</button>
              </div>
              <div id="q-builder-list" class="q-builder-list"></div>
            </div>
          </div>

          <div class="vacancy-modal-footer">
            <div id="v-modal-error" class="form-error" role="alert"></div>
            <div class="employee-modal-actions">
              <button type="button" class="btn btn-secondary" id="v-modal-cancel">Cancel</button>
              <button type="submit" class="btn btn-primary" id="v-modal-save">Save Vacancy</button>
            </div>
          </div>
        </form>
      </div>
    `;
    document.body.append(backdrop);

    const closeModal = () => {
      backdrop.classList.add('hidden');
      recruitEditingVacancyId = null;
      recruitDraftVacancy = null;
    };
    $('#v-modal-close', backdrop).addEventListener('click', closeModal);
    $('#v-modal-cancel', backdrop).addEventListener('click', closeModal);
    ctx.bindSafeModalClose(backdrop, closeModal);

    $('#v-primary-score', backdrop).addEventListener('input', () => updateVacancyModalMaxScoreBadge(backdrop));
    $('#v-other-score', backdrop).addEventListener('input', () => updateVacancyModalMaxScoreBadge(backdrop));

    $('#district-picker-list', backdrop).addEventListener('change', event => {
      const cb = event.target.closest('input[type="checkbox"]');
      if (!cb || !recruitDraftVacancy) return;
      const token = cb.value;
      if (cb.checked) {
        if (!recruitDraftVacancy.primaryDistricts.includes(token)) {
          recruitDraftVacancy.primaryDistricts.push(token);
        }
      } else {
        recruitDraftVacancy.primaryDistricts = recruitDraftVacancy.primaryDistricts.filter(x => x !== token);
      }
      renderRecruitSelectedDistrictTags(backdrop);
    });

    $('#district-selected-tags', backdrop).addEventListener('click', event => {
      const btn = event.target.closest('[data-remove-district]');
      if (!btn || !recruitDraftVacancy) return;
      const val = btn.dataset.removeDistrict;
      recruitDraftVacancy.primaryDistricts = recruitDraftVacancy.primaryDistricts.filter(x => x !== val);
      const matchCb = [...$('#district-picker-list', backdrop).querySelectorAll('input[type="checkbox"]')].find(c => c.value === val);
      if (matchCb) matchCb.checked = false;
      renderRecruitSelectedDistrictTags(backdrop);
    });

    $('#district-city-filter', backdrop).addEventListener('change', event => {
      recruitPickerCityFilter = event.target.value;
      renderRecruitDistrictPicker(backdrop);
    });
    const onDistrictSearch = debounce(event => {
      recruitPickerSearch = event.target.value;
      renderRecruitDistrictPicker(backdrop);
    }, 100);
    $('#district-search', backdrop).addEventListener('input', onDistrictSearch);

    $('#district-select-filtered', backdrop).addEventListener('click', () => {
      if (!recruitDraftVacancy) return;
      const items = getFilteredDistrictTokens();
      const set = new Set(recruitDraftVacancy.primaryDistricts);
      items.forEach(item => set.add(item.token));
      recruitDraftVacancy.primaryDistricts = [...set];
      $$('#district-picker-list input[type="checkbox"]', backdrop).forEach(cb => { cb.checked = true; });
      renderRecruitSelectedDistrictTags(backdrop);
    });

    $('#district-clear-all', backdrop).addEventListener('click', () => {
      if (!recruitDraftVacancy) return;
      recruitDraftVacancy.primaryDistricts = [];
      $$('#district-picker-list input[type="checkbox"]', backdrop).forEach(cb => { cb.checked = false; });
      renderRecruitSelectedDistrictTags(backdrop);
    });

    $('#district-custom-add', backdrop).addEventListener('click', () => {
      const input = $('#district-custom-input', backdrop);
      const val = input.value.trim();
      if (!val || !recruitDraftVacancy) return;
      if (!recruitDraftVacancy.primaryDistricts.includes(val)) {
        recruitDraftVacancy.primaryDistricts.push(val);
      }
      input.value = '';
      renderRecruitDistrictPicker(backdrop);
    });
    $('#district-custom-input', backdrop).addEventListener('keydown', event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      $('#district-custom-add', backdrop).click();
    });

    const qHost = $('#q-builder-list', backdrop);
    qHost.addEventListener('input', event => {
      if (!recruitDraftVacancy) return;
      const itemEl = event.target.closest('[data-q-index]');
      if (!itemEl) return;
      const q = recruitDraftVacancy.questions[Number(itemEl.dataset.qIndex)];
      if (!q) return;
      const prop = event.target.dataset.qProp;
      if (prop === 'label') q.label = event.target.value;
      else if (prop === 'placeholder') q.placeholder = event.target.value;
      else if (prop === 'filledScore') {
        const val = Number(event.target.value);
        q.filledScore = Number.isFinite(val) ? val : 0;
        updateVacancyModalMaxScoreBadge(backdrop);
      } else if (event.target.dataset.qSw === 'value' && q.showWhen) {
        q.showWhen.value = event.target.value;
      } else if (event.target.hasAttribute('data-opt-label')) {
        const optIdx = Number(event.target.closest('[data-opt-index]')?.dataset.optIndex);
        if (q.options[optIdx]) q.options[optIdx].label = event.target.value;
      } else if (event.target.hasAttribute('data-opt-score')) {
        const optIdx = Number(event.target.closest('[data-opt-index]')?.dataset.optIndex);
        const val = Number(event.target.value);
        if (q.options[optIdx]) q.options[optIdx].score = Number.isFinite(val) ? val : 0;
        updateVacancyModalMaxScoreBadge(backdrop);
      }
    });

    qHost.addEventListener('change', event => {
      if (!recruitDraftVacancy) return;
      const itemEl = event.target.closest('[data-q-index]');
      if (!itemEl) return;
      const idx = Number(itemEl.dataset.qIndex);
      const q = recruitDraftVacancy.questions[idx];
      if (!q) return;
      const prop = event.target.dataset.qProp;
      const swProp = event.target.dataset.qSw;

      if (prop === 'required') {
        q.required = event.target.checked;
        return;
      }
      if (prop === 'type') {
        q.type = event.target.value;
        if (['dropdown', 'radio', 'checkbox'].includes(q.type) && !q.options?.length) {
          q.options = [
            { label: 'Ya', score: 10 },
            { label: 'Tidak', score: 0 }
          ];
        }
        renderRecruitQuestionBuilder(backdrop);
        return;
      }
      if (swProp === 'operator') {
        const nextOp = event.target.value;
        if (nextOp === 'always') {
          q.showWhen = null;
        } else {
          const fallbackParent = q.showWhen?.questionId
            || recruitDraftVacancy.questions.slice(0, idx).reverse().find(c => c.id !== q.id)?.id
            || recruitDraftVacancy.questions.find(c => c.id !== q.id)?.id
            || '';
          q.showWhen = {
            questionId: fallbackParent,
            operator: nextOp,
            value: q.showWhen?.value || ''
          };
        }
        renderRecruitQuestionBuilder(backdrop);
        return;
      }
      if (swProp === 'parent') {
        const nextParentId = event.target.value;
        const parentObj = recruitDraftVacancy.questions.find(p => p.id === nextParentId);
        const defaultOpt = parentObj?.options?.[0]?.label || '';
        q.showWhen = {
          questionId: nextParentId,
          operator: q.showWhen?.operator || 'equals',
          value: defaultOpt
        };
        renderRecruitQuestionBuilder(backdrop);
        return;
      }
      if (swProp === 'value' && q.showWhen) {
        q.showWhen.value = event.target.value;
        const pill = itemEl.querySelector('.q-branch-pill');
        if (pill) pill.textContent = formatShowWhenConditionText(q, recruitDraftVacancy.questions);
      }
    });

    qHost.addEventListener('click', event => {
      const btn = event.target.closest('button');
      if (!btn || !recruitDraftVacancy) return;
      const itemEl = btn.closest('[data-q-index]');
      if (!itemEl) return;
      const idx = Number(itemEl.dataset.qIndex);
      const targetQ = recruitDraftVacancy.questions[idx];
      if (!targetQ) return;

      if (btn.hasAttribute('data-del-q')) {
        const removedId = targetQ.id;
        recruitDraftVacancy.questions.splice(idx, 1);
        recruitDraftVacancy.questions.forEach(item => {
          if (item.showWhen?.questionId === removedId) item.showWhen = null;
        });
        renderRecruitQuestionBuilder(backdrop);
        return;
      }
      if (btn.dataset.moveQ !== undefined) {
        const swapIdx = idx + Number(btn.dataset.moveQ);
        if (swapIdx < 0 || swapIdx >= recruitDraftVacancy.questions.length) return;
        [recruitDraftVacancy.questions[idx], recruitDraftVacancy.questions[swapIdx]] = [
          recruitDraftVacancy.questions[swapIdx],
          recruitDraftVacancy.questions[idx]
        ];
        renderRecruitQuestionBuilder(backdrop);
        return;
      }
      if (btn.hasAttribute('data-add-opt')) {
        const nextLetter = String.fromCharCode(65 + ((targetQ.options?.length || 0) % 26));
        targetQ.options.push({ label: `Option ${nextLetter}`, score: 0 });
        renderRecruitQuestionBuilder(backdrop);
        return;
      }
      if (btn.dataset.delOpt !== undefined) {
        targetQ.options.splice(Number(btn.dataset.delOpt), 1);
        renderRecruitQuestionBuilder(backdrop);
        return;
      }
      if (btn.dataset.branchOpt !== undefined) {
        const opt = targetQ.options?.[Number(btn.dataset.branchOpt)];
        const triggerVal = opt?.label || '';
        const followId = `q_${Date.now().toString(36)}_${idx + 1}`;
        recruitDraftVacancy.questions.splice(idx + 1, 0, {
          id: followId,
          label: `Pertanyaan lanjutan jika "${triggerVal}"`,
          type: 'text',
          required: true,
          placeholder: 'Masukkan detail tambahan...',
          filledScore: 10,
          options: [],
          showWhen: {
            questionId: targetQ.id,
            operator: 'equals',
            value: triggerVal
          }
        });
        renderRecruitQuestionBuilder(backdrop);
        const insertedEl = qHost.querySelector(`[data-q-index="${idx + 1}"] [data-q-prop="label"]`);
        insertedEl?.focus();
        insertedEl?.select();
      }
    });

    $('#add-question-btn', backdrop).addEventListener('click', () => {
      syncRecruitQuestionsFromDom(backdrop);
      recruitDraftVacancy.questions.push({
        id: `q_${Date.now().toString(36)}`,
        label: '',
        type: 'dropdown',
        required: true,
        placeholder: '',
        filledScore: 0,
        showWhen: null,
        options: [
          { label: 'Ya', score: 10 },
          { label: 'Tidak', score: 0 }
        ]
      });
      renderRecruitQuestionBuilder(backdrop);
      $('#q-builder-list', backdrop).lastElementChild?.scrollIntoView({ block: 'nearest' });
    });
  }

  $('#v-modal-form', backdrop).onsubmit = async event => {
    event.preventDefault();
    const errorBox = $('#v-modal-error', backdrop);
    errorBox.textContent = '';

    syncRecruitQuestionsFromDom(backdrop);
    recruitDraftVacancy.name = $('#v-name', backdrop).value.trim();
    recruitDraftVacancy.active = $('#v-active', backdrop).checked;
    const minScoreStr = $('#v-min-score', backdrop).value.trim();
    recruitDraftVacancy.minScore = minScoreStr === '' ? null : Number(minScoreStr);
    recruitDraftVacancy.minScoreMode = $('#v-min-mode', backdrop).value || 'inherit';
    recruitDraftVacancy.primaryLocationScore = Number($('#v-primary-score', backdrop).value || 0);
    recruitDraftVacancy.otherLocationLabel = $('#v-other-label', backdrop).value.trim() || 'Area selain lokasi utama';
    recruitDraftVacancy.otherLocationScore = Number($('#v-other-score', backdrop).value || 0);

    const recruitVacancies = ctx.getRecruitVacancies();

    if (!recruitDraftVacancy.name) {
      errorBox.textContent = 'Position name is required.';
      $('#v-name', backdrop).focus();
      return;
    }
    const dup = recruitVacancies.find(
      v => v.id !== recruitEditingVacancyId && v.name.toLowerCase() === recruitDraftVacancy.name.toLowerCase()
    );
    if (dup) {
      errorBox.textContent = `Position "${recruitDraftVacancy.name}" already exists.`;
      $('#v-name', backdrop).focus();
      return;
    }

    for (let i = 0; i < recruitDraftVacancy.questions.length; i++) {
      const q = recruitDraftVacancy.questions[i];
      if (!q.label.trim()) {
        errorBox.textContent = `Question #${i + 1} prompt cannot be empty.`;
        return;
      }
      if (['dropdown', 'radio', 'checkbox'].includes(q.type)) {
        q.options = (q.options || []).filter(opt => opt.label.trim());
        if (!q.options.length) {
          errorBox.textContent = `Question "${q.label}" requires at least 1 answer option.`;
          return;
        }
      }
    }

    const normalized = normalizeVacancy(recruitDraftVacancy, recruitVacancies.length);
    const nextList = recruitEditingVacancyId
      ? recruitVacancies.map(v => (v.id === recruitEditingVacancyId ? normalized : v))
      : [...recruitVacancies, normalized];

    const saveBtn = $('#v-modal-save', backdrop);
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';
    try {
      await ctx.persistRecruitVacancies(nextList);
      backdrop.classList.add('hidden');
      recruitEditingVacancyId = null;
      recruitDraftVacancy = null;
      renderRecruitVacanciesTab(host, ctx);
      ctx.say(`Vacancy "${normalized.name}" saved.`);
    } catch (error) {
      errorBox.textContent = formatAppError(error, 'Failed to save vacancy.');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Vacancy';
    }
  };

  recruitEditingVacancyId = id;
  recruitPickerCityFilter = 'All';
  recruitPickerSearch = '';

  const recruitVacancies = ctx.getRecruitVacancies();
  const source = id ? recruitVacancies.find(v => v.id === id) : null;
  recruitDraftVacancy = source
    ? structuredClone(source)
    : {
        id: '',
        name: '',
        active: true,
        primaryDistricts: ['Pasuruan - Purwosari', 'Pasuruan - Purwodadi', 'Pasuruan - Sukorejo', 'Pasuruan - Pandaan', 'Pasuruan - Prigen'],
        primaryLocationScore: 20,
        otherLocationLabel: 'Area selain lokasi utama',
        otherLocationScore: 10,
        questions: [
          {
            id: 'pengalaman',
            label: 'Berapa lama pengalaman?',
            type: 'dropdown',
            required: true,
            placeholder: '',
            filledScore: 0,
            showWhen: null,
            options: [
              { label: 'Lebih dari 6 bulan', score: 60 },
              { label: 'Kurang dari 6 bulan', score: 20 }
            ]
          },
          {
            id: 'penjelasan',
            label: 'Jelaskan pengalaman kerja yang relevan',
            type: 'textarea',
            required: true,
            placeholder: 'Uraikan tugas, alat, atau keahlian yang dikuasai',
            filledScore: 20,
            showWhen: null,
            options: []
          }
        ]
      };

  $('#v-modal-title', backdrop).textContent = source ? `Edit Vacancy: ${source.name}` : 'Add New Vacancy';
  $('#v-name', backdrop).value = recruitDraftVacancy.name;
  $('#v-active', backdrop).checked = recruitDraftVacancy.active !== false;
  $('#v-min-score', backdrop).value = recruitDraftVacancy.minScore ?? '';
  $('#v-min-mode', backdrop).value = recruitDraftVacancy.minScoreMode || 'inherit';
  $('#v-primary-score', backdrop).value = recruitDraftVacancy.primaryLocationScore ?? 20;
  $('#v-other-label', backdrop).value = recruitDraftVacancy.otherLocationLabel || 'Area selain lokasi utama';
  $('#v-other-score', backdrop).value = recruitDraftVacancy.otherLocationScore ?? 10;
  $('#district-city-filter', backdrop).value = 'All';
  $('#district-search', backdrop).value = '';
  $('#district-custom-input', backdrop).value = '';
  $('#v-modal-error', backdrop).textContent = '';

  renderRecruitDistrictPicker(backdrop);
  renderRecruitQuestionBuilder(backdrop);

  backdrop.classList.remove('hidden');
  $('.vacancy-modal-body', backdrop).scrollTop = 0;
  $('#v-name', backdrop).focus();
}

function openRecruitShareModal(id, ctx) {
  const recruitVacancies = ctx.getRecruitVacancies();
  const vacancy = recruitVacancies.find(v => v.id === id);
  if (!vacancy) return;

  let backdrop = $('#share-modal');
  if (!backdrop) {
    backdrop = document.createElement('div');
    backdrop.id = 'share-modal';
    backdrop.className = 'modal-backdrop hidden';
    backdrop.innerHTML = `
      <div class="employee-modal-card share-modal-card" role="dialog" aria-modal="true" aria-labelledby="share-modal-title">
        <div class="employee-modal-head">
          <div>
            <small>SHARE VACANCY LINK (/apply)</small>
            <h2 id="share-modal-title">Vacancy Link</h2>
          </div>
          <button type="button" class="modal-close" id="share-modal-close" aria-label="Close">&times;</button>
        </div>

        <div class="v-field" style="margin-top:14px">
          <label for="share-brand">Company Portal Brand</label>
          <select id="share-brand" class="select">
            <option value="mitra">PT. Mitra Binamandiri Makmur (/apply)</option>
            <option value="reholz">ReHolz · PT Radin Mitra Lestari (/reholz/apply)</option>
          </select>
        </div>

        <div class="v-field" style="margin-top:12px">
          <label for="share-source">Source Tag (Pre-selected for candidates)</label>
          <select id="share-source" class="select"></select>
        </div>

        <div class="v-field" style="margin-top:14px">
          <label>Shareable Portal URL</label>
          <div id="share-url-preview" class="share-preview-box"></div>
        </div>

        <div class="share-actions-row">
          <button type="button" class="btn btn-primary" id="share-copy-btn">Copy Link</button>
          <a id="share-open-btn" class="btn btn-secondary" target="_blank" rel="noopener noreferrer">Open Portal</a>
        </div>
      </div>
    `;
    document.body.append(backdrop);
    const closeModal = () => backdrop.classList.add('hidden');
    $('#share-modal-close', backdrop).addEventListener('click', closeModal);
    ctx.bindSafeModalClose(backdrop, closeModal);
  }

  const brandSelect = $('#share-brand', backdrop);
  const sourceSelect = $('#share-source', backdrop);
  const sources = ctx.getRecruitApplySources ? ctx.getRecruitApplySources() : [...APPLY_INFO_SOURCES];

  if (brandSelect) brandSelect.value = ctx.getRecruitBrandFilter?.() === 'reholz' ? 'reholz' : 'mitra';
  sourceSelect.innerHTML = [
    '<option value="">All Sources (No Tag)</option>',
    ...sources.map(src => `<option value="${esc(src)}">${esc(src)}</option>`)
  ].join('');
  sourceSelect.value = '';
  $('#share-modal-title', backdrop).textContent = `Share Vacancy: ${vacancy.name}`;

  const updateUrl = () => {
    const isReholz = brandSelect?.value === 'reholz';
    const baseApplyUrl = new URL(isReholz ? 'reholz/apply/' : 'apply/', location.href).href;
    const url = buildShareUrl(baseApplyUrl, vacancy.name, sourceSelect.value);
    $('#share-url-preview', backdrop).textContent = url;
    $('#share-open-btn', backdrop).href = url;
  };
  if (brandSelect) brandSelect.onchange = updateUrl;
  sourceSelect.onchange = updateUrl;
  updateUrl();

  $('#share-copy-btn', backdrop).onclick = async () => {
    try {
      await copyToClipboard($('#share-url-preview', backdrop).textContent);
      ctx.say('Vacancy share link copied.');
    } catch {
      ctx.say('Failed to copy link.');
    }
  };

  backdrop.classList.remove('hidden');
}

async function duplicateRecruitVacancy(id, host, ctx) {
  const recruitVacancies = ctx.getRecruitVacancies();
  const source = recruitVacancies.find(v => v.id === id);
  if (!source) return;
  let copyName = `${source.name} (Copy)`;
  let suffix = 2;
  while (recruitVacancies.some(v => v.name.toLowerCase() === copyName.toLowerCase())) {
    copyName = `${source.name} (Copy ${suffix++})`;
  }
  const copy = normalizeVacancy({
    ...structuredClone(source),
    id: '',
    name: copyName
  }, recruitVacancies.length);

  try {
    await ctx.persistRecruitVacancies([...recruitVacancies, copy]);
    renderRecruitVacanciesTab(host, ctx);
    ctx.say(`Vacancy "${copy.name}" created.`);
  } catch (error) {
    ctx.say(formatAppError(error, 'Failed to duplicate vacancy.'));
  }
}

async function deleteRecruitVacancy(id, host, ctx) {
  const recruitVacancies = ctx.getRecruitVacancies();
  const target = recruitVacancies.find(v => v.id === id);
  if (!target) return;
  if (recruitVacancies.length <= 1) {
    ctx.say('At least one vacancy must remain configured.');
    return;
  }
  const remaining = recruitVacancies.filter(v => v.id !== id);
  if (!extractActivePositionNames(remaining).length) {
    ctx.say('Cannot delete the only Active vacancy.');
    return;
  }
  const { openConfirmDialog } = await ctx.loadAdminModalsModule();
  const ok = await openConfirmDialog({
    title: 'Delete Vacancy',
    message: `Remove "${target.name}" from /apply vacancy list and scoring rules?`,
    confirmLabel: 'Delete',
    danger: true
  });
  if (!ok) return;
  try {
    await ctx.persistRecruitVacancies(remaining);
    renderRecruitVacanciesTab(host, ctx);
    ctx.say(`Vacancy "${target.name}" deleted.`);
  } catch (error) {
    ctx.say(formatAppError(error, 'Failed to delete vacancy.'));
  }
}

export function renderRecruitVacanciesTab(host, ctx) {
  const recruitVacancies = ctx.getRecruitVacancies();
  const recruitScoringConfig = ctx.getRecruitScoringConfig();
  const activeCount = recruitVacancies.filter(v => v.active !== false).length;
  const gModeLabel = recruitScoringConfig.scoringMode === 'points' ? 'pts' : '%';
  const xlsxOpts = { loadXlsxLib: ctx.loadXlsxLib, say: ctx.say };

  const buildVacancyRowsHtml = () => {
    const term = recruitSearchQuery.trim().toLowerCase();
    const filtered = term
      ? recruitVacancies.filter(v =>
          v.name.toLowerCase().includes(term) ||
          v.primaryDistricts.some(d => d.toLowerCase().includes(term)) ||
          v.questions.some(q => q.label.toLowerCase().includes(term))
        )
      : recruitVacancies;
    return filtered.length
      ? filtered.map(v => {
          const maxScore = calculateVacancyMaxScore(v);
          const effMode = v.minScoreMode !== 'inherit' ? (v.minScoreMode === 'points' ? 'pts' : '%') : gModeLabel;
          const effMin = v.minScore !== null && v.minScore !== undefined ? v.minScore : recruitScoringConfig.defaultMinScore;
          return `
          <tr data-vacancy-id="${esc(v.id)}">
            <td class="col-pos">
              <div class="pos-name-title">${esc(v.name)}</div>
              <div class="pos-state-line ${v.active === false ? 'inactive' : ''}">${v.active === false ? 'Inactive' : 'Active on /apply'}</div>
              <div class="vacancy-loc-compact">
                <div class="vacancy-block-label">Kecamatan Utama (${v.primaryDistricts.length})</div>
                ${renderRecruitDistrictSummary(v.primaryDistricts)}
              </div>
            </td>
            <td class="col-mapping">
              ${renderVacancyMappingTable(v, effMin, effMode, maxScore)}
            </td>
            <td class="col-min num">${esc(effMin)} ${esc(effMode)}</td>
            <td class="col-max num">${esc(maxScore)}</td>
            <td class="col-actions">
              <div class="vacancy-row-actions">
                <button type="button" class="icon-btn primary-action" data-vac-action="edit" data-id="${esc(v.id)}">Edit</button>
                <button type="button" class="icon-btn" data-vac-action="share" data-id="${esc(v.id)}">Share</button>
                <button type="button" class="icon-btn" data-vac-action="duplicate" data-id="${esc(v.id)}">Duplicate</button>
                <button type="button" class="icon-btn danger" data-vac-action="delete" data-id="${esc(v.id)}">Delete</button>
              </div>
            </td>
          </tr>`;
        }).join('')
      : '<tr><td colspan="5" class="table-empty">No vacancies match your search.</td></tr>';
  };

  host.innerHTML = `
    <div id="vacancies-tab-root">
      <div class="card ops-card" style="margin-bottom:16px">
        <div class="ops-head">
          <div>
            <h3>Global Qualification Threshold &amp; WhatsApp Gate (/apply)</h3>
          </div>
          <button type="button" class="btn btn-primary" id="recruit-save-scoring">Save Threshold Rules</button>
        </div>
        <div class="ops-form-grid">
          <label class="ops-field">
            <span>Default Minimum Score</span>
            <input id="recruit-def-min" type="number" step="0.5" min="0" class="input" value="${esc(recruitScoringConfig.defaultMinScore)}">
          </label>
          <label class="ops-field">
            <span>Scoring Basis</span>
            <select id="recruit-def-mode" class="input">
              <option value="percentage" ${recruitScoringConfig.scoringMode === 'percentage' ? 'selected' : ''}>Percentage (% of Max Score)</option>
              <option value="points" ${recruitScoringConfig.scoringMode === 'points' ? 'selected' : ''}>Raw Points</option>
            </select>
          </label>
          <label class="ops-check">
            <input id="recruit-req-wa" type="checkbox" ${recruitScoringConfig.requireQualificationForWa ? 'checked' : ''}>
            <span>Hide WhatsApp CTA if below minimum score</span>
          </label>
          <label class="ops-field" style="grid-column:1 / -1">
            <span>Non-Qualified Confirmation Message (/apply)</span>
            <input id="recruit-nonqual-msg" type="text" class="input" value="${esc(recruitScoringConfig.nonQualifiedMessage)}">
          </label>
        </div>
      </div>

      <div class="vacancy-toolbar">
        <div class="vacancy-toolbar-meta">
          <h2>/apply Vacancies &amp; Scoring Rules</h2>
          <span class="vacancy-count" id="recruit-vac-count">${recruitVacancies.length} position(s) · ${activeCount} active · Global min threshold ≥ ${esc(recruitScoringConfig.defaultMinScore)} ${gModeLabel}</span>
        </div>
        <div class="vacancy-toolbar-actions">
          <input id="vacancy-search" class="vacancy-search" type="search" value="${esc(recruitSearchQuery)}" placeholder="Cari posisi, area, pertanyaan…">
          <button id="recruit-dl-template-xlsx" class="btn btn-secondary btn-xs" type="button">Template Excel (+ Ref Kota) ↓</button>
          <button id="recruit-export-xlsx" class="btn btn-secondary btn-xs" type="button">Export Excel ↓</button>
          <label class="btn btn-secondary btn-xs" style="cursor:pointer">
            Import Excel
            <input id="recruit-quick-import-file" type="file" accept=".xlsx,.xls,.csv" class="hidden">
          </label>
          <button id="add-vacancy-btn" class="btn btn-primary" type="button">+ Add Vacancy</button>
        </div>
      </div>

      <section class="panel table-panel">
        <div class="table-wrap">
          <table class="data-table vacancy-table">
            <thead>
              <tr>
                <th class="col-pos">POSISI &amp; LOKASI UTAMA</th>
                <th class="col-mapping">MAPPING PERTANYAAN, CABANG &amp; SKOR (TEKS ↔ ANGKA)</th>
                <th class="col-min num">MIN</th>
                <th class="col-max num">MAX (PTS)</th>
                <th class="col-actions">ACTION</th>
              </tr>
            </thead>
            <tbody id="vacancy-tbody"></tbody>
          </table>
        </div>
      </section>
    </div>
  `;

  const paintVacancyTable = () => {
    const tbody = $('#vacancy-tbody', host);
    if (tbody) tbody.innerHTML = buildVacancyRowsHtml();
  };

  paintVacancyTable();

  $('#vacancy-tbody', host).addEventListener('click', event => {
    const btn = event.target.closest('[data-vac-action]');
    if (!btn) return;
    const id = btn.dataset.id;
    const action = btn.dataset.vacAction;
    if (action === 'edit') openRecruitVacancyModal(id, host, ctx);
    else if (action === 'duplicate') duplicateRecruitVacancy(id, host, ctx);
    else if (action === 'delete') deleteRecruitVacancy(id, host, ctx);
    else if (action === 'share') openRecruitShareModal(id, ctx);
  });

  $('#recruit-save-scoring', host).addEventListener('click', async () => {
    try {
      const updated = await ctx.persistRecruitScoringConfig({
        defaultMinScore: $('#recruit-def-min', host).value,
        scoringMode: $('#recruit-def-mode', host).value,
        requireQualificationForWa: $('#recruit-req-wa', host).checked,
        nonQualifiedMessage: $('#recruit-nonqual-msg', host).value
      });
      renderRecruitVacanciesTab(host, ctx);
      ctx.say(`Threshold updated: min ${updated.defaultMinScore}${updated.scoringMode === 'points' ? ' pts' : '%'}.`);
    } catch (err) {
      ctx.say(formatAppError(err, 'Failed to save scoring configuration.'));
    }
  });

  const onVacancySearch = debounce(event => {
    recruitSearchQuery = event.target.value;
    paintVacancyTable();
  }, 120);
  $('#vacancy-search', host).addEventListener('input', onVacancySearch);

  $('#add-vacancy-btn', host).addEventListener('click', () => openRecruitVacancyModal(null, host, ctx));

  $('#recruit-dl-template-xlsx', host).addEventListener('click', async () => {
    const sheets = buildRecruitmentExportSheets(ctx.getRecruitVacancies(), DISTRICTS_BY_CITY);
    await downloadMultiSheetXlsx([
      { name: 'Vacancies', headers: RECRUIT_VACANCY_IMPORT_HEADERS, rows: sheets.vacancyRows },
      { name: 'Questions', headers: RECRUIT_QUESTION_IMPORT_HEADERS, rows: sheets.questionRows },
      { name: 'Ref_Kota_Kecamatan', headers: RECRUIT_CITY_REF_HEADERS, rows: sheets.districtRefRows }
    ], 'Template_Apply_Vacancies_Scoring.xlsx', xlsxOpts);
  });

  $('#recruit-export-xlsx', host).addEventListener('click', async () => {
    const sheets = buildRecruitmentExportSheets(ctx.getRecruitVacancies(), DISTRICTS_BY_CITY);
    await downloadMultiSheetXlsx([
      { name: 'Vacancies', headers: RECRUIT_VACANCY_IMPORT_HEADERS, rows: sheets.vacancyRows },
      { name: 'Questions', headers: RECRUIT_QUESTION_IMPORT_HEADERS, rows: sheets.questionRows },
      { name: 'Ref_Kota_Kecamatan', headers: RECRUIT_CITY_REF_HEADERS, rows: sheets.districtRefRows }
    ], `Apply_Vacancies_Config_${new Date().toISOString().slice(0, 10)}.xlsx`, xlsxOpts);
  });

  $('#recruit-quick-import-file', host).addEventListener('change', async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const { sheetsByName, firstSheetRows } = await readSpreadsheetWorkbookSheets(file, ctx.loadXlsxLib);
      const sheetNames = Object.keys(sheetsByName);
      const vacKey = sheetNames.find(n => /^vacanc/i.test(n)) || sheetNames[0];
      const qKey = sheetNames.find(n => /^question|^pertanyaan/i.test(n));
      const existing = ctx.getRecruitVacancies();
      const { vacancies, errors, warnings } = parseRecruitmentImportRows(
        sheetsByName[vacKey] || firstSheetRows,
        qKey ? sheetsByName[qKey] : [],
        existing
      );
      if (!vacancies.length) {
        ctx.say(errors.length ? errors[0] : 'Tidak ada posisi valid di file Excel.');
        return;
      }
      const byName = new Map(existing.map(v => [v.name.toLowerCase(), v]));
      vacancies.forEach(v => byName.set(v.name.toLowerCase(), v));
      await ctx.persistRecruitVacancies([...byName.values()]);
      renderRecruitVacanciesTab(host, ctx);
      const notes = [...(errors || []), ...(warnings || [])];
      ctx.say(`Berhasil import ${vacancies.length} posisi dari Excel${notes.length ? ` (${notes.length} catatan)` : ''}.`);
    } catch (err) {
      ctx.say(formatAppError(err, 'Gagal mengimport Excel konfigurasi /apply.'));
    } finally {
      event.target.value = '';
    }
  });
}
