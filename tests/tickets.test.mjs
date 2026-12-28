// Reservations and showings
process.env.TZ = 'America/Chicago'; // The date filter depends on the time zone, so fix it
import test from 'node:test';
import assert from 'node:assert/strict';
import { startApi, readDb, ids } from './helper.mjs';
import { parseDay } from '../routers/showings.router.mjs';

test('GET /reservations returns your own, or all for admins and skipAuth', async (t) => {
  const api = await startApi(t);
  assert.equal((await api('GET /reservations')).status, 401);
  assert.deepEqual(ids((await api('GET /reservations', { as: 'other' })).body), [2, 3]);
  assert.deepEqual(ids((await api('GET /reservations', { as: 'admin' })).body), [1, 2, 3]);
  const open = await startApi(t, { skipAuth: true });
  assert.deepEqual(ids((await open('GET /reservations')).body), [1, 2, 3]);
});

test('with skipAuth, a logged-in user gets everyone\'s orders but only their own reservations, as the labs need', async (t) => {
  const api = await startApi(t, { skipAuth: true });
  assert.deepEqual(ids((await api('GET /orders', { as: 'other' })).body), [1, 2, 3]);
  assert.deepEqual(ids((await api('GET /reservations', { as: 'other' })).body), [2, 3]);
});

test('GET /reservations/:id includes the film, showing, theater, and seat', async (t) => {
  const api = await startApi(t);
  const { status, body } = await api('GET /reservations/1', { as: 'admin' });
  assert.equal(status, 200);
  assert.equal(body.film.title, 'Chunnel');
  assert.equal(body.showing.id, 1);
  assert.equal(body.theater_name, 'John Wayne');
  assert.equal(body.table_number, 1);
  assert.deepEqual(body.seat, { id: 1, seat_number: 1 });
});

test('GET /reservations/:id refuses strangers and unknown ids', async (t) => {
  const api = await startApi(t);
  assert.equal((await api('GET /reservations/1')).status, 401);
  assert.equal((await api('GET /reservations/1', { as: 'other' })).status, 403);
  assert.equal((await api('GET /reservations/99', { as: 'me' })).status, 404);
  const open = await startApi(t, { skipAuth: true });
  assert.equal((await open('GET /reservations/1')).status, 200);
});

test('POST /buyTickets reserves each seat under one payment', async (t) => {
  const api = await startApi(t);
  const { status, body } = await api('POST /buyTickets', { as: 'me', body: { showing_id: 2, seats: [2, 3] } });
  assert.equal(status, 200);
  const payment_key = body[0].payment_key;
  assert.match(payment_key, /^pk_\d+$/);
  assert.deepEqual(body, [
    { id: 4, showing_id: 2, seat_id: 2, user_id: 1, payment_key },
    { id: 5, showing_id: 2, seat_id: 3, user_id: 1, payment_key },
  ]);
  assert.deepEqual(readDb().reservations.slice(-2), body);
});

test('POST /buyTickets buys nothing if any seat is already taken for that showing', async (t) => {
  const api = await startApi(t);
  assert.equal((await api('POST /buyTickets', { body: { showing_id: 1, seats: [2, 3] } })).status, 400); // 3 is taken
  assert.equal(readDb().reservations.length, 3);
  assert.equal((await api('POST /buyTickets', { body: { showing_id: 2, seats: [3] } })).status, 200); // Free at another showing
});

test('POST /buyTickets refuses a showing that does not exist', async (t) => {
  const api = await startApi(t);
  assert.equal((await api('POST /buyTickets', { body: { showing_id: 999, seats: [2] } })).status, 404);
  assert.equal((await api('POST /buyTickets', { body: { seats: [2] } })).status, 404);
  assert.equal(readDb().reservations.length, 3);
});

test('POST /buyTickets accepts a showing id sent as text', async (t) => {
  const api = await startApi(t);
  await api('POST /buyTickets', { as: 'me', body: { showing_id: '2', seats: [2] } });
  const { status, body } = await api('GET /reservations/4', { as: 'me' });
  assert.equal(status, 200);
  assert.equal(body.showing.id, 2);
});

