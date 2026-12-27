const { PRODUCT_STATUS, LOW_STOCK_THRESHOLD } = require('../config/constants');
const AppError = require('./appError');

/**
 * Aggregates duplicate productId entries in a single request so stock
 * validation cannot be bypassed by splitting quantities across line items.
 */
function normalizeAndMergeItems(items) {
  const merged = new Map();

  for (const item of items) {
    const productId = String(item.productId).trim();
    const quantity = Number(item.quantity);
    const existing = merged.get(productId) || 0;
    merged.set(productId, existing + quantity);
  }

  return Array.from(merged.entries()).map(([productId, quantity]) => ({
    productId,
    quantity
  }));
}

/**
 * Derives product availability status from stockQuantity while preserving
 * explicit INACTIVE status set by administrators.
 */
function deriveProductStatus(stockQuantity, currentStatus = PRODUCT_STATUS.ACTIVE) {
  if (currentStatus === PRODUCT_STATUS.INACTIVE) {
    return PRODUCT_STATUS.INACTIVE;
  }
  return stockQuantity > 0 ? PRODUCT_STATUS.ACTIVE : PRODUCT_STATUS.OUT_OF_STOCK;
}

/**
 * Validates that every requested item exists, is active, and has enough stock.
 * Throws a 400/404/409 AppError listing all inventory issues found.
 */
function validateStockForItems(items, products) {
  const productMap = new Map(products.map((p) => [p.productId, p]));
  const issues = [];

  for (const item of items) {
    const product = productMap.get(item.productId);
    if (!product) {
      issues.push({
        productId: item.productId,
        reason: 'PRODUCT_NOT_FOUND',
        message: `Product ${item.productId} does not exist`
      });
      continue;
    }

    if (product.status === PRODUCT_STATUS.INACTIVE) {
      issues.push({
        productId: product.productId,
        name: product.name,
        reason: 'PRODUCT_INACTIVE',
        message: `Product ${product.name} (${product.productId}) is inactive and unavailable for purchase`
      });
      continue;
    }

    if (item.quantity > product.stockQuantity) {
      issues.push({
        productId: product.productId,
        name: product.name,
        requestedQuantity: item.quantity,
        availableStock: product.stockQuantity,
        reason: 'INSUFFICIENT_STOCK',
        message: `Insufficient stock for ${product.name} (${product.productId}): requested ${item.quantity}, available ${product.stockQuantity}`
      });
    }
  }

  if (issues.length > 0) {
    const hasOnlyNotFound = issues.every((i) => i.reason === 'PRODUCT_NOT_FOUND');
    throw new AppError(
      'Order failed inventory validation',
      hasOnlyNotFound ? 404 : 409,
      { issues }
    );
  }
}

/**
 * Deducts ordered quantities from products without allowing negative stock.
 * Returns updated product records and any low-stock alerts triggered.
 */
function deductStock(products, items, threshold = LOW_STOCK_THRESHOLD) {
  const qtyByProductId = new Map(items.map((item) => [item.productId, Number(item.quantity)]));
  const lowStockAlerts = [];

  const updatedProducts = products.map((product) => {
    const deductQty = qtyByProductId.get(product.productId);
    if (!deductQty) {
      return product;
    }

    const nextStock = product.stockQuantity - deductQty;
    if (nextStock < 0) {
      throw new AppError(
        `Stock cannot become negative for product ${product.productId}`,
        409
      );
    }

    const nextStatus = deriveProductStatus(nextStock, product.status);
    const updatedProduct = {
      ...product,
      stockQuantity: nextStock,
      status: nextStatus
    };

    if (nextStock <= threshold) {
      lowStockAlerts.push({
        productId: updatedProduct.productId,
        name: updatedProduct.name,
        remainingStock: nextStock,
        threshold,
        status: nextStatus
      });
    }

    return updatedProduct;
  });

  return { updatedProducts, lowStockAlerts };
}

/**
 * Restores stock quantities for cancelled order items.
 */
function restoreStock(products, items) {
  const qtyByProductId = new Map(items.map((item) => [item.productId, Number(item.quantity)]));
  const restoredItems = [];

  const updatedProducts = products.map((product) => {
    const restoreQty = qtyByProductId.get(product.productId);
    if (!restoreQty) {
      return product;
    }

    const previousStock = product.stockQuantity;
    const nextStock = previousStock + restoreQty;
    const nextStatus = deriveProductStatus(nextStock, product.status);

    restoredItems.push({
      productId: product.productId,
      name: product.name,
      restoredQuantity: restoreQty,
      previousStock,
      newStock: nextStock
    });

    return {
      ...product,
      stockQuantity: nextStock,
      status: nextStatus
    };
  });

  return { updatedProducts, restoredItems };
}

function isLowStock(stockQuantity, threshold = LOW_STOCK_THRESHOLD) {
  return Number(stockQuantity) <= threshold;
}

module.exports = {
  normalizeAndMergeItems,
  deriveProductStatus,
  validateStockForItems,
  deductStock,
  restoreStock,
  isLowStock
};
