const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const LOGS_DIR = path.join(ROOT_DIR, 'logs');

const PRODUCT_STATUS = Object.freeze({
  ACTIVE: 'ACTIVE',
  OUT_OF_STOCK: 'OUT_OF_STOCK',
  INACTIVE: 'INACTIVE'
});

const ORDER_STATUS = Object.freeze({
  PENDING_PAYMENT: 'PENDING_PAYMENT',
  CONFIRMED: 'CONFIRMED',
  PAYMENT_FAILED: 'PAYMENT_FAILED',
  SHIPPED: 'SHIPPED',
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED'
});

const CANCELLABLE_ORDER_STATUSES = Object.freeze([
  ORDER_STATUS.PENDING_PAYMENT,
  ORDER_STATUS.PAYMENT_FAILED,
  ORDER_STATUS.CONFIRMED
]);

const PAYMENT_STATUS = Object.freeze({
  SUCCESS: 'SUCCESS',
  FAILED: 'FAILED'
});

const PAYMENT_METHODS = Object.freeze([
  'CARD',
  'UPI',
  'NET_BANKING',
  'WALLET',
  'COD'
]);

const DATA_FILES = Object.freeze({
  PRODUCTS: 'products.json',
  CUSTOMERS: 'customers.json',
  CARTS: 'carts.json',
  ORDERS: 'orders.json',
  PAYMENTS: 'payments.json'
});

const EVENTS = Object.freeze({
  ORDER_PLACED: 'orderPlaced',
  PAYMENT_PROCESSED: 'paymentProcessed',
  ORDER_CANCELLED: 'orderCancelled',
  LOW_STOCK_DETECTED: 'lowStockDetected'
});

module.exports = {
  PORT: Number(process.env.PORT) || 3000,
  LOW_STOCK_THRESHOLD: Number(process.env.LOW_STOCK_THRESHOLD) || 5,
  ROOT_DIR,
  DATA_DIR,
  LOGS_DIR,
  PRODUCT_STATUS,
  ORDER_STATUS,
  CANCELLABLE_ORDER_STATUSES,
  PAYMENT_STATUS,
  PAYMENT_METHODS,
  DATA_FILES,
  EVENTS
};
