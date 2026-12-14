import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { read, utils } from '../node_modules/xlsx/xlsx.mjs';
import { computeDisc, ageFromDate } from '../assets/js/disc-engine.js';
import {
  TEMPLATE_URL,
  DEFAULT_MASTER_REVISION,
  REHOLZ_TEMPLATE_URL,
  REHOLZ_MASTER_REVISION
} from '../assets/js/config.js';

function readOpsBundleText() {
  return [
    'assets/js/views/ops-att-views.js',
    'assets/js/views/ops-staff-views.js',
    'assets/js/views/ops-driver-views.js',
    'assets/js/views/ops-stationery-views.js',
    'assets/js/views/ops-settings-views.js',
    'assets/js/views/ops-core.js',
    'assets/js/ops-views.js'
  ].map(rel => fs.readFileSync(rel, 'utf8')).join('\n');
}

function readAdminBundleText() {
  return [
    'assets/js/admin.js',
    'assets/js/views/admin-contract-settings.js',
    'assets/js/views/admin-system-import.js',
    'assets/js/views/admin-recruit-vacancies.js',
    'assets/js/views/admin-recruitment-settings.js'
  ].map(rel => fs.readFileSync(rel, 'utf8')).join('\n');
}

test('config defines distinct Mitra and ReHolz print masters', () => {
  assert.equal(TEMPLATE_URL, './templates/application-master.html');
  assert.equal(REHOLZ_TEMPLATE_URL, './templates/application-master-reholz.html');
  assert.ok(DEFAULT_MASTER_REVISION.includes('mbm'));
  assert.ok(REHOLZ_MASTER_REVISION.includes('reholz'));
});

test('Mitra and ReHolz application masters maintain 100% form field parity', () => {
  const mitraHtml = fs.readFileSync('templates/application-master.html', 'utf8');
  const reholzHtml = fs.readFileSync('templates/application-master-reholz.html', 'utf8');

  const extractNames = (html) => {
    const formMatch = html.match(/<form[^>]*id="applicationForm"[\s\S]*?<\/form>/i);
    assert.ok(formMatch, 'applicationForm must exist');
    return new Set([...formMatch[0].matchAll(/\bname="([^"]+)"/g)].map(m => m[1]));
  };

  const mitraNames = extractNames(mitraHtml);
  const reholzNames = extractNames(reholzHtml);

  assert.equal(mitraNames.size, reholzNames.size);
  assert.deepEqual([...mitraNames].filter(n => !reholzNames.has(n)), []);
  assert.deepEqual([...reholzNames].filter(n => !mitraNames.has(n)), []);
  assert.ok(mitraNames.has('saudara4_nama'));
  assert.ok(mitraNames.has('nama_terang'));
  assert.ok(mitraNames.has('setuju'));
});

test('computeDisc computes g1, g2, g3, pola, and dominant factor from 24 answers', () => {
  const answers = Array.from({ length: 24 }, (_, idx) => ({
    most: idx % 4,
    least: (idx + 2) % 4
  }));
  const result = computeDisc(answers);
  assert.equal(result.g1.length, 4);
  assert.equal(result.g2.length, 4);
  assert.equal(result.g3.length, 4);
  assert.equal(result.pola.length, 3);
  assert.ok(['D', 'I', 'S', 'C'].includes(result.hurufDominan));
  assert.ok(result.detail?.judul);
});

test('computeDisc rejects malformed or incomplete answers', () => {
  assert.throws(() => computeDisc([]), /24 jawaban/);
  assert.throws(() => computeDisc(Array.from({ length: 24 }, () => ({ most: 1, least: 1 }))), /tidak valid/);
});

test('ageFromDate handles valid and invalid dates safely', () => {
  assert.equal(ageFromDate(''), '');
  assert.equal(ageFromDate('not-a-date'), '');
  const age = ageFromDate('1996-08-15');
  assert.ok(typeof age === 'number' && age >= 25 && age < 60);
});

test('Mitra and ReHolz masters isolate mobile query to screen and support robust print sizing', () => {
  const mitraHtml = fs.readFileSync('templates/application-master.html', 'utf8');
  const reholzHtml = fs.readFileSync('templates/application-master-reholz.html', 'utf8');
  const printJs = fs.readFileSync('assets/js/print.js', 'utf8');

  assert.match(mitraHtml, new RegExp(`name="form-master-revision"\\s+content="${DEFAULT_MASTER_REVISION}"`));
  assert.match(reholzHtml, new RegExp(`name="form-master-revision"\\s+content="${REHOLZ_MASTER_REVISION}"`));

  for (const [label, html] of [['Mitra', mitraHtml], ['ReHolz', reholzHtml]]) {
    assert.ok(!/@media\s*\(max-width:\s*760px\)/.test(html), `${label} must scope 760px query to @media screen`);
    assert.ok(/@media\s+screen\s+and\s+\(max-width:\s*760px\)/.test(html), `${label} must have @media screen and (max-width: 760px)`);
    assert.ok(html.includes('body.print-measuring'), `${label} must define body.print-measuring`);
    assert.ok(html.includes('print-color-adjust: exact !important'), `${label} must enforce exact print colors`);
    assert.ok(html.includes('var(--print-h'), `${label} must consume --print-h in print CSS`);
    assert.ok(html.includes('min-height: 99.4vh !important'), `${label} .sheet must use 99.4vh min-height in print`);
    assert.ok(html.includes('overflow: visible !important'), `${label} .sheet must allow overflow onto extra pages when essays expand`);
    assert.ok(!html.includes('--print-fs'), `${label} must expand fields rather than shrinking font sizes`);
    assert.ok(html.includes('computePrintMetrics'), `${label} must compute print metrics`);
  }

  assert.ok(printJs.includes('print-measuring'), 'print.js must use print-measuring');
  assert.ok(printJs.includes('--print-h'), 'print.js must set --print-h');
  assert.ok(!printJs.includes('--print-fs'), 'print.js must not shrink font sizes with --print-fs');
  assert.ok(printJs.includes('print-color-adjust:exact!important'), 'print.js DISC CSS must enforce exact print colors');
  assert.ok(printJs.includes('99.6vh!important'), 'print.js .aux-sheet must use 99.6vh in print');
});

import {
  calculateContractDates,
  buildDuplicateCandidatePayload,
  buildDuplicatedDiscPayload,
  buildDuplicatedInterviewPayloads,
  buildDuplicatedInvitePayload,
  deriveCandidateProgress,
  resolveLeadUnifiedStatus,
  buildInvitedCandidatesViewRows,
  aggregateCvScreeningBySource,
  buildUnifiedTrackingRows,
  buildRecruitmentConclusionSummary,
  resolveSharedDiscForApplicant,
  resolveSharedInterviewsForApplicant,
  parseEmployeeSpreadsheetRows,
  parseEmployeeWorksheetAoa,
  formatEmployeeExportRow,
  normalizeCompanyEntity,
  formatCompanyEntityName,
  resolveCompanyMasterIdFromEntity,
  verifyPinRevealPassword,
  normalizeLoginIdentifier,
  validateLoginIdentifier,
  validatePin,
  findDefaultInterviewer,
  isRootAdminAccount,
  buildEmployeeUserOptionLabel,
  EMPLOYEE_TABLE_HEADERS,
  FINAL_INTERVIEW_DECISIONS,
  normalizeInterviewDecision,
  findStage1LeadById,
  deleteStage1LeadRemote
} from '../assets/js/workspace-logic.js';

test('calculateContractDates computes exact inclusive end date matching 17 March 2026 - 16 March 2027', () => {
  const oneYear = calculateContractDates('2026-03-17', 12);
  assert.deepEqual(oneYear, {
    startIso: '2026-03-17',
    endIso: '2027-03-16',
    months: 12,
    displayRange: '17 March 2026 - 16 March 2027'
  });
  const sixMonths = calculateContractDates('2026-07-13', 6);
  assert.equal(sixMonths.endIso, '2027-01-12');
  const threeMonths = calculateContractDates('2026-01-31', 3);
  assert.equal(threeMonths.endIso, '2026-04-29');
  assert.equal(calculateContractDates('2026-03-17', 2), null);
  assert.equal(calculateContractDates('invalid', 12), null);
});

test('NIK login normalization and PIN reveal password check enforce rules', () => {
  assert.equal(normalizeLoginIdentifier(' ST 130116 '), 'st130116');
  assert.equal(validateLoginIdentifier('ST 130116'), true);
  assert.equal(validateLoginIdentifier('ab'), false);
  assert.equal(validatePin('123456'), true);
  assert.equal(validatePin('12ab'), false);
  assert.equal(verifyPinRevealPassword('8karakterH!'), true);
  assert.equal(verifyPinRevealPassword('wrong'), false);
});

test('buildDuplicateCandidatePayload preserves progress, clones DISC/interviews/invites, and enforces position change', () => {
  const answers = Array.from({ length: 24 }, (_, idx) => ({ most: idx % 4, least: (idx + 1) % 4 }));
  const source = {
    id: 'app-1',
    full_name: 'Budi Santoso',
    nik: '3514122006840004',
    position: 'CNC',
    stage: 'disc_completed',
    cv_path: 'candidate-cv/uuid/cv.pdf',
    ktp_path: 'candidate-identity/uuid/ktp.jpg',
    disc_submissions: [{ id: 'd1', answers, completed_at: '2026-03-01T10:00:00Z' }],
    application_data: { nama: 'Budi Santoso', posisi: 'CNC', ktp_foto: 'data:image/jpeg;base64,HUGE' }
  };
  assert.throws(() => buildDuplicateCandidatePayload(source, 'CNC'), /different/);
  const dup = buildDuplicateCandidatePayload(source, 'Maintenance');
  assert.equal(dup.position, 'Maintenance');
  assert.equal(dup.application_data.posisi, 'Maintenance');
  assert.equal(dup.application_data.ktp_foto, undefined);
  assert.equal(dup.duplicated_from, 'app-1');
  assert.equal(dup.stage, 'disc_completed');

  const hiredSource = { ...source, stage: 'hired' };
  assert.equal(buildDuplicateCandidatePayload(hiredSource, 'Supervisor').stage, 'stage4_pending');

  const discClone = buildDuplicatedDiscPayload(source.disc_submissions[0], 'app-2');
  assert.equal(discClone.applicant_id, 'app-2');
  assert.equal(discClone.answers.length, 24);

  const intClone = buildDuplicatedInterviewPayloads([
    {
      interview_stage: 'HR 1',
      interview_date: '2026-03-02',
      pic_name: 'Samsul Hariyadi',
      decision: 'Direkomendasikan',
      notes: 'Good attitude'
    }
  ], { id: 'app-2', full_name: 'Budi Santoso', nik: source.nik, position: 'Maintenance' }, 'user-admin');
  assert.equal(intClone.length, 1);
  assert.equal(intClone[0].applicant_id, 'app-2');
  assert.equal(intClone[0].applied_position, 'Maintenance');
  assert.equal(intClone[0].interview_date, '2026-03-02');
  assert.equal(intClone[0].decision, 'Recommended');

  const invClone = buildDuplicatedInvitePayload(
    { invite_date: '2026-02-28', source: 'Jobstreet', notes: 'Initial invite' },
    { id: 'app-2', full_name: 'Budi Santoso', position: 'Maintenance' },
    'user-admin'
  );
  assert.equal(invClone.linked_applicant_id, 'app-2');
  assert.equal(invClone.applied_position, 'Maintenance');
  assert.equal(invClone.status, 'Responded');
});

test('deriveCandidateProgress and resolveLeadUnifiedStatus keep Candidate List and Lead Register continuously synced', () => {
  const base = { id: 'a1', stage: 'application_submitted', disc_submissions: [] };
  assert.equal(deriveCandidateProgress(base, [], null).label, 'Form Submitted');
  assert.equal(
    deriveCandidateProgress({ ...base, stage: 'disc_completed' }, [{ interview_stage: 'HR 1', decision: 'Direkomendasikan', created_at: '2026-03-01T00:00:00Z' }], null).label,
    'HR 1 Interview · Recommended'
  );
  assert.equal(
    deriveCandidateProgress(base, [{ interview_stage: 'Final Interview', decision: 'Kirim Ke OS', created_at: '2026-03-05T00:00:00Z' }], null).label,
    'Final Interview · Sent to OS'
  );
  assert.equal(
    deriveCandidateProgress(base, [{ interview_stage: 'Final Interview', decision: 'Ditolak', created_at: '2026-03-05T00:00:00Z' }], null).label,
    'Final Interview · Rejected'
  );
  assert.equal(
    deriveCandidateProgress(base, [], { id: 'emp-1' }).label,
    'Hired · Employee'
  );

  const lead = { id: 'l1', full_name: 'Rina', whatsapp: '081234567890', position: 'Staff Admin', recommendation: 'Recommended' };
  const app = { id: 'a9', full_name: 'Rina', position: 'Staff Admin', stage: 'disc_completed', application_data: { telepon: '+62 812-3456-7890' } };
  const resolved = resolveLeadUnifiedStatus(lead, { applicants: [app], interviews: [], employees: [], invitedCandidates: [] });
  assert.equal(resolved.label, 'DISC Completed');
  assert.equal(resolved.linkedApplicant?.id, 'a9');

  const unlinked = resolveLeadUnifiedStatus({ id: 'l2', full_name: 'Andi', recommendation: 'Direkomendasikan' }, {});
  assert.equal(unlinked.label, 'Pretest : Recomended');

  const notRec = resolveLeadUnifiedStatus({ id: 'l3', full_name: 'Budi', recommendation: 'Not Recommended' }, {});
  assert.equal(notRec.label, 'Pretest : Not Recomended');
});

test('buildInvitedCandidatesViewRows prevents duplicates on link and reflects candidate duplication twice', () => {
  const applicants = [
    { id: 'app-1', full_name: 'Dewi Lestari', position: 'CNC', stage: 'application_submitted', created_at: '2026-03-10T08:00:00Z' },
    { id: 'app-2', full_name: 'Dewi Lestari', position: 'QA', stage: 'disc_completed', duplicated_from: 'app-1', created_at: '2026-03-11T08:00:00Z' },
    { id: 'app-3', full_name: 'Auto Only Applicant', position: 'Sales', stage: 'application_submitted', created_at: '2026-03-12T08:00:00Z' }
  ];
  const manualInvites = [
    { id: 'inv-1', invite_date: '2026-03-09', candidate_name: 'No Resp Person', applied_position: 'Operator', source: 'Glints', status: 'No Response', linked_applicant_id: null },
    { id: 'inv-2', invite_date: '2026-03-10', candidate_name: 'Dewi Lestari', applied_position: 'CNC', source: 'Jobstreet', status: 'Responded', linked_applicant_id: 'app-1' },
    { id: 'inv-3', invite_date: '2026-03-10', candidate_name: 'Dewi Lestari', applied_position: 'QA', source: 'Jobstreet', status: 'Responded', linked_applicant_id: 'app-2' }
  ];
  const viewRows = buildInvitedCandidatesViewRows({ manualInvites, applicants });
  // Zero duplicate for app-1 (merged into inv-2), app-2 preserved for duplicated candidate, app-3 auto-included, inv-1 kept No Response
  assert.equal(viewRows.length, 4);
  assert.equal(viewRows.filter(r => r.linkedApplicantId === 'app-1').length, 1);
  assert.equal(viewRows.filter(r => r.candidateName === 'Dewi Lestari').length, 2);
  assert.equal(viewRows.find(r => r.manualId === 'inv-1')?.status, 'No Response');
  assert.equal(viewRows.find(r => r.linkedApplicantId === 'app-3')?.status, 'Responded');
});

test('aggregateCvScreeningBySource aggregates screening counts cleanly', () => {
  const agg = aggregateCvScreeningBySource([
    { id: '1', source: 'Jobstreet', screening_count: 14 },
    { id: '2', source: 'Glints', screening_count: 9 },
    { id: '3', source: 'Jobstreet', screening_count: 6 }
  ]);
  assert.equal(agg.totalCount, 29);
  assert.equal(agg.items.length, 2);
  assert.equal(agg.items[0].source, 'Jobstreet');
  assert.equal(agg.items[0].screeningCount, 20);
});

test('buildUnifiedTrackingRows produces full 12-column tracking structure', () => {
  const tracking = buildUnifiedTrackingRows({
    applicants: [
      {
        id: 'app-1',
        full_name: 'Bima Pratama',
        nik: '3515000000000001',
        position: 'Production Lead',
        stage: 'rejected',
        created_at: '2026-03-02T00:00:00Z',
        disc_submissions: [{ completed_at: '2026-03-03T00:00:00Z' }]
      }
    ],
    interviews: [
      {
        applicant_id: 'app-1',
        interview_stage: 'HR 1',
        interview_date: '2026-03-04',
        decision: 'Direkomendasikan',
        pic_name: 'Samsul Hariyadi'
      },
      {
        applicant_id: 'app-1',
        interview_stage: 'Final Interview',
        interview_date: '2026-03-06',
        decision: 'Rejected',
        rejection_reason_category: 'Salary',
        rejection_reason_detail: 'Above budget',
        work_start_date: null
      }
    ],
    invitedCandidates: [
      { invite_date: '2026-03-01', linked_applicant_id: 'app-1', source: 'LinkedIn', status: 'Responded' }
    ]
  });
  assert.equal(tracking.length, 1);
  assert.equal(tracking[0].inviteDate, '2026-03-01');
  assert.equal(tracking[0].formSubmittedDate, '2026-03-02');
  assert.equal(tracking[0].hrTestDate, '2026-03-03');
  assert.equal(tracking[0].hr1.decision, 'Recommended');
  assert.equal(tracking[0].hr1.date, '2026-03-04');
  assert.equal(tracking[0].finalInt.decision, 'Rejected');
  assert.equal(tracking[0].decision, 'Rejected');
  assert.equal(tracking[0].rejectionReason, 'Salary · Above budget');
  assert.equal(tracking[0].decisionDate, '2026-03-06');
});

test('Employee Directory spreadsheet parser and formatter align with 18-column format and canonical company mapping', () => {
  assert.equal(EMPLOYEE_TABLE_HEADERS.length, 18);
  assert.equal(normalizeCompanyEntity('PT Radin Mitra Lestari'), 'REHOLZ');
  assert.equal(normalizeCompanyEntity('PT. Mitra Binamandiri Makmur'), 'MITRA');
  assert.equal(formatCompanyEntityName('REHOLZ'), 'PT Radin Mitra Lestari');
  assert.equal(formatCompanyEntityName('MITRA'), 'PT. Mitra Binamandiri Makmur');
  assert.equal(resolveCompanyMasterIdFromEntity('REHOLZ'), 'comp-rml');
  assert.equal(resolveCompanyMasterIdFromEntity('MITRA'), 'comp-mbm');

  const { rows, errors } = parseEmployeeSpreadsheetRows([
    {
      Nama: 'ABD. KHAMID',
      Nik: 'ST 130116',
      Departement: 'PURCHASING',
      'Tgl Masuk': '05-11-2004',
      Jabatan: 'MMD',
      'Mulai Kontrak': '-',
      'Kontrak Berakhir': '-',
      Alamat: 'Subontoro Rt 16/07',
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
    }
  ]);
  assert.deepEqual(errors, []);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].employee_no, 'ST 130116');
  assert.equal(rows[0].join_date, '2004-11-05');
  assert.equal(rows[0].contract_start_date, null);
  assert.equal(rows[0].birth_date, '1983-12-31');
  assert.equal(rows[0].home_base, 'KILN DRY');
  assert.equal(rows[0].company_entity, 'MITRA');
  const exported = formatEmployeeExportRow(rows[0]);
  assert.deepEqual(Object.keys(exported), EMPLOYEE_TABLE_HEADERS);
  assert.equal(exported['Tgl Masuk'], '05-11-2004');
  assert.equal(exported['Mulai Kontrak'], '-');
  assert.equal(exported['Home Base'], 'KILN DRY');
  assert.equal(exported.Perusahaan, 'MITRA');
});

