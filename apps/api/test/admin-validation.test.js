import assert from 'node:assert/strict';
import { test } from 'node:test';
import { takeRequest } from '../src/models/rate-limits.js';
import { databaseTest, solutionFixture } from '../test-support/solution-fixture.js';

test('admin reviews safe validation diagnostics and can queue an audited retry', databaseTest, async (t) => {
  const { sample, pool, call, account, superadmin, agent, worker, submitProject, claim, result } = await solutionFixture(t);
  const submitted = await submitProject();
  const admin = `admin/projects/${sample.slug}`;
  const retry = `${admin}/retry-validation`;
  const reviewer = await superadmin();
  const learner = await account('Learner');
  const body = { revision: 1 };
  assert.equal((await call(retry, { body })).status, 401);
  assert.equal((await call(retry, { cookie: learner.cookie, body })).status, 403);
  assert.equal((await call(retry, { cookie: reviewer, source: 'https://other.example.test', body })).status, 403);
  assert.equal((await call(retry, { cookie: reviewer, body: { revision: '1' } })).status, 400);
  assert.equal((await call(retry, { cookie: reviewer, body })).status, 409);

  const job = await claim();
  const failed = await call('worker/result', {
    token: worker.token, body: { jobId: job.id, passed: false, tests: [], error: 'challenge_unreachable' },
  });
  assert.equal(failed.status, 200);
  const detail = await (await call(admin, { cookie: reviewer })).json();
  assert.equal(detail.status, 'invalid');
  assert.match(detail.reviewReason, /tester could not connect/);
  assert.equal(detail.checks[job.kind], false);
  const agentStatus = await (await call(`agent/projects/${sample.slug}`, { token: agent.token })).json();
  assert.equal(agentStatus.reviewReason, detail.reviewReason);
  assert.equal((await call(`${admin}/decision`, {
    cookie: reviewer, body: { status: 'published', revision: 1, points: 100 },
  })).status, 409);

  const retries = await Promise.all([
    call(retry, { cookie: reviewer, body }), call(retry, { cookie: reviewer, body }),
  ]);
  assert.deepEqual(retries.map(({ status }) => status).sort(), [202, 409]);
  const { rows: [audit] } = await pool.query('SELECT actor, action FROM audit_log WHERE target = $1', [submitted.id]);
  assert.equal(audit.action, 'validation_retried');
  assert.equal((await result(job, false)).status, 409);
  const next = await (await call(admin, { cookie: reviewer })).json();
  assert.equal(next.revision, 2);
  assert.equal(next.reviewReason, null);
  assert.deepEqual(Object.values(next.checks), [null, null]);
  for (let index = 0; index < 2; index++) {
    const validation = await claim();
    assert.equal((await result(validation, validation.kind === 'check_solution')).status, 200);
  }
  const approve = (revision) => call(`${admin}/decision`, {
    cookie: reviewer, body: { status: 'published', revision, points: 100 },
  });
  assert.equal((await approve(1)).status, 409);
  assert.equal((await approve(2)).status, 200);
  for (let index = 0; index < 5; index++) await takeRequest(pool, 'validation-retry-admin', audit.actor, 600, 5, true);
  assert.equal((await call(retry, { cookie: reviewer, body })).status, 429);
});
