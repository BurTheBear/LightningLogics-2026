import SwiftUI
import Observation

// MARK: - Kitchen basics

enum Zone: String, CaseIterable, Identifiable {
    case grill = "Grill"
    case fryers = "Fryers"
    case stove = "Stove"
    case prep = "Prep"
    case dish = "Dish"

    var id: String { rawValue }
}

struct Incident: Identifiable {
    enum Kind: String { case fire = "Fire", smoke = "Smoke", stop = "Stop", info = "Note" }

    let id = UUID()
    var kind: Kind
    var place: String
    var date: Date
    var note: String
    var isSample = false
    /// AI guess of the fire type from the server ("grease", "electrical", …). Information only.
    var fireType: String?
    var fireTypeAgreement: String?
    /// The server's alert id, so reconnecting doesn't add the same event twice.
    var serverID: String?
    /// True for a "fire detected" alert (not "blanket laid"): the fire type belongs on this one.
    var isDetection = false

    var tint: Color {
        switch kind {
        case .fire: .pyroOrange
        case .stop: .stopRed
        case .smoke, .info: .ink3
        }
    }
}

/// The server's fire type guess. INFORMATION ONLY: it never controls the blanket, driving or stop.
enum FireTypeGuess {
    static let lastLine = "If it is spreading or not out, get everyone out and call 911."

    static func label(_ type: String?) -> String {
        switch type {
        case "grease": "Grease fire"
        case "electrical": "Electrical"
        case "oven_microwave": "Oven or microwave"
        case "combustible": "Paper or cloth"
        default: "Unknown type"
        }
    }

    /// One short safety tip per type, always ending with the 911 line.
    static func tip(_ type: String?) -> String {
        let first: String? = switch type {
        case "grease": "Turn off the burner. Slide a lid or baking sheet over the pan. Never use water."
        case "oven_microwave": "Oven: keep the door closed and turn it off. Microwave: keep the door closed and unplug it."
        case "electrical": "Never use water. Unplug it only if that is safe."
        case "combustible": "Water is okay on a small paper or cloth fire."
        default: nil
        }
        guard let first else { return lastLine }
        return "\(first) \(lastLine)"
    }
}

struct ChatMessage: Identifiable, Equatable {
    enum Sender { case user, pyro }

    let id = UUID()
    var sender: Sender
    var text: String
    var date = Date.now
}

enum DriveDirection: String, CaseIterable {
    case forward, back, left, right

    var symbol: String {
        switch self {
        case .forward: "chevron.up"
        case .back: "chevron.down"
        case .left: "chevron.left"
        case .right: "chevron.right"
        }
    }

    /// Server drive command: throttle -1…1 (back/forward), steer -1…1 (left/right).
    var throttle: Double { self == .forward ? 1 : (self == .back ? -1 : 0) }
    var steer: Double { self == .right ? 1 : (self == .left ? -1 : 0) }
}

enum DriveSpeed: String, CaseIterable, Identifiable {
    case slow = "Slow", normal = "Normal", fast = "Fast"
    var id: String { rawValue }
    /// Server `speedLimit` (it clamps to 0.2…1.0).
    var limit: Double {
        switch self {
        case .slow: 0.3
        case .normal: 0.5
        case .fast: 0.8
        }
    }
}

enum Sensitivity: String, CaseIterable, Identifiable {
    case low = "Low", medium = "Medium", high = "High"
    var id: String { rawValue }
}

enum StaffRole: String, CaseIterable, Identifiable {
    case supervisor = "Supervisor"
    case chef = "Chef"
    var id: String { rawValue }
}

enum LinkState: Equatable {
    case notPaired
    case connecting
    case connected
    case failed(String)
}

// MARK: - App state

@Observable
final class PyroStore {
    // Connection
    var pairing: Pairing? = Pairing.load()
    var link: LinkState = .notPaired
    var roverOnline = false
    var isSimulator = false

    // Live robot state (from server telemetry)
    var manualStop = false
    var roverStatus: String?
    var batteryPct: Int?
    var fireActive = false
    var confidence: Double?
    var blanketLoaded: Bool?
    var deploying = false
    /// A person said the fire is out. Ends fire mode until the next fire or a blanket reload.
    var fireOutConfirmed = false
    var armAngle: Double?    // 0 = stowed, 180 = blanket laid
    var cameraFrame: Data?   // latest JPEG from the robot camera

