const { z } = require('zod');

const paramsSchema = z.object({
    partnerId: z.enum(['alpha', 'beta']),
    itemId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
});

module.exports = { paramsSchema };
