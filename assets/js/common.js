export const $ = (selector, root=document) => root.querySelector(selector);
export const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];
export const esc = (value='') => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function formatDmyDash(value = '', fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return fallback;
    const d = String(value.getUTCDate()).padStart(2, '0');
    const m = String(value.getUTCMonth() + 1).padStart(2, '0');
    const y = String(value.getUTCFullYear()).padStart(4, '0');
    return `${d}-${m}-${y}`;
  }
  const raw = String(value).trim();
  if (!raw || raw === '-' || raw === '—') return fallback;
  const ms = parseSortableDateMs(raw);
  if (ms !== null) {
    const dt = new Date(ms);
    const d = String(dt.getUTCDate()).padStart(2, '0');
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const y = String(dt.getUTCFullYear()).padStart(4, '0');
    return `${d}-${m}-${y}`;
  }
  return raw;
}
export function normalizeTime24Hm(raw = '') {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  let hh = -1;
  let mm = -1;
  const colonMatch = s.match(/^(\d{1,2})\s*[:.]\s*(\d{1,2})(?::\d{1,2})?$/);
  if (colonMatch) {
    hh = Number(colonMatch[1]);
    mm = Number(colonMatch[2]);
  } else {
    const digits = s.replace(/\D/g, '');
    if (digits.length === 4) {
      hh = Number(digits.slice(0, 2));
      mm = Number(digits.slice(2, 4));
    } else if (digits.length === 3) {
      hh = Number(digits.slice(0, 1));
      mm = Number(digits.slice(1, 3));
    }
  }
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return '';
  }
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
export function formatTime24Typing(raw = '') {
  const cleaned = String(raw ?? '').replace(/[^\d:]/g, '');
  if (!cleaned) return '';
  if (cleaned.includes(':')) {
    const [hPart = '', ...rest] = cleaned.split(':');
    const mPart = rest.join('').slice(0, 2);
    return `${hPart.slice(0, 2)}:${mPart}`;
  }
  if (cleaned.length <= 2) return cleaned;
  return `${cleaned.slice(0, 2)}:${cleaned.slice(2, 4)}`;
}
export const idDate = value => formatDmyDash(value, '—');
export const ageFrom = value => {
  if (!value) return '';
  const d = new Date(`${value}T00:00:00`); if (Number.isNaN(d.getTime())) return '';
  const now = new Date(); let n = now.getFullYear()-d.getFullYear();
  if (now.getMonth()<d.getMonth() || (now.getMonth()===d.getMonth() && now.getDate()<d.getDate())) n--;
  return n >= 0 && n < 120 ? n : '';
};

const siteRoot = new URL('../../', import.meta.url);
const candidateRoutes = {1:'apply/',2:'form/',3:'disc/'};
const CANDIDATE_NIK_CACHE = 'portal_candidate_nik_cache_v1';

export function cacheCandidateNik(nik) {
  const value = String(nik || '').replace(/\D/g, '');
  if (!/^\d{16}$/.test(value)) return;
  try {
    sessionStorage.setItem(CANDIDATE_NIK_CACHE, JSON.stringify({nik:value, savedAt:Date.now()}));
  } catch {}
}
export function getCachedCandidateNik(maxAgeMinutes=60) {
  try {
    const item = JSON.parse(sessionStorage.getItem(CANDIDATE_NIK_CACHE) || 'null');
    if (!item || !/^\d{16}$/.test(String(item.nik || '')) || Date.now() - Number(item.savedAt || 0) > maxAgeMinutes * 60000) {
      sessionStorage.removeItem(CANDIDATE_NIK_CACHE);
      return '';
    }
    return item.nik;
  } catch { return ''; }
}
export function clearCachedCandidateNik() {
  try { sessionStorage.removeItem(CANDIDATE_NIK_CACHE); } catch {}
}
export const stageUrl = (stage) => new URL(candidateRoutes[stage] || 'form/', siteRoot).href;
export function setCandidateMessage(root, title, body='', tone='success') {
  root.innerHTML = `<section class="candidate-card completion-card"><div class="completion-mark">${tone==='success'?'✓':'!'}</div><h1>${esc(title)}</h1><p>${esc(body)}</p></section>`;
}
export function showError(element, message) { if (element) element.textContent = message || ''; }
export function setBusy(button, busy, label='Memproses…') {
  if (!button) return;
  if (busy) { button.dataset.oldText = button.textContent; button.textContent = label; button.disabled = true; }
  else { button.textContent = button.dataset.oldText || button.textContent; button.disabled = false; }
}

export function formatAppError(err, fallback = 'Terjadi kesalahan sistem.') {
  if (!err) return fallback;
  const code = String(err?.code || '').trim().toUpperCase();
  const status = Number(err?.status || 0);
  const raw = String(err?.message || err?.error_description || err?.details || err?.hint || (typeof err === 'string' ? err : '')).trim();
  const combined = `${code} ${raw}`.trim();

  if (code === '42501' || status === 403 || /permission denied|row-level security|insufficient privilege|not authorized/i.test(combined)) {
    return 'Izin akses database ditolak (42501). Pastikan akun Anda terdaftar sebagai admin aktif dan skrip migrasi RLS terbaru sudah dijalankan di Supabase SQL Editor.';
  }
  if (code === '23505' || /duplicate key|already exists|unique constraint/i.test(combined)) {
    return 'Data duplikat terdeteksi (NIK/kode/kunci yang sama sudah ada). Periksa data sebelum menyimpan kembali.';
  }
  if (['PGRST204', '42703', '42P01'].includes(code) || /schema cache|column .* does not exist|relation .* does not exist|could not find the .* column/i.test(combined)) {
    return 'Kolom atau tabel database belum sinkron. Jalankan skrip migrasi database terbaru di Supabase SQL Editor.';
  }
  if (status === 401 || /jwt|token expired|invalid token|not authenticated/i.test(combined)) {
    return 'Sesi login Anda telah habis atau tidak valid. Silakan muat ulang halaman dan login kembali.';
  }
  if (
    code === '57014'
    || status === 504
    || status === 524
    || /statement timeout|canceling statement|query_wait_timeout|524:\s*a timeout occurred|a timeout occurred|gateway time-?out/i.test(combined)
  ) {
    return 'Waktu pemrosesan server habis (timeout) saat menyimpan data besar. Coba ulangi atau perkecil ukuran file batch.';
  }
  if (/failed to fetch|networkerror|network request failed|fetch failed|econnrefused|err_network|err_internet_disconnected/i.test(combined)) {
    return 'Koneksi ke server database terputus atau gagal dijangkau. Periksa koneksi internet lalu coba lagi.';
  }
  if (/^<(?:!doctype|html)\b/i.test(raw)) {
    return fallback;
  }
  return raw || fallback;
}

export async function savePortalSettingsBatch(supabase, entries) {
  if (!supabase) {
    return { error: new Error('Koneksi Supabase tidak tersedia.') };
  }
  const list = Array.isArray(entries) ? entries : [entries];
  const rows = list
    .filter(item => item && String(item.key || '').trim())
    .map(item => ({
      key: String(item.key).trim(),
      value: item.value
    }));
  if (!rows.length) return { error: null };

  const res = await supabase
    .from('portal_settings')
    .upsert(rows, { onConflict: 'key' });

  if (!res?.error) {
    return { error: null };
  }

  const errCode = String(res.error?.code || '').trim().toUpperCase();
  const errMsg = String(res.error?.message || '');
  if (errCode === '42501' || /permission denied|row-level security/i.test(errMsg)) {
    try {
      const rpcRes = await supabase.rpc('upsert_portal_settings_batch', { p_entries: rows });
      if (!rpcRes?.error) {
        return { error: null, viaRpc: true };
      }
      return { error: rpcRes.error || res.error };
    } catch {
      return { error: res.error };
    }
  }
  return { error: res.error };
}

