import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gradeNext } from '../src/grader/grade-next.js';
import { claimReport, finishReport } from '../src/models/report-grades.js';
import { databaseTest, solutionFixture } from '../test-support/solution-fixture.js';
import { testProvider } from '../test-support/report-provider.js';

async function completeAttempt(fixture, cookie, passed, report) {
  const response = await fixture.call('submissions', { cookie, body: {
    slug: fixture.sample.slug, files: fixture.sample.files, report,
  } });
  assert.equal(response.status, 201);
  const { id } = await response.json();
  assert.equal((await fixture.result(await fixture.claim(), passed)).status, 200);
  return id;
}

test('only the first report on a passing attempt reserves the bonus and owns one grading lease', databaseTest, async (t) => {
  const f = await solutionFixture(t);
  const { cookie } = await f.account('Reporter');
  await f.publishedFixture();
  const failed = await completeAttempt(f, cookie, false, 'Failed report');
  await completeAttempt(f, cookie, true);
  assert.equal(await claimReport(f.pool), null);
  const first = await completeAttempt(f, cookie, true, 'First eligible report');
  const later = await completeAttempt(f, cookie, true, 'Later report');
  const jobs = await Promise.all([claimReport(f.pool), claimReport(f.pool)]);
  const job = jobs.find(Boolean);
  assert.equal(jobs.filter(Boolean).length, 1);
  assert.equal(job.id, first);
  await f.pool.query("UPDATE report_grades SET lease_until = now() - interval '1 second' WHERE submission_id = $1", [first]);
  const reclaimed = await claimReport(f.pool);
  assert.notEqual(reclaimed.leaseId, job.leaseId);
  assert.equal(await finishReport(f.pool, job, 100), false);
  assert.equal(await finishReport(f.pool, reclaimed, 95), true);
  assert.equal(await finishReport(f.pool, reclaimed, 100), false);
  const view = async (id) => (await f.call('submissions/' + id, { cookie })).json();
  assert.equal((await view(failed)).reportStatus, 'ineligible');
  assert.equal((await view(later)).reportStatus, 'already_counted');
  const graded = await view(first);
  assert.equal(graded.codePoints, 100);
  assert.equal(graded.reportBonus, 47);
  assert.equal(graded.points, 147);
  assert.ok(!JSON.stringify(graded).includes('First eligible report'));
});

test('failed provider attempts back off three times and preserve code points', databaseTest, async (t) => {
  const f = await solutionFixture(t);
  const { cookie } = await f.account('Retry user');
  await f.publishedFixture();
  const id = await completeAttempt(f, cookie, true, 'Report');
  const { config, calls } = await testProvider(t, { status: 503 });
  for (let attempt = 1; attempt <= 3; attempt++) {
    assert.equal(await gradeNext(f.pool, config), 'provider_failed');
    assert.equal(await gradeNext(f.pool, config), 'idle');
    await f.pool.query('UPDATE report_grades SET available_at = now() WHERE submission_id = $1', [id]);
  }
  assert.equal(calls.length, 3);
  assert.equal(await gradeNext(f.pool, config), 'idle');
  const result = await (await f.call('submissions/' + id, { cookie })).json();
  assert.equal(result.reportStatus, 'error');
  assert.equal(result.reportBonus, 0);
  assert.equal(result.points, 100);
});

test('only a verified superadmin can override a completed report and the decision is audited', databaseTest, async (t) => {
  const f = await solutionFixture(t);
  const learner = await f.account('Report learner');
  const reviewer = await f.superadmin();
  await f.publishedFixture();
  const id = await completeAttempt(f, learner.cookie, true, 'Manual review needed');
  const job = await claimReport(f.pool);
  assert.equal(await finishReport(f.pool, job, 75), true);
  const route = 'admin/report-grades/' + id + '/override';
  const body = { score: 90, reason: 'Manual review confirmed coverage' };
  assert.equal((await f.call(route, { body })).status, 401);
  assert.equal((await f.call(route, { body, cookie: learner.cookie })).status, 403);
  assert.equal((await f.call(route, { body, cookie: reviewer, source: 'https://untrusted.example.test' })).status, 403);
  assert.equal((await f.call(route, { body: { ...body, score: 101 }, cookie: reviewer })).status, 400);
  const listing = 'admin/projects/' + f.sample.slug + '/report-grades';
  assert.equal((await f.call(listing, { cookie: learner.cookie })).status, 403);
  const { reports } = await (await f.call(listing, { cookie: reviewer })).json();
  assert.deepEqual(reports, [{ id, report: 'Manual review needed', status: 'graded', score: 75, bonusPoints: 37 }]);
  const changed = await f.call(route, { body, cookie: reviewer });
  assert.equal(changed.status, 200);
  assert.deepEqual(await changed.json(), { id, score: 90, bonusPoints: 45 });
  const { rows: [audit] } = await f.pool.query('SELECT action, details FROM audit_log WHERE submission_id = $1', [id]);
  assert.equal(audit.action, 'report_score_override');
  assert.deepEqual(audit.details, { previousScore: 75, ...body });
  const { entries } = await (await f.call('leaderboard')).json();
  assert.equal(entries[0].points, 145);
});
