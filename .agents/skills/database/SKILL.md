---
name: database
description: Use when changing the schema, writing queries, or touching the job queue or leaderboard.
---

- New numbered migration; never edit an applied one.
- Constraints in the database: NOT NULL, FK, UNIQUE, CHECK.
- Parameterized queries only. Explicit columns. Paginate lists.
- Index what you filter and sort on; confirm with EXPLAIN.
- Short transactions; no network calls inside them.
- Queue claims use FOR UPDATE SKIP LOCKED with leases. Test two workers claiming at once.
- Destructive changes need approval and a backup.
