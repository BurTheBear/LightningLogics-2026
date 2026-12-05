import Foundation
import CoreGraphics
import ImageIO

// How the app talks to PyroBot. Full spec: root AGENTS.md §5 and HARDWARE (VIVAN)/ROBOT-LINK.md.
//
//   iPhone app ──WebSocket──► Pyro Connect server ──WebSocket──► rover (UNO Q) ──serial──► drive motors
//   (operator)                (team laptop, :8787)               (uno_q_client.py)
//
// The app connects as an *operator*:  ws://<laptop-ip>:8787/ws?role=operator&code=<PAIRING CODE>
// It sends   { "type": "command", "cmd": "drive" | "stop" | "estop" | "clear_estop" | ... }
// It gets    hello / status / telemetry / alert / camera_frame / command_ack

/// Thread-safe, nonisolated resource bag so `nonisolated deinit` can cancel tasks and
/// network sessions without touching any `@MainActor`-isolated stored properties.
nonisolated final class TaskCleanupBox: @unchecked Sendable {
    private let lock = NSLock()
    private var cleanups: [String: @Sendable () -> Void] = [:]

    func set(_ key: String, _ action: (@Sendable () -> Void)?) {
        lock.lock()
        if let action {
            cleanups[key] = action
        } else {
            cleanups.removeValue(forKey: key)
        }
        lock.unlock()
    }

    func setTask(_ key: String, _ task: Task<Void, Never>?) {
        if let task {
            set(key) { task.cancel() }
        } else {
            set(key, nil)
        }
    }

    func setURLTask(_ key: String, _ task: URLSessionTask?) {
        if let task {
            set(key) { task.cancel() }
        } else {
            set(key, nil)
        }
    }

    func setWebSocket(_ key: String, task: URLSessionWebSocketTask?, session: URLSession? = nil) {
        if task != nil || session != nil {
            set(key) {
                task?.cancel(with: .goingAway, reason: nil)
                session?.invalidateAndCancel()
            }
        } else {
            set(key, nil)
        }
    }

    func setSession(_ key: String, _ session: URLSession?) {
        if let session {
            set(key) { session.invalidateAndCancel() }
        } else {
            set(key, nil)
        }
    }

    func cancelAll() {
        lock.lock()
        let actions = Array(cleanups.values)
        cleanups.removeAll()
        lock.unlock()
        for action in actions {
            action()
        }
    }
}

/// Where the server or Arduino UNO Q is, and optional 6-character pairing code for Pyro Connect.
struct Pairing: Codable, Equatable {
    var host: String   // "192.168.1.20:8787" (Pyro Connect) OR "q.local:7000" / "https://...trycloudflare.com" (Direct UNO Q)
    var code: String   // "A1B2C3" (optional when connecting directly to Arduino UNO Q)

    /// True when `hostOnly` (without scheme, port, or path) is a valid dotted IPv4 address.
    static func isIPv4Address(_ hostOnly: String) -> Bool {
        let parts = hostOnly.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count == 4 else { return false }
        return parts.allSatisfy { part in
            !part.isEmpty && part.allSatisfy(\.isNumber) && (Int(part).map { (0...255).contains($0) } ?? false)
        }
    }

    /// Strips any URL scheme and trailing path, returning lowercase `host[:port]`.
    static func authority(from rawHost: String) -> String {
        var authority = rawHost.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        for prefix in ["http://", "https://", "ws://", "wss://"] {
            if authority.hasPrefix(prefix) {
                authority = String(authority.dropFirst(prefix.count))
                break
            }
        }
        if let slash = authority.firstIndex(of: "/") {
            authority = String(authority[..<slash])
        }
        return authority
    }