test('DK/Data_Karyawan_2026-11-24.xlsx parses all 174 canonical MITRA & REHOLZ records cleanly', () => {
  const buf = fs.readFileSync('DK/Data_Karyawan_2026-11-24.xlsx');
  const wb = read(buf, { type: 'buffer' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const aoa = utils.sheet_to_json(sheet, { header: 1, defval: '' });
  const { rows, errors } = parseEmployeeWorksheetAoa(aoa);
  assert.deepEqual(errors, []);
  assert.equal(rows.length, 174);
  assert.equal(rows.filter(r => r.company_entity === 'MITRA').length, 146);
  assert.equal(rows.filter(r => r.company_entity === 'REHOLZ').length, 28);
  assert.equal(rows.filter(r => String(r.position || '').toUpperCase().includes('SOPIR')).length, 8);
  assert.equal(rows.filter(r => r.home_base === 'KILN DRY').length, 3);

  const bryan = rows.find(r => r.employee_no === 'ST 000001');
  assert.equal(bryan?.full_name, 'BRYAN SOENNARDI');
  assert.equal(bryan?.home_base, 'PASURUAN');
  assert.equal(bryan?.company_entity, 'REHOLZ');

  const khamid = rows.find(r => r.employee_no === 'ST 130116');
  assert.equal(khamid?.home_base, 'KILN DRY');
  assert.equal(khamid?.company_entity, 'MITRA');
});

test('findDefaultInterviewer matches Samsul Hariyadi for HR 1 and Diana Anita Sari for HR 2 strictly from Employee Directory', () => {
  const list = [
    { id: 'e1', employee_no: 'ST 1001', full_name: 'Samsul Hariyadi' },
    { id: 'e2', employee_no: 'ST 1002', full_name: 'Diana Anita Sari' }
  ];
  assert.equal(findDefaultInterviewer('HR 1', list).employeeId, 'e1');
  assert.equal(findDefaultInterviewer('HR 2', list).employeeId, 'e2');
  assert.equal(findDefaultInterviewer('HR 1', []), null);
  assert.equal(findDefaultInterviewer('User 1', list), null);
});

test('isRootAdminAccount and buildEmployeeUserOptionLabel identify root Admin and format options cleanly', () => {
  assert.equal(isRootAdminAccount({ username: 'admin' }), true);
  assert.equal(isRootAdminAccount({ employeeNik: 'ADMIN' }), true);
  assert.equal(isRootAdminAccount({ displayName: 'Administrator' }), true);
  assert.equal(isRootAdminAccount({ username: 'st130116', displayName: 'ABD. KHAMID' }), false);
  assert.equal(
    buildEmployeeUserOptionLabel({ employee_no: 'ST 130116', full_name: 'ABD. KHAMID', position: 'MMD' }),
    'ST 130116 — ABD. KHAMID (MMD)'
  );
});

test('Lead Register source auto-syncs to Invited Candidates as Responded and Tracking without duplicates', () => {
  const stage1Leads = [
    { id: 'lead-1', full_name: 'Sari Indah', position: 'Admin Gudang', source: 'Glints', whatsapp: '0811111222', created_at: '2026-03-14T09:00:00Z' },
    { id: 'lead-2', full_name: 'Tanpa Source', position: 'CNC', source: '', whatsapp: '0899999888', created_at: '2026-03-15T09:00:00Z' },
    { id: 'lead-3', full_name: 'Bima Pratama', position: 'Production Lead', source: 'Indeed', whatsapp: '0822222333', created_at: '2026-03-01T09:00:00Z' }
  ];
  const applicants = [
    {
      id: 'app-1',
      full_name: 'Bima Pratama',
      position: 'Production Lead',
      stage: 'disc_completed',
      created_at: '2026-03-02T00:00:00Z',
      application_data: { telepon: '0822222333' },
      disc_submissions: [{ completed_at: '2026-03-03T00:00:00Z' }]
    }
  ];

  const invitedRows = buildInvitedCandidatesViewRows({ manualInvites: [], applicants, stage1Leads });
  // lead-3 matched app-1 -> merged once carrying Indeed; lead-1 & lead-2 both auto-pulled from Lead Register as Responded
  assert.equal(invitedRows.length, 3);
  const bimaInvite = invitedRows.find(r => r.linkedApplicantId === 'app-1');
  const sariInvite = invitedRows.find(r => r.linkedStage1Id === 'lead-1');
  const tanpaSourceInvite = invitedRows.find(r => r.linkedStage1Id === 'lead-2');
  assert.equal(bimaInvite?.source, 'Indeed');
  assert.equal(bimaInvite?.status, 'Responded');
  assert.equal(sariInvite?.source, 'Glints');
  assert.equal(sariInvite?.status, 'Responded');
  assert.equal(tanpaSourceInvite?.source, 'Lead Register');
  assert.equal(tanpaSourceInvite?.status, 'Responded');
  assert.equal(tanpaSourceInvite?.appliedPosition, 'CNC');

  const tracking = buildUnifiedTrackingRows({ applicants, stage1Leads, interviews: [], employees: [], invitedCandidates: [] });
  assert.equal(tracking.length, 3);
  assert.equal(tracking.find(r => r.id === 'app:app-1')?.inviteSource, 'Indeed');
  assert.equal(tracking.find(r => r.id === 'stage1:lead-1')?.inviteSource, 'Glints');
  assert.equal(tracking.find(r => r.id === 'stage1:lead-1')?.inviteStatus, 'Responded');
  assert.equal(tracking.find(r => r.id === 'stage1:lead-2')?.inviteSource, 'Lead Register');
});

test('aggregateCvScreeningBySource groups screening counts cleanly by Position and Source', () => {
  const agg = aggregateCvScreeningBySource([
    { id: '1', position: 'CNC', source: 'Jobstreet', screening_count: 10 },
    { id: '2', position: 'CNC', source: 'Glints', screening_count: 5 },
    { id: '3', position: 'QA', source: 'Jobstreet', screening_count: 8 }
  ]);
  assert.equal(agg.totalCount, 23);
  assert.equal(agg.items.length, 3);
  assert.equal(agg.items[0].position, 'CNC');
  assert.equal(agg.items[0].source, 'Jobstreet');
  assert.equal(agg.items[0].screeningCount, 10);
});

test('buildRecruitmentConclusionSummary deduplicates HR 1+2 and User 1+2 interviews per candidate per position', () => {
  const applicants = [
    { id: 'a1', full_name: 'Kandidat Satu', position: 'CNC', stage: 'hired', disc_submissions: [{ completed_at: '2026-03-03' }] },
    { id: 'a2', full_name: 'Kandidat Dua', position: 'CNC', stage: 'disc_completed', disc_submissions: [{ completed_at: '2026-03-04' }] },
    { id: 'a3', full_name: 'Kandidat Tiga', position: 'QA', stage: 'application_submitted', disc_submissions: [] }
  ];
  const interviews = [
    // Kandidat Satu attended BOTH HR 1 & HR 2 + BOTH User 1 & User 2 + Final -> counts as 1 HR, 1 User, 1 Final
    { applicant_id: 'a1', applied_position: 'CNC', interview_stage: 'HR 1', decision: 'Recommended' },
    { applicant_id: 'a1', applied_position: 'CNC', interview_stage: 'HR 2', decision: 'Recommended' },
    { applicant_id: 'a1', applied_position: 'CNC', interview_stage: 'User 1', decision: 'Recommended' },
    { applicant_id: 'a1', applied_position: 'CNC', interview_stage: 'User 2', decision: 'Recommended' },
    { applicant_id: 'a1', applied_position: 'CNC', interview_stage: 'Final Interview', decision: 'Accepted', contract_number: '045/PKWT/2026' },
    // Kandidat Dua attended HR 1 only -> HR interview count for CNC becomes 2
    { applicant_id: 'a2', applied_position: 'CNC', interview_stage: 'HR 1', decision: 'Not Recommended' },
    // Kandidat Tiga attended User 2 only in QA -> QA User interview = 1
    { applicant_id: 'a3', applied_position: 'QA', interview_stage: 'User 2', decision: 'Recommended' }
  ];
  const cvScreenings = [
    { id: 's1', position: 'CNC', source: 'Jobstreet', screening_count: 15 },
    { id: 's2', position: 'CNC', source: 'Glints', screening_count: 5 }
  ];
  const summary = buildRecruitmentConclusionSummary({
    positions: ['CNC', 'QA'],
    cvScreenings,
    invitedCandidates: [],
    stage1Leads: [],
    applicants,
    interviews,
    employees: []
  });

  const cnc = summary.rows.find(r => r.position === 'CNC');
  const qa = summary.rows.find(r => r.position === 'QA');
  assert.equal(cnc.cvScreeningCount, 20);
  assert.equal(cnc.invitedCount, 2);
  assert.equal(cnc.hrTestCount, 2);
  assert.equal(cnc.hrInterviewCount, 2);
  assert.equal(cnc.userInterviewCount, 1);
  assert.equal(cnc.finalInterviewCount, 1);
  assert.equal(cnc.acceptedCount, 1);

  assert.equal(qa.invitedCount, 1);
  assert.equal(qa.hrTestCount, 0);
  assert.equal(qa.userInterviewCount, 1);

  assert.equal(summary.totals.cvScreeningCount, 20);
  assert.equal(summary.totals.hrInterviewCount, 2);
  assert.equal(summary.totals.userInterviewCount, 2);
  assert.equal(summary.totals.acceptedCount, 1);

  const dupInts = buildDuplicatedInterviewPayloads([interviews[4]], { id: 'a4', full_name: 'Kandidat Satu', nik: '123', position: 'QA' }, 'admin');
  assert.equal(dupInts[0].contract_number, '045/PKWT/2026');
});

test('auto-pulled Candidate List rows default source to Jobstreet unless overridden manually', () => {
  const applicants = [
    { id: 'c1', full_name: 'Rudi Hartono', position: 'CNC', stage: 'application_submitted', created_at: '2026-03-10T00:00:00Z' },
    { id: 'c2', full_name: 'Rudi Hartono', position: 'QA', stage: 'disc_completed', duplicated_from: 'c1', created_at: '2026-03-11T00:00:00Z' },
    { id: 'c3', full_name: 'Siti Aminah', position: 'Operator', stage: 'application_submitted', created_at: '2026-03-12T00:00:00Z' }
  ];
  const manualInvites = [
    { id: 'm1', linked_applicant_id: 'c3', candidate_name: 'Siti Aminah', applied_position: 'Operator', source: 'Referensi Internal', status: 'Responded', invite_date: '2026-03-12' }
  ];
  const invited = buildInvitedCandidatesViewRows({ manualInvites, applicants, stage1Leads: [] });
  assert.equal(invited.length, 3);
  assert.equal(invited.find(r => r.linkedApplicantId === 'c1')?.source, 'Jobstreet');
  assert.equal(invited.find(r => r.linkedApplicantId === 'c2')?.source, 'Jobstreet');
  assert.equal(invited.find(r => r.linkedApplicantId === 'c3')?.source, 'Referensi Internal');

  const tracking = buildUnifiedTrackingRows({ applicants, invitedCandidates: manualInvites, interviews: [], employees: [], stage1Leads: [] });
  assert.equal(tracking.find(r => r.id === 'app:c1')?.inviteSource, 'Jobstreet');
  assert.equal(tracking.find(r => r.id === 'app:c2')?.inviteSource, 'Jobstreet');
  assert.equal(tracking.find(r => r.id === 'app:c3')?.inviteSource, 'Referensi Internal');
});

test('same 16-digit NIK shares DISC and prior interviews across different positions without duplicate re-testing', () => {
  const answers = Array.from({ length: 24 }, (_, idx) => ({ most: idx % 4, least: (idx + 2) % 4 }));
  const sharedNik = '3516112304830004';
  const app1 = {
    id: 'pos-a',
    full_name: 'Bayu Aditya',
    nik: sharedNik,
    position: 'CNC',
    stage: 'disc_completed',
    created_at: '2026-03-01T00:00:00Z',
    disc_submissions: [{ id: 'disc-1', answers, completed_at: '2026-03-02T08:00:00Z' }]
  };
  const app2 = {
    id: 'pos-b',
    full_name: 'Bayu Aditya',
    nik: sharedNik,
    position: 'QA',
    stage: 'application_submitted',
    created_at: '2026-03-05T00:00:00Z',
    disc_submissions: []
  };
  const allApplicants = [app1, app2];

  const resolvedDisc = resolveSharedDiscForApplicant(app2, allApplicants);
  assert.equal(resolvedDisc?.id, 'disc-1');
  assert.equal(resolvedDisc?.answers?.length, 24);

  const interviews = [
    { id: 'int-1', applicant_id: 'pos-a', candidate_nik: sharedNik, interview_stage: 'HR 1', interview_date: '2026-03-03', decision: 'Recommended', pic_name: 'Samsul Hariyadi' },
    { id: 'int-2', applicant_id: 'pos-a', candidate_nik: sharedNik, interview_stage: 'User 1', interview_date: '2026-03-04', decision: 'Recommended', pic_name: 'User Pic' }
  ];
  const sharedInts = resolveSharedInterviewsForApplicant(app2, allApplicants, interviews);
  assert.equal(sharedInts.length, 2);

  const progress = deriveCandidateProgress(app2, sharedInts, null, null, { applicants: allApplicants });
  assert.equal(progress.label, 'User 1 Interview · Recommended');

  const tracking = buildUnifiedTrackingRows({ applicants: allApplicants, interviews, employees: [], stage1Leads: [], invitedCandidates: [] });
  const posBRow = tracking.find(r => r.id === 'app:pos-b');
  assert.equal(posBRow?.hrTestDone, true);
  assert.equal(posBRow?.hrTestDate, '2026-03-02');
  assert.equal(posBRow?.hr1?.decision, 'Recommended');
  assert.equal(posBRow?.user1?.decision, 'Recommended');

  const summary = buildRecruitmentConclusionSummary({
    positions: ['CNC', 'QA'],
    cvScreenings: [],
    invitedCandidates: [],
    stage1Leads: [],
    applicants: allApplicants,
    interviews,
    employees: []
  });
  const qa = summary.rows.find(r => r.position === 'QA');
  assert.equal(qa?.hrTestCount, 1);
  assert.equal(qa?.hrInterviewCount, 1);
  assert.equal(qa?.userInterviewCount, 1);
});

test('Final Interview supports Holded option and normalizes hold variations cleanly', () => {
  assert.ok(FINAL_INTERVIEW_DECISIONS.includes('Accepted'));
  assert.ok(FINAL_INTERVIEW_DECISIONS.includes('Rejected'));
  assert.ok(FINAL_INTERVIEW_DECISIONS.includes('Holded'));
  assert.equal(normalizeInterviewDecision('holded'), 'Holded');
  assert.equal(normalizeInterviewDecision('Ditunda'), 'Holded');

  const progress = deriveCandidateProgress(
    { id: 'a-hold', stage: 'stage4_pending', disc_submissions: [] },
    [{ interview_stage: 'Final Interview', decision: 'Holded', created_at: '2026-03-07T00:00:00Z' }],
    null
  );
  assert.equal(progress.label, 'Final Interview · Holded');
  assert.equal(progress.tone, 'gold');
});

test('Tracking Decision defaults active stages to In Progress except terminal/hold/non-response outcomes', () => {
  const tracking = buildUnifiedTrackingRows({
    applicants: [
      { id: 'app-form', full_name: 'Form Only', position: 'CNC', stage: 'application_submitted', created_at: '2026-03-01T00:00:00Z', disc_submissions: [] },
      { id: 'app-disc', full_name: 'Disc Done', position: 'QA', stage: 'disc_completed', created_at: '2026-03-01T00:00:00Z', disc_submissions: [{ completed_at: '2026-03-02T00:00:00Z' }] },
      { id: 'app-hr1-rec', full_name: 'HR1 Rec', position: 'Staff', stage: 'stage4_pending', created_at: '2026-03-01T00:00:00Z', disc_submissions: [] },
      { id: 'app-not-rec', full_name: 'HR2 Not Rec', position: 'Staff', stage: 'stage4_pending', created_at: '2026-03-01T00:00:00Z', disc_submissions: [] },
      { id: 'app-hold', full_name: 'Final Holded', position: 'Operator', stage: 'stage4_pending', created_at: '2026-03-01T00:00:00Z', disc_submissions: [] },
      { id: 'app-acc', full_name: 'Final Accepted', position: 'Operator', stage: 'hired', created_at: '2026-03-01T00:00:00Z', disc_submissions: [] },
      { id: 'app-rej', full_name: 'Final Rejected', position: 'Operator', stage: 'rejected', created_at: '2026-03-01T00:00:00Z', disc_submissions: [] }
    ],
    interviews: [
      { applicant_id: 'app-hr1-rec', interview_stage: 'HR 1', interview_date: '2026-03-03', decision: 'Recommended' },
      { applicant_id: 'app-not-rec', interview_stage: 'HR 1', interview_date: '2026-03-03', decision: 'Recommended' },
      { applicant_id: 'app-not-rec', interview_stage: 'HR 2', interview_date: '2026-03-04', decision: 'Not Recommended' },
      { applicant_id: 'app-hold', interview_stage: 'Final Interview', interview_date: '2026-03-05', decision: 'Holded' },
      { applicant_id: 'app-acc', interview_stage: 'Final Interview', interview_date: '2026-03-06', decision: 'Accepted' },
      { applicant_id: 'app-rej', interview_stage: 'Final Interview', interview_date: '2026-03-06', decision: 'Rejected' }
    ],
    stage1Leads: [
      { id: 'lead-pending', full_name: 'Lead Pending', position: 'Driver', recommendation: 'Pending', source: 'Glints', created_at: '2026-03-02T00:00:00Z' },
      { id: 'lead-rec', full_name: 'Lead Recommended', position: 'Driver', recommendation: 'Recommended', source: 'Glints', created_at: '2026-03-02T00:00:00Z' },
      { id: 'lead-not-rec', full_name: 'Lead Not Rec', position: 'Driver', recommendation: 'Not Recommended', source: 'Glints', created_at: '2026-03-02T00:00:00Z' }
    ],
    invitedCandidates: [
      { id: 'inv-noresp', candidate_name: 'Invite No Resp', applied_position: 'Admin', source: 'Jobstreet', status: 'No Response', invite_date: '2026-03-01' },
      { id: 'inv-resp', candidate_name: 'Invite Resp', applied_position: 'Admin', source: 'Jobstreet', status: 'Responded', invite_date: '2026-03-01' }
    ],
    employees: []
  });

  const byId = Object.fromEntries(tracking.map(r => [r.id, r]));
  assert.equal(byId['app:app-form'].decision, 'In Progress');
  assert.equal(byId['app:app-disc'].decision, 'In Progress');
  assert.equal(byId['app:app-hr1-rec'].decision, 'In Progress');
  assert.equal(byId['app:app-not-rec'].decision, 'Not Recommended');
  assert.equal(byId['app:app-not-rec'].decisionDate, '2026-03-04');
  assert.equal(byId['app:app-hold'].decision, 'Holded');
  assert.equal(byId['app:app-hold'].decisionTone, 'gold');
  assert.equal(byId['app:app-acc'].decision, 'Accepted');
  assert.equal(byId['app:app-rej'].decision, 'Rejected');
  assert.equal(byId['stage1:lead-pending'].decision, 'In Progress');
  assert.equal(byId['stage1:lead-rec'].decision, 'In Progress');
  assert.equal(byId['stage1:lead-not-rec'].decision, 'Not Recommended');
  assert.equal(byId['inv:inv-noresp'].decision, 'No Response');
  assert.equal(byId['inv:inv-resp'].decision, 'In Progress');
});

test('Tracking print markup uses Letter Landscape without redundant guide and Recruitment menu follows exact order', () => {
  const printJs = fs.readFileSync('assets/js/print.js', 'utf8');
  assert.ok(printJs.includes('size: letter landscape;'), 'print report must use letter landscape @page size');
  assert.ok(!printJs.includes('Deduplication Policy'), 'redundant Deduplication Policy guide must be removed');
  assert.ok(!printJs.includes('Page 1 ·'), 'Page 1 subtitle guide must be removed');
  assert.ok(!printJs.includes('Page 2 ·'), 'Page 2 subtitle guide must be removed');

  const indexHtml = fs.readFileSync('index.html', 'utf8');
  const groupMatch = indexHtml.match(/<div id="group-recruitment"[\s\S]*?<\/div>\s*<\/div>/);
  assert.ok(groupMatch, 'Recruitment sidebar group must exist');
  const labels = [...groupMatch[0].matchAll(/<\/span>\s*([^<\n][^<\n]*?)\s*<\/(?:button|a)>/g)].map(m => m[1].replace(/&amp;/g, '&').trim());
  assert.deepEqual(labels, [
    'Invited',
    'Lead Register',
    'Candidate List',
    'DISC Assessment',
    'Interview',
    'Tracking & Report',
    'Application Print'
  ]);
  assert.ok(!fs.existsSync('spm/index.html'), 'SPM Assessment portal must be deleted');
  assert.ok(!indexHtml.includes('href="spm/"'), 'SPM Assessment link must be removed from sidebar');
});

import {
  CONTRACT_DOCUMENTS,
  DEFAULT_CONTRACT_SETTINGS,
  getExpiringContractWindow,
  isContractEmployee,
  classifyExpiringContract,
  determineRequiredContractDocuments,
  extractDocSequence,
  inferDurationMonths,
  buildContractWorkspaceQueue,
  buildAgreementPayload,
  buildDashboardAttentionItems,
  renderAgreementHtml
} from '../assets/js/contract-logic.js';

test('getExpiringContractWindow and classifyExpiringContract detect current and next month contracts only', () => {
  const ref = '2026-11-15';
  const win = getExpiringContractWindow(ref);
  assert.equal(win.currentMonthKey, '2026-11');
  assert.equal(win.nextMonthKey, '2026-12');
  assert.equal(win.currentMonthStart, '2026-11-01');
  assert.equal(win.nextMonthEnd, '2026-12-31');

  const thisMonth = classifyExpiringContract({ employment_status: 'KONTRAK', contract_end_date: '2026-11-28' }, ref);
  assert.equal(thisMonth.expiring, true);
  assert.equal(thisMonth.bucket, 'current_month');
  assert.equal(thisMonth.daysRemaining, 13);

  const expiredEarlierThisMonth = classifyExpiringContract({ employment_status: 'PKWT', contract_end_date: '2026-11-05' }, ref);
  assert.equal(expiredEarlierThisMonth.expiring, true);
  assert.equal(expiredEarlierThisMonth.urgencyLabel, 'Expired This Month');

  const nextMonth = classifyExpiringContract({ employment_status: 'KONTRAK', contract_end_date: '2026-12-18' }, ref);
  assert.equal(nextMonth.expiring, true);
  assert.equal(nextMonth.bucket, 'next_month');

  const farFuture = classifyExpiringContract({ employment_status: 'KONTRAK', contract_end_date: '2027-01-15' }, ref);
  assert.equal(farFuture.expiring, false);

  const permanent = classifyExpiringContract({ employment_status: 'TETAP', contract_end_date: '2026-11-25' }, ref);
  assert.equal(permanent.expiring, false);
  assert.equal(isContractEmployee({ employment_status: 'TETAP', contract_end_date: '2026-11-25' }), false);
});

test('buildContractWorkspaceQueue places expiring 2-month contracts before Final Interview accepted candidates', () => {
  const queue = buildContractWorkspaceQueue({
    referenceDate: '2026-11-15',
    employees: [
      { id: 'e-far', full_name: 'Far Out', employee_no: 'KT 003', employment_status: 'KONTRAK', contract_end_date: '2027-03-01', salary: 5300000 },
      { id: 'e-next', full_name: 'Next Month', employee_no: 'KT 002', employment_status: 'KONTRAK', contract_end_date: '2026-12-10', salary: 5200000 },
      { id: 'e-cur', full_name: 'Current Month', employee_no: 'KT 001', employment_status: 'KONTRAK', contract_end_date: '2026-11-25', salary: 4500000 },
      { id: 'e-tetap', full_name: 'Permanent Staff', employee_no: 'ST 001', employment_status: 'TETAP', contract_end_date: '2026-11-22' }
    ],
    interviews: [
      { id: 'int-acc-1', applicant_id: 'app-1', candidate_name: 'Final Pass One', interview_stage: 'Final Interview', decision: 'Accepted', official_position: 'CNC Operator', salary: 5400000, work_start_date: '2026-12-01', contract_duration_months: 12 },
      { id: 'int-rej', applicant_id: 'app-2', candidate_name: 'Final Rejected', interview_stage: 'Final Interview', decision: 'Rejected' }
    ],
    applicants: [
      { id: 'app-1', full_name: 'Final Pass One', nik: '3514000000000001', position: 'CNC', application_data: { domisili: 'Gempol, Pasuruan' } }
    ]
  });

  assert.equal(queue.expiringCount, 2);
  assert.equal(queue.finalInterviewCount, 1);
  assert.equal(queue.rows.length, 3);
  assert.equal(queue.rows[0].employeeId, 'e-cur');
  assert.equal(queue.rows[0].priorityGroup, 1);
  assert.equal(queue.rows[1].employeeId, 'e-next');
  assert.equal(queue.rows[1].priorityGroup, 1);
  assert.equal(queue.rows[2].interviewId, 'int-acc-1');
  assert.equal(queue.rows[2].priorityGroup, 2);
  assert.equal(queue.rows[2].address, 'Gempol, Pasuruan');
});

test('determineRequiredContractDocuments enforces 1 PKWT doc >= UMK and all 5 docs < UMK', () => {
  const umk = DEFAULT_CONTRACT_SETTINGS.currUmkAmount; // 5187681
  const exactUmk = determineRequiredContractDocuments(umk, umk);
  assert.equal(exactUmk.meetsUmk, true);
  assert.equal(exactUmk.requiredCount, 1);
  assert.equal(exactUmk.shortfall, 0);
  assert.deepEqual(exactUmk.documents.map(d => d.key), ['01-pkwt']);

  const aboveUmk = determineRequiredContractDocuments(5500000, umk);
  assert.equal(aboveUmk.meetsUmk, true);
  assert.equal(aboveUmk.requiredCount, 1);

  const belowUmk = determineRequiredContractDocuments(4400000, umk);
  assert.equal(belowUmk.meetsUmk, false);
  assert.equal(belowUmk.requiredCount, 5);
  assert.equal(belowUmk.shortfall, umk - 4400000);
  assert.deepEqual(belowUmk.documents.map(d => d.key), CONTRACT_DOCUMENTS.map(d => d.key));
});

test('buildAgreementPayload omits unchecked optional fields and renderAgreementHtml formats real templates accurately', () => {
  const masters = JSON.parse(fs.readFileSync('assets/contracts/company-masters.json', 'utf8'));
  const mbmMaster = masters.find(m => m.id === 'comp-mbm');
  const pkwtTpl = fs.readFileSync('assets/contracts/01-pkwt.html', 'utf8');
  const pbWageTpl = fs.readFileSync('assets/contracts/02-pb-pembayaran-upah.html', 'utf8');

  // Optional fields unchecked -> MUST NOT be inserted even when populated in config
  const uncheckedPayload = buildAgreementPayload({
    docSequence: '088',
    signingDate: '2026-11-22',
    durationMonths: 12,
    signingCity: 'Pandaan',
    hrName: 'Budi HR',
    employeeName: 'Agus Nur Wahid',
    employeePosition: 'Operator Mesin',
    employeeAddress: 'Desa Randupitu RT 01 RW 02, Gempol',
    includeKtp: false,
    employeeKtp: '3514122006840004',
    includeNik: false,
    employeeNik: 'KT 260199',
    includeDepartment: false,
    employeeDepartment: 'Produksi',
    includeCustomNote: false,
    customNote: 'Ketentuan khusus test',
    cashWageAmount: 4400000,
    currUmkAmount: 5187681,
    prevUmkAmount: 4866890,
    governorDecreeNo: '188/889/KPTS/013/2026'
  }, mbmMaster);

  assert.equal(uncheckedPayload.employeeKtp, '');
  assert.equal(uncheckedPayload.employeeNik, '');
  assert.equal(uncheckedPayload.employeeDepartment, '');
  assert.equal(uncheckedPayload.customNote, '');

  const pkwtUnchecked = renderAgreementHtml(pkwtTpl, uncheckedPayload, mbmMaster);
  assert.ok(!pkwtUnchecked.includes('3514122006840004'), 'KTP must not appear when unchecked');
  assert.ok(!pkwtUnchecked.includes('KT 260199'), 'NIK must not appear when unchecked');
  assert.ok(!pkwtUnchecked.includes('Departemen'), 'Department row must not appear when unchecked');
  assert.ok(!pkwtUnchecked.includes('Ketentuan khusus test'), 'Custom note must not appear when unchecked');
  assert.ok(pkwtUnchecked.includes('1 (satu) Tahun'), '12 months must render as 1 (satu) Tahun');
  assert.ok(pkwtUnchecked.includes('Pandaan'), 'Custom signingCity must override company master');
  assert.ok(pkwtUnchecked.includes('Budi HR'), 'Custom hrName must override company master');

  // Optional fields checked -> MUST render in template
  const checkedPayload = buildAgreementPayload({
    docSequence: '088',
    signingDate: '2026-11-22',
    durationMonths: 12,
    employeeName: 'Agus Nur Wahid',
    employeePosition: 'Operator Mesin',
    employeeAddress: 'Desa Randupitu RT 01 RW 02, Gempol',
    includeKtp: true,
    employeeKtp: '3514122006840004',
    includeNik: true,
    employeeNik: 'KT 260199',
    includeDepartment: true,
    employeeDepartment: 'Produksi',
    includeCustomNote: true,
    customNote: 'Ketentuan khusus test',
    cashWageAmount: 4400000,
    currUmkAmount: 5187681,
    prevUmkAmount: 4866890,
    governorDecreeNo: '188/889/KPTS/013/2026'
  }, mbmMaster);

  const pkwtChecked = renderAgreementHtml(pkwtTpl, checkedPayload, mbmMaster);
  assert.ok(pkwtChecked.includes('3514122006840004'));
  assert.ok(pkwtChecked.includes('KT 260199'));
  assert.ok(pkwtChecked.includes('Produksi'));
  assert.ok(pkwtChecked.includes('Ketentuan khusus test'));

  const pbHtml = renderAgreementHtml(pbWageTpl, checkedPayload, mbmMaster);
  assert.ok(pbHtml.includes('787.681'), 'Shortfall 787.681 must appear in PB Wage template');

  assert.equal(extractDocSequence('184/PKWT/XI/2026'), '184');
  assert.equal(inferDurationMonths('2026-11-22', '2027-11-21', 6), 12);
});

test('buildDashboardAttentionItems routes PKWT items to contracts and non-PKWT items to their menus, and Contracts sits under Employee Directory', () => {
  const attention = buildDashboardAttentionItems({
    referenceDate: '2026-11-15',
    employees: [
      { id: 'emp-1', full_name: 'Siti', employment_status: 'KONTRAK', contract_end_date: '2026-11-28', address: 'Gempol' }
    ],
    interviews: [
      { id: 'int-1', applicant_id: 'app-pass', candidate_name: 'Budi', interview_stage: 'Final Interview', decision: 'Accepted' }
    ],
    applicants: [
      { id: 'app-pass', full_name: 'Budi', stage: 'hired' },
      { id: 'app-disc', full_name: 'Rina', stage: 'application_submitted' },
      { id: 'app-wait-int', full_name: 'Joko', stage: 'disc_completed' }
    ],
    stage1Leads: [
      { id: 'lead-1', full_name: 'Andi', recommendation: 'Recommended' }
    ],
    invitedCandidates: []
  });

  const byId = Object.fromEntries(attention.map(a => [a.id, a]));
  assert.equal(byId['pkwt-expiring']?.targetView, 'contracts');
  assert.equal(byId['pkwt-final-interview']?.targetView, 'contracts');
  assert.equal(byId['leads-recommended']?.targetView, 'stage1');
  assert.equal(byId['candidates-awaiting-disc']?.targetView, 'stage2');
  assert.equal(byId['candidates-awaiting-interview']?.targetView, 'interview');

  const indexHtml = fs.readFileSync('index.html', 'utf8');
  const empPos = indexHtml.indexOf('data-view="employees"');
  const contractsPos = indexHtml.indexOf('data-view="contracts"');
  assert.ok(empPos > 0 && contractsPos > empPos, 'Contracts nav item must be placed below Employee Directory');
});

import {
  formatContractCode,
  computeNextDocSequence,
  buildContractUpdateRequestPayload,
  applyContractCancellationRollback,
  resolveDefaultContractStartDate,
  addDaysIso
} from '../assets/js/contract-logic.js';
import {
  LEAD_IMPORT_HEADERS,
  LEAD_IMPORT_SAMPLE_ROW,
  parseLeadImportRows,
  CANDIDATE_IMPORT_HEADERS,
  CANDIDATE_IMPORT_SAMPLE_ROW,
  parseCandidateImportRows
} from '../assets/js/workspace-logic.js';

test('Signature block renders ALL CAPS {{nama_hrd_ttd}} only in signatures while body retains {{nama_hrd}} normal case', () => {
  const masters = JSON.parse(fs.readFileSync('assets/contracts/company-masters.json', 'utf8'));
  const mbmMaster = masters.find(m => m.id === 'comp-mbm');

  const payload = buildAgreementPayload({
    docSequence: '202',
    signingDate: '2026-11-22',
    durationMonths: 12,
    hrName: 'Diana Anita Sari',
    hrSignatureTitle: 'Manager HR GA',
    employeeName: 'Budi Santoso',
    employeePosition: 'Operator CNC',
    employeeAddress: 'Pasuruan',
    cashWageAmount: 4400000
  }, mbmMaster);

  for (const file of ['01-pkwt.html', '02-pb-pembayaran-upah.html', '03-pb-pembayaran-upah-lembur.html', '04-pb-penyelesaian-upah.html', '05-pb-penyelesaian-lembur.html']) {
    const tpl = fs.readFileSync(`assets/contracts/${file}`, 'utf8');
    assert.ok(tpl.includes('{{nama_hrd_ttd}}'), `${file} must use {{nama_hrd_ttd}} in signature block`);
    assert.ok(tpl.includes('{{nama_hrd}}'), `${file} must keep {{nama_hrd}} in party description`);
    const rendered = renderAgreementHtml(tpl, payload, mbmMaster);
    assert.ok(rendered.includes('Diana Anita Sari'), `${file} must render normal-case Diana Anita Sari in party body`);
    assert.ok(rendered.includes('DIANA ANITA SARI'), `${file} must render uppercase DIANA ANITA SARI in signature`);
    assert.ok(rendered.includes('Manager HR GA'), `${file} must render Manager HR GA signature title`);
  }
});

test('computeNextDocSequence auto-increments continuously across interviews, requests, history, and saved sequence', () => {
  assert.equal(computeNextDocSequence({}), '001');
  assert.equal(computeNextDocSequence({
    interviews: [{ contract_number: '184/PKWT/XI/2026' }, { contract_number: '201/PKWT/XI/2026' }],
    contractRequests: [{ docSequence: '202', status: 'pending' }],
    contractHistory: [{ docSequence: '205', status: 'cancelled' }, { docSequence: '203', status: 'applied' }],
    lastDocSequence: 204
  }), '205');
});

test('buildContractUpdateRequestPayload and applyContractCancellationRollback cleanly restore previous employee & interview data', () => {
  const emp = {
    id: 'emp-1',
    employee_no: 'ST 250112',
    position: 'Operator CNC',
    department: 'Produksi',
    address: 'Pandaan',
    employment_status: 'KONTRAK',
    contract_start_date: '2025-11-28',
    contract_end_date: '2026-11-27',
    salary: 4400000
  };
  const intv = {
    id: 'int-1',
    contract_number: '088/PKWT/XI/2025',
    contract_start_date: '2025-11-28',
    contract_end_date: '2026-11-27',
    contract_duration_months: 12,
    salary: 4400000,
    official_position: 'Operator CNC'
  };

  const req = buildContractUpdateRequestPayload({
    record: { employeeId: 'emp-1', interviewId: 'int-1' },
    config: { docSequence: '202', signingDate: '2026-11-28', durationMonths: 12, cashWageAmount: 5500000, employeeName: 'Hendra Wijaya', employeePosition: 'Senior CNC', employeeAddress: 'Gempol' },
    payload: { docSequence: '202', signingDate: '2026-11-28', durationMonths: 12, endDate: '2027-11-27' },
    currentEmployee: emp,
    currentInterview: intv,
    requestedBy: 'Diana Anita Sari'
  });

  assert.equal(req.status, 'pending');
  assert.equal(req.contractNumber, formatContractCode('202', '2026-11-28', 'PKWT'));
  assert.equal(req.previousSnapshot.employee.contract_end_date, '2026-11-27');
  assert.equal(req.previousSnapshot.employee.salary, 4400000);

  const modifiedEmp = { ...emp, position: 'Senior CNC', contract_start_date: '2026-11-28', contract_end_date: '2027-11-27', salary: 5500000 };
  const modifiedIntv = { ...intv, contract_number: '202/PKWT/XI/2026', contract_end_date: '2027-11-27', salary: 5500000 };
  const historyEntry = {
    id: 'hist-1',
    status: 'applied',
    employeeId: 'emp-1',
    interviewId: 'int-1',
    previousSnapshot: req.previousSnapshot
  };

  const rollback = applyContractCancellationRollback(historyEntry, { employees: [modifiedEmp], interviews: [modifiedIntv] });
  assert.equal(rollback.updatedEmployees[0].position, 'Operator CNC');
  assert.equal(rollback.updatedEmployees[0].contract_end_date, '2026-11-27');
  assert.equal(rollback.updatedEmployees[0].salary, 4400000);
  assert.equal(rollback.updatedInterviews[0].contract_number, '088/PKWT/XI/2025');
  assert.throws(() => applyContractCancellationRollback({ ...historyEntry, status: 'cancelled' }), /already been cancelled/);
});

test('parseLeadImportRows and parseCandidateImportRows validate templates and parse spreadsheet payloads accurately', () => {
  assert.equal(LEAD_IMPORT_HEADERS.length, 5);
  const leadParsed = parseLeadImportRows([
    LEAD_IMPORT_SAMPLE_ROW,
    { 'Applicant Name': '', Position: 'CNC' }
  ]);
  assert.equal(leadParsed.rows.length, 1);
  assert.equal(leadParsed.errors.length, 1);
  assert.equal(leadParsed.rows[0].full_name, 'Rizky Pratama');
  assert.equal(leadParsed.rows[0].recommendation, 'Recommended');

  assert.ok(CANDIDATE_IMPORT_HEADERS.length >= 109, 'Candidate List import must include all Candidate List columns');
  assert.ok(CANDIDATE_IMPORT_HEADERS.includes("Mother's Name"));
  assert.ok(CANDIDATE_IMPORT_HEADERS.includes('Work Experience 1 · Company Name'));
  assert.ok(CANDIDATE_IMPORT_HEADERS.includes('Company Knowledge'));
  const candParsed = parseCandidateImportRows([
    CANDIDATE_IMPORT_SAMPLE_ROW,
    { 'Full Name': 'Invalid NIK', 'NIK (16 Digits)': '1234', Position: 'QC' }
  ]);
  assert.equal(candParsed.rows.length, 1);
  assert.equal(candParsed.errors.length, 1);
  assert.equal(candParsed.rows[0].nik, '3514122006840004');
  assert.equal(candParsed.rows[0].application_data.gender, 'L');
  assert.equal(candParsed.rows[0].application_data.tanggal_lahir, '1994-06-20');
  assert.ok(candParsed.rows[0].application_data.ibu_nama, 'Extended family column must parse into application_data');
  assert.ok(candParsed.rows[0].application_data.kerja1_perusahaan, 'Work experience columns must parse into application_data');
});

test('UI & CSS enforce removed KPIs/Remarks/guides, Root Admin submenus, and 1st-column-only sticky freeze', () => {
  const indexHtml = fs.readFileSync('index.html', 'utf8');
  const adminJs = fs.readFileSync('assets/js/admin.js', 'utf8');
  const contractModalJs = fs.readFileSync('assets/js/contract-modal.js', 'utf8');
  const appCss = fs.readFileSync('assets/css/app.css', 'utf8');

  assert.ok(indexHtml.includes('data-view="contractSettings"'), 'Contract Settings submenu must exist');
  assert.ok(indexHtml.includes('data-view="systemImport"'), 'Data Import submenu must exist');

  assert.ok(!adminJs.includes('<th>REMARKS</th>'), 'Lead Register Remarks column must be removed');
  assert.ok(!adminJs.includes('data-stage1-rec'), 'Lead Register remarks select must be removed');
  assert.ok(!adminJs.includes('invited-kpis'), 'Invited KPI cards must be removed');
  assert.ok(!adminJs.includes('contracts-kpi-strip'), 'Contracts KPI cards must be removed');
  assert.ok(!adminJs.includes('attention-head-sub'), 'Needs Attention explanatory subtitle must be removed');
  assert.ok(!adminJs.includes('window.confirm'), 'Native window.confirm must not be used');

  assert.ok(!contractModalJs.includes('pkwt-umk-banner'), 'Contract modal UMK guide banner must be removed');
  assert.ok(!contractModalJs.includes('Wage &amp; UMK Compliance Rule'), 'Contract modal Section 3 must be removed');
  assert.ok(!contractModalJs.includes('name="hrName"'), 'Contract modal HR Signer Name input must be removed');
  assert.ok(!contractModalJs.includes('name="endDate"'), 'Contract modal Contract End Date input must be removed');
  assert.ok(!contractModalJs.includes('pkwt-print-frame'), 'Hidden iframe print must be replaced by DOM print stage');
  assert.ok(contractModalJs.includes('pkwt-print-stage'), 'In-page DOM print stage must exist');

  assert.match(appCss, /\.data-table th:first-child,\s*\.data-table td:first-child/, 'Global first-column freeze rule must exist');
  assert.doesNotMatch(appCss, /\.data-table[^\n]*nth-child\(2\)/, 'No .data-table second column must be frozen');
  assert.doesNotMatch(appCss, /nth-child\(2\)[^{]*\{[^}]*(position\s*:\s*sticky|left\s*:)/, 'Second column must NOT have sticky/left freeze');
});

test('PKWT print is print-only with inline Sync to Employee Directory button and zero approval queue', async () => {
  const { buildPkwtPrintPackageHtml, buildDirectContractSyncPayloads } = await import('../assets/js/contract-logic.js');
  const doc1 = '<html><head><style>@page{size:letter portrait;} .pkwt-page{width:8.5in;}</style></head><body><div class="pkwt-page">DOC 1 PKWT</div></body></html>';
  const doc2 = '<html><head><style>@page{size:letter portrait;} .pkwt-page{width:8.5in;}</style></head><body><div class="pkwt-page">DOC 2 PB</div></body></html>';
  const pkgHtml = buildPkwtPrintPackageHtml([doc1, doc2], { title: 'Hendra Wijaya — 2 Contract Documents' });

  assert.ok(pkgHtml.includes('Print / Save PDF'), 'PKWT print tab must include Print / Save PDF toolbar button');
  assert.ok(pkgHtml.includes('DOC 1 PKWT') && pkgHtml.includes('DOC 2 PB'), 'Package HTML must include all rendered documents');
  assert.equal((pkgHtml.match(/class="pkwt-print-sheet"/g) || []).length, 2, 'Package HTML must wrap each sheet separately');
  assert.ok(pkgHtml.includes('window.print()'), 'Package HTML must run foreground window.print() inside the opened tab');

  const printJs = fs.readFileSync('assets/js/print.js', 'utf8');
  assert.ok(!printJs.includes('tab.print()'), 'print.js must not invoke cross-window tab.print() from backgrounded opener');
  assert.ok(printJs.includes('print-app-toolbar'), 'Application Print tab must include explicit Print / Save PDF toolbar');

  const contractModalJs = fs.readFileSync('assets/js/contract-modal.js', 'utf8');
  assert.ok(contractModalJs.includes('buildPkwtPrintPackageHtml'), 'contract-modal.js must build print package for dedicated tab');
  assert.ok(contractModalJs.includes("window.open('', '_blank')"), 'contract-modal.js must open dedicated print tab synchronously');

  const adminJs = fs.readFileSync('assets/js/admin.js', 'utf8');
  assert.ok(!adminJs.includes('openPostPrintEmployeeUpdateModal'), 'Post-print modal must be removed');
  assert.ok(!adminJs.includes('data-approve-creq'), 'Approval panel buttons must be removed');
  assert.ok(adminJs.includes('data-sync-employee'), 'Contracts table must render inline Sync to Employee Directory button');
  assert.ok(adminJs.includes('Sync to Employee Directory'), 'Contracts table must label sync button clearly');

  const sync = buildDirectContractSyncPayloads({
    record: { queueKey: 'emp:e1', employeeId: 'e1', fullName: 'Hendra Wijaya', ktpNik: '3514122006840004' },
    config: { docSequence: '205', signingDate: '2026-11-22', durationMonths: 12, employeeNo: 'KT 205', cashWageAmount: 5500000, employeePosition: 'Senior CNC', employeeAddress: 'Pandaan' },
    payload: { docSequence: '205', signingDate: '2026-11-22', durationMonths: 12 },
    currentEmployee: { id: 'e1', employee_no: 'KT 205', full_name: 'Hendra Wijaya', position: 'CNC' },
    appliedBy: 'Diana Anita Sari'
  });
  assert.equal(sync.employeePayload.ktp_nik, '3514122006840004');
  assert.equal('employee_nik' in sync.employeePayload, false, 'employeePayload must use ktp_nik column, not employee_nik');
  assert.equal(sync.historyEntry.contractNumber, '205/PKWT/XI/2026');
  assert.equal(sync.historyEntry.status, 'applied');

  const pkwtTpl = fs.readFileSync('assets/contracts/01-pkwt.html', 'utf8');
  assert.match(pkwtTpl, /size:\s*8\.27in\s+12\.5in/i, '01-pkwt.html must configure 8.27in x 12.5in F4+Legal safe box');
  assert.match(pkwtTpl, /8\.27in/, '01-pkwt.html must constrain sheet width to F4-safe 8.27in');
  assert.match(pkwtTpl, /font-family:\s*Arial/i, '01-pkwt.html must use Arial font');
  assert.ok(pkwtTpl.includes('Halaman 1 dari 3 halaman'), '01-pkwt.html must include Page 1 footer');
  assert.ok(pkwtTpl.includes('Halaman 2 dari 3 halaman'), '01-pkwt.html must include Page 2 footer');
  assert.ok(pkwtTpl.includes('Halaman 3 dari 3 halaman'), '01-pkwt.html must include Page 3 footer');
  assert.equal((pkwtTpl.match(/Paraf_______/g) || []).length, 3, '01-pkwt.html must render Paraf footer on all 3 pages');

  const masters = JSON.parse(fs.readFileSync('assets/contracts/company-masters.json', 'utf8'));
  const mbmMaster = masters.find(m => m.id === 'comp-mbm');
  const rmlMaster = masters.find(m => m.id === 'comp-rml');

  const mbmPkwt = renderAgreementHtml(pkwtTpl, buildAgreementPayload({
    docSequence: '184',
    signingDate: '2026-11-02',
    durationMonths: 6,
    employeeName: 'Agus Nur Wahid',
    employeePosition: 'Foreman Packing',
    employeeAddress: 'Dusun III Sukajai',
    cashWageAmount: 5500000
  }, mbmMaster), mbmMaster);
  assert.ok(mbmPkwt.includes('PT. MITRA BINAMANDIRI MAKMUR'));
  assert.ok(mbmPkwt.includes('mitra@mitrabina.com'));
  assert.ok(mbmPkwt.includes('industri mebel'));
  assert.ok(!mbmPkwt.includes('MORE THAN WOOD'));
  // Mitra page splits: 1.c is on Page 2, Pasal 8 is on Page 3
  const mbmPages = mbmPkwt.split('HALAMAN ');
  assert.ok(mbmPages[1].includes('1. HAK PIHAK KEDUA') && !mbmPages[1].includes('Ketentuan Undang – undang Ketenagakerjaan yang berlaku'));
  assert.ok(mbmPages[2].includes('start="3"') && mbmPages[2].includes('PASAL 7') && !mbmPages[2].includes('PASAL 8'));
  assert.ok(mbmPages[3].includes('PASAL 8') && mbmPages[3].includes('PASAL 9') && mbmPages[3].includes('PASAL 10'));

  const rmlPkwt = renderAgreementHtml(pkwtTpl, buildAgreementPayload({
    docSequence: '183',
    signingDate: '2026-11-22',
    durationMonths: 6,
    employeeName: 'Ergi Syahrial Putra',
    employeePosition: 'Site Supervisor',
    employeeAddress: 'Pekayon Rt 09 Rw 08',
    cashWageAmount: 5500000
  }, rmlMaster), rmlMaster);
  assert.ok(fs.existsSync('assets/img/logo-reholz-green.png'), 'Original ReHolz green logo asset must exist');
  assert.ok(!pkwtTpl.includes('<svg'), '01-pkwt.html must use original ReHolz PNG asset instead of rewritten SVG');
  assert.ok(rmlPkwt.includes('PT. RADIN MITRA LESTARI'));
  assert.ok(rmlPkwt.includes('logo-reholz-green.png'));
  assert.ok(rmlPkwt.includes('Jl. Raya Gununggangsir - Pandaan No. 25 RT.02 RW.05, Randupitu'));
  assert.ok(rmlPkwt.includes('(0343) 632 266'));
  assert.ok(rmlPkwt.includes('konstruksi'));
  // ReHolz page splits: 1.c on Page 1, Pasal 8 on Page 2, Pasal 9 starts Page 3
  const rmlPages = rmlPkwt.split('HALAMAN ');
  assert.ok(rmlPages[1].includes('Ketentuan Undang – undang Ketenagakerjaan yang berlaku'));
  assert.ok(rmlPages[2].includes('PASAL 7') && rmlPages[2].includes('PASAL 8'));
  assert.ok(rmlPages[3].includes('PASAL 9') && !rmlPages[3].includes('PASAL 8'));

  assert.equal(addDaysIso('2026-11-30', 1), '2026-12-01');
  assert.equal(
    resolveDefaultContractStartDate({ sourceType: 'expiring_contract', contractStartDate: '2025-12-01', contractEndDate: '2026-11-30' }),
    '2026-12-01',
    'Expiring employee default start date must be contractEndDate + 1 day'
  );
  assert.equal(
    resolveDefaultContractStartDate({ sourceType: 'final_interview', contractStartDate: '2026-12-05', workStartDate: '2026-12-05', contractEndDate: '2027-12-04' }),
    '2026-12-05',
    'Final Interview default start date must use workStartDate / contractStartDate'
  );
  assert.ok(contractModalJs.includes('bindSafeModalClose'), 'PKWT modal must guard against closing on text drag-selection');

  assert.deepEqual(
    CONTRACT_DOCUMENTS.map(d => d.title),
    ['PKWT', 'PB Upah', 'PB Upah Lembur', 'PB Penyelesaian Upah', 'PB Penyelesaian Upah Lembur']
  );

  for (const tpl of [
    'assets/contracts/02-pb-pembayaran-upah.html',
    'assets/contracts/03-pb-pembayaran-upah-lembur.html',
    'assets/contracts/04-pb-penyelesaian-upah.html',
    'assets/contracts/05-pb-penyelesaian-lembur.html'
  ]) {
    const html = fs.readFileSync(tpl, 'utf8');
    assert.match(html, /font-family:\s*Arial/i, `${tpl} must use Arial font`);
    assert.match(html, /size:\s*8\.27in\s+12\.5in/i, `${tpl} must configure 8.27in x 12.5in F4+Legal safe box`);
    assert.match(html, /8\.27in/, `${tpl} must constrain sheet width to F4-safe 8.27in`);
    assert.ok(html.includes('Halaman 1 dari 2 halaman'), `${tpl} must include Page 1 footer`);
    assert.ok(html.includes('Halaman 2 dari 2 halaman'), `${tpl} must include Page 2 footer`);
    assert.equal((html.match(/Paraf_______/g) || []).length, 2, `${tpl} must include Paraf footer on both pages`);
    assert.equal((html.match(/HALAMAN \d DARI 2/g) || []).length, 2, `${tpl} must structure exactly 2 pages`);
  }
});

test('parseDiscImportRows, Tracking XLSX export formatters, Recruitment Settings & clean /apply UI are valid', async () => {
  const {
    DISC_IMPORT_HEADERS,
    DISC_IMPORT_SAMPLE_ROW,
    parseDiscImportRows,
    buildUnifiedTrackingRows,
    buildRecruitmentConclusionSummary,
    buildTrackingExportRows,
    buildConclusionExportRows
  } = await import('../assets/js/workspace-logic.js');
  const {
    DISTRICTS_BY_CITY,
    DEFAULT_VACANCIES,
    calculateCandidateScore,
    buildStage1WhatsAppUrl,
    buildShareUrl
  } = await import('../assets/js/vacancy-logic.js');
  const {
    DEFAULT_APPLY_SCHEMA,
    DEFAULT_STAGE2_SCHEMA,
    normalizeApplySchema,
    normalizeStage2Schema
  } = await import('../assets/js/form-schema.js');

  assert.equal(DISC_IMPORT_HEADERS.length, 50);
  const discParsed = parseDiscImportRows([
    DISC_IMPORT_SAMPLE_ROW,
    { 'NIK (16 Digits)': '1234', 'Full Name': 'Invalid NIK' }
  ]);
  assert.equal(discParsed.rows.length, 1);
  assert.equal(discParsed.errors.length, 1);
  assert.equal(discParsed.rows[0].nik, '3514122006840004');
  assert.equal(discParsed.rows[0].answers.length, 24);
  assert.ok(['D', 'I', 'S', 'C'].includes(discParsed.rows[0].result.hurufDominan));

  const tRows = buildUnifiedTrackingRows({
    applicants: [{ id: 'a1', full_name: 'Faisal', nik: '3514122006840004', position: 'Spray', stage: 'disc_completed', created_at: '2026-11-20T01:00:00Z', disc_submissions: [{ completed_at: '2026-11-20T02:00:00Z' }] }],
    stage1Leads: [{ id: 's1', full_name: 'Faisal', position: 'Spray', source: 'Instagram', created_at: '2026-11-19T01:00:00Z' }],
    interviews: [],
    employees: [],
    invitedCandidates: []
  });
  const exportedTracking = buildTrackingExportRows(tRows);
  assert.equal(exportedTracking.length, 1);
  assert.equal(exportedTracking[0]['Candidate Name'], 'Faisal');
  assert.equal(exportedTracking[0].Position, 'Spray');

  const summary = buildRecruitmentConclusionSummary({
    positions: ['Spray'],
    cvScreenings: [{ position: 'Spray', screening_count: 5 }],
    invitedCandidates: [],
    stage1Leads: [],
    applicants: [{ id: 'a1', full_name: 'Faisal', nik: '3514122006840004', position: 'Spray', stage: 'disc_completed', disc_submissions: [{ completed_at: '2026-11-20T02:00:00Z' }] }],
    interviews: [],
    employees: []
  });
  const exportedSummary = buildConclusionExportRows(summary);
  assert.ok(exportedSummary.length >= 2);
  assert.equal(exportedSummary[0].Position, 'Spray');
  assert.equal(exportedSummary[0]['CV Screening'], 5);
  assert.equal(exportedSummary[exportedSummary.length - 1].No, 'TOTAL');

  assert.ok(Object.keys(DISTRICTS_BY_CITY).includes('Pasuruan'));
  const spray = DEFAULT_VACANCIES.find(v => v.name === 'Spray');
  const scored = calculateCandidateScore(spray, 'Pasuruan', 'Bangil', {});
  assert.ok(scored.locationScore >= 0);
  assert.ok(scored.totalScore >= 0);

  const waUrl = buildStage1WhatsAppUrl({
    name: 'Fasial',
    position: 'Spray',
    city: 'Pasuruan',
    district: 'Bangil',
    experience: {
      'Pernah nyepray apa?': 'Kayu',
      'Pengalamannya di mana?': 'pirknr'
    }
  }, null, null, '29df58ea-cd3e-4b7a-86fa-dfcc81f5a127', '6281234567890');
  const waText = decodeURIComponent(waUrl.split('text=')[1] || '');
  assert.ok(waText.includes('Yth. HRD\nPT. MITRA BINAMANDIRI MAKMUR'));
  assert.ok(waText.includes('Nama kandidat: Fasial'));
  assert.ok(waText.includes('PENGALAMAN KERJA\n* Pernah nyepray apa?: Kayu'));
  assert.ok(waText.includes('Referensi: 29df58ea-cd3e-4b7a-86fa-dfcc81f5a127\n\nTerimakasih'));

  assert.ok(buildShareUrl('https://example.com/apply/', 'Spray', 'Instagram').includes('posisi=Spray'));
  assert.equal(normalizeApplySchema(DEFAULT_APPLY_SCHEMA).fields.length, 5);
  assert.ok(normalizeStage2Schema(DEFAULT_STAGE2_SCHEMA).positions.length >= 5);

  const applyHtml = fs.readFileSync('apply/index.html', 'utf8');
  assert.ok(applyHtml.includes('Lamaran Berhasil Terkirim'));
  assert.ok(applyHtml.includes('WAJIB KONFIRMASI WA'));
  assert.ok(applyHtml.includes('Konfirmasi WhatsApp HR'));
  assert.ok(!applyHtml.includes('#016172') && !applyHtml.includes('#FBF9EA'));

  const adminJs = readAdminBundleText();
  assert.ok(!adminJs.includes('emsifa.com'), 'Desktop admin must never call emsifa.com');
  assert.ok(adminJs.includes('renderRecruitmentSettings'), 'Desktop admin must include Recruitment Settings');

  const applicantJs = fs.readFileSync('assets/js/applicant.js', 'utf8');
  assert.ok(applicantJs.includes('MAX_REGION_CACHE_ENTRIES'), 'Mobile /form/ must enforce bounded region cache');

  assert.equal(fs.existsSync('karir-main'), false, 'Legacy /karir-main directory must be removed');
  assert.equal(fs.existsSync('HRIS-MBM-HTML-Kit (1)'), false, 'Legacy HRIS kit folder must be removed');
  if (fs.existsSync('public')) {
    assert.ok(fs.existsSync('public/assets/aistudio'), 'Public folder may only exist when holding system-managed attachments');
  }
});

test('Optimization helpers: buildWorkspaceIndexes parity, memoized DISC, pagination, and caret currency input', async () => {
  const {
    buildWorkspaceIndexes,
    getMemoizedDiscResult,
    paginateRows,
    preserveCaretCurrencyValue,
    deriveCandidateProgress,
    resolveLeadUnifiedStatus,
    buildInvitedCandidatesViewRows,
    buildUnifiedTrackingRows,
    buildRecruitmentConclusionSummary
  } = await import('../assets/js/workspace-logic.js');

  const answers = Array.from({ length: 24 }, (_, idx) => ({ most: idx % 4, least: (idx + 2) % 4 }));
  const applicants = [
    {
      id: 'app-1',
      full_name: 'Sari Dewi',
      nik: '3514122006840004',
      position: 'CNC',
      stage: 'disc_completed',
      created_at: '2026-11-10T08:00:00Z',
      application_data: { telepon: '081234567890' },
      disc_submissions: [{ id: 'disc-1', answers, completed_at: '2026-11-11T09:00:00Z' }]
    },
    {
      id: 'app-2',
      full_name: 'Sari Dewi',
      nik: '3514122006840004',
      position: 'QA',
      stage: 'application_submitted',
      duplicated_from: 'app-1',
      created_at: '2026-11-12T08:00:00Z',
      disc_submissions: []
    }
  ];
  const employees = [{ id: 'emp-1', applicant_id: 'app-1', full_name: 'Sari Dewi', nik: '3514122006840004' }];
  const interviews = [
    { id: 'int-1', applicant_id: 'app-1', candidate_nik: '3514122006840004', interview_stage: 'HR 1', interview_date: '2026-11-13', decision: 'Recommended', created_at: '2026-11-13T08:00:00Z' }
  ];
  const invitedCandidates = [
    { id: 'inv-1', linked_applicant_id: 'app-1', linked_stage1_id: 'lead-1', candidate_name: 'Sari Dewi', applied_position: 'CNC', source: 'Glints', status: 'Responded', invite_date: '2026-11-09' }
  ];
  const stage1Leads = [
    { id: 'lead-1', full_name: 'Sari Dewi', position: 'CNC', whatsapp: '+62 812-3456-7890', source: 'Glints', recommendation: 'Recommended', created_at: '2026-11-08T08:00:00Z' },
    { id: 'lead-2', full_name: 'Rudi Hartono', position: 'Driver', whatsapp: '089876543210', source: 'Instagram', recommendation: 'Pending', created_at: '2026-11-09T08:00:00Z' }
  ];

  const indexes = buildWorkspaceIndexes({ applicants, employees, interviews, invitedCandidates, stage1Leads });

  assert.deepEqual(
    deriveCandidateProgress(applicants[1], interviews, null, null, { applicants }),
    deriveCandidateProgress(applicants[1], interviews, null, null, { applicants, indexes })
  );
  assert.equal(
    resolveLeadUnifiedStatus(stage1Leads[0], { applicants, interviews, employees, invitedCandidates }).label,
    resolveLeadUnifiedStatus(stage1Leads[0], { applicants, interviews, employees, invitedCandidates, indexes }).label
  );
  assert.deepEqual(
    buildInvitedCandidatesViewRows({ manualInvites: invitedCandidates, applicants, stage1Leads }),
    buildInvitedCandidatesViewRows({ manualInvites: invitedCandidates, applicants, stage1Leads, indexes })
  );
  assert.deepEqual(
    buildUnifiedTrackingRows({ applicants, stage1Leads, interviews, employees, invitedCandidates }),
    buildUnifiedTrackingRows({ applicants, stage1Leads, interviews, employees, invitedCandidates, indexes })
  );
  assert.deepEqual(
    buildRecruitmentConclusionSummary({ positions: ['CNC', 'QA'], cvScreenings: [], invitedCandidates, stage1Leads, applicants, interviews, employees }),
    buildRecruitmentConclusionSummary({ positions: ['CNC', 'QA'], cvScreenings: [], invitedCandidates, stage1Leads, applicants, interviews, employees, indexes })
  );

  // Memoized DISC computation
  let computeCalls = 0;
  const spyCompute = ans => {
    computeCalls++;
    return computeDisc(ans);
  };
  const discObj = { id: 'd-memo', answers };
  const first = getMemoizedDiscResult(discObj, spyCompute);
  const second = getMemoizedDiscResult(discObj, spyCompute);
  assert.equal(first, second);
  assert.equal(computeCalls, 1);
  // Changing answers reference recomputes once
  discObj.answers = [...answers];
  getMemoizedDiscResult(discObj, spyCompute);
  assert.equal(computeCalls, 2);

  // Pagination bounds
  const emptyPage = paginateRows([], 3, 50);
  assert.equal(emptyPage.totalItems, 0);
  assert.equal(emptyPage.totalPages, 1);
  assert.equal(emptyPage.page, 1);
  assert.deepEqual(emptyPage.items, []);

  const list120 = Array.from({ length: 120 }, (_, i) => i + 1);
  const page2 = paginateRows(list120, 2, 50);
  assert.equal(page2.startIndex, 51);
  assert.equal(page2.endIndex, 100);
  assert.equal(page2.totalPages, 3);
  assert.equal(page2.items.length, 50);

  const clamped = paginateRows(list120, 99, 50);
  assert.equal(clamped.page, 3);
  assert.equal(clamped.items.length, 20);

  const allPage = paginateRows(list120, 2, 'all');
  assert.equal(allPage.page, 1);
  assert.equal(allPage.totalPages, 1);
  assert.equal(allPage.items.length, 120);

  // Caret-preserving currency input
  const insertedMid = preserveCaretCurrencyValue('5.1879.681', 6); // inserted '9' after '5.187'
  assert.equal(insertedMid.formatted, '51.879.681');
  assert.equal(insertedMid.caretPos, 6); // right after '9' in '51.879'

  const endTyped = preserveCaretCurrencyValue('4500000', null);
  assert.equal(endTyped.formatted, '4.500.000');
  assert.equal(endTyped.caretPos, 9);
});

test('SQL migrations v5, v6, and v8 match frontend tables, home_base/company_entity columns, and attendance reset SQL', () => {
  const v5Sql = fs.readFileSync('database/migrations/20261122_hrga_workspace_v5.sql', 'utf8');
  const v6Sql = fs.readFileSync('database/migrations/20261123_hrga_workspace_v6.sql', 'utf8');
  const v8Sql = fs.readFileSync('database/migrations/20261124_hrga_v8_dk_integration_and_clear_attendance.sql', 'utf8');

  assert.match(v5Sql, /contract_history[\s\S]*DEFAULT gen_random_uuid\(\)::text/);
  assert.match(v5Sql, /applied_by_name/);
  assert.match(v5Sql, /cancelled_by_name/);

  for (const tbl of [
    'attendance_upload_batches',
    'attendance_raw_events',
    'attendance_calendar_days',
    'staff_conditional_holidays',
    'staff_attendance_reviews',
    'employee_leave_balances',
    'driver_daily_schedules',
    'stationery_items',
    'stationery_movements'
  ]) {
    assert.ok(v6Sql.includes(`public.${tbl}`), `v6 migration must define ${tbl}`);
  }
  assert.ok(v6Sql.includes('public.record_stationery_transaction('), 'v6 migration must define record_stationery_transaction RPC');
  assert.ok(v6Sql.includes('employee_no text NOT NULL'), 'staff_conditional_holidays must include employee_no column');

  assert.ok(v8Sql.includes('home_base text NOT NULL DEFAULT'), 'v8 migration must add home_base column');
  assert.ok(v8Sql.includes('company_entity text NOT NULL DEFAULT'), 'v8 migration must add company_entity column');
  assert.ok(v8Sql.includes("'REHOLZ'") && v8Sql.includes("'MITRA'"), 'v8 migration must normalize MITRA/REHOLZ');
  assert.ok(v8Sql.includes('DELETE FROM public.attendance_raw_events'), 'v8 migration must clear attendance_raw_events');
  assert.ok(v8Sql.includes('DELETE FROM public.attendance_upload_batches'), 'v8 migration must clear attendance_upload_batches');
});

test('Casing rules (Proper Case PKWT body, UPPERCASE signatures/Employee Directory), Contract Year auto-sync, Salary Tier, Tracking notes, Date Sort & Friendly Errors work accurately', async () => {
  const { toProperCase, renderAgreementHtml: renderTpl } = await import('../assets/js/hris-renderer.js');
  const { normalizeSalaryTier, resolveSalaryByTier, getContractPackageInfo, buildContractWorkspaceQueue: buildQueue } = await import('../assets/js/contract-logic.js');
  const { normalizeEmployeeRecordUppercase, buildUnifiedTrackingRows: buildTracking } = await import('../assets/js/workspace-logic.js');
  const { parseSortableDateMs, formatAppError } = await import('../assets/js/common.js');

  // Req 9: Proper Case for PKWT body, UPPERCASE for signatures and Employee Directory
  assert.equal(toProperCase('bUdI sAnToSo'), 'Budi Santoso');
  assert.equal(toProperCase('JL. GUNUNG GANGSIR RT 02/RW 05, GEMPOL'), 'Jl. Gunung Gangsir RT 02/RW 05, Gempol');

  const masters = JSON.parse(fs.readFileSync('assets/contracts/company-masters.json', 'utf8'));
  const mbmMaster = masters.find(m => m.id === 'comp-mbm');
  const pkwtTpl = fs.readFileSync('assets/contracts/01-pkwt.html', 'utf8');
  const renderedPkwt = renderTpl(pkwtTpl, {
    docSequence: '012',
    signingDate: '2027-02-15',
    durationMonths: 12,
    employeeName: 'budi SANTOSO',
    employeeAddress: 'DESA RANDUPITU RT 01/RW 02, GEMPOL',
    employeePosition: 'Operator Produksi',
    cashWageAmount: 5187681,
    currUmkYear: 2026,
    prevUmkYear: 2025,
    currUmkAmount: 5187681,
    prevUmkAmount: 4866890,
    hrName: 'Diana Anita Sari'
  }, mbmMaster);

  assert.ok(renderedPkwt.includes('Budi Santoso'), 'PKWT party name must be Proper Case');
  assert.ok(renderedPkwt.includes('Desa Randupitu RT 01/RW 02, Gempol'), 'PKWT address must be Proper Case');
  assert.ok(renderedPkwt.includes('BUDI SANTOSO'), 'PKWT signature name must be UPPERCASE');
  assert.ok(renderedPkwt.includes('DIANA ANITA SARI'), 'PKWT HR signature name must be UPPERCASE');
  // Req 11: Contract year auto-syncs to 2027 while UMK statutory year remains 2026
  assert.ok(renderedPkwt.includes('Tahun 2027') || renderedPkwt.includes('tahun 2027') || renderedPkwt.includes('2027'), 'PKWT contract year must follow signingDate');
  // Req 8: Pure black ink & signature space
  assert.ok(pkwtTpl.includes('#000000'));
  assert.ok(pkwtTpl.includes('height: 108px') || pkwtTpl.includes('height:108px'));

  const upperEmp = normalizeEmployeeRecordUppercase({
    employee_no: 'kt 270101',
    full_name: 'budi santoso',
    department: 'produksi indoor',
    position: 'operator cnc',
    address: 'desa randupitu rt 01/rw 02',
    birth_place: 'KAB. PASURUAN',
    gender: 'LAKI-LAKI',
    religion: 'ISLAM',
    education: 'sma',
    employment_status: 'kontrak'
  });
  assert.equal(upperEmp.employee_no, 'KT 270101');
  assert.equal(upperEmp.full_name, 'BUDI SANTOSO');
  assert.equal(upperEmp.department, 'PRODUKSI INDOOR');
  assert.equal(upperEmp.position, 'OPERATOR CNC');
  assert.equal(upperEmp.address, 'Desa Randupitu RT 01/RW 02');
  assert.equal(upperEmp.birth_place, 'Kab. Pasuruan');
  assert.equal(upperEmp.gender, 'Laki-laki');
  assert.equal(upperEmp.religion, 'Islam');
  assert.equal(upperEmp.education, 'SMA');
  assert.equal(upperEmp.employment_status, 'KONTRAK');

  // Req 14 & 15: Salary tier conditional resolution & Contract Package display
  assert.equal(normalizeSalaryTier('', null, 5187681), 'umk_or_above');
  assert.equal(normalizeSalaryTier('below_umk', 4400000, 5187681), 'below_umk');
  assert.equal(resolveSalaryByTier({ salaryTier: 'umk_or_above', manualSalary: 4000000, currUmkAmount: 5187681 }), 5187681);
  assert.equal(resolveSalaryByTier({ salaryTier: 'below_umk', manualSalary: 4400000, currUmkAmount: 5187681 }), 4400000);
  assert.equal(getContractPackageInfo('umk_or_above', 5187681, 5187681).packageLabel, 'PKWT Only');
  assert.equal(getContractPackageInfo('below_umk', 4400000, 5187681).packageLabel, '5 Rangkap');

  // Req 12: official_department carried into contract queue
  const queueWithDept = buildQueue({
    referenceDate: '2026-11-15',
    employees: [],
    interviews: [
      { id: 'int-d1', applicant_id: 'app-d1', candidate_name: 'Rina', interview_stage: 'Final Interview', decision: 'Accepted', official_position: 'Admin', official_department: 'FINANCE', salary_tier: 'umk_or_above', work_start_date: '2026-12-01' }
    ],
    applicants: [{ id: 'app-d1', full_name: 'Rina', nik: '3514000000000099', position: 'Admin' }]
  });
  assert.equal(queueWithDept.rows[0].department, 'FINANCE');
  assert.equal(queueWithDept.rows[0].salaryTier, 'umk_or_above');

  // Req 13: Tracking rows preserve stage notes & print.js renders .stage-note
  const tracked = buildTracking({
    applicants: [{ id: 'app-n1', full_name: 'Sari', nik: '3514000000000088', position: 'QC', stage: 'stage4_pending', created_at: '2026-11-01T00:00:00Z' }],
    interviews: [{ applicant_id: 'app-n1', interview_stage: 'HR 1', interview_date: '2026-11-03', decision: 'Recommended', notes: 'Pengalaman QC bagus' }],
    employees: [],
    stage1Leads: [],
    invitedCandidates: []
  });
  assert.equal(tracked[0].hr1.notes, 'Pengalaman QC bagus');
  const printJsText = fs.readFileSync('assets/js/print.js', 'utf8');
  const adminJsText = fs.readFileSync('assets/js/admin.js', 'utf8');
  assert.ok(printJsText.includes('subnote') && printJsText.includes('cell.notes'), 'print.js must render stage notes under date');
  assert.ok(adminJsText.includes('stage-note') && adminJsText.includes('cell.notes'), 'admin.js must render stage notes under date');

  // Req 3: Chronological date parser handles ISO, DD-MM-YYYY, DD/MM/YYYY, and ID/EN short months
  const d1 = parseSortableDateMs('05-11-2004');
  const d2 = parseSortableDateMs('2019-06-15');
  const d3 = parseSortableDateMs('18 Agu 2024');
  const d4 = parseSortableDateMs('10/01/2026');
  assert.ok(d1 < d2 && d2 < d3 && d3 < d4, 'Parsed dates must sort strictly chronologically');
  assert.equal(parseSortableDateMs('-'), null);

  // Bug B: Friendly error formatting for PostgreSQL / PostgREST error codes
  assert.match(formatAppError({ code: '42501', message: 'permission denied for table portal_settings' }), /42501/);
  assert.match(formatAppError({ code: '23505', message: 'duplicate key value' }), /duplikat/i);
  assert.match(formatAppError({ code: 'PGRST204', message: 'Could not find column' }), /migrasi/i);
});

test('Candidate List strips address type prefix and MS-Word template editor helpers safely rebuild/adjust spacing', async () => {
  const { stripAddressTypePrefix, formatEmployeeExportRow } = await import('../assets/js/workspace-logic.js');
  const {
    normalizeContractTemplateOverrides,
    extractContractTemplateParts,
    scopeMasterEditorCss,
    adjustSignatureSpacingInHtml,
    rebuildContractTemplateHtml
  } = await import('../assets/js/contract-logic.js');

  assert.equal(stripAddressTypePrefix('Taman Puspa blok C12', 'Perumahan'), 'Taman Puspa blok C12');
  assert.equal(stripAddressTypePrefix('Perumahan Taman Puspa blok C12', 'Perumahan'), 'Taman Puspa blok C12');
  assert.equal(stripAddressTypePrefix('Dusun Krajan Timur', 'Dusun'), 'Krajan Timur');
  assert.equal(stripAddressTypePrefix('Jl. Gunung Gangsir', 'Jalan'), 'Jl. Gunung Gangsir');

  const exportRow = formatEmployeeExportRow({
    employee_no: 'kt 270999',
    full_name: 'siti aminah',
    department: 'qc packing',
    position: 'staff qc',
    address: 'PERUMAHAN TAMAN PUSPA BLOK C12',
    birth_place: 'SIDOARJO',
    gender: 'PEREMPUAN',
    religion: 'ISLAM',
    education: 's1',
    employment_status: 'kontrak',
    home_base: 'pasuruan',
    company_entity: 'mitra'
  });
  assert.equal(exportRow.Nama, 'SITI AMINAH');
  assert.equal(exportRow.Alamat, 'Perumahan Taman Puspa Blok C12');
  assert.equal(exportRow['Tempat Lahir'], 'Sidoarjo');
  assert.equal(exportRow['Jenis Kelamin'], 'Perempuan');
  assert.equal(exportRow.Agama, 'Islam');
  assert.equal(exportRow.Pendidikan, 'S1');

  const pkwtHtml = fs.readFileSync('assets/contracts/01-pkwt.html', 'utf8');
  const parts = extractContractTemplateParts(pkwtHtml);
  assert.ok(parts.styleCss.includes('.pkwt-signature-section'));
  assert.ok(parts.bodyHtml.includes('{{nama_karyawan}}'));
  const scopedCss = scopeMasterEditorCss('html, body { background: #fff; }', '#cme-wysiwyg-stage');
  assert.ok(scopedCss.includes('#cme-wysiwyg-stage'));
  assert.ok(!/\bbody\b/.test(scopedCss));

  const added = adjustSignatureSpacingInHtml(parts.bodyHtml, 2);
  const spacerMatches = added.match(/contract-editor-spacer/g) || [];
  assert.equal(spacerMatches.length, 2);
  const removedOne = adjustSignatureSpacingInHtml(added, -1);
  assert.equal((removedOne.match(/contract-editor-spacer/g) || []).length, 1);

  const rebuilt = rebuildContractTemplateHtml(pkwtHtml, removedOne);
  assert.ok(rebuilt.includes('<!DOCTYPE html>') && rebuilt.includes('contract-editor-spacer'));
  const rebuiltWithLogo = rebuildContractTemplateHtml(pkwtHtml, '<img class="kop-reholz-logo" data-tpl-src="{{logo_reholz_url}}" src="./assets/img/logo-reholz-green.png" alt="ReHolz" />');
  assert.ok(rebuiltWithLogo.includes('src="{{logo_reholz_url}}"') && !rebuiltWithLogo.includes('data-tpl-src'));
  const normalized = normalizeContractTemplateOverrides({ '01-pkwt': rebuilt, invalid_key: '<div>x</div>' });
  assert.equal(Object.keys(normalized).length, 1);
  assert.ok(normalized['01-pkwt'].includes('contract-editor-spacer'));
});

test('Dashboard hard cache reset clears caches, service workers, IndexedDB, local/session storage and builds fresh reload URL', async () => {
  const {
    buildFreshReloadUrl,
    resetAllBrowserCachesAndStorage
  } = await import('../assets/js/cache.js');

  assert.equal(
    buildFreshReloadUrl('http://localhost:3000/?foo=1#sec', { preserveDemo: false, nowMs: 12345 }),
    'http://localhost:3000/?_fresh=12345'
  );
  assert.equal(
    buildFreshReloadUrl('http://localhost:3000/?demo=1&nonroot=1&stale=9#dash', { preserveDemo: true, nowMs: 99999 }),
    'http://localhost:3000/?demo=1&nonroot=1&_fresh=99999'
  );

  const deletedCaches = [];
  const unregistered = [];
  const deletedDbs = [];
  let localCleared = false;
  let sessionCleared = false;
  let beforeCleared = false;
  let signedOut = false;

  const summary = await resetAllBrowserCachesAndStorage({
    cachesApi: {
      keys: async () => ['hrga-workspace-app-assets-old', 'other-cache'],
      delete: async name => { deletedCaches.push(name); return true; }
    },
    serviceWorkerApi: {
      getRegistrations: async () => [
        { unregister: async () => { unregistered.push('sw-1'); return true; } },
        { unregister: async () => { unregistered.push('sw-2'); return true; } }
      ]
    },
    idbFactory: {
      deleteDatabase: name => {
        deletedDbs.push(name);
        const req = {};
        queueMicrotask(() => req.onsuccess?.());
        return req;
      }
    },
    localStore: { clear: () => { localCleared = true; } },
    sessionStore: { clear: () => { sessionCleared = true; } },
    onBeforeClear: () => { beforeCleared = true; },
    onSignOut: async () => { signedOut = true; }
  });

  assert.equal(beforeCleared, true);
  assert.equal(signedOut, true);
  assert.equal(summary.cachesDeleted, 2);
  assert.deepEqual(deletedCaches, ['hrga-workspace-app-assets-old', 'other-cache']);
  assert.equal(summary.workersUnregistered, 2);
  assert.equal(summary.idbDeleted, true);
  assert.deepEqual(deletedDbs, ['hrga-workspace-cache-db']);
  assert.equal(summary.localStorageCleared, true);
  assert.equal(summary.sessionStorageCleared, true);
  assert.equal(localCleared, true);
  assert.equal(sessionCleared, true);

  // Graceful fallback even if Cache Storage or SW APIs reject
  const resilient = await resetAllBrowserCachesAndStorage({
    cachesApi: { keys: async () => { throw new Error('blocked'); } },
    serviceWorkerApi: null,
    idbFactory: null,
    localStore: { clear: () => { localCleared = 'again'; } },
    sessionStore: { clear: () => { sessionCleared = 'again'; } }
  });
  assert.equal(resilient.cachesDeleted, 0);
  assert.equal(resilient.localStorageCleared, true);
  assert.equal(localCleared, 'again');

  const adminJs = fs.readFileSync('assets/js/admin.js', 'utf8');
  assert.ok(adminJs.includes('dashboard-hard-reset-btn'), 'Dashboard must expose hard cache reset button');
  assert.ok(adminJs.includes('resetAllBrowserCachesAndStorage'), 'Dashboard reset button must call resetAllBrowserCachesAndStorage');
});

test('Lead Register ID lookup handles numeric and UUID string IDs and Stage 1 remote delete avoids silent 0-row RLS failures', async () => {
  const leads = [
    { id: 42, full_name: 'Numeric Lead' },
    { id: 'uuid-abc-1', full_name: 'UUID Lead' }
  ];
  assert.equal(findStage1LeadById(leads, '42')?.full_name, 'Numeric Lead');
  assert.equal(findStage1LeadById(leads, 'uuid-abc-1')?.full_name, 'UUID Lead');
  assert.equal(findStage1LeadById(leads, 'missing'), null);

  // 1. Direct delete succeeds with returned id row and triggers CV cleanup
  const removedPaths = [];
  const directSupabase = {
    from: table => {
      assert.equal(table, 'candidate_stage1_applications');
      return {
        delete: () => ({
          eq: (col, val) => {
            assert.equal(col, 'id');
            assert.equal(val, 'uuid-abc-1');
            return {
              select: () => Promise.resolve({ data: [{ id: 'uuid-abc-1' }], error: null })
            };
          }
        })
      };
    },
    storage: {
      from: bucket => {
        assert.equal(bucket, 'candidate-stage1-cv');
        return {
          remove: async paths => {
            removedPaths.push(...paths);
            return { data: paths, error: null };
          }
        };
      }
    }
  };
  const directRes = await deleteStage1LeadRemote(directSupabase, {
    id: 'uuid-abc-1',
    cv_path: 'stage1-cv/uuid-abc-1/cv.pdf'
  });
  assert.deepEqual(directRes, { deleted: true, viaRpc: false });
  assert.deepEqual(removedPaths, ['stage1-cv/uuid-abc-1/cv.pdf']);

  // 2. Silent 0-row PostgREST RLS response (data: [], error: null) triggers RPC fallback
  let rpcCalledWith = null;
  const silentRlsWithRpcFallback = {
    from: () => ({
      delete: () => ({
        eq: () => ({
          select: () => Promise.resolve({ data: [], error: null })
        })
      })
    }),
    rpc: async (fn, params) => {
      rpcCalledWith = { fn, params };
      return { data: 1, error: null };
    }
  };
  const rpcRes = await deleteStage1LeadRemote(silentRlsWithRpcFallback, { id: 42 });
  assert.deepEqual(rpcRes, { deleted: true, viaRpc: true });
  assert.deepEqual(rpcCalledWith, { fn: 'delete_stage1_application', params: { p_id: '42' } });

  // 3. When both direct delete and RPC report 0 deleted rows or missing RPC, throw explicitly (never fake success)
  const silentBlockedBoth = {
    from: () => ({
      delete: () => ({
        eq: () => ({
          select: () => Promise.resolve({ data: [], error: null })
        })
      })
    }),
    rpc: async () => ({ data: 0, error: { message: 'Could not find the function public.delete_stage1_application(p_id) in the schema cache' } })
  };
  await assert.rejects(
    () => deleteStage1LeadRemote(silentBlockedBoth, { id: 'lead-1' }),
    /20261126_hrga_v11_stage1_delete_rls\.sql/
  );

  // 4. Migration v11 and admin.js integration assertions
  const v11Sql = fs.readFileSync('database/migrations/20261126_hrga_v11_stage1_delete_rls.sql', 'utf8');
  assert.ok(v11Sql.includes('candidate_stage1_admin_delete'), 'v11 SQL must define admin DELETE policy on candidate_stage1_applications');
  assert.ok(v11Sql.includes('delete_stage1_application'), 'v11 SQL must define SECURITY DEFINER delete_stage1_application RPC');

  const adminJs = fs.readFileSync('assets/js/admin.js', 'utf8');
  assert.ok(adminJs.includes('deleteStage1LeadRemote'), 'admin.js must use deleteStage1LeadRemote for Lead Register delete');
  assert.ok(adminJs.includes('findStage1LeadById'), 'admin.js must use findStage1LeadById for Stage 1 row lookups');
  assert.ok(adminJs.includes('DEMO_DISMISSED_STAGE1_KEY'), 'admin.js must persist dismissed demo Stage 1 leads across refreshes');
});

test('/apply supports Surabaya & Gresik districts, conditional showWhen branching, and recruitment XLSX export/import', async () => {
  const {
    DISTRICTS_BY_CITY,
    isPrimaryDistrictMatch,
    isQuestionVisible,
    calculateVacancyMaxScore,
    calculateCandidateScore,
    buildStage1WhatsAppMessage,
    buildDistrictReferenceRows,
    buildRecruitmentExportSheets,
    parseRecruitmentImportRows
  } = await import('../assets/js/vacancy-logic.js');

  assert.equal(DISTRICTS_BY_CITY.Surabaya.length, 31);
  assert.equal(DISTRICTS_BY_CITY.Gresik.length, 18);
  assert.equal(isPrimaryDistrictMatch(['Surabaya - Rungkut'], 'Surabaya', 'Rungkut'), true);
  assert.equal(isPrimaryDistrictMatch(['Gresik - Driyorejo'], 'Gresik', 'Driyorejo'), true);

  const vacancy = {
    id: 'branch-pos',
    name: 'Operator Mesin',
    active: true,
    primaryDistricts: ['Surabaya - Rungkut', 'Gresik - Driyorejo'],
    primaryLocationScore: 20,
    otherLocationScore: 5,
    questions: [
      {
        id: 'q1',
        label: 'Punya pengalaman kerja pabrik?',
        type: 'dropdown',
        required: true,
        options: [
          { label: 'Ya', score: 30 },
          { label: 'Belum pernah', score: 10 }
        ]
      },
      {
        id: 'q2',
        label: 'Jika Ya, sebutkan jenis mesin',
        type: 'text',
        required: true,
        filledScore: 25,
        showWhen: { questionId: 'q1', operator: 'equals', value: 'Ya' }
      },
      {
        id: 'q3',
        label: 'Jika Ya + mesin CNC, lama pengalaman?',
        type: 'dropdown',
        required: true,
        showWhen: { questionId: 'q2', operator: 'includes', value: 'CNC' },
        options: [
          { label: '> 1 tahun', score: 25 },
          { label: '< 1 tahun', score: 10 }
        ]
      },
      {
        id: 'q4',
        label: 'Jika Belum pernah, bersedia training 2 minggu?',
        type: 'dropdown',
        required: true,
        showWhen: { questionId: 'q1', operator: 'equals', value: 'Belum pernah' },
        options: [
          { label: 'Bersedia', score: 15 },
          { label: 'Tidak', score: 0 }
        ]
      }
    ]
  };

  // Mutually exclusive branches (Ya path max = 30+25+25 = 80 vs Belum pernah path max = 10+15 = 25) + loc 20 = 100
  assert.equal(calculateVacancyMaxScore(vacancy), 100);

  // Branch A active + transitive q3 active
  const ansA = { q1: 'Ya', q2: 'Bubut & CNC Milling', q3: '> 1 tahun', q4: 'Bersedia' };
  assert.equal(isQuestionVisible(vacancy.questions[1], ansA, vacancy.questions), true);
  assert.equal(isQuestionVisible(vacancy.questions[2], ansA, vacancy.questions), true);
  assert.equal(isQuestionVisible(vacancy.questions[3], ansA, vacancy.questions), false);

  const scoreA = calculateCandidateScore(vacancy, 'Surabaya', 'Rungkut', ansA);
  // Even though ansA has stale q4='Bersedia', q4 is hidden so its 15 pts must NOT count: 20 + 30 + 25 + 25 = 100
  assert.equal(scoreA.totalScore, 100);
  assert.equal(scoreA.questionBreakdown.some(item => item.id === 'q4'), false);

  // Branch B active -> q2 & q3 both transitively hidden
  const ansB = { q1: 'Belum pernah', q2: 'CNC', q3: '> 1 tahun', q4: 'Bersedia' };
  assert.equal(isQuestionVisible(vacancy.questions[1], ansB, vacancy.questions), false);
  assert.equal(isQuestionVisible(vacancy.questions[2], ansB, vacancy.questions), false);
  assert.equal(isQuestionVisible(vacancy.questions[3], ansB, vacancy.questions), true);

  const scoreB = calculateCandidateScore(vacancy, 'Gresik', 'Driyorejo', ansB);
  assert.equal(scoreB.totalScore, 20 + 10 + 15);

  const waText = buildStage1WhatsAppMessage({
    position: 'Operator Mesin',
    name: 'Budi',
    phone: '0812345',
    city: 'Surabaya',
    district: 'Rungkut',
    source: 'Instagram',
    experience: ansB
  }, vacancy);
  assert.ok(waText.includes('bersedia training 2 minggu'));
  assert.ok(!waText.includes('sebutkan jenis mesin'));

  // Cycle protection in isQuestionVisible
  const cyclic = [
    { id: 'c1', type: 'text', showWhen: { questionId: 'c2', operator: 'equals', value: 'x' } },
    { id: 'c2', type: 'text', showWhen: { questionId: 'c1', operator: 'equals', value: 'x' } }
  ];
  assert.equal(isQuestionVisible(cyclic[0], { c1: 'x', c2: 'x' }, cyclic), false);

  // District reference rows cover all 6 cities (Pasuruan+Sidoarjo+Malang+Mojokerto+Surabaya+Gresik = 154)
  const refRows = buildDistrictReferenceRows();
  assert.equal(refRows.length, 154);
  assert.ok(refRows.some(r => r.Token_Primary_Districts === 'Surabaya - Rungkut'));
  assert.ok(refRows.some(r => r.Token_Primary_Districts === 'Gresik - Driyorejo'));

  // Recruitment XLSX sheet export/import round-trip preserves branching showWhen
  const exported = buildRecruitmentExportSheets([vacancy], DISTRICTS_BY_CITY);
  const reimported = parseRecruitmentImportRows(exported.vacancyRows, exported.questionRows);
  assert.equal(reimported.errors.length, 0);
  assert.equal(reimported.vacancies.length, 1);
  assert.equal(reimported.vacancies[0].questions.length, 4);
  assert.deepEqual(reimported.vacancies[0].questions[1].showWhen, {
    questionId: reimported.vacancies[0].questions[0].id,
    operator: 'equals',
    value: 'Ya'
  });
  assert.equal(calculateVacancyMaxScore(reimported.vacancies[0]), 100);

  // Verify /apply/index.html & admin.js wire these properly and CSS removes backdrop blur
  const applyHtml = fs.readFileSync('apply/index.html', 'utf8');
  assert.ok(applyHtml.includes('isQuestionVisible'), '/apply must evaluate conditional visibility dynamically');
  assert.ok(applyHtml.includes('Object.keys(DISTRICTS_BY_CITY)'), '/apply must derive city dropdown dynamically from DISTRICTS_BY_CITY');

  const appCss = fs.readFileSync('assets/css/app.css', 'utf8');
  const wsCss = fs.readFileSync('assets/css/workspace.css', 'utf8');
  assert.ok(!/backdrop-filter:\s*blur/i.test(appCss), 'app.css must not use expensive backdrop-filter blur');
  assert.ok(!/backdrop-filter:\s*blur/i.test(wsCss), 'workspace.css must not use expensive backdrop-filter blur');
});

test('/apply Stage 1 RLS anon client, Tempat tinggal saat ini label, and flexible 0-question handling', async () => {
  const {
    DEFAULT_APPLY_SCHEMA,
    normalizeApplySchema
  } = await import('../assets/js/form-schema.js');
  const {
    calculateCandidateScore,
    buildStage1WhatsAppMessage
  } = await import('../assets/js/vacancy-logic.js');

  const locDefault = DEFAULT_APPLY_SCHEMA.fields.find(f => f.id === 'location');
  assert.equal(locDefault.label, 'Kabupaten / Kota (Tempat tinggal saat ini)');

  const upgraded = normalizeApplySchema({
    fields: [
      { id: 'position', label: 'Posisi yang dilamar', system: true, enabled: true, required: true },
      { id: 'name', label: 'Nama lengkap', system: true, enabled: true, required: true },
      { id: 'location', label: 'Kabupaten / Kota & Kecamatan', system: true, enabled: true, required: true }
    ]
  });
  const upgradedLoc = upgraded.fields.find(f => f.id === 'location');
  assert.equal(upgradedLoc.label, 'Kabupaten / Kota (Tempat tinggal saat ini)');

  // Zero-question vacancy still scores cleanly
  const zeroVacancy = {
    id: 'helper',
    name: 'Helper',
    active: true,
    primaryDistricts: ['Pasuruan - Pandaan'],
    primaryLocationScore: 20,
    otherLocationLabel: 'Area lain',
    otherLocationScore: 10,
    questions: []
  };
  const zeroScore = calculateCandidateScore(zeroVacancy, 'Pasuruan', 'Pandaan', {});
  assert.equal(zeroScore.totalScore, 20);
  assert.equal(zeroScore.maxScore, 20);
  assert.equal(zeroScore.recommended, true);

  // WhatsApp message omits location when location is disabled in applySchema
  const noLocSchema = normalizeApplySchema({
    fields: [
      { id: 'position', label: 'Posisi', system: true, enabled: true, required: true },
      { id: 'name', label: 'Nama', system: true, enabled: true, required: true },
      { id: 'location', label: 'Kabupaten / Kota (Tempat tinggal saat ini)', system: true, enabled: false, required: false }
    ]
  });
  const waNoLoc = buildStage1WhatsAppMessage({
    name: 'Andi',
    position: 'Helper',
    city: '',
    district: ''
  }, zeroVacancy, noLocSchema, 'ref-1');
  assert.ok(!waNoLoc.includes('Kabupaten/Kota:'));

  const applyHtml = fs.readFileSync('apply/index.html', 'utf8');
  assert.ok(applyHtml.includes('createPublicSupabaseClient'), '/apply must use anonymous public client');
  assert.ok(applyHtml.includes('submit_stage1_application_public'), '/apply must include Stage 1 RPC fallback');
  assert.ok(applyHtml.includes('Tempat tinggal saat ini'), '/apply must show Tempat tinggal saat ini on Kabupaten / Kota');
  assert.ok(applyHtml.includes('hasStep2Questions'), '/apply must skip Step 2 cleanly when vacancy has 0 questions');

  const supabaseJs = fs.readFileSync('assets/js/supabase.js', 'utf8');
  assert.ok(supabaseJs.includes('export function createPublicSupabaseClient'), 'supabase.js must export createPublicSupabaseClient');

  const v12Sql = fs.readFileSync('database/migrations/20261128_hrga_v12_stage1_apply_rls.sql', 'utf8');
  assert.ok(v12Sql.includes('candidate_stage1_cv_public_insert'), 'v12 SQL must allow public CV upload');
  assert.ok(v12Sql.includes('candidate_stage1_public_insert'), 'v12 SQL must allow public Stage 1 insert');
  assert.ok(v12Sql.includes('submit_stage1_application_public'), 'v12 SQL must define submit_stage1_application_public RPC');
});

test('Lead Register columns, WhatsApp auto Final Interview (Sent to OS), Contract 1/5 rangkap, User Menu Permissions, and PWA assets meet all requirements', async () => {
  const {
    DEFAULT_INTERVIEW_PICS,
    buildCandidateWhatsAppHref,
    buildStage1WhatsAppFinalInterviewPayload,
    extractLeadQaAnswers,
    PORTAL_MENU_GROUPS,
    resolveAllowedViewsForProfile,
    isViewAllowedForProfile
  } = await import('../assets/js/workspace-logic.js');

  assert.equal(DEFAULT_INTERVIEW_PICS['Final Interview']?.name, 'Samsul Hariyadi');
  assert.equal(buildCandidateWhatsAppHref('0812-3456-7890'), 'https://wa.me/6281234567890');
  assert.equal(buildCandidateWhatsAppHref(''), '');

  const qaList = extractLeadQaAnswers({
    full_name: 'Rizky Pratama',
    position: 'CNC',
    source: 'Jobstreet',
    city: 'Pasuruan',
    district: 'Bangil',
    whatsapp: '081234560011',
    experience_details: {
      cncMachine: 'CNC 3-Axis',
      company: 'PT Karya',
      duration: 'Lebih dari 6 bulan',
      _scoring: {
        questionBreakdown: [
          { id: 'cncMachine', label: 'Pernah mengoperasikan mesin CNC apa?', answer: 'CNC 3-Axis', points: 25, maxPoints: 25 },
          { id: 'company', label: 'Pengalamannya di mana?', answer: 'PT Karya', points: 0, maxPoints: 0 },
          { id: 'duration', label: 'Berapa lama pengalaman?', answer: 'Lebih dari 6 bulan', points: 45, maxPoints: 45 }
        ]
      }
    }
  });
  assert.equal(qaList.length, 3);
  assert.ok(!qaList.some(q => /tempat tinggal|posisi|sumber informasi|whatsapp/i.test(q.question)));

  const waPayload = buildStage1WhatsAppFinalInterviewPayload(
    { id: 'lead-1', full_name: 'Rizky Pratama', position: 'CNC', whatsapp: '081234560011' },
    [{ id: 'emp-sh', employee_no: 'ST 1001', full_name: 'SAMSUL HARIYADI' }],
    '2026-12-02'
  );
  assert.equal(waPayload.interview_stage, 'Final Interview');
  assert.equal(waPayload.decision, 'Sent to OS');
  assert.equal(waPayload.pic_employee_id, 'emp-sh');
  assert.equal(waPayload.pic_name.toUpperCase(), 'SAMSUL HARIYADI');
  assert.equal(waPayload.notes, '');
  assert.equal(waPayload.official_position, '');
  assert.equal(waPayload.assigned_nik, '');

  const waFallback = buildStage1WhatsAppFinalInterviewPayload(
    { id: 'lead-2', full_name: 'Andi Wijaya', position: 'CNC', whatsapp: '081234560022' },
    [],
    '2026-12-02'
  );
  assert.equal(waFallback.pic_name, 'Samsul Hariyadi');

  const adminJs = fs.readFileSync('assets/js/admin.js', 'utf8');
  const stage1HeaderMatch = adminJs.match(/<th>APPLICANT NAME<\/th><th>POSITION<\/th><th>SOURCE<\/th><th>SCORE<\/th><th>ACTION<\/th><th>CV<\/th><th>STATUS<\/th><th>TEMPAT TINGGAL<\/th>/);
  assert.ok(stage1HeaderMatch, 'Lead Register must render exact column order ending with Tempat Tinggal before Q1..QN');
  assert.ok(adminJs.includes('triggerStage1WhatsAppFinalInterview'));

  // Contract dropdown strictly 1 rangkap & 5 rangkap, no UMK guide sentence
  const contractModalJs = fs.readFileSync('assets/js/contract-modal.js', 'utf8');
  const adminModalsJs = fs.readFileSync('assets/js/admin-modals.js', 'utf8');
  assert.ok(!contractModalJs.includes('Nominal gaji harus kurang dari UMK aktif'));
  assert.ok(!contractModalJs.includes('pkwt-umk-tier-hint'));
  assert.ok(!adminModalsJs.includes('int-salary-tier-hint'));
  assert.ok(contractModalJs.includes('>5 rangkap</option>'));
  assert.ok(contractModalJs.includes('>1 rangkap</option>'));
  assert.ok(adminModalsJs.includes('>5 rangkap</option>'));
  assert.ok(adminModalsJs.includes('>1 rangkap</option>'));
  assert.ok(adminModalsJs.includes('enhanceSearchableSelect'));

  // Flexible user menu permissions
  assert.ok(PORTAL_MENU_GROUPS.length >= 5);
  const rootAllowed = resolveAllowedViewsForProfile({ username: 'ST 210608', isRootAdmin: true }, {});
  assert.ok(rootAllowed.has('userManagement') && rootAllowed.has('stationeryInput'));
  const customMap = { st250112: ['dashboard', 'stage1', 'stationeryInput'] };
  const staffAllowed = resolveAllowedViewsForProfile({ employeeNik: 'ST 250112', isRootAdmin: false }, customMap);
  assert.deepEqual([...staffAllowed].sort(), ['dashboard', 'stage1', 'stationeryInput']);
  assert.equal(isViewAllowedForProfile('stage1', { employeeNik: 'ST 250112', isRootAdmin: false }, customMap), true);
  assert.equal(isViewAllowedForProfile('stage2', { employeeNik: 'ST 250112', isRootAdmin: false }, customMap), false);
  assert.equal(isViewAllowedForProfile('userManagement', { employeeNik: 'ST 250112', isRootAdmin: false }, customMap), false);

  // PWA manifest, icons, install button & auto-update
  const manifest = JSON.parse(fs.readFileSync('manifest.webmanifest', 'utf8'));
  assert.equal(manifest.id, './');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.short_name.length <= 12);
  assert.ok(manifest.icons.some(i => i.sizes === '192x192' && i.purpose === 'any'));
  assert.ok(manifest.icons.some(i => i.sizes === '512x512' && i.purpose === 'maskable'));
  assert.ok(fs.existsSync('assets/img/pwa-192.png'));
  assert.ok(fs.existsSync('assets/img/pwa-512.png'));
  assert.ok(fs.existsSync('assets/img/pwa-maskable-512.png'));
  assert.ok(fs.existsSync('assets/img/apple-touch-icon.png'));

  const indexHtml = fs.readFileSync('index.html', 'utf8');
  assert.ok(indexHtml.includes('href="manifest.webmanifest"'));
  assert.ok(indexHtml.includes('href="assets/img/apple-touch-icon.png"'));
  assert.ok(indexHtml.includes('data-pwa-install="1"'));
  assert.ok(indexHtml.includes('pwa-update-banner'));

  const swJs = fs.readFileSync('sw.js', 'utf8');
  assert.ok(swJs.includes("type: 'SW_UPDATED'"));
});

test('Lead Register Q&A cells render answers outside 2-line clamp so long questions never hide candidate answers', () => {
  const adminJs = fs.readFileSync('assets/js/admin.js', 'utf8');
  const stage1Section = adminJs.slice(
    adminJs.indexOf('function renderStage1RecordCard('),
    adminJs.indexOf('async function openStage1LeadDetailById(')
  );
  assert.ok(stage1Section.includes('col-qa-cell'));
  assert.ok(stage1Section.includes('class="table-subline qa-question-line"'));
  assert.ok(stage1Section.includes('class="qa-answer-line"'));
  assert.ok(
    !stage1Section.includes('class="cell-clamp-2" title="${esc(`${qa.question}: ${qa.answer}`)}"><small class="table-subline">${esc(qa.question)}</small>${esc(qa.answer)}'),
    'Lead Register Q&A cells must not wrap question + answer in shared 2-line clamp'
  );

  const appCss = fs.readFileSync('assets/css/app.css', 'utf8');
  assert.ok(appCss.includes('.qa-question-line'));
  assert.ok(appCss.includes('.qa-answer-line'));
});

test('ReHolz candidate portals preserve original PNG logo, theme tokens, and lightweight styling', () => {
  const reholzPages = [
    'reholz/apply/index.html',
    'reholz/form/index.html',
    'reholz/disc/index.html'
  ];
  for (const page of reholzPages) {
    assert.ok(fs.existsSync(page), `${page} must exist`);
    const html = fs.readFileSync(page, 'utf8');
    assert.ok(html.includes('logo-reholz-green.png'), `${page} must reference original PNG ReHolz logo`);
    assert.ok(!/<svg[\s\S]*reholz/i.test(html), `${page} must not rewrite logo into SVG`);
    assert.ok(html.includes('brand-reholz'), `${page} must include brand-reholz class`);
    assert.ok(html.includes('#007850'), `${page} must use ReHolz #007850 theme color`);
  }
  assert.ok(fs.existsSync('assets/js/apply-stage1.js'));

  const reholzCss = fs.readFileSync('assets/css/reholz-theme.css', 'utf8');
  assert.ok(reholzCss.includes('#007850'));
  assert.ok(reholzCss.includes('filter: none'));
  assert.ok(!reholzCss.includes('backdrop-filter: blur'), 'reholz-theme.css must stay lightweight without backdrop-filter blur');

  // Preserve Mitra portals completely intact
  for (const mitraPage of ['apply/index.html', 'form/index.html', 'disc/index.html']) {
    assert.ok(fs.existsSync(mitraPage), `${mitraPage} must remain intact for Mitra`);
    const html = fs.readFileSync(mitraPage, 'utf8');
    assert.ok(html.includes('logo-mitra.png'), `${mitraPage} must keep Mitra logo`);
  }

  // Ensure GitHub Pages (/ws/) subpath is never stripped by root-absolute links
  const applicantJs = fs.readFileSync('assets/js/applicant.js', 'utf8');
  assert.ok(!applicantJs.includes("baseHref='/reholz/disc/'"), 'applicant.js must resolve disc URL relative to site root for GitHub Pages /ws/');
  const err404Html = fs.readFileSync('404.html', 'utf8');
  assert.ok(err404Html.includes('apply/reholz') && !err404Html.includes("'tahap-4': 'spm'"));
});

test('ReHolz WhatsApp formatter and admin dashboard handle _brand cleanly', async () => {
  const {
    buildShareUrl,
    buildStage1WhatsAppMessage
  } = await import('../assets/js/vacancy-logic.js');

  const reholzShareUrl = buildShareUrl('https://example.com/reholz/apply/', 'CNC', 'Instagram', { brand: 'reholz' });
  assert.ok(reholzShareUrl.includes('posisi=CNC'));
  assert.ok(reholzShareUrl.includes('sumber=Instagram'));
  assert.ok(reholzShareUrl.includes('brand=reholz'));

  const waReholz = buildStage1WhatsAppMessage({
    name: 'Budi Santoso',
    position: 'CNC',
    city: 'Pasuruan',
    district: 'Purwosari',
    brand: 'reholz',
    experience: {
      _brand: 'reholz',
      _company: 'REHOLZ',
      cncMachine: 'CNC Router'
    }
  });
  assert.ok(waReholz.includes('PT. RADIN MITRA LESTARI (REHOLZ)'));
  assert.ok(!waReholz.includes('_brand'));
  assert.ok(!waReholz.includes('_company'));
  assert.ok(waReholz.includes('CNC Router'));

  const adminJs = fs.readFileSync('assets/js/admin.js', 'utf8');
  assert.ok(adminJs.includes("key.startsWith('_')"));
  assert.ok(adminJs.includes('candidateBrandBadgeHtml'));
  assert.ok(adminJs.includes('dash-brand-filter'));
  assert.ok(adminJs.includes('Sinkronkan dengan HRMS'));
});

test('HRMS sync logic handles 18-column round-trip, normalization without false diffs, and approval queue plan', async () => {
  const {
    HRMS_SYNC_FIELDS,
    mapHrmsRowToWorkspaceEmployee,
    formatWorkspaceEmployeeToHrmsRow,
    computeHrmsSyncComparison,
    buildHrmsSyncExecutionPlan
  } = await import('../assets/js/hrms-sync-logic.js');

  assert.equal(HRMS_SYNC_FIELDS.length, 18);

  const mapped = mapHrmsRowToWorkspaceEmployee({
    _rowNumber: 12,
    NAMA: 'andi wijaya',
    NIK: 'st 240101',
    DEPARTEMENT: 'produksi',
    'TGL MASUK': '01/03/2025',
    JABATAN: 'operator',
    'MULAI KONTRAK': '01/03/2025',
    'KONTRAK BERAKHIR': '01/03/2026',
    ALAMAT: 'Jl. Malang No. 5',
    NIK2: '3514010101990001',
    'TEMPAT LAHIR': 'Pasuruan',
    'TANGGAL LAHIR': '1999-01-01',
    'NO. TELP': '+628123456789',
    STATUS: 'KONTRAK',
    PENDIDIKAN: 'smk',
    'JENIS KELAMIN': 'Laki-laki',
    AGAMA: 'Islam',
    'HOME BASE': 'Pasuruan',
    PERUSAHAAN: 'Reholz'
  });
  assert.equal(mapped.full_name, 'ANDI WIJAYA');
  assert.equal(mapped.employee_no, 'ST 240101');
  assert.equal(mapped.join_date, '2025-03-01');
  assert.equal(mapped.company_entity, 'REHOLZ');
  assert.equal(mapped._hrmsRowNumber, 12);

  const exportedHrms = formatWorkspaceEmployeeToHrmsRow(mapped, null);
  assert.equal(exportedHrms.NAMA, 'ANDI WIJAYA');
  assert.equal(exportedHrms.NIK, 'ST 240101');
  assert.equal(exportedHrms.PERUSAHAAN, 'REHOLZ');

  // Same employee with minor formatting differences must produce zero false diffs
  const identicalComp = computeHrmsSyncComparison(
    [{
      _rowNumber: 5,
      NAMA: 'BUDI SANTOSO',
      NIK: 'ST 240202',
      DEPARTEMENT: 'CNC',
      'TGL MASUK': '15/02/2025',
      JABATAN: 'OPERATOR',
      'NO. TELP': '+6281230004455',
      STATUS: 'KONTRAK',
      'HOME BASE': 'PASURUAN',
      PERUSAHAAN: 'MITRA',
      ALAMAT: '-'
    }],
    [{
      employee_no: 'ST 240202',
      full_name: 'BUDI SANTOSO',
      department: 'CNC',
      join_date: '2025-02-15',
      position: 'OPERATOR',
      phone: '081230004455',
      employment_status: 'KONTRAK',
      home_base: 'PASURUAN',
      company_entity: 'MITRA',
      address: ''
    }],
    []
  );
  assert.equal(identicalComp.summary.diffCount, 0);
  assert.equal(identicalComp.summary.identicalCount, 1);

  // Mixed comparison: diff + workspace_only + hrms_only
  const mixedComp = computeHrmsSyncComparison(
    [
      {
        _rowNumber: 8,
        NAMA: 'SITI AMINAH',
        NIK: 'ST 240303',
        DEPARTEMENT: 'ADMIN',
        JABATAN: 'STAFF HR',
        STATUS: 'KONTRAK',
        'HOME BASE': 'PASURUAN',
        PERUSAHAAN: 'MITRA'
      },
      {
        _rowNumber: 9,
        NAMA: 'JOKO SUSILO',
        NIK: 'ST 240404',
        DEPARTEMENT: 'LOGISTIK',
        JABATAN: 'DRIVER',
        STATUS: 'KONTRAK',
        'HOME BASE': 'SURABAYA',
        PERUSAHAAN: 'MITRA'
      }
    ],
    [
      {
        id: 'ws-1',
        employee_no: 'ST 240303',
        full_name: 'SITI AMINAH',
        department: 'HR&GA',
        position: 'SUPERVISOR HR',
        employment_status: 'TETAP',
        home_base: 'PASURUAN',
        company_entity: 'MITRA'
      },
      {
        id: 'ws-2',
        employee_no: 'ST 240505',
        full_name: 'DEWI LESTARI',
        department: 'FINANCE',
        position: 'STAFF',
        employment_status: 'KONTRAK',
        home_base: 'PASURUAN',
        company_entity: 'REHOLZ'
      }
    ],
    []
  );
  assert.equal(mixedComp.summary.diffCount, 1);
  assert.equal(mixedComp.summary.hrmsOnlyCount, 1);
  assert.equal(mixedComp.summary.workspaceOnlyCount, 1);

  const plan = buildHrmsSyncExecutionPlan(mixedComp, {
    fieldDecisions: {
      ST240303: {
        department: 'workspace',
        position: 'hrms',
        employment_status: 'workspace'
      }
    },
    rowActions: {
      ST240404: 'pull_to_workspace',
      ST240505: 'push_to_hrms'
    }
  });
  assert.equal(plan.localUpdates.length, 1);
  assert.equal(plan.localUpdates[0].position, 'STAFF HR');
  assert.equal(plan.localInserts.length, 1);
  assert.equal(plan.localInserts[0].employee_no, 'ST 240404');
  assert.equal(plan.hrmsProposals.length, 2);
  assert.equal(plan.hrmsProposals[0].action, 'update');
  assert.equal(plan.hrmsProposals[0].rowNumber, 8);
  assert.equal(plan.hrmsProposals[1].action, 'add');
});

test('server serves ReHolz portal routes/redirects and validates HRMS proxy requests', async () => {
  const { createApp } = await import('../server.js');
  const { app } = createApp({ warmOnStart: false });
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const port = server.address().port;
    const base = `http://127.0.0.1:${port}`;

    for (const p of ['/reholz/apply/', '/reholz/form/', '/reholz/disc/', '/assets/css/reholz-theme.css']) {
      const r = await fetch(`${base}${p}`);
      assert.equal(r.status, 200, `${p} must respond 200`);
    }

    const rAlias = await fetch(`${base}/apply/reholz?posisi=CNC`, { redirect: 'manual' });
    assert.equal(rAlias.status, 302);
    assert.equal(rAlias.headers.get('location'), '/reholz/apply/?posisi=CNC');

    const rSlash = await fetch(`${base}/reholz/form`, { redirect: 'manual' });
    assert.equal(rSlash.status, 302);
    assert.equal(rSlash.headers.get('location'), '/reholz/form/');

    const rBadUrl = await fetch(`${base}/api/hrms/pull`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ webAppUrl: 'https://evil.example.com/exec', email: 'a@b.c', password: 'x' })
    });
    assert.equal(rBadUrl.status, 400);

    const rMissingCred = await fetch(`${base}/api/hrms/post`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        webAppUrl: 'https://script.google.com/macros/s/AKfycbzyc9LfxrFkguMja6eUhSh6ZcwsUl9-dLKhZ7BA5eoBMFWG9PDiLCpp3YFN1QgdjAIXHg/exec',
        items: [{ action: 'update' }]
      })
    });
    assert.equal(rMissingCred.status, 400);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('HRMS Apps Script deliverables and guide exist cleanly without embedded secrets', () => {
  const gs = fs.readFileSync('docs/hrms-sync-apps-script.gs', 'utf8');
  const snippet = fs.readFileSync('docs/hrms-sync-ui-snippet.html', 'utf8');
  const guide = fs.readFileSync('docs/HRMS_SYNC_GUIDE.md', 'utf8');
  const forbiddenSecret = ['hr', '3456'].join('');

  assert.ok(gs.includes('handleHrgaSyncPost_'));
  assert.ok(gs.includes('getPendingHrmsSyncQueue'));
  assert.ok(gs.includes('approveHrmsSyncBatch'));
  assert.ok(gs.includes('rejectHrmsSyncBatch'));
  assert.ok(snippet.includes('hrgaSyncNotifBtn'));
  assert.ok(snippet.includes('hrgaSyncModal'));
  assert.ok(guide.includes('Manage deployments'));

  for (const text of [gs, snippet, guide, fs.readFileSync('assets/js/hrms-sync-logic.js', 'utf8'), fs.readFileSync('server.js', 'utf8')]) {
    assert.ok(!text.includes(forbiddenSecret), 'Repository must never hardcode user HRMS password');
    assert.ok(!text.includes('staffhr3@gmail.com'), 'Repository must never hardcode user HRMS email');
  }
});

