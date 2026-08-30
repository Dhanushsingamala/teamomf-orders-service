'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');

/** Starts the app on an ephemeral port and returns a fetch helper. */
async function withServer(run) {
  const server = createApp().listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  const call = async (method, path, body) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return {
      status: res.status,
      headers: res.headers,
      body: text ? JSON.parse(text) : undefined,
    };
  };

  try {
    await run(call);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

const validOrder = () => ({
  customer: { name: 'Ada Lovelace', email: 'ada@example.com' },
  items: [
    { sku: 'SKU-1', name: 'Widget', quantity: 3, unitPrice: 19.99 },
    { sku: 'SKU-2', name: 'Gadget', quantity: 1, unitPrice: 5.01 },
  ],
  currency: 'USD',
});

test('health reports the service as healthy', async () => {
  await withServer(async call => {
    const res = await call('GET', '/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'healthy');
    assert.equal(res.body.service, 'teamomf-orders-service');
  });
});

test('the order collection starts empty', async () => {
  await withServer(async call => {
    const res = await call('GET', '/orders');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.items, []);
    assert.equal(res.body.total, 0);
  });
});

test('creates an order with a generated id and computed total', async () => {
  await withServer(async call => {
    const res = await call('POST', '/orders', validOrder());
    assert.equal(res.status, 201);
    assert.match(res.body.id, /^[0-9a-f-]{36}$/);
    // 3 * 19.99 + 1 * 5.01 = 64.98 exactly -- summing these as floats
    // directly yields 64.98000000000001, so this also pins the money maths.
    assert.equal(res.body.totalAmount, 64.98);
    assert.equal(res.body.status, 'pending');
    assert.equal(res.body.items[0].lineTotal, 59.97);
    assert.equal(res.headers.get('location'), `/orders/${res.body.id}`);
  });
});

test('rejects an order with no items', async () => {
  await withServer(async call => {
    const res = await call('POST', '/orders', { ...validOrder(), items: [] });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    assert.ok(res.body.error.details.some(d => d.field === 'items'));
  });
});

test('reports every invalid field at once', async () => {
  await withServer(async call => {
    const res = await call('POST', '/orders', {
      customer: { name: '', email: 'not-an-email' },
      items: [{ sku: '', name: 'X', quantity: 0, unitPrice: -1 }],
      currency: 'dollars',
    });
    assert.equal(res.status, 400);
    const fields = res.body.error.details.map(d => d.field);
    assert.ok(fields.includes('customer.name'));
    assert.ok(fields.includes('customer.email'));
    assert.ok(fields.includes('items[0].sku'));
    assert.ok(fields.includes('items[0].quantity'));
    assert.ok(fields.includes('items[0].unitPrice'));
    assert.ok(fields.includes('currency'));
  });
});

test('rejects a unit price with more than two decimals', async () => {
  await withServer(async call => {
    const order = validOrder();
    order.items[0].unitPrice = 1.005;
    const res = await call('POST', '/orders', order);
    assert.equal(res.status, 400);
    assert.ok(
      res.body.error.details.some(d => d.field === 'items[0].unitPrice'),
    );
  });
});

test('rejects a client-supplied status on creation', async () => {
  await withServer(async call => {
    const res = await call('POST', '/orders', {
      ...validOrder(),
      status: 'delivered',
    });
    assert.equal(res.status, 400);
  });
});

test('rejects a malformed order id with 400 and a missing one with 404', async () => {
  await withServer(async call => {
    assert.equal((await call('GET', '/orders/not-a-uuid')).status, 400);
    const missing = await call(
      'GET',
      '/orders/11111111-2222-4333-8444-555555555555',
    );
    assert.equal(missing.status, 404);
    assert.equal(missing.body.error.code, 'NOT_FOUND');
  });
});

test('walks an order through its full lifecycle', async () => {
  await withServer(async call => {
    const { body: order } = await call('POST', '/orders', validOrder());

    for (const status of ['confirmed', 'shipped', 'delivered']) {
      const res = await call('PUT', `/orders/${order.id}`, { status });
      assert.equal(res.status, 200);
      assert.equal(res.body.status, status);
    }
  });
});

test('refuses an illegal status transition', async () => {
  await withServer(async call => {
    const { body: order } = await call('POST', '/orders', validOrder());
    const res = await call('PUT', `/orders/${order.id}`, {
      status: 'delivered',
    });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'INVALID_STATUS_TRANSITION');
  });
});

