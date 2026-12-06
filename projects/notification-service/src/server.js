require('dotenv').config();

const pool = require('../../../src/config/db');
const { createApp } = require('./app');
const { getJwtSecret } = require('../../../src/common/auth');

getJwtSecret();
const app = createApp({ pool });
const port = Number(process.env.NOTIFICATION_PORT || 5001);

if (require.main === module) {
    const server = app.listen(port, () => {
        console.log(`Notification service listening on port ${port}`);
    });
    const shutdown = async signal => {
        console.log(`${signal} received; closing notification service`);
        server.close(async error => {
            if (error) {
                console.error('HTTP server shutdown failed');
                process.exitCode = 1;
            }
            await pool.end();
        });
    };
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
}

module.exports = { app };
