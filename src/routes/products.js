const express = require('express');
const { z } = require('zod');
const { authenticate, authorize } = require('../middleware/auth');
const { validate } = require('../middleware/validation');
const createProductController = require('../controllers/product-controller');

const productSchema = z.object({
    sku: z.string().trim().min(1).max(64),
    name: z.string().trim().min(1).max(160),
    price: z.number().finite().nonnegative().max(9999999999.99)
        .refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 1e-7),
    stockQuantity: z.number().int().min(0).max(2147483647),
}).strict();

const updateSchema = z.object({
    name: z.string().trim().min(1).max(160).optional(),
    price: z.number().finite().nonnegative().max(9999999999.99)
        .refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 1e-7).optional(),
}).strict().refine(value => Object.keys(value).length > 0);

const inventorySchema = z.object({
    delta: z.number().int().min(-2147483647).max(2147483647).refine(value => value !== 0),
}).strict();

function createProductsRouter(pool) {
    const router = express.Router();
    const controller = createProductController(pool);
    const productId = validate(z.object({ id: z.string().uuid() }), 'params');

    router.use(authenticate);
    router.get('/', controller.list);
    router.post('/', authorize('admin'), validate(productSchema), controller.create);
    router.patch('/:id', authorize('admin'), productId, validate(updateSchema), controller.update);
    router.patch('/:id/inventory', authorize('admin'), productId, validate(inventorySchema), controller.adjustInventory);

    return router;
}

module.exports = createProductsRouter;
