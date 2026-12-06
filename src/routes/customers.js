const express = require('express');
const { authenticate, authorize } = require('../middleware/auth');
const createCustomerController = require('../controllers/customer-controller');

function createCustomersRouter(pool) {
    const router = express.Router();
    const controller = createCustomerController(pool);

    router.use(authenticate);
    router.get('/me', authorize('customer'), controller.me);
    router.get('/', authorize('admin'), controller.list);

    return router;
}

module.exports = createCustomersRouter;
