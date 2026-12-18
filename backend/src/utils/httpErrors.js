/**
 * Log full error details server-side and return a generic 500 payload so
 * database/schema/stack details are never exposed to API clients.
 */
export function sendServerError(res, err, context = '') {
  console.error(`[API Error]${context ? ` ${context}:` : ''}`, err);
  return res.status(500).json({ success: false, error: 'Internal server error' });
}

/**
 * Handle an error that carries an intentional HTTP status (domain validation)
 * while still sanitizing unexpected internal errors.
 */
export function sendRouteError(res, err, context = '') {
  const status = err?.status || err?.statusCode;
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    return res.status(status).json({ success: false, error: err.message || 'Request failed' });
  }
  return sendServerError(res, err, context);
}
