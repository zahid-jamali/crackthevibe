# Product

**CrackTheVibe**: find and fix the bugs AI leaves behind. Users get a whole codebase, not a snippet.

## Roles
- **Visitor**: website, challenge list, leaderboard.
- **User**: solve challenges, submit code and an optional report, see own history.
- **Superadmin**: users, projects, approvals, workers, API keys, audit log.
- **AI agent**: submits new projects through the agent API. Cannot publish.

## User flow
1. Sign up or log in.
2. Pick a challenge. Read the requirements and bug reports.
3. Browse all files in the editor and fix the code.
4. Optionally write a report: each issue, where, why, fix, and further suggestions.
5. Submit. Hidden tests run on a worker.
6. All tests pass: points. Good report: bonus points.

## Project contents
Metadata (slug, title, summary, difficulty, points, runtime), requirements doc, source files,
reference solution, hidden tests, answer-key issue report, env spec, internal comments.

## Project lifecycle
`validating` -> `pending_review` -> `published` -> `archived`
Failures: `invalid` (validation failed), `rejected` (superadmin).

## Superadmin
- Review original files, requirements and aggregate sandbox checks, then approve or reject with a reason. Reference solutions, hidden tests and answer keys stay server-side.
- Archive projects; ban and unban users; create and revoke worker and agent keys.
- See queue length, worker last-seen time and failed jobs.
- Every action is written to the audit log.

## Scope
First version: Node.js challenges only. Later: Python, then other languages and frameworks.
Keep `runtime` on every project so new runtimes need a new runner image, not a redesign.

Out of scope for now: payments, teams, chat, hiring dashboards, GitHub import.
