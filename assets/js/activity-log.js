// Centralized Workspace Activity Logger (Supabase Live + Demo localStorage)

export const DEMO_ACTIVITY_LOGS_KEY = 'hrga_demo_activity_logs_v1';
const DEMO_MAX_LOGS = 300;
const SENSITIVE_KEY_RE = /(pass(?:word)?|pin(?:_encrypted)?|token|secret|apikey|api_key|authorization|service_role|private_key|cookie)/i;

export const ACTIVITY_MODULE_LABELS = {
  auth: 'Autentikasi',
  recruitment: 'Rekrutmen',
  employees: 'Employee Directory',
  pkwt: 'PKWT & Kontrak',
  attendance: 'Absensi & Kalender',
  leave: 'Annual Leave',
  staff: 'Staff & Report',
  driver: 'Driver & Kendaraan',
  stationery: 'Stationery / ATK',
  hrms: 'Cloud Relay HRMS',
  settings: 'System Settings',
  users: 'Manajemen User',
  import: 'Import Data'
};

export function sanitizeActivityDetails(input, depth = 0) {
  if (input === null || input === undefined) return undefined;
  if (depth > 3) return '[truncated]';
  if (typeof input === 'string') {
    return input.length > 400 ? `${input.slice(0, 397)}...` : input;
  }
  if (typeof input === 'number') {
    return Number.isFinite(input) ? input : null;
  }
  if (typeof input === 'boolean') return input;
  if (Array.isArray(input)) {
    return input.slice(0, 20).map(item => sanitizeActivityDetails(item, depth + 1));
  }
  if (typeof input === 'object') {
    const out = {};
    let count = 0;
    for (const [k, v] of Object.entries(input)) {
      if (count >= 25) break;
      if (SENSITIVE_KEY_RE.test(String(k))) continue;
      const cleanVal = sanitizeActivityDetails(v, depth + 1);
      if (cleanVal !== undefined) {
        out[String(k).slice(0, 64)] = cleanVal;
        count += 1;
      }
    }
    return out;
  }
  return String(input).slice(0, 200);
}

function resolveActor(ctxOrActor = {}) {
  const src = ctxOrActor && typeof ctxOrActor === 'object' ? ctxOrActor : {};
  const prof = src.profile && typeof src.profile === 'object' ? src.profile : src;
  return {
    username: String(prof.username || src.actor_username || '').trim(),
    nik: String(prof.employeeNik || prof.employee_nik || src.actor_nik || '').trim().toUpperCase(),
    name: String(prof.displayName || prof.display_name || src.actor_name || '').trim()
  };
}

export function buildActivityLogEntry(ctxOrActor = {}, opts = {}) {
  const actor = resolveActor(ctxOrActor);
  const rawStatus = String(opts.status || 'success').trim().toLowerCase();
  const status = rawStatus === 'failed' || rawStatus === 'error' ? 'failed' : 'success';
  const cleanMod = String(opts.module || 'system').trim().toLowerCase() || 'system';
  const cleanAct = String(opts.action || 'action').trim() || 'action';
  const cleanErr = opts.error_message || opts.errorMessage || opts.error;
  const errStr = cleanErr ? String(cleanErr?.message || cleanErr).trim().slice(0, 600) : null;
  const cleanSummary = String(opts.summary || `${cleanMod}: ${cleanAct}`).trim().slice(0, 400);
  const cleanDetails = sanitizeActivityDetails(opts.details || {});
  return {
    module: cleanMod,
    action: cleanAct,
    status,
    summary: cleanSummary,
    target_type: String(opts.target_type || opts.targetType || '').trim().slice(0, 80),
    target_id: String(opts.target_id || opts.targetId || '').trim().slice(0, 120),
    error_message: errStr || null,
    details: cleanDetails && typeof cleanDetails === 'object' && !Array.isArray(cleanDetails) ? cleanDetails : {},
    actor_username: actor.username,
    actor_nik: actor.nik,
    actor_name: actor.name
  };
}

