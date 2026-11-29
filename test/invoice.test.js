const test = require('node:test');
const assert = require('node:assert/strict');

const invoice = require('../lib/invoice');
const pricing = require('../lib/pricing');

test('invoice applies the HSN GST slab and matches the checkout tax', () => {
  const items = [{ name: 'Rice', price: 100, qty: 1, hsn: '1006' }];
  const result = invoice.computeInvoiceFigures({
    items,
    coupon: ''
  });
  const checkout = pricing.computeTotals(items, '');

  assert.equal(result.rows[0].gstPercent, 5);
  assert.equal(result.tax, checkout.tax);
  assert.equal(result.total, checkout.total);
});

test('invoice applies the coupon cap and matches checkout', () => {
  const items = [{ name: 'Tea', price: 2240, qty: 1, hsn: '0902' }];
  const result = invoice.computeInvoiceFigures({
    items,
    coupon: 'SAVE10'
  });
  const checkout = pricing.computeTotals(items, 'SAVE10');

  assert.equal(result.discount, 150);
  assert.equal(result.tax, checkout.tax);
  assert.equal(result.total, checkout.total);
});

test('invoice applies discounts before GST and matches checkout', () => {
  const items = [{ name: 'Tea', price: 1000, qty: 1, hsn: '0902' }];
  const result = invoice.computeInvoiceFigures({
    items,
    coupon: 'SAVE10'
  });
  const checkout = pricing.computeTotals(items, 'SAVE10');

  assert.equal(result.discount, 100);
  assert.equal(result.tax, 162);
  assert.equal(result.tax, checkout.tax);
  assert.equal(result.total, checkout.total);
});
