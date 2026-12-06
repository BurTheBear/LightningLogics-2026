#!/usr/bin/env python3
"""Comprehensive verification & audit test suite for PyroBot Arduino UNO Q AI Vision.

Tests:
  1. Clean Windows mocking of `arduino.app_bricks.web_ui` and `arduino.app_utils`
     so `uno_q_fire_app/python/main.py` (`OnnxYoloDetector`, `PyroBotVisionRuntime`)
     and `pyrobot_unoq_bridge.py` can be imported and verified directly on Windows.
  2. Real local ONNX loading & inference on:
       - D:\\LightningLogics-FireLLM\\models\\detector\\yolo11s_fire.onnx (512x512)
       - D:\\LightningLogics-FireLLM\\models\\detector\\yolo11m_fire_v5.onnx (640x640)
       - D:\\LightningLogics-FireLLM\\uno_q_deploy\\models\\yolo11s_obstacles.onnx (640x640)
  3. Navigation & Robot Movement Planner (`_compute_navigation`) across all 11
     safety/tracking/avoidance scenarios plus patrol & approach-left.
  4. Real fire photograph end-to-end inference & movement command generation on
     `WEB APP (PRANAV)\\public\\images\\pan-fire.jpg`.
  5. Bridge utility & STM32 RouterBridge / runtime `process_frame` verification.

Run with:
  C:\\Users\\amitn\\AppData\\Local\\Programs\\Python\\Python312\\python.exe -m unittest -v \
    "D:\\pyrobot-work\\LightningLogics-2026\\HARDWARE (VIVAN)\\uno_q_pyrobot\\test_pyrobot_unoq.py"
"""

from __future__ import annotations

import asyncio
import importlib.util
import os
import sys
import threading
import time
import types
import unittest
from pathlib import Path
from typing import Any
from unittest import mock

# Prevent unit tests from spawning 60+ background daemon threads per TestCase
os.environ["PYRO_DISABLE_BG_THREADS"] = "1"

import cv2
import numpy as np

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent.parent if SCRIPT_DIR.name == "uno_q_pyrobot" else SCRIPT_DIR.parent
MAIN_PY_PATH = SCRIPT_DIR / "uno_q_fire_app" / "python" / "main.py"
BRIDGE_PY_PATH = SCRIPT_DIR / "pyrobot_unoq_bridge.py"

YOLO11S_FIRE_ONNX = Path(r"D:\LightningLogics-FireLLM\models\detector\yolo11s_fire.onnx")
YOLO11M_FIRE_V5_ONNX = Path(r"D:\LightningLogics-FireLLM\models\detector\yolo11m_fire_v5.onnx")
YOLO11S_OBSTACLES_ONNX = Path(r"D:\LightningLogics-FireLLM\uno_q_deploy\models\yolo11s_obstacles.onnx")
PAN_FIRE_JPG = REPO_ROOT / "WEB APP (PRANAV)" / "public" / "images" / "pan-fire.jpg"

EXPECTED_FIRE_CLASSES = {0: "dangerous_fire", 1: "safe_candle_or_flame", 2: "smoke"}
EXPECTED_OBSTACLE_CLASSES = {
    0: "person",
    1: "furniture_obstacle",
    2: "kitchen_appliance",
    3: "dynamic_pet",
}

VALID_MOVEMENT_ACTIONS = {
    "TURN_LEFT",
    "TURN_RIGHT",
    "APPROACH_LEFT",
    "APPROACH_RIGHT",
    "MOVE_FORWARD",
    "BACK_UP_SLIGHTLY",
    "FIRE_STANDOFF_HOLD",
    "DRAG_BLANKET_READY",
    "IGNORE_SAFE_FLAME",
    "MONITOR_SMOKE",
    "INSPECT_SMOKE_LEFT",
    "INSPECT_SMOKE_RIGHT",
    "HOLD_PERSON_NEARBY",
    "AVOID_LEFT",
    "AVOID_RIGHT",
    "ESTOP_HALT",
    "PATROL_CLEAR",
}


class _MockFastAPIApp:
    """Minimal FastAPI decorator stub so `@ui.app.get(...)` / `.post(...)` register cleanly."""

    def __init__(self) -> None:
        self.routes: dict[tuple[str, str], Any] = {}

    def add_middleware(self, *args: Any, **kwargs: Any) -> None:
        return None

    def middleware(self, *args: Any, **kwargs: Any):
        def _dec(fn: Any) -> Any:
            return fn
        return _dec

    def get(self, path: str, **_: Any):
        def _dec(fn: Any) -> Any:
            self.routes[("GET", path)] = fn
            return fn

        return _dec

    def post(self, path: str, **_: Any):
        def _dec(fn: Any) -> Any:
            self.routes[("POST", path)] = fn
            return fn

        return _dec

    def websocket(self, path: str, **_: Any):
        def _dec(fn: Any) -> Any:
            self.routes[("WS", path)] = fn
            return fn

        return _dec


class _MockWebUI:
    """Clean mock of `arduino.app_bricks.web_ui.WebUI`."""

    instances: list["_MockWebUI"] = []

    def __init__(self, port: int = 7000, **_: Any) -> None:
        self.port = port
        self.app = _MockFastAPIApp()
        self.sent_messages: list[tuple[str, Any, Any]] = []
        self.connect_callbacks: list[Any] = []
        self.__class__.instances.append(self)

    def send_message(self, event: str, payload: Any, sid: Any = None) -> None:
        self.sent_messages.append((event, payload, sid))

    def on_connect(self, callback: Any) -> None:
        self.connect_callbacks.append(callback)


class _MockApp:
    """Clean mock of `arduino.app_utils.App`."""

    run_called = False

    @classmethod
    def run(cls) -> None:
        cls.run_called = True


class _MockBridge:
    """Clean mock of `arduino.app_utils.Bridge` capturing STM32 calls."""

    calls: list[tuple[str, tuple[Any, ...]]] = []
    hardware_estop: bool = False

    @classmethod
    def reset(cls) -> None:
        cls.calls.clear()
        cls.hardware_estop = False

    @classmethod
    def call(cls, fn: str, *args: Any) -> Any:
        cls.calls.append((fn, args))
        if fn == "get_estop":
            return cls.hardware_estop
        if fn in ("get_battery_mv", "get_distance_cm"):
            return -1
        return True


def _install_arduino_mocks() -> None:
    """Register fake `arduino.*` (and minimal `fastapi` fallback if absent) in `sys.modules`."""
    if importlib.util.find_spec("fastapi") is None and "fastapi" not in sys.modules:
        fastapi_mod = types.ModuleType("fastapi")
        fastapi_mw_mod = types.ModuleType("fastapi.middleware")
        fastapi_gzip_mod = types.ModuleType("fastapi.middleware.gzip")
        fastapi_resp_mod = types.ModuleType("fastapi.responses")

        class _HTTPException(Exception):
            def __init__(self, status_code: int = 400, detail: Any = None) -> None:
                super().__init__(detail)
                self.status_code = status_code
                self.detail = detail

        class _Response:
            def __init__(self, content: Any = b"", status_code: int = 200, media_type: str | None = None, headers: dict[str, str] | None = None) -> None:
                self.content = content
                self.status_code = status_code
                self.media_type = media_type
                self.headers = dict(headers or {})

        class _JSONResponse(_Response):
            pass

        class _StreamingResponse(_Response):
            pass

        fastapi_mod.File = lambda *a, **kw: None  # type: ignore[attr-defined]
        fastapi_mod.HTTPException = _HTTPException  # type: ignore[attr-defined]
        fastapi_mod.Request = object  # type: ignore[attr-defined]
        fastapi_mod.UploadFile = object  # type: ignore[attr-defined]
        fastapi_mod.WebSocket = object  # type: ignore[attr-defined]
        fastapi_mod.WebSocketDisconnect = type("WebSocketDisconnect", (Exception,), {})  # type: ignore[attr-defined]
        fastapi_gzip_mod.GZipMiddleware = object  # type: ignore[attr-defined]
        fastapi_resp_mod.JSONResponse = _JSONResponse  # type: ignore[attr-defined]
        fastapi_resp_mod.Response = _Response  # type: ignore[attr-defined]
        fastapi_resp_mod.StreamingResponse = _StreamingResponse  # type: ignore[attr-defined]

        sys.modules["fastapi"] = fastapi_mod
        sys.modules["fastapi.middleware"] = fastapi_mw_mod
        sys.modules["fastapi.middleware.gzip"] = fastapi_gzip_mod
        sys.modules["fastapi.responses"] = fastapi_resp_mod

    arduino_pkg = types.ModuleType("arduino")
    arduino_pkg.__path__ = []  # type: ignore[attr-defined]

    app_bricks_pkg = types.ModuleType("arduino.app_bricks")
    app_bricks_pkg.__path__ = []  # type: ignore[attr-defined]

    web_ui_mod = types.ModuleType("arduino.app_bricks.web_ui")
    web_ui_mod.WebUI = _MockWebUI  # type: ignore[attr-defined]

    app_utils_mod = types.ModuleType("arduino.app_utils")
    app_utils_mod.App = _MockApp  # type: ignore[attr-defined]
    app_utils_mod.Bridge = _MockBridge  # type: ignore[attr-defined]

    arduino_pkg.app_bricks = app_bricks_pkg  # type: ignore[attr-defined]
    arduino_pkg.app_utils = app_utils_mod  # type: ignore[attr-defined]
    app_bricks_pkg.web_ui = web_ui_mod  # type: ignore[attr-defined]

    sys.modules["arduino"] = arduino_pkg
    sys.modules["arduino.app_bricks"] = app_bricks_pkg
    sys.modules["arduino.app_bricks.web_ui"] = web_ui_mod
    sys.modules["arduino.app_utils"] = app_utils_mod


def _load_unoq_main_module() -> types.ModuleType:
    """Import `uno_q_fire_app/python/main.py` with Arduino mocks active."""
    mod_name = "pyrobot_unoq_main_under_test"
    if mod_name in sys.modules:
        return sys.modules[mod_name]

    _install_arduino_mocks()
    spec = importlib.util.spec_from_file_location(mod_name, MAIN_PY_PATH)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Could not create module spec for {MAIN_PY_PATH}")
    mod = importlib.util.module_from_spec(spec)
    sys.modules[mod_name] = mod
    spec.loader.exec_module(mod)
    return mod


def _load_bridge_module() -> types.ModuleType:
    """Import `pyrobot_unoq_bridge.py` directly."""
    mod_name = "pyrobot_unoq_bridge_under_test"
    if mod_name in sys.modules:
        return sys.modules[mod_name]

    spec = importlib.util.spec_from_file_location(mod_name, BRIDGE_PY_PATH)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Could not create module spec for {BRIDGE_PY_PATH}")
    mod = importlib.util.module_from_spec(spec)
    sys.modules[mod_name] = mod
    spec.loader.exec_module(mod)
    return mod


