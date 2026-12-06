# PyroBot — 3D Showcase & Pyro Connect Platform

**Team LightningLogics · Gaicom AI Hackathon 2026**

Interactive **Apple Liquid Glass × Pyro Obsidian** (`#02070A` / `#14181C` / `#0297DE` / `#FC734D` / `#E5484D`) 3D studio showcase, live hardware control console, and in-browser WebGPU voice assistant for **PyroBot (`AEGIS-DRAG` Edition)** — an autonomous kitchen fire-response rover built on the **Freenove 4WD Smart Car (`FNK0041`)** and **Qualcomm Arduino UNO Q** (`QRB2210` Linux MPU + `STM32U585` Zephyr MCU via `Arduino_RouterBridge`).

PyroBot uses a **100% passive floor-dragging 14×14″ woven fiberglass fire blanket (`AEGIS-DRAG`)** — **ZERO servo arms, ZERO SPIKE Prime motors, ZERO springs, ZERO gears, ZERO arm-actuator electronics, ZERO water** — inside a purely 3D-printed one-plate `256×256` Bambu Lab X2D AMS Pro red & black body with an integrated **`2"×3"` USB-C power bank bay**, front-facing **Logitech Webcam C925e** mount, top-deck wire/screw holes, and front-mounted yellow fire blanket extending `~16.5 cm` ahead of the camera (`D2` unoccupied). Whenever on-device `PyroBot-Fire-Spotter-YOLO26n.onnx` (`416px`) fire confidence reaches **`20%`**, the rover chases immediately at **100% MAX SPEED** (`±100%` opposing 4WD tank-pivot turning outside `±14%`, dead-straight `100%` sprint within `±14%`, always pursuing even when people are visible in frame) and stops at **exact `0.25 ft` (`7.62 cm`)** camera-to-fire (`6.9–8.3 cm` hold band — landing the yellow fire blanket directly on top of the fire), with instant hardware and web **E-STOP** override.

---

## Three Integrated Pages

| Page | Route | Experience |
| --- | --- | --- |
| **`index.html`** | `/` | **Interactive 3D PyroBot Studio Showcase** — Full-bleed Three.js + GSAP + Lenis studio inspection (`≤ 70%` GPU cap: `DPR ≤ 1.5`, ~45 FPS demand/paced rendering, `visibilitychange` + viewport pauses) featuring the **100% passive `AEGIS-DRAG` floor-dragging 14×14″ fiberglass blanket** (zero arm motors/servos), slow sequential 1-by-1 14-part disassembly, smooth reassembly, and scroll-triggered commercial kitchen grease-fire detection with autonomous **`20%`** immediate chase to **`0.25 ft` (`7.62 cm`)** camera-to-fire. |
| **`connect.html`** | `/connect.html` | **Connect your Pyro** — Live camera feed (zero-copy Logitech C925e `1280×720 @ 60 FPS` `/ws/camera`, MJPEG / WebSocket), real-time fire and all-clear alert timeline, calibrated `~X.XX ft (XX cm)` range & battery telemetry, and instant emergency stop console. Backed by `server/index.mjs` (`:8787`) with pairing-code auth, strict `Origin` allowlist, built-in 3D kitchen POV simulator (`server/roverSimulator.mjs`), and companion UNO Q client (`server/uno_q_client.py`), plus direct UNO Q Wi-Fi (`10.0.0.24:7000` on `Virus`, `q.local:7000`, `192.168.68.82:7000`) & Cloudflare HTTPS/WSS tunnel (`https://holder-stopped-performing-microphone.trycloudflare.com`). |
| **`talk.html`** | `/talk.html` | **Talk to Pyro** — Conversational bilingual (**EN/ES**) assistant powered by Abhi & Team LightningLogics' in-browser **Qwen3 1.7B WebGPU** AI (`@mlc-ai/web-llm`) paired with deterministic fire-safety guardrails and hands-free **Web Speech** voice I/O, floating over a live reactive 3D PyroBot background. |

---

## Quick Start

**Prerequisites:** Node.js 20+ (and Python 3.10+ with `websockets`, plus optional `opencv-python` / `pyserial`, only if connecting a physical UNO Q rover via `server/uno_q_client.py`).

```bash
# 1. Install dependencies
npm install

# 2. Start the Pyro Connect WebSocket & HTTP backend (port 8787)
node server/index.mjs

# 3. Start the Vite dev server in a second terminal (port 4173, proxies /api & /ws -> 8787)
npm run dev
```

Open **`http://127.0.0.1:4173/`** for the 3D Showcase, **`/connect.html`** for the live console, or **`/talk.html`** for the WebGPU voice assistant.

### Build, Pair & Test (`160/160` Tests)

```bash
# Typecheck and build production bundle to dist/
npm run build

# Run full unit & integration test suite (160/160 passing via Node test runner)
npm test

# Print QR pairing code for the SwiftUI iPhone app (add `-- --sim` for simulated rover)
npm run pair -- --sim
```

### Connecting a Physical Qualcomm Arduino UNO Q Rover

Direct zero-copy UNO Q Live Studio runs natively on port `7000` (`http://10.0.0.24:7000` on `Virus` Wi-Fi, `http://q.local:7000`, `http://192.168.68.82:7000`, or `https://holder-stopped-performing-microphone.trycloudflare.com`). To bridge through the local Pyro Connect relay (`:8787`), start `node server/index.mjs`, note the printed pairing code (or set `PYRO_PAIRING_CODE`), and run:

