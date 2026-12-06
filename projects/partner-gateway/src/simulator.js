require('dotenv').config();

const express = require('express');

const app = express();
const port = Number(process.env.PARTNER_MOCK_PORT || 5100);

app.disable('x-powered-by');

app.get('/alpha/items/:id', async (req, res) => {
    if (req.params.id === 'timeout' || req.query.mode === 'timeout') {
        await new Promise(resolve => setTimeout(resolve, 5000));
    }
    if (req.params.id === 'unavailable' || req.query.mode === 'unavailable') {
        return res.status(503).json({ error: 'simulated outage' });
    }
    if (!['demo-1', 'demo-2'].includes(req.params.id)) {
        return res.status(404).json({ error: 'not found' });
    }
    return res.json({
        sku: req.params.id,
        displayName: `Alpha item ${req.params.id}`,
        unitPrice: req.params.id === 'demo-1' ? 12.5 : 20,
        currency: 'USD',
    });
});

app.get('/beta/items/:id', (req, res) => {
    if (req.params.id === 'unavailable' || req.query.mode === 'unavailable') {
        return res.status(503).json({ error: 'simulated outage' });
    }
    if (!['demo-1', 'demo-2'].includes(req.params.id)) {
        return res.status(404).json({ error: 'not found' });
    }
    return res.json({
        product_id: req.params.id,
        label: `Beta item ${req.params.id}`,
        amount: { value: req.params.id === 'demo-1' ? 11 : 19.75, currency: 'USD' },
    });
});

if (require.main === module) {
    app.listen(port, () => console.log(`Simulated partner APIs listening on port ${port}`));
}

module.exports = { app };
