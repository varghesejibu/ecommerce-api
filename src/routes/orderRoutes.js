const express = require('express');
const router = express.Router();
const orderController = require('../controllers/orderController');
const { validateCreateOrder } = require('../middleware/validate');
const { asyncHandler } = require('../middleware/errorHandler');

router.post('/', validateCreateOrder, asyncHandler(orderController.placeOrder));
router.get('/', asyncHandler(orderController.getOrders));
// Register specific route before parameterized :id route.
router.get('/customer/:customerId', asyncHandler(orderController.getOrdersByCustomer));
router.get('/:id', asyncHandler(orderController.getOrderById));
router.patch('/:id/cancel', asyncHandler(orderController.cancelOrder));

module.exports = router;
