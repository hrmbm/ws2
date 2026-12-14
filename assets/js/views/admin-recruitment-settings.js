import { $, $$, esc, formatAppError, savePortalSettingsBatch } from '../common.js?v=20261124-hrga-workspace-22';
import { FORM_INFO_SOURCES, buildShareUrl } from '../vacancy-logic.js?v=20261124-hrga-workspace-22';
import {
  APPLY_CUSTOM_FIELD_TYPES,
  FORM_CUSTOM_FIELD_TYPES,
  DEFAULT_APPLY_SCHEMA,
  DEFAULT_STAGE2_SCHEMA,
  MANDATORY_APPLY_IDS,
  MANDATORY_STAGE2_FIELDS,
  MANDATORY_STAGE2_SECTIONS,
  STEP_SECTION_DEFAULTS,
  STAGE2_SECTION_META,
  normalizeApplySchema,
  normalizeStage2Schema
} from '../form-schema.js?v=20261124-hrga-workspace-22';

const RECRUIT_APPLY_TYPE_LABELS = {
  system_position: 'Position Dropdown (/apply)',
  system_source: 'Information Source Dropdown',
  system_location: 'City / Regency & District',
  tel: 'Phone / WhatsApp',
  dropdown: 'Dropdown (Select)',
  radio: 'Radio Buttons',
  checkbox: 'Multiple Checkboxes',
  text: 'Short Text',
  textarea: 'Long Text (Paragraph)',
  number: 'Number',
  date: 'Date'
};

const RECRUIT_FORM_TYPE_LABELS = {
  system_form_position: 'Position Dropdown (/form)',
  system_form_source: 'Information Source Dropdown',
  system_region_province: 'Region · Province (Candidate Mobile Lookup)',
  system_region_regency: 'Region · City / Regency (Candidate Mobile Lookup)',
  system_region_district: 'Region · District (Candidate Mobile Lookup)',
  system_region_village: 'Region · Village (Candidate Mobile Lookup)',
  system_domicile: 'Domicile Toggle & Address',
  system_siblings_repeater: 'Siblings List (Dynamic)',
  system_spouse_group: 'Spouse Group (When Married)',
  system_children_repeater: 'Children List (Dynamic)',
  system_education_repeater: 'Education Level & History',
  system_languages_repeater: 'Foreign Languages List (Dynamic)',
  system_work_repeater: 'Work Experience List (Dynamic)',
  currency: 'IDR Currency Amount',
  email: 'Email',
  tel: 'Phone / WhatsApp',
  dropdown: 'Dropdown (Select)',
  select: 'Dropdown (Select)',
  radio: 'Radio Choice',
  checkbox: 'Checkbox (Multi)',
  text: 'Short Text',
  textarea: 'Long Text (Paragraph)',
  number: 'Number',
  date: 'Date'
};

const RECRUIT_FORM_CHOICE_TYPES = new Set(['select', 'radio', 'checkbox']);
const RECRUIT_FORM_GROUP_SYSTEM_TYPES = new Set([
  'system_siblings_repeater',
  'system_spouse_group',
  'system_children_repeater',
  'system_languages_repeater',
  'system_work_repeater',
  'system_domicile'
]);
const RECRUIT_FORM_NO_PH_TYPES = new Set([
  'radio', 'checkbox', 'date', 'select',
  'system_form_position', 'system_form_source',
  'system_region_province', 'system_region_regency', 'system_region_district', 'system_region_village',
  'system_domicile', 'system_siblings_repeater', 'system_spouse_group',
  'system_children_repeater', 'system_education_repeater', 'system_languages_repeater', 'system_work_repeater'
]);
const RECRUIT_STEP_GROUP_TITLES = [
  { step: 0, title: 'Step 1 · Identity' },
  { step: 1, title: 'Step 2 · Family & Education' },
  { step: 2, title: 'Step 3 · Skills & Work History' },
  { step: 3, title: 'Step 4 · Additional Information' }
];
const RECRUIT_FORM_FIELD_TYPE_OPTIONS = [
  { value: 'text', label: 'Short Text' },
  { value: 'textarea', label: 'Long Text (Paragraph)' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'select', label: 'Dropdown (Select)' },
  { value: 'radio', label: 'Radio Choice' },
  { value: 'checkbox', label: 'Checkbox (Multi)' },
  { value: 'currency', label: 'IDR Currency' },
  { value: 'tel', label: 'Phone / WhatsApp' },
  { value: 'email', label: 'Email' }
];
const RECRUIT_APPLY_FIELD_TYPE_OPTIONS = [
  { value: 'text', label: 'Short Text' },
  { value: 'textarea', label: 'Long Text (Paragraph)' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'dropdown', label: 'Dropdown (Select)' },
  { value: 'radio', label: 'Radio Choice' },
  { value: 'checkbox', label: 'Checkbox (Multi)' },
  { value: 'tel', label: 'Phone / WhatsApp' }
];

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

let recruitVacanciesModPromise = null;
const loadRecruitVacanciesModule = () => (recruitVacanciesModPromise ??= import('./admin-recruit-vacancies.js?v=20261124-hrga-workspace-22'));

let recruitDraftApply = null;
let recruitDraftForm = null;
let recruitActiveFormSecTab = 'personal';
let recruitSourceFilter = '';
let recruitBrandFilter = 'mitra';
let recruitDraftMapPins = null;
let lastSyncedConfigRevision = -1;

function ensureDraftsSynced(ctx, force = false) {
  const rev = ctx.getRecruitConfigRevision ? ctx.getRecruitConfigRevision() : 0;
  if (force || rev !== lastSyncedConfigRevision) {
    recruitDraftApply = structuredClone(ctx.getRecruitApplySchema());
    recruitDraftForm = structuredClone(ctx.getRecruitFormSchema());
    recruitDraftMapPins = structuredClone(ctx.getRecruitPermanentMapPins() || []);
    lastSyncedConfigRevision = rev;
  }
}

