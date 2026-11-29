# PyroBot — 3D Showcase & Web Platform

**Team LightningLogics · Gaicom AI Hackathon 2026**

Interactive 3D showcase, live hardware control console, and in-browser WebGPU voice assistant for **PyroBot 4WD** — an autonomous kitchen fire-suppression rover powered by **Qualcomm Arduino UNO Q** (Dragonwing QRB2210 + STM32U585) that deploys a pre-spread **14×14″ woven fiberglass fire blanket** on a **single straight 180° CNC aluminum arm** whenever local flame confidence exceeds **80%**, with instant hardware and web **E-stop** override.

---

## Three Integrated Pages

| Page | Route | Experience |
| --- | --- | --- |
| **`index.html`** | `/` | **Interactive 3D PyroBot Studio Showcase** — Full-bleed Three.js studio inspection featuring the single straight 180° CNC aluminum arm with attached pre-spread 14×14″ fiberglass blanket, slow sequential 1-by-1 14-part disassembly, smooth reassembly, and scroll-triggered commercial kitchen grease-fire detection with autonomous `>80%` straight-arm suppression. |
| **`connect.html`** | `/connect.html` | **Connect your Pyro** — Live camera feed (MJPEG / WebSocket), real-time fire and all-clear alert timeline, telemetry, and instant emergency stop console. Backed by `server/index.mjs` with pairing-code authentication, strict `Origin` allowlist, a realistic 3D kitchen POV simulator, and a companion client (`server/uno_q_client.py`) for physical Arduino UNO Q rovers. |
| **`talk.html`** | `/talk.html` | **Talk to Pyro** — Conversational assistant powered by Team LightningLogics' in-browser **Qwen3 1.7B WebGPU** AI (`@mlc-ai/web-llm`) paired with deterministic fire-safety guardrails and hands-free **Web Speech** voice I/O, floating over a live reactive 3D PyroBot background. |

---

## Quick Start

**Prerequisites:** Node.js 20+ (and Python 3.10+ with `websockets`, plus optional `opencv-python` / `pyserial`, only if connecting a physical UNO Q rover).

```bash
# 1. Install dependencies
npm install

# 2. Start the Pyro Connect WebSocket & HTTP backend (port 8787)
node server/index.mjs

# 3. Start the Vite dev server in a second terminal (port 4173, proxies /api & /ws -> 8787)
npm run dev
```

Open **`http://127.0.0.1:4173/`** for the 3D Showcase, **`/connect.html`** for the live console, or **`/talk.html`** for the WebGPU voice assistant.

### Build & Test

```bash
# Typecheck and build production bundle to dist/
npm run build

# Run unit & integration test suite (Node test runner)
npm test
```

### Connecting a Physical Arduino UNO Q Rover

Start the backend (`node server/index.mjs`), note the printed pairing code (or set `PYRO_PAIRING_CODE`), and launch the rover companion client:

```bash
python server/uno_q_client.py \
  --ws ws://127.0.0.1:8787/ws?role=rover \
  --code <PAIRING_CODE> \
  --camera 0 \
  --serial COM4
```

No hardware attached? Open `/connect.html` and start the built-in simulated rover (`POST /api/sim/start`) to stream live telemetry and the 3D kitchen POV camera feed.

---

## Architecture & Safety Design

- **Autonomous Dry Suppression (`>80%` threshold):** On-device vision detects pan flames with zero cloud dependency and zero water; the single 180° high-torque pivot servo swings the rigid straight arm down to lay the pre-spread 14×14″ fiberglass blanket directly over the burner.
- **Deterministic Safety Guardrails:** Instant E-stop latch cuts servo power and locks out autonomous deployment until cleared. Conversational responses in `talk.html` pass through deterministic fire-safety guardrails (e.g., never applying water to grease fires, clear E-stop/evacuation guidance).
- **Hardened Local Backend (`server/index.mjs`):**
  - WebSocket roles (`role=operator`, `role=rover`) + pairing code (`PYRO_PAIRING_CODE`, auto-generated per run if unset).
  - Strict `Origin` allowlist (`127.0.0.1`/`localhost` on `4173` and `8787`, extendable via `PYRO_ALLOWED_ORIGINS`).
  - Short-lived confirmation tokens (`POST /api/confirm-token`), deadman motion timeout, and loopback-scoped pairing discovery (`GET /api/pairing`).
  - Configurable via `PYRO_SERVER_HOST` (default `127.0.0.1`) and `PYRO_SERVER_PORT` (default `8787`).

---

## Project Structure

```text
├── index.html              # Interactive 3D PyroBot Studio Showcase
├── connect.html            # Connect your Pyro — live camera, alerts & E-stop console
├── talk.html               # Talk to Pyro — in-browser Qwen3 1.7B WebGPU voice assistant
├── server/
│   ├── index.mjs           # WebSocket + HTTP/MJPEG telemetry & control hub
│   ├── roverSimulator.mjs  # Built-in simulated UNO Q rover for local demos
│   └── uno_q_client.py     # Companion Python client for physical Arduino UNO Q hardware
├── src/
│   ├── scene/              # Three.js robot assembly, 14-part exploded view, kitchen & fire/cloth sim
│   ├── connect/            # Connect console app & realistic 3D kitchen POV camera simulator
│   ├── bridge/             # Shared WebSocket/HTTP hardware bridge
│   ├── data/               # 14-part BOM metadata, story chapters, assistant & telemetry store
│   ├── chapters/ & ui/     # Scrollytelling UI, spec drawer, vision overlays & modals
│   └── audio/              # Procedural Web Audio foley
└── tests/                  # BOM, cloth sim, safety, bridge, telemetry & server test suites
```

---

## Tech Stack

- **3D & Motion:** Three.js, GSAP, Lenis, procedural PBR materials & pre-baked IBL
- **On-Device & Browser AI:** `@mlc-ai/web-llm` (Qwen3 1.7B via WebGPU), Web Speech API
- **Backend & Hardware Bridge:** Node.js, `ws`, Python (`websockets`, `opencv-python`, `pyserial`)
- **Build & Tooling:** TypeScript, Vite, Node built-in test runner (`node --test`)
