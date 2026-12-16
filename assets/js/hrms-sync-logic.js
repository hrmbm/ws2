import {
  normalizeCompanyEntity,
  normalizeEmployeeGender,
  normalizeEmployeeRecordUppercase,
  normalizeEmploymentStatus,
  normalizeHomeBase,
  normalizeLoginIdentifier,
  isRootAdminAccount,
  parseSpreadsheetDateToIso,
  formatDmyDash,
  formatEmployeeExportRow
} from './workspace-logic.js?v=20261124-hrga-workspace-22';

export const HRMS_DEFAULT_WEB_APP_URL =
  'https://script.google.com/macros/s/AKfycbzyc9LfxrFkguMja6eUhSh6ZcwsUl9-dLKhZ7BA5eoBMFWG9PDiLCpp3YFN1QgdjAIXHg/exec';

export const HRMS_CONNECTOR_SETTINGS_KEY = 'hrms_connector_config_v1';
export const DEMO_HRMS_CONNECTOR_KEY = 'hrga_demo_hrms_connector_v1';

const ABSENSI_MONTHS_UPPER = [
  'JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI',
  'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER'
];

export const ABSENSI_MONTHS_JAN_TO_NOV = ABSENSI_MONTHS_UPPER.slice(0, 11);

const CUTI_MONTHS_TITLE = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

export function normalizeHrmsConnectorConfig(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawUrl = String(src.webAppUrl || '').trim();
  const postAccessMode = String(src.postAccessMode || '').trim() === 'selected_users'
    ? 'selected_users'
    : 'root_admin_only';
  const rawAllowed = Array.isArray(src.postAllowedNiks) ? src.postAllowedNiks : [];
  const seenNiks = new Set();
  const postAllowedNiks = [];
  for (const val of rawAllowed) {
    const clean = String(val || '').trim().replace(/\s+/g, ' ').toUpperCase();
    const norm = normalizeLoginIdentifier(clean);
    if (!norm || seenNiks.has(norm)) continue;
    seenNiks.add(norm);
    postAllowedNiks.push(clean);
  }
  return {
    webAppUrl: rawUrl || HRMS_DEFAULT_WEB_APP_URL,
    email: String(src.email || '').trim(),
    password: String(src.password || ''),
    postAccessMode,
    postAllowedNiks,
    updatedAt: String(src.updatedAt || '')
  };
}

export function canUserPostToHrms(profile = {}, cfg = {}) {
  if (!profile || typeof profile !== 'object') return false;
  if (isRootAdminAccount(profile)) return true;
  const normCfg = normalizeHrmsConnectorConfig(cfg);
  if (normCfg.postAccessMode !== 'selected_users') return false;
  const allowedSet = new Set((normCfg.postAllowedNiks || []).map(v => normalizeLoginIdentifier(v)).filter(Boolean));
  if (!allowedSet.size) return false;
  const userToken = normalizeLoginIdentifier(profile.username || '');
  const nikToken = normalizeLoginIdentifier(profile.employeeNik || profile.employee_nik || '');
  return (Boolean(userToken) && allowedSet.has(userToken)) || (Boolean(nikToken) && allowedSet.has(nikToken));
}

export function hasCompleteHrmsConnectorConfig(cfg = {}) {
  const norm = normalizeHrmsConnectorConfig(cfg);
  return Boolean(norm.webAppUrl && norm.email && norm.password);
}

export const HRMS_SYNC_FIELDS = [
  { key: 'full_name', hrmsHeader: 'NAMA', label: 'Nama', kind: 'upper' },
  { key: 'employee_no', hrmsHeader: 'NIK', label: 'Employee NIK', kind: 'nik' },
  { key: 'department', hrmsHeader: 'DEPARTEMENT', label: 'Departement', kind: 'upper' },
  { key: 'join_date', hrmsHeader: 'TGL MASUK', label: 'Tgl Masuk', kind: 'date' },
  { key: 'position', hrmsHeader: 'JABATAN', label: 'Jabatan', kind: 'upper' },
  { key: 'contract_start_date', hrmsHeader: 'MULAI KONTRAK', label: 'Mulai Kontrak', kind: 'date' },
  { key: 'contract_end_date', hrmsHeader: 'KONTRAK BERAKHIR', label: 'Kontrak Berakhir', kind: 'date' },
  { key: 'address', hrmsHeader: 'ALAMAT', label: 'Alamat', kind: 'text_ci' },
  { key: 'ktp_nik', hrmsHeader: 'NIK2', label: 'NIK KTP (Nik2)', kind: 'digits' },
  { key: 'birth_place', hrmsHeader: 'TEMPAT LAHIR', label: 'Tempat Lahir', kind: 'text_ci' },
  { key: 'birth_date', hrmsHeader: 'TANGGAL LAHIR', label: 'Tanggal Lahir', kind: 'date' },
  { key: 'phone', hrmsHeader: 'NO. TELP', label: 'No. Telp', kind: 'phone' },
  { key: 'employment_status', hrmsHeader: 'STATUS', label: 'Status', kind: 'status' },
  { key: 'education', hrmsHeader: 'PENDIDIKAN', label: 'Pendidikan', kind: 'upper' },
  { key: 'gender', hrmsHeader: 'JENIS KELAMIN', label: 'Jenis Kelamin', kind: 'gender' },
  { key: 'religion', hrmsHeader: 'AGAMA', label: 'Agama', kind: 'text_ci' },
  { key: 'home_base', hrmsHeader: 'HOME BASE', label: 'Home Base', kind: 'home_base' },
  { key: 'company_entity', hrmsHeader: 'PERUSAHAAN', label: 'Perusahaan', kind: 'company' }
];

