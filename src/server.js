require('dotenv').config();

const pool = require('./config/db');
const { createApp } = require('./app');
const { getJwtSecret } = require('./common/auth');

getJwtSecret();
const app = createApp({ pool });
const port = Number(process.env.PORT || 5000);

if (require.main === module) {
    const server = app.listen(port, () => {
        console.log(`Secure Order Processing API listening on port ${port}`);
    });

    const shutdown = signal => {
        console.log(`${signal} received; closing server`);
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
