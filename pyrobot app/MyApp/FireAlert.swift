import SwiftUI
import UserNotifications
#if canImport(UIKit)
import UIKit
#endif
#if canImport(MessageUI)
import MessageUI
#endif

// Fire alerts on this phone:
// 1. When Pyro sees a fire, the phone shows a notification ("FIRE").
// 2. Tapping it opens FireAlertView: the live camera, "FIRE" in big letters,
//    a call button and a "Text the team" button.
// Phone numbers live only on this phone (Settings → Emergency contacts), never in git:
// this repo is public.

// MARK: - Emergency contacts (saved on this phone only)

struct EmergencyContact: Codable, Identifiable, Hashable {
    var id = UUID()
    var name: String
    var phone: String

    /// Digits (and a leading +) only, for tel: and SMS.
    var dialable: String {
        let allowed = Set("+0123456789")
        return String(phone.filter { allowed.contains($0) })
    }
}

struct EmergencyContacts: Codable, Equatable {
    /// Who the big call button rings. Empty = not set (the button asks you to set it).
    var callName = ""
    var callPhone = ""
    /// Who gets the fire text.
    var textTo: [EmergencyContact] = []

    var callDialable: String { EmergencyContact(name: callName, phone: callPhone).dialable }
    /// True when the call button rings a teammate instead of real 911 (demo).
    var callIsDemo: Bool { !callDialable.isEmpty && callDialable != "911" }

    private static let key = "pyro.emergencyContacts"

    static func load() -> EmergencyContacts {
        guard let data = UserDefaults.standard.data(forKey: key),
              let saved = try? JSONDecoder().decode(EmergencyContacts.self, from: data)
        else { return EmergencyContacts() }
        return saved
    }

    func save() {
        if let data = try? JSONEncoder().encode(self) {
            UserDefaults.standard.set(data, forKey: Self.key)
        }
    }
}

// MARK: - Notifications

/// Posts the "FIRE" notification and reports taps back to the app.
final class FireNotifier: NSObject, UNUserNotificationCenterDelegate {
    static let shared = FireNotifier()

    /// Set by ContentView: opens the fire screen.
    var onTap: (() -> Void)? {
        didSet {
            // The app was opened by tapping the notification before the screen was ready.
            if pendingTap, let onTap { pendingTap = false; onTap() }
        }
    }
    private var pendingTap = false

    private override init() {
        super.init()
        UNUserNotificationCenter.current().delegate = self
    }

    func requestPermission() {
        Task { _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) }
    }

    func postFire(confidence: Double?, fireType: String?) {
        let content = UNMutableNotificationContent()
        content.title = "🔥 FIRE"
        var body = "Pyro sees a fire in the kitchen"
        if let confidence { body += " (\(Int(confidence.rounded()))% sure)" }
        body += "."
        if let fireType { body += " AI guess: \(fireType)." }
        content.body = body + " Tap to see the camera."
        content.sound = .default
        content.interruptionLevel = .timeSensitive
        let request = UNNotificationRequest(identifier: "pyro.fire", content: content, trigger: nil)
        UNUserNotificationCenter.current().add(request)
    }

    func clearFire() {
        UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: ["pyro.fire"])
    }

    fileprivate func handleTap() {
        if let onTap { onTap() } else { pendingTap = true }
    }

    // Show the banner even while the app is open.
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter,
                                            willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .list, .sound]
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter,
                                            didReceive response: UNNotificationResponse) async {
        guard response.notification.request.identifier == "pyro.fire" else { return }
        await MainActor.run { FireNotifier.shared.handleTap() }
    }
}

// MARK: - Live camera (Control hero, full-screen camera, fire screen)

/// The robot's latest camera picture, or a plain placeholder.
struct LiveCameraView: View {
    @Environment(PyroStore.self) private var store

    var body: some View {
        ZStack {
            Color.black
            if let data = store.cameraFrame, let image = Image(jpeg: data) {
                image
                    .resizable()
                    .scaledToFit()
                    .accessibilityLabel("Live camera from Pyro")
            } else {
                VStack(spacing: 10) {
                    Image(systemName: "video.slash.fill")
                        .font(.system(size: 34))
                    Text(store.canControl ? "Waiting for the camera" : "No camera feed. Pair the robot first.")
                        .font(.subheadline.weight(.medium))
                        .multilineTextAlignment(.center)
                }
                .foregroundStyle(Color.ink2)
                .padding()
            }
        }
    }
}

