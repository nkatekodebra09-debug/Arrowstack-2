const { z } = require('zod');

const notificationSchema = z.object({
    channel: z.enum(['email', 'sms']),
    recipient: z.string().trim().min(3).max(254),
    subject: z.string().trim().min(1).max(200).optional(),
    message: z.string().trim().min(1).max(2000),
}).strict().superRefine((value, context) => {
    if (value.channel === 'email' && !z.string().email().safeParse(value.recipient).success) {
        context.addIssue({ code: z.ZodIssueCode.custom, path: ['recipient'], message: 'A valid email is required' });
    }
    if (value.channel === 'sms' && !/^\+[1-9]\d{7,14}$/.test(value.recipient)) {
        context.addIssue({ code: z.ZodIssueCode.custom, path: ['recipient'], message: 'Use an international phone number' });
    }
    if (value.channel === 'sms' && value.subject) {
        context.addIssue({ code: z.ZodIssueCode.custom, path: ['subject'], message: 'SMS jobs do not have a subject' });
    }
});

const listSchema = z.object({
    limit: z.coerce.number().int().min(1).max(100).default(20),
    offset: z.coerce.number().int().min(0).max(10000).default(0),
});

module.exports = { notificationSchema, listSchema };
