# Progress Log

## Phase 1: AI Studio Migration
- [x] Inspected project files and identified Node.js Express static application (`server.js`).
- [x] Removed `bun.lock`, verified `.env.example` (`PORT=3000`) and port 3000 binding (`0.0.0.0:3000`).
- [x] Confirmed baseline dependencies (`express`, `leaflet`, `xlsx`) and server boot.

## Phase 2: Deep Codebase Audit & Analysis (15 User Requirements)
- [x] **Req #1 (Candidate List Import — All Columns)**:
  - Audited `workspace-logic.js` (`CANDIDATE_IMPORT_HEADERS`, `parseCandidateImportRows`), `admin.js` (`STAGE2_FIELD_ORDER`, `renderSystemImport`), and `applicant.js` (`collect`).
  - Identified that `CANDIDATE_IMPORT_HEADERS` currently covers only 14 basic fields instead of all Candidate List (`applicants` + `application_data`) fields (identity, KTP address breakdown, domicile, parents, siblings 2–4, spouse, children 1–3, education SD–Universitas, languages 1–4, hobbies, work experience 1–3, salary/benefits/start readiness, emergency reference, Q&A 1–3, agreement, stage, source).
- [x] **Req #2 (All Table Searches Stop After 1 Character)**:
  - Audited every table/filter search binding across `admin.js` and `ops-views.js`.
  - Root cause found in 7 views where `input` handlers replace `host.innerHTML` completely on keystroke (destroying the `<input type="search">` element & cursor):
    1. `ops-views.js`: `#ops-staff-search` (`renderStaffManagementView`)
    2. `ops-views.js`: `#ops-srep-search` (`renderStaffReportsView`)
    3. `ops-views.js`: `#ops-atk-search` (`renderStationeryStockView`)
    4. `ops-views.js`: `#ops-plan-search` (`renderStationeryReportsView`)
    5. `ops-views.js`: `#mat-search` (`renderStationeryMaterialsView`)
    6. `admin.js`: `#stage1-map-search` (`renderStage1MapCard` — also tears down Leaflet map)
    7. Verified `#vacancy-search`, `#district-search`, `#contract-search`, `#ops-atk-mv-search`, and `bindSearch()` views. Also checked `triggerBackgroundRevalidate()` focus/search guards.
- [x] **Req #3 (Stock Movement Order Workflow)**:
  - Audited `ops-views.js` (`renderStationeryInputView`, `openTransactionModal`), `stationery-logic.js`, and Supabase `stationery_movements` / `stationery_items` schema.
  - Planned order-header architecture: table columns `Nomor Order Barang` (auto-generated `OB-YYYYMMDD-NNN`), `Tanggal`, `Departemen`, `Jumlah Item` (auto), `Status` (`posted` / `draft`), `Aksi` (`Edit` = all users for `draft`, `Unpost` = Root Admin only for `posted`, plus view details).
  - Historical movements normalized cleanly into `posted` orders grouped per date & department. Modal `Simpan` replaced by **Post** (+ **Simpan Draft**), locking posted orders until Root Admin clicks **Unpost**.
- [x] **Req #4 (Searchable Candidate Dropdowns)**:
  - Audited candidate & PIC dropdowns in `admin-modals.js` (`openInterviewModal` `candidate_key` & `pic_value`, `openInvitedModal` `linked_applicant_id`) and `admin.js`.
  - Designed reusable `enhanceSearchableSelect` combobox widget synced seamlessly with native `<select>` elements.
- [x] **Req #5 & #6 (Contract Salary Rule & Guidance Removal)**:
  - Audited `contract-modal.js` (`#pkwt-umk-tier-hint` + `select[name="salaryTier"]`), `admin-modals.js` (`#int-salary-tier-hint` + `select[name="salary_tier"]`), and `contract-logic.js`.
  - Confirmed exact hint text to remove and dropdown options to restrict strictly to `5 rangkap` (`below_umk`) and `1 rangkap` (`umk_or_above`) with zero extra text.
- [x] **Req #7 & #15 (Clean UI)**:
  - Grepped helper/guidance text across `index.html`, `admin.js`, `admin-modals.js`, `contract-modal.js`, and `ops-views.js` for removal of unnecessary instructional copy.
- [x] **Req #8 (User Management Flexible Menu Permissions)**:
  - Audited `renderUserManagement` (`admin.js`), `openUserModal` (`admin-modals.js`), `applyAdminProfileUi`, `renderDashboard`, `loadView`, and sidebar groups (`index.html`).
  - Designed per-user checklist permissions persisted via `portal_settings` (`user_menu_permissions_v1`) + Demo localStorage fallback, enforced in sidebar, dashboard cards, and route guard.
- [x] **Req #9 & #10 (Lead Register Columns & WhatsApp -> Final Interview Sent to OS)**:
  - Audited `renderStage1` / `renderStage1RecordCard` (`admin.js`) and `resolveLeadUnifiedStatus` / `deriveCandidateProgress` (`workspace-logic.js`).
  - Confirmed column order: `Applicant Name`, `Position`, `Source`, `Score`, `Action` (`Edit`, `Delete`, `WhatsApp`), `CV`, `Status`, `Tempat Tinggal`, `Q1`, `Q2`, `Q3`, ...
  - Planned WhatsApp click action: opens WhatsApp link AND auto-upserts `Final Interview` record (`decision: 'Sent to OS'`, `pic_name: 'Samsul Hariyadi'`, blank other fields), immediately updating status badge.
- [x] **Req #11 (Performance & UX Optimization)**:
  - Audited partial DOM rendering vs full re-renders, Leaflet tear-downs on filter, debounced inputs, sticky columns, and asset sizes.
- [x] **Req #13 & #14 (PWA Installability & Automatic Live Updates)**:
  - Read `pwa_integration` skill. Audited `index.html`, `sw.js`, `assets/js/cache.js`, `server.js`.
  - Planned `/manifest.webmanifest`, standard `192x192` / `512x512` / maskable PNG icons + `180x180` apple-touch-icon, `server.js` `.webmanifest` MIME type, in-app Install PWA button + prompt modal, and automatic update detection (`/api/version` polling, `BroadcastChannel`, SW `SKIP_WAITING` + `controllerchange`, loop-safe reload).
- [x] **Pre-existing Test Check**:
  - Identified pre-existing date mismatch in `tests/ops-logic.test.mjs:598` (missing `tx_date: '2026-11-10'` causing IN transaction to fall into December instead of November `2026-11`).

## Phase 3: Implementation Status
- [x] Step 2: Fix all table searches & add searchable candidate dropdowns (`common.js`, `workspace.css`, `admin-modals.js`, `contract-modal.js`, `ops-views.js`, `admin.js`)
- [x] Step 3: Full Candidate List Import, Lead Register columns & WhatsApp auto-OS, Contract 1/5 rangkap & hint removal (`workspace-logic.js`, `admin.js`, `admin-modals.js`, `contract-modal.js`)
- [x] Step 4: Stock Movement Order workflow (Post / Draft / Root Admin Unpost & legacy normalization)
- [x] Step 5: User Management flexible menu permissions, Clean UI & performance optimizations
- [x] Step 6: PWA manifest/icons, Install App button & auto-update across all users
- [x] Step 7: Unit tests updated and verified cleanly (`82/82` passed via `node --test tests/*.mjs`: `46/46` recruitment & portal tests + `36/36` ops & stationery tests)

## Phase 4: Build, Lint & Runtime Verification
- [x] Verified syntax across `server.js`, `sw.js`, and all `assets/js/*.js` modules (`node --check`, fixed duplicate variable declaration in `ops-views.js` `renderStaffManagementView`).
- [x] Verified Candidate List import sample extended fields, Stock Movement Order Barang Post/Draft/Unpost workflow, SLOC alias search, and Lead Register WhatsApp Final Interview (`Sent to OS`, PIC `Samsul Hariyadi`) regression tests.
- [x] Executed `compile_applet` + `lint_applet` (passed), restarted dev server cleanly, and verified HTTP 200 & MIME headers on `/` (`text/html`), `/manifest.webmanifest` (`application/manifest+json`), `/sw.js` (`application/javascript`, `no-store`), `/api/version`, and `/assets/img/pwa-192.png` (`image/png`).

## Phase 5: Report ATK, Purchase Plan & Stock Movement Table Refinements
- [x] Audited `workspace.css` & `ops-views.js`:
  - `.atk-compact-table` used `width: 100%` without outer grid lines, causing `Nama Item` to expand into all remaining width (~700px) in `1. Report Stock Periodik` and `Purchase Plan Suggestion` and leaving rows without separating borders.
  - `.atk-matrix-table.atk-matrix-fit` used `width: 1%` on `.col-dept-fit` with `min-width: 100%`, causing uneven department column widths across departments and between Tab 2 (`Barang Keluar Per Departemen`) and Tab 3 (`Barang Terfavorit`).
  - `renderStationeryInputView` lacked grid lines matching the report tables and needed a second `Rincian Barang` card showing `Tanggal`, `Type`, `Departemen`, `Item`, `Qty`, `Satuan`, `Keterangan`, `Status` with separating lines.
- [x] Apply CSS width constraints, consistent `104px` department columns across Tab 2 & 3, and row/cell grid borders across Report Stock Periodik, Purchase Plan Suggestion, and Stock Movement Input.
- [x] Add `flattenStationeryOrderLines` / `filterStationeryOrderLines` and render the `Rincian Barang` card in Stock Movement Input with partial search filtering.
- [x] Executed full unit test suite (`83/83` passed via `node --test tests/*.mjs`), `node --check` on all JS modules, `compile_applet` + `lint_applet`, and restarted dev server cleanly.

## Phase 6: Row-Only Table Borders, Sidebar Install Cleanup & Stock Movement Switcher Cards
- [x] Audited CSS (`workspace.css`, `app.css`), `index.html`, `driver-reports.js`, and `ops-views.js`:
  - Found vertical `border-right` lines in `.stf-matrix-table`, `.stf-meal-table`, `.atk-matrix-table`, `.atk-compact-table`, and `.atk-grid-table`; Candidate List (`.data-table`) uses horizontal `border-bottom` row lines only.
  - Identified `#pwa-install-btn-sidebar` directly above `#logout-btn` (`Sign Out`) in `/index.html`.
  - Reviewed `renderDriverReportsView` `.drv-report-cards` 2-card switcher pattern to switch between `1. Order Barang` and `2. Rincian Barang` in `renderStationeryInputView` so only 1 table renders at a time.
- [x] Remove vertical column borders across all screen tables and ensure horizontal row lines consistently.
- [x] Remove `#pwa-install-btn-sidebar` above Sign Out (keeping topbar & login PWA install triggers).
- [x] Convert `renderStationeryInputView` to render top clickable `.drv-report-cards` switcher cards + single active table.
- [x] Executed full unit test suite (`83/83` passed via `node --test tests/*.mjs`), `node --check` on all JS modules, `compile_applet` + `lint_applet`, and restarted dev server cleanly.

## Phase 7: Reholz Candidate Portals & HRMS Two-Way Sync Audit
- [x] **Audit Part 1 — Reholz Theme & Candidate Portals (`/reholz/apply`, `/reholz/form`, `/reholz/disc`)**:
  - Inspected `templates/application-master-reholz.html`, `assets/contracts/company-masters.json`, `assets/css/app.css`, and `assets/css/mitra-theme.css`.
  - Confirmed exact Reholz palette: Forest Green `#007850`, Deep Forest `#004C33` / `#003D29`, Light Mint `#EAF3ED` / `#F4FAF6`, Canvas `#F4F8F5`, Amber/Brass `#B77932`, Inks `#1E2B23` / `#33463A` / `#5E6E63`, Borders `#DCE7DE` / `#9CC2AB`.
  - Confirmed original PNG logos (`assets/img/logo-reholz-green.png`, `assets/img/logo-reholz-light.png`) exist and MUST be used directly without SVG rewriting (`tests/logic.test.mjs:1130-1131`).
  - Checked `/apply/index.html`, `/form/index.html`, `/disc/index.html`, `assets/js/applicant.js`, `assets/js/disc.js`, `assets/js/vacancy-logic.js`, and `assets/js/admin.js`:
    - `apply/index.html` has unit test assertions checking inline token strings (`isQuestionVisible`, `createPublicSupabaseClient`, `submit_stage1_application_public`, etc.), so `/apply/index.html` stays intact while adding lightweight `?brand=reholz` detection and creating `/reholz/apply/index.html`, `/reholz/form/index.html`, `/reholz/disc/index.html` (plus `/apply/reholz`, `/form/reholz`, `/disc/reholz` routes in `server.js`).
    - Stage 2 `applicant.js` links `../disc/` on completion, which automatically routes `/reholz/form/` -> `/reholz/disc/`!
    - Stage 1 & Stage 2 submissions tag `_brand: 'reholz'` inside `experience_details` / `application_data` (plus Stage 1 WhatsApp header `PT. RADIN MITRA LESTARI (REHOLZ)`), so all candidates land in the same unified Dashboard/Lead Register/Candidate List/DISC Assessment without requiring SQL schema changes.
    - `admin.js` Recruitment Portal Overview & Share Vacancy modal will offer Brand switch (`Mitra` vs `ReHolz`) to copy/open `/apply/`, `/form/`, `/disc/` or `/reholz/apply/`, `/reholz/form/`, `/reholz/disc/`.
- [x] **Audit Part 2 — Employee Directory <-> HRMS Sync & Approval Queue**:
  - Inspected `admin.js` (`renderEmployees`, lines 4113–4506), `workspace-logic.js` (`EMPLOYEE_TABLE_HEADERS`, `formatEmployeeExportRow`, `normalizeEmployeeRecordUppercase`), `ops-views.js` (`renderEmployeeExtensionsView`), and `attendance-logic.js` (`computeEmployeeDirectoryDelta`).
  - Inspected live HRMS Apps Script deployment (`https://script.google.com/.../exec`) read-only via `goog.script.init`:
    - Confirmed HRMS exposes internal `google.script.run` functions: `login(email, password, clientInfo)`, `getEmployees(token)`, `addEmployee(token, data)`, `updateEmployee(token, rowNumber, data)`, plus `doGet` (HTML UI) and `doPost` (currently WhatsApp webhook only).
    - Confirmed HRMS `preferredOrder` uses the exact same 18 employee columns as Workspace (`NAMA`, `NIK`, `DEPARTEMENT`, `TGL MASUK`, `JABATAN`, `MULAI KONTRAK`, `KONTRAK BERAKHIR`, `ALAMAT`, `NIK2`, `TEMPAT LAHIR`, `TANGGAL LAHIR`, `NO. TELP`, `STATUS`, `PENDIDIKAN`, `JENIS KELAMIN`, `AGAMA`, `HOME BASE`, `PERUSAHAAN`).
    - Confirmed HRMS topbar has `.topbar-date-tools` next to `#cutiReminderButton` for placing the HR&GA Sync Notification Bell & Diff Review Modal.
  - Architecture planned:
    - Workspace side: `server.js` proxy routes (`/api/hrms/pull`, `/api/hrms/post`) to avoid Apps Script CORS/302 issues and avoid storing credentials in client JS; pure logic module `assets/js/hrms-sync-logic.js` for 18-column normalization & diffing; modal in `admin-modals.js` + button **"Sinkronkan dengan HRMS"** in `admin.js` (`renderEmployees`) allowing field-level conflict resolution (`Workspace` vs `HRMS` vs `Skip`) and **Post** to HRMS queue (plus applying any chosen HRMS->Workspace updates locally).
    - HRMS side (code-only, no remote edits): deliver `docs/hrms-sync-apps-script.gs` & `docs/HRMS_SYNC_GUIDE.md` containing `doPost` sync API (`hrms_sync_pull` & `hrms_sync_post`), `_HRGA_SYNC_QUEUE` sheet storage, and HRMS UI notification bell + diff comparison + Approve/Reject modal.
- [x] Step 3: Created `assets/css/reholz-theme.css` (`#007850` / `#004C33` / `#B77932`, zero `backdrop-filter: blur`, natural PNG logo colors via `filter: none`), shared `assets/js/apply-stage1.js`, and dedicated `/reholz/apply/index.html`, `/reholz/form/index.html`, `/reholz/disc/index.html` portals using original `assets/img/logo-reholz-green.png`; updated `/apply/index.html`, `vacancy-logic.js` (`_brand`/`_company` filtering + `PT. RADIN MITRA LESTARI (REHOLZ)` WhatsApp format), `applicant.js`, `disc.js`, `admin.js` (`.brand-tag-reholz` badges, `dash-brand-filter`, `share-brand` Mitra/ReHolz switcher, excluding `_`-prefixed internal keys from Stage 2 dynamic columns), `workspace.css`, and `server.js` (`/reholz/*` cache headers, pre-warm cache, `/apply|form|disc/reholz` + missing-trailing-slash 302 redirects).
- [x] Step 4: Created `assets/js/hrms-sync-logic.js` (18-column normalization/mapper, `normalizeEmployeeMatchKey` compact NIK matcher, diff/identical/workspace-only/hrms-only engine, execution plan separator), `.env.example` blank placeholders, SSRF-validated `/api/hrms/pull` & `/api/hrms/post` proxy routes in `server.js`, interactive diff resolver modal `openHrmsSyncModal` in `admin-modals.js`, and **Sinkronkan dengan HRMS** button in `admin.js` (`renderEmployees`) + `.hrms-sync-*` styles in `workspace.css`.
- [x] Step 5: Drafted manual-paste Google Apps Script deliverables without modifying remote HRMS (`docs/hrms-sync-apps-script.gs` with `handleHrgaSyncPost_`, `_HRGA_SYNC_QUEUE` sheet storage, `getPendingHrmsSyncQueue`, `approveHrmsSyncBatch`, `rejectHrmsSyncBatch`; `docs/hrms-sync-ui-snippet.html` topbar notification bell `#hrgaSyncNotifBtn` + `#hrgaSyncModal`; `docs/HRMS_SYNC_GUIDE.md` 4-step guide). Zero credentials embedded anywhere in codebase.
- [x] Step 6: Fixed `normalizeEmployeeMatchKey` in `hrms-sync-logic.js` for spaced/short NIK matching across Workspace & HRMS, added unit & server integration assertions in `tests/logic.test.mjs`, passed all `node --check` checks and `90/90` tests via `node --test tests/*.mjs`.

## Phase 8: SPM Removal, GitHub Pages Path Audit, Static HRMS Fallback & UI Clean
- [x] Removed SPM Assessment completely (`/spm/index.html` deleted, removed sidebar link in `index.html`, removed `4:'spm/'` in `common.js`, removed `tahap-4` from `404.html`, removed `/spm` routes/prewarm from `server.js`, cleaned comments in `app.css` & `mitra-theme.css`, updated sidebar order assertion in `tests/logic.test.mjs`).
- [x] Audited GitHub Pages (`/ws/...`) compatibility & Mitra portals: confirmed `/apply/`, `/form/`, `/disc/` remain 100% intact for Mitra; replaced root-absolute `/reholz/disc/` in `applicant.js` with `new URL(..., new URL('../../', import.meta.url))` so `/ws/` subpath is never stripped; added GitHub Pages static host guard in `apply-stage1.js`; added `/apply|form|disc/reholz` and `/reholz` redirect support in `404.html`.
- [x] Audited live HRMS endpoint: verified unmodified HRMS `doPost` currently replies `{"success":true,"received":true,"message":"Tidak ada entry."}` and `doGet` serves HTML only (requiring `HrgaSync.gs` installation in Apps Script before live API sync works); updated `server.js` and `admin-modals.js` with clear unmodified-Apps-Script error detection + automatic direct CORS `text/plain` POST fallback when `/api/hrms/*` returns 404/405 on static hosts.
- [x] Applied UI Clean pass to `reholz/apply/index.html`, `admin.js`, and `admin-modals.js`, verified `90/90` tests + `compile_applet` + `lint_applet`.

## Phase 9: Rekap Workbook Normalization & Date Range Filters
- [x] Created `scripts/normalize-rekap.mjs` and generated manual Data Import workbooks:
  - `Normalized_Candidate_List_Import.xlsx` (`Candidate List`: 69 valid 16-digit NIK rows with `created_at` timestamps, KTP/domicile addresses, age, phone/education/work normalization; `Perlu_Review_KTP`: 4 excluded rows missing/invalid 16-digit NIK + 1 flagged birth-year anomaly).
  - `Normalized_DISC_Assessment_Import.xlsx` (`DISC Assessment`: 60 valid rows mapped to Q1..Q24 `A|B|C|D` + `Completed Date` verified 68/68 against source `Hasil`; `Perlu_Review_NIK`: 8 excluded rows lacking valid Applicant Form NIK match).
- [x] Added date range filtering (`Dari` – `Sampai` + Reset) for CV Screening (`#scr-date-from`, `#scr-date-to`, `DATE` column, `openCvScreeningModal` date field, migration `database/migrations/20261206_hrga_v13_cv_screening_date.sql`) and Tracking & Report (`#trk-date-from`, `#trk-date-to`, filtered Summary + Detail tables, XLSX export, and Print Report period header).
- [x] Updated unit & integration tests (`tests/logic.test.mjs`) verifying workbook round-trip parsing and date-range aggregation/report logic.
- [x] Updated all paginated tables (`admin.js`, `ops-views.js`, `workspace-logic.js`) and row-capped tables (Delta Check, Stock Movement Order/Rincian Barang) to default to **All Rows** (`'all'`).

## Phase 10: Recruitment Month-Period Filtering, Card Switchers & Lightweight Caching
### Step 1: Reading & Deep Analysis
- [x] **Audited All Recruitment Views & Tables (`index.html`, `assets/js/admin.js`, `assets/js/workspace-logic.js`, `assets/css/app.css`, `assets/css/workspace.css`)**:
  - Identified all 7 Recruitment views under `Recruitment` sidebar group: `invited` (Invited & CV Screening), `stage1` (Lead Register), `stage2` (Candidate List), `stage3` (DISC Assessment), `interview` (Interview Pipeline), `tracking` (Tracking & Report), `print` (Application Print).
  - **`invited` (`renderInvitedView`, `admin.js:3320`)**: Currently renders 2 stacked tables on 1 page (`Invited Candidates` + `CV Screening`). `CV Screening` has `#scr-date-from` / `#scr-date-to` defaulting to `''` (all records), while `Invited Candidates` has no period filter. Target: convert to `.stage1-card-switch` 2-card switcher (**Invited Candidates** & **CV Screening**) so only 1 active table renders per view, defaulting to current month (`1–31`) with month picker + `All Periode`.
  - **`interview` (`renderInterviewView`, `admin.js:3823`, `renderInterviewStageCard`, `admin.js:3757`)**: Currently renders all 5 stage cards (`HR 1`, `HR 2`, `User 1`, `User 2`, `Final Interview`) simultaneously in `.interview-grid`, each truncated via `.slice(0, 5)`. Target: convert to stage switcher cards (`.stage1-card-switch` / `.stage1-switch-card`) so only 1 stage table renders at a time, defaulting to current month (`1–31`) + `All Periode`, and displaying **all rows** in the selected month (`renderChunkedRows`, search + `All Rows` pagination) without `.slice(0, 5)`.
  - **`stage1` (`renderStage1`), `stage2` (`renderStage2`), `stage3` (`renderStage3`), `tracking` (`renderTrackingView`), `print` (`renderPrint`)**: Currently process and render all historical records across all months on initial open (`trackingDateRange` defaults to `{ startDate: '', endDate: '' }`, others have no period filter). Target: add shared Month Period selector (defaulting to current month `YYYY-MM`, range `01` to last day of month `28/29/30/31`) + `All Periode` option across every Recruitment view (`invited`, `stage1`, `stage2`, `stage3`, `interview`, `tracking`, `print`), syncing `#scr-date-from`/`#scr-date-to` and `#trk-date-from`/`#trk-date-to` cleanly.
- [x] **Audited Caching & Derivation Hotspots (`assets/js/cache.js`, `assets/js/admin.js:1150-1328`, `database/migrations/20261120_hrga_workspace_v2.sql:344-392`)**:
  - `fetchAndCacheFreshSnapshot()` always fetches all 7 Supabase tables (`applicants`, `employees`, `stage1Leads`, `interviews`, `invitedCandidates`, `cvScreenings`, `portal_settings`) and unconditionally runs `cacheSet('workspace_snapshot', ...)` (serializing a monolithic multi-MB JSON object in IndexedDB even when `changed === false`).
  - `DATA_CACHE_TTL_MS` is only 2 minutes (`120000` ms) and single-entity mutations (`saveStage1`, `saveInvited`, `saveScreening`, `saveInterview`, `saveStage2`) call `invalidateDataCache()` which deletes the entire `workspace_snapshot` and forces a full 7-table reload.
  - `renderStage1`, `renderStage2`, `renderInvitedView`, `renderTrackingView` recompute full scoring/QA (`recalculateLeadScore`, `extractLeadQaAnswers`), `buildInvitedCandidatesViewRows`, `buildUnifiedTrackingRows`, and `stage2FieldKeys` on every re-render/tab switch without data-revision memoization.
  - Designed multi-layer lightweight caching plan:
    1. Partition IndexedDB cache per slice (`ws_meta_v2`, `ws_applicants_v2`, `ws_employees_v2`, `ws_stage1_v2`, `ws_interviews_v2`, `ws_invited_v2`, `ws_screenings_v2`) with conditional dirty-slice writes (`cacheSet` ONLY on changed slices + slimmed payloads) and clean migration/cleanup of legacy `workspace_snapshot`.
    2. Selective single-table refresh helpers (`refreshSlice('stage1Leads' | 'invited' | 'cvScreenings' | 'interviews' | 'applicants' | 'employees')`) so edits/deletes only re-fetch the mutated table and keep all other slices warm in memory & IndexedDB.
    3. Longer smart cache TTL (`DATA_CACHE_TTL_MS = 5 * 60 * 1000`, `SNAPSHOT_MAX_AGE_MS = 30 * 60 * 1000`) + stronger slice signatures (count + max `updated_at`/`created_at` + id sample).
    4. Revision-based memoization (`dataRevision`) for `buildInvitedCandidatesViewRows`, `buildUnifiedTrackingRows`, `getStage1PreparedEntries` (with `WeakMap` lead score cache), and `stage2FieldKeys`.
- [x] **Checked Existing Test Contracts (`tests/logic.test.mjs`)**:
  - `tests/logic.test.mjs:2498-2499` requires `#scr-date-from`, `#scr-date-to`, `#trk-date-from`, `#trk-date-to` in `admin.js`.
  - `tests/logic.test.mjs:2098` & `tests/ops-logic.test.mjs:2201` locate `function renderStage1RecordCard(` and `function renderStage1MapCard(`.
  - `tests/logic.test.mjs:2513-2514` verifies `7` occurrences of `let ...PageSize = 'all'` and no numeric pageSize defaults.
  - Plan to preserve all existing test contracts while keeping custom date range inputs synchronized with Month Period selector.
### Step 2: Month-Period Helpers (`assets/js/workspace-logic.js`)
- [x] Added `getMonthDateBounds`, `formatMonthPeriodOptionLabel`, `collectAvailableMonthKeys`, `detectMonthKeyFromDateRange`, and `filterRecordsByMonthPeriod` for current-month (`1–31`) default and `All Periode` fast filtering.

### Step 3: Lightweight Partitioned Caching & Revision Memoization (`assets/js/cache.js`, `assets/js/admin.js`)
- [x] Added single-transaction batch IDB helpers (`cacheGetMany`, `cacheSetMany`, `cacheDeleteMany`) in `assets/js/cache.js`.
- [x] Partitioned snapshot caching in `assets/js/admin.js` into per-slice keys (`ws_v2_meta`, `ws_v2_applicants`, `ws_v2_employees`, `ws_v2_stage1`, `ws_v2_interviews`, `ws_v2_invited`, `ws_v2_screenings`) with dirty-slice-only writes (`syncWorkspaceSliceCache`), legacy `workspace_snapshot` migration/cleanup, and longer TTLs (`DATA_CACHE_TTL_MS = 5m`, `SNAPSHOT_MAX_AGE_MS = 30m`).
- [x] Replaced full 7-table `invalidateDataCache() + loadView(..., true)` reloads on Recruitment mutations with selective single-slice refreshes (`refreshWorkspaceSlices`) and in-memory revision bumps (`dataRevision`, `recruitConfigRevision`).
- [x] Added revision-keyed memoization for `getLeadScoreDisplay` (`WeakMap`), `getMemoizedInvitedRows`, `getMemoizedTrackingRows`, and `getMemoizedStage2FieldKeys`.

### Step 4: Month-Period Filters (Current Month `1–31` + `All Periode`) & Card Switchers (`assets/js/admin.js`)
- [x] Added current-month default filter + `All Periode` selector across all 7 Recruitment views (`stage1`, `stage2`, `stage3`, `invited`, `interview`, `tracking`, `print`), syncing two-way with `#scr-date-from`/`#scr-date-to` and `#trk-date-from`/`#trk-date-to`.
- [x] Converted `renderInvitedView` to a 2-card `.stage1-card-switch` (`Invited Candidates` vs `CV Screening`) rendering only 1 active table at a time inside `#invited-card-host`.
- [x] Converted `renderInterviewView` to a 5-card switcher strip (`HR 1`, `HR 2`, `User 1`, `User 2`, `Final Interview`) inside `.interview-card-switch`, rendering all rows for the selected month inside `#interview-card-host` (removed `.slice(0, 5)` cap, added search & `All Rows` pagination).

### Step 5: Styling, Unit Tests & Final Verification
- [x] **Styles (`assets/css/workspace.css`)**: Added `.period-month-select`, `.cv-screening-actions .scr-search-input`, `.stage1-card-switch.interview-card-switch` (5-column grid collapsing cleanly to 3/2/1 columns at `<= 1280px` / `<= 760px` / `<= 480px`), and `.interview-stage-switch-card` active styling.
- [x] **Unit & Integration Tests (`tests/logic.test.mjs`)**: Added tests for `getMonthDateBounds` (including leap-year Feb & `all`), `formatMonthPeriodOptionLabel`, `collectAvailableMonthKeys`, `detectMonthKeyFromDateRange`, `filterRecordsByMonthPeriod`, batch IDB helpers (`cacheGetMany`, `cacheSetMany`, `cacheDeleteMany`), partitioned `ws_v2_*` slice caching + selective refresh, all 7 Recruitment month-period filters, 2-card `Invited` / `CV Screening` switcher, and 5-card `Interview Pipeline` switcher without `.slice(0, 5)` truncation.
- [x] **Verification**: `node --check` passed; `node --test tests/*.mjs` passed `92/98` (remaining 6 `ENOENT` are pre-existing local fixture checks on gitignored `.xlsx`/`.sql` files).

## Phase 11: Print Date Clarity, Excel Table Filters, Lead/DISC Statuses, Stock Delete, HRMS Connector Settings, Clean UI & Performance
### Step 1: Codebase Reading & Segment Plan
- [x] **Req #1 (`Tracking & Report` Print Date Clarity)**:
  - Audited `assets/js/print.js` (`buildTrackingReportHtml`, lines 1114–1228). Found `.hero-meta` displays both `Generated: ...` / `Printed ...` and `Period: ...` at equal prominence, causing date ambiguity. Planned fix: make `Period:` prominent when set and remove/shrink generated/printed timestamp from `.hero-meta` (and keep `Period: ${esc(dateRangeLabel)}` contract intact for `tests/logic.test.mjs:2494`).
- [x] **Req #2 (Excel-Like Filter Triggers on ALL Table Headers)**:
  - Audited `assets/js/common.js` (global click-sort handler + `renderChunkedRows`), `assets/js/admin.js`, `assets/js/ops-views.js`, `assets/js/driver-reports.js`, and `tests/logic.test.mjs:2045` (which checks static `<th>...</th>` markup).
  - Planned architecture: attach a lightweight runtime column-filter & sort enhancer in `assets/js/common.js` (with styling in `assets/css/workspace.css`) that automatically injects a clean `.th-filter-btn` into data-table `<th>` elements via `MutationObserver` (without altering static HTML strings or breaking existing tests), flushes `renderChunkedRows`, provides combined `Sort A-Z` / `Sort Z-A` + Excel multi-checkbox value filtering + search + Select All + Reset inside one unobtrusive popover, and skips modal entry grids / action columns / `data-no-filter="true"`.
- [x] **Req #3 (Clean UI — Remove Unnecessary Guidance)**:
  - Audited `.ops-flash-info`, `.subtle`, and helper notes in `assets/js/ops-views.js`, `assets/js/admin-modals.js`, and `assets/js/admin.js`.
- [x] **Req #4 (Remove "jejer" Text on Leads Map)**:
  - Located `<span class="leads-map-jejer-tag">jejer</span>` in `assets/js/admin.js:2456` and unused style `.leads-map-jejer-tag` in `assets/css/workspace.css:5753`.
- [x] **Req #5 (Lead Register `Below Min` / `Qualified` Categorization & `disc completed` Status)**:
  - Audited `assets/js/admin.js` (`renderStage1`, line 2114–2116), `assets/js/apply-stage1.js` (lines 682, 710), `assets/js/workspace-logic.js` (`deriveCandidateProgress`, lines 764–783), and `assets/js/lead-map-logic.js` (`getLeadPinTone`).
  - Planned updates: `Below Min` auto-maps to `'Not Recommended'` -> status `'HR Pretest Not Recommended'`; `Qualified` maps to `'Recommended'` -> `'HR Pretest Recommended'`; DISC completed status label renamed from `'DISC Completed'` to `'disc completed'` across workspace logic & tests.
- [x] **Req #6 (Stock Movement Input Delete with Confirmation Dialog)**:
  - Audited `assets/js/ops-views.js` (`renderStationeryInputView`, `renderOrderRowHtml`, `openOrderDetailModal`, `triggerOrderUnpost`) and `assets/js/stationery-logic.js` (`reversePostedOrderStockEffect`).
  - Planned addition: `Hapus` action button in Order Barang rows & Detail modal using `openConfirmDialog` (`danger: true`), supporting deletion of `draft` orders (all users) and `posted` orders (Root Admin, safely reversing stock via `reversePostedOrderStockEffect` + deleting `stationery_movements` + updating `stationery_items.current_stock`, rejecting with error banner if stock already consumed).
- [x] **Req #7 (HRMS Settings Connector with Masked Password & User-Management-Style Eye Reveal)**:
  - Audited `assets/js/ops-views.js` (`renderOpsSettingsView`), `assets/js/admin.js` (`renderEmployees` `#sync-hrms-employees`, `portal_settings` persistence), and `assets/js/admin-modals.js` (`openHrmsSyncModal`, `openUserModal`, `openPinRevealPrompt`).
  - Planned addition: new `Integrasi HRMS` tab in `Operations & Formulas` (`System & Settings`) storing `hrms_connector_config_v1` (`webAppUrl`, `email`, `password` in `portal_settings` + Demo cache) with masked password (`type="password"`) + `.pin-toggle-btn` eye unlock via `openPinRevealPrompt`; wire saved config into `openHrmsSyncModal` so syncing uses stored credentials automatically without re-prompting.
- [x] **Req #8 (Performance Optimization)**:
  - Audited DOM re-renders, search/filter passes, and Excel table filter scanning; planned memoized row value extraction, chunked flush only on active filter interaction, `Map` / `WeakMap` lookups, and zero redundant layout thrashing.

### Step 2 (Segment A): Print Report Date Clarity & Remove Map "Jejer" Label
- [x] Updated `buildTrackingReportHtml` in `assets/js/print.js` to highlight `Period:` cleanly in `.hero-meta` (`.hero-meta-period`), remove ambiguous `Generated:`/`Printed` from hero metadata, and move a subtle `6.5px` timestamp into `.footer` (`.meta-print-ts`).
- [x] Removed `<span class="leads-map-jejer-tag">jejer</span>` from `assets/js/admin.js` (`renderStage1MapCard`) and removed `.leads-map-jejer-tag` from `assets/css/workspace.css`.

### Step 3 (Segment B): Lead Register Pretest Auto-Categorization & `disc completed` Status
- [x] Updated `deriveCandidateProgress` (`assets/js/workspace-logic.js`) so `DISC Completed` is now `'disc completed'` and Stage 1 recommendations render as `'HR Pretest Recommended'` / `'HR Pretest Not Recommended'` / `'HR Pretest Pending'`.
- [x] Updated `renderStage1` (`assets/js/admin.js`) and Stage 1 submission (`assets/js/apply-stage1.js`) so `Below Min` leads automatically map to `'Not Recommended'` (`HR Pretest Not Recommended`) and `Qualified` leads map to `'Recommended'` (`HR Pretest Recommended`).
- [x] Updated status assertions in `tests/logic.test.mjs` and `tests/ops-logic.test.mjs`.
### Step 4 (Segment C): Stock Movement Input Delete with Confirmation Dialog
- [x] Exported `deleteStationeryOrderFromDataset` in `assets/js/stationery-logic.js` to handle deleting `draft` orders and safely reversing + removing `posted` orders via `reversePostedOrderStockEffect`.
- [x] Added `Hapus` buttons in Stock Movement Input `Order Barang` rows (`.ops-atk-order-delete`) and Detail modal (`#ops-atk-detail-delete`) in `assets/js/ops-views.js`, guarded by `openConfirmDialog` (`danger: true`) and persisting deletions/stock restorations to Supabase & Demo cache.
- [x] Added regression test coverage in `tests/ops-logic.test.mjs`.
### Step 5 (Segment D): HRMS Connector Settings, Masked Password & Zero-Prompt Sync
- [x] Exported `HRMS_CONNECTOR_SETTINGS_KEY`, `DEMO_HRMS_CONNECTOR_KEY`, `normalizeHrmsConnectorConfig`, and `hasCompleteHrmsConnectorConfig` in `assets/js/hrms-sync-logic.js`.
- [x] Added `Integrasi HRMS` tab to `System & Settings` (`assets/js/ops-views.js`) with URL, Email, masked Password (`#set-hrms-password`), and User-Management-style eye reveal (`#set-hrms-password-eye` -> `openPinRevealPrompt`), persisted via `portal_settings` + Demo cache.
- [x] Enhanced `openHrmsSyncModal` (`assets/js/admin-modals.js`) and `#sync-hrms-employees` (`assets/js/admin.js`) with `#hrms-password-eye`, `#hrms-conn-saved-bar` compact bar (`Ambil Ulang Data`, `Edit Koneksi`, `Settings HRMS`), optional `#hrms-save-creds-cb`, and automatic `executeHrmsPull` when credentials are saved (zero password re-prompting).
- [x] Added `.hrms-conn-saved-bar` & `.hrms-save-creds-toggle` styles (`assets/css/workspace.css`) and unit/wiring tests (`tests/logic.test.mjs`).

### Step 6 (Segment E): Universal Excel-Like Table Column Filters & Sort Popover
- [x] Exported `TABLE_FILTER_EMPTY_VALUE`, `extractTableCellFilterValue`, `computeTableHeaderColumnIndices`, `isTableColumnFilterable`, `sortTableByColumn`, `applyActiveTableFilters`, `refreshTableColumnFilters`, and `initExcelTableFilters` in `assets/js/common.js`.
- [x] Added automatic runtime header enhancement via debounced `MutationObserver` on `#admin-shell` & modals (preserving all static `<th>` templates, integrating `Sort A → Z` / `Z → A` + multi-checkbox column value filter + search + `(Pilih Semua)` + `Reset` / `Reset Semua` inside floating `.th-filter-popover`, skipping action/checkbox/input-repeater/print-preview tables, caching extracted row values via `WeakMap`, and auto-flushing `renderChunkedRows` on filter demand).
- [x] Wired `portal:set-sort` handler on `#employee-table` in `assets/js/admin.js` and added compact unobtrusive filter/popover CSS in `assets/css/workspace.css`.
- [x] Added unit and DOM contract assertions in `tests/logic.test.mjs`.

### Step 7 (Segment F): Clean UI Polish & Performance Optimization
- [x] **Clean UI**: Removed unnecessary instructional info banners in `System & Settings` (`PT. Radin Mitra Lestari` hold note & `Logika Minimum Stock` formula box) and shortened verbose delta empty hint in `assets/js/ops-views.js`, preserving real validation errors and confirmation dialogs.
- [x] **Performance**: Added 120ms debouncing to `#ops-atk-mv-search`, `#ops-atk-lines-search`, and `#ops-pr-history-search` in `assets/js/ops-views.js`, and added self-mutation short-circuiting (`isSelfFilterNode`) in `assets/js/common.js` `MutationObserver` plus zero-reflow `WeakMap`-cached cell extraction.

### Step 8: Full Verification
- [x] `node --check` passed on all modules (`assets/js/*.js`, `sw.js`, `server.js`).
- [x] `node --test tests/*.mjs` passed `95/101` (all code, logic, HRMS connector, Stock delete, Excel header filter, Lead/DISC status, and Print tests pass; remaining 6 are pre-existing local fixture checks on gitignored `.xlsx` / `database/migrations/*.sql` files absent from the workspace).
- [x] Verified clean build & lint (`compile_applet`, `lint_applet`) and restarted dev server.

## Phase 12: Order Barang & PR Draft-Only Delete + Root Admin Unpost & HR Pretest/DISC -> Tracking & Report
### Step 1: Deep Audit & Segment Plan
- [x] **Req #1 (Order Barang & Purchase Requisition Delete / Root Admin Unpost)**:
  - Audited `assets/js/ops-views.js` (`renderOrderRowHtml`, `openOrderDetailModal`, `triggerOrderDelete`, `renderPrHistoryRowHtml`, `editorButtonsHtml`, `.atk-draft-delete`, `triggerPrUnpost`) and `assets/js/stationery-logic.js` (`deleteStationeryOrderFromDataset`).
  - Findings:
    1. `renderOrderRowHtml` and `openOrderDetailModal` rendered `Hapus` unconditionally even when `ord.status === 'posted'`, and `deleteStationeryOrderFromDataset` allowed deleting `posted` orders directly.
    2. PR History already hid `.atk-draft-delete` on `posted` and gated `.atk-pr-unpost`/`#ops-pr-unpost` to `isRootAdmin`, but `.atk-draft-delete` deleted drafts without a confirmation dialog and the PR draft editor lacked a delete option for saved drafts / unposted PRs.
  - Plan: Hide all Order Barang & PR delete actions when status is `posted`, forbid `posted` deletion in `deleteStationeryOrderFromDataset` unless unposted first by Root Admin, keep `Unpost` strictly `isRootAdmin`, and enforce `openConfirmDialog` on PR draft delete too.
- [x] **Req #2 (HR Pretest & DISC Completed -> Tracking & Report `HR TEST` Column)**:
  - Audited `assets/js/workspace-logic.js` (`buildUnifiedTrackingRows`, `buildTrackingExportRows`), `assets/js/admin.js` (`getMemoizedTrackingRows`, `getTrackingRowSearch`, `trackingRowHtml`, `getLeadScoreDisplay`), and `assets/js/print.js` (`buildTrackingReportHtml`).
  - Findings:
    1. `leadByApplicantId` in `buildUnifiedTrackingRows` skipped leads when `s.source` was blank, breaking Lead Register -> Applicant continuity.
    2. `buildUnifiedTrackingRows` only tracked `hrTestDone` (DISC) and omitted HR Pretest status (`HR Pretest Recommended` / `HR Pretest Not Recommended` / `HR Pretest Pending`) for Stage 1 leads & pre-DISC applicants, plus hardcoded `Completed` instead of `disc completed` in screen, print, and Excel export renderers.
  - Plan: Export `resolveLeadEffectiveRecommendation`, attach `hrTestLabel`/`hrTestTone`/`hrTestDate` (showing `disc completed` when DISC finished and `HR Pretest ...` from Lead Register otherwise) across `buildUnifiedTrackingRows`, `buildTrackingExportRows`, `admin.js`, and `print.js`.

### Step 2: Order Barang & Purchase Requisition Draft-Only Delete + Root Admin Unpost
- [x] Updated `deleteStationeryOrderFromDataset` (`assets/js/stationery-logic.js`) to forbid deleting non-draft (`posted`) orders unless unposted first.
- [x] Updated `assets/js/ops-views.js`: hid Order Barang row `.ops-atk-order-delete` & Detail modal `#ops-atk-detail-delete` when `status === 'posted'`, guarded `triggerOrderDelete` & delegated handlers to `ord.status === 'draft'`, kept `Unpost` strictly gated to `isRootAdmin`, and added confirmation-dialog delete (`triggerPrDraftDelete` via `openConfirmDialog`) for draft PRs in both PR History and Draft Editor (`#ops-pr-delete-draft`).

### Step 3: HR Pretest & DISC Completed -> Tracking & Report (`HR TEST` Column)
- [x] Exported `resolveLeadEffectiveRecommendation` and updated `deriveCandidateProgress`, `buildUnifiedTrackingRows`, and `buildTrackingExportRows` (`assets/js/workspace-logic.js`) to fix blank-source lead linking and output `HR Pretest Recommended` / `HR Pretest Not Recommended` / `HR Pretest Pending` alongside `disc completed` (`hrTestLabel`, `hrTestTone`, `hrTestDate`).
- [x] Updated `getMemoizedTrackingRows`, `getTrackingRowSearch`, and `trackingRowHtml` (`assets/js/admin.js`) plus `buildTrackingReportHtml` (`assets/js/print.js`) to render `HR Pretest ...` and `disc completed` cleanly in the `HR TEST` column.

### Step 4: Tests & Final Verification
- [x] Updated `tests/ops-logic.test.mjs` and added end-to-end test in `tests/logic.test.mjs`.
- [x] `node --check` passed on all JS modules; `node --test tests/*.mjs` passed `96/102` (remaining 6 are pre-existing `ENOENT` fixture checks on gitignored local `.xlsx`/`.sql` files).
- [x] Executed `compile_applet`, `lint_applet`, and dev server restart cleanly.

## Phase 13: Pretest & DISC Completed Status Label Standardization
- [x] **Plan**: Standardize all occurrences of `HR Pretest Not Recommended` -> `Pretest : Not Recomended`, `HR Pretest Recommended` -> `Pretest : Recomended`, `HR Pretest Pending` -> `Pretest : Pending`, and `disc completed` -> `DISC Completed`, while updating `getLeadPinTone` in `assets/js/lead-map-logic.js` to recognize both spellings.
- [x] **Implementation**: Updated `assets/js/workspace-logic.js`, `assets/js/admin.js`, `assets/js/print.js`, `assets/js/lead-map-logic.js`, `tests/logic.test.mjs`, and `tests/ops-logic.test.mjs`.
- [x] **Verification**: `node --check` passed on all JS modules; `node --test tests/*.mjs` passed `96/102` (remaining 6 are pre-existing `ENOENT` local fixture checks); `compile_applet`, `lint_applet`, and dev server restart succeeded.

## Phase 14: Connect HR Pretest & DISC Completed to Print Tracking & Report Summary + Full Column Audit
### Step 1: Deep Audit & Plan
- [x] Audited `assets/js/workspace-logic.js` (`buildRecruitmentConclusionSummary`, `buildUnifiedTrackingRows`), `assets/js/admin.js` (`renderTrackingView`, `#print-tracking`, `#export-tracking`), and `assets/js/print.js` (`buildTrackingReportHtml`).
- [x] **Findings**:
  1. `buildRecruitmentConclusionSummary` only counted `applicants` with completed DISC in `hrTestCount` (`KPI HR Test` + `Summary Table HR TEST`), completely ignoring `stage1Leads` (`Pretest : Recomended` / `Pretest : Not Recomended` / `Pretest : Pending`) even though Detail rows (`buildUnifiedTrackingRows`) connect them into the `HR TEST` column, and didn't accept `vacancies`/`scoringConfig`.
  2. `#print-tracking` and `#export-tracking` in `assets/js/admin.js` didn't pass `vacancies`/`scoringConfig`, ignored active Excel column filters on the Tracking table, and didn't align Page 1 `Summary` with filtered Page 2 `Detail` rows when search or Excel column filters were active.
  3. In `assets/js/print.js`, KPI #3 still read `HR Test (DISC)`, and `.detail-table .badge` used `white-space: nowrap; text-overflow: ellipsis` inside a `7%` `HR TEST` column, clipping `Pretest : Not Recomended` and `Pretest : Recomended`.
- [x] **Plan**:
  - Update `buildRecruitmentConclusionSummary` to count deduplicated `HR Test` candidates (DISC Completed OR Stage 1 Pretest, using `vacancies`/`scoringConfig`) and export `buildConclusionSummaryFromTrackingRows` for search/column-filtered views.
  - Update `admin.js` (`#print-tracking`, `#export-tracking`, `#tracking-table`) to respect active search & Excel column filters cleanly and pass live `vacancies`/`scoringConfig`.
  - Update `print.js` KPI label (`HR Test`), `<colgroup>` widths (`HR TEST` 9.5%, `DECISION` 9%), and non-clipping `.detail-table .badge` wrapping.

### Step 2: Implementation & Column Audit
- [x] Updated `buildRecruitmentConclusionSummary` (`assets/js/workspace-logic.js`) to track deduplicated `hrTestCandidates` per position (counting both `DISC Completed` and Stage 1 HR Pretest leads without double-counting) and added `buildConclusionSummaryFromTrackingRows` for search/column-filtered exports & printouts.
- [x] Updated `assets/js/admin.js` (`#tracking-table`, `data-tracking-id`, `getTrackingOutputContext`, `#export-tracking`, `#print-tracking`) so search and Excel column filters synchronize Page 1 Summary and Page 2 Detail rows, and passed live `vacancies` + `recruitScoringConfig`.
- [x] Audited and updated `assets/js/print.js` (`buildTrackingReportHtml`): updated KPI card #3 to `HR Test`, widened `HR TEST` (`9.5%`) and `DECISION` (`9.5%`) within 100% `<colgroup>`, and added wrapping on `.detail-table .badge` so `Pretest : Not Recomended`, `Pretest : Recomended`, and `DISC Completed` never truncate.

### Step 3: Verification
- [x] Extended `tests/logic.test.mjs` with Summary & Print alignment assertions (`buildRecruitmentConclusionSummary`, `buildConclusionSummaryFromTrackingRows`, `print.js` & `admin.js` wiring).
- [x] Verified `node --check` on all JS modules, `node --test tests/*.mjs` (`96/102` passed; 6 pre-existing `ENOENT` local fixture checks), `compile_applet`, `lint_applet`, and dev server restart.

## Phase 15: Tracking & Report Sync/Layout, Multi-Interviewer & Dedup, Global `dd-mm-yyyy` Date Format + External Date Recognition
### Segment 0: Deep Codebase Audit & Architecture Plan (Reading & Analysis)
#### Sub-Segment 0.1: File Reading & Audit Log
- [x] Read `PROGRESS.md` (lines 200–268) to align Phase 15 tracking conventions.
- [x] Read `assets/js/common.js` (`idDate`, `parseSortableDateMs`, `renderChunkedRows`, `enhanceSearchableSelect`, `initExcelTableFilters`).
- [x] Read `assets/js/workspace-logic.js` (date parsers/formatters lines 270–340, 1000–1060, 1690–1750; tracking/summary builders 1100–1676; spreadsheet import parsers 1814–2583).
- [x] Read `assets/js/admin.js` (demo seeding & cache slice engine lines 570–955, fetchers & snapshot sync lines 1240–1620, dashboard 1620–1965, invited/screening views 3600–4185, interview pipeline 4182–4587, tracking & report 4592–4889, contract history 6090–6094, data import cards 6639–7520, user management & template manager 10356, 10587–10590).
- [x] Read `assets/js/admin-modals.js` (`openInterviewModal` lines 158–600).
- [x] Read `assets/js/print.js` (`printDate`, `fmtReportDate`, `buildTrackingReportHtml` lines 65, 940–1268).
- [x] Read `assets/js/attendance-logic.js` (`excelSerialToIsoDate`, `parseExcelOrTextDate`, `parseAttendanceDateTime` lines 1–250).
- [x] Read `assets/js/driver-logic.js` (`getDriverPeriodWindow`, `parseDriverScheduleImportRows`) and `assets/js/stationery-logic.js` (`computeNextPurchasePlanWindow`, `normalizeStationeryPrRecords`).
- [x] Read `assets/js/hrms-sync-logic.js` (`normalizeHrmsValue`, `formatWorkspaceEmployeeToHrmsRow`) and audited date rendering across `assets/js/ops-views.js`, `assets/js/driver-reports.js`, `assets/js/applicant.js`, `assets/js/disc.js`.
- [x] Audited `tests/logic.test.mjs` and `tests/ops-logic.test.mjs` for date, contract prose, and slice boundary constraints (verified `tests/ops-logic.test.mjs` slices `ops-views.js` on `function formatIndoLongDate` and `tests/logic.test.mjs` checks `calculateContractDates().displayRange` and PKWT legal body copy).
- [x] Ran workspace-wide date formatter/interpolation greps across `assets/js/` and `tests/` to locate every display & parse site.

#### Sub-Segment 0.2: Root-Cause Findings
- [x] **Req #1 & #6 (Tracking & Report Count Drift / Selisih)**:
  1. `admin.js` Demo-mode `Candidate List`, `Lead Register`, and `DISC Assessment` imports mutated `applicants`/`stage1Leads` in memory without calling `bumpDataRevision()`, leaving `getMemoizedTrackingRows()` stale.
  2. `computeListSignature()` (`admin.js:876`) only inspected `length:first:last`, missing middle-row edits (DISC additions, stage transitions, `updated_at` changes) during background revalidation & IndexedDB slice sync across reloads/versions.
  3. `fetchApplicantsLean`, `fetchStage1Safe`, `fetchInterviewsSafe`, `fetchInvitedSafe`, `fetchCvScreeningsSafe`, and `fetchEmployeesSafe` used static `.limit(200..1000)` queries that can silently truncate after large imports.
  4. `buildConclusionSummaryFromTrackingRows` unconditionally incremented `invitedCount` for every tracking row (ignoring `inviteStatus === 'No Response'` and date range) and failed to scope stage counts by stage date inside `range` the way `buildRecruitmentConclusionSummary` does; `buildRecruitmentConclusionSummary` also dropped `invitedRows` with blank `position` instead of normalizing to `Unspecified` like Tracking rows do.
- [x] **Req #2 (Page 1 Summary Column Uniformity)**: `.summary-table` in `assets/js/print.js` had no `<colgroup>` / `table-layout: fixed`, causing numeric columns to vary unevenly.
- [x] **Req #3 (`POSITION` Column + Remove NIK/Phone)**: Tracking Detail table (`admin.js`), Print Page 2 (`print.js`), Tracking row builder (`workspace-logic.js`), and Tracking Export (`buildTrackingExportRows`) embedded NIK/phone under Candidate Name (`sub` / `'NIK / Phone'`) without a dedicated `POSITION` column next to `NAME`.
- [x] **Req #4 (Menu Interview)**: `openInterviewModal` only handled one stage/interviewer per save, allowed duplicate candidate+position entries in a stage dropdown/save, and `interviewStageRowHtml` lacked a `Delete` action.
- [x] **Req #5 & #6 (Global `dd-mm-yyyy` + External Date Recognition)**: External parsers (`workspace-logic.js`, `attendance-logic.js`, `common.js`, `hrms-sync-logic.js`) and UI/print date formatters (`idDate`, `printDate`, `fmtReportDate`, `generatedAt`, `ops-views.js`, `driver-reports.js`, `applicant.js`, `admin.js`) mixed `yyyy-mm-dd`, `DD/MM/YYYY`, short/long month names, and lacked unified external text/serial/DMY/MDY/ISO timestamp recognition.

### Segment 1: Global `dd-mm-yyyy` Date Format & External Date Recognition
- [x] **Sub-Segment 1.1**: Added `parseExternalDateToIso` + UTC calendar validation, upgraded `formatEnglishDateLong` -> `dd-mm-yyyy`, exported `formatDmyDash`, upgraded `normalizeIsoDateOnly`, `parseSpreadsheetDateToIso`, `parseSpreadsheetTimestampToIso`, and added `created_at` parsing in `parseLeadImportRows` (`assets/js/workspace-logic.js`); exported `formatDmyDash`, aligned `idDate` to `dd-mm-yyyy`, and upgraded `parseSortableDateMs` (`assets/js/common.js`).
- [x] **Sub-Segment 1.2**: Delegated `parseExcelOrTextDate` to `parseExternalDateToIso` and formatted weekly meal period labels as `dd-mm-yyyy` (`assets/js/attendance-logic.js`); formatted purchase plan windows & delegated `parseImportDateValue` (`assets/js/stationery-logic.js`); formatted driver period windows (`assets/js/driver-logic.js`); updated `normalizeHrmsValue` raw Date/serial parsing and `dd-mm-yyyy` formatting (`assets/js/hrms-sync-logic.js`).
- [x] **Sub-Segment 1.3**: Converted UI, preview, signatory, and print date displays to `dd-mm-yyyy` across `assets/js/print.js`, `assets/js/applicant.js`, `assets/js/driver-reports.js`, `assets/js/ops-views.js` (keeping `<input type="date">` ISO values, `data-sort-value` ISO keys, PKWT body copy, and `function formatIndoLongDate` test-slice anchor intact), and `assets/js/admin.js`.

### Segment 2: Tracking & Report Sync, Page 1 Uniform Columns, `POSITION` Column & Remove NIK/Phone
- [x] **Sub-Segment 2.1**: Upgraded `computeListSignature` in `assets/js/admin.js` to hash every record's IDs, timestamps, stages, DISC count/dates, and interview fields; added `WORKSPACE_CACHE_SCHEMA_REV` cache invalidation across version upgrades; added `fetchAllPagedRows` pagination across `fetchEmployeesSafe`, `fetchStage1Safe`, `fetchInterviewsSafe`, `fetchInvitedSafe`, `fetchCvScreeningsSafe`, and `fetchApplicantsLean`; added `bumpDataRevision()` & awaited `invalidateDataCache()` across Candidate List, Lead Register, and DISC Data Imports.
- [x] **Sub-Segment 2.2**: Cleared NIK/phone `sub` from `buildUnifiedTrackingRows`, normalized blank positions in `buildRecruitmentConclusionSummary`, added per-stage date range filtering in `buildConclusionSummaryFromTrackingRows`, and removed `'NIK / Phone'` from `buildTrackingExportRows` (`assets/js/workspace-logic.js`).
- [x] **Sub-Segment 2.3**: Added `POSITION` column beside `NAME` and removed NIK/phone subline across `#tracking-table` + `trackingRowHtml` + `trackingSheet['!cols']` (`assets/js/admin.js`); added uniform `10%` `<colgroup>` widths + `table-layout: fixed` to Page 1 `.summary-table` and updated Page 2 `.detail-table` to 14 columns with `POSITION` beside `NAME` and zero NIK/phone (`assets/js/print.js`).

### Segment 3: Interview Pipeline Multi-Interviewer, Stage+Position Dedup & Delete
- [x] **Sub-Segment 3.1**: Export `resolveInterviewCandidateIdentity`, `doInterviewCandidatesMatch`, `hasDuplicateInterviewForStage`, and `filterAvailableInterviewCandidates` in `assets/js/workspace-logic.js` enforcing per-stage + applied-position uniqueness.
- [x] **Sub-Segment 3.2**: Upgrade `openInterviewModal` in `assets/js/admin-modals.js` with `+ Tambah Interviewer` multi-row support, stage+position candidate dropdown exclusion, per-row conditional Final Interview fields, and full multi-row duplicate validation.
- [x] **Sub-Segment 3.3**: Wire multi-entry routing per stage + `Delete` row button (`data-interview-delete`) & confirmation handler in `assets/js/admin.js`.

### Segment 4: Automated Verification, Regression Suite & Progress Closure
- [x] **Sub-Segment 4.1**: Added comprehensive Phase 15 tests in `tests/logic.test.mjs` and `tests/ops-logic.test.mjs` covering external date parsing (`parseExternalDateToIso`, `parseLeadImportRows`, HRMS sync, `parseExcelOrTextDate`), `dd-mm-yyyy` display (`formatDmyDash`, `idDate`, operational windows), Tracking & Conclusion summary 1:1 parity (`buildConclusionSummaryFromTrackingRows` including blank positions, `No Response` parity, date-scoped stages), Print Page 1 uniform `10%` columns & Page 2 `POSITION` column without NIK/phone, multi-interviewer stage routing (`+ Tambah Interviewer`), stage+position deduplication, and interview row delete restoration.
- [x] **Sub-Segment 4.2**: Verified `node --check` on all JS modules (`server.js`, `sw.js`, `assets/js/*.js`, `tests/*.mjs`), ran `node --test tests/logic.test.mjs tests/ops-logic.test.mjs` (`4/4` Phase 15 suites passed; `100/106` total passed, remaining `6` are pre-existing local fixture `ENOENT` checks for gitignored `.xlsx`/`database/migrations/*.sql`), executed `compile_applet` + `lint_applet`, restarted dev server, and confirmed HTTP 200.

## Phase 16: Interview Menu — Position Column, Add/Edit Fix & Performance Optimization
### Segment 0: Deep Audit & Architecture Plan
- [x] **Sub-Segment 0.1 (Files Inspected)**: Audited `assets/js/admin.js` (`renderInterviewView`, `interviewStageRowHtml`, `buildUnifiedInterviewCandidates`, `loadAdminModalsModule`, `renderActiveInterviewStageHost`), `assets/js/admin-modals.js` (`openInterviewModal`, `createSlotCard`, `refreshCandidateDropdown`, `applyPicValueForStage`), `assets/js/workspace-logic.js` (`filterAvailableInterviewCandidates`, `hasDuplicateInterviewForStage`, `doInterviewCandidatesMatch`, `findDefaultInterviewer`), `assets/js/common.js` (`enhanceSearchableSelect`, `renderChunkedRows`), `assets/css/app.css` / `assets/css/workspace.css`, and `tests/logic.test.mjs`.
- [x] **Sub-Segment 0.2 (Root-Cause & Bottleneck Findings)**:
  1. **Silent Add/Edit Failure**:
     - `resolveInterviewCandidateIdentity` and `doInterviewCandidatesMatch` (`assets/js/workspace-logic.js`) called undefined `normalizePhone(...)` instead of `normalizePhoneDigits(...)`, throwing `ReferenceError: normalizePhone is not defined` inside `filterAvailableInterviewCandidates` whenever Applicant and Lead Register entries shared the same candidate name without shared IDs/NIK.
     - `loadAdminModalsModule()` permanently cached rejected promises (`adminModalsPromise ??= import(...)`), `openForStage` calls in `admin.js` lacked `try/catch` or `.catch(...)` error feedback (turning exceptions into silent unhandled rejections when clicking `+ Add Candidate` or `Edit`), `Edit`/`Delete`/`Print PKWT` used strict `item.id === dataset...` (failing if `id` is numeric vs DOM string), and `#int-modal-form` lacked `novalidate` against `.searchable-select-native` (`opacity: 0; pointer-events: none; tabIndex: -1`) causing native validation to silently suppress submit.
  2. **Table Layout (`POSITION` Column)**: `interviewStageRowHtml` embedded `<small class="table-subline">${applied_position}</small>` under Candidate Name across a 6-column table instead of a clean `POSITION` column next to `CANDIDATE`.
  3. **Performance Bottlenecks**: `filterAvailableInterviewCandidates` performed an $O(N \times M)$ nested scan per stage; `buildUnifiedInterviewCandidates` rebuilt the merged list on every click; `applyPicValueForStage` rebuilt employee `<option>` HTML per slot/change; and `enhanceSearchableSelect` attached persistent `document` `pointerdown` listeners per control and re-allocated option arrays on every keystroke.

### Segment 1: Fix Interview Add/Edit Flow & `POSITION` Column
- [x] **Sub-Segment 1.1**: Hardened `loadAdminModalsModule()` retry-on-failure (`adminModalsPromise = null`), added `try/catch` + `say(..., true)` (`.admin-toast.is-error` in `assets/css/app.css`) on `openForStage`, normalized `String(id)` lookups via $O(1)$ `Map`, and prewarmed `admin-modals.js` on Interview view mount (`assets/js/admin.js`).
- [x] **Sub-Segment 1.2**: Added `POSITION` column right beside `CANDIDATE`, removed `<small class="table-subline">` under Candidate Name, and updated empty-state `colspan` to `7` (`assets/js/admin.js`).
- [x] **Sub-Segment 1.3**: Fixed `normalizePhone` -> `normalizePhoneDigits` `ReferenceError` in `resolveInterviewCandidateIdentity` / `extractInterviewMatchFields` (`assets/js/workspace-logic.js`), added `novalidate` on `#int-modal-form`, normalized ISO date fields (`interview_date`, `work_start_date`), fixed `resolveExistingCandidateKey` fallback, and reset save button state cleanly on modal open (`assets/js/admin-modals.js`).

### Segment 2: Interview Pipeline Optimization
- [x] **Sub-Segment 2.1**: Indexed `interviews` by stage + applied position (`buildInterviewDuplicateBucketIndex` + `checkCandidateDuplicateInIndex`) in `filterAvailableInterviewCandidates` and `hasDuplicateInterviewForStage` for $O(I + C \times S)$ filtering (`assets/js/workspace-logic.js`).
- [x] **Sub-Segment 2.2**: Replaced per-instance `document` `pointerdown` listeners with a single shared `window.__portalSearchableSelectDocBound` handler, fixed `<label>` click/focus forwarding, and pre-cached option haystacks & `Map` lookups in `enhanceSearchableSelect` (`assets/js/common.js`).
- [x] **Sub-Segment 2.3**: Memoized `picBaseOptionsHtml`, `picEmpIdSet`, `picValueByLowerName`, and `candidateByKey` `Map` in `openInterviewModal` (`assets/js/admin-modals.js`), and memoized `unifiedInterviewCandidatesMemo`, `interviewByIdMap`, and lazy `WeakMap` search indexing (`interviewRowSearchCache`) in `assets/js/admin.js`.

### Segment 3: Regression Tests, Verification & Final Progress Closure
- [x] **Sub-Segment 3.1**: Added Phase 16 regression suite in `tests/logic.test.mjs` covering mixed Applicant + Lead Register matching (`normalizePhoneDigits` fix, zero `ReferenceError`), numeric vs string `id` matching, $O(N + M)$ 600-candidate filtering speed, `POSITION` column without `.table-subline`, error-handling contracts, `#int-modal-form novalidate`, and shared searchable-select delegation.
- [x] **Sub-Segment 3.2**: Verified `node --check` on all JS modules (`server.js`, `sw.js`, `assets/js/*.js`, `tests/*.mjs`), ran `node --test tests/logic.test.mjs tests/ops-logic.test.mjs` (`5/5` Phase 15 & Phase 16 suites passed; `102/108` total passed, remaining `6` are pre-existing local fixture checks for gitignored `.xlsx`/`.sql`), executed `compile_applet` + `lint_applet`, restarted dev server, and confirmed HTTP 200.



## Phase 17: Total Optimization for Supabase + GitHub Pages Architecture
### Segment 0: Deep Codebase Audit & Total Optimization Plan (Reading & Analysis)
#### Sub-Segment 0.1: Reading, Architecture Audit & Baseline Discovery Log
- [x] **Project Topology & Deployment Check**: Inspected root directory (`/`), `package.json`, `.gitignore`, `server.js`, `sw.js`, `index.html`, `apply/index.html`, `form/index.html`, `disc/index.html`, and `reholz/*/index.html`.
  - Confirmed GitHub Pages deploys directly as static files under subpath `/ws/` without `node_modules/` and without Node/Express runtime (`/api/version`, `/vendor/*`, `/api/hrms/*` are unavailable on `*.github.io`), while AI Studio / local dev runs `node server.js` on port `3000`.
- [x] **Bundle & Network Waterfall Audit (`assets/js/`, `assets/css/`, `assets/vendor/`)**:
  - Measured raw JS/CSS footprint (`~2.3 MB` total across 29 JS + 4 CSS files, notably `admin.js` `515 KB`, `ops-views.js` `378 KB`, `workspace-logic.js` `134 KB`, `workspace.css` `131 KB`, `admin-modals.js` `116 KB`, `applicant.js` `96 KB`, `disc-engine.js` `79 KB`).
  - Found `assets/js/supabase.js` imports `https://esm.sh/@supabase/supabase-js@2` over external internet at runtime, causing DNS + TLS + 15–30 ESM sub-module requests on cold start across every entrypoint.
  - Found `index.html` boot script sequentially awaits `import('./assets/js/cache.js')` AND deletes entire `IndexedDB` (`hrga-workspace-cache-db`) on any `BUILD` change before even beginning `import('./assets/js/admin.js')`.
  - Found `assets/js/admin.js` statically imports `disc-engine.js` (`79 KB`) even on Login and Dashboard where DISC UI is not rendered.
- [x] **Supabase Query & CPU Bottleneck Audit (`admin.js`, `ops-views.js`)**:
  - Audited `fetchAndCacheFreshSnapshot()` (`admin.js:1602`): fetches **all 7 full tables** (`applicants` with full `application_data` + `disc_submissions(id,answers,completed_at)`, `employees`, `candidate_stage1_applications`, `candidate_interviews`, `invited_candidates`, `cv_screenings`, `portal_settings`) via `fetchAllPagedRows` with **zero view scoping**.
  - Audited `renderDashboard()` (`admin.js:1785`) & `getDashboardModuleSummary()` (`ops-views.js:6648`): every Dashboard mount unconditionally dynamically imports `ops-views.js` (`378 KB`) and calls `fetchFreshLiveOpsState()` firing **12 more full-table queries** (`attendance_raw_events` limit 2500, `stationery_movements` limit 5000, `driver_daily_schedules`, etc.) even when viewing summary cards only.
  - Audited `loadOpsState()` (`ops-views.js:737`): opening any single Ops menu (e.g., Stationery or Driver) fetches all 12 Ops tables across Attendance, Driver, Vehicle, and ATK domains.
  - Audited `computeListSignature()` & `cache.js`: full-table re-fetches run without a server watermark check, and `IndexedDB` cache is wiped whenever `APP_BUILD` differs.
- [x] **Caching & Server Startup Audit (`sw.js`, `cache.js`, `server.js`)**:
  - Found `sw.js:79-87` forces `fetch(..., { cache: 'no-store' })` on every JS/CSS file even on static GitHub Pages hosts (`*.github.io`), preventing instant repeat-visit loads under GitHub Pages CDN.
  - Found `server.js` `warmCoreAssets()` synchronously gzip+brotli compresses every asset including `node_modules/xlsx/xlsx.mjs` (`896 KB`) before `app.listen()` starts.
- [x] **Baseline Hygiene & Syntax Check (`node --check` & CSS/Docs Inspection)**:
  - Audited existing tests (`tests/logic.test.mjs`, `tests/ops-logic.test.mjs`) to preserve all contracts (`BUILD`, `no-stale` Express headers on local dev, `!swText.includes('isImmutableVersioned')`, `hrga_ops_dash_summary_v1`, `fetchServerAssetVersion` GitHub Pages guard).
  - Discovered duplicate `let interviewSearchQuery`, duplicate `let unifiedInterviewCandidatesMemo` / `let interviewByIdMapMemo` in `assets/js/admin.js` (causing `node --check assets/js/admin.js` failure!), duplicate `.admin-toast.is-error` in `assets/css/app.css`, and duplicate Phase 16 section in `PROGRESS.md`; also noted `package.json` `"build"`/`"lint"` only checked `server.js`.

#### Sub-Segment 0.2: Total Optimization Architecture Plan (Supabase + GitHub Pages)
1. **Fix Baseline Bugs & Tighten Verification Pipeline**:
   - Remove duplicate declarations in `assets/js/admin.js`, duplicate CSS rule in `assets/css/app.css`, and duplicate block in `PROGRESS.md`; upgrade `package.json` scripts so `lint` / `build` syntax-check core runtime scripts cleanly.
2. **Eliminate External Boot CDN & Parallelize Boot Waterfall**:
   - Install `@supabase/supabase-js` + `esbuild` as devDependencies and emit a single self-hosted minified ESM bundle `/assets/vendor/supabase-js.esm.js`, rewiring `assets/js/supabase.js` (zero `esm.sh` runtime cascade on GitHub Pages or localhost; remove `esm.sh` preconnect).
   - Update `index.html`, `form/index.html`, `reholz/form/index.html`: parallelize critical ES module imports (`Promise.all`), keep boot non-blocking, preserve compatible IndexedDB Supabase data caches across non-breaking builds (`DATA_CACHE_SCHEMA_REV`), and lazy-load `disc-engine.js` on demand out of `admin.js`.
3. **Full PostgreSQL RPC Layer + View-Partitioned Data Engine**:
   - Author SQL migration `/database/migrations/20261210_hrga_v14_perf_rpcs.sql` with covering indexes and full PostgreSQL RPCs (`get_workspace_dashboard_bundle`, upgraded slim `list_applicants_lean`, `get_applicant_detail`, `get_workspace_watermarks`, `get_ops_summary_bundle`, `list_ops_domain_bundle`).
   - Refactor `assets/js/admin.js` to **RPC-first + view-partitioned slice loading (`ensureViewSlicesReady` + slim/full applicant hydration + watermark delta checks)**: Dashboard renders via single-shot `get_workspace_dashboard_bundle` RPC (or lightweight non-blocking summary without forcing `378 KB` `ops-views.js` + 12 full tables whenever summary cache is valid or RPC succeeds), and opening Attendance/ATK/Employees/Stage1 only fetches required domain slices.
   - Refactor `assets/js/ops-views.js` to **domain-partitioned loading (`loadOpsState` scoped by domain `'attendance' | 'driver' | 'stationery' | 'settings' | 'all'`)** + `get_ops_summary_bundle` RPC fallback so opening ATK or Driver never pulls unrelated tables.
4. **GitHub Pages SW Caching & Express Cold-Start Tuning**:
   - Upgrade `sw.js` with static-host-aware (`*.github.io`) **Stale-While-Revalidate** for versioned `/assets/*/*.js|mjs|css` (instant cached load + background refresh on GitHub Pages, zero `isImmutableVersioned` trap) while preserving strict `no-store` dev mode on local Express server.
   - Optimize `server.js` `warmCoreAssets()` by keeping fast sync prep while deferring heavy vendor compression (`xlsx.mjs`) lazily on first demand / `setImmediate` so local server starts near-instantly.
5. **Independent Verification & Clean UI Audit**:
   - Keep UI completely clean (no debug/telemetry/latency widgets).
   - Add standalone verifiable automated tests (`node --test`) proving: zero `esm.sh` dependency & working bundled local Supabase client, relative GitHub Pages `/ws/` path resolution, partitioned RPC-first & query-count reduction on Dashboard vs domain views, `ops-views` domain isolation, SW static-host SWR behavior, IDB cross-build preservation, lazy `disc-engine.js` decoupling, and fast `server.js` startup benchmark.

### Segment 1: Baseline Hygiene & Self-Hosted Supabase ESM Bundle
- [x] **Sub-Segment 1.1 (Syntax & CSS Hygiene)**: Removed duplicate Phase 16 entry in `PROGRESS.md`, removed duplicate `.admin-toast.is-error` block in `assets/css/app.css`, and removed duplicate `interviewSearchQuery`, `unifiedInterviewCandidatesMemo`, and `interviewByIdMapMemo` declarations in `assets/js/admin.js`; upgraded `package.json` `build` & `lint` scripts to verify `server.js`, `sw.js`, `assets/js/admin.js`, `assets/js/ops-views.js`, `assets/js/workspace-logic.js`, and `assets/js/common.js`.
- [x] **Sub-Segment 1.2 (Self-Hosted Supabase Bundle)**: Installed `@supabase/supabase-js` & `esbuild` as devDependencies, added `scripts/build-vendor.mjs`, built `/assets/vendor/supabase-js.esm.js` (`226.9 KB` minified browser ESM), and rewired `assets/js/supabase.js` (zero external `esm.sh` requests).
- [x] **Sub-Segment 1.3 (GitHub Pages `/ws/` Subpath Safety & Parallel Boot)**: Converted `manifest.webmanifest`, `index.html`, and candidate entrypoints (`apply/`, `form/`, `disc/`, `reholz/*`) to subpath-relative asset/manifest URLs, preloaded `assets/vendor/supabase-js.esm.js`, removed `esm.sh` / `cdn.jsdelivr` preconnects, parallelized `cache.js` + `admin.js`/`applicant.js` boot via `Promise.all`, and preserved compatible IndexedDB data across non-breaking UI builds via `CACHE_SCHEMA_VERSION = '20261210-ghp-rpc-v1'` (`assets/js/cache.js`).

### Segment 2: PostgreSQL RPC Layer & View/Domain-Partitioned Data Engine
- [x] **Sub-Segment 2.1 (SQL Migration `database/migrations/20261210_hrga_v14_perf_rpcs.sql`)**: Authored 10 covering B-tree indexes (`applicants`, `disc_submissions`, `candidate_stage1_applications`, `candidate_interviews`, `invited_candidates`, `employees`, `cv_screenings`, `attendance_raw_events`, `driver_daily_schedules`, `stationery_movements`) plus 5 `is_portal_admin()`-guarded `SECURITY DEFINER` RPCs (`get_workspace_watermarks`, upgraded `list_applicants_lean`, `get_applicant_detail`, `get_workspace_dashboard_bundle`, `list_ops_domain_bundle`).
- [x] **Sub-Segment 2.2 (Domain-Scoped Ops Engine — `assets/js/ops-views.js`)**: Implemented RPC-first `list_ops_domain_bundle` + partitioned REST fallback (`loadOpsState(ctx, force, { domain })`), domain tracking (`opsStateLoadedDomains`), date-windowed queries (`180` days), and 1-RPC `getDashboardModuleSummary` fast path (Dashboard ops summary drops from 12 table scans to `0` on RPC; Stationery fallback drops to 3 tables; Vehicle fallback drops to 2 tables).
- [x] **Sub-Segment 2.3 (View-Partitioned Recruitment & Lazy Detail Hydration — `assets/js/admin.js`)**: Removed static `disc-engine.js` top-level import, added `fetchDashboardBundleRpc` (renders Dashboard in 1 RPC without loading `ops-views.js` `378 KB`), `getRequiredSlicesForView` (scoping views so Employees & Ops menus only fetch `['employees']`), slim/full/DISC hydration levels on `fetchApplicantsLean`, lazy `hydrateSingleApplicantDetail` (`get_applicant_detail` RPC/single-row fallback on Edit/Print), and `probeAndSyncChangedSlices` (`get_workspace_watermarks` probe before revalidating).

### Segment 3: GitHub Pages SW Stale-While-Revalidate & Fast Server Cold Start
- [x] **Sub-Segment 3.1 (`sw.js`)**: Enabled Stale-While-Revalidate via `APP_ASSET_CACHE` for versioned `/assets/*/*.js|mjs|css` on `*.github.io` static hosts while keeping strict `no-store` network-first on localhost Express dev (preserving all existing SW cache contracts).
- [x] **Sub-Segment 3.2 (`server.js`)**: Added lazy on-demand `gzip`/`brotli` compression (`ensureEntryEncoding`) for files `> 140 KB` during `warmCoreAssets()` (benchmark: `60` assets pre-warmed in `185.6 ms`).

### Segment 4: Independent Verification & Clean UI Confirmation
- [x] **Sub-Segment 4.1 (Tests)**: Created `tests/perf-arch.test.mjs` (`7/7` passed) covering zero `esm.sh` references, bundled Supabase ESM client creation, `/ws/` subpath safety, SQL RPC & `is_portal_admin()` security contracts, mocked Supabase RPC/query isolation (`0` table hits on Dashboard RPC, `3` tables on Stationery fallback, `2` tables on Vehicle fallback), `admin.js` partitioned slice contracts, SW/Express startup benchmark, and Clean UI verification.
- [x] **Sub-Segment 4.2 (Full Check)**: `node --check` passed across `server.js`, `sw.js`, `assets/js/*.js`, `scripts/*.mjs`, `tests/*.mjs`; `node --test tests/perf-arch.test.mjs` passed `7/7`; full `node --test` passed `110/116` (remaining `6` are pre-existing gitignored local `.xlsx`/`.sql` `ENOENT` fixture checks); `compile_applet`, `lint_applet`, and live HTTP checks verified.

### Segment 5: Read-Only Live Supabase Audit & Alignment (Zero Backend Mutations)
- [x] **Sub-Segment 5.1 (Read-Only Database & Edge Function Audit)**:
  - Audited live Supabase project `osjikdsebniwnzancsjl` (`ap-southeast-2`, Sydney, zero writes/DDL executed): inspected all `33` public tables, TOAST/payload sizes, indexes, `25` PostgreSQL functions, `44` RLS `pg_policies`, `portal_settings` keys, and Edge Functions (`admin-login`, `ktp-ocr`).
  - **Root Causes Uncovered**:
    1. **Physical RTT**: Every sequential REST/RPC waterfall costs ~110–150 ms RTT to Sydney (`ap-southeast-2`), plus Deno Edge Function cold start on manual `admin-login` only (session restore skips Edge Functions).
    2. **Legacy `ktp_foto` Payload Bloat**: `applicants` (`91` rows, `3.05 MB`) stores `2.08 MB` (`88.8%` of `application_data`) inside `20` rows carrying legacy base64 `ktp_foto` despite `20/20` already having `ktp_path` in Storage. (`candidate_stage1_applications` holds `262` rows / `~264 KB` JSONB.)
    3. **Stale `portal_settings` Keys in Draft SQL**: Live `portal_settings` uses `hrga_atk_pr_drafts_v1`, `hrga_atk_departments_v1`, `hrga_atk_purchase_plan_manual_v1`, `hrga_atk_stock_drafts_v1`, `hrga_atk_material_meta_v1`, `hrms_connector_config_v1` (rather than `stationery_*` / `hrms_connector_settings_v1`).
    4. **Function Overload Risk (`PGRST203`)**: Live DB already has 0-argument `public.list_applicants_lean()`, which would collide with a 4-argument `CREATE OR REPLACE FUNCTION` unless dropped first.
    5. **RLS Per-Row Re-evaluation**: `public.is_portal_admin()` uses PL/pgSQL + `to_regclass(...)`, and admin `pg_policies` invoke bare `is_portal_admin()` without PostgreSQL InitPlan `(SELECT public.is_portal_admin())`; `candidate_stage1_applications` also carries duplicate `stage1_admin_read` / `stage1_admin_update` policies.
    6. **ATK Threshold Alignment**: Live `stationery_items` showed `52` items below `min_stock` (`<= COALESCE(min_stock, 2)`) vs `77` with hardcoded `<= 5`.
- [x] **Sub-Segment 5.2 (Migration SQL & Client Boot Fixes)**:
  - Updated `database/migrations/20261210_hrga_v14_perf_rpcs.sql` with:
    - Exact live `portal_settings` keys (`hrga_atk_*` & `hrms_connector_config_v1`).
    - Explicit `DROP FUNCTION IF EXISTS public.list_applicants_lean();` preventing `PGRST203`.
    - `COALESCE(current_stock, 0) <= COALESCE(min_stock, 2)` ATK restock check.
    - Pure-SQL `STABLE` `public.is_portal_admin()`, safe `ALTER POLICY` RLS InitPlan rewrite (`(SELECT public.is_portal_admin())` — preserving all `portal_settings` anon candidate portal policies untouched), and duplicate `stage1_admin_read`/`stage1_admin_update` cleanup.
    - Idempotent `ktp_foto` cleanup (`WHERE application_data ? 'ktp_foto' AND NULLIF(TRIM(COALESCE(ktp_path, '')), '') IS NOT NULL`, freeing ~`2.08 MB`) + `ANALYZE` across core tables.
  - Updated `assets/js/admin.js`: added `PGRST203` safe overload fallback in `isMissingRpcFunctionError`, non-blocking `localStorage` menu-permission hydration on session restore (`backgroundRefresh: true`), and parallel `fetchDashboardBundleRpc()` prewarm inside `openAdmin` on manual login.
  - Extended `tests/perf-arch.test.mjs` covering all live-DB alignment contracts.
- [x] **Sub-Segment 5.3 (Live Backend Execution & Verified Benchmarks — Permission Granted)**:
  - Fixed `column au.is_active does not exist` (`42703`) by inspecting exact live `admin_users` (`user_id, display_name, role, created_at`) and `admin_login_credentials` (`auth_user_id, username`) schemas and rewriting `public.is_portal_admin()` cleanly in SQL (`LANGUAGE sql STABLE SECURITY DEFINER`).
  - Added covering indexes for `admin_login_credentials (lower(username))`, `staff_attendance_reviews`, `staff_meal_overrides`, and `driver_attendance_reconciliations` (`14` total B-Tree indexes).
  - Executed `database/migrations/20261210_hrga_v14_perf_rpcs.sql` directly against live Supabase (`osjikdsebniwnzancsjl`), ran `VACUUM ANALYZE public.applicants`, and triggered `NOTIFY pgrst, 'reload schema'`.
  - **Verified Live Results**:
    - All `6` functions active with zero overload collisions (`is_portal_admin` SQL STABLE + 5 `SECURITY DEFINER` RPCs).
    - Legacy `ktp_foto` base64 rows remaining in `applicants`: **`0`** (`application_data` across all 91 candidates dropped from `2,342,136 B` to **`452,176 B`**).
    - `list_applicants_lean(false, false)` payload for 91 candidates: **`80,831 B`** (raw JSON, >30x reduction).
    - `list_ops_domain_bundle`: `'settings'` `26.2 KB`, `'vehicle'` `26.3 KB`, `'stationery'` `268.0 KB`, `'attendance'` `634.6 KB`, `'driver'` `632.8 KB`.
    - `get_workspace_dashboard_bundle`: verified live counts (`91` candidates, `262` leads, `179` employees, `117` ATK items / `52` restock / `1` PR draft) in 1 roundtrip.
    - All admin RLS `pg_policies` confirmed using `(SELECT public.is_portal_admin())` InitPlan with duplicate `stage1_admin_read`/`stage1_admin_update` removed and `portal_settings` anon policies untouched.

---

## Phase 18 — Deep Performance Audit, Backend Compute Migration, Attendance/Meal Overhaul & Auto-Sync Cache Zeroing

### Sub-Segment 0.1: Frontend & Backend Architecture Audit Findings
- [x] **Edge Function Cold-Start Audit (`admin-login`, `admin.js`)**:
  - Identified that manual NIK/PIN login hits Deno Edge Function `/functions/v1/admin-login` cold on submit; session restore already bypasses Edge Functions cleanly.
  - Plan: Fire a single non-blocking `OPTIONS` pre-warm ping to `/functions/v1/admin-login` once when the login screen receives focus/input, waking the isolate before the user clicks Sign In.
- [x] **PostgreSQL Backend Offload Audit (`database/migrations/20261210_hrga_v14_perf_rpcs.sql`)**:
  - `list_ops_domain_bundle` currently pulls `180` days of `rawEvents` (~635 KB JSON). Tightening default windowing (`p_days_back`) and adding dedicated PostgreSQL aggregation RPCs (`get_staff_attendance_summary_rpc`, `get_stationery_periodik_bundle`, `get_recruitment_tracking_summary`) reduces client JS computation across Staff Attendance Management, Stationery Stock Periodik/Purchase Plan, and Recruitment Tracking.
- [x] **Attendance Upload & `Laporan_Absensi_Sync` Format Audit (`Laporan_Absensi_Sync_2026-12-06_sampai_2026-12-07.xlsx`, `attendance-logic.js`)**:
  - Verified exact 19-column `Laporan Absensi` worksheet (`ID Karyawan`, `Nama Lengkap`, `Cabang`, `Organisasi`, `Jabatan`, `Tanggal` `DD-MM-YYYY`, `Shift`, `Kode Shift`, `Label Shift`, `Jadwal Clock In`, `Jadwal Clock Out`, `Kode Presensi`, `Kode Time Off`, `Rincian Time Off per Jam`, `Clock In` incl. `Belum Clock In`, `Clock Out` incl. `Belum Clock Out`, `Ket`, `Kode Jabatan`, `Area`) across 740 rows covering both PT MBM (`PASURUAN`, `KILN DRY`, `SURABAYA`) and PT Radin Mitra Lestari (`RADIN`).
  - Current `ops-upload-source` dropdown requires manual source choice, only inspects `wb.SheetNames[0]`, and lacks a dedicated `Laporan Absensi Sync` parser.
- [x] **Dropdown Searchability & Universal Table Filter/Sort Audit (`common.js`, `ops-views.js`, `driver-reports.js`)**:
  - `common.js:845` excluded tables inside `[data-panel="schedules"], [data-panel="driver"], [data-panel="cuti"]`, and `common.js:848` skipped every table whose first row contains `<select>`, `<input>`, or `<textarea>`, leaving `Staff Attendance Management`, `Calendar Settings`, `Meal Exceptions`, `Driver Reconciliation`, etc. without column filter/sort controls.
  - Multiple employee `<select>` pickers (`#ops-ch-nik`, `.ops-map-emp`, `#ops-ds-driver`, `.ops-sig-emp-pick`, `.ws-kiln-emp`, `.ws-exc-emp`, `.meal-exc-emp`, `#meal-ov-emp`, `#drv-cs-filter`) lacked `enhanceSearchableSelect()`.
- [x] **Staff Attendance Management & Staff Reports Audit (`ops-views.js`, `attendance-logic.js`)**:
  - Current default `periodKey` uses calendar month (`getLocalCurrentMonthKey()`) instead of payroll cutoff period (`2026-12-06..2027-01-05` -> `2027-01`), default status is `ALL` instead of `PENDING` (`Perlu Penyesuaian HR`), table shows `Nama & Jadwal` and `Ringkasan Periode`, period and date lacked `< Prev` / `Next >` buttons on the same row, `CONFIRMED` lacked `superAdmin` Edit/Unsave, and clicking `Simpan` triggered a full re-render without immediate row completion transition.
- [x] **Meal Allowance & Ekstra Meal Audit (`attendance-logic.js`, `ops-settings-logic.js`)**:
  - Weekday (`Rp 10.000`) and Saturday `>= 15:00` (`Rp 7.500`) regular meal rules match spec, **but** Saturday Ekstra Meal previously measured overtime against Saturday's `12:00` schedule end (making `15:00` wrongly count as `3h` OT -> `Rp 6.000`), and overnight punches (`00:00`–`05:59` past `23:00`) undercounted. Mon–Fri AND Saturday Ekstra Meal must anchor at `17:00` (`19:00 = 6.000`, `21:00 = +8.000`, `23:00 = +10.000`, every `2h` past `23:00 = +10.000`).
- [x] **Compact Side-by-Side Meal Report & Cache Busting Audit (`workspace.css`, `sw.js`, `cache.js`, `index.html`, `admin.js`)**:
  - Meal department tables currently render as single wide vertical tables; splitting departments into 2 ultra-compact side-by-side tables (Left/Right) makes every department concise on screen and print/PDF.
  - On `*.github.io`, SW previously served Stale-While-Revalidate (showing old build on first visit after commit) and `index.html` polled `./api/version` (404 on static hosts). Moving static CDN assets on `*.github.io` to Network-First + auto-stamped `version.json` polling ensures immediate propagation on every GitHub commit without violating `BUILD` test invariants.

### Sub-Segment 0.2: Master Implementation Plan
1. **Backend Compute & Cold-Start Elimination (`20261211_hrga_v15_backend_compute.sql`, live Supabase deploy, `admin.js`)**: Deploy new RPCs (`get_staff_attendance_summary_rpc`, `get_stationery_periodik_bundle`, `get_recruitment_tracking_summary`) + indexes, tune domain payload windowing, and add non-blocking `admin-login` pre-warm.
2. **Attendance Upload Auto-Detect & `Laporan_Absensi_Sync` (`attendance-logic.js`, `ops-settings-logic.js`, `ops-views.js`)**: Add multi-sheet auto-detection + full Indonesian `Laporan Absensi` 19-column parser supporting MBM & Radin.
3. **Ekstra Meal Mon–Sat & Overnight Audit (`attendance-logic.js`, `ops-settings-logic.js`)**: Anchor Saturday Ekstra Meal to `17:00` (`19:00` / `21:00` / `23:00` / `01:00`+ intervals) + overnight rollover handling while preserving all custom setting overrides and Driver tests.
4. **Searchable Employee Selects & Universal Filter/Sort (`common.js`, `ops-views.js`, `driver-reports.js`, `workspace.css`)**: Enable Excel filter & sort on interactive input/select tables & Settings tabs, and apply `enhanceSearchableSelect` to every employee selector.
5. **Staff Attendance Management Overhaul (`attendance-logic.js`, `ops-views.js`)**: Exact 8 columns (no Jadwal subline, no Ringkasan Periode), default `PENDING` + active payroll period + today's focus date, same-row `< Prev`/`Next >` Period & Date buttons, optimistic Save transition (`PENDING` -> `CONFIRMED`), and `superAdmin`-only Edit + `Unsave` in `CONFIRMED`.
6. **Staff Reports Prev/Next & Side-by-Side 2-Table Meal Layout (`ops-views.js`, `driver-reports.js`, `workspace.css`)**: Add Period/Week `< Prev`/`Next >` defaulting to current active period, and render department meal reports in ultra-compact 2-column side-by-side tables.
7. **Zero Stubborn Cache on GitHub Commit (`version.json`, `scripts/stamp-version.mjs`, `.github/workflows/stamp-version.yml`, `sw.js`, `cache.js`, `index.html`, `admin.js`)**: Add commit-stamped `version.json`, Network-First static JS/CSS revalidation, and automatic cache purge + loop-safe reload on commit updates.
8. **Automated Tests, Clean UI Check & Production Verification**: Extend `tests/ops-logic.test.mjs` & `tests/perf-arch.test.mjs`, verify with `node --test`, `compile_applet`, `lint_applet`, and live server checks.

### Segment 1: Backend Compute Offload & Login Cold-Start Elimination
- [x] **Sub-Segment 1.1 (SQL Migration `database/migrations/20261211_hrga_v15_backend_compute.sql`)**: Created 3 covering composite indexes (`idx_att_raw_source_date`, `idx_att_raw_emp_date`, `idx_stk_mov_item_txdate`) and 3 `is_portal_admin()`-guarded `SECURITY DEFINER` PostgreSQL RPCs (`get_staff_attendance_summary_rpc`, `get_stationery_periodik_bundle`, `get_recruitment_tracking_summary`).
- [x] **Sub-Segment 1.2 (Live Supabase Execution & Schema Verification)**: Executed migration directly against live project `osjikdsebniwnzancsjl`, reloaded PostgREST schema (`NOTIFY pgrst`), and verified all 3 new RPC signatures in `pg_proc`.
- [x] **Sub-Segment 1.3 (`admin-login` Pre-Warm in `assets/js/admin.js`)**: Added non-blocking `OPTIONS` pre-warm on `#login-user`/`#login-pin` focus once per load to wake the Edge Function before login submit.

### Segment 2: Attendance Upload Auto-Detect & `Laporan_Absensi_Sync` Parser
- [x] **Sub-Segment 2.1 (`attendance-logic.js`, `ops-settings-logic.js`)**: Added `parseLaporanAbsensiSyncRows(aoa)` supporting the full 19-column `Laporan Absensi` export (`Belum Clock In`/`Belum Clock Out`, `Kode Presensi` incl. `DL1`/`H`/`—`, `Kode Time Off`, `DAYOFF`), `detectAttendanceWorkbookSource(sheets)` scanning all sheets in `.xls/.xlsx` workbooks, `parseAttendanceRowsBySource()`, and `'laporan_absensi_sync'` priority in `sourcePriority`.

### Segment 3: Meal Allowance & Ekstra Meal Audit
- [x] **Sub-Segment 3.1 (`attendance-logic.js`)**: Fixed Saturday Ekstra Meal anchor to `17:00` (eliminating false OT payouts on Saturday `<= 15:00` departures while preserving regular Saturday `>= 15:00 = Rp 7.500`), added overnight clock-out rollover (`00:00`–`05:59` adds `+24h` when shift started daytime), ensuring Mon–Fri & Saturday intervals award `19:00 = 6.000`, `21:00 = +8.000`, `23:00 = +10.000`, and `+10.000` every 2h thereafter. Also added `shiftMonthKey`, `getStaffPayrollPeriodKeyForDate`, and `todayIso` priority inside `resolveDefaultStaffFocusDate`.

### Segment 4: Searchable Employee Dropdowns & Universal Table Filters/Sorting
- [x] **Sub-Segment 4.1 (`common.js`, `workspace.css`)**: Added `syncFloatingMenuPosition()` inside `enhanceSearchableSelect` (`position: fixed` whenever inside `.table-wrap` or `<td>`) so searchable dropdown menus never clip inside horizontal scroll tables; enhanced `readCleanNodeText()` and `sortTableByColumn()` to read selected `<select>` labels and `<input>`/`<textarea>` values (ignoring `.searchable-select-menu` chrome); enabled `initExcelTableFilters` on interactive/Settings tables with delegated `change`/`input` cache invalidation.
- [x] **Sub-Segment 4.2 (`ops-views.js`, `driver-reports.js`)**: Wired `enhanceSearchableSelect()` across all employee pickers: Attendance Exception Queue (`.ops-map-emp`), Calendar Holiday (`#ops-ch-nik`), Driver Schedule Modal (`#ops-ds-driver`), Driver Time Checksheet Filter (`#drv-cs-filter`), Stationery Signatory Pickers (`.ops-sig-emp-pick`), Kiln Dry Work Schedules (`.ws-kiln-emp`), Manual Work Schedule Exceptions (`.ws-exc-emp`), Standing Meal Exceptions (`.meal-exc-emp`), and Meal Allowance Override Modal (`#meal-ov-emp`).

### Segment 5: Staff Attendance Management Overhaul (`ops-views.js`, `attendance-logic.js`, `workspace.css`)
- [x] **Sub-Segment 5.1 (Controls & Default State)**: Default period initialized via `getStaffPayrollPeriodKeyForDate()` (e.g. `2026-12-09` -> `2027-01`), default status set to `PENDING` (`Perlu Penyesuaian HR`), default focus date set to today (`todayIso`), and `< Prev` / `Next >` steppers added to both `Periode` and `Tanggal` on the same `.ops-staff-controls-row` bar.
- [x] **Sub-Segment 5.2 (Clean 8-Column Review Table & Fast Optimistic Save)**: Streamlined table columns to exact 8 headers (`NIK`, `Nama` without jadwal subline and without `Ringkasan Periode`, `Tanggal`, `Jam Masuk / Pulang`, `Penyesuaian Kehadiran`, `Uang Makan`, `Catatan`, `Aksi`). Saving shows immediate non-hanging button feedback (`Menyimpan…` -> `✓ Tersimpan`), updates `staff_attendance_reviews` + `staff_meal_overrides` in parallel without blocking full view reload, and smoothly removes saved rows from `Perlu Penyesuaian HR` into `Sudah Disesuaikan Manual`.
- [x] **Sub-Segment 5.3 (`superAdmin` Edit & Unsave in `Sudah Disesuaikan Manual`)**: Unlocked editing + added `Unsave` (`ops-rev-unsave`) exclusively for `superAdmin` (`isRootAdminAccount` / `Superadmin`) on `CONFIRMED` rows, reverting `staff_attendance_reviews` (`is_confirmed: false, final_code: 'PERLU_PEMERIKSAAN_HR'`) and deleting stale `staff_meal_overrides` so rows return cleanly to `Perlu Penyesuaian HR`.

### Segment 6: Staff Reports & Ultra-Compact Side-by-Side Meal Tables (`ops-views.js`, `driver-reports.js`, `workspace.css`)
- [x] **Sub-Segment 6.1 (Prev/Next Period Steppers)**: Added `< Prev` / `Next >` navigation to `Report Absensi Staff` (`Periode`, defaulting to active payroll period) and `Report Uang Makan` (`Minggu`, defaulting to active week).
- [x] **Sub-Segment 6.2 (Ultra-Compact 2-Table Split per Department)**: Shrunk table padding/typography (`.stf-meal-table-compact`, `.stf-print-table-ultra`) and rendered each department with `>= 2` employees across two side-by-side tables (Left + Right in `.stf-meal-split-grid` on screen and `.stf-print-split-grid` in Print/PDF) with `.stf-meal-dept-subbar` and `.stf-print-grand-bar`.

### Segment 7: Zero Stubborn Cache on GitHub Commit (`scripts/stamp-version.mjs`, `.github/workflows/stamp-version.yml`, `sw.js`, `cache.js`, `index.html`, `admin.js`)
- [x] **Sub-Segment 7.1 (Auto Commit Stamp)**: Created idempotent SHA-1 asset stamper `scripts/stamp-version.mjs` writing `/version.json` + `<meta name="pk-asset-version">` in `index.html`, paired with `.github/workflows/stamp-version.yml` so every push to `main` automatically stamps `version.json` (`github-actions[bot]` `[skip ci]`).
- [x] **Sub-Segment 7.2 (Network-First SW & `version.json` Revalidation)**: Switched `sw.js` `*.github.io` static JS/CSS strategy from cache-first Stale-While-Revalidate to Network-First (`cache: 'no-cache'` with offline cache fallback), added `fetchStaticDeployVersion({ versionUrl: './version.json' })` in `cache.js`, and wired loop-safe `hrga-deployed-asset-version` polling + cache clear + reload in `admin.js` (`setupPwaInstallAndAutoUpdate`).

### Segment 8: Verification, Build Health & Operational Notes
- [x] **Sub-Segment 8.1 (Unit & Architecture Tests)**: Extended `tests/ops-logic.test.mjs` & `tests/perf-arch.test.mjs` covering `Laporan_Absensi_Sync_2026-12-06_sampai_2026-12-07.xlsx` auto-detect & parsing (PT MBM + Radin), Mon–Fri/Saturday `17:00` Ekstra Meal brackets + overnight rollover, `20261211_hrga_v15_backend_compute.sql` RPC checks, 2-column split print layout, and `version.json` polling.
- [x] **Sub-Segment 8.2 (Manual GitHub Action Permission Note)**: Documented in final user instructions that GitHub repository `hrmbm/ws` needs `Settings -> Actions -> General -> Workflow permissions -> Read and write permissions` enabled so `.github/workflows/stamp-version.yml` can auto-commit `version.json` on future pushes (live DB migration `20261211_hrga_v15_backend_compute.sql` is already deployed on Supabase `osjikdsebniwnzancsjl`).
- [x] **Sub-Segment 8.3 (Filter-Style Dropdown Portal & Reholz Surabaya Meal Exclusion)**: Fixed `.table-wrap { contain: layout style }` clipping by upgrading `enhanceSearchableSelect` (`common.js`, `workspace.css`) to render a visible `<button class="searchable-select-trigger">` dropdown box that opens a `document.body`-mounted floating popover containing a top `<input type="search" class="searchable-select-search">` + option list (matching `.th-filter-popover` UX), and added automatic `exemptReholzSurabayaFromMeal: true` rule (`ops-settings-logic.js`, `attendance-logic.js`, `ops-views.js`) excluding all Reholz/Radin Surabaya (`SURABAYA`/`SBY`) staff from regular Uang Makan and Ekstra Meal OT while keeping Reholz Pasuruan and Mitra staff unaffected.
- [x] **Sub-Segment 8.4 (1-Column Normal On-Screen Meal Table, Fixed-Width 2-Table-Per-Dept Print/PDF & Clutter Removal)**: Restored on-screen Report Uang Makan tables in `ops-views.js` / `workspace.css` to a single full-width normal-sized `.stf-meal-table` with column-aligned `<tfoot>` subtotals; updated `driver-reports.js` (`STANDALONE_PRINT_CSS`, `buildStaffMealDeptPrintBlockHtml`, `buildStaffMealGlobalPrintSheetHtml`) and `ops-views.js` (`buildMealPrintSheetHtml`) so every Print/PDF department (even 1-employee departments) always renders 2 balanced `.stf-print-table-ultra` tables side-by-side inside `.stf-print-split-grid` with identical fixed `<colgroup>` percentages (`table-layout: fixed`) and filler-row height parity; and removed noisy middot summary lines (`karyawan · hari layak · Mkn · Eks · Total`) across screen and Print/PDF department headers.

---

## Phase 19 — Consistent On-Screen Meal Table Sizing, Incomplete-Clockout Meal Forfeit & HR Review, Excluded Staff Hiding, Clean UI & Smart Upload Continuation

### Sub-Segment 0.1: Reading & Deep Codebase + Live Database Analysis Findings
- [x] **Reading/Audit — Workspace Layout & Migration Baseline (`PROGRESS.md`, `package.json`, `tests/*.test.mjs`)**:
  - Verified previous Phase 18 state, Express server on port 3000, and baseline test suite (`114/120` passing; 6 pre-existing failures strictly due to gitignored local `.xlsx`/`.sql` fixture files).
- [x] **Reading/Audit — On-Screen Meal Table (`assets/js/ops-views.js:2592-2663`, `assets/css/workspace.css:3576-3747`)**:
  - `buildMealTableHtml` renders `<table class="stf-meal-table">` per department without `<colgroup>` or `table-layout: fixed`, causing column widths to drift inconsistently across different departments (`HR GA`, `QC INDOOR`, `PRODUKSI OUTDOOR`, etc.).
  - `buildMealRowHtml` mixes 1-line, 2-line, and 3-line day cells alongside wrapping `Nama` + `.badge` tags, causing uneven row heights across rows and departments.
  - Existing regression guards in `tests/ops-logic.test.mjs:3275-3280` require keeping `class="stf-meal-table"` on screen and forbidding `stf-meal-split-grid`, `stf-meal-table-compact`, or `hari layak · Mkn:` in `ops-views.js`. Print/PDF uses `.stf-print-table-ultra` in `driver-reports.js` and must stay untouched.
- [x] **Reading/Audit — Missing Clockout & Incomplete Pair Handling (`assets/js/ops-settings-logic.js`, `assets/js/attendance-logic.js`, `assets/js/ops-views.js`, Live DB)**:
  - Live `portal_settings` (`hrga_ops_settings_v1`) and `DEFAULT_OPS_SETTINGS.attendance` currently set `mealRequireCheckout: false`. Live `attendance_raw_events` already has incomplete rows (`2026-12-04`: 89 missing clockouts, `2026-12-07`: 14 missing clockouts, `2026-12-09`: 8 missing clockouts).
  - In `resolveStaffDayMealEligibility` (`attendance-logic.js:1576-1751`), when `mealRequireCheckout` is `false`, a workday with `check_in` and empty `check_out` bypasses `earlyLeaveMealForfeitEnabled` and still awards Rp 10,000 Uang Makan! Furthermore, `computeStaffDayOvertimeHours` (`attendance-logic.js:1509-1533`) only checks `outSec` on Mon–Sat, meaning a tap with `check_out` but missing `check_in` could still trigger Ekstra Meal.
  - In `processStaffAttendancePeriod` (`attendance-logic.js:801`), `else if (checkIn || checkOut)` auto-resolves incomplete punch pairs (only `checkIn` or only `checkOut`) directly to `H`/`T`/`PA` (`needsReview = false`), hiding them from `Staff Attendance Management -> Perlu Penyesuaian HR`.
- [x] **Reading/Audit — Excluded Employees & System Settings (`ops-views.js:1721,7444,7453,7547`, `driver-logic.js:49`, `attendance-logic.js:1546`, Live DB)**:
  - In `System & Settings >> Operations, Formulas & Workflows`, editable exclusion controls already exist: `mealExceptions` (`#meal-exc-tbody` with `+ Tambah Pengecualian` / `Hapus`), `exemptReholzSurabayaFromMeal`, and `excludedDriverNames` (`#set-drv-excl`, default `SIKUS`).
  - However: (a) Reholz Surabaya staff and `mealExceptions` (`mode: 'none'`) still appear as full rows in Report Uang Makan tables with `Rp 0` and badge `Pengecualian Rp 0`; (b) `SIKUS` (`ST 140807`, `position: SOPIR` + in `excludedDriverNames`) leaks into `getStaffEmployeesList` because `!isEligibleDriver(SIKUS)` returned `true` for staff filtering; (c) `mealExceptions` currently lacks a checkbox to also exclude specific employees from Attendance calculations/tables (`excludeAttendance`).
- [x] **Reading/Audit — Attendance Upload Deduplication & Continuation (`attendance-logic.js:439-551`, `ops-views.js:1101-1136`, Live PostgreSQL Schema)**:
  - `attendance_raw_events` enforces `UNIQUE (fingerprint)` and `is_portal_admin()` RLS (`SELECT/INSERT/UPDATE/DELETE` allowed for portal admins).
  - Currently `buildAttendanceBatchResult` builds `ev.fingerprint = ${compactNik}|${work_date}|${check_in || raw_code}` (ignoring `check_out`, `source_status`, `source_type`) and skips any matching fingerprint, blocking later uploads from completing an earlier `Belum Clock Out` / partial upload. Nor does it protect HR-confirmed rows (`staff_attendance_reviews.is_confirmed === true`) or query live Supabase for exact date-range raw events & confirmed reviews before batch processing.
- [x] **Reading/Audit — Clean UI Audit (`ops-views.js`)**:
  - Verified `ops-views.js` operational panels avoid verbose guide copy; ensure any additions/refinements strictly preserve zero unnecessary guide text.

### Sub-Segment 0.2: Master Implementation Plan
1. **Standardize On-Screen Meal Table Columns & Row Heights (`assets/js/ops-views.js`, `assets/css/workspace.css`)**:
   - Add `<colgroup>` with fixed percentages, `table-layout: fixed; min-width: 1200px`, single-line truncated `Nama`, and uniform fixed row/cell sizing on `.stf-meal-table` across all departments without affecting `.stf-print-table-ultra` or Print/PDF.
2. **Enforce Clockin+Clockout Completeness for Meal Allowance & HR Adjustment Queue (`assets/js/ops-settings-logic.js`, `assets/js/attendance-logic.js`, live `portal_settings`)**:
   - Default `mealRequireCheckout: true` (`att.mealRequireCheckout !== false`), forfeit Uang Makan (`Rp 0`) & Ekstra Meal (`Rp 0`) whenever Clockin or Clockout is missing (`!checkIn || !checkOut`), unless manually overridden by HR (`staff_meal_overrides`).
   - Route unconfirmed incomplete punch pairs (`checkIn && !checkOut` or `!checkIn && checkOut`, except non-punch statuses `S/I/A/CT/L/DS`) in `processStaffAttendancePeriod` to `PERLU_PEMERIKSAAN_HR` (`needsReview = true`) with clear `ruleFlags` (`Tanpa Clock Out` / `Tanpa Clock In`) so HR reviews & adjusts them in `Staff Attendance Management -> Perlu Penyesuaian HR`.
3. **Hide Excluded Employees From Attendance & Meal Tables (`assets/js/ops-settings-logic.js`, `assets/js/attendance-logic.js`, `assets/js/ops-views.js`)**:
   - Add `excludeAttendance` flag on `mealExceptions` rows in existing `#meal-exc-tbody` inside `System Settings >> Operations & Formulas` (`+ Tambah` / `Hapus` preserved); keep `SIKUS`/`SOPIR`/excluded drivers out of staff lists; hide employees excluded from Attendance in Staff Attendance Management & Report Absensi Staff; hide employees excluded from Uang Makan (`mode === 'none' && !includeEkstraMeal` including `exemptReholzSurabayaFromMeal`, or `excludeAttendance`) from screen/print/Excel Report Uang Makan tables.
4. **Intelligent Upload Continuation, Content Deduplication & HR Lock Protection (`assets/js/attendance-logic.js`, `assets/js/ops-views.js`)**:
   - Upgrade `buildAttendanceBatchResult` to analyze existing events per `(employee_no, work_date, source_type)`, complete missing Clockin/Clockout or non-degrading updated fields into `updated` (`continued`) rows, skip only truly identical content as duplicates, and strictly skip any row locked by HR (`staff_attendance_reviews.is_confirmed === true`), preserving all HR adjustments & `staff_meal_overrides`.
   - Upgrade `handleBatchSave` (`ops-views.js`) to fetch date-scoped existing events & confirmed reviews from Supabase, persist both inserts (`accepted`) and continuations (`updated`), clear stale unconfirmed `is_confirmed: false` pending rows when a newly completed punch resolves, and report counts cleanly in the UI.
5. **Verification & Documentation (`tests/ops-logic.test.mjs`, `PROGRESS.md`, `compile_applet` + `lint_applet`)**:
   - Reconcile early single-punch fixture in `tests/ops-logic.test.mjs:236-292`, add full Phase 19 test coverage, verify live build/lint/HTTP checks, and log every progress item in `PROGRESS.md`.

### Segment 1: Implementation & Verification Progress
- [x] **Sub-Segment 1.1 (Reading & Planning Logged)**: Audited codebase + live Supabase tables and recorded full Phase 19 plan in `PROGRESS.md`.
- [x] **Sub-Segment 1.2 (`assets/js/ops-settings-logic.js`, live `portal_settings` sync)**:
  - Changed `DEFAULT_OPS_SETTINGS.attendance.mealRequireCheckout` and `normalizeOpsSettings` default to `true` (`att.mealRequireCheckout !== false`).
  - Added `excludeAttendance: Boolean(x.excludeAttendance ?? x.excludeFromAttendance)` support to `normalizeMealExceptions()`.
  - Updated live Supabase `portal_settings` (`hrga_ops_settings_v1`) so `attendance.mealRequireCheckout = true`, `exemptReholzSurabayaFromMeal = true`, and `sourcePriority` includes `'laporan_absensi_sync'`, preserving all existing rules, tariffs, and signatories.
- [x] **Sub-Segment 1.3 (`assets/js/attendance-logic.js`)**:
  - Upgraded `buildAttendanceBatchResult`: accepts `existingReviews`, skips rows manually confirmed by HR (`is_confirmed === true`) via `hrLockedSkipped`, performs smart per-`(nik, work_date, source_type)` continuation/merging (completing missing `check_in`/`check_out` and non-degrading statuses into `updated` while generating collision-safe canonical fingerprints), and counts only true content duplicates in `duplicateCount`.
  - Upgraded `processStaffAttendancePeriod`, `computeStaffDayOvertimeHours`, and `resolveStaffDayMealEligibility`: unconfirmed incomplete punch pairs (`Boolean(checkIn) !== Boolean(checkOut)`, unless non-punch status `S/I/A/CT/L/DS`) route to `PERLU_PEMERIKSAAN_HR` (`needs_review: true`) with rule flags `Tanpa Clock Out` / `Tanpa Clock In`; Uang Makan & Ekstra Meal OT forfeit (`Rp 0`) without complete Clockin + Clockout unless manually overridden by HR (`staff_meal_overrides`).
  - Exported `isEmployeeExcludedFromAttendance(employee, settings)` and `isEmployeeExcludedFromMeal(employee, settings)`.
- [x] **Sub-Segment 1.4 (`assets/js/ops-views.js`, `assets/css/workspace.css`)**:
  - **On-Screen Meal Table Consistency**: Added uniform `<colgroup>` percentages, `table-layout: fixed; min-width: 1220px`, single-line ellipsis `.stf-meal-name-wrap`/`.stf-meal-name-text`, and fixed-height `.stf-meal-day-cell` + `54px` body rows / `46px` headers across all `.stf-meal-table` department cards while leaving Print/PDF `.stf-print-table-ultra` intact.
  - **Excluded Staff Hiding & Settings Management**: Updated `getStaffEmployeesList` to filter out `isEmployeeExcludedFromAttendance`, `SOPIR`/`DRIVER` + `excludedDriverNames` (`SIKUS`), and (`forMeal: true`) `isEmployeeExcludedFromMeal` across Staff Attendance Management, Report Absensi Staff, Report Uang Makan (screen, Print/PDF, Excel), and Dashboard counts; added editable `Kecualikan Absen` column (`.meal-exc-att`) to `#meal-exc-tbody` in System Settings >> Operations & Formulas.
  - **Smart Upload Continuation Persistence**: Updated `handleBatchSave` to query date-scoped `attendance_raw_events` + `staff_attendance_reviews` from Supabase, persist both inserts (`accepted`) and continuations (`updated`), clear stale unconfirmed (`is_confirmed: false`) pending review rows when newly completed punches resolve them, never overwrite HR-confirmed adjustments, and show concise status summaries without extra UI guides.

### Segment 2: Automated Verification & Build Health
- [x] **Sub-Segment 2.1 (`tests/ops-logic.test.mjs`, syntax, build, lint & live server checks)**:
  - Reconciled `tests/ops-logic.test.mjs:232-292` complete-day fixtures with checkout punches and added Phase 19 test suite (`Phase 19: Fixed on-screen meal table sizing, incomplete-pair meal forfeit & HR queue, excluded employee hiding, and smart upload continuation with HR lock protection`).
  - Verified `node --check` on all modified JS modules and `node --test tests/ops-logic.test.mjs tests/perf-arch.test.mjs` (`56/56` passed, `0` failures).

---

## Phase 20 — Reholz Meal Dept Grouping & Titles, Attendance Date Range + Missing In/Out Adjustment, and Visible Editable Reholz Surabaya Exception List

### Sub-Segment 0.1: Reading & Deep Analysis Findings
- [x] **Reading/Audit — Reholz vs Mitra Grouping & Department Titles (`attendance-logic.js:1362-1431`, `ops-views.js:2765-2845`, `employees` table)**:
  - Live `employees` shows overlapping department names between entities (`REHOLZ::R & D` + `MITRA::R & D`, `REHOLZ::MARKETING & OPERATION` + `MITRA::MARKETING & OPERATION`) alongside `REHOLZ::CONSTRUCTION INSTALATION` (`12` staff).
  - Currently `groupMealReportByDepartment` merges both entities if they share a department name and sorts alphabetically (mixing Reholz and Mitra departments), while `ops-views.js:2832` renders `<h3>DEPARTEMEN: ${dept.department}</h3>`.
  - Required: Separate Reholz from Mitra in `groupMealReportByDepartment`, sort all Mitra departments first and all Reholz departments grouped together at the end, format Reholz group title as `${baseDept} - PT Radin Mitra Lestari` (and non-Reholz simply `${baseDept}` e.g. `PURCHASING`), and render `<h3>${esc(dept.department)}</h3>` cleanly on screen (keeping `driver-reports.js:1565` print label compatible with existing tests).
- [x] **Reading/Audit — Staff Attendance Management Date Range & Missing Clock-In / Clock-Out Adjustment (`ops-views.js:1741-2480`, `attendance-logic.js:855-1260`, live `staff_attendance_reviews`)**:
  - Live `staff_attendance_reviews` already has columns `check_in_time` and `check_out_time`.
  - Currently `renderStaffManagementView` filters by a single `<select id="ops-staff-focus-date">` instead of a date range defaulting to `todayIso` s/d `todayIso`, and column 4 (`Jam Masuk / Pulang`) renders read-only text (`07:20:00 – --:--`) without editable inputs when Clock In or Clock Out is missing.
  - Also `processStaffAttendancePeriod` and `processStaffMealAllowanceReport` currently read `ev.check_in`/`ev.check_out` directly without honoring `review.check_in_time`/`review.check_out_time` persisted from manual HR adjustment.
- [x] **Reading/Audit — Reholz Surabaya Exception List Visibility & Editability in Settings (`ops-settings-logic.js`, `attendance-logic.js:1777-1814`, `ops-views.js:7450-8200`, live `portal_settings`)**:
  - Live `portal_settings` (`hrga_ops_settings_v1`) currently has `mealExceptions: []`, while Reholz Surabaya exclusion ran implicitly inside `resolveEmployeeMealException()` (`exemptReholzSurabayaFromMeal: true`). Consequently `#meal-exc-tbody` displayed empty `"Belum ada pengecualian..."`, preventing the admin from seeing, editing, removing individual Reholz Surabaya staff, or adding/changing nominal amounts.
  - Solution: Add explicit `mealExceptionsManaged` flag (default `false` in `DEFAULT_OPS_SETTINGS` so unit tests stay backwards-compatible; set `true` when managed/saved in UI or live DB), seed the 19 Reholz Surabaya staff directly into live `hrga_ops_settings_v1.attendance.mealExceptions` (and auto-hydrate `#meal-exc-tbody` when `!mealExceptionsManaged && exemptReholzSurabayaFromMeal`), and wire `#set-att-exempt-reholz-sby` checkbox to sync Reholz Surabaya rows cleanly in `#meal-exc-tbody` while respecting every individual add/edit/delete saved by HR.

### Sub-Segment 0.2: Implementation Plan
1. **Reholz vs Mitra Meal Table Separation & Titles (`attendance-logic.js`, `ops-views.js`)**: Separate Reholz (`isReholz = true`, sorted last) from Mitra (`isReholz = false`, sorted first) in `groupMealReportByDepartment`, name Reholz groups `${baseDept} - PT Radin Mitra Lestari` and non-Reholz `${baseDept}`, remove redundant `DEPARTEMEN: ` prefix on screen card titles (`<h3>${esc(dept.department)}</h3>`), and auto-detect Reholz print company header.
2. **Staff Attendance Date Range Default `Today..Today` & Editable Clock-In/Clock-Out (`attendance-logic.js`, `ops-views.js`, `workspace.css`)**: Replace single focus date filter with `[Dari Tanggal .. Sampai Tanggal]` defaulting to `[todayIso, todayIso]` (plus `< Prev` / `Next >` range steppers and clean multi-date range support across period boundaries); render compact `.ops-rev-in` / `.ops-rev-out` `<input type="time">` inside column 4 highlighting missing punch fields (`is-missing`); save `check_in_time` / `check_out_time` on `staff_attendance_reviews` and prioritize them in `processStaffAttendancePeriod` & `processStaffMealAllowanceReport`.
3. **Explicit Editable Reholz Surabaya Exception List in System Settings (`ops-settings-logic.js`, `attendance-logic.js`, `ops-views.js`, live `portal_settings`)**: Seed all 19 active Reholz Surabaya staff into `mealExceptions` (both live `hrga_ops_settings_v1` and UI fallback), respect `mealExceptionsManaged` in `resolveEmployeeMealException`, and wire `#set-att-exempt-reholz-sby` to add/remove Reholz Surabaya rows interactively in `#meal-exc-tbody`.
4. **Tests, Build, Lint & `PROGRESS.md` Update**: Add Phase 20 tests in `tests/ops-logic.test.mjs`, verify `node --test`, `compile_applet`, `lint_applet`, and live server HTTP checks.

### Segment 1: Implementation & Verification Progress
- [x] **Sub-Segment 1.1 (Reading & Planning Logged)**: Audited code & live DB schemas and logged Phase 20 plan in `PROGRESS.md`.
- [x] **Sub-Segment 1.2 (Reholz vs Mitra Meal Dept Grouping & Titles — `assets/js/attendance-logic.js`, `assets/js/ops-views.js`)**:
  - Updated `groupMealReportByDepartment` to key by entity + department (`${isReholz ? 'REHOLZ' : 'MITRA'}|${rawDept}`), split overlapping Mitra/Reholz departments (`R & D`, `MARKETING & OPERATION`), sort all Mitra departments first alphabetically and all Reholz departments grouped at the end, and name groups `${rawDept} - PT Radin Mitra Lestari` (Reholz) vs `${rawDept}` (Mitra).
  - Removed redundant `DEPARTEMEN: ` prefix from on-screen meal report department cards (`<h3>${esc(dept.department)}</h3>`) and ensured Print PDF auto-selects `PT. RADIN MITRA LESTARI` when `deptObj.isReholz` is true.
- [x] **Sub-Segment 1.3 (Staff Attendance Date Range & Editable Clock-In / Clock-Out — `assets/js/attendance-logic.js`, `assets/js/ops-views.js`, `assets/css/workspace.css`)**:
  - Replaced single focus date `<select>` with `#ops-staff-date-from` s/d `#ops-staff-date-to` defaulting to `todayIso` s/d `todayIso` (with `< Prev` / `Next >` range steppers and cross-period payroll merging).
  - Added compact `.ops-rev-in` and `.ops-rev-out` `<input type="time">` adjustment inputs inside column 4 (`Jam Masuk / Pulang`), highlighting single missing punches (`.is-missing`), inferring attendance status when both punches are filled, persisting `check_in_time` & `check_out_time` to `staff_attendance_reviews`, and honoring them across `processStaffAttendancePeriod` and `processStaffMealAllowanceReport`.
- [x] **Sub-Segment 1.4 (Visible Editable Reholz Surabaya Exception List — `assets/js/ops-settings-logic.js`, `assets/js/attendance-logic.js`, `assets/js/ops-views.js`, live `portal_settings`)**:
  - Added `mealExceptionsManaged` flag (`ops-settings-logic.js`) + `buildDefaultReholzSurabayaMealExceptions` (`attendance-logic.js`), auto-hydrated `#meal-exc-tbody` with Reholz Surabaya staff, wired `#set-att-exempt-reholz-sby` toggle to sync rows interactively in `#meal-exc-tbody`, and synced all `23` active Reholz Surabaya staff into live Supabase `portal_settings` (`hrga_ops_settings_v1`) with `mealExceptionsManaged: true` so every row can be edited, deleted, or supplemented freely.

### Segment 2: Automated Verification & Build Health
- [x] **Sub-Segment 2.1 (`tests/ops-logic.test.mjs`, syntax, build, lint & live server checks)**:
  - Added `Phase 20` unit & integration test suite verifying Reholz vs Mitra grouping & titles, Staff Attendance date range (`today..today`) + manual `check_in_time`/`check_out_time` punch completion restoring Uang Makan & Ekstra Meal OT, and managed Reholz Surabaya exception editing.
  - Verified syntax (`node --check`), unit/perf test suite (`57/57` passing), `compile_applet`, `lint_applet`, and HTTP `/healthz` + `/`.

---

## Phase 21 — Attendance Upload Source Check + Column Auto-Detect, Consistent Dashboard Metrics, and Bulk Save in Staff Attendance Management

### Sub-Segment 0.1: Reading & Live DB Analysis Findings
- [x] **Req #1 (Attendance Upload Constraint & Column-Based Auto-Detect)**:
  - Queried live `pg_constraint` on `attendance_upload_batches`: `attendance_upload_batches_source_type_check` only allowed `['mitra_transaksi', 'mitra_presensi', 'radin_xlsx', 'cuti_xlsx', 'employee_xlsx', 'holiday_xlsx']` — missing `'laporan_absensi_sync'`, causing `Proses & Simpan Batch` to fail immediately on `Laporan Absensi Sync` uploads.
  - Audited `detectAttendanceWorkbookSource` (`assets/js/attendance-logic.js:393-430`) and `#ops-upload-run` (`assets/js/ops-views.js:1233-1285`): `findHeaderRowIndex` only scanned 15 rows, `detectAttendanceWorkbookSource` did not return `.aoa` or `.headerRowIndex` (making `ops-views.js:1260` `Array.isArray(detected.aoa)` dead code), and unrecognized sheets silently fell back to `'mitra_transaksi'`.
- [x] **Req #2 (Dashboard Counts Inconsistent / Incorrect)**:
  - Audited live `public.get_workspace_dashboard_bundle` RPC against client logic (`admin.js`, `ops-views.js`, `contract-logic.js`, `attendance-logic.js`, `stationery-logic.js`):
    1. `staffCount`: RPC & `admin.js:2109` checked `!~* 'SOPIR'` (`171`), including `SIKUS` (`excludedDriverNames`), whereas `getStaffEmployeesList` excludes `SIKUS` & `DRIVER` (`170`).
    2. `staffPendingSelectedDate`: RPC counted `attendance_raw_events.is_exception = true` (`15` unknown NIKs on `2026-12-09`) instead of `PERLU_PEMERIKSAAN_HR` (`64` non-driver staff). Meanwhile `getDashboardModuleSummary` (`ops-views.js:7300`) passed `getLocalCurrentMonthKey()` (`2026-12`, cutoff `Nov 6–Dec 5`) instead of `getStaffPayrollPeriodKeyForDate(todayIso)` (`2027-01`, cutoff `Dec 6–Jan 5`) and short-circuited to `get_workspace_dashboard_bundle` first.
    3. `recruitmentAttentionCount`: RPC only returned `leadsRecommended` (`164`), while `admin.js:2126` summed 4 buckets (`231`: `164` leads + `9` awaiting DISC + `58` awaiting interview).
    4. `expiringContracts`: RPC returned `19` vs `buildContractWorkspaceQueue`'s `18` (`classifyExpiringContract` filters non-contract statuses).
    5. `atkNeedBuyCount`: RPC used `current_stock <= min_stock` (`52`) instead of usage-deficit (`buildPurchasePlanSuggestions` -> `21`), and `atkDraftCount` didn't filter out `posted` PRs.
    6. `driverAnomalyCount`: RPC hardcoded `0`, and `hrga_ops_dash_summary_v1` localStorage cache retained stale numbers across reloads.
- [x] **Req #3 (Staff Attendance Management Bulk Save)**:
  - Audited `renderStaffManagementView` (`assets/js/ops-views.js:1942-2587`): every row rendered an individual `.ops-rev-confirm` `Simpan` button; editing multiple employees or dates required saving row-by-row.

### Sub-Segment 0.2: Implementation Plan
1. **Live DB + Migration (`database/migrations/20261212_hrga_v16_fixes.sql`) & Column Auto-Detect (`attendance-logic.js`, `ops-views.js`)**:
   - Alter `attendance_upload_batches_source_type_check` in live Supabase & migration SQL to allow `'laporan_absensi_sync'`.
   - Upgrade `detectAttendanceWorkbookSource` & `findHeaderRowIndex` (40-row scan) to classify purely from normalized column headers inside each worksheet and return `{ sourceType, sheetName, headerRowIndex, aoa, label }`; disallow silent fallback to `mitra_transaksi` when `auto` detects no matching column layout.
2. **Unify Dashboard SQL RPC & Client Computations (`database/migrations/20261212_hrga_v16_fixes.sql`, live RPC, `ops-views.js`, `admin.js`)**:
   - Rewrite `get_workspace_dashboard_bundle` in live Supabase & migration SQL so `staffCount` (`170`), `driverCount` (`7`), `staffFocusDate` (`todayIso` in `Asia/Jakarta`), `staffPendingSelectedDate` (`PERLU_PEMERIKSAAN_HR` excluding `excludeAttendance`/off-days), `recruitmentAttentionCount` (`231`), `expiringContracts` (`18`), `passFinalInterview` (`2`), `atkNeedBuyCount` (`21` usage-deficit matching `buildPurchasePlanSuggestions`), and `atkDraftCount` (drafts only) match JS modules identically.
   - Fix `ops-views.js:getDashboardModuleSummary` to compute real client metrics using `getStaffPayrollPeriodKeyForDate(todayIso, state.settings)` instead of short-circuiting to stale RPC, and fix `admin.js` (`renderDashboard`) so `staffCount` is never overwritten with `!SOPIR` `171` and stale `hrga_ops_dash_summary_v1` cache is cleanly rotated (`hrga_ops_dash_summary_v2`).
3. **Bulk Save for Staff Attendance Management (`ops-views.js`, `workspace.css`)**:
   - Remove per-row `Simpan` buttons, track dirty edits across rows/dates/pages in `pendingEditsByKey`, render a clean `Status` badge (`Belum` / `Siap Simpan` / `Tersimpan ✓` + Superadmin `Unsave`), and add a single header bulk action `#ops-staff-save-all` (`Simpan Penyesuaian`) saving all modified rows in one batch upsert.
4. **Tests, Verification & `PROGRESS.md`**:
   - Add Phase 21 automated tests in `tests/ops-logic.test.mjs`, verify SQL RPC output matches JS counts live against Supabase, run full test suite + `compile_applet` + `lint_applet`, and log final completion in `PROGRESS.md`.

### Segment 1: Implementation & Verification Progress
- [x] **Sub-Segment 1.1 (Reading & Planning Logged)**: Audited live DB constraints, Dashboard RPC vs client divergences, upload auto-detect, and Staff Management actions; logged Phase 21 plan in `PROGRESS.md`.
- [x] **Sub-Segment 1.2 (Attendance Batch Constraint & Column Auto-Detect — `database/migrations/20261212_hrga_v16_fixes.sql`, `assets/js/attendance-logic.js`, `assets/js/ops-views.js`)**:
  - Updated live & migration SQL constraint `attendance_upload_batches_source_type_check` to permit `'laporan_absensi_sync'`.
  - Refactored `detectAttendanceWorkbookSource` and `findHeaderRowIndex` (`maxScan = 40`, per-cell anchored regex matching) to identify workbook format strictly from internal sheet column headers (ignoring filenames/sheet names), returning `{ sourceType, sheetName, headerRowIndex, aoa, label }` and refusing unrecognized column layouts instead of silently falling back to `mitra_transaksi`.
- [x] **Sub-Segment 1.3 (Aligned Dashboard RPC & Client Metrics — `database/migrations/20261212_hrga_v16_fixes.sql`, `assets/js/admin.js`, `assets/js/ops-views.js`)**:
  - Rewrote `public.get_workspace_dashboard_bundle` in live Supabase & migration SQL so `staffCount` (`170`, excluding drivers/admin/`SIKUS`/`excludeAttendance`), `driverCount` (`7`), `staffFocusDate` (Asia/Jakarta `todayIso`), `staffPendingSelectedDate` (`PERLU_PEMERIKSAAN_HR`), `recruitmentAttentionCount` (`231`), `expiringContracts` (`18`), `passFinalInterview` (`2`), `atkNeedBuyCount` (`21` usage-deficit matching `buildPurchasePlanSuggestions`), and `atkDraftCount` (`1` excluding `posted`) match client views cleanly.
  - Fixed `ops-views.js:getDashboardModuleSummary` to keep single-RPC fast path when ops state cache is empty and evaluate client state with `getStaffPayrollPeriodKeyForDate(staffFocusDate, state.settings)` (covering cutoff `Dec 6–Jan 5` -> `'2027-01'`) when state is hydrated, rotated `DASHBOARD_SUMMARY_CACHE_KEY` to `'hrga_ops_dash_summary_v2'`, and aligned `admin.js:renderDashboard` fallbacks.
- [x] **Sub-Segment 1.4 (Staff Attendance Management Bulk Save — `assets/js/ops-views.js`, `assets/css/workspace.css`)**:
  - Removed per-row `.ops-rev-confirm` `Simpan` buttons, introduced `pendingEditsByKey` (`Map` preserving unsaved row edits across date switches, search, and pagination), added row highlight `#ops-staff-tbody tr.is-dirty-row`, status column badges (`Belum` / `Siap Simpan` / `Tersimpan`), and header bulk action `#ops-staff-save-all` (`Simpan Penyesuaian (N)`) saving all edited staff attendance reviews and meal overrides in batch.

### Segment 2: Automated Verification & Build Health
- [x] **Sub-Segment 2.1 (`tests/ops-logic.test.mjs`, syntax, build, lint & live server checks)**:
  - Updated `hrga_ops_dash_summary_v2` test check and added `Phase 21` test verifying SQL v16 constraint/RPC parity, deep-header & column-only workbook detection, cutoff `'2027-01'` pending evaluation, and Staff Management bulk-save DOM/CSS contracts (`58/58` passing across `tests/ops-logic.test.mjs` & `tests/perf-arch.test.mjs`).
  - Verified JS syntax (`node --check`), `compile_applet`, `lint_applet`, and live `/healthz` + `/`.

---

## Phase 22 — Extreme Manual UX Optimization, Unified Staff Attendance & Reholz Rules, 24h Format, and Reliable Re-Upload Continuation

### Sub-Segment 0.1: Reading & Live DB Analysis Findings
- [x] **Req #1 (Remove Redundant Periode Controls in Staff Attendance Management)**:
  - Audited `renderStaffManagementView` (`assets/js/ops-views.js:1962-1980`, `2200-2249`): the `Periode` (`<input id="ops-staff-period" type="month">` + `< Prev` / `Next >`) block duplicates and conflicts with the `Tanggal` range controls (`#ops-staff-date-from` s/d `#ops-staff-date-to`), creating unnecessary clutter.
- [x] **Req #2 (Extreme Frontend-to-Backend Performance Optimization)**:
  - Audited CPU & DOM hotspots across `attendance-logic.js`, `ops-views.js`, `common.js`, and live PostgreSQL indexes/RPCs:
    1. `processStaffAttendancePeriod` & `processStaffMealAllowanceReport` called `normalizeOpsSettings(settings)` on every day inside employee-day loops (`~170 × 31 = 5,270+` full deep normalizations per render) and computed full 31–62 day windows even when the user views a single `Tanggal` range.
    2. Switching date range (`#ops-staff-focus-prev`, `#ops-staff-focus-next`, `#ops-staff-date-from`, `#ops-staff-date-to`) rebuilt the entire `host.innerHTML` and re-rendered everything from scratch.
    3. `common.js:initExcelTableFilters` + `MutationObserver` wiped `rowCellFilterCache` for every existing row and re-scanned column headers on every 15-row progressive chunk append and on every manual keystroke inside inline edit inputs.
    4. `ops-views.js:syncOpsStateCache` ran unthrottled IndexedDB structured clones synchronously after manual edits, causing noticeable hitches on Save/Unsave.
    5. Live DB audit (`public.attendance_raw_events`, `staff_attendance_reviews`, `employees`): expressions normalizing whitespace-stripped NIK (`upper(regexp_replace(employee_no, '\s+', '', 'g'))`) lacked dedicated functional B-tree indexes, and batch pre-checks used PostgREST `.limit(10000)` which silently truncates at PostgREST's `max_rows = 1000` cap.
- [x] **Req #3 (Unified HR Adjustment + T/PA, 24-Hour Time Format, Reholz `Ket = Ontime`, and Reholz Attendance Code Mapping)**:
  - Audited `ops-views.js:1981-2135`: `Perlu Penyesuaian HR` (`PENDING`) and `Terdeteksi T / PA` (`AUTO_FLAG`) were split across separate filters, forcing HR to switch filters back and forth.
  - Audited `.ops-rev-in` & `.ops-rev-out` (`ops-views.js:2085-2087`): native `<input type="time">` delegates formatting to browser OS locale (often rendering 12h AM/PM).
  - Audited `parseLaporanAbsensiSyncRows`, `parseRadinAttendanceRows`, `normalizeStaffAttendanceCode`, and `processStaffAttendancePeriod` (`attendance-logic.js`):
    1. Reholz `Ket` (`raw_payload.ket`) was stored in sync parser but never inspected during late/early evaluation—so flexible/dinas-luar Reholz employees marked `Ontime` in `Ket` could be wrongly flagged as `T` (Terlambat) or `PA` (Pulang Awal).
    2. Reholz attendance codes (`H, DL1..DL4, DLL, P, P1..P4, PL -> H`; `SDL1..SDL4, SDLL -> L`; `SDR-DL1..SDR-DL4, SDR-DLL, SDR, STD -> S`; `CT -> CT`; `ITB -> I`; any other non-empty Reholz attendance code = Cuti Istimewa `-> CT`) were only partially handled (`DL1` only).
- [x] **Req #4 (Attendance Upload `23505` Duplicate Error, Loading Indicator, Re-evaluation & HR Pool Isolation)**:
  - Root cause of live `23505` (`Batch tersimpan, namun sebagian log baru gagal disimpan: Data duplikat terdeteksi`): `ops-views.js:1115` fetched existing raw events with `.limit(10000)`, which Supabase PostgREST silently capped at **1,000 rows** (while Dec 1–9 already has **1,333** rows in `attendance_raw_events`). The missing ~333 rows escaped deduplication, got classified as brand-new `accepted` rows with identical `id`/`fingerprint`, and `.insert(result.accepted)` crashed with `23505`.
  - Clicking `#ops-upload-run` (`Proses & Simpan Batch`) gave zero loading visual feedback while parsing `.xls/.xlsx` and saving to Supabase.
  - Audited continuation logic in `buildAttendanceBatchResult`: re-uploads with updated punches, updated `ket` (`Ontime`/status), or newly approved leave codes must re-evaluate and complete/update unconfirmed raw rows while strictly isolating and never altering HR manually confirmed rows (`staff_attendance_reviews.is_confirmed = true`).

### Sub-Segment 0.2: Implementation Plan
1. **Backend Indexes & Atomic Attendance Batch RPCs (`database/migrations/20261213_hrga_v17_att_opt.sql` + Live Supabase)**:
   - Add compact-NIK expression indexes on `attendance_raw_events`, `staff_attendance_reviews`, and `employees`.
   - Add `public.get_attendance_events_for_dates(p_start_date date, p_end_date date)` RPC returning all existing raw events + confirmed review keys in range without PostgREST's 1,000-row cap.
   - Add `public.upsert_attendance_batch_rpc(p_batch jsonb, p_events jsonb, p_completed_keys jsonb)` SECURITY DEFINER atomic RPC checking `is_portal_admin()`, enforcing HR-confirmed row protection server-side (`is_confirmed = true`), cleanly upserting new/updated raw events without `23505` `id`/`fingerprint` conflicts, and clearing unconfirmed `PERLU_PEMERIKSAAN_HR` reviews for newly completed keys.
2. **Reholz Rules, `Ket = Ontime`, Upload Continuation & Compute Speedup (`assets/js/attendance-logic.js`)**:
   - Memoize normalized settings (`_normalized` guard) once per computation call so employee-day loops eliminate thousands of redundant `normalizeOpsSettings` allocations.
   - Add optional `dateRange: { startDate, endDate }` narrowing to `processStaffAttendancePeriod` so narrow daily screens skip unviewed dates.
   - Implement exact Reholz attendance code mapper (`H/DL1..4/DLL/P/P1..4/PL -> H`, `SDL1..4/SDLL -> L`, `SDR-DL1..4/SDR-DLL/SDR/STD -> S`, `CT -> CT`, `ITB -> I`, other non-empty Reholz leave/attendance codes = Cuti Istimewa -> `CT`), store `ket` cleanly in `raw_payload`, and honor `Ket = Ontime` on Reholz staff so flexible/dinas-luar schedules are never inverted into `T`/`PA`.
   - Strengthen `buildAttendanceBatchResult` re-evaluation (detect updated `check_in`/`check_out`, `raw_code`, `source_status`, `raw_payload.ket`, resolved exceptions without downgrading complete rows to stale incomplete retries) and preserve `confirmedReviewSet` isolation.
3. **Clean Lightweight UI, Loading Spinner, 24h Format & DOM Optimization (`assets/js/ops-views.js`, `assets/js/common.js`, `assets/css/workspace.css`)**:
   - Optimize `common.js` table filter observer (skip excluded/bulk-edit tables & avoid full-body cache clears on incremental chunk renders and row input edits).
   - Remove `Periode` stepper (`#ops-staff-period*`) from Staff Attendance Management, unify `Penyesuaian HR` and `Terlambat / PA` into default `PENDING` queue, replace `<input type="time">` with strict 24-hour `HH:mm` controls (`00:00–23:59`), render via `dateRange` + in-place table/KPI refresh without rebuilding container chrome, and idle-defer IDB cache writes.
   - Add `#ops-upload-run` loading spinner & busy lock + RPC-backed `handleBatchSave` (with paginated fallback) in Attendance Upload, keeping UI clean without unnecessary helper clutter.
4. **Tests, Live Verification & Final Documentation (`tests/ops-logic.test.mjs`, `tests/perf-arch.test.mjs`, `PROGRESS.md`)**:
   - Add Phase 22 tests covering Reholz code mapping, `Ket = Ontime`, >1000-row upload re-evaluation & HR pool lock, Staff Attendance unified queue + 24h inputs + removed Periode, spinner state, and SQL v17 RPC/index checks.
   - Run `node --check`, `node --test`, `compile_applet` + `lint_applet`, restart dev server, verify HTTP & live RPCs, and log completion in `PROGRESS.md`.

### Segment 1: Implementation & Verification Progress
- [x] **Sub-Segment 1.1 (Reading, Live DB Root-Cause Audit & Planning Logged)**: Audited >1000-row upload `23505` failure, Staff Management CPU/DOM bottlenecks, Reholz code/`Ket` rules, and logged Phase 22 Plan & Findings in `PROGRESS.md`.
- [x] **Sub-Segment 1.2 (Backend Schema v17 — `database/migrations/20261213_hrga_v17_att_opt.sql` & Live Supabase)**:
  - Deployed compact-NIK functional B-tree indexes (`idx_att_raw_nik_compact_date`, `idx_staff_rev_nik_compact_date`, `idx_employees_nik_compact`).
  - Created & deployed `public.get_attendance_events_for_dates(date, date)` (eliminating PostgREST's 1,000-row silent truncation on large attendance batches) and `public.upsert_attendance_batch_rpc(jsonb, jsonb, jsonb)` (atomic batch upsert, conflict-safe across `id` & `fingerprint`, enforcing server-side isolation against overwriting HR manually confirmed rows).
- [x] **Sub-Segment 1.3 (Reholz Code Mapping, `Ket = Ontime`, Continuation & Compute Fast-Path — `assets/js/attendance-logic.js`)**:
  - Added `normalizeSettingsFast` memoization guard (`_isNormalizedOpsSettings`) eliminating thousands of redundant `normalizeOpsSettings` allocations per render.
  - Added optional `dateRange: { startDate, endDate }` window narrowing to `processStaffAttendancePeriod` so daily Staff Management skips unviewed dates.
  - Exported `normalizeReholzAttendanceCode`, `isReholzEmployeeRecord`, and `isReholzKetOntime`; implemented strict Reholz mapping (`H/DL1..DL4/DLL/P/P1..P4/PL -> H`, `SDL1..SDL4/SDLL -> L`, `SDR-DL1..SDR-DL4/SDR-DLL/SDR/STD -> S`, `CT -> CT`, `ITB -> I`, other non-empty Reholz leave codes = Cuti Istimewa `-> CT`) across sync/Radin parsers and batch builder, plus protected Reholz `Ket = Ontime` rows from being inverted into `T`/`PA` across both `processStaffAttendancePeriod` and `processStaffMealAllowanceReport`.
  - Upgraded `buildAttendanceBatchResult` continuation detection to update existing unconfirmed raw events when `check_in`/`check_out`, `raw_code`, `source_status`, or `raw_payload.ket` changes while strictly isolating `is_confirmed = true` HR adjustments (`hrLockedSkipped`).
- [x] **Sub-Segment 1.4 (DOM/Table Fast-Path, 24h Format & Upload Loading UX — `assets/js/common.js`, `assets/css/workspace.css`, `assets/js/ops-views.js`)**:
  - Added `normalizeTime24Hm` / `formatTime24Typing` exports and optimized `initExcelTableFilters` (`common.js`) to skip `data-no-filter` tables, isolate `THEAD` vs `TBODY` mutations, and stop wiping filter caches on chunked row appends or manual keystrokes.
  - Updated `ops-views.js` & `workspace.css` in Staff Attendance Management: removed `Periode` selector (`#ops-staff-period*`), merged `Penyesuaian HR` and `Terlambat / PA` into unified `PENDING` filter/KPIs (`Perlu Penyesuaian HR & T / PA`), replaced `<input type="time">` with strict 24-hour `HH:mm` inputs, fixed `check_in_time`/`check_out_time` NOT NULL defaults (`''`), added `<table data-no-filter="true">`, idle-deferred IDB caching (`scheduleOpsStateIdbPersist`), and in-place date range switching (`recomputeStaffRangeData` + `applyDateRangeInPlace`).
  - Updated Attendance Upload (`ops-views.js` & `workspace.css`): added `setUploadButtonBusy` loading spinner (`.ops-btn-spinner` with 1-frame pre-paint yield before `XLSX.read`), wired `get_attendance_events_for_dates` full-scope pre-check (with paginated `.range()` fallback) and chunked `upsert_attendance_batch_rpc` atomic save (with conflict-safe fallback) + clean UI free of extraneous guides.
- [x] **Sub-Segment 1.5 (Live Supabase RPC & Schema Audit Verification)**:
  - Verified live on `osjikdsebniwnzancsjl`: `v17_rpc_count = 2` (`get_attendance_events_for_dates`, `upsert_attendance_batch_rpc`), `v17_idx_count = 3` (`idx_att_raw_nik_compact_date`, `idx_staff_rev_nik_compact_date`, `idx_employees_nik_compact`), covering all `1,333` Dec 2026 raw events and `101` `Ket = Ontime` rows.

### Segment 2: Automated Verification & Build Health
- [x] **Sub-Segment 2.1 (`tests/ops-logic.test.mjs`, `tests/perf-arch.test.mjs`, syntax, build, lint & HTTP verification)**:
  - Added `Phase 22` tests across `tests/ops-logic.test.mjs` and `tests/perf-arch.test.mjs`; all `60/60` tests passed cleanly (`node --test tests/ops-logic.test.mjs tests/perf-arch.test.mjs`), along with `node --check` on every module in `assets/js/*.js`, `compile_applet`, `lint_applet`, and live local HTTP 200 checks.

---

## Phase 23 — Backend-First Attendance Compute, Canonical NIK/PIN Alias Mapping, Multi-Tap 5 PM Protection & Cross-Source Punch Unification

### Sub-Segment 0.1: Live Database & Pipeline Audit Findings
- [x] **Req #1 (Backend Does Not Handle Heavy Attendance Ingestion & Computation)**:
  - Audited `ops-views.js`, `attendance-logic.js`, and Supabase SQL (`v14`–`v17`): upload parsing, identity matching, punch folding, deduplication, and Staff Attendance/Meal evaluation ran almost entirely in browser JS instead of PostgreSQL. Meanwhile `get_staff_attendance_summary_rpc` (`v15`) was never wired to replace full client attendance/meal loops.
- [x] **Req #2 (NIK / Machine PIN Mismatches & Employees With Complete Punches Read as Absent)**:
  - Audited live `attendance_raw_events` (`1,484` rows) against `public.employees` (`178` rows):
    1. **Zero canonical `employee_id` linkage & missing persistent alias table**: `1,484 / 1,484` rows had `employee_id = NULL`. Distinct real staff mismatches sat unlinked as `is_exception = true` (`KT 130201` -> `KT 120509` `BUDI HARTOYO`, `SFRD2345` -> `ST 260903` `SAMSUL HARIYADI`), and mapping an exception in UI (`ops-resolve-exc`) only updated 1 row without storing a reusable alias rule for subsequent uploads.
    2. **Cross-source shadow bug (`laporan_absensi_sync` blank row hiding `mitra_transaksi` punches)**: Both `processStaffAttendancePeriod` (`attendance-logic.js:1027`) and `get_workspace_dashboard_bundle` (`v16:313`) picked strictly the lowest `sourcePriority` row (`laporan_absensi_sync`) per `(employee, date)` even when that sync row had empty `check_in = ''`, `check_out = ''`, `source_status = 'PERLU_PEMERIKSAAN_HR'`, completely hiding complete `07:19 - 17:04` machine punches present in `mitra_transaksi` (e.g. `ST 260501` Dec 8–9).
    3. **Garbage historical rows**: `excelSerialToIsoDate` accepted serials `1000..36525`, causing Radin XLSX tariff legend lines (`Uang Makan Reguler / Harian`, `Pulsa per Hari`, `Transport per Hari`, `Tarif Piket per Jam`, Rp amounts `10000`–`20000`) to enter DB with `1910–1954` work dates.
- [x] **Req #3 (Multiple Evening / 5 PM Taps Overwriting Morning Clock-In & Setting `check_in = check_out`)**:
  - Audited `35` live rows in `attendance_raw_events` with `check_in = check_out` (`>= 12:00:00`, e.g., `ST 240401` `17:03 / 17:03`, `ST 150201` `17:02 / 17:02`, `ST 210608` `18:13 / 18:13`, `ST 121110` `17:11 / 17:11`):
    1. Clustered afternoon/evening taps (`>= 12:00:00`, span `< 60 min`, e.g. `17:01` and `17:03`) or poisoned DB rows (`oldIn = oldOut >= 12:00`) were treated as a full `incIn && incOut` pair in `buildAttendanceBatchResult:740`, overwriting valid morning `07:xx` clock-ins or locking `check_in = '17:03:00'`.
    2. `mitra_transaksi` `M/D/YYYY` vs `DD/MM/YYYY` sheet-level date order was resolved row-by-row instead of inspecting column consistency across the sheet.

### Sub-Segment 0.2: Implementation Plan
1. **Backend Tables, Canonical Identity Resolver & Data Repair (`database/migrations/20261214_hrga_v18_backend_attendance_engine.sql` + Live Supabase)**:
   - Create `public.attendance_identity_aliases` (persistent NIK / Machine PIN / exact-name alias mapping table with RLS).
   - Build `public.resolve_attendance_employee(raw_nik, raw_name, source_type)` (Tier 1: compact/alnum NIK -> Tier 2: saved aliases -> Tier 3: unambiguous normalized full-name auto-alias matching `>= 2` tokens without security/shift collision).
   - Build `public.ingest_attendance_batch_rpc(p_batch, p_punches)` (`SECURITY DEFINER`, `is_portal_admin()`): receives parsed punch rows directly, resolves canonical `employee_id` & `employee_no`, folds raw punches safely (protecting morning `check_in` from 5 PM double-taps, treating clustered `< 60m` `>= 12:00` taps as `check_out` only), guards `staff_attendance_reviews.is_confirmed = true`, repairs poisoned rows, avoids `23505`, and clears stale pending reviews.
   - Build `public.map_attendance_identity_rpc(p_event_id, p_target_employee_no, p_save_alias)` to persist alias rules and retroactively merge/resolve matching exceptions.
   - Run `public.reconcile_attendance_backend_rpc()` in migration to clean existing 1910–1954 legend rows, repair `check_in = check_out` evening single-tap rows (`35` rows), backfill `employee_id`, and link unambiguous historical aliases (`KT 130201 -> KT 120509`, `SFRD2345 -> ST 260903`).
2. **Backend Attendance & Meal Compute RPCs (`database/migrations/20261214_hrga_v18_backend_attendance_engine.sql` + Live Supabase)**:
   - Build `public.get_staff_attendance_computed_rpc(p_start_date, p_end_date, p_entity, p_settings)` computing cross-source punch merges, schedules, Reholz code mapping (`H/DL*/P* -> H`, `SDL* -> L`, `SDR*/STD -> S`, `CT -> CT`, `ITB -> I`, unknown -> `CT`), Reholz `Ket = Ontime` override, late/early flags, meal eligibility, and Ekstra Meal directly in PostgreSQL.
   - Build `public.get_staff_meal_report_rpc(p_anchor_date, p_entity, p_settings)` and update `public.get_workspace_dashboard_bundle` so Dashboard KPIs also use cross-source punch merging and alias-linked `employee_id` matching.
3. **Upload Parser, Punch-Folding & Frontend Thin-Client Wiring (`assets/js/attendance-logic.js`, `assets/js/ops-views.js`)**:
   - Guard attendance date parsing (`minYear = 2000`, reject legend/tariff text lines, sheet-level DMY/MDY consistency).
   - Fix `foldAndMergePunches` in `attendance-logic.js` (`mergeEventPunches` + `mergeRawEventsAcrossSources`): clustered `< 60m` `>= 12:00` taps NEVER populate `check_in`, re-uploads preserve earliest valid `< 12:00` punch & latest valid `>= 12:00` punch across sources (`mitra_transaksi` + `laporan_absensi_sync`), and repair stale `check_in === check_out` rows.
   - Wire `ops-views.js` Attendance Upload to `ingest_attendance_batch_rpc` + `map_attendance_identity_rpc` (with candidate match pre-selection & alias saving), and wire `renderStaffManagementView` & `renderStaffReportsView` to use `get_staff_attendance_computed_rpc` / `get_staff_meal_report_rpc` fast path while keeping JS fallback in sync for demo/offline/unit tests.
4. **Tests & End-to-End Verification (`tests/ops-logic.test.mjs`, `tests/perf-arch.test.mjs`)**:
   - Add Phase 23 tests covering 5 PM multi-tap morning preservation, `check_in = check_out` sanitization, cross-source completeness merge (`sync` blank vs `mitra_transaksi` punches), alias resolution, Radin legend rejection, and v18 backend RPC verification.

### Segment 1: Implementation & Verification Progress
- [x] **Sub-Segment 1.1 (Live Database & Pipeline Root-Cause Audit)**: Audited live Supabase (`attendance_raw_events`, `staff_attendance_reviews`, `employees`), identified 0% `employee_id` linkage, blank `laporan_absensi_sync` shadowing complete `mitra_transaksi` punches, `check_in = check_out` evening tap poisoning (`35` rows), `1910–1954` Radin legend garbage rows, and missing alias persistence.
- [x] **Sub-Segment 1.2 (PostgreSQL Backend Engine v18 — `database/migrations/20261214_hrga_v18_backend_attendance_engine.sql` & Live Supabase)**:
  - Created `public.attendance_identity_aliases` + RLS policies (`att_aliases_admin_all`) and indexes (`idx_att_alias_nik_source`, `idx_att_alias_name_source`, `idx_att_raw_emp_id_date`).
  - Deployed `att_fold_and_merge_punches` and `resolve_attendance_employee` (3-tier resolver: compact/alphanumeric NIK -> persistent aliases -> unambiguous full-name match, never auto-merging vendor `S-MBM-*` security badges).
  - Deployed `ingest_attendance_batch_rpc` (backend canonical normalization, 5 PM multi-tap folding/morning preservation, server-side `is_confirmed = true` HR lock protection, `23505`-free upsert, stale review cleanup) and `map_attendance_identity_rpc` (one-click exception mapping + persistent alias creation + retroactive historical merge).
  - Deployed `get_staff_attendance_computed_rpc`, `get_staff_meal_report_rpc`, and updated `get_workspace_dashboard_bundle` with cross-source punch consolidation (preventing blank sync rows from hiding machine punches), `COALESCE(cd.day_type, '')` boolean safety, Reholz code mapping (`H/DL*/P* -> H`, `SDL* -> L`, `SDR*/STD -> S`, `CT -> CT`, `ITB -> I`, other codes -> `CT`), and Reholz `Ket = Ontime` protection.
  - Executed `reconcile_attendance_backend_rpc()` live on DB (idempotent): purged `5` legend rows (`1910–1954`), repaired `35` poisoned `check_in = check_out` evening rows, linked `1,350` rows to canonical `employee_id` + NIK (including `KT 130201 -> KT 120509` and `SFRD2345 -> ST 260903`), leaving `0` `check_in = check_out` rows, `0` pre-2000 rows, and preserving `129` genuinely unmapped vendor/numeric IDs in HR Exception Queue.
- [x] **Sub-Segment 1.3 (Parser Safeguards, Punch Folding & Cross-Source Merge — `assets/js/attendance-logic.js`)**:
  - Guarded `excelSerialToIsoDate` & `parseAttendanceDateTime` (`minYear = 2000`), added `detectSlashDmyInColumn` sheet-level DMY/MDY disambiguation in `parseLaporanTransaksiRows`, and ignored tariff legend lines in `parseRadinAttendanceRows`.
  - Exported `sanitizePunchPair`, `foldDailyPunchTimes`, `mergePunchWindows`, `resolveAttendanceEmployeeFallback`, and `consolidateCrossSourceEvents` — wired across `buildAttendanceBatchResult`, `processStaffAttendancePeriod`, and `processStaffMealAllowanceReport`.
- [x] **Sub-Segment 1.4 (Frontend Thin-Client RPC Wiring — `assets/js/ops-views.js`)**:
  - Wired Attendance Upload (`handleBatchSave`) to chunked `ingest_attendance_batch_rpc` (grouped cleanly by employee+date) and `.ops-resolve-exc` to `map_attendance_identity_rpc` (with `resolveAttendanceEmployeeFallback` suggested candidate pre-selection and persistent alias registration).
  - Wired `renderStaffManagementView` (`recomputeStaffRangeData`) and `renderStaffReportsView` (`paintStaffReportResults`) to `get_staff_attendance_computed_rpc` & `get_staff_meal_report_rpc` with response caching, race-condition sequence guards, and synchronized JS fallback for Demo/offline mode.

### Segment 2: Automated Verification & Build Health
- [x] **Sub-Segment 2.1 (Tests, Syntax, Build, Lint & Live Server Verification)**:
  - Added Phase 23 unit & integration tests in `tests/ops-logic.test.mjs` and `tests/perf-arch.test.mjs` (`62/62` passing across ops & perf-arch suites).
  - Verified `node --check` on every `assets/js/*.js` module, `compile_applet`, `lint_applet`, live Supabase RPC outputs (`get_staff_attendance_computed_rpc`, `get_staff_meal_report_rpc`, `get_workspace_dashboard_bundle`), and local server `/healthz` + `/`.

---

## Phase 24 — System Settings Danger Zone: Password-Protected Purge of Uploaded Attendance

### Sub-Segment 0.1: Implementation Plan
1. **Server-Side RPC (`database/migrations/20261215_hrga_v19_purge_uploaded_attendance.sql` + Live Supabase)**:
   - Add `public.purge_uploaded_attendance_rpc(p_password text)` (`SECURITY DEFINER`, `is_portal_admin()`) verifying authorization via built-in `sha256` digest before clearing `attendance_raw_events`, `attendance_upload_batches`, and unconfirmed `staff_attendance_reviews` (`is_confirmed = false`), while preserving confirmed HR adjustments and NIK aliases.
2. **Danger Modal & System Settings UI (`assets/js/admin-modals.js`, `assets/js/ops-views.js`, `assets/css/workspace.css`)**:
   - Export `openDangerPasswordModal` (XSS-safe `.textContent` bindings, password prompt, inline error & loading lock).
   - Add `.ops-danger-card` + `#ops-purge-uploaded-att-btn` at the bottom of `renderOpsSettingsView` (`Operations & Formulas` under System Settings) wired to `purgeUploadedAttendanceData(ctx, pwd)` (live RPC + demo/fallback + dashboard/IDB cache invalidation).
3. **Verification (`tests/perf-arch.test.mjs`, Live RPC Rejection Check, Build & Lint)**:
   - Add Phase 24 automated tests, verify live DB rejects unauthorized/wrong-password callers cleanly without altering production rows, and run full test + build + lint checks.

### Segment 1: Progress
- [x] **Sub-Segment 1.1 (Backend RPC & Live Verification)**: Created & deployed `20261215_hrga_v19_purge_uploaded_attendance.sql` to live Supabase (`HTTP 201`), verified non-admin & wrong-password rejection (`42501`), and verified transactional rollback delete integrity without modifying production records.
- [x] **Sub-Segment 1.2 (Frontend Danger Zone UI & Modal)**: Added `openDangerPasswordModal` (`assets/js/admin-modals.js`), Danger Zone card + `#ops-purge-uploaded-att-btn` + `purgeUploadedAttendanceData` (`assets/js/ops-views.js`), and `.ops-danger-card` styles (`assets/css/workspace.css`).
- [x] **Sub-Segment 1.3 (Tests, Build & Lint)**: Added Phase 24 tests in `tests/perf-arch.test.mjs`; verified `node --check`, `node --test`, `compile_applet`, `lint_applet`, and `/healthz`.

---

## Phase 26 — Staff Attendance Priority & Punch-Lock, CI/PC Leave Codes, Sidebar Restructure, Two-Way Annual Leave & 1-Year HRMS Accrual, Flexible Exclusions, and Performance Architecture

### Segment 0: System Reading, Live Database Audit & Plan
- [x] **Sub-Segment 0.1 (Codebase & Live Supabase Audit Completed)**:
  - **Staff Attendance Management (`assets/js/ops-views.js`, `assets/js/attendance-logic.js`, `assets/js/ops-settings-logic.js`)**:
    - Mapped priority queue rendering in `renderStaffManagementView`: needs strict 1..5 HR adjustment priority sort (`1. Kosong Absen Keduanya` with yellow `.is-missing` border -> `2. Kosong Absen Salah Satu` -> `3. Terlambat` -> `4. Pulang Awal` -> `5. Hadir`), read-only punch lock on uploaded `check_in`/`check_out` values (only empty CI/CO editable), unconditional full-table `consolidateCrossSourceEvents` removed from mount for speed, and `CI` (*Cuti Istimewa*) + `PC` (*Potong Cuti*) added cleanly.
    - Mapped ReHolz Time Off codes: `CBA, CH, CIH, CIM, CK, CKA, CKM, CKTN, CL, CM, CMA, CRM, CTPDP, CTSPB, DLKA1, DLKA2, DLKA3, DLKA4, OTL` -> **`CI`** (does NOT deduct annual leave), while **`PC`** deducts annual leave.
  - **Navigation & Directory (`index.html`, `assets/js/workspace-logic.js`, `assets/js/admin.js`)**:
    - `Employee Directory` (`renderEmployees`) still renders `Snapshot Delta Check` (`delta`) and `Saldo Cuti & Import Cuti.xlsx` (`cuti`) subtabs — must be removed.
    - `Calendar Settings` (`attendanceCalendar`) and `Conditional Holiday Schedule` (`attendanceStaffHoliday`) must move from `Attendance Suite` into `SYSTEM SETTINGS`.
    - `Attendance Suite` -> `Staff` must contain exactly 6 items: `Employee Directory`, `Contracts`, `Annual Leave` (`attendanceStaffLeave`), `Attendance Upload`, `Attendance Management`, `Reports`. `Drivers` stays unchanged.
  - **Annual Leave, Two-Way Sync, Exclusions & Live Supabase (`osjikdsebniwnzancsjl`)**:
    - Inspected live `public.employee_leave_balances` (`0` rows), `portal_settings` (`hrga_ops_settings_v1` lacks `CI`/`PC` in `codebook` & `staffReportTotalColumns`; `mealExceptions` holds `mexc-24` `TAN SYLVIA DEWI / ST 000000` `Direktur` with `excludeAttendance: false`), and `docs/hrms-sync-apps-script.gs` + `server.js` + `supabase/functions/hrms-proxy/index.ts`.
    - Baseline tests (`node --test tests/*.mjs`): `126 pass / 6 fail` (all 6 pre-existing in `tests/logic.test.mjs`; `tests/ops-logic.test.mjs` and `tests/perf-arch.test.mjs` pass 100%).
- [x] **Sub-Segment 0.2 (Implementation Plan — 6 Segments)**:
  1. **Segment 1 (`ops-settings-logic.js`, `attendance-logic.js`)**: Add `CI` & `PC` codes + ReHolz `REHOLZ_CI_CODES` mapping, `getStaffAdjustmentPriorityRank` (1..5), flexible `excludedEmployees` check, Annual Leave <-> Attendance two-way date overlay (`CT` in Management, `PC` deduction + tagging in Annual Leave), and 1-year `join_date` accrual calculator.
  2. **Segment 2 (`index.html`, `workspace-logic.js`, `admin.js`)**: Restructure sidebar (`Attendance Suite -> Staff` 6 items; `Calendar Settings` + `Conditional Holiday Schedule` in `SYSTEM SETTINGS`), wire `attendanceStaffLeave`, remove `delta` & `cuti` subtabs from `Employee Directory`.
  3. **Segment 3 (`ops-views.js`, `workspace.css`)**: Implement Staff Attendance Management priority sort, yellow both-empty borders, uploaded punch locks, lightweight mount optimization, `CI`/`PC` in Staff Reports, and System Settings flexible Staff Attendance Exclusion Manager.
  4. **Segment 4 (`ops-views.js`, `server.js`, `supabase/functions/hrms-proxy/index.ts`, `docs/hrms-sync-apps-script.gs`, `docs/HRMS_SYNC_GUIDE.md`)**: Build clean `Annual Leave` view (`NIK` first column, manual `CT` input, `PC` markers, HRMS pull keyed by `NIK`, 1-year `join_date` anniversary quota fix in GAS + client).
  5. **Segment 5 (`database/migrations/20261218_hrga_v22_leave_ci_pc_exclusions.sql` + Live Supabase)**: Deploy v22 PostgreSQL engine (`CI`/`PC`, `uploaded_check_in`/`uploaded_check_out`, `CT` leave overlay, flexible exclusions across Management/Reports/Dashboard, `portal_settings` normalization).
  6. **Segment 6 (Tests, Verification & Optimization Architecture Recommendation)**: Update tests, verify `node --check`, `node --test`, `compile_applet` + `lint_applet`, restart server, record final progress, and provide architecture optimization recommendation.

### Segment 1: Settings, CI/PC Codes, Priority Sort, Exclusions & Annual Leave Engine (`ops-settings-logic.js`, `attendance-logic.js`)
- [x] **Sub-Segment 1.1 (`assets/js/ops-settings-logic.js`)**:
  - Updated `STAFF_ATTENDANCE_CODE_ORDER` (`['H', 'S', 'I', 'A', 'T', 'PA', 'CT', 'CI', 'PC', 'L', 'DS']`), `DEFAULT_STAFF_REPORT_TOTAL_COLUMNS`, and `DEFAULT_STAFF_CODEBOOK` with **`CI`** (*Cuti Istimewa*) and **`PC`** (*Potong Cuti*).
  - Added `excludedEmployees` + `normalizeExcludedAttendanceEmployees` for flexible attendance exclusions in System Settings, and added automatic legacy `staffReportTotalColumns` upgrade in `normalizeOpsSettings` so saved configurations automatically surface `CI` and `PC`.
- [x] **Sub-Segment 1.2 (`assets/js/attendance-logic.js`)**:
  - Added `REHOLZ_CI_CODES` (`CI, CBA, CH, CIH, CIM, CK, CKA, CKM, CKTN, CL, CM, CMA, CRM, CTPDP, CTSPB, DLKA1, DLKA2, DLKA3, DLKA4, OTL`) mapping to **`CI`** (never cuts annual leave), while `'PC'` maps strictly to **`PC`** (cuts annual leave), and unknown ReHolz leave/izin codes route to `'CI'`.
  - Exported `getStaffAdjustmentPriorityRank` implementing exact 1..5 HR adjustment priority (`1. Kosong Keduanya`, `2. Kosong Salah Satu`, `3. Terlambat`, `4. Pulang Awal`, `5. Hadir`).
  - Updated `isEmployeeExcludedFromAttendance` to honor `attendance.excludedEmployees` alongside `mealExceptions[].excludeAttendance`, `driver.excludedDriverNames`, and `/ADMIN/`.
  - Updated `processStaffAttendancePeriod` and `processStaffMealAllowanceReport` to track `uploaded_check_in` / `uploaded_check_out`, overlay `Annual Leave` (`CT`) dates automatically onto Staff Attendance & Reports, count `CI`/`PC`, and include `CI`/`PC` in meal/OT forfeit rules.
  - Exported `normalizeLeaveDateEntries`, `computeOneYearLeaveEligibility`, `reconcileAnnualLeaveRecords`, and `parseHrmsLeavePullRows` implementing strict 1-year `join_date` service anniversary leave accrual, NIK-keyed HRMS leave matching, and two-way `PC` deduction tagging.

### Segment 2: Sidebar Restructure & Employee Directory Cleanup (`index.html`, `workspace-logic.js`, `admin.js`)
- [x] **Sub-Segment 2.1 (`index.html`, `workspace-logic.js`)**:
  - Restructured `Attendance Suite` -> `Staff` subgroup strictly to 6 items: `Employee Directory` (`employees`), `Contracts` (`contracts`), `Annual Leave` (`attendanceStaffLeave`), `Attendance Upload` (`attendanceUpload`), `Attendance Management` (`attendanceStaffManagement`), and `Reports` (`attendanceStaffReports`). Kept `Drivers` unchanged.
  - Moved `Calendar Settings` (`attendanceCalendar`) and `Conditional Holiday Schedule` (`attendanceStaffHoliday`) into `SYSTEM SETTINGS`.
  - Synchronized `PORTAL_MENU_GROUPS` in `assets/js/workspace-logic.js`.
- [x] **Sub-Segment 2.2 (`assets/js/admin.js`)**:
  - Removed `Snapshot Delta Check` (`delta`) and `Saldo Cuti & Import Cuti.xlsx` (`cuti`) subtabs from `renderEmployees()` so Employee Directory loads directly into the clean 18-column directory.
  - Registered `attendanceStaffLeave: 'Annual Leave'` in `TITLES`, `dataViews`, `opsCtx` (`getHrmsConfig`, `onSaveHrmsConfig`), and `loadView`.

### Segment 3: Staff Attendance Overhaul, Reports & Flexible Exclusions (`ops-views.js`, `workspace.css`)
- [x] **Sub-Segment 3.1 (`assets/css/workspace.css`)**:
  - Added `.stf-code-ci` and `.stf-code-pc` styles, read-only locked punch input styles (`.is-locked-punch`, `:disabled`), intensified `.is-missing` yellow borders, and `.ops-leave-chip` / `.ops-leave-chip-pc` chip styles.
- [x] **Sub-Segment 3.2 (`assets/js/ops-views.js` — Staff Attendance Management)**:
  - Sorted HR adjustment rows strictly by `getStaffAdjustmentPriorityRank` (1. Both Empty -> 2. One Empty -> 3. Late `T` -> 4. Early Leave `PA` -> 5. Present `H`).
  - Applied `.is-missing` yellow borders on both empty CI/CO inputs (as well as single empty CI or CO) whenever not an off/leave code (`S/I/A/CT/CI/L`).
  - Locked uploaded attendance `check_in` / `check_out` timestamps as read-only while keeping empty CI/CO inputs editable (enforced both in UI and save handler).
  - Optimized initial mount by removing unconditional full-history `consolidateCrossSourceEvents` evaluation in favor of lazy range-scoped lookup (`dateFrom..dateTo`).
  - Wired two-way `PC` (Potong Cuti) balance synchronization (`syncPcLeaveAdjustmentsBatch`) on save and unsave.
- [x] **Sub-Segment 3.3 (`assets/js/ops-views.js` — Staff Reports & System Settings)**:
  - Updated `Staff Reports` legend, matrix badges, and `staffReportTotalColumns` save mapping to include `CI` and `PC`, and passed `leaveBalances` into `processStaffMealAllowanceReport` fallback.
  - Added flexible **"Pengecualian Absensi Staff"** manager (`#att-excl-tbody`, `#att-excl-add`) in `Operations & Formulas` -> Tab `Jadwal Kerja & Staff`, persisted into `attendance.excludedEmployees`.

### Segment 4: Annual Leave Module (`NIK` Primary Key, Two-Way `CT`/`PC` Sync & 1-Year HRMS Pull)
- [x] **Sub-Segment 4.1 (`assets/js/ops-views.js` — Clean Annual Leave UI)**:
  - Built `renderStaffLeaveView` displaying **`NIK` as Column 1**, entity/eligibility/search filters, 4 clean KPI cards, quick **`+ Input Cuti (CT)`** range entry (1–2 weeks in advance), **`Tarik Cuti HRMS`**, **`Import XLSX`**, **`PC` marker chips** (`.ops-leave-chip-tag`) synced from Attendance Management, and `CT` chip delete controls without noisy guide banners.
  - Redirected legacy `renderEmployeeExtensionsView(..., 'cuti', ...)` callers cleanly to `renderStaffLeaveView`.
- [x] **Sub-Segment 4.2 (`server.js`, `supabase/functions/hrms-proxy/index.ts`)**:
  - Exported `pullLeavesViaGasRpc` and mounted `POST /api/hrms/pull-leave` in `server.js`; added `pull_leave` / `hrms_sync_pull_leave` proxy handling in `supabase/functions/hrms-proxy/index.ts`.
- [x] **Sub-Segment 4.3 (`docs/hrms-sync-apps-script.gs`, `docs/HRMS_SYNC_GUIDE.md`)**:
  - Fixed HRMS Apps Script with `parseHrgaDateIso_`, `addYearsIsoHrga_`, strict **1-year service anniversary quota rule** (`calculateAnnualLeaveEntitlement_`: `0` before 1 year from `Tgl Masuk`, auto-entitled starting at 1st anniversary), NIK-matched `getEmployeeLeaves(token)`, and `hrms_sync_pull_leave` action handler.

### Segment 5: PostgreSQL Migration `v22` & Live Supabase Deployment
- [x] **Sub-Segment 5.1 (Live Database Audit)**: Inspected `employee_leave_balances` constraints (`employee_leave_balances_employee_no_period_label_key` unique constraint confirmed), live `is_employee_active` RPC usage, and `portal_settings` JSONB shape.
- [x] **Sub-Segment 5.2 (Migration & Live Verification)**: Created & deployed `database/migrations/20261218_hrga_v22_leave_ci_pc_exclusions.sql` (`HTTP 201`) updating `att_normalize_reholz_code`, `att_normalize_staff_code`, `get_staff_attendance_computed_rpc`, `get_staff_attendance_summary_rpc`, `get_workspace_dashboard_bundle`, and `portal_settings`. Live read-only checks confirmed `CBA`/`OTL` -> `CI`, `PC` -> `PC`, `uploaded_check_in`/`uploaded_check_out` fields, `CI`/`PC` counters, and `ST 000000` (`TAN SYLVIA DEWI`) excluded from Attendance Management, Reports, and Summary RPCs.

### Segment 6: Automated Tests, Verification & Architecture Advice
- [x] **Sub-Segment 6.1 (Test Alignment & Phase 26 Coverage)**: Updated legacy code-order & Reholz `CI` assertions in `tests/ops-logic.test.mjs`, fixed `isConfigured` import in `assets/js/ops-views.js` (`supabase.js`), and added comprehensive Phase 26 test suites in `tests/ops-logic.test.mjs` and `tests/perf-arch.test.mjs`.
- [x] **Sub-Segment 6.2 (Full Verification)**:
  - `node --check server.js sw.js assets/js/*.js`: PASS (0 syntax errors).
  - `node --test tests/ops-logic.test.mjs tests/perf-arch.test.mjs`: PASS (`68 pass / 0 fail`).
  - `compile_applet` + `lint_applet`: PASS.
  - Secret-leak grep (`sbp_`, `service_role`, `DATABASE_URL`): CLEAN (0 leaks).
  - Dev server restarted & verified HTTP 200 on `/healthz` and `/`.

---

## Phase 27: Perbaikan Tarik Cuti HRMS via Cloud Relay & Alignment Kolom Plant

### Segment 0: Audit Root Cause Kegagalan Tarik Cuti HRMS, Bentuk Tabel HRMS & Schema DB
- [x] **Sub-Segment 0.1 (Audit Cloud Relay & Edge Function `hrms-proxy`)**:
  - Memeriksa fungsi Edge Function `hrms-proxy` live pada project Supabase `osjikdsebniwnzancsjl`: masih berstatus `version: 1` (belum dideploy ulang setelah penambahan rute `pull_leave`).
  - Memeriksa kode Web App HRMS live melalui HTML `userHtml` dan uji RPC `/callback` read-only: HRMS **sudah memiliki fungsi native `getCutiKaryawan(token, {})`** (bukan `getEmployeeLeaves`), serta mengembalikan **130 baris data cuti** dengan `NIK` yang 100% cocok dengan `getEmployees`.
- [x] **Sub-Segment 0.2 (Audit Bentuk Tabel HRMS vs Workspace & Schema PostgreSQL)**:
  - Bentuk kolom HRMS `getCutiKaryawan`: `NO`, `NAMA`, `PT` (`MITRA` / `RADIN`), `TANGGAL MASUK`, `BULAN MASUK`, `Jumlah Cuti`, `Cuti Bersama`, `Cuti yang bisa diambil`, `CT1..CT6` (`PENGAMBILAN 1..6` + `__CUTI_DATE_ISO.CT1..CT6`), `SISA CUTI`, `Terbit Cuti Baru`, `Periode Cuti`, `NIK`.
  - Di HRMS terdapat kolom **`PT`** (`MITRA` / `RADIN`), yang di Workspace Annual Leave perlu diubah penamaannya menjadi kolom **`Plant`** (menampilkan Plant/Home Base karyawan beserta identitas entitasnya, sambil tetap mendukung filter & sinkronisasi nilai `PT` dari HRMS).
  - Menemukan bug constraint PostgreSQL pada tabel `public.employee_leave_balances`: kolom `status` dibatasi `CHECK (status IN ('active', 'pending_review', 'exception'))`, sedangkan client sebelumnya mengirim `'ACTIVE'` / `'BELUM_1_TAHUN'` (uppercase) yang akan gagal saat `upsert`.
- [x] **Plan Perbaikan Phase 27**: Eksekusi selesai di seluruh 4 segmen di bawah ini.

### Segment 1: Perbaikan Cloud Relay Backend & Deploy Edge Function (`supabase/functions/hrms-proxy/index.ts`, `server.js`)
- [x] **Sub-Segment 1.1 (`supabase/functions/hrms-proxy/index.ts`, `server.js`)**: Mengubah `pullLeavesViaGasRpc` agar memanggil fungsi native HRMS `getCutiKaryawan(token, {})` terlebih dahulu (dengan fallback `getEmployeeLeaves`), serta membaca key `data | leaves | cuti | rows` dan `headers`.
- [x] **Sub-Segment 1.2 (Live Supabase Deploy)**: Deploy `hrms-proxy` ke project `osjikdsebniwnzancsjl` (`version: 2`, status `ACTIVE`, HTTP `201`) dan memperbarui `docs/hrms-sync-apps-script.gs` untuk menyertakan field `PT` dan `PLANT`.

### Segment 2: Cloud Relay Client Parity Employee Directory & Annual Leave (`assets/js/hrms-sync-logic.js`, `assets/js/admin-modals.js`, `assets/js/ops-views.js`)
- [x] **Sub-Segment 2.1 (`assets/js/hrms-sync-logic.js`)**: Mengekspor helper Cloud Relay bersama (`getHrmsWorkspaceAccessToken`, `invokeEdgeHrmsProxy`, `callHrmsCloudRelayEndpoint`, `warmHrmsCloudRelay`) dengan refresh JWT otomatis pada `401 UNAUTHORIZED` dan fallback konsisten `/api/hrms/*` → Edge Function `hrms-proxy` → direct fallback.
- [x] **Sub-Segment 2.2 (`assets/js/admin-modals.js` & `assets/js/ops-views.js`)**: Menyatukan Employee Directory dan Annual Leave ke `callHrmsCloudRelayEndpoint` + `warmHrmsCloudRelay`, serta menambahkan modal kredensial HRMS ringan (`openHrmsLeaveCredsModal`) jika konfigurasi HRMS belum lengkap atau gagal autentikasi.

### Segment 3: Alignment Tabel Annual Leave (`PT` → `Plant`), `__CUTI_DATE_ISO`, & Fix DB `status` Constraint
- [x] **Sub-Segment 3.1 (`assets/js/attendance-logic.js`)**:
  - Menambahkan `normalizeLeaveDbStatus` sehingga kolom `status` ke PostgreSQL selalu `'active' | 'pending_review' | 'exception'` (tidak pernah `'ACTIVE'` atau `'BELUM_1_TAHUN'` yang melanggar `employee_leave_balances_status_check`).
  - Menambahkan `resolveLeavePlantDisplay` dan memetakan kolom HRMS `PT` (`MITRA` / `RADIN`) serta `HOME BASE` / `PLANT` menjadi field `plant` (`PASURUAN`, `SURABAYA`, `KILN DRY`, atau `MITRA`/`RADIN`).
  - Memperbarui `parseHrmsLeavePullRows` untuk membaca `__CUTI_DATE_ISO.CT1..CT12` terlebih dahulu per slot sebelum field teks (`CT1..CT6`, `PENGAMBILAN 1..6`, `Tgl 1..6`), serta membaca `JUMLAH CUTI`, `CUTI BERSAMA`, `TANGGAL MASUK`, `TERBIT CUTI BARU`, dan `PERIODE CUTI`.
- [x] **Sub-Segment 3.2 (`assets/js/ops-views.js`)**:
  - Mengubah header kolom `PT` pada tabel Annual Leave menjadi **`Plant`** (`<th>Plant</th>`), menampilkan lokasi Plant + tag entitas (`MITRA`/`RADIN`), dan memperluas pencarian `Cari NIK / Nama / Plant`.
  - Memperbaiki deduplikasi `persistLeaveBalanceRows` dan `syncPcLeaveAdjustmentsBatch` dengan `onConflict: 'id'` (plus fallback `employee_no,period_label`).

### Segment 4: Verifikasi Live Cloud Relay, Unit Test & Build
- [x] **Sub-Segment 4.1 (Live Pull & Parse Verification)**: Uji live `pullLeavesViaGasRpc` terhadap HRMS menghasilkan `130` baris (`unmatched: 0`, `under1yr: 1`), `status` valid `['active', 'pending_review']`, dan `plant` (`KILN DRY`, `PASURUAN`, `SURABAYA`); CORS preflight `hrms-proxy` HTTP `200` dan auth check `401` terverifikasi.
- [x] **Sub-Segment 4.2 (Tests, Build, Lint & Restart)**: Ditambahkan unit & architecture test Phase 27 pada `tests/ops-logic.test.mjs` dan `tests/perf-arch.test.mjs` (`70 pass / 0 fail`).

### Segment 5: Perbaikan Error `invalid input syntax for type uuid: "emp-dk-001"` & Progress Bar Tarik Cuti HRMS
- [x] **Sub-Segment 5.1 (Audit Root Cause UUID & Cache)**:
  - Menemukan penyebab error PostgreSQL `22P02: invalid input syntax for type uuid: "emp-dk-001"`: pada `assets/js/admin.js` (`loadCachedWorkspaceSnapshot`), jika `ws_v2_meta.loadedSlices` masih kosong (`[]` setelah membuka Dashboard), kondisi `meta.loadedSlices.length ? ... : ALL_RECRUIT_SLICES` menandai slice `employees` seolah sudah termuat padahal kosong (`[]`), sehingga `getAllKnownEmployees(ctx)` di `assets/js/ops-views.js` jatuh ke `SEED_EMPLOYEES` (`id: 'emp-dk-001'`) dan menuliskannya ke kolom `employee_id uuid` di tabel `employee_leave_balances`.
  - **Plan**: Memperbaiki guard cache slice pada `admin.js`, menambahkan validasi ketat UUID (`normalizeUuidOrNull`), mengambil `employees` UUID langsung dari Supabase lewat `ensureLiveEmployeesLoaded(ctx)`, memblokir fallback `SEED_EMPLOYEES` pada mode live, serta menambahkan bar progress `.hrms-progress-wrap` di Annual Leave & modal kredensialnya.
- [x] **Sub-Segment 5.2 (`assets/js/admin.js`, `assets/js/attendance-logic.js`, `assets/js/ops-views.js`)**:
  - Memperbaiki `loadCachedWorkspaceSnapshot` (`admin.js`) agar tidak pernah menganggap slice kosong sebagai sudah termuat.
  - Mengekspor `normalizeUuidOrNull` (`attendance-logic.js`) dan memvalidasi `employee_id` di `reconcileAnnualLeaveRecords` serta `parseHrmsLeavePullRows`.
  - Menambahkan `ensureLiveEmployeesLoaded(ctx)` dan sanitasi `normalizeUuidOrNull` di `getAllKnownEmployees`, `persistLeaveBalanceRows`, `syncPcLeaveAdjustmentsBatch`, `#ops-leave-import`, dan `attendance_raw_events` (`ops-views.js`).
  - Menambahkan progress bar animasi teal (`#ops-leave-hrms-progress` & `#ops-leave-modal-progress` memakai `.hrms-progress-wrap`, `.hrms-progress-fill`) yang menampilkan persentase & tahapan sinkronisasi (`10% -> 52% -> 60% -> 72% -> 82% -> 98% -> 100%`).

---

## Phase 28: Optimasi Ekstrem Attendance & Seluruh Aplikasi, Kode `OFF` vs `L`, Clean UI, & Auto-Update PWA

### Segment 0: Audit Menyeluruh (Database, Frontend, UI Clean, & PWA Auto-Update)
- [x] **Sub-Segment 0.1 (Benchmark Live Database & Audit Schema `OFF` vs `L`)**:
  - Benchmark live RPC pada PostgreSQL Supabase (`osjikdsebniwnzancsjl`):
    - `get_staff_attendance_computed_rpc('2026-12-01', '2026-12-31', 'ALL')`: **7.510,1 ms** (~3,00 MB) — bottleneck utama pada fungsi helper `PL/pgSQL` (bukan `LANGUAGE sql IMMUTABLE` untuk inlining), pemanggilan berulang cutoff jam makan per baris (~32.000+ call), 3x `LEFT JOIN LATERAL (... LIMIT 1)` + regex di atas 5.332 baris `date_series x staff_emps`, join `OR` (`se.id = r.employee_id OR att_norm_nik(r.employee_no) = se.nik_key`) yang menghambat index scan, serta CTE bersarang `adj`/`blk` pada kalkulasi lembur & ekstra.
    - `get_staff_meal_report_rpc('2026-12-07', 'ALL')`: **4.909,6 ms** (~394 KB) — saat ini memanggil `get_staff_attendance_computed_rpc` penuh lalu membongkar JSONB sebanyak 3 kali berturut-turut untuk window 7 hari.
    - `list_ops_domain_bundle('attendance', 75)`: **244,6 ms SQL / 1,42 s transfer** (~2,37 MB) — kolom `raw_payload` pada 1.665 baris `attendance_raw_events` menyumbang ~1,29 MB (`sourceRows` / `_source` berat).
  - Audit data live `attendance_raw_events` Minggu `2026-12-06`: ditemukan **36 baris** hasil upload `laporan_absensi_sync` menyimpan `raw_code='L'`, `source_status='L'`, dengan `raw_payload->>'shift'='Day Off'`, `raw_payload->>'rawCode'='—'`, dan `raw_payload->>'timeOff'=''`. Tanpa mengubah struktur tabel DB (`tidak ada perubahan tabel`), hari Minggu, Hari Besar, dan shift otomatis `Day Off` harus terpetakan menjadi **`OFF`** (`Off / Hari Libur`), sedangkan **`L`** murni untuk **Diliburkan** (`L` konfirmasi HR / `rawCode='L'` / `SDL*`).
- [x] **Sub-Segment 0.2 (Audit Frontend Performance & Clean UI)**:
  - Waterfall startup tab Staff (`ops-views.js`): `renderStaffManagementView` dan `renderStaffReportsView` sebelumnya melakukan `await loadOpsState(ctx, false, { domain: 'attendance' })` (mengunduh 2,37 MB `rawEvents`, `batches`, dan `cutiBalances`) secara serial *sebelum* memanggil `get_staff_attendance_computed_rpc` / `get_staff_meal_report_rpc`. Padahal pada mode RPC live, Management & Reports cukup memuat domain `settings` (~10 KB) + `staff_meal_overrides` rentang tanggal secara paralel, dan hanya memuat `rawEvents` jika RPC gagal/fallback.
  - Bottleneck DOM (`common.js`, `ops-views.js`): `initExcelTableFilters` sebelumnya memindai tabel matriks `.stf-matrix-table` & `.stf-meal-table` (6.000+ sel dan 45+ header kolom) serta mengulang pemindaian saat tabel sudah terinisialisasi; belum mem-bypass tabel ber-`data-no-filter="true"` secara eksplisit di matriks Staff.
  - Clean UI: menghapus teks catatan/subtitle panduan yang berlebihan (mis. ringkasan kode berulang di kartu saat legend sudah tersedia), menjaga label kolom/tabel, tombol aksi, konfirmasi bahaya, dan pesan error tetap utuh.
- [x] **Sub-Segment 0.3 (Audit PWA, Service Worker & Sidik Jari Perubahan)**:
  - Menemukan celah subpath GitHub Pages (`/ws/...`) pada `sw.js`: pengecekan `url.pathname === '/version.json'`, `url.pathname.startsWith('/api/')`, `url.pathname === '/healthz'`, dan `url.pathname === '/manifest.webmanifest'` gagal mencocokkan `/ws/version.json` dll.
  - Menemukan celah auto-update PWA pada static host: `scripts/stamp-version.mjs` hanya memperbarui `index.html` dan `version.json`, sehingga byte `sw.js` tidak berubah antar deploy (browser tidak mendeteksi SW baru pada GitHub Pages). Selain itu `/disc/index.html` belum memiliki pengecekan versi otomatis dan `stamp-version.yml` baru men-commit `version.json` & `index.html`.
- [x] **Plan Eksekusi Phase 28**:
  1. **Segment 1 (Backend PostgreSQL `v23` — Zero Schema Alteration)**: Membuat & mendeploy `database/migrations/20261219_hrga_v23_perf_and_off_code.sql` (index B-tree/parsial baru tanpa mengubah kolom tabel, inlining helper `LANGUAGE sql IMMUTABLE`, pre-resolve jadwal per karyawan sebelum `CROSS JOIN date_series`, split join berindex, rewrite langsung `get_staff_meal_report_rpc` tanpa memanggil compute bulanan, penambahan domain `'settings'` + pemangkasan `raw_payload` di `list_ops_domain_bundle`, serta pembedaan akurat `OFF` vs `L`).
  2. **Segment 2 (Frontend Logic — `OFF` vs `L`, Settings & Performa Kalkulasi)**: Memperbarui `ops-settings-logic.js` (`OFF` + `L: 'Diliburkan'`), `attendance-logic.js` (pemisahan `REHOLZ_OFF_CODES` vs `REHOLZ_L_CODES`, parser `Day Off` -> `'OFF'`, laporan & meal allowance `OFF` vs `L`), dan `common.js` (`initExcelTableFilters` bypass `.stf-matrix-table` & `.stf-meal-table`).
  3. **Segment 3 (Frontend Views & Clean UI — `ops-views.js`, `admin.js`)**: Menghilangkan waterfall `loadOpsState('attendance')` di Staff Management & Staff Reports dengan parallel load `domain: 'settings'` + RPC, optimasi rendering DOM/select, warna/legend/export `OFF` vs `L`, serta pembersihan note UI yang tidak perlu.
  4. **Segment 4 (PWA & Browser Auto-Update Hardening)**: Memperbaiki `sw.js` (subpath-safe checks + penanda `pk-asset-version` tanpa mengganggu `BUILD`), `scripts/stamp-version.mjs` (stamp idempoten ke `index.html`, `version.json`, dan `sw.js`), `.github/workflows/stamp-version.yml`, serta verifikasi update checker di portal kandidat (`/apply/`, `/form/`, `/disc/`).
  5. **Segment 5 (Unit/Perf Tests, Verifikasi Live DB, Build & Jawaban Audit GAS)**: Memperbarui `tests/ops-logic.test.mjs` & `tests/perf-arch.test.mjs`, menjalankan `stamp-version.mjs`, `node --check`, `node --test`, `compile_applet` + `lint_applet`, restart server & cek endpoint + benchmark RPC live, serta menyusun jawaban tuntas audit arsitektur Apps Script.

### Segment 1: Backend PostgreSQL `v23` (`OFF` vs `L`, Zero Schema Alteration, & Optimasi Ekstrem RPC)
- [x] **Sub-Segment 1.1 (Migrasi & Deploy `20261219_hrga_v23_perf_and_off_code.sql` ke Live Supabase)**:
  - Menambahkan 4 index baru (parsial `attendance_raw_events`, `employees`, `staff_attendance_reviews`, `staff_meal_overrides`, `staff_conditional_holidays`) tanpa mengubah kolom/struktur tabel apa pun.
  - Mengubah 7 helper (`att_norm_nik`, `att_norm_name`, `att_norm_time`, `att_time_to_seconds`, `att_normalize_staff_code`, `att_is_auto_day_off`, `att_is_reholz_ket_ontime`) menjadi `LANGUAGE sql IMMUTABLE`.
  - Menulis ulang `get_staff_attendance_computed_rpc` dan `get_staff_meal_report_rpc` dengan `SET LOCAL work_mem = '32MB'`, pre-resolve jadwal karyawan sebelum `CROSS JOIN date_ctx`, split join berindex, penghapusan inner `jsonb_agg(... ORDER BY)` via pre-sorted `day_with_meals_sorted`/`computed_days_sorted` + `json_agg(...)::jsonb`, serta agregasi event `raw_ev_sanitized` sekali pass.
  - Menambahkan domain `'settings'` di `list_ops_domain_bundle` (hanya ~39 KB) dan memangkas field `raw_payload` berat (`_source`/`sourceRows`) pada domain `'attendance'`.
  - Memisahkan kode `OFF` (*Off / Hari Libur* untuk Minggu, Hari Besar, `Day Off` otomatis) dari `L` (*Diliburkan* khusus konfirmasi HR / `SDL*`).
- [x] **Sub-Segment 1.2 (Benchmark & Verifikasi Live Database `osjikdsebniwnzancsjl`)**:
  - `get_staff_attendance_computed_rpc('2026-12-01', '2026-12-31', 'ALL')`: **7.510,1 ms → 1.163,6 ms** (call ke-2 / **1.353,6 ms** cold — **6,5x lebih cepat**, 163 karyawan).
  - `get_staff_meal_report_rpc('2026-12-07', 'ALL')`: **4.909,6 ms → 582,8 ms** (**8,4x lebih cepat**, 141 karyawan).
  - `list_ops_domain_bundle('settings', 75)`: **5,1 ms** (**39,5 KB** — memotong kebutuhan payload awal Staff Management/Reports hingga **~98%** dibanding bundle `attendance`).
  - `list_ops_domain_bundle('attendance', 75)`: **153,2 ms** (**1,27 MB**, turun dari 2,37 MB).
  - Akurasi kode live Desember 2026: `sun_off_cnt = 640`, `sun_l_cnt = 0`, `total_l_sum = 0`, `meal_sun_off = 129`.

### Segment 2: Frontend Logic (`ops-settings-logic.js`, `attendance-logic.js`, `common.js`)
- [x] **Sub-Segment 2.1 (`ops-settings-logic.js` Codebook `OFF` vs `L`)**:
  - Memperbarui `DEFAULT_STAFF_CODEBOOK`: `L: 'Diliburkan'` dan menambahkan `OFF: 'Off / Hari Libur'`, sambil menjaga keutuhan `STAFF_ATTENDANCE_CODE_ORDER` & `DEFAULT_STAFF_REPORT_TOTAL_COLUMNS`.
- [x] **Sub-Segment 2.2 (`attendance-logic.js` Parser, Matrix & Uang Makan)**:
  - Memisahkan `REHOLZ_OFF_CODES` (`O`, `OFF`, `LIBUR`, `DAYOFF`) dari `REHOLZ_L_CODES` (`L`, `SDL1`–`SDLL`).
  - Menambahkan `isAutoDayOffEvent(ev)` untuk mendeteksi event `Day Off` lama agar terpetakan menjadi `'OFF'`, memperbarui `parseLaporanAbsensiSyncWithAudit` (`isDayOffShift` → `'OFF'`), `getStaffAdjustmentPriorityRank`, `processStaffAttendancePeriod`, `processStaffMealAllowanceReport`, dan `resolveStaffDayMealEligibility` (`L` dan `OFF` ekivalen untuk hari off, namun total `L` hanya menghitung *Diliburkan*).
- [x] **Sub-Segment 2.3 (`common.js` Matrix Filter Bypass & Rescan Skip)**:
  - Menambahkan `.stf-matrix-table` dan `.stf-meal-table` ke `EXCLUDED_FILTER_TABLE_SELECTOR` dan meloncati tabel ber-`dataset.filtersInitialized === '1'` pada `scanTables()`.

### Segment 3: Frontend Views & Clean UI (`ops-views.js`, `admin.js`)
- [x] **Sub-Segment 3.1 (Eliminasi Waterfall Tab Staff — `ops-views.js`, `admin.js`)**:
  - Memperbarui `resolveOpsDomainForView` (`admin.js`) sehingga tab `attendanceStaffManagement` dan `attendanceStaffReports` memuat domain **`settings`** (~5,1 ms / 39,5 KB) alih-alih domain `attendance` (1,27 MB).
  - Menjalankan `loadOpsState(ctx, false, { domain: 'settings' })` secara **paralel** bersama `get_staff_attendance_computed_rpc` / `get_staff_meal_report_rpc` pada `renderStaffManagementView` dan `renderStaffReportsView`; domain `attendance` hanya dimuat lazy jika RPC tidak tersedia / fallback.
  - Menambahkan guard agar `getRawEventByKey` tidak memindai `rawEvents` saat fast-path RPC aktif, serta menghitung `mealMode`/`mealReason` langsung dari payload RPC (`mealOverridden`, `getsMealAllowance`).
- [x] **Sub-Segment 3.2 (Kode `OFF` vs `L`, Table Bypass & Clean UI — `ops-views.js`)**:
  - Memetakan `code === 'OFF'` dan `'L'` pada `getStaffCodeClass` (`stf-code-off`), `skipMissingHighlight`, legend laporan Staff (`OFF`), serta opsi pengaturan (`Diliburkan (L) Otomatis`).
  - Menambahkan `data-no-filter="true"` secara eksplisit pada `.stf-matrix-table` dan `.stf-meal-table` untuk mencegah injeksi DOM filter pada 6.000+ sel matriks.
  - Membersihkan teks catatan berulang pada `#ops-srep-meta-abs` sambil menjaga utuh tombol aksi, label kolom, dialog konfirmasi, dan pesan error.

### Segment 4: PWA & Browser Auto-Update Hardening (`sw.js`, `scripts/stamp-version.mjs`, `.github/workflows/stamp-version.yml`, `server.js`, `cache.js`, Portal HTML/JS)
- [x] **Sub-Segment 4.1 (`sw.js`, `scripts/stamp-version.mjs`, `.github/workflows/stamp-version.yml`, `server.js`)**:
  - Memperbaiki pengecekan subpath GitHub Pages (`/ws/...`) pada `sw.js` (`includes('/api/')`, `endsWith('/version.json')`, `endsWith('/healthz')`, `endsWith('/manifest.webmanifest')`, `includes('/vendor/')`) sambil menjaga kontrak `\\.github\\.io$`, `no-store`, `no-cache`, dan bebas `isImmutableVersioned`.
  - Memperbarui `scripts/stamp-version.mjs` agar menulis komentar `/* pk-asset-version: <hash> */` secara **idempoten** ke `sw.js` bersama `index.html` & `version.json`, sehingga setiap perubahan aplikasi sekecil apa pun mengubah byte `sw.js` dan langsung memicu update Service Worker browser; menyinkronkan `.github/workflows/stamp-version.yml` untuk men-commit `version.json`, `index.html`, dan `sw.js`, serta menormalkan stempel `pk-asset-version` dinamis di `server.js`.
- [x] **Sub-Segment 4.2 (`index.html`, `cache.js`, Portal Kandidat `/apply/`, `/form/`, `/disc/`, `/reholz/*`)**:
  - Mengubah `reloadKey` `controllerchange` di `index.html` (dan `/form/`, `/reholz/form/`) agar berbasis versi asset yang aktif/terpasang sehingga multi-deploy dalam satu sesi tab tetap memicu reload bersih.
  - Mengekspor `checkCandidatePortalUpdate` di `assets/js/cache.js` dan memasangkannya di `/apply/index.html`, `/form/index.html`, `/reholz/form/index.html`, `assets/js/apply-stage1.js`, dan `assets/js/disc.js` untuk mendukung pengecekan versi baik via `/api/version` (Node) maupun `version.json` (GitHub Pages statis).

### Segment 5: Unit & Architecture Tests, Version Stamping, & End-to-End Verification
- [x] **Sub-Segment 5.1 (`tests/ops-logic.test.mjs`, `tests/perf-arch.test.mjs`)**:
  - Memperbarui ekspektasi hari Minggu / `Day Off` (`L` → `OFF`) di `tests/ops-logic.test.mjs` dan menambahkan test Phase 28 untuk validasi pemisahan **`OFF`** vs **`L`** (*Diliburkan*), akurasi `counts.L`, serta `isAutoDayOffEvent`.
  - Menambahkan verifikasi arsitektur Phase 28 di `tests/perf-arch.test.mjs`: kontrak SQL `v23` tanpa alterasi tabel, `LANGUAGE sql IMMUTABLE`, direct meal RPC, routing `resolveOpsDomainForView` ke domain `'settings'` tanpa waterfall `attendance`, atribut `data-no-filter="true"`, dan stempel idempoten `sw.js`.
- [x] **Sub-Segment 5.2 (Full Check & Stamp)**:
  - Menjalankan `node scripts/stamp-version.mjs` 2x (idempoten: `20261124-hrga-workspace-22-c7b4a8dbd1` tidak berubah pada run ke-2).
  - Menjalankan `node --check server.js sw.js scripts/stamp-version.mjs assets/js/*.js` (0 error sintaks).
  - Menjalankan `node --test tests/ops-logic.test.mjs tests/perf-arch.test.mjs` (**73 pass / 0 fail**).
  - Audit kebocoran kredensial (`sbp_`, `service_role`, `postgresql://postgres`): bersih (0 secret di repo).
  - Restart & uji HTTP `200` pada server Express lokal (`/`, `/version.json`, `/api/version`, `/healthz`, `/sw.js`, `/apply/`, `/form/`, `/disc/`) dengan header `no-store` terverifikasi aktif.

---

## Phase 29: Perbaikan Crash `.rpc().catch`, Payload Compression `p_mode`, Lazy Chunking App (~251 KB), & Hardening Auto-Update `sw.js`

### Segment 0: Audit Menyeluruh (Bug Runtime, Benchmark Live DB, Bobot Bundle JS, & Celah `sw.js`)
- [x] **Sub-Segment 0.1 (Root Cause Bug `ctx.supabase.rpc(...).catch is not a function`)**:
  - `@supabase/supabase-js` v2 mengembalikan objek `PostgrestFilterBuilder` (thenable yang **hanya memiliki `.then()`**, **tidak memiliki method `.catch()`**).
  - Ditemukan 4 titik pemanggilan `.rpc(...).catch(...)` di `assets/js/ops-views.js`:
    1. Line `1197–1200`: `await ctx.supabase.rpc('fail_attendance_batch_rpc', ...).catch(() => {})`
    2. Line `3109–3113` (`renderStaffManagementView`): `ctx.supabase.rpc('get_staff_attendance_computed_rpc', ...).catch(() => null)` — membuat seluruh tab **Staff Attendance Management** langsung crash saat dibuka!
    3. Line `4146–4147` (`renderStaffReportsView`): `ctx.supabase.rpc('get_staff_meal_report_rpc', ...).catch(() => null)` & `ctx.supabase.rpc('get_staff_attendance_computed_rpc', ...).catch(() => null)` — membuat seluruh tab **Staff Reports** langsung crash saat dibuka!
  - Ditemukan pula penyebab `tests/perf-arch.test.mjs` tidak menangkap bug ini: mock `fakeRpcClient.rpc` ditulis `async rpc(...)` sehingga mengembalikan native `Promise` (yang punya `.catch()`), berbeda dengan client Supabase asli.
- [x] **Sub-Segment 0.2 (Benchmark Live Supabase `v23` & Root Cause Lambat di Reports / Management)**:
  - Verifikasi status live database (`employees`: 172, `attendance_raw_events`: 1.665, `employee_leave_balances`: 130, 7 index `v23` aktif, kode Minggu `sun_off = 640`, `sun_l = 0`).
  - Benchmark SQL live sebelum Phase 29:
    - `get_staff_attendance_computed_rpc('2026-12-01', '2026-12-31', 'ALL')`: **`635–850 ms` SQL, `3.01 MB` (3.009.534 bytes)** karena membangun 26 key JSON per hari × 5.332 emp-days (~138.600 key-values) meski Report Absensi hanya butuh 4 key (`work_date`, `code`, `isSunday`, `isHoliday`) dan Staff Management hanya butuh 13 key.
    - `get_staff_attendance_computed_rpc('2026-12-13', '2026-12-13', 'ALL')` (1 hari): **`285,1 ms`, `186 KB`**.
    - `get_staff_meal_report_rpc('2026-12-07', 'ALL')` (7 hari): **`285–297 ms`, `395 KB`**.
  - Bottleneck internal SQL `v23`: `att_time_to_seconds` & `att_normalize_staff_code` masih mengeksekusi regex/`regexp_replace` di setiap baris; `att_is_reholz_ket_ontime` masih `LANGUAGE plpgsql`; 3× `LEFT JOIN LATERAL (... OR ... LIMIT 1)` di `staff_resolved_sched`/`staff_sched` memaksa nested loop; `planned_ct_raw` membongkar array kosong pada `employee_leave_balances`.
- [x] **Sub-Segment 0.3 (Audit Frontend Waterfall, Cache, & Bobot Bundle JS)**:
  - **Waterfall `admin.js` (`getRequiredSlicesForView`, `loadView`)**: Tab `attendanceStaffManagement` & `attendanceStaffReports` memblokir render dengan `employees` slice (`fetchEmployeesSafe()`), sehingga RPC Staff Management / Reports baru mulai ditembak *setelah* download `employees` & `ops-views.js` selesai.
  - **Cache RPC Ephemeral**: `staffCompRpcCache`, `absReportRpcCache`, `mealReportRpcCache` dideklarasikan lokal per mount sehingga pindah tab dan kembali selalu menembak server ulang.
  - **Parse Weight Synchronous (`ops-views.js`, 482 KB)**: Mengimpor statis `ops-seed-data.js` (64 KB), `driver-logic.js` (47 KB), `driver-reports.js` (60 KB), dan `stationery-logic.js` (80 KB) = **251 KB JS tak terpakai** ikut diparse saat membuka Attendance Management/Reports.
  - **DOM & Observer Overhead**: `common.js` `MutationObserver` memindai mutasi di tabel matriks; `renderStaffReportsView` memanggil `getStaffCodeClass` & `formatDmyDash` berulang-ulang di 5.000+ sel.
- [x] **Sub-Segment 0.4 (Audit Celah Auto-Update PWA `sw.js`)**:
  - `sw.js` memakai `const BUILD = '20261124-hrga-workspace-22'` yang statis untuk `APP_ASSET_CACHE` dan `SW_UPDATED` (`postMessage`). Pada hosting statis (GitHub Pages), `server.js` tidak mengubah konstanta tersebut sehingga `SW_UPDATED` mengirim versi tanpa hash dan nama `APP_ASSET_CACHE` lama tidak pernah tergantikan.
- [x] **Plan Eksekusi Phase 29**:
  1. **Segment 1 (`20261220_hrga_v24_extreme_staff_perf.sql` — Zero Schema Alteration)**: Deploy `v24` ke live Supabase (fast-path tanpa regex pada `att_time_to_seconds`/`att_norm_time`/`att_normalize_staff_code`, inlining `att_is_reholz_ket_ontime`, hash-join langsung pengganti 3× `LATERAL`, filter awal `planned_ct_raw`, serta mode payload `p_mode` `'full' | 'manage' | 'report'` memotong payload 3,01 MB → ~300 KB).
  2. **Segment 2 (`ops-views.js`, `admin.js`, `common.js`)**: Perbaikan total seluruh `.rpc(...).catch(...)` via `Promise.resolve(...)`, cache RPC tingkat modul dengan invalidasi terarah + SWR, `p_mode: 'report'` & `'manage'`, eliminasi waterfall `employees` pada tab Staff Attendance & Reports di `admin.js`, optimasi rendering sel matriks, dan fast-exit `MutationObserver`.
  3. **Segment 3 (`ops-views.js`)**: Dynamic lazy-loading untuk `ops-seed-data.js`, `driver-logic.js`, `driver-reports.js`, dan `stationery-logic.js` (~251 KB) serta audit Clean UI.
  4. **Segment 4 (`sw.js`, `scripts/stamp-version.mjs`, `server.js`, `tests/perf-arch.test.mjs`)**: Menyematkan `ASSET_VERSION` dinamis ke `sw.js` untuk `APP_ASSET_CACHE` dan `SW_UPDATED`, serta memperketat mock `.rpc()` `.then()`-only agar crash `.catch` tidak pernah terulang.
  5. **Segment 5**: Stamp versi idempoten, `node --check`, `node --test`, audit secret, `compile_applet` + `lint_applet`, restart server, verifikasi live HTTP & benchmark SQL akhir.

### Segment 1: Backend PostgreSQL `v24` (Zero Schema Alteration, Payload Pruning `p_mode`, & CTE Materialization Barriers)
- [x] **Sub-Segment 1.1 (`database/migrations/20261220_hrga_v24_extreme_staff_perf.sql`)**:
  - Menambahkan partial functional index `idx_leave_bal_has_dates` pada `employee_leave_balances` tanpa mengubah skema tabel.
  - Mengubah `att_is_reholz_ket_ontime` menjadi `LANGUAGE sql IMMUTABLE` serta menambahkan ASCII zero-regex fast-path pada `att_norm_time`, `att_time_to_seconds`, dan `att_normalize_staff_code`.
  - Menghapus overload lama `(date, date, text)` dan `(date, date, text, boolean)` lalu menggantinya dengan `get_staff_attendance_computed_rpc(p_start_date date, p_end_date date, p_entity text DEFAULT 'ALL', p_mode text DEFAULT 'full')` (`full` | `manage` | `report`) dengan hash-join langsung pengganti 3× `LEFT JOIN LATERAL`, filter awal `employee_leave_balances`, kolom `OFF` di `counts`, serta pemulihan `GRANT EXECUTE` eksplisit + `NOTIFY pgrst, 'reload schema'`.
  - **Penemuan Kritis Planner PostgreSQL (`AS MATERIALIZED`)**: Pada audit `EXPLAIN (ANALYZE, BUFFERS, TIMING)`, inlining fungsi SQL di atas 18 CTE bersarang tanpa materialisasi memicu **Planning Time 20.713,5 ms** (Execution Time hanya 1.473,7 ms, total PL/pgSQL `meal7d` = `42.031 ms` dan `full31d` = `18.442 ms` pada koneksi cold/fresh). Penambahan `AS MATERIALIZED` pada batas-batas CTE utama (`date_ctx`, `staff_emps`, `raw_ev_sanitized`, `merged_ev`, `emp_day_grid`/`grid`, `evaluated_days`/`eval`, `day_results`/`coded`, `day_final`/`day_with_meals`/`computed_days`, `per_emp`) memangkas **Planning Time → 96,7 ms** (214× lebih cepat) dan **Execution Time → 279,0 ms**.
- [x] **Sub-Segment 1.2 (Deploy & Benchmark Live Supabase `osjikdsebniwnzancsjl`)**:
  - Migrasi `20261220_hrga_v24_extreme_staff_perf.sql` berhasil dideploy bersih ke live Supabase.
  - Benchmark live PL/pgSQL `clock_timestamp()` pasca-deploy:
    - `get_staff_attendance_computed_rpc` mode `'manage'` (1 hari, 163 staff, `147,8 KB`): **415 ms** cold / **258 ms** warm.
    - `get_staff_attendance_computed_rpc` mode `'report'` (31 hari, 163 staff, **`510,2 KB`** vs `3.011,1 KB` `-83%`): **976 ms** cold / **504 ms** warm.
    - `get_staff_attendance_computed_rpc` mode `'manage'` (31 hari, 163 staff): **859 ms** cold.
    - `get_staff_attendance_computed_rpc` mode `'full'` (31 hari, `3.011,1 KB`): **18.442 ms → 1.196 ms** cold / **758 ms** warm (**24× lebih cepat**).
    - `get_staff_meal_report_rpc` (7 hari, 141 staff, `394,7 KB`): **42.031 ms → 465 ms** cold / **305 ms** warm (**90×–137× lebih cepat**).
  - Verifikasi kode `OFF` vs `L` (Desember 2026): `sun_off = 640`, `sun_l = 0`, `total_off = 640`, `total_l = 0`.
  - Verifikasi keamanan `SECURITY DEFINER`: panggilan anonim tanpa klaim ditolak (`42501: Not authorized`).

### Segment 2: Perbaikan Crash `.rpc().catch`, Cache SWR Tingkat Modul, & Eliminasi Waterfall Staff
- [x] **Sub-Segment 2.1 (Fix 4 Titik Crash `ctx.supabase.rpc(...).catch is not a function` — `ops-views.js`)**:
  - Menambahkan helper `safeRpcCall(sb, fnName, params)` berbasis `Promise.resolve(sb.rpc(...)).then(res => res, () => null)` yang aman terhadap `PostgrestFilterBuilder` Supabase v2 (thenable tanpa `.catch()`).
  - Mengganti seluruh titik `.rpc(...).catch(...)` pada `fail_attendance_batch_rpc`, `renderStaffManagementView`, dan `renderStaffReportsView` (card Absensi & Uang Makan), sehingga 0 pola `.rpc(...).catch` tersisa.
- [x] **Sub-Segment 2.2 (Cache RPC Tingkat Modul + `p_mode` Payload Pruning — `ops-views.js`)**:
  - Memindahkan cache `staffCompRpcStore` (TTL 3m / SWR 10m) dan `staffMealRpcStore` ke level modul dengan deduplikasi request in-flight (`staffCompInflight`, `staffMealInflight`) dan invalidasi terarah (`invalidateStaffRpcCaches`) saat upload, save/unsave review, edit cuti, libur kondisional, dan purge/settings.
  - Menggunakan `p_mode: 'manage'` pada Staff Attendance Management dan `p_mode: 'report'` pada Report Absensi Staff (payload turun **-83%** dari `3,01 MB` → `510 KB`) dengan fallback otomatis ke 3 argumen jika backend lama.
- [x] **Sub-Segment 2.3 (Eliminasi Waterfall `employees` & Optimasi DOM — `admin.js`, `ops-views.js`, `common.js`)**:
  - `admin.js` (`getRequiredSlicesForView`): mengembalikan `[]` untuk `attendanceStaffManagement` dan `attendanceStaffReports` agar tidak memblokir render dengan download `employees` terlebih dahulu; `loadView` meneruskan hint `view` ke `preloadOpsState` untuk langsung menembak `list_ops_domain_bundle('settings')` + RPC Staff secara paralel sejak awal navigasi.
  - `ops-views.js`: fallback metadata karyawan ke `summaryByNik` pada `inferCodeFromTimes` & editor nama; cache label tanggal `dmyCache` di Management; lookup map `STAFF_CODE_CLASS_MAP` + loop ketat di `buildAbsRowHtml`; serta indikator muat ringan saat berpindah periode/entitas.
  - `common.js`: fast-exit pada `MutationObserver` untuk `[data-no-filter="true"]`, `.stf-matrix-table`, dan `.stf-meal-table` sebelum mengiterasi mutasi `childList`.

### Segment 3: Code-Splitting Ekstrem ~251 KB Modul Berat & Audit Clean UI
- [x] **Sub-Segment 3.1 (Dynamic Lazy-Loading 4 Modul Berat dari `ops-views.js`)**:
  - Menghapus seluruh 4 static top-level import (`ops-seed-data.js` 64 KB, `driver-logic.js` 47 KB, `driver-reports.js` 60 KB, `stationery-logic.js` 80 KB = **~251 KB**) dari `assets/js/ops-views.js`.
  - Menambahkan cached dynamic loader (`loadOpsSeedModule`, `loadDriverLogicModule`, `loadDriverReportsModule`, `loadStationeryLogicModule`) dengan query stamp versi aktif, sehingga membuka Attendance Management / Staff Reports tidak lagi mem-parse modul Driver/ATK/Seed.
  - Menambahkan fallback ringan nol-dependensi (`isEligibleDriverCheck`, `buildFallbackStationeryDepts`) pada alur Settings/Attendance serta menghapus re-export statis `applyStationeryTransaction` yang tidak memiliki importer eksternal.
- [x] **Sub-Segment 3.2 (Audit Clean UI)**:
  - Memverifikasi `ops-views.js` dan `admin.js`: 0 note/panduan instruksional baru yang mengganggu dan 0 badge debug/telemetry tambahan — mempertahankan antarmuka bersih.

### Segment 4: Hardening Auto-Update PWA (`ASSET_VERSION`) & Strict Thenable Tests
- [x] **Sub-Segment 4.1 (`sw.js`, `scripts/stamp-version.mjs`, `server.js`)**:
  - `sw.js`: menambahkan `const ASSET_VERSION` terpisah (mempertahankan `const BUILD = '20261124-hrga-workspace-22'` untuk kompatibilitas tes) dan menautkannya ke `APP_ASSET_CACHE = \`hrga-workspace-app-assets-\${ASSET_VERSION}\`` serta pesan `SW_UPDATED` (`postMessage`), sehingga setiap perubahan file sekecil apa pun otomatis mengganti cache Service Worker & memicu reload klien pada GitHub Pages maupun Express.
  - `scripts/stamp-version.mjs`: menjaga idempotensi `computeStaticAssetVersion()` dengan menormalisasi `const ASSET_VERSION` sebelum hashing, serta menyematkan `ASSET_VERSION` (`20261124-hrga-workspace-22-e75fe17140`) ke `sw.js` saat build/CI.
  - `server.js`: menormalkan `const ASSET_VERSION = '${appliedVersion}';` di `loadEntry()` agar live Express juga selalu melayani `/sw.js` dengan sidik jari konten terbaru.
- [x] **Sub-Segment 4.2 (`tests/perf-arch.test.mjs`)**:
  - Memperketat `fakeRpcClient.rpc()` pada Phase 28 menjadi strict thenable (`.then()`-only tanpa `.catch()`, menyamai `PostgrestFilterBuilder` Supabase v2) dan menambahkan suite uji menyeluruh Phase 29 (pemindai `.rpc().catch`/`.from().catch` balanced-parens, `p_mode` `'manage'`/`'report'`, lazy dynamic imports, `OFF`, `MutationObserver` fast-exit, dan `ASSET_VERSION`).

### Segment 5: Verifikasi Akhir Build, Tes, Server & Live Health Check
- [x] **Sub-Segment 5.1 (Verifikasi Komprehensif Pasca-Perubahan)**:
  - `node scripts/stamp-version.mjs` 2× berturut-turut menghasilkan hash identik (`20261124-hrga-workspace-22-e75fe17140`).
  - `node --check server.js sw.js scripts/stamp-version.mjs assets/js/*.js`: **0 syntax error**.
  - `node --test tests/ops-logic.test.mjs tests/perf-arch.test.mjs`: **74 / 74 PASS** (`0` fail).
  - Audit kebocoran secret (`SUPABASE_ACCESS_TOKEN`, service role key, DB password): **0 kebocoran** di seluruh file repositori.
  - Kompilasi (`compile_applet`), lint (`lint_applet`), restart dev server, dan pengecekan live endpoint HTTP (`/`, `/version.json`, `/api/version`, `/healthz`, `/sw.js`): diverifikasi bersih pada akhir turn.

---

## Phase 30: Audit Ulang Menyeluruh, Optimasi Ekstrem Backend + Frontend, Code-Splitting & Verifikasi Auto-Update PWA

### Segment 0: Audit Independen Menyeluruh (Live DB Benchmark, Frontend Bundle/Waterfall, & PWA Auto-Update)
- [x] **Sub-Segment 0.1 (Live Database Baseline Benchmark `osjikdsebniwnzancsjl`)**:
  - Populasi tabel live: `candidate_stage1_applications`: **569**, `applicants`: **91** (`3.056 KB` / ~33,6 KB/baris TOAST JSON), `disc_submissions`: **79**, `invited_candidates`: **25**, `candidate_interviews`: **45**, `employees`: **172**, `attendance_raw_events`: **1.665** (`is_exception=true`: **125**, `attendance_upload_batches`: **4**), `staff_attendance_reviews`: **5**, `stationery_items`: **117**, `stationery_movements`: **531**, `driver_daily_schedules`: **0**, `driver_reconciliations`: **0**.
  - Benchmark live RPC & payload sebelum optimasi Phase 30:
    - `get_workspace_watermarks()`: **483 B**, **43 ms** SQL.
    - `get_workspace_dashboard_bundle('2026-12')`: **535 B**, **67 ms** SQL.
    - `list_applicants_lean(false, false, 2000, 0)`: **80.825 B** (`includeAnswers=true`: **129.252 B**; `includeFullForm=true`: **495.167 B**), **86 ms** SQL.
    - `list_ops_domain_bundle('settings', NULL)`: **39.464 B**, **3 ms** SQL.
    - `list_ops_domain_bundle('attendance', NULL)`: **1.271.190 B (1,27 MB)**, **204 ms** SQL (`rawEvents` menyumbang `1,13 MB`, padahal `uploadBatches` hanya `24,1 KB`).
    - `list_ops_domain_bundle('driver', NULL)`: **1.171.774 B (1,17 MB)**, **166 ms** SQL — mengunduh seluruh 1.665 `attendance_raw_events` staff & `calendarDays` walaupun `driver_daily_schedules = 0` & `driver_reconciliations = 0`.
    - `list_ops_domain_bundle('stationery', NULL)`: **293.952 B (294 KB)**, **28 ms** SQL (`get_stationery_periodik_bundle('2026-12', '2w')`: hanya **39.092 B**, **7 ms**).
    - `get_staff_attendance_computed_rpc('2026-11-26', '2026-12-25', 'ALL', 'manage')`: **1.693.202 B (1,69 MB)**, **658 ms** SQL.
    - `get_staff_attendance_computed_rpc('2026-11-26', '2026-12-25', 'ALL', 'report')`: **493.620 B (494 KB)**, **489 ms** SQL.
    - `get_staff_meal_report_rpc('2026-12-07', 'ALL')`: **394.693 B (395 KB)**, **314 ms** SQL.
- [x] **Sub-Segment 0.2 (Akar Masalah Backend SQL & Payload)**:
  1. **`ingest_attendance_batch_rpc` (v20)**: Masih memakai loop baris-demi-baris (`FOR v_grp IN SELECT ... LOOP`) yang menembak ~5 query per grup karyawan-tanggal (`EXISTS` + `att_fold_and_merge_punches` + `UPDATE`/`INSERT` + `DELETE` + `SELECT id`). Wajib ditulis ulang menjadi **bulk set-based CTE upsert** tanpa mengubah skema tabel maupun aturan HR lock / alias / folding.
  2. **Payload Bloat `get_staff_attendance_computed_rpc` & `get_staff_meal_report_rpc`**: Mode `'manage'` (`1,69 MB`) mengulang `dayShort` (sudah tersedia di `window.dayMeta`), string kosong (`uploaded_check_in`, `uploaded_check_out`, `review_reason`, `mealReason` rutin), `ruleFlags: []`, dan flag `false` di 5.053 sel (`163 x 31`). Mode `'report'` (`494 KB`) mengulang `isSunday: false`, `isHoliday: false`. Menggunakan `jsonb_strip_nulls` / penghapusan default + hidrasi ringan di `callStaffComputedRpc` akan memangkas ukuran payload ~65%–75% sambil menjaga objek runtime & rumus 100% identik; **peringatan kritis**: client `ops-views.js` memeriksa `'uploaded_check_in' in d` untuk `needsRawFallback`, sehingga hidrasi di `callStaffComputedRpc` wajib mengisi ulang field default sebelum dipakai view!
  3. **Over-fetching `list_ops_domain_bundle`**: Halaman *Upload Absensi* tidak butuh seluruh 1.665 `rawEvents` melainkan hanya `uploadBatches`, `exceptionEvents` (`WHERE is_exception = true`), `rawEventCount`, dan `readyEventCount` (`domain: 'attendance_upload'`, ~1,27 MB → ~60 KB). Halaman *Jadwal Driver* hanya butuh `settingsRows` + `driverSchedules` (`domain: 'driver_schedule'`, ~1,17 MB → ~40 KB), dan domain `'driver'` cukup memfilter event `attendance_raw_events` khusus karyawan driver / `employee_id IS NULL`.
  4. **Indeks Kurang pada Tabel Rekrutmen & Eksepsi**: `attendance_raw_events (is_exception) WHERE is_exception = true`, `candidate_stage1_applications (created_at DESC, id)`, `candidate_interviews (applicant_id)`, dan `invited_candidates (linked_applicant_id, linked_stage1_id)` dapat ditambahkan tanpa mengubah kolom tabel.
- [x] **Sub-Segment 0.3 (Akar Masalah Frontend Bundle, Render Churn, & Waterfalls)**:
  1. **Monolitik JS/CSS**: `admin.js` (535 KB) & `ops-views.js` (502 KB) beserta `workspace.css` (140 KB) & `app.css` (52 KB) memaksa browser mem-parse ratusan KB kode fitur lain (Rekrutmen/PKWT/Driver/ATK) bahkan saat layar Login atau saat membuka 1 tab Ops saja. Pecah `ops-views.js` dan `admin.js` menjadi lazy domain modules (`assets/js/views/*`), tambahkan smart route prewarm berbasis hash URL, serta sediakan build/minifikasi produksi berbasis `esbuild` yang aman untuk Express & GitHub Pages statis.
  2. **Triple Waterfall Upload Absensi (`ops-views.js`)**: Pasca upload sukses, `handleBatchSave` menghapus seluruh `opsStateCache`, lalu memanggil `loadOpsState('attendance')` (1,27 MB), lalu me-render ulang upload view. Harus diganti dengan invalidasi terarah + refresh ringan `'attendance_upload'`.
  3. **Churn DOM & Invalidation Berlebihan di Staff, Driver, ATK, Rekrutmen (`ops-views.js`, `admin.js`, `common.js`)**:
     - `updateRowSummaryState` pada Staff Management saat ini memanggil `invalidateStaffRpcCaches()` yang membuang seluruh cache `'manage'` meski `sum.counts` sudah diperbarui lokal — cukup invalidasi `'report'` & `'meal'`, memoisasi `pickEmployeePriorityDay`, dan memperbarui baris `<tr>` secara bedah (*surgical DOM patch*) saat simpan/buka kunci.
     - `renderStationeryStockView` / `renderStationeryReportsView` membangun ulang seluruh header & kalkulasi `buildStationeryReports`/`buildPurchasePlanSuggestions` tiap klik sub-tab (`#ops-atk-tab-body` harus di-swap terpisah + memoize hasil komputasi).
     - `renderDriverManagementView` & `renderDriverReportsView` melakukan kalkulasi ulang tiap ganti tab tanpa memoisasi `(rev, periodKey)`.
     - `admin.js` masih memiliki **13 panggilan `invalidateDataCache()`** penuh yang menghapus seluruh 7 slice IndexedDB alih-alih `refreshWorkspaceSlices([...])`, serta `common.js` `applyActiveTableFilters` memindai seluruh baris meski `filters.size === 0`.
- [x] **Sub-Segment 0.4 (Celah PWA & Browser Auto-Update)**:
  1. `scripts/stamp-version.mjs` (`scanDir`) dan `server.js` (`collectVersionedFilePaths`, `warmCoreAssets`) hanya memindai 1 tingkat folder `assets/js` & `assets/css` (tidak rekursif), sehingga chunk baru di `assets/js/views/` tidak masuk sidik jari hash konten maupun prewarm.
  2. `/disc/index.html` & `/reholz/disc/index.html` belum memiliki pengecekan versi langsung di HTML entry, sementara `/apply/index.html` memblokir render form awal dengan `await checkCandidatePortalUpdate(...)`.
- [x] **Plan Eksekusi Phase 30**:
  1. **Segment 1 — Backend SQL Optimization (`database/migrations/20261221_hrga_v25_full_ops_perf.sql`)**: Menyiapkan snapshot pembanding live DB (untuk uji paritas rumus 100%), lalu mendeploy migrasi `v25` (zero schema change): rewrite `ingest_attendance_batch_rpc` menjadi bulk set-based CTE upsert; pangkas payload default/redundan pada `get_staff_attendance_computed_rpc` & `get_staff_meal_report_rpc`; tambahkan domain `'attendance_upload'`, `'driver_schedule'`, dan filter khusus driver di `list_ops_domain_bundle`; tambah 4 indeks pelengkap + `ANALYZE`.
  2. **Segment 2 — Code-Splitting Domain Views & `esbuild` Production Assets**: Memecah `ops-views.js` (502 KB) & renderer domain berat di `admin.js` (535 KB) ke chunk lazy-loaded `assets/js/views/*` tanpa mengubah API ekspor publik maupun kontrak tes; menambahkan smart prewarm hash URL; menambahkan pipeline minifikasi `esbuild` deterministik (`npm run build`).
  3. **Segment 3 — Eliminasi Waterfall, Surgical DOM Patching & Selective Invalidation**: Memasang `hydrateStaffComputedRpcPayload()` sebelum konsumsi view; beralih ke `'attendance_upload'` & `'driver_schedule'`; menyetrip `_source`/`sourceRows` saat upload & menghapus triple waterfall; menjaga cache `'manage'` lokal pada edit tunggal + memoisasi `pickEmployeePriorityDay`, `Driver`, dan `Stationery` sub-tab (`#ops-atk-tab-body`); mengganti 13 `invalidateDataCache()` di `admin.js` menjadi `refreshWorkspaceSlices([...])`; serta mengoptimalkan `common.js` `applyActiveTableFilters` (`hasEverFiltered`).
  4. **Segment 4 — Hardening Auto-Update PWA Rekursif**: Membuat `scripts/stamp-version.mjs` dan `server.js` memindai subdirektori secara rekursif (`assets/js/**`, `assets/css/**`), memastikan `sw.js` mencakup sub-chunk `views/`, serta memperbaiki `apply`/`disc`/`reholz` portal update checks agar non-blocking dan konsisten.
  5. **Segment 5 — Verifikasi Menyeluruh, Benchmark Pasca-Optimasi & Paritas Rumus**: Uji paritas 1:1 data Staff Attendance & Uang Makan sebelum vs sesudah migrasi, benchmark live RPC before/after, `node scripts/stamp-version.mjs` 2× (idempoten), `node --check` seluruh modul JS rekursif, `node --test`, audit 0 kebocoran secret, `compile_applet` + `lint_applet`, dan verifikasi live HTTP server.

### Segment 1: Backend PostgreSQL `v25` (Bulk Set-Based Ingest, Payload Pruning, & Slim Domain Bundles)
- [x] **Sub-Segment 1.1 (`database/migrations/20261221_hrga_v25_full_ops_perf.sql` — Zero Schema Alteration)**:
  - Menambahkan 2 indeks baru tanpa alterasi skema tabel (`idx_att_raw_is_exception` parsial `WHERE COALESCE(is_exception, false) = true` dan `idx_att_raw_source_date_nik`).
  - Menulis ulang `ingest_attendance_batch_rpc` dari loop row-by-row (`FOR v_grp IN SELECT ... LOOP`) menjadi **bulk set-based CTE upsert** (`_v25_grouped`, `_v25_upsert_plan`, 1× bulk `INSERT ... ON CONFLICT DO UPDATE`, 1× bulk `DELETE staff_attendance_reviews WHERE is_confirmed = false`) sambil menjaga penuh aturan HR confirmed lock, alias identitas, `att_fold_and_merge_punches`, serta `sourceRows`.
  - Memangkas field redundan/default pada wire payload `get_staff_attendance_computed_rpc` (`p_mode: 'manage'` & `'report'`) menggunakan `json_strip_nulls` dan `window.holidayDates`, melewati kalkulasi teks `mealReason` rutin pada `'manage'`, serta memangkas key default di `get_staff_meal_report_rpc` (untuk di-hidrasi oleh klien dengan hasil objek 100% identik).
  - Menambahkan domain ringan `'attendance_upload'` (batches + statistik + hanya baris `is_exception = true`) dan `'driver_schedule'` pada `list_ops_domain_bundle`, serta memfilter `attendance_raw_events` khusus karyawan driver / `employee_id IS NULL` pada domain `'driver'`.
- [x] **Sub-Segment 1.2 (Deploy, Benchmark Live & Uji Paritas 1:1 Pasca-Migrasi `osjikdsebniwnzancsjl`)**:
  - Migrasi `20261221_hrga_v25_full_ops_perf.sql` dideploy bersih ke live Supabase.
  - Benchmark SQL & payload live sebelum vs sesudah `v25`:
    - `list_ops_domain_bundle('attendance_upload')` vs `'attendance'`: **1.271.190 B (204 ms) → 146.292 B (23,4 ms)** (**-89% payload, 8,7× lebih cepat**).
    - `list_ops_domain_bundle('driver_schedule')` vs `'driver'`: **1.171.774 B (166 ms) → 39.487 B (3,7 ms)** (**-97% payload, 45× lebih cepat**).
    - `list_ops_domain_bundle('driver')` (hanya driver): **1.171.774 B (166 ms) → 161.866 B (25,0 ms)** (**-86% payload, 6,6× lebih cepat**).
    - `get_staff_attendance_computed_rpc('manage')`: **1.693.202 B (658 ms) → 525.621 B (548,1 ms)** (**-69% payload**).
    - `get_staff_attendance_computed_rpc('report')`: **493.620 B (489 ms) → 303.582 B (456,9 ms)** (**-39% payload**).
    - `get_staff_meal_report_rpc('2026-12-07')`: **394.693 B (314 ms) → 212.045 B (312,2 ms)** (**-46% payload**).
    - Uji `ingest_attendance_batch_rpc` set-based bulk upsert dengan 500 baris unik dalam transaksi rollback: **1.764 ms** (`ok: true, accepted: 500`).
  - Uji paritas matematis & field-by-field (`2026-11-26` s/d `2026-12-25`, 163 staff & meal 7 hari 141 staff) pasca hidrasi: `fullEqual = true`, `manageMismatches = 0`, `reportMismatches = 0`, `mealMismatches = 0`.

### Segment 2: Code-Splitting Domain Modules (`assets/js/views/*`)
- [x] **Sub-Segment 2.0 (Audit Ketergantungan Lintas Domain & Kontrak Ekspor Publik)**:
  - Memverifikasi 34 ekspor publik `assets/js/ops-views.js` serta titik panggil sinkron (`chunkPunchesByEmpDate`, `invalidateOpsStateCache`, `saveDemoOpsState`, `preloadOpsState`, `evaluateStaffArrivalStatus`) vs async view renderers, serta pemetaan dependensi `common.js`, `server.js`, `scripts/stamp-version.mjs`, `sw.js`, dan portal kandidat (`apply`, `form`, `disc`).
  - Memverifikasi batas fungsi domain di `assets/js/ops-views.js` (`ops-core.js`, `ops-att-views.js`, `ops-staff-views.js`, `ops-driver-views.js`, `ops-stationery-views.js`, `ops-settings-views.js`) dan `assets/js/admin.js` (`admin-contract-settings.js`, `admin-system-import.js`, `admin-recruitment-settings.js`).
- [x] **Sub-Segment 2.1 (Pemecahan `assets/js/ops-views.js` → `assets/js/views/ops-*.js`)**:
  - Memindahkan seluruh renderer domain Ops ke 6 modul terpisah (`ops-core.js`, `ops-att-views.js`, `ops-staff-views.js`, `ops-driver-views.js`, `ops-stationery-views.js`, `ops-settings-views.js`) dengan path relatif yang akurat serta menyusutkan `assets/js/ops-views.js` menjadi fasad lazy-loading tipis (< 5 KB) yang mempertahankan seluruh 34 ekspor publik dan `safeRpcCall` / `Promise.resolve` di semua rantai query Supabase.
- [x] **Sub-Segment 2.2 (Pemecahan `assets/js/admin.js` → `assets/js/views/admin-*.js`)**:
  - Mengekstrak `admin-contract-settings.js`, `admin-system-import.js`, `admin-recruit-vacancies.js`, dan `admin-recruitment-settings.js` ke `assets/js/views/` dengan lazy import + smart route prewarm.

### Segment 3: Kinerja Runtime Frontend, Selective Invalidation & Staff Report Format (`OFF` + `UM + Ex`)
- [x] **Sub-Segment 3.1 (Konsumsi Payload `v25`, Slim Domains, & Eliminasi Waterfall)**:
  - Menerapkan `hydrateStaffComputedRpcPayload()` & `hydrateStaffMealRpcPayload()` di `ops-core.js`, memakai domain ringan `'attendance_upload'` & `'driver_schedule'`, menyetrip `_source`/`sourceRows` + menghapus triple waterfall pasca-upload di `ops-att-views.js`, menjaga cache `'manage'` pada edit tunggal + surgical DOM update di `ops-staff-views.js`, memoisasi tab Driver & ATK (`#ops-atk-tab-body`), serta mengoptimalkan `applyActiveTableFilters` (`hasEverFiltered`) di `assets/js/common.js`.
  - Mengganti panggilan `invalidateDataCache()` di `admin.js` menjadi `refreshWorkspaceSlices([...])` selektif (hanya menyisakan `invalidateDataCache()` pada reset hard cache & logout).
- [x] **Sub-Segment 3.2 (Pemulihan Stabilo Kuning `OFF`/Minggu/Hari Besar & Format Ringkas `UM` / `UM + Ex 1` / `UM + Ex 2`)**:
  - Memulihkan stabilo kuning (`.stf-col-sun` / `.stf-print-sun`) di **Staff Report** (Absensi & Uang Makan, layar maupun cetak) untuk hari Minggu, Hari Besar, dan kolom/sel `OFF`.
  - Menerapkan format ringkas **`UM`**, **`UM + Ex 1`**, **`UM + Ex 2`** (`formatStaffMealCellBadge`) dan menekan tunjangan uang makan + ekstra meal pada hari Minggu/Hari Besar (`OFF` / piket) tanpa teks panduan berlebih (UI Clean).

### Segment 4: PWA Rekursif & Build Assets (`stamp-version.mjs`, `server.js`, `sw.js`, `package.json`)
- [x] **Sub-Segment 4.1**: Memperbarui `scripts/stamp-version.mjs` dan `server.js` agar memindai `assets/js/**` & `assets/css/**` secara rekursif (termasuk `assets/js/views/*.js`), menjaga pengecekan versi portal kandidat (`apply/index.html`, `assets/js/apply-stage1.js`, `form/index.html`, `reholz/form/index.html`, `disc.js`) tetap non-blocking (`void ...`), dan memperbarui `package.json` (`"build"` & `"lint"`) agar memvalidasi `assets/js/views/*.js`.

### Segment 5: Tests & Verifikasi Akhir
- [x] **Sub-Segment 5.1 (Pembaruan Suite Test)**:
  - Memperbarui source-reading assertions di `tests/perf-arch.test.mjs`, `tests/ops-logic.test.mjs`, dan `tests/logic.test.mjs` agar membaca bundel `assets/js/views/*.js` bersama fasad `ops-views.js` / `admin.js`, menyelaraskan `leavePageSize` & `refreshWorkspaceSlices`, serta menguji penuh Phase 30 (`76/76` pass di `ops-logic.test.mjs` + `perf-arch.test.mjs`; `60/66` pass di `logic.test.mjs` dengan 6 sisa merupakan fixture lokal `.xlsx`/`.sql` ter-gitignore).
- [x] **Sub-Segment 5.2 (Stamping, Audit Secret, Build, Lint & Live Server)**:
  - `node scripts/stamp-version.mjs` 2× idempoten, `npm run lint`, `npm run build`, audit 0 kebocoran secret, `compile_applet` + `lint_applet`, restart dev server, dan verifikasi live HTTP port 3000 (`200 OK`).

---

## Phase 31: Audit Menyeluruh, Perbaikan Upload Batch, Log Aktivitas di System Settings, Cloud Relay HRMS Post Mode & Optimasi Ringan

### Segment 0: Temuan Audit Frontend, Backend PostgreSQL & Live HRMS GAS (`osjikdsebniwnzancsjl`)
- [x] **Sub-Segment 0.1 (Akar Masalah Error Upload `UPDATE requires a WHERE clause`)**:
  - Audit 56 fungsi PostgreSQL pada schema `public` menunjukkan tepat 1 pernyataan `UPDATE` tanpa klausa `WHERE`, yaitu pada `public.ingest_attendance_batch_rpc` (migrasi `v25`, baris `UPDATE _v20_raw_punches SET is_legend = ..., reject_reason = ...;`) yang diblokir `pg_safeupdate` Supabase meskipun menargetkan temporary table.
  - **Solusi**: Memindahkan perhitungan `is_legend` dan `reject_reason` langsung ke CTE `parsed_raw` di dalam `INSERT INTO _v20_raw_punches` (menghilangkan `UPDATE` tanpa `WHERE` sekaligus mempercepat eksekusi batch).
- [x] **Sub-Segment 0.2 (Hardening RLS `portal_settings` & Audit Fungsi Bisnis)**:
  - Ditemukan policy live `portal_settings_read_all` (`SELECT` publik `USING (true)`) yang mengekspos 20 key termasuk kredensial `hrms_connector_config_v1` kepada `anon`. Diperketat menjadi 7 key publik portal kandidat saja (`application_positions`, `ktp_ocr_enabled`, `job_vacancies_config`, `apply_form_schema`, `recruitment_scoring_config`, `stage2_form_schema`, `default_master_revision`) sementara admin terotentikasi tetap memakai `portal_settings_admin_read`.
  - Diperiksa modul Rekrutmen, PKWT, Employee Directory, Absensi/Staff Report/Annual Leave, Driver/Vehicle, Stationery/ATK, dan User Management serta kontrak arsitektur `ops-views.js` (wajib `< 8 KB` & tepat 34 ekspor).
- [x] **Sub-Segment 0.3 (Pemetaan Live HRMS GAS RPC untuk Mode Post via Cloud Relay)**:
  - `getEmployees` / `updateEmployee` / `addEmployee` (Employee Directory), `uploadAbsensiData(token, { bulan, tahun, rows })` + `saveAbsensi` (Rekap Absensi bulanan), serta `getCutiKaryawan(token, {})` + `saveCutiKaryawan(token, payload)` (Annual Leave) sudah tersedia di endpoint live HRMS GAS sehingga Post Mode Cloud Relay (`supabase/functions/hrms-proxy/index.ts` & parity `server.js` + `docs/hrms-sync-apps-script.gs`) langsung berjalan tanpa memaksa deploy ulang Apps Script.
- [x] **Plan Eksekusi Phase 31**:
  1. **Segment 1 — Migrasi SQL `v26` (`20261222_hrga_v26_upload_fix_logs_hrms_post.sql`)**: Perbaiki `ingest_attendance_batch_rpc` (hilangkan `UPDATE` tanpa `WHERE`), perketat RLS `portal_settings`, tambahkan tabel `workspace_activity_logs` + indeks + RLS + RPC `log_workspace_activity_rpc` & `list_workspace_activity_logs_rpc`, lalu verifikasi transaksi uji langsung di PostgreSQL live.
  2. **Segment 2 — Activity Log Terpusat (`assets/js/activity-log.js`) + Tab "Log Aktivitas" di System Settings**: Catat aktivitas penting dan status keberhasilan (`success`/`failed`) beserta redaksi secret otomatis di Live & Demo Mode, serta tampilkan UI bersih & terfilter di System Settings.
  3. **Segment 3 — Cloud Relay HRMS Post Mode (Employee Directory, Rekap Absensi & Annual Leave)**: Tambahkan kontrol hak akses fleksibel di System Settings (`postAccessMode`: `'root_admin_only'` default vs `'selected_users'` dengan daftar user dari `list_portal_users`), validasi otorisasi & hidrasi kredensial server-side di `hrms-proxy/index.ts` & `server.js`, deploy Edge Function `hrms-proxy`, dan pasang tombol Post Mode yang bersih di Employee Directory, Staff Reports, dan Annual Leave.
  4. **Segment 4 — Perbaikan Audit & Optimasi Ringan**: Unifikasi `buildOpsCtx()` di `admin.js`, pastikan hidrasi password HRMS & paritas Live/Demo, rapikan render tanpa duplikasi/panduan berlebih, serta jaga `ops-views.js` `< 8 KB` dan tepat 34 ekspor.
  5. **Segment 5 — Pengujian, Build/Lint, Stamp Versi & Audit Keamanan**: Tambah tes unit & arsitektur (`tests/ops-logic.test.mjs`, `tests/perf-arch.test.mjs`), jalankan `stamp-version.mjs` 2×, `npm run build`, audit secret & chain `.catch()`, `compile_applet` + `lint_applet`, dan verifikasi live server.

### Segment 1: Migrasi SQL `v26` (Perbaikan Upload Batch, RLS `portal_settings` & `workspace_activity_logs`)
- [x] **Sub-Segment 1.1 (`database/migrations/20261222_hrga_v26_upload_fix_logs_hrms_post.sql`)**:
  - Memindahkan kalkulasi `is_legend` dan `reject_reason` ke CTE `parsed_raw` di dalam `INSERT INTO _v20_raw_punches` pada `ingest_attendance_batch_rpc` sehingga meniadakan `UPDATE` tanpa `WHERE` yang ditolak `pg_safeupdate`.
  - Menghapus `portal_settings_read_all` (`qual: true`) dan menggantinya dengan `portal_settings_public_portal_read` terbatas pada 7 key portal kandidat publik sehingga kredensial `hrms_connector_config_v1` tidak dapat dibaca secara anonim.
  - Membuat tabel `public.workspace_activity_logs`, 3 indeks pencarian, policy RLS `workspace_activity_logs_admin_all`, serta RPC `log_workspace_activity_rpc` (dengan pembersihan key sensitif server-side) dan `list_workspace_activity_logs_rpc`.
- [x] **Sub-Segment 1.2 (Deploy & Verifikasi Live Database)**:
  - Migrasi `v26` berhasil dideploy (`201`).
  - Uji transaksi `BEGIN ... ROLLBACK` terhadap `ingest_attendance_batch_rpc` (baris legenda, baris kosong, & tap valid) berjalan tanpa error `UPDATE requires a WHERE clause`.
  - Uji `log_workspace_activity_rpc` & `list_workspace_activity_logs_rpc` mengembalikan status `ok: true` dengan redaksi field `password`; verifikasi akses REST anonim pada `hrms_connector_config_v1` mengembalikan `[]` sementara `application_positions` tetap terbaca.

### Segment 2: Sistem Log Aktivitas Terpusat & Tab Log di System Settings
- [x] **Sub-Segment 2.1 (`assets/js/activity-log.js` & `assets/js/views/ops-settings-views.js`)**:
  - Membuat modul terpusat `assets/js/activity-log.js` dengan dukungan mode Live Supabase (`log_workspace_activity_rpc` / `list_workspace_activity_logs_rpc`) dan fallback Demo (`hrga_demo_activity_logs_v1`) serta pembersihan field sensitif otomatis (`sanitizeActivityDetails`).
  - Menambahkan tab **"Log Aktivitas"** (`data-tab="logs"`) di `Operations & Formulas` (System Settings) lengkap dengan filter modul, status (`Semua` / `Berhasil` / `Gagal`), pencarian teks, dan paginasi tanpa elemen UI panduan/telemetri yang mengganggu.
- [x] **Sub-Segment 2.2 (Instrumentasi Seluruh Modul Utama)**:
  - Menginstrumentasi aksi penting beserta status `success` dan `failed` beserta pesan error di `admin.js` (Login/Logout, Add/Edit/Delete/Import/Pull/Post Employee Directory, Apply/Cancel PKWT, User Management), `admin-system-import.js` (Candidate/Lead/DISC/ATK/Vacancies/Driver import), `ops-settings-views.js` (HRMS config, meal override, save/reset settings, purge absensi), `ops-att-views.js` (upload batch, resolusi eksepsi, kalender, libur kondisional, CT manual, import XLSX, tarik/post cuti HRMS), `ops-staff-views.js` (simpan/buka kunci penyesuaian absensi & post rekap absensi ke HRMS), `ops-driver-views.js` (jadwal driver, resolusi abnormal, import jadwal), dan `ops-stationery-views.js` (order stok ATK draft/post/unpost/delete, PR workflow, manajemen material/departemen, reset stok).

### Segment 3: Cloud Relay HRMS Post Mode (Root Admin Default, Fleksibel di Settings)
- [x] **Sub-Segment 3.1 (`supabase/functions/hrms-proxy/index.ts`, `server.js`, `docs/hrms-sync-apps-script.gs`)**:
  - Memperbarui Edge Function `hrms-proxy` (deploy live ke `osjikdsebniwnzancsjl` `--no-verify-jwt`) dengan validasi JWT Bearer session, gerbang hak akses server-side `isCallerAllowedToPost` (`403 FORBIDDEN_POST`), hidrasi otomatis `webAppUrl`/`email`/`password` dari `portal_settings` (`hrms_connector_config_v1`), serta handler `postAttendanceViaGasRpc` (`post_attendance`) dan `postLeavesViaGasRpc` (`post_leave`).
  - Menambahkan endpoint `/api/hrms/post-attendance` dan `/api/hrms/post-leave` pada `server.js` dan aksi `hrms_sync_post_attendance` / `hrms_sync_post_leave` pada `docs/hrms-sync-apps-script.gs`.
- [x] **Sub-Segment 3.2 (UI Settings Hak Akses & Tombol Post Terpadu — `hrms-sync-logic.js`, `ops-settings-views.js`, `admin.js`, `ops-staff-views.js`, `ops-att-views.js`)**:
  - Menambahkan pengaturan **`postAccessMode`** (`root_admin_only` default | `selected_users`) dan checklist **`postAllowedNiks`** (user dari `list_portal_users`) di System Settings → **Integrasi HRMS**.
  - Memasang tombol Post Cloud Relay yang muncul sesuai otorisasi `canUserPostToHrms`:
    1. **Employee Directory** (`#post-hrms-employees` di `admin.js`): menarik snapshot HRMS, menghitung diff update/tambah (`buildHrmsDirectoryPostItems`), meminta konfirmasi, dan mengirim batch via `api/hrms/post`.
    2. **Staff Absensi Report** (`#ops-srep-post-hrms` di `ops-staff-views.js`): mengonfirmasi dan mengirim rekap bulanan (`buildHrmsAttendanceRecapPostPayload`) via `api/hrms/post-attendance`.
    3. **Annual Leave** (`#ops-leave-post-hrms` di `ops-att-views.js`): memfilter data cuti per entitas/periode dan mengirim via `api/hrms/post-leave` (dengan destructuring `{ entries = [] }` yang tepat dari `buildHrmsLeavePostPayload`).

### Segment 4: Audit & Optimasi Ringan
- [x] **Sub-Segment 4.1 (`admin.js`, `ops-views.js`, `ops-staff-views.js`, `ops-att-views.js`)**:
  - Menyatukan builder `buildOpsCtx()` dengan `getPortalUsers: getPortalUsersForOps` di `admin.js`, meneruskan `profile: currentAdminProfile` ke `renderSystemImport`, melakukan prewarm non-blocking `loadHrmsConnectorConfig()` saat `openAdmin` / `init`, dan meniadakan request RPC tambahan saat render tombol Post di Employee Directory maupun Staff Reports.
  - Memastikan `assets/js/ops-views.js` tetap ramping (< 8 KB) dengan tepat 34 ekspor, nol rantai langsung `.rpc(...).catch(...)` / `.from(...).catch(...)`, serta antarmuka bersih tanpa panduan berlebih.

### Segment 5: Pengujian, Stamping Versi, Audit Keamanan & Verifikasi Live
- [x] **Sub-Segment 5.1 (Suite Tes, Build, Lint & Stamp Versi)**:
  - Menambahkan unit & architectural test Phase 31 di `tests/ops-logic.test.mjs` dan `tests/perf-arch.test.mjs`.
  - Menjalankan `node scripts/stamp-version.mjs` 2× berturut-turut (idempoten), `node --test tests/*.mjs`, `npm run build` (`esbuild`), `compile_applet`, `lint_applet`, audit 0 kebocoran secret di repo, restart dev server, dan verifikasi live HTTP `200 OK` di port `3000`.

## Phase 32: Perbaikan Mekanisme Diff/Update Upload Absensi, Isolasi Penyesuaian Manual HR & Prioritas Sumber Silang

### Segment 0: Temuan Audit Frontend, Backend PostgreSQL & Live Data (`osjikdsebniwnzancsjl`)
- [x] **Sub-Segment 0.1 (Akar Masalah Upload Absensi Mengacu Data Lama / Ter-skip)**:
  1. **Penggabungan Monotonik `min(in) / max(out)` saat Re-Upload (`att_fold_and_merge_punches` di `v25`/`v26` & `mergePunchWindows` di `attendance-logic.js`)**:
     - Saat upload ulang pada sumber yang sama membawa perubahan jam masuk lebih siang (mis. `07:20 -> 07:45`), jam pulang lebih awal (mis. `19:00 -> 17:00`), perubahan status ke non-punch (`H -> CT/S/I/A/OFF`), atau pengosongan/koreksi baris harian di `laporan_absensi_sync` / `radin_xlsx` (mis. `15:20-21:19, H` dikoreksi menjadi `-` / kosong, terverifikasi pada data live `ST 260903` & `ST 260803`), logika lama tetap mempertahankan jam terawal (`least`) dan jam terjauh (`greatest`), menolak membersihkan jam atau status lama ketika nilai baru lemah/kosong, dan melaporkan baris sebagai duplikat sehingga hasil tetap mengacu pada upload sebelumnya.
     - Pada `ingest_attendance_batch_rpc`, parameter `g.punch_arr` ikut dikirim ulang ke `att_fold_and_merge_punches` meskipun `g.inc_in` & `g.inc_out` sudah ter-fold, serta `ON CONFLICT (id) DO UPDATE` tidak memperbarui `created_at` dan hanya membandingkan sebagian field payload (`changedPayload` mengabaikan field yang dikosongkan seperti `ket`, `area`, `timeOff`, `shift`, `scheduleIn`, `scheduleOut`).
  2. **Pencampuran Lintas Sumber di `merged_ev` (`get_staff_attendance_computed_rpc`, `get_staff_meal_report_rpc` & `consolidateCrossSourceEvents`)**:
     - Query `merged_ev` menggunakan `min(s_in)`, `max(s_out)`, dan `bool_or(is_ket_ontime)` di seluruh sumber. Akibatnya, ketika `laporan_absensi_sync` diperbarui (mis. `ST 061105` `08:14 - 17:01`, `Ket = Late`), jam masuk lama dari `mitra_transaksi` (`06:59`) ikut menimpa jam sumber prioritas utama.
  3. **Pembersihan Review Tidak Terkonfirmasi & Perlindungan Kunci Manual HR**:
     - Pembersihan `staff_attendance_reviews WHERE is_confirmed = false` hanya dilakukan untuk baris `existing_id IS NOT NULL` yang memiliki kedua jam (`final_in` & `final_out`), sehingga baris baru (`existing_id IS NULL`) atau update status non-punch (`CT/S/I/A/L/OFF`) tidak membersihkan review sementara.
     - Perlindungan kunci manual HR (`staff_attendance_reviews.is_confirmed = true`) harus dicek baik berdasarkan `att_norm_nik(employee_no)` maupun `employee_id`, dan tidak boleh pernah diubah oleh upload absensi baru.
- [x] **Sub-Segment 0.2 (Plan Eksekusi Phase 32)**:
  1. **Segment 1 — Migrasi SQL `v27` (`database/migrations/20261223_hrga_v27_attendance_upload_update_diff.sql`)**:
     - Perbarui `ingest_attendance_batch_rpc` untuk membedakan secara presisi: **Baru (`accepted`)**, **Ubah/Update (`updated`)**, **Duplikat Identik (`duplicate`)**, dan **Terkunci Penyesuaian Manual HR (`hrLockedSkipped`)** (cegah overwrite `is_confirmed = true` secara mutlak).
     - Terapkan resolusi re-upload deterministik (non-punch strong -> replace penuh; pasangan `in+out` lengkap -> replace penuh; snapshot `laporan_absensi_sync`/`radin_xlsx` kosong -> replace/clear; tap parsial `in`-only/`out`-only tetap menjaga pasangan tap berbeda jam & menolak degradasi oleh retry jam pagi saja), full diff payload (`IS DISTINCT FROM`), pembaruan `created_at = now()`, dan pembersihan `staff_attendance_reviews` (`is_confirmed = false`) untuk baris baru maupun update yang teresolusi/non-punch.
     - Perbarui `upsert_attendance_batch_rpc` agar pembersihan field/status eksplisit tersimpan penuh, serta perbarui `merged_ev` di `get_staff_attendance_computed_rpc` & `get_staff_meal_report_rpc` agar sumber prioritas utama (`usable_rank ASC, prio ASC, created_at DESC`) tidak tertimpa jam sumber lain kecuali melengkapi satu sisi jam yang kosong (mempertahankan seluruh optimasi `v25`).
  2. **Segment 2 — Penyelarasan Frontend (`assets/js/attendance-logic.js` & `assets/js/views/ops-att-views.js`)**:
     - Samakan 1:1 resolusi diff & update di `buildAttendanceBatchResult` (mempertahankan `mergePunchWindows` & seluruh kontrak Phase 19/22/23/25), `consolidateCrossSourceEvents`, dan sinkronisasi UI/state di `ops-att-views.js` (tampilan bersih rincian `Baru` / `Update` / `Terkunci HR`).
  3. **Segment 3 — Deploy Live, Tes Transaksi & Suite Otomatis**:
     - Deploy `v27` ke Supabase live `osjikdsebniwnzancsjl`, jalankan tes rollback transaksi untuk skenario New / Update / Clear / Identical Duplicate / HR Lock / Cross-Source Precedence + benchmark latensi, tambah tes regresi Phase 32 di `tests/ops-logic.test.mjs` & `tests/perf-arch.test.mjs`, jalankan `stamp-version.mjs`, build/lint, audit keamanan, restart server, dan verifikasi live.

### Segment 1: Migrasi SQL `v27` & Penyelarasan Frontend
- [x] **Sub-Segment 1.1 (`database/migrations/20261223_hrga_v27_attendance_upload_update_diff.sql`)**:
  - Membuat dan mendeploy (`HTTP 201`) migrasi `v27` ke Supabase live `osjikdsebniwnzancsjl`:
    - Memperbarui `ingest_attendance_batch_rpc` dengan klasifikasi **Baru (`accepted`)**, **Ubah/Update (`updated`)**, **Duplikat Identik (`duplicate`)**, dan **Terkunci Manual HR (`hrLockedSkipped`)** berbasis proteksi ganda `staff_attendance_reviews (is_confirmed = true)` pada NIK kanonik maupun `raw_nik`, resolusi Kasus A–D (non-punch, pasangan lengkap `in+out`, snapshot kosong `laporan_absensi_sync`/`radin_xlsx`, tap parsial `in`-only/`out`-only), diff payload penuh (`IS DISTINCT FROM`), pembaruan `created_at = now()`, batas 20 `sourceRows`, dan pembersihan `staff_attendance_reviews (is_confirmed = false)` untuk baris baru maupun update yang teresolusi/non-punch.
    - Memperbarui `upsert_attendance_batch_rpc` agar pembersihan `raw_code`/`source_status` tersimpan eksplisit beserta `created_at = now()`.
    - Memperbarui `merged_ev` di `get_staff_attendance_computed_rpc` & `get_staff_meal_report_rpc` (`usable_rank ASC, prio ASC, created_at DESC NULLS LAST`) sambil menjaga penuh optimasi `v25` (`AS MATERIALIZED`, `p_mode`).
- [x] **Sub-Segment 1.2 (`assets/js/attendance-logic.js` & `assets/js/views/ops-att-views.js`)**:
  - Menyelaraskan 1:1 `buildAttendanceBatchResult`, `consolidateCrossSourceEvents`, pembersihan review tak terkonfirmasi pada state & REST fallback, dan ringkasan batch bersih (`baru · update · dikunci HR`) tanpa mengganggu `mergePunchWindows`.

### Segment 2: Verifikasi Live Database, Regresi & Build
- [x] **Sub-Segment 2.1 (Uji Rollback SQL Live & Benchmark)**:
  - Uji transaksi `BEGIN ... ROLLBACK` 9 skenario penuh terhadap `ingest_attendance_batch_rpc` di live PostgreSQL lulus 100%: baris baru, duplikat identik, jam masuk lebih siang + jam pulang lebih awal (`07:45-17:00`) + hapus `ket`, snapshot dikosongkan (`PERLU_PEMERIKSAAN_HR`), update `CT` menghapus `is_confirmed = false`, kunci manual HR `is_confirmed = true` memblokir penimpaan & menjaga kedua tabel tetap utuh (`hrLockedSkippedCount = 1`), serta tap pagi + retry duplikat + tap sore (`07:20-17:03`).
  - Verifikasi lintas sumber live: `ST 061105` (`2026-12-07`) mempertahankan `08:14:00 - 17:01:00` (`T`, tidak tertimpa tap `06:59` `mitra_transaksi`); `ST 260501` (`2026-12-08`) tetap jatuh mulus ke `mitra_transaksi` `07:19:00 - 17:04:00` (`H`, `Rp 10.000`). Latency & payload tetap ringan (`get_staff_attendance_computed_rpc('manage')`: **209.047 B**, **1.485 ms**; `get_staff_meal_report_rpc`: **211.988 B**, **1.708 ms**).
- [x] **Sub-Segment 2.2 (Tes Phase 32, Stamping, Build, Lint & Verifikasi Server)**:
  - Menambahkan tes regresi Phase 32 di `tests/ops-logic.test.mjs` dan `tests/perf-arch.test.mjs`, memverifikasi `node --check`, `node --test`, `node scripts/stamp-version.mjs` 2×, audit 0 kebocoran secret, `compile_applet` + `lint_applet`, dan live HTTP `200 OK` port `3000`.

---

## Phase 33: Perbaikan Timeout >125s `ingest_attendance_batch_rpc` (Planner Barrier `MATERIALIZED` & Indexed Lookup) + Pesan Error Timeout Akurat

### Segment 0: Temuan Audit Live Database & Akar Masalah Timeout
- [x] **Sub-Segment 0.1 (Reproduksi & Isolasi Bottleneck Live `osjikdsebniwnzancsjl`)**:
  - Laporan user: Upload file `Laporan_Absensi_Sync_2026-12-06_sampai_2026-12-12.xlsx` (`258` baris) berhasil sebelum deploy `v27` (`10:42:12`, `74 baru, 44 update, 140 duplikat`), namun gagal berulang 3× setelah deploy `v27` (`11:13:07`, `11:13:36`, `11:14:40`) pada `Chunk 1/1` dengan pesan menyesatkan: `"Koneksi ke server database terputus atau gagal dijangkau. Periksa koneksi internet lalu coba lagi."`
  - Uji reproduksi langsung terhadap `public.ingest_attendance_batch_rpc` menggunakan 258 baris riil periode `2026-12-06..2026-12-12`:
    - Panggilan live via REST RPC memakan **125.170 ms** dan berakhir **HTTP 524 (`A timeout occurred`)** di Cloudflare.
    - Uji transaksi `BEGIN ... ROLLBACK` dengan role `authenticated` (`statement_timeout = '8s'`) gagal dengan error **`57014: canceling statement due to statement timeout`** tepat pada pernyataan `WITH active_grp AS (...) INSERT INTO _v25_upsert_plan` di dalam `ingest_attendance_batch_rpc`.
  - Isolasi langkah demi langkah (`clock_timestamp()`) membuktikan:
    - Bila setiap CTE di-eksekusi terpisah / memakai `AS MATERIALIZED`, seluruh 258 baris selesai dalam **~680 ms SQL** (~3.315 ms total roundtrip), sedangkan tanpa `AS MATERIALIZED` dan tanpa `ANALYZE` pada temp table `_v25_grouped` (yang masih terbaca `reltuples = 0` setelah `TRUNCATE`), planner PostgreSQL me-inline seluruh 7 CTE (`active_grp -> candidate_matches -> prepared -> resolved_punches -> finalized -> change_eval -> dedup_target`) sehingga memicu eksekusi nested/subplan berulang dan menembus batas >125 detik!
    - Selain itu, `formatAppError()` di `assets/js/common.js` mencocokkan kata `/timeout/` bersama `/failed to fetch|networkerror/` sehingga server `statement_timeout` (`57014`) dan HTTP `524` tampil sebagai gangguan koneksi internet pengguna.
- [x] **Sub-Segment 0.2 (Plan Eksekusi Phase 33)**:
  1. **Segment 1 — Migrasi SQL `v28` (`database/migrations/20261224_hrga_v28_fast_ingest_timeout_fix.sql`)**:
     - Perbarui `public.ingest_attendance_batch_rpc` dengan `AS MATERIALIZED` pada seluruh batas CTE kritis (`confirmed_reviews`, `raw_grouped`, `grp_meta`, `grp_codes`, `active_grp`, `candidate_hits`, `candidate_matches`, `prepared`, `resolved_punches`, `finalized`, `change_eval`, `dedup_target`), `ANALYZE _v25_grouped` & `ANALYZE _v25_upsert_plan`, pecah join `OR` di `candidate_matches` menjadi 4 cabang `UNION ALL` berbasis indeks (NIK utama, raw_nik, `employee_id`, dan primary key `default_target_id`), batasi probe `attendance_raw_events_fingerprint_key` hanya untuk baris `is_changed = true`, hapus subquery korelatif `p2` pada `ON CONFLICT (id) DO UPDATE`, dan pasang `SET LOCAL statement_timeout = '30s'` sebagai pengaman defensif (sambil tetap mempertahankan 100% seluruh kontrak diff/update, `is_confirmed = true` HR lock, dan `v26` safeupdate fix).
  2. **Segment 2 — Perbaikan Diagnostik Error Timeout Client (`assets/js/common.js`)**:
     - Pisahkan penanganan PostgreSQL `57014` (`statement timeout` / `canceling statement`) dan HTTP `504` / `524` (termasuk respons HTML Cloudflare 524) di `formatAppError()` agar pesan error akurat dan tidak menyalahkan koneksi internet user.
  3. **Segment 3 — Deploy Live, Benchmark 258 & 1.200 Baris, Tests & Verifikasi Build**:
     - Deploy `v28` ke Supabase live `osjikdsebniwnzancsjl`, uji rollback transaksi untuk 258 baris riil `2026-12-06..2026-12-12` (baik duplikat maupun ubah data & HR lock) serta batch besar **1.200 baris**, pastikan eksekusi jauh di bawah batas timeout (`< 2 detik`), tambah tes regresi Phase 33 di `tests/ops-logic.test.mjs` & `tests/perf-arch.test.mjs`, update `PROGRESS.md`, jalankan `stamp-version.mjs` 2×, `compile_applet` + `lint_applet`, dan restart dev server.

### Segment 1: Migrasi SQL `v28` & Perbaikan Client Timeout Reporting
- [x] **Sub-Segment 1.1 (`database/migrations/20261224_hrga_v28_fast_ingest_timeout_fix.sql`)**:
  - Membuat & mendeploy (`HTTP 201`) migrasi `v28` ke Supabase live `osjikdsebniwnzancsjl`:
    - Memasang barrier `AS MATERIALIZED` pada 13 CTE di `ingest_attendance_batch_rpc`, `ANALYZE _v20_stage_punches` / `_v25_grouped` / `_v25_upsert_plan`, memecah `candidate_matches` menjadi 4 cabang `UNION ALL` berindeks (`nik_compact`, `raw_nik_compact`, `emp_id`, dan `default_target_id`), membatasi cek fingerprint hanya saat `is_changed = true`, menghapus subquery korelatif `p2` di `ON CONFLICT (id) DO UPDATE`, dan menambahkan `SET LOCAL statement_timeout = '30s'`.
- [x] **Sub-Segment 1.2 (`assets/js/common.js`)**:
  - Memperbarui `formatAppError()` agar error `57014` / `504` / `524` / `statement timeout` tampil sebagai timeout pemrosesan batch server (bukan gangguan koneksi internet) serta menyaring halaman HTML gateway.

### Segment 2: Verifikasi Live Database, Benchmark & Build
- [x] **Sub-Segment 2.1 (Benchmark & Rollback SQL Live `osjikdsebniwnzancsjl` sebagai `ROLE authenticated`)**:
  - **258 baris riil `2026-12-06..2026-12-12` (re-upload identik)**: **125.170 ms (HTTP 524 Timeout) → 241 ms SQL** (`519×` lebih cepat; `ok: true, duplicate: 258`).
  - **258 baris campuran (50 ubah jam, 1 `CT`, 1 snapshot reset `PERLU_PEMERIKSAAN_HR`, 1 HR lock `is_confirmed = true`)**: **269 ms SQL** (`ok: true, updated: 52, duplicate: 205, hrLocked: 1`).
  - **1.200 baris (185 grup)** / **1.200 grup unik penuh**: **401 ms SQL** / **644 ms SQL** (`ok: true, grouped: 1200, accepted: 1200`).
  - **Akses `anon`**: Ditolak (`42501: permission denied`).
- [x] **Sub-Segment 2.2 (Tes Phase 33, Stamping, Build, Lint & Verifikasi Server)**:
  - Menambahkan tes regresi Phase 33 di `tests/ops-logic.test.mjs` dan `tests/perf-arch.test.mjs`, menjalankan full test suite, `node scripts/stamp-version.mjs` 2×, audit 0 kebocoran secret, `compile_applet` + `lint_applet`, dan verifikasi live HTTP `200 OK` port `3000`.

---

## Phase 34: Seed SQL Rekap Absensi HRMS Jan–Nov 2026 (1.862 Baris), Aspek 6 Read-Only di `/PA`, Penilai Fleksibel Lintas Departemen & Clean UI

### Segment 0: Hasil Reading, Analisa & Plan Eksekusi
- [x] **Sub-Segment 0.1 (Reading & Analisa Skema Live HRMS + Kode Existing)**:
  - Penarikan langsung `getRekapAbsensi` (Januari–November 2026) dari HRMS menghasilkan tepat **1.862 baris** valid (`0` NIK kosong) dengan kolom sumber `BAGIAN` untuk departemen karyawan.
  - Identifikasi ketidakkonsistenan normalisasi NIK pada `compactNik()` (`assets/js/attendance-logic.js`: `.replace(/\s+/g, '').toUpperCase()`) vs scope PA sebelumnya; diselaraskan seragam pada `pa-logic.js`, `workspace-logic.js`, `ops-settings-views.js`, dan fungsi RLS SQL `can_access_pa_record`.
  - Penelusuran `/assets/js/pa-portal.js` & `loadPerformanceAppraisals`: sebelumnya form `/PA` tidak memuat `monthlyRecaps` maupun ringkasan Desember dan menampilkan Aspek 6 hanya berupa kotak teks catatan tanpa rincian metrik/rubrik; pengguna membutuhkan visibilitas Aspek 6 secara read-only agar skor disiplin & rincian absensi 1 tahun terbaca jelas tanpa bisa diedit oleh penilai departemen.
  - Penelusuran `ops-settings-views.js`, `admin.js`, dan `admin-modals.js`: penilai `/PA` perlu fleksibilitas penuh bagi Root Admin untuk mengatur kombinasi multi-departemen (mis. `PURCHASING` + `MAINTENANCE`) sekaligus karyawan khusus lintas departemen (`employeeNiks`) melalui tab **Portal /PA & Penilai** di *System & Settings*, tersinkron ke *User Management* dan RLS Supabase.
  - Temuan integritas build: pengecekan full test suite mendeteksi salah impor `DEFAULT_CANONICAL_SLOCS` dari `workspace-logic.js` pada `ops-settings-views.js` (seharusnya dari `ops-settings-logic.js`), yang telah langsung diperbaiki.
- [x] **Sub-Segment 0.2 (Plan Phase 34)**:
  1. **Segment 1 — Seed Migrasi SQL `v30` & Hapus Tombol Pull Jan–Nov**: Tarik live HRMS Jan–Nov 2026 ke `database/migrations/20261226_hrga_v30_hrms_jan_nov_seed_and_pa_scopes.sql` (`1.862` baris ke `public.staff_attendance_monthly_recaps`, fungsi RLS `can_access_pa_record`, 0 kredensial tersimpan) dan hapus tombol/modal `Tarik Rekap Jan–Nov HRMS` di `Staff >> Reports`.
  2. **Segment 2 — Konfigurasi Penilai Fleksibel Lintas Departemen & Staf Khusus**: Tambah dukungan `employeeNiks` di `pa-logic.js` dan `workspace-logic.js`, sinkronisasi `admin.js`/`admin-modals.js`, serta tab **Portal /PA & Penilai** di `ops-settings-views.js` + styling `workspace.css`.
  3. **Segment 3 — Aspek 6 Read-Only di `/PA` & Clean UI**: Render kartu Aspek 6 terkunci (`is-locked` / `is-readonly`) dengan ringkasan absensi 1 tahun dari `monthlyRecaps` + Desember di `pa-portal.js`/`pa.css`, bersihkan teks panduan tidak perlu di `/pa/index.html`, `pa-portal.js`, `ops-staff-views.js`, dan `ops-pa-views.js`.
  4. **Segment 4 — Regression Tests, Stamping, Compile & Lint**: Tambah tes Phase 34 di `tests/pa-logic.test.mjs`, selaraskan eksport/view count `tests/perf-arch.test.mjs`, jalankan `stamp-version.mjs` 2×, audit bebas kredensial, `compile_applet` + `lint_applet`, dan verifikasi server.

### Segment 1: Seed Migrasi SQL `v30` & Penghapusan Tombol Tarik HRMS Jan–Nov
- [x] **Sub-Segment 1.1 (`assets/js/pa-logic.js` & `database/migrations/20261226_hrga_v30_hrms_jan_nov_seed_and_pa_scopes.sql`)**:
  - Memastikan `normalizeMonthlyRecapRow()` memetakan kolom `BAGIAN` dari HRMS ke `department`.
  - Menghasilkan migrasi idempoten `20261226_hrga_v30_hrms_jan_nov_seed_and_pa_scopes.sql` berisi `CREATE TABLE IF NOT EXISTS public.staff_attendance_monthly_recaps`, 10 batch `INSERT ... ON CONFLICT (year, month, norm_nik) DO UPDATE` untuk **1.862 baris Jan–Nov 2026**, fungsi `public.can_access_pa_record(p_department text, p_norm_nik text)` dengan pola `'\s+'`, serta kebijakan RLS `performance_appraisals` (bebas kredensial).
- [x] **Sub-Segment 1.2 (`assets/js/views/ops-staff-views.js`)**:
  - Menghapus tombol `#ops-srep-pull-hrms-recap`, modal `openPullHrmsRecapModal()`, serta paragraf pengantar di `1. Rekap Absensi Staff`.

### Segment 2: Penilai /PA Fleksibel Lintas Departemen & Karyawan Khusus
- [x] **Sub-Segment 2.1 (`assets/js/workspace-logic.js`, `assets/js/pa-logic.js`, `assets/js/admin.js`, `assets/js/admin-modals.js`)**:
  - Menambahkan normalisasi `employeeNiks` (`compactNik`) dan filter gabungan `(dept IN departments) OR (nik IN employeeNiks)`.
  - Mengekspos helper permission/scope pada `buildOpsCtx()` (`admin.js`), menjaga `employeeNiks` tetap utuh saat edit di `User Management` (`admin-modals.js`), dan menampilkan ringkasan `+N staf`.
- [x] **Sub-Segment 2.2 (`assets/js/views/ops-settings-views.js` & `assets/css/workspace.css`)**:
  - Menambahkan tab `Portal /PA & Penilai` (`data-tab="pa"`) untuk Root Admin dengan pemilih akun penilai, toggle `Aktifkan Portal /PA` / `Hanya Portal /PA` / `Semua Departemen`, grid checkbox multi-departemen, picker staf khusus lintas departemen (`#ops-pa-emp-chips`), tabel ringkasan penilai, serta perbaikan impor `DEFAULT_CANONICAL_SLOCS` dari `ops-settings-logic.js`.

### Segment 3: Aspek 6 Read-Only di Portal `/PA` & Clean UI
- [x] **Sub-Segment 3.1 (`pa/index.html`, `assets/css/pa.css`, `assets/js/pa-portal.js`, `assets/js/views/ops-pa-views.js`)**:
  - Memuat `monthlyRecaps` dan ringkasan Desember di `pa-portal.js`, menghitung otomatis Aspek 6 (`Disiplin`) melalui `aggregateOneYearAttendanceForEmployee` + `buildPaRecordSummary`, dan merender kartu `.pa-aspect-card.is-locked` read-only lengkap dengan 5 tier non-interaktif, metrik absensi 1 tahun, serta mempertahankan `aspect_6` saat simpan/kirim.
  - Menghapus sub-judul login, teks instruksi pengisian, kotak catatan teks panjang, dan `ops-sub` panduan yang tidak perlu pada `/pa/index.html`, `pa-portal.js`, dan `ops-pa-views.js`.

### Segment 4: Verifikasi Tes, Stamping, Compile & Lint
- [x] **Sub-Segment 4.1 (`tests/pa-logic.test.mjs`, `tests/perf-arch.test.mjs`, `stamp-version.mjs`, Build & Server Check)**:
  - Menambahkan tes regresi Phase 34 (`BAGIAN`, `employeeNiks` + multi-dept scope, validasi 1.862 baris v30 & bebas kredensial, serta kontrak read-only Aspek 6), menyelaraskan hitungan view/ekspor `perf-arch.test.mjs`, menjalankan `node scripts/stamp-version.mjs` 2×, `compile_applet` + `lint_applet`, dan memverifikasi port `3000`.

---

## Phase 35: Audit Migrasi Live Supabase (`osjikdsebniwnzancsjl`), Perbaikan Tabel PA (`v31`) & Paginasi >1.000 Baris Rekap Jan–Nov

### Segment 0: Temuan Audit Live Database & Plan Eksekusi
- [x] **Sub-Segment 0.1 (Hasil Audit Live Database & Kesinambungan Fungsi)**:
  - **Migrasi `v14`–`v28` (`20261210`–`20261224`)**: Seluruh 34+ tabel & 60 RPC aktif dan utuh (`ingest_attendance_batch_rpc` mempertahankan barrier `AS MATERIALIZED` + `statement_timeout` `v28` dan diff/HR-lock `v27`; `get_staff_attendance_computed_rpc` mempertahankan `usable_rank` `v27` & `p_mode` `v24`; seluruh RPC ops & `portal_settings` mengunci akses melalui `is_portal_admin()` / `is_root_admin()`).
  - **Migrasi `v30` (`20261226_hrga_v30_hrms_jan_nov_seed_and_pa_scopes.sql`)**: Sudah dijalankan user di Supabase live — tabel `public.staff_attendance_monthly_recaps` berisi penuh **1.862 baris** (`month 1..11` tahun `2026`, `0` NIK kosong, `210` NIK unik, `161` cocok langsung ke `employees`), serta fungsi RLS `can_access_pa_record(text, text)` & `can_access_pa_department(text)` aktif.
  - **Temuan Kritis 1 — Migrasi `v29` Terlewat Sebelum `v30`**:
    - Tabel `public.performance_appraisals` belum terbentuk (`null`) sehingga 4 RLS policy scoped (`can_access_pa_record`) dari blok kondisional `v30` ikut terlewati, dan RPC `public.upsert_staff_monthly_recaps(jsonb)` juga belum tersedia.
    - Menjalankan `v29` lama secara mentah berisiko menimpa 4 policy `performance_appraisals` kembali ke `can_access_pa_department` (merusak filter `employeeNiks` dari `v30`), sehingga dibuat migrasi perbaikan aman **`v31`** agar tidak merusak `v30` maupun `v14–v28`.
  - **Temuan Kritis 2 — Batas 1.000 Baris PostgREST pada `loadMonthlyAttendanceRecaps()`**:
    - Verifikasi REST langsung pada `staff_attendance_monthly_recaps?year=eq.2026` hanya mengembalikan **1.000 baris (`month 1..6`)**, memotong bulan **7–11 (Juli–November, 862 baris)** untuk *Staff >> Reports*, *Staff >> Performance Appraisal*, maupun Aspek 6 di `/PA`.
  - **Temuan Kritis 3 — Sanitasi `status: 'empty'` pada `savePerformanceAppraisal()`**:
    - Memastikan nilai `'empty'` dinormalisasi ke `'draft'` sebelum `UPSERT` agar tidak melanggar constraint `CHECK (status IN ('draft', 'submitted', 'finalized'))`.
- [x] **Sub-Segment 0.2 (Plan Eksekusi Phase 35)**:
  1. **Segment 1 — Migrasi Perbaikan Aman `v31` (`database/migrations/20261227_hrga_v31_pa_table_repair_and_recap_rpc.sql`)**: Buat `performance_appraisals` + indeks, pasang 4 RLS policy `can_access_pa_record` versi `v30`, buat `upsert_staff_monthly_recaps`, kunci akses `anon`, dan reload schema cache PostgREST tanpa menyentuh 1.862 baris `staff_attendance_monthly_recaps` maupun RPC `v14–v28`.
  2. **Segment 2 — Paginasi & Sanitasi Status Client (`assets/js/views/ops-core.js`)**: Tambahkan loop `.range(offset, offset + 999)` pada `loadMonthlyAttendanceRecaps()` & `loadPerformanceAppraisals()` serta normalisasi status di `savePerformanceAppraisal()`.
  3. **Segment 3 — Deploy Live, Uji Transaksional Rollback & Verifikasi Build**: Terapkan `v31` ke Supabase live, uji `BEGIN ... ROLLBACK` (Root Admin, scoped `PURCHASING` + `MAINTENANCE` + `employeeNiks`, penolakan lintas scope & `anon`), uji REST pagination penuh `1.862` baris bulan `1..11`, perbarui tes & `PROGRESS.md`, jalankan `stamp-version.mjs` 2×, `compile_applet` + `lint_applet`, dan cek bebas kredensial.

### Segment 1: Migrasi Aman `v31` & Perbaikan Paginasi `ops-core.js`
- [x] **Sub-Segment 1.1 (`database/migrations/20261227_hrga_v31_pa_table_repair_and_recap_rpc.sql`)**:
  - Mendeploy `v31` ke project Supabase `osjikdsebniwnzancsjl` (`performance_appraisals` terpasang dengan RLS `true`, 4 policy `can_access_pa_record`, RPC `upsert_staff_monthly_recaps`, `anon` ditolak penuh, `staff_attendance_monthly_recaps` tetap utuh **1.862 baris**).
- [x] **Sub-Segment 1.2 (`assets/js/views/ops-core.js`)**:
  - Memperbarui `loadMonthlyAttendanceRecaps()` dan `loadPerformanceAppraisals()` agar memaginasi seluruh data dalam kelipatan `1.000` baris, serta memastikan `savePerformanceAppraisal()` memetakan status non-standar (termasuk `'empty'`) menjadi `'draft'`.

### Segment 2: Verifikasi Live Database, Regresi & Build
- [x] **Sub-Segment 2.1 (Uji Transaksional Rollback & Live REST Pagination)**:
  - Uji transaksi `BEGIN; DO $$ ... $$; ROLLBACK;` sebagai `ROLE authenticated` berhasil (`TX_CONTINUITY_OK`): Root Admin & penilai scoped (`PURCHASING` + `MAINTENANCE` + NIK `ST240103`) tervalidasi tepat sementara NIK di luar cakupan (`QC` / `ST240104`) dan `st260501` tanpa izin PA ditolak, serta `upsert_staff_monthly_recaps` berjalan normal tanpa sisa data uji.
  - Uji REST API berpaginasi mengembalikan seluruh **1.862 baris** (`month 1..11`) dan endpoint `/rest/v1/performance_appraisals` merespons `HTTP 200`.
- [x] **Sub-Segment 2.2 (Tes Phase 35, Stamping, Compile, Lint & Secret Audit)**:
  - Menambahkan tes regresi Phase 35 pada `tests/pa-logic.test.mjs`, menjalankan `stamp-version.mjs` 2×, memastikan 0 kebocoran token/password Supabase di repo, menjalankan `compile_applet` + `lint_applet`, dan memverifikasi server port `3000`.


---

## Phase 36: Performance Appraisal Overhaul (Client XLSX, 2-Card UI, Mapping Penilai & Optimasi Ekstrem), Periode Des 2026 (`6 Des–5 Jan`), Rumus Ekstra Meal Fleksibel, Penyesuaian `Lewat Hari`, Format Tanggal `dd-mm-yyyy` & Clean UI

### Segment 0: Hasil Reading, Analisa & Plan Eksekusi
- [x] **Sub-Segment 0.1 (Reading & Analisa Kesinambungan Kode + Backend Read-Only)**:
  - **Performance Appraisal (`pa-logic.js`, `pa-portal.js`, `ops-pa-views.js`, `pa-xlsx-exporter.mjs`, `ops-settings-views.js`)**:
    - Ekspor Excel saat ini memanggil `POST ./api/pa/export-xlsx` di `ops-pa-views.js`, sehingga memicu `HTTP 405` di host statis / lingkungan tanpa endpoint POST tersebut. Template `./Master Form PA/Form (2).xlsx` (`Sheet: Baru`, `$B$2:$X$63`) bisa diambil via `GET` dan di-clone 100% di browser memakai ZIP parser/writer + `DecompressionStream`/`CompressionStream('deflate-raw')` (tanpa kehilangan border, font Bookman Old Style/Calibri, warna, maupun setup Legal Landscape 51%).
    - Default `hrd_reviewer` masih kosong (`''`), dan `penilai_1` / `penilai_2` belum memiliki peta manual per departemen / per karyawan (huruf Proper Case) di Settings Tab 7 (`Portal /PA & Penilai`).
    - `/PA` (`pa-portal.js`) masih menampilkan denominator `/ 80` dan kotak catatan `#pa-evaluator-notes`, sementara `ops-pa-views.js` masih memuat `domain: 'attendance'` penuh (`rawEvents` besar), baris subtitle `Sumber absen 1 thn: ...`, tombol `#paRecalcDisciplineBtn`, dan `.pa-hr-notes-row` (`Catatan Pimpinan (/PA)` & `Catatan Evaluasi HRD / GA`).
    - Tampilan `Staff >> Performance Appraisal` saat ini hanya 1 tampilan split; akan diubah menjadi 2 kartu pemilih (`.drv-report-cards`) dengan kartu default **`PA Conclusion`** (tabel konklusi lengkap) dan kartu kedua **`Penyesuaian manual`** (form edit + preview Master Form PA), serta penghitungan total & Aspek 6 sepenuhnya otomatis tanpa tombol Hitung Ulang.
  - **Periode Bulanan Karyawan (`attendance-logic.js`, `pa-logic.js`, `ops-pa-views.js`, `pa-portal.js`)**:
    - `getStaffPayrollPeriodWindow(monthKey)` dan `getStaffPayrollPeriodKeyForDate(isoDate)` sebelumnya menggeser `2026-12` ke `2026-11-06..2026-12-05`. Diselaraskan ke definisi HRMS & perusahaan: periode bulan `MM` tahun `YYYY` berjalan mulai tanggal `cutoffStartDay` (`06`) bulan `MM` hingga tanggal `cutoffEndDay` (`05`) bulan `MM+1` (contoh: **`6 Des 2026 – 5 Jan 2027` = Periode Desember 2026 / `2026-12`**). Rentang evaluasi Desember PA ikut diselaraskan (`YYYY-12-06 .. (YYYY+1)-01-05`).
  - **Rumus Ekstra Meal Fleksibel (`ops-settings-logic.js`, `attendance-logic.js`, `ops-core.js`, `ops-settings-views.js`, `driver-logic.js`)**:
    - Saat ini default dan RPC SQL memakai 3 lapis (`6.000 / 8.000 / 10.000`) dengan anchor Sabtu `17:00`. Diperbarui menjadi 4 lapis yang fleksibel/dapat diatur di Settings:
      - Senin–Jumat mulai `17:00`: `17:00–19:00 = 6.000`, `19:00–21:00 = +6.000`, `21:00–23:00 = +8.000`, `23:00–01:00 = +10.000`, dan setiap `+2 jam` berikutnya `+10.000`.
      - Sabtu mulai `15:00`: `15:00–17:00 = 6.000`, `17:00–19:00 = +6.000`, `19:00–21:00 = +8.000`, `21:00–23:00 = +10.000`, dan setiap `+2 jam` berikutnya `+10.000`.
    - Karena backend Supabase bersikap read-only, `hydrateStaffMealRpcPayload()` dan `hydrateStaffComputedRpcPayload()` di `ops-core.js` akan menghitung ulang `overtimeHours`, `ekstraUnits`, `ekstraMealAmount`, `combinedAmount`, dan total periode di client menggunakan `computeStaffDayOvertimeHours()` + `calculateEkstraMeal()` dengan konfigurasi terbaru (termasuk migrasi aman pengaturan lama yang belum memiliki `ekstraMealThird2hAmount`).
  - **Penyesuaian `Lewat Hari` di Staff Attendance Management (`ops-staff-views.js`, `ops-core.js`, `attendance-logic.js`)**:
    - Berdasarkan audit fungsi SQL read-only `att_normalize_staff_code`, menyimpan nilai custom di `staff_attendance_reviews.final_code` akan dinormalisasi menjadi `'CT'` pada karyawan Reholz. Oleh karena itu, opsi paling bawah **`Lewat Hari`** (`LEWAT_HARI`) akan menyimpan kode kehadiran sah (`'H'`/`'T'` sesuai jam masuk vs jadwal) ke `final_code`, menyematkan penanda `[LEWAT_HARI]` di `staff_attendance_reviews.reason`, serta menarik otomatis tap pulang pagi dari tanggal berikutnya (`work_date + 1`) ke kolom `check_out_time` (tetap bisa diisi/diubah manual bila kosong di mesin) sehingga terhitung sebagai lembur lewat hari di tanggal transaksi asli.
  - **Format Tanggal `dd-mm-yyyy` Menyeluruh (`common.js`, `workspace.css`, semua view & modal)**:
    - Kontrol `<input type="date">` bawaan browser sering mengikuti locale OS (`mm/dd/yyyy`). Ditambahkan pembungkus UI terpusat `.dmy-date-wrap` di `common.js` (sinkron dua arah terhadap elemen `<input type="date">` asli berformat ISO) agar seluruh pemilih tanggal maupun seluruh tampilan tanggal tabel/sub-judul konsisten **`dd-mm-yyyy`** tanpa memutus logika `.value` ISO di belakangnya.
- [x] **Sub-Segment 0.2 (Plan Eksekusi Phase 36)**:
  1. **Segment 1 — Performance Appraisal Overhaul & Optimasi Ekstrem**:
     - Buat `/assets/js/pa-xlsx-client.js` untuk ekspor Excel single & batch langsung di browser dari `./Master Form PA/Form (2).xlsx` (hilangkan error HTTP 405).
     - Perbarui `pa-logic.js` & `scripts/pa-xlsx-exporter.mjs`: Proper Case (`Diana Anita Sari` default HRD, mapper `Penilai I` & `Penilai II`), auto kalkulasi nilai/step, dan periode Des `YYYY-12-06 .. (YYYY+1)-01-05`.
     - Perbarui `ops-settings-views.js` (Tab 7): editor pemetaan `Penilai I` & `Penilai II` per departemen dan/atau per karyawan khusus.
     - Perbarui `ops-pa-views.js` (`2 kartu`: `PA Conclusion` default & `Penyesuaian manual`; hapus `Sumber absen 1 thn`, `#paRecalcDisciplineBtn`, `.pa-hr-notes-row`, dan `domain:'attendance'`), serta `pa-portal.js`/`pa.css`/`pa/index.html` (`/100` penuh mencakup Aspek 6, hapus `#pa-evaluator-notes`, UI bersih).
  2. **Segment 2 — Penyelarasan Periode (`6 Des–5 Jan = Des 2026`), Rumus Ekstra Meal Fleksibel & Fitur `Lewat Hari`**:
     - Perbarui `ops-settings-logic.js`, `attendance-logic.js`, `ops-settings-views.js`, `ops-core.js`, dan `ops-staff-views.js`.
  3. **Segment 3 — Format Tanggal Global `dd-mm-yyyy`, Clean UI, Tes & Verifikasi Build**:
     - Pasang pemilih & tampilan tanggal `dd-mm-yyyy` konsisten di `common.js`, `workspace.css`, dan semua view; bersihkan teks panduan tidak perlu; perbarui `tests/*.mjs`; tulis progress final di `PROGRESS.md`; jalankan `stamp-version.mjs` 2×, `npm run build`, `compile_applet` + `lint_applet`, dan verifikasi live server port `3000`.

### Segment 1: Performance Appraisal Overhaul & Optimasi Ekstrem
- [x] **Sub-Segment 1.1 (`assets/js/pa-xlsx-client.js`, `assets/js/pa-logic.js`, `scripts/pa-xlsx-exporter.mjs`)**:
  - Membuat generator XLSX client-side murni (`pa-xlsx-client.js`) yang mengambil `./Master Form PA/Form (2).xlsx` via `GET`, mempertahankan 100% style/border/merge sheet `Baru` (`$B$2:$X$63`), dan menghasilkan single maupun batch multi-sheet workbook langsung di browser (menghilangkan error `HTTP 405`).
  - Menambahkan `toProperCaseName()`, `PA_DEFAULT_HRD_REVIEWER = 'Diana Anita Sari'`, `normalizePaEvaluatorMappings()`, serta `resolveEvaluatorNamesForEmployee()` di `pa-logic.js` dan `pa-xlsx-exporter.mjs`, dengan penilai kosong tetap kosong jika belum dipetakan.
  - Menyelaraskan agregasi absensi Desember pada `aggregateOneYearAttendanceForEmployee()` menggunakan `getStaffPayrollPeriodWindow('${year}-12')`.
- [x] **Sub-Segment 1.2 (`assets/js/views/ops-core.js`, `assets/js/views/ops-settings-views.js`)**:
  - Menambahkan `loadPaEvaluatorMappings()` dan `savePaEvaluatorMappings()` ber-cache di `ops-core.js`.
  - Menambahkan tabel pemetaan manual `Penilai I (Atasan Langsung)` & `Penilai II (1 Tingkat Diatas)` per departemen maupun pengecualian per karyawan (huruf Proper Case) pada Settings Tab 7 (`Portal /PA & Penilai`).
  - Menambahkan field konfigurasi anchor Ekstra Meal (`Senin–Jumat 17:00`, `Sabtu 15:00`) dan tarif 4 lapis (`6.000 / 6.000 / 8.000 / 10.000`) pada Settings Tab 1.
- [x] **Sub-Segment 1.3 (`assets/js/views/ops-pa-views.js`, `assets/js/pa-portal.js`, `assets/css/pa.css`, `assets/css/workspace.css`)**:
  - Mengubah `Staff >> Performance Appraisal` menjadi 2 kartu pemilih (`.drv-report-cards`): kartu default **`PA Conclusion`** (tabel ringkasan lengkap `Nama`, `NIK`, `A1`–`A6`, `Total Poin`, `Penilai I`, `Penilai II`, `Status`, `Aksi`) dan kartu **`Penyesuaian Manual`** (editor + live preview Master Form PA).
  - Menghapus baris `Sumber absen 1 thn: ...`, tombol `#paRecalcDisciplineBtn`, dan `.pa-hr-notes-row` (`Catatan Pimpinan (/PA)` & `Catatan Evaluasi HRD / GA`). Kalkulasi total & Aspek 6 berjalan otomatis.
  - Mengoptimalkan load PA dengan mengganti `domain: 'attendance'` ke `domain: 'settings'` (di live mode) + periode Des penuh via RPC `mode: 'report'`.
  - Memperbarui `/PA` (`pa-portal.js` & `pa.css`): mengubah seluruh skor ke **`/ 100`** (memasukkan nilai Aspek 6 read-only), menghapus `#pa-evaluator-notes`, serta memelihara Proper Case dan pemetaan penilai.



### Segment 2: Penyelarasan Periode (`6 Des–5 Jan = Des 2026`), Rumus Ekstra Meal Fleksibel & Fitur `Lewat Hari`
- [x] **Sub-Segment 2.1 (`assets/js/ops-settings-logic.js`)**:
  - Menambahkan parameter fleksibel `ekstraMealWeekdayStartTime` (`'17:00'`), `ekstraMealSaturdayStartTime` (`'15:00'`), `ekstraMealFirst2hAmount` (`6000`), `ekstraMealSecond2hAmount` (`6000`), `ekstraMealThird2hAmount` (`8000`), dan `ekstraMealNext2hAmount` (`10000`) pada `DEFAULT_OPS_SETTINGS.attendance` beserta migrasi aman untuk setting tersimpan versi lama.
  - Memperbarui `calculateEkstraMeal()` dan `calculateEkstraMealUnits()` dengan rumus 4 lapis fleksibel (`6.000 / +6.000 / +8.000 / +10.000` dan `+10.000` setiap `+2 jam` berikutnya).
- [x] **Sub-Segment 2.2 (`assets/js/attendance-logic.js`)**:
  - Menyelaraskan `getStaffPayrollPeriodWindow()` dan `getStaffPayrollPeriodKeyForDate()` sehingga periode `6 Des YYYY – 5 Jan (YYYY+1)` teridentifikasi sebagai **Desember `YYYY` (`YYYY-12`)**, seragam dengan HRMS pada semua modul bulanan karyawan.
  - Memperbarui `computeStaffDayOvertimeHours()`, `evaluateStaffDepartureStatus()`, `resolveStaffDayMealEligibility()`, `processStaffAttendancePeriod()`, dan `processStaffMealAllowanceReport()` untuk mendukung jangkar Ekstra Meal Senin–Jumat (`17:00`) vs Sabtu (`15:00`) serta transaksi **`Lewat Hari` (`[LEWAT_HARI]`)**.
- [x] **Sub-Segment 2.3 (`assets/js/views/ops-core.js` & `assets/js/views/ops-staff-views.js`)**:
  - Menambahkan `LEWAT_HARI_TAG`, `loadLewatHariReviewsMap()`, `fetchNextDayMorningPunchMap()`, dan rekalkulasi sisi client pada `hydrateStaffComputedRpcPayload()` + `hydrateStaffMealRpcPayload()` agar rumus 4 lapis Ekstra Meal dan penyesuaian `[LEWAT_HARI]` tetap akurat 100% di atas RPC backend read-only.
  - Menambahkan opsi paling bawah **`Lewat Hari (Transaksi Hari Ini)`** (`LEWAT_HARI`) di dropdown `.ops-rev-code` pada *Staff Attendance Management*; otomatis memunculkan jam tap pulang pagi hari berikutnya (`work_date + 1`) atau membuka input manual bila kosong, lalu menyimpannya sebagai transaksi hari bersangkutan (`'H'`/`'T'` + tag `[LEWAT_HARI]`).

### Segment 3: Format Tanggal Global `dd-mm-yyyy`, Clean UI, Tes & Verifikasi Build
- [x] **Sub-Segment 3.1 (`assets/js/common.js`, `assets/css/app.css`, `assets/css/workspace.css`, `assets/js/views/ops-driver-views.js`, `assets/js/views/ops-staff-views.js`, `assets/js/driver-reports.js`)**:
  - Menambahkan `formatDmyTyping()`, `parseDmyToIso()`, dan `enhanceDmyDateInputs()` di `common.js` beserta `MutationObserver` global sehingga seluruh input `<input type="date">` di Workspace, modal, dan form kandidat tampil serta menerima input dalam format `dd-mm-yyyy`, tetap sinkron penuh dengan `.value` ISO di balik layar dan tombol kalender native.
  - Menambahkan styling `.dmy-date-wrap` / `.dmy-date-display` / `.dmy-date-cal-btn` pada `app.css` & `workspace.css`.
  - Menyelaraskan tooltip sel absensi Staff, pesan jadwal driver, dan tanggal tanda tangan laporan ke format `dd-mm-yyyy`.
- [x] **Sub-Segment 3.2 (Audit Clean UI, Regresi Tes, Stamping & Build)**:
  - Memverifikasi ketiadaan teks panduan berlebih di `/PA`, *Staff >> Performance Appraisal*, *Staff Attendance Management*, maupun tab *System & Settings*.
  - Memperbarui ekspektasi periode Desember (`2026-12` = `2026-12-06..2027-01-05`) dan Ekstra Meal 4 lapis (`6.000/6.000/8.000/10.000`, Senin–Jumat `17:00`, Sabtu `15:00`) di `tests/ops-logic.test.mjs`, `tests/perf-arch.test.mjs`, serta menambah pengujian komprehensif Phase 36 di `tests/pa-logic.test.mjs` dan `tests/perf-arch.test.mjs` (`93/93` lulus pada `ops-logic` + `pa-logic` + `perf-arch`).
  - Memastikan zero kebocoran token/password Supabase di seluruh repositori dan backend `osjikdsebniwnzancsjl` tetap utuh 100% read-only.


---

## Phase 37: PA Clean UI (Hapus KPI & Sub-judul Kartu), Optimasi Ekstrem Editor/Tab Switching & Penyelarasan Backend SQL (`v32`)

### Segment 0: Hasil Reading, Analisa & Plan Eksekusi
- [x] **Sub-Segment 0.1 (Analisa UI Performance Appraisal & Bottleneck Editor / Pindah Kartu)**:
  - **Audit UI (`assets/js/views/ops-pa-views.js`)**:
    - Masih merender strip 4 kartu KPI `.ops-kpi-4` (`Karyawan Aktif`, `Dari Pimpinan (/PA)`, `Final HR`, `Bulan HRMS Jan–Nov`) dan sub-judul `.drv-report-card-meta` pada 2 kartu pemilih (`RINGKASAN / PA Conclusion` dan `EDITOR & PREVIEW / Penyesuaian Manual`).
    - Penyesuaian yang diminta: hapus seluruh strip KPI `.ops-kpi-4`, hapus sub-judul yang tidak perlu (`.drv-report-card-meta`), dan rapikan judul kartu menjadi **`Ringkasan` / `PA Conclusion`** serta **`Editor` / `Penyesuaian Manual`**.
  - **Audit Bottleneck Berat Saat Memakai & Berpindah ke Editor**:
    1. **Re-fetch & Full DOM Rebuild pada Setiap Klik (`ops-pa-views.js`)**: Setiap perpindahan kartu `PA Conclusion` ↔ `Penyesuaian Manual`, klik tombol `Edit`, pergantian filter, maupun ketik pencarian selalu memanggil ulang `renderStaffPerformanceAppraisalView(host, ctx)` dari nol — memicu query berpaginasi `staff_attendance_monthly_recaps` (1.862 baris dalam 2 request), `performance_appraisals` (171 baris), `get_staff_attendance_computed_rpc` bulan Desember, serta iterasi linear `171 × 1.862 = 318.402` langkah di `aggregateOneYearAttendanceForEmployee()`.
    2. **DOM Teardown & MutationObserver Thrashing (`common.js`)**: Mengganti `host.innerHTML` memicu pemindaian ulang `initExcelTableFilters()` (171 baris × 15 kolom) dan `enhanceDmyDateInputs()` di setiap perpindahan kartu.
    3. **Synchronous Layout Thrashing per Keystroke (`bindPaDetailEvents`)**: Setiap ketikan pada input Editor langsung menjalankan `collectPaDraftFromDetailPane()` + `buildPaRecordSummary()` dan menimpa `#paMasterPreviewHost.innerHTML = buildMasterPaSheetHtml(...)` (~25 KB tabel bersarang) secara sinkron di thread utama.
  - **Audit Backend (`database/migrations/20261223_hrga_v27_attendance_upload_update_diff.sql` + DB Live)**:
    - `get_staff_attendance_computed_rpc` dan `get_staff_meal_report_rpc` versi `v27` di Supabase masih memakai 3 lapis Ekstra Meal (`6.000 / 8.000 / 10.000`), anchor Sabtu mengikuti akhir jam kerja (`12:00`), dan belum mengenali flag `[LEWAT_HARI]` pada `staff_attendance_reviews` sehingga klien masih perlu mengoreksi ulang di JS.
    - Di `portal_settings` live, setting tersimpan belum memiliki kunci `ekstraMealThird2hAmount`, sehingga fungsi SQL `v32` harus melakukan migrasi otomatis aman (`6.000 / 6.000 / 8.000 / 10.000`) ketika field tier ke-3 belum tersimpan.
    - Penambahan `get_pa_workspace_bundle_rpc(p_year integer)` akan memangkas 4+ query PA menjadi **1 RPC tunggal (~30ms)**.
- [x] **Sub-Segment 0.2 (Plan Eksekusi Phase 37)**:
  1. **Segment 1 — Optimasi Ekstrem `pa-logic.js`, `ops-core.js`, `ops-pa-views.js` & Clean UI PA**:
     - Pra-indeks `monthlyRecaps` dengan `Map<norm_nik, row[]>` di `pa-logic.js` ($O(N)$ vs $O(E \times R)$).
     - Tambah cache TTL + invalidasi untuk `loadMonthlyAttendanceRecaps()` & `loadPerformanceAppraisals()` serta `loadPaWorkspaceBundle()` di `ops-core.js`.
     - Rombak `ops-pa-views.js`: hapus `.ops-kpi-4` & `.drv-report-card-meta`; pakai shell DOM persisten (toggle `.hidden` antar panel `PA Conclusion` & `Editor / Penyesuaian Manual` dalam `< 1ms` tanpa re-fetch / rebuild tabel); lazy-render daftar & panel Editor, update baris inkremental saat simpan, dan debounce `120ms` + `requestAnimationFrame` untuk `#paMasterPreviewHost` agar pengetikan di Editor mulus 60fps.
  2. **Segment 2 — Migrasi Backend SQL `v32` (`20261228_hrga_v32_ekstra_4tier_lewat_hari_pa_fast.sql`) & Deploy Live**:
     - Sinkronkan `get_staff_attendance_computed_rpc` & `get_staff_meal_report_rpc` dengan Ekstra Meal 4 lapis fleksibel (Senin–Jumat `17:00`, Sabtu `15:00`, `6k/6k/8k/10k`), penanganan `[LEWAT_HARI]`, serta tambahkan `get_pa_workspace_bundle_rpc(p_year)`.
     - Deploy ke proyek Supabase `osjikdsebniwnzancsjl` (tanpa menyimpan token/kredensial di file repositori) dan verifikasi fungsinya.
  3. **Segment 3 — Pengujian, Update Progress, Stamp Version, Build & Verifikasi Akhir**:
     - Tambahkan tes regresi Phase 37 di `tests/pa-logic.test.mjs` & `tests/perf-arch.test.mjs`, lengkapi `PROGRESS.md`, jalankan seluruh tes, double-stamp `version.json`, `npm run build`, `compile_applet` + `lint_applet`, dan cek port `3000`.

### Segment 1: PA Clean UI (Hapus KPI & Sub-judul Kartu) & Optimasi Ekstrem Editor/Switching
- [x] **Sub-Segment 1.1 (Clean UI Kartu Switcher & Penghapusan KPI Strip — `assets/js/views/ops-pa-views.js`)**:
  - Menghapus seluruh strip 4 KPI (`.ops-kpi-4`: Karyawan Aktif, Dari Pimpinan (/PA), Final HR, Bulan HRMS Jan–Nov).
  - Menghapus seluruh `.drv-report-card-meta` pada kartu pemilih PA dan merapikan label menjadi **`Ringkasan` / `PA Conclusion`** serta **`Editor` / `Penyesuaian Manual`**.
- [x] **Sub-Segment 1.2 (Indeks $O(R)$ & Cache/Bundle Single-RPC — `assets/js/pa-logic.js`, `assets/js/views/ops-core.js`)**:
  - Menambah `indexMonthlyRecapsByNik()` pada `pa-logic.js` sehingga agregasi 1 tahun absensi (171 karyawan × 1.862 baris) turun dari ~318.402 iterasi menjadi ~$O(R)$.
  - Menambah TTL cache & inflight deduplication (terkunci aman per referensi `ctx.supabase` + tahun) untuk `loadMonthlyAttendanceRecaps()` dan `loadPerformanceAppraisals()` beserta invalidasi otomatis di `saveMonthlyAttendanceRecaps()`, `savePerformanceAppraisal()`, `savePaEvaluatorMappings()`, dan `invalidatePaWorkspaceCaches()`.
  - Menambah `loadPaWorkspaceBundle()` dengan fast path `get_pa_workspace_bundle_rpc(p_year)` serta melewati `loadLewatHariReviewsMap()` saat payload `get_staff_attendance_computed_rpc` / `get_staff_meal_report_rpc` sudah bertanda `version === 'v32'`.
- [x] **Sub-Segment 1.3 (Shell DOM Persisten, Delegated Events, Debounced Preview & CSS Containment — `assets/js/views/ops-pa-views.js`, `assets/css/workspace.css`)**:
  - Mengganti full re-render HTML menjadi controller persisten `#paWorkspaceRoot`: perpindahan `PA Conclusion` ↔ `Penyesuaian Manual` dan klik `Edit` kini hanya menukar kelas `.hidden` + *lazy mount* (< 1 ms, tanpa fetch jaringan dan tanpa bongkar-pasang tabel 171 baris).
  - Menandai `#paConclusionSection`, `#paManualSection`, dan `.pa-conclusion-table` dengan `data-no-filter="true"` & `data-no-dmy-wrap="true"` untuk menghindari *thrashing* `MutationObserver`, serta memasang `content-visibility: auto` pada baris roster/conclusion dan `contain: layout style` pada `.pa-master-wrap`.
  - Mendebounce pembaruan `#paMasterPreviewHost` (150ms + `requestAnimationFrame`) sambil memperbarui kalkulasi `aspect_6`, `total_score`, dan `step_plus` secara sinkron (< 0.1ms per ketikan), serta mem-flush sinkron sebelum Simpan / Print / Export Excel dan memperbarui baris roster secara inkremental setelah simpan.

### Segment 2: Penyelarasan Backend SQL `v32` (`osjikdsebniwnzancsjl`)
- [x] **Sub-Segment 2.1 (Migrasi SQL `v32` & Deploy Live — `database/migrations/20261228_hrga_v32_ekstra_4tier_lewat_hari_pa_fast.sql`)**:
  - Memperbarui `get_staff_attendance_computed_rpc` & `get_staff_meal_report_rpc` agar 100% sinkron dengan Ekstra Meal 4 lapis fleksibel (`ekstraMealFirst2hAmount` / `Second` / `Third` / `Next` beserta guard legacy 3-lapis `6k/6k/8k/10k` dan anchor Senin–Jumat `17:00` / Sabtu `15:00`) serta penanganan overnight `[LEWAT_HARI]` (`eff_out_sec`, `eff_meal_out_sec`, pembatalan penalti PA & potongan makan).
  - Menambahkan RPC `get_pa_workspace_bundle_rpc(p_year)` dengan guard `is_portal_admin()`, scoped `can_access_pa_record()`, pembacaan `pa_evaluator_mappings_v1`, `staff_attendance_monthly_recaps`, `performance_appraisals`, serta rekap Desember (`cutoffStartDay`–`cutoffEndDay`) dalam satu panggilan server.
  - Berhasil dideploy ke proyek Supabase `osjikdsebniwnzancsjl` (HTTP 201) dan diverifikasi via smoke test live (`att_ver: v32`, `meal_ver: v32`, `pa_ver: v32`, `1862` baris recap, `171` record PA, `162` ringkasan Desember).

### Segment 3: Pengujian Regresi, Build & Verifikasi Akhir
- [x] **Sub-Segment 3.1 (Tes Regresi Phase 37, Double-Stamp & Build Verification)**:
  - Menambahkan unit & architectural tests Phase 37 di `tests/pa-logic.test.mjs` dan `tests/perf-arch.test.mjs`.
  - Menjalankan `node --test tests/ops-logic.test.mjs tests/pa-logic.test.mjs tests/perf-arch.test.mjs`, double-stamp `version.json`, `npm run build`, `compile_applet`, `lint_applet`, dan pengecekan server port `3000`.


---

## Phase 38: Perbaikan `formatDmyFast` & `Recruitment Settings`, Kolom `H / POT / Total` Report Staff, Audit Ekstra Meal & PA + Master Excel Dinamis, Menu `Employee Asistance`, & Optimasi Ringan

### Segment 0: Hasil Reading, Audit Database Live & Plan Eksekusi
- [x] **Sub-Segment 0.1 (Hasil Reading Kode & Audit Live Supabase)**:
  1. **Bug `formatDmyFast is not defined`**:
     - `dmyCache` dan `formatDmyFast` didefinisikan secara lokal di dalam `renderStaffManagementView()` (`assets/js/views/ops-staff-views.js:141-150`), lalu dipanggil di luar scope pada `renderStaffReportsView()` (`assets/js/views/ops-staff-views.js:1773`). Perbaikan: naikkan `dmyCache` + `formatDmyFast()` ke scope modul `ops-staff-views.js`.
  2. **Audit Phase 37**:
     - Terkonfirmasi selesai di kode dan database live (`ops-pa-views.js` persisten `#paWorkspaceRoot`, debounce preview 150ms, tanpa `.ops-kpi-4` / `.drv-report-card-meta`, indeks $O(R)$ `indexMonthlyRecapsByNik` di `pa-logic.js`, RPC `get_pa_workspace_bundle_rpc` `v32` aktif di live DB, 22/22 `tests/perf-arch.test.mjs` lulus).
  3. **Kolom Akhir Report Absensi Staff (`H`, `POT`, `Total`)**:
     - `ops-settings-logic.js` sudah memiliki `holidayCreditWeight: 0.5` dan `includeHInReportTotals`, namun belum ada grup kolom akhir `H`, `POT` (`L × pengali`, default `0.5`), dan `Total` (`H + POT`) yang fleksibel diatur (toggle tampil/sembunyi & pengali `POT`) di System Settings.
  4. **Konfirmasi Ekstra Meal & PA (`P. Gaji`, `Disiplin`, 3 Kategori Bobot, Master Excel)**:
     - **Ekstra Meal**: `attendance-logic.js`, `ops-settings-logic.js`, dan SQL `v32` selaras 4 lapis: Senin–Jumat mulai `17:00`, Sabtu mulai `15:00`, hari libur/Minggu/`OFF` tidak dihitung; min `2` jam (`+6.000` / `+6.000` / `+8.000` / `+10.000` per 2 jam) termasuk flag `[LEWAT_HARI]` (`check_out` pagi hari berikutnya).
     - **`P. Gaji` & `Disiplin` (`aspect_6`)**: Di `pa-logic.js` & SQL `v32`, kolom `P. Gaji` pada Master PA terisi dari kode absensi **`I` (`Ijin tidak masuk kerja` / potong gaji)** dari rekap Jan–Nov (`staff_attendance_monthly_recaps.i_days`) + periode Des. Skor `Disiplin` dihitung otomatis dari rekap 1 tahun + `warnings` (`TgrnTertulis`, `SP1`–`SP3`) dengan normalisasi 12 bulan. Master `Form (2).xlsx` memakai 3 jangkar kategori (`Kurang`, `Cukup`, `Baik`) dengan pita transisi (`(+)`), namun `pa-xlsx-client.js` & `pa-xlsx-exporter.mjs` sebelumnya men-hardcode style ID (`s="96"`, `fontId="9"`), path `sheet2.xml`, merge statis, serta `force-cache` sehingga perubahan format pada `Master Form PA/Form (2).xlsx` tidak otomatis terbaca/terbawa.
  5. **Bug `STAGE2_SECTION_META is not defined` (Recruitment Settings)**:
     - `assets/js/views/admin-recruitment-settings.js` sudah dipisah untuk semua 5 tab Recruitment Settings, tetapi `admin.js:7113` masih mengeksekusi salinan fungsi lama `renderRecruitmentSettings` (~1.640 baris duplikat) yang kehilangan import `STAGE2_SECTION_META`. Mengalihkan `renderRecruitmentSettings()` ke lazy-loader `loadAdminRecruitmentSettingsModule()` dan menghapus kode duplikat lama memulihkan Recruitment Settings sekaligus meringankan `admin.js` (~68 KB lebih ringan).
  6. **Audit Database untuk Menu Baru `Employee Asistance`**:
     - Pemeriksaan live pada `staff_attendance_reviews` + `attendance_raw_events` serta `staff_attendance_monthly_recaps` (`s_days >= 3` ada `51` baris Jan–Nov, Des ada kasus `S` & `A`). Tabel baru `employee_assistance_records` + RPC `get_employee_assistance_bundle_rpc` akan memindai `S >= 3 hari` dan `A >= 1 hari`, mendukung input manual maupun sinkronisasi otomatis tanpa menimpa tindak lanjut/feedback/keterangan, serta mendukung tindak lanjut multipel (`Engagement`, `Teguran Lisan`, `Surat Peringatan` + tanggal).
- [x] **Sub-Segment 0.2 (Plan Eksekusi Phase 38)**:
  1. **Segment 1 — Perbaikan Cepat Bug & Ringan (`formatDmyFast` + `Recruitment Settings`)**:
     - Pindahkan `dmyCache` / `formatDmyFast` ke top-level `ops-staff-views.js`.
     - Delegasikan `renderRecruitmentSettings()` di `admin.js` ke `loadAdminRecruitmentSettingsModule()`, hapus duplikat lama (~68 KB lebih ringan).
  2. **Segment 2 — Kolom Akhir Report Absensi Staff (`H`, `POT`, `Total`) Fleksibel**:
     - Tambah parameter fleksibel di `ops-settings-logic.js` + UI `ops-settings-views.js` (`Tampilkan H`, `Tampilkan POT`, `Tampilkan Total`, `Pengali POT per L` default `0.5`).
     - Terapkan pada `ops-staff-views.js` (layar, Print/PDF, & Export Excel, baik periode aktif maupun rekap historis HRMS).
  3. **Segment 3 — Penyelarasan PA & Master Excel Dinamis (`Master Form PA/Form (2).xlsx`)**:
     - Rapikan redaksi minor rubrik PA pada `pa-logic.js`.
     - Ubah `pa-xlsx-client.js` & `scripts/pa-xlsx-exporter.mjs` agar dinamis membaca sheet aktif & `Print_Area` dari `xl/workbook.xml`, mengkloning style sel milik user dari `xl/styles.xml` (tanpa menimpa font/warna/border master), membuat tag `<c>` yang kosong bila diperlukan (mis. `D6`), menghindari bentrok merge, dan mem-bypass cache browser (`cache: 'no-store'`).
  4. **Segment 4 — Menu Baru Attendance Suite: `Employee Asistance`**:
     - Migrasi Supabase `v33` (`employee_assistance_records`, RLS `is_portal_admin()`, `get_employee_assistance_bundle_rpc`), modul logika murni `assets/js/assistance-logic.js`, view lazy `assets/js/views/ops-assistance-views.js`, navigasi sidebar `index.html` + `workspace-logic.js` + `admin.js` (UI bersih tanpa panduan berlebih).
  5. **Segment 5 — Optimasi Ringan, Unit Test, Version Stamp, Compile, Lint & Verifikasi Live Server**:
     - Tambah uji unit & arsitektur di `tests/`, perbarui `PROGRESS.md`, jalankan `stamp-version.mjs`, tes lengkap, `compile_applet` + `lint_applet`, dan cek live port `3000`.

### Segment 1: Perbaikan Bug `formatDmyFast` & Pemulihan `Recruitment Settings`
- [x] **Sub-Segment 1.1 (`formatDmyFast` Scope Hoisting)**:
  - Menaikkan `dmyCache` dan `formatDmyFast(iso)` ke scope atas modul `assets/js/views/ops-staff-views.js` dan menghapus duplikasi lokal di `renderStaffManagementView()` sehingga `renderStaffReportsView()` tidak lagi melempar `ReferenceError: formatDmyFast is not defined`.
- [x] **Sub-Segment 1.2 (Pemulihan `Recruitment Settings` & Pemangkasan `admin.js`)**:
  - Memverifikasi seluruh `29` properti `ctx` yang digunakan oleh `assets/js/views/admin-recruitment-settings.js` dan `assets/js/views/admin-recruit-vacancies.js`.
  - Mengganti fungsi duplikat lama `renderRecruitmentSettings` (~1.600 baris yang kehilangan `STAGE2_SECTION_META`) di `assets/js/admin.js` dengan delegasi lazy-load ke `loadAdminRecruitmentSettingsModule()` (memulihkan seluruh 5 tab Recruitment Settings sekaligus meringankan `admin.js` ~68 KB).

### Segment 2: Kolom Akhir Report Absensi Staff (`H`, `POT`, `Total`) Fleksibel
- [x] **Sub-Segment 2.1 (Pengaturan Fleksibel di `ops-settings-logic.js` & `ops-settings-views.js`)**:
  - Menambahkan parameter `reportSummaryShowH` (default `true`), `reportSummaryShowPot` (default `true`), `reportSummaryShowTotal` (default `true`), dan `reportPotMultiplier` (default `0.5`) di `DEFAULT_OPS_SETTINGS.attendance` & `normalizeOpsSettings()`.
  - Menambahkan fungsi `resolveStaffReportSummaryColumns`, `computeStaffReportSummaryMetrics`, dan `formatReportMetricNumber` (`H = Hadir`, `POT = L × pengali`, `Total = H + POT`).
  - Menambahkan input pengali POT dan checkbox toggle `H` / `POT` / `Total` pada Tab 1 System Settings & menyimpan via `#ops-set-save`.
- [x] **Sub-Segment 2.2 (Integrasi Kolom Akhir Report Absensi Staff `ops-staff-views.js` & `workspace.css`)**:
  - Menampilkan kolom paling kanan `H`, `POT`, `Total` secara fleksibel (sesuai pengaturan Settings) pada `Report Absensi Staff` periode aktif maupun rekap historis HRMS, termasuk baris grand total `tfoot`, Cetak/PDF, dan Export Excel (`.xlsx`), beserta styling pemisah halus `.stf-summary-end-th/.stf-summary-end-td`.

### Segment 3: Konfirmasi & Penyelarasan PA + Master Excel Dinamis (`Master Form PA/Form (2).xlsx`)
- [x] **Sub-Segment 3.1 (Penyelarasan Redaksi Rubrik PA `pa-logic.js`)**:
  - Merapikan typo redaksi deskripsi Excel pada rubrik `Disiplin` (`3xi` -> `3x`, `maksimal 2x atau lebih` -> `maksimal 2x`) tanpa mengubah formula bobot atau batas 3 kategori (`Kurang`, `Cukup`, `Baik` + pita transisi `(+)`).
- [x] **Sub-Segment 3.2 (Dinamisasi Exporter Master Form PA di `pa-xlsx-client.js` & `scripts/pa-xlsx-exporter.mjs`)**:
  - Menambahkan `resolveTargetWorksheetMeta()` untuk membaca `xl/workbook.xml` + `xl/_rels/workbook.xml.rels` secara dinamis (memilih sheet aktif `Baru` / non-hidden pertama & mengekstrak `_xlnm.Print_Area` aktif).
  - Menambahkan `createStyleContext()` & `ensureCentered()` agar sel skor/peringatan/absensi mengkloning style `<xf>` asli milik Master (`fontId`, `fillId`, `borderId`, `numFmtId`, `wrapText`) dari `xl/styles.xml` — sehingga perubahan warna, font, ukuran, atau border pada `Master Form PA/Form (2).xlsx` otomatis terbawa saat ekspor.
  - Memperbaiki `ensureMergesInSheetXml()` dengan deteksi overlap (`rangesOverlap`), memperbaiki `setCellValueInSheetXml()` agar menyisipkan sel `<c r="...">` baru ke dalam `<row>` jika sebelumnya kosong, serta menggunakan `fetch(..., { cache: 'no-store' })` anti-cache pada `pa-xlsx-client.js`.
  - Terverifikasi 11/11 uji `tests/pa-logic.test.mjs` lulus beserta smoke test workbook tunggal & batch.

### Segment 4: Menu Baru Attendance Suite — `Employee Asistance`
- [x] **Sub-Segment 4.1 (Audit Tabel Live & Migrasi SQL `v33` + Deploy Supabase)**:
  - Memeriksa kolom aktual tabel `staff_attendance_reviews` (`final_code`, `auto_code`, `employee_no`), `employees` (`is_active`, `employment_status`), dan `staff_attendance_monthly_recaps`.
  - Membuat `database/migrations/20261229_hrga_v33_employee_assistance.sql`: tabel `public.employee_assistance_records`, indeks unik `(norm_nik, period_key, trigger_code)` untuk sinkronisasi otomatis tanpa menimpa tindak lanjut/feedback/keterangan, kebijakan RLS `is_portal_admin()`, dan RPC `get_employee_assistance_bundle_rpc(p_start_date, p_end_date)`.
  - Mendeploy `v33` ke Supabase live & memverifikasi eksekusi RPC sebagai sesi admin (`171` karyawan aktif, kandidat otomatis `A >= 1 hari` terdeteksi akurat).
- [x] **Sub-Segment 4.2 (Modul Logika & View `Employee Asistance` + Navigasi)**:
  - Membuat modul logika murni `assets/js/assistance-logic.js` (`ASSISTANCE_FOLLOW_UP_TYPES`: `Engagement`, `Teguran Lisan`, `Surat Peringatan`; deteksi `S >= 3` & `A >= 1`; merge otomatis + manual tanpa menimpa tindak lanjut/feedback/keterangan; dukungan multipel tindak lanjut + tanggal; `buildAssistanceExportAoa`).
  - Membuat view lazy `assets/js/views/ops-assistance-views.js` beserta styling `.ast-*` di `assets/css/workspace.css` dengan kolom tepat: `No`, `Nama`, `NIK`, `Jenis Alert`, `Jenis Tindak lanjut / tanggal`, `Feed back / tanggal`, `Keterangan` (UI bersih tanpa panduan berlebih).
  - Memasang navigasi `Employee Asistance` di `index.html`, `assets/js/workspace-logic.js`, `assets/js/admin.js`, dan `tests/perf-arch.test.mjs` tanpa menambah ekspor `ops-views.js`. Verifikasi sementara `95/95` tes lulus.

### Segment 5: Optimasi Ringan, Tes Regresi Phase 38, Version Stamp & Verifikasi Live
- [x] **Sub-Segment 5.1 (Tes Regresi Phase 38, Double-Stamp & Build Verification)**:
  - Menambahkan unit & architectural tests Phase 38 pada `tests/ops-logic.test.mjs`, `tests/pa-logic.test.mjs`, dan `tests/perf-arch.test.mjs` (`99/99` tes lulus).
  - Menjalankan audit ringan/AR (`ops-views.js` tetap `< 8 KB` / `35` ekspor, `admin.js` terpangkas menjadi `~372 KB`, lazy module `ops-assistance-views.js`, nol secret token bocor).
  - Menjalankan double-stamp `node scripts/stamp-version.mjs` (`20261124-hrga-workspace-22-9ff77a83ba`), `npm run build`, `compile_applet` + `lint_applet`, dan pengecekan server port `3000`.

