import assert from 'node:assert/strict';
import { test } from 'node:test';
import { issueKey } from '../src/models/api-keys.js';
import { databaseTest, solutionFixture } from '../test-support/solution-fixture.js';

test('agent revisions revalidate the bundle and prevent stale admin decisions', databaseTest, async (t) => {
  const { pool, call, sample, agent, worker, superadmin, submitProject, claim, result } = await solutionFixture(t);
  const other = await issueKey(pool, 'agent', 'Second author');
  const project = `agent/projects/${sample.slug}`;
  const admin = `admin/projects/${sample.slug}`;
  const revise = (token, body = sample) => call(project, { method: 'PUT', token, body });
  const created = await submitProject();
  assert.equal((await revise()).status, 401);
  assert.equal((await revise(worker.token)).status, 401);
  assert.equal((await revise(other.token)).status, 404);
  assert.equal((await revise(agent.token, { ...sample, slug: 'different' })).status, 400);
  assert.equal((await revise(agent.token)).status, 409);
  assert.equal((await call(`${project}/starter`, { token: other.token })).status, 404);

  const oldJobs = [await claim(), await claim()];
  for (const job of oldJobs) assert.equal((await result(job, job.kind === 'check_solution')).status, 200);
  const reviewer = await superadmin();
  assert.equal((await call(project, { method: 'PUT', cookie: reviewer, body: sample })).status, 401);
  const initial = await (await call(admin, { cookie: reviewer })).json();
  assert.equal(initial.revision, 1);
  const updated = { ...sample, title: 'Revised challenge', files: sample.files.map((file) => ({
    ...file, content: `${file.content}\n`,
  })) };
  const revisions = await Promise.all([revise(agent.token, updated), revise(agent.token, updated)]);
  assert.deepEqual(revisions.map(({ status }) => status).sort(), [200, 409]);
  assert.deepEqual(await revisions.find(({ status }) => status === 200).json(), {
    id: created.id, slug: sample.slug, status: 'validating', revision: 2,
  });
  const waiting = await (await call(project, { token: agent.token })).json();
  assert.deepEqual(waiting.checks.map(({ passed }) => passed), [null, null]);
  assert.equal((await result(oldJobs[0], false)).status, 409);
  for (let index = 0; index < 2; index++) {
    const job = await claim();
    assert.ok(oldJobs.every(({ id }) => id !== job.id));
    if (job.kind === 'check_original') assert.deepEqual(job.files, updated.files);
    assert.equal((await result(job, job.kind === 'check_solution')).status, 200);
  }
  const decision = (revision) => call(`${admin}/decision`, {
    cookie: reviewer, body: { status: 'published', points: 125, revision },
  });
  assert.equal((await decision(1)).status, 409);
  assert.equal((await decision(2)).status, 200);
  assert.equal((await revise(agent.token)).status, 409);

  assert.equal((await call(`${project}/starter`)).status, 401);
  const response = await call(`${project}/starter`, { token: other.token });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    slug: sample.slug, title: updated.title, summary: sample.summary, difficulty: sample.difficulty,
    points: 125, runtime: sample.runtime, requirements: sample.requirements, entry: sample.entry, files: updated.files,
  });
  assert.equal((await call('agent/projects')).status, 401);
  assert.equal((await call('agent/projects?offset=-1', { token: other.token })).status, 400);
  const catalog = await (await call('agent/projects', { token: other.token })).json();
  assert.deepEqual(catalog.projects.map(({ slug }) => slug), [sample.slug]);
});

test('rejected and invalid challenges can be revised and validation starts clean', databaseTest, async (t) => {
  const { call, sample, agent, superadmin, submitProject, claim, result } = await solutionFixture(t);
  await submitProject();
  const project = `agent/projects/${sample.slug}`;
  const revise = () => call(project, { method: 'PUT', token: agent.token, body: sample });
  const invalid = await claim();
  assert.equal((await result(invalid, invalid.kind === 'check_original')).status, 200);
  assert.equal((await (await call(project, { token: agent.token })).json()).status, 'invalid');
  assert.equal((await revise()).status, 200);

  for (let index = 0; index < 2; index++) {
    const job = await claim();
    assert.equal((await result(job, job.kind === 'check_solution')).status, 200);
  }
  const reviewer = await superadmin();
  const rejection = await call(`admin/projects/${sample.slug}/decision`, {
    cookie: reviewer, body: { status: 'rejected', reason: 'Clarify free shipping requirements.', revision: 2 },
  });
  assert.equal(rejection.status, 200);
  assert.equal((await (await call(project, { token: agent.token })).json()).reviewReason, 'Clarify free shipping requirements.');

  assert.equal((await revise()).status, 200);
  const status = await (await call(project, { token: agent.token })).json();
  assert.equal(status.revision, 3);
  assert.equal(status.reviewReason, null);
  assert.deepEqual(status.checks.map(({ passed }) => passed), [null, null]);
});

test('agent catalog, starter downloads and revisions share the key rate limit', databaseTest, async (t) => {
  const { call, sample, agent, publishedFixture } = await solutionFixture(t);
  await publishedFixture();
  for (let index = 0; index < 29; index++) {
    assert.equal((await call('agent/projects', { token: agent.token })).status, 200);
  }
  const project = `agent/projects/${sample.slug}`;
  const download = await call(`${project}/starter`, { token: agent.token });
  const update = await call(project, { token: agent.token, method: 'PUT', body: sample });
  const catalog = await call('agent/projects', { token: agent.token });
  for (const response of [download, update, catalog]) {
    assert.equal(response.status, 429);
    assert.ok(Number(response.headers.get('Retry-After')) > 0);
  }
});
