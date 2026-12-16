// Supabase Edge Function: hrms-proxy
// Bridges HR&GA Workspace clients to Google Apps Script HRMS via /callback RPC.
// Handles Pull (Directory, Leave) and Authorized Cloud Relay Post (Directory, Attendance Recap, Annual Leave).

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Max-Age': '86400'
};

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

function validateHrmsUrl(raw: unknown): string | null {
  const candidate = String(raw || '').trim();
  if (!candidate) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.hostname !== 'script.google.com') return null;
    if (!/^\/macros\/s\/[A-Za-z0-9_-]+\/(?:exec|dev)$/.test(parsed.pathname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function normalizeIdentifier(value: unknown): string {
  return String(value ?? '').trim().toLowerCase().replace(/\s+/g, '');
}

function normNik(value: unknown): string {
  return String(value ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function buildGasCallbackUrl(webAppUrl: string): string {
  const parsed = new URL(webAppUrl);
  parsed.pathname = parsed.pathname.replace(/\/(?:exec|dev)$/, '/callback');
  parsed.search = '';
  parsed.searchParams.set('nocache_id', `${Date.now()}${Math.floor(Math.random() * 1000)}`);
  parsed.searchParams.set('rt', 'j');
  parsed.searchParams.set('csid', '');
  parsed.searchParams.set('mid', '');
  parsed.searchParams.set('mctx', '');
  parsed.searchParams.set('eei', '');
  parsed.searchParams.set('func', '');
  parsed.searchParams.set('token', '');
  return parsed.toString();
}

function findGasOpExecFrame(node: unknown): unknown[] | null {
  if (!Array.isArray(node)) return null;
  if (node[0] === 'op.exec') return node;
  for (const child of node) {
    if (Array.isArray(child)) {
      const found = findGasOpExecFrame(child);
      if (found) return found;
    }
  }
  return null;
}

function parseGasCallbackResponse(rawText = ''): {
  ok: boolean;
  status?: number;
  code?: string;
  error?: string;
  result?: unknown;
} {
  const cleaned = String(rawText || '').replace(/^\)\]\}'\s*/, '').trim();
  if (!cleaned || /^</.test(cleaned)) {
    return {
      ok: false,
      status: 502,
      code: 'HRMS_RPC_PARSE_ERROR',
      error: 'Respon /callback HRMS bukan JSON RPC yang valid.'
    };
  }
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return {
      ok: false,
      status: 502,
      code: 'HRMS_RPC_PARSE_ERROR',
      error: 'Gagal membaca format JSON RPC dari HRMS.'
    };
  }
  const opExec = findGasOpExecFrame(parsed);
  if (!opExec) {
    return {
      ok: false,
      status: 502,
      code: 'HRMS_RPC_PARSE_ERROR',
      error: 'Frame op.exec tidak ditemukan pada respon HRMS.'
    };
  }
  if (opExec[2]) {
    const errNode = opExec[2];
    const rawMsg = (Array.isArray(errNode)
      ? String(errNode[2] || errNode[1] || errNode[0] || 'ScriptError')
      : String(errNode || 'ScriptError'))
      .replace(/^Error:\s*/i, '')
      .trim();
    const isAuthError = /email|password|login|token|auth|session|izin|akses|salah/i.test(rawMsg);
    return {
      ok: false,
      status: isAuthError ? 401 : 400,
      code: isAuthError ? 'HRMS_AUTH_FAILED' : 'HRMS_SCRIPT_ERROR',
      error: rawMsg || 'Eksekusi fungsi HRMS gagal.'
    };
  }
  const opVal = Array.isArray(opExec[1]) ? opExec[1][1] : undefined;
  if (typeof opVal === 'string') {
    try {
      return { ok: true, result: JSON.parse(opVal) };
    } catch {
      return { ok: true, result: opVal };
    }
  }
  return { ok: true, result: opVal ?? null };
}

async function invokeHrmsGasRpc(webAppUrl: string, fnName: string, args: unknown[] = []) {
  const callbackUrl = buildGasCallbackUrl(webAppUrl);
  const bodyParams = new URLSearchParams({
    request: JSON.stringify([fnName, JSON.stringify(args), null, [0], null, null, null, 0])
  });
  const res = await fetch(callbackUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8',
      'X-Same-Domain': '1'
    },
    body: bodyParams.toString(),
    redirect: 'follow',
    signal: AbortSignal.timeout(55000)
  });
  const text = await res.text();
  if (!res.ok) {
    return {
      ok: false,
      status: 502,
      code: 'HRMS_RPC_HTTP_ERROR',
      error: `HRMS /callback merespon HTTP ${res.status}.`
    };
  }
  return parseGasCallbackResponse(text);
}

