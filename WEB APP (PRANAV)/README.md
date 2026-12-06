# PyroBot Web Platform — Apple Liquid Glass × Pyro Obsidian

**Team LightningLogics · Gaicom AI Hackathon 2026 (*AI for Local Businesses*)**

Unified Next.js 16 + React 19 + Tailwind CSS 4 operations dashboard and integrated Three.js/GSAP/Lenis 3D Showcase (`hero-site/`) for **PyroBot (`AEGIS-DRAG` Edition)** — an autonomous Qualcomm Arduino UNO Q kitchen fire-response rover with a **100% passive floor-dragging fiberglass fire blanket** (**zero servo arms, zero SPIKE Prime motors, zero springs, zero gears, zero water**).

---

## Highlights
- **Apple Liquid Glass × Pyro Obsidian Theme:** Unified `#02070A` / `#14181C` / `#0297DE` / `#FC734D` / `#E5484D` dark-glass design language matching UNO Q Live Studio and the native SwiftUI iPhone app.
- **Live UNO Q vs Sample Isolation (`DataModeProvider`):** Defaults to **`Live UNO Q`** for real hardware telemetry, `1280×720 @ 60 FPS` Logitech C925e `/ws/camera` video, zero-RTT `/ws/control` 4WD driving, and global E-STOP; switches cleanly to **`Sample`** for isolated offline demos with live E-STOP hidden.
- **Full Live Telemetry Relay Strip & 3 Roles:** Switch instantly between **`Guest`** (default), **`Chef`** (`Priya Shah` — Grill station), and **`Supervisor`** (`Dana Kowalski` — full control & E-STOP clear), backed by live UNO Q Wi-Fi (`10.0.0.24:7000` on `Virus`, `q.local:7000`, `192.168.68.82:7000`), Cloudflare HTTPS/WSS tunnel (`https://holder-stopped-performing-microphone.trycloudflare.com`), and Pyro Connect (`:8787`, `160/160` passing tests).
- **Abhi's Qwen3 1.7B WebGPU EN/ES Bilingual Assistant:** Runs locally in-browser (`@mlc-ai/web-llm`) in English & Spanish with deterministic fire-safety guardrails (never water on grease fires, clear 911/evacuation rules, honest fire/smoke-only scope).
- **Embedded UNO Q AI Studio (`/dashboard/uno-q`):** Displays calibrated `~X.XX ft (XX cm)` fire & people boxes (`PyroBot-Fire-Spotter-YOLO26n.onnx` `416px` + `yolo11s_obstacles_v5.onnx`), **`20%`** immediate fire-chase lock, immediate `100%` MAX SPEED (`±100%` opposing tank pivot outside `±14%`, dead-straight `100%` sprint inside `±14%`), exact **`0.25 ft` (`7.62 cm`)** camera-to-fire stop (`6.9–8.3 cm` band — landing the front-mounted `~16.5 cm` yellow fire blanket directly on top of the fire), always responding even when people are in frame, `5.80 V` battery cutoff, `650 ms` Zephyr watchdog, 3D PyroBot twin, and `.onnx` model hot-swap.
- **Strict `≤ 70%` CPU & GPU Thermal Cap:** WebGL `DPR ≤ 1.5`, ~45 FPS demand/paced rendering, and automatic `visibilitychange` + viewport pauses keep presenter laptops cool all day.

---

## Routes

| Route | Experience |
| --- | --- |
| `/` | Interactive 3D PyroBot Showcase (`hero-site/`: Three.js + GSAP + Lenis, `/connect.html`, `/talk.html`) |
| `/dashboard` | Abhi's Qwen3 1.7B WebGPU EN/ES bilingual kitchen safety assistant |
| `/dashboard/robot` | Zero-copy `/ws/camera` stream, analog `/ws/control` 4WD joystick, passive `AEGIS-DRAG` pass/reset & E-STOP |
| `/dashboard/uno-q` | Embedded Qualcomm Arduino UNO Q AI Studio, 3D Digital Twin, ONNX Model Loader & calibrated range HUD |
| `/dashboard/overview` | Kitchen floor map, station status & live rover summary |
| `/dashboard/incidents` | Fire & smoke incident timeline (zero spill/mop features) |
| `/dashboard/settings` | Role-scoped station & alert preferences |

---

## Quick Start & Deploy

```bash
# 1. Install dependencies & run Next.js 16 dev server (builds hero-site/ into public/ automatically)
npm install
npm run dev
# -> http://localhost:3000 (landing) and http://localhost:3000/dashboard

# 2. Static production build (outputs to out/ for Cloudflare Pages / Vercel)
npm run build
npm run lint

# 3. Deploy to Cloudflare Pages (pyrobot.pages.dev)
npm run deploy

# 4. Run hero-site 3D Showcase & Pyro Connect test suite (160/160 tests)
cd hero-site && npm install && npm test
```

See [`AGENTS.md`](AGENTS.md) and [`hero-site/README.md`](hero-site/README.md) for contributor details.
