import SwiftUI

// MARK: - Events (like an inbox of everything Pyro saw)

struct EventsView: View {
    @Environment(PyroStore.self) private var store
    @State private var filter = "All"

    private var shown: [Incident] {
        store.incidents.filter { filter == "All" || $0.kind.rawValue == filter }
    }

    var body: some View {
        NavigationStack {
            List {
                Picker("Show", selection: $filter) {
                    Text("All").tag("All")
                    Text("Fire").tag("Fire")
                    Text("Smoke").tag("Smoke")
                }
                .pickerStyle(.segmented)
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets())

                if shown.isEmpty {
                    ContentUnavailableView("No events", systemImage: "tray",
                                           description: Text("Pyro hasn't seen any \(filter == "All" ? "" : filter.lowercased() + " ")events."))
                } else {
                    ForEach(shown) { incident in
                        IncidentRow(incident: incident).padding(.vertical, 4)
                    }
                }
            }
            .navigationTitle("Events")
        }
    }
}

// MARK: - Menu (full list of places, like a side menu)

struct MenuView: View {
    @Environment(PyroStore.self) private var store
    @Binding var tab: AppTab
    @State private var open: Set<String> = []

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 2) {
                    MenuRow(title: "Home", icon: "house") { tab = .home }
                    MenuRow(title: "Events", icon: "tray") { tab = .events }
                    MenuRow(title: "Robot control", icon: "gamecontroller") { tab = .control }

                    expandable("Stations", icon: "map") {
                        ForEach(Zone.allCases) { zone in
                            SubRow(title: zone.rawValue, detail: store.zone == zone ? "Pyro is here" : nil) {
                                store.go(to: zone)
                                tab = .control
                            }
                        }
                    }
                    expandable("Staff", icon: "person.2") {
                        ForEach(StaffRole.allCases) { role in
                            SubRow(title: role.rawValue, detail: store.role == role ? "You" : nil) {
                                store.role = role
                            }
                        }
                    }
                    expandable("Fire blanket", icon: "flame") {
                        SubRow(title: store.armDeployed ? "Blanket is down" : "Arm is ready", detail: nil) { tab = .control }
                        SubRow(title: "Always needs a person to confirm", detail: nil) {}
                    }
                    MenuRow(title: "Search", icon: "magnifyingglass") { tab = .search }

                    SectionHeader(title: "Robot")
                    MenuRow(title: "Start patrol", icon: "figure.walk") { store.startPatrol() }
                    MenuRow(title: "Return to dock", icon: "bolt") { store.dock() }
                    MenuRow(title: "Battery \(Int(store.battery * 100))%", icon: "battery.75percent") {}
                    MenuRow(title: "Camera (coming soon)", icon: "video") {}

                    SectionHeader(title: "Help")
                    expandable("Fire safety", icon: "shield") {
                        Text("PyroBot is only for small, contained fires like a pan fire. Never use water on a grease fire. For anything bigger, use the extinguisher, get everyone out and call 911.")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                            .padding(.leading, 56)
                            .padding(.trailing, 16)
                            .padding(.vertical, 6)
                    }
                }
                .padding(.horizontal, 12)
                .padding(.top, 8)
            }
            .hideNavBar()
        }
    }

    @ViewBuilder
    private func expandable<C: View>(_ title: String, icon: String, @ViewBuilder content: () -> C) -> some View {
        let isOpen = open.contains(title)
        MenuRow(title: title, icon: icon, trailing: isOpen ? "chevron.up" : "chevron.down") {
            withAnimation(.snappy) {
                if isOpen { open.remove(title) } else { open.insert(title) }
            }
        }
        if isOpen {
            content()
        }
    }
}

private struct MenuRow: View {
    var title: String
    var icon: String
    var trailing: String? = nil
    var action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 18) {
                Image(systemName: icon)
                    .font(.system(size: 20))
                    .frame(width: 28)
                Text(title)
                    .font(.title3)
                Spacer()
                if let trailing {
                    Image(systemName: trailing)
                        .font(.body.weight(.semibold))
                        .foregroundStyle(.secondary)
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
    }
}

