const { DATA_FILES, PRODUCT_STATUS } = require('../config/constants');
const { readCollection, writeCollection, withStoreLock } = require('../utils/fileStore');
const { generateId } = require('../utils/idGenerator');
const { buildPricedItems } = require('../utils/pricing');
const AppError = require('../utils/appError');

function recalculateCartSnapshot(cart, products) {
  if (!cart.items || cart.items.length === 0) {
    return {
      ...cart,
      items: [],
      totalAmount: 0
    };
  }

  const productMap = new Map(products.map((p) => [p.productId, p]));
  const availableRawItems = cart.items.filter((item) => productMap.has(item.productId));
  const { items, totalAmount } = buildPricedItems(availableRawItems, products);

  return {
    ...cart,
    items,
    totalAmount
  };
}

async function getCart(req, res) {
  const { customerId } = req.params;
  const [customers, carts, products] = await Promise.all([
    readCollection(DATA_FILES.CUSTOMERS),
    readCollection(DATA_FILES.CARTS),
    readCollection(DATA_FILES.PRODUCTS)
  ]);

  const customer = customers.find((c) => c.customerId === customerId);
  if (!customer) {
    throw new AppError(`Customer not found: ${customerId}`, 404);
  }

  const cart = carts.find((c) => c.customerId === customerId);
  if (!cart) {
    return res.status(200).json({
      success: true,
      data: {
        cartId: null,
        customerId,
        items: [],
        totalAmount: 0,
        updatedAt: null
      }
    });
  }

  // Always recalculate totals on the server using latest catalog prices.
  const recalculated = recalculateCartSnapshot(cart, products);

  return res.status(200).json({
    success: true,
    data: recalculated
  });
}

async function addItemToCart(req, res) {
  const { customerId } = req.params;
  const { productId, quantity } = req.body;
  const trimmedProductId = productId.trim();

  const { cart, isNewItem } = await withStoreLock(async () => {
    const [customers, products, carts] = await Promise.all([
      readCollection(DATA_FILES.CUSTOMERS),
      readCollection(DATA_FILES.PRODUCTS),
      readCollection(DATA_FILES.CARTS)
    ]);

    const customer = customers.find((c) => c.customerId === customerId);
    if (!customer) {
      throw new AppError(`Customer not found: ${customerId}`, 404);
    }

    const product = products.find((p) => p.productId === trimmedProductId);
    if (!product) {
      throw new AppError(`Product not found: ${trimmedProductId}`, 404);
    }

    if (product.status === PRODUCT_STATUS.INACTIVE) {
      throw new AppError(`Product ${product.name} is inactive and cannot be added to cart`, 409);
    }

    let cartIndex = carts.findIndex((c) => c.customerId === customerId);
    let activeCart;
    if (cartIndex === -1) {
      activeCart = {
        cartId: generateId('CRT'),
        customerId,
        items: [],
        totalAmount: 0,
        updatedAt: new Date().toISOString()
      };
      carts.push(activeCart);
      cartIndex = carts.length - 1;
    } else {
      activeCart = carts[cartIndex];
    }

    const existingItemIndex = activeCart.items.findIndex(
      (item) => item.productId === trimmedProductId
    );
    const existingQty = existingItemIndex >= 0 ? activeCart.items[existingItemIndex].quantity : 0;
    const nextQty = existingQty + quantity;

    if (nextQty > product.stockQuantity) {
      throw new AppError(
        `Insufficient stock for ${product.name}: requested total ${nextQty}, available ${product.stockQuantity}`,
        409,
        {
          productId: product.productId,
          requestedQuantity: nextQty,
          availableStock: product.stockQuantity
        }
      );
    }

    const rawItems = activeCart.items.map((item) => ({
      productId: item.productId,
      quantity: item.quantity
    }));

    if (existingItemIndex >= 0) {
      rawItems[existingItemIndex].quantity = nextQty;
    } else {
      rawItems.push({ productId: trimmedProductId, quantity: nextQty });
    }

    // Server computes authoritative unitPrice, lineTotal, and totalAmount.
    const { items, totalAmount } = buildPricedItems(rawItems, products);

    const updatedCart = {
      ...activeCart,
      items,
      totalAmount,
      updatedAt: new Date().toISOString()
    };

    carts[cartIndex] = updatedCart;
    await writeCollection(DATA_FILES.CARTS, carts);

    return { cart: updatedCart, isNewItem: existingItemIndex === -1 };
  });

  return res.status(isNewItem ? 201 : 200).json({
    success: true,
    message: isNewItem ? 'Item added to cart' : 'Cart item quantity updated',
    data: cart
  });
}

