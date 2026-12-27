---
name: testing
description: Use when adding features, fixing bugs, or when tests fail.
---

- Bug fix: first a test that fails for that reason.
- Use `node:test`; test behaviour through public interfaces.
- Real Postgres for data tests; mock only external services (LLM).
- Must cover: permissions, scoring math, queue claim and lease expiry, path validation.
- One end-to-end test: agent submit -> validate -> approve -> solve -> leaderboard.
- Failing test: find the cause; never skip, loosen or hard-code around it.
- Report commands run and their real results.
