import SwiftUI

/// Home: is the kitchen OK, is Pyro ready, what happened last. Apple TV-style poster hero.
struct HomeView: View {
    @Environment(PyroStore.self) private var store
    @Binding var tab: AppTab
    @Binding var showSettings: Bool
    @Binding var showPairing: Bool

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 28) {
                    hero
                    if store.firePhase != .none {
                        FireProgressCard()
                            .padding(.horizontal, 20)
                            .transition(.move(edge: .top).combined(with: .opacity))
                    } else {
                        aegisDragStrip
                            .padding(.horizontal, 20)
                            .riseIn(delay: 0.3)
                    }
                    roverTwinSection
                        .padding(.horizontal, 20)
                        .riseIn(delay: 0.32)
                    simulatorLaunchCard
                        .padding(.horizontal, 20)
                        .riseIn(delay: 0.35)
                    recentEvents
                        .riseIn(delay: 0.38)
                    Text("PyroBot helps with small, contained fires only. It never replaces your extinguishers, hood system or sprinklers. For a big fire, get everyone out and call 911.")
                        .font(.footnote)
                        .foregroundStyle(Color.ink3)
                        .padding(.horizontal, 20)
                        .padding(.bottom, 24)
                }
            }
            .ignoresSafeArea(edges: .top)
            .background(Color.night.ignoresSafeArea())
            .animation(.spring(duration: 0.5, bounce: 0.2), value: store.firePhase)
            .overlay(alignment: .top) { topBar }
            .toolbar(.hidden, for: .navigationBar)
        }
    }

    // MARK: Hero

    private var showLiveFire: Bool { !store.isSampleMode && store.canControl && store.fireActive }

    private var headline: String {
        if store.isSampleMode { return "Kitchen is clear" }
        if store.manualStop { return "Pyro is stopped" }
        switch store.firePhase {
        case .none: return "Kitchen is clear"
        case .spotted: return "Fire in the kitchen"
        case .inRange: return "Stopped 0.25 ft"
        case .cleared: return store.fireReinspectNeeded ? "Inspect kitchen" : "Fire cleared"
        }
    }

    private var badge: String {
        if store.isSampleMode { return "Sample" }
        switch store.firePhase {
        case .inRange: return "0.25 ft · 7.62 cm"
        case .spotted: return "Fire now"
        case .cleared: return store.fireReinspectNeeded ? "Alert active" : "Confirm fire out"
        case .none:
            if store.canControl { return store.isSimulator ? "Live · simulator" : "Live" }
            if store.link == .connecting { return "Connecting" }
            return store.link == .notPaired ? "Not paired" : "Offline"
        }
    }

    private var heat: Double {
        if showLiveFire { return 1 }
        return (store.canControl || store.isSampleMode) ? 0.4 : 0.15
    }

    private var hero: some View {
        ZStack(alignment: .bottom) {
            FlameBackdrop(heat: heat)

            VStack(spacing: 16) {
                PyroFace()
                    .frame(width: 92, height: 92)
                    .padding(22)
                    .glassEffect(.regular.tint(Color.pyroOrange.opacity(0.25)), in: .rect(cornerRadius: 34))
                    .shadow(color: Color.ember.opacity(showLiveFire ? 0.9 : 0.5), radius: showLiveFire ? 44 : 30, y: 10)
                    .phaseAnimator([false, true], trigger: showLiveFire) { logo, lifted in
                        logo.scaleEffect(lifted || !showLiveFire ? 1 : 1.06)
                    } animation: { _ in .spring(duration: 0.35, bounce: 0.5) }
                    .padding(.bottom, 24)
                    .riseIn()

                HeroBadge(text: badge)
                    .contentTransition(.interpolate)
                    .riseIn(delay: 0.08)
                HeroTitle(text: headline, color: showLiveFire ? .amber : .ink)
                    .riseIn(delay: 0.14)
                StatusLine()
                    .riseIn(delay: 0.2)

                if store.isSampleMode {
                    Text("Previewing sample kitchen telemetry. Switch to Live for your Arduino UNO Q.")
                        .font(.subheadline)
                        .foregroundStyle(Color.ink2)
                        .multilineTextAlignment(.center)
                } else if !store.canControl {
                    Text(store.notReadyReason)
                        .font(.subheadline)
                        .foregroundStyle(Color.ink2)
                        .multilineTextAlignment(.center)
                } else if let summary = store.liveVisionSummary {
                    VStack(spacing: 4) {
                        Text(summary)
                            .font(.subheadline)
                            .foregroundStyle(showLiveFire ? Color.amber : Color.ink2)
                            .multilineTextAlignment(.center)
                            .lineLimit(2)
                        if let ver = store.sceneVerifier, showLiveFire || ver.sceneClass != "no_fire" {
                            Text("\(ver.readableClass) · \(ver.readableLevel) · \(ver.dangerPct)% danger")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(Color.ink2)
                                .multilineTextAlignment(.center)
                        } else if let obstacles = store.obstacleSummary {
                            Text("Path: \(obstacles)")
                                .font(.caption)
                                .foregroundStyle(Color.ink3)
                                .multilineTextAlignment(.center)
                        }
                    }
                }

                HStack(spacing: 14) {
                    mainButton
                    GlassCircleButton(systemImage: "bubble.left.and.text.bubble.right.fill", label: "Ask Pyro") {
                        tab = .pyro
                    }
                }
                .padding(.top, 6)
                .riseIn(delay: 0.26)
            }
            .padding(.horizontal, 32)
            .padding(.bottom, 8)
        }
        .frame(height: 640)
        .animation(.easeOut(duration: 0.3), value: headline)
    }

    private var aegisStatusPill: (label: String, tint: Color) {
        if store.isSampleMode { return ("SAMPLE", .pyroOrange) }
        if !store.canControl { return (store.link == .connecting ? "SEARCHING" : "STANDBY", .ink3) }
        if store.manualStop { return ("HALTED", .stopRed) }
        return ("PASSIVE READY", .okGreen)
    }

    private var aegisDragStrip: some View {
        let status = aegisStatusPill
        let subtitle: String = {
            if !store.isSampleMode, store.canControl, (store.motorLeftPct != 0 || store.motorRightPct != 0) {
                return "\(store.readableNavAction) · \(store.formattedMotorLR) · Yellow blanket & red gantry"
            }
            if !store.isSampleMode, store.canControl, let dist = store.formattedLiveDistance {
                return "Yellow passive fire blanket & red gantry · 0.25 ft (7.62 cm) stop · \(dist) · \(store.sensitivity.percentLabel) AI"
            }
            return "Yellow passive fire blanket & red gantry · 0.25 ft (7.62 cm) stop · \(store.sensitivity.percentLabel) AI · 0 motors"
        }()
        return HStack(spacing: 14) {
            Image(systemName: "shield.lefthalf.filled")
                .font(.system(size: 20, weight: .bold))
                .foregroundStyle(.white)
                .frame(width: 46, height: 46)
                .background(LinearGradient.flame, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            VStack(alignment: .leading, spacing: 2) {
                Text("AEGIS-DRAG Passive Blanket")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(Color.ink)
                Text(subtitle)
                    .font(.caption)
                    .foregroundStyle(Color.ink2)
                    .lineLimit(3)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 8)
            HStack(spacing: 5) {
                Circle()
                    .fill(status.tint)
                    .frame(width: 6, height: 6)
                Text(status.label)
                    .font(.system(size: 10, weight: .bold, design: .monospaced))
                    .foregroundStyle(status.tint == .ink3 ? Color.ink2 : status.tint)
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .glassEffect(.clear, in: .capsule)
            .overlay(Capsule().strokeBorder(status.tint.opacity(0.35), lineWidth: 1))
        }
        .padding(14)
        .background(Color.panel, in: RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Radius.card, style: .continuous).strokeBorder(Color.line, lineWidth: 1))
        .accessibilityElement(children: .combine)
        .accessibilityLabel("AEGIS-DRAG Passive Blanket, \(subtitle), \(status.label)")
    }

    private var roverTwinSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                SectionHeader(title: "Interactive 3D Rover Twin")
                Spacer(minLength: 4)
                Button {
                    tab = .control
                } label: {
                    HStack(spacing: 4) {
                        Text("Drive")
                            .font(.caption.weight(.semibold))
                        Image(systemName: "chevron.right")
                            .font(.caption2.weight(.bold))
                    }
                    .foregroundStyle(Color.pyroBlue)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .glassEffect(.regular.interactive(), in: .capsule)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Open live controls for PyroBot")
            }

            PyroBot3DCard(
                motorLeftPct: store.isSampleMode ? 0 : store.motorLeftPct,
                motorRightPct: store.isSampleMode ? 0 : store.motorRightPct,
                fireActive: !store.isSampleMode && store.canControl && store.fireActive,
                manualStop: !store.isSampleMode && store.manualStop,
                standoffText: store.isSampleMode ? "0.25 ft (7.62 cm) · Sample" : store.formattedLiveDistance,
                interactive: true,
                height: 250,
                showcaseSpin: true
            )

            Text("Freenove 4WD chassis · crimson 3D-printed truss gantry · front yellow passive fire blanket · drag to orbit.")
                .font(.caption)
                .foregroundStyle(Color.ink3)
        }
    }

    private var simulatorLaunchCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: "cube.transparent.fill")
                    .font(.system(size: 22, weight: .bold))
                    .foregroundStyle(.white)
                    .frame(width: 48, height: 48)
                    .background(
                        LinearGradient(
                            colors: [.pyroBlue, Color(hex: 0x015D8F)],
                            startPoint: .topLeading,
                            endPoint: .bottomTrailing
                        ),
                        in: RoundedRectangle(cornerRadius: 14, style: .continuous)
                    )
                    .shadow(color: Color.pyroBlue.opacity(0.4), radius: 10, y: 4)

                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 6) {
                        Text("Physics Simulator")
                            .font(.headline)
                            .foregroundStyle(Color.ink)
                        Text("CAD · RAPIER 3D")
                            .font(.system(size: 9, weight: .bold, design: .monospaced))
                            .foregroundStyle(Color.pyroBlue)
                            .padding(.horizontal, 7)
                            .padding(.vertical, 3)
                            .glassEffect(.clear, in: .capsule)
                            .overlay(Capsule().strokeBorder(Color.pyroBlue.opacity(0.35), lineWidth: 0.75))
                    }
                    Text("Run the CAD-exact passive yellow AEGIS-DRAG blanket sweep and inspect the 9-part Bambu X2D chassis analysis.")
                        .font(.caption)
                        .foregroundStyle(Color.ink2)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }

            HStack(spacing: 8) {
                simulatorSpecPill(icon: "flame.fill", text: "Fire Sweep", tint: .pyroOrange)
                simulatorSpecPill(icon: "square.stack.3d.up.fill", text: "9-Part X2D", tint: .pyroBlue)
                simulatorSpecPill(icon: "gauge.with.dots.needle.33percent", text: "≤ 70% CPU", tint: .okGreen)
            }

            Button {
                tab = .simulator
            } label: {
                HStack(spacing: 8) {
                    Image(systemName: "cube.transparent.fill")
                    Text("Launch Sim")
                    Spacer(minLength: 4)
                    Image(systemName: "chevron.right")
                        .font(.subheadline.weight(.bold))
                }
            }
            .buttonStyle(.pyro(.brand))
            .accessibilityLabel("Launch Physics Simulator")
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background {
            ZStack(alignment: .topTrailing) {
                Color.panel
                RadialGradient(
                    colors: [
                        Color.pyroBlue.opacity(0.18),
                        Color.pyroOrange.opacity(0.08),
                        .clear,
                    ],
                    center: .topTrailing,
                    startRadius: 10,
                    endRadius: 210
                )
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: Radius.card, style: .continuous)
                .strokeBorder(Color.pyroBlue.opacity(0.28), lineWidth: 1)
        )
    }

    private func simulatorSpecPill(icon: String, text: String, tint: Color) -> some View {
        HStack(spacing: 4) {
            Image(systemName: icon)
                .font(.system(size: 10, weight: .semibold))
                .foregroundStyle(tint)
            Text(text)
                .font(.system(size: 10, weight: .semibold, design: .monospaced))
                .foregroundStyle(Color.ink2)
                .lineLimit(1)
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 5)
        .glassEffect(.clear, in: .capsule)
        .overlay(Capsule().strokeBorder(Color.white.opacity(0.12), lineWidth: 0.75))
    }

    @ViewBuilder
    private var mainButton: some View {
        if store.isSampleMode {
            Button { store.dataMode = .live } label: {
                Label("Switch to Live", systemImage: "dot.radiowaves.left.and.right")
            }
            .buttonStyle(.pyro(.brand))
        } else if store.link == .notPaired {
            if store.role == .guest {
                Button {} label: {
                    Label("Ask staff to pair", systemImage: "lock.fill")
                }
                .buttonStyle(.pyro(.quiet))
                .disabled(true)
                .opacity(0.55)
            } else {
                Button { showPairing = true } label: {
                    Label("Pair the robot", systemImage: "qrcode.viewfinder")
                }
                .buttonStyle(.pyro(.primary))
            }
        } else if store.firePhase == .cleared {
            Button { tab = .control } label: {
                Label(store.fireReinspectNeeded ? "Inspect kitchen" : "Confirm fire out",
                      systemImage: store.fireReinspectNeeded ? "exclamationmark.triangle.fill" : "checkmark.shield.fill")
            }
            .buttonStyle(.pyro(store.fireReinspectNeeded ? .accent : .go))
        } else if showLiveFire {
            Button { tab = .control } label: {
                Label("Go to controls", systemImage: "flame.fill")
            }
            .buttonStyle(.pyro(.accent))
        } else {
            Button { tab = .control } label: {
                Label("Open controls", systemImage: "play.fill")
            }
            .buttonStyle(.pyro(.primary))
        }
    }

    /// "PyroBot" large title + quick Live/Sample toggle + glass settings circle, floating over the hero.
    private var topBar: some View {
        HStack(spacing: 10) {
            Text("PyroBot")
                .font(.largeTitle.weight(.bold))
                .foregroundStyle(Color.ink)
                .shadow(color: .black.opacity(0.3), radius: 8, y: 2)
            Spacer()
            Button {
                store.dataMode = (store.dataMode == .live) ? .sample : .live
            } label: {
                HStack(spacing: 5) {
                    Circle()
                        .fill(store.dataMode == .live ? Color.pyroBlue : Color.pyroOrange)
                        .frame(width: 7, height: 7)
                    Text(store.dataMode.rawValue)
                        .font(.caption.weight(.bold))
                        .foregroundStyle(Color.ink)
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .glassEffect(.regular.interactive(), in: .capsule)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Switch between Live and Sample mode. Currently \(store.dataMode.rawValue).")
            GlassCircleButton(systemImage: "gearshape.fill", label: "Settings", size: 48) {
                showSettings = true
            }
        }
        .padding(.horizontal, 20)
        .padding(.top, 4)
    }

    // MARK: Recent events (Apple TV row)

    private var recentEvents: some View {
        VStack(alignment: .leading, spacing: 14) {
            SectionHeader(title: "Recent events") { tab = .events }
                .padding(.horizontal, 20)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 14) {
                    if store.link == .connecting && !store.isSampleMode {
                        ForEach(0..<3, id: \.self) { _ in EventCardSkeleton() }
                    } else {
                        ForEach(Array(store.displayedIncidents.prefix(6).enumerated()), id: \.element.id) { index, incident in
                            EventCard(incident: incident)
                                .riseIn(delay: 0.4 + Double(index) * 0.06)
                                .scrollTransition(axis: .horizontal) { card, phase in
                                    card.scaleEffect(phase.isIdentity ? 1 : 0.94)
                                        .opacity(phase.isIdentity ? 1 : 0.7)
                                }
                        }
                    }
                }
                .padding(.horizontal, 20)
                .scrollTargetLayout()
            }
            .scrollTargetBehavior(.viewAligned)
        }
        .animation(.easeOut(duration: 0.3), value: store.link)
    }
}

