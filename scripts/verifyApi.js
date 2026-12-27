const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const app = require('../src/app');
const { ensureDataFiles, readCollection } = require('../src/utils/fileStore');
const { registerEventListeners } = require('../src/events/listeners');
const { DATA_FILES, LOGS_DIR, EVENTS } = require('../src/config/constants');
const eventBus = require('../src/events/eventBus');

const capturedEvents = [];

function startTestServer() {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

async function apiRequest(baseUrl, method, route, body = null) {
  const options = {
    method,
    headers: {}
  };
  if (body !== null) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  const response = await fetch(`${baseUrl}${route}`, options);
  const data = await response.json();
  return { status: response.status, data };
}

async function runTests() {
  await ensureDataFiles();
  registerEventListeners();

  // Capture EventEmitter events in memory to verify all 4 fire correctly.
  Object.values(EVENTS).forEach((eventName) => {
    eventBus.on(eventName, (payload) => {
      capturedEvents.push({ eventName, payload });
    });
  });

  const { server, baseUrl } = await startTestServer();
  let passed = 0;

  async function test(name, fn) {
    await fn();
    passed += 1;
    console.log(`PASS [${passed}] ${name}`);
  }

  try {
    let product1;
    let product2;
    let customer;
    let order1;
    let order2;

    await test('Health endpoint returns OK with OS metadata', async () => {
      const res = await apiRequest(baseUrl, 'GET', '/api/health');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.status, 'OK');
      assert.ok(res.data.runtime.nodeVersion);
    });

    await test('Reject creating product with non-positive price', async () => {
      const res = await apiRequest(baseUrl, 'POST', '/api/products', {
        name: 'Bad Product',
        category: 'Test',
        price: 0,
        stockQuantity: 5
      });
      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.data.success, false);
    });

    await test('Create two products and retrieve/search by category', async () => {
      const p1 = await apiRequest(baseUrl, 'POST', '/api/products', {
        name: 'Verify Laptop Stand',
        category: 'Electronics',
        price: 50.0,
        stockQuantity: 8
      });
      assert.strictEqual(p1.status, 201);
      product1 = p1.data.data;

      const p2 = await apiRequest(baseUrl, 'POST', '/api/products', {
        name: 'Verify Gaming Mouse',
        category: 'Electronics',
        price: 30.0,
        stockQuantity: 10
      });
      assert.strictEqual(p2.status, 201);
      product2 = p2.data.data;

      const list = await apiRequest(baseUrl, 'GET', '/api/products?category=Electronics');
      assert.strictEqual(list.status, 200);
      assert.ok(list.data.data.some((p) => p.productId === product1.productId));
      assert.ok(list.data.data.every((p) => p.category === 'Electronics'));
    });

    await test('Update product price and verify via GET /:id', async () => {
      const upd = await apiRequest(baseUrl, 'PUT', `/api/products/${product1.productId}`, {
        price: 55.0
      });
      assert.strictEqual(upd.status, 200);
      assert.strictEqual(upd.data.data.price, 55);

      const get = await apiRequest(baseUrl, 'GET', `/api/products/${product1.productId}`);
      assert.strictEqual(get.status, 200);
      assert.strictEqual(get.data.data.price, 55);
    });

    await test('Register customer, reject duplicate email, retrieve by ID', async () => {
      const email = `verify.${Date.now()}@example.com`;
      const created = await apiRequest(baseUrl, 'POST', '/api/customers', {
        name: 'Test Buyer',
        email,
        phone: '+91-9000011111',
        address: '10 Residency Road, Bengaluru'
      });
      assert.strictEqual(created.status, 201);
      customer = created.data.data;

      const dup = await apiRequest(baseUrl, 'POST', '/api/customers', {
        name: 'Duplicate Buyer',
        email,
        phone: '+91-9000022222',
        address: '20 Residency Road, Bengaluru'
      });
      assert.strictEqual(dup.status, 409);

      const fetched = await apiRequest(baseUrl, 'GET', `/api/customers/${customer.customerId}`);
      assert.strictEqual(fetched.status, 200);
      assert.strictEqual(fetched.data.data.customerId, customer.customerId);
    });

    await test('Cart ignores client total, rejects qty 0, updates & removes items', async () => {
      const badQty = await apiRequest(baseUrl, 'POST', `/api/carts/${customer.customerId}/items`, {
        productId: product1.productId,
        quantity: 0
      });
      assert.strictEqual(badQty.status, 400);

      const add1 = await apiRequest(baseUrl, 'POST', `/api/carts/${customer.customerId}/items`, {
        productId: product1.productId,
        quantity: 2,
        unitPrice: 1,
        totalAmount: 1
      });
      assert.strictEqual(add1.status, 201);
      assert.strictEqual(add1.data.data.totalAmount, 110);

      const add2 = await apiRequest(baseUrl, 'POST', `/api/carts/${customer.customerId}/items`, {
        productId: product2.productId,
        quantity: 1
      });
      assert.strictEqual(add2.status, 201);
      assert.strictEqual(add2.data.data.totalAmount, 140);

      const upd = await apiRequest(
        baseUrl,
        'PUT',
        `/api/carts/${customer.customerId}/items/${product1.productId}`,
        { quantity: 4 }
      );
      assert.strictEqual(upd.status, 200);
      assert.strictEqual(upd.data.data.totalAmount, 250);

      const del = await apiRequest(
        baseUrl,
        'DELETE',
        `/api/carts/${customer.customerId}/items/${product2.productId}`
      );
      assert.strictEqual(del.status, 200);
      assert.strictEqual(del.data.data.totalAmount, 220);

      const cart = await apiRequest(baseUrl, 'GET', `/api/carts/${customer.customerId}`);
      assert.strictEqual(cart.status, 200);
      assert.strictEqual(cart.data.data.totalAmount, 220);
      assert.strictEqual(cart.data.data.items.length, 1);
    });

    await test('Place order from cart ignores fake total, deducts stock, clears cart, triggers lowStock', async () => {
      const placed = await apiRequest(baseUrl, 'POST', '/api/orders', {
        customerId: customer.customerId,
        totalAmount: 0.01
      });
      assert.strictEqual(placed.status, 201);
      order1 = placed.data.data;
      assert.strictEqual(order1.totalAmount, 220);
      assert.strictEqual(order1.status, 'PENDING_PAYMENT');
      assert.strictEqual(placed.data.lowStockWarnings.length, 1);

      const p1After = await apiRequest(baseUrl, 'GET', `/api/products/${product1.productId}`);
      assert.strictEqual(p1After.data.data.stockQuantity, 4);

      const cartAfter = await apiRequest(baseUrl, 'GET', `/api/carts/${customer.customerId}`);
      assert.strictEqual(cartAfter.data.data.items.length, 0);
      assert.strictEqual(cartAfter.data.data.totalAmount, 0);
    });

    await test('Reject ordering more units than available (including duplicate line items)', async () => {
      const over = await apiRequest(baseUrl, 'POST', '/api/orders', {
        customerId: customer.customerId,
        items: [{ productId: product1.productId, quantity: 5 }]
      });
      assert.strictEqual(over.status, 409);

      // Split 3 + 2 = 5 > 4 remaining stock
      const splitBypass = await apiRequest(baseUrl, 'POST', '/api/orders', {
        customerId: customer.customerId,
        items: [
          { productId: product1.productId, quantity: 3 },
          { productId: product1.productId, quantity: 2 }
        ]
      });
      assert.strictEqual(splitBypass.status, 409);

      const p1After = await apiRequest(baseUrl, 'GET', `/api/products/${product1.productId}`);
      assert.strictEqual(p1After.data.data.stockQuantity, 4);
    });

    await test('Reject mismatched payment amount and simulate failed payment', async () => {
      const mismatch = await apiRequest(baseUrl, 'POST', '/api/payments', {
        orderId: order1.orderId,
        amount: 99,
        method: 'CARD'
      });
      assert.strictEqual(mismatch.status, 400);

      const fail = await apiRequest(baseUrl, 'POST', '/api/payments', {
        orderId: order1.orderId,
        amount: 220,
        method: 'CARD',
        simulateFailure: true,
        failureReason: 'Insufficient funds'
      });
      assert.strictEqual(fail.status, 402);
      assert.strictEqual(fail.data.success, false);
      assert.strictEqual(fail.data.data.paymentStatus, 'FAILED');
      assert.strictEqual(fail.data.orderStatus, 'PAYMENT_FAILED');

      const payments = await apiRequest(baseUrl, 'GET', `/api/payments/order/${order1.orderId}`);
      assert.strictEqual(payments.status, 200);
      assert.strictEqual(payments.data.count, 1);
      assert.strictEqual(payments.data.data[0].paymentStatus, 'FAILED');
    });

    await test('Cancel eligible order restores stock and blocks double cancellation', async () => {
      const cancelled = await apiRequest(baseUrl, 'PATCH', `/api/orders/${order1.orderId}/cancel`, {
        reason: 'Customer changed mind'
      });
      assert.strictEqual(cancelled.status, 200);
      assert.strictEqual(cancelled.data.data.status, 'CANCELLED');

      const p1Restored = await apiRequest(baseUrl, 'GET', `/api/products/${product1.productId}`);
      assert.strictEqual(p1Restored.data.data.stockQuantity, 8);

      const again = await apiRequest(baseUrl, 'PATCH', `/api/orders/${order1.orderId}/cancel`);
      assert.strictEqual(again.status, 409);

      const payCancelled = await apiRequest(baseUrl, 'POST', '/api/payments', {
        orderId: order1.orderId,
        amount: 220,
        method: 'UPI'
      });
      assert.strictEqual(payCancelled.status, 409);
    });

    await test('Successful payment confirms order, blocks double payment, filters orders', async () => {
      const placed = await apiRequest(baseUrl, 'POST', '/api/orders', {
        customerId: customer.customerId,
        items: [{ productId: product2.productId, quantity: 2 }]
      });
      assert.strictEqual(placed.status, 201);
      order2 = placed.data.data;

      const pay = await apiRequest(baseUrl, 'POST', '/api/payments', {
        orderId: order2.orderId,
        amount: 60,
        method: 'UPI'
      });
      assert.strictEqual(pay.status, 201);
      assert.strictEqual(pay.data.data.paymentStatus, 'SUCCESS');
      assert.strictEqual(pay.data.orderStatus, 'CONFIRMED');

      const doublePay = await apiRequest(baseUrl, 'POST', '/api/payments', {
        orderId: order2.orderId,
        amount: 60,
        method: 'UPI'
      });
      assert.strictEqual(doublePay.status, 409);

      const byCustomer = await apiRequest(baseUrl, 'GET', `/api/orders/customer/${customer.customerId}`);
      assert.strictEqual(byCustomer.status, 200);
      assert.strictEqual(byCustomer.data.count, 2);

      const confirmed = await apiRequest(baseUrl, 'GET', '/api/orders?status=CONFIRMED');
      assert.strictEqual(confirmed.status, 200);
      assert.ok(confirmed.data.data.some((o) => o.orderId === order2.orderId));
      assert.ok(confirmed.data.data.every((o) => o.status === 'CONFIRMED'));
    });

    await test('All 4 EventEmitter events fired and JSON persistence files updated', async () => {
      const eventNames = new Set(capturedEvents.map((e) => e.eventName));
      assert.ok(eventNames.has(EVENTS.ORDER_PLACED), 'Missing orderPlaced event');
      assert.ok(eventNames.has(EVENTS.PAYMENT_PROCESSED), 'Missing paymentProcessed event');
      assert.ok(eventNames.has(EVENTS.ORDER_CANCELLED), 'Missing orderCancelled event');
      assert.ok(eventNames.has(EVENTS.LOW_STOCK_DETECTED), 'Missing lowStockDetected event');

      const storedOrders = await readCollection(DATA_FILES.ORDERS);
      assert.ok(storedOrders.some((o) => o.orderId === order1.orderId));
      assert.ok(storedOrders.some((o) => o.orderId === order2.orderId));

      await new Promise((r) => setTimeout(r, 150));
      assert.ok(fs.existsSync(path.join(LOGS_DIR, 'events.log')), 'events.log was not created');
      assert.ok(fs.existsSync(path.join(LOGS_DIR, 'requests.log')), 'requests.log was not created');
    });

    console.log(`\nALL ${passed} TESTS PASSED SUCCESSFULLY!`);
  } finally {
    server.close();
  }
}

runTests().catch((err) => {
  console.error('\nTEST SUITE FAILED:', err);
  process.exit(1);
});
