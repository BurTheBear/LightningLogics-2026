#!/usr/bin/env python3
"""PyroBot Arduino UNO Q — Local AI Model Loader & USB Webcam Bridge.

Connects a plugged-in USB webcam (e.g. Logitech Webcam C925e) on this PC directly
to the connected Arduino UNO Q over USB (ADB), deploys/loads local ONNX AI fire &
obstacle detection models onto the Arduino UNO Q (zero board Wi-Fi needed), runs
them natively inside Arduino App Lab (`user:pyrobot-fire-vision`), and streams live
fire detections + robot movement guidance.

Examples:
  # Deploy app + local AI models onto Arduino UNO Q and start live webcam bridge:
  python "HARDWARE (VIVAN)/uno_q_pyrobot/pyrobot_unoq_bridge.py" --deploy --bridge

  # Load/hot-swap a custom local .onnx AI model onto the Arduino UNO Q:
  python "HARDWARE (VIVAN)/uno_q_pyrobot/pyrobot_unoq_bridge.py" --load-model "AI VISION (ATHARV)/models/PyroBot-Fire-Spotter-YOLO26n.onnx"

  # Run only the live Logitech C925e webcam -> Arduino UNO Q bridge:
  python "HARDWARE (VIVAN)/uno_q_pyrobot/pyrobot_unoq_bridge.py" --bridge
"""

from __future__ import annotations

import argparse
import glob
import http.client
import json
import os
import shlex
import shutil
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib import request as urlrequest
from urllib.error import URLError

try:
    import cv2  # type: ignore
except Exception:
    cv2 = None

SCRIPT_DIR = Path(__file__).resolve().parent
APP_SRC_DIR = SCRIPT_DIR / "uno_q_fire_app"
REMOTE_APP_DIR = "/home/arduino/ArduinoApps/pyrobot-fire-vision"
REMOTE_APP_ID = "user:pyrobot-fire-vision"

REPO_ROOT = SCRIPT_DIR.parent.parent
DEFAULT_FIRE_MODEL = REPO_ROOT / "AI VISION (ATHARV)" / "models" / "PyroBot-Fire-Spotter-YOLO26n.onnx"
DEFAULT_OBSTACLE_MODEL = Path(r"D:\LightningLogics-FireLLM\models\obstacles\yolo11s_obstacles_v5.onnx")
DEFAULT_VERIFIER_MODEL = Path(r"D:\LightningLogics-FireLLM\uno_q_deploy\models\swin_small_224_v5_int8.onnx")
DEFAULT_CLOUDFLARED_BIN = Path(r"D:\pyrobot-work\tmp\unoq_bins\cloudflared-linux-arm64")
DEFAULT_WHEELS_DIR = Path(r"D:\pyrobot-work\tmp\unoq_wheels")


def find_adb() -> str:
    env_adb = os.environ.get("ADB_PATH")
    if env_adb and Path(env_adb).is_file():
        return env_adb
    which_adb = shutil.which("adb")
    if which_adb:
        return which_adb
    # Standard Arduino App Lab / Arduino15 ADB install location on Windows
    local_app = os.environ.get("LOCALAPPDATA", "")
    if local_app:
        matches = sorted(
            glob.glob(os.path.join(local_app, "Arduino15", "packages", "arduino", "tools", "adb", "*", "adb.exe")),
            reverse=True,
        )
        if matches:
            return matches[0]
    raise FileNotFoundError("Could not locate adb.exe. Install Arduino App Lab or set ADB_PATH.")


def run_adb(adb: str, args: list[str], *, check: bool = True, capture: bool = True) -> subprocess.CompletedProcess[str]:
    cmd = [adb, *args]
    res = subprocess.run(cmd, capture_output=capture, text=True, encoding="utf-8", errors="replace")
    if check and res.returncode != 0:
        raise RuntimeError(f"ADB command failed ({' '.join(cmd)}):\n{res.stdout}\n{res.stderr}")
    return res


def ensure_uno_q_connected(adb: str) -> str:
    res = run_adb(adb, ["devices"])
    for line in res.stdout.splitlines()[1:]:
        parts = line.strip().split()
        if len(parts) >= 2 and parts[1] == "device":
            return parts[0]
    raise RuntimeError("No Arduino UNO Q detected via ADB. Check USB-C cable and Arduino App Lab connection.")


