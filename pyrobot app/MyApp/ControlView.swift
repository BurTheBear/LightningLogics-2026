import SwiftUI
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

/// Direct robot controls. Every button goes through PyroStore, which shows a
/// "Can't control Pyro right now" toast until the robot is paired and online.
/// Look: Apple TV detail page (the live camera is the poster) + Apple Games tiles.
struct ControlView: View {
    @Environment(PyroStore.self) private var store
    @Binding var showPairing: Bool
    @State private var stopTaps = 0
    @State private var showRoverTwin = true
    /// Height of the clock / notch area (the scroll view draws under it).
    @State private var topInset: CGFloat = 59

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 28) {
                    hero
                    VStack(alignment: .leading, spacing: 28) {
                        if store.isSampleMode {
                            sampleModeBanner.riseIn()
                        }
                        if !store.isSampleMode && store.firePhase != .none {
                            FireProgressCard()
                                .transition(.move(edge: .top).combined(with: .opacity))
                        }
                        if !store.isSampleMode && !store.canControl { notReadyPanel.riseIn() }
                        drivePanel.riseIn(delay: 0.08)
                        roverTwinPanel.riseIn(delay: 0.11)
                        aegisDragPanel.riseIn(delay: 0.14)
                        stations.riseIn(delay: 0.2)
                    }
                    .animation(.spring(duration: 0.5, bounce: 0.2), value: store.firePhase)
                    .padding(.horizontal, 20)
                    .padding(.bottom, 32)
                }
            }
            .ignoresSafeArea(edges: .top)
            .background(Color.night.ignoresSafeArea())
            .overlay(alignment: .topLeading) {
                Text("Control")
                    .font(.largeTitle.weight(.bold))
                    .foregroundStyle(Color.ink)
                    .shadow(color: .black.opacity(0.4), radius: 8, y: 2)
                    .padding(.horizontal, 20)
                    .padding(.top, 4)
            }
            .toolbar(.hidden, for: .navigationBar)
        }
        .onGeometryChange(for: CGFloat.self) { $0.safeAreaInsets.top } action: { topInset = $0 }
    }

    // MARK: Hero: live camera as the poster

    private var title: String {
        if store.isSampleMode { return "Sample preview" }
        guard store.canControl else { return store.link == .connecting ? "Connecting…" : "Pyro is offline" }
        if store.manualStop { return "Pyro is stopped" }
        switch store.firePhase {
        case .inRange: return "Stopped 0.25 ft"
        case .spotted: return "Fire ahead"
        case .cleared: return store.fireReinspectNeeded ? "Inspect kitchen" : "Fire cleared"
        case .none: return "Pyro is watching"
        }
    }

    private var heroBadgeText: String {
        if store.isSampleMode { return "Sample" }
        if cameraImage != nil {
            switch store.firePhase {
            case .inRange: return "Live · 0.25 ft (7.62 cm)"
            case .spotted: return "Live · Fire now"
            case .cleared: return store.fireReinspectNeeded ? "Live · Inspect kitchen" : "Live · Confirm out"
            case .none: return "Live camera"
            }
        }
        if store.canControl && store.fireActive {
            return store.firePhase == .inRange ? "Stopped 0.25 ft" : "Fire now"
        }
        if cameraLoading { return "Connecting" }
        return "Camera off"
    }

    /// Connected, but no camera picture yet: show a loading skeleton instead of an empty poster.
    private var cameraLoading: Bool {
        !store.isSampleMode && (store.link == .connecting || (store.canControl && cameraImage == nil && !store.isSimulator))
    }

    /// The robot camera as a picture (nil until a real JPEG frame arrives; the simulator sends drawings).
    private var cameraImage: Image? {
        guard !store.isSampleMode else { return nil }
        if let picture = store.cameraPicture {
            return Image(decorative: picture.image, scale: 1)
        }
        return store.cameraFrame.flatMap { Image(jpeg: $0) }
    }

    /// Width / height of the camera picture (16:9 until the first frame arrives).
    private var cameraAspect: CGFloat {
        if let p = store.cameraPicture, p.image.height > 0 {
            return CGFloat(p.image.width) / CGFloat(p.image.height)
        }
        return 16.0 / 9.0
    }

    private var hero: some View {
        Group {
            if let image = cameraImage {
                // "Pyro is watching" + Stop button first, then the full camera picture under it.
                VStack(spacing: 24) {
                    heroText
                        .padding(.top, topInset + 56)
                    image
                        .resizable()
                        .interpolation(.high)
                        .antialiased(true)
                        .aspectRatio(cameraAspect, contentMode: .fit)
                        .overlay { DetectionBoxes() }
                        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous)
                            .strokeBorder(Color.line, lineWidth: 1))
                        .padding(.horizontal, 12)
                        .accessibilityLabel("Live camera from Pyro")
                }
            } else {
                ZStack {
                    FlameBackdrop(heat: (!store.isSampleMode && store.fireActive) ? 1 : 0.3)
                    VStack(spacing: 20) {
                        Spacer(minLength: topInset + 58)
                        Group {
                            if store.isSampleMode {
                                Label("Sample preview", systemImage: "sparkles")
                                    .font(.subheadline.weight(.medium))
                                    .foregroundStyle(Color.ink2)
                                    .padding(.horizontal, 14)
                                    .padding(.vertical, 8)
                                    .glassEffect(.regular, in: .capsule)
                            } else if cameraLoading {
                                // Skeleton of the camera picture while the first frame is on its way.
                                RoundedRectangle(cornerRadius: 26)
                                    .fill(Color.white.opacity(0.06))
                                    .frame(height: 180)
                                    .padding(.horizontal, 20)
                                    .shimmer()
                                    .overlay {
                                        Label("Loading camera", systemImage: "video.fill")
                                            .font(.subheadline.weight(.medium))
                                            .foregroundStyle(Color.ink2)
                                    }
                                    .transition(.opacity)
                            } else {
                                Label(store.canControl ? "Waiting for the camera" : "No camera feed", systemImage: "video.slash.fill")
                                    .font(.subheadline.weight(.medium))
                                    .foregroundStyle(Color.ink2)
                                    .padding(.horizontal, 14)
                                    .padding(.vertical, 8)
                                    .glassEffect(.regular, in: .capsule)
                            }
                        }
                        Spacer(minLength: 12)
                        heroText
                    }
                    .padding(.bottom, 8)
                }
                .frame(minHeight: 540)
            }
        }
        .animation(.easeOut(duration: 0.3), value: title)
        .animation(.easeOut(duration: 0.4), value: cameraImage == nil)
    }

    private var heroText: some View {
        VStack(spacing: 14) {
            HeroBadge(text: heroBadgeText)
                .contentTransition(.interpolate)
            HeroTitle(text: title, color: (!store.isSampleMode && store.canControl && store.fireActive) ? .amber : .ink)
            StatusLine()
            mainButton
                .padding(.top, 4)
        }
        .padding(.horizontal, 32)
        .padding(.bottom, 4)
        .frame(maxWidth: .infinity)
    }

    /// Sample mode: switch back to Live. No robot: pair it. Running: stop it. Stopped: start it again.
    @ViewBuilder
    private var mainButton: some View {
        if store.isSampleMode {
            Button { store.dataMode = .live } label: {
                Label("Switch to Live", systemImage: "dot.radiowaves.left.and.right")
            }
            .buttonStyle(.pyro(.brand))
        } else if !store.canControl {
            if store.role == .guest {
                Button {} label: {
                    Label("Ask staff to pair", systemImage: "lock.fill")
                }
                .buttonStyle(.pyro(.quiet))
                .disabled(true)
                .opacity(0.55)
                Text("Ask a chef or supervisor to pair Pyro.")
                    .font(.footnote)
                    .foregroundStyle(Color.ink2)
            } else {
                Button { showPairing = true } label: {
                    Label("Pair the robot", systemImage: "qrcode.viewfinder")
                }
                .buttonStyle(.pyro(.primary))
            }
        } else if store.manualStop {
            Button {
                store.clearStop()
            } label: {
                Label("Start Pyro", systemImage: "play.fill")
            }
            .buttonStyle(.pyro(.go))
            if store.role != .supervisor {
                Text("Only a supervisor can start Pyro again.")
                    .font(.footnote)
                    .foregroundStyle(Color.ink2)
            }
        } else {
            Button {
                stopTaps += 1
                store.emergencyStop()
            } label: {
                Label("Stop Pyro", systemImage: "stop.fill")
            }
            .buttonStyle(.pyro(.danger))
            .sensoryFeedback(.warning, trigger: stopTaps)
        }
    }

    // MARK: Panels

    private var sampleModeBanner: some View {
        Panel(title: "Sample preview mode") {
            Text("Showing sample controls and telemetry. Live hardware commands are paused until you switch back to Live.")
                .font(.subheadline)
                .foregroundStyle(Color.ink2)
            Button { store.dataMode = .live } label: {
                Label("Switch to Live", systemImage: "dot.radiowaves.left.and.right")
            }
            .buttonStyle(.pyro(.brand))
        }
    }

    private var notReadyPanel: some View {
        Panel(title: "Pyro isn't ready") {
            Text(store.notReadyReason)
                .font(.subheadline)
                .foregroundStyle(Color.ink2)
            if case .failed(let why) = store.link {
                Text(why)
                    .font(.footnote)
                    .foregroundStyle(Color.ink3)
                Button("Try again") { store.connect() }
                    .buttonStyle(.pyro(.quiet))
            }
        }
    }

    private var drivePanel: some View {
        @Bindable var store = store
        return VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .center) {
                SectionHeader(title: "Drive")
                Spacer()
                if store.isSampleMode {
                    Label("Sample", systemImage: "sparkles")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(Color.pyroOrange)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 6)
                        .glassEffect(.clear, in: .capsule)
                        .overlay(Capsule().strokeBorder(Color.pyroOrange.opacity(0.35), lineWidth: 1))
                } else if store.canControl {
                    if store.manualStop {
                        Button {
                            store.clearStop()
                        } label: {
                            Label("Clear stop", systemImage: "play.fill")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(Color.night)
                                .padding(.horizontal, 12)
                                .padding(.vertical, 6)
                                .background(Color.okGreen, in: .capsule)
                        }
                        .buttonStyle(.plain)
                    } else {
                        Button {
                            stopTaps += 1
                            store.emergencyStop()
                        } label: {
                            Label("E-STOP", systemImage: "stop.fill")
                                .font(.caption.weight(.bold))
                                .foregroundStyle(.white)
                                .padding(.horizontal, 12)
                                .padding(.vertical, 6)
                                .background(Color.stopRed, in: .capsule)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            Text("Hold and drag the joystick to steer. Let go and Pyro stops.")
                .font(.subheadline)
                .foregroundStyle(Color.ink2)

            AnalogJoystickView()
                .frame(maxWidth: .infinity)
                .padding(.vertical, 4)

            StepPicker(options: DriveSpeed.allCases.map { ("\($0.rawValue) \($0.percentLabel)", $0) }, selection: $store.speed)
                .accessibilityLabel("Speed")

            HStack(spacing: 12) {
                let lowBattery = !store.isSampleMode && (store.batteryPct ?? 100) <= 20
                Image(systemName: lowBattery ? "battery.25percent" : "battery.75percent")
                    .foregroundStyle(lowBattery ? Color.stopRed : Color.okGreen)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Battery power")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(Color.ink2)
                    Text(batteryReadout)
                        .font(.subheadline.weight(.semibold).monospacedDigit())
                        .foregroundStyle(Color.ink)
                        .lineLimit(1)
                }
                Spacer()
                Button {
                    store.checkBattery()
                } label: {
                    Label("Check", systemImage: "bolt.batteryblock.fill")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(Color.ink)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 7)
                        .background(Color.panelHigh, in: .capsule)
                        .overlay(Capsule().strokeBorder(Color.line, lineWidth: 1))
                }
                .buttonStyle(.plain)
            }
            .padding(12)
            .background(Color.panel.opacity(0.65), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(Color.line, lineWidth: 1))
        }
    }

    private var batteryReadout: String {
        if store.isSampleMode {
            return "85% · 7.95V · Sample"
        }
        if let pct = store.batteryPct {
            if let v = store.batteryVoltageV {
                return String(format: "%d%% · %.2fV", pct, v)
            }
            return "\(pct)%"
        }
        if let v = store.batteryVoltageV {
            return String(format: "USB %.2fV · Freenove A0 divider", v)
        }
        return store.canControl ? "Tap Check" : "Connect to read"
    }

    private var liveTwinMotors: (left: Int, right: Int) {
        guard !store.isSampleMode, !store.manualStop else { return (0, 0) }
        if store.canControl, (store.currentThrottle != 0 || store.currentSteer != 0) {
            let scale = store.speed.limit * 100.0
            let left = Int((max(-1.0, min(1.0, store.currentThrottle + store.currentSteer)) * scale).rounded())
            let right = Int((max(-1.0, min(1.0, store.currentThrottle - store.currentSteer)) * scale).rounded())
            return (left, right)
        }
        return (store.motorLeftPct, store.motorRightPct)
    }

    private var roverTwinBadge: (label: String, tint: Color) {
        if store.isSampleMode { return ("SAMPLE", .pyroOrange) }
        if !store.canControl { return (store.link == .connecting ? "SEARCHING" : "STANDBY", .ink3) }
        if store.manualStop { return ("HALTED", .stopRed) }
        if store.fireActive { return ("FIRE TRACK", .pyroOrange) }
        let motors = liveTwinMotors
        if motors.left != 0 || motors.right != 0 { return ("DRIVING", .okGreen) }
        return ("LIVE SYNC", .pyroBlue)
    }

    private var roverTwinPanel: some View {
        let motors = liveTwinMotors
        let badge = roverTwinBadge
        let isFireLive = !store.isSampleMode && store.canControl && store.fireActive
        let isStopped = !store.isSampleMode && store.manualStop
        let signedLeft = motors.left > 0 ? "+\(motors.left)%" : "\(motors.left)%"
        let signedRight = motors.right > 0 ? "+\(motors.right)%" : "\(motors.right)%"
        let motorSummary = store.isSampleMode ? "L:0% R:0% · Sample" : "L:\(signedLeft) R:\(signedRight)"

        return VStack(alignment: .leading, spacing: 14) {
            Button {
                withAnimation(.spring(duration: 0.38, bounce: 0.18)) {
                    showRoverTwin.toggle()
                }
            } label: {
                HStack(spacing: 12) {
                    Image(systemName: "cube.transparent.fill")
                        .font(.system(size: 18, weight: .bold))
                        .foregroundStyle(badge.tint == .ink3 ? Color.pyroBlue : badge.tint)
                        .frame(width: 40, height: 40)
                        .background(
                            (badge.tint == .ink3 ? Color.pyroBlue : badge.tint).opacity(0.16),
                            in: RoundedRectangle(cornerRadius: 12, style: .continuous)
                        )

                    VStack(alignment: .leading, spacing: 2) {
                        Text("Live 3D Rover Twin")
                            .font(.headline)
                            .foregroundStyle(Color.ink)
                        Text(showRoverTwin ? "4WD wheels sync live with joystick & UNO Q" : motorSummary)
                            .font(.caption)
                            .foregroundStyle(Color.ink2)
                            .lineLimit(1)
                    }

                    Spacer(minLength: 6)

                    HStack(spacing: 5) {
                        Circle()
                            .fill(badge.tint)
                            .frame(width: 6, height: 6)
                        Text(badge.label)
                            .font(.system(size: 10, weight: .bold, design: .monospaced))
                            .foregroundStyle(badge.tint == .ink3 ? Color.ink2 : badge.tint)
                    }
                    .padding(.horizontal, 9)
                    .padding(.vertical, 5)
                    .glassEffect(.clear, in: .capsule)
                    .overlay(Capsule().strokeBorder(badge.tint.opacity(0.35), lineWidth: 1))

                    Image(systemName: "chevron.down")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(Color.ink2)
                        .frame(width: 28, height: 28)
                        .glassEffect(.regular.interactive(), in: .circle)
                        .rotationEffect(.degrees(showRoverTwin ? 180 : 0))
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .sensoryFeedback(.selection, trigger: showRoverTwin)
            .accessibilityLabel("Live 3D Rover Twin, \(badge.label), \(motorSummary)")
            .accessibilityValue(showRoverTwin ? "Expanded" : "Collapsed")
            .accessibilityHint("Double-tap to \(showRoverTwin ? "collapse" : "expand") the live 3D rover view.")

            if showRoverTwin {
                VStack(alignment: .leading, spacing: 10) {
                    PyroBot3DCard(
                        motorLeftPct: motors.left,
                        motorRightPct: motors.right,
                        fireActive: isFireLive,
                        manualStop: isStopped,
                        standoffText: store.isSampleMode ? "0.25 ft (7.62 cm) · Sample" : store.formattedLiveDistance,
                        interactive: true,
                        height: 230,
                        showcaseSpin: false
                    )

                    HStack(spacing: 8) {
                        Image(systemName: "gearshape.2.fill")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle((motors.left != 0 || motors.right != 0) ? Color.okGreen : Color.ink3)
                        Text(motorSummary)
                            .font(.system(.caption, design: .monospaced).weight(.semibold))
                            .monospacedDigit()
                            .foregroundStyle(Color.ink)
                        Spacer(minLength: 4)
                        Text("Drag to orbit · Tank pivot live")
                            .font(.caption2)
                            .foregroundStyle(Color.ink3)
                            .lineLimit(1)
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background(Color.panelHigh.opacity(0.7), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(Color.line, lineWidth: 1))
                }
                .transition(.opacity.combined(with: .scale(scale: 0.97, anchor: .top)))
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.panel, in: RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: Radius.card, style: .continuous)
                .strokeBorder(
                    isStopped
                        ? Color.stopRed.opacity(0.45)
                        : (isFireLive ? Color.pyroOrange.opacity(0.45) : Color.line),
                    lineWidth: 1
                )
        )
    }

    private var aegisBadgeState: (label: String, tint: Color, icon: String) {
        if store.isSampleMode { return ("SAMPLE", .pyroOrange, "shield.lefthalf.filled") }
        if !store.canControl { return ("STANDBY", .ink3, "shield.lefthalf.filled") }
        if store.manualStop { return ("HALTED", .stopRed, "hand.raised.fill") }
        switch store.firePhase {
        case .inRange:
            let action = store.navAction.uppercased()
            let blanketOnFire = action == "DRAG_BLANKET_READY" || action == "YELLOW_BLANKET_SMOTHER"
            return (blanketOnFire ? "BLANKET ON FIRE" : "STOPPED 0.25 FT", .amber, blanketOnFire ? "shield.lefthalf.filled" : "flame.fill")
        case .spotted: return ("TRACKING", .pyroOrange, "flame.fill")
        case .cleared: return ("CONFIRM OUT", .okGreen, "checkmark.shield.fill")
        case .none: return ("PASSIVE · READY", .okGreen, "checkmark.shield.fill")
        }
    }

    private var navTelemetryTint: Color {
        if store.isSampleMode { return .pyroOrange }
        if !store.canControl { return .ink3 }
        if store.manualStop { return .stopRed }
        let action = store.navAction.uppercased()
        if action == "FIRE_STANDOFF_HOLD" || action == "DRAG_BLANKET_READY" || action == "YELLOW_BLANKET_SMOTHER" || store.firePhase == .inRange { return .amber }
        if store.fireActive { return .pyroOrange }
        if store.motorLeftPct != 0 || store.motorRightPct != 0 { return .pyroBlue }
        return .okGreen
    }

    private var aegisDragPanel: some View {
        let state = aegisBadgeState
        let thirdMetric: (icon: String, text: String) = {
            if store.isSampleMode {
                return ("sparkles", "20% Preview")
            }
            if store.canControl && store.fireModelName != nil {
                return ("cpu.fill", "\(store.sensitivity.percentLabel) Fire AI")
            }
            return ("shield.checkered", "\(store.sensitivity.percentLabel) Threshold")
        }()

        return VStack(alignment: .leading, spacing: 14) {
            SectionHeader(title: "AEGIS-DRAG Passive Blanket")
            VStack(alignment: .leading, spacing: 16) {
                HStack(alignment: .top, spacing: 14) {
                    Image(systemName: state.icon)
                        .font(.system(size: 24, weight: .bold))
                        .foregroundStyle(.white)
                        .frame(width: 56, height: 56)
                        .background(
                            state.tint == .stopRed
                                ? AnyShapeStyle(LinearGradient(colors: [.stopRed, Color(hex: 0x7A161A)], startPoint: .top, endPoint: .bottom))
                                : (store.firePhase == .cleared
                                   ? AnyShapeStyle(LinearGradient(colors: [.okGreen, Color(hex: 0x1E7B57)], startPoint: .top, endPoint: .bottom))
                                   : AnyShapeStyle(LinearGradient.flame)),
                            in: RoundedRectangle(cornerRadius: 15, style: .continuous)
                        )
                    VStack(alignment: .leading, spacing: 6) {
                        HStack(alignment: .center, spacing: 8) {
                            Text("Floor-Dragging Shield")
                                .font(.headline)
                                .foregroundStyle(Color.ink)
                            Spacer(minLength: 4)
                            HStack(spacing: 5) {
                                Circle()
                                    .fill(state.tint)
                                    .frame(width: 6, height: 6)
                                Text(state.label)
                                    .font(.system(size: 10, weight: .bold, design: .monospaced))
                                    .foregroundStyle(state.tint == .ink3 ? Color.ink2 : state.tint)
                            }
                            .padding(.horizontal, 10)
                            .padding(.vertical, 5)
                            .glassEffect(.clear, in: .capsule)
                            .overlay(Capsule().strokeBorder(state.tint.opacity(0.4), lineWidth: 1))
                        }
                        Text("100% passive front bright yellow fiberglass fire blanket suspended under the crimson 3D-printed truss gantry on the Freenove 4WD chassis (zero arm motors). Triggers at \(store.sensitivity.percentLabel) (\(store.sensitivity.rawValue)) and stops at 0.25 ft (7.62 cm) camera-to-fire, placing the blanket directly on top of the fire.")
                            .font(.subheadline)
                            .foregroundStyle(Color.ink2)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }

                liveTelemetryRelayStrip

                HStack(spacing: 8) {
                    aegisChip(icon: "bolt.slash.fill", text: "0 Motors")
                    aegisChip(icon: "scope", text: "0.25 ft (7.62 cm)")
                    aegisChip(icon: thirdMetric.icon, text: thirdMetric.text)
                }
            }
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.panel, in: RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: Radius.card, style: .continuous)
                    .strokeBorder(
                        (!store.isSampleMode && store.fireActive) ? Color.ember.opacity(0.45) : Color.line,
                        lineWidth: 1
                    )
            )
        }
    }

    private var liveTelemetryRelayStrip: some View {
        let tint = navTelemetryTint
        let motorText = store.isSampleMode ? "L:0% R:0%" : store.formattedMotorLR
        let distanceLabel: String = {
            if store.isSampleMode { return "~0.25 ft (7.62 cm)" }
            if let dist = store.formattedLiveDistance { return dist }
            return "Target 0.25 ft (7.62 cm)"
        }()
        let distanceTitle: String = {
            if store.isSampleMode { return "STOP TARGET" }
            if store.standoffCm != nil && store.fireActive { return "FIRE RANGE" }
            if store.ultrasonicCm != nil { return "HC-SR04" }
            return "STANDOFF"
        }()

        return VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Image(systemName: store.navActionSymbol)
                    .font(.system(size: 13, weight: .bold))
                    .foregroundStyle(tint == .ink3 ? Color.ink2 : tint)
                    .frame(width: 24, height: 24)
                    .background(tint.opacity(0.16), in: .circle)
                Text(store.readableNavAction)
                    .font(.system(.caption, design: .monospaced).weight(.bold))
                    .foregroundStyle(Color.ink)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .contentTransition(.interpolate)
                Spacer(minLength: 4)
                if !store.isSampleMode, store.canControl, let bearing = store.formattedBearing {
                    HStack(spacing: 4) {
                        Image(systemName: "location.north.fill")
                            .font(.system(size: 9, weight: .bold))
                        Text(bearing)
                            .font(.system(size: 10, weight: .bold, design: .monospaced))
                            .monospacedDigit()
                    }
                    .foregroundStyle(store.fireActive ? Color.amber : Color.ink2)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .background(Color.panel, in: .capsule)
                    .overlay(Capsule().strokeBorder(Color.line, lineWidth: 1))
                }
            }

            HStack(spacing: 8) {
                telemetryCell(
                    title: "MOTORS",
                    value: motorText,
                    icon: "gearshape.2.fill",
                    accent: (!store.isSampleMode && (store.motorLeftPct != 0 || store.motorRightPct != 0)) ? Color.pyroBlue : Color.ink2
                )
                telemetryCell(
                    title: distanceTitle,
                    value: distanceLabel,
                    icon: "ruler.fill",
                    accent: (!store.isSampleMode && store.firePhase == .inRange) ? Color.amber : Color.pyroOrange
                )
            }

            if !store.isSampleMode, store.canControl, !store.movementGuidance.isEmpty {
                Text(store.movementGuidance)
                    .font(.caption)
                    .foregroundStyle(Color.ink2)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.panelHigh.opacity(0.75), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .strokeBorder(tint.opacity(0.32), lineWidth: 1)
        )
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Live navigation relay: \(store.readableNavAction), motors \(motorText), \(distanceTitle.lowercased()) \(distanceLabel)")
    }

    private func telemetryCell(title: String, value: String, icon: String, accent: Color) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 4) {
                Image(systemName: icon)
                    .font(.system(size: 9, weight: .bold))
                    .foregroundStyle(accent)
                Text(title)
                    .font(.system(size: 9, weight: .bold, design: .monospaced))
                    .foregroundStyle(Color.ink3)
            }
            Text(value)
                .font(.system(.caption, design: .monospaced).weight(.semibold))
                .monospacedDigit()
                .foregroundStyle(Color.ink)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 8)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.panel.opacity(0.85), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(Color.line, lineWidth: 1))
    }

    private func aegisChip(icon: String, text: String) -> some View {
        HStack(spacing: 5) {
            Image(systemName: icon)
                .font(.caption2.weight(.bold))
                .foregroundStyle(Color.pyroOrange)
            Text(text)
                .font(.caption.weight(.semibold))
                .foregroundStyle(Color.ink)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 7)
        .frame(maxWidth: .infinity)
        .glassEffect(.regular, in: .capsule)
    }

    // MARK: Send Pyro (Apple Games category tiles)

    private func tileColors(_ zone: Zone) -> (String, [Color]) {
        switch zone {
        case .grill: ("flame.fill", [.pyroOrange, .ember])
        case .fryers: ("frying.pan.fill", [.amber, Color(hex: 0xE0782A)])
        case .stove: ("stove.fill", [Color(hex: 0xE5484D), Color(hex: 0x8E1C20)])
        case .prep: ("fork.knife", [Color(hex: 0x3AA9E8), Color(hex: 0x0B5E92)])
        case .dish: ("drop.fill", [Color(hex: 0x5B6770), Color(hex: 0x262D33)])
        }
    }

    private var stations: some View {
        VStack(alignment: .leading, spacing: 14) {
            SectionHeader(title: "Send Pyro")
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
                ForEach(Array(Zone.allCases.enumerated()), id: \.element) { index, zone in
                    let look = tileColors(zone)
                    GradientTile(title: zone.rawValue, systemImage: look.0, colors: look.1) {
                        store.go(to: zone)
                    }
                    .riseIn(delay: 0.25 + Double(index) * 0.05)
                }
                GradientTile(title: "Patrol", systemImage: "arrow.triangle.2.circlepath",
                             colors: [Color(hex: 0x4B5560), Color(hex: 0x1C2227)]) {
                    store.startPatrol()
                }
            }
            Button { store.dock() } label: {
                Label("Back to dock", systemImage: "bolt.fill")
            }
            .buttonStyle(.pyro(.quiet))
        }
    }
}

