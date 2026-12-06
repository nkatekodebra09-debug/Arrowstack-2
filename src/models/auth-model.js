async function createUser(client, { email, passwordHash }) {
    const result = await client.query(
        `INSERT INTO secure_orders.users (email, password_hash, role)
         VALUES ($1, $2, 'customer')
         RETURNING id, email, role`,
        [email, passwordHash],
    );
    return result.rows[0];
}

async function createCustomerProfile(client, { userId, name }) {
    const result = await client.query(
        'INSERT INTO secure_orders.customers (user_id, name) VALUES ($1, $2) RETURNING id',
        [userId, name],
    );
    return result.rows[0];
}

async function findUserByEmail(pool, email) {
    const result = await pool.query(
        'SELECT id, email, password_hash, role FROM secure_orders.users WHERE email = $1',
        [email],
    );
    return result.rows[0] || null;
}

module.exports = { createUser, createCustomerProfile, findUserByEmail };
