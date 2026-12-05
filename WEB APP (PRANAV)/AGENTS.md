# WEB APP (PRANAV) — Pranav

Read the root [`AGENTS.md`](../AGENTS.md) first.

**Scope:** frontend and web app only — supervisor and chef dashboards, role-based bot settings (zones, schedules, alerts, sensitivity), live status, alerts, login.

**Not here:** robot code (→ `HARDWARE (VIVAN)/`), detection models (→ `AI VISION (ATHARV)/`), the assistant/shared APIs (→ `AI ASSISTANT (ABHI)/` in this folder — Abhi's area, leave it alone; use its message formats).

## Stack
- **Next.js** (App Router, TypeScript, `src/`), **Tailwind CSS v4**, **shadcn/ui**
- **Lenis** smooth scroll + **GSAP** (`gsap`, `@gsap/react`) — used on the landing page only (`src/components/smooth-scroll.tsx`, wrapped in `src/app/page.tsx`); the dashboard has its own scroll areas
- **React Bits** and **Watermelon UI** component registries — set up in `components.json`. Add a component with:
  - `npx shadcn@latest add @react-bits/<component>` (browse https://reactbits.dev)
  - `npx shadcn@latest add @watermelon/<component>` (browse https://ui.watermelon.sh)

- **anime.js** (`animejs` v4) — lightweight JS animations: `import { animate, createTimeline, stagger, onScroll } from "animejs"`. Use it in client components (`"use client"`) and respect `prefers-reduced-motion`.
- **Libraries.dev** UI effects (installed): `border-beam`, `thinking-orbs`, `liquid-gooey`, `voice-glow`, `voice-ring`, `distortion-waves`, `bot-avatars`, `metal-fx`, `img-fx`. Great for Pyro's assistant (thinking orbs, voice ring, bot avatar) and alert highlights (border beam). Read the `libraries-dev` skill's reference file before using one — never guess props. Docs: https://libraries.dev

Run: `npm install`, then `npm run dev` → http://localhost:3000

## Deploy

> **Vercel only sees `WEB APP (PRANAV)/`.** That folder is the project root Vercel actually builds and deploys. Anything outside it (other team folders, the repo root) is invisible to the live site, so everything the website needs must live inside `WEB APP (PRANAV)/`.

### Cloudflare Pages → `pyrobot.pages.dev`
The site is a **static export** (`output: "export"` in `next.config.ts`): `npm run build` writes plain files to `out/`. Keep every page static (no server-only features like API routes, cookies or `revalidate`) or the export breaks.
- From your computer: `npx wrangler login` once, then `npm run deploy`.
- Or Cloudflare dashboard → Workers & Pages → Create → Pages → connect the GitHub repo, with root directory `WEB APP (PRANAV)`, build command `npm run build`, output directory `out`.
- `functions/` holds Cloudflare Pages Functions (run on Cloudflare only, not part of the Next export). `functions/api/telegram-alert.js` sends PyroBot alerts to the Telegram group; setup in `AI ASSISTANT (ABHI)/telegram/TELEGRAM-ALERTS.md`.

## Pages (demo — nothing is live yet)
- `/` **is Shreyansh's website** (Vite + Three.js: "Meet Pyro" 3D showcase, `/connect.html`, `/talk.html`). **It lives inside this folder** at `hero-site/` — that is the one and only copy (the old `TempShreyansh/` folder was deleted). **Edit his site directly in `hero-site/`.** `npm run dev` / `npm run build` run `scripts/build-site.mjs`, which builds it into `public/` (git-ignored) and adds a Dashboard link to the built copy only. After changing it, run `npm run build` and **commit both `hero-site/` and `hero-built/`**. `hero-built/` is the last good build of his site (committed): if a deploy server can't build his site, it publishes that copy, so the homepage always shows. The robot pairing server is `hero-site/server/index.mjs` (`cd hero-site && npm run server`). His tests live in `hero-site/tests` (`cd hero-site && npm test`). The old Next.js landing page was removed (`src/components/landing/` is unused). No sign-in: every button goes straight to `/dashboard`; old `/sign-in` and `/sign-up` links redirect there via `public/_redirects`.
- `/dashboard` the AI assistant chat (main feature; scripted demo replies until Abhi's assistant is connected)
- `/dashboard/robot` **Robot control** (real functionality): live camera, E-stop, stop motors, light bar, lay/reload fire blanket, alerts. `src/lib/robot.tsx` (`RobotProvider`, `useRobot()`) connects to Shreyansh's Pyro Connect server (`hero-site/server/index.mjs`) as an operator over WebSocket with the pairing code; run it with `PYRO_ALLOWED_ORIGINS=<dashboard origin> node server/index.mjs`. With no server it falls back to an in-browser demo robot and offers this device's camera. The red E-stop in the dashboard header works on every page. Only supervisors can clear an E-stop.
- `/dashboard/robot` robot control: camera, Stop Pyro, lay fire blanket (with confirm), pause. Dana alone can clear a stop and connect the real robot; Priya alone gets "Keep Pyro away from the grill".
- `/dashboard/overview` (kitchen map + robot status + tonight), `/incidents`, `/settings` (essentials only). Kept simple on purpose: if staff wouldn't use it, it's not there (no Team, Help, chat history, share, attach or fake export buttons). Old `/dashboard/map`, `/dashboard/team` and `/dashboard/story` links redirect.
- **Demo users:** `demoUsers` in `src/lib/demo-data.ts` (only two: Dana = Supervisor, Priya = Chef at the Grill). `src/lib/demo-user.tsx` (`DemoUserProvider`, `useDemoUser()`) remembers who you are in `localStorage`; switch from the avatar at the bottom of the dashboard rail (`components/dashboard/user-switcher.tsx`). Chefs see only their station's settings, their station outlined on the map, incidents filtered to their station.
- Demo data: `src/lib/demo-data.ts`. Brand colours/fonts: `src/app/globals.css`.
- **Fire only, no spills.** PyroBot handles small kitchen fires and smoke only. The dashboard has no spill incidents, mop pad, spill alerts or mop settings, and incidents are only `Fire` or `Smoke` (`IncidentKind` in `src/lib/demo-data.ts`). Don't add spill/mop features back. The only spill wording left is Pyro's scope answer that it does **not** handle spills (`src/lib/pyro-docs.ts`, `pyro-knowledge.ts`, and one guard question in `pyro-safety-tests.ts`), which matches Shreyansh's site ("no spill cleanup").
- **Theme (same as the iOS app):** one dark theme, no light mode. 60% midnight `#02070A` (backgrounds), 30% electric blue `#0297DE` (`brand`: primary buttons, active tab, selection, toggles), 10% cantaloupe `#FC734D` (`ember`: fire, the blanket). Red `#E5484D` (`estop`) only for stop. Put **dark text on blue and orange** (`text-on-brand` / `text-on-ink`), never white: white fails contrast on both. **Use theme colours, not hex:** `bg-app`, `bg-surface`, `bg-fill`, `bg-fill-strong`, `bg-banner`, `border-line`, `border-line-strong`, `text-ink/ink-2/ink-3`, `bg-brand`, `bg-ember`, `bg-estop`. Font: Archivo.
- **3D robot:** `src/components/device/pyro-scene.tsx` models PyroBot in code (three.js / React Three Fiber). Change shapes and colours there to match the real prototype. The robot is a **car-style four-wheel rover**. `src/components/device/story-stage.tsx` is the scroll story (drive in → spot fire → confirm → lay blanket → back off); its timing lives in `steps` and in the `story` branch of `pyro-scene.tsx`.
- **Hero:** `src/components/landing/device-hero.tsx` shows the real prototype photo with an anime.js parts breakdown (callout lines draw out to labels on load, dots ping, everything clears as you scroll). Callout positions live in `callouts`.
- **How it works:** `src/components/landing/demo-steps.tsx`, three real demo-video stills (detect → confirm → blanket) revealed by anime.js on scroll.
- **Robot breakdown ("Inside" section):** `src/components/landing/robot-breakdown.tsx`. An anime.js timeline synced to scroll (`onScroll`) zooms into the real prototype photo part by part and draws rings with `createDrawable`. Part names, specs and positions (% of the photo) live in the `parts` list; they come from the demo video.
- **Demo video:** the real file lives in `PRESENTATION (ABHI)/demo-video/PyroBot_Demo_2026.mp4`. `npm run dev` / `npm run build` copy it to `public/videos/pyro-demo.mp4` (git-ignored) via `scripts/copy-demo-video.mjs`, and it plays in the Demo section. Poster: `public/images/pyro-demo-poster.jpg`.
- Photos go in `public/images/`. All current photos are real frames from the demo video: `pyro-demo-poster.jpg` (robot), `pan-fire.jpg`, `demo-detect.jpg`, `demo-confirm.jpg`, `demo-smother.jpg`, `demo-app.jpg` (companion app, used in the Roles section). Re-grab a frame with exact timing: `ffmpeg -i <video> -ss <seconds> -frames:v 1 -q:v 3 out.jpg` (put `-ss` after `-i`, or it jumps to the wrong moment).

## Agent tools in this folder
- **Playwright MCP** — lets the agent open the site in a real browser, click around, and screenshot. Config: `.mcp.json` (Claude Code) and `.vscode/mcp.json` (Copilot in VS Code). Open this `WEB APP (PRANAV)` folder as the project for them to load.
- **shadcn MCP** — lets the agent search and add components from shadcn, React Bits, and Watermelon (uses the registries in `components.json`).
- **Clerk MCP** — Clerk auth docs/snippets for when real sign-in is added. Not used: the app has no sign-in; demo users are picked in the dashboard.
- **Cloudflare MCP** (`https://mcp.cloudflare.com/mcp`) — the full Cloudflare API: Pages/Workers, builds, account resources and docs. Each person signs in to Cloudflare the first time it's used.
- **Vercel MCP** — deploys, logs, and project settings on Vercel. Each person signs in to Vercel the first time it's used.
- **Design skills** in `.claude/skills/` (Claude Code and Copilot both read this folder):
  - `ui-ux-pro-max` — styles, palettes, fonts, UX rules
  - `taste-skill` — avoids generic "AI-looking" UI
  - `impeccable` — design critique, audit, polish
  - `emil-design-eng` — Emil Kowalski's animation & UI polish
  - `apple-design` — Apple-style motion, gestures, materials, type
  - `libraries-dev` — how to use the Libraries.dev effects above, and where they fit
  Use them for any UI or animation work. Respect `prefers-reduced-motion`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
