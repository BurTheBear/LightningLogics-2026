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

    var symbol: String {
        switch self {
        case .grill: "flame"
        case .fryers: "frying.pan"
        case .stove: "stove"
        case .prep: "fork.knife"
        case .dish: "drop"
        }
    }
}

enum RobotMode: String {
    case patrolling = "Patrolling"
    case idle = "Idle"
    case moving = "Moving"
    case manual = "Manual control"
    case docked = "Charging"
    case stopped = "Stopped"

    var symbol: String {
        switch self {
        case .patrolling: "figure.walk.motion"
        case .idle: "pause.circle"
        case .moving: "location.north.line"
        case .manual: "gamecontroller"
        case .docked: "bolt.fill"
        case .stopped: "stop.circle"
        }
    }
}

struct Incident: Identifiable {
    enum Kind: String { case fire = "Fire", smoke = "Smoke" }

    let id = UUID()
    var kind: Kind
    var zone: Zone
    var date: Date
    var note: String

    var symbol: String { kind == .fire ? "flame.fill" : "smoke.fill" }
    var tint: Color { kind == .fire ? .orange : .gray }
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
}

// MARK: - Robot link (the part that will talk to the real robot later)

/// One command sent to the robot. This becomes JSON, e.g.
/// `{ "action": "drive", "direction": "left", "speed": 0.4, "timestamp": ... }`.
/// Agree the final shape with Abhi (AI ASSISTANT folder) and Vivan (HARDWARE).
struct RobotCommand: Codable, Equatable {
    var action: String          // drive, stop, goto, dock, patrol, deploy_blanket, retract_arm
    var direction: String? = nil
    var zone: String? = nil
    var speed: Double? = nil
    var timestamp = Date.now
}

protocol RobotLink {
    func send(_ command: RobotCommand) async throws
}

/// Pretends to be the robot so the app works before the hardware is ready.
struct DemoRobotLink: RobotLink {
    func send(_ command: RobotCommand) async throws {
        try await Task.sleep(for: .milliseconds(150))
    }
}

/// Sends commands to the robot over Wi-Fi: POST http://<address>/command
/// Not used yet — switch to it once the robot runs a small web server.
struct HTTPRobotLink: RobotLink {
    var baseURL: URL

