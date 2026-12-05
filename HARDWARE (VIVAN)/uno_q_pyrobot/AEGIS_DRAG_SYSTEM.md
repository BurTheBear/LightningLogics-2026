# PyroBot — AEGIS-DRAG Hardware & Judge Demo Sheet

> **Concise hardware reference & live-demo runbook** for **PyroBot (AEGIS-DRAG Edition)** — Team LightningLogics · Gaicom AI Hackathon 2026.

---

## 1. Mechanical Architecture: 100% Passive `AEGIS-DRAG`

**Core Design Decision:** Replace complex active deployment arms with a **100% passive floor-dragging woven fiberglass fire blanket (`AEGIS-DRAG`)** mounted cleanly on the **Freenove 4WD Smart Car (`FNK0041`)**.

| Dimension | Why AEGIS-DRAG Wins in Real Kitchens & Live Demos |
| --- | --- |
| **Deployment Actuators** | **Zero** — zero servo arms, zero SPIKE Prime / secondary actuator motors, zero linkages or grippers to jam, strip, or burn out |
| **Suppression Physics** | Dry woven E-glass fiberglass sheet dragged flush along the floor plane to starve oxygen (**zero water** — avoids explosive steam-grease flare-ups) |
| **Power Isolation** | Dedicated **`2"×3"` USB-C power bank bay** on the `FNK0041` deck isolates clean 5 V compute power (UNO Q + webcam) from 2S 18650 motor-rail current spikes |
| **Optical Mast** | Forward-elevated **Logitech C925e** webcam mast (`16.0 cm` lens height, `78°` DFOV → `70.42°` HFOV / `43.30°` VFOV, hardware-compressed 720p MJPG) |
| **Reset Speed** | Instant mechanical reset (`< 5 seconds`) between back-to-back judge runs — no servo re-homing or linkage re-tensioning |

```text
                      ┌──────────────────────────┐
                      │  Logitech C925e Mast     │  16.0 cm optical height
                      │  70.42° HFOV · 720p MJPG │  Pinhole + ground-plane depth
                      └────────────┬─────────────┘
                                   │ USB-C / UVC
        ┌──────────────────────────┴──────────────────────────┐
        │   Qualcomm Arduino UNO Q (QRB2210 + STM32U585)      │  <-- 2"×3" USB-C Power Bank Bay
        │   YOLO26n ONNX · /ws/camera · /ws/control · ≤70%    │      (Isolated 5V compute bus)
        └──────────────────────────┬──────────────────────────┘
                                   │ UNO Header / RouterBridge
   [HC-SR04 D7/D8] ── ┌────────────┴──────────────────────────┐ ── [AEGIS-DRAG Passive Blanket]
   (<26 cm guard)     │  Freenove 4WD Smart Car (FNK0041)     │    100% passive floor-drag
                      │  4× TT Gearmotors · 2S 18650 (A0)     │    Zero servos · Zero water
                      └───────────────────────────────────────┘
                         (●) Front Wheels       Rear Wheels (●)
```

---

## 2. Verified STM32U585 / Freenove `FNK0041` Pinout & Hardware Safety

Verified directly against [`uno_q_fire_app/sketch/sketch.ino`](uno_q_fire_app/sketch/sketch.ino):

| Pin | Function | Polarity / Specification |
| --- | --- | --- |
| **`D3`** | Right Motor Direction | `LOW` = Forward, `HIGH` = Reverse (`PIN_DIRECTION_RIGHT`) |
| **`D4`** | Left Motor Direction | `HIGH` = Forward, `LOW` = Reverse (`PIN_DIRECTION_LEFT`) |
| **`D5`** | Right Motor PWM | `0–255` (`PIN_MOTOR_PWM_RIGHT`) |
| **`D6`** | Left Motor PWM | `0–255` (`PIN_MOTOR_PWM_LEFT`) |
| **`D7` / `D8`** | HC-SR04 Ultrasonic `TRIG` / `ECHO` | Non-blocking 180 ms poll; `< 26 cm` forward bumper guard + centered fire-standoff fusion (`75%` weight) |
| **`D11` / `D12` / `D13`** | RGB Status LEDs (+ `LED_BUILTIN`) | Green = Clear · Amber/Red = Fire Tracking · Yellow = Safe Flame · Fast Red Blink = E-STOP |
| **`A0`** | 2S 18650 Battery Divider (4:1) | `6.0 V = 0%` to `8.4 V = 100%`; automatic low-voltage motor lockout below **`6.45 V`** |
| **`D2`** | **Unoccupied (Decommissioned)** | Passive AEGIS-DRAG uses **zero servos** on `D2` |

