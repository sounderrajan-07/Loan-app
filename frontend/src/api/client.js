import { trText, isTamil } from '../i18n/translations.js';
import { API_BASE_URL, buildApiUrl } from './config.js';

export { API_BASE_URL, buildApiUrl };
const API_BASE = API_BASE_URL;
export const DEFAULT_TIMEOUT_MS = 20000;
export const EXPORT_TIMEOUT_MS = 60000;

const tabCache = new Map();

export function getTabCache(key) {
  const orgScope = getActiveManagedOrg()?.id || 'default';
  return tabCache.get(`${orgScope}:${key}`) || null;
}

export function setTabCache(key, value) {
  const orgScope = getActiveManagedOrg()?.id || 'default';
  tabCache.set(`${orgScope}:${key}`, value);
}

export function getToken() {
  return localStorage.getItem('fp_token');
}

export function setToken(token) {
  if (token) localStorage.setItem('fp_token', token);
  else localStorage.removeItem('fp_token');
}

export function getActiveManagedOrg() {
  try {
    const raw = sessionStorage.getItem('fp_managed_org');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setActiveManagedOrg(org) {
  if (org && org.id) {
    sessionStorage.setItem(
      'fp_managed_org',
      JSON.stringify({
        id: org.id,
        name: org.name,
        slug: org.slug,
        session_id: org.session_id || null,
        scope: org.scope || 'read_only',
        expires_at: org.expires_at || null,
        reason: org.reason || '',
      })
    );
  } else {
    sessionStorage.removeItem('fp_managed_org');
  }
}

export function isAbortError(err) {
  return Boolean(err && (err.name === 'AbortError' || err.code === 'ABORT_ERR') && !err.isTimeout);
}

function getTimeoutMessage() {
  const htmlLang = typeof document !== 'undefined' ? document.documentElement?.lang : 'en';
  const lang = isTamil(htmlLang) ? 'ta' : 'en';
  return trText(lang, 'ui.request_timed_out');
}

function combineSignals(callerSignal, timeoutSignal) {
  if (!callerSignal) return { signal: timeoutSignal, cleanup: () => {} };
  if (!timeoutSignal) return { signal: callerSignal, cleanup: () => {} };
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.any === 'function') {
    return { signal: AbortSignal.any([callerSignal, timeoutSignal]), cleanup: () => {} };
  }
  const merged = new AbortController();
  const onAbort = () => merged.abort();
  if (callerSignal.aborted || timeoutSignal.aborted) {
    merged.abort();
    return { signal: merged.signal, cleanup: () => {} };
  }
  callerSignal.addEventListener('abort', onAbort, { once: true });
  timeoutSignal.addEventListener('abort', onAbort, { once: true });
  return {
    signal: merged.signal,
    cleanup: () => {
      callerSignal.removeEventListener('abort', onAbort);
      timeoutSignal.removeEventListener('abort', onAbort);
    },
  };
}

/**
 * Shared fetch wrapper with timeout, caller AbortSignal support, and
 * single automatic retry strictly for idempotent GET requests on network/timeout errors.
 */
export async function fetchWithTimeout(url, options = {}) {
  const {
    timeoutMs: customTimeoutMs,
    signal: callerSignal,
    ...fetchOpts
  } = options;

  const isUpload = typeof FormData !== 'undefined' && fetchOpts.body instanceof FormData;
  const effectiveTimeoutMs =
    customTimeoutMs === null || isUpload
      ? null
      : (customTimeoutMs ?? DEFAULT_TIMEOUT_MS);

  const method = String(fetchOpts.method || 'GET').toUpperCase();
  const canRetry = method === 'GET';
  const maxAttempts = canRetry ? 2 : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (callerSignal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const timeoutController = effectiveTimeoutMs ? new AbortController() : null;
    let timedOut = false;
    const timer = effectiveTimeoutMs
      ? setTimeout(() => {
          timedOut = true;
          timeoutController.abort();
        }, effectiveTimeoutMs)
      : null;

    const { signal, cleanup } = combineSignals(callerSignal, timeoutController?.signal);

    try {
      return await fetch(url, { ...fetchOpts, signal });
    } catch (err) {
      if (callerSignal?.aborted) throw err;
      const isNetworkOrTimeout = timedOut || err?.name === 'TypeError';
      if (timedOut) {
        const timeoutErr = new Error(getTimeoutMessage());
        timeoutErr.code = 'REQUEST_TIMEOUT';
        timeoutErr.isTimeout = true;
        if (attempt < maxAttempts && isNetworkOrTimeout) continue;
        throw timeoutErr;
      }
      if (attempt < maxAttempts && isNetworkOrTimeout) continue;
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
      cleanup();
    }
  }
}

export async function apiFetch(path, options = {}) {
  const token = getToken();
  const managedOrg = getActiveManagedOrg();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(managedOrg?.id ? { 'X-Organization-Id': String(managedOrg.id) } : {}),
    ...(options.headers || {}),
  };

  const res = await fetchWithTimeout(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401) {
    setToken(null);
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('text/csv')) {
    if (!res.ok) {
      const err = new Error('Failed to export CSV');
      err.status = res.status;
      throw err;
    }
    return res.text();
  }

  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }

  if (!res.ok) {
    if (res.status === 403 && data?.code === 'SUPPORT_ACCESS_REQUIRED') {
      window.dispatchEvent(new CustomEvent('fp:support-access-expired', { detail: data }));
    }
    const err = new Error(data.error || 'Request failed');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  if (options.withPaginationHeaders) {
    return {
      rows: data,
      hasMore: res.headers.get('X-Has-More') === 'true',
      nextCursor: res.headers.get('X-Next-Cursor') || null,
    };
  }
  return data;
}

/**
 * Fetch all pages for dropdown pickers up to a deliberate hard cap (default 10 pages x 200 = 2,000 rows)
 * so pickers never silently truncate when server pagination defaults to limit=50.
 */
export async function fetchAllPages(path, { limit = 200, maxPages = 10, signal } = {}) {
  const all = [];
  let cursor = null;
  for (let page = 0; page < maxPages; page += 1) {
    const sep = path.includes('?') ? '&' : '?';
    const url = `${path}${sep}limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const res = await apiFetch(url, { signal, withPaginationHeaders: true });
    const rows = Array.isArray(res?.rows) ? res.rows : [];
    all.push(...rows);
    if (!res?.hasMore || !res?.nextCursor) break;
    cursor = res.nextCursor;
  }
  return all;
}
