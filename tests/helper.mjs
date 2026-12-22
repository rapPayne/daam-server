// Gives each test its own server and a fresh copy of a tiny database.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcrypt';

// Set before importing the app, because repository.mjs reads DB_FILE on import.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'daam-test-'));
const dbFile = process.env.DB_FILE = path.join(dir, 'database.json');
process.env.NODE_ENV = 'test'; // Turns off json-server's request log
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
console.log = console.warn = () => { }; // Keep test output readable

const { createApp } = await import('../app.mjs');

const password = bcrypt.hashSync('pass', 4); // Low cost = fast tests
const creditCard = { pan: '4111-1111-1111-1234', expiryMonth: 1, expiryYear: 2040 };
const makeUser = (id, username, roles) => ({
  id, username, password, first: username, last: 'Test', email: `${username}@example.com`, phone: `555-000${id}`,
  creditCard, adminUser: false, isServer: false, ...roles,
});

const fixture = {
  users: [makeUser(1, 'me'), makeUser(2, 'other'), makeUser(3, 'server1', { isServer: true }), makeUser(4, 'admin', { adminUser: true })],
  categories: ['entrees', 'desserts'],
  menuItems: [{ id: 1, name: 'Burger', price: 10, category: 'entrees' }, { id: 2, name: 'Pie', price: 5, category: 'desserts' }],
  orders: [
    { id: 1, userId: 1, status: 'new', creditCard, items: [{ id: 7, itemId: 1, price: 10, notes: 'No onions' }] },
    { id: 2, userId: 2, status: 'new' },
    { id: 3, userId: 1, status: 'completed', creditCard, items: [] },
  ],
  films: [{ id: 1, title: 'Chunnel' }, { id: 2, title: 'Other film' }],
  theaters: [{
    id: 1, name: 'John Wayne', tables: [
      { id: 1, table_number: 1, seats: [{ id: 1, seat_number: 1 }, { id: 2, seat_number: 2 }] },
      { id: 2, table_number: 2, seats: [{ id: 3, seat_number: 1 }] },
    ]
  }],
  // No "Z" on the times, so they're local, like the server's date filter
  showings: [
    { id: 1, film_id: 1, theater_id: 1, showing_time: '2040-01-15T18:00:00' },
    { id: 2, film_id: 1, theater_id: 1, showing_time: '2040-01-16T18:00:00' },
    { id: 3, film_id: 2, theater_id: 1, showing_time: '2040-01-15T18:00:00' },
  ],
  reservations: [
    { id: 1, showing_id: 1, seat_id: 1, user_id: 1, payment_key: 'pk_1' },
    { id: 2, showing_id: 1, seat_id: 3, user_id: 2, payment_key: 'pk_2' },
    { id: 3, showing_id: 2, seat_id: 1, user_id: 2, payment_key: 'pk_3' },
  ],
};

export const resetDb = () => fs.writeFileSync(dbFile, JSON.stringify(fixture));
export const readDb = () => JSON.parse(fs.readFileSync(dbFile));
export const ids = (records) => records.map(r => r.id);

/**
 * Starts a server that closes when the test ends. Returns a function for calling it:
 *   await api('PATCH /menuItems/1', { as: 'admin', body: { price: 3 } })
 * "as" logs in first. "headers" adds request headers.
 */
export async function startApi(t, options) {
  resetDb(); // Before createApp, because json-server loads the file only once
  const server = createApp(options).listen(0); // 0 = any free port
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });

  return async function api(route, { as, body, headers = {} } = {}) {
    const [method, url] = route.split(' ');
    if (as) {
      const login = await api('POST /login', { body: { username: as, password: 'pass' } });
      headers = { ...headers, Authorization: login.headers.get('authorization') };
    }
    const res = await fetch(`http://localhost:${server.address().port}${url}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(3000), // Fail instead of hanging if the server never answers
    });
    const text = await res.text();
    let data = text;
    try { data = JSON.parse(text); } catch { } // Error messages are plain text
    return { status: res.status, headers: res.headers, body: data };
  };
}