/// Full-screen camera, opened by tapping the camera on Control.
struct CameraScreen: View {
    @Environment(PyroStore.self) private var store
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ZStack(alignment: .topTrailing) {
            LiveCameraView().ignoresSafeArea()
            VStack(alignment: .trailing, spacing: 10) {
                GlassCircleButton(systemImage: "xmark", label: "Close camera") { dismiss() }
                if store.fireActive {
                    Text("FIRE")
                        .font(.headline.weight(.heavy))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 6)
                        .background(Color.ember, in: .capsule)
                }
            }
            .padding(20)
        }
        .overlay(alignment: .bottom) {
            if store.canControl {
                Button { store.emergencyStop() } label: {
                    Label("Stop Pyro", systemImage: "stop.fill")
                }
                .buttonStyle(.pyro(.danger))
                .disabled(store.manualStop)
                .opacity(store.manualStop ? 0.5 : 1)
                .padding(.horizontal, 32)
                .padding(.bottom, 24)
            }
        }
        .preferredColorScheme(.dark)
    }
}

// MARK: - Fire screen (opened from the notification)

struct FireAlertView: View {
    @Environment(PyroStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @State private var showComposer = false
    @State private var showContacts = false
    @State private var noSMS = false

    private var contacts: EmergencyContacts { store.emergencyContacts }

    private var fireTypeText: String? {
        guard let code = store.incidents.first(where: { $0.isDetection })?.fireType else { return nil }
        return FireTypeGuess.label(code)
    }

    var body: some View {
        ZStack {
            Color.night.ignoresSafeArea()
            VStack(spacing: 18) {
                LiveCameraView()
                    .frame(maxWidth: .infinity)
                    .frame(height: 300)
                    .clipShape(.rect(cornerRadius: Radius.card))
                    .overlay(alignment: .topLeading) {
                        Text(store.cameraFrame == nil ? "CAMERA" : "LIVE")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(.white)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 5)
                            .background(.black.opacity(0.6), in: .capsule)
                            .padding(12)
                    }

                Text("FIRE")
                    .font(.system(size: 96, weight: .black, design: .rounded))
                    .foregroundStyle(LinearGradient.flame)
                    .minimumScaleFactor(0.5)
                    .accessibilityAddTraits(.isHeader)

                Text(summary)
                    .font(.subheadline)
                    .foregroundStyle(Color.ink2)
                    .multilineTextAlignment(.center)

                Spacer(minLength: 0)

                callButton
                textButton

                Button("Close") { dismiss() }
                    .buttonStyle(.pyro(.quiet))
            }
            .padding(20)
        }
        .preferredColorScheme(.dark)
        .sheet(isPresented: $showContacts) { EmergencyContactsView() }
        #if canImport(MessageUI)
        .sheet(isPresented: $showComposer) {
            MessageComposer(recipients: contacts.textTo.map(\.dialable).filter { !$0.isEmpty },
                            body: smsBody,
                            photo: store.cameraFrame) { showComposer = false }
                .ignoresSafeArea()
        }
        #endif
        .alert("This phone can't send texts", isPresented: $noSMS) {
            Button("OK", role: .cancel) {}
        } message: {
            Text("Texts need an iPhone with a SIM or iMessage turned on.")
        }
    }

    private var summary: String {
        var parts = ["Pyro sees a fire in the kitchen"]
        if let c = store.confidence { parts.append("\(Int(c.rounded()))% sure") }
        if let t = fireTypeText { parts.append("AI guess: \(t)") }
        return parts.joined(separator: " · ")
    }

    private var smsBody: String {
        let time = Date.now.formatted(date: .omitted, time: .shortened)
        var text = "🔥 PyroBot FIRE ALERT (\(time)): Pyro sees a fire in the kitchen"
        if let c = store.confidence { text += " (\(Int(c.rounded()))% sure)" }
        text += "."
        if let t = fireTypeText { text += " AI guess: \(t)." }
        return text + " Camera picture attached. Check the PyroBot app."
    }

