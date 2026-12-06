const express = require('express');
const { z } = require('zod');
const { authenticate, authorize } = require('../../../../src/middleware/auth');
const { validate } = require('../../../../src/middleware/validation');
const createJobController = require('../controllers/job-controller');
const { notificationSchema, listSchema } = require('../validation/job-schemas');

function createJobRouter(pool) {
    const router = express.Router();
    const controller = createJobController(pool);

    router.post('/jobs', authenticate, validate(notificationSchema), controller.submit);
    router.get('/jobs', authenticate, validate(listSchema, 'query'), controller.list);
    router.get(
        '/jobs/:id',
        authenticate,
        validate(z.object({ id: z.string().uuid() }), 'params'),
        controller.get,
    );
    router.get('/metrics', authenticate, authorize('admin'), controller.metrics);

    return router;
}

module.exports = createJobRouter;