test('Normalized Rekap Applicant Form and Rekap DISC workbooks parse cleanly for Data Import', async () => {
  const {
    DISC_IMPORT_HEADERS,
    parseDiscImportRows
  } = await import('../assets/js/workspace-logic.js');

  assert.equal(DISC_IMPORT_HEADERS.length, 50);

  const candWb = read(fs.readFileSync('Normalized_Candidate_List_Import.xlsx'), { type: 'buffer', cellDates: false });
  assert.ok(candWb.SheetNames.includes('Candidate List'));
  assert.ok(candWb.SheetNames.includes('Perlu_Review_KTP'));
  const rawCand = utils.sheet_to_json(candWb.Sheets['Candidate List'], { defval: '' });
  const parsedCand = parseCandidateImportRows(rawCand);
  assert.deepEqual(parsedCand.errors, []);
  assert.equal(parsedCand.rows.length, 69);
  assert.ok(parsedCand.rows.every(r => /^\d{16}$/.test(r.nik)));
  assert.ok(parsedCand.rows.every(r => Boolean(r.created_at)));
  const firstCand = parsedCand.rows[0];
  assert.ok(firstCand.application_data.alamat_asal);

  const reviewKtp = utils.sheet_to_json(candWb.Sheets['Perlu_Review_KTP'], { defval: '' });
  assert.equal(reviewKtp.length, 5);

  const discWb = read(fs.readFileSync('Normalized_DISC_Assessment_Import.xlsx'), { type: 'buffer', cellDates: false });
  assert.ok(discWb.SheetNames.includes('DISC Assessment'));
  assert.ok(discWb.SheetNames.includes('Perlu_Review_NIK'));
  const rawDisc = utils.sheet_to_json(discWb.Sheets['DISC Assessment'], { defval: '' });
  const parsedDisc = parseDiscImportRows(rawDisc);
  assert.deepEqual(parsedDisc.errors, []);
  assert.equal(parsedDisc.rows.length, 60);
  assert.ok(parsedDisc.rows.every(r => /^\d{16}$/.test(r.nik)));
  assert.ok(parsedDisc.rows.every(r => Boolean(r.completed_at)));
  assert.ok(parsedDisc.rows.every(r => Array.isArray(r.answers) && r.answers.length === 24));

  const reviewNik = utils.sheet_to_json(discWb.Sheets['Perlu_Review_NIK'], { defval: '' });
  assert.equal(reviewNik.length, 8);
});

