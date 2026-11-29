const test = require('node:test');
const assert = require('node:assert/strict');

const orders = require('../lib/orders');
const ledger = require('../lib/ledger');

test('order history sorts DD/MM/YYYY dates newest first', () => {
  const db = {
    orders: [
      { id: 1008, date: '15/03/2022' },
      { id: 1004, date: '30/01/2022' },
      { id: 1001, date: '28/12/2021' }
    ]
  };

  const result = orders.list(db, {});

  assert.deepEqual(result.map(order => order.id), [1008, 1004, 1001]);
});

test('order date filters include dates inside the requested range', () => {
  const db = {
    orders: [
      { id: 1001, date: '28/12/2021' },
      { id: 1002, date: '05/01/2022' }
    ]
  };

  const result = orders.list(db, { from: '2022-01-01', to: '2022-01-31' });

  assert.deepEqual(result.map(order => order.id), [1002]);
});

test('settlement converts a string amount and updates the customer balance correctly', () => {
  const db = {
    customers: [{
      id: 7,
      name: 'Meera Joshi',
      openingBalance: 450,
      totalBilled: 1982.01,
      totalSettled: 1200
    }],
    nextSettlementId: 501
  };

  const result = ledger.recordSettlement(db, 7, '500', 'upi', 'test');

  assert.equal(result.ok, true);
  assert.equal(result.customer.totalSettled, 1700);
  assert.equal(result.customer.balance, 732.01);
  assert.equal(result.settlement.amount, 500);
});
