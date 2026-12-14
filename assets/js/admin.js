import { supabase, isConfigured } from './supabase.js?v=20261124-hrga-workspace-22';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, TEMPLATE_URL, DEFAULT_MASTER_REVISION } from './config.js?v=20261124-hrga-workspace-22';
import { $, $$, esc, idDate, formatAppError, savePortalSettingsBatch, parseSortableDateMs, renderChunkedRows } from './common.js?v=20261124-hrga-workspace-22';
import {
  cacheGet,
  cacheSet,
  cacheDelete,
  cacheGetMany,
  cacheSetMany,
  cacheDeleteMany,
  clearAllWorkspaceCache,
  buildFreshReloadUrl,
  resetAllBrowserCachesAndStorage,
  fetchServerAssetVersion,
  fetchStaticDeployVersion,
  hasBuildMismatch,
  performLoopSafeReload
} from './cache.js?v=20261124-hrga-workspace-22';
import {
  EMPLOYEE_TABLE_HEADERS,
  EMPLOYEE_UI_HEADERS,
  INTERVIEW_STAGES,
  INTERVIEW_STAGE_LABELS,
  normalizeInterviewDecision,
  normalizeLeadRecommendation,
  normalizeLoginIdentifier,
  validateLoginIdentifier,
  validatePin,
  buildDuplicateCandidatePayload,
  buildDuplicatedDiscPayload,
  buildDuplicatedInterviewPayloads,
  buildDuplicatedInvitePayload,
  deriveCandidateProgress,
  resolveLeadUnifiedStatus,
  buildInvitedCandidatesViewRows,
  aggregateCvScreeningBySource,
  resolveCvScreeningDate,
  filterTrackingRowsByDateRange,
  formatDateRangeLabel,
  buildUnifiedTrackingRows,
  buildRecruitmentConclusionSummary,
  buildConclusionSummaryFromTrackingRows,
  resolveSharedDiscForApplicant,
  resolveSharedInterviewsForApplicant,
  formatEmployeeExportRow,
  formatCompanyEntityName,
  normalizeCompanyEntity,
  normalizeEmployeeRecordUppercase,
  isEmployeeActive,
  formatDmyDash,
  isRootAdminAccount,
  maskPin,
  LEAD_IMPORT_HEADERS,
  LEAD_IMPORT_SAMPLE_ROW,
  parseLeadImportRows,
  CANDIDATE_IMPORT_HEADERS,
  CANDIDATE_IMPORT_SAMPLE_ROW,
  parseCandidateImportRows,
  DISC_IMPORT_HEADERS,
  DISC_IMPORT_SAMPLE_ROW,
  parseDiscImportRows,
  buildTrackingExportRows,
  buildConclusionExportRows,
  buildWorkspaceIndexes,
  getMemoizedDiscResult,
  paginateRows,
  preserveCaretCurrencyValue,
  stripAddressTypePrefix,
  findStage1LeadById,
  deleteStage1LeadRemote,
  getLocalTodayIso,
  getLocalCurrentMonthKey,
  getMonthDateBounds,
  formatMonthPeriodOptionLabel,
  collectAvailableMonthKeys,
  detectMonthKeyFromDateRange,
  filterRecordsByMonthPeriod,
  buildCandidateWhatsAppHref,
  buildStage1WhatsAppFinalInterviewPayload,
  extractLeadQaAnswers,
  ALL_CONFIGURABLE_MENU_VIEWS,
  getUserMenuPermissionKey,
  normalizeUserMenuPermissions,
  getStoredViewsForUser,
  resolveAllowedViewsForProfile,
  isViewAllowedForProfile
} from './workspace-logic.js?v=20261124-hrga-workspace-22';
// Heavy modal builders are lazy-loaded via loadAdminModalsModule() when a modal opens.
function bindSafeModalClose(modal, onClose, { closeOnBackdrop = false } = {}) {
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
import {
  CONTRACT_DOCUMENTS,
  CONTRACT_TEMPLATE_PLACEHOLDERS,
  DEFAULT_CONTRACT_SETTINGS,
  adjustSignatureSpacingInHtml,
  buildContractWorkspaceQueue,
  buildDashboardAttentionItems,
  determineRequiredContractDocuments,
  extractContractTemplateParts,
  normalizeContractTemplateOverrides,
  normalizeSalaryTier,
  getContractPackageInfo,
  parseNumericCurrency,
  computeNextDocSequence,
  buildDirectContractSyncPayloads,
  applyContractCancellationRollback,
  formatContractCode,
  rebuildContractTemplateHtml,
  scopeMasterEditorCss
} from './contract-logic.js?v=20261124-hrga-workspace-22';
import {
  DISTRICTS_BY_CITY,
  APPLY_INFO_SOURCES,
  FORM_INFO_SOURCES,
  QUESTION_TYPES,
  RECOMMENDATION_THRESHOLD,
  DEFAULT_VACANCIES,
  DEFAULT_RECRUITMENT_SCORING_CONFIG,
  normalizeVacancy,
  normalizeVacancyList,
  normalizeRecruitmentScoringConfig,
  extractActivePositionNames,
  normalizeDistrictToken,
  calculateVacancyMaxScore,
  questionMaxPossibleScore,
  recalculateLeadScore,
  RECRUIT_VACANCY_IMPORT_HEADERS,
  RECRUIT_QUESTION_IMPORT_HEADERS,
  RECRUIT_CITY_REF_HEADERS,
  buildDistrictReferenceRows,
  buildRecruitmentExportSheets,
  parseRecruitmentImportRows,
  buildShareUrl
} from './vacancy-logic.js?v=20261124-hrga-workspace-22';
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
} from './form-schema.js?v=20261124-hrga-workspace-22';
// ops-seed-data.js, stationery-logic.js, driver-logic.js, and lead-map-logic.js
// are dynamically imported on demand so Login & Dashboard boot stays minimal.
const FALLBACK_PERMANENT_MAP_PINS = [
  { id: 'office-pasuruan', name: 'Kantor Pasuruan', lat: -7.622228, lng: 112.709341, active: true },
  { id: 'office-surabaya', name: 'Kantor Surabaya', lat: -7.295438, lng: 112.706691, active: true }
];

const CONTRACT_SETTINGS_STORAGE_KEY = 'hrga_contract_settings_v1';

function readSavedContractSettings() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CONTRACT_SETTINGS_STORAGE_KEY) || 'null');
    return parsed && typeof parsed === 'object'
      ? { ...DEFAULT_CONTRACT_SETTINGS, ...parsed }
      : { ...DEFAULT_CONTRACT_SETTINGS };
  } catch {
    return { ...DEFAULT_CONTRACT_SETTINGS };
  }
}

function writeSavedContractSettings(settings = {}) {
  try {
    const current = readSavedContractSettings();
    localStorage.setItem(CONTRACT_SETTINGS_STORAGE_KEY, JSON.stringify({
      ...current,
      companyId: settings.companyId ?? current.companyId,
      prevUmkYear: Number(settings.prevUmkYear) || current.prevUmkYear,
      prevUmkAmount: parseNumericCurrency(settings.prevUmkAmount ?? current.prevUmkAmount),
      currUmkYear: Number(settings.currUmkYear) || current.currUmkYear,
      currUmkAmount: parseNumericCurrency(settings.currUmkAmount ?? current.currUmkAmount),
      governorDecreeNo: settings.governorDecreeNo ?? current.governorDecreeNo,
      overtimeWeekdayRate: parseNumericCurrency(settings.overtimeWeekdayRate ?? current.overtimeWeekdayRate),
      overtimeHolidayRate: parseNumericCurrency(settings.overtimeHolidayRate ?? current.overtimeHolidayRate),
      paydayDay: Number(settings.paydayDay) || current.paydayDay,
      signingCity: settings.signingCity ?? current.signingCity,
      hrName: settings.hrName ?? current.hrName,
      hrSignatureTitle: settings.hrSignatureTitle ?? current.hrSignatureTitle,
      lastDocSequence: Number(settings.lastDocSequence ?? current.lastDocSequence) || 0
    }));
  } catch {}
}

let adminModalsPromise = null;
const loadAdminModalsModule = () => {
  if (!adminModalsPromise) {
    adminModalsPromise = import('./admin-modals.js?v=20261124-hrga-workspace-22').catch(err => {
      adminModalsPromise = null;
      throw err;
    });
  }
  return adminModalsPromise;
};

let opsSeedDataPromise = null;
const loadOpsSeedDataModule = () => (opsSeedDataPromise ??= import('./ops-seed-data.js?v=20261124-hrga-workspace-22'));

let stationeryLogicPromise = null;
const loadStationeryLogicModule = () => (stationeryLogicPromise ??= import('./stationery-logic.js?v=20261124-hrga-workspace-22'));

let driverLogicPromise = null;
const loadDriverLogicModule = () => (driverLogicPromise ??= import('./driver-logic.js?v=20261124-hrga-workspace-22'));

let leadMapModPromise = null;
let leadMapModRef = null;
const loadLeadMapModule = () => (leadMapModPromise ??= import('./lead-map-logic.js?v=20261124-hrga-workspace-22').then(mod => {
  leadMapModRef = mod;
  return mod;
}));

let printModPromise = null;
const loadPrintModule = () => (printModPromise ??= import('./print.js?v=20261124-hrga-workspace-22'));

let applicantModPromise = null;
const loadApplicantModule = () => (applicantModPromise ??= import('./applicant.js?v=20261124-hrga-workspace-22'));

let contractModalPromise = null;
const loadContractModalModule = () => (contractModalPromise ??= import('./contract-modal.js?v=20261124-hrga-workspace-22'));

let opsViewsPromise = null;
let opsViewsModuleRef = null;
const loadOpsViewsModule = () => (opsViewsPromise ??= import('./ops-views.js?v=20261124-hrga-workspace-22').then(mod => {
  opsViewsModuleRef = mod;
  return mod;
}));

let hrmsSyncLogicPromise = null;
const loadHrmsSyncLogicModule = () => (hrmsSyncLogicPromise ??= import('./hrms-sync-logic.js?v=20261124-hrga-workspace-22'));

let hrmsConnectorConfig = null;
async function loadHrmsConnectorConfig(force = false) {
  const mod = await loadHrmsSyncLogicModule();
  if (!force && hrmsConnectorConfig) return hrmsConnectorConfig;
  if (isDemoMode || !supabase) {
    try {
      const raw = JSON.parse(localStorage.getItem(mod.DEMO_HRMS_CONNECTOR_KEY) || 'null');
      hrmsConnectorConfig = mod.normalizeHrmsConnectorConfig(raw || {});
    } catch {
      hrmsConnectorConfig = mod.normalizeHrmsConnectorConfig({});
    }
    return hrmsConnectorConfig;
  }
  try {
    const { data, error } = await supabase
      .from('portal_settings')
      .select('value')
      .eq('key', mod.HRMS_CONNECTOR_SETTINGS_KEY)
      .maybeSingle();
    if (!error && data?.value && typeof data.value === 'object') {
      hrmsConnectorConfig = mod.normalizeHrmsConnectorConfig(data.value);
      return hrmsConnectorConfig;
    }
  } catch {}
  try {
    const raw = JSON.parse(localStorage.getItem(mod.DEMO_HRMS_CONNECTOR_KEY) || 'null');
    hrmsConnectorConfig = mod.normalizeHrmsConnectorConfig(raw || {});
  } catch {
    hrmsConnectorConfig = mod.normalizeHrmsConnectorConfig({});
  }
  return hrmsConnectorConfig;
}

async function saveHrmsConnectorConfig(nextConfig = {}) {
  const mod = await loadHrmsSyncLogicModule();
  const norm = mod.normalizeHrmsConnectorConfig({
    ...(nextConfig || {}),
    updatedAt: new Date().toISOString()
  });
  hrmsConnectorConfig = norm;
  try {
    localStorage.setItem(mod.DEMO_HRMS_CONNECTOR_KEY, JSON.stringify(norm));
    if (norm.webAppUrl) localStorage.setItem('hrga_hrms_webapp_url_v1', norm.webAppUrl);
  } catch {}
  if (!isDemoMode && supabase) {
    const { error } = await savePortalSettingsBatch(supabase, [
      { key: mod.HRMS_CONNECTOR_SETTINGS_KEY, value: norm }
    ]);
    if (error) throw error;
  }
  return norm;
}

let xlsxLibPromise = null;
const loadXlsxLib = () => (xlsxLibPromise ??= (() => {
  const isStaticPagesHost = typeof location !== 'undefined' && /\.github\.io$/i.test(location.hostname || '');
  const cdnLoad = () => import('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm');
  if (isStaticPagesHost) return cdnLoad();
  const localHref = new URL('./vendor/xlsx.mjs', document.baseURI).href;
  return import(localHref)
    .then(m => (m.read ? m : m.default || m))
    .catch(() => cdnLoad());
})());

let idlePreloadStarted = false;
function scheduleIdleModulePreload() {
  if (idlePreloadStarted) return;
  idlePreloadStarted = true;
  const warm = () => {
    void loadAdminModalsModule().catch(() => {});
  };
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(warm, { timeout: 3000 });
  } else {
    setTimeout(warm, 1400);
  }
}

const loginView = $('#login-view');
const shell = $('#admin-shell');
const content = $('#admin-content');
const sidebarEl = $('#workspace-sidebar');
const sidebarBackdrop = $('#sidebar-backdrop');

let applicants = [];
let stage1Leads = [];
let employees = [];
let interviews = [];
let invitedCandidates = [];
let dismissedInvitedKeys = [];
let cvScreenings = [];
let portalUsers = [];
let contractSettings = readSavedContractSettings();
let contractHistory = [];
let contractWorkspaceLoaded = false;
let contractTablesMissing = false;
let interviewsTableMissing = false;
let invitedTableMissing = false;
let cvScreeningsTableMissing = false;
let interviewDateColMissing = false;
let interviewContractNoColMissing = false;
let interviewOfficialDeptColMissing = false;
let interviewSalaryTierColMissing = false;
let stage1HasRecommendationCol = true;
let stage1HasSourceCol = true;
let employeesExtendedMissing = false;
let employeesV8Missing = false;
let employeesSalaryTierMissing = false;
let lastDataFetchedAt = 0;
let dataRevision = 0;
let recruitConfigRevision = 0;
let lastSavedSliceSigs = {};
let loadedSlices = new Set();
let applicantsHydrationLevel = 'none';
let lastWatermarks = null;
let dashboardBundleSnapshot = null;
let dashboardBundleFetchedAt = 0;
let inflightRefreshPromise = null;
let bgRevalidatePromise = null;

const INITIAL_PERIOD_MONTH = getLocalCurrentMonthKey();
let activeView = 'dashboard';
let invitedPeriodMonth = INITIAL_PERIOD_MONTH;
let invitedActiveCard = 'invited';
let stage1PeriodMonth = INITIAL_PERIOD_MONTH;
let stage2PeriodMonth = INITIAL_PERIOD_MONTH;
let stage3PeriodMonth = INITIAL_PERIOD_MONTH;
let interviewPeriodMonth = INITIAL_PERIOD_MONTH;
let interviewActiveStage = INTERVIEW_STAGES[0];
let interviewSearchQuery = '';
let trackingPeriodMonth = INITIAL_PERIOD_MONTH;
let printPeriodMonth = INITIAL_PERIOD_MONTH;
let cvScreeningDateRange = getMonthDateBounds(INITIAL_PERIOD_MONTH);
let trackingDateRange = getMonthDateBounds(INITIAL_PERIOD_MONTH);
let adminDisplayName = 'HR Admin';
let currentUserId = null;
let currentAdminProfile = {
  userId: null,
  username: '',
  employeeNik: '',
  displayName: 'HR Admin',
  role: 'Superadmin',
  isRootAdmin: false
};
let printTemplates = [];
let editingApplicantId = null;
let stage2PositionsCache = [];
let adminEditorBinding = null;
let defaultMasterSyncPromise = null;
let pendingPrintRecord = null;
let pendingPrintSourceButton = null;

const DATA_CACHE_TTL_MS = 5 * 60 * 1000;
const SNAPSHOT_MAX_AGE_MS = 30 * 60 * 1000;
const SIDEBAR_STATE_KEY = 'hrga_sidebar_collapse_v1';
const SESSION_PROFILE_KEY = 'hrga_session_profile_v1';
const PRINTED_CONTRACTS_KEY = 'hrga_printed_contracts_v1';
const DEMO_CONTRACT_HISTORY_KEY = 'hrga_contract_history_demo_v1';
const DEMO_RECRUITMENT_SETTINGS_KEY = 'hrga_demo_recruitment_v1';
const DEMO_STAGE1_LEADS_KEY = 'hrga_demo_stage1_leads_v1';
const DEMO_DISMISSED_STAGE1_KEY = 'hrga_demo_dismissed_stage1_v1';
const DEMO_DISMISSED_INVITED_KEY = 'hrga_dismissed_invited_v1';
const STAGE1_GEOCODE_CACHE_KEY = 'hrga_stage1_geocode_cache_v1';
const USER_MENU_PERMISSIONS_KEY = 'user_menu_permissions_v1';
const DEMO_USER_MENU_PERMISSIONS_KEY = 'hrga_demo_user_menu_perms_v1';
const DEMO_PORTAL_USERS_KEY = 'hrga_demo_portal_users_v1';
const DEMO_STAGE1_SEED_IDS = new Set([
  'lead-demo-1', 'lead-demo-2', 'lead-demo-3', 'lead-demo-4',
  'lead-demo-5', 'lead-demo-6', 'lead-demo-7', 'lead-demo-8'
]);
const ROOT_ADMIN_VIEWS = new Set(['userManagement']);
let userMenuPermissions = {};
let userMenuPermissionsLoaded = false;
let employeeSubTab = 'directory';
let lastEmployeeDelta = null;
let stage1ActiveCard = 'record';
let stage1MapFilters = { query: '', position: '', city: '', tone: '' };
let stage1MapInstance = null;
let leafletModulePromise = null;

function loadPrintedContractsMap() {
  try {
    const raw = JSON.parse(localStorage.getItem(PRINTED_CONTRACTS_KEY) || '{}');
    if (raw && typeof raw === 'object') {
      return new Map(Object.entries(raw));
    }
  } catch {}
  return new Map();
}

function savePrintedContractsMap() {
  try {
    localStorage.setItem(PRINTED_CONTRACTS_KEY, JSON.stringify(Object.fromEntries(printedContractsMap.entries())));
  } catch {}
}

let printedContractsMap = loadPrintedContractsMap();

const TITLES = {
  dashboard: 'Dashboard',
  invited: 'Invited',
  stage1: 'Lead Register',
  stage2: 'Candidate List',
  stage3: 'DISC Assessment',
  interview: 'Interview Pipeline',
  tracking: 'Tracking & Report',
  employees: 'Employee Directory',
  contracts: 'Contracts',
  print: 'Application Print',
  settings: 'Template & OCR Settings',
  recruitmentSettings: 'Recruitment Settings',
  opsSettings: 'Operations & Formulas',
  userManagement: 'User Management',
  contractSettings: 'Contract Settings',
  systemImport: 'Data Import',
  attendanceSuite: 'Attendance Suite',
  attendanceUpload: 'Attendance Upload Center',
  attendanceCalendar: 'Calendar Settings',
  attendanceStaffLeave: 'Annual Leave',
  attendanceStaffHoliday: 'Conditional Holiday Schedule',
  attendanceStaffManagement: 'Staff Attendance Management',
  attendanceStaffReports: 'Staff Reports',
  attendanceDriverSchedule: 'Manual Driver Schedule',
  attendanceDriverManagement: 'Driver Attendance Management',
  attendanceDriverReports: 'Driver Reports',
  stationeryInput: 'Stock Movement Input',
  stationeryStock: 'Report ATK',
  stationeryReports: 'Purchase Plan Suggestion',
  stationeryMaterials: 'Material Management',
  vehicleManagement: 'Vehicle Management',
  vehicleDatabase: 'Vehicle Database',
  vehicleExpenses: 'Vehicle Expenses',
  vehicleReports: 'Vehicle Reports'
};

const isDemoMode = (() => {
  try {
    const q = new URLSearchParams(location.search);
    return q.get('demo') === '1' || q.get('autostart') === '1';
  } catch {
    return false;
  }
})();

async function seedDemoWorkspaceData() {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const pad = n => String(n).padStart(2, '0');
  const isoDay = (yr, mo, dy) => `${yr}-${pad(mo)}-${pad(dy)}`;
  const nextMDate = new Date(Date.UTC(y, m, 1));
  const ny = nextMDate.getUTCFullYear();
  const nm = nextMDate.getUTCMonth() + 1;
  const laterMDate = new Date(Date.UTC(y, m + 5, 1));
  const ly = laterMDate.getUTCFullYear();
  const lm = laterMDate.getUTCMonth() + 1;

  let storedLeads = [];
  try {
    const parsed = JSON.parse(localStorage.getItem(DEMO_STAGE1_LEADS_KEY) || '[]');
    if (Array.isArray(parsed)) storedLeads = parsed;
  } catch {}
  let storedDismissed = [];
  try {
    const parsedDismissed = JSON.parse(localStorage.getItem(DEMO_DISMISSED_INVITED_KEY) || '[]');
    if (Array.isArray(parsedDismissed)) storedDismissed = parsedDismissed;
  } catch {}
  dismissedInvitedKeys = storedDismissed.map(k => String(k || '').trim()).filter(Boolean);

  let dismissedDemoStage1Ids = [];
  try {
    const parsedDismissedStage1 = JSON.parse(localStorage.getItem(DEMO_DISMISSED_STAGE1_KEY) || '[]');
    if (Array.isArray(parsedDismissedStage1)) {
      dismissedDemoStage1Ids = parsedDismissedStage1.map(id => String(id || '').trim()).filter(Boolean);
    }
  } catch {}

  const defaultDemoLeads = [
    {
      id: 'lead-demo-1',
      full_name: 'Rizky Pratama',
      position: 'CNC',
      source: 'Jobstreet',
      whatsapp: '081234560011',
      city: 'Pasuruan',
      district: 'Bangil',
      recommendation: 'Recommended',
      experience_details: {
        cncMachine: 'CNC Router 3-Axis & Milling',
        company: 'PT Karya Wood Pasuruan',
        duration: 'Lebih dari 6 bulan',
        explanation: 'Mengoperasikan mesin CNC router kayu, setting titik nol, dan membaca program G-code.',
        _scoring: {
          locationType: 'Lokasi Lain',
          locationScore: 10,
          maxLocationScore: 20,
          questionScore: 80,
          totalScore: 90,
          maxScore: 100,
          percentageScore: 90,
          threshold: 60,
          scoringMode: 'percentage',
          recommended: true,
          questionBreakdown: [
            { id: 'cncMachine', label: 'Pernah mengoperasikan mesin CNC apa?', answer: 'CNC Router 3-Axis & Milling', score: 25, points: 25, maxPoints: 25 },
            { id: 'company', label: 'Pengalamannya di mana?', answer: 'PT Karya Wood Pasuruan', score: 0, points: 0, maxPoints: 0 },
            { id: 'duration', label: 'Berapa lama pengalaman?', answer: 'Lebih dari 6 bulan', score: 45, points: 45, maxPoints: 45 },
            { id: 'explanation', label: 'Jelaskan pekerjaan CNC yang dikuasai', answer: 'Mengoperasikan mesin CNC router kayu, setting titik nol, dan membaca program G-code.', score: 10, points: 10, maxPoints: 10 }
          ]
        }
      },
      created_at: new Date().toISOString()
    },
    {
      id: 'lead-demo-2',
      full_name: 'Ahmad Fauzi',
      position: 'Spray',
      source: 'Instagram',
      whatsapp: '081345670022',
      city: 'Pasuruan',
      district: 'Bangil',
      recommendation: 'Recommended',
      experience_details: {
        sprayType: 'Kayu',
        company: 'CV Mandiri Furniture',
        duration: 'Lebih dari 6 bulan',
        explanation: 'Finishing melamine dan PU pada komponen pintu dan kusen kayu.'
      },
      created_at: new Date(Date.now() - 3600 * 1000).toISOString()
    },
    {
      id: 'lead-demo-3',
      full_name: 'Dedi Kurniawan',
      position: 'Las',
      source: 'Facebook',
      whatsapp: '081356780033',
      city: 'Pasuruan',
      district: 'Bangil',
      recommendation: 'Pending',
      experience_details: {
        weldingType: 'SMAW',
        company: 'Bengkel Jaya Abadi',
        duration: 'Kurang dari 6 bulan',
        explanation: 'Pengelasan rangka besi ringan dan pagar.'
      },
      created_at: new Date(Date.now() - 7200 * 1000).toISOString()
    },
    {
      id: 'lead-demo-4',
      full_name: 'Hendra Kusuma',
      position: 'Maintenance',
      source: 'Threads',
      whatsapp: '081367890044',
      city: 'Pasuruan',
      district: 'Bangil',
      recommendation: 'Not Recommended',
      experience_details: {
        company: 'UD Sumber Teknik',
        duration: 'Kurang dari 6 bulan'
      },
      created_at: new Date(Date.now() - 10800 * 1000).toISOString()
    },
    {
      id: 'lead-demo-5',
      full_name: 'Siti Nurhaliza',
      position: 'QC Inspektur',
      source: 'Jobstreet',
      whatsapp: '081278900055',
      city: 'Pasuruan',
      district: 'Pandaan',
      recommendation: 'Recommended',
      experience_details: {
        company: 'PT Mitra Kayu Sejahtera',
        duration: 'Lebih dari 6 bulan',
        explanation: 'Inspeksi dimensi, kelembapan kayu (MC), dan kualitas hasil spray.'
      },
      created_at: new Date(Date.now() - 14400 * 1000).toISOString()
    },
    {
      id: 'lead-demo-6',
      full_name: 'Wahyu Setiawan',
      position: 'OP. Produksi',
      source: 'Saluran Whatsapp',
      whatsapp: '081289010066',
      city: 'Pasuruan',
      district: 'Pandaan',
      recommendation: 'Recommended',
      experience_details: {
        company: 'PT Prima Timber',
        duration: 'Lebih dari 6 bulan'
      },
      created_at: new Date(Date.now() - 18000 * 1000).toISOString()
    },
    {
      id: 'lead-demo-7',
      full_name: 'Bagus Saputra',
      position: 'CNC',
      source: 'Instagram',
      whatsapp: '081290120077',
      city: 'Sidoarjo',
      district: 'Waru',
      recommendation: 'Recommended',
      experience_details: {
        cncMachine: 'CNC 5-Axis',
        company: 'PT Indowood Sidoarjo',
        duration: 'Lebih dari 6 bulan',
        explanation: 'Setup fixture dan operasi mesin CNC 5-axis untuk komponen furniture ekspor.'
      },
      created_at: new Date(Date.now() - 21600 * 1000).toISOString()
    },
    {
      id: 'lead-demo-8',
      full_name: 'Eko Prasetyo',
      position: 'Las',
      source: 'Facebook',
      whatsapp: '081301230088',
      city: 'Malang',
      district: 'Singosari',
      recommendation: 'Pending',
      experience_details: {
        weldingType: 'GMAW',
        company: 'PT Baja Nusantara',
        duration: 'Lebih dari 6 bulan'
      },
      created_at: new Date(Date.now() - 25200 * 1000).toISOString()
    }
  ].filter(item => !dismissedDemoStage1Ids.includes(item.id));

  stage1Leads = [
    ...storedLeads,
    ...defaultDemoLeads
  ];
  invitedCandidates = [];
  applicants = [
    {
      id: 'app-demo-1',
      full_name: 'Agus Nur Wahid',
      nik: '3514000000000184',
      position: 'Foreman Packing',
      stage: 'hired',
      created_at: new Date().toISOString(),
      application_data: {
        alamat_asal: 'Dusun III Sukajai, Kec. Bumi Ratu Nuban Lampung Tengah',
        telepon: '081290001184',
        tempat_lahir: 'Lampung Tengah',
        tanggal_lahir: '1994-05-12',
        pendidikan_terakhir: 'SMA',
        gender: 'L',
        agama: 'Islam'
      }
    },
    {
      id: 'app-demo-2',
      full_name: 'Budi Santoso',
      nik: '3514000000000299',
      position: 'Spray',
      stage: 'hired',
      created_at: new Date().toISOString(),
      application_data: {
        alamat_asal: 'Ds. Randupitu RT 02 RW 05, Kec. Gempol, Kab. Pasuruan',
        telepon: '081355667788',
        tempat_lahir: 'Pasuruan',
        tanggal_lahir: '1996-08-19',
        pendidikan_terakhir: 'SMK',
        gender: 'L',
        agama: 'Islam'
      }
    },
    {
      id: 'app-demo-3',
      full_name: 'Siti Aminah',
      nik: '3514000000000311',
      position: 'QC Finishing',
      stage: 'application_submitted',
      created_at: new Date().toISOString(),
      application_data: {
        alamat_asal: 'Kec. Pandaan, Kab. Pasuruan',
        telepon: '081233445566',
        gender: 'P'
      }
    }
  ];
  const demoContractSamples = [
    {
      id: 'emp-demo-exp-1',
      applicant_id: null,
      employee_no: 'ST 259901',
      full_name: 'Hendra Wijaya',
      department: 'Produksi / CNC',
      position: 'Operator CNC',
      employment_status: 'KONTRAK',
      home_base: 'PASURUAN',
      company_entity: 'MITRA',
      join_date: isoDay(y - 1, m, 28),
      contract_start_date: isoDay(y - 1, m, 28),
      contract_end_date: isoDay(y, m, 27),
      address: 'Jl. Raya Pandaan No. 42, Kec. Pandaan, Kab. Pasuruan',
      ktp_nik: '3514122711950002',
      phone: '081330112233',
      salary: 4400000,
      notes: 'Contract No. 088/PKWT/XI/2025'
    },
    {
      id: 'emp-demo-exp-2',
      applicant_id: null,
      employee_no: 'ST 259902',
      full_name: 'Dewi Kartika',
      department: 'MARKETING & OPERATION',
      position: 'Staff Purchasing',
      employment_status: 'KONTRAK',
      home_base: 'SURABAYA',
      company_entity: 'REHOLZ',
      join_date: isoDay(y - 1, nm, 15),
      contract_start_date: isoDay(y - 1, nm, 15),
      contract_end_date: isoDay(ny, nm, 14),
      address: 'Perum Pondok Sejahtera Blok C-9, Sidoarjo',
      ktp_nik: '3515085412970001',
      phone: '081222334455',
      salary: 5500000,
      notes: 'Contract No. 112/PKWT/XII/2025'
    },
    {
      id: 'emp-demo-later',
      applicant_id: null,
      employee_no: 'ST 269903',
      full_name: 'Ahmad Fauzi',
      department: 'Maintenance',
      position: 'Teknisi Listrik',
      employment_status: 'KONTRAK',
      home_base: 'PASURUAN',
      company_entity: 'MITRA',
      join_date: isoDay(y, m, 1),
      contract_start_date: isoDay(y, m, 1),
      contract_end_date: isoDay(ly, lm, 15),
      address: 'Kec. Bangil, Kab. Pasuruan',
      ktp_nik: '3514090101930005',
      phone: '081777889900',
      salary: 5300000,
      notes: ''
    }
  ];
  const { SEED_EMPLOYEES } = await loadOpsSeedDataModule();
  const seenEmpNos = new Set();
  employees = [...demoContractSamples, ...SEED_EMPLOYEES].filter(emp => {
    const key = String(emp.employee_no || '').trim().toUpperCase();
    if (!key || seenEmpNos.has(key)) return false;
    seenEmpNos.add(key);
    return true;
  }).map(emp => ({ ...emp }));
  interviews = [
    {
      id: 'intv-demo-1',
      source_type: 'applicant',
      applicant_id: 'app-demo-1',
      candidate_name: 'Agus Nur Wahid',
      candidate_nik: '3514000000000184',
      candidate_whatsapp: '081290001184',
      applied_position: 'Foreman Packing',
      interview_stage: 'Final Interview',
      interview_date: isoDay(y, m, 2),
      pic_name: 'Diana Anita Sari',
      decision: 'Accepted',
      work_start_date: isoDay(y, m, 2),
      salary: 4400000,
      contract_duration_months: 12,
      contract_start_date: isoDay(y, m, 2),
      contract_end_date: isoDay(y + 1, m, 1),
      official_position: 'Foreman Packing',
      official_department: 'PACKING',
      assigned_nik: 'MBM-2026-0184',
      salary_tier: 'below_umk',
      contract_number: '184/PKWT/XI/2026',
      notes: 'Below UMK sample case'
    },
    {
      id: 'intv-demo-2',
      source_type: 'applicant',
      applicant_id: 'app-demo-2',
      candidate_name: 'Budi Santoso',
      candidate_nik: '3514000000000299',
      candidate_whatsapp: '081355667788',
      applied_position: 'Spray',
      interview_stage: 'Final Interview',
      interview_date: isoDay(y, m, 10),
      pic_name: 'Diana Anita Sari',
      decision: 'Accepted',
      work_start_date: isoDay(y, m, 15),
      salary: 5187681,
      salary_tier: 'umk_or_above',
      contract_duration_months: 12,
      contract_start_date: isoDay(y, m, 15),
      contract_end_date: isoDay(y + 1, m, 14),
      official_position: 'Senior Spray Finishing',
      official_department: 'FINISHING',
      assigned_nik: 'MBM-2026-0201',
      contract_number: '201/PKWT/XI/2026',
      notes: 'Above UMK sample case'
    }
  ];
  contractSettings = readSavedContractSettings();
  try {
    const histRaw = JSON.parse(localStorage.getItem(DEMO_CONTRACT_HISTORY_KEY) || '[]');
    contractHistory = Array.isArray(histRaw) ? histRaw : [];
  } catch { contractHistory = []; }
  workspaceIndexesCache = null;
  dataRevision += 1;
  invitedRowsMemo = null;
  trackingRowsMemo = null;
  stage2FieldKeysMemo = null;
  lastDataFetchedAt = Date.now();
}


function say(message, isError = false) {
  let element = $('#admin-toast');
  if (!element) {
    element = document.createElement('div');
    element.id = 'admin-toast';
    element.className = 'admin-toast';
    document.body.append(element);
  }
  element.textContent = message;
  element.classList.toggle('is-error', Boolean(isError));
  element.classList.remove('hidden');
  clearTimeout(element._hideTimer);
  element._hideTimer = setTimeout(() => element.classList.add('hidden'), isError ? 5200 : 3600);
}

const WORKSPACE_SLICE_KEYS = {
  meta: 'ws_v2_meta',
  applicants: 'ws_v2_applicants',
  employees: 'ws_v2_employees',
  stage1: 'ws_v2_stage1',
  interviews: 'ws_v2_interviews',
  invited: 'ws_v2_invited',
  screenings: 'ws_v2_screenings'
};

const WORKSPACE_CACHE_SCHEMA_REV = '20261210-ghp-rpc-v1';

const ALL_RECRUIT_SLICES = ['applicants', 'employees', 'stage1', 'interviews', 'invited', 'screenings', 'dismissed'];

function getRequiredSlicesForView(view = 'dashboard') {
  const v = String(view || 'dashboard');
  if (v === 'employees') return ['employees'];
  if (v === 'stage1') return ['stage1', 'invited', 'applicants', 'interviews', 'employees'];
  if (v === 'invited') return ['invited', 'screenings', 'stage1', 'applicants'];
  if (v === 'stage2') return ['applicants', 'employees', 'interviews', 'invited', 'stage1'];
  if (v === 'stage3') return ['applicants', 'employees', 'interviews', 'stage1', 'invited'];
  if (v === 'interview') return ['interviews', 'applicants', 'stage1', 'employees'];
  if (v === 'tracking') return ['applicants', 'stage1', 'interviews', 'employees', 'invited'];
  if (v === 'contracts' || v === 'contractSettings') return ['employees', 'interviews', 'applicants'];
  if (v === 'print') return ['applicants', 'employees', 'interviews', 'stage1', 'invited'];
  if (v === 'systemImport') return [...ALL_RECRUIT_SLICES];
  if (v === 'attendanceStaffManagement' || v === 'attendanceStaffReports') {
    return [];
  }
  if (v.startsWith('attendance') || v.startsWith('stationery') || v === 'opsSettings' || v === 'vehicleReports') {
    return ['employees'];
  }
  return ['employees', 'applicants', 'stage1', 'interviews', 'invited'];
}

function getSliceHydrationNeedsForView(view = 'dashboard') {
  return {
    includeAnswers: view === 'stage3' || view === 'systemImport',
    includeFullForm: view === 'stage2' || view === 'systemImport'
  };
}

function computeListSignature(list, mode = 'default') {
  if (!Array.isArray(list) || !list.length) return '0';
  let h = 2166136261;
  if (mode === 'screenings') {
    let sum = 0;
    for (let i = 0; i < list.length; i += 1) {
      const row = list[i];
      const cnt = Number(row?.screening_count || 0);
      sum += cnt;
      const s = `${row?.id || i}:${row?.updated_at || row?.created_at || ''}:${row?.screening_date || ''}:${cnt}:${row?.source || ''}:${row?.position || ''}`;
      for (let j = 0; j < s.length; j += 1) {
        h ^= s.charCodeAt(j);
        h = Math.imul(h, 16777619);
      }
    }
    return `${list.length}:${sum}:${(h >>> 0).toString(36)}`;
  }
  for (let i = 0; i < list.length; i += 1) {
    const item = list[i];
    const discCount = Array.isArray(item?.disc_submissions)
      ? item.disc_submissions.length
      : (item?.disc_submissions ? 1 : 0);
    const discStamp = Array.isArray(item?.disc_submissions)
      ? (item.disc_submissions[0]?.completed_at || item.disc_submissions[0]?.id || '')
      : (item?.disc_submissions?.completed_at || item?.disc_submissions?.id || '');
    const empCount = Array.isArray(item?.employees) ? item.employees.length : (item?.employees ? 1 : 0);
    const s = `${item?.id || i}:${item?.updated_at || item?.created_at || ''}:${item?.stage || item?.status || ''}:${item?.position || item?.applied_position || ''}:${item?.recommendation || ''}:${item?.interview_stage || ''}:${item?.interview_date || ''}:${item?.decision || ''}:${item?.work_start_date || ''}:${item?.invite_date || ''}:${item?.join_date || ''}:${discCount}:${discStamp}:${empCount}`;
    for (let j = 0; j < s.length; j += 1) {
      h ^= s.charCodeAt(j);
      h = Math.imul(h, 16777619);
    }
  }
  return `${list.length}:${(h >>> 0).toString(36)}`;
}

function getSliceStateMap() {
  const metaValue = {
    schemaRev: WORKSPACE_CACHE_SCHEMA_REV,
    loadedSlices: [...loadedSlices],
    applicantsHydrationLevel,
    watermarks: lastWatermarks,
    dashboardBundleSnapshot,
    dashboardBundleFetchedAt,
    dismissedInvitedKeys,
    interviewsTableMissing,
    invitedTableMissing,
    cvScreeningsTableMissing,
    stage1HasRecommendationCol,
    employeesExtendedMissing
  };
  const metaSig = [
    WORKSPACE_CACHE_SCHEMA_REV,
    applicantsHydrationLevel,
    [...loadedSlices].sort().join(','),
    dismissedInvitedKeys.length,
    dismissedInvitedKeys[0] || '',
    interviewsTableMissing ? 1 : 0,
    invitedTableMissing ? 1 : 0,
    cvScreeningsTableMissing ? 1 : 0,
    stage1HasRecommendationCol ? 1 : 0,
    employeesExtendedMissing ? 1 : 0
  ].join(':');
  return {
    meta: { value: metaValue, sig: metaSig },
    applicants: { value: applicants, sig: computeListSignature(applicants) },
    employees: { value: employees, sig: computeListSignature(employees) },
    stage1: { value: stage1Leads, sig: computeListSignature(stage1Leads) },
    interviews: { value: interviews, sig: computeListSignature(interviews) },
    invited: { value: invitedCandidates, sig: computeListSignature(invitedCandidates) },
    screenings: { value: cvScreenings, sig: computeListSignature(cvScreenings, 'screenings') }
  };
}

function bumpDataRevision() {
  dataRevision += 1;
  workspaceIndexesCache = null;
  invitedRowsMemo = null;
  trackingRowsMemo = null;
  stage2FieldKeysMemo = null;
  unifiedInterviewCandidatesMemo = null;
  interviewByIdMapMemo = null;
}

async function syncWorkspaceSliceCache(targetSlices = null) {
  const stateMap = getSliceStateMap();
  const names = Array.isArray(targetSlices) && targetSlices.length
    ? targetSlices
    : Object.keys(WORKSPACE_SLICE_KEYS);
  const dirtyEntries = [];
  for (const name of names) {
    const key = WORKSPACE_SLICE_KEYS[name];
    const entry = stateMap[name];
    if (!key || !entry) continue;
    if (lastSavedSliceSigs[name] === entry.sig) continue;
    dirtyEntries.push({ key, value: entry.value, name, sig: entry.sig });
  }
  if (!dirtyEntries.length) return false;
  const ok = await cacheSetMany(dirtyEntries.map(({ key, value }) => ({ key, value }))).catch(() => false);
  if (ok) {
    for (const item of dirtyEntries) {
      lastSavedSliceSigs[item.name] = item.sig;
    }
  }
  return ok;
}

function invalidateDataCache() {
  lastDataFetchedAt = 0;
  lastSavedSliceSigs = {};
  loadedSlices = new Set();
  applicantsHydrationLevel = 'none';
  lastWatermarks = null;
  dashboardBundleSnapshot = null;
  dashboardBundleFetchedAt = 0;
  bumpDataRevision();
  contractWorkspaceLoaded = false;
  return cacheDeleteMany([...Object.values(WORKSPACE_SLICE_KEYS), 'workspace_snapshot']).catch(() => {});
}

function isMissingSchemaError(err) {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return ['42P01', '42703', 'PGRST204', 'PGRST205'].includes(code) ||
    msg.includes('does not exist') ||
    msg.includes('could not find the');
}


function fmtAge(applicant) {
  return applicant?.application_data?.umur ? `${esc(applicant.application_data.umur)} yrs` : '—';
}

function header(_title, _subtitle, actions = '') {
  return actions ? `<div class="page-intro"><div class="page-actions">${actions}</div></div>` : '';
}

function tableToolbar(placeholder = 'Search…', title = 'List', extraHtml = '') {
  return `<div class="panel-head"><h3>${esc(title)}</h3><div class="table-search">${extraHtml}<input id="table-search" type="search" placeholder="${esc(placeholder)}"></div></div>`;
}

function buildMonthPeriodSelectHtml(selectId, selectedMonth, availableMonths = [], ariaLabel = 'Filter periode bulan') {
  const normalizedSelected = String(selectedMonth || '').trim();
  const monthSet = new Set(Array.isArray(availableMonths) ? availableMonths : []);
  const curMonth = getLocalCurrentMonthKey();
  if (/^\d{4}-\d{2}$/.test(curMonth)) monthSet.add(curMonth);
  const sortedMonths = [...monthSet].sort((a, b) => b.localeCompare(a));
  const optionsHtml = [
    ...(normalizedSelected === 'custom'
      ? ['<option value="custom" selected>Rentang Kustom</option>']
      : []),
    ...sortedMonths.map(monthKey => `<option value="${esc(monthKey)}"${normalizedSelected === monthKey ? ' selected' : ''}>${esc(formatMonthPeriodOptionLabel(monthKey))}</option>`),
    `<option value="all"${normalizedSelected === 'all' ? ' selected' : ''}>All Periode</option>`
  ].join('');
  return `<select id="${esc(selectId)}" class="select period-month-select" aria-label="${esc(ariaLabel)}">${optionsHtml}</select>`;
}

function emptyRow(columns, message = 'No data available') {
  return `<tr><td colspan="${columns}" class="table-empty">${esc(message)}</td></tr>`;
}

let workspaceIndexesCache = null;
let invitedRowsMemo = null;
let trackingRowsMemo = null;
let stage2FieldKeysMemo = null;
let unifiedInterviewCandidatesMemo = null;
let interviewByIdMapMemo = null;

function getWorkspaceIndexes() {
  if (!workspaceIndexesCache) {
    workspaceIndexesCache = buildWorkspaceIndexes({
      applicants,
      employees,
      interviews,
      invitedCandidates,
      stage1Leads
    });
  }
  return workspaceIndexesCache;
}

function getMemoizedInvitedRows() {
  if (invitedRowsMemo && invitedRowsMemo.rev === dataRevision) {
    return invitedRowsMemo.rows;
  }
  const rows = buildInvitedCandidatesViewRows({
    manualInvites: invitedCandidates,
    applicants,
    stage1Leads,
    indexes: getWorkspaceIndexes(),
    dismissedKeys: dismissedInvitedKeys
  });
  invitedRowsMemo = { rev: dataRevision, rows };
  return rows;
}

function getMemoizedTrackingRows() {
  const revKey = `${dataRevision}|${recruitConfigRevision}`;
  if (trackingRowsMemo && trackingRowsMemo.rev === revKey) {
    return trackingRowsMemo.rows;
  }
  const activeVacancies = Array.isArray(recruitVacancies) && recruitVacancies.length
    ? recruitVacancies
    : DEFAULT_VACANCIES;
  const rows = buildUnifiedTrackingRows({
    applicants,
    stage1Leads,
    interviews,
    employees,
    invitedCandidates,
    indexes: getWorkspaceIndexes(),
    vacancies: activeVacancies,
    scoringConfig: recruitScoringConfig
  });
  trackingRowsMemo = { rev: revKey, rows };
  return rows;
}

function getMemoizedStage2FieldKeys(rows, monthKey = 'all') {
  if (
    stage2FieldKeysMemo &&
    stage2FieldKeysMemo.rev === dataRevision &&
    stage2FieldKeysMemo.monthKey === monthKey
  ) {
    return stage2FieldKeysMemo.keys;
  }
  const keys = stage2FieldKeys(rows);
  stage2FieldKeysMemo = { rev: dataRevision, monthKey, keys };
  return keys;
}

function debounce(fn, delay = 180) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

function renderPaginationFooter(slotEl, paged, onPageChange) {
  if (!slotEl) return;
  if (!paged || paged.totalItems <= 0) {
    slotEl.innerHTML = '';
    return;
  }
  const sizeVal = paged.pageSize === 'all' ? 'all' : String(paged.pageSize);
  slotEl.innerHTML = `<div class="table-pagination">
    <div class="pagination-info">Showing ${paged.startIndex}–${paged.endIndex} of ${paged.totalItems}</div>
    <div class="pagination-controls">
      <label>Rows:
        <select class="select page-size-select" data-pg-size aria-label="Rows per page">
          <option value="25" ${sizeVal === '25' ? 'selected' : ''}>25</option>
          <option value="50" ${sizeVal === '50' ? 'selected' : ''}>50</option>
          <option value="100" ${sizeVal === '100' ? 'selected' : ''}>100</option>
          <option value="all" ${sizeVal === 'all' ? 'selected' : ''}>All Rows</option>
        </select>
      </label>
      <button type="button" class="btn btn-sm btn-secondary" data-pg-prev ${paged.page <= 1 ? 'disabled' : ''}>Prev</button>
      <span class="pagination-page-label">Page ${paged.page} / ${paged.totalPages}</span>
      <button type="button" class="btn btn-sm btn-secondary" data-pg-next ${paged.page >= paged.totalPages ? 'disabled' : ''}>Next</button>
    </div>
  </div>`;
  slotEl.querySelector('[data-pg-size]')?.addEventListener('change', e => {
    const val = e.target.value;
    onPageChange(1, val === 'all' ? 'all' : Number(val));
  });
  slotEl.querySelector('[data-pg-prev]')?.addEventListener('click', () => {
    if (paged.page > 1) onPageChange(paged.page - 1, paged.pageSize);
  });
  slotEl.querySelector('[data-pg-next]')?.addEventListener('click', () => {
    if (paged.page < paged.totalPages) onPageChange(paged.page + 1, paged.pageSize);
  });
}

function getEmployeeForApplicant(applicant) {
  const rel = Array.isArray(applicant?.employees) ? applicant.employees[0] : applicant?.employees;
  if (rel) return rel;
  return getWorkspaceIndexes().employeeByApplicantId.get(applicant?.id) || null;
}

function getDiscForApplicant(applicant) {
  return resolveSharedDiscForApplicant(applicant, applicants, getWorkspaceIndexes());
}

function getInterviewsForApplicant(applicantId, applicantObj = null) {
  const idx = getWorkspaceIndexes();
  const target = applicantObj || idx.applicantById.get(applicantId) || null;
  if (!target) return idx.interviewsByApplicantId.get(applicantId) || [];
  return resolveSharedInterviewsForApplicant(target, applicants, interviews, idx);
}

const APPLICATION_FIELD_LABELS = {
  nama: 'Full Name', nik: 'NIK', posisi: 'Applied Position', tempat_lahir: 'Birth Place', tanggal_lahir: 'Birth Date',
  gender: 'Gender', tinggi: 'Height (cm)', berat: 'Weight (kg)', gol_darah: 'Blood Type', agama: 'Religion',
  warga_negara: 'Nationality', telepon: 'WhatsApp / Phone', email: 'Email', alamat_provinsi: 'ID Card Province',
  alamat_kota_nama: 'ID Card City / Regency', alamat_kecamatan: 'District', alamat_desa: 'Village',
  alamat_tipe: 'Address Type', alamat_jalan: 'Street / Hamlet', alamat_rt: 'RT', alamat_rw: 'RW', alamat_kodepos: 'Postal Code',
  domisili_berbeda: 'Different Domicile', domisili: 'Domicile Address', status_kawin: 'Marital Status', hobby: 'Hobbies & Interests',
  ayah_nama: "Father's Name", ayah_umur: "Father's Age", ayah_pendidikan: "Father's Education", ayah_pekerjaan: "Father's Occupation",
  ibu_nama: "Mother's Name", ibu_umur: "Mother's Age", ibu_pendidikan: "Mother's Education", ibu_pekerjaan: "Mother's Occupation",
  saudara_count: 'Siblings Count', anak_count: 'Children Count', bahasa_count: 'Languages Count', kerja_count: 'Work History Count',
  pendidikan_terakhir: 'Latest Education', mulai_kerja: 'Available Start Date', gaji_harapan: 'Expected Salary',
  fasilitas_harapan: 'Expected Benefits', referensi1_nama: 'Emergency Contact Name', referensi1_alamat: 'Emergency Contact Address',
  referensi1_telepon: 'Emergency Contact Phone', referensi1_pekerjaan: 'Emergency Contact Occupation', referensi1_hubungan: 'Emergency Contact Relationship',
  jawaban1: 'Company Knowledge', jawaban2: 'Self Description', jawaban3: 'Planned Contribution',
  setuju: 'Declaration Agreement'
};

function applicationFieldLabel(key) {
  if (APPLICATION_FIELD_LABELS[key]) return APPLICATION_FIELD_LABELS[key];
  const repeat = String(key).match(/^(saudara|anak|bahasa|kerja)(\d+)_(.+)$/);
  if (repeat) {
    const [, group, index, field] = repeat;
    const groups = { saudara: 'Sibling', anak: 'Child', bahasa: 'Language', kerja: 'Work Experience' };
    const labels = {
      nama: 'Name', lp: 'Gender', umur: 'Age', pendidikan: 'Education', pekerjaan: 'Occupation',
      bicara: 'Speaking', baca: 'Reading', tulis: 'Writing', lainnya: 'Language Name',
      perusahaan: 'Company Name', periode_mulai: 'Start', periode_selesai: 'End',
      jabatan: 'Position', usaha: 'Industry', jumlah: 'Employees', atasan: 'Supervisor',
      gaji: 'Last Salary', alasan: 'Reason for Leaving'
    };
    const number = group === 'saudara' ? Number(index) - 1 : Number(index);
    return `${groups[group]} ${number} · ${labels[field] || field.replace(/_/g, ' ')}`;
  }
  const langMatch = String(key).match(/^bahasa(\d+)$/);
  if (langMatch) {
    return `Language ${Number(langMatch[1])}`;
  }
  return String(key).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ')
    .replace(/\b\w/g, char => char.toUpperCase());
}

function displayApplicationValue(value) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.map(displayApplicationValue).join(', ');
  if (typeof value === 'object') {
    return Object.entries(value)
      .map(([key, item]) => `${applicationFieldLabel(key)}: ${displayApplicationValue(item)}`)
      .join(' · ');
  }
  return String(value);
}

function discGraphSvg(result) {
  const series = [['G1', result.g1, '#3b68d8'], ['G2', result.g2, '#26977d'], ['G3', result.g3, '#c69b54']];
  const xs = [24, 92, 160, 228];
  const y = value => Math.round(76 - (Math.max(-8, Math.min(8, Number(value) || 0)) + 8) * 3.35);
  const lines = series.map(([_name, values, color]) => {
    const points = values.map((value, index) => `${xs[index]},${y(value)}`).join(' ');
    return `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>${values.map((value, index) => `<circle cx="${xs[index]}" cy="${y(value)}" r="3" fill="${color}"/>`).join('')}`;
  }).join('');
  return `<div class="disc-mini-graph"><svg viewBox="0 0 252 104" role="img" aria-label="DISC score chart for D, I, S, C"><line x1="15" y1="49" x2="237" y2="49" stroke="#cbd4e1" stroke-dasharray="3 4"/><line x1="15" y1="15" x2="237" y2="15" stroke="#edf0f5"/><line x1="15" y1="83" x2="237" y2="83" stroke="#edf0f5"/>${lines}${['D', 'I', 'S', 'C'].map((letter, index) => `<text x="${xs[index]}" y="99" text-anchor="middle">${letter}</text>`).join('')}</svg><div class="disc-graph-legend"><span><i class="g1"></i>G1</span><span><i class="g2"></i>G2</span><span><i class="g3"></i>G3</span></div></div>`;
}

function resolveCandidateBrandKey(record = {}) {
  const expBrand = String(record?.experience_details?._brand || record?.experience_details?._company || '').trim().toLowerCase();
  if (expBrand === 'reholz') return 'reholz';
  const appBrand = String(record?.application_data?._brand || record?.application_data?._company || '').trim().toLowerCase();
  if (appBrand === 'reholz') return 'reholz';
  return 'mitra';
}

function candidateBrandBadgeHtml(record) {
  return resolveCandidateBrandKey(record) === 'reholz'
    ? ' <span class="brand-tag-reholz">ReHolz</span>'
    : '';
}

function applicantRowHtml(applicant, action = 'print', idx = getWorkspaceIndexes()) {
  const employee = getEmployeeForApplicant(applicant);
  const disc = getDiscForApplicant(applicant);
  const progress = deriveCandidateProgress(applicant, getInterviewsForApplicant(applicant.id, applicant), employee, null, { applicants, indexes: idx, sharedDisc: disc });
  let graph = '<span class="status-pill gray">No graph yet</span>';
  let personality = '—';
  if (disc?.answers) {
    const result = getMemoizedDiscResult(disc);
    if (result) {
      const natural = result.pola[2];
      graph = discGraphSvg(result);
      personality = `<b>${esc(natural.title)}</b><small class="table-subline">${esc(natural.nama)} · Dominant ${esc(result.hurufDominan)}</small>`;
    } else {
      graph = '<span class="status-pill gray">Check result</span>';
      personality = 'Needs review';
    }
  }
  const fullName = applicant.full_name || '';
  const posText = applicant.position || '—';
  const nameHtml = fullName.length > 34
    ? `<b class="cell-clamp-2" title="${esc(fullName)}">${esc(fullName)}</b>`
    : `<b>${esc(fullName)}</b>`;
  const posHtml = posText !== '—' && posText.length > 34
    ? `<div class="cell-clamp-2" title="${esc(posText)}">${esc(posText)}</div>`
    : esc(posText);
  return `<tr><td>${nameHtml}<small class="table-subline">${esc(applicant.nik)}${candidateBrandBadgeHtml(applicant)}</small></td>
    <td>${posHtml}</td><td>${fmtAge(applicant)}</td>
    <td><span class="status-pill ${progress.tone}">${esc(progress.label)}</span></td>
    ${action === 'both' ? `<td>${graph}</td><td>${personality}</td>` : ''}
    <td><div class="row-actions"><button class="icon-btn" data-print="${esc(applicant.id)}">Print</button></div></td></tr>`;
}

function applicantRows(rows, action = 'print') {
  if (!rows.length) return emptyRow(action === 'both' ? 7 : 5);
  const idx = getWorkspaceIndexes();
  return rows.map(applicant => applicantRowHtml(applicant, action, idx)).join('');
}

function bindSearch(selector, rerender, delay = 180) {
  const input = $(selector);
  if (!input) return;
  const run = debounce(() => rerender(input.value.trim().toLowerCase()), delay);
  input.addEventListener('input', run);
}

async function fetchAllPagedRows(buildPageQuery, pageSize = 1000, maxPages = 25) {
  const allRows = [];
  for (let page = 0; page < maxPages; page += 1) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const res = await buildPageQuery(from, to);
    if (res.error) return res;
    const batch = Array.isArray(res.data) ? res.data : [];
    allRows.push(...batch);
    if (batch.length < pageSize) {
      return { data: allRows, error: null };
    }
  }
  return { data: allRows, error: null };
}

async function fetchEmployeesSafe() {
  const fullV10Cols = 'id,applicant_id,employee_no,full_name,department,position,employment_status,join_date,contract_start_date,contract_end_date,address,ktp_nik,birth_place,birth_date,phone,education,gender,religion,home_base,company_entity,salary,salary_tier,notes,created_at,updated_at';
  const fullCols = 'id,applicant_id,employee_no,full_name,department,position,employment_status,join_date,contract_start_date,contract_end_date,address,ktp_nik,birth_place,birth_date,phone,education,gender,religion,home_base,company_entity,salary,notes,created_at,updated_at';
  employeesV8Missing = false;
  employeesSalaryTierMissing = false;
  const runEmp = cols => fetchAllPagedRows((from, to) =>
    supabase.from('employees').select(cols).order('created_at', { ascending: false }).order('id', { ascending: true }).range(from, to)
  );
  let res = await runEmp(fullV10Cols);
  if (res.error && isMissingSchemaError(res.error) && String(res.error.message || '').toLowerCase().includes('salary_tier')) {
    employeesSalaryTierMissing = true;
    res = await runEmp(fullCols);
  }
  if (res.error && isMissingSchemaError(res.error)) {
    employeesV8Missing = true;
    employeesSalaryTierMissing = true;
    const legacyV3Cols = 'id,applicant_id,employee_no,full_name,department,position,employment_status,join_date,contract_start_date,contract_end_date,address,ktp_nik,birth_place,birth_date,phone,education,gender,religion,salary,notes,created_at,updated_at';
    res = await runEmp(legacyV3Cols);
    if (res.error && isMissingSchemaError(res.error)) {
      employeesExtendedMissing = true;
      res = await runEmp('id,applicant_id,employee_no,department,position,employment_status,join_date,notes,created_at,updated_at');
    } else {
      employeesExtendedMissing = false;
    }
  } else {
    employeesExtendedMissing = false;
  }
  if (res.error) throw res.error;
  return res.data || [];
}

async function fetchStage1Safe() {
  stage1HasSourceCol = true;
  stage1HasRecommendationCol = true;
  const runStage1 = cols => fetchAllPagedRows((from, to) =>
    supabase.from('candidate_stage1_applications')
      .select(cols)
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to)
  );
  let res = await runStage1('id,full_name,position,source,city,district,whatsapp,experience_details,cv_path,cv_filename,recommendation,recommendation_notes,status,created_at');
  if (res.error && isMissingSchemaError(res.error)) {
    stage1HasSourceCol = false;
    res = await runStage1('id,full_name,position,whatsapp,experience_details,cv_path,cv_filename,recommendation,recommendation_notes,status,created_at');
    if (res.error && isMissingSchemaError(res.error)) {
      stage1HasRecommendationCol = false;
      res = await runStage1('id,full_name,position,whatsapp,experience_details,cv_path,cv_filename,status,created_at');
    }
  }
  if (res.error) throw res.error;
  return (res.data || []).map(item => ({
    ...item,
    source: item.source || '',
    recommendation: normalizeLeadRecommendation(
      item.recommendation || (
        item.status === 'invited' ? 'Recommended'
          : item.status === 'rejected' ? 'Not Recommended'
            : 'Pending'
      )
    )
  }));
}

async function fetchInterviewsSafe() {
  const res = await fetchAllPagedRows((from, to) =>
    supabase.from('candidate_interviews')
      .select('*')
      .order('updated_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to)
  );
  if (res.error) {
    if (isMissingSchemaError(res.error)) {
      interviewsTableMissing = true;
      return [];
    }
    throw res.error;
  }
  interviewsTableMissing = false;
  return res.data || [];
}

async function fetchInvitedSafe() {
  const res = await fetchAllPagedRows((from, to) =>
    supabase.from('invited_candidates')
      .select('*')
      .order('invite_date', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to)
  );
  if (res.error) {
    if (isMissingSchemaError(res.error)) {
      invitedTableMissing = true;
      return [];
    }
    throw res.error;
  }
  invitedTableMissing = false;
  return res.data || [];
}

async function fetchCvScreeningsSafe() {
  const res = await fetchAllPagedRows((from, to) =>
    supabase.from('cv_screenings')
      .select('*')
      .order('source', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to)
  );
  if (res.error) {
    if (isMissingSchemaError(res.error)) {
      cvScreeningsTableMissing = true;
      return [];
    }
    throw res.error;
  }
  cvScreeningsTableMissing = false;
  return res.data || [];
}

async function fetchDismissedInvitedSafe() {
  try {
    const { data, error } = await supabase.from('portal_settings').select('value').eq('key', 'invited_dismissed_keys').maybeSingle();
    if (error) return [];
    return Array.isArray(data?.value) ? data.value.map(v => String(v || '').trim()).filter(Boolean) : [];
  } catch {
    return [];
  }
}

async function persistDismissedInvitedKeys(nextKeys = []) {
  const clean = [...new Set((nextKeys || []).map(v => String(v || '').trim()).filter(Boolean))];
  dismissedInvitedKeys = clean;
  if (isDemoMode || !supabase) {
    try {
      localStorage.setItem(DEMO_DISMISSED_INVITED_KEY, JSON.stringify(clean));
    } catch {}
    return;
  }
  try {
    await savePortalSettingsBatch(supabase, { key: 'invited_dismissed_keys', value: clean });
  } catch (err) {
    console.warn('Unable to persist dismissed invited keys:', err);
  }
}

function stripEmbeddedKtpPhoto(rows = []) {
  return (rows || []).map(row => {
    if (row?.application_data && row.application_data.ktp_foto) {
      const copy = { ...row.application_data };
      delete copy.ktp_foto;
      return { ...row, application_data: copy };
    }
    return row;
  });
}

function mergeHydrationLevel(currentLevel, includeAnswers, includeFullForm) {
  if (currentLevel === 'all') return 'all';
  if (includeAnswers && includeFullForm) return 'all';
  if (currentLevel === 'disc' && includeFullForm) return 'all';
  if (currentLevel === 'full_form' && includeAnswers) return 'all';
  if (includeAnswers) return 'disc';
  if (includeFullForm) return 'full_form';
  return currentLevel === 'none' ? 'slim' : currentLevel;
}

function hasSufficientApplicantHydration(view = 'dashboard') {
  const { includeAnswers, includeFullForm } = getSliceHydrationNeedsForView(view);
  if (applicantsHydrationLevel === 'all') return true;
  if (includeAnswers && applicantsHydrationLevel !== 'disc') return false;
  if (includeFullForm && applicantsHydrationLevel !== 'full_form') return false;
  return applicantsHydrationLevel !== 'none';
}

function isMissingRpcFunctionError(err) {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return code === '42883' || code === 'PGRST202' || code === 'PGRST203' || code === '404' ||
    msg.includes('could not find the function') ||
    msg.includes('does not exist') ||
    msg.includes('list_applicants_lean');
}

async function fetchApplicantsLean({ includeAnswers = false, includeFullForm = false } = {}) {
  try {
    let rpcRes = await supabase.rpc('list_applicants_lean', {
      p_include_answers: Boolean(includeAnswers),
      p_include_full_form: Boolean(includeFullForm),
      p_limit: 2000,
      p_offset: 0
    });
    if (rpcRes?.error && isMissingRpcFunctionError(rpcRes.error)) {
      rpcRes = await supabase.rpc('list_applicants_lean');
    }
    const { data, error } = rpcRes || {};
    if (!error && Array.isArray(data) && data.length < 2000) {
      applicantsHydrationLevel = mergeHydrationLevel(applicantsHydrationLevel, includeAnswers, includeFullForm);
      return stripEmbeddedKtpPhoto(data).map(row => (
        includeFullForm && row?.application_data
          ? { ...row, application_data: { ...row.application_data, _fullFormHydrated: true } }
          : row
      ));
    }
    if (error && !isMissingSchemaError(error) && !isMissingRpcFunctionError(error)) {
      throw error;
    }
  } catch (err) {
    if (!isMissingSchemaError(err) && !isMissingRpcFunctionError(err)) {
      throw err;
    }
  }
  const discSelect = includeAnswers
    ? 'disc_submissions(id,answers,completed_at)'
    : 'disc_submissions(id,completed_at)';
  const selectCols = `id,full_name,nik,position,stage,application_data,cv_path,ktp_path,created_at,updated_at,${discSelect},employees(id)`;
  const candidateResult = await fetchAllPagedRows((from, to) =>
    supabase.from('applicants')
      .select(selectCols)
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to)
  );
  if (candidateResult.error) throw candidateResult.error;
  applicantsHydrationLevel = mergeHydrationLevel(applicantsHydrationLevel, includeAnswers, true);
  return stripEmbeddedKtpPhoto(candidateResult.data || []).map(row => (
    row?.application_data
      ? { ...row, application_data: { ...row.application_data, _fullFormHydrated: true } }
      : row
  ));
}

async function hydrateSingleApplicantDetail(applicantId, { requireAnswers = false, requireFullForm = true } = {}) {
  const existing = applicants.find(a => a.id === applicantId);
  if (!applicantId || isDemoMode || !supabase) return existing || null;
  const hasFull = Boolean(existing?.application_data?._fullFormHydrated);
  const existingDisc = Array.isArray(existing?.disc_submissions) ? existing.disc_submissions[0] : existing?.disc_submissions;
  const hasAnswers = !existingDisc || Boolean(existingDisc.answers);
  if ((!requireFullForm || hasFull) && (!requireAnswers || hasAnswers)) {
    return existing || null;
  }

  let detailed = null;
  try {
    const { data, error } = await supabase.rpc('get_applicant_detail', { p_applicant_id: applicantId });
    if (!error && data && typeof data === 'object') {
      detailed = data;
    }
  } catch {}

  if (!detailed) {
    const { data, error } = await supabase.from('applicants')
      .select('id,full_name,nik,position,stage,application_data,cv_path,ktp_path,created_at,updated_at,disc_submissions(id,answers,completed_at),employees(id)')
      .eq('id', applicantId)
      .maybeSingle();
    if (!error && data) detailed = data;
  }

  if (detailed) {
    const cleanRow = stripEmbeddedKtpPhoto([detailed])[0];
    if (cleanRow?.application_data) {
      cleanRow.application_data = { ...cleanRow.application_data, _fullFormHydrated: true };
    }
    const idx = applicants.findIndex(a => a.id === applicantId);
    if (idx >= 0) {
      applicants[idx] = { ...applicants[idx], ...cleanRow };
    } else {
      applicants.unshift(cleanRow);
    }
    bumpDataRevision();
    return idx >= 0 ? applicants[idx] : cleanRow;
  }
  return existing || null;
}

function computeSnapshotSignature() {
  return Object.values(getSliceStateMap()).map(entry => entry.sig).join('|');
}

function hydrateSnapshotIntoMemory(snapshot, savedAt) {
  if (!snapshot) return false;
  if (Array.isArray(snapshot.applicants)) applicants = snapshot.applicants;
  if (Array.isArray(snapshot.employees)) employees = snapshot.employees;
  if (Array.isArray(snapshot.stage1Leads)) stage1Leads = snapshot.stage1Leads;
  if (Array.isArray(snapshot.interviews)) interviews = snapshot.interviews;
  if (Array.isArray(snapshot.invitedCandidates)) invitedCandidates = snapshot.invitedCandidates;
  if (Array.isArray(snapshot.dismissedInvitedKeys)) dismissedInvitedKeys = snapshot.dismissedInvitedKeys;
  if (Array.isArray(snapshot.cvScreenings)) cvScreenings = snapshot.cvScreenings;
  interviewsTableMissing = Boolean(snapshot.interviewsTableMissing);
  invitedTableMissing = Boolean(snapshot.invitedTableMissing);
  cvScreeningsTableMissing = Boolean(snapshot.cvScreeningsTableMissing);
  stage1HasRecommendationCol = snapshot.stage1HasRecommendationCol !== false;
  employeesExtendedMissing = Boolean(snapshot.employeesExtendedMissing);
  if (Array.isArray(snapshot.loadedSlices) && snapshot.loadedSlices.length) {
    loadedSlices = new Set(snapshot.loadedSlices);
  } else {
    loadedSlices = new Set(ALL_RECRUIT_SLICES);
  }
  if (snapshot.applicantsHydrationLevel) {
    applicantsHydrationLevel = snapshot.applicantsHydrationLevel;
  } else if (applicants.length) {
    applicantsHydrationLevel = 'all';
  }
  if (snapshot.watermarks) lastWatermarks = snapshot.watermarks;
  if (snapshot.dashboardBundleSnapshot) {
    dashboardBundleSnapshot = snapshot.dashboardBundleSnapshot;
    dashboardBundleFetchedAt = snapshot.dashboardBundleFetchedAt || savedAt || Date.now();
  }
  const sigMap = getSliceStateMap();
  lastSavedSliceSigs = Object.fromEntries(Object.entries(sigMap).map(([k, v]) => [k, v.sig]));
  bumpDataRevision();
  lastDataFetchedAt = savedAt || Date.now();
  return true;
}

async function loadCachedWorkspaceSnapshot(targetView = null) {
  const sliceEntries = await cacheGetMany(Object.values(WORKSPACE_SLICE_KEYS), { maxAgeMs: SNAPSHOT_MAX_AGE_MS });
  const metaEntry = sliceEntries?.[WORKSPACE_SLICE_KEYS.meta];
  if (metaEntry?.value) {
    const meta = metaEntry.value || {};
    if (meta.schemaRev !== WORKSPACE_CACHE_SCHEMA_REV) {
      return { hit: false, stale: true, savedAt: 0 };
    }
    const hasMetaSlices = Array.isArray(meta.loadedSlices);
    const candidateSlices = hasMetaSlices
      ? meta.loadedSlices
      : (sliceEntries[WORKSPACE_SLICE_KEYS.applicants]?.value || sliceEntries[WORKSPACE_SLICE_KEYS.employees]?.value
          ? ALL_RECRUIT_SLICES
          : []);
    const storedSlices = candidateSlices.filter(s =>
      s === 'dismissed' || Boolean(sliceEntries[WORKSPACE_SLICE_KEYS[s]]?.value)
    );
    const storedSet = new Set(storedSlices);
    const snapshot = {
      applicants: sliceEntries[WORKSPACE_SLICE_KEYS.applicants]?.value || [],
      employees: sliceEntries[WORKSPACE_SLICE_KEYS.employees]?.value || [],
      stage1Leads: sliceEntries[WORKSPACE_SLICE_KEYS.stage1]?.value || [],
      interviews: sliceEntries[WORKSPACE_SLICE_KEYS.interviews]?.value || [],
      invitedCandidates: sliceEntries[WORKSPACE_SLICE_KEYS.invited]?.value || [],
      cvScreenings: sliceEntries[WORKSPACE_SLICE_KEYS.screenings]?.value || [],
      loadedSlices: storedSlices,
      applicantsHydrationLevel: meta.applicantsHydrationLevel || (sliceEntries[WORKSPACE_SLICE_KEYS.applicants]?.value ? 'slim' : 'none'),
      watermarks: meta.watermarks || null,
      dashboardBundleSnapshot: meta.dashboardBundleSnapshot || null,
      dashboardBundleFetchedAt: meta.dashboardBundleFetchedAt || 0,
      dismissedInvitedKeys: meta.dismissedInvitedKeys || [],
      interviewsTableMissing: meta.interviewsTableMissing,
      invitedTableMissing: meta.invitedTableMissing,
      cvScreeningsTableMissing: meta.cvScreeningsTableMissing,
      stage1HasRecommendationCol: meta.stage1HasRecommendationCol,
      employeesExtendedMissing: meta.employeesExtendedMissing
    };
    const entriesList = Object.values(WORKSPACE_SLICE_KEYS).map(k => sliceEntries[k]).filter(Boolean);
    const savedAt = entriesList.reduce((min, e) => Math.min(min, e.savedAt || Date.now()), Date.now());
    const stale = entriesList.some(e => e.stale);
    hydrateSnapshotIntoMemory(snapshot, savedAt);

    if (targetView === 'dashboard' && dashboardBundleSnapshot) {
      return { hit: true, stale, savedAt };
    }
    const required = targetView ? getRequiredSlicesForView(targetView) : ['applicants'];
    const coversView = required.every(s =>
      s === 'dismissed' || (storedSet.has(s) && Boolean(sliceEntries[WORKSPACE_SLICE_KEYS[s]]?.value))
    ) && (!required.includes('applicants') || hasSufficientApplicantHydration(targetView || 'stage2'));
    return { hit: coversView, stale, savedAt };
  }
  const legacyCached = await cacheGet('workspace_snapshot', { maxAgeMs: SNAPSHOT_MAX_AGE_MS });
  if (legacyCached?.value && hydrateSnapshotIntoMemory(legacyCached.value, legacyCached.savedAt)) {
    lastSavedSliceSigs = {};
    void syncWorkspaceSliceCache().then(() => cacheDelete('workspace_snapshot')).catch(() => {});
    return { hit: true, stale: Boolean(legacyCached.stale), savedAt: legacyCached.savedAt };
  }
  return { hit: false, stale: true, savedAt: 0 };
}

async function refreshWorkspaceSlices(sliceNames = [], options = {}) {
  if (isDemoMode || !supabase) {
    bumpDataRevision();
    return { changed: true };
  }
  const targets = new Set(Array.isArray(sliceNames) && sliceNames.length ? sliceNames : []);
  if (!targets.size) return { changed: false };
  const prevSig = computeSnapshotSignature();
  const tasks = [];
  const sliceMapForCache = ['meta'];
  if (targets.has('applicants')) {
    sliceMapForCache.push('applicants');
    tasks.push(fetchApplicantsLean(options).then(rows => {
      applicants = rows;
      loadedSlices.add('applicants');
    }));
  }
  if (targets.has('employees')) {
    sliceMapForCache.push('employees');
    tasks.push(fetchEmployeesSafe().then(rows => {
      employees = rows;
      loadedSlices.add('employees');
    }));
  }
  if (targets.has('stage1')) {
    sliceMapForCache.push('stage1');
    tasks.push(fetchStage1Safe().then(rows => {
      stage1Leads = rows;
      loadedSlices.add('stage1');
    }));
  }
  if (targets.has('interviews')) {
    sliceMapForCache.push('interviews');
    tasks.push(fetchInterviewsSafe().then(rows => {
      interviews = rows;
      loadedSlices.add('interviews');
    }));
  }
  if (targets.has('invited')) {
    sliceMapForCache.push('invited', 'dismissed');
    tasks.push(fetchInvitedSafe().then(rows => {
      invitedCandidates = rows;
      loadedSlices.add('invited');
    }));
    tasks.push(fetchDismissedInvitedSafe().then(keys => {
      dismissedInvitedKeys = keys;
      loadedSlices.add('dismissed');
    }));
  }
  if (targets.has('screenings')) {
    sliceMapForCache.push('screenings');
    tasks.push(fetchCvScreeningsSafe().then(rows => {
      cvScreenings = rows;
      loadedSlices.add('screenings');
    }));
  }
  if (targets.has('dismissed') && !targets.has('invited')) {
    tasks.push(fetchDismissedInvitedSafe().then(keys => {
      dismissedInvitedKeys = keys;
      loadedSlices.add('dismissed');
    }));
  }
  await Promise.all(tasks);
  bumpDataRevision();
  lastDataFetchedAt = Date.now();
  const changed = computeSnapshotSignature() !== prevSig;
  if (changed) {
    void syncWorkspaceSliceCache([...new Set(sliceMapForCache)]);
  }
  return { changed };
}

async function fetchDashboardBundleRpc() {
  if (isDemoMode || !supabase || typeof supabase.rpc !== 'function') return null;
  try {
    const { data, error } = await supabase.rpc('get_workspace_dashboard_bundle', {
      p_month: getLocalCurrentMonthKey()
    });
    if (error || !data || typeof data !== 'object') return null;
    dashboardBundleSnapshot = data;
    dashboardBundleFetchedAt = Date.now();
    if (data.opsSummary && typeof data.opsSummary === 'object') {
      writeCachedDashboardSummary(data.opsSummary);
    }
    lastDataFetchedAt = dashboardBundleFetchedAt;
    void syncWorkspaceSliceCache(['meta']);
    return data;
  } catch {
    return null;
  }
}

async function fetchAndCacheFreshSnapshot(options = {}) {
  if (inflightRefreshPromise) return inflightRefreshPromise;
  const prevSignature = computeSnapshotSignature();
  inflightRefreshPromise = (async () => {
    const [appRows, empRows, leadRows, intRows, invRows, scrRows, dismissedKeys] = await Promise.all([
      fetchApplicantsLean({ includeAnswers: Boolean(options.includeAnswers), includeFullForm: true }),
      fetchEmployeesSafe(),
      fetchStage1Safe(),
      fetchInterviewsSafe(),
      fetchInvitedSafe(),
      fetchCvScreeningsSafe(),
      fetchDismissedInvitedSafe()
    ]);
    applicants = appRows;
    employees = empRows;
    stage1Leads = leadRows;
    interviews = intRows;
    invitedCandidates = invRows;
    dismissedInvitedKeys = dismissedKeys;
    cvScreenings = scrRows;
    loadedSlices = new Set(ALL_RECRUIT_SLICES);
    bumpDataRevision();
    lastDataFetchedAt = Date.now();
    const changed = computeSnapshotSignature() !== prevSignature;
    void syncWorkspaceSliceCache();
    return { changed };
  })().finally(() => {
    inflightRefreshPromise = null;
  });
  return inflightRefreshPromise;
}

async function probeAndSyncChangedSlices() {
  let changed = false;
  if (!isDemoMode && supabase && typeof supabase.rpc === 'function') {
    try {
      const { data, error } = await supabase.rpc('get_workspace_watermarks');
      if (!error && data && typeof data === 'object') {
        const wmEq = (a, b) => a && b && Number(a.count) === Number(b.count) && String(a.max_ts || '') === String(b.max_ts || '') && Number(a.total || 0) === Number(b.total || 0);
        const dirty = [];
        if (loadedSlices.has('applicants') && (!wmEq(data.applicants, lastWatermarks?.applicants) || !wmEq(data.disc, lastWatermarks?.disc))) {
          dirty.push('applicants');
        }
        if (loadedSlices.has('employees') && !wmEq(data.employees, lastWatermarks?.employees)) dirty.push('employees');
        if (loadedSlices.has('stage1') && !wmEq(data.stage1, lastWatermarks?.stage1)) dirty.push('stage1');
        if (loadedSlices.has('interviews') && !wmEq(data.interviews, lastWatermarks?.interviews)) dirty.push('interviews');
        if (loadedSlices.has('invited') && !wmEq(data.invited, lastWatermarks?.invited)) dirty.push('invited');
        if (loadedSlices.has('screenings') && !wmEq(data.screenings, lastWatermarks?.screenings)) dirty.push('screenings');
        lastWatermarks = data;

        if (activeView === 'dashboard' && !loadedSlices.has('applicants')) {
          const prevDash = JSON.stringify(dashboardBundleSnapshot || {});
          const nextDash = await fetchDashboardBundleRpc();
          return { changed: Boolean(nextDash && JSON.stringify(nextDash) !== prevDash) };
        }
        if (!dirty.length) {
          lastDataFetchedAt = Date.now();
          void syncWorkspaceSliceCache(['meta']);
          return { changed: false };
        }
        const hydration = getSliceHydrationNeedsForView(activeView);
        const res = await refreshWorkspaceSlices(dirty, hydration);
        return { changed: Boolean(res?.changed) };
      }
    } catch {}
  }

  if (activeView === 'dashboard' && !loadedSlices.has('applicants')) {
    const bundle = await fetchDashboardBundleRpc();
    if (bundle) return { changed: true };
  }
  const activeSlices = loadedSlices.size ? [...loadedSlices] : getRequiredSlicesForView(activeView);
  const res = await refreshWorkspaceSlices(activeSlices, getSliceHydrationNeedsForView(activeView));
  changed = Boolean(res?.changed);
  return { changed };
}

function triggerBackgroundRevalidate() {
  if (bgRevalidatePromise || inflightRefreshPromise) return;
  bgRevalidatePromise = probeAndSyncChangedSlices()
    .then(async result => {
      if (result && !result.changed) return;
      const activeTag = document.activeElement?.tagName;
      const isEditingInContent = Boolean(
        document.activeElement &&
        (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT')
      );
      const hasOpenModal = Boolean($('.modal-backdrop:not(.hidden)'));
      const hasSearchValue = $$('#table-search, #contract-search, #stage1-map-search, #vacancy-search, #district-search, input[type="search"]').some(
        inp => Boolean(inp?.value?.trim())
      );
      const autoRefreshViews = new Set(['dashboard', 'invited', 'stage1', 'stage2', 'stage3', 'interview', 'tracking', 'employees', 'contracts', 'print']);
      if (!isEditingInContent && !hasOpenModal && !hasSearchValue && autoRefreshViews.has(activeView) && !shell.classList.contains('hidden')) {
        if (activeView === 'dashboard') {
          await renderDashboard({
            isDemoMode,
            supabase,
            profile: currentAdminProfile,
            getEmployees: () => employees,
            getLastDelta: () => lastEmployeeDelta,
            setLastDelta: d => { lastEmployeeDelta = d; }
          });
        }
        else if (activeView === 'invited') renderInvitedView();
        else if (activeView === 'stage1') renderStage1();
        else if (activeView === 'stage2') renderStage2();
        else if (activeView === 'stage3') renderStage3();
        else if (activeView === 'interview') renderInterviewView();
        else if (activeView === 'tracking') renderTrackingView();
        else if (activeView === 'employees') renderEmployees();
        else if (activeView === 'contracts') renderContractsView();
        else if (activeView === 'print') renderPrint();
      }
    })
    .catch(() => {})
    .finally(() => { bgRevalidatePromise = null; });
}

async function refreshData(force = false, options = {}) {
  const targetView = options?.view || activeView || 'dashboard';
  if (isDemoMode) {
    if (!lastDataFetchedAt || force) await seedDemoWorkspaceData();
    loadedSlices = new Set(ALL_RECRUIT_SLICES);
    applicantsHydrationLevel = 'all';
    return;
  }

  const required = getRequiredSlicesForView(targetView);
  const hydration = getSliceHydrationNeedsForView(targetView);

  if (!force && !lastDataFetchedAt) {
    const cached = await loadCachedWorkspaceSnapshot(targetView);
    if (cached.hit) {
      if (cached.stale || (Date.now() - cached.savedAt) >= DATA_CACHE_TTL_MS) {
        triggerBackgroundRevalidate();
      }
      return;
    }
  }

  // Dashboard fast path: try single-roundtrip summary RPC when full recruitment slices aren't loaded yet.
  if (targetView === 'dashboard' && (!loadedSlices.has('applicants') || force)) {
    if (!force && dashboardBundleSnapshot && dashboardBundleFetchedAt && (Date.now() - dashboardBundleFetchedAt) < DATA_CACHE_TTL_MS) {
      return;
    }
    const bundle = await fetchDashboardBundleRpc();
    if (bundle) {
      if (force) {
        void renderDashboard().catch(() => {});
      }
      return;
    }
  }

  const missingSlices = force
    ? required
    : required.filter(slice => {
        if (!loadedSlices.has(slice)) return true;
        if (slice === 'applicants' && !hasSufficientApplicantHydration(targetView)) return true;
        return false;
      });

  if (missingSlices.length) {
    await refreshWorkspaceSlices(missingSlices, hydration);
    return;
  }

  if ((Date.now() - lastDataFetchedAt) >= DATA_CACHE_TTL_MS) {
    triggerBackgroundRevalidate();
  }
}

const DASHBOARD_SUMMARY_CACHE_KEY = 'hrga_ops_dash_summary_v2';
try { localStorage.removeItem('hrga_ops_dash_summary_v1'); } catch {}

function readCachedDashboardSummary() {
  try {
    const raw = JSON.parse(localStorage.getItem(DASHBOARD_SUMMARY_CACHE_KEY) || 'null');
    return raw && typeof raw === 'object' ? raw : null;
  } catch {
    return null;
  }
}

function writeCachedDashboardSummary(summary) {
  try {
    localStorage.setItem(DASHBOARD_SUMMARY_CACHE_KEY, JSON.stringify(summary || {}));
  } catch {}
}

function applyDashboardOpsSummaryToDom(summary, attWarnIcon) {
  if (!summary || activeView !== 'dashboard') return;
  const drvHeroEl = $('#dash-hero-driver-count');
  if (drvHeroEl) drvHeroEl.textContent = String(summary.driverCount ?? 0);

  const patchCard = (moduleKey, statLine, attentionCount, attentionNote) => {
    const card = content.querySelector(`.dash-module-box[data-module-key="${moduleKey}"]`);
    if (!card) return;
    const count = Number(attentionCount || 0);
    card.classList.toggle('has-attention', count > 0);
    const statEl = card.querySelector('.dash-module-stat');
    if (statEl) statEl.textContent = statLine;

    const topEl = card.querySelector('.dash-module-top');
    if (topEl) {
      let badge = topEl.querySelector('.dash-module-att-badge');
      if (count > 0) {
        if (!badge) {
          badge = document.createElement('span');
          badge.className = 'dash-module-att-badge';
          topEl.append(badge);
        }
        badge.innerHTML = `${attWarnIcon} Attention: ${count}`;
      } else if (badge) {
        badge.remove();
      }
    }

    const glassEl = card.querySelector('.dash-module-glass');
    if (glassEl) {
      let alertEl = glassEl.querySelector('.dash-module-alert');
      if (count > 0 && attentionNote) {
        if (!alertEl) {
          alertEl = document.createElement('p');
          alertEl.className = 'dash-module-alert';
          glassEl.append(alertEl);
        }
        alertEl.textContent = attentionNote;
      } else if (alertEl) {
        alertEl.remove();
      }
    }
  };

  patchCard(
    'staff-attendance',
    `${summary.staffCount || 0} active staff non-driver`,
    summary.staffPendingSelectedDate,
    summary.staffPendingSelectedDate > 0 ? `${summary.staffPendingSelectedDate} pending (${formatDmyDash(summary.staffFocusDate)})` : ''
  );
  patchCard(
    'drivers-command',
    `${summary.driverCount || 0} active drivers · Payroll & Checksheet`,
    summary.driverAnomalyCount,
    summary.driverAnomalyCount > 0 ? `${summary.driverAnomalyCount} attendance anomalies` : ''
  );
  patchCard(
    'vehicle-management',
    `${summary.vehicleCount || 0} active fleet units · ${summary.vehicleScheduleCount || 0} trips`,
    0,
    ''
  );
  patchCard(
    'stationery-atk',
    `${summary.atkItemCount || 0} ATK items · ${summary.atkDraftCount || 0} PR drafts`,
    summary.atkNeedBuyCount || 0,
    (summary.atkNeedBuyCount || 0) > 0 ? `${summary.atkNeedBuyCount} items need restock` : ''
  );
}

async function renderDashboard(opsCtx = null) {
  const useBundleOnly = !loadedSlices.has('applicants') && Boolean(dashboardBundleSnapshot);
  const bundle = useBundleOnly ? dashboardBundleSnapshot : null;
  const total = useBundleOnly ? Number(bundle.totalCandidates || 0) : applicants.length;
  const stage1 = useBundleOnly ? Number(bundle.totalLeads || 0) : stage1Leads.length;
  const hired = useBundleOnly ? Number(bundle.totalEmployees || 0) : employees.filter(e => isEmployeeActive(e)).length;
  const submitted = useBundleOnly
    ? Number(bundle.submittedForms || 0)
    : applicants.filter(a => ['application_submitted', 'disc_completed', 'stage4_pending', 'os_sent', 'hired'].includes(a.stage)).length;

  const baseAttention = useBundleOnly
    ? []
    : buildDashboardAttentionItems({
        employees,
        interviews,
        applicants,
        stage1Leads,
        invitedCandidates,
        contractRequests: [],
        isRootAdmin: isRootAdminAccount(currentAdminProfile)
      });

  const contractQueue = useBundleOnly
    ? {
        expiringCount: Number(bundle.expiringContracts || 0),
        finalInterviewCount: Number(bundle.passFinalInterview || 0),
        rows: new Array(Number(bundle.expiringContracts || 0) + Number(bundle.passFinalInterview || 0))
      }
    : buildContractWorkspaceQueue({
        employees,
        interviews,
        applicants
      });

  const cachedOps = (useBundleOnly && bundle?.opsSummary) ? bundle.opsSummary : readCachedDashboardSummary();
  const activeNonDriverStaffCount = employees.filter(e =>
    isEmployeeActive(e) &&
    !/SOPIR|DRIVER/i.test(String(e.position || '')) &&
    !/SOPIR|DRIVER/i.test(String(e.department || '')) &&
    !/ADMIN/i.test(String(e.employee_no || '')) &&
    !/\bSIKUS\b/i.test(String(e.full_name || ''))
  ).length;
  const activeDriverCount = employees.filter(e =>
    isEmployeeActive(e) &&
    (/SOPIR|DRIVER/i.test(String(e.position || '')) || /SOPIR|DRIVER/i.test(String(e.department || ''))) &&
    !/\bSIKUS\b/i.test(String(e.full_name || ''))
  ).length;
  const baseOpsSummary = {
    staffCount: useBundleOnly ? Number(cachedOps?.staffCount || 0) : activeNonDriverStaffCount,
    staffPendingSelectedDate: Number(cachedOps?.staffPendingSelectedDate || 0),
    staffFocusDate: String(cachedOps?.staffFocusDate || ''),
    driverCount: useBundleOnly ? Number(cachedOps?.driverCount || 0) : activeDriverCount,
    driverAnomalyCount: Number(cachedOps?.driverAnomalyCount || 0),
    vehicleCount: Number(cachedOps?.vehicleCount || 0),
    vehicleScheduleCount: Number(cachedOps?.vehicleScheduleCount || 0),
    atkItemCount: Number(cachedOps?.atkItemCount || 0),
    atkNeedBuyCount: Number(cachedOps?.atkNeedBuyCount || 0),
    atkDraftCount: Number(cachedOps?.atkDraftCount || 0)
  };
  const opsSummary = cachedOps ? { ...baseOpsSummary, ...cachedOps } : baseOpsSummary;

  const recruitmentAttentionCount = useBundleOnly
    ? Number(bundle.recruitmentAttentionCount ?? bundle.leadsRecommended ?? 0)
    : baseAttention
        .filter(it => ['leads-recommended', 'candidates-awaiting-disc', 'candidates-awaiting-interview', 'invited-sync'].includes(it.id))
        .reduce((sum, it) => sum + it.count, 0);

  const pkwtAttentionCount = contractQueue.rows.length;

  const moduleCards = [
    {
      key: 'recruitment',
      title: 'Recruitment',
      reportLabel: 'Tracking & Report',
      targetView: 'tracking',
      imgSrc: 'assets/img/dash_recruitment_grads_1795673203042.jpg',
      imgAlt: 'University graduates celebrating career readiness in bright glass atrium',
      lazyImg: false,
      iconSvg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
      statLine: `${total} candidates · ${stage1} leads · ${submitted} forms`,
      attentionCount: recruitmentAttentionCount,
      attentionNote: recruitmentAttentionCount > 0 ? `${recruitmentAttentionCount} items need follow-up` : ''
    },
    {
      key: 'pkwt-contracts',
      title: 'PKWT & Contracts',
      reportLabel: 'Contracts',
      targetView: 'contracts',
      imgSrc: 'assets/img/dash_pkwt_contracts_1795673205288.jpg',
      imgAlt: 'Clean sunlit oak contract desk with legal agreements and fountain pen',
      lazyImg: false,
      iconSvg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="m9 15 2 2 4-4"/></svg>',
      statLine: `${contractQueue.expiringCount} expiring · ${contractQueue.finalInterviewCount} pass interview`,
      attentionCount: pkwtAttentionCount,
      attentionNote: pkwtAttentionCount > 0 ? `${pkwtAttentionCount} PKWT need setup/renewal` : ''
    },
    {
      key: 'staff-attendance',
      title: 'Attendance Suite Staff',
      reportLabel: 'Staff Reports',
      targetView: 'attendanceStaffReports',
      imgSrc: 'assets/img/dash_staff_bright_1795673204438.jpg',
      imgAlt: 'Sunlit modern bright corporate workspace desk',
      lazyImg: true,
      iconSvg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
      statLine: `${opsSummary.staffCount} active staff non-driver`,
      attentionCount: opsSummary.staffPendingSelectedDate,
      attentionNote: opsSummary.staffPendingSelectedDate > 0
        ? `${opsSummary.staffPendingSelectedDate} pending (${formatDmyDash(opsSummary.staffFocusDate)})`
        : ''
    },
    {
      key: 'drivers-command',
      title: 'Drivers Command Center',
      reportLabel: 'Driver Reports',
      targetView: 'attendanceDriverReports',
      imgSrc: 'assets/img/dash_drivers_bus_park_1795673204702.jpg',
      imgAlt: 'Luxury white executive charter buses parked neatly in sunlit depot',
      lazyImg: true,
      iconSvg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>',
      statLine: `${opsSummary.driverCount} active drivers · Payroll & Checksheet`,
      attentionCount: opsSummary.driverAnomalyCount,
      attentionNote: opsSummary.driverAnomalyCount > 0
        ? `${opsSummary.driverAnomalyCount} attendance anomalies`
        : ''
    },
    {
      key: 'vehicle-management',
      title: 'Vehicle Management',
      reportLabel: 'Vehicle Reports',
      targetView: 'vehicleReports',
      imgSrc: 'assets/img/dash_vehicle_supercar_1795673204825.jpg',
      imgAlt: 'Pearl white modern supercar parked at sunlit travertine architectural pavilion',
      lazyImg: true,
      iconSvg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1" y="3" width="15" height="13" rx="2"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>',
      statLine: `${opsSummary.vehicleCount} active fleet units · ${opsSummary.vehicleScheduleCount} trips`,
      attentionCount: 0,
      attentionNote: ''
    },
    {
      key: 'stationery-atk',
      title: 'ATK / Stationery',
      reportLabel: 'Purchase Plan',
      targetView: 'stationeryReports',
      imgSrc: 'assets/img/dash_atk_stationery_1795673206455.jpg',
      imgAlt: 'Bright sunlit organized office stationery supplies and paper reams',
      lazyImg: true,
      iconSvg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>',
      statLine: `${opsSummary.atkItemCount || 0} ATK items · ${opsSummary.atkDraftCount || 0} PR drafts`,
      attentionCount: opsSummary.atkNeedBuyCount || 0,
      attentionNote: (opsSummary.atkNeedBuyCount || 0) > 0
        ? `${opsSummary.atkNeedBuyCount} items need restock`
        : ''
    }
  ];

  const allowedSet = resolveAllowedViewsForProfile(currentAdminProfile, userMenuPermissions);
  const visibleModuleCards = moduleCards.filter(card => allowedSet.has(card.targetView));

  const todayWeekday = new Intl.DateTimeFormat('en-GB', { weekday: 'long' }).format(new Date());
  const todayLabel = `${todayWeekday}, ${formatDmyDash(getLocalTodayIso())}`;

  const attWarnIcon = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';

  content.innerHTML = `
    <div class="dashboard-onepage">
      <section class="dashboard-atelier-hero" aria-label="Workspace overview">
        <img class="atelier-hero-img" src="assets/img/interior-atelier-banner.jpg" alt="PT. Mitra Binamandiri Makmur showroom and interior studio" referrerpolicy="no-referrer" fetchpriority="high" decoding="async">
        <div class="atelier-hero-scrim" aria-hidden="true"></div>
        <div class="atelier-hero-content">
          <p class="atelier-hero-kicker">PT. Mitra Binamandiri Makmur · ${esc(todayLabel)}</p>
          <h1 class="atelier-hero-title">Welcome, ${esc(adminDisplayName)}</h1>
          <div class="atelier-hero-meta">
            <span><b>${hired}</b> active employees</span>
            <span aria-hidden="true">·</span>
            <span><b>${total}</b> recorded candidates</span>
            <span aria-hidden="true">·</span>
            <span><b id="dash-hero-driver-count">${opsSummary.driverCount}</b> active drivers</span>
          </div>
        </div>
        <div class="atelier-hero-actions">
          <button
            type="button"
            id="dashboard-hard-reset-btn"
            class="atelier-reset-btn"
            aria-label="Hapus semua cache dan mulai sesi baru"
          >&#8635; Reset Cache &amp; Sesi Baru</button>
        </div>
      </section>

      <div class="dash-section-head">
        <h2>Operational Modules</h2>
        <span>${visibleModuleCards.length} integrated HR &amp; GA modules</span>
      </div>

      <section class="dashboard-menu-grid" aria-label="Operational Modules">
        ${visibleModuleCards.map(card => `
          <button type="button" class="dash-module-box ${card.attentionCount > 0 ? 'has-attention' : ''}" data-view="${esc(card.targetView)}" data-module-key="${esc(card.key)}">
            <img class="dash-module-bg" src="${esc(card.imgSrc)}" alt="${esc(card.imgAlt)}" referrerpolicy="no-referrer" decoding="async" ${card.lazyImg ? 'loading="lazy"' : 'fetchpriority="high"'}>
            <div class="dash-module-scrim" aria-hidden="true"></div>
            <div class="dash-module-inner">
              <div class="dash-module-top">
                <span class="dash-module-eyebrow">${esc(card.reportLabel)}</span>
                ${card.attentionCount > 0
                  ? `<span class="dash-module-att-badge">${attWarnIcon} Attention: ${card.attentionCount}</span>`
                  : ''}
              </div>
              <div class="dash-module-bottom dash-module-glass">
                <div class="dash-module-headline-row">
                  <div class="dash-module-title-wrap">
                    <span class="dash-module-icon">${card.iconSvg}</span>
                    <div class="dash-module-copy">
                      <h3 class="dash-module-title">${esc(card.title)}</h3>
                      <p class="dash-module-stat">${esc(card.statLine)}</p>
                    </div>
                  </div>
                  <span class="dash-module-cta">Open <span aria-hidden="true">↗</span></span>
                </div>
                ${card.attentionCount > 0 ? `<p class="dash-module-alert">${esc(card.attentionNote)}</p>` : ''}
              </div>
            </div>
          </button>
        `).join('')}
      </section>
    </div>
  `;

  $$('#admin-content [data-view]').forEach(button => button.addEventListener('click', () => loadView(button.dataset.view)));
  $('#dashboard-hard-reset-btn')?.addEventListener('click', async event => {
    const resetBtn = event.currentTarget;
    const { openConfirmDialog } = await loadAdminModalsModule();
    const confirmed = await openConfirmDialog({
      title: 'Hapus Cache & Mulai Sesi Baru?',
      message: 'Semua cache yang membandel (Cache Storage, Service Worker, IndexedDB, localStorage, sessionStorage) serta sesi aktif akan dihapus bersih dan aplikasi dimulai ulang dari awal.',
      confirmLabel: 'Hapus Cache & Mulai Baru',
      danger: true
    });
    if (!confirmed) return;

    const prevLabel = resetBtn.textContent;
    resetBtn.disabled = true;
    resetBtn.textContent = 'Menghapus Cache…';
    try {
      await resetAllBrowserCachesAndStorage({
        onBeforeClear: () => {
          invalidateDataCache();
          workspaceIndexesCache = null;
          opsViewsModuleRef?.invalidateOpsStateCache?.();
          printedContractsMap.clear();
          currentAdminProfile = null;
          currentUserId = null;
        },
        onSignOut: () => (isDemoMode ? null : supabase?.auth?.signOut?.({ scope: 'local' }))
      });
      location.replace(buildFreshReloadUrl(location.href, { preserveDemo: isDemoMode }));
    } catch (error) {
      console.error('Hard cache reset failed:', error);
      resetBtn.disabled = false;
      resetBtn.textContent = prevLabel;
    }
  });

  // Hydrate live operational badges asynchronously only when bundle RPC wasn't used.
  if (!useBundleOnly) {
    const resolvedOpsCtx = opsCtx || {
      isDemoMode,
      supabase,
      profile: currentAdminProfile,
      getEmployees: () => employees
    };
    Promise.resolve().then(async () => {
      const opsMod = await loadOpsViewsModule();
      if (!opsMod?.getDashboardModuleSummary) return;
      const freshOpsSummary = await opsMod.getDashboardModuleSummary(resolvedOpsCtx);
      if (freshOpsSummary && typeof freshOpsSummary === 'object') {
        writeCachedDashboardSummary(freshOpsSummary);
        applyDashboardOpsSummaryToDom(freshOpsSummary, attWarnIcon);
      }
    }).catch(() => {});
  }

  scheduleIdleModulePreload();
}

/* ============================================================================
 * LEAD REGISTER (stage1) — Connected live status synced with Candidate List
 * ============================================================================ */
const leadScoreMemo = new WeakMap();

function getLeadScoreDisplay(row) {
  if (row && typeof row === 'object') {
    const memo = leadScoreMemo.get(row);
    if (
      memo &&
      memo.rev === recruitConfigRevision &&
      memo.pos === row.position &&
      memo.rec === row.recommendation &&
      memo.exp === row.experience_details
    ) {
      return memo.display;
    }
  }
  const activeVacancies = Array.isArray(recruitVacancies) && recruitVacancies.length
    ? recruitVacancies
    : DEFAULT_VACANCIES;
  const sc = recalculateLeadScore(row, activeVacancies, recruitScoringConfig);
  const display = (!sc || typeof sc !== 'object' || sc.totalScore === undefined)
    ? {
        html: '<span class="status-pill muted">—</span>',
        searchText: '',
        scoring: null
      }
    : (() => {
        const pts = Number(sc.totalScore || 0);
        const maxPts = Number(sc.maxScore || 0);
        const pct = Number(sc.percentageScore ?? (maxPts > 0 ? Math.round((pts / maxPts) * 100) : 0));
        const qualified = Boolean(sc.recommended);
        const badgeTone = qualified ? 'green' : 'gold';
        const badgeLabel = qualified ? 'Qualified' : 'Below Min';
        return {
          html: `<div class="score-cell-stack"><span><b>${esc(pts)}</b>/${esc(maxPts)} (${esc(pct)}%)</span><span class="status-pill ${badgeTone}">${badgeLabel}</span></div>`,
          searchText: `${pts} ${maxPts} ${pct}% ${badgeLabel}`,
          scoring: sc
        };
      })();
  if (row && typeof row === 'object') {
    leadScoreMemo.set(row, {
      rev: recruitConfigRevision,
      pos: row.position,
      rec: row.recommendation,
      exp: row.experience_details,
      display
    });
  }
  return display;
}

function readStage1GeocodeCache() {
  try {
    const raw = JSON.parse(localStorage.getItem(STAGE1_GEOCODE_CACHE_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function writeStage1GeocodeCache(cache) {
  try {
    localStorage.setItem(STAGE1_GEOCODE_CACHE_KEY, JSON.stringify(cache || {}));
  } catch {}
}

function injectStylesheetOnce(href, selectorMatch) {
  if (typeof document === 'undefined') return Promise.resolve();
  if (document.querySelector(selectorMatch)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.onload = () => resolve();
    link.onerror = () => {
      link.remove();
      reject(new Error(`Failed to load CSS: ${href}`));
    };
    document.head.append(link);
  });
}

function loadClassicScript(src) {
  if (typeof document === 'undefined') return Promise.reject(new Error('Document unavailable'));
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      if (window.L?.map) { resolve(window.L); return; }
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => {
      if (window.L?.map) resolve(window.L);
      else reject(new Error(`Leaflet global missing after loading ${src}`));
    };
    script.onerror = () => {
      script.remove();
      reject(new Error(`Failed to load script: ${src}`));
    };
    document.head.append(script);
  });
}

async function loadLeafletLib() {
  if (typeof window !== 'undefined' && window.L?.map) {
    return window.L;
  }
  const baseHref = typeof document !== 'undefined' ? document.baseURI : location.href;
  const localCssHref = new URL('./assets/vendor/leaflet/leaflet.css?v=1.9.4', baseHref).href;
  const localJsHref = new URL('./assets/vendor/leaflet/leaflet.js?v=1.9.4', baseHref).href;
  const cdnCssHref = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';
  const cdnJsHref = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';

  const boot = async () => {
    try {
      await Promise.all([
        injectStylesheetOnce(localCssHref, 'link[href*="assets/vendor/leaflet/leaflet.css"]'),
        loadClassicScript(localJsHref)
      ]);
      if (window.L?.map) return window.L;
      throw new Error('Local Leaflet initialized without window.L');
    } catch {
      await Promise.all([
        injectStylesheetOnce(cdnCssHref, 'link[href*="leaflet@1.9.4/dist/leaflet.css"]'),
        loadClassicScript(cdnJsHref)
      ]);
      if (window.L?.map) return window.L;
      throw new Error('Gagal memuat Leaflet lokal maupun CDN');
    }
  };

  leafletModulePromise = (leafletModulePromise ?? boot()).catch(err => {
    leafletModulePromise = null;
    throw err;
  });
  return leafletModulePromise;
}

function destroyStage1Map() {
  if (stage1MapInstance) {
    try { stage1MapInstance.remove(); } catch {}
    stage1MapInstance = null;
  }
}

let stage1GeocodeInFlight = false;
async function resolveUnresolvedLeadDistricts(unresolvedQueries = [], onResolved = null) {
  if (stage1GeocodeInFlight || !Array.isArray(unresolvedQueries) || !unresolvedQueries.length) return;
  const cache = readStage1GeocodeCache();
  const pending = unresolvedQueries.filter(item => item?.districtKey && item?.query && !Object.prototype.hasOwnProperty.call(cache, item.districtKey));
  if (!pending.length) return;

  stage1GeocodeInFlight = true;
  let updated = false;
  try {
    for (const item of pending.slice(0, 5)) {
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=id&q=${encodeURIComponent(item.query)}`;
        const resp = await fetch(url, { headers: { Accept: 'application/json' } });
        if (resp.ok) {
          const hits = await resp.json();
          if (Array.isArray(hits) && hits[0]?.lat && hits[0]?.lon) {
            cache[item.districtKey] = {
              lat: Number(hits[0].lat),
              lng: Number(hits[0].lon),
              precision: 'nominatim'
            };
            updated = true;
          } else {
            cache[item.districtKey] = null;
          }
        }
      } catch {
        break;
      }
    }
    writeStage1GeocodeCache(cache);
    if (updated && typeof onResolved === 'function' && activeView === 'stage1' && stage1ActiveCard === 'map') {
      onResolved();
    }
  } finally {
    stage1GeocodeInFlight = false;
  }
}

function parseQuickLeadLoc(row = {}) {
  const rawCity = String(row.city || '').trim();
  const rawDistrict = String(row.district || '').trim();
  if (/^area\s*lain$/i.test(rawCity) && rawDistrict.includes(',')) {
    const parts = rawDistrict.split(',').map(p => p.trim()).filter(Boolean);
    return { city: parts[1] || rawCity, district: parts[0] || rawDistrict };
  }
  return { city: rawCity, district: rawDistrict };
}

function renderStage1() {
  destroyStage1Map();
  const idx = getWorkspaceIndexes();
  const activeVacancies = Array.isArray(recruitVacancies) && recruitVacancies.length
    ? recruitVacancies
    : DEFAULT_VACANCIES;
  const availableMonths = collectAvailableMonthKeys(stage1Leads.map(r => r.created_at));
  const filteredLeads = filterRecordsByMonthPeriod(stage1Leads, stage1PeriodMonth, r => r.created_at);
  const quickDistrictKeys = new Set();
  const entries = filteredLeads.map(row => {
    const scoreDisplay = getLeadScoreDisplay(row);
    const manualRec = normalizeLeadRecommendation(row.recommendation);
    const effectiveLead = scoreDisplay.scoring
      ? {
          ...row,
          recommendation: scoreDisplay.scoring.recommended
            ? (manualRec === 'Not Recommended' ? 'Not Recommended' : 'Recommended')
            : 'Not Recommended'
        }
      : row;
    const unified = resolveLeadUnifiedStatus(effectiveLead, {
      applicants,
      interviews,
      employees,
      invitedCandidates,
      indexes: idx
    });
    const quickLoc = parseQuickLeadLoc(row);
    const dNorm = normalizeDistrictToken(quickLoc.district);
    const cNorm = normalizeDistrictToken(quickLoc.city);
    if (dNorm || cNorm) quickDistrictKeys.add(`${cNorm}|${dNorm}`);
    const tempatTinggal = [quickLoc.city, quickLoc.district].filter(Boolean).join(' — ');
    const qaAnswers = extractLeadQaAnswers(row, {
      vacancies: activeVacancies,
      applySchema: recruitApplySchema,
      scoringConfig: recruitScoringConfig,
      scoring: scoreDisplay.scoring
    });
    return {
      row,
      unified,
      scoreDisplay,
      location: quickLoc,
      tempatTinggal,
      qaAnswers,
      _search: null
    };
  });

  const recordCountLabel = `${entries.length} lead${entries.length === 1 ? '' : 's'}`;
  const mapCountLabel = `${quickDistrictKeys.size} kecamatan`;

  content.innerHTML =
    header('Lead Register', '',
      buildMonthPeriodSelectHtml('stage1-month-filter', stage1PeriodMonth, availableMonths, 'Periode Lead Register') +
      '<button class="btn btn-secondary" id="refresh-stage1">Refresh ↻</button>'
    ) +
    `<section class="stage1-card-switch" role="tablist" aria-label="Lead Register Views">
      <button type="button" class="stage1-switch-card ${stage1ActiveCard === 'record' ? 'is-active' : ''}" data-stage1-card="record" role="tab" aria-selected="${stage1ActiveCard === 'record'}">
        <span class="stage1-switch-icon" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
        </span>
        <span class="stage1-switch-copy">
          <span class="stage1-switch-head">
            <strong>Leads Record</strong>
            <span class="stage1-switch-badge">${esc(recordCountLabel)}</span>
          </span>
        </span>
      </button>
      <button type="button" class="stage1-switch-card ${stage1ActiveCard === 'map' ? 'is-active' : ''}" data-stage1-card="map" role="tab" aria-selected="${stage1ActiveCard === 'map'}">
        <span class="stage1-switch-icon" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>
        </span>
        <span class="stage1-switch-copy">
          <span class="stage1-switch-head">
            <strong>Leads Map</strong>
            <span class="stage1-switch-badge" id="stage1-map-tab-badge">${esc(mapCountLabel)}</span>
          </span>
        </span>
      </button>
    </section>
    <div id="stage1-card-host"></div>`;

  $('#stage1-month-filter')?.addEventListener('change', e => {
    stage1PeriodMonth = e.target.value || 'all';
    renderStage1();
  });
  $('#refresh-stage1')?.addEventListener('click', () => loadView('stage1', true));

  const renderActiveCard = () => {
    const host = $('#stage1-card-host');
    if (!host) return;
    $$('[data-stage1-card]').forEach(btn => {
      const isAct = btn.dataset.stage1Card === stage1ActiveCard;
      btn.classList.toggle('is-active', isAct);
      btn.setAttribute('aria-selected', String(isAct));
    });
    if (stage1ActiveCard === 'map') {
      void renderStage1MapCard(host, entries, activeVacancies);
    } else {
      destroyStage1Map();
      renderStage1RecordCard(host, entries, activeVacancies);
    }
  };

  $$('[data-stage1-card]').forEach(btn => {
    btn.addEventListener('click', () => {
      const nextCard = btn.dataset.stage1Card === 'map' ? 'map' : 'record';
      if (stage1ActiveCard === nextCard) return;
      stage1ActiveCard = nextCard;
      renderActiveCard();
    });
  });

  renderActiveCard();
}

function getStage1EntrySearchText(entry) {
  if (entry._search !== null) return entry._search;
  const { row, scoreDisplay, tempatTinggal, unified, qaAnswers } = entry;
  const qaSearchText = (qaAnswers || []).map(q => `${q.question} ${q.answer}`).join(' ');
  entry._search = `${row.full_name} ${row.position} ${row.source || ''} ${row.whatsapp} ${tempatTinggal} ${scoreDisplay.searchText} ${unified.label} ${resolveCandidateBrandKey(row)} ${qaSearchText}`.toLowerCase();
  return entry._search;
}

function renderStage1RecordCard(host, entries, activeVacancies) {
  let maxQaFound = 3;
  for (let i = 0; i < entries.length; i++) {
    const len = Array.isArray(entries[i].qaAnswers) ? entries[i].qaAnswers.length : 0;
    if (len > maxQaFound) maxQaFound = len;
  }
  const maxQCount = Math.min(15, maxQaFound);
  const totalCols = 8 + maxQCount;

  const renderLeadRow = ({ row, unified, scoreDisplay, tempatTinggal, qaAnswers }) => {
    const waHref = buildCandidateWhatsAppHref(row.whatsapp);
    let qCells = '';
    for (let idx = 0; idx < maxQCount; idx++) {
      const qa = qaAnswers?.[idx];
      if (!qa) {
        qCells += '<td>—</td>';
      } else {
        qCells += `<td class="col-wide-cell col-qa-cell" title="${esc(`${qa.question}: ${qa.answer}`)}"><small class="table-subline qa-question-line">${esc(qa.question)}</small><div class="qa-answer-line">${esc(qa.answer)}</div></td>`;
      }
    }
    const locVal = tempatTinggal || '-';
    const locHtml = locVal !== '-' && (locVal.length > 36 || locVal.includes('\n'))
      ? `<div class="cell-clamp-2" title="${esc(locVal)}">${esc(locVal)}</div>`
      : esc(locVal);
    return `<tr data-stage1-row="${esc(row.id)}" class="emp-row-clickable">
      <td><b>${esc(row.full_name)}</b>${candidateBrandBadgeHtml(row)}${row.whatsapp ? `<small class="table-subline">${esc(row.whatsapp)}</small>` : ''}</td>
      <td>${esc(row.position || '-')}</td>
      <td>${esc(row.source || '-')}</td>
      <td data-stage1-score="${esc(row.id)}">${scoreDisplay.html}</td>
      <td><div class="row-actions">
        ${waHref
          ? `<a href="${esc(waHref)}" target="_blank" rel="noopener noreferrer" class="icon-btn" data-stage1-wa="${esc(row.id)}">WhatsApp</a>`
          : `<button type="button" class="icon-btn" data-stage1-wa="${esc(row.id)}" disabled>WhatsApp</button>`}
        <button type="button" class="icon-btn" data-stage1-edit="${esc(row.id)}">Edit</button>
        <button type="button" class="icon-btn danger" data-stage1-delete="${esc(row.id)}">Delete</button>
      </div></td>
      <td>${row.cv_path ? `<button class="icon-btn" data-stage1-cv="${esc(row.id)}">Open CV</button>` : '-'}</td>
      <td data-stage1-status="${esc(row.id)}"><span class="status-pill ${unified.tone}">${esc(unified.label)}</span></td>
      <td>${locHtml}</td>
      ${qCells}
    </tr>`;
  };

  let currentQuery = '';
  let currentPage = 1;
  let currentPageSize = 'all';

  let qHeadersHtml = '';
  for (let i = 0; i < maxQCount; i++) qHeadersHtml += `<th>Q${i + 1}</th>`;
  host.innerHTML = `<section class="panel table-panel">${tableToolbar('Search name / position / source / tempat tinggal / status…', 'Lead Register')}
    <div class="table-wrap recruitment-data-scroll"><table class="data-table recruitment-wide-table">
      <thead><tr><th>APPLICANT NAME</th><th>POSITION</th><th>SOURCE</th><th>SCORE</th><th>ACTION</th><th>CV</th><th>STATUS</th><th>TEMPAT TINGGAL</th>${qHeadersHtml}</tr></thead>
      <tbody id="stage1-rows"></tbody>
    </table></div><div id="stage1-pager"></div></section>`;

  const paint = () => {
    const filtered = currentQuery ? entries.filter(e => getStage1EntrySearchText(e).includes(currentQuery)) : entries;
    const paged = paginateRows(filtered, currentPage, currentPageSize);
    currentPage = paged.page;
    renderChunkedRows($('#stage1-rows'), paged.items, renderLeadRow, {
      initialCount: 22,
      chunkSize: 28,
      emptyHtml: emptyRow(totalCols, 'No lead records yet')
    });
    renderPaginationFooter($('#stage1-pager'), paged, (nextPage, nextSize) => {
      currentPage = nextPage;
      currentPageSize = nextSize;
      paint();
    });
    bindStage1Actions(stage1Leads);
  };

  $('#stage1-rows')?.addEventListener('click', async event => {
    if (event.target.closest('button, a, input, select, .row-actions')) return;
    const tr = event.target.closest('tr[data-stage1-row]');
    if (!tr) return;
    await openStage1LeadDetailById(tr.dataset.stage1Row, entries, activeVacancies);
  });

  paint();
  bindSearch('#table-search', query => {
    currentQuery = query;
    currentPage = 1;
    paint();
  });
}

async function openStage1LeadDetailById(leadId, entries, activeVacancies) {
  const matched = entries.find(e => String(e.row.id) === String(leadId));
  if (!matched) return;
  const [{ openStage1LeadDetailModal }] = await Promise.all([
    loadAdminModalsModule(),
    recruitConfigLoaded ? Promise.resolve() : loadRecruitmentConfig().catch(() => {})
  ]);
  openStage1LeadDetailModal({
    lead: matched.row,
    vacancies: Array.isArray(recruitVacancies) && recruitVacancies.length ? recruitVacancies : activeVacancies,
    applySchema: recruitApplySchema,
    scoringConfig: recruitScoringConfig,
    statusLabel: matched.unified.label,
    statusTone: matched.unified.tone,
    onEdit: () => triggerStage1EditById(matched.row.id)
  });
}

async function triggerStage1EditById(leadId) {
  const record = findStage1LeadById(stage1Leads, leadId);
  if (!record) return;
  const [{ openStage1LeadModal }, positions] = await Promise.all([
    loadAdminModalsModule(),
    loadPositionList().catch(() => stage2PositionsCache)
  ]);
  openStage1LeadModal({
    lead: record,
    positions,
    onSave: async payload => {
      if (isDemoMode || !supabase) {
        stage1Leads = stage1Leads.map(item => (String(item.id) === String(record.id)
          ? {
              ...item,
              full_name: payload.full_name,
              position: payload.position,
              source: payload.source,
              whatsapp: payload.whatsapp,
              recommendation: payload.recommendation
            }
          : item));
        syncDemoStage1LeadStorage();
        bumpDataRevision();
        say(`Updated lead record for ${payload.full_name}.`);
        renderStage1();
        return;
      }
      const updatePayload = {
        full_name: payload.full_name,
        position: payload.position,
        whatsapp: payload.whatsapp,
        ...(stage1HasSourceCol ? { source: payload.source } : {}),
        ...(stage1HasRecommendationCol ? { recommendation: payload.recommendation } : {})
      };
      let { data: updatedRows, error } = await supabase
        .from('candidate_stage1_applications')
        .update(updatePayload)
        .eq('id', record.id)
        .select('id');
      if (error && isMissingSchemaError(error)) {
        const msg = String(error.message || '').toLowerCase();
        if (msg.includes('source')) stage1HasSourceCol = false;
        if (msg.includes('recommendation')) stage1HasRecommendationCol = false;
        const fallbackPayload = {
          full_name: payload.full_name,
          position: payload.position,
          whatsapp: payload.whatsapp,
          ...(stage1HasSourceCol ? { source: payload.source } : {}),
          ...(stage1HasRecommendationCol ? { recommendation: payload.recommendation } : {})
        };
        ({ data: updatedRows, error } = await supabase
          .from('candidate_stage1_applications')
          .update(fallbackPayload)
          .eq('id', record.id)
          .select('id'));
      }
      if (error) throw error;
      if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
        throw new Error('Perubahan Lead Register tidak tersimpan di database (0 baris diperbarui). Jalankan database/migrations/20261126_hrga_v11_stage1_delete_rls.sql di Supabase SQL Editor.');
      }
      await refreshWorkspaceSlices(['stage1']);
      say(`Updated lead record for ${payload.full_name}.`);
      renderStage1();
    }
  });
}

async function renderStage1MapCard(host, entries, activeVacancies) {
  destroyStage1Map();

  const leadMapMod = await loadLeadMapModule();
  if (!document.body.contains(host) || activeView !== 'stage1' || stage1ActiveCard !== 'map') return;

  const {
    DEFAULT_PERMANENT_MAP_PINS,
    resolvePermanentMapPins,
    resolveLeadDistrictLocation,
    buildLeadMapDataset,
    filterLeadMapEntries
  } = leadMapMod;

  const resolvedEntries = entries.map(entry => ({
    ...entry,
    location: resolveLeadDistrictLocation(entry.row)
  }));

  const positionOptions = [...new Set(resolvedEntries.map(e => String(e.row.position || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));
  const cityOptions = [...new Set(resolvedEntries.map(e => String(e.location?.city || e.location?.rawCity || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));

  if (!['', 'green', 'gold'].includes(stage1MapFilters.tone)) {
    stage1MapFilters.tone = '';
  }
  const filteredEntries = filterLeadMapEntries(resolvedEntries, stage1MapFilters);
  const dataset = buildLeadMapDataset(filteredEntries, readStage1GeocodeCache());
  const activeOfficePins = resolvePermanentMapPins(
    Array.isArray(recruitPermanentMapPins) ? recruitPermanentMapPins : DEFAULT_PERMANENT_MAP_PINS
  ).filter(pin => pin && pin.active !== false && Number.isFinite(Number(pin.lat)) && Number.isFinite(Number(pin.lng)));

  const buildSidebarHtml = dataset => {
    const officePinsHtml = activeOfficePins.length
      ? `<div class="leads-map-office-section">
          <div class="leads-map-side-subhead">
            <span>Pin Lokasi Kantor (Permanen)</span>
            <span>${activeOfficePins.length}</span>
          </div>
          <div class="leads-map-office-list">
            ${activeOfficePins.map(pin => `
              <button type="button" class="leads-map-office-item" data-map-office="${esc(pin.id)}">
                <span class="leads-map-office-dot" aria-hidden="true"></span>
                <span class="leads-map-office-copy">
                  <strong>${esc(pin.name)}</strong>
                  <small>${esc(Number(pin.lat).toFixed(6))}, ${esc(Number(pin.lng).toFixed(6))}</small>
                </span>
              </button>
            `).join('')}
          </div>
        </div>`
      : '';

    const clusterRowsHtml = dataset.districtClusters.length
      ? dataset.districtClusters.map(cluster => `
          <button type="button" class="leads-map-cluster-item" data-map-cluster="${esc(cluster.districtKey)}">
            <div class="leads-map-cluster-main">
              <strong>${esc(cluster.district !== '-' ? cluster.district : cluster.label)}</strong>
              <small>${esc(cluster.city !== '-' ? cluster.city : 'Area lain')}${cluster.precision === 'city_fallback' ? ' · pusat kota' : ''}</small>
            </div>
            <div class="leads-map-cluster-metrics">
              <span class="leads-map-count-pill">${cluster.count} lead${cluster.count > 1 ? 's' : ''}</span>
            </div>
          </button>
        `).join('')
      : '<div class="leads-map-empty-side">Tidak ada titik kecamatan yang cocok dengan filter saat ini.</div>';

    const unmappedHtml = dataset.unmappedLeads.length
      ? `<div class="leads-map-unmapped">
          <div class="leads-map-unmapped-title">Lokasi Belum Terpetakan (${dataset.unmappedLeads.length})</div>
          <div class="leads-map-unmapped-list">
            ${dataset.unmappedLeads.slice(0, 12).map(({ entry, location }) => `
              <button type="button" class="leads-map-unmapped-row" data-map-detail="${esc(entry.row.id)}">
                <span><b>${esc(entry.row.full_name)}</b> · ${esc(entry.row.position || '-')}</span>
                <small>${esc(location.displayLabel)}</small>
              </button>
            `).join('')}
          </div>
        </div>`
      : '';

    return `${officePinsHtml}
      <div class="leads-map-side-head">
        <h3>Sebaran Kecamatan</h3>
        <span>${dataset.districtClusters.length} titik</span>
      </div>
      <div class="leads-map-cluster-list">${clusterRowsHtml}</div>
      ${unmappedHtml}`;
  };

  const computeCurrentDataset = () => {
    const filteredEntries = filterLeadMapEntries(resolvedEntries, stage1MapFilters);
    return buildLeadMapDataset(filteredEntries, readStage1GeocodeCache());
  };

  let currentDataset = computeCurrentDataset();
  const badgeEl = $('#stage1-map-tab-badge');
  if (badgeEl) badgeEl.textContent = `${currentDataset.districtClusters.length} kecamatan`;

  host.innerHTML = `
    <section class="panel leads-map-panel">
      <div class="leads-map-toolbar">
        <div class="leads-map-filters">
          <input id="stage1-map-search" class="input" type="search" placeholder="Cari nama, kecamatan, kota, posisi…" value="${esc(stage1MapFilters.query)}">
          <select id="stage1-map-pos" class="select" aria-label="Filter posisi">
            <option value="">Semua Posisi</option>
            ${positionOptions.map(pos => `<option value="${esc(pos)}" ${stage1MapFilters.position === pos ? 'selected' : ''}>${esc(pos)}</option>`).join('')}
          </select>
          <select id="stage1-map-city" class="select" aria-label="Filter kota atau kabupaten">
            <option value="">Semua Kota / Kab</option>
            ${cityOptions.map(city => `<option value="${esc(city)}" ${stage1MapFilters.city === city ? 'selected' : ''}>${esc(city)}</option>`).join('')}
          </select>
          <select id="stage1-map-tone" class="select" aria-label="Filter status kelayakan">
            <option value="">Semua Status</option>
            <option value="green" ${stage1MapFilters.tone === 'green' ? 'selected' : ''}>Qualified</option>
            <option value="gold" ${stage1MapFilters.tone === 'gold' ? 'selected' : ''}>Below Min</option>
          </select>
        </div>
        <div class="leads-map-actions">
          <span class="leads-map-summary-pill">${currentDataset.mappedLeads.length} terpetakan · ${currentDataset.districtClusters.length} kecamatan${activeOfficePins.length ? ` · ${activeOfficePins.length} kantor` : ''}</span>
          <button type="button" class="btn btn-secondary btn-xs" id="stage1-map-fit">Reset Zoom</button>
        </div>
      </div>

      <div class="leads-map-legend" aria-label="Legenda warna pin">
        <span class="leads-legend-item"><i class="lead-dot office"></i>Pin Kantor Permanen</span>
        <span class="leads-legend-item"><i class="lead-dot green"></i>Qualified</span>
        <span class="leads-legend-item"><i class="lead-dot gold"></i>Below Min</span>
      </div>

      <div class="leads-map-layout">
        <div class="leads-map-canvas-wrap">
          <div id="stage1-leads-map" class="leads-map-canvas" data-testid="stage1-leads-map" aria-label="Peta persebaran leads per kecamatan"></div>
          <div id="stage1-map-tile-note" class="leads-map-tile-note hidden">Peta dasar OpenStreetMap tidak terjangkau — pin kecamatan tetap ditampilkan pada koordinat geografis.</div>
        </div>
        <aside class="leads-map-sidebar" aria-label="Daftar Kecamatan & Kantor">${buildSidebarHtml(currentDataset)}</aside>
      </div>
    </section>
  `;

  let mapController = null;
  const applyFilterChange = () => {
    currentDataset = computeCurrentDataset();
    const tabBadge = $('#stage1-map-tab-badge');
    if (tabBadge) tabBadge.textContent = `${currentDataset.districtClusters.length} kecamatan`;
    const summaryPill = $('.leads-map-summary-pill', host);
    if (summaryPill) {
      summaryPill.textContent = `${currentDataset.mappedLeads.length} terpetakan · ${currentDataset.districtClusters.length} kecamatan${activeOfficePins.length ? ` · ${activeOfficePins.length} kantor` : ''}`;
    }
    const sidebarEl = $('.leads-map-sidebar', host);
    if (sidebarEl) {
      sidebarEl.innerHTML = buildSidebarHtml(currentDataset);
    }
    mapController?.updateDataset(currentDataset);
  };

  $('.leads-map-sidebar', host)?.addEventListener('click', event => {
    const detailBtn = event.target.closest('[data-map-detail]');
    if (detailBtn) {
      openStage1LeadDetailById(detailBtn.dataset.mapDetail, entries, activeVacancies);
      return;
    }
    const officeBtn = event.target.closest('[data-map-office]');
    if (officeBtn) {
      mapController?.focusOffice(officeBtn.dataset.mapOffice, officeBtn);
      return;
    }
    const clusterBtn = event.target.closest('[data-map-cluster]');
    if (clusterBtn) {
      mapController?.focusCluster(clusterBtn.dataset.mapCluster, clusterBtn);
    }
  });

  const debouncedMapSearch = debounce(() => applyFilterChange(), 140);
  $('#stage1-map-search', host)?.addEventListener('input', event => {
    stage1MapFilters.query = event.target.value;
    debouncedMapSearch();
  });
  $('#stage1-map-pos', host)?.addEventListener('change', event => {
    stage1MapFilters.position = event.target.value;
    applyFilterChange();
  });
  $('#stage1-map-city', host)?.addEventListener('change', event => {
    stage1MapFilters.city = event.target.value;
    applyFilterChange();
  });
  $('#stage1-map-tone', host)?.addEventListener('change', event => {
    stage1MapFilters.tone = event.target.value;
    applyFilterChange();
  });

  mountStage1LeafletMap({
    host,
    dataset: currentDataset,
    officePins: activeOfficePins,
    entries: resolvedEntries,
    activeVacancies,
    leadMapMod
  }).then(ctrl => {
    mapController = ctrl || null;
  }).catch(err => {
    console.error('Failed to mount Leaflet map:', err);
    const mapEl = $('#stage1-leads-map', host);
    if (mapEl) {
      mapEl.innerHTML = `<div class="leads-map-empty-side" style="padding:32px">Gagal memuat peta Leaflet: ${esc(err?.message || 'Unknown error')}</div>`;
    }
  });

  if (currentDataset.unresolvedQueries.length) {
    resolveUnresolvedLeadDistricts(currentDataset.unresolvedQueries, () => {
      if (document.body.contains(host) && activeView === 'stage1' && stage1ActiveCard === 'map') {
        applyFilterChange();
      }
    }).catch(() => {});
  }
}

async function mountStage1LeafletMap({ host, dataset, officePins = [], entries, activeVacancies, leadMapMod = null }) {
  const mapEl = $('#stage1-leads-map', host);
  if (!mapEl) return null;
  const [L, resolvedMapMod] = await Promise.all([
    loadLeafletLib(),
    leadMapMod ? Promise.resolve(leadMapMod) : loadLeadMapModule()
  ]);
  const { formatLeadPinName, resolveLeadClusterScreenPlacements } = resolvedMapMod;
  if (!document.body.contains(mapEl)) return null;

  destroyStage1Map();
  const map = L.map(mapEl, {
    zoomControl: true,
    attributionControl: true
  });
  stage1MapInstance = map;

  const tileLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors'
  });
  let tileErrorShown = false;
  tileLayer.on('tileerror', () => {
    if (tileErrorShown) return;
    tileErrorShown = true;
    $('#stage1-map-tile-note', host)?.classList.remove('hidden');
  });
  tileLayer.addTo(map);

  const markerLayer = L.layerGroup().addTo(map);
  const canEditMapPins = isRootAdminAccount(currentAdminProfile);
  let activeDataset = dataset;
  let allFitLatLngs = [];
  let fixedOfficeMeta = [];
  let clusterMarkersMeta = [];

  const repositionJejerMarkers = () => {
    const zoom = map.getZoom();
    const fixedPinsPx = fixedOfficeMeta.map(pin => {
      const pt = map.latLngToLayerPoint([pin.lat, pin.lng]);
      return { id: pin.id, name: pin.name, x: pt.x, y: pt.y };
    });
    const clustersPx = clusterMarkersMeta.map(cluster => {
      const pt = map.latLngToLayerPoint([cluster.lat, cluster.lng]);
      return {
        districtKey: cluster.districtKey,
        x: pt.x,
        y: pt.y,
        items: cluster.items
      };
    });

    const { placementsByClusterKey } = resolveLeadClusterScreenPlacements({
      fixedPins: fixedPinsPx,
      clusters: clustersPx,
      zoom
    });

    for (const cluster of clusterMarkersMeta) {
      const centerPt = map.latLngToLayerPoint([cluster.lat, cluster.lng]);
      const offsets = placementsByClusterKey[cluster.districtKey] || [];
      cluster.items.forEach((item, idx) => {
        const off = offsets[idx] || { dx: 0, dy: 0 };
        item.marker.setLatLng(map.layerPointToLatLng([centerPt.x + off.dx, centerPt.y + off.dy]));
      });
    }
  };

  const fitAll = () => {
    if (!allFitLatLngs.length) {
      map.setView([-7.55, 112.72], 9);
    } else if (allFitLatLngs.length === 1) {
      map.setView(allFitLatLngs[0], 13);
    } else {
      const bounds = L.latLngBounds(allFitLatLngs);
      map.fitBounds(bounds, { padding: [58, 58], maxZoom: 13 });
    }
    repositionJejerMarkers();
  };

  const drawMarkers = nextDataset => {
    activeDataset = nextDataset;
    markerLayer.clearLayers();
    allFitLatLngs = [];
    fixedOfficeMeta = [];
    clusterMarkersMeta = [];

    for (const pin of (officePins || [])) {
      const lat = Number(pin.lat);
      const lng = Number(pin.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      allFitLatLngs.push([lat, lng]);
      fixedOfficeMeta.push({ id: pin.id, name: pin.name, lat, lng });

      const officeIcon = L.divIcon({
        className: 'lead-pin-wrap lead-office-pin-wrap',
        iconSize: [0, 0],
        iconAnchor: [0, 0],
        popupAnchor: [0, -34],
        html: `<div class="lead-office-pin" data-permanent-pin="${esc(pin.id)}" title="${esc(pin.name)}"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-4"/><path d="M9 9v.01"/><path d="M9 12v.01"/><path d="M9 15v.01"/></svg><span>${esc(pin.name)}</span></div>`
      });

      const officeMarker = L.marker([lat, lng], {
        icon: officeIcon,
        zIndexOffset: 900,
        title: `${pin.name} (${lat}, ${lng})`
      }).addTo(markerLayer);

      const officePopupHtml = `
        <div class="lead-map-popup">
          <div class="lead-map-popup-head">
            <strong>${esc(pin.name)}</strong>
            <span class="status-pill blue">Pin Permanen</span>
          </div>
          <div class="lead-map-popup-meta">
            <div><b>Lintang:</b> ${esc(String(lat))}</div>
            <div><b>Bujur:</b> ${esc(String(lng))}</div>
          </div>
          ${canEditMapPins ? `<div class="lead-map-popup-actions"><button type="button" class="btn btn-secondary btn-xs" data-popup-edit-pins="1">Ubah di Recruitment Settings</button></div>` : ''}
        </div>
      `;
      officeMarker.bindPopup(officePopupHtml, { maxWidth: 290, minWidth: 220 });
    }

    for (const cluster of activeDataset.districtClusters) {
      allFitLatLngs.push([cluster.lat, cluster.lng]);
      if (cluster.count > 1) {
        L.circleMarker([cluster.lat, cluster.lng], {
          radius: Math.min(72, 22 + Math.min(cluster.count, 5) * 9),
          color: '#0d5c6b',
          weight: 1.5,
          dashArray: '4 4',
          opacity: 0.45,
          fillColor: '#0d5c6b',
          fillOpacity: 0.06,
          interactive: false
        }).addTo(markerLayer);
      }

      const clusterEntry = {
        districtKey: cluster.districtKey,
        lat: cluster.lat,
        lng: cluster.lng,
        items: []
      };

      for (const item of cluster.items) {
        const { entry, location, pinTone, lat, lng, districtIndex, districtTotal } = item;
        const lead = entry.row;
        const pinName = formatLeadPinName(lead.full_name, 16);

        const icon = L.divIcon({
          className: 'lead-pin-wrap lead-pin-named-wrap',
          iconSize: [0, 0],
          iconAnchor: [0, 0],
          popupAnchor: [0, -32],
          html: `<div class="lead-pin-marker lead-pin-named tone-${esc(pinTone.tone)}" title="${esc(lead.full_name)}"><span>${esc(pinName)}</span></div>`
        });

        const marker = L.marker([lat, lng], {
          icon,
          title: `${lead.full_name || 'Kandidat'} (${location.displayLabel})`
        }).addTo(markerLayer);

        clusterEntry.items.push({
          marker,
          name: pinName,
          label: pinName,
          districtIndex,
          districtTotal
        });

        const scoreText = entry.scoreDisplay?.scoring
          ? `${entry.scoreDisplay.scoring.totalScore}/${entry.scoreDisplay.scoring.maxScore} (${entry.scoreDisplay.scoring.percentageScore}%)`
          : '—';
        const jejerInfo = districtTotal > 1
          ? `<div class="lead-map-popup-jejer">Kandidat #${districtIndex + 1} dari ${districtTotal} di kecamatan ini</div>`
          : '';

        const popupHtml = `
          <div class="lead-map-popup">
            <div class="lead-map-popup-head">
              <strong>${esc(lead.full_name || 'Kandidat')}</strong>
              <span class="status-pill ${esc(pinTone.tone)}">${esc(pinTone.label)}</span>
            </div>
            <div class="lead-map-popup-meta">
              <div><b>Posisi:</b> ${esc(lead.position || '-')}</div>
              <div><b>Kecamatan:</b> ${esc(location.displayLabel)}</div>
              <div><b>Skor:</b> ${esc(scoreText)} · <b>Sumber:</b> ${esc(lead.source || '-')}</div>
              ${lead.whatsapp ? `<div><b>WhatsApp:</b> ${esc(lead.whatsapp)}</div>` : ''}
            </div>
            ${jejerInfo}
            <div class="lead-map-popup-actions">
              <button type="button" class="btn btn-primary btn-xs" data-popup-qa="${esc(lead.id)}">Detail Q&amp;A</button>
              <button type="button" class="btn btn-secondary btn-xs" data-popup-edit="${esc(lead.id)}">Edit</button>
              ${lead.cv_path ? `<button type="button" class="btn btn-secondary btn-xs" data-popup-cv="${esc(lead.id)}">Open CV</button>` : ''}
            </div>
          </div>
        `;

        marker.bindTooltip(`${esc(lead.full_name)} · ${esc(lead.position || '-')} (${esc(location.district || location.displayLabel)})`, {
          direction: 'top',
          offset: [0, -30]
        });
        marker.bindPopup(popupHtml, { maxWidth: 310, minWidth: 240 });
      }

      clusterMarkersMeta.push(clusterEntry);
    }
    fitAll();
  };

  map.on('zoomend viewreset', repositionJejerMarkers);

  map.on('popupopen', event => {
    const popupEl = event.popup?.getElement?.();
    if (!popupEl) return;
    popupEl.querySelector('[data-popup-qa]')?.addEventListener('click', ev => {
      const id = ev.currentTarget.dataset.popupQa;
      openStage1LeadDetailById(id, entries, activeVacancies);
    });
    popupEl.querySelector('[data-popup-edit]')?.addEventListener('click', ev => {
      const id = ev.currentTarget.dataset.popupEdit;
      map.closePopup();
      triggerStage1EditById(id);
    });
    popupEl.querySelector('[data-popup-cv]')?.addEventListener('click', ev => {
      const id = ev.currentTarget.dataset.popupCv;
      const record = findStage1LeadById(stage1Leads, id);
      if (!record?.cv_path) { say('CV file path not found.'); return; }
      openSignedDocumentInNewTab('candidate-stage1-cv', record.cv_path, 'CV', ev.currentTarget);
    });
    popupEl.querySelector('[data-popup-edit-pins]')?.addEventListener('click', () => {
      map.closePopup();
      recruitActiveTab = 'map-pins';
      loadView('recruitmentSettings');
    });
  });

  drawMarkers(activeDataset);
  setTimeout(() => {
    try {
      map.invalidateSize();
      repositionJejerMarkers();
    } catch {}
  }, 80);

  $('#stage1-map-fit', host)?.addEventListener('click', () => {
    $$('[data-map-cluster], [data-map-office]', host).forEach(el => el.classList.remove('is-selected'));
    fitAll();
  });

  return {
    updateDataset: drawMarkers,
    focusOffice: (officeId, btn) => {
      const pin = fixedOfficeMeta.find(p => p.id === officeId);
      if (!pin) return;
      $$('[data-map-cluster], [data-map-office]', host).forEach(el => el.classList.toggle('is-selected', el === btn));
      map.setView([pin.lat, pin.lng], 13, { animate: true });
      repositionJejerMarkers();
    },
    focusCluster: (districtKey, btn) => {
      const cluster = activeDataset.districtClusters.find(c => c.districtKey === districtKey);
      if (!cluster) return;
      $$('[data-map-cluster], [data-map-office]', host).forEach(el => el.classList.toggle('is-selected', el === btn));
      map.setView([cluster.lat, cluster.lng], 13, { animate: true });
      repositionJejerMarkers();
    }
  };
}

function syncDemoStage1LeadStorage() {
  if (!isDemoMode) return;
  try {
    const customOnly = stage1Leads.filter(item => !DEMO_STAGE1_SEED_IDS.has(String(item.id)));
    localStorage.setItem(DEMO_STAGE1_LEADS_KEY, JSON.stringify(customOnly));
    const presentIds = new Set(stage1Leads.map(item => String(item.id)));
    const dismissed = [...DEMO_STAGE1_SEED_IDS].filter(id => !presentIds.has(id));
    localStorage.setItem(DEMO_DISMISSED_STAGE1_KEY, JSON.stringify(dismissed));
  } catch {}
}

async function triggerStage1WhatsAppFinalInterview(record) {
  if (!record?.id) return;
  const idx = getWorkspaceIndexes();
  const linkedApplicant = findMatchingApplicantForLead(record, {
    applicants,
    interviews,
    invitedCandidates,
    indexes: idx
  });
  const existingFinal = interviews.find(i =>
    i.interview_stage === 'Final Interview' && (
      String(i.stage1_id || '') === String(record.id) ||
      (linkedApplicant?.id && String(i.applicant_id || '') === String(linkedApplicant.id))
    )
  ) || null;
  const payload = buildStage1WhatsAppFinalInterviewPayload(
    record,
    employees,
    getLocalTodayIso(),
    linkedApplicant,
    existingFinal
  );
  const nowIso = new Date().toISOString();

  const applyLocalState = savedRow => {
    const existingIdx = interviews.findIndex(i => String(i.id) === String(savedRow.id));
    if (existingIdx >= 0) interviews[existingIdx] = savedRow;
    else interviews.unshift(savedRow);
    if (linkedApplicant?.id && linkedApplicant.stage !== 'hired') {
      const appIdx = applicants.findIndex(a => String(a.id) === String(linkedApplicant.id));
      if (appIdx >= 0) applicants[appIdx] = { ...applicants[appIdx], stage: 'os_sent', updated_at: nowIso };
    }
    workspaceIndexesCache = null;
    const statusCell = document.querySelector(`[data-stage1-status="${record.id}"]`);
    if (statusCell) {
      statusCell.innerHTML = `<span class="status-pill gold">Final Interview · Sent to OS</span>`;
    }
  };

  try {
    if (isDemoMode || !supabase) {
      const demoRow = {
        ...payload,
        id: payload.id || `intv-wa-${Date.now()}`,
        updated_at: nowIso,
        created_at: existingFinal?.created_at || nowIso
      };
      applyLocalState(demoRow);
      say(`Status ${record.full_name} diperbarui ke Final Interview (Sent to OS) · PIC ${payload.pic_name}.`);
      return;
    }
    if (interviewsTableMissing) {
      say('Tabel candidate_interviews belum tersedia di database.');
      return;
    }

    const { id: existingId, ...rawBody } = payload;
    const buildRecordBody = () => {
      const body = { ...rawBody, updated_at: nowIso };
      if (interviewDateColMissing) delete body.interview_date;
      if (interviewContractNoColMissing) delete body.contract_number;
      if (interviewOfficialDeptColMissing) delete body.official_department;
      if (interviewSalaryTierColMissing) delete body.salary_tier;
      return body;
    };
    const persistRecord = body => (existingId
      ? supabase.from('candidate_interviews').update(body).eq('id', existingId).select('*').single()
      : supabase.from('candidate_interviews').insert({ ...body, created_by: currentUserId }).select('*').single());

    let { data: savedRow, error } = await persistRecord(buildRecordBody());
    if (error && isMissingSchemaError(error)) {
      const msg = String(error.message || '').toLowerCase();
      if (msg.includes('interview_date')) interviewDateColMissing = true;
      if (msg.includes('contract_number')) interviewContractNoColMissing = true;
      if (msg.includes('official_department')) interviewOfficialDeptColMissing = true;
      if (msg.includes('salary_tier')) interviewSalaryTierColMissing = true;
      ({ data: savedRow, error } = await persistRecord(buildRecordBody()));
    }
    if (error) throw error;

    if (linkedApplicant?.id && linkedApplicant.stage !== 'hired') {
      const { error: osErr } = await supabase.from('applicants')
        .update({ stage: 'os_sent', updated_at: nowIso })
        .eq('id', linkedApplicant.id);
      if (osErr) {
        await supabase.from('applicants')
          .update({ stage: 'stage4_pending', updated_at: nowIso })
          .eq('id', linkedApplicant.id);
      }
    }
    applyLocalState(savedRow || { ...rawBody, id: existingId || `intv-wa-${Date.now()}`, updated_at: nowIso });
    bumpDataRevision();
    void syncWorkspaceSliceCache(['interviews', 'applicants', 'meta']);
    say(`Status ${record.full_name} diperbarui ke Final Interview (Sent to OS) · PIC ${payload.pic_name}.`);
  } catch (err) {
    say(formatAppError(err, 'Gagal memperbarui status ke Final Interview (Sent to OS).'));
  }
}

function bindStage1Actions() {
  const tbody = $('#stage1-rows');
  if (!tbody || tbody.dataset.stage1Bound === '1') return;
  tbody.dataset.stage1Bound = '1';

  tbody.addEventListener('click', async event => {
    const waEl = event.target.closest('[data-stage1-wa]');
    if (waEl) {
      const record = findStage1LeadById(stage1Leads, waEl.dataset.stage1Wa);
      if (record) void triggerStage1WhatsAppFinalInterview(record);
      return;
    }

    const cvBtn = event.target.closest('[data-stage1-cv]');
    if (cvBtn) {
      const record = findStage1LeadById(stage1Leads, cvBtn.dataset.stage1Cv);
      if (!record?.cv_path) { say('CV file path not found.'); return; }
      openSignedDocumentInNewTab('candidate-stage1-cv', record.cv_path, 'CV', cvBtn);
      return;
    }

    const editBtn = event.target.closest('[data-stage1-edit]');
    if (editBtn) {
      triggerStage1EditById(editBtn.dataset.stage1Edit);
      return;
    }

    const delBtn = event.target.closest('[data-stage1-delete]');
    if (delBtn) {
      const record = findStage1LeadById(stage1Leads, delBtn.dataset.stage1Delete);
      if (!record) return;
      const { openConfirmDialog } = await loadAdminModalsModule();
      const confirmed = await openConfirmDialog({
        title: 'Delete Lead Record',
        message: `Delete lead ${record.full_name}${record.position ? ` (${record.position})` : ''} from Lead Register?`,
        confirmLabel: 'Delete',
        danger: true
      });
      if (!confirmed) return;
      delBtn.disabled = true;
      delBtn.textContent = 'Deleting…';
      try {
        if (isDemoMode || !supabase) {
          stage1Leads = stage1Leads.filter(item => String(item.id) !== String(record.id));
          syncDemoStage1LeadStorage();
          bumpDataRevision();
          say(`Deleted lead ${record.full_name}.`);
          renderStage1();
          return;
        }
        await deleteStage1LeadRemote(supabase, record);
        stage1Leads = stage1Leads.filter(item => String(item.id) !== String(record.id));
        bumpDataRevision();
        void syncWorkspaceSliceCache(['stage1', 'meta']);
        say(`Deleted lead ${record.full_name}.`);
        renderStage1();
      } catch (error) {
        delBtn.disabled = false;
        delBtn.textContent = 'Delete';
        say(formatAppError(error, 'Failed to delete lead record.'));
      }
    }
  });
}

/* Legacy Recruitment >> Settings view merged into System Settings -> Recruitment Settings -> /form Fields & Sections */

/* ============================================================================
 * CANDIDATE LIST (stage2) — Live unified STATUS, Actions: Edit, Delete, Duplicate
 * ============================================================================ */
const STAGE2_FIELD_ORDER = [
  'tempat_lahir', 'tanggal_lahir', 'gender', 'gol_darah', 'agama', 'warga_negara',
  'alamat_provinsi', 'alamat_kota_nama', 'alamat_kecamatan', 'alamat_desa', 'alamat_jalan', 'alamat_rt', 'alamat_rw', 'alamat_kodepos', 'domisili_berbeda', 'domisili',
  'telepon', 'email', 'tinggi', 'berat',
  'ayah_nama', 'ayah_umur', 'ayah_pendidikan', 'ayah_pekerjaan', 'ibu_nama', 'ibu_umur', 'ibu_pendidikan', 'ibu_pekerjaan',
  'saudara_count', 'saudara2_nama', 'saudara2_lp', 'saudara2_umur', 'saudara2_pendidikan', 'saudara2_pekerjaan',
  'saudara3_nama', 'saudara3_lp', 'saudara3_umur', 'saudara3_pendidikan', 'saudara3_pekerjaan',
  'saudara4_nama', 'saudara4_lp', 'saudara4_umur', 'saudara4_pendidikan', 'saudara4_pekerjaan',
  'status_kawin', 'pasangan_nama', 'pasangan_lp', 'pasangan_umur', 'pasangan_pendidikan', 'pasangan_pekerjaan', 'anak_count',
  'anak1_nama', 'anak1_lp', 'anak1_umur', 'anak1_pendidikan', 'anak1_pekerjaan',
  'anak2_nama', 'anak2_lp', 'anak2_umur', 'anak2_pendidikan', 'anak2_pekerjaan',
  'anak3_nama', 'anak3_lp', 'anak3_umur', 'anak3_pendidikan', 'anak3_pekerjaan',
  'pendidikan_terakhir', 'sd_instansi', 'sd_kota', 'sd_lulus', 'smp_instansi', 'smp_kota', 'smp_lulus',
  'sma_instansi', 'sma_kota', 'sma_jurusan', 'sma_lulus', 'diploma_instansi', 'diploma_kota', 'diploma_jurusan', 'diploma_lulus',
  'universitas_instansi', 'universitas_kota', 'universitas_jurusan', 'universitas_lulus',
  'bahasa_count', 'bahasa1', 'bahasa1_bicara', 'bahasa1_baca', 'bahasa1_tulis', 'bahasa1_lainnya',
  'bahasa2', 'bahasa2_bicara', 'bahasa2_baca', 'bahasa2_tulis', 'bahasa2_lainnya',
  'bahasa3', 'bahasa3_bicara', 'bahasa3_baca', 'bahasa3_tulis', 'bahasa3_lainnya',
  'bahasa4', 'bahasa4_bicara', 'bahasa4_baca', 'bahasa4_tulis', 'bahasa4_lainnya', 'hobby', 'kerja_count',
  ...[1, 2, 3].flatMap(i => ['perusahaan', 'periode_mulai', 'periode_selesai', 'jabatan', 'usaha', 'jumlah', 'atasan', 'gaji', 'alasan'].map(key => `kerja${i}_${key}`)),
  'mulai_kerja', 'gaji_harapan', 'fasilitas_harapan',
  'referensi1_nama', 'referensi1_alamat', 'referensi1_telepon', 'referensi1_pekerjaan', 'referensi1_hubungan',
  'jawaban1', 'jawaban2', 'jawaban3', 'setuju'
];
const STAGE2_FIELD_RANK = new Map(STAGE2_FIELD_ORDER.map((key, index) => [key, index]));

function stage2FieldKeys(rows) {
  const excluded = new Set([
    'nama', 'nik', 'posisi', 'ktp_foto', 'ktp_path', 'cv_path', 'alamat_asal', 'alamat_tipe',
    'alamat_provinsi_id', 'alamat_kota_id', 'alamat_kecamatan_id', 'alamat_desa_id',
    'alamat_kota_jenis', 'alamat_wilayah_type', 'umur', 'nama_terang',
    'saudara1_nama', 'saudara1_lp', 'saudara1_umur', 'saudara1_pendidikan', 'saudara1_pekerjaan',
    '__form_step', '__saved_at', '__cv_filename', '__cv_path', '__duplicated_from_id', '__duplicated_from_position'
  ]);
  const keys = new Set();
  rows.forEach(row => Object.keys(row.application_data || {}).forEach(key => {
    if (excluded.has(key) || key.startsWith('_') || key.endsWith('_id')) return;
    keys.add(key);
  }));
  return [...keys].sort((a, b) => {
    const ra = STAGE2_FIELD_RANK.get(a);
    const rb = STAGE2_FIELD_RANK.get(b);
    if (ra !== undefined || rb !== undefined) return (ra ?? Number.MAX_SAFE_INTEGER) - (rb ?? Number.MAX_SAFE_INTEGER);
    const ma = a.match(/^(saudara|anak|bahasa|kerja)(\d+)_/);
    const mb = b.match(/^(saudara|anak|bahasa|kerja)(\d+)_/);
    if (ma && mb && ma[1] === mb[1] && Number(ma[2]) !== Number(mb[2])) return Number(ma[2]) - Number(mb[2]);
    return applicationFieldLabel(a).localeCompare(applicationFieldLabel(b), 'en', { numeric: true, sensitivity: 'base' });
  });
}

const STAGE2_COMPACT_FIELDS = new Set(['tanggal_lahir', 'gender', 'gol_darah', 'agama', 'warga_negara', 'tinggi', 'berat', 'alamat_rt', 'alamat_rw', 'alamat_kodepos', 'domisili_berbeda', 'saudara_count', 'anak_count', 'bahasa_count', 'kerja_count', 'setuju', 'mulai_kerja']);

function stage2CellClass(key) {
  if (STAGE2_COMPACT_FIELDS.has(key) || /^(saudara|anak)\d+_(lp|umur)$|_lulus$|_umur$|_periode_(mulai|selesai)$/.test(key)) return 'col-compact-cell';
  if (/^(telepon|email|referensi\d+_telepon)$/.test(key)) return 'col-contact-cell';
  if (/^(alamat_jalan|domisili|hobby|fasilitas_harapan|jawaban\d+|referensi\d+_alamat)$|^kerja\d+_(perusahaan|jabatan|usaha|alasan)$/.test(key)) return 'col-wide-cell';
  return '';
}

function stage2RowHtml(row, keys, idx = getWorkspaceIndexes(), keyClasses = null) {
  const data = row.application_data || {};
  const pos = row.position || data.posisi || '—';
  const progress = deriveCandidateProgress(row, getInterviewsForApplicant(row.id, row), getEmployeeForApplicant(row), null, { applicants, indexes: idx });
  const fullName = row.full_name || '';
  const nameHtml = fullName.length > 34
    ? `<b class="cell-clamp-2" title="${esc(fullName)}">${esc(fullName)}</b>`
    : `<b>${esc(fullName)}</b>`;
  const posHtml = pos !== '—' && (pos.length > 34 || pos.includes('\n'))
    ? `<div class="cell-clamp-2" title="${esc(pos)}">${esc(pos)}</div>`
    : esc(pos);
  let dynCells = '';
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const rawVal = key === 'alamat_jalan'
      ? stripAddressTypePrefix(data.alamat_jalan, data.alamat_tipe)
      : data[key];
    const val = displayApplicationValue(rawVal);
    const cls = keyClasses ? keyClasses[i] : stage2CellClass(key);
    const clsAttr = cls ? ` class="${cls}"` : '';
    if (val === '—' || (val.length <= 34 && !val.includes('\n'))) {
      dynCells += `<td${clsAttr}>${esc(val)}</td>`;
    } else {
      dynCells += `<td${clsAttr}><div class="cell-clamp-2" title="${esc(val)}">${esc(val)}</div></td>`;
    }
  }
  return `<tr><td>${nameHtml}<small class="table-subline">${esc(row.nik)}${candidateBrandBadgeHtml(row)}</small></td>
    <td>${posHtml}</td>
    ${dynCells}
    <td>${row.ktp_path ? `<button class="icon-btn" data-stage2-ktp="${esc(row.id)}">Open ID Card</button>` : '—'}</td>
    <td>${row.cv_path ? `<button class="icon-btn" data-stage2-cv="${esc(row.id)}">Open CV</button>` : '—'}</td>
    <td><span class="status-pill ${progress.tone}">${esc(progress.label)}</span></td>
    <td><div class="row-actions stage2-actions">
      <button class="icon-btn" data-stage2-edit="${esc(row.id)}">Edit</button>
      <button class="icon-btn" data-stage2-dup="${esc(row.id)}">Duplicate</button>
      <button class="icon-btn danger" data-stage2-delete="${esc(row.id)}">Delete</button>
    </div></td></tr>`;
}

function openSignedDocumentInNewTab(bucket, path, label, button) {
  const tab = window.open('about:blank', '_blank');
  if (!tab) { say('Document tab was blocked by your browser. Please allow pop-ups and retry.'); return; }
  try {
    tab.opener = null;
    tab.document.title = `Preparing ${label}`;
    tab.document.body.innerHTML = `<p style="font:14px Arial,sans-serif;padding:24px;color:#243238">Preparing document…</p>`;
  } catch {}
  const original = button?.textContent;
  if (button) { button.disabled = true; button.textContent = 'Opening…'; }
  supabase.storage.from(bucket).createSignedUrl(path, 300).then(({ data, error }) => {
    if (error) throw error;
    if (!data?.signedUrl) throw new Error(`Unable to generate link for ${label}.`);
    tab.location.replace(data.signedUrl);
  }).catch(error => {
    try { tab.close(); } catch {}
    say(formatAppError(error, `Unable to open ${label}.`));
  }).finally(() => {
    if (button) { button.disabled = false; button.textContent = original || `Open ${label}`; }
  });
}

function bindStage2DocumentActions() {
  const tbody = $('#candidate-rows');
  if (!tbody || tbody.dataset.docBound === '1') return;
  tbody.dataset.docBound = '1';
  tbody.addEventListener('click', event => {
    const ktpBtn = event.target.closest('[data-stage2-ktp]');
    if (ktpBtn) {
      const record = applicants.find(item => item.id === ktpBtn.dataset.stage2Ktp);
      if (!record?.ktp_path) { say('ID Card file path not found.'); return; }
      openSignedDocumentInNewTab('candidate-identity', record.ktp_path, 'ID Card', ktpBtn);
      return;
    }
    const cvBtn = event.target.closest('[data-stage2-cv]');
    if (cvBtn) {
      const record = applicants.find(item => item.id === cvBtn.dataset.stage2Cv);
      if (!record?.cv_path) { say('CV file path not found.'); return; }
      openSignedDocumentInNewTab('candidate-files', record.cv_path, 'CV', cvBtn);
    }
  });
}

async function loadPositionList() {
  if (stage2PositionsCache.length) return stage2PositionsCache;
  if (isDemoMode || !supabase) {
    const stored = readDemoRecruitmentStore();
    const savedList = Array.isArray(stored.application_positions) && stored.application_positions.length
      ? stored.application_positions
      : stored.stage2_form_schema?.positions;
    const baseList = Array.isArray(savedList) && savedList.length
      ? savedList
      : DEFAULT_VACANCIES.map(v => v.name);
    stage2PositionsCache = [...new Set(baseList.map(v => String(v || '').trim()).filter(Boolean))];
    return stage2PositionsCache;
  }
  const cached = await cacheGet('positions_list', { maxAgeMs: 10 * 60 * 1000 });
  if (cached?.value?.length && !cached.stale) {
    stage2PositionsCache = cached.value;
    return stage2PositionsCache;
  }
  const { data, error } = await supabase.from('portal_settings').select('value').eq('key', 'application_positions').maybeSingle();
  if (error) throw error;
  const values = Array.isArray(data?.value) ? data.value : [];
  stage2PositionsCache = [...new Set(values.map(value => String(value || '').trim()).filter(Boolean))];
  cacheSet('positions_list', stage2PositionsCache).catch(() => {});
  return stage2PositionsCache;
}

function candidateEditModal() {
  let modal = $('#candidate-edit-modal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'candidate-edit-modal';
  modal.className = 'modal-backdrop hidden';
  modal.innerHTML = `<section class="employee-modal-card candidate-edit-card" role="dialog" aria-modal="true" aria-labelledby="candidate-edit-title">
    <div class="employee-modal-head candidate-edit-head"><div><small>RECRUITMENT · CANDIDATE REVIEW</small><h2 id="candidate-edit-title">Edit Candidate</h2><p id="candidate-edit-summary"></p></div><button type="button" class="modal-close" id="candidate-edit-close" aria-label="Close">×</button></div>
    <div id="candidate-edit-form-slot" class="candidate-edit-form-slot"></div>
    <div id="candidate-edit-error" class="form-error candidate-edit-error" role="alert"></div>
    <div class="employee-modal-actions candidate-edit-footer"><button type="button" class="btn btn-secondary" id="candidate-edit-cancel">Cancel</button><button type="button" class="btn btn-primary" id="candidate-edit-save">Save Changes</button></div>
  </section>`;
  document.body.append(modal);
  const close = () => { modal.classList.add('hidden'); editingApplicantId = null; adminEditorBinding = null; };
  $('#candidate-edit-close', modal).addEventListener('click', close);
  $('#candidate-edit-cancel', modal).addEventListener('click', close);
  bindSafeModalClose(modal, close, { closeOnBackdrop: false });
  $('#candidate-edit-save', modal).addEventListener('click', saveStage2Candidate);
  return modal;
}

async function openStage2CandidateEditor(applicant) {
  const modal = candidateEditModal();
  editingApplicantId = applicant.id;
  adminEditorBinding = null;
  const values = {
    ...(applicant.application_data || {}),
    nama: applicant.full_name || applicant.application_data?.nama || '',
    nik: applicant.nik || applicant.application_data?.nik || '',
    posisi: applicant.position || applicant.application_data?.posisi || '',
    cv_path: applicant.cv_path || '',
    ktp_path: applicant.ktp_path || ''
  };
  $('#candidate-edit-title', modal).textContent = `Edit · ${applicant.full_name || 'Unnamed'}`;
  $('#candidate-edit-summary', modal).textContent = `${values.nik} · ${values.posisi} · Five sections matching the candidate application form`;
  $('#candidate-edit-error', modal).textContent = '';
  const { renderAdminEditorMarkup, bindAdminEditorForm } = await loadApplicantModule();
  $('#candidate-edit-form-slot', modal).innerHTML = renderAdminEditorMarkup(values, stage2PositionsCache);
  modal.classList.remove('hidden');

  const form = $('#admin-candidate-form', modal);
  $$('[data-admin-document]', modal).forEach(button => button.addEventListener('click', () => {
    const current = applicants.find(item => item.id === editingApplicantId);
    if (!current) return;
    const isKtp = button.dataset.adminDocument === 'ktp';
    const path = isKtp ? current.ktp_path : current.cv_path;
    if (!path) { say(`${isKtp ? 'ID card photo' : 'CV'} is unavailable.`); return; }
    openSignedDocumentInNewTab(isKtp ? 'candidate-identity' : 'candidate-files', path, isKtp ? 'ID Card' : 'CV', button);
  }));
  adminEditorBinding = await bindAdminEditorForm(form, values);
}

async function saveStage2Candidate() {
  const modal = $('#candidate-edit-modal');
  const errorBox = $('#candidate-edit-error', modal);
  const save = $('#candidate-edit-save', modal);
  const applicant = applicants.find(item => item.id === editingApplicantId);
  const form = $('#admin-candidate-form', modal);
  if (!applicant || !form || !adminEditorBinding) {
    errorBox.textContent = 'Editor form is not ready. Close and reopen the candidate record.';
    return;
  }
  const fullName = String(form.elements.namedItem('nama')?.value || '').trim();
  const nik = String(form.elements.namedItem('nik')?.value || '').replace(/\D/g, '');
  const position = String(form.elements.namedItem('posisi')?.value || '').trim();
  if (fullName.length < 2) { errorBox.textContent = 'Full name must be at least 2 characters.'; adminEditorBinding.goToStep(0); form.elements.namedItem('nama')?.focus(); return; }
  if (!/^\d{16}$/.test(nik)) { errorBox.textContent = 'ID Card NIK must be exactly 16 digits.'; adminEditorBinding.goToStep(0); form.elements.namedItem('nik')?.focus(); return; }
  if (!position) { errorBox.textContent = 'Applied position is required.'; adminEditorBinding.goToStep(0); form.elements.namedItem('posisi')?.focus(); return; }
  if (applicants.some(item => item.id !== applicant.id && item.nik === nik && String(item.position || '').toLowerCase() === position.toLowerCase())) {
    errorBox.textContent = 'A candidate record with this NIK and position already exists.';
    adminEditorBinding.goToStep(0);
    form.elements.namedItem('nik')?.focus();
    return;
  }
  let baseAppData = applicant.application_data || {};
  try {
    const { data: fullRow } = await supabase.from('applicants').select('application_data').eq('id', applicant.id).maybeSingle();
    if (fullRow?.application_data) baseAppData = fullRow.application_data;
  } catch {}
  const { collectAdminEditorData } = await loadApplicantModule();
  const nextData = collectAdminEditorData(form, baseAppData);
  nextData.nama = fullName;
  nextData.nik = nik;
  nextData.posisi = position;
  errorBox.textContent = '';
  save.disabled = true;
  save.textContent = 'Saving…';
  try {
    const { error } = await supabase.from('applicants').update({
      full_name: fullName,
      nik,
      position,
      application_data: nextData,
      updated_at: new Date().toISOString()
    }).eq('id', applicant.id);
    if (error) throw error;
    await refreshWorkspaceSlices(['applicants']);
    say(`Updated record for ${fullName}.`);
    modal.classList.add('hidden');
    editingApplicantId = null;
    adminEditorBinding = null;
    renderStage2();
  } catch (saveError) {
    errorBox.textContent = formatAppError(saveError, 'Failed to save candidate record.');
  } finally {
    save.disabled = false;
    save.textContent = 'Save Changes';
  }
}

function bindStage2CandidateActions() {
  const tbody = $('#candidate-rows');
  if (!tbody || tbody.dataset.candBound === '1') return;
  tbody.dataset.candBound = '1';
  tbody.addEventListener('click', async event => {
    const editBtn = event.target.closest('[data-stage2-edit]');
    if (editBtn) {
      const targetId = editBtn.dataset.stage2Edit;
      let applicant = applicants.find(item => item.id === targetId);
      if (!applicant) return;
      try {
        const [, hydrated] = await Promise.all([
          loadPositionList(),
          hydrateSingleApplicantDetail(targetId, { requireAnswers: false, requireFullForm: true })
        ]);
        if (hydrated) applicant = hydrated;
        await openStage2CandidateEditor(applicant);
      } catch (error) {
        say(formatAppError(error, 'Unable to open candidate editor.'));
      }
      return;
    }

    const dupBtn = event.target.closest('[data-stage2-dup]');
    if (dupBtn) {
      const applicant = applicants.find(item => item.id === dupBtn.dataset.stage2Dup);
      if (!applicant) return;
      const [{ openDuplicateCandidateModal }, positions] = await Promise.all([
        loadAdminModalsModule(),
        loadPositionList().catch(() => stage2PositionsCache)
      ]);
      openDuplicateCandidateModal({
        applicant,
        positions,
        onSave: async newPosition => {
          const payload = buildDuplicateCandidatePayload(applicant, newPosition, applicants);
          let insertRes = await supabase.from('applicants').insert(payload).select('*').single();
          if (insertRes.error && isMissingSchemaError(insertRes.error)) {
            const { duplicated_from: _drop, ...fallbackPayload } = payload;
            insertRes = await supabase.from('applicants').insert(fallbackPayload).select('*').single();
          }
          if (insertRes.error) {
            if (String(insertRes.error.message || '').includes('applicants_nik_unique')) {
              throw new Error('Database still enforces unique NIK across positions. Run SQL migration v2/v3 in Supabase SQL Editor.');
            }
            throw insertRes.error;
          }
          const inserted = insertRes.data;
          if (inserted?.id) {
            const sourceDisc = getDiscForApplicant(applicant);
            const discPayload = buildDuplicatedDiscPayload(sourceDisc, inserted.id);
            if (discPayload) {
              await supabase.from('disc_submissions').insert(discPayload).then(() => {}, () => {});
            }

            const intPayloads = buildDuplicatedInterviewPayloads(getInterviewsForApplicant(applicant.id, applicant), inserted, currentUserId);
            if (intPayloads.length && !interviewsTableMissing) {
              const prepared = intPayloads.map(({ interview_date: d, contract_number: c, ...rest }) => ({
                ...rest,
                ...(interviewDateColMissing ? {} : { interview_date: d }),
                ...(interviewContractNoColMissing ? {} : { contract_number: c })
              }));
              let { error: intErr } = await supabase.from('candidate_interviews').insert(prepared);
              if (intErr && isMissingSchemaError(intErr)) {
                const msg = String(intErr.message || '').toLowerCase();
                if (msg.includes('interview_date')) interviewDateColMissing = true;
                if (msg.includes('contract_number')) interviewContractNoColMissing = true;
                const stripped = intPayloads.map(({ interview_date: _d, contract_number: _c, ...rest }) => ({
                  ...rest,
                  ...(interviewDateColMissing ? {} : { interview_date: _d }),
                  ...(interviewContractNoColMissing ? {} : { contract_number: _c })
                }));
                ({ error: intErr } = await supabase.from('candidate_interviews').insert(stripped));
              }
              if (intErr) console.warn('Partial interview clone skipped:', intErr);
            }

            const sourceInvite = invitedCandidates.find(inv => inv.linked_applicant_id === applicant.id);
            const invitePayload = buildDuplicatedInvitePayload(sourceInvite, inserted, currentUserId);
            if (invitePayload && !invitedTableMissing) {
              await supabase.from('invited_candidates').insert(invitePayload).then(() => {}, () => {});
            }
          }
          await refreshWorkspaceSlices(['applicants', 'interviews', 'invited']);
          say(`${applicant.full_name} duplicated to ${newPosition} with existing progress carried over.`);
          renderStage2();
        }
      });
      return;
    }

    const delBtn = event.target.closest('[data-stage2-delete]');
    if (delBtn) {
      const applicant = applicants.find(item => item.id === delBtn.dataset.stage2Delete);
      if (!applicant) return;
      if (employees.some(employee => employee.applicant_id === applicant.id)) {
        say('Candidate is already linked to Employee Directory. Remove or update the employee record first.');
        return;
      }
      const { openConfirmDialog } = await loadAdminModalsModule();
      const confirmed = await openConfirmDialog({
        title: 'Delete Candidate',
        message: `Delete candidate ${applicant.full_name} (NIK ${applicant.nik})?`,
        confirmLabel: 'Delete',
        danger: true
      });
      if (!confirmed) return;
      delBtn.disabled = true;
      delBtn.textContent = 'Deleting…';
      try {
        const { error } = await supabase.from('applicants').delete().eq('id', applicant.id);
        if (error) throw error;
        applicants = applicants.filter(item => item.id !== applicant.id);
        bumpDataRevision();
        void syncWorkspaceSliceCache(['applicants']);
        say(`Deleted candidate ${applicant.full_name}.`);
        renderStage2();
      } catch (error) {
        delBtn.disabled = false;
        delBtn.textContent = 'Delete';
        say(formatAppError(error, 'Failed to delete candidate.'));
      }
    }
  });
}

function getStage2SearchText(item) {
  if (item._search !== null) return item._search;
  const row = item.row;
  item._search = `${row.full_name || ''} ${row.nik || ''} ${row.position || ''} ${resolveCandidateBrandKey(row)} ${Object.entries(row.application_data || {}).filter(([k]) => k !== 'alamat_tipe').map(([k, v]) => (k === 'alamat_jalan' ? stripAddressTypePrefix(v, row.application_data?.alamat_tipe) : v)).join(' ')}`.toLowerCase();
  return item._search;
}

function renderStage2() {
  const idx = getWorkspaceIndexes();
  const baseRows = applicants.filter(row => row.stage !== 'stage1_pending');
  const availableMonths = collectAvailableMonthKeys(baseRows.map(r => r.created_at));
  const allRows = filterRecordsByMonthPeriod(baseRows, stage2PeriodMonth, r => r.created_at);
  const keys = getMemoizedStage2FieldKeys(allRows, stage2PeriodMonth);
  const keyClasses = keys.map(stage2CellClass);
  const indexedRows = allRows.map(row => ({ row, _search: null }));
  const headerCells = [
    '<th>APPLICANT</th>',
    '<th>POSITION</th>',
    ...keys.map((key, i) => {
      const cls = keyClasses[i];
      return `<th${cls ? ` class="${cls}"` : ''}>${esc(applicationFieldLabel(key).toUpperCase())}</th>`;
    }),
    '<th>ID CARD</th>', '<th>CV</th>', '<th>STATUS</th>', '<th>ACTIONS</th>'
  ].join('');
  const monthFilterHtml = buildMonthPeriodSelectHtml('stage2-month-filter', stage2PeriodMonth, availableMonths, 'Periode Candidate List');
  content.innerHTML = header('Candidate List', '', '<button class="btn btn-secondary" id="refresh-stage2">Refresh ↻</button>') +
    `<section class="panel table-panel stage2-candidate-panel">${tableToolbar('Search name / NIK / position…', 'Candidate List', monthFilterHtml)}
      <div class="table-wrap recruitment-data-scroll"><table class="data-table recruitment-wide-table"><thead><tr>${headerCells}</tr></thead><tbody id="candidate-rows"></tbody></table></div><div id="stage2-pager"></div></section>`;
  $('#refresh-stage2')?.addEventListener('click', () => loadView('stage2', true));
  $('#stage2-month-filter')?.addEventListener('change', e => {
    stage2PeriodMonth = e.target.value || 'all';
    renderStage2();
  });

  let currentQuery = '';
  let currentPage = 1;
  let currentPageSize = 'all';

  const paint = () => {
    const filtered = currentQuery
      ? indexedRows.filter(item => getStage2SearchText(item).includes(currentQuery)).map(item => item.row)
      : allRows;
    const paged = paginateRows(filtered, currentPage, currentPageSize);
    currentPage = paged.page;
    renderChunkedRows($('#candidate-rows'), paged.items, row => stage2RowHtml(row, keys, idx, keyClasses), {
      initialCount: 16,
      chunkSize: 16,
      emptyHtml: emptyRow(6 + keys.length, stage2PeriodMonth === 'all' ? 'No candidate forms' : 'No candidate forms in this period')
    });
    renderPaginationFooter($('#stage2-pager'), paged, (nextPage, nextSize) => {
      currentPage = nextPage;
      currentPageSize = nextSize;
      paint();
    });
    bindStage2DocumentActions();
    bindStage2CandidateActions();
  };
  paint();
  bindSearch('#table-search', query => {
    currentQuery = query;
    currentPage = 1;
    paint();
  });
}

function renderStage3() {
  const idx = getWorkspaceIndexes();
  const discDateOf = row => getDiscForApplicant(row)?.completed_at || row.created_at;
  const baseRows = applicants.filter(row => getDiscForApplicant(row) || row.stage === 'disc_completed' || row.stage === 'hired');
  const availableMonths = collectAvailableMonthKeys(baseRows.map(discDateOf));
  const rows = filterRecordsByMonthPeriod(baseRows, stage3PeriodMonth, discDateOf);
  const indexedRows = rows.map(row => ({ row, _search: null }));
  const getStage3Search = item => {
    if (item._search === null) {
      const r = item.row;
      item._search = `${r.full_name || ''} ${r.nik || ''} ${r.position || ''} ${resolveCandidateBrandKey(r)}`.toLowerCase();
    }
    return item._search;
  };
  const monthFilterHtml = buildMonthPeriodSelectHtml('stage3-month-filter', stage3PeriodMonth, availableMonths, 'Periode DISC Assessment');
  content.innerHTML = header('DISC Assessment', '') +
    `<section class="panel table-panel">${tableToolbar('Search candidates…', 'DISC Assessment', monthFilterHtml)}<div class="table-wrap recruitment-data-scroll"><table class="data-table recruitment-wide-table disc-assessment-table">
      <thead><tr><th>APPLICANT / NIK</th><th>POSITION</th><th>AGE</th><th>STATUS</th><th>DISC GRAPHS (G1 · G2 · G3)</th><th>PERSONALITY / NATURAL PATTERN</th><th>ACTIONS</th></tr></thead>
      <tbody id="candidate-rows"></tbody></table></div><div id="stage3-pager"></div></section>`;

  $('#stage3-month-filter')?.addEventListener('change', e => {
    stage3PeriodMonth = e.target.value || 'all';
    renderStage3();
  });

  let currentQuery = '';
  let currentPage = 1;
  let currentPageSize = 'all';

  const paint = () => {
    const filtered = currentQuery
      ? indexedRows.filter(item => getStage3Search(item).includes(currentQuery)).map(item => item.row)
      : rows;
    const paged = paginateRows(filtered, currentPage, currentPageSize);
    currentPage = paged.page;
    renderChunkedRows($('#candidate-rows'), paged.items, row => applicantRowHtml(row, 'both', idx), {
      initialCount: 16,
      chunkSize: 16,
      emptyHtml: emptyRow(7, stage3PeriodMonth === 'all' ? 'No data available' : 'No DISC assessments in this period')
    });
    renderPaginationFooter($('#stage3-pager'), paged, (nextPage, nextSize) => {
      currentPage = nextPage;
      currentPageSize = nextSize;
      paint();
    });
    bindPrint();
  };
  paint();
  bindSearch('#table-search', query => {
    currentQuery = query;
    currentPage = 1;
    paint();
  });
}

/* ============================================================================
 * INVITED VIEW — 2-Card Switcher (Invited Candidates / CV Screening) + Month Filter
 * ============================================================================ */
function invitedCandidateRowHtml(row) {
  const statusTone = row.status === 'Responded' ? 'green' : 'gray';
  return `<tr>
    <td style="white-space:nowrap" data-sort-value="${esc(row.inviteDate || '')}"><span class="interview-date-meta">${esc(formatDmyDash(row.inviteDate || ''))}</span></td>
    <td><b>${esc(row.candidateName)}</b>${row.notes ? `<small class="table-subline">${esc(row.notes)}</small>` : ''}</td>
    <td>${esc(row.appliedPosition)}${row.isDuplicated ? '<small class="table-subline">Duplicated position</small>' : ''}</td>
    <td>${esc(row.source)}</td>
    <td><span class="status-pill ${statusTone}">${esc(row.status)}</span></td>
    <td><div class="row-actions">
      <button type="button" class="icon-btn" data-inv-edit="${esc(row.rowKey)}">Edit</button>
      <button type="button" class="icon-btn danger" data-inv-delete="${esc(row.rowKey)}">Delete</button>
    </div></td>
  </tr>`;
}

function renderInvitedView() {
  const allBuiltRows = getMemoizedInvitedRows();
  const availableMonths = collectAvailableMonthKeys([
    ...allBuiltRows.map(r => r.inviteDate),
    ...cvScreenings.map(s => resolveCvScreeningDate(s)),
    cvScreeningDateRange.startDate,
    cvScreeningDateRange.endDate
  ]);
  const effectiveInviteMonth = invitedPeriodMonth === 'custom'
    ? 'all'
    : invitedPeriodMonth;
  const allRows = filterRecordsByMonthPeriod(allBuiltRows, effectiveInviteMonth, r => r.inviteDate);
  const inviteRowByKey = new Map(allBuiltRows.map(r => [r.rowKey, r]));
  const indexedInviteRows = allRows.map(r => ({ row: r, _search: null }));
  const getInviteSearch = item => {
    if (item._search === null) {
      const r = item.row;
      item._search = `${r.inviteDate} ${r.candidateName} ${r.appliedPosition} ${r.source} ${r.status} ${r.notes}`.toLowerCase();
    }
    return item._search;
  };
  let screeningSummary = aggregateCvScreeningBySource(cvScreenings, cvScreeningDateRange);
  const linkedApplicantIds = new Set(invitedCandidates.map(i => i.linked_applicant_id).filter(Boolean));

  const migrationBanner = (!isDemoMode && (invitedTableMissing || cvScreeningsTableMissing))
    ? `<div class="upload-preview-box" style="margin-bottom:14px;border-color:#fca5a5;background:#fef2f2;color:#991b1b">Supabase tables <code>invited_candidates</code> / <code>cv_screenings</code> are not created yet. Run <code>database/migrations/20261121_hrga_workspace_v3.sql</code> and <code>v4</code> in Supabase SQL Editor.</div>`
    : '';

  const screeningRowHtml = item => `<tr>
        <td style="white-space:nowrap" data-sort-value="${esc(item.screeningDate || '')}">${item.screeningDate ? `<span class="interview-date-meta">${esc(formatDmyDash(item.screeningDate))}</span>` : '-'}</td>
        <td><b>${esc(item.position || '-')}</b></td>
        <td><b>${esc(item.source)}</b>${item.notes ? `<small class="table-subline">${esc(item.notes)}</small>` : ''}</td>
        <td><span class="status-pill blue">${item.screeningCount}</span></td>
        <td><div class="row-actions">
          <button type="button" class="icon-btn" data-scr-edit="${esc(item.rowKey)}">Edit</button>
          ${item.id ? `<button type="button" class="icon-btn danger" data-scr-delete="${esc(item.id)}">Delete</button>` : ''}
        </div></td>
      </tr>`;

  const emptyScreeningMsg = () => (cvScreeningDateRange.startDate || cvScreeningDateRange.endDate)
    ? 'No CV screening counts in this period'
    : 'No CV screening counts added yet';

  const invitedCountLabel = `${allRows.length} kandidat`;
  const screeningCountLabel = `${screeningSummary.totalCount} CV`;

  content.innerHTML = header('Invited', '',
    buildMonthPeriodSelectHtml('invited-month-filter', invitedPeriodMonth, availableMonths, 'Periode Invited & CV Screening') +
    '<button type="button" class="btn btn-secondary" id="refresh-invited">Refresh ↻</button>' +
    '<button type="button" class="btn btn-primary" id="add-invited-candidate">+ Add to List</button>'
  ) + migrationBanner + `
    <section class="stage1-card-switch" role="tablist" aria-label="Invited Views">
      <button type="button" class="stage1-switch-card ${invitedActiveCard === 'invited' ? 'is-active' : ''}" data-invited-card="invited" role="tab" aria-selected="${invitedActiveCard === 'invited'}">
        <span class="stage1-switch-icon" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/></svg>
        </span>
        <span class="stage1-switch-copy">
          <span class="stage1-switch-head">
            <strong>Invited Candidates</strong>
            <span class="stage1-switch-badge" id="invited-tab-badge">${esc(invitedCountLabel)}</span>
          </span>
        </span>
      </button>
      <button type="button" class="stage1-switch-card ${invitedActiveCard === 'screening' ? 'is-active' : ''}" data-invited-card="screening" role="tab" aria-selected="${invitedActiveCard === 'screening'}">
        <span class="stage1-switch-icon" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
        </span>
        <span class="stage1-switch-copy">
          <span class="stage1-switch-head">
            <strong>CV Screening</strong>
            <span class="stage1-switch-badge" id="screening-tab-badge">${esc(screeningCountLabel)}</span>
          </span>
        </span>
      </button>
    </section>
    <div id="invited-card-host"></div>`;

  $('#refresh-invited')?.addEventListener('click', () => loadView('invited', true));
  $('#invited-month-filter')?.addEventListener('change', e => {
    const val = e.target.value || 'all';
    invitedPeriodMonth = val;
    cvScreeningDateRange = getMonthDateBounds(val);
    renderInvitedView();
  });

  const openInviteEditor = async (existingRow = null) => {
    const [{ openInvitedCandidateModal }, positions] = await Promise.all([
      loadAdminModalsModule(),
      loadPositionList().catch(() => stage2PositionsCache)
    ]);
    openInvitedCandidateModal({
      existing: existingRow,
      positions,
      applicants,
      linkedApplicantIds,
      onSave: async payload => {
        const nowIso = new Date().toISOString();
        const recordPayload = {
          invite_date: payload.invite_date,
          candidate_name: payload.candidate_name,
          applied_position: payload.applied_position,
          source: payload.source,
          status: payload.status,
          linked_applicant_id: payload.linked_applicant_id,
          linked_stage1_id: payload.linked_stage1_id || null,
          notes: payload.notes,
          updated_at: nowIso
        };
        if (isDemoMode || !supabase) {
          if (payload.id) {
            invitedCandidates = invitedCandidates.map(item => (item.id === payload.id ? { ...item, ...recordPayload } : item));
            say(`Updated invite record for ${payload.candidate_name}.`);
          } else {
            invitedCandidates = [{
              id: `inv-demo-${Date.now()}`,
              ...recordPayload,
              created_at: nowIso
            }, ...invitedCandidates];
            const cleanDismissed = dismissedInvitedKeys.filter(k =>
              k !== (payload.linked_applicant_id ? `app:${payload.linked_applicant_id}` : '') &&
              k !== (payload.linked_stage1_id ? `stage1:${payload.linked_stage1_id}` : '')
            );
            if (cleanDismissed.length !== dismissedInvitedKeys.length) {
              await persistDismissedInvitedKeys(cleanDismissed);
            }
            say(`Added ${payload.candidate_name} to Invited Candidates.`);
          }
          bumpDataRevision();
          renderInvitedView();
          return;
        }
        if (invitedTableMissing) {
          throw new Error('Run database/migrations/20261121_hrga_workspace_v3.sql in Supabase SQL Editor first.');
        }
        if (payload.id) {
          const { error } = await supabase.from('invited_candidates').update(recordPayload).eq('id', payload.id);
          if (error) throw error;
          say(`Updated invite record for ${payload.candidate_name}.`);
        } else {
          const { error } = await supabase.from('invited_candidates').insert({
            ...recordPayload,
            created_by: currentUserId
          });
          if (error) throw error;
          const cleanDismissed = dismissedInvitedKeys.filter(k =>
            k !== (payload.linked_applicant_id ? `app:${payload.linked_applicant_id}` : '') &&
            k !== (payload.linked_stage1_id ? `stage1:${payload.linked_stage1_id}` : '')
          );
          if (cleanDismissed.length !== dismissedInvitedKeys.length) {
            await persistDismissedInvitedKeys(cleanDismissed);
          }
          say(`Added ${payload.candidate_name} to Invited Candidates.`);
        }
        await refreshWorkspaceSlices(['invited', 'dismissed']);
        renderInvitedView();
      }
    });
  };

  const bindInviteRowActions = () => {
    const tbody = $('#invited-rows');
    if (!tbody || tbody.dataset.invBound === '1') return;
    tbody.dataset.invBound = '1';
    tbody.addEventListener('click', async event => {
      const editBtn = event.target.closest('[data-inv-edit]');
      if (editBtn) {
        const target = inviteRowByKey.get(editBtn.dataset.invEdit);
        if (target) openInviteEditor(target);
        return;
      }
      const delBtn = event.target.closest('[data-inv-delete]');
      if (!delBtn) return;
      const rowKey = delBtn.dataset.invDelete;
      const target = inviteRowByKey.get(rowKey);
      if (!target) return;
      const confirmMsg = target.isManual
        ? `Delete invited record for ${target.candidateName}?`
        : `Remove ${target.candidateName} from Invited Candidates list? (The candidate profile in Candidate List / Lead Register will remain intact.)`;
      const { openConfirmDialog } = await loadAdminModalsModule();
      const ok = await openConfirmDialog({
        title: 'Delete Invited Candidate',
        message: confirmMsg,
        confirmLabel: 'Delete',
        danger: true
      });
      if (!ok) return;
      try {
        const extraDismissed = [];
        if (!target.isManual) extraDismissed.push(target.rowKey);
        if (target.linkedApplicantId) extraDismissed.push(`app:${target.linkedApplicantId}`);
        if (target.linkedStage1Id) extraDismissed.push(`stage1:${target.linkedStage1Id}`);

        if (isDemoMode || !supabase) {
          if (target.isManual && target.manualId) {
            invitedCandidates = invitedCandidates.filter(i => i.id !== target.manualId);
          }
          if (extraDismissed.length) {
            await persistDismissedInvitedKeys([...dismissedInvitedKeys, ...extraDismissed]);
          }
          bumpDataRevision();
          say(`Removed ${target.candidateName} from Invited Candidates.`);
          renderInvitedView();
          return;
        }
        if (target.isManual && target.manualId) {
          const { error } = await supabase.from('invited_candidates').delete().eq('id', target.manualId);
          if (error) throw error;
          invitedCandidates = invitedCandidates.filter(i => i.id !== target.manualId);
        }
        if (extraDismissed.length) {
          await persistDismissedInvitedKeys([...dismissedInvitedKeys, ...extraDismissed]);
        }
        bumpDataRevision();
        void syncWorkspaceSliceCache(['invited', 'meta']);
        say(`Removed ${target.candidateName} from Invited Candidates.`);
        renderInvitedView();
      } catch (err) {
        say(formatAppError(err, 'Failed to delete invited candidate.'));
      }
    });
  };

  const openScreeningEditor = async (existing = null) => {
    const [{ openCvScreeningModal }, positions] = await Promise.all([
      loadAdminModalsModule(),
      loadPositionList().catch(() => stage2PositionsCache)
    ]);
    openCvScreeningModal({
      existing,
      positions,
      onSave: async payload => {
        const matchedExisting = payload.id
          ? cvScreenings.find(s => s.id === payload.id)
          : cvScreenings.find(s =>
              String(s.position || '').trim().toLowerCase() === payload.position.toLowerCase() &&
              String(s.source || '').trim().toLowerCase() === payload.source.toLowerCase() &&
              resolveCvScreeningDate(s) === payload.screening_date
            );
        const recordPayload = {
          screening_date: payload.screening_date,
          position: payload.position,
          source: payload.source,
          screening_count: payload.screening_count,
          notes: payload.notes,
          updated_by: currentUserId,
          updated_at: `${payload.screening_date}T12:00:00.000Z`
        };
        if (isDemoMode || !supabase) {
          if (matchedExisting?.id) {
            cvScreenings = cvScreenings.map(s => (s.id === matchedExisting.id ? { ...s, ...recordPayload } : s));
          } else {
            cvScreenings = [...cvScreenings, { id: `scr-demo-${Date.now()}`, ...recordPayload }];
          }
          bumpDataRevision();
          say(`CV screening count saved for ${payload.position} (${payload.source}).`);
          renderInvitedView();
          return;
        }
        if (cvScreeningsTableMissing) {
          throw new Error('Run database/migrations/20261121_hrga_workspace_v3.sql & v4 in Supabase SQL Editor first.');
        }
        const stripMissingCols = (src, err) => {
          const msg = String(err?.message || '').toLowerCase();
          const out = { ...src };
          if (msg.includes('screening_date')) delete out.screening_date;
          if (msg.includes('position')) delete out.position;
          return out;
        };
        if (matchedExisting?.id) {
          let { error } = await supabase.from('cv_screenings').update(recordPayload).eq('id', matchedExisting.id);
          if (error && isMissingSchemaError(error)) {
            const compatPayload = stripMissingCols(recordPayload, error);
            ({ error } = await supabase.from('cv_screenings').update(compatPayload).eq('id', matchedExisting.id));
          }
          if (error) throw error;
        } else {
          let { error } = await supabase.from('cv_screenings').insert(recordPayload);
          if (error && isMissingSchemaError(error)) {
            const compatPayload = stripMissingCols(recordPayload, error);
            if (!('position' in compatPayload)) {
              ({ error } = await supabase.from('cv_screenings').upsert(compatPayload, { onConflict: 'source' }));
            } else {
              ({ error } = await supabase.from('cv_screenings').insert(compatPayload));
            }
          }
          if (error) {
            const msg = String(error.message || '').toLowerCase();
            if (msg.includes('cv_screenings_source_key')) {
              throw new Error('Run database/migrations/20261121_hrga_workspace_v4.sql in Supabase SQL Editor to store screenings by Position & Source.');
            }
            if (msg.includes('cv_screenings_position_source_unique')) {
              throw new Error('Run database/migrations/20261206_hrga_v13_cv_screening_date.sql in Supabase SQL Editor to store multiple screening dates for the same Position & Source.');
            }
            throw error;
          }
        }
        await refreshWorkspaceSlices(['screenings']);
        say(`CV screening count saved for ${payload.position} (${payload.source}).`);
        renderInvitedView();
      }
    });
  };

  const bindScreeningActions = () => {
    const tbody = $('#screening-rows');
    if (!tbody || tbody.dataset.scrBound === '1') return;
    tbody.dataset.scrBound = '1';
    tbody.addEventListener('click', async event => {
      const editBtn = event.target.closest('[data-scr-edit]');
      if (editBtn) {
        const item = screeningSummary.items.find(s => s.rowKey === editBtn.dataset.scrEdit);
        if (item) openScreeningEditor(item);
        return;
      }
      const delBtn = event.target.closest('[data-scr-delete]');
      if (!delBtn) return;
      const id = delBtn.dataset.scrDelete;
      const { openConfirmDialog } = await loadAdminModalsModule();
      const ok = await openConfirmDialog({
        title: 'Delete CV Screening Entry',
        message: 'Remove this CV screening entry?',
        confirmLabel: 'Delete',
        danger: true
      });
      if (!ok) return;
      try {
        if (isDemoMode || !supabase) {
          cvScreenings = cvScreenings.filter(s => s.id !== id);
          bumpDataRevision();
          say('CV screening entry removed.');
          renderInvitedView();
          return;
        }
        const { error } = await supabase.from('cv_screenings').delete().eq('id', id);
        if (error) throw error;
        cvScreenings = cvScreenings.filter(s => s.id !== id);
        bumpDataRevision();
        void syncWorkspaceSliceCache(['screenings', 'meta']);
        say('CV screening entry removed.');
        renderInvitedView();
      } catch (err) {
        say(formatAppError(err, 'Failed to delete CV screening entry.'));
      }
    });
  };

  $('#add-invited-candidate')?.addEventListener('click', () => openInviteEditor(null));

  let invQuery = '';
  let invPage = 1;
  let invPageSize = 'all';
  let scrQuery = '';
  let scrPage = 1;
  let scrPageSize = 'all';

  const renderInvitedCardHost = () => {
    const host = $('#invited-card-host');
    if (!host) return;
    $$('[data-invited-card]').forEach(btn => {
      const isAct = btn.dataset.invitedCard === invitedActiveCard;
      btn.classList.toggle('is-active', isAct);
      btn.setAttribute('aria-selected', String(isAct));
    });

    if (invitedActiveCard === 'screening') {
      const hasScrRange = Boolean(cvScreeningDateRange.startDate || cvScreeningDateRange.endDate);
      host.innerHTML = `<section class="panel table-panel cv-screening-panel">
        <div class="panel-head">
          <div><h3>CV Screening</h3><small class="subtle">Total: <b id="screening-total">${screeningSummary.totalCount}</b></small></div>
          <div class="cv-screening-actions">
            <div class="date-range-filter" aria-label="Filter tanggal CV Screening">
              <input id="scr-date-from" type="date" value="${esc(cvScreeningDateRange.startDate)}" aria-label="Tanggal mulai CV Screening" title="Dari tanggal">
              <span class="date-range-sep">–</span>
              <input id="scr-date-to" type="date" value="${esc(cvScreeningDateRange.endDate)}" aria-label="Tanggal akhir CV Screening" title="Sampai tanggal">
              <button type="button" class="btn btn-secondary btn-xs${hasScrRange ? '' : ' hidden'}" id="scr-date-reset">All Periode</button>
            </div>
            <input id="table-search" class="scr-search-input" type="search" placeholder="Search position / source / notes…" value="${esc(scrQuery)}">
            <button type="button" class="btn btn-secondary btn-xs" id="add-cv-screening">+ Add Screening</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>DATE</th><th>POSITION</th><th>SOURCE</th><th>SCREENING COUNT</th><th>ACTIONS</th></tr></thead>
            <tbody id="screening-rows"></tbody>
          </table>
        </div>
        <div id="screening-pager"></div>
      </section>`;

      const syncTopMonthSelectFromRange = () => {
        const detected = detectMonthKeyFromDateRange(cvScreeningDateRange);
        invitedPeriodMonth = detected;
        const sel = $('#invited-month-filter');
        if (!sel) return;
        if (detected === 'custom' && !sel.querySelector('option[value="custom"]')) {
          const opt = document.createElement('option');
          opt.value = 'custom';
          opt.textContent = 'Rentang Kustom';
          sel.insertBefore(opt, sel.firstChild);
        } else if (detected !== 'custom') {
          sel.querySelector('option[value="custom"]')?.remove();
        }
        sel.value = detected;
      };

      const paintScreenings = () => {
        screeningSummary = aggregateCvScreeningBySource(cvScreenings, cvScreeningDateRange);
        const totalEl = $('#screening-total');
        if (totalEl) totalEl.textContent = String(screeningSummary.totalCount);
        const badgeEl = $('#screening-tab-badge');
        if (badgeEl) badgeEl.textContent = `${screeningSummary.totalCount} CV`;
        const q = scrQuery;
        const filtered = q
          ? screeningSummary.items.filter(s => `${s.screeningDate || ''} ${s.position || ''} ${s.source || ''} ${s.notes || ''}`.toLowerCase().includes(q))
          : screeningSummary.items;
        const paged = paginateRows(filtered, scrPage, scrPageSize);
        scrPage = paged.page;
        renderChunkedRows($('#screening-rows'), paged.items, screeningRowHtml, {
          initialCount: 25,
          chunkSize: 40,
          emptyHtml: emptyRow(5, emptyScreeningMsg())
        });
        renderPaginationFooter($('#screening-pager'), paged, (nextPage, nextSize) => {
          scrPage = nextPage;
          scrPageSize = nextSize;
          paintScreenings();
        });
        const resetEl = $('#scr-date-reset');
        if (resetEl) resetEl.classList.toggle('hidden', !cvScreeningDateRange.startDate && !cvScreeningDateRange.endDate);
        bindScreeningActions();
      };

      paintScreenings();
      $('#add-cv-screening')?.addEventListener('click', () => openScreeningEditor(null));
      $('#scr-date-from')?.addEventListener('change', e => {
        cvScreeningDateRange = { ...cvScreeningDateRange, startDate: e.target.value || '' };
        syncTopMonthSelectFromRange();
        scrPage = 1;
        paintScreenings();
      });
      $('#scr-date-to')?.addEventListener('change', e => {
        cvScreeningDateRange = { ...cvScreeningDateRange, endDate: e.target.value || '' };
        syncTopMonthSelectFromRange();
        scrPage = 1;
        paintScreenings();
      });
      $('#scr-date-reset')?.addEventListener('click', () => {
        invitedPeriodMonth = 'all';
        cvScreeningDateRange = { startDate: '', endDate: '' };
        if ($('#scr-date-from')) $('#scr-date-from').value = '';
        if ($('#scr-date-to')) $('#scr-date-to').value = '';
        syncTopMonthSelectFromRange();
        scrPage = 1;
        paintScreenings();
      });
      bindSearch('#table-search', query => {
        scrQuery = query;
        scrPage = 1;
        paintScreenings();
      });
      return;
    }

    host.innerHTML = `<section class="panel table-panel">
      ${tableToolbar('Search date / name / position / source / status…', 'Invited Candidates')}
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>DATE</th><th>NAME</th><th>APPLIED POSITION</th><th>SOURCE</th><th>STATUS</th><th>ACTIONS</th></tr></thead>
          <tbody id="invited-rows"></tbody>
        </table>
      </div>
      <div id="invited-pager"></div>
    </section>`;
    if ($('#table-search') && invQuery) $('#table-search').value = invQuery;

    const paintInvited = () => {
      const filtered = invQuery
        ? indexedInviteRows.filter(item => getInviteSearch(item).includes(invQuery)).map(item => item.row)
        : allRows;
      const paged = paginateRows(filtered, invPage, invPageSize);
      invPage = paged.page;
      renderChunkedRows($('#invited-rows'), paged.items, invitedCandidateRowHtml, {
        initialCount: 25,
        chunkSize: 40,
        emptyHtml: emptyRow(6, effectiveInviteMonth === 'all' ? 'No invited candidates recorded yet' : 'No invited candidates in this period')
      });
      renderPaginationFooter($('#invited-pager'), paged, (nextPage, nextSize) => {
        invPage = nextPage;
        invPageSize = nextSize;
        paintInvited();
      });
      bindInviteRowActions();
    };
    paintInvited();
    bindSearch('#table-search', query => {
      invQuery = query;
      invPage = 1;
      paintInvited();
    });
  };

  $$('[data-invited-card]').forEach(btn => {
    btn.addEventListener('click', () => {
      const nextCard = btn.dataset.invitedCard === 'screening' ? 'screening' : 'invited';
      if (invitedActiveCard === nextCard) return;
      invitedActiveCard = nextCard;
      renderInvitedCardHost();
    });
  });

  renderInvitedCardHost();
}

/* ============================================================================
 * INTERVIEW PIPELINE (5-Card Switcher: HR 1, HR 2, User 1, User 2, Final Interview)
 * ============================================================================ */
function buildUnifiedInterviewCandidates() {
  if (unifiedInterviewCandidatesMemo && unifiedInterviewCandidatesMemo.rev === dataRevision) {
    return unifiedInterviewCandidatesMemo.list;
  }
  const fromApplicants = [];
  for (let i = 0; i < applicants.length; i += 1) {
    const a = applicants[i];
    if (!a) continue;
    fromApplicants.push({
      key: `applicant:${a.id}`,
      source_type: 'applicant',
      applicant_id: a.id,
      stage1_id: null,
      candidate_name: a.full_name,
      candidate_nik: a.nik || '',
      candidate_whatsapp: a.application_data?.telepon || '',
      applied_position: a.position || a.application_data?.posisi || '',
      applicantRef: a
    });
  }
  const fromLead = [];
  for (let i = 0; i < stage1Leads.length; i += 1) {
    const s = stage1Leads[i];
    if (!s) continue;
    fromLead.push({
      key: `stage1:${s.id}`,
      source_type: 'stage1',
      applicant_id: null,
      stage1_id: s.id,
      candidate_name: s.full_name,
      candidate_nik: '',
      candidate_whatsapp: s.whatsapp || '',
      applied_position: s.position || '',
      applicantRef: null
    });
  }
  const list = [...fromApplicants, ...fromLead];
  unifiedInterviewCandidatesMemo = { rev: dataRevision, list };
  return list;
}

function getInterviewByIdMap() {
  if (interviewByIdMapMemo && interviewByIdMapMemo.rev === dataRevision) {
    return interviewByIdMapMemo.map;
  }
  const map = new Map();
  for (let i = 0; i < interviews.length; i += 1) {
    const row = interviews[i];
    if (row && row.id !== undefined && row.id !== null) {
      map.set(String(row.id), row);
    }
  }
  interviewByIdMapMemo = { rev: dataRevision, map };
  return map;
}

const interviewRowSearchCache = new WeakMap();

function getInterviewRowSearchText(r) {
  if (!r || typeof r !== 'object') return '';
  const cached = interviewRowSearchCache.get(r);
  if (cached && cached.rev === dataRevision) return cached.text;
  const text = `${r.candidate_name || ''} ${r.applied_position || ''} ${r.pic_name || ''} ${r.decision || ''} ${r.notes || ''} ${r.official_department || ''} ${r.assigned_nik || ''}`.toLowerCase();
  interviewRowSearchCache.set(r, { rev: dataRevision, text });
  return text;
}

function interviewStageRowHtml(row, isFinal) {
  const dec = normalizeInterviewDecision(row.decision);
  const tone = dec === 'Recommended' || dec === 'Accepted'
    ? 'green'
    : dec === 'Not Recommended' || dec === 'Rejected'
      ? 'gray'
      : 'gold';
  const dateRaw = row.interview_date || String(row.created_at || '').slice(0, 10);
  const dateLabel = formatDmyDash(dateRaw);
  let extra = esc(row.notes || '-');
  if (isFinal) {
    if (dec === 'Rejected') {
      extra = `${esc(row.rejection_reason_category)}${row.rejection_reason_detail ? ` · ${esc(row.rejection_reason_detail)}` : ''}`;
    } else if (dec === 'Accepted') {
      const period = row.contract_start_date && row.contract_end_date
        ? `${formatDmyDash(row.contract_start_date)} to ${formatDmyDash(row.contract_end_date)}`
        : '-';
      const deptPart = row.official_department ? ` · ${esc(row.official_department)}` : '';
      const contractPart = row.contract_number ? ` · Contract ${esc(row.contract_number)}` : '';
      extra = `${esc(row.official_position || row.applied_position)}${deptPart} · NIK ${esc(row.assigned_nik)}${contractPart} · ${period}`;
    }
  }
  const actionButtons = [
    `<button type="button" class="icon-btn" data-interview-edit="${esc(row.id)}">Edit</button>`
  ];
  if (isFinal && dec === 'Accepted') {
    actionButtons.push(`<button type="button" class="icon-btn pkwt-inline-btn" data-interview-pkwt="${esc(row.id)}">Print PKWT</button>`);
  }
  actionButtons.push(`<button type="button" class="icon-btn danger" data-interview-delete="${esc(row.id)}">Delete</button>`);
  const actionHtml = `<div class="row-actions">${actionButtons.join('')}</div>`;
  return `<tr>
    <td><b>${esc(row.candidate_name)}</b></td>
    <td>${esc(row.applied_position || '-')}</td>
    <td style="white-space:nowrap" data-sort-value="${esc(dateRaw)}"><span class="interview-date-meta">${esc(dateLabel)}</span></td>
    <td>${esc(row.pic_name || '-')}</td>
    <td><span class="status-pill ${tone}">${esc(dec)}</span></td>
    <td style="max-width:260px;white-space:normal">${extra}</td>
    <td>${actionHtml}</td>
  </tr>`;
}

function renderInterviewView() {
  void loadAdminModalsModule().catch(() => {});
  const banner = interviewsTableMissing
    ? `<div class="upload-preview-box" style="margin-bottom:14px;border-color:#fca5a5;background:#fef2f2;color:#991b1b">Table <code>candidate_interviews</code> is not available in Supabase yet. Run <code>database/migrations/20261121_hrga_workspace_v3.sql</code> in Supabase SQL Editor.</div>`
    : '';
  const interviewDateOf = row => row.interview_date || row.created_at || row.updated_at;
  const availableMonths = collectAvailableMonthKeys(interviews.map(interviewDateOf));
  const periodInterviews = filterRecordsByMonthPeriod(interviews, interviewPeriodMonth, interviewDateOf);
  const stageRowsMap = new Map(INTERVIEW_STAGES.map(stage => [stage, []]));
  for (const row of periodInterviews) {
    const bucket = stageRowsMap.get(row.interview_stage);
    if (bucket) bucket.push(row);
  }
  for (const bucket of stageRowsMap.values()) {
    bucket.sort((a, b) => {
      const tA = parseSortableDateMs(a.updated_at || a.interview_date || a.created_at) || 0;
      const tB = parseSortableDateMs(b.updated_at || b.interview_date || b.created_at) || 0;
      return tB - tA;
    });
  }
  if (!INTERVIEW_STAGES.includes(interviewActiveStage)) {
    interviewActiveStage = INTERVIEW_STAGES[0];
  }

  const stageCardsHtml = INTERVIEW_STAGES.map(stage => {
    const isAct = interviewActiveStage === stage;
    const count = stageRowsMap.get(stage)?.length || 0;
    const iconSvg = stage === 'Final Interview'
      ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>'
      : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
    return `<button type="button" class="stage1-switch-card interview-stage-switch-card ${stage === 'Final Interview' ? 'is-final-stage' : ''} ${isAct ? 'is-active' : ''}" data-interview-stage-card="${esc(stage)}" role="tab" aria-selected="${isAct}">
      <span class="stage1-switch-icon" aria-hidden="true">${iconSvg}</span>
      <span class="stage1-switch-copy">
        <span class="stage1-switch-head">
          <strong>${esc(INTERVIEW_STAGE_LABELS[stage])}</strong>
          <span class="stage1-switch-badge">${count}</span>
        </span>
      </span>
    </button>`;
  }).join('');

  content.innerHTML = header('Interview Pipeline', '',
    buildMonthPeriodSelectHtml('interview-month-filter', interviewPeriodMonth, availableMonths, 'Periode Interview Pipeline') +
    '<button class="btn btn-secondary" id="refresh-interview">Refresh ↻</button>'
  ) +
    banner +
    `<section class="stage1-card-switch interview-card-switch" role="tablist" aria-label="Interview Stages">${stageCardsHtml}</section>` +
    `<div id="interview-card-host"></div>`;

  $('#refresh-interview')?.addEventListener('click', () => loadView('interview', true));
  $('#interview-month-filter')?.addEventListener('change', e => {
    interviewPeriodMonth = e.target.value || 'all';
    renderInterviewView();
  });

  const openForStage = async (stage, existing = null) => {
    try {
      const { openInterviewModal } = await loadAdminModalsModule();
      const candidates = buildUnifiedInterviewCandidates();
      openInterviewModal({
        stage,
        existing,
        candidates,
        employees,
        interviews,
        currUmkAmount: getActiveUmkThreshold(),
        onPrintPkwt: (draftRow, cand) => {
          openPkwtForRecord(buildContractRecordFromInterview(draftRow, cand));
        },
      onSave: async (payloadOrEntries, selectedCand) => {
        const entries = (Array.isArray(payloadOrEntries) ? payloadOrEntries : [payloadOrEntries]).filter(Boolean);
        if (!entries.length) return;
        const nowIso = new Date().toISOString();
        const buildFinalEmpPayload = payload => {
          const app = selectedCand?.applicantRef || applicants.find(a => a.id === payload.applicant_id);
          const appData = app?.application_data || {};
          const genderRaw = appData.gender || '';
          const genderNormalized = genderRaw === 'L' ? 'Laki-laki' : genderRaw === 'P' ? 'Perempuan' : genderRaw;
          const baseNotes = payload.notes || `Passed Final Interview (${payload.pic_name})`;
          return normalizeEmployeeRecordUppercase({
            applicant_id: payload.applicant_id || null,
            employee_no: payload.assigned_nik,
            full_name: payload.candidate_name,
            department: payload.official_department || '',
            position: payload.official_position || payload.applied_position,
            employment_status: 'KONTRAK',
            join_date: payload.work_start_date,
            contract_start_date: payload.contract_start_date,
            contract_end_date: payload.contract_end_date,
            address: appData.alamat_asal || appData.domisili || '',
            ktp_nik: payload.candidate_nik || app?.nik || appData.nik || '',
            birth_place: appData.tempat_lahir || '',
            birth_date: appData.tanggal_lahir || null,
            phone: payload.candidate_whatsapp || appData.telepon || '',
            education: appData.pendidikan_terakhir || '',
            gender: genderNormalized,
            religion: appData.agama || '',
            salary: payload.salary,
            salary_tier: normalizeSalaryTier(payload.salary_tier, payload.salary, getActiveUmkThreshold()),
            notes: baseNotes,
            updated_at: nowIso
          });
        };

        const finalEntries = entries.filter(item => (item.interview_stage || stage) === 'Final Interview');
        const hasFinalEntry = finalEntries.length > 0;
        const savedStageLabels = [];

        if (isDemoMode) {
          for (let i = 0; i < entries.length; i += 1) {
            const payload = entries[i];
            const rowStage = payload.interview_stage || stage;
            const dec = normalizeInterviewDecision(payload.decision);
            const demoRow = {
              id: payload.id || `intv-demo-${Date.now()}-${i}`,
              ...payload,
              interview_stage: rowStage,
              decision: dec,
              updated_at: nowIso
            };
            const idx = interviews.findIndex(item => item.id === demoRow.id);
            if (idx >= 0) interviews[idx] = demoRow;
            else interviews.unshift(demoRow);
            savedStageLabels.push(INTERVIEW_STAGE_LABELS[rowStage] || rowStage);

            if (rowStage === 'Final Interview' && dec === 'Accepted') {
              const empFields = buildFinalEmpPayload(payload);
              const nikKey = String(empFields.employee_no || '').trim().toUpperCase();
              const existingEmpIdx = employees.findIndex(e =>
                (payload.applicant_id && e.applicant_id === payload.applicant_id) ||
                (nikKey && String(e.employee_no || '').trim().toUpperCase() === nikKey)
              );
              if (existingEmpIdx >= 0) {
                employees[existingEmpIdx] = { ...employees[existingEmpIdx], ...empFields };
              } else {
                employees.unshift({ id: `emp-demo-${Date.now()}-${i}`, ...empFields });
              }
              if (payload.applicant_id) {
                const appIdx = applicants.findIndex(a => a.id === payload.applicant_id);
                if (appIdx >= 0) applicants[appIdx] = { ...applicants[appIdx], stage: 'hired' };
              }
            } else if (rowStage === 'Final Interview' && payload.applicant_id) {
              const nextAppStage = dec === 'Rejected'
                ? 'rejected'
                : dec === 'Sent to OS'
                  ? 'os_sent'
                  : 'stage4_pending';
              const appIdx = applicants.findIndex(a => a.id === payload.applicant_id);
              if (appIdx >= 0) applicants[appIdx] = { ...applicants[appIdx], stage: nextAppStage };
            }
          }
          bumpDataRevision();
          const acceptedFinal = finalEntries.find(item => normalizeInterviewDecision(item.decision) === 'Accepted');
          if (acceptedFinal) {
            say(`${acceptedFinal.candidate_name} accepted & added to Employee Directory.`);
          } else {
            say(entries.length > 1
              ? `Saved ${entries.length} interview records (${savedStageLabels.join(', ')}).`
              : `Saved ${savedStageLabels[0]} record.`);
          }
          renderInterviewView();
          return;
        }

        if (interviewsTableMissing) {
          throw new Error('Please run database/migrations/20261121_hrga_workspace_v3.sql in Supabase SQL Editor first.');
        }

        let toastMessage = '';
        const orderedEntries = [
          ...entries.filter(item => (item.interview_stage || stage) !== 'Final Interview'),
          ...finalEntries
        ];

        for (const payload of orderedEntries) {
          const rowStage = payload.interview_stage || stage;
          const dec = normalizeInterviewDecision(payload.decision);
          const recordPayload = {
            source_type: payload.source_type,
            applicant_id: payload.applicant_id,
            stage1_id: payload.stage1_id,
            candidate_name: payload.candidate_name,
            candidate_nik: payload.candidate_nik,
            candidate_whatsapp: payload.candidate_whatsapp,
            applied_position: payload.applied_position,
            interview_stage: rowStage,
            ...(interviewDateColMissing ? {} : { interview_date: payload.interview_date }),
            pic_employee_id: payload.pic_employee_id || null,
            pic_nik: payload.pic_nik,
            pic_name: payload.pic_name,
            notes: payload.notes,
            decision: dec,
            rejection_reason_category: payload.rejection_reason_category,
            rejection_reason_detail: payload.rejection_reason_detail,
            work_start_date: payload.work_start_date,
            salary: payload.salary,
            ...(interviewSalaryTierColMissing ? {} : { salary_tier: payload.salary_tier || 'umk_or_above' }),
            contract_duration_months: payload.contract_duration_months,
            contract_start_date: payload.contract_start_date,
            contract_end_date: payload.contract_end_date,
            official_position: payload.official_position,
            ...(interviewOfficialDeptColMissing ? {} : { official_department: payload.official_department || '' }),
            assigned_nik: payload.assigned_nik,
            ...(interviewContractNoColMissing ? {} : { contract_number: payload.contract_number || '' }),
            updated_at: nowIso
          };

          const persistRecord = async body => {
            if (payload.id) {
              return supabase.from('candidate_interviews').update(body).eq('id', payload.id);
            }
            return supabase.from('candidate_interviews').insert({ ...body, created_by: currentUserId });
          };

          let { error } = await persistRecord(recordPayload);
          if (error && isMissingSchemaError(error)) {
            const msg = String(error.message || '').toLowerCase();
            if (msg.includes('interview_date')) interviewDateColMissing = true;
            if (msg.includes('contract_number')) interviewContractNoColMissing = true;
            if (msg.includes('official_department')) interviewOfficialDeptColMissing = true;
            if (msg.includes('salary_tier')) interviewSalaryTierColMissing = true;
            const fallbackBody = { ...recordPayload };
            if (interviewDateColMissing) delete fallbackBody.interview_date;
            if (interviewContractNoColMissing) delete fallbackBody.contract_number;
            if (interviewOfficialDeptColMissing) delete fallbackBody.official_department;
            if (interviewSalaryTierColMissing) delete fallbackBody.salary_tier;
            ({ error } = await persistRecord(fallbackBody));
          }
          if (error) throw error;
          savedStageLabels.push(INTERVIEW_STAGE_LABELS[rowStage] || rowStage);

          if (rowStage === 'Final Interview') {
            if (dec === 'Accepted') {
              const empPayload = buildFinalEmpPayload(payload);
              if (employeesSalaryTierMissing) delete empPayload.salary_tier;
              let { error: empErr } = await supabase.from('employees')
                .upsert(empPayload, { onConflict: 'employee_no' });
              if (empErr && isMissingSchemaError(empErr) && String(empErr.message || '').toLowerCase().includes('salary_tier')) {
                employeesSalaryTierMissing = true;
                delete empPayload.salary_tier;
                ({ error: empErr } = await supabase.from('employees').upsert(empPayload, { onConflict: 'employee_no' }));
              }
              if (empErr) throw empErr;
              if (payload.applicant_id) {
                await supabase.from('applicants')
                  .update({ stage: 'hired', updated_at: nowIso })
                  .eq('id', payload.applicant_id);
              }
              toastMessage = `${payload.candidate_name} accepted & added to Employee Directory.`;
            } else if (dec === 'Rejected' && payload.applicant_id) {
              await supabase.from('applicants')
                .update({ stage: 'rejected', updated_at: nowIso })
                .eq('id', payload.applicant_id);
              toastMessage = `Final Interview decision (${payload.candidate_name}: Rejected) saved.`;
            } else if (dec === 'Holded' && payload.applicant_id) {
              await supabase.from('applicants')
                .update({ stage: 'stage4_pending', updated_at: nowIso })
                .eq('id', payload.applicant_id);
              toastMessage = `Final Interview decision (${payload.candidate_name}: Holded) saved.`;
            } else if (dec === 'Sent to OS' && payload.applicant_id) {
              const { error: osErr } = await supabase.from('applicants')
                .update({ stage: 'os_sent', updated_at: nowIso })
                .eq('id', payload.applicant_id);
              if (osErr) {
                await supabase.from('applicants')
                  .update({ stage: 'stage4_pending', updated_at: nowIso })
                  .eq('id', payload.applicant_id);
              }
              toastMessage = `${payload.candidate_name} marked as Sent to OS.`;
            } else {
              toastMessage = 'Final Interview result saved.';
            }
          } else if (payload.applicant_id && !hasFinalEntry) {
            const app = applicants.find(a => a.id === payload.applicant_id);
            if (app && ['application_submitted', 'disc_completed'].includes(app.stage)) {
              await supabase.from('applicants')
                .update({ stage: 'stage4_pending', updated_at: nowIso })
                .eq('id', payload.applicant_id);
            }
          }
        }

        say(toastMessage || (entries.length > 1
          ? `Saved ${entries.length} interview records (${savedStageLabels.join(', ')}).`
          : `Saved ${savedStageLabels[0]} record.`));

        await refreshWorkspaceSlices(
          hasFinalEntry
            ? ['interviews', 'employees', 'applicants']
            : ['interviews', 'applicants']
        );
        renderInterviewView();
      }
    });
    } catch (err) {
      console.error('Failed to open interview modal:', err);
      say(formatAppError(err, 'Gagal membuka form interview.'), true);
    }
  };

  let interviewPage = 1;
  let interviewPageSize = 'all';

  const renderActiveInterviewStageHost = () => {
    const host = $('#interview-card-host');
    if (!host) return;
    $$('[data-interview-stage-card]').forEach(btn => {
      const isAct = btn.dataset.interviewStageCard === interviewActiveStage;
      btn.classList.toggle('is-active', isAct);
      btn.setAttribute('aria-selected', String(isAct));
    });
    const stage = interviewActiveStage;
    const isFinal = stage === 'Final Interview';
    const stageRows = stageRowsMap.get(stage) || [];
    const byId = getInterviewByIdMap();

    const addBtnHtml = `<button type="button" class="btn btn-primary btn-xs" data-interview-add="${esc(stage)}">+ Add Candidate</button>`;
    host.innerHTML = `<section class="panel table-panel ${isFinal ? 'is-final' : ''}">
      ${tableToolbar('Search candidate / position / PIC / decision / notes…', INTERVIEW_STAGE_LABELS[stage], addBtnHtml)}
      <div class="table-wrap recruitment-data-scroll">
        <table class="data-table">
          <thead><tr><th>CANDIDATE</th><th>POSITION</th><th>DATE</th><th>PIC</th><th>DECISION</th><th>NOTES</th><th>ACTION</th></tr></thead>
          <tbody id="interview-rows"></tbody>
        </table>
      </div>
      <div id="interview-pager"></div>
    </section>`;
    if ($('#table-search') && interviewSearchQuery) $('#table-search').value = interviewSearchQuery;

    host.querySelector('[data-interview-add]')?.addEventListener('click', ev => {
      const btn = ev.currentTarget;
      void openForStage(btn.dataset.interviewAdd || stage, null);
    });
    $('#interview-rows')?.addEventListener('click', async event => {
      const editBtn = event.target.closest('[data-interview-edit]');
      if (editBtn) {
        const existing = byId.get(String(editBtn.dataset.interviewEdit || ''));
        if (existing) {
          void openForStage(existing.interview_stage || stage, existing);
        } else {
          say('Data interview tidak ditemukan untuk diedit.', true);
        }
        return;
      }
      const pkwtBtn = event.target.closest('[data-interview-pkwt]');
      if (pkwtBtn) {
        const existing = byId.get(String(pkwtBtn.dataset.interviewPkwt || ''));
        if (existing) openPkwtForRecord(buildContractRecordFromInterview(existing));
        return;
      }
      const delBtn = event.target.closest('[data-interview-delete]');
      if (delBtn) {
        const targetRow = byId.get(String(delBtn.dataset.interviewDelete || ''));
        if (!targetRow) return;
        try {
          const { openConfirmDialog } = await loadAdminModalsModule();
          const stageLabel = INTERVIEW_STAGE_LABELS[targetRow.interview_stage] || targetRow.interview_stage || 'Interview';
          const confirmed = await openConfirmDialog({
            title: `Hapus ${stageLabel}`,
            message: `Hapus data ${targetRow.candidate_name || 'kandidat'} (${targetRow.applied_position || 'Unspecified'}) dari ${stageLabel}? Kandidat akan kembali tersedia di dropdown tahap ini.`,
            confirmLabel: 'Hapus',
            danger: true
          });
          if (!confirmed) return;
          if (isDemoMode || !supabase) {
            interviews = interviews.filter(item => String(item.id) !== String(targetRow.id));
            bumpDataRevision();
          } else {
            const { error } = await supabase.from('candidate_interviews').delete().eq('id', targetRow.id);
            if (error) throw error;
            await refreshWorkspaceSlices(['interviews', 'applicants']);
          }
          renderInterviewView();
          say(`${targetRow.candidate_name || 'Candidate'} removed from ${stageLabel}.`);
        } catch (err) {
          say(formatAppError(err, 'Failed to delete interview record.'), true);
        }
      }
    });

    const paintStage = () => {
      const q = interviewSearchQuery;
      const filtered = q
        ? stageRows.filter(row => getInterviewRowSearchText(row).includes(q))
        : stageRows;
      const paged = paginateRows(filtered, interviewPage, interviewPageSize);
      interviewPage = paged.page;
      renderChunkedRows($('#interview-rows'), paged.items, row => interviewStageRowHtml(row, isFinal), {
        initialCount: 25,
        chunkSize: 35,
        emptyHtml: emptyRow(7, interviewPeriodMonth === 'all' ? 'No candidates recorded' : 'No candidates recorded in this month')
      });
      renderPaginationFooter($('#interview-pager'), paged, (nextPage, nextSize) => {
        interviewPage = nextPage;
        interviewPageSize = nextSize;
        paintStage();
      });
    };

    paintStage();
    bindSearch('#table-search', query => {
      interviewSearchQuery = query;
      interviewPage = 1;
      paintStage();
    });
  };

  $$('[data-interview-stage-card]').forEach(btn => {
    btn.addEventListener('click', () => {
      const nextStage = btn.dataset.interviewStageCard;
      if (!nextStage || !INTERVIEW_STAGES.includes(nextStage) || interviewActiveStage === nextStage) return;
      interviewActiveStage = nextStage;
      interviewPage = 1;
      renderActiveInterviewStageHost();
    });
  });

  renderActiveInterviewStageHost();
}

/* ============================================================================
 * TRACKING & REPORT — 13 Structured English Columns + 2-Page A4 Landscape Print
 * ============================================================================ */
function trackingStageCellHtml(cell) {
  if (!cell) return '<span class="status-pill gray">-</span>';
  const dec = normalizeInterviewDecision(cell.decision);
  const tone = ['Recommended', 'Accepted'].includes(dec)
    ? 'green'
    : ['Not Recommended', 'Rejected'].includes(dec)
      ? 'gray'
      : 'gold';
  const dateText = cell.date ? formatDmyDash(cell.date) : '';
  const noteText = String(cell.notes || '').trim();
  return `<div class="tracking-stage-cell">
    <span class="status-pill ${tone}" title="${esc(cell.picName || '')}">${esc(dec)}</span>
    ${dateText ? `<small class="tracking-date-sub">${esc(dateText)}</small>` : ''}
    ${noteText ? `<small class="stage-note" title="${esc(noteText)}">${esc(noteText)}</small>` : ''}
  </div>`;
}

function getTrackingRowSearch(r) {
  if (r._search !== undefined) return r._search;
  r._search = `${r.name} ${r.position} ${r.inviteSource} ${r.inviteStatus} ${r.hrTestLabel || ''} ${r.hrPretestLabel || ''} ${r.decision} ${r.rejectionReason}`.toLowerCase();
  return r._search;
}

function trackingRowHtml(r) {
  const hrTestLabel = r.hrTestLabel || (r.hrTestDone ? 'DISC Completed' : '');
  const hrTestTone = r.hrTestTone || (r.hrTestDone ? 'green' : 'gray');
  return `<tr data-tracking-id="${esc(r.id)}">
    <td><b>${esc(r.name)}</b></td>
    <td>${esc(r.position || '-')}</td>
    <td>${esc(r.inviteSource || '-')}</td>
    <td data-sort-value="${esc(r.inviteDate || '')}"><div class="tracking-stage-cell">
      <span class="status-pill ${r.inviteStatus === 'Responded' ? 'green' : r.inviteStatus === 'Lead Register' ? 'blue' : 'gray'}">${esc(r.inviteStatus)}</span>
      ${r.inviteDate ? `<small class="tracking-date-sub">${esc(formatDmyDash(r.inviteDate))}</small>` : ''}
    </div></td>
    <td data-sort-value="${esc(r.formSubmittedDate || '')}">${r.formSubmittedDate
      ? `<div class="tracking-stage-cell"><span class="status-pill green">Submitted</span><small class="tracking-date-sub">${esc(formatDmyDash(r.formSubmittedDate))}</small></div>`
      : '<span class="status-pill gray">-</span>'}</td>
    <td data-sort-value="${esc(r.hrTestDate || '')}">${hrTestLabel
      ? `<div class="tracking-stage-cell"><span class="status-pill ${esc(hrTestTone)}">${esc(hrTestLabel)}</span>${r.hrTestDate ? `<small class="tracking-date-sub">${esc(formatDmyDash(r.hrTestDate))}</small>` : ''}</div>`
      : '<span class="status-pill gray">-</span>'}</td>
    <td data-sort-value="${esc(r.hr1?.date || '')}">${trackingStageCellHtml(r.hr1)}</td>
    <td data-sort-value="${esc(r.hr2?.date || '')}">${trackingStageCellHtml(r.hr2)}</td>
    <td data-sort-value="${esc(r.user1?.date || '')}">${trackingStageCellHtml(r.user1)}</td>
    <td data-sort-value="${esc(r.user2?.date || '')}">${trackingStageCellHtml(r.user2)}</td>
    <td data-sort-value="${esc(r.finalInt?.date || '')}">${trackingStageCellHtml(r.finalInt)}</td>
    <td>
      <span class="status-pill ${r.decisionTone}">${esc(r.decision)}</span>
      ${r.rejectionReason ? `<small class="tracking-reason-sub">${esc(r.rejectionReason)}</small>` : ''}
    </td>
    <td style="white-space:nowrap" data-sort-value="${esc(r.decisionDate || '')}">${r.decisionDate ? `<span class="interview-date-meta">${esc(formatDmyDash(r.decisionDate))}</span>` : '-'}</td>
    <td style="white-space:nowrap" data-sort-value="${esc(r.joinDate || '')}">${r.joinDate ? `<span class="interview-date-meta">${esc(formatDmyDash(r.joinDate))}</span>` : '-'}</td>
  </tr>`;
}

function renderTrackingView() {
  const allRows = getMemoizedTrackingRows();
  const availableMonths = collectAvailableMonthKeys([
    ...allRows.flatMap(r => [r.inviteDate, r.formSubmittedDate, r.hrTestDate, r.hr1?.date, r.hr2?.date, r.user1?.date, r.user2?.date, r.finalInt?.date, r.decisionDate, r.joinDate]),
    trackingDateRange.startDate,
    trackingDateRange.endDate
  ]);
  trackingPeriodMonth = detectMonthKeyFromDateRange(trackingDateRange);

  let activeFilteredRows = filterTrackingRowsByDateRange(allRows, trackingDateRange);
  let trkQuery = '';
  let trkPage = 1;
  let trkPageSize = 'all';

  const hasTrkRange = Boolean(trackingDateRange.startDate || trackingDateRange.endDate);
  const trackingDateFilterHtml = `<div class="date-range-filter" aria-label="Rentang tanggal Tracking & Report">
    ${buildMonthPeriodSelectHtml('trk-month-filter', trackingPeriodMonth, availableMonths, 'Periode bulan Tracking & Report')}
    <input id="trk-date-from" type="date" value="${esc(trackingDateRange.startDate)}" aria-label="Tanggal mulai Tracking" title="Dari tanggal">
    <span class="date-range-sep">–</span>
    <input id="trk-date-to" type="date" value="${esc(trackingDateRange.endDate)}" aria-label="Tanggal akhir Tracking" title="Sampai tanggal">
    <button type="button" class="btn btn-secondary btn-xs${hasTrkRange ? '' : ' hidden'}" id="trk-date-reset">All Periode</button>
  </div>`;

  content.innerHTML = header('Tracking & Report', '',
    '<button class="btn btn-secondary" id="refresh-tracking">Refresh ↻</button>' +
    '<button type="button" class="btn btn-secondary" id="export-tracking">Export XLSX ↓</button>' +
    '<button type="button" class="btn btn-primary" id="print-tracking">Print Report ↗</button>'
  ) +
    `<section class="panel table-panel">${tableToolbar('Search name / position / source / status…', 'Tracking & Report', trackingDateFilterHtml)}
      <div class="table-wrap recruitment-data-scroll">
        <table class="data-table" id="tracking-table">
          <thead><tr>
            <th>NAME</th><th>POSITION</th><th>SOURCE</th><th>INVITE</th><th>FORM SUBMITTED</th><th>HR TEST</th>
            <th>HR INTERVIEW 1</th><th>HR INTERVIEW 2</th><th>USER INTERVIEW 1</th><th>USER INTERVIEW 2</th>
            <th>FINAL INTERVIEW</th><th>DECISION</th><th>DECISION DATE</th><th>JOIN DATE</th>
          </tr></thead>
          <tbody id="tracking-rows"></tbody>
        </table>
      </div><div id="tracking-pager"></div></section>`;

  const syncTrackingMonthSelect = () => {
    const detected = detectMonthKeyFromDateRange(trackingDateRange);
    trackingPeriodMonth = detected;
    const sel = $('#trk-month-filter');
    if (!sel) return;
    if (detected === 'custom' && !sel.querySelector('option[value="custom"]')) {
      const opt = document.createElement('option');
      opt.value = 'custom';
      opt.textContent = 'Rentang Kustom';
      sel.insertBefore(opt, sel.firstChild);
    } else if (detected !== 'custom') {
      sel.querySelector('option[value="custom"]')?.remove();
    }
    sel.value = detected;
  };

  const paintTracking = () => {
    const paged = paginateRows(activeFilteredRows, trkPage, trkPageSize);
    trkPage = paged.page;
    renderChunkedRows($('#tracking-rows'), paged.items, trackingRowHtml, {
      initialCount: 20,
      chunkSize: 30,
      emptyHtml: emptyRow(14, (trackingDateRange.startDate || trackingDateRange.endDate)
        ? 'No candidate tracking records in this period'
        : 'No candidate tracking records yet')
    });
    renderPaginationFooter($('#tracking-pager'), paged, (nextPage, nextSize) => {
      trkPage = nextPage;
      trkPageSize = nextSize;
      paintTracking();
    });
  };
  const applyTrackingFilters = () => {
    const dateFiltered = filterTrackingRowsByDateRange(allRows, trackingDateRange);
    activeFilteredRows = trkQuery ? dateFiltered.filter(r => getTrackingRowSearch(r).includes(trkQuery)) : dateFiltered;
    const resetEl = $('#trk-date-reset');
    if (resetEl) resetEl.classList.toggle('hidden', !trackingDateRange.startDate && !trackingDateRange.endDate);
    trkPage = 1;
    paintTracking();
  };
  applyTrackingFilters();

  const getTrackingOutputContext = () => {
    const tbl = $('#tracking-table');
    const activeFilterHeaders = tbl
      ? [...tbl.querySelectorAll('thead th.th-has-filter')].map(th => String(th.dataset.colTitle || th.textContent || '').trim()).filter(Boolean)
      : [];
    const hasColFilter = activeFilterHeaders.length > 0;
    let outputRows = activeFilteredRows;
    if (hasColFilter && tbl?.tBodies?.[0]) {
      const visibleIds = new Set(
        [...tbl.tBodies[0].querySelectorAll('tr[data-tracking-id]:not(.th-filter-hidden-row)')]
          .map(tr => tr.dataset.trackingId)
          .filter(Boolean)
      );
      outputRows = activeFilteredRows.filter(r => visibleIds.has(r.id));
    }
    const filterParts = [];
    const rawSearch = $('#table-search')?.value?.trim() || trkQuery;
    if (rawSearch) filterParts.push(rawSearch);
    if (activeFilterHeaders.length) filterParts.push(`Kolom: ${activeFilterHeaders.join(', ')}`);
    return {
      outputRows,
      isSubFiltered: Boolean(rawSearch || hasColFilter),
      filterLabel: filterParts.join(' · ')
    };
  };

  $('#refresh-tracking')?.addEventListener('click', () => loadView('tracking', true));
  $('#export-tracking')?.addEventListener('click', async () => {
    const button = $('#export-tracking');
    if (button) {
      button.disabled = true;
      button.textContent = 'Preparing XLSX…';
    }
    try {
      const XLSX = await loadXlsxLib();
      const positions = await loadPositionList().catch(() => stage2PositionsCache);
      const { outputRows, isSubFiltered } = getTrackingOutputContext();
      const activeVacancies = Array.isArray(recruitVacancies) && recruitVacancies.length
        ? recruitVacancies
        : DEFAULT_VACANCIES;
      const summary = isSubFiltered
        ? buildConclusionSummaryFromTrackingRows({
            rows: outputRows,
            cvScreenings,
            startDate: trackingDateRange.startDate,
            endDate: trackingDateRange.endDate
          })
        : buildRecruitmentConclusionSummary({
            positions,
            cvScreenings,
            invitedCandidates,
            stage1Leads,
            applicants,
            interviews,
            employees,
            indexes: getWorkspaceIndexes(),
            vacancies: activeVacancies,
            scoringConfig: recruitScoringConfig,
            startDate: trackingDateRange.startDate,
            endDate: trackingDateRange.endDate
          });
      const trackingRowsData = buildTrackingExportRows(outputRows);
      const summaryRowsData = buildConclusionExportRows(summary);
      const workbook = XLSX.utils.book_new();
      const trackingSheet = XLSX.utils.json_to_sheet(
        trackingRowsData.length ? trackingRowsData : [{ No: '', 'Candidate Name': 'No records matching filter' }]
      );
      const summarySheet = XLSX.utils.json_to_sheet(
        summaryRowsData.length ? summaryRowsData : [{ No: '', Position: 'No summary rows' }]
      );
      trackingSheet['!cols'] = [
        { wch: 6 }, { wch: 24 }, { wch: 20 }, { wch: 15 }, { wch: 14 }, { wch: 14 },
        { wch: 15 }, { wch: 24 }, { wch: 22 }, { wch: 22 }, { wch: 22 }, { wch: 22 },
        { wch: 22 }, { wch: 16 }, { wch: 24 }, { wch: 14 }, { wch: 14 }
      ];
      summarySheet['!cols'] = [
        { wch: 8 }, { wch: 24 }, { wch: 14 }, { wch: 10 }, { wch: 10 },
        { wch: 14 }, { wch: 15 }, { wch: 15 }, { wch: 12 }
      ];
      XLSX.utils.book_append_sheet(workbook, trackingSheet, 'Tracking');
      XLSX.utils.book_append_sheet(workbook, summarySheet, 'Summary');
      XLSX.writeFile(workbook, `Tracking_Report_${new Date().toISOString().slice(0, 10)}.xlsx`);
      say(`Exported ${trackingRowsData.length} tracking row(s) to XLSX.`);
    } catch (err) {
      say(formatAppError(err, 'Failed to export Tracking & Report XLSX.'));
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = 'Export XLSX ↓';
      }
    }
  });
  $('#print-tracking')?.addEventListener('click', async () => {
    try {
      const positions = await loadPositionList().catch(() => stage2PositionsCache);
      const { outputRows, isSubFiltered, filterLabel } = getTrackingOutputContext();
      const activeVacancies = Array.isArray(recruitVacancies) && recruitVacancies.length
        ? recruitVacancies
        : DEFAULT_VACANCIES;
      const summary = isSubFiltered
        ? buildConclusionSummaryFromTrackingRows({
            rows: outputRows,
            cvScreenings,
            startDate: trackingDateRange.startDate,
            endDate: trackingDateRange.endDate
          })
        : buildRecruitmentConclusionSummary({
            positions,
            cvScreenings,
            invitedCandidates,
            stage1Leads,
            applicants,
            interviews,
            employees,
            indexes: getWorkspaceIndexes(),
            vacancies: activeVacancies,
            scoringConfig: recruitScoringConfig,
            startDate: trackingDateRange.startDate,
            endDate: trackingDateRange.endDate
          });
      const { printTrackingReport } = await loadPrintModule();
      printTrackingReport({
        summary,
        rows: outputRows,
        filterQuery: filterLabel,
        dateRangeLabel: formatDateRangeLabel(trackingDateRange)
      });
    } catch (err) {
      say(formatAppError(err, 'Unable to prepare Tracking & Report print view.'));
    }
  });
  $('#trk-month-filter')?.addEventListener('change', e => {
    const val = e.target.value || 'all';
    trackingPeriodMonth = val;
    trackingDateRange = getMonthDateBounds(val);
    if ($('#trk-date-from')) $('#trk-date-from').value = trackingDateRange.startDate;
    if ($('#trk-date-to')) $('#trk-date-to').value = trackingDateRange.endDate;
    syncTrackingMonthSelect();
    applyTrackingFilters();
  });
  $('#trk-date-from')?.addEventListener('change', e => {
    trackingDateRange = { ...trackingDateRange, startDate: e.target.value || '' };
    syncTrackingMonthSelect();
    applyTrackingFilters();
  });
  $('#trk-date-to')?.addEventListener('change', e => {
    trackingDateRange = { ...trackingDateRange, endDate: e.target.value || '' };
    syncTrackingMonthSelect();
    applyTrackingFilters();
  });
  $('#trk-date-reset')?.addEventListener('click', () => {
    trackingPeriodMonth = 'all';
    trackingDateRange = { startDate: '', endDate: '' };
    if ($('#trk-date-from')) $('#trk-date-from').value = '';
    if ($('#trk-date-to')) $('#trk-date-to').value = '';
    syncTrackingMonthSelect();
    applyTrackingFilters();
  });
  bindSearch('#table-search', query => {
    trkQuery = query;
    applyTrackingFilters();
  });
}

/* ============================================================================
 * EMPLOYEE DIRECTORY — 18 Columns (Home Base + Perusahaan) + Upload XLSX/CSV
 * ============================================================================ */
const empSortCollator = new Intl.Collator('id', { numeric: true, sensitivity: 'base' });
const EMP_DATE_COLS = new Set([3, 5, 6, 10]);

function employeeRowHtml(entry, idx = getWorkspaceIndexes()) {
  const employee = entry && entry.employee ? entry.employee : entry;
  const applicant = entry && entry.employee
    ? entry.applicant
    : (idx.applicantById.get(employee.applicant_id) || null);
  const formatted = (entry && entry.formatted) ? entry.formatted : formatEmployeeExportRow(employee, applicant);
  const statusUpper = String(formatted.Status || '').toUpperCase();
  const statusTone = statusUpper === 'TETAP' ? 'green' : statusUpper === 'KONTRAK' ? 'blue' : statusUpper === 'NONAKTIF' ? 'gray' : 'gold';
  const entityCode = normalizeCompanyEntity(formatted.Perusahaan);
  const addr = formatted.Alamat || '—';
  const addrHtml = addr !== '—' && (addr.length > 36 || addr.includes('\n'))
    ? `<div class="cell-clamp-2" title="${esc(addr)}">${esc(addr)}</div>`
    : esc(addr);
  return `<tr class="emp-row-clickable" data-employee-id="${esc(employee.id)}">
    <td><b>${esc(formatted.Nama || '—')}</b></td>
    <td style="font-family:var(--font-mono)">${esc(formatted.Nik || '—')}</td>
    <td>${esc(formatted.Departement || '—')}</td>
    <td style="white-space:nowrap" data-sort-value="${esc(employee.join_date || '')}">${esc(formatted['Tgl Masuk'])}</td>
    <td>${esc(formatted.Jabatan || '—')}</td>
    <td style="white-space:nowrap" data-sort-value="${esc(employee.contract_start_date || '')}">${esc(formatted['Mulai Kontrak'])}</td>
    <td style="white-space:nowrap" data-sort-value="${esc(employee.contract_end_date || '')}">${esc(formatted['Kontrak Berakhir'])}</td>
    <td style="max-width:240px;white-space:normal">${addrHtml}</td>
    <td style="font-family:var(--font-mono)">${esc(formatted.Nik2 || '—')}</td>
    <td>${esc(formatted['Tempat Lahir'] || '—')}</td>
    <td style="white-space:nowrap" data-sort-value="${esc(employee.birth_date || applicant?.application_data?.tanggal_lahir || '')}">${esc(formatted['Tanggal Lahir'])}</td>
    <td>${esc(formatted['No. Telp'] || '—')}</td>
    <td><span class="status-pill ${statusTone}">${esc(formatted.Status || '—')}</span></td>
    <td>${esc(formatted.Pendidikan || '—')}</td>
    <td>${esc(formatted['Jenis Kelamin'] || '—')}</td>
    <td>${esc(formatted.Agama || '—')}</td>
    <td>${esc(formatted['Home Base'] || 'PASURUAN')}</td>
    <td><span class="status-pill ${entityCode === 'REHOLZ' ? 'gold' : 'blue'}" title="${esc(formatCompanyEntityName(entityCode))}">${esc(entityCode)}</span></td>
    <td><div class="row-actions">
      <button type="button" class="icon-btn" data-edit-employee="${esc(employee.id)}">Edit</button>
      <button type="button" class="icon-btn danger" data-delete-employee="${esc(employee.id)}">Delete</button>
    </div></td>
  </tr>`;
}

function employeeRows(rows) {
  if (!rows.length) return emptyRow(19, 'No employee records found');
  const idx = getWorkspaceIndexes();
  return rows.map(entry => employeeRowHtml(entry, idx)).join('');
}

function getEmployeeSortKey(item, colIdx) {
  const { employee: e, applicant: a, formatted: f } = item;
  switch (colIdx) {
    case 0: return f.Nama || '';
    case 1: return f.Nik || '';
    case 2: return f.Departement || '';
    case 3: return e.join_date || f['Tgl Masuk'] || '';
    case 4: return f.Jabatan || '';
    case 5: return e.contract_start_date || f['Mulai Kontrak'] || '';
    case 6: return e.contract_end_date || f['Kontrak Berakhir'] || '';
    case 7: return f.Alamat || '';
    case 8: return f.Nik2 || '';
    case 9: return f['Tempat Lahir'] || '';
    case 10: return e.birth_date || a?.application_data?.tanggal_lahir || f['Tanggal Lahir'] || '';
    case 11: return f['No. Telp'] || '';
    case 12: return f.Status || '';
    case 13: return f.Pendidikan || '';
    case 14: return f['Jenis Kelamin'] || '';
    case 15: return f.Agama || '';
    case 16: return f['Home Base'] || '';
    case 17: return f.Perusahaan || '';
    default: return '';
  }
}

function renderEmployees() {
  const migrationWarn = employeesExtendedMissing
    ? `<div class="upload-preview-box" style="margin-bottom:14px;border-color:#fde68a;background:#fffbeb;color:#92400e">Extended Employee Directory columns are not migrated yet. Run <code>database/migrations/20261124_hrga_v8_dk_integration_and_clear_attendance.sql</code> in Supabase SQL Editor.</div>`
    : employeesV8Missing
      ? `<div class="upload-preview-box" style="margin-bottom:14px;border-color:#fde68a;background:#fffbeb;color:#92400e">Kolom <code>home_base</code> dan <code>company_entity</code> belum dimigrasi di database. Jalankan <code>database/migrations/20261124_hrga_v8_dk_integration_and_clear_attendance.sql</code> di Supabase SQL Editor.</div>`
      : '';

  const idx = getWorkspaceIndexes();
  const indexedEmployees = employees.map(e => {
    const a = idx.applicantById.get(e.applicant_id) || null;
    const row = formatEmployeeExportRow(e, a);
    return {
      employee: e,
      applicant: a,
      formatted: row,
      _search: null
    };
  });
  const getEmpSearch = item => {
    if (item._search === null) {
      item._search = `${Object.values(item.formatted).join(' ')} ${formatCompanyEntityName(item.formatted.Perusahaan)}`.toLowerCase();
    }
    return item._search;
  };

  content.innerHTML = header('Employee Directory', '',
    '<button id="sync-hrms-employees" class="btn btn-secondary">Sinkronkan dengan HRMS</button>' +
    '<button id="add-employee" class="btn btn-secondary">+ Add Employee</button>' +
    '<button id="upload-employees" class="btn btn-secondary">Upload XLSX / CSV ↑</button>' +
    '<button id="export-employees" class="btn btn-primary">Download XLSX ↓</button>'
  ) + migrationWarn + `
    <section class="panel table-panel">${tableToolbar('Search name / NIK / department / home base / company…', 'Employee Directory')}
      <div class="table-wrap recruitment-data-scroll">
        <table id="employee-table" class="data-table" data-custom-sort="true">
          <thead><tr>${EMPLOYEE_UI_HEADERS.map((h, i) => `<th data-emp-sort="${i}">${esc(h.toUpperCase())}</th>`).join('')}<th data-no-sort="true">ACTIONS</th></tr></thead>
          <tbody id="employee-rows"></tbody>
        </table>
      </div><div id="employee-pager"></div>
    </section>`;

  let empQuery = '';
  let empPage = 1;
  let empPageSize = 'all';
  let empSortCol = null;
  let empSortDir = 'asc';

  const paintEmployees = () => {
    let list = empQuery
      ? indexedEmployees.filter(item => getEmpSearch(item).includes(empQuery))
      : indexedEmployees;

    if (empSortCol !== null) {
      const mul = empSortDir === 'asc' ? 1 : -1;
      const isDateCol = EMP_DATE_COLS.has(empSortCol);
      list = [...list].sort((a, b) => {
        const rawA = String(getEmployeeSortKey(a, empSortCol) || '').trim();
        const rawB = String(getEmployeeSortKey(b, empSortCol) || '').trim();
        const cleanA = rawA === '-' || rawA === '—' ? '' : rawA;
        const cleanB = rawB === '-' || rawB === '—' ? '' : rawB;
        if (!cleanA && !cleanB) return 0;
        if (!cleanA) return 1;
        if (!cleanB) return -1;
        if (isDateCol) {
          const msA = parseSortableDateMs(cleanA);
          const msB = parseSortableDateMs(cleanB);
          if (msA === null && msB === null) return 0;
          if (msA === null) return 1;
          if (msB === null) return -1;
          return (msA - msB) * mul;
        }
        return empSortCollator.compare(cleanA, cleanB) * mul;
      });
    }

    const paged = paginateRows(list, empPage, empPageSize);
    empPage = paged.page;
    renderChunkedRows($('#employee-rows'), paged.items, entry => employeeRowHtml(entry, idx), {
      initialCount: 24,
      chunkSize: 32,
      emptyHtml: emptyRow(19, 'No employee records found')
    });
    renderPaginationFooter($('#employee-pager'), paged, (nextPage, nextSize) => {
      empPage = nextPage;
      empPageSize = nextSize;
      paintEmployees();
    });
    bindEmployeeEdit();
  };
  paintEmployees();

  const applyEmployeeSort = (col, dir, thEl) => {
    empSortCol = col;
    empSortDir = dir === 'desc' ? 'desc' : 'asc';
    $$('#employee-table thead th').forEach(h => {
      delete h.dataset.sortDirection;
      h.removeAttribute('aria-sort');
    });
    const targetTh = thEl || $(`#employee-table thead th[data-emp-sort="${col}"]`);
    if (targetTh) {
      targetTh.dataset.sortDirection = empSortDir;
      targetTh.setAttribute('aria-sort', empSortDir === 'asc' ? 'ascending' : 'descending');
    }
    empPage = 1;
    paintEmployees();
  };

  $$('#employee-table thead th[data-emp-sort]').forEach(th => {
    th.addEventListener('click', event => {
      if (event.target.closest('.th-filter-btn, .th-filter-popover')) return;
      const col = Number(th.dataset.empSort);
      const nextDir = empSortCol === col && empSortDir === 'asc' ? 'desc' : 'asc';
      applyEmployeeSort(col, nextDir, th);
    });
  });

  $('#employee-table')?.addEventListener('portal:set-sort', event => {
    const { colIndex, direction, header } = event.detail || {};
    if (colIndex === undefined || Number.isNaN(Number(colIndex))) return;
    applyEmployeeSort(Number(colIndex), direction || 'asc', header || null);
  });

  bindSearch('#table-search', query => {
    empQuery = query;
    empPage = 1;
    paintEmployees();
  });

  $('#add-employee').addEventListener('click', () => openEmployeeEditor(null, null));
  $('#upload-employees').addEventListener('click', async () => {
    const { openEmployeeUploadModal } = await loadAdminModalsModule();
    openEmployeeUploadModal({
      onDownloadTemplate: downloadEmployeeTemplateXlsx,
      onImport: async parsedRows => {
        const normalizedRows = parsedRows.map(r => normalizeEmployeeRecordUppercase(r));
        if (isDemoMode || !supabase) {
          const nowIso = new Date().toISOString();
          normalizedRows.forEach(r => {
            const key = String(r.employee_no || '').trim().toUpperCase();
            const existingIdx = employees.findIndex(e => String(e.employee_no || '').trim().toUpperCase() === key);
            if (existingIdx >= 0) {
              employees[existingIdx] = { ...employees[existingIdx], ...r, updated_at: nowIso };
            } else {
              employees.unshift({ id: `emp-imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, ...r, updated_at: nowIso });
            }
          });
          workspaceIndexesCache = null;
          say(`${normalizedRows.length} employee records imported into Employee Directory (Demo).`);
          renderEmployees();
          return;
        }
        if (employeesExtendedMissing) {
          throw new Error('Please run SQL migration v8 (database/migrations/20261124_hrga_v8_dk_integration_and_clear_attendance.sql) before importing the 18-column Employee Directory.');
        }
        const chunkSize = 100;
        for (let i = 0; i < normalizedRows.length; i += chunkSize) {
          const batch = normalizedRows.slice(i, i + chunkSize).map(r => {
            const item = { ...r, updated_at: new Date().toISOString() };
            if (employeesV8Missing) {
              delete item.home_base;
              delete item.company_entity;
            }
            if (employeesSalaryTierMissing) {
              delete item.salary_tier;
            }
            return item;
          });
          const { error } = await supabase.from('employees').upsert(batch, { onConflict: 'employee_no' });
          if (error) throw error;
        }
        invalidateDataCache();
        say(`${normalizedRows.length} employee records imported into Employee Directory.`);
        await loadView('employees', true);
      }
    });
  });
  $('#export-employees').addEventListener('click', exportEmployees);
  $('#sync-hrms-employees').addEventListener('click', async () => {
    const [{ openHrmsSyncModal }, savedConfig] = await Promise.all([
      loadAdminModalsModule(),
      loadHrmsConnectorConfig()
    ]);
    openHrmsSyncModal({
      employees,
      applicants,
      currentProfile: currentAdminProfile,
      savedConfig,
      onSaveConfig: saveHrmsConnectorConfig,
      onOpenSettings: () => {
        content.dataset.opsSetTab = 'hrms';
        void loadView('opsSettings', false);
      },
      onReplaceAll: async plan => {
        if (!plan?.canReplace || !Array.isArray(plan?.finalEmployees) || !plan.finalEmployees.length) {
          throw new Error('Data HRMS kosong. Penggantian 100% Employee Directory dibatalkan.');
        }
        const nowIso = new Date().toISOString();

        if (isDemoMode || !supabase) {
          employees = plan.finalEmployees.map(item => {
            const clean = normalizeEmployeeRecordUppercase(item);
            delete clean._hrmsRowNumber;
            return {
              ...clean,
              id: clean.id || `emp-hrms-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              updated_at: nowIso
            };
          });
          workspaceIndexesCache = null;
          invalidateDataCache();
          return employees;
        }

        if (employeesExtendedMissing) {
          throw new Error('Please run SQL migration v8 (database/migrations/20261124_hrga_v8_dk_integration_and_clear_attendance.sql) before syncing the 18-column Employee Directory.');
        }

        const prepareDbPayload = (row, includeId = false) => {
          const clean = normalizeEmployeeRecordUppercase(row);
          const item = {
            full_name: clean.full_name || '',
            employee_no: clean.employee_no || '',
            department: clean.department || '',
            join_date: clean.join_date || null,
            position: clean.position || '',
            contract_start_date: clean.contract_start_date || null,
            contract_end_date: clean.contract_end_date || null,
            address: clean.address || '',
            ktp_nik: clean.ktp_nik || '',
            birth_place: clean.birth_place || '',
            birth_date: clean.birth_date || null,
            phone: clean.phone || '',
            employment_status: clean.employment_status || 'KONTRAK',
            is_active: isEmployeeActive(clean),
            education: clean.education || '',
            gender: clean.gender || '',
            religion: clean.religion || '',
            home_base: clean.home_base || 'PASURUAN',
            company_entity: clean.company_entity || 'MITRA',
            applicant_id: row.applicant_id || null,
            updated_at: nowIso
          };
          if (includeId && row.id) item.id = row.id;
          if (employeesV8Missing) {
            delete item.home_base;
            delete item.company_entity;
          }
          if (employeesSalaryTierMissing) {
            delete item.salary_tier;
          }
          return item;
        };

        // Prefer atomic PostgreSQL replace_employees_from_hrms_rpc when available
        const rpcRows = plan.finalEmployees.map(row => prepareDbPayload(row, false));
        const { error: rpcReplaceErr } = await supabase.rpc('replace_employees_from_hrms_rpc', {
          p_rows: rpcRows
        });
        const rpcMissing = rpcReplaceErr && (
          String(rpcReplaceErr.code || '') === 'PGRST202' ||
          String(rpcReplaceErr.code || '') === '42883' ||
          /replace_employees_from_hrms_rpc|does not exist|could not find/i.test(String(rpcReplaceErr.message || ''))
        );
        if (rpcReplaceErr && !rpcMissing) {
          throw rpcReplaceErr;
        }

        if (rpcMissing) {
          // Fallback for environments without replace_employees_from_hrms_rpc:
          // reconcile against authoritative DB rows so stale or duplicate NIKs are 100% replaced
          const { data: freshDbRows, error: fetchErr } = await supabase
            .from('employees')
            .select('id,employee_no,applicant_id,created_at');
          if (fetchErr) throw fetchErr;

          const { buildHrmsFullReplacePlan } = await loadHrmsSyncLogicModule();
          const dbPlan = buildHrmsFullReplacePlan(plan.hrmsRawRows || [], freshDbRows || [], applicants);
          if (!dbPlan.canReplace || !dbPlan.finalEmployees.length) {
            throw new Error('Data HRMS kosong. Penggantian 100% Employee Directory dibatalkan.');
          }

          const chunkSize = 100;
          const deleteIds = dbPlan.toDelete.map(d => d.id).filter(Boolean);
          for (let i = 0; i < deleteIds.length; i += chunkSize) {
            const { error: delErr } = await supabase
              .from('employees')
              .delete()
              .in('id', deleteIds.slice(i, i + chunkSize));
            if (delErr) throw delErr;
          }

          for (let i = 0; i < dbPlan.toUpdate.length; i += chunkSize) {
            const batch = dbPlan.toUpdate.slice(i, i + chunkSize).map(row => prepareDbPayload(row, true));
            const { error: updErr } = await supabase.from('employees').upsert(batch, { onConflict: 'id' });
            if (updErr) throw updErr;
          }

          for (let i = 0; i < dbPlan.toInsert.length; i += chunkSize) {
            const batch = dbPlan.toInsert.slice(i, i + chunkSize).map(row => prepareDbPayload(row, false));
            const { error: insErr } = await supabase.from('employees').upsert(batch, { onConflict: 'employee_no' });
            if (insErr) throw insErr;
          }
        }

        await Promise.resolve(supabase.rpc('reconcile_attendance_backend_rpc')).catch(() => {});

        const { data: syncedRows } = await supabase
          .from('employees')
          .select('*')
          .order('full_name', { ascending: true });
        if (Array.isArray(syncedRows)) {
          employees = syncedRows;
        }
        invalidateDataCache();
        workspaceIndexesCache = null;
        return employees;
      },
      onCompleted: async ({ summaryText }) => {
        if (summaryText) say(summaryText);
        invalidateDataCache();
        workspaceIndexesCache = null;
        if (isDemoMode || !supabase) {
          renderEmployees();
        } else {
          await loadView('employees', true);
        }
      }
    });
  });
}

async function openEmployeeEditor(employee = null, applicant = null) {
  const { openFullEmployeeModal } = await loadAdminModalsModule();
  openFullEmployeeModal({
    employee,
    applicant,
    onSave: async rawFields => {
      const fields = normalizeEmployeeRecordUppercase(rawFields);
      const nowIso = new Date().toISOString();
      if (isDemoMode || !supabase) {
        if (fields.id) {
          const idx = employees.findIndex(e => e.id === fields.id);
          if (idx >= 0) employees[idx] = { ...employees[idx], ...fields, updated_at: nowIso };
          say('Employee record updated (Demo).');
        } else {
          const key = String(fields.employee_no || '').trim().toUpperCase();
          const byNikIdx = employees.findIndex(e => String(e.employee_no || '').trim().toUpperCase() === key);
          if (byNikIdx >= 0) {
            employees[byNikIdx] = { ...employees[byNikIdx], ...fields, updated_at: nowIso };
          } else {
            employees.unshift({ id: `emp-demo-${Date.now()}`, ...fields, updated_at: nowIso });
          }
          if (fields.applicant_id) {
            const aIdx = applicants.findIndex(a => a.id === fields.applicant_id);
            if (aIdx >= 0) applicants[aIdx] = { ...applicants[aIdx], stage: 'hired' };
          }
          say('Employee record saved to Employee Directory (Demo).');
        }
        workspaceIndexesCache = null;
        renderEmployees();
        return;
      }

      if (fields.id) {
        const updatePayload = employeesExtendedMissing
          ? {
              employee_no: fields.employee_no,
              department: fields.department,
              position: fields.position,
              employment_status: fields.employment_status,
              is_active: isEmployeeActive(fields),
              join_date: fields.join_date,
              notes: fields.notes,
              updated_at: nowIso
            }
          : { ...fields, id: undefined, is_active: isEmployeeActive(fields), updated_at: nowIso };
        delete updatePayload.id;
        if (employeesV8Missing) {
          delete updatePayload.home_base;
          delete updatePayload.company_entity;
        }
        if (employeesSalaryTierMissing) {
          delete updatePayload.salary_tier;
        }
        const { error } = await supabase.from('employees').update(updatePayload).eq('id', fields.id);
        if (error) throw error;
        say('Employee record updated.');
      } else if (fields.applicant_id && employeesExtendedMissing) {
        const { error } = await supabase.rpc('convert_applicant_to_employee', {
          p_applicant_id: fields.applicant_id,
          p_employee_no: fields.employee_no,
          p_department: fields.department,
          p_position: fields.position,
          p_employment_status: fields.employment_status,
          p_join_date: fields.join_date,
          p_notes: fields.notes
        });
        if (error) throw error;
        say('Candidate added to Employee Directory.');
      } else {
        const insertPayload = { ...fields, is_active: isEmployeeActive(fields) };
        delete insertPayload.id;
        insertPayload.updated_at = nowIso;
        if (employeesV8Missing) {
          delete insertPayload.home_base;
          delete insertPayload.company_entity;
        }
        if (employeesSalaryTierMissing) {
          delete insertPayload.salary_tier;
        }
        const { error } = await supabase.from('employees').upsert(insertPayload, { onConflict: 'employee_no' });
        if (error) throw error;
        if (fields.applicant_id) {
          await supabase.from('applicants').update({ stage: 'hired', updated_at: nowIso }).eq('id', fields.applicant_id);
        }
        say('Employee record saved to Employee Directory.');
      }
      invalidateDataCache();
      await loadView('employees', true);
    }
  });
}

function bindEmployeeEdit() {
  const tbody = $('#employee-rows');
  if (!tbody || tbody.dataset.empBound === '1') return;
  tbody.dataset.empBound = '1';
  tbody.addEventListener('click', async event => {
    const editBtn = event.target.closest('[data-edit-employee]');
    if (editBtn) {
      event.stopPropagation();
      const employee = employees.find(e => e.id === editBtn.dataset.editEmployee);
      if (employee) openEmployeeEditor(employee);
      return;
    }
    const delBtn = event.target.closest('[data-delete-employee]');
    if (delBtn) {
      event.stopPropagation();
      const employee = employees.find(e => e.id === delBtn.dataset.deleteEmployee);
      if (!employee) return;
      const { openConfirmDialog } = await loadAdminModalsModule();
      const confirmed = await openConfirmDialog({
        title: 'Delete Employee',
        message: `Hapus ${employee.full_name || 'karyawan ini'} (${employee.employee_no || 'Tanpa NIK'}) dari Employee Directory? Tindakan ini tidak dapat dibatalkan.`,
        confirmLabel: 'Delete',
        danger: true
      });
      if (!confirmed) return;
      delBtn.disabled = true;
      delBtn.textContent = 'Deleting…';
      try {
        if (isDemoMode || !supabase) {
          employees = employees.filter(e => e.id !== employee.id);
          invalidateDataCache();
          say(`Deleted employee ${employee.full_name || employee.employee_no || ''}.`);
          renderEmployees();
        } else {
          const { error } = await supabase.from('employees').delete().eq('id', employee.id);
          if (error) throw error;
          employees = employees.filter(e => e.id !== employee.id);
          invalidateDataCache();
          say(`Deleted employee ${employee.full_name || employee.employee_no || ''}.`);
          await loadView('employees', true);
        }
      } catch (error) {
        delBtn.disabled = false;
        delBtn.textContent = 'Delete';
        say(formatAppError(error, 'Failed to delete employee.'));
      }
      return;
    }
    if (event.target.closest('button, a, input, select, label')) return;
    const tr = event.target.closest('tr.emp-row-clickable');
    if (tr) {
      const employee = employees.find(e => e.id === tr.dataset.employeeId);
      if (employee) openEmployeeEditor(employee);
    }
  });
}

async function downloadEmployeeTemplateXlsx() {
  try {
    const XLSX = await loadXlsxLib();
    const sample = [{
      Nama: 'ABD. KHAMID',
      Nik: 'ST 130116',
      Departement: 'PURCHASING',
      'Tgl Masuk': '05-11-2004',
      Jabatan: 'MMD',
      'Mulai Kontrak': '-',
      'Kontrak Berakhir': '-',
      Alamat: 'Subontoro Rt 16/07 Medali Puri - Mojokerto',
      Nik2: '3516112304830004',
      'Tempat Lahir': 'Mojokerto',
      'Tanggal Lahir': '31-12-1983',
      'No. Telp': '82230164498',
      Status: 'TETAP',
      Pendidikan: 'SMP',
      'Jenis Kelamin': 'Laki-laki',
      Agama: 'Islam',
      'Home Base': 'KILN DRY',
      Perusahaan: 'MITRA'
    }];
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(sample, { header: EMPLOYEE_TABLE_HEADERS });
    ws['!cols'] = EMPLOYEE_TABLE_HEADERS.map(key => ({ wch: Math.max(15, key.length + 4) }));
    XLSX.utils.book_append_sheet(wb, ws, 'Employee Template');
    XLSX.writeFile(wb, 'Template_Employee_Directory.xlsx');
    say('XLSX template downloaded.');
  } catch (err) {
    say(formatAppError(err, 'Failed to prepare XLSX template.'));
  }
}

async function exportEmployees() {
  const button = $('#export-employees');
  button.disabled = true;
  button.textContent = 'Preparing XLSX…';
  try {
    const XLSX = await loadXlsxLib();
    const idx = getWorkspaceIndexes();
    const rowsData = employees.map(employee => {
      const applicant = idx.applicantById.get(employee.applicant_id) || null;
      return formatEmployeeExportRow(employee, applicant);
    });
    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.json_to_sheet(rowsData.length ? rowsData : [Object.fromEntries(EMPLOYEE_TABLE_HEADERS.map(h => [h, '']))], { header: EMPLOYEE_TABLE_HEADERS });
    sheet['!cols'] = EMPLOYEE_TABLE_HEADERS.map(key => ({ wch: Math.min(34, Math.max(14, key.length + 4)) }));
    XLSX.utils.book_append_sheet(workbook, sheet, 'Employee Directory');
    XLSX.writeFile(workbook, `Employee_Directory_${new Date().toISOString().slice(0, 10)}.xlsx`);
    say(`${employees.length} employee records exported to XLSX.`);
  } catch (error) {
    say(formatAppError(error, 'Failed to export XLSX file.'));
  } finally {
    button.disabled = false;
    button.textContent = 'Download XLSX ↓';
  }
}

/* ============================================================================
 * CONTRACTS, PKWT APPROVAL WORKFLOW, SYSTEM CONTRACT SETTINGS & BULK IMPORT
 * ============================================================================ */
function readLocalJson(key, fallback) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || 'null');
    return parsed !== null && parsed !== undefined ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

function mapDbHistoryToLocal(row = {}) {
  return {
    id: row.id,
    requestId: row.request_id ?? row.requestId ?? null,
    employeeId: row.employee_id ?? row.employeeId ?? null,
    createdEmployeeId: row.created_employee_id ?? row.createdEmployeeId ?? null,
    applicantId: row.applicant_id ?? row.applicantId ?? null,
    interviewId: row.interview_id ?? row.interviewId ?? null,
    fullName: row.full_name ?? row.fullName ?? '',
    employeeNik: row.employee_nik ?? row.employeeNik ?? '',
    position: row.position ?? '',
    contractNumber: row.contract_number ?? row.contractNumber ?? '',
    docSequence: row.doc_sequence ?? row.docSequence ?? '',
    contractStartDate: row.contract_start_date ?? row.contractStartDate ?? '',
    contractEndDate: row.contract_end_date ?? row.contractEndDate ?? '',
    salary: Number(row.salary ?? 0) || 0,
    status: row.status || 'applied',
    previousSnapshot: row.previous_snapshot ?? row.previousSnapshot ?? {},
    appliedBy: row.applied_by_name ?? row.appliedBy ?? 'Administrator',
    appliedAt: row.created_at ?? row.appliedAt ?? new Date().toISOString(),
    cancelledBy: row.cancelled_by_name ?? row.cancelledBy ?? null,
    cancelledAt: row.cancelled_at ?? row.cancelledAt ?? null
  };
}

async function loadContractWorkspaceState(force = false) {
  const modalMod = await loadContractModalModule().catch(() => null);
  const localOverrides = modalMod?.readSavedContractTemplateOverrides
    ? modalMod.readSavedContractTemplateOverrides()
    : {};
  if (isDemoMode || !supabase) {
    contractSettings = { ...readSavedContractSettings(), templateOverrides: localOverrides };
    const storedHist = readLocalJson(DEMO_CONTRACT_HISTORY_KEY, []);
    if (Array.isArray(storedHist)) contractHistory = storedHist;
    return;
  }
  if (!force && contractWorkspaceLoaded) return;
  try {
    const [settingsRes, tplOverrideRes, histSettingRes, histTableRes] = await Promise.all([
      supabase.from('portal_settings').select('value').eq('key', 'contract_settings').maybeSingle(),
      supabase.from('portal_settings').select('value').eq('key', 'contract_template_overrides').maybeSingle(),
      supabase.from('portal_settings').select('value').eq('key', 'contract_history').maybeSingle(),
      supabase.from('contract_history').select('*').order('created_at', { ascending: false }).limit(200)
    ]);

    const remoteOverrides = tplOverrideRes?.data?.value && typeof tplOverrideRes.data.value === 'object'
      ? normalizeContractTemplateOverrides(tplOverrideRes.data.value)
      : localOverrides;
    if (tplOverrideRes?.data?.value && modalMod?.writeSavedContractTemplateOverrides) {
      modalMod.writeSavedContractTemplateOverrides(remoteOverrides);
    }

    if (settingsRes?.data?.value && typeof settingsRes.data.value === 'object') {
      contractSettings = { ...DEFAULT_CONTRACT_SETTINGS, ...settingsRes.data.value, templateOverrides: remoteOverrides };
      writeSavedContractSettings(contractSettings);
    } else {
      contractSettings = { ...readSavedContractSettings(), templateOverrides: remoteOverrides };
    }

    if (histTableRes.error) {
      contractTablesMissing = true;
      contractHistory = Array.isArray(histSettingRes?.data?.value) ? histSettingRes.data.value : [];
    } else {
      contractTablesMissing = false;
      contractHistory = (histTableRes.data || []).map(mapDbHistoryToLocal);
    }
    contractWorkspaceLoaded = true;
  } catch {
    contractSettings = { ...readSavedContractSettings(), templateOverrides: localOverrides };
  }
}

async function saveContractSettingsState(nextSettings) {
  contractSettings = { ...DEFAULT_CONTRACT_SETTINGS, ...contractSettings, ...nextSettings };
  writeSavedContractSettings(contractSettings);
  if (isDemoMode || !supabase) return;
  const { error } = await savePortalSettingsBatch(supabase, {
    key: 'contract_settings',
    value: contractSettings
  });
  if (error) throw error;
}

async function saveContractHistoryFallback() {
  if (isDemoMode || !supabase) {
    writeLocalJson(DEMO_CONTRACT_HISTORY_KEY, contractHistory);
    return;
  }
  const { error } = await savePortalSettingsBatch(supabase, {
    key: 'contract_history',
    value: contractHistory
  });
  if (error) throw error;
}

async function syncPrintedContractToDirectory(queueKey) {
  const printed = printedContractsMap.get(queueKey);
  if (!printed) {
    throw new Error('Print the PKWT contract first before syncing to Employee Directory.');
  }

  const queue = buildContractWorkspaceQueue({ employees, interviews, applicants });
  const rec = queue.rows.find(r => r.queueKey === queueKey) || printed.record || {};
  const currentEmployee = (rec.employeeId && employees.find(e => e.id === rec.employeeId)) ||
    (rec.applicantId && employees.find(e => e.applicant_id === rec.applicantId)) ||
    (rec.employeeNik && employees.find(e =>
      String(e.employee_no || '').trim().toUpperCase() === String(rec.employeeNik || '').trim().toUpperCase()
    )) ||
    null;
  const currentInterview = (rec.interviewId && interviews.find(i => i.id === rec.interviewId)) || null;
  const nowIso = new Date().toISOString();

  const sync = buildDirectContractSyncPayloads({
    record: { ...rec, queueKey },
    config: printed.config || {},
    payload: printed.payload || {},
    currentEmployee,
    currentInterview,
    appliedBy: currentAdminProfile?.displayName || 'HR Admin',
    appliedAt: nowIso
  });

  const empFields = {
    ...sync.employeePayload,
    updated_at: nowIso
  };

  let targetEmployeeId = currentEmployee?.id || rec.employeeId || null;
  let createdEmployeeId = null;

  if (isDemoMode || !supabase) {
    if (targetEmployeeId) {
      const idx = employees.findIndex(e => e.id === targetEmployeeId);
      if (idx >= 0) employees[idx] = { ...employees[idx], ...empFields };
    } else {
      const byNikIdx = employees.findIndex(e =>
        String(e.employee_no || '').trim().toUpperCase() === String(empFields.employee_no || '').trim().toUpperCase()
      );
      if (byNikIdx >= 0) {
        targetEmployeeId = employees[byNikIdx].id;
        employees[byNikIdx] = { ...employees[byNikIdx], ...empFields };
      } else {
        targetEmployeeId = `emp-demo-${Date.now()}`;
        createdEmployeeId = targetEmployeeId;
        employees.unshift({ id: targetEmployeeId, ...empFields });
      }
    }
    if (sync.interviewPatch?.id) {
      const iIdx = interviews.findIndex(i => i.id === sync.interviewPatch.id);
      if (iIdx >= 0) interviews[iIdx] = { ...interviews[iIdx], ...sync.interviewPatch };
    }
    if (sync.applicantId) {
      const aIdx = applicants.findIndex(a => a.id === sync.applicantId);
      if (aIdx >= 0) applicants[aIdx] = { ...applicants[aIdx], stage: 'hired' };
    }
  } else {
    const buildEmpWriteBody = () => {
      const body = { ...empFields };
      if (employeesSalaryTierMissing) delete body.salary_tier;
      return body;
    };
    if (targetEmployeeId) {
      let { error } = await supabase.from('employees').update(buildEmpWriteBody()).eq('id', targetEmployeeId);
      if (error && isMissingSchemaError(error) && String(error.message || '').toLowerCase().includes('salary_tier')) {
        employeesSalaryTierMissing = true;
        ({ error } = await supabase.from('employees').update(buildEmpWriteBody()).eq('id', targetEmployeeId));
      }
      if (error) throw error;
    } else {
      const existingByNik = employees.find(e =>
        String(e.employee_no || '').trim().toUpperCase() === String(empFields.employee_no || '').trim().toUpperCase()
      );
      let { data: upserted, error } = await supabase.from('employees')
        .upsert(buildEmpWriteBody(), { onConflict: 'employee_no' })
        .select('id')
        .single();
      if (error && isMissingSchemaError(error) && String(error.message || '').toLowerCase().includes('salary_tier')) {
        employeesSalaryTierMissing = true;
        ({ data: upserted, error } = await supabase.from('employees')
          .upsert(buildEmpWriteBody(), { onConflict: 'employee_no' })
          .select('id')
          .single());
      }
      if (error) throw error;
      targetEmployeeId = upserted?.id || existingByNik?.id || null;
      if (!existingByNik && targetEmployeeId) createdEmployeeId = targetEmployeeId;
    }
    if (sync.interviewPatch?.id) {
      const buildIntPatch = () => {
        const patchBody = { ...sync.interviewPatch };
        delete patchBody.id;
        if (interviewOfficialDeptColMissing) delete patchBody.official_department;
        if (interviewSalaryTierColMissing) delete patchBody.salary_tier;
        return patchBody;
      };
      let { error: intPatchErr } = await supabase.from('candidate_interviews').update(buildIntPatch()).eq('id', sync.interviewPatch.id);
      if (intPatchErr && isMissingSchemaError(intPatchErr)) {
        const msg = String(intPatchErr.message || '').toLowerCase();
        if (msg.includes('official_department')) interviewOfficialDeptColMissing = true;
        if (msg.includes('salary_tier')) interviewSalaryTierColMissing = true;
        await supabase.from('candidate_interviews').update(buildIntPatch()).eq('id', sync.interviewPatch.id);
      }
    }
    if (sync.applicantId) {
      await supabase.from('applicants')
        .update({ stage: 'hired', updated_at: nowIso })
        .eq('id', sync.applicantId);
    }
  }

  const historyEntry = {
    ...sync.historyEntry,
    employeeId: targetEmployeeId,
    createdEmployeeId
  };

  if (isDemoMode || !supabase || contractTablesMissing) {
    contractHistory = [historyEntry, ...contractHistory];
    await saveContractHistoryFallback();
  } else {
    const { data: hData, error: hErr } = await supabase.from('contract_history').insert({
      request_id: null,
      employee_id: targetEmployeeId,
      created_employee_id: createdEmployeeId,
      applicant_id: historyEntry.applicantId || null,
      interview_id: historyEntry.interviewId || null,
      full_name: historyEntry.fullName,
      employee_nik: historyEntry.employeeNik,
      position: historyEntry.position,
      contract_number: historyEntry.contractNumber,
      doc_sequence: historyEntry.docSequence,
      contract_start_date: historyEntry.contractStartDate || null,
      contract_end_date: historyEntry.contractEndDate || null,
      salary: historyEntry.salary || 0,
      status: 'applied',
      previous_snapshot: historyEntry.previousSnapshot || {},
      applied_by: currentUserId || null,
      applied_by_name: historyEntry.appliedBy
    }).select('*').single();

    if (hErr && isMissingSchemaError(hErr)) {
      contractTablesMissing = true;
      contractHistory = [historyEntry, ...contractHistory];
      await saveContractHistoryFallback();
    } else if (hErr) {
      throw hErr;
    } else if (hData) {
      contractHistory = [mapDbHistoryToLocal(hData), ...contractHistory];
    }
  }

  printedContractsMap.set(queueKey, { ...printed, syncedAt: nowIso });
  savePrintedContractsMap();
  invalidateDataCache();
  return historyEntry;
}

async function cancelAppliedContract(historyId) {
  if (!isRootAdminAccount(currentAdminProfile)) {
    throw new Error('Only Administrator / Root Admin can cancel applied contracts.');
  }
  const entry = contractHistory.find(h => h.id === historyId);
  if (!entry) throw new Error('Contract history record not found.');

  const rollback = applyContractCancellationRollback(entry, { employees, interviews });
  const nowIso = new Date().toISOString();

  if (isDemoMode || !supabase) {
    employees = rollback.updatedEmployees;
    if (rollback.createdEmployeeToDelete) {
      employees = employees.filter(e => e.id !== rollback.createdEmployeeToDelete);
    }
    interviews = rollback.updatedInterviews;
  } else {
    if (rollback.createdEmployeeToDelete) {
      const { error } = await supabase.from('employees').delete().eq('id', rollback.createdEmployeeToDelete);
      if (error) throw error;
    } else if (rollback.employeeId && rollback.employeeRestore) {
      const { error } = await supabase.from('employees')
        .update({ ...rollback.employeeRestore, updated_at: nowIso })
        .eq('id', rollback.employeeId);
      if (error) throw error;
    }
    if (rollback.interviewId && rollback.interviewRestore) {
      const { error } = await supabase.from('candidate_interviews')
        .update({ ...rollback.interviewRestore, updated_at: nowIso })
        .eq('id', rollback.interviewId);
      if (error) throw error;
    }
    employees = rollback.updatedEmployees;
    interviews = rollback.updatedInterviews;
  }

  entry.status = 'cancelled';
  entry.cancelledBy = currentAdminProfile?.displayName || 'Administrator';
  entry.cancelledAt = nowIso;

  if (isDemoMode || !supabase || contractTablesMissing) {
    await saveContractHistoryFallback();
  } else {
    const { error } = await supabase.from('contract_history').update({
      status: 'cancelled',
      cancelled_by: currentUserId || null,
      cancelled_by_name: entry.cancelledBy,
      cancelled_at: nowIso
    }).eq('id', entry.id);
    if (error) throw error;
  }
  invalidateDataCache();
}

function getActiveUmkThreshold() {
  const umk = parseNumericCurrency(contractSettings?.currUmkAmount);
  return umk > 0 ? umk : DEFAULT_CONTRACT_SETTINGS.currUmkAmount;
}

function buildContractRecordFromInterview(intv, cand = null) {
  const app = (intv.applicant_id && applicants.find(a => a.id === intv.applicant_id)) || cand?.applicantRef || null;
  const appData = app?.application_data || {};
  const emp = (intv.applicant_id && employees.find(e => e.applicant_id === intv.applicant_id)) ||
    (intv.assigned_nik && employees.find(e => String(e.employee_no || '').trim().toUpperCase() === String(intv.assigned_nik || '').trim().toUpperCase())) ||
    null;
  return {
    queueKey: intv?.id ? `intv:${intv.id}` : '',
    sourceType: 'final_interview',
    employeeId: emp?.id || null,
    applicantId: intv.applicant_id || null,
    interviewId: intv.id || null,
    fullName: intv.candidate_name || emp?.full_name || app?.full_name || '',
    employeeNik: intv.assigned_nik || emp?.employee_no || '',
    ktpNik: intv.candidate_nik || emp?.ktp_nik || app?.nik || '',
    department: intv.official_department || emp?.department || '',
    position: intv.official_position || emp?.position || intv.applied_position || app?.position || '',
    homeBase: emp?.home_base || 'PASURUAN',
    companyEntity: normalizeCompanyEntity(emp?.company_entity || 'MITRA'),
    address: emp?.address || appData.alamat_asal || appData.domisili || '',
    phone: intv.candidate_whatsapp || emp?.phone || appData.telepon || '',
    salary: intv.salary ?? emp?.salary ?? null,
    salaryTier: intv.salary_tier || emp?.salary_tier || '',
    contractStartDate: intv.contract_start_date || intv.work_start_date || emp?.contract_start_date || '',
    contractEndDate: intv.contract_end_date || emp?.contract_end_date || '',
    durationMonths: intv.contract_duration_months || 12,
    contractNumber: intv.contract_number || '',
    workStartDate: intv.work_start_date || intv.contract_start_date || ''
  };
}

async function openPkwtForRecord(record) {
  const nextDocSequence = computeNextDocSequence({
    contractHistory,
    contractRequests: [],
    interviews,
    lastDocSequence: contractSettings?.lastDocSequence || 0
  });

  try {
    const modalMod = await loadContractModalModule();
    if (!contractSettings?.templateOverrides) {
      contractSettings = {
        ...DEFAULT_CONTRACT_SETTINGS,
        ...contractSettings,
        templateOverrides: modalMod.readSavedContractTemplateOverrides()
      };
    }
    const { openPkwtConfigModal } = modalMod;
    await openPkwtConfigModal({
      record,
      contractSettings,
      nextDocSequence,
      onAfterPrint: async ({ record: rec, config, payload }) => {
        const printedSeqNum = Number(String(payload.docSequence || '').replace(/\D/g, '')) || 0;
        if (printedSeqNum > (Number(contractSettings.lastDocSequence) || 0)) {
          await saveContractSettingsState({ lastDocSequence: printedSeqNum }).catch(() => {});
        }

        const queueKey = rec.queueKey ||
          (rec.employeeId ? `emp:${rec.employeeId}` : rec.interviewId ? `intv:${rec.interviewId}` : `name:${rec.fullName}`);

        if (queueKey) {
          printedContractsMap.set(queueKey, {
            queueKey,
            record: rec,
            config,
            payload,
            printedAt: new Date().toISOString()
          });
          savePrintedContractsMap();
        }

        say(`Contract printed for ${rec.fullName || 'employee'}. Use "Sync to Employee Directory" beside their name when ready.`);
        if (activeView === 'contracts') await renderContractsView();
      }
    });
  } catch (err) {
    say(formatAppError(err, 'Unable to open PKWT configuration.'));
  }
}

function formatIdrShort(amount) {
  const n = parseNumericCurrency(amount);
  return n > 0 ? `Rp ${n.toLocaleString('id-ID')}` : 'Not Set';
}

async function renderContractsView() {
  await loadContractWorkspaceState(false);
  const queue = buildContractWorkspaceQueue({ employees, interviews, applicants });
  const queueByKey = new Map(queue.rows.map(r => [r.queueKey, r]));
  const activeUmk = getActiveUmkThreshold();
  let currentFilter = 'all';
  let currentQuery = '';

  const getContractSearch = row => {
    if (row._search !== undefined) return row._search;
    row._search = `${row.fullName} ${row.employeeNik} ${row.position} ${row.department} ${row.sourceBadge} ${row.contractNumber}`.toLowerCase();
    return row._search;
  };

  const contractRowHtml = row => {
    const pkg = getContractPackageInfo(row.salaryTier || '', row.salary, activeUmk);
    const periodText = row.contractStartDate && row.contractEndDate
      ? `${formatDmyDash(row.contractStartDate)} → ${formatDmyDash(row.contractEndDate)}`
      : (row.contractEndDate ? `Ends ${formatDmyDash(row.contractEndDate)}` : 'Pending start date');
    const urgencySub = typeof row.daysRemaining === 'number'
      ? (row.daysRemaining < 0 ? `${Math.abs(row.daysRemaining)}d overdue` : `${row.daysRemaining}d remaining`)
      : 'New hire PKWT';
    const packageBadge = `<span class="status-pill ${pkg.meetsUmk ? 'green' : 'gold'}">${esc(pkg.packageLabel)} (${pkg.documentCount} Doc${pkg.documentCount === 1 ? '' : 's'})</span>`;
    const printedEntry = printedContractsMap.get(row.queueKey);
    const syncInlineHtml = printedEntry
      ? (printedEntry.syncedAt
          ? '<span class="status-pill green contracts-synced-pill">Synced</span>'
          : `<button type="button" class="btn btn-primary btn-xs contracts-sync-btn" data-sync-employee="${esc(row.queueKey)}">Sync to Employee Directory</button>`)
      : '';

    return `<tr class="${row.priorityGroup === 1 ? 'contract-priority-row ' : ''}contract-row-clickable" data-contract-row="${esc(row.queueKey)}">
      <td>
        <div class="contracts-name-row">
          <b>${esc(row.fullName)}</b>
          ${syncInlineHtml}
        </div>
        <small class="table-subline">${esc(row.employeeNik || 'No NIK assigned')}</small>
      </td>
      <td>
        <span class="status-pill ${esc(row.sourceTone)}">${esc(row.sourceBadge)}</span>
        <small class="table-subline">${esc(urgencySub)}</small>
      </td>
      <td>
        <b>${esc(row.position || '—')}</b>
        <small class="table-subline">${esc(row.department || 'No department')}</small>
      </td>
      <td data-sort-value="${esc(row.contractEndDate || row.contractStartDate || '')}">
        <span>${esc(periodText)}</span>
        ${row.contractNumber ? `<small class="table-subline">${esc(row.contractNumber)}</small>` : ''}
      </td>
      <td>
        ${packageBadge}
      </td>
      <td>
        <button type="button" class="btn btn-primary btn-xs" data-configure-pkwt="${esc(row.queueKey)}">Configure PKWT</button>
      </td>
    </tr>`;
  };

  const applyFilter = () => {
    const filtered = queue.rows.filter(row => {
      if (currentFilter === 'expiring' && row.sourceType !== 'expiring_contract') return false;
      if (currentFilter === 'final' && row.sourceType !== 'final_interview') return false;
      if (!currentQuery) return true;
      return getContractSearch(row).includes(currentQuery);
    });
    const tbody = $('#contract-rows');
    if (tbody) {
      renderChunkedRows(tbody, filtered, contractRowHtml, {
        initialCount: 25,
        chunkSize: 35,
        emptyHtml: emptyRow(6, 'No expiring contracts (2-month window) or Final Interview passed candidates')
      });
    }
  };

  content.innerHTML = header('Contracts', '', '<button class="btn btn-secondary" id="refresh-contracts">Refresh ↻</button>') +
    `<section class="panel table-panel">
      <div class="table-toolbar contracts-toolbar">
        <div class="contracts-filter-tabs" role="tablist" aria-label="Filter contracts">
          <button type="button" class="contracts-tab is-active" data-contract-tab="all">All (${queue.rows.length})</button>
          <button type="button" class="contracts-tab" data-contract-tab="expiring">Expiring 2 Months (${queue.expiringCount})</button>
          <button type="button" class="contracts-tab" data-contract-tab="final">Final Interview Passed (${queue.finalInterviewCount})</button>
        </div>
        <div class="table-search">
          <input id="contract-search" type="search" placeholder="Search name / NIK / position…">
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>EMPLOYEE / CANDIDATE</th>
              <th>PRIORITY &amp; SOURCE</th>
              <th>POSITION &amp; DEPT</th>
              <th>CONTRACT PERIOD</th>
              <th>DOCUMENT PACKAGE</th>
              <th>ACTIONS</th>
            </tr>
          </thead>
          <tbody id="contract-rows"></tbody>
        </table>
      </div>
    </section>`;

  $('#contract-rows')?.addEventListener('click', async event => {
    const syncBtn = event.target.closest('[data-sync-employee]');
    if (syncBtn) {
      event.stopPropagation();
      const qKey = syncBtn.dataset.syncEmployee;
      syncBtn.disabled = true;
      syncBtn.textContent = 'Syncing…';
      try {
        const entry = await syncPrintedContractToDirectory(qKey);
        say(`${entry.fullName} synced to Employee Directory.`);
        await renderContractsView();
      } catch (err) {
        syncBtn.disabled = false;
        syncBtn.textContent = 'Sync to Employee Directory';
        say(formatAppError(err, 'Failed to sync contract to Employee Directory.'));
      }
      return;
    }
    const cfgBtn = event.target.closest('[data-configure-pkwt]');
    if (cfgBtn) {
      event.stopPropagation();
      const rec = queueByKey.get(cfgBtn.dataset.configurePkwt);
      if (rec) openPkwtForRecord(rec);
      return;
    }
    const tr = event.target.closest('tr[data-contract-row]');
    if (tr) {
      const rec = queueByKey.get(tr.dataset.contractRow);
      if (rec) openPkwtForRecord(rec);
    }
  });

  $('#refresh-contracts')?.addEventListener('click', () => loadView('contracts', true));
  $$('[data-contract-tab]').forEach(tab => {
    tab.addEventListener('click', () => {
      currentFilter = tab.dataset.contractTab || 'all';
      $$('[data-contract-tab]').forEach(t => t.classList.toggle('is-active', t === tab));
      applyFilter();
    });
  });
  const onContractSearch = debounce(event => {
    currentQuery = event.target.value.trim().toLowerCase();
    applyFilter();
  }, 160);
  $('#contract-search')?.addEventListener('input', onContractSearch);
  applyFilter();
}

function formatDigitsId(n) {
  const num = parseNumericCurrency(n);
  return num > 0 ? num.toLocaleString('id-ID') : '';
}

/* ============================================================================
 * SYSTEM SETTINGS -> CONTRACT SETTINGS (A. PKWT & B. Contract Cancellation)
 * ============================================================================ */
async function saveContractTemplateOverridesState(nextOverrides) {
  const clean = normalizeContractTemplateOverrides(nextOverrides);
  contractSettings = { ...DEFAULT_CONTRACT_SETTINGS, ...contractSettings, templateOverrides: clean };
  const modalMod = await loadContractModalModule().catch(() => null);
  if (modalMod?.writeSavedContractTemplateOverrides) {
    modalMod.writeSavedContractTemplateOverrides(clean);
  }
  if (modalMod?.clearContractTemplateCache) {
    modalMod.clearContractTemplateCache();
  }
  if (isDemoMode || !supabase) return;
  const { error } = await savePortalSettingsBatch(supabase, {
    key: 'contract_template_overrides',
    value: clean
  });
  if (error) throw error;
}

async function renderContractSettings() {
  await loadContractWorkspaceState(false);
  const s = { ...DEFAULT_CONTRACT_SETTINGS, ...contractSettings };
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

  const form = $('#contract-settings-form');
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
    const btn = $('#save-contract-settings');
    btn.disabled = true;
    btn.textContent = 'Saving…';
    try {
      await saveContractSettingsState({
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
      say('PKWT settings saved.');
    } catch (err) {
      say(formatAppError(err, 'Failed to save PKWT settings.'));
    } finally {
      btn.disabled = false;
      btn.textContent = 'Save PKWT Settings';
    }
  });

  $$('[data-cancel-history]').forEach(btn => btn.addEventListener('click', async () => {
    const entry = contractHistory.find(h => h.id === btn.dataset.cancelHistory);
    if (!entry) return;
    const { openConfirmDialog } = await loadAdminModalsModule();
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
      await cancelAppliedContract(entry.id);
      say(`Contract ${entry.contractNumber} cancelled and employee data reverted.`);
      await renderContractSettings();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'Cancel Contract';
      say(formatAppError(err, 'Failed to cancel contract.'));
    }
  }));

  const stageEl = $('#cme-wysiwyg-stage');
  const sourceEl = $('#cme-html-source');
  const scopedStyleEl = $('#cme-scoped-style');
  const statusPill = $('#cme-status-pill');
  const modeBtn = $('#cme-toggle-mode');

  const getActiveDocMeta = () => CONTRACT_DOCUMENTS.find(d => d.key === activeDocKey) || CONTRACT_DOCUMENTS[0];

  const loadBaseTemplate = async docMeta => {
    if (baseHtmlCache.has(docMeta.key)) return baseHtmlCache.get(docMeta.key);
    const modalMod = await loadContractModalModule();
    const html = await modalMod.loadDefaultContractTemplate(docMeta);
    baseHtmlCache.set(docMeta.key, html);
    return html;
  };

  const syncEditorTabsAndStatus = () => {
    $$('[data-cme-doc]').forEach(btn => {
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
      say(formatAppError(err, `Gagal memuat template ${docMeta.title}.`));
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

  $$('[data-cme-doc]').forEach(btn => btn.addEventListener('click', () => {
    const k = btn.dataset.cmeDoc;
    if (k && k !== activeDocKey) {
      editorViewMode = 'visual';
      stageEl.classList.remove('hidden');
      sourceEl.classList.add('hidden');
      if (modeBtn) modeBtn.textContent = 'HTML Source';
      void loadDocIntoEditor(k);
    }
  }));

  $$('[data-cme-cmd]').forEach(btn => btn.addEventListener('click', () => {
    if (editorViewMode !== 'visual') return;
    stageEl.focus();
    try { document.execCommand(btn.dataset.cmeCmd, false, null); } catch {}
  }));

  $('#cme-insert-enter')?.addEventListener('click', () => {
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

  $('#cme-sig-add-enter')?.addEventListener('click', () => {
    setCurrentBodyHtml(adjustSignatureSpacingInHtml(getCurrentBodyHtml(), 1));
  });

  $('#cme-sig-rem-enter')?.addEventListener('click', () => {
    setCurrentBodyHtml(adjustSignatureSpacingInHtml(getCurrentBodyHtml(), -1));
  });

  const adjustSigBoxHeight = deltaPx => {
    if (editorViewMode === 'source') {
      stageEl.innerHTML = sourceEl.value;
    }
    const boxes = stageEl.querySelectorAll('.pkwt-sig-space, .pb-sig-space');
    if (!boxes.length) {
      say('Blok ruang tanda tangan tidak ditemukan di template ini.');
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
    say(`Tinggi ruang tanda tangan disesuaikan menjadi ${nextPx}px.`);
  };

  $('#cme-sig-box-plus')?.addEventListener('click', () => adjustSigBoxHeight(18));
  $('#cme-sig-box-minus')?.addEventListener('click', () => adjustSigBoxHeight(-18));

  $('#cme-placeholder-select')?.addEventListener('change', e => {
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

  $('#cme-save-doc')?.addEventListener('click', async () => {
    const saveBtn = $('#cme-save-doc');
    const docMeta = getActiveDocMeta();
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';
    try {
      const baseHtml = await loadBaseTemplate(docMeta);
      const rebuilt = rebuildContractTemplateHtml(baseHtml, getCurrentBodyHtml());
      const nextOverrides = { ...activeTemplateOverrides, [docMeta.key]: rebuilt };
      await saveContractTemplateOverridesState(nextOverrides);
      activeTemplateOverrides = normalizeContractTemplateOverrides(nextOverrides);
      syncEditorTabsAndStatus();
      say(`Master template ${docMeta.title} berhasil disimpan.`);
    } catch (err) {
      say(formatAppError(err, `Gagal menyimpan template ${docMeta.title}.`));
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Master Template';
    }
  });

  $('#cme-reset-doc')?.addEventListener('click', async () => {
    const docMeta = getActiveDocMeta();
    const { openConfirmDialog } = await loadAdminModalsModule();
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
      await saveContractTemplateOverridesState(nextOverrides);
      activeTemplateOverrides = normalizeContractTemplateOverrides(nextOverrides);
      editorViewMode = 'visual';
      stageEl.classList.remove('hidden');
      sourceEl.classList.add('hidden');
      if (modeBtn) modeBtn.textContent = 'HTML Source';
      await loadDocIntoEditor(docMeta.key);
      say(`Master template ${docMeta.title} dikembalikan ke default.`);
    } catch (err) {
      say(formatAppError(err, `Gagal mereset template ${docMeta.title}.`));
    }
  });
}

/* ============================================================================
 * SYSTEM SETTINGS -> DATA IMPORT (Candidate List & Lead Register XLSX/CSV)
 * ============================================================================ */
function downloadCsvFile(headers, sampleRowOrRows, filename) {
  const escapeCell = v => {
    const s = String(v ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const sampleList = Array.isArray(sampleRowOrRows) ? sampleRowOrRows : [sampleRowOrRows];
  const csv = [
    headers.map(escapeCell).join(','),
    ...sampleList.map(row => headers.map(h => escapeCell(row?.[h] ?? '')).join(','))
  ].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function parseCsvTextToObjects(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  const clean = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some(c => c.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some(c => c.trim() !== '')) rows.push(row);
  if (rows.length < 2) return [];
  const headers = rows[0].map(h => String(h || '').trim());
  return rows.slice(1).map(cols => {
    const obj = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = cols[idx] ?? '';
    });
    return obj;
  });
}

async function readSpreadsheetWorkbookSheets(file) {
  if (/\.csv$/i.test(file.name)) {
    const rows = parseCsvTextToObjects(await file.text());
    return { sheetsByName: { Sheet1: rows }, firstSheetRows: rows };
  }
  const XLSX = await loadXlsxLib();
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellDates: false });
  if (!wb.SheetNames.length) throw new Error('No worksheet found in uploaded file.');
  const sheetsByName = {};
  for (const name of wb.SheetNames) {
    sheetsByName[name] = XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: '' });
  }
  return {
    sheetsByName,
    firstSheetRows: sheetsByName[wb.SheetNames[0]] || []
  };
}

async function readSpreadsheetFileObjects(file) {
  const { firstSheetRows } = await readSpreadsheetWorkbookSheets(file);
  return firstSheetRows;
}

async function downloadMultiSheetXlsx(sheets = [], filename = 'export.xlsx') {
  try {
    const XLSX = await loadXlsxLib();
    const wb = XLSX.utils.book_new();
    for (const sheet of sheets) {
      const headers = Array.isArray(sheet.headers) ? sheet.headers : [];
      const rows = Array.isArray(sheet.rows) && sheet.rows.length
        ? sheet.rows
        : (headers.length ? [Object.fromEntries(headers.map(h => [h, '']))] : []);
      const ws = XLSX.utils.json_to_sheet(rows, headers.length ? { header: headers } : undefined);
      if (headers.length) {
        ws['!cols'] = headers.map(h => ({ wch: Math.min(44, Math.max(14, String(h).length + 4)) }));
      }
      XLSX.utils.book_append_sheet(wb, ws, String(sheet.name || 'Sheet').slice(0, 31));
    }
    XLSX.writeFile(wb, filename);
    say(`Downloaded ${filename}.`);
  } catch (err) {
    say(formatAppError(err, 'Failed to generate XLSX file.'));
  }
}

async function downloadSpreadsheetTemplateXlsx(headers, sampleRowOrRows, sheetName, filename) {
  const sampleList = Array.isArray(sampleRowOrRows) ? sampleRowOrRows : [sampleRowOrRows];
  await downloadMultiSheetXlsx([{ name: sheetName, headers, rows: sampleList }], filename);
}

async function renderSystemImport(opsCtx = null) {
  const [stationeryMod, driverMod] = await Promise.all([
    loadStationeryLogicModule(),
    loadDriverLogicModule()
  ]);
  const {
    STATIONERY_MASTER_IMPORT_HEADERS,
    STATIONERY_MASTER_SAMPLE_ROW,
    STATIONERY_MOVEMENT_IMPORT_HEADERS,
    STATIONERY_MOVEMENT_SAMPLE_ROWS,
    parseStationeryMasterImportRows,
    parseStationeryMovementImportRows
  } = stationeryMod;
  const {
    DRIVER_SCHEDULE_IMPORT_HEADERS,
    DRIVER_SCHEDULE_IMPORT_SAMPLE_ROWS,
    parseDriverScheduleImportRows
  } = driverMod;

  content.innerHTML = `<div class="import-cards-grid">
    <section class="panel" id="card-import-recruitment">
      <div class="panel-head">
        <h3>/apply Vacancies, Scoring &amp; Branching Import</h3>
        <span class="status-pill green">XLSX + Ref Kota/Kec</span>
      </div>
      <div class="import-card-body">
        <div class="import-schema-chips">
          ${RECRUIT_VACANCY_IMPORT_HEADERS.map(h => `<span class="import-schema-chip">${esc(h)}</span>`).join('')}
          ${RECRUIT_QUESTION_IMPORT_HEADERS.slice(1).map(h => `<span class="import-schema-chip">${esc(h)}</span>`).join('')}
          <span class="import-schema-chip">+ Sheet Ref_Kota_Kecamatan</span>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-secondary btn-xs" id="dl-recruit-xlsx">Download Template XLSX (+ Ref Kota-Kecamatan) ↓</button>
          <button type="button" class="btn btn-secondary btn-xs" id="dl-recruit-export-xlsx">Export Config Aktif XLSX ↓</button>
        </div>
        <label class="confirm-box" style="margin:0">
          <input type="checkbox" id="import-recruit-replace">
          <span>Ganti seluruh daftar lowongan /apply (non-centang = gabung &amp; perbarui berdasarkan Position)</span>
        </label>
        <div class="import-drop-row">
          <input id="import-recruit-file" class="input" type="file" accept=".xlsx,.xls,.csv">
          <button type="button" class="btn btn-primary" id="import-recruit-submit" disabled>Import Vacancies</button>
        </div>
        <div id="import-recruit-preview" class="upload-preview-box hidden"></div>
        <div id="import-recruit-warn" class="form-warning" role="status"></div>
        <div id="import-recruit-error" class="form-error" role="alert"></div>
      </div>
    </section>

    <section class="panel" id="card-import-driver-schedule">
      <div class="panel-head">
        <h3>Driver Manual Schedule Import</h3>
        <span class="status-pill green">Driver / XLSX / CSV</span>
      </div>
      <div class="import-card-body">
        <div class="import-schema-chips">
          ${DRIVER_SCHEDULE_IMPORT_HEADERS.map(h => `<span class="import-schema-chip">${esc(h)}</span>`).join('')}
          <span class="import-schema-chip">+ Sheet Ref_Daftar_Driver</span>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-secondary btn-xs" id="dl-ds-xlsx">Download XLSX Template (+ Ref Driver) ↓</button>
          <button type="button" class="btn btn-secondary btn-xs" id="dl-ds-csv">Download CSV Template ↓</button>
        </div>
        <label class="confirm-box" style="margin:0">
          <input type="checkbox" id="import-ds-replace">
          <span>Timpa jadwal lama pada tanggal yang sama di file ini</span>
        </label>
        <div class="import-drop-row">
          <input id="import-ds-file" class="input" type="file" accept=".xlsx,.xls,.csv">
          <button type="button" class="btn btn-primary" id="import-ds-submit" disabled>Import Jadwal Driver</button>
        </div>
        <div id="import-ds-preview" class="upload-preview-box hidden"></div>
        <div id="import-ds-result" class="upload-preview-box hidden"></div>
        <div id="import-ds-warn" class="form-warning" role="status"></div>
        <div id="import-ds-error" class="form-error" role="alert"></div>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h3>Candidate List Import</h3>
        <span class="status-pill blue">XLSX / CSV</span>
      </div>
      <div class="import-card-body">
        <details class="schema-details">
          <summary>Lihat seluruh ${CANDIDATE_IMPORT_HEADERS.length} kolom Candidate List</summary>
          <div class="import-schema-chips">
            ${CANDIDATE_IMPORT_HEADERS.map(h => `<span class="import-schema-chip">${esc(h)}</span>`).join('')}
          </div>
        </details>
        <div class="row-actions">
          <button type="button" class="btn btn-secondary btn-xs" id="dl-cand-xlsx">Download XLSX Template ↓</button>
          <button type="button" class="btn btn-secondary btn-xs" id="dl-cand-csv">Download CSV Template ↓</button>
        </div>
        <div class="import-drop-row">
          <input id="import-cand-file" class="input" type="file" accept=".xlsx,.xls,.csv">
          <button type="button" class="btn btn-primary" id="import-cand-submit" disabled>Import Candidates</button>
        </div>
        <div id="import-cand-preview" class="upload-preview-box hidden"></div>
        <div id="import-cand-warn" class="form-warning" role="status"></div>
        <div id="import-cand-error" class="form-error" role="alert"></div>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h3>Lead Register Import</h3>
        <span class="status-pill blue">XLSX / CSV</span>
      </div>
      <div class="import-card-body">
        <div class="import-schema-chips">
          ${LEAD_IMPORT_HEADERS.map(h => `<span class="import-schema-chip">${esc(h)}</span>`).join('')}
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-secondary btn-xs" id="dl-lead-xlsx">Download XLSX Template ↓</button>
          <button type="button" class="btn btn-secondary btn-xs" id="dl-lead-csv">Download CSV Template ↓</button>
        </div>
        <div class="import-drop-row">
          <input id="import-lead-file" class="input" type="file" accept=".xlsx,.xls,.csv">
          <button type="button" class="btn btn-primary" id="import-lead-submit" disabled>Import Leads</button>
        </div>
        <div id="import-lead-preview" class="upload-preview-box hidden"></div>
        <div id="import-lead-warn" class="form-warning" role="status"></div>
        <div id="import-lead-error" class="form-error" role="alert"></div>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h3>DISC Assessment Import</h3>
        <span class="status-pill blue">XLSX / CSV</span>
      </div>
      <div class="import-card-body">
        <div class="import-schema-chips">
          ${DISC_IMPORT_HEADERS.slice(0, 8).map(h => `<span class="import-schema-chip">${esc(h)}</span>`).join('')}
          <span class="import-schema-chip">… Q24_P / Q24_K (${DISC_IMPORT_HEADERS.length} cols)</span>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-secondary btn-xs" id="dl-disc-xlsx">Download XLSX Template ↓</button>
          <button type="button" class="btn btn-secondary btn-xs" id="dl-disc-csv">Download CSV Template ↓</button>
        </div>
        <div class="import-drop-row">
          <input id="import-disc-file" class="input" type="file" accept=".xlsx,.xls,.csv">
          <button type="button" class="btn btn-primary" id="import-disc-submit" disabled>Import DISC Results</button>
        </div>
        <div id="import-disc-preview" class="upload-preview-box hidden"></div>
        <div id="import-disc-warn" class="form-warning" role="status"></div>
        <div id="import-disc-error" class="form-error" role="alert"></div>
      </div>
    </section>

    <section class="panel" id="card-import-atk-master">
      <div class="panel-head">
        <h3>ATK Master Item &amp; Stock Awal Import</h3>
        <span class="status-pill green">ATK / XLSX / CSV</span>
      </div>
      <div class="import-card-body">
        <div class="import-schema-chips">
          ${STATIONERY_MASTER_IMPORT_HEADERS.map(h => `<span class="import-schema-chip">${esc(h)}</span>`).join('')}
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-secondary btn-xs" id="dl-atk-master-xlsx">Download XLSX Template ↓</button>
          <button type="button" class="btn btn-secondary btn-xs" id="dl-atk-master-csv">Download CSV Template ↓</button>
        </div>
        <label class="confirm-box" style="margin:0">
          <input type="checkbox" id="import-atk-master-replace">
          <span>Reset &amp; ganti seluruh Master ATK dan riwayat stok lama (mulai bersih dari file ini)</span>
        </label>
        <div class="import-drop-row">
          <input id="import-atk-master-file" class="input" type="file" accept=".xlsx,.xls,.csv">
          <button type="button" class="btn btn-primary" id="import-atk-master-submit" disabled>Import Master ATK</button>
        </div>
        <div id="import-atk-master-preview" class="upload-preview-box hidden"></div>
        <div id="import-atk-master-result" class="upload-preview-box hidden"></div>
        <div id="import-atk-master-warn" class="form-warning" role="status"></div>
        <div id="import-atk-master-error" class="form-error" role="alert"></div>
      </div>
    </section>

    <section class="panel" id="card-import-atk-movements">
      <div class="panel-head">
        <h3>ATK Stock Movement Import (Masuk / Keluar)</h3>
        <span class="status-pill green">ATK / XLSX / CSV</span>
      </div>
      <div class="import-card-body">
        <div class="import-schema-chips">
          ${STATIONERY_MOVEMENT_IMPORT_HEADERS.map(h => `<span class="import-schema-chip">${esc(h)}</span>`).join('')}
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-secondary btn-xs" id="dl-atk-mv-xlsx">Download Sample XLSX ↓</button>
          <button type="button" class="btn btn-secondary btn-xs" id="dl-atk-mv-csv">Download Sample CSV ↓</button>
        </div>
        <label class="confirm-box" style="margin:0">
          <input type="checkbox" id="import-atk-mv-replace">
          <span>Reset riwayat transaksi lama &amp; hitung ulang stok dari file ini</span>
        </label>
        <label class="confirm-box" style="margin:0">
          <input type="checkbox" id="import-atk-mv-autoseed" checked>
          <span>Auto sesuaikan Stock Awal jika histori Keluar melebihi saldo awal</span>
        </label>
        <div class="import-drop-row">
          <input id="import-atk-mv-file" class="input" type="file" accept=".xlsx,.xls,.csv">
          <button type="button" class="btn btn-primary" id="import-atk-mv-submit" disabled>Import Movement ATK</button>
        </div>
        <div id="import-atk-mv-preview" class="upload-preview-box hidden"></div>
        <div id="import-atk-mv-result" class="upload-preview-box hidden"></div>
        <div id="import-atk-mv-warn" class="form-warning" role="status"></div>
        <div id="import-atk-mv-error" class="form-error" role="alert"></div>
      </div>
    </section>
  </div>`;

  $('#dl-cand-xlsx').addEventListener('click', () =>
    downloadSpreadsheetTemplateXlsx(CANDIDATE_IMPORT_HEADERS, CANDIDATE_IMPORT_SAMPLE_ROW, 'Candidate List', 'Template_Candidate_List.xlsx')
  );
  $('#dl-cand-csv').addEventListener('click', () =>
    downloadCsvFile(CANDIDATE_IMPORT_HEADERS, CANDIDATE_IMPORT_SAMPLE_ROW, 'Template_Candidate_List.csv')
  );
  $('#dl-lead-xlsx').addEventListener('click', () =>
    downloadSpreadsheetTemplateXlsx(LEAD_IMPORT_HEADERS, LEAD_IMPORT_SAMPLE_ROW, 'Lead Register', 'Template_Lead_Register.xlsx')
  );
  $('#dl-lead-csv').addEventListener('click', () =>
    downloadCsvFile(LEAD_IMPORT_HEADERS, LEAD_IMPORT_SAMPLE_ROW, 'Template_Lead_Register.csv')
  );
  $('#dl-disc-xlsx').addEventListener('click', () =>
    downloadSpreadsheetTemplateXlsx(DISC_IMPORT_HEADERS, DISC_IMPORT_SAMPLE_ROW, 'DISC Assessment', 'Template_DISC_Assessment.xlsx')
  );
  $('#dl-disc-csv').addEventListener('click', () =>
    downloadCsvFile(DISC_IMPORT_HEADERS, DISC_IMPORT_SAMPLE_ROW, 'Template_DISC_Assessment.csv')
  );

  let parsedCandidates = [];
  const candFile = $('#import-cand-file');
  const candSubmit = $('#import-cand-submit');
  const candPreview = $('#import-cand-preview');
  const candWarn = $('#import-cand-warn');
  const candError = $('#import-cand-error');

  candFile.addEventListener('change', async () => {
    parsedCandidates = [];
    candSubmit.disabled = true;
    candWarn.textContent = '';
    candError.textContent = '';
    candPreview.classList.add('hidden');
    const file = candFile.files?.[0];
    if (!file) return;
    try {
      const raw = await readSpreadsheetFileObjects(file);
      const { rows, errors } = parseCandidateImportRows(raw);
      if (!rows.length) {
        candError.textContent = errors.length ? errors.slice(0, 3).join(' ') : 'Tidak ada baris kandidat yang valid.';
        return;
      }
      if (errors.length) {
        candWarn.textContent = `${errors.length} baris dilewati saat membaca file (${errors.slice(0, 2).join('; ')}).`;
      }
      parsedCandidates = rows;
      candSubmit.disabled = false;
      candPreview.classList.remove('hidden');
      candPreview.innerHTML = `<b>${rows.length} candidate row(s) ready</b><div style="margin-top:6px;max-height:140px;overflow:auto">${rows.slice(0, 8).map(r => `<div>• <b>${esc(r.full_name)}</b> (${esc(r.nik)}) — ${esc(r.position)}</div>`).join('')}${rows.length > 8 ? `<div>… and ${rows.length - 8} more</div>` : ''}</div>`;
    } catch (err) {
      candError.textContent = formatAppError(err, 'Gagal membaca file Candidate List.');
    }
  });

  candSubmit.addEventListener('click', async () => {
    if (!parsedCandidates.length) return;
    candSubmit.disabled = true;
    candSubmit.textContent = 'Importing…';
    candWarn.textContent = '';
    candError.textContent = '';
    try {
      const existingKeys = new Set(applicants.map(a => `${String(a.nik || '').trim()}|${String(a.position || '').trim().toLowerCase()}`));
      const toInsert = parsedCandidates.filter(r => !existingKeys.has(`${r.nik}|${r.position.toLowerCase()}`));
      const skipped = parsedCandidates.length - toInsert.length;

      if (toInsert.length) {
        if (isDemoMode || !supabase) {
          const nowIso = new Date().toISOString();
          const newRows = toInsert.map((r, idx) => ({
            id: `app-imp-${Date.now()}-${idx}`,
            ...r,
            disc_submissions: [],
            created_at: r.created_at || nowIso
          }));
          applicants = [...newRows, ...applicants];
          bumpDataRevision();
        } else {
          for (let i = 0; i < toInsert.length; i += 100) {
            const batch = toInsert.slice(i, i + 100);
            const { error } = await supabase.from('applicants').insert(batch);
            if (error) throw error;
          }
          await invalidateDataCache();
          await fetchAndCacheFreshSnapshot();
        }
      }
      parsedCandidates = [];
      candFile.value = '';
      candPreview.classList.add('hidden');
      if (skipped) {
        candWarn.textContent = `${skipped} data duplikat (NIK & posisi sudah ada) dilewati.`;
      }
      say(`Imported ${toInsert.length} candidate(s)${skipped ? ` (${skipped} duplicate skipped)` : ''}.`);
    } catch (err) {
      candError.textContent = formatAppError(err, 'Gagal mengimport data kandidat.');
    } finally {
      candSubmit.disabled = true;
      candSubmit.textContent = 'Import Candidates';
    }
  });

  let parsedLeads = [];
  const leadFile = $('#import-lead-file');
  const leadSubmit = $('#import-lead-submit');
  const leadPreview = $('#import-lead-preview');
  const leadWarn = $('#import-lead-warn');
  const leadError = $('#import-lead-error');

  leadFile.addEventListener('change', async () => {
    parsedLeads = [];
    leadSubmit.disabled = true;
    leadWarn.textContent = '';
    leadError.textContent = '';
    leadPreview.classList.add('hidden');
    const file = leadFile.files?.[0];
    if (!file) return;
    try {
      const raw = await readSpreadsheetFileObjects(file);
      const { rows, errors } = parseLeadImportRows(raw);
      if (!rows.length) {
        leadError.textContent = errors.length ? errors.slice(0, 3).join(' ') : 'Tidak ada baris Lead Register yang valid.';
        return;
      }
      if (errors.length) {
        leadWarn.textContent = `${errors.length} baris dilewati saat membaca file (${errors.slice(0, 2).join('; ')}).`;
      }
      parsedLeads = rows;
      leadSubmit.disabled = false;
      leadPreview.classList.remove('hidden');
      leadPreview.innerHTML = `<b>${rows.length} lead row(s) ready</b><div style="margin-top:6px;max-height:140px;overflow:auto">${rows.slice(0, 8).map(r => `<div>• <b>${esc(r.full_name)}</b> — ${esc(r.position)} (${esc(r.source)})</div>`).join('')}${rows.length > 8 ? `<div>… and ${rows.length - 8} more</div>` : ''}</div>`;
    } catch (err) {
      leadError.textContent = formatAppError(err, 'Gagal membaca file Lead Register.');
    }
  });

  leadSubmit.addEventListener('click', async () => {
    if (!parsedLeads.length) return;
    leadSubmit.disabled = true;
    leadSubmit.textContent = 'Importing…';
    leadWarn.textContent = '';
    leadError.textContent = '';
    try {
      if (isDemoMode || !supabase) {
        const nowIso = new Date().toISOString();
        const newRows = parsedLeads.map((r, idx) => ({
          id: `lead-imp-${Date.now()}-${idx}`,
          ...r,
          created_at: nowIso
        }));
        stage1Leads = [...newRows, ...stage1Leads];
        bumpDataRevision();
      } else {
        for (let i = 0; i < parsedLeads.length; i += 100) {
          const batch = parsedLeads.slice(i, i + 100);
          const { error } = await supabase.from('candidate_stage1_applications').insert(batch);
          if (error) throw error;
        }
        await invalidateDataCache();
        await fetchAndCacheFreshSnapshot();
      }
      const importedCount = parsedLeads.length;
      parsedLeads = [];
      leadFile.value = '';
      leadPreview.classList.add('hidden');
      say(`Imported ${importedCount} lead record(s) into Lead Register.`);
    } catch (err) {
      leadError.textContent = formatAppError(err, 'Gagal mengimport Lead Register.');
    } finally {
      leadSubmit.disabled = true;
      leadSubmit.textContent = 'Import Leads';
    }
  });

  let parsedDiscRows = [];
  const discFile = $('#import-disc-file');
  const discSubmit = $('#import-disc-submit');
  const discPreview = $('#import-disc-preview');
  const discWarn = $('#import-disc-warn');
  const discError = $('#import-disc-error');

  discFile.addEventListener('change', async () => {
    parsedDiscRows = [];
    discSubmit.disabled = true;
    discWarn.textContent = '';
    discError.textContent = '';
    discPreview.classList.add('hidden');
    const file = discFile.files?.[0];
    if (!file) return;
    try {
      const raw = await readSpreadsheetFileObjects(file);
      const { rows, errors } = parseDiscImportRows(raw);
      if (!rows.length) {
        discError.textContent = errors.length ? errors.slice(0, 3).join(' ') : 'Tidak ada baris DISC assessment yang valid.';
        return;
      }
      if (errors.length) {
        discWarn.textContent = `${errors.length} baris dilewati saat membaca file (${errors.slice(0, 2).join('; ')}).`;
      }
      parsedDiscRows = rows;
      discSubmit.disabled = false;
      discPreview.classList.remove('hidden');
      discPreview.innerHTML = `<b>${rows.length} DISC row(s) ready</b><div style="margin-top:6px;max-height:140px;overflow:auto">${rows.slice(0, 8).map(r => {
        const matched = applicants.find(a => String(a.nik || '').replace(/\D/g, '') === r.nik);
        return `<div>• <b>${esc(matched?.full_name || r.full_name || r.nik)}</b> (${esc(r.nik)}) — Dominant ${esc(r.result?.hurufDominan || '-')} ${matched ? '<span class="status-pill green">Matched</span>' : '<span class="status-pill gold">NIK not found</span>'}</div>`;
      }).join('')}${rows.length > 8 ? `<div>… and ${rows.length - 8} more</div>` : ''}</div>`;
    } catch (err) {
      discError.textContent = formatAppError(err, 'Gagal membaca file DISC assessment.');
    }
  });

  discSubmit.addEventListener('click', async () => {
    if (!parsedDiscRows.length) return;
    discSubmit.disabled = true;
    discSubmit.textContent = 'Importing…';
    discWarn.textContent = '';
    discError.textContent = '';
    try {
      const appByNik = new Map();
      applicants.forEach(a => {
        const digits = String(a.nik || '').replace(/\D/g, '');
        if (digits && !appByNik.has(digits)) appByNik.set(digits, a);
      });

      const unmatched = [];
      const matchedPairs = [];
      const nowIso = new Date().toISOString();

      parsedDiscRows.forEach(row => {
        const matchedApp = appByNik.get(row.nik);
        if (!matchedApp) {
          unmatched.push(row.nik);
          return;
        }
        matchedPairs.push({ row, app: matchedApp });
      });

      if (!matchedPairs.length) {
        throw new Error('Tidak ada NIK yang cocok dengan kandidat di Candidate List.');
      }

      if (isDemoMode || !supabase) {
        const pairByAppId = new Map(matchedPairs.map(p => [p.app.id, p.row]));
        applicants = applicants.map(a => {
          const imported = pairByAppId.get(a.id);
          if (!imported) return a;
          return {
            ...a,
            stage: a.stage === 'application_submitted' ? 'disc_completed' : a.stage,
            disc_submissions: [{
              id: `disc-imp-${Date.now()}`,
              applicant_id: a.id,
              answers: imported.answers,
              completed_at: imported.completed_at || nowIso
            }]
          };
        });
        bumpDataRevision();
      } else {
        const upsertRows = matchedPairs.map(({ row, app }) => ({
          applicant_id: app.id,
          answers: row.answers,
          completed_at: row.completed_at || nowIso
        }));
        for (let i = 0; i < upsertRows.length; i += 100) {
          const batch = upsertRows.slice(i, i + 100);
          const { error } = await supabase.from('disc_submissions').upsert(batch, { onConflict: 'applicant_id' });
          if (error) throw error;
        }
        const promoteIds = matchedPairs
          .map(p => p.app)
          .filter(a => a.stage === 'application_submitted')
          .map(a => a.id);
        if (promoteIds.length) {
          await supabase.from('applicants')
            .update({ stage: 'disc_completed', updated_at: nowIso })
            .in('id', promoteIds);
        }
        await invalidateDataCache();
        await fetchAndCacheFreshSnapshot();
      }

      const importedCount = matchedPairs.length;
      parsedDiscRows = [];
      discFile.value = '';
      discPreview.classList.add('hidden');
      if (unmatched.length) {
        discWarn.textContent = `${unmatched.length} NIK belum terdaftar di Candidate List dilewati: ${unmatched.slice(0, 4).join(', ')}${unmatched.length > 4 ? '…' : ''}`;
      }
      say(`Imported ${importedCount} DISC assessment(s)${unmatched.length ? ` (${unmatched.length} unmatched NIK skipped)` : ''}.`);
    } catch (err) {
      discError.textContent = formatAppError(err, 'Gagal mengimport hasil DISC assessment.');
    } finally {
      discSubmit.disabled = true;
      discSubmit.textContent = 'Import DISC Results';
    }
  });

  // ---- Card 4: ATK Master Item & Stock Awal Import ----
  const resolvedOpsCtx = opsCtx || {
    isDemoMode,
    supabase,
    profile: currentAdminProfile,
    getEmployees: () => employees
  };

  $('#dl-atk-master-xlsx').addEventListener('click', () =>
    downloadSpreadsheetTemplateXlsx(STATIONERY_MASTER_IMPORT_HEADERS, STATIONERY_MASTER_SAMPLE_ROW, 'Master ATK', 'Template_ATK_Master_Item.xlsx')
  );
  $('#dl-atk-master-csv').addEventListener('click', () =>
    downloadCsvFile(STATIONERY_MASTER_IMPORT_HEADERS, STATIONERY_MASTER_SAMPLE_ROW, 'Template_ATK_Master_Item.csv')
  );

  let rawAtkMasterRows = [];
  const atkMasterFile = $('#import-atk-master-file');
  const atkMasterSubmit = $('#import-atk-master-submit');
  const atkMasterPreview = $('#import-atk-master-preview');
  const atkMasterResult = $('#import-atk-master-result');
  const atkMasterWarn = $('#import-atk-master-warn');
  const atkMasterError = $('#import-atk-master-error');
  const atkMasterReplace = $('#import-atk-master-replace');

  atkMasterFile.addEventListener('change', async () => {
    rawAtkMasterRows = [];
    atkMasterSubmit.disabled = true;
    atkMasterWarn.textContent = '';
    atkMasterError.textContent = '';
    atkMasterPreview.classList.add('hidden');
    atkMasterResult.classList.add('hidden');
    const file = atkMasterFile.files?.[0];
    if (!file) return;
    try {
      const raw = await readSpreadsheetFileObjects(file);
      const { rows, errors } = parseStationeryMasterImportRows(raw);
      if (!rows.length) {
        atkMasterError.textContent = errors.length ? errors.slice(0, 3).join(' ') : 'Tidak ada baris Master Item ATK yang valid.';
        return;
      }
      if (errors.length) {
        atkMasterWarn.textContent = `${errors.length} baris dilewati saat membaca file (${errors.slice(0, 2).join('; ')}).`;
      }
      rawAtkMasterRows = raw;
      atkMasterSubmit.disabled = false;
      atkMasterPreview.classList.remove('hidden');
      atkMasterPreview.innerHTML = `<b>${rows.length} master item ATK siap diimport</b><div style="margin-top:6px;max-height:140px;overflow:auto">${rows.slice(0, 8).map(r => `<div>• <code>${esc(r.raw_code || 'AUTO')}</code> <b>${esc(r.item_name)}</b> — Saldo Awal: ${r.opening_stock} ${esc(r.unit)} · 1 ${esc(r.purchase_unit)} = ${r.conversion_qty || 1} ${esc(r.unit)} · Kapasitas: ${r.warehouse_capacity > 0 ? `${r.warehouse_capacity} ${esc(r.unit)}` : 'Tak Terbatas'}</div>`).join('')}${rows.length > 8 ? `<div>… dan ${rows.length - 8} item lainnya</div>` : ''}</div>`;
    } catch (err) {
      atkMasterError.textContent = formatAppError(err, 'Gagal membaca file Master ATK.');
    }
  });

  atkMasterSubmit.addEventListener('click', async () => {
    if (!rawAtkMasterRows.length) return;
    atkMasterSubmit.disabled = true;
    atkMasterSubmit.textContent = 'Importing…';
    atkMasterWarn.textContent = '';
    atkMasterError.textContent = '';
    atkMasterResult.classList.add('hidden');
    try {
      const mod = await loadOpsViewsModule();
      const res = await mod.importStationeryMasterAction(resolvedOpsCtx, {
        rawRows: rawAtkMasterRows,
        replaceExisting: Boolean(atkMasterReplace?.checked)
      });
      rawAtkMasterRows = [];
      atkMasterFile.value = '';
      atkMasterPreview.classList.add('hidden');
      atkMasterResult.classList.remove('hidden');
      atkMasterResult.innerHTML = `
        <b>Berhasil import ${res.parsedCount} Master Item ATK</b> (${res.insertedCount} baru, ${res.updatedCount} diperbarui).
        <div class="row-actions" style="margin-top:8px">
          <button type="button" class="btn btn-secondary btn-xs" data-jump-view="stationeryMaterials">Buka Material Management →</button>
          <button type="button" class="btn btn-secondary btn-xs" data-jump-view="stationeryStock">Buka Report ATK →</button>
        </div>`;
      atkMasterResult.querySelectorAll('[data-jump-view]').forEach(b => b.addEventListener('click', () => loadView(b.dataset.jumpView)));
      if (res.errors?.length) {
        atkMasterWarn.textContent = `${res.errors.length} baris dilewati (${res.errors.slice(0, 2).join('; ')}).`;
      }
      say(`Master Item ATK berhasil diimport (${res.insertedCount} baru, ${res.updatedCount} diperbarui).`);
    } catch (err) {
      atkMasterError.textContent = formatAppError(err, 'Gagal mengimport Master ATK.');
      atkMasterSubmit.disabled = false;
    } finally {
      if (!rawAtkMasterRows.length) atkMasterSubmit.disabled = true;
      atkMasterSubmit.textContent = 'Import Master ATK';
    }
  });

  // ---- Card 5: ATK Stock Movement Import (Barang Masuk / Keluar) ----
  $('#dl-atk-mv-xlsx').addEventListener('click', () =>
    downloadSpreadsheetTemplateXlsx(STATIONERY_MOVEMENT_IMPORT_HEADERS, STATIONERY_MOVEMENT_SAMPLE_ROWS, 'Stock Movement', 'Template_ATK_Stock_Movement.xlsx')
  );
  $('#dl-atk-mv-csv').addEventListener('click', () =>
    downloadCsvFile(STATIONERY_MOVEMENT_IMPORT_HEADERS, STATIONERY_MOVEMENT_SAMPLE_ROWS, 'Template_ATK_Stock_Movement.csv')
  );

  let rawAtkMvRows = [];
  const atkMvFile = $('#import-atk-mv-file');
  const atkMvSubmit = $('#import-atk-mv-submit');
  const atkMvPreview = $('#import-atk-mv-preview');
  const atkMvResult = $('#import-atk-mv-result');
  const atkMvWarn = $('#import-atk-mv-warn');
  const atkMvError = $('#import-atk-mv-error');
  const atkMvReplace = $('#import-atk-mv-replace');
  const atkMvAutoseed = $('#import-atk-mv-autoseed');

  atkMvFile.addEventListener('change', async () => {
    rawAtkMvRows = [];
    atkMvSubmit.disabled = true;
    atkMvWarn.textContent = '';
    atkMvError.textContent = '';
    atkMvPreview.classList.add('hidden');
    atkMvResult.classList.add('hidden');
    const file = atkMvFile.files?.[0];
    if (!file) return;
    try {
      const raw = await readSpreadsheetFileObjects(file);
      const { rows, errors } = parseStationeryMovementImportRows(raw);
      if (!rows.length) {
        atkMvError.textContent = errors.length ? errors.slice(0, 3).join(' ') : 'Tidak ada baris transaksi Stock Movement yang valid.';
        return;
      }
      if (errors.length) {
        atkMvWarn.textContent = `${errors.length} baris dilewati saat membaca file (${errors.slice(0, 2).join('; ')}).`;
      }
      rawAtkMvRows = raw;
      atkMvSubmit.disabled = false;
      const inRows = rows.filter(r => r.tx_type === 'IN');
      const outRows = rows.filter(r => r.tx_type === 'OUT');
      const totalInQty = inRows.reduce((s, r) => s + r.qty, 0);
      const totalOutQty = outRows.reduce((s, r) => s + r.qty, 0);
      const uniqueItems = new Set(rows.map(r => r.item_name));
      const minDate = formatDmyDash(rows[0]?.tx_date, '-');
      const maxDate = formatDmyDash(rows[rows.length - 1]?.tx_date, '-');

      atkMvPreview.classList.remove('hidden');
      atkMvPreview.innerHTML = `
        <b>${rows.length} transaksi siap diimport</b> (${uniqueItems.size} jenis item · ${esc(minDate)} s/d ${esc(maxDate)})
        <div style="margin-top:4px;font-size:12px">Masuk: <b>${inRows.length}</b> trx (${totalInQty} qty) · Keluar: <b>${outRows.length}</b> trx (${totalOutQty} qty)</div>
        <div style="margin-top:6px;max-height:140px;overflow:auto">${rows.slice(0, 8).map(r => `<div>• ${esc(formatDmyDash(r.tx_date))} · <b>${r.tx_type === 'IN' ? 'Masuk' : 'Keluar'}</b> · ${esc(r.department)} · <b>${esc(r.item_name)}</b> (${r.qty} ${esc(r.unit || '')})</div>`).join('')}${rows.length > 8 ? `<div>… dan ${rows.length - 8} transaksi lainnya</div>` : ''}</div>`;
    } catch (err) {
      atkMvError.textContent = formatAppError(err, 'Gagal membaca file Stock Movement ATK.');
    }
  });

  atkMvSubmit.addEventListener('click', async () => {
    if (!rawAtkMvRows.length) return;
    atkMvSubmit.disabled = true;
    atkMvSubmit.textContent = 'Importing…';
    atkMvWarn.textContent = '';
    atkMvError.textContent = '';
    atkMvResult.classList.add('hidden');
    try {
      const mod = await loadOpsViewsModule();
      const res = await mod.importStationeryMovementsAction(resolvedOpsCtx, {
        rawRows: rawAtkMvRows,
        replaceLedger: Boolean(atkMvReplace?.checked),
        autoSeedOpeningIfShort: Boolean(atkMvAutoseed?.checked ?? true)
      });
      rawAtkMvRows = [];
      atkMvFile.value = '';
      atkMvPreview.classList.add('hidden');
      atkMvResult.classList.remove('hidden');
      atkMvResult.innerHTML = `
        <b>Berhasil import ${res.importedEntries.length} transaksi ATK</b> (${res.createdItemsCount} item baru dibuat${res.autoSeededCount ? `, ${res.autoSeededCount} Stock Awal disesuaikan otomatis` : ''}).
        <div class="row-actions" style="margin-top:8px">
          <button type="button" class="btn btn-secondary btn-xs" data-jump-view="stationeryStock">Buka Report ATK →</button>
          <button type="button" class="btn btn-secondary btn-xs" data-jump-view="stationeryReports">Buka Purchase Plan Suggestion →</button>
          <button type="button" class="btn btn-secondary btn-xs" data-jump-view="stationeryInput">Stock Movement Input →</button>
        </div>`;
      atkMvResult.querySelectorAll('[data-jump-view]').forEach(b => b.addEventListener('click', () => loadView(b.dataset.jumpView)));
      if (res.errors?.length) {
        atkMvWarn.textContent = `${res.errors.length} baris dilewati (${res.errors.slice(0, 2).join('; ')}).`;
      }
      say(`Berhasil import ${res.importedEntries.length} transaksi ATK.`);
    } catch (err) {
      atkMvError.textContent = formatAppError(err, 'Gagal mengimport transaksi Stock Movement ATK.');
      atkMvSubmit.disabled = false;
    } finally {
      if (!rawAtkMvRows.length) atkMvSubmit.disabled = true;
      atkMvSubmit.textContent = 'Import Movement ATK';
    }
  });

  // ---- Card 6: Recruitment /apply Vacancies, Scoring & Branching Import ----
  $('#dl-recruit-xlsx').addEventListener('click', async () => {
    await loadRecruitmentConfig();
    const sheets = buildRecruitmentExportSheets(recruitVacancies, DISTRICTS_BY_CITY);
    await downloadMultiSheetXlsx([
      { name: 'Vacancies', headers: RECRUIT_VACANCY_IMPORT_HEADERS, rows: sheets.vacancyRows },
      { name: 'Questions', headers: RECRUIT_QUESTION_IMPORT_HEADERS, rows: sheets.questionRows },
      { name: 'Ref_Kota_Kecamatan', headers: RECRUIT_CITY_REF_HEADERS, rows: sheets.districtRefRows }
    ], 'Template_Apply_Vacancies_Scoring.xlsx');
  });

  $('#dl-recruit-export-xlsx').addEventListener('click', async () => {
    await loadRecruitmentConfig();
    const sheets = buildRecruitmentExportSheets(recruitVacancies, DISTRICTS_BY_CITY);
    await downloadMultiSheetXlsx([
      { name: 'Vacancies', headers: RECRUIT_VACANCY_IMPORT_HEADERS, rows: sheets.vacancyRows },
      { name: 'Questions', headers: RECRUIT_QUESTION_IMPORT_HEADERS, rows: sheets.questionRows },
      { name: 'Ref_Kota_Kecamatan', headers: RECRUIT_CITY_REF_HEADERS, rows: sheets.districtRefRows }
    ], `Apply_Vacancies_Config_${new Date().toISOString().slice(0, 10)}.xlsx`);
  });

  let parsedRecruitVacancies = [];
  const recFile = $('#import-recruit-file');
  const recSubmit = $('#import-recruit-submit');
  const recPreview = $('#import-recruit-preview');
  const recWarn = $('#import-recruit-warn');
  const recError = $('#import-recruit-error');
  const recReplace = $('#import-recruit-replace');

  recFile.addEventListener('change', async () => {
    parsedRecruitVacancies = [];
    recSubmit.disabled = true;
    recWarn.textContent = '';
    recError.textContent = '';
    recPreview.classList.add('hidden');
    const file = recFile.files?.[0];
    if (!file) return;
    try {
      await loadRecruitmentConfig();
      const { sheetsByName, firstSheetRows } = await readSpreadsheetWorkbookSheets(file);
      const sheetNames = Object.keys(sheetsByName);
      const vacKey = sheetNames.find(n => /^vacanc/i.test(n)) || sheetNames[0];
      const qKey = sheetNames.find(n => /^question|^pertanyaan/i.test(n));
      const { vacancies, errors, warnings } = parseRecruitmentImportRows(
        sheetsByName[vacKey] || firstSheetRows,
        qKey ? sheetsByName[qKey] : [],
        recruitVacancies
      );
      if (!vacancies.length) {
        recError.textContent = errors.length ? errors.slice(0, 3).join(' ') : 'Tidak ada lowongan yang valid dalam file.';
        return;
      }
      const notes = [...(errors || []), ...(warnings || [])];
      if (notes.length) {
        recWarn.textContent = `${notes.length} catatan: ${notes.slice(0, 2).join('; ')}`;
      }
      parsedRecruitVacancies = vacancies;
      recSubmit.disabled = false;
      recPreview.classList.remove('hidden');
      recPreview.innerHTML = `<b>${vacancies.length} posisi /apply siap diimport</b><div style="margin-top:6px;max-height:140px;overflow:auto">${vacancies.map(v => `<div>• <b>${esc(v.name)}</b> — ${v.primaryDistricts.length} lokasi utama · ${v.questions.length} pertanyaan (Max ${calculateVacancyMaxScore(v)} pts)</div>`).join('')}</div>`;
    } catch (err) {
      recError.textContent = formatAppError(err, 'Gagal membaca file konfigurasi /apply.');
    }
  });

  recSubmit.addEventListener('click', async () => {
    if (!parsedRecruitVacancies.length) return;
    recSubmit.disabled = true;
    recSubmit.textContent = 'Importing…';
    recWarn.textContent = '';
    recError.textContent = '';
    try {
      await loadRecruitmentConfig();
      const replaceAll = Boolean(recReplace?.checked);
      let nextList;
      if (replaceAll) {
        nextList = parsedRecruitVacancies;
      } else {
        const byName = new Map(recruitVacancies.map(v => [v.name.toLowerCase(), v]));
        parsedRecruitVacancies.forEach(v => byName.set(v.name.toLowerCase(), v));
        nextList = [...byName.values()];
      }
      await persistRecruitVacancies(nextList);
      const count = parsedRecruitVacancies.length;
      parsedRecruitVacancies = [];
      recFile.value = '';
      recPreview.classList.add('hidden');
      say(`Berhasil import ${count} posisi /apply ke Recruitment Settings.`);
    } catch (err) {
      recError.textContent = formatAppError(err, 'Gagal mengimport konfigurasi /apply.');
      recSubmit.disabled = false;
    } finally {
      if (!parsedRecruitVacancies.length) recSubmit.disabled = true;
      recSubmit.textContent = 'Import Vacancies';
    }
  });

  // ---- Card 7: Driver Manual Schedule Import ----
  $('#dl-ds-xlsx').addEventListener('click', async () => {
    const mod = await loadOpsViewsModule();
    await mod.exportDriverScheduleTemplateXlsx(resolvedOpsCtx);
    say('Downloaded Template_Jadwal_Driver.xlsx.');
  });
  $('#dl-ds-csv').addEventListener('click', () =>
    downloadCsvFile(DRIVER_SCHEDULE_IMPORT_HEADERS, DRIVER_SCHEDULE_IMPORT_SAMPLE_ROWS, 'Template_Jadwal_Driver.csv')
  );

  let rawDsRows = [];
  const dsFile = $('#import-ds-file');
  const dsSubmit = $('#import-ds-submit');
  const dsPreview = $('#import-ds-preview');
  const dsResult = $('#import-ds-result');
  const dsWarn = $('#import-ds-warn');
  const dsError = $('#import-ds-error');
  const dsReplace = $('#import-ds-replace');

  dsFile.addEventListener('change', async () => {
    rawDsRows = [];
    dsSubmit.disabled = true;
    dsWarn.textContent = '';
    dsError.textContent = '';
    dsPreview.classList.add('hidden');
    dsResult.classList.add('hidden');
    const file = dsFile.files?.[0];
    if (!file) return;
    try {
      const mod = await loadOpsViewsModule();
      const opsSettings = mod.getCachedOpsSettings ? mod.getCachedOpsSettings(resolvedOpsCtx) : {};
      const { sheetsByName, firstSheetRows } = await readSpreadsheetWorkbookSheets(file);
      const sheetNames = Object.keys(sheetsByName);
      const dsKey = sheetNames.find(n => /^jadwal|^driver_sched|^schedule/i.test(n)) || sheetNames[0];
      const raw = sheetsByName[dsKey] || firstSheetRows;
      const { rows: schedules, errors, warnings, conflicts } = parseDriverScheduleImportRows(raw, employees, opsSettings);
      if (!schedules.length) {
        dsError.textContent = errors.length ? errors.slice(0, 3).join(' ') : 'Tidak ada jadwal driver yang valid.';
        return;
      }
      if (conflicts?.length) {
        dsError.textContent = conflicts[0]?.message || 'Terdapat bentrok jam pada file jadwal driver.';
        return;
      }
      const notes = [...errors, ...warnings];
      if (notes.length) {
        dsWarn.textContent = `${notes.length} catatan: ${notes.slice(0, 2).join('; ')}`;
      }
      rawDsRows = raw;
      dsSubmit.disabled = false;
      dsPreview.classList.remove('hidden');
      dsPreview.innerHTML = `<b>${schedules.length} jadwal driver siap diimport</b><div style="margin-top:6px;max-height:140px;overflow:auto">${schedules.slice(0, 8).map(s => `<div>• ${esc(formatDmyDash(s.work_date))} · <b>${esc(s.driver_name)}</b> (${esc(s.section)}) · ${(s.activities || []).length} kegiatan</div>`).join('')}${schedules.length > 8 ? `<div>… dan ${schedules.length - 8} jadwal lainnya</div>` : ''}</div>`;
    } catch (err) {
      dsError.textContent = formatAppError(err, 'Gagal membaca file jadwal driver.');
    }
  });

  dsSubmit.addEventListener('click', async () => {
    if (!rawDsRows.length) return;
    dsSubmit.disabled = true;
    dsSubmit.textContent = 'Importing…';
    dsWarn.textContent = '';
    dsError.textContent = '';
    dsResult.classList.add('hidden');
    try {
      const mod = await loadOpsViewsModule();
      const res = await mod.importDriverScheduleAction(resolvedOpsCtx, {
        rawRows: rawDsRows,
        replaceExisting: Boolean(dsReplace?.checked)
      });
      rawDsRows = [];
      dsFile.value = '';
      dsPreview.classList.add('hidden');
      dsResult.classList.remove('hidden');
      dsResult.innerHTML = `
        <b>Berhasil import ${res.importedCount} jadwal driver</b> (${res.activityCount || 0} kegiatan).
        <div class="row-actions" style="margin-top:8px">
          <button type="button" class="btn btn-secondary btn-xs" data-jump-view="attendanceDriverSchedule">Buka Manual Driver Schedules →</button>
          <button type="button" class="btn btn-secondary btn-xs" data-jump-view="attendanceDriverReports">Buka Driver Reports →</button>
        </div>`;
      dsResult.querySelectorAll('[data-jump-view]').forEach(b => b.addEventListener('click', () => loadView(b.dataset.jumpView)));
      if (res.errors?.length || res.warnings?.length) {
        dsWarn.textContent = [...(res.errors || []), ...(res.warnings || [])].slice(0, 2).join('; ');
      }
      say(`Berhasil import ${res.importedCount} jadwal driver.`);
    } catch (err) {
      dsError.textContent = formatAppError(err, 'Gagal mengimport jadwal driver.');
      dsSubmit.disabled = false;
    } finally {
      if (!rawDsRows.length) dsSubmit.disabled = true;
      dsSubmit.textContent = 'Import Jadwal Driver';
    }
  });
}

/* ============================================================================
 * SYSTEM SETTINGS -> RECRUITMENT SETTINGS (/apply & /form Configuration)
 * ============================================================================ */
let recruitActiveTab = 'overview';
let recruitVacancies = normalizeVacancyList(DEFAULT_VACANCIES);
let recruitScoringConfig = normalizeRecruitmentScoringConfig(DEFAULT_RECRUITMENT_SCORING_CONFIG);
let recruitApplySchema = normalizeApplySchema(DEFAULT_APPLY_SCHEMA);
let recruitFormSchema = normalizeStage2Schema(DEFAULT_STAGE2_SCHEMA);
let recruitDraftApply = null;
let recruitDraftForm = null;
let recruitActiveFormSecTab = 'personal';
let recruitSourceFilter = '';
let recruitBrandFilter = 'mitra';
let recruitSearchQuery = '';
let recruitEditingVacancyId = null;
let recruitDraftVacancy = null;
let recruitPickerCityFilter = 'All';
let recruitPickerSearch = '';
let recruitConfigLoaded = false;
let recruitOcrEnabled = false;
let recruitTemplateError = null;
let recruitPermanentMapPins = FALLBACK_PERMANENT_MAP_PINS.map(p => ({ ...p }));
let recruitDraftMapPins = null;

const RECRUIT_Q_TYPE_LABELS = {
  dropdown: 'Dropdown (Choices + Score)',
  radio: 'Radio Choice (Single + Score)',
  checkbox: 'Checkbox (Multi-Select + Score)',
  text: 'Short Text',
  textarea: 'Long Text (Paragraph)',
  number: 'Number'
};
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

function readDemoRecruitmentStore() {
  try {
    const raw = JSON.parse(localStorage.getItem(DEMO_RECRUITMENT_SETTINGS_KEY) || 'null');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function writeDemoRecruitmentStore(patch) {
  const prev = readDemoRecruitmentStore();
  try {
    localStorage.setItem(DEMO_RECRUITMENT_SETTINGS_KEY, JSON.stringify({ ...prev, ...patch }));
  } catch {}
}

function getRecruitApplySources() {
  const srcField = recruitApplySchema.fields.find(f => f.id === 'infoSource');
  return Array.isArray(srcField?.options) && srcField.options.length
    ? srcField.options
    : [...APPLY_INFO_SOURCES];
}

async function loadRecruitmentConfig(force = false) {
  if (recruitConfigLoaded && !force) return;
  if (isDemoMode || !supabase) {
    const stored = readDemoRecruitmentStore();
    recruitVacancies = normalizeVacancyList(Array.isArray(stored.job_vacancies_config) && stored.job_vacancies_config.length ? stored.job_vacancies_config : DEFAULT_VACANCIES);
    recruitScoringConfig = normalizeRecruitmentScoringConfig(stored.recruitment_scoring_config || DEFAULT_RECRUITMENT_SCORING_CONFIG);
    recruitApplySchema = normalizeApplySchema(stored.apply_form_schema || DEFAULT_APPLY_SCHEMA);
    const demoForm = stored.stage2_form_schema || (Array.isArray(stored.application_positions) && stored.application_positions.length
      ? { ...structuredClone(DEFAULT_STAGE2_SCHEMA), positions: stored.application_positions }
      : DEFAULT_STAGE2_SCHEMA);
    recruitFormSchema = normalizeStage2Schema(demoForm);
    recruitDraftApply = structuredClone(recruitApplySchema);
    recruitDraftForm = structuredClone(recruitFormSchema);
    recruitOcrEnabled = stored.ktp_ocr_enabled === true;
    recruitPermanentMapPins = stored.leads_map_permanent_pins === undefined
      ? FALLBACK_PERMANENT_MAP_PINS.map(p => ({ ...p }))
      : (leadMapModRef ? leadMapModRef.resolvePermanentMapPins(stored.leads_map_permanent_pins) : (Array.isArray(stored.leads_map_permanent_pins) ? stored.leads_map_permanent_pins : FALLBACK_PERMANENT_MAP_PINS.map(p => ({ ...p }))));
    recruitDraftMapPins = structuredClone(recruitPermanentMapPins);
    printTemplates = [];
    recruitTemplateError = null;
    recruitConfigLoaded = true;
    recruitConfigRevision += 1;
    return;
  }

  const [{ data, error }, tplErr] = await Promise.all([
    supabase
      .from('portal_settings')
      .select('key,value')
      .in('key', ['job_vacancies_config', 'recruitment_scoring_config', 'apply_form_schema', 'stage2_form_schema', 'application_positions', 'ktp_ocr_enabled', 'leads_map_permanent_pins']),
    loadPrintTemplates().catch(err => err)
  ]);
  if (error) throw error;

  const settingsMap = Object.fromEntries((data || []).map(row => [row.key, row.value]));
  const sbVacancies = Array.isArray(settingsMap.job_vacancies_config) ? settingsMap.job_vacancies_config : [];
  recruitVacancies = normalizeVacancyList(sbVacancies.length ? sbVacancies : DEFAULT_VACANCIES);
  recruitScoringConfig = normalizeRecruitmentScoringConfig(settingsMap.recruitment_scoring_config || DEFAULT_RECRUITMENT_SCORING_CONFIG);
  recruitApplySchema = normalizeApplySchema(settingsMap.apply_form_schema || DEFAULT_APPLY_SCHEMA);

  const sbFormPositions = Array.isArray(settingsMap.application_positions)
    ? settingsMap.application_positions.filter(v => typeof v === 'string' && v.trim()).map(v => v.trim())
    : [];
  let baseForm = settingsMap.stage2_form_schema || structuredClone(DEFAULT_STAGE2_SCHEMA);
  if (!settingsMap.stage2_form_schema && sbFormPositions.length) {
    baseForm = { ...baseForm, positions: sbFormPositions };
  }
  recruitFormSchema = normalizeStage2Schema(baseForm);
  recruitDraftApply = structuredClone(recruitApplySchema);
  recruitDraftForm = structuredClone(recruitFormSchema);
  recruitOcrEnabled = settingsMap.ktp_ocr_enabled === true;
  recruitPermanentMapPins = settingsMap.leads_map_permanent_pins === undefined
    ? FALLBACK_PERMANENT_MAP_PINS.map(p => ({ ...p }))
    : (leadMapModRef ? leadMapModRef.resolvePermanentMapPins(settingsMap.leads_map_permanent_pins) : (Array.isArray(settingsMap.leads_map_permanent_pins) ? settingsMap.leads_map_permanent_pins : FALLBACK_PERMANENT_MAP_PINS.map(p => ({ ...p }))));
  recruitDraftMapPins = structuredClone(recruitPermanentMapPins);
  recruitTemplateError = tplErr || null;
  recruitConfigLoaded = true;
  recruitConfigRevision += 1;
}

async function persistRecruitScoringConfig(nextScoring) {
  const clean = normalizeRecruitmentScoringConfig(nextScoring);
  if (isDemoMode || !supabase) {
    writeDemoRecruitmentStore({ recruitment_scoring_config: clean });
  } else {
    const { error } = await savePortalSettingsBatch(supabase, {
      key: 'recruitment_scoring_config',
      value: clean
    });
    if (error) throw error;
  }
  recruitScoringConfig = clean;
  recruitConfigRevision += 1;
  return clean;
}

async function persistRecruitVacancies(nextList) {
  const clean = normalizeVacancyList(nextList);
  if (!clean.length) throw new Error('At least one vacancy is required.');
  if (!extractActivePositionNames(clean).length) {
    throw new Error('At least one vacancy must stay Active for /apply.');
  }
  if (isDemoMode || !supabase) {
    writeDemoRecruitmentStore({ job_vacancies_config: clean });
  } else {
    const { error } = await savePortalSettingsBatch(supabase, {
      key: 'job_vacancies_config',
      value: clean
    });
    if (error) throw error;
  }
  recruitVacancies = clean;
  recruitConfigRevision += 1;
}

async function persistRecruitApplySchema(nextSchema) {
  const clean = normalizeApplySchema(nextSchema);
  if (isDemoMode || !supabase) {
    writeDemoRecruitmentStore({ apply_form_schema: clean });
  } else {
    const { error } = await savePortalSettingsBatch(supabase, {
      key: 'apply_form_schema',
      value: clean
    });
    if (error) throw error;
  }
  recruitApplySchema = clean;
  recruitDraftApply = structuredClone(clean);
  recruitConfigRevision += 1;
}

async function persistRecruitFormSchema(nextSchema) {
  const clean = normalizeStage2Schema(nextSchema);
  if (!clean.positions.length) throw new Error('At least one /form position option is required.');
  if (!clean.infoSources.length) throw new Error('At least one /form information source is required.');

  if (isDemoMode || !supabase) {
    writeDemoRecruitmentStore({
      application_positions: clean.positions,
      stage2_form_schema: clean
    });
  } else {
    const { error } = await savePortalSettingsBatch(supabase, [
      { key: 'application_positions', value: clean.positions },
      { key: 'stage2_form_schema', value: clean }
    ]);
    if (error) throw error;
  }
  recruitFormSchema = clean;
  recruitDraftForm = structuredClone(clean);
  stage2PositionsCache = [...clean.positions];
}

async function persistRecruitPermanentMapPins(nextPins) {
  const { normalizePermanentMapPins } = await loadLeadMapModule();
  const clean = normalizePermanentMapPins(nextPins);
  if (isDemoMode || !supabase) {
    writeDemoRecruitmentStore({ leads_map_permanent_pins: clean });
  } else {
    const { error } = await savePortalSettingsBatch(supabase, {
      key: 'leads_map_permanent_pins',
      value: clean
    });
    if (error) throw error;
  }
  recruitPermanentMapPins = clean;
  recruitDraftMapPins = structuredClone(clean);
  return clean;
}

async function renderRecruitmentSettings(force = false) {
  await loadRecruitmentConfig(force);
  const tabs = [
    { id: 'overview', label: 'Overview & Share Links' },
    { id: 'apply-fields', label: '/apply Fields & Order' },
    { id: 'apply-scoring', label: '/apply Vacancies & Scoring' },
    { id: 'form-fields', label: '/form Fields & Sections' },
    { id: 'map-pins', label: 'Leads Map Pins' }
  ];

  content.innerHTML = `
    <div class="recruit-settings-tabs" role="tablist" aria-label="Recruitment Settings Sections">
      ${tabs.map(t => `<button type="button" class="recruit-tab-btn ${recruitActiveTab === t.id ? 'is-active' : ''}" data-recruit-tab="${esc(t.id)}" role="tab" aria-selected="${recruitActiveTab === t.id}">${esc(t.label)}</button>`).join('')}
    </div>
    <div id="recruit-tab-host"></div>
  `;

  $$('[data-recruit-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      recruitActiveTab = btn.dataset.recruitTab || 'overview';
      $$('[data-recruit-tab]').forEach(t => {
        const active = t.dataset.recruitTab === recruitActiveTab;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', String(active));
      });
      renderRecruitTabBody();
    });
  });

  renderRecruitTabBody();
}

function renderRecruitTabBody() {
  const host = $('#recruit-tab-host');
  if (!host) return;
  if (recruitActiveTab === 'apply-fields') renderRecruitApplyFieldsTab(host);
  else if (recruitActiveTab === 'apply-scoring') renderRecruitVacanciesTab(host);
  else if (recruitActiveTab === 'form-fields') renderRecruitFormFieldsTab(host);
  else if (recruitActiveTab === 'map-pins') void renderRecruitMapPinsTab(host);
  else renderRecruitOverviewTab(host);
}

function renderRecruitOverviewTab(host) {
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
  const sources = getRecruitApplySources();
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
    recruitActiveTab = 'map-pins';
    renderRecruitmentSettings(false);
  });
  $('#recruit-goto-scoring', host)?.addEventListener('click', () => {
    recruitActiveTab = 'apply-scoring';
    renderRecruitmentSettings(false);
  });
  $('#recruit-goto-form', host)?.addEventListener('click', () => {
    recruitActiveTab = 'form-fields';
    renderRecruitmentSettings(false);
  });
  $('#dash-brand-filter', host)?.addEventListener('change', event => {
    recruitBrandFilter = event.target.value === 'reholz' ? 'reholz' : 'mitra';
    renderRecruitOverviewTab(host);
  });
  $('#dash-source-filter', host)?.addEventListener('change', event => {
    recruitSourceFilter = event.target.value;
    renderRecruitOverviewTab(host);
  });
  $('#dash-copy-form-link', host)?.addEventListener('click', async () => {
    try {
      await copyToClipboard(formShareUrl);
      say(`${isReholz ? '/reholz/form' : '/form'} link copied to clipboard.`);
    } catch {
      say('Failed to copy link.');
    }
  });
  $('#dash-copy-disc-link', host)?.addEventListener('click', async () => {
    try {
      await copyToClipboard(discBaseUrl);
      say(`${isReholz ? '/reholz/disc' : '/disc'} link copied to clipboard.`);
    } catch {
      say('Failed to copy link.');
    }
  });
  $$('[data-dash-copy]', host).forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        await copyToClipboard(btn.dataset.dashCopy || '');
        say('Vacancy share link copied.');
      } catch {
        say('Failed to copy link.');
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

function renderRecruitApplyFieldsTab(host) {
  if (!recruitDraftApply) recruitDraftApply = structuredClone(recruitApplySchema);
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
      renderRecruitApplyFieldsTab(host);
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
      renderRecruitApplyFieldsTab(host);
      return;
    }
    if (btn.hasAttribute('data-apply-del') && idx >= 0) {
      syncRecruitApplyDraftFromDom(host);
      recruitDraftApply.fields.splice(idx, 1);
      renderRecruitApplyFieldsTab(host);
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
      renderRecruitApplyFieldsTab(host);
      return;
    }
    if (btn.dataset.applyDelOpt !== undefined && idx >= 0) {
      syncRecruitApplyDraftFromDom(host);
      recruitDraftApply.fields[idx].options.splice(Number(btn.dataset.applyDelOpt), 1);
      renderRecruitApplyFieldsTab(host);
      return;
    }
    if (btn.id === 'apply-add-custom') {
      syncRecruitApplyDraftFromDom(host);
      const labelInput = $('#apply-new-label', root);
      const typeSelect = $('#apply-new-type', root);
      const label = labelInput.value.trim();
      if (!label) {
        say('Enter a field label first.');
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
      renderRecruitApplyFieldsTab(host);
      return;
    }
    if (btn.id === 'apply-reset-btn') {
      recruitDraftApply = normalizeApplySchema(DEFAULT_APPLY_SCHEMA);
      renderRecruitApplyFieldsTab(host);
      say('Reset /apply draft to defaults (unsaved).');
      return;
    }
    if (btn.id === 'apply-save-btn') {
      syncRecruitApplyDraftFromDom(host);
      btn.disabled = true;
      btn.textContent = 'Saving…';
      try {
        await persistRecruitApplySchema(recruitDraftApply);
        renderRecruitApplyFieldsTab(host);
        say('/apply field configuration saved.');
      } catch (error) {
        say(formatAppError(error, 'Failed to save /apply field configuration.'));
      } finally {
        btn.disabled = false;
        btn.textContent = 'Save Changes';
      }
    }
  });
}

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

function renderRecruitVacanciesTab(host) {
  const activeCount = recruitVacancies.filter(v => v.active !== false).length;
  const gModeLabel = recruitScoringConfig.scoringMode === 'points' ? 'pts' : '%';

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
    if (action === 'edit') openRecruitVacancyModal(id, host);
    else if (action === 'duplicate') duplicateRecruitVacancy(id, host);
    else if (action === 'delete') deleteRecruitVacancy(id, host);
    else if (action === 'share') openRecruitShareModal(id);
  });

  $('#recruit-save-scoring', host).addEventListener('click', async () => {
    try {
      await persistRecruitScoringConfig({
        defaultMinScore: $('#recruit-def-min', host).value,
        scoringMode: $('#recruit-def-mode', host).value,
        requireQualificationForWa: $('#recruit-req-wa', host).checked,
        nonQualifiedMessage: $('#recruit-nonqual-msg', host).value
      });
      renderRecruitVacanciesTab(host);
      say(`Threshold updated: min ${recruitScoringConfig.defaultMinScore}${recruitScoringConfig.scoringMode === 'points' ? ' pts' : '%'}.`);
    } catch (err) {
      say(formatAppError(err, 'Failed to save scoring configuration.'));
    }
  });

  const onVacancySearch = debounce(event => {
    recruitSearchQuery = event.target.value;
    paintVacancyTable();
  }, 120);
  $('#vacancy-search', host).addEventListener('input', onVacancySearch);

  $('#add-vacancy-btn', host).addEventListener('click', () => openRecruitVacancyModal(null, host));

  $('#recruit-dl-template-xlsx', host).addEventListener('click', async () => {
    const sheets = buildRecruitmentExportSheets(recruitVacancies, DISTRICTS_BY_CITY);
    await downloadMultiSheetXlsx([
      { name: 'Vacancies', headers: RECRUIT_VACANCY_IMPORT_HEADERS, rows: sheets.vacancyRows },
      { name: 'Questions', headers: RECRUIT_QUESTION_IMPORT_HEADERS, rows: sheets.questionRows },
      { name: 'Ref_Kota_Kecamatan', headers: RECRUIT_CITY_REF_HEADERS, rows: sheets.districtRefRows }
    ], 'Template_Apply_Vacancies_Scoring.xlsx');
  });

  $('#recruit-export-xlsx', host).addEventListener('click', async () => {
    const sheets = buildRecruitmentExportSheets(recruitVacancies, DISTRICTS_BY_CITY);
    await downloadMultiSheetXlsx([
      { name: 'Vacancies', headers: RECRUIT_VACANCY_IMPORT_HEADERS, rows: sheets.vacancyRows },
      { name: 'Questions', headers: RECRUIT_QUESTION_IMPORT_HEADERS, rows: sheets.questionRows },
      { name: 'Ref_Kota_Kecamatan', headers: RECRUIT_CITY_REF_HEADERS, rows: sheets.districtRefRows }
    ], `Apply_Vacancies_Config_${new Date().toISOString().slice(0, 10)}.xlsx`);
  });

  $('#recruit-quick-import-file', host).addEventListener('change', async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const { sheetsByName, firstSheetRows } = await readSpreadsheetWorkbookSheets(file);
      const sheetNames = Object.keys(sheetsByName);
      const vacKey = sheetNames.find(n => /^vacanc/i.test(n)) || sheetNames[0];
      const qKey = sheetNames.find(n => /^question|^pertanyaan/i.test(n));
      const { vacancies, errors, warnings } = parseRecruitmentImportRows(
        sheetsByName[vacKey] || firstSheetRows,
        qKey ? sheetsByName[qKey] : [],
        recruitVacancies
      );
      if (!vacancies.length) {
        say(errors.length ? errors[0] : 'Tidak ada posisi valid di file Excel.');
        return;
      }
      const byName = new Map(recruitVacancies.map(v => [v.name.toLowerCase(), v]));
      vacancies.forEach(v => byName.set(v.name.toLowerCase(), v));
      await persistRecruitVacancies([...byName.values()]);
      renderRecruitVacanciesTab(host);
      const notes = [...(errors || []), ...(warnings || [])];
      say(`Berhasil import ${vacancies.length} posisi dari Excel${notes.length ? ` (${notes.length} catatan)` : ''}.`);
    } catch (err) {
      say(formatAppError(err, 'Gagal mengimport Excel konfigurasi /apply.'));
    } finally {
      event.target.value = '';
    }
  });
}

async function duplicateRecruitVacancy(id, host) {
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
    await persistRecruitVacancies([...recruitVacancies, copy]);
    renderRecruitVacanciesTab(host);
    say(`Vacancy "${copy.name}" created.`);
  } catch (error) {
    say(formatAppError(error, 'Failed to duplicate vacancy.'));
  }
}

async function deleteRecruitVacancy(id, host) {
  const target = recruitVacancies.find(v => v.id === id);
  if (!target) return;
  if (recruitVacancies.length <= 1) {
    say('At least one vacancy must remain configured.');
    return;
  }
  const remaining = recruitVacancies.filter(v => v.id !== id);
  if (!extractActivePositionNames(remaining).length) {
    say('Cannot delete the only Active vacancy.');
    return;
  }
  const { openConfirmDialog } = await loadAdminModalsModule();
  const ok = await openConfirmDialog({
    title: 'Delete Vacancy',
    message: `Remove "${target.name}" from /apply vacancy list and scoring rules?`,
    confirmLabel: 'Delete',
    danger: true
  });
  if (!ok) return;
  try {
    await persistRecruitVacancies(remaining);
    renderRecruitVacanciesTab(host);
    say(`Vacancy "${target.name}" deleted.`);
  } catch (error) {
    say(formatAppError(error, 'Failed to delete vacancy.'));
  }
}

let cachedCatalogDistrictTokens = null;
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

function openRecruitVacancyModal(id, host) {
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
    bindSafeModalClose(backdrop, closeModal);

    // Delegated location score listeners -> O(1) max badge refresh
    $('#v-primary-score', backdrop).addEventListener('input', () => updateVacancyModalMaxScoreBadge(backdrop));
    $('#v-other-score', backdrop).addEventListener('input', () => updateVacancyModalMaxScoreBadge(backdrop));

    // Delegated district picker events (zero 154x listener loops)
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

    // Single delegated controller on #q-builder-list (zero per-row listener loops, O(1) typing)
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
      await persistRecruitVacancies(nextList);
      backdrop.classList.add('hidden');
      recruitEditingVacancyId = null;
      recruitDraftVacancy = null;
      renderRecruitVacanciesTab(host);
      say(`Vacancy "${normalized.name}" saved.`);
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

function openRecruitShareModal(id) {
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
    bindSafeModalClose(backdrop, closeModal);
  }

  const brandSelect = $('#share-brand', backdrop);
  const sourceSelect = $('#share-source', backdrop);
  const sources = getRecruitApplySources();

  if (brandSelect) brandSelect.value = recruitBrandFilter === 'reholz' ? 'reholz' : 'mitra';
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
      say('Vacancy share link copied.');
    } catch {
      say('Failed to copy link.');
    }
  };

  backdrop.classList.remove('hidden');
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

function renderRecruitFormFieldsTab(host) {
  if (!recruitDraftForm) recruitDraftForm = structuredClone(recruitFormSchema);
  if (!STAGE2_SECTION_META.some(m => m.id === recruitActiveFormSecTab)) {
    recruitActiveFormSecTab = 'personal';
  }
  const activeMeta = STAGE2_SECTION_META.find(m => m.id === recruitActiveFormSecTab);
  const currentSec = recruitDraftForm.sections[recruitActiveFormSecTab] || { title: activeMeta.defaultTitle, enabled: true, fields: [] };
  const mandatorySec = MANDATORY_STAGE2_SECTIONS.has(recruitActiveFormSecTab);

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
        ${templateManagerHtml(recruitTemplateError)}
      </div>
    </div>
  `;

  const root = $('#form-tab-root', host);
  if (!root) return;

  $('#ocr-feature-toggle', root)?.addEventListener('change', async event => {
    const value = event.target.checked;
    const labelEl = $('#ocr-feature-label', root);
    if (isDemoMode || !supabase) {
      recruitOcrEnabled = value;
      writeDemoRecruitmentStore({ ktp_ocr_enabled: value });
      if (labelEl) labelEl.textContent = value ? 'Enabled' : 'Disabled';
      say(value ? 'OCR enabled.' : 'OCR disabled.');
      return;
    }
    const { error: upsertErr } = await savePortalSettingsBatch(supabase, { key: 'ktp_ocr_enabled', value });
    if (upsertErr) {
      event.target.checked = !value;
      say(formatAppError(upsertErr, 'Gagal menyimpan pengaturan OCR.'));
      return;
    }
    recruitOcrEnabled = value;
    if (labelEl) labelEl.textContent = value ? 'Enabled' : 'Disabled';
    say(value ? 'OCR enabled.' : 'OCR disabled.');
  });

  bindTemplateManager(Boolean(recruitTemplateError), async () => {
    recruitTemplateError = await loadPrintTemplates().catch(err => err);
    renderRecruitFormFieldsTab(host);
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
      renderRecruitFormFieldsTab(host);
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
      renderRecruitFormFieldsTab(host);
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
        say(`Position "${name}" already exists.`);
        return;
      }
      recruitDraftForm.positions.push(name);
      renderRecruitFormFieldsTab(host);
      return;
    }
    if (btn.id === 'add-form-src-btn') {
      syncRecruitFormDraftFromDom(host);
      const input = $('#new-form-src-input', root);
      const name = input.value.trim();
      if (!name) return;
      if (recruitDraftForm.infoSources.some(s => s.toLowerCase() === name.toLowerCase())) {
        say(`Source "${name}" already exists.`);
        return;
      }
      recruitDraftForm.infoSources.push(name);
      renderRecruitFormFieldsTab(host);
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
      renderRecruitFormFieldsTab(host);
      return;
    }
    if (btn.dataset.posDel) {
      syncRecruitFormDraftFromDom(host);
      const [listName, rawIdx] = btn.dataset.posDel.split(':');
      const idx = Number(rawIdx);
      const arr = recruitDraftForm[listName];
      if (!Array.isArray(arr) || arr.length <= 1) return;
      arr.splice(idx, 1);
      renderRecruitFormFieldsTab(host);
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
      renderRecruitFormFieldsTab(host);
      return;
    }
    if (btn.dataset.f2Tab) {
      syncRecruitFormDraftFromDom(host);
      recruitActiveFormSecTab = btn.dataset.f2Tab;
      renderRecruitFormFieldsTab(host);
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
      renderRecruitFormFieldsTab(host);
      return;
    }
    if (btn.hasAttribute('data-f2-del') && idx >= 0) {
      syncRecruitFormDraftFromDom(host);
      recruitDraftForm.sections[recruitActiveFormSecTab].fields.splice(idx, 1);
      renderRecruitFormFieldsTab(host);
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
      renderRecruitFormFieldsTab(host);
      return;
    }
    if (btn.dataset.f2DelOpt !== undefined && idx >= 0) {
      syncRecruitFormDraftFromDom(host);
      recruitDraftForm.sections[recruitActiveFormSecTab].fields[idx].options.splice(Number(btn.dataset.f2DelOpt), 1);
      renderRecruitFormFieldsTab(host);
      return;
    }
    if (btn.id === 'form-add-custom-field') {
      syncRecruitFormDraftFromDom(host);
      const labelInput = $('#form-new-field-label', root);
      const typeSelect = $('#form-new-field-type', root);
      const label = labelInput.value.trim();
      if (!label) {
        say('Enter a field label first.');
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
      renderRecruitFormFieldsTab(host);
      return;
    }
    if (btn.id === 'form-reset-btn') {
      recruitDraftForm = normalizeStage2Schema(DEFAULT_STAGE2_SCHEMA);
      renderRecruitFormFieldsTab(host);
      say('Reset /form draft to defaults (unsaved).');
      return;
    }
    if (btn.id === 'form-save-btn') {
      syncRecruitFormDraftFromDom(host);
      btn.disabled = true;
      btn.textContent = 'Saving…';
      try {
        await persistRecruitFormSchema(recruitDraftForm);
        renderRecruitFormFieldsTab(host);
        say('/form schema configuration saved.');
      } catch (error) {
        say(formatAppError(error, 'Failed to save /form schema configuration.'));
      } finally {
        btn.disabled = false;
        btn.textContent = 'Save Changes';
      }
    }
  });
}

async function renderRecruitMapPinsTab(host) {
  const {
    DEFAULT_PERMANENT_MAP_PINS,
    resolvePermanentMapPins,
    formatGeoCoordInput,
    parseGeoCoord
  } = await loadLeadMapModule();
  if (!document.body.contains(host) || recruitActiveTab !== 'map-pins') return;

  if (!Array.isArray(recruitDraftMapPins)) {
    recruitDraftMapPins = resolvePermanentMapPins(recruitPermanentMapPins || DEFAULT_PERMANENT_MAP_PINS);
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
      renderRecruitMapPinsTab(host);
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
      renderRecruitMapPinsTab(host);
      return;
    }

    if (btn.id === 'map-pins-reset-btn') {
      recruitDraftMapPins = DEFAULT_PERMANENT_MAP_PINS.map(pin => ({ ...pin }));
      renderRecruitMapPinsTab(host);
      say('Reset draft pin permanen ke default (Kantor Pasuruan & Kantor Surabaya). Klik Save Changes untuk menyimpan.');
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
          say(`Pin #${i + 1}: Nama Pin / Kantor wajib diisi.`);
          return;
        }
        if (lat === null || lat < -90 || lat > 90) {
          say(`Pin "${name}": Lintang tidak valid (rentang -90 s/d 90, contoh -7,622228).`);
          return;
        }
        if (lng === null || lng < -180 || lng > 180) {
          say(`Pin "${name}": Bujur tidak valid (rentang -180 s/d 180, contoh 112,709341).`);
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
        await persistRecruitPermanentMapPins(validated);
        renderRecruitMapPinsTab(host);
        say('Pin permanen Leads Map berhasil disimpan.');
      } catch (error) {
        say(formatAppError(error, 'Gagal menyimpan pin permanen Leads Map.'));
      } finally {
        btn.disabled = false;
        btn.textContent = 'Save Changes';
      }
    }
  });
}

function readLocalDemoUsers() {
  try {
    const raw = JSON.parse(localStorage.getItem(DEMO_PORTAL_USERS_KEY) || 'null');
    if (Array.isArray(raw) && raw.length) return raw;
  } catch {}
  return [
    { username: 'ST 210608', employee_nik: 'ST 210608', display_name: 'Diana Anita Sari', role: 'Superadmin', last_login: new Date().toISOString(), is_root_admin: true },
    { username: 'ST 250112', employee_nik: 'ST 250112', display_name: 'Hendra Wijaya', role: 'HR Staff', last_login: new Date().toISOString(), is_root_admin: false }
  ];
}

function writeLocalDemoUsers(list = []) {
  try {
    localStorage.setItem(DEMO_PORTAL_USERS_KEY, JSON.stringify(Array.isArray(list) ? list : []));
  } catch {}
}

async function loadUserMenuPermissions(force = false, { backgroundRefresh = false } = {}) {
  if (userMenuPermissionsLoaded && !force) return userMenuPermissions;
  let storedLocal = {};
  let hasStoredLocal = false;
  try {
    const raw = localStorage.getItem(DEMO_USER_MENU_PERMISSIONS_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        storedLocal = normalizeUserMenuPermissions(parsed);
        hasStoredLocal = true;
      }
    }
  } catch {}

  if (isDemoMode || !supabase) {
    userMenuPermissions = storedLocal;
    userMenuPermissionsLoaded = true;
    return userMenuPermissions;
  }

  const refreshFromServer = async () => {
    const { data, error } = await supabase
      .from('portal_settings')
      .select('value')
      .eq('key', USER_MENU_PERMISSIONS_KEY)
      .maybeSingle();
    if (!error && data?.value && typeof data.value === 'object') {
      const normalized = normalizeUserMenuPermissions(data.value);
      const changed = JSON.stringify(normalized) !== JSON.stringify(userMenuPermissions);
      userMenuPermissions = normalized;
      try {
        localStorage.setItem(DEMO_USER_MENU_PERMISSIONS_KEY, JSON.stringify(userMenuPermissions));
      } catch {}
      return changed;
    }
    return false;
  };

  if (!force && hasStoredLocal && backgroundRefresh) {
    userMenuPermissions = storedLocal;
    userMenuPermissionsLoaded = true;
    void refreshFromServer()
      .then(changed => {
        if (changed && currentAdminProfile) applyAdminProfileUi(currentAdminProfile);
      })
      .catch(() => {});
    return userMenuPermissions;
  }

  try {
    const updated = await refreshFromServer();
    if (!updated && !Object.keys(userMenuPermissions).length) {
      userMenuPermissions = storedLocal;
    }
  } catch {
    userMenuPermissions = storedLocal;
  }
  userMenuPermissionsLoaded = true;
  return userMenuPermissions;
}

async function persistUserMenuPermissions(nextMap = {}) {
  const clean = normalizeUserMenuPermissions(nextMap);
  userMenuPermissions = clean;
  userMenuPermissionsLoaded = true;
  try {
    localStorage.setItem(DEMO_USER_MENU_PERMISSIONS_KEY, JSON.stringify(clean));
  } catch {}
  if (isDemoMode || !supabase) return;
  const { error } = await savePortalSettingsBatch(supabase, {
    key: USER_MENU_PERMISSIONS_KEY,
    value: clean
  });
  if (error) throw error;
}

/* ============================================================================
 * USER MANAGEMENT (NIK, Employee Name, Role Superadmin, PIN + Menu Permissions)
 * ============================================================================ */
async function renderUserManagement() {
  const canManageUsers = isRootAdminAccount(currentAdminProfile);
  await loadUserMenuPermissions(true);
  let migrationMissing = false;
  let rows = [];
  if (isDemoMode || !supabase) {
    rows = readLocalDemoUsers();
  } else {
    try {
      const [{ data, error }, empList] = await Promise.all([
        supabase.rpc('list_portal_users'),
        employees.length ? Promise.resolve(employees) : fetchEmployeesSafe().catch(() => [])
      ]);
      if (Array.isArray(empList) && empList.length) employees = empList;
      if (error) {
        if (isMissingSchemaError(error) || String(error.message || '').includes('list_portal_users')) {
          migrationMissing = true;
        } else {
          throw error;
        }
      } else {
        rows = data || [];
      }
    } catch (err) {
      if (isMissingSchemaError(err) || String(err.message || '').includes('list_portal_users')) {
        migrationMissing = true;
      } else {
        throw err;
      }
    }
  }
  portalUsers = rows;

  const migrationNotice = migrationMissing
    ? `<div class="upload-preview-box" style="margin-bottom:14px;border-color:#fca5a5;background:#fef2f2;color:#991b1b">User Management RPCs are not active in Supabase yet. Run <code>database/migrations/20261121_hrga_workspace_v3.sql</code> in Supabase SQL Editor.</div>`
    : '';

  const accessNotice = !canManageUsers
    ? `<div class="upload-preview-box" style="margin-bottom:14px;border-color:#fde68a;background:#fffbeb;color:#92400e">Read-only access: Only Root Admin can manage users and menu permissions.</div>`
    : '';

  const formatMenuAccessCell = u => {
    if (isRootAdminAccount(u)) {
      return '<span class="status-pill green">Full Access</span>';
    }
    const stored = getStoredViewsForUser(u, userMenuPermissions);
    if (!Array.isArray(stored)) {
      return `<span class="status-pill blue">Standar (${resolveAllowedViewsForProfile({ ...u, isRootAdmin: false }, userMenuPermissions).size}/${ALL_CONFIGURABLE_MENU_VIEWS.length})</span>`;
    }
    return `<span class="status-pill gold">${stored.length}/${ALL_CONFIGURABLE_MENU_VIEWS.length} menu</span>`;
  };

  const userRowHtml = u => `<tr>
        <td style="font-family:var(--font-mono)"><b>${esc(u.employee_nik || u.username)}</b></td>
        <td>${esc(u.display_name || '—')}</td>
        <td><span class="status-pill blue">${esc(u.role || 'Superadmin')}</span></td>
        <td>${formatMenuAccessCell(u)}</td>
        <td>
          <div class="pin-cell-wrap">
            <span data-pin-mask="${esc(u.username)}">${esc(maskPin())}</span>
            ${canManageUsers && !isDemoMode ? `<button type="button" class="pin-eye-btn" data-pin-reveal="${esc(u.username)}" data-pin-label="${esc(u.employee_nik || u.username)}" aria-label="Reveal PIN for ${esc(u.display_name || u.username)}" title="Reveal PIN">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
            </button>` : ''}
          </div>
        </td>
        <td>${u.last_login ? esc(idDate(u.last_login)) : '—'}</td>
        <td>${canManageUsers
          ? `<div class="row-actions">
              <button type="button" class="icon-btn" data-user-edit="${esc(u.username)}">Edit</button>
              ${isRootAdminAccount(u) ? '' : `<button type="button" class="icon-btn danger" data-user-delete="${esc(u.username)}">Delete</button>`}
            </div>`
          : '<span class="subtle">Admin Only</span>'}</td>
      </tr>`;

  const addButtonHtml = canManageUsers
    ? '<button id="add-portal-user" class="btn btn-primary">+ Add User</button>'
    : '';

  content.innerHTML = header('User Management', '', addButtonHtml) +
    migrationNotice +
    accessNotice +
    `<section class="panel table-panel">${tableToolbar('Search NIK / employee name…', 'Workspace Users')}
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>NIK</th><th>EMPLOYEE NAME</th><th>ROLE</th><th>MENU ACCESS</th><th>PIN</th><th>LAST LOGIN</th><th>ACTIONS</th></tr></thead>
        <tbody id="user-rows"></tbody>
      </table></div></section>`;

  const saveUserWithPermissions = async (fields, targetUser = null) => {
    const permKey = getUserMenuPermissionKey(targetUser || { employee_nik: fields.nik, username: fields.nik });
    const nextPerms = { ...userMenuPermissions };
    if (permKey && Array.isArray(fields.allowed_views) && !isRootAdminAccount(targetUser || { employee_nik: fields.nik })) {
      nextPerms[permKey] = fields.allowed_views;
      const altKey = normalizeLoginIdentifier(fields.nik);
      if (altKey) nextPerms[altKey] = fields.allowed_views;
    }

    if (isDemoMode || !supabase) {
      const list = readLocalDemoUsers();
      const idx = list.findIndex(item => normalizeLoginIdentifier(item.username) === normalizeLoginIdentifier(targetUser?.username || fields.nik));
      if (idx >= 0) {
        list[idx] = { ...list[idx], employee_nik: fields.nik, display_name: fields.full_name, role: fields.role };
      } else {
        list.push({
          username: fields.nik,
          employee_nik: fields.nik,
          display_name: fields.full_name,
          role: fields.role,
          last_login: null,
          is_root_admin: false
        });
      }
      writeLocalDemoUsers(list);
      await persistUserMenuPermissions(nextPerms);
      applyAdminProfileUi(currentAdminProfile);
      return;
    }

    const { error } = await supabase.rpc('upsert_portal_user', {
      p_nik: fields.nik,
      p_full_name: fields.full_name,
      p_role: fields.role,
      p_pin: fields.pin || null
    });
    if (error) throw error;
    await persistUserMenuPermissions(nextPerms);
    applyAdminProfileUi(currentAdminProfile);
  };

  const bindUserActions = () => {
    if (!canManageUsers) return;
    const tbody = $('#user-rows');
    if (!tbody || tbody.dataset.userBound === '1') return;
    tbody.dataset.userBound = '1';
    tbody.addEventListener('click', async event => {
      const revealBtn = event.target.closest('[data-pin-reveal]');
      if (revealBtn) {
        const username = revealBtn.dataset.pinReveal;
        const maskEl = $(`[data-pin-mask="${CSS.escape(username)}"]`);
        if (maskEl && maskEl.dataset.revealed === 'true') {
          maskEl.textContent = maskPin();
          maskEl.dataset.revealed = 'false';
          return;
        }
        const { openPinRevealPrompt } = await loadAdminModalsModule();
        openPinRevealPrompt({
          label: revealBtn.dataset.pinLabel,
          onUnlocked: async password => {
            const { data: revealedPin, error } = await supabase.rpc('reveal_portal_user_pin', {
              p_username: username,
              p_password: password
            });
            if (error) throw error;
            if (maskEl) {
              maskEl.textContent = revealedPin || '—';
              maskEl.dataset.revealed = 'true';
            }
            say('PIN revealed.');
          }
        });
        return;
      }

      const editBtn = event.target.closest('[data-user-edit]');
      if (editBtn) {
        const user = portalUsers.find(item => item.username === editBtn.dataset.userEdit);
        if (!user) return;
        const { openUserModal } = await loadAdminModalsModule();
        openUserModal({
          existing: user,
          employees,
          menuPermissionsMap: userMenuPermissions,
          onSave: async fields => {
            await saveUserWithPermissions(fields, user);
            say(`Updated user ${fields.full_name}.`);
            await loadView('userManagement');
          }
        });
        return;
      }

      const delBtn = event.target.closest('[data-user-delete]');
      if (delBtn) {
        const username = delBtn.dataset.userDelete;
        const user = portalUsers.find(item => item.username === username);
        const { openConfirmDialog } = await loadAdminModalsModule();
        const ok = await openConfirmDialog({
          title: 'Remove User Access',
          message: `Remove user access for ${user?.display_name || username}?`,
          confirmLabel: 'Remove',
          danger: true
        });
        if (!ok) return;
        try {
          if (isDemoMode || !supabase) {
            const remaining = readLocalDemoUsers().filter(item => item.username !== username);
            writeLocalDemoUsers(remaining);
          } else {
            const { error } = await supabase.rpc('delete_portal_user', { p_username: username });
            if (error) throw error;
          }
          const permKey = getUserMenuPermissionKey(user || { username });
          if (permKey && Object.prototype.hasOwnProperty.call(userMenuPermissions, permKey)) {
            const nextPerms = { ...userMenuPermissions };
            delete nextPerms[permKey];
            await persistUserMenuPermissions(nextPerms).catch(() => {});
          }
          say('User removed.');
          await loadView('userManagement');
        } catch (err) {
          say(formatAppError(err, 'Failed to remove user.'));
        }
      }
    });
  };

  if (canManageUsers) {
    $('#add-portal-user')?.addEventListener('click', async () => {
      const { openUserModal } = await loadAdminModalsModule();
      openUserModal({
        existing: null,
        employees,
        menuPermissionsMap: userMenuPermissions,
        onSave: async fields => {
          if (migrationMissing) {
            throw new Error('Run SQL migration v2/v3 in Supabase SQL Editor first.');
          }
          await saveUserWithPermissions(fields, null);
          say(`Added user ${fields.full_name}.`);
          await loadView('userManagement');
        }
      });
    });
  }

  const paintUsers = list => {
    renderChunkedRows($('#user-rows'), list, userRowHtml, {
      initialCount: 25,
      chunkSize: 40,
      emptyHtml: emptyRow(7, 'No user accounts found')
    });
    bindUserActions();
  };
  paintUsers(rows);
  bindSearch('#table-search', query => {
    const filtered = query
      ? rows.filter(u => `${u.employee_nik} ${u.username} ${u.display_name} ${u.role}`.toLowerCase().includes(query))
      : rows;
    paintUsers(filtered);
  });
}

/* ============================================================================
 * APPLICATION PRINT & TEMPLATES (No DISC column in Application Print)
 * ============================================================================ */
function printRowHtml(applicant, idx = getWorkspaceIndexes()) {
  const progress = deriveCandidateProgress(
    applicant,
    getInterviewsForApplicant(applicant.id, applicant),
    getEmployeeForApplicant(applicant),
    null,
    { applicants, indexes: idx }
  );
  return `<tr><td><b>${esc(applicant.full_name)}</b><small class="table-subline">${esc(applicant.nik)}${candidateBrandBadgeHtml(applicant)}</small></td>
    <td>${esc(applicant.position || '—')}</td>
    <td><span class="status-pill ${progress.tone}">${esc(progress.label)}</span></td>
    <td><button class="icon-btn print-doc-btn-lit ${esc(progress.tone || 'blue')}" data-print="${esc(applicant.id)}">Print Application · CV · DISC</button></td></tr>`;
}

function renderPrintRows(rows) {
  if (!rows.length) return emptyRow(4);
  const idx = getWorkspaceIndexes();
  return rows.map(applicant => printRowHtml(applicant, idx)).join('');
}

async function loadPrintTemplates() {
  if (isDemoMode || !supabase) {
    printTemplates = [];
    return null;
  }
  await syncDefaultPrintMaster().catch(error => {
    console.warn('Automatic default template sync skipped:', error);
  });
  const { data, error } = await supabase.from('print_templates')
    .select('id,source_filename,schema_version,is_active,created_at')
    .order('created_at', { ascending: false }).limit(30);
  if (error) { printTemplates = []; return error; }
  printTemplates = data || [];
  return null;
}

function templateManagerHtml(migrationError = null) {
  const active = printTemplates.find(t => t.is_active);
  const currentName = active?.source_filename || 'Built-in repository master';
  const isRepoDefault = !active || active.source_filename === 'Master bawaan repository' || active.source_filename === 'Built-in repository master';
  const currentMeta = isRepoDefault
    ? 'Default Mitra & ReHolz print masters ready'
    : `Updated ${idDate(active.created_at)}`;
  const history = printTemplates.length ? printTemplates.map(template => `<tr>
    <td><b>${esc(template.source_filename)}</b><small class="table-subline">${esc(template.schema_version || '—')}</small></td>
    <td data-sort-value="${esc(template.created_at || '')}">${idDate(template.created_at)}</td>
    <td>${template.is_active ? '<span class="status-pill green">Active</span>' : '<span class="status-pill gray">Archived</span>'}</td>
    <td>${template.is_active ? '' : `<button class="icon-btn" data-template-activate="${esc(template.id)}">Activate</button>`}</td>
  </tr>`).join('') : emptyRow(4, 'No custom template versions yet.');
  const controls = migrationError
    ? `<div class="form-error template-error">Template version history is unavailable.</div>`
    : `<div class="template-current"><div><small>ACTIVE MASTER</small><b>${esc(currentName)}</b><span>${esc(currentMeta)}</span></div>
        <button class="btn btn-secondary" id="restore-template">Restore Default Master</button></div>
      <form id="template-upload-form" class="template-upload">
        <div class="template-upload-copy"><b>Upload custom master</b><span>Upload HTML file. Existing form field <code>name</code> attributes must remain intact.</span></div>
        <input id="template-file" class="input" type="file" accept=".html,text/html" required>
        <button class="btn btn-primary" type="submit">Save &amp; Activate</button>
      </form>
      <div class="template-history"><div class="template-history-title">Saved template history</div><div class="table-wrap"><table class="data-table"><thead><tr><th>MASTER FILE</th><th>DATE</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>${history}</tbody></table></div></div>`;
  return `<section class="panel template-manager">
    <div class="panel-head"><div><h3>Application Master HTML</h3></div><span class="status-pill ${active ? 'green' : 'blue'}">${isRepoDefault ? 'Built-in Master · Active' : 'Saved Version'}</span></div>
    <div class="template-manager-body">${controls}</div>
  </section>`;
}

function renderPrint() {
  const idx = getWorkspaceIndexes();
  const availableMonths = collectAvailableMonthKeys(applicants.map(a => a.created_at));
  const periodApplicants = filterRecordsByMonthPeriod(applicants, printPeriodMonth, a => a.created_at);
  const indexedPrint = periodApplicants.map(a => ({ applicant: a, _search: null }));
  const getPrintSearch = item => {
    if (item._search === null) {
      const a = item.applicant;
      item._search = `${a.full_name} ${a.nik} ${a.position} ${resolveCandidateBrandKey(a)}`.toLowerCase();
    }
    return item._search;
  };

  const monthFilterHtml = buildMonthPeriodSelectHtml('print-month-filter', printPeriodMonth, availableMonths, 'Periode Application Print');
  content.innerHTML = header('Application Print', '') + `
    <section class="panel table-panel">${tableToolbar('Search candidates…', 'Application Print', monthFilterHtml)}<div class="table-wrap"><table class="data-table">
      <thead><tr><th>APPLICANT</th><th>POSITION</th><th>STAGE</th><th>DOCUMENTS</th></tr></thead>
      <tbody id="candidate-rows"></tbody>
    </table></div><div id="print-pager"></div></section>`;

  $('#print-month-filter')?.addEventListener('change', e => {
    printPeriodMonth = e.target.value || 'all';
    renderPrint();
  });

  let printQuery = '';
  let printPage = 1;
  let printPageSize = 'all';

  const paintPrint = () => {
    const filtered = printQuery
      ? indexedPrint.filter(item => getPrintSearch(item).includes(printQuery)).map(item => item.applicant)
      : periodApplicants;
    const paged = paginateRows(filtered, printPage, printPageSize);
    printPage = paged.page;
    renderChunkedRows($('#candidate-rows'), paged.items, applicant => printRowHtml(applicant, idx), {
      initialCount: 25,
      chunkSize: 35,
      emptyHtml: emptyRow(4, printPeriodMonth === 'all' ? 'No data available' : 'No application records in this period')
    });
    bindPrint();
    renderPaginationFooter($('#print-pager'), paged, (nextPage, nextSize) => {
      printPage = nextPage;
      printPageSize = nextSize;
      paintPrint();
    });
  };

  paintPrint();
  bindSearch('#table-search', query => {
    printQuery = query;
    printPage = 1;
    paintPrint();
  });
}

function renderPlaceholder(title) {
  content.innerHTML = `<section class="panel placeholder-panel"><div><div class="placeholder-symbol" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M9 21V9"/></svg></div><h2>${esc(title || 'Module In Development')}</h2><p>This module is prepared for integrated HR&amp;GA operations.</p></div></section>`;
}

function printBrandModal() {
  let modal = $('#print-brand-modal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'print-brand-modal';
  modal.className = 'modal-backdrop hidden';
  modal.innerHTML = `<section class="print-brand-modal-card" role="dialog" aria-modal="true" aria-labelledby="print-brand-modal-title">
    <div class="employee-modal-head">
      <div><small>DOCUMENT PRINT EDITION</small><h2 id="print-brand-modal-title">Select company template for printing</h2></div>
      <button type="button" class="modal-close" id="print-brand-close" aria-label="Close">×</button>
    </div>
    <div class="print-brand-candidate" id="print-brand-candidate"></div>
    <div class="print-brand-grid">
      <button type="button" class="print-brand-option" data-print-brand="mitra">
        <div class="print-brand-option-banner"><img src="./assets/img/logo-mitra.png" alt="PT. Mitra Binamandiri Makmur"><span class="print-brand-option-tag">Executive Navy</span></div>
        <div class="print-brand-option-body"><b>PT. Mitra Binamandiri Makmur</b><small>Official Mitra application form, attached CV, and D.I.S.C. Assessment Report.</small><span class="print-brand-cta">Print Mitra Edition ↗</span></div>
      </button>
      <button type="button" class="print-brand-option" data-print-brand="reholz">
        <div class="print-brand-option-banner"><img src="./assets/img/logo-reholz-light.png" alt="ReHolz · PT Radin Mitra Lestari"><span class="print-brand-option-tag">Forest &amp; Amber</span></div>
        <div class="print-brand-option-body"><b>PT Radin Mitra Lestari (ReHolz)</b><small>Official ReHolz application form, attached CV, and D.I.S.C. Assessment Report.</small><span class="print-brand-cta">Print ReHolz Edition ↗</span></div>
      </button>
    </div>
  </section>`;
  document.body.append(modal);
  const close = () => { modal.classList.add('hidden'); pendingPrintRecord = null; pendingPrintSourceButton = null; };
  $('#print-brand-close', modal).addEventListener('click', close);
  bindSafeModalClose(modal, close, { closeOnBackdrop: true });
  $$('[data-print-brand]', modal).forEach(optionBtn => {
    optionBtn.addEventListener('click', () => {
      const record = pendingPrintRecord;
      const sourceBtn = pendingPrintSourceButton;
      const brand = optionBtn.dataset.printBrand === 'reholz' ? 'reholz' : 'mitra';
      if (!record) return;
      modal.classList.add('hidden');
      pendingPrintRecord = null;
      pendingPrintSourceButton = null;
      const originalText = sourceBtn?.textContent || '';
      if (sourceBtn) { sourceBtn.disabled = true; sourceBtn.textContent = 'Preparing…'; }
      loadPrintModule()
        .then(({ printApplication }) => printApplication(record, { brand }))
        .catch(error => say(formatAppError(error, 'Unable to prepare document.')))
        .finally(() => { if (sourceBtn) { sourceBtn.disabled = false; sourceBtn.textContent = originalText; } });
    });
  });
  return modal;
}

function openPrintBrandModal(record, sourceButton = null) {
  const modal = printBrandModal();
  pendingPrintRecord = record;
  pendingPrintSourceButton = sourceButton;
  const detectedBrand = resolveCandidateBrandKey(record);
  const candidateEl = $('#print-brand-candidate', modal);
  if (candidateEl) {
    candidateEl.innerHTML = `<div><b>${esc(record.full_name || '—')}${candidateBrandBadgeHtml(record)}</b><span>${esc(record.position || 'Position unspecified')}</span></div><span class="print-brand-nik">${esc(record.nik || '—')}</span>`;
  }
  $$('[data-print-brand]', modal).forEach(btn => {
    btn.classList.toggle('is-active-brand', btn.dataset.printBrand === detectedBrand);
  });
  modal.classList.remove('hidden');
  $(`[data-print-brand="${detectedBrand}"]`, modal)?.focus();
}

function bindPrint() {
  const tbody = $('#candidate-rows');
  if (!tbody || tbody.dataset.printBound === '1') return;
  tbody.dataset.printBound = '1';
  tbody.addEventListener('click', async event => {
    const button = event.target.closest('[data-print]');
    if (!button) return;
    const targetId = button.dataset.print;
    let record = applicants.find(a => a.id === targetId);
    if (!record) return;
    const prevText = button.textContent;
    button.disabled = true;
    button.textContent = 'Loading…';
    try {
      const hydrated = await hydrateSingleApplicantDetail(targetId, { requireAnswers: true, requireFullForm: true });
      if (hydrated) record = hydrated;
    } catch {} finally {
      button.disabled = false;
      button.textContent = prevText;
    }
    const sharedDisc = getDiscForApplicant(record);
    const printRecord = sharedDisc ? { ...record, disc_submissions: [sharedDisc] } : record;
    openPrintBrandModal(printRecord, button);
  });
}

function sanitizeAndValidateTemplate(html, baselineHtml) {
  const parser = new DOMParser();
  const candidateDoc = parser.parseFromString(html, 'text/html');
  const baselineDoc = parser.parseFromString(baselineHtml, 'text/html');
  const form = candidateDoc.querySelector('#applicationForm');
  if (!form) throw new Error('Master HTML must contain a form element with id="applicationForm".');
  const baselineNames = new Set([...baselineDoc.querySelectorAll('#applicationForm [name]')].map(el => el.getAttribute('name')).filter(Boolean));
  const newNames = new Set([...form.querySelectorAll('[name]')].map(el => el.getAttribute('name')).filter(Boolean));
  const missing = [...baselineNames].filter(name => !newNames.has(name));
  if (missing.length) {
    throw new Error(`Uploaded master removes ${missing.length} required field(s). All name attributes must be preserved.`);
  }
  candidateDoc.querySelectorAll('script,iframe,object,embed,base,meta[http-equiv=refresh]').forEach(el => el.remove());
  candidateDoc.querySelectorAll('*').forEach(el => {
    [...el.attributes].forEach(attr => {
      if (/^on/i.test(attr.name)) el.removeAttribute(attr.name);
      if (['href', 'src', 'action', 'formaction'].includes(attr.name.toLowerCase()) && /^\s*javascript:/i.test(attr.value)) el.removeAttribute(attr.name);
    });
  });
  candidateDoc.querySelectorAll('form').forEach(el => el.removeAttribute('action'));
  return {
    html: '<!doctype html>\n' + candidateDoc.documentElement.outerHTML,
    schemaVersion: candidateDoc.querySelector('meta[name="form-schema-version"]')?.content || 'custom'
  };
}

function versionedTemplateUrl() {
  const sep = TEMPLATE_URL.includes('?') ? '&' : '?';
  return `${TEMPLATE_URL}${sep}v=${encodeURIComponent(DEFAULT_MASTER_REVISION)}`;
}

async function markDefaultMasterSynced() {
  if (!supabase || !currentUserId) return;
  try {
    await savePortalSettingsBatch(supabase, {
      key: 'default_master_revision',
      value: DEFAULT_MASTER_REVISION
    });
  } catch {}
}

async function syncDefaultPrintMaster() {
  if (!supabase || !currentUserId) return;
  if (defaultMasterSyncPromise) return defaultMasterSyncPromise;
  defaultMasterSyncPromise = (async () => {
    const { data: setting, error: settingError } = await supabase
      .from('portal_settings').select('value').eq('key', 'default_master_revision').maybeSingle();
    if (settingError || setting?.value === DEFAULT_MASTER_REVISION) return;
    const response = await fetch(versionedTemplateUrl(), { cache: 'no-store' });
    if (!response.ok) return;
    await storeAndActivateTemplate(await response.text(), 'Master bawaan repository');
    await markDefaultMasterSynced();
  })().catch(() => { defaultMasterSyncPromise = null; });
  return defaultMasterSyncPromise;
}

async function storeAndActivateTemplate(html, filename) {
  const baselineResponse = await fetch(versionedTemplateUrl(), { cache: 'no-store' });
  if (!baselineResponse.ok) throw new Error('Unable to load default master for field validation.');
  const validated = sanitizeAndValidateTemplate(html, await baselineResponse.text());
  const { data, error } = await supabase.from('print_templates').insert({
    source_filename: filename,
    schema_version: validated.schemaVersion,
    html_content: validated.html,
    is_active: false,
    uploaded_by: currentUserId
  }).select('id').single();
  if (error) throw error;
  const { error: activateError } = await supabase.rpc('activate_print_template', { p_template_id: data.id });
  if (activateError) throw activateError;
}

function bindTemplateManager(migrationMissing, onUpdated = null) {
  if (migrationMissing) return;
  const refreshTemplatesView = async () => {
    if (typeof onUpdated === 'function') {
      await onUpdated();
    } else {
      recruitActiveTab = 'form-fields';
      await loadView('recruitmentSettings', true);
    }
  };
  $('#template-upload-form')?.addEventListener('submit', async event => {
    event.preventDefault();
    if (isDemoMode || !supabase) {
      say('Demo mode active: upload/activation of custom Master HTML applies in connected Supabase mode.');
      return;
    }
    const file = $('#template-file').files?.[0];
    const button = event.currentTarget.querySelector('button[type="submit"]');
    if (!file) return;
    button.disabled = true;
    button.textContent = 'Validating…';
    try {
      await storeAndActivateTemplate(await file.text(), file.name);
      await markDefaultMasterSynced();
      const { invalidateMasterHtmlCache } = await loadPrintModule();
      await invalidateMasterHtmlCache();
      say('New Master HTML activated.');
      await refreshTemplatesView();
    } catch (error) { say(formatAppError(error, 'Failed to save Master HTML.')); }
    finally { button.disabled = false; button.textContent = 'Save & Activate'; }
  });
  $('#restore-template')?.addEventListener('click', async () => {
    if (isDemoMode || !supabase) {
      say('Built-in repository master is already active in Demo mode.');
      return;
    }
    const button = $('#restore-template');
    button.disabled = true;
    button.textContent = 'Restoring…';
    try {
      const response = await fetch(versionedTemplateUrl(), { cache: 'no-store' });
      if (!response.ok) throw new Error('Default master file not found.');
      await storeAndActivateTemplate(await response.text(), 'Master bawaan repository');
      await markDefaultMasterSynced();
      const { invalidateMasterHtmlCache } = await loadPrintModule();
      await invalidateMasterHtmlCache();
      say('Default master restored and activated.');
      await refreshTemplatesView();
    } catch (error) { say(formatAppError(error, 'Failed to restore default master.')); }
    finally { button.disabled = false; button.textContent = 'Restore Default Master'; }
  });
  $$('[data-template-activate]').forEach(button => button.addEventListener('click', async () => {
    if (isDemoMode || !supabase) return;
    button.disabled = true;
    try {
      const { error } = await supabase.rpc('activate_print_template', { p_template_id: button.dataset.templateActivate });
      if (error) throw error;
      await markDefaultMasterSynced();
      const { invalidateMasterHtmlCache } = await loadPrintModule();
      await invalidateMasterHtmlCache();
      say('Selected master version activated.');
      await refreshTemplatesView();
    } catch (error) { say(formatAppError(error, 'Failed to activate template version.')); button.disabled = false; }
  }));
}

/* ============================================================================
 * ROUTING, COLLAPSIBLE SIDEBAR & AUTH
 * ============================================================================ */
function setMobileSidebarOpen(open) {
  if (!sidebarEl || !sidebarBackdrop) return;
  sidebarEl.classList.toggle('is-open', open);
  sidebarBackdrop.classList.toggle('hidden', !open);
  $('#mobile-nav-toggle')?.setAttribute('aria-expanded', String(open));
}

function initSidebarAccordions() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(SIDEBAR_STATE_KEY) || '{}') || {}; } catch {}

  $$('[data-collapse-target]').forEach(toggle => {
    const targetId = toggle.dataset.collapseTarget;
    const body = document.getElementById(targetId);
    if (!body) return;
    const isCollapsed = saved[targetId] === true;
    toggle.setAttribute('aria-expanded', String(!isCollapsed));
    body.hidden = isCollapsed;

    toggle.addEventListener('click', () => {
      const expanded = toggle.getAttribute('aria-expanded') === 'true';
      const nextExpanded = !expanded;
      toggle.setAttribute('aria-expanded', String(nextExpanded));
      body.hidden = !nextExpanded;
      saved[targetId] = !nextExpanded;
      try { localStorage.setItem(SIDEBAR_STATE_KEY, JSON.stringify(saved)); } catch {}
    });
  });

  $('#mobile-nav-toggle')?.addEventListener('click', () => {
    setMobileSidebarOpen(!sidebarEl?.classList.contains('is-open'));
  });
  $('#mobile-nav-close')?.addEventListener('click', () => setMobileSidebarOpen(false));
  sidebarBackdrop?.addEventListener('click', () => setMobileSidebarOpen(false));
}

async function loadView(view, forceRefresh = false) {
  if (view === 'settings') {
    recruitActiveTab = 'form-fields';
    return loadView('recruitmentSettings', forceRefresh);
  }
  destroyStage1Map();
  document.getElementById('ops-atk-modal')?.remove();
  document.getElementById('ops-atk-edit-modal')?.remove();
  document.getElementById('stage1-lead-detail-modal')?.remove();
  activeView = view;
  setMobileSidebarOpen(false);
  $$('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.view === view));
  $('#page-title').textContent = TITLES[view] || 'Dashboard';

  if (!isViewAllowedForProfile(view, currentAdminProfile, userMenuPermissions)) {
    const allowedSet = resolveAllowedViewsForProfile(currentAdminProfile, userMenuPermissions);
    const firstAllowed = [...allowedSet][0];
    if (view === 'dashboard' && firstAllowed && firstAllowed !== 'dashboard') {
      return loadView(firstAllowed, forceRefresh);
    }
    content.innerHTML = `<section class="panel placeholder-panel"><div>
      <div class="placeholder-symbol" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></div>
      <h2>Access Restricted</h2>
      <p>Menu ini tidak diaktifkan untuk akun Anda.</p>
      ${firstAllowed ? `<button type="button" class="btn btn-secondary" id="access-go-first">Buka Menu Tersedia</button>` : ''}
    </div></section>`;
    $('#access-go-first')?.addEventListener('click', () => loadView(firstAllowed, false));
    return;
  }

  const dataViews = new Set([
    'dashboard', 'invited', 'stage1', 'stage2', 'stage3', 'interview', 'tracking',
    'employees', 'contracts', 'contractSettings', 'systemImport', 'print',
    'opsSettings', 'attendanceUpload', 'attendanceCalendar', 'attendanceStaffLeave', 'attendanceStaffHoliday',
    'attendanceStaffManagement', 'attendanceStaffReports', 'attendanceDriverSchedule',
    'attendanceDriverManagement', 'attendanceDriverReports', 'stationeryInput',
    'stationeryStock', 'stationeryReports', 'stationeryMaterials', 'vehicleReports'
  ]);
  const viewRequired = getRequiredSlicesForView(view);
  const viewHasData = !forceRefresh && (
    (view === 'dashboard' && dashboardBundleSnapshot && !loadedSlices.has('applicants')) ||
    (viewRequired.every(s => s === 'dismissed' || loadedSlices.has(s)) &&
      (!viewRequired.includes('applicants') || hasSufficientApplicantHydration(view)))
  );
  if (dataViews.has(view) && (!viewHasData || forceRefresh)) {
    let hasCached = false;
    if (!forceRefresh && !isDemoMode) {
      const cached = await loadCachedWorkspaceSnapshot(view);
      hasCached = cached.hit;
    }
    if (!hasCached && !isDemoMode) {
      content.innerHTML = '<section class="panel placeholder-panel"><div><div class="placeholder-symbol" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg></div><h2>Loading data…</h2></div></section>';
    }
  }

  const opsCtx = {
    isDemoMode,
    supabase,
    profile: currentAdminProfile,
    getEmployees: () => employees,
    getLastDelta: () => lastEmployeeDelta,
    setLastDelta: d => { lastEmployeeDelta = d; },
    getHrmsConfig: loadHrmsConnectorConfig,
    onSaveHrmsConfig: saveHrmsConnectorConfig,
    onHrmsConfigUpdated: cfg => { hrmsConnectorConfig = cfg; }
  };

  const resolveOpsDomainForView = v => {
    if (v.startsWith('stationery')) return 'stationery';
    if (v.startsWith('attendanceDriver')) return 'driver';
    if (v === 'attendanceStaffManagement' || v === 'attendanceStaffReports') return 'settings';
    if (v.startsWith('attendance')) return 'attendance';
    if (v === 'vehicleReports') return 'vehicle';
    if (v === 'opsSettings') return 'settings';
    return 'all';
  };
  const needsOpsModule = view.startsWith('attendance') || view.startsWith('stationery') || view === 'opsSettings' || view === 'vehicleReports';
  const prewarmOpsPromise = needsOpsModule
    ? loadOpsViewsModule().then(mod => {
        if (!forceRefresh) void mod?.preloadOpsState?.(opsCtx, { domain: resolveOpsDomainForView(view), view });
        return mod;
      }).catch(() => null)
    : null;

  try {
    if (dataViews.has(view)) {
      const configTask = (view === 'stage1' && (!recruitConfigLoaded || forceRefresh))
        ? loadRecruitmentConfig(forceRefresh).catch(() => {})
        : null;
      const tasks = [refreshData(forceRefresh, { view })];
      if (prewarmOpsPromise) tasks.push(prewarmOpsPromise);
      if (configTask) tasks.push(configTask);
      await Promise.all(tasks);
    }
    if (view === 'dashboard') await renderDashboard(opsCtx);
    else if (view === 'invited') renderInvitedView();
    else if (view === 'stage1') renderStage1();
    else if (view === 'stage2') renderStage2();
    else if (view === 'stage3') renderStage3();
    else if (view === 'interview') renderInterviewView();
    else if (view === 'tracking') renderTrackingView();
    else if (view === 'employees') renderEmployees();
    else if (view === 'contracts') await renderContractsView();
    else if (view === 'contractSettings') await renderContractSettings();
    else if (view === 'recruitmentSettings') await renderRecruitmentSettings(forceRefresh);
    else if (view === 'opsSettings') await (await loadOpsViewsModule()).renderOpsSettingsView(content, opsCtx);
    else if (view === 'attendanceUpload') await (await loadOpsViewsModule()).renderAttendanceUploadView(content, opsCtx);
    else if (view === 'attendanceCalendar') await (await loadOpsViewsModule()).renderAttendanceCalendarView(content, opsCtx);
    else if (view === 'attendanceStaffLeave') await (await loadOpsViewsModule()).renderStaffLeaveView(content, opsCtx);
    else if (view === 'attendanceStaffHoliday') await (await loadOpsViewsModule()).renderStaffHolidayView(content, opsCtx);
    else if (view === 'attendanceStaffManagement') await (await loadOpsViewsModule()).renderStaffManagementView(content, opsCtx);
    else if (view === 'attendanceStaffReports') await (await loadOpsViewsModule()).renderStaffReportsView(content, opsCtx);
    else if (view === 'attendanceDriverSchedule') await (await loadOpsViewsModule()).renderDriverScheduleView(content, opsCtx);
    else if (view === 'attendanceDriverManagement') await (await loadOpsViewsModule()).renderDriverManagementView(content, opsCtx);
    else if (view === 'attendanceDriverReports') await (await loadOpsViewsModule()).renderDriverReportsView(content, opsCtx);
    else if (view === 'stationeryInput') await (await loadOpsViewsModule()).renderStationeryInputView(content, opsCtx);
    else if (view === 'stationeryStock') await (await loadOpsViewsModule()).renderStationeryStockView(content, opsCtx);
    else if (view === 'stationeryReports') await (await loadOpsViewsModule()).renderStationeryReportsView(content, opsCtx);
    else if (view === 'stationeryMaterials') await (await loadOpsViewsModule()).renderStationeryMaterialsView(content, opsCtx);
    else if (view === 'vehicleReports') await (await loadOpsViewsModule()).renderVehicleReportsView(content, opsCtx);
    else if (view === 'systemImport') await renderSystemImport(opsCtx);
    else if (view === 'print') renderPrint();
    else if (view === 'userManagement') await renderUserManagement();
    else if (TITLES[view]) renderPlaceholder(TITLES[view]);
    else renderPlaceholder('Page not found');
  } catch (error) {
    content.innerHTML = `<section class="panel placeholder-panel"><div><div class="placeholder-symbol" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg></div><h2>Unable to load data</h2><p>${esc(formatAppError(error, 'Check your Supabase connection.'))}</p><button id="retry-load" class="btn btn-secondary" style="margin-top:18px">Retry</button></div></section>`;
    $('#retry-load')?.addEventListener('click', () => loadView(view, true));
  }
}

function readCachedSessionProfile() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_PROFILE_KEY) || 'null');
  } catch {
    return null;
  }
}

function writeCachedSessionProfile(profile) {
  try {
    localStorage.setItem(SESSION_PROFILE_KEY, JSON.stringify(profile));
  } catch {}
}

function applyAdminProfileUi(profile) {
  currentAdminProfile = profile;
  currentUserId = profile.userId;
  adminDisplayName = profile.displayName || 'HR Admin';
  const nameEl = $('#admin-name');
  if (nameEl) nameEl.textContent = adminDisplayName;
  const roleEl = $('#admin-role-label');
  if (roleEl) roleEl.textContent = profile.isRootAdmin ? 'Root Admin' : (profile.role || 'Superadmin');

  const allowedSet = resolveAllowedViewsForProfile(profile, userMenuPermissions);
  if (sidebarEl) {
    sidebarEl.querySelectorAll('#admin-nav [data-view]').forEach(btn => {
      const viewName = btn.dataset.view;
      const isAllowed = viewName === 'userManagement'
        ? Boolean(profile.isRootAdmin)
        : allowedSet.has(viewName);
      btn.classList.toggle('hidden', !isAllowed);
    });
    sidebarEl.querySelectorAll('.nav-subgroup-toggle').forEach(toggle => {
      const targetId = toggle.dataset.collapseTarget;
      const body = targetId ? document.getElementById(targetId) : null;
      const hasVisible = Boolean(body && [...body.querySelectorAll('[data-view]')].some(el => !el.classList.contains('hidden')));
      toggle.classList.toggle('hidden', !hasVisible);
      if (body) body.classList.toggle('hidden', !hasVisible);
    });
    sidebarEl.querySelectorAll('.nav-accordion').forEach(groupEl => {
      const hasVisibleBtn = [...groupEl.querySelectorAll('[data-view]')].some(el => !el.classList.contains('hidden'));
      groupEl.classList.toggle('hidden', !hasVisibleBtn);
    });
  }
}

async function resolveAdminProfileFromServer(session) {
  const meta = session?.user?.user_metadata || {};
  let username = meta.username || '';
  let employeeNik = meta.employee_nik || '';
  let displayName = meta.display_name || '';
  let role = 'Superadmin';
  let isRootAdmin = false;

  const rpcProfile = await supabase.rpc('get_my_admin_profile').then(res => res, () => ({ data: null, error: true }));
  const rpcProfileRow = !rpcProfile.error && rpcProfile.data
    ? (Array.isArray(rpcProfile.data) ? rpcProfile.data[0] : (typeof rpcProfile.data === 'object' ? rpcProfile.data : null))
    : null;
  if (rpcProfileRow) {
    username = rpcProfileRow.username || username;
    employeeNik = rpcProfileRow.employee_nik || employeeNik;
    displayName = rpcProfileRow.display_name || displayName;
    role = rpcProfileRow.role || role;
    isRootAdmin = Boolean(rpcProfileRow.is_root_admin);
  }

  if (rpcProfile.error || !displayName) {
    const userRow = await supabase
      .from('admin_users')
      .select('display_name,role')
      .eq('user_id', session.user.id)
      .maybeSingle()
      .then(res => res, () => ({ data: null }));
    if (!displayName && userRow?.data?.display_name) {
      displayName = userRow.data.display_name;
    }
    if (userRow?.data?.role && role === 'Superadmin') {
      role = userRow.data.role;
    }
  }

  displayName = displayName || session.user.email || 'HR Admin';
  isRootAdmin = isRootAdmin || isRootAdminAccount({ username, employeeNik, displayName });

  return {
    userId: session.user.id,
    username,
    employeeNik,
    displayName,
    role,
    isRootAdmin
  };
}

function verifyAdminAccessInBackground(session) {
  const prevPermsSig = JSON.stringify(userMenuPermissions || {});
  Promise.all([
    supabase.rpc('is_portal_admin'),
    resolveAdminProfileFromServer(session),
    loadUserMenuPermissions(true).catch(() => null)
  ]).then(async ([adminCheck, freshProfile]) => {
    if (adminCheck?.error || !adminCheck?.data) {
      await supabase.auth.signOut().catch(() => {});
      localStorage.removeItem(SESSION_PROFILE_KEY);
      shell.classList.add('hidden');
      loginView.classList.remove('hidden');
      $('#login-error').textContent = 'Admin session expired or access is inactive. Please sign in again.';
      return;
    }
    writeCachedSessionProfile(freshProfile);
    const changed = JSON.stringify(freshProfile) !== JSON.stringify(currentAdminProfile);
    const permsChanged = JSON.stringify(userMenuPermissions || {}) !== prevPermsSig;
    if (changed || permsChanged) {
      applyAdminProfileUi(freshProfile);
    }
    if (changed && activeView === 'userManagement') {
      renderUserManagement().catch(() => {});
    }
  }).catch(() => {});
}

async function openAdmin(session, { fromSessionRestore = false } = {}) {
  const cachedProfile = readCachedSessionProfile();
  if (fromSessionRestore && cachedProfile?.userId === session.user.id) {
    await loadUserMenuPermissions(false, { backgroundRefresh: true }).catch(() => {});
    applyAdminProfileUi(cachedProfile);
    loginView.classList.add('hidden');
    shell.classList.remove('hidden');
    await loadView(activeView || 'dashboard', false);
    verifyAdminAccessInBackground(session);
    return;
  }

  const targetView = activeView || 'dashboard';
  const prewarmDashboard = targetView === 'dashboard'
    ? fetchDashboardBundleRpc().catch(() => null)
    : Promise.resolve(null);

  const [{ data: isAdmin, error }, profile] = await Promise.all([
    supabase.rpc('is_portal_admin'),
    resolveAdminProfileFromServer(session),
    loadUserMenuPermissions(true).catch(() => {}),
    prewarmDashboard
  ]);
  if (error) {
    dashboardBundleSnapshot = null;
    dashboardBundleFetchedAt = 0;
    await supabase.auth.signOut();
    throw new Error('Signed in, but admin access verification failed.');
  }
  if (!isAdmin) {
    dashboardBundleSnapshot = null;
    dashboardBundleFetchedAt = 0;
    await supabase.auth.signOut();
    throw new Error('Signed in, but HR workspace privileges are not active for this account.');
  }
  writeCachedSessionProfile(profile);
  applyAdminProfileUi(profile);
  loginView.classList.add('hidden');
  shell.classList.remove('hidden');
  await loadView(targetView, false);
}

$('#toggle-pin-visibility')?.addEventListener('click', () => {
  const input = $('#login-pin');
  const btn = $('#toggle-pin-visibility');
  if (!input || !btn) return;
  const visible = input.type === 'text';
  input.type = visible ? 'password' : 'text';
  btn.setAttribute('aria-pressed', String(!visible));
  btn.setAttribute('aria-label', visible ? 'Show PIN' : 'Hide PIN');
  btn.innerHTML = visible
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
});

let adminLoginPrewarmed = false;
function prewarmAdminLoginFunction() {
  if (adminLoginPrewarmed || isDemoMode || !isConfigured || !SUPABASE_URL) return;
  adminLoginPrewarmed = true;
  try {
    fetch(`${SUPABASE_URL.replace(/\/$/, '')}/functions/v1/admin-login`, {
      method: 'OPTIONS',
      keepalive: true
    }).catch(() => {});
  } catch {}
}
$('#login-user')?.addEventListener('focus', prewarmAdminLoginFunction, { once: true });
$('#login-pin')?.addEventListener('focus', prewarmAdminLoginFunction, { once: true });

$('#login-form').addEventListener('submit', async event => {
  event.preventDefault();
  const rawUser = $('#login-user').value.trim();
  const pin = $('#login-pin').value.trim();
  const errorBox = $('#login-error');
  const button = event.currentTarget.querySelector('button[type="submit"]');
  errorBox.textContent = '';

  if (!isConfigured) { errorBox.textContent = 'Supabase configuration is missing.'; return; }
  if (!validateLoginIdentifier(rawUser)) {
    errorBox.textContent = 'Please enter a valid Employee NIK (at least 3 characters).';
    return;
  }
  if (!validatePin(pin)) {
    errorBox.textContent = 'PIN must be 4–12 numeric digits.';
    return;
  }

  const normalizedUser = normalizeLoginIdentifier(rawUser);
  button.disabled = true;
  button.textContent = 'Checking…';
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
      throw new Error(result.error || 'Invalid Employee NIK or PIN.');
    }

    const { data, error } = await supabase.auth.setSession({
      access_token: result.session.access_token,
      refresh_token: result.session.refresh_token
    });
    if (error) throw error;
    await openAdmin(data.session, { fromSessionRestore: false });
    $('#login-pin').value = '';
  } catch (error) {
    console.error('NIK/PIN login failed:', error);
    errorBox.textContent = formatAppError(error, 'Sign in failed. Please check your Employee NIK and PIN.');
  } finally {
    button.disabled = false;
    button.textContent = 'Sign In ↗';
  }
});

$('#admin-nav').addEventListener('click', event => {
  const button = event.target.closest('[data-view]');
  if (button) loadView(button.dataset.view);
});

$('#logout-btn').addEventListener('click', () => {
  localStorage.removeItem(SESSION_PROFILE_KEY);
  invalidateDataCache();
  workspaceIndexesCache = null;
  opsViewsModuleRef?.invalidateOpsStateCache?.();
  currentAdminProfile = null;
  currentUserId = null;
  applicants = [];
  stage1Leads = [];
  employees = [];
  interviews = [];
  invitedCandidates = [];
  cvScreenings = [];
  cvScreeningDateRange = { startDate: '', endDate: '' };
  trackingDateRange = { startDate: '', endDate: '' };
  portalUsers = [];
  contractHistory = [];
  activeView = 'dashboard';
  shell.classList.add('hidden');
  loginView.classList.remove('hidden');
  $('#login-pin').value = '';
  const loginButton = $('#login-form button[type="submit"]');
  if (loginButton) { loginButton.disabled = false; loginButton.textContent = 'Sign In ↗'; }
  supabase?.auth.signOut({ scope: 'local' }).catch(() => {});
  clearAllWorkspaceCache().catch(() => {});
});

function setupPwaInstallAndAutoUpdate() {
  const installBtns = [...document.querySelectorAll('[data-pwa-install]')];
  const updateBanner = $('#pwa-update-banner');
  const isStandalone = () =>
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator?.standalone === true;
  const isIOSDevice = () => /iphone|ipad|ipod/i.test(window.navigator?.userAgent || '');

  const syncInstallButtons = () => {
    const installed = isStandalone() || window.__hrgaPwaInstalled === true;
    installBtns.forEach(btn => btn.classList.toggle('hidden', installed));
  };
  syncInstallButtons();

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    window.__hrgaDeferredInstallPrompt = event;
    syncInstallButtons();
  });

  window.addEventListener('appinstalled', () => {
    window.__hrgaPwaInstalled = true;
    window.__hrgaDeferredInstallPrompt = null;
    syncInstallButtons();
    say('Aplikasi berhasil diinstall.');
  });

  installBtns.forEach(btn => {
    btn.addEventListener('click', async () => {
      const deferred = window.__hrgaDeferredInstallPrompt;
      if (deferred && typeof deferred.prompt === 'function') {
        try {
          await deferred.prompt();
          const choice = await deferred.userChoice;
          if (choice?.outcome === 'accepted') {
            window.__hrgaPwaInstalled = true;
            window.__hrgaDeferredInstallPrompt = null;
            syncInstallButtons();
            say('Aplikasi sedang diinstall…');
            return;
          }
        } catch {}
      }
      const { openPwaInstallGuideModal } = await loadAdminModalsModule();
      openPwaInstallGuideModal({ isIOS: isIOSDevice() });
    });
  });

  const baseBuild = document.querySelector('meta[name="pk-build"]')?.content || '';
  const metaAssetVer = document.querySelector('meta[name="pk-asset-version"]')?.content?.trim() || '';
  const ASSET_VER_KEY = 'hrga-deployed-asset-version';
  const currentBuild = (() => {
    if (metaAssetVer && metaAssetVer !== baseBuild) return metaAssetVer;
    try {
      return localStorage.getItem(ASSET_VER_KEY) || metaAssetVer || baseBuild;
    } catch {
      return metaAssetVer || baseBuild;
    }
  })();
  let updateTriggered = false;
  let updateChannel = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      updateChannel = new BroadcastChannel('hrga-app-updates');
      updateChannel.addEventListener('message', event => {
        const nextVer = String(event.data?.version || '').trim();
        if (nextVer && currentBuild && nextVer !== currentBuild) {
          void triggerClientAppUpdate(nextVer, false);
        }
      });
    }
  } catch {}

  const triggerClientAppUpdate = async (nextVersion, broadcast = true) => {
    if (updateTriggered || !currentBuild) return;
    const targetVer = String(nextVersion || '').trim();
    if (!targetVer || !hasBuildMismatch(currentBuild, targetVer)) return;
    updateTriggered = true;
    try { localStorage.setItem(ASSET_VER_KEY, targetVer); } catch {}
    if (broadcast && updateChannel) {
      try { updateChannel.postMessage({ type: 'NEW_VERSION', version: targetVer }); } catch {}
    }
    if (updateBanner) {
      updateBanner.classList.remove('hidden');
    }
    setTimeout(() => {
      void performLoopSafeReload({
        currentBuild,
        nextVersion: targetVer,
        currentHref: location.href,
        preserveDemo: true
      });
    }, 650);
  };

  const pollRemoteVersion = async () => {
    try {
      const remote =
        (await fetchServerAssetVersion({ versionUrl: './api/version' })) ||
        (await fetchStaticDeployVersion({ versionUrl: './version.json' }));
      if (remote && hasBuildMismatch(currentBuild, remote)) {
        await triggerClientAppUpdate(remote.assetVersion, true);
      }
    } catch {}
  };

  window.addEventListener('focus', () => void pollRemoteVersion());
  window.addEventListener('online', () => void pollRemoteVersion());
  setInterval(() => void pollRemoteVersion(), 60000);

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', event => {
      if (event.data?.type === 'SW_UPDATED' && event.data?.version) {
        void triggerClientAppUpdate(event.data.version, true);
      }
    });
  }
}

async function init() {
  initSidebarAccordions();
  setupPwaInstallAndAutoUpdate();
  if (isDemoMode) {
    await loadUserMenuPermissions(true).catch(() => {});
    const demoNonRoot = (() => {
      try { return new URLSearchParams(location.search).get('nonroot') === '1'; }
      catch { return false; }
    })();
    applyAdminProfileUi(demoNonRoot
      ? {
          userId: 'demo-staff',
          username: 'ST 250112',
          employeeNik: 'ST 250112',
          displayName: 'Hendra Wijaya',
          role: 'HR Staff',
          isRootAdmin: false
        }
      : {
          userId: 'demo-admin',
          username: 'ST 210608',
          employeeNik: 'ST 210608',
          displayName: 'Diana Anita Sari',
          role: 'Superadmin',
          isRootAdmin: true
        });
    await seedDemoWorkspaceData();
    loginView.classList.add('hidden');
    shell.classList.remove('hidden');
    await loadView(activeView || 'dashboard', false);
    return;
  }
  if (!isConfigured) {
    $('#login-error').textContent = 'Set Project URL and Publishable key in assets/js/config.js.';
    return;
  }
  const { data: { session } } = await supabase.auth.getSession();
  if (session) {
    try { await openAdmin(session, { fromSessionRestore: true }); }
    catch (error) { $('#login-error').textContent = formatAppError(error, 'Sign in session failed.'); }
  }
}

init().finally(() => {
  document.documentElement.dataset.adminReady = 'true';
});
