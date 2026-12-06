# ROBOT-LINK — how the app and web dashboard control PyroBot

This is the contract between the **PyroBot (`AEGIS-DRAG` Edition)** rover (this folder), the on-board **Arduino UNO Q Live Studio (`:7000`)**, the **Pyro Connect relay (`:8787`)**, the native **SwiftUI iPhone app (`pyrobot app/`)**, and the **Next.js Liquid Glass web dashboard (`WEB APP (PRANAV)/`)**. If you change a message here, update the server and clients in the same commit, and coordinate with Abhi (integrator).

## 1. The big picture

```
 Next.js Dashboard ──┐     Direct UNO Q (:7000) /ws/camera + /ws/control       ┌─ STM32U585 (FNK0041 4WD D3–D6, D7/D8, A0)
 SwiftUI iOS App ────┼───► Wi-Fi (10.0.0.24 / q.local / 192.168.68.82) ◄───────┤   650 ms Zephyr K_MUTEX · 5.80 V cutoff
 UNO Q Live Studio ──┘     or Cloudflare HTTPS/WSS Tunnel                      ├─ AEGIS-DRAG Passive Fire Blanket (0 servos)
                                          │                                    └─ Logitech C925e (1280×720@60fps MJPG)
                                          ▼                                         └─ YOLO26n + yolo11s_obstacles_v5
                      Pyro Connect Relay (:8787 · hero-site/server/)
                        ├─ index.mjs (role=operator / role=rover)
                        ├─ uno_q_client.py (physical UNO Q bridge)
                        └─ roverSimulator.mjs (built-in sim · 160/160 tests)
```

- **Direct Qualcomm Arduino UNO Q Runtime (`uno_q_fire_app/python/main.py`, port `7000`):** Runs natively on the UNO Q's Dragonwing `QRB2210` Linux MPU connected to the `STM32U585` Zephyr MCU over `Arduino_RouterBridge`. Exposes zero-copy 1-credit latest-frame **`/ws/camera`** (`1280×720 @ 60 FPS` hardware MJPG from Logitech C925e), zero-RTT **`/ws/control`** (joystick & instant E-STOP), and REST endpoints (`/api/status`, `/api/estop`, `/api/battery`, `/api/stream.mjpg`).
  - **Primary Wi-Fi (`Virus`):** `http://10.0.0.24:7000`
  - **mDNS / Alternate LAN:** `http://q.local:7000`, `http://192.168.68.82:7000`
  - **Public HTTPS/WSS Tunnel:** `https://holder-stopped-performing-microphone.trycloudflare.com`
- **Pyro Connect Relay (`WEB APP (PRANAV)/hero-site/server/index.mjs`, port `8787`):** Optional local Node WebSocket hub for QR quick-pairing, multi-client fanout, and hardware-free simulation (`roverSimulator.mjs`), bridged to physical UNO Q hardware by `server/uno_q_client.py`.
- **100% Passive `AEGIS-DRAG` Suppression:** **Zero servo arms, zero SPIKE Prime motors, zero springs, zero gears, zero arm-actuator electronics** (`D2` unoccupied). Pure 4WD chassis motion positions the front-mounted yellow woven fiberglass fire blanket (extending `~16.5 cm` ahead of the camera) directly on top of the fire with zero water.

## 2. Quick pair & live connection (hackathon table checklist)

### Option A — Direct UNO Q Link (Zero-Copy `:7000`)
1. Power the UNO Q (`2"×3"` USB-C power bank bay) and Freenove `FNK0041` 2S 18650 motor pack (`≥ 5.80 V` under-load floor).
2. Connect on the **`Virus`** Wi-Fi (`http://10.0.0.24:7000`), via mDNS (`http://q.local:7000`), alternate LAN (`http://192.168.68.82:7000`), USB bridge (`python "HARDWARE (VIVAN)/uno_q_pyrobot/pyrobot_unoq_bridge.py" --deploy --bridge` → `http://127.0.0.1:7000`), or the Cloudflare tunnel (`https://holder-stopped-performing-microphone.trycloudflare.com`).
3. Both the Next.js Dashboard (`Live UNO Q` mode) and SwiftUI iPhone app (`UnoQFinder`, `180 ms` live boxes, Swift 6 safe) automatically bind to `/ws/camera` and `/ws/control`.

