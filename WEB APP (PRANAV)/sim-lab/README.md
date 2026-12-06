# Pyro Bot · physics & hardware analyzer

A small, local tool for **Pyro Bot**, a red & black printed body kit (fire-blanket fork carrier with a webcam mast) for the Freenove FNK0041 4WD car. Everything runs in the browser; no API key or AI service is used.

| Page | What it does |
|---|---|
| **Overview** | The final design in 3D (9 parts, one 256 mm X2D plate). Mass, centre of mass, leg footprint and static tip angle computed from the CAD meshes, plus fit and plate checks |
| **Simulator** | Rapier rigid-body + cloth at 1 kHz for each earlier launcher iteration, with Monte Carlo, stress and tipping checks |
| **Physics Lab** | The car with the Pyro Bot kit (and each alone) in the wind tunnel, with rigid-body stability: tip angles, braking limit, crosswind roll-over, side-slope margin. Also the drag model, validation against analytic physics, and your own CAD uploads (STL / OBJ / 3MF, parsed locally) |
| **Hardware** | The car's Arduino, power and wiring, checked by rules and against the simulated servo and motor loads |

## Run it

```bash
pnpm install
pnpm --filter @lab/web dev  # http://localhost:5173
pnpm test
pnpm typecheck
```

Requires Node ≥ 22 and pnpm.

The rest of this file documents the older, larger pipeline that is still in the repository (capture, AI stages, print planning). Those pages are no longer in the app's navigation.

## Legacy pipeline

Close the loop between a physical robot and its digital twin: **physical → digital → AI reasoning → physical → digital**.
The built-in example is a small car that launches a 16 × 16 in fire blanket onto a target 3 m away. The app itself is general.

| Stage | What happens |
|---|---|
| **Capture** | Photos (with a coin or ruler for scale), sketches, voice notes, high-speed side-view test footage |
| **Understand** | Photo → parametric twin (Claude); footage → measured motion (marker tracker); Reality \| Twin replay; forensics on why it missed |
| **Imagine** | Plain-English goals → weighted objectives; an inventor / engineer / critic agent team proposes designs; a Judge ranks them |
| **Prove** | Rapier rigid-body + XPBD cloth at 1 kHz, Monte Carlo over tolerances, stress / tipping / stall checks, synced comparison replays |
| **Make** | Print plates for a 256 mm bed (3MF / STL, parts split when too long), BOM, assembly guide with exploded view, Arduino firmware, hardware link |
| **Learn** | CMA-ES re-fits the twin's physics to the footage; every iteration is re-predicted |

There are also a **Physics Lab** (wind tunnel, drag model, validation against analytic physics, your own CAD uploads) and a **Schematic** analyzer (the car's Arduino, power and wiring, checked against the simulated loads).

### Claude credentials (optional)

```bash
ant auth login   # or set ANTHROPIC_API_KEY
```

The server uses `claude-opus-5-5` by default (override with `LAB_MODEL`). Without credentials every AI feature falls back to a **recorded example** (if one exists for that exact request) or to a deterministic rule-based fallback. Each is labelled in the UI.

The server also sends the `server-side-fallback-2026-07-01` beta (`fallbacks: "default"`), so an overloaded model can be served by a fallback model. If your account rejects the beta it is dropped automatically. Set `LAB_FALLBACKS=0` to turn it off.

## Presentation mode

Press **▶ Present** for a 3-minute guided story through the six stages, with captions. It forces offline mode, so it runs without a network:
- AI steps use recorded responses.
- Physics, footage rendering, marker tracking, calibration and the virtual hardware device all run live.

Keys: **Space** pauses, **→** skips a scene, **Esc** exits.

## Honesty rules

- SI units internally. Display units are mm, g, N, N·m and s.
- Every number is tagged **simulated**, **measured**, **AI estimate**, **recorded example** or **rule-based**.
- AI output is validated with zod. If it is invalid, the call is retried once with the validation error, then shown as an error — never silently dropped.
- The recorded AI responses in `examples/blanket-launcher/ai-cache/` are **hand-authored** for offline demos (see the README there). They are only used when the request matches, and they are validated like live responses.
- The example test footage is **synthetic**: rendered from the twin with hidden multipliers (band stiffness 0.78×, latch friction 1.68×, pivot damping 3.0×) so that calibration can be checked against a known truth. Band stiffness is well identified from this footage. Latch friction and pivot damping are only weakly identifiable.
- Prices in the BOM are typical hobby retail estimates, not quotes. Print times assume 11 g/h plus 9 min per plate.
- The generated firmware has **not** been compiled or run on a board here. First power-up: arm uncocked, bands removed, and check the servo angles with `SERVO <deg>`.

## Conventions

**Footage markers** (side view, camera square to the launch plane):

| Marker | Colour |
|---|---|
| Arm tip | yellow `#ffe414` |
| Pivot | cyan `#14dcff` |
| Chassis | green `#16f26a` |
| Payload | orange `#e8451c` |
| Two floor marks, 500 mm apart, the first at the launch origin | magenta `#ff1fd2` |

Uploads ask for the capture fps and the floor-mark spacing.

**Schematic ratings** are SI numbers keyed by name (`volts`, `amps`, `ohms`, `farads`, `mAh`, …). The rule checker compares them with rail voltages and the simulated servo and motor loads.

**Serial protocol** (115 200 baud, one line each):
- Commands: `PING`, `ARM`, `ABORT`, `RESET`, `SERVO <deg>`, `DRIVE <l> <r> <ms>`.
- Telemetry: `T,<ms>,<state>,<tiltDeg>,<cocked>,<servoDeg>,<dutyA>,<dutyB>`.
- State changes: `E,<ms>,<state>`.

The virtual device runs the same state table as the generated sketch.

## Layout

```
packages/schema   zod schemas: design files, mechanisms, results, AI I/O
packages/sim      mechanism builder, Rapier engine, cloth, aero, Monte Carlo, CMA-ES,
                  calibration, electrical checks, plate packing, BOM, firmware + virtual device
packages/agents   prompts, structured-output schemas, agent tool loop + replay
apps/server       Hono + better-sqlite3: /api/ai/:endpoint (SSE streaming), /api/agent/step, projects
apps/web          Vite + React + three/r3f; simulation runs in Web Workers
examples/blanket-launcher   5 iterations, schematic, recorded AI responses
```

Not included: OpenCV.js and ffmpeg.wasm. They are large dependencies, so footage is decoded with the browser's own video pipeline and tracked by a small TypeScript colour-marker tracker instead.
