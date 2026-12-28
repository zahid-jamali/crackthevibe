# Challenge format

## Automatic validation before review
- Hidden tests **fail** on the original files.
- Hidden tests **pass** on the reference solution.
Either check failing marks the project `invalid`. The original check must reach a failing `node:assert` assertion. An empty, skipped, crashing or timed-out suite cannot qualify an original as buggy.

## Tests
`node:test` files that use only HTTP against `process.env.BASE_URL`.
Test behaviour, not implementation. No timing or internet dependence.
At least one test per answer-key issue, plus tests that features still work.

Node.js apps must listen on the supplied `HOST` and `PORT`. The runner provides a built-in Node.js 22 environment and does not install packages at runtime. The included shipping sample exercises a boundary without external services.

## Secret bugs
Original code contains an obviously fake value such as `demo-not-a-real-key`.
The fix reads an env var. The test starts a mock service and checks that the fresh random value arrives.

## Difficulty
| Level | Files | Issues |
|---|---|---|
| easy | 5-10 | 1-2 |
| medium | 10-25 | 3-4 |
| hard | 25+ | 5+, across files |

## Node data

Opt in to a disposable database with `"services": {"database": "sqlite"}`. The app receives `SQLITE_PATH`, pointing to a file on the job container's temporary filesystem. Open it with `new DatabaseSync(process.env.SQLITE_PATH)` from `node:sqlite`, then apply the challenge schema and any fictional seed records on startup. Each original check, solution check and learner run starts in a new container. Hidden tests interact with the application via HTTP. A PostgreSQL sidecar is a later capability.

## Challenge LLM fixture

Set `services.llm.response` to the exact text the mock should return. The sandbox supplies `LLM_BASE_URL`, `LLM_API_KEY` and `LLM_MODEL` to the challenge app. POST JSON to `/chat/completions` under that base URL with the supplied bearer credential. The mock returns the fixed text in `choices[0].message.content` for every request. No real model or provider key is used in challenge runs.
