import SwiftUI

// Motion pieces: launch intro, entrance animations, skeleton loaders and fire mode.
// Everything respects Reduce Motion (it falls back to a plain fade or no motion).

// MARK: - Entrance

private struct RiseIn: ViewModifier {
    var delay: Double
    @State private var shown = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content
            .opacity(shown ? 1 : 0)
            .offset(y: shown || reduceMotion ? 0 : 18)
            .onAppear {
                guard !shown else { return }
                withAnimation(.spring(duration: 0.55, bounce: 0.18).delay(delay)) { shown = true }
            }
    }
}

extension View {
    /// Fades and lifts the view in the first time it appears. Stagger with `delay`.
    func riseIn(delay: Double = 0) -> some View { modifier(RiseIn(delay: delay)) }
}

// MARK: - Skeleton loaders

private struct Shimmer: ViewModifier {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var phase: CGFloat = -1

    func body(content: Content) -> some View {
        content
            .overlay {
                if !reduceMotion {
                    GeometryReader { geo in
                        LinearGradient(colors: [.clear, .white.opacity(0.10), .clear],
                                       startPoint: .leading, endPoint: .trailing)
                            .frame(width: geo.size.width * 0.6)
                            .offset(x: phase * geo.size.width * 1.4)
                    }
                    .mask(content)
                    .allowsHitTesting(false)
                }
            }
            .onAppear {
                updateShimmerAnimation()
            }
            .onChange(of: reduceMotion) { _, _ in
                updateShimmerAnimation()
            }
    }

    private func updateShimmerAnimation() {
        var reset = Transaction()
        reset.disablesAnimations = true
        withTransaction(reset) {
            phase = -1
        }
        guard !reduceMotion else { return }
        withAnimation(.easeInOut(duration: 1.3).repeatForever(autoreverses: false)) {
            phase = 1
        }
    }
}

extension View {
    /// A soft light sweep across a placeholder while something loads.
    func shimmer() -> some View { modifier(Shimmer()) }
}

/// A grey rounded block for skeleton layouts.
struct SkeletonBlock: View {
    var width: CGFloat? = nil
    var height: CGFloat = 14
    var radius: CGFloat = 7

    var body: some View {
        RoundedRectangle(cornerRadius: radius)
            .fill(Color.panelHigh)
            .frame(width: width, height: height)
            .frame(maxWidth: width == nil ? .infinity : nil, alignment: .leading)
    }
}

/// Placeholder for a Home event card while Pyro connects.
struct EventCardSkeleton: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            SkeletonBlock(width: 236, height: 140, radius: 18)
            SkeletonBlock(width: 190)
            SkeletonBlock(width: 90, height: 11)
        }
        .shimmer()
        .accessibilityHidden(true)
    }
}

/// Placeholder for an Events row while Pyro connects.
struct IncidentRowSkeleton: View {
    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            SkeletonBlock(width: 60, height: 60, radius: 14)
            VStack(alignment: .leading, spacing: 8) {
                SkeletonBlock(width: 150, height: 16)
                SkeletonBlock(height: 12)
                SkeletonBlock(width: 120, height: 12)
            }
        }
        .padding(16)
        .background(Color.panel, in: .rect(cornerRadius: Radius.card))
        .shimmer()
        .accessibilityHidden(true)
    }
}

// MARK: - Launch intro

/// ~1.8 s opening: the flame glows up behind the PyroBot logo, the name slides in, then it all fades away.
struct LaunchIntro: View {
    var onFinish: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var glow = false
    @State private var logo = false
    @State private var name = false

    var body: some View {
        ZStack {
            Color.night.ignoresSafeArea()
            RadialGradient(colors: [Color.ember.opacity(0.75), Color.emberDeep.opacity(0.4), .clear],
                           center: .center, startRadius: 10, endRadius: 320)
                .scaleEffect(glow ? 1.15 : 0.4)
                .opacity(glow ? 1 : 0)
                .ignoresSafeArea()
            VStack(spacing: 22) {
                PyroFace()
                    .frame(width: 110, height: 110)
                    .scaleEffect(logo ? 1 : 0.6)
                    .blur(radius: logo ? 0 : 12)
                    .opacity(logo ? 1 : 0)
                    .shadow(color: Color.ember.opacity(0.7), radius: logo ? 34 : 0)
                Text("PyroBot")
                    .font(.system(size: 40, weight: .black))
                    .fontWidth(.compressed)
                    .tracking(name ? 1 : 12)
                    .foregroundStyle(Color.ink)
                    .opacity(name ? 1 : 0)
                    .offset(y: name ? 0 : 10)
                Text("Kitchen fire safety")
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(Color.ink2)
                    .opacity(name ? 1 : 0)
            }
        }
        .accessibilityHidden(true)
        .task {
            if reduceMotion {
                glow = true; logo = true; name = true
                try? await Task.sleep(for: .milliseconds(500))
                guard !Task.isCancelled else { return }
                onFinish()
                return
            }
            withAnimation(.easeOut(duration: 0.7)) { glow = true }
            withAnimation(.spring(duration: 0.7, bounce: 0.35).delay(0.1)) { logo = true }
            withAnimation(.spring(duration: 0.6, bounce: 0.2).delay(0.45)) { name = true }
            try? await Task.sleep(for: .milliseconds(1800))
            guard !Task.isCancelled else { return }
            onFinish()
        }
    }
}

