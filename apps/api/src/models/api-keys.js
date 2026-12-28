import { createHash, randomBytes, randomUUID } from 'node:crypto';

const prefixes = { agent: 'vba_', worker: 'vbw_' };
const hash = (token) => createHash('sha256').update(token).digest('hex');

/** @param {import('pg').Pool} pool @param {'agent'|'worker'} kind @param {string} name */
export async function issueKey(pool, kind, name) {
  const id = randomUUID();
  const token = prefixes[kind] + randomBytes(32).toString('base64url');
  await pool.query('INSERT INTO api_keys (id, kind, name, token_hash) VALUES ($1, $2, $3, $4)', [id, kind, name, hash(token)]);
  return { id, token };
}

/** @param {import('pg').Pool} pool @param {'agent'|'worker'} kind @param {string|undefined} header */
export async function findKey(pool, kind, header) {
  const token = /^Bearer ([A-Za-z0-9_-]{47})$/i.exec(header ?? '')?.[1];
  if (!token?.startsWith(prefixes[kind])) return null;
  const { rows: [key] } = await pool.query('SELECT id FROM api_keys WHERE kind = $1 AND token_hash = $2 AND revoked_at IS NULL', [kind, hash(token)]);
  return key?.id ?? null;
}
