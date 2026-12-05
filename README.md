# PyroBot — AEGIS-DRAG Edition

**Autonomous Edge-AI Kitchen Fire-Response Rover** · *Team LightningLogics* · **Gaicom AI Hackathon 2026** (*AI for Local Businesses*)

![Compute](https://img.shields.io/badge/Compute-Qualcomm%20Arduino%20UNO%20Q-0297DE?style=flat-square)
![Edge AI](https://img.shields.io/badge/Edge%20AI-YOLO26n%20ONNX%20%C2%B7%2050%25%20Lock-FC734D?style=flat-square)
![Suppression](https://img.shields.io/badge/Suppression-AEGIS--DRAG%20Passive%20Blanket-2ECC71?style=flat-square)
![Latency](https://img.shields.io/badge/WebSocket-%3C50ms%20Video%20%26%20Control-0F172A?style=flat-square)
![Thermal Budget](https://img.shields.io/badge/Thermal%20Cap-%E2%89%A470%25%20CPU%20%26%20GPU-6366F1?style=flat-square)

**PyroBot (AEGIS-DRAG Edition)** is an on-device AI fire-response rover built for small local restaurants to detect and smother **small, contained kitchen fires** rapidly—using **zero water**, **zero cloud round-trips**, and **zero fragile actuator arms**. Everything from `YOLO26n` fire inference to real-time motor control runs locally on a **Qualcomm Arduino UNO Q**, paired with a unified multi-platform suite spanning an on-board Live Studio, a Next.js Liquid Glass Dashboard, an interactive 3D WebGL Showcase with local Qwen3 WebGPU AI, and a native SwiftUI iPhone app.

> **Hardware & Live Demo Sheet:** See [`HARDWARE (VIVAN)/uno_q_pyrobot/AEGIS_DRAG_SYSTEM.md`](HARDWARE%20%28VIVAN%29/uno_q_pyrobot/AEGIS_DRAG_SYSTEM.md) for the concise judge-ready mechanical spec, verified `FNK0041` pinout, distance calibration math, thermal budget, and 90-second booth demo runbook.

---

## At a Glance

| Subsystem | AEGIS-DRAG Production Specification |
| --- | --- |
| **Suppression Hardware** | **100% Passive Floor-Dragging Fire Blanket (`AEGIS-DRAG`)** — dry woven E-glass fiberglass; **zero servo arms**, **zero external actuator motors**, **zero arm-actuator failure points**, **zero water** |
| **Rover Chassis & Mast** | **Freenove 4WD Smart Car (`FNK0041`)** · integrated **`2"×3"` USB-C power bank bay** (isolated compute rail) · elevated **Logitech C925e** webcam mast (`16.0 cm` lens height, `70.42°` HFOV, 720p MJPG) |
| **Edge AI Compute** | **Qualcomm Arduino UNO Q** — **Dragonwing QRB2210** (ARM64 Linux MPU) + **STM32U585** (Zephyr real-time MCU via `Arduino_RouterBridge`) |
| **Fire Perception** | **`PyroBot-Fire-Spotter-YOLO26n.onnx`** (`416×416`, 9.3 MB, D-Fire **72.8% mAP50** · 79.6% smoke / 66.0% fire) · **`50%`** follow threshold · live **`~X.X ft (XX cm)`** distance boxes |
| **Autonomous Pursuit** | **Dead-straight symmetric pursuit within `±32%`** (`L == R` PWM) · anti-stall tank pivots (`≥ 65–68%` PWM) · **always responds even with people present** · calibrated **`1.0 ft (30.5 cm)`** standoff stop |
| **Real-Time Transport** | **Sub-50 ms** credit-paced binary **`/ws/camera`** stream (GPU `createImageBitmap`, auto `/api/stream.mjpg` fallback) + zero-RTT **`/ws/control`** (`< 15 ms` STM32 drive/brake) |
| **Thermal / Power Cap** | **70% CPU & GPU budget ceiling** — ONNX/OpenCV/PyTorch thread caps + adaptive duty pacing + WebGL **`DPR ≤ 1.5`** & **45 FPS** pacing for cool, all-day judging demos |
| **Hard Safety Interlocks** | Latched hardware/software **E-STOP**, **`650 ms` MCU dead-man motor watchdog**, HC-SR04 `< 26 cm` front ultrasonic guard, `< 6.45 V` 2S Li-ion protection, disconnect auto-brake |

---

## 1. AEGIS-DRAG Passive Fire-Smothering Architecture

Articulated arms, multi-gear linkages, and high-current actuation servos are the #1 failure point on compact mobile robots—they strip gears, brown out shared battery rails, snag in tight spaces, and take minutes to reset.

**AEGIS-DRAG replaces active deployment mechanics with pure passive physics:**

- **100% Passive Floor-Dragging Fire Blanket:** A dry woven fiberglass fire blanket mounts cleanly to the Freenove 4WD Smart Car (`FNK0041`) in a low-profile floor-dragging configuration. With **zero servo arms**, **zero auxiliary actuator motors**, and **zero mechanical linkages**, there is nothing to stall, strip, or misfire.
- **Zero Water, Ever:** Water flashed onto hot cooking oil causes explosive steam-grease splatter. Dry woven fiberglass starves oxygen cleanly on small contained flames.
- **Integrated `2"×3"` Power Bank Bay:** A dedicated `2"×3"` chassis bay houses a compact USB-C power bank that powers the **Qualcomm Arduino UNO Q** and **Logitech C925e** independently of the 2S 18650 drive pack—eliminating compute brownouts during high-torque 4WD tank pivots.
- **Logitech C925e Webcam Mast:** Mounted forward at `16.0 cm` optical height (`78°` DFOV → `70.42°` HFOV / `43.30°` VFOV, hardware-compressed MJPG 720p) for clear kitchen sightlines and accurate floor-plane range estimation.

---

## 2. On-Device Edge AI & Autonomous Pursuit (Arduino UNO Q)

All vision inference, spatial distance math, and closed-loop drive control execute **100% locally on the Qualcomm Arduino UNO Q** with zero cloud dependency:

- **YOLO26n On-Device Fire Spotter:** Runs `PyroBot-Fire-Spotter-YOLO26n.onnx` (`416×416` dense ONNX, trained 45 epochs on D-Fire across 14,109 training / 3,098 validation / 4,294 held-out test images — **72.8% mAP50**). Supports optional hot-swappable obstacle/scene models and SigLIP fire-type classification directly on the board.
- **`50%` Autonomous Follow Threshold:** Locks onto active flames at `≥ 50%` confidence (`PYRO_CONFIDENCE=0.50`) for fast, decisive pursuit without hesitation.
- **Dead-Straight Symmetric Pursuit (`±32%`):** Whenever the detected fire sits within **`±32%`** of image center (`|dx_norm| ≤ 0.32`), PyroBot commands strictly symmetric `L == R` wheel PWM for dead-straight tracking with zero lateral drift. Outside `±32%`, it pivots cleanly in place using anti-stall breakaway torque (`≥ 65–68%` PWM).
- **Always Responds Even with People Present:** In real kitchens—and around crowded hackathon judging tables—staff and judges are always in frame. PyroBot tracks people for HUD and telemetry awareness while **never freezing or blocking fire response**.
- **Calibrated `1.0 ft (30.5 cm)` Standoff Stop & Live Distance Boxes:** Using exact Logitech C925e optical intrinsics (`fx ≈ 906 px` @ 720p), dynamic-VFOV ground-plane projection, apparent flame geometry, and front HC-SR04 ultrasonic fusion (`D7`/`D8`), every fire and obstacle box renders live calibrated range as **`~X.X ft (XX cm)`**. Inside `75 cm`, proportional braking smoothly decelerates the rover to settle right at **`1.0 ft (30.5 cm)`** (`24–36 cm` stop window, with gentle reverse correction if `< 24 cm`).
- **Sub-50 ms Live Video & Control (`/ws/camera` + `/ws/control`):** Credit-paced binary JPEG frames stream over `/ws/camera` with bounded in-flight depth (zero TCP bufferbloat, `< 50 ms` glass-to-glass), while `/ws/control` writes joystick and instant E-STOP commands straight to the STM32U585 (`< 15 ms` reaction) with automatic braking on socket disconnect.

---

## 3. System Architecture

```mermaid
flowchart LR
  subgraph ROVER["PyroBot Rover — Freenove 4WD (FNK0041) + AEGIS-DRAG"]
    CAM["Logitech C925e Mast<br/>720p MJPG · 70.42° HFOV"]
    PWR["2″×3″ USB-C Power Bank Bay<br/>Isolated 5V Compute Bus"]
    subgraph UNOQ["Qualcomm Arduino UNO Q"]
      MPU["Dragonwing QRB2210 (ARM64 Linux)<br/>YOLO26n ONNX · ±32% Pursuit · 1.0 ft Stop<br/>FastAPI :7000 · /ws/camera · /ws/control<br/>≤70% CPU Thread & Duty Cap"]
      MCU["STM32U585 (Zephyr MCU)<br/>Arduino_RouterBridge RPC<br/>650 ms Dead-Man Watchdog · Latched E-STOP"]
      MPU <--> MCU
    end
    DRV["Freenove 4WD Shield (D3–D6)<br/>2S 18650 Pack (A0) · HC-SR04 (D7–D8)"]
    BLANKET["AEGIS-DRAG Passive Blanket<br/>Zero Servos · Floor-Drag Smother"]
    CAM --> MPU
    PWR -.-> UNOQ
    MCU --> DRV
    DRV --- BLANKET
  end

  subgraph CLIENTS["Multi-Platform Control & Showcase Stack (≤70% GPU · DPR ≤1.5 · 45 FPS)"]
    STUDIO["UNO Q Live Studio (:7000)<br/>Sub-50ms HUD · 3D Twin · Radar · ONNX Loader"]
    DASH["Next.js 16 Liquid Glass Dashboard<br/>Supervisor/Chef Roles · Joystick · Incidents"]
    SHOW["WebGL 3D Showcase + Qwen3 WebGPU AI<br/>Three.js · GSAP · Lenis · In-Browser LLM"]
    IOS["Native SwiftUI iOS App<br/>QR Pair · Hold-to-Drive · E-STOP · Pyro Chat"]
  end

  MPU <-->|"/ws/camera + /ws/control + REST"| STUDIO
  MPU <-->|"/ws/camera + /ws/control + REST"| DASH
  MPU <-->|"Pyro Connect (:8787) / Direct Link"| SHOW
  MPU <-->|"Pyro Connect (:8787) / pyrobot://pair"| IOS
```

---

## 4. 70% CPU & GPU Thermal / Power Budget Cap

Hackathon demos fail when laptops thermal-throttle or edge boards hit 100% CPU mid-pitch. PyroBot enforces a disciplined **70% CPU & GPU thermal/power ceiling** across the entire stack so both the UNO Q and presenter machines run cool, quiet, and predictable all day:

| Layer | Enforced Cap / Mechanism | Operational Benefit |
| --- | --- | --- |
| **ONNX Runtime (UNO Q)** | Capped intra-op / inter-op thread pools (`intra_op` bounded; `inter_op=1`) + disabled memory-arena spikes | Leaves dedicated ARM64 cores free for V4L2 camera capture, `/ws/camera`, and `< 15 ms` E-STOP |
| **OpenCV & PyTorch / BLAS** | Thread caps (`cv2.setNumThreads`, `OMP`/`OPENBLAS`/PyTorch thread ceilings) + half/quarter-res libjpeg DCT decode (`IMREAD_REDUCED_COLOR_2`/`_4`) | Eliminates full-frame decode spikes while keeping crisp 720p video and 15 Hz spatial obstacle checks |
| **Adaptive Duty Pacing** | `os.nice` worker isolation + bounded inter-frame yield pacing + on-demand single-encode stream caching | Prevents thermal throttling on the Dragonwing QRB2210 during continuous back-to-back demos |
| **WebGL / Three.js Clients** | Renderer pixel ratio clamped to **`DPR ≤ 1.5`** + **45 FPS** frame pacing + tab-visibility pause + deferred wiring/model chunks | Keeps GPU load `≤ 70%` across the 3D Showcase, UNO Q 3D Twin, and Dashboard WebGL backdrop |
| **Dual-Rail Power Isolation** | Dedicated **`2"×3"` USB-C power bank** for UNO Q + C925e; separate **2S 18650** rail for 4WD motors (`< 6.45 V` guard) | Zero voltage-sag reboots during full-torque skid-steer pivots |

---

## 5. Full Multi-Platform Stack

| Platform | Location | Highlights |
| --- | --- | --- |
| **UNO Q Live Studio** | [`HARDWARE (VIVAN)/uno_q_pyrobot/uno_q_fire_app/`](HARDWARE%20%28VIVAN%29/uno_q_pyrobot/uno_q_fire_app/) | On-board Arduino App Lab UI (`:7000`) with sub-50 ms `/ws/camera` Optical/Thermal/Clean HUD, live `~X.X ft (XX cm)` reticles, `±32%` pursuit corridor, Three.js 3D Digital Twin & Tactical Radar, drag-and-drop `.onnx` hot-swapping, and dual-camera 3D triangulation. |
| **Next.js Liquid Glass Dashboard** | [`WEB APP (PRANAV)/`](WEB%20APP%20%28PRANAV%29/) | Apple TV / Liquid Glass inspired Next.js 16 + React 19 + Tailwind CSS 4 web app with Supervisor & Chef roles, embedded UNO Q AI Studio (`/dashboard/uno-q`), analog joystick `/ws/control` (`/dashboard/robot`), Kitchen Overview, Incident Log, voice-enabled Assistant, and persistent global E-STOP. |
| **3D WebGL Showcase + Qwen3 WebGPU AI** | [`WEB APP (PRANAV)/hero-site/`](WEB%20APP%20%28PRANAV%29/hero-site/) | Scroll-choreographed **Three.js + GSAP ScrollTrigger + Lenis** interactive 3D hardware showcase (`DPR ≤ 1.5`, 45 FPS thermal cap) + **Talk to Pyro**, running **Qwen3 1.7B** free inside the browser on **WebGPU** (`@mlc-ai/web-llm`, `q4f16`/`q4f32`) behind deterministic safety rails and an instant fallback responder. |
| **Native SwiftUI iOS App** | [`pyrobot app/`](pyrobot%20app/) | Apple TV / Liquid Glass iPhone controller (`Home`, `Control`, `Events`, floating `Pyro` chat orb, `Settings`) with QR deep-link pairing (`pyrobot://pair?host=...&code=...`), live camera stream, hold-to-drive controls with `650 ms` dead-man brake, and supervisor-gated E-STOP recovery. |

---

## 6. Quick Start

```bash
# 0. Pull Git LFS model weights (PyroBot-Fire-Spotter-YOLO26n.onnx)
git lfs pull

# 1. Deploy local ONNX vision app to Qualcomm Arduino UNO Q & start Logitech C925e USB bridge
python "HARDWARE (VIVAN)/uno_q_pyrobot/pyrobot_unoq_bridge.py" --deploy --bridge
# -> Opens UNO Q Live Studio at http://127.0.0.1:7000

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

