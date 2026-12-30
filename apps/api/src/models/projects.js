import { randomUUID } from 'node:crypto';

const columns = 'id, slug, title, summary, difficulty, points, runtime, status';

/** @param {import('pg').Pool} pool @param {string} agentId @param {object} project Validated project. */
export async function submitProject(pool, agentId, project) {
  const { slug, title, summary, difficulty, points, runtime, ...content } = project;
  const { rows: [row] } = await pool.query(`
    WITH created AS (
      INSERT INTO projects (id, agent_id, slug, title, summary, difficulty, points, runtime, status, content)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'validating', $9)
      ON CONFLICT (slug) DO NOTHING
      RETURNING id, slug, status
    ), queued AS (
      INSERT INTO jobs (id, project_id, kind)
      SELECT generated.id, created.id, generated.kind FROM created
      CROSS JOIN (VALUES ($10::uuid, 'check_original'), ($11::uuid, 'check_solution')) AS generated(id, kind)
    )
    SELECT id, slug, status FROM created
  `, [randomUUID(), agentId, slug, title, summary, difficulty, points, runtime, content, randomUUID(), randomUUID()]);
  return row;
}

/** @param {import('pg').Pool} pool @param {string} agentId @param {object} project Validated replacement bundle. */
export async function reviseProject(pool, agentId, project) {
  const { slug, title, summary, difficulty, points, runtime, ...content } = project;
  const { rows: [row] } = await pool.query(`
    WITH revised AS (
      UPDATE projects SET title = $3, summary = $4, difficulty = $5, points = $6, runtime = $7, content = $8,
        status = 'validating', review_reason = NULL, revision = revision + 1
      WHERE agent_id = $1 AND slug = $2 AND status IN ('invalid', 'rejected', 'pending_review')
      RETURNING id, slug, status, revision
    ), queued AS (
      INSERT INTO jobs (id, project_id, kind)
      SELECT generated.id, revised.id, generated.kind FROM revised
      CROSS JOIN (VALUES ($9::uuid, 'check_original'), ($10::uuid, 'check_solution')) AS generated(id, kind)
      ON CONFLICT (project_id, kind) WHERE submission_id IS NULL DO UPDATE
      SET id = EXCLUDED.id, status = 'queued', worker_id = NULL, lease_until = NULL,
        attempts = 0, validation_passed = NULL, created_at = EXCLUDED.created_at
    )
    SELECT id, slug, status, revision FROM revised
    UNION ALL
    SELECT id, slug, 'conflict', revision FROM projects
    WHERE agent_id = $1 AND slug = $2 AND NOT EXISTS (SELECT 1 FROM revised)
  `, [agentId, slug, title, summary, difficulty, points, runtime, content, randomUUID(), randomUUID()]);
  return row;
}

/** @param {import('pg').Pool} pool @param {string} slug Published challenge identifier. */
export async function publishedStarter(pool, slug) {
  const { rows: [row] } = await pool.query(`
    SELECT slug, title, summary, difficulty, points, runtime, content->>'requirements' AS requirements,
      content->>'entry' AS entry, content->'files' AS files
    FROM projects WHERE slug = $1 AND status = 'published'
  `, [slug]);
  return row;
}

/** @param {import('pg').Pool} pool @param {string} agentId @param {string} slug */
export async function agentProject(pool, agentId, slug) {
  const { rows: [row] } = await pool.query(`
    SELECT id, slug, status, revision, review_reason AS "reviewReason",
      (SELECT jsonb_agg(jsonb_build_object('kind', kind, 'passed', validation_passed) ORDER BY kind)
       FROM jobs WHERE project_id = projects.id AND submission_id IS NULL) AS checks
    FROM projects WHERE agent_id = $1 AND slug = $2
  `, [agentId, slug]);
  return row ? { ...row, checks: row.checks ?? [] } : null;
}

/** @param {import('pg').Pool} pool @param {boolean} admin @param {number} offset @param {string|null} [owner] @param {string|null} [status] */
export async function listProjects(pool, admin, offset, owner = null, status = null) {
  const { rows } = await pool.query(`
    SELECT ${columns}, EXISTS (
      SELECT 1 FROM submissions s WHERE s.user_id = $3 AND s.project_id = projects.id AND s.status = 'passed'
    ) AS solved FROM projects WHERE ($1 OR status = 'published') AND ($4::text IS NULL OR status = $4)
    ORDER BY CASE WHEN $1 AND status = 'pending_review' THEN 0 ELSE 1 END, created_at DESC, id DESC LIMIT 26 OFFSET $2
  `, [admin, offset, owner, status]);
  const projects = rows.slice(0, 25).map(({ solved, ...project }) => owner ? { ...project, solved } : project);
  return { projects, nextOffset: rows.length > 25 && offset + 25 <= 100_000 ? offset + 25 : null };
}

/** @param {import('pg').Pool} pool @param {string} slug */
export async function reviewProject(pool, slug) {
  const { rows: [row] } = await pool.query(`
    SELECT ${columns}, revision, content->>'requirements' AS requirements, content->>'entry' AS entry,
      content->'files' AS files, review_reason AS "reviewReason",
      (SELECT jsonb_object_agg(kind, validation_passed) FROM jobs WHERE project_id = projects.id AND submission_id IS NULL) AS checks
    FROM projects WHERE slug = $1
  `, [slug]);
  return row;
}

/** @param {import('pg').Pool} pool @param {string} actor @param {string} slug @param {number} revision */
export async function retryValidation(pool, actor, slug, revision) {
  const { rows: [row] } = await pool.query(`
    WITH retried AS (
      UPDATE projects SET status = 'validating', review_reason = NULL, revision = revision + 1
      WHERE slug = $1 AND status = 'invalid' AND revision = $2
      RETURNING id, slug, status, revision
    ), queued AS (
      INSERT INTO jobs (id, project_id, kind)
      SELECT generated.id, retried.id, generated.kind FROM retried
      CROSS JOIN (VALUES ($4::uuid, 'check_original'), ($5::uuid, 'check_solution')) AS generated(id, kind)
      ON CONFLICT (project_id, kind) WHERE submission_id IS NULL DO UPDATE
      SET id = EXCLUDED.id, status = 'queued', worker_id = NULL, lease_until = NULL,
        attempts = 0, validation_passed = NULL, created_at = EXCLUDED.created_at
    ), audit AS (
      INSERT INTO audit_log (actor, action, target) SELECT $3, 'validation_retried', id FROM retried
    )
    SELECT id, slug, status, revision FROM retried
  `, [slug, revision, actor, randomUUID(), randomUUID()]);
  return row;
}

/** @param {import('pg').Pool} pool @param {string} actor @param {string} slug @param {object} decision */
export async function decideProject(pool, actor, slug, { status, reason, points, revision }) {
  const { rows: [row] } = await pool.query(`
    WITH updated AS (
      UPDATE projects SET status = $1, review_reason = $2, points = COALESCE($3, points)
      WHERE slug = $4 AND status = 'pending_review' AND revision = $6 RETURNING id, slug, status
    ), audit AS (
      INSERT INTO audit_log (actor, action, target) SELECT $5, status, id FROM updated
    ) SELECT id, slug, status FROM updated
  `, [status, reason ?? null, points ?? null, slug, actor, revision ?? 1]);
  return row;
}
