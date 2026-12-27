const {
  DATA_FILES,
  ORDER_STATUS,
  CANCELLABLE_ORDER_STATUSES,
  EVENTS
} = require('../config/constants');
const { readCollection, writeCollection, withStoreLock } = require('../utils/fileStore');
const { generateId } = require('../utils/idGenerator');
const { buildPricedItems } = require('../utils/pricing');
const {
  normalizeAndMergeItems,
  validateStockForItems,
  deductStock,
  restoreStock
} = require('../utils/inventory');
const AppError = require('../utils/appError');
const eventBus = require('../events/eventBus');

async function placeOrder(req, res) {
  const { customerId, items: requestedItems } = req.body;
  const trimmedCustomerId = customerId.trim();

  const { order, lowStockAlerts, usedCart } = await withStoreLock(async () => {
    const [customers, products, carts, orders] = await Promise.all([
      readCollection(DATA_FILES.CUSTOMERS),
      readCollection(DATA_FILES.PRODUCTS),
      readCollection(DATA_FILES.CARTS),
      readCollection(DATA_FILES.ORDERS)
    ]);

    const customer = customers.find((c) => c.customerId === trimmedCustomerId);
    if (!customer) {
      throw new AppError(`Customer not found: ${trimmedCustomerId}`, 404);
    }

    let rawItems;
    let cartIndex = -1;
    let orderedFromCart = false;

    if (Array.isArray(requestedItems) && requestedItems.length > 0) {
      rawItems = requestedItems;
    } else {
      cartIndex = carts.findIndex((c) => c.customerId === trimmedCustomerId);
      if (cartIndex === -1 || carts[cartIndex].items.length === 0) {
        throw new AppError(
          'Cannot place order: cart is empty and no items were provided in the request',
          400
        );
      }
      rawItems = carts[cartIndex].items;
      orderedFromCart = true;
    }

    // Merge duplicate productIds and validate stock across every item atomically.
    const mergedItems = normalizeAndMergeItems(rawItems);
    validateStockForItems(mergedItems, products);

    // Server always calculates unit prices, line totals, and order totalAmount.
    const { items: pricedItems, totalAmount } = buildPricedItems(mergedItems, products);

    // Deduct stock (never allows negative inventory).
    const { updatedProducts, lowStockAlerts: alerts } = deductStock(products, mergedItems);

    const newOrder = {
      orderId: generateId('ORD'),
      customerId: trimmedCustomerId,
      items: pricedItems,
      totalAmount,
      orderDate: new Date().toISOString(),
      status: ORDER_STATUS.PENDING_PAYMENT
    };

    orders.push(newOrder);

    const writes = [
      writeCollection(DATA_FILES.PRODUCTS, updatedProducts),
      writeCollection(DATA_FILES.ORDERS, orders)
    ];

    if (orderedFromCart && cartIndex !== -1) {
      carts[cartIndex] = {
        ...carts[cartIndex],
        items: [],
        totalAmount: 0,
        updatedAt: new Date().toISOString()
      };
      writes.push(writeCollection(DATA_FILES.CARTS, carts));
    }

    await Promise.all(writes);

    return { order: newOrder, lowStockAlerts: alerts, usedCart: orderedFromCart };
  });

  eventBus.emit(EVENTS.ORDER_PLACED, {
    orderId: order.orderId,
    customerId: order.customerId,
    totalAmount: order.totalAmount,
    itemCount: order.items.length,
    source: usedCart ? 'CART' : 'DIRECT'
  });

  for (const alert of lowStockAlerts) {
    eventBus.emit(EVENTS.LOW_STOCK_DETECTED, {
      ...alert,
      orderId: order.orderId,
      source: 'ORDER_PLACED'
    });
  }

  return res.status(201).json({
    success: true,
    message: 'Order placed successfully and inventory reserved',
    data: order,
    lowStockWarnings: lowStockAlerts
  });
}