// MARK: - Fire mode

extension PyroStore.FirePhase {
    var headline: String {
        switch self {
        case .none: ""
        case .spotted: "Fire spotted"
        case .inRange: "Stopped 0.25 ft"
        case .cleared: "Fire cleared"
        }
    }

    var detail: String {
        switch self {
        case .none: ""
        case .spotted: "Tracking flame toward the 0.25 ft (7.62 cm) stop point to place the front yellow AEGIS-DRAG blanket directly on top of the fire."
        case .inRange: "Stopped 0.25 ft (7.62 cm) camera-to-fire — front yellow AEGIS-DRAG blanket positioned directly on top of the fire. Tap Stop Pyro anytime to halt."
        case .cleared: "Check the area after the blanket pass. Is the fire completely out?"
        }
    }
}

/// Glass alert pinned to the top of every tab while a fire is being handled. Tap to open Control.
struct FireModeBanner: View {
    @Environment(PyroStore.self) private var store
    var onTap: () -> Void

    private var reinspectActive: Bool {
        store.firePhase == .cleared && store.fireReinspectNeeded
    }

    private var headline: String {
        reinspectActive ? "Inspect kitchen" : store.firePhase.headline
    }

    private var subtitle: String {
        if reinspectActive {
            return "Keeping alert active — tap for controls"
        }
        switch store.firePhase {
        case .cleared:
            return "Tap to confirm the fire is out"
        case .inRange:
            if let dist = store.formattedStandoff {
                return "0.25 ft (7.62 cm) · \(dist) · tap for controls"
            }
            return "Stopped 0.25 ft (7.62 cm) · tap for controls"
        case .spotted, .none:
            if let dist = store.formattedStandoff {
                return "\(store.readableNavAction) · \(dist)"
            }
            return store.confidence.map { "\(Int($0.rounded()))% sure · tap for controls" } ?? "Tap for controls"
        }
    }

    var body: some View {
        let phase = store.firePhase
        let isClearedReady = phase == .cleared && !reinspectActive
        Button(action: onTap) {
            HStack(spacing: 12) {
                Image(systemName: isClearedReady ? "checkmark.shield.fill" : (reinspectActive ? "exclamationmark.triangle.fill" : "flame.fill"))
                    .font(.system(size: 18, weight: .bold))
                    .foregroundStyle(.white)
                    .frame(width: 36, height: 36)
                    .background(isClearedReady ? AnyShapeStyle(Color.okGreen) : AnyShapeStyle(LinearGradient.flame), in: .circle)
                    .symbolEffect(.bounce, options: .repeat(.periodic(delay: 1.2)), isActive: !isClearedReady)
                VStack(alignment: .leading, spacing: 1) {
                    Text(headline)
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(Color.ink)
                        .contentTransition(.interpolate)
                    Text(subtitle)
                        .font(.caption)
                        .foregroundStyle(Color.ink2)
                        .contentTransition(.numericText())
                }
                Spacer(minLength: 0)
                Image(systemName: "chevron.right")
                    .font(.footnote.weight(.bold))
                    .foregroundStyle(Color.ink2)
            }
            .padding(.leading, 8)
            .padding(.trailing, 16)
            .padding(.vertical, 8)
            .glassEffect(.regular.tint((isClearedReady ? Color.okGreen : Color.ember).opacity(0.35)).interactive(), in: .capsule)
        }
        .buttonStyle(.plain)
        .animation(.spring(duration: 0.4), value: phase)
        .animation(.spring(duration: 0.4), value: store.fireReinspectNeeded)
        .accessibilityLabel("\(headline). Open controls.")
    }
}

