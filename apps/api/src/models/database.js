import { Pool } from 'pg';

/** @param {string} connectionString PostgreSQL connection URL. */
export function createPool(connectionString) {
  return new Pool({ connectionString, max: 5, connectionTimeoutMillis: 5_000 });
}
