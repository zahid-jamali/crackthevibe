import assert from 'node:assert/strict';
import { test } from 'node:test';
import { takeRequest } from '../src/models/rate-limits.js';
import { databaseTest, solutionFixture } from '../test-support/solution-fixture.js';

test('workspace exposes original files only on published challenges to signed-in users', databaseTest, async (t) => {
  const { sample, account, call, submitProject, pool } = await solutionFixture(t);
  const path = `projects/${sample.slug}/workspace`;
  const { cookie } = await account('Workspace user');
  const { id } = await submitProject();
  assert.equal((await call(path)).status, 401);
  assert.equal((await call(path, { cookie })).status, 404);
  assert.equal((await call('projects/UPPERCASE/workspace', { cookie })).status, 400);
  await pool.query('UPDATE projects SET status = $1 WHERE id = $2', ['published', id]);
  const response = await call(path, { cookie });
  assert.equal(response.status, 200);
  const workspace = await response.json();
  assert.deepEqual(workspace.files, sample.files);
  assert.equal(workspace.requirements, sample.requirements);
  assert.equal(workspace.summary, sample.summary);
  assert.equal(workspace.entry, sample.entry);
  assert.deepEqual(workspace.attempts, []);
  assert.deepEqual(Object.keys(workspace).sort(), ['attempts', 'draftOwner', 'entry', 'files', 'id', 'points', 'requirements', 'slug', 'summary', 'title']);
  for (let index = 0; index < 120; index++) await takeRequest(pool, 'projects-ip:user', '192.0.2.99', 60, 120);
  assert.equal((await call(path, { cookie, ip: '192.0.2.99' })).status, 429);
});
