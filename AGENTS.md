# AGENTS.md — LightningLogics 2026

Instructions for **every** AI coding agent working in this repo (Claude Code, GitHub Copilot, Cursor, Codex, etc.).
Read this file first, then read the `AGENTS.md` inside the folder you are working in.

---

## 1. The hackathon

**Event:** Gaicom AI Hackathon
**Theme:** *AI for Local Businesses* — build an AI tool that helps a real local business solve a problem a local town business usually faces. (Example given by organizers: a review responder that drafts replies to customer reviews.)

Every decision should answer: **"How does this help a real local restaurant?"**

## 2. Our project — PyroBot ("Pyro" for short)

**Official name:** PyroBot (use this in the pitch, the web app title, and anything judges see).
**Short, informal name:** Pyro (fine in chat, the AI assistant's voice, and UI copy like "Pyro is checking the grill").

An autonomous edge-AI fire-response rover for restaurant kitchens that **detects and smothers small, contained kitchen fires & smoke** — with **zero water**, **zero fragile arm actuators**, and a unified multi-platform control suite for staff. (Fire & smoke only — no spill cleanup / no mopper.)

**The problem:** Small restaurants have busy, crowded kitchens. Grease and pan fires cause injuries, damaged food, health-code shutdowns, and lost revenue. Small businesses can't afford a full-time safety monitor.

**Our solution has 5 connected parts (Apple Liquid Glass × Pyro Obsidian `#02070A` / `#14181C` / `#0297DE` / `#FC734D` / `#E5484D`):**

| Part | What it does |
|---|---|
| **Robot (hardware — `AEGIS-DRAG`)** | **Freenove 4WD Smart Car (`FNK0041`)** powered by a **Qualcomm Arduino UNO Q** (`QRB2210` Linux MPU + `STM32U585` Zephyr MCU via `Arduino_RouterBridge`). Purely 3D-printed one-plate `256×256` Bambu Lab X2D AMS Pro red & black body with an integrated **`2"×3"` USB-C power bank bay**, front-facing **Logitech Webcam C925e** mount, top-deck wire/screw holes, and a **100% passive floor-dragging yellow woven fiberglass fire blanket (`AEGIS-DRAG`)** extending `~16.5 cm` ahead of the camera so stopping at `0.25 ft (7.62 cm)` places it directly on top of the fire. **ZERO servo arms, ZERO SPIKE Prime motors, ZERO springs, ZERO gears, ZERO arm-actuator electronics** (ultrasonic pan head removed; `D2` unoccupied). |
| **On-device AI vision & autonomous pursuit** | Runs **`PyroBot-Fire-Spotter-YOLO26n.onnx`** (`416px`, `{0: smoke, 1: fire}`) + **`yolo11s_obstacles_v5.onnx`** (real-time people & obstacle tracking) locally on the UNO Q. Immediately chases fire at **`20%` confidence** (always moves & pursues fire even when people are visible — logs people for awareness without freezing), drives immediately at **100% MAX SPEED** (`stm32.set_drive(..., force=True)` with zero ramp/slew lag), executes **`±100%` opposing 4WD tank-pivot turns** when off-center (`|dx_norm| > 14%`), sprints dead-straight at `100%` when centered (`±14%`), and stops at **exact `0.25 ft` (`7.62 cm`)** camera-to-fire (`6.9–8.3 cm` hold band — landing the front-mounted yellow fire blanket directly on top of the fire) with calibrated `~X.XX ft (XX cm)` bounding-box distances. |
| **UNO Q Live Studio + Web App** | On-board UNO Q Studio (`:7000`) + Next.js 16 Apple Liquid Glass × Pyro Obsidian Dashboard (`WEB APP (PRANAV)/`) with full live telemetry relay strip, **Guest / Chef / Supervisor** roles, **Live UNO Q vs Sample** isolation, embedded UNO Q AI Studio, analog `/ws/control` joystick, global E-STOP, and the WebGL/Three.js/GSAP/Lenis 3D Showcase + Pyro Connect (`hero-site/`, `160/160` passing tests). |
| **AI assistant (EN/ES)** | Abhi's in-browser **Qwen3 1.7B WebGPU** bilingual (**English & Spanish**) chat/voice assistant with deterministic fire-safety guardrails (never water on grease fires, clear 911/evacuation guidance) and live UNO Q telemetry integration. |
| **Native iOS app** | SwiftUI iPhone controller (`pyrobot app/`, Swift 6 safe) with `UnoQFinder` discovery, `180 ms` live detection boxes, zero-copy `/ws/camera`, zero-RTT `/ws/control`, QR pairing (`pyrobot://pair`), and supervisor-gated E-STOP recovery. |

> ⚠️ **Safety & thermal invariants for every agent:**
> - **Small, contained demo fires only:** never suggest replacing certified UL-300 hood suppression, fire extinguishers, sprinklers, or calling 911. **Zero water**, ever — water flashes burning grease into explosive splatter.
> - **100% passive `AEGIS-DRAG` suppression:** zero servo arms, zero SPIKE Prime motors, zero springs, zero gears, zero arm-actuator electronics.
> - **Verified `FNK0041` STM32 safety:** `D3=Right Dir (LOW=fwd)`, `D4=Left Dir (HIGH=fwd)`, `D5=Right PWM`, `D6=Left PWM`, `D7=HC-SR04 TRIG`, `D8=HC-SR04 ECHO`, `D11/12/13=RGB LEDs`, `A0=4:1 2S 18650 Battery Divider`, `D2` unoccupied; **`5.80 V`** safe under-load battery cutoff; **`650 ms`** Zephyr `K_MUTEX` dead-man motor watchdog; latched hardware/software E-STOP.
> - **Strict `≤ 70%` CPU & GPU thermal cap everywhere:** `70%` ONNX/OpenCV/PyTorch thread cap, `0.70` CUDA memory cap, `/proc/stat` adaptive pacer on UNO Q, and WebGL `DPR ≤ 1.5`, ~45 FPS demand/paced rendering, plus `visibilitychange` + viewport pauses across all web 3D views.

## 3. Team & folder map

```
LightningLogics-2026/
├── HARDWARE (VIVAN)/          → Vivan + Shreyansh · UNO Q app, STM32 firmware, AEGIS-DRAG CAD & hardware docs
├── AI VISION (ATHARV)/        → Atharv · YOLO26n fire/smoke models, training, benchmarks & inference tools
├── WEB APP (PRANAV)/          → Pranav · Next.js 16 Liquid Glass dashboard + hero-site/ 3D showcase & Pyro Connect
│   └── AI ASSISTANT (ABHI)/   → Abhi · Qwen3 EN/ES assistant + shared APIs/message contracts
├── pyrobot app/               → Pranav · Native SwiftUI iOS app (Swift 6 safe, /ws/camera, /ws/control, UnoQFinder)
└── PRESENTATION (ABHI)/       → Abhi (+ Shreyansh) · pitch deck, demo script, demo video
```

| Folder | Owner(s) | What goes here |
|---|---|---|
| [`HARDWARE (VIVAN)/`](HARDWARE%20%28VIVAN%29/AGENTS.md) | **Vivan**, **Shreyansh** | Arduino UNO Q App Lab app (`uno_q_fire_app/`), STM32U585 `sketch.ino`, USB webcam bridge, `AEGIS_DRAG_SYSTEM.md`, `ROBOT-LINK.md`, wiring & CAD notes |
| [`AI VISION (ATHARV)/`](AI%20VISION%20%28ATHARV%29/AGENTS.md) | **Atharv** | `PyroBot-Fire-Spotter-YOLO26n.onnx` & `.pt`, training/export (`vision_train.py`), inference (`vision_detect.py`), scoring/benchmarks, reports |
| [`WEB APP (PRANAV)/`](WEB%20APP%20%28PRANAV%29/AGENTS.md) | **Pranav** | Next.js 16 Liquid Glass dashboard (Guest / Chef / Supervisor, Live UNO Q vs Sample, UNO Q AI Studio) + `hero-site/` (Three.js/GSAP/Lenis 3D showcase & Pyro Connect server) |
| [`WEB APP (PRANAV)/AI ASSISTANT (ABHI)/`](WEB%20APP%20%28PRANAV%29/AI%20ASSISTANT%20%28ABHI%29/AGENTS.md) | **Abhi** | Qwen3 1.7B WebGPU EN/ES assistant specs, fire-safety guardrails, and shared API/message contracts across parts |
| [`PRESENTATION (ABHI)/`](PRESENTATION%20%28ABHI%29/AGENTS.md) | **Abhi** (+ Shreyansh's demo video) | Pitch deck, demo script, **Shreyansh's demo video**, judging notes |
| `pyrobot app/` | **Pranav** | Native SwiftUI iPhone app (Swift 6 safe): Home, Control, Events, Pyro chat, `UnoQFinder`, `180 ms` live boxes, `/ws/camera`, `/ws/control` |

**Deploys:** the live website on Vercel / Cloudflare Pages is built **only from `WEB APP (PRANAV)/`**. Anything the site needs (including Shreyansh's 3D homepage in `WEB APP (PRANAV)/hero-site/`) must live inside it.

**Shreyansh's demo video goes in `PRESENTATION (ABHI)/`** (not `HARDWARE (VIVAN)/`), even though he also works on hardware.

**Abhi is the integrator** — anything that connects two or more parts (robot ↔ web app, vision ↔ robot, assistant ↔ anything) involves him.
The assistant lives **inside** the web app folder, but it's Abhi's area: Pranav's agents leave `AI ASSISTANT (ABHI)/` alone, and Abhi's agents stay inside it unless wiring it into the web app.

## 4. Automatic routing (agents: do this before you write any code)

Work out which folder a task belongs to from **what it's about**, even if the user doesn't name a folder. Then work only in that folder.

```
                       ┌─ motors / sensors / AEGIS-DRAG / UNO Q / CAD ─► HARDWARE (VIVAN)/
                       ├─ camera / detection / ONNX / YOLO / dataset ──► AI VISION (ATHARV)/
   new task ──► what's ┼─ page / dashboard / UI / settings / 3D site ──► WEB APP (PRANAV)/
   it about?           ├─ assistant / chatbot / voice / API / connect ─► WEB APP (PRANAV)/AI ASSISTANT (ABHI)/
                       ├─ iPhone / Xcode / SwiftUI / UnoQFinder ───────► pyrobot app/
                       ├─ slides / pitch / demo video / judges ────────► PRESENTATION (ABHI)/
                       ├─ more than one of these ──────────────────────► integration (rule 2)
                       └─ not sure ────────────────────────────────────► ask the user first
```

| If the task mentions… | Route to |
|---|---|
| motors, 4WD chassis (`FNK0041`), passive `AEGIS-DRAG` fire blanket, CAD / Bambu Lab 3D print, `2"×3"` power bank bay, STM32U585, Arduino UNO Q, HC-SR04 ultrasonic, `5.80 V` battery divider, `650 ms` watchdog, wiring, firmware, robot movement | `HARDWARE (VIVAN)/` |
| camera capture, Logitech C925e, video feed, detection, `YOLO26n` / `yolo11s_obstacles_v5` / ONNX / OpenCV, training, D-Fire dataset, labeling, confidence, false alarms | `AI VISION (ATHARV)/` |
| page, dashboard, Liquid Glass UI, roles (Guest / Chef / Supervisor), Live vs Sample switch, settings, React, Next.js, Tailwind, `hero-site/` Three.js/GSAP/Lenis, charts, notifications | `WEB APP (PRANAV)/` |
| assistant, Qwen3 EN/ES chatbot, voice, LLM prompt, safety guardrails, "connect X to Y", API between robot and web app, message format, end-to-end flow | `WEB APP (PRANAV)/AI ASSISTANT (ABHI)/` |
| iPhone, iOS, SwiftUI, Swift 6, Xcode, `UnoQFinder`, QR pairing | `pyrobot app/` |
| slides, pitch, deck, demo script, video, judges, story, branding for the pitch | `PRESENTATION (ABHI)/` |

**Examples**

| Someone asks… | Goes to | Why |
|---|---|---|
| "Tune the `±100%` opposing tank pivot when fire is off-center" | `HARDWARE (VIVAN)/` | robot movement |
| "The model thinks orange plates are fire" | `AI VISION (ATHARV)/` | detection accuracy |
| "Add a settings card where chefs pick their station" | `WEB APP (PRANAV)/` | UI + chef role |
| "Let the supervisor ask the bot 'is the kitchen clear?' in Spanish" | `WEB APP (PRANAV)/AI ASSISTANT (ABHI)/` | bilingual assistant |
| "Show a live alert on the dashboard when fire exceeds 20%" | `WEB APP (PRANAV)/AI ASSISTANT (ABHI)/` (message format) + `WEB APP (PRANAV)/` (alert UI) | integration — touches 2 parts |
| "Make slide 3 explain the cost of kitchen fires" | `PRESENTATION (ABHI)/` | pitch |
| "Fix the thing" | ❓ ask | no clear match |

Rules:
1. **One clear match →** go there.
2. **Matches several folders →** it's integration work. Put shared contracts (API shapes, message formats) in `WEB APP (PRANAV)/AI ASSISTANT (ABHI)/`, and only touch the other folders where needed. Tell the user which folders you touched.
3. **No clear match →** ask the user one short question before writing code.
4. **Don't edit another person's folder** unless the task needs it — and say so in your reply.
5. You can guess who is asking from the folder they're in or what they're asking about; tailor the answer to that person's part.

## 5. How the parts talk to each other

```
                                   Direct UNO Q Zero-Copy Link (:7000)
  Next.js Dashboard ──┐     /ws/camera (1280×720@60fps MJPG) + /ws/control     ┌─ STM32U585 (FNK0041 4WD D3–D6, D7/D8, A0)
  SwiftUI iOS App ────┼───► Wi-Fi (10.0.0.24 / q.local / 192.168.68.82) ◄──────┤   650 ms Zephyr K_MUTEX · 5.80 V cutoff
  UNO Q Live Studio ──┘     or Cloudflare HTTPS/WSS Tunnel                     ├─ AEGIS-DRAG Passive Fire Blanket (0 servos)
                                          │                                    └─ Logitech C925e ─► YOLO26n + Obstacles v5
                                          ▼
                       Pyro Connect Relay (:8787 · hero-site/server/)
                         ├─ index.mjs · uno_q_client.py · roverSimulator.mjs (160/160 tests)
                         └─ Qwen3 1.7B WebGPU EN/ES AI Assistant
```

- **Full spec: [`HARDWARE (VIVAN)/ROBOT-LINK.md`](HARDWARE%20%28VIVAN%29/ROBOT-LINK.md)** — direct UNO Q endpoints (`/ws/camera`, `/ws/control`, `/api/status`, `/api/estop`) and Pyro Connect WebSocket messages (`drive`, `stop`, `estop`, `clear_estop`, `deploy_blanket` / `reload_blanket` passive 4WD drag pass, `confirm_extinguished`, …). Change it there first, then update the server and clients in the same commit.
- **Live UNO Q endpoints (port `7000`):**
  - Primary Wi-Fi (`Virus` network): `http://10.0.0.24:7000`
  - mDNS & alternate LAN: `http://q.local:7000`, `http://192.168.68.82:7000`
  - Public HTTPS/WSS tunnel: `https://holder-stopped-performing-microphone.trycloudflare.com`
- **Pyro Connect relay:** `WEB APP (PRANAV)/hero-site/server/index.mjs`, rover bridge `…/server/uno_q_client.py`, simulator `…/server/roverSimulator.mjs`. Quick pair: `cd "WEB APP (PRANAV)/hero-site" && npm run pair` (add `-- --sim` for hardware-free testing; prints a `pyrobot://pair?host=…&code=…` QR code).
- **Real-time camera & control:** Hardware Logitech C925e `1280×720 @ 60 FPS` MJPG zero-copy passthrough over 1-credit latest-frame `/ws/camera` + zero-RTT `/ws/control` joystick/E-STOP.
- **Safety rules in the link:** Drive enforces a **`650 ms`** Zephyr `K_MUTEX` dead-man brake and **`5.80 V`** under-load battery cutoff; E-STOP latches until a **Supervisor** clears it; autonomous fire chase triggers immediately at **`20%`** confidence (`±14%` dead-straight `100%` sprint, `±100%` opposing tank pivot outside `±14%`, exact **`0.25 ft` (`7.62 cm`)** camera-to-fire stop in the `6.9–8.3 cm` hold band so the front-mounted yellow fire blanket extending `~16.5 cm` ahead of the camera lands directly on top of the fire) even when people are visible in frame, with zero servo actuators.

Detection event (JSON) from AI VISION, carried inside a fire `alert`:

```json
{ "type": "fire | smoke", "confidence": 0.92, "zone": "grill", "timestamp": "2026-12-05T18:00:00Z" }
```

## 6. Staying in sync (5 people + their agents work at the same time)

**Fetch constantly.** Run `git fetch --all` about **every minute** while working — always at the start of a task, before editing a file, and before every commit and push.
- Claude Code does this automatically through a hook (`.claude/settings.json` → `.claude/hooks/git-sync-check.sh`). It fetches at most once a minute and warns you about new commits.
- Copilot / other agents: there's no hook, so run `git fetch --all` yourself between steps.

**Check if someone else's agent is working.** After fetching, run:
```bash
git log --remotes --since='15 minutes ago' --stat
```
If anyone pushed in the last ~15 minutes, assume they (or their agent) are **still working**:
1. Merge their work into yours first: `git pull --no-rebase`.
2. Don't edit the same files they just touched. If you must, tell the user and ask first.
3. Changes in another person's folder = their area. Leave it alone unless the task needs it.

**Work on `main` only.** Don't create new branches and don't open pull requests — commit and push straight to `main`.

**Commit and push small and often.**
- Commit after **every small working change** (one fix, one feature piece) — don't save up big commits.
- **Push right after each commit**, and at least every ~15 minutes while working, so others see your changes.
- Before pushing: `git fetch` and merge. If the push is rejected, `git pull --no-rebase`, fix any conflicts, then push again.
- **Never** force-push (`git push --force`) or rewrite history on a shared branch.
- Never commit broken code to `main` — make sure it at least runs/builds.

## 7. Ground rules for all agents

- Keep it simple — this is a hackathon. Working demo > perfect code.
- Explain things in plain, short language; some of the team are high-school students.
- Don't commit secrets (API keys, `.env`, Wi-Fi passwords).
- Small, focused commits with clear messages.
- If you're unsure what the user means, ask a clarifying question instead of guessing.

## 8. Live UNO Q vs Sample isolation & role permissions

The web dashboard (`WEB APP (PRANAV)/`) cleanly separates real hardware telemetry from offline presentation previews via `DataModeProvider` (`src/lib/data-mode.tsx`):

- **`Live UNO Q` mode (default):** Connects directly to the Qualcomm Arduino UNO Q (`10.0.0.24:7000` on `Virus`, `q.local:7000`, `192.168.68.82:7000`, or the Cloudflare HTTPS/WSS tunnel) or Pyro Connect (`:8787`), displays the full live telemetry relay strip (`UNO Q Live` / `UNO Q Offline`), streams real `1280×720 @ 60 FPS` `/ws/camera` frames, and enables real `/ws/control` driving and global E-STOP. Never fabricates live rover movement when offline.
- **`Sample` mode:** Switches dashboard widgets cleanly to isolated sample kitchen incidents, map status, and scripted preview telemetry so judges can browse the restaurant workflow even away from the rover — with live E-STOP hidden so sample previews never appear to command real hardware.
- **Three switchable profiles (`src/lib/demo-data.ts`):** **`Guest`** (default read-safe view across all stations), **`Chef`** (`Priya Shah`, scoped to the Grill station), and **`Supervisor`** (`Dana Kowalski`, full access including clearing latched E-STOP and hardware pairing).
- **Native iOS app (`pyrobot app/`):** Uses `UnoQFinder` + live `/ws/camera` & `/ws/control` (`180 ms` live detection boxes, Swift 6 safe) when the rover is reachable, while honestly guarding manual motor controls whenever no rover is connected.