async function loginHrmsGas(webAppUrl: string, email: string, password: string) {
  const loginRes = await invokeHrmsGasRpc(webAppUrl, 'login', [email, password, { source: 'HRGA_WORKSPACE_SYNC' }]);
  if (!loginRes.ok) {
    return {
      ok: false as const,
      status: loginRes.status || 401,
      code: loginRes.code || 'HRMS_AUTH_FAILED',
      error: loginRes.error || 'Login ke HRMS gagal.'
    };
  }
  const loginData = loginRes.result as Record<string, unknown> | null;
  if (!loginData || !loginData.success || !loginData.token) {
    return {
      ok: false as const,
      status: 401,
      code: 'HRMS_AUTH_FAILED',
      error: String(loginData?.message || 'Email atau password HRMS salah.')
    };
  }
  return {
    ok: true as const,
    token: String(loginData.token),
    loginData
  };
}

async function pullEmployeesViaGasRpc(webAppUrl: string, email: string, password: string) {
  const auth = await loginHrmsGas(webAppUrl, email, password);
  if (!auth.ok) return auth;
  const { token, loginData } = auth;
  try {
    const empRes = await invokeHrmsGasRpc(webAppUrl, 'getEmployees', [token]);
    if (!empRes.ok) {
      return {
        ok: false,
        status: empRes.status || 502,
        code: empRes.code || 'HRMS_PULL_FAILED',
        error: empRes.error || 'Gagal membaca data karyawan dari HRMS.'
      };
    }
    const payload = empRes.result as Record<string, unknown> | unknown[] | null;
    const rows = Array.isArray(payload)
      ? payload
      : (Array.isArray(payload?.data)
        ? payload.data
        : (Array.isArray(payload?.employees)
          ? payload.employees
          : (Array.isArray(payload?.rows) ? payload.rows : null)));
    if (!rows) {
      return {
        ok: false,
        status: 502,
        code: 'HRMS_INVALID_PAYLOAD',
        error: String((payload as Record<string, unknown> | null)?.message || (payload as Record<string, unknown> | null)?.error || 'Format daftar karyawan dari HRMS tidak dikenali.')
      };
    }
    return {
      ok: true,
      status: 200,
      data: {
        ok: true,
        mode: 'gas_rpc_edge',
        employees: rows,
        user: loginData.user || null,
        permissions: (payload as Record<string, unknown> | null)?.permissions || loginData.permissions || null,
        pulledAt: new Date().toISOString()
      }
    };
  } finally {
    await invokeHrmsGasRpc(webAppUrl, 'logout', [token]).catch(() => {});
  }
}

async function pullLeavesViaGasRpc(webAppUrl: string, email: string, password: string) {
  const auth = await loginHrmsGas(webAppUrl, email, password);
  if (!auth.ok) return auth;
  const { token, loginData } = auth;
  try {
    let leaveRes = await invokeHrmsGasRpc(webAppUrl, 'getCutiKaryawan', [token, {}]);
    if (!leaveRes.ok) {
      const legacyRes = await invokeHrmsGasRpc(webAppUrl, 'getEmployeeLeaves', [token]).catch(() => null);
      if (legacyRes?.ok) leaveRes = legacyRes;
    }
    if (!leaveRes.ok) {
      return {
        ok: false,
        status: leaveRes.status || 502,
        code: leaveRes.code || 'HRMS_LEAVE_PULL_FAILED',
        error: leaveRes.error || 'Fungsi getCutiKaryawan / getEmployeeLeaves belum merespon di HRMS.'
      };
    }
    const payload = leaveRes.result as Record<string, unknown> | unknown[] | null;
    const rows = Array.isArray(payload)
      ? payload
      : (Array.isArray(payload?.data)
        ? payload.data
        : (Array.isArray(payload?.leaves)
          ? payload.leaves
          : (Array.isArray(payload?.cuti)
            ? payload.cuti
            : (Array.isArray(payload?.rows) ? payload.rows : null))));
    if (!rows) {
      return {
        ok: false,
        status: 502,
        code: 'HRMS_INVALID_PAYLOAD',
        error: String((payload as Record<string, unknown> | null)?.message || (payload as Record<string, unknown> | null)?.error || 'Format daftar cuti dari HRMS tidak dikenali.')
      };
    }
    return {
      ok: true,
      status: 200,
      data: {
        ok: true,
        mode: 'gas_rpc_edge_leave',
        leaves: rows,
        headers: !Array.isArray(payload) && Array.isArray(payload?.headers) ? payload.headers : null,
        user: loginData.user || null,
        pulledAt: new Date().toISOString()
      }
    };
  } finally {
    await invokeHrmsGasRpc(webAppUrl, 'logout', [token]).catch(() => {});
  }
}

