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
        let h = host.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: "/"))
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
        if raw.lowercased() == "http://q.local" {
            raw += ":7000"
        }
        return URL(string: raw)
    }

    var socketURL: URL? {
        guard !isUnoQDirect else { return nil }
        var cleaned = host.trimmingCharacters(in: .whitespacesAndNewlines)
        var scheme = "ws"
        if cleaned.lowercased().hasPrefix("wss://") {
            scheme = "wss"
            cleaned = String(cleaned.dropFirst(6))
        } else if cleaned.lowercased().hasPrefix("ws://") {
            cleaned = String(cleaned.dropFirst(5))
        }
        if let slash = cleaned.firstIndex(of: "/") {
            cleaned = String(cleaned[..<slash])
        }
        let hostAndPort = cleaned.split(separator: ":", maxSplits: 1).map(String.init)
        guard let hostPart = hostAndPort.first, !hostPart.isEmpty else { return nil }
        var parts = URLComponents()
        parts.scheme = scheme
        parts.host = hostPart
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

/// Decodes a JPEG frame off the main thread so SwiftUI never decompresses frames during UI interaction.
nonisolated func decodeJPEG(_ data: Data) -> CGImage? {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
    let options: [CFString: Any] = [
        kCGImageSourceShouldCacheImmediately: true,
        kCGImageSourceShouldCache: true,
    ]
    return CGImageSourceCreateImageAtIndex(source, 0, options as CFDictionary)
}

/// High-throughput, off-MainActor chunked MJPEG stream reader using `URLSessionDataDelegate`.
/// Parses `Content-Length` multipart frames (with SOI/EOI fallback), drops stale backlog frames
/// during Wi-Fi bursts, decodes JPEG off the main thread, and guarantees `onFinished` runs once.
nonisolated final class MJPEGStreamClient: NSObject, URLSessionDataDelegate, @unchecked Sendable {
    private let queue: OperationQueue = {
        let q = OperationQueue()
        q.name = "com.pyrobot.mjpeg"
        q.maxConcurrentOperationCount = 1
        q.qualityOfService = .userInitiated
        return q
    }()

    private let stateLock = NSLock()
    private var session: URLSession?
    private var dataTask: URLSessionDataTask?
    private var isStopped = false
    private var onFrame: (@Sendable (Data, CGImage) -> Void)?
    private var onFinished: (@Sendable () -> Void)?

    // Mutated exclusively on `queue` (serial OperationQueue).
    private var buffer = Data()

    private static let crlfCrlf = Data([0x0D, 0x0A, 0x0D, 0x0A])
    private static let soi = Data([0xFF, 0xD8])
    private static let eoi = Data([0xFF, 0xD9])
    private static let maxBufferBytes = 1_572_864 // 1.5 MB cap (safe for full HD frames)

    func start(
        url: URL,
        onFrame: @escaping @Sendable (Data, CGImage) -> Void,
        onFinished: @escaping @Sendable () -> Void
    ) {
        stateLock.lock()
        if isStopped {
            stateLock.unlock()
            onFinished()
            return
        }
        self.onFrame = onFrame
        self.onFinished = onFinished

        let config = URLSessionConfiguration.ephemeral
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.urlCache = nil
        config.timeoutIntervalForRequest = 12.0
        config.timeoutIntervalForResource = 0
        config.httpMaximumConnectionsPerHost = 1

        let newSession = URLSession(configuration: config, delegate: self, delegateQueue: queue)
        var req = URLRequest(url: url)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        req.timeoutInterval = 12.0
        let task = newSession.dataTask(with: req)
        self.session = newSession
        self.dataTask = task
        stateLock.unlock()

        queue.addOperation { [weak self] in
            self?.buffer.removeAll(keepingCapacity: true)
            self?.buffer.reserveCapacity(131_072)
        }
        task.resume()
    }

    func stop() {
        stateLock.lock()
        isStopped = true
        let oldTask = dataTask
        let oldSession = session
        let finish = onFinished
        dataTask = nil
        session = nil
        onFrame = nil
        onFinished = nil
        stateLock.unlock()

        oldTask?.cancel()
        oldSession?.invalidateAndCancel()
        finish?()
    }

    func urlSession(
        _ session: URLSession,
        dataTask: URLSessionDataTask,
        didReceive response: URLResponse,
        completionHandler: @escaping (URLSession.ResponseDisposition) -> Void
    ) {
        if let http = response as? HTTPURLResponse, http.statusCode != 200 {
            completionHandler(.cancel)
            return
        }
        completionHandler(.allow)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        stateLock.lock()
        let active = !isStopped && (self.dataTask === dataTask)
        let frameHandler = self.onFrame
        stateLock.unlock()
        guard active, let frameHandler else { return }

        buffer.append(data)
        if buffer.count > Self.maxBufferBytes {
            buffer = Data(buffer.suffix(65_536))
        }

        if let latest = extractLatestFrame(), let cgImage = decodeJPEG(latest) {
            frameHandler(latest, cgImage)
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        stateLock.lock()
        let finish: (@Sendable () -> Void)?
        if self.dataTask === task {
            finish = self.onFinished
            self.dataTask = nil
            self.session = nil
            self.onFrame = nil
            self.onFinished = nil
        } else {
            finish = nil
        }
        stateLock.unlock()

        session.finishTasksAndInvalidate()
        finish?()
    }

    private func extractLatestFrame() -> Data? {
        var latest: Data?

        while !buffer.isEmpty {
            // Skip any leading CRLF padding between multipart parts.
            var trimCount = 0
            while trimCount < buffer.count {
                let b = buffer[buffer.startIndex + trimCount]
                if b == 0x0D || b == 0x0A {
                    trimCount += 1
                } else {
                    break
                }
            }
            if trimCount > 0 {
                if trimCount >= buffer.count {
                    buffer.removeAll(keepingCapacity: true)
                    break
                }
                buffer = Data(buffer.dropFirst(trimCount))
            }

            // Fast path: MIME multipart headers with Content-Length (exact frame bounds, zero payload scan).
            let startsWithJPEG = buffer.count >= 2 && buffer[0] == 0xFF && buffer[1] == 0xD8
            if !startsWithJPEG {
                let headerLimit = min(buffer.count, 512)
                if let headerEnd = buffer.range(of: Self.crlfCrlf, in: 0..<headerLimit) {
                    let headerData = buffer[0..<headerEnd.lowerBound]
                    if let contentLength = parseContentLength(in: headerData) {
                        let bodyStart = headerEnd.upperBound
                        let bodyEnd = bodyStart + contentLength
                        if buffer.count < bodyEnd {
                            break // Wait for remaining bytes of this frame.
                        }
                        let frame = Data(buffer[bodyStart..<bodyEnd])
                        if bodyEnd >= buffer.count {
                            buffer.removeAll(keepingCapacity: true)
                        } else {
                            buffer = Data(buffer[bodyEnd...])
                        }
                        if frame.count > 500 && frame[0] == 0xFF && frame[1] == 0xD8 {
                            latest = frame
                        }
                        continue
                    } else {
                        // Header without Content-Length: drop header and fall through to SOI/EOI scan.
                        buffer = Data(buffer[headerEnd.upperBound...])
                    }
                } else if buffer.count < 512 && buffer.range(of: Self.soi) == nil {
                    break // Incomplete MIME header; wait for next chunk.
                }
            }

            // Fallback path: SOI (FF D8) .. EOI (FF D9) framing.
            guard let soiRange = buffer.range(of: Self.soi) else {
                if buffer.last == 0xFF {
                    buffer = Data([0xFF])
                } else if buffer.count > 512 {
                    buffer.removeAll(keepingCapacity: true)
                }
                break
            }
            if soiRange.lowerBound > buffer.startIndex {
                buffer = Data(buffer[soiRange.lowerBound...])
            }
            guard buffer.count >= 4 else { break }
            guard let eoiRange = buffer.range(of: Self.eoi, in: 2..<buffer.count) else {
                break // Incomplete JPEG; wait for next chunk.
            }
            let frame = Data(buffer[0..<eoiRange.upperBound])
            if eoiRange.upperBound >= buffer.count {
                buffer.removeAll(keepingCapacity: true)
            } else {
                buffer = Data(buffer[eoiRange.upperBound...])
            }
            if frame.count > 500 {
                latest = frame
            }
        }

        return latest
    }

    private func parseContentLength(in header: Data) -> Int? {
        guard let text = String(data: header, encoding: .ascii) ?? String(data: header, encoding: .utf8) else {
            return nil
        }
        for line in text.split(whereSeparator: \.isNewline) {
            if line.lowercased().hasPrefix("content-length:") {
                let raw = line.dropFirst("content-length:".count).trimmingCharacters(in: .whitespaces)
                if let length = Int(raw), length >= 100, length <= Self.maxBufferBytes {
                    return length
                }
            }
        }
        return nil
    }
}

/// One WebSocket to the Pyro Connect server.
final class RobotSocket {
    var onMessage: ([String: Any]) -> Void = { _ in }
    var onClose: () -> Void = {}

    private var task: URLSessionWebSocketTask?
    private var listenTask: Task<Void, Never>?

    func connect(to url: URL) {
        disconnect()
        let task = URLSession.shared.webSocketTask(with: url)
        self.task = task
        task.resume()
        listen(on: task)
    }

    func disconnect() {
        listenTask?.cancel()
        listenTask = nil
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
        listenTask = Task { [weak self] in
            while !Task.isCancelled {
                do {
                    let message = try await task.receive()
                    guard !Task.isCancelled, self?.task === task else { return }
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
                    guard !Task.isCancelled, let self, self.task === task else { return }
                    self.task = nil
                    self.listenTask = nil
                    self.onClose()
                    return
                }
            }
        }
    }
}