async function getOrders(req, res) {
  const { status, customerId } = req.query;
  let orders = await readCollection(DATA_FILES.ORDERS);

  if (status) {
    const targetStatus = String(status).trim().toUpperCase();
    orders = orders.filter((order) => order.status.toUpperCase() === targetStatus);
  }

  if (customerId) {
    const targetCustomer = String(customerId).trim();
    orders = orders.filter((order) => order.customerId === targetCustomer);
  }

  orders.sort((a, b) => new Date(b.orderDate) - new Date(a.orderDate));

  return res.status(200).json({
    success: true,
    count: orders.length,
    data: orders
  });
}

async function getOrderById(req, res) {
  const { id } = req.params;
  const orders = await readCollection(DATA_FILES.ORDERS);
  const order = orders.find((o) => o.orderId === id);

  if (!order) {
    throw new AppError(`Order not found: ${id}`, 404);
  }

  return res.status(200).json({
    success: true,
    data: order
  });
}

async function getOrdersByCustomer(req, res) {
  const { customerId } = req.params;
  const [customers, orders] = await Promise.all([
    readCollection(DATA_FILES.CUSTOMERS),
    readCollection(DATA_FILES.ORDERS)
  ]);

  const customer = customers.find((c) => c.customerId === customerId);
  if (!customer) {
    throw new AppError(`Customer not found: ${customerId}`, 404);
  }

  const customerOrders = orders
    .filter((o) => o.customerId === customerId)
    .sort((a, b) => new Date(b.orderDate) - new Date(a.orderDate));

  return res.status(200).json({
    success: true,
    count: customerOrders.length,
    data: customerOrders
  });
}

async function cancelOrder(req, res) {
  const { id } = req.params;
  const reason = req.body && typeof req.body.reason === 'string' ? req.body.reason.trim() : null;

  const { cancelledOrder, restoredItems } = await withStoreLock(async () => {
    const [orders, products] = await Promise.all([
      readCollection(DATA_FILES.ORDERS),
      readCollection(DATA_FILES.PRODUCTS)
    ]);

    const orderIndex = orders.findIndex((o) => o.orderId === id);
    if (orderIndex === -1) {
      throw new AppError(`Order not found: ${id}`, 404);
    }

    const order = orders[orderIndex];

    if (order.status === ORDER_STATUS.CANCELLED) {
      throw new AppError(`Order ${id} is already cancelled and cannot be cancelled again`, 409);
    }

    if (!CANCELLABLE_ORDER_STATUSES.includes(order.status)) {
      throw new AppError(
        `Order ${id} with status ${order.status} is not eligible for cancellation. Eligible statuses: ${CANCELLABLE_ORDER_STATUSES.join(', ')}`,
        409
      );
    }

    const { updatedProducts, restoredItems: restored } = restoreStock(products, order.items);

    const updatedOrder = {
      ...order,
      status: ORDER_STATUS.CANCELLED,
      cancelledAt: new Date().toISOString(),
      ...(reason ? { cancellationReason: reason } : {})
    };

    orders[orderIndex] = updatedOrder;

    await Promise.all([
      writeCollection(DATA_FILES.PRODUCTS, updatedProducts),
      writeCollection(DATA_FILES.ORDERS, orders)
    ]);

    return { cancelledOrder: updatedOrder, restoredItems: restored };
  });

  const restoredUnits = restoredItems.reduce((sum, item) => sum + item.restoredQuantity, 0);

  eventBus.emit(EVENTS.ORDER_CANCELLED, {
    orderId: cancelledOrder.orderId,
    customerId: cancelledOrder.customerId,
    restoredUnits,
    restoredItems
  });

  return res.status(200).json({
    success: true,
    message: 'Order cancelled and stock restored successfully',
    data: cancelledOrder,
    restoredInventory: restoredItems
  });
}

module.exports = {
  placeOrder,
  getOrders,
  getOrderById,
  getOrdersByCustomer,
  cancelOrder
};
