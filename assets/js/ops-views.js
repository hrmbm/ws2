// Lazy-loading Facade for Operational Modules (preserves all 34 public exports)
export {
  invalidateOpsStateCache,
  loadXlsx,
  readDemoOpsState,
  saveDemoOpsState,
  fetchStaffAttendanceSummaryRpc,
  fetchStationeryPeriodikBundleRpc,
  preloadOpsState,
  chunkPunchesByEmpDate,
  getDashboardModuleSummary
} from './views/ops-core.js?v=20261124-hrga-workspace-22';

export { evaluateStaffArrivalStatus } from './attendance-logic.js?v=20261124-hrga-workspace-22';

let _attMod = null;
let _staffMod = null;
let _drvMod = null;
let _stkMod = null;
let _setMod = null;
let _paMod = null;

const loadAttMod = () => (_attMod ??= import('./views/ops-att-views.js?v=20261124-hrga-workspace-22'));
const loadStaffMod = () => (_staffMod ??= import('./views/ops-staff-views.js?v=20261124-hrga-workspace-22'));
const loadDrvMod = () => (_drvMod ??= import('./views/ops-driver-views.js?v=20261124-hrga-workspace-22'));
const loadStkMod = () => (_stkMod ??= import('./views/ops-stationery-views.js?v=20261124-hrga-workspace-22'));
const loadSetMod = () => (_setMod ??= import('./views/ops-settings-views.js?v=20261124-hrga-workspace-22'));
const loadPaMod = () => (_paMod ??= import('./views/ops-pa-views.js?v=20261124-hrga-workspace-22'));

export async function submitAttendanceBatch(opts) {
  return (await loadAttMod()).submitAttendanceBatch(opts);
}

export async function renderAttendanceUploadView(host, ctx) {
  return (await loadAttMod()).renderAttendanceUploadView(host, ctx);
}

export async function renderAttendanceCalendarView(host, ctx) {
  return (await loadAttMod()).renderAttendanceCalendarView(host, ctx);
}

export async function renderStaffHolidayView(host, ctx) {
  return (await loadAttMod()).renderStaffHolidayView(host, ctx);
}

export async function renderEmployeeExtensionsView(host, tab, ctx) {
  return (await loadAttMod()).renderEmployeeExtensionsView(host, tab, ctx);
}

export async function persistLeaveBalanceRows(ctx, state, rows = []) {
  return (await loadAttMod()).persistLeaveBalanceRows(ctx, state, rows);
}

export async function renderStaffLeaveView(host, ctx) {
  return (await loadAttMod()).renderStaffLeaveView(host, ctx);
}

export async function renderStaffManagementView(host, ctx) {
  return (await loadStaffMod()).renderStaffManagementView(host, ctx);
}

export async function renderStaffReportsView(host, ctx) {
  return (await loadStaffMod()).renderStaffReportsView(host, ctx);
}

export async function renderStaffPerformanceAppraisalView(host, ctx) {
  return (await loadPaMod()).renderStaffPerformanceAppraisalView(host, ctx);
}

export async function renderDriverScheduleView(host, ctx) {
  return (await loadDrvMod()).renderDriverScheduleView(host, ctx);
}

export async function renderDriverManagementView(host, ctx) {
  return (await loadDrvMod()).renderDriverManagementView(host, ctx);
}

export async function renderDriverReportsView(host, ctx) {
  return (await loadDrvMod()).renderDriverReportsView(host, ctx);
}

export async function renderVehicleReportsView(host, ctx) {
  return (await loadDrvMod()).renderVehicleReportsView(host, ctx);
}

export async function importDriverScheduleAction(ctx, opts = {}) {
  return (await loadDrvMod()).importDriverScheduleAction(ctx, opts);
}

export async function exportDriverScheduleTemplateXlsx(ctx) {
  return (await loadDrvMod()).exportDriverScheduleTemplateXlsx(ctx);
}

export async function renderStationeryInputView(host, ctx) {
  return (await loadStkMod()).renderStationeryInputView(host, ctx);
}

export async function renderStationeryStockView(host, ctx) {
  return (await loadStkMod()).renderStationeryStockView(host, ctx);
}

export async function renderStationeryReportsView(host, ctx) {
  return (await loadStkMod()).renderStationeryReportsView(host, ctx);
}

export async function renderStationeryMaterialsView(host, ctx) {
  return (await loadStkMod()).renderStationeryMaterialsView(host, ctx);
}

export async function importStationeryMasterAction(ctx, opts = {}) {
  return (await loadStkMod()).importStationeryMasterAction(ctx, opts);
}

export async function importStationeryMovementsAction(ctx, opts = {}) {
  return (await loadStkMod()).importStationeryMovementsAction(ctx, opts);
}

export async function clearStationeryStockAndMovementsAction(ctx) {
  return (await loadStkMod()).clearStationeryStockAndMovementsAction(ctx);
}

export async function renderOpsSettingsView(host, ctx) {
  return (await loadSetMod()).renderOpsSettingsView(host, ctx);
}

export async function purgeUploadedAttendanceData(ctx, password = '') {
  return (await loadSetMod()).purgeUploadedAttendanceData(ctx, password);
}
