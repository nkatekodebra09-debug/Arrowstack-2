const orderService = require('../services/order-service');

function createOrderController(pool) {
    return {
        create: async (req, res) => {
            const data = await orderService.createOrder(pool, req.auth.userId, req.validated.body.items);
            res.status(201).json({ data });
        },
        list: async (req, res) => {
            res.status(200).json({ data: await orderService.listOrders(pool, req.auth) });
        },
        get: async (req, res) => {
            const data = await orderService.getOrder(pool, req.validated.params.id, req.auth);
            res.status(200).json({ data });
        },
        cancel: async (req, res) => {
            const data = await orderService.cancelOrder(pool, req.validated.params.id, req.auth);
            res.status(200).json({ data });
        },
    };
}

module.exports = createOrderController;
