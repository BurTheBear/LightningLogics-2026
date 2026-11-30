# PyroBot iPhone app

SwiftUI app for PyroBot. Open `Untitled Project.xcodeproj` in Xcode and press Run.

## Tabs
- **Home** – is the kitchen clear, where Pyro is, battery, recent fire/smoke events, quick actions.
- **Pyro** – chat with the assistant ("Is the kitchen clear?", "Go to the grill", "Return to dock").
- **Control** – drive the robot, set speed, send it to a station, lay the fire blanket (always asks a person to confirm first), emergency stop.

## Files
| File | What it does |
|---|---|
| `MyApp/PyroStore.swift` | All app data, Pyro's built-in chat answers, and robot commands |
| `MyApp/ContentView.swift` | The tab bar |
| `MyApp/HomeView.swift` | Home tab |
| `MyApp/ChatView.swift` | Chat tab |
| `MyApp/ControlView.swift` | Robot control tab |

## Hooking up the real robot later
Right now the app runs in **demo mode** (`DemoRobotLink`). When the robot runs a small web server,
switch `link` in `PyroStore` to `HTTPRobotLink(baseURL: URL(string: "http://<robot-ip>")!)`.
It sends JSON like `{ "action": "drive", "direction": "left", "speed": 0.4 }` to `POST /command`.
Agree the command format with Abhi (AI ASSISTANT folder) and Vivan (HARDWARE).
For plain `http://` on a local network you'll also need to allow local networking in the app's Info settings.
