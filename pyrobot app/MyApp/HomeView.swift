import SwiftUI

struct HomeView: View {
    @Environment(PyroStore.self) private var store
    @Binding var tab: AppTab

    var body: some View {
        NavigationStack {
            List {
                Section {
                    StatusCard()
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                }

                if let alert = store.activeAlert {
                    Section("Needs attention") {
                        Label {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("\(alert.kind.rawValue) at the \(alert.zone.rawValue)")
                                    .font(.headline)
                                Text(alert.note).font(.subheadline).foregroundStyle(.secondary)
                            }
                        } icon: {
                            Image(systemName: alert.symbol).foregroundStyle(alert.tint)
                        }
                        Button("Mark as safe", systemImage: "checkmark.circle") { store.clearAlert() }
                        Button("Open robot controls", systemImage: "gamecontroller") { tab = .control }
                    }
                }

                Section("Quick actions") {
                    Button("Ask Pyro", systemImage: "bubble.left.and.bubble.right") { tab = .chat }
                    Menu {
                        ForEach(Zone.allCases) { zone in
                            Button(zone.rawValue, systemImage: zone.symbol) { store.go(to: zone) }
                        }
                    } label: {
                        Label("Send Pyro to a station", systemImage: "location")
                    }
                    Button("Start patrol", systemImage: "figure.walk.motion") { store.startPatrol() }
                    Button("Return to dock", systemImage: "bolt.batteryblock") { store.dock() }
                }

                Section("Recent events") {
                    if store.incidents.isEmpty {
                        Text("No events yet").foregroundStyle(.secondary)
                    }
                    ForEach(store.incidents) { incident in
                        IncidentRow(incident: incident)
                    }
                }

                Section {
                    Button("Test a smoke alert", systemImage: "smoke") { store.simulateSmokeAlert() }
                } footer: {
                    Text("PyroBot helps with small, contained fires only. It never replaces your extinguishers, hood system or sprinklers. For a big fire, get everyone out and call 911.")
                }
            }
            .navigationTitle("PyroBot")
            .animation(.default, value: store.activeAlert?.id)
        }
    }
}

private struct StatusCard: View {
    @Environment(PyroStore.self) private var store

    var body: some View {
        let clear = store.kitchenIsClear

        VStack(spacing: 16) {
            Image(systemName: clear ? "checkmark.shield.fill" : "exclamationmark.triangle.fill")
                .font(.system(size: 52))
                .foregroundStyle(clear ? Color.green : Color.orange)
                .symbolEffect(.bounce, value: clear)
                .contentTransition(.symbolEffect(.replace))
                .accessibilityHidden(true)

            VStack(spacing: 4) {
                Text(clear ? "Kitchen is clear" : "Pyro is checking")
                    .font(.title2.bold())
                Text(clear ? "No fire or smoke right now." : "Something was spotted. Stay alert.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }

            HStack(spacing: 0) {
                StatTile(title: "Status", value: store.mode.rawValue, symbol: store.mode.symbol)
                Divider().frame(height: 36)
                StatTile(title: "Location", value: store.zone.rawValue, symbol: store.zone.symbol)
                Divider().frame(height: 36)
                StatTile(title: "Battery", value: "\(Int(store.battery * 100))%", symbol: "battery.75percent")
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 24)
        .padding(.horizontal, 12)
        .background(.background.secondary, in: .rect(cornerRadius: 26))
        .accessibilityElement(children: .combine)
    }
}

private struct StatTile: View {
    var title: String
    var value: String
    var symbol: String

    var body: some View {
        VStack(spacing: 4) {
            Image(systemName: symbol)
                .font(.body)
                .foregroundStyle(.tint)
            Text(value)
                .font(.subheadline.weight(.semibold))
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            Text(title)
                .font(.caption)
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
    }
}

struct IncidentRow: View {
    var incident: Incident

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: incident.symbol)
                .foregroundStyle(incident.tint)
                .frame(width: 28)
            VStack(alignment: .leading, spacing: 2) {
                HStack {
                    Text("\(incident.kind.rawValue) · \(incident.zone.rawValue)")
                        .font(.headline)
                    Spacer()
                    Text(incident.date, format: .relative(presentation: .named))
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Text(incident.note)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 2)
    }
}

#Preview {
    HomeView(tab: .constant(.home))
        .environment(PyroStore())
}
