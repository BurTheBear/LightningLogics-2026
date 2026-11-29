#!/usr/bin/env python3
"""GPU WebGL2 Playwright E2E visual, layout, interaction & performance verification for PyroBot 3D showcase.

Upgraded for Round 2 & Section 7 verification:
  - Viewports: Desktop 1440x900, 1280x720, 1920x1080, Mobile 390x844 (touch emulation),
    prefers-reduced-motion: reduce, and JavaScript-disabled modes
  - 1) Zero console errors, zero console warnings (0 ReadPixels stalls, 0 HLSL X3595 warnings),
       zero pageerrors, zero HTTP 404s
  - 2) Mobile 390x844 checks:
       * In Action 3D viewport non-black luminance check (sampling upper 42% above #command-panel)
       * Mobile phone header .role-switcher visibility (Line chef / Supervisor)
       * Mobile hero Prototype No. 01 vs Hero CTA zero-collision rect check
       * Mobile How It's Built rover clearance check
       * Single-row header, min tap targets >= 44px, select font >= 16px, touch-action pan-y
  - 3) Thermal 482°C parity check (#vision-peak-temp AND #phone-ops-temp synced at 482°C
       across scenario switches + all 3 palettes: ironbow, white_hot, arctic)
  - 4) Phone Console Hold -> Deploy -> Blanket deployed -> .deploy-scrubber-row end-to-end check
  - 5) Wheel hover -> click -> X -> scroll -> hover other part test (desktop Hero & How It's Built + mobile touch)
  - 6) Initial hero transfer bytes (<1.5 MB, near-0 image bytes, 0 video bytes), LCP (<2.5 s),
       CLS (<0.05), long tasks >200ms after hero interactive, and desktop scroll FPS
  - 7) Zero scroll traps & zero clipping on .what-editorial and .why-showcase at 1280x720, 1440x900, 1920x1080

Usage:
    python scripts\\verify_visuals.py final
    python scripts\\verify_visuals.py final --url http://127.0.0.1:4190/
    python scripts\\verify_visuals.py final --headed --json-out _verify/visuals_report.json
"""

from __future__ import annotations

import argparse
import io
import json
import re
import sys
import time
from pathlib import Path
from typing import Any

from PIL import Image
from playwright.sync_api import Browser, Page, sync_playwright

DEFAULT_URL = "http://127.0.0.1:4190/"
DESKTOP_VIEWPORT = {"width": 1440, "height": 900}
DESKTOP_1280_VIEWPORT = {"width": 1280, "height": 720}
DESKTOP_1920_VIEWPORT = {"width": 1920, "height": 1080}
OG_VIEWPORT = {"width": 1200, "height": 630}
MOBILE_VIEWPORT = {"width": 390, "height": 844}
MOBILE_DPR = 2

GPU_CHROMIUM_ARGS = [
    "--use-gl=angle",
    "--use-angle=d3d11",
    "--enable-webgl",
    "--enable-webgl2",
    "--ignore-gpu-blocklist",
    "--autoplay-policy=no-user-gesture-required",
]

PERF_INIT_SCRIPT = """
(() => {
  window.__pyroPerf = {
    lcpMs: null,
    cls: 0,
    heroInteractiveAtMs: null,
    longTasksAfterHero: [],
  };
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        window.__pyroPerf.lcpMs = Math.round(entry.startTime * 100) / 100;
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) {
          window.__pyroPerf.cls = Math.round((window.__pyroPerf.cls + entry.value) * 10000) / 10000;
        }
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (
          window.__pyroPerf.heroInteractiveAtMs !== null &&
          entry.startTime >= window.__pyroPerf.heroInteractiveAtMs
        ) {
          window.__pyroPerf.longTasksAfterHero.push({
            start: Math.round(entry.startTime),
            duration: Math.round(entry.duration),
          });
        }
      }
    }).observe({ type: 'longtask', buffered: true });
  } catch {}
})();
"""


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Run Section 7 GPU Chromium visual, interaction, and performance verification."
    )
    parser.add_argument(
        "prefix",
        nargs="?",
        default="final",
        help="Filename prefix for screenshots (default: final).",
    )
    parser.add_argument(
        "--url",
        default=DEFAULT_URL,
        help=f"Target preview URL (default: {DEFAULT_URL}).",
    )
    parser.add_argument(
        "--out-dir",
        default=None,
        help="Output directory for PNGs (default: <project_root>/_verify).",
    )
    parser.add_argument(
        "--update-og",
        action="store_true",
        help="Also capture 1200x630 Open Graph screenshot to public/og-pyrobot.png.",
    )
    parser.add_argument(
        "--json-out",
        default=None,
        help="Optional path to write full JSON verification metrics.",
    )
    parser.add_argument(
        "--headed",
        action="store_true",
        help="Run Chromium in headed mode (real window) instead of headless GPU mode.",
    )
    return parser.parse_args()


def attach_error_listeners(
    page: Page,
    errors: list[str],
    label: str,
    warnings: list[str] | None = None,
    readpixels_warnings: list[str] | None = None,
    http_errors: list[str] | None = None,
    pageerrors: list[str] | None = None,
    hlsl_x3595_warnings: list[str] | None = None,
) -> None:
    def _on_console(msg: Any) -> None:
        text = msg.text or ""
        if msg.type == "error":
            errors.append(f"[{label} console.error] {text}")
        elif msg.type == "warning":
            entry = f"[{label} console.warning] {text}"
            if warnings is not None:
                warnings.append(entry)
            if readpixels_warnings is not None and re.search(
                r"readpixels|gpu\s+stall", text, re.IGNORECASE
            ):
                readpixels_warnings.append(entry)
            if hlsl_x3595_warnings is not None and re.search(
                r"x3595|gradient instruction used in a loop", text, re.IGNORECASE
            ):
                hlsl_x3595_warnings.append(entry)

    def _on_pageerror(err: Any) -> None:
        entry = f"[{label} pageerror] {err}"
        errors.append(entry)
        if pageerrors is not None:
            pageerrors.append(entry)

    def _on_response(resp: Any) -> None:
        if http_errors is None:
            return
        try:
            if resp.status >= 400:
                http_errors.append(f"[{label} HTTP {resp.status}] {resp.url}")
        except Exception:
            pass

    page.on("console", _on_console)
    page.on("pageerror", _on_pageerror)
    page.on("response", _on_response)


def wait_raf(page: Page, frames: int = 2) -> None:
    page.evaluate(
        """(n) => new Promise((resolve) => {
            let left = Math.max(1, n);
            const step = () => {
                if (--left <= 0) resolve();
                else requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
        })""",
        frames,
    )


def wait_boot_ready(page: Page, url: str, timeout_ms: int = 45_000) -> int:
    t0 = time.perf_counter()
    page.goto(url, wait_until="domcontentloaded", timeout=timeout_ms)
    page.wait_for_function(
        """() => {
            const preloaders = [
                document.getElementById('preloader'),
                document.getElementById('boot-loader'),
                ...Array.from(document.querySelectorAll('.preloader, .boot-loader')),
            ].filter(Boolean);
            const loaderDone = preloaders.every((el) => {
                if (el.hidden) return true;
                if (
                    el.classList.contains('is-ready') ||
                    el.classList.contains('is-done') ||
                    el.classList.contains('is-hidden')
                ) {
                    return true;
                }
                const cs = getComputedStyle(el);
                if (cs.display === 'none' || cs.visibility === 'hidden') return true;
                if (parseFloat(cs.opacity) <= 0.05) return true;
                if (cs.pointerEvents === 'none' && cs.clipPath && cs.clipPath.includes('100%')) {
                    return true;
                }
                return false;
            });
            const canvas = document.querySelector('#canvas-mount canvas');
            const canvasReady = Boolean(canvas && canvas.width > 0 && canvas.height > 0);
            return loaderDone && canvasReady;
        }""",
        timeout=timeout_ms,
    )
    hero_ms = round((time.perf_counter() - t0) * 1000)
    page.evaluate("() => document.fonts ? document.fonts.ready : Promise.resolve()")
    page.wait_for_timeout(850)
    wait_raf(page, 3)
    page.evaluate(
        """() => {
            if (window.__pyroPerf && window.__pyroPerf.heroInteractiveAtMs === null) {
                window.__pyroPerf.heroInteractiveAtMs = performance.now();
            }
        }"""
    )
    return hero_ms


def wait_scroll_settled(
    page: Page,
    min_wait_ms: int = 1_400,
    timeout_ms: int = 4_500,
) -> None:
    page.wait_for_timeout(min_wait_ms)
    deadline = time.perf_counter() + (timeout_ms / 1000.0)
    prev_y = page.evaluate("() => window.scrollY")
    stable_ticks = 0
    while time.perf_counter() < deadline:
        page.wait_for_timeout(120)
        cur_y = page.evaluate("() => window.scrollY")
        if abs(cur_y - prev_y) <= 1.0:
            stable_ticks += 1
            if stable_ticks >= 2:
                break
        else:
            stable_ticks = 0
        prev_y = cur_y
    wait_raf(page, 3)


def wait_reassemble_pct(page: Page, timeout_ms: int = 4_500) -> int:
    deadline = time.perf_counter() + (timeout_ms / 1000.0)
    prev_text = ""
    stable_ticks = 0
    while time.perf_counter() < deadline:
        text = page.locator("#hw-explode-val").inner_text().strip()
        if text and text == prev_text:
            stable_ticks += 1
            if stable_ticks >= 3:
                break
        else:
            stable_ticks = 0
        prev_text = text
        page.wait_for_timeout(150)

    match = re.search(r"-?\d+", prev_text)
    return int(match.group(0)) if match else -1


def measure_film_overlap_px(page: Page) -> float:
    return float(
        page.evaluate(
            """() => {
                const switcher = document.querySelector('.action-mode-switcher');
                const filmCard = document.querySelector('.action-film-card');
                if (!switcher || !filmCard) return -1;
                const swRect = switcher.getBoundingClientRect();
                const fcRect = filmCard.getBoundingClientRect();
                if (swRect.height <= 0 || fcRect.height <= 0) return -1;
                return Math.max(0, Math.round((swRect.bottom - fcRect.top) * 100) / 100);
            }"""
        )
    )


def measure_hero_wordmark_clear(page: Page) -> dict[str, Any]:
    return page.evaluate(
        """() => {
            const round2 = (v) => Math.round(v * 100) / 100;
            const hud = document.getElementById('hud-top');
            const wordmark = document.getElementById('hero-wordmark');
            if (!hud || !wordmark) {
                return { hudBottom: -1, wordmarkTop: -1, clearancePx: -1, clear: false };
            }
            const hudBottom = round2(hud.getBoundingClientRect().bottom);
            const spans = Array.from(wordmark.querySelectorAll('span')).filter((el) => {
                const r = el.getBoundingClientRect();
                return r.width > 0 && r.height > 0;
            });
            let wordmarkTop;
            if (spans.length > 0) {
                wordmarkTop = round2(
                    Math.min(...spans.map((el) => el.getBoundingClientRect().top))
                );
            } else {
                const wr = wordmark.getBoundingClientRect();
                const padTop = parseFloat(getComputedStyle(wordmark).paddingTop) || 0;
                wordmarkTop = round2(wr.top + padTop);
            }
            const clearancePx = round2(wordmarkTop - hudBottom);
            const clear = hudBottom > 0 && wordmarkTop >= hudBottom;
            return { hudBottom, wordmarkTop, clearancePx, clear };
        }"""
    )


def measure_data_flow_wifi_color(page: Page) -> dict[str, Any]:
    return page.evaluate(
        """() => {
            const expectedHex = '#0284c7';
            const expectedRgb = 'rgb(2, 132, 199)';
            const step02 =
                document.querySelector('#data-flow-steps .data-flow-step[data-flow-id="unoq-to-phone"]') ||
                document.querySelector('#data-flow-steps .data-flow-step[data-signal-buses*="wifi"]') ||
                document.querySelectorAll('#data-flow-steps .data-flow-step')[1];
            const dot = step02 ? step02.querySelector('.channel-dot') : null;
            if (!dot) {
                return {
                    found: false,
                    dotColor: '',
                    backgroundColor: '',
                    expectedHex,
                    expectedRgb,
                    matches: false,
                };
            }
            const cs = getComputedStyle(dot);
            const dotColor = (cs.getPropertyValue('--dot-color') || '').trim().toLowerCase();
            const backgroundColor = (cs.backgroundColor || '').trim().toLowerCase();
            const dotColorOk =
                dotColor === '' || dotColor === expectedHex || dotColor === expectedRgb;
            const bgOk = backgroundColor === expectedRgb;
            return {
                found: true,
                dotColor,
                backgroundColor,
                expectedHex,
                expectedRgb,
                matches: bgOk && dotColorOk,
            };
        }"""
    )


def measure_mobile_min_touch(page: Page) -> dict[str, Any]:
    return page.evaluate(
        """() => {
            const round2 = (v) => Math.round(v * 100) / 100;
            const isVisible = (el) => {
                if (!el) return false;
                let cur = el;
                while (cur && cur.nodeType === 1) {
                    const cs = getComputedStyle(cur);
                    if (
                        cs.display === 'none' ||
                        cs.visibility === 'hidden' ||
                        parseFloat(cs.opacity) === 0
                    ) {
                        return false;
                    }
                    cur = cur.parentElement;
                }
                const r = el.getBoundingClientRect();
                return r.width > 0 && r.height > 0;
            };

            const selectors = [
                '#btn-mobile-menu',
                '#mobile-menu-btn',
                '#btn-toggle-command',
                '.action-mode-pill',
                '#btn-confirm-deploy',
                '#command-close',
                '#btn-hold-dismiss',
                '#btn-mobile-sheet-toggle',
            ];

            const requiredWhenCollapsed = new Set([
                '#btn-toggle-command',
                '.action-mode-pill',
                '#btn-confirm-deploy',
                '#command-close',
            ]);

            const panel = document.getElementById('command-panel');
            const isCollapsed = Boolean(panel && !panel.classList.contains('is-mobile-expanded'));

            const bySelector = {};
            const skippedHidden = [];
            let minHeight = Infinity;
            let minSelector = null;
            let measuredCount = 0;

            for (const selector of selectors) {
                const els = Array.from(document.querySelectorAll(selector)).filter(isVisible);
                if (els.length === 0) {
                    if (isCollapsed && !requiredWhenCollapsed.has(selector)) {
                        skippedHidden.push(selector);
                    } else {
                        bySelector[selector] = null;
                    }
                    continue;
                }
                const localMin = Math.min(
                    ...els.map((el) => round2(el.getBoundingClientRect().height))
                );
                bySelector[selector] = localMin;
                measuredCount += els.length;
                if (localMin < minHeight) {
                    minHeight = localMin;
                    minSelector = selector;
                }
            }

            const confirmDeployPx =
                typeof bySelector['#btn-confirm-deploy'] === 'number'
                    ? bySelector['#btn-confirm-deploy']
                    : -1;

            return {
                minTouchPx: measuredCount > 0 && Number.isFinite(minHeight) ? round2(minHeight) : -1,
                minSelector,
                measuredCount,
                isCollapsed,
                confirmDeployPx,
                skippedHidden,
                bySelector,
            };
        }"""
    )


