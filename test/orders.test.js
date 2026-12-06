const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET = 'unit-test-only-secret-with-at-least-32-characters';

const { signAccessToken } = require('../src/common/auth');
const { createApp } = require('../src/app');
const { listen, closeServer } = require('../test-support/helpers');

const customerId = '11111111-1111-4111-8111-111111111111';
const customerProfileId = '22222222-2222-4222-8222-222222222222';
const productId = '33333333-3333-4333-8333-333333333333';
const orderId = '44444444-4444-4444-8444-444444444444';

function orderPool({ stock = 4, failAudit = false } = {}) {
    const calls = [];
    const pool = {
        async query() {
            throw new Error('Unexpected non-transactional query');
        },
        async connect() {
            return {
                async query(sql, values = []) {
                    const statement = sql.replace(/\s+/g, ' ').trim();
                    calls.push({ statement, values });
                    if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(statement)) {
                        return { rows: [], rowCount: 0 };
                    }
                    if (statement.includes('FROM secure_orders.customers WHERE user_id')) {
                        return { rows: [{ id: customerProfileId }], rowCount: 1 };
                    }
                    if (statement.includes('FROM secure_orders.products WHERE id = $1 FOR UPDATE')) {
                        return {
                            rows: [{
                                id: productId,
                                sku: 'TEST-SKU',
                                name: 'Test product',
                                price: '9.99',
                                stock_quantity: stock,
                            }],
                            rowCount: 1,
                        };
                    }
                    if (statement.includes('INSERT INTO secure_orders.orders')) {
                        return {
                            rows: [{
                                id: orderId,
                                status: 'placed',
                                totalAmount: Number(values[1]),
                                createdAt: new Date().toISOString(),
                            }],
                            rowCount: 1,
                        };
                    }
                    if (statement.includes('INSERT INTO secure_orders.order_items')) {
                        return {
                            rows: [{ productId, quantity: values[2], unitPrice: Number(values[3]) }],
                            rowCount: 1,
                        };
                    }
                    if (statement.includes('INSERT INTO secure_orders.audit_events') && failAudit) {
                        throw new Error('simulated audit database failure');
                    }
                    return { rows: [], rowCount: 1 };
                },
                release() {},
            };
        },
    };
    return { pool, calls };
}

test('order API requires authentication and validates order input', async t => {
    const { pool, calls } = orderPool();
    const { server, baseUrl } = await listen(createApp({ pool }));
    t.after(() => closeServer(server));

    const unauthenticated = await fetch(`${baseUrl}/api/v1/orders`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ items: [] }),
    });
    assert.equal(unauthenticated.status, 401);
    assert.equal((await unauthenticated.json()).error.code, 'UNAUTHENTICATED');

    const malformed = await fetch(`${baseUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"email":',
    });
    assert.equal(malformed.status, 400);
    assert.equal((await malformed.json()).error.code, 'INVALID_JSON');

    const token = signAccessToken({ id: customerId, role: 'customer' });
    const invalid = await fetch(`${baseUrl}/api/v1/orders`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ items: [] }),
    });
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).error.code, 'VALIDATION_ERROR');
    assert.equal(calls.length, 0);
});

test('order creation commits a price snapshot and all related writes', async t => {
    const { pool, calls } = orderPool();
    const { server, baseUrl } = await listen(createApp({ pool }));
    t.after(() => closeServer(server));
    const token = signAccessToken({ id: customerId, role: 'customer' });

    const response = await fetch(`${baseUrl}/api/v1/orders`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ items: [{ productId, quantity: 2 }] }),
    });
    const body = await response.json();

    assert.equal(response.status, 201);
    assert.equal(body.data.totalAmount, 19.98);
    assert.equal(body.data.items[0].unitPrice, 9.99);
    assert.ok(calls.some(call => call.statement === 'COMMIT'));
    assert.ok(calls.some(call => call.statement.includes('UPDATE secure_orders.products SET stock_quantity')));
});

test('a database failure after order writes rolls the transaction back', async t => {
    const { pool, calls } = orderPool({ failAudit: true });
    const { server, baseUrl } = await listen(createApp({ pool }));
    t.after(() => closeServer(server));
    const token = signAccessToken({ id: customerId, role: 'customer' });

    const response = await fetch(`${baseUrl}/api/v1/orders`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ items: [{ productId, quantity: 1 }] }),
    });

    assert.equal(response.status, 500);
    assert.ok(calls.some(call => call.statement.includes('INSERT INTO secure_orders.orders')));
    assert.ok(calls.some(call => call.statement === 'ROLLBACK'));
    assert.ok(!calls.some(call => call.statement === 'COMMIT'));
});