// MARK: - Pieces

/// Smooth circular analog virtual joystick with obsidian/Liquid Glass styling,
/// directional vector glow, haptic spring-back, and live throttle/steer telemetry.
private struct AnalogJoystickView: View {
    @Environment(PyroStore.self) private var store
    @Environment(\.scenePhase) private var scenePhase

    private let padSize: CGFloat = 216
    private let knobSize: CGFloat = 72
    private var maxRadius: CGFloat { (padSize - knobSize) / 2 - 6 }
    private var center: CGFloat { padSize / 2 }

    @State private var knobOffset: CGSize = .zero
    @State private var isDragging = false
    @GestureState private var gestureActive = false
    @State private var liveThrottle: Double = 0
    @State private var liveSteer: Double = 0
    @State private var grabCount = 0
    @State private var releaseCount = 0
    @State private var pulseTask: Task<Void, Never>?

    private var isLocked: Bool { !store.isSampleMode && store.canControl && store.manualStop }
    private var isReady: Bool { !store.isSampleMode && store.canControl && !store.manualStop }
    private var vectorLength: CGFloat { sqrt(knobOffset.width * knobOffset.width + knobOffset.height * knobOffset.height) }

    private var rimColor: Color {
        if isLocked { return Color.stopRed.opacity(0.65) }
        if isDragging && isReady { return Color.pyroBlue.opacity(0.55) }
        return Color.white.opacity(0.14)
    }