async function postEmployeesViaGasRpc(
  webAppUrl: string,
  email: string,
  password: string,
  items: Array<Record<string, unknown>> = []
) {
  const auth = await loginHrmsGas(webAppUrl, email, password);
  if (!auth.ok) return auth;
  const { token } = auth;

  try {
    const existingRes = await invokeHrmsGasRpc(webAppUrl, 'getEmployees', [token]);
    const existingPayload = existingRes?.result as Record<string, unknown> | unknown[] | null;
    const existingRows = Array.isArray(existingPayload)
      ? existingPayload
      : (Array.isArray(existingPayload?.data) ? existingPayload.data : []);
    const rowNumByNik = new Map<string, number>();
    for (const r of existingRows as Array<Record<string, unknown>>) {
      const k = normNik(r?.NIK ?? r?.nik ?? r?.employee_no ?? '');
      const rn = Number(r?._rowNumber);
      if (k && Number.isFinite(rn) && rn > 0 && !rowNumByNik.has(k)) {
        rowNumByNik.set(k, rn);
      }
    }

    let updatedCount = 0;
    let addedCount = 0;
    const errors: Array<Record<string, unknown>> = [];

    for (const item of items || []) {
      const action = String(item?.action || '').toLowerCase();
      const rowData = (item?.proposedRow || item?.data || null) as Record<string, unknown> | null;
      if (!rowData || typeof rowData !== 'object') {
        errors.push({ nik: item?.nik || '', action, error: 'Payload baris HRMS kosong.' });
        continue;
      }
      if (action === 'update') {
        const nikKey = normNik(item?.nik || rowData?.NIK || rowData?.nik || '');
        const resolvedRowNum = Number(item?.rowNumber) || rowNumByNik.get(nikKey) || 0;
        if (!resolvedRowNum) {
          errors.push({ nik: item?.nik || nikKey, action, error: 'Nomor baris HRMS (_rowNumber) tidak ditemukan.' });
          continue;
        }
        const updRes = await invokeHrmsGasRpc(webAppUrl, 'updateEmployee', [token, resolvedRowNum, rowData]);
        const updObj = updRes.result as Record<string, unknown> | null;
        if (!updRes.ok || updObj?.success === false) {
          errors.push({ nik: item?.nik || nikKey, action, error: updObj?.message || updRes.error || 'Gagal memperbarui baris HRMS.' });
        } else {
          updatedCount += 1;
        }
      } else if (action === 'add') {
        const addRes = await invokeHrmsGasRpc(webAppUrl, 'addEmployee', [token, rowData]);
        const addObj = addRes.result as Record<string, unknown> | null;
        if (!addRes.ok || addObj?.success === false) {
          errors.push({ nik: item?.nik || rowData?.NIK || '', action, error: addObj?.message || addRes.error || 'Gagal menambah baris HRMS.' });
        } else {
          addedCount += 1;
        }
      } else {
        errors.push({ nik: item?.nik || '', action, error: `Aksi tidak didukung: ${action}` });
      }
    }

    const appliedCount = updatedCount + addedCount;
    if (appliedCount === 0 && errors.length > 0) {
      return {
        ok: false,
        status: 400,
        code: 'HRMS_POST_FAILED',
        error: String(errors[0].error || 'Gagal mengirim perubahan ke HRMS.'),
        data: { ok: false, errors }
      };
    }

    return {
      ok: true,
      status: 200,
      data: {
        ok: true,
        mode: 'gas_rpc_edge',
        batchId: `RPC-${Date.now()}`,
        appliedCount,
        updatedCount,
        addedCount,
        errors
      }
    };
  } finally {
    await invokeHrmsGasRpc(webAppUrl, 'logout', [token]).catch(() => {});
  }
}

