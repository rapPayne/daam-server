import test from 'node:test';
import assert from 'node:assert/strict';
import { startApi, readDb, ids } from './helper.mjs';

test('GET /orders returns your own orders, or all for staff', async (t) => {
  const api = await startApi(t);
  assert.equal((await api('GET /orders')).status, 403);
  assert.deepEqual(ids((await api('GET /orders', { as: 'me' })).body), [1, 3]);
  assert.deepEqual(ids((await api('GET /orders', { as: 'server1' })).body), [1, 2, 3]);
  assert.deepEqual(ids((await api('GET /orders', { as: 'admin' })).body), [1, 2, 3]);
});

test('GET /orders/current leaves out completed orders', async (t) => {
  const api = await startApi(t);
  assert.equal((await api('GET /orders/current')).status, 403);
  assert.deepEqual(ids((await api('GET /orders/current', { as: 'me' })).body), [1]);
  assert.deepEqual(ids((await api('GET /orders/current', { as: 'server1' })).body), [1, 2]);
  assert.deepEqual(ids((await api('GET /orders/current', { as: 'admin' })).body), [1, 2]);
});

test('GET /orders/:id is for the owner and staff', async (t) => {
  const api = await startApi(t);
  assert.equal((await api('GET /orders/1')).status, 403);
  assert.equal((await api('GET /orders/1', { as: 'other' })).status, 403);
  assert.equal((await api('GET /orders/99', { as: 'me' })).status, 404);
  for (const as of ['me', 'server1', 'admin'])
    assert.equal((await api('GET /orders/1', { as })).status, 200);
});

test('GET /orders/:id adds menu item details and keeps the order item id', async (t) => {
  const api = await startApi(t);
  const { body } = await api('GET /orders/1', { as: 'me' });
  assert.deepEqual(body.items, [{ id: 7, itemId: 1, price: 10, notes: 'No onions', name: 'Burger', category: 'entrees' }]);
});

test('skipAuth shows every order', async (t) => {
  const api = await startApi(t, { skipAuth: true });
  assert.deepEqual(ids((await api('GET /orders')).body), [1, 2, 3]);
  assert.deepEqual(ids((await api('GET /orders/current')).body), [1, 2]);
  assert.equal((await api('GET /orders/2')).status, 200);
});

test('order routes mask card numbers', async (t) => {
  const api = await startApi(t);
  const masked = '**** **** **** 1234';
  assert.equal((await api('GET /orders', { as: 'me' })).body[0].creditCard.pan, masked);
  assert.equal((await api('GET /orders/current', { as: 'me' })).body[0].creditCard.pan, masked);
  assert.equal((await api('GET /orders/1', { as: 'me' })).body.creditCard.pan, masked);
});

test('GET /orders/:id shows the price paid, not the current menu price', async (t) => {
  const api = await startApi(t, { skipAuth: true });
  await api('PATCH /menuItems/1', { body: { price: 99 } });
  const [item] = (await api('GET /orders/1')).body.items;
  assert.equal(item.price, 10);
  assert.equal(item.id, 7); // The order item's id, not the menu item's
  assert.equal(item.category, 'entrees'); // Menu details are still added
});

test('POST /placeOrder saves the order with tax and without the CVV', async (t) => {
  const api = await startApi(t);
  const items = [{ id: 1, itemId: 1, name: 'Burger', price: 10, notes: 'Rare', firstName: 'Jo' }, { id: 2, itemId: 2, name: 'Pie', price: 5 }];
  const res = await api('POST /placeOrder', {
    as: 'me', body: { location: 'Table 5', area: 'patio', tip: 2, pan: '4111', expiryMonth: 1, expiryYear: 2040, cvv: '123', items },
  });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { message: 'Order placed', id: 4 });

  const { orderTime, tax, ...order } = readDb().orders.at(-1);
  assert.ok(!isNaN(Date.parse(orderTime)));
  assert.equal(tax, 1.24); // 8.25% of 15, rounded to cents
  assert.deepEqual(order, {
    id: 4, userId: 1, location: 'Table 5', area: 'patio', tip: 2, status: 'new', items,
    creditCard: { pan: '4111', expiryMonth: 1, expiryYear: 2040 },
  });
});

test('POST /placeOrder taxes prices sent as text, and counts a missing price as 0', async (t) => {
  const api = await startApi(t);
  await api('POST /placeOrder', { body: { items: [{ price: '5' }, { price: '6' }, {}] } });
  assert.equal(readDb().orders.at(-1).tax, 0.91);
});

test('POST /placeOrder picks the next id even after a text id', async (t) => {
  const api = await startApi(t);
  await api('POST /orders', { as: 'server1', body: { id: '200' } });
  assert.equal((await api('POST /placeOrder', { body: {} })).body.id, 201);
});

test('POST /placeOrder uses the saved card when sent its masked number', async (t) => {
  const api = await startApi(t);
  const res = await api('POST /placeOrder', { as: 'me', body: { pan: '**** **** **** 1234' } });
  assert.equal(res.status, 200);
  assert.deepEqual(readDb().orders.at(-1).creditCard, { pan: '4111-1111-1111-1234', expiryMonth: 1, expiryYear: 2040 });
});

test('POST /placeOrder refuses a masked number that is not the saved card', async (t) => {
  const api = await startApi(t);
  assert.equal((await api('POST /placeOrder', { as: 'me', body: { pan: '**** **** **** 9999' } })).status, 400);
  assert.equal((await api('POST /placeOrder', { body: { pan: '**** **** **** 1234' } })).status, 400); // Logged out
  assert.equal(readDb().orders.length, 3);
});

test('POST /placeOrder works logged out, with "cart" for "items", or with neither', async (t) => {
  const api = await startApi(t);
  await api('POST /placeOrder', { body: { cart: [{ id: 1, itemId: 2, price: 5 }] } });
  await api('POST /placeOrder', { body: {} });
  const [withCart, empty] = readDb().orders.slice(-2);
  assert.equal(withCart.userId, undefined);
  assert.equal(withCart.items[0].itemId, 2);
  assert.deepEqual(empty.items, []);
  assert.equal(empty.tax, 0);
});

test('creating or changing an order hides the card number but saves the real one', async (t) => {
  const api = await startApi(t);
  const creditCard = { pan: '4222-2222-2222-5678', expiryMonth: 2, expiryYear: 2041 };
  for (const route of ['POST /orders', 'PATCH /orders/1', 'PUT /orders/1']) {
    const { body } = await api(route, { as: 'server1', body: { creditCard } });
    assert.equal(body.creditCard.pan, '**** **** **** 5678');
    assert.equal(readDb().orders.find(o => o.id === body.id).creditCard.pan, creditCard.pan);
  }
});

test('sending back an order with a masked card number keeps the real one', async (t) => {
  const api = await startApi(t);
  const { body: order } = await api('GET /orders/1', { as: 'server1' });
  await api('PATCH /orders/1', { as: 'server1', body: { ...order, status: 'delivered' } });
  const saved = readDb().orders[0];
  assert.equal(saved.status, 'delivered');
  assert.equal(saved.creditCard.pan, '4111-1111-1111-1234');
});
