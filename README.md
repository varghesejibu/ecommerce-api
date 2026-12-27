# E-Commerce Order and Inventory Management API

A Node.js & Express REST API for managing **Products**, **Customers**, **Shopping Carts**, **Orders**, and **Payments** (5 core business entities) with JSON file persistence, server-side pricing, strict inventory validation, simulated payment processing, and `EventEmitter` domain events.

## Tech Stack & Node.js Concepts

- **Runtime**: Node.js (CommonJS `require` / `module.exports`) & Express 4
- **Core Modules**: `fs`, `path`, `events`, `http`, `os`, `url`, `crypto`
- **Persistence**: Atomic JSON file storage (`./data/*.json`) with serialized async lock (`withStoreLock`) to avoid race conditions
- **Async Patterns**: `async/await`, `Promise.all`, and async callbacks (`fs.appendFile` audit logs)
- **Local Modules**:
  - `src/utils/pricing.js` — server-side currency rounding, line totals, order/cart totals, cent-precision amount matching
  - `src/utils/inventory.js` — duplicate item merging, stock validation, non-negative deduction, stock restoration, low-stock detection
  - `src/utils/fileStore.js` — atomic JSON persistence + async operation mutex
  - `src/utils/idGenerator.js` — unique entity IDs and payment transaction references
- **Middleware**: `express.json()`, custom `requestLogger` (uses `url` module + `logs/requests.log`), input validation (`validate.js`), 404 & centralized error handling (`errorHandler.js`)
- **EventEmitter Events** (`src/events/`):
  - `orderPlaced`
  - `paymentProcessed`
  - `orderCancelled`
  - `lowStockDetected` (triggered when stock ≤ `LOW_STOCK_THRESHOLD`, default `5`)

  All emitted events are logged to console and appended asynchronously to `logs/events.log`.

## Entities (5 Maximum)

| Entity | Key Attributes |
| --- | --- |
| **Product** | `productId`, `name`, `category`, `price`, `stockQuantity`, `status` |
| **Customer** | `customerId`, `name`, `email`, `phone`, `address` |
| **Cart** | `cartId`, `customerId`, `items` (`productId`, `name`, `quantity`, `unitPrice`, `lineTotal`), `totalAmount`, `updatedAt` |
| **Order** | `orderId`, `customerId`, `items`, `totalAmount`, `orderDate`, `status` |
| **Payment** | `paymentId`, `orderId`, `amount`, `method`, `paymentStatus`, `transactionReference` |

## Project Structure

```text
ecommerce-api/
├── data/                         # Persistent JSON collections
├── logs/                         # Request & EventEmitter audit logs
├── postman/
│   └── E-Commerce-Order-Inventory-API.postman_collection.json
├── scripts/
│   ├── seedData.js               # Initializes / resets sample data
│   └── verifyApi.js              # Automated end-to-end verification suite
├── src/
│   ├── config/constants.js       # Statuses, paths, thresholds, events
│   ├── controllers/              # Resource business logic
│   ├── events/                   # EventEmitter bus & listeners
│   ├── middleware/               # Logger, validation, error handling
│   ├── routes/                   # Express Routers per resource
│   ├── utils/                    # Pricing, inventory, fileStore, IDs, errors
│   ├── app.js                    # Express app assembly
│   └── server.js                 # http.createServer bootstrap
└── package.json
```

## Quick Start

```bash
npm install
npm run reset-data   # Seed sample products & customers
npm start            # Starts server at http://localhost:3000
```

Development auto-reload:

```bash
npm run dev
```

Automated end-to-end API verification (with server running or automatically spawned):

```bash
npm test
```

## REST API Endpoints

### Health
- `GET /api/health` — Service status & Node.js runtime info (`os`)

### Products (`/api/products`)
- `POST /api/products` — Create a product
- `GET /api/products` — List/search products (supports `?category=Electronics`, `?search=...`, `?status=`, `?minPrice=`, `?maxPrice=`, `?inStock=true`)
- `GET /api/products/:id` — Retrieve product by ID
- `PUT /api/products/:id` — Update product fields

### Customers (`/api/customers`)
- `POST /api/customers` — Register a customer (enforces unique email)
- `GET /api/customers` — List customers
- `GET /api/customers/:id` — Retrieve customer by ID

### Carts (`/api/carts`)
- `GET /api/carts/:customerId` — Get cart with live server-calculated prices & total
- `POST /api/carts/:customerId/items` — Add item to cart (increments if already present)
- `PUT /api/carts/:customerId/items/:productId` — Update item quantity
- `DELETE /api/carts/:customerId/items/:productId` — Remove item from cart
- `DELETE /api/carts/:customerId` — Clear customer cart

### Orders (`/api/orders`)
- `POST /api/orders` — Place order (from customer's cart when `items` is omitted, or from explicit `items` array). Validates stock atomically, ignores client totals/prices, deducts stock, emits `orderPlaced` (+ `lowStockDetected` if applicable)
- `GET /api/orders` — List orders (supports `?status=...` and `?customerId=...`)
- `GET /api/orders/customer/:customerId` — List all orders for a customer
- `GET /api/orders/:id` — Retrieve order by ID
- `PATCH /api/orders/:id/cancel` — Cancel an eligible order (`PENDING_PAYMENT`, `PAYMENT_FAILED`, `CONFIRMED`), restore stock, emit `orderCancelled`

### Payments (`/api/payments`)
- `POST /api/payments` — Process simulated payment (`method`: `CARD`, `UPI`, `NET_BANKING`, `WALLET`, `COD`). Set `"simulateFailure": true` or `"outcome": "FAILED"` to simulate failure (returns HTTP `402` and sets order status to `PAYMENT_FAILED`). Successful payment returns HTTP `201` and sets order status to `CONFIRMED`.
- `GET /api/payments` — List payments (supports `?status=SUCCESS|FAILED`)
- `GET /api/payments/order/:orderId` — List all payment attempts for an order

## Business Rules Enforced

1. Product price must be strictly positive (`> 0`).
2. Cart and order item quantities must be positive integers (`> 0`).
3. Server always calculates unit prices, line totals, and cart/order totals; client-supplied totals are ignored.
4. Order placement merges duplicate `productId` entries and validates stock for **all** items before deducting.
5. Stock quantity can never become negative (`409 Conflict` if insufficient stock).
6. Payment amount must strictly match `order.totalAmount` (cent precision).
7. Failed payments return `402`, keep `paymentStatus: "FAILED"`, set order status to `PAYMENT_FAILED`, and are never treated as successful.
8. Cancelled orders cannot be cancelled again (`409 Conflict`); shipped/delivered orders cannot be cancelled.

## Postman Collection

Import `postman/E-Commerce-Order-Inventory-API.postman_collection.json` into Postman.
Run the folders/requests in sequence using Postman's **Collection Runner** — collection variables (`productId`, `customerId`, `orderId`, etc.) are captured automatically and every acceptance test includes `pm.test(...)` assertions:

1. Health check
2. Create products & customer + search/update products
3. Add items to cart, tamper with client-supplied total (verify server ignores it), update/remove items
4. Place order from cart & verify stock deduction + cart cleared + `lowStockDetected` warning
5. Attempt to order more units than available (`409 Conflict`, stock unchanged)
6. Simulate payment mismatch (`400`) & failed payment (`402`, order = `PAYMENT_FAILED`)
7. Cancel eligible order (`200`, stock restored) & attempt duplicate cancellation (`409`)
8. Place second order & simulate successful payment (`201`, order = `CONFIRMED`)
9. Query orders by customer & status, retrieve payments by order