const HEADER_TO_FIELD_MAP = new Map([
  ['nama', 'full_name'],
  ['name', 'full_name'],
  ['fullname', 'full_name'],
  ['nik', 'employee_no'],
  ['employeenik', 'employee_no'],
  ['employeeno', 'employee_no'],
  ['departement', 'department'],
  ['department', 'department'],
  ['dept', 'department'],
  ['tglmasuk', 'join_date'],
  ['tanggalmasuk', 'join_date'],
  ['joindate', 'join_date'],
  ['jabatan', 'position'],
  ['position', 'position'],
  ['mulaikontrak', 'contract_start_date'],
  ['contractstart', 'contract_start_date'],
  ['contractstartdate', 'contract_start_date'],
  ['kontrakberakhir', 'contract_end_date'],
  ['akhirkontrak', 'contract_end_date'],
  ['contractend', 'contract_end_date'],
  ['contractenddate', 'contract_end_date'],
  ['alamat', 'address'],
  ['address', 'address'],
  ['nik2', 'ktp_nik'],
  ['ktpnik', 'ktp_nik'],
  ['noktp', 'ktp_nik'],
  ['idcardnik', 'ktp_nik'],
  ['tempatlahir', 'birth_place'],
  ['birthplace', 'birth_place'],
  ['tanggallahir', 'birth_date'],
  ['tgllahir', 'birth_date'],
  ['birthdate', 'birth_date'],
  ['notelp', 'phone'],
  ['notelpon', 'phone'],
  ['notelepon', 'phone'],
  ['phone', 'phone'],
  ['phoneno', 'phone'],
  ['status', 'employment_status'],
  ['employmentstatus', 'employment_status'],
  ['pendidikan', 'education'],
  ['education', 'education'],
  ['jeniskelamin', 'gender'],
  ['gender', 'gender'],
  ['agama', 'religion'],
  ['religion', 'religion'],
  ['homebase', 'home_base'],
  ['perusahaan', 'company_entity'],
  ['company', 'company_entity'],
  ['companyentity', 'company_entity']
]);