    // Controls
    var speed: DriveSpeed = .slow
    var awaitingBlanketToken = false

    // Settings
    var role: StaffRole = .supervisor
    var notificationsOn = true
    var sensitivity: Sensitivity = .medium {
        didSet { if link == .connected { command("sensitivity", ["level": sensitivity.rawValue.lowercased()]) } }
    }

    // Kitchen history
    var incidents: [Incident] = [
        Incident(kind: .smoke, place: "Fryers", date: .now.addingTimeInterval(-60 * 47),
                 note: "Light smoke from fryer 2. Cleared on its own.", isSample: true),
        Incident(kind: .fire, place: "Grill", date: .now.addingTimeInterval(-60 * 60 * 26),
                 note: "Small pan fire. Pyro laid the blanket on its own.", isSample: true),
    ]

    // Chat
    var messages: [ChatMessage] = [
        ChatMessage(sender: .pyro, text: "I'm Pyro. I watch the kitchen for fire and smoke. Ask me how the kitchen is, or tell me what to do.")
    ]
    var isPyroTyping = false

    // On-screen toast
    var toast: Toast?

    // Fire type guess that arrived before its fire event (attached when the fire alert comes, within 60 s)
    private var pendingFireType: (type: String, agreement: String?, date: Date)?

    private let socket = RobotSocket()
    private var driveTask: Task<Void, Never>?
    private var toastTask: Task<Void, Never>?

    init() {
        socket.onMessage = { [weak self] in self?.handle($0) }
        socket.onClose = { [weak self] in self?.socketClosed() }
        if pairing != nil { connect() }
    }

    // MARK: Status

    /// The robot can be driven only when the server is reached *and* the rover is online.
    var canControl: Bool { link == .connected && roverOnline }

    var kitchenIsClear: Bool { !fireActive }

    /// Where Pyro is in handling a fire. Drives "fire mode" across the app.
    enum FirePhase: Int, Comparable {
        case none, spotted, laying, blanketDown
        static func < (a: Self, b: Self) -> Bool { a.rawValue < b.rawValue }
    }

    var firePhase: FirePhase {
        guard canControl else { return .none }
        let status = roverStatus ?? ""
        if deploying || status == "deploying" { return .laying }
        if fireActive { return blanketLoaded == false ? .blanketDown : .spotted }
        if status.contains("smothered"), blanketLoaded == false, !fireOutConfirmed { return .blanketDown }
        return .none
    }

    /// Why controls don't work yet, in plain words.
    var notReadyReason: String {
        switch link {
        case .notPaired: "Pyro isn't paired with this phone yet."
        case .connecting: "Still connecting to Pyro."
        case .failed: "The robot server is offline."
        case .connected: roverOnline ? "" : "The server is on, but the rover isn't connected."
        }
    }

    /// The fixed-width status line.
    var statusText: String {
        switch link {
        case .notPaired: return "not paired"
        case .connecting: return "connecting to \(pairing?.host ?? "server")"
        case .failed: return "offline"
        case .connected:
            guard roverOnline else { return "server on · rover off" }
            if manualStop { return "stopped · stop is on" }
            if fireActive {
                return confidence.map { "fire seen · \(Int($0))%" } ?? "fire seen"
            }
            var parts = [readable(roverStatus) ?? "ready"]
            if let batteryPct { parts.append("battery \(batteryPct)%") }
            if isSimulator { parts.append("sim") }
            return parts.joined(separator: " · ")
        }
    }

    var statusColor: Color {
        guard canControl else { return link == .connecting ? .pyroBlue : .ink3 }
        if manualStop { return .stopRed }
        if fireActive { return .pyroOrange }
        return .okGreen
    }

    private func readable(_ raw: String?) -> String? {
        guard let raw, !raw.isEmpty, raw != "disconnected" else { return nil }
        return raw.replacingOccurrences(of: "_", with: " ")
    }

    // MARK: Pairing

    func pair(_ new: Pairing) {
        pairing = new
        new.save()
        connect()
    }

    func connect() {
        guard let pairing, let url = pairing.socketURL else {
            link = .notPaired
            return
        }
        link = .connecting
        roverOnline = false
        socket.connect(to: url)
    }

