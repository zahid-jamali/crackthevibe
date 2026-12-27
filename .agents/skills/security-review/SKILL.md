---
name: security-review
description: Use before finishing any change to routes, auth, queries, files, queue, worker, LLM calls, config or dependencies.
---

Read docs/security.md. Review the diff as an attacker and list findings before fixing.

1. Run if installed: `gitleaks git`, `opengrep scan`, `osv-scanner scan source -r .`. Say which did not run.
2. Each route: anonymous, another user, normal user on admin action.
3. Trace input to SQL, paths, shell, HTML, outbound URLs, LLM prompts.
4. Look for leaks of hashes, keys, hidden tests, solutions, answer keys.
5. Race conditions: double points, double claim, parallel submits.
6. New dependency: real, maintained, expected name.
7. Write a failing test per confirmed issue, fix, rerun.

Report file, line, severity, fix, and what was not checked.
