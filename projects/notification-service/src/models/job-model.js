const { inTransaction } = require('../../../../src/common/database');

const MAX_ATTEMPTS = 3;

function retryDelaySeconds(attempts) {
    return Math.min(2 ** Math.max(0, attempts - 1), 30);
}

async function enqueueJob(pool, ownerUserId, notification) {
    return inTransaction(pool, async client => {
        const inserted = await client.query(
            `INSERT INTO notification_service.jobs (owner_user_id, channel, recipient, payload, max_attempts)
             VALUES ($1, $2, $3, $4::jsonb, $5)
             RETURNING id, status, attempts, created_at AS "createdAt"`,
            [
                ownerUserId,
                notification.channel,
                notification.recipient,
                JSON.stringify({ subject: notification.subject || null, message: notification.message }),
                MAX_ATTEMPTS,
            ],
        );
        const job = inserted.rows[0];
        await client.query(
            `INSERT INTO notification_service.audit_events (actor_user_id, job_id, event_type, metadata)
             VALUES ($1, $2, 'job.queued', $3::jsonb)`,
            [ownerUserId, job.id, JSON.stringify({ channel: notification.channel })],
        );
        return job;
    });
}

async function claimNextJob(pool, leaseSeconds) {
    return inTransaction(pool, async client => {
        const expired = await client.query(
            `UPDATE notification_service.jobs
             SET status = 'failed', locked_at = NULL, last_error_code = 'WORKER_LEASE_EXPIRED', updated_at = NOW()
             WHERE status = 'processing'
               AND locked_at < NOW() - make_interval(secs => $1)
               AND attempts >= max_attempts
             RETURNING id, owner_user_id`,
            [leaseSeconds],
        );
        for (const job of expired.rows) {
            await client.query(
                `INSERT INTO notification_service.audit_events (actor_user_id, job_id, event_type, metadata)
                 VALUES ($1, $2, 'job.failed', '{"reason":"worker_lease_expired"}'::jsonb)`,
                [job.owner_user_id, job.id],
            );
        }

        const result = await client.query(
            `WITH candidate AS (
                SELECT id
                FROM notification_service.jobs
                WHERE (status = 'pending' AND next_attempt_at <= NOW())
                   OR (status = 'processing'
                       AND locked_at < NOW() - make_interval(secs => $1)
                       AND attempts < max_attempts)
                ORDER BY next_attempt_at, created_at
                FOR UPDATE SKIP LOCKED
                LIMIT 1
             )
             UPDATE notification_service.jobs AS job
             SET status = 'processing', attempts = job.attempts + 1,
                 locked_at = NOW(), updated_at = NOW()
             FROM candidate
             WHERE job.id = candidate.id
             RETURNING job.id, job.owner_user_id AS "ownerUserId", job.channel,
                       job.recipient, job.payload, job.attempts, job.max_attempts AS "maxAttempts"`,
            [leaseSeconds],
        );
        const job = result.rows[0];
        if (job) {
            await client.query(
                `INSERT INTO notification_service.audit_events (actor_user_id, job_id, event_type, metadata)
                 VALUES ($1, $2, 'job.processing', $3::jsonb)`,
                [job.ownerUserId, job.id, JSON.stringify({ attempt: job.attempts })],
            );
        }
        return job || null;
    });
}

async function completeJob(pool, job) {
    return inTransaction(pool, async client => {
        const result = await client.query(
            `UPDATE notification_service.jobs
             SET status = 'completed', locked_at = NULL, updated_at = NOW()
             WHERE id = $1 AND status = 'processing'
             RETURNING id, status, attempts`,
            [job.id],
        );
        if (!result.rowCount) {
            throw new Error('Claimed job is no longer processing');
        }
        await client.query(
            `INSERT INTO notification_service.audit_events (actor_user_id, job_id, event_type, metadata)
             VALUES ($1, $2, 'job.completed', $3::jsonb)`,
            [job.ownerUserId, job.id, JSON.stringify({ attempts: job.attempts })],
        );
        return result.rows[0];
    });
}

async function failJob(pool, job, errorCode) {
    return inTransaction(pool, async client => {
        const status = job.attempts >= job.maxAttempts ? 'failed' : 'pending';
        const delaySeconds = status === 'pending' ? retryDelaySeconds(job.attempts) : 0;
        const result = await client.query(
            `UPDATE notification_service.jobs
             SET status = $2, locked_at = NULL, last_error_code = $3,
                 next_attempt_at = CASE WHEN $2 = 'pending'
                     THEN NOW() + ($4::integer * INTERVAL '1 second')
                     ELSE next_attempt_at END,
                 updated_at = NOW()
             WHERE id = $1 AND status = 'processing'
             RETURNING id, status, attempts`,
            [job.id, status, errorCode, delaySeconds],
        );
        if (!result.rowCount) {
            throw new Error('Claimed job is no longer processing');
        }
        await client.query(
            `INSERT INTO notification_service.audit_events (actor_user_id, job_id, event_type, metadata)
             VALUES ($1, $2, $3, $4::jsonb)`,
            [
                job.ownerUserId,
                job.id,
                status === 'failed' ? 'job.failed' : 'job.retry_scheduled',
                JSON.stringify({ attempts: job.attempts, errorCode, retryDelaySeconds: delaySeconds }),
            ],
        );
        return result.rows[0];
    });
}

async function listJobs(pool, { isAdmin, ownerId, limit, offset }) {
    const result = await pool.query(
        `SELECT id, status, channel, attempts, max_attempts AS "maxAttempts",
                created_at AS "createdAt", updated_at AS "updatedAt"
         FROM notification_service.jobs
         WHERE ($1::boolean OR owner_user_id = $2)
         ORDER BY created_at DESC LIMIT $3 OFFSET $4`,
        [isAdmin, ownerId, limit, offset],
    );
    return result.rows;
}

async function findJob(pool, { id, isAdmin, ownerId }) {
    const result = await pool.query(
        `SELECT id, status, channel, attempts, max_attempts AS "maxAttempts",
                last_error_code AS "lastErrorCode", created_at AS "createdAt",
                updated_at AS "updatedAt"
         FROM notification_service.jobs
         WHERE id = $1 AND ($2::boolean OR owner_user_id = $3)`,
        [id, isAdmin, ownerId],
    );
    return result.rows[0] || null;
}

async function getMetrics(pool) {
    const counts = await pool.query(
        `SELECT status, COUNT(*)::integer AS count
         FROM notification_service.jobs GROUP BY status`,
    );
    const recent = await pool.query(
        `SELECT COUNT(*)::integer AS "completedLastHour"
         FROM notification_service.jobs
         WHERE status = 'completed' AND updated_at >= NOW() - INTERVAL '1 hour'`,
    );
    return {
        counts: Object.fromEntries(counts.rows.map(row => [row.status, row.count])),
        completedLastHour: recent.rows[0].completedLastHour,
    };
}

module.exports = {
    MAX_ATTEMPTS,
    retryDelaySeconds,
    enqueueJob,
    claimNextJob,
    completeJob,
    failJob,
    listJobs,
    findJob,
    getMetrics,
};
