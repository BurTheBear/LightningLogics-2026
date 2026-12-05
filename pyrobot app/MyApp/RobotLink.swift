import Foundation
import CoreGraphics
import ImageIO

// How the app talks to PyroBot. Full spec: root AGENTS.md §5 and HARDWARE (VIVAN)/ROBOT-LINK.md.
//
//   iPhone app ──WebSocket──► Pyro Connect server ──WebSocket──► rover (UNO Q) ──serial──► motors / arm
//   (operator)                (team laptop, :8787)               (uno_q_client.py)
//
// The app connects as an *operator*:  ws://<laptop-ip>:8787/ws?role=operator&code=<PAIRING CODE>
// It sends   { "type": "command", "cmd": "drive" | "stop" | "estop" | "clear_estop" | "deploy_blanket" | ... }
// It gets    hello / status / telemetry / alert / camera_frame / confirm_token / command_ack

/// Where the server or Arduino UNO Q is, and optional 6-character pairing code for Pyro Connect.
struct Pairing: Codable, Equatable {
    var host: String   // "192.168.1.20:8787" (Pyro Connect) OR "q.local:7000" / "https://...trycloudflare.com" (Direct UNO Q)
    var code: String   // "A1B2C3" (optional when connecting directly to Arduino UNO Q)

    /// True when connecting directly to the Arduino UNO Q HTTP/HTTPS API (no laptop server needed).
    var isUnoQDirect: Bool {
        let h = host.lowercased()
        return code.isEmpty
            || h.hasPrefix("http://")
            || h.hasPrefix("https://")
            || h.hasSuffix(":7000")
            || h.contains(".trycloudflare.com")
            || h.contains(".lhr.life")
            || h.contains(".serveousercontent.com")
            || h.contains("q.local")
    }

    /// Normalized base URL for direct Arduino UNO Q HTTP/HTTPS mode.
    var unoQBaseURL: URL? {
        var raw = host.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !raw.isEmpty else { return nil }
        if !raw.lowercased().hasPrefix("http://") && !raw.lowercased().hasPrefix("https://") {
            raw = "http://\(raw)"
        }
        while raw.hasSuffix("/") { raw.removeLast() }
        return URL(string: raw)
    }

    var socketURL: URL? {
        guard !isUnoQDirect else { return nil }
        var parts = URLComponents()
        parts.scheme = "ws"
        let hostAndPort = host.split(separator: ":", maxSplits: 1).map(String.init)
        parts.host = hostAndPort.first
        parts.port = hostAndPort.count > 1 ? Int(hostAndPort[1]) : 8787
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
        self.host = host.trimmingCharacters(in: .whitespaces)
        self.code = code.trimmingCharacters(in: .whitespaces).uppercased()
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
enum UnoQFinder {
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
        guard let url = URL(string: "\(raw)/api/status") else { return false }
        var req = URLRequest(url: url)
        req.timeoutInterval = timeout
        req.cachePolicy = .reloadIgnoringLocalCacheData
        guard let (data, resp) = try? await URLSession.shared.data(for: req),
              (resp as? HTTPURLResponse)?.statusCode == 200,
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        else { return false }
        return json["board"] != nil || json["camera_source"] != nil || json["frame_count"] != nil
    }

    /// Checks all `candidates` at once and returns the first real UNO Q.
    static func firstUnoQ(in candidates: [String], timeout: TimeInterval) async -> String? {
        await withTaskGroup(of: String?.self) { group in
            for raw in candidates {
                group.addTask { await isUnoQ(raw, timeout: timeout) ? raw : nil }
            }
            for await result in group {
                if let hit = result {
                    group.cancelAll()
                    return hit
                }
            }
            return nil
        }
    }
}

/// One WebSocket to the Pyro Connect server.
final class RobotSocket {
    var onMessage: ([String: Any]) -> Void = { _ in }
    var onClose: () -> Void = {}

    private var task: URLSessionWebSocketTask?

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
// The UNO Q sends one JPEG per WebSocket message on /ws/camera. After we show a frame we
// send "n" back, so at most 2 frames are ever on the way: no backlog, no growing delay.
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
                src, 0, [kCGImageSourceShouldCacheImmediately: true] as CFDictionary)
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

    /// Streams /ws/camera until it drops. Returns true if at least one frame arrived.
    @concurrent
    static func runSocket(_ url: URL, onFrame: @escaping @Sendable (CameraPicture) async -> Void) async -> Bool {
        let task = URLSession.shared.webSocketTask(with: url)
        task.maximumMessageSize = 8 * 1024 * 1024
        task.resume()
        let clock = Clock()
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
            task.cancel(with: .goingAway, reason: nil)
        }
        await withTaskCancellationHandler {
            while !Task.isCancelled {
                guard let message = try? await task.receive() else { break }
                guard case .data(let jpeg) = message else { continue }
                if let picture = decode(jpeg) {
                    clock.tick()
                    await onFrame(picture)
                }
                // "Ready for the next one" (credit back to the robot, like the website).
                try? await task.send(.string("n"))
            }
        } onCancel: {
            task.cancel(with: .goingAway, reason: nil)
        }
        return clock.status().frames > 0
    }

    /// Fallback when WebSockets are blocked: read /api/stream.mjpg in big chunks (not byte by byte).
    @concurrent
    static func runMJPEG(_ url: URL, onFrame: @escaping @Sendable (CameraPicture) async -> Void) async {
        var req = URLRequest(url: url)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        req.timeoutInterval = 10
        guard let (bytes, resp) = try? await URLSession.shared.bytes(for: req),
              (resp as? HTTPURLResponse)?.statusCode == 200 else { return }
        var buffer = Data()
        buffer.reserveCapacity(256 * 1024)
        var chunk = [UInt8]()
        chunk.reserveCapacity(16 * 1024)
        let soi = Data([0xFF, 0xD8]), eoi = Data([0xFF, 0xD9])
        do {
            for try await byte in bytes {
                chunk.append(byte)
                if chunk.count < 16 * 1024 && !(byte == 0xD9 && chunk.count >= 2 && chunk[chunk.count - 2] == 0xFF) {
                    continue
                }
                buffer.append(contentsOf: chunk)
                chunk.removeAll(keepingCapacity: true)
                // Keep only the NEWEST complete frame in the buffer; drop older ones (no lag build-up).
                guard let end = buffer.range(of: eoi, options: .backwards),
                      let start = buffer.range(of: soi, options: .backwards, in: buffer.startIndex..<end.lowerBound)
                else {
                    if buffer.count > 2_000_000 { buffer.removeAll(keepingCapacity: true) }
                    continue
                }
                let jpeg = buffer.subdata(in: start.lowerBound..<end.upperBound)
                buffer.removeSubrange(buffer.startIndex..<end.upperBound)
                if Task.isCancelled { return }
                if jpeg.count > 1000, let picture = decode(jpeg) {
                    await onFrame(picture)
                }
            }
        } catch {}
    }
}