test('CV Screening and Tracking & Report enforce date range filtering across aggregations, table rows, conclusion summary, and print report', async () => {
  const {
    filterTrackingRowsByDateRange,
    formatDateRangeLabel,
    resolveCvScreeningDate
  } = await import('../assets/js/workspace-logic.js');

  const screenings = [
    { id: 's1', position: 'CNC', source: 'Jobstreet', screening_count: 10, screening_date: '2026-10-05' },
    { id: 's2', position: 'CNC', source: 'Jobstreet', screening_count: 6, screening_date: '2026-11-12' },
    { id: 's3', position: 'QA', source: 'Glints', screening_count: 4, screening_date: '2026-11-15' }
  ];
  assert.equal(resolveCvScreeningDate(screenings[0]), '2026-10-05');

  const allAgg = aggregateCvScreeningBySource(screenings);
  assert.equal(allAgg.totalCount, 20);
  assert.equal(allAgg.items.length, 3);

  const novAgg = aggregateCvScreeningBySource(screenings, { startDate: '2026-11-01', endDate: '2026-11-30' });
  assert.equal(novAgg.totalCount, 10);
  assert.equal(novAgg.items.length, 2);

  const trackingRows = [
    { id: 'app:1', name: 'A', inviteDate: '2026-10-02', formSubmittedDate: '2026-10-03', hrTestDate: '2026-10-04', decisionDate: '' },
    { id: 'app:2', name: 'B', inviteDate: '2026-10-20', formSubmittedDate: '2026-11-10', hrTestDate: '2026-11-11', decisionDate: '2026-11-18' }
  ];
  const novTracking = filterTrackingRowsByDateRange(trackingRows, { startDate: '2026-11-01', endDate: '2026-11-30' });
  assert.deepEqual(novTracking.map(r => r.id), ['app:2']);

  const summaryNov = buildRecruitmentConclusionSummary({
    positions: ['CNC', 'QA'],
    cvScreenings: screenings,
    invitedCandidates: [],
    stage1Leads: [],
    applicants: [
      { id: 'a1', full_name: 'Kandidat Oct', position: 'CNC', stage: 'disc_completed', created_at: '2026-10-03T00:00:00Z', disc_submissions: [{ completed_at: '2026-10-04T00:00:00Z' }] },
      { id: 'a2', full_name: 'Kandidat Nov', position: 'QA', stage: 'hired', created_at: '2026-11-08T00:00:00Z', disc_submissions: [{ completed_at: '2026-11-09T00:00:00Z' }] }
    ],
    interviews: [
      { id: 'i1', applicant_id: 'a1', applied_position: 'CNC', interview_stage: 'HR 1', interview_date: '2026-10-06', decision: 'Recommended' },
      { id: 'i2', applicant_id: 'a2', applied_position: 'QA', interview_stage: 'Final Interview', interview_date: '2026-11-14', decision: 'Accepted' }
    ],
    employees: [],
    startDate: '2026-11-01',
    endDate: '2026-11-30'
  });
  assert.equal(summaryNov.totals.cvScreeningCount, 10);
  assert.equal(summaryNov.totals.invitedCount, 1);
  assert.equal(summaryNov.totals.hrTestCount, 1);
  assert.equal(summaryNov.totals.hrInterviewCount, 0);
  assert.equal(summaryNov.totals.finalInterviewCount, 1);
  assert.equal(summaryNov.totals.acceptedCount, 1);

  const label = formatDateRangeLabel({ startDate: '2026-11-01', endDate: '2026-11-30' });
  assert.equal(label, '01-11-2026 s.d. 30-11-2026');

  const printJs = fs.readFileSync('assets/js/print.js', 'utf8');
  assert.ok(printJs.includes('dateRangeLabel'));
  assert.ok(printJs.includes('Period: ${esc(dateRangeLabel)}'));

  const adminJs = fs.readFileSync('assets/js/admin.js', 'utf8');
  const modalsJs = fs.readFileSync('assets/js/admin-modals.js', 'utf8');
  assert.ok(adminJs.includes('scr-date-from') && adminJs.includes('scr-date-to'));
  assert.ok(adminJs.includes('trk-date-from') && adminJs.includes('trk-date-to'));
  assert.ok(modalsJs.includes('name="screening_date"'));
  assert.ok(fs.existsSync('database/migrations/20261206_hrga_v13_cv_screening_date.sql'));
});