    private var knobRingColor: Color {
        if isLocked { return Color.stopRed }
        if isDragging && isReady { return Color.pyroBlue }
        if isReady { return Color.white.opacity(0.28) }
        return Color.ink3.opacity(0.45)
    }

    private var readoutText: String {
        if store.isSampleMode { return "SAMPLE MODE · SWITCH TO LIVE" }
        if isLocked { return "E-STOP ENGAGED · CONTROLS LOCKED" }
        if !store.canControl { return "OFFLINE · PAIR TO DRIVE" }
        if isDragging {
            return "THR \(signedPct(liveThrottle)) · STR \(signedPct(liveSteer))"
        }
        if store.motorLeftPct != 0 || store.motorRightPct != 0 {
            return "\(store.readableNavAction) · \(store.formattedMotorLR)"
        }
        return "HOLD & DRAG TO DRIVE"
    }

    private var readoutColor: Color {
        if isLocked { return Color.stopRed }
        if store.isSampleMode || !store.canControl { return Color.ink3 }
        if isDragging {
            return (abs(liveThrottle) >= 0.08 || abs(liveSteer) >= 0.08) ? Color.pyroBlue : Color.ink
        }
        return Color.ink2
    }

    var body: some View {
        VStack(spacing: 14) {
            ZStack {
                // Obsidian radial control surface
                Circle()
                    .fill(
                        RadialGradient(
                            colors: [
                                isLocked ? Color.stopRed.opacity(0.14) : Color.panelHigh.opacity(0.75),
                                Color.panel,
                                Color.night,
                            ],
                            center: .center,
                            startRadius: 8,
                            endRadius: padSize / 2
                        )
                    )
                    .glassEffect(.regular, in: .circle)

                // Soft directional ambient glow beneath active thumbstick
                if isDragging && isReady {
                    RadialGradient(
                        colors: [Color.pyroBlue.opacity(0.28), Color.pyroBlue.opacity(0.06), .clear],
                        center: UnitPoint(
                            x: 0.5 + knobOffset.width / padSize,
                            y: 0.5 + knobOffset.height / padSize
                        ),
                        startRadius: 4,
                        endRadius: padSize * 0.48
                    )
                    .clipShape(Circle())
                    .allowsHitTesting(false)
                }

                // Concentric precision guide rings
                Circle()
                    .inset(by: 10)
                    .strokeBorder(Color.white.opacity(0.08), lineWidth: 1)
                    .allowsHitTesting(false)

                Circle()
                    .strokeBorder(
                        Color.white.opacity(0.07),
                        style: StrokeStyle(lineWidth: 1, dash: [3, 5])
                    )
                    .frame(width: padSize * 0.62, height: padSize * 0.62)
                    .allowsHitTesting(false)

                Circle()
                    .strokeBorder(Color.white.opacity(0.09), lineWidth: 1)
                    .frame(width: padSize * 0.24, height: padSize * 0.24)
                    .allowsHitTesting(false)

                // Center crosshair anchor
                Group {
                    Capsule()
                        .fill(Color.white.opacity(0.16))
                        .frame(width: 14, height: 1.2)
                    Capsule()
                        .fill(Color.white.opacity(0.16))
                        .frame(width: 1.2, height: 14)
                }
                .allowsHitTesting(false)

                // Cardinal micro-ticks
                cardinalTicks
                    .allowsHitTesting(false)

                // Directional glow vector line from center to thumbstick
                if isDragging && isReady && vectorLength > 6 {
                    Path { path in
                        path.move(to: CGPoint(x: center, y: center))
                        path.addLine(to: CGPoint(x: center + knobOffset.width, y: center + knobOffset.height))
                    }
                    .stroke(
                        LinearGradient(
                            colors: [Color.pyroBlue.opacity(0.18), Color.pyroBlue],
                            startPoint: UnitPoint(x: 0.5, y: 0.5),
                            endPoint: UnitPoint(
                                x: 0.5 + knobOffset.width / padSize,
                                y: 0.5 + knobOffset.height / padSize
                            )
                        ),
                        style: StrokeStyle(lineWidth: 3.5, lineCap: .round)
                    )
                    .shadow(color: Color.pyroBlue.opacity(0.75), radius: 6)
                    .allowsHitTesting(false)
                }

                // Outer rim highlight
                Circle()
                    .strokeBorder(rimColor, lineWidth: isLocked ? 2 : 1.5)
                    .allowsHitTesting(false)

                // 72 pt metallic/glass thumbstick knob
                thumbstickKnob
                    .offset(knobOffset)
                    .allowsHitTesting(false)
            }
            .frame(width: padSize, height: padSize)
            .contentShape(Circle())
            .highPriorityGesture(
                DragGesture(minimumDistance: 0, coordinateSpace: .local)
                    .updating($gestureActive) { _, state, _ in
                        state = true
                    }
                    .onChanged { value in
                        handleDragChanged(location: value.location)
                    }
                    .onEnded { _ in
                        handleDragEnded()
                    }
            )
            .sensoryFeedback(.impact(weight: .light), trigger: grabCount)
            .sensoryFeedback(.impact(weight: .medium), trigger: releaseCount)
            .onChange(of: gestureActive) { _, active in
                if !active && isDragging {
                    resetStick(notifyStore: true)
                }
            }
            .onChange(of: store.manualStop) { _, stopped in
                if stopped { resetStick(notifyStore: false) }
            }
            .onChange(of: store.canControl) { _, ready in
                if !ready { resetStick(notifyStore: false) }
            }
            .onChange(of: store.isSampleMode) { _, sample in
                if sample { resetStick(notifyStore: true) }
            }
            .onChange(of: scenePhase) { _, phase in
                if phase != .active { resetStick(notifyStore: true) }
            }
            .onDisappear {
                resetStick(notifyStore: true)
            }
            .accessibilityElement()
            .accessibilityLabel(isLocked ? "Drive joystick locked by E-STOP" : "Drive joystick")
            .accessibilityHint("Hold and drag to drive Pyro. Release to stop.")
            .accessibilityAction(named: "Drive forward") { pulseDrive(.forward) }
            .accessibilityAction(named: "Drive back") { pulseDrive(.back) }
            .accessibilityAction(named: "Turn left") { pulseDrive(.left) }
            .accessibilityAction(named: "Turn right") { pulseDrive(.right) }
            .accessibilityAction(named: "Stop") { store.stopDriving() }

            // Crisp live monospace micro-readout
            Text(readoutText)
                .font(.system(.caption, design: .monospaced).weight(.semibold))
                .monospacedDigit()
                .tracking(0.6)
                .foregroundStyle(readoutColor)
                .padding(.horizontal, 14)
                .padding(.vertical, 6)
                .background(Color.panel, in: .capsule)
                .overlay(
                    Capsule().strokeBorder(
                        isLocked
                            ? Color.stopRed.opacity(0.45)
                            : (isDragging && isReady ? Color.pyroBlue.opacity(0.45) : Color.line),
                        lineWidth: 1
                    )
                )
                .animation(.easeOut(duration: 0.16), value: isDragging)
                .animation(.easeOut(duration: 0.16), value: isLocked)
        }
    }

