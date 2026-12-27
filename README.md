# Nikolai Selivanov · Unity portfolio

[Portfolio](https://nselivanov.pages.dev/) · [Experience](https://nselivanov.pages.dev/experience/) · [Pet Projects](https://nselivanov.pages.dev/projects/) · [Open source](https://nselivanov.pages.dev/projects/#open-source)

Cloudflare Pages serves the main site at `nselivanov.pages.dev`. Its service binding forwards API requests to the `online-cv` Worker. Both hosts use the same analytics database. The [original Worker](https://online-cv.kekchpekk.workers.dev/) and [GitHub Pages](https://kekchpek.github.io/online-cv/) still work for existing links. Keep navigation and assets relative.

## Publishing

Use Node.js 24 and run `npm ci`. Run `npm test` before publishing. The Worker build copies public assets into `dist/` and `pages/dist/`. Do not commit `dist/`.

- For local development, run `npx wrangler d1 migrations apply DB --local` and `npm run dev`. Append `?test_analytics=1` to a local page to test data collection with the local database. Use an independent random `STATS_KEY` of at least 32 characters in the ignored `.dev.vars` file for a local dashboard.
- For Cloudflare, sign in with `npx wrangler login --scopes account:read user:read pages:write workers_scripts:write d1:write` if needed. Apply any new migrations with `npx wrangler d1 migrations apply DB --remote`. Publish both the Worker and Pages with `npm run deploy`. The Worker build prepares both output directories.
- Push to `master` separately to update the GitHub Pages copy. Add new event labels to `worker/labels.json` before publishing new buttons. When changing the primary hostname, update the tracker, share link builder, canonical and social links, the PDF, and any local login shortcut together.

## Analytics

The owner can sign in at [the private dashboard](https://nselivanov.pages.dev/stats/). The HTML shell is public. Reporting requires an authenticated session. To rotate the owner key, generate a fresh random 256-bit value in a password manager and use `npx wrangler secret put STATS_KEY`. Rotation invalidates existing sessions and login shortcuts. Keep all keys and shortcuts outside this repository.

The dashboard shows daily Cloudflare requests to public pages and the CV PDF. Known referrers are grouped by page or source category. Cloudflare Pages and the Worker increment the same D1 counters. The GitHub Pages fallback has no server counters. The counters use ordinary HTTP requests and respect Do Not Track and Global Privacy Control. The database stores UTC dates, fixed resource and referrer labels, and totals for 90 days. Repeat requests, bots and partial file requests can count.

Visitors can opt in to detailed analytics in the footer and withdraw there at any time. A random tab ID groups views with a 30-minute inactivity timeout. Visible seconds are cumulative, with updates on clicks, every minute and on leaving a page. The opt-in report measures CV clicks. Closing a tab abruptly, blockers and opting out may reduce reported activity.

The D1 database holds page and link labels, times, random IDs, country, device category, recognized referrer or campaign tags. It has no visitor IP, email, full URL or raw user-agent fields. The daily cleanup removes page views older than 90 days. Use non-personal source and campaign tags such as `?utm_source=linkedin&utm_campaign=unity_jobs`.

## Game statistics

The figures are snapshots. Keep the two [Unlucky Mummy](https://store.steampowered.com/app/4396620/Unlucky_Mummy/#app_reviews_hash) review summaries on Home and Pet Projects in sync, including the review date. Use Steam’s all-time rating.

The download milestones on Home come from [Playrix’s ninth anniversary figures](https://wnhub.io/news/other/item-52527), the combined iOS and Android figure for Mighty Match, and [Product Madness](https://www.productmadness.com/games/cashman-casino/). The monthly player count in Experience is a separate metric.

## Artwork

`assets/99-bubble-jump.webp` is adapted from [the team’s 99 Bubble Jump artwork](https://globalgamejam.org/games/2025/99-bubble-jump-1), licensed under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).
