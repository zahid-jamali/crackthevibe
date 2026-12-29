import { randomUUID } from 'node:crypto';

const recent = `
  s.id, CASE WHEN s.status = 'queued' AND j.status = 'running' THEN 'running' ELSE s.status END AS status,
  s.points + COALESCE(r.bonus_points, 0) AS points, s.created_at AS "createdAt", s.finished_at AS "finishedAt"
`;

/** @param {import('pg').Pool} pool @param {string} owner @param {string} slug */
export async function openWorkspace(pool, owner, slug) {
  const { rows: [project] } = await pool.query(`
    SELECT id, slug, title, summary, points, content->>'requirements' AS requirements, content->>'entry' AS entry,
      content->'files' AS files FROM projects WHERE slug = $1 AND status = 'published'
  `, [slug]);
  if (!project) return null;
  const { rows: attempts } = await pool.query(`
    SELECT ${recent} FROM submissions s LEFT JOIN jobs j ON j.submission_id = s.id
    LEFT JOIN report_grades r ON r.submission_id = s.id
    WHERE s.project_id = $1 AND s.user_id = $2 ORDER BY s.created_at DESC, s.id DESC LIMIT 20
  `, [project.id, owner]);
  return { ...project, draftOwner: owner, attempts };
}

/** @param {import('pg').Pool} pool @param {string} slug @param {{path: string}[]} files */
export async function projectForDraft(pool, slug, files) {
  const { rows: [project] } = await pool.query(`
    SELECT id, ARRAY(SELECT file->>'path' FROM jsonb_array_elements(content->'files') AS file) AS paths
    FROM projects WHERE slug = $1 AND status = 'published'
  `, [slug]);
  if (!project) return { status: 'missing' };
  const originals = new Set(project.paths);
  const submitted = new Set(files.map(({ path }) => path));
  if (files.length !== originals.size || submitted.size !== originals.size || files.some(({ path }) => !originals.has(path))) {
    return { status: 'invalid_files' };
  }
  return project;
}

/** @param {import('pg').Pool} pool @param {string} owner @param {{ slug: string, files: Array<{ path: string, content: string }>, report?: string }} input */
export async function submitSolution(pool, owner, { slug, files, report }) {
  const project = await projectForDraft(pool, slug, files);
  if (!project.id) return project;
  const id = randomUUID();
  const { rowCount } = await pool.query(`
    WITH accepted AS (
      INSERT INTO submissions (id, user_id, project_id, files, report)
      SELECT $1, $2, id, $4::jsonb, $5 FROM projects WHERE id = $3 AND status = 'published'
      ON CONFLICT (user_id) WHERE status = 'queued' DO NOTHING
      RETURNING id, project_id
    )
    INSERT INTO jobs (id, project_id, kind, submission_id)
    SELECT $6, project_id, 'submission', id FROM accepted
  `, [id, owner, project.id, JSON.stringify(files), report || null, randomUUID()]);
  return rowCount ? { id, status: 'queued' } : { status: 'conflict' };
}

/** @param {import('pg').Pool} pool @param {string} owner @param {string} id */
export async function readSubmission(pool, owner, id) {
  const { rows: [result] } = await pool.query(`
    SELECT ${recent}, s.checks, s.report IS NOT NULL AS "reportSaved", p.slug, s.points AS "codePoints",
      COALESCE(r.bonus_points, 0) AS "reportBonus", r.score AS "reportScore",
      CASE WHEN s.report IS NULL THEN 'none' WHEN s.status = 'queued' THEN 'awaiting_tests'
        WHEN s.status <> 'passed' THEN 'ineligible' ELSE COALESCE(r.status, 'already_counted') END AS "reportStatus"
    FROM submissions s JOIN projects p ON p.id = s.project_id
    LEFT JOIN jobs j ON j.submission_id = s.id LEFT JOIN report_grades r ON r.submission_id = s.id
    WHERE s.id = $1 AND s.user_id = $2
  `, [id, owner]);
  return result ?? null;
}

/** @param {import('pg').Pool} pool @param {number} offset */
export async function leaderboard(pool, offset) {
  const { rows } = await pool.query(`
    WITH best AS (
      SELECT s.user_id, s.project_id, max(s.points + COALESCE(r.bonus_points, 0)) AS points
      FROM submissions s LEFT JOIN report_grades r ON r.submission_id = s.id
      WHERE s.status = 'passed' GROUP BY s.user_id, s.project_id
    ), totals AS (
      SELECT user_id, sum(points)::double precision AS points, count(*)::integer AS solved FROM best GROUP BY user_id
    )
    SELECT rank() OVER (ORDER BY t.points DESC, t.solved DESC)::integer AS rank, u.name, t.points, t.solved
    FROM totals t JOIN "user" u ON u.id = t.user_id
    ORDER BY t.points DESC, t.solved DESC, t.user_id LIMIT 26 OFFSET $1
  `, [offset]);
  return { entries: rows.slice(0, 25), nextOffset: rows.length > 25 && offset + 25 <= 100_000 ? offset + 25 : null };
}
