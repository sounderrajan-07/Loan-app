import { getToken, getActiveManagedOrg, buildApiUrl } from '../api/client';

function getCustomerPortalToken() {
  try {
    const raw = localStorage.getItem('financepro_customer_session');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.token) return parsed.token;
    }
  } catch {
    // ignore parse error
  }
  return localStorage.getItem('fp_borrower_token') || null;
}

function resolveBestToken(explicitToken) {
  if (explicitToken) return explicitToken;
  return getToken() || getCustomerPortalToken() || null;
}

async function aiRequest(path, { method = 'GET', body = null, token = null, timeoutMs = 45000 } = {}) {
  const authToken = resolveBestToken(token);
  const managedOrg = getToken() ? getActiveManagedOrg() : null;
  const headers = {
    'Content-Type': 'application/json',
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    ...(managedOrg?.id ? { 'X-Organization-Id': String(managedOrg.id) } : {}),
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(buildApiUrl(`/ai${path}`), {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({
      ok: false,
      code: 'AI_TEMPORARILY_UNAVAILABLE',
      message: 'FinancePro AI is temporarily busy. All loan calculations, payments, and records continue working normally.',
    }));
    if (!res.ok) {
      const err = new Error(data?.message || data?.error || `AI request failed (${res.status})`);
      err.status = res.status;
      err.code = data?.code || 'AI_ERROR';
      err.payload = data;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export const aiApi = {
  chat: (payload, token) => aiRequest('/chat', { method: 'POST', body: payload, token }),
  emiAdvisor: (payload) => aiRequest('/emi-advisor', { method: 'POST', body: payload }),
  dailyBriefing: ({ lang = 'en', refresh = false } = {}) =>
    aiRequest(`/daily-briefing?lang=${encodeURIComponent(lang)}&refresh=${refresh ? 'true' : 'false'}`),
  reminderDraft: (payload) => aiRequest('/reminder-draft', { method: 'POST', body: payload }),
  nlSearch: (payload) => aiRequest('/nl-search', { method: 'POST', body: payload }),
  riskScore: (payload) => aiRequest('/risk-score', { method: 'POST', body: payload }),
  auditAnomalies: ({ days = 7, lang = 'en' } = {}) =>
    aiRequest(`/audit-anomalies?days=${encodeURIComponent(days)}&lang=${encodeURIComponent(lang)}`),
  voiceParse: (payload) => aiRequest('/voice-parse', { method: 'POST', body: payload }),
  ocrExtract: (payload) => aiRequest('/ocr-extract', { method: 'POST', body: payload, timeoutMs: 55000 }),
  routePlan: ({ lang = 'en' } = {}) => aiRequest(`/route-plan?lang=${encodeURIComponent(lang)}`),
  explainReceipt: (payload, token) => aiRequest('/explain-receipt', { method: 'POST', body: payload, token }),
  prepayCoach: (payload, token) => aiRequest('/prepay-coach', { method: 'POST', body: payload, token }),
  reportSummary: (payload) => aiRequest('/report-summary', { method: 'POST', body: payload }),
  supportTriage: (payload, token) => aiRequest('/support-triage', { method: 'POST', body: payload, token }),
};
