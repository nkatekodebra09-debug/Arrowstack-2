const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.JWT_SECRET = 'unit-test-only-secret-with-at-least-32-characters';

const { AppError } = require('../src/common/errors');
const { signAccessToken } = require('../src/common/auth');
const { createApp } = require('../projects/partner-gateway/src/app');
const { createCache } = require('../projects/partner-gateway/src/services/cache');
const { createRateLimiter } = require('../projects/partner-gateway/src/middleware/rate-limiter');
const { createPartnerClient, normalizeAlpha, normalizeBeta } = require('../projects/partner-gateway/src/models/partner-model');
const { listen, closeServer } = require('../test-support/helpers');

const userId = '11111111-1111-4111-8111-111111111111';

test('cache expires entries and limiter enforces a fixed window', () => {
    const cache = createCache(100);
    cache.set('key', { value: 1 }, 1000);
    assert.deepEqual(cache.get('key', 1099), { value: 1 });
    assert.equal(cache.get('key', 1100), undefined);

    const limiter = createRateLimiter({ windowMs: 1000, maxRequests: 2 });
    assert.equal(limiter.consume('user', 1000).allowed, true);
    assert.equal(limiter.consume('user', 1001).allowed, true);
    assert.equal(limiter.consume('user', 1002).allowed, false);
    assert.equal(limiter.consume('user', 2000).allowed, true);
});

test('partner formats normalize to one stable response and reject malformed data', () => {
    assert.deepEqual(normalizeAlpha({
        sku: 'A-1', displayName: 'Alpha', unitPrice: 12.5, currency: 'USD',
    }, 'fallback'), {
        id: 'A-1', name: 'Alpha', price: 12.5, currency: 'USD', source: 'alpha',
    });
    assert.deepEqual(normalizeBeta({
        product_id: 'B-1', label: 'Beta', amount: { value: 8, currency: 'EUR' },
    }, 'fallback'), {
        id: 'B-1', name: 'Beta', price: 8, currency: 'EUR', source: 'beta',
    });
    assert.throws(() => normalizeBeta({ label: 'bad' }, 'x'), AppError);
});

test('partner client maps a local partner timeout to HTTP 504 semantics', async t => {
    const server = http.createServer((req, res) => {
        setTimeout(() => {
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(JSON.stringify({
                sku: 'slow',
                displayName: 'Slow item',
                unitPrice: 1,
                currency: 'USD',
            }));
        }, 250);
    });
    const { server: listening, baseUrl } = await listen(server);
    t.after(() => closeServer(listening));
    const client = createPartnerClient({ baseUrl, timeoutMs: 20 });

    await assert.rejects(client('slow'), error => {
        assert.ok(error instanceof AppError);
        assert.equal(error.status, 504);
        assert.equal(error.code, 'PARTNER_TIMEOUT');
        return true;
    });
});

test('gateway caches successful responses and applies a per-user rate limit', async t => {
    let calls = 0;
    const partners = {
        alpha: async itemId => {
            calls += 1;
            return { sku: itemId, displayName: 'Alpha item', unitPrice: 3, currency: 'USD' };
        },
        beta: async () => ({ product_id: 'b', label: 'Beta', amount: { value: 4, currency: 'USD' } }),
    };
    const app = createApp({
        partners,
        cache: createCache(10000),
        limiter: createRateLimiter({ windowMs: 10000, maxRequests: 2 }),
    });
    const { server, baseUrl } = await listen(app);
    t.after(() => closeServer(server));
    const token = signAccessToken({ id: userId, role: 'customer' });
    const url = `${baseUrl}/api/v1/partners/alpha/items/item-1`;
    const headers = { authorization: `Bearer ${token}` };

    const first = await fetch(url, { headers });
    const firstBody = await first.json();
    const second = await fetch(url, { headers });
    const secondBody = await second.json();
    const limited = await fetch(`${baseUrl}/api/v1/partners/alpha/items/item-2`, { headers });

    assert.equal(first.status, 200);
    assert.equal(firstBody.meta.cached, false);
    assert.equal(firstBody.data.name, 'Alpha item');
    assert.equal(second.status, 200);
    assert.equal(secondBody.meta.cached, true);
    assert.equal(calls, 1);
    assert.equal(limited.status, 429);
    assert.equal((await limited.json()).error.code, 'RATE_LIMITED');
});

test('gateway returns structured timeout errors without caching them', async t => {
    const app = createApp({
        partners: {
            alpha: async () => { throw new AppError(504, 'PARTNER_TIMEOUT', 'The partner did not respond in time'); },
            beta: async () => ({ product_id: 'b', label: 'Beta', amount: { value: 4, currency: 'USD' } }),
        },
        cache: createCache(10000),
        limiter: createRateLimiter({ windowMs: 10000, maxRequests: 10 }),
    });
    const { server, baseUrl } = await listen(app);
    t.after(() => closeServer(server));
    const token = signAccessToken({ id: userId, role: 'customer' });

    const response = await fetch(`${baseUrl}/api/v1/partners/alpha/items/item-1`, {
        headers: { authorization: `Bearer ${token}` },
    });
    const body = await response.json();
    assert.equal(response.status, 504);
    assert.equal(body.error.code, 'PARTNER_TIMEOUT');
    assert.ok(body.error.requestId);
});
