// Pure business logic for Attendance Suite -> Employee Asistance (unit-tested via node:test)

export const ASSISTANCE_FOLLOW_UP_TYPES = [
  'Engagement',
  'Teguran Lisan',
  'Surat Peringatan'
];

export const ASSISTANCE_ALERT_RULES = {
  S: {
    code: 'S',
    label: 'Sakit >= 3 Hari',
    minDays: 3
  },
  A: {
    code: 'A',
    label: 'Mangkir (A) >= 1 Hari',
    minDays: 1
  }
};

function normNikToken(raw = '') {
  return String(raw || '').trim().replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

function normIsoDateToken(raw = '') {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  return '';
}

export function normalizeFollowUpType(raw = '') {
  const clean = String(raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!clean) return 'Engagement';
  if (clean === 'engagement') return 'Engagement';
  if (clean === 'teguran lisan' || clean === 'teguran') return 'Teguran Lisan';
  if (clean === 'surat peringatan' || clean === 'sp') return 'Surat Peringatan';
  const matched = ASSISTANCE_FOLLOW_UP_TYPES.find(t => t.toLowerCase() === clean);
  return matched || 'Engagement';
}

export function normalizeFollowUpList(raw = []) {
  let list = raw;
  if (typeof list === 'string') {
    try {
      list = JSON.parse(list);
    } catch {
      list = [];
    }
  }
  if (!Array.isArray(list)) return [];
  const normalized = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const typeRaw = String(item.type || item.jenis || '').trim();
    const dateRaw = normIsoDateToken(item.date || item.tanggal || '');
    const noteRaw = String(item.note || item.catatan || '').trim();
    if (!typeRaw && !dateRaw && !noteRaw) continue;
    normalized.push({
      type: normalizeFollowUpType(typeRaw),
      date: dateRaw,
      note: noteRaw
    });
  }
  return normalized;
}

export function buildAutoAlertKey({ norm_nik = '', employee_no = '', period_key = '', trigger_code = '' } = {}) {
  const nik = normNikToken(norm_nik || employee_no);
  const code = String(trigger_code || '').trim().toUpperCase();
  const pKey = String(period_key || '').trim();
  if (!nik || !code || code === 'MANUAL') return '';
  return `${nik}::${pKey}::${code}`;
}

export function detectAssistanceCandidatesFromPeriodResult(periodResult = {}, { periodKey = '' } = {}) {
  const summaries = Array.isArray(periodResult?.summaries) ? periodResult.summaries : [];
  const pKey = String(
    periodKey ||
    (periodResult?.window?.startDate && periodResult?.window?.endDate
      ? `${periodResult.window.startDate}__${periodResult.window.endDate}`
      : '')
  ).trim();
  const out = [];

  for (const s of summaries) {
    if (!s || typeof s !== 'object') continue;
    const empNo = String(s.employee_no || '').trim();
    const normNik = normNikToken(s.norm_nik || empNo);
    const empName = String(s.employee_name || '').trim();
    const dept = String(s.department || '').trim();
    const days = Array.isArray(s.days) ? s.days : [];
    const sDates = [];
    const aDates = [];

    for (const d of days) {
      const code = String(d?.code || d?.final_code || d?.auto_code || '').trim().toUpperCase();
      const dt = String(d?.work_date || '').trim();
      if (!dt) continue;
      if (code === 'S') sDates.push(dt);
      else if (code === 'A') aDates.push(dt);
    }

    sDates.sort();
    aDates.sort();

    if (sDates.length >= ASSISTANCE_ALERT_RULES.S.minDays) {
      out.push({
        employee_id: s.employee_id || null,
        employee_no: empNo,
        norm_nik: normNik,
        employee_name: empName,
        department: dept,
        alert_type: ASSISTANCE_ALERT_RULES.S.label,
        alert_source: 'auto',
        trigger_code: 'S',
        trigger_count: sDates.length,
        trigger_dates: sDates,
        period_key: pKey
      });
    }

    if (aDates.length >= ASSISTANCE_ALERT_RULES.A.minDays) {
      out.push({
        employee_id: s.employee_id || null,
        employee_no: empNo,
        norm_nik: normNik,
        employee_name: empName,
        department: dept,
        alert_type: ASSISTANCE_ALERT_RULES.A.label,
        alert_source: 'auto',
        trigger_code: 'A',
        trigger_count: aDates.length,
        trigger_dates: aDates,
        period_key: pKey
      });
    }
  }

  return out.sort((x, y) => {
    const codeCmp = String(x.trigger_code || '').localeCompare(String(y.trigger_code || ''));
    if (codeCmp !== 0) return codeCmp;
    const cntDiff = Number(y.trigger_count || 0) - Number(x.trigger_count || 0);
    if (cntDiff !== 0) return cntDiff;
    return String(x.employee_name || '').localeCompare(String(y.employee_name || ''), 'id');
  });
}