async function postAttendanceViaGasRpc(
  webAppUrl: string,
  email: string,
  password: string,
  bulan: string,
  tahun: string,
  rows: unknown[][] = [],
  entries: Array<Record<string, unknown>> = []
) {
  const auth = await loginHrmsGas(webAppUrl, email, password);
  if (!auth.ok) return auth;
  const { token } = auth;

  try {
    if (Array.isArray(rows) && rows.length > 1) {
      const bulkRes = await invokeHrmsGasRpc(webAppUrl, 'uploadAbsensiData', [token, { bulan, tahun, rows }]);
      const bulkObj = bulkRes.result as Record<string, unknown> | null;
      if (bulkRes.ok && (!bulkObj || bulkObj.success !== false)) {
        const rowCount = Math.max(0, rows.length - 1);
        return {
          ok: true,
          status: 200,
          data: {
            ok: true,
            mode: 'gas_rpc_edge_bulk_attendance',
            batchId: `ATT-${Date.now()}`,
            bulan,
            tahun,
            appliedCount: Number(bulkObj?.count || bulkObj?.inserted || bulkObj?.updated || rowCount),
            message: String(bulkObj?.message || `Rekap absensi ${bulan} ${tahun} (${rowCount} karyawan) berhasil di-post ke HRMS.`)
          }
        };
      }
      if (!entries.length) {
        return {
          ok: false,
          status: bulkRes.status || 400,
          code: 'HRMS_ATTENDANCE_POST_FAILED',
          error: String((bulkObj?.message as string) || bulkRes.error || 'Gagal mengunggah rekap absensi ke HRMS.')
        };
      }
    }

    // Fallback to row-by-row saveAbsensi if bulk uploadAbsensiData was not used
    const existingRes = await invokeHrmsGasRpc(webAppUrl, 'getAbsensi', [token, { bulan, tahun }, null]).catch(() => null);
    const existingPayload = existingRes?.result as Record<string, unknown> | unknown[] | null;
    const existingRows = Array.isArray(existingPayload)
      ? existingPayload
      : (Array.isArray(existingPayload?.data) ? existingPayload.data : []);
    const rowNumByKey = new Map<string, number>();
    for (const r of existingRows as Array<Record<string, unknown>>) {
      const rNik = normNik(r?.NIK ?? r?.nik ?? '');
      const rBulan = String(r?.BULAN ?? r?.bulan ?? '').trim().toUpperCase();
      const rTahun = String(r?.TAHUN ?? r?.tahun ?? '').trim();
      const rn = Number(r?._rowNumber);
      if (rNik && Number.isFinite(rn) && rn > 0) {
        rowNumByKey.set(`${rNik}|${rBulan || bulan}|${rTahun || tahun}`, rn);
      }
    }

    let appliedCount = 0;
    const errors: Array<Record<string, unknown>> = [];
    const chunkSize = 5;
    for (let i = 0; i < entries.length; i += chunkSize) {
      const slice = entries.slice(i, i + chunkSize);
      const batchRes = await Promise.all(slice.map(async ent => {
        const nik = String(ent.nik || '').trim();
        const key = `${normNik(nik)}|${bulan.toUpperCase()}|${tahun}`;
        const payload = {
          rowNumber: Number(ent.rowNumber || rowNumByKey.get(key) || 0),
          bulan,
          tahun,
          nik,
          nama: String(ent.nama || '').trim(),
          departement: String(ent.departement || '').trim(),
          s: Number(ent.s || 0),
          i: Number(ent.i || 0),
          a: Number(ent.a || 0),
          t: Number(ent.t || 0),
          pa: Number(ent.pa || 0),
          ct: Number(ent.ct || 0),
          pc: Number(ent.pc || 0),
          l: Number(ent.l || 0),
          ds: Number(ent.ds || 0),
          keterangan: String(ent.keterangan || '')
        };
        const r = await invokeHrmsGasRpc(webAppUrl, 'saveAbsensi', [token, payload]);
        const obj = r.result as Record<string, unknown> | null;
        if (!r.ok || obj?.success === false) {
          return { ok: false, nik, error: String(obj?.message || r.error || 'Gagal menyimpan baris absensi.') };
        }
        return { ok: true, nik };
      }));
      for (const item of batchRes) {
        if (item.ok) appliedCount += 1;
        else errors.push({ nik: item.nik, error: item.error });
      }
    }

    if (appliedCount === 0 && errors.length > 0) {
      return {
        ok: false,
        status: 400,
        code: 'HRMS_ATTENDANCE_POST_FAILED',
        error: String(errors[0].error || 'Gagal mempost rekap absensi ke HRMS.'),
        data: { ok: false, errors }
      };
    }

    return {
      ok: true,
      status: 200,
      data: {
        ok: true,
        mode: 'gas_rpc_edge_attendance',
        batchId: `ATT-${Date.now()}`,
        bulan,
        tahun,
        appliedCount,
        errors
      }
    };
  } finally {
    await invokeHrmsGasRpc(webAppUrl, 'logout', [token]).catch(() => {});
  }
}

