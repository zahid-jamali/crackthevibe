import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { migrate } from '../db/migrate.js';
import { readConfig } from '../src/config.js';
import { createPool } from '../src/models/database.js';
import { createApiServer } from '../src/server.js';

const origin = 'https://account.example.test';

test('API configuration fails closed without required values and production HTTPS', () => {
  assert.throws(() => readConfig({}), /DATABASE_URL.*APP_URL.*AUTH_SECRET/);
  assert.throws(() => readConfig({
    APP_URL: 'http://localhost:5173',
    DATABASE_URL: 'postgresql://localhost/app',
    AUTH_SECRET: randomBytes(32).toString('hex'),
    NODE_ENV: 'production',
  }), /APP_URL/);
});

test('account lifecycle, request validation, session isolation, and concurrent limits', {
  skip: process.env.TEST_DATABASE_URL || process.env.CI ? false : 'Set TEST_DATABASE_URL to run against PostgreSQL',
}, async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL, 'CI requires TEST_DATABASE_URL');
  const admin = createPool(process.env.TEST_DATABASE_URL);
  const schema = `test_${randomBytes(8).toString('hex')}`;
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.searchParams.set('options', `-c search_path=${schema}`);
  const pool = createPool(url.href);
  let server;
  let schemaCreated = false;
  t.after(async () => {
    try {
      if (server?.listening) await new Promise((done) => server.close(done));
      await pool.end();
      if (schemaCreated) await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    } finally {
      await admin.end();
    }
  });

  await admin.query(`CREATE SCHEMA ${schema}`);
  schemaCreated = true;
  await migrate(pool);
  await migrate(pool);
  const config = readConfig({ NODE_ENV: 'production', APP_URL: origin, DATABASE_URL: url.href, AUTH_SECRET: randomBytes(32).toString('hex') });
  server = createApiServer(config, pool).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/auth/`;

  function call(path, { body, cookie, source = origin, ip = '192.0.2.1' } = {}) {
    const headers = { 'X-Real-IP': ip };
    if (cookie) headers.Cookie = cookie;
    if (body) Object.assign(headers, { Origin: source, 'Content-Type': 'application/json' });
    return fetch(base + path, { method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body) });
  }

  const password = randomBytes(24).toString('hex');
  const alice = { name: 'Alice', email: 'Alice@example.test', password };
  const bob = { name: 'Bob', email: 'bob@example.test', password };
  assert.equal((await call('get-session')).status, 401);
  assert.equal((await call('sign-out', { body: {} })).status, 401);
  assert.equal((await call('list-sessions')).status, 404);
  assert.equal((await call('sign-up/email', { body: { ...alice, role: 'superadmin' } })).status, 400);
  assert.equal((await call('sign-up/email', { body: { ...alice, name: 'A'.repeat(5000) } })).status, 413);
  assert.equal((await call('sign-up/email', { body: alice, source: 'https://other.example.test' })).status, 403);

  const signedUp = await call('sign-up/email', { body: alice });
  assert.equal(signedUp.status, 201);
  assert.deepEqual(await signedUp.json(), { user: { name: 'Alice', email: 'alice@example.test' } });
  const cookieHeader = signedUp.headers.getSetCookie().find((cookie) => cookie.startsWith('__Secure-better-auth.session_token='));
  assert.match(cookieHeader, /;\s*Secure\b/i);
  assert.match(cookieHeader, /;\s*HttpOnly\b/i);
  assert.match(cookieHeader, /;\s*SameSite=Lax\b/i);
  assert.doesNotMatch(cookieHeader, /;\s*Domain=/i);
  const aliceCookie = cookieHeader.split(';')[0];
  const signedUpBob = await call('sign-up/email', { body: bob });
  assert.equal(signedUpBob.status, 201);
  const bobCookie = signedUpBob.headers.getSetCookie().find((cookie) => cookie.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
  assert.deepEqual(await (await call('get-session', { cookie: bobCookie })).json(), { user: { name: 'Bob', email: bob.email } });
  assert.equal((await call('sign-out', { body: { email: alice.email }, cookie: bobCookie })).status, 400);
  assert.equal((await call('get-session', { cookie: aliceCookie })).status, 200);
  assert.equal((await call('sign-out', { body: {}, cookie: aliceCookie })).status, 200);
  assert.equal((await call('get-session', { cookie: aliceCookie })).status, 401);
  assert.equal((await call('get-session', { cookie: bobCookie })).status, 200);

  const login = { email: alice.email, password };
  const signedIn = await call('sign-in/email', { body: login });
  assert.equal(signedIn.status, 200);
  assert.notEqual(signedIn.headers.getSetCookie()[0].split(';')[0], aliceCookie);
  assert.equal((await call('sign-in/email', { body: { ...login, password: 'incorrect password' } })).status, 401);

  const attempts = await Promise.all(Array.from({ length: 6 }, (_, index) =>
    call('sign-in/email', { body: {}, ip: `2001:db8:1:2::${index + 1}` })));
  assert.deepEqual(attempts.map((response) => response.status).sort(), [400, 400, 400, 400, 400, 429]);
  assert.ok(Number(attempts.find((response) => response.status === 429).headers.get('retry-after')) > 0);
});
