// The plain list/get/create/update/delete routes
import test from 'node:test';
import assert from 'node:assert/strict';
import { startApi, readDb, ids } from './helper.mjs';

for (const name of ['users', 'menuItems', 'films', 'theaters', 'showings']) {
  test(`GET /${name} lists all, and /${name}/:id gets one`, async (t) => {
    const api = await startApi(t, { skipAuth: true });
    const list = await api(`GET /${name}`);
    assert.equal(list.status, 200);
    assert.deepEqual(ids(list.body), ids(readDb()[name]));
    assert.equal((await api(`GET /${name}/1`)).body.id, 1);
    assert.equal((await api(`GET /${name}/99`)).status, 404);
  });
}

test('GET /categories lists the names', async (t) => {
  const api = await startApi(t);
  assert.deepEqual((await api('GET /categories')).body, ['entrees', 'desserts']);
});

test('admins can create, change, replace, and delete menu items', async (t) => {
  const api = await startApi(t);
  const as = 'admin';

  const created = await api('POST /menuItems', { as, body: { name: 'Soup', price: 4 } });
  assert.equal(created.status, 201);
  assert.deepEqual(created.body, { id: 3, name: 'Soup', price: 4 });

  const patched = await api('PATCH /menuItems/3', { as, body: { price: 6 } });
  assert.deepEqual(patched.body, { id: 3, name: 'Soup', price: 6 });

  const replaced = await api('PUT /menuItems/3', { as, body: { name: 'Stew' } });
  assert.deepEqual(replaced.body, { id: 3, name: 'Stew' });
  assert.deepEqual(readDb().menuItems.at(-1), { id: 3, name: 'Stew' });

  assert.equal((await api('DELETE /menuItems/3', { as })).status, 200);
  assert.deepEqual(ids(readDb().menuItems), [1, 2]);
});

test('changing a menu item that does not exist is a 404', async (t) => {
  const api = await startApi(t);
  for (const method of ['PATCH', 'PUT', 'DELETE'])
    assert.equal((await api(`${method} /menuItems/99`, { as: 'admin', body: { price: 1 } })).status, 404);
});

test('admins can update users', async (t) => {
  const api = await startApi(t);
  assert.equal((await api('PATCH /users/1', { as: 'admin', body: { isServer: true } })).status, 200);
  assert.equal(readDb().users[0].isServer, true);
});

test('creating a record returns its address', async (t) => {
  const api = await startApi(t);
  const { headers } = await api('POST /api/menuItems', { as: 'admin', body: { name: 'Soup' } });
  assert.match(headers.get('location'), /^http:\/\/localhost:\d+\/menuItems\/3$/);
});

test('a new record can choose an unused id, but not a taken one', async (t) => {
  const api = await startApi(t);
  assert.equal((await api('POST /menuItems', { as: 'admin', body: { id: 50, name: 'Soup' } })).body.id, 50);
  assert.ok((await api('POST /menuItems', { as: 'admin', body: { id: 1, name: 'Copy' } })).status >= 400);
  assert.deepEqual(ids(readDb().menuItems), [1, 2, 50]);
});

test('ids keep counting up after a text id', async (t) => {
  const api = await startApi(t);
  for (const id of ['200', 'abc'])
    await api('POST /menuItems', { as: 'admin', body: { id } });
  assert.equal((await api('POST /menuItems', { as: 'admin', body: {} })).body.id, 201);
});

test('an update cannot change the id', async (t) => {
  const api = await startApi(t);
  for (const method of ['PATCH', 'PUT'])
    assert.equal((await api(`${method} /menuItems/1`, { as: 'admin', body: { id: 9, name: 'x' } })).body.id, 1);
  assert.deepEqual(ids(readDb().menuItems), [1, 2]);
});

test('deleting a user also deletes their orders', async (t) => {
  const api = await startApi(t);
  await api('DELETE /users/1', { as: 'admin' });
  assert.deepEqual(ids(readDb().users), [2, 3, 4]);
  assert.deepEqual(ids(readDb().orders), [2]);
});

test('unknown routes are a 404 with an empty object', async (t) => {
  const api = await startApi(t);
  const { status, body } = await api('GET /nothing');
  assert.equal(status, 404);
  assert.deepEqual(body, {});
});

test('GET /db does not exist', async (t) => {
  const api = await startApi(t);
  assert.equal((await api('GET /db')).status, 404);
});

test('a new order survives a menu item change', async (t) => {
  const api = await startApi(t);
  await api('POST /placeOrder', { body: { items: [] } });
  await api('PATCH /menuItems/1', { as: 'admin', body: { price: 1 } });
  assert.deepEqual(ids(readDb().orders), [1, 2, 3, 4]);
});

// Known bugs. Each describes the correct behavior; remove "todo" once it's fixed.

const assertRefused = ({ status }) => assert.ok([401, 403].includes(status), `expected 401 or 403, got ${status}`);

for (const [route, body] of [
  ['GET /users'], ['GET /users/1'], ['PATCH /users/1', { adminUser: true }],
  ['POST /menuItems', { name: 'x' }], ['PATCH /menuItems/1', { price: 0 }], ['DELETE /menuItems/1'],
  ['PATCH /orders/1', { status: 'completed' }], ['DELETE /reservations/1'],
]) {
  test(`${route} is refused when logged out`, { todo: 'these routes have no auth check' }, async (t) => {
    const api = await startApi(t);
    assertRefused(await api(route, { body }));
  });
}

test('GET /users hides passwords and card numbers', { todo: 'returns the raw records' }, async (t) => {
  const api = await startApi(t);
  const [user] = (await api('GET /users', { as: 'admin' })).body;
  assert.equal(user.password, '****');
  assert.equal(user.creditCard.pan, '**** **** **** 1234');
});
