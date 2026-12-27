const crypto = require('crypto');

function generateId(prefix) {
  const shortHex = crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
  return `${prefix}-${shortHex}`;
}

function generateTransactionReference() {
  const timestamp = Date.now().toString(36).toUpperCase();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `TXN-${timestamp}-${suffix}`;
}

module.exports = {
  generateId,
  generateTransactionReference
};
