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
                withAnimation(.easeInOut(duration: 1.3).repeatForever(autoreverses: false)) { phase = 1 }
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
                onFinish()
                return
            }
            withAnimation(.easeOut(duration: 0.7)) { glow = true }
            withAnimation(.spring(duration: 0.7, bounce: 0.35).delay(0.1)) { logo = true }
            withAnimation(.spring(duration: 0.6, bounce: 0.2).delay(0.45)) { name = true }
            try? await Task.sleep(for: .milliseconds(1800))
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
        case .laying: "Laying the blanket"
        case .blanketDown: "Blanket is down"
        }
    }

    var detail: String {
        switch self {
        case .none: ""
        case .spotted: "Pyro lays the blanket on its own when it's over 80% sure."
        case .laying: "The arm is swinging over the fire. Tap Stop Pyro to halt it."
        case .blanketDown: "Check the pan. Is the fire out?"
        }
    }
}

/// Glass alert pinned to the top of every tab while a fire is being handled. Tap to open Control.
struct FireModeBanner: View {
    @Environment(PyroStore.self) private var store
    var onTap: () -> Void

    var body: some View {
        let phase = store.firePhase
        Button(action: onTap) {
            HStack(spacing: 12) {
                Image(systemName: "flame.fill")
                    .font(.system(size: 18, weight: .bold))
                    .foregroundStyle(.white)
                    .frame(width: 36, height: 36)
                    .background(LinearGradient.flame, in: .circle)
                    .symbolEffect(.bounce, options: .repeat(.periodic(delay: 1.2)), isActive: phase != .blanketDown)
                VStack(alignment: .leading, spacing: 1) {
                    Text(phase.headline)
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(Color.ink)
                        .contentTransition(.interpolate)
                    Text(phase != .blanketDown ? store.confidence.map { "\(Int($0.rounded()))% sure · tap for controls" } ?? "Tap for controls" : "Tap to check it's out")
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
            .glassEffect(.regular.tint(Color.ember.opacity(0.35)).interactive(), in: .capsule)
        }
        .buttonStyle(.plain)
        .animation(.spring(duration: 0.4), value: phase)
        .accessibilityLabel("\(phase.headline). Open controls.")
    }
}

/// The fire timeline: Spotted → Laying blanket → Blanket down, with the arm angle as a live gauge.
struct FireProgressCard: View {
    @Environment(PyroStore.self) private var store

    private let steps: [(PyroStore.FirePhase, String, String)] = [
        (.spotted, "Spotted", "eye.fill"),
        (.laying, "Laying", "arrow.uturn.down"),
        (.blanketDown, "Blanket down", "checkmark"),
    ]

    var body: some View {
        let phase = store.firePhase
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .center, spacing: 16) {
                ArmGauge(angle: store.armAngle ?? (phase == .blanketDown ? 180 : 0))
                    .frame(width: 92, height: 56)
                VStack(alignment: .leading, spacing: 4) {
                    Text(phase.headline)
                        .font(.title3.weight(.bold))
                        .foregroundStyle(Color.ink)
                        .contentTransition(.interpolate)
                    Text(phase.detail)
                        .font(.subheadline)
                        .foregroundStyle(Color.ink2)
                        .fixedSize(horizontal: false, vertical: true)
                    if let ver = store.sceneVerifier, ver.fireLevel != "none" {
                        Text("\(ver.readableClass) · \(ver.readableLevel) (\(ver.dangerPct)% danger)")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(Color.amber)
                    }
                    if !store.personClear {
                        Text("HOLD — Person detected nearby. Blanket blocked.")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(Color.stopRed)
                    } else if !store.movementGuidance.isEmpty {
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
                    if index > 0 {
                        Capsule()
                            .fill(done ? AnyShapeStyle(LinearGradient.flame) : AnyShapeStyle(Color.panelHigh))
                            .frame(height: 4)
                            .padding(.horizontal, 6)
                    }
                    VStack(spacing: 6) {
                        Image(systemName: step.2)
                            .font(.system(size: 13, weight: .bold))
                            .foregroundStyle(done ? Color.night : Color.ink3)
                            .frame(width: 32, height: 32)
                            .background(done ? AnyShapeStyle(LinearGradient.flame) : AnyShapeStyle(Color.panelHigh), in: .circle)
                            .scaleEffect(phase == step.0 ? 1.12 : 1)
                        Text(step.1)
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(done ? Color.ink : Color.ink3)
                            .fixedSize()
                    }
                }
            }
            if phase == .blanketDown {
                HStack(spacing: 10) {
                    Button("Yes, it's out") { store.confirmFireOut(true) }
                        .buttonStyle(.pyro(.primary))
                    Button("Not yet") { store.confirmFireOut(false) }
                        .buttonStyle(.pyro(.quiet))
                }
                .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .padding(18)
        .background {
            RoundedRectangle(cornerRadius: Radius.card)
                .fill(Color.panel)
                .overlay(RoundedRectangle(cornerRadius: Radius.card).strokeBorder(Color.ember.opacity(0.45), lineWidth: 1))
        }
        .animation(.spring(duration: 0.5, bounce: 0.2), value: phase)
        .accessibilityElement(children: .contain)
    }
}

/// Half-circle gauge of the blanket arm: 0° stowed → 180° laid.
struct ArmGauge: View {
    var angle: Double

    var body: some View {
        let progress = min(max(angle / 180, 0), 1)
        ZStack(alignment: .bottom) {
            HalfArc().stroke(Color.panelHigh, style: StrokeStyle(lineWidth: 8, lineCap: .round))
            HalfArc().trim(from: 0, to: progress)
                .stroke(LinearGradient.flame, style: StrokeStyle(lineWidth: 8, lineCap: .round))
            Text("\(Int(angle.rounded()))°")
                .font(.system(.headline, design: .rounded).weight(.bold))
                .monospacedDigit()
                .foregroundStyle(Color.ink)
                .contentTransition(.numericText(value: angle))
        }
        .animation(.spring(duration: 0.6), value: angle)
        .accessibilityElement()
        .accessibilityLabel("Blanket arm at \(Int(angle)) degrees")
    }
}

private struct HalfArc: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        let radius = min(rect.width / 2, rect.height) - 4
        path.addArc(center: CGPoint(x: rect.midX, y: rect.maxY - 4), radius: radius,
                    startAngle: .degrees(180), endAngle: .degrees(0), clockwise: false)
        return path
    }
}