/// Passive AEGIS-DRAG fire timeline: Spotted → 0.25 ft stop → Cleared, with live calibrated standoff ring.
struct FireProgressCard: View {
    @Environment(PyroStore.self) private var store

    private let steps: [(PyroStore.FirePhase, String, String)] = [
        (.spotted, "Spotted", "eye.fill"),
        (.inRange, "0.25 ft stop", "shield.lefthalf.filled"),
        (.cleared, "Cleared", "checkmark"),
    ]

    var body: some View {
        let phase = store.firePhase
        let reinspect = phase == .cleared && store.fireReinspectNeeded
        let isClearedReady = phase == .cleared && !reinspect
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .center, spacing: 16) {
                StandoffRingBadge(phase: phase, standoffCm: store.liveDistanceCm, reinspect: reinspect)
                    .frame(width: 78, height: 78)
                VStack(alignment: .leading, spacing: 4) {
                    Text(reinspect ? "Inspect kitchen" : phase.headline)
                        .font(.title3.weight(.bold))
                        .foregroundStyle(reinspect ? Color.amber : Color.ink)
                        .contentTransition(.interpolate)
                    Text(reinspect
                         ? "Keeping alert active — inspect kitchen for remaining heat or embers before clearing."
                         : phase.detail)
                        .font(.subheadline)
                        .foregroundStyle(Color.ink2)
                        .fixedSize(horizontal: false, vertical: true)
                    if !store.isSampleMode, store.canControl, phase != .cleared {
                        let bearingPart = store.formattedBearing.map { " · \($0)" } ?? ""
                        Text("\(store.readableNavAction) · \(store.formattedMotorLR)\(bearingPart)")
                            .font(.system(.caption2, design: .monospaced).weight(.semibold))
                            .monospacedDigit()
                            .foregroundStyle(phase == .inRange ? Color.amber : Color.pyroBlue)
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                    }
                    if let ver = store.sceneVerifier, ver.fireLevel != "none" {
                        Text("\(ver.readableClass) · \(ver.readableLevel) (\(ver.dangerPct)% danger)")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(Color.amber)
                    }
                    if !store.movementGuidance.isEmpty {
                        Text(store.movementGuidance)
                            .font(.caption)
                            .foregroundStyle(Color.ink3)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
            HStack(spacing: 0) {
                ForEach(Array(steps.enumerated()), id: \.offset) { index, step in
                    let done = phase >= step.0
                    let activeStyle: AnyShapeStyle = isClearedReady
                        ? AnyShapeStyle(Color.okGreen)
                        : AnyShapeStyle(LinearGradient.flame)
                    if index > 0 {
                        Capsule()
                            .fill(done ? activeStyle : AnyShapeStyle(Color.panelHigh))
                            .frame(height: 4)
                            .padding(.horizontal, 6)
                    }
                    VStack(spacing: 6) {
                        Image(systemName: step.2)
                            .font(.system(size: 13, weight: .bold))
                            .foregroundStyle(done ? Color.night : Color.ink3)
                            .frame(width: 32, height: 32)
                            .background(done ? activeStyle : AnyShapeStyle(Color.panelHigh), in: .circle)
                            .scaleEffect(phase == step.0 ? 1.12 : 1)
                        Text(step.1)
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(done ? Color.ink : Color.ink3)
                            .fixedSize()
                    }
                }
            }
            if phase == .cleared {
                HStack(spacing: 10) {
                    Button(store.isConfirmingFireOut ? "Confirming…" : "Yes, it's out") {
                        store.confirmFireOut(true)
                    }
                    .buttonStyle(.pyro(.primary))
                    .disabled(store.isConfirmingFireOut)
                    if reinspect {
                        Button("Dismiss") { store.dismissFireReinspect() }
                            .buttonStyle(.pyro(.quiet))
                            .disabled(store.isConfirmingFireOut)
                    } else {
                        Button("Not yet") { store.confirmFireOut(false) }
                            .buttonStyle(.pyro(.quiet))
                            .disabled(store.isConfirmingFireOut)
                    }
                }
                .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .padding(18)
        .background {
            RoundedRectangle(cornerRadius: Radius.card)
                .fill(Color.panel)
                .overlay(
                    RoundedRectangle(cornerRadius: Radius.card)
                        .strokeBorder((isClearedReady ? Color.okGreen : Color.ember).opacity(0.45), lineWidth: 1)
                )
        }
        .animation(.spring(duration: 0.5, bounce: 0.2), value: phase)
        .animation(.spring(duration: 0.4, bounce: 0.2), value: store.fireReinspectNeeded)
        .accessibilityElement(children: .contain)
    }
}

/// Circular proximity badge showing calibrated standoff distance for the passive AEGIS-DRAG front yellow blanket (0.25 ft / 7.62 cm target stop).
struct StandoffRingBadge: View {
    var phase: PyroStore.FirePhase
    var standoffCm: Double?
    var reinspect: Bool = false

    private var proximityProgress: Double {
        if phase == .cleared { return 1.0 }
        guard let cm = standoffCm, cm.isFinite, cm > 0 else {
            return phase == .inRange ? 0.9 : 0.35
        }
        // 180 cm (~6 ft) -> 0.15, <= 7.62 cm (exact 0.25 ft camera-to-fire target stop) -> 1.0
        let normalized = 1.0 - min(max((cm - 7.62) / 172.38, 0.0), 1.0)
        return max(0.15, normalized)
    }

    var body: some View {
        let isClearedReady = phase == .cleared && !reinspect
        ZStack {
            Circle()
                .fill(Color.panelHigh.opacity(0.65))
                .glassEffect(.regular, in: .circle)
            Circle()
                .inset(by: 4)
                .stroke(Color.white.opacity(0.08), lineWidth: 5)
            Circle()
                .inset(by: 4)
                .trim(from: 0, to: proximityProgress)
                .stroke(
                    isClearedReady ? AnyShapeStyle(Color.okGreen) : AnyShapeStyle(LinearGradient.flame),
                    style: StrokeStyle(lineWidth: 5, lineCap: .round)
                )
                .rotationEffect(.degrees(-90))

            if phase == .cleared && reinspect {
                VStack(spacing: 2) {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .font(.system(size: 20, weight: .bold))
                        .foregroundStyle(Color.amber)
                    Text("CHECK")
                        .font(.system(size: 9, weight: .bold, design: .monospaced))
                        .foregroundStyle(Color.amber)
                }
            } else if phase == .cleared {
                VStack(spacing: 2) {
                    Image(systemName: "checkmark.shield.fill")
                        .font(.system(size: 22, weight: .bold))
                        .foregroundStyle(Color.okGreen)
                    Text("CLEAR")
                        .font(.system(size: 9, weight: .bold, design: .monospaced))
                        .foregroundStyle(Color.okGreen)
                }
            } else if let cm = standoffCm, cm.isFinite, cm > 0 {
                let ft = cm / 30.48
                VStack(spacing: 1) {
                    Text(String(format: "%.2fft", ft))
                        .font(.system(.caption, design: .rounded).weight(.bold))
                        .monospacedDigit()
                        .lineLimit(1)
                        .minimumScaleFactor(0.75)
                        .foregroundStyle(Color.ink)
                        .contentTransition(.numericText(value: ft))
                    Text(cm < 30.0 ? String(format: "%.2f cm", cm) : "\(Int(cm.rounded())) cm")
                        .font(.system(size: 10, weight: .semibold, design: .monospaced))
                        .monospacedDigit()
                        .lineLimit(1)
                        .minimumScaleFactor(0.75)
                        .foregroundStyle(phase == .inRange ? Color.amber : Color.ink2)
                }
            } else {
                VStack(spacing: 2) {
                    Image(systemName: "flame.fill")
                        .font(.system(size: 20, weight: .bold))
                        .foregroundStyle(Color.amber)
                    Text("0.25 FT")
                        .font(.system(size: 9, weight: .bold, design: .monospaced))
                        .foregroundStyle(Color.ink2)
                }
            }
        }
        .animation(.spring(duration: 0.5), value: proximityProgress)
        .accessibilityElement()
        .accessibilityLabel(accessibilityText)
    }

    private var accessibilityText: String {
        if phase == .cleared && reinspect { return "Alert active, inspect kitchen for embers" }
        if phase == .cleared { return "Fire cleared by passive AEGIS-DRAG front yellow blanket" }
        if let cm = standoffCm, cm.isFinite, cm > 0 {
            return cm < 30.0
                ? String(format: "Fire standoff %.2f feet, %.2f centimeters, target stop 0.25 feet, 7.62 centimeters", cm / 30.48, cm)
                : String(format: "Fire standoff %.2f feet, %.0f centimeters, target stop 0.25 feet, 7.62 centimeters", cm / 30.48, cm)
        }
        return "AEGIS-DRAG passive front yellow fire blanket, 0.25 feet, 7.62 centimeters stop target"
    }
}
