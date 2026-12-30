import { randomUUID } from 'node:crypto';

/** @param {import('pg').Pool} pool @param {number} offset @param {string|null} [slug] */
export async function listProjectComments(pool, offset, slug = null) {
  const { rows } = await pool.query(`
    SELECT c.id, c.body, c.created_at AS "createdAt", c.hidden_at AS "hiddenAt", u.name AS author,
      p.title, p.slug
    FROM project_comments c JOIN "user" u ON u.id = c.user_id JOIN projects p ON p.id = c.project_id
    WHERE $1::text IS NULL OR (p.slug = $1 AND p.status = 'published' AND c.hidden_at IS NULL)
    ORDER BY c.created_at DESC, c.id DESC LIMIT 26 OFFSET $2
  `, [slug, offset]);
  const comments = rows.slice(0, 25).map(({ id, body, createdAt, author, title, slug: projectSlug, hiddenAt }) =>
    slug ? { id, body, createdAt, author } : { id, body, createdAt, author, title, slug: projectSlug, hiddenAt });
  return { comments, nextOffset: rows.length > 25 && offset + 25 <= 100_000 ? offset + 25 : null };
}

/** @param {import('pg').Pool} pool @param {string} userId @param {string} slug @param {string} body */
export async function addProjectComment(pool, userId, slug, body) {
  const { rows: [comment] } = await pool.query(`
    INSERT INTO project_comments (id, project_id, user_id, body)
    SELECT $1, id, $2, $4 FROM projects WHERE slug = $3 AND status = 'published'
    RETURNING id
  `, [randomUUID(), userId, slug, body]);
  return comment;
}

/** @param {import('pg').Pool} pool @param {string} actor @param {string} id */
export async function hideProjectComment(pool, actor, id) {
  const { rows: [comment] } = await pool.query(`
    WITH hidden AS (
      UPDATE project_comments SET hidden_at = now() WHERE id = $1 AND hidden_at IS NULL
      RETURNING id, project_id
    ), audit AS (
      INSERT INTO audit_log (actor, action, target, details)
      SELECT $2, 'comment_hidden', project_id, jsonb_build_object('commentId', id) FROM hidden
    )
    SELECT id FROM hidden
  `, [id, actor]);
  return comment;
}
