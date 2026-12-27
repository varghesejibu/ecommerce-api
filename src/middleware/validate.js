const AppError = require('../utils/appError');
const { PRODUCT_STATUS, PAYMENT_METHODS } = require('../config/constants');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_PRODUCT_STATUSES = Object.values(PRODUCT_STATUS);

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isPositiveNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isNonNegativeInteger(value) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isPositiveInteger(value) {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function validateCreateProduct(req, res, next) {
  const { name, category, price, stockQuantity, status } = req.body || {};
  const errors = [];

  if (!isNonEmptyString(name)) {
    errors.push('name is required and must be a non-empty string');
  }
  if (!isNonEmptyString(category)) {
    errors.push('category is required and must be a non-empty string');
  }
  if (!isPositiveNumber(price)) {
    errors.push('price is required and must be a positive number');
  }
  if (!isNonNegativeInteger(stockQuantity)) {
    errors.push('stockQuantity is required and must be a non-negative integer');
  }
  if (status !== undefined && !ALLOWED_PRODUCT_STATUSES.includes(String(status).toUpperCase())) {
    errors.push(`status must be one of: ${ALLOWED_PRODUCT_STATUSES.join(', ')}`);
  }

  if (errors.length > 0) {
    return next(new AppError('Invalid product payload', 400, { errors }));
  }

  next();
}

function validateUpdateProduct(req, res, next) {
  const { name, category, price, stockQuantity, status } = req.body || {};
  const errors = [];

  if (
    name === undefined &&
    category === undefined &&
    price === undefined &&
    stockQuantity === undefined &&
    status === undefined
  ) {
    return next(
      new AppError(
        'Provide at least one updatable field: name, category, price, stockQuantity, or status',
        400
      )
    );
  }

  if (name !== undefined && !isNonEmptyString(name)) {
    errors.push('name must be a non-empty string');
  }
  if (category !== undefined && !isNonEmptyString(category)) {
    errors.push('category must be a non-empty string');
  }
  if (price !== undefined && !isPositiveNumber(price)) {
    errors.push('price must be a positive number');
  }
  if (stockQuantity !== undefined && !isNonNegativeInteger(stockQuantity)) {
    errors.push('stockQuantity must be a non-negative integer');
  }
  if (status !== undefined && !ALLOWED_PRODUCT_STATUSES.includes(String(status).toUpperCase())) {
    errors.push(`status must be one of: ${ALLOWED_PRODUCT_STATUSES.join(', ')}`);
  }

  if (errors.length > 0) {
    return next(new AppError('Invalid product update payload', 400, { errors }));
  }

  next();
}

function validateCreateCustomer(req, res, next) {
  const { name, email, phone, address } = req.body || {};
  const errors = [];

  if (!isNonEmptyString(name)) {
    errors.push('name is required and must be a non-empty string');
  }
  if (!isNonEmptyString(email) || !EMAIL_REGEX.test(email.trim())) {
    errors.push('email is required and must be a valid email address');
  }
  if (!isNonEmptyString(phone)) {
    errors.push('phone is required and must be a non-empty string');
  }
  if (!isNonEmptyString(address)) {
    errors.push('address is required and must be a non-empty string');
  }

  if (errors.length > 0) {
    return next(new AppError('Invalid customer payload', 400, { errors }));
  }

  next();
}

function validateAddCartItem(req, res, next) {
  const { productId, quantity } = req.body || {};
  const errors = [];

  if (!isNonEmptyString(productId)) {
    errors.push('productId is required and must be a non-empty string');
  }
  if (!isPositiveInteger(quantity)) {
    errors.push('quantity is required and must be an integer greater than zero');
  }

  if (errors.length > 0) {
    return next(new AppError('Invalid cart item payload', 400, { errors }));
  }

  next();
}

function validateUpdateCartItem(req, res, next) {
  const { quantity } = req.body || {};

  if (!isPositiveInteger(quantity)) {
    return next(
      new AppError('Invalid cart update payload', 400, {
        errors: ['quantity is required and must be an integer greater than zero']
      })
    );
  }

  next();
}

function validateCreateOrder(req, res, next) {
  const { customerId, items } = req.body || {};
  const errors = [];

  if (!isNonEmptyString(customerId)) {
    errors.push('customerId is required and must be a non-empty string');
  }

  if (items !== undefined) {
    if (!Array.isArray(items) || items.length === 0) {
      errors.push('items, when provided, must be a non-empty array');
    } else {
      items.forEach((item, index) => {
        if (!item || typeof item !== 'object') {
          errors.push(`items[${index}] must be an object with productId and quantity`);
          return;
        }
        if (!isNonEmptyString(item.productId)) {
          errors.push(`items[${index}].productId must be a non-empty string`);
        }
        if (!isPositiveInteger(item.quantity)) {
          errors.push(`items[${index}].quantity must be an integer greater than zero`);
        }
      });
    }
  }

  if (errors.length > 0) {
    return next(new AppError('Invalid order payload', 400, { errors }));
  }

  next();
}

function validateCreatePayment(req, res, next) {
  const { orderId, amount, method, simulateFailure, outcome } = req.body || {};
  const errors = [];

  if (!isNonEmptyString(orderId)) {
    errors.push('orderId is required and must be a non-empty string');
  }
  if (!isPositiveNumber(amount)) {
    errors.push('amount is required and must be a positive number');
  }
  if (!isNonEmptyString(method) || !PAYMENT_METHODS.includes(method.trim().toUpperCase())) {
    errors.push(`method is required and must be one of: ${PAYMENT_METHODS.join(', ')}`);
  }
  if (simulateFailure !== undefined && typeof simulateFailure !== 'boolean') {
    errors.push('simulateFailure must be a boolean when provided');
  }
  if (outcome !== undefined && !['SUCCESS', 'FAILED'].includes(String(outcome).trim().toUpperCase())) {
    errors.push('outcome must be SUCCESS or FAILED when provided');
  }

  if (errors.length > 0) {
    return next(new AppError('Invalid payment payload', 400, { errors }));
  }

  next();
}

module.exports = {
  validateCreateProduct,
  validateUpdateProduct,
  validateCreateCustomer,
  validateAddCartItem,
  validateUpdateCartItem,
  validateCreateOrder,
  validateCreatePayment
};
