# HARDWARE (VIVAN) — Vivan & Shreyansh

Read the root [`AGENTS.md`](../AGENTS.md) first, and see [`uno_q_pyrobot/AEGIS_DRAG_SYSTEM.md`](uno_q_pyrobot/AEGIS_DRAG_SYSTEM.md) for the hardware & demo reference sheet.

**Scope:** robot code, firmware, CAD, wiring, and hardware knowledge for **PyroBot (`AEGIS-DRAG` Edition)** — a **Freenove 4WD Smart Car (`FNK0041`)** powered by a **Qualcomm Arduino UNO Q** (`QRB2210` Linux MPU + `STM32U585` Zephyr MCU via `Arduino_RouterBridge`). Covers 4WD driving/pursuit, passive `AEGIS-DRAG` floor-dragging fire blanket mechanics, HC-SR04 ultrasonic ranging, 2S 18650 battery monitoring, RGB status LEDs, power isolation, and UNO Q App Lab runtime (`uno_q_pyrobot/`). Fire & smoke only — **zero water**, **no mopper/spill hardware**.

**Not here:** model training & datasets (→ `AI VISION (ATHARV)/`), Next.js dashboards & 3D showcase (→ `WEB APP (PRANAV)/`), the AI assistant & shared contracts (→ `WEB APP (PRANAV)/AI ASSISTANT (ABHI)/`), native iOS app (→ `pyrobot app/`).

## Verified Mechanical & CAD Architecture (`AEGIS-DRAG`)
- **100% Passive Floor-Dragging Fire Blanket (`AEGIS-DRAG`):** **ZERO servo arms, ZERO SPIKE Prime motors, ZERO springs, ZERO gears, ZERO arm-actuator electronics.**
- **3D-Printed Enclosure:** Purely 3D-printed one-plate `256×256` Bambu Lab X2D AMS Pro red & black body featuring an integrated **`2"×3"` USB-C power bank bay** (isolated 5 V rail for UNO Q + webcam), front-facing **Logitech Webcam C925e** mount, top-deck wire/screw pass-through holes, and a front-mounted yellow woven fiberglass floor-dragging fire blanket extending `~16.5 cm` ahead of the camera so it lands directly on top of the fire at `0.25 ft (7.62 cm)`.
- **Ultrasonic Pan Head Removed:** Fixed forward HC-SR04 only; pin **`D2` is unoccupied**.

## Verified Freenove `FNK0041` STM32U585 Pinout & Safety Invariants
Defined in [`uno_q_pyrobot/uno_q_fire_app/sketch/sketch.ino`](uno_q_pyrobot/uno_q_fire_app/sketch/sketch.ino):
- `D3` = Right Motor Direction (`LOW` = forward, `HIGH` = reverse)
- `D4` = Left Motor Direction (`HIGH` = forward, `LOW` = reverse)
- `D5` = Right Motor PWM (`0–255`)
- `D6` = Left Motor PWM (`0–255`)
- `D7` / `D8` = Fixed HC-SR04 Ultrasonic `TRIG` / `ECHO`
- `D11` / `D12` / `D13` = RGB Status LEDs (+ `LED_BUILTIN`)
- `A0` = 4:1 2S 18650 Battery Voltage Divider (`LOW_BATTERY_CUTOFF_V = 5.80 V` safe under-load cutoff)
- `D2` = Unoccupied (zero servos)
- **Hard Safety:** **`650 ms`** Zephyr `K_MUTEX` dead-man motor watchdog, latched hardware/software E-STOP (`trigger_estop` / `clear_estop`), disconnect auto-brake, and zero water ever.

## On-Device AI Pursuit, Video & Thermal Budget (`uno_q_fire_app/python/main.py`)
- **Models:** `PyroBot-Fire-Spotter-YOLO26n.onnx` (`416px`, `{0: smoke, 1: fire}`) + `yolo11s_obstacles_v5.onnx` (real-time people & obstacle tracking).
- **Autonomous Fire Response (`20%` Immediate-Chase Threshold):** Always moves and pursues fire even when people are visible in frame (logs people for HUD/telemetry awareness without freezing). On fire detection (`≥ 20%`), calls `stm32.set_drive(..., force=True)` immediately at **100% MAX SPEED** with zero ramp/slew lag: **`±100%` opposing 4WD tank-pivot turning** when off-center (`|dx_norm| > 14%`), dead-straight **`100%` sprint** when centered (`±14%`), and stops at **exact `0.25 ft` (`7.62 cm`)** camera-to-fire (`6.9–8.3 cm` hold band — landing the front-mounted `~16.5 cm` yellow fire blanket directly on top of the fire) with calibrated `~X.XX ft (XX cm)` bounding-box distance labels.
- **Zero-Copy Camera & Controls:** Hardware Logitech C925e `1280×720 @ 60 FPS` MJPG zero-copy passthrough over 1-credit latest-frame `/ws/camera` + zero-RTT `/ws/control` joystick/E-STOP.
- **Live UNO Q Endpoints (`:7000`):** `http://10.0.0.24:7000` (`Virus` Wi-Fi), `http://q.local:7000`, `http://192.168.68.82:7000`, and Cloudflare HTTPS/WSS tunnel `https://holder-stopped-performing-microphone.trycloudflare.com`.
- **Thermal Cap (`≤ 70%` CPU & GPU):** Enforce 70% ONNX/OpenCV/PyTorch thread caps, 0.70 CUDA memory cap (when bridging/training on GPU), `/proc/stat` adaptive duty pacer on the QRB2210, and WebGL `DPR ≤ 1.5` / ~45 FPS pacing in the UNO Q Studio UI.

## Guidelines
- Note the target processor (`STM32U585` Zephyr MCU vs `QRB2210` Linux MPU) at the top of each file.
- **Robot link spec: [`ROBOT-LINK.md`](ROBOT-LINK.md)** — covers both direct UNO Q `:7000` WebSockets (`/ws/camera`, `/ws/control`) and the Pyro Connect relay (`:8787`, `WEB APP (PRANAV)/hero-site/server/uno_q_client.py`).
- Never re-introduce legacy servo-arm actuation commands, `D2` servo writes, deprecated higher fire-confidence thresholds, wider standoff targets, or person-freeze gating.
- Detection events inside alerts use the shared format in root `AGENTS.md` §5; coordinate contract changes with Abhi (integrator).