private struct SubRow: View {
    var title: String
    var detail: String?
    var action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack {
                Text(title).font(.body)
                Spacer()
                if let detail {
                    Text(detail).font(.subheadline).foregroundStyle(.secondary)
                }
            }
            .padding(.leading, 62)
            .padding(.trailing, 16)
            .padding(.vertical, 10)
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
    }
}

private struct SectionHeader: View {
    var title: String

    var body: some View {
        HStack(spacing: 6) {
            Text(title).font(.headline)
            Image(systemName: "chevron.right").font(.subheadline.weight(.semibold))
        }
        .padding(.horizontal, 16)
        .padding(.top, 28)
        .padding(.bottom, 8)
        .accessibilityAddTraits(.isHeader)
    }
}

// MARK: - Search

struct SearchView: View {
    @Environment(PyroStore.self) private var store
    @Binding var tab: AppTab
    @State private var query = ""
    @State private var searching = true

    private func matches(_ text: String) -> Bool {
        query.isEmpty || text.localizedCaseInsensitiveContains(query)
    }

    var body: some View {
        NavigationStack {
            List {
                let zones = Zone.allCases.filter { matches($0.rawValue) }
                if !zones.isEmpty {
                    Section("Stations") {
                        ForEach(zones) { zone in
                            Button { store.go(to: zone); tab = .control } label: {
                                Label("Send Pyro to \(zone.rawValue)", systemImage: zone.symbol)
                            }
                        }
                    }
                }

                let actions: [(String, String, () -> Void)] = [
                    ("Start patrol", "figure.walk", store.startPatrol),
                    ("Return to dock", "bolt", store.dock),
                    ("Emergency stop", "stop.circle", store.emergencyStop),
                    ("Test a smoke alert", "smoke", store.simulateSmokeAlert),
                ].filter { matches($0.0) }
                if !actions.isEmpty {
                    Section("Actions") {
                        ForEach(actions, id: \.0) { item in
                            Button(item.0, systemImage: item.1) { item.2() }
                        }
                    }
                }

                let events = store.incidents.filter { matches($0.kind.rawValue + " " + $0.zone.rawValue + " " + $0.note) }
                if !events.isEmpty {
                    Section("Events") {
                        ForEach(events) { IncidentRow(incident: $0) }
                    }
                }

                if zones.isEmpty && actions.isEmpty && events.isEmpty {
                    ContentUnavailableView.search(text: query)
                }
            }
            .tint(.primary)
            .navigationTitle("Search")
            .searchable(text: $query, isPresented: $searching, prompt: "Stations, events, actions")
        }
    }
}

// MARK: - Settings

struct SettingsView: View {
    @Environment(PyroStore.self) private var store
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        @Bindable var store = store

        NavigationStack {
            Form {
                Section("You") {
                    Picker("Role", selection: $store.role) {
                        ForEach(StaffRole.allCases) { Text($0.rawValue).tag($0) }
                    }
                }
                Section {
                    Toggle("Alerts on this phone", isOn: $store.notificationsOn)
                    VStack(alignment: .leading) {
                        Text("Detection sensitivity")
                        Slider(value: $store.alertSensitivity, in: 0...1) {
                            Text("Detection sensitivity")
                        } minimumValueLabel: {
                            Image(systemName: "tortoise")
                        } maximumValueLabel: {
                            Image(systemName: "hare")
                        }
                    }
                } header: {
                    Text("Alerts")
                } footer: {
                    Text("Higher sensitivity catches smoke sooner but may give more false alarms.")
                }
                Section {
                    LabeledContent("Status", value: store.isConnected ? "Connected" : "Demo mode")
                    TextField("Robot address", text: $store.robotAddress)
                        .autocorrectionDisabled()
                } header: {
                    Text("Robot")
                } footer: {
                    Text("The robot's Wi-Fi address. Used once the real robot is ready.")
                }
            }
            .navigationTitle("Settings")
            .inlineTitle()
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
    }
}