    private var cardinalTicks: some View {
        ZStack {
            cardinalLabel("FWD", active: isDragging && isReady && liveThrottle > 0.2)
                .offset(y: -(padSize / 2 - 20))
            cardinalLabel("REV", active: isDragging && isReady && liveThrottle < -0.2)
                .offset(y: padSize / 2 - 20)
            cardinalLabel("L", active: isDragging && isReady && liveSteer < -0.2)
                .offset(x: -(padSize / 2 - 20))
            cardinalLabel("R", active: isDragging && isReady && liveSteer > 0.2)
                .offset(x: padSize / 2 - 20)
        }
    }

    private func cardinalLabel(_ text: String, active: Bool) -> some View {
        Text(text)
            .font(.system(size: 10, weight: .bold, design: .monospaced))
            .tracking(0.8)
            .foregroundStyle(active ? Color.pyroBlue : (isLocked ? Color.stopRed.opacity(0.55) : Color.ink3))
            .shadow(color: active ? Color.pyroBlue.opacity(0.75) : .clear, radius: 5)
    }

    private var thumbstickKnob: some View {
        ZStack {
            Circle()
                .fill(
                    RadialGradient(
                        colors: [
                            Color.white.opacity(isLocked ? 0.10 : (isDragging ? 0.26 : 0.18)),
                            Color.panelHigh,
                            Color.night.opacity(0.96),
                        ],
                        center: UnitPoint(x: 0.34, y: 0.28),
                        startRadius: 2,
                        endRadius: knobSize * 0.65
                    )
                )
                .glassEffect(.regular.interactive(), in: .circle)

            Circle()
                .inset(by: 7)
                .strokeBorder(Color.white.opacity(isLocked ? 0.08 : 0.14), lineWidth: 1)

            Circle()
                .strokeBorder(knobRingColor, lineWidth: (isDragging || isLocked) ? 2.5 : 1.5)

            if isLocked {
                Image(systemName: "lock.fill")
                    .font(.system(size: 20, weight: .bold))
                    .foregroundStyle(Color.stopRed)
            } else if store.isSampleMode {
                Image(systemName: "sparkles")
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(Color.ink3)
            } else if !store.canControl {
                Image(systemName: "wifi.slash")
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(Color.ink3)
            } else {
                Circle()
                    .fill(isDragging ? Color.pyroBlue : Color.ink2.opacity(0.55))
                    .frame(width: isDragging ? 11 : 8, height: isDragging ? 11 : 8)
                    .shadow(color: isDragging ? Color.pyroBlue.opacity(0.85) : .clear, radius: 6)
            }
        }
        .frame(width: knobSize, height: knobSize)
        .shadow(
            color: isLocked
                ? Color.stopRed.opacity(0.35)
                : (isDragging && isReady ? Color.pyroBlue.opacity(0.55) : Color.black.opacity(0.55)),
            radius: isDragging ? 16 : 10,
            y: isDragging ? 2 : 5
        )
        .scaleEffect(isDragging && isReady ? 1.05 : 1.0)
        .animation(.spring(duration: 0.22, bounce: 0.3), value: isDragging)
    }

