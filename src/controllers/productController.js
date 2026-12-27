const { DATA_FILES, PRODUCT_STATUS, EVENTS, LOW_STOCK_THRESHOLD } = require('../config/constants');
const { readCollection, writeCollection, withStoreLock } = require('../utils/fileStore');
const { generateId } = require('../utils/idGenerator');
const { roundCurrency } = require('../utils/pricing');
const { deriveProductStatus, isLowStock } = require('../utils/inventory');
const AppError = require('../utils/appError');
const eventBus = require('../events/eventBus');

async function createProduct(req, res) {
  const { name, category, price, stockQuantity, status } = req.body;

  const newProduct = await withStoreLock(async () => {
    const products = await readCollection(DATA_FILES.PRODUCTS);
    const requestedStatus = status ? String(status).trim().toUpperCase() : PRODUCT_STATUS.ACTIVE;

    const product = {
      productId: generateId('PRD'),
      name: name.trim(),
      category: category.trim(),
      price: roundCurrency(price),
      stockQuantity,
      status: deriveProductStatus(stockQuantity, requestedStatus)
    };

    products.push(product);
    await writeCollection(DATA_FILES.PRODUCTS, products);
    return product;
  });

  if (isLowStock(newProduct.stockQuantity)) {
    eventBus.emit(EVENTS.LOW_STOCK_DETECTED, {
      productId: newProduct.productId,
      name: newProduct.name,
      remainingStock: newProduct.stockQuantity,
      threshold: LOW_STOCK_THRESHOLD,
      status: newProduct.status,
      source: 'PRODUCT_CREATED'
    });
  }

  return res.status(201).json({
    success: true,
    message: 'Product created successfully',
    data: newProduct
  });
}

async function getProducts(req, res) {
  const { category, search, q, status, minPrice, maxPrice, inStock } = req.query;
  let products = await readCollection(DATA_FILES.PRODUCTS);

  if (category) {
    const targetCategory = String(category).trim().toLowerCase();
    products = products.filter((p) => p.category.toLowerCase() === targetCategory);
  }

  const keyword = search || q;
  if (keyword) {
    const term = String(keyword).trim().toLowerCase();
    products = products.filter(
      (p) =>
        p.name.toLowerCase().includes(term) ||
        p.category.toLowerCase().includes(term) ||
        p.productId.toLowerCase().includes(term)
    );
  }

  if (status) {
    const targetStatus = String(status).trim().toUpperCase();
    products = products.filter((p) => p.status.toUpperCase() === targetStatus);
  }

  if (minPrice !== undefined) {
    const min = Number(minPrice);
    if (!Number.isFinite(min)) {
      throw new AppError('minPrice must be a valid number', 400);
    }
    products = products.filter((p) => p.price >= min);
  }

  if (maxPrice !== undefined) {
    const max = Number(maxPrice);
    if (!Number.isFinite(max)) {
      throw new AppError('maxPrice must be a valid number', 400);
    }
    products = products.filter((p) => p.price <= max);
  }

  if (inStock !== undefined) {
    const wantInStock = String(inStock).toLowerCase() === 'true';
    products = products.filter((p) => (wantInStock ? p.stockQuantity > 0 : p.stockQuantity === 0));
  }

  return res.status(200).json({
    success: true,
    count: products.length,
    data: products
  });
}

async function getProductById(req, res) {
  const { id } = req.params;
  const products = await readCollection(DATA_FILES.PRODUCTS);
  const product = products.find((p) => p.productId === id);

  if (!product) {
    throw new AppError(`Product not found: ${id}`, 404);
  }

  return res.status(200).json({
    success: true,
    data: product
  });
}

async function updateProduct(req, res) {
  const { id } = req.params;
  const { name, category, price, stockQuantity, status } = req.body;

  const updatedProduct = await withStoreLock(async () => {
    const products = await readCollection(DATA_FILES.PRODUCTS);
    const index = products.findIndex((p) => p.productId === id);

    if (index === -1) {
      throw new AppError(`Product not found: ${id}`, 404);
    }

    const existing = products[index];
    const nextStock = stockQuantity !== undefined ? stockQuantity : existing.stockQuantity;
    const requestedStatus =
      status !== undefined ? String(status).trim().toUpperCase() : existing.status;

    const updated = {
      ...existing,
      name: name !== undefined ? name.trim() : existing.name,
      category: category !== undefined ? category.trim() : existing.category,
      price: price !== undefined ? roundCurrency(price) : existing.price,
      stockQuantity: nextStock,
      status: deriveProductStatus(nextStock, requestedStatus)
    };

    products[index] = updated;
    await writeCollection(DATA_FILES.PRODUCTS, products);
    return updated;
  });

  if (stockQuantity !== undefined && isLowStock(updatedProduct.stockQuantity)) {
    eventBus.emit(EVENTS.LOW_STOCK_DETECTED, {
      productId: updatedProduct.productId,
      name: updatedProduct.name,
      remainingStock: updatedProduct.stockQuantity,
      threshold: LOW_STOCK_THRESHOLD,
      status: updatedProduct.status,
      source: 'PRODUCT_UPDATED'
    });
  }

  return res.status(200).json({
    success: true,
    message: 'Product updated successfully',
    data: updatedProduct
  });
}

module.exports = {
  createProduct,
  getProducts,
  getProductById,
  updateProduct
};
