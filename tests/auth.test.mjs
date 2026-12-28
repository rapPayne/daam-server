import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import { startApi, readDb } from './helper.mjs';

const newUser = { username: 'new', password: 'secret', email: 'new@example.com', phone: '555-9999' };
const account = { username: 'me2', password: 'changed', email: 'me2@example.com', phone: '555-1111', first: 'Me', last: 'Two' };
const getUser = (id) => readDb().users.find(u => u.id === id);

test('login returns a token and hides the password and card number', async (t) => {
  const api = await startApi(t);
  const res = await api('POST /login', { body: { username: 'me', password: 'pass' } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('authorization'), /^Bearer .+/);
  assert.equal(res.body.password, '****');
  assert.equal(res.body.creditCard.pan, '**** **** **** 1234');
});

test('the token hides the password and card number', async (t) => {
  const api = await startApi(t);
  const login = await api('POST /login', { body: { username: 'me', password: 'pass' } });
  const token = login.headers.get('authorization').split(' ')[1];
  const user = JSON.parse(Buffer.from(token.split('.')[1], 'base64url')); // Readable without the secret
  assert.equal(user.id, 1);
  assert.equal(user.password, '****');
  assert.equal(user.creditCard.pan, '**** **** **** 1234');
});

test('login rejects a bad username or password', async (t) => {
  const api = await startApi(t);
  assert.equal((await api('POST /login', { body: { username: 'nobody', password: 'pass' } })).status, 401);
  assert.equal((await api('POST /login', { body: { username: 'me', password: 'wrong' } })).status, 401);
});

test('login rejects a missing or non-text password', async (t) => {
  const api = await startApi(t);
  assert.equal((await api('POST /login', { body: { username: 'me' } })).status, 401);
  assert.equal((await api('POST /login', { body: { username: 'me', password: 123 } })).status, 401);
});

test('an invalid token counts as logged out', async (t) => {
  const api = await startApi(t);
  assert.equal((await api('GET /orders', { headers: { Authorization: 'Bearer junk' } })).status, 403);
});

test('register saves the user with a hashed password and logs them in', async (t) => {
  const api = await startApi(t);
  const res = await api('POST /register', { body: newUser });
  assert.equal(res.status, 200);
  assert.equal(res.body.id, 5);
  assert.equal(res.body.password, '****');
  assert.match(res.headers.get('authorization'), /^Bearer .+/);
  assert.ok(await bcrypt.compare('secret', getUser(5).password));
});

test('register saves only the fields we expect, and never the CVV', async (t) => {
  const api = await startApi(t);
  const card = { pan: '4222-2222-2222-5678', expiryMonth: 2, expiryYear: 2041 };
  const extras = { cvv: '123', favoriteColor: 'blue' };
  const res = await api('POST /register', { body: { ...newUser, first: 'New', last: 'User', imageUrl: '/new.jpg', ...card, ...extras } });
  assert.equal(res.body.creditCard.pan, '**** **** **** 5678');
  assert.equal(res.body.pan, undefined);

  const { password, ...saved } = getUser(5);
  const { password: sentPassword, ...expected } = newUser;
  assert.deepEqual(saved, {
    ...expected, id: 5, first: 'New', last: 'User', imageUrl: '/new.jpg', creditCard: card, adminUser: false, isServer: false,
  });
});

test('register accepts the card as creditCard or credit_card', async (t) => {
  const api = await startApi(t);
  const card = { pan: '4222-2222-2222-5678', expiryMonth: 2, expiryYear: 2041 };
  await api('POST /register', { body: { ...newUser, creditCard: { ...card, cvv: '123' } } });
  await api('POST /register', { body: { ...newUser, username: 'new2', email: 'new2@example.com', phone: '555-8888', credit_card: card } });
  assert.deepEqual(getUser(5).creditCard, card);
  assert.deepEqual(getUser(6).creditCard, card);
});

test('register lets many users leave out their email and phone', async (t) => {
  const api = await startApi(t);
  assert.equal((await api('POST /register', { body: { username: 'a', password: 'pass' } })).status, 200);
  assert.equal((await api('POST /register', { body: { username: 'b', password: 'pass' } })).status, 200);
});

test('register cannot create an admin or server', async (t) => {
  const api = await startApi(t);
  await api('POST /register', { body: { ...newUser, adminUser: true, isServer: true } });
  assert.equal(getUser(5).adminUser, false);
  assert.equal(getUser(5).isServer, false);
});

test('register ignores an id sent by the client', async (t) => {
  const api = await startApi(t);
  const before = getUser(1);
  assert.equal((await api('POST /register', { body: { ...newUser, id: 1 } })).body.id, 5);
  assert.equal(getUser(5).username, 'new');
  assert.deepEqual(getUser(1), before);
});

test('register requires a username and password', async (t) => {
  const api = await startApi(t);
  assert.equal((await api('POST /register', { body: { username: 'new' } })).status, 401);
  assert.equal((await api('POST /register', { body: { password: 'secret' } })).status, 401);
});

for (const [field, value] of Object.entries({ username: 'me', email: 'me@example.com', phone: '555-0001' })) {
  test(`register rejects a duplicate ${field}`, async (t) => {
    const api = await startApi(t);
    const res = await api('POST /register', { body: { ...newUser, [field]: value } });
    assert.equal(res.status, 400);
    assert.match(res.body, /already exists/);
    assert.equal(readDb().users.length, 4);
  });
}

test('users can update their own account but not promote themselves', async (t) => {
  const api = await startApi(t);
  const body = { ...account, pan: '5555-5555-5555-9876', adminUser: true, isServer: true };
  const res = await api('PATCH /account/1', { as: 'me', body });
  assert.equal(res.status, 200);
  assert.equal(res.body.creditCard.pan, '**** **** **** 9876');
  const saved = getUser(1);
  assert.equal(saved.username, 'me2');
  assert.ok(await bcrypt.compare('changed', saved.password));
  assert.equal(saved.adminUser, false);
  assert.equal(saved.isServer, false);
});

for (const cardField of ['creditCard', 'credit_card']) {
  test(`account update accepts a nested ${cardField}`, async (t) => {
    const api = await startApi(t);
    const card = { pan: '5555-5555-5555-9876', expiryMonth: 2, expiryYear: 2041 };
    await api('PATCH /account/1', { as: 'me', body: { ...account, [cardField]: card } });
    assert.deepEqual(getUser(1).creditCard, card);
  });
}

test('account update refuses a username, email, or phone that someone else has', async (t) => {
  const api = await startApi(t);
  for (const body of [{ username: 'admin' }, { email: 'admin@example.com' }, { phone: '555-0004' }]) {
    const res = await api('PATCH /account/1', { as: 'me', body });
    assert.equal(res.status, 400);
    assert.match(res.body, /already exists/);
  }
  assert.equal(getUser(1).username, 'me');
});

test('account update lets you send back your own username, email, and phone', async (t) => {
  const api = await startApi(t);
  const body = { username: 'me', email: 'me@example.com', phone: '555-0001', first: 'Joe' };
  assert.equal((await api('PATCH /account/1', { as: 'me', body })).status, 200);
  assert.equal(getUser(1).first, 'Joe');
});

test('account update is refused when logged out or for someone else', async (t) => {
  const api = await startApi(t);
  assert.equal((await api('PATCH /account/1', { body: account })).status, 403);
  assert.equal((await api('PATCH /account/2', { as: 'me', body: account })).status, 401);
});

test('skipAuth allows updating any account that exists', async (t) => {
  const api = await startApi(t, { skipAuth: true });
  assert.equal((await api('PATCH /account/2', { body: account })).status, 200);
  assert.equal((await api('PATCH /account/99', { body: account })).status, 400);
});

test('register and account update reject a non-text password', async (t) => {
  const api = await startApi(t);
  assert.equal((await api('POST /register', { body: { ...newUser, password: 123 } })).status, 400);
  assert.equal((await api('PATCH /account/1', { as: 'me', body: { password: 123 } })).status, 400);
});

test('account update keeps fields that were not sent', async (t) => {
  const api = await startApi(t);
  const before = readDb().users[0];
  assert.equal((await api('PATCH /account/1', { as: 'me', body: { first: 'Changed' } })).status, 200);
  assert.deepEqual(getUser(1), { ...before, first: 'Changed' });
  await api('PATCH /account/1', { as: 'me', body: { last: 'Changed too' } });
  assert.deepEqual(getUser(1), { ...before, first: 'Changed', last: 'Changed too' });
});

test('sending our own masked response back keeps the real password and card number', async (t) => {
  const api = await startApi(t);
  const before = getUser(1);
  const { body: masked } = await api('POST /login', { body: { username: 'me', password: 'pass' } }); // Password is ****
  const { body: maskedAgain } = await api('PATCH /account/1', { as: 'me', body: { ...masked, first: 'Changed' } }); // Now ***
  await api('PATCH /account/1', { as: 'me', body: maskedAgain });
  assert.deepEqual(getUser(1), { ...before, first: 'Changed' });
});

// Hashing a password takes a while. Changes made by other requests in the meantime must not be lost.
for (const [route, options] of [
  ['POST /register', { body: newUser }],
  ['PATCH /account/1', { body: { password: 'changed' } }],
  ['PATCH /users/1', { body: { password: 'changed' } }],
]) {
  test(`${route} does not undo a change made while it is hashing`, async (t) => {
    const api = await startApi(t, { skipAuth: true });
    const slow = api(route, options);
    await new Promise(resolve => setTimeout(resolve, 15)); // Let hashing start
    await api('PATCH /menuItems/1', { body: { price: 99 } });
    assert.equal((await slow).status, 200);
    assert.equal(readDb().menuItems[0].price, 99);
  });
}
