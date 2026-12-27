const EventEmitter = require('events');

class EcommerceEventBus extends EventEmitter {}

const eventBus = new EcommerceEventBus();

module.exports = eventBus;
