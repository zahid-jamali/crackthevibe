# Deployment

## Primary server
- Node.js 22, PM2 (`web`, `grader`), nginx with TLS (certbot).
- Next.js listens on 127.0.0.1 only.
- Env: `DATABASE_URL`, `APP_URL`, `AUTH_SECRET`, `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`.
- Deploy: pull -> `npm ci` -> migrate -> build -> `pm2 reload`.
- Keep the previous release for rollback. Back up the database before migrations.

## Workers
See worker.md. Outbound HTTPS to the primary; inbound SSH only.

## Monitor
Queue length, oldest queued job, worker last seen, error rate, disk space, LLM spend.
