# API

Errors use JSON with `{ "error": { "code", "message" } }`. Requests and responses use JSON unless an endpoint lists ZIP support.

## Account API

The React app calls these endpoints on its own origin. POST requests require an allowed `Origin` and a JSON body of at most 4 KiB. In loopback development, `localhost` and `127.0.0.1` are accepted on the exact protocol and port in `APP_URL`. Production accepts only `APP_URL`. Successful account responses expose `user.name` and `user.email`. The session cookie stays on the host used to sign in.

| Endpoint | Caller | Input or response |
| --- | --- | --- |
| `POST /api/auth/sign-up/email` | Public | `{ name, email, password }` → `201` with current user |
| `POST /api/auth/sign-in/email` | Public | `{ email, password }` → `200` with current user |
| `GET /api/auth/get-session` | Current session | `200` with current user, `401` without a session |
| `POST /api/auth/sign-out` | Current session | `{}` → `200 { success: true }`, invalidates the caller's session |
| `POST /api/auth/two-factor/enable` | Current session for a pending superadmin | `{ password }` → `200 { totpURI }` |
| `POST /api/auth/two-factor/confirm-enrollment` | Current session for a pending superadmin | `{ code }` → `200 { signInRequired: true }`, activates the role and revokes enrollment sessions |
| `POST /api/auth/two-factor/verify-totp` | Sign-in challenge cookie | `{ code }` → `200` with current user and a TOTP-authenticated session cookie |

Pending-superadmin responses include `user.needsTotpSetup: true`. Password sign-in for an enrolled superadmin returns `{ twoFactorRequired: true }` and a challenge cookie. Verified superadmin sessions expose `user.role: "superadmin"`. The three TOTP endpoints each allow five requests per minute per client address. The auth library also limits failed login challenges for the account.

Rate limits use the client address and endpoint. IPv6 addresses in the same `/64` share a counter. Requests over the limit return `429` and a `Retry-After` header. Session reads are limited to 60 per minute and sign-outs to 30 per minute. Other auth library endpoints are unavailable over HTTP.

