# PyroBot iPhone app

SwiftUI app for PyroBot. Open `Untitled Project.xcodeproj` in Xcode and press Run.

## Screens
Floating bottom bar: **Search** (left circle) · **Home / Events / Control / Menu** (pill) · **Pyro** (right circle, opens the chat).
- **Home** – dark header with live status, swipeable stats and a 7/30-day chart; white sheet below with tips, setup checklist, quick actions, recent events.
- **Events** – every fire/smoke event, filter by type.
- **Control** – drive the robot, set speed, send it to a station, lay the fire blanket (always asks a person to confirm first), emergency stop.
- **Menu** – full list of places with fold-out sections; bottom row is Settings · Ask Pyro · Close.
- **Search** – find stations, actions and events.
- **Pyro chat** – ask "Is the kitchen clear?", "Go to the grill", "Return to dock".
- **Settings** – role (supervisor/chef), alerts, sensitivity, robot address.

## Files
| File | What it does |
|---|---|
| `MyApp/PyroStore.swift` | All app data, Pyro's built-in chat answers, and robot commands |
| `MyApp/ContentView.swift` | Floating bottom bar, menu bar, Pyro face |
| `MyApp/HomeView.swift` | Home screen (header, chart, cards) |
| `MyApp/OtherViews.swift` | Events, Menu, Search, Settings |
| `MyApp/ChatView.swift` | Pyro chat |
| `MyApp/ControlView.swift` | Robot control tab |

## Hooking up the real robot later
Right now the app runs in **demo mode** (`DemoRobotLink`). When the robot runs a small web server,
switch `link` in `PyroStore` to `HTTPRobotLink(baseURL: URL(string: "http://<robot-ip>")!)`.
It sends JSON like `{ "action": "drive", "direction": "left", "speed": 0.4 }` to `POST /command`.
Agree the command format with Abhi (AI ASSISTANT folder) and Vivan (HARDWARE).
For plain `http://` on a local network you'll also need to allow local networking in the app's Info settings.
