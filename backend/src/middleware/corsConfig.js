export const CORS_ALLOWED_METHODS = ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'];
export const CORS_ALLOWED_HEADERS = [
  'Content-Type',
  'Authorization',
  'Idempotency-Key',
  'X-Organization-Id',
];

const ORIGIN_RE = /^(?:https?:\/\/[^/\s]+|tauri:\/\/localhost)$/i;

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
      .map((s) => s.trim())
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

export function buildCorsOptions(env = process.env) {
  const allowedOrigins = new Set(buildAllowedOrigins(env));
  const credentials = env.CORS_CREDENTIALS !== 'false';
  return {
    allowedOrigins,
    options: {
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        return callback(null, allowedOrigins.has(origin));
      },
      methods: CORS_ALLOWED_METHODS,
      allowedHeaders: CORS_ALLOWED_HEADERS,
      credentials,
      optionsSuccessStatus: 204,
      maxAge: 600,
    },
  };
}
