#!/usr/bin/env python3
"""Companion Hardware Client for physical PyroBot 4WD (Qualcomm Arduino UNO Q).

Run on the rover or a tethered host to connect to the Pyro Connect Backend:
  python server/uno_q_client.py --ws ws://127.0.0.1:8787/ws?role=rover --code <PAIRING_CODE> --camera 0 --serial COM4
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import json
import os
import time
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

try:
    import cv2  # type: ignore
except Exception:
    cv2 = None

try:
    import serial  # type: ignore
except Exception:
    serial = None

import websockets  # type: ignore

AUTO_DEPLOY_CONFIDENCE_THRESHOLD = 80.0
ARM_STOWED_ANGLE_DEG = 0
ARM_DEPLOYED_ANGLE_DEG = 180
BLANKET_SERVO_CHANNEL = 0
DEFAULT_SWEEP_STEP_DEG = 6
DEFAULT_SWEEP_STEP_DELAY_S = 0.05
RECONNECT_BASE_DELAY_S = 1.0
RECONNECT_MAX_DELAY_S = 30.0


def _utc_iso_now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def build_local_ai_reply(prompt: str, telemetry: dict[str, Any]) -> str:
    q = prompt.lower()
    if telemetry.get("manualStop"):
        return (
            "UNO Q hardware E-stop is latched. Servo power is cut and autonomous "
            "deployment is locked out until E-stop is cleared."
        )
    if "temp" in q or "heat" in q:
        return (
            f"Current peak pan reading is {telemetry.get('peakTempC', 27)}°C "
            f"(ambient {telemetry.get('ambientTempC', 24)}°C)."
        )
    if "standoff" in q or "distance" in q:
        return f"HC-SR04 standoff reads {telemetry.get('standoffCm', 42)} cm."
    if "arm" in q or "blanket" in q or "deploy" in q or "servo" in q:
        loaded = "loaded" if telemetry.get("blanketLoaded") else "deployed"
        threshold = float(
            telemetry.get("autoDeployThresholdPct", AUTO_DEPLOY_CONFIDENCE_THRESHOLD)
        )
        return (
            f"Single-servo straight blanket arm is at {telemetry.get('armAngleDeg', 0)}° "
            f"(0°–180° swing), pre-spread blanket is {loaded}. Autonomous deploy triggers "
            f"above {threshold:.0f}% fire confidence while E-stop is clear."
        )
    return (
        f"PyroBot UNO Q status: {telemetry.get('status', 'patrolling')}, "
        f"confidence {telemetry.get('confidence', 0)}%, peak {telemetry.get('peakTempC', 27)}°C, "
        f"standoff {telemetry.get('standoffCm', 42)} cm, arm {telemetry.get('armAngleDeg', 0)}°, "
        f"battery {telemetry.get('batteryPct', 88)}%."
    )


class UnoQBridge:
    """Physical Qualcomm Arduino UNO Q rover bridge with single-servo 180° blanket swing."""

    def __init__(
        self,
        ws: Any,
        ser: Any = None,
        cap: Any = None,
        *,
        auto_deploy_threshold: float = AUTO_DEPLOY_CONFIDENCE_THRESHOLD,
        sweep_step_deg: int = DEFAULT_SWEEP_STEP_DEG,
        sweep_step_delay_s: float = DEFAULT_SWEEP_STEP_DELAY_S,
    ) -> None:
        self.ws = ws
        self.ser = ser
        self.cap = cap
        self.auto_deploy_threshold = float(auto_deploy_threshold)
        self.sweep_step_deg = max(1, int(sweep_step_deg))
        self.sweep_step_delay_s = max(0.0, float(sweep_step_delay_s))

        self._ws_lock = asyncio.Lock()
        self._estop_event = asyncio.Event()
        self._deploy_task: asyncio.Task[bool] | None = None
        self._deploying = False
        self._fire_alert_emitted = False

        self.telemetry: dict[str, Any] = {
            "status": "patrolling",
            "fireActive": False,
            "fireExtinguished": None,
            "blanketLoaded": True,
            "confidence": 0.0,
            "peakTempC": 27.0,
            "ambientTempC": 24.0,
            "standoffCm": 42,
            "inferenceMs": 18.0,
            "batteryPct": 88,
            "batteryV": 7.95,
            "wifiRssi": -46,
            "motorLeftPct": 0,
            "motorRightPct": 0,
            "armAngleDeg": ARM_STOWED_ANGLE_DEG,
            "deployProgress": 0.0,
            "servoPowered": False,
            "autoDeployEnabled": True,
            "autoDeployThresholdPct": self.auto_deploy_threshold,
            "manualStop": False,
        }

    def _write_serial(self, payload: dict[str, Any]) -> None:
        if self.ser is None:
            return
        try:
            self.ser.write((json.dumps(payload) + "\n").encode("utf-8"))
            if hasattr(self.ser, "flush"):
                self.ser.flush()
        except Exception:
            pass

    async def _send_ws(self, payload: dict[str, Any]) -> None:
        raw = json.dumps(payload)
        async with self._ws_lock:
            await self.ws.send(raw)

    async def emit_telemetry(self) -> None:
        await self._send_ws({"type": "telemetry", "payload": dict(self.telemetry)})

    async def emit_alert(
        self,
        event: str,
        message: str,
        *,
        severity: str = "warning",
    ) -> None:
        await self._send_ws(
            {
                "type": "alert",
                "event": event,
                "alert": event,
                "severity": severity,
                "message": message,
                "timestamp": _utc_iso_now(),
                "confidence": float(self.telemetry.get("confidence", 0.0) or 0.0),
                "armAngleDeg": int(self.telemetry.get("armAngleDeg", 0)),
                "blanketLoaded": bool(self.telemetry.get("blanketLoaded", False)),
                "manualStop": bool(self.telemetry.get("manualStop", False)),
                "telemetry": dict(self.telemetry),
            }
        )

    def _cut_servo_power_immediately(self, *, estop: bool) -> None:
        self.telemetry["servoPowered"] = False
        self._write_serial(
            {
                "type": "servo",
                "channel": BLANKET_SERVO_CHANNEL,
                "power": False,
                "estop": estop,
            }
        )

    def _command_single_servo_angle(self, angle_deg: int, *, power: bool = True) -> None:
        clamped = max(ARM_STOWED_ANGLE_DEG, min(ARM_DEPLOYED_ANGLE_DEG, int(angle_deg)))
        self.telemetry["armAngleDeg"] = clamped
        self.telemetry["servoPowered"] = power
        self._write_serial(
            {
                "type": "servo",
                "channel": BLANKET_SERVO_CHANNEL,
                "angleDeg": clamped,
                "power": power,
            }
        )

    async def trigger_estop(self, reason: str = "Hardware/operator E-stop") -> None:
        """Immediately halt drive motors, cut servo power, and lock out autonomous deploy."""
        self.telemetry["manualStop"] = True
        self.telemetry["status"] = "estop_latched"
        self.telemetry["motorLeftPct"] = 0
        self.telemetry["motorRightPct"] = 0
        self._estop_event.set()

        # Halt servo power and chassis drive instantly on the physical UNO Q.
        self._cut_servo_power_immediately(estop=True)
        self._write_serial({"type": "command", "cmd": "estop", "reason": reason})

        if self._deploy_task is not None and not self._deploy_task.done():
            self._deploy_task.cancel()

        await self.emit_telemetry()

    async def clear_estop(self) -> None:
        """Clear latched E-stop and re-enable motion and autonomous fire suppression."""
        self.telemetry["manualStop"] = False
        self._estop_event.clear()
        self.telemetry["status"] = (
            "fire_detected" if self.telemetry.get("fireActive") else "patrolling"
        )
        self._write_serial({"type": "command", "cmd": "clear_estop"})
        await self.emit_telemetry()
        await self.evaluate_autonomous_deploy()

    async def deploy_straight_arm_180(self, *, autonomous: bool = False) -> bool:
        """Single-servo 180° straight blanket-arm swing (0° → 180°) with pre-spread blanket."""
        if self.telemetry["manualStop"] or self._estop_event.is_set():
            self._cut_servo_power_immediately(estop=True)
            return False
        if not self.telemetry.get("blanketLoaded", False) or self._deploying:
            return False

        self._deploying = True
        try:
            # Stop rover wheels so the pre-spread blanket lands squarely over the flame.
            self.telemetry["motorLeftPct"] = 0
            self.telemetry["motorRightPct"] = 0
            self._write_serial({"type": "command", "cmd": "stop"})

            self.telemetry["status"] = "deploying"
            self.telemetry["fireExtinguished"] = None
            self.telemetry["deployProgress"] = 0.0
            self._command_single_servo_angle(ARM_STOWED_ANGLE_DEG, power=True)

            if autonomous:
                conf = float(self.telemetry.get("confidence", 0.0) or 0.0)
                await self.emit_alert(
                    "auto_deploy_started",
                    (
                        f"Autonomous blanket deployment started ({conf:.1f}% fire confidence): "
                        "sweeping single-servo straight arm 0° → 180°."
                    ),
                    severity="critical",
                )
            await self.emit_telemetry()

            angles = list(range(ARM_STOWED_ANGLE_DEG, ARM_DEPLOYED_ANGLE_DEG + 1, self.sweep_step_deg))
            if angles[-1] != ARM_DEPLOYED_ANGLE_DEG:
                angles.append(ARM_DEPLOYED_ANGLE_DEG)

            for idx, angle in enumerate(angles):
                if self.telemetry["manualStop"] or self._estop_event.is_set():
                    self._cut_servo_power_immediately(estop=True)
                    return False

                self._command_single_servo_angle(angle, power=True)
                self.telemetry["deployProgress"] = round(angle / float(ARM_DEPLOYED_ANGLE_DEG), 3)

                if idx % 3 == 0 or angle == ARM_DEPLOYED_ANGLE_DEG:
                    await self.emit_telemetry()

                if angle < ARM_DEPLOYED_ANGLE_DEG and self.sweep_step_delay_s > 0:
                    try:
                        await asyncio.wait_for(
                            self._estop_event.wait(),
                            timeout=self.sweep_step_delay_s,
                        )
                        # E-stop event triggered mid-sweep: cut servo power immediately.
                        self._cut_servo_power_immediately(estop=True)
                        return False
                    except asyncio.TimeoutError:
                        pass

            if self.telemetry["manualStop"] or self._estop_event.is_set():
                self._cut_servo_power_immediately(estop=True)
                return False

            # Blanket is now draped across the fire source at 180°.
            self.telemetry["armAngleDeg"] = ARM_DEPLOYED_ANGLE_DEG
            self.telemetry["deployProgress"] = 1.0
            self.telemetry["blanketLoaded"] = False
            self.telemetry["fireActive"] = False
            self.telemetry["fireExtinguished"] = True
            self.telemetry["status"] = "fire_smothered"
            self._cut_servo_power_immediately(estop=False)

            await self.emit_alert(
                "fire_smothered",
                "180° straight blanket-arm swing complete — pre-spread fire blanket deployed and fire smothered.",
                severity="info",
            )
            await self.emit_telemetry()
            return True
        except asyncio.CancelledError:
            if self.telemetry["manualStop"] or self._estop_event.is_set():
                self._cut_servo_power_immediately(estop=True)
            raise
        finally:
            self._deploying = False

    def _start_deploy_task(self, *, autonomous: bool) -> bool:
        if self.telemetry["manualStop"] or self._estop_event.is_set():
            return False
        if not self.telemetry.get("blanketLoaded", False) or self._deploying:
            return False
        if self._deploy_task is not None and not self._deploy_task.done():
            return False

        self._deploy_task = asyncio.create_task(
            self.deploy_straight_arm_180(autonomous=autonomous)
        )
        return True

    async def evaluate_autonomous_deploy(self) -> bool:
        """Evaluate on-device fire confidence and autonomously trigger 180° blanket swing."""
        confidence = float(self.telemetry.get("confidence", 0.0) or 0.0)
        blanket_loaded = bool(self.telemetry.get("blanketLoaded", False))
        manual_stop = bool(self.telemetry.get("manualStop", False))

        if confidence <= self.auto_deploy_threshold:
            if not self._deploying:
                self._fire_alert_emitted = False
            return False

        self.telemetry["fireActive"] = True
        if not manual_stop and not self._deploying and blanket_loaded:
            self.telemetry["status"] = "fire_detected"

        if not self._fire_alert_emitted:
            self._fire_alert_emitted = True
            if manual_stop:
                detail = "Autonomous deploy locked out by active E-stop."
            elif blanket_loaded:
                detail = "Triggering autonomous 180° straight blanket-arm deployment."
            else:
                detail = "Blanket already deployed; manual reload required."
            await self.emit_alert(
                "fire_detected",
                f"On-device UNO Q detected fire at {confidence:.1f}% confidence. {detail}",
                severity="critical",
            )

        if confidence > self.auto_deploy_threshold and blanket_loaded and not manual_stop:
            return self._start_deploy_task(autonomous=True)
        return False

    def ingest_serial_packet(self, pkt: dict[str, Any]) -> bool:
        """Merge a JSON telemetry packet from the UNO Q serial link. Returns True if E-stop triggered."""
        hardware_estop = bool(
            pkt.get("estop") is True
            or pkt.get("manualStop") is True
            or pkt.get("manual_stop") is True
        )

        key_map = {
            "blanket_loaded": "blanketLoaded",
            "fire_active": "fireActive",
            "fire_extinguished": "fireExtinguished",
            "peak_temp_c": "peakTempC",
            "ambient_temp_c": "ambientTempC",
            "standoff_cm": "standoffCm",
            "inference_ms": "inferenceMs",
            "battery_pct": "batteryPct",
            "battery_v": "batteryV",
            "wifi_rssi": "wifiRssi",
            "motor_left_pct": "motorLeftPct",
            "motor_right_pct": "motorRightPct",
            "arm_angle_deg": "armAngleDeg",
            "arm_angle": "armAngleDeg",
            "deploy_progress": "deployProgress",
            "servo_powered": "servoPowered",
        }

        normalized: dict[str, Any] = {}
        for k, v in pkt.items():
            if k in ("manualStop", "manual_stop", "estop"):
                continue
            target_key = key_map.get(k, k)
            normalized[target_key] = v

        # Protect latched E-stop and active sweep state from stale serial updates.
        if self.telemetry["manualStop"] or hardware_estop:
            for protected in ("status", "motorLeftPct", "motorRightPct", "servoPowered"):
                normalized.pop(protected, None)
        if self._deploying:
            for sweep_field in ("status", "armAngleDeg", "deployProgress", "blanketLoaded", "servoPowered"):
                normalized.pop(sweep_field, None)

        self.telemetry.update(normalized)
        return hardware_estop

    async def handle_message(self, msg: dict[str, Any]) -> None:
        mtype = msg.get("type")
        if mtype == "ping":
            await self._send_ws({"type": "pong", "t": msg.get("t")})
            return

        if mtype == "welcome":
            if msg.get("manualStop"):
                await self.trigger_estop("Backend E-stop active on connect")
            return

        if mtype == "command":
            cmd = str(msg.get("cmd", "")).lower()
            if cmd == "estop":
                if msg.get("engaged") is False:
                    await self.clear_estop()
                else:
                    await self.trigger_estop(str(msg.get("reason", "Operator manual E-stop")))
                return
            if cmd == "clear_estop":
                await self.clear_estop()
                return

            if cmd == "confirm_extinguished":
                self._write_serial(msg)
                ext = bool(msg.get("extinguished"))
                self.telemetry["fireExtinguished"] = ext
                self.telemetry["fireActive"] = not ext
                if not self.telemetry["manualStop"]:
                    self.telemetry["status"] = "fire_smothered" if ext else "fire_detected"
                await self.emit_telemetry()
                return

            if self.telemetry["manualStop"]:
                self._cut_servo_power_immediately(estop=True)
                await self.emit_telemetry()
                return

            if cmd == "stop":
                self._write_serial(msg)
                self.telemetry["motorLeftPct"] = 0
                self.telemetry["motorRightPct"] = 0
                await self.emit_telemetry()
            elif cmd == "arm":
                angle = int(max(ARM_STOWED_ANGLE_DEG, min(ARM_DEPLOYED_ANGLE_DEG, int(msg.get("angleDeg", 0)))))
                self._command_single_servo_angle(angle, power=True)
                await self.emit_telemetry()
            elif cmd in ("deploy_blanket", "deploy_straight_arm_180", "deploy"):
                self._start_deploy_task(autonomous=False)
            elif cmd == "reload_blanket":
                if not self._deploying:
                    self.telemetry["blanketLoaded"] = True
                    self.telemetry["deployProgress"] = 0.0
                    self.telemetry["fireExtinguished"] = None
                    self._fire_alert_emitted = False
                    self._command_single_servo_angle(ARM_STOWED_ANGLE_DEG, power=True)
                    self.telemetry["status"] = (
                        "fire_detected" if self.telemetry.get("fireActive") else "patrolling"
                    )
                    self._write_serial(msg)
                    await self.emit_telemetry()
            elif cmd == "drive":
                self._write_serial(msg)
                thr = max(-1.0, min(1.0, float(msg.get("throttle", 0.0))))
                st = max(-1.0, min(1.0, float(msg.get("steer", 0.0))))
                lim = max(0.2, min(1.0, float(msg.get("speedLimit", 0.65))))
                raw_l = thr + st * 0.7
                raw_r = thr - st * 0.7
                peak = max(1.0, abs(raw_l), abs(raw_r))
                self.telemetry["motorLeftPct"] = int(round((raw_l / peak) * lim * 100))
                self.telemetry["motorRightPct"] = int(round((raw_r / peak) * lim * 100))
                await self.emit_telemetry()
            else:
                self._write_serial(msg)
            return

        if mtype == "ai_message":
            reply = build_local_ai_reply(str(msg.get("text", "")), self.telemetry)
            await self._send_ws(
                {
                    "type": "ai_reply",
                    "replyTo": msg.get("id"),
                    "text": reply,
                    "telemetry": dict(self.telemetry),
                }
            )

    async def send_camera_frame(self) -> None:
        if self.cap is None or cv2 is None or not self.cap.isOpened():
            return
        ok, frame = self.cap.read()
        if not ok:
            return
        frame = cv2.resize(frame, (640, 360))
        ok_enc, jpg = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 72])
        if ok_enc:
            await self._send_ws(
                {
                    "type": "camera_frame",
                    "mime": "image/jpeg",
                    "width": 640,
                    "height": 360,
                    "data": base64.b64encode(jpg.tobytes()).decode("ascii"),
                }
            )

    async def shutdown(self) -> None:
        if self._deploy_task is not None and not self._deploy_task.done():
            self._deploy_task.cancel()
            try:
                await self._deploy_task
            except asyncio.CancelledError:
                pass
        self._cut_servo_power_immediately(estop=False)


async def run_client(
    ws_url: str,
    camera_index: int,
    serial_port: str | None,
    baud: int,
    auto_deploy_threshold: float = AUTO_DEPLOY_CONFIDENCE_THRESHOLD,
) -> None:
    cap = cv2.VideoCapture(camera_index) if cv2 is not None else None
    ser = serial.Serial(serial_port, baud, timeout=0.05) if (serial and serial_port) else None

    backoff_s = RECONNECT_BASE_DELAY_S
    try:
        while True:
            try:
                async with websockets.connect(
                    ws_url, max_size=4 * 1024 * 1024, ping_interval=20, ping_timeout=10
                ) as ws:
                    bridge = UnoQBridge(
                        ws,
                        ser=ser,
                        cap=cap,
                        auto_deploy_threshold=auto_deploy_threshold,
                    )

                    await bridge._send_ws(
                        {
                            "type": "hello",
                            "name": "PyroBot 4WD (Physical UNO Q)",
                            "board": "Qualcomm Arduino UNO Q",
                            "firmware": "uno-q-bridge-2.0-single-servo-180",
                            "isSimulator": False,
                        }
                    )
                    backoff_s = RECONNECT_BASE_DELAY_S

                    async def receiver() -> None:
                        async for raw in ws:
                            if isinstance(raw, bytes):
                                continue
                            try:
                                msg = json.loads(raw)
                            except json.JSONDecodeError:
                                continue
                            if not isinstance(msg, dict):
                                continue
                            await bridge.handle_message(msg)

                    async def streamer() -> None:
                        last_tel = 0.0
                        while True:
                            if ser is not None and ser.in_waiting:
                                line = ser.readline().decode("utf-8", errors="ignore").strip()
                                if line.startswith("{"):
                                    try:
                                        pkt = json.loads(line)
                                        if isinstance(pkt, dict):
                                            hw_estop = bridge.ingest_serial_packet(pkt)
                                            if hw_estop and not bridge.telemetry["manualStop"]:
                                                await bridge.trigger_estop(
                                                    "Hardware E-stop switch latched"
                                                )
                                            else:
                                                await bridge.evaluate_autonomous_deploy()
                                    except Exception:
                                        pass

                            await bridge.send_camera_frame()

                            now = time.monotonic()
                            if now - last_tel >= 0.25:
                                last_tel = now
                                await bridge.evaluate_autonomous_deploy()
                                await bridge.emit_telemetry()

                            await asyncio.sleep(0.08)

                    recv_task = asyncio.create_task(receiver())
                    stream_task = asyncio.create_task(streamer())
                    try:
                        done, pending = await asyncio.wait(
                            {recv_task, stream_task},
                            return_when=asyncio.FIRST_COMPLETED,
                        )
                        for task in pending:
                            task.cancel()
                        await asyncio.gather(*pending, return_exceptions=True)
                        for task in done:
                            exc = task.exception()
                            if exc is not None:
                                raise exc
                    finally:
                        for task in (recv_task, stream_task):
                            if not task.done():
                                task.cancel()
                        await asyncio.gather(recv_task, stream_task, return_exceptions=True)
                        await bridge.shutdown()
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                print(
                    f"[uno_q_client] WebSocket disconnected ({exc}); "
                    f"reconnecting in {backoff_s:.1f}s...",
                    flush=True,
                )
            else:
                print(
                    f"[uno_q_client] WebSocket closed; reconnecting in {backoff_s:.1f}s...",
                    flush=True,
                )

            await asyncio.sleep(backoff_s)
            backoff_s = min(RECONNECT_MAX_DELAY_S, backoff_s * 2.0)
    finally:
        if cap is not None:
            cap.release()
        if ser is not None:
            ser.close()


def append_pairing_code(ws_url: str, code: str | None) -> str:
    if not code or not code.strip():
        return ws_url
    parts = urlsplit(ws_url)
    query = dict(parse_qsl(parts.query, keep_blank_values=True))
    query["code"] = code.strip()
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), parts.fragment))


def main() -> None:
    parser = argparse.ArgumentParser(description="PyroBot 4WD UNO Q companion hardware bridge")
    parser.add_argument("--ws", default="ws://127.0.0.1:8787/ws?role=rover", help="Backend WebSocket URL")
    parser.add_argument(
        "--code",
        default=os.environ.get("PYRO_PAIRING_CODE"),
        help="Pairing code from Pyro Connect Backend (or set PYRO_PAIRING_CODE)",
    )
    parser.add_argument("--camera", type=int, default=0, help="OpenCV camera index")
    parser.add_argument("--serial", default=None, help="Optional UNO Q serial port (e.g. COM4 or /dev/ttyACM0)")
    parser.add_argument("--baud", type=int, default=115200, help="Serial baud rate")
    parser.add_argument(
        "--auto-threshold",
        type=float,
        default=AUTO_DEPLOY_CONFIDENCE_THRESHOLD,
        help="On-device fire confidence threshold (>%%) for autonomous 180° blanket-arm deploy",
    )
    args = parser.parse_args()
    ws_url = append_pairing_code(args.ws, args.code)
    asyncio.run(run_client(ws_url, args.camera, args.serial, args.baud, args.auto_threshold))


if __name__ == "__main__":
    main()
