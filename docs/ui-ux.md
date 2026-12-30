# UI and UX

Goal: a first-time user solves a challenge without instructions. As simple as a chat app. Professional, not fancy.

## Style
- Black, white, neutral greys. No gradients, glows, emoji icons or decorative animation.
- Status uses icon **and** word ("Passed", "Failed"), never colour alone.
- One sans font for text, one mono for code. Body 16px. Spacing on a 4px scale.
- One primary button per screen (solid black). Borders over shadows.
- Light theme first.
- The code editor uses a dark surface with distinct syntax colors for readability. If editor styles are blocked, expose the draft in an editable text field.

## Screens
- **Portal navigation**: challenges, leaderboard and account have separate views. Superadmins also have a challenge review queue, which opens by default for their sessions.
- **Account**: labelled email and password fields, an explicit signup switch, password visibility control and inline feedback. Explain the public display name before signup.
- **Challenges**: simple list with title, level, points, solved mark.
- **Workspace**: Open directly into the editor. The Explorer and challenge brief share a sidebar. The brief links to the optional report and public discussion. A compact header has challenge details, workspace options and Submit solution. File tabs, search, wrapping, per-file undo and syntax highlighting are available while editing. Modified files are marked in the Explorer and tabs. The collapsible Workbench holds HTTP requests, Terminal, Browser and Submissions. Terminal runs the Node.js entry with optional input and arguments and shows its output and exit code. Browser appears for projects with an HTML entry and previews the draft on the isolated preview host. Submitting opens Submissions.
- **Result**: passed/failed, numbered check outcomes, total points, report grading status, score and bonus. Users can edit and submit again after a run finishes.
- **Leaderboard**: rank, name, points, solved.
- **Admin**: the administration sidebar separates challenge review, accounts, discussion moderation and the learner catalog. The challenge queue filters by status. The account directory shows role and join date. Failed validation shows the recorded reason and a retry action. Moderators can hide comments that should no longer be visible to learners.

## Behaviour
- Every view has loading, empty and error states. Errors say what to do next.
- Autosave drafts in the browser; warn before discarding.
- Restore edits and the optional report per account and challenge on the same browser. Keep saved drafts available while sandbox runs are pending.
- Disable Submit while running and show progress.
- Confirm destructive actions.

## Accessibility
Keyboard reachable, visible focus, labelled inputs, contrast 4.5:1, works at 360px.
On phones, the editor opens by default. Explorer and Brief temporarily occupy the editor region, while Workbench opens below it and can expand to fill the workspace.
Open file searches by name or path. Use Ctrl+P or Cmd+P from the workspace, arrow keys to move through matches, and Enter to open a file.
