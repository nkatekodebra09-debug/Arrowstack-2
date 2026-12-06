const express = require('express');
const { AppError } = require('./common/errors');
const { errorHandler } = require('./middleware/error-handler');
const { requestContext } = require('./middleware/request-context');
const createAuthRouter = require('./routes/auth');
const createProductsRouter = require('./routes/products');
const createCustomersRouter = require('./routes/customers');
const createOrdersRouter = require('./routes/orders');

function createApp({ pool }) {
    const app = express();

    app.disable('x-powered-by');
    app.use(requestContext('orders'));
    app.use(express.json({ limit: '32kb' }));

    app.get('/health', (req, res) => res.status(200).json({ status: 'ok' }));
    app.get('/db-test', async (req, res) => {
        const result = await pool.query('SELECT NOW() AS time');
        res.status(200).json({ message: 'Database connection successful', time: result.rows[0].time });
    });

    app.use('/api/v1/auth', createAuthRouter(pool));
    app.use('/api/v1/products', createProductsRouter(pool));
    app.use('/api/v1/customers', createCustomersRouter(pool));
    app.use('/api/v1/orders', createOrdersRouter(pool));

    app.use((req, res, next) => {
        next(new AppError(404, 'NOT_FOUND', 'The requested resource was not found'));
    });
    app.use(errorHandler);

    return app;
}

module.exports = { createApp };
