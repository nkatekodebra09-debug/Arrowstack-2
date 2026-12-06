const { AppError } = require('../common/errors');
const { inTransaction } = require('../common/database');
const orderModel = require('../models/order-model');
const { createAuditEvent } = require('../models/audit-model');

async function createOrder(pool, userId, items) {
    return inTransaction(pool, async client => {
        const customerId = await orderModel.findCustomerId(client, userId);
        if (!customerId) {
            throw new AppError(403, 'CUSTOMER_PROFILE_REQUIRED', 'A customer profile is required to place an order');
        }

        const requestedItems = [...items].sort((left, right) => left.productId.localeCompare(right.productId));
        const products = new Map();
        for (const item of requestedItems) {
            const product = await orderModel.lockProduct(client, item.productId);
            if (!product) {
                throw new AppError(404, 'PRODUCT_NOT_FOUND', 'One or more products were not found');
            }
            if (product.stock_quantity < item.quantity) {
                throw new AppError(409, 'INSUFFICIENT_INVENTORY', `Insufficient stock for product ${product.sku}`);
            }
            products.set(product.id, product);
        }

        const totalCents = requestedItems.reduce((sum, item) => {
            const product = products.get(item.productId);
            return sum + Math.round(Number(product.price) * 100) * item.quantity;
        }, 0);
        if (totalCents > 99999999999999) {
            throw new AppError(400, 'ORDER_TOTAL_TOO_LARGE', 'The order total exceeds the supported limit');
        }

        const total = totalCents / 100;
        const order = await orderModel.insertOrder(client, customerId, total);
        const createdItems = [];
        for (const item of requestedItems) {
            const product = products.get(item.productId);
            createdItems.push(await orderModel.insertOrderItem(client, order.id, product, item.quantity));
            await orderModel.decrementStock(client, product.id, item.quantity);
        }

        await createAuditEvent(client, {
            actorUserId: userId,
            eventType: 'order.placed',
            entityType: 'order',
            entityId: order.id,
            metadata: { itemCount: createdItems.length, totalAmount: total },
        });
        return { ...order, items: createdItems };
    });
}

async function listOrders(pool, user) {
    return orderModel.listOrders(pool, { isAdmin: user.role === 'admin', userId: user.userId });
}

async function getOrder(pool, orderId, user) {
    const order = await orderModel.findOrder(pool, {
        orderId,
        isAdmin: user.role === 'admin',
        userId: user.userId,
    });
    if (!order) {
        throw new AppError(404, 'ORDER_NOT_FOUND', 'Order was not found');
    }
    return order;
}

async function cancelOrder(pool, orderId, user) {
    return inTransaction(pool, async client => {
        const order = await orderModel.lockOrder(client, orderId);
        if (!order || (user.role !== 'admin' && order.user_id !== user.userId)) {
            throw new AppError(404, 'ORDER_NOT_FOUND', 'Order was not found');
        }
        if (order.status !== 'placed') {
            throw new AppError(409, 'ORDER_NOT_CANCELLABLE', 'Only placed orders can be cancelled');
        }

        const items = await orderModel.listOrderItems(client, order.id);
        for (const item of items) {
            await orderModel.incrementStock(client, item.product_id, item.quantity);
        }
        const cancelled = await orderModel.cancelOrder(client, order.id);
        await createAuditEvent(client, {
            actorUserId: user.userId,
            eventType: 'order.cancelled',
            entityType: 'order',
            entityId: order.id,
        });
        return cancelled;
    });
}

module.exports = { createOrder, listOrders, getOrder, cancelOrder };
