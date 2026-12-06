async function findCustomerId(client, userId) {
    const result = await client.query(
        'SELECT id FROM secure_orders.customers WHERE user_id = $1',
        [userId],
    );
    return result.rows[0]?.id || null;
}

async function lockProduct(client, productId) {
    const result = await client.query(
        `SELECT id, sku, name, price, stock_quantity
         FROM secure_orders.products WHERE id = $1 FOR UPDATE`,
        [productId],
    );
    return result.rows[0] || null;
}

async function insertOrder(client, customerId, total) {
    const result = await client.query(
        `INSERT INTO secure_orders.orders (customer_id, status, total_amount)
         VALUES ($1, 'placed', $2)
         RETURNING id, status, total_amount::float8 AS "totalAmount", created_at AS "createdAt"`,
        [customerId, total],
    );
    return result.rows[0];
}

async function insertOrderItem(client, orderId, product, quantity) {
    const result = await client.query(
        `INSERT INTO secure_orders.order_items (order_id, product_id, quantity, unit_price)
         VALUES ($1, $2, $3, $4)
         RETURNING product_id AS "productId", quantity, unit_price::float8 AS "unitPrice"`,
        [orderId, product.id, quantity, product.price],
    );
    return result.rows[0];
}

async function decrementStock(client, productId, quantity) {
    await client.query(
        'UPDATE secure_orders.products SET stock_quantity = stock_quantity - $2 WHERE id = $1',
        [productId, quantity],
    );
}

async function listOrders(pool, { isAdmin, userId }) {
    const result = await pool.query(
        `SELECT o.id, o.status, o.total_amount::float8 AS "totalAmount",
                o.created_at AS "createdAt", c.user_id AS "customerUserId"
         FROM secure_orders.orders o
         JOIN secure_orders.customers c ON c.id = o.customer_id
         WHERE ($1::boolean OR c.user_id = $2)
         ORDER BY o.created_at DESC LIMIT 100`,
        [isAdmin, userId],
    );
    return result.rows.map(({ customerUserId, ...order }) => order);
}

async function findOrder(pool, { orderId, isAdmin, userId }) {
    const result = await pool.query(
        `SELECT o.id, o.status, o.total_amount::float8 AS "totalAmount",
                o.created_at AS "createdAt", c.user_id AS "customerUserId",
                COALESCE(json_agg(json_build_object(
                    'productId', oi.product_id,
                    'productName', p.name,
                    'quantity', oi.quantity,
                    'unitPrice', oi.unit_price::float8
                )) FILTER (WHERE oi.id IS NOT NULL), '[]'::json) AS items
         FROM secure_orders.orders o
         JOIN secure_orders.customers c ON c.id = o.customer_id
         LEFT JOIN secure_orders.order_items oi ON oi.order_id = o.id
         LEFT JOIN secure_orders.products p ON p.id = oi.product_id
         WHERE o.id = $1 AND ($2::boolean OR c.user_id = $3)
         GROUP BY o.id, c.user_id`,
        [orderId, isAdmin, userId],
    );
    if (!result.rows[0]) {
        return null;
    }
    const { customerUserId, ...order } = result.rows[0];
    return order;
}

async function lockOrder(client, orderId) {
    const result = await client.query(
        `SELECT o.id, o.customer_id, o.status, c.user_id
         FROM secure_orders.orders o
         JOIN secure_orders.customers c ON c.id = o.customer_id
         WHERE o.id = $1 FOR UPDATE OF o`,
        [orderId],
    );
    return result.rows[0] || null;
}

async function listOrderItems(client, orderId) {
    const result = await client.query(
        'SELECT product_id, quantity FROM secure_orders.order_items WHERE order_id = $1',
        [orderId],
    );
    return result.rows;
}

async function incrementStock(client, productId, quantity) {
    await client.query(
        'UPDATE secure_orders.products SET stock_quantity = stock_quantity + $2 WHERE id = $1',
        [productId, quantity],
    );
}

async function cancelOrder(client, orderId) {
    const result = await client.query(
        `UPDATE secure_orders.orders SET status = 'cancelled', updated_at = NOW()
         WHERE id = $1
         RETURNING id, status, updated_at AS "updatedAt"`,
        [orderId],
    );
    return result.rows[0];
}

module.exports = {
    findCustomerId,
    lockProduct,
    insertOrder,
    insertOrderItem,
    decrementStock,
    listOrders,
    findOrder,
    lockOrder,
    listOrderItems,
    incrementStock,
    cancelOrder,
};
