import SwiftUI

// MARK: - Events

struct EventsView: View {
    @Environment(PyroStore.self) private var store
    @State private var filter: Incident.Kind? = nil

    private var shown: [Incident] {
        store.incidents.filter { filter == nil || $0.kind == filter }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    StepPicker(options: [("All", nil), ("Fire", .fire), ("Smoke", .smoke), ("Stops", .stop)],
                               selection: $filter)

                    if shown.isEmpty {
                        Text("No events here yet.")
                            .font(.subheadline)
                            .foregroundStyle(Color.ink3)
                            .frame(maxWidth: .infinity, minHeight: 120)
                    } else {
                        Panel(padding: 0) {
                            VStack(spacing: 0) {
                                ForEach(shown) { incident in
                                    IncidentRow(incident: incident, showTip: true).padding(16)
                                    if incident.id != shown.last?.id {
                                        Rectangle().fill(Color.line).frame(height: 1).padding(.leading, 36)
                                    }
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
                .padding(.horizontal, 16)
                .padding(.bottom, 24)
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
                    Panel(title: "You are") {
                        StepPicker(options: StaffRole.allCases.map { ($0.rawValue, $0) }, selection: $store.role)
                        Text(store.role == .supervisor
                             ? "Supervisors can start Pyro again after a stop."
                             : "Chefs can drive Pyro and stop it. A supervisor starts it again.")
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
                        .buttonStyle(.pyro(.primary))
                        if store.pairing != nil {
                            Button("Forget this robot") { store.forgetRobot() }
                                .buttonStyle(.pyro(.quiet))
                        }
                    }
                }
                .padding(16)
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
        !host.trimmingCharacters(in: .whitespaces).isEmpty && code.trimmingCharacters(in: .whitespaces).count >= 4
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    Panel(title: "Fastest way") {
                        step(1, "On the team laptop, in WEB APP (PRANAV)/hero-site, run:")
                        Text("npm run pair")
                            .font(.system(.body, design: .monospaced))
                            .foregroundStyle(Color.ink)
                            .padding(.horizontal, 12)
                            .padding(.vertical, 8)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(Color.night, in: .rect(cornerRadius: Radius.control))
                            .textSelection(.enabled)
                        step(2, "Point this iPhone's Camera at the QR code it prints.")
                        step(3, "Tap the PyroBot link. The app opens already paired.")
                        Text("The phone and laptop must be on the same Wi-Fi.")
                            .font(.footnote)
                            .foregroundStyle(Color.ink3)
                    }

                    Panel(title: "Or type it in") {
                        field("Laptop address", text: $host, prompt: "192.168.1.20:8787")
                        field("Pairing code", text: $code, prompt: "A1B2C3")
                        Button("Connect") {
                            store.pair(Pairing(host: host, code: code))
                            dismiss()
                        }
                        .buttonStyle(.pyro(.primary))
                        .disabled(!canConnect)
                        .opacity(canConnect ? 1 : 0.5)
                    }
                }
                .padding(16)
            }
            .pyroScreen("Pair the robot")
            .inlineTitle()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                        .tint(Color.ink2)
                }
            }
            .onAppear {
                host = store.pairing?.host ?? ""
                code = store.pairing?.code ?? ""
            }
        }
        .presentationBackground(Color.night)
    }

    private func step(_ n: Int, _ text: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Text("\(n)")
                .font(.system(.subheadline, design: .monospaced).weight(.semibold))
                .foregroundStyle(Color.pyroBlue)
                .frame(width: 16, alignment: .leading)
            Text(text)
                .font(.subheadline)
                .foregroundStyle(Color.ink)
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
                .padding(.horizontal, 12)
                .frame(minHeight: 44)
                .background(Color.night, in: .rect(cornerRadius: Radius.control))
                .overlay(RoundedRectangle(cornerRadius: Radius.control).strokeBorder(Color.line))
        }
    }
}
