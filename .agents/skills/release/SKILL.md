---
name: release
description: Use when preparing a deployment, CI, PM2 or nginx config, or a production check.
---

Read docs/deployment.md. Never deploy or migrate production without explicit approval.

- Clean install, lint, tests, build, scans.
- New env vars documented and set.
- Migration reviewed; backup taken; rollback written.
- No debug mode, default passwords or seed users.
- After deploy: health check, log in, submit a sample solution, watch errors.
