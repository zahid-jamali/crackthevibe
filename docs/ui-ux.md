# UI and UX

Goal: a first-time user solves a challenge without instructions. As simple as a chat app. Professional, not fancy.

## Style
- Black, white, neutral greys. No gradients, glows, emoji icons or decorative animation.
- Status uses icon **and** word ("Passed", "Failed"), never colour alone.
- One sans font for text, one mono for code. Body 16px. Spacing on a 4px scale.
- One primary button per screen (solid black). Borders over shadows.
- Light theme first.

## Screens
- **Portal navigation**: challenges, leaderboard and account have separate views. Superadmins also have a challenge review queue, which opens by default for their sessions.
- **Account**: labelled email and password fields, an explicit signup switch, password visibility control and inline feedback. Explain the public display name before signup.
- **Challenges**: simple list with title, level, points, solved mark.
- **Workspace**: Task and a filterable folder explorer sit beside the editor on desktop. The editor has closable file tabs, line numbers, search, line wrapping, per-file undo and syntax highlighting for JavaScript and JSON. Modified files are marked in the explorer and tabs. Run sends an HTTP request to a fresh sandbox using the draft. Run, Report and Results share the panel below the editor. Submitting opens Results and learners can download the published starter ZIP.
- **Result**: passed/failed, numbered check outcomes, total points, report grading status, score and bonus. Users can edit and submit again after a run finishes.
- **Leaderboard**: rank, name, points, solved.
- **Admin**: the challenge review queue opens a dedicated detail view with requirements, original files and sandbox results. Failed validation shows the recorded reason and a retry action. Active validation refreshes automatically. Reviewers can approve and publish the current validated revision or send a rejection reason.

## Behaviour
- Every view has loading, empty and error states. Errors say what to do next.
- Autosave drafts in the browser; warn before discarding.
- Restore edits and the optional report per account and challenge on the same browser. Keep saved drafts available while sandbox runs are pending.
- Disable Submit while running and show progress.
- Confirm destructive actions.

## Accessibility
Keyboard reachable, visible focus, labelled inputs, contrast 4.5:1, works at 360px.
On phones, show Task / Files / Code / Run / Report / Results as tabs.
