#!/usr/bin/env python3
"""Persistent auto-reconnecting Cloudflare HTTPS/WSS tunnel daemon for PyroBot UNO Q.

Installed on the UNO Q at `/home/arduino/bin/pyrobot-tunnel-daemon.py` and run on every boot
via `/etc/systemd/system/pyrobot-tunnel.service`. Acquires a fresh `trycloudflare.com` tunnel
URL on startup (or whenever the tunnel drops), verifies `/api/health`, and publishes the live
tunnel URL + LAN IP to the PyroBot discovery beacon so the Website and iOS app auto-reconnect
after every single Arduino reboot with zero manual steps.
"""
import json
import re
import socket
import subprocess
import threading
import time
import urllib.request

BEACON_URL = "https://ntfy.sh/pyrobot-unoq-ll2026-beacon-8e57288e"
CF_BIN = "/home/arduino/bin/cloudflared"
LOCAL_TARGET = "http://127.0.0.1:7000"
TUNNEL_RE = re.compile(r"https://[a-z0-9-]+\.trycloudflare\.com")


def get_lan_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "10.0.0.24"


def check_url_ok(url: str, timeout: float = 4.0) -> bool:
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            return r.status == 200
    except Exception:
        return False


def publish_beacon(tunnel_url: str) -> bool:
    lan_ip = get_lan_ip()
    payload = json.dumps({
        "url": tunnel_url,
        "lan_url": f"http://{lan_ip}:7000",
        "board": "Qualcomm Arduino UNO Q",
        "ts": int(time.time()),
    }).encode("utf-8")
    try:
        req = urllib.request.Request(
            BEACON_URL,
            data=payload,
            headers={"Content-Type": "text/plain", "Cache": "yes"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=8.0) as r:
            print(f"[pyrobot-tunnel] Published beacon -> {tunnel_url} (LAN {lan_ip}) HTTP {r.status}", flush=True)
            return r.status == 200
    except Exception as exc:
        print(f"[pyrobot-tunnel] Beacon publish failed: {exc}", flush=True)
        return False


def run_once() -> None:
    for _ in range(45):
        if check_url_ok(f"{LOCAL_TARGET}/api/health", timeout=2.0):
            break
        time.sleep(2.0)

    print("[pyrobot-tunnel] Starting cloudflared quick tunnel...", flush=True)
    proc = subprocess.Popen(
        [CF_BIN, "tunnel", "--no-autoupdate", "--url", LOCAL_TARGET],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
    )
    tunnel_url = None
    start_ts = time.monotonic()
    assert proc.stdout is not None

    try:
        while proc.poll() is None:
            line = proc.stdout.readline()
            if not line:
                time.sleep(0.1)
                if time.monotonic() - start_ts > 45:
                    break
                continue
            m = TUNNEL_RE.search(line)
            if m:
                tunnel_url = m.group(0)
                print(f"[pyrobot-tunnel] Acquired tunnel URL: {tunnel_url}", flush=True)
                try:
                    with open("/tmp/pyrobot_tunnel_url.txt", "w", encoding="utf-8") as fh:
                        fh.write(tunnel_url + "\n")
                except Exception:
                    pass
                break

        if not tunnel_url:
            print("[pyrobot-tunnel] Failed to acquire tunnel URL within 45s; restarting...", flush=True)
            return

        for _ in range(25):
            if proc.poll() is not None:
                return
            if check_url_ok(f"{tunnel_url}/api/health", timeout=4.0):
                break
            time.sleep(1.5)

        publish_beacon(tunnel_url)
        last_pub = time.monotonic()
        fail_streak = 0

        def _drain() -> None:
            try:
                for _ in proc.stdout:
                    pass
            except Exception:
                pass

        threading.Thread(target=_drain, daemon=True).start()

        while proc.poll() is None:
            time.sleep(20.0)
            if check_url_ok(f"{tunnel_url}/api/health", timeout=5.0):
                fail_streak = 0
            else:
                fail_streak += 1
                print(f"[pyrobot-tunnel] Health check miss {fail_streak}/4 for {tunnel_url}", flush=True)
                if fail_streak >= 4:
                    print("[pyrobot-tunnel] Tunnel unhealthy; recycling cloudflared...", flush=True)
                    return
            if time.monotonic() - last_pub >= 600.0:
                if publish_beacon(tunnel_url):
                    last_pub = time.monotonic()
    finally:
        try:
            proc.terminate()
            proc.wait(timeout=5)
        except Exception:
            try:
                proc.kill()
            except Exception:
                pass


def main() -> None:
    while True:
        try:
            run_once()
        except Exception as exc:
            print(f"[pyrobot-tunnel] Unexpected error: {exc}", flush=True)
        time.sleep(3.0)


if __name__ == "__main__":
    main()
