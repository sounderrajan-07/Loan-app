export const CORS_ALLOWED_METHODS = ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'];
export const CORS_ALLOWED_HEADERS = [
  'Content-Type',
  'Authorization',
  'Idempotency-Key',
  'X-Organization-Id',
];

const ORIGIN_RE = /^(?:https?:\/\/[^/\s]+|tauri:\/\/localhost)$/i;
const PRODUCTION_VERCEL_ORIGIN = 'https://loan-app-lime-tau.vercel.app';
const VERCEL_PREVIEW_ORIGIN_RE = /^https:\/\/loan-app(?:-[a-z0-9-]+)?\.vercel\.app$/i;
const LOCAL_DEV_ORIGINS = new Set([
  'http://localhost:5173',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
]);

function normalizeOrigin(origin) {
  return String(origin || '').trim().replace(/\/+$/, '');
}

/**
 * Build the approved-origin list from explicit environment configuration.
 * Wildcards are always rejected. Development localhost origins are only
 * added when NODE_ENV is not 'production'.
 */
export function buildAllowedOrigins(env = process.env) {
  const raw = [env.CORS_ORIGINS, env.FRONTEND_URL].filter(Boolean).join(',');
  const origins = new Set(
    raw
      .split(',')
      .map(normalizeOrigin)
      .filter(Boolean)
  );
  const isProduction = env.NODE_ENV === 'production';
  if (!isProduction) {
    origins.add('http://localhost:5173');
    origins.add('http://127.0.0.1:5173');
    origins.add('http://localhost:4173');
  }
  return Array.from(origins).filter((o) => o !== '*' && ORIGIN_RE.test(o));
}

export function isAllowedOrigin(origin, allowedOrigins = new Set()) {
  if (!origin) return true;
  const normalized = normalizeOrigin(origin);
  if (!normalized || normalized === '*' || !ORIGIN_RE.test(normalized)) return false;
  if (allowedOrigins.has(normalized)) return true;
  if (normalized === PRODUCTION_VERCEL_ORIGIN) return true;
  if (VERCEL_PREVIEW_ORIGIN_RE.test(normalized)) return true;
  if (LOCAL_DEV_ORIGINS.has(normalized)) return true;
  return false;
}

export function buildCorsOptions(env = process.env) {
  const allowedOrigins = new Set(buildAllowedOrigins(env));
  const credentials = env.CORS_CREDENTIALS !== 'false';
  const isOriginAllowed = (origin) => isAllowedOrigin(origin, allowedOrigins);
  return {
    allowedOrigins,
    isOriginAllowed,
    options: {
      origin(origin, callback) {
        return callback(null, isOriginAllowed(origin));
      },
      methods: CORS_ALLOWED_METHODS,
      allowedHeaders: CORS_ALLOWED_HEADERS,
      credentials,
      optionsSuccessStatus: 204,
      maxAge: 600,
    },
  };
}
