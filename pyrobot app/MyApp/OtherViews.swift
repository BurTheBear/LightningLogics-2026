import SwiftUI

// MARK: - Events

struct EventsView: View {
    @Environment(PyroStore.self) private var store
    @State private var filter: Incident.Kind? = nil

    private var shown: [Incident] {
        store.displayedIncidents.filter { filter == nil || $0.kind == filter }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    StepPicker(options: [("All", nil), ("Fire", .fire), ("Smoke", .smoke), ("Stops", .stop)],
                               selection: $filter)
                        .padding(.bottom, 6)

                    if store.link == .connecting && !store.isSampleMode {
                        ForEach(0..<4, id: \.self) { _ in IncidentRowSkeleton() }
                    } else if shown.isEmpty {
                        ContentUnavailableView("No events here yet", systemImage: "flame",
                                               description: Text("Fires, smoke and stops show up here."))
                            .foregroundStyle(Color.ink2)
                            .frame(minHeight: 260)
                    } else {
                        ForEach(Array(shown.enumerated()), id: \.element.id) { index, incident in
                            IncidentRow(incident: incident, showTip: true)
                                .padding(16)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(Color.panel, in: .rect(cornerRadius: Radius.card))
                                .riseIn(delay: min(Double(index) * 0.05, 0.3))
                                .transition(.opacity.combined(with: .scale(scale: 0.98)))
                        }
                    }

                }
                .padding(.horizontal, 20)
                .padding(.bottom, 32)
                .animation(.spring(duration: 0.35, bounce: 0.15), value: filter)
                .animation(.spring(duration: 0.4, bounce: 0.15), value: store.displayedIncidents.map(\.id))
                .animation(.easeOut(duration: 0.3), value: store.link)
            }
            .pyroScreen("Events")
        }
    }
}

// MARK: - Settings

struct SettingsView: View {
    @Environment(PyroStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @Binding var showPairing: Bool

    var body: some View {
        @Bindable var store = store

        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    Panel(title: "Data source") {
                        StepPicker(options: AppDataMode.allCases.map { ($0.rawValue, $0) }, selection: $store.dataMode)
                        Text(store.dataMode == .live
                             ? "Showing real live telemetry and events from your Arduino UNO Q."
                             : "Showing sample preview data. Switch back to Live anytime.")
                            .font(.footnote)
                            .foregroundStyle(Color.ink3)
                    }

                    Panel(title: "You are") {
                        StepPicker(options: StaffRole.allCases.map { ($0.rawValue, $0) }, selection: $store.role)
                        Text(store.role == .supervisor
                             ? "Supervisors can start Pyro again after a stop."
                             : store.role == .guest
                                ? "Guests can inspect status, drive, and stop Pyro in an emergency."
                                : "Chefs can drive Pyro, manage the blanket, and stop it. A supervisor starts it again.")
                            .font(.footnote)
                            .foregroundStyle(Color.ink3)
                    }

                    Panel(title: "Alerts") {
                        Toggle("Alerts on this phone", isOn: $store.notificationsOn)
                            .tint(Color.pyroBlue)
                            .foregroundStyle(Color.ink)
                        Text("How easily Pyro calls something a fire")
                            .font(.subheadline)
                            .foregroundStyle(Color.ink)
                            .padding(.top, 4)
                        StepPicker(options: Sensitivity.allCases.map { ($0.rawValue, $0) }, selection: $store.sensitivity)
                        Text("High catches fires sooner but gives more false alarms.")
                            .font(.footnote)
                            .foregroundStyle(Color.ink3)
                    }

                    Panel(title: "Robot") {
                        StatusLine()
                        if let pairing = store.pairing {
                            Text(pairing.host)
                                .font(.system(.subheadline, design: .monospaced))
                                .foregroundStyle(Color.ink2)
                        }
                        Button(store.pairing == nil ? "Pair the robot" : "Pair a different robot") {
                            dismiss()
                            showPairing = true
                        }
                        .buttonStyle(.pyro(.brand))
                        if store.pairing != nil {
                            Button("Forget this robot") { store.forgetRobot() }
                                .buttonStyle(.pyro(.quiet))
                        }
                    }
                }
                .padding(20)
            }
            .pyroScreen("Settings")
            .inlineTitle()
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                        .tint(Color.pyroBlue)
                }
            }
        }
        .presentationBackground(Color.night)
    }
}

