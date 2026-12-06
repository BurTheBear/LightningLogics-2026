# Project Notes
_Last updated: 2026-12-05_

## What this project is
**PyroBot (`AEGIS-DRAG` Edition):** Autonomous edge-AI kitchen fire & smoke response rover for the Gaicom AI Hackathon (Team LightningLogics — *AI for Local Businesses*). Zero water, zero spill/mop features, **100% passive floor-dragging fire blanket** (zero servo arms, zero SPIKE Prime motors, zero springs, zero gears, zero arm-actuator electronics). Read root `AGENTS.md` and each folder's `AGENTS.md` first.

## How to run it
- **UNO Q Live Studio & Bridge (`:7000`):** `python "HARDWARE (VIVAN)/uno_q_pyrobot/pyrobot_unoq_bridge.py" --deploy --bridge`
  - Direct Wi-Fi on `Virus`: `http://10.0.0.24:7000` · mDNS: `http://q.local:7000` · Alternate LAN: `http://192.168.68.82:7000`
  - Public HTTPS/WSS tunnel: `https://holder-stopped-performing-microphone.trycloudflare.com`
- **Next.js 16 Liquid Glass Dashboard (`:3000`):** `cd "WEB APP (PRANAV)" && npm install && npm run dev`
  - Static export (`out/`): `npm run build` · Lint: `npm run lint` · Cloudflare Pages deploy: `npm run deploy` (`pyrobot.pages.dev`)
- **3D Showcase + Pyro Connect Server (`:4173` / `:8787`):** `cd "WEB APP (PRANAV)/hero-site" && npm install && npm run dev` · Pairing server: `npm run pair` (`-- --sim` for simulator) · Tests: `npm test` (`160/160` passing)
- **Native SwiftUI iOS App (`pyrobot app/`):** Open `pyrobot app/Untitled Project.xcodeproj` in Xcode (Swift 6 safe, `UnoQFinder`, `180 ms` live boxes, `/ws/camera`, `/ws/control`)

## Important files
- `HARDWARE (VIVAN)/uno_q_pyrobot/uno_q_fire_app/sketch/sketch.ino` – STM32U585 Zephyr `K_MUTEX` firmware (`D3–D6` Freenove `FNK0041` motors, `D7/D8` HC-SR04, `D11–D13` RGB LEDs, `A0` 4:1 battery divider, `D2` unoccupied, `650 ms` dead-man watchdog)
- `HARDWARE (VIVAN)/uno_q_pyrobot/uno_q_fire_app/python/main.py` – On-device `PyroBot-Fire-Spotter-YOLO26n.onnx` (`416px`) + `yolo11s_obstacles_v5.onnx`, `20%` immediate fire-chase threshold, immediate `100%` MAX SPEED (`stm32.set_drive(..., force=True)`), `±100%` opposing tank pivot outside `±14%`, exact `0.25 ft (7.62 cm)` camera-to-fire stop (`6.9–8.3 cm` band, placing the front-mounted `~16.5 cm` yellow fire blanket directly on top of the fire), `5.80 V` battery cutoff, Logitech C925e `1280×720 @ 60 FPS` MJPG zero-copy `/ws/camera` + `/ws/control`, `≤ 70%` CPU cap
- `AI VISION (ATHARV)/models/PyroBot-Fire-Spotter-YOLO26n.onnx` – Published 45-epoch D-Fire ONNX model (`416px`, `{0: smoke, 1: fire}`) + `vision_train.py`, `vision_detect.py`, `score_vision_frames.py`, `bench_vision_video.py`
- `WEB APP (PRANAV)/src/lib/demo-data.ts` – 3 profiles (`Guest` default, `Dana Kowalski` = Supervisor, `Priya Shah` = Chef at Grill), kitchen zones, Fire/Smoke-only incidents
- `WEB APP (PRANAV)/src/lib/data-mode.tsx` – `DataModeProvider` (`Live UNO Q` default vs `Sample` isolated preview mode)
- `WEB APP (PRANAV)/src/lib/uno-q-live.ts` – UNO Q endpoint discovery (`10.0.0.24:7000`, `q.local:7000`, `192.168.68.82:7000`, Cloudflare tunnel) & live telemetry relay helpers
- `WEB APP (PRANAV)/src/components/dashboard/shell.tsx` – Apple Liquid Glass × Pyro Obsidian shell, role switcher, Live UNO Q | Sample toggle, telemetry relay strip, global E-STOP
- `WEB APP (PRANAV)/src/components/dashboard/uno-q-studio.tsx` – Embedded UNO Q AI Studio (`/dashboard/uno-q`), `ZeroLagCamera`, `AnalogJoystick`, `PyroBotTwin3D`
- `WEB APP (PRANAV)/hero-site/` – Three.js / GSAP / Lenis 3D Showcase (`index.html`), Pyro Connect (`connect.html`), Talk to Pyro (`talk.html`), WebSocket relay (`server/index.mjs`, `uno_q_client.py`, `roverSimulator.mjs`), `160/160` tests

