# Website and SEO

## Pages
| Path | Purpose |
|---|---|
| / | What CrackTheVibe is, how it works, sample challenge |
| /how-it-works | Steps, scoring |
| /challenges, /challenges/[slug] | Public summaries (no code) |
| /leaderboard | Ranking |
| /guides, /guides/[slug] | Useful articles |
| /about, /faq, /contact | Trust |
| /privacy, /terms | Legal (have a person review before launch) |

## First guides
1. How to review AI-generated code
2. Common security bugs in AI-generated Node.js apps
3. Hardcoded API keys: why they happen and how to fix them
4. Broken access control (IDOR) explained
5. How to write a good bug report

## Technical
Server-rendered; unique title and description; one H1; canonical; Open Graph; sitemap.xml;
robots.txt (block /app, /admin, /api); JSON-LD only for content visible on the page;
semantic HTML; fast on mobile.

The published routes currently include the home page, `/how-it-works`, `/challenges` and `/guides/writing-a-bug-report`. The challenge overview provides an example summary and links to the live catalogue in the app. Each public page has its own metadata and canonical URL. The public sitemap lists these pages when `WEBSITE_URL` is set. The app HTML carries `noindex`.

Build with the final HTTPS `WEBSITE_URL` and `APP_URL`. After publishing, confirm each public page is reachable directly and submit `/sitemap.xml` in Search Console once the site property is verified. [Google Search Central SEO guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide)

## Content
Write for developers, with real examples. No keyword stuffing, invented numbers, fake reviews or bulk thin pages.
Good SEO makes pages understandable to Google; it does not guarantee ranking.
