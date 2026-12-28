import { z } from 'zod';
import { readConfig } from '../src/config.js';
import { issueKey } from '../src/models/api-keys.js';
import { createPool } from '../src/models/database.js';

const args = z.union([
  z.tuple([z.literal('create'), z.enum(['agent', 'worker']), z.string().trim().min(1).max(80)]),
  z.tuple([z.literal('revoke'), z.uuid()]),
]).safeParse(process.argv.slice(2));

if (!args.success || !process.stdout.isTTY) {
  console.error('Run interactively with create agent|worker "Name", or revoke <key-id>.');
  process.exitCode = 1;
} else {
  const [action, kindOrId, name] = args.data;
  const pool = createPool(readConfig(process.env).DATABASE_URL);
  try {
    if (action === 'create') {
      const { id, token } = await issueKey(pool, kindOrId, name);
      process.stdout.write(`Key ID: ${id}\nCopy this key now: ${token}\n`);
    } else {
      const { rowCount } = await pool.query('UPDATE api_keys SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL', [kindOrId]);
      console.log(rowCount ? 'Key revoked' : 'No active key matched that ID');
    }
  } catch {
    console.error('Could not update API keys. Check database connectivity and migrations.');
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