def measure_deploy_state(page: Page) -> dict[str, Any]:
    return page.evaluate(
        """() => {
            const isVisible = (el) => {
                if (!el) return false;
                const cs = getComputedStyle(el);
                if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) {
                    return false;
                }
                const r = el.getBoundingClientRect();
                return r.width > 0 && r.height > 0;
            };

            const isRowWrapped = (container) => {
                if (!container || !isVisible(container)) return false;
                const visibleChildren = Array.from(container.children).filter(isVisible);
                if (visibleChildren.length < 2) return false;
                const centers = visibleChildren.map((el) => {
                    const r = el.getBoundingClientRect();
                    return r.top + r.height / 2;
                });
                const verticalSpread = Math.max(...centers) - Math.min(...centers);
                const horizontalOverflow = container.scrollWidth > container.clientWidth + 2;
                return verticalSpread > 12 || horizontalOverflow;
            };

            const scrubberBar = document.getElementById('deploy-scrubber-bar');
            const scrubberVisible = Boolean(scrubberBar && !scrubberBar.hidden && isVisible(scrubberBar));
            const scrubberWrapped = isRowWrapped(scrubberBar);

            const footerTools = document.querySelector('#command-panel .cmd-footer-tools');
            const footerRowWrapped = isRowWrapped(footerTools);

            const slowMoCount = Array.from(
                document.querySelectorAll('#command-panel button')
            ).filter((btn) => {
                if (!isVisible(btn)) return false;
                const id = (btn.id || '').toLowerCase();
                const txt = (btn.textContent || '').trim();
                return (
                    id.includes('slow-mo') ||
                    btn.hasAttribute('data-slow-mo-toggle') ||
                    txt.includes('0.25')
                );
            }).length;

            const wifiLegendCount = document.querySelectorAll(
                '#signal-legend [data-signal-bus="wifi"]'
            ).length;

            const opsSepPillCount = Array.from(
                document.querySelectorAll('#phone-ops-strip .phone-ops-sep')
            ).filter((el) => {
                const cs = getComputedStyle(el);
                if (cs.display === 'none' || cs.visibility === 'hidden') return false;
                const bg = cs.backgroundColor || '';
                const hasBg = bg !== '' && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent';
                const hasBorder =
                    parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none';
                return hasBg || hasBorder;
            }).length;

            return {
                scrubberVisible,
                scrubberWrapped,
                footerRowWrapped,
                slowMoCount,
                wifiLegendCount,
                opsSepPillCount,
            };
        }"""
    )


def wait_mobile_panel_settled(page: Page, timeout_ms: int = 4_000) -> None:
    deadline = time.perf_counter() + (timeout_ms / 1000.0)
    prev_bottom = None
    stable_ticks = 0
    while time.perf_counter() < deadline:
        bottom = page.evaluate(
            """() => {
                const panel = document.getElementById('command-panel');
                return panel ? panel.getBoundingClientRect().bottom : -1;
            }"""
        )
        if prev_bottom is not None and abs(bottom - prev_bottom) <= 0.5:
            stable_ticks += 1
            if stable_ticks >= 3:
                break
        else:
            stable_ticks = 0
        prev_bottom = bottom
        page.wait_for_timeout(150)

    # Give #push-alert-canvas time to initialize & paint without calling getImageData
    # (repeated getImageData on a 2D canvas without willReadFrequently emits a Chrome warning)
    thumb_deadline = time.perf_counter() + 1.0
    while time.perf_counter() < thumb_deadline:
        ready = page.evaluate(
            """() => {
                const c = document.getElementById('push-alert-canvas');
                return Boolean(c && c.width > 0 && c.height > 0);
            }"""
        )
        if ready:
            break
        page.wait_for_timeout(100)
    page.wait_for_timeout(250)
    wait_raf(page, 3)


def measure_mobile_checks(page: Page) -> dict[str, Any]:
    return page.evaluate(
        """() => {
            const round2 = (v) => Math.round(v * 100) / 100;
            const mobileW = Math.max(
                document.documentElement.scrollWidth,
                document.body ? document.body.scrollWidth : 0
            );
            const hud = document.getElementById('hud-top');
            const switcher = document.querySelector('.action-mode-switcher');
            const panel = document.getElementById('command-panel');
            const alertBtn = document.getElementById('btn-confirm-deploy');
            const thumb = document.getElementById('push-alert-canvas');
            const zoneSelect = document.getElementById('phone-zone-select');

            const hudBottom = hud ? round2(hud.getBoundingClientRect().bottom) : -1;
            const switcherTop = switcher ? round2(switcher.getBoundingClientRect().top) : -1;
            const panelOpen = Boolean(
                panel &&
                (panel.classList.contains('is-open') || panel.classList.contains('is-visible'))
            );
            const panelBottom = panel ? round2(panel.getBoundingClientRect().bottom) : -1;
            const alertBtnBottom = alertBtn ? round2(alertBtn.getBoundingClientRect().bottom) : -1;
            let selectFontPx = -1;
            if (zoneSelect) {
                const parsedFontPx = parseFloat(getComputedStyle(zoneSelect).fontSize);
                if (Number.isFinite(parsedFontPx)) {
                    selectFontPx = round2(parsedFontPx);
                }
            }

            let thumbRect = null;
            if (thumb && thumb.width > 0 && thumb.height > 0) {
                const tr = thumb.getBoundingClientRect();
                if (tr.width > 0 && tr.height > 0) {
                    thumbRect = {
                        left: round2(tr.left),
                        top: round2(tr.top),
                        right: round2(tr.right),
                        bottom: round2(tr.bottom),
                    };
                }
            }

            return {
                mobileW,
                hudBottom,
                switcherTop,
                panelOpen,
                panelBottom,
                alertBtnBottom,
                thumbNonBlank: false,
                thumbRect,
                selectFontPx,
            };
        }"""
    )


def verify_ch5_pillar_lock(page: Page) -> bool:
    first_pillar = page.locator(".why-pillar").first
    if first_pillar.count() == 0:
        return False

    first_pillar.wait_for(state="visible", timeout=10_000)

    first_pillar.click()
    wait_raf(page, 2)
    locked = bool(
        page.evaluate(
            """() => {
                const el = document.querySelector('.why-pillar');
                if (!el) return false;
                return (
                    el.classList.contains('is-active') &&
                    el.getAttribute('aria-pressed') === 'true'
                );
            }"""
        )
    )

    first_pillar.click()
    wait_raf(page, 2)
    click_unlocked = bool(
        page.evaluate(
            """() => {
                const el = document.querySelector('.why-pillar');
                if (!el) return false;
                return (
                    !el.classList.contains('is-active') &&
                    el.getAttribute('aria-pressed') === 'false'
                );
            }"""
        )
    )

    first_pillar.click()
    wait_raf(page, 2)
    relocked = bool(
        page.evaluate(
            """() => {
                const el = document.querySelector('.why-pillar');
                if (!el) return false;
                return (
                    el.classList.contains('is-active') &&
                    el.getAttribute('aria-pressed') === 'true'
                );
            }"""
        )
    )

    page.keyboard.press("Escape")
    wait_raf(page, 2)
    escape_unlocked = bool(
        page.evaluate(
            """() => {
                const el = document.querySelector('.why-pillar');
                if (!el) return false;
                const callout = document.getElementById('component-callout');
                const calloutClosed = Boolean(callout && !callout.classList.contains('is-active'));
                return (
                    document.querySelectorAll('.why-pillar.is-active').length === 0 &&
                    !el.classList.contains('is-active') &&
                    el.getAttribute('aria-pressed') === 'false' &&
                    calloutClosed
                );
            }"""
        )
    )

    return locked and click_unlocked and relocked and escape_unlocked


def measure_ops_strip(page: Page) -> dict[str, Any]:
    return page.evaluate(
        """() => {
            const strip = document.getElementById('phone-ops-strip');
            const tempEl = document.getElementById('phone-ops-temp');
            if (!strip || !tempEl) {
                return {
                    found: false,
                    scrollWidth: -1,
                    clientWidth: -1,
                    noTruncation: false,
                    tempText: '',
                    has482C: false,
                    clean: false,
                };
            }
            const scrollWidth = strip.scrollWidth;
            const clientWidth = strip.clientWidth;
            const noTruncation = clientWidth > 0 && scrollWidth <= clientWidth + 2;
            const tempText = (tempEl.textContent || '').trim();
            const has482C = tempText.includes('482°C');
            return {
                found: true,
                scrollWidth,
                clientWidth,
                noTruncation,
                tempText,
                has482C,
                clean: noTruncation && has482C,
            };
        }"""
    )


def parse_temp_c(text: str | None) -> int | None:
    if not text:
        return None
    m = re.search(r"(-?\d+)\s*°\s*C", text)
    return int(m.group(1)) if m else None


def verify_thermal_palette_bar(page: Page) -> dict[str, Any]:
    """Verify Thermal 482°C parity across all 3 FLIR palettes (ironbow/white_hot/arctic) and 4 scenarios."""
    meta = page.evaluate(
        """() => {
            const row = document.getElementById('vision-palette-row');
            const canvas = document.getElementById('ai-vision-canvas');
            const clearPins = document.getElementById('btn-clear-thermal-pins');
            const rowVisible = (() => {
                if (!row || row.hidden) return false;
                const cs = getComputedStyle(row);
                if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) {
                    return false;
                }
                const r = row.getBoundingClientRect();
                return r.width > 0 && r.height > 0;
            })();
            return {
                visible: rowVisible,
                canvasWidth: canvas ? canvas.width : 0,
                canvasHeight: canvas ? canvas.height : 0,
                canvas768x432: Boolean(canvas && canvas.width === 768 && canvas.height === 432),
                clearPinsExists: Boolean(clearPins),
            };
        }"""
    )
    if not meta.get("visible"):
        return {
            **meta,
            "palettes": {},
            "scenarios": {},
            "allPalettesOk": False,
            "allScenariosSyncedOk": False,
            "fireRestoredImmediate482C": False,
            "fireRestoredSettled482C": False,
            "arcticActive": False,
            "ironbowRestored": False,
            "switchOk": False,
            "pass": False,
        }

    def read_temps() -> dict[str, Any]:
        return page.evaluate(
            """() => {
                const v = document.getElementById('vision-peak-temp');
                const p = document.getElementById('phone-ops-temp');
                return {
                    visionText: v ? (v.textContent || '').trim() : '',
                    phoneText: p ? (p.textContent || '').trim() : '',
                };
            }"""
        )

    # Ensure we start on fire scenario
    if is_locator_visible(page, "#vision-scen-fire"):
        page.locator("#vision-scen-fire").first.click()
        page.wait_for_timeout(450)
        wait_raf(page, 3)

    # 1. Cycle all 3 FLIR palettes: white_hot -> arctic -> ironbow (checking 482°C parity on each!)
    palettes_result: dict[str, Any] = {}
    for pal in ("white_hot", "arctic", "ironbow"):
        btn = page.locator(f'button[data-thermal-palette="{pal}"]').first
        if btn.count() == 0:
            palettes_result[pal] = {"found": False, "active": False, "synced482C": False}
            continue
        btn.click()
        page.wait_for_timeout(200)
        wait_raf(page, 2)
        st = page.evaluate(
            """(targetPal) => {
                const target = document.querySelector(`button[data-thermal-palette="${targetPal}"]`);
                const others = Array.from(document.querySelectorAll('button[data-thermal-palette]')).filter((b) => b !== target);
                const canvas = document.getElementById('ai-vision-canvas');
                const canvasPal = canvas ? (canvas.dataset.activeThermalPalette ?? canvas.dataset.thermalPalette ?? '') : '';
                const othersInactive = others.every((b) => !b.classList.contains('is-active'));
                return {
                    found: Boolean(target),
                    active: Boolean(
                        target &&
                        target.classList.contains('is-active') &&
                        target.getAttribute('aria-pressed') === 'true' &&
                        othersInactive &&
                        canvasPal === targetPal
                    ),
                    canvasPal,
                };
            }""",
            pal,
        )
        temps = read_temps()
        v_c = parse_temp_c(temps["visionText"])
        p_c = parse_temp_c(temps["phoneText"])
        synced_482 = v_c == 482 and p_c == 482
        palettes_result[pal] = {
            **st,
            "visionText": temps["visionText"],
            "phoneText": temps["phoneText"],
            "visionTempC": v_c,
            "phoneTempC": p_c,
            "synced482C": synced_482,
        }

    # 2. Cycle all 4 scenarios (clear -> decoy_plate -> steam_plume -> fire) and verify parity
    scenario_specs = [
        ("clear", "#vision-scen-clear", 15, 45),
        ("decoy_plate", "#vision-scen-decoy", 15, 50),
        ("steam_plume", "#vision-scen-steam", 75, 115),
        ("fire", "#vision-scen-fire", 482, 482),
    ]
    scenarios_result: dict[str, Any] = {}
    for key, sel, min_c, max_c in scenario_specs:
        if not is_locator_visible(page, sel):
            scenarios_result[key] = {"found": False, "pass": False}
            continue
        page.locator(sel).first.click()
        page.wait_for_timeout(200)
        wait_raf(page, 2)
        imm = read_temps()
        page.wait_for_timeout(750)
        wait_raf(page, 2)
        settled = read_temps()

        iv, ip = parse_temp_c(imm["visionText"]), parse_temp_c(imm["phoneText"])
        sv, sp = parse_temp_c(settled["visionText"]), parse_temp_c(settled["phoneText"])
        if key == "fire":
            imm_ok = iv == 482 and ip == 482
            settled_ok = sv == 482 and sp == 482
            parity_ok = settled_ok and imm_ok
        else:
            imm_ok = iv is not None and ip is not None and abs(iv - ip) <= 3
            settled_ok = (
                sv is not None
                and sp is not None
                and min_c <= sv <= max_c
                and min_c <= sp <= max_c
                and abs(sv - sp) <= 3
            )
            parity_ok = settled_ok
        scenarios_result[key] = {
            "found": True,
            "immediate": {**imm, "visionTempC": iv, "phoneTempC": ip, "ok": imm_ok},
            "settled": {**settled, "visionTempC": sv, "phoneTempC": sp, "ok": settled_ok},
            "pass": parity_ok,
        }

    all_palettes_ok = all(
        bool(palettes_result.get(k, {}).get("active")) and bool(palettes_result.get(k, {}).get("synced482C"))
        for k in ("ironbow", "white_hot", "arctic")
    )
    all_scenarios_ok = all(
        bool(scenarios_result.get(k, {}).get("pass"))
        for k in ("clear", "decoy_plate", "steam_plume", "fire")
    )
    fire_imm_482 = bool(scenarios_result.get("fire", {}).get("immediate", {}).get("ok"))
    fire_settled_482 = bool(scenarios_result.get("fire", {}).get("settled", {}).get("ok"))
    arctic_active = bool(palettes_result.get("arctic", {}).get("active"))
    ironbow_restored = bool(palettes_result.get("ironbow", {}).get("active"))
    white_hot_active = bool(palettes_result.get("white_hot", {}).get("active"))

    return {
        **meta,
        "palettes": palettes_result,
        "scenarios": scenarios_result,
        "whiteHotActive": white_hot_active,
        "arcticActive": arctic_active,
        "ironbowRestored": ironbow_restored,
        "allPalettesOk": all_palettes_ok,
        "allScenariosSyncedOk": all_scenarios_ok,
        "fireRestoredImmediate482C": fire_imm_482,
        "fireRestoredSettled482C": fire_settled_482,
        "switchOk": white_hot_active and arctic_active and ironbow_restored,
        "pass": bool(meta["canvas768x432"] and meta["clearPinsExists"] and all_palettes_ok and all_scenarios_ok),
    }


