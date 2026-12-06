const { AppError } = require('../common/errors');
const { inTransaction } = require('../common/database');
const productModel = require('../models/product-model');
const { createAuditEvent } = require('../models/audit-model');

async function listProducts(pool) {
    return productModel.listProducts(pool);
}

async function createProduct(pool, actorUserId, product) {
    try {
        return await inTransaction(pool, async client => {
            const created = await productModel.createProduct(client, product);
            await createAuditEvent(client, {
                actorUserId,
                eventType: 'product.created',
                entityType: 'product',
                entityId: created.id,
                metadata: { sku: created.sku },
            });
            return created;
        });
    } catch (error) {
        if (error.code === '23505') {
            throw new AppError(409, 'SKU_ALREADY_EXISTS', 'A product with this SKU already exists');
        }
        throw error;
    }
}

async function updateProduct(pool, actorUserId, productId, values) {
    return inTransaction(pool, async client => {
        const updated = await productModel.updateProduct(client, productId, values);
        if (!updated) {
            throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product was not found');
        }
        await createAuditEvent(client, {
            actorUserId,
            eventType: 'product.updated',
            entityType: 'product',
            entityId: updated.id,
            metadata: { fields: Object.keys(values) },
        });
        return updated;
    });
}

async function adjustInventory(pool, actorUserId, productId, delta) {
    return inTransaction(pool, async client => {
        const updated = await productModel.adjustInventory(client, productId, delta);
        if (!updated) {
            const exists = await productModel.findProductById(client, productId);
            throw exists
                ? new AppError(409, 'INSUFFICIENT_INVENTORY', 'Stock cannot be reduced below zero')
                : new AppError(404, 'PRODUCT_NOT_FOUND', 'Product was not found');
        }
        await createAuditEvent(client, {
            actorUserId,
            eventType: 'inventory.adjusted',
            entityType: 'product',
            entityId: updated.id,
            metadata: { delta },
        });
        return updated;
    });
}

module.exports = { listProducts, createProduct, updateProduct, adjustInventory };