const SORT_MONTHS = {
  jan: 0, januari: 0, january: 0,
  feb: 1, peb: 1, februari: 1, february: 1, pebruari: 1,
  mar: 2, mart: 2, maret: 2, march: 2,
  apr: 3, april: 3,
  mei: 4, may: 4,
  jun: 5, juni: 5, june: 5,
  jul: 6, juli: 6, july: 6,
  agu: 7, agt: 7, agustus: 7, aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  okt: 9, oktober: 9, oct: 9, october: 9,
  nov: 10, nop: 10, november: 10, nopember: 10,
  des: 11, desember: 11, dec: 11, december: 11
};

function validatedUtcMs(y, monthIndex0, d, hh = 0, mm = 0, ss = 0) {
  if (y < 1900 || y > 2199 || monthIndex0 < 0 || monthIndex0 > 11 || d < 1 || d > 31) return null;
  const ms = Date.UTC(y, monthIndex0, d, hh, mm, ss);
  const dt = new Date(ms);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== monthIndex0 || dt.getUTCDate() !== d) return null;
  return ms;
}

export function parseSortableDateMs(value = '') {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.getTime();
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 1000 && value < 100000) {
    return Date.UTC(1899, 11, 30) + Math.floor(value + 1e-6) * 86400000;
  }
  let s = String(value ?? '').trim();
  if (!s || s === '-' || s === '—') return null;

  s = s.replace(
    /^(?:senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)[,\s]+/i,
    ''
  ).trim();

  const iso = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/i);
  if (iso) {
    const ms = validatedUtcMs(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]), Number(iso[4] || 0), Number(iso[5] || 0), Number(iso[6] || 0));
    if (ms !== null) {
      if (iso[4] !== undefined && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
        const nativeMs = Date.parse(s);
        if (Number.isFinite(nativeMs)) return nativeMs;
      }
      return ms;
    }
  }

  const dmy = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?)?$/i);
  if (dmy) {
    const p1 = Number(dmy[1]);
    const p2 = Number(dmy[2]);
    let year = Number(dmy[3]);
    if (dmy[3].length === 2) year += year >= 70 ? 1900 : 2000;
    const ampm = String(dmy[7] || '').toUpperCase();
    let day = p1;
    let month = p2;
    if (ampm) {
      if (p1 <= 12 && p2 <= 31) {
        month = p1;
        day = p2;
      }
    } else if (p2 > 12 && p1 <= 12) {
      day = p2;
      month = p1;
    }
    let hh = Number(dmy[4] || 0);
    if (ampm === 'PM' && hh < 12) hh += 12;
    if (ampm === 'AM' && hh === 12) hh = 0;
    const ms = validatedUtcMs(year, month - 1, day, hh, Number(dmy[5] || 0), Number(dmy[6] || 0));
    if (ms !== null) return ms;
  }

  const named = s.match(/^(\d{1,2})[\s\-./,]+([a-zA-Z]+)[\s\-./,]+(\d{2,4})(?:\s|,|$)/);
  if (named) {
    const day = Number(named[1]);
    const month = SORT_MONTHS[named[2].toLowerCase()];
    let year = Number(named[3]);
    if (named[3].length === 2) year += year >= 70 ? 1900 : 2000;
    if (month !== undefined) {
      const ms = validatedUtcMs(year, month, day);
      if (ms !== null) return ms;
    }
  }

  const mdyNamed = s.match(/^([a-zA-Z]+)[\s\-./]+(\d{1,2})[\s,]+(\d{2,4})(?:\s|,|$)/);
  if (mdyNamed) {
    const month = SORT_MONTHS[mdyNamed[1].toLowerCase()];
    const day = Number(mdyNamed[2]);
    let year = Number(mdyNamed[3]);
    if (mdyNamed[3].length === 2) year += year >= 70 ? 1900 : 2000;
    if (month !== undefined) {
      const ms = validatedUtcMs(year, month, day);
      if (ms !== null) return ms;
    }
  }

  return null;
}

const tableSortCollator = new Intl.Collator('id', { numeric: true, sensitivity: 'base' });

export function sortTableByColumn(header, forcedDirection = null) {
  if (!header || header.dataset.sortable === 'false' || header.dataset.noSort === 'true') return false;
  const table = header.closest('table');
  if (!table) return false;

  if (table.dataset.customSort === 'true') {
    const colIndex = Number(header.dataset.empSort ?? header.cellIndex);
    const nextDir = forcedDirection || (header.dataset.sortDirection === 'asc' ? 'desc' : 'asc');
    table.dispatchEvent(new CustomEvent('portal:set-sort', {
      detail: { colIndex, direction: nextDir, header }
    }));
    return true;
  }

  const body = table.tBodies?.[0];
  if (!body) return false;
  if (typeof body._flushChunks === 'function') body._flushChunks();

  const allBodyRows = [...body.rows];
  const dataRows = allBodyRows.filter(row => !row.classList.contains('th-filter-empty-row') && !row.querySelector('.table-empty') && !row.querySelector('.empty'));
  const emptyRows = allBodyRows.filter(row => row.classList.contains('th-filter-empty-row') || row.querySelector('.table-empty') || row.querySelector('.empty'));
  if (dataRows.length < 2) return false;

  const columnIndex = header.dataset.filterColIdx !== undefined ? Number(header.dataset.filterColIdx) : header.cellIndex;
  const direction = forcedDirection === 'asc' || forcedDirection === 'desc'
    ? forcedDirection
    : (header.dataset.sortDirection === 'asc' ? 'desc' : 'asc');
  const multiplier = direction === 'asc' ? 1 : -1;
  const getValue = row => {
    const cell = row.cells[columnIndex];
    if (!cell) return '';
    const rawVal = cell.dataset.sortValue !== undefined
      ? cell.dataset.sortValue
      : (cell.querySelector('select, input, textarea') ? readCleanNodeText(cell) : (cell.textContent ?? ''));
    const raw = String(rawVal).trim().replace(/\s+/g, ' ');
    return raw === '—' || raw === '-' ? '' : raw;
  };
  const comparable = value => {
    const dateMs = parseSortableDateMs(value);
    if (dateMs !== null) return { type: 'date', value: dateMs };
    if (/^-?\d+(?:[.,]\d+)?%?$/.test(value)) {
      return { type: 'number', value: Number(value.replace(',', '.').replace('%', '')) };
    }
    if (/^Rp\.?\s*-?[\d.,]+$/i.test(value) || /^-?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(value)) {
      const cleaned = value.replace(/^Rp\.?\s*/i, '').replace(/\./g, '').replace(',', '.');
      const num = Number(cleaned);
      if (Number.isFinite(num)) return { type: 'number', value: num };
    }
    return { type: 'text', value };
  };
  dataRows.sort((rowA, rowB) => {
    const valueA = getValue(rowA);
    const valueB = getValue(rowB);
    if (!valueA && !valueB) return 0;
    if (!valueA) return 1;
    if (!valueB) return -1;
    const a = comparable(valueA), b = comparable(valueB);
    if (a.type === b.type && a.type !== 'text') return (a.value - b.value) * multiplier;
    return tableSortCollator.compare(valueA, valueB) * multiplier;
  });

  table.querySelectorAll('thead th').forEach(th => {
    delete th.dataset.sortDirection;
    th.removeAttribute('aria-sort');
  });
  header.dataset.sortDirection = direction;
  header.setAttribute('aria-sort', direction === 'asc' ? 'ascending' : 'descending');
  [...dataRows, ...emptyRows].forEach(row => body.append(row));
  return true;
}

// Header tabel dapat diklik untuk mengurutkan baris naik/turun.
// Listener delegasi ini juga menangani tabel yang dirender ulang secara dinamis.
if (typeof document !== 'undefined' && !window.__portalTableSortingInstalled) {
  window.__portalTableSortingInstalled = true;
  document.addEventListener('click', event => {
    if (event.target.closest('.th-filter-btn, .th-filter-popover')) return;
    const header = event.target.closest('table thead th');
    if (!header || header.dataset.sortable === 'false' || header.dataset.noSort === 'true') return;
    const table = header.closest('table');
    if (!table || table.dataset.customSort === 'true') return;
    sortTableByColumn(header);
  });
}

