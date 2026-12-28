/**
 * Environment-aware API base URL resolver for Web, Capacitor Android, and Tauri Desktop.
 *
 * - Web (Vite dev proxy & Vercel same-origin): leave `VITE_API_BASE_URL` unset -> `/api`.
 * - Native (Capacitor APK / Tauri Desktop): set `VITE_API_BASE_URL` at build time
 *   (e.g. `https://your-backend.vercel.app` or `https://your-backend.vercel.app/api`).
 *   Trailing slashes are trimmed and `/api` is appended automatically if omitted.
 */
function normalizeApiBase(raw) {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '/api';
  if (trimmed === '/api' || trimmed.endsWith('/api')) return trimmed;
  return `${trimmed}/api`;
}

export function resolveApiBaseUrl(rawEnv = import.meta.env?.VITE_API_BASE_URL) {
  return normalizeApiBase(rawEnv);
}

export const API_BASE_URL = resolveApiBaseUrl();

export function buildApiUrl(path = '') {
  const normalizedPath = String(path || '').startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalizedPath}`;
}
