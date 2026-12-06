async function listProducts(pool) {
    const result = await pool.query(
        `SELECT id, sku, name, price::float8 AS price,
                stock_quantity AS "stockQuantity", created_at AS "createdAt"
         FROM secure_orders.products ORDER BY name`,
    );
    return result.rows;
}

async function createProduct(client, product) {
    const result = await client.query(
        `INSERT INTO secure_orders.products (sku, name, price, stock_quantity)
         VALUES ($1, $2, $3, $4)
         RETURNING id, sku, name, price::float8 AS price, stock_quantity AS "stockQuantity"`,
        [product.sku, product.name, product.price, product.stockQuantity],
    );
    return result.rows[0];
}

async function updateProduct(client, id, values) {
    const result = await client.query(
        `UPDATE secure_orders.products
         SET name = COALESCE($2, name), price = COALESCE($3, price)
         WHERE id = $1
         RETURNING id, sku, name, price::float8 AS price, stock_quantity AS "stockQuantity"`,
        [id, values.name ?? null, values.price ?? null],
    );
    return result.rows[0] || null;
}

async function adjustInventory(client, id, delta) {
    const result = await client.query(
        `UPDATE secure_orders.products
         SET stock_quantity = stock_quantity + $2
         WHERE id = $1 AND stock_quantity + $2 >= 0
         RETURNING id, sku, stock_quantity AS "stockQuantity"`,
        [id, delta],
    );
    return result.rows[0] || null;
}

async function findProductById(client, id) {
    const result = await client.query(
        'SELECT 1 FROM secure_orders.products WHERE id = $1',
        [id],
    );
    return result.rowCount > 0;
}

module.exports = { listProducts, createProduct, updateProduct, adjustInventory, findProductById };
