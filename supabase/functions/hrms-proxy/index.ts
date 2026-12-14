// Supabase Edge Function: hrms-proxy
// Bridges static clients (e.g. GitHub Pages) to unmodified Google Apps Script HRMS via /callback RPC.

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

async function pullEmployeesViaGasRpc(webAppUrl: string, email: string, password: string) {
  const loginRes = await invokeHrmsGasRpc(webAppUrl, 'login', [email, password, { source: 'HRGA_WORKSPACE_SYNC' }]);
  if (!loginRes.ok) {
    return {
      ok: false,
      status: loginRes.status || 401,
      code: loginRes.code || 'HRMS_AUTH_FAILED',
      error: loginRes.error || 'Login ke HRMS gagal.'
    };
  }
  const loginData = loginRes.result as Record<string, unknown> | null;
  if (!loginData || !loginData.success || !loginData.token) {
    return {
      ok: false,
      status: 401,
      code: 'HRMS_AUTH_FAILED',
      error: String(loginData?.message || 'Email atau password HRMS salah.')
    };
  }
  const token = String(loginData.token);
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
  const loginRes = await invokeHrmsGasRpc(webAppUrl, 'login', [email, password, { source: 'HRGA_WORKSPACE_SYNC' }]);
  if (!loginRes.ok) {
    return {
      ok: false,
      status: loginRes.status || 401,
      code: loginRes.code || 'HRMS_AUTH_FAILED',
      error: loginRes.error || 'Login ke HRMS gagal.'
    };
  }
  const loginData = loginRes.result as Record<string, unknown> | null;
  if (!loginData || !loginData.success || !loginData.token) {
    return {
      ok: false,
      status: 401,
      code: 'HRMS_AUTH_FAILED',
      error: String(loginData?.message || 'Email atau password HRMS salah.')
    };
  }
  const token = String(loginData.token);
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
  const loginRes = await invokeHrmsGasRpc(webAppUrl, 'login', [email, password, { source: 'HRGA_WORKSPACE_SYNC' }]);
  if (!loginRes.ok) {
    return {
      ok: false,
      status: loginRes.status || 401,
      code: loginRes.code || 'HRMS_AUTH_FAILED',
      error: loginRes.error || 'Login ke HRMS gagal.'
    };
  }
  const loginData = loginRes.result as Record<string, unknown> | null;
  if (!loginData || !loginData.success || !loginData.token) {
    return {
      ok: false,
      status: 401,
      code: 'HRMS_AUTH_FAILED',
      error: String(loginData?.message || 'Email atau password HRMS salah.')
    };
  }
  const token = String(loginData.token);
  const normNik = (v: unknown) => String(v ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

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

async function verifyWorkspaceSession(req: Request): Promise<{ ok: boolean; status?: number; error?: string }> {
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
  const apiKey = Deno.env.get('SUPABASE_ANON_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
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
    return { ok: true };
  } catch {
    return {
      ok: false,
      status: 502,
      error: 'Gagal memverifikasi sesi Workspace di Supabase.'
    };
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, code: 'METHOD_NOT_ALLOWED', error: 'Gunakan method POST.' }, 405);
  }

  const authCheck = await verifyWorkspaceSession(req);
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
  const isPostAction = rawAction === 'post' || rawAction === 'hrms_sync_post';
  const isLeavePullAction = rawAction === 'pull_leave' || rawAction === 'hrms_sync_pull_leave';
  const webAppUrl = validateHrmsUrl(body.webAppUrl);
  const email = String(body.email || '').trim();
  const password = String(body.password || '');

  if (!webAppUrl) {
    return jsonResponse({ ok: false, code: 'INVALID_HRMS_URL', error: 'URL Web App Google Apps Script HRMS tidak valid.' }, 400);
  }
  if (!email || !password) {
    return jsonResponse({ ok: false, code: 'MISSING_CREDENTIALS', error: 'Email dan password HRMS wajib diisi.' }, 400);
  }

  try {
    if (isPostAction) {
      const items = Array.isArray(body.items) ? (body.items as Array<Record<string, unknown>>) : [];
      if (!items.length) {
        return jsonResponse({ ok: false, code: 'EMPTY_ITEMS', error: 'Tidak ada item perubahan untuk dikirim ke HRMS.' }, 400);
      }
      const postRes = await postEmployeesViaGasRpc(webAppUrl, email, password, items);
      if (!postRes.ok) {
        return jsonResponse({
          ok: false,
          code: postRes.code || 'HRMS_POST_FAILED',
          error: postRes.error || 'Gagal mengirim perubahan ke HRMS.',
          details: postRes.data || null
        }, postRes.status || 400);
      }
      return jsonResponse(postRes.data, 200);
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
