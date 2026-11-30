import SwiftUI

enum AppTab: Hashable { case home, chat, control }

struct ContentView: View {
    @State private var store = PyroStore()
    @State private var tab: AppTab = .home

    var body: some View {
        TabView(selection: $tab) {
            Tab("Home", systemImage: "house.fill", value: AppTab.home) {
                HomeView(tab: $tab)
            }
            Tab("Pyro", systemImage: "bubble.left.and.bubble.right.fill", value: AppTab.chat) {
                ChatView()
            }
            Tab("Control", systemImage: "gamecontroller.fill", value: AppTab.control) {
                ControlView()
            }
        }
        .environment(store)
    }
}

// MARK: - Shared helpers

extension View {
    /// Liquid Glass where the platform has it, a normal material elsewhere.
    @ViewBuilder
    func pyroGlass<S: Shape>(in shape: S) -> some View {
        #if os(visionOS)
        self.background(.regularMaterial, in: shape)
        #else
        self.glassEffect(.regular.interactive(), in: shape)
        #endif
    }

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