function renderRecruitOverviewTab(host, ctx) {
  const recruitVacancies = ctx.getRecruitVacancies();
  const recruitApplySchema = ctx.getRecruitApplySchema();
  const recruitFormSchema = ctx.getRecruitFormSchema();

  const activeVacancies = recruitVacancies.filter(v => v.active !== false);
  const applyVisibleCount = recruitApplySchema.fields.filter(f => f.enabled !== false).length;
  const applyCustomCount = recruitApplySchema.fields.filter(f => !f.system).length;
  const formPosCount = recruitFormSchema.positions.length;
  const formSourceCount = recruitFormSchema.infoSources.length;

  let formFieldCount = 0;
  let enabledSectionCount = 0;
  for (const meta of STAGE2_SECTION_META) {
    const sec = recruitFormSchema.sections?.[meta.id];
    const isEnabled = MANDATORY_STAGE2_SECTIONS.has(meta.id) || sec?.enabled !== false;
    if (!isEnabled) continue;
    enabledSectionCount += 1;
    formFieldCount += (sec?.fields || []).filter(f => f.enabled !== false).length;
  }

  const isReholz = recruitBrandFilter === 'reholz';
  const applyBaseUrl = new URL(isReholz ? 'reholz/apply/' : 'apply/', location.href).href;
  const formBaseUrl = new URL(isReholz ? 'reholz/form/' : 'form/', location.href).href;
  const discBaseUrl = new URL(isReholz ? 'reholz/disc/' : 'disc/', location.href).href;
  const sources = ctx.getRecruitApplySources();
  const formSources = recruitFormSchema.infoSources.length ? recruitFormSchema.infoSources : [...FORM_INFO_SOURCES];
  const formShareUrl = buildShareUrl(formBaseUrl, '', recruitSourceFilter && formSources.includes(recruitSourceFilter) ? recruitSourceFilter : '');

  const shareRows = activeVacancies.length
    ? activeVacancies.map(v => {
        const shareUrl = buildShareUrl(applyBaseUrl, v.name, recruitSourceFilter);
        return `
          <div class="funnel-share-row">
            <div>
              <div class="funnel-share-title">${esc(v.name)}</div>
              <div class="funnel-share-meta">${v.primaryDistricts.length} primary districts (${v.primaryLocationScore} pts) · ${v.questions.length} question(s)</div>
            </div>
            <div class="funnel-share-url">${esc(shareUrl)}</div>
            <div class="funnel-share-btns">
              <button type="button" class="btn btn-secondary btn-xs" data-dash-copy="${esc(shareUrl)}">Copy</button>
              <a class="btn btn-primary btn-xs" href="${esc(shareUrl)}" target="_blank" rel="noopener noreferrer">Open</a>
            </div>
          </div>
        `;
      }).join('')
    : '<div class="funnel-share-row"><span class="loc-empty">No active /apply vacancies configured yet.</span></div>';

  host.innerHTML = `
    <div class="vacancy-toolbar">
      <div class="vacancy-toolbar-meta">
        <h2>Recruitment Portal Overview</h2>
        <span class="vacancy-count">Mitra &amp; ReHolz</span>
      </div>
      <div class="vacancy-toolbar-actions">
        <button type="button" class="btn btn-secondary" id="recruit-goto-mappins">Leads Map Pins</button>
        <button type="button" class="btn btn-secondary" id="recruit-goto-scoring">Manage Vacancies &amp; Scoring</button>
        <button type="button" class="btn btn-primary" id="recruit-goto-form">Configure /form Sections</button>
      </div>
    </div>

    <section class="funnel-kpi-grid" aria-label="Portal Configuration Summary">
      <div class="funnel-kpi-card">
        <span class="funnel-kpi-label">Active Vacancies (/apply)</span>
        <b class="funnel-kpi-value">${activeVacancies.length}</b>
        <span class="funnel-kpi-meta">${recruitVacancies.length} total configured</span>
      </div>
      <div class="funnel-kpi-card">
        <span class="funnel-kpi-label">Visible Fields (/apply)</span>
        <b class="funnel-kpi-value">${applyVisibleCount}</b>
        <span class="funnel-kpi-meta">${applyCustomCount} custom field(s)</span>
      </div>
      <div class="funnel-kpi-card">
        <span class="funnel-kpi-label">Positions (/form)</span>
        <b class="funnel-kpi-value">${formPosCount}</b>
        <span class="funnel-kpi-meta">${formSourceCount} info source(s)</span>
      </div>
      <div class="funnel-kpi-card">
        <span class="funnel-kpi-label">Visible Fields (/form)</span>
        <b class="funnel-kpi-value">${formFieldCount}</b>
        <span class="funnel-kpi-meta">${enabledSectionCount} of ${STAGE2_SECTION_META.length} active sections</span>
      </div>
    </section>

    <section class="funnel-dash-section">
      <div class="funnel-dash-head">
        <h3>Portal Links (${isReholz ? 'ReHolz' : 'Mitra'})</h3>
        <div class="funnel-dash-head-actions">
          <select id="dash-brand-filter" class="select" aria-label="Filter Portal Brand">
            <option value="mitra" ${!isReholz ? 'selected' : ''}>Brand: PT. Mitra Binamandiri Makmur</option>
            <option value="reholz" ${isReholz ? 'selected' : ''}>Brand: ReHolz (PT Radin Mitra Lestari)</option>
          </select>
          <select id="dash-source-filter" class="select" aria-label="Filter Share Link Source">
            <option value="">All Sources (No Tag)</option>
            ${sources.map(src => `<option value="${esc(src)}" ${recruitSourceFilter === src ? 'selected' : ''}>Source: ${esc(src)}</option>`).join('')}
          </select>
          <button type="button" class="btn btn-secondary btn-xs" id="dash-copy-form-link">Copy ${isReholz ? '/reholz/form' : '/form'}</button>
          <a class="btn btn-secondary btn-xs" href="${esc(formShareUrl)}" target="_blank" rel="noopener noreferrer">Open Form</a>
          <button type="button" class="btn btn-secondary btn-xs" id="dash-copy-disc-link">Copy ${isReholz ? '/reholz/disc' : '/disc'}</button>
          <a class="btn btn-secondary btn-xs" href="${esc(discBaseUrl)}" target="_blank" rel="noopener noreferrer">Open DISC</a>
        </div>
      </div>
      <div class="funnel-share-list">${shareRows}</div>
    </section>
  `;

  $('#recruit-goto-mappins', host)?.addEventListener('click', () => {
    ctx.setRecruitActiveTab('map-pins');
    void renderRecruitmentSettingsView(ctx.content, ctx, false);
  });
  $('#recruit-goto-scoring', host)?.addEventListener('click', () => {
    ctx.setRecruitActiveTab('apply-scoring');
    void renderRecruitmentSettingsView(ctx.content, ctx, false);
  });
  $('#recruit-goto-form', host)?.addEventListener('click', () => {
    ctx.setRecruitActiveTab('form-fields');
    void renderRecruitmentSettingsView(ctx.content, ctx, false);
  });
  $('#dash-brand-filter', host)?.addEventListener('change', event => {
    recruitBrandFilter = event.target.value === 'reholz' ? 'reholz' : 'mitra';
    renderRecruitOverviewTab(host, ctx);
  });
  $('#dash-source-filter', host)?.addEventListener('change', event => {
    recruitSourceFilter = event.target.value;
    renderRecruitOverviewTab(host, ctx);
  });
  $('#dash-copy-form-link', host)?.addEventListener('click', async () => {
    try {
      await copyToClipboard(formShareUrl);
      ctx.say(`${isReholz ? '/reholz/form' : '/form'} link copied to clipboard.`);
    } catch {
      ctx.say('Failed to copy link.');
    }
  });
  $('#dash-copy-disc-link', host)?.addEventListener('click', async () => {
    try {
      await copyToClipboard(discBaseUrl);
      ctx.say(`${isReholz ? '/reholz/disc' : '/disc'} link copied to clipboard.`);
    } catch {
      ctx.say('Failed to copy link.');
    }
  });
  $$('[data-dash-copy]', host).forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        await copyToClipboard(btn.dataset.dashCopy || '');
        ctx.say('Vacancy share link copied.');
      } catch {
        ctx.say('Failed to copy link.');
      }
    });
  });
}

function syncRecruitApplyDraftFromDom(host) {
  if (!recruitDraftApply) return;
  $$('.schema-field-card[data-apply-idx]', host).forEach(card => {
    const idx = Number(card.dataset.applyIdx);
    const field = recruitDraftApply.fields[idx];
    if (!field) return;

    const labelEl = card.querySelector('[data-apply-prop="label"]');
    if (labelEl) field.label = labelEl.value.trim() || field.label;

    const phEl = card.querySelector('[data-apply-prop="placeholder"]');
    if (phEl) field.placeholder = phEl.value.trim();

    if (!field.system) {
      const typeEl = card.querySelector('[data-apply-prop="type"]');
      if (typeEl && APPLY_CUSTOM_FIELD_TYPES.some(t => t.value === typeEl.value)) {
        field.type = typeEl.value;
      }
    }

    const reqEl = card.querySelector('[data-apply-prop="required"]');
    const enEl = card.querySelector('[data-apply-prop="enabled"]');
    if (MANDATORY_APPLY_IDS.has(field.id)) {
      field.enabled = true;
      field.required = true;
    } else {
      if (enEl) field.enabled = enEl.checked;
      if (reqEl) field.required = field.enabled ? reqEl.checked : false;
    }

    const optInputs = card.querySelectorAll('.schema-option-input');
    if (optInputs.length || field.type === 'system_source' || ['dropdown', 'radio', 'checkbox'].includes(field.type)) {
      field.options = [...optInputs].map(el => el.value.trim()).filter(Boolean);
    }
  });
}

