const fs = require('fs');
const path = require('path');
const eventBus = require('./eventBus');
const { EVENTS, LOGS_DIR } = require('../config/constants');

const EVENTS_LOG_FILE = path.join(LOGS_DIR, 'events.log');
let listenersRegistered = false;

/**
 * Writes event audit records asynchronously using a classic Node.js callback.
 */
function appendEventLog(eventName, payload) {
  const entry = JSON.stringify({
    timestamp: new Date().toISOString(),
    event: eventName,
    payload
  });

  fs.mkdir(LOGS_DIR, { recursive: true }, (dirErr) => {
    if (dirErr) {
      console.error('[EventLog] Failed to ensure logs directory:', dirErr.message);
      return;
    }

    fs.appendFile(EVENTS_LOG_FILE, `${entry}\n`, 'utf8', (writeErr) => {
      if (writeErr) {
        console.error('[EventLog] Failed to write event log:', writeErr.message);
      }
    });
  });
}

function registerEventListeners() {
  if (listenersRegistered) {
    return;
  }
  listenersRegistered = true;

  eventBus.on(EVENTS.ORDER_PLACED, (payload) => {
    console.log(
      `[EVENT:${EVENTS.ORDER_PLACED}] orderId=${payload.orderId} customerId=${payload.customerId} total=${payload.totalAmount} items=${payload.itemCount}`
    );
    appendEventLog(EVENTS.ORDER_PLACED, payload);
  });

  eventBus.on(EVENTS.PAYMENT_PROCESSED, (payload) => {
    console.log(
      `[EVENT:${EVENTS.PAYMENT_PROCESSED}] paymentId=${payload.paymentId} orderId=${payload.orderId} status=${payload.paymentStatus} amount=${payload.amount} ref=${payload.transactionReference}`
    );
    appendEventLog(EVENTS.PAYMENT_PROCESSED, payload);
  });

  eventBus.on(EVENTS.ORDER_CANCELLED, (payload) => {
    console.log(
      `[EVENT:${EVENTS.ORDER_CANCELLED}] orderId=${payload.orderId} customerId=${payload.customerId} restoredUnits=${payload.restoredUnits}`
    );
    appendEventLog(EVENTS.ORDER_CANCELLED, payload);
  });

  eventBus.on(EVENTS.LOW_STOCK_DETECTED, (payload) => {
    console.warn(
      `[EVENT:${EVENTS.LOW_STOCK_DETECTED}] productId=${payload.productId} name="${payload.name}" remainingStock=${payload.remainingStock} threshold=${payload.threshold}`
    );
    appendEventLog(EVENTS.LOW_STOCK_DETECTED, payload);
  });
}

module.exports = { registerEventListeners };
