function createPartnerController(gatewayService) {
    return {
        getItem: async (req, res) => {
            const { partnerId, itemId } = req.validated.params;
            const result = await gatewayService.getItem({
                partnerId,
                itemId,
                requestId: req.requestId,
            });
            res.status(200).json({
                data: result.data,
                meta: { cached: result.cached, requestId: req.requestId },
            });
        },
        cacheStats: (req, res) => {
            res.status(200).json({ data: { entries: gatewayService.cacheSize() } });
        },
    };
}

module.exports = createPartnerController;