let activeSearchableSelect = null;
let searchableSelectUid = 0;

if (typeof document !== 'undefined' && typeof window !== 'undefined' && !window.__portalSearchableSelectDocBound) {
  window.__portalSearchableSelectDocBound = true;
  document.addEventListener('pointerdown', event => {
    if (!activeSearchableSelect) return;
    const { wrapper, menu } = activeSearchableSelect;
    if (wrapper?.contains(event.target) || menu?.contains(event.target)) return;
    activeSearchableSelect.close();
  });
  window.addEventListener('resize', () => {
    activeSearchableSelect?.reposition?.();
  }, { passive: true });
  document.addEventListener('scroll', () => {
    activeSearchableSelect?.reposition?.();
  }, { capture: true, passive: true });
}

export function enhanceSearchableSelect(selectEl, {
  placeholder = 'Ketik untuk cari atau pilih…',
  emptyText = 'Tidak ada pilihan yang cocok'
} = {}) {
  if (!selectEl) return null;
  if (selectEl._searchable) {
    selectEl._searchable.setPlaceholder(placeholder);
    selectEl._searchable.sync();
    return selectEl._searchable;
  }

  let currentPlaceholder = placeholder;
  const wrapper = document.createElement('div');
  wrapper.className = 'searchable-select';
  const parentLabel = selectEl.closest?.('label');
  selectEl.parentNode?.insertBefore(wrapper, selectEl);
  wrapper.append(selectEl);
  selectEl.classList.add('searchable-select-native');
  selectEl.tabIndex = -1;
  selectEl.setAttribute('aria-hidden', 'true');

  const control = document.createElement('div');
  control.className = 'searchable-select-control';

  const triggerBtn = document.createElement('button');
  triggerBtn.type = 'button';
  triggerBtn.id = `searchable-input-${++searchableSelectUid}`;
  triggerBtn.className = 'input searchable-select-trigger';
  triggerBtn.setAttribute('role', 'combobox');
  triggerBtn.setAttribute('aria-haspopup', 'listbox');
  triggerBtn.setAttribute('aria-expanded', 'false');
  const triggerText = document.createElement('span');
  triggerText.className = 'searchable-select-value';
  const caretSpan = document.createElement('span');
  caretSpan.className = 'searchable-select-caret';
  caretSpan.setAttribute('aria-hidden', 'true');
  caretSpan.textContent = '▾';
  triggerBtn.append(triggerText, caretSpan);
  if (parentLabel && !parentLabel.htmlFor) {
    parentLabel.htmlFor = triggerBtn.id;
  }

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'searchable-select-clear hidden';
  clearBtn.tabIndex = -1;
  clearBtn.setAttribute('aria-label', 'Reset pilihan');
  clearBtn.textContent = '×';

  control.append(triggerBtn, clearBtn);

  const menu = document.createElement('div');
  menu.className = 'searchable-select-menu is-floating hidden';
  menu.setAttribute('role', 'listbox');

  const searchWrap = document.createElement('div');
  searchWrap.className = 'searchable-select-search-wrap';
  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'input searchable-select-search';
  searchInput.autocomplete = 'off';
  searchInput.spellcheck = false;
  searchInput.placeholder = currentPlaceholder;
  searchWrap.append(searchInput);

  const listEl = document.createElement('div');
  listEl.className = 'searchable-select-list';

  menu.append(searchWrap, listEl);
  wrapper.append(control);

  let isOpen = false;
  let activeIdx = -1;
  let currentMatches = [];
  let cachedOptions = [];
  let cachedOptionMap = new Map();
  let emptyOptionLabel = '';

  const rebuildOptionIndex = () => {
    const opts = selectEl.options || [];
    cachedOptions = [];
    cachedOptionMap = new Map();
    emptyOptionLabel = '';
    for (let i = 0; i < opts.length; i += 1) {
      const opt = opts[i];
      const value = String(opt.value || '');
      const text = String(opt.textContent || '').trim();
      if (!value) {
        if (!emptyOptionLabel && text) emptyOptionLabel = text;
        continue;
      }
      const entry = {
        value,
        label: text || value,
        disabled: Boolean(opt.disabled),
        haystack: `${text} ${value}`.toLowerCase()
      };
      cachedOptions.push(entry);
      cachedOptionMap.set(value, entry);
    }
  };

  const selectedLabel = () => {
    const val = String(selectEl.value || '');
    if (!val) return '';
    const cached = cachedOptionMap.get(val);
    if (cached) return cached.label;
    const opt = [...(selectEl.options || [])].find(o => o.value === val);
    return opt ? String(opt.textContent || '').trim() : '';
  };

  const syncDisplay = () => {
    rebuildOptionIndex();
    const label = selectedLabel();
    const fallbackLabel = emptyOptionLabel || '-- Pilih --';
    const hasValue = Boolean(selectEl.value && label);
    triggerText.textContent = hasValue ? label : fallbackLabel;
    triggerBtn.classList.toggle('is-placeholder', !hasValue);
    triggerBtn.title = hasValue ? label : fallbackLabel;
    const disabled = Boolean(selectEl.disabled);
    triggerBtn.disabled = disabled;
    clearBtn.classList.toggle('hidden', disabled || !selectEl.value);
    searchInput.placeholder = currentPlaceholder;
  };

  const highlightActive = () => {
    const items = listEl.querySelectorAll('.searchable-select-opt');
    items.forEach((btn, idx) => {
      const active = idx === activeIdx;
      btn.classList.toggle('is-active', active);
      if (active) btn.scrollIntoView({ block: 'nearest' });
    });
  };

  const renderMenu = (queryText = '') => {
    if (!cachedOptions.length && (selectEl.options?.length || 0) > 0) {
      rebuildOptionIndex();
    }
    const tokens = String(queryText || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    currentMatches = tokens.length
      ? cachedOptions.filter(opt => {
          for (let t = 0; t < tokens.length; t += 1) {
            if (!opt.haystack.includes(tokens[t])) return false;
          }
          return true;
        })
      : cachedOptions;
    activeIdx = currentMatches.findIndex(o => o.value === selectEl.value && !o.disabled);
    if (activeIdx < 0) {
      activeIdx = currentMatches.findIndex(o => !o.disabled);
    }
    if (!currentMatches.length) {
      listEl.innerHTML = `<div class="searchable-select-empty">${esc(emptyText)}</div>`;
      return;
    }
    const rendered = currentMatches.slice(0, 120);
    listEl.innerHTML = rendered.map((opt, idx) => {
      const isSelected = opt.value === selectEl.value && opt.value !== '';
      const cls = [
        'searchable-select-opt',
        isSelected ? 'is-selected' : '',
        idx === activeIdx ? 'is-active' : '',
        opt.disabled ? 'is-disabled' : ''
      ].filter(Boolean).join(' ');
      return `<button type="button" class="${cls}" role="option" data-opt-value="${esc(opt.value)}" ${opt.disabled ? 'disabled' : ''}>${esc(opt.label)}</button>`;
    }).join('') + (currentMatches.length > 120
      ? `<div class="searchable-select-more">Menampilkan 120 dari ${currentMatches.length} hasil — ketik lebih spesifik…</div>`
      : '');
  };

  const syncFloatingMenuPosition = () => {
    if (!isOpen) return;
    if (!wrapper.isConnected) {
      closeMenu({ restoreFocus: false });
      return;
    }
    const rect = control.getBoundingClientRect();
    const vh = window.innerHeight || 720;
    const vw = window.innerWidth || 1280;
    const width = Math.max(250, Math.min(vw - 16, Math.max(280, Math.round(rect.width))));
    const left = Math.max(8, Math.min(vw - width - 8, Math.round(rect.left)));
    const spaceBelow = vh - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    const estH = 290;
    menu.style.position = 'fixed';
    menu.style.left = `${left}px`;
    menu.style.width = `${width}px`;
    menu.style.right = 'auto';
    if (spaceBelow < 180 && spaceAbove > spaceBelow) {
      const panelH = Math.min(estH, Math.max(150, Math.round(spaceAbove - 4)));
      listEl.style.maxHeight = `${Math.max(100, panelH - 54)}px`;
      const actualH = Math.min(panelH, menu.scrollHeight || panelH);
      menu.style.top = `${Math.max(8, Math.round(rect.top - actualH - 4))}px`;
    } else {
      const panelH = Math.min(estH, Math.max(150, Math.round(spaceBelow)));
      listEl.style.maxHeight = `${Math.max(100, panelH - 54)}px`;
      menu.style.top = `${Math.round(rect.bottom + 4)}px`;
    }
  };

  const openMenu = (initialQuery = '') => {
    if (selectEl.disabled) return;
    if (activeSearchableSelect && activeSearchableSelect !== api) {
      activeSearchableSelect.close();
    }
    rebuildOptionIndex();
    isOpen = true;
    activeSearchableSelect = api;
    triggerBtn.setAttribute('aria-expanded', 'true');
    wrapper.classList.add('is-open');
    searchInput.value = initialQuery;
    renderMenu(initialQuery);
    menu.classList.remove('hidden');
    if (menu.parentNode !== document.body) {
      document.body.appendChild(menu);
    }
    syncFloatingMenuPosition();
    requestAnimationFrame(() => {
      if (!isOpen) return;
      searchInput.focus({ preventScroll: true });
      const endPos = searchInput.value.length;
      try { searchInput.setSelectionRange(endPos, endPos); } catch {}
    });
  };

  const closeMenu = ({ restoreFocus = false } = {}) => {
    isOpen = false;
    if (activeSearchableSelect === api) {
      activeSearchableSelect = null;
    }
    triggerBtn.setAttribute('aria-expanded', 'false');
    wrapper.classList.remove('is-open');
    menu.classList.add('hidden');
    if (menu.parentNode === document.body) {
      menu.remove();
    }
    syncDisplay();
    if (restoreFocus && triggerBtn.isConnected) {
      triggerBtn.focus({ preventScroll: true });
    }
  };

  const commitValue = value => {
    const prev = selectEl.value;
    selectEl.value = value;
    closeMenu({ restoreFocus: true });
    if (selectEl.value !== prev) {
      selectEl.dispatchEvent(new Event('change', { bubbles: true }));
    }
  };

  triggerBtn.addEventListener('click', event => {
    event.preventDefault();
    if (selectEl.disabled) return;
    if (isOpen) {
      closeMenu({ restoreFocus: false });
    } else {
      openMenu('');
    }
  });

  triggerBtn.addEventListener('keydown', event => {
    if (selectEl.disabled) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) openMenu('');
      return;
    }
    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      closeMenu({ restoreFocus: true });
      return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      openMenu(event.key);
    }
  });

  searchInput.addEventListener('input', () => {
    renderMenu(searchInput.value);
    syncFloatingMenuPosition();
  });

  searchInput.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const max = Math.min(currentMatches.length, 120);
      for (let step = 1; step <= max; step++) {
        const next = (activeIdx + step + max) % max;
        if (!currentMatches[next]?.disabled) { activeIdx = next; break; }
      }
      highlightActive();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const max = Math.min(currentMatches.length, 120);
      for (let step = 1; step <= max; step++) {
        const next = (activeIdx - step + max) % max;
        if (!currentMatches[next]?.disabled) { activeIdx = next; break; }
      }
      highlightActive();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const chosen = currentMatches[activeIdx];
      if (chosen && !chosen.disabled) {
        commitValue(chosen.value);
      } else if (currentMatches.length === 1 && !currentMatches[0].disabled) {
        commitValue(currentMatches[0].value);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu({ restoreFocus: true });
    } else if (event.key === 'Tab') {
      closeMenu({ restoreFocus: false });
    }
  });

  listEl.addEventListener('pointerdown', event => {
    event.preventDefault();
  });

  listEl.addEventListener('click', event => {
    const btn = event.target.closest('.searchable-select-opt');
    if (!btn || btn.disabled) return;
    commitValue(btn.dataset.optValue ?? '');
  });

  clearBtn.addEventListener('pointerdown', event => event.preventDefault());
  clearBtn.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    if (selectEl.disabled) return;
    const prev = selectEl.value;
    selectEl.value = '';
    syncDisplay();
    if (selectEl.value !== prev) {
      selectEl.dispatchEvent(new Event('change', { bubbles: true }));
    }
    openMenu('');
  });

  selectEl.addEventListener('change', () => {
    if (!isOpen) syncDisplay();
  });

  selectEl.focus = () => {
    triggerBtn.focus();
  };

  const api = {
    input: searchInput,
    trigger: triggerBtn,
    wrapper,
    menu,
    sync: syncDisplay,
    reposition: syncFloatingMenuPosition,
    setPlaceholder: next => {
      if (next) currentPlaceholder = next;
      syncDisplay();
    },
    open: () => openMenu(''),
    close: () => closeMenu({ restoreFocus: false })
  };
  selectEl._searchable = api;
  syncDisplay();
  return api;
}

