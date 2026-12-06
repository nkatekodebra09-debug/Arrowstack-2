const { log } = require('../../../../src/common/logger');
const { createCache } = require('./cache');
const { createPartnerClients, normalizeAlpha, normalizeBeta } = require('../models/partner-model');

function createGatewayService({ partners = createPartnerClients(), cache = createCache(30000) } = {}) {
    async function getItem({ partnerId, itemId, requestId }) {
        const key = `${partnerId}:${itemId}`;
        const cached = cache.get(key);
        if (cached) {
            log('info', 'gateway.partner_access', {
                requestId,
                partner: partnerId,
                cache: 'hit',
            });
            return { data: cached, cached: true };
        }

        try {
            const raw = await partners[partnerId](itemId);
            const data = partnerId === 'alpha'
                ? normalizeAlpha(raw, itemId)
                : normalizeBeta(raw, itemId);
            cache.set(key, data);
            log('info', 'gateway.partner_access', {
                requestId,
                partner: partnerId,
                cache: 'miss',
                outcome: 'success',
            });
            return { data, cached: false };
        } catch (error) {
            log('error', 'gateway.partner_access', {
                requestId,
                partner: partnerId,
                cache: 'miss',
                code: error.code || 'PARTNER_ERROR',
            });
            throw error;
        }
    }

    return {
        getItem,
        cacheSize: () => cache.size(),
    };
}

module.exports = { createGatewayService };
