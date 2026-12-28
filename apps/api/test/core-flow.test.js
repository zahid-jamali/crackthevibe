import assert from 'node:assert/strict';
import { test } from 'node:test';
import { databaseTest, solutionFixture } from '../test-support/solution-fixture.js';
import { testProvider } from '../test-support/report-provider.js';
import { gradeNext } from '../src/grader/grade-next.js';

test('combined flow submits, validates, publishes, solves, grades a report and ranks the bonus', databaseTest, async (t) => {
  const { sample, call, account, superadmin, submitProject, claim, result, pool } = await solutionFixture(t);
  const services = { database: 'sqlite', llm: { response: 'Use standard shipping.' } };
  const submitted = await submitProject({ ...sample, services });
  assert.equal(submitted.status, 'validating');
  const reviewer = await superadmin();
  const decision = `admin/projects/${sample.slug}/decision`;
  assert.equal((await call(decision, { cookie: reviewer, body: { status: 'published', points: 125 } })).status, 409);
  for (let check = 0; check < 2; check++) {
    const job = await claim();
    assert.deepEqual(job.services, services);
    assert.equal((await result(job, job.kind === 'check_solution')).status, 200);
  }
  assert.equal((await call(decision, { cookie: reviewer, body: { status: 'published', points: 125 } })).status, 200);
  const solver = await account('Solver');
  const workspace = await (await call(`projects/${sample.slug}/workspace`, { cookie: solver.cookie })).json();
  assert.deepEqual(workspace.files, sample.files);
  const attempt = await call('submissions', { cookie: solver.cookie, body: {
    slug: sample.slug, files: sample.solution, report: 'Use an inclusive free-shipping threshold at 5000 cents.',
  } });
  assert.equal(attempt.status, 201);
  const { id } = await attempt.json();
  const job = await claim();
  assert.equal(job.kind, 'submission');
  assert.deepEqual(job.files, sample.solution);
  assert.deepEqual(job.services, services);
  assert.equal((await result(job, true)).status, 200);
  const grade = await (await call(`submissions/${id}`, { cookie: solver.cookie })).json();
  assert.equal(grade.status, 'passed');
  assert.equal(grade.points, 125);
  assert.equal(grade.reportStatus, 'queued');
  assert.equal((await (await call('leaderboard')).json()).entries[0].points, 125);
  const { config } = await testProvider(t, { score: {
    matched_issue_ids: [sample.issues[0].id], clarity: 10, valid_suggestions: 2,
  } });
  assert.equal(await gradeNext(pool, config), 'graded');
  const graded = await (await call(`submissions/${id}`, { cookie: solver.cookie })).json();
  assert.equal(graded.reportScore, 100);
  assert.equal(graded.reportBonus, 62);
  assert.equal(graded.points, 187);
  const catalog = await (await call('projects', { cookie: solver.cookie })).json();
  assert.equal(catalog.projects[0].solved, true);
  const ranking = await (await call('leaderboard')).json();
  assert.deepEqual(ranking.entries, [{ rank: 1, name: 'Solver', points: 187, solved: 1 }]);
});
