# WEB APP (PRANAV) — Pranav

Read the root [`AGENTS.md`](../AGENTS.md) first.

**Scope:** frontend and web platform — Apple Liquid Glass × Pyro Obsidian Next.js 16 dashboard (Guest / Chef / Supervisor roles, Live UNO Q vs Sample isolation, full live telemetry relay strip, embedded UNO Q AI Studio, analog `/ws/control` joystick, global E-STOP, kitchen overview, fire/smoke incidents, settings) plus Shreyansh's WebGL/Three.js/GSAP/Lenis 3D Showcase & Pyro Connect server inside `hero-site/`.

**Not here:** robot firmware & CAD (→ `HARDWARE (VIVAN)/`), model training/datasets (→ `AI VISION (ATHARV)/`), Abhi's Qwen3 EN/ES assistant contracts (→ `AI ASSISTANT (ABHI)/` in this folder — Abhi's area, leave it alone; use its message formats), native SwiftUI iOS app (→ `pyrobot app/`).

## Stack & Thermal Budget (`≤ 70%` CPU & GPU Cap)
- **Next.js 16** (App Router, React 19, TypeScript, `src/`), **Tailwind CSS v4**, **shadcn/ui**
- **Three.js / React Three Fiber**, **GSAP**, **Lenis** smooth scroll, **anime.js** v4, **Libraries.dev** UI effects (`border-beam`, `thinking-orbs`, `liquid-gooey`, `voice-glow`, `voice-ring`, `distortion-waves`, `bot-avatars`, `metal-fx`, `img-fx`)
- **In-browser AI:** `@mlc-ai/web-llm` (Abhi's **Qwen3 1.7B WebGPU** bilingual **EN/ES** assistant with deterministic fire-safety guardrails)
- **React Bits** and **Watermelon UI** registries configured in `components.json` (`npx shadcn@latest add @react-bits/<component>` / `@watermelon/<component>`)
- **Strict `≤ 70%` CPU & GPU cap:** Clamp every WebGL canvas to **`DPR ≤ 1.5`**, use **~45 FPS demand/paced rendering**, pause render loops on `visibilitychange` and when off-viewport, and respect `prefers-reduced-motion`.

Run: `npm install`, then `npm run dev` → http://localhost:3000

## Deploy

> **Vercel / Cloudflare Pages only see `WEB APP (PRANAV)/`.** Everything the live website needs (including `hero-site/`) must live inside `WEB APP (PRANAV)/`.

### Cloudflare Pages → `pyrobot.pages.dev`
The site is a **static export** (`output: "export"` in `next.config.ts`): `npm run build` writes static assets to `out/`. Keep every page static (no server-only API routes, cookies, or `revalidate`) so static export stays clean.
- Local deploy: `npx wrangler login` once, then `npm run deploy`.
- Dashboard build: root directory `WEB APP (PRANAV)`, build command `npm run build`, output directory `out`.
- `functions/` holds Cloudflare Pages Functions (run on Cloudflare only, not part of the Next export). `functions/api/telegram-alert.js` sends PyroBot alerts to the Telegram group; setup in `AI ASSISTANT (ABHI)/telegram/TELEGRAM-ALERTS.md`. `functions/api/tts.js` gives Pyro chat and Talk to Pyro their ElevenLabs voice (model `eleven_v3`, the most human one; falls back to `eleven_multilingual_v2`) (key stays on Cloudflare as `ELEVENLABS_API_KEY`; set it with `npm run voice:setup`). `src/lib/pyro-voice.ts` falls back to the browser's voices if it isn't set up.

## Pages & Live Hardware Integration
- `/` **is Shreyansh's 3D Showcase** (`hero-site/`: Vite + Three.js + GSAP + Lenis "Meet Pyro" 14-part studio showcase, `/connect.html`, `/talk.html`). **Edit directly in `hero-site/`.** `npm run dev` / `npm run build` run `scripts/build-site.mjs`, building it into `public/` (git-ignored) and adding the Dashboard link. After changing `hero-site/`, run `npm run build` and commit both `hero-site/` and `hero-built/`. Pyro Connect server: `hero-site/server/index.mjs` (`cd hero-site && npm run server` or `npm run pair`). Test suite: `cd hero-site && npm test` (**`160/160` passing**). No sign-in: all CTAs go straight to `/dashboard`; `/sign-in` and `/sign-up` redirect via `public/_redirects`.
- `/dashboard` **Abhi's Qwen3 1.7B WebGPU EN/ES Bilingual Assistant** (`assistant-chat.tsx`, `pyro-lang.tsx`, `pyro-voice.ts`, `pyro-docs.ts`) — answers in English or Spanish with deterministic fire-safety guardrails, shift handoffs, training quiz, and live UNO Q telemetry context.
- `/dashboard/robot` **Live Robot Control** (`robot-control.tsx`, `zero-lag-camera.tsx`, `analog-joystick.tsx`, `src/lib/robot.tsx`) — zero-copy Logitech C925e `1280×720 @ 60 FPS` `/ws/camera` stream, zero-RTT `/ws/control` 4WD joystick & instant E-STOP, manual passive `AEGIS-DRAG` pass/reset, and live alerts. Connects directly to UNO Q (`10.0.0.24:7000` on `Virus` Wi-Fi, `q.local:7000`, `192.168.68.82:7000`, or Cloudflare HTTPS/WSS tunnel `https://holder-stopped-performing-microphone.trycloudflare.com`) or Pyro Connect (`:8787`, `PYRO_ALLOWED_ORIGINS=<origin>`).
- `/dashboard/uno-q` **Embedded UNO Q AI Studio** (`uno-q-studio.tsx`, `pyrobot-twin-3d.tsx`, `src/lib/uno-q-live.ts`) — live `1280×720 @ 60 FPS` HUD with calibrated `~X.XX ft (XX cm)` fire/people boxes, `20%` immediate fire-chase lock & `0.25 ft (7.62 cm)` camera-to-fire stop telemetry, 3D PyroBot digital twin (`DPR ≤ 1.5`, ~45 FPS), drag-and-drop `.onnx` hot-swapping, battery (`5.80 V` cutoff), and zero-RTT drive/E-STOP controls.
- `/dashboard/overview`, `/dashboard/incidents`, `/dashboard/settings`, `/dashboard/ai-check` — kitchen floor map, fire/smoke incident log, essential role-scoped settings, and hidden pre-demo AI safety check tool (`/dashboard/ai-check`).
- **Live UNO Q | Sample Isolation (`src/lib/data-mode.tsx`):** `DataModeProvider` defaults to **`Live UNO Q`** (`"live"`) and switches cleanly to **`Sample`** (`"sample"`) in the header bar (`shell.tsx`). The top bar shows the full live telemetry relay strip (`UNO Q Live` / `UNO Q Offline` + robot state) and global E-STOP (hidden in Sample mode so previews never appear to command real hardware).
- **Three Roles (`src/lib/demo-data.ts`, `src/lib/demo-user.tsx`):** **`Guest`** (default read-safe view across all stations), **`Chef`** (`Priya Shah`, scoped to the Grill station), and **`Supervisor`** (`Dana Kowalski`, full access including clearing latched E-STOP and hardware pairing). Switch anytime in the top bar or avatar switcher (`user-switcher.tsx`).
- **Hardware Ground Truth in UI Copy:**
  - **Fire & smoke only — no spills/mop.** `IncidentKind` is strictly `"Fire" | "Smoke"`. Zero water, ever.
  - **100% Passive `AEGIS-DRAG` Fire Blanket:** zero servo arms, zero SPIKE Prime motors, zero springs, zero gears, zero arm-actuator electronics; Freenove `FNK0041` + Qualcomm Arduino UNO Q (`QRB2210` + `STM32U585`) in a one-plate `256×256` Bambu Lab X2D AMS Pro red & black 3D-printed body with `2"×3"` USB-C power bank bay, front-facing Logitech C925e mount, and front-mounted yellow fire blanket extending `~16.5 cm` ahead of the camera.
  - **`20%` immediate fire-chase threshold**, always pursues fire even when people are visible in frame (tracks people without freezing), immediate `100%` MAX SPEED (`±100%` opposing tank pivot outside `±14%`, dead-straight `100%` sprint within `±14%`), exact **`0.25 ft` (`7.62 cm`)** camera-to-fire stop (`6.9–8.3 cm` hold band — placing the front-mounted yellow fire blanket directly on top of the fire), `5.80 V` battery cutoff, `650 ms` Zephyr `K_MUTEX` watchdog.
- **Unified Design System (Apple Liquid Glass × Pyro Obsidian):** Dark obsidian glass theme matching UNO Q Studio, `hero-site/`, and the SwiftUI iOS app: `#02070A` midnight background, `#14181C` obsidian glass surface, `#0297DE` electric blue primary (`brand`), `#FC734D` cantaloupe ember accent (`ember`), `#E5484D` red strictly for E-STOP (`estop`). Put **dark text on blue and orange** (`text-on-brand` / `text-on-ink`), never white. Prefer semantic theme tokens (`bg-app`, `bg-surface`, `bg-fill`, `border-line`, `text-ink/ink-2/ink-3`, `bg-brand`, `bg-ember`, `bg-estop`). Font: Archivo.
- **Demo video & media:** `PRESENTATION (ABHI)/demo-video/PyroBot_Demo_2026.mp4` is copied to `public/videos/pyro-demo.mp4` (git-ignored) by `scripts/copy-demo-video.mjs`. Real stills live in `public/images/`.

## Agent tools in this folder
- **Playwright MCP** — live browser verification & screenshots (`.mcp.json`, `.vscode/mcp.json`).
- **shadcn MCP** — search and install shadcn, React Bits, and Watermelon components (`components.json`).
- **Cloudflare MCP** & **Vercel MCP** — deployments, logs, and project configuration.
- **Design skills** in `.claude/skills/` (`ui-ux-pro-max`, `taste-skill`, `impeccable`, `emil-design-eng`, `apple-design`, `libraries-dev`) — read references before editing UI or motion, and respect `prefers-reduced-motion` and the `≤ 70%` GPU/CPU cap.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
