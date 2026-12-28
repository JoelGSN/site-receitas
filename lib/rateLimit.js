function getClientIp(req) {
  const xff = req && req.headers && req.headers['x-forwarded-for'];
  if (xff) {
    const first = String(xff).split(',')[0].trim();
    if (first) return first;
  }
  return (req && (req.ip || (req.socket && req.socket.remoteAddress))) || 'unknown';
}

function createRateLimiter({ limit = 10, windowMs = 5 * 60 * 1000 } = {}) {
  const hits = new Map();

  function check(ip) {
    const key = String(ip || 'unknown').trim() || 'unknown';
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || (now - entry.start) >= windowMs) {
      entry = { start: now, count: 0 };
    }
    entry.count += 1;
    hits.set(key, entry);

    if (hits.size > 5000) {
      for (const [k, v] of hits.entries()) {
        if ((now - v.start) >= windowMs) hits.delete(k);
      }
    }

    return {
      allowed: entry.count <= limit,
      retryAfterMs: Math.max(0, windowMs - (now - entry.start)),
    };
  }

  function middleware(errorMessage) {
    return (req, res, next) => {
      const rl = check(getClientIp(req));
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(Math.ceil(rl.retryAfterMs / 1000) || 1));
        return res.status(429).json({
          ok: false,
          error: errorMessage || 'Muitas tentativas em pouco tempo. Aguarde alguns minutos antes de tentar novamente.',
        });
      }
      return next();
    };
  }

  return { check, middleware };
}

module.exports = {
  getClientIp,
  createRateLimiter,
};
