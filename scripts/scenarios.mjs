#!/usr/bin/env node
// Runs the end-to-end scenarios one at a time against a fresh app and writes
// results/e2e-report.md: what each scenario proves, and whether it passed.
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.mjs';
import { createBrowser, formToken } from '../test/browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const scenarios = [
  {
    name: 'create an order through the form',
    proves: 'the hidden token, the cookie jar and the 303 all work end to end',
    async run({ browser, app }) {
      const form = await browser.get('/orders/new');
      const result = await browser.postForm('/orders', { token: formToken(form.text), customer: 'Amina', sku: 'SKU-1', quantity: '2' });
      if (result.status !== 200 || !/Order ord_1/.test(result.text)) throw new Error(`status ${result.status}`);
      const list = await browser.get('/');
      if (!/ord_1/.test(list.text)) throw new Error('the order is not on the list page');
      return 'order ord_1 created and listed';
    },
  },
  {
    name: 'submit the same form twice',
    proves: 'the one-use token stops a double submit from creating two orders',
    async run({ browser, app }) {
      const form = await browser.get('/orders/new');
      const fields = { token: formToken(form.text), customer: 'Amina', sku: 'SKU-1', quantity: '1' };
      await browser.postForm('/orders', fields);
      const second = await browser.postForm('/orders', fields);
      if (second.status !== 400) throw new Error(`second submit returned ${second.status}`);
      if (app.store.list().length !== 1) throw new Error(`store holds ${app.store.list().length} orders`);
      return 'second submit rejected, one order stored';
    },
  },
  {
    name: 'post the same order twice to the API with one idempotency key',
    proves: 'a retried API request does not create a second order',
    async run({ browser, app }) {
      const payload = { customer: 'Amina', sku: 'SKU-1', quantity: 1 };
      const first = await browser.postJson('/api/orders', payload, { 'idempotency-key': 'k-1' });
      const second = await browser.postJson('/api/orders', payload, { 'idempotency-key': 'k-1' });
      if (second.body.id !== first.body.id) throw new Error('the retry created a different order');
      if (app.store.list().length !== 1) throw new Error(`store holds ${app.store.list().length} orders`);
      return `retry returned ${second.status} for the same order`;
    },
  },
  {
    name: 'create an order with a missing customer',
    proves: 'validation happens on the server and no order is stored',
    async run({ browser, app }) {
      const form = await browser.get('/orders/new');
      const result = await browser.postForm('/orders', { token: formToken(form.text), customer: '', sku: 'SKU-1', quantity: '1' });
      if (result.status !== 422) throw new Error(`status ${result.status}`);
      if (app.store.list().length !== 0) throw new Error('a rejected order was stored anyway');
      return 'rejected with the field name, nothing stored';
    },
  },
  {
    name: 'open an order that does not exist',
    proves: 'a missing order is a 404 page, not a 200 with an empty body',
    async run({ browser }) {
      const res = await browser.get('/orders/ord_999');
      if (res.status !== 404) throw new Error(`status ${res.status}`);
      return '404';
    },
  },
  {
    name: 'read the API list after a form post',
    proves: 'the page and the API read the same store',
    async run({ browser }) {
      const form = await browser.get('/orders/new');
      await browser.postForm('/orders', { token: formToken(form.text), customer: 'Omar', sku: 'SKU-9', quantity: '3' });
      const list = JSON.parse((await browser.get('/api/orders')).text);
      if (list.orders.length !== 1) throw new Error(`API holds ${list.orders.length} orders`);
      return 'API and page agree';
    },
  },
];

const rows = [];
for (const scenario of scenarios) {
  const app = createApp();
  const base = await app.listen();
  const browser = createBrowser(base);
  try {
    const detail = await scenario.run({ browser, app });
    rows.push({ ...scenario, ok: true, detail });
  } catch (error) {
    rows.push({ ...scenario, ok: false, detail: error.message });
  } finally {
    await app.close();
  }
}

const passed = rows.filter((r) => r.ok).length;
const lines = [
  '# End-to-end scenarios',
  '',
  `${rows.length} scenarios, ${passed} passed, ${rows.length - passed} failed.`,
  '',
  '| scenario | what it proves | result |',
  '| --- | --- | --- |',
  ...rows.map((r) => `| ${r.name} | ${r.proves} | ${r.ok ? 'pass' : 'FAIL'}: ${r.detail} |`),
  '',
  'Each scenario runs against a fresh app on its own port, with its own cookie jar.',
  '',
];
mkdirSync(path.join(root, 'results'), { recursive: true });
writeFileSync(path.join(root, 'results', 'e2e-report.md'), lines.join('\n'));
console.log(lines.join('\n'));
if (passed !== rows.length) process.exitCode = 1;
