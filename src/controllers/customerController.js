const { DATA_FILES } = require('../config/constants');
const { readCollection, writeCollection, withStoreLock } = require('../utils/fileStore');
const { generateId } = require('../utils/idGenerator');
const AppError = require('../utils/appError');

async function createCustomer(req, res) {
  const { name, email, phone, address } = req.body;
  const normalizedEmail = email.trim().toLowerCase();

  const newCustomer = await withStoreLock(async () => {
    const customers = await readCollection(DATA_FILES.CUSTOMERS);
    const duplicate = customers.find((c) => c.email.toLowerCase() === normalizedEmail);

    if (duplicate) {
      throw new AppError(`A customer with email ${normalizedEmail} already exists`, 409);
    }

    const customer = {
      customerId: generateId('CUS'),
      name: name.trim(),
      email: normalizedEmail,
      phone: phone.trim(),
      address: address.trim()
    };

    customers.push(customer);
    await writeCollection(DATA_FILES.CUSTOMERS, customers);
    return customer;
  });

  return res.status(201).json({
    success: true,
    message: 'Customer registered successfully',
    data: newCustomer
  });
}

async function getCustomers(req, res) {
  const customers = await readCollection(DATA_FILES.CUSTOMERS);
  return res.status(200).json({
    success: true,
    count: customers.length,
    data: customers
  });
}

async function getCustomerById(req, res) {
  const { id } = req.params;
  const customers = await readCollection(DATA_FILES.CUSTOMERS);
  const customer = customers.find((c) => c.customerId === id);

  if (!customer) {
    throw new AppError(`Customer not found: ${id}`, 404);
  }

  return res.status(200).json({
    success: true,
    data: customer
  });
}

module.exports = {
  createCustomer,
  getCustomers,
  getCustomerById
};
