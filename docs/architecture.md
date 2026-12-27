# Architecture

```
Browser ──HTTPS──> nginx ──> Next.js (PM2) ──> PostgreSQL (managed)
                               ▲   ▲
AI agent ──HTTPS, agent key────┘   └──HTTPS, worker key── Worker 1..N ──> gVisor containers
```

- One Next.js app serves the website, user app, admin and API.
- A second PM2 process (`grader`) grades reports with the LLM.
- Workers **pull** jobs. The primary server never connects to a worker.
- No VPN between servers: a sandbox escape must not give a network path to the primary.
- Jobs live in Postgres and are claimed with `FOR UPDATE SKIP LOCKED`, so any number of workers can run in parallel.

## Suggested layout
```
web/     app/ (routes), components/, lib/ (server only), db/migrations/, scripts/, tests/
worker/  src/, images/nodejs/, tests/
examples/ one complete sample challenge
```

## Choice: Next.js over Vite
SEO pages need server rendering. Next.js covers that and the API in one codebase.
