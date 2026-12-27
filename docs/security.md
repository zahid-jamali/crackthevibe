# Security requirements

## Authentication
- Maintained library (for example Better Auth). Passwords of 10+ characters.
- Cookies: HttpOnly, Secure, SameSite=Lax. Rotate the session on login.
- Email verification and password reset before public launch.
- Superadmin: created only by a server-side script; TOTP 2FA mandatory.

The account app uses Better Auth with database-backed sessions. Production cookies require HTTPS. The local HTTP development origin uses a host-only HttpOnly cookie for local testing. The API serves only signup, sign-in, current-session and sign-out. Email verification, reset, and superadmin provisioning with 2FA are required before their corresponding public or admin rollouts.

## Authorization
- Check role and ownership inside every handler, not only in middleware or the UI.
- Users cannot set role, points, status or score.

## Web
- Zod on every input, with size limits. Check Origin on state-changing requests.
- Security headers: CSP, HSTS, nosniff, frame-ancestors none, Referrer-Policy.
- Render user text as text. Never `dangerouslySetInnerHTML` with user or LLM content.
- File paths: relative only; reject `..`, absolute paths, backslashes and dot files.

## Rate limits (starting values, store in Postgres)
| Action | Limit |
|---|---|
| Login | 5 per minute per IP |
| Signup | 10 per hour per IP |
| Submit | 10 per 10 minutes per user, 1 running at a time |
| Agent API | 30 per hour per key |
| Worker API | 600 per minute per key |
| Bad API key | 20 per 10 minutes per IP |

Also set `limit_req` and `client_max_body_size` in nginx. Trust `X-Real-IP` only from your nginx.

## API keys
Random 32+ bytes, prefixed by type, shown once, stored as SHA-256, revocable. One per worker and per agent.

## Secrets in challenges
No real key or database, ever. The worker generates a fresh random value per run.
LLM calls go to a mock server inside the test container.

## LLM grading
The report is hostile input. Delimit it, demand strict JSON, validate it, compute the score in code.
The LLM gets no tools.

## Server
SSH keys only, firewall open for 22/80/443, automatic updates, non-root app user,
database over TLS, daily backup with a tested restore.

## Before launch
Secret scan, SAST, dependency scan, two-user access tests, and a manual review of auth, admin and worker API.
These reduce risk; they do not prove the app is secure.
