// Reservations and showings
process.env.TZ = 'America/Chicago'; // The date filter depends on the time zone, so fix it
import test from 'node:test';
import assert from 'node:assert/strict';
import { startApi, readDb, ids } from './helper.mjs';

test('GET /reservations returns your own, or all for admins and skipAuth', async (t) => {
  const api = await startApi(t);
  assert.equal((await api('GET /reservations')).status, 403);
  assert.deepEqual(ids((await api('GET /reservations', { as: 'other' })).body), [2, 3]);
  assert.deepEqual(ids((await api('GET /reservations', { as: 'admin' })).body), [1, 2, 3]);
  const open = await startApi(t, { skipAuth: true });
  assert.deepEqual(ids((await open('GET /reservations')).body), [1, 2, 3]);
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
  assert.deepEqual(ids((await api('GET /showings/1/2040-01-15T12:00:00')).body), [1]);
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

// Known bugs. Each describes the correct behavior; remove "todo" once it's fixed.

test('a plain date means that day in the server\'s time zone', { todo: 'read as UTC, so the US gets the day before' }, async (t) => {
  const api = await startApi(t);
  assert.deepEqual(ids((await api('GET /showings/1/2040-01-15')).body), [1]);
});
