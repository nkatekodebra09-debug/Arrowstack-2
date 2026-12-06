const express = require('express');
const { z } = require('zod');
const { authenticate } = require('../middleware/auth');
const { validate } = require('../middleware/validation');
const createOrderController = require('../controllers/order-controller');

const orderSchema = z.object({
    items: z.array(z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().positive().max(1000),
    }).strict()).min(1).max(50).refine(
        items => new Set(items.map(item => item.productId)).size === items.length,
    ),
}).strict();

function createOrdersRouter(pool) {
    const router = express.Router();
    const controller = createOrderController(pool);
    const orderId = validate(z.object({ id: z.string().uuid() }), 'params');

    router.use(authenticate);
    router.post('/', validate(orderSchema), controller.create);
    router.get('/', controller.list);
    router.get('/:id', orderId, controller.get);
    router.post('/:id/cancel', orderId, controller.cancel);

    return router;
}

module.exports = createOrdersRouter;
