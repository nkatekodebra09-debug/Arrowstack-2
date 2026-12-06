const bcrypt = require('bcryptjs');
const { AppError } = require('../common/errors');
const { signAccessToken } = require('../common/auth');
const { inTransaction } = require('../common/database');
const authModel = require('../models/auth-model');
const { createAuditEvent } = require('../models/audit-model');

async function register(pool, { email, password, name }) {
    const passwordHash = await bcrypt.hash(password, 12);
    try {
        const user = await inTransaction(pool, async client => {
            const created = await authModel.createUser(client, { email, passwordHash });
            const customer = await authModel.createCustomerProfile(client, {
                userId: created.id,
                name,
            });
            await createAuditEvent(client, {
                actorUserId: created.id,
                eventType: 'customer.registered',
                entityType: 'customer',
                entityId: customer.id,
                metadata: { role: created.role },
            });
            return created;
        });
        return createSession(user);
    } catch (error) {
        if (error.code === '23505') {
            throw new AppError(409, 'EMAIL_ALREADY_REGISTERED', 'An account with this email already exists');
        }
        throw error;
    }
}

async function login(pool, { email, password }) {
    const user = await authModel.findUserByEmail(pool, email);
    const valid = user && await bcrypt.compare(password, user.password_hash);
    if (!valid) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
    }
    return createSession(user);
}

function createSession(user) {
    return {
        user: { id: user.id, email: user.email, role: user.role },
        accessToken: signAccessToken(user),
        tokenType: 'Bearer',
        expiresIn: 3600,
    };
}

module.exports = { register, login };