    private func handleDragChanged(location: CGPoint) {
        if !isDragging {
            isDragging = true
            grabCount += 1
        }

        let dx = location.x - center
        let dy = location.y - center
        let dist = sqrt(dx * dx + dy * dy)
        let clampedX: CGFloat
        let clampedY: CGFloat
        if dist > maxRadius && dist > 0 {
            let scale = maxRadius / dist
            clampedX = dx * scale
            clampedY = dy * scale
        } else {
            clampedX = dx
            clampedY = dy
        }

        let steer = Double(clampedX / maxRadius)
        let throttle = Double(-clampedY / maxRadius)

        if isReady {
            knobOffset = CGSize(width: clampedX, height: clampedY)
            liveThrottle = abs(throttle) < 0.08 ? 0 : throttle
            liveSteer = abs(steer) < 0.08 ? 0 : steer
        } else {
            // Keep locked knob anchored while still notifying PyroStore once for feedback toast.
            knobOffset = .zero
            liveThrottle = 0
            liveSteer = 0
        }

        store.updateAnalogDrive(throttle: throttle, steer: steer)
    }

    private func handleDragEnded() {
        releaseCount += 1
        resetStick(notifyStore: true)
    }

    private func resetStick(notifyStore: Bool) {
        pulseTask?.cancel()
        pulseTask = nil
        withAnimation(.spring(duration: 0.28, bounce: 0.34)) {
            knobOffset = .zero
            isDragging = false
            liveThrottle = 0
            liveSteer = 0
        }
        if notifyStore {
            store.stopDriving()
        }
    }

