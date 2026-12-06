const jwt = require('jsonwebtoken');

const ISSUER = 'arrowstack';
const ROLES = new Set(['customer', 'admin']);

function getJwtSecret() {
    const secret = process.env.JWT_SECRET;
    if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
        throw new Error('JWT_SECRET must be configured with at least 32 characters');
    }
    return secret;
}

function signAccessToken(user) {
    return jwt.sign(
        { role: user.role },
        getJwtSecret(),
        { subject: user.id, issuer: ISSUER, expiresIn: '1h', algorithm: 'HS256' },
    );
}

function verifyAccessToken(token) {
    const claims = jwt.verify(token, getJwtSecret(), {
        algorithms: ['HS256'],
        issuer: ISSUER,
    });
    if (!claims || typeof claims !== 'object' ||
        typeof claims.sub !== 'string' || !ROLES.has(claims.role)) {
        throw new Error('Invalid token claims');
    }
    return { userId: claims.sub, role: claims.role };
}

module.exports = { getJwtSecret, signAccessToken, verifyAccessToken };
