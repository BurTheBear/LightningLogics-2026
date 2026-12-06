# PyroBot — AEGIS-DRAG Hardware & Judge Demo Sheet

> **Concise hardware reference & live-demo runbook** for **PyroBot (AEGIS-DRAG Edition)** — Team LightningLogics · Gaicom AI Hackathon 2026.

---

## 1. Mechanical Architecture: 100% 3D-Printed Passive `AEGIS-DRAG`

**Core Design Decision:** Replace complex active deployment arms with a **100% 3D-printed passive AEGIS-DRAG body** (red & black **1-plate `256×256` Bambu Lab X2D AMS Pro** design) on the **Freenove 4WD Smart Car (`FNK0041`)**, with the **ultrasonic pan head removed** and a **front-mounted yellow fire blanket** (`~16.5 cm` ahead of the camera lens) so stopping at exact **`0.25 ft (7.62 cm)`** camera-to-fire places the front yellow fire blanket **directly on top of the fire**.

| Dimension | Why AEGIS-DRAG Wins in Real Kitchens & Live Demos |
| --- | --- |
| **3D-Printed Body & Actuators** | **100% 3D-printed red & black 1-plate `256×256` Bambu Lab X2D AMS Pro shell** — **`0` arm motors**, **zero servos**, **zero springs**, **zero gears**, zero linkages to jam, strip, snap, or burn out |
| **Suppression Physics** | **Front-mounted yellow dry woven E-glass fiberglass fire blanket** (`~16.5 cm` ahead of the camera lens) that glides directly **on top of the fire** at the `0.25 ft (7.62 cm)` stop to starve oxygen (**zero water** — avoids explosive steam-grease flare-ups) |
| **Power Isolation** | Dedicated **`2"×3"` USB-C power bank bay** on the `FNK0041` deck isolates clean 5 V compute power (UNO Q + webcam) from 2S 18650 motor-rail current spikes during full `±100%` tank pivots (motor rail protected by a **`5.80 V`** under-load cutoff) |
| **Front-Facing Optical Mount** | Rigid front-facing **Logitech C925e** mount/mast (**ultrasonic pan head removed**; `14.5 cm` lens height, `78°` DFOV → `70.42°` HFOV / `43.30°` VFOV, native 720p 60 FPS hardware MJPG passthrough) |
| **Reset Speed** | Instant mechanical reset (`< 5 seconds`) between back-to-back judge runs — no servo re-homing, spring re-cocking, or linkage re-tensioning |