test('All tables default to All Rows across workspace-logic, admin.js, and ops-views.js', async () => {
  const { paginateRows } = await import('../assets/js/workspace-logic.js');
  const sample = Array.from({ length: 120 }, (_, i) => i + 1);
  const defaultPaged = paginateRows(sample);
  assert.equal(defaultPaged.pageSize, 'all');
  assert.equal(defaultPaged.items.length, 120);

  const adminJs = fs.readFileSync('assets/js/admin.js', 'utf8');
  assert.ok(adminJs.includes('>All Rows</option>'), 'admin.js pagination must display All Rows option');
  assert.equal((adminJs.match(/let\s+(?:currentPageSize|invPageSize|trkPageSize|empPageSize|printPageSize)\s*=\s*'all'/g) || []).length, 7);
  assert.ok(!/let\s+(?:currentPageSize|invPageSize|trkPageSize|empPageSize|printPageSize)\s*=\s*\d+/.test(adminJs));

  const opsJs = readOpsBundleText();
  assert.ok(opsJs.includes("host.dataset.leavePageSize || 'all'"));
  assert.ok(opsJs.includes("host.dataset.staffPageSize || 'all'"));
  assert.ok(opsJs.includes("host.dataset.atkPageSize || 'all'"));
  assert.ok(opsJs.includes("host.dataset.atkFavTopN || 'all'"));
  assert.ok(opsJs.includes("host.dataset.atkPlanTopN || 'all'"));
  assert.ok(opsJs.includes("host.dataset.matPageSize || 'all'"));
  assert.ok(!opsJs.includes('host.dataset.cutiPageSize || \'50\''));
  assert.ok(!opsJs.includes('host.dataset.staffPageSize || \'50\''));
  assert.ok(!opsJs.includes('host.dataset.matPageSize || \'50\''));
  assert.ok(!opsJs.includes('Number(host.dataset.matPageSize) || 25'));
});

