# Architecture

```
Public browser ──HTTPS──> nginx ──> Next.js (PM2)
App browser ─────HTTPS──> nginx ──> React static files
                            └─────> Node.js API (PM2) ──> PostgreSQL
                                  ▲  ▲
AI agent ──HTTPS, agent key───────┘  └──HTTPS, worker key── Worker 1..N ──> gVisor containers
```

- Next.js serves the public website and its search metadata.
- A separate React app serves the signed-in experience. The app and Node.js API share an origin in production so session cookies stay on the app host.
- Optional browser previews use a different hostname. The primary API serves only bounded draft assets on that hostname, and frontend code executes in the learner's isolated browser frame.
- The Node.js API uses routes for request dispatch, controllers for request handling, and models for database access. The auth library owns credential and session handling.
- PostgreSQL is installed on the primary Ubuntu server, bound to loopback. The worker connects to the HTTPS API only.
- A separate PM2 process (`grader`) grades reports through the private provider configured by `GRADER_LLM_*`.
- An opted-in challenge can use a fixed-response mock LLM on the sandbox network and a fresh SQLite file in the app container. The mock receives only its fixture configuration.
- Workers **pull** jobs. The primary server never connects to a worker.
- No VPN between servers: a sandbox escape must not give a network path to the primary.
- Jobs live in Postgres and are claimed with `FOR UPDATE SKIP LOCKED`, so any number of workers can run in parallel.

## npm workspaces
```
apps/website/                 Next.js public site, metadata and sitemap
apps/app/                     React workspace, account and administrator UI
apps/api/                     Node.js routes, controllers, models, migrations and report grader
apps/worker/                  Linux job client and sandbox harnesses
packages/challenge-contract/  Shared challenge path and environment checks
examples/                     Challenge bundles for the agent API
```

Install from the root with one lockfile. The root scripts delegate to the relevant workspace.

## Choice: Next.js over Vite
Next.js renders public pages and metadata. The React app needs a browser runtime and calls the separate Node.js API.
