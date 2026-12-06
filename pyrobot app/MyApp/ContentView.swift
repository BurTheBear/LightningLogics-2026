import SwiftUI

enum AppTab: Hashable {
    case home, control, simulator, events, pyro
}

struct ContentView: View {
    @State private var store = PyroStore()
    @State private var tab: AppTab = .home
    @State private var showSettings = false
    @State private var showPairing = false
    @State private var pendingPairing = false
    @State private var showIntro = true

    var body: some View {
        // Native tab bar = Liquid Glass. Pyro chat sits apart as the round button (like Apple TV's search).
        TabView(selection: $tab) {
            Tab("Home", systemImage: "house.fill", value: AppTab.home) {
                HomeView(tab: $tab, showSettings: $showSettings, showPairing: $showPairing).tint(Color.pyroBlue)
            }
            Tab("Control", systemImage: "dpad.fill", value: AppTab.control) {
                ControlView(showPairing: $showPairing).tint(Color.pyroBlue)
            }
            Tab("Sim", systemImage: "cube.transparent.fill", value: AppTab.simulator) {
                SimulatorView(isActive: tab == .simulator).tint(Color.pyroBlue)
            }
            Tab("Events", systemImage: "flame.fill", value: AppTab.events) {
                EventsView().tint(Color.pyroBlue)
            }
            .badge(store.firePhase != .none ? Text("!") : nil)
            Tab("Pyro", systemImage: "bubble.left.and.text.bubble.right.fill", value: AppTab.pyro, role: .prominent) {
                ChatView().tint(Color.pyroBlue)
            }
        }
        // Selected tab icon is flame red; screens keep the blue tint.
        .tint(Color.ember)
        .minimizeTabBarOnScroll()
        .safeAreaInset(edge: .top, spacing: 0) {
            // Fire mode: pinned on Simulator, Events and chat so navigation bars shift cleanly below it.
            if !store.isSampleMode, store.firePhase != .none, tab == .simulator || tab == .events || tab == .pyro {
                FireModeBanner { tab = .control }
                    .padding(.horizontal, 16)
                    .padding(.top, 6)
                    .padding(.bottom, 8)
                    .transition(.move(edge: .top).combined(with: .opacity))
            }
        }
        .overlay(alignment: .top) {
            if !showSettings, let toast = store.toast {
                ToastView(toast: toast)
                    .transition(.move(edge: .top).combined(with: .opacity))
                    .onTapGesture { store.toast = nil }
                    .id(toast.id)
                    .padding(.horizontal, 16)
                    .padding(.top, 8)
            }
        }
        .animation(.spring(duration: 0.35, bounce: 0.2), value: store.toast)
        .animation(.spring(duration: 0.45, bounce: 0.25), value: store.firePhase)
        .sensoryFeedback(trigger: store.firePhase) { old, new in
            guard !store.isSampleMode else { return nil }
            if old == .none, new != .none { return .warning }
            if old != .none, new == .none { return .success }
            return new > old ? .impact(weight: .medium) : nil
        }
        .overlay {
            if showIntro {
                LaunchIntro { withAnimation(.easeInOut(duration: 0.45)) { showIntro = false } }
                    .transition(.opacity.combined(with: .scale(scale: 1.06)))
                    .zIndex(1)
            }
        }
        .sheet(isPresented: $showSettings, onDismiss: {
            if pendingPairing {
                pendingPairing = false
                showPairing = true
            }
        }) {
            SettingsView(showPairing: $pendingPairing)
        }
        .sheet(isPresented: $showPairing) {
            PairingView()
        }
        .onOpenURL { url in
            // pyrobot://pair?host=192.168.1.20:8787&code=A1B2C3 (from the `npm run pair` QR code)
            if let pairing = Pairing(url: url) {
                guard store.role != .guest else {
                    store.show(Toast(title: "Staff access required",
                                     detail: "Guests can't pair the robot from a link. Ask a chef or supervisor."),
                               critical: true)
                    return
                }
                showPairing = false
                if store.pair(pairing) {
                    tab = .control
                }
            }
        }
        .sensoryFeedback(.selection, trigger: tab)
        .tint(Color.pyroBlue)
        .preferredColorScheme(.dark)
        .environment(store)
    }
}

/// Pyro's button mark: the PyroBot flame "P" logo.
struct PyroFace: View {
    var body: some View {
        Image("PyroLogo")
            .resizable()
            .scaledToFit()
            .accessibilityHidden(true)
    }
}

extension View {
    @ViewBuilder
    func inlineTitle() -> some View {
        #if os(iOS)
        self.navigationBarTitleDisplayMode(.inline)
        #else
        self
        #endif
    }

    @ViewBuilder
    func minimizeTabBarOnScroll() -> some View {
        #if os(iOS)
        self.tabBarMinimizeBehavior(.onScrollDown)
        #else
        self
        #endif
    }
}

#Preview {
    ContentView()
}
