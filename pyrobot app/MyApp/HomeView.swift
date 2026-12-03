import SwiftUI

/// Home: is the kitchen OK, is Pyro ready, what happened last.
struct HomeView: View {
    @Environment(PyroStore.self) private var store
    @Binding var tab: AppTab
    @Binding var showSettings: Bool
    @Binding var showPairing: Bool

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 24) {
                    statusPanel
                    recentEvents
                    Text("PyroBot helps with small, contained fires only. It never replaces your extinguishers, hood system or sprinklers. For a big fire, get everyone out and call 911.")
                        .font(.footnote)
                        .foregroundStyle(Color.ink3)
                }
                .padding(.horizontal, 16)
                .padding(.top, 8)
                .padding(.bottom, 24)
            }
            .pyroScreen("PyroBot")
            .inlineTitle()
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Button("Settings", systemImage: "gearshape") { showSettings = true }
                        .tint(Color.ink2)
                }
            }
        }
    }

    // MARK: The one bright element: the kitchen's state

    private var headline: String {
        guard store.canControl else { return "Pyro isn't connected" }
        if store.manualStop { return "Pyro is stopped" }
        return store.fireActive ? "Fire in the kitchen" : "Kitchen is clear"
    }

    private var statusPanel: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 8) {
                Text(headline)
                    .font(.system(size: 30, weight: .semibold))
                    .foregroundStyle(store.fireActive ? Color.pyroOrange : Color.ink)
                    .contentTransition(.opacity)
                StatusLine()
            }

            if !store.canControl {
                Text(store.notReadyReason)
                    .font(.subheadline)
                    .foregroundStyle(Color.ink2)
            }

            if store.link == .notPaired {
                Button("Pair the robot") { showPairing = true }
                    .buttonStyle(.pyro(.primary))
            } else if store.fireActive {
                Button {
                    tab = .control
                } label: {
                    Label("Go to controls", systemImage: "flame")
                }
                .buttonStyle(.pyro(.accent))
            } else {
                Button("Open controls") { tab = .control }
                    .buttonStyle(.pyro(.primary))
            }
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.panel, in: .rect(cornerRadius: Radius.card))
        .overlay(
            RoundedRectangle(cornerRadius: Radius.card)
                .strokeBorder(store.fireActive ? Color.pyroOrange.opacity(0.6) : Color.line)
        )
        .animation(.easeOut(duration: 0.2), value: headline)
    }

    // MARK: Recent events

    private var recentEvents: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("Recent events")
                    .font(.headline)
                    .foregroundStyle(Color.ink)
                Spacer()
                Button("See all") { tab = .events }
                    .font(.subheadline)
                    .tint(Color.pyroBlue)
            }
            Panel(padding: 0) {
                VStack(spacing: 0) {
                    let recent = Array(store.incidents.prefix(3))
                    ForEach(recent) { incident in
                        IncidentRow(incident: incident)
                            .padding(16)
                        if incident.id != recent.last?.id {
                            Rectangle().fill(Color.line).frame(height: 1).padding(.leading, 36)
                        }
                    }
                }
            }
            if store.incidents.contains(where: \.isSample) {
                Text("Sample events. Real ones appear once Pyro is connected.")
                    .font(.footnote)
                    .foregroundStyle(Color.ink3)
            }
        }
    }
}

/// One line in an event list: a dot for the kind, what happened, when.
struct IncidentRow: View {
    var incident: Incident
    /// Show the one-line safety tip for the guessed fire type (Events screen).
    var showTip = false

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Circle()
                .fill(incident.tint)
                .frame(width: 8, height: 8)
            VStack(alignment: .leading, spacing: 2) {
                HStack(alignment: .firstTextBaseline) {
                    Text("\(incident.kind.rawValue) · \(incident.place)")
                        .font(.body.weight(.medium))
                        .foregroundStyle(Color.ink)
                    Spacer(minLength: 8)
                    Text(incident.date, format: .relative(presentation: .named))
                        .font(.system(.caption, design: .monospaced))
                        .foregroundStyle(Color.ink3)
                }
                Text(incident.note)
                    .font(.subheadline)
                    .foregroundStyle(Color.ink2)
                if let type = incident.fireType {
                    FireTypeChip(type: type, agreement: incident.fireTypeAgreement)
                        .padding(.top, 4)
                    if showTip {
                        Text(FireTypeGuess.tip(type))
                            .font(.footnote)
                            .foregroundStyle(Color.ink2)
                            .fixedSize(horizontal: false, vertical: true)
                            .padding(.top, 2)
                    }
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// "Grease fire · AI guess" chip. The guess is information only and never controls the robot.
struct FireTypeChip: View {
    var type: String
    var agreement: String?

    var body: some View {
        HStack(spacing: 6) {
            Text(FireTypeGuess.label(type))
                .font(.caption.weight(.semibold))
                .foregroundStyle(type == "unknown" ? Color.ink2 : Color.pyroOrange)
                .padding(.horizontal, 8)
                .padding(.vertical, 3)
                .background(Color.panelHigh, in: Capsule())
            Text(agreement.map { "AI guess, not verified · \($0) frames" } ?? "AI guess, not verified")
                .font(.caption2)
                .foregroundStyle(Color.ink3)
        }
        .accessibilityLabel("\(FireTypeGuess.label(type)). AI guess, not verified.")
    }
}

#Preview {
    HomeView(tab: .constant(.home), showSettings: .constant(false), showPairing: .constant(false))
        .environment(PyroStore())
}
