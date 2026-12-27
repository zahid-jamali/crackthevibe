---
name: frontend
description: Use when building Next.js pages, React components, forms or Tailwind styling.
---

- Server Components by default; `"use client"` only for interactivity, as low in the tree as possible.
- Never import server modules (db, secrets) into client code; mark them `server-only`.
- Send the client only the fields it shows. Select columns explicitly.
- Semantic elements first: button, a, label, table, nav, main.
- Tailwind with a few shared components (Button, Input, Table); no copied class soup.
- Forms: client hints plus server validation; pending state; prevent double submit.
- Avoid effects for derived data. Clean up timers and polling; poll with backoff.
- Load the code editor lazily.
- Verify: `npm run build`, no console errors, mobile width.