test('refuses to change contents once the order is confirmed', async () => {
  await withServer(async call => {
    const { body: order } = await call('POST', '/orders', validOrder());
    await call('PUT', `/orders/${order.id}`, { status: 'confirmed' });

    const res = await call('PUT', `/orders/${order.id}`, {
      currency: 'EUR',
    });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'ORDER_NOT_EDITABLE');
  });
});

test('recomputes the total when items change', async () => {
  await withServer(async call => {
    const { body: order } = await call('POST', '/orders', validOrder());
    const res = await call('PUT', `/orders/${order.id}`, {
      items: [{ sku: 'SKU-9', name: 'Only', quantity: 2, unitPrice: 10.5 }],
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.totalAmount, 21);
  });
});

test('rejects an empty update body', async () => {
  await withServer(async call => {
    const { body: order } = await call('POST', '/orders', validOrder());
    const res = await call('PUT', `/orders/${order.id}`, {});
    assert.equal(res.status, 400);
  });
});

test('deletes a pending order but not a shipped one', async () => {
  await withServer(async call => {
    const { body: first } = await call('POST', '/orders', validOrder());
    const del = await call('DELETE', `/orders/${first.id}`);
    assert.equal(del.status, 204);
    assert.equal((await call('GET', `/orders/${first.id}`)).status, 404);

    const { body: second } = await call('POST', '/orders', validOrder());
    await call('PUT', `/orders/${second.id}`, { status: 'confirmed' });
    await call('PUT', `/orders/${second.id}`, { status: 'shipped' });
    const blocked = await call('DELETE', `/orders/${second.id}`);
    assert.equal(blocked.status, 409);
    assert.equal(blocked.body.error.code, 'ORDER_NOT_DELETABLE');
  });
});

test('filters and paginates the order list', async () => {
  await withServer(async call => {
    const { body: a } = await call('POST', '/orders', validOrder());
    await call('POST', '/orders', validOrder());
    await call('PUT', `/orders/${a.id}`, { status: 'cancelled' });

    const cancelled = await call('GET', '/orders?status=cancelled');
    assert.equal(cancelled.body.total, 1);
    assert.equal(cancelled.body.items[0].id, a.id);

    const page = await call('GET', '/orders?limit=1&offset=1');
    assert.equal(page.body.total, 2);
    assert.equal(page.body.items.length, 1);
    assert.equal(page.body.limit, 1);
  });
});

test('rejects bad query parameters', async () => {
  await withServer(async call => {
    assert.equal((await call('GET', '/orders?status=nope')).status, 400);
    assert.equal((await call('GET', '/orders?limit=0')).status, 400);
    assert.equal((await call('GET', '/orders?limit=500')).status, 400);
  });
});

test('returns a structured 404 for unknown routes', async () => {
  await withServer(async call => {
    const res = await call('GET', '/does-not-exist');
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'NOT_FOUND');
  });
});

test('never leaks a stack trace in an error response', async () => {
  await withServer(async call => {
    const res = await call('GET', '/orders/not-a-uuid');
    assert.equal(res.status, 400);
    assert.equal(JSON.stringify(res.body).includes('at '), false);
    assert.equal('stack' in res.body.error, false);
  });
});

test('serves the OpenAPI document', async () => {
  await withServer(async call => {
    const server = createApp().listen(0);
    await new Promise(r => server.once('listening', r));
    const res = await fetch(
      `http://127.0.0.1:${server.address().port}/openapi.yaml`,
    );
    const text = await res.text();
    server.close();
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /yaml/);
    assert.match(text, /openapi: 3\.0\.3/);
  });
});

test('metrics reflect real traffic', async () => {
  await withServer(async call => {
    await call('POST', '/orders', validOrder());
    const res = await call('GET', '/metrics');
    assert.equal(res.status, 200);
    assert.equal(res.body.orders.total, 1);
    assert.equal(res.body.orders.byStatus.pending, 1);
    assert.ok(res.body.requests.total >= 1);
  });
});

test('labels a route identically whether it succeeds or fails', async () => {
  await withServer(async call => {
    const { body: order } = await call('POST', '/orders', validOrder());
    // 200 path.
    await call('GET', `/orders/${order.id}`);
    // 404 path: throws inside the router, which unwinds req.baseUrl.
    await call('GET', '/orders/11111111-2222-4333-8444-555555555555');

    const res = await call('GET', '/metrics');
    const routes = res.body.requests.byRoute;
    assert.equal(routes['GET /orders/:id'], 2);
    assert.equal(routes['GET /:id'], undefined);
  });
});