unoq_main = _load_unoq_main_module()
bridge_mod = _load_bridge_module()


def _make_det(
    label: str,
    bbox_xyxy: list[float],
    confidence: float = 0.85,
    frame_w: int = 640,
    frame_h: int = 480,
    class_id: int = 0,
) -> dict[str, Any]:
    x1, y1, x2, y2 = [float(v) for v in bbox_xyxy]
    area_ratio = ((x2 - x1) * (y2 - y1)) / max(1.0, float(frame_w * frame_h))
    return {
        "class_id": class_id,
        "label": label,
        "confidence": float(confidence),
        "bbox_xyxy": [round(x1, 1), round(y1, 1), round(x2, 1), round(y2, 1)],
        "center_xy": [round((x1 + x2) / 2.0, 1), round((y1 + y2) / 2.0, 1)],
        "area_ratio": round(area_ratio, 4),
    }


def _make_synthetic_test_image(w: int = 640, h: int = 480) -> np.ndarray:
    """Create a deterministic BGR synthetic scene (countertop + warm glow)."""
    img = np.full((h, w, 3), (28, 24, 22), dtype=np.uint8)
    cv2.rectangle(img, (0, int(h * 0.65)), (w, h), (45, 50, 58), -1)
    cv2.circle(img, (w // 2, int(h * 0.45)), 48, (30, 120, 245), -1)
    cv2.circle(img, (w // 2, int(h * 0.45)), 24, (120, 220, 255), -1)
    return img


class TestArduinoMockAndModuleImport(unittest.TestCase):
    """Verify clean mocking of Arduino App Lab modules and exported API routes."""

    def test_module_imports_and_registers_routes(self) -> None:
        self.assertTrue(_MockApp.run_called)
        self.assertTrue(hasattr(unoq_main, "OnnxYoloDetector"))
        self.assertTrue(hasattr(unoq_main, "PyroBotVisionRuntime"))
        self.assertTrue(len(_MockWebUI.instances) >= 1)

        ui = _MockWebUI.instances[0]
        expected_routes = {
            ("GET", "/api/status"),
            ("GET", "/api/move"),
            ("GET", "/api/models"),
            ("POST", "/api/model"),
            ("POST", "/api/models/upload"),
            ("POST", "/api/frame"),
            ("GET", "/api/snapshot.jpg"),
            ("GET", "/api/stream.mjpg"),
            ("POST", "/api/estop"),
            ("POST", "/api/clear_estop"),
            ("POST", "/api/config"),
        }
        self.assertTrue(expected_routes.issubset(set(ui.app.routes.keys())))
        # Passive AEGIS-DRAG blanket mode: ZERO servo-arm routes
        self.assertNotIn(("POST", "/api/deploy_blanket"), ui.app.routes)
        self.assertNotIn(("POST", "/api/reload_blanket"), ui.app.routes)
        self.assertFalse(hasattr(unoq_main.Stm32BridgeDriver, "set_arm"))
        self.assertFalse(hasattr(unoq_main, "open_pos"))
        self.assertFalse(hasattr(unoq_main, "blocked"))
        self.assertFalse(hasattr(unoq_main, "_apply_freenove_antistall"))


class TestLocalOnnxModels(unittest.TestCase):
    """Verify real local ONNX loading & CPU inference across all 3 PyroBot models."""

    def _assert_detection_schema(self, dets: list[dict[str, Any]], valid_labels: set[str], w: int, h: int) -> None:
        for d in dets:
            self.assertIn("class_id", d)
            self.assertIn("label", d)
            self.assertIn("confidence", d)
            self.assertIn("bbox_xyxy", d)
            self.assertIn("center_xy", d)
            self.assertIn("area_ratio", d)
            self.assertIn(d["label"], valid_labels)
            self.assertGreaterEqual(d["confidence"], 0.0)
            self.assertLessEqual(d["confidence"], 1.0)
            x1, y1, x2, y2 = d["bbox_xyxy"]
            self.assertGreaterEqual(x1, 0.0)
            self.assertGreaterEqual(y1, 0.0)
            self.assertLessEqual(x2, float(w))
            self.assertLessEqual(y2, float(h))
            self.assertGreaterEqual(x2, x1)
            self.assertGreaterEqual(y2, y1)

    @unittest.skipUnless(YOLO11S_FIRE_ONNX.is_file(), f"Optional local model not present: {YOLO11S_FIRE_ONNX}")
    def test_yolo11s_fire_onnx_load_and_inference(self) -> None:
        det = unoq_main.OnnxYoloDetector(YOLO11S_FIRE_ONNX, unoq_main.FIRE_DEFAULT_NAMES)

        self.assertEqual(det.backend, "onnxruntime")
        self.assertEqual(det.imgsz, 512)
        self.assertEqual(det.names, EXPECTED_FIRE_CLASSES)

        frame = _make_synthetic_test_image(640, 480)
        dets, ms = det.detect(frame, conf_th=0.20)
        self.assertIsInstance(dets, list)
        self.assertGreater(ms, 0.0)
        self._assert_detection_schema(dets, set(EXPECTED_FIRE_CLASSES.values()), 640, 480)

    @unittest.skipUnless(YOLO11M_FIRE_V5_ONNX.is_file(), f"Optional local model not present: {YOLO11M_FIRE_V5_ONNX}")
    def test_yolo11m_fire_v5_onnx_load_and_inference(self) -> None:
        det = unoq_main.OnnxYoloDetector(YOLO11M_FIRE_V5_ONNX, unoq_main.FIRE_DEFAULT_NAMES)

        self.assertEqual(det.backend, "onnxruntime")
        self.assertEqual(det.imgsz, 640)
        self.assertEqual(det.names, EXPECTED_FIRE_CLASSES)

        frame = _make_synthetic_test_image(640, 480)
        dets, ms = det.detect(frame, conf_th=0.20)
        self.assertIsInstance(dets, list)
        self.assertGreater(ms, 0.0)
        self._assert_detection_schema(dets, set(EXPECTED_FIRE_CLASSES.values()), 640, 480)

    @unittest.skipUnless(YOLO11S_OBSTACLES_ONNX.is_file(), f"Optional local model not present: {YOLO11S_OBSTACLES_ONNX}")
    def test_yolo11s_obstacles_onnx_load_and_inference(self) -> None:
        det = unoq_main.OnnxYoloDetector(YOLO11S_OBSTACLES_ONNX, unoq_main.OBSTACLE_DEFAULT_NAMES)

        self.assertEqual(det.backend, "onnxruntime")
        self.assertEqual(det.imgsz, 640)
        self.assertEqual(det.names, EXPECTED_OBSTACLE_CLASSES)

        frame = _make_synthetic_test_image(640, 480)
        dets, ms = det.detect(frame, conf_th=0.40)
        self.assertIsInstance(dets, list)
        self.assertGreater(ms, 0.0)
        self._assert_detection_schema(dets, set(EXPECTED_OBSTACLE_CLASSES.values()), 640, 480)

    def test_yolo26_end2end_output_parsing(self) -> None:
        """Verify end2end [1, N, 6] YOLO26 ONNX output parses [x1, y1, x2, y2, score, class_id]."""
        det = object.__new__(unoq_main.OnnxYoloDetector)
        det.path = Path("stub_yolo26_end2end.onnx")
        det.name = det.path.name
        det.backend = "onnxruntime"
        det.imgsz = 416
        det.end2end = True
        det.names = {0: "smoke", 1: "fire"}
        det.input_name = "images"
        det.cv_net = None
        det._lock = unoq_main.threading.Lock()

        fake_out = np.zeros((1, 4, 6), dtype=np.float32)
        fake_out[0, 0] = [100.0, 120.0, 260.0, 280.0, 0.87, 1.0]
        fake_out[0, 1] = [10.0, 10.0, 60.0, 60.0, 0.20, 0.0]

        class _FakeSess:
            def run(self, _outs, _feed):
                return [fake_out]

        det.session = _FakeSess()
        frame = np.zeros((480, 640, 3), dtype=np.uint8)
        dets, ms = det.detect(frame, conf_th=0.50)
        self.assertEqual(len(dets), 1)
        self.assertEqual(dets[0]["label"], "fire")
        self.assertAlmostEqual(dets[0]["confidence"], 0.87, places=2)
        self.assertGreaterEqual(ms, 0.0)

    def test_missing_model_raises_file_not_found(self) -> None:
        with self.assertRaises(FileNotFoundError):
            unoq_main.OnnxYoloDetector(Path(r"D:\does_not_exist_pyrobot.onnx"), unoq_main.FIRE_DEFAULT_NAMES)


class TestNavigationAndMovementPlanner(unittest.TestCase):
    """Exhaustive tests of `PyroBotVisionRuntime._compute_navigation` across all 11+ cases."""

    W = 640
    H = 480

    def setUp(self) -> None:
        _MockBridge.reset()
        self.rt = unoq_main.PyroBotVisionRuntime(start_threads=False)
        self.rt.fire_detector = object()
        self.rt.manual_stop = False
        self.rt.motors_armed = True
        self.rt.speed_limit = 0.65

    def tearDown(self) -> None:
        self.rt.stop()

    def test_00_awaiting_model_when_no_fire_detector_loaded(self) -> None:
        self.rt.fire_detector = None
        nav = self.rt._compute_navigation([], [], self.W, self.H)
        self.assertEqual(nav["action"], "AWAITING_MODEL")
        self.assertEqual(nav["motor_left_pct"], 0)
        self.assertEqual(nav["motor_right_pct"], 0)
        self.assertFalse(nav["ready_to_deploy"])

    def test_00b_unified_single_model_label_categorization(self) -> None:
        self.assertEqual(unoq_main._categorize_unified_label("pan_fire"), ("fire", "dangerous_fire"))
        self.assertEqual(unoq_main._categorize_unified_label("birthday_candle"), ("fire", "safe_candle_or_flame"))
        self.assertEqual(unoq_main._categorize_unified_label("kitchen_smoke"), ("fire", "smoke"))
        self.assertEqual(unoq_main._categorize_unified_label("human"), ("obstacle", "person"))
        self.assertEqual(unoq_main._categorize_unified_label("chef"), ("obstacle", "person"))
        self.assertEqual(unoq_main._categorize_unified_label("chair_obstacle"), ("obstacle", "furniture_obstacle"))

    def test_01_dangerous_fire_far_left_turns_left(self) -> None:
        # cx = 100 -> dx_norm = -0.6875 (< -0.22) -> timed opposing tank-pivot pulse (prevents 180° overshoot)
        fire = [_make_det("dangerous_fire", [60, 180, 140, 260], confidence=0.88)]
        nav = self.rt._compute_navigation(fire, [], self.W, self.H)

        self.assertEqual(nav["action"], "TURN_LEFT")
        self.assertEqual(nav["steer"], -1.0)
        self.assertLessEqual(nav["motor_left_pct"], -92)
        self.assertGreaterEqual(nav["motor_right_pct"], 92)
        self.assertEqual(nav["motor_left_pct"], -nav["motor_right_pct"])
        self.assertGreater(nav["turn_pulse_s"], 0.05)
        self.assertLessEqual(nav["turn_pulse_s"], 0.20)
        self.assertTrue(nav["is_dangerous_fire"])
        self.assertFalse(nav["ready_to_deploy"])
        self.assertTrue(nav["person_clear"])

    def test_02_dangerous_fire_far_right_turns_right(self) -> None:
        # cx = 540 -> dx_norm = +0.6875 (> +0.22) -> timed opposing tank-pivot pulse (prevents 180° overshoot)
        fire = [_make_det("dangerous_fire", [500, 180, 580, 260], confidence=0.86)]
        nav = self.rt._compute_navigation(fire, [], self.W, self.H)

        self.assertEqual(nav["action"], "TURN_RIGHT")
        self.assertEqual(nav["steer"], 1.0)
        self.assertGreaterEqual(nav["motor_left_pct"], 92)
        self.assertLessEqual(nav["motor_right_pct"], -92)
        self.assertEqual(nav["motor_left_pct"], -nav["motor_right_pct"])
        self.assertGreater(nav["turn_pulse_s"], 0.05)
        self.assertLessEqual(nav["turn_pulse_s"], 0.20)
        self.assertTrue(nav["is_dangerous_fire"])
        self.assertFalse(nav["ready_to_deploy"])

    def test_03_dangerous_fire_slightly_right_and_far_drives_dead_straight(self) -> None:
        # cx = 352 -> dx_norm = +0.10 (within ±0.14 dead-straight symmetric pursuit band); far -> > 0.25 ft
        fire = [_make_det("dangerous_fire", [312, 170, 392, 250], confidence=0.84)]
        nav = self.rt._compute_navigation(fire, [], self.W, self.H)

        self.assertEqual(nav["action"], "MOVE_FORWARD")
        self.assertEqual(nav["throttle"], 1.0)
        self.assertEqual(nav["steer"], 0.0)
        self.assertEqual(nav["motor_left_pct"], 100)
        self.assertEqual(nav["motor_right_pct"], 100)
        self.assertGreater(nav["standoff_cm"], unoq_main.DEPLOY_MAX_CM)
        self.assertTrue(nav["is_dangerous_fire"])
        self.assertFalse(nav["ready_to_deploy"])

    def test_03b_dangerous_fire_slightly_left_and_far_drives_dead_straight(self) -> None:
        # cx = 288 -> dx_norm = -0.10 (within ±0.14 dead-straight symmetric pursuit band)
        fire = [_make_det("dangerous_fire", [248, 170, 328, 250], confidence=0.84)]
        nav = self.rt._compute_navigation(fire, [], self.W, self.H)

        self.assertEqual(nav["action"], "MOVE_FORWARD")
        self.assertEqual(nav["throttle"], 1.0)
        self.assertEqual(nav["steer"], 0.0)
        self.assertEqual(nav["motor_left_pct"], 100)
        self.assertEqual(nav["motor_right_pct"], 100)
        self.assertFalse(nav["ready_to_deploy"])

    def test_04_dangerous_fire_centered_and_far_moves_forward(self) -> None:
        # cx = 320 -> dx_norm = 0.0; bw=80, y2=260 -> far (> 16 cm) -> FULL 100% MAX SPEED!
        fire = [_make_det("dangerous_fire", [280, 180, 360, 260], confidence=0.91)]
        nav = self.rt._compute_navigation(fire, [], self.W, self.H)

        self.assertEqual(nav["action"], "MOVE_FORWARD")
        self.assertEqual(nav["throttle"], 1.0)
        self.assertEqual(nav["motor_left_pct"], 100)
        self.assertEqual(nav["motor_right_pct"], 100)
        self.assertGreater(nav["standoff_cm"], unoq_main.DEPLOY_MAX_CM)
        self.assertTrue(nav["is_dangerous_fire"])
        self.assertFalse(nav["ready_to_deploy"])

    def test_05_dangerous_fire_centered_optimal_standoff_holds_passive_drag(self) -> None:
        # cx = 320, bw = 524, y2 = 460 -> standoff ~8.22 cm (exact 0.25 ft from car nose -> yellow blanket on fire!)
        fire = [_make_det("dangerous_fire", [38, 40, 602, 460], confidence=0.93)]
        nav = self.rt._compute_navigation(fire, [], self.W, self.H)

        self.assertEqual(nav["action"], "FIRE_STANDOFF_HOLD")
        self.assertTrue(nav["passive_drag_mode"])
        self.assertTrue(nav["standoff_locked"])
        self.assertFalse(nav["ready_to_deploy"])
        self.assertEqual(nav["motor_left_pct"], 0)
        self.assertEqual(nav["motor_right_pct"], 0)
        self.assertEqual(nav["throttle"], 0.0)
        self.assertEqual(nav["steer"], 0.0)
        self.assertGreaterEqual(nav["standoff_cm"], unoq_main.DEPLOY_MIN_CM)
        self.assertLessEqual(nav["standoff_cm"], unoq_main.DEPLOY_MAX_CM)
        self.assertEqual(nav["alert_code"], unoq_main.ALERT_STANDOFF_HOLD)
        self.assertNotIn("arm_angle_deg", nav)

    def test_05b_five_second_fire_confirmation_safety_hold(self) -> None:
        """Passive AEGIS-DRAG standoff honors explicit 5.0s confirmation hold, then DRAG_BLANKET_READY (zero servo)."""
        rt = unoq_main.PyroBotVisionRuntime(start_threads=False)
        self.addCleanup(rt.stop)
        rt.manual_stop = False
        rt.fire_confirm_seconds = 5.0
        rt.deploy_threshold = 0.20
        rt.obstacle_detector = None
        rt.scene_verifier = None

        class _StubFireDetector:
            name = "stub_fire.onnx"
            backend = "onnxruntime"
            imgsz = 416
            names = {0: "smoke", 1: "fire"}

            def detect(self, bgr, conf_th=0.20):
                return [
                    {
                        "class_id": 1,
                        "label": "fire",
                        "confidence": 0.92,
                        "bbox_xyxy": [38.0, 40.0, 602.0, 460.0],
                        "center_xy": [320.0, 250.0],
                        "area_ratio": 0.72,
                    }
                ], 12.0

        rt.fire_detector = _StubFireDetector()
        frame = np.zeros((480, 640, 3), dtype=np.uint8)

        # At t=0s: holds cleanly in CONFIRMING_FIRE with motors braked
        res_early = rt.process_frame(frame, source="test:5s_hold")
        self.assertEqual(res_early["navigation"]["action"], "CONFIRMING_FIRE")
        self.assertFalse(res_early["navigation"]["ready_to_deploy"])
        self.assertTrue(res_early["navigation"]["passive_drag_mode"])
        self.assertFalse(res_early["navigation"]["fire_confirm_ready"])
        self.assertEqual(res_early["navigation"]["motor_left_pct"], 0)
        self.assertEqual(res_early["navigation"]["motor_right_pct"], 0)

        # After 5.2s of continuous confirmed fire -> DRAG_BLANKET_READY with motors braked and ZERO servo calls
        rt._fire_confirmed_since = unoq_main.time.monotonic() - 5.2
        res_ready = rt.process_frame(frame, source="test:5s_hold")
        self.assertEqual(res_ready["navigation"]["action"], "DRAG_BLANKET_READY")
        self.assertFalse(res_ready["navigation"]["ready_to_deploy"])
        self.assertTrue(res_ready["navigation"]["passive_drag_mode"])
        self.assertTrue(res_ready["navigation"]["standoff_locked"])
        self.assertTrue(res_ready["navigation"]["fire_confirm_ready"])
        self.assertGreaterEqual(res_ready["navigation"]["fire_hold_seconds"], 5.0)
        self.assertEqual(res_ready["navigation"]["motor_left_pct"], 0)
        self.assertEqual(res_ready["navigation"]["motor_right_pct"], 0)
        self.assertNotIn("set_arm", [fn for fn, _ in _MockBridge.calls])

    def test_05c_missed_frame_cache_never_doubles_coordinates(self) -> None:
        """Cached fire detections on half-res frames must never double bbox coords on consecutive misses."""
        rt = unoq_main.PyroBotVisionRuntime(start_threads=False)
        self.addCleanup(rt.stop)
        rt.obstacle_detector = None
        rt.scene_verifier = None
        rt.frame_size = [1280, 720]

        call_num = [0]

        class _FlickerFireDetector:
            name = "flicker.onnx"
            backend = "onnxruntime"
            imgsz = 416
            names = {0: "smoke", 1: "fire"}

            def detect(self, bgr, conf_th=0.50):
                call_num[0] += 1
                if call_num[0] == 1:
                    # Centered fire box on 640x360 half-res -> scales to [540..740, 200..400] on 1280x720
                    return [{
                        "class_id": 1,
                        "label": "fire",
                        "confidence": 0.90,
                        "bbox_xyxy": [270.0, 100.0, 370.0, 200.0],
                        "center_xy": [320.0, 150.0],
                        "area_ratio": 0.04,
                    }], 8.0
                return [], 8.0

        rt.fire_detector = _FlickerFireDetector()
        half_bgr = np.zeros((360, 640, 3), dtype=np.uint8)
        r1 = rt._run_ai_on_frame(half_bgr, "test:flicker")
        r2 = rt._run_ai_on_frame(half_bgr, "test:flicker")
        r3 = rt._run_ai_on_frame(half_bgr, "test:flicker")
        self.assertEqual(r1["fire_detections"][0]["bbox_xyxy"], [540.0, 200.0, 740.0, 400.0])
        self.assertEqual(r2["fire_detections"][0]["bbox_xyxy"], [540.0, 200.0, 740.0, 400.0])
        self.assertEqual(r3["fire_detections"][0]["bbox_xyxy"], [540.0, 200.0, 740.0, 400.0])

    def test_06_dangerous_fire_too_close_backs_up_slightly(self) -> None:
        # Verify the `< 7.6 cm` (DEPLOY_MIN_CM) navigation branch directly.
        fire = [_make_det("dangerous_fire", [40, 40, 600, 475], confidence=0.95)]
        with mock.patch.object(unoq_main, "_estimate_fire_standoff_cm", return_value=6.2):
            nav = self.rt._compute_navigation(fire, [], self.W, self.H)

        self.assertEqual(nav["action"], "BACK_UP_SLIGHTLY")
        self.assertLess(nav["throttle"], 0.0)
        self.assertLess(nav["motor_left_pct"], 0)
        self.assertLess(nav["motor_right_pct"], 0)
        self.assertFalse(nav["ready_to_deploy"])
        self.assertTrue(nav["is_dangerous_fire"])

    def test_06b_standoff_estimator_reaches_under_min_cm_on_landscape(self) -> None:
        # Both portrait and 640x480/1280x720 landscape frames cleanly reach < DEPLOY_MIN_CM (7.6 cm) for very close flames.
        portrait_fire = [_make_det("dangerous_fire", [10, 10, 390, 635], confidence=0.95, frame_w=400, frame_h=640)]
        nav_portrait = self.rt._compute_navigation(portrait_fire, [], 400, 640)
        self.assertEqual(nav_portrait["action"], "BACK_UP_SLIGHTLY")
        self.assertLess(nav_portrait["standoff_cm"], unoq_main.DEPLOY_MIN_CM)

        min_landscape_cm = unoq_main._estimate_fire_standoff_cm([0.0, 0.0, 640.0, 480.0], 640, 480)
        self.assertLess(min_landscape_cm, unoq_main.DEPLOY_MIN_CM)
        min_hd_cm = unoq_main._estimate_fire_standoff_cm([0.0, 0.0, 1280.0, 720.0], 1280, 720)
        self.assertLess(min_hd_cm, unoq_main.DEPLOY_MIN_CM)
        # Ultrasonic fusion accepts 2.5 cm and respects 3.0 cm clamp floor
        ultra_floor_cm = unoq_main._estimate_fire_standoff_cm([0.0, 0.0, 640.0, 480.0], 640, 480, ultrasonic_cm=2.5)
        self.assertGreaterEqual(ultra_floor_cm, 3.0)
        self.assertLess(ultra_floor_cm, unoq_main.DEPLOY_MIN_CM)

    def test_07_benign_birthday_candle_ignored(self) -> None:
        candle = [_make_det("safe_candle_or_flame", [260, 200, 380, 360], confidence=0.89, class_id=1)]
        nav = self.rt._compute_navigation(candle, [], self.W, self.H)

        self.assertEqual(nav["action"], "IGNORE_SAFE_FLAME")
        self.assertFalse(nav["is_dangerous_fire"])
        self.assertFalse(nav["ready_to_deploy"])
        self.assertEqual(nav["motor_left_pct"], 0)
        self.assertEqual(nav["motor_right_pct"], 0)
        self.assertEqual(nav["alert_code"], unoq_main.ALERT_CANDLE_SAFE)

    def test_08_smoke_only_monitors_or_inspects_without_deploying(self) -> None:
        # Centered smoke -> MONITOR_SMOKE
        smoke_center = [_make_det("smoke", [260, 120, 380, 260], confidence=0.72, class_id=2)]
        nav_c = self.rt._compute_navigation(smoke_center, [], self.W, self.H)
        self.assertEqual(nav_c["action"], "MONITOR_SMOKE")
        self.assertFalse(nav_c["ready_to_deploy"])
        self.assertFalse(nav_c["is_dangerous_fire"])
        self.assertEqual(nav_c["motor_left_pct"], 0)
        self.assertEqual(nav_c["motor_right_pct"], 0)

        # Off-center high-confidence smoke -> MONITOR_SMOKE calmly (never spins randomly at 10% fire threshold)
        smoke_left = [_make_det("smoke", [40, 120, 160, 260], confidence=0.70, class_id=2)]
        nav_l = self.rt._compute_navigation(smoke_left, [], self.W, self.H)
        self.assertEqual(nav_l["action"], "MONITOR_SMOKE")
        self.assertFalse(nav_l["ready_to_deploy"])
        self.assertFalse(nav_l["is_dangerous_fire"])
        self.assertEqual(nav_l["motor_left_pct"], 0)
        self.assertEqual(nav_l["motor_right_pct"], 0)

        # Low-confidence smoke noise (< 50%) is ignored cleanly so robot doesn't jitter
        smoke_low = [_make_det("smoke", [480, 120, 600, 260], confidence=0.18, class_id=2)]
        nav_r = self.rt._compute_navigation(smoke_low, [], self.W, self.H)
        self.assertEqual(nav_r["action"], "PATROL_CLEAR")
        self.assertEqual(nav_r["motor_left_pct"], 0)
        self.assertEqual(nav_r["motor_right_pct"], 0)

    def test_09_person_in_frame_never_freezes_fire_pursuit(self) -> None:
        # Invariant: PyroBot keeps pursuing/deploying on dangerous fire even when a person is in frame!
        fire_far = [_make_det("dangerous_fire", [280, 180, 360, 260], confidence=0.94, class_id=0)]
        person = [_make_det("person", [160, 40, 480, 460], confidence=0.88, class_id=0)]
        nav = self.rt._compute_navigation(fire_far, person, self.W, self.H)

        self.assertEqual(nav["action"], "MOVE_FORWARD")
        self.assertNotEqual(nav["action"], "HOLD_PERSON_NEARBY")
        self.assertTrue(nav["person_clear"])
        self.assertTrue(nav["person_detected"])
        self.assertGreater(nav["motor_left_pct"], 0)
        self.assertEqual(nav["motor_left_pct"], nav["motor_right_pct"])
        self.assertTrue(nav["is_dangerous_fire"])

    def test_10_dangerous_fire_pursues_straight_even_with_furniture_in_frame(self) -> None:
        # Far centered dangerous fire (> 1.0 ft) + furniture obstacle -> deterministic straight pursuit
        fire = [_make_det("dangerous_fire", [280, 120, 360, 200], confidence=0.89, class_id=0)]
        obs_right = [_make_det("furniture_obstacle", [240, 280, 440, 460], confidence=0.80, class_id=1)]
        nav = self.rt._compute_navigation(fire, obs_right, self.W, self.H)
        self.assertEqual(nav["action"], "MOVE_FORWARD")
        self.assertTrue(nav["is_dangerous_fire"])
        self.assertFalse(nav["ready_to_deploy"])
        self.assertGreater(nav["motor_left_pct"], 0)
        self.assertEqual(nav["motor_left_pct"], nav["motor_right_pct"])

    def test_11_estop_active_halts_everything(self) -> None:
        self.rt.manual_stop = True
        fire = [_make_det("dangerous_fire", [140, 220, 500, 460], confidence=0.97, class_id=0)]
        nav = self.rt._compute_navigation(fire, [], self.W, self.H)

        self.assertEqual(nav["action"], "ESTOP_HALT")
        self.assertFalse(nav["ready_to_deploy"])
        self.assertEqual(nav["motor_left_pct"], 0)
        self.assertEqual(nav["motor_right_pct"], 0)
        self.assertEqual(nav["alert_code"], unoq_main.ALERT_ESTOP)

    def test_12_patrol_clear_when_no_detections(self) -> None:
        nav = self.rt._compute_navigation([], [], self.W, self.H)
        self.assertEqual(nav["action"], "PATROL_CLEAR")
        self.assertFalse(nav["is_dangerous_fire"])
        self.assertFalse(nav["ready_to_deploy"])
        self.assertEqual(nav["motor_left_pct"], 0)
        self.assertEqual(nav["motor_right_pct"], 0)


class TestRealPanFirePhotoEndToEnd(unittest.TestCase):
    """Run real ONNX fire models + full PyroBotVisionRuntime pipeline on `pan-fire.jpg`."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.pan_img = cv2.imread(str(PAN_FIRE_JPG)) if PAN_FIRE_JPG.is_file() else None

    def setUp(self) -> None:
        _MockBridge.reset()

    @unittest.skipUnless(
        PAN_FIRE_JPG.is_file() and YOLO11S_FIRE_ONNX.is_file() and YOLO11S_OBSTACLES_ONNX.is_file(),
        "Real fire photo or optional local YOLO11s ONNX models not present",
    )
    def test_yolo11s_fire_on_real_pan_fire_photo(self) -> None:
        self.assertIsNotNone(self.pan_img, f"Failed to decode {PAN_FIRE_JPG}")
        rt = unoq_main.PyroBotVisionRuntime(start_threads=False)
        self.addCleanup(rt.stop)
        rt._annotated_clients = 1
        rt.fire_detector = unoq_main.OnnxYoloDetector(YOLO11S_FIRE_ONNX, unoq_main.FIRE_DEFAULT_NAMES)
        rt.obstacle_detector = unoq_main.OnnxYoloDetector(YOLO11S_OBSTACLES_ONNX, unoq_main.OBSTACLE_DEFAULT_NAMES)

        res = rt.process_frame(self.pan_img, source="test:pan-fire.jpg")

        self.assertTrue(res["ok"])
        fire_dets = res["fire_detections"]
        self.assertGreater(len(fire_dets), 0, "yolo11s_fire.onnx should detect fire on pan-fire.jpg")
        self.assertEqual(fire_dets[0]["label"], "dangerous_fire")
        self.assertGreaterEqual(fire_dets[0]["confidence"], unoq_main.DEFAULT_CONFIDENCE)

        nav = res["navigation"]
        self.assertIn(nav["action"], VALID_MOVEMENT_ACTIONS | {"CONFIRMING_FIRE"})
        self.assertTrue(nav["is_dangerous_fire"])
        self.assertNotIn(nav["action"], {"PATROL_CLEAR", "WAITING_FOR_CAMERA", "IGNORE_SAFE_FLAME"})
        self.assertGreaterEqual(nav["motor_left_pct"], -100)
        self.assertLessEqual(nav["motor_left_pct"], 100)
        self.assertGreaterEqual(nav["motor_right_pct"], -100)
        self.assertLessEqual(nav["motor_right_pct"], 100)

        ev = res["event"]
        self.assertIsNotNone(ev)
        self.assertEqual(ev["type"], "fire")
        self.assertTrue(ev["is_dangerous"])
        self.assertTrue(ev["no_water_suppression"])
        self.assertTrue(ev["manual_estop_override"])

        # Annotated JPEG should be encoded and non-empty when _annotated_clients > 0
        self.assertIsNotNone(rt.latest_annotated_jpg)
        self.assertGreater(len(rt.latest_annotated_jpg), 1000)

        # STM32 Bridge should have received alert command
        called_fns = [fn for fn, _ in _MockBridge.calls]
        self.assertIn("set_alert", called_fns)

    @unittest.skipUnless(
        PAN_FIRE_JPG.is_file() and bridge_mod.DEFAULT_FIRE_MODEL.is_file(),
        "Real fire photo or Atharv YOLO26n ONNX model not present",
    )
    def test_yolo26n_fire_spotter_on_real_pan_fire_photo_end_to_end(self) -> None:
        self.assertIsNotNone(self.pan_img, f"Failed to decode {PAN_FIRE_JPG}")
        rt = unoq_main.PyroBotVisionRuntime(start_threads=False)
        self.addCleanup(rt.stop)
        rt._annotated_clients = 1
        rt.fire_detector = unoq_main.OnnxYoloDetector(bridge_mod.DEFAULT_FIRE_MODEL, unoq_main.UNIFIED_DEFAULT_NAMES)

        res = rt.process_frame(self.pan_img, source="test:pan-fire.jpg")
        self.assertTrue(res["ok"])
        fire_dets = res["fire_detections"]
        self.assertGreater(len(fire_dets), 0)
        self.assertEqual(fire_dets[0]["label"], "dangerous_fire")
        self.assertGreaterEqual(fire_dets[0]["confidence"], unoq_main.DEFAULT_CONFIDENCE)
        self.assertIn("distance_cm", fire_dets[0])
        self.assertIn("distance_ft", fire_dets[0])

        nav = res["navigation"]
        self.assertIn(nav["action"], VALID_MOVEMENT_ACTIONS | {"CONFIRMING_FIRE"})
        self.assertTrue(nav["is_dangerous_fire"])
        self.assertTrue(nav["passive_drag_mode"])
        self.assertEqual(nav["target_standoff_cm"], 7.62)

        self.assertIsNotNone(rt.latest_annotated_jpg)
        self.assertGreater(len(rt.latest_annotated_jpg), 1000)

    @unittest.skipUnless(
        PAN_FIRE_JPG.is_file() and YOLO11M_FIRE_V5_ONNX.is_file(),
        "Real fire photo or optional local YOLO11m ONNX model not present",
    )
    def test_yolo11m_fire_v5_on_real_pan_fire_photo(self) -> None:
        self.assertIsNotNone(self.pan_img, f"Failed to decode {PAN_FIRE_JPG}")
        rt = unoq_main.PyroBotVisionRuntime(start_threads=False)
        self.addCleanup(rt.stop)
        rt._annotated_clients = 1
        rt.fire_detector = unoq_main.OnnxYoloDetector(YOLO11M_FIRE_V5_ONNX, unoq_main.FIRE_DEFAULT_NAMES)

        res = rt.process_frame(self.pan_img, source="test:pan-fire.jpg")

        self.assertTrue(res["ok"])
        fire_dets = res["fire_detections"]
        self.assertGreater(len(fire_dets), 0, "yolo11m_fire_v5.onnx should detect a fire/flame class on pan-fire.jpg")
        self.assertIn(fire_dets[0]["label"], {"dangerous_fire", "safe_candle_or_flame"})
        self.assertGreaterEqual(fire_dets[0]["confidence"], unoq_main.DEFAULT_CONFIDENCE)

        nav = res["navigation"]
        self.assertIn(nav["action"], VALID_MOVEMENT_ACTIONS | {"CONFIRMING_FIRE"})
        self.assertNotIn(nav["action"], {"PATROL_CLEAR", "WAITING_FOR_CAMERA"})

        ev = res["event"]
        self.assertIsNotNone(ev)
        self.assertEqual(ev["type"], "fire")
        self.assertTrue(ev["no_water_suppression"])
        self.assertIsNotNone(rt.latest_annotated_jpg)
        self.assertGreater(len(rt.latest_annotated_jpg), 1000)

    def test_process_frame_respects_estop_and_unarmed_motors(self) -> None:
        rt = unoq_main.PyroBotVisionRuntime(start_threads=False)
        self.addCleanup(rt.stop)
        rt.fire_detector = None
        rt.obstacle_detector = None

        frame = _make_synthetic_test_image(640, 480)
        rt.manual_stop = True
        res = rt.process_frame(frame, source="test:estop")
        self.assertEqual(res["navigation"]["action"], "ESTOP_HALT")
        self.assertIn("trigger_estop", [fn for fn, _ in _MockBridge.calls])

        # Clear E-STOP, disarm motors, verify 0/0 sent
        _MockBridge.reset()
        rt.manual_stop = False
        rt.motors_armed = False
        res2 = rt.process_frame(frame, source="test:disarmed")
        self.assertEqual(res2["navigation"]["action"], "AWAITING_MODEL")
        drive_calls = [args for fn, args in _MockBridge.calls if fn == "set_drive"]
        self.assertTrue(any(args == (0, 0) for args in drive_calls))

        snap = rt.status_snapshot()
        self.assertEqual(snap["board"], "Qualcomm Arduino UNO Q")
        self.assertEqual(snap["config"]["conf_threshold"], 0.10)
        self.assertEqual(snap["config"]["deploy_threshold"], 0.10)
        self.assertTrue(snap["safety"]["passive_drag_mode"])
        self.assertNotIn("arm_angle_deg", snap["safety"])
        self.assertNotIn("blanket_loaded", snap["safety"])
        self.assertIsNone(snap["inference_ms"]["verifier"])
        self.assertIn("navigation", snap)
        self.assertIn("safety", snap)
        self.assertIn("config", snap)


class TestUnoQBridgeUtilities(unittest.TestCase):
    """Verify helper logic in `pyrobot_unoq_bridge.py` without touching hardware."""

    def test_default_atharv_model_paths_exist(self) -> None:
        self.assertTrue(bridge_mod.DEFAULT_FIRE_MODEL.is_file())
        self.assertEqual(bridge_mod.DEFAULT_FIRE_MODEL.name, "PyroBot-Fire-Spotter-YOLO26n.onnx")

    @unittest.skipUnless(
        PAN_FIRE_JPG.is_file() and bridge_mod.DEFAULT_FIRE_MODEL.is_file(),
        "Real fire photo or Atharv YOLO26n ONNX model not present",
    )
    def test_atharv_yolo26n_fire_spotter_on_pan_fire_and_clear(self) -> None:
        det = unoq_main.OnnxYoloDetector(bridge_mod.DEFAULT_FIRE_MODEL, unoq_main.UNIFIED_DEFAULT_NAMES, threads=4)
        self.assertEqual(det.imgsz, 416)
        self.assertEqual(det.names, {0: "smoke", 1: "fire"})

        img_fire = cv2.imread(str(PAN_FIRE_JPG))
        self.assertIsNotNone(img_fire)
        dets, ms = det.detect(img_fire, conf_th=0.50)
        self.assertGreater(len(dets), 0)
        self.assertTrue(any(d["label"] == "fire" and d["confidence"] >= 0.50 for d in dets), f"Expected high-conf fire: {dets}")
        self.assertGreater(ms, 0.0)

        clear_path = REPO_ROOT / "WEB APP (PRANAV)" / "public" / "images" / "demo-app.jpg"
        if clear_path.is_file():
            clear_img = cv2.imread(str(clear_path))
            self.assertIsNotNone(clear_img, f"Failed to decode {clear_path}")
            clear_dets, _ = det.detect(clear_img, conf_th=0.50)
            self.assertFalse(any(d["label"] == "fire" for d in clear_dets), f"Unexpected fire on clear image: {clear_dets}")

    @unittest.skipUnless(bridge_mod.DEFAULT_VERIFIER_MODEL.is_file(), "Optional local verifier model not present")
    def test_atharv_v5_scene_verifier_on_pan_fire_and_clear_frame(self) -> None:
        verifier = unoq_main.AtharvSceneVerifier(bridge_mod.DEFAULT_VERIFIER_MODEL, threads=2)
        img_fire = cv2.imread(str(PAN_FIRE_JPG))
        self.assertIsNotNone(img_fire)
        res_fire = verifier.classify(img_fire)
        self.assertEqual(res_fire["scene_class"], "dangerous_fire")
        self.assertGreater(res_fire["fire_present_prob"], 0.85)
        self.assertGreater(res_fire["is_dangerous_prob"], 0.80)
        self.assertIn(res_fire["fire_level"], {"small_contained", "medium", "severe"})

        clear_img_path = REPO_ROOT / "WEB APP (PRANAV)" / "public" / "images" / "demo-app.jpg"
        clear_img = cv2.imread(str(clear_img_path)) if clear_img_path.is_file() else np.full((480, 640, 3), (30, 80, 160), dtype=np.uint8)
        res_clear = verifier.classify(clear_img)
        self.assertEqual(res_clear["scene_class"], "no_fire")
        self.assertLess(res_clear["is_dangerous_prob"], 0.25)

    def test_select_webcam_prefers_logitech_usb_over_integrated(self) -> None:
        fake_cams = [(0, "Integrated Camera"), (1, "Logitech Webcam C925e")]
        with mock.patch.object(bridge_mod, "list_windows_cameras", return_value=fake_cams):
            idx, name = bridge_mod.select_webcam(None)
            self.assertEqual((idx, name), (1, "Logitech Webcam C925e"))

            idx_p, name_p = bridge_mod.select_webcam(0)
            self.assertEqual((idx_p, name_p), (0, "Integrated Camera"))

    def test_select_webcam_prefers_logitech_over_integrated_webcam(self) -> None:
        fake_cams = [(0, "Integrated Webcam"), (1, "Logitech Webcam C925e")]
        with mock.patch.object(bridge_mod, "list_windows_cameras", return_value=fake_cams):
            idx, name = bridge_mod.select_webcam(None)
            self.assertEqual((idx, name), (1, "Logitech Webcam C925e"))

    def test_ensure_uno_q_connected_parses_adb_devices(self) -> None:
        fake_proc = mock.Mock(stdout="List of devices attached\nabc123unoq\tdevice\n\n", returncode=0)
        with mock.patch.object(bridge_mod, "run_adb", return_value=fake_proc):
            self.assertEqual(bridge_mod.ensure_uno_q_connected("adb.exe"), "abc123unoq")

        empty_proc = mock.Mock(stdout="List of devices attached\n\n", returncode=0)
        with mock.patch.object(bridge_mod, "run_adb", return_value=empty_proc):
            with self.assertRaises(RuntimeError):
                bridge_mod.ensure_uno_q_connected("adb.exe")


class TestAuditBugRegressionsAndPassiveDrag(unittest.TestCase):
    """Regression suite for passive AEGIS-DRAG migration, CPU 70% cap, and audit fixes #5-#27."""

    def setUp(self) -> None:
        _MockBridge.reset()

    def test_sketch_ino_has_zero_servo_code_and_atomic_watchdog(self) -> None:
        sketch_path = SCRIPT_DIR / "uno_q_fire_app" / "sketch" / "sketch.ino"
        src = sketch_path.read_text(encoding="utf-8")
        for forbidden in (
            "Servo.h",
            "PIN_SERVO_ARM",
            "PIN_BLANKET_SERVO",
            "g_armServo",
            "g_armAngleDeg",
            "g_servoActive",
            "g_servoStartMs",
            "SERVO_HOLD_MS",
            "cutServoNow",
            "set_arm",
            "get_arm_angle",
            "open_pos",
            "blocked",
        ):
            self.assertNotIn(forbidden, src, f"Forbidden servo symbol still present in sketch.ino: {forbidden}")
        self.assertIn("noInterrupts()", src)
        self.assertIn("g_driveSeq", src)
        self.assertIn("Bridge.provide(\"set_drive\", set_drive)", src)

    def test_bug06_estop_clear_seq_prevents_stale_poll_relatch(self) -> None:
        rt = unoq_main.PyroBotVisionRuntime(start_threads=False)
        self.addCleanup(rt.stop)
        rt.manual_stop = True
        rt.ai_count = 4  # Next frame is tick #5 -> polls hardware estop
        rt.fire_detector = None
        rt.obstacle_detector = None

        def _fake_poll() -> bool:
            # Simulate api_clear_estop running while poll_hardware_estop() is in flight
            with rt._lock:
                rt._estop_clear_seq += 1
                rt.manual_stop = False
            return True

        frame = _make_synthetic_test_image(640, 480)
        with mock.patch.object(rt.stm32, "poll_hardware_estop", side_effect=_fake_poll):
            with mock.patch.object(rt.stm32, "trigger_estop") as mock_trig:
                rt.process_frame(frame, source="test:bug06")
                self.assertFalse(rt.manual_stop)
                mock_trig.assert_not_called()

    def test_bug08_models_cache_avoids_repeated_disk_glob(self) -> None:
        rt = unoq_main.PyroBotVisionRuntime(start_threads=False)
        self.addCleanup(rt.stop)
        orig_dir = unoq_main.MODELS_DIR
        glob_calls = [0]

        class _SpyModelsDir:
            def glob(self, pattern: str):
                glob_calls[0] += 1
                return orig_dir.glob(pattern)

        with mock.patch.object(unoq_main, "MODELS_DIR", _SpyModelsDir()):
            rt.invalidate_models_cache()
            rt.status_snapshot()
            rt.status_snapshot()
            rt.status_snapshot()
            self.assertEqual(glob_calls[0], 1)

    def test_bug09_frame_seq_and_raw_jpg_atomic_snapshot(self) -> None:
        rt = unoq_main.PyroBotVisionRuntime(start_threads=False)
        self.addCleanup(rt.stop)
        jpg1 = b"\xff\xd8small_jpg_1\xff\xd9"
        jpg2 = b"\xff\xd8small_jpg_2\xff\xd9"
        rt.ingest_live_jpg(jpg1, source="test:seq")
        s1, b1 = rt.get_stream_jpg(annotated=False, hq=True)
        self.assertEqual(b1, jpg1)
        rt.ingest_live_jpg(jpg2, source="test:seq")
        s2, b2 = rt.get_stream_jpg(annotated=False, hq=True)
        self.assertGreater(s2, s1)
        self.assertEqual(b2, jpg2)

    def test_bug10_swapping_fire_model_discards_stale_detections(self) -> None:
        rt = unoq_main.PyroBotVisionRuntime(start_threads=False)
        self.addCleanup(rt.stop)
        rt.obstacle_detector = None
        rt.scene_verifier = None

        class _SwappingDetector:
            name = "old_fire.onnx"
            backend = "onnxruntime"
            imgsz = 416
            names = {0: "smoke", 1: "fire"}

            def detect(self, bgr, conf_th=0.50):
                # Unload fire detector mid-inference
                with rt._lock:
                    rt.fire_detector = None
                    rt._last_fire_dets_cache = []
                return [
                    {
                        "class_id": 1,
                        "label": "fire",
                        "confidence": 0.95,
                        "bbox_xyxy": [180.0, 220.0, 460.0, 455.0],
                        "center_xy": [320.0, 337.5],
                        "area_ratio": 0.21,
                    }
                ], 10.0

        rt.fire_detector = _SwappingDetector()
        rt.latest_fire_dets = []
        rt._target_ai_lr = (0, 0)
        frame = np.zeros((480, 640, 3), dtype=np.uint8)
        rt._run_ai_on_frame(frame, "test:bug10")
        self.assertEqual(rt.latest_fire_dets, [])
        self.assertEqual(rt._target_ai_lr, (0, 0))

    def test_bug11_stale_ultrasonic_ignored_and_none_clears_cache(self) -> None:
        rt = unoq_main.PyroBotVisionRuntime(start_threads=False)
        self.addCleanup(rt.stop)
        rt.fire_detector = object()
        rt.latest_ultrasonic_cm = 15.0
        rt._ultrasonic_last_ts = time.monotonic() - 10.0  # Stale (> 2.0s)
        self.assertIsNone(rt._fresh_ultrasonic_cm())
        # Verify manual safety guard does not false-block on stale ultrasonic
        self.assertEqual(rt.apply_manual_safety_guards(50, 50), (50, 50))

        # Verify api_distance clears latest_ultrasonic_cm when read_distance_cm returns None
        orig_u_cm = unoq_main.runtime.latest_ultrasonic_cm
        orig_u_ts = unoq_main.runtime._ultrasonic_last_ts
        self.addCleanup(setattr, unoq_main.runtime, "latest_ultrasonic_cm", orig_u_cm)
        self.addCleanup(setattr, unoq_main.runtime, "_ultrasonic_last_ts", orig_u_ts)
        unoq_main.runtime.latest_ultrasonic_cm = 22.0
        unoq_main.runtime._ultrasonic_last_ts = time.monotonic() - 5.0
        with mock.patch.object(unoq_main.runtime.stm32, "read_distance_cm", return_value=None):
            asyncio.run(unoq_main.api_distance())
        self.assertIsNone(unoq_main.runtime.latest_ultrasonic_cm)

    def test_bug12_confirmation_timer_ignores_below_deploy_threshold(self) -> None:
        rt = unoq_main.PyroBotVisionRuntime(start_threads=False)
        self.addCleanup(rt.stop)
        rt.conf_threshold = 0.40
        rt.deploy_threshold = 0.70
        rt.fire_confirm_seconds = 5.0
        rt.obstacle_detector = None
        rt.scene_verifier = None

        class _LowConfFireDetector:
            name = "low_conf.onnx"
            backend = "onnxruntime"
            imgsz = 416
            names = {0: "smoke", 1: "fire"}

            def detect(self, bgr, conf_th=0.40):
                return [
                    {
                        "class_id": 1,
                        "label": "fire",
                        "confidence": 0.55,  # >= conf_threshold (0.40), < deploy_threshold (0.70)
                        "bbox_xyxy": [180.0, 220.0, 460.0, 455.0],
                        "center_xy": [320.0, 337.5],
                        "area_ratio": 0.21,
                    }
                ], 8.0

        rt.fire_detector = _LowConfFireDetector()
        frame = np.zeros((480, 640, 3), dtype=np.uint8)
        rt.process_frame(frame, source="test:bug12")
        self.assertIsNone(rt._fire_confirmed_since)
        self.assertEqual(rt.fire_hold_seconds, 0.0)

    def test_bug18_and_bug20_deadband_and_verifier_none(self) -> None:
        self.assertAlmostEqual(unoq_main.CENTER_DEADBAND_NORM, 0.22, places=3)
        self.assertAlmostEqual(unoq_main.DEFAULT_CONFIDENCE, 0.10, places=3)
        self.assertAlmostEqual(unoq_main.AUTO_DEPLOY_THRESHOLD, 0.10, places=3)
        self.assertAlmostEqual(unoq_main.FIRE_CONFIRM_SECONDS, 0.0, places=3)
        self.assertAlmostEqual(unoq_main.DEPLOY_TARGET_CM, 7.62, places=2)
        self.assertAlmostEqual(unoq_main.DEPLOY_MIN_CM, 6.9, places=2)
        self.assertAlmostEqual(unoq_main.DEPLOY_MAX_CM, 8.3, places=2)
        rt = unoq_main.PyroBotVisionRuntime(start_threads=False)
        self.addCleanup(rt.stop)
        rt.scene_verifier = None
        snap = rt.status_snapshot()
        self.assertIsNone(snap["inference_ms"]["verifier"])

    def test_off_center_fire_full_100_pivot_and_exact_0_27ft_stop_and_immediate_drive(self) -> None:
        """Off-center fire -> timed opposing micro-pivot pulse; centered far -> 100% max speed; centered 7.62 cm -> (0, 0) hold."""
        rt = unoq_main.PyroBotVisionRuntime(start_threads=False)
        self.addCleanup(rt.stop)
        rt.fire_detector = object()
        rt.manual_stop = False
        rt.motors_armed = True
        rt.speed_limit = 0.40  # Low cruise speed_limit must NOT slow emergency fire pivot or charge!

        # 1. Slightly off-center LEFT (dx_norm = -0.25, outside ±0.22) -> 75 ms (-92, +92) micro-pivot
        fire_left = [_make_det("dangerous_fire", [200, 170, 280, 250], confidence=0.14)]
        nav_l = rt._compute_navigation(fire_left, [], 640, 480)
        self.assertEqual(nav_l["action"], "TURN_LEFT")
        self.assertEqual((nav_l["motor_left_pct"], nav_l["motor_right_pct"]), (-92, 92))
        self.assertAlmostEqual(nav_l["turn_pulse_s"], 0.075, places=3)

        # 2. Slightly off-center RIGHT (dx_norm = +0.25, outside ±0.22) -> 75 ms (+92, -92) micro-pivot
        fire_right = [_make_det("dangerous_fire", [360, 170, 440, 250], confidence=0.14)]
        nav_r = rt._compute_navigation(fire_right, [], 640, 480)
        self.assertEqual(nav_r["action"], "TURN_RIGHT")
        self.assertEqual((nav_r["motor_left_pct"], nav_r["motor_right_pct"]), (92, -92))
        self.assertAlmostEqual(nav_r["turn_pulse_s"], 0.075, places=3)

        # 3. Centered fire far (> 16 cm) -> FULL (100, 100) MAX SPEED ignoring speed_limit=0.40
        fire_far = [_make_det("dangerous_fire", [280, 180, 360, 260], confidence=0.12)]
        nav_far = rt._compute_navigation(fire_far, [], 640, 480)
        self.assertEqual(nav_far["action"], "MOVE_FORWARD")
        self.assertEqual((nav_far["motor_left_pct"], nav_far["motor_right_pct"]), (100, 100))
        self.assertEqual(nav_far["turn_pulse_s"], 0.0)

        # 4. Centered fire inside final deceleration band (8.3..16.0 cm) -> 38..55% precision brake
        fire_near = _make_det("dangerous_fire", [120, 80, 520, 420], confidence=0.80)
        fire_near["distance_cm"] = 12.4
        nav_near = rt._compute_navigation([fire_near], [], 640, 480)
        self.assertEqual(nav_near["action"], "MOVE_FORWARD")
        self.assertEqual(nav_near["motor_left_pct"], nav_near["motor_right_pct"])
        self.assertGreaterEqual(nav_near["motor_left_pct"], 38)
        self.assertLessEqual(nav_near["motor_left_pct"], 55)

        # 5. Centered fire at exact 7.62 cm (0.25 ft) -> FIRE_STANDOFF_HOLD (0, 0)
        fire_exact = _make_det("dangerous_fire", [38, 40, 602, 460], confidence=0.12)
        fire_exact["distance_cm"] = 7.62
        nav_hold = rt._compute_navigation([fire_exact], [], 640, 480)
        self.assertEqual(nav_hold["action"], "FIRE_STANDOFF_HOLD")
        self.assertEqual((nav_hold["motor_left_pct"], nav_hold["motor_right_pct"]), (0, 0))
        self.assertTrue(nav_hold["standoff_locked"])

        # 6. Immediate response in _run_ai_on_frame: drives STM32 immediately with force=True & confirms instantly at 0.0s!
        class _ImmediateFireDetector:
            name = "immediate_fire.onnx"
            backend = "onnxruntime"
            imgsz = 416
            names = {0: "smoke", 1: "fire"}

            def detect(self, bgr, conf_th=0.10):
                return [{
                    "class_id": 1,
                    "label": "fire",
                    "confidence": 0.14,
                    "bbox_xyxy": [200.0, 170.0, 280.0, 250.0],
                    "center_xy": [240.0, 210.0],
                    "area_ratio": 0.02,
                }], 5.0

        rt.fire_detector = _ImmediateFireDetector()
        rt.obstacle_detector = None
        rt.scene_verifier = None
        frame = np.zeros((480, 640, 3), dtype=np.uint8)
        with mock.patch.object(rt.stm32, "set_drive", return_value=True) as mock_drive:
            res = rt.process_frame(frame, source="test:immediate")
        self.assertEqual(res["navigation"]["action"], "TURN_LEFT")
        self.assertTrue(res["navigation"]["fire_confirm_ready"])
        mock_drive.assert_called_once_with(-92, 92, force=True)

    def test_manual_drive_100_pivot_diagonal_turns_config_clamp_and_zero_copy_stream(self) -> None:
        # Pure left/right turns -> ALWAYS full ±100% opposing pivot regardless of low speed_limit
        self.assertEqual(unoq_main._mix_freenove_manual_drive(0.0, -1.0, 0.30), (-100, 100))
        self.assertEqual(unoq_main._mix_freenove_manual_drive(0.0, 1.0, 0.30), (100, -100))
        self.assertEqual(unoq_main._mix_freenove_manual_drive(0.20, -0.30, 0.50), (-100, 100))
        self.assertEqual(unoq_main._mix_freenove_manual_drive(-0.20, 0.30, 0.50), (100, -100))

        # Diagonal turns while driving -> outer max(95, cap), inner -55 (reversed cleanly backward)
        self.assertEqual(unoq_main._mix_freenove_manual_drive(0.8, 0.5, 0.68), (95, -55))
        self.assertEqual(unoq_main._mix_freenove_manual_drive(0.8, -0.5, 0.68), (-55, 95))
        self.assertEqual(unoq_main._mix_freenove_manual_drive(0.8, 0.5, 1.0), (100, -55))
        self.assertEqual(unoq_main._mix_freenove_manual_drive(-0.8, 0.5, 0.68), (55, -95))
        self.assertEqual(unoq_main._mix_freenove_manual_drive(-0.8, -0.5, 0.68), (-95, 55))

        # api_config allows deploy_threshold = 0.20 and clamps to [0.20, 0.99]
        rt_global = unoq_main.runtime
        orig_dep = rt_global.deploy_threshold
        self.addCleanup(setattr, rt_global, "deploy_threshold", orig_dep)

        class _CfgReq:
            def __init__(self, payload: dict[str, Any]) -> None:
                self._p = payload
            async def json(self):
                return self._p

        asyncio.run(unoq_main.api_config(_CfgReq({"deploy_threshold": 0.35})))
        self.assertAlmostEqual(rt_global.deploy_threshold, 0.35, places=3)
        asyncio.run(unoq_main.api_config(_CfgReq({"deploy_threshold": 0.10})))
        self.assertAlmostEqual(rt_global.deploy_threshold, 0.10, places=3)
        asyncio.run(unoq_main.api_config(_CfgReq({"deploy_threshold": 0.01})))
        self.assertAlmostEqual(rt_global.deploy_threshold, 0.05, places=3)
        asyncio.run(unoq_main.api_config(_CfgReq({"deploy_threshold": 1.20})))
        self.assertAlmostEqual(rt_global.deploy_threshold, 0.99, places=3)

        # get_stream_jpg zero-copy fast path returns raw JPEG directly when <= 95 KB without cv2.imdecode
        rt = unoq_main.PyroBotVisionRuntime(start_threads=False)
        self.addCleanup(rt.stop)
        raw_70kb = b"\xff\xd8" + (b"\x00" * 70_000) + b"\xff\xd9"
        rt.ingest_live_jpg(raw_70kb, source="test:zerocopy")
        with mock.patch.object(unoq_main.cv2, "imdecode", side_effect=AssertionError("Should be zero-copy!")):
            _, out_jpg = rt.get_stream_jpg(annotated=False, hq=False)
        self.assertIs(out_jpg, raw_70kb)

        # status_snapshot immediately reflects _latest_async_obs_dets (people/obstacles) even between fire ticks
        person_det = _make_det("person", [120, 40, 320, 440], confidence=0.88, class_id=0)
        rt.latest_obstacle_dets = []
        rt._latest_async_obs_dets = [person_det]
        snap = rt.status_snapshot()
        self.assertEqual(len(snap["obstacle_detections"]), 1)
        self.assertEqual(snap["obstacle_detections"][0]["label"], "person")

        # LOW_BATTERY_CUTOFF_V = 5.80 allows 6.40 V turn sag without false lockout, halts & logs warning < 5.80 V
        self.assertAlmostEqual(unoq_main.LOW_BATTERY_CUTOFF_V, 5.80, places=2)
        rt._battery_cache = {"measured": True, "voltage_v": 6.40}
        self.assertEqual(rt.apply_manual_safety_guards(-100, 100), (-100, 100))
        rt.event_log.clear()
        rt._last_low_bat_warn_ts = 0.0
        rt._battery_cache = {"measured": True, "voltage_v": 5.70}
        self.assertEqual(rt.apply_manual_safety_guards(-100, 100), (0, 0))
        self.assertTrue(any("LOW BATTERY CUTOFF" in e["message"] for e in rt.event_log))

        # Auto-patrol pivot uses strong 95% opposing torque so patrol turns never stall
        rt.fire_detector = object()
        rt.auto_patrol = True
        rt.manual_stop = False
        now_m = unoq_main.time.monotonic()
        rt._escape_dir = -1
        rt._escape_rev_until = now_m - 1.0
        rt._escape_piv_until = now_m + 1.0
        nav_piv = rt._compute_navigation([], [], 640, 480, spatial_3d={"obs_left": 0.0, "obs_center": 0.0, "obs_right": 0.0, "free_left": 1.0, "free_center": 1.0, "free_right": 1.0, "wall_ahead": False, "luma": 120.0})
        self.assertEqual(nav_piv["action"], "AI_PIVOT_LEFT")
        self.assertEqual((nav_piv["motor_left_pct"], nav_piv["motor_right_pct"]), (-95, 95))

    def test_bug23_low_speed_limit_respected_in_manual_mixer(self) -> None:
        l, r = unoq_main._mix_freenove_manual_drive(1.0, 0.0, 0.20)
        self.assertEqual((l, r), (20, 20))
        l2, r2 = unoq_main._mix_freenove_manual_drive(0.3, 0.0, 0.20)
        self.assertLessEqual(abs(l2), 20)
        self.assertLessEqual(abs(r2), 20)
        l3, r3 = unoq_main._mix_freenove_manual_drive(0.5, 0.0, 0.50)
        self.assertEqual((l3, r3), (34, 34))

    def test_bug24_http_drive_clears_ws_owner_and_spawns_no_autobrakes(self) -> None:
        class _FakeReq:
            async def json(self):
                return {"throttle": 0.6, "steer": 0.0, "speed_limit": 0.5, "duration_ms": 300}

        rt_global = unoq_main.runtime
        orig_state = (
            rt_global.manual_stop,
            rt_global._active_control_id,
            rt_global._manual_drive_lr,
            rt_global._manual_drive_until,
            list(rt_global._smooth_lr),
            dict(rt_global.latest_navigation),
            list(rt_global.event_log),
        )

        def _restore_runtime() -> None:
            (
                rt_global.manual_stop,
                rt_global._active_control_id,
                rt_global._manual_drive_lr,
                rt_global._manual_drive_until,
                rt_global._smooth_lr,
                rt_global.latest_navigation,
                rt_global.event_log,
            ) = orig_state

        self.addCleanup(_restore_runtime)
        rt_global.manual_stop = False
        rt_global._active_control_id = 42
        before_threads = threading.active_count()
        with mock.patch.object(rt_global.stm32, "set_drive", return_value=True):
            asyncio.run(unoq_main.api_manual_drive(_FakeReq()))
        self.assertIsNone(rt_global._active_control_id)
        self.assertEqual(threading.active_count(), before_threads)

    def test_dense_nms_per_class_and_sanitizes_invalid_outputs(self) -> None:
        det = object.__new__(unoq_main.OnnxYoloDetector)
        det.path = Path("fake_dense.onnx")
        det.name = "fake_dense.onnx"
        det.backend = "onnxruntime"
        det.imgsz = 640
        det.end2end = False
        det.names = {0: "dangerous_fire", 1: "smoke", 2: "person"}
        det.input_name = "images"
        det.cv_net = None
        det._lock = threading.Lock()

        # Anchors: [cx, cy, w, h, cls0_fire, cls1_smoke, cls2_person]
        # Overlapping fire, smoke, and person at the exact same box must NOT suppress each other;
        # duplicate fire box should be suppressed; NaN, >1.0, and zero-area boxes must be filtered out.
        anchors = np.array(
            [
                [320.0, 320.0, 120.0, 120.0, 0.92, 0.05, 0.02],  # fire (keep)
                [322.0, 320.0, 120.0, 120.0, 0.80, 0.05, 0.02],  # duplicate fire (suppress)
                [320.0, 320.0, 120.0, 120.0, 0.04, 0.88, 0.02],  # smoke at same box (keep!)
                [320.0, 320.0, 120.0, 120.0, 0.02, 0.04, 0.85],  # person at same box (keep!)
                [200.0, 200.0, 80.0, 80.0, np.nan, 0.01, 0.01],  # NaN score (drop)
                [200.0, 200.0, 80.0, 80.0, 1.45, 0.01, 0.01],    # > 1.0 invalid score (drop)
                [100.0, 100.0, 0.0, 50.0, 0.95, 0.01, 0.01],     # degenerate zero-width box (drop)
                [50.0, 50.0, 20.0, 20.0, 0.10, 0.10, 0.10],      # below conf_th background anchor (ensures num_anchors > 4+C)
            ],
            dtype=np.float32,
        )
        raw_out = anchors.T[None, :, :]  # [1, 4+3, N]

        class _FakeSession:
            def run(self, *_args, **_kwargs):
                return [raw_out]

        det.session = _FakeSession()
        img = np.zeros((640, 640, 3), dtype=np.uint8)
        dets, _ = det.detect(img, conf_th=0.50, iou_th=0.45)
        labels = [d["label"] for d in dets]
        self.assertEqual(sorted(labels), ["dangerous_fire", "person", "smoke"])
        self.assertTrue(all(0.50 <= d["confidence"] <= 1.0 for d in dets))
        self.assertTrue(
            all(d["bbox_xyxy"][2] > d["bbox_xyxy"][0] and d["bbox_xyxy"][3] > d["bbox_xyxy"][1] for d in dets)
        )

    def test_list_available_models_skips_dotfile_uploads(self) -> None:
        rt = unoq_main.PyroBotVisionRuntime(start_threads=False)
        self.addCleanup(rt.stop)

        class _FakeStat:
            st_size = 2 * 1024 * 1024

        class _FakePath:
            def __init__(self, name: str) -> None:
                self.name = name

            def stat(self):
                return _FakeStat()

            def __lt__(self, other: "_FakePath") -> bool:
                return self.name < other.name

        class _FakeModelsDir:
            def glob(self, _pattern: str):
                return [
                    _FakePath(".upload-1234-999-PyroBot-Fire-Spotter-YOLO26n.onnx"),
                    _FakePath(".hidden.onnx"),
                    _FakePath("PyroBot-Fire-Spotter-YOLO26n.onnx"),
                ]

        with mock.patch.object(unoq_main, "MODELS_DIR", _FakeModelsDir()):
            models = rt.list_available_models(force=True)
        names = [m["name"] for m in models]
        self.assertEqual(names, ["PyroBot-Fire-Spotter-YOLO26n.onnx"])

    def test_opencv_dnn_fallback_sets_yolo26n_fire_spotter_class_names(self) -> None:
        class _FakeCvNet:
            def setPreferableBackend(self, *_args) -> None:
                pass

            def setPreferableTarget(self, *_args) -> None:
                pass

        fake_path = Path("PyroBot-Fire-Spotter-YOLO26n.onnx")
        with (
            mock.patch.object(unoq_main, "ort", None),
            mock.patch.object(Path, "is_file", return_value=True),
            mock.patch.object(cv2.dnn, "readNetFromONNX", return_value=_FakeCvNet()),
        ):
            det = unoq_main.OnnxYoloDetector(fake_path, unoq_main.UNIFIED_DEFAULT_NAMES, threads=2)
        self.assertEqual(det.backend, "opencv_dnn")
        self.assertEqual(det.imgsz, 416)
        self.assertEqual(det.names, {0: "smoke", 1: "fire"})

    def test_api_clear_estop_returns_503_when_connected_stm32_fails_clear(self) -> None:
        rt_global = unoq_main.runtime
        orig_state = (
            rt_global.manual_stop,
            rt_global._estop_clear_seq,
            rt_global.stm32.connected,
            list(rt_global.event_log),
        )

        def _restore() -> None:
            rt_global.manual_stop, rt_global._estop_clear_seq, rt_global.stm32.connected, rt_global.event_log = orig_state

        self.addCleanup(_restore)
        rt_global.manual_stop = True
        rt_global.stm32.connected = True
        with mock.patch.object(rt_global.stm32, "clear_estop", return_value=False):
            resp = asyncio.run(unoq_main.api_clear_estop())
        self.assertEqual(resp.status_code, 503)
        self.assertTrue(rt_global.manual_stop)

    def test_manual_drive_force_and_zero_duration_immediate_brake(self) -> None:
        drv = unoq_main.Stm32BridgeDriver()
        _MockBridge.reset()
        self.assertTrue(drv.set_drive(40, 40, force=False))
        # Second non-force call within 30ms is throttled; force=True bypasses rate limiter
        self.assertTrue(drv.set_drive(-65, 65, force=False))
        self.assertEqual(len([c for c in _MockBridge.calls if c[0] == "set_drive"]), 1)
        self.assertTrue(drv.set_drive(-65, 65, force=True))
        self.assertEqual([args for fn, args in _MockBridge.calls if fn == "set_drive"], [(40, 40), (-65, 65)])

        # duration_ms <= 0 with non-zero throttle must immediately brake (0, 0) instead of pulsing motors
        class _ZeroDurReq:
            async def json(self):
                return {"throttle": 0.9, "steer": 0.0, "speed_limit": 0.8, "duration_ms": 0}

        rt_global = unoq_main.runtime
        orig_state = (
            rt_global.manual_stop,
            rt_global._active_control_id,
            rt_global._manual_drive_lr,
            rt_global._manual_drive_until,
            list(rt_global._smooth_lr),
            dict(rt_global.latest_navigation),
            list(rt_global.event_log),
        )

        def _restore_zero() -> None:
            (
                rt_global.manual_stop,
                rt_global._active_control_id,
                rt_global._manual_drive_lr,
                rt_global._manual_drive_until,
                rt_global._smooth_lr,
                rt_global.latest_navigation,
                rt_global.event_log,
            ) = orig_state

        self.addCleanup(_restore_zero)
        rt_global.manual_stop = False
        with mock.patch.object(rt_global.stm32, "set_drive", return_value=True) as mock_set_drive:
            asyncio.run(unoq_main.api_manual_drive(_ZeroDurReq()))
        mock_set_drive.assert_called_once_with(0, 0, force=True)
        self.assertEqual(rt_global._manual_drive_lr, (0, 0))
        self.assertEqual(rt_global._manual_drive_until, 0.0)

    def test_sketch_zephyr_mutex_and_rollover_safe_watchdog(self) -> None:
        sketch_path = SCRIPT_DIR / "uno_q_fire_app" / "sketch" / "sketch.ino"
        src = sketch_path.read_text(encoding="utf-8")
        self.assertIn("K_MUTEX_DEFINE(g_motorMutex)", src)
        self.assertIn("#include <zephyr/kernel.h>", src)
        self.assertIn("(uint32_t)(nowMs - lastDriveMs) > DEADMAN_WATCHDOG_MS", src)
        self.assertNotIn("nowMs >= lastDriveMs", src)

    def test_status_snapshot_uses_cached_battery_when_poll_thread_alive(self) -> None:
        rt = unoq_main.PyroBotVisionRuntime(start_threads=False)
        self.addCleanup(rt.stop)

        class _FakeAliveThread:
            def is_alive(self) -> bool:
                return True

        rt._battery_poll_thread = _FakeAliveThread()  # type: ignore[assignment]
        rt._battery_last_ts = 0.0
        with mock.patch.object(rt.stm32, "read_battery_mv", side_effect=AssertionError("Should not block on ADC RPC")):
            snap = rt.status_snapshot()
        self.assertIn("battery", snap)

    def test_vision_detect_end2end_class_id_rounding_and_no_torch_import(self) -> None:
        vd_path = REPO_ROOT / "AI VISION (ATHARV)" / "vision_detect.py"
        src = vd_path.read_text(encoding="utf-8")
        self.assertNotIn("import torch", src)
        spec = importlib.util.spec_from_file_location("pyrobot_vision_detect_under_test", vd_path)
        self.assertIsNotNone(spec)
        assert spec is not None and spec.loader is not None
        vd_mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(vd_mod)

        det = object.__new__(vd_mod.Detector)
        det.width = 416
        det.height = 416
        det.input_name = "images"
        det.end_to_end = True
        det.classes = {0: "smoke", 1: "fire"}
        det.threshold = 0.50

        preds = np.array(
            [
                [
                    [10.0, 10.0, 100.0, 100.0, 0.91, 0.99999994],  # float jitter -> class 1 ("fire")
                    [10.0, 10.0, 100.0, 100.0, 0.88, np.nan],      # non-finite class_id (ignored)
                    [10.0, 10.0, 100.0, 100.0, 0.77, np.inf],      # inf class_id (ignored)
                ]
            ],
            dtype=np.float32,
        )

        class _FakeOrt:
            def run(self, *_args, **_kwargs):
                return [preds]

        det.session = _FakeOrt()
        scores = det.predict(np.zeros((240, 320, 3), dtype=np.uint8))
        self.assertEqual(list(scores.keys()), ["fire"])
        self.assertAlmostEqual(scores["fire"], 0.91, places=3)

    def test_bug25_bridge_imgsz_and_shlex_quote(self) -> None:
        self.assertEqual(bridge_mod._infer_export_imgsz(Path("PyroBot-Fire-Spotter-YOLO26n.pt")), 416)
        self.assertEqual(bridge_mod._infer_export_imgsz(Path("yolo11s_obstacles_v5.pt")), 640)
        self.assertEqual(bridge_mod._infer_export_imgsz(Path("yolo11s_fire.pt")), 512)

        with mock.patch.object(bridge_mod, "run_adb", return_value=mock.Mock(stdout="-1", returncode=0)) as mock_adb:
            bridge_mod.push_file("adb", Path(__file__), "/home/arduino/a'b c.onnx", skip_if_same_size=True)
            shell_cmd = mock_adb.call_args_list[0].args[1][1]
            self.assertIn("stat -c %s ", shell_cmd)
            self.assertNotIn("'/home/arduino/a'b c.onnx'", shell_cmd)

    def test_cpu_70_percent_thread_cap(self) -> None:
        expected_cap = max(1, int((os.cpu_count() or 4) * 0.70))
        self.assertEqual(unoq_main.CPU_THREAD_CAP, expected_cap)
        self.assertAlmostEqual(unoq_main.CPU_USAGE_CAP_FRAC, 0.70, places=2)


if __name__ == "__main__":
    unittest.main(verbosity=2)