```text
                      ┌────────────────────────────┐
                      │ Front-Facing Logitech C925e│  14.5 cm optical height
                      │ 70.42° HFOV · 720p 60 FPS  │  Pan head removed · MJPG
                      └─────────────┬──────────────┘
                                    │ USB-C / UVC (Zero-Copy)
        ┌───────────────────────────┴───────────────────────────┐
        │   Qualcomm Arduino UNO Q (QRB2210 + STM32U585)        │ <-- 2"×3" USB-C Power Bank Bay
        │   YOLO26n (20% Lock) · 40 ms Obs (2T) · 0.25 ft Stop  │     (Isolated 5V compute bus)
        │   Zero-Copy /ws/camera (1-Credit) · ≤70% CPU/GPU Cap  │
        └───────────────────────────┬───────────────────────────┘
                                    │ Direct STM32 Dispatch / RouterBridge
 [Front Yellow Blanket] ── ┌────────┴────────────────────────────┐ ── [HC-SR04 D7/D8]
 (~16.5 cm ahead of lens;  │  Freenove 4WD + Red/Black 3D-Printed│    (Fixed · no pan ·
  ON TOP OF FIRE at 0.25ft │  AEGIS-DRAG Body (1-Plate 256×256)  │     7.2 / 26 cm)
  0 motors/servos/gears)   │  4× TT Motors (±100%) · A0 (<5.80V) │
                           └─────────────────────────────────────┘
                              (●) Front Wheels    Rear Wheels (●)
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
| **`D7` / `D8`** | HC-SR04 Ultrasonic `TRIG` / `ECHO` | Fixed sensor (ultrasonic pan head removed); non-blocking 180 ms poll; **`7.2 cm` ultrasonic fire-approach guard** (so rover reaches exact `0.25 ft / 7.62 cm` camera-to-fire stop with the front yellow blanket directly on top of the fire), `< 26 cm` general forward bumper guard, and centered fire-standoff fusion (`90%` weight ≤ 25 cm, `80%` > 25 cm) |
| **`D11` / `D12` / `D13`** | RGB Status LEDs (+ `LED_BUILTIN`) | Green = Clear · Amber/Red = Fire Tracking · Yellow = Safe Flame · Fast Red Blink = E-STOP |
| **`A0`** | 2S 18650 Battery Divider (4:1) | `6.0 V = 0%` to `8.4 V = 100%`; safe under-load low-voltage motor lockout lowered to **`5.80 V`** so skid-steer 4WD turn current spikes don't trigger false cutoffs |
| **`D2`** | **Unoccupied (Decommissioned)** | Ultrasonic pan head removed; 100% 3D-printed passive AEGIS-DRAG uses **`0` arm motors**, zero servos, zero springs, and zero gears |

### Built-In Hardware & Firmware Safety Invariants
1. **Latched E-STOP (`trigger_estop` / `/api/estop` / `/ws/control`):** Cuts `D5`/`D6` PWM to `0` immediately (`< 15 ms`), closes TOCTOU race windows inside `loop()`, and remains latched until explicitly cleared by a supervisor.
2. **`650 ms` MCU Dead-Man Motor Watchdog:** STM32U585 automatically cuts wheel PWM if MPU/operator updates stop for `> 650 ms` (protects against Wi-Fi drops or host stalls).
3. **Disconnect Auto-Brake:** Dropping the active `/ws/control` WebSocket immediately brakes both wheel channels to `0%`.
4. **Dual-Mode Ultrasonic & Under-Load Battery Guards:** Forward autonomous fire pursuit uses a **`7.2 cm`** HC-SR04 fire-approach guard (preventing collision while allowing the exact `0.25 ft / 7.62 cm` camera-to-fire stop that places the front yellow blanket on top of the fire), general patrol/manual forward drive halts on **`< 26 cm`** HC-SR04 obstacle detection, and all motor drive locks out below **`< 5.80 V`** under-load 2S 18650 voltage (tuned so `±100%` skid-steer 4WD turn current spikes never trigger false cutoffs).

---

## 3. On-Device Edge AI, Instant Recognition, Pursuit & Distance Calibration

Runs natively on the **Qualcomm Dragonwing QRB2210 (ARM64 Linux)** inside Arduino App Lab (`user:pyrobot-fire-vision`, port `7000`):

| Parameter | Value | Engineering Purpose |
| --- | --- | --- |
| **Primary Fire Detector** | `PyroBot-Fire-Spotter-YOLO26n.onnx` | `416×416` dense ONNX (9.3 MB), 45 epochs on D-Fire (**72.8% mAP50**: 79.6% smoke, 66.0% fire) |
| **Fire Chase / Lock Threshold** | **`20%`** (`PYRO_CONFIDENCE=0.20`, `PYRO_DEPLOY_THRESHOLD=0.20`, `0.0 s` confirm) | Immediate lock-on and pursuit on real flames with zero hesitation |
| **People + Obstacle Recognition** | **`40 ms` obstacle worker cadence on 2 threads** (`yolo11s_obstacles_v5.onnx`) + **`120–250 ms` HUD box sync** | Instant real-time people, obstacle, and fire bounding boxes; **always responds to fire even when people are visible** |
| **Center Lock & Max-Speed Pursuit** | **`±14%` center lock** (`\|dx_norm\| ≤ 0.14`) → **immediate `100%` max-speed pursuit** (`L == R == 100%`) | **Zero ramp lag on fire detection** + **direct STM32 dispatch on detection** (`stm32.set_drive(..., force=True)`); charges straight at `100%` down to `16.0 cm` |
| **Opposing 4WD Tank-Pivot Turning** | **Full `±100%` opposing 4WD tank pivot** (`L = -100% / R = +100%` or `L = +100% / R = -100%`) | Engages immediately outside `±14%` (and on manual pure turns) with zero ramp lag to overcome 4WD tire scrub and passive blanket drag |
| **Exact Camera-to-Fire Stop** | **`0.25 ft (7.62 cm)`** (`DEPLOY_TARGET_CM=7.62`) | Places the **front yellow fire blanket** (`~16.5 cm` ahead of the `14.5 cm`-high lens) **directly on top of the fire**; tight **`6.9–8.3 cm` hold band** (`0.23–0.27 ft`); proportional braking (`55% → 38%`) across `16.0–8.3 cm`; gentle reverse (`-42%`, `BACK_UP_SLIGHTLY`) if `< 6.9 cm`; `0.35 s` `YELLOW_BLANKET_SMOTHER` cover glide if the front blanket obscures a close centered flame; **`3.0 cm` distance floor**; **`7.2 cm` ultrasonic fire-approach guard** |
| **Live Distance Boxes** | **`~X.XX ft (XX.X cm)`** (synced at **`120–250 ms`**) | Exact C925e pinhole (`fx ≈ 906 px` @ 720p, `14.5 cm` lens height) + dynamic-VFOV ground-plane projection (`3.0 cm` floor) + close-range flame geometry (`9.5 cm` ref) + HC-SR04 fusion (`90%` weight ≤ 25 cm) |
| **Zero-Copy Video & Control WS** | **Zero-copy instantaneous `/ws/camera`** + zero-RTT `/ws/control` | Native V4L2 **hardware MJPG passthrough** (`≤ 95 KB` raw JPEG) + strict **1-credit latest-frame pipelining** (zero TCP queuing, auto `/api/stream.mjpg` fallback) + `< 15 ms` STM32 drive/E-STOP |

---

## 4. `≤70%` CPU & GPU Thermal / Power Budget Cap

Designed for **cool, whisper-quiet, zero-throttle performance** through full-day judging sessions:

- **Edge Compute (`≤70%` CPU on Dragonwing QRB2210):**
  - Bounded ONNX Runtime (`intra_op` thread cap at `≤70%` — **2 threads** on the 4-core QRB2210 for fire & `40 ms` obstacle workers, `inter_op=1`, memory arena off), OpenCV (`cv2.setNumThreads`), and PyTorch/OMP/OpenBLAS thread ceilings.
  - Native **hardware MJPG passthrough** eliminates per-frame stream decode/re-encode overhead, while `IMREAD_REDUCED_COLOR_2` (fire AI + `40 ms` 2-thread obstacle worker) and `IMREAD_REDUCED_COLOR_4` (spatial corridor guard) cut decode CPU by `3–8×` while preserving raw 720p 60 FPS passthrough frames.
  - Worker `os.nice` isolation + adaptive duty-cycle yields keep standby/patrol load `≤70%` while immediately bypassing pacer yield (`5 ms` fire cadence + direct STM32 dispatch) the instant fire is detected.
- **3D & Dashboard Renderers (`≤70%` GPU on Presenter Laptop / Tablet):**
  - WebGL pixel ratio strictly capped at **`DPR ≤ 1.5`** and render loops paced to **45 FPS** across the 3D Showcase (`hero-site`), UNO Q Studio 3D Twin/Radar, and Next.js Dashboard stage, with automatic pause when tabs are backgrounded.

---

## 5. 90-Second Judge Live Demo Runbook

### Pre-Flight Checklist (60 Seconds Before Judges Arrive)
- [ ] **Power:** Confirm `2"×3"` USB-C power bank is ON (UNO Q + C925e green) and 2S 18650 motor pack reads **`≥ 7.2 V`** idle via `/api/battery` (**`> 5.80 V`** safe under-load cutoff required during `±100%` skid-steer turns).
- [ ] **3D-Printed Body & Front Yellow Blanket:** Verify the red & black 1-plate `256×256` Bambu Lab X2D AMS Pro passive shell is seated cleanly (ultrasonic pan head removed; zero motors, zero servos, zero springs, zero gears) and the **front yellow fire blanket** (`~16.5 cm` ahead of the camera lens) sits smoothly with clear wheel arches.
- [ ] **Live Link (`Virus` Wi-Fi + Cloudflare Tunnel):** Confirm UNO Q Live Studio on **`http://10.0.0.24:7000`** (`Virus` Wi-Fi; fallbacks `http://q.local:7000`, `http://192.168.68.82:7000`, or Cloudflare HTTPS/WSS tunnel **`https://holder-stopped-performing-microphone.trycloudflare.com`**; optional USB bench bridge at `http://127.0.0.1:7000` via `pyrobot_unoq_bridge.py --deploy --bridge`) shows zero-copy `/ws/camera` (1-credit MJPG passthrough), `120–250 ms` HUD box sync, and `STM32 Bridge: Connected`.
- [ ] **Safety Check:** Tap **E-STOP** once (verify instant `0%` halt + blinking red LED), then tap **Clear E-STOP**.
- [ ] **Multi-Platform Tabs Ready:** UNO Q Studio (`10.0.0.24:7000` / Cloudflare tunnel), Next.js Liquid Glass Dashboard (`:3000/dashboard/uno-q`), 3D Showcase + Qwen3 WebGPU (`:4173`), and SwiftUI iPhone app paired via QR (`pyrobot://pair`).