/**
 * Progressively renders large table row sets without blocking initial paint.
 * Frame 1 renders `initialCount` rows synchronously; remaining slices append via rAF.
 * Exposes `tbody._flushChunks()` so table sorting/export can synchronously materialize all rows on demand.
 */
export function renderChunkedRows(tbody, items, renderItemHtml, opts = {}) {
  if (!tbody) return;
  const {
    initialCount = 24,
    chunkSize = 36,
    emptyHtml = '',
    onComplete = null
  } = opts || {};

  const cancelScheduled = () => {
    if (tbody._chunkRaf) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(tbody._chunkRaf);
      else clearTimeout(tbody._chunkRaf);
      tbody._chunkRaf = 0;
    }
  };
  const scheduleFrame = fn => (typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame(fn)
    : setTimeout(fn, 0));

  cancelScheduled();
  const token = (tbody._chunkToken = (tbody._chunkToken || 0) + 1);
  tbody._flushChunks = null;

  const notifyComplete = () => {
    const parentTable = tbody.closest?.('table');
    if (parentTable) applyActiveTableFilters(parentTable);
    if (typeof onComplete === 'function') onComplete();
  };

  const list = Array.isArray(items) ? items : [];
  if (!list.length) {
    tbody.innerHTML = emptyHtml || '';
    notifyComplete();
    return;
  }

  const firstEnd = Math.min(list.length, Math.max(1, Number(initialCount) || 24));
  let initialHtml = '';
  for (let i = 0; i < firstEnd; i++) {
    initialHtml += renderItemHtml(list[i], i);
  }
  tbody.innerHTML = initialHtml;

  if (firstEnd >= list.length) {
    notifyComplete();
    return;
  }

  let cursor = firstEnd;
  const stepSize = Math.max(1, Number(chunkSize) || 36);

  const flushAll = () => {
    if (tbody._chunkToken !== token) return;
    cancelScheduled();
    if (cursor < list.length) {
      let restHtml = '';
      for (let i = cursor; i < list.length; i++) {
        restHtml += renderItemHtml(list[i], i);
      }
      if (restHtml && typeof tbody.insertAdjacentHTML === 'function') {
        tbody.insertAdjacentHTML('beforeend', restHtml);
      } else if (restHtml) {
        tbody.innerHTML += restHtml;
      }
      cursor = list.length;
    }
    tbody._flushChunks = null;
    notifyComplete();
  };
  tbody._flushChunks = flushAll;

  const step = () => {
    tbody._chunkRaf = 0;
    if (tbody._chunkToken !== token) return;
    if (tbody.isConnected === false) {
      tbody._flushChunks = null;
      return;
    }
    const end = Math.min(list.length, cursor + stepSize);
    let chunkHtml = '';
    for (let i = cursor; i < end; i++) {
      chunkHtml += renderItemHtml(list[i], i);
    }
    if (chunkHtml && typeof tbody.insertAdjacentHTML === 'function') {
      tbody.insertAdjacentHTML('beforeend', chunkHtml);
    } else if (chunkHtml) {
      tbody.innerHTML += chunkHtml;
    }
    cursor = end;
    if (cursor < list.length) {
      tbody._chunkRaf = scheduleFrame(step);
    } else {
      tbody._flushChunks = null;
      notifyComplete();
    }
  };

  tbody._chunkRaf = scheduleFrame(step);
}

