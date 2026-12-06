const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const { AppError } = require('../../../src/common/errors');
const { errorHandler } = require('../../../src/middleware/error-handler');
const { requestContext } = require('../../../src/middleware/request-context');
const { createCache } = require('./services/cache');
const { createGatewayService } = require('./services/gateway-service');
const { createRateLimiter } = require('./middleware/rate-limiter');
const createPartnerRouter = require('./routes/partner-routes');

function createApp({
    partners,
    cache = createCache(Number(process.env.GATEWAY_CACHE_TTL_MS || 30000)),
    limiter = createRateLimiter({
        windowMs: Number(process.env.GATEWAY_RATE_LIMIT_WINDOW_MS || 60000),
        maxRequests: Number(process.env.GATEWAY_RATE_LIMIT_MAX || 60),
    }),
} = {}) {
    const app = express();
    const gatewayService = createGatewayService({ partners, cache });
    app.disable('x-powered-by');
    app.use(requestContext('gateway'));
    app.use(express.json({ limit: '16kb' }));

    app.get('/health', (req, res) => res.status(200).json({ status: 'ok' }));
    app.get('/openapi.yaml', (req, res, next) => {
        try {
            res.type('application/yaml').send(fs.readFileSync(
                path.join(__dirname, '..', 'openapi.yaml'),
                'utf8',
            ));
        } catch (error) {
            next(error);
        }
    });

    app.use('/api/v1', createPartnerRouter({ gatewayService, limiter }));
    app.use((req, res, next) => next(new AppError(404, 'NOT_FOUND', 'The requested resource was not found')));
    app.use(errorHandler);

    return app;
}

module.exports = { createApp };
