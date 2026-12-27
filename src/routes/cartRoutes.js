const express = require('express');
const router = express.Router();
const cartController = require('../controllers/cartController');
const { validateAddCartItem, validateUpdateCartItem } = require('../middleware/validate');
const { asyncHandler } = require('../middleware/errorHandler');

router.get('/:customerId', asyncHandler(cartController.getCart));
router.post(
  '/:customerId/items',
  validateAddCartItem,
  asyncHandler(cartController.addItemToCart)
);
router.put(
  '/:customerId/items/:productId',
  validateUpdateCartItem,
  asyncHandler(cartController.updateCartItem)
);
router.delete('/:customerId/items/:productId', asyncHandler(cartController.removeCartItem));
router.delete('/:customerId', asyncHandler(cartController.clearCart));

module.exports = router;
