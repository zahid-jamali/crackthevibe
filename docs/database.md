# Database

PostgreSQL runs on the primary Ubuntu server and the API and grader connect through `DATABASE_URL`. Bind PostgreSQL to loopback and use verified TLS. SQL migrations are forward only and committed to git.

Run `npm run db:migrate` to apply `api/db/migrations/`. The runner serializes migrations with a transaction lock and records each applied filename. The first migration creates Better Auth's account tables and `auth_rate_limits`. Its `expires_at` index supports scheduled deletion of expired counters.

The superadmin migration adds account roles, Better Auth's encrypted authenticator records, and the per-session TOTP verification flag used for superadmin access. Existing accounts retain standard user access.

The project migration adds hashed agent and worker keys, projects, validation jobs and publication audits. Submission and its two jobs are inserted atomically. Worker results lock the project before evaluating both checks, and an admin decision publishes or rejects a pending project and writes its audit row in one statement.

The submissions migration adds learner attempts and extends the queue to grade them. The active-attempt unique index covers both queued and running attempts. A worker result finishes the owned lease and records status, generic check outcomes and earned points atomically. The leaderboard groups passing attempts by account and project, taking each project's highest score.

The report grading migration reserves one eligible report per account and project, including a backfill for existing passing reports. Code grading enqueues the report in the same transaction. The independent grader claims expiring leases, stores a validated integer score, and lets PostgreSQL derive the bonus from the base points. The leaderboard adds that bonus before choosing the highest score per project.

The project revisions migration adds a revision number. Replacing an eligible bundle increments that number and resets both validation jobs with fresh IDs in one statement. An admin decision checks the reviewed revision before writing its audit row.

The validation retry migration adds an audit action for retries. A retry resets just the two validation jobs and advances the failed revision in the same statement as its audit entry.

Practice runs use a separate queue with one latest row per learner. Claims use a 90-second worker lease. Source files and request content are cleared after completion or expiry. Practice results are excluded from submissions, report grading and leaderboard totals.

Workspace previews keep one short-lived asset snapshot per learner. Expired snapshots are removed in bounded batches on creation and are never served after expiry. Project comments are append-only for learners. Superadmin moderation hides the original text from the learner feed and records the actor in the audit log.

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

Challenge SQLite files live inside each sandbox app container and are discarded with it. Platform PostgreSQL holds the project and submission records and is reachable only by the primary services.
