const express = require('express');
const { z } = require('zod');
const { validate } = require('../middleware/validation');
const createAuthController = require('../controllers/auth-controller');

const registerSchema = z.object({
    email: z.string().trim().email().max(254).transform(value => value.toLowerCase()),
    password: z.string().min(12).max(128)
        .refine(value => Buffer.byteLength(value, 'utf8') <= 72),
    name: z.string().trim().min(1).max(120),
}).strict();

const loginSchema = z.object({
    email: z.string().trim().email().max(254).transform(value => value.toLowerCase()),
    password: z.string().min(1).max(128)
        .refine(value => Buffer.byteLength(value, 'utf8') <= 72),
}).strict();

function createAuthRouter(pool) {
    const router = express.Router();
    const controller = createAuthController(pool);

    router.post('/register', validate(registerSchema), controller.register);
    router.post('/login', validate(loginSchema), controller.login);

    return router;
}

module.exports = createAuthRouter;
