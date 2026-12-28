import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.mjs';
import { createBrowser, formToken } from './browser.mjs';

async function withApp(fn) {
  const app = createApp();
  const base = await app.listen();
  try {
    await fn({ app, base, browser: createBrowser(base) });
  } finally {
    await app.close();
  }
}

test('a person can create an order through the form and see it on the list page', async () => {
  await withApp(async ({ browser }) => {
    const form = await browser.get('/orders/new');
    assert.equal(form.status, 200);
    const token = formToken(form.text);
    assert.ok(token, 'the form has no token');

    const result = await browser.postForm('/orders', { token, customer: 'Amina', sku: 'SKU-1', quantity: '2' });
    assert.equal(result.status, 200);
    assert.match(result.text, /Order ord_1/);
    assert.match(result.text, /Amina/);

    const list = await browser.get('/');
    assert.match(list.text, /ord_1/);
    assert.doesNotMatch(list.text, /No orders yet/);
  });
});

test('the form rejects a missing customer without creating an order', async () => {
  await withApp(async ({ app, browser }) => {
    const form = await browser.get('/orders/new');
    const token = formToken(form.text);
    const result = await browser.postForm('/orders', { token, customer: '', sku: 'SKU-1', quantity: '1' });
    assert.equal(result.status, 422);
    assert.match(result.text, /customer is required/);
    assert.equal(app.store.list().length, 0);
  });
});

test('submitting the same form twice creates one order, not two', async () => {
  await withApp(async ({ app, browser }) => {
    const form = await browser.get('/orders/new');
    const token = formToken(form.text);
    const fields = { token, customer: 'Amina', sku: 'SKU-1', quantity: '1' };
    await browser.postForm('/orders', fields);
    const second = await browser.postForm('/orders', fields);
    assert.equal(second.status, 400);
    assert.match(second.text, /already used/);
    assert.equal(app.store.list().length, 1);
  });
});

test('the page a person lands on after the form is the order, not a list', async () => {
  await withApp(async ({ browser }) => {
    const form = await browser.get('/orders/new');
    const token = formToken(form.text);
    const result = await browser.postForm('/orders', { token, customer: 'Omar', sku: 'SKU-9', quantity: '3' });
    assert.equal(result.postStatus, 303);
    assert.equal(result.redirectedFrom, '/orders/ord_1');
    assert.match(result.text, /<dt>quantity<\/dt><dd>3<\/dd>/);
  });
});

test('the same order posted twice to the API creates one order', async () => {
  await withApp(async ({ app, browser }) => {
    const payload = { customer: 'Amina', sku: 'SKU-1', quantity: 1 };
    const first = await browser.postJson('/api/orders', payload, { 'idempotency-key': 'k-1' });
    assert.equal(first.status, 201);
    const second = await browser.postJson('/api/orders', payload, { 'idempotency-key': 'k-1' });
    assert.ok([200, 201].includes(second.status), `second status was ${second.status}`);
    assert.equal(second.body.id, first.body.id, 'the second request created a different order');
    assert.equal(app.store.list().length, 1, 'the API created two orders from one payload');
  });
});

test('the API rejects an invalid order with the field names', async () => {
  await withApp(async ({ browser }) => {
    const res = await browser.postJson('/api/orders', { customer: 'Amina', sku: '', quantity: 0 });
    assert.equal(res.status, 422);
    assert.ok(res.body.errors.some((e) => e.includes('sku')));
    assert.ok(res.body.errors.some((e) => e.includes('quantity')));
  });
});
