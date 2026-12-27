const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/paymentController');
const { validateCreatePayment } = require('../middleware/validate');
const { asyncHandler } = require('../middleware/errorHandler');

router.post('/', validateCreatePayment, asyncHandler(paymentController.processPayment));
router.get('/', asyncHandler(paymentController.getPayments));
router.get('/order/:orderId', asyncHandler(paymentController.getPaymentsByOrder));

module.exports = router;
