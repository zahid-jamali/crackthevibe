# Deployment

Production uses Ubuntu 24.04 on both hosts. Follow the [primary server runbook](production-primary.md) for PostgreSQL, environment files, PM2, nginx and certificates for `crackthevibe.io` and `app.crackthevibe.io`. Follow the [worker runbook](production-worker.md) on the separate Linux host. Review the [release-readiness checks](release-readiness.md) before lifting private app access.

## Primary server
- Node.js 22, PM2 for Next.js, the API and the separate report grader, nginx with TLS (certbot).
- Next.js and the Node.js API listen on `127.0.0.1` only. Set `NODE_ENV=production` for the API and use an HTTPS `APP_URL`.
- Route the public website hostname to Next.js. Serve `apps/app/dist` on the app hostname and proxy `/api/` to the Node.js API on that same hostname.
- On the app hostname nginx must overwrite `X-Real-IP` with `$remote_addr` and must be the only upstream caller. Use `client_max_body_size 4k` for auth paths. Increase it separately for future upload routes.
- Allow up to `1m` for agent uploads, learner submissions and practice requests. Allow up to `32k` for grading results and `64k` for practice results. Configure a separate Linux worker as described in [worker.md](worker.md).
- Add HSTS, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: strict-origin-when-cross-origin` on both hosts. The static React app uses the CSP in the nginx runbook. The Next.js website generates its own nonce policy, so nginx forwards that header and does not cache the HTML.
- Set `WEBSITE_URL` and `APP_URL` for the website build, and `DATABASE_URL`, `APP_URL`, and `AUTH_SECRET` for the API. Start the grader with `npm run start:grader` and supply `DATABASE_URL`, `GRADER_LLM_BASE_URL`, `GRADER_LLM_API_KEY`, and `GRADER_LLM_MODEL`.
- Deploy in order with `npm ci`, `npm run db:migrate`, `npm run build`, and `pm2 reload`.
- Schedule periodic deletion of expired `auth_rate_limits` rows with `DELETE FROM auth_rate_limits WHERE expires_at < now()`.
- Keep the previous release for rollback. Back up the database before migrations.

## Workers
See worker.md. Outbound HTTPS to the primary; inbound SSH only.

## Release checks

1. Set the final HTTPS `WEBSITE_URL` and `APP_URL` before the production build. Configure the API, report grader and worker separately. Use fresh production credentials and a production database.
2. Install from the root lockfile, run lint and the PostgreSQL test suite, and build. Back up the target database and keep the previous release. Apply migrations before starting the new processes.
3. Check the public site, canonical URLs, sitemap and app sign-in through nginx. Verify a real Linux gVisor run against a disposable challenge before opening submissions, then verify that a passing report reaches the configured live grader and awards the expected bonus.
4. Before public signup, finish email verification and password reset and have the privacy and terms pages reviewed. Keep the local demo account and data in the development database.

## Monitor
Queue length, oldest queued job, worker last seen, error rate, disk space, LLM spend.
