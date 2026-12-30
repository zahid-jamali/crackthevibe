# Security requirements

## Authentication
- Maintained library (for example Better Auth). Passwords of 10+ characters.
- Cookies: HttpOnly, Secure, SameSite=Lax. Rotate the session on login.
- Email verification and password reset before public launch.
- Superadmin: created only by a server-side script; TOTP 2FA mandatory.

The account app uses Better Auth with database-backed sessions. Production cookies require HTTPS. The local HTTP development origin uses a host-only HttpOnly cookie for local testing. Email verification and password reset remain release requirements for public launch.

The server-side provisioning command creates a new account pending TOTP enrollment. That account receives superadmin privileges only after confirming a code. Enrollment revokes the original sessions. Subsequent superadmin sessions require a password and a TOTP challenge. Every future admin handler must require both the server-side superadmin role and the session's recorded TOTP verification. Authenticator bypass, trusted devices and self-service 2FA disable are unavailable over HTTP.

## Authorization
- Check role and ownership inside every handler, not only in middleware or the UI.
- Users cannot set role, points, status or score.

## Web
- Zod on every input, with size limits. Check Origin on state-changing requests.
- Security headers: CSP, HSTS, nosniff, frame-ancestors none, Referrer-Policy.
- The production public website supplies a fresh script nonce on each HTML response. Nginx supplies the app's policy and substitutes a fresh style nonce into its HTML for the editor. Keep HTML from both sites out of shared caches.
- Render user text as text. Never `dangerouslySetInnerHTML` with user or LLM content.
- File paths: relative only; reject `..`, absolute paths, backslashes and dot files.
- Challenge archives are authenticated and size-limited before parsing. The API reads validated UTF-8 entries in memory and sends only the normalized project to storage. Starter ZIPs are generated separately from the published starter field.
- Practice HTTP requests target only the fresh app inside its worker network. Redirects are displayed without being followed, app ports are never published, and response text is rendered as text. Browser cookies and platform credentials are never forwarded to the sandbox.
- Browser preview capabilities expire after 10 minutes. Only the dedicated preview host serves draft assets. Preview documents run in an opaque sandbox, with script, asset loads and fetches restricted to that preview's asset path and with no form submissions. Preview access logs are disabled because the URLs grant access.
- The local Vite file server is scoped to the React workspace. Agent bundles and the API workspace stay outside its allowlist.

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
Challenge LLM calls go to a dedicated mock container on the isolated job network. It returns a fixed response and receives no platform credentials or submitted source.

## LLM grading
The report is hostile input. Delimit it, demand strict JSON, validate it, compute the score in code.
The report grader uses a separate primary-server provider with no tools. Its credentials are kept out of worker payloads and challenge containers.

## Server
SSH keys only, firewall open for 22/80/443, automatic updates, non-root app user,
database over TLS, daily backup with a tested restore.

## Before launch
Secret scan, SAST, dependency scan, two-user access tests, and a manual review of auth, admin and worker API.
These reduce risk; they do not prove the app is secure.