### Timed Judge Walkthrough (90 Seconds)
1. **`0:00–0:20` · Mechanical Simplicity (`AEGIS-DRAG`):** Point to the Freenove `FNK0041`, **100% 3D-printed red & black 1-plate `256×256` Bambu Lab X2D AMS Pro body**, integrated `2"×3"` isolated USB-C power bank bay, front-facing Logitech C925e mount (ultrasonic pan head removed, `14.5 cm` lens height), Arduino UNO Q, and **front-mounted passive yellow fire blanket** (`~16.5 cm` ahead of the camera lens) — *"Zero motors, zero servos, zero springs, zero gears, zero water, and instant 5-second reset."*
2. **`0:20–0:50` · Instant Recognition, `100%` Max-Speed Pursuit & Exact `0.25 ft (7.62 cm)` Stop:** Present the contained test flame. Highlight `PyroBot-Fire-Spotter-YOLO26n` locking on at **`≥ 20%`**, instant real-time people + obstacle + fire recognition (**`40 ms`** obstacle worker cadence on 2 threads, **`120–250 ms`** HUD box sync) with live **`~X.XX ft (XX.X cm)`** boxes, people standing right beside the demo area with **zero freeze**, **full `±100%` opposing 4WD tank-pivot turning** outside **`±14%`** center lock, **immediate `100%` max-speed straight pursuit** (zero ramp lag, direct STM32 dispatch on detection), and precision braking into the **`6.9–8.3 cm` hold band** right at **`0.25 ft (7.62 cm)`** camera-to-fire—placing the **front yellow fire blanket directly on top of the fire** (with `0.35 s` `YELLOW_BLANKET_SMOTHER` cover glide, guarded by the **`7.2 cm`** ultrasonic fire-approach guard and `3.0 cm` distance floor).
3. **`0:50–1:15` · Zero-Copy `/ws/camera`, Sub-15 ms Control & Hard Safety:** Point out the zero-copy instantaneous `/ws/camera` stream (hardware MJPG passthrough + 1-credit latest-frame pipelining), trigger live **E-STOP** from the Next.js Dashboard or SwiftUI iPhone app (`< 15 ms` stop), clear as Supervisor, and demonstrate full `±100%` opposing `/ws/control` tank pivots + `650 ms` dead-man auto-brake.
4. **`1:15–1:30` · Full Stack & All-Day Thermal Budget:** Show the 3D WebGL Showcase + local **Qwen3 1.7B WebGPU** assistant and note the **`≤70%` CPU/GPU cap** (`DPR ≤ 1.5`, 45 FPS, 2-thread ONNX/OpenCV caps) keeping every device cool all day.