// ============================================================================
// EXCEL-LIKE COLUMN HEADER FILTERS + INTEGRATED SORT POPOVER FOR ALL TABLES
// ============================================================================
export const TABLE_FILTER_EMPTY_VALUE = '(Kosong)';

const EXCLUDED_FILTER_TABLE_SELECTOR = [
  '[data-no-filter="true"]',
  '.atk-batch-table',
  '.pkwt-sheet',
  '.drv-pdf-table',
  '.cs-grid-table',
  '.stf-print-table',
  '.ocr-map-table',
  '.recruit-map-table',
  '.q-options-table',
  '.vacancy-table',
  '.hrms-diff-table',
  '.stf-matrix-table',
  '.stf-meal-table',
  '.no-col-filter'
].join(', ');

const SKIP_FILTER_HEADER_REGEX = /^(?:aksi|action|actions|cv|disc graphs|lampiran|pilih|select)$/i;

function readCleanNodeText(node) {
  if (!node) return '';
  if (node.nodeType === 3) return node.nodeValue || '';
  if (node.nodeType !== 1) return '';
  const tag = node.tagName;
  if (tag === 'SVG' || tag === 'STYLE' || tag === 'SCRIPT' || tag === 'BUTTON') return '';
  if (node.classList?.contains('searchable-select-menu') ||
      node.classList?.contains('searchable-select-clear') ||
      node.classList?.contains('searchable-select-toggle') ||
      node.classList?.contains('searchable-select-trigger') ||
      node.classList?.contains('searchable-select-search') ||
      node.classList?.contains('searchable-select-input')) {
    return '';
  }
  if (tag === 'SELECT') {
    const selOpt = node.selectedOptions?.[0];
    if (!selOpt || !selOpt.value) return '';
    return String(selOpt.textContent || selOpt.value || '').trim();
  }
  if (tag === 'INPUT') {
    const t = String(node.type || '').toLowerCase();
    if (t === 'checkbox' || t === 'radio') return node.checked ? 'Ya' : 'Tidak';
    return String(node.value || '').trim();
  }
  if (tag === 'TEXTAREA') {
    return String(node.value || '').trim();
  }
  if (tag === 'BR') return ' ';
  let out = '';
  for (let child = node.firstChild; child; child = child.nextSibling) {
    out += readCleanNodeText(child);
  }
  if (tag === 'DIV' || tag === 'P' || tag === 'LI' || tag === 'SMALL' || (tag === 'SPAN' && out)) {
    out += ' ';
  }
  return out;
}

export function extractTableCellFilterValue(cell) {
  if (!cell) return TABLE_FILTER_EMPTY_VALUE;
  const raw = cell.dataset?.filterValue !== undefined
    ? String(cell.dataset.filterValue)
    : readCleanNodeText(cell);
  const cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned === '-' || cleaned === '—') return TABLE_FILTER_EMPTY_VALUE;
  return cleaned;
}

export function isTableColumnFilterable(th, labelText = '') {
  if (!th) return false;
  if (th.dataset?.noFilter === 'true') return false;
  if (Number(th.colSpan || 1) > 1) return false;
  if (th.querySelector?.('input[type="checkbox"]')) return false;
  const cleanLabel = String(labelText || th.dataset?.colTitle || th.textContent || '').replace(/\s+/g, ' ').trim();
  if (!cleanLabel) return false;
  if (SKIP_FILTER_HEADER_REGEX.test(cleanLabel)) return false;
  return true;
}

export function computeTableHeaderColumnIndices(table) {
  const entries = [];
  const tHead = table?.tHead;
  if (!tHead?.rows?.length) return entries;
  const occupied = [];
  const rowCount = tHead.rows.length;
  for (let r = 0; r < rowCount; r++) {
    occupied[r] = occupied[r] || [];
    let colCursor = 0;
    const row = tHead.rows[r];
    for (let c = 0; c < row.cells.length; c++) {
      const th = row.cells[c];
      while (occupied[r][colCursor]) colCursor++;
      const rs = Math.max(1, Number(th.rowSpan || 1));
      const cs = Math.max(1, Number(th.colSpan || 1));
      for (let dr = 0; dr < rs; dr++) {
        occupied[r + dr] = occupied[r + dr] || [];
        for (let dc = 0; dc < cs; dc++) {
          occupied[r + dr][colCursor + dc] = true;
        }
      }
      if (cs === 1 && (r === rowCount - 1 || rs === rowCount - r)) {
        entries.push({ th, colIdx: colCursor });
      }
      colCursor += cs;
    }
  }
  return entries;
}

const tableFilterStateMap = new WeakMap();
const rowCellFilterCache = new WeakMap();
let activeFilterPopover = null;

function isEligibleDataTable(table) {
  if (!table || table.nodeType !== 1 || table.tagName !== 'TABLE') return false;
  if (!table.tHead?.rows?.length || !table.tBodies?.length) return false;
  if (typeof table.matches === 'function' && table.matches(EXCLUDED_FILTER_TABLE_SELECTOR)) return false;
  if (table.closest('#print-area, #pkwt-print-stage, .ops-print-preview-canvas')) return false;
  return true;
}

function getRowCellValues(row) {
  if (!row) return [];
  let cached = rowCellFilterCache.get(row);
  if (!cached) {
    const cells = row.cells || [];
    cached = new Array(cells.length);
    for (let i = 0; i < cells.length; i++) {
      cached[i] = extractTableCellFilterValue(cells[i]);
    }
    rowCellFilterCache.set(row, cached);
  }
  return cached;
}

function getOrCreateTableFilterState(table) {
  let state = tableFilterStateMap.get(table);
  if (!state) {
    state = { filters: new Map(), hasEverFiltered: false };
    tableFilterStateMap.set(table, state);
  }
  return state;
}

function syncTableHeaderFilterBadges(table) {
  const state = tableFilterStateMap.get(table);
  const filters = state?.filters;
  const headerEntries = computeTableHeaderColumnIndices(table);
  for (const { th, colIdx } of headerEntries) {
    const active = Boolean(filters && filters.has(colIdx));
    th.classList.toggle('th-has-filter', active);
    const btn = th.querySelector(':scope > .th-filter-btn');
    if (btn) btn.classList.toggle('is-active', active);
  }
}

export function applyActiveTableFilters(table) {
  if (!table || !table.tBodies?.length) return;
  const state = tableFilterStateMap.get(table);
  const filters = state?.filters;
  const body = table.tBodies[0];
  if (!body) return;

  const hasFilters = Boolean(filters && filters.size > 0);
  if (!hasFilters) {
    if (!state?.hasEverFiltered) {
      return;
    }
    const existingNotice = body.querySelector(':scope > tr.th-filter-empty-row');
    if (existingNotice) existingNotice.remove();
    for (let i = 0; i < body.rows.length; i++) {
      body.rows[i].classList.remove('th-filter-hidden-row');
    }
    state.hasEverFiltered = false;
    syncTableHeaderFilterBadges(table);
    return;
  }

  state.hasEverFiltered = true;
  if (typeof body._flushChunks === 'function') {
    body._flushChunks();
  }

  const existingNotice = body.querySelector(':scope > tr.th-filter-empty-row');

  const activeEntries = [...filters.entries()];
  let dataCount = 0;
  let visibleCount = 0;
  for (let i = 0; i < body.rows.length; i++) {
    const row = body.rows[i];
    if (row.classList.contains('th-filter-empty-row')) continue;
    if (row.querySelector('.table-empty, .empty')) {
      row.classList.remove('th-filter-hidden-row');
      continue;
    }
    dataCount++;
    const vals = getRowCellValues(row);
    let matches = true;
    for (let f = 0; f < activeEntries.length; f++) {
      const [colIdx, allowedSet] = activeEntries[f];
      const cellVal = colIdx < vals.length ? vals[colIdx] : TABLE_FILTER_EMPTY_VALUE;
      if (!allowedSet.has(cellVal)) {
        matches = false;
        break;
      }
    }
    row.classList.toggle('th-filter-hidden-row', !matches);
    if (matches) visibleCount++;
  }

  if (dataCount > 0 && visibleCount === 0) {
    if (!existingNotice) {
      const colSpan = Math.max(1, body.rows[0]?.cells?.length || table.tHead?.rows?.[0]?.cells?.length || 1);
      const tr = document.createElement('tr');
      tr.className = 'th-filter-empty-row';
      tr.innerHTML = `<td colspan="${colSpan}" class="empty">Tidak ada baris yang cocok dengan filter kolom.</td>`;
      body.appendChild(tr);
    }
  } else if (existingNotice) {
    existingNotice.remove();
  }

  syncTableHeaderFilterBadges(table);
}

