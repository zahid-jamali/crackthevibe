import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import { symmetricDecrypt } from 'better-auth/crypto';
import { migrate } from '../db/migrate.js';
import { readConfig } from '../src/config.js';
import { createPool } from '../src/models/database.js';
import { createAuth } from '../src/models/auth.js';
import { issueKey } from '../src/models/api-keys.js';
import { takeRequest } from '../src/models/rate-limits.js';
import { provisionSuperadmin } from '../src/models/superadmin.js';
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
  timeout: 45_000,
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

  await t.test('superadmin provisioning requires enrollment and a TOTP-authenticated session', async (adminTest) => {
    const auth = createAuth(config, pool);
    const adminEmail = 'operator@example.test';
    const adminLogin = { email: adminEmail, password };
    const adminId = await provisionSuperadmin(config, pool, { ...adminLogin, name: 'Operator' });
    assert.equal((await pool.query('SELECT id FROM session WHERE "userId" = $1', [adminId])).rowCount, 0);
    await assert.rejects(provisionSuperadmin(config, pool, bob), /new account email/);
    await assert.rejects(provisionSuperadmin(config, pool, { ...adminLogin, name: 'Operator' }), /new account email/);

    const ip = '192.0.2.3';
    const request = (path, options) => call(path, { ip, ...options });
    function cookieFor(response, name) {
      return response.headers.getSetCookie().find((cookie) => cookie.startsWith(`__Secure-better-auth.${name}=`))?.split(';')[0];
    }

    assert.equal((await request('two-factor/enable', { body: { password } })).status, 401);
    assert.equal((await request('two-factor/enable', { body: { password }, cookie: bobCookie })).status, 403);
    assert.equal((await request('two-factor/confirm-enrollment', { body: { code: '000000' }, cookie: bobCookie })).status, 403);
    assert.equal((await request('two-factor/verify-totp', { body: { code: '000000' } })).status, 401);
    assert.equal((await request('two-factor/disable', { body: { password }, cookie: bobCookie })).status, 404);

    const pendingLogin = await request('sign-in/email', { body: adminLogin });
    assert.equal(pendingLogin.status, 200);
    const pendingCookie = cookieFor(pendingLogin, 'session_token');
    assert.ok(pendingCookie);
    assert.deepEqual(await (await request('get-session', { cookie: pendingCookie })).json(), {
      user: { name: 'Operator', email: adminEmail, needsTotpSetup: true },
    });
    const setup = { body: { password }, cookie: pendingCookie };
    assert.equal((await request('two-factor/enable', { ...setup, source: 'https://other.example.test' })).status, 403);
    assert.equal((await request('two-factor/enable', { ...setup, body: { password, skipVerification: true } })).status, 400);
    const enrollment = await request('two-factor/enable', setup);
    assert.equal(enrollment.status, 200);
    const enrollmentResult = await enrollment.json();
    assert.deepEqual(Object.keys(enrollmentResult), ['totpURI']);
    assert.equal(new URL(enrollmentResult.totpURI).protocol, 'otpauth:');

    const { rows: [factor] } = await pool.query('SELECT secret, verified FROM "twoFactor" WHERE "userId" = $1', [adminId]);
    assert.equal(factor.verified, false);
    const { secretConfig } = await auth.$context;
    const secret = await symmetricDecrypt({ key: secretConfig, data: factor.secret });
    const currentCode = async () => (await auth.api.generateTOTP({ body: { secret } })).code;
    const enrollmentCode = await currentCode();
    const confirm = await request('two-factor/confirm-enrollment', { body: { code: enrollmentCode }, cookie: pendingCookie });
    assert.equal(confirm.status, 200);
    assert.deepEqual(await confirm.json(), { signInRequired: true });
    assert.equal((await request('get-session', { cookie: pendingCookie })).status, 401);

    const loginResult = await request('sign-in/email', { body: adminLogin });
    assert.deepEqual(await loginResult.json(), { twoFactorRequired: true });
    const challenge = cookieFor(loginResult, 'two_factor');
    assert.ok(challenge);
    assert.ok(!cookieFor(loginResult, 'session_token') || cookieFor(loginResult, 'session_token').endsWith('='));
    assert.equal((await request('get-session', { cookie: challenge })).status, 401);
    assert.equal((await request('two-factor/verify-totp', { cookie: challenge, body: { code: await currentCode(), trustDevice: true } })).status, 400);

    const code = await currentCode();
    const wrong = `${(Number(code[0]) + 1) % 10}${code.slice(1)}`;
    assert.equal((await request('two-factor/verify-totp', { cookie: challenge, body: { code: wrong } })).status, 401);
    const verified = await request('two-factor/verify-totp', { cookie: challenge, body: { code: await currentCode() } });
    assert.equal(verified.status, 200);
    const adminCookie = cookieFor(verified, 'session_token');
    assert.ok(adminCookie);
    const expected = { user: { name: 'Operator', email: adminEmail, role: 'superadmin' } };
    assert.deepEqual(await verified.json(), expected);
    assert.deepEqual(await (await request('get-session', { cookie: adminCookie })).json(), expected);
    assert.equal((await request('two-factor/verify-totp', { cookie: challenge, body: { code: await currentCode() } })).status, 401);
    assert.equal((await request('two-factor/enable', { body: { password }, cookie: adminCookie, ip: '192.0.2.5' })).status, 403);

    await adminTest.test('agent ownership, sandbox job leases, admin review and public cards', async () => {
      const sample = JSON.parse(await readFile(new URL('../../../examples/shipping-quotes.json', import.meta.url), 'utf8'));
      const agent = await issueKey(pool, 'agent', 'Submitting agent');
      const otherAgent = await issueKey(pool, 'agent', 'Other agent');
      const firstWorker = await issueKey(pool, 'worker', 'First worker');
      const secondWorker = await issueKey(pool, 'worker', 'Second worker');
      const host = base.replace('/api/auth/', '');
      function api(path, { body, token, cookie, source = origin, ip: address = '192.0.2.10' } = {}) {
        return fetch(host + '/api/' + path, {
          method: body ? 'POST' : 'GET',
          headers: {
            'X-Real-IP': address,
            ...(token && { Authorization: `Bearer ${token}` }),
            ...(cookie && { Cookie: cookie }),
            ...(body && { Origin: source, 'Content-Type': 'application/json' }),
          },
          body: body && JSON.stringify(body),
        });
      }
      const agentProject = `agent/projects/${sample.slug}`;
      const review = `admin/projects/${sample.slug}`;
      const decision = review + '/decision';
      const publish = { status: 'published', points: 125 };
      const catalog = async () => (await api('projects')).json();
      const reviewAsAdmin = async () => (await api(review, { cookie: adminCookie })).json();

      assert.equal((await api('agent/projects', { body: sample })).status, 401);
      assert.equal((await api('agent/projects', { body: sample, token: firstWorker.token })).status, 401);
      assert.equal((await api('worker/claim', { body: {}, token: agent.token })).status, 401);
      assert.equal((await api('admin/projects')).status, 401);
      assert.equal((await api('admin/projects', { cookie: bobCookie })).status, 403);
      assert.equal((await api(decision, { body: publish, cookie: bobCookie })).status, 403);
      assert.equal((await api('projects?offset=-1')).status, 400);
      assert.equal((await api('agent/projects', { token: agent.token, body: {
        ...sample, files: [...sample.files, { path: '../unsafe.js', content: '' }],
      } })).status, 400);
      const oversized = await new Promise((resolve, reject) => {
        const upload = httpRequest(host + '/api/agent/projects', {
          method: 'POST',
          headers: { 'X-Real-IP': '192.0.2.10', Authorization: `Bearer ${agent.token}`,
            'Content-Type': 'application/json', 'Content-Length': 1_000_001 },
        }, (response) => { response.resume(); resolve(response.statusCode); });
        upload.on('error', reject);
        upload.end();
      });
      assert.equal(oversized, 413);

      const submitted = await api('agent/projects', { body: sample, token: agent.token });
      assert.equal(submitted.status, 201);
      assert.deepEqual(Object.keys(await submitted.json()).sort(), ['id', 'slug', 'status']);
      assert.equal((await api('agent/projects', { body: sample, token: agent.token })).status, 409);
      assert.equal((await api(agentProject, { token: otherAgent.token })).status, 404);
      assert.equal((await api(decision, { body: publish, cookie: adminCookie })).status, 409);
      assert.equal((await api(decision, { body: publish, cookie: adminCookie, source: 'https://elsewhere.example.test' })).status, 403);
      assert.deepEqual((await catalog()).projects, []);
      const metadata = await (await api(agentProject, { token: agent.token })).json();
      assert.equal(metadata.status, 'validating');
      assert.equal(metadata.checks.length, 2);
      for (const secret of ['solution', 'tests', 'issues', 'comments', 'env']) {
        assert.ok(!Object.hasOwn(await reviewAsAdmin(), secret));
        assert.ok(!Object.hasOwn(metadata, secret));
      }
      assert.equal((await reviewAsAdmin()).files.length, sample.files.length);

      const workerTokens = [firstWorker.token, secondWorker.token];
      const claimed = await Promise.all(workerTokens.map(async (token) => {
        const response = await api('worker/claim', { body: {}, token });
        assert.equal(response.status, 200);
        return response.json();
      }));
      assert.notEqual(claimed[0].id, claimed[1].id);
      assert.deepEqual(claimed.map(({ kind }) => kind).sort(), ['check_original', 'check_solution']);
      for (const [index, job] of claimed.entries()) {
        const passed = job.kind === 'check_solution';
        assert.deepEqual(job.files, passed ? sample.solution : sample.files);
        const body = { jobId: job.id, passed, tests: [{ name: 'Private assertion', ok: passed }] };
        assert.equal((await api('worker/heartbeat', { token: workerTokens[1 - index], body: { jobId: job.id } })).status, 409);
        assert.equal((await api('worker/heartbeat', { token: workerTokens[index], body: { jobId: job.id } })).status, 200);
        assert.equal((await api('worker/result', { token: workerTokens[1 - index], body })).status, 409);
        assert.equal((await api('worker/result', { token: workerTokens[index], body })).status, 200);
        assert.equal((await api('worker/result', { token: workerTokens[index], body })).status, 409);
      }
      const ready = await reviewAsAdmin();
      assert.equal(ready.status, 'pending_review');
      assert.deepEqual(ready.checks, { check_original: true, check_solution: true });
      assert.deepEqual((await catalog()).projects, []);
      assert.equal((await api(decision, { body: { status: 'published', points: 0 }, cookie: adminCookie })).status, 400);
      const publishing = await Promise.all(Array.from({ length: 2 }, () => api(decision, { body: publish, cookie: adminCookie })));
      assert.deepEqual(publishing.map((response) => response.status).sort(), [200, 409]);
      const { projects: [card] } = await catalog();
      assert.equal(card.slug, sample.slug);
      assert.equal(card.points, 125);
      assert.deepEqual(Object.keys(card).sort(), ['difficulty', 'id', 'points', 'runtime', 'slug', 'status', 'summary', 'title']);
      assert.equal((await pool.query('SELECT id FROM audit_log WHERE target = $1', [card.id])).rowCount, 1);

      const failedSample = { ...sample, slug: 'failed-shipping-quotes' };
      assert.equal((await api('agent/projects', { token: agent.token, body: failedSample })).status, 201);
      const failed = await (await api('worker/claim', { body: {}, token: firstWorker.token })).json();
      assert.equal((await api('worker/result', { token: firstWorker.token, body: {
        jobId: failed.id, passed: false, error: 'sandbox_checks_unavailable', tests: [],
      } })).status, 200);
      assert.equal((await (await api('agent/projects/' + failedSample.slug, { token: agent.token })).json()).status, 'invalid');
      assert.equal((await api('admin/projects/' + failedSample.slug + '/decision', { body: publish, cookie: adminCookie })).status, 409);
      assert.equal((await catalog()).projects.length, 1);

      const rejectedSample = { ...sample, slug: 'rejected-shipping-quotes' };
      assert.equal((await api('agent/projects', { token: agent.token, body: rejectedSample })).status, 201);
      for (let check = 0; check < 2; check++) {
        const job = await (await api('worker/claim', { body: {}, token: firstWorker.token })).json();
        const passed = job.kind === 'check_solution';
        assert.equal((await api('worker/result', { token: firstWorker.token, body: {
          jobId: job.id, passed, tests: [{ name: 'Private assertion', ok: passed }],
        } })).status, 200);
      }
      const rejection = await api('admin/projects/' + rejectedSample.slug + '/decision', {
        body: { status: 'rejected', reason: 'Clarify requirements.' }, cookie: adminCookie,
      });
      assert.equal(rejection.status, 200);
      const rejected = await (await api('agent/projects/' + rejectedSample.slug, { token: agent.token })).json();
      assert.equal(rejected.status, 'rejected');
      assert.equal(rejected.reviewReason, 'Clarify requirements.');
      assert.equal((await catalog()).projects.length, 1);

      for (let attempt = 0; attempt < 30; attempt++) await takeRequest(pool, 'agent', otherAgent.id, 3600, 30, true);
      const limited = await api(agentProject, { token: otherAgent.token });
      assert.equal(limited.status, 429);
      assert.ok(limited.headers.has('retry-after'));
    });

    await pool.query('UPDATE session SET "totpVerified" = false WHERE "userId" = $1', [adminId]);
    assert.equal((await request('get-session', { cookie: adminCookie })).status, 401);
    assert.equal((await request('get-session', { cookie: bobCookie })).status, 200);

    for (const [route, rejected] of [['enable', 401], ['confirm-enrollment', 401], ['verify-totp', 400]]) {
      const responses = await Promise.all(Array.from({ length: 6 }, () => request(`two-factor/${route}`, { body: {}, ip: '192.0.2.4' })));
      assert.deepEqual(responses.map((response) => response.status).sort(), [rejected, rejected, rejected, rejected, rejected, 429]);
      assert.ok(Number(responses.find((response) => response.status === 429).headers.get('retry-after')) > 0);
    }
  });
});
