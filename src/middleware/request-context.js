const { randomUUID } = require('node:crypto');
const { log } = require('../common/logger');

function requestContext(serviceName) {
    return (req, res, next) => {
        req.requestId = randomUUID();
        res.set('X-Request-Id', req.requestId);
        const startedAt = Date.now();
        const requestPath = req.originalUrl.split('?')[0];

        res.on('finish', () => log('info', `${serviceName}.http_request`, {
            requestId: req.requestId,
            method: req.method,
            path: requestPath,
            status: res.statusCode,
            durationMs: Date.now() - startedAt,
        }));
        next();
    };
}

module.exports = { requestContext };