def is_locator_visible(page: Page, selector: str) -> bool:
    try:
        loc = page.locator(selector).first
        return loc.count() > 0 and loc.is_visible()
    except Exception:
        return False


def is_locator_in_viewport(page: Page, selector: str) -> bool:
    try:
        return bool(
            page.evaluate(
                """(sel) => {
                    const el = document.querySelector(sel);
                    if (!el) return false;
                    const cs = getComputedStyle(el);
                    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.05) {
                        return false;
                    }
                    const r = el.getBoundingClientRect();
                    return (
                        r.width > 0 &&
                        r.height > 0 &&
                        r.top >= -1 &&
                        r.left >= -1 &&
                        r.bottom <= window.innerHeight + 1 &&
                        r.right <= window.innerWidth + 1
                    );
                }""",
                selector,
            )
        )
    except Exception:
        return False


def open_mobile_menu_if_present(page: Page) -> bool:
    for sel in (
        "#btn-mobile-menu",
        "#mobile-menu-btn",
        "#nav-menu-toggle",
        "[data-mobile-menu-toggle]",
        ".mobile-menu-btn",
        '#hud-top button[aria-label*="menu" i]',
    ):
        if is_locator_in_viewport(page, sel):
            page.locator(sel).first.click()
            page.wait_for_timeout(320)
            wait_raf(page, 2)
            return True
    return False


def navigate_to_chapter(page: Page, chapter: str, is_mobile: bool = False) -> bool:
    nav_map: dict[str, tuple[list[str], str, float]] = {
        "hero": (
            ["#brand-reset", "#nav-meet-pyro", '.chapter-dot[data-chapter="meet-pyro"]'],
            "#meet-pyro",
            0.0,
        ),
        "what": (
            [
                "#nav-what-is-pyro",
                'a[href="#what-stage"]',
                'a[href="#what-is-pyro"]',
                '.mobile-nav-link[data-chapter="what-is-pyro"]',
                '.chapter-dot[data-chapter="what-is-pyro"]',
            ],
            "#what-is-pyro",
            0.18,
        ),
        "build": (
            [
                "#nav-how-built",
                'a[href="#build-stage"]',
                'a[href="#how-built"]',
                '.mobile-nav-link[data-chapter="how-built"]',
                '.chapter-dot[data-chapter="how-built"]',
            ],
            "#how-built",
            0.42,
        ),
        "action": (
            [
                "#nav-in-action",
                'a[href="#action-stage"]',
                'a[href="#in-action"]',
                '.mobile-nav-link[data-chapter="in-action"]',
                '.chapter-dot[data-chapter="in-action"]',
            ],
            "#in-action",
            0.74,
        ),
        "why": (
            [
                "#nav-why-pyro",
                'a[href="#why-stage"]',
                'a[href="#why-pyro"]',
                '.mobile-nav-link[data-chapter="why-pyro"]',
                '.chapter-dot[data-chapter="why-pyro"]',
            ],
            "#why-pyro",
            0.94,
        ),
    }
    selectors, hash_target, fallback_ratio = nav_map[chapter]
    if is_mobile:
        clicked = False
        if chapter == "hero":
            if is_locator_in_viewport(page, "#brand-reset"):
                page.locator("#brand-reset").first.click()
                clicked = True
        else:
            for sel in selectors:
                if is_locator_in_viewport(page, sel):
                    page.locator(sel).first.click()
                    clicked = True
                    break
            if not clicked and open_mobile_menu_if_present(page):
                for sel in selectors:
                    if is_locator_in_viewport(page, sel):
                        page.locator(sel).first.click()
                        clicked = True
                        break
        if clicked:
            wait_scroll_settled(page, min_wait_ms=1_200)
            return True
    else:
        for sel in selectors:
            if is_locator_in_viewport(page, sel):
                page.locator(sel).first.click()
                wait_scroll_settled(page, min_wait_ms=1_200)
                return True

    # Fallback: use native hash routing (triggers main.ts hashchange -> scrollToChapter via Lenis)
    page.evaluate(
        """(arg) => {
            const { hashTarget, ratio } = arg;
            if (window.location.hash !== hashTarget) {
                window.location.hash = hashTarget;
                window.dispatchEvent(new HashChangeEvent('hashchange'));
            } else {
                const bl = document.getElementById('build-log');
                const stageMax = bl
                    ? Math.max(0, bl.offsetTop - window.innerHeight)
                    : Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
                window.scrollTo({ top: Math.round(stageMax * ratio), behavior: 'instant' });
            }
        }""",
        {"hashTarget": hash_target, "ratio": fallback_ratio},
    )
    wait_scroll_settled(page, min_wait_ms=1_200)
    return True


def rect_intersection(a: dict[str, Any] | None, b: dict[str, Any] | None) -> dict[str, Any]:
    if not a or not b:
        return {"overlapX": 0.0, "overlapY": 0.0, "overlapArea": 0.0, "collides": False}
    ox = max(0.0, min(float(a["right"]), float(b["right"])) - max(float(a["left"]), float(b["left"])))
    oy = max(0.0, min(float(a["bottom"]), float(b["bottom"])) - max(float(a["top"]), float(b["top"])))
    area = round(ox * oy, 2)
    return {
        "overlapX": round(ox, 2),
        "overlapY": round(oy, 2),
        "overlapArea": area,
        "collides": area > 0.5,
    }


def sample_image_region_luminance(
    png_bytes: bytes,
    y0_css: float,
    y1_css: float,
    dpr: float = 1.0,
    x0_css: float = 0.0,
    x1_css: float | None = None,
) -> dict[str, Any]:
    img = Image.open(io.BytesIO(png_bytes)).convert("RGB")
    aw, ah = img.size
    y0 = max(0, min(ah, int(round(y0_css * dpr))))
    y1 = max(y0, min(ah, int(round(y1_css * dpr))))
    x0 = max(0, min(aw, int(round(x0_css * dpr))))
    x1 = aw if x1_css is None else max(x0, min(aw, int(round(x1_css * dpr))))
    if y1 <= y0 or x1 <= x0:
        return {
            "samplePixels": 0,
            "meanLum": 0.0,
            "maxLum": 0.0,
            "brightPixelRatio": 0.0,
            "warmFirePixels": 0,
            "nonBlackMinYCss": None,
            "nonBlackMaxYCss": None,
            "nonBlackHeightCss": 0.0,
            "bottomBandBrightRatio": 0.0,
            "bandCssY": [round(y0 / dpr, 1), round(y1 / dpr, 1)],
        }

    step = max(1, int(round(dpr)))
    lum_sum = 0.0
    max_lum = 0.0
    sample_pixels = 0
    bright_pixels = 0
    warm_fire_pixels = 0
    nonblack_rows: list[int] = []
    bottom_edge_start = max(y0, y1 - int(round(12 * dpr)))
    bottom_samples = 0
    bottom_bright = 0

    for y in range(y0, y1, step):
        row_bright = 0
        for x in range(x0, x1, step):
            r, g, b = img.getpixel((x, y))
            lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
            lum_sum += lum
            if lum > max_lum:
                max_lum = lum
            sample_pixels += 1
            if lum > 18.0:
                bright_pixels += 1
                row_bright += 1
            if r > 140 and r > b + 45:
                warm_fire_pixels += 1
            if y >= bottom_edge_start:
                bottom_samples += 1
                if lum > 24.0:
                    bottom_bright += 1
        if row_bright >= 4:
            nonblack_rows.append(y)

    min_y_css = round(min(nonblack_rows) / dpr, 1) if nonblack_rows else None
    max_y_css = round(max(nonblack_rows) / dpr, 1) if nonblack_rows else None
    height_css = round((max_y_css - min_y_css), 1) if (min_y_css is not None and max_y_css is not None) else 0.0

    return {
        "samplePixels": sample_pixels,
        "meanLum": round(lum_sum / max(1, sample_pixels), 2),
        "maxLum": round(max_lum, 2),
        "brightPixelRatio": round(bright_pixels / max(1, sample_pixels), 4),
        "warmFirePixels": warm_fire_pixels,
        "nonBlackMinYCss": min_y_css,
        "nonBlackMaxYCss": max_y_css,
        "nonBlackHeightCss": height_css,
        "bottomBandBrightRatio": round(bottom_bright / max(1, bottom_samples), 4),
        "bandCssY": [round(y0 / dpr, 1), round(y1 / dpr, 1)],
    }


def measure_desktop_scroll_fps(page: Page) -> dict[str, Any]:
    """Sample real rAF frame deltas while smoothly scrolling across desktop chapters."""
    navigate_to_chapter(page, "hero")
    page.wait_for_timeout(350)
    page.evaluate(
        """() => {
            window.__pyroFpsSamples = [];
            window.__pyroFpsRunning = true;
            let last = performance.now();
            const tick = (now) => {
                if (!window.__pyroFpsRunning) return;
                const dt = now - last;
                last = now;
                if (dt > 0 && dt < 500) {
                    window.__pyroFpsSamples.push(Math.round(dt * 100) / 100);
                }
                requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
        }"""
    )
    page.mouse.move(720, 450)
    for _ in range(8):
        page.mouse.wheel(0, 560)
        page.wait_for_timeout(200)
    page.wait_for_timeout(350)
    result = page.evaluate(
        """() => {
            window.__pyroFpsRunning = false;
            const s = (window.__pyroFpsSamples || []).slice().sort((a, b) => a - b);
            if (s.length === 0) {
                return { sampleCount: 0, avgFps: 0, medianFps: 0, p50Ms: 0, p95Ms: 0, droppedOver50ms: 0 };
            }
            const avgMs = s.reduce((a, b) => a + b, 0) / s.length;
            const p50 = s[Math.floor(s.length * 0.5)];
            const p95 = s[Math.min(s.length - 1, Math.floor(s.length * 0.95))];
            const dropped = s.filter((v) => v > 50).length;
            return {
                sampleCount: s.length,
                avgFps: Math.round((1000 / Math.max(avgMs, 1)) * 10) / 10,
                medianFps: Math.round((1000 / Math.max(p50, 1)) * 10) / 10,
                p50Ms: Math.round(p50 * 10) / 10,
                p95Ms: Math.round(p95 * 10) / 10,
                droppedOver50ms: dropped,
            };
        }"""
    )
    return result


def audit_panel_no_scroll_trap(page: Page, selector: str) -> dict[str, Any]:
    metrics = page.evaluate(
        """(sel) => {
            const round2 = (v) => Math.round(v * 100) / 100;
            const el = document.querySelector(sel);
            if (!el) return { found: false };
            const cs = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            const vh = window.innerHeight;
            const vw = window.innerWidth;
            const hasLenisPrevent = el.hasAttribute('data-lenis-prevent');
            const overflowY = cs.overflowY;
            const hasInnerScrollCss = overflowY === 'auto' || overflowY === 'scroll';
            const innerOverflowPx = Math.max(0, Math.round(el.scrollHeight - el.clientHeight));
            const panelFitsViewport = r.top >= -2 && r.bottom <= vh + 2 && r.left >= -2 && r.right <= vw + 2;

            const clippedChildren = [];
            for (const child of el.querySelectorAll('h1, h2, h3, p, a, button, li, dt, dd')) {
                const ccs = getComputedStyle(child);
                if (ccs.display === 'none' || ccs.visibility === 'hidden' || parseFloat(ccs.opacity) === 0) continue;
                const cr = child.getBoundingClientRect();
                if (cr.width <= 0 || cr.height <= 0) continue;
                if (cr.bottom > r.bottom + 3 || cr.top < r.top - 3 || cr.bottom > vh + 2 || cr.top < -2) {
                    clippedChildren.push({
                        tag: child.tagName.toLowerCase(),
                        id: child.id || '',
                        text: (child.textContent || '').trim().slice(0, 48),
                    });
                }
            }
            return {
                found: true,
                rect: {
                    left: round2(r.left),
                    top: round2(r.top),
                    right: round2(r.right),
                    bottom: round2(r.bottom),
                },
                hasLenisPrevent,
                overflowY,
                hasInnerScrollCss,
                innerOverflowPx,
                panelFitsViewport,
                clippedChildren,
            };
        }""",
        selector,
    )
    if not metrics.get("found"):
        return {"selector": selector, "found": False, "pass": False}

    rect = metrics["rect"]
    cx = (rect["left"] + rect["right"]) / 2.0
    cy = (rect["top"] + rect["bottom"]) / 2.0
    sinfo = page.evaluate(
        "() => ({ y: window.scrollY, maxY: Math.max(0, document.documentElement.scrollHeight - window.innerHeight) })"
    )
    y0 = float(sinfo["y"])
    delta = 420 if (float(sinfo["maxY"]) - y0) > 120 else -420
    page.mouse.move(cx, cy)
    wait_raf(page, 2)
    page.mouse.wheel(0, delta)
    page.wait_for_timeout(500)
    wait_raf(page, 2)
    y1 = float(page.evaluate("() => window.scrollY"))
    moved = round(abs(y1 - y0), 2)
    page.evaluate("(y) => window.scrollTo({ top: y, behavior: 'instant' })", y0)
    wait_raf(page, 2)

    passed = (
        not metrics["hasLenisPrevent"]
        and not metrics["hasInnerScrollCss"]
        and metrics["innerOverflowPx"] <= 2
        and metrics["panelFitsViewport"]
        and len(metrics["clippedChildren"]) == 0
        and moved >= 30.0
    )
    return {
        "selector": selector,
        **metrics,
        "wheelMovedPx": moved,
        "pass": passed,
    }


