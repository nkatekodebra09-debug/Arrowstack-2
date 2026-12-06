const { AppError } = require('../../../../src/common/errors');
const jobModel = require('../models/job-model');

async function submit(pool, ownerId, notification) {
    return jobModel.enqueueJob(pool, ownerId, notification);
}

async function list(pool, user, { limit, offset }) {
    return jobModel.listJobs(pool, {
        isAdmin: user.role === 'admin',
        ownerId: user.userId,
        limit,
        offset,
    });
}

async function get(pool, jobId, user) {
    const job = await jobModel.findJob(pool, {
        id: jobId,
        isAdmin: user.role === 'admin',
        ownerId: user.userId,
    });
    if (!job) {
        throw new AppError(404, 'JOB_NOT_FOUND', 'Job was not found');
    }
    return job;
}

async function metrics(pool) {
    return jobModel.getMetrics(pool);
}

module.exports = { submit, list, get, metrics };