test('Month-period helpers handle 1-31 bounds (including leap years), All Periode, labels, and filtering', async () => {
  const {
    getMonthDateBounds,
    formatMonthPeriodOptionLabel,
    collectAvailableMonthKeys,
    detectMonthKeyFromDateRange,
    filterRecordsByMonthPeriod
  } = await import('../assets/js/workspace-logic.js');

  assert.deepEqual(getMonthDateBounds('2026-12'), { monthKey: '2026-12', startDate: '2026-12-01', endDate: '2026-12-31', lastDay: 31 });
  assert.deepEqual(getMonthDateBounds('2026-11'), { monthKey: '2026-11', startDate: '2026-11-01', endDate: '2026-11-30', lastDay: 30 });
  assert.deepEqual(getMonthDateBounds('2024-02'), { monthKey: '2024-02', startDate: '2024-02-01', endDate: '2024-02-29', lastDay: 29 });
  assert.deepEqual(getMonthDateBounds('2026-02'), { monthKey: '2026-02', startDate: '2026-02-01', endDate: '2026-02-28', lastDay: 28 });
  assert.deepEqual(getMonthDateBounds('all'), { monthKey: 'all', startDate: '', endDate: '', lastDay: 0 });
  assert.deepEqual(getMonthDateBounds(''), { monthKey: 'all', startDate: '', endDate: '', lastDay: 0 });

  assert.equal(formatMonthPeriodOptionLabel('all'), 'All Periode');
  assert.equal(formatMonthPeriodOptionLabel('2026-12'), 'Desember 2026 (1–31)');
  assert.equal(formatMonthPeriodOptionLabel('2026-02'), 'Februari 2026 (1–28)');

  assert.equal(detectMonthKeyFromDateRange({ startDate: '', endDate: '' }), 'all');
  assert.equal(detectMonthKeyFromDateRange({ startDate: '2026-12-01', endDate: '2026-12-31' }), '2026-12');
  assert.equal(detectMonthKeyFromDateRange({ startDate: '2026-12-05', endDate: '2026-12-20' }), 'custom');

  const sampleRows = [
    { id: '1', created_at: '2026-12-01T02:00:00Z' },
    { id: '2', created_at: '2026-11-28T10:00:00Z' },
    { id: '3', created_at: '2026-12-19T12:00:00Z' }
  ];
  const monthKeys = collectAvailableMonthKeys(sampleRows.map(r => r.created_at), '2026-12');
  assert.equal(monthKeys[0], '2026-12');
  assert.ok(monthKeys.includes('2026-11'));

  const decOnly = filterRecordsByMonthPeriod(sampleRows, '2026-12', r => r.created_at);
  assert.deepEqual(decOnly.map(r => r.id), ['1', '3']);

  const allRows = filterRecordsByMonthPeriod(sampleRows, 'all', r => r.created_at);
  assert.equal(allRows.length, 3);
});

test('Recruitment views enforce current-month default + All Periode, card switchers, and partitioned slice caching', async () => {
  const cacheJs = fs.readFileSync('assets/js/cache.js', 'utf8');
  assert.ok(cacheJs.includes('export async function cacheGetMany'));
  assert.ok(cacheJs.includes('export async function cacheSetMany'));
  assert.ok(cacheJs.includes('export async function cacheDeleteMany'));

  const adminJs = fs.readFileSync('assets/js/admin.js', 'utf8');
  assert.ok(adminJs.includes("const INITIAL_PERIOD_MONTH = getLocalCurrentMonthKey();"));
  for (const id of [
    'stage1-month-filter',
    'stage2-month-filter',
    'stage3-month-filter',
    'invited-month-filter',
    'interview-month-filter',
    'trk-month-filter',
    'print-month-filter'
  ]) {
    assert.ok(adminJs.includes(id), `Expected Recruitment period filter #${id} in admin.js`);
  }
  assert.ok(adminJs.includes('<option value="all"'));

  // Partitioned caching & selective refresh
  assert.ok(adminJs.includes("ws_v2_applicants"));
  assert.ok(adminJs.includes("async function syncWorkspaceSliceCache"));
  assert.ok(adminJs.includes("async function refreshWorkspaceSlices"));

  // Invited + CV Screening 2-card switcher
  assert.ok(adminJs.includes('data-invited-card="invited"'));
  assert.ok(adminJs.includes('data-invited-card="screening"'));
  assert.ok(adminJs.includes('id="invited-card-host"'));

  // Interview 5-card switcher with full selected-month rows (no .slice(0, 5))
  assert.ok(adminJs.includes('interview-card-switch'));
  assert.ok(adminJs.includes('data-interview-stage-card'));
  assert.ok(adminJs.includes('id="interview-card-host"'));
  assert.ok(!/interviewStageCardRows[\s\S]*?\.slice\(0,\s*5\)/.test(adminJs));
  assert.ok(!/stageRows\.slice\(0,\s*5\)/.test(adminJs));

  const workspaceCss = fs.readFileSync('assets/css/workspace.css', 'utf8');
  assert.ok(workspaceCss.includes('.period-month-select'));
  assert.ok(workspaceCss.includes('.stage1-card-switch.interview-card-switch'));
});

test('HRMS Connector Settings & zero-prompt Employee Directory sync work with masked password and User-Management eye reveal', async () => {
  const {
    HRMS_DEFAULT_WEB_APP_URL,
    HRMS_CONNECTOR_SETTINGS_KEY,
    normalizeHrmsConnectorConfig,
    hasCompleteHrmsConnectorConfig
  } = await import('../assets/js/hrms-sync-logic.js');

  assert.equal(HRMS_CONNECTOR_SETTINGS_KEY, 'hrms_connector_config_v1');
  const emptyCfg = normalizeHrmsConnectorConfig({});
  assert.equal(emptyCfg.webAppUrl, HRMS_DEFAULT_WEB_APP_URL);
  assert.equal(emptyCfg.email, '');
  assert.equal(emptyCfg.password, '');
  assert.equal(hasCompleteHrmsConnectorConfig(emptyCfg), false);

  const partialCfg = normalizeHrmsConnectorConfig({ email: 'hr@mitra.co.id', password: '' });
  assert.equal(hasCompleteHrmsConnectorConfig(partialCfg), false);

  const fullCfg = normalizeHrmsConnectorConfig({
    webAppUrl: ' https://script.google.com/macros/s/test/exec ',
    email: ' hr@mitra.co.id ',
    password: 'secret-hrms-password'
  });
  assert.equal(fullCfg.webAppUrl, 'https://script.google.com/macros/s/test/exec');
  assert.equal(fullCfg.email, 'hr@mitra.co.id');
  assert.equal(hasCompleteHrmsConnectorConfig(fullCfg), true);

  const opsJs = readOpsBundleText();
  assert.ok(opsJs.includes('data-tab="hrms"'));
  assert.ok(opsJs.includes('id="set-hrms-url"'));
  assert.ok(opsJs.includes('id="set-hrms-email"'));
  assert.ok(opsJs.includes('id="set-hrms-password"'));
  assert.ok(opsJs.includes('id="set-hrms-password-eye"'));
  assert.ok(opsJs.includes('openPinRevealPrompt'));

  const modalsJs = fs.readFileSync('assets/js/admin-modals.js', 'utf8');
  assert.ok(modalsJs.includes('id="hrms-conn-saved-bar"'));
  assert.ok(modalsJs.includes('id="hrms-password-eye"'));
  assert.ok(modalsJs.includes('executeHrmsPull'));
  assert.ok(modalsJs.includes('hasCompleteHrmsConnectorConfig(normSaved)'));

  const adminJs = fs.readFileSync('assets/js/admin.js', 'utf8');
  assert.ok(adminJs.includes('loadHrmsConnectorConfig'));
  assert.ok(adminJs.includes('saveHrmsConnectorConfig'));
  assert.ok(adminJs.includes('onOpenSettings'));
});

