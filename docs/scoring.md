# Scoring

- Any hidden test fails: 0 points.
- All pass: project points.
- Report bonus: up to 50% of project points, only after a pass.

## Report score (0-100)
The LLM compares the user's report with the answer key and returns only:
`{ "matched_issue_ids": [], "valid_suggestions": 0, "clarity": 0 }`

| Part | Points |
|---|---|
| Coverage of known issues (weighted: high 3, medium 2, low 1) | 70 |
| Clarity, 0-10 x 2 | 20 |
| Valid extra suggestions, 5 each, max 2 | 10 |

Code validates the JSON, ignores unknown ids and does the arithmetic.

## Fairness
- Leaderboard sums each user's best score per project.
- Only the first report on a passing submission is graded, to stop retry farming.
- Do not reveal which answer-key issues were missed.
- LLM failure: retry up to 3 times; code points are kept.
- Superadmin can override a score; record it in the audit log.

## LLM config
`LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` in env.
