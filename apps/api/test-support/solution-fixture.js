import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { request } from 'node:http';
import { symmetricDecrypt } from 'better-auth/crypto';
import { migrate } from '../db/migrate.js';
import { createAuth } from '../src/models/auth.js';
import { readConfig } from '../src/config.js';
import { issueKey } from '../src/models/api-keys.js';
import { createPool } from '../src/models/database.js';
import { provisionSuperadmin } from '../src/models/superadmin.js';
import { createApiServer } from '../src/server.js';

export const databaseTest = {
  skip: process.env.TEST_DATABASE_URL || process.env.CI ? false : 'Set TEST_DATABASE_URL to run PostgreSQL tests',
  timeout: 30_000,
};

/** @param {import('node:test').TestContext} context @param {{ origin?: string, mode?: 'development'|'production', previewOrigin?: string }} [options] */
export async function solutionFixture(context, { origin = 'https://app.example.test', mode = 'production', previewOrigin } = {}) {
  assert.ok(process.env.TEST_DATABASE_URL, 'CI requires TEST_DATABASE_URL');
  const adminPool = createPool(process.env.TEST_DATABASE_URL);
  const schema = `solution_${randomBytes(8).toString('hex')}`;
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.searchParams.set('options', `-c search_path=${schema}`);
  const pool = createPool(url.href);
  let server;
  let schemaCreated = false;
  context.after(async () => {
    try {
      if (server?.listening) await new Promise((done) => server.close(done));
      await pool.end();
      if (schemaCreated) await adminPool.query(`DROP SCHEMA ${schema} CASCADE`);
    } finally {
      await adminPool.end();
    }
  });
  await adminPool.query(`CREATE SCHEMA ${schema}`);
  schemaCreated = true;
  await migrate(pool);
  const config = readConfig({ NODE_ENV: mode, APP_URL: origin, DATABASE_URL: url.href,
    AUTH_SECRET: randomBytes(32).toString('hex'), PREVIEW_URL: previewOrigin });
  server = createApiServer(config, pool).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/`;
  const sample = JSON.parse(await readFile(new URL('../../../examples/shipping-quotes.json', import.meta.url), 'utf8'));
  const agent = await issueKey(pool, 'agent', 'Test author');
  const worker = await issueKey(pool, 'worker', 'Test worker');

  function call(path, { cookie, token, body, zip, method = body === undefined && !zip ? 'GET' : 'POST', source = origin, ip = '192.0.2.21' } = {}) {
    return fetch(base + path, {
      method,
      headers: { 'X-Real-IP': ip, ...(cookie && { Cookie: cookie }), ...(token && { Authorization: `Bearer ${token}` }),
        ...((body !== undefined || zip) && { Origin: source, 'Content-Type': zip ? 'application/zip' : 'application/json' }) },
      body: zip ?? (body === undefined ? undefined : JSON.stringify(body)),
      signal: AbortSignal.timeout(7000),
    });
  }

  function callPreview(path, { host, method = 'GET' } = {}) {
    return new Promise((resolve, reject) => {
      const outgoing = request(new URL(path, base), {
        method, headers: host ? { Host: host } : undefined, signal: AbortSignal.timeout(7000),
      }, (incoming) => {
        const chunks = [];
        incoming.on('data', (chunk) => chunks.push(chunk));
        incoming.on('error', reject);
        incoming.on('end', () => resolve(new globalThis.Response(method === 'HEAD' ? null : Buffer.concat(chunks), {
          status: incoming.statusCode, headers: incoming.headers,
        })));
      });
      outgoing.on('error', reject);
      outgoing.end();
    });
  }

  function sessionCookie(response, name = 'session_token') {
    const prefix = origin.startsWith('https:') ? '__Secure-' : '';
    const entry = response.headers.getSetCookie().find((value) => value.startsWith(`${prefix}better-auth.${name}=`));
    assert.ok(entry, 'Expected authentication cookie');
    return entry.split(';')[0];
  }

  async function account(name) {
    const email = `${randomBytes(8).toString('hex')}@example.test`;
    const response = await call('auth/sign-up/email', { body: { name, email, password: randomBytes(24).toString('hex') } });
    assert.equal(response.status, 201);
    return { cookie: sessionCookie(response), email };
  }

  async function superadmin() {
    const credentials = { email: 'superadmin@example.test', password: randomBytes(24).toString('hex') };
    const id = await provisionSuperadmin(config, pool, { name: 'Reviewer', ...credentials });
    const initial = await call('auth/sign-in/email', { body: credentials });
    assert.equal(initial.status, 200);
    const pending = sessionCookie(initial);
    assert.equal((await call('auth/two-factor/enable', { cookie: pending, body: { password: credentials.password } })).status, 200);
    const auth = createAuth(config, pool);
    const { secretConfig } = await auth.$context;
    const { rows: [factor] } = await pool.query('SELECT secret FROM "twoFactor" WHERE "userId" = $1', [id]);
    const secret = await symmetricDecrypt({ key: secretConfig, data: factor.secret });
    const code = async () => (await auth.api.generateTOTP({ body: { secret } })).code;
    assert.equal((await call('auth/two-factor/confirm-enrollment', { cookie: pending, body: { code: await code() } })).status, 200);
    const challenge = await call('auth/sign-in/email', { body: credentials });
    assert.deepEqual(await challenge.json(), { twoFactorRequired: true });
    const result = await call('auth/two-factor/verify-totp', {
      cookie: sessionCookie(challenge, 'two_factor'), body: { code: await code() },
    });
    assert.equal(result.status, 200);
    return sessionCookie(result);
  }

  async function submitProject(project = sample) {
    const response = await call('agent/projects', { token: agent.token, body: project });
    assert.equal(response.status, 201);
    return response.json();
  }

  async function claim(token = worker.token) {
    const response = await call('worker/claim', { token, body: {} });
    assert.equal(response.status, 200);
    return response.json();
  }

  function result(job, passed, token = worker.token) {
    return call('worker/result', { token, body: { jobId: job.id, passed, tests: [{ name: 'Private test name', ok: passed }] } });
  }

  async function publishedFixture(project = sample) {
    const submitted = await submitProject(project);
    await pool.query('UPDATE projects SET status = $1 WHERE id = $2', ['published', submitted.id]);
    return submitted;
  }

  return { pool, sample, agent, worker, call, callPreview, account, superadmin, submitProject, claim, result, publishedFixture };
}