def list_windows_cameras() -> list[tuple[int, str]]:
    """Return DirectShow (index, friendly_name) camera pairs on Windows."""
    if os.name != "nt":
        return []
    ps_code = r"""
$code = @'
using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
public class PyroCamEnum {
    static readonly Guid CLSID_SystemDeviceEnum = new Guid("62BE5D10-60EB-11d0-BD3B-00A0C911CE86");
    static readonly Guid CLSID_VideoInputDeviceCategory = new Guid("860BB310-5D01-11d0-BD3B-00A0C911CE86");
    [ComImport, Guid("29840822-5B84-11D0-BD3B-00A0C911CE86"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ICreateDevEnum { int CreateClassEnumerator(ref Guid pType, out IEnumMoniker ppEnumMoniker, int dwFlags); }
    [ComImport, Guid("55272A00-42CB-11CE-8135-00AA004BB851"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyBag { int Read([MarshalAs(UnmanagedType.LPWStr)] string pszPropName, out object pVar, IntPtr pErrorLog); int Write([MarshalAs(UnmanagedType.LPWStr)] string pszPropName, ref object pVar); }
    public static void List() {
        var devEnum = (ICreateDevEnum)Activator.CreateInstance(Type.GetTypeFromCLSID(CLSID_SystemDeviceEnum));
        Guid cat = CLSID_VideoInputDeviceCategory;
        IEnumMoniker enumMon;
        if (devEnum.CreateClassEnumerator(ref cat, out enumMon, 0) != 0 || enumMon == null) return;
        IMoniker[] mon = new IMoniker[1];
        int idx = 0;
        while (enumMon.Next(1, mon, IntPtr.Zero) == 0) {
            object bagObj;
            Guid bagId = typeof(IPropertyBag).GUID;
            mon[0].BindToStorage(null, null, ref bagId, out bagObj);
            object val;
            ((IPropertyBag)bagObj).Read("FriendlyName", out val, IntPtr.Zero);
            Console.WriteLine(idx + "|" + val);
            idx++;
        }
    }
}
'@
Add-Type -TypeDefinition $code
[PyroCamEnum]::List()
"""
    try:
        res = subprocess.run(
            ["powershell", "-NoProfile", "-Command", ps_code],
            capture_output=True,
            text=True,
            timeout=10,
        )
        cams: list[tuple[int, str]] = []
        for line in res.stdout.splitlines():
            if "|" in line:
                idx_str, name = line.split("|", 1)
                cams.append((int(idx_str.strip()), name.strip()))
        return cams
    except Exception:
        return []


def select_webcam(preferred_index: int | None) -> tuple[int, str]:
    cams = list_windows_cameras()
    if preferred_index is not None:
        for idx, name in cams:
            if idx == preferred_index:
                return idx, name
        return preferred_index, f"Camera-{preferred_index}"

    # Prefer external USB webcam brands (Logitech C925e, etc.) over built-in laptop cameras
    for idx, name in cams:
        low = name.lower()
        if any(k in low for k in ("logitech", "c925", "c920", "c922", "brio", "elgato", "razer", "anker")):
            return idx, name
    for idx, name in cams:
        low = name.lower()
        if "usb" in low and not any(b in low for b in ("integrated", "built-in", "hd user facing")):
            return idx, name
    if cams:
        return cams[0]
    return 0, "Camera-0"


def http_json(url: str, *, method: str = "GET", body: bytes | None = None, headers: dict[str, str] | None = None, timeout: float = 5.0) -> dict[str, Any]:
    req = urlrequest.Request(url, data=body, method=method, headers=headers or {})
    with urlrequest.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8", errors="replace"))


def push_file(adb: str, local_path: Path, remote_path: str, *, skip_if_same_size: bool = False) -> None:
    local_size = local_path.stat().st_size
    if skip_if_same_size:
        chk = run_adb(adb, ["shell", f"stat -c %s {shlex.quote(remote_path)} 2>/dev/null || echo -1"], check=False)
        if chk.stdout.strip() == str(local_size):
            print(f"  -> Skipping {local_path.name} (already on UNO Q, {local_size / (1024 * 1024):.2f} MB)")
            return
    print(f"  -> Pushing {local_path.name} ({local_size / (1024 * 1024):.2f} MB) -> {remote_path}")
    run_adb(adb, ["push", str(local_path), remote_path])