export function mergeAssistanceRecordsAndCandidates(
  savedRecords = [],
  candidates = [],
  { periodKey = '', includeAllSaved = false } = {}
) {
  const safeSaved = Array.isArray(savedRecords) ? savedRecords : [];
  const safeCands = Array.isArray(candidates) ? candidates : [];
  const activePeriodKey = String(periodKey || '').trim();

  const savedByAutoKey = new Map();
  const dismissedKeys = new Set();
  const rows = [];

  for (const rec of safeSaved) {
    if (!rec || typeof rec !== 'object') continue;
    const normalized = {
      ...rec,
      norm_nik: normNikToken(rec.norm_nik || rec.employee_no),
      follow_ups: normalizeFollowUpList(rec.follow_ups),
      trigger_dates: Array.isArray(rec.trigger_dates) ? [...rec.trigger_dates] : [],
      feedback: String(rec.feedback || '').trim(),
      feedback_date: normIsoDateToken(rec.feedback_date || ''),
      notes: String(rec.notes || '').trim(),
      status: String(rec.status || 'open').trim() || 'open',
      isUnsavedAuto: false
    };

    const autoKey = normalized.alert_source === 'auto'
      ? buildAutoAlertKey(normalized)
      : '';

    if (normalized.status === 'dismissed') {
      if (autoKey) dismissedKeys.add(autoKey);
      continue;
    }

    if (autoKey) {
      savedByAutoKey.set(autoKey, normalized);
    }

    const matchesPeriod = !activePeriodKey || !normalized.period_key || normalized.period_key === activePeriodKey;
    if (includeAllSaved || matchesPeriod) {
      rows.push(normalized);
    }
  }

  for (const cand of safeCands) {
    if (!cand || typeof cand !== 'object') continue;
    const candPeriodKey = String(cand.period_key || activePeriodKey).trim();
    const autoKey = buildAutoAlertKey({ ...cand, period_key: candPeriodKey });
    if (!autoKey || dismissedKeys.has(autoKey)) continue;

    const existing = savedByAutoKey.get(autoKey);
    if (existing) {
      existing.trigger_count = Number(cand.trigger_count || existing.trigger_count || 0);
      existing.trigger_dates = Array.isArray(cand.trigger_dates) ? [...cand.trigger_dates] : existing.trigger_dates;
      if (!existing.employee_name && cand.employee_name) existing.employee_name = cand.employee_name;
      if (!existing.department && cand.department) existing.department = cand.department;
      continue;
    }

    rows.push({
      id: `auto::${autoKey}`,
      employee_id: cand.employee_id || null,
      employee_no: String(cand.employee_no || '').trim(),
      norm_nik: normNikToken(cand.norm_nik || cand.employee_no),
      employee_name: String(cand.employee_name || '').trim(),
      department: String(cand.department || '').trim(),
      alert_type: String(cand.alert_type || '').trim(),
      alert_source: 'auto',
      trigger_code: String(cand.trigger_code || '').trim().toUpperCase() || 'A',
      trigger_count: Number(cand.trigger_count || 0),
      trigger_dates: Array.isArray(cand.trigger_dates) ? [...cand.trigger_dates] : [],
      period_key: candPeriodKey,
      follow_ups: [],
      feedback: '',
      feedback_date: '',
      notes: '',
      status: 'open',
      isUnsavedAuto: true
    });
  }

  return rows.sort((a, b) => {
    const aHasFollow = Array.isArray(a.follow_ups) && a.follow_ups.length > 0 ? 1 : 0;
    const bHasFollow = Array.isArray(b.follow_ups) && b.follow_ups.length > 0 ? 1 : 0;
    if (aHasFollow !== bHasFollow) return aHasFollow - bHasFollow;
    const aAuto = a.alert_source === 'auto' ? 0 : 1;
    const bAuto = b.alert_source === 'auto' ? 0 : 1;
    if (aAuto !== bAuto) return aAuto - bAuto;
    const nameCmp = String(a.employee_name || '').localeCompare(String(b.employee_name || ''), 'id');
    if (nameCmp !== 0) return nameCmp;
    return String(a.alert_type || '').localeCompare(String(b.alert_type || ''), 'id');
  });
}

function formatDmyShort(iso = '') {
  const s = normIsoDateToken(iso);
  if (!s) return '';
  const [y, m, d] = s.split('-');
  return `${d}-${m}-${y}`;
}

export function formatFollowUpsText(followUps = []) {
  const list = normalizeFollowUpList(followUps);
  if (!list.length) return '-';
  return list
    .map((item, idx) => {
      const dt = item.date ? formatDmyShort(item.date) : '';
      const base = dt ? `${item.type} (${dt})` : item.type;
      const withNote = item.note ? `${base} - ${item.note}` : base;
      return list.length > 1 ? `${idx + 1}. ${withNote}` : withNote;
    })
    .join('\n');
}

export function formatFeedbackText(record = {}) {
  const fb = String(record?.feedback || '').trim();
  const dt = formatDmyShort(record?.feedback_date || '');
  if (!fb && !dt) return '-';
  if (fb && dt) return `${fb} (${dt})`;
  return fb || dt;
}

export function buildAssistanceExportAoa(rows = []) {
  const header = [
    'No',
    'Nama',
    'NIK',
    'Jenis Alert',
    'Jenis Tindak lanjut / tanggal',
    'Feed back / tanggal',
    'Keterangan'
  ];
  const body = (Array.isArray(rows) ? rows : []).map((row, idx) => {
    const datesText = Array.isArray(row.trigger_dates) && row.trigger_dates.length
      ? ` (${row.trigger_dates.map(formatDmyShort).filter(Boolean).join(', ')})`
      : '';
    return [
      idx + 1,
      String(row.employee_name || '-'),
      String(row.employee_no || '-'),
      `${String(row.alert_type || '-')}${datesText}`,
      formatFollowUpsText(row.follow_ups),
      formatFeedbackText(row),
      String(row.notes || '-')
    ];
  });
  return [header, ...body];
}
