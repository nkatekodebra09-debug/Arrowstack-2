const { AppError } = require('../common/errors');
const { verifyAccessToken } = require('../common/auth');

function authenticate(req, res, next) {
    const header = req.get('authorization');
    const match = header && /^Bearer ([^\s]+)$/i.exec(header);
    if (!match) {
        return next(new AppError(401, 'UNAUTHENTICATED', 'A bearer token is required'));
    }

    try {
        req.auth = verifyAccessToken(match[1]);
        return next();
    } catch (error) {
        if (error.message.startsWith('JWT_SECRET')) {
            return next(error);
        }
        return next(new AppError(401, 'INVALID_TOKEN', 'The bearer token is invalid or expired'));
    }
}

function authorize(...roles) {
    return (req, res, next) => {
        if (!req.auth || !roles.includes(req.auth.role)) {
            return next(new AppError(403, 'FORBIDDEN', 'You are not allowed to perform this action'));
        }
        return next();
    };
}

module.exports = { authenticate, authorize };
