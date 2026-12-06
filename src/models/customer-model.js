async function findCustomerByUserId(pool, userId) {
    const result = await pool.query(
        `SELECT c.id, c.name, u.email, c.created_at AS "createdAt"
         FROM secure_orders.customers c
         JOIN secure_orders.users u ON u.id = c.user_id
         WHERE u.id = $1`,
        [userId],
    );
    return result.rows[0] || null;
}

async function listCustomers(pool) {
    const result = await pool.query(
        `SELECT c.id, c.name, u.email, c.created_at AS "createdAt"
         FROM secure_orders.customers c
         JOIN secure_orders.users u ON u.id = c.user_id
         ORDER BY c.created_at DESC LIMIT 100`,
    );
    return result.rows;
}

module.exports = { findCustomerByUserId, listCustomers };
