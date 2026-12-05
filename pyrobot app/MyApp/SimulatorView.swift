import CoreGraphics
import Foundation
import SwiftUI
import UIKit
import UniformTypeIdentifiers
import WebKit

// MARK: - Simulator Mode & Source

/// Interactive simulator modes bridged to the embedded PyroBot physics lab via `postMessage`.
enum PyroSimMode: String, CaseIterable, Identifiable, Equatable {
    case fireSweep
    case kit3D
    case physicsLab
    case hardware

    var id: String { rawValue }

    var label: String {
        switch self {
        case .fireSweep: return "Fire Sweep"
        case .kit3D: return "3D Kit"
        case .physicsLab: return "Physics Lab"
        case .hardware: return "Hardware"
        }
    }

    var systemImage: String {
        switch self {
        case .fireSweep: return "flame.fill"
        case .kit3D: return "cube.fill"
        case .physicsLab: return "atom"
        case .hardware: return "cpu.fill"
        }
    }

    var tab: String {
        switch self {
        case .fireSweep: return "prove"
        case .kit3D: return "home"
        case .physicsLab: return "lab"
        case .hardware: return "schematic"
        }
    }

    var simMode: String? {
        switch self {
        case .fireSweep: return "sweep"
        case .kit3D, .physicsLab, .hardware: return nil
        }
    }

    static func match(tab: String, simMode: String?) -> PyroSimMode? {
        switch tab {
        case "prove":
            return (simMode == nil || simMode == "sweep") ? .fireSweep : nil
        case "home":
            return .kit3D
        case "lab":
            return .physicsLab
        case "schematic":
            return .hardware
        default:
            return nil
        }
    }
}

/// Asset origin for the embedded physics simulator: bundled offline dist or live Cloudflare Pages.
enum PyroSimSource: String, CaseIterable, Identifiable, Equatable {
    case bundled
    case liveWeb

    var id: String { rawValue }

    var label: String {
        switch self {
        case .bundled: return "Offline Bundle"
        case .liveWeb: return "Live Web"
        }
    }

    var shortLabel: String {
        switch self {
        case .bundled: return "Offline"
        case .liveWeb: return "Live"
        }
    }

    var systemImage: String {
        switch self {
        case .bundled: return "internaldrive.fill"
        case .liveWeb: return "globe"
        }
    }

    func url(for mode: PyroSimMode) -> URL {
        var components = URLComponents()
        switch self {
        case .bundled:
            components.scheme = PyroSimBundle.scheme
            components.host = PyroSimBundle.host
            components.path = "/index.html"
        case .liveWeb:
            components.scheme = "https"
            components.host = "pyrobot.pages.dev"
            components.path = "/simulator/index.html"
        }

        var items: [URLQueryItem] = [
            URLQueryItem(name: "tab", value: mode.tab),
        ]
        if let simMode = mode.simMode {
            items.append(URLQueryItem(name: "simMode", value: simMode))
        }
        items.append(contentsOf: [
            URLQueryItem(name: "embed", value: "1"),
            URLQueryItem(name: "compact", value: "1"),
            URLQueryItem(name: "ios", value: "1"),
        ])
        components.queryItems = items

        guard let resolved = components.url else {
            return URL(string: "https://pyrobot.pages.dev/simulator/index.html?tab=prove&embed=1&compact=1&ios=1")!
        }
        return resolved
    }
}

// MARK: - Offline Bundle Locator & Custom WKURLSchemeHandler

/// Locates the prebuilt Vite + Three.js + STL + Rapier WASM bundle inside `SimulatorDist/`.
enum PyroSimBundle {
    static let scheme = "pyrosim"
    static let host = "app"
    static let subdirectory = "SimulatorDist"

    static var rootURL: URL? {
        if let indexURL = Bundle.main.url(
            forResource: "index",
            withExtension: "html",
            subdirectory: subdirectory
        ) {
            return indexURL.deletingLastPathComponent().standardizedFileURL
        }
        if let resourceURL = Bundle.main.resourceURL {
            let fallback = resourceURL
                .appendingPathComponent(subdirectory, isDirectory: true)
                .standardizedFileURL
            let indexFile = fallback.appendingPathComponent("index.html", isDirectory: false)
            if FileManager.default.fileExists(atPath: indexFile.path) {
                return fallback
            }
        }
        return nil
    }

