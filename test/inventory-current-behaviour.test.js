const test = require('node:test');
const assert = require('node:assert/strict');

const inventory = require('../lib/inventory');
const orders = require('../lib/orders');

test('inventory accepts an order for exactly the sellable quantity', () => {
  const products = [{ id: 1, name: 'Ghee', stock: 1, reserved: 0 }];

  const result = inventory.check(products, [{ id: 1, qty: 1 }]);

  assert.equal(result.ok, true);
});

test('cancelling an order restores deducted physical stock', () => {
  const db = {
    products: [{ id: 1, stock: 3, reserved: 0 }],
    orders: [{
      id: 1007,
      status: 'pending',
      paymentMode: 'cash',
      items: [{ id: 1, qty: 2 }]
    }]
  };

  const result = orders.cancel(db, 1007, 'test cancellation');

  assert.equal(result.ok, true);
  assert.equal(result.order.status, 'cancelled');
  assert.equal(db.products[0].stock, 5);
  assert.equal(db.products[0].reserved, 0);
});