function normalizeHeaderToken(raw = '') {
  return String(raw ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function cleanScalar(val) {
  if (val === null || val === undefined) return '';
  const str = String(val).trim().replace(/\s+/g, ' ');
  if (!str || str === '-' || str === '—' || str.toLowerCase() === 'null' || str.toLowerCase() === 'undefined') {
    return '';
  }
  return str;
}

export function normalizeHrmsValue(fieldDef, rawValue) {
  const kind = typeof fieldDef === 'string'
    ? (HRMS_SYNC_FIELDS.find(f => f.key === fieldDef)?.kind || 'text_ci')
    : (fieldDef?.kind || 'text_ci');
  if (kind === 'date') {
    const isoDirect = parseSpreadsheetDateToIso(rawValue);
    if (isoDirect) {
      return { value: isoDirect, compareKey: isoDirect, display: formatDmyDash(isoDirect) || isoDirect };
    }
  }
  const raw = cleanScalar(rawValue);
  if (!raw) return { value: '', compareKey: '', display: '—' };

  if (kind === 'date') {
    const iso = parseSpreadsheetDateToIso(raw);
    if (iso) {
      return { value: iso, compareKey: iso, display: formatDmyDash(iso) || iso };
    }
    return { value: raw, compareKey: raw.toLowerCase(), display: raw };
  }

  if (kind === 'nik' || kind === 'upper') {
    const up = raw.toUpperCase();
    return { value: up, compareKey: up, display: up };
  }

  if (kind === 'digits') {
    const digits = raw.replace(/\D/g, '');
    const out = digits || raw;
    return { value: out, compareKey: out, display: out };
  }

  if (kind === 'phone') {
    const cleaned = raw.replace(/\.0$/, '').trim();
    const digits = cleaned.replace(/\D/g, '');
    const normalizedPhoneCompare = digits.startsWith('62')
      ? `0${digits.slice(2)}`
      : (digits.startsWith('8') ? `0${digits}` : (digits || cleaned.toLowerCase()));
    return { value: cleaned, compareKey: normalizedPhoneCompare, display: cleaned };
  }

  if (kind === 'status') {
    const st = normalizeEmploymentStatus(raw);
    return { value: st, compareKey: st.toUpperCase(), display: st };
  }

  if (kind === 'gender') {
    const g = normalizeEmployeeGender(raw);
    return { value: g, compareKey: g.toLowerCase(), display: g };
  }

  if (kind === 'home_base') {
    const hb = normalizeHomeBase(raw);
    return { value: hb, compareKey: hb.toUpperCase(), display: hb };
  }

  if (kind === 'company') {
    const comp = normalizeCompanyEntity(raw);
    return { value: comp, compareKey: comp.toUpperCase(), display: comp };
  }

  return { value: raw, compareKey: raw.toLowerCase(), display: raw };
}

export function mapHrmsRowToWorkspaceEmployee(rawRow = {}) {
  const mapped = {};
  for (const [rawKey, rawVal] of Object.entries(rawRow || {})) {
    if (rawKey === '_rowNumber') {
      const rowNum = Number(rawVal);
      if (Number.isFinite(rowNum) && rowNum > 0) mapped._hrmsRowNumber = rowNum;
      continue;
    }
    const target = HEADER_TO_FIELD_MAP.get(normalizeHeaderToken(rawKey));
    if (!target) continue;
    const norm = normalizeHrmsValue(target, rawVal);
    mapped[target] = target.endsWith('_date') || target === 'join_date' || target === 'birth_date'
      ? (norm.value || null)
      : norm.value;
  }
  const normalized = normalizeEmployeeRecordUppercase({
    full_name: mapped.full_name || '',
    employee_no: mapped.employee_no || '',
    department: mapped.department || '',
    join_date: mapped.join_date || null,
    position: mapped.position || '',
    contract_start_date: mapped.contract_start_date || null,
    contract_end_date: mapped.contract_end_date || null,
    address: mapped.address || '',
    ktp_nik: mapped.ktp_nik || '',
    birth_place: mapped.birth_place || '',
    birth_date: mapped.birth_date || null,
    phone: mapped.phone || '',
    employment_status: mapped.employment_status || 'KONTRAK',
    education: mapped.education || '',
    gender: mapped.gender || '',
    religion: mapped.religion || '',
    home_base: mapped.home_base || 'PASURUAN',
    company_entity: mapped.company_entity || 'MITRA'
  });
  if (mapped._hrmsRowNumber) normalized._hrmsRowNumber = mapped._hrmsRowNumber;
  return normalized;
}

export function formatWorkspaceEmployeeToHrmsRow(employee = {}, applicant = null) {
  const exp = formatEmployeeExportRow(employee, applicant);
  const dateOrBlank = v => {
    const clean = cleanScalar(v);
    return clean || '';
  };
  return {
    NAMA: exp.Nama || '',
    NIK: exp.Nik || '',
    DEPARTEMENT: exp.Departement || '',
    'TGL MASUK': dateOrBlank(exp['Tgl Masuk']),
    JABATAN: exp.Jabatan || '',
    'MULAI KONTRAK': dateOrBlank(exp['Mulai Kontrak']),
    'KONTRAK BERAKHIR': dateOrBlank(exp['Kontrak Berakhir']),
    ALAMAT: exp.Alamat || '',
    NIK2: exp.Nik2 || '',
    'TEMPAT LAHIR': exp['Tempat Lahir'] || '',
    'TANGGAL LAHIR': dateOrBlank(exp['Tanggal Lahir']),
    'NO. TELP': exp['No. Telp'] || '',
    STATUS: exp.Status || '',
    PENDIDIKAN: exp.Pendidikan || '',
    'JENIS KELAMIN': exp['Jenis Kelamin'] || '',
    AGAMA: exp.Agama || '',
    'HOME BASE': exp['Home Base'] || '',
    PERUSAHAAN: exp.Perusahaan || ''
  };
}

function hydrateWorkspaceComparable(employee = {}, applicant = null) {
  const exp = formatEmployeeExportRow(employee, applicant);
  return {
    full_name: exp.Nama || '',
    employee_no: employee.employee_no || exp.Nik || '',
    department: exp.Departement || '',
    join_date: parseSpreadsheetDateToIso(employee.join_date || exp['Tgl Masuk']) || '',
    position: exp.Jabatan || '',
    contract_start_date: parseSpreadsheetDateToIso(employee.contract_start_date || exp['Mulai Kontrak']) || '',
    contract_end_date: parseSpreadsheetDateToIso(employee.contract_end_date || exp['Kontrak Berakhir']) || '',
    address: exp.Alamat || '',
    ktp_nik: exp.Nik2 || '',
    birth_place: exp['Tempat Lahir'] || '',
    birth_date: parseSpreadsheetDateToIso(employee.birth_date || exp['Tanggal Lahir']) || '',
    phone: exp['No. Telp'] || '',
    employment_status: exp.Status || '',
    education: exp.Pendidikan || '',
    gender: exp['Jenis Kelamin'] || '',
    religion: exp.Agama || '',
    home_base: exp['Home Base'] || '',
    company_entity: exp.Perusahaan || ''
  };
}

export function normalizeEmployeeMatchKey(value = '') {
  const token = String(value ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return token.length >= 2 ? token : '';
}

export function computeHrmsSyncComparison(hrmsRawRows = [], workspaceEmployees = [], applicants = []) {
  const applicantById = new Map((applicants || []).map(a => [a.id, a]));
  const wsByNik = new Map();
  const hrmsByNik = new Map();

  for (const emp of workspaceEmployees || []) {
    const key = normalizeEmployeeMatchKey(emp?.employee_no || '');
    if (!key || wsByNik.has(key)) continue;
    const applicant = emp.applicant_id ? (applicantById.get(emp.applicant_id) || null) : null;
    wsByNik.set(key, {
      raw: emp,
      applicant,
      comparable: hydrateWorkspaceComparable(emp, applicant)
    });
  }

  for (const rawRow of hrmsRawRows || []) {
    const mapped = mapHrmsRowToWorkspaceEmployee(rawRow);
    const key = normalizeEmployeeMatchKey(mapped.employee_no || '');
    if (!key || hrmsByNik.has(key)) continue;
    hrmsByNik.set(key, {
      raw: rawRow,
      comparable: mapped,
      rowNumber: mapped._hrmsRowNumber || null
    });
  }

  const allKeys = new Set([...wsByNik.keys(), ...hrmsByNik.keys()]);
  const items = [];
  let diffCount = 0;
  let workspaceOnlyCount = 0;
  let hrmsOnlyCount = 0;
  let identicalCount = 0;
  let totalFieldDiffs = 0;

  for (const key of allKeys) {
    const ws = wsByNik.get(key) || null;
    const hr = hrmsByNik.get(key) || null;

    if (ws && hr) {
      const diffs = [];
      for (const field of HRMS_SYNC_FIELDS) {
        if (field.key === 'employee_no') continue;
        const wsNorm = normalizeHrmsValue(field, ws.comparable[field.key]);
        const hrNorm = normalizeHrmsValue(field, hr.comparable[field.key]);
        if (wsNorm.compareKey !== hrNorm.compareKey) {
          diffs.push({
            key: field.key,
            hrmsHeader: field.hrmsHeader,
            label: field.label,
            workspaceValue: wsNorm.value,
            workspaceDisplay: wsNorm.display,
            hrmsValue: hrNorm.value,
            hrmsDisplay: hrNorm.display
          });
        }
      }
      if (diffs.length > 0) {
        diffCount += 1;
        totalFieldDiffs += diffs.length;
        items.push({
          id: key,
          kind: 'diff',
          employee_no: ws.comparable.employee_no || hr.comparable.employee_no,
          full_name: ws.comparable.full_name || hr.comparable.full_name,
          hrmsRowNumber: hr.rowNumber,
          workspaceEmployee: ws.comparable,
          hrmsEmployee: hr.comparable,
          workspaceRaw: ws.raw,
          workspaceApplicant: ws.applicant,
          hrmsRaw: hr.raw,
          diffs
        });
      } else {
        identicalCount += 1;
        items.push({
          id: key,
          kind: 'identical',
          employee_no: ws.comparable.employee_no || hr.comparable.employee_no,
          full_name: ws.comparable.full_name || hr.comparable.full_name,
          hrmsRowNumber: hr.rowNumber,
          workspaceEmployee: ws.comparable,
          hrmsEmployee: hr.comparable,
          workspaceRaw: ws.raw,
          workspaceApplicant: ws.applicant,
          hrmsRaw: hr.raw,
          diffs: []
        });
      }
    } else if (ws && !hr) {
      workspaceOnlyCount += 1;
      items.push({
        id: key,
        kind: 'workspace_only',
        employee_no: ws.comparable.employee_no,
        full_name: ws.comparable.full_name,
        hrmsRowNumber: null,
        workspaceEmployee: ws.comparable,
        hrmsEmployee: null,
        workspaceRaw: ws.raw,
        workspaceApplicant: ws.applicant,
        hrmsRaw: null,
        diffs: []
      });
    } else if (hr && !ws) {
      hrmsOnlyCount += 1;
      items.push({
        id: key,
        kind: 'hrms_only',
        employee_no: hr.comparable.employee_no,
        full_name: hr.comparable.full_name,
        hrmsRowNumber: hr.rowNumber,
        workspaceEmployee: null,
        hrmsEmployee: hr.comparable,
        workspaceRaw: null,
        workspaceApplicant: null,
        hrmsRaw: hr.raw,
        diffs: []
      });
    }
  }

  const kindOrder = { diff: 0, workspace_only: 1, hrms_only: 2, identical: 3 };
  items.sort((a, b) => {
    const ko = (kindOrder[a.kind] ?? 9) - (kindOrder[b.kind] ?? 9);
    if (ko !== 0) return ko;
    return String(a.full_name || '').localeCompare(String(b.full_name || ''), 'id');
  });

  return {
    items,
    summary: {
      totalHrms: hrmsByNik.size,
      totalWorkspace: wsByNik.size,
      diffCount,
      workspaceOnlyCount,
      hrmsOnlyCount,
      identicalCount,
      totalFieldDiffs
    }
  };
}

export function buildHrmsSyncExecutionPlan(comparison, { fieldDecisions = {}, rowActions = {} } = {}) {
  const localUpdates = [];
  const localInserts = [];
  const hrmsProposals = [];

  for (const item of comparison?.items || []) {
    if (item.kind === 'diff') {
      const itemDecisions = fieldDecisions[item.id] || {};
      const wsPatch = {};
      let wsChanged = false;
      const hrmsChanges = [];
      const hrmsBaseRow = formatWorkspaceEmployeeToHrmsRow(item.hrmsEmployee, null);

      for (const diff of item.diffs) {
        const choice = itemDecisions[diff.key] || 'skip';
        if (choice === 'hrms') {
          wsPatch[diff.key] = diff.hrmsValue || null;
          wsChanged = true;
        } else if (choice === 'workspace') {
          const wsRowFormatted = formatWorkspaceEmployeeToHrmsRow(item.workspaceEmployee, item.workspaceApplicant);
          const toVal = wsRowFormatted[diff.hrmsHeader] ?? diff.workspaceValue ?? '';
          hrmsBaseRow[diff.hrmsHeader] = toVal;
          hrmsChanges.push({
            field: diff.key,
            header: diff.hrmsHeader,
            label: diff.label,
            from: diff.hrmsDisplay === '—' ? '' : diff.hrmsDisplay,
            to: toVal
          });
        }
      }

      if (wsChanged) {
        const merged = normalizeEmployeeRecordUppercase({
          ...item.workspaceRaw,
          ...wsPatch
        });
        localUpdates.push(merged);
      }

      if (hrmsChanges.length > 0) {
        hrmsProposals.push({
          action: 'update',
          nik: item.employee_no,
          nama: hrmsBaseRow.NAMA || item.full_name,
          rowNumber: item.hrmsRowNumber,
          changes: hrmsChanges,
          proposedRow: hrmsBaseRow
        });
      }
    } else if (item.kind === 'hrms_only') {
      const action = rowActions[item.id] || 'skip';
      if (action === 'pull_to_workspace' && item.hrmsEmployee) {
        const cleanEmp = normalizeEmployeeRecordUppercase({ ...item.hrmsEmployee });
        delete cleanEmp._hrmsRowNumber;
        localInserts.push(cleanEmp);
      }
    } else if (item.kind === 'workspace_only') {
      const action = rowActions[item.id] || 'skip';
      if (action === 'push_to_hrms' && item.workspaceEmployee) {
        const rowObj = formatWorkspaceEmployeeToHrmsRow(item.workspaceEmployee, item.workspaceApplicant);
        hrmsProposals.push({
          action: 'add',
          nik: item.employee_no,
          nama: rowObj.NAMA || item.full_name,
          rowNumber: null,
          changes: HRMS_SYNC_FIELDS
            .filter(f => cleanScalar(rowObj[f.hrmsHeader]) !== '')
            .map(f => ({
              field: f.key,
              header: f.hrmsHeader,
              label: f.label,
              from: '',
              to: rowObj[f.hrmsHeader]
            })),
          proposedRow: rowObj
        });
      }
    }
  }

  return {
    localUpdates,
    localInserts,
    hrmsProposals,
    counts: {
      localUpdateCount: localUpdates.length,
      localInsertCount: localInserts.length,
      hrmsUpdateCount: hrmsProposals.filter(p => p.action === 'update').length,
      hrmsAddCount: hrmsProposals.filter(p => p.action === 'add').length,
      totalLocalChanges: localUpdates.length + localInserts.length,
      totalHrmsProposals: hrmsProposals.length,
      totalActions: localUpdates.length + localInserts.length + hrmsProposals.length
    }
  };
}

export function buildHrmsFullReplacePlan(hrmsRawRows = [], workspaceEmployees = [], applicants = []) {
  const hrmsByNik = new Map();
  const orderedHrmsRows = [];

  for (const rawRow of hrmsRawRows || []) {
    const mapped = mapHrmsRowToWorkspaceEmployee(rawRow);
    const key = normalizeEmployeeMatchKey(mapped.employee_no || '');
    if (!key || !mapped.full_name || hrmsByNik.has(key)) continue;
    const cleanRecord = normalizeEmployeeRecordUppercase({ ...mapped });
    delete cleanRecord._hrmsRowNumber;
    hrmsByNik.set(key, cleanRecord);
    orderedHrmsRows.push({ key, record: cleanRecord });
  }

  const matchedPrimaryByKey = new Map();
  const toDelete = [];

  for (const emp of workspaceEmployees || []) {
    if (!emp) continue;
    const key = normalizeEmployeeMatchKey(emp.employee_no || '');
    if (key && hrmsByNik.has(key) && !matchedPrimaryByKey.has(key)) {
      matchedPrimaryByKey.set(key, emp);
    } else {
      toDelete.push({
        id: emp.id || null,
        employee_no: emp.employee_no || '',
        full_name: emp.full_name || '',
        reason: key && matchedPrimaryByKey.has(key) ? 'duplicate_nik' : 'not_in_hrms'
      });
    }
  }

  const toUpdate = [];
  const toInsert = [];
  const finalEmployees = [];

  for (const { key, record } of orderedHrmsRows) {
    const existing = matchedPrimaryByKey.get(key) || null;
    if (existing) {
      const updated = {
        ...record,
        ...(existing.id ? { id: existing.id } : {}),
        ...(existing.applicant_id ? { applicant_id: existing.applicant_id } : {}),
        ...(existing.created_at ? { created_at: existing.created_at } : {})
      };
      toUpdate.push(updated);
      finalEmployees.push(updated);
    } else {
      const inserted = { ...record };
      delete inserted.id;
      toInsert.push(inserted);
      finalEmployees.push(inserted);
    }
  }

  const comparison = computeHrmsSyncComparison(hrmsRawRows, workspaceEmployees, applicants);
  const canReplace = orderedHrmsRows.length > 0;

  return {
    canReplace,
    hrmsRawRows: Array.isArray(hrmsRawRows) ? hrmsRawRows : [],
    toUpdate,
    toInsert,
    toDelete,
    finalEmployees,
    comparison,
    counts: {
      totalHrms: orderedHrmsRows.length,
      totalWorkspaceBefore: (workspaceEmployees || []).length,
      updatedCount: toUpdate.length,
      diffUpdatedCount: comparison.summary.diffCount,
      insertedCount: toInsert.length,
      deletedCount: toDelete.length,
      identicalCount: comparison.summary.identicalCount
    }
  };
}

export function buildHrmsDirectoryPostItems(workspaceEmployees = [], hrmsRawRows = [], applicants = []) {
  const comparison = computeHrmsSyncComparison(hrmsRawRows, workspaceEmployees, applicants);
  const items = [];
  let updateCount = 0;
  let addCount = 0;

  for (const item of comparison.items || []) {
    if (item.kind === 'diff' && item.workspaceEmployee) {
      const proposedRow = formatWorkspaceEmployeeToHrmsRow(item.workspaceEmployee, item.workspaceApplicant);
      items.push({
        action: 'update',
        nik: item.employee_no,
        nama: proposedRow.NAMA || item.full_name,
        rowNumber: item.hrmsRowNumber || null,
        changes: item.diffs.map(d => ({
          field: d.key,
          header: d.hrmsHeader,
          label: d.label,
          from: d.hrmsDisplay === '—' ? '' : d.hrmsDisplay,
          to: proposedRow[d.hrmsHeader] ?? d.workspaceValue ?? ''
        })),
        proposedRow
      });
      updateCount += 1;
    } else if (item.kind === 'workspace_only' && item.workspaceEmployee) {
      const proposedRow = formatWorkspaceEmployeeToHrmsRow(item.workspaceEmployee, item.workspaceApplicant);
      items.push({
        action: 'add',
        nik: item.employee_no,
        nama: proposedRow.NAMA || item.full_name,
        rowNumber: null,
        changes: HRMS_SYNC_FIELDS
          .filter(f => cleanScalar(proposedRow[f.hrmsHeader]) !== '')
          .map(f => ({
            field: f.key,
            header: f.hrmsHeader,
            label: f.label,
            from: '',
            to: proposedRow[f.hrmsHeader]
          })),
        proposedRow
      });
      addCount += 1;
    }
  }

  return {
    items,
    comparison,
    counts: {
      updateCount,
      addCount,
      hrmsOnlyCount: comparison.summary.hrmsOnlyCount,
      identicalCount: comparison.summary.identicalCount,
      totalPostCount: items.length
    }
  };
}

export function buildHrmsAttendanceRecapPostPayload(computed = {}, periodKey = '') {
  const m = String(periodKey || '').trim().match(/^(\d{4})-(\d{2})$/);
  const now = new Date();
  const tahun = m ? m[1] : String(now.getFullYear());
  const monthIdx = m ? Math.max(0, Math.min(11, Number(m[2]) - 1)) : now.getMonth();
  const bulan = ABSENSI_MONTHS_UPPER[monthIdx] || 'DESEMBER';

  const headerRow = ['BULAN', 'TAHUN', 'NO', 'NIK', 'NAMA', 'DEPARTEMENT', 'S', 'I', 'A', 'T', 'PA', 'CT', 'PC', 'L', 'DS'];
  const rows = [headerRow];
  const entries = [];

  const summaries = Array.isArray(computed?.summaries) ? computed.summaries : [];
  summaries.forEach((r, idx) => {
    const counts = r?.counts && typeof r.counts === 'object' ? r.counts : {};
    const nik = String(r?.employee_no || '').trim();
    const nama = String(r?.employee_name || r?.full_name || '').trim();
    if (!nik && !nama) return;
    const dept = String(r?.department || '').trim();
    const s = Number(counts.S || 0);
    const i = Number(counts.I || 0);
    const a = Number(counts.A || 0);
    const t = Number(counts.T || 0);
    const pa = Number(counts.PA || 0);
    const ct = Number(counts.CT || 0);
    const pc = Number(counts.PC || 0);
    const l = Number(counts.L || 0);
    const ds = Number(counts.DS || 0);
    const no = entries.length + 1;
    rows.push([bulan, tahun, no, nik, nama, dept, s, i, a, t, pa, ct, pc, l, ds]);
    entries.push({
      no,
      bulan,
      tahun,
      nik,
      nama,
      departement: dept,
      s,
      i,
      a,
      t,
      pa,
      ct,
      pc,
      l,
      ds,
      keterangan: Number(counts.CI || 0) > 0 ? `CI:${Number(counts.CI)}` : ''
    });
  });

  return {
    bulan,
    tahun,
    periodKey: `${tahun}-${String(monthIdx + 1).padStart(2, '0')}`,
    rows,
    entries,
    count: entries.length
  };
}

export function buildHrmsLeavePostPayload(leaveRecords = []) {
  const entries = [];
  for (const rec of leaveRecords || []) {
    if (!rec || typeof rec !== 'object') continue;
    const nik = String(rec.employee_no || '').trim();
    const nama = String(rec.employee_name || '').trim();
    if (!nik) continue;

    const joinIso = parseSpreadsheetDateToIso(rec.join_date || '') || '';
    const joinMonthIdx = joinIso ? Math.max(0, Math.min(11, Number(joinIso.slice(5, 7)) - 1)) : -1;
    const bulanMasuk = joinMonthIdx >= 0 ? (CUTI_MONTHS_TITLE[joinMonthIdx] || '') : '';
    const tanggalMasuk = joinIso ? (formatDmyDash(joinIso) || '') : '';

    const renewalIso = parseSpreadsheetDateToIso(rec.renewal_date || '') || '';
    const terbitCutiBaru = renewalIso
      ? `${renewalIso.slice(8, 10)}/${renewalIso.slice(5, 7)}/${renewalIso.slice(2, 4)}`
      : '';

    const ctDates = [...new Set(
      (Array.isArray(rec.diambil_dates) ? rec.diambil_dates : [])
        .map(d => parseSpreadsheetDateToIso(typeof d === 'object' ? d?.date : d))
        .filter(Boolean)
    )].sort().slice(0, 6);

    const jumlahCuti = Math.max(0, Number(rec.annual_quota || 0));
    const cutiBerjalan = Math.max(0, Number(rec.cuti_bersama_used || 0));
    const cutiBisaDiambil = Math.max(0, jumlahCuti - cutiBerjalan);
    const sisaCuti = Math.max(0, Number(rec.remaining_leave || 0));

    entries.push({
      nik,
      nama,
      department: normalizeCompanyEntity(rec.pt_entity || 'MITRA') === 'REHOLZ' ? 'RADIN' : 'MITRA',
      tanggalMasuk,
      bulanMasuk,
      jumlahCuti,
      cutiBerjalan,
      cutiBisaDiambil,
      ct1: ctDates[0] || '',
      ct2: ctDates[1] || '',
      ct3: ctDates[2] || '',
      ct4: ctDates[3] || '',
      ct5: ctDates[4] || '',
      ct6: ctDates[5] || '',
      sisaCuti,
      terbitCutiBaru,
      periodeCuti: String(rec.period_label || ''),
      pcDates: Array.isArray(rec.pc_dates) ? rec.pc_dates : [],
      notes: String(rec.notes || '')
    });
  }
  return { entries, count: entries.length };
}

export async function getHrmsWorkspaceAccessToken(supabaseClient, forceRefresh = false) {
  if (!supabaseClient?.auth) return '';
  if (!forceRefresh && typeof supabaseClient.auth.getSession === 'function') {
    const { data } = await supabaseClient.auth.getSession().catch(() => ({ data: null }));
    const token = data?.session?.access_token || '';
    if (token) return token;
  }
  if (typeof supabaseClient.auth.refreshSession === 'function') {
    const refreshed = await supabaseClient.auth.refreshSession().catch(() => null);
    return refreshed?.data?.session?.access_token || '';
  }
  return '';
}

export async function invokeEdgeHrmsProxy({
  supabaseClient = null,
  supabaseUrl = '',
  supabaseAnonKey = '',
  action = 'pull',
  webAppUrl = '',
  payload = {},
  retryAuth = true,
  fetchFn = fetch
} = {}) {
  const cleanUrl = String(supabaseUrl || '').replace(/\/$/, '');
  if (!cleanUrl || !supabaseAnonKey) {
    throw new Error('Konfigurasi Cloud Relay Supabase belum lengkap.');
  }
  const edgeUrl = `${cleanUrl}/functions/v1/hrms-proxy`;
  const token = await getHrmsWorkspaceAccessToken(supabaseClient, false);
  if (!token) {
    throw new Error('Sesi Workspace belum aktif atau telah berakhir. Silakan sign in ulang untuk menarik data HRMS.');
  }
  const resp = await fetchFn(edgeUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({ action, webAppUrl, ...(payload || {}) })
  });
  const rawText = await resp.text();
  let json = null;
  try {
    json = rawText ? JSON.parse(rawText) : null;
  } catch {
    json = null;
  }
  if (resp.status === 401 && json?.code === 'UNAUTHORIZED' && retryAuth) {
    const freshToken = await getHrmsWorkspaceAccessToken(supabaseClient, true);
    if (freshToken && freshToken !== token) {
      return invokeEdgeHrmsProxy({
        supabaseClient,
        supabaseUrl,
        supabaseAnonKey,
        action,
        webAppUrl,
        payload,
        retryAuth: false,
        fetchFn
      });
    }
  }
  if (!resp.ok || !json?.ok) {
    const cleanText = rawText && !/^</.test(rawText.trim()) ? rawText.trim().slice(0, 180) : '';
    throw new Error(
      json?.error ||
      json?.message ||
      cleanText ||
      `Cloud relay HRMS merespon HTTP ${resp.status}.`
    );
  }
  return json;
}

export function warmHrmsCloudRelay(supabaseUrl = '', { isSupabaseConfigured = false, fetchFn = fetch } = {}) {
  if (!isSupabaseConfigured || !supabaseUrl) return;
  if (typeof window === 'undefined' || !/\.github\.io$/i.test(String(window.location?.hostname || ''))) return;
  fetchFn(`${String(supabaseUrl).replace(/\/$/, '')}/functions/v1/hrms-proxy`, {
    method: 'OPTIONS',
    keepalive: true
  }).catch(() => {});
}

export async function callHrmsCloudRelayEndpoint({
  proxyPath = 'api/hrms/pull',
  action = '',
  webAppUrl = '',
  payload = {},
  supabaseClient = null,
  supabaseUrl = '',
  supabaseAnonKey = '',
  isSupabaseConfigured = false,
  baseHref = '',
  fetchFn = fetch
} = {}) {
  const isStaticPagesHost = typeof window !== 'undefined' && /\.github\.io$/i.test(String(window.location?.hostname || ''));
  const hasEdgeRelay = Boolean(isSupabaseConfigured && supabaseUrl && supabaseAnonKey);
  const pathLower = String(proxyPath || '').toLowerCase();
  const resolvedAction = action || (
    pathLower.includes('post-attendance')
      ? 'post_attendance'
      : (pathLower.includes('pull-attendance')
        ? 'pull_attendance'
        : (pathLower.includes('post-leave')
          ? 'post_leave'
          : (pathLower.includes('post')
            ? 'post'
            : (pathLower.includes('pull-leave') ? 'pull_leave' : 'pull'))))
  );

  if (!isStaticPagesHost && proxyPath) {
    let proxyUrl = '';
    try {
      const originBase = baseHref || (typeof window !== 'undefined' ? window.location.origin : '');
      proxyUrl = originBase ? new URL(proxyPath, originBase).href : `/${String(proxyPath).replace(/^\/+/, '')}`;
    } catch {
      proxyUrl = `/${String(proxyPath).replace(/^\/+/, '')}`;
    }
    let fallbackToRelay = false;
    try {
      const token = supabaseClient ? await getHrmsWorkspaceAccessToken(supabaseClient, false).catch(() => '') : '';
      const reqHeaders = { 'Content-Type': 'application/json' };
      if (token) reqHeaders.Authorization = `Bearer ${token}`;
      const resp = await fetchFn(proxyUrl, {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify({ webAppUrl, ...(payload || {}) })
      });
      if (resp.status === 404 || resp.status === 405) {
        fallbackToRelay = true;
      } else {
        const rawText = await resp.text();
        let json = null;
        try {
          json = rawText ? JSON.parse(rawText) : null;
        } catch {
          json = null;
        }
        if (!resp.ok || !json?.ok) {
          const cleanText = rawText && !/^</.test(rawText.trim()) ? rawText.trim().slice(0, 180) : '';
          throw new Error(
            json?.error ||
            json?.message ||
            cleanText ||
            `Server proxy HRMS merespon HTTP ${resp.status}.`
          );
        }
        return json;
      }
    } catch (err) {
      if (hasEdgeRelay && /404|405|Failed to fetch|NetworkError|fetch/i.test(String(err?.message || ''))) {
        fallbackToRelay = true;
      } else if (!fallbackToRelay) {
        throw err;
      }
    }
  }

  if (hasEdgeRelay) {
    return invokeEdgeHrmsProxy({
      supabaseClient,
      supabaseUrl,
      supabaseAnonKey,
      action: resolvedAction,
      webAppUrl,
      payload,
      retryAuth: true,
      fetchFn
    });
  }

  const directRes = await fetchFn(webAppUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload || {}),
    redirect: 'follow'
  });
  const text = await directRes.text();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`Server proxy /${String(proxyPath || '').replace(/^\/+/, '')} tidak tersedia di hosting statis ini. Jalankan melalui server Workspace atau aktifkan Supabase Edge Function hrms-proxy.`);
  }
  if (!parsed || parsed.ok !== true) {
    if (parsed && parsed.received === true && !Object.prototype.hasOwnProperty.call(parsed, 'ok')) {
      throw new Error(`Server proxy /${String(proxyPath || '').replace(/^\/+/, '')} tidak aktif di alamat web ini dan HRMS belum memakai handler doPost sync.`);
    }
    throw new Error(parsed?.error || parsed?.message || 'Permintaan ke HRMS gagal diproses.');
  }
  return parsed;
}


