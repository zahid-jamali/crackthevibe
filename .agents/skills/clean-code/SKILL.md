---
name: clean-code
description: Use when writing, changing or refactoring any JavaScript in this repo, to keep it production ready and free of AI slop.
---

## Before
- Read the files you will touch and their callers. Reuse what exists.
- Name the smallest change that satisfies the requirement.

## While writing
- Small functions, clear names, early returns. One module, one job.
- Keep route handlers thin: parse, authorize, call a lib function, respond.
- No abstraction until there are two real uses. No unused options.
- Handle each error where you can act on it; otherwise let it reach one central handler.
- Comments explain why, not what.
- Check library APIs against the installed version, not memory.

## Slop check before finishing
Unused code or dependency? Duplicate helper? Empty catch? Fallback that hides a bug?
Placeholder text? Invented API? Files nobody asked for? Fix each.
