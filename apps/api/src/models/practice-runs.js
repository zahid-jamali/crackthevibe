import { randomUUID } from 'node:crypto';
import { projectForDraft } from './submissions.js';

/** @param {import('pg').Pool} pool @param {string} owner @param {object} input */
export async function createPracticeRun(pool, owner, { slug, files, request }) {
  const project = await projectForDraft(pool, slug, files);
  if (!project.id) return project;
  const { rows: [row] } = await pool.query(`
    INSERT INTO practice_runs (id, user_id, project_id, status, files, request, expires_at)
    SELECT $1, $2, id, 'queued', $4::jsonb, $5::jsonb, now() + interval '5 minutes'
    FROM projects WHERE id = $3 AND status = 'published'
    ON CONFLICT (user_id) DO UPDATE SET
      id = EXCLUDED.id, project_id = EXCLUDED.project_id, status = 'queued', files = EXCLUDED.files,
      request = EXCLUDED.request, result = NULL, worker_id = NULL, created_at = EXCLUDED.created_at, expires_at = EXCLUDED.expires_at
    WHERE practice_runs.status IN ('finished', 'error') OR practice_runs.expires_at <= now()
    RETURNING id, status
  `, [randomUUID(), owner, project.id, JSON.stringify(files), request]);
  return row ?? { status: 'conflict' };
}

/** @param {import('pg').Pool} pool @param {string} owner @param {string} slug */
export async function readPracticeRun(pool, owner, slug) {
  const { rows: [row] } = await pool.query(`
    SELECT r.id,
      CASE WHEN r.status IN ('queued', 'running') AND r.expires_at <= now() THEN 'error' ELSE r.status END AS status,
      r.result
    FROM practice_runs r JOIN projects p ON p.id = r.project_id
    WHERE r.user_id = $1 AND p.slug = $2 AND p.status = 'published'
  `, [owner, slug]);
  return row ?? null;
}

/** @param {import('pg').Pool} pool @param {string} worker @param {boolean} terminal */
export async function claimPracticeRun(pool, worker, terminal) {
  await pool.query(`
    UPDATE practice_runs SET status = 'error', files = NULL, request = NULL, worker_id = NULL
    WHERE status IN ('queued', 'running') AND expires_at <= now()
  `);
  const { rows: [row] } = await pool.query(`
    WITH selected AS (
      SELECT r.id FROM practice_runs r JOIN projects p ON p.id = r.project_id
      WHERE r.status = 'queued' AND r.expires_at > now() AND p.status = 'published'
        AND ($2 OR r.request->>'mode' IS DISTINCT FROM 'terminal')
      ORDER BY r.created_at, r.id FOR UPDATE OF r SKIP LOCKED LIMIT 1
    ), claimed AS (
      UPDATE practice_runs r SET status = 'running', worker_id = $1, expires_at = now() + interval '90 seconds'
      FROM selected WHERE r.id = selected.id RETURNING r.id, r.project_id, r.files, r.request
    )
    SELECT r.id, 'practice' AS kind, p.runtime, p.content->>'entry' AS entry, r.files, r.request,
      p.content->'env' AS env, p.content->'services' AS services
    FROM claimed r JOIN projects p ON p.id = r.project_id
  `, [worker, terminal]);
  return row;
}

/** @param {import('pg').Pool} pool @param {string} worker @param {{jobId: string, response?: object, error?: string}} outcome */
export async function finishPracticeRun(pool, worker, { jobId, response, error }) {
  const { rowCount } = await pool.query(`
    UPDATE practice_runs SET status = $3, result = $4, files = NULL, request = NULL, worker_id = NULL
    WHERE id = $1 AND worker_id = $2 AND status = 'running' AND expires_at > now()
      AND ($3 = 'error' OR COALESCE(request->>'mode', 'http') = COALESCE($4::jsonb->>'mode', 'http'))
  `, [jobId, worker, error ? 'error' : 'finished', response ?? { error }]);
  return rowCount === 1;
}