test('Universal Excel-like table column filters support clean cell extraction, multi-row headers, and integrated sorting', async () => {
  const {
    TABLE_FILTER_EMPTY_VALUE,
    extractTableCellFilterValue,
    isTableColumnFilterable,
    computeTableHeaderColumnIndices
  } = await import('../assets/js/common.js');

  assert.equal(TABLE_FILTER_EMPTY_VALUE, '(Kosong)');
  assert.equal(extractTableCellFilterValue(null), '(Kosong)');
  assert.equal(extractTableCellFilterValue({ dataset: { filterValue: '  Pretest : Recomended  ' } }), 'Pretest : Recomended');
  assert.equal(extractTableCellFilterValue({ dataset: { filterValue: '—' } }), '(Kosong)');

  // Mock DOM text node traversal excluding SVG & BUTTON text and inserting spaces on <br>/<span>
  const mockCell = {
    nodeType: 1,
    tagName: 'TD',
    dataset: {},
    firstChild: {
      nodeType: 1,
      tagName: 'B',
      firstChild: { nodeType: 3, nodeValue: 'BUDI SANTOSO', nextSibling: null },
      nextSibling: {
        nodeType: 1,
        tagName: 'BR',
        firstChild: null,
        nextSibling: {
          nodeType: 1,
          tagName: 'SMALL',
          firstChild: { nodeType: 3, nodeValue: 'MP-001', nextSibling: null },
          nextSibling: {
            nodeType: 1,
            tagName: 'BUTTON',
            firstChild: { nodeType: 3, nodeValue: 'Copy', nextSibling: null },
            nextSibling: null
          }
        }
      }
    }
  };
  assert.equal(extractTableCellFilterValue(mockCell), 'BUDI SANTOSO MP-001');

  // Column eligibility skips Actions/CV/checkbox/colspan>1 columns
  assert.equal(isTableColumnFilterable({ dataset: {}, colSpan: 1 }, 'APPLICANT NAME'), true);
  assert.equal(isTableColumnFilterable({ dataset: {}, colSpan: 1 }, 'ACTIONS'), false);
  assert.equal(isTableColumnFilterable({ dataset: {}, colSpan: 1 }, 'Aksi'), false);
  assert.equal(isTableColumnFilterable({ dataset: {}, colSpan: 1 }, 'CV'), false);
  assert.equal(isTableColumnFilterable({ dataset: { noFilter: 'true' }, colSpan: 1 }, 'NAME'), false);
  assert.equal(isTableColumnFilterable({ dataset: {}, colSpan: 2 }, 'GROUP'), false);

  // Multi-row header column mapping (e.g. Staff Absensi Matrix with rowspan=2 + grouped dates)
  const thNama = { rowSpan: 2, colSpan: 1 };
  const thNik = { rowSpan: 2, colSpan: 1 };
  const thGroup = { rowSpan: 1, colSpan: 2 };
  const thD1 = { rowSpan: 1, colSpan: 1 };
  const thD2 = { rowSpan: 1, colSpan: 1 };
  const mapped = computeTableHeaderColumnIndices({
    tHead: {
      rows: [
        { cells: [thNama, thNik, thGroup] },
        { cells: [thD1, thD2] }
      ]
    }
  });
  assert.deepEqual(mapped.map(m => m.colIdx), [0, 1, 2, 3]);

  const commonJs = fs.readFileSync('assets/js/common.js', 'utf8');
  assert.ok(commonJs.includes('export function initExcelTableFilters'));
  assert.ok(commonJs.includes('export function sortTableByColumn'));
  assert.ok(commonJs.includes('th-filter-popover'));

  const adminJs = fs.readFileSync('assets/js/admin.js', 'utf8');
  assert.ok(adminJs.includes("portal:set-sort"));

  const css = fs.readFileSync('assets/css/workspace.css', 'utf8');
  assert.ok(css.includes('.th-filter-btn'));
  assert.ok(css.includes('.th-filter-popover'));
  assert.ok(css.includes('.th-filter-hidden-row'));
});

test('HR Pretest (Below Min / Qualified) and DISC Completed connect into Tracking & Report HR TEST column and export', async () => {
  const {
    resolveLeadEffectiveRecommendation,
    buildUnifiedTrackingRows,
    buildTrackingExportRows
  } = await import('../assets/js/workspace-logic.js');

  assert.equal(
    resolveLeadEffectiveRecommendation({
      recommendation: 'Pending',
      experience_details: { _scoring: { totalScore: 20, recommended: false } }
    }),
    'Not Recommended'
  );
  assert.equal(
    resolveLeadEffectiveRecommendation({
      recommendation: 'Pending',
      experience_details: { _scoring: { totalScore: 85, recommended: true } }
    }),
    'Recommended'
  );

  const stage1Leads = [
    {
      id: 'lead-below',
      full_name: 'Kandidat Below Min',
      position: 'Spray',
      source: 'Jobstreet',
      whatsapp: '0811110001',
      recommendation: 'Pending',
      experience_details: { _scoring: { totalScore: 15, recommended: false } },
      created_at: '2026-12-05T08:00:00Z'
    },
    {
      id: 'lead-qual-nosrc',
      full_name: 'Kandidat Pretest Lolos',
      position: 'CNC',
      source: '',
      whatsapp: '0811110002',
      recommendation: 'Pending',
      experience_details: { _scoring: { totalScore: 88, recommended: true } },
      created_at: '2026-12-06T08:00:00Z'
    },
    {
      id: 'lead-disc-done',
      full_name: 'Kandidat Selesai DISC',
      position: 'QA',
      source: 'Glints',
      whatsapp: '0811110003',
      recommendation: 'Recommended',
      created_at: '2026-12-04T08:00:00Z'
    }
  ];

  const applicants = [
    {
      id: 'app-pretest-only',
      full_name: 'Kandidat Pretest Lolos',
      position: 'CNC',
      stage: 'application_submitted',
      created_at: '2026-12-06T12:00:00Z',
      application_data: { telepon: '0811110002' },
      disc_submissions: []
    },
    {
      id: 'app-disc-done',
      full_name: 'Kandidat Selesai DISC',
      position: 'QA',
      stage: 'disc_completed',
      created_at: '2026-12-05T09:00:00Z',
      application_data: { telepon: '0811110003' },
      disc_submissions: [{ completed_at: '2026-12-07T10:00:00Z' }]
    }
  ];

  const rows = buildUnifiedTrackingRows({
    applicants,
    stage1Leads,
    interviews: [],
    employees: [],
    invitedCandidates: []
  });

  const belowRow = rows.find(r => r.id === 'stage1:lead-below');
  assert.equal(belowRow?.hrTestDone, false);
  assert.equal(belowRow?.hrTestLabel, 'Pretest : Not Recomended');
  assert.equal(belowRow?.hrTestTone, 'gray');
  assert.equal(belowRow?.hrTestDate, '2026-12-05');
  assert.equal(belowRow?.decision, 'Not Recommended');

  const qualAppRow = rows.find(r => r.id === 'app:app-pretest-only');
  assert.equal(qualAppRow?.hrTestDone, false);
  assert.equal(qualAppRow?.hrTestLabel, 'Pretest : Recomended');
  assert.equal(qualAppRow?.hrTestTone, 'blue');
  assert.equal(qualAppRow?.hrTestDate, '2026-12-06');

  const discRow = rows.find(r => r.id === 'app:app-disc-done');
  assert.equal(discRow?.hrTestDone, true);
  assert.equal(discRow?.hrTestLabel, 'DISC Completed');
  assert.equal(discRow?.hrTestTone, 'green');
  assert.equal(discRow?.hrTestDate, '2026-12-07');
  assert.equal(discRow?.hrPretestLabel, 'Pretest : Recomended');

  const exported = buildTrackingExportRows([belowRow, qualAppRow, discRow]);
  assert.equal(exported[0]['HR Test (DISC)'], 'Pretest : Not Recomended (05-12-2026)');
  assert.equal(exported[1]['HR Test (DISC)'], 'Pretest : Recomended (06-12-2026)');
  assert.equal(exported[2]['HR Test (DISC)'], 'DISC Completed (07-12-2026)');

  const adminJs = fs.readFileSync('assets/js/admin.js', 'utf8');
  const trackSlice = adminJs.slice(
    adminJs.indexOf('function getTrackingRowSearch'),
    adminJs.indexOf('function renderTrackingView')
  );
  assert.ok(trackSlice.includes('r.hrTestLabel'));
  assert.ok(trackSlice.includes("'DISC Completed'"));
  assert.ok(!trackSlice.includes('>Completed<'));

  const printJs = fs.readFileSync('assets/js/print.js', 'utf8');
  assert.ok(printJs.includes('r.hrTestLabel'));
  assert.ok(printJs.includes("'DISC Completed'"));

  // Print Summary (Page 1) must align HR Test counts with Detail Table (Page 2) across Pretest + DISC Completed
  const {
    buildRecruitmentConclusionSummary,
    buildConclusionSummaryFromTrackingRows
  } = await import('../assets/js/workspace-logic.js');

  const fullSummary = buildRecruitmentConclusionSummary({
    positions: ['Spray', 'CNC', 'QA'],
    cvScreenings: [{ id: 's1', position: 'Spray', source: 'Jobstreet', screening_count: 10, screening_date: '2026-12-05' }],
    invitedCandidates: [],
    stage1Leads,
    applicants: [
      ...applicants,
      {
        id: 'app-manual-nodisc',
        full_name: 'Kandidat Manual Tanpa Pretest',
        position: 'CNC',
        stage: 'application_submitted',
        created_at: '2026-12-06T14:00:00Z',
        application_data: { telepon: '0811119999' },
        disc_submissions: []
      }
    ],
    interviews: [],
    employees: [],
    startDate: '2026-12-01',
    endDate: '2026-12-31'
  });

  // 1 unmatched Spray Below Min + 1 matched CNC Pretest + 1 matched QA DISC (counted once!) + 0 manual CNC = 3 HR Test
  assert.equal(fullSummary.rows.find(r => r.position === 'Spray')?.hrTestCount, 1);
  assert.equal(fullSummary.rows.find(r => r.position === 'CNC')?.hrTestCount, 1);
  assert.equal(fullSummary.rows.find(r => r.position === 'QA')?.hrTestCount, 1);
  assert.equal(fullSummary.totals.hrTestCount, 3);
  assert.equal(fullSummary.totals.invitedCount, 4);

  // Filtered Summary syncs 1:1 with filtered Detail rows (search / Excel column filters)
  const filteredSummary = buildConclusionSummaryFromTrackingRows({
    rows: [belowRow, qualAppRow],
    cvScreenings: [{ id: 's1', position: 'Spray', source: 'Jobstreet', screening_count: 10, screening_date: '2026-12-05' }],
    startDate: '2026-12-01',
    endDate: '2026-12-31'
  });
  assert.equal(filteredSummary.totals.invitedCount, 2);
  assert.equal(filteredSummary.totals.hrTestCount, 2);
  assert.equal(filteredSummary.totals.cvScreeningCount, 10);

  assert.ok(printJs.includes('<small>HR Test</small><b>${totals.hrTestCount}</b>'));
  assert.ok(printJs.includes('.detail-table .badge'));
  assert.ok(printJs.includes('width:9.5%'));
  assert.ok(adminJs.includes('id="tracking-table"'));
  assert.ok(adminJs.includes('buildConclusionSummaryFromTrackingRows'));
});

test('Phase 15: Global dd-mm-yyyy formatting & external date recognition across importers and HRMS sync', async () => {
  const {
    parseExternalDateToIso,
    formatDmyDash,
    parseLeadImportRows
  } = await import('../assets/js/workspace-logic.js');
  const { idDate, parseSortableDateMs } = await import('../assets/js/common.js');
  const { normalizeHrmsValue } = await import('../assets/js/hrms-sync-logic.js');

  assert.equal(parseExternalDateToIso('2026-12-08'), '2026-12-08');
  assert.equal(parseExternalDateToIso('08-12-2026'), '2026-12-08');
  assert.equal(parseExternalDateToIso('8/12/26'), '2026-12-08');
  assert.equal(parseExternalDateToIso('08.12.2026'), '2026-12-08');
  assert.equal(parseExternalDateToIso('12/25/2026 09:30 AM'), '2026-12-25');
  assert.equal(parseExternalDateToIso(46364), '2026-12-08');
  assert.equal(parseExternalDateToIso(new Date(Date.UTC(2026, 11, 8))), '2026-12-08');
  assert.equal(parseExternalDateToIso('8 Des 2026'), '2026-12-08');
  assert.equal(parseExternalDateToIso('08 December 2026'), '2026-12-08');
  assert.equal(parseExternalDateToIso('31-02-2026'), null);

  assert.equal(formatDmyDash('2026-12-08'), '08-12-2026');
  assert.equal(formatDmyDash('25/12/2026'), '25-12-2026');
  assert.equal(formatDmyDash('', '-'), '-');

  assert.equal(idDate('2026-12-08T10:15:00Z'), '08-12-2026');
  assert.equal(idDate('2026-03-05'), '05-03-2026');
  assert.equal(
    parseSortableDateMs('08-12-2026'),
    Date.UTC(2026, 11, 8)
  );

  const leadParsed = parseLeadImportRows([
    {
      'Full Name': 'Lead Tanggal Eksternal',
      'Position': 'CNC',
      'WhatsApp': '081234567890',
      'Tanggal Lamar': '08/12/2026'
    }
  ]);
  assert.equal(leadParsed.errors.length, 0);
  assert.equal(leadParsed.rows[0].created_at, '2026-12-08T00:00:00.000Z');

  assert.equal(normalizeHrmsValue('join_date', '2026-12-08').display, '08-12-2026');
  assert.equal(normalizeHrmsValue('join_date', '2026-12-08').compareKey, '2026-12-08');
  assert.equal(normalizeHrmsValue('join_date', 46364).display, '08-12-2026');
  assert.equal(normalizeHrmsValue('birth_date', new Date(Date.UTC(1995, 4, 14))).display, '14-05-1995');
});

test('Phase 15: Tracking & Report count sync, uniform Page 1 widths, POSITION column, and NIK/phone removal', async () => {
  const {
    buildUnifiedTrackingRows,
    buildTrackingExportRows,
    buildRecruitmentConclusionSummary,
    buildConclusionSummaryFromTrackingRows
  } = await import('../assets/js/workspace-logic.js');

  const invitedCandidates = [
    { id: 'inv-blank', candidate_name: 'Kandidat Posisi Kosong', applied_position: '', invite_date: '2026-12-04', status: 'Invited', source: 'Jobstreet' },
    { id: 'inv-nosp', candidate_name: 'Kandidat No Response', applied_position: 'CNC', invite_date: '2026-12-04', status: 'No Response', source: 'Glints' }
  ];
  const stage1Leads = [
    { id: 's1-1', full_name: 'Budi CNC', position: 'CNC', whatsapp: '0812000111', created_at: '2026-12-05T08:00:00Z', recommendation: 'Recommended' }
  ];
  const applicants = [
    {
      id: 'app-1',
      full_name: 'Sari QA',
      nik: '3514010101990001',
      position: 'QA',
      stage: 'stage4_pending',
      created_at: '2026-12-06T09:00:00Z',
      application_data: { telepon: '081299988877' },
      disc_submissions: [{ completed_at: '2026-12-06T11:00:00Z' }]
    }
  ];
  const interviews = [
    {
      id: 'int-outside',
      source_type: 'applicant',
      applicant_id: 'app-1',
      candidate_name: 'Sari QA',
      applied_position: 'QA',
      interview_stage: 'HR 1',
      interview_date: '2026-11-20',
      decision: 'Recommended'
    },
    {
      id: 'int-inside',
      source_type: 'applicant',
      applicant_id: 'app-1',
      candidate_name: 'Sari QA',
      applied_position: 'QA',
      interview_stage: 'HR 2',
      interview_date: '2026-12-07',
      decision: 'Recommended'
    }
  ];

  const rows = buildUnifiedTrackingRows({
    applicants,
    stage1Leads,
    interviews,
    employees: [],
    invitedCandidates
  });

  // Every tracking row omits NIK / phone subline and exposes dedicated position field
  for (const r of rows) {
    assert.equal(r.sub, '', 'Tracking row sub must remain empty without NIK/phone');
  }
  const sariRow = rows.find(r => r.name === 'Sari QA');
  assert.equal(sariRow?.position, 'QA');

  const exportRows = buildTrackingExportRows(rows);
  assert.ok(!Object.keys(exportRows[0]).includes('NIK / Phone'), 'Export must remove NIK / Phone column');
  assert.equal(exportRows[0]['Candidate Name'], rows[0].name);
  assert.equal(exportRows[0]['Position'], rows[0].position || '-');
  assert.deepEqual(Object.keys(exportRows[0]).slice(0, 4), ['No', 'Candidate Name', 'Position', 'Source']);

  // Summary parity between buildRecruitmentConclusionSummary and buildConclusionSummaryFromTrackingRows
  const fullSummary = buildRecruitmentConclusionSummary({
    positions: ['CNC', 'QA'],
    cvScreenings: [],
    invitedCandidates,
    stage1Leads,
    applicants,
    interviews,
    employees: [],
    startDate: '2026-12-01',
    endDate: '2026-12-31'
  });
  const scopedRows = rows.filter(r => r.id !== 'app:app-1' || true).filter(r =>
    (r.inviteDate >= '2026-12-01' && r.inviteDate <= '2026-12-31') ||
    (r.hr2?.date >= '2026-12-01' && r.hr2?.date <= '2026-12-31')
  );
  const trackingSummary = buildConclusionSummaryFromTrackingRows({
    rows: scopedRows,
    cvScreenings: [],
    startDate: '2026-12-01',
    endDate: '2026-12-31'
  });

  // Blank position included under Unspecified, Invited parity across manual/auto rows (4 === 4), and date-scoped HR Interview count (HR2 in Dec, HR1 in Nov -> 1)
  assert.equal(fullSummary.totals.invitedCount, 4);
  assert.equal(trackingSummary.totals.invitedCount, fullSummary.totals.invitedCount);
  assert.equal(fullSummary.totals.hrTestCount, trackingSummary.totals.hrTestCount);
  assert.equal(fullSummary.totals.hrInterviewCount, 1);
  assert.equal(trackingSummary.totals.hrInterviewCount, 1);
  assert.ok(fullSummary.rows.some(r => r.position === 'Unspecified' && r.invitedCount === 1));

  // Admin & Print contracts
  const adminText = fs.readFileSync('assets/js/admin.js', 'utf8');
  assert.ok(adminText.includes('WORKSPACE_CACHE_SCHEMA_REV'));
  assert.ok(adminText.includes('async function fetchAllPagedRows('));
  assert.ok(adminText.includes('await refreshWorkspaceSlices(') && !adminText.includes('await invalidateDataCache();'));
  assert.match(adminText, /<td><b>\$\{esc\(r\.name\)\}<\/b><\/td>\s*<td>\$\{esc\(r\.position \|\| '-'\)\}<\/td>/);
  assert.ok(!adminText.slice(adminText.indexOf('function trackingRowHtml'), adminText.indexOf('function renderTrackingView')).includes('r.sub'));
  assert.ok(adminText.includes('<th>POSITION</th><th>SOURCE</th>'));

  const printText = fs.readFileSync('assets/js/print.js', 'utf8');
  assert.ok(printText.includes('.summary-table') && printText.includes('table-layout: fixed;'));
  const summaryColGroup = printText.slice(printText.indexOf('<table class="summary-table">'), printText.indexOf('<th>ACCEPTED</th>'));
  assert.equal((summaryColGroup.match(/width:10%/g) || []).length, 7, 'Page 1 summary must have 7 uniform 10% count columns');
  const detailHeadSlice = printText.slice(printText.indexOf('<table class="detail-table">'), printText.indexOf('<th>SOURCE</th>'));
  assert.match(detailHeadSlice, /<th>NAME<\/th>\s*<th>POSITION<\/th>/);
  assert.ok(!printText.includes('<span class="subline">'), 'Print detail must not emit subline NIK/phone');
});

test('Phase 15: Interview multi-interviewer modal, stage+position deduplication, and delete action', async () => {
  const {
    hasDuplicateInterviewForStage,
    filterAvailableInterviewCandidates
  } = await import('../assets/js/workspace-logic.js');

  const candidates = [
    { key: 'applicant:a1-cnc', source_type: 'applicant', applicant_id: 'a1-cnc', candidate_name: 'Andi Wijaya', candidate_nik: '35140001', applied_position: 'Operator CNC' },
    { key: 'applicant:a1-adm', source_type: 'applicant', applicant_id: 'a1-adm', candidate_name: 'Andi Wijaya', candidate_nik: '35140001', applied_position: 'Staff Admin' },
    { key: 'stage1:s1-las', source_type: 'stage1', stage1_id: 's1-las', candidate_name: 'Dian Pertiwi', candidate_nik: '', candidate_whatsapp: '081234', applied_position: 'Operator Las' }
  ];
  const interviews = [
    {
      id: 'int-1',
      source_type: 'applicant',
      applicant_id: 'a1-cnc',
      candidate_name: 'Andi Wijaya',
      candidate_nik: '35140001',
      applied_position: 'Operator CNC',
      interview_stage: 'HR 1'
    }
  ];

  // Blocks duplicate on same candidate + stage + position
  assert.equal(hasDuplicateInterviewForStage({
    interviews,
    stage: 'HR 1',
    candidate: candidates[0],
    appliedPosition: 'Operator CNC'
  }), true);

  // Allows same candidate on same stage when applied position differs
  assert.equal(hasDuplicateInterviewForStage({
    interviews,
    stage: 'HR 1',
    candidate: candidates[1],
    appliedPosition: 'Staff Admin'
  }), false);

  // Allows same candidate & position on different stage
  assert.equal(hasDuplicateInterviewForStage({
    interviews,
    stage: 'HR 2',
    candidate: candidates[0],
    appliedPosition: 'Operator CNC'
  }), false);

  // Dropdown exclusion removes only (Andi + Operator CNC) in HR 1, preserves (Andi + Staff Admin) & Dian
  const availableHr1 = filterAvailableInterviewCandidates({
    candidates,
    interviews,
    stages: ['HR 1']
  });
  assert.deepEqual(availableHr1.map(c => c.key), ['applicant:a1-adm', 'stage1:s1-las']);

  // Deleting record restores candidate+position immediately
  const afterDelete = filterAvailableInterviewCandidates({
    candidates,
    interviews: [],
    stages: ['HR 1']
  });
  assert.equal(afterDelete.length, 3);

  // Editing existing row keeps its own candidate selectable
  const whenEditing = filterAvailableInterviewCandidates({
    candidates,
    interviews,
    stages: ['HR 1'],
    existing: interviews[0]
  });
  assert.equal(whenEditing.length, 3);

  const modalsText = fs.readFileSync('assets/js/admin-modals.js', 'utf8');
  assert.ok(modalsText.includes('id="int-add-interviewer-btn"'));
  assert.ok(modalsText.includes('+ Tambah Interviewer'));
  assert.ok(modalsText.includes('filterAvailableInterviewCandidates'));
  assert.ok(modalsText.includes('await onSave(entries, cand);'));

  const adminText = fs.readFileSync('assets/js/admin.js', 'utf8');
  assert.ok(adminText.includes('data-interview-delete='));
  assert.ok(adminText.includes("const rowStage = payload.interview_stage || stage;"));
  assert.ok(adminText.includes(".from('candidate_interviews').delete().eq('id', targetRow.id)"));
});

