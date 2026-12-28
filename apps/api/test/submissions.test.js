import assert from 'node:assert/strict';
import { test } from 'node:test';
import { issueKey } from '../src/models/api-keys.js';
import { takeRequest } from '../src/models/rate-limits.js';
import { databaseTest, solutionFixture } from '../test-support/solution-fixture.js';

test('submission validates exact paths, enforces ownership and limits concurrent attempts', databaseTest, async (t) => {
  const { sample, account, call, publishedFixture, pool } = await solutionFixture(t);
  const owner = await account('Owner');
  const other = await account('Other user');
  const body = { slug: sample.slug, files: sample.files, report: 'Notes for review' };
  await publishedFixture();
  assert.equal((await call('submissions', { body })).status, 401);
  assert.equal((await call('submissions', { body, cookie: owner.cookie, source: 'https://other.example.test' })).status, 403);
  assert.equal((await call('submissions', { body: { ...body, slug: 'not-published' }, cookie: owner.cookie })).status, 404);
  for (const files of [
    body.files.slice(1),
    [body.files[0], body.files[0], ...body.files.slice(2)],
    body.files.map((file, index) => index === 0 ? { ...file, path: 'EXTRA.js' } : file),
    body.files.map((file, index) => index === 0 ? { ...file, path: '../outside.js' } : file),
  ]) {
    assert.equal((await call('submissions', { body: { ...body, files }, cookie: owner.cookie })).status, 400);
  }
  assert.equal((await call('submissions', { body: { ...body, points: 10000 }, cookie: owner.cookie })).status, 400);
  const responses = await Promise.all([1, 2].map(() => call('submissions', { body, cookie: owner.cookie })));
  assert.deepEqual(responses.map(({ status }) => status).sort(), [201, 409]);
  const { id } = await responses.find(({ status }) => status === 201).json();
  assert.equal((await call(`submissions/${id}`)).status, 401);
  assert.equal((await call(`submissions/${id}`, { cookie: other.cookie })).status, 404);
  assert.equal((await call('submissions/invalid', { cookie: owner.cookie })).status, 400);
  const view = await (await call(`submissions/${id}`, { cookie: owner.cookie })).json();
  assert.equal(view.status, 'queued');
  assert.equal(view.reportSaved, true);
  assert.ok(!Object.hasOwn(view, 'files') && !Object.hasOwn(view, 'report'));
  const { rows: [otherAccount] } = await pool.query('SELECT id FROM "user" WHERE email = $1', [other.email]);
  for (let index = 0; index < 10; index++) await takeRequest(pool, 'solution-user', otherAccount.id, 600, 10, true);
  const limited = await call('submissions', { body, cookie: other.cookie });
  assert.equal(limited.status, 429);
  assert.ok(limited.headers.has('retry-after'));
  for (let index = 0; index < 120; index++) await takeRequest(pool, 'projects-ip:user', '192.0.2.99', 60, 120);
  assert.equal((await call(`submissions/${id}`, { cookie: owner.cookie, ip: '192.0.2.99' })).status, 429);
});

test('worker results are private, enforce lease ownership and end exhausted jobs', databaseTest, async (t) => {
  const { sample, account, call, publishedFixture, claim, result, worker, pool } = await solutionFixture(t);
  const user = await account('Sandbox user');
  const otherWorker = await issueKey(pool, 'worker', 'Second worker');
  await publishedFixture();
  const ids = async () => {
    const response = await call('submissions', { cookie: user.cookie, body: { slug: sample.slug, files: sample.solution } });
    assert.equal(response.status, 201);
    const { id } = await response.json();
    return id;
  };
  const first = await ids();
  const job = await claim();
  assert.deepEqual(job.files, sample.solution);
  assert.deepEqual(job.tests, sample.tests);
  assert.equal((await (await call(`submissions/${first}`, { cookie: user.cookie })).json()).status, 'running');
  assert.equal((await result(job, false, otherWorker.token)).status, 409);
  await pool.query("UPDATE jobs SET lease_until = now() - interval '1 second' WHERE id = $1", [job.id]);
  assert.equal((await result(job, true)).status, 409);
  const reassigned = await claim(otherWorker.token);
  assert.equal(reassigned.id, job.id);
  assert.equal((await result(job, true, worker.token)).status, 409);
  assert.equal((await result(reassigned, false, otherWorker.token)).status, 200);
  assert.equal((await result(reassigned, true, otherWorker.token)).status, 409);
  const failed = await (await call(`submissions/${first}`, { cookie: user.cookie })).json();
  assert.equal(failed.status, 'failed');
  assert.equal(failed.points, 0);
  assert.deepEqual(failed.checks, [false]);
  assert.ok(!JSON.stringify(failed).includes('Private test name'));
  const second = await ids();
  const expired = await claim();
  await pool.query("UPDATE jobs SET attempts = 3, lease_until = now() - interval '1 second' WHERE id = $1", [expired.id]);
  assert.equal((await call('worker/claim', { token: worker.token, body: {} })).status, 204);
  const exhausted = await (await call(`submissions/${second}`, { cookie: user.cookie })).json();
  assert.equal(exhausted.status, 'error');
  assert.equal(exhausted.points, 0);
  assert.deepEqual(exhausted.checks, []);
  const third = await ids();
  const infrastructureFailure = await claim();
  assert.equal((await call('worker/result', { token: worker.token, body: {
    jobId: infrastructureFailure.id, passed: false, tests: [], error: 'Private diagnostic',
  } })).status, 200);
  const unavailable = await (await call(`submissions/${third}`, { cookie: user.cookie })).json();
  assert.equal(unavailable.status, 'error');
  assert.ok(!JSON.stringify(unavailable).includes('Private diagnostic'));
});

test('leaderboard sums each solver’s best attempt per project and shows only public fields', databaseTest, async (t) => {
  const { sample, account, call, publishedFixture, claim, result, pool } = await solutionFixture(t);
  const alice = await account('Alice');
  const bob = await account('Bob');
  const second = { ...sample, slug: 'second-shipping', points: 75 };
  await publishedFixture();
  await publishedFixture(second);
  for (const [solver, slug, passed] of [[alice, sample.slug, true], [alice, sample.slug, true], [alice, second.slug, true], [bob, sample.slug, true], [bob, second.slug, false]]) {
    const response = await call('submissions', { cookie: solver.cookie, body: { slug, files: sample.files } });
    assert.equal(response.status, 201);
    assert.equal((await result(await claim(), passed)).status, 200);
  }
  assert.equal((await call('leaderboard?offset=-1')).status, 400);
  assert.deepEqual(await (await call('leaderboard')).json(), { entries: [
    { rank: 1, name: 'Alice', points: 175, solved: 2 }, { rank: 2, name: 'Bob', points: 100, solved: 1 },
  ], nextOffset: null });
  assert.deepEqual(await (await call('leaderboard?offset=1')).json(), {
    entries: [{ rank: 2, name: 'Bob', points: 100, solved: 1 }], nextOffset: null,
  });
  for (let index = 0; index < 120; index++) await takeRequest(pool, 'projects-ip:public', '192.0.2.99', 60, 120);
  assert.equal((await call('leaderboard', { ip: '192.0.2.99' })).status, 429);
});