export function refreshTableColumnFilters(table) {
  if (!isEligibleDataTable(table)) return false;
  const headerEntries = computeTableHeaderColumnIndices(table);
  for (const { th, colIdx } of headerEntries) {
    const existingBtn = th.querySelector(':scope > .th-filter-btn');
    const cleanTitle = String(th.dataset.colTitle || th.textContent || '').replace(/\s+/g, ' ').trim();
    if (!isTableColumnFilterable(th, cleanTitle)) {
      if (existingBtn) existingBtn.remove();
      continue;
    }
    th.dataset.colTitle = cleanTitle;
    th.dataset.filterColIdx = String(colIdx);
    if (!existingBtn) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'th-filter-btn';
      btn.setAttribute('aria-label', `Filter & urutkan ${cleanTitle}`);
      btn.setAttribute('aria-haspopup', 'dialog');
      btn.title = `Filter & Sort ${cleanTitle}`;
      btn.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h12l-4.5 5.2v4.1l-3 1.4V8.2L2 3z"/></svg>';
      th.appendChild(btn);
    }
  }
  syncTableHeaderFilterBadges(table);
  table.dataset.filtersInitialized = '1';
  const state = tableFilterStateMap.get(table);
  if (state?.filters?.size) applyActiveTableFilters(table);
  return true;
}

function closeExcelFilterPopover() {
  if (!activeFilterPopover) return;
  const { el, cleanup } = activeFilterPopover;
  cleanup?.();
  el?.remove();
  activeFilterPopover = null;
}

function openExcelFilterPopover(table, th, triggerBtn) {
  const alreadySame = activeFilterPopover && activeFilterPopover.triggerBtn === triggerBtn;
  closeExcelFilterPopover();
  if (alreadySame) return;

  const colIdx = Number(th.dataset.filterColIdx ?? th.cellIndex);
  const colTitle = th.dataset.colTitle || String(th.textContent || '').trim() || 'Kolom';
  const body = table.tBodies?.[0];
  if (!body) return;
  if (typeof body._flushChunks === 'function') body._flushChunks();

  const dataRows = [...body.rows].filter(r => !r.classList.contains('th-filter-empty-row') && !r.querySelector('.table-empty, .empty'));
  const valueCounts = new Map();
  for (let i = 0; i < dataRows.length; i++) {
    const vals = getRowCellValues(dataRows[i]);
    const val = colIdx < vals.length ? vals[colIdx] : TABLE_FILTER_EMPTY_VALUE;
    valueCounts.set(val, (valueCounts.get(val) || 0) + 1);
  }

  const uniqueValues = [...valueCounts.keys()].sort((a, b) => {
    if (a === TABLE_FILTER_EMPTY_VALUE) return 1;
    if (b === TABLE_FILTER_EMPTY_VALUE) return -1;
    return tableSortCollator.compare(a, b);
  });

  const state = getOrCreateTableFilterState(table);
  const activeColSet = state.filters.get(colIdx) || null;
  const draftSelected = new Set(activeColSet ? uniqueValues.filter(v => activeColSet.has(v)) : uniqueValues);
  const canSort = th.dataset.sortable !== 'false' && th.dataset.noSort !== 'true';
  const currentSortDir = th.dataset.sortDirection || '';

  const pop = document.createElement('div');
  pop.className = 'th-filter-popover';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', `Filter ${colTitle}`);
  pop.innerHTML = `
    <div class="th-filter-pop-head">
      <strong>${esc(colTitle)}</strong>
      <button type="button" class="th-filter-pop-close" aria-label="Tutup">×</button>
    </div>
    ${canSort ? `
      <div class="th-filter-sort-row">
        <button type="button" class="th-filter-sort-btn ${currentSortDir === 'asc' ? 'is-active' : ''}" data-pop-sort="asc">↑ A → Z</button>
        <button type="button" class="th-filter-sort-btn ${currentSortDir === 'desc' ? 'is-active' : ''}" data-pop-sort="desc">↓ Z → A</button>
      </div>
    ` : ''}
    <div class="th-filter-search-wrap">
      <input type="search" class="input th-filter-search" placeholder="Cari nilai kolom…">
    </div>
    <div class="th-filter-selectall">
      <label><input type="checkbox" id="th-pop-all"> <span>(Pilih Semua)</span></label>
      <span class="th-filter-count">${uniqueValues.length} nilai</span>
    </div>
    <div class="th-filter-options"></div>
    <div class="th-filter-foot">
      <button type="button" class="btn btn-secondary btn-xs" id="th-pop-clear-col">Reset</button>
      ${state.filters.size > 0 ? '<button type="button" class="btn btn-secondary btn-xs" id="th-pop-clear-all">Reset Semua</button>' : ''}
      <button type="button" class="btn btn-primary btn-xs" id="th-pop-apply">Terapkan</button>
    </div>
  `;
  document.body.appendChild(pop);

  const anchorRect = (triggerBtn || th).getBoundingClientRect();
  const popRect = pop.getBoundingClientRect();
  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 720;
  let left = Math.min(vw - popRect.width - 10, Math.max(10, anchorRect.right - popRect.width));
  if (anchorRect.left + popRect.width <= vw - 10 && left < 10) {
    left = Math.max(10, anchorRect.left);
  }
  let top = anchorRect.bottom + 6;
  if (top + popRect.height > vh - 10) {
    top = Math.max(10, anchorRect.top - popRect.height - 6);
  }
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;

  const searchEl = pop.querySelector('.th-filter-search');
  const allCb = pop.querySelector('#th-pop-all');
  const optionsEl = pop.querySelector('.th-filter-options');

  let visibleValues = uniqueValues;

  const syncSelectAllCheckbox = () => {
    if (!allCb) return;
    if (!visibleValues.length) {
      allCb.checked = false;
      allCb.indeterminate = false;
      return;
    }
    let checkedCount = 0;
    for (const v of visibleValues) {
      if (draftSelected.has(v)) checkedCount++;
    }
    allCb.checked = checkedCount === visibleValues.length;
    allCb.indeterminate = checkedCount > 0 && checkedCount < visibleValues.length;
  };

  const renderOptions = (q = '') => {
    const query = String(q || '').trim().toLowerCase();
    visibleValues = query
      ? uniqueValues.filter(v => v.toLowerCase().includes(query))
      : uniqueValues;
    if (!visibleValues.length) {
      optionsEl.innerHTML = '<div class="th-filter-no-opt">Tidak ada nilai cocok.</div>';
      syncSelectAllCheckbox();
      return;
    }
    const maxRender = 250;
    const sliced = visibleValues.slice(0, maxRender);
    optionsEl.innerHTML = sliced.map((val, idx) => `
      <label class="th-filter-option">
        <input type="checkbox" data-opt-idx="${idx}" ${draftSelected.has(val) ? 'checked' : ''}>
        <span class="th-filter-opt-lbl" title="${esc(val)}">${esc(val)}</span>
        <span class="th-filter-opt-cnt">${valueCounts.get(val) || 0}</span>
      </label>
    `).join('') + (visibleValues.length > maxRender
      ? `<div class="th-filter-no-opt">Menampilkan ${maxRender} dari ${visibleValues.length} nilai — ketik pencarian…</div>`
      : '');
    syncSelectAllCheckbox();
  };
  renderOptions('');

  optionsEl.addEventListener('change', event => {
    const cb = event.target.closest('input[type="checkbox"][data-opt-idx]');
    if (!cb) return;
    const val = visibleValues[Number(cb.dataset.optIdx)];
    if (val === undefined) return;
    if (cb.checked) draftSelected.add(val);
    else draftSelected.delete(val);
    syncSelectAllCheckbox();
  });

  allCb?.addEventListener('change', () => {
    if (allCb.checked) {
      visibleValues.forEach(v => draftSelected.add(v));
    } else {
      visibleValues.forEach(v => draftSelected.delete(v));
    }
    renderOptions(searchEl?.value || '');
  });

  searchEl?.addEventListener('input', () => {
    renderOptions(searchEl.value);
  });

  const applySelection = () => {
    if (draftSelected.size >= uniqueValues.length) {
      state.filters.delete(colIdx);
    } else {
      state.filters.set(colIdx, new Set(draftSelected));
    }
    applyActiveTableFilters(table);
    closeExcelFilterPopover();
  };

  pop.querySelector('.th-filter-pop-close')?.addEventListener('click', closeExcelFilterPopover);
  pop.querySelector('#th-pop-apply')?.addEventListener('click', applySelection);
  pop.querySelector('#th-pop-clear-col')?.addEventListener('click', () => {
    state.filters.delete(colIdx);
    applyActiveTableFilters(table);
    closeExcelFilterPopover();
  });
  pop.querySelector('#th-pop-clear-all')?.addEventListener('click', () => {
    state.filters.clear();
    applyActiveTableFilters(table);
    closeExcelFilterPopover();
  });

  pop.querySelectorAll('[data-pop-sort]').forEach(btn => {
    btn.addEventListener('click', () => {
      sortTableByColumn(th, btn.dataset.popSort);
      closeExcelFilterPopover();
    });
  });

  searchEl?.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      applySelection();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeExcelFilterPopover();
    }
  });

  const onDocDown = event => {
    if (pop.contains(event.target) || triggerBtn?.contains(event.target)) return;
    closeExcelFilterPopover();
  };
  const onDocKey = event => {
    if (event.key === 'Escape') closeExcelFilterPopover();
  };
  const onWindowScrollOrResize = event => {
    if (event?.target && pop.contains(event.target)) return;
    closeExcelFilterPopover();
  };

  document.addEventListener('pointerdown', onDocDown, true);
  document.addEventListener('keydown', onDocKey, true);
  window.addEventListener('resize', onWindowScrollOrResize);
  window.addEventListener('scroll', onWindowScrollOrResize, true);

  activeFilterPopover = {
    el: pop,
    triggerBtn,
    cleanup: () => {
      document.removeEventListener('pointerdown', onDocDown, true);
      document.removeEventListener('keydown', onDocKey, true);
      window.removeEventListener('resize', onWindowScrollOrResize);
      window.removeEventListener('scroll', onWindowScrollOrResize, true);
    }
  };
  searchEl?.focus();
}

