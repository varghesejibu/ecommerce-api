const express = require('express');
const os = require('os');
const requestLogger = require('./middleware/requestLogger');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const productRoutes = require('./routes/productRoutes');
const customerRoutes = require('./routes/customerRoutes');
const cartRoutes = require('./routes/cartRoutes');
const orderRoutes = require('./routes/orderRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const { LOW_STOCK_THRESHOLD } = require('./config/constants');

const app = express();

app.use(express.json());
app.use(requestLogger);

app.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    service: 'E-Commerce Order and Inventory Management API',
    status: 'RUNNING',
    version: '1.0.0',
    message: 'Welcome! Use the REST endpoints below or import the Postman collection.',
    endpoints: {
      health: 'GET /api/health',
      products: '/api/products',
      customers: '/api/customers',
      carts: '/api/carts/:customerId',
      orders: '/api/orders',
      payments: '/api/payments'
    }
  });
});

app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    service: 'E-Commerce Order and Inventory Management API',
    status: 'OK',
    timestamp: new Date().toISOString(),
    runtime: {
      nodeVersion: process.version,
      platform: os.platform(),
      arch: os.arch(),
      uptimeSeconds: Math.round(process.uptime()),
      hostname: os.hostname()
    },
    config: {
      lowStockThreshold: LOW_STOCK_THRESHOLD
    }
  });
});

app.use('/api/products', productRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/carts', cartRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/payments', paymentRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
