const { log } = require('../../../src/common/logger');
const { claimNextJob, completeJob, failJob } = require('./models/job-model');

async function processNextJob(pool, sendNotification, leaseSeconds) {
    const job = await claimNextJob(pool, leaseSeconds);
    if (!job) {
        return false;
    }

    try {
        await sendNotification({
            id: job.id,
            channel: job.channel,
            recipient: job.recipient,
            ...job.payload,
        });
        await completeJob(pool, job);
        log('info', 'notification.job_completed', { jobId: job.id, attempts: job.attempts });
    } catch (error) {
        const errorCode = /^[A-Z0-9_]{1,64}$/.test(error.code || '')
            ? error.code
            : 'DELIVERY_FAILED';
        const result = await failJob(pool, job, errorCode);
        log('error', result.status === 'failed' ? 'notification.job_failed' : 'notification.retry_scheduled', {
            jobId: job.id,
            attempts: job.attempts,
            status: result.status,
            errorCode,
        });
    }
    return true;
}

module.exports = { processNextJob };
