const express = require('express');
const router = express.Router();
const productController = require('../controllers/productController');
const { validateCreateProduct, validateUpdateProduct } = require('../middleware/validate');
const { asyncHandler } = require('../middleware/errorHandler');

router.post('/', validateCreateProduct, asyncHandler(productController.createProduct));
router.get('/', asyncHandler(productController.getProducts));
router.get('/:id', asyncHandler(productController.getProductById));
router.put('/:id', validateUpdateProduct, asyncHandler(productController.updateProduct));

module.exports = router;
