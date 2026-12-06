const { AppError } = require('../../../../src/common/errors');

function createRateLimiter({ windowMs, maxRequests }) {
    const clients = new Map();

    return {
        consume(key, now = Date.now()) {
            let entry = clients.get(key);
            if (!entry || entry.resetAt <= now) {
                entry = { count: 0, resetAt: now + windowMs };
                clients.set(key, entry);
            }
            entry.count += 1;

            if (clients.size > 10000) {
                for (const [clientKey, client] of clients) {
                    if (client.resetAt <= now) {
                        clients.delete(clientKey);
                    }
                }
            }

            return {
                allowed: entry.count <= maxRequests,
                retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
            };
        },
    };
}

function rateLimit(limiter) {
    return (req, res, next) => {
        const limit = limiter.consume(`${req.auth.userId}:${req.ip}`);
        if (!limit.allowed) {
            res.set('Retry-After', String(limit.retryAfterSeconds));
            return next(new AppError(429, 'RATE_LIMITED', 'Too many requests; try again later'));
        }
        return next();
    };
}

module.exports = { createRateLimiter, rateLimit };
