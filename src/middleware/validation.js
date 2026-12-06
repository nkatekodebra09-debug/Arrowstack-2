const { AppError } = require('../common/errors');

function validate(schema, source = 'body') {
    return (req, res, next) => {
        const result = schema.safeParse(req[source]);
        if (!result.success) {
            return next(new AppError(400, 'VALIDATION_ERROR', 'The request contains invalid fields'));
        }
        req.validated = req.validated || {};
        req.validated[source] = result.data;
        return next();
    };
}

module.exports = { validate };
