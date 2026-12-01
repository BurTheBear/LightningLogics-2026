import SwiftUI

/// Direct robot controls. Every button goes through PyroStore, which shows a
/// "Can't control Pyro right now" toast until the robot is paired and online.
struct ControlView: View {
    @Environment(PyroStore.self) private var store
    @Binding var showPairing: Bool
    @State private var confirmBlanket = false
    @State private var stopTaps = 0

    var body: some View {
        @Bindable var store = store

        NavigationStack {
            VStack(spacing: 0) {
                // Always on screen: what Pyro is doing + the one stop button.
                VStack(spacing: 12) {
                    StatusLine()
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Button {
                        stopTaps += 1
                        store.emergencyStop()
                    } label: {
                        Label("Stop Pyro", systemImage: "stop.fill")
                            .font(.headline)
                    }
                    .buttonStyle(.pyro(.danger))
                    .sensoryFeedback(.warning, trigger: stopTaps)
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 12)

                ScrollView {
                    VStack(spacing: 12) {
                        if !store.canControl { notReadyPanel }
                        if store.manualStop && store.canControl { stopIsOnPanel }
                        cameraPanel
                        drivePanel
                        blanketPanel
                        stationsPanel
                    }
                    .padding(.horizontal, 16)
                    .padding(.bottom, 24)
                }
            }
            .pyroScreen("Control")
            .sheet(isPresented: $confirmBlanket) {
                BlanketConfirmSheet(place: "the fire Pyro is facing") {
                    confirmBlanket = false
                    store.deployBlanket()
                }
                .presentationDetents([.height(340)])
            }
        }
    }

    // MARK: Panels

    private var notReadyPanel: some View {
        Panel {
            VStack(alignment: .leading, spacing: 4) {
                Text("Pyro isn't ready")
                    .font(.headline)
                    .foregroundStyle(Color.ink)
                Text(store.notReadyReason)
                    .font(.subheadline)
                    .foregroundStyle(Color.ink2)
                if case .failed(let why) = store.link {
                    Text(why)
                        .font(.footnote)
                        .foregroundStyle(Color.ink3)
                }
            }
            switch store.link {
            case .notPaired:
                Button("Pair the robot") { showPairing = true }
                    .buttonStyle(.pyro(.primary))
            case .failed:
                HStack(spacing: 8) {
                    Button("Try again") { store.connect() }
                        .buttonStyle(.pyro(.primary))
                    Button("Pair again") { showPairing = true }
                        .buttonStyle(.pyro(.quiet))
                }
            case .connecting, .connected:
                EmptyView()
            }
        }
    }

    private var stopIsOnPanel: some View {
        Panel {
            Text("Stop is on. Pyro won't move until it's cleared.")
                .font(.subheadline)
                .foregroundStyle(Color.ink)
            Button(store.role == .supervisor ? "Clear the stop" : "Only a supervisor can clear the stop") {
                store.clearStop()
            }
            .buttonStyle(.pyro(.quiet))
        }
    }

    private var cameraPanel: some View {
        ZStack {
            Color.panel
            if let frame = store.cameraFrame, let image = Image(jpeg: frame) {
                image
                    .resizable()
                    .scaledToFill()
            } else {
                VStack(spacing: 6) {
                    Image(systemName: "video.slash")
                        .font(.system(size: 18))
                    Text(store.canControl ? "Waiting for the camera" : "No camera feed")
                        .font(.footnote)
                }
                .foregroundStyle(Color.ink3)
            }
        }
        .aspectRatio(16 / 9, contentMode: .fit)
        .clipShape(.rect(cornerRadius: Radius.card))
        .overlay(RoundedRectangle(cornerRadius: Radius.card).strokeBorder(Color.line))
        .accessibilityLabel(store.cameraFrame == nil ? "No camera feed" : "Live camera from Pyro")
    }

