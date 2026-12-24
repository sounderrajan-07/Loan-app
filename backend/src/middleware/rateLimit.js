/**
 * Minimal in-memory sliding-window rate limiter factory.
 * Keyed by `${req.ip}:${req.path}` (or normalized route path).
 */
export function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 20 } = {}) {
  const hits = new Map();

  const cleanupIntervalMs = Math.max(windowMs, 60 * 1000);
  const timer = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, timestamps] of hits.entries()) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) {
        hits.delete(key);
      } else {
        hits.set(key, fresh);
      }
    }
  }, cleanupIntervalMs);
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  return function rateLimiter(req, res, next) {
    const now = Date.now();
    const cutoff = now - windowMs;
    const key = `${req.ip || 'unknown'}:${req.baseUrl || ''}${req.path || ''}`;
    const existing = hits.get(key) || [];
    const recent = existing.filter((t) => t > cutoff);

    if (recent.length >= max) {
      hits.set(key, recent);
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }

    recent.push(now);
    hits.set(key, recent);
    return next();
  };
}
