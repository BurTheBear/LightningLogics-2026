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
    /// True for a "fire detected" alert (not "blanket laid").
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
        didSet { UserDefaults.standard.set(dataMode.rawValue, forKey: "pyro.dataMode") }
    }

    // Live robot state (from server telemetry)
    var manualStop = false
    var roverStatus: String?
    var batteryPct: Int?
    var batteryVoltageV: Double?
    var batteryNote: String?
    var fireActive = false
    var confidence: Double?
    var blanketLoaded: Bool?
    var deploying = false
    /// A person said the fire is out. Ends fire mode until the next fire or a blanket reload.
    var fireOutConfirmed = false
    var armAngle: Double?    // 0 = stowed, 180 = blanket laid
    var cameraFrame: Data?   // latest JPEG from the robot camera

    // Live Arduino UNO Q on-chip AI state (Atharv's fire, scene verifier & obstacle/human stack)
    var fireModelName: String?
    var sceneVerifier: SceneVerifierState?
    var fireDetections: [VisionDetection] = []
    var obstacleDetections: [VisionDetection] = []
    var detectionFrameSize: CGSize?   // size of the picture the boxes were measured on
    var personClear = true
    var obstacleBlocking = false
    var standoffCm: Double?
    var bearingDeg: Double?
    var movementGuidance = ""
    var triangulatedPoseSummary: String?
    var externalCamConnected = false

    // Controls
    var speed: DriveSpeed = .slow
    var awaitingBlanketToken = false
    private(set) var currentThrottle: Double = 0
    private(set) var currentSteer: Double = 0

    // Settings
    var role: StaffRole = .supervisor
    var notificationsOn = true
    var sensitivity: Sensitivity = .medium {
        didSet { if link == .connected { command("sensitivity", ["level": sensitivity.rawValue.lowercased()]) } }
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
                 note: "Small pan fire. Pyro laid the blanket on its own.", isSample: true),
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

    private let socket = RobotSocket()
    private var driveTask: Task<Void, Never>?
    private var toastTask: Task<Void, Never>?
    private var unoQPollTask: Task<Void, Never>?
    private var unoQCamTask: Task<Void, Never>?
    private var smokeActive = false

    init() {
        socket.onMessage = { [weak self] in self?.handle($0) }
        socket.onClose = { [weak self] in self?.socketClosed() }
        if pairing != nil {
            connect()
        } else {
            // Immediately show connecting while parallel Wi-Fi + HTTPS discovery finds the live UNO Q in ~300ms
            link = .connecting
            Task { [weak self] in await self?.autoDiscoverUnoQ() }
        }
    }

    /// Only one Wi-Fi search at a time (several reconnect paths can ask for one).
    @ObservationIgnored private var discoveringUnoQ = false

    private func autoDiscoverUnoQ(allowReplaceUnreachable: Bool = false) async {
        let alreadyRunning = await MainActor.run { () -> Bool in
            if self.discoveringUnoQ { return true }
            self.discoveringUnoQ = true
            return false
        }
        if alreadyRunning { return }
        defer { Task { @MainActor [weak self] in self?.discoveringUnoQ = false } }
        // Parallel zero-config discovery for anyone on wormhole Wi-Fi OR remote HTTPS (zero USB cable ever needed).
        // The robot's last-used address goes first, so reconnecting on the same Wi-Fi is instant.
        let lastDirect = UserDefaults.standard.string(forKey: "pyro.lastUnoQ")
        let candidates = (lastDirect.map { [$0] } ?? []) + [
            "http://192.168.68.82:7000",
            "http://q.local:7000",
            "https://90a182fe1ca81db0-108-35-187-185.serveousercontent.com",
            "http://127.0.0.1:7000",
        ]
        while true {
            if !allowReplaceUnreachable && pairing != nil { return }
            if allowReplaceUnreachable && link == .connected && roverOnline { return }
            // 1) Known addresses first (fast). 2) Then scan this phone's whole Wi-Fi for the robot on :7000.
            var found = await UnoQFinder.firstUnoQ(in: candidates, timeout: 4.0)
            if found == nil {
                found = await UnoQFinder.firstUnoQ(in: UnoQFinder.subnetCandidates(), timeout: 2.0)
            }
            if let hit = found {
                await MainActor.run { [weak self] in
                    guard let self else { return }
                    if self.link == .connected && self.roverOnline { return }
                    UserDefaults.standard.set(hit, forKey: "pyro.lastUnoQ")
                    self.pair(Pairing(host: hit, code: ""))
                }
                return
            }
            try? await Task.sleep(for: .seconds(3))
        }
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
            if !personClear { return "hold · person nearby" }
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
        guard canControl else { return link == .connecting ? .pyroBlue : .ink3 }
        if manualStop { return .stopRed }
        if !personClear || fireActive { return .pyroOrange }
        if obstacleBlocking { return .amber }
        return .okGreen
    }

    /// Concise live detection / hold / movement summary from Atharv's Arduino UNO Q stack.
    var liveVisionSummary: String? {
        guard canControl else { return nil }
        if !personClear {
            return movementGuidance.isEmpty
                ? "Hold — person detected nearby. Motors halted & blanket blocked."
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

    func pair(_ new: Pairing) {
        pairing = new
        new.save()
        connect()
    }

    func connect() {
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
        // If a saved Pyro Connect relay doesn't answer in 4s, auto-discover live UNO Q on Wi-Fi/HTTPS.
        Task { [weak self] in
            try? await Task.sleep(for: .seconds(4))
            guard let self, !(self.link == .connected && self.roverOnline) else { return }
            await self.autoDiscoverUnoQ(allowReplaceUnreachable: true)
        }
    }

    func forgetRobot() {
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
        fireModelName = nil
        sceneVerifier = nil
        fireDetections = []
        obstacleDetections = []
        detectionFrameSize = nil
        personClear = true
        obstacleBlocking = false
        standoffCm = nil
        bearingDeg = nil
        movementGuidance = ""
        smokeActive = false
    }

    private func stopUnoQLoops() {
        unoQPollTask?.cancel()
        unoQPollTask = nil
        unoQCamTask?.cancel()
        unoQCamTask = nil
    }

    /// Direct Arduino UNO Q HTTP/HTTPS connection with automatic reconnect on robot boot.
    private func startUnoQDirect(baseURL: URL) {
        let statusURL = baseURL.appendingPathComponent("api/status")
        let snapURL = baseURL.appendingPathComponent("api/snapshot.jpg")

        unoQPollTask = Task { [weak self] in
            var consecutiveFailures = 0
            while !Task.isCancelled {
                var req = URLRequest(url: statusURL)
                req.cachePolicy = .reloadIgnoringLocalCacheData
                req.timeoutInterval = 3.5
                do {
                    let (data, resp) = try await URLSession.shared.data(for: req)
                    guard (resp as? HTTPURLResponse)?.statusCode == 200,
                          let json = try JSONSerialization.jsonObject(with: data) as? [String: Any]
                    else { throw URLError(.badServerResponse) }
                    consecutiveFailures = 0
                    await MainActor.run { [weak self] in
                        self?.applyUnoQStatus(json)
                    }
                    try? await Task.sleep(for: .milliseconds(350))
                } catch {
                    consecutiveFailures += 1
                    await MainActor.run { [weak self] in
                        guard let self else { return }
                        if self.link == .connected {
                            self.roverOnline = false
                            self.cameraFrame = nil
                            self.resetUnoQState()
                            self.link = .connecting
                        }
                    }
                    // Self-heal stale IP/localhost pairings: automatically re-discover wormhole Wi-Fi or HTTPS tunnel!
                    if consecutiveFailures >= 2 {
                        await self?.autoDiscoverUnoQ(allowReplaceUnreachable: true)
                        return
                    }
                    try? await Task.sleep(for: .seconds(1))
                }
            }
        }

        let streamURL = baseURL.appendingPathComponent("api/stream.mjpg")
        unoQCamTask = Task { [weak self] in
            // Persistent zero-RTT MJPEG stream reader (full 30 FPS with near-zero delay, auto-fallback to fast snapshot)
            while !Task.isCancelled {
                guard self?.roverOnline == true else {
                    try? await Task.sleep(for: .milliseconds(300))
                    continue
                }
                var req = URLRequest(url: streamURL)
                req.cachePolicy = .reloadIgnoringLocalCacheData
                req.timeoutInterval = 15.0
                do {
                    let (bytes, resp) = try await URLSession.shared.bytes(for: req)
                    guard (resp as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
                    var buffer = Data()
                    buffer.reserveCapacity(65536)
                    let soi = Data([0xFF, 0xD8])
                    let eoi = Data([0xFF, 0xD9])
                    for try await byte in bytes {
                        if Task.isCancelled { break }
                        buffer.append(byte)
                        if buffer.count >= 4,
                           buffer[buffer.count - 2] == 0xFF,
                           buffer[buffer.count - 1] == 0xD9 {
                            if let startRange = buffer.range(of: soi),
                               let endRange = buffer.range(of: eoi, options: .backwards, in: startRange.lowerBound..<buffer.endIndex) {
                                let frame = Data(buffer[startRange.lowerBound..<endRange.upperBound])
                                buffer.removeAll(keepingCapacity: true)
                                if frame.count > 1000 {
                                    await MainActor.run { [weak self] in
                                        self?.cameraFrame = frame
                                    }
                                }
                            } else if buffer.count > 262_144 {
                                buffer.removeAll(keepingCapacity: true)
                            }
                        } else if buffer.count > 262_144 {
                            buffer.removeAll(keepingCapacity: true)
                        }
                    }
                } catch {
                    // Instant fast-snapshot fallback if stream drops
                    var sReq = URLRequest(url: snapURL)
                    sReq.cachePolicy = .reloadIgnoringLocalCacheData
                    sReq.timeoutInterval = 1.8
                    if let (data, resp) = try? await URLSession.shared.data(for: sReq),
                       (resp as? HTTPURLResponse)?.statusCode == 200, !data.isEmpty {
                        await MainActor.run { [weak self] in
                            self?.cameraFrame = data
                        }
                    }
                    try? await Task.sleep(for: .milliseconds(45))
                }
            }
        }
    }

    private func doubleValue(_ raw: Any?) -> Double? {
        if raw is Bool { return nil }
        return (raw as? NSNumber)?.doubleValue
    }

    private func parseDetections(_ raw: Any?) -> [VisionDetection] {
        guard let list = raw as? [[String: Any]] else { return [] }
        return list.compactMap { item in
            guard let label = item["label"] as? String else { return nil }
            let conf = doubleValue(item["confidence"]) ?? 0.0
            let box = (item["bbox_xyxy"] as? [Any])?.compactMap { doubleValue($0) }
            return VisionDetection(label: label, confidence: conf, bbox: box?.count == 4 ? box : nil)
        }
    }

    private func applyUnoQStatus(_ json: [String: Any]) {
        let wasOffline = link != .connected || !roverOnline
        link = .connected
        roverOnline = true
        isSimulator = false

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

        fireDetections = parseDetections(json["fire_detections"])
        obstacleDetections = parseDetections(json["obstacle_detections"])
        if let size = (json["frame_size"] as? [Any])?.compactMap({ doubleValue($0) }), size.count == 2, size[0] > 0, size[1] > 0 {
            detectionFrameSize = CGSize(width: size[0], height: size[1])
        }

        if let safety = json["safety"] as? [String: Any] {
            manualStop = safety["manual_stop"] as? Bool ?? false
            blanketLoaded = safety["blanket_loaded"] as? Bool
            deploying = safety["deploying"] as? Bool ?? false
            if let ang = doubleValue(safety["arm_angle_deg"]) { armAngle = ang }
        }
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
                    Incident(kind: .stop, place: "Path", date: .now,
                             note: directionText.isEmpty ? "HOLD — Person detected nearby. Motors halted & blanket blocked." : directionText),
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

            fireActive = isFire
            personClear = newPersonClear
            obstacleBlocking = newObstacleBlocking
            smokeActive = hasSmoke
            standoffCm = doubleValue(nav["standoff_cm"])
            bearingDeg = doubleValue(nav["bearing_deg"])
            if let conf = doubleValue(nav["confidence"]) { confidence = conf * 100.0 }
            roverStatus = (nav["action"] as? String)?.lowercased()
            movementGuidance = directionText
        }
        if wasOffline {
            show(Toast(title: "Arduino UNO Q connected", detail: "Auto-connected directly to PyroBot."))
        }
    }

    private func sendUnoQPost(
        _ path: String,
        body: [String: Any] = [:],
        silent: Bool = false,
        onSuccess: (() -> Void)? = nil
    ) {
        guard let base = pairing?.unoQBaseURL else { return }
        let url = base.appendingPathComponent(path)
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.timeoutInterval = 3.0
        req.httpBody = try? JSONSerialization.data(withJSONObject: body)
        URLSession.shared.dataTask(with: req) { [weak self] data, resp, error in
            Task { @MainActor [weak self] in
                guard let self else { return }
                if let error {
                    if !silent {
                        self.show(Toast(title: "Command didn't reach Pyro", detail: error.localizedDescription))
                    }
                    return
                }
                let statusCode = (resp as? HTTPURLResponse)?.statusCode ?? 0
                let json = data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
                let okFlag = json?["ok"] as? Bool
                if (200...299).contains(statusCode) && okFlag != false {
                    onSuccess?()
                } else if !silent {
                    let msg = (json?["error"] as? String) ?? "Arduino UNO Q returned HTTP \(statusCode)."
                    self.show(Toast(title: "Pyro didn't do that", detail: msg))
                }
            }
        }.resume()
    }

    private func socketClosed() {
        let wasConnected = link == .connected
        roverOnline = false
        cameraFrame = nil
        awaitingBlanketToken = false
        driveBlockedToastShown = false
        resetUnoQState()
        // If a saved Pyro Connect relay is unreachable, automatically discover the live UNO Q on Wi-Fi/HTTPS.
        Task { [weak self] in await self?.autoDiscoverUnoQ(allowReplaceUnreachable: true) }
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
        if pairing?.isUnoQDirect == true {
            switch cmd {
            case "drive":
                sendUnoQPost("api/drive", body: [
                    "throttle": extra["throttle"] ?? 0.0,
                    "steer": extra["steer"] ?? 0.0,
                    "speed_limit": extra["speedLimit"] ?? speed.limit,
                    "duration_ms": extra["duration_ms"] ?? 400,
                ], silent: true)
            case "stop":
                sendUnoQPost("api/drive", body: ["throttle": 0.0, "steer": 0.0, "duration_ms": 0], silent: true)
            case "estop":
                sendUnoQPost("api/estop") { [weak self] in
                    self?.manualStop = true
                    self?.deploying = false
                }
            case "clear_estop":
                sendUnoQPost("api/clear_estop") { [weak self] in
                    self?.manualStop = false
                    self?.show(Toast(title: "Pyro is ready", detail: "Stop cleared."))
                }
            case "deploy_blanket":
                sendUnoQPost("api/deploy_blanket") { [weak self] in
                    self?.deploying = true
                    self?.show(Toast(title: "Laying fire blanket", detail: "Tap Stop Pyro anytime to halt."))
                }
            case "reload_blanket":
                sendUnoQPost("api/reload_blanket") { [weak self] in
                    self?.blanketLoaded = true
                    self?.armAngle = 0
                    self?.fireOutConfirmed = false
                    self?.show(Toast(title: "Fire blanket reloaded", detail: "Arm stowed at 0° and ready."))
                }
            case "confirm_extinguished":
                let isOut = extra["extinguished"] as? Bool ?? false
                if isOut {
                    show(Toast(title: "Fire marked out", detail: "Reload the fire blanket when it's safe."))
                } else {
                    show(Toast(title: "Still watching", detail: "Keep clear or call 911 if the fire grows."))
                }
            case "sensitivity":
                let lvl = (extra["level"] as? String) ?? "medium"
                let th = lvl == "high" ? 0.25 : (lvl == "low" ? 0.50 : 0.35)
                sendUnoQPost("api/config", body: ["conf_threshold": th])
            case "goto":
                let rawZone = (extra["zone"] as? String) ?? "Kitchen"
                let label = rawZone.capitalized
                sendUnoQPost("api/config", body: ["zone": label]) { [weak self] in
                    self?.show(Toast(title: "Zone set to \(label)", detail: "Steer Pyro there with the joystick."))
                }
            case "patrol":
                sendUnoQPost("api/config", body: ["motors_armed": true]) { [weak self] in
                    self?.show(Toast(title: "Patrol active", detail: "Pyro is watching the kitchen with its camera."))
                }
            case "dock":
                show(Toast(title: "Manual docking", detail: "Steer Pyro back to its dock with the joystick."))
            default:
                show(Toast(title: "Pyro can't do that yet", detail: "Use the joystick, stop, or blanket controls."))
            }
            return
        }
        var message: [String: Any] = ["type": "command", "cmd": cmd]
        message.merge(extra) { _, new in new }
        socket.send(message)
    }

    private var driveBlockedToastShown = false

    /// Continuous analog joystick driving: clamps throttle & steer to -1...1 with a 0.08 deadzone
    /// and streams drive commands every 150 ms (auto-brakes on release or dead-man timeout).
    func updateAnalogDrive(throttle: Double, steer: Double) {
        let clampedThrottle = max(-1.0, min(1.0, throttle))
        let clampedSteer = max(-1.0, min(1.0, steer))
        let deadzone = 0.08
        let nextThrottle = abs(clampedThrottle) < deadzone ? 0.0 : clampedThrottle
        let nextSteer = abs(clampedSteer) < deadzone ? 0.0 : clampedSteer

        guard canControl else {
            if !driveBlockedToastShown {
                driveBlockedToastShown = true
                show(Toast(title: "Can't control Pyro right now", detail: notReadyReason))
            }
            return
        }
        guard !manualStop else {
            if !driveBlockedToastShown {
                driveBlockedToastShown = true
                show(Toast(title: "Stop is on", detail: "Clear the stop before driving."))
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
            show(Toast(title: "Stop is on", detail: "Clear the stop before driving."))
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
                guard self.canControl, !self.manualStop else {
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
        awaitingBlanketToken = false
        guard link == .connected else {
            show(Toast(title: "Can't control Pyro right now",
                       detail: "\(notReadyReason) Use the stop switch on the robot."))
            return
        }
        manualStop = true
        deploying = false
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
        guard !manualStop else {
            show(Toast(title: "Stop is on", detail: "Clear the stop before laying the blanket."))
            return
        }
        guard personClear else {
            show(Toast(title: "Person detected nearby", detail: "Blanket deployment is blocked while someone is in the path."))
            return
        }
        guard !deploying else {
            show(Toast(title: "Blanket is already deploying", detail: "Tap Stop Pyro anytime to halt."))
            return
        }
        guard blanketLoaded != false else {
            show(Toast(title: "Blanket already down", detail: "Reload the fire blanket before laying it again."))
            return
        }
        if pairing?.isUnoQDirect == true {
            command("deploy_blanket")
            return
        }
        awaitingBlanketToken = true
        socket.send(["type": "request_confirm_token", "action": "deploy_blanket"])
    }

    /// On-demand battery check via GET /api/battery on Arduino UNO Q.
    func checkBattery() {
        guard pairing?.isUnoQDirect == true, let base = pairing?.unoQBaseURL else {
            if let pct = batteryPct {
                show(Toast(title: "Battery \(pct)%", detail: "Live pack reading."))
            } else {
                show(Toast(title: "Battery check", detail: "Connect to Arduino UNO Q to read live battery power."))
            }
            return
        }
        let url = base.appendingPathComponent("api/battery")
        Task { [weak self] in
            var req = URLRequest(url: url)
            req.cachePolicy = .reloadIgnoringLocalCacheData
            req.timeoutInterval = 3.0
            if let (data, resp) = try? await URLSession.shared.data(for: req),
               (resp as? HTTPURLResponse)?.statusCode == 200,
               let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
               let bat = obj["battery"] as? [String: Any] {
                await MainActor.run { [weak self] in
                    guard let self else { return }
                    self.batteryPct = self.doubleValue(bat["percent"]).map { Int($0.rounded()) }
                    self.batteryVoltageV = self.doubleValue(bat["voltage_v"])
                    self.batteryNote = bat["note"] as? String
                    if let pct = self.batteryPct {
                        let v = self.batteryVoltageV.map { String(format: " · %.2fV", $0) } ?? ""
                        self.show(Toast(title: "Battery \(pct)%\(v)", detail: pct <= 20 ? "Low battery — charge soon." : "Pack power healthy."))
                    } else {
                        self.show(Toast(title: "Power check", detail: self.batteryNote ?? "External power — wire A1 divider for pack %."))
                    }
                }
            }
        }
    }

    func reloadBlanket() {
        guard ensureCanControl() else { return }
        guard !deploying else {
            show(Toast(title: "Deployment in progress", detail: "Wait for the blanket arm to finish before reloading."))
            return
        }
        fireOutConfirmed = false
        command("reload_blanket")
    }

    func confirmFireOut(_ isOut: Bool) {
        guard ensureCanControl() else { return }
        fireOutConfirmed = isOut
        command("confirm_extinguished", ["extinguished": isOut])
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
                               detail: "The rover doesn't support this command yet. Drive it with the joystick."))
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
        guard let incident = incident(from: alert, date: .now) else { return }
        if let id = incident.serverID, incidents.contains(where: { $0.serverID == id }) { return }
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

        // Direct robot control from iOS ChatView (works on both Arduino UNO Q & Pyro Connect)
        let control: (action: () -> Void, done: String)? = {
            if (t.contains("clear") || t.contains("resume") || t.contains("start")) && (t.contains("stop") || t.contains("pyro")) {
                return (clearStop, "Cleared E-STOP. PyroBot is ready.")
            }
            if t.contains("stop") || t.contains("freeze") || t.contains("halt") {
                return (emergencyStop, "Stopped. Motors and blanket arm are halted until a supervisor clears the stop.")
            }
            if (t.contains("deploy") || t.contains("lay") || t.contains("launch") || t.contains("drop")) && (t.contains("blanket") || t.contains("arm")) {
                return (deployBlanket, "Deploying the 180° fire-blanket arm now. Say Stop anytime to halt.")
            }
            if (t.contains("reload") || t.contains("stow") || t.contains("reset")) && (t.contains("blanket") || t.contains("arm")) {
                return (reloadBlanket, "Blanket arm stowed back to 0° and marked reloaded.")
            }
            if t.contains("forward") || t.contains("ahead") || t.contains("straight") {
                return ({ self.command("drive", ["throttle": 0.48, "steer": 0.0, "speedLimit": self.speed.limit, "duration_ms": 900]) }, "Moving PyroBot forward (auto-brake after 0.9s).")
            }
            if t.contains("back") || t.contains("reverse") {
                return ({ self.command("drive", ["throttle": -0.38, "steer": 0.0, "speedLimit": self.speed.limit, "duration_ms": 850]) }, "Reversing PyroBot slightly (auto-brake after 0.85s).")
            }
            if t.contains("left") && (t.contains("turn") || t.contains("move") || t.contains("go") || t.contains("steer")) {
                return ({ self.command("drive", ["throttle": 0.0, "steer": -0.58, "speedLimit": self.speed.limit, "duration_ms": 650]) }, "Turning PyroBot left.")
            }
            if t.contains("right") && (t.contains("turn") || t.contains("move") || t.contains("go") || t.contains("steer")) {
                return ({ self.command("drive", ["throttle": 0.0, "steer": 0.58, "speedLimit": self.speed.limit, "duration_ms": 650]) }, "Turning PyroBot right.")
            }
            if let zone = Zone.allCases.first(where: { t.contains($0.rawValue.lowercased()) }),
               t.contains("go") || t.contains("send") || t.contains("check") || t.contains("move") {
                return ({ self.go(to: zone) }, "Heading to the \(zone.rawValue.lowercased()).")
            }
            if t.contains("dock") || t.contains("charge") { return (dock, "Heading back to my dock.") }
            if t.contains("patrol") { return (startPatrol, "Starting my patrol.") }
            return nil
        }()
        if let control {
            let wasReady = canControl || (link == .connected && t.contains("stop"))
            control.action()
            return wasReady ? control.done : "I can't control the robot right now. \(notReadyReason)"
        }

        if t.contains("blanket") || t.contains("put out") || t.contains("extinguish") {
            return "When I'm more than 80% sure I see a small fire, like a pan fire, I lay my fire blanket over it on my own. Say 'deploy blanket' to trigger manually, or 'stop' anytime to halt the arm."
        }
        if t.contains("spill") || t.contains("mop") {
            return "I only handle fire and smoke. Spills are still a job for the team."
        }
        if t.contains("battery") || t.contains("power") || t.contains("charge") {
            if let pct = batteryPct {
                let v = batteryVoltageV.map { String(format: " (%.2fV)", $0) } ?? ""
                return "Battery power is at \(pct)%\(v)."
            }
            if let note = batteryNote, !note.isEmpty {
                return note
            }
            return "Battery telemetry isn't wired on pin A1 yet — wire a 3:1 divider from the 2S 18650 pack to pin A1 for live percentage."
        }
        if t.contains("clear") || t.contains("safe") || t.contains("status") || t.contains("fire") || t.contains("camera")
            || t.contains("smoke") || t.contains("candle") || t.contains("obstacle") || t.contains("person")
            || t.contains("human") || t.contains("model") || t.contains("danger") || t.contains("level")
            || t.contains("guidance") || t.contains("direction") || words.contains("ok") || words.contains("okay") {
            // No robot connected: answer with sample data (show mode, no zero state).
            guard canControl else { return "The kitchen is clear. No fire, smoke or people in the way right now. (Sample data)" }
            if pairing?.isUnoQDirect == true && fireModelName == nil {
                return "Arduino UNO Q is connected, but no .onnx fire AI model is loaded yet. Load Atharv's model on the UNO Q to enable fire, candle, smoke, and obstacle detection."
            }
            if fireActive {
                var parts: [String] = []
                let confText = confidence.map { " at \(Int($0.rounded()))% confidence" } ?? ""
                let distText = standoffCm.map { ", ~\(Int($0.rounded())) cm away" } ?? ""
                parts.append("Live dangerous fire detected on the Arduino UNO Q\(confText)\(distText).")
                if let ver = sceneVerifier {
                    parts.append("Scene verifier: \(ver.readableClass) (level: \(ver.readableLevel), \(ver.dangerPct)% danger).")
                }
                if !personClear {
                    parts.append("HOLD: person detected nearby — motors halted and blanket blocked.")
                } else if obstacleBlocking, let obs = obstacleSummary {
                    parts.append("Obstacle ahead: \(obs).")
                }
                if !movementGuidance.isEmpty {
                    parts.append("Guidance: \(movementGuidance)")
                }
                return parts.joined(separator: " ")
            }
            if !personClear {
                let guide = movementGuidance.isEmpty ? "Person detected nearby. Motors halted and blanket blocked." : movementGuidance
                return "Safety hold active. \(guide)"
            }
            if let smoke = fireDetections.first(where: { $0.label == "smoke" }) {
                let guide = movementGuidance.isEmpty ? "" : " \(movementGuidance)"
                return "No open dangerous fire, but smoke is detected (\(smoke.confidencePct)%). Blanket is not deployed on smoke alone.\(guide)"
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
            guard let last = incidents.first else { return "Last event: small pan fire at the grill, yesterday. Pyro laid the blanket on its own." }
            return "Last event: \(last.kind.rawValue.lowercased()) at the \(last.place.lowercased()), \(last.date.formatted(.relative(presentation: .named))). \(last.note)"
        }
        if !words.isDisjoint(with: ["hi", "hello", "hey", "yo", "sup"]) {
            return "Hey. Want to know if the kitchen is clear?"
        }
        return "I can tell you if the kitchen is clear, stop, go to a station (\"go to the grill\"), patrol or dock."
    }
}
