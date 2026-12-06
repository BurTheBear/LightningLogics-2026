# PyroBot — AEGIS-DRAG Edition

**Autonomous Edge-AI Kitchen Fire-Response Rover** · *Team LightningLogics* · **Gaicom AI Hackathon 2026** (*AI for Local Businesses*)

![Compute](https://img.shields.io/badge/Compute-Qualcomm%20Arduino%20UNO%20Q-0297DE?style=flat-square)
![Edge AI](https://img.shields.io/badge/Edge%20AI-YOLO26n%20ONNX%20%C2%B7%2020%25%20Lock-FC734D?style=flat-square)
![Suppression](https://img.shields.io/badge/Suppression-AEGIS--DRAG%20Passive%20%C2%B7%200.25%20ft%20Stop-2ECC71?style=flat-square)
![Streaming](https://img.shields.io/badge/Streaming-Zero--Copy%20%2Fws%2Fcamera%20%C2%B7%201--Credit-0F172A?style=flat-square)
![Thermal Budget](https://img.shields.io/badge/Thermal%20Cap-%E2%89%A470%25%20CPU%20%26%20GPU-6366F1?style=flat-square)

**PyroBot (AEGIS-DRAG Edition)** is an on-device AI fire-response rover built for small local restaurants to detect and smother **small, contained kitchen fires** rapidly—using **zero water**, **zero cloud round-trips**, and **`0` arm motors**. Everything from `YOLO26n` fire inference and real-time people/obstacle recognition to immediate `100%` max-speed pursuit and `±100%` 4WD tank-pivot control runs locally on a **Qualcomm Arduino UNO Q**, paired with a unified multi-platform suite spanning an on-board Live Studio, a Next.js Liquid Glass Dashboard, an interactive 3D WebGL Showcase with local Qwen3 WebGPU AI, and a native SwiftUI iPhone app.

> **Hardware & Live Demo Sheet:** See [`HARDWARE (VIVAN)/uno_q_pyrobot/AEGIS_DRAG_SYSTEM.md`](HARDWARE%20%28VIVAN%29/uno_q_pyrobot/AEGIS_DRAG_SYSTEM.md) for the concise judge-ready mechanical spec, verified `FNK0041` pinout, `0.25 ft (7.62 cm)` distance calibration math, thermal budget, and 90-second booth demo runbook.

---

## At a Glance

| Subsystem | AEGIS-DRAG Production Specification |
| --- | --- |
| **Suppression Hardware** | **100% 3D-Printed Passive `AEGIS-DRAG` Body + Front Yellow Fire Blanket** — red & black 1-plate `256×256` **Bambu Lab X2D AMS Pro** shell carrying a **front-mounted yellow dry woven E-glass fiberglass fire blanket** (`~16.5 cm` ahead of the camera lens) that lands directly **on top of the fire** at the `0.25 ft (7.62 cm)` stop; **`0` arm motors**, **zero servos**, **zero springs**, **zero gears**, zero water |
| **Rover Chassis & Mast** | **Freenove 4WD Smart Car (`FNK0041`)** · **ultrasonic pan head removed** · integrated **`2"×3"` USB-C power bank bay** (isolated compute rail) · front-facing **Logitech C925e** mount/mast (`14.5 cm` lens height, `70.42°` HFOV, 720p 60 FPS hardware MJPG) |
| **Edge AI Compute** | **Qualcomm Arduino UNO Q** — **Dragonwing QRB2210** (ARM64 Linux MPU) + **STM32U585** (Zephyr real-time MCU via `Arduino_RouterBridge`) |
| **Fire, People & Obstacle AI** | **`PyroBot-Fire-Spotter-YOLO26n.onnx`** (`416×416`, 9.3 MB, D-Fire **72.8% mAP50** · 79.6% smoke / 66.0% fire) · **`20%`** fire chase / lock threshold · instant real-time people + obstacle + fire recognition (**`40 ms`** obstacle worker cadence on **2 threads**, **`120–250 ms`** HUD box sync) · live **`~X.XX ft (XX.X cm)`** distance boxes |
| **Autonomous Pursuit & Stop** | **Immediate `100%` max-speed fire pursuit** within **`±14%`** center lock (`L == R` PWM, **zero ramp lag**, **direct STM32 dispatch on detection**) · **full `±100%` opposing 4WD tank-pivot turning** outside `±14%` · **always responds to fire even when people are visible** · exact **`0.25 ft (7.62 cm)`** camera-to-fire stop placing the front yellow fire blanket directly **on top of the fire** (`6.9–8.3 cm` hold band, `3.0 cm` floor) |
| **Real-Time Transport** | **Zero-copy instantaneous `/ws/camera` stream** (native hardware MJPG passthrough + strict **1-credit** latest-frame pipelining, GPU `createImageBitmap`, auto `/api/stream.mjpg` fallback) + **`120–250 ms`** HUD box sync + zero-RTT **`/ws/control`** (`< 15 ms` STM32 drive/brake) |
| **Live Demo Endpoints** | Wi-Fi **`Virus`**: **`http://10.0.0.24:7000`** (`http://q.local:7000`, `http://192.168.68.82:7000` fallback) · Cloudflare HTTPS/WSS tunnel: **`https://holder-stopped-performing-microphone.trycloudflare.com`** |
| **Thermal / Power Cap** | **`≤70%` CPU & GPU budget ceiling** — ONNX/OpenCV/PyTorch thread caps + adaptive duty pacing + WebGL **`DPR ≤ 1.5`** & **45 FPS** pacing for cool, all-day judging demos |
| **Hard Safety Interlocks** | Latched hardware/software **E-STOP**, **`650 ms` MCU dead-man motor watchdog**, dual-mode HC-SR04 ultrasonic guard (**`7.2 cm`** fire-approach guard / `< 26 cm` general front obstacle guard), **`< 5.80 V`** under-load 2S Li-ion protection, disconnect auto-brake |

---

## 1. AEGIS-DRAG Passive Fire-Smothering Architecture

Articulated arms, multi-gear linkages, and high-current actuation servos are the #1 failure point on compact mobile robots—they strip gears, brown out shared battery rails, snag in tight spaces, and take minutes to reset.

**AEGIS-DRAG replaces active deployment mechanics with pure passive physics:**

- **100% 3D-Printed Passive AEGIS-DRAG Body & Front Yellow Fire Blanket:** A red & black **1-plate `256×256` Bambu Lab X2D AMS Pro** 3D-printed body mounts directly onto the Freenove 4WD Smart Car (`FNK0041`) with a **front-mounted yellow dry woven E-glass fiberglass fire blanket** (`~16.5 cm` ahead of the camera lens) so stopping at exact **`0.25 ft (7.62 cm)`** camera-to-fire places the blanket directly **on top of the fire**. With **`0` arm motors**, **zero servos**, **zero springs**, and **zero gears**, there is nothing to stall, strip, snap, or misfire.
- **Zero Water, Ever:** Water flashed onto hot cooking oil causes explosive steam-grease splatter. The front yellow dry woven fiberglass blanket starves oxygen cleanly on small contained flames.
- **Integrated `2"×3"` Power Bank Bay:** A dedicated `2"×3"` chassis bay houses a compact USB-C power bank that powers the **Qualcomm Arduino UNO Q** and **Logitech C925e** independently of the 2S 18650 drive pack—eliminating compute brownouts during full `±100%` opposing 4WD tank pivots.
- **Front-Facing Logitech C925e Mount (Ultrasonic Pan Head Removed):** With the fragile ultrasonic pan head removed, a rigid front-facing optical mount/mast holds the Logitech C925e at `14.5 cm` lens height (`78°` DFOV → `70.42°` HFOV / `43.30°` VFOV, hardware-compressed MJPG 720p @ 60 FPS) for clear kitchen sightlines and accurate close-range floor-plane estimation.

---

## 2. On-Device Edge AI, Instant Recognition & Autonomous Pursuit (Arduino UNO Q)

All vision inference, spatial distance math, and closed-loop drive control execute **100% locally on the Qualcomm Arduino UNO Q** with zero cloud dependency:

- **YOLO26n Fire Spotter + Instant People & Obstacle Recognition:** Runs `PyroBot-Fire-Spotter-YOLO26n.onnx` (`416×416` dense ONNX, trained 45 epochs on D-Fire across 14,109 training / 3,098 validation / 4,294 held-out test images — **72.8% mAP50**) alongside real-time people and obstacle recognition (`yolo11s_obstacles_v5.onnx` on a **`40 ms` obstacle worker cadence across 2 threads**) with **`120–250 ms` HUD box sync** across Live Studio, Dashboard, and iOS. Supports hot-swappable `.onnx` models directly on the board.
- **`20%` Fire Chase / Lock Threshold:** Locks onto active flames at **`≥ 20%`** confidence (`PYRO_CONFIDENCE=0.20`, `PYRO_DEPLOY_THRESHOLD=0.20`, `0.0 s` confirm delay) for fast, decisive pursuit without hesitation.
- **Immediate `100%` Max-Speed Pursuit & Full `±100%` Opposing 4WD Tank-Pivot Turning (`±14%` Center Lock):** Whenever the detected fire sits within **`±14%`** of image center (`|dx_norm| ≤ 0.14`), PyroBot charges immediately at **100% max speed** (`L == R == 100%` PWM) with **zero ramp lag on fire detection** and **direct STM32 dispatch on detection** (`stm32.set_drive(..., force=True)`), smoothly braking (`55% → 38%` across `16.0–8.3 cm`) right into the stop window. Outside `±14%`, it immediately commands full **`±100%` opposing 4WD tank-pivot turning** (`L = -100% / R = +100%` or `L = +100% / R = -100%`) to overcome 4WD lateral tire scrub and passive blanket drag without stalling.
- **Always Responds to Fire Even When People Are Visible:** In real kitchens—and around crowded hackathon judging tables—staff and judges are always in frame. PyroBot continuously highlights people and obstacles in real time for HUD and telemetry awareness while **never freezing or blocking fire response**.
- **Exact `0.25 ft (7.62 cm)` Camera-to-Fire Stop & Live Distance Boxes:** Using exact Logitech C925e optical intrinsics (`fx ≈ 906 px` @ 720p, `14.5 cm` lens height), dynamic-VFOV ground-plane projection (**`3.0 cm` distance floor**), close-range flame pinhole geometry, and front HC-SR04 ultrasonic fusion (`D7`/`D8`, `90%` weight inside `25 cm`), every fire, person, and obstacle box renders live calibrated range as **`~X.XX ft (XX.X cm)`**. Inside `16 cm`, proportional braking settles the rover dead-on **`0.25 ft (7.62 cm)`** camera-to-fire—placing the **front yellow fire blanket** (`~16.5 cm` ahead of the camera lens) **directly on top of the fire** inside the tight **`6.9–8.3 cm` hold band** (with gentle `-42%` reverse correction if `< 6.9 cm` and a `0.35 s` `YELLOW_BLANKET_SMOTHER` cover glide if the front blanket obscures a close centered flame), backed by a dedicated **`7.2 cm` ultrasonic fire-approach guard** (vs. `26 cm` general front obstacle guard).
- **Zero-Copy Instantaneous `/ws/camera` Stream & Zero-RTT `/ws/control`:** Native **hardware MJPG passthrough** from V4L2 hands raw JPEG frames (`≤ 95 KB`) directly to `/ws/camera` with zero CPU decode/re-encode overhead, paired with strict **1-credit latest-frame pipelining** (zero TCP frame queuing, automatic `/api/stream.mjpg` fallback) and **`120–250 ms` HUD box sync**. Meanwhile, `/ws/control` dispatches joystick, full `±100%` tank pivots, and instant E-STOP commands straight to the STM32U585 (`< 15 ms` reaction) with automatic braking on socket disconnect.

---

## 3. System Architecture

```mermaid
flowchart LR
  subgraph ROVER["PyroBot Rover — Freenove 4WD (FNK0041) + 3D-Printed AEGIS-DRAG"]
    CAM["Front-Facing Logitech C925e Mount<br/>720p 60 FPS Hardware MJPG · Pan Head Removed"]
    PWR["2″×3″ USB-C Power Bank Bay<br/>Isolated 5V Compute Bus"]
    subgraph UNOQ["Qualcomm Arduino UNO Q"]
      MPU["Dragonwing QRB2210 (ARM64 Linux)<br/>YOLO26n (20% Lock) · 40 ms Obs Worker (2T)<br/>±14% 100% Pursuit · ±100% Pivot · 0.25 ft Stop<br/>Zero-Copy /ws/camera (1-Credit) · ≤70% CPU"]
      MCU["STM32U585 (Zephyr MCU)<br/>Direct Fire Dispatch · Arduino_RouterBridge<br/>650 ms Dead-Man Watchdog · Latched E-STOP"]
      MPU <--> MCU
    end
    DRV["Freenove 4WD Shield (D3–D6)<br/>2S 18650 Pack (A0 · <5.80V) · HC-SR04 (D7–D8 · 7.2 / 26 cm)"]
    BLANKET["100% 3D-Printed Red/Black AEGIS-DRAG<br/>Front Yellow Passive Blanket · 0 Motors/Servos/Springs/Gears"]
    CAM --> MPU
    PWR -.-> UNOQ
    MCU --> DRV
    DRV --- BLANKET
  end

  subgraph CLIENTS["Multi-Platform Control & Showcase Stack (≤70% GPU · DPR ≤1.5 · 45 FPS)"]
    STUDIO["UNO Q Live Studio (:7000)<br/>Zero-Copy /ws/camera · 120–250ms HUD · 3D Twin"]
    DASH["Next.js 16 Liquid Glass Dashboard<br/>Supervisor/Chef Roles · Joystick · Incidents"]
    SHOW["WebGL 3D Showcase + Qwen3 WebGPU AI<br/>Three.js · GSAP · Lenis · In-Browser LLM"]
    IOS["Native SwiftUI iOS App<br/>QR Pair · Hold-to-Drive · E-STOP · Pyro Chat"]
  end

  MPU <-->|"Zero-Copy /ws/camera + /ws/control + REST"| STUDIO
  MPU <-->|"Zero-Copy /ws/camera + /ws/control + REST"| DASH
  MPU <-->|"Pyro Connect (:8787) / Direct Link"| SHOW
  MPU <-->|"Pyro Connect (:8787) / pyrobot://pair"| IOS
```

---

## 4. `≤70%` CPU & GPU Thermal / Power Budget Cap

Hackathon demos fail when laptops thermal-throttle or edge boards hit 100% CPU mid-pitch. PyroBot enforces a disciplined **`≤70%` CPU & GPU thermal/power ceiling** across the entire stack so both the UNO Q and presenter machines run cool, quiet, and predictable all day:

| Layer | Enforced Cap / Mechanism | Operational Benefit |
| --- | --- | --- |
| **ONNX Runtime (UNO Q)** | Capped intra-op / inter-op thread pools (`intra_op` bounded to `≤70%` — **2 threads** on 4-core QRB2210 for fire & `40 ms` obstacle workers; `inter_op=1`) + disabled memory-arena spikes | Leaves dedicated ARM64 cores free for V4L2 MJPG capture, zero-copy `/ws/camera`, and `< 15 ms` E-STOP |
| **Zero-Copy MJPG & OpenCV/BLAS** | Native **hardware MJPG passthrough** skips stream re-encoding; `cv2.setNumThreads` / `OMP` / `OPENBLAS` thread caps + half/quarter-res libjpeg DCT decode (`IMREAD_REDUCED_COLOR_2`/`_4`) | Eliminates frame-encode CPU spikes while preserving raw 720p 60 FPS video and instant fire/people/obstacle boxes |
| **Adaptive Duty Pacing** | `os.nice` worker isolation + bounded idle pacing (`≤70%` ceiling during patrol/standby, bypassing pacer delay for immediate fire dispatch on active flames) | Prevents thermal throttling during all-day demos without sacrificing millisecond fire reaction |
| **WebGL / Three.js Clients** | Renderer pixel ratio clamped to **`DPR ≤ 1.5`** + **45 FPS** frame pacing + tab-visibility pause + deferred wiring/model chunks | Keeps GPU load `≤70%` across the 3D Showcase, UNO Q 3D Twin, and Dashboard WebGL backdrop |
| **Dual-Rail Power Isolation** | Dedicated **`2"×3"` USB-C power bank** for UNO Q + C925e; separate **2S 18650** rail for 4WD motors (`< 5.80 V` under-load cutoff) | Zero voltage-sag reboots and no false battery lockouts during high-current `±100%` opposing 4WD tank pivots |

---

## 5. Full Multi-Platform Stack

| Platform | Location | Highlights |
| --- | --- | --- |
| **UNO Q Live Studio** | [`HARDWARE (VIVAN)/uno_q_pyrobot/uno_q_fire_app/`](HARDWARE%20%28VIVAN%29/uno_q_pyrobot/uno_q_fire_app/) | On-board Arduino App Lab UI (`:7000`) with zero-copy instantaneous `/ws/camera` (hardware MJPG passthrough + 1-credit pipelining), **`120–250 ms` HUD box sync**, live `~X.XX ft (XX.X cm)` reticles for fire/people/obstacles, **`±14%`** center-lock corridor, **`0.25 ft (7.62 cm)`** camera-to-fire stop target (placing the front yellow fire blanket directly on top of the fire), Three.js 3D Digital Twin & Tactical Radar, drag-and-drop `.onnx` hot-swapping, and dual-camera 3D triangulation. |
| **Next.js Liquid Glass Dashboard** | [`WEB APP (PRANAV)/`](WEB%20APP%20%28PRANAV%29/) | Apple TV / Liquid Glass inspired Next.js 16 + React 19 + Tailwind CSS 4 web app with Supervisor & Chef roles, embedded UNO Q AI Studio (`/dashboard/uno-q`), zero-copy `/ws/camera` + `120–250 ms` live HUD boxes, analog joystick `/ws/control` (`/dashboard/robot`), Kitchen Overview, Incident Log, voice-enabled Assistant, and persistent global E-STOP. |
| **3D WebGL Showcase + Qwen3 WebGPU AI** | [`WEB APP (PRANAV)/hero-site/`](WEB%20APP%20%28PRANAV%29/hero-site/) | Scroll-choreographed **Three.js + GSAP ScrollTrigger + Lenis** interactive 3D hardware showcase (`DPR ≤ 1.5`, 45 FPS, `≤70%` GPU cap) + **Talk to Pyro**, running **Qwen3 1.7B** free inside the browser on **WebGPU** (`@mlc-ai/web-llm`, `q4f16`/`q4f32`) behind deterministic safety rails and an instant fallback responder. |
| **Native SwiftUI iOS App** | [`pyrobot app/`](pyrobot%20app/) | Apple TV / Liquid Glass iPhone controller (`Home`, `Control`, `Events`, floating `Pyro` chat orb, `Settings`) with QR deep-link pairing (`pyrobot://pair?host=...&code=...`), `/ws/camera` live stream, `0.25 ft (7.62 cm)` standoff telemetry (`20%` default fire threshold), hold-to-drive controls with `650 ms` dead-man brake, and supervisor-gated E-STOP recovery. |

---

## 6. Quick Start & Live Demo Endpoints

### Live UNO Q Endpoints
- **Wi-Fi (`Virus`):** `http://10.0.0.24:7000` (fallbacks: `http://q.local:7000`, `http://192.168.68.82:7000`)
- **Cloudflare HTTPS/WSS Tunnel:** `https://holder-stopped-performing-microphone.trycloudflare.com`

```bash
# 0. Pull Git LFS model weights (PyroBot-Fire-Spotter-YOLO26n.onnx)
git lfs pull

# 1. Deploy local ONNX vision app to Qualcomm Arduino UNO Q & start optional USB bridge
python "HARDWARE (VIVAN)/uno_q_pyrobot/pyrobot_unoq_bridge.py" --deploy --bridge
# -> Opens UNO Q Live Studio at http://127.0.0.1:7000 (or direct on Wi-Fi: http://10.0.0.24:7000)

# 2. Run the Next.js Apple TV / Liquid Glass Dashboard (port 3000)
cd "WEB APP (PRANAV)" && npm install && npm run dev

# 3. Run the 3D WebGL Showcase + Qwen3 WebGPU AI (port 4173) or Pyro Connect QR Pairing (:8787)
cd "WEB APP (PRANAV)/hero-site" && npm install && npm run dev
# Optional QR pairing server (add `-- --sim` for hardware-free simulated rover testing):
npm run pair -- --sim

# 4. Run the Native SwiftUI iOS App
# Open `pyrobot app/Untitled Project.xcodeproj` in Xcode and press Run
```

---

## 7. Repository Map & Team

| Folder | Owner(s) | Contents |
| --- | --- | --- |
| [`HARDWARE (VIVAN)/`](HARDWARE%20%28VIVAN%29/) | **Vivan**, **Shreyansh** | Arduino UNO Q App Lab stack (`uno_q_pyrobot/`), STM32U585 `sketch.ino`, USB bridge, [`AEGIS_DRAG_SYSTEM.md`](HARDWARE%20%28VIVAN%29/uno_q_pyrobot/AEGIS_DRAG_SYSTEM.md), [`ROBOT-LINK.md`](HARDWARE%20%28VIVAN%29/ROBOT-LINK.md) |
| [`AI VISION (ATHARV)/`](AI%20VISION%20%28ATHARV%29/) | **Atharv** | `PyroBot-Fire-Spotter-YOLO26n.onnx` & `.pt`, training/export (`vision_train.py`), live inference (`vision_detect.py`), evaluation & benchmarks ([`reports/fire-spotter.md`](AI%20VISION%20%28ATHARV%29/reports/fire-spotter.md)) |
| [`WEB APP (PRANAV)/`](WEB%20APP%20%28PRANAV%29/) | **Pranav** | Next.js 16 Liquid Glass Dashboard (`src/`) + WebGL/Three.js/GSAP/Lenis 3D Showcase & Pyro Connect server (`hero-site/`) |
| [`WEB APP (PRANAV)/AI ASSISTANT (ABHI)/`](WEB%20APP%20%28PRANAV%29/AI%20ASSISTANT%20%28ABHI%29/) | **Abhi** | Cross-stack integration contracts, AI assistant logic, and shared API schemas |
| [`pyrobot app/`](pyrobot%20app/) | **Pranav** | Native SwiftUI iOS companion app (`Untitled Project.xcodeproj`) |
| [`PRESENTATION (ABHI)/`](PRESENTATION%20%28ABHI%29/) | **Abhi** (+ Shreyansh) | Pitch deck, judge script, and demo video assets |

AI coding agents: read [`AGENTS.md`](AGENTS.md) before making edits.

---

## Safety Notice

PyroBot is an **engineering hackathon prototype** designed exclusively for **small, contained demonstration fires** using dry woven fiberglass smothering (**zero water**). It includes a latched hardware/software Emergency Stop, `650 ms` MCU dead-man watchdog, ultrasonic proximity guard, and low-voltage battery cutoff, and is **never** a substitute for certified UL-300 commercial hood suppression, rated fire extinguishers, sprinkler systems, or calling 911.