    func forgetRobot() {
        socket.disconnect()
        Pairing.forget()
        pairing = nil
        link = .notPaired
        roverOnline = false
        cameraFrame = nil
    }

    private func socketClosed() {
        let wasConnected = link == .connected
        roverOnline = false
        stopDriveLoop()
        link = .failed(wasConnected
            ? "Lost the connection to the robot server."
            : "Couldn't connect. Check the address and code, and that the phone is on the same Wi-Fi as the laptop.")
    }

    // MARK: Robot commands

    /// Every control goes through here. Until Pyro is ready, it shows a toast and does nothing.
    @discardableResult
    private func ensureCanControl() -> Bool {
        guard canControl else {
            show(Toast(title: "Can't control Pyro right now", detail: notReadyReason))
            return false
        }
        return true
    }

    private func command(_ cmd: String, _ extra: [String: Any] = [:]) {
        var message: [String: Any] = ["type": "command", "cmd": cmd]
        message.merge(extra) { _, new in new }
        socket.send(message)
    }

    /// Hold-to-drive: re-sends the drive command every 200 ms while the button is held.
    /// The server brakes on its own if nothing arrives for 650 ms (dead-man switch).
    func startDriving(_ direction: DriveDirection) {
        guard ensureCanControl() else { return }
        guard !manualStop else {
            show(Toast(title: "Stop is on", detail: "Clear the stop before driving."))
            return
        }
        stopDriveLoop()
        let speed = speed.limit
        driveTask = Task { [weak self] in
            while !Task.isCancelled {
                self?.command("drive", ["throttle": direction.throttle, "steer": direction.steer, "speedLimit": speed])
                try? await Task.sleep(for: .milliseconds(200))
            }
        }
    }

    func stopDriving() {
        guard driveTask != nil else { return }
        stopDriveLoop()
        command("stop")
    }

    private func stopDriveLoop() {
        driveTask?.cancel()
        driveTask = nil
    }

    /// Big red stop. Works as soon as the server is reached, even without the rover.
    func emergencyStop() {
        stopDriveLoop()
        guard link == .connected else {
            show(Toast(title: "Can't control Pyro right now",
                       detail: "\(notReadyReason) Use the stop switch on the robot."))
            return
        }
        manualStop = true
        command("estop", ["reason": "Stop pressed in the iPhone app"])
    }

    func clearStop() {
        guard ensureCanControl() else { return }
        guard role == .supervisor else {
            show(Toast(title: "Ask a supervisor", detail: "Only a supervisor can start Pyro again."))
            return
        }
        command("clear_estop")
    }

    /// Manual deploy (the rover also deploys on its own above 80%). Call after the on-screen confirm. Asks the server for a one-time
    /// confirm token first, then sends the deploy command with it (see `handle`).
    func deployBlanket() {
        guard ensureCanControl() else { return }
        awaitingBlanketToken = true
        socket.send(["type": "request_confirm_token", "action": "deploy_blanket"])
    }

    func confirmFireOut(_ isOut: Bool) {
        guard ensureCanControl() else { return }
        command("confirm_extinguished", ["extinguished": isOut])
        fireOutConfirmed = isOut
    }

    /// Planned (rover v2): go to a station, patrol, dock. The rover doesn't support these yet.
    func go(to zone: Zone) {
        guard ensureCanControl() else { return }
        command("goto", ["zone": zone.rawValue.lowercased()])
    }

    func startPatrol() {
        guard ensureCanControl() else { return }
        command("patrol")
    }

    func dock() {
        guard ensureCanControl() else { return }
        command("dock")
    }

    // MARK: Server messages