    /// True when connecting directly to the Arduino UNO Q HTTP/HTTPS API (no laptop server needed).
    /// Any pairing code (>= 4 chars) or explicit `:8787` port routes to Pyro Connect instead.
    var isUnoQDirect: Bool {
        let trimmedCode = code.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmedCode.count >= 4 {
            return false
        }
        let authority = Self.authority(from: host)
        if authority.hasSuffix(":8787") {
            return false
        }
        let h = host.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return trimmedCode.isEmpty
            || h.hasPrefix("http://")
            || h.hasPrefix("https://")
            || authority.hasSuffix(":7000")
            || authority.contains(".trycloudflare.com")
            || authority.contains(".lhr.life")
            || authority.contains(".serveousercontent.com")
            || authority.contains("q.local")
    }

    /// Normalized base URL for direct Arduino UNO Q HTTP/HTTPS mode.
    var unoQBaseURL: URL? {
        var raw = host.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !raw.isEmpty else { return nil }
        let lower = raw.lowercased()
        let hasScheme = lower.hasPrefix("http://")
            || lower.hasPrefix("https://")
            || lower.hasPrefix("ws://")
            || lower.hasPrefix("wss://")
        if lower.hasPrefix("wss://") {
            raw = "https://" + raw.dropFirst(6)
        } else if lower.hasPrefix("ws://") {
            raw = "http://" + raw.dropFirst(5)
        } else if !hasScheme {
            let trimmed = raw.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            let hasPort = trimmed.contains(":")
            let lowerTrimmed = trimmed.lowercased()
            if !hasPort && (Self.isIPv4Address(lowerTrimmed) || lowerTrimmed.hasSuffix(".local")) {
                raw = "http://\(trimmed):7000"
            } else {
                raw = "http://\(raw)"
            }
        }
        while raw.hasSuffix("/") { raw.removeLast() }
        return URL(string: raw)
    }

    var socketURL: URL? {
        guard !isUnoQDirect else { return nil }
        var cleaned = host.trimmingCharacters(in: .whitespacesAndNewlines)
        let lower = cleaned.lowercased()
        var scheme = "ws"
        if lower.hasPrefix("wss://") {
            scheme = "wss"
            cleaned = String(cleaned.dropFirst(6))
        } else if lower.hasPrefix("ws://") {
            cleaned = String(cleaned.dropFirst(5))
        } else if lower.hasPrefix("https://") {
            scheme = "wss"
            cleaned = String(cleaned.dropFirst(8))
        } else if lower.hasPrefix("http://") {
            cleaned = String(cleaned.dropFirst(7))
        }
        if let slashIdx = cleaned.firstIndex(of: "/") {
            cleaned = String(cleaned[..<slashIdx])
        }
        guard !cleaned.isEmpty else { return nil }
        var parts = URLComponents()
        parts.scheme = scheme
        let hostAndPort = cleaned.split(separator: ":", maxSplits: 1).map(String.init)
        parts.host = hostAndPort.first
        if hostAndPort.count > 1, let p = Int(hostAndPort[1]) {
            parts.port = p
        } else if scheme == "ws" {
            parts.port = 8787
        }
        parts.path = "/ws"
        parts.queryItems = [
            URLQueryItem(name: "role", value: "operator"),
            URLQueryItem(name: "code", value: code),
        ]
        return parts.url
    }

    /// Reads `pyrobot://pair?host=192.168.1.20:8787&code=A1B2C3` or `pyrobot://unoq?url=https://...`
    init?(url: URL) {
        guard url.scheme == "pyrobot",
              let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems
        else { return nil }
        if let unoq = items.first(where: { $0.name == "url" || $0.name == "unoq" })?.value, !unoq.isEmpty {
            self.init(host: unoq, code: "")
            return
        }
        guard let host = items.first(where: { $0.name == "host" })?.value, !host.isEmpty else { return nil }
        let code = items.first(where: { $0.name == "code" })?.value ?? ""
        self.init(host: host, code: code)
    }

    init(host: String, code: String = "") {
        self.host = host.trimmingCharacters(in: .whitespacesAndNewlines)
        self.code = code.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
    }

    // Saved on the phone so the app reconnects next launch.
    private static let key = "pyro.pairing"

    static func load() -> Pairing? {
        guard let data = UserDefaults.standard.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(Pairing.self, from: data)
    }

