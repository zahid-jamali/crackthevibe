# VibeBreak project kit

Docs, rules, skills and repository settings for building VibeBreak.

- `AGENTS.md`: rules Codex reads first
- `.agents/skills/`: task-specific skills
- `docs/`: product and technical specification
- `.env.example`: primary server environment variable names from `docs/deployment.md`

## Local setup

Use Node.js 22 LTS with npm. Keep local secrets in an ignored environment file, such as `.env.local`.

Follow `docs/roadmap.md` one item at a time. The first item covers the application scaffold, lint, tests, and CI with secret and dependency scans.
