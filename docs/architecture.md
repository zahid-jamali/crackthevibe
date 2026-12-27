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
- The Node.js API uses routes for request dispatch, controllers for request handling, and models for database access. The auth library owns credential and session handling.
- A second PM2 process (`grader`) grades reports with the LLM.
- Workers **pull** jobs. The primary server never connects to a worker.
- No VPN between servers: a sandbox escape must not give a network path to the primary.
- Jobs live in Postgres and are claimed with `FOR UPDATE SKIP LOCKED`, so any number of workers can run in parallel.

## Suggested layout
```
website/ app/ (public pages and metadata)
app/     src/ (React views and API client)
api/      src/ (routes, controllers, models), db/migrations/, tests/
worker/  src/, images/nodejs/, tests/
examples/ one complete sample challenge
```

## Choice: Next.js over Vite
Next.js renders public pages and metadata. The React app needs a browser runtime and calls the separate Node.js API.
