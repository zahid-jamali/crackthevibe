import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

try {
  const local = parseEnv(readFileSync(new URL('../../.env.local', import.meta.url), 'utf8'));
  for (const key of ['WEBSITE_URL', 'APP_URL', 'NEXT_TELEMETRY_DISABLED']) {
    if (process.env[key] === undefined && local[key] !== undefined) process.env[key] = local[key];
  }
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const config = {};

export default config;
