import SwiftUI

/// Direct robot controls. Right now it runs in demo mode;
/// once the robot is on Wi-Fi, PyroStore switches to HTTPRobotLink.
struct ControlView: View {
    @Environment(PyroStore.self) private var store
    @State private var confirmBlanket = false
    @State private var stopTaps = 0

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 20) {
                    connectionBanner
                    cameraPanel
                    drivePad
                    speedPanel
                    stationsPanel
                    blanketPanel
                    activityPanel
                }
                .padding()
            }
            .navigationTitle("Control")
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Button("Stop", systemImage: "stop.fill", role: .destructive) { stop() }
                        .tint(.red)
                }
            }
            .safeAreaInset(edge: .bottom) {
                Button(action: stop) {
                    Label("Emergency stop", systemImage: "stop.fill")
                        .font(.headline)
                        .frame(maxWidth: .infinity, minHeight: 34)
                }
                .buttonStyle(.borderedProminent)
                .tint(.red)
                .controlSize(.large)
                .padding(.horizontal)
                .padding(.bottom, 8)
                .sensoryFeedback(.warning, trigger: stopTaps)
            }
            .confirmationDialog(
                "Lay the fire blanket at the \(store.zone.rawValue)?",
                isPresented: $confirmBlanket,
                titleVisibility: .visible
            ) {
                Button("Yes, lay the blanket", role: .destructive) { store.deployBlanket() }
                Button("Cancel", role: .cancel) {}
            } message: {
                Text("Only for a small, contained fire like a pan fire. Make sure nobody's hands are in the way. For a bigger fire, use the extinguisher and call 911.")
            }
        }
    }

    private func stop() {
        stopTaps += 1
        store.emergencyStop()
    }

    // MARK: Sections

    private var connectionBanner: some View {
        HStack(spacing: 12) {
            Image(systemName: store.isConnected ? "wifi" : "wifi.slash")
                .font(.title3)
                .foregroundStyle(store.isConnected ? .green : .orange)
            VStack(alignment: .leading, spacing: 2) {
                Text(store.isConnected ? "Connected to PyroBot" : "Demo mode")
                    .font(.headline)
                Text(store.isConnected
                     ? store.robotAddress
                     : "The robot isn't connected yet. Buttons show what will happen.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
        }
        .padding()
        .background(.background.secondary, in: .rect(cornerRadius: 20))
        .accessibilityElement(children: .combine)
    }

    private var cameraPanel: some View {
        ZStack(alignment: .topLeading) {
            RoundedRectangle(cornerRadius: 20)
                .fill(.black.gradient)
            ContentUnavailableView {
                Label("Camera coming soon", systemImage: "video.slash")
            } description: {
                Text("Pyro's live view will show here.")
            }
            .foregroundStyle(.white)

            Label(store.mode.rawValue, systemImage: store.mode.symbol)
                .font(.caption.weight(.semibold))
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .pyroGlass(in: .capsule)
                .padding(12)
        }
        .aspectRatio(16 / 9, contentMode: .fit)
        .accessibilityElement(children: .combine)
    }

    private var drivePad: some View {
        Panel(title: "Drive") {
            Grid(horizontalSpacing: 12, verticalSpacing: 12) {
                GridRow {
                    Color.clear.frame(width: 1, height: 1)
                    DriveButton(direction: .forward)
                    Color.clear.frame(width: 1, height: 1)
                }
                GridRow {
                    DriveButton(direction: .left)
                    Button(action: stop) {
                        Image(systemName: "stop.fill")
                            .font(.title2)
                            .frame(width: 64, height: 64)
                    }
                    .buttonStyle(.bordered)
                    .buttonBorderShape(.circle)
                    .tint(.red)
                    .accessibilityLabel("Stop")
                    DriveButton(direction: .right)
                }
                GridRow {
                    Color.clear.frame(width: 1, height: 1)
                    DriveButton(direction: .back)
                    Color.clear.frame(width: 1, height: 1)
                }
            }
            .frame(maxWidth: .infinity)
        }
    }

    private var speedPanel: some View {
        @Bindable var store = store
        return Panel(title: "Speed") {
            HStack {
                Image(systemName: "tortoise.fill").foregroundStyle(.secondary)
                Slider(value: $store.speed, in: 0.1...1.0)
                    .accessibilityLabel("Speed")
                    .accessibilityValue("\(Int(store.speed * 100)) percent")
                Image(systemName: "hare.fill").foregroundStyle(.secondary)
            }
            Text("Keep it slow in a busy kitchen.")
                .font(.footnote)
                .foregroundStyle(.secondary)
        }
    }

    private var stationsPanel: some View {
        Panel(title: "Go to a station") {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 10) {
                    ForEach(Zone.allCases) { zone in
                        let here = store.zone == zone
                        Button {
                            store.go(to: zone)
                        } label: {
                            Label(zone.rawValue, systemImage: zone.symbol)
                        }
                        .buttonStyle(.bordered)
                        .buttonBorderShape(.capsule)
                        .tint(here ? Color.accentColor : Color.secondary)
                        .accessibilityAddTraits(here ? .isSelected : [])
                    }
                }
            }
            HStack {
                Button("Patrol", systemImage: "figure.walk.motion") { store.startPatrol() }
                Spacer()
                Button("Dock", systemImage: "bolt.batteryblock") { store.dock() }
            }
            .buttonStyle(.bordered)
        }
    }

    private var blanketPanel: some View {
        Panel(title: "Fire blanket arm") {
            HStack(spacing: 12) {
                Image(systemName: store.armDeployed ? "flame.circle.fill" : "flame.circle")
                    .font(.largeTitle)
                    .foregroundStyle(.orange)
                    .contentTransition(.symbolEffect(.replace))
                VStack(alignment: .leading, spacing: 2) {
                    Text(store.armDeployed ? "Blanket is down" : "Arm is ready")
                        .font(.headline)
                    Text("A person must confirm before the arm moves.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
                Spacer(minLength: 0)
            }
            if store.armDeployed {
                Button("Put the arm away", systemImage: "arrow.uturn.backward") { store.retractArm() }
                    .buttonStyle(.bordered)
                    .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                Button(role: .destructive) {
                    confirmBlanket = true
                } label: {
                    Label("Lay fire blanket…", systemImage: "flame")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(.orange)
                .controlSize(.large)
            }
        }
    }

    private var activityPanel: some View {
        Panel(title: "Activity") {
            if let error = store.lastError {
                Label(error, systemImage: "exclamationmark.triangle")
                    .foregroundStyle(.red)
            }
            ForEach(Array(store.activity.prefix(6).enumerated()), id: \.offset) { _, line in
                Text(line)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }
}

// MARK: - Pieces

private struct Panel<Content: View>: View {
    var title: String
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(title)
                .font(.headline)
            content
        }
        .padding()
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.background.secondary, in: .rect(cornerRadius: 20))
    }
}

private struct DriveButton: View {
    @Environment(PyroStore.self) private var store
    var direction: DriveDirection
    @State private var taps = 0

    var body: some View {
        Button {
            taps += 1
            store.drive(direction)
        } label: {
            Image(systemName: direction.symbol)
                .font(.title2.weight(.semibold))
                .frame(width: 64, height: 64)
        }
        .buttonStyle(.bordered)
        .buttonBorderShape(.circle)
        .sensoryFeedback(.impact(weight: .light), trigger: taps)
        .accessibilityLabel("Drive \(direction.rawValue)")
    }
}

#Preview {
    ControlView().environment(PyroStore())
}
