// A small server-rendered shop: a list page, a new-order form with a hidden token,
// and a JSON API. No dependencies, so the whole flow can be read in one file.
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { createStore } from './store.mjs';

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function createApp({ store = createStore() } = {}) {
  const tokens = new Set();
  // The form path is protected by a one-use token. The API needs its own protection
  // against a retried request, or a client that retries on a timeout creates two orders.
  const idempotency = new Map();
  const sessions = new Map();

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const cookies = Object.fromEntries(
      (req.headers.cookie ?? '').split(';').filter(Boolean).map((c) => {
        const [k, ...v] = c.trim().split('=');
        return [k, v.join('=')];
      }),
    );
    let sessionId = cookies.sid;
    if (!sessionId) {
      sessionId = randomUUID();
      sessions.set(sessionId, { created: Date.now() });
    }
    const setCookie = (value) => res.setHeader('set-cookie', value);

    const body = await new Promise((resolve) => {
      let raw = '';
      req.on('data', (c) => { raw += c; });
      req.on('end', () => resolve(raw));
    });

    const send = (status, html, extraHeaders = {}) => {
      res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', ...extraHeaders });
      res.end(html);
    };
    const json = (status, payload) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(payload));
    };

    // JSON API
    if (url.pathname === '/api/orders' && req.method === 'GET') {
      return json(200, { orders: store.list() });
    }
    if (url.pathname === '/api/orders' && req.method === 'POST') {
      let parsed;
      try {
        parsed = JSON.parse(body || '{}');
      } catch {
        return json(400, { error: 'body is not JSON' });
      }
      const errors = validate(parsed);
      if (errors.length) return json(422, { errors });
      const key = req.headers['idempotency-key'];
      if (key) {
        const existing = idempotency.get(key);
        if (existing) return json(200, existing);
        const created = store.add(parsed);
        idempotency.set(key, created);
        return json(201, created);
      }
      return json(201, store.add(parsed));
    }

    // Pages
    if (url.pathname === '/') {
      const rows = store.list().map((o) => `<tr><td>${escapeHtml(o.id)}</td><td>${escapeHtml(o.customer)}</td><td>${escapeHtml(o.sku)}</td><td>${o.quantity}</td></tr>`).join('');
      return send(200, page('Orders', `
        <h1>Orders</h1>
        <table id="orders"><thead><tr><th>id</th><th>customer</th><th>sku</th><th>qty</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="4" id="empty">No orders yet</td></tr>'}</tbody></table>
        <p><a href="/orders/new" id="new-order">New order</a></p>`), { 'set-cookie': `sid=${sessionId}; Path=/; HttpOnly` });
    }

    if (url.pathname === '/orders/new' && req.method === 'GET') {
      const token = randomUUID();
      tokens.add(token);
      return send(200, page('New order', `
        <h1>New order</h1>
        <form method="post" action="/orders" id="order-form">
          <input type="hidden" name="token" value="${token}">
          <label>Customer <input name="customer" id="customer"></label>
          <label>SKU <input name="sku" id="sku"></label>
          <label>Quantity <input name="quantity" id="quantity" value="1"></label>
          <button type="submit" id="submit">Create order</button>
        </form>`), { 'set-cookie': `sid=${sessionId}; Path=/; HttpOnly` });
    }

    if (url.pathname === '/orders' && req.method === 'POST') {
      const form = new URLSearchParams(body);
      const token = form.get('token');
      if (!token || !tokens.has(token)) {
        return send(400, page('Rejected', '<h1>Rejected</h1><p id="error">That form token is missing or already used.</p>'));
      }
      tokens.delete(token); // one use only, so a double submit cannot create two orders
      const candidate = {
        customer: form.get('customer') ?? '',
        sku: form.get('sku') ?? '',
        quantity: Number(form.get('quantity') ?? 0),
      };
      const errors = validate(candidate);
      if (errors.length) {
        return send(422, page('Invalid order', `<h1>Invalid order</h1><ul id="errors">${errors.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}</ul>`));
      }
      const order = store.add(candidate);
      res.writeHead(303, { location: `/orders/${order.id}` });
      return res.end();
    }

    const orderMatch = url.pathname.match(/^\/orders\/(ord_\d+)$/);
    if (orderMatch && req.method === 'GET') {
      const order = store.get(orderMatch[1]);
      if (!order) return send(404, page('Not found', '<h1>Not found</h1>'));
      return send(200, page('Order', `<h1>Order ${escapeHtml(order.id)}</h1>
        <dl id="order"><dt>customer</dt><dd>${escapeHtml(order.customer)}</dd><dt>sku</dt><dd>${escapeHtml(order.sku)}</dd><dt>quantity</dt><dd>${order.quantity}</dd></dl>
        <p><a href="/" id="back">Back to orders</a></p>`));
    }

    return send(404, page('Not found', '<h1>Not found</h1>'));
  });

  return {
    server,
    store,
    listen(port = 0) {
      return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`)));
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

export function validate({ customer, sku, quantity }) {
  const errors = [];
  if (!customer || typeof customer !== 'string') errors.push('customer is required');
  if (!sku || typeof sku !== 'string') errors.push('sku is required');
  if (!Number.isInteger(quantity) || quantity < 1) errors.push('quantity must be a whole number of at least 1');
  return errors;
}

function page(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body>${body}</body></html>`;
}
