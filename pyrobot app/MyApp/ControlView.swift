import SwiftUI

/// Direct robot controls. Every button goes through PyroStore, which shows a
/// "Can't control Pyro right now" toast until the robot is paired and online.
/// Look: Apple TV detail page (the live camera is the poster) + Apple Games tiles.
struct ControlView: View {
    @Environment(PyroStore.self) private var store
    @Binding var showPairing: Bool
    @State private var confirmBlanket = false
    @State private var stopTaps = 0
    @State private var showCamera = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 28) {
                    hero
                    VStack(alignment: .leading, spacing: 28) {
                        if store.firePhase != .none {
                            FireProgressCard()
                                .transition(.move(edge: .top).combined(with: .opacity))
                        }
                        if !store.canControl { notReadyPanel.riseIn() }
                        drivePanel.riseIn(delay: 0.08)
                        if store.firePhase == .none { blanketPanel.riseIn(delay: 0.14) }
                        stations.riseIn(delay: 0.2)
                    }
                    .animation(.spring(duration: 0.5, bounce: 0.2), value: store.firePhase)
                    .padding(.horizontal, 20)
                    .padding(.bottom, 32)
                }
            }
            .ignoresSafeArea(edges: .top)
            .background(Color.night.ignoresSafeArea())
            .overlay(alignment: .topTrailing) {
                // Open Pyro's camera full screen.
                GlassCircleButton(systemImage: "arrow.up.left.and.arrow.down.right", label: "Open the camera full screen", size: 44) {
                    showCamera = true
                }
                .padding(.horizontal, 20)
            }
            .fullScreenCover(isPresented: $showCamera) {
                CameraScreen()
            }
            .overlay(alignment: .topLeading) {
                Text("Control")
                    .font(.largeTitle.weight(.bold))
                    .foregroundStyle(Color.ink)
                    .shadow(color: .black.opacity(0.4), radius: 8, y: 2)
                    .padding(.horizontal, 20)
                    .padding(.top, 4)
            }
            .toolbar(.hidden, for: .navigationBar)
            .sheet(isPresented: $confirmBlanket) {
                BlanketConfirmSheet(place: "the fire Pyro is facing") {
                    confirmBlanket = false
                    store.deployBlanket()
                }
                .presentationDetents([.height(380)])
            }
        }
    }

    // MARK: Hero: live camera as the poster

    private var title: String {
        guard store.canControl else { return "Pyro is offline" }
        if store.manualStop { return "Pyro is stopped" }
        if store.firePhase == .laying { return "Laying the blanket" }
        return store.fireActive ? "Fire ahead" : "Pyro is watching"
    }

    /// Connected, but no camera picture yet: show a loading skeleton instead of an empty poster.
    private var cameraLoading: Bool {
        store.link == .connecting || (store.canControl && cameraImage == nil && !store.isSimulator)
    }

    /// The robot camera as a picture (nil until a real JPEG frame arrives; the simulator sends drawings).
    private var cameraImage: Image? {
        store.cameraFrame.flatMap { Image(jpeg: $0) }
    }

    private var hero: some View {
        ZStack(alignment: .bottom) {
            if let image = cameraImage {
                image
                    .resizable()
                    .scaledToFill()
                    .frame(height: 520)
                    .clipped()
                    .overlay { DetectionBoxes() }
                    .overlay {
                        LinearGradient(stops: [
                            .init(color: .black.opacity(0.35), location: 0),
                            .init(color: .clear, location: 0.3),
                            .init(color: .night.opacity(0.8), location: 0.75),
                            .init(color: .night, location: 1),
                        ], startPoint: .top, endPoint: .bottom)
                    }
                    .accessibilityLabel("Live camera from Pyro")
                    .contentShape(.rect)
                    .onTapGesture { showCamera = true }
            } else {
                FlameBackdrop(heat: store.fireActive ? 1 : 0.3)
                if cameraLoading {
                    // Skeleton of the camera picture while the first frame is on its way.
                    RoundedRectangle(cornerRadius: 26)
                        .fill(Color.white.opacity(0.06))
                        .frame(height: 220)
                        .padding(.horizontal, 20)
                        .shimmer()
                        .overlay {
                            Label("Loading camera", systemImage: "video.fill")
                                .font(.subheadline.weight(.medium))
                                .foregroundStyle(Color.ink2)
                        }
                        .frame(maxHeight: .infinity, alignment: .top)
                        .padding(.top, 70)
                        .transition(.opacity)
                } else {
                    Label(store.canControl ? "Waiting for the camera" : "No camera feed", systemImage: "video.slash.fill")
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(Color.ink2)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 8)
                        .glassEffect(.regular, in: .capsule)
                        .frame(maxHeight: .infinity)
                }
            }

            VStack(spacing: 14) {
                HeroBadge(text: cameraImage == nil ? (store.fireActive ? "Fire now" : (cameraLoading ? "Connecting" : "Camera off")) : "Live camera")
                    .contentTransition(.interpolate)
                HeroTitle(text: title, color: store.fireActive ? .amber : .ink)
                StatusLine()
                mainButton
                    .padding(.top, 4)
            }
            .padding(.horizontal, 32)
            .padding(.bottom, 4)
        }
        .frame(height: 520)
        .animation(.easeOut(duration: 0.3), value: title)
        .animation(.easeOut(duration: 0.4), value: cameraImage == nil)
    }

    /// No robot: pair it. Running: stop it. Stopped: start it again.
    @ViewBuilder
    private var mainButton: some View {
        if !store.canControl {
            Button { showPairing = true } label: {
                Label("Pair the robot", systemImage: "qrcode.viewfinder")
            }
            .buttonStyle(.pyro(.primary))
        } else if store.manualStop {
            Button {
                store.clearStop()
            } label: {
                Label("Start Pyro", systemImage: "play.fill")
            }
            .buttonStyle(.pyro(.go))
            if store.role != .supervisor {
                Text("Only a supervisor can start Pyro again.")
                    .font(.footnote)
                    .foregroundStyle(Color.ink2)
            }
        } else {
            Button {
                stopTaps += 1
                store.emergencyStop()
            } label: {
                Label("Stop Pyro", systemImage: "stop.fill")
            }
            .buttonStyle(.pyro(.danger))
            .sensoryFeedback(.warning, trigger: stopTaps)
        }
    }

    // MARK: Panels

    private var notReadyPanel: some View {
        Panel(title: "Pyro isn't ready") {
            Text(store.notReadyReason)
                .font(.subheadline)
                .foregroundStyle(Color.ink2)
            if case .failed(let why) = store.link {
                Text(why)
                    .font(.footnote)
                    .foregroundStyle(Color.ink3)
                Button("Try again") { store.connect() }
                    .buttonStyle(.pyro(.quiet))
            }
        }
    }

    private var drivePanel: some View {
        @Bindable var store = store
        return VStack(alignment: .leading, spacing: 14) {
            SectionHeader(title: "Drive")
            Text("Hold an arrow to move. Let go and Pyro stops.")
                .font(.subheadline)
                .foregroundStyle(Color.ink2)
            GlassEffectContainer(spacing: 12) {
                Grid(horizontalSpacing: 14, verticalSpacing: 14) {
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
            }
            .frame(maxWidth: .infinity)
            StepPicker(options: DriveSpeed.allCases.map { ($0.rawValue, $0) }, selection: $store.speed)
                .accessibilityLabel("Speed")
        }
    }

    @ViewBuilder
    private var blanketPanel: some View {
        let laid = store.blanketLoaded == false
        VStack(alignment: .leading, spacing: 14) {
            SectionHeader(title: "Fire blanket")
            Panel {
                HStack(alignment: .top, spacing: 14) {
                    Image(systemName: "flame.fill")
                        .font(.system(size: 26, weight: .bold))
                        .foregroundStyle(.white)
                        .frame(width: 60, height: 60)
                        .background(LinearGradient.flame, in: .rect(cornerRadius: 14))
                    VStack(alignment: .leading, spacing: 3) {
                        Text(laid ? "Blanket is down" : "Ready to lay")
                            .font(.headline)
                            .foregroundStyle(Color.ink)
                        Text(laid
                             ? "Is the fire out?"
                             : "Pyro lays it on its own when it's over 80% sure. Lay it by hand here for a small pan fire.")
                            .font(.subheadline)
                            .foregroundStyle(Color.ink2)
                    }
                }
                if laid {
                    HStack(spacing: 10) {
                        Button("Yes, it's out") { store.confirmFireOut(true) }
                            .buttonStyle(.pyro(.primary))
                        Button("Not yet") { store.confirmFireOut(false) }
                            .buttonStyle(.pyro(.quiet))
                    }
                } else {
                    Button {
                        if store.canControl { confirmBlanket = true } else { store.deployBlanket() }
                    } label: {
                        Label("Lay the fire blanket", systemImage: "flame.fill")
                    }
                    .buttonStyle(.pyro(.accent))
                }
            }
        }
    }

    // MARK: Send Pyro (Apple Games category tiles)

    private func tileColors(_ zone: Zone) -> (String, [Color]) {
        switch zone {
        case .grill: ("flame.fill", [.pyroOrange, .ember])
        case .fryers: ("frying.pan.fill", [.amber, Color(hex: 0xE0782A)])
        case .stove: ("stove.fill", [Color(hex: 0xE5484D), Color(hex: 0x8E1C20)])
        case .prep: ("fork.knife", [Color(hex: 0x3AA9E8), Color(hex: 0x0B5E92)])
        case .dish: ("drop.fill", [Color(hex: 0x5B6770), Color(hex: 0x262D33)])
        }
    }

    private var stations: some View {
        VStack(alignment: .leading, spacing: 14) {
            SectionHeader(title: "Send Pyro")
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
                ForEach(Array(Zone.allCases.enumerated()), id: \.element) { index, zone in
                    let look = tileColors(zone)
                    GradientTile(title: zone.rawValue, systemImage: look.0, colors: look.1) {
                        store.go(to: zone)
                    }
                    .riseIn(delay: 0.25 + Double(index) * 0.05)
                }
                GradientTile(title: "Patrol", systemImage: "arrow.triangle.2.circlepath",
                             colors: [Color(hex: 0x4B5560), Color(hex: 0x1C2227)]) {
                    store.startPatrol()
                }
            }
            Button { store.dock() } label: {
                Label("Back to dock", systemImage: "bolt.fill")
            }
            .buttonStyle(.pyro(.quiet))
        }
    }
}

