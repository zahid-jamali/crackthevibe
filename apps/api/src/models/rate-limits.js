/**
 * @param {import('pg').Pool} pool PostgreSQL pool.
 * @param {string} action Endpoint path.
 * @param {string} address Validated client IP address.
 * @param {number} seconds Window length.
 * @param {number} max Requests allowed in the window.
 * @param {boolean} [byKey] Whether address is an authenticated API key ID.
 * @returns {Promise<number>} Seconds until retry, or zero when allowed.
 */
export async function takeRequest(pool, action, address, seconds, max, byKey = false) {
  const { rows: [row] } = await pool.query(`
    INSERT INTO auth_rate_limits AS limits (key, expires_at, count)
    VALUES (
      $1 || ':' || CASE WHEN $5 THEN $2::text WHEN family($2::inet) = 6
        THEN network(set_masklen($2::inet, 64))::text ELSE host($2::inet) END,
      statement_timestamp() + make_interval(secs => $3),
      1
    )
    ON CONFLICT (key) DO UPDATE SET
      expires_at = CASE WHEN limits.expires_at <= statement_timestamp()
        THEN EXCLUDED.expires_at ELSE limits.expires_at END,
      count = CASE WHEN limits.expires_at <= statement_timestamp()
        THEN 1 ELSE least(limits.count + 1, $4::integer + 1) END
    RETURNING count, ceil(extract(epoch FROM expires_at - statement_timestamp()))::integer AS retry_after
  `, [action, address, seconds, max, byKey]);

  return row.count > max ? Math.max(1, row.retry_after) : 0;
}