### Built-In Hardware & Firmware Safety Invariants
1. **Latched E-STOP (`trigger_estop` / `/api/estop` / `/ws/control`):** Cuts `D5`/`D6` PWM to `0` immediately (`< 15 ms`), closes TOCTOU race windows inside `loop()`, and remains latched until explicitly cleared by a supervisor.
2. **`650 ms` MCU Dead-Man Motor Watchdog:** STM32U585 automatically cuts wheel PWM if MPU/operator updates stop for `> 650 ms` (protects against Wi-Fi drops or host stalls).
3. **Disconnect Auto-Brake:** Dropping the active `/ws/control` WebSocket immediately brakes both wheel channels to `0%`.
4. **Ultrasonic & Battery Guards:** Forward manual/auto drive halts on `< 26 cm` HC-SR04 obstacle detection or `< 6.45 V` 2S battery sag.

---

## 3. On-Device Edge AI, Pursuit & Distance Calibration

Runs natively on the **Qualcomm Dragonwing QRB2210 (ARM64 Linux)** inside Arduino App Lab (`user:pyrobot-fire-vision`, port `7000`):

| Parameter | Value | Engineering Purpose |
| --- | --- | --- |
| **Primary Detector** | `PyroBot-Fire-Spotter-YOLO26n.onnx` | `416×416` dense ONNX (9.3 MB), 45 epochs on D-Fire (**72.8% mAP50**: 79.6% smoke, 66.0% fire) |
| **Follow Confidence** | **`50%`** (`PYRO_CONFIDENCE=0.50`) | Immediate lock-on and pursuit on real flames without sluggish lag |
| **Symmetric Pursuit Corridor** | **`±32%`** (`|dx_norm| ≤ 0.32`) | Strictly matched `L == R` wheel PWM for dead-straight approach; zero lopsided drift |
| **Anti-Stall Pivot Floor** | **`≥ 65–68%` PWM** | Overcomes 4WD skid-steer lateral tire scrub cleanly outside `±32%` |
| **People-Present Policy** | **Always responds** | Tracks people for HUD/telemetry visibility while **never freezing** fire response in crowded kitchens or judge booths |
| **Calibrated Standoff Stop** | **`1.0 ft (30.5 cm)`** | Stop zone `24–36 cm`; proportional deceleration inside `75 cm`; gentle reverse (`BACK_UP_SLIGHTLY`) if `< 24 cm` |
| **Distance Bounding Boxes** | **`~X.X ft (XX cm)`** | Exact C925e pinhole (`fx ≈ 906 px` @ 720p) + dynamic-VFOV ground-plane projection + HC-SR04 fusion |
| **Live Video & Control WS** | **`/ws/camera` + `/ws/control`** | Credit-paced binary JPEG (`< 50 ms` glass-to-glass, auto `/api/stream.mjpg` fallback) + zero-RTT drive/E-STOP |

---

## 4. 70% CPU & GPU Thermal / Power Budget Cap

Designed for **cool, whisper-quiet, zero-throttle performance** through full-day judging sessions:

- **Edge Compute (`≤ 70%` CPU on Dragonwing QRB2210):**
  - Bounded ONNX Runtime (`intra_op` thread cap, `inter_op=1`, memory arena off), OpenCV (`cv2.setNumThreads`), and PyTorch/OMP/OpenBLAS thread ceilings.
  - `IMREAD_REDUCED_COLOR_2` (AI worker) & `IMREAD_REDUCED_COLOR_4` (15 Hz spatial obstacle guard) libjpeg DCT decodes cut CPU load by `3–8×` while preserving raw 720p pass-through frames.
  - Worker `os.nice` isolation + adaptive duty-cycle yields reserve dedicated CPU headroom for V4L2 capture and instant E-STOP responsiveness.
