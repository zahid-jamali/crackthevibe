import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { readConfig } from './config.js';
import { sendError } from './controllers/auth.js';
import { createAuth } from './models/auth.js';
import { createPool } from './models/database.js';
import { createAuthRouter } from './routes/auth.js';
import { createProjectRouter } from './routes/projects.js';
import { servePreview } from './routes/preview.js';

/** @param {ReturnType<readConfig>} config @param {import('pg').Pool} pool */
export function createApiServer(config, pool) {
  const auth = createAuth(config, pool);
  const authRoute = createAuthRouter(config, pool, auth);
  const projectRoute = createProjectRouter(config, pool, auth);
  const previewHost = config.PREVIEW_URL && new URL(config.PREVIEW_URL).host;

  return createServer({ requestTimeout: 15_000, headersTimeout: 10_000, connectionsCheckingInterval: 1_000 }, (req, res) => {
    const requestId = randomUUID();
    res.setHeader('X-Request-Id', requestId);
    const route = previewHost && req.headers.host === previewHost
      ? (request, response) => servePreview(config, pool, request, response)
      : req.url.startsWith('/api/auth/') ? authRoute : projectRoute;
    route(req, res).catch(() => {
      console.error(`API request failed (${requestId})`);
      if (res.headersSent) return res.destroy();
      res.removeHeader('Set-Cookie');
      sendError(res, 500, 'INTERNAL_ERROR', 'Service is unavailable. Try again later.');
    });
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const config = readConfig(process.env);
  const pool = createPool(config.DATABASE_URL);
  pool.on('error', () => console.error('An idle PostgreSQL connection failed'));
  try {
    await pool.query('SELECT p.revision FROM projects p CROSS JOIN report_grades LIMIT 0');
  } catch {
    await pool.end();
    throw new Error('PostgreSQL is unavailable or migrations have not been applied');
  }

  const server = createApiServer(config, pool);
  server.listen(config.API_PORT, '127.0.0.1', () => console.log(`API listening on 127.0.0.1:${config.API_PORT}`));
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => server.close(() => pool.end()));
  }
}