def deploy_to_uno_q(
    adb: str,
    *,
    fire_model: Path | None,
    obstacle_model: Path | None,
    verifier_model: Path | None = None,
    extra_models: list[Path],
    wheels_dir: Path | None,
    skip_restart: bool = False,
) -> None:
    print(f"[deploy] Deploying PyroBot Fire Vision app (Atharv AI stack) -> {REMOTE_APP_DIR}")
    run_adb(
        adb,
        [
            "shell",
            f"mkdir -p {REMOTE_APP_DIR}/python {REMOTE_APP_DIR}/sketch {REMOTE_APP_DIR}/assets/js {REMOTE_APP_DIR}/assets/vendor {REMOTE_APP_DIR}/models {REMOTE_APP_DIR}/.wheels /home/arduino/bin",
        ],
    )

    # 1. Push Arduino App Lab app source files (app.yaml, README, python, sketch, assets including js/ & vendor/)
    for rel in (
        "app.yaml",
        "README.md",
        "python/main.py",
        "sketch/sketch.ino",
        "sketch/sketch.yaml",
        "models/README.md",
        "assets/index.html",
        "assets/style.css",
        "assets/app.js",
    ):
        src = APP_SRC_DIR / rel
        if not src.is_file():
            raise FileNotFoundError(f"Missing app source file: {src}")
        run_adb(adb, ["push", str(src), f"{REMOTE_APP_DIR}/{rel}"])

    for sub in ("assets/js", "assets/vendor"):
        local_sub = APP_SRC_DIR / sub
        if local_sub.is_dir():
            for f in sorted(local_sub.iterdir()):
                if f.is_file():
                    push_file(
                        adb,
                        f,
                        f"{REMOTE_APP_DIR}/{sub}/{f.name}",
                        skip_if_same_size=(sub == "assets/vendor"),
                    )

    # 1b. Install ARM64 cloudflared for one-and-done auto-connect over internet when on Wi-Fi
    if DEFAULT_CLOUDFLARED_BIN.is_file():
        push_file(adb, DEFAULT_CLOUDFLARED_BIN, "/home/arduino/bin/cloudflared", skip_if_same_size=True)
        run_adb(adb, ["shell", "chmod +x /home/arduino/bin/cloudflared"], check=False)

    # Remove stale legacy assets that belong to the old mobile template
    run_adb(
        adb,
        [
            "shell",
            f"rm -rf {REMOTE_APP_DIR}/assets/docs_assets {REMOTE_APP_DIR}/assets/img {REMOTE_APP_DIR}/assets/libs {REMOTE_APP_DIR}/assets/fonts",
        ],
        check=False,
    )

    # 2. Push Atharv's local ONNX AI models (+ bundled nav policy) onto the Arduino UNO Q
    models_to_push: list[Path] = []
    bundled_policy = APP_SRC_DIR / "models" / "pyrobot_nav_policy.onnx"
    for m in [fire_model, obstacle_model, verifier_model, bundled_policy, *extra_models]:
        if m is not None and m.is_file() and m not in models_to_push:
            models_to_push.append(m)
            meta_file = m.with_suffix(".meta.json")
            if meta_file.is_file() and meta_file not in models_to_push:
                models_to_push.append(meta_file)

    if not models_to_push:
        print("[deploy][WARN] No local .onnx model files found to push. Use --fire-model <path.onnx>.")
    for m in models_to_push:
        push_file(adb, m, f"{REMOTE_APP_DIR}/models/{m.name}", skip_if_same_size=True)

    # 3. Install offline ARM64 onnxruntime wheels into the app venv (zero Wi-Fi needed!)
    if wheels_dir and wheels_dir.is_dir():
        whls = sorted(p for p in wheels_dir.glob("*.whl") if not p.name.startswith("numpy-"))
        if whls:
            print(f"[deploy] Installing {len(whls)} offline ARM64 Python wheel(s) for ONNX Runtime...")
            for w in whls:
                push_file(adb, w, f"{REMOTE_APP_DIR}/.wheels/{w.name}")
            install_cmd = (
                f"docker run --rm --entrypoint sh -v {REMOTE_APP_DIR}:/app "
                "ghcr.io/arduino/app-bricks/python-apps-base:0.13.2 -c \""
                "mkdir -p /app/.cache && "
                "if [ ! -d /app/.cache/.venv ]; then uv venv /app/.cache/.venv --system-site-packages; fi && "
                "uv pip install --python /app/.cache/.venv/bin/python --offline --no-index "
                "--find-links /app/.wheels --no-deps /app/.wheels/*.whl && "
                "/app/.cache/.venv/bin/python -c 'import onnxruntime as ort; print(\\\"ONNXRUNTIME_OK\\\", ort.__version__)'"
                "\""
            )
            res = run_adb(adb, ["shell", install_cmd])
            print(res.stdout.strip())

    # 4. Restart the Arduino App Lab app so the new sketch, Python AI engine, and models go live
    if not skip_restart:
        print(f"[deploy] Restarting {REMOTE_APP_ID} on Arduino UNO Q (flashing sketch & starting AI app)...")
        run_adb(adb, ["shell", f"arduino-app-cli app stop {REMOTE_APP_ID}"], check=False)
        res = run_adb(adb, ["shell", f"arduino-app-cli app start {REMOTE_APP_ID}"])
        if res.stdout.strip():
            print(res.stdout.strip())
        print("[deploy] Arduino UNO Q app is LIVE!")


