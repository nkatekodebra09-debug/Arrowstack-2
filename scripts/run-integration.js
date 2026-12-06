require('dotenv').config({ quiet: true });

const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const bcrypt = require('bcryptjs');
const pool = require('../src/config/db');
const { signAccessToken } = require('../src/common/auth');
const { createApp: createOrderApp } = require('../src/app');
const { createApp: createNotificationApp } = require('../projects/notification-service/src/app');
const { processNextJob } = require('../projects/notification-service/src/worker-core');
const { enqueueJob, claimNextJob } = require('../projects/notification-service/src/models/job-model');
const { createApp: createGatewayApp } = require('../projects/partner-gateway/src/app');
const { app: partnerSimulator } = require('../projects/partner-gateway/src/simulator');
const { listen, closeServer } = require('../test-support/helpers');

process.env.JWT_SECRET ||= randomBytes(48).toString('hex');
const suffix = randomUUID();
const password = randomBytes(24).toString('hex');
const email = `integration-${suffix}@example.test`;
const adminEmail = `integration-admin-${suffix}@example.test`;
const createdUserIds = [];
const createdProductIds = [];
const createdOrderIds = [];
const createdJobIds = [];

async function jsonRequest(baseUrl, path, { token, method = 'GET', body } = {}) {
    const headers = {};
    if (token) {
        headers.authorization = `Bearer ${token}`;
    }
    if (body !== undefined) {
        headers['content-type'] = 'application/json';
    }
    const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const payload = await response.json();
    return { response, payload };
}

async function cleanup() {
    if (createdJobIds.length) {
        await pool.query(
            'DELETE FROM notification_service.audit_events WHERE job_id = ANY($1::uuid[])',
            [createdJobIds],
        );
        await pool.query('DELETE FROM notification_service.jobs WHERE id = ANY($1::uuid[])', [createdJobIds]);
    }
    if (createdOrderIds.length) {
        await pool.query(
            `DELETE FROM secure_orders.audit_events
             WHERE entity_type = 'order' AND entity_id = ANY($1::uuid[])`,
            [createdOrderIds],
        );
        await pool.query('DELETE FROM secure_orders.orders WHERE id = ANY($1::uuid[])', [createdOrderIds]);
    }
    if (createdProductIds.length) {
        await pool.query(
            `DELETE FROM secure_orders.audit_events
             WHERE entity_type = 'product' AND entity_id = ANY($1::uuid[])`,
            [createdProductIds],
        );
        await pool.query('DELETE FROM secure_orders.products WHERE id = ANY($1::uuid[])', [createdProductIds]);
    }
    if (createdUserIds.length) {
        await pool.query(
            `DELETE FROM secure_orders.audit_events WHERE actor_user_id = ANY($1::uuid[])
             OR entity_id = ANY($1::uuid[])`,
            [createdUserIds],
        );
        await pool.query('DELETE FROM secure_orders.customers WHERE user_id = ANY($1::uuid[])', [createdUserIds]);
        await pool.query('DELETE FROM secure_orders.users WHERE id = ANY($1::uuid[])', [createdUserIds]);
    }
}

