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

// Who may call each route: [route, body, everyone allowed]. Logged out is 403, not permitted is 401.
const everyone = [undefined, 'me', 'other', 'server1', 'admin'];
const rules = [
  ...['categories', 'menuItems', 'films', 'theaters', 'showings'].map(name => [`GET /${name}`, undefined, everyone]),
  ['GET /users', undefined, ['admin']],
  ['GET /users/1', undefined, ['me', 'admin']],
  ...['users', 'menuItems', 'films', 'theaters', 'showings', 'reservations', 'orders'].flatMap(name => {
    const allowed = name === 'orders' ? ['server1', 'admin'] : ['admin'];
    return [[`POST /${name}`, {}, allowed], [`PATCH /${name}/1`, {}, allowed], [`PUT /${name}/1`, {}, allowed], [`DELETE /${name}/1`, undefined, allowed]];
  }),
];
for (const [route, body, allowed] of rules) {
  test(`${route} allows ${allowed === everyone ? 'everyone' : allowed.join(' and ')}`, async (t) => {
    for (const as of everyone) {
      const api = await startApi(t); // A fresh database each time, because some of these change it
      const before = readDb();
      const { status } = await api(route, { as, body });
      if (allowed.includes(as)) {
        assert.ok(status < 300, `${as} got ${status}`);
      } else {
        assert.equal(status, as ? 401 : 403, `${as} got ${status}`);
        assert.deepEqual(readDb(), before);
      }
    }
    const open = await startApi(t, { skipAuth: true });
    assert.ok((await open(route, { body })).status < 300, 'skipAuth should allow it');
  });
}

test('/users hides passwords and card numbers', async (t) => {
  const api = await startApi(t);
  const as = 'admin';
  const card = { pan: '5555-5555-5555-9876' };
  for (const user of [
    (await api('GET /users', { as })).body[0],
    (await api('GET /users/1', { as })).body,
    (await api('POST /users', { as, body: { password: 'x', creditCard: card } })).body,
    (await api('PATCH /users/1', { as, body: { password: 'x', creditCard: card } })).body,
  ]) {
    assert.equal(user.password, '****');
    assert.match(user.creditCard.pan, /^\*{4} \*{4} \*{4} \d{4}$/);
  }
});

test('sending a masked user back to /users keeps the real password and card number', async (t) => {
  const api = await startApi(t);
  const before = readDb().users[0];
  for (const method of ['PATCH', 'PUT']) {
    const { body: masked } = await api('GET /users/1', { as: 'admin' });
    await api(`${method} /users/1`, { as: 'admin', body: { ...masked, first: 'Changed' } });
    assert.deepEqual(readDb().users[0], { ...before, first: 'Changed' });
  }
});

const login = (api, username, password) => api('POST /login', { body: { username, password } });

test('a user created through /users can log in', async (t) => {
  const api = await startApi(t);
  await api('POST /users', { as: 'admin', body: { username: 'new', password: 'secret' } });
  assert.notEqual(readDb().users.at(-1).password, 'secret');
  assert.equal((await login(api, 'new', 'secret')).status, 200);
});

for (const method of ['PATCH', 'PUT']) {
  test(`${method} /users/:id can change a password`, async (t) => {
    const api = await startApi(t);
    await api(`${method} /users/1`, { as: 'admin', body: { username: 'me', password: 'changed' } });
    assert.equal((await login(api, 'me', 'changed')).status, 200);
    assert.equal((await login(api, 'me', 'pass')).status, 401);
  });
}

test('/users rejects a non-text password', async (t) => {
  const api = await startApi(t);
  const before = readDb();
  for (const route of ['POST /users', 'PATCH /users/1', 'PUT /users/1'])
    for (const password of [123, null])
      assert.equal((await api(route, { as: 'admin', body: { password } })).status, 400);
  assert.deepEqual(readDb(), before);
});

test('logging in as a user who has no password is refused', async (t) => {
  const api = await startApi(t);
  await api('POST /users', { as: 'admin', body: { username: 'new' } });
  assert.equal((await login(api, 'new', 'anything')).status, 401);
});