    func send(_ command: RobotCommand) async throws {
        var request = URLRequest(url: baseURL.appending(path: "command"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        request.httpBody = try encoder.encode(command)
        _ = try await URLSession.shared.data(for: request)
    }
}

enum StaffRole: String, CaseIterable, Identifiable {
    case supervisor = "Supervisor"
    case chef = "Chef"
    var id: String { rawValue }
}

// MARK: - App state

@Observable
final class PyroStore {
    // Robot
    var mode: RobotMode = .patrolling
    var zone: Zone = .grill
    var battery: Double = 0.82
    var speed: Double = 0.4
    var armDeployed = false
    var isConnected = false
    var robotAddress = "192.168.1.50"
    var activity: [String] = ["Started patrol at the grill"]
    var lastError: String?

    // Settings
    var role: StaffRole = .supervisor
    var alertSensitivity = 0.6
    var notificationsOn = true

    // Kitchen
    var incidents: [Incident] = [
        Incident(kind: .smoke, zone: .fryers, date: .now.addingTimeInterval(-60 * 47),
                 note: "Light smoke from fryer 2. Cleared on its own."),
        Incident(kind: .fire, zone: .grill, date: .now.addingTimeInterval(-60 * 60 * 26),
                 note: "Small pan fire. Blanket laid after chef confirmed."),
    ]
    var activeAlert: Incident?

    // Chat
    var messages: [ChatMessage] = [
        ChatMessage(sender: .pyro, text: "Hi, I'm Pyro. I watch the kitchen for fire and smoke. Ask me anything, or tell me where to go.")
    ]
    var isPyroTyping = false

    var kitchenIsClear: Bool { activeAlert == nil }

    private var link: RobotLink { DemoRobotLink() }

    // MARK: Robot commands

    func drive(_ direction: DriveDirection) {
        mode = .manual
        send(RobotCommand(action: "drive", direction: direction.rawValue, speed: speed),
             log: "Drive \(direction.rawValue)")
    }

    func emergencyStop() {
        mode = .stopped
        send(RobotCommand(action: "stop"), log: "Emergency stop")
    }

    func go(to zone: Zone) {
        mode = .moving
        self.zone = zone
        send(RobotCommand(action: "goto", zone: zone.rawValue.lowercased()), log: "Heading to \(zone.rawValue)")
    }

    func startPatrol() {
        mode = .patrolling
        send(RobotCommand(action: "patrol"), log: "Started patrol")
    }

    func dock() {
        mode = .docked
        send(RobotCommand(action: "dock"), log: "Returning to dock")
    }

    /// Only call this after a person has confirmed on screen.
    func deployBlanket() {
        armDeployed = true
        send(RobotCommand(action: "deploy_blanket", zone: zone.rawValue.lowercased()),
             log: "Fire blanket laid at \(zone.rawValue) (confirmed by staff)")
    }

    func retractArm() {
        armDeployed = false
        send(RobotCommand(action: "retract_arm"), log: "Arm put away")
    }

    func simulateSmokeAlert() {
        let alert = Incident(kind: .smoke, zone: .fryers, date: .now, note: "Smoke spotted by the camera.")
        activeAlert = alert
        incidents.insert(alert, at: 0)
        go(to: .fryers)
    }

    func clearAlert() {
        activeAlert = nil
        activity.insert("Alert marked safe", at: 0)
    }

    private func send(_ command: RobotCommand, log: String) {
        activity.insert(log, at: 0)
        if activity.count > 20 { activity.removeLast() }
        let link = link
        Task {
            do {
                try await link.send(command)
                lastError = nil
            } catch {
                lastError = "Couldn't reach the robot."
            }
        }
    }

    // MARK: Chat

    func ask(_ text: String) {
        let clean = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty, !isPyroTyping else { return }
        messages.append(ChatMessage(sender: .user, text: clean))
        isPyroTyping = true
        Task {
            try? await Task.sleep(for: .milliseconds(700))
            messages.append(ChatMessage(sender: .pyro, text: reply(to: clean)))
            isPyroTyping = false
        }
    }

    func newChat() {
        messages = [messages[0]]
    }

    /// Simple built-in answers. Later this can call the team's AI assistant API instead.
    private func reply(to text: String) -> String {
        let t = text.lowercased()
        let words = Set(t.split(whereSeparator: { !$0.isLetter }).map(String.init))

        if let zone = Zone.allCases.first(where: { t.contains($0.rawValue.lowercased()) }),
           t.contains("go") || t.contains("send") || t.contains("check") || t.contains("move") {
            go(to: zone)
            return "On my way to the \(zone.rawValue.lowercased()). I'll tell you if I see any fire or smoke."
        }
        if t.contains("stop") || t.contains("freeze") {
            emergencyStop()
            return "Stopped. I won't move until you tell me to."
        }
        if t.contains("dock") || t.contains("charge") {
            dock()
            return "Heading back to my dock to charge."
        }
        if t.contains("patrol") {
            startPatrol()
            return "Starting my patrol around every station."
        }
        if t.contains("blanket") || t.contains("put out") || t.contains("extinguish") {
            return "I can lay my fire blanket over a small, contained fire like a pan fire. For safety, a person has to confirm it on the Control tab first. For anything bigger, use the kitchen extinguisher and call 911."
        }
        if t.contains("spill") || t.contains("mop") {
            return "I only handle fire and smoke. Spills are still a job for the team."
        }
        if t.contains("battery") {
            return "My battery is at \(Int(battery * 100))%."
        }
        if t.contains("clear") || t.contains("safe") || t.contains("status") || words.contains("ok") || words.contains("okay") {
            if let alert = activeAlert {
                return "Not yet: there's \(alert.kind.rawValue.lowercased()) at the \(alert.zone.rawValue.lowercased()). I'm checking it now."
            }
            return "The kitchen is clear. No fire or smoke right now. I'm \(mode.rawValue.lowercased()) near the \(zone.rawValue.lowercased())."
        }
        if t.contains("where") {
            return "I'm at the \(zone.rawValue.lowercased()), \(mode.rawValue.lowercased())."
        }
        if t.contains("last") || t.contains("history") || t.contains("tonight") {
            guard let last = incidents.first else { return "No events yet." }
            return "Last event: \(last.kind.rawValue.lowercased()) at the \(last.zone.rawValue.lowercased()), \(last.date.formatted(.relative(presentation: .named))). \(last.note)"
        }
        if !words.isDisjoint(with: ["hi", "hello", "hey", "yo", "sup"]) {
            return "Hey! Want me to check a station?"
        }
        return "I can check if the kitchen is clear, go to a station (like \"go to the grill\"), stop, patrol, or dock. What do you need?"
    }
}