// MARK: - Event pieces

extension Incident {
    var symbol: String {
        switch kind {
        case .fire: isDetection ? "flame.fill" : "flame"
        case .smoke: "smoke.fill"
        case .stop: "stop.fill"
        case .info: "info.circle.fill"
        }
    }

    /// Poster colours per kind: flame for fire, red for stop, ash for smoke.
    var posterColors: [Color] {
        switch kind {
        case .fire: [.amber, .pyroOrange, .ember, .emberDeep]
        case .stop: [Color(hex: 0xF2686C), .stopRed, Color(hex: 0x5C1214)]
        case .smoke, .info: [Color(hex: 0x8A949B), Color(hex: 0x3B4248), Color(hex: 0x15191C)]
        }
    }
}

/// Poster-style card for the Home row.
struct EventCard: View {
    var incident: Incident

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            ZStack(alignment: .bottomLeading) {
                LinearGradient(colors: incident.posterColors, startPoint: .topTrailing, endPoint: .bottomLeading)
                Image(systemName: incident.symbol)
                    .font(.system(size: 64, weight: .bold))
                    .foregroundStyle(.white.opacity(0.22))
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
                    .padding(14)
                VStack(alignment: .leading, spacing: 2) {
                    Text(incident.kind.rawValue.uppercased())
                        .font(.system(size: 30, weight: .black))
                        .fontWidth(.compressed)
                        .foregroundStyle(.white)
                    Text(incident.place)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.white.opacity(0.8))
                }
                .padding(14)
            }
            .frame(width: 236, height: 140)
            .clipShape(.rect(cornerRadius: 18))

            VStack(alignment: .leading, spacing: 4) {
                Text(incident.note)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(Color.ink)
                    .lineLimit(2, reservesSpace: true)
                Text(incident.date, format: .relative(presentation: .named))
                    .font(.caption)
                    .foregroundStyle(Color.ink3)
            }
            .frame(width: 236, alignment: .leading)
        }
        .accessibilityElement(children: .combine)
    }
}

