const { AppError } = require('../common/errors');

function errorHandler(error, req, res, next) {
    if (res.headersSent) {
        return next(error);
    }

    const safeError = error.type === 'entity.parse.failed'
        ? new AppError(400, 'INVALID_JSON', 'Request body must contain valid JSON')
        : error.type === 'entity.too.large'
            ? new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body exceeds the allowed size')
            : error;
    const status = Number.isInteger(safeError.status) ? safeError.status : 500;
    const code = safeError.code || 'INTERNAL_SERVER_ERROR';

    if (status >= 500) {
        console.error(JSON.stringify({
            timestamp: new Date().toISOString(),
            level: 'error',
            event: 'request.failed',
            requestId: req.requestId,
            code,
            errorName: safeError.name,
        }));
    }

    res.status(status).json({
        error: {
            code,
            message: status >= 500 ? 'An unexpected error occurred' : safeError.message,
            requestId: req.requestId,
        },
    });
}

module.exports = { errorHandler };
