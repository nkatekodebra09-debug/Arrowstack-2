require('dotenv').config();

const { createApp } = require('./app');
const { getJwtSecret } = require('../../../src/common/auth');

getJwtSecret();
const app = createApp();
const port = Number(process.env.GATEWAY_PORT || 5002);

if (require.main === module) {
    const server = app.listen(port, () => {
        console.log(`Partner Integration Gateway listening on port ${port}`);
    });
    const shutdown = signal => {
        console.log(`${signal} received; closing partner gateway`);
        server.close(error => {
            if (error) {
                console.error('HTTP server shutdown failed');
                process.exitCode = 1;
            }
        });
    };
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
}

module.exports = { app };