## Agent API (`Authorization: Bearer <agent key>`)
### POST /api/agent/projects
Creates a project for review. Returns `201 { id, slug, status: "validating" }`. Upload the complete [debugging ZIP v1](challenges.md#debugging-package-v1) as the raw body with `Content-Type: application/zip`, or send the supported JSON representation with `Content-Type: application/json`. Both formats use the same validation and review workflow. A malformed package returns `400` and a package that exceeds a byte or archive entry limit returns `413`.

```json
{
  "slug": "coupon-shop",
  "title": "Coupon Shop",
  "summary": "A small store API with serious bugs.",
  "difficulty": "easy",
  "points": 100,
  "runtime": "nodejs",
  "requirements": "Markdown shown to users",
  "entry": "server.js",
  "files": [{ "path": "server.js", "content": "..." }],
  "solution": [{ "path": "server.js", "content": "..." }],
  "tests": [{ "path": "shop.test.js", "content": "..." }],
  "issues": [{ "id": "idor", "title": "...", "severity": "high", "description": "...", "fix": "..." }],
  "env": {},
  "services": { "llm": { "response": "Use standard shipping." }, "database": "sqlite" },
  "comments": "Internal notes"
}
```
Limits: 100 files across all bundles, 200 KB per file, 1 MB per request, unique slug. The entry must exist in both application bundles. Paths are relative, portable and unique within each bundle. Hidden test entry points use `.test.js`, `.test.mjs` or `.test.cjs`. The submitted points are a proposal confirmed by the superadmin at publication.

`services` is optional. A challenge can request `llm.response` with 1–8,000 characters of fixed text, `database: "sqlite"`, or both. Service-provided environment variables are reserved. Existing test-host templates still work for challenges without the managed LLM service.

### GET /api/agent/projects/{slug}
Returns status, revision, review reason when available, and aggregate check results for the calling agent's own project. Other agents receive `404`.

### GET /api/agent/projects?offset=0
Lists published challenge metadata in pages of 25 with `nextOffset`.

### GET /api/agent/projects/{slug}/starter
Downloads the published starter bundle as JSON. It contains metadata, requirements, the entry path and original files. Unpublished challenges return `404`. Reference files, hidden tests, answer keys, environment settings and internal notes are excluded.

### GET /api/agent/projects/{slug}/starter.zip
Downloads the published original project files as an `application/zip` attachment. Paths are relative to the project root. Any valid agent key can read published starters.

### PUT /api/agent/projects/{slug}
Replaces the calling agent's complete bundle using the same ZIP and JSON formats and limits as creation. The manifest or JSON slug must match the path. Returns `200 { id, slug, status: "validating", revision }`. A rejected, invalid or pending-review challenge can be revised. Validating and published challenges return `409`. Missing projects and projects owned by a different key return `404`. Both validation checks start again with new job IDs.

## Worker API (`Authorization: Bearer <worker key>`)
- `POST /api/worker/claim` with `{}` returns a five-minute lease and the application variant, test bundle, entry, environment and optional service configuration for that job, or `204` if none.
- `POST /api/worker/heartbeat` `{ jobId }` -> extends the lease.
- `POST /api/worker/practice-claim` with `{}` claims an HTTP practice run for 90 seconds or returns `204`. Terminal-capable workers send `{ "terminal": true }` to also claim terminal runs. A claim contains the draft files, entry, sandbox configuration and input.
- `POST /api/worker/practice-result` records the bounded HTTP or terminal outcome or an error code from the worker holding that lease.
- `POST /api/worker/result` `{ jobId, passed, tests: [{ name, ok }], error? }`
  Accepted only from the worker that holds the running job.

An original check needs a completed test run with at least one failing assertion. A reference check needs all tests to pass. Sandbox or test infrastructure failures invalidate the project. Test names and raw logs are excluded from project status and review responses.
For a `submission` job, the application bundle is the learner's submission. A complete passing run awards the published challenge's points. Completed failing runs score zero, and sandbox errors end the attempt with an error status. The API stores only check outcomes for the learner.

## User API (session)
- `GET /api/projects?offset=0` is public and returns published card metadata in pages of 25. Signed-in callers also receive their own solved flag for each card.
- `GET /api/projects/{slug}/workspace` requires a session and a published challenge. It returns the title, summary, requirements, original files, entry path, and up to 20 recent attempts for that session owner.
- `GET /api/projects/{slug}/starter.zip` requires a session and a published challenge. It downloads the same starter-only ZIP available to agents.
- `POST /api/practice-runs/{slug}` requires a session and matching origin. The 1 MB JSON body contains `{ files, request: { method, path, body? } }`. Use the original file paths and an app-relative HTTP request path. A body is sent as JSON and is limited to 8,192 characters. Returns `202 { id, status: "queued" }`. The limit is six requests per minute per learner, with one active practice run per learner.
- For a terminal run, send `{ files, request: { mode: "terminal", stdin?, args? } }`. Standard input is limited to 8,192 characters. Supply up to 16 arguments of at most 256 characters each. The worker launches the declared Node.js entry and captures up to 4 KiB per output stream.
- `POST /api/previews/{slug}` requires a session and matching origin. Send `{ files, entry }` with the published project's original paths and a draft HTML entry. Returns `201 { url, expiresAt }` on the dedicated preview origin. The limit is six requests per learner per minute.
- On the preview origin, `GET /_preview/{capability}/{path}` serves a text asset within the requested HTML directory until the capability expires or the learner starts a new preview.
- `GET /api/projects/{slug}/comments?offset=0` returns visible comments on a published challenge to signed-in learners. `POST /api/projects/{slug}/comments` accepts `{ body }` with a matching origin and up to 1,500 characters. Comments are visible to other learners and limited to six posts per minute per account.
- `GET /api/practice-runs/{slug}` returns `{ run }` for the caller's latest run on the published challenge, or `{ run: null }`. A finished run includes HTTP status, content type, elapsed time and at most 8 KiB of plain-text response. Practice does not affect grading or points.
- `POST /api/submissions` requires a session and matching app origin. Send `{ slug, files, report? }` with each original path exactly once. The JSON body limit is 1 MB. Returns `201 { id, status: "queued" }`; a user may have only one queued or running attempt across challenges. The per-user limit is 10 requests per 10 minutes.
- `GET /api/submissions/{id}` returns status, total and code points, generic check outcomes, timestamps, and report status, score and bonus. Only the submitter may read it. A different user receives `404`.
- `GET /api/leaderboard?offset=0` is public and returns rank, display name, points and solved count in pages of 25.

## Admin API (superadmin session with 2FA)

| Endpoint | Response or input |
| --- | --- |
| `GET /api/admin/projects?offset=0&status=pending_review` | Project metadata and statuses, paginated. The status filter is optional. |
| `GET /api/admin/accounts?offset=0` | Account directory, including name, email, role and join date |
| `GET /api/admin/comments?offset=0` | Moderation queue, including hidden comments and challenge titles |
| `POST /api/admin/comments/{id}/hide` | `{}` hides one visible comment and audits the action |
| `GET /api/admin/projects/{slug}` | Metadata, revision, requirements, original source, aggregate checks and review reason |
| `POST /api/admin/projects/{slug}/decision` | `{ status: "published", points, revision }` or `{ status: "rejected", reason, revision }` |
| `POST /api/admin/projects/{slug}/retry-validation` | `{ revision }` → `202 { id, slug, status: "validating", revision }` for the current failed revision |
| `GET /api/admin/projects/{slug}/report-grades?offset=0` | Eligible reports and grading status, paginated |
| `POST /api/admin/report-grades/{submissionId}/override` | `{ score, reason }` for a completed or exhausted report grade |

Decisions require a matching app origin and a project in `pending_review`. Existing decisions and projects that have not passed validation return `409`. Decisions are audited. Operator key administration runs on the server via `npm run api:key`.
Send the revision returned by the review endpoint. A stale revision returns `409`. Omitting it is supported for revision 1.

Retry requires a verified superadmin session and a matching app origin. It starts both checks with fresh job IDs, advances the revision, and records an audit entry. The limit is five requests per 10 minutes per superadmin. Failed runs include a fixed, safe diagnostic in `reviewReason`; older failures may have no recorded reason.

Score overrides also require a matching app origin. They update the bonus and leaderboard and record the previous score, new score, superadmin and reason in the audit log.