```bash
python server/uno_q_client.py \
  --ws ws://127.0.0.1:8787/ws?role=rover \
  --code <PAIRING_CODE> \
  --camera 0 \
  --serial COM4
```

No hardware attached? Open `/connect.html` and start the built-in simulated rover (`POST /api/sim/start`) to stream live telemetry and the 3D kitchen POV camera feed.

---

## Architecture, Thermal Budget & Safety Design

- **100% Passive `AEGIS-DRAG` Suppression (`20%` Immediate Chase, `0.25 ft` / `7.62 cm` Camera-to-Fire Stop):** On-device `PyroBot-Fire-Spotter-YOLO26n.onnx` (`416px`) + `yolo11s_obstacles_v5.onnx` detect pan flames locally with zero cloud dependency and zero water. At `≥ 20%` fire confidence — even when people are visible in frame (logged for awareness without freezing) — the UNO Q drives the Freenove `FNK0041` 4WD chassis immediately at `100%` MAX SPEED (`stm32.set_drive(..., force=True)`), pivoting with `±100%` opposing torque outside `±14%` and sprinting dead-straight inside `±14%` to settle at **`0.25 ft` (`7.62 cm`)** camera-to-fire (`6.9–8.3 cm` hold band) so the front-mounted `~16.5 cm` passive fiberglass fire blanket lands directly on top of the fire (**zero servos, zero arm actuators**).
- **Deterministic Hardware & Conversational Safety:** Latched E-STOP cuts all 4WD PWM immediately (`D3–D6`), paired with a **`650 ms`** Zephyr `K_MUTEX` dead-man motor watchdog and **`5.80 V`** safe under-load 2S 18650 battery cutoff (`A0` 4:1 divider). Legacy servo-arm actuation commands are rejected/ignored. Conversational responses in `talk.html` pass through deterministic fire-safety guardrails (never water on grease fires, no spill cleanup, clear 911/evacuation guidance).
- **Strict `≤ 70%` CPU & GPU Thermal Cap:** WebGL scenes clamp `DPR ≤ 1.5`, run ~45 FPS demand/paced rendering, and pause automatically on `visibilitychange` and off-viewport scrolling; UNO Q inference caps ONNX/OpenCV/PyTorch threads at 70% with `/proc/stat` adaptive pacing.
- **Hardened Local Backend (`server/index.mjs`):**
  - WebSocket roles (`role=operator`, `role=rover`) + pairing code (`PYRO_PAIRING_CODE`, auto-generated per run if unset).
  - Strict `Origin` allowlist (`127.0.0.1`/`localhost` on `4173` and `8787`, extendable via `PYRO_ALLOWED_ORIGINS`).
  - Short-lived confirmation tokens (`POST /api/confirm-token`), `650 ms` dead-man motion timeout, and loopback-scoped pairing discovery (`GET /api/pairing`).
  - Configurable via `PYRO_SERVER_HOST` (default `127.0.0.1`) and `PYRO_SERVER_PORT` (default `8787`).

---

## Project Structure

```text
├── index.html              # Interactive 3D PyroBot Studio Showcase (AEGIS-DRAG, 14-part exploded view)
├── connect.html            # Connect your Pyro — live camera, alerts & E-stop console
├── talk.html               # Talk to Pyro — in-browser Qwen3 1.7B WebGPU EN/ES voice assistant
├── server/
│   ├── index.mjs           # WebSocket + HTTP/MJPEG telemetry & control hub (:8787)
│   ├── pair.mjs            # QR pairing CLI (`pyrobot://pair`) for the native SwiftUI iOS app
│   ├── roverSimulator.mjs  # Built-in simulated UNO Q rover (AEGIS-DRAG, 20% threshold, 0.25 ft stop)
│   └── uno_q_client.py     # Companion Python client for physical Qualcomm Arduino UNO Q hardware
├── src/
│   ├── scene/              # Three.js robot assembly, 14-part exploded view, kitchen & passive blanket sim
│   ├── connect/            # Connect console app & realistic 3D kitchen POV camera simulator
│   ├── bridge/             # Shared WebSocket/HTTP hardware bridge (rejects legacy servo commands)
│   ├── data/               # 14-part BOM metadata, story chapters, assistant & telemetry store
│   ├── chapters/ & ui/     # Scrollytelling UI, spec drawer, vision overlays & modals
│   └── audio/              # Procedural Web Audio foley
└── tests/                  # 160/160 BOM, cloth sim, safety, bridge, telemetry & server tests
```

---

## Tech Stack

- **3D & Motion:** Three.js (`DPR ≤ 1.5`, ~45 FPS thermal cap), GSAP, Lenis, procedural PBR materials & pre-baked IBL
- **On-Device & Browser AI:** `@mlc-ai/web-llm` (Qwen3 1.7B EN/ES via WebGPU), Web Speech API
- **Backend & Hardware Bridge:** Node.js, `ws`, Python (`websockets`, `opencv-python`, `pyserial`)
- **Build & Tooling:** TypeScript, Vite 6, Node built-in test runner (`node --test`, `160/160` passing)