export function readDemoActivityLogs() {
  try {
    const raw = JSON.parse(localStorage.getItem(DEMO_ACTIVITY_LOGS_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function writeDemoActivityLogs(rows = []) {
  try {
    localStorage.setItem(DEMO_ACTIVITY_LOGS_KEY, JSON.stringify((rows || []).slice(0, DEMO_MAX_LOGS)));
  } catch {}
}

export async function recordWorkspaceActivity(ctx = {}, opts = {}) {
  try {
    const entry = buildActivityLogEntry(ctx, opts);
    const isDemo = Boolean(ctx?.isDemoMode || !ctx?.supabase || typeof ctx.supabase?.rpc !== 'function');
    if (isDemo) {
      const existing = readDemoActivityLogs();
      const row = {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        created_at: new Date().toISOString(),
        ...entry
      };
      writeDemoActivityLogs([row, ...existing]);
      return { ok: true, id: row.id, created_at: row.created_at, mode: 'demo' };
    }
    const rpcCall = Promise.resolve(ctx.supabase.rpc('log_workspace_activity_rpc', {
      p_module: entry.module,
      p_action: entry.action,
      p_status: entry.status,
      p_summary: entry.summary,
      p_target_type: entry.target_type,
      p_target_id: entry.target_id,
      p_error_message: entry.error_message,
      p_details: entry.details,
      p_actor_username: entry.actor_username || null,
      p_actor_nik: entry.actor_nik || null,
      p_actor_name: entry.actor_name || null
    }));
    const res = await rpcCall;
    if (res?.error) {
      return { ok: false, error: res.error };
    }
    return res?.data || { ok: true };
  } catch (err) {
    return { ok: false, error: err };
  }
}

export async function fetchWorkspaceActivityLogs(ctx = {}, {
  limit = 50,
  offset = 0,
  module = 'all',
  status = 'all',
  query = ''
} = {}) {
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  const safeOffset = Math.max(0, Number(offset) || 0);
  const cleanMod = String(module || 'all').trim().toLowerCase();
  const cleanStatus = String(status || 'all').trim().toLowerCase();
  const cleanQuery = String(query || '').trim().toLowerCase();

  if (ctx?.isDemoMode || !ctx?.supabase || typeof ctx.supabase?.rpc !== 'function') {
    const all = readDemoActivityLogs();
    const filtered = all.filter(item => {
      if (cleanMod && cleanMod !== 'all' && String(item.module || '').toLowerCase() !== cleanMod) return false;
      if (cleanStatus && cleanStatus !== 'all' && String(item.status || '').toLowerCase() !== cleanStatus) return false;
      if (cleanQuery) {
        const hay = [
          item.summary,
          item.action,
          item.actor_name,
          item.actor_nik,
          item.actor_username,
          item.error_message,
          item.target_id
        ].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(cleanQuery)) return false;
      }
      return true;
    });
    return {
      ok: true,
      total: filtered.length,
      limit: safeLimit,
      offset: safeOffset,
      rows: filtered.slice(safeOffset, safeOffset + safeLimit)
    };
  }

  const res = await Promise.resolve(ctx.supabase.rpc('list_workspace_activity_logs_rpc', {
    p_limit: safeLimit,
    p_offset: safeOffset,
    p_module: cleanMod === 'all' ? null : cleanMod,
    p_status: cleanStatus === 'all' ? null : cleanStatus,
    p_query: cleanQuery || null
  }));
  if (res?.error) throw res.error;
  return res?.data || { ok: true, total: 0, limit: safeLimit, offset: safeOffset, rows: [] };
}

export function formatActivityTimestamp(iso = '') {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return String(iso);
  const pad = n => String(n).padStart(2, '0');
  return `${pad(dt.getDate())}-${pad(dt.getMonth() + 1)}-${dt.getFullYear()} ${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`;
}