def scan_canvas_for_parts(
    page: Page,
    find_wheel: bool = True,
    find_other: bool = True,
) -> dict[str, Any]:
    box = page.evaluate(
        """() => {
            const el = document.querySelector('#canvas-mount canvas') || document.getElementById('canvas-mount');
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: r.left, y: r.top, w: r.width, h: r.height };
        }"""
    )
    if not box or box["w"] <= 0 or box["h"] <= 0:
        return {"wheel": None, "other": None, "seenNames": []}

    wheel_hit: dict[str, Any] | None = None
    other_hit: dict[str, Any] | None = None
    seen_names: list[str] = []

    xs = [box["x"] + box["w"] * (0.28 + 0.044 * i) for i in range(11)]
    ys = [box["y"] + box["h"] * (0.74 - 0.042 * j) for j in range(11)]
    for y in ys:
        for x in xs:
            page.mouse.move(x, y)
            wait_raf(page, 2)
            res = page.evaluate(
                """() => {
                    const callout = document.getElementById('component-callout');
                    const nameEl = document.getElementById('callout-name');
                    return {
                        active: Boolean(callout && callout.classList.contains('is-active')),
                        name: nameEl ? (nameEl.textContent || '').trim() : '',
                    };
                }"""
            )
            if not res["active"] or not res["name"]:
                continue
            name = str(res["name"])
            if name not in seen_names:
                seen_names.append(name)
            if "wheel" in name.lower() and wheel_hit is None:
                wheel_hit = {"x": round(x, 1), "y": round(y, 1), "name": name}
            elif "wheel" not in name.lower() and other_hit is None:
                other_hit = {"x": round(x, 1), "y": round(y, 1), "name": name}
            if (not find_wheel or wheel_hit is not None) and (
                not find_other or other_hit is not None
            ):
                return {"wheel": wheel_hit, "other": other_hit, "seenNames": seen_names}
    return {"wheel": wheel_hit, "other": other_hit, "seenNames": seen_names}


def _run_single_desktop_wheel_flow(page: Page, start_chapter: str) -> dict[str, Any]:
    """Single desktop wheel hover -> click -> X close -> scroll -> hover another part flow."""
    navigate_to_chapter(page, start_chapter)
    page.wait_for_timeout(350)
    scan = scan_canvas_for_parts(page, find_wheel=True, find_other=True)
    wheel_pt = scan["wheel"]
    other_pt = scan["other"]
    if wheel_pt is None and start_chapter == "hero":
        navigate_to_chapter(page, "what")
        scan = scan_canvas_for_parts(page, find_wheel=True, find_other=True)
        wheel_pt = scan["wheel"]
        other_pt = scan["other"]

    if wheel_pt is None:
        return {
            "chapter": start_chapter,
            "foundWheelOnCanvas": False,
            "seenNames": scan["seenNames"],
            "pass": False,
        }

    def read_state() -> dict[str, Any]:
        return page.evaluate(
            """() => {
                const c = document.getElementById('component-callout');
                const n = document.getElementById('callout-name');
                const d = document.getElementById('spec-drawer');
                return {
                    calloutActive: Boolean(c && c.classList.contains('is-active')),
                    calloutName: n ? (n.textContent || '').trim() : '',
                    drawerOpen: Boolean(d && !d.hidden && d.classList.contains('is-open')),
                };
            }"""
        )

    page.mouse.move(wheel_pt["x"], wheel_pt["y"])
    page.wait_for_timeout(200)
    hover_before = read_state()

    page.mouse.click(wheel_pt["x"], wheel_pt["y"])
    page.wait_for_timeout(320)

    x_via = "none"
    for sel, lbl in (
        ("#spec-drawer.is-open #spec-drawer-close", "spec-drawer-close"),
        ("#spec-drawer-close", "spec-drawer-close"),
        ("#callout-mobile-close", "callout-close"),
        ('#component-callout button[aria-label*="Close" i]', "callout-close"),
        ('#component-callout button[aria-label*="Dismiss" i]', "callout-close"),
    ):
        if is_locator_visible(page, sel):
            page.locator(sel).first.click()
            page.wait_for_timeout(250)
            x_via = lbl
            break
    if x_via == "none":
        page.keyboard.press("Escape")
        page.wait_for_timeout(250)
        x_via = "escape-fallback"

    page.mouse.move(28, 120)
    page.wait_for_timeout(180)
    state_after_x = read_state()

    for _ in range(3):
        page.mouse.wheel(0, 380)
        page.wait_for_timeout(220)
    wait_scroll_settled(page, min_wait_ms=700)
    state_after_scroll = read_state()
    stuck_on_wheels = (
        state_after_scroll["calloutActive"]
        and "wheel" in state_after_scroll["calloutName"].lower()
    )

    scan_after = scan_canvas_for_parts(page, find_wheel=False, find_other=True)
    other_after = scan_after["other"]
    if other_after is None and other_pt is not None:
        navigate_to_chapter(page, start_chapter)
        page.mouse.move(other_pt["x"], other_pt["y"])
        page.wait_for_timeout(250)
        st = read_state()
        if st["calloutActive"] and st["calloutName"] and "wheel" not in st["calloutName"].lower():
            other_after = {"x": other_pt["x"], "y": other_pt["y"], "name": st["calloutName"]}

    passed = (
        hover_before["calloutActive"]
        and "wheel" in hover_before["calloutName"].lower()
        and x_via in ("spec-drawer-close", "callout-close")
        and not state_after_x["calloutActive"]
        and not state_after_x["drawerOpen"]
        and not stuck_on_wheels
        and not state_after_scroll["calloutActive"]
        and other_after is not None
    )
    return {
        "chapter": start_chapter,
        "foundWheelOnCanvas": True,
        "wheelHit": wheel_pt,
        "xClosedVia": x_via,
        "stateAfterX": state_after_x,
        "stateAfterScroll": state_after_scroll,
        "stuckOnWheelsAfterScroll": stuck_on_wheels,
        "hoveredOtherPartAfterScroll": other_after,
        "pass": passed,
    }


def run_wheel_hover_bug_test(page: Page) -> dict[str, Any]:
    """Exact E2E test for wheel hover -> click -> X close -> scroll -> hover another part (Hero AND How It's Built)."""
    hero_flow = _run_single_desktop_wheel_flow(page, "hero")
    build_flow = _run_single_desktop_wheel_flow(page, "build")
    return {
        "heroFlow": hero_flow,
        "buildFlow": build_flow,
        "pass": bool(hero_flow.get("pass") and build_flow.get("pass")),
    }


def run_wheel_hover_bug_test_mobile(page: Page) -> dict[str, Any]:
    """Mobile touch E2E test: tap wheel -> X close -> touch scroll -> tap another non-wheel part."""
    navigate_to_chapter(page, "hero", is_mobile=True)
    page.wait_for_timeout(400)

    def read_state() -> dict[str, Any]:
        return page.evaluate(
            """() => {
                const c = document.getElementById('component-callout');
                const n = document.getElementById('callout-name');
                const d = document.getElementById('spec-drawer');
                return {
                    calloutActive: Boolean(c && c.classList.contains('is-active')),
                    calloutName: n ? (n.textContent || '').trim() : '',
                    drawerOpen: Boolean(d && !d.hidden && d.classList.contains('is-open')),
                };
            }"""
        )

    def dismiss_if_open() -> str:
        for sel, lbl in (
            ("#spec-drawer.is-open #spec-drawer-close", "spec-drawer-close"),
            ("#callout-mobile-close", "callout-close"),
            ('#component-callout button[aria-label*="Close" i]', "callout-close"),
            ('#component-callout button[aria-label*="Dismiss" i]', "callout-close"),
        ):
            if is_locator_in_viewport(page, sel):
                page.locator(sel).first.tap()
                page.wait_for_timeout(240)
                return lbl
        return "none"

    box = page.evaluate(
        """() => {
            const el = document.querySelector('#canvas-mount canvas') || document.getElementById('canvas-mount');
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: r.left, y: r.top, w: r.width, h: r.height };
        }"""
    )
    if not box or box["w"] <= 0 or box["h"] <= 0:
        return {"foundWheelOnCanvas": False, "pass": False}

    wheel_pt: dict[str, Any] | None = None
    other_pt: dict[str, Any] | None = None
    seen: list[str] = []

    # Probe mobile hero robot region (lower-mid chassis & wheels -> upper arm)
    xs = [box["x"] + box["w"] * (0.14 + 0.09 * i) for i in range(9)]
    ys = [box["y"] + box["h"] * (0.64 - 0.045 * j) for j in range(9)]
    for y in ys:
        for x in xs:
            page.touchscreen.tap(x, y)
            page.wait_for_timeout(160)
            st = read_state()
            if not st["calloutActive"] or not st["calloutName"]:
                continue
            name = str(st["calloutName"])
            if name not in seen:
                seen.append(name)
            if "wheel" in name.lower() and wheel_pt is None:
                wheel_pt = {"x": round(x, 1), "y": round(y, 1), "name": name}
                break
            elif "wheel" not in name.lower() and other_pt is None:
                other_pt = {"x": round(x, 1), "y": round(y, 1), "name": name}
            dismiss_if_open()
        if wheel_pt is not None:
            break

    if wheel_pt is None:
        return {"foundWheelOnCanvas": False, "seenNames": seen, "pass": False}

    # Ensure wheel callout is active, then dismiss via X tap
    x_via = dismiss_if_open()
    page.wait_for_timeout(220)
    state_after_x = read_state()

    # Real vertical touch swipe scroll down on mobile
    cdp = page.context.new_cdp_session(page)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": 195, "y": 520, "id": 1}]})
    for step in range(1, 9):
        cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": 195, "y": 520 - step * 35, "id": 1}]})
        page.wait_for_timeout(18)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    wait_scroll_settled(page, min_wait_ms=800)
    state_after_scroll = read_state()
    stuck_on_wheels = (
        state_after_scroll["calloutActive"]
        and "wheel" in state_after_scroll["calloutName"].lower()
    )

    # Return to hero if needed or tap another part in current view
    other_after: dict[str, Any] | None = None
    for y in [box["y"] + box["h"] * (0.48 - 0.045 * j) for j in range(6)]:
        for x in [box["x"] + box["w"] * (0.25 + 0.1 * i) for i in range(6)]:
            page.touchscreen.tap(x, y)
            page.wait_for_timeout(160)
            st = read_state()
            if st["calloutActive"] and st["calloutName"] and "wheel" not in st["calloutName"].lower():
                other_after = {"x": round(x, 1), "y": round(y, 1), "name": st["calloutName"]}
                break
        if other_after is not None:
            break
    if other_after is None and other_pt is not None:
        navigate_to_chapter(page, "hero", is_mobile=True)
        page.touchscreen.tap(other_pt["x"], other_pt["y"])
        page.wait_for_timeout(200)
        st = read_state()
        if st["calloutActive"] and st["calloutName"] and "wheel" not in st["calloutName"].lower():
            other_after = {"x": other_pt["x"], "y": other_pt["y"], "name": st["calloutName"]}

    # Clean up callout after mobile wheel test
    dismiss_if_open()

    passed = (
        x_via in ("callout-close", "spec-drawer-close")
        and not state_after_x["calloutActive"]
        and not state_after_x["drawerOpen"]
        and not stuck_on_wheels
        and not state_after_scroll["calloutActive"]
        and other_after is not None
    )
    return {
        "foundWheelOnCanvas": True,
        "wheelHit": wheel_pt,
        "xClosedVia": x_via,
        "stateAfterX": state_after_x,
        "stateAfterScroll": state_after_scroll,
        "stuckOnWheelsAfterScroll": stuck_on_wheels,
        "tappedOtherPartAfterScroll": other_after,
        "seenNames": seen,
        "pass": passed,
    }


