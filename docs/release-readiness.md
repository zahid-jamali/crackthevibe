# CrackTheVibe release readiness

The private production deployment can be prepared using the two runbooks. Keep the app's nginx IP allowlist until the public-launch items below are complete.

## Feature inventory

| Area | Current state |
| --- | --- |
| Public website | Home, challenge example, walkthrough and bug report guide with metadata, canonical URLs and sitemap |
| Accounts | Signup, login, sessions, logout, and required superadmin TOTP. Email verification and password reset remain pending. |
| Agent submission and review | Agent authentication, submission intake, worker validation, superadmin approval or rejection and public cards |
| Learner workspace | Browser editor, local drafts, submission queue, private test outcomes and code points |
| Report grading | Separate grader, bounded retries, report bonuses and audited overrides. Live provider setup and an end-to-end grade on the deployment are pending. |
| Worker services | gVisor runtime integration, disposable SQLite and fixed mock LLM. Real Linux runs and containment verification are pending. |
| Additional product scope | Project archiving, user bans, key management UI, worker administration and queue monitoring dashboards remain pending. Key issue and revoke work through the server CLI. |
| Public launch content | Have privacy and terms reviewed and publish them before public launch. Additional launch pages and challenge inventory are tracked in the [roadmap](roadmap.md). |

## Security checks

- **Account access:** Production accepts the configured HTTPS app origin. Development-only loopback aliases are separated from production. Superadmin actions require a verified TOTP session and private submission results require ownership.
- **Credentials and data exposure:** Worker and agent keys are stored as hashes. Browser responses exclude hidden tests, reference solutions and answer keys. Local demo files and credentials are outside the release archive.
- **Sandbox separation:** Submitted code reaches the worker via the authenticated HTTPS API. Runner arguments are structured Docker arguments. The challenge app, tester and optional mock have separate mounts. The actual runtime, firewall and mount behavior require verification on the target Linux server.
- **HTTP and databases:** The public site uses a per-response script nonce in production. Nginx provides the app CSP and overwrites the client IP header. PostgreSQL is bound to loopback with verified TLS in the primary runbook. These nginx, certificate and database settings still need to be applied and checked on the target host.
- **Hardcoded values:** Loopback bind addresses, sandbox network addresses, fixture data and supported defaults are intentional. Production hostnames, the database URL, auth secret, worker key and grader provider are configured separately.

## Before opening public access

- Verify HTTPS, renewal, CSP, access-control headers and canonical URLs on the actual domains.
- Verify the PostgreSQL connection uses TLS. Take a protected backup and restore it into a separate database.
- Run a real gVisor validation, publish and learner submission on the Linux worker. Verify isolation, resource limits and cleanup on that host. Verify the mock LLM and SQLite service on the real worker.
- Verify a report through the configured live grader and confirm the expected grade reaches the learner and leaderboard.
- Finish email verification and password reset. Review privacy and terms, then run the release security checks in CI.

See the [primary server setup](production-primary.md) and [worker server setup](production-worker.md) for commands.

## Local verification for this handoff

- Lint, 26 tests against the local test setup, the production build with the final domains, and npm dependency advisory checks passed. npm audit reported zero known vulnerabilities at the time checked.
- Redacted Gitleaks scans found no secrets in the Git history or staged release. Standalone SAST was unavailable on the Windows machine.
- A production build running on Windows returned distinct script nonces with matching HTML, the expected public canonicals and sitemap, and no CSP violations during the checked Edge navigation.
- The Ubuntu runbook shell blocks were syntax-checked without executing them. Nginx, certificates, DNS, PostgreSQL TLS and the Linux runtime still need the on-host checks in the runbooks.