### Option B — Pyro Connect QR Pair (`:8787`)
1. Laptop, phone, and robot join the same Wi-Fi.
2. On the laptop: `cd "WEB APP (PRANAV)/hero-site" && npm install && npm run pair`
   - Add `-- --sim` to launch the built-in simulated rover (`160/160` passing suite via `npm test`).
   - Set `PYRO_PAIRING_CODE=PYRO42` (any code) to pin the pairing code.
3. Scan the printed **QR code** (`pyrobot://pair?host=<ip>:<port>&code=<CODE>`) with the iPhone Camera to pair immediately.
4. On the UNO Q, run:
   `python server/uno_q_client.py --ws "ws://<laptop-ip>:8787/ws?role=rover" --code <CODE>`
5. Test **E-STOP** first before driving. For browser clients, set `PYRO_ALLOWED_ORIGINS=<dashboard URL>`.

## 3. Connecting

| Channel | URL |
|---|---|
| Direct UNO Q Live Video (1-credit latest-frame MJPG) | `ws://<unoq-host>:7000/ws/camera` (or `wss://beer-ave-resistant-combines.trycloudflare.com/ws/camera`) |
| Direct UNO Q Zero-RTT Drive & E-STOP | `ws://<unoq-host>:7000/ws/control` (or `wss://.../ws/control`) |
| Direct UNO Q REST / Fallback MJPEG | `GET /api/status`, `GET /api/battery`, `POST /api/estop`, `GET /api/stream.mjpg` |
| Pyro Connect Operator | `ws://<host>:8787/ws?role=operator&code=<CODE>` |
| Pyro Connect Rover | `ws://<host>:8787/ws?role=rover&code=<CODE>&name=<robot name>` |

- Wrong Pyro Connect pairing code closes the WebSocket with `4401`.
- Pyro Connect HTTP debug mirrors: `GET /api/health`, `GET /api/status`, `GET /api/camera/frame` (`X-Pyro-Pairing-Code` or `?code=`).

## 4. Operator → server messages (Pyro Connect `:8787`)

All JSON text frames (legacy servo-arm actuation commands are rejected/ignored because PyroBot uses the 100% passive `AEGIS-DRAG` blanket):

| Message | Fields | What it does |
|---|---|---|
| `{"type":"command","cmd":"drive"}` | `throttle` −1…1, `steer` −1…1, `speedLimit` 0.2…1 | 4WD differential drive. **Re-send within `650 ms` while held** (dead-man brake). |
| `{"type":"command","cmd":"stop"}` | — | Motors to zero (normal stop). |
| `{"type":"command","cmd":"estop"}` | `reason` | **Emergency stop.** Latches immediately: cuts all 4WD PWM until cleared. |
| `{"type":"command","cmd":"clear_estop"}` | — | Clear the latched E-STOP (**Supervisor** role only in UI). |
| `{"type":"request_confirm_token","action":"deploy_blanket"}` | — | Request a one-time 20 s confirmation token before triggering a manual passive `AEGIS-DRAG` floor-drag pass. |
| `{"type":"command","cmd":"deploy_blanket"}` | `confirmationToken` | Trigger a manual **4WD passive `AEGIS-DRAG` floor-drag smother pass** (zero arm motors, zero servos). Autonomous immediate chase also engages at `≥ 20%` fire confidence (see §6). |
| `{"type":"command","cmd":"reload_blanket"}` | — | Mark passive `AEGIS-DRAG` fire blanket inspected/reset (`reset_drag` / `reset_passive_drag` aliases accepted). |
| `{"type":"command","cmd":"confirm_extinguished"}` | `extinguished` true/false | Staff confirms whether the fire is out. |
| `{"type":"command","cmd":"sensitivity"}` | `level` low / medium / high | Detection sensitivity preset. |
| `{"type":"command","cmd":"vision_mode"}` | `mode` rgb / thermal / detection | Camera visualization mode. |
| `{"type":"ai_message"}` | `text` | Chat relayed to the on-robot / assistant responder. |
| **Planned (rover v2)** `goto`, `patrol`, `dock` | `zone` (grill, fryers, stove, prep, dish) | Roadmap commands: server answers `Unknown command`, apps show "Pyro can't do that yet". |

## 5. Server → operator messages

