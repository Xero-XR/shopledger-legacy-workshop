const test = require('node:test');
const assert = require('node:assert/strict');

const store = require('../lib/store');
const ledger = require('../lib/ledger');
const pricing = require('../lib/pricing');
const orderRouter = require('../routes/orders');
const reportRouter = require('../routes/reports');
const customerRouter = require('../routes/customers');

function routeHandler(router, method, path) {
  const layer = router.stack.find(item => item.route && item.route.path === path && item.route.methods[method]);
  assert.ok(layer, `missing ${method.toUpperCase()} ${path} route`);
  return layer.route.stack[0].handle;
}

function invoke(handler, body, params = {}) {
  const response = {
    statusCode: 200,
    payload: null,
    status(code) { this.statusCode = code; return this; },
    json(value) { this.payload = value; return this; },
    sendStatus(code) { this.statusCode = code; return this; }
  };
  handler({ body, params, query: {} }, response);
  return response;
}

function withMemoryStore(t, db) {
  const originals = { read: store.read, write: store.write, appendAudit: store.appendAudit };
  store.read = () => db;
  store.write = () => {};
  store.appendAudit = () => {};
  t.after(() => Object.assign(store, originals));
}

function product(overrides = {}) {
  return {
    id: 1,
    sku: 'TEST-001',
    name: 'Test Rice',
    hsn: '1006',
    price: 100,
    stock: 20,
    reserved: 0,
    ...overrides
  };
}

function database(products = [product()]) {
  return {
    products,
    orders: [],
    customers: [],
    settlements: [],
    auditLog: [],
    nextOrderId: 2001,
    nextSettlementId: 501
  };
}

test('duplicate checkout requests with the same request ID create one order', t => {
  const db = database();
  withMemoryStore(t, db);
  const handler = routeHandler(orderRouter, 'post', '/orders');
  const payload = {
    requestId: 'checkout-1',
    items: [{ id: 1, qty: 1 }],
    paymentMode: 'cash',
    status: 'completed'
  };

  const first = invoke(handler, payload);
  const second = invoke(handler, payload);

  assert.equal(first.statusCode, 201);
  assert.equal(second.statusCode, 200);
  assert.equal(db.orders.length, 1);
  assert.equal(db.products[0].stock, 19);
});

test('checkout and pricing preview reject a zero quantity', t => {
  const db = database();
  withMemoryStore(t, db);

  const checkout = invoke(routeHandler(orderRouter, 'post', '/orders'), {
    items: [{ id: 1, qty: 0 }]
  });
  const preview = invoke(routeHandler(reportRouter, 'post', '/pricing/preview'), {
    items: [{ id: 1, qty: 0 }]
  });

  assert.equal(checkout.statusCode, 400);
  assert.equal(preview.statusCode, 400);
  assert.equal(db.orders.length, 0);
});

test('checkout rejects cancelled as an initial order status', t => {
  const db = database();
  withMemoryStore(t, db);

  const response = invoke(routeHandler(orderRouter, 'post', '/orders'), {
    items: [{ id: 1, qty: 1 }],
    status: 'cancelled'
  });

  assert.equal(response.statusCode, 400);
  assert.equal(db.orders.length, 0);
  assert.equal(db.products[0].stock, 20);
});

test('a zero Khata credit limit rejects a new charge', () => {
  const db = database();
  db.customers.push({ id: 1, name: 'Zero Limit', creditLimit: 0, totalBilled: 0, totalSettled: 0 });

  const result = ledger.chargeOrderToKhata(db, 1, 6000);

  assert.equal(result.ok, false);
  assert.equal(ledger.listCustomers(db)[0].creditLimit, 0);
});

test('settlement amounts below one paisa do not create a mismatched receipt', () => {
  const db = database();
  db.customers.push({ id: 1, name: 'Meera', openingBalance: 0, totalBilled: 10, totalSettled: 0 });
  db.nextSettlementId = 501;

  const result = ledger.recordSettlement(db, 1, '0.004', 'upi', 'small payment');

  assert.equal(result.ok, false);
  assert.equal(db.settlements.length, 0);
  assert.equal(db.customers[0].totalSettled, 0);
});

test('duplicate settlement requests with the same request ID create one receipt', t => {
  const db = database();
  db.customers.push({ id: 7, name: 'Meera', openingBalance: 0, totalBilled: 100, totalSettled: 0 });
  withMemoryStore(t, db);
  const handler = routeHandler(customerRouter, 'post', '/customers/:id/settle');
  const payload = { requestId: 'settlement-1', amount: '25.00', mode: 'upi' };

  const first = invoke(handler, payload, { id: '7' });
  const second = invoke(handler, payload, { id: '7' });

  assert.equal(first.statusCode, 201);
  assert.equal(second.statusCode, 200);
  assert.equal(db.settlements.length, 1);
  assert.equal(db.customers[0].totalSettled, 25);
});

test('checkout and preview retain an explicit product GST rate', t => {
  const db = database([product({ gstRate: 12 })]);
  withMemoryStore(t, db);
  const checkout = invoke(routeHandler(orderRouter, 'post', '/orders'), {
    items: [{ id: 1, qty: 1 }]
  });
  const preview = invoke(routeHandler(reportRouter, 'post', '/pricing/preview'), {
    items: [{ id: 1, qty: 1 }]
  });

  assert.equal(checkout.payload.items[0].gstRate, 12);
  assert.equal(checkout.payload.tax, 12);
  assert.equal(preview.payload.totals.tax, 12);
});

test('line coupon discounts sum to the order discount', () => {
  const result = pricing.computeTotals([
    { id: 1, name: 'A', price: 50.05, qty: 1, hsn: '1006' },
    { id: 2, name: 'B', price: 50.05, qty: 1, hsn: '1006' }
  ], 'WELCOME');

  const lineDiscounts = result.lines.reduce((sum, line) => sum + line.discount, 0);
  assert.equal(lineDiscounts, result.discount);
});
