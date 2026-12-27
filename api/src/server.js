import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { readConfig } from './config.js';
import { sendError } from './controllers/auth.js';
import { createAuth } from './models/auth.js';
import { createPool } from './models/database.js';
import { createAuthRouter } from './routes/auth.js';

/** @param {ReturnType<readConfig>} config @param {import('pg').Pool} pool */
export function createApiServer(config, pool) {
  const route = createAuthRouter(config, pool, createAuth(config, pool));

  return createServer({ requestTimeout: 15_000, headersTimeout: 10_000, connectionsCheckingInterval: 1_000 }, (req, res) => {
    const requestId = randomUUID();
    res.setHeader('X-Request-Id', requestId);
    route(req, res).catch(() => {
      console.error(`Auth request failed (${requestId})`);
      if (res.headersSent) return res.destroy();
      res.removeHeader('Set-Cookie');
      sendError(res, 500, 'INTERNAL_ERROR', 'Account service is unavailable. Try again later.');
    });
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const config = readConfig(process.env);
  const pool = createPool(config.DATABASE_URL);
  pool.on('error', () => console.error('An idle PostgreSQL connection failed'));
  try {
    await pool.query('SELECT 1 FROM auth_rate_limits LIMIT 0');
  } catch {
    await pool.end();
    throw new Error('PostgreSQL is unavailable or the auth migration has not been applied');
  }

  const server = createApiServer(config, pool);
  server.listen(config.API_PORT, '127.0.0.1', () => console.log(`API listening on 127.0.0.1:${config.API_PORT}`));
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => server.close(() => pool.end()));
  }
}
