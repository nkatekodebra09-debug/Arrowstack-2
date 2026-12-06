const jobService = require('../services/job-service');

function createJobController(pool) {
    return {
        submit: async (req, res) => {
            const job = await jobService.submit(pool, req.auth.userId, req.validated.body);
            res.status(202).json({
                data: {
                    id: job.id,
                    status: job.status,
                    attempts: job.attempts,
                    createdAt: job.createdAt,
                },
            });
        },
        list: async (req, res) => {
            const { limit, offset } = req.validated.query;
            const jobs = await jobService.list(pool, req.auth, { limit, offset });
            res.status(200).json({ data: jobs, meta: { limit, offset } });
        },
        get: async (req, res) => {
            const job = await jobService.get(pool, req.validated.params.id, req.auth);
            res.status(200).json({ data: job });
        },
        metrics: async (req, res) => {
            res.status(200).json({ data: await jobService.metrics(pool) });
        },
    };
}

module.exports = createJobController;
