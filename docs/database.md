# Database

Managed PostgreSQL through `DATABASE_URL`. SQL migrations, forward only, committed to git.

Run `npm run db:migrate` to apply `api/db/migrations/`. The runner serializes migrations with a transaction lock and records each applied filename. The first migration creates Better Auth's account tables and `auth_rate_limits`. Its `expires_at` index supports scheduled deletion of expired counters.

| Table | Key fields |
|---|---|
| users, sessions, ... | managed by the auth library, plus `role`, `banned` |
| projects | slug, title, summary, difficulty, points, runtime, status, content (jsonb), checks |
| submissions | user_id, project_id, files, report, status, tests, report_status, report_score, points |
| jobs | kind, project_id, submission_id, status, worker_id, lease_until, attempts |
| api_keys | kind (worker/agent), name, token_hash, revoked_at, last_seen_at |
| rate_limits | key, window_start, count |
| audit_log | actor, action, target, at |

`jobs.kind`: `submission`, `check_original`, `check_solution`.

## Queue
Claim the oldest job that is `queued`, or `running` with an expired lease, using
`FOR UPDATE SKIP LOCKED`. Lease 5 minutes, maximum 3 attempts, then `failed`.

## Free tier
Keep the pool small (about 5), delete old logs, watch storage and connection limits, back up yourself.
