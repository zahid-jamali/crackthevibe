/** @param {import('pg').Pool} pool @param {string} workerId */
export async function claimJob(pool, workerId) {
  await pool.query(`
    WITH exhausted AS (
      UPDATE jobs SET status = 'done' WHERE kind = 'submission' AND status = 'running'
        AND attempts = 3 AND lease_until <= now() RETURNING submission_id
    )
    UPDATE submissions s SET status = 'error', finished_at = now()
    FROM exhausted e WHERE s.id = e.submission_id AND s.status = 'queued'
  `);
  await pool.query(`
    WITH exhausted AS (
      SELECT p.id, p.revision FROM projects p JOIN jobs j ON j.project_id = p.id
      WHERE p.status = 'validating' AND j.submission_id IS NULL AND j.status = 'running'
        AND j.attempts = 3 AND j.lease_until <= now()
    )
    UPDATE projects p SET status = 'invalid', review_reason = 'The worker did not finish validation after three attempts. Check worker availability, then retry validation.' FROM exhausted e
    WHERE p.id = e.id AND p.status = 'validating' AND p.revision = e.revision
  `);
  const { rows: [job] } = await pool.query(`
    WITH candidate AS (
      SELECT j.id FROM jobs j JOIN projects p ON p.id = j.project_id
      WHERE ((p.status = 'validating' AND j.submission_id IS NULL) OR j.submission_id IS NOT NULL)
        AND j.attempts < 3
        AND (j.status = 'queued' OR (j.status = 'running' AND j.lease_until <= now()))
      ORDER BY j.created_at, j.id FOR UPDATE OF j SKIP LOCKED LIMIT 1
    ), claimed AS (
      UPDATE jobs j SET status = 'running', worker_id = $1, attempts = attempts + 1,
        lease_until = now() + interval '5 minutes'
      FROM candidate WHERE j.id = candidate.id
      RETURNING j.id, j.kind, j.project_id, j.submission_id
    )
    SELECT j.id, j.kind, p.runtime, p.content->>'entry' AS entry,
      CASE j.kind WHEN 'check_original' THEN p.content->'files' WHEN 'check_solution' THEN p.content->'solution' ELSE s.files END AS files,
      p.content->'tests' AS tests, p.content->'env' AS env, p.content->'services' AS services
    FROM claimed j JOIN projects p ON p.id = j.project_id LEFT JOIN submissions s ON s.id = j.submission_id
  `, [workerId]);
  return job;
}

/** @param {import('pg').Pool} pool @param {string} workerId @param {string} jobId */
export async function extendJob(pool, workerId, jobId) {
  const { rowCount } = await pool.query(`
    UPDATE jobs SET lease_until = now() + interval '5 minutes'
    WHERE id = $1 AND worker_id = $2 AND status = 'running' AND lease_until > now()
  `, [jobId, workerId]);
  return rowCount > 0;
}

function validationFailure(kind, result) {
  if (result.error === 'challenge_unreachable') return 'The tester could not connect to the challenge. Check that the entry starts and listens on the supplied HOST and PORT.';
  if (result.error === 'sandbox_checks_unavailable') return 'The hidden suite did not complete with usable assertions. Check the test entry files and worker diagnostics.';
  if (result.error) return 'The worker could not complete the sandbox run. Check the worker service, then retry validation.';
  return kind === 'check_original'
    ? 'The hidden suite passed on the starter. The author needs a test that detects the reported bug.'
    : 'The reference solution failed a hidden check. The author needs to revise the solution or tests.';
}

/** @param {import('pg').Pool} pool @param {string} workerId @param {object} result */
export async function finishJob(pool, workerId, result) {
  const status = result.error ? 'error' : result.passed ? 'passed' : 'failed';
  const checks = result.error ? [] : result.tests.map(({ ok }) => ok);
  const graded = await pool.query(`
    WITH finished AS (
      UPDATE jobs SET status = 'done' WHERE id = $1 AND worker_id = $2 AND kind = 'submission'
        AND status = 'running' AND lease_until > now() RETURNING project_id, submission_id
    ), graded AS (
      UPDATE submissions s SET status = $3, checks = $4::jsonb,
        points = CASE WHEN $3 = 'passed' THEN p.points ELSE 0 END, finished_at = now()
      FROM finished f JOIN projects p ON p.id = f.project_id WHERE s.id = f.submission_id AND s.status = 'queued'
      RETURNING s.id, s.user_id, s.project_id, s.points, s.status, s.report
    ), queued AS (
      INSERT INTO report_grades (submission_id, user_id, project_id, base_points)
      SELECT id, user_id, project_id, points FROM graded WHERE status = 'passed' AND report IS NOT NULL
      ON CONFLICT (user_id, project_id) DO NOTHING
    )
    SELECT id FROM graded
  `, [result.jobId, workerId, status, JSON.stringify(checks)]);
  if (graded.rowCount) return true;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [job] } = await client.query(`
      SELECT j.project_id, j.kind FROM jobs j JOIN projects p ON p.id = j.project_id
      WHERE j.id = $1 AND j.worker_id = $2 AND j.submission_id IS NULL AND p.status = 'validating'
      FOR UPDATE OF p
    `, [result.jobId, workerId]);
    if (!job) {
      await client.query('ROLLBACK');
      return false;
    }
    const valid = !result.error && result.tests.length > 0
      && result.passed === (job.kind === 'check_solution');
    const { rowCount } = await client.query(`
      UPDATE jobs SET status = 'done', validation_passed = $3
      WHERE id = $1 AND worker_id = $2 AND status = 'running' AND lease_until > now()
    `, [result.jobId, workerId, valid]);
    if (rowCount) {
      await client.query(`
        UPDATE projects SET status = CASE WHEN $2 THEN 'pending_review' ELSE 'invalid' END, review_reason = $3
        WHERE id = $1 AND (NOT $2 OR NOT EXISTS (
          SELECT 1 FROM jobs WHERE project_id = $1 AND submission_id IS NULL AND validation_passed IS DISTINCT FROM true
        ))
      `, [job.project_id, valid, valid ? null : validationFailure(job.kind, result)]);
    }
    await client.query('COMMIT');
    return rowCount > 0;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