// MARK: - Pairing (quick connect for the team)

struct PairingView: View {
    @Environment(PyroStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var host = ""
    @State private var code = ""

    private var canConnect: Bool {
        let h = host.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !h.isEmpty else { return false }
        let lower = h.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        let looksLikeUnoQ = lower.hasPrefix("http://")
            || lower.hasPrefix("https://")
            || lower.hasSuffix(":7000")
            || lower.contains("q.local")
            || lower.contains(".trycloudflare.com")
            || lower.contains(".lhr.life")
            || lower.contains(".serveousercontent.com")
        return looksLikeUnoQ || code.trimmingCharacters(in: .whitespacesAndNewlines).count >= 4
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 26) {
                    Text("Pair the robot")
                        .font(.largeTitle.weight(.bold))
                        .foregroundStyle(Color.ink)
                        .padding(.top, 8)

                    VStack(alignment: .leading, spacing: 22) {
                        feature("terminal.fill", "Start the server",
                                "On the team laptop, in WEB APP (PRANAV)/hero-site, run npm run pair.")
                        feature("qrcode.viewfinder", "Scan the QR code",
                                "Point this iPhone's Camera at the code it prints.")
                        feature("link", "Tap the PyroBot link",
                                "The app opens already paired. Phone and laptop must be on the same Wi-Fi.")
                    }

                    VStack(alignment: .leading, spacing: 12) {
                        Text("Or connect directly (one & done)")
                            .font(.title3.weight(.bold))
                            .foregroundStyle(Color.ink)
                        field("Arduino UNO Q or Laptop address", text: $host, prompt: "q.local:7000 or https://...trycloudflare.com")
                        field("Pairing code (leave blank for Arduino UNO Q)", text: $code, prompt: "Optional for UNO Q")
                    }
                }
                .padding(.horizontal, 28)
                .padding(.bottom, 24)
            }
            .safeAreaInset(edge: .bottom) {
                Button("Connect") {
                    store.pair(Pairing(host: host, code: code))
                    dismiss()
                }
                .buttonStyle(.pyro(.brand))
                .disabled(!canConnect)
                .opacity(canConnect ? 1 : 0.45)
                .padding(.horizontal, 28)
                .padding(.vertical, 12)
            }
            .scrollContentBackground(.hidden)
            .background(Color.night.ignoresSafeArea())
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel", systemImage: "xmark") { dismiss() }
                }
            }
            .onAppear {
                if host.isEmpty && code.isEmpty {
                    host = store.pairing?.host ?? ""
                    code = store.pairing?.code ?? ""
                }
            }
        }
        .presentationBackground(Color.night)
    }

    /// Apple TV "Welcome" feature row: blue icon, bold title, grey text.
    private func feature(_ symbol: String, _ title: String, _ text: String) -> some View {
        HStack(alignment: .top, spacing: 18) {
            Image(systemName: symbol)
                .font(.system(size: 28, weight: .semibold))
                .foregroundStyle(Color.pyroBlue)
                .frame(width: 44)
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.headline)
                    .foregroundStyle(Color.ink)
                Text(text)
                    .font(.subheadline)
                    .foregroundStyle(Color.ink2)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func field(_ label: String, text: Binding<String>, prompt: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label)
                .font(.footnote)
                .foregroundStyle(Color.ink2)
            TextField(label, text: text, prompt: Text(prompt).foregroundStyle(Color.ink3))
                .font(.system(.body, design: .monospaced))
                .foregroundStyle(Color.ink)
                .autocorrectionDisabled()
                #if os(iOS)
                .textInputAutocapitalization(.never)
                .keyboardType(.URL)
                #endif
                .padding(.horizontal, 16)
                .frame(minHeight: 50)
                .background(Color.panel, in: .rect(cornerRadius: Radius.control))
        }
    }
}