    static var isAvailable: Bool {
        rootURL != nil
    }
}

/// Serves offline `pyrosim://app/...` ES modules, Web Workers, WASM, STL meshes, and renders directly from `Bundle.main`.
final class PyroSimSchemeHandler: NSObject, WKURLSchemeHandler {
    private let rootDirectory: URL?

    init(rootDirectory: URL? = PyroSimBundle.rootURL) {
        self.rootDirectory = rootDirectory?.standardizedFileURL
        super.init()
    }

    func webView(_ webView: WKWebView, start urlSchemeTask: any WKURLSchemeTask) {
        guard let requestURL = urlSchemeTask.request.url else {
            urlSchemeTask.didFailWithError(
                NSError(domain: NSURLErrorDomain, code: NSURLErrorBadURL, userInfo: nil)
            )
            return
        }

        let method = urlSchemeTask.request.httpMethod?.uppercased() ?? "GET"
        if method == "OPTIONS" {
            respond(
                task: urlSchemeTask,
                url: requestURL,
                statusCode: 204,
                mimeType: "text/plain; charset=utf-8",
                data: Data(),
                includeBody: false
            )
            return
        }

        guard let root = (rootDirectory ?? PyroSimBundle.rootURL)?.standardizedFileURL else {
            respond(
                task: urlSchemeTask,
                url: requestURL,
                statusCode: 404,
                mimeType: "text/plain; charset=utf-8",
                data: Data("SimulatorDist bundle not found".utf8),
                includeBody: method != "HEAD"
            )
            return
        }

        guard let fileURL = resolveBundleFile(for: requestURL, inside: root) else {
            respond(
                task: urlSchemeTask,
                url: requestURL,
                statusCode: 404,
                mimeType: "text/plain; charset=utf-8",
                data: Data("Asset not found".utf8),
                includeBody: method != "HEAD"
            )
            return
        }

        do {
            let data = try Data(contentsOf: fileURL, options: .mappedIfSafe)
            let mime = Self.mimeType(forExtension: fileURL.pathExtension)
            respond(
                task: urlSchemeTask,
                url: requestURL,
                statusCode: 200,
                mimeType: mime,
                data: data,
                includeBody: method != "HEAD"
            )
        } catch {
            urlSchemeTask.didFailWithError(error)
        }
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: any WKURLSchemeTask) {
        // Local bundle responses finish synchronously on MainActor before stop can interleave.
    }

    private func resolveBundleFile(for requestURL: URL, inside root: URL) -> URL? {
        let rootPath = root.standardizedFileURL.path
        let rootPrefix = rootPath.hasSuffix("/") ? rootPath : rootPath + "/"

        var relativePath = requestURL.path
        while relativePath.hasPrefix("/") {
            relativePath.removeFirst()
        }
        if relativePath.isEmpty {
            relativePath = "index.html"
        }

        if let direct = safeExistingFile(relativePath: relativePath, root: root, rootPrefix: rootPrefix) {
            return direct
        }

        // Support Vite bundles built with `/simulator/` base prefix as well as relative `./` base.
        if relativePath.hasPrefix("simulator/") {
            let stripped = String(relativePath.dropFirst("simulator/".count))
            let target = stripped.isEmpty ? "index.html" : stripped
            if let unprefixed = safeExistingFile(relativePath: target, root: root, rootPrefix: rootPrefix) {
                return unprefixed
            }
        }

        // SPA clean-path fallback when no file extension is present.
        if (relativePath as NSString).pathExtension.isEmpty {
            return safeExistingFile(relativePath: "index.html", root: root, rootPrefix: rootPrefix)
        }

        return nil
    }

