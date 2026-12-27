const { DATA_FILES } = require('../src/config/constants');
const { ensureDataFiles, writeCollection } = require('../src/utils/fileStore');

const seedProducts = [
  {
    productId: 'PRD-1001',
    name: 'Wireless Noise-Cancelling Headphones',
    category: 'Electronics',
    price: 149.99,
    stockQuantity: 15,
    status: 'ACTIVE'
  },
  {
    productId: 'PRD-1002',
    name: 'Mechanical Gaming Keyboard',
    category: 'Electronics',
    price: 89.5,
    stockQuantity: 6,
    status: 'ACTIVE'
  },
  {
    productId: 'PRD-1003',
    name: 'Ergonomic Office Chair',
    category: 'Furniture',
    price: 249.0,
    stockQuantity: 8,
    status: 'ACTIVE'
  },
  {
    productId: 'PRD-1004',
    name: 'Stainless Steel Water Bottle',
    category: 'Accessories',
    price: 24.99,
    stockQuantity: 40,
    status: 'ACTIVE'
  },
  {
    productId: 'PRD-1005',
    name: 'USB-C Multiport Hub',
    category: 'Electronics',
    price: 39.99,
    stockQuantity: 4,
    status: 'ACTIVE'
  }
];

const seedCustomers = [
  {
    customerId: 'CUS-1001',
    name: 'Aarav Mehta',
    email: 'aarav.mehta@example.com',
    phone: '+91-9876543210',
    address: '42 MG Road, Bengaluru, Karnataka 560001'
  },
  {
    customerId: 'CUS-1002',
    name: 'Priya Sharma',
    email: 'priya.sharma@example.com',
    phone: '+91-9123456789',
    address: '18 Park Street, Kolkata, West Bengal 700016'
  }
];

async function seed() {
  await ensureDataFiles();
  await Promise.all([
    writeCollection(DATA_FILES.PRODUCTS, seedProducts),
    writeCollection(DATA_FILES.CUSTOMERS, seedCustomers),
    writeCollection(DATA_FILES.CARTS, []),
    writeCollection(DATA_FILES.ORDERS, []),
    writeCollection(DATA_FILES.PAYMENTS, [])
  ]);

  console.log('Seed data initialized successfully in ./data/');
  console.log(`- Products : ${seedProducts.length}`);
  console.log(`- Customers: ${seedCustomers.length}`);
  console.log('- Carts, Orders, Payments: reset to empty arrays');
}

seed().catch((err) => {
  console.error('Failed to seed data:', err);
  process.exit(1);
});
