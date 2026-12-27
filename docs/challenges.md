# Challenge format

## Automatic validation before review
- Hidden tests **fail** on the original files.
- Hidden tests **pass** on the reference solution.
Either failing marks the project `invalid`.

## Tests
`node:test` files that use only HTTP against `process.env.BASE_URL`.
Test behaviour, not implementation. No timing or internet dependence.
At least one test per answer-key issue, plus tests that features still work.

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
Use in-memory data or the built-in `node:sqlite`. A Postgres sidecar is a later feature.