    func save() {
        if let data = try? JSONEncoder().encode(self) {
            UserDefaults.standard.set(data, forKey: Self.key)
        }
    }

    static func forget() {
        UserDefaults.standard.removeObject(forKey: key)
    }
}

/// Finds the Arduino UNO Q on ANY Wi-Fi: the robot's address changes per network
/// (192.168.68.82 is only Shreyansh's Wi-Fi), so we scan the phone's own subnet on port 7000.
nonisolated enum UnoQFinder {
    /// The phone's Wi-Fi IPv4 address, e.g. "192.168.1.23" (en0 = Wi-Fi on iPhone).
    static func phoneWiFiAddress() -> String? {
        var ifaddr: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&ifaddr) == 0, let first = ifaddr else { return nil }
        defer { freeifaddrs(ifaddr) }
        var fallback: String?
        var ptr: UnsafeMutablePointer<ifaddrs>? = first
        while let p = ptr {
            defer { ptr = p.pointee.ifa_next }
            guard let sa = p.pointee.ifa_addr, sa.pointee.sa_family == UInt8(AF_INET) else { continue }
            let name = String(cString: p.pointee.ifa_name)
            var buf = [CChar](repeating: 0, count: Int(NI_MAXHOST))
            guard getnameinfo(sa, socklen_t(sa.pointee.sa_len), &buf, socklen_t(buf.count),
                              nil, 0, NI_NUMERICHOST) == 0 else { continue }
            let ip = String(cString: buf)
            if ip.hasPrefix("127.") || ip.hasPrefix("169.254.") { continue }
            if name == "en0" { return ip }
            if fallback == nil, name.hasPrefix("en") { fallback = ip }
        }
        return fallback
    }

    /// Every address on the phone's /24 Wi-Fi subnet, as "http://a.b.c.N:7000".
    static func subnetCandidates() -> [String] {
        guard let ip = phoneWiFiAddress() else { return [] }
        let parts = ip.split(separator: ".")
        guard parts.count == 4 else { return [] }
        let prefix = parts[0...2].joined(separator: ".")
        return (1...254).map { "http://\(prefix).\($0):7000" }.filter { !$0.contains("//\(ip):") }
    }

    /// True only if `raw` answers /api/status like the UNO Q does (Macs also use port 7000 for AirPlay).
    static func isUnoQ(_ raw: String, timeout: TimeInterval) async -> Bool {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let base = URL(string: trimmed) else { return false }
        let url = base.appendingPathComponent("api/status")
        var req = URLRequest(url: url)
        req.timeoutInterval = timeout
        req.cachePolicy = .reloadIgnoringLocalCacheData
        guard let (data, resp) = try? await URLSession.shared.data(for: req),
              (resp as? HTTPURLResponse)?.statusCode == 200,
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        else { return false }
        return json["board"] != nil || json["camera_source"] != nil || json["frame_count"] != nil
    }

    /// Checks `candidates` with bounded concurrency (max 24 in flight) and returns the first real UNO Q.
    static func firstUnoQ(in candidates: [String], timeout: TimeInterval) async -> String? {
        guard !candidates.isEmpty else { return nil }
        let maxConcurrency = 24
        return await withTaskGroup(of: String?.self) { group in
            var nextIndex = 0
            let initialCount = min(maxConcurrency, candidates.count)
            while nextIndex < initialCount {
                let raw = candidates[nextIndex]
                nextIndex += 1
                group.addTask { await isUnoQ(raw, timeout: timeout) ? raw : nil }
            }
            while let result = await group.next() {
                if let hit = result {
                    group.cancelAll()
                    return hit
                }
                if !Task.isCancelled && nextIndex < candidates.count {
                    let raw = candidates[nextIndex]
                    nextIndex += 1
                    group.addTask { await isUnoQ(raw, timeout: timeout) ? raw : nil }
                }
            }
            return nil
        }
    }
}

