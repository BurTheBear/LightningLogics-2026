# Project Notes
_Last updated: 2026-11-29_

## What this project is
PyroBot: AI kitchen-safety robot for the Gaicom AI Hackathon (team LightningLogics). Pranav owns `WEB APP (PRANAV)/` (Next.js landing page + supervisor/chef dashboard). Read root `AGENTS.md` and `WEB APP (PRANAV)/AGENTS.md` first.

## How to run it
- `cd "WEB APP (PRANAV)" && npm install && npm run dev` → http://localhost:3000
- Build (static export to `out/`): `npm run build` · Lint: `npm run lint`
- Deploy: Cloudflare Pages (`npm run deploy`) → pyrobot.pages.dev

## Important files
- `src/lib/demo-data.ts` – demo users (Dana=Supervisor, Marco/Leo/Priya=Chefs), zones, incidents
- `src/lib/demo-user.tsx` – DemoUserProvider/useDemoUser (localStorage + useSyncExternalStore)
- `src/components/dashboard/user-switcher.tsx`, `role-gate.tsx` – avatar menu, SupervisorOnly
- `public/_redirects` – /sign-in, /sign-up → /dashboard
- `src/components/landing/*` – landing sections (hero, robot-breakdown, demo-steps)

## Current status
- No sign-in anywhere; all CTAs go to /dashboard. Role-aware dashboard works (settings, map highlight, incidents filter, Team supervisor-only).
- Landing page passed taste-skill fixes (contrast, heading scale, buttons, tap size, no-JS labels). ~68 checker FAILs left, mostly by-design scroll stories.

## Recent changes
- 2026-11-29 – Demo users + avatar switcher; role-aware views; removed sign-in pages
- 2026-11-29 – Landing fixes from taste-skill review (commit 08a198b)

## Next steps
1. Shorten robot breakdown (`h-[760vh]`, ~7.6 screens) to 3–4 screens
2. Align page edges (nav 44px vs content 120px) on landing
3. Optional: assistant suggestion chips per chef station

## Decisions & gotchas
- Static export: no middleware/cookies/API routes. Use client state.
- Teammates push often to main; run `git pull --no-rebase` before commits.
- `npm install` rewrites package-lock.json locally (27 lines) – don't commit that.
- taste-skill consistency checker OOMs at 5 widths; use `--quick --widths 1440,390`.
- Don't touch `AI ASSISTANT (ABHI)/`.

## User preferences
- Ask short clarifying questions for vague/big tasks; plain simple explanations; commit+push small changes to main.
