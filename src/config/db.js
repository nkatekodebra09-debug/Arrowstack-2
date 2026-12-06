const { Pool } = require('pg');
const { log } = require('../common/logger');

const pool = new Pool({
    user: process.env.DB_USER,
    host: process.env.DB_HOST,
    database: process.env.DB_NAME,
    password: process.env.DB_PASSWORD,
    port: Number(process.env.DB_PORT || 5432),
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
});

pool.on('error', error => {
    log('error', 'database.idle_client_error', { code: error.code || 'DATABASE_ERROR' });
});

module.exports = pool;