async function postLeavesViaGasRpc(
  webAppUrl: string,
  email: string,
  password: string,
  entries: Array<Record<string, unknown>> = []
) {
  const auth = await loginHrmsGas(webAppUrl, email, password);
  if (!auth.ok) return auth;
  const { token } = auth;

  try {
    const existingRes = await invokeHrmsGasRpc(webAppUrl, 'getCutiKaryawan', [token, {}]).catch(() => null);
    const existingPayload = existingRes?.result as Record<string, unknown> | unknown[] | null;
    const existingRows = Array.isArray(existingPayload)
      ? existingPayload
      : (Array.isArray(existingPayload?.data)
        ? existingPayload.data
        : (Array.isArray(existingPayload?.leaves) ? existingPayload.leaves : []));

    const rowNumByNik = new Map<string, number>();
    for (const r of existingRows as Array<Record<string, unknown>>) {
      const k = normNik(r?.NIK ?? r?.nik ?? r?.employee_no ?? '');
      const rn = Number(r?._rowNumber);
      if (k && Number.isFinite(rn) && rn > 0 && !rowNumByNik.has(k)) {
        rowNumByNik.set(k, rn);
      }
    }

    let updatedCount = 0;
    let addedCount = 0;
    const errors: Array<Record<string, unknown>> = [];
    const chunkSize = 5;

    for (let i = 0; i < entries.length; i += chunkSize) {
      const slice = entries.slice(i, i + chunkSize);
      const batchRes = await Promise.all(slice.map(async entry => {
        const nik = String(entry.nik || '').trim();
        const k = normNik(nik);
        const existingRowNumber = Number(entry.rowNumber) || rowNumByNik.get(k) || 0;
        const gasPayload = {
          rowNumber: existingRowNumber,
          nik,
          nama: String(entry.nama || '').trim(),
          department: String(entry.department || 'MITRA').trim(),
          tanggalMasuk: String(entry.tanggalMasuk || ''),
          bulanMasuk: String(entry.bulanMasuk || ''),
          jumlahCuti: Number(entry.jumlahCuti || 0),
          cutiBerjalan: Number(entry.cutiBerjalan || 0),
          cutiBisaDiambil: Number(entry.cutiBisaDiambil || 0),
          ct1: String(entry.ct1 || ''),
          ct2: String(entry.ct2 || ''),
          ct3: String(entry.ct3 || ''),
          ct4: String(entry.ct4 || ''),
          ct5: String(entry.ct5 || ''),
          ct6: String(entry.ct6 || ''),
          sisaCuti: Number(entry.sisaCuti || 0),
          terbitCutiBaru: String(entry.terbitCutiBaru || ''),
          periodeCuti: String(entry.periodeCuti || '')
        };
        const res = await invokeHrmsGasRpc(webAppUrl, 'saveCutiKaryawan', [token, gasPayload]);
        const obj = res.result as Record<string, unknown> | null;
        if (!res.ok || obj?.success === false) {
          return { ok: false, nik, isUpdate: existingRowNumber > 0, error: String(obj?.message || res.error || 'Gagal menyimpan cuti ke HRMS.') };
        }
        return { ok: true, nik, isUpdate: existingRowNumber > 0 };
      }));

      for (const item of batchRes) {
        if (item.ok) {
          if (item.isUpdate) updatedCount += 1;
          else addedCount += 1;
        } else {
          errors.push({ nik: item.nik, error: item.error });
        }
      }
    }

    const appliedCount = updatedCount + addedCount;
    if (appliedCount === 0 && errors.length > 0) {
      return {
        ok: false,
        status: 400,
        code: 'HRMS_LEAVE_POST_FAILED',
        error: String(errors[0].error || 'Gagal mengirim Annual Leave ke HRMS.'),
        data: { ok: false, errors }
      };
    }

    return {
      ok: true,
      status: 200,
      data: {
        ok: true,
        mode: 'gas_rpc_edge_leave',
        batchId: `LEAVE-${Date.now()}`,
        appliedCount,
        updatedCount,
        addedCount,
        errors
      }
    };
  } finally {
    await invokeHrmsGasRpc(webAppUrl, 'logout', [token]).catch(() => {});
  }
}

