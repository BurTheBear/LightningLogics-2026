# PyroBot iPhone app

SwiftUI app to **control PyroBot**. Open `Untitled Project.xcodeproj` in Xcode and press Run.

## Screens
Tab bar: **Home · Control · Events**, plus the round **Pyro** button (chat).
- **Home**: is the kitchen clear, is Pyro connected (status line), recent events.
- **Control**: one button pinned at the top (**Pair the robot** with no robot, red **Stop Pyro** while running, green **Start Pyro** after a stop; only a supervisor can start), live camera, hold-to-drive arrows with Slow / Normal / Fast, fire blanket (our own confirm screen first, then "Is the fire out?"), send to a station / patrol / dock (planned on the rover).
- **Events**: fire, smoke, and safety-hold history (sample placeholders are automatically replaced once real events arrive from the connected robot). When connected directly to the Arduino UNO Q, events and status reflect Atharv's on-chip AI stack — fire detection, candle immunity, smoke, fire danger level (`scene_verifier`), human/obstacle holds (`obstacle_detections`), and autonomous movement guidance.
- **Pyro chat**: "Is the kitchen clear?", "Stop", "Deploy blanket", or ask about live fire danger level, obstacles, smoke, candle immunity, and movement guidance.
- **Settings** (gear on Home): role (supervisor / chef), alerts, detection sensitivity, **emergency contacts**, pair or forget the robot.
- **Camera**: the live camera is the top of Control. Tap it (or the expand button) for full screen, with a Stop button.
- **Fire alerts**: when Pyro sees a fire the phone gets a "🔥 FIRE" notification. Tapping it opens the **FIRE screen**: live camera, "FIRE" in big letters, a **Call 911** button and **Text the team** (Messages opens filled in with the camera picture; you tap Send, iOS never sends texts on its own). Who to call and text is set in Settings → Emergency contacts and saved **only on that phone** (this repo is public, so no phone numbers in git). For the demo the call button can ring a teammate; it then says "Demo: calls …, not 911". "Preview the fire screen" in Settings opens it without a fire. Notifications only arrive while the app is open or just backgrounded (no push server yet).

**Until the robot is connected, nothing pretends to move:** every control shows a "Can't control Pyro right now" toast with the reason.

## Look
Apple TV style (with a little Apple Games), in Pyro colours:
- **Poster heroes**: Home and Control open with a moving flame gradient (`FlameBackdrop`; the live camera replaces it on Control when a JPEG frame arrives), a pill badge, a big compressed title, and a white capsule button next to a round Liquid Glass button.
- **Liquid Glass**: the native tab bar (Home · Control · Events, with **Pyro chat as the separate round button**), glass circles, glass pickers and the glass chat composer.
- **Apple Games touch**: "Send Pyro" stations are bright gradient tiles.
- **Motion** (`Motion.swift`): a short flame launch intro; **fire mode** (Home and Control show a fire timeline card, Spotted → Laying → Blanket down, with a live arm-angle gauge; Events and chat get a glass fire banner; haptics when a fire starts and ends); skeleton loaders while connecting; cards rise in with a small stagger. All of it respects Reduce Motion.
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
| `MyApp/FireAlert.swift` | Fire notification, FIRE screen (camera, call, text the team), full-screen camera, emergency contacts |
| `MyApp/RobotLink.swift` | `Pairing` (address + code, `pyrobot://pair` links) and the WebSocket to the Pyro Connect server |
| `MyApp/Theme.swift` | Colours, `Panel`, buttons, `StepPicker`, `StatusLine`, toast |
| `MyApp/Motion.swift` | Launch intro, `riseIn`, skeletons + `shimmer`, fire banner, fire timeline card, arm gauge |
| `MyApp/ContentView.swift` | Bottom bar, sheets, toast, `pyrobot://` link handling |
| `MyApp/HomeView.swift` | Home |
| `MyApp/ControlView.swift` | Control tab + blanket confirm sheet |
| `MyApp/OtherViews.swift` | Events, Settings, Pair the robot |
| `MyApp/ChatView.swift` | Pyro chat |
| `Config/Info.plist` | `pyrobot://` link scheme and local Wi-Fi access |
