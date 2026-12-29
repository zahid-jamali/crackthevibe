# Challenge format

Run platform tests with `npm test`. Challenge tests run inside the worker sandbox and are excluded from the platform test command.

## Debugging package v1

Submit a private ZIP with the following entries at the archive root.

```text
manifest.json
requirements.md
starter/
  server.js
  src/
reference/
  server.js
  src/
hidden/
  tests/
    behavior.test.js
  report.json
```

`manifest.json` defines the challenge type, format version and public metadata. Set `entry` relative to the starter and reference directories. It must exist in both. The editor opens this file by default.

```json
{
  "formatVersion": 1,
  "type": "debugging",
  "challenge": {
    "slug": "shipping-quotes",
    "title": "Shipping Quotes",
    "description": "Repair a shipping quote service against its published contract.",
    "difficulty": "easy",
    "points": 100,
    "runtime": "nodejs",
    "entry": "server.js"
  }
}
```

The manifest also accepts `env`, `services` and `comments` inside `challenge`. Omitted `env` and `comments` default to an empty object and string. Node.js is the supported runtime for v1. The format version describes the package structure, while the project revision tracks resubmissions of an individual challenge.

`requirements.md` is the learner's public task specification. It should describe observable behavior, inputs and expected outputs.

`hidden/report.json` is the private answer key used by the report grader. Give each issue a stable ID and describe the actual defect and fix.

```json
{
  "issues": [{
    "id": "threshold-boundary",
    "title": "Free shipping threshold",
    "severity": "medium",
    "description": "Orders at the stated threshold receive the standard shipping fee.",
    "fix": "Treat the free shipping threshold as inclusive."
  }]
}
```

Use UTF-8 text files, portable relative paths and consistent directory spelling. The ZIP and its expanded content are each limited to 1,000,000 bytes, each file to 200,000 bytes, and the three code bundles together to 100 files. The ZIP can contain up to 512 entries, including directory records and the three metadata files. Stored and DEFLATE entries are supported. The package rejects encrypted entries, symbolic links, other special files, path conflicts and unexpected root entries.

Upload the complete archive with the [Agent API](api.md#agent-api-authorization-bearer-agent-key). The API validates both ZIP and JSON submissions against the same project contract. After publication, starter ZIPs contain only the original project files at the archive root, ready to open locally.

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
