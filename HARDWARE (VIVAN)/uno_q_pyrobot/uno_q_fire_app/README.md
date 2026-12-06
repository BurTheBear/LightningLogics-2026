# PyroBot Fire Vision — Qualcomm Arduino UNO Q Live Studio (`:7000`)

On-device local AI fire detection, real-time people & obstacle tracking, zero-copy `1280×720 @ 60 FPS` webcam streaming, and immediate full-speed autonomous pursuit for **PyroBot (`AEGIS-DRAG` Edition · LightningLogics 2026)**.

## Features
- **On-Device AI Models (`/app/models/` on Dragonwing QRB2210):**
  - Fire & Smoke Spotter (`PyroBot-Fire-Spotter-YOLO26n.onnx`, `416px`, `{0: smoke, 1: fire}`) — **`20%`** immediate fire-chase threshold
  - People & Obstacle Tracker (`yolo11s_obstacles_v5.onnx`) — tracks `person`, `furniture_obstacle`, `kitchen_appliance`, `dynamic_pet` for HUD/telemetry awareness **without ever freezing or blocking fire response**
  - Hot-swap or upload `.onnx` models anytime via the Apple Liquid Glass × Pyro Obsidian WebUI (`#02070A` / `#14181C` / `#0297DE` / `#FC734D` / `#E5484D`) or `pyrobot_unoq_bridge.py --load-model`
- **Immediate 100% MAX SPEED Chase & Exact `0.25 ft (7.62 cm)` Camera-to-Fire Stop:**
  - Direct `stm32.set_drive(..., force=True)` on fire detection (`≥ 20%`) with zero ramp/slew lag
  - **`±100%` opposing 4WD tank-pivot turning** when off-center (`|dx_norm| > 14%`), dead-straight **`100%` sprint** when centered (`±14%`)
  - Stops at **exact `0.25 ft` (`7.62 cm`)** camera-to-fire (`6.9–8.3 cm` hold band; gently backs up if `< 6.9 cm`) so the front-mounted yellow fire blanket extending `~16.5 cm` ahead of the camera lands directly on top of the fire, with calibrated **`~X.XX ft (XX cm)`** distance labels on every bounding box
- **100% Passive `AEGIS-DRAG` Hardware + Verified `FNK0041` STM32U585 Bridge:**
  - Freenove 4WD Smart Car (`FNK0041`) in a one-plate `256×256` Bambu Lab X2D AMS Pro red & black 3D-printed body with integrated `2"×3"` USB-C power bank bay, front-facing Logitech Webcam C925e mount, top-deck wire/screw holes, and front-mounted yellow floor-dragging fiberglass fire blanket extending `~16.5 cm` ahead of the camera (**zero servo arms, zero SPIKE Prime motors, zero springs, zero gears, zero arm-actuator electronics**; ultrasonic pan head removed, `D2` unoccupied)
  - Verified pinout via `Arduino_RouterBridge`: `D3=Right Dir (LOW=fwd)`, `D4=Left Dir (HIGH=fwd)`, `D5=Right PWM`, `D6=Left PWM`, `D7/D8=HC-SR04`, `D11/12/13=RGB LEDs`, `A0=4:1 2S 18650 Battery Divider` (`5.80 V` safe under-load cutoff, `650 ms` Zephyr `K_MUTEX` dead-man watchdog, latched E-STOP)
- **Zero-Copy Video, Zero-RTT Control & `≤ 70%` Thermal Cap:**
  - Hardware Logitech C925e `1280×720 @ 60 FPS` MJPG zero-copy passthrough over 1-credit latest-frame **`/ws/camera`** (auto `/api/stream.mjpg` fallback) + zero-RTT **`/ws/control`** joystick & E-STOP (also works over USB bridge from PC)
  - Strict **`≤ 70%` CPU & GPU cap**: 70% ONNX/OpenCV/PyTorch thread cap, 0.70 CUDA memory cap, `/proc/stat` adaptive pacer, plus WebGL `DPR ≤ 1.5`, ~45 FPS demand/paced rendering, and `visibilitychange` + viewport pauses

## Live Endpoints & Quick Start
- **Wi-Fi (`Virus`):** `http://10.0.0.24:7000` · **mDNS:** `http://q.local:7000` · **Alternate LAN:** `http://192.168.68.82:7000`
- **Cloudflare HTTPS/WSS Tunnel:** `https://holder-stopped-performing-microphone.trycloudflare.com`
- **Deploy / USB Bridge from PC:**
  ```bash
  python "HARDWARE (VIVAN)/uno_q_pyrobot/pyrobot_unoq_bridge.py" --deploy --bridge
  ```
  Then open `http://127.0.0.1:7000` (or the LAN/tunnel URLs above) for the live `1280×720 @ 60 FPS` feed, calibrated `~X.XX ft (XX cm)` fire & people boxes, and zero-RTT 4WD controls.
