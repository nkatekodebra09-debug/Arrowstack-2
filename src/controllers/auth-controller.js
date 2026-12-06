const authService = require('../services/auth-service');

function createAuthController(pool) {
    return {
        register: async (req, res) => {
            const session = await authService.register(pool, req.validated.body);
            res.status(201).json({ data: session });
        },
        login: async (req, res) => {
            const session = await authService.login(pool, req.validated.body);
            res.status(200).json({ data: session });
        },
    };
}

module.exports = createAuthController;
