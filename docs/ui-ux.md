# UI and UX

Goal: a first-time user solves a challenge without instructions. As simple as a chat app. Professional, not fancy.

## Style
- Black, white, neutral greys. No gradients, glows, emoji icons or decorative animation.
- Status uses icon **and** word ("Passed", "Failed"), never colour alone.
- One sans font for text, one mono for code. Body 16px. Spacing on a 4px scale.
- One primary button per screen (solid black). Borders over shadows.
- Light theme first.

## Screens
- **Challenges**: simple list with title, level, points, solved mark.
- **Workspace**: left = Task and file list; centre = editor; bottom = Report and Submit. Task open by default.
- **Result**: passed/failed, test names, points, report status, "Try again".
- **Leaderboard**: rank, name, points, solved.
- **Admin**: plain tables; review page shows files, solution, tests, checks, Approve, Reject.

## Behaviour
- Every view has loading, empty and error states. Errors say what to do next.
- Autosave drafts in the browser; warn before discarding.
- Disable Submit while running and show progress.
- Confirm destructive actions.

## Accessibility
Keyboard reachable, visible focus, labelled inputs, contrast 4.5:1, works at 360px.
On phones, show Task / Files / Code / Report as tabs.