// MARK: - Pieces

/// Press and hold to drive; let go to stop. A round Liquid Glass key that glows blue while held.
private struct DriveButton: View {
    @Environment(PyroStore.self) private var store
    var direction: DriveDirection
    @State private var pressing = false

    var body: some View {
        Image(systemName: direction.symbol)
            .font(.system(size: 26, weight: .bold))
            .foregroundStyle(pressing ? Color.night : Color.ink)
            .frame(width: 78, height: 78)
            .background {
                if pressing { Circle().fill(Color.pyroBlue) }
            }
            .glassEffect(.regular.interactive(), in: .circle)
            .scaleEffect(pressing ? 0.94 : 1)
            .animation(.spring(duration: 0.2, bounce: 0.3), value: pressing)
            .contentShape(.circle)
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
            Image(systemName: "flame.fill")
                .font(.system(size: 30, weight: .bold))
                .foregroundStyle(.white)
                .frame(width: 64, height: 64)
                .background(LinearGradient.flame, in: .rect(cornerRadius: 16))
            Text("Lay the fire blanket?")
                .font(.title2.weight(.bold))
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
        .padding(28)
        .frame(maxWidth: .infinity, alignment: .leading)
        .presentationBackground(Color.panel)
    }
}

/// Draws the model's boxes (fire, smoke, people...) on top of the camera picture.
/// The picture is shown "fill", so the boxes are scaled and shifted the same way.
struct DetectionBoxes: View {
    @Environment(PyroStore.self) private var store