    private func safeExistingFile(relativePath: String, root: URL, rootPrefix: String) -> URL? {
        var candidate = root
            .appendingPathComponent(relativePath, isDirectory: false)
            .standardizedFileURL

        guard candidate.path.hasPrefix(rootPrefix) else { return nil }

        var isDirectory: ObjCBool = false
        if FileManager.default.fileExists(atPath: candidate.path, isDirectory: &isDirectory) {
            if isDirectory.boolValue {
                candidate = candidate
                    .appendingPathComponent("index.html", isDirectory: false)
                    .standardizedFileURL
                guard candidate.path.hasPrefix(rootPrefix) else { return nil }
                var indexIsDir: ObjCBool = false
                guard FileManager.default.fileExists(atPath: candidate.path, isDirectory: &indexIsDir),
                      !indexIsDir.boolValue
                else {
                    return nil
                }
            }
            return candidate
        }
        return nil
    }

    private func respond(
        task: any WKURLSchemeTask,
        url: URL,
        statusCode: Int,
        mimeType: String,
        data: Data,
        includeBody: Bool
    ) {
        let headers: [String: String] = [
            "Content-Type": mimeType,
            "Content-Length": "\(data.count)",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
            "Access-Control-Allow-Headers": "*",
            "Cache-Control": "no-cache",
        ]
        guard let response = HTTPURLResponse(
            url: url,
            statusCode: statusCode,
            httpVersion: "HTTP/1.1",
            headerFields: headers
        ) else {
            task.didFailWithError(
                NSError(domain: NSURLErrorDomain, code: NSURLErrorCannotParseResponse, userInfo: nil)
            )
            return
        }
        task.didReceive(response)
        if includeBody, !data.isEmpty {
            task.didReceive(data)
        }
        task.didFinish()
    }

    private static func mimeType(forExtension ext: String) -> String {
        switch ext.lowercased() {
        case "html", "htm": return "text/html; charset=utf-8"
        case "js", "mjs", "cjs": return "application/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json", "map": return "application/json; charset=utf-8"
        case "wasm": return "application/wasm"
        case "stl": return "application/octet-stream"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "webp": return "image/webp"
        case "svg": return "image/svg+xml"
        case "woff2": return "font/woff2"
        case "woff": return "font/woff"
        case "ttf": return "font/ttf"
        default:
            if !ext.isEmpty, let preferred = UTType(filenameExtension: ext)?.preferredMIMEType {
                return preferred
            }
            return "application/octet-stream"
        }
    }
}

// MARK: - Native Liquid Glass Physics Simulator Screen

