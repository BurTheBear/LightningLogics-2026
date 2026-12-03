# PyroBot iPhone app

SwiftUI app to **control PyroBot**. Open `Untitled Project.xcodeproj` in Xcode and press Run.

## Screens
Bottom bar: **Home · Control · Events**, plus the **Pyro** button (chat).
- **Home**: is the kitchen clear, is Pyro connected (status line), recent events.
- **Control**: one button pinned at the top (**Pair the robot** with no robot, red **Stop Pyro** while running, green **Start Pyro** after a stop; only a supervisor can start), live camera, hold-to-drive arrows with Slow / Normal / Fast, fire blanket (our own confirm screen first, then "Is the fire out?"), send to a station / patrol / dock (planned on the rover).
- **Events**: fire / smoke / stop history. Fire events can show a small **fire type chip** ("Grease fire", "Electrical", "Oven or microwave", "Paper or cloth", "Unknown type") labelled **AI guess, not verified**, plus one safety tip. It comes from the server's `fire_type` message (see `WEB APP (PRANAV)/hero-site/FIRE-TYPE.md`), is information only, and never controls the blanket, driving or stop.
- **Pyro chat**: "Is the kitchen clear?", "Stop", "Go to the grill".
- **Settings** (gear on Home): role (supervisor / chef), alerts, detection sensitivity, pair or forget the robot.

**Until the robot is connected, nothing pretends to move:** every control shows a "Can't control Pyro right now" toast with the reason.

## Look
Midnight `#02070A` background (60%), electric blue `#0297DE` for primary actions and selection (30%), cantaloupe `#FC734D` for fire and the blanket (10%). Red only for Stop. No stock sliders or system blue: use `Panel`, `.buttonStyle(.pyro(...))`, `StepPicker` and `StatusLine` from `Theme.swift`.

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
| `MyApp/ContentView.swift` | Bottom bar, sheets, toast, `pyrobot://` link handling |
| `MyApp/HomeView.swift` | Home |
| `MyApp/ControlView.swift` | Control tab + blanket confirm sheet |
| `MyApp/OtherViews.swift` | Events, Settings, Pair the robot |
| `MyApp/ChatView.swift` | Pyro chat |
| `Config/Info.plist` | `pyrobot://` link scheme and local Wi-Fi access |