    private func pulseDrive(_ direction: DriveDirection) {
        pulseTask?.cancel()
        store.startDriving(direction)
        pulseTask = Task {
            try? await Task.sleep(for: .milliseconds(500))
            guard !Task.isCancelled else { return }
            store.stopDriving()
        }
    }

    private func signedPct(_ value: Double) -> String {
        let pct = Int((value * 100).rounded())
        if pct > 0 { return "+\(pct)%" }
        return "\(pct)%"
    }
}

/// Draws the model's live bounding boxes (people, obstacles, smoke, fire) on top of the camera picture.
/// The picture is shown `.fit`, so boxes are scaled and offset identically and snap instantaneously.
struct DetectionBoxes: View {
    @Environment(PyroStore.self) private var store

    private var orderedDetections: [VisionDetection] {
        guard !store.isSampleMode else { return [] }
        // Draw obstacles & people first, then smoke/safe flames, with dangerous_fire always on top.
        let nonDangerFire = store.fireDetections.filter { $0.label != "dangerous_fire" }
        let dangerFire = store.fireDetections.filter { $0.label == "dangerous_fire" }
        return store.obstacleDetections + nonDangerFire + dangerFire
    }

    private var sourceFrameSize: CGSize? {
        if let frame = store.detectionFrameSize, frame.width > 0, frame.height > 0 {
            return frame
        }
        if let picture = store.cameraPicture, picture.image.width > 0, picture.image.height > 0 {
            return CGSize(width: picture.image.width, height: picture.image.height)
        }
        return nil
    }

