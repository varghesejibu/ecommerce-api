const {
  DATA_FILES,
  ORDER_STATUS,
  PAYMENT_STATUS,
  EVENTS
} = require('../config/constants');
const { readCollection, writeCollection, withStoreLock } = require('../utils/fileStore');
const { generateId, generateTransactionReference } = require('../utils/idGenerator');
const { roundCurrency, amountsMatch } = require('../utils/pricing');
const AppError = require('../utils/appError');
const eventBus = require('../events/eventBus');

async function processPayment(req, res) {
  const { orderId, amount, method, simulateFailure = false, outcome, failureReason } = req.body;
  const trimmedOrderId = orderId.trim();
  const normalizedMethod = method.trim().toUpperCase();
  const shouldFail =
    simulateFailure === true || (outcome && String(outcome).trim().toUpperCase() === 'FAILED');

  const { payment, updatedOrder } = await withStoreLock(async () => {
    const [orders, payments] = await Promise.all([
      readCollection(DATA_FILES.ORDERS),
      readCollection(DATA_FILES.PAYMENTS)
    ]);

    const orderIndex = orders.findIndex((o) => o.orderId === trimmedOrderId);
    if (orderIndex === -1) {
      throw new AppError(`Order not found: ${trimmedOrderId}`, 404);
    }

    const order = orders[orderIndex];

    if (order.status === ORDER_STATUS.CANCELLED) {
      throw new AppError(`Cannot process payment for cancelled order: ${trimmedOrderId}`, 409);
    }

    if (
      order.status === ORDER_STATUS.CONFIRMED ||
      order.status === ORDER_STATUS.SHIPPED ||
      order.status === ORDER_STATUS.DELIVERED
    ) {
      throw new AppError(`Order ${trimmedOrderId} has already been paid`, 409);
    }

    if (!amountsMatch(order.totalAmount, amount)) {
      throw new AppError(
        `Payment amount (${roundCurrency(amount)}) must exactly match the order total (${order.totalAmount})`,
        400,
        {
          orderId: order.orderId,
          expectedAmount: order.totalAmount,
          receivedAmount: roundCurrency(amount)
        }
      );
    }

    const paymentRecord = {
      paymentId: generateId('PAY'),
      orderId: order.orderId,
      amount: roundCurrency(order.totalAmount),
      method: normalizedMethod,
      paymentStatus: shouldFail ? PAYMENT_STATUS.FAILED : PAYMENT_STATUS.SUCCESS,
      transactionReference: generateTransactionReference(),
      processedAt: new Date().toISOString(),
      ...(shouldFail
        ? {
            failureReason:
              typeof failureReason === 'string' && failureReason.trim()
                ? failureReason.trim()
                : 'Simulated payment failure'
          }
        : {})
    };

    const nextOrder = {
      ...order,
      status: shouldFail ? ORDER_STATUS.PAYMENT_FAILED : ORDER_STATUS.CONFIRMED,
      lastPaymentId: paymentRecord.paymentId,
      ...(shouldFail ? {} : { paidAt: paymentRecord.processedAt })
    };

    payments.push(paymentRecord);
    orders[orderIndex] = nextOrder;

    await Promise.all([
      writeCollection(DATA_FILES.PAYMENTS, payments),
      writeCollection(DATA_FILES.ORDERS, orders)
    ]);

    return { payment: paymentRecord, updatedOrder: nextOrder };
  });

  eventBus.emit(EVENTS.PAYMENT_PROCESSED, {
    paymentId: payment.paymentId,
    orderId: payment.orderId,
    amount: payment.amount,
    method: payment.method,
    paymentStatus: payment.paymentStatus,
    transactionReference: payment.transactionReference
  });

  if (payment.paymentStatus === PAYMENT_STATUS.FAILED) {
    return res.status(402).json({
      success: false,
      message: 'Payment failed. Order was not confirmed.',
      data: payment,
      orderStatus: updatedOrder.status
    });
  }

  return res.status(201).json({
    success: true,
    message: 'Payment processed successfully and order confirmed',
    data: payment,
    orderStatus: updatedOrder.status
  });
}

async function getPayments(req, res) {
  const { status } = req.query;
  let payments = await readCollection(DATA_FILES.PAYMENTS);

  if (status) {
    const targetStatus = String(status).trim().toUpperCase();
    payments = payments.filter((p) => p.paymentStatus.toUpperCase() === targetStatus);
  }

  return res.status(200).json({
    success: true,
    count: payments.length,
    data: payments
  });
}

async function getPaymentsByOrder(req, res) {
  const { orderId } = req.params;
  const [orders, payments] = await Promise.all([
    readCollection(DATA_FILES.ORDERS),
    readCollection(DATA_FILES.PAYMENTS)
  ]);

  const order = orders.find((o) => o.orderId === orderId);
  if (!order) {
    throw new AppError(`Order not found: ${orderId}`, 404);
  }

  const orderPayments = payments.filter((p) => p.orderId === orderId);

  return res.status(200).json({
    success: true,
    count: orderPayments.length,
    data: orderPayments
  });
}

module.exports = {
  processPayment,
  getPayments,
  getPaymentsByOrder
};