/// Lightweight persistent WebSocket to Arduino UNO Q `/ws/control` for ~15 ms joystick driving
/// and instant E-STOP/brake, with seamless fallback to single-connection HTTP `/api/drive`.
final class UnoQControlSocket {
    nonisolated private final class Delegate: NSObject, URLSessionWebSocketDelegate, @unchecked Sendable {
        var onOpen: (@Sendable () -> Void)?
        var onClose: (@Sendable () -> Void)?

        nonisolated func urlSession(
            _ session: URLSession,
            webSocketTask: URLSessionWebSocketTask,
            didOpenWithProtocol proto: String?
        ) {
            onOpen?()
        }

        nonisolated func urlSession(
            _ session: URLSession,
            webSocketTask: URLSessionWebSocketTask,
            didCloseWith closeCode: URLSessionWebSocketTask.CloseCode,
            reason: Data?
        ) {
            onClose?()
        }

        nonisolated func urlSession(
            _ session: URLSession,
            task: URLSessionTask,
            didCompleteWithError error: Error?
        ) {
            if error != nil {
                onClose?()
            }
        }
    }

    nonisolated private let cleanup = TaskCleanupBox()
    private var session: URLSession?
    private var delegate: Delegate?
    private var task: URLSessionWebSocketTask?
    private var currentURL: URL?
    private var connectStartedAt: Date?
    private(set) var isOpen = false

    deinit {
        cleanup.cancelAll()
    }

    static func socketURL(for base: URL) -> URL? {
        guard var c = URLComponents(url: base, resolvingAgainstBaseURL: false) else { return nil }
        c.scheme = c.scheme?.lowercased() == "https" ? "wss" : "ws"
        c.path = "/ws/control"
        c.query = nil
        return c.url
    }

    func connect(to baseURL: URL) {
        guard let url = Self.socketURL(for: baseURL) else { return }
        if currentURL == url, let existingTask = task, existingTask.state == .running {
            if isOpen { return }
            if let startedAt = connectStartedAt, Date().timeIntervalSince(startedAt) <= 4.5 {
                return
            }
        }
        disconnect()
        currentURL = url
        connectStartedAt = Date()

        let del = Delegate()
        let queue = OperationQueue()
        queue.name = "com.pyrobot.unoq.control"
        queue.maxConcurrentOperationCount = 1
        let config = URLSessionConfiguration.ephemeral
        config.waitsForConnectivity = false
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        let sess = URLSession(configuration: config, delegate: del, delegateQueue: queue)
        let wsTask = sess.webSocketTask(with: url)

        del.onOpen = { [weak self, weak wsTask] in
            Task { @MainActor [weak self, weak wsTask] in
                guard let self, let wsTask, self.task === wsTask else { return }
                self.isOpen = true
                self.connectStartedAt = nil
            }
        }
        del.onClose = { [weak self, weak wsTask] in
            Task { @MainActor [weak self, weak wsTask] in
                guard let self, let wsTask, self.task === wsTask else { return }
                self.teardownCurrent()
            }
        }

        self.delegate = del
        self.session = sess
        self.task = wsTask
        cleanup.setWebSocket("connection", task: wsTask, session: sess)
        wsTask.resume()
        drainReplies(on: wsTask)
    }

    func disconnect() {
        currentURL = nil
        teardownCurrent()
    }

    private func teardownCurrent() {
        isOpen = false
        connectStartedAt = nil
        task?.cancel(with: .goingAway, reason: nil)
        task = nil
        session?.invalidateAndCancel()
        session = nil
        delegate = nil
        cleanup.setWebSocket("connection", task: nil, session: nil)
    }

    /// Sends JSON immediately over `/ws/control` if open. Returns false if unavailable so caller falls back to HTTP.
    @discardableResult
    func send(_ payload: [String: Any], onFailure: (@MainActor @Sendable () -> Void)? = nil) -> Bool {
        guard isOpen, let wsTask = task, wsTask.state == .running,
              let data = try? JSONSerialization.data(withJSONObject: payload),
              let text = String(data: data, encoding: .utf8)
        else { return false }

        wsTask.send(.string(text)) { [weak self, weak wsTask] error in
            guard error != nil else { return }
            Task { @MainActor [weak self, weak wsTask] in
                if let self, let wsTask, self.task === wsTask {
                    self.teardownCurrent()
                }
                onFailure?()
            }
        }
        return true
    }