## Current status
- **Mechanical & CAD (`AEGIS-DRAG`):** Freenove 4WD Smart Car (`FNK0041`) + Qualcomm Arduino UNO Q (`QRB2210` + `STM32U585`). Purely 3D-printed one-plate `256×256` Bambu Lab X2D AMS Pro red & black body with integrated `2"×3"` USB-C power bank bay, front-facing Logitech C925e mount, top-deck wire/screw holes, and front-mounted yellow passive floor-dragging fire blanket extending `~16.5 cm` ahead of the camera so it lands directly on top of the fire at stop. Zero servo arms, zero SPIKE Prime motors, zero springs, zero gears, zero arm-actuator electronics; ultrasonic pan head removed (`D2` unoccupied).
- **AI Vision & Pursuit:** `PyroBot-Fire-Spotter-YOLO26n.onnx` + `yolo11s_obstacles_v5.onnx`; **`20%`** immediate fire-chase threshold; always responds & pursues fire even when people are in frame (tracks people for awareness without freezing); immediate `100%` MAX SPEED (`stm32.set_drive(..., force=True)`), `±100%` opposing 4WD tank pivot (`|dx_norm| > 14%`), dead-straight `100%` sprint (`±14%`), stops at exact **`0.25 ft (7.62 cm)`** camera-to-fire (`6.9–8.3 cm` hold band) with calibrated `~X.XX ft (XX cm)` bounding-box distances.
- **Unified Design & Thermal Cap:** **Apple Liquid Glass × Pyro Obsidian** (`#02070A` / `#14181C` / `#0297DE` / `#FC734D` / `#E5484D`) across UNO Q Studio, Next.js Dashboard (no sign-in; Live UNO Q vs Sample isolation; Guest/Chef/Supervisor roles; full live telemetry relay strip; Abhi's Qwen3 1.7B WebGPU EN/ES assistant), 3D Showcase (`160/160` tests), and Swift 6 iOS app (`UnoQFinder`, `180 ms` live boxes, `/ws/camera`, `/ws/control`). Strict **`≤ 70%` CPU & GPU cap** everywhere (70% ONNX/OpenCV/PyTorch thread cap, 0.70 CUDA memory cap, `/proc/stat` adaptive pacer, WebGL `DPR ≤ 1.5`, ~45 FPS demand/paced rendering, `visibilitychange` + viewport pauses).

## Recent milestones
- **2026-12-05 – Full-stack AEGIS-DRAG & instant-pursuit sync:**
  - Standardized 100% passive floor-dragging `AEGIS-DRAG` blanket (zero arm motors/servos/SPIKE Prime/springs/gears; one-plate `256×256` Bambu Lab X2D AMS Pro red & black body with `2"×3"` power bank bay & Logitech C925e mount).
  - Lowered live fire-chase threshold to **`20%`** (immediate chase!) with people-present non-freezing pursuit, immediate `100%` MAX SPEED (`stm32.set_drive(..., force=True)`), `±100%` opposing tank pivots outside `±14%`, exact **`0.25 ft` (`7.62 cm`)** camera-to-fire stop (`6.9–8.3 cm` hold band so the front-mounted `~16.5 cm` yellow fire blanket lands directly on top of the fire), and `5.80 V` safe under-load 2S battery cutoff (`650 ms` Zephyr `K_MUTEX` watchdog).
  - Upgraded camera transport to hardware Logitech C925e `1280×720 @ 60 FPS` MJPG zero-copy passthrough over 1-credit latest-frame `/ws/camera` + zero-RTT `/ws/control`, reachable on `Virus` Wi-Fi (`10.0.0.24:7000`), `q.local:7000`, `192.168.68.82:7000`, and Cloudflare tunnel (`https://holder-stopped-performing-microphone.trycloudflare.com`).
  - Restored clean **Live UNO Q | Sample** isolation (`DataModeProvider`) + **Guest / Chef / Supervisor** roles + full live telemetry relay strip + Abhi's **Qwen3 1.7B WebGPU EN/ES** bilingual assistant on the Apple Liquid Glass × Pyro Obsidian dashboard.
  - Verified **`160/160`** tests in `hero-site/`, Swift 6 safety + `180 ms` live boxes + `UnoQFinder` in `pyrobot app/`, and strict **`≤ 70%` CPU & GPU thermal caps** across UNO Q and all WebGL clients.
  - Published Atharv's 45-epoch `PyroBot-Fire-Spotter-YOLO26n.onnx` & `.pt` plus evaluation/benchmark tooling in `AI VISION (ATHARV)/`.

## Decisions & gotchas
- Static export (`output: "export"`): no Next.js middleware/cookies/API routes; use client state and direct UNO Q / Pyro Connect WebSockets.
- Teammates push often to `main`; run `git pull --no-rebase` before commits.
- Don't commit unrelated `package-lock.json` churn.
- Keep `AI ASSISTANT (ABHI)/` contracts in sync across hardware, vision, web dashboard, and iOS.

## User preferences
- Keep the web app clean and role-focused: Guest (default), Chef (Priya — Grill), Supervisor (Dana — full access & E-STOP clear).
- Brand palette: **Apple Liquid Glass × Pyro Obsidian** (`#02070A` midnight bg, `#14181C` obsidian glass, `#0297DE` electric blue primary, `#FC734D` cantaloupe ember accent, `#E5484D` red strictly for E-STOP).
- No PRs: commit and push small, verified changes straight to `main`.

## Open items
- Rover v2 waypoint actions (`goto` / `patrol` / `dock`) remain roadmap items beyond the core autonomous fire-pursuit and direct `/ws/control` driving modes.
