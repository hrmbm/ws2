# Panduan Pemasangan Sync Two-Way di Google Apps Script HRMS

Live HRMS belum diubah sama sekali. Terapkan 4 langkah berikut di editor Google Apps Script HRMS:

## 1. Tambah File Script `HrgaSync.gs`
1. Buka project Google Apps Script HRMS Anda -> klik **+** di bagian *Files* -> **Script** -> beri nama `HrgaSync`.
2. Salin seluruh isi file `docs/hrms-sync-apps-script.gs` ke dalam `HrgaSync.gs` lalu simpan (`Ctrl+S`).

## 2. Sambungkan Router di `doPost(e)` Utama
Cari fungsi `doPost(e)` yang sudah ada di file `.gs` utama Anda, lalu tambahkan 2 baris berikut di **baris paling atas** fungsi `doPost(e)` agar request JSON dari HR&GA Workspace diproses tanpa mengganggu webhook WhatsApp lama:

```javascript
function doPost(e) {
  var hrgaRes = handleHrgaSyncPost_(e);
  if (hrgaRes) return hrgaRes;

  // ...biarkan kode doPost lama (WhatsApp webhook, dll) tetap di bawah ini...
}
```

## 3. Tambah Tombol Notifikasi & Modal Approval di `Index.html`
Buka `Index.html` di Google Apps Script:
1. Cari elemen `<div class="topbar-date-tools"...>`, lalu tempel potongan **Bagian 1 (`#hrgaSyncNotifBtn`)** dari `docs/hrms-sync-ui-snippet.html` tepat di sebelah `<button id="cutiReminderButton"...>`.
2. Tempel potongan **Bagian 2 (`<style>`, `<div id="hrgaSyncModal">`, `<script>`)** tepat sebelum tag penutup `</body>`.
3. Cari fungsi `function showApp()` di `Index.html`, lalu tambahkan 1 baris pemanggilan di dalamnya (tepat di dekat `refreshCutiReminderNotifications_` atau `setupPerformanceCheckin()`):

```javascript
  if (typeof initHrgaSyncNotifier_ === 'function') initHrgaSyncNotifier_();
```

## 4. Deploy Ulang Web App
1. Klik **Deploy** -> **Manage deployments** -> klik ikon pensil (**Edit**) pada deployment aktif Anda.
2. Ubah **Version** menjadi **New version**, lalu klik **Deploy**.
   - Menggunakan *Manage deployments -> New version* menjaga URL `/exec` tetap sama seperti sebelumnya sehingga tombol **Sinkronkan dengan HRMS** dan **Tarik Cuti HRMS** di HR&GA Workspace langsung terhubung.

## 5. Sinkronisasi Annual Leave (1 Tahun Masa Kerja & Patokan NIK)
- `HrgaSync.gs` menyertakan `calculateAnnualLeaveEntitlement_` dan `getEmployeeLeaves(token)` (`hrms_sync_pull_leave`).
- Pencocokan antar HRMS dan Workspace menggunakan **NIK** sebagai kunci utama.
- Karyawan yang masa kerjanya belum genap **1 tahun** dari `TGL MASUK` (`join_date`) otomatis memiliki hak cuti `0`, dan hak cuti baru timbul serta ter-renew otomatis setiap ulang tahun tanggal masuk kerja.

