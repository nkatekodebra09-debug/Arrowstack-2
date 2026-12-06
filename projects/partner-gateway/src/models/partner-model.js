const { AppError } = require('../../../../src/common/errors');

function createPartnerClient({ baseUrl, timeoutMs = 2000 }) {
    return async itemId => {
        let response;
        try {
            const normalizedBaseUrl = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
            const url = new URL(`items/${encodeURIComponent(itemId)}`, normalizedBaseUrl);
            response = await fetch(url, {
                headers: { Accept: 'application/json' },
                signal: AbortSignal.timeout(timeoutMs),
            });
        } catch (error) {
            if (error.name === 'TimeoutError' || error.name === 'AbortError') {
                throw new AppError(504, 'PARTNER_TIMEOUT', 'The partner did not respond in time');
            }
            throw new AppError(502, 'PARTNER_UNAVAILABLE', 'The partner service is unavailable');
        }

        if (response.status === 404) {
            throw new AppError(404, 'PARTNER_ITEM_NOT_FOUND', 'The partner item was not found');
        }
        if (!response.ok) {
            throw new AppError(502, 'PARTNER_BAD_RESPONSE', 'The partner service returned an error');
        }

        try {
            return await response.json();
        } catch {
            throw new AppError(502, 'PARTNER_INVALID_RESPONSE', 'The partner returned invalid data');
        }
    };
}

function createPartnerClients() {
    const timeoutMs = Math.max(100, Number(process.env.PARTNER_TIMEOUT_MS || 2000));
    return {
        alpha: createPartnerClient({
            baseUrl: process.env.PARTNER_ALPHA_URL || 'http://localhost:5100/alpha',
            timeoutMs,
        }),
        beta: createPartnerClient({
            baseUrl: process.env.PARTNER_BETA_URL || 'http://localhost:5100/beta',
            timeoutMs,
        }),
    };
}

function normalizeAlpha(value, itemId) {
    if (!value || typeof value.sku !== 'string' || typeof value.displayName !== 'string' ||
        !Number.isFinite(value.unitPrice) || value.unitPrice < 0 ||
        typeof value.currency !== 'string') {
        throw new AppError(502, 'PARTNER_INVALID_RESPONSE', 'The partner returned invalid data');
    }
    return {
        id: value.sku || itemId,
        name: value.displayName,
        price: value.unitPrice,
        currency: value.currency,
        source: 'alpha',
    };
}

function normalizeBeta(value, itemId) {
    if (!value || typeof value.label !== 'string' ||
        typeof value.product_id !== 'string' ||
        !value.amount || !Number.isFinite(value.amount.value) || value.amount.value < 0 ||
        typeof value.amount.currency !== 'string') {
        throw new AppError(502, 'PARTNER_INVALID_RESPONSE', 'The partner returned invalid data');
    }
    return {
        id: value.product_id || itemId,
        name: value.label,
        price: value.amount.value,
        currency: value.amount.currency,
        source: 'beta',
    };
}

module.exports = { createPartnerClient, createPartnerClients, normalizeAlpha, normalizeBeta };
