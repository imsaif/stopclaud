@AGENTS.md

# stopclaud-dashboard

## Project Overview
Local read-only dashboard for Claude Code usage. Parses `~/.claude/projects/**/*.jsonl` (assistant events with `message.usage`), prices each event at API list rates, and surfaces today / 7-day / 30-day / month-to-date / weekly / per-project / per-model / session views. Built specifically to monitor list-price value vs. a flat Claude Max subscription — no hooks, no blocking.

## Tech Stack
- Next.js 16 (App Router, Turbopack, React 19, TypeScript)
- Tailwind CSS v4
- Server components only — no client JS, no DB. State lives in `~/.claude/projects/` JSONL files.

## Key Files
- `lib/pricing.ts` — USD-per-1M-token table for opus / sonnet / haiku, plus `costUSD()` that handles input, output, ephemeral 5m/1h cache writes, and cache reads. Substring-matches model name.
- `lib/reader.ts` — async walks the projects dir, parses `assistant`-typed JSONL lines, returns `AssistantEvent[]` with cost + token tags.
- `lib/aggregate.ts` — buckets events by day, ISO-Mon-week (8 weeks), project, model, session. Computes `monthToDateCost`.
- `lib/plan.ts` — subscription config (`PLAN.monthlyUSD`); edit when tier changes.
- `app/page.tsx` — server-rendered dashboard. Sections: header, Plan ROI banner, 4 stat cards, last-7-day bar chart, weekly trend (8 weeks + WoW delta), by-project + by-model bars, recent sessions table.
- `app/api/usage/route.ts` — JSON endpoint mirroring the page data.

## Run
- `npm run dev` (Turbopack). Defaults to :3000, falls back to :3001 if busy.

## Recent Sessions
Track of recent development sessions.

### Session 2026-04-29 18:01 (MacBook)
- **Pattern:** General updates
- **Status:** Shipped v0
- **Files Changed:** 8
- **Tests Added/Modified:** 0
- **Notes:** Built the initial stopclaud dashboard end-to-end. Added `lib/pricing.ts` (per-model API list rates incl. ephemeral 5m/1h cache writes), `lib/reader.ts` (parses `~/.claude/projects/**/*.jsonl` assistant events), `lib/aggregate.ts` (day/week/project/model/session buckets + month-to-date), `lib/plan.ts` (Claude Max 20× subscription config), and the server-rendered `app/page.tsx`. Reframed all dollar figures as list-price equivalents and added a Plan ROI banner showing month-to-date multiplier vs $200 Max plan (~35× currently). Added an 8-week weekly-trend chart with WoW delta badge, current-week shaded "in progress". Fixed an early bar-chart bug where `items-end` on the flex row collapsed columns to zero. Verified live at localhost:3001 — all-time $7,070 across 16,290 messages, top project aiex.


