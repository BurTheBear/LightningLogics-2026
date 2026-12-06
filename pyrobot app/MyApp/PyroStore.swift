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
    /// The server's alert id, so reconnecting doesn't add the same event twice.
    var serverID: String?
    /// True for an active fire detection alert.
    var isDetection = false
    /// Live fire severity level from Atharv's on-chip UNO Q scene verifier (e.g. "Small contained", "Severe").
    var fireLevel: String?
    /// Live dangerous-fire probability percentage (0...100) from Atharv's on-chip UNO Q scene verifier.
    var dangerPct: Int?

    var tint: Color {
        switch kind {
        case .fire: .pyroOrange
        case .stop: .stopRed
        case .smoke, .info: .ink3
        }
    }
}

/// Live multi-task output from Atharv's on-chip Arduino UNO Q scene verifier (`scene_verifier`).
struct SceneVerifierState: Equatable {
    var model: String?
    var sceneClass: String
    var fireLevel: String
    var isDangerousProb: Double
    var firePresentProb: Double?

    var readableClass: String {
        switch sceneClass {
        case "no_fire": "No fire"
        case "safe_controlled_fire": "Safe flame / candle"
        case "dangerous_fire": "Dangerous fire"
        case "smoke_hazard": "Smoke hazard"
        default: sceneClass.replacingOccurrences(of: "_", with: " ").capitalized
        }
    }

    var readableLevel: String {
        switch fireLevel {
        case "none": "None"
        case "candle_level": "Candle level"
        case "small_contained": "Small contained"
        case "medium": "Medium"
        case "severe": "Severe"
        case "smoke_only": "Smoke only"
        default: fireLevel.replacingOccurrences(of: "_", with: " ").capitalized
        }
    }

    var dangerPct: Int {
        Int((max(0, min(1, isDangerousProb)) * 100).rounded())
    }
}

/// One live detection from Atharv's on-chip fire or obstacle/human model.
struct VisionDetection: Equatable {
    var label: String
    var confidence: Double
    /// Box around the thing the model found: [left, top, right, bottom] in camera-frame pixels.
    var bbox: [Double]? = nil
    /// Calibrated approximate distance from camera to the detected object in centimeters.
    var distanceCm: Double? = nil

    var formattedDistance: String? {
        guard let cm = distanceCm, cm.isFinite, cm > 0 else { return nil }
        let ft = cm / 30.48
        return cm < 30.0
            ? String(format: "~%.2f ft (%.2f cm)", ft, cm)
            : String(format: "~%.2f ft (%.0f cm)", ft, cm)
    }

    var readableLabel: String {
        switch label {
        case "dangerous_fire": "Dangerous fire"
        case "safe_candle_or_flame": "Safe flame / candle"
        case "smoke": "Smoke"
        case "person": "Person"
        case "furniture_obstacle": "Obstacle"
        case "kitchen_appliance": "Appliance"
        case "dynamic_pet": "Pet"
        default: label.replacingOccurrences(of: "_", with: " ").capitalized
        }
    }

    var confidencePct: Int {
        Int((max(0, min(1, confidence)) * 100).rounded())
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
    case slow = "Slow", normal = "Normal", fast = "Fast", max = "Max"
    var id: String { rawValue }
    /// Server `speedLimit` (0.30, 0.50, 0.80, 1.00 = Max 100%).
    var limit: Double {
        switch self {
        case .slow: 0.3
        case .normal: 0.5
        case .fast: 0.8
        case .max: 1.0
        }
    }
    var percentLabel: String {
        switch self {
        case .slow: "30%"
        case .normal: "50%"
        case .fast: "80%"
        case .max: "100%"
        }
    }
}

enum Sensitivity: String, CaseIterable, Identifiable {
    case low = "Low", medium = "Medium", high = "High"
    var id: String { rawValue }

    /// Fire detection confidence threshold sent to Arduino UNO Q (`conf_threshold`):
    /// Low = 35%, Medium (default) = 20%, High = 15%.
    var threshold: Double {
        switch self {
        case .low: 0.35
        case .medium: 0.20
        case .high: 0.15
        }
    }

    var percentLabel: String {
        switch self {
        case .low: "35%"
        case .medium: "20%"
        case .high: "15%"
        }
    }
}

enum StaffRole: String, CaseIterable, Identifiable {
    case guest = "Guest"
    case supervisor = "Supervisor"
    case chef = "Chef"
    var id: String { rawValue }
}

enum AppDataMode: String, CaseIterable, Identifiable {
    case live = "Live"
    case sample = "Sample"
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
    /// Switch anytime between Live Arduino UNO Q data and Sample preview (works even while connected).
    var dataMode: AppDataMode = (UserDefaults.standard.string(forKey: "pyro.dataMode").flatMap(AppDataMode.init(rawValue:))) ?? .live {
        didSet {
            UserDefaults.standard.set(dataMode.rawValue, forKey: "pyro.dataMode")
            if dataMode == .sample {
                stopDriving()
            }
        }
    }
    var isSampleMode: Bool { dataMode == .sample }
    var displayedIncidents: [Incident] { isSampleMode ? incidents.filter(\.isSample) : incidents }

    // Live robot state (from server telemetry)
    var manualStop = false
    var roverStatus: String?
    var batteryPct: Int?
    var batteryVoltageV: Double?
    var batteryNote: String?
    var fireActive = false
    var confidence: Double?
    /// Tracks a live fire that cleared and is awaiting human "Yes, it's out" confirmation.
    private(set) var fireEventPendingConfirm = false
    /// Set when staff taps "Not yet" so the alert shifts visibly into active kitchen re-inspection.
    private(set) var fireReinspectNeeded = false
    /// True while awaiting a Pyro Connect `command_ack` for `confirm_extinguished`.
    private(set) var isConfirmingFireOut = false
    /// A person confirmed the fire is out. Ends fire mode until the next fire begins.
    var fireOutConfirmed = false
    var cameraFrame: Data? {  // latest JPEG from the robot camera (Pyro Connect server path)
        didSet { if cameraFrame == nil { cameraPicture = nil } }
    }
    /// Latest camera picture, already decoded off the main thread (direct UNO Q path).
    var cameraPicture: CameraPicture?

    // Live Arduino UNO Q on-chip AI state (Atharv's fire, scene verifier & obstacle/human stack)
    var fireModelName: String?
    var sceneVerifier: SceneVerifierState?
    var fireDetections: [VisionDetection] = []
    var obstacleDetections: [VisionDetection] = []
    var detectionFrameSize: CGSize?   // size of the picture the boxes were measured on
    var personClear = true
    var obstacleBlocking = false
    var standoffCm: Double?
    var ultrasonicCm: Double?
    var bearingDeg: Double?
    var navAction = ""
    var motorLeftPct = 0
    var motorRightPct = 0
    var movementGuidance = ""
    var triangulatedPoseSummary: String?
    var externalCamConnected = false

    // Controls
    var speed: DriveSpeed = .slow {
        didSet {
            guard speed != oldValue else { return }
            if !isSampleMode && pairing?.isUnoQDirect == true && link == .connected {
                sendUnoQPost("api/config", body: ["speed_limit": speed.limit])
            }
        }
    }
    private(set) var currentThrottle: Double = 0
    private(set) var currentSteer: Double = 0

    // Settings
    var role: StaffRole = .supervisor
    var notificationsOn = true
    var sensitivity: Sensitivity = .medium {
        didSet {
            guard sensitivity != oldValue else { return }
            if !isSampleMode && link == .connected && role != .guest {
                command("sensitivity", ["level": sensitivity.rawValue.lowercased()])
            }
        }
    }

    /// Safely updates detection sensitivity while enforcing Guest access without mutating inside `didSet`.
    func setSensitivity(_ newValue: Sensitivity) {
        guard newValue != sensitivity else { return }
        guard role != .guest else {
            show(Toast(title: "Staff access required", detail: "Guests can't change fire sensitivity."), critical: true)
            return
        }
        sensitivity = newValue
    }

    // Kitchen history. ALWAYS shows sample events (this is a show/demo, so there is no
    // "zero state"). Real robot events, if any, are added on top and never remove these.
    // Please don't add code that clears or hides the sample events. See "No zero state" in AGENTS.md.
    var incidents: [Incident] = [
        Incident(kind: .smoke, place: "Fryers", date: .now.addingTimeInterval(-60 * 47),
                 note: "Light smoke from fryer 2. Cleared on its own.", isSample: true),
        Incident(kind: .stop, place: "Prep line", date: .now.addingTimeInterval(-60 * 60 * 5),
                 note: "Person stepped into the path. Pyro held still until they moved.", isSample: true),
        Incident(kind: .fire, place: "Grill", date: .now.addingTimeInterval(-60 * 60 * 26),
                 note: "Small kitchen fire. Pyro placed its passive AEGIS-DRAG front yellow fire blanket directly on top of the flames to smother them.", isSample: true),
        Incident(kind: .smoke, place: "Pass", date: .now.addingTimeInterval(-60 * 60 * 52),
                 note: "Burnt toast smoke near the pass. Cleared on its own.", isSample: true),
    ]

    // Chat
    var messages: [ChatMessage] = [
        ChatMessage(sender: .pyro, text: "I'm Pyro. I watch the kitchen for fire and smoke. Ask me how the kitchen is, or tell me what to do.")
    ]
    var isPyroTyping = false

    // On-screen toast
    var toast: Toast?

