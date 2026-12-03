# Fire type guess (AI guess, not verified)

When the robot reports a fire, the Pyro Connect server (the laptop) looks at a few camera frames with a small local image model and guesses **what kind** of fire it is. The iPhone app shows the guess on the fire event with one safety tip.

| `fireType` | App shows | Tip |
|---|---|---|
| `grease` | Grease fire | Turn off the burner, slide a lid or baking sheet over the pan, never water |
| `oven_microwave` | Oven or microwave | Oven: keep the door closed, turn it off. Microwave: keep the door closed, unplug it |
| `electrical` | Electrical | Never water; unplug only if safe |
| `combustible` | Paper or cloth | Water is okay on a small fire |
| `unknown` | Unknown type | (911 line only) |

Every tip ends with: *If it is spreading or not out, get everyone out and call 911.*

## Safety rules
- **Information only.** The guess never triggers, enables, gates or blocks the blanket arm, drive, stop or e-stop. The rover deploys the blanket on its own fire confidence, never on the fire type.
- Always labelled **"AI guess, not verified"**.
- Never slows the relay: the model runs in a **worker thread**, one frame at a time, at most **one classification at a time**, each frame with a timeout. Any error or timeout counts as `unknown`.
- Measured on a MacBook (Apple Silicon) with the real model: drive→ack round-trips stayed under 5 ms during a classification. The worker uses about 2 CPU cores for about 3 s per fire, and the server process used about 600–780 MB RAM with the model loaded.

## How it works
1. Camera frames from the rover go into a small buffer (last 10, identical frames skipped; the simulator's SVG frames are ignored).
2. A fire start (telemetry `fireActive` false→true, or a `fire` alert) triggers a run, unless one is running or the last run was under `FIRE_TYPE_COOLDOWN_MS` ago.
3. It takes `FIRE_TYPE_FRAMES` frames (default 5) about 0.7 s apart and classifies each one with zero-shot phrases ("a frying pan on fire on a stove", …, "steam rising from a pot", …; full list in `server/fireType.mjs`). A class's score is the average of its phrases.
4. **Per frame:** SigLIP scores are separate yes/no scores, not percentages that add to 1. A frame counts for a class only if it beats the next-best class by `MARGIN` (0.05, in `fireType.mjs`) **and** beats every "no fire" phrase. Otherwise that frame is `unknown`.
5. **Vote:** a class that wins at least 3 frames is the answer; otherwise `unknown`. `agreement` (e.g. `"4/5"`) is the confidence signal. Raw model scores are never shown as percentages.
6. The server broadcasts `{"type":"fire_type", fireType, agreement, frames, model, timestamp, note}` and keeps the last one in `status.fireType` and `GET /api/fire-type` (needs the pairing code, like the other `/api` routes).

With `npm run pair -- --sim` the server sends a **clearly fake** result (`grease`, `4/5`, `model: "simulator"`), so the whole flow can be demoed with no robot and no model.

## Env vars
| Var | Default | |
|---|---|---|
| `FIRE_TYPE_ENABLED` | `true` | `false` turns it off |
| `FIRE_TYPE_MODEL` | `Xenova/siglip-base-patch16-224` | any zero-shot image model on Hugging Face with ONNX weights (e.g. `Xenova/clip-vit-base-patch32`) |
| `FIRE_TYPE_COOLDOWN_MS` | `30000` | min time between runs |
| `FIRE_TYPE_FRAMES` | `5` | frames per run |

## Commands
```bash
cd "WEB APP (PRANAV)/hero-site"
npm install
npm run warm-fire-type          # ONCE, at home, before the demo: downloads ~200 MB into .cache/fire-type-models/
npm run pair                    # real robot (loads the model in the background)
npm run pair -- --sim           # simulated robot + fake fire type, no model needed
npm run eval-fire-type -- ./my-photos   # measure it on your own photos
```
If the model can't load (offline, first run), the server logs one warning and every guess is `unknown`. Everything else keeps working.

`eval-fire-type` needs a folder with subfolders `grease/ electrical/ oven_microwave/ combustible/ no_fire/` of photos. It prints per-class accuracy, a confusion matrix, the **"wrong type but not unknown"** rate (the risky mistake), the unknown rate and time per image. It downloads no data.

## Honest limits
- Small zero-shot models are **not proven** to tell a grease fire from an electrical fire. Flames look alike; the model mostly sees the *scene* (a pan, an oven door, a plug).
- Expect **many `unknown`s**. That is on purpose: unknown is better than a confident wrong answer.
- **No accuracy has been measured yet.** Collect real photos from our kitchen/demo setup and run `eval-fire-type` before saying anything about accuracy. A sanity check on a single demo photo (`pan-fire.jpg` → grease 5/5, the app screenshot → unknown) is not an accuracy number.
- `MARGIN` may need tuning: if almost everything is `unknown`, try lowering it and re-run `eval-fire-type`, watching the "wrong type" rate.