/// Native SwiftUI host for the PyroBot Physics Simulator (`SimulatorDist/` offline bundle + live web fallback)
/// with Apple Liquid Glass chrome, instant `postMessage` mode switching, and strict `<= 70%` CPU/GPU pausing.
struct SimulatorView: View {
    var isActive: Bool = true

    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.openURL) private var openURL

    @State private var isTabActive: Bool = false
    @State private var hasActivatedOnce: Bool = false
    @State private var userPaused: Bool = false
    @State private var selectedMode: PyroSimMode = .fireSweep
    @State private var source: PyroSimSource = PyroSimBundle.isAvailable ? .bundled : .liveWeb
    @State private var reloadToken: Int = 0
    @State private var isReady: Bool = false
    @State private var loadError: String? = nil

    @Namespace private var modePill

    private var isBundleAvailable: Bool { PyroSimBundle.isAvailable }
    private var isPaused: Bool { userPaused || !isTabActive || scenePhase != .active }

    var body: some View {
        VStack(spacing: 0) {
            headerBar
            Rectangle()
                .fill(Color.line)
                .frame(height: 1)
            simulatorStage
        }
        .background(Color.night.ignoresSafeArea())
        .onAppear {
            isTabActive = isActive
            if isActive {
                hasActivatedOnce = true
            }
        }
        .onDisappear {
            isTabActive = false
        }
        .onChange(of: isActive) { _, active in
            isTabActive = active
            if active {
                hasActivatedOnce = true
            }
        }
        .sensoryFeedback(.selection, trigger: selectedMode)
        .sensoryFeedback(.impact(weight: .light), trigger: userPaused)
    }

    // MARK: Liquid Glass Header Bar

    private var headerBar: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 3) {
                    Text("Physics Simulator")
                        .font(.title3.weight(.bold))
                        .foregroundStyle(Color.ink)
                        .lineLimit(1)
                        .minimumScaleFactor(0.85)
                    thermalStatusCapsule
                }

                Spacer(minLength: 6)

                if isBundleAvailable {
                    sourceToggleMenu
                }

                Button {
                    userPaused.toggle()
                } label: {
                    Image(systemName: isPaused ? "play.fill" : "pause.fill")
                        .font(.system(size: 13, weight: .bold))
                        .foregroundStyle(isPaused ? Color.pyroOrange : Color.ink)
                        .frame(width: 36, height: 36)
                        .contentShape(.circle)
                }
                .buttonStyle(.plain)
                .glassEffect(.regular.interactive(), in: .circle)
                .accessibilityLabel(isPaused ? "Resume simulator" : "Pause simulator")

                Button {
                    triggerReload()
                } label: {
                    Image(systemName: "arrow.clockwise")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(Color.ink)
                        .frame(width: 36, height: 36)
                        .contentShape(.circle)
                }
                .buttonStyle(.plain)
                .glassEffect(.regular.interactive(), in: .circle)
                .accessibilityLabel("Reload simulator")
            }

            modePillBar
        }
        .padding(.horizontal, 16)
        .padding(.top, 8)
        .padding(.bottom, 10)
        .background(Color.night)
    }

    private var thermalStatusCapsule: some View {
        let activeColor: Color = isPaused ? .ink3 : .okGreen
        let statusLabel = isPaused ? "Paused" : "Active"
        return HStack(spacing: 5) {
            Circle()
                .fill(activeColor)
                .frame(width: 6, height: 6)
                .shadow(color: isPaused ? .clear : activeColor.opacity(0.8), radius: 3)
            Text("\(statusLabel) · ≤ 70% CPU")
                .font(.system(size: 10, weight: .bold, design: .monospaced))
                .foregroundStyle(isPaused ? Color.ink3 : Color.okGreen)
            if !isBundleAvailable {
                Text("· Web")
                    .font(.system(size: 10, weight: .semibold, design: .monospaced))
                    .foregroundStyle(Color.ink3)
            }
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 3)
        .glassEffect(.clear, in: .capsule)
        .overlay(
            Capsule().strokeBorder(
                (isPaused ? Color.white.opacity(0.12) : Color.okGreen.opacity(0.32)),
                lineWidth: 0.75
            )
        )
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Simulator \(statusLabel), capped at 70 percent CPU")
    }

    private var sourceToggleMenu: some View {
        Menu {
            ForEach(PyroSimSource.allCases) { option in
                Button {
                    guard option != source else { return }
                    source = option
                    isReady = false
                    loadError = nil
                } label: {
                    Label(
                        option.label,
                        systemImage: option == source ? "checkmark" : option.systemImage
                    )
                }
            }
        } label: {
            HStack(spacing: 5) {
                Image(systemName: source.systemImage)
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundStyle(source == .bundled ? Color.pyroBlue : Color.pyroOrange)
                Text(source.shortLabel)
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(Color.ink)
                Image(systemName: "chevron.up.chevron.down")
                    .font(.system(size: 9, weight: .bold))
                    .foregroundStyle(Color.ink3)
            }
            .padding(.horizontal, 10)
            .frame(height: 36)
            .contentShape(.capsule)
        }
        .buttonStyle(.plain)
        .glassEffect(.regular.interactive(), in: .capsule)
        .accessibilityLabel("Simulator source: \(source.label)")
    }

    private var modePillBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 4) {
                ForEach(PyroSimMode.allCases) { mode in
                    let selected = mode == selectedMode
                    Button {
                        withAnimation(.spring(duration: 0.28, bounce: 0.2)) {
                            selectedMode = mode
                        }
                    } label: {
                        HStack(spacing: 6) {
                            Image(systemName: mode.systemImage)
                                .font(.system(size: 11, weight: .semibold))
                            Text(mode.label)
                                .font(.caption.weight(selected ? .bold : .semibold))
                        }
                        .foregroundStyle(selected ? Color.night : Color.ink2)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 7)
                        .background {
                            if selected {
                                Capsule()
                                    .fill(Color.ink)
                                    .matchedGeometryEffect(id: "simModePill", in: modePill)
                            }
                        }
                        .contentShape(.capsule)
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(selected ? .isSelected : [])
                }
            }
            .padding(4)
            .glassEffect(.regular, in: .capsule)
            .overlay(Capsule().strokeBorder(Color.white.opacity(0.10), lineWidth: 0.75))
        }
    }

    // MARK: Simulator WebView Stage & Overlays

    private var simulatorStage: some View {
        ZStack {
            Color.night

            if hasActivatedOnce {
                PyroSimWebView(
                    source: source,
                    mode: selectedMode,
                    isPaused: isPaused,
                    reloadToken: reloadToken,
                    onReady: {
                        withAnimation(.easeOut(duration: 0.25)) {
                            isReady = true
                            loadError = nil
                        }
                    },
                    onError: { message in
                        withAnimation(.easeOut(duration: 0.2)) {
                            loadError = message
                            isReady = false
                        }
                    },
                    onModeSync: { syncedMode in
                        if syncedMode != selectedMode {
                            withAnimation(.spring(duration: 0.25, bounce: 0.15)) {
                                selectedMode = syncedMode
                            }
                        }
                    },
                    onExternalURL: { url in
                        openURL(url)
                    }
                )
            }

            if !isReady && loadError == nil {
                loadingShimmerOverlay
                    .transition(.opacity)
            }

            if let errorMessage = loadError {
                errorOverlay(message: errorMessage)
                    .transition(.opacity)
            }

            if isReady && userPaused && loadError == nil {
                pausedBanner
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
                    .padding(.horizontal, 20)
                    .padding(.bottom, 18)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .animation(.easeOut(duration: 0.22), value: isReady)
        .animation(.spring(duration: 0.3, bounce: 0.2), value: userPaused)
    }

    private var loadingShimmerOverlay: some View {
        ZStack {
            Color.night
            RadialGradient(
                colors: [
                    Color.pyroBlue.opacity(0.16),
                    Color.emberDeep.opacity(0.18),
                    Color.night,
                ],
                center: .init(x: 0.5, y: 0.42),
                startRadius: 16,
                endRadius: 280
            )

            VStack(spacing: 18) {
                Image(systemName: "cube.transparent.fill")
                    .font(.system(size: 40, weight: .semibold))
                    .foregroundStyle(LinearGradient.flame)
                    .frame(width: 74, height: 74)
                    .glassEffect(.regular.tint(Color.pyroBlue.opacity(0.18)), in: .rect(cornerRadius: 24))

                VStack(spacing: 6) {
                    Text("Loading PyroBot Physics Lab")
                        .font(.headline)
                        .foregroundStyle(Color.ink)
                    Text(source == .bundled
                         ? "Booting offline CAD meshes & Rapier 3D…"
                         : "Connecting to pyrobot.pages.dev…")
                        .font(.caption)
                        .foregroundStyle(Color.ink2)
                }

                VStack(spacing: 10) {
                    SkeletonBlock(height: 110, radius: 16)
                    HStack(spacing: 10) {
                        SkeletonBlock(height: 52, radius: 12)
                        SkeletonBlock(height: 52, radius: 12)
                    }
                }
                .padding(14)
                .background(Color.panel.opacity(0.9), in: RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: Radius.card, style: .continuous)
                        .strokeBorder(Color.line, lineWidth: 1)
                )
                .shimmer()
                .frame(maxWidth: 320)
            }
            .padding(24)
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Loading PyroBot Physics Simulator")
    }

    private func errorOverlay(message: String) -> some View {
        ZStack {
            Color.night.opacity(0.96)
            VStack(spacing: 16) {
                Image(systemName: "wifi.exclamationmark")
                    .font(.system(size: 34, weight: .semibold))
                    .foregroundStyle(Color.pyroOrange)
                    .frame(width: 68, height: 68)
                    .glassEffect(.regular.tint(Color.pyroOrange.opacity(0.2)), in: .circle)

                VStack(spacing: 6) {
                    Text("Simulator couldn't load")
                        .font(.headline)
                        .foregroundStyle(Color.ink)
                    Text(message)
                        .font(.caption)
                        .foregroundStyle(Color.ink2)
                        .multilineTextAlignment(.center)
                        .lineLimit(3)
                }

                HStack(spacing: 10) {
                    Button {
                        triggerReload()
                    } label: {
                        Label("Retry", systemImage: "arrow.clockwise")
                    }
                    .buttonStyle(.pyro(.brand, fullWidth: false))

                    if source == .liveWeb && isBundleAvailable {
                        Button {
                            source = .bundled
                            isReady = false
                            loadError = nil
                        } label: {
                            Label("Use Offline", systemImage: "internaldrive.fill")
                        }
                        .buttonStyle(.pyro(.quiet, fullWidth: false))
                    } else if source == .bundled {
                        Button {
                            source = .liveWeb
                            isReady = false
                            loadError = nil
                        } label: {
                            Label("Try Live Web", systemImage: "globe")
                        }
                        .buttonStyle(.pyro(.quiet, fullWidth: false))
                    }
                }
            }
            .padding(24)
            .background(Color.panel, in: RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: Radius.card, style: .continuous)
                    .strokeBorder(Color.line, lineWidth: 1)
            )
            .padding(.horizontal, 24)
        }
    }

    private var pausedBanner: some View {
        HStack(spacing: 12) {
            Circle()
                .fill(Color.pyroOrange)
                .frame(width: 8, height: 8)
            Text("Physics paused · 0% GPU/CPU")
                .font(.caption.weight(.semibold))
                .foregroundStyle(Color.ink)
            Spacer(minLength: 8)
            Button {
                userPaused = false
            } label: {
                Text("Resume")
                    .font(.caption.weight(.bold))
                    .foregroundStyle(Color.night)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 6)
                    .background(Color.okGreen, in: .capsule)
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .glassEffect(.regular, in: .capsule)
        .overlay(Capsule().strokeBorder(Color.white.opacity(0.14), lineWidth: 0.75))
    }

    private func triggerReload() {
        loadError = nil
        isReady = false
        reloadToken += 1
    }
}

// MARK: - WKWebView UIViewRepresentable & Retain-Safe Script Bridge

/// Weak proxy so `WKUserContentController` never creates a retain cycle with `Coordinator`.
private final class WeakScriptMessageHandler: NSObject, WKScriptMessageHandler {
    weak var target: (any WKScriptMessageHandler)?

    init(target: any WKScriptMessageHandler) {
        self.target = target
        super.init()
    }

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

private struct PyroSimWebView: UIViewRepresentable {
    static let messageHandlerName = "pyroSim"

    var source: PyroSimSource
    var mode: PyroSimMode
    var isPaused: Bool
    var reloadToken: Int
    var onReady: () -> Void
    var onError: (String) -> Void
    var onModeSync: (PyroSimMode) -> Void
    var onExternalURL: (URL) -> Void

    private static let nightUIColor = UIColor(
        red: 2.0 / 255.0,
        green: 7.0 / 255.0,
        blue: 10.0 / 255.0,
        alpha: 1.0
    )

    /// Relays `window.postMessage({ type: 'pyro-sim:ready' })` into the native `pyroSim` message handler
    /// so both `webkit.messageHandlers.pyroSim` and iframe-style `window.parent.postMessage` work seamlessly.
    private static let readyRelayScript = """
    (function() {
      if (window.__pyroSimIOSRelayInstalled) return;
      window.__pyroSimIOSRelayInstalled = true;
      window.addEventListener('message', function(event) {
        try {
          var data = event && event.data;
          if (!data || typeof data !== 'object') return;
          if (data.type === 'pyro-sim:ready') {
            var handler = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.pyroSim;
            if (handler && typeof handler.postMessage === 'function') {
              handler.postMessage(data);
            }
          }
        } catch (_) {}
      });
    })();
    """

    func makeCoordinator() -> Coordinator {
        Coordinator(
            onReady: onReady,
            onError: onError,
            onModeSync: onModeSync,
            onExternalURL: onExternalURL
        )
    }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        configuration.setURLSchemeHandler(PyroSimSchemeHandler(), forURLScheme: PyroSimBundle.scheme)

        let controller = configuration.userContentController
        controller.add(WeakScriptMessageHandler(target: context.coordinator), name: Self.messageHandlerName)
        controller.addUserScript(
            WKUserScript(
                source: Self.readyRelayScript,
                injectionTime: .atDocumentStart,
                forMainFrameOnly: true
            )
        )

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = context.coordinator
        webView.isOpaque = false
        webView.backgroundColor = Self.nightUIColor
        webView.scrollView.backgroundColor = Self.nightUIColor
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.allowsBackForwardNavigationGestures = false
        #if DEBUG
        webView.isInspectable = true
        #endif

        context.coordinator.loadedSource = source
        context.coordinator.loadedReloadToken = reloadToken
        context.coordinator.lastSentMode = mode
        context.coordinator.lastSentPaused = isPaused

        loadCurrentURL(in: webView, ignoreCache: source == .bundled)
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        let coordinator = context.coordinator
        coordinator.onReady = onReady
        coordinator.onError = onError
        coordinator.onModeSync = onModeSync
        coordinator.onExternalURL = onExternalURL

        let sourceChanged = coordinator.loadedSource != source
        let reloadRequested = coordinator.loadedReloadToken != reloadToken
        if sourceChanged || reloadRequested {
            coordinator.cancelReadyFallback()
            coordinator.loadedSource = source
            coordinator.loadedReloadToken = reloadToken
            coordinator.lastSentMode = mode
            coordinator.lastSentPaused = isPaused
            coordinator.needsReloadOnResume = false
            loadCurrentURL(in: webView, ignoreCache: source == .bundled || reloadRequested)
            return
        }

        if coordinator.needsReloadOnResume && !isPaused {
            coordinator.cancelReadyFallback()
            coordinator.needsReloadOnResume = false
            coordinator.lastSentMode = mode
            coordinator.lastSentPaused = false
            webView.reload()
            return
        }

        if coordinator.lastSentMode != mode {
            coordinator.lastSentMode = mode
            coordinator.postMode(mode, to: webView)
        }

        if coordinator.lastSentPaused != isPaused {
            coordinator.lastSentPaused = isPaused
            coordinator.postPause(isPaused, to: webView)
        }
    }

    static func dismantleUIView(_ webView: WKWebView, coordinator: Coordinator) {
        coordinator.isDismantled = true
        coordinator.cancelReadyFallback()
        webView.stopLoading()
        webView.navigationDelegate = nil
        webView.configuration.userContentController.removeScriptMessageHandler(forName: Self.messageHandlerName)
        webView.configuration.userContentController.removeAllUserScripts()
    }

    private func loadCurrentURL(in webView: WKWebView, ignoreCache: Bool) {
        let url = source.url(for: mode)
        let policy: URLRequest.CachePolicy = ignoreCache ? .reloadIgnoringLocalCacheData : .useProtocolCachePolicy
        let request = URLRequest(url: url, cachePolicy: policy, timeoutInterval: 20)
        webView.load(request)
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
        var onReady: () -> Void
        var onError: (String) -> Void
        var onModeSync: (PyroSimMode) -> Void
        var onExternalURL: (URL) -> Void

        var loadedSource: PyroSimSource?
        var loadedReloadToken: Int = -1
        var lastSentMode: PyroSimMode = .fireSweep
        var lastSentPaused: Bool = false
        var needsReloadOnResume: Bool = false
        var isDismantled: Bool = false
        private var readyFallbackTask: Task<Void, Never>?

        func cancelReadyFallback() {
            readyFallbackTask?.cancel()
            readyFallbackTask = nil
        }

        init(
            onReady: @escaping () -> Void,
            onError: @escaping (String) -> Void,
            onModeSync: @escaping (PyroSimMode) -> Void,
            onExternalURL: @escaping (URL) -> Void
        ) {
            self.onReady = onReady
            self.onError = onError
            self.onModeSync = onModeSync
            self.onExternalURL = onExternalURL
            super.init()
        }

        // MARK: postMessage Bridge

        func postMode(_ mode: PyroSimMode, to webView: WKWebView) {
            let script: String
            if let simMode = mode.simMode {
                script = "window.postMessage({ type: 'pyro-sim:tab', tab: '\(mode.tab)', simMode: '\(simMode)' }, '*');"
            } else {
                script = "window.postMessage({ type: 'pyro-sim:tab', tab: '\(mode.tab)' }, '*');"
            }
            webView.evaluateJavaScript(script, completionHandler: nil)
        }

        func postPause(_ paused: Bool, to webView: WKWebView) {
            let flag = paused ? "true" : "false"
            let script = "window.postMessage({ type: 'pyro-sim:pause', paused: \(flag) }, '*');"
            webView.evaluateJavaScript(script, completionHandler: nil)
        }

        // MARK: WKScriptMessageHandler

        func userContentController(
            _ userContentController: WKUserContentController,
            didReceive message: WKScriptMessage
        ) {
            guard !isDismantled, message.name == PyroSimWebView.messageHandlerName else { return }

            if let text = message.body as? String {
                if text == "pyro-sim:ready" || text == "ready" {
                    handleReady(in: message.webView)
                }
                return
            }

            guard let body = message.body as? [String: Any],
                  let type = body["type"] as? String
            else { return }

            switch type {
            case "pyro-sim:ready":
                handleReady(in: message.webView)
            case "pyro-sim:tab":
                if let tab = body["tab"] as? String {
                    let simMode = body["simMode"] as? String
                    if let matched = PyroSimMode.match(tab: tab, simMode: simMode) {
                        lastSentMode = matched
                        onModeSync(matched)
                    }
                }
            default:
                break
            }
        }

        // MARK: WKNavigationDelegate

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            guard !isDismantled else { return }
            postMode(lastSentMode, to: webView)
            postPause(lastSentPaused, to: webView)

            cancelReadyFallback()
            readyFallbackTask = Task { [weak self, weak webView] in
                try? await Task.sleep(for: .milliseconds(450))
                guard let self, !self.isDismantled, !Task.isCancelled else { return }
                self.handleReady(in: webView)
            }
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: any Error) {
            handleNavigationError(error)
        }

        func webView(
            _ webView: WKWebView,
            didFailProvisionalNavigation navigation: WKNavigation!,
            withError error: any Error
        ) {
            handleNavigationError(error)
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            guard !isDismantled else { return }
            if lastSentPaused {
                needsReloadOnResume = true
            } else {
                webView.reload()
            }
        }

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction
        ) async -> WKNavigationActionPolicy {
            guard let url = navigationAction.request.url else { return .allow }
            let scheme = url.scheme?.lowercased() ?? ""
            if scheme == PyroSimBundle.scheme || scheme == "about" || scheme == "blob" || scheme == "data" {
                return .allow
            }
            if url.host?.lowercased() == "pyrobot.pages.dev" {
                return .allow
            }
            if navigationAction.navigationType == .linkActivated,
               scheme == "http" || scheme == "https" {
                onExternalURL(url)
                return .cancel
            }
            return .allow
        }

        private func handleReady(in webView: WKWebView?) {
            cancelReadyFallback()
            if let webView {
                postMode(lastSentMode, to: webView)
                postPause(lastSentPaused, to: webView)
            }
            onReady()
        }

        private func handleNavigationError(_ error: any Error) {
            guard !isDismantled else { return }
            let nsError = error as NSError
            if nsError.domain == NSURLErrorDomain, nsError.code == NSURLErrorCancelled {
                return
            }
            if nsError.domain == "WebKitErrorDomain", nsError.code == 102 {
                return
            }
            cancelReadyFallback()
            onError(error.localizedDescription)
        }
    }
}

#Preview {
    SimulatorView(isActive: true)
        .preferredColorScheme(.dark)
}