/// One row in the Events list: a poster tile for the kind, what happened, when.
struct IncidentRow: View {
    var incident: Incident
    var showTip = false

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            Image(systemName: incident.symbol)
                .font(.system(size: 24, weight: .bold))
                .foregroundStyle(.white)
                .frame(width: 60, height: 60)
                .background(LinearGradient(colors: incident.posterColors, startPoint: .topTrailing, endPoint: .bottomLeading),
                            in: .rect(cornerRadius: 14))
            VStack(alignment: .leading, spacing: 3) {
                HStack(alignment: .firstTextBaseline) {
                    Text("\(incident.kind.rawValue) · \(incident.place)")
                        .font(.headline)
                        .foregroundStyle(Color.ink)
                    Spacer(minLength: 8)
                    Text(incident.date, format: .relative(presentation: .named))
                        .font(.caption)
                        .foregroundStyle(Color.ink3)
                }
                Text(incident.note)
                    .font(.subheadline)
                    .foregroundStyle(Color.ink2)
                if let verifierSummary {
                    Text(verifierSummary)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(Color.pyroOrange)
                }
                if let contextTip {
                    Text(contextTip)
                        .font(.caption)
                        .foregroundStyle(Color.ink3)
                        .padding(.top, 2)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }

    private var contextTip: String? {
        guard showTip else { return nil }
        switch incident.kind {
        case .fire:
            return incident.isDetection
                ? "Inspect the area after the AEGIS-DRAG blanket pass and call 911 if flames spread."
                : "Small contained fire logged. Confirm the area stays cool."
        case .smoke:
            return "PyroBot holds back on smoke alone — check vents, fryers, or appliances."
        case .stop:
            return "Motors paused for safety. Clear obstacles before resuming."
        case .info:
            return "Operational note recorded by PyroBot."
        }
    }

    private var verifierSummary: String? {
        var parts: [String] = []
        if let level = incident.fireLevel, !level.isEmpty { parts.append("Level: \(level)") }
        if let pct = incident.dangerPct { parts.append("\(pct)% danger") }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }
}

#Preview {
    HomeView(tab: .constant(.home), showSettings: .constant(false), showPairing: .constant(false))
        .environment(PyroStore())
}
