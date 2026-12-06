const express = require('express');
const { authenticate, authorize } = require('../../../../src/middleware/auth');
const { validate } = require('../../../../src/middleware/validation');
const createPartnerController = require('../controllers/partner-controller');
const { rateLimit } = require('../middleware/rate-limiter');
const { paramsSchema } = require('../validation/partner-schemas');

function createPartnerRouter({ gatewayService, limiter }) {
    const router = express.Router();
    const controller = createPartnerController(gatewayService);

    router.get(
        '/partners/:partnerId/items/:itemId',
        authenticate,
        validate(paramsSchema, 'params'),
        rateLimit(limiter),
        controller.getItem,
    );
    router.get('/admin/cache', authenticate, authorize('admin'), controller.cacheStats);

    return router;
}

module.exports = createPartnerRouter;