def _infer_export_imgsz(model_path: Path) -> int:
    low_name = model_path.name.lower()
    if "yolo26" in low_name or "spotter" in low_name:
        return 416
    if "yolo11s_fire" in low_name:
        return 512
    return 640


def load_single_model(adb: str, model_path: Path, *, port: int = 7000, role: str | None = None) -> None:
    if not model_path.is_file():
        raise FileNotFoundError(f"Model file not found: {model_path}")

    # Auto-export PyTorch YOLO .pt models to .onnx on D: drive before pushing to UNO Q
    if model_path.suffix.lower() == ".pt":
        export_imgsz = _infer_export_imgsz(model_path)
        print(f"[load-model] Exporting PyTorch model {model_path.name} (imgsz={export_imgsz}) -> .onnx for Arduino UNO Q...")
        try:
            from ultralytics import YOLO  # type: ignore
        except Exception as exc:
            raise RuntimeError(
                "ultralytics is required to auto-export .pt -> .onnx. "
                "Export to .onnx first or run with the FireLLM venv Python."
            ) from exc
        exported = Path(YOLO(str(model_path)).export(format="onnx", imgsz=export_imgsz, simplify=False))
        model_path = exported
        print(f"[load-model] Exported ONNX model: {model_path}")

    run_adb(adb, ["shell", f"mkdir -p {REMOTE_APP_DIR}/models"])
    push_file(adb, model_path, f"{REMOTE_APP_DIR}/models/{model_path.name}")
    run_adb(adb, ["forward", f"tcp:{port}", f"tcp:{port}"])

    inferred_role = role or ("obstacle" if "obstacle" in model_path.name.lower() else "fire")
    payload = {"obstacle_model": model_path.name} if inferred_role == "obstacle" else {"fire_model": model_path.name}
    try:
        resp = http_json(
            f"http://127.0.0.1:{port}/api/model",
            method="POST",
            body=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            timeout=15.0,
        )
        print(f"[load-model] Activated on UNO Q: {json.dumps(resp)}")
    except Exception as exc:
        print(f"[load-model] Model copied to {REMOTE_APP_DIR}/models/{model_path.name} (hot-reload skipped: {exc})")


def wait_for_uno_q_api(adb: str, port: int, timeout_s: float = 35.0) -> dict[str, Any]:
    run_adb(adb, ["forward", f"tcp:{port}", f"tcp:{port}"])
    deadline = time.monotonic() + timeout_s
    started_attempt = False
    while time.monotonic() < deadline:
        try:
            return http_json(f"http://127.0.0.1:{port}/api/status", timeout=2.0)
        except Exception:
            if not started_attempt:
                started_attempt = True
                print(f"[bridge] Ensuring {REMOTE_APP_ID} is running on UNO Q...")
                run_adb(adb, ["shell", f"arduino-app-cli app start {REMOTE_APP_ID}"], check=False)
            time.sleep(1.0)
    raise RuntimeError(f"Timed out waiting for UNO Q API at http://127.0.0.1:{port}/api/status")


