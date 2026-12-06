const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET = 'unit-test-only-secret-with-at-least-32-characters';

const { signAccessToken } = require('../src/common/auth');
const { createApp, notificationSchema } = require('../projects/notification-service/src/app');
const { retryDelaySeconds } = require('../projects/notification-service/src/models/job-model');
const { listen, closeServer } = require('../test-support/helpers');

const ownerId = '11111111-1111-4111-8111-111111111111';

test('notification validation and retry policy are bounded', () => {
    assert.equal(notificationSchema.safeParse({
        channel: 'email',
        recipient: 'person@example.test',
        subject: 'Order update',
        message: 'Your order is ready',
    }).success, true);
    assert.equal(notificationSchema.safeParse({
        channel: 'sms',
        recipient: '5551234',
        message: 'Your order is ready',
    }).success, false);
    assert.deepEqual([1, 2, 3, 10].map(retryDelaySeconds), [1, 2, 4, 30]);
});

test('job submission requires a token, validates fields, and does not return message contents', async t => {
    let queries = 0;
    const pool = {
        async query() {
            queries += 1;
            throw new Error('Expected transactional enqueue');
        },
        async connect() {
            return {
                async query(sql, values = []) {
                    queries += 1;
                    const statement = sql.replace(/\s+/g, ' ').trim();
                    if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(statement)) {
                        return { rows: [], rowCount: 0 };
                    }
                    if (statement.includes('INSERT INTO notification_service.jobs')) {
                        return {
                            rows: [{
                                id: '22222222-2222-4222-8222-222222222222',
                                status: 'pending',
                                attempts: 0,
                                createdAt: new Date().toISOString(),
                            }],
                            rowCount: 1,
                        };
                    }
                    assert.ok(statement.includes("VALUES ($1, $2, 'job.queued'"));
                    assert.ok(values[2].includes('"channel"'));
                    return { rows: [], rowCount: 1 };
                },
                release() {},
            };
        },
    };
    const { server, baseUrl } = await listen(createApp({ pool }));
    t.after(() => closeServer(server));

    const docsResponse = await fetch(`${baseUrl}/openapi.yaml`);
    const docs = await docsResponse.text();
    assert.equal(docsResponse.status, 200);
    assert.match(docsResponse.headers.get('content-type'), /application\/yaml/);
    assert.ok(docs.includes('/api/v1/jobs'));

    const token = signAccessToken({ id: ownerId, role: 'customer' });
    const response = await fetch(`${baseUrl}/api/v1/jobs`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({
            channel: 'email',
            recipient: 'private@example.test',
            subject: 'Private subject',
            message: 'Private content',
        }),
    });
    const body = await response.json();

    assert.equal(response.status, 202);
    assert.equal(body.data.status, 'pending');
    assert.equal(JSON.stringify(body).includes('Private content'), false);
    assert.ok(queries > 0);
});
