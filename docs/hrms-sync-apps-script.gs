/**
 * HR&GA Workspace <-> HRMS Two-Way Sync Module (Kode untuk Google Apps Script)
 * ----------------------------------------------------------------------------
 * Pasang file ini sebagai file script baru di Google Apps Script (mis. HrgaSync.gs),
 * lalu sambungkan router pada fungsi doPost(e) utama.
 * Tidak mengubah sheet Karyawan secara otomatis saat HR&GA Workspace melakukan POST:
 * seluruh usulan masuk ke sheet "_HRGA_SYNC_QUEUE" dengan status PENDING sampai
 * Admin/HR menyetujuinya lewat notifikasi di HRMS.
 */

const HRGA_SYNC_QUEUE_SHEET = '_HRGA_SYNC_QUEUE';

function jsonOutHrga_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Panggil fungsi ini di baris paling atas fungsi doPost(e) existing Anda:
 *   var hrgaRes = handleHrgaSyncPost_(e);
 *   if (hrgaRes) return hrgaRes;
 * (Jika bukan payload HR&GA Sync, fungsi mengembalikan null sehingga logic WhatsApp webhook lama tetap berjalan normal.)
 */
function handleHrgaSyncPost_(e) {
  var raw = e && e.postData && e.postData.contents ? String(e.postData.contents) : '';
  if (!raw || raw.charAt(0) !== '{') return null;

  var body = null;
  try {
    body = JSON.parse(raw);
  } catch (err) {
    return null;
  }

  var action = body && body.action ? String(body.action) : '';
  if (
    action !== 'hrms_sync_pull' &&
    action !== 'hrms_sync_post' &&
    action !== 'hrms_sync_pull_leave' &&
    action !== 'hrms_sync_post_attendance' &&
    action !== 'hrms_sync_post_leave'
  ) {
    return null;
  }

  try {
    var email = String(body.email || '').trim();
    var password = String(body.password || '');
    if (!email || !password) {
      return jsonOutHrga_({ ok: false, status: 401, error: 'Email dan password HRMS wajib diisi.' });
    }

    // Gunakan fungsi login() bawaan HRMS
    var auth = login(email, password, { source: 'HRGA_WORKSPACE_SYNC' });
    if (!auth || !auth.token || auth.success === false) {
      return jsonOutHrga_({
        ok: false,
        status: 401,
        error: (auth && auth.message) || 'Autentikasi HRMS gagal.'
      });
    }

    var role = String((auth.user && auth.user.role) || '').toUpperCase();
    if (role !== 'ADMIN' && role !== 'HR') {
      return jsonOutHrga_({
        ok: false,
        status: 403,
        error: 'Hanya akun ADMIN atau HR yang dapat menyinkronkan data karyawan.'
      });
    }

    if (action === 'hrms_sync_pull') {
      var empRes = getEmployees(auth.token);
      var rows = Array.isArray(empRes && empRes.data) ? empRes.data : [];
      var pending = listPendingHrgaSyncRows_();
      return jsonOutHrga_({
        ok: true,
        employees: rows,
        pendingBatches: pending.length,
        pulledAt: new Date().toISOString()
      });
    }

    if (action === 'hrms_sync_pull_leave') {
      var leaveRes = getEmployeeLeaves(auth.token);
      if (!leaveRes || leaveRes.success === false) {
        return jsonOutHrga_({ ok: false, error: (leaveRes && leaveRes.message) || 'Gagal membaca data cuti HRMS.' });
      }
      return jsonOutHrga_({
        ok: true,
        leaves: leaveRes.data || [],
        pulledAt: new Date().toISOString()
      });
    }

    if (action === 'hrms_sync_post') {
      var items = Array.isArray(body.items) ? body.items : [];
      if (!items.length) {
        return jsonOutHrga_({ ok: false, error: 'Tidak ada item perubahan untuk diantrekan.' });
      }
      var batchId = 'SYNC-' + Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd-HHmmss') + '-' + Math.floor(100 + Math.random() * 900);
      enqueueHrgaSyncBatch_({
        batchId: batchId,
        submittedBy: String(body.submittedBy || email),
        submittedAt: String(body.submittedAt || new Date().toISOString()),
        items: items
      });
      return jsonOutHrga_({
        ok: true,
        batchId: batchId,
        queuedCount: items.length
      });
    }

    if (action === 'hrms_sync_post_attendance') {
      var attRes = uploadAbsensiData(auth.token, {
        bulan: String(body.bulan || '').toUpperCase(),
        tahun: String(body.tahun || ''),
        rows: Array.isArray(body.rows) ? body.rows : []
      });
      if (!attRes || attRes.success === false) {
        return jsonOutHrga_({ ok: false, error: (attRes && attRes.message) || 'Gagal mempost rekap absensi ke HRMS.' });
      }
      return jsonOutHrga_({
        ok: true,
        appliedCount: Number(attRes.count || (Array.isArray(body.entries) ? body.entries.length : 0)),
        message: attRes.message || 'Rekap absensi berhasil disimpan di HRMS.'
      });
    }

    if (action === 'hrms_sync_post_leave') {
      var leaveEntries = Array.isArray(body.entries) ? body.entries : [];
      var leaveApplied = 0;
      var leaveErrors = [];
      for (var li = 0; li < leaveEntries.length; li++) {
        var lr = saveCutiKaryawan(auth.token, leaveEntries[li]);
        if (!lr || lr.success === false) {
          leaveErrors.push({ nik: leaveEntries[li].nik || '', error: (lr && lr.message) || 'gagal' });
        } else {
          leaveApplied++;
        }
      }
      if (leaveApplied === 0 && leaveErrors.length > 0) {
        return jsonOutHrga_({ ok: false, error: leaveErrors[0].error, details: leaveErrors });
      }
      return jsonOutHrga_({
        ok: true,
        appliedCount: leaveApplied,
        errors: leaveErrors
      });
    }
  } catch (err) {
    return jsonOutHrga_({
      ok: false,
      error: (err && err.message) ? err.message : 'Terjadi kesalahan saat memproses sync HRMS.'
    });
  }

  return null;
}

function getOrCreateHrgaSyncSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(HRGA_SYNC_QUEUE_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(HRGA_SYNC_QUEUE_SHEET);
    sheet.appendRow([
      'BATCH_ID',
      'STATUS',
      'SUBMITTED_BY',
      'SUBMITTED_AT',
      'ITEM_COUNT',
      'ITEMS_JSON',
      'REVIEWED_BY',
      'REVIEWED_AT',
      'REVIEW_NOTE'
    ]);
    sheet.hideSheet();
  }
  return sheet;
}

function enqueueHrgaSyncBatch_(batch) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = getOrCreateHrgaSyncSheet_();
    sheet.appendRow([
      batch.batchId,
      'PENDING',
      batch.submittedBy || 'HR&GA Workspace',
      batch.submittedAt || new Date().toISOString(),
      Array.isArray(batch.items) ? batch.items.length : 0,
      JSON.stringify(batch.items || []),
      '',
      '',
      ''
    ]);
  } finally {
    lock.releaseLock();
  }
}

function listPendingHrgaSyncRows_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(HRGA_SYNC_QUEUE_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var values = sheet.getDataRange().getValues();
  var out = [];
  for (var r = 1; r < values.length; r++) {
    var status = String(values[r][1] || '').toUpperCase();
    if (status !== 'PENDING') continue;
    var items = [];
    try {
      items = JSON.parse(values[r][5] || '[]');
    } catch (e) {
      items = [];
    }
    out.push({
      _sheetRow: r + 1,
      batchId: String(values[r][0] || ''),
      status: status,
      submittedBy: String(values[r][2] || ''),
      submittedAt: String(values[r][3] || ''),
      itemCount: Number(values[r][4] || items.length || 0),
      items: items
    });
  }
  out.reverse();
  return out;
}

