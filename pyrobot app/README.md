# PyroBot iPhone app

SwiftUI app to **control PyroBot**. Open `Untitled Project.xcodeproj` in Xcode and press Run.

## Screens
Tab bar: **Home · Control · Events**, plus the round **Pyro** button (chat).
- **Home**: is the kitchen clear, is Pyro connected (status line), passive AEGIS-DRAG front yellow blanket readiness badge (`0.25 ft / 7.62 cm` camera-to-fire stop, `20%` Medium fire threshold), recent events.
- **Control**: one button pinned at the top (**Pair the robot** with no robot, red **Stop Pyro** while running, green **Start Pyro** after a stop; only a supervisor can start), live 60 FPS camera with calibrated distance detection boxes, smooth analog joystick with Slow 30% / Normal 50% / Fast 80% / Max 100%, battery check, **AEGIS-DRAG Passive Blanket** readiness & live telemetry relay strip (100% passive front yellow fiberglass fire blanket with zero arm motors, exact `0.25 ft (7.62 cm)` camera-to-fire stop placing the front yellow blanket directly on top of the fire, live `TURN LEFT / TURN RIGHT / MOVE FORWARD / STOPPED 0.25 FT / BLANKET ON FIRE · 0.25 FT / YELLOW BLANKET SMOTHER`, `L/R %` motors, bearing, and calibrated/HC-SR04 distance `~0.25 ft (7.62 cm)`, plus "Yes, it's out" confirmation after a fire clears), send to a station / patrol / dock.
- **Events**: fire, smoke, and safety-hold history (sample placeholders are automatically replaced once real events arrive from the connected robot). When connected directly to the Arduino UNO Q, events and status reflect Atharv's on-chip AI stack — fire detection (`20%` default Medium threshold), candle immunity, smoke, fire danger level (`scene_verifier`), human/obstacle holds (`obstacle_detections`), and autonomous movement guidance.
- **Pyro chat**: "Is the kitchen clear?", "Stop", "Go to the grill", or ask about live fire danger level, obstacles, smoke, candle immunity, battery, passive AEGIS-DRAG front yellow blanket (`0.25 ft / 7.62 cm` camera-to-fire stop), and movement guidance.
- **Settings** (gear on Home): data source (Live / Sample), role (Guest / Supervisor / Chef), alerts, fire detection sensitivity (`Low 35%` / `Medium 20%` default / `High 15%`), pair or forget the robot.

**Until the robot is connected, nothing pretends to move:** every control shows a "Can't control Pyro right now" toast with the reason.

## Look
Apple TV style (with a little Apple Games), in Pyro colours:
- **Poster heroes**: Home and Control open with a moving flame gradient (`FlameBackdrop`; the live camera displays cleanly under the hero on Control when a JPEG frame arrives), a pill badge, a big compressed title, and a white capsule button next to a round Liquid Glass button.
- **Liquid Glass**: the native tab bar (Home · Control · Events, with **Pyro chat as the separate round button**), glass circles, glass pickers and the glass chat composer.
- **Apple Games touch**: "Send Pyro" stations are bright gradient tiles.
- **Motion** (`Motion.swift`): a short flame launch intro; **fire mode** (Home and Control show a passive AEGIS-DRAG fire timeline card, Spotted → 0.25 ft stop → Cleared, with a live calibrated standoff ring tuned to `0.25 ft / 7.62 cm`; Events and chat get a glass fire banner; haptics when a fire starts and ends); skeleton loaders while connecting; cards rise in with a small stagger. All of it respects Reduce Motion.
- Colours: midnight `#02070A` background, electric blue `#0297DE` for selection and links, the flame gradient (amber → cantaloupe `#FC734D` → ember) for fire and the blanket. Red only for Stop.
- Use the pieces in `Theme.swift` (`FlameBackdrop`, `Panel`, `SectionHeader`, `HeroBadge`, `HeroTitle`, `.buttonStyle(.pyro(...))`, `GlassCircleButton`, `StepPicker`, `GradientTile`, `StatusLine`), not stock controls or system blue.

## Connecting to the robot (quick pair)
1. Laptop, phone and robot on the same Wi-Fi.
2. Laptop: `cd "WEB APP (PRANAV)/hero-site" && npm install && npm run pair` (add `-- --sim` for the simulated rover).
3. Scan the QR code with the iPhone Camera and tap the PyroBot link. Or type the address and code in **Settings → Pair the robot**.

Full protocol: [`HARDWARE (VIVAN)/ROBOT-LINK.md`](../HARDWARE%20(VIVAN)/ROBOT-LINK.md).

## Files
| File | What it does |
|---|---|
| `MyApp/PyroStore.swift` | App state, every robot command (and the not-connected toast), server messages, Pyro's chat answers |
| `MyApp/RobotLink.swift` | `Pairing` (address + code, `pyrobot://pair` links) and the WebSocket to the Pyro Connect server |
| `MyApp/Theme.swift` | Colours, `Panel`, buttons, `StepPicker`, `StatusLine`, toast |
| `MyApp/Motion.swift` | Launch intro, `riseIn`, skeletons + `shimmer`, fire banner, passive AEGIS-DRAG fire timeline card, standoff ring |
| `MyApp/ContentView.swift` | Bottom bar, sheets, toast, `pyrobot://` link handling |
| `MyApp/HomeView.swift` | Home |
| `MyApp/ControlView.swift` | Control tab, live camera + DetectionBoxes, AnalogJoystickView, AEGIS-DRAG readiness card |
| `MyApp/OtherViews.swift` | Events, Settings, Pair the robot |
| `MyApp/ChatView.swift` | Pyro chat |
| `Config/Info.plist` | `pyrobot://` link scheme and local Wi-Fi access |