export function initExcelTableFilters(root = typeof document !== 'undefined' ? document : null) {
  if (!root || typeof window === 'undefined') return;
  const adminShell = document.getElementById('admin-shell');
  if (!adminShell) return;

  const scanTables = () => {
    const tables = document.querySelectorAll('#admin-shell table, .modal-backdrop table');
    for (let i = 0; i < tables.length; i++) {
      if (tables[i].dataset.filtersInitialized === '1') continue;
      refreshTableColumnFilters(tables[i]);
    }
  };

  if (!window.__portalExcelFiltersInstalled) {
    window.__portalExcelFiltersInstalled = true;

    document.addEventListener('click', event => {
      const btn = event.target.closest('.th-filter-btn');
      if (!btn) return;
      event.preventDefault();
      event.stopPropagation();
      const th = btn.closest('th');
      const table = th?.closest('table');
      if (!th || !table) return;
      openExcelFilterPopover(table, th, btn);
    });

    const invalidateRowFromControlEvent = event => {
      const target = event.target;
      if (!target || target.closest?.('.th-filter-popover') || target.closest?.('[data-no-filter="true"]')) return;
      const tr = target.closest?.('#admin-shell tbody tr, .modal-backdrop tbody tr');
      if (!tr) return;
      if (rowCellFilterCache.has(tr)) rowCellFilterCache.delete(tr);
      const tbl = tr.closest('table');
      if (tbl && tableFilterStateMap.get(tbl)?.filters?.size) {
        applyActiveTableFilters(tbl);
      }
    };
    document.addEventListener('change', invalidateRowFromControlEvent, true);
    document.addEventListener('input', invalidateRowFromControlEvent, true);

    const dirtyTheadTables = new Set();
    const dirtyTbodyTables = new Set();
    let scanQueued = false;
    let fullRescanQueued = false;

    const flushQueuedScans = () => {
      scanQueued = false;
      if (fullRescanQueued) {
        fullRescanQueued = false;
        dirtyTheadTables.clear();
        dirtyTbodyTables.clear();
        scanTables();
        return;
      }
      const theadList = [...dirtyTheadTables];
      const tbodyList = [...dirtyTbodyTables];
      dirtyTheadTables.clear();
      dirtyTbodyTables.clear();
      for (let i = 0; i < theadList.length; i++) {
        const tbl = theadList[i];
        if (!tbl.isConnected) continue;
        refreshTableColumnFilters(tbl);
        dirtyTbodyTables.delete(tbl);
      }
      for (let i = 0; i < tbodyList.length; i++) {
        const tbl = tbodyList[i];
        if (!tbl.isConnected || !isEligibleDataTable(tbl)) continue;
        if (tbl.dataset.filtersInitialized !== '1') {
          refreshTableColumnFilters(tbl);
        } else if (tableFilterStateMap.get(tbl)?.filters?.size) {
          applyActiveTableFilters(tbl);
        }
      }
    };

    const scheduleFlush = () => {
      if (scanQueued) return;
      scanQueued = true;
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(flushQueuedScans);
      else setTimeout(flushQueuedScans, 0);
    };

    const isSelfFilterNode = node => node?.nodeType === 1 && (node.classList?.contains('th-filter-btn') || node.classList?.contains('th-filter-empty-row'));

    const observer = new MutationObserver(mutations => {
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        if (m.type !== 'childList') continue;
        const targetEl = m.target?.nodeType === 1 ? m.target : m.target?.parentElement;
        if (!targetEl) continue;
        if (targetEl.closest?.('.th-filter-popover, [data-no-filter="true"], .stf-matrix-table, .stf-meal-table')) continue;
        const addedOnlySelf = m.addedNodes.length > 0 && [...m.addedNodes].every(isSelfFilterNode);
        const removedOnlySelf = m.removedNodes.length > 0 && [...m.removedNodes].every(isSelfFilterNode);
        if ((addedOnlySelf || m.addedNodes.length === 0) && (removedOnlySelf || m.removedNodes.length === 0)) {
          continue;
        }
        const tbl = targetEl.closest?.('table');
        if (tbl) {
          if (!isEligibleDataTable(tbl)) continue;
          if (targetEl.closest('thead')) {
            dirtyTheadTables.add(tbl);
            scheduleFlush();
          } else if (targetEl.tagName === 'TBODY') {
            for (let n = 0; n < m.addedNodes.length; n++) {
              const node = m.addedNodes[n];
              if (node?.nodeType === 1 && node.tagName === 'TR') rowCellFilterCache.delete(node);
            }
            if (tbl.dataset.filtersInitialized !== '1' || tableFilterStateMap.get(tbl)?.filters?.size) {
              dirtyTbodyTables.add(tbl);
              scheduleFlush();
            }
          }
        } else {
          for (let n = 0; n < m.addedNodes.length; n++) {
            const node = m.addedNodes[n];
            if (node.nodeType !== 1) continue;
            if (node.tagName === 'TABLE' || node.querySelector?.('table')) {
              fullRescanQueued = true;
              scheduleFlush();
              break;
            }
          }
        }
      }
    });

    observer.observe(adminShell, { childList: true, subtree: true });
    observer.observe(document.body, { childList: true, subtree: false });
  }

  scanTables();
}

