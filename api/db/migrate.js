import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readConfig } from '../src/config.js';
import { createPool } from '../src/models/database.js';

const migrations = new URL('./migrations/', import.meta.url);

/** @param {import('pg').Pool} pool PostgreSQL pool for the target database. */
export async function migrate(pool) {
  const files = (await readdir(migrations)).filter((name) => /^\d+-[a-z-]+\.sql$/.test(name)).sort();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(686970711)');
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)');
    for (const name of files) {
      const { rowCount } = await client.query('INSERT INTO schema_migrations (name) VALUES ($1) ON CONFLICT DO NOTHING', [name]);
      if (rowCount) await client.query(await readFile(new URL(name, migrations), 'utf8'));
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const pool = createPool(readConfig(process.env).DATABASE_URL);
  try {
    await migrate(pool);
    console.log('Database migrations applied');
  } catch {
    console.error('Database migration failed. Check PostgreSQL connectivity and migration permissions.');
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
