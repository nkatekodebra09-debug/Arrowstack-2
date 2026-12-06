const customerModel = require('../models/customer-model');

function createCustomerController(pool) {
    return {
        me: async (req, res) => {
            const customer = await customerModel.findCustomerByUserId(pool, req.auth.userId);
            res.status(200).json({ data: customer });
        },
        list: async (req, res) => {
            res.status(200).json({ data: await customerModel.listCustomers(pool) });
        },
    };
}

module.exports = createCustomerController;
