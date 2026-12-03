# Project Notes
_Last updated: 2026-12-02_

## What this project is
PyroBot: AI kitchen-safety robot for the Gaicom AI Hackathon (team LightningLogics). Pranav owns `WEB APP (PRANAV)/` (Next.js landing page + supervisor/chef dashboard). Read root `AGENTS.md` and `WEB APP (PRANAV)/AGENTS.md` first.

## How to run it
- `cd "WEB APP (PRANAV)" && npm install && npm run dev` → http://localhost:3000
- Build (static export to `out/`): `npm run build` · Lint: `npm run lint`
- Deploy: Cloudflare Pages (`npm run deploy`) → pyrobot.pages.dev

## Important files
- `src/lib/demo-data.ts` – demo users (Dana=Supervisor, Marco/Leo/Priya=Chefs), zones, incidents
- `src/lib/demo-user.tsx` – DemoUserProvider/useDemoUser (localStorage + useSyncExternalStore)
- `src/components/dashboard/user-switcher.tsx` – avatar menu to switch demo user
- `public/_redirects` – /sign-in, /sign-up, /dashboard/team → /dashboard; /dashboard/map → /dashboard/overview
- `src/components/landing/*` – landing sections (hero, robot-breakdown, demo-steps)

## Current status
- No sign-in anywhere; all CTAs go to /dashboard. Dashboard simplified to Assistant, Overview (map+robot+tonight), Incidents, Settings (essentials). Role-aware: chef settings, map highlight, incidents filter. Dashboard colours are white/light blue (`.app-cool` in globals.css), not cream; a teammate added auto dark mode (Shreyansh's palette).
- Landing page passed taste-skill fixes (contrast, heading scale, buttons, tap size, no-JS labels). ~68 checker FAILs left, mostly by-design scroll stories.

## Recent changes
- 2026-12-02 – iOS polish for judges: launch intro, fire mode (timeline card + arm gauge on Home/Control, glass banner on Events/chat, haptics), skeleton loaders while connecting, staggered rise-in, chat typing dots. New `Motion.swift`. Store now reads `deploying` / `armAngleDeg` and has `firePhase`.
- 2026-12-02 – **Team decision: the blanket deploys autonomously** (rover, >80% confidence, E-stop blocks it; no person confirms). Docs (AGENTS.md, ROBOT-LINK.md, README, FIRE-TYPE.md), dashboard copy + fire alert (auto-deploys, manual stop only) and iOS copy updated. iOS selected tab icon is now flame red (`Color.ember`).
- 2026-12-02 – iOS redesign, Apple TV style + a bit of Apple Games: native Liquid Glass tab bar (Pyro chat = separate round button, `TabRole.prominent`), flame `FlameBackdrop` poster heroes, white capsule + glass circle buttons, gradient station tiles. Pieces in `Theme.swift` (f4d48b1). Website: Talk to Pyro bubbles flattened; design-hook ignores added for generated `public/` copies (bb9962a).
- 2026-12-02 – Merged from `feat/fire-type-guess`: server-side **fire type AI guess** (info only). `hero-site/server/fireType.mjs` (+ worker) runs local SigLIP on 5 camera frames when a fire starts, votes, broadcasts `fire_type`; iOS shows a chip + safety tip on fire events. Docs: `hero-site/FIRE-TYPE.md`. Run `npm run warm-fire-type` once before the demo.
  - **For Atharv:** standalone stopgap, not a replacement for your detector; your detection JSON is unchanged.
  - **For Abhi / Vivan:** the only contract change is ONE new optional server→operator message (`fire_type`, ROBOT-LINK.md §5) + `status.fireType`. No firmware / uno_q_client.py change. It never gates deploy/drive/stop.
- 2026-11-30 – iOS app (pyrobot app/) rebuilt control-first: Home/Control/Events + Pyro chat, real WebSocket link to Pyro Connect server, 'Can't control Pyro right now' toast until rover online, QR quick pair (`npm run pair` in hero-site), red-bar bug fixed (df03ed8..89846c2)
- 2026-11-30 – Robot link spec: HARDWARE (VIVAN)/ROBOT-LINK.md + root AGENTS.md §5 (572f068)
- 2026-11-30 – New brand theme everywhere: midnight #02070A 60% / blue #0297DE 30% / cantaloupe #FC734D 10%, dark text on blue (18c75bd, f55b6b8)
- 2026-11-30 – Deleted TempShreyansh; hero-site/ inside WEB APP (PRANAV) is now the only copy of Shreyansh's site (incl. robot server + tests). Vercel builds only WEB APP (PRANAV)/ (6686ee9)
- 2026-11-29 – Dashboard simplified: removed Team, Map page, Help, chat history/share/attach, fake export, extra settings (b16d2ba)
- 2026-11-29 – Dashboard recoloured white/light blue instead of cream (49d6ec1)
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
- Keep the web app minimal: if staff wouldn't use it, delete it.
- Brand palette: midnight #02070A bg, electric blue #0297DE primary, cantaloupe #FC734D accent; red only for stop. iOS app is the main priority.
- No PRs: everything goes straight to main.
- Ask short clarifying questions for vague/big tasks; plain simple explanations; commit+push small changes to main.

## Open issues
- Atharv's AI VISION folder is empty (only AGENTS.md).
- Server accepts a manual deploy_blanket without a confirm token (apps always send one).
- Rover doesn't support goto/patrol/dock yet (apps show 'Pyro can't do that yet').
- iOS simulator: no Simulator.app GUI; build with CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY=- and launch com.atreyagroup.pyrobot via simctl; first frame takes ~15s.