async function updateCartItem(req, res) {
  const { customerId, productId } = req.params;
  const { quantity } = req.body;

  const updatedCart = await withStoreLock(async () => {
    const [customers, products, carts] = await Promise.all([
      readCollection(DATA_FILES.CUSTOMERS),
      readCollection(DATA_FILES.PRODUCTS),
      readCollection(DATA_FILES.CARTS)
    ]);

    const customer = customers.find((c) => c.customerId === customerId);
    if (!customer) {
      throw new AppError(`Customer not found: ${customerId}`, 404);
    }

    const cartIndex = carts.findIndex((c) => c.customerId === customerId);
    if (cartIndex === -1) {
      throw new AppError(`Cart not found for customer: ${customerId}`, 404);
    }

    const activeCart = carts[cartIndex];
    const itemIndex = activeCart.items.findIndex((item) => item.productId === productId);
    if (itemIndex === -1) {
      throw new AppError(`Product ${productId} is not in customer ${customerId}'s cart`, 404);
    }

    const product = products.find((p) => p.productId === productId);
    if (!product) {
      throw new AppError(`Product not found: ${productId}`, 404);
    }

    if (product.status === PRODUCT_STATUS.INACTIVE) {
      throw new AppError(`Product ${product.name} is inactive and unavailable`, 409);
    }

    if (quantity > product.stockQuantity) {
      throw new AppError(
        `Insufficient stock for ${product.name}: requested ${quantity}, available ${product.stockQuantity}`,
        409,
        {
          productId: product.productId,
          requestedQuantity: quantity,
          availableStock: product.stockQuantity
        }
      );
    }

    const rawItems = activeCart.items.map((item, idx) => ({
      productId: item.productId,
      quantity: idx === itemIndex ? quantity : item.quantity
    }));

    const { items, totalAmount } = buildPricedItems(rawItems, products);
    const nextCart = {
      ...activeCart,
      items,
      totalAmount,
      updatedAt: new Date().toISOString()
    };

    carts[cartIndex] = nextCart;
    await writeCollection(DATA_FILES.CARTS, carts);
    return nextCart;
  });

  return res.status(200).json({
    success: true,
    message: 'Cart item quantity updated',
    data: updatedCart
  });
}

async function removeCartItem(req, res) {
  const { customerId, productId } = req.params;

  const updatedCart = await withStoreLock(async () => {
    const [products, carts] = await Promise.all([
      readCollection(DATA_FILES.PRODUCTS),
      readCollection(DATA_FILES.CARTS)
    ]);

    const cartIndex = carts.findIndex((c) => c.customerId === customerId);
    if (cartIndex === -1) {
      throw new AppError(`Cart not found for customer: ${customerId}`, 404);
    }

    const activeCart = carts[cartIndex];
    const remainingRawItems = activeCart.items
      .filter((item) => item.productId !== productId)
      .map((item) => ({ productId: item.productId, quantity: item.quantity }));

    if (remainingRawItems.length === activeCart.items.length) {
      throw new AppError(`Product ${productId} is not in customer ${customerId}'s cart`, 404);
    }

    const { items, totalAmount } =
      remainingRawItems.length > 0
        ? buildPricedItems(remainingRawItems, products)
        : { items: [], totalAmount: 0 };

    const nextCart = {
      ...activeCart,
      items,
      totalAmount,
      updatedAt: new Date().toISOString()
    };

    carts[cartIndex] = nextCart;
    await writeCollection(DATA_FILES.CARTS, carts);
    return nextCart;
  });

  return res.status(200).json({
    success: true,
    message: 'Item removed from cart',
    data: updatedCart
  });
}

async function clearCart(req, res) {
  const { customerId } = req.params;

  const clearedCart = await withStoreLock(async () => {
    const [customers, carts] = await Promise.all([
      readCollection(DATA_FILES.CUSTOMERS),
      readCollection(DATA_FILES.CARTS)
    ]);

    const customer = customers.find((c) => c.customerId === customerId);
    if (!customer) {
      throw new AppError(`Customer not found: ${customerId}`, 404);
    }

    const cartIndex = carts.findIndex((c) => c.customerId === customerId);
    if (cartIndex === -1) {
      return {
        cartId: null,
        customerId,
        items: [],
        totalAmount: 0,
        updatedAt: new Date().toISOString()
      };
    }

    const nextCart = {
      ...carts[cartIndex],
      items: [],
      totalAmount: 0,
      updatedAt: new Date().toISOString()
    };

    carts[cartIndex] = nextCart;
    await writeCollection(DATA_FILES.CARTS, carts);
    return nextCart;
  });

  return res.status(200).json({
    success: true,
    message: 'Cart cleared',
    data: clearedCart
  });
}

module.exports = {
  getCart,
  addItemToCart,
  updateCartItem,
  removeCartItem,
  clearCart
};
