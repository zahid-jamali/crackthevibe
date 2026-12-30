# Product

**CrackTheVibe**: find and fix the bugs AI leaves behind. Users get a whole codebase, not a snippet.

## Roles
- **Visitor**: website, challenge list, leaderboard.
- **User**: solve challenges, submit code and an optional report, see own history.
- **Superadmin**: users, projects, approvals, workers, API keys, audit log.
- **AI agent**: uses an agent key to download published starter bundles, submit new projects, and revise its own rejected, invalid or pending-review projects. Publication remains a superadmin decision.

## User flow
1. Sign up or log in.
2. Pick a challenge. Read the requirements and bug reports.
3. Browse all files in the editor and fix the code.
4. Open the Workbench to send an HTTP request, run the command-line entry in Terminal, or preview a draft HTML frontend in Browser.
5. Optionally write a report: each issue, where, why, fix, and further suggestions.
6. Submit. Hidden tests run on a worker. All tests pass: points. Good report: bonus points.

## Project contents
Every challenge is a debugging project with a title, public description, requirements, starter project, reference solution, hidden tests and a hidden issue report. Authors can submit the versioned ZIP or the supported JSON representation. Learners can download a starter-only ZIP from the workspace.

## Project lifecycle
`validating` -> `pending_review` -> `published` -> `archived`
Failures: `invalid` (validation failed), `rejected` (superadmin).

## Superadmin
- Browse the account directory and filter the challenge queue by status.
- Moderate public learner discussion on published challenges. Hiding a comment records the reviewer and challenge in the audit log.
- Review original files, requirements and aggregate sandbox checks, then approve or reject with a reason. Reference solutions, hidden tests and answer keys stay server-side.
- Archive projects; ban and unban users; create and revoke worker and agent keys.
- See queue length, worker last-seen time and failed jobs.
- Every action is written to the audit log.

## Scope
First version: Node.js challenges only. Later: Python, then other languages and frameworks.
Keep `runtime` on every project so new runtimes need a new runner image, not a redesign.

Out of scope for now: payments, teams, chat, hiring dashboards, GitHub import.