### Rapid Booth Troubleshooting

| Symptom | Fast Fix |
| --- | --- |
| Motors don't spin on drive command | Check **E-STOP** pill (Clear E-STOP) and `/api/battery` (must stay `≥ 5.80 V` under load; recharge/swap 2S 18650 pack if sagging below `5.80 V`) |
| Forward drive blocked while reverse works | HC-SR04 front ultrasonic (`D7`/`D8`) reads `< 26 cm` in manual/patrol mode (or `< 7.2 cm` during autonomous fire approach) — clear object in front of nose or check sensor seating |
| Video falls back from WS to MJPEG | Expected automatic failover on congested venue Wi-Fi; switches back to zero-copy 1-credit `/ws/camera` automatically on next probe |
| Can't reach UNO Q on Wi-Fi or USB | On `Virus` Wi-Fi use `http://10.0.0.24:7000` (fallbacks: `http://q.local:7000`, `http://192.168.68.82:7000`, or Cloudflare HTTPS/WSS tunnel `https://holder-stopped-performing-microphone.trycloudflare.com`); over USB reseat USB-C, check `adb devices`, and re-run `pyrobot_unoq_bridge.py --bridge` |

---

> **Prototype Safety Notice:** PyroBot is a hackathon demonstration prototype for **small, contained fires only** (dry fiberglass smothering, never water). Always maintain clear line-of-sight, keep a certified fire extinguisher on hand for live flame tests, and never substitute PyroBot for UL-300 hood suppression or 911.