    @ViewBuilder
    private var callButton: some View {
        if contacts.callDialable.isEmpty {
            Button { showContacts = true } label: {
                Label("Set who to call", systemImage: "phone.badge.plus")
            }
            .buttonStyle(.pyro(.danger))
        } else {
            VStack(spacing: 6) {
                Button {
                    if let url = URL(string: "tel://\(contacts.callDialable)") { openURL(url) }
                } label: {
                    Label("Call 911", systemImage: "phone.fill")
                        .font(.title3.weight(.bold))
                }
                .buttonStyle(.pyro(.danger))
                if contacts.callIsDemo {
                    Text("Demo: calls \(contacts.callName.isEmpty ? contacts.callPhone : contacts.callName), not 911")
                        .font(.footnote)
                        .foregroundStyle(Color.ink3)
                }
            }
        }
    }

    private var textButton: some View {
        Button {
            if contacts.textTo.isEmpty {
                showContacts = true
            } else if MessageComposer.canSend {
                showComposer = true
            } else {
                noSMS = true
            }
        } label: {
            Label(contacts.textTo.isEmpty ? "Set who to text" : "Text the team (\(contacts.textTo.count))",
                  systemImage: "message.fill")
        }
        .buttonStyle(.pyro(.accent))
    }
}

// MARK: - SMS composer
// iOS never sends a text by itself: this opens Messages already filled in, and you tap Send.

#if canImport(MessageUI)
struct MessageComposer: UIViewControllerRepresentable {
    var recipients: [String]
    var body: String
    var photo: Data?
    var onDone: () -> Void

    static var canSend: Bool { MFMessageComposeViewController.canSendText() }

    func makeCoordinator() -> Coordinator { Coordinator(onDone: onDone) }

    func makeUIViewController(context: Context) -> MFMessageComposeViewController {
        let vc = MFMessageComposeViewController()
        vc.recipients = recipients
        vc.body = body
        if let photo, MFMessageComposeViewController.canSendAttachments() {
            vc.addAttachmentData(photo, typeIdentifier: "public.jpeg", filename: "pyro-camera.jpg")
        }
        vc.messageComposeDelegate = context.coordinator
        return vc
    }

    func updateUIViewController(_ vc: MFMessageComposeViewController, context: Context) {}

    final class Coordinator: NSObject, MFMessageComposeViewControllerDelegate {
        let onDone: () -> Void
        init(onDone: @escaping () -> Void) { self.onDone = onDone }
        func messageComposeViewController(_ controller: MFMessageComposeViewController,
                                          didFinishWith result: MessageComposeResult) {
            onDone()
        }
    }
}
#else
enum MessageComposer { static var canSend: Bool { false } }
#endif

// MARK: - Settings: emergency contacts

struct EmergencyContactsView: View {
    @Environment(PyroStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var draft = EmergencyContacts()

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Name", text: $draft.callName)
                    TextField("Phone number", text: $draft.callPhone)
                        .keyboardType(.phonePad)
                } header: {
                    Text("Call button")
                } footer: {
                    Text("The fire screen's call button rings this number. Put 911 here for real use. For the demo, use a teammate.")
                }

                Section {
                    ForEach($draft.textTo) { $person in
                        VStack(alignment: .leading) {
                            TextField("Name", text: $person.name)
                            TextField("Phone number", text: $person.phone)
                                .keyboardType(.phonePad)
                                .foregroundStyle(Color.ink2)
                        }
                    }
                    .onDelete { draft.textTo.remove(atOffsets: $0) }
                    Button("Add a person") {
                        draft.textTo.append(EmergencyContact(name: "", phone: ""))
                    }
                } header: {
                    Text("Text these people")
                } footer: {
                    Text("Sent from this phone by text. You check the message and tap Send. Saved only on this phone.")
                }
            }
            .scrollContentBackground(.hidden)
            .background(Color.night)
            .navigationTitle("Emergency contacts")
            .inlineTitle()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        draft.textTo.removeAll { $0.dialable.isEmpty }
                        store.emergencyContacts = draft
                        dismiss()
                    }
                    .tint(Color.pyroBlue)
                }
            }
        }
        .onAppear { draft = store.emergencyContacts }
        .preferredColorScheme(.dark)
    }
}
