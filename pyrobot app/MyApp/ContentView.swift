import SwiftUI

enum AppTab: Hashable {
    case home, control, events, pyro
}

struct ContentView: View {
    @State private var store = PyroStore()
    @State private var tab: AppTab = .home
    @State private var showSettings = false
    @State private var showPairing = false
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
        .tabBarMinimizeBehavior(.onScrollDown)
        .overlay(alignment: .top) {
            VStack(spacing: 8) {
                if let toast = store.toast {
                    ToastView(toast: toast)
                        .transition(.move(edge: .top).combined(with: .opacity))
                        .onTapGesture { store.toast = nil }
                        .id(toast.id)
                }
                // Fire mode: pinned on Events and chat. Home and Control show the full fire card instead.
                if store.firePhase != .none, tab == .events || tab == .pyro {
                    FireModeBanner { tab = .control }
                        .transition(.move(edge: .top).combined(with: .opacity))
                }
            }
            .padding(.horizontal, 16)
            .padding(.top, 8)
        }
        .animation(.spring(duration: 0.35, bounce: 0.2), value: store.toast)
        .animation(.spring(duration: 0.45, bounce: 0.25), value: store.firePhase)
        .sensoryFeedback(trigger: store.firePhase) { old, new in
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
        .sheet(isPresented: $showSettings) {
            SettingsView(showPairing: $showPairing)
        }
        .sheet(isPresented: $showPairing) {
            PairingView()
        }
        // Tapping the fire notification opens the FIRE screen (camera, call, text the team).
        .fullScreenCover(isPresented: Binding(get: { store.showFireAlert }, set: { store.showFireAlert = $0 })) {
            FireAlertView().environment(store)
        }
        .onAppear {
            FireNotifier.shared.onTap = { [store] in store.showFireAlert = true }
            FireNotifier.shared.requestPermission()
        }
        .onOpenURL { url in
            // pyrobot://pair?host=192.168.1.20:8787&code=A1B2C3 (from the `npm run pair` QR code)
            if let pairing = Pairing(url: url) {
                showPairing = false
                store.pair(pairing)
                tab = .control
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
}

#Preview {
    ContentView()
}