async function main() {
    const connectivity = await pool.query('SELECT current_database()');
    console.log(`Connected to PostgreSQL database ${connectivity.rows[0].current_database}.`);

    const adminHash = await bcrypt.hash(password, 4);
    const admin = await pool.query(
        `INSERT INTO secure_orders.users (email, password_hash, role)
         VALUES ($1, $2, 'admin') RETURNING id`,
        [adminEmail, adminHash],
    );
    createdUserIds.push(admin.rows[0].id);

    const orderService = await listen(createOrderApp({ pool }));
    let notificationService;
    let mockService;
    let gatewayService;

    try {
        const registration = await jsonRequest(orderService.baseUrl, '/api/v1/auth/register', {
            method: 'POST',
            body: { email, password, name: 'Integration Customer' },
        });
        assert.equal(registration.response.status, 201);
        const customer = registration.payload.data.user;
        const customerToken = registration.payload.data.accessToken;
        createdUserIds.push(customer.id);
        const secondRegistration = await jsonRequest(orderService.baseUrl, '/api/v1/auth/register', {
            method: 'POST',
            body: {
                email: `integration-other-${suffix}@example.test`,
                password,
                name: 'Second Integration Customer',
            },
        });
        assert.equal(secondRegistration.response.status, 201);
        createdUserIds.push(secondRegistration.payload.data.user.id);
        const secondCustomerToken = secondRegistration.payload.data.accessToken;
        const adminToken = signAccessToken({ id: admin.rows[0].id, role: 'admin' });

        const product = await jsonRequest(orderService.baseUrl, '/api/v1/products', {
            method: 'POST',
            token: adminToken,
            body: { sku: `IT-${suffix}`, name: 'Integration item', price: 4.25, stockQuantity: 3 },
        });
        assert.equal(product.response.status, 201);
        const productId = product.payload.data.id;
        createdProductIds.push(productId);
        const duplicateSku = await jsonRequest(orderService.baseUrl, '/api/v1/products', {
            method: 'POST',
            token: adminToken,
            body: { sku: `IT-${suffix}`, name: 'Duplicate item', price: 4.25, stockQuantity: 1 },
        });
        assert.equal(duplicateSku.response.status, 409);
        const forbiddenProduct = await jsonRequest(orderService.baseUrl, '/api/v1/products', {
            method: 'POST',
            token: customerToken,
            body: { sku: `DENIED-${suffix}`, name: 'Denied item', price: 1, stockQuantity: 1 },
        });
        assert.equal(forbiddenProduct.response.status, 403);
        const increase = await jsonRequest(orderService.baseUrl, `/api/v1/products/${productId}/inventory`, {
            method: 'PATCH',
            token: adminToken,
            body: { delta: 1 },
        });
        assert.equal(increase.response.status, 200);
        const impossibleAdjustment = await jsonRequest(
            orderService.baseUrl,
            `/api/v1/products/${productId}/inventory`,
            { method: 'PATCH', token: adminToken, body: { delta: -10 } },
        );
        assert.equal(impossibleAdjustment.response.status, 409);
        await jsonRequest(orderService.baseUrl, `/api/v1/products/${productId}/inventory`, {
            method: 'PATCH',
            token: adminToken,
            body: { delta: -1 },
        });

        const order = await jsonRequest(orderService.baseUrl, '/api/v1/orders', {
            method: 'POST',
            token: customerToken,
            body: { items: [{ productId, quantity: 2 }] },
        });
        assert.equal(order.response.status, 201);
        assert.equal(order.payload.data.totalAmount, 8.5);
        createdOrderIds.push(order.payload.data.id);

        const insufficient = await jsonRequest(orderService.baseUrl, '/api/v1/orders', {
            method: 'POST',
            token: customerToken,
            body: { items: [{ productId, quantity: 2 }] },
        });
        assert.equal(insufficient.response.status, 409);

        const cancelled = await jsonRequest(
            orderService.baseUrl,
            `/api/v1/orders/${order.payload.data.id}/cancel`,
            { method: 'POST', token: customerToken },
        );
        assert.equal(cancelled.response.status, 200);
        const stock = await pool.query(
            'SELECT stock_quantity FROM secure_orders.products WHERE id = $1',
            [productId],
        );
        assert.equal(stock.rows[0].stock_quantity, 3);

        const concurrentOrders = await Promise.all([
            jsonRequest(orderService.baseUrl, '/api/v1/orders', {
                method: 'POST',
                token: customerToken,
                body: { items: [{ productId, quantity: 2 }] },
            }),
            jsonRequest(orderService.baseUrl, '/api/v1/orders', {
                method: 'POST',
                token: customerToken,
                body: { items: [{ productId, quantity: 2 }] },
            }),
        ]);
        assert.deepEqual(
            concurrentOrders.map(result => result.response.status).sort(),
            [201, 409],
        );
        const winningOrder = concurrentOrders.find(result => result.response.status === 201);
        createdOrderIds.push(winningOrder.payload.data.id);
        const restoreStock = await jsonRequest(
            orderService.baseUrl,
            `/api/v1/orders/${winningOrder.payload.data.id}/cancel`,
            { method: 'POST', token: customerToken },
        );
        assert.equal(restoreStock.response.status, 200);
        const restoredStock = await pool.query(
            'SELECT stock_quantity FROM secure_orders.products WHERE id = $1',
            [productId],
        );
        assert.equal(restoredStock.rows[0].stock_quantity, 3);
        console.log('Project 1: registration, authorization, order transaction, stock guard, and cancellation passed.');

        notificationService = await listen(createNotificationApp({ pool }));
        const submitted = await jsonRequest(notificationService.baseUrl, '/api/v1/jobs', {
            method: 'POST',
            token: customerToken,
            body: {
                channel: 'email',
                recipient: 'integration@example.test',
                subject: 'Integration test',
                message: 'Simulated message body',
            },
        });
        assert.equal(submitted.response.status, 202);
        const completedJobId = submitted.payload.data.id;
        createdJobIds.push(completedJobId);
        await pool.query(
            `UPDATE notification_service.jobs SET created_at = '1900-01-01' WHERE id = $1`,
            [completedJobId],
        );
        await processNextJob(pool, async () => {}, 30);
        const completed = await jsonRequest(
            notificationService.baseUrl,
            `/api/v1/jobs/${completedJobId}`,
            { token: customerToken },
        );
        assert.equal(completed.payload.data.status, 'completed');
        assert.equal(completed.payload.data.attempts, 1);
        const otherOwner = await jsonRequest(
            notificationService.baseUrl,
            `/api/v1/jobs/${completedJobId}`,
            { token: secondCustomerToken },
        );
        assert.equal(otherOwner.response.status, 404);
        const customerMetrics = await jsonRequest(notificationService.baseUrl, '/api/v1/metrics', {
            token: customerToken,
        });
        assert.equal(customerMetrics.response.status, 403);

        const failing = await enqueueJob(pool, customer.id, {
            channel: 'email',
            recipient: 'integration@example.test',
            subject: 'Retry test',
            message: 'Simulated failure',
        });
        createdJobIds.push(failing.id);
        await pool.query(
            `UPDATE notification_service.jobs SET created_at = '1900-01-01' WHERE id = $1`,
            [failing.id],
        );
        for (let attempt = 0; attempt < 3; attempt += 1) {
            await pool.query(
                `UPDATE notification_service.jobs SET next_attempt_at = NOW() WHERE id = $1`,
                [failing.id],
            );
            await processNextJob(pool, async () => {
                const error = new Error('simulated provider failure');
                error.code = 'SIMULATED_FAILURE';
                throw error;
            }, 30);
        }
        const exhausted = await pool.query(
            'SELECT status, attempts FROM notification_service.jobs WHERE id = $1',
            [failing.id],
        );
        assert.equal(exhausted.rows[0].status, 'failed');
        assert.equal(exhausted.rows[0].attempts, 3);

        const abandoned = await enqueueJob(pool, customer.id, {
            channel: 'email',
            recipient: 'integration@example.test',
            message: 'Worker recovery test',
        });
        createdJobIds.push(abandoned.id);
        await pool.query(
            `UPDATE notification_service.jobs SET created_at = '1900-01-01' WHERE id = $1`,
            [abandoned.id],
        );
        const firstClaim = await claimNextJob(pool, 30);
        assert.equal(firstClaim.id, abandoned.id);
        await pool.query(
            `UPDATE notification_service.jobs SET locked_at = NOW() - INTERVAL '1 minute' WHERE id = $1`,
            [abandoned.id],
        );
        await processNextJob(pool, async () => {}, 30);
        const recovered = await pool.query(
            'SELECT status, attempts FROM notification_service.jobs WHERE id = $1',
            [abandoned.id],
        );
        assert.equal(recovered.rows[0].status, 'completed');
        assert.equal(recovered.rows[0].attempts, 2);
        console.log('Project 2: enqueue, worker completion, retries, terminal failure, and stale-lease recovery passed.');

        mockService = await listen(partnerSimulator);
        process.env.PARTNER_ALPHA_URL = `${mockService.baseUrl}/alpha`;
        process.env.PARTNER_BETA_URL = `${mockService.baseUrl}/beta`;
        process.env.PARTNER_TIMEOUT_MS = '100';
        process.env.GATEWAY_RATE_LIMIT_MAX = '100';
        gatewayService = await listen(createGatewayApp());

        const missingToken = await jsonRequest(
            gatewayService.baseUrl,
            '/api/v1/partners/alpha/items/demo-1',
        );
        assert.equal(missingToken.response.status, 401);
        const alpha = await jsonRequest(
            gatewayService.baseUrl,
            '/api/v1/partners/alpha/items/demo-1',
            { token: customerToken },
        );
        assert.equal(alpha.response.status, 200);
        assert.equal(alpha.payload.data.name, 'Alpha item demo-1');
        const beta = await jsonRequest(
            gatewayService.baseUrl,
            '/api/v1/partners/beta/items/demo-1',
            { token: customerToken },
        );
        assert.equal(beta.response.status, 200);
        assert.equal(beta.payload.data.source, 'beta');
        const adminCache = await jsonRequest(gatewayService.baseUrl, '/api/v1/admin/cache', {
            token: adminToken,
        });
        assert.equal(adminCache.response.status, 200);
        const unknownItem = await jsonRequest(
            gatewayService.baseUrl,
            '/api/v1/partners/alpha/items/not-real',
            { token: customerToken },
        );
        assert.equal(unknownItem.response.status, 404);
        const openapi = await fetch(`${gatewayService.baseUrl}/openapi.yaml`);
        assert.equal(openapi.status, 200);
        const cached = await jsonRequest(
            gatewayService.baseUrl,
            '/api/v1/partners/alpha/items/demo-1',
            { token: customerToken },
        );
        assert.equal(cached.payload.meta.cached, true);
        const unavailable = await jsonRequest(
            gatewayService.baseUrl,
            '/api/v1/partners/alpha/items/unavailable',
            { token: customerToken },
        );
        assert.equal(unavailable.response.status, 502);
        const timeout = await jsonRequest(
            gatewayService.baseUrl,
            '/api/v1/partners/alpha/items/timeout',
            { token: customerToken },
        );
        assert.equal(timeout.response.status, 504);
        console.log('Project 3: both partner formats, caching, unavailable handling, timeout handling, and auth passed.');

        console.log('All PostgreSQL-backed checks passed.');
    } finally {
        if (gatewayService) {
            await closeServer(gatewayService.server);
        }
        if (mockService) {
            await closeServer(mockService.server);
        }
        if (notificationService) {
            await closeServer(notificationService.server);
        }
        await closeServer(orderService.server);
        await cleanup();
    }
}

main()
    .catch(error => {
        console.error('Integration checks failed:', error.message);
        process.exitCode = 1;
    })
    .finally(() => pool.end());
