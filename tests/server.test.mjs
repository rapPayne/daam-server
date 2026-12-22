// Middleware and startup
import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { startApi, resetDb } from './helper.mjs';

test('/api is an optional prefix', async (t) => {
  const api = await startApi(t);
  assert.deepEqual((await api('GET /api/films')).body, (await api('GET /films')).body);
});

test('responses allow any origin and are not cached', async (t) => {
  const api = await startApi(t);
  const { headers } = await api('GET /films', { headers: { Origin: 'http://example.com' } });
  assert.ok(headers.get('access-control-allow-origin'));
  assert.equal(headers.get('cache-control'), 'no-cache');
});

test('files in public/ are served', async (t) => {
  const api = await startApi(t);
  const res = await api('GET /images/posters/1.jpg');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/jpeg');
});

test('delay slows every response', async (t) => {
  const api = await startApi(t, { delay: 100 });
  const start = performance.now();
  await api('GET /films');
  assert.ok(performance.now() - start >= 95); // Timers can fire slightly early
});

// Runs apiServer.mjs with the given flags. Swaps port 3008 for a free one so it can't clash with a running server.
async function runApiServer(t, ...flags) {
  resetDb();
  let server;
  const realListen = net.Server.prototype.listen;
  t.mock.method(net.Server.prototype, 'listen', function (port, callback) {
    assert.equal(port, 3008);
    server = this;
    return realListen.call(this, 0, callback);
  });
  const realArgv = process.argv;
  process.argv = ['node', 'apiServer.mjs', ...flags];
  t.after(() => { process.argv = realArgv; server.closeAllConnections(); server.close(); });
  await import(`../apiServer.mjs?${flags}`); // The query makes Node run the file again each time
  if (!server.listening) await once(server, 'listening');
  return `http://localhost:${server.address().port}`;
}

for (const [flags, status] of [[[], 403], [['--skipAuth'], 200], [['-s', '-d', '1'], 200], [['--delay', 'junk'], 403]]) {
  test(`apiServer.mjs ${flags.join(' ')} answers GET /orders with ${status}`, async (t) => {
    const url = await runApiServer(t, ...flags);
    assert.equal((await fetch(`${url}/orders`)).status, status);
  });
}

test('apiServer.mjs without a database stops and says how to create one', () => {
  const file = fileURLToPath(new URL('../apiServer.mjs', import.meta.url));
  // In a separate process because it exits
  const { status, stderr } = spawnSync(process.execPath, [file], {
    env: { ...process.env, DB_FILE: 'missing.json' }, encoding: 'utf8', timeout: 5000,
  });
  assert.equal(status, 1);
  assert.match(stderr, /npm run load-db/);
});
