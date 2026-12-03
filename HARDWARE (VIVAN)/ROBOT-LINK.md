# ROBOT-LINK — how the app and web dashboard control PyroBot

This is the contract between the robot (this folder), the Pyro Connect server, the iPhone app (`pyrobot app/`) and the web dashboard (`WEB APP (PRANAV)/`). If you change a message here, update the server and both apps in the same commit, and tell Abhi (integrator).

## 1. The big picture

```
 iPhone app ─┐                                                     ┌─ serial ─► motor driver (4 wheels)
             ├─ WebSocket ─► Pyro Connect server ◄─ WebSocket ─ rover client ─┼─ serial ─► blanket arm servo
 Web dashb. ─┘  role=operator   (team laptop :8787)   role=rover   (UNO Q)     └─ camera ─► JPEG frames
```

- **Pyro Connect server**: `WEB APP (PRANAV)/hero-site/server/index.mjs` (Node). It relays commands, enforces the safety rules below, and fans telemetry, alerts and camera frames out to every app.
- **Rover client**: `WEB APP (PRANAV)/hero-site/server/uno_q_client.py` (Python, runs on the Arduino UNO Q's Linux side or a laptop wired to it). It turns commands into serial writes and sends telemetry and camera frames back.
- **Simulated rover**: `server/roverSimulator.mjs`. It behaves like the real one, so the apps can be tested with no hardware (`npm run pair -- --sim`).
- Everything is on **one Wi-Fi network**. There's no cloud in the control path. That keeps the stop fast and the demo independent of venue internet.

## 2. Quick pair (hackathon table checklist)

1. Laptop, phone and robot join the **same Wi-Fi** (a phone hotspot works).
2. On the laptop: `cd "WEB APP (PRANAV)/hero-site" && npm install && npm run pair`
   - Add `-- --sim` to also start the simulated rover.
   - Set `PYRO_PAIRING_CODE=PYRO42` (any code) to keep the same code every run.
3. It prints a **QR code**. Point the iPhone Camera at it and tap the PyroBot link. The app opens already paired.
   No QR? Type the printed address (`192.168.x.x:8787`) and code in the app: **Settings → Pair the robot**.
4. On the robot, run the line it prints:
   `python server/uno_q_client.py --ws "ws://<laptop-ip>:8787/ws?role=rover" --code <CODE>`
5. The app's status line changes from `server on · rover off` to `ready · battery NN%`. Drive with the arrows; test **Stop Pyro** first.

Web dashboard: start the server with `PYRO_ALLOWED_ORIGINS=<dashboard URL>` so the browser is allowed in.

## 3. Connecting

| Who | URL |
|---|---|
| App / dashboard (operator) | `ws://<host>:8787/ws?role=operator&code=<CODE>` |
| Robot (rover) | `ws://<host>:8787/ws?role=rover&code=<CODE>&name=<robot name>` |

- `<CODE>` is the 6-character pairing code the server prints. A wrong code closes the socket with `4401`.
- QR / deep link the iPhone understands: `pyrobot://pair?host=<ip>:<port>&code=<CODE>`.
- HTTP mirror for debugging: `GET /api/health`, `GET /api/status`, `GET /api/camera/frame` (send the code as `X-Pyro-Pairing-Code` or `?code=`).

## 4. Operator → server messages

All JSON text frames.

| Message | Fields | What it does |
|---|---|---|
| `{"type":"command","cmd":"drive"}` | `throttle` −1…1, `steer` −1…1, `speedLimit` 0.2…1 | Drive. **Re-send every 200 ms while the button is held.** |
| `{"type":"command","cmd":"stop"}` | — | Motors to zero (normal stop). |
| `{"type":"command","cmd":"estop"}` | `reason` | **Emergency stop.** Latches: nothing moves until cleared. |
| `{"type":"command","cmd":"clear_estop"}` | — | Clear the stop. Apps only show this to a **supervisor**. |
| `{"type":"request_confirm_token","action":"deploy_blanket"}` | — | Ask for a one-time token before a person lays the blanket by hand. |
| `{"type":"command","cmd":"deploy_blanket"}` | `confirmationToken` | Lay the blanket by hand (arm 0° → 180°). The rover also deploys on its own, see §6. |
| `{"type":"command","cmd":"confirm_extinguished"}` | `extinguished` true/false | A person says whether the fire is out. |
| `{"type":"command","cmd":"sensitivity"}` | `level` low / medium / high | Detection sensitivity. |
| `{"type":"command","cmd":"vision_mode"}` | `mode` rgb / thermal / detection | Camera view. |
| `{"type":"ai_message"}` | `text` | Chat relayed to the on-robot assistant. |
| **Planned (rover v2)** `goto`, `patrol`, `dock` | `zone` (grill, fryers, stove, prep, dish) | Not built yet: the server answers `Unknown command`, and the apps show "Pyro can't do that yet". |

## 5. Server → operator messages

| `type` | Contains |
|---|---|
| `hello` | First message after connecting: full `status` snapshot (below). |
| `status` | `roverConnected`, `roverInfo.isSimulator`, `manualStop`, `telemetry`, `camera`, `alerts`. |
| `telemetry` | `telemetry` (`status`, `batteryPct`, `fireActive`, `confidence` 0–100, `blanketLoaded`, `deploying`, `armAngleDeg`, temps, motors) + `manualStop`. |
| `alert` | `alert` with `level` fire / deploy / clear / estop / info, `title`, `detail`. |
| `camera_frame` | `data` = base64 JPEG, `fps`, `width`, `height`. |
| `confirm_token` | `ok`, `token` (valid 20 s, one use). |
| `command_ack` | `cmd`, `ok`, `error`. Every command gets one. Show `error` to the user. |
| `deadman_brake` | The server braked because drive messages stopped. |
| `fire_type` | Optional AI guess of the fire type, sent once after a fire starts: `fireType` grease / electrical / oven_microwave / combustible / unknown, `agreement` (e.g. `"4/5"` frames agreed), `frames`, `model` (`"simulator"` with `--sim`), `timestamp`, `note` = `"AI guess, not verified"`. The last one is also in `status.fireType` (or `null`). Apps that don't know it ignore it. |

> **`fire_type` is information only.** The server makes it from camera frames it already receives (no rover change needed). It never triggers, enables, gates or blocks `deploy_blanket`, drive, stop or e-stop. The rover deploys on its own fire confidence, not on the fire type. Details: `WEB APP (PRANAV)/hero-site/FIRE-TYPE.md`.

## 6. Rover requirements (what the robot code must do)

1. **Dead-man brake**: stop the motors if no `drive` arrives for **650 ms** (the server does this too; do it on the robot as well in case Wi-Fi drops).
2. **E-stop**: a physical switch on the robot that cuts motor and servo power, *and* obey `estop` from the server. Send `{"type":"estop"}` up when the physical switch is pressed.
3. **Autonomous blanket deploy.** The rover lays the blanket **on its own** when on-device fire confidence is above `AUTO_DEPLOY_CONFIDENCE_THRESHOLD` (80%), the blanket is loaded and no stop is latched (`uno_q_client.py`). It also deploys when the server relays a manual `deploy_blanket`. A latched stop / E-stop blocks both. No person has to confirm.
4. **No water**, ever. The blanket is only for small, contained fires like a pan fire.
5. Send `telemetry` at least **2× per second** (`status`, `batteryPct`, `fireActive`, `confidence`, `blanketLoaded`, `armAngleDeg`).
6. Send camera frames as binary JPEG (or `camera_frame` base64), 640×360, about 5–10 fps.
7. Fire / smoke detections become an `alert` with `level: "fire"` and the shared detection event from root `AGENTS.md` §5 inside it.

## 7. Known gaps (to fix before a real kitchen)

- The server accepts a manual `deploy_blanket` **without** a token (it only checks one if sent). Both apps always send one.
- Plain `ws://` on the local network. Fine for a demo; a real kitchen needs TLS and per-device pairing.
- One shared pairing code for everyone. Roles (supervisor vs chef) are enforced in the apps only, not by the server.