    private func drainReplies(on wsTask: URLSessionWebSocketTask) {
        Task { [weak self] in
            while true {
                do {
                    _ = try await wsTask.receive()
                    guard self?.task === wsTask else { return }
                } catch {
                    guard let self, self.task === wsTask else { return }
                    self.teardownCurrent()
                    return
                }
            }
        }
    }
}

/// One WebSocket to the Pyro Connect server.
final class RobotSocket {
    var onMessage: ([String: Any]) -> Void = { _ in }
    var onClose: () -> Void = {}

    nonisolated private let cleanup = TaskCleanupBox()
    private var task: URLSessionWebSocketTask? {
        didSet {
            cleanup.setWebSocket("task", task: task)
        }
    }

    deinit {
        cleanup.cancelAll()
    }

    func connect(to url: URL) {
        disconnect()
        let task = URLSession.shared.webSocketTask(with: url)
        self.task = task
        task.resume()
        listen(on: task)
    }

    func disconnect() {
        task?.cancel(with: .goingAway, reason: nil)
        task = nil
    }

    func send(_ message: [String: Any]) {
        guard let task,
              let data = try? JSONSerialization.data(withJSONObject: message),
              let text = String(data: data, encoding: .utf8)
        else { return }
        task.send(.string(text)) { _ in }
    }

    private func listen(on task: URLSessionWebSocketTask) {
        Task { [weak self] in
            while true {
                do {
                    let message = try await task.receive()
                    guard self?.task === task else { return }
                    let data: Data? = switch message {
                    case .string(let text): text.data(using: .utf8)
                    case .data(let data): data
                    @unknown default: nil
                    }
                    if let data,
                       let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
                        self?.onMessage(json)
                    }
                } catch {
                    guard let self, self.task === task else { return }
                    self.task = nil
                    self.onClose()
                    return
                }
            }
        }
    }
}

// MARK: - Live camera (same system as the website's ZeroLagCamera)
//
// The UNO Q sends one JPEG per WebSocket message on /ws/camera under strict 1-credit
// latest-frame flow control. We send the "k" credit ack immediately on frame receipt so
// the next frame's network transit overlaps with off-main-thread JPEG decoding, while a
// single-slot drop-oldest decoder ensures only the latest frame renders (zero queue buildup).
// All of this runs OFF the main thread (@concurrent) so the screen never stutters.

/// A camera picture that is already decoded, ready to draw.
nonisolated struct CameraPicture: @unchecked Sendable {
    let image: CGImage
}

