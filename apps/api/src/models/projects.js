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

/** @param {import('pg').Pool} pool @param {string} agentId @param {string} slug */
export async function agentProject(pool, agentId, slug) {
  const { rows: [row] } = await pool.query(`
    SELECT id, slug, status, review_reason AS "reviewReason" FROM projects WHERE agent_id = $1 AND slug = $2
  `, [agentId, slug]);
  if (!row) return null;
  const { rows: checks } = await pool.query(`
    SELECT kind, validation_passed AS passed FROM jobs WHERE project_id = $1 AND submission_id IS NULL ORDER BY kind
  `, [row.id]);
  return { ...row, checks };
}

/** @param {import('pg').Pool} pool @param {boolean} admin @param {number} offset @param {string|null} [owner] */
export async function listProjects(pool, admin, offset, owner = null) {
  const { rows } = await pool.query(`
    SELECT ${columns}, EXISTS (
      SELECT 1 FROM submissions s WHERE s.user_id = $3 AND s.project_id = projects.id AND s.status = 'passed'
    ) AS solved FROM projects WHERE ($1 OR status = 'published')
    ORDER BY created_at DESC, id DESC LIMIT 26 OFFSET $2
  `, [admin, offset, owner]);
  const projects = rows.slice(0, 25).map(({ solved, ...project }) => owner ? { ...project, solved } : project);
  return { projects, nextOffset: rows.length > 25 && offset + 25 <= 100_000 ? offset + 25 : null };
}

/** @param {import('pg').Pool} pool @param {string} slug */
export async function reviewProject(pool, slug) {
  const { rows: [row] } = await pool.query(`
    SELECT ${columns}, content->>'requirements' AS requirements, content->>'entry' AS entry,
      content->'files' AS files, review_reason AS "reviewReason",
      (SELECT jsonb_object_agg(kind, validation_passed) FROM jobs WHERE project_id = projects.id AND submission_id IS NULL) AS checks
    FROM projects WHERE slug = $1
  `, [slug]);
  return row;
}

/** @param {import('pg').Pool} pool @param {string} actor @param {string} slug @param {object} decision */
export async function decideProject(pool, actor, slug, { status, reason, points }) {
  const { rows: [row] } = await pool.query(`
    WITH updated AS (
      UPDATE projects SET status = $1, review_reason = $2, points = COALESCE($3, points)
      WHERE slug = $4 AND status = 'pending_review' RETURNING id, slug, status
    ), audit AS (
      INSERT INTO audit_log (actor, action, target) SELECT $5, status, id FROM updated
    ) SELECT id, slug, status FROM updated
  `, [status, reason ?? null, points ?? null, slug, actor]);
  return row;
}