    private func handle(_ msg: [String: Any]) {
        switch msg["type"] as? String {
        case "hello":
            link = .connected
            if let status = msg["status"] as? [String: Any] {
                apply(status: status)
                loadHistory(from: status) // events that happened before this phone connected
            }
            show(Toast(title: roverOnline ? "Pyro is connected" : "Server connected",
                       detail: roverOnline ? nil : "Waiting for the rover to come online."))
        case "status":
            if let status = msg["status"] as? [String: Any] { apply(status: status) }
        case "telemetry":
            if let t = msg["telemetry"] as? [String: Any] { apply(telemetry: t) }
            if let stop = msg["manualStop"] as? Bool { manualStop = stop }
        case "alert":
            if let alert = msg["alert"] as? [String: Any] { add(alert: alert) }
        case "camera_frame":
            if let b64 = msg["data"] as? String, let data = Data(base64Encoded: b64) {
                cameraFrame = data
            }
        case "fire_type":
            apply(fireType: msg)
        case "confirm_token":
            guard awaitingBlanketToken else { return }
            awaitingBlanketToken = false
            if let token = msg["token"] as? String {
                command("deploy_blanket", ["confirmationToken": token])
            } else {
                show(Toast(title: "Blanket not laid", detail: msg["error"] as? String))
            }
        case "command_ack":
            if msg["ok"] as? Bool == false {
                let error = msg["error"] as? String ?? ""
                if error.hasPrefix("Unknown command") {
                    show(Toast(title: "Pyro can't do that yet",
                               detail: "The rover doesn't support this command yet. Drive it with the arrows."))
                } else {
                    show(Toast(title: "Pyro didn't do that", detail: error.isEmpty ? nil : error))
                }
            }
        default:
            break
        }
    }

    private func apply(status: [String: Any]) {
        roverOnline = status["roverConnected"] as? Bool ?? false
        manualStop = status["manualStop"] as? Bool ?? false
        isSimulator = (status["roverInfo"] as? [String: Any])?["isSimulator"] as? Bool ?? false
        if let t = status["telemetry"] as? [String: Any] { apply(telemetry: t) }
        if !roverOnline { cameraFrame = nil }
    }

    private func apply(telemetry t: [String: Any]) {
        roverStatus = t["status"] as? String
        if t["fireActive"] as? Bool == true, !fireActive { fireOutConfirmed = false }
        if t["blanketLoaded"] as? Bool == true { fireOutConfirmed = false }
        batteryPct = (t["batteryPct"] as? Double).map { Int($0.rounded()) }
        fireActive = t["fireActive"] as? Bool ?? false
        confidence = t["confidence"] as? Double
        blanketLoaded = t["blanketLoaded"] as? Bool
        deploying = t["deploying"] as? Bool ?? false
        armAngle = t["armAngleDeg"] as? Double
    }

    private func add(alert: [String: Any]) {
        guard var incident = incident(from: alert, date: .now) else { return }
        if let id = incident.serverID, incidents.contains(where: { $0.serverID == id }) { return }
        incidents.removeAll(where: \.isSample)
        if incident.isDetection, let pending = pendingFireType, Date.now.timeIntervalSince(pending.date) <= 60 {
            incident.fireType = pending.type
            incident.fireTypeAgreement = pending.agreement
            pendingFireType = nil
        }
        incidents.insert(incident, at: 0)
    }

    private func incident(from alert: [String: Any], date: Date) -> Incident? {
        let level = alert["level"] as? String ?? "info"
        let kind: Incident.Kind = switch level {
        case "fire", "deploy": .fire
        case "estop": .stop
        default: .info
        }
        guard kind != .info else { return nil }
        return Incident(kind: kind, place: "Kitchen", date: date,
                        note: alert["title"] as? String ?? "Pyro alert",
                        serverID: alert["id"] as? String, isDetection: level == "fire")
    }

    /// The server keeps recent alerts and the last fire type guess. Show them after (re)connecting.
    private func loadHistory(from status: [String: Any]) {
        let known = Set(incidents.compactMap(\.serverID))
        let past = (status["alerts"] as? [[String: Any]] ?? []).compactMap { alert -> Incident? in
            guard let date = serverDate(alert["timestamp"]),
                  let incident = incident(from: alert, date: date),
                  let id = incident.serverID, !known.contains(id)
            else { return nil }
            return incident
        }
        if !past.isEmpty {
            incidents.removeAll(where: \.isSample)
            incidents = (incidents + past).sorted { $0.date > $1.date }
        }
        // Attach the last guess to the detection it was made for (within 60 s before it).
        if let guess = status["fireType"] as? [String: Any],
           let type = guess["fireType"] as? String,
           let made = serverDate(guess["timestamp"]),
           let index = incidents.firstIndex(where: {
               $0.isDetection && (-5.0...60.0).contains(made.timeIntervalSince($0.date))
           }) {
            incidents[index].fireType = type
            incidents[index].fireTypeAgreement = guess["agreement"] as? String
        }
    }

