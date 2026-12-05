import Foundation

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