test('POST /buyTickets works logged out, and reserves nothing without seats', async (t) => {
  const api = await startApi(t);
  assert.equal((await api('POST /buyTickets', { body: { showing_id: 2, seats: [2] } })).body[0].user_id, undefined);
  assert.equal((await api('POST /buyTickets', { body: { showing_id: 2 } })).status, 200);
  assert.equal(readDb().reservations.length, 4);
});

test('GET /showings/:id/reservations returns that showing\'s reservations', async (t) => {
  const api = await startApi(t);
  assert.deepEqual(ids((await api('GET /showings/1/reservations')).body), [1, 2]);
});

test('GET /showings/:film_id/:date returns that film\'s showings for the day', async (t) => {
  const api = await startApi(t);
  assert.deepEqual(ids((await api('GET /showings/1/2040-01-15')).body), [1]);
});

test('a showing belongs to its local day, from midnight to midnight', async (t) => {
  const api = await startApi(t, { skipAuth: true });
  // Chicago is 6 hours behind GMT in January
  const times = ['2040-01-20T05:59:59Z', '2040-01-20T06:00:00Z', '2040-01-21T05:59:59Z', '2040-01-21T06:00:00Z'];
  for (const showing_time of times) await api('POST /showings', { body: { film_id: 1, theater_id: 1, showing_time } });
  assert.deepEqual(ids((await api('GET /showings/1/2040-01-20')).body), [5, 6]);
});

test('GET /showings/:film_id/:date accepts a date without a year', async (t) => {
  const api = await startApi(t, { skipAuth: true });
  const now = new Date();
  await api('POST /showings', { body: { film_id: 1, theater_id: 1, showing_time: now } });
  const monthDay = now.toLocaleDateString('en-CA').slice(5);
  assert.deepEqual(ids((await api(`GET /showings/1/${monthDay}`)).body), [4]);
});

for (const date of ['2040-01-15T12:00:00', '2040-01-15T18:00:00.000Z', '01-15-2040', '1-5', '2040-1-5', '20400115', 'today', '2040-02-30', '2040-13-01', '02-30']) {
  test(`GET /showings/:film_id/:date rejects ${date}`, async (t) => {
    const api = await startApi(t);
    const res = await api(`GET /showings/1/${date}`);
    assert.equal(res.status, 400);
    assert.match(res.body, /YYYY-MM-DD or MM-DD/);
  });
}

test('a date without a year is this year, or next year if it was over six months ago', () => {
  const december = new Date(2026, 11, 25);
  assert.equal(parseDay('01-05', december), '2027-01-05');
  assert.equal(parseDay('12-24', december), '2026-12-24');
  assert.equal(parseDay('12-31', december), '2026-12-31');
  assert.equal(parseDay('01-05', new Date(2026, 2, 1)), '2026-01-05');
  assert.equal(parseDay('12-31', new Date(2026, 0, 2)), '2026-12-31');
  assert.equal(parseDay('02-29', new Date(2027, 11, 25)), '2028-02-29'); // Leap year
  assert.equal(parseDay('02-29', december), undefined);
});

test('owners can see their own reservation', async (t) => {
  const api = await startApi(t);
  assert.equal((await api('GET /reservations/1', { as: 'me' })).status, 200);
});

test('a reservation shows the right table and seat', async (t) => {
  const api = await startApi(t);
  const { body } = await api('GET /reservations/2', { as: 'admin' });
  assert.equal(body.table_number, 2);
  assert.deepEqual(body.seat, { id: 3, seat_number: 1 });
});

test('a reservation for a seat that does not exist still loads', async (t) => {
  const api = await startApi(t);
  await api('POST /buyTickets', { as: 'me', body: { showing_id: 1, seats: [999] } });
  const { status, body } = await api('GET /reservations/4', { as: 'me' });
  assert.equal(status, 200);
  assert.equal(body.seat, undefined);
});