    nonisolated private let cleanup = TaskCleanupBox()
    private let socket = RobotSocket()
    private let unoQControlSocket = UnoQControlSocket()
    private let unoQDriveSession: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpMaximumConnectionsPerHost = 1
        config.timeoutIntervalForRequest = 2.0
        config.waitsForConnectivity = false
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: config)
    }()
    @ObservationIgnored private var inFlightUnoQDriveTask: URLSessionDataTask? {
        didSet { cleanup.setURLTask("inFlightUnoQDriveTask", inFlightUnoQDriveTask) }
    }
    @ObservationIgnored private var drivePostSeq = 0
    @ObservationIgnored private var driveCommandSeq: UInt64 = 0
    @ObservationIgnored private var unoQGeneration: UInt64 = 0
    @ObservationIgnored private var discoverySeq: UInt64 = 0
    @ObservationIgnored private var estopActionSeq: UInt64 = 0
    @ObservationIgnored private var estopHoldUntil = Date.distantPast
    @ObservationIgnored private var pendingFireOutChoice: Bool?
    @ObservationIgnored private var lastControlSocketAttempt = Date.distantPast
    @ObservationIgnored private var driveTask: Task<Void, Never>? {
        didSet { cleanup.setTask("driveTask", driveTask) }
    }
    @ObservationIgnored private var toastTask: Task<Void, Never>? {
        didSet { cleanup.setTask("toastTask", toastTask) }
    }
    @ObservationIgnored private var chatTypingTask: Task<Void, Never>? {
        didSet { cleanup.setTask("chatTypingTask", chatTypingTask) }
    }
    @ObservationIgnored private var discoveryTask: Task<Void, Never>? {
        didSet { cleanup.setTask("discoveryTask", discoveryTask) }
    }
    @ObservationIgnored private var relayFallbackTask: Task<Void, Never>? {
        didSet { cleanup.setTask("relayFallbackTask", relayFallbackTask) }
    }
    @ObservationIgnored private var unoQPollTask: Task<Void, Never>? {
        didSet { cleanup.setTask("unoQPollTask", unoQPollTask) }
    }
    @ObservationIgnored private var unoQCamTask: Task<Void, Never>? {
        didSet { cleanup.setTask("unoQCamTask", unoQCamTask) }
    }
    @ObservationIgnored private var smokeActive = false
    @ObservationIgnored private var driveBlockedToastShown = false

    init() {
        cleanup.setSession("unoQDriveSession", unoQDriveSession)
        socket.onMessage = { [weak self] in self?.handle($0) }
        socket.onClose = { [weak self] in self?.socketClosed() }
        if pairing != nil {
            connect()
        } else {
            // Immediately show connecting while parallel Wi-Fi + HTTPS discovery checks for a live UNO Q.
            link = .connecting
            startDiscovery(allowReplaceUnreachable: false)
        }
    }

    deinit {
        cleanup.cancelAll()
    }

    private func cancelDiscoveryTasks() {
        discoveryTask?.cancel()
        discoveryTask = nil
        relayFallbackTask?.cancel()
        relayFallbackTask = nil
    }

    private func discoveryCandidates() -> [String] {
        var seen = Set<String>()
        var ordered: [String] = []
        func appendCandidate(_ raw: String?) {
            guard var cleaned = raw?.trimmingCharacters(in: .whitespacesAndNewlines), !cleaned.isEmpty else { return }
            while cleaned.hasSuffix("/") { cleaned.removeLast() }
            if seen.insert(cleaned).inserted {
                ordered.append(cleaned)
            }
        }
        if let paired = pairing, paired.isUnoQDirect {
            appendCandidate(paired.unoQBaseURL?.absoluteString)
        }
        appendCandidate(UserDefaults.standard.string(forKey: "pyro.lastUnoQ"))
        appendCandidate("http://10.0.0.24:7000")
        appendCandidate("http://q.local:7000")
        appendCandidate("http://192.168.68.82:7000")
        appendCandidate("https://statutes-nylon-legendary-vernon.trycloudflare.com")
        appendCandidate("http://127.0.0.1:7000")
        return ordered
    }

    /// Reads the latest reboot-safe Cloudflare HTTPS/WSS tunnel + LAN IP published by `pyrobot-tunnel.service`.
    private nonisolated static func fetchLiveBeaconCandidates() async -> [String] {
        guard let url = URL(string: "https://ntfy.sh/pyrobot-unoq-ll2026-beacon-8e57288e/raw?poll=1&since=all") else {
            return []
        }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 2.5)
        req.httpMethod = "GET"
        guard let (data, resp) = try? await URLSession.shared.data(for: req),
              let http = resp as? HTTPURLResponse, http.statusCode == 200,
              let text = String(data: data, encoding: .utf8)
        else { return [] }
        let lines = text.split(whereSeparator: \.isNewline).map { String($0).trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
        var out: [String] = []
        for line in lines.suffix(4).reversed() {
            guard let lineData = line.data(using: .utf8),
                  let obj = (try? JSONSerialization.jsonObject(with: lineData)) as? [String: Any]
            else { continue }
            if var u = obj["url"] as? String {
                u = u.trimmingCharacters(in: .whitespacesAndNewlines)
                while u.hasSuffix("/") { u.removeLast() }
                if u.hasPrefix("https://"), u.hasSuffix(".trycloudflare.com"), !out.contains(u) {
                    out.append(u)
                }
            }
            if var lan = obj["lan_url"] as? String {
                lan = lan.trimmingCharacters(in: .whitespacesAndNewlines)
                while lan.hasSuffix("/") { lan.removeLast() }
                if lan.hasPrefix("http://"), !out.contains(lan) {
                    out.append(lan)
                }
            }
        }
        return out
    }

    private func startDiscovery(allowReplaceUnreachable: Bool) {
        discoveryTask?.cancel()
        discoverySeq &+= 1
        let seq = discoverySeq
        let gen = unoQGeneration
        discoveryTask = Task { @MainActor [weak self] in
            defer {
                if let self, self.discoverySeq == seq {
                    self.discoveryTask = nil
                }
            }
            var didFirstPass = false
            while !Task.isCancelled {
                let candidates: [String]? = await MainActor.run { [weak self] in
                    guard let self, self.unoQGeneration == gen else { return nil }
                    if !allowReplaceUnreachable && self.pairing != nil { return nil }
                    if allowReplaceUnreachable && (self.pairing == nil || (self.link == .connected && self.roverOnline)) {
                        return nil
                    }
                    return self.discoveryCandidates()
                }
                guard let candidates else { return }

                // 0) Fetch latest live reboot-proof beacon URLs (tunnel + current LAN IP) and prepend them.
                let beaconUrls = await Self.fetchLiveBeaconCandidates()
                var merged: [String] = []
                var seen = Set<String>()
                for item in beaconUrls + candidates {
                    if seen.insert(item).inserted { merged.append(item) }
                }

                // 1) Known + beacon addresses first. 2) Scan phone's Wi-Fi subnet on :7000.
                var found = await UnoQFinder.firstUnoQ(in: merged, timeout: 4.0)
                if found == nil && !Task.isCancelled {
                    found = await UnoQFinder.firstUnoQ(in: UnoQFinder.subnetCandidates(), timeout: 2.0)
                }
                if Task.isCancelled { return }
                if let hit = found {
                    await MainActor.run { [weak self] in
                        guard let self, !Task.isCancelled, self.unoQGeneration == gen else { return }
                        if !allowReplaceUnreachable && self.pairing != nil { return }
                        if allowReplaceUnreachable && self.pairing == nil { return }
                        if self.link == .connected && self.roverOnline { return }
                        UserDefaults.standard.set(hit, forKey: "pyro.lastUnoQ")
                        self.applyPairing(Pairing(host: hit, code: ""))
                    }
                    return
                }
                if !didFirstPass {
                    didFirstPass = true
                    await MainActor.run { [weak self] in
                        guard let self, !Task.isCancelled, self.unoQGeneration == gen else { return }
                        if !allowReplaceUnreachable && self.pairing == nil && self.link == .connecting {
                            self.link = .notPaired
                        } else if allowReplaceUnreachable && self.pairing != nil && self.link == .connecting {
                            self.link = .failed("Robot offline — searching…")
                        }
                    }
                }
                try? await Task.sleep(for: .seconds(4))
            }
        }
    }

    // MARK: Status

    /// The robot can be driven only when the server is reached *and* the rover is online.
    var canControl: Bool { link == .connected && roverOnline }

    var kitchenIsClear: Bool { isSampleMode || !fireActive }

    /// Calibrated approximate camera-to-fire standoff distance (target stop: 0.25 ft / 7.62 cm, placing the front yellow fire blanket directly on top of the fire), formatted as `~0.25 ft (7.62 cm)`.
    var formattedStandoff: String? {
        guard let cm = standoffCm, cm.isFinite, cm > 0 else { return nil }
        let ft = cm / 30.48
        return cm < 30.0
            ? String(format: "~%.2f ft (%.2f cm)", ft, cm)
            : String(format: "~%.2f ft (%.0f cm)", ft, cm)
    }

    /// Best live front distance in cm (fire standoff while tracking fire, else live HC-SR04 ultrasonic).
    var liveDistanceCm: Double? {
        if let cm = standoffCm, cm.isFinite, cm > 0 { return cm }
        if let u = ultrasonicCm, u.isFinite, u > 0 { return u }
        return nil
    }

    /// Calibrated live front distance formatted as `~0.25 ft (7.62 cm)`.
    var formattedLiveDistance: String? {
        guard let cm = liveDistanceCm else { return nil }
        let ft = cm / 30.48
        return cm < 30.0
            ? String(format: "~%.2f ft (%.2f cm)", ft, cm)
            : String(format: "~%.2f ft (%.0f cm)", ft, cm)
    }

    /// Live differential-drive motor command percentages (`L:+60% R:+60%`).
    var formattedMotorLR: String {
        func signed(_ pct: Int) -> String { pct > 0 ? "+\(pct)%" : "\(pct)%" }
        return "L:\(signed(motorLeftPct)) R:\(signed(motorRightPct))"
    }

    /// Live horizontal fire/target bearing formatted as `14° L`, `18° R`, or `0° CTR`.
    var formattedBearing: String? {
        guard let deg = bearingDeg, deg.isFinite else { return nil }
        let rounded = Int(deg.rounded())
        if rounded == 0 { return "0° CTR" }
        return rounded < 0 ? "\(abs(rounded))° L" : "\(rounded)° R"
    }

    /// Concise live navigation action label relayed from Arduino UNO Q.
    var readableNavAction: String {
        if isSampleMode { return "SAMPLE · CLEAR" }
        if !canControl { return link == .connecting ? "SEARCHING" : "STANDBY" }
        if manualStop { return "E-STOP HALT" }
        switch navAction.uppercased() {
        case "TURN_LEFT": return "TURN LEFT"
        case "TURN_RIGHT": return "TURN RIGHT"
        case "MOVE_FORWARD": return "MOVE FORWARD"
        case "FIRE_STANDOFF_HOLD": return "STOPPED 0.25 FT"
        case "DRAG_BLANKET_READY": return "BLANKET ON FIRE · 0.25 FT"
        case "YELLOW_BLANKET_SMOTHER": return "YELLOW BLANKET SMOTHER"
        case "BACK_UP_SLIGHTLY": return "BACK UP → 0.25 FT"
        case "ESTOP_HALT": return "E-STOP HALT"
        case "PATROL_CLEAR": return "CLEAR · READY"
        case "AI_PATROL_CRUISE": return "MOVE FORWARD"
        case "AI_PIVOT_LEFT": return "TURN LEFT"
        case "AI_PIVOT_RIGHT": return "TURN RIGHT"
        case "AI_ESCAPE_REVERSE": return "ESCAPE REVERSE"
        case "AI_DARK_LENS_HOLD": return "LENS DARK · HOLD"
        case "IGNORE_SAFE_FLAME": return "SAFE FLAME · HOLD"
        case "INSPECT_SMOKE_LEFT": return "SMOKE · TURN LEFT"
        case "INSPECT_SMOKE_RIGHT": return "SMOKE · TURN RIGHT"
        case "MONITOR_SMOKE": return "MONITOR SMOKE"
        case "AWAITING_MODEL": return "AWAITING MODEL"
        case "WAITING_FOR_CAMERA": return "WAITING CAMERA"
        case "":
            if firePhase == .inRange { return "STOPPED 0.25 FT" }
            return fireActive ? "TRACKING FIRE" : "CLEAR · READY"
        default:
            return navAction.replacingOccurrences(of: "_", with: " ").uppercased()
        }
    }

    /// SF Symbol representing the live navigation / turning action.
    var navActionSymbol: String {
        if isSampleMode { return "sparkles" }
        if !canControl { return "wifi.slash" }
        if manualStop { return "hand.raised.fill" }
        switch navAction.uppercased() {
        case "TURN_LEFT", "AI_PIVOT_LEFT", "INSPECT_SMOKE_LEFT": return "arrow.turn.up.left"
        case "TURN_RIGHT", "AI_PIVOT_RIGHT", "INSPECT_SMOKE_RIGHT": return "arrow.turn.up.right"
        case "MOVE_FORWARD", "AI_PATROL_CRUISE": return "arrow.up"
        case "BACK_UP_SLIGHTLY", "AI_ESCAPE_REVERSE": return "arrow.down"
        case "FIRE_STANDOFF_HOLD": return "flame.fill"
        case "DRAG_BLANKET_READY", "YELLOW_BLANKET_SMOTHER": return "shield.lefthalf.filled"
        case "ESTOP_HALT": return "stop.fill"
        case "IGNORE_SAFE_FLAME": return "flame"
        case "MONITOR_SMOKE": return "smoke.fill"
        default:
            return firePhase == .inRange ? "flame.fill" : "checkmark.shield.fill"
        }
    }

    /// Passive AEGIS-DRAG fire-handling progression. Drives "fire mode" across the app.
    enum FirePhase: Int, Comparable {
        case none, spotted, inRange, cleared
        static func < (a: Self, b: Self) -> Bool { a.rawValue < b.rawValue }
    }

    var firePhase: FirePhase {
        guard !isSampleMode, canControl else { return .none }
        let action = navAction.uppercased()
        if action == "YELLOW_BLANKET_SMOTHER" {
            return .inRange
        }
        if fireActive {
            if action == "FIRE_STANDOFF_HOLD" || action == "DRAG_BLANKET_READY" {
                return .inRange
            }
            if let cm = standoffCm, cm.isFinite, cm > 0, cm <= 9.5 {
                return .inRange
            }
            return .spotted
        }
        if fireEventPendingConfirm && !fireOutConfirmed {
            return .cleared
        }
        return .none
    }

    /// Why controls don't work yet, in plain words.
    var notReadyReason: String {
        switch link {
        case .notPaired: "Pyro isn't paired with this phone yet."
        case .connecting: "Looking for Pyro on Wi-Fi…"
        case .failed(let why): why.isEmpty ? "Robot offline — searching…" : why
        case .connected: roverOnline ? "" : "The server is on, but the rover isn't connected."
        }
    }

    /// The fixed-width status line.
    var statusText: String {
        if isSampleMode { return "sample · ready · battery 85%" }
        switch link {
        case .notPaired: return "not paired"
        case .connecting: return pairing.map { "connecting to \($0.host)" } ?? "searching Wi-Fi for Pyro"
        case .failed: return "offline · searching"
        case .connected:
            guard roverOnline else { return "server on · rover off" }
            if manualStop { return "stopped · stop is on" }
            if !personClear { return "person nearby" }
            if fireActive {
                var parts = [confidence.map { "fire seen · \(Int($0.rounded()))%" } ?? "fire seen"]
                if let level = sceneVerifier?.fireLevel, level != "none", let readableLevel = sceneVerifier?.readableLevel {
                    parts.append(readableLevel.lowercased())
                }
                return parts.joined(separator: " · ")
            }
            if obstacleBlocking { return "obstacle ahead" }
            var parts = [readable(roverStatus) ?? "ready"]
            if let batteryPct { parts.append("battery \(batteryPct)%") }
            if isSimulator { parts.append("sim") }
            return parts.joined(separator: " · ")
        }
    }

    var statusColor: Color {
        if isSampleMode { return .pyroOrange }
        guard canControl else { return link == .connecting ? .pyroBlue : .ink3 }
        if manualStop { return .stopRed }
        if fireActive { return .pyroOrange }
        if !personClear || obstacleBlocking { return .amber }
        return .okGreen
    }

    /// Concise live detection / hold / movement summary from Atharv's Arduino UNO Q stack.
    var liveVisionSummary: String? {
        guard !isSampleMode, canControl else { return nil }
        if !personClear {
            return movementGuidance.isEmpty
                ? "Person detected nearby — proceeding with caution."
                : movementGuidance
        }
        if fireActive {
            if !movementGuidance.isEmpty { return movementGuidance }
            if let ver = sceneVerifier {
                return "\(ver.readableClass) · \(ver.readableLevel) (\(ver.dangerPct)% danger)"
            }
            return "Fire detected on Arduino UNO Q."
        }
        if obstacleBlocking {
            return movementGuidance.isEmpty ? "Obstacle blocking path — holding or rerouting." : movementGuidance
        }
        if pairing?.isUnoQDirect == true, fireModelName == nil {
            return movementGuidance.isEmpty
                ? "Camera online — waiting for Atharv's .onnx fire model on the Arduino UNO Q."
                : movementGuidance
        }
        return movementGuidance.isEmpty ? nil : movementGuidance
    }

    /// Formatted list of live human/obstacle detections from Atharv's obstacle model.
    var obstacleSummary: String? {
        guard !obstacleDetections.isEmpty else { return nil }
        return obstacleDetections.prefix(3)
            .map { "\($0.readableLabel) (\($0.confidencePct)%)" }
            .joined(separator: ", ")
    }

    private func readable(_ raw: String?) -> String? {
        guard let raw, !raw.isEmpty, raw != "disconnected" else { return nil }
        return raw.replacingOccurrences(of: "_", with: " ")
    }

    // MARK: Pairing

    @discardableResult
    func pair(_ new: Pairing) -> Bool {
        guard role != .guest else {
            show(Toast(title: "Staff access required",
                       detail: "Guests can't pair or change the robot. Ask a chef or supervisor."),
                 critical: true)
            return false
        }
        applyPairing(new)
        return true
    }

    private func applyPairing(_ new: Pairing) {
        unoQGeneration &+= 1
        cancelDiscoveryTasks()
        pairing = new
        new.save()
        if new.isUnoQDirect, let base = new.unoQBaseURL {
            UserDefaults.standard.set(base.absoluteString, forKey: "pyro.lastUnoQ")
        }
        connect()
    }

    func connect() {
        unoQGeneration &+= 1
        cancelDiscoveryTasks()
        stopUnoQLoops()
        socket.disconnect()
        guard let pairing else {
            link = .notPaired
            return
        }
        if pairing.isUnoQDirect, let base = pairing.unoQBaseURL {
            link = .connecting
            roverOnline = false
            startUnoQDirect(baseURL: base)
            return
        }
        guard let url = pairing.socketURL else {
            link = .notPaired
            return
        }
        link = .connecting
        roverOnline = false
        socket.connect(to: url)
        let gen = unoQGeneration
        // If a saved Pyro Connect relay doesn't answer in 4s, auto-discover live UNO Q on Wi-Fi/HTTPS.
        relayFallbackTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(4))
            guard !Task.isCancelled, let self, self.unoQGeneration == gen, self.pairing != nil,
                  !(self.link == .connected && self.roverOnline) else { return }
            self.startDiscovery(allowReplaceUnreachable: true)
        }
    }

    func forgetRobot() {
        guard role != .guest else {
            show(Toast(title: "Staff access required",
                       detail: "Guests can't forget the robot. Ask a chef or supervisor."),
                 critical: true)
            return
        }
        unoQGeneration &+= 1
        cancelDiscoveryTasks()
        stopDriveLoop()
        stopUnoQLoops()
        socket.disconnect()
        Pairing.forget()
        pairing = nil
        link = .notPaired
        roverOnline = false
        cameraFrame = nil
        resetUnoQState()
    }

    private func resetUnoQState() {
        driveCommandSeq &+= 1
        estopHoldUntil = Date.distantPast
        pendingFireOutChoice = nil
        isConfirmingFireOut = false
        inFlightUnoQDriveTask?.cancel()
        inFlightUnoQDriveTask = nil
        unoQControlSocket.disconnect()
        lastControlSocketAttempt = Date.distantPast
        cameraPicture = nil
        batteryPct = nil
        batteryVoltageV = nil
        batteryNote = nil
        triangulatedPoseSummary = nil
        externalCamConnected = false
        fireActive = false
        fireEventPendingConfirm = false
        fireReinspectNeeded = false
        fireOutConfirmed = false
        manualStop = false
        confidence = nil
        roverStatus = nil
        fireModelName = nil
        sceneVerifier = nil
        fireDetections = []
        obstacleDetections = []
        detectionFrameSize = nil
        personClear = true
        obstacleBlocking = false
        standoffCm = nil
        ultrasonicCm = nil
        bearingDeg = nil
        navAction = ""
        motorLeftPct = 0
        motorRightPct = 0
        movementGuidance = ""
        smokeActive = false
    }

    private func stopUnoQLoops() {
        unoQPollTask?.cancel()
        unoQPollTask = nil
        unoQCamTask?.cancel()
        unoQCamTask = nil
        inFlightUnoQDriveTask?.cancel()
        inFlightUnoQDriveTask = nil
        unoQControlSocket.disconnect()
    }

    /// Direct Arduino UNO Q HTTP/HTTPS connection with automatic reconnect on robot boot.
    private func startUnoQDirect(baseURL: URL) {
        unoQGeneration &+= 1
        let gen = unoQGeneration
        let statusURL = baseURL.appendingPathComponent("api/status")
        lastControlSocketAttempt = Date()
        unoQControlSocket.connect(to: baseURL)

        unoQPollTask = Task { [weak self] in
            var consecutiveFailures = 0
            while !Task.isCancelled {
                let requestEstopSeq: UInt64? = await MainActor.run { [weak self] in
                    guard let self, self.unoQGeneration == gen, self.pairing != nil else { return nil }
                    return self.estopActionSeq
                }
                guard let requestEstopSeq else { return }

                var req = URLRequest(url: statusURL)
                req.cachePolicy = .reloadIgnoringLocalCacheData
                req.timeoutInterval = 3.5
                do {
                    let (data, resp) = try await URLSession.shared.data(for: req)
                    guard (resp as? HTTPURLResponse)?.statusCode == 200 else {
                        throw URLError(.badServerResponse)
                    }
                    let applied: Bool = try await MainActor.run { [weak self] in
                        guard let json = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
                            throw URLError(.badServerResponse)
                        }
                        guard let self, !Task.isCancelled, self.unoQGeneration == gen, self.pairing != nil else {
                            return false
                        }
                        self.applyUnoQStatus(json, requestEstopSeq: requestEstopSeq)
                        return true
                    }
                    consecutiveFailures = 0
                    guard applied else { return }
                    try? await Task.sleep(for: .milliseconds(180))
                } catch {
                    if Task.isCancelled { return }
                    consecutiveFailures += 1
                    let shouldContinue = await MainActor.run { [weak self] in
                        guard let self, !Task.isCancelled, self.unoQGeneration == gen, self.pairing != nil else {
                            return false
                        }
                        // Keep /ws/control, joystick, camera, and fire state alive during brief Wi-Fi jitter.
                        if consecutiveFailures >= 3 {
                            if self.link == .connected || self.roverOnline {
                                self.stopDriveLoop()
                                self.roverOnline = false
                                self.cameraFrame = nil
                                self.resetUnoQState()
                            }
                            self.link = .failed("Robot offline — searching…")
                            if self.discoveryTask == nil {
                                self.startDiscovery(allowReplaceUnreachable: true)
                            }
                        }
                        return true
                    }
                    guard shouldContinue else { return }
                    // Keep polling paired statusURL with bounded 1.0–3.0 s backoff so custom Cloudflare/HTTPS tunnels self-recover.
                    let backoffSeconds = consecutiveFailures < 3 ? 1 : min(3, consecutiveFailures)
                    try? await Task.sleep(for: .seconds(backoffSeconds))
                }
            }
        }

        let streamURL = baseURL.appendingPathComponent("api/stream.mjpg")
        let socketURL = CameraStream.socketURL(for: baseURL)
        unoQCamTask = Task { [weak self] in
            // Same as the website: ACK-paced binary WebSocket (/ws/camera) first, MJPEG only as a fallback.
            // The heavy work (network + JPEG decode) runs off the main thread, so the screen stays smooth.
            let show: @Sendable (CameraPicture) async -> Void = { [weak self] picture in
                await MainActor.run {
                    guard let self, self.unoQGeneration == gen, self.pairing != nil, self.roverOnline else { return }
                    self.cameraPicture = picture
                }
            }
            var socketFailures = 0
            while !Task.isCancelled {
                let state: (alive: Bool, online: Bool) = await MainActor.run { [weak self] in
                    guard let self, self.unoQGeneration == gen, self.pairing != nil else { return (false, false) }
                    return (true, self.roverOnline)
                }
                guard state.alive else { return }
                guard state.online else {
                    try? await Task.sleep(for: .milliseconds(300))
                    continue
                }
                if let socketURL, socketFailures < 3 {
                    let gotFrames = await CameraStream.runSocket(socketURL, onFrame: show)
                    socketFailures = gotFrames ? 0 : socketFailures + 1
                } else {
                    await CameraStream.runMJPEG(streamURL, onFrame: show)
                    socketFailures = 0 // try the fast WebSocket again next time
                }
                try? await Task.sleep(for: .milliseconds(300))
            }
        }
    }

    private func doubleValue(_ raw: Any?) -> Double? {
        if raw is Bool { return nil }
        guard let value = (raw as? NSNumber)?.doubleValue, value.isFinite else { return nil }
        return value
    }

    private func parseDetections(_ raw: Any?) -> [VisionDetection] {
        guard let list = raw as? [[String: Any]] else { return [] }
        return list.compactMap { item in
            guard let label = item["label"] as? String else { return nil }
            let conf = doubleValue(item["confidence"]) ?? 0.0
            let box = (item["bbox_xyxy"] as? [Any])?.compactMap { doubleValue($0) }
            let distCm = doubleValue(item["distance_cm"])
                ?? doubleValue(item["distance_ft"]).map { $0 * 30.48 }
            return VisionDetection(label: label, confidence: conf, bbox: box?.count == 4 ? box : nil, distanceCm: distCm)
        }
    }

    private func applyUnoQStatus(_ json: [String: Any], requestEstopSeq: UInt64) {
        let wasOffline = link != .connected || !roverOnline
        if discoveryTask != nil {
            cancelDiscoveryTasks()
        }
        link = .connected
        roverOnline = true
        isSimulator = false

        if let base = pairing?.unoQBaseURL,
           !unoQControlSocket.isOpen,
           Date().timeIntervalSince(lastControlSocketAttempt) >= 5.0 {
            lastControlSocketAttempt = Date()
            unoQControlSocket.connect(to: base)
        }

        if let tri = json["triangulation"] as? [String: Any] {
            if let ext = tri["external_camera"] as? [String: Any] {
                externalCamConnected = (ext["connected"] as? Bool) ?? false
            }
            if let pose = tri["robot_pose"] as? [String: Any],
               let xm = doubleValue(pose["x_m"]),
               let ym = doubleValue(pose["y_m"]),
               let hdg = doubleValue(pose["heading_deg"]) {
                let dist = doubleValue(pose["distance_traveled_m"]) ?? 0.0
                let modeTag = externalCamConnected ? "Dual-Cam 3D" : "Car-Cam 3D"
                triangulatedPoseSummary = String(format: "%@ · X:%.2fm Y:%.2fm · %.0f° (%.1fm)", modeTag, xm, ym, hdg, dist)
            }
        }

        if let bat = json["battery"] as? [String: Any] {
            if let pct = doubleValue(bat["percent"]) {
                batteryPct = Int(pct.rounded())
            } else {
                batteryPct = nil
            }
            batteryVoltageV = doubleValue(bat["voltage_v"])
            batteryNote = bat["note"] as? String
        }

        if let model = json["fire_model"] as? [String: Any] {
            fireModelName = model["name"] as? String
        } else {
            fireModelName = nil
        }

        if let ver = json["scene_verifier"] as? [String: Any],
           let sceneClass = ver["scene_class"] as? String {
            let fireLevel = ver["fire_level"] as? String ?? "none"
            let dangerProb = doubleValue(ver["is_dangerous_prob"]) ?? 0.0
            let presentProb = doubleValue(ver["fire_present_prob"])
            sceneVerifier = SceneVerifierState(
                model: ver["model"] as? String,
                sceneClass: sceneClass,
                fireLevel: fireLevel,
                isDangerousProb: dangerProb,
                firePresentProb: presentProb
            )
        } else {
            sceneVerifier = nil
        }

        let parsedFireDetections = parseDetections(json["fire_detections"])
        if parsedFireDetections != fireDetections {
            fireDetections = parsedFireDetections
        }
        let parsedObstacleDetections = parseDetections(json["obstacle_detections"])
        if parsedObstacleDetections != obstacleDetections {
            obstacleDetections = parsedObstacleDetections
        }
        if let size = (json["frame_size"] as? [Any])?.compactMap({ doubleValue($0) }), size.count == 2, size[0] > 0, size[1] > 0 {
            let nextSize = CGSize(width: size[0], height: size[1])
            if nextSize != detectionFrameSize {
                detectionFrameSize = nextSize
            }
        }

        if let safety = json["safety"] as? [String: Any] {
            let serverStop = safety["manual_stop"] as? Bool ?? false
            let isStaleForEstop = requestEstopSeq != estopActionSeq || Date() < estopHoldUntil
            if !isStaleForEstop || serverStop == manualStop {
                manualStop = serverStop
            }
        }
        let topUltrasonic = doubleValue(json["ultrasonic_cm"])
            ?? doubleValue((json["spatial_3d"] as? [String: Any])?["ultrasonic_cm"])
        if let nav = json["navigation"] as? [String: Any] {
            let isFire = nav["is_dangerous_fire"] as? Bool ?? false
            let newPersonClear = nav["person_clear"] as? Bool ?? true
            let newObstacleBlocking = nav["obstacle_blocking"] as? Bool ?? false
            let directionText = nav["direction_text"] as? String ?? ""
            let hasSmoke = !isFire && (
                fireDetections.contains(where: { $0.label == "smoke" })
                || sceneVerifier?.sceneClass == "smoke_hazard"
            )

            if isFire && !fireActive {
                fireOutConfirmed = false
                fireEventPendingConfirm = true
                fireReinspectNeeded = false
                let level = sceneVerifier.flatMap { $0.fireLevel != "none" ? $0.readableLevel : nil }
                incidents.insert(
                    Incident(kind: .fire, place: "Kitchen", date: .now,
                             note: directionText.isEmpty ? "Fire detected by Arduino UNO Q" : directionText,
                             isDetection: true,
                             fireLevel: level,
                             dangerPct: sceneVerifier?.dangerPct),
                    at: 0
                )
            } else if !newPersonClear && personClear {
                incidents.insert(
                    Incident(kind: .info, place: "Path", date: .now,
                             note: directionText.isEmpty ? "Person detected nearby in camera view." : directionText),
                    at: 0
                )
            } else if hasSmoke && !smokeActive {
                incidents.insert(
                    Incident(kind: .smoke, place: "Kitchen", date: .now,
                             note: directionText.isEmpty ? "Smoke detected on Arduino UNO Q camera." : directionText,
                             fireLevel: sceneVerifier?.fireLevel == "smoke_only" ? "Smoke only" : nil),
                    at: 0
                )
            }

            let rawAction = (nav["action"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            fireActive = isFire
            personClear = newPersonClear
            obstacleBlocking = newObstacleBlocking
            smokeActive = hasSmoke
            navAction = rawAction
            standoffCm = doubleValue(nav["standoff_cm"])
            ultrasonicCm = doubleValue(nav["ultrasonic_cm"]) ?? topUltrasonic
            bearingDeg = doubleValue(nav["bearing_deg"])
            motorLeftPct = doubleValue(nav["motor_left_pct"]).map { Int($0.rounded()) } ?? 0
            motorRightPct = doubleValue(nav["motor_right_pct"]).map { Int($0.rounded()) } ?? 0
            if let conf = doubleValue(nav["confidence"]) { confidence = conf * 100.0 }
            roverStatus = rawAction.isEmpty ? nil : rawAction.lowercased()
            movementGuidance = directionText
        } else if let topUltrasonic {
            ultrasonicCm = topUltrasonic
        }
        if wasOffline && !isSampleMode {
            show(Toast(title: "Arduino UNO Q connected", detail: "Auto-connected directly to PyroBot."))
        }
    }

    /// Dedicated single-connection HTTP drive sender: cancels any stale in-flight drive POST first
    /// so an older drive packet can never overtake a newer drive or stop command.
    private func sendUnoQDrivePost(bodyData: Data?) {
        inFlightUnoQDriveTask?.cancel()
        inFlightUnoQDriveTask = nil
        guard let base = pairing?.unoQBaseURL else { return }
        let url = base.appendingPathComponent("api/drive")
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.timeoutInterval = 2.0
        req.httpBody = bodyData
        drivePostSeq += 1
        let seq = drivePostSeq
        let task = unoQDriveSession.dataTask(with: req) { [weak self] _, _, _ in
            Task { @MainActor [weak self] in
                if let self, self.drivePostSeq == seq {
                    self.inFlightUnoQDriveTask = nil
                }
            }
        }
        inFlightUnoQDriveTask = task
        task.resume()
    }

    private func sendUnoQPost(
        _ path: String,
        body: [String: Any] = [:],
        silent: Bool = false,
        onSuccess: (@MainActor @Sendable () -> Void)? = nil
    ) {
        if let onSuccess {
            sendUnoQPostWithData(path, body: body, silent: silent) { _ in
                onSuccess()
            }
        } else {
            sendUnoQPostWithData(path, body: body, silent: silent, onSuccess: nil)
        }
    }

    private func sendUnoQPostWithData(
        _ path: String,
        body: [String: Any] = [:],
        silent: Bool = false,
        onSuccess: (@MainActor @Sendable (Data?) -> Void)? = nil
    ) {
        guard let base = pairing?.unoQBaseURL else { return }
        let gen = unoQGeneration
        let url = base.appendingPathComponent(path)
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.timeoutInterval = 3.0
        req.httpBody = try? JSONSerialization.data(withJSONObject: body)
        URLSession.shared.dataTask(with: req) { [weak self] data, resp, error in
            Task { @MainActor [weak self] in
                guard let self, self.unoQGeneration == gen, self.pairing != nil else { return }
                if let error {
                    if !silent {
                        self.show(Toast(title: "Command didn't reach Pyro", detail: error.localizedDescription), critical: true)
                    }
                    return
                }
                let statusCode = (resp as? HTTPURLResponse)?.statusCode ?? 0
                let json = data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
                let okFlag = json?["ok"] as? Bool
                if (200...299).contains(statusCode) && okFlag != false {
                    onSuccess?(data)
                } else if !silent {
                    let msg = (json?["error"] as? String) ?? "Arduino UNO Q returned HTTP \(statusCode)."
                    self.show(Toast(title: "Pyro didn't do that", detail: msg), critical: true)
                }
            }
        }.resume()
    }

    private func socketClosed() {
        guard let currentPairing = pairing, !currentPairing.isUnoQDirect else { return }
        let wasConnected = link == .connected
        roverOnline = false
        cameraFrame = nil
        driveBlockedToastShown = false
        resetUnoQState()
        // If a saved Pyro Connect relay is unreachable, automatically discover the live UNO Q on Wi-Fi/HTTPS.
        startDiscovery(allowReplaceUnreachable: true)
        stopDriveLoop()
        link = .failed(wasConnected
            ? "Lost the connection to the robot server."
            : "Couldn't connect. Check the address and code, and that the phone is on the same Wi-Fi as the laptop.")
    }

    // MARK: Robot commands

    /// Every control goes through here. Until Pyro is ready, it shows a toast and does nothing.
    @discardableResult
    private func ensureCanControl() -> Bool {
        if isSampleMode {
            show(Toast(title: "Sample mode is active", detail: "Switch to Live to control PyroBot."), critical: true)
            return false
        }
        guard canControl else {
            show(Toast(title: "Can't control Pyro right now", detail: notReadyReason), critical: true)
            return false
        }
        return true
    }

    /// Gates station/patrol, fire-out confirmation, and settings actions to Chefs and Supervisors (Guests can inspect, drive, check battery, and E-STOP).
    @discardableResult
    private func ensureStaffAccess(action: String) -> Bool {
        guard role != .guest else {
            show(Toast(title: "Staff access required", detail: "Guests can't \(action). Ask a chef or supervisor."), critical: true)
            return false
        }
        return true
    }

    private func command(_ cmd: String, _ extra: [String: Any] = [:]) {
        if pairing?.isUnoQDirect == true {
            switch cmd {
            case "drive":
                driveCommandSeq &+= 1
                let seq = driveCommandSeq
                let driveBody: [String: Any] = [
                    "throttle": extra["throttle"] ?? 0.0,
                    "steer": extra["steer"] ?? 0.0,
                    "speed_limit": extra["speedLimit"] ?? speed.limit,
                    "duration_ms": extra["duration_ms"] ?? 400,
                ]
                let driveBodyData = try? JSONSerialization.data(withJSONObject: driveBody)
                var wsPayload = driveBody
                wsPayload["cmd"] = "drive"
                let sentOverWS = unoQControlSocket.send(wsPayload) { [weak self] in
                    guard let self else { return }
                    guard seq == self.driveCommandSeq,
                          !self.manualStop,
                          !self.isSampleMode,
                          (self.currentThrottle != 0 || self.currentSteer != 0)
                    else { return }
                    self.sendUnoQDrivePost(bodyData: driveBodyData)
                }
                if !sentOverWS {
                    sendUnoQDrivePost(bodyData: driveBodyData)
                }
            case "stop":
                driveCommandSeq &+= 1
                let seq = driveCommandSeq
                inFlightUnoQDriveTask?.cancel()
                inFlightUnoQDriveTask = nil
                let stopBody: [String: Any] = ["throttle": 0.0, "steer": 0.0, "duration_ms": 0]
                let stopBodyData = try? JSONSerialization.data(withJSONObject: stopBody)
                let wsPayload: [String: Any] = ["cmd": "stop", "throttle": 0.0, "steer": 0.0, "duration_ms": 0]
                let sentOverWS = unoQControlSocket.send(wsPayload) { [weak self] in
                    guard let self, seq == self.driveCommandSeq else { return }
                    self.sendUnoQDrivePost(bodyData: stopBodyData)
                }
                if !sentOverWS {
                    sendUnoQDrivePost(bodyData: stopBodyData)
                }
            case "estop":
                driveCommandSeq &+= 1
                inFlightUnoQDriveTask?.cancel()
                inFlightUnoQDriveTask = nil
                let stopSeq = estopActionSeq
                let sentOverWS = unoQControlSocket.send(["cmd": "estop"]) { [weak self] in
                    self?.sendUnoQPost("api/estop") { [weak self] in
                        guard let self, self.estopActionSeq == stopSeq else { return }
                        self.manualStop = true
                    }
                }
                if !sentOverWS {
                    sendUnoQPost("api/estop") { [weak self] in
                        guard let self, self.estopActionSeq == stopSeq else { return }
                        self.manualStop = true
                    }
                }
            case "clear_estop":
                estopActionSeq &+= 1
                let clearSeq = estopActionSeq
                estopHoldUntil = Date().addingTimeInterval(1.5)
                sendUnoQPostWithData("api/clear_estop") { [weak self] data in
                    guard let self, self.estopActionSeq == clearSeq else { return }
                    let json = data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
                    let stillStopped = (json?["manual_stop"] as? Bool)
                        ?? ((json?["safety"] as? [String: Any])?["manual_stop"] as? Bool)
                        ?? false
                    if stillStopped {
                        self.manualStop = true
                        self.estopHoldUntil = Date.distantPast
                        let detail = (json?["message"] as? String)
                            ?? (json?["error"] as? String)
                            ?? "PyroBot is still stopped. Check the physical stop switch or safety lock."
                        self.show(Toast(title: "Stop is still active", detail: detail), critical: true)
                    } else {
                        self.manualStop = false
                        self.estopHoldUntil = Date().addingTimeInterval(1.5)
                        self.show(Toast(title: "Pyro is ready", detail: "Stop cleared."), critical: true)
                    }
                }
            case "confirm_extinguished":
                let isOut = extra["extinguished"] as? Bool ?? false
                if isOut {
                    show(Toast(title: "Fire marked out", detail: "AEGIS-DRAG passive blanket cleared the hazard."), critical: true)
                } else {
                    show(Toast(title: "Keeping alert active — inspect kitchen",
                               detail: "Check for hidden embers or call 911 if the fire grows."), critical: true)
                }
            case "sensitivity":
                let lvl = (extra["level"] as? String) ?? "medium"
                let matched = Sensitivity.allCases.first { $0.rawValue.lowercased() == lvl } ?? .medium
                sendUnoQPost("api/config", body: ["conf_threshold": matched.threshold])
            case "goto":
                let rawZone = (extra["zone"] as? String) ?? "Kitchen"
                let label = rawZone.capitalized
                sendUnoQPost("api/config", body: ["zone": label]) { [weak self] in
                    self?.show(Toast(title: "Zone set to \(label)", detail: "Steer Pyro there with the joystick."))
                }
            case "patrol":
                sendUnoQPost("api/config", body: ["motors_armed": true, "auto_patrol": true]) { [weak self] in
                    self?.show(Toast(title: "Patrol active", detail: "Pyro is patrolling & watching for fire."))
                }
            case "dock":
                show(Toast(title: "Manual docking", detail: "Steer Pyro back to its dock with the joystick."))
            default:
                show(Toast(title: "Pyro can't do that yet", detail: "Use the joystick, stop, or station controls."), critical: true)
            }
            return
        }
        var message: [String: Any] = ["type": "command", "cmd": cmd]
        message.merge(extra) { _, new in new }
        socket.send(message)
    }

    /// Continuous analog joystick driving: clamps throttle & steer to -1...1 with a 0.08 deadzone
    /// and streams drive commands every 150 ms (auto-brakes on release or dead-man timeout).
    func updateAnalogDrive(throttle: Double, steer: Double) {
        let clampedThrottle = max(-1.0, min(1.0, throttle))
        let clampedSteer = max(-1.0, min(1.0, steer))
        let deadzone = 0.08
        let nextThrottle = abs(clampedThrottle) < deadzone ? 0.0 : clampedThrottle
        let nextSteer = abs(clampedSteer) < deadzone ? 0.0 : clampedSteer

        guard !isSampleMode else {
            if !driveBlockedToastShown {
                driveBlockedToastShown = true
                show(Toast(title: "Sample mode is active", detail: "Switch to Live to drive PyroBot."), critical: true)
            }
            return
        }
        guard canControl else {
            if !driveBlockedToastShown {
                driveBlockedToastShown = true
                show(Toast(title: "Can't control Pyro right now", detail: notReadyReason), critical: true)
            }
            return
        }
        guard !manualStop else {
            if !driveBlockedToastShown {
                driveBlockedToastShown = true
                show(Toast(title: "Stop is on", detail: "Clear the stop before driving."), critical: true)
            }
            return
        }
        driveBlockedToastShown = false

        if nextThrottle == 0 && nextSteer == 0 {
            if driveTask != nil || currentThrottle != 0 || currentSteer != 0 {
                stopDriveLoop()
                command("stop")
            }
            return
        }

        currentThrottle = nextThrottle
        currentSteer = nextSteer
        startDriveLoopIfNeeded()
    }

    /// Hold-to-drive directional helper (used by accessibility actions and discrete controls).
    func startDriving(_ direction: DriveDirection) {
        guard ensureCanControl() else { return }
        guard !manualStop else {
            show(Toast(title: "Stop is on", detail: "Clear the stop before driving."), critical: true)
            return
        }
        driveBlockedToastShown = false
        currentThrottle = direction.throttle
        currentSteer = direction.steer
        stopDriveLoop(zeroAxes: false)
        startDriveLoopIfNeeded()
    }

    private func startDriveLoopIfNeeded() {
        guard driveTask == nil else { return }
        driveTask = Task { @MainActor [weak self] in
            while !Task.isCancelled {
                guard let self else { return }
                guard !self.isSampleMode, self.canControl, !self.manualStop else {
                    self.stopDriveLoop()
                    return
                }
                self.command("drive", [
                    "throttle": self.currentThrottle,
                    "steer": self.currentSteer,
                    "speedLimit": self.speed.limit,
                    "duration_ms": 400,
                ])
                try? await Task.sleep(for: .milliseconds(150))
            }
        }
    }

    func stopDriving() {
        driveBlockedToastShown = false
        let wasDriving = driveTask != nil || currentThrottle != 0 || currentSteer != 0
        stopDriveLoop()
        guard wasDriving else { return }
        if canControl {
            command("stop")
        }
    }

    private func stopDriveLoop(zeroAxes: Bool = true) {
        driveTask?.cancel()
        driveTask = nil
        if zeroAxes {
            currentThrottle = 0
            currentSteer = 0
        }
    }

    /// Big red stop. Works as soon as the server is reached, even without the rover.
    func emergencyStop() {
        stopDriveLoop()
        if isSampleMode {
            show(Toast(title: "Sample mode is active",
                       detail: "Live E-STOP is paused in Sample mode. Switch to Live to stop PyroBot."), critical: true)
            return
        }
        driveCommandSeq &+= 1
        guard link == .connected else {
            show(Toast(title: "Can't control Pyro right now",
                       detail: "\(notReadyReason) Use the stop switch on the robot."), critical: true)
            return
        }
        estopActionSeq &+= 1
        estopHoldUntil = Date().addingTimeInterval(1.5)
        manualStop = true
        command("estop", ["reason": "Stop pressed in the iPhone app"])
    }

    func clearStop() {
        guard ensureCanControl() else { return }
        guard role == .supervisor else {
            show(Toast(title: "Ask a supervisor", detail: "Only a supervisor can start Pyro again."), critical: true)
            return
        }
        command("clear_estop")
    }

    /// On-demand battery check via GET /api/battery on Arduino UNO Q.
    func checkBattery() {
        if isSampleMode {
            show(Toast(title: "Sample battery 85% · 7.95V", detail: "Switch to Live for real Arduino UNO Q telemetry."), critical: true)
            return
        }
        guard pairing?.isUnoQDirect == true, let base = pairing?.unoQBaseURL else {
            if let pct = batteryPct {
                show(Toast(title: "Battery \(pct)%", detail: "Live pack reading."), critical: true)
            } else {
                show(Toast(title: "Battery check", detail: "Connect to Arduino UNO Q to read live battery power."), critical: true)
            }
            return
        }
        let gen = unoQGeneration
        let url = base.appendingPathComponent("api/battery")
        Task { [weak self] in
            var req = URLRequest(url: url)
            req.cachePolicy = .reloadIgnoringLocalCacheData
            req.timeoutInterval = 3.0
            do {
                let (data, resp) = try await URLSession.shared.data(for: req)
                let statusCode = (resp as? HTTPURLResponse)?.statusCode ?? 0
                await MainActor.run { [weak self] in
                    guard let self, self.unoQGeneration == gen, self.pairing != nil else { return }
                    guard statusCode == 200,
                          let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                          let bat = obj["battery"] as? [String: Any]
                    else {
                        self.show(Toast(title: "Battery check failed",
                                        detail: "Arduino UNO Q returned HTTP \(statusCode)."), critical: true)
                        return
                    }
                    self.batteryPct = self.doubleValue(bat["percent"]).map { Int($0.rounded()) }
                    self.batteryVoltageV = self.doubleValue(bat["voltage_v"])
                    self.batteryNote = bat["note"] as? String
                    if let pct = self.batteryPct {
                        let v = self.batteryVoltageV.map { String(format: " · %.2fV", $0) } ?? ""
                        self.show(Toast(title: "Battery \(pct)%\(v)",
                                        detail: pct <= 20 ? "Low battery — charge soon." : "Pack power healthy."), critical: true)
                    } else {
                        self.show(Toast(title: "Power check",
                                        detail: self.batteryNote ?? "External power — Freenove A0 divider reads pack %."), critical: true)
                    }
                }
            } catch {
                await MainActor.run { [weak self] in
                    guard let self, self.unoQGeneration == gen, self.pairing != nil else { return }
                    self.show(Toast(title: "Battery check failed", detail: error.localizedDescription), critical: true)
                }
            }
        }
    }

    func confirmFireOut(_ isOut: Bool) {
        guard ensureCanControl() else { return }
        guard ensureStaffAccess(action: "confirm the fire is out") else { return }
        if pairing?.isUnoQDirect == true {
            if isOut {
                fireOutConfirmed = true
                fireEventPendingConfirm = false
                fireReinspectNeeded = false
            } else {
                fireOutConfirmed = false
                fireReinspectNeeded = true
            }
            command("confirm_extinguished", ["extinguished": isOut])
            return
        }
        // Pyro Connect: wait for `command_ack` ok == true before updating confirmation state.
        pendingFireOutChoice = isOut
        isConfirmingFireOut = true
        command("confirm_extinguished", ["extinguished": isOut])
    }

    func dismissFireReinspect() {
        guard ensureStaffAccess(action: "dismiss the fire alert") else { return }
        fireReinspectNeeded = false
        fireEventPendingConfirm = false
        pendingFireOutChoice = nil
        isConfirmingFireOut = false
    }

    /// Planned (rover v2): go to a station, patrol, dock.
    func go(to zone: Zone) {
        guard ensureCanControl() else { return }
        guard ensureStaffAccess(action: "send Pyro to a station") else { return }
        guard !manualStop else {
            show(Toast(title: "Stop is on", detail: "Clear the stop before moving Pyro."), critical: true)
            return
        }
        command("goto", ["zone": zone.rawValue.lowercased()])
    }

    func startPatrol() {
        guard ensureCanControl() else { return }
        guard ensureStaffAccess(action: "start patrol") else { return }
        guard !manualStop else {
            show(Toast(title: "Stop is on", detail: "Clear the stop before starting patrol."), critical: true)
            return
        }
        command("patrol")
    }

    func dock() {
        guard ensureCanControl() else { return }
        guard ensureStaffAccess(action: "dock Pyro") else { return }
        guard !manualStop else {
            show(Toast(title: "Stop is on", detail: "Clear the stop before docking Pyro."), critical: true)
            return
        }
        command("dock")
    }

    // MARK: Server messages

    private func handle(_ msg: [String: Any]) {
        guard let currentPairing = pairing, !currentPairing.isUnoQDirect else { return }
        switch msg["type"] as? String {
        case "hello":
            cancelDiscoveryTasks()
            link = .connected
            if let status = msg["status"] as? [String: Any] {
                apply(status: status)
                loadHistory(from: status) // events that happened before this phone connected
            }
            if !isSampleMode {
                show(Toast(title: roverOnline ? "Pyro is connected" : "Server connected",
                           detail: roverOnline ? nil : "Waiting for the rover to come online."))
            }
        case "status":
            if let status = msg["status"] as? [String: Any] { apply(status: status) }
        case "telemetry":
            if let t = msg["telemetry"] as? [String: Any] { apply(telemetry: t) }
            if let stop = msg["manualStop"] as? Bool {
                if Date() >= estopHoldUntil || stop == manualStop {
                    manualStop = stop
                }
            }
        case "alert":
            if let alert = msg["alert"] as? [String: Any] { add(alert: alert) }
        case "camera_frame":
            if let b64 = msg["data"] as? String, let data = Data(base64Encoded: b64) {
                cameraFrame = data
            }
        case "command_ack":
            let ok = msg["ok"] as? Bool ?? false
            let ackCmd = msg["cmd"] as? String
            if ackCmd == "confirm_extinguished" || (ackCmd == nil && pendingFireOutChoice != nil) {
                let choice = pendingFireOutChoice
                pendingFireOutChoice = nil
                isConfirmingFireOut = false
                if ok, let isOut = choice {
                    if isOut {
                        fireOutConfirmed = true
                        fireEventPendingConfirm = false
                        fireReinspectNeeded = false
                        show(Toast(title: "Fire marked out", detail: "Confirmation recorded by the robot server."), critical: true)
                    } else {
                        fireOutConfirmed = false
                        fireReinspectNeeded = true
                        show(Toast(title: "Keeping alert active — inspect kitchen",
                                   detail: "Check for hidden embers or call 911 if the fire grows."), critical: true)
                    }
                    return
                }
            }
            if !ok {
                let error = msg["error"] as? String ?? ""
                if error.hasPrefix("Unknown command") {
                    show(Toast(title: "Pyro can't do that yet",
                               detail: "The rover doesn't support this command yet. Drive it with the joystick."), critical: true)
                } else {
                    show(Toast(title: "Pyro didn't do that", detail: error.isEmpty ? nil : error), critical: true)
                }
            }
        default:
            break
        }
    }

    private func apply(status: [String: Any]) {
        cancelDiscoveryTasks()
        roverOnline = status["roverConnected"] as? Bool ?? false
        let serverStop = status["manualStop"] as? Bool ?? false
        if Date() >= estopHoldUntil || serverStop == manualStop {
            manualStop = serverStop
        }
        isSimulator = (status["roverInfo"] as? [String: Any])?["isSimulator"] as? Bool ?? false
        if let t = status["telemetry"] as? [String: Any] { apply(telemetry: t) }
        if !roverOnline { cameraFrame = nil }
    }

    private func apply(telemetry t: [String: Any]) {
        roverStatus = t["status"] as? String
        let newFireActive = t["fireActive"] as? Bool ?? false
        if newFireActive && !fireActive {
            fireOutConfirmed = false
            fireEventPendingConfirm = true
            fireReinspectNeeded = false
        }
        batteryPct = doubleValue(t["batteryPct"]).map { Int($0.rounded()) }
        batteryVoltageV = doubleValue(t["batteryV"]) ?? doubleValue(t["battery_v"])
        standoffCm = doubleValue(t["standoffCm"]) ?? doubleValue(t["standoff_cm"])
        ultrasonicCm = doubleValue(t["ultrasonicCm"]) ?? doubleValue(t["ultrasonic_cm"])
        bearingDeg = doubleValue(t["bearingDeg"]) ?? doubleValue(t["bearing_deg"])
        if let action = (t["navAction"] as? String) ?? (t["action"] as? String) {
            navAction = action.trimmingCharacters(in: .whitespacesAndNewlines)
        }
        if let left = doubleValue(t["motorLeftPct"]) ?? doubleValue(t["motor_left_pct"]) {
            motorLeftPct = Int(left.rounded())
        }
        if let right = doubleValue(t["motorRightPct"]) ?? doubleValue(t["motor_right_pct"]) {
            motorRightPct = Int(right.rounded())
        }
        fireActive = newFireActive
        confidence = doubleValue(t["confidence"])
    }

    private func add(alert: [String: Any]) {
        guard let incident = incident(from: alert, date: .now) else { return }
        if let id = incident.serverID, incidents.contains(where: { $0.serverID == id }) { return }
        incidents.insert(incident, at: 0)
    }

    private func incident(from alert: [String: Any], date: Date) -> Incident? {
        let level = alert["level"] as? String ?? "info"
        let kind: Incident.Kind = switch level {
        case "fire": .fire
        case "estop": .stop
        default: .info
        }
        guard kind != .info else { return nil }
        return Incident(kind: kind, place: "Kitchen", date: date,
                        note: alert["title"] as? String ?? "Pyro alert",
                        serverID: alert["id"] as? String, isDetection: level == "fire")
    }

    /// The server keeps recent alerts. Show them after (re)connecting.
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
            incidents = (incidents + past).sorted { $0.date > $1.date }
        }
    }

    private func serverDate(_ value: Any?) -> Date? {
        guard let text = value as? String else { return nil }
        let precise = try? Date(text, strategy: Date.ISO8601FormatStyle(includingFractionalSeconds: true))
        return precise ?? (try? Date(text, strategy: .iso8601))
    }

    // MARK: Toast

    func show(_ new: Toast, critical: Bool = false) {
        guard critical || notificationsOn else { return }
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
        chatTypingTask?.cancel()
        chatTypingTask = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(600))
            guard !Task.isCancelled, let self else { return }
            self.messages.append(ChatMessage(sender: .pyro, text: self.reply(to: clean)))
            self.isPyroTyping = false
            self.chatTypingTask = nil
        }
    }

    func newChat() {
        chatTypingTask?.cancel()
        chatTypingTask = nil
        isPyroTyping = false
        messages = [messages[0]]
    }

    private func matchesRegex(_ pattern: String, in text: String) -> Bool {
        text.range(of: pattern, options: .regularExpression) != nil
    }

    /// Simple built-in answers. Later this can call the team's AI assistant instead.
    private func reply(to text: String) -> String {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let words = Set(t.split(whereSeparator: { !$0.isLetter }).map(String.init))

        let startsWithQuestionWord = ["is ", "are ", "was ", "were ", "did ", "why ", "how ", "what ", "where "]
            .contains { t.hasPrefix($0) }
        let isQuestion = t.hasSuffix("?") || startsWithQuestionWord
        let explicitEmergencyStop = !startsWithQuestionWord
            && matchesRegex(#"\b(e-stop|estop|emergency\s+stop|halt)\b"#, in: t)

        let wantsClearStop = !isQuestion && matchesRegex(
            #"\b(clear\s+(the\s+)?(e-?stop|stop)|reset\s+(the\s+)?(e-?stop|stop)|release\s+(the\s+)?(e-?stop|stop)|resume\s+(driving|pyro|pyrobot)|start\s+(pyro|pyrobot)(\s+again)?|unfreeze)\b"#,
            in: t
        )
        let wantsStop = !wantsClearStop && (
            explicitEmergencyStop
            || (!isQuestion && matchesRegex(#"\b(stop|freeze)\b"#, in: t))
        )
        let wantsForward = !isQuestion && matchesRegex(
            #"\b(move|go|drive)\s+(forward|ahead|straight)\b|\bforward\s+(now|please)\b|^forward$"#,
            in: t
        )
        let wantsReverse = !isQuestion && matchesRegex(
            #"\b(back\s+up|go\s+back|move\s+back|drive\s+back|drive\s+in\s+reverse|move\s+in\s+reverse|go\s+reverse)\b|^reverse$"#,
            in: t
        )
        let wantsLeft = !isQuestion && matchesRegex(#"\b(turn|move|go|steer|drive)\s+(to\s+the\s+)?left\b|^left$"#, in: t)
        let wantsRight = !isQuestion && matchesRegex(#"\b(turn|move|go|steer|drive)\s+(to\s+the\s+)?right\b|^right$"#, in: t)
        let matchedZone = Zone.allCases.first { matchesRegex("\\b\($0.rawValue.lowercased())\\b", in: t) }
        let wantsGoto = !isQuestion && matchedZone != nil && matchesRegex(
            #"\b(go|drive|move)\s+to\b|\bsend\b.*\bto\b"#,
            in: t
        )
        let wantsDock = !isQuestion && matchesRegex(
            #"\b(go\s+to\s+(the\s+)?dock|return\s+to\s+(the\s+)?dock|back\s+to\s+(the\s+)?dock|dock\s+(pyro|pyrobot|now))\b|^dock$"#,
            in: t
        )
        let wantsPatrol = !isQuestion && matchesRegex(
            #"\b(start|begin|resume)\s+(the\s+|autonomous\s+)?patrol\b|\bpatrol\s+(the\s+)?(kitchen|area|floor|room)\b|^patrol$"#,
            in: t
        )

        let isHardwareCommand = wantsClearStop || wantsStop
            || wantsForward || wantsReverse || wantsLeft || wantsRight || wantsGoto || wantsDock || wantsPatrol

        if isHardwareCommand && isSampleMode {
            return "Sample mode is active — live robot commands are paused. Switch to Live to control PyroBot."
        }

        // Direct robot control from iOS ChatView (works on both Arduino UNO Q & Pyro Connect)
        if wantsClearStop {
            guard canControl else { return "I can't control the robot right now. \(notReadyReason)" }
            guard role == .supervisor else {
                clearStop()
                return "Only a supervisor can start Pyro again after a stop."
            }
            clearStop()
            return "Sending clear E-STOP to PyroBot…"
        }
        if wantsStop {
            guard link == .connected else {
                emergencyStop()
                return "I can't control the robot right now. \(notReadyReason) Use the stop switch on the robot."
            }
            emergencyStop()
            return "Stopped. Drive motors are halted until a supervisor clears the stop."
        }
        if wantsForward || wantsReverse || wantsLeft || wantsRight {
            guard canControl else { return "I can't control the robot right now. \(notReadyReason)" }
            guard !manualStop else {
                show(Toast(title: "Stop is on", detail: "Clear the stop before driving."), critical: true)
                return "Stop is on. Clear the stop before driving."
            }
            if wantsForward {
                command("drive", ["throttle": 0.48, "steer": 0.0, "speedLimit": speed.limit, "duration_ms": 900])
                return "Moving PyroBot forward (auto-brake after 0.9s)."
            }
            if wantsReverse {
                command("drive", ["throttle": -0.38, "steer": 0.0, "speedLimit": speed.limit, "duration_ms": 850])
                return "Reversing PyroBot slightly (auto-brake after 0.85s)."
            }
            if wantsLeft {
                command("drive", ["throttle": 0.0, "steer": -0.58, "speedLimit": speed.limit, "duration_ms": 650])
                return "Turning PyroBot left."
            }
            command("drive", ["throttle": 0.0, "steer": 0.58, "speedLimit": speed.limit, "duration_ms": 650])
            return "Turning PyroBot right."
        }
        if wantsGoto, let zone = matchedZone {
            guard canControl else { return "I can't control the robot right now. \(notReadyReason)" }
            guard role != .guest else {
                go(to: zone)
                return "Guests can't send Pyro to a station. Ask a chef or supervisor."
            }
            guard !manualStop else {
                go(to: zone)
                return "Stop is on. Clear the stop before moving Pyro."
            }
            go(to: zone)
            if pairing?.isUnoQDirect == true {
                return "Set the active zone label to \(zone.rawValue) on the Arduino UNO Q. Use the joystick in Control to steer Pyro there."
            }
            return "Sent the \(zone.rawValue.lowercased()) station request to the robot server."
        }
        if wantsDock {
            guard canControl else { return "I can't control the robot right now. \(notReadyReason)" }
            guard role != .guest else {
                dock()
                return "Guests can't dock Pyro. Ask a chef or supervisor."
            }
            guard !manualStop else {
                dock()
                return "Stop is on. Clear the stop before docking Pyro."
            }
            dock()
            if pairing?.isUnoQDirect == true {
                return "Automatic docking isn't active in UNO Q direct mode — steer Pyro back to its dock with the joystick in Control."
            }
            return "Sent the dock request to the robot server."
        }
        if wantsPatrol {
            guard canControl else { return "I can't control the robot right now. \(notReadyReason)" }
            guard role != .guest else {
                startPatrol()
                return "Guests can't start patrol. Ask a chef or supervisor."
            }
            guard !manualStop else {
                startPatrol()
                return "Stop is on. Clear the stop before starting patrol."
            }
            if pairing?.isUnoQDirect == true {
                startPatrol()
                return "Starting autonomous patrol."
            }
            return "Autonomous patrol is an Arduino UNO Q direct feature and isn't supported over Pyro Connect yet. Drive Pyro with the joystick in Control."
        }

        if t.contains("blanket") || t.contains("aegis") || t.contains("put out") || t.contains("extinguish") {
            return "PyroBot uses the 100% passive AEGIS-DRAG front yellow fiberglass fire blanket — zero arm motors. It chases fire at a 20% threshold (Medium default) and stops at exact 0.25 ft (7.62 cm) camera-to-fire, placing the front yellow fire blanket directly on top of small floor fires to starve them of oxygen. Say 'stop' anytime to halt the wheels."
        }
        if t.contains("spill") || t.contains("mop") {
            return "I only handle fire and smoke. Spills are still a job for the team."
        }
        if t.contains("battery") || t.contains("power") || t.contains("charge") {
            if isSampleMode {
                return "Sample battery power is at 85% (7.95V). Switch to Live for real Arduino UNO Q pack telemetry."
            }
            if let pct = batteryPct {
                let v = batteryVoltageV.map { String(format: " (%.2fV)", $0) } ?? ""
                return "Battery power is at \(pct)%\(v)."
            }
            if let note = batteryNote, !note.isEmpty {
                return note
            }
            return "Battery telemetry reads from the Freenove A0 divider on the 2S 18650 pack. Tap Check in Control when connected to read live voltage."
        }
        if t.contains("clear") || t.contains("safe") || t.contains("status") || t.contains("fire") || t.contains("camera")
            || t.contains("smoke") || t.contains("candle") || t.contains("obstacle") || t.contains("person")
            || t.contains("human") || t.contains("model") || t.contains("danger") || t.contains("level")
            || t.contains("guidance") || t.contains("direction") || words.contains("patrol")
            || words.contains("ok") || words.contains("okay") {
            // Sample mode or no robot connected: answer with sample data (show mode, no zero state).
            guard !isSampleMode && canControl else { return "The kitchen is clear. No fire, smoke or people in the way right now. (Sample data)" }
            if pairing?.isUnoQDirect == true && fireModelName == nil {
                return "Arduino UNO Q is connected, but no .onnx fire AI model is loaded yet. Load Atharv's model on the UNO Q to enable fire, candle, smoke, and obstacle detection."
            }
            if fireActive {
                var parts: [String] = []
                let confText = confidence.map { " at \(Int($0.rounded()))% confidence" } ?? ""
                let distText = formattedStandoff.map { ", \($0) away" } ?? ""
                parts.append("Live dangerous fire detected on the Arduino UNO Q\(confText)\(distText).")
                if let ver = sceneVerifier {
                    parts.append("Scene verifier: \(ver.readableClass) (level: \(ver.readableLevel), \(ver.dangerPct)% danger).")
                }
                if !personClear {
                    parts.append("Person detected nearby — proceeding with caution.")
                } else if obstacleBlocking, let obs = obstacleSummary {
                    parts.append("Obstacle ahead: \(obs).")
                }
                if !movementGuidance.isEmpty {
                    parts.append("Guidance: \(movementGuidance)")
                }
                return parts.joined(separator: " ")
            }
            if !personClear {
                let guide = movementGuidance.isEmpty ? "Person detected nearby in camera view." : movementGuidance
                return "Caution: \(guide)"
            }
            if let smoke = fireDetections.first(where: { $0.label == "smoke" }) {
                let guide = movementGuidance.isEmpty ? "" : " \(movementGuidance)"
                return "No open dangerous fire, but smoke is detected (\(smoke.confidencePct)%). Pyro holds back on smoke alone.\(guide)"
            }
            if let candle = fireDetections.first(where: { $0.label == "safe_candle_or_flame" }) {
                return "Kitchen is clear of dangerous fire. Spotted a safe candle/benign flame (\(candle.confidencePct)%) and safely ignored it."
            }
            var parts = ["The kitchen is clear. No dangerous fire right now."]
            if let model = fireModelName {
                parts.append("On-chip model: \(model).")
            }
            if let ver = sceneVerifier {
                parts.append("Scene verifier: \(ver.readableClass) (\(ver.readableLevel), \(ver.dangerPct)% danger).")
            }
            if let obs = obstacleSummary {
                parts.append("Detected in path: \(obs).")
            }
            if !movementGuidance.isEmpty {
                parts.append(movementGuidance)
            }
            return parts.joined(separator: " ")
        }
        if t.contains("last") || t.contains("history") || t.contains("tonight") {
            guard let last = displayedIncidents.first else { return "Last event: small kitchen fire at the grill, yesterday. Pyro smothered it with its passive AEGIS-DRAG fire blanket." }
            return "Last event: \(last.kind.rawValue.lowercased()) at the \(last.place.lowercased()), \(last.date.formatted(.relative(presentation: .named))). \(last.note)"
        }
        if !words.isDisjoint(with: ["hi", "hello", "hey", "yo", "sup"]) {
            return "Hey. Want to know if the kitchen is clear?"
        }
        return "I can tell you if the kitchen is clear, stop, clear e-stop, check battery, go to a station (\"go to the grill\"), patrol or dock."
    }
}
