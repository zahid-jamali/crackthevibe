import { randomUUID } from 'node:crypto';

/** @param {import('pg').Pool} pool */
export async function claimReport(pool) {
  await pool.query(`
    UPDATE report_grades SET status = 'error', lease_id = NULL, lease_until = NULL
    WHERE status = 'grading' AND attempts = 3 AND lease_until <= now()
  `);
  const { rows: [report] } = await pool.query(`
    WITH candidate AS (
      SELECT submission_id FROM report_grades
      WHERE attempts < 3 AND (status = 'queued' OR (status = 'grading' AND lease_until <= now()))
        AND available_at <= now()
      ORDER BY available_at, submission_id LIMIT 1 FOR UPDATE SKIP LOCKED
    ), claimed AS (
      UPDATE report_grades r SET status = 'grading', attempts = attempts + 1, lease_id = $1,
        lease_until = now() + interval '1 minute'
      FROM candidate c WHERE r.submission_id = c.submission_id
      RETURNING r.submission_id, r.project_id, r.lease_id
    )
    SELECT c.submission_id AS id, c.lease_id AS "leaseId", s.report,
      p.content->>'requirements' AS requirements, p.content->'issues' AS issues
    FROM claimed c JOIN submissions s ON s.id = c.submission_id JOIN projects p ON p.id = c.project_id
  `, [randomUUID()]);
  return report ?? null;
}

/** @param {import('pg').Pool} pool @param {{id: string, leaseId: string}} job @param {number|null} score */
export async function finishReport(pool, { id, leaseId }, score) {
  const { rowCount } = await pool.query(`
    UPDATE report_grades SET score = $3::integer,
      status = CASE WHEN $3::integer IS NOT NULL THEN 'graded' WHEN attempts < 3 THEN 'queued' ELSE 'error' END,
      available_at = now() + make_interval(secs => attempts * 15),
      lease_id = NULL, lease_until = NULL
    WHERE submission_id = $1 AND lease_id = $2 AND status = 'grading' AND lease_until > now()
  `, [id, leaseId, score]);
  return rowCount === 1;
}

/** @param {import('pg').Pool} pool @param {string} slug @param {number} offset */
export async function listReportGrades(pool, slug, offset) {
  const { rows } = await pool.query(`
    SELECT s.id, s.report, r.status, r.score, r.bonus_points AS "bonusPoints"
    FROM report_grades r JOIN submissions s ON s.id = r.submission_id JOIN projects p ON p.id = r.project_id
    WHERE p.slug = $1 ORDER BY s.created_at DESC, s.id DESC LIMIT 26 OFFSET $2
  `, [slug, offset]);
  return { reports: rows.slice(0, 25), nextOffset: rows.length > 25 && offset + 25 <= 100_000 ? offset + 25 : null };
}

/** @param {import('pg').Pool} pool @param {string} actor @param {string} id @param {{ score: number, reason: string }} input */
export async function overrideReportGrade(pool, actor, id, { score, reason }) {
  const { rows: [grade] } = await pool.query(`
    WITH previous AS (
      SELECT submission_id, project_id, score FROM report_grades
      WHERE submission_id = $1 AND status IN ('graded', 'error') FOR UPDATE
    ), updated AS (
      UPDATE report_grades r SET score = $2, status = 'graded' FROM previous p
      WHERE r.submission_id = p.submission_id
      RETURNING r.submission_id, r.project_id, r.score, r.bonus_points, p.score AS previous_score
    ), recorded AS (
      INSERT INTO audit_log (actor, action, target, submission_id, details)
      SELECT $3, 'report_score_override', project_id, submission_id,
        jsonb_build_object('previousScore', previous_score, 'score', score, 'reason', $4::text) FROM updated
    )
    SELECT submission_id AS id, score, bonus_points AS "bonusPoints" FROM updated
  `, [id, score, actor, reason]);
  return grade ?? null;
}
