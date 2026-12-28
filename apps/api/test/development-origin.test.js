import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { readConfig } from '../src/config.js';
import { databaseTest, solutionFixture } from '../test-support/solution-fixture.js';

test('development loopback alias signs in and signs out while other origins stay denied', databaseTest, async (t) => {
  const { call } = await solutionFixture(t, { mode: 'development', origin: 'http://127.0.0.1:5173' });
  const source = 'http://localhost:5173';
  const email = 'local-session@example.test';
  const password = randomBytes(24).toString('hex');
  const body = { email, password };
  assert.equal((await call('auth/sign-up/email', { source, body: { ...body, name: 'Local user' } })).status, 201);
  for (const badOrigin of ['http://localhost:3000', 'http://127.0.0.1.example.test:5173', 'https://localhost:5173', 'null']) {
    assert.equal((await call('auth/sign-in/email', { body, source: badOrigin })).status, 403);
  }
  const login = await call('auth/sign-in/email', { body, source });
  assert.equal(login.status, 200);
  const signed = login.headers.getSetCookie().find((value) => value.startsWith('better-auth.session_token='));
  assert.ok(signed);
  assert.doesNotMatch(signed, /Domain=/i);
  const cookie = signed.split(';')[0];
  assert.equal((await call('auth/get-session', { cookie })).status, 200);
  assert.equal((await call('auth/sign-out', { cookie, source, body: {} })).status, 200);
  assert.equal((await call('auth/get-session', { cookie })).status, 401);
});

test('production and non-loopback development each trust one configured origin', () => {
  const env = { DATABASE_URL: 'postgres://localhost/example', AUTH_SECRET: randomBytes(32).toString('hex') };
  assert.deepEqual(readConfig({ ...env, NODE_ENV: 'production', APP_URL: 'https://localhost:5173' }).APP_ORIGINS, ['https://localhost:5173']);
  assert.deepEqual(readConfig({ ...env, NODE_ENV: 'development', APP_URL: 'https://app.example.test' }).APP_ORIGINS, ['https://app.example.test']);
});
