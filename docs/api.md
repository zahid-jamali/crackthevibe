# API

JSON only. Errors: `{ "error": { "code", "message" } }`. No stack traces in responses.

## Account API

The React app calls these endpoints on its own origin. POST requests require a matching `Origin` and a JSON body of at most 4 KiB. Successful account responses expose `user.name` and `user.email`. The session cookie is set by the server.

| Endpoint | Caller | Input or response |
| --- | --- | --- |
| `POST /api/auth/sign-up/email` | Public | `{ name, email, password }` → `201` with current user |
| `POST /api/auth/sign-in/email` | Public | `{ email, password }` → `200` with current user |
| `GET /api/auth/get-session` | Current session | `200` with current user, `401` without a session |
| `POST /api/auth/sign-out` | Current session | `{}` → `200 { success: true }`, invalidates the caller's session |

Rate limits use the client address and endpoint. IPv6 addresses in the same `/64` share a counter. Requests over the limit return `429` and a `Retry-After` header. Session reads are limited to 60 per minute and sign-outs to 30 per minute. Other auth library endpoints are unavailable over HTTP.

## Agent API (`Authorization: Bearer <agent key>`)
### POST /api/agent/projects
Creates a project for review. Returns `201 { id, slug, status: "validating" }`.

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
  "env": { "LLM_API_KEY": "random", "LLM_BASE_URL": "http://{TESTER_HOST}:8000" },
  "comments": "Internal notes"
}
```
Limits: 100 files, 200 KB per file, 1 MB total, unique slug.

### GET /api/agent/projects/{slug}
Status and validation results.

## Worker API (`Authorization: Bearer <worker key>`)
- `POST /api/worker/claim` -> job, or `204` if none.
- `POST /api/worker/heartbeat` `{ jobId }` -> extends the lease.
- `POST /api/worker/result` `{ jobId, passed, tests: [{ name, ok }], error? }`
  Accepted only from the worker that holds the running job.

## User API (session)
- `POST /api/submissions` `{ slug, files, report? }` (existing file paths only)
- `GET /api/submissions/{id}` (owner only)

## Admin API (superadmin session with 2FA)
Project approve/reject/archive, user ban/unban, key create/revoke.