export function formatDmyTyping(raw = '') {
  const cleaned = String(raw ?? '').replace(/[/.]/g, '-').replace(/[^\d-]/g, '');
  if (!cleaned) return '';
  if (cleaned.includes('-')) {
    const parts = cleaned.split('-');
    const dd = (parts[0] || '').slice(0, 2);
    const mm = (parts[1] || '').slice(0, 2);
    const yyyy = (parts.slice(2).join('') || '').slice(0, 4);
    if (parts.length >= 3) return `${dd}-${mm}-${yyyy}`;
    return `${dd}-${mm}`;
  }
  const digits = cleaned.slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
  return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
}

export function parseDmyToIso(raw = '') {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    const y = Number(dmy[3]);
    if (validatedUtcMs(y, m - 1, d) === null) return '';
    return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  const iso = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (validatedUtcMs(y, m - 1, d) === null) return '';
    return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  return '';
}

let dmyGlobalObserverStarted = false;

export function enhanceDmyDateInputs(root = document) {
  if (typeof document === 'undefined' || !root) return;
  const nativeProtoDesc = typeof HTMLInputElement !== 'undefined'
    ? Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')
    : null;
  const skipSelector = '.dmy-date-wrap, .pkwt-print-sheet, #pkwt-print-stage, .ops-print-preview-canvas, [data-no-dmy-wrap="true"]';

  const wrapSingle = native => {
    if (!native || native.nodeType !== 1 || native.tagName !== 'INPUT') return;
    if (String(native.getAttribute('type') || native.type || '').toLowerCase() !== 'date') return;
    if (native.dataset.dmyBound === '1' || native.classList.contains('dmy-date-native')) return;
    if (native.closest(skipSelector)) return;
    const parent = native.parentNode;
    if (!parent) return;

    native.dataset.dmyBound = '1';
    const wrap = document.createElement('span');
    wrap.className = 'dmy-date-wrap';

    const display = document.createElement('input');
    display.type = 'text';
    display.className = `${native.className || 'input'} dmy-date-display`.trim();
    display.placeholder = 'dd-mm-yyyy';
    display.maxLength = 10;
    display.autocomplete = 'off';
    display.setAttribute('inputmode', 'numeric');
    if (native.getAttribute('aria-label')) display.setAttribute('aria-label', native.getAttribute('aria-label'));
    if (native.getAttribute('title')) display.setAttribute('title', native.getAttribute('title'));

    const calBtn = document.createElement('button');
    calBtn.type = 'button';
    calBtn.className = 'dmy-date-cal-btn';
    calBtn.tabIndex = -1;
    calBtn.setAttribute('aria-label', 'Pilih tanggal');
    calBtn.title = 'Pilih tanggal';
    calBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>';

    parent.replaceChild(wrap, native);
    wrap.append(display, calBtn, native);

    native.classList.add('dmy-date-native');
    native.tabIndex = -1;
    native.setAttribute('aria-hidden', 'true');

    const getNativeVal = () => (nativeProtoDesc?.get ? nativeProtoDesc.get.call(native) : native.value) || '';
    const setNativeVal = nextIso => {
      if (nativeProtoDesc?.set) nativeProtoDesc.set.call(native, nextIso);
      else native.value = nextIso;
    };

    let lastCommittedIso = getNativeVal();
    const syncState = () => {
      const disabled = Boolean(native.disabled);
      const readOnly = Boolean(native.readOnly);
      display.disabled = disabled;
      display.readOnly = readOnly;
      calBtn.disabled = disabled || readOnly;
    };
    const syncDisplayFromNative = () => {
      const curIso = getNativeVal();
      lastCommittedIso = curIso;
      display.value = curIso ? formatDmyDash(curIso, '') : '';
      syncState();
    };

    if (nativeProtoDesc?.get && nativeProtoDesc?.set) {
      try {
        Object.defineProperty(native, 'value', {
          configurable: true,
          get() {
            return nativeProtoDesc.get.call(this);
          },
          set(val) {
            nativeProtoDesc.set.call(this, val);
            syncDisplayFromNative();
          }
        });
      } catch {}
    }

    syncDisplayFromNative();

    if (typeof MutationObserver !== 'undefined') {
      const attrObs = new MutationObserver(syncState);
      attrObs.observe(native, { attributes: true, attributeFilter: ['disabled', 'readonly'] });
    }

    display.addEventListener('input', () => {
      const formatted = formatDmyTyping(display.value);
      if (formatted !== display.value) display.value = formatted;
      if (!formatted) {
        setNativeVal('');
      } else {
        const iso = parseDmyToIso(formatted);
        if (iso) setNativeVal(iso);
      }
    });

    const commitDisplay = () => {
      const trimmed = display.value.trim();
      const prevIso = lastCommittedIso;
      if (!trimmed) {
        setNativeVal('');
        lastCommittedIso = '';
        if (prevIso !== '') {
          native.dispatchEvent(new Event('input', { bubbles: true }));
          native.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return;
      }
      const iso = parseDmyToIso(trimmed);
      if (iso) {
        setNativeVal(iso);
        display.value = formatDmyDash(iso, '');
        lastCommittedIso = iso;
        if (iso !== prevIso) {
          native.dispatchEvent(new Event('input', { bubbles: true }));
          native.dispatchEvent(new Event('change', { bubbles: true }));
        }
      } else {
        display.value = prevIso ? formatDmyDash(prevIso, '') : '';
      }
    };

    display.addEventListener('change', commitDisplay);
    display.addEventListener('keydown', evt => {
      if (evt.key === 'Enter') {
        commitDisplay();
      }
    });

    native.addEventListener('input', syncDisplayFromNative);
    native.addEventListener('change', syncDisplayFromNative);

    calBtn.addEventListener('click', evt => {
      evt.preventDefault();
      if (display.disabled || display.readOnly) return;
      try {
        if (typeof native.showPicker === 'function') native.showPicker();
        else {
          native.focus();
          native.click();
        }
      } catch {
        display.focus();
      }
    });
  };

  if (root.nodeType === 1 && root.tagName === 'INPUT') {
    wrapSingle(root);
  }
  root.querySelectorAll?.('input[type="date"]').forEach(wrapSingle);

  if (!dmyGlobalObserverStarted && typeof MutationObserver !== 'undefined' && document.body) {
    dmyGlobalObserverStarted = true;
    const obs = new MutationObserver(mutations => {
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        if (m.type !== 'childList' || !m.addedNodes.length) continue;
        for (let j = 0; j < m.addedNodes.length; j++) {
          const n = m.addedNodes[j];
          if (!n || n.nodeType !== 1) continue;
          if (n.classList?.contains('dmy-date-wrap') || n.classList?.contains('dmy-date-display') || n.classList?.contains('dmy-date-cal-btn')) continue;
          if (n.tagName === 'INPUT') {
            wrapSingle(n);
          } else if (n.querySelectorAll) {
            n.querySelectorAll('input[type="date"]').forEach(wrapSingle);
          }
        }
      }
    });
    obs.observe(document.body, { childList: true, subtree: true });
  }
}

if (typeof document !== 'undefined') {
  if (document.getElementById('admin-shell')) {
    initExcelTableFilters(document);
  }
  if (document.body) {
    enhanceDmyDateInputs(document);
  } else if (typeof document.addEventListener === 'function') {
    document.addEventListener('DOMContentLoaded', () => enhanceDmyDateInputs(document), { once: true });
  }
}



