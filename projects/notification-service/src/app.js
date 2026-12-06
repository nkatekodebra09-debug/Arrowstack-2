const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const { AppError } = require('../../../src/common/errors');
const { errorHandler } = require('../../../src/middleware/error-handler');
const { requestContext } = require('../../../src/middleware/request-context');
const createJobRouter = require('./routes/jobs');
const { notificationSchema, listSchema } = require('./validation/job-schemas');

function createApp({ pool }) {
    const app = express();
    app.disable('x-powered-by');
    app.use(requestContext('notification'));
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
    app.use('/api/v1', createJobRouter(pool));
    app.use((req, res, next) => next(new AppError(404, 'NOT_FOUND', 'The requested resource was not found')));
    app.use(errorHandler);

    return app;
}

module.exports = { createApp, notificationSchema, listSchema };