function renderRecruitApplyFieldsTab(host, ctx) {
  if (!recruitDraftApply) recruitDraftApply = structuredClone(ctx.getRecruitApplySchema());
  const list = recruitDraftApply.fields;

  const cardsHtml = list.map((field, idx) => {
    const mandatory = MANDATORY_APPLY_IDS.has(field.id);
    const hasOptions = field.type === 'system_source' || ['dropdown', 'radio', 'checkbox'].includes(field.type);
    const typeControl = field.system
      ? `<input class="input" value="${esc(RECRUIT_APPLY_TYPE_LABELS[field.type] || field.type)}" disabled>`
      : `<select class="select" data-apply-prop="type">
          ${RECRUIT_APPLY_FIELD_TYPE_OPTIONS.map(t => `<option value="${esc(t.value)}" ${field.type === t.value ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}
        </select>`;
    const showPlaceholder = field.type !== 'system_location' && field.type !== 'checkbox' && field.type !== 'radio';

    return `
      <div class="schema-field-card" data-apply-idx="${idx}">
        <div class="schema-field-top">
          <div class="schema-field-ident">
            <span class="schema-order-num">#${idx + 1}</span>
            <span class="schema-field-badge ${field.system ? '' : 'custom'}">${field.system ? 'System' : 'Custom'}</span>
            ${mandatory ? '<span class="schema-field-lock">Core Required</span>' : ''}
          </div>
          <div class="schema-row-btns">
            <button type="button" class="icon-btn" data-apply-move="-1" ${idx === 0 ? 'disabled' : ''} title="Move Up">↑</button>
            <button type="button" class="icon-btn" data-apply-move="1" ${idx === list.length - 1 ? 'disabled' : ''} title="Move Down">↓</button>
            ${field.system ? '' : '<button type="button" class="icon-btn danger-action" data-apply-del>Delete</button>'}
          </div>
        </div>

        <div class="schema-field-grid ${showPlaceholder ? '' : 'schema-field-grid-3'}">
          <div class="v-field">
            <label>Field Label</label>
            <input class="input" data-apply-prop="label" value="${esc(field.label)}">
          </div>
          ${showPlaceholder ? `
            <div class="v-field">
              <label>Placeholder</label>
              <input class="input" data-apply-prop="placeholder" value="${esc(field.placeholder || '')}">
            </div>
          ` : ''}
          <div class="v-field">
            <label>Input Type</label>
            ${typeControl}
          </div>
          <div class="schema-check-group">
            <label><input type="checkbox" data-apply-prop="required" ${field.required !== false ? 'checked' : ''} ${mandatory ? 'disabled' : ''}> Required</label>
            <label><input type="checkbox" data-apply-prop="enabled" ${field.enabled !== false ? 'checked' : ''} ${mandatory ? 'disabled' : ''}> Visible</label>
          </div>
        </div>

        ${hasOptions ? `
          <div class="schema-options-wrap">
            <span class="schema-options-label">Choice Options (${esc(field.label)})</span>
            <div class="schema-option-chips">
              ${(field.options || []).map((opt, optIdx) => `
                <div class="schema-option-item">
                  <input class="input schema-option-input" data-apply-opt-idx="${optIdx}" value="${esc(opt)}" placeholder="Option label">
                  <button type="button" class="q-option-del" data-apply-del-opt="${optIdx}" aria-label="Remove option">&times;</button>
                </div>
              `).join('')}
            </div>
            <div class="schema-add-bar" style="margin-bottom:0">
              <input class="input" data-apply-new-opt placeholder="Add new option...">
              <button type="button" class="btn btn-secondary btn-xs" data-apply-add-opt>+ Add</button>
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }).join('');

  host.innerHTML = `
    <div id="apply-tab-root">
      <div class="vacancy-toolbar">
        <div class="vacancy-toolbar-meta">
          <h2>/apply Step 1 Field Order &amp; Schema</h2>
          <span class="vacancy-count">${list.filter(f => f.enabled !== false).length} visible · ${list.length} total · Toggle Visible or add/delete custom questions freely</span>
        </div>
        <div class="vacancy-toolbar-actions">
          <button type="button" class="btn btn-secondary" id="apply-reset-btn">Reset Default</button>
          <button type="button" class="btn btn-primary" id="apply-save-btn">Save Changes</button>
        </div>
      </div>

      <div class="schema-panel">
        <div class="schema-field-list">${cardsHtml}</div>
      </div>

      <div class="schema-panel">
        <div class="schema-panel-head">
          <h3>Add Custom Field to Step 1 (/apply)</h3>
        </div>
        <div class="schema-add-bar" style="margin-bottom:0">
          <input id="apply-new-label" class="input" placeholder="Example: Age / Previous factory employer?">
          <select id="apply-new-type" class="select" style="max-width:220px">
            ${RECRUIT_APPLY_FIELD_TYPE_OPTIONS.map(t => `<option value="${esc(t.value)}">${esc(t.label)}</option>`).join('')}
          </select>
          <button type="button" class="btn btn-secondary" id="apply-add-custom">+ Add Field</button>
        </div>
      </div>
    </div>
  `;

  const root = $('#apply-tab-root', host);
  if (!root) return;

  root.addEventListener('input', event => {
    const target = event.target;
    const card = target.closest('[data-apply-idx]');
    if (!card) return;
    const idx = Number(card.dataset.applyIdx);
    const field = recruitDraftApply.fields[idx];
    if (!field) return;
    const prop = target.dataset.applyProp;
    if (prop === 'label') field.label = target.value;
    else if (prop === 'placeholder') field.placeholder = target.value;
    else if (target.dataset.applyOptIdx !== undefined) {
      field.options[Number(target.dataset.applyOptIdx)] = target.value;
    }
  });

  root.addEventListener('change', event => {
    const target = event.target;
    const card = target.closest('[data-apply-idx]');
    if (!card) return;
    const idx = Number(card.dataset.applyIdx);
    const field = recruitDraftApply.fields[idx];
    if (!field) return;
    const prop = target.dataset.applyProp;
    if (prop === 'required') {
      field.required = target.checked;
      if (target.checked) {
        field.enabled = true;
        const enCb = card.querySelector('[data-apply-prop="enabled"]');
        if (enCb && !enCb.checked) enCb.checked = true;
      }
    } else if (prop === 'enabled') {
      field.enabled = target.checked;
      if (!target.checked) {
        field.required = false;
        const reqCb = card.querySelector('[data-apply-prop="required"]');
        if (reqCb) reqCb.checked = false;
      }
    } else if (prop === 'type' && !field.system) {
      field.type = target.value;
      if (['dropdown', 'radio', 'checkbox'].includes(field.type) && !field.options?.length) {
        field.options = ['Option 1', 'Option 2'];
      }
      renderRecruitApplyFieldsTab(host, ctx);
    }
  });

  root.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    if (event.target.matches('[data-apply-new-opt]')) {
      event.preventDefault();
      event.target.closest('.schema-add-bar')?.querySelector('[data-apply-add-opt]')?.click();
    } else if (event.target.id === 'apply-new-label') {
      event.preventDefault();
      $('#apply-add-custom', root)?.click();
    }
  });

  root.addEventListener('click', async event => {
    const btn = event.target.closest('button');
    if (!btn) return;
    const card = btn.closest('[data-apply-idx]');
    const idx = card ? Number(card.dataset.applyIdx) : -1;

    if (btn.dataset.applyMove !== undefined && idx >= 0) {
      syncRecruitApplyDraftFromDom(host);
      const target = idx + Number(btn.dataset.applyMove);
      if (target < 0 || target >= recruitDraftApply.fields.length) return;
      [recruitDraftApply.fields[idx], recruitDraftApply.fields[target]] = [recruitDraftApply.fields[target], recruitDraftApply.fields[idx]];
      renderRecruitApplyFieldsTab(host, ctx);
      return;
    }
    if (btn.hasAttribute('data-apply-del') && idx >= 0) {
      syncRecruitApplyDraftFromDom(host);
      recruitDraftApply.fields.splice(idx, 1);
      renderRecruitApplyFieldsTab(host, ctx);
      return;
    }
    if (btn.hasAttribute('data-apply-add-opt') && idx >= 0) {
      syncRecruitApplyDraftFromDom(host);
      const input = card.querySelector('[data-apply-new-opt]');
      const val = input?.value.trim() || '';
      if (!val) return;
      if (!recruitDraftApply.fields[idx].options.includes(val)) {
        recruitDraftApply.fields[idx].options.push(val);
      }
      renderRecruitApplyFieldsTab(host, ctx);
      return;
    }
    if (btn.dataset.applyDelOpt !== undefined && idx >= 0) {
      syncRecruitApplyDraftFromDom(host);
      recruitDraftApply.fields[idx].options.splice(Number(btn.dataset.applyDelOpt), 1);
      renderRecruitApplyFieldsTab(host, ctx);
      return;
    }
    if (btn.id === 'apply-add-custom') {
      syncRecruitApplyDraftFromDom(host);
      const labelInput = $('#apply-new-label', root);
      const typeSelect = $('#apply-new-type', root);
      const label = labelInput.value.trim();
      if (!label) {
        ctx.say('Enter a field label first.');
        labelInput.focus();
        return;
      }
      const type = typeSelect.value;
      recruitDraftApply.fields.push({
        id: `custom_${Date.now().toString(36)}`,
        label,
        type,
        required: false,
        enabled: true,
        system: false,
        placeholder: '',
        options: ['dropdown', 'radio', 'checkbox'].includes(type) ? ['Option 1', 'Option 2'] : []
      });
      renderRecruitApplyFieldsTab(host, ctx);
      return;
    }
    if (btn.id === 'apply-reset-btn') {
      recruitDraftApply = normalizeApplySchema(DEFAULT_APPLY_SCHEMA);
      renderRecruitApplyFieldsTab(host, ctx);
      ctx.say('Reset /apply draft to defaults (unsaved).');
      return;
    }
    if (btn.id === 'apply-save-btn') {
      syncRecruitApplyDraftFromDom(host);
      btn.disabled = true;
      btn.textContent = 'Saving…';
      try {
        await ctx.persistRecruitApplySchema(recruitDraftApply);
        recruitDraftApply = structuredClone(ctx.getRecruitApplySchema());
        lastSyncedConfigRevision = ctx.getRecruitConfigRevision ? ctx.getRecruitConfigRevision() : lastSyncedConfigRevision;
        renderRecruitApplyFieldsTab(host, ctx);
        ctx.say('/apply field configuration saved.');
      } catch (error) {
        ctx.say(formatAppError(error, 'Failed to save /apply field configuration.'));
      } finally {
        btn.disabled = false;
        btn.textContent = 'Save Changes';
      }
    }
  });
}

function syncRecruitFormDraftFromDom(host) {
  if (!recruitDraftForm) return;
  const posInputs = $$('.schema-pos-input[data-pos-list="positions"]', host);
  if (posInputs.length) {
    recruitDraftForm.positions = posInputs.map(el => el.value.trim()).filter(Boolean);
  }
  const srcInputs = $$('.schema-pos-input[data-pos-list="infoSources"]', host);
  if (srcInputs.length) {
    recruitDraftForm.infoSources = srcInputs.map(el => el.value.trim()).filter(Boolean);
  }
  const consentEl = $('#form-consent-text', host);
  if (consentEl) {
    recruitDraftForm.consentText = consentEl.value.trim() || DEFAULT_STAGE2_SCHEMA.consentText;
  }

  const secObj = recruitDraftForm.sections[recruitActiveFormSecTab];
  if (secObj) {
    const titleEl = $('#form-sec-title', host);
    if (titleEl) secObj.title = titleEl.value.trim() || secObj.title;
    const secEnabledEl = $('#form-sec-enabled', host);
    if (secEnabledEl) {
      secObj.enabled = MANDATORY_STAGE2_SECTIONS.has(recruitActiveFormSecTab) ? true : secEnabledEl.checked;
    }

    $$('.schema-field-card[data-f2-idx]', host).forEach(card => {
      const idx = Number(card.dataset.f2Idx);
      const field = secObj.fields[idx];
      if (!field) return;

      const labelEl = card.querySelector('[data-f2-prop="label"]');
      if (labelEl) field.label = labelEl.value.trim() || field.label;

      const phEl = card.querySelector('[data-f2-prop="placeholder"]');
      if (phEl) field.placeholder = phEl.value.trim();

      if (!field.system) {
        const typeEl = card.querySelector('[data-f2-prop="type"]');
        if (typeEl && FORM_CUSTOM_FIELD_TYPES.some(t => t.value === typeEl.value)) {
          field.type = typeEl.value;
        }
      }

      const reqEl = card.querySelector('[data-f2-prop="required"]');
      const enEl = card.querySelector('[data-f2-prop="enabled"]');
      const wideEl = card.querySelector('[data-f2-prop="wide"]');

      if (MANDATORY_STAGE2_FIELDS.has(field.name)) {
        field.enabled = true;
        field.required = true;
      } else {
        if (enEl) field.enabled = enEl.checked;
        if (reqEl) {
          field.required = (RECRUIT_FORM_GROUP_SYSTEM_TYPES.has(field.type) || !field.enabled) ? false : reqEl.checked;
        }
      }
      if (wideEl) field.wide = wideEl.checked;

      const optInputs = card.querySelectorAll('.schema-f2-option-input');
      if (optInputs.length || RECRUIT_FORM_CHOICE_TYPES.has(field.type)) {
        field.options = [...optInputs].map(el => el.value.trim()).filter(Boolean);
      }
    });
  }
}

function renderRecruitFormFieldsTab(host, ctx) {
  if (!recruitDraftForm) recruitDraftForm = structuredClone(ctx.getRecruitFormSchema());
  if (!STAGE2_SECTION_META.some(m => m.id === recruitActiveFormSecTab)) {
    recruitActiveFormSecTab = 'personal';
  }
  const activeMeta = STAGE2_SECTION_META.find(m => m.id === recruitActiveFormSecTab);
  const currentSec = recruitDraftForm.sections[recruitActiveFormSecTab] || { title: activeMeta.defaultTitle, enabled: true, fields: [] };
  const mandatorySec = MANDATORY_STAGE2_SECTIONS.has(recruitActiveFormSecTab);
  const recruitOcrEnabled = Boolean(ctx.getRecruitOcrEnabled());
  const recruitTemplateError = ctx.getRecruitTemplateError();

  const positionsRows = recruitDraftForm.positions.map((pos, idx) => `
    <div class="schema-pos-row">
      <span class="schema-order-num">${idx + 1}</span>
      <input class="input schema-pos-input" data-pos-list="positions" data-pos-idx="${idx}" value="${esc(pos)}" placeholder="Position name">
      <div class="schema-row-btns">
        <button type="button" class="icon-btn" data-pos-move="positions:${idx}:-1" ${idx === 0 ? 'disabled' : ''} title="Move Up">↑</button>
        <button type="button" class="icon-btn" data-pos-move="positions:${idx}:1" ${idx === recruitDraftForm.positions.length - 1 ? 'disabled' : ''} title="Move Down">↓</button>
        <button type="button" class="icon-btn danger-action" data-pos-del="positions:${idx}" ${recruitDraftForm.positions.length <= 1 ? 'disabled' : ''}>&times;</button>
      </div>
    </div>
  `).join('');

  const sourceRows = recruitDraftForm.infoSources.map((src, idx) => `
    <div class="schema-pos-row">
      <span class="schema-order-num">${idx + 1}</span>
      <input class="input schema-pos-input" data-pos-list="infoSources" data-pos-idx="${idx}" value="${esc(src)}" placeholder="Information source">
      <div class="schema-row-btns">
        <button type="button" class="icon-btn" data-pos-move="infoSources:${idx}:-1" ${idx === 0 ? 'disabled' : ''} title="Move Up">↑</button>
        <button type="button" class="icon-btn" data-pos-move="infoSources:${idx}:1" ${idx === recruitDraftForm.infoSources.length - 1 ? 'disabled' : ''} title="Move Down">↓</button>
        <button type="button" class="icon-btn danger-action" data-pos-del="infoSources:${idx}" ${recruitDraftForm.infoSources.length <= 1 ? 'disabled' : ''}>&times;</button>
      </div>
    </div>
  `).join('');

  const stepOrderHtml = RECRUIT_STEP_GROUP_TITLES.map(({ step, title }) => {
    const order = recruitDraftForm.stepSectionOrder?.[step] || STEP_SECTION_DEFAULTS[step] || [];
    const items = order.map((secId, idx) => {
      const meta = STAGE2_SECTION_META.find(m => m.id === secId);
      const sec = recruitDraftForm.sections?.[secId];
      const secOn = MANDATORY_STAGE2_SECTIONS.has(secId) || sec?.enabled !== false;
      return `
        <div class="schema-pos-row">
          <span class="schema-order-num">${idx + 1}</span>
          <span class="schema-step-sec-label">
            <b>${esc(meta?.code || '')} · ${esc(sec?.title || meta?.defaultTitle || secId)}</b>
            ${secOn ? '' : '<span class="schema-sec-off-tag">Hidden</span>'}
          </span>
          <div class="schema-row-btns">
            <button type="button" class="icon-btn" data-step-move-sec="${step}:${idx}:-1" ${idx === 0 ? 'disabled' : ''} title="Move Up">↑</button>
            <button type="button" class="icon-btn" data-step-move-sec="${step}:${idx}:1" ${idx === order.length - 1 ? 'disabled' : ''} title="Move Down">↓</button>
          </div>
        </div>
      `;
    }).join('');
    return `
      <div class="schema-step-order-card">
        <div class="schema-step-order-title">${esc(title)}</div>
        <div class="schema-pos-list">${items}</div>
      </div>
    `;
  }).join('');

  const sectionTabsHtml = STAGE2_SECTION_META.map(meta => {
    const sec = recruitDraftForm.sections?.[meta.id];
    const secOn = MANDATORY_STAGE2_SECTIONS.has(meta.id) || sec?.enabled !== false;
    const isActive = recruitActiveFormSecTab === meta.id;
    return `
      <button type="button" class="schema-section-tab ${isActive ? 'active' : ''} ${secOn ? '' : 'is-off'}" data-f2-tab="${esc(meta.id)}">
        ${esc(meta.code)} · ${esc(sec?.title || meta.defaultTitle)}
      </button>
    `;
  }).join('');

  const fieldsHtml = currentSec.fields.map((field, idx) => {
    const mandatoryField = MANDATORY_STAGE2_FIELDS.has(field.name);
    const isGroupSystem = RECRUIT_FORM_GROUP_SYSTEM_TYPES.has(field.type);
    const hasOptions = RECRUIT_FORM_CHOICE_TYPES.has(field.type);
    const hidePlaceholder = RECRUIT_FORM_NO_PH_TYPES.has(field.type);
    const typeControl = field.system
      ? `<input class="input" value="${esc(RECRUIT_FORM_TYPE_LABELS[field.type] || field.type)}" disabled>`
      : `<select class="select" data-f2-prop="type">
          ${RECRUIT_FORM_FIELD_TYPE_OPTIONS.map(t => `<option value="${esc(t.value)}" ${field.type === t.value ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}
        </select>`;

    return `
      <div class="schema-field-card" data-f2-idx="${idx}">
        <div class="schema-field-top">
          <div class="schema-field-ident">
            <span class="schema-order-num">#${idx + 1}</span>
            <span class="schema-field-badge ${field.system ? '' : 'custom'}">${field.system ? 'System' : 'Custom'}</span>
            ${mandatoryField ? '<span class="schema-field-lock">Core Required</span>' : ''}
          </div>
          <div class="schema-row-btns">
            <button type="button" class="icon-btn" data-f2-move="-1" ${idx === 0 ? 'disabled' : ''} title="Move Up">↑</button>
            <button type="button" class="icon-btn" data-f2-move="1" ${idx === currentSec.fields.length - 1 ? 'disabled' : ''} title="Move Down">↓</button>
            ${field.system ? '' : '<button type="button" class="icon-btn danger-action" data-f2-del>Delete</button>'}
          </div>
        </div>

        <div class="schema-field-grid ${hidePlaceholder ? 'schema-field-grid-3' : ''}">
          <div class="v-field">
            <label>Field Label (Shown to Indonesian Candidate)</label>
            <input class="input" data-f2-prop="label" value="${esc(field.label)}">
          </div>
          ${hidePlaceholder ? '' : `
            <div class="v-field">
              <label>Placeholder</label>
              <input class="input" data-f2-prop="placeholder" value="${esc(field.placeholder || '')}">
            </div>
          `}
          <div class="v-field">
            <label>Input Type</label>
            ${typeControl}
          </div>
          <div class="schema-check-group">
            ${isGroupSystem ? '' : `<label><input type="checkbox" data-f2-prop="required" ${field.required === true ? 'checked' : ''} ${mandatoryField ? 'disabled' : ''}> Required</label>`}
            <label><input type="checkbox" data-f2-prop="enabled" ${field.enabled !== false ? 'checked' : ''} ${mandatoryField ? 'disabled' : ''}> Visible</label>
            ${isGroupSystem ? '' : `<label><input type="checkbox" data-f2-prop="wide" ${field.wide === true ? 'checked' : ''}> Full Width</label>`}
          </div>
        </div>

        ${hasOptions ? `
          <div class="schema-options-wrap">
            <span class="schema-options-label">Choice Options (${esc(field.label)})</span>
            <div class="schema-option-chips">
              ${(field.options || []).map((opt, optIdx) => `
                <div class="schema-option-item">
                  <input class="input schema-f2-option-input" data-f2-opt-idx="${optIdx}" value="${esc(opt)}" placeholder="Option label">
                  <button type="button" class="q-option-del" data-f2-del-opt="${optIdx}" aria-label="Remove option">&times;</button>
                </div>
              `).join('')}
            </div>
            <div class="schema-add-bar" style="margin-bottom:0">
              <input class="input" data-f2-new-opt placeholder="Add new option...">
              <button type="button" class="btn btn-secondary btn-xs" data-f2-add-opt>+ Add</button>
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }).join('');

  host.innerHTML = `
    <div id="form-tab-root">
      <div class="vacancy-toolbar">
        <div class="vacancy-toolbar-meta">
          <h2>/form Stage 2 Sections, Positions, OCR &amp; Master HTML</h2>
          <span class="vacancy-count">${recruitDraftForm.positions.length} position(s) · ${STAGE2_SECTION_META.length} sections</span>
        </div>
        <div class="vacancy-toolbar-actions">
          <button type="button" class="btn btn-secondary" id="form-reset-btn">Reset Default</button>
          <button type="button" class="btn btn-primary" id="form-save-btn">Save Changes</button>
        </div>
      </div>

      <section class="panel settings-panel" style="margin-bottom:16px">
        <div class="settings-row">
          <div>
            <h3 class="settings-title">ID Card Scanning (OCR)</h3>
            <p class="settings-sub">Enable automatic ID card scanning for the Stage 2 (/form) candidate application form.</p>
          </div>
          <label class="settings-toggle" for="ocr-feature-toggle">
            <span id="ocr-feature-label">${recruitOcrEnabled ? 'Enabled' : 'Disabled'}</span>
            <input id="ocr-feature-toggle" type="checkbox" ${recruitOcrEnabled ? 'checked' : ''}>
          </label>
        </div>
      </section>

      <div class="schema-grid-2">
        <div class="schema-panel">
          <div class="schema-panel-head">
            <div>
              <h3>/form Position Dropdown (Open Positions)</h3>
              <span class="schema-panel-meta">Shared across /form, Invited Candidates, Lead Edit &amp; Candidate Duplication</span>
            </div>
            <span class="schema-panel-meta">${recruitDraftForm.positions.length} options</span>
          </div>
          <div class="schema-add-bar">
            <input id="new-form-pos-input" class="input" placeholder="Add new /form position...">
            <button type="button" class="btn btn-secondary btn-xs" id="add-form-pos-btn">+ Add</button>
          </div>
          <div class="schema-pos-list">${positionsRows}</div>
        </div>

        <div class="schema-panel">
          <div class="schema-panel-head">
            <h3>/form Information Sources</h3>
            <span class="schema-panel-meta">${recruitDraftForm.infoSources.length} sources</span>
          </div>
          <div class="schema-add-bar">
            <input id="new-form-src-input" class="input" placeholder="Add new information source...">
            <button type="button" class="btn btn-secondary btn-xs" id="add-form-src-btn">+ Add</button>
          </div>
          <div class="schema-pos-list">${sourceRows}</div>
        </div>
      </div>

      <div class="schema-panel">
        <div class="schema-panel-head">
          <h3>Step Section Ordering &amp; Final Statement</h3>
          <span class="schema-panel-meta">Steps with no visible sections are automatically skipped on /form</span>
        </div>
        <div class="schema-step-order-grid">${stepOrderHtml}</div>
        <div class="v-field" style="margin-top:14px">
          <label for="form-consent-text">Candidate Declaration Statement (Final Step · J)</label>
          <input id="form-consent-text" class="input" value="${esc(recruitDraftForm.consentText || DEFAULT_STAGE2_SCHEMA.consentText)}">
        </div>
      </div>

      <div class="schema-panel">
        <div class="schema-panel-head">
          <h3>Sections &amp; Field Ordering (/form)</h3>
          <span class="schema-panel-meta">${esc(activeMeta.stepLabel)} · ${currentSec.fields.filter(f => f.enabled !== false).length} visible</span>
        </div>

        <div class="schema-section-tabs" role="tablist">${sectionTabsHtml}</div>

        <div class="schema-section-settings">
          <div class="v-field">
            <label for="form-sec-title">Section Heading (${esc(activeMeta.code)})</label>
            <input id="form-sec-title" class="input" value="${esc(currentSec.title || activeMeta.defaultTitle)}">
          </div>
          <label class="schema-section-toggle">
            <input type="checkbox" id="form-sec-enabled" ${mandatorySec || currentSec.enabled !== false ? 'checked' : ''} ${mandatorySec ? 'disabled' : ''}>
            <span>${mandatorySec ? 'Core Required Section' : 'Show This Section on /form'}</span>
          </label>
        </div>

        <div class="schema-field-list">${fieldsHtml}</div>

        <div class="schema-options-wrap" style="margin-top:14px">
          <span class="schema-options-label">Add Custom Field to Section ${esc(activeMeta.code)} · ${esc(currentSec.title)}</span>
          <div class="schema-add-bar" style="margin-bottom:0">
            <input id="form-new-field-label" class="input" placeholder="Example: Nomor SIM / Pengalaman Organisasi">
            <select id="form-new-field-type" class="select" style="max-width:210px">
              ${RECRUIT_FORM_FIELD_TYPE_OPTIONS.map(t => `<option value="${esc(t.value)}">${esc(t.label)}</option>`).join('')}
            </select>
            <button type="button" class="btn btn-secondary" id="form-add-custom-field">+ Add Field</button>
          </div>
        </div>
      </div>

      <div id="form-template-slot" style="margin-top:16px">
        ${ctx.templateManagerHtml(recruitTemplateError)}
      </div>
    </div>
  `;

  const root = $('#form-tab-root', host);
  if (!root) return;

  $('#ocr-feature-toggle', root)?.addEventListener('change', async event => {
    const value = event.target.checked;
    const labelEl = $('#ocr-feature-label', root);
    if (ctx.isDemoMode || !ctx.supabase) {
      ctx.setRecruitOcrEnabled(value);
      ctx.writeDemoRecruitmentStore({ ktp_ocr_enabled: value });
      if (labelEl) labelEl.textContent = value ? 'Enabled' : 'Disabled';
      ctx.say(value ? 'OCR enabled.' : 'OCR disabled.');
      return;
    }
    const { error: upsertErr } = await savePortalSettingsBatch(ctx.supabase, { key: 'ktp_ocr_enabled', value });
    if (upsertErr) {
      event.target.checked = !value;
      ctx.say(formatAppError(upsertErr, 'Gagal menyimpan pengaturan OCR.'));
      return;
    }
    ctx.setRecruitOcrEnabled(value);
    if (labelEl) labelEl.textContent = value ? 'Enabled' : 'Disabled';
    ctx.say(value ? 'OCR enabled.' : 'OCR disabled.');
  });

  ctx.bindTemplateManager(Boolean(recruitTemplateError), async () => {
    const err = await ctx.loadPrintTemplates().catch(e => e);
    ctx.setRecruitTemplateError(err || null);
    renderRecruitFormFieldsTab(host, ctx);
  });

  root.addEventListener('input', event => {
    const target = event.target;
    if (target.id === 'form-consent-text') {
      recruitDraftForm.consentText = target.value;
      return;
    }
    if (target.id === 'form-sec-title') {
      currentSec.title = target.value;
      return;
    }
    if (target.dataset.posList && target.dataset.posIdx !== undefined) {
      recruitDraftForm[target.dataset.posList][Number(target.dataset.posIdx)] = target.value;
      return;
    }
    const card = target.closest('[data-f2-idx]');
    if (!card) return;
    const field = currentSec.fields[Number(card.dataset.f2Idx)];
    if (!field) return;
    const prop = target.dataset.f2Prop;
    if (prop === 'label') field.label = target.value;
    else if (prop === 'placeholder') field.placeholder = target.value;
    else if (target.dataset.f2OptIdx !== undefined) {
      field.options[Number(target.dataset.f2OptIdx)] = target.value;
    }
  });

  root.addEventListener('change', event => {
    const target = event.target;
    if (target.id === 'form-sec-enabled') {
      syncRecruitFormDraftFromDom(host);
      renderRecruitFormFieldsTab(host, ctx);
      return;
    }
    const card = target.closest('[data-f2-idx]');
    if (!card) return;
    const field = currentSec.fields[Number(card.dataset.f2Idx)];
    if (!field) return;
    const prop = target.dataset.f2Prop;
    if (prop === 'required') {
      field.required = target.checked;
      if (target.checked) {
        field.enabled = true;
        const enCb = card.querySelector('[data-f2-prop="enabled"]');
        if (enCb && !enCb.checked) enCb.checked = true;
      }
    } else if (prop === 'enabled') {
      field.enabled = target.checked;
      if (!target.checked) {
        field.required = false;
        const reqCb = card.querySelector('[data-f2-prop="required"]');
        if (reqCb) reqCb.checked = false;
      }
    } else if (prop === 'wide') {
      field.wide = target.checked;
    } else if (prop === 'type' && !field.system) {
      field.type = target.value;
      if (RECRUIT_FORM_CHOICE_TYPES.has(field.type) && !field.options?.length) {
        field.options = ['Option 1', 'Option 2'];
      }
      renderRecruitFormFieldsTab(host, ctx);
    }
  });

  root.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    if (event.target.id === 'new-form-pos-input') {
      event.preventDefault();
      $('#add-form-pos-btn', root)?.click();
    } else if (event.target.id === 'new-form-src-input') {
      event.preventDefault();
      $('#add-form-src-btn', root)?.click();
    } else if (event.target.matches('[data-f2-new-opt]')) {
      event.preventDefault();
      event.target.closest('.schema-add-bar')?.querySelector('[data-f2-add-opt]')?.click();
    } else if (event.target.id === 'form-new-field-label') {
      event.preventDefault();
      $('#form-add-custom-field', root)?.click();
    }
  });

  root.addEventListener('click', async event => {
    const btn = event.target.closest('button');
    if (!btn) return;
    if (btn.closest('#form-template-slot')) return;

    if (btn.id === 'add-form-pos-btn') {
      syncRecruitFormDraftFromDom(host);
      const input = $('#new-form-pos-input', root);
      const name = input.value.trim();
      if (!name) return;
      if (recruitDraftForm.positions.some(p => p.toLowerCase() === name.toLowerCase())) {
        ctx.say(`Position "${name}" already exists.`);
        return;
      }
      recruitDraftForm.positions.push(name);
      renderRecruitFormFieldsTab(host, ctx);
      return;
    }
    if (btn.id === 'add-form-src-btn') {
      syncRecruitFormDraftFromDom(host);
      const input = $('#new-form-src-input', root);
      const name = input.value.trim();
      if (!name) return;
      if (recruitDraftForm.infoSources.some(s => s.toLowerCase() === name.toLowerCase())) {
        ctx.say(`Source "${name}" already exists.`);
        return;
      }
      recruitDraftForm.infoSources.push(name);
      renderRecruitFormFieldsTab(host, ctx);
      return;
    }
    if (btn.dataset.posMove) {
      syncRecruitFormDraftFromDom(host);
      const [listName, rawIdx, rawDelta] = btn.dataset.posMove.split(':');
      const idx = Number(rawIdx);
      const target = idx + Number(rawDelta);
      const arr = recruitDraftForm[listName];
      if (!Array.isArray(arr) || target < 0 || target >= arr.length) return;
      [arr[idx], arr[target]] = [arr[target], arr[idx]];
      renderRecruitFormFieldsTab(host, ctx);
      return;
    }
    if (btn.dataset.posDel) {
      syncRecruitFormDraftFromDom(host);
      const [listName, rawIdx] = btn.dataset.posDel.split(':');
      const idx = Number(rawIdx);
      const arr = recruitDraftForm[listName];
      if (!Array.isArray(arr) || arr.length <= 1) return;
      arr.splice(idx, 1);
      renderRecruitFormFieldsTab(host, ctx);
      return;
    }
    if (btn.dataset.stepMoveSec) {
      syncRecruitFormDraftFromDom(host);
      const [rawStep, rawIdx, rawDelta] = btn.dataset.stepMoveSec.split(':');
      const step = Number(rawStep);
      const idx = Number(rawIdx);
      const target = idx + Number(rawDelta);
      const order = recruitDraftForm.stepSectionOrder?.[step];
      if (!Array.isArray(order) || target < 0 || target >= order.length) return;
      [order[idx], order[target]] = [order[target], order[idx]];
      if (step === 0) recruitDraftForm.step0SectionOrder = [...order];
      renderRecruitFormFieldsTab(host, ctx);
      return;
    }
    if (btn.dataset.f2Tab) {
      syncRecruitFormDraftFromDom(host);
      recruitActiveFormSecTab = btn.dataset.f2Tab;
      renderRecruitFormFieldsTab(host, ctx);
      return;
    }

    const card = btn.closest('[data-f2-idx]');
    const idx = card ? Number(card.dataset.f2Idx) : -1;

    if (btn.dataset.f2Move !== undefined && idx >= 0) {
      syncRecruitFormDraftFromDom(host);
      const target = idx + Number(btn.dataset.f2Move);
      const list = recruitDraftForm.sections[recruitActiveFormSecTab].fields;
      if (target < 0 || target >= list.length) return;
      [list[idx], list[target]] = [list[target], list[idx]];
      renderRecruitFormFieldsTab(host, ctx);
      return;
    }
    if (btn.hasAttribute('data-f2-del') && idx >= 0) {
      syncRecruitFormDraftFromDom(host);
      recruitDraftForm.sections[recruitActiveFormSecTab].fields.splice(idx, 1);
      renderRecruitFormFieldsTab(host, ctx);
      return;
    }
    if (btn.hasAttribute('data-f2-add-opt') && idx >= 0) {
      syncRecruitFormDraftFromDom(host);
      const input = card.querySelector('[data-f2-new-opt]');
      const val = input?.value.trim() || '';
      if (!val) return;
      const field = recruitDraftForm.sections[recruitActiveFormSecTab].fields[idx];
      if (!Array.isArray(field.options)) field.options = [];
      if (!field.options.includes(val)) field.options.push(val);
      renderRecruitFormFieldsTab(host, ctx);
      return;
    }
    if (btn.dataset.f2DelOpt !== undefined && idx >= 0) {
      syncRecruitFormDraftFromDom(host);
      recruitDraftForm.sections[recruitActiveFormSecTab].fields[idx].options.splice(Number(btn.dataset.f2DelOpt), 1);
      renderRecruitFormFieldsTab(host, ctx);
      return;
    }
    if (btn.id === 'form-add-custom-field') {
      syncRecruitFormDraftFromDom(host);
      const labelInput = $('#form-new-field-label', root);
      const typeSelect = $('#form-new-field-type', root);
      const label = labelInput.value.trim();
      if (!label) {
        ctx.say('Enter a field label first.');
        labelInput.focus();
        return;
      }
      const type = typeSelect.value;
      recruitDraftForm.sections[recruitActiveFormSecTab].fields.push({
        name: `custom_${Date.now().toString(36)}`,
        label,
        placeholder: '',
        type,
        required: false,
        enabled: true,
        system: false,
        wide: type === 'textarea' || type === 'radio' || type === 'checkbox',
        options: RECRUIT_FORM_CHOICE_TYPES.has(type) ? ['Option 1', 'Option 2'] : []
      });
      renderRecruitFormFieldsTab(host, ctx);
      return;
    }
    if (btn.id === 'form-reset-btn') {
      recruitDraftForm = normalizeStage2Schema(DEFAULT_STAGE2_SCHEMA);
      renderRecruitFormFieldsTab(host, ctx);
      ctx.say('Reset /form draft to defaults (unsaved).');
      return;
    }
    if (btn.id === 'form-save-btn') {
      syncRecruitFormDraftFromDom(host);
      btn.disabled = true;
      btn.textContent = 'Saving…';
      try {
        await ctx.persistRecruitFormSchema(recruitDraftForm);
        recruitDraftForm = structuredClone(ctx.getRecruitFormSchema());
        lastSyncedConfigRevision = ctx.getRecruitConfigRevision ? ctx.getRecruitConfigRevision() : lastSyncedConfigRevision;
        renderRecruitFormFieldsTab(host, ctx);
        ctx.say('/form schema configuration saved.');
      } catch (error) {
        ctx.say(formatAppError(error, 'Failed to save /form schema configuration.'));
      } finally {
        btn.disabled = false;
        btn.textContent = 'Save Changes';
      }
    }
  });
}

async function renderRecruitMapPinsTab(host, ctx) {
  const {
    DEFAULT_PERMANENT_MAP_PINS,
    resolvePermanentMapPins,
    formatGeoCoordInput,
    parseGeoCoord
  } = await ctx.loadLeadMapModule();
  if (!document.body.contains(host) || ctx.getRecruitActiveTab() !== 'map-pins') return;

  if (!Array.isArray(recruitDraftMapPins)) {
    recruitDraftMapPins = resolvePermanentMapPins(ctx.getRecruitPermanentMapPins() || DEFAULT_PERMANENT_MAP_PINS);
  }

  const syncDraftFromDom = () => {
    const cards = $$('.map-pin-config-card[data-pin-idx]', host);
    cards.forEach(card => {
      const idx = Number(card.dataset.pinIdx);
      const target = recruitDraftMapPins[idx];
      if (!target) return;
      target.name = card.querySelector('[data-pin-prop="name"]')?.value ?? target.name;
      target.latRaw = card.querySelector('[data-pin-prop="lat"]')?.value ?? target.latRaw;
      target.lngRaw = card.querySelector('[data-pin-prop="lng"]')?.value ?? target.lngRaw;
      target.active = Boolean(card.querySelector('[data-pin-prop="active"]')?.checked);
    });
  };

  const rowsHtml = recruitDraftMapPins.length
    ? recruitDraftMapPins.map((pin, idx) => {
        const latText = pin.latRaw !== undefined ? String(pin.latRaw) : formatGeoCoordInput(pin.lat);
        const lngText = pin.lngRaw !== undefined ? String(pin.lngRaw) : formatGeoCoordInput(pin.lng);
        return `
          <div class="schema-field-card map-pin-config-card" data-pin-idx="${idx}">
            <div class="schema-field-top">
              <div class="schema-field-ident">
                <span class="schema-order-num">#${idx + 1}</span>
                <span class="schema-field-badge">Pin Permanen</span>
              </div>
              <div class="schema-row-btns">
                <button type="button" class="icon-btn danger-action" data-pin-del="${idx}">Hapus</button>
              </div>
            </div>
            <div class="map-pin-config-grid">
              <div class="v-field">
                <label>Nama Pin / Kantor *</label>
                <input class="input" data-pin-prop="name" value="${esc(pin.name || '')}" placeholder="Contoh: Kantor Pasuruan">
              </div>
              <div class="v-field">
                <label>Lintang *</label>
                <input class="input" data-pin-prop="lat" value="${esc(latText)}" placeholder="-7,622228">
              </div>
              <div class="v-field">
                <label>Bujur *</label>
                <input class="input" data-pin-prop="lng" value="${esc(lngText)}" placeholder="112,709341">
              </div>
              <label class="schema-section-toggle map-pin-active-toggle">
                <input type="checkbox" data-pin-prop="active" ${pin.active !== false ? 'checked' : ''}>
                <span>Tampilkan Permanen di Leads Map</span>
              </label>
            </div>
          </div>
        `;
      }).join('')
    : '<div class="leads-map-empty-side">Belum ada pin kantor permanen. Klik "+ Tambah Pin" atau "Reset Default" untuk memunculkan Kantor Pasuruan &amp; Kantor Surabaya.</div>';

  host.innerHTML = `
    <div id="map-pins-tab-root">
      <div class="vacancy-toolbar">
        <div class="vacancy-toolbar-meta">
          <h2>Permanent Office Pins (Leads Map)</h2>
          <span class="vacancy-count">${recruitDraftMapPins.filter(p => p.active !== false).length} aktif · tampil permanen di Lead Register &raquo; Leads Map</span>
        </div>
        <div class="vacancy-toolbar-actions">
          <button type="button" class="btn btn-secondary" id="map-pins-add-btn">+ Tambah Pin</button>
          <button type="button" class="btn btn-secondary" id="map-pins-reset-btn">Reset Default</button>
          <button type="button" class="btn btn-primary" id="map-pins-save-btn">Save Changes</button>
        </div>
      </div>

      <section class="schema-panel">
        <div class="schema-panel-head">
          <div>
            <h3>Daftar Pin Lokasi Permanen</h3>
            <span class="schema-panel-meta">Koordinat Lintang &amp; Bujur fleksibel (mendukung format koma <code>-7,622228</code> maupun titik <code>-7.622228</code>).</span>
          </div>
        </div>
        <div class="schema-field-list">${rowsHtml}</div>
      </section>
    </div>
  `;

  const root = $('#map-pins-tab-root', host);
  if (!root) return;

  root.addEventListener('click', async event => {
    const delBtn = event.target.closest('[data-pin-del]');
    if (delBtn) {
      syncDraftFromDom();
      const idx = Number(delBtn.dataset.pinDel);
      recruitDraftMapPins.splice(idx, 1);
      await renderRecruitMapPinsTab(host, ctx);
      return;
    }

    const btn = event.target.closest('button');
    if (!btn) return;

    if (btn.id === 'map-pins-add-btn') {
      syncDraftFromDom();
      recruitDraftMapPins.push({
        id: `pin-${Date.now().toString(36)}`,
        name: '',
        latRaw: '',
        lngRaw: '',
        active: true
      });
      await renderRecruitMapPinsTab(host, ctx);
      return;
    }

    if (btn.id === 'map-pins-reset-btn') {
      recruitDraftMapPins = DEFAULT_PERMANENT_MAP_PINS.map(pin => ({ ...pin }));
      await renderRecruitMapPinsTab(host, ctx);
      ctx.say('Reset draft pin permanen ke default (Kantor Pasuruan & Kantor Surabaya). Klik Save Changes untuk menyimpan.');
      return;
    }

    if (btn.id === 'map-pins-save-btn') {
      syncDraftFromDom();
      const validated = [];
      for (let i = 0; i < recruitDraftMapPins.length; i += 1) {
        const raw = recruitDraftMapPins[i];
        const name = String(raw.name || '').trim();
        const lat = parseGeoCoord(raw.latRaw !== undefined ? raw.latRaw : raw.lat);
        const lng = parseGeoCoord(raw.lngRaw !== undefined ? raw.lngRaw : raw.lng);
        if (!name) {
          ctx.say(`Pin #${i + 1}: Nama Pin / Kantor wajib diisi.`);
          return;
        }
        if (lat === null || lat < -90 || lat > 90) {
          ctx.say(`Pin "${name}": Lintang tidak valid (rentang -90 s/d 90, contoh -7,622228).`);
          return;
        }
        if (lng === null || lng < -180 || lng > 180) {
          ctx.say(`Pin "${name}": Bujur tidak valid (rentang -180 s/d 180, contoh 112,709341).`);
          return;
        }
        validated.push({
          id: raw.id || '',
          name,
          lat,
          lng,
          active: raw.active !== false
        });
      }

      btn.disabled = true;
      btn.textContent = 'Saving…';
      try {
        await ctx.persistRecruitPermanentMapPins(validated);
        recruitDraftMapPins = structuredClone(ctx.getRecruitPermanentMapPins());
        lastSyncedConfigRevision = ctx.getRecruitConfigRevision ? ctx.getRecruitConfigRevision() : lastSyncedConfigRevision;
        await renderRecruitMapPinsTab(host, ctx);
        ctx.say('Pin permanen Leads Map berhasil disimpan.');
      } catch (error) {
        ctx.say(formatAppError(error, 'Gagal menyimpan pin permanen Leads Map.'));
      } finally {
        btn.disabled = false;
        btn.textContent = 'Save Changes';
      }
    }
  });
}

async function renderRecruitTabBody(ctx) {
  const host = $('#recruit-tab-host', ctx.content);
  if (!host) return;
  const activeTab = ctx.getRecruitActiveTab();
  if (activeTab === 'apply-fields') {
    renderRecruitApplyFieldsTab(host, ctx);
  } else if (activeTab === 'apply-scoring') {
    const vacMod = await loadRecruitVacanciesModule();
    if (!document.body.contains(host) || ctx.getRecruitActiveTab() !== 'apply-scoring') return;
    vacMod.renderRecruitVacanciesTab(host, {
      ...ctx,
      getRecruitBrandFilter: () => recruitBrandFilter
    });
  } else if (activeTab === 'form-fields') {
    renderRecruitFormFieldsTab(host, ctx);
  } else if (activeTab === 'map-pins') {
    await renderRecruitMapPinsTab(host, ctx);
  } else {
    renderRecruitOverviewTab(host, ctx);
  }
}

export async function renderRecruitmentSettingsView(content, ctx, force = false) {
  await ctx.loadRecruitmentConfig(force);
  ensureDraftsSynced(ctx, force);
  const viewCtx = { ...ctx, content };
  const activeTab = ctx.getRecruitActiveTab();
  const tabs = [
    { id: 'overview', label: 'Overview & Share Links' },
    { id: 'apply-fields', label: '/apply Fields & Order' },
    { id: 'apply-scoring', label: '/apply Vacancies & Scoring' },
    { id: 'form-fields', label: '/form Fields & Sections' },
    { id: 'map-pins', label: 'Leads Map Pins' }
  ];

  content.innerHTML = `
    <div class="recruit-settings-tabs" role="tablist" aria-label="Recruitment Settings Sections">
      ${tabs.map(t => `<button type="button" class="recruit-tab-btn ${activeTab === t.id ? 'is-active' : ''}" data-recruit-tab="${esc(t.id)}" role="tab" aria-selected="${activeTab === t.id}">${esc(t.label)}</button>`).join('')}
    </div>
    <div id="recruit-tab-host"></div>
  `;

  $$('[data-recruit-tab]', content).forEach(btn => {
    btn.addEventListener('click', () => {
      const nextTab = btn.dataset.recruitTab || 'overview';
      ctx.setRecruitActiveTab(nextTab);
      $$('[data-recruit-tab]', content).forEach(t => {
        const active = t.dataset.recruitTab === nextTab;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', String(active));
      });
      void renderRecruitTabBody(viewCtx);
    });
  });

  await renderRecruitTabBody(viewCtx);
}
