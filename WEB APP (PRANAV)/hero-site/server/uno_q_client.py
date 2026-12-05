#!/usr/bin/env python3
"""Companion Hardware Client for physical PyroBot 4WD (Qualcomm Arduino UNO Q).

PyroBot uses a 100% passive floor-dragging fire blanket (AEGIS-DRAG) towed behind
the Freenove 4WD chassis — zero arm motors and zero servo sweeps.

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

if cv2 is not None:
    try:
        cv2.setNumThreads(max(1, int((os.cpu_count() or 4) * 0.70)))
    except Exception:
        pass

try:
    import serial  # type: ignore
except Exception:
    serial = None

import websockets  # type: ignore

AUTO_DEPLOY_CONFIDENCE_THRESHOLD = 20.0
RECONNECT_BASE_DELAY_S = 1.0
RECONNECT_MAX_DELAY_S = 30.0
MAX_SERIAL_LINES_PER_DRAIN = 64


def _utc_iso_now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def _safe_float(value: Any, default: float = 0.0) -> float:
    try:
        num = float(value)
        if num != num:  # NaN check
            return default
        return num
    except (TypeError, ValueError):
        return default


def _safe_int(value: Any, default: int = 0) -> int:
    try:
        return int(round(float(value)))
    except (TypeError, ValueError):
        return default


def _capture_and_encode_frame(cap: Any) -> bytes | None:
    """Blocking OpenCV capture + resize + JPEG encode helper executed off the event loop."""
    if cap is None or cv2 is None or not cap.isOpened():
        return None
    ok, frame = cap.read()
    if not ok or frame is None:
        return None
    resized = cv2.resize(frame, (640, 360))
    ok_enc, jpg = cv2.imencode(".jpg", resized, [int(cv2.IMWRITE_JPEG_QUALITY), 72])
    if not ok_enc:
        return None
    return jpg.tobytes()


def _drain_serial_lines(ser: Any) -> list[str]:
    """Drain all queued serial lines off the asyncio event loop."""
    if ser is None:
        return []
    lines: list[str] = []
    try:
        while getattr(ser, "in_waiting", 0) and len(lines) < MAX_SERIAL_LINES_PER_DRAIN:
            raw = ser.readline()
            if not raw:
                break
            line = raw.decode("utf-8", errors="ignore").strip()
            if line:
                lines.append(line)
    except Exception:
        pass
    return lines


def build_local_ai_reply(prompt: str, telemetry: dict[str, Any]) -> str:
    q = prompt.lower()
    if telemetry.get("manualStop"):
        return (
            "UNO Q hardware E-stop is latched. All 4WD drive motors are halted "
            "until E-stop is explicitly cleared."
        )
    if "temp" in q or "heat" in q:
        return (
            f"Current peak pan reading is {telemetry.get('peakTempC', 27)}°C "
            f"(ambient {telemetry.get('ambientTempC', 24)}°C)."
        )
    if "standoff" in q or "distance" in q:
        return f"HC-SR04 standoff reads {telemetry.get('standoffCm', 42)} cm."
    if "blanket" in q or "drag" in q or "aegis" in q or "smother" in q or "deploy" in q:
        drag_state = (
            "ready for passive floor-drag smothering"
            if telemetry.get("passiveDragReady", True)
            else "draped over fire source (smothered)"
        )
        threshold = _safe_float(
            telemetry.get("autoDeployThresholdPct"), AUTO_DEPLOY_CONFIDENCE_THRESHOLD
        )
        return (
            f"AEGIS-DRAG 100% passive floor-dragging fiberglass fire blanket (zero arm motors, "
            f"zero servos) is {drag_state}. Pure 4WD drive positions the trailing blanket over "
            f"small fires above {threshold:.0f}% confidence while E-stop is clear."
        )
    return (
        f"PyroBot UNO Q status: {telemetry.get('status', 'patrolling')}, "
        f"confidence {telemetry.get('confidence', 0)}%, peak {telemetry.get('peakTempC', 27)}°C, "
        f"standoff {telemetry.get('standoffCm', 42)} cm, "
        f"AEGIS-DRAG {'ready' if telemetry.get('passiveDragReady', True) else 'smothered'}, "
        f"battery {telemetry.get('batteryPct', 88)}%."
    )


class UnoQBridge:
    """Physical Qualcomm Arduino UNO Q 4WD rover bridge with 100% passive AEGIS-DRAG blanket."""

    def __init__(
        self,
        ws: Any = None,
        ser: Any = None,
        cap: Any = None,
        *,
        auto_deploy_threshold: float = AUTO_DEPLOY_CONFIDENCE_THRESHOLD,
    ) -> None:
        self.ws = ws
        self.ser = ser
        self.cap = cap
        self.auto_deploy_threshold = _safe_float(
            auto_deploy_threshold, AUTO_DEPLOY_CONFIDENCE_THRESHOLD
        )

        self._ws_lock = asyncio.Lock()
        self._fire_alert_emitted = False

        self.telemetry: dict[str, Any] = {
            "status": "patrolling",
            "fireActive": False,
            "fireExtinguished": None,
            "blanketLoaded": True,
            "passiveDragReady": True,
            "deploying": False,
            "deployProgress": 0.0,
            "confidence": 0.0,
            "peakTempC": 27.0,
            "ambientTempC": 24.0,
            "standoffCm": 42,
            "inferenceMs": 18.0,
            "batteryPct": 88,
            "batteryV": 7.95,
            "wifiRssi": -46,
            "throttle": 0.0,
            "steer": 0.0,
            "motorLeftPct": 0,
            "motorRightPct": 0,
            "ledBarOn": True,
            "visionMode": "detection",
            "palette": "ironbow",
            "sensitivity": "medium",
            "autoDeployEnabled": True,
            "autoDeployThresholdPct": self.auto_deploy_threshold,
            "manualStop": False,
        }

    def attach_ws(self, ws: Any) -> None:
        self.ws = ws

    def detach_ws(self) -> None:
        self.ws = None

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
        if self.ws is None:
            return
        raw = json.dumps(payload)
        async with self._ws_lock:
            if self.ws is not None:
                await self.ws.send(raw)

    async def emit_telemetry(self) -> None:
        self.telemetry["deploying"] = False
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
                "confidence": _safe_float(self.telemetry.get("confidence"), 0.0),
                "passiveDragReady": bool(self.telemetry.get("passiveDragReady", True)),
                "blanketLoaded": bool(self.telemetry.get("blanketLoaded", False)),
                "manualStop": bool(self.telemetry.get("manualStop", False)),
                "telemetry": dict(self.telemetry),
            }
        )

    async def trigger_estop(self, reason: str = "Hardware/operator E-stop") -> None:
        """Immediately halt all 4WD drive motors and lock out motion until E-stop is cleared."""
        self.telemetry["manualStop"] = True
        self.telemetry["status"] = "estop_latched"
        self.telemetry["deploying"] = False
        self.telemetry["throttle"] = 0.0
        self.telemetry["steer"] = 0.0
        self.telemetry["motorLeftPct"] = 0
        self.telemetry["motorRightPct"] = 0

        self._write_serial({"type": "command", "cmd": "estop", "reason": reason})
        await self.emit_telemetry()

    async def clear_estop(self) -> None:
        """Clear latched E-stop while preserving fire_smothered or active fire state."""
        self.telemetry["manualStop"] = False
        self.telemetry["deploying"] = False
        was_smothered = (
            self.telemetry.get("fireExtinguished") is True
            or not self.telemetry.get("passiveDragReady", True)
            or not self.telemetry.get("blanketLoaded", True)
        )
        if self.telemetry.get("fireActive"):
            self.telemetry["status"] = "fire_detected"
        elif was_smothered:
            self.telemetry["status"] = "fire_smothered"
        else:
            self.telemetry["status"] = "patrolling"

        self._write_serial({"type": "command", "cmd": "clear_estop"})
        await self.emit_telemetry()
        if not was_smothered:
            await self.evaluate_fire_telemetry()

    async def evaluate_fire_telemetry(self) -> bool:
        """Evaluate on-device fire confidence and emit passive AEGIS-DRAG fire alerts."""
        confidence = _safe_float(self.telemetry.get("confidence"), 0.0)
        passive_ready = bool(self.telemetry.get("passiveDragReady", True))
        manual_stop = bool(self.telemetry.get("manualStop", False))

        if confidence <= self.auto_deploy_threshold:
            self._fire_alert_emitted = False
            return False

        self.telemetry["fireActive"] = True
        self.telemetry["deploying"] = False
        if not manual_stop:
            self.telemetry["status"] = "fire_detected"

        if not self._fire_alert_emitted:
            self._fire_alert_emitted = True
            if manual_stop:
                detail = "4WD drive locked out by active E-stop."
            elif passive_ready:
                detail = "AEGIS-DRAG passive floor-dragging fire blanket ready — 4WD drive smothering armed."
            else:
                detail = "Passive fire blanket already deployed; inspect and reset before next pass."
            await self.emit_alert(
                "fire_detected",
                f"On-device UNO Q detected fire at {confidence:.1f}% confidence. {detail}",
                severity="critical",
            )
            return True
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
            "passive_drag_ready": "passiveDragReady",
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
            "led_bar_on": "ledBarOn",
            "deploy_progress": "deployProgress",
            "vision_mode": "visionMode",
            "thermal_palette": "palette",
        }
        ignored_servo_keys = {
            "manualStop",
            "manual_stop",
            "estop",
            "armAngleDeg",
            "arm_angle_deg",
            "arm_angle",
            "servoPowered",
            "servo_powered",
            "deploying",
        }

        float_fields = {
            "confidence",
            "peakTempC",
            "ambientTempC",
            "inferenceMs",
            "batteryV",
            "deployProgress",
            "throttle",
            "steer",
        }
        int_fields = {
            "standoffCm",
            "batteryPct",
            "wifiRssi",
            "motorLeftPct",
            "motorRightPct",
        }

        normalized: dict[str, Any] = {}
        for k, v in pkt.items():
            if k in ignored_servo_keys:
                continue
            target_key = key_map.get(k, k)
            if target_key in float_fields:
                try:
                    num = float(v)
                    if num == num:
                        normalized[target_key] = num
                except (TypeError, ValueError):
                    continue
            elif target_key in int_fields:
                try:
                    normalized[target_key] = int(round(float(v)))
                except (TypeError, ValueError):
                    continue
            else:
                normalized[target_key] = v

        # Protect latched E-stop from stale serial motor/status updates.
        if self.telemetry["manualStop"] or hardware_estop:
            for protected in ("status", "throttle", "steer", "motorLeftPct", "motorRightPct"):
                normalized.pop(protected, None)

        self.telemetry.update(normalized)
        self.telemetry["deploying"] = False
        return hardware_estop

    async def handle_message(self, msg: dict[str, Any]) -> None:
        mtype = msg.get("type")
        if mtype == "ping":
            await self._send_ws({"type": "pong", "t": msg.get("t")})
            return

        if mtype == "welcome":
            if msg.get("manualStop") and not self.telemetry["manualStop"]:
                await self.trigger_estop("Backend E-stop active on connect")
            elif self.telemetry["manualStop"]:
                await self.emit_telemetry()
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
                self.telemetry["deploying"] = False
                self.telemetry["passiveDragReady"] = not ext
                self.telemetry["blanketLoaded"] = not ext
                self.telemetry["deployProgress"] = 1.0 if ext else 0.0
                if ext:
                    self.telemetry["confidence"] = 0.0
                    self._fire_alert_emitted = False
                if not self.telemetry["manualStop"]:
                    self.telemetry["status"] = "fire_smothered" if ext else "fire_detected"
                if ext:
                    await self.emit_alert(
                        "fire_smothered",
                        "AEGIS-DRAG passive floor-dragging fire blanket smothering confirmed — fire extinguished.",
                        severity="info",
                    )
                await self.emit_telemetry()
                return

            if cmd in ("led", "led_bar"):
                enabled = bool(msg.get("enabled", msg.get("on", True)))
                self.telemetry["ledBarOn"] = enabled
                self._write_serial({"type": "command", "cmd": "led", "enabled": enabled})
                await self.emit_telemetry()
                return

            if cmd == "vision_mode":
                mode = str(msg.get("mode", "detection")).strip().lower()
                if mode in ("rgb", "thermal", "detection"):
                    self.telemetry["visionMode"] = mode
                    self._write_serial({"type": "command", "cmd": "vision_mode", "mode": mode})
                    await self.emit_telemetry()
                return

            if cmd == "thermal_palette":
                palette = (
                    str(msg.get("palette", "ironbow"))
                    .strip()
                    .lower()
                    .replace(" ", "_")
                    .replace("-", "_")
                )
                if palette in ("ironbow", "white_hot", "arctic"):
                    self.telemetry["palette"] = palette
                    self._write_serial(
                        {"type": "command", "cmd": "thermal_palette", "palette": palette}
                    )
                    await self.emit_telemetry()
                return

            if cmd == "sensitivity":
                level = str(msg.get("level", "medium")).strip().lower()
                if level in ("low", "medium", "high"):
                    self.telemetry["sensitivity"] = level
                    self._write_serial(
                        {"type": "command", "cmd": "sensitivity", "level": level}
                    )
                    await self.emit_telemetry()
                return

            if self.telemetry["manualStop"]:
                self.telemetry["throttle"] = 0.0
                self.telemetry["steer"] = 0.0
                self.telemetry["motorLeftPct"] = 0
                self.telemetry["motorRightPct"] = 0
                self.telemetry["deploying"] = False
                await self.emit_telemetry()
                return

            if cmd == "stop":
                self._write_serial({"type": "command", "cmd": "stop"})
                self.telemetry["throttle"] = 0.0
                self.telemetry["steer"] = 0.0
                self.telemetry["motorLeftPct"] = 0
                self.telemetry["motorRightPct"] = 0
                self.telemetry["deploying"] = False
                await self.emit_telemetry()
            elif cmd == "drive":
                thr = max(-1.0, min(1.0, _safe_float(msg.get("throttle"), 0.0)))
                st = max(-1.0, min(1.0, _safe_float(msg.get("steer"), 0.0)))
                lim = max(0.2, min(1.0, _safe_float(msg.get("speedLimit"), 0.65)))
                raw_l = thr + st * 0.7
                raw_r = thr - st * 0.7
                peak = max(1.0, abs(raw_l), abs(raw_r))
                self.telemetry["throttle"] = round(thr, 3)
                self.telemetry["steer"] = round(st, 3)
                self.telemetry["motorLeftPct"] = int(round((raw_l / peak) * lim * 100))
                self.telemetry["motorRightPct"] = int(round((raw_r / peak) * lim * 100))
                self._write_serial(
                    {
                        "type": "command",
                        "cmd": "drive",
                        "throttle": thr,
                        "steer": st,
                        "speedLimit": lim,
                    }
                )
                await self.emit_telemetry()
            elif cmd == "deploy_blanket":
                self._write_serial(
                    {
                        "type": "command",
                        "cmd": "deploy_blanket",
                        "autonomous": bool(msg.get("autonomous")),
                    }
                )
                self.telemetry["throttle"] = 0.0
                self.telemetry["steer"] = 0.0
                self.telemetry["motorLeftPct"] = 0
                self.telemetry["motorRightPct"] = 0
                self.telemetry["deploying"] = False
                self.telemetry["deployProgress"] = 1.0
                self.telemetry["passiveDragReady"] = False
                self.telemetry["blanketLoaded"] = False
                self.telemetry["fireActive"] = False
                self.telemetry["fireExtinguished"] = True
                self.telemetry["confidence"] = 0.0
                self._fire_alert_emitted = False
                self.telemetry["status"] = "fire_smothered"
                await self.emit_alert(
                    "fire_smothered",
                    "AEGIS-DRAG passive floor-dragging fire blanket pass complete — fire smothered (0 arm motors).",
                    severity="info",
                )
                await self.emit_telemetry()
            elif cmd == "ignite_test":
                self._write_serial({"type": "command", "cmd": "ignite_test"})
                self.telemetry["fireActive"] = True
                self.telemetry["fireExtinguished"] = None
                self.telemetry["blanketLoaded"] = True
                self.telemetry["passiveDragReady"] = True
                self.telemetry["deploying"] = False
                self.telemetry["deployProgress"] = 0.0
                self.telemetry["confidence"] = max(
                    _safe_float(self.telemetry.get("confidence"), 0.0), 86.2
                )
                self.telemetry["peakTempC"] = max(
                    _safe_float(self.telemetry.get("peakTempC"), 27.0), 482.0
                )
                self.telemetry["status"] = "fire_detected"
                self._fire_alert_emitted = False
                await self.evaluate_fire_telemetry()
                await self.emit_telemetry()
            elif cmd in ("reload_blanket", "reset_drag", "reset_passive_drag"):
                self._write_serial({"type": "command", "cmd": "reload_blanket"})
                self.telemetry["passiveDragReady"] = True
                self.telemetry["blanketLoaded"] = True
                self.telemetry["deploying"] = False
                self.telemetry["deployProgress"] = 0.0
                self.telemetry["fireActive"] = False
                self.telemetry["fireExtinguished"] = None
                self.telemetry["confidence"] = 0.0
                self.telemetry["throttle"] = 0.0
                self.telemetry["steer"] = 0.0
                self.telemetry["motorLeftPct"] = 0
                self.telemetry["motorRightPct"] = 0
                self._fire_alert_emitted = False
                self.telemetry["status"] = "patrolling"
                await self.emit_telemetry()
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
        if self.cap is None or cv2 is None:
            return
        jpg_bytes = await asyncio.to_thread(_capture_and_encode_frame, self.cap)
        if not jpg_bytes:
            return
        await self._send_ws(
            {
                "type": "camera_frame",
                "mime": "image/jpeg",
                "width": 640,
                "height": 360,
                "data": base64.b64encode(jpg_bytes).decode("ascii"),
            }
        )

    async def shutdown(self) -> None:
        """Stop drive motors on disconnect while preserving latched state across reconnects."""
        self.telemetry["throttle"] = 0.0
        self.telemetry["steer"] = 0.0
        self.telemetry["motorLeftPct"] = 0
        self.telemetry["motorRightPct"] = 0
        self.telemetry["deploying"] = False
        self._write_serial({"type": "command", "cmd": "stop"})
        self.detach_ws()


async def run_client(
    ws_url: str,
    camera_index: int,
    serial_port: str | None,
    baud: int,
    auto_deploy_threshold: float = AUTO_DEPLOY_CONFIDENCE_THRESHOLD,
) -> None:
    cap = cv2.VideoCapture(camera_index) if cv2 is not None else None
    ser = serial.Serial(serial_port, baud, timeout=0.05) if (serial and serial_port) else None

    # Persist UnoQBridge state (manualStop, fireActive, status, passiveDragReady) across reconnects.
    bridge = UnoQBridge(
        ws=None,
        ser=ser,
        cap=cap,
        auto_deploy_threshold=auto_deploy_threshold,
    )

    backoff_s = RECONNECT_BASE_DELAY_S
    try:
        while True:
            try:
                async with websockets.connect(
                    ws_url, max_size=4 * 1024 * 1024, ping_interval=20, ping_timeout=10
                ) as ws:
                    bridge.attach_ws(ws)

                    await bridge._send_ws(
                        {
                            "type": "hello",
                            "name": "PyroBot 4WD (Physical UNO Q · AEGIS-DRAG)",
                            "board": "Qualcomm Arduino UNO Q",
                            "firmware": "uno-q-bridge-3.0-aegis-drag-4wd",
                            "isSimulator": False,
                        }
                    )
                    await bridge.emit_telemetry()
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
                            if ser is not None:
                                lines = await asyncio.to_thread(_drain_serial_lines, ser)
                                for line in lines:
                                    if not line.startswith("{"):
                                        continue
                                    try:
                                        pkt = json.loads(line)
                                        if isinstance(pkt, dict):
                                            hw_estop = bridge.ingest_serial_packet(pkt)
                                            if hw_estop and not bridge.telemetry["manualStop"]:
                                                await bridge.trigger_estop(
                                                    "Hardware E-stop switch latched"
                                                )
                                            else:
                                                await bridge.evaluate_fire_telemetry()
                                    except Exception:
                                        pass

                            await bridge.send_camera_frame()

                            now = time.monotonic()
                            if now - last_tel >= 0.25:
                                last_tel = now
                                await bridge.evaluate_fire_telemetry()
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
    parser = argparse.ArgumentParser(
        description="PyroBot 4WD UNO Q companion hardware bridge (AEGIS-DRAG passive blanket)"
    )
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
        help="On-device fire confidence threshold (>%%) for passive AEGIS-DRAG smother alerts",
    )
    args = parser.parse_args()
    ws_url = append_pairing_code(args.ws, args.code)
    asyncio.run(run_client(ws_url, args.camera, args.serial, args.baud, args.auto_threshold))


if __name__ == "__main__":
    main()
