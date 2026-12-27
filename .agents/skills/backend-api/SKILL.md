---
name: backend-api
description: Use when adding or changing any API route or server action.
---

Read docs/api.md. Every handler, in this order:
1. Rate limit
2. Authenticate (session or key)
3. Authorize (role and ownership)
4. Size limit, then Zod parse (reject unknown fields)
5. Business logic in lib/, transaction if more than one write
6. Return only needed fields, with a correct status code

- Server decides points, status, ownership. Never trust the client.
- Make retries safe: a repeated worker result must not award points twice.
- Timeouts on every outbound call.
- Log request id and actor; never tokens, passwords, hidden tests.
- Tests: success, anonymous 401, wrong user 403/404, bad input 400, limit 429.
