const API_BASE = '/api';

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
  return Boolean(err && (err.name === 'AbortError' || err.code === 'ABORT_ERR'));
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

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    signal: options.signal,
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
  return data;
}