interface CallerContext {
  ok: boolean;
  status?: number;
  error?: string;
  userId?: string;
  cred?: { username?: string; employee_nik?: string; display_name?: string; role?: string } | null;
  storedHrmsConfig?: Record<string, unknown> | null;
}

async function verifyWorkspaceSessionAndContext(req: Request): Promise<CallerContext> {
  const authHeader = req.headers.get('authorization') || '';
  const bearerToken = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!bearerToken) {
    return {
      ok: false,
      status: 401,
      error: 'Sesi Workspace tidak ditemukan. Silakan sign in ulang untuk sinkronisasi HRMS.'
    };
  }

  const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').replace(/\/$/, '');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const apiKey = Deno.env.get('SUPABASE_ANON_KEY') || serviceKey;
  if (!supabaseUrl || !apiKey) {
    return {
      ok: false,
      status: 500,
      error: 'Konfigurasi autentikasi Supabase pada Edge Function belum lengkap.'
    };
  }

  try {
    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: apiKey,
        Authorization: `Bearer ${bearerToken}`
      },
      signal: AbortSignal.timeout(10000)
    });
    if (!userRes.ok) {
      return {
        ok: false,
        status: 401,
        error: 'Sesi Workspace tidak valid atau telah berakhir. Silakan sign in ulang.'
      };
    }
    const user = await userRes.json().catch(() => null) as Record<string, unknown> | null;
    if (!user?.id || user?.is_anonymous === true) {
      return {
        ok: false,
        status: 403,
        error: 'Akun Workspace tidak memiliki izin untuk sinkronisasi HRMS.'
      };
    }

    const userId = String(user.id);
    const adminKey = serviceKey || apiKey;
    const adminAuth = serviceKey ? `Bearer ${serviceKey}` : `Bearer ${bearerToken}`;

    const [credRes, cfgRes] = await Promise.all([
      fetch(`${supabaseUrl}/rest/v1/admin_login_credentials?auth_user_id=eq.${encodeURIComponent(userId)}&select=username,employee_nik,display_name,role&limit=1`, {
        headers: { apikey: adminKey, Authorization: adminAuth },
        signal: AbortSignal.timeout(8000)
      }).catch(() => null),
      fetch(`${supabaseUrl}/rest/v1/portal_settings?key=eq.hrms_connector_config_v1&select=value&limit=1`, {
        headers: { apikey: adminKey, Authorization: adminAuth },
        signal: AbortSignal.timeout(8000)
      }).catch(() => null)
    ]);

    const credRows = credRes?.ok ? await credRes.json().catch(() => []) : [];
    const cfgRows = cfgRes?.ok ? await cfgRes.json().catch(() => []) : [];
    const cred = Array.isArray(credRows) && credRows[0] ? credRows[0] : null;
    const storedHrmsConfig = Array.isArray(cfgRows) && cfgRows[0]?.value && typeof cfgRows[0].value === 'object'
      ? (cfgRows[0].value as Record<string, unknown>)
      : null;

    return {
      ok: true,
      userId,
      cred,
      storedHrmsConfig
    };
  } catch {
    return {
      ok: false,
      status: 502,
      error: 'Gagal memverifikasi sesi Workspace di Supabase.'
    };
  }
}

