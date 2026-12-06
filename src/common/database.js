const { log } = require('./logger');

async function inTransaction(pool, work) {
    const client = await pool.connect();
    let transactionStarted = false;

    try {
        await client.query('BEGIN');
        transactionStarted = true;
        const result = await work(client);
        await client.query('COMMIT');
        transactionStarted = false;
        return result;
    } catch (error) {
        if (transactionStarted) {
            try {
                await client.query('ROLLBACK');
            } catch (rollbackError) {
                log('error', 'database.rollback_failed', {
                    code: rollbackError.code || 'ROLLBACK_FAILED',
                });
            }
        }
        throw error;
    } finally {
        client.release();
    }
}

module.exports = { inTransaction };