    var body: some View {
        GeometryReader { geo in
            let all = store.fireDetections + store.obstacleDetections
            if let frame = store.detectionFrameSize, !all.isEmpty {
                let scale = max(geo.size.width / frame.width, geo.size.height / frame.height)
                let dx = (geo.size.width - frame.width * scale) / 2
                let dy = (geo.size.height - frame.height * scale) / 2
                ForEach(Array(all.enumerated()), id: \.offset) { _, d in
                    if let b = d.bbox {
                        let rect = CGRect(x: b[0] * scale + dx, y: b[1] * scale + dy,
                                          width: (b[2] - b[0]) * scale, height: (b[3] - b[1]) * scale)
                        let color = Self.color(for: d.label)
                        RoundedRectangle(cornerRadius: 6)
                            .stroke(color, lineWidth: 3)
                            .frame(width: rect.width, height: rect.height)
                            .overlay(alignment: .topLeading) {
                                Text("\(d.readableLabel) \(d.confidencePct)%")
                                    .font(.caption2.weight(.bold))
                                    .foregroundStyle(.black)
                                    .padding(.horizontal, 6).padding(.vertical, 2)
                                    .background(color, in: .rect(cornerRadius: 4))
                                    .fixedSize()
                                    .offset(y: -20)
                            }
                            .position(x: rect.midX, y: rect.midY)
                    }
                }
            }
        }
        .allowsHitTesting(false)
        .animation(.easeOut(duration: 0.15), value: store.fireDetections)
    }

    static func color(for label: String) -> Color {
        switch label {
        case "dangerous_fire": .orange
        case "safe_candle_or_flame": .green
        case "smoke": .gray
        case "person": .yellow
        default: .cyan
        }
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
