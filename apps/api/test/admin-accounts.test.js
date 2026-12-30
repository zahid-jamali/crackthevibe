import assert from 'node:assert/strict';
import { test } from 'node:test';
import { takeRequest } from '../src/models/rate-limits.js';
import { databaseTest, solutionFixture } from '../test-support/solution-fixture.js';

test('admin directory limits access and returns only account display fields', databaseTest, async (t) => {
  const { pool, call, account, superadmin } = await solutionFixture(t);
  const learner = await account('Directory learner');
  const reviewer = await superadmin();
  assert.equal((await call('admin/accounts')).status, 401);
  assert.equal((await call('admin/accounts', { cookie: learner.cookie })).status, 403);
  assert.equal((await call('admin/accounts?offset=-1', { cookie: reviewer })).status, 400);
  const response = await call('admin/accounts', { cookie: reviewer });
  assert.equal(response.status, 200);
  const page = await response.json();
  assert.equal(page.accounts.length, 2);
  assert.equal(page.accounts.find(({ email }) => email === learner.email).name, 'Directory learner');
  assert.deepEqual(Object.keys(page.accounts[0]).sort(), ['createdAt', 'email', 'id', 'name', 'role']);
  const ip = '192.0.2.70';
  for (let index = 0; index < 120; index++) await takeRequest(pool, 'projects-ip:admin', ip, 60, 120);
  assert.equal((await call('admin/accounts', { cookie: reviewer, ip })).status, 429);
});

test('the queue status filter stays within admin access', databaseTest, async (t) => {
  const { call, sample, superadmin, publishedFixture, submitProject } = await solutionFixture(t);
  await publishedFixture();
  await submitProject({ ...sample, slug: 'still-validating' });
  const reviewer = await superadmin();
  assert.equal((await call('admin/projects?status=validating')).status, 401);
  assert.equal((await call('projects?status=validating')).status, 400);
  assert.equal((await call('admin/projects?status=invalid&status=published', { cookie: reviewer })).status, 400);
  const filtered = await (await call('admin/projects?status=validating', { cookie: reviewer })).json();
  assert.deepEqual(filtered.projects.map(({ slug }) => slug), ['still-validating']);
});