def verify_phone_console_hold_to_deploy(page: Page) -> dict[str, Any]:
    """End-to-end Phone Console flow: Hold -> Holding copy -> Deploy blanket -> Blanket deployed -> .deploy-scrubber-row."""
    page.locator("#action-mode-3d").click()
    page.wait_for_selector("#command-panel.is-open", timeout=10_000)
    page.wait_for_timeout(450)

    # Step 1: Click Hold (#btn-hold-dismiss)
    hold_clicked = False
    holding_copy_ok = False
    if is_locator_visible(page, "#btn-hold-dismiss"):
        page.locator("#btn-hold-dismiss").first.click()
        hold_clicked = True
        page.wait_for_timeout(400)
        wait_raf(page, 2)
        holding_copy_ok = bool(
            page.evaluate(
                """() => {
                    const panel = document.getElementById('command-panel');
                    const banner = document.getElementById('phone-state-banner');
                    const txt = ((banner?.textContent || '') + ' ' + (panel?.textContent || '')).toLowerCase();
                    return txt.includes('holding. pyro is still watching') || txt.includes('holding');
                }"""
            )
        )

    # Step 2: Deploy blanket from post-Hold banner (#phone-state-banner-action) or #btn-confirm-deploy
    deploy_clicked_via = "none"
    for sel, lbl in (
        ("#phone-state-banner-action", "state-banner-action"),
        ("#btn-confirm-deploy", "push-alert-confirm"),
    ):
        if is_locator_visible(page, sel):
            page.locator(sel).first.click()
            deploy_clicked_via = lbl
            break

    deploying_seen = False
    scrubber_row_ok = False
    blanket_deployed_text_ok = False
    if deploy_clicked_via != "none":
        page.wait_for_timeout(250)
        deploying_seen = bool(
            page.evaluate(
                """() => {
                    const panel = document.getElementById('command-panel');
                    const txt = (panel?.textContent || '').toLowerCase();
                    return txt.includes('deploying') || txt.includes('blanket deployed');
                }"""
            )
        )
        try:
            page.wait_for_function(
                """() => {
                    const bar = document.getElementById('deploy-scrubber-bar');
                    const row = bar ? bar.querySelector('.deploy-scrubber-row') : null;
                    return Boolean(bar && !bar.hidden && row && getComputedStyle(bar).display !== 'none');
                }""",
                timeout=18_000,
            )
            page.wait_for_timeout(650)
            wait_raf(page, 3)
            final_check = page.evaluate(
                """() => {
                    const bar = document.getElementById('deploy-scrubber-bar');
                    const row = bar ? bar.querySelector('.deploy-scrubber-row') : null;
                    const panel = document.getElementById('command-panel');
                    const banner = document.getElementById('phone-state-banner');
                    const txt = ((banner?.textContent || '') + ' ' + (panel?.textContent || ''));
                    const rowRect = row ? row.getBoundingClientRect() : null;
                    return {
                        scrubberRowVisible: Boolean(rowRect && rowRect.width > 0 && rowRect.height > 0),
                        blanketDeployedOk: /blanket deployed/i.test(txt),
                        bannerText: banner ? (banner.textContent || '').trim() : '',
                    };
                }"""
            )
            scrubber_row_ok = bool(final_check["scrubberRowVisible"])
            blanket_deployed_text_ok = bool(final_check["blanketDeployedOk"])
        except Exception:
            scrubber_row_ok = False
            blanket_deployed_text_ok = False

    deploy_state = measure_deploy_state(page)
    passed = (
        hold_clicked
        and holding_copy_ok
        and deploy_clicked_via != "none"
        and blanket_deployed_text_ok
        and scrubber_row_ok
        and bool(deploy_state.get("scrubberVisible"))
        and not bool(deploy_state.get("scrubberWrapped"))
        and not bool(deploy_state.get("footerRowWrapped"))
    )
    return {
        "holdClicked": hold_clicked,
        "holdingCopyOk": holding_copy_ok,
        "deployClickedVia": deploy_clicked_via,
        "deployingSeen": deploying_seen,
        "blanketDeployedTextOk": blanket_deployed_text_ok,
        "scrubberRowOk": scrubber_row_ok,
        "deployState": deploy_state,
        "pass": passed,
    }


def verify_overlays_open_close(page: Page) -> dict[str, Any]:
    """Open and close specs drawer, shortcuts modal, and media modal."""
    # Specs drawer
    navigate_to_chapter(page, "build")
    for sel in (
        "#btn-open-specs-build",
        "#btn-open-specs",
        "[data-open-specs]",
        'button:has-text("Full parts list")',
        'a:has-text("Full parts list")',
        "#btn-open-specs-why",
    ):
        if is_locator_visible(page, sel):
            page.locator(sel).first.click()
            break
    page.wait_for_timeout(400)
    spec_open = bool(
        page.evaluate(
            "() => { const d = document.getElementById('spec-drawer'); return Boolean(d && !d.hidden && d.classList.contains('is-open')); }"
        )
    )
    if is_locator_visible(page, "#spec-drawer-close"):
        page.locator("#spec-drawer-close").first.click()
    else:
        page.keyboard.press("Escape")
    page.wait_for_timeout(250)
    spec_closed = bool(
        page.evaluate(
            "() => { const d = document.getElementById('spec-drawer'); return Boolean(!d || d.hidden || !d.classList.contains('is-open')); }"
        )
    )

    # Shortcuts modal
    page.keyboard.press("Shift+?")
    page.wait_for_timeout(300)
    shortcuts_open = bool(
        page.evaluate(
            "() => { const m = document.getElementById('shortcuts-modal'); return Boolean(m && !m.hidden && m.classList.contains('is-open')); }"
        )
    )
    if not shortcuts_open and is_locator_visible(page, "#btn-open-shortcuts"):
        page.locator("#btn-open-shortcuts").first.click()
        page.wait_for_timeout(250)
        shortcuts_open = bool(
            page.evaluate(
                "() => { const m = document.getElementById('shortcuts-modal'); return Boolean(m && !m.hidden && m.classList.contains('is-open')); }"
            )
        )
    if is_locator_visible(page, "#shortcuts-close"):
        page.locator("#shortcuts-close").first.click()
    else:
        page.keyboard.press("Escape")
    page.wait_for_timeout(250)
    shortcuts_closed = bool(
        page.evaluate(
            "() => { const m = document.getElementById('shortcuts-modal'); return Boolean(!m || m.hidden || !m.classList.contains('is-open')); }"
        )
    )

    # Media modal
    navigate_to_chapter(page, "why")
    for sel in ("#btn-open-media", "[data-open-media]", 'button:has-text("Watch the demo")', 'a:has-text("Watch the demo")'):
        if is_locator_visible(page, sel):
            page.locator(sel).first.click()
            break
    page.wait_for_timeout(400)
    media_open = bool(
        page.evaluate(
            "() => { const m = document.getElementById('media-modal'); return Boolean(m && !m.hidden && m.classList.contains('is-open')); }"
        )
    )
    if is_locator_visible(page, "#media-modal-close"):
        page.locator("#media-modal-close").first.click()
    else:
        page.keyboard.press("Escape")
    page.wait_for_timeout(250)
    media_closed = bool(
        page.evaluate(
            "() => { const m = document.getElementById('media-modal'); return Boolean(!m || m.hidden || !m.classList.contains('is-open')); }"
        )
    )

    return {
        "specDrawerOk": spec_open and spec_closed,
        "shortcutsModalOk": shortcuts_open and shortcuts_closed,
        "mediaModalOk": media_open and media_closed,
        "allOk": spec_open and spec_closed and shortcuts_open and shortcuts_closed and media_open and media_closed,
    }


def capture_og_image(
    browser: Browser,
    url: str,
    og_path: Path,
    errors: list[str],
    warnings: list[str],
    readpixels_warnings: list[str],
    http_errors: list[str],
) -> None:
    context = browser.new_context(
        viewport=OG_VIEWPORT,
        device_scale_factor=1,
    )
    page = context.new_page()
    attach_error_listeners(page, errors, "og", warnings, readpixels_warnings, http_errors)

    try:
        # OG — Dedicated 1200x630 Open Graph hero capture (public/og-pyrobot.png)
        wait_boot_ready(page, url)
        og_path.parent.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(og_path))
    finally:
        context.close()


def run_desktop_suite(
    browser: Browser,
    url: str,
    out_dir: Path,
    prefix: str,
    errors: list[str],
    warnings: list[str],
    readpixels_warnings: list[str],
    http_errors: list[str],
    pageerrors: list[str],
    hlsl_x3595_warnings: list[str],
) -> dict[str, Any]:
    context = browser.new_context(
        viewport=DESKTOP_VIEWPORT,
        device_scale_factor=1,
    )
    context.add_init_script(PERF_INIT_SCRIPT)
    page = context.new_page()
    attach_error_listeners(
        page,
        errors,
        "desktop",
        warnings,
        readpixels_warnings,
        http_errors,
        pageerrors,
        hlsl_x3595_warnings,
    )

    cdp = context.new_cdp_session(page)
    cdp.send("Network.enable")
    initial_reqs: dict[str, dict[str, Any]] = {}
    capturing_initial = True

    def _on_request(params: dict[str, Any]) -> None:
        if capturing_initial:
            req_id = str(params.get("requestId", ""))
            req = params.get("request") or {}
            initial_reqs[req_id] = {
                "url": str(req.get("url", "")),
                "type": str(params.get("type", "Other")),
                "bytes": 0,
            }

    def _on_finished(params: dict[str, Any]) -> None:
        req_id = str(params.get("requestId", ""))
        if capturing_initial and req_id in initial_reqs:
            initial_reqs[req_id]["bytes"] += int(params.get("encodedDataLength", 0) or 0)

    cdp.on("Network.requestWillBeSent", _on_request)
    cdp.on("Network.loadingFinished", _on_finished)

    try:
        # 01 — Meet Pyro Hero
        hero_ms = wait_boot_ready(page, url)
        capturing_initial = False
        desktop_wordmark_clear = measure_hero_wordmark_clear(page)
        page.screenshot(path=str(out_dir / f"{prefix}_01_meet_pyro_hero.png"))

        # Compute detailed initial transfer budget (total, by type, image bytes, video bytes)
        transfer_by_type: dict[str, int] = {}
        initial_images: list[dict[str, Any]] = []
        initial_videos: list[dict[str, Any]] = []
        initial_transfer_bytes = 0
        initial_image_bytes = 0
        initial_video_bytes = 0
        for rec in initial_reqs.values():
            b_len = int(rec["bytes"])
            rtype = str(rec["type"])
            rurl = str(rec["url"])
            rurl_l = rurl.lower()
            initial_transfer_bytes += b_len
            transfer_by_type[rtype] = transfer_by_type.get(rtype, 0) + b_len
            is_img = (
                rtype == "Image"
                or any(rurl_l.endswith(ext) or f"{ext}?" in rurl_l for ext in (".png", ".webp", ".avif", ".jpg", ".jpeg"))
            )
            is_vid = (
                rtype == "Media"
                or any(rurl_l.endswith(ext) or f"{ext}?" in rurl_l for ext in (".mp4", ".webm"))
            )
            if is_img and not rurl_l.startswith("data:"):
                initial_images.append({"url": rurl, "bytes": b_len})
                # Exclude tiny favicon/touch icon <= 8 KB from hero content image bytes check
                if "favicon" not in rurl_l and "apple-touch-icon" not in rurl_l:
                    initial_image_bytes += b_len
            if is_vid:
                initial_videos.append({"url": rurl, "bytes": b_len})
                initial_video_bytes += b_len

        # Desktop scroll FPS sample across chapters
        scroll_fps = measure_desktop_scroll_fps(page)

        # 02 — What is Pyro (+ scroll-trap check)
        navigate_to_chapter(page, "what")
        what_scroll = audit_panel_no_scroll_trap(page, ".what-editorial")
        page.screenshot(path=str(out_dir / f"{prefix}_02_what_is_pyro.png"))

        # Exact Wheel Hover/Click/X-Out/Scroll Bug E2E Test (Hero AND How It's Built)
        wheel_hover_bug = run_wheel_hover_bug_test(page)

        # 03 — How It's Built: Disassemble
        navigate_to_chapter(page, "build")
        if is_locator_visible(page, '.build-step-pill[data-build-stage="disassemble"]'):
            page.locator('.build-step-pill[data-build-stage="disassemble"]').click()
            wait_scroll_settled(page, min_wait_ms=1_500)
        disassemble_pct = wait_reassemble_pct(page)
        page.screenshot(path=str(out_dir / f"{prefix}_03_how_built_disassemble.png"))

        # 04 — How It's Built: Data Flow
        if is_locator_visible(page, '.build-step-pill[data-build-stage="data-flow"]'):
            page.locator('.build-step-pill[data-build-stage="data-flow"]').click()
            wait_scroll_settled(page, min_wait_ms=1_400)
        data_flow_wifi_color = measure_data_flow_wifi_color(page)
        page.screenshot(path=str(out_dir / f"{prefix}_04_how_built_data_flow.png"))

        # 05 — How It's Built: Reassemble
        if is_locator_visible(page, '.build-step-pill[data-build-stage="reassemble"]'):
            page.locator('.build-step-pill[data-build-stage="reassemble"]').click()
            wait_scroll_settled(page, min_wait_ms=1_400)
        reassemble_pct = wait_reassemble_pct(page)
        page.screenshot(path=str(out_dir / f"{prefix}_05_how_built_reassemble.png"))

        # 06 — In Action: Live 3D Kitchen Counter + Phone Console
        navigate_to_chapter(page, "action")
        try:
            page.wait_for_selector("#command-panel.is-open", timeout=6_500)
        except Exception:
            if is_locator_visible(page, "#btn-toggle-command"):
                page.locator("#btn-toggle-command").first.click()
                page.wait_for_selector("#command-panel.is-open", timeout=10_000)
        wait_scroll_settled(page, min_wait_ms=1_200)

        # Test role switch + Details disclosure before reading #phone-ops-strip
        if is_locator_visible(page, "#role-btn-supervisor"):
            page.locator("#role-btn-supervisor").first.click()
            page.wait_for_timeout(200)
        if is_locator_visible(page, "#role-btn-chef"):
            page.locator("#role-btn-chef").first.click()
            page.wait_for_timeout(200)
        for details_sel in (
            "#command-panel details summary",
            "#btn-phone-details",
            "#phone-details-toggle",
            '[data-phone-details]',
            '#command-panel button:has-text("Details")',
        ):
            if is_locator_visible(page, details_sel):
                page.locator(details_sel).first.click()
                page.wait_for_timeout(200)
                break

        ops_strip_check = measure_ops_strip(page)
        page.screenshot(path=str(out_dir / f"{prefix}_06_kitchen_counter_action.png"))

        # 07 — In Action: AI Action Film (verify zero switcher/filmCard overlap)
        page.locator("#action-mode-film").click()
        page.wait_for_function(
            """() => {
                const overlay = document.getElementById('action-film-overlay');
                return Boolean(overlay && !overlay.hidden && overlay.classList.contains('is-visible'));
            }""",
            timeout=10_000,
        )
        page.wait_for_timeout(800)
        wait_raf(page, 3)
        film_overlap_px = measure_film_overlap_px(page)
        page.screenshot(path=str(out_dir / f"{prefix}_07_ai_action_film.png"))

        # 08 — In Action: AI Vision Lens (RGB/Detection/Thermal + 3 Palettes + 4 Scenarios + 482°C Parity)
        page.locator("#action-mode-vision").click()
        page.wait_for_function(
            """() => {
                const overlay = document.getElementById('action-vision-overlay');
                return Boolean(overlay && !overlay.hidden && overlay.classList.contains('is-visible'));
            }""",
            timeout=10_000,
        )
        for mode_sel in ("#vision-mode-rgb", "#vision-mode-bbox", "#vision-mode-thermal"):
            if is_locator_visible(page, mode_sel):
                page.locator(mode_sel).first.click()
                page.wait_for_timeout(200)
        thermal_palette_check = verify_thermal_palette_bar(page)
        wait_raf(page, 3)
        page.screenshot(path=str(out_dir / f"{prefix}_08_ai_vision_thermal.png"))

        # 09 — In Action: Phone Console Hold -> Deploy -> Blanket deployed -> .deploy-scrubber-row
        phone_hold_deploy = verify_phone_console_hold_to_deploy(page)
        deploy_state = phone_hold_deploy["deployState"]
        page.screenshot(path=str(out_dir / f"{prefix}_09_blanket_smothered.png"))

        # 10 — Why Choose Pyro (+ scroll-trap check + footer)
        navigate_to_chapter(page, "why")
        why_scroll = audit_panel_no_scroll_trap(page, ".why-showcase")
        page.screenshot(path=str(out_dir / f"{prefix}_10_why_choose_pyro.png"))
        ch5_pillar_lock_ok = True
        if page.locator('.why-pillar[aria-pressed]').count() > 0:
            ch5_pillar_lock_ok = verify_ch5_pillar_lock(page)

        # Overlays open & close
        overlays_check = verify_overlays_open_close(page)

        # Performance telemetry snapshot
        perf = page.evaluate(
            """() => {
                const p = window.__pyroPerf || {};
                const after = Array.isArray(p.longTasksAfterHero) ? p.longTasksAfterHero : [];
                const over200 = after.filter((t) => t.duration > 200);
                return {
                    lcpMs: p.lcpMs ?? null,
                    cls: p.cls ?? 0,
                    longTasksOver200msCount: over200.length,
                    longTasksOver200ms: over200,
                };
            }"""
        )

        return {
            "heroMs": hero_ms,
            "initialTransferBytes": initial_transfer_bytes,
            "initialTransferKB": round(initial_transfer_bytes / 1024.0, 1),
            "transferByTypeBytes": transfer_by_type,
            "initialImageBytes": initial_image_bytes,
            "initialImageKB": round(initial_image_bytes / 1024.0, 1),
            "initialImages": initial_images,
            "initialVideoBytes": initial_video_bytes,
            "initialVideos": initial_videos,
            "scrollFps": scroll_fps,
            "disassemblePct": disassemble_pct,
            "reassemblePct": reassemble_pct,
            "filmOverlapPx": film_overlap_px,
            "deployState": deploy_state,
            "phoneHoldToDeploy": phone_hold_deploy,
            "dataFlowWifiColor": data_flow_wifi_color,
            "desktopWordmarkClear": desktop_wordmark_clear,
            "ch5PillarLockOk": ch5_pillar_lock_ok,
            "opsStripCheck": ops_strip_check,
            "thermalPaletteCheck": thermal_palette_check,
            "whatScrollTrap": what_scroll,
            "whyScrollTrap": why_scroll,
            "wheelHoverBug": wheel_hover_bug,
            "overlays": overlays_check,
            "performance": perf,
        }
    finally:
        context.close()


