/** @param {import('pg').Pool} pool @param {number} offset */
export async function listAccounts(pool, offset) {
  const { rows } = await pool.query(`
    SELECT id, name, email, role, "createdAt" FROM "user"
    ORDER BY email LIMIT 26 OFFSET $1
  `, [offset]);
  return { accounts: rows.slice(0, 25), nextOffset: rows.length > 25 && offset + 25 <= 100_000 ? offset + 25 : null };
}