    private var drivePanel: some View {
        @Bindable var store = store
        return Panel(title: "Drive · hold an arrow") {
            Grid(horizontalSpacing: 8, verticalSpacing: 8) {
                GridRow {
                    Color.clear.gridCellUnsizedAxes([.horizontal, .vertical])
                    DriveButton(direction: .forward)
                    Color.clear.gridCellUnsizedAxes([.horizontal, .vertical])
                }
                GridRow {
                    DriveButton(direction: .left)
                    Color.clear.gridCellUnsizedAxes([.horizontal, .vertical])
                    DriveButton(direction: .right)
                }
                GridRow {
                    Color.clear.gridCellUnsizedAxes([.horizontal, .vertical])
                    DriveButton(direction: .back)
                    Color.clear.gridCellUnsizedAxes([.horizontal, .vertical])
                }
            }
            .frame(maxWidth: .infinity)

            StepPicker(options: DriveSpeed.allCases.map { ($0.rawValue, $0) }, selection: $store.speed)
                .accessibilityLabel("Speed")
        }
    }

    @ViewBuilder
    private var blanketPanel: some View {
        let laid = store.blanketLoaded == false
        Panel(title: "Fire blanket") {
            Text(laid
                 ? "The blanket is down. Is the fire out?"
                 : "Only for a small, contained fire like a pan fire. A person confirms every time.")
                .font(.subheadline)
                .foregroundStyle(Color.ink2)

            if laid {
                HStack(spacing: 8) {
                    Button("Yes, it's out") { store.confirmFireOut(true) }
                        .buttonStyle(.pyro(.primary))
                    Button("Not yet") { store.confirmFireOut(false) }
                        .buttonStyle(.pyro(.quiet))
                }
            } else {
                Button {
                    if store.canControl { confirmBlanket = true } else { store.deployBlanket() }
                } label: {
                    Label("Lay the fire blanket", systemImage: "flame")
                }
                .buttonStyle(.pyro(.accent))
            }
        }
    }

    private var stationsPanel: some View {
        Panel(title: "Send Pyro") {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(Zone.allCases) { zone in
                        Button(zone.rawValue) { store.go(to: zone) }
                            .buttonStyle(.pyro(.quiet, fullWidth: false))
                    }
                }
            }
            HStack(spacing: 8) {
                Button("Patrol") { store.startPatrol() }
                    .buttonStyle(.pyro(.quiet))
                Button("Back to dock") { store.dock() }
                    .buttonStyle(.pyro(.quiet))
            }
        }
    }
}

// MARK: - Pieces

/// Press and hold to drive; let go to stop.
private struct DriveButton: View {
    @Environment(PyroStore.self) private var store
    var direction: DriveDirection
    @State private var pressing = false

    var body: some View {
        Image(systemName: direction.symbol)
            .font(.system(size: 22, weight: .semibold))
            .foregroundStyle(pressing ? Color.night : Color.ink)
            .frame(width: 76, height: 64)
            .background(pressing ? Color.pyroBlue : Color.panelHigh, in: .rect(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Color.line))
            .contentShape(.rect)
            .gesture(
                DragGesture(minimumDistance: 0)
                    .onChanged { _ in
                        guard !pressing else { return }
                        pressing = true
                        store.startDriving(direction)
                    }
                    .onEnded { _ in
                        pressing = false
                        store.stopDriving()
                    }
            )
            .sensoryFeedback(.impact(weight: .light), trigger: pressing) { _, new in new }
            .accessibilityElement()
            .accessibilityLabel("Drive \(direction.rawValue)")
            .accessibilityHint("Drives for half a second")
            .accessibilityAddTraits(.isButton)
            .accessibilityAction {
                store.startDriving(direction)
                Task {
                    try? await Task.sleep(for: .milliseconds(500))
                    store.stopDriving()
                }
            }
    }
}

/// Our own confirm screen before the arm moves (not the stock action sheet).
struct BlanketConfirmSheet: View {
    var place: String
    var onConfirm: () -> Void
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Lay the fire blanket?")
                .font(.title3.weight(.semibold))
                .foregroundStyle(Color.ink)
            Text("Pyro will lower its arm over \(place). Only for a small, contained fire like a pan fire. Keep hands clear. For a bigger fire, use the extinguisher, get everyone out and call 911.")
                .font(.subheadline)
                .foregroundStyle(Color.ink2)
            Spacer(minLength: 0)
            Button(action: onConfirm) {
                Label("Yes, lay the blanket", systemImage: "flame")
            }
            .buttonStyle(.pyro(.accent))
            Button("Cancel") { dismiss() }
                .buttonStyle(.pyro(.quiet))
        }
        .padding(24)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.panel.ignoresSafeArea())
        .presentationBackground(Color.panel)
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