def run_desktop_1280_1920_checks(
    browser: Browser,
    url: str,
    out_dir: Path,
    prefix: str,
    errors: list[str],
    warnings: list[str],
    readpixels_warnings: list[str],
    http_errors: list[str],
    pageerrors: list[str],
    hlsl_x3595_warnings: list[str],
) -> dict[str, Any]:
    # 1280x720 clipping & scroll-trap check
    ctx1280 = browser.new_context(viewport=DESKTOP_1280_VIEWPORT, device_scale_factor=1)
    p1280 = ctx1280.new_page()
    attach_error_listeners(
        p1280, errors, "desktop-1280", warnings, readpixels_warnings, http_errors, pageerrors, hlsl_x3595_warnings
    )
    try:
        wait_boot_ready(p1280, url)
        overflow_1280 = bool(
            p1280.evaluate("() => document.documentElement.scrollWidth > window.innerWidth + 2")
        )
        navigate_to_chapter(p1280, "what")
        what_1280 = audit_panel_no_scroll_trap(p1280, ".what-editorial")
        p1280.screenshot(path=str(out_dir / f"{prefix}_1280x720_what.png"))
        navigate_to_chapter(p1280, "why")
        why_1280 = audit_panel_no_scroll_trap(p1280, ".why-showcase")
        p1280.screenshot(path=str(out_dir / f"{prefix}_1280x720_why.png"))
    finally:
        ctx1280.close()

    # 1920x1080 full clipping & scroll-trap check on .what-editorial AND .why-showcase
    ctx1920 = browser.new_context(viewport=DESKTOP_1920_VIEWPORT, device_scale_factor=1)
    p1920 = ctx1920.new_page()
    attach_error_listeners(
        p1920, errors, "desktop-1920", warnings, readpixels_warnings, http_errors, pageerrors, hlsl_x3595_warnings
    )
    try:
        wait_boot_ready(p1920, url)
        overflow_1920 = bool(
            p1920.evaluate("() => document.documentElement.scrollWidth > window.innerWidth + 2")
        )
        navigate_to_chapter(p1920, "what")
        what_1920 = audit_panel_no_scroll_trap(p1920, ".what-editorial")
        navigate_to_chapter(p1920, "why")
        why_1920 = audit_panel_no_scroll_trap(p1920, ".why-showcase")
    finally:
        ctx1920.close()

    return {
        "what1280": what_1280,
        "why1280": why_1280,
        "overflow1280": overflow_1280,
        "desktop1280Ok": bool(not overflow_1280 and what_1280.get("pass") and why_1280.get("pass")),
        "what1920": what_1920,
        "why1920": why_1920,
        "overflow1920": overflow_1920,
        "desktop1920Ok": bool(not overflow_1920 and what_1920.get("pass") and why_1920.get("pass")),
    }


def run_reduced_motion_and_noscript_checks(
    browser: Browser,
    url: str,
    errors: list[str],
    warnings: list[str],
    readpixels_warnings: list[str],
    http_errors: list[str],
    pageerrors: list[str],
    hlsl_x3595_warnings: list[str],
) -> dict[str, Any]:
    # Reduced motion
    ctx_rm = browser.new_context(
        viewport=DESKTOP_VIEWPORT, device_scale_factor=1, reduced_motion="reduce"
    )
    p_rm = ctx_rm.new_page()
    attach_error_listeners(
        p_rm, errors, "reduced-motion", warnings, readpixels_warnings, http_errors, pageerrors, hlsl_x3595_warnings
    )
    try:
        wait_boot_ready(p_rm, url)
        rm = p_rm.evaluate(
            """() => {
                const cue = document.getElementById('scroll-cue');
                const cueHidden = !cue || getComputedStyle(cue).display === 'none' || parseFloat(getComputedStyle(cue).opacity) <= 0.05;
                return {
                    matchesMedia: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
                    pinSpacers: document.querySelectorAll('.pin-spacer').length,
                    splitChars: document.querySelectorAll('[data-split-char], .split-char, .gsap-split-char').length,
                    cueHidden,
                };
            }"""
        )
        rm_ok = bool(rm["matchesMedia"] and rm["pinSpacers"] == 0 and rm["splitChars"] == 0 and rm["cueHidden"])
    finally:
        ctx_rm.close()

    # JavaScript disabled
    ctx_js = browser.new_context(
        viewport=DESKTOP_VIEWPORT, device_scale_factor=1, java_script_enabled=False
    )
    p_js = ctx_js.new_page()
    try:
        p_js.goto(url, wait_until="domcontentloaded", timeout=20_000)
        js_detail = p_js.evaluate(
            """() => {
                const text = (document.body?.textContent || '').trim();
                const boot = document.getElementById('boot-loader') || document.getElementById('preloader');
                const preloaderObscuring = Boolean(
                    boot &&
                    getComputedStyle(boot).display !== 'none' &&
                    getComputedStyle(boot).visibility !== 'hidden' &&
                    parseFloat(getComputedStyle(boot).opacity) > 0.1
                );
                return {
                    hasPyro: text.includes('Meet Pyro') || text.includes('Pyro'),
                    hasTeam: text.includes('LightningLogics'),
                    hasWhat: Boolean(document.getElementById('what-heading')),
                    hasBuild: Boolean(document.getElementById('build-stage-title')),
                    hasWhy: Boolean(document.getElementById('why-heading')),
                    hasFooter: Boolean(document.querySelector('footer')),
                    preloaderObscuring,
                };
            }"""
        )
        js_off_ok = bool(
            js_detail["hasPyro"]
            and js_detail["hasTeam"]
            and js_detail["hasWhat"]
            and js_detail["hasBuild"]
            and js_detail["hasWhy"]
            and js_detail["hasFooter"]
            and not js_detail["preloaderObscuring"]
        )
    finally:
        ctx_js.close()

    return {
        "reducedMotionOk": rm_ok,
        "reducedMotionDetail": rm,
        "jsDisabledOk": js_off_ok,
        "jsDisabledDetail": js_detail,
    }


