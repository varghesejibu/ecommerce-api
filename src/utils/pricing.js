/**
 * Server-side pricing calculation module.
 * Always computes prices and totals from authoritative product records,
 * never trusting client-supplied amounts.
 */

function roundCurrency(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function toCents(value) {
  return Math.round(Number(value) * 100);
}

function calculateLineTotal(unitPrice, quantity) {
  return roundCurrency(Number(unitPrice) * Number(quantity));
}

function calculateItemsTotal(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return 0;
  }
  const sum = items.reduce((acc, item) => acc + Number(item.lineTotal), 0);
  return roundCurrency(sum);
}

/**
 * Rebuilds priced line items using the current product catalog.
 * Ignores any unitPrice, lineTotal, or totalAmount supplied by clients.
 */
function buildPricedItems(rawItems, products) {
  const productMap = new Map(products.map((p) => [p.productId, p]));

  const pricedItems = rawItems.map((item) => {
    const product = productMap.get(item.productId);
    if (!product) {
      throw new Error(`Product not found during pricing calculation: ${item.productId}`);
    }
    const unitPrice = roundCurrency(product.price);
    const quantity = Number(item.quantity);
    const lineTotal = calculateLineTotal(unitPrice, quantity);

    return {
      productId: product.productId,
      name: product.name,
      quantity,
      unitPrice,
      lineTotal
    };
  });

  return {
    items: pricedItems,
    totalAmount: calculateItemsTotal(pricedItems)
  };
}

/**
 * Compares expected and actual monetary amounts at cent precision.
 */
function amountsMatch(expectedAmount, actualAmount) {
  if (!Number.isFinite(Number(expectedAmount)) || !Number.isFinite(Number(actualAmount))) {
    return false;
  }
  return toCents(expectedAmount) === toCents(actualAmount);
}

module.exports = {
  roundCurrency,
  toCents,
  calculateLineTotal,
  calculateItemsTotal,
  buildPricedItems,
  amountsMatch
};
