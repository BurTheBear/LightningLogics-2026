# HARDWARE (VIVAN) — Vivan & Shreyansh

Read the root [`AGENTS.md`](../AGENTS.md) first.

**Scope:** robot code and hardware knowledge only. The robot is a **small car-style rover with four wheels** (not a round Roomba). Covers driving/navigation, sensors (flame, smoke, temperature, moisture), the **robotic arm with a fire blanket** (servos, gripper/release, blanket storage), the mopper, power, wiring, parts list.

**Not here:** camera/AI detection (→ `AI VISION (ATHARV)/`), dashboards (→ `WEB APP (PRANAV)/`), the assistant or shared APIs (→ `WEB APP (PRANAV)/AI ASSISTANT (ABHI)/`).

Guidelines:
- Note the board you're targeting (Arduino / ESP32 / Raspberry Pi) at the top of each file.
- Keep a `PARTS.md` with every part, pin, and wiring note.
- The fire-blanket arm must have a manual stop and must not deploy without a confirmed detection and a person tapping confirm.
- No water: the arm replaced the old water-shooter idea (water spreads grease fires).
- **Robot link spec: [`ROBOT-LINK.md`](ROBOT-LINK.md)** — how the iPhone app and web dashboard control the robot (WebSocket via the Pyro Connect server), every command and message, quick pairing (`npm run pair`), and what the rover code must do (650 ms dead-man brake, physical E-stop, blanket only on a person's confirm, no auto-deploy, telemetry ≥ 2×/s).
- The board is the **Arduino UNO Q** (Linux side runs `WEB APP (PRANAV)/hero-site/server/uno_q_client.py`; MCU side drives motors and the arm servo over serial).
- Detection events inside alerts use the shared format in root `AGENTS.md` §5; agree changes with Abhi (integrator).