def run_mobile_suite(
    browser: Browser,
    url: str,
    out_dir: Path,
    prefix: str,
    errors: list[str],
    warnings: list[str],
    readpixels_warnings: list[str],
    http_errors: list[str],
    pageerrors: list[str],
    hlsl_x3595_warnings: list[str],
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    context = browser.new_context(
        viewport=MOBILE_VIEWPORT,
        device_scale_factor=MOBILE_DPR,
        is_mobile=True,
        has_touch=True,
    )
    page = context.new_page()
    attach_error_listeners(
        page, errors, "mobile", warnings, readpixels_warnings, http_errors, pageerrors, hlsl_x3595_warnings
    )

    try:
        # 11 — Mobile Hero + Prototype No. 01 vs Hero CTA zero-collision rect check
        wait_boot_ready(page, url)
        mobile_wordmark_clear = measure_hero_wordmark_clear(page)
        hero_collision_raw = page.evaluate(
            """() => {
                const r = (el) => {
                    if (!el) return null;
                    const cs = getComputedStyle(el);
                    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.05) return null;
                    const b = el.getBoundingClientRect();
                    if (b.width <= 0 || b.height <= 0) return null;
                    return {
                        left: Math.round(b.left * 10) / 10,
                        top: Math.round(b.top * 10) / 10,
                        right: Math.round(b.right * 10) / 10,
                        bottom: Math.round(b.bottom * 10) / 10,
                        width: Math.round(b.width * 10) / 10,
                        height: Math.round(b.height * 10) / 10,
                    };
                };
                const hud = document.getElementById('hud-top');
                const canvas = document.querySelector('#canvas-mount canvas');
                return {
                    protoRect: r(document.getElementById('hero-prototype-mark')),
                    ctaRect: r(document.querySelector('.hero-ctas .cta-btn, #btn-hero-cta, .hero-ctas button, .hero-ctas a')),
                    scrollCueRect: r(document.getElementById('scroll-cue')),
                    hudHeight: hud ? Math.round(hud.getBoundingClientRect().height) : -1,
                    canvasTouchAction: canvas ? getComputedStyle(canvas).touchAction : '',
                };
            }"""
        )
        proto_vs_cta = rect_intersection(hero_collision_raw["protoRect"], hero_collision_raw["ctaRect"])
        cue_vs_cta = rect_intersection(hero_collision_raw["scrollCueRect"], hero_collision_raw["ctaRect"])
        mobile_hero_collision = {
            "protoRect": hero_collision_raw["protoRect"],
            "ctaRect": hero_collision_raw["ctaRect"],
            "scrollCueRect": hero_collision_raw["scrollCueRect"],
            "protoVsCta": proto_vs_cta,
            "scrollCueVsCta": cue_vs_cta,
            "hudHeight": hero_collision_raw["hudHeight"],
            "canvasTouchAction": hero_collision_raw["canvasTouchAction"],
            "pass": bool(
                hero_collision_raw["protoRect"]
                and hero_collision_raw["ctaRect"]
                and not proto_vs_cta["collides"]
                and not cue_vs_cta["collides"]
            ),
        }
        page.screenshot(path=str(out_dir / f"{prefix}_11_mobile_hero.png"))

        # Mobile touch Wheel Hover/Tap -> X -> Scroll -> Tap Other Part test
        mobile_wheel_bug = run_wheel_hover_bug_test_mobile(page)

        # Mobile What is Pyro
        navigate_to_chapter(page, "what", is_mobile=True)
        page.screenshot(path=str(out_dir / f"{prefix}_mobile_02_what.png"))

        # Mobile How It's Built + Rover Clearance Check
        navigate_to_chapter(page, "build", is_mobile=True)
        page.wait_for_timeout(400)
        build_png = page.screenshot(path=str(out_dir / f"{prefix}_mobile_03_how_built.png"))
        build_geom = page.evaluate(
            """() => {
                const hud = document.getElementById('hud-top');
                const stage = document.getElementById('build-stage');
                const callout = document.getElementById('component-callout');
                const hr = hud ? hud.getBoundingClientRect() : null;
                const sr = stage ? stage.getBoundingClientRect() : null;
                return {
                    hudBottom: hr ? Math.max(0, Math.round(hr.bottom)) : 0,
                    hudVisibleInViewport: Boolean(hr && hr.bottom > 0 && hr.top >= -2),
                    buildStageTop: sr ? Math.round(sr.top) : -1,
                    buildStageHeight: sr ? Math.round(sr.height) : -1,
                    staleCalloutActive: Boolean(callout && callout.classList.contains('is-active')),
                };
            }"""
        )
        build_top_y = max(0, int(build_geom["hudBottom"]) + 4)
        build_bot_y = max(build_top_y + 1, int(build_geom["buildStageTop"]) - 4) if build_geom["buildStageTop"] > 0 else 420
        build_luma = sample_image_region_luminance(build_png, build_top_y, build_bot_y, dpr=MOBILE_DPR)
        build_window_px = max(0, build_bot_y - build_top_y)
        # Rover clearance passes when upper window >= 340px, rover pixels span >= 135px cleanly above #build-stage,
        # and no stale callout blocks the rover
        mobile_build_clearance = {
            **build_geom,
            "visibleRoverWindowPx": build_window_px,
            "roverBand": build_luma,
            "pass": bool(
                build_geom["buildStageTop"] >= 360
                and build_window_px >= 320
                and build_luma["nonBlackHeightCss"] >= 135.0
                and build_luma["brightPixelRatio"] >= 0.04
                and not build_geom["staleCalloutActive"]
            ),
        }

        # 12 — Mobile Kitchen (In Action + Settled Bottom Sheet + Upper 42% Luminance + Role Switcher)
        navigate_to_chapter(page, "action", is_mobile=True)
        try:
            page.wait_for_selector("#command-panel.is-open", state="attached", timeout=8_000)
        except Exception:
            if is_locator_in_viewport(page, "#btn-toggle-command"):
                page.locator("#btn-toggle-command").first.click()
                page.wait_for_timeout(600)
        wait_scroll_settled(page, min_wait_ms=1_500)
        wait_mobile_panel_settled(page)
        mobile_checks = measure_mobile_checks(page)
        mobile_min_touch = measure_mobile_min_touch(page)
        mobile_checks["minTouchPx"] = mobile_min_touch["minTouchPx"]
        mobile_checks["minTouchSelector"] = mobile_min_touch["minSelector"]
        mobile_checks["confirmDeployPx"] = mobile_min_touch["confirmDeployPx"]
        mobile_checks["minTouchBySelector"] = mobile_min_touch["bySelector"]

        # Measure mobile phone header role-switcher visibility AND upper 42% 3D viewport geometry
        action_geom = page.evaluate(
            """() => {
                const isVis = (el) => {
                    if (!el) return false;
                    const cs = getComputedStyle(el);
                    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.05) return false;
                    const r = el.getBoundingClientRect();
                    return r.width > 0 && r.height > 0;
                };
                const roleSw = document.querySelector('#command-panel .role-switcher');
                const chefBtn = document.getElementById('role-btn-chef');
                const supBtn = document.getElementById('role-btn-supervisor');
                const panel = document.getElementById('command-panel');
                const sw = document.querySelector('.action-mode-switcher');
                const hud = document.getElementById('hud-top');
                const pr = panel ? panel.getBoundingClientRect() : null;
                const swr = sw ? sw.getBoundingClientRect() : null;
                const hr = hud ? hud.getBoundingClientRect() : null;
                return {
                    roleSwitcherDisplay: roleSw ? getComputedStyle(roleSw).display : null,
                    roleSwitcherVisible: isVis(roleSw),
                    chefBtnVisible: isVis(chefBtn),
                    supervisorBtnVisible: isVis(supBtn),
                    panelTop: pr ? Math.round(pr.top) : -1,
                    panelExpanded: Boolean(panel && panel.classList.contains('is-mobile-expanded')),
                    switcherBottom: swr ? Math.round(swr.bottom) : 0,
                    hudBottom: hr ? Math.round(hr.bottom) : -1,
                    hudVisibleInViewport: Boolean(hr && hr.bottom > 0 && hr.top >= -2),
                };
            }"""
        )
        action_png = page.screenshot(path=str(out_dir / f"{prefix}_12_mobile_kitchen.png"))

        # Verify #push-alert-canvas is non-blank via Pillow screenshot sampling (zero getImageData stalls/warnings)
        thumb_rect = mobile_checks.get("thumbRect")
        if thumb_rect:
            thumb_luma = sample_image_region_luminance(
                action_png,
                thumb_rect["top"],
                thumb_rect["bottom"],
                dpr=MOBILE_DPR,
                x0_css=thumb_rect["left"],
                x1_css=thumb_rect["right"],
            )
            mobile_checks["thumbNonBlank"] = bool(
                thumb_luma["samplePixels"] > 50
                and thumb_luma["maxLum"] > 35.0
                and thumb_luma["brightPixelRatio"] > 0.15
            )

        # Sample pixels in the visible upper 42% (between switcher bottom and min(panelTop, 42% of viewport) / panelTop)
        panel_top_css = int(action_geom["panelTop"]) if action_geom["panelTop"] > 0 else int(MOBILE_VIEWPORT["height"] * 0.5)
        sw_bot_css = max(0, int(action_geom["switcherBottom"]) + 4)
        sample_bottom_css = min(panel_top_css, max(sw_bot_css + 40, int(MOBILE_VIEWPORT["height"] * 0.48)))
        upper_luma = sample_image_region_luminance(action_png, sw_bot_css, sample_bottom_css, dpr=MOBILE_DPR)
        top42_luma = sample_image_region_luminance(
            action_png, 0, min(panel_top_css, int(MOBILE_VIEWPORT["height"] * 0.42)), dpr=MOBILE_DPR
        )
        visible_above_panel_px = max(0, panel_top_css - sw_bot_css)
        mobile_in_action_luma = {
            "visibleAbovePanelPx": visible_above_panel_px,
            "panelTop": panel_top_css,
            "switcherBottom": sw_bot_css,
            "upperBand": upper_luma,
            "top42Band": top42_luma,
            "pass": bool(
                panel_top_css >= 340
                and visible_above_panel_px >= 200
                and upper_luma["meanLum"] >= 12.0
                and upper_luma["maxLum"] >= 140.0
                and upper_luma["brightPixelRatio"] >= 0.15
                and upper_luma["warmFirePixels"] >= 150
            ),
        }
        mobile_role_switcher = {
            "display": action_geom["roleSwitcherDisplay"],
            "visible": bool(action_geom["roleSwitcherVisible"]),
            "chefBtnVisible": bool(action_geom["chefBtnVisible"]),
            "supervisorBtnVisible": bool(action_geom["supervisorBtnVisible"]),
            "panelExpanded": bool(action_geom["panelExpanded"]),
            "hudVisibleInViewport": bool(action_geom["hudVisibleInViewport"]),
            "pass": bool(
                action_geom["roleSwitcherVisible"]
                and action_geom["chefBtnVisible"]
                and action_geom["supervisorBtnVisible"]
            ),
        }

        mobile_checks["heroZeroCollision"] = mobile_hero_collision
        mobile_checks["wheelHoverBugMobile"] = mobile_wheel_bug
        mobile_checks["howBuiltRoverClearance"] = mobile_build_clearance
        mobile_checks["inActionViewportLuminance"] = mobile_in_action_luma
        mobile_checks["phoneRoleSwitcher"] = mobile_role_switcher

        # Mobile Why & Footer
        navigate_to_chapter(page, "why", is_mobile=True)
        page.screenshot(path=str(out_dir / f"{prefix}_mobile_05_why_footer.png"))

        return mobile_checks, mobile_min_touch, mobile_wordmark_clear
    finally:
        context.close()


def evaluate_assertions(
    errors_count: int,
    pageerrors_count: int,
    warnings_count: int,
    readpixels_warnings_count: int,
    hlsl_x3595_warnings_count: int,
    http_404_count: int,
    desktop: dict[str, Any],
    vp_extra: dict[str, Any],
    rm_js: dict[str, Any],
    mobile_checks: dict[str, Any],
    mobile_min_touch: dict[str, Any],
    hero_wordmark_clear: dict[str, Any],
) -> list[str]:
    failures: list[str] = []

    hero_ms = int(desktop["heroMs"])
    disassemble_pct = int(desktop["disassemblePct"])
    reassemble_pct = int(desktop["reassemblePct"])
    film_overlap_px = float(desktop["filmOverlapPx"])
    deploy_state = desktop["deployState"]
    phone_hold_deploy = desktop["phoneHoldToDeploy"]
    data_flow_wifi_color = desktop["dataFlowWifiColor"]
    ch5_pillar_lock_ok = bool(desktop["ch5PillarLockOk"])
    ops_strip_check = desktop["opsStripCheck"]
    thermal_palette_check = desktop["thermalPaletteCheck"]

    # 1) Zero console errors, zero warnings (0 ReadPixels, 0 HLSL X3595), zero pageerrors, zero 404s
    if errors_count != 0:
        failures.append(f"ERRORS_COUNT expected 0, got {errors_count}")
    if pageerrors_count != 0:
        failures.append(f"PAGEERRORS_COUNT expected 0, got {pageerrors_count}")
    if warnings_count != 0:
        failures.append(f"WARNINGS_COUNT expected 0, got {warnings_count}")
    if readpixels_warnings_count != 0:
        failures.append(f"READPIXELS_WARNINGS expected 0, got {readpixels_warnings_count}")
    if hlsl_x3595_warnings_count != 0:
        failures.append(f"HLSL_X3595_WARNINGS expected 0, got {hlsl_x3595_warnings_count}")
    if http_404_count != 0:
        failures.append(f"HTTP_404_COUNT expected 0, got {http_404_count}")

    if not (0 < hero_ms < 25_000):
        failures.append(f"HERO_MS out of expected bounds (0..25000): {hero_ms}")

    if not (disassemble_pct >= 45 and 0 <= reassemble_pct < disassemble_pct):
        failures.append(
            f"BUILD_EXPLODE expected disassemble >= 45% and 0 <= reassemble < disassemble, "
            f"got disassemble={disassemble_pct}%, reassemble={reassemble_pct}%"
        )

    if film_overlap_px != 0:
        failures.append(f"FILM_OVERLAP_PX expected 0, got {film_overlap_px}")

    # 4) Phone Console Hold -> Deploy -> Blanket deployed -> .deploy-scrubber-row
    if not phone_hold_deploy.get("pass"):
        failures.append(f"PHONE_HOLD_TO_DEPLOY failed: {json.dumps(phone_hold_deploy)}")
    if not deploy_state.get("scrubberVisible"):
        failures.append("DEPLOY_STATE.scrubberVisible expected True")
    if deploy_state.get("scrubberWrapped"):
        failures.append("DEPLOY_STATE.scrubberWrapped expected False")
    if deploy_state.get("footerRowWrapped"):
        failures.append("DEPLOY_STATE.footerRowWrapped expected False")
    if deploy_state.get("slowMoCount", 0) > 1:
        failures.append(
            f"DEPLOY_STATE.slowMoCount expected <= 1, got {deploy_state.get('slowMoCount')}"
        )
    if deploy_state.get("wifiLegendCount") != 1:
        failures.append(
            f"DEPLOY_STATE.wifiLegendCount expected 1, got {deploy_state.get('wifiLegendCount')}"
        )
    if deploy_state.get("opsSepPillCount") != 0:
        failures.append(
            f"DEPLOY_STATE.opsSepPillCount expected 0, got {deploy_state.get('opsSepPillCount')}"
        )

    # 7) Zero scroll traps & zero clipping on .what-editorial and .why-showcase at 1280x720, 1440x900, 1920x1080
    if not desktop["whatScrollTrap"].get("pass"):
        failures.append(f"SCROLL_TRAP_1440 .what-editorial failed: {desktop['whatScrollTrap']}")
    if not desktop["whyScrollTrap"].get("pass"):
        failures.append(f"SCROLL_TRAP_1440 .why-showcase failed: {desktop['whyScrollTrap']}")
    if not vp_extra.get("desktop1280Ok"):
        failures.append(f"DESKTOP_1280_OK failed (clipping/scroll-trap): {vp_extra}")
    if not vp_extra.get("desktop1920Ok"):
        failures.append(f"DESKTOP_1920_OK failed (clipping/scroll-trap/overflow): {vp_extra}")

    # 5) Wheel hover -> click -> X -> scroll -> hover other part (Desktop Hero & How It's Built + Mobile Touch)
    if not desktop["wheelHoverBug"].get("pass"):
        failures.append(f"WHEEL_HOVER_BUG_DESKTOP failed: {json.dumps(desktop['wheelHoverBug'])}")
    mobile_wheel = mobile_checks.get("wheelHoverBugMobile") or {}
    if not mobile_wheel.get("pass"):
        failures.append(f"WHEEL_HOVER_BUG_MOBILE failed: {json.dumps(mobile_wheel)}")

    if not desktop["overlays"].get("allOk"):
        failures.append(f"OVERLAYS_OK failed: {desktop['overlays']}")

    # 6) Initial transfer (<1.5 MB, near-0 image bytes, 0 video bytes), LCP (<2.5s), CLS (<0.05), long tasks >200ms, scroll FPS
    if float(desktop.get("initialTransferKB", 0)) >= 1536.0:
        failures.append(
            f"INITIAL_TRANSFER_KB expected < 1536 KB (1.5 MB), got {desktop.get('initialTransferKB')} KB"
        )
    if float(desktop.get("initialImageKB", 0)) > 25.0:
        failures.append(
            f"INITIAL_IMAGE_KB expected <= 25 KB (near-0 content images on hero), got {desktop.get('initialImageKB')} KB "
            f"(images: {desktop.get('initialImages')})"
        )
    if int(desktop.get("initialVideoBytes", 0)) != 0:
        failures.append(
            f"INITIAL_VIDEO_BYTES expected 0, got {desktop.get('initialVideoBytes')} (videos: {desktop.get('initialVideos')})"
        )

    perf = desktop.get("performance") or {}
    if perf.get("lcpMs") is not None and float(perf["lcpMs"]) > 2500.0:
        failures.append(f"LCP expected <= 2500 ms, got {perf['lcpMs']} ms")
    if float(perf.get("cls", 0)) > 0.05:
        failures.append(f"CLS expected <= 0.05, got {perf['cls']}")
    if int(perf.get("longTasksOver200msCount", 0)) > 0:
        failures.append(
            f"LONG_TASKS_OVER_200MS_AFTER_HERO expected 0, got {perf['longTasksOver200msCount']}"
        )

    scroll_fps = desktop.get("scrollFps") or {}
    if int(scroll_fps.get("sampleCount", 0)) > 0 and float(scroll_fps.get("p50Ms", 999)) > 25.0:
        failures.append(
            f"DESKTOP_SCROLL_FPS p50Ms expected <= 25.0 ms (>=40 fps median), got {scroll_fps}"
        )

    if not rm_js.get("reducedMotionOk"):
        failures.append(f"REDUCED_MOTION_OK failed: {rm_js.get('reducedMotionDetail')}")
    if not rm_js.get("jsDisabledOk"):
        failures.append(f"JS_DISABLED_OK failed: {rm_js.get('jsDisabledDetail')}")

    # 2) Mobile 390x844 checks
    mobile_w = mobile_checks.get("mobileW", 9999)
    hud_bottom = mobile_checks.get("hudBottom", -1)
    switcher_top = mobile_checks.get("switcherTop", -1)
    panel_open = mobile_checks.get("panelOpen", False)
    panel_bottom = mobile_checks.get("panelBottom", -1)
    alert_btn_bottom = mobile_checks.get("alertBtnBottom", -1)

    if mobile_w > MOBILE_VIEWPORT["width"]:
        failures.append(
            f"MOBILE_CHECKS.mobileW overflow: {mobile_w} > {MOBILE_VIEWPORT['width']}"
        )
    if hud_bottom > 0 and switcher_top >= 0 and switcher_top < hud_bottom:
        failures.append(
            f"MOBILE_CHECKS switcherTop ({switcher_top}) overlaps hudBottom ({hud_bottom})"
        )
    if not panel_open:
        failures.append("MOBILE_CHECKS.panelOpen expected True")
    if not (0 < panel_bottom <= MOBILE_VIEWPORT["height"] + 2):
        failures.append(
            f"MOBILE_CHECKS.panelBottom expected <= {MOBILE_VIEWPORT['height'] + 2}, got {panel_bottom}"
        )
    if not (0 < alert_btn_bottom <= MOBILE_VIEWPORT["height"] + 2):
        failures.append(
            f"MOBILE_CHECKS.alertBtnBottom expected within 1..{MOBILE_VIEWPORT['height'] + 2}, got {alert_btn_bottom}"
        )

    mobile_hero_col = mobile_checks.get("heroZeroCollision") or {}
    if not mobile_hero_col.get("pass"):
        failures.append(f"MOBILE_HERO_PROTO_VS_CTA_COLLISION failed: {json.dumps(mobile_hero_col)}")

    mobile_build_clr = mobile_checks.get("howBuiltRoverClearance") or {}
    if not mobile_build_clr.get("pass"):
        failures.append(f"MOBILE_HOW_BUILT_ROVER_CLEARANCE failed: {json.dumps(mobile_build_clr)}")

    mobile_luma = mobile_checks.get("inActionViewportLuminance") or {}
    if not mobile_luma.get("pass"):
        failures.append(f"MOBILE_IN_ACTION_VIEWPORT_LUMINANCE failed: {json.dumps(mobile_luma)}")

    mobile_role = mobile_checks.get("phoneRoleSwitcher") or {}
    if not mobile_role.get("pass"):
        failures.append(f"MOBILE_PHONE_ROLE_SWITCHER_VISIBLE failed: {json.dumps(mobile_role)}")

    min_touch_px = float(mobile_min_touch.get("minTouchPx", -1))
    confirm_deploy_px = float(mobile_min_touch.get("confirmDeployPx", -1))
    if min_touch_px < 44.0:
        failures.append(
            f"MOBILE_MIN_TOUCH_PX expected >= 44.0px, got {min_touch_px}px "
            f"(shortest: {mobile_min_touch.get('minSelector')})"
        )
    if confirm_deploy_px < 44.0:
        failures.append(
            f"MOBILE_MIN_TOUCH_PX #btn-confirm-deploy expected >= 44.0px, got {confirm_deploy_px}px"
        )

    select_font_px = float(mobile_checks.get("selectFontPx", -1))
    if select_font_px > 0 and select_font_px < 16.0:
        failures.append(
            f"MOBILE_SELECT_FONT_PX expected >= 16.0px (prevents iOS Safari auto-zoom), "
            f"got {select_font_px}px"
        )

    if data_flow_wifi_color.get("found") and not data_flow_wifi_color.get("matches"):
        failures.append(
            "DATA_FLOW_WIFI_COLOR expected #0284c7 / rgb(2, 132, 199), "
            f"got dotColor={data_flow_wifi_color.get('dotColor')!r}, "
            f"backgroundColor={data_flow_wifi_color.get('backgroundColor')!r}"
        )

    for vp_key in ("desktop", "mobile"):
        vp_data = hero_wordmark_clear.get(vp_key) or {}
        if not vp_data.get("clear"):
            failures.append(
                f"HERO_WORDMARK_CLEAR.{vp_key} expected wordmarkTop >= hudBottom, "
                f"got wordmarkTop={vp_data.get('wordmarkTop')}, "
                f"hudBottom={vp_data.get('hudBottom')}"
            )

    if not ch5_pillar_lock_ok:
        failures.append("CH5_PILLAR_LOCK_OK expected true")

    if ops_strip_check.get("found") and not ops_strip_check.get("has482C"):
        failures.append(
            f"OPS_STRIP_CLEAN expected #phone-ops-temp containing '482°C', got {ops_strip_check.get('tempText')!r}"
        )

    # 3) Thermal 482°C parity across scenarios + all 3 palettes (ironbow/white_hot/arctic)
    if not thermal_palette_check.get("visible"):
        failures.append(
            "PALETTE_BAR_VISIBLE expected true (#vision-palette-row must be visible in Thermal AI Vision mode)"
        )
    elif not thermal_palette_check.get("pass"):
        failures.append(
            f"THERMAL_482C_PARITY failed: {json.dumps(thermal_palette_check)}"
        )

    return failures


def main() -> int:
    args = parse_args()
    project_root = Path(__file__).resolve().parent.parent
    out_dir = Path(args.out_dir).resolve() if args.out_dir else (project_root / "_verify")
    out_dir.mkdir(parents=True, exist_ok=True)
    og_path = project_root / "public" / "og-pyrobot.png"

    errors: list[str] = []
    pageerrors: list[str] = []
    warnings: list[str] = []
    readpixels_warnings: list[str] = []
    hlsl_x3595_warnings: list[str] = []
    http_errors: list[str] = []

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=not args.headed, args=GPU_CHROMIUM_ARGS)
        try:
            desktop = run_desktop_suite(
                browser=browser,
                url=args.url,
                out_dir=out_dir,
                prefix=args.prefix,
                errors=errors,
                warnings=warnings,
                readpixels_warnings=readpixels_warnings,
                http_errors=http_errors,
                pageerrors=pageerrors,
                hlsl_x3595_warnings=hlsl_x3595_warnings,
            )
            vp_extra = run_desktop_1280_1920_checks(
                browser=browser,
                url=args.url,
                out_dir=out_dir,
                prefix=args.prefix,
                errors=errors,
                warnings=warnings,
                readpixels_warnings=readpixels_warnings,
                http_errors=http_errors,
                pageerrors=pageerrors,
                hlsl_x3595_warnings=hlsl_x3595_warnings,
            )
            rm_js = run_reduced_motion_and_noscript_checks(
                browser=browser,
                url=args.url,
                errors=errors,
                warnings=warnings,
                readpixels_warnings=readpixels_warnings,
                http_errors=http_errors,
                pageerrors=pageerrors,
                hlsl_x3595_warnings=hlsl_x3595_warnings,
            )
            if args.update_og:
                capture_og_image(
                    browser=browser,
                    url=args.url,
                    og_path=og_path,
                    errors=errors,
                    warnings=warnings,
                    readpixels_warnings=readpixels_warnings,
                    http_errors=http_errors,
                )
            mobile_checks, mobile_min_touch, mobile_wordmark_clear = run_mobile_suite(
                browser=browser,
                url=args.url,
                out_dir=out_dir,
                prefix=args.prefix,
                errors=errors,
                warnings=warnings,
                readpixels_warnings=readpixels_warnings,
                http_errors=http_errors,
                pageerrors=pageerrors,
                hlsl_x3595_warnings=hlsl_x3595_warnings,
            )
        finally:
            browser.close()

    hero_wordmark_clear = {
        "desktop": desktop["desktopWordmarkClear"],
        "mobile": mobile_wordmark_clear,
        "clear": bool(
            desktop["desktopWordmarkClear"].get("clear") and mobile_wordmark_clear.get("clear")
        ),
    }

    errors_count = len(errors)
    pageerrors_count = len(pageerrors)
    warnings_count = len(warnings)
    readpixels_count = len(readpixels_warnings)
    hlsl_x3595_count = len(hlsl_x3595_warnings)
    http_404_count = len(http_errors)

    print(f"ERRORS_COUNT: {errors_count}")
    for err in errors:
        print(f"  ERROR: {err}")
    print(f"PAGEERRORS_COUNT: {pageerrors_count}")
    print(f"WARNINGS_COUNT: {warnings_count}")
    for w in warnings:
        print(f"  WARN: {w}")
    print(f"READPIXELS_WARNINGS: {readpixels_count}")
    print(f"HLSL_X3595_WARNINGS: {hlsl_x3595_count}")
    print(f"HTTP_404_COUNT: {http_404_count}")
    for h in http_errors:
        print(f"  HTTP: {h}")
    print(f"HERO_MS: {desktop['heroMs']}")
    print(f"INITIAL_TRANSFER_KB: {desktop['initialTransferKB']}")
    print(f"INITIAL_IMAGE_KB: {desktop['initialImageKB']}")
    print(f"INITIAL_VIDEO_BYTES: {desktop['initialVideoBytes']}")
    print(f"SCROLL_FPS: {json.dumps(desktop['scrollFps'])}")
    print(f"PERF: {json.dumps(desktop['performance'])}")
    print(f"DISASSEMBLE_PCT: {desktop['disassemblePct']}")
    print(f"REASSEMBLE_PCT: {desktop['reassemblePct']}")
    print(f"FILM_OVERLAP_PX: {desktop['filmOverlapPx']}")
    print(f"DEPLOY_STATE: {json.dumps(desktop['deployState'])}")
    print(f"PHONE_HOLD_TO_DEPLOY_OK: {'true' if desktop['phoneHoldToDeploy'].get('pass') else 'false'}")
    print(f"WHEEL_HOVER_BUG_DESKTOP_OK: {'true' if desktop['wheelHoverBug'].get('pass') else 'false'}")
    print(f"WHEEL_HOVER_BUG_MOBILE_OK: {'true' if (mobile_checks.get('wheelHoverBugMobile') or {}).get('pass') else 'false'}")
    print(f"SCROLL_TRAP_1440_OK: {'true' if (desktop['whatScrollTrap'].get('pass') and desktop['whyScrollTrap'].get('pass')) else 'false'}")
    print(f"DESKTOP_1280_OK: {'true' if vp_extra.get('desktop1280Ok') else 'false'}")
    print(f"DESKTOP_1920_OK: {'true' if vp_extra.get('desktop1920Ok') else 'false'}")
    print(f"OVERLAYS_OK: {'true' if desktop['overlays'].get('allOk') else 'false'}")
    print(f"REDUCED_MOTION_OK: {'true' if rm_js.get('reducedMotionOk') else 'false'}")
    print(f"JS_DISABLED_OK: {'true' if rm_js.get('jsDisabledOk') else 'false'}")
    print(f"MOBILE_HERO_ZERO_COLLISION_OK: {'true' if (mobile_checks.get('heroZeroCollision') or {}).get('pass') else 'false'}")
    print(f"MOBILE_HOW_BUILT_ROVER_CLEARANCE_OK: {'true' if (mobile_checks.get('howBuiltRoverClearance') or {}).get('pass') else 'false'}")
    print(f"MOBILE_IN_ACTION_LUMINANCE_OK: {'true' if (mobile_checks.get('inActionViewportLuminance') or {}).get('pass') else 'false'}")
    print(f"MOBILE_PHONE_ROLE_SWITCHER_OK: {'true' if (mobile_checks.get('phoneRoleSwitcher') or {}).get('pass') else 'false'}")
    print(f"MOBILE_CHECKS: {json.dumps(mobile_checks)}")
    print(f"MOBILE_MIN_TOUCH_PX: {mobile_min_touch['minTouchPx']}")
    print(f"MOBILE_SELECT_FONT_PX: {mobile_checks['selectFontPx']}")
    print(f"DATA_FLOW_WIFI_COLOR: {json.dumps(desktop['dataFlowWifiColor'])}")
    print(f"HERO_WORDMARK_CLEAR: {json.dumps(hero_wordmark_clear)}")
    print(f"CH5_PILLAR_LOCK_OK: {'true' if desktop['ch5PillarLockOk'] else 'false'}")
    print(f"OPS_STRIP_CLEAN: {'true' if desktop['opsStripCheck'].get('clean') else 'false'}")
    print(f"PALETTE_BAR_VISIBLE: {'true' if desktop['thermalPaletteCheck'].get('visible') else 'false'}")
    print(f"THERMAL_482C_PARITY_OK: {'true' if desktop['thermalPaletteCheck'].get('pass') else 'false'}")

    failures = evaluate_assertions(
        errors_count=errors_count,
        pageerrors_count=pageerrors_count,
        warnings_count=warnings_count,
        readpixels_warnings_count=readpixels_count,
        hlsl_x3595_warnings_count=hlsl_x3595_count,
        http_404_count=http_404_count,
        desktop=desktop,
        vp_extra=vp_extra,
        rm_js=rm_js,
        mobile_checks=mobile_checks,
        mobile_min_touch=mobile_min_touch,
        hero_wordmark_clear=hero_wordmark_clear,
    )

    if args.json_out:
        summary_payload = {
            "url": args.url,
            "errors": errors,
            "pageerrors": pageerrors,
            "warnings": warnings,
            "readPixelsWarnings": readpixels_warnings,
            "hlslX3595Warnings": hlsl_x3595_warnings,
            "httpErrors": http_errors,
            "desktop": desktop,
            "viewports": vp_extra,
            "reducedMotionAndNoscript": rm_js,
            "mobileChecks": mobile_checks,
            "heroWordmarkClear": hero_wordmark_clear,
            "failures": failures,
            "status": "PASS" if not failures else "FAIL",
        }
        jpath = Path(args.json_out).resolve()
        jpath.parent.mkdir(parents=True, exist_ok=True)
        jpath.write_text(json.dumps(summary_payload, indent=2), encoding="utf-8")

    if failures:
        print("VERIFICATION_STATUS: FAIL")
        for failure in failures:
            print(f"  FAIL: {failure}")
        return 1

    print("VERIFICATION_STATUS: PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
