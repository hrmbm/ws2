import { $, $$, esc, idDate, formatAppError } from '../common.js?v=20261124-hrga-workspace-22';
import { formatDmyDash, preserveCaretCurrencyValue } from '../workspace-logic.js?v=20261124-hrga-workspace-22';
import {
  CONTRACT_DOCUMENTS,
  CONTRACT_TEMPLATE_PLACEHOLDERS,
  DEFAULT_CONTRACT_SETTINGS,
  adjustSignatureSpacingInHtml,
  extractContractTemplateParts,
  normalizeContractTemplateOverrides,
  getContractPackageInfo,
  parseNumericCurrency,
  rebuildContractTemplateHtml,
  scopeMasterEditorCss
} from '../contract-logic.js?v=20261124-hrga-workspace-22';

function formatIdrShort(amount) {
  const n = parseNumericCurrency(amount);
  return n > 0 ? `Rp ${n.toLocaleString('id-ID')}` : 'Not Set';
}

function formatDigitsId(n) {
  const num = parseNumericCurrency(n);
  return num > 0 ? num.toLocaleString('id-ID') : '';
}

function emptyRow(columns, message = 'No data available') {
  return `<tr><td colspan="${columns}" class="table-empty">${esc(message)}</td></tr>`;
}

export async function renderContractSettingsView(content, ctx) {
  await ctx.loadContractWorkspaceState(false);
  const s = { ...DEFAULT_CONTRACT_SETTINGS, ...ctx.getContractSettings() };
  const contractHistory = ctx.getContractHistory() || [];
  let activeTemplateOverrides = normalizeContractTemplateOverrides(s.templateOverrides || {});
  let activeDocKey = CONTRACT_DOCUMENTS[0].key;
  let editorViewMode = 'visual';
  const baseHtmlCache = new Map();

  const historyRowsHtml = contractHistory.length
    ? contractHistory.map(h => {
        const isCancelled = h.status === 'cancelled';
        const hPkg = getContractPackageInfo(h.salaryTier || '', h.salary, s.currUmkAmount);
        const hPkgText = hPkg.meetsUmk
          ? `${hPkg.packageLabel} (UMK / Diatas UMK)`
          : `${hPkg.packageLabel} · ${formatIdrShort(h.salary)}`;
        return `<tr>
          <td><b>${esc(h.fullName)}</b><small class="table-subline">${esc(h.employeeNik || '—')}</small></td>
          <td style="font-family:var(--font-mono)">${esc(h.contractNumber || '—')}</td>
          <td>${esc(h.position || '—')}<small class="table-subline">${esc(hPkgText)}</small></td>
          <td data-sort-value="${esc(h.contractStartDate || '')}">${esc(formatDmyDash(h.contractStartDate))} → ${esc(formatDmyDash(h.contractEndDate))}</td>
          <td>${esc(h.appliedBy || 'Administrator')}<small class="table-subline">${esc(idDate(h.appliedAt))}</small></td>
          <td><span class="status-pill ${isCancelled ? 'gray' : 'green'}">${isCancelled ? 'Cancelled' : 'Applied'}</span></td>
          <td>${isCancelled
            ? `<small class="subtle">Reverted${h.cancelledAt ? ` (${esc(idDate(h.cancelledAt))})` : ''}</small>`
            : `<button type="button" class="icon-btn danger" data-cancel-history="${esc(h.id)}">Cancel Contract</button>`}</td>
        </tr>`;
      }).join('')
    : emptyRow(7, 'No applied contract records yet');

  content.innerHTML = `<div class="system-settings-grid">
    <section class="panel">
      <div class="panel-head">
        <h3>A. PKWT</h3>
        <span class="status-pill blue">System Defaults</span>
      </div>
      <div style="padding:20px">
        <form id="contract-settings-form">
          <div class="contract-settings-form">
            <label>Previous Year UMK Year
              <input class="input" type="number" name="prevUmkYear" min="2020" max="2040" value="${esc(s.prevUmkYear)}" required>
            </label>
            <label>Previous Year UMK Amount (IDR)
              <input class="input" type="text" inputmode="numeric" name="prevUmkAmount" value="${esc(formatDigitsId(s.prevUmkAmount))}" required>
            </label>
            <label>Current Year UMK Year
              <input class="input" type="number" name="currUmkYear" min="2020" max="2040" value="${esc(s.currUmkYear)}" required>
            </label>
            <label>Current Year UMK Amount (IDR)
              <input class="input" type="text" inputmode="numeric" name="currUmkAmount" value="${esc(formatDigitsId(s.currUmkAmount))}" required>
            </label>
            <label>Payday Date (Day of Month)
              <input class="input" type="number" name="paydayDay" min="1" max="31" value="${esc(s.paydayDay)}" required>
            </label>
            <label>Signing City
              <input class="input" type="text" name="signingCity" maxlength="60" value="${esc(s.signingCity)}" required>
            </label>
            <label>Company Representative Signer Name
              <input class="input" type="text" name="hrName" maxlength="100" value="${esc(s.hrName)}" required>
            </label>
            <label>Company Representative Signer Title
              <input class="input" type="text" name="hrSignatureTitle" maxlength="100" value="${esc(s.hrSignatureTitle)}" required>
            </label>
            <label>Governor Decree No. (UMK Basis)
              <input class="input" type="text" name="governorDecreeNo" maxlength="80" value="${esc(s.governorDecreeNo)}" required>
            </label>
            <label>Weekday Overtime Rate (IDR)
              <input class="input" type="text" inputmode="numeric" name="overtimeWeekdayRate" value="${esc(formatDigitsId(s.overtimeWeekdayRate))}" required>
            </label>
            <label>Holiday Overtime Rate (IDR)
              <input class="input" type="text" inputmode="numeric" name="overtimeHolidayRate" value="${esc(formatDigitsId(s.overtimeHolidayRate))}" required>
            </label>
            <label>Last Issued Sequence No.
              <input class="input" type="number" name="lastDocSequence" min="0" value="${esc(s.lastDocSequence || 0)}">
            </label>
          </div>
          <div class="contract-settings-actions">
            <button type="submit" class="btn btn-primary" id="save-contract-settings">Save PKWT Settings</button>
          </div>
        </form>
      </div>
    </section>

    <section class="panel table-panel">
      <div class="panel-head">
        <h3>B. Contract Cancellation</h3>
        <span class="status-pill gray">${contractHistory.filter(h => h.status === 'applied').length} active</span>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>EMPLOYEE</th>
              <th>CONTRACT NO.</th>
              <th>POSITION &amp; PACKAGE</th>
              <th>PERIOD</th>
              <th>APPLIED BY</th>
              <th>STATUS</th>
              <th>ACTIONS</th>
            </tr>
          </thead>
          <tbody>${historyRowsHtml}</tbody>
        </table>
      </div>
    </section>

    <section class="panel contract-master-editor" style="grid-column:1 / -1">
      <div class="panel-head">
        <div>
          <h3>C. Master Contract Template Editor (PKWT &amp; PB)</h3>
        </div>
        <span id="cme-status-pill" class="status-pill gray">Loading…</span>
      </div>
      <div class="cme-body">
        <div class="cme-doc-tabs" id="cme-doc-tabs" role="tablist">
          ${CONTRACT_DOCUMENTS.map(doc => `
            <button type="button" role="tab" class="cme-doc-tab ${doc.key === activeDocKey ? 'active' : ''}" data-cme-doc="${esc(doc.key)}">
              <span>${esc(doc.shortTitle)}</span>
              ${activeTemplateOverrides[doc.key] ? '<span class="cme-custom-dot" title="Custom Master">●</span>' : ''}
            </button>
          `).join('')}
        </div>

        <div class="cme-toolbar" id="cme-toolbar">
          <div class="cme-tool-group">
            <button type="button" class="icon-btn" data-cme-cmd="undo" title="Undo (Ctrl+Z)">↶ Undo</button>
            <button type="button" class="icon-btn" data-cme-cmd="redo" title="Redo (Ctrl+Y)">↷ Redo</button>
          </div>
          <div class="cme-tool-group">
            <button type="button" class="icon-btn" data-cme-cmd="bold" title="Bold"><b>B</b></button>
            <button type="button" class="icon-btn" data-cme-cmd="italic" title="Italic"><i>I</i></button>
            <button type="button" class="icon-btn" data-cme-cmd="underline" title="Underline"><u>U</u></button>
          </div>
          <div class="cme-tool-group">
            <button type="button" class="icon-btn" data-cme-cmd="justifyLeft" title="Rata Kiri">Left</button>
            <button type="button" class="icon-btn" data-cme-cmd="justifyCenter" title="Rata Tengah">Center</button>
            <button type="button" class="icon-btn" data-cme-cmd="justifyRight" title="Rata Kanan">Right</button>
            <button type="button" class="icon-btn" data-cme-cmd="justifyFull" title="Rata Kiri-Kanan">Justify</button>
          </div>
          <div class="cme-tool-group">
            <button type="button" class="icon-btn" data-cme-cmd="insertOrderedList" title="Numbered List">1. List</button>
            <button type="button" class="icon-btn" data-cme-cmd="insertUnorderedList" title="Bulleted List">• List</button>
          </div>
          <div class="cme-tool-group">
            <button type="button" class="icon-btn" id="cme-insert-enter" title="Tambah Enter / Baris Baru di posisi kursor">+ Enter (Paragraf)</button>
            <button type="button" class="icon-btn" id="cme-sig-add-enter" title="Tambah Enter sebelum blok tanda tangan">+ Enter (TTD)</button>
            <button type="button" class="icon-btn" id="cme-sig-rem-enter" title="Kurangi Enter sebelum blok tanda tangan">− Enter (TTD)</button>
            <button type="button" class="icon-btn" id="cme-sig-box-plus" title="Perlebar tinggi ruang tanda tangan (+18px)">+ Ruang TTD</button>
            <button type="button" class="icon-btn" id="cme-sig-box-minus" title="Perkecil tinggi ruang tanda tangan (-18px)">− Ruang TTD</button>
          </div>
          <div class="cme-tool-group">
            <select id="cme-placeholder-select" class="select cme-placeholder-select" aria-label="Insert Placeholder">
              <option value="">+ Sisipkan Placeholder…</option>
              ${CONTRACT_TEMPLATE_PLACEHOLDERS.map(p => `<option value="${esc(p.token)}">${esc(p.label)} (${esc(p.token)})</option>`).join('')}
            </select>
            <button type="button" class="icon-btn" id="cme-toggle-mode">HTML Source</button>
          </div>
          <div class="cme-tool-actions">
            <button type="button" class="btn btn-secondary btn-xs" id="cme-reset-doc">Reset to Default</button>
            <button type="button" class="btn btn-primary btn-xs" id="cme-save-doc">Save Master Template</button>
          </div>
        </div>

        <div class="cme-stage-wrap">
          <style id="cme-scoped-style"></style>
          <div id="cme-wysiwyg-stage" class="cme-wysiwyg-stage" contenteditable="true" spellcheck="false"></div>
          <textarea id="cme-html-source" class="cme-source-textarea hidden" spellcheck="false" aria-label="HTML Template Source"></textarea>
        </div>
      </div>
    </section>
  </div>`;

  const form = $('#contract-settings-form', content);
  ['prevUmkAmount', 'currUmkAmount', 'overtimeWeekdayRate', 'overtimeHolidayRate'].forEach(field => {
    const input = form.elements[field];
    if (!input) return;
    input.addEventListener('input', () => {
      const { formatted, caretPos } = preserveCaretCurrencyValue(input.value, input.selectionStart);
      if (input.value !== formatted) input.value = formatted;
      if (typeof input.setSelectionRange === 'function') {
        try { input.setSelectionRange(caretPos, caretPos); } catch {}
      }
    });
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const btn = $('#save-contract-settings', content);
    btn.disabled = true;
    btn.textContent = 'Saving…';
    try {
      await ctx.saveContractSettingsState({
        prevUmkYear: Number(form.elements.prevUmkYear.value) || DEFAULT_CONTRACT_SETTINGS.prevUmkYear,
        prevUmkAmount: parseNumericCurrency(form.elements.prevUmkAmount.value),
        currUmkYear: Number(form.elements.currUmkYear.value) || DEFAULT_CONTRACT_SETTINGS.currUmkYear,
        currUmkAmount: parseNumericCurrency(form.elements.currUmkAmount.value),
        paydayDay: Math.min(31, Math.max(1, Number(form.elements.paydayDay.value) || 10)),
        signingCity: form.elements.signingCity.value.trim() || 'Pasuruan',
        hrName: form.elements.hrName.value.trim() || DEFAULT_CONTRACT_SETTINGS.hrName,
        hrSignatureTitle: form.elements.hrSignatureTitle.value.trim() || DEFAULT_CONTRACT_SETTINGS.hrSignatureTitle,
        governorDecreeNo: form.elements.governorDecreeNo.value.trim() || DEFAULT_CONTRACT_SETTINGS.governorDecreeNo,
        overtimeWeekdayRate: parseNumericCurrency(form.elements.overtimeWeekdayRate.value),
        overtimeHolidayRate: parseNumericCurrency(form.elements.overtimeHolidayRate.value),
        lastDocSequence: Math.max(0, Number(form.elements.lastDocSequence.value) || 0)
      });
      ctx.say('PKWT settings saved.');
    } catch (err) {
      ctx.say(formatAppError(err, 'Failed to save PKWT settings.'));
    } finally {
      btn.disabled = false;
      btn.textContent = 'Save PKWT Settings';
    }
  });

  $$('[data-cancel-history]', content).forEach(btn => btn.addEventListener('click', async () => {
    const entry = contractHistory.find(h => h.id === btn.dataset.cancelHistory);
    if (!entry) return;
    const { openConfirmDialog } = await ctx.loadAdminModalsModule();
    const ok = await openConfirmDialog({
      title: 'Cancel Applied Contract',
      message: `Cancel contract ${entry.contractNumber} for ${entry.fullName} and revert Employee Directory data to its prior state?`,
      confirmLabel: 'Cancel & Revert',
      danger: true
    });
    if (!ok) return;
    btn.disabled = true;
    btn.textContent = 'Reverting…';
    try {
      await ctx.cancelAppliedContract(entry.id);
      ctx.say(`Contract ${entry.contractNumber} cancelled and employee data reverted.`);
      await renderContractSettingsView(content, ctx);
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'Cancel Contract';
      ctx.say(formatAppError(err, 'Failed to cancel contract.'));
    }
  }));

  const stageEl = $('#cme-wysiwyg-stage', content);
  const sourceEl = $('#cme-html-source', content);
  const scopedStyleEl = $('#cme-scoped-style', content);
  const statusPill = $('#cme-status-pill', content);
  const modeBtn = $('#cme-toggle-mode', content);

  const getActiveDocMeta = () => CONTRACT_DOCUMENTS.find(d => d.key === activeDocKey) || CONTRACT_DOCUMENTS[0];

  const loadBaseTemplate = async docMeta => {
    if (baseHtmlCache.has(docMeta.key)) return baseHtmlCache.get(docMeta.key);
    const modalMod = await ctx.loadContractModalModule();
    const html = await modalMod.loadDefaultContractTemplate(docMeta);
    baseHtmlCache.set(docMeta.key, html);
    return html;
  };

  const syncEditorTabsAndStatus = () => {
    $$('[data-cme-doc]', content).forEach(btn => {
      const k = btn.dataset.cmeDoc;
      const isActive = k === activeDocKey;
      btn.classList.toggle('active', isActive);
      const docMeta = CONTRACT_DOCUMENTS.find(d => d.key === k);
      btn.innerHTML = `<span>${esc(docMeta?.shortTitle || k)}</span>${activeTemplateOverrides[k] ? '<span class="cme-custom-dot" title="Custom Master">●</span>' : ''}`;
    });
    const isCustom = Boolean(activeTemplateOverrides[activeDocKey]);
    if (statusPill) {
      statusPill.className = `status-pill ${isCustom ? 'blue' : 'gray'}`;
      statusPill.textContent = isCustom ? 'Custom Master Active' : 'Default Master';
    }
  };

  const loadDocIntoEditor = async docKey => {
    activeDocKey = docKey;
    syncEditorTabsAndStatus();
    const docMeta = getActiveDocMeta();
    try {
      const baseHtml = await loadBaseTemplate(docMeta);
      const fullHtml = activeTemplateOverrides[docKey] || baseHtml;
      const { styleCss, bodyHtml } = extractContractTemplateParts(fullHtml);
      scopedStyleEl.textContent = `${scopeMasterEditorCss(styleCss, '#cme-wysiwyg-stage')}
#cme-wysiwyg-stage .contract-sheet { height: auto !important; min-height: 12.40in !important; overflow: visible !important; margin: 0 auto 18px auto !important; }
#cme-wysiwyg-stage .contract-editor-spacer { margin: 0 0 4px 0 !important; min-height: 14px !important; line-height: 1.35 !important; border-bottom: 1px dashed rgba(13,92,107,0.16); }`;
      stageEl.innerHTML = bodyHtml.replace(/src="(\{\{logo_reholz_url\}\})"/gi, 'data-tpl-src="$1" src="./assets/img/logo-reholz-green.png"');
      sourceEl.value = bodyHtml;
    } catch (err) {
      ctx.say(formatAppError(err, `Gagal memuat template ${docMeta.title}.`));
    }
  };

  const getCurrentBodyHtml = () => (editorViewMode === 'source'
    ? sourceEl.value
    : stageEl.innerHTML.replace(/<img\b([^>]*?)\sdata-tpl-src="([^"]*)"([^>]*)>/gi, (_, pre, tplSrc, post) => {
        const cleanedAttrs = `${pre}${post}`.replace(/\s+src="[^"]*"/gi, '');
        return `<img${cleanedAttrs} src="${tplSrc}">`;
      }));

  const setCurrentBodyHtml = nextBodyHtml => {
    stageEl.innerHTML = String(nextBodyHtml || '').replace(/src="(\{\{logo_reholz_url\}\})"/gi, 'data-tpl-src="$1" src="./assets/img/logo-reholz-green.png"');
    sourceEl.value = nextBodyHtml;
  };

  await loadDocIntoEditor(activeDocKey);

  $$('[data-cme-doc]', content).forEach(btn => btn.addEventListener('click', () => {
    const k = btn.dataset.cmeDoc;
    if (k && k !== activeDocKey) {
      editorViewMode = 'visual';
      stageEl.classList.remove('hidden');
      sourceEl.classList.add('hidden');
      if (modeBtn) modeBtn.textContent = 'HTML Source';
      void loadDocIntoEditor(k);
    }
  }));

  $$('[data-cme-cmd]', content).forEach(btn => btn.addEventListener('click', () => {
    if (editorViewMode !== 'visual') return;
    stageEl.focus();
    try { document.execCommand(btn.dataset.cmeCmd, false, null); } catch {}
  }));

  $('#cme-insert-enter', content)?.addEventListener('click', () => {
    if (editorViewMode === 'source') {
      const pos = sourceEl.selectionStart ?? sourceEl.value.length;
      const spacer = '<p class="contract-editor-spacer"><br></p>\n';
      sourceEl.value = `${sourceEl.value.slice(0, pos)}${spacer}${sourceEl.value.slice(pos)}`;
      return;
    }
    stageEl.focus();
    try {
      const ok = document.execCommand('insertHTML', false, '<p class="contract-editor-spacer"><br></p>');
      if (!ok) document.execCommand('insertParagraph', false, null);
    } catch {
      const bodies = stageEl.querySelectorAll('.pkwt-page-body, .pb-page-body');
      const target = bodies[bodies.length - 1] || stageEl;
      const p = document.createElement('p');
      p.className = 'contract-editor-spacer';
      p.innerHTML = '<br>';
      target.appendChild(p);
    }
  });

  $('#cme-sig-add-enter', content)?.addEventListener('click', () => {
    setCurrentBodyHtml(adjustSignatureSpacingInHtml(getCurrentBodyHtml(), 1));
  });

  $('#cme-sig-rem-enter', content)?.addEventListener('click', () => {
    setCurrentBodyHtml(adjustSignatureSpacingInHtml(getCurrentBodyHtml(), -1));
  });

  const adjustSigBoxHeight = deltaPx => {
    if (editorViewMode === 'source') {
      stageEl.innerHTML = sourceEl.value;
    }
    const boxes = stageEl.querySelectorAll('.pkwt-sig-space, .pb-sig-space');
    if (!boxes.length) {
      ctx.say('Blok ruang tanda tangan tidak ditemukan di template ini.');
      return;
    }
    let nextPx = 108;
    boxes.forEach(box => {
      const inlineH = parseInt(box.style.height || '', 10);
      const curH = Number.isFinite(inlineH) ? inlineH : (box.offsetHeight || 108);
      nextPx = Math.min(280, Math.max(36, curH + deltaPx));
      box.style.height = `${nextPx}px`;
    });
    sourceEl.value = stageEl.innerHTML;
    ctx.say(`Tinggi ruang tanda tangan disesuaikan menjadi ${nextPx}px.`);
  };

  $('#cme-sig-box-plus', content)?.addEventListener('click', () => adjustSigBoxHeight(18));
  $('#cme-sig-box-minus', content)?.addEventListener('click', () => adjustSigBoxHeight(-18));

  $('#cme-placeholder-select', content)?.addEventListener('change', e => {
    const token = e.target.value;
    if (!token) return;
    if (editorViewMode === 'source') {
      const pos = sourceEl.selectionStart ?? sourceEl.value.length;
      sourceEl.value = `${sourceEl.value.slice(0, pos)}${token}${sourceEl.value.slice(pos)}`;
    } else {
      stageEl.focus();
      try {
        document.execCommand('insertText', false, token);
      } catch {}
    }
    e.target.value = '';
  });

  modeBtn?.addEventListener('click', () => {
    if (editorViewMode === 'visual') {
      sourceEl.value = stageEl.innerHTML;
      editorViewMode = 'source';
      stageEl.classList.add('hidden');
      sourceEl.classList.remove('hidden');
      modeBtn.textContent = 'Visual Editor';
    } else {
      stageEl.innerHTML = sourceEl.value;
      editorViewMode = 'visual';
      sourceEl.classList.add('hidden');
      stageEl.classList.remove('hidden');
      modeBtn.textContent = 'HTML Source';
    }
  });

  $('#cme-save-doc', content)?.addEventListener('click', async () => {
    const saveBtn = $('#cme-save-doc', content);
    const docMeta = getActiveDocMeta();
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';
    try {
      const baseHtml = await loadBaseTemplate(docMeta);
      const rebuilt = rebuildContractTemplateHtml(baseHtml, getCurrentBodyHtml());
      const nextOverrides = { ...activeTemplateOverrides, [docMeta.key]: rebuilt };
      await ctx.saveContractTemplateOverridesState(nextOverrides);
      activeTemplateOverrides = normalizeContractTemplateOverrides(nextOverrides);
      syncEditorTabsAndStatus();
      ctx.say(`Master template ${docMeta.title} berhasil disimpan.`);
    } catch (err) {
      ctx.say(formatAppError(err, `Gagal menyimpan template ${docMeta.title}.`));
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Master Template';
    }
  });

  $('#cme-reset-doc', content)?.addEventListener('click', async () => {
    const docMeta = getActiveDocMeta();
    const { openConfirmDialog } = await ctx.loadAdminModalsModule();
    const ok = await openConfirmDialog({
      title: 'Reset Master Template',
      message: `Kembalikan template ${docMeta.title} ke format bawaan sistem? Semua perubahan paragraf dan spasi pada dokumen ini akan dihapus.`,
      confirmLabel: 'Reset to Default',
      danger: true
    });
    if (!ok) return;
    try {
      const nextOverrides = { ...activeTemplateOverrides };
      delete nextOverrides[docMeta.key];
      await ctx.saveContractTemplateOverridesState(nextOverrides);
      activeTemplateOverrides = normalizeContractTemplateOverrides(nextOverrides);
      editorViewMode = 'visual';
      stageEl.classList.remove('hidden');
      sourceEl.classList.add('hidden');
      if (modeBtn) modeBtn.textContent = 'HTML Source';
      await loadDocIntoEditor(docMeta.key);
      ctx.say(`Master template ${docMeta.title} dikembalikan ke default.`);
    } catch (err) {
      ctx.say(formatAppError(err, `Gagal mereset template ${docMeta.title}.`));
    }
  });
}
