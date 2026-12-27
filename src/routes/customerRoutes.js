const express = require('express');
const router = express.Router();
const customerController = require('../controllers/customerController');
const { validateCreateCustomer } = require('../middleware/validate');
const { asyncHandler } = require('../middleware/errorHandler');

router.post('/', validateCreateCustomer, asyncHandler(customerController.createCustomer));
router.get('/', asyncHandler(customerController.getCustomers));
router.get('/:id', asyncHandler(customerController.getCustomerById));

module.exports = router;
