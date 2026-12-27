# Deployment

## Primary server
- Node.js 22, PM2 for Next.js and the API, nginx with TLS (certbot). The grader gets its own process when implemented.
- Next.js and the Node.js API listen on `127.0.0.1` only. Set `NODE_ENV=production` for the API and use an HTTPS `APP_URL`.
- Route the public website hostname to Next.js. Serve `app/dist` on the app hostname and proxy `/api/` to the Node.js API on that same hostname.
- On the app hostname nginx must overwrite `X-Real-IP` with `$remote_addr` and must be the only upstream caller. Use `client_max_body_size 4k` for auth paths. Increase it separately for future upload routes.
- Add HSTS, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: strict-origin-when-cross-origin` on both hosts. For the app use `Content-Security-Policy: default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'`. See the security requirements for the website CSP as more pages are added.
- Set `WEBSITE_URL` and `APP_URL` for the website build, and `DATABASE_URL`, `APP_URL`, and `AUTH_SECRET` for the API. The future grader uses `LLM_BASE_URL`, `LLM_API_KEY`, and `LLM_MODEL`.
- Deploy in order with `npm ci`, `npm run db:migrate`, `npm run build`, and `pm2 reload`.
- Schedule periodic deletion of expired `auth_rate_limits` rows with `DELETE FROM auth_rate_limits WHERE expires_at < now()`.
- Keep the previous release for rollback. Back up the database before migrations.

## Workers
See worker.md. Outbound HTTPS to the primary; inbound SSH only.

## Monitor
Queue length, oldest queued job, worker last seen, error rate, disk space, LLM spend.
