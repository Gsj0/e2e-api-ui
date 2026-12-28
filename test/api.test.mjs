import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.mjs';
import { createBrowser } from './browser.mjs';

async function withApp(fn) {
  const app = createApp();
  const base = await app.listen();
  try {
    await fn({ app, base, browser: createBrowser(base) });
  } finally {
    await app.close();
  }
}

test('the API lists what the form created', async () => {
  await withApp(async ({ browser }) => {
    const form = await browser.get('/orders/new');
    const token = form.text.match(/name="token" value="([^"]+)"/)[1];
    await browser.postForm('/orders', { token, customer: 'Amina', sku: 'SKU-1', quantity: '1' });
    const list = await browser.get('/api/orders');
    const body = JSON.parse(list.text);
    assert.equal(body.orders.length, 1);
    assert.equal(body.orders[0].customer, 'Amina');
  });
});

test('an unknown order is a 404, not an empty page', async () => {
  await withApp(async ({ browser }) => {
    const res = await browser.get('/orders/ord_999');
    assert.equal(res.status, 404);
  });
});

test('a non-JSON API body is a 400', async () => {
  await withApp(async ({ base }) => {
    const res = await fetch(`${base}/api/orders`, { method: 'POST', body: '{oops' });
    assert.equal(res.status, 400);
  });
});

test('two different idempotency keys create two orders', async () => {
  await withApp(async ({ app, browser }) => {
    const payload = { customer: 'Amina', sku: 'SKU-1', quantity: 1 };
    await browser.postJson('/api/orders', payload, { 'idempotency-key': 'a' });
    await browser.postJson('/api/orders', payload, { 'idempotency-key': 'b' });
    assert.equal(app.store.list().length, 2);
  });
});