    private func serverDate(_ value: Any?) -> Date? {
        guard let text = value as? String else { return nil }
        let precise = try? Date(text, strategy: Date.ISO8601FormatStyle(includingFractionalSeconds: true))
        return precise ?? (try? Date(text, strategy: .iso8601))
    }

    /// `fire_type` from the server: attach the AI guess to the latest fire detection (information only).
    private func apply(fireType msg: [String: Any]) {
        guard let type = msg["fireType"] as? String, !type.isEmpty else { return }
        let agreement = msg["agreement"] as? String
        if let index = incidents.firstIndex(where: { $0.isDetection && !$0.isSample }),
           Date.now.timeIntervalSince(incidents[index].date) <= 60 {
            incidents[index].fireType = type
            incidents[index].fireTypeAgreement = agreement
            pendingFireType = nil
        } else {
            pendingFireType = (type, agreement, .now)
        }
    }

    // MARK: Toast

    func show(_ new: Toast) {
        toast = new
        toastTask?.cancel()
        toastTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(3))
            guard !Task.isCancelled else { return }
            self?.toast = nil
        }
    }

    // MARK: Chat

    func ask(_ text: String) {
        let clean = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty, !isPyroTyping else { return }
        messages.append(ChatMessage(sender: .user, text: clean))
        isPyroTyping = true
        Task {
            try? await Task.sleep(for: .milliseconds(600))
            messages.append(ChatMessage(sender: .pyro, text: reply(to: clean)))
            isPyroTyping = false
        }
    }

    func newChat() {
        messages = [messages[0]]
    }

    /// Simple built-in answers. Later this can call the team's AI assistant instead.
    private func reply(to text: String) -> String {
        let t = text.lowercased()
        let words = Set(t.split(whereSeparator: { !$0.isLetter }).map(String.init))

        // Anything that moves the robot: refuse with a toast until Pyro is ready.
        let control: (action: () -> Void, done: String)? = {
            if t.contains("stop") || t.contains("freeze") {
                return (emergencyStop, "Stopped. I won't move until a supervisor taps Start Pyro.")
            }
            if let zone = Zone.allCases.first(where: { t.contains($0.rawValue.lowercased()) }),
               t.contains("go") || t.contains("send") || t.contains("check") || t.contains("move") {
                return ({ self.go(to: zone) }, "Heading to the \(zone.rawValue.lowercased()).")
            }
            if t.contains("dock") || t.contains("charge") { return (dock, "Heading back to my dock.") }
            if t.contains("patrol") { return (startPatrol, "Starting my patrol.") }
            if words.contains("drive") || t.contains("forward") || t.contains("turn") {
                return ({ self.ensureCanControl() }, "Use the Control tab and hold an arrow to drive me.")
            }
            return nil
        }()
        if let control {
            let wasReady = canControl || (link == .connected && t.contains("stop"))
            control.action()
            return wasReady ? control.done : "I can't control the robot right now. \(notReadyReason)"
        }

        if t.contains("blanket") || t.contains("put out") || t.contains("extinguish") {
            return "When I'm more than 80% sure I see a small fire, like a pan fire, I lay my fire blanket over it on my own. Tap Stop Pyro any time to halt the arm. For anything bigger, use the extinguisher and call 911."
        }
        if t.contains("spill") || t.contains("mop") {
            return "I only handle fire and smoke. Spills are still a job for the team."
        }
        if t.contains("battery") {
            return batteryPct.map { "My battery is at \($0)%." } ?? "I can't read my battery right now. \(notReadyReason)"
        }
        if t.contains("clear") || t.contains("safe") || t.contains("status") || words.contains("ok") || words.contains("okay") {
            guard canControl else { return "I can't see the kitchen right now. \(notReadyReason)" }
            return fireActive ? "No. I can see fire. Check the Control tab now." : "The kitchen is clear. No fire right now."
        }
        if t.contains("last") || t.contains("history") || t.contains("tonight") {
            guard let last = incidents.first else { return "No events yet." }
            return "Last event: \(last.kind.rawValue.lowercased()) at the \(last.place.lowercased()), \(last.date.formatted(.relative(presentation: .named))). \(last.note)"
        }
        if !words.isDisjoint(with: ["hi", "hello", "hey", "yo", "sup"]) {
            return "Hey. Want to know if the kitchen is clear?"
        }
        return "I can tell you if the kitchen is clear, stop, go to a station (\"go to the grill\"), patrol or dock."
    }
}