function normalizeNikSyncKey_(val) {
  return String(val || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Dipanggil oleh UI HRMS via google.script.run untuk menampilkan notifikasi & perbandingan diff.
 */
function getPendingHrmsSyncQueue(token) {
  if (!token) return { success: false, message: 'Sesi HRMS tidak valid.' };
  var empRes = getEmployees(token);
  if (!empRes || empRes.success === false) {
    return { success: false, message: (empRes && empRes.message) || 'Gagal memuat data karyawan HRMS.' };
  }
  var batches = listPendingHrgaSyncRows_();
  var liveList = Array.isArray(empRes.data) ? empRes.data : [];
  var liveByNik = {};
  for (var i = 0; i < liveList.length; i++) {
    var row = liveList[i];
    var nikKey = normalizeNikSyncKey_(row.NIK || row.Nik || '');
    if (nikKey && !liveByNik[nikKey]) {
      liveByNik[nikKey] = row;
    }
  }
  return {
    success: true,
    batches: batches,
    liveByNik: liveByNik
  };
}

/**
 * Menyetujui sebagian atau seluruh item dalam 1 batch sync, lalu menulis ke Employee sheet
 * menggunakan fungsi updateEmployee() / addEmployee() bawaan HRMS.
 */
function approveHrmsSyncBatch(token, batchId, approvedDecisions) {
  if (!token || !batchId) {
    return { success: false, message: 'Parameter batch tidak lengkap.' };
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var empRes = getEmployees(token);
    if (!empRes || empRes.success === false) {
      return { success: false, message: 'Akses HRMS ditolak atau sesi berakhir.' };
    }
    var liveByNik = {};
    var liveRows = Array.isArray(empRes.data) ? empRes.data : [];
    for (var i = 0; i < liveRows.length; i++) {
      var k = normalizeNikSyncKey_(liveRows[i].NIK || liveRows[i].Nik || '');
      if (k && !liveByNik[k]) liveByNik[k] = liveRows[i];
    }

    var sheet = getOrCreateHrgaSyncSheet_();
    var values = sheet.getDataRange().getValues();
    var targetRowIdx = -1;
    var batchItems = [];
    for (var r = 1; r < values.length; r++) {
      if (String(values[r][0] || '') === String(batchId) && String(values[r][1] || '').toUpperCase() === 'PENDING') {
        targetRowIdx = r + 1;
        batchItems = JSON.parse(values[r][5] || '[]');
        break;
      }
    }
    if (targetRowIdx < 0) {
      return { success: false, message: 'Batch notifikasi tidak ditemukan atau sudah diproses.' };
    }

    var decisionMap = approvedDecisions || {};
    var updatedCount = 0;
    var addedCount = 0;
    var errors = [];

    for (var idx = 0; idx < batchItems.length; idx++) {
      var item = batchItems[idx];
      var nikKey = normalizeNikSyncKey_(item.nik);
      var itemDecision = decisionMap[String(idx)] || decisionMap[nikKey] || null;
      if (!itemDecision || itemDecision.approved !== true) continue;

      if (item.action === 'add') {
        var addRes = addEmployee(token, item.proposedRow || {});
        if (addRes && addRes.success === false) {
          errors.push((item.nama || item.nik) + ': ' + (addRes.message || 'gagal tambah'));
        } else {
          addedCount++;
        }
      } else if (item.action === 'update') {
        var live = liveByNik[nikKey];
        if (!live || !live._rowNumber) {
          errors.push((item.nama || item.nik) + ': data karyawan tidak ditemukan di HRMS');
          continue;
        }
        var merged = {};
        for (var prop in live) {
          if (Object.prototype.hasOwnProperty.call(live, prop) && prop !== '_rowNumber') {
            merged[prop] = live[prop];
          }
        }
        var allowedHeaders = Array.isArray(itemDecision.headers) ? itemDecision.headers : null;
        var changes = Array.isArray(item.changes) ? item.changes : [];
        var appliedFieldCount = 0;
        for (var c = 0; c < changes.length; c++) {
          var ch = changes[c];
          if (allowedHeaders && allowedHeaders.indexOf(ch.header) < 0) continue;
          merged[ch.header] = ch.to;
          appliedFieldCount++;
        }
        if (appliedFieldCount > 0) {
          var updRes = updateEmployee(token, Number(live._rowNumber), merged);
          if (updRes && updRes.success === false) {
            errors.push((item.nama || item.nik) + ': ' + (updRes.message || 'gagal update'));
          } else {
            updatedCount++;
          }
        }
      }
    }

    var finalStatus = (updatedCount + addedCount) > 0 ? 'APPROVED' : 'SKIPPED';
    sheet.getRange(targetRowIdx, 2).setValue(finalStatus);
    sheet.getRange(targetRowIdx, 7).setValue(Session.getActiveUser().getEmail() || 'HR/ADMIN');
    sheet.getRange(targetRowIdx, 8).setValue(new Date().toISOString());
    sheet.getRange(targetRowIdx, 9).setValue(
      'Update: ' + updatedCount + ', Tambah: ' + addedCount + (errors.length ? ' | Error: ' + errors.join('; ') : '')
    );

    return {
      success: errors.length === 0,
      updatedCount: updatedCount,
      addedCount: addedCount,
      errors: errors,
      message: errors.length
        ? 'Sebagian selesai (' + updatedCount + ' diperbarui, ' + addedCount + ' ditambah), error: ' + errors.join('; ')
        : 'Berhasil menyetujui: ' + updatedCount + ' karyawan diperbarui, ' + addedCount + ' karyawan ditambahkan.'
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Menolak seluruh usulan perubahan pada 1 batch notifikasi.
 */
function rejectHrmsSyncBatch(token, batchId, reason) {
  if (!token || !batchId) return { success: false, message: 'Batch tidak valid.' };
  var empRes = getEmployees(token);
  if (!empRes || empRes.success === false) {
    return { success: false, message: 'Akses HRMS ditolak atau sesi berakhir.' };
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = getOrCreateHrgaSyncSheet_();
    var values = sheet.getDataRange().getValues();
    for (var r = 1; r < values.length; r++) {
      if (String(values[r][0] || '') === String(batchId) && String(values[r][1] || '').toUpperCase() === 'PENDING') {
        sheet.getRange(r + 1, 2).setValue('REJECTED');
        sheet.getRange(r + 1, 7).setValue(Session.getActiveUser().getEmail() || 'HR/ADMIN');
        sheet.getRange(r + 1, 8).setValue(new Date().toISOString());
        sheet.getRange(r + 1, 9).setValue(String(reason || 'Ditolak dari notifikasi HRMS'));
        return { success: true, message: 'Batch usulan ditolak.' };
      }
    }
    return { success: false, message: 'Batch tidak ditemukan atau sudah diproses.' };
  } finally {
    lock.releaseLock();
  }
}

function parseHrgaDateIso_(val) {
  if (!val) return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM-dd');
  }
  var s = String(val || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  var dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmy) {
    var y = Number(dmy[3]) < 100 ? (2000 + Number(dmy[3])) : Number(dmy[3]);
    var m = ('0' + Number(dmy[2])).slice(-2);
    var d = ('0' + Number(dmy[1])).slice(-2);
    return y + '-' + m + '-' + d;
  }
  return '';
}

function addYearsIsoHrga_(isoDate, years) {
  var m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  var y = Number(m[1]) + (Number(years) || 0);
  var mo = Number(m[2]);
  var d = Number(m[3]);
  var maxD = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return y + '-' + ('0' + mo).slice(-2) + '-' + ('0' + Math.min(d, maxD)).slice(-2);
}

/**
 * Perhitungan hak cuti tahunan HRMS:
 * Hak cuti (default 12) baru timbul SETELAH karyawan genap 1 tahun bekerja
 * terhitung dari TGL MASUK (join_date), dan diperbarui tiap ulang tahun masuk kerja.
 */
function calculateAnnualLeaveEntitlement_(joinDateVal, refDateVal, defaultQuota, defaultBersama) {
  var joinIso = parseHrgaDateIso_(joinDateVal);
  var refIso = parseHrgaDateIso_(refDateVal) || Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
  var quotaBase = Number(defaultQuota) > 0 ? Number(defaultQuota) : 12;
  var bersamaBase = Number(defaultBersama) >= 0 ? Number(defaultBersama) : 6;
  if (!joinIso) {
    return { eligible: false, joinDate: '', annualQuota: 0, cutiBersamaUsed: 0, renewalDate: '', periodLabel: 'Tgl Masuk Kosong' };
  }
  var firstAnniv = addYearsIsoHrga_(joinIso, 1);
  if (refIso < firstAnniv) {
    return {
      eligible: false,
      joinDate: joinIso,
      annualQuota: 0,
      cutiBersamaUsed: 0,
      renewalDate: firstAnniv,
      periodLabel: 'Masa Kerja < 1 Tahun (Timbul ' + firstAnniv + ')'
    };
  }
  var yr = 1;
  while (yr < 60 && addYearsIsoHrga_(joinIso, yr + 1) <= refIso) {
    yr++;
  }
  var startIso = addYearsIsoHrga_(joinIso, yr);
  var nextIso = addYearsIsoHrga_(joinIso, yr + 1);
  return {
    eligible: true,
    joinDate: joinIso,
    annualQuota: quotaBase,
    cutiBersamaUsed: bersamaBase,
    renewalDate: nextIso,
    periodLabel: startIso + ' s/d ' + nextIso
  };
}

/**
 * Dipanggil oleh HR&GA Workspace (/api/hrms/pull-leave & hrms-proxy) untuk menarik saldo cuti
 * dengan patokan utama NIK dan perhitungan hak cuti otomatis 1 tahun sejak tanggal masuk.
 */
function getEmployeeLeaves(token) {
  if (!token) return { success: false, message: 'Sesi HRMS tidak valid.' };
  var empRes = getEmployees(token);
  if (!empRes || empRes.success === false) {
    return { success: false, message: (empRes && empRes.message) || 'Gagal membaca data karyawan HRMS.' };
  }
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var leaveSheet = null;
  var candidateNames = ['Cuti', 'CUTI', 'Annual Leave', 'Saldo Cuti', 'Data Cuti', 'Cuti Tahunan'];
  for (var i = 0; i < candidateNames.length; i++) {
    leaveSheet = ss.getSheetByName(candidateNames[i]);
    if (leaveSheet) break;
  }

  var sheetByNik = {};
  if (leaveSheet && leaveSheet.getLastRow() >= 2) {
    var vals = leaveSheet.getDataRange().getValues();
    var headers = vals[0].map(function (h) { return String(h || '').trim(); });
    for (var r = 1; r < vals.length; r++) {
      var obj = {};
      for (var c = 0; c < headers.length; c++) {
        if (headers[c]) obj[headers[c]] = vals[r][c];
      }
      var nk = normalizeNikSyncKey_(obj.NIK || obj.Nik || obj.nik || obj['NO KARYAWAN'] || '');
      if (nk && !sheetByNik[nk]) sheetByNik[nk] = obj;
    }
  }

  var todayIso = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
  var empList = Array.isArray(empRes.data) ? empRes.data : [];
  var out = [];
  for (var j = 0; j < empList.length; j++) {
    var emp = empList[j];
    var nikRaw = String(emp.NIK || emp.Nik || '').trim();
    var nk = normalizeNikSyncKey_(nikRaw);
    if (!nk) continue;
    var leaveRow = sheetByNik[nk] || {};
    var joinVal = emp['TGL MASUK'] || emp.join_date || leaveRow['TGL MASUK'] || leaveRow.join_date || '';
    var quotaCfg = Number(leaveRow['Hak Cuti'] || leaveRow['HAK CUTI'] || leaveRow.annual_quota || 12);
    var bersamaCfg = Number(leaveRow['Cuti Bersama'] || leaveRow['CUTI BERSAMA'] || leaveRow.cuti_bersama_used || 6);
    var ent = calculateAnnualLeaveEntitlement_(joinVal, todayIso, quotaCfg, bersamaCfg);

    var dates = [];
    for (var dIdx = 1; dIdx <= 12; dIdx++) {
      var rawDt = leaveRow['Tgl ' + dIdx] || leaveRow['TGL ' + dIdx] || leaveRow['tgl' + dIdx];
      var isoDt = parseHrgaDateIso_(rawDt);
      if (isoDt) dates.push(isoDt);
    }
    var rawCombined = String(leaveRow['Tanggal Cuti'] || leaveRow.diambil_dates || '').trim();
    if (rawCombined) {
      rawCombined.split(/[,;\n]+/).forEach(function (part) {
        var isoPart = parseHrgaDateIso_(part);
        if (isoPart) dates.push(isoPart);
      });
    }

    out.push({
      NIK: nikRaw,
      NAMA: String(emp.NAMA || emp.full_name || leaveRow.NAMA || ''),
      PT: String(leaveRow.PT || emp.PERUSAHAAN || emp.company_entity || 'MITRA'),
      PLANT: String(emp['HOME BASE'] || leaveRow.PLANT || ''),
      PERUSAHAAN: String(emp.PERUSAHAAN || emp.company_entity || 'MITRA'),
      'TGL MASUK': ent.joinDate,
      annual_quota: ent.annualQuota,
      cuti_bersama_used: ent.cutiBersamaUsed,
      diambil_dates: dates,
      renewal_date: ent.renewalDate,
      period_label: ent.periodLabel,
      eligible_for_leave: ent.eligible
    });
  }
  return { success: true, data: out };
}