nonisolated enum CameraStream {
    /// http://robot:7000 -> ws://robot:7000/ws/camera, https://tunnel -> wss://tunnel/ws/camera
    static func socketURL(for base: URL) -> URL? {
        guard var c = URLComponents(url: base, resolvingAgainstBaseURL: false) else { return nil }
        c.scheme = c.scheme?.lowercased() == "https" ? "wss" : "ws"
        c.path = "/ws/camera"
        c.query = nil
        return c.url
    }

    /// Decodes the JPEG fully now (off the main thread) so drawing it later is instant.
    static func decode(_ data: Data) -> CameraPicture? {
        guard let src = CGImageSourceCreateWithData(data as CFData, nil),
              let img = CGImageSourceCreateImageAtIndex(
                src,
                0,
                [
                    kCGImageSourceShouldCacheImmediately: true,
                    kCGImageSourceShouldCache: true,
                ] as CFDictionary
              )
        else { return nil }
        return CameraPicture(image: img)
    }

    nonisolated private final class Clock: @unchecked Sendable {
        private let lock = NSLock()
        private var last = Date()
        private var frames = 0
        func tick() { lock.lock(); last = Date(); frames += 1; lock.unlock() }
        func status() -> (silentFor: TimeInterval, frames: Int) {
            lock.lock(); defer { lock.unlock() }
            return (Date().timeIntervalSince(last), frames)
        }
    }

    /// Single-slot drop-oldest off-main-thread JPEG decoder.
    /// Overwrites any unread older JPEG immediately so there is zero queue buildup
    /// and only the newest frame is decoded and rendered.
    nonisolated private final class LatestFrameDecoder: @unchecked Sendable {
        private let lock = NSLock()
        private var latestJPEG: Data?
        private var isDecoding = false
        private var finished = false
        private var decodeTask: Task<Void, Never>?
        private let onFrame: @Sendable (CameraPicture) async -> Void
        private let onDecoded: (@Sendable () -> Void)?

        init(
            onFrame: @escaping @Sendable (CameraPicture) async -> Void,
            onDecoded: (@Sendable () -> Void)? = nil
        ) {
            self.onFrame = onFrame
            self.onDecoded = onDecoded
        }

        func submit(_ jpeg: Data) {
            var shouldStart = false
            lock.lock()
            if !finished {
                latestJPEG = jpeg
                if !isDecoding {
                    isDecoding = true
                    shouldStart = true
                }
            }
            lock.unlock()

            if shouldStart {
                let task = Task.detached(priority: .userInitiated) { [weak self] in
                    await self?.drainLoop()
                }
                lock.lock()
                if finished {
                    lock.unlock()
                    task.cancel()
                } else if isDecoding {
                    decodeTask = task
                    lock.unlock()
                } else {
                    lock.unlock()
                }
            }
        }

        func finish() {
            lock.lock()
            finished = true
            latestJPEG = nil
            let task = decodeTask
            decodeTask = nil
            lock.unlock()
            task?.cancel()
        }

        private func isFinished() -> Bool {
            lock.lock()
            defer { lock.unlock() }
            return finished
        }

        private func popLatest() -> Data? {
            lock.lock()
            defer { lock.unlock() }
            if finished {
                isDecoding = false
                latestJPEG = nil
                decodeTask = nil
                return nil
            }
            if let jpeg = latestJPEG {
                latestJPEG = nil
                return jpeg
            }
            isDecoding = false
            decodeTask = nil
            return nil
        }

        private func drainLoop() async {
            while !Task.isCancelled, let jpeg = popLatest() {
                guard let picture = CameraStream.decode(jpeg) else { continue }
                if isFinished() || Task.isCancelled { return }
                onDecoded?()
                await onFrame(picture)
            }
        }
    }

    /// Streams /ws/camera until it drops. Returns true if at least one frame decoded.
    @concurrent
    static func runSocket(_ url: URL, onFrame: @escaping @Sendable (CameraPicture) async -> Void) async -> Bool {
        let task = URLSession.shared.webSocketTask(with: url)
        task.maximumMessageSize = 8 * 1024 * 1024
        task.resume()
        let clock = Clock()
        let decoder = LatestFrameDecoder(onFrame: onFrame) {
            clock.tick()
        }
        // Give up if the first frame takes > 2.5 s (tunnel blocks WebSockets) or frames stop for 3 s.
        let watchdog = Task.detached {
            while !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(250))
                let s = clock.status()
                if (s.frames == 0 && s.silentFor > 2.5) || (s.frames > 0 && s.silentFor > 3.0) {
                    task.cancel(with: .goingAway, reason: nil)
                    return
                }
            }
        }
        defer {
            watchdog.cancel()
            decoder.finish()
            task.cancel(with: .goingAway, reason: nil)
        }
        await withTaskCancellationHandler {
            while !Task.isCancelled {
                guard let message = try? await task.receive() else { break }
                guard case .data(let jpeg) = message, !jpeg.isEmpty else { continue }
                // Send "k" credit ack immediately on frame receipt to overlap next-frame transit with decode.
                task.send(.string("k")) { error in
                    if error != nil {
                        task.cancel(with: .goingAway, reason: nil)
                    }
                }
                decoder.submit(jpeg)
            }
        } onCancel: {
            decoder.finish()
            task.cancel(with: .goingAway, reason: nil)
        }
        return clock.status().frames > 0
    }

    nonisolated private final class MJPEGDelegate: NSObject, URLSessionDataDelegate, @unchecked Sendable {
        private let lock = NSLock()
        private var buffer = Data()
        private var finished = false
        private var continuation: CheckedContinuation<Void, Never>?
        private let decoder: LatestFrameDecoder
        private let soi = Data([0xFF, 0xD8])
        private let eoi = Data([0xFF, 0xD9])

        init(onFrame: @escaping @Sendable (CameraPicture) async -> Void) {
            self.decoder = LatestFrameDecoder(onFrame: onFrame)
            self.buffer.reserveCapacity(256 * 1024)
        }

        func setContinuation(_ continuation: CheckedContinuation<Void, Never>) {
            lock.lock()
            if finished {
                lock.unlock()
                continuation.resume()
            } else {
                self.continuation = continuation
                lock.unlock()
            }
        }

        func finish() {
            lock.lock()
            guard !finished else {
                lock.unlock()
                return
            }
            finished = true
            let cont = continuation
            continuation = nil
            buffer.removeAll(keepingCapacity: false)
            lock.unlock()
            decoder.finish()
            cont?.resume()
        }

        nonisolated func urlSession(
            _ session: URLSession,
            dataTask: URLSessionDataTask,
            didReceive response: URLResponse,
            completionHandler: @escaping (URLSession.ResponseDisposition) -> Void
        ) {
            if let http = response as? HTTPURLResponse, http.statusCode == 200 {
                completionHandler(.allow)
            } else {
                completionHandler(.cancel)
                finish()
            }
        }

        nonisolated func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
            var extracted: Data?
            lock.lock()
            guard !finished else {
                lock.unlock()
                return
            }
            buffer.append(data)
            // Keep only the NEWEST complete frame in the buffer; drop older ones (no lag build-up).
            if let end = buffer.range(of: eoi, options: .backwards),
               let start = buffer.range(of: soi, options: .backwards, in: buffer.startIndex..<end.lowerBound) {
                let jpeg = buffer.subdata(in: start.lowerBound..<end.upperBound)
                buffer.removeSubrange(buffer.startIndex..<end.upperBound)
                if jpeg.count > 1000 {
                    extracted = jpeg
                }
            } else if buffer.count > 2_000_000 {
                buffer.removeAll(keepingCapacity: true)
            }
            lock.unlock()

            if let jpeg = extracted {
                decoder.submit(jpeg)
            }
        }

        nonisolated func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
            finish()
        }
    }

    /// Fallback when WebSockets are blocked: stream `/api/stream.mjpg` in full OS network chunks via `URLSessionDataDelegate`.
    @concurrent
    static func runMJPEG(_ url: URL, onFrame: @escaping @Sendable (CameraPicture) async -> Void) async {
        let delegate = MJPEGDelegate(onFrame: onFrame)
        let queue = OperationQueue()
        queue.name = "com.pyrobot.mjpeg"
        queue.maxConcurrentOperationCount = 1
        let config = URLSessionConfiguration.ephemeral
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.timeoutIntervalForRequest = 10
        let session = URLSession(configuration: config, delegate: delegate, delegateQueue: queue)
        var req = URLRequest(url: url)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        req.timeoutInterval = 10
        let dataTask = session.dataTask(with: req)
        defer {
            dataTask.cancel()
            delegate.finish()
            session.invalidateAndCancel()
        }
        await withTaskCancellationHandler {
            await withCheckedContinuation { continuation in
                delegate.setContinuation(continuation)
                dataTask.resume()
            }
        } onCancel: {
            dataTask.cancel()
            delegate.finish()
            session.invalidateAndCancel()
        }
    }
}
