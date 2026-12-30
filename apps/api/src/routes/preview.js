import { z } from 'zod';
import { isProjectPath } from '@crackthevibe/challenge-contract';
import { sendError } from '../controllers/auth.js';
import { previewTypes, readPreviewFile } from '../models/workspace-previews.js';

const uuid = z.uuid();

/** @param {ReturnType<import('../config.js').readConfig>} config @param {import('pg').Pool} pool @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res */
export async function servePreview(config, pool, req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const [, id, path] = /^\/_preview\/([^/]+)\/([^?]+)(?:\?.*)?$/.exec(req.url) ?? [];
  const extension = path?.split('.').at(-1)?.toLowerCase();
  if (!['GET', 'HEAD'].includes(req.method) || !uuid.safeParse(id).success
    || !isProjectPath(path) || !Object.hasOwn(previewTypes, extension)) {
    return sendError(res, 404, 'NOT_FOUND', 'Preview file unavailable.');
  }
  const file = await readPreviewFile(pool, id, path);
  if (!file) return sendError(res, 404, 'NOT_FOUND', 'Preview file unavailable.');
  const assets = `${config.PREVIEW_URL}/_preview/${id}/`;
  res.setHeader('Content-Security-Policy',
    `default-src 'none'; script-src 'unsafe-inline' ${assets}; style-src 'unsafe-inline' ${assets}; img-src data: ${assets}; connect-src ${assets}; frame-ancestors ${config.APP_ORIGINS.join(' ')}; sandbox allow-scripts; form-action 'none'; base-uri 'none'; object-src 'none'`);
  res.setHeader('Access-Control-Allow-Origin', 'null');
  res.writeHead(200, { 'Content-Type': previewTypes[extension] });
  return res.end(req.method === 'HEAD' ? undefined : file.content);
}
