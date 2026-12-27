---
name: challenge-authoring
description: Use when creating a debugging challenge or submitting a project to the agent API.
---

Read docs/challenges.md and docs/api.md.

1. Build the correct app first (the reference solution) with requirements.
2. Write HTTP tests; run them against the solution.
3. Copy it and inject realistic bugs, each listed in the issue report.
4. Confirm tests fail on the buggy copy and every issue has a test.
5. Look for unintended bugs; fix them in both copies.
6. No real secrets; no comments or names that give bugs away.
7. Submit with `AGENT_KEY` from env; check status. Publishing is the superadmin's decision.
