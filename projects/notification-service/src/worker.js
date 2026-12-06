require('dotenv').config();

const pool = require('../../../src/config/db');
const { log } = require('../../../src/common/logger');
const { processNextJob } = require('./worker-core');

const pollMs = Math.max(100, Number(process.env.NOTIFICATION_WORKER_POLL_MS || 1000));
const leaseSeconds = Math.max(5, Number(process.env.NOTIFICATION_WORKER_LEASE_SECONDS || 30));

async function simulatedDelivery(notification) {
    log('info', 'notification.simulated_delivery', {
        jobId: notification.id,
        channel: notification.channel,
    });
}

async function runWorker() {
    let stopping = false;
    const stop = signal => {
        log('info', 'notification.worker_stopping', { signal });
        stopping = true;
    };
    process.once('SIGINT', () => stop('SIGINT'));
    process.once('SIGTERM', () => stop('SIGTERM'));

    while (!stopping) {
        try {
            const processed = await processNextJob(pool, simulatedDelivery, leaseSeconds);
            if (!processed && !stopping) {
                await new Promise(resolve => setTimeout(resolve, pollMs));
            }
        } catch (error) {
            log('error', 'notification.worker_error', { code: error.code || 'WORKER_ERROR' });
            await new Promise(resolve => setTimeout(resolve, pollMs));
        }
    }
    await pool.end();
}

if (require.main === module) {
    runWorker().catch(error => {
        log('error', 'notification.worker_stopped', { code: error.code || 'WORKER_ERROR' });
        process.exitCode = 1;
    });
}

module.exports = { runWorker, simulatedDelivery };