    var body: some View {
        GeometryReader { geo in
            let all = orderedDetections
            if let frame = sourceFrameSize, !all.isEmpty, geo.size.width > 0, geo.size.height > 0 {
                let scale = min(geo.size.width / frame.width, geo.size.height / frame.height)
                let dx = (geo.size.width - frame.width * scale) / 2
                let dy = (geo.size.height - frame.height * scale) / 2
                ForEach(Array(all.enumerated()), id: \.offset) { _, d in
                    if let b = d.bbox, b.count == 4 {
                        let rawX1 = min(b[0], b[2])
                        let rawY1 = min(b[1], b[3])
                        let rawX2 = max(b[0], b[2])
                        let rawY2 = max(b[1], b[3])
                        let x1 = max(0, min(frame.width, rawX1))
                        let y1 = max(0, min(frame.height, rawY1))
                        let x2 = max(x1, min(frame.width, rawX2))
                        let y2 = max(y1, min(frame.height, rawY2))
                        let width = (x2 - x1) * scale
                        let height = (y2 - y1) * scale
                        if width >= 2, height >= 2 {
                            let rect = CGRect(
                                x: x1 * scale + dx,
                                y: y1 * scale + dy,
                                width: width,
                                height: height
                            )
                            let color = Self.color(for: d.label)
                            let isPriority = d.label == "dangerous_fire" || d.label == "person"
                            let nearRightEdge = rect.midX > geo.size.width * 0.52
                            let nearTopEdge = rect.minY < 26
                            let labelAlignment: Alignment = nearRightEdge ? .topTrailing : .topLeading
                            let labelOffsetX: CGFloat = nearTopEdge ? (nearRightEdge ? -4 : 4) : 0
                            let labelOffsetY: CGFloat = nearTopEdge ? 4 : -24

                            RoundedRectangle(cornerRadius: 7, style: .continuous)
                                .fill(isPriority ? color.opacity(0.12) : .clear)
                                .overlay {
                                    RoundedRectangle(cornerRadius: 7, style: .continuous)
                                        .strokeBorder(color, lineWidth: d.label == "dangerous_fire" ? 2.5 : 2)
                                }
                                .shadow(color: .black.opacity(0.65), radius: 2, y: 1)
                                .frame(width: rect.width, height: rect.height)
                                .overlay(alignment: labelAlignment) {
                                    detectionTag(for: d, color: color)
                                        .offset(x: labelOffsetX, y: labelOffsetY)
                                }
                                .position(x: rect.midX, y: rect.midY)
                        }
                    }
                }
            }
        }
        .allowsHitTesting(false)
        .transaction { $0.animation = nil }
    }