class _LiveHdFrameHub:
    """Thread-safe 30 FPS HD frame broadcaster for local zero-lag browser preview."""

    def __init__(self) -> None:
        self._cond = threading.Condition()
        self.latest_jpg: bytes | None = None
        self.seq = 0
        self.width = 1280
        self.height = 720
        self.fps = 0.0
        self.camera_name = "Logitech Webcam C925e"

    def publish(self, jpg: bytes, width: int, height: int, fps: float) -> None:
        with self._cond:
            self.latest_jpg = jpg
            self.width = width
            self.height = height
            self.fps = fps
            self.seq += 1
            self._cond.notify_all()

    def wait_next(self, last_seq: int, timeout: float = 1.0) -> tuple[int, bytes | None]:
        with self._cond:
            if self.seq == last_seq or (last_seq < 0 and self.latest_jpg is None):
                self._cond.wait(timeout=timeout)
            return self.seq, self.latest_jpg

    def wake_all(self) -> None:
        with self._cond:
            self._cond.notify_all()


def _start_local_hd_stream_server(
    hub: _LiveHdFrameHub,
    port: int,
    stop_evt: threading.Event | None = None,
) -> ThreadingHTTPServer:
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, format: str, *args: Any) -> None:
            return

        def _send_cors(self) -> None:
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")

        def do_GET(self) -> None:
            path = self.path.split("?", 1)[0]
            if path == "/health":
                body = json.dumps(
                    {
                        "ok": True,
                        "camera": hub.camera_name,
                        "width": hub.width,
                        "height": hub.height,
                        "fps": round(hub.fps, 1),
                        "seq": hub.seq,
                    }
                ).encode("utf-8")
                self.send_response(200)
                self._send_cors()
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return

            if path == "/snapshot.jpg":
                _, jpg = hub.wait_next(-1, timeout=0.5)
                if not jpg:
                    self.send_response(503)
                    self._send_cors()
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                self.send_response(200)
                self._send_cors()
                self.send_header("Content-Type", "image/jpeg")
                self.send_header("Content-Length", str(len(jpg)))
                self.end_headers()
                self.wfile.write(jpg)
                return

            if path == "/stream.mjpg":
                self.close_connection = True
                self.send_response(200)
                self._send_cors()
                self.send_header("Connection", "close")
                self.send_header("Content-Type", "multipart/x-mixed-replace; boundary=frame")
                self.end_headers()
                last_seq = -1
                try:
                    while stop_evt is None or not stop_evt.is_set():
                        seq, jpg = hub.wait_next(last_seq, timeout=1.0)
                        if stop_evt is not None and stop_evt.is_set():
                            break
                        if jpg and seq != last_seq:
                            last_seq = seq
                            chunk = (
                                b"--frame\r\nContent-Type: image/jpeg\r\nContent-Length: "
                                + str(len(jpg)).encode("ascii")
                                + b"\r\n\r\n"
                                + jpg
                                + b"\r\n"
                            )
                            self.wfile.write(chunk)
                            self.wfile.flush()
                except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
                    return
                return

            self.send_response(404)
            self._send_cors()
            self.send_header("Content-Length", "0")
            self.end_headers()

    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def run_webcam_bridge(
    adb: str,
    *,
    port: int = 7000,
    hd_stream_port: int = 7001,
    camera_index: int | None = None,
    fps: float = 30.0,
    ai_fps: float = 5.0,
    width: int = 1280,
    height: int = 720,
    duration_s: float | None = None,
) -> None:
    if cv2 is None:
        raise RuntimeError("opencv-python is required on the PC to read the USB webcam.")

    status = wait_for_uno_q_api(adb, port)
    fire_m = (status.get("fire_model") or {}).get("name", "none")
    obs_m = (status.get("obstacle_model") or {}).get("name", "none")
    ver_m = (status.get("verifier_model") or {}).get("name", "none")
    print(f"[bridge] Connected to Arduino UNO Q at http://127.0.0.1:{port}")
    print(f"[bridge] Active on-board AI models -> fire: {fire_m} | obstacles: {obs_m} | verifier: {ver_m}")

    cam_idx, cam_name = select_webcam(camera_index)
    print(f"[bridge] Opening PC webcam [{cam_idx}] {cam_name} at {width}x{height} @ {fps:.0f} FPS (MJPG)...")
    backend = cv2.CAP_DSHOW if os.name == "nt" else cv2.CAP_ANY
    cap = cv2.VideoCapture(cam_idx, backend)
    if not cap.isOpened():
        raise RuntimeError(f"Could not open webcam index {cam_idx} ({cam_name}).")

    # Request native hardware MJPG 720p/1080p @ 30 FPS for crisp HD + low latency
    cap.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*"MJPG"))
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, int(width))
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, int(height))
    cap.set(cv2.CAP_PROP_FPS, float(fps))
    cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
    cap.set(cv2.CAP_PROP_AUTOFOCUS, 1)

    actual_w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or width)
    actual_h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or height)

    stop_evt = threading.Event()
    hub = _LiveHdFrameHub()
    hub.camera_name = cam_name
    hub.width = actual_w
    hub.height = actual_h
    hd_server = _start_local_hd_stream_server(hub, hd_stream_port, stop_evt=stop_evt)

    print(f"[bridge] HD Live Stream: http://127.0.0.1:{hd_stream_port}/stream.mjpg ({actual_w}x{actual_h} @ ~{fps:.0f} FPS)")
    print(f"[bridge] UNO Q Studio:   http://127.0.0.1:{port}/  (on-device AI push @ {ai_fps:.1f} FPS)")
    print("[bridge] Press Ctrl+C to stop.\n")

    sent_counter = [0]

    def _unoq_ai_pusher() -> None:
        conn: http.client.HTTPConnection | None = None
        last_seq = -1
        last_print = 0.0
        last_action = ""
        ai_period = 1.0 / max(0.5, float(ai_fps))
        while not stop_evt.is_set():
            t0 = time.monotonic()
            seq, jpg = hub.wait_next(last_seq, timeout=0.5)
            if not jpg or seq == last_seq:
                continue
            last_seq = seq
            try:
                if conn is None:
                    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=6.0)
                conn.request(
                    "POST",
                    "/api/frame",
                    body=jpg,
                    headers={
                        "Content-Type": "image/jpeg",
                        "Connection": "keep-alive",
                        "X-Pyro-Camera": f"usb_bridge:{cam_name} ({actual_w}x{actual_h})",
                    },
                )
                resp = conn.getresponse()
                body = resp.read()
                if resp.status == 200:
                    res = json.loads(body.decode("utf-8", errors="replace"))
                    sent_counter[0] += 1
                    nav = res.get("navigation") or {}
                    inf = res.get("inference_ms") or {}
                    action = str(nav.get("action", "UNKNOWN"))
                    now = time.monotonic()
                    if action != last_action or (now - last_print) >= 1.5:
                        last_action = action
                        last_print = now
                        standoff = f"{nav['standoff_cm']:.0f}cm" if nav.get("standoff_cm") is not None else "--"
                        ver_ms = inf.get("verifier")
                        ver_part = f" | ver {ver_ms:4.0f}ms" if ver_ms is not None else ""
                        print(
                            f"[cam {hub.fps:4.1f} FPS | fire {inf.get('fire', 0):4.0f}ms{ver_part}] "
                            f"{action:<24} | L:{nav.get('motor_left_pct', 0):+4d}% R:{nav.get('motor_right_pct', 0):+4d}% | "
                            f"dist:{standoff:<6} | {nav.get('direction_text', '')}",
                            flush=True,
                        )
                else:
                    conn.close()
                    conn = None
            except Exception as exc:
                if conn is not None:
                    try:
                        conn.close()
                    except Exception:
                        pass
                    conn = None
                run_adb(adb, ["forward", f"tcp:{port}", f"tcp:{port}"], check=False)
                time.sleep(0.4)

            dt = time.monotonic() - t0
            if dt < ai_period:
                time.sleep(ai_period - dt)

        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass

    pusher_thread = threading.Thread(target=_unoq_ai_pusher, daemon=True)
    pusher_thread.start()

    cap_period = 1.0 / max(5.0, float(fps))
    t_start = time.monotonic()
    last_frame_t = t_start
    smooth_fps = 0.0

    try:
        while True:
            if duration_s is not None and (time.monotonic() - t_start) >= duration_s:
                break
            loop_t0 = time.monotonic()
            ok, frame = cap.read()
            if not ok or frame is None:
                time.sleep(0.02)
                continue

            now_t = time.monotonic()
            dt_f = max(1e-3, now_t - last_frame_t)
            last_frame_t = now_t
            inst_fps = 1.0 / dt_f
            smooth_fps = inst_fps if smooth_fps == 0 else (0.85 * smooth_fps + 0.15 * inst_fps)

            ok_enc, jpg = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 90])
            if ok_enc:
                hub.publish(jpg.tobytes(), frame.shape[1], frame.shape[0], smooth_fps)

            elapsed = time.monotonic() - loop_t0
            if elapsed < cap_period:
                time.sleep(cap_period - elapsed)
    except KeyboardInterrupt:
        print("\n[bridge] Stopped by user.")
    finally:
        stop_evt.set()
        hub.wake_all()
        pusher_thread.join(timeout=2.0)
        hd_server.shutdown()
        hd_server.server_close()
        cap.release()
        print(f"[bridge] Session ended ({hub.seq} HD frames captured, {sent_counter[0]} sent to Arduino UNO Q).")


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(description="PyroBot Arduino UNO Q Model Loader & Webcam USB Bridge")
    parser.add_argument("--deploy", action="store_true", help="Deploy app, STM32 sketch, offline ONNX Runtime, and local AI models to UNO Q")
    parser.add_argument("--bridge", action="store_true", help="Bridge the PC USB webcam (Logitech C925e) live to the UNO Q over USB")
    parser.add_argument("--load-model", type=Path, default=None, help="Push & hot-activate a local .onnx model onto the UNO Q")
    parser.add_argument("--role", choices=["fire", "obstacle"], default=None, help="Model role when using --load-model")
    parser.add_argument("--fire-model", type=Path, default=DEFAULT_FIRE_MODEL, help="Local Atharv fire detection .onnx model to deploy")
    parser.add_argument("--obstacle-model", type=Path, default=DEFAULT_OBSTACLE_MODEL, help="Local Atharv obstacle/person .onnx model to deploy")
    parser.add_argument("--verifier-model", type=Path, default=DEFAULT_VERIFIER_MODEL, help="Local Atharv v5 INT8 scene verifier .onnx model to deploy")
    parser.add_argument("--extra-model", type=Path, action="append", default=[], help="Additional .onnx model(s) to copy onto UNO Q")
    parser.add_argument("--wheels-dir", type=Path, default=DEFAULT_WHEELS_DIR, help="Offline ARM64 wheels directory (on D: drive)")
    parser.add_argument("--camera", type=int, default=None, help="PC webcam index (default: auto-select Logitech C925e)")
    parser.add_argument("--fps", type=float, default=30.0, help="HD webcam capture & local preview FPS (default: 30.0)")
    parser.add_argument("--ai-fps", type=float, default=5.0, help="Frames/sec pushed to UNO Q for on-device AI (default: 5.0)")
    parser.add_argument("--width", type=int, default=1280, help="Webcam capture width (default: 1280)")
    parser.add_argument("--height", type=int, default=720, help="Webcam capture height (default: 720)")
    parser.add_argument("--port", type=int, default=7000, help="UNO Q WebUI/API port forwarded over USB (default: 7000)")
    parser.add_argument("--hd-port", type=int, default=7001, help="Local 30 FPS HD MJPEG preview port (default: 7001)")
    parser.add_argument("--duration", type=float, default=None, help="Optional max seconds to stream (for smoke tests)")
    parser.add_argument("--skip-restart", action="store_true", help="Do not restart UNO Q app after --deploy")
    args = parser.parse_args()

    adb = find_adb()
    serial = ensure_uno_q_connected(adb)
    print(f"[uno-q] Connected Arduino UNO Q serial: {serial} (ADB: {adb})")

    did_action = False
    if args.deploy:
        did_action = True
        deploy_to_uno_q(
            adb,
            fire_model=args.fire_model if (args.fire_model and args.fire_model.is_file()) else None,
            obstacle_model=args.obstacle_model if (args.obstacle_model and args.obstacle_model.is_file()) else None,
            verifier_model=args.verifier_model if (args.verifier_model and args.verifier_model.is_file()) else None,
            extra_models=list(args.extra_model),
            wheels_dir=args.wheels_dir if args.wheels_dir.is_dir() else None,
            skip_restart=args.skip_restart,
        )

    if args.load_model is not None:
        did_action = True
        load_single_model(adb, args.load_model, port=args.port, role=args.role)

    if args.bridge or not did_action:
        run_webcam_bridge(
            adb,
            port=args.port,
            hd_stream_port=args.hd_port,
            camera_index=args.camera,
            fps=args.fps,
            ai_fps=args.ai_fps,
            width=args.width,
            height=args.height,
            duration_s=args.duration,
        )


if __name__ == "__main__":
    main()