- **3D & Dashboard Renderers (`≤ 70%` GPU on Presenter Laptop / Tablet):**
  - WebGL pixel ratio strictly capped at **`DPR ≤ 1.5`** and render loops paced to **45 FPS** across the 3D Showcase (`hero-site`), UNO Q Studio 3D Twin/Radar, and Next.js Dashboard stage, with automatic pause when tabs are backgrounded.

---

## 5. 90-Second Judge Live Demo Runbook

### Pre-Flight Checklist (60 Seconds Before Judges Arrive)
- [ ] **Power:** Confirm `2"×3"` USB-C power bank is ON (UNO Q + C925e green) and 2S 18650 motor pack reads **`≥ 7.2 V`** via `/api/battery` (`> 6.45 V` required).
- [ ] **AEGIS-DRAG Blanket:** Verify woven fiberglass blanket sits cleanly in its passive floor-drag mount with clear wheel arches.
- [ ] **Live Link:** Start bridge (`python "HARDWARE (VIVAN)/uno_q_pyrobot/pyrobot_unoq_bridge.py" --deploy --bridge`) and confirm UNO Q Live Studio (`http://127.0.0.1:7000`) shows `/ws/camera` `< 50 ms` and `STM32 Bridge: Connected`.
- [ ] **Safety Check:** Tap **E-STOP** once (verify instant `0%` halt + blinking red LED), then tap **Clear E-STOP**.
- [ ] **Multi-Platform Tabs Ready:** UNO Q Studio (`:7000`), Next.js Liquid Glass Dashboard (`:3000/dashboard/uno-q`), 3D Showcase + Qwen3 WebGPU (`:4173`), and SwiftUI iPhone app paired via QR (`pyrobot://pair`).

### Timed Judge Walkthrough (90 Seconds)
1. **`0:00–0:20` · Mechanical Simplicity (`AEGIS-DRAG`):** Point to the Freenove `FNK0041`, integrated `2"×3"` isolated power bank bay, Logitech C925e mast, Arduino UNO Q, and passive floor-dragging fiberglass blanket — *"Zero servo arms, zero external actuator motors, zero water, and instant 5-second reset."*
2. **`0:20–0:50` · On-Device Edge AI & Autonomous Pursuit:** Present the contained test flame. Highlight `PyroBot-Fire-Spotter-YOLO26n` locking on at `≥ 50%`, live **`~X.X ft (XX cm)`** calibrated distance boxes, people standing right beside the demo area with **zero freeze**, dead-straight **`±32%`** symmetric pursuit, and smooth deceleration to the exact **`1.0 ft (30.5 cm)`** standoff stop.
3. **`0:50–1:15` · Sub-50 ms Control & Hard Safety:** Trigger live **E-STOP** from the Next.js Dashboard or SwiftUI iPhone app (`< 15 ms` stop), clear as Supervisor, and demonstrate responsive `/ws/control` driving + `650 ms` dead-man auto-brake.
4. **`1:15–1:30` · Full Stack & All-Day Thermal Budget:** Show the 3D WebGL Showcase + local **Qwen3 1.7B WebGPU** assistant and note the **`≤ 70%` CPU/GPU thermal cap** (`DPR ≤ 1.5`, 45 FPS, ONNX/OpenCV thread caps) keeping every device cool all day.

### Rapid Booth Troubleshooting

| Symptom | Fast Fix |
| --- | --- |
| Motors don't spin on drive command | Check **E-STOP** pill (Clear E-STOP) and `/api/battery` (must be `≥ 6.45 V`; recharge/swap 2S 18650 pack if low) |
| Forward drive blocked while reverse works | HC-SR04 front ultrasonic (`D7`/`D8`) reads `< 26 cm` — clear object in front of nose or check sensor seating |
| Video falls back from WS to MJPEG | Expected automatic failover on congested venue Wi-Fi; switches back to `/ws/camera` automatically on next probe |
| UNO Q not detected over USB | Reseat USB-C cable into host PC, check `adb devices`, and re-run `pyrobot_unoq_bridge.py --bridge` |

---

> **Prototype Safety Notice:** PyroBot is a hackathon demonstration prototype for **small, contained fires only** (dry fiberglass smothering, never water). Always maintain clear line-of-sight, keep a certified fire extinguisher on hand for live flame tests, and never substitute PyroBot for UL-300 hood suppression or 911.