function isCallerAllowedToPost(ctx: CallerContext): boolean {
  const cred = ctx.cred;
  if (!cred) return false;
  const normUser = normalizeIdentifier(cred.username);
  const normNik = normalizeIdentifier(cred.employee_nik);
  const normDisp = String(cred.display_name || '').trim().toLowerCase();
  const isRoot = normUser === 'admin' || normNik === 'admin' || normDisp === 'administrator';
  if (isRoot) return true;

  const cfg = ctx.storedHrmsConfig || {};
  if (String(cfg.postAccessMode || '') !== 'selected_users') return false;
  const allowedList = Array.isArray(cfg.postAllowedNiks) ? cfg.postAllowedNiks : [];
  const allowedSet = new Set(allowedList.map(v => normalizeIdentifier(v)).filter(Boolean));
  return (Boolean(normUser) && allowedSet.has(normUser)) || (Boolean(normNik) && allowedSet.has(normNik));
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, code: 'METHOD_NOT_ALLOWED', error: 'Gunakan method POST.' }, 405);
  }

  const authCheck = await verifyWorkspaceSessionAndContext(req);
  if (!authCheck.ok) {
    return jsonResponse({
      ok: false,
      code: authCheck.status === 403 ? 'FORBIDDEN' : 'UNAUTHORIZED',
      error: authCheck.error
    }, authCheck.status || 401);
  }

  let body: Record<string, unknown> = {};
  try {
    body = await req.json() as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, code: 'INVALID_JSON', error: 'Body permintaan bukan JSON valid.' }, 400);
  }

  const rawAction = String(body.action || 'pull').toLowerCase();
  const isDirPostAction = rawAction === 'post' || rawAction === 'hrms_sync_post' || rawAction === 'post_directory';
  const isAttPostAction = rawAction === 'post_attendance' || rawAction === 'hrms_sync_post_attendance';
  const isLeavePostAction = rawAction === 'post_leave' || rawAction === 'hrms_sync_post_leave';
  const isAnyPostAction = isDirPostAction || isAttPostAction || isLeavePostAction;
  const isLeavePullAction = rawAction === 'pull_leave' || rawAction === 'hrms_sync_pull_leave';

  if (isAnyPostAction && !isCallerAllowedToPost(authCheck)) {
    return jsonResponse({
      ok: false,
      code: 'FORBIDDEN_POST',
      error: 'Akses Mode Post HRMS dibatasi untuk Root Admin atau user yang diizinkan pada System Settings.'
    }, 403);
  }

  const storedCfg = authCheck.storedHrmsConfig || {};
  const webAppUrl = validateHrmsUrl(body.webAppUrl || storedCfg.webAppUrl);
  const email = String(body.email || storedCfg.email || '').trim();
  const password = String(body.password || storedCfg.password || '');

  if (!webAppUrl) {
    return jsonResponse({ ok: false, code: 'INVALID_HRMS_URL', error: 'URL Web App Google Apps Script HRMS tidak valid atau belum dikonfigurasi di Settings.' }, 400);
  }
  if (!email || !password) {
    return jsonResponse({ ok: false, code: 'MISSING_CREDENTIALS', error: 'Kredensial akun HRMS belum diisi di System Settings.' }, 400);
  }

  try {
    if (isDirPostAction) {
      const items = Array.isArray(body.items) ? (body.items as Array<Record<string, unknown>>) : [];
      if (!items.length) {
        return jsonResponse({ ok: false, code: 'EMPTY_ITEMS', error: 'Tidak ada item perubahan Employee Directory untuk dikirim ke HRMS.' }, 400);
      }
      const postRes = await postEmployeesViaGasRpc(webAppUrl, email, password, items);
      if (!postRes.ok) {
        return jsonResponse({
          ok: false,
          code: postRes.code || 'HRMS_POST_FAILED',
          error: postRes.error || 'Gagal mengirim perubahan Employee Directory ke HRMS.',
          details: postRes.data || null
        }, postRes.status || 400);
      }
      return jsonResponse(postRes.data, 200);
    }

    if (isAttPostAction) {
      const bulan = String(body.bulan || '').trim().toUpperCase();
      const tahun = String(body.tahun || '').trim();
      const rows = Array.isArray(body.rows) ? (body.rows as unknown[][]) : [];
      const entries = Array.isArray(body.entries) ? (body.entries as Array<Record<string, unknown>>) : [];
      if (!bulan || !tahun || (rows.length <= 1 && !entries.length)) {
        return jsonResponse({ ok: false, code: 'EMPTY_ATTENDANCE', error: 'Data rekap absensi bulanan kosong atau bulan/tahun tidak valid.' }, 400);
      }
      const attRes = await postAttendanceViaGasRpc(webAppUrl, email, password, bulan, tahun, rows, entries);
      if (!attRes.ok) {
        return jsonResponse({
          ok: false,
          code: attRes.code || 'HRMS_ATTENDANCE_POST_FAILED',
          error: attRes.error || 'Gagal mempost rekap absensi ke HRMS.',
          details: attRes.data || null
        }, attRes.status || 400);
      }
      return jsonResponse(attRes.data, 200);
    }

    if (isLeavePostAction) {
      const entries = Array.isArray(body.entries) ? (body.entries as Array<Record<string, unknown>>) : [];
      if (!entries.length) {
        return jsonResponse({ ok: false, code: 'EMPTY_LEAVES', error: 'Tidak ada data Annual Leave untuk dikirim ke HRMS.' }, 400);
      }
      const leavePostRes = await postLeavesViaGasRpc(webAppUrl, email, password, entries);
      if (!leavePostRes.ok) {
        return jsonResponse({
          ok: false,
          code: leavePostRes.code || 'HRMS_LEAVE_POST_FAILED',
          error: leavePostRes.error || 'Gagal mengirim Annual Leave ke HRMS.',
          details: leavePostRes.data || null
        }, leavePostRes.status || 400);
      }
      return jsonResponse(leavePostRes.data, 200);
    }

    if (isLeavePullAction) {
      const leaveRes = await pullLeavesViaGasRpc(webAppUrl, email, password);
      if (!leaveRes.ok) {
        return jsonResponse({
          ok: false,
          code: leaveRes.code || 'HRMS_LEAVE_PULL_FAILED',
          error: leaveRes.error || 'Gagal menarik data cuti dari HRMS.'
        }, leaveRes.status || 502);
      }
      return jsonResponse(leaveRes.data, 200);
    }

    if (rawAction === 'pull_attendance' || rawAction === 'hrms_sync_pull_attendance') {
      const targetYear = String(body.year || body.tahun || '2026').trim();
      const defaultMonths = ['JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI', 'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER'];
      const reqMonths = Array.isArray(body.months) && body.months.length
        ? body.months.map(m => String(m || '').trim().toUpperCase()).filter(Boolean)
        : (body.bulan ? [String(body.bulan).trim().toUpperCase()] : defaultMonths);

      const auth = await loginHrmsGas(webAppUrl, email, password);
      if (!auth.ok) {
        return jsonResponse({
          ok: false,
          code: auth.code || 'HRMS_AUTH_FAILED',
          error: auth.error || 'Login ke HRMS gagal.'
        }, auth.status || 401);
      }
      const { token } = auth;
      try {
        const allRows: Array<Record<string, unknown>> = [];
        const byMonth: Record<string, number> = {};
        for (const bulan of reqMonths) {
          const attRes = await invokeHrmsGasRpc(webAppUrl, 'getAbsensi', [token, { bulan, tahun: targetYear }, null]);
          const payload = attRes?.result as Record<string, unknown> | unknown[] | null;
          const rows = Array.isArray(payload)
            ? payload
            : (Array.isArray(payload?.data)
              ? payload.data
              : (Array.isArray(payload?.rows) ? payload.rows : []));
          byMonth[bulan] = rows.length;
          for (const row of rows as Array<Record<string, unknown>>) {
            if (row && typeof row === 'object') {
              allRows.push({
                ...row,
                BULAN: row.BULAN ?? row.bulan ?? bulan,
                TAHUN: row.TAHUN ?? row.tahun ?? targetYear
              });
            }
          }
        }
        return jsonResponse({
          ok: true,
          mode: 'gas_rpc_edge_pull_attendance',
          year: Number(targetYear) || 2026,
          months: reqMonths,
          byMonth,
          rows: allRows,
          pulledAt: new Date().toISOString()
        }, 200);
      } finally {
        await invokeHrmsGasRpc(webAppUrl, 'logout', [token]).catch(() => {});
      }
    }

    const pullRes = await pullEmployeesViaGasRpc(webAppUrl, email, password);
    if (!pullRes.ok) {
      return jsonResponse({
        ok: false,
        code: pullRes.code || 'HRMS_PULL_FAILED',
        error: pullRes.error || 'Gagal menarik data karyawan dari HRMS.'
      }, pullRes.status || 502);
    }
    return jsonResponse(pullRes.data, 200);
  } catch (err) {
    const errObj = err as { name?: string; message?: string } | null;
    return jsonResponse({
      ok: false,
      code: 'HRMS_NETWORK_ERROR',
      error: errObj?.name === 'TimeoutError'
        ? 'Koneksi ke Google Apps Script HRMS timeout. Coba lagi.'
        : (errObj?.message || 'Gagal menghubungi server HRMS.')
    }, 502);
  }
});
