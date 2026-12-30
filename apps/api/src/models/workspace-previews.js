import { randomUUID } from 'node:crypto';
import { projectForDraft } from './submissions.js';

export const previewTypes = Object.freeze({
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
});

/** @param {import('pg').Pool} pool @param {string} owner @param {object} draft */
export async function createWorkspacePreview(pool, owner, { slug, files, entry }) {
  const project = await projectForDraft(pool, slug, files);
  if (!project.id) return project;
  const root = entry.slice(0, entry.lastIndexOf('/') + 1);
  const assets = files.filter(({ path }) => path.startsWith(root)
    && Object.hasOwn(previewTypes, (path.split('.').at(-1) ?? '').toLowerCase()));
  if (!assets.some(({ path }) => path === entry)) return { status: 'invalid_entry' };

  await pool.query(`
    WITH expired AS (
      SELECT id FROM workspace_previews WHERE expires_at <= now() ORDER BY expires_at LIMIT 32 FOR UPDATE SKIP LOCKED
    )
    DELETE FROM workspace_previews w USING expired WHERE w.id = expired.id
  `);
  const { rows: [preview] } = await pool.query(`
    INSERT INTO workspace_previews (id, user_id, project_id, files, expires_at)
    SELECT $2, $1, id, $4::jsonb, now() + interval '10 minutes' FROM projects WHERE id = $3 AND status = 'published'
    ON CONFLICT (user_id) DO UPDATE SET id = EXCLUDED.id, project_id = EXCLUDED.project_id,
      files = EXCLUDED.files, expires_at = EXCLUDED.expires_at
    RETURNING id, expires_at AS "expiresAt"
  `, [owner, randomUUID(), project.id, JSON.stringify(assets)]);
  return preview ?? { status: 'missing' };
}

/** @param {import('pg').Pool} pool @param {string} id @param {string} path */
export async function readPreviewFile(pool, id, path) {
  const { rows: [file] } = await pool.query(`
    SELECT asset->>'content' AS content
    FROM workspace_previews w JOIN projects p ON p.id = w.project_id
    CROSS JOIN LATERAL jsonb_array_elements(w.files) AS asset
    WHERE w.id = $1 AND w.expires_at > now() AND p.status = 'published' AND asset->>'path' = $2
  `, [id, path]);
  return file;
}