    private func detectionTag(for detection: VisionDetection, color: Color) -> some View {
        let labelText = detection.formattedDistance.map {
            "\(detection.readableLabel) \(detection.confidencePct)% · \($0)"
        } ?? "\(detection.readableLabel) \(detection.confidencePct)%"

        return HStack(spacing: 4) {
            Image(systemName: Self.symbol(for: detection.label))
                .font(.system(size: 9, weight: .bold))
                .foregroundStyle(color)
            Text(labelText)
                .font(.system(size: 10, weight: .bold, design: .rounded))
                .monospacedDigit()
                .foregroundStyle(Color.ink)
        }
        .padding(.horizontal, 7)
        .padding(.vertical, 3)
        .background(Color.night.opacity(0.86), in: RoundedRectangle(cornerRadius: 6, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 6, style: .continuous)
                .strokeBorder(color.opacity(0.9), lineWidth: 1)
        )
        .shadow(color: .black.opacity(0.55), radius: 3, y: 1)
        .fixedSize()
    }

    static func color(for label: String) -> Color {
        switch label {
        case "dangerous_fire": .pyroOrange
        case "safe_candle_or_flame": .okGreen
        case "smoke": Color(hex: 0xC4CDD5)
        case "person": Color(hex: 0xFFD60A)
        case "dynamic_pet": Color(hex: 0xA78BFA)
        default: Color(hex: 0x38BDF8)
        }
    }

    static func symbol(for label: String) -> String {
        switch label {
        case "dangerous_fire": "flame.fill"
        case "safe_candle_or_flame": "flame"
        case "smoke": "smoke.fill"
        case "person": "figure.stand"
        case "furniture_obstacle": "cube.fill"
        case "kitchen_appliance": "stove.fill"
        case "dynamic_pet": "pawprint.fill"
        default: "viewfinder"
        }
    }
}

extension Image {
    /// Builds an image from the robot's JPEG camera frame.
    init?(jpeg data: Data) {
        #if canImport(UIKit)
        guard let image = UIImage(data: data) else { return nil }
        self.init(uiImage: image)
        #elseif canImport(AppKit)
        guard let image = NSImage(data: data) else { return nil }
        self.init(nsImage: image)
        #else
        return nil
        #endif
    }
}

#Preview {
    ControlView(showPairing: .constant(false)).environment(PyroStore())
}
