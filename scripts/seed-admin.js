require('dotenv').config();

const bcrypt = require('bcryptjs');
const pool = require('../src/config/db');

async function seedAdmin() {
    const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD;
    if (!email || !password || password.length < 12) {
        throw new Error('Set ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters in .env');
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const result = await pool.query(
        `INSERT INTO secure_orders.users (email, password_hash, role)
         VALUES ($1, $2, 'admin')
         ON CONFLICT DO NOTHING
         RETURNING id, role`,
        [email, passwordHash],
    );
    if (result.rowCount) {
        console.log('Initial admin account created.');
        return;
    }

    const existing = await pool.query(
        'SELECT role FROM secure_orders.users WHERE LOWER(email) = $1',
        [email],
    );
    if (existing.rows[0]?.role !== 'admin') {
        throw new Error('That email already belongs to a non-admin account; no role was changed.');
    }
    console.log('An admin account with that email already exists; no changes made.');
}

seedAdmin()
    .catch(error => {
        console.error('Admin provisioning failed:', error.message);
        process.exitCode = 1;
    })
    .finally(() => pool.end());
