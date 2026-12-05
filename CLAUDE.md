@AGENTS.md

## Claude Code reminders
- Follow §6 of `AGENTS.md`: fetch about every minute, check `git log --remotes --since='15 minutes ago' --stat` for teammates' agents working right now, and commit + push after every small change.
- When a `[git-sync]` message appears, act on it before editing more: merge new commits and avoid files a teammate just touched.
- **Non-negotiable current hardware & software ground truth:**
  - **100% passive `AEGIS-DRAG` floor-dragging fire blanket** on the Freenove 4WD Smart Car (`FNK0041`) + Qualcomm Arduino UNO Q (`QRB2210` + `STM32U585`) — **zero servo arms, zero SPIKE Prime motors, zero springs, zero gears, zero arm-actuator electronics**, zero water, no spills/mop.
  - On-device `PyroBot-Fire-Spotter-YOLO26n.onnx` (`416px`, `{0: smoke, 1: fire}`) + `yolo11s_obstacles_v5.onnx`; **`20%`** immediate fire-chase threshold (always pursues fire even when people are in frame); immediate **`100%` MAX SPEED** (`stm32.set_drive(..., force=True)`), **`±100%` opposing tank pivot** outside `±14%`, dead-straight `100%` sprint within `±14%`, exact **`0.25 ft` (`7.62 cm`)** camera-to-fire stop (`6.9–8.3 cm` hold band — front-mounted yellow fire blanket extending `~16.5 cm` ahead of the camera lands directly on top of the fire).
  - Exact `FNK0041` pinout (`D3/D4/D5/D6`, `D7/D8`, `D11/12/13`, `A0` 4:1 battery divider, `D2` unoccupied), **`5.80 V`** safe under-load battery cutoff, **`650 ms`** Zephyr `K_MUTEX` dead-man watchdog.
  - Strict **`≤ 70%` CPU & GPU thermal cap** everywhere (70% ONNX/OpenCV/PyTorch threads, 0.70 CUDA memory cap, `/proc/stat` adaptive pacer, WebGL `DPR ≤ 1.5`, ~45 FPS demand/paced rendering, `visibilitychange` + viewport pauses).
  - Unified **Apple Liquid Glass × Pyro Obsidian** (`#02070A` / `#14181C` / `#0297DE` / `#FC734D` / `#E5484D`) across UNO Q Studio, Next.js Dashboard (**Live UNO Q vs Sample** isolation, **Guest / Chef / Supervisor** roles, Abhi's Qwen3 EN/ES assistant), 3D Showcase (`hero-site/`, `160/160` tests), and Swift 6 iOS app (`UnoQFinder`, `180 ms` live boxes).