test('Phase 16: Interview POSITION column, Add/Edit matching fix (no normalizePhone ReferenceError), numeric IDs & optimizations', async () => {
  const {
    resolveInterviewCandidateIdentity,
    doInterviewCandidatesMatch,
    hasDuplicateInterviewForStage,
    filterAvailableInterviewCandidates
  } = await import('../assets/js/workspace-logic.js');

  // Reproduces exact crash scenario: Applicant & Lead Register with matching names, no shared IDs/NIK
  const candApplicantNoNik = {
    key: 'applicant:a-nonik',
    source_type: 'applicant',
    applicant_id: 'a-nonik',
    stage1_id: null,
    candidate_name: 'Rizky Ramadhan',
    candidate_nik: '',
    candidate_whatsapp: '0812-3456-7890',
    applied_position: 'Driver'
  };
  const candLeadSameNameSamePhone = {
    key: 'stage1:s-1',
    source_type: 'stage1',
    applicant_id: null,
    stage1_id: 's-1',
    candidate_name: 'Rizky Ramadhan',
    candidate_nik: '',
    candidate_whatsapp: '+62 812 3456 7890',
    applied_position: 'Driver'
  };
  const candLeadSameNameDiffPhone = {
    key: 'stage1:s-2',
    source_type: 'stage1',
    applicant_id: null,
    stage1_id: 's-2',
    candidate_name: 'Rizky Ramadhan',
    candidate_nik: '',
    candidate_whatsapp: '085700001111',
    applied_position: 'Driver'
  };

  assert.equal(resolveInterviewCandidateIdentity(candApplicantNoNik), 'applicant:a-nonik');
  assert.equal(resolveInterviewCandidateIdentity({ candidate_name: 'Rizky Ramadhan', candidate_whatsapp: '+62 812-3456-7890' }), 'name:rizky ramadhan|234567890');
  assert.equal(doInterviewCandidatesMatch(candApplicantNoNik, candLeadSameNameSamePhone), true);
  assert.equal(doInterviewCandidatesMatch(candApplicantNoNik, candLeadSameNameDiffPhone), false);

  // Numeric DB ID vs string dataset/excludeId handling
  const interviewsMixedIds = [
    {
      id: 101,
      source_type: 'applicant',
      applicant_id: 'a-nonik',
      stage1_id: null,
      candidate_name: 'Rizky Ramadhan',
      candidate_nik: '',
      candidate_whatsapp: '081234567890',
      applied_position: 'Driver',
      interview_stage: 'HR 1'
    }
  ];

  // Should not throw ReferenceError and should recognize match across Applicant <-> Lead Register
  const availableHr1 = filterAvailableInterviewCandidates({
    candidates: [candApplicantNoNik, candLeadSameNameSamePhone, candLeadSameNameDiffPhone],
    interviews: interviewsMixedIds,
    stages: ['HR 1']
  });
  assert.deepEqual(availableHr1.map(c => c.key), ['stage1:s-2']);

  assert.equal(hasDuplicateInterviewForStage({
    interviews: interviewsMixedIds,
    stage: 'HR 1',
    candidate: candLeadSameNameSamePhone,
    appliedPosition: 'Driver'
  }), true);

  assert.equal(hasDuplicateInterviewForStage({
    interviews: interviewsMixedIds,
    stage: 'HR 1',
    candidate: candApplicantNoNik,
    appliedPosition: 'Driver',
    excludeId: '101'
  }), false);

  const editAvailable = filterAvailableInterviewCandidates({
    candidates: [candApplicantNoNik, candLeadSameNameSamePhone, candLeadSameNameDiffPhone],
    interviews: interviewsMixedIds,
    stages: ['HR 1'],
    existing: { id: 101, source_type: null, applicant_id: 'a-nonik', stage1_id: null }
  });
  assert.equal(editAvailable.length, 3);

  // Scale check for O(N + M) indexed filterAvailableInterviewCandidates
  const bulkCandidates = Array.from({ length: 600 }, (_, i) => ({
    key: `applicant:bulk-${i}`,
    source_type: 'applicant',
    applicant_id: `bulk-${i}`,
    candidate_name: `Kandidat ${i}`,
    candidate_nik: `3514000${i}`,
    candidate_whatsapp: `0812${String(i).padStart(8, '0')}`,
    applied_position: i % 2 === 0 ? 'Operator' : 'Staff'
  }));
  const bulkInterviews = Array.from({ length: 250 }, (_, i) => ({
    id: i + 1,
    source_type: 'applicant',
    applicant_id: `bulk-${i}`,
    candidate_name: `Kandidat ${i}`,
    candidate_nik: `3514000${i}`,
    applied_position: i % 2 === 0 ? 'Operator' : 'Staff',
    interview_stage: 'HR 1'
  }));
  const t0 = performance.now();
  const bulkFiltered = filterAvailableInterviewCandidates({
    candidates: bulkCandidates,
    interviews: bulkInterviews,
    stages: ['HR 1']
  });
  const elapsedMs = performance.now() - t0;
  assert.equal(bulkFiltered.length, 350);
  assert.ok(elapsedMs < 200, `Expected indexed interview filtering < 200ms, got ${elapsedMs.toFixed(2)}ms`);

  // No stale undefined normalizePhone( calls in codebase
  const workspaceLogicText = fs.readFileSync('assets/js/workspace-logic.js', 'utf8');
  assert.equal(/\bnormalizePhone\(/.test(workspaceLogicText), false, 'workspace-logic.js must use normalizePhoneDigits, never undefined normalizePhone(');

  // Admin UI & handler contracts
  const adminText = fs.readFileSync('assets/js/admin.js', 'utf8');
  assert.ok(adminText.includes('<thead><tr><th>CANDIDATE</th><th>POSITION</th><th>DATE</th><th>PIC</th><th>DECISION</th><th>NOTES</th><th>ACTION</th></tr></thead>'));
  const rowFnSlice = adminText.slice(adminText.indexOf('function interviewStageRowHtml('), adminText.indexOf('function renderInterviewView('));
  assert.match(rowFnSlice, /<td><b>\$\{esc\(row\.candidate_name\)\}<\/b><\/td>\s*<td>\$\{esc\(row\.applied_position \|\| '-'\)\}<\/td>/);
  assert.ok(!rowFnSlice.includes('table-subline'), 'Interview row must not render subline under candidate name');
  assert.ok(adminText.includes('emptyHtml: emptyRow(7,'));
  assert.ok(adminText.includes('adminModalsPromise = null;'), 'Failed admin-modals dynamic import must clear cached promise');
  assert.ok(adminText.includes('unifiedInterviewCandidatesMemo'));
  assert.ok(adminText.includes('function getInterviewByIdMap()'));
  assert.ok(adminText.includes("say(formatAppError(err, 'Gagal membuka form interview.'), true);"));

  // Admin modal & searchable-select optimization contracts
  const modalsText = fs.readFileSync('assets/js/admin-modals.js', 'utf8');
  assert.ok(modalsText.includes('<form id="int-modal-form" novalidate>'));
  assert.ok(modalsText.includes('const picBaseOptionsHtml ='));
  assert.ok(modalsText.includes('const candidateByKey = new Map();'));

  const commonText = fs.readFileSync('assets/js/common.js', 'utf8');
  assert.ok(commonText.includes('__portalSearchableSelectDocBound'), 'Searchable selects must share a single document pointerdown handler');
  assert.ok(commonText.includes('rebuildOptionIndex'));
});


test('Phase 16: Interview POSITION column, Add/Edit matching fix (no normalizePhone ReferenceError), numeric IDs & optimizations', async () => {
  const {
    resolveInterviewCandidateIdentity,
    doInterviewCandidatesMatch,
    hasDuplicateInterviewForStage,
    filterAvailableInterviewCandidates
  } = await import('../assets/js/workspace-logic.js');

  // Reproduces exact crash scenario: Applicant & Lead Register with matching names, no shared IDs/NIK
  const candApplicantNoNik = {
    key: 'applicant:a-nonik',
    source_type: 'applicant',
    applicant_id: 'a-nonik',
    stage1_id: null,
    candidate_name: 'Rizky Ramadhan',
    candidate_nik: '',
    candidate_whatsapp: '0812-3456-7890',
    applied_position: 'Driver'
  };
  const candLeadSameNameSamePhone = {
    key: 'stage1:s-1',
    source_type: 'stage1',
    applicant_id: null,
    stage1_id: 's-1',
    candidate_name: 'Rizky Ramadhan',
    candidate_nik: '',
    candidate_whatsapp: '+62 812 3456 7890',
    applied_position: 'Driver'
  };
  const candLeadSameNameDiffPhone = {
    key: 'stage1:s-2',
    source_type: 'stage1',
    applicant_id: null,
    stage1_id: 's-2',
    candidate_name: 'Rizky Ramadhan',
    candidate_nik: '',
    candidate_whatsapp: '085700001111',
    applied_position: 'Driver'
  };

  assert.equal(resolveInterviewCandidateIdentity(candApplicantNoNik), 'applicant:a-nonik');
  assert.equal(resolveInterviewCandidateIdentity({ candidate_name: 'Rizky Ramadhan', candidate_whatsapp: '+62 812-3456-7890' }), 'name:rizky ramadhan|234567890');
  assert.equal(doInterviewCandidatesMatch(candApplicantNoNik, candLeadSameNameSamePhone), true);
  assert.equal(doInterviewCandidatesMatch(candApplicantNoNik, candLeadSameNameDiffPhone), false);

  // Numeric DB ID vs string dataset/excludeId handling
  const interviewsMixedIds = [
    {
      id: 101,
      source_type: 'applicant',
      applicant_id: 'a-nonik',
      stage1_id: null,
      candidate_name: 'Rizky Ramadhan',
      candidate_nik: '',
      candidate_whatsapp: '081234567890',
      applied_position: 'Driver',
      interview_stage: 'HR 1'
    }
  ];

  // Should not throw ReferenceError and should recognize match across Applicant <-> Lead Register
  const availableHr1 = filterAvailableInterviewCandidates({
    candidates: [candApplicantNoNik, candLeadSameNameSamePhone, candLeadSameNameDiffPhone],
    interviews: interviewsMixedIds,
    stages: ['HR 1']
  });
  assert.deepEqual(availableHr1.map(c => c.key), ['stage1:s-2']);

  assert.equal(hasDuplicateInterviewForStage({
    interviews: interviewsMixedIds,
    stage: 'HR 1',
    candidate: candLeadSameNameSamePhone,
    appliedPosition: 'Driver'
  }), true);

  assert.equal(hasDuplicateInterviewForStage({
    interviews: interviewsMixedIds,
    stage: 'HR 1',
    candidate: candApplicantNoNik,
    appliedPosition: 'Driver',
    excludeId: '101'
  }), false);

  const editAvailable = filterAvailableInterviewCandidates({
    candidates: [candApplicantNoNik, candLeadSameNameSamePhone, candLeadSameNameDiffPhone],
    interviews: interviewsMixedIds,
    stages: ['HR 1'],
    existing: { id: 101, source_type: null, applicant_id: 'a-nonik', stage1_id: null }
  });
  assert.equal(editAvailable.length, 3);

  // Scale check for O(N + M) indexed filterAvailableInterviewCandidates
  const bulkCandidates = Array.from({ length: 600 }, (_, i) => ({
    key: `applicant:bulk-${i}`,
    source_type: 'applicant',
    applicant_id: `bulk-${i}`,
    candidate_name: `Kandidat ${i}`,
    candidate_nik: `3514000${i}`,
    candidate_whatsapp: `0812${String(i).padStart(8, '0')}`,
    applied_position: i % 2 === 0 ? 'Operator' : 'Staff'
  }));
  const bulkInterviews = Array.from({ length: 250 }, (_, i) => ({
    id: i + 1,
    source_type: 'applicant',
    applicant_id: `bulk-${i}`,
    candidate_name: `Kandidat ${i}`,
    candidate_nik: `3514000${i}`,
    applied_position: i % 2 === 0 ? 'Operator' : 'Staff',
    interview_stage: 'HR 1'
  }));
  const t0 = performance.now();
  const bulkFiltered = filterAvailableInterviewCandidates({
    candidates: bulkCandidates,
    interviews: bulkInterviews,
    stages: ['HR 1']
  });
  const elapsedMs = performance.now() - t0;
  assert.equal(bulkFiltered.length, 350);
  assert.ok(elapsedMs < 200, `Expected indexed interview filtering < 200ms, got ${elapsedMs.toFixed(2)}ms`);

  // No stale undefined normalizePhone( calls in codebase
  const workspaceLogicText = fs.readFileSync('assets/js/workspace-logic.js', 'utf8');
  assert.equal(/\bnormalizePhone\(/.test(workspaceLogicText), false, 'workspace-logic.js must use normalizePhoneDigits, never undefined normalizePhone(');

  // Admin UI & handler contracts
  const adminText = fs.readFileSync('assets/js/admin.js', 'utf8');
  assert.ok(adminText.includes('<thead><tr><th>CANDIDATE</th><th>POSITION</th><th>DATE</th><th>PIC</th><th>DECISION</th><th>NOTES</th><th>ACTION</th></tr></thead>'));
  const rowFnSlice = adminText.slice(adminText.indexOf('function interviewStageRowHtml('), adminText.indexOf('function renderInterviewView('));
  assert.match(rowFnSlice, /<td><b>\$\{esc\(row\.candidate_name\)\}<\/b><\/td>\s*<td>\$\{esc\(row\.applied_position \|\| '-'\)\}<\/td>/);
  assert.ok(!rowFnSlice.includes('table-subline'), 'Interview row must not render subline under candidate name');
  assert.ok(adminText.includes('emptyHtml: emptyRow(7,'));
  assert.ok(adminText.includes('adminModalsPromise = null;'), 'Failed admin-modals dynamic import must clear cached promise');
  assert.ok(adminText.includes('unifiedInterviewCandidatesMemo'));
  assert.ok(adminText.includes('function getInterviewByIdMap()'));
  assert.ok(adminText.includes("say(formatAppError(err, 'Gagal membuka form interview.'), true);"));

  // Admin modal & searchable-select optimization contracts
  const modalsText = fs.readFileSync('assets/js/admin-modals.js', 'utf8');
  assert.ok(modalsText.includes('<form id="int-modal-form" novalidate>'));
  assert.ok(modalsText.includes('const picBaseOptionsHtml ='));
  assert.ok(modalsText.includes('const candidateByKey = new Map();'));

  const commonText = fs.readFileSync('assets/js/common.js', 'utf8');
  assert.ok(commonText.includes('__portalSearchableSelectDocBound'), 'Searchable selects must share a single document pointerdown handler');
  assert.ok(commonText.includes('rebuildOptionIndex'));
});

test('HRMS unmodified GAS /callback RPC, 100% full-replace plan, active employee filter, and pull-only UI contracts', async () => {
  const {
    validateHrmsUrl,
    parseGasCallbackResponse,
    pullEmployeesViaGasRpc,
    postEmployeesViaGasRpc
  } = await import('../server.js');
  const { buildHrmsFullReplacePlan } = await import('../assets/js/hrms-sync-logic.js');
  const { isEmployeeActive, filterActiveEmployees } = await import('../assets/js/workspace-logic.js');

  const validUrl = 'https://script.google.com/macros/s/AKfycbzyc9LfxrFkguMja6eUhSh6ZcwsUl9-dLKhZ7BA5eoBMFWG9PDiLCpp3YFN1QgdjAIXHg/exec';
  assert.equal(validateHrmsUrl(validUrl), validUrl);
  assert.equal(validateHrmsUrl('https://evil.example.com/macros/s/abc/exec'), null);

  // 1. Parse GAS callback responses (JSON result, ScriptError auth failure vs general script error, HTML)
  const okCallback = parseGasCallbackResponse(`)]}'\n[["op.exec",[0,${JSON.stringify(JSON.stringify({ success: true, token: 'tok-123' }))}],null,null]]`);
  assert.equal(okCallback.ok, true);
  assert.deepEqual(okCallback.result, { success: true, token: 'tok-123' });

  const authErrCallback = parseGasCallbackResponse(`)]}'\n[["op.exec",null,["ScriptError",null,"Error: Password salah"],null]]`);
  assert.equal(authErrCallback.ok, false);
  assert.equal(authErrCallback.status, 401);
  assert.equal(authErrCallback.code, 'HRMS_AUTH_FAILED');

  const scriptErrCallback = parseGasCallbackResponse(`)]}'\n[["op.exec",null,["ScriptError",null,"Error: Sheet Data tidak ditemukan"],null]]`);
  assert.equal(scriptErrCallback.ok, false);
  assert.equal(scriptErrCallback.status, 400);
  assert.equal(scriptErrCallback.code, 'HRMS_SCRIPT_ERROR');

  assert.equal(parseGasCallbackResponse('<html><body>Sign in</body></html>').code, 'HRMS_RPC_PARSE_ERROR');

  // 2. pullEmployeesViaGasRpc invokes login -> getEmployees -> logout and cleans up session even on error
  const pullCalls = [];
  const pulled = await pullEmployeesViaGasRpc(validUrl, 'hr@mitra.co.id', 'pw-test', {
    rpcFn: async (_url, fnName, args) => {
      pullCalls.push({ fnName, args });
      if (fnName === 'login') return { ok: true, result: { success: true, token: 'sess-1', user: { email: 'hr@mitra.co.id' } } };
      if (fnName === 'getEmployees') return { ok: true, result: [{ _rowNumber: 2, NIK: 'ST 001', NAMA: 'BUDI SANTOSO', STATUS: 'TETAP' }] };
      if (fnName === 'logout') return { ok: true, result: { success: true } };
      throw new Error(`Unexpected RPC call: ${fnName}`);
    }
  });
  assert.equal(pulled.ok, true);
  assert.equal(pulled.data.mode, 'gas_rpc');
  assert.equal(pulled.data.employees.length, 1);
  assert.deepEqual(pullCalls.map(c => c.fnName), ['login', 'getEmployees', 'logout']);

  const failedPullCalls = [];
  const authFailed = await pullEmployeesViaGasRpc(validUrl, 'wrong@mitra.co.id', 'bad', {
    rpcFn: async (_url, fnName) => {
      failedPullCalls.push(fnName);
      return { ok: true, result: { success: false, message: 'Email atau password salah' } };
    }
  });
  assert.equal(authFailed.ok, false);
  assert.equal(authFailed.status, 401);
  assert.deepEqual(failedPullCalls, ['login']);

  // 3. postEmployeesViaGasRpc supports backend proxy updateEmployee / addEmployee via GAS RPC
  const postCalls = [];
  const posted = await postEmployeesViaGasRpc(validUrl, 'hr@mitra.co.id', 'pw-test', [
    { action: 'update', nik: 'ST-001', proposedRow: { NIK: 'ST 001', NAMA: 'BUDI REVISED' } },
    { action: 'add', nik: 'ST 002', proposedRow: { NIK: 'ST 002', NAMA: 'SITI BARU' } }
  ], {
    rpcFn: async (_url, fnName, args) => {
      postCalls.push({ fnName, args });
      if (fnName === 'login') return { ok: true, result: { success: true, token: 'sess-2' } };
      if (fnName === 'getEmployees') return { ok: true, result: [{ _rowNumber: 7, NIK: 'ST 001', NAMA: 'BUDI LAMA' }] };
      if (fnName === 'updateEmployee' || fnName === 'addEmployee' || fnName === 'logout') return { ok: true, result: { success: true } };
      throw new Error(`Unexpected RPC call: ${fnName}`);
    }
  });
  assert.equal(posted.ok, true);
  assert.equal(posted.data.updatedCount, 1);
  assert.equal(posted.data.addedCount, 1);
  assert.equal(postCalls.find(c => c.fnName === 'updateEmployee')?.args[1], 7);
  assert.deepEqual(postCalls.map(c => c.fnName), ['login', 'getEmployees', 'updateEmployee', 'addEmployee', 'logout']);

  // 4. buildHrmsFullReplacePlan replaces 100% of Employee Directory cleanly and guards against empty HRMS
  const emptyGuard = buildHrmsFullReplacePlan([], [{ id: 'emp-1', employee_no: 'ST 001', full_name: 'BUDI' }], []);
  assert.equal(emptyGuard.canReplace, false);
  assert.equal(emptyGuard.toDelete.length, 1);

  const plan = buildHrmsFullReplacePlan(
    [
      { _rowNumber: 2, NIK: 'ST 001', NAMA: 'BUDI SANTOSO', DEPARTEMENT: 'PRODUKSI', JABATAN: 'SUPERVISOR', ALAMAT: '', STATUS: 'TETAP', PERUSAHAAN: 'MITRA' },
      { _rowNumber: 3, NIK: 'ST 002', NAMA: 'DEWI ANGGRAINI', DEPARTEMENT: 'FINANCE', JABATAN: 'STAFF', STATUS: 'KONTRAK', PERUSAHAAN: 'REHOLZ' },
      { _rowNumber: 4, NIK: 'ST 001', NAMA: 'DUPLICATE ROW IN HRMS IGNORED', DEPARTEMENT: 'PRODUKSI' }
    ],
    [
      { id: 'ws-1', applicant_id: 'app-1', created_at: '2026-01-01T00:00:00Z', employee_no: 'st-001', full_name: 'BUDI SANTOSO', department: 'GA', position: 'STAFF', address: 'ALAMAT LAMA', employment_status: 'KONTRAK', company_entity: 'MITRA' },
      { id: 'ws-dup', employee_no: 'ST001', full_name: 'BUDI DUPLIKAT LOKAL', department: 'GA', employment_status: 'KONTRAK' },
      { id: 'ws-stale', employee_no: 'ST 999', full_name: 'KARYAWAN LAMA NON HRMS', department: 'IT', employment_status: 'TETAP' }
    ],
    []
  );
  assert.equal(plan.canReplace, true);
  assert.equal(plan.finalEmployees.length, 2);
  assert.equal(plan.toUpdate.length, 1);
  assert.equal(plan.toUpdate[0].id, 'ws-1');
  assert.equal(plan.toUpdate[0].applicant_id, 'app-1');
  assert.equal(plan.toUpdate[0].address, '', 'Blanked HRMS fields must overwrite stale Workspace values');
  assert.equal(plan.toUpdate[0].employment_status, 'TETAP');
  assert.equal(plan.toInsert.length, 1);
  assert.equal(plan.toInsert[0].employee_no, 'ST 002');
  assert.equal('id' in plan.toInsert[0], false);
  assert.deepEqual(
    plan.toDelete.map(d => ({ id: d.id, reason: d.reason })),
    [
      { id: 'ws-dup', reason: 'duplicate_nik' },
      { id: 'ws-stale', reason: 'not_in_hrms' }
    ]
  );

  // 5. Active employee filtering rules
  assert.equal(isEmployeeActive({ employee_no: 'ST 1', employment_status: 'TETAP' }), true);
  assert.equal(isEmployeeActive({ employee_no: 'ST 2', employment_status: 'KONTRAK' }), true);
  assert.equal(isEmployeeActive({ employee_no: 'ST 3', employment_status: '' }), true);
  assert.equal(isEmployeeActive({ employee_no: 'ST 4', employment_status: 'NONAKTIF' }), false);
  assert.equal(isEmployeeActive({ employee_no: 'ST 5', employment_status: 'non-aktif' }), false);
  assert.equal(isEmployeeActive({ employee_no: 'ST 6', employment_status: 'Resign per Des 2026' }), false);
  assert.equal(isEmployeeActive({ employee_no: 'ST 7', employment_status: 'INACTIVE' }), false);
  assert.equal(isEmployeeActive({ employee_no: 'ST 8', employment_status: 'TERMINATED' }), false);
  assert.equal(isEmployeeActive({ employee_no: 'ST 9', employment_status: 'KELUAR' }), false);
  assert.equal(isEmployeeActive({ employee_no: 'ST 10', employment_status: 'TETAP', is_active: false }), false);
  assert.equal(filterActiveEmployees([
    { employee_no: 'A', employment_status: 'TETAP' },
    { employee_no: 'B', employment_status: 'NONAKTIF' },
    { employee_no: 'C', employment_status: 'RESIGN' }
  ]).length, 1);

  // 6. Pull-only 100% auto-replace UI, GitHub Pages Edge relay & SQL migration contracts
  const modalsJs = fs.readFileSync('assets/js/admin-modals.js', 'utf8');
  assert.ok(modalsJs.includes('buildHrmsFullReplacePlan'));
  assert.ok(modalsJs.includes('onReplaceAll'));
  assert.ok(modalsJs.includes('id="hrms-sync-progress"'));
  assert.ok(modalsJs.includes('setProgress('));
  const hrmsSyncJs = fs.readFileSync('assets/js/hrms-sync-logic.js', 'utf8');
  assert.ok(modalsJs.includes('/functions/v1/hrms-proxy') || (modalsJs.includes('callHrmsCloudRelayEndpoint') && hrmsSyncJs.includes('/functions/v1/hrms-proxy')), 'Static/GitHub Pages must route HRMS pull through Supabase Edge Function hrms-proxy');
  assert.ok(!modalsJs.includes('id="hrms-post-btn"'), 'POST-to-HRMS button must not appear in UI');
  assert.ok(!modalsJs.includes('id="hrms-bulk-ws"'), 'Workspace-overwrite-HRMS bulk button must not appear in UI');
  assert.ok(!modalsJs.includes('id="hrms-bulk-hr"'));

  assert.ok(fs.existsSync('supabase/functions/hrms-proxy/index.ts'));
  const edgeProxyTs = fs.readFileSync('supabase/functions/hrms-proxy/index.ts', 'utf8');
  assert.ok(edgeProxyTs.includes('Access-Control-Allow-Origin'));
  assert.ok(edgeProxyTs.includes('verifyWorkspaceSession'));
  assert.ok(edgeProxyTs.includes('pullEmployeesViaGasRpc'));
  assert.ok(edgeProxyTs.includes("script.google.com"));

  const adminJs = fs.readFileSync('assets/js/admin.js', 'utf8');
  assert.ok(adminJs.includes('onReplaceAll: async plan =>'));
  assert.ok(adminJs.includes('isEmployeeActive(e)'));
  assert.ok(adminJs.includes('replace_employees_from_hrms_rpc'));
  assert.ok(adminJs.includes('reconcile_attendance_backend_rpc'));
  assert.ok(!/supabase\.rpc\([^)]*\)\.catch\(/.test(adminJs), 'Must not call .catch() directly on supabase.rpc() builder');

  assert.ok(fs.existsSync('database/migrations/20261217_hrga_v21_active_employees_staff_rpc.sql'));
  const v21Sql = fs.readFileSync('database/migrations/20261217_hrga_v21_active_employees_staff_rpc.sql', 'utf8');
  assert.ok(v21Sql.includes('CREATE OR REPLACE FUNCTION public.is_employee_active'));
  assert.ok(v21Sql.includes('CREATE OR REPLACE FUNCTION public.get_staff_attendance_summary_rpc'));
});











