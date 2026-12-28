# Scoring

- Any hidden test fails: 0 points.
- All pass: project points.
- Report bonus: up to 50% of project points, only after a pass.

Code points appear immediately after a passing run. An eligible optional report is queued for the separate grader process. The learner sees the report score, bonus and total, along with numbered pass/fail outcomes. Hidden test names, answer-key matches, source and assertion details stay server-side.

## Report score (0-100)
The LLM compares the user's report with the answer key and returns only:
`{ "matched_issue_ids": [], "valid_suggestions": 0, "clarity": 0 }`

| Part | Points |
|---|---|
| Coverage of known issues (weighted: high 3, medium 2, low 1) | 70 |
| Clarity, 0-10 x 2 | 20 |
| Valid extra suggestions, 5 each, max 2 | 10 |

Code validates the JSON, ignores unknown ids and does the arithmetic.
Coverage uses the weighted fraction of unique matches. The final rubric score is rounded to the nearest integer. Bonus points are rounded down from `project points × report score ÷ 200`.

## Fairness
- Leaderboard sums each user's best score per project.
- Only the first report on a passing submission is graded, to stop retry farming.
- Do not reveal which answer-key issues were missed.
- LLM failure: make at most three attempts, with a delay after each failure. Code points remain available throughout.
- Superadmin can override a score; record it in the audit log.

## LLM config
`GRADER_LLM_BASE_URL`, `GRADER_LLM_API_KEY`, `GRADER_LLM_MODEL` in the grader environment. The older `LLM_*` names remain readable by the grader for existing installations.

Use a Chat Completions-compatible base URL, including its version path if needed. The separate grader sends the report, requirements and rubric to the configured provider with a timeout and no tools. It accepts a strict JSON assessment, then calculates the score and bonus locally. Development HTTP providers must be on loopback. Production providers require HTTPS.
