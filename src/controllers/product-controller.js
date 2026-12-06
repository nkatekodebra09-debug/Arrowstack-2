const productService = require('../services/product-service');

function createProductController(pool) {
    return {
        list: async (req, res) => {
            res.status(200).json({ data: await productService.listProducts(pool) });
        },
        create: async (req, res) => {
            const data = await productService.createProduct(pool, req.auth.userId, req.validated.body);
            res.status(201).json({ data });
        },
        update: async (req, res) => {
            const data = await productService.updateProduct(
                pool,
                req.auth.userId,
                req.validated.params.id,
                req.validated.body,
            );
            res.status(200).json({ data });
        },
        adjustInventory: async (req, res) => {
            const data = await productService.adjustInventory(
                pool,
                req.auth.userId,
                req.validated.params.id,
                req.validated.body.delta,
            );
            res.status(200).json({ data });
        },
    };
}

module.exports = createProductController;