| `type` | Contains |
|---|---|
| `hello` | First message after connecting: full `status` snapshot. |
| `status` | `roverConnected`, `roverInfo.isSimulator`, `manualStop`, `telemetry`, `camera`, `alerts`. |
| `telemetry` | `telemetry` (`status`, `batteryPct`, `fireActive`, `confidence` 0–100, `blanketLoaded`, `passiveDragReady`, `deploying`, temps, 4WD motors) + `manualStop`. (Zero servo/arm-angle fields.) |
| `alert` | `alert` with `level` fire / deploy / clear / estop / info, `title`, `detail`. |
| `camera_frame` | Binary JPEG or base64 JPEG (`fps`, `width`, `height`). |
| `confirm_token` | `ok`, `token` (valid 20 s, single use). |
| `command_ack` | `cmd`, `ok`, `error`. Every command gets one. Show `error` to the user. |
| `deadman_brake` | Server braked because `drive` keepalives timed out (`650 ms`). |

> **On-chip AI stack (Qualcomm Arduino UNO Q):** Runs **`PyroBot-Fire-Spotter-YOLO26n.onnx`** (`416px`, `{0: smoke, 1: fire}`) + **`yolo11s_obstacles_v5.onnx`** (real-time people & obstacle tracking) locally under a strict **`≤ 70%` CPU thermal cap** (`/proc/stat` adaptive pacer + bounded ONNX/OpenCV/PyTorch threads). People in frame are tracked and displayed in telemetry/HUD for awareness **without ever freezing or blocking fire response**. Every bounding box reports calibrated **`~X.XX ft (XX cm)`** distance.

## 6. Rover requirements (what the robot code must enforce)

1. **`650 ms` Zephyr `K_MUTEX` dead-man brake:** The `STM32U585` (`sketch.ino`) immediately cuts `D5`/`D6` PWM to `0` if drive commands stop for `> 650 ms`, and `/ws/control` auto-brakes on socket disconnect.
2. **Verified `FNK0041` pinout & `5.80 V` battery cutoff:** `D3=Right Dir (LOW=fwd)`, `D4=Left Dir (HIGH=fwd)`, `D5=Right PWM`, `D6=Left PWM`, `D7/D8=fixed HC-SR04`, `D11/12/13=RGB LEDs`, `A0=4:1 2S 18650 Battery Divider` (`LOW_BATTERY_CUTOFF_V = 5.80 V` safe under-load floor), `D2` unoccupied.
3. **Latched E-STOP:** Physical or software `estop` (`trigger_estop()`) cuts 4WD motor power immediately and blocks all manual and autonomous motion until a **Supervisor** sends `clear_estop`.
4. **Autonomous `20%` Immediate-Chase Fire Response (`AEGIS-DRAG`):**
   - Triggers immediately at **`20%`** fire confidence (`DEFAULT_CONFIDENCE = 0.20`, `AUTO_DEPLOY_THRESHOLD = 0.20`) — **always moves and pursues fire even when people are visible in frame**.
   - Calls `stm32.set_drive(..., force=True)` immediately on fire detection at **100% MAX SPEED** with zero ramp/slew lag.
   - Off-center fire (`|dx_norm| > 14%`): **`±100%` opposing 4WD tank-pivot turning** to overcome tire scrub and dragging blanket friction.
   - Centered fire (`|dx_norm| ≤ 14%`): dead-straight **`100%` symmetric sprint**, smoothly decelerating inside `16 cm` to stop at **exact `0.25 ft` (`7.62 cm`)** camera-to-fire (`6.9–8.3 cm` hold band; gently backs up if `< 6.9 cm`) so the front-mounted yellow fire blanket extending `~16.5 cm` ahead of the camera lands directly on top of the fire.
5. **100% Passive Blanket — Zero Water, Zero Servos:** Dry woven fiberglass floor-dragging blanket only (for small, contained demo fires). Never sprays water and never drives arm servos.
6. **Zero-Copy 720p@60fps Video & Live Telemetry:** Hardware Logitech C925e `1280×720 @ 60 FPS` MJPG passthrough over 1-credit latest-frame `/ws/camera`; publish live telemetry (`≥ 2×/s` on Pyro Connect, continuous status on UNO Q `:7000`) and shared fire/smoke detection events (`AGENTS.md` §5).

## 7. Known gaps (to harden before real kitchen deployment)

- Pyro Connect (`:8787`) accepts a manual `deploy_blanket` without a confirm token if omitted (apps always request and attach one).
- Local LAN `ws://` is unencrypted; use the Cloudflare HTTPS/WSS tunnel (`wss://...`) or per-device TLS certificates outside hackathon demos.
- Roles (`Guest` / `Chef` / `Supervisor`) are enforced in the dashboard/iOS UI rather than per-user server tokens.
