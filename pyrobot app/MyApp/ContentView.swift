import SwiftUI

enum AppTab: Hashable, CaseIterable {
    case home, events, control, menu, search

    /// Tabs shown inside the floating pill (search sits on its own on the left).
    static let pill: [AppTab] = [.home, .events, .control, .menu]

    var title: String {
        switch self {
        case .home: "Home"
        case .events: "Events"
        case .control: "Control"
        case .menu: "Menu"
        case .search: "Search"
        }
    }

    var symbol: String {
        switch self {
        case .home: "house"
        case .events: "tray"
        case .control: "gamecontroller"
        case .menu: "line.3.horizontal"
        case .search: "magnifyingglass"
        }
    }
}

struct ContentView: View {
    @State private var store = PyroStore()
    @State private var tab: AppTab = .home
    @State private var lastTab: AppTab = .home
    @State private var showPyro = false
    @State private var showSettings = false

    var body: some View {
        Group {
            switch tab {
            case .home: HomeView(tab: $tab, showSettings: $showSettings)
            case .events: EventsView()
            case .control: ControlView()
            case .menu: MenuView(tab: $tab)
            case .search: SearchView(tab: $tab)
            }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            Group {
                if tab == .menu {
                    MenuBar(
                        onSettings: { showSettings = true },
                        onPyro: { showPyro = true },
                        onClose: { tab = lastTab }
                    )
                } else {
                    BottomBar(tab: $tab, onPyro: { showPyro = true })
                }
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 4)
        }
        .onChange(of: tab) { old, _ in
            if old != .menu { lastTab = old }
        }
        .sheet(isPresented: $showPyro) {
            ChatView()
                .presentationDragIndicator(.visible)
        }
        .sheet(isPresented: $showSettings) {
            SettingsView()
        }
        .sensoryFeedback(.selection, trigger: tab)
        .environment(store)
    }
}

// MARK: - Floating bottom bar

private struct BottomBar: View {
    @Binding var tab: AppTab
    var onPyro: () -> Void

    var body: some View {
        HStack(spacing: 10) {
            CircleButton(label: "Search", isOn: tab == .search) {
                tab = .search
            } content: {
                Image(systemName: "magnifyingglass")
            }

            HStack(spacing: 2) {
                ForEach(AppTab.pill, id: \.self) { item in
                    Button {
                        tab = item
                    } label: {
                        Image(systemName: item.symbol)
                            .symbolVariant(tab == item ? .fill : .none)
                            .font(.system(size: 20, weight: .medium))
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .background {
                                if tab == item {
                                    Capsule().fill(.primary.opacity(0.08))
                                }
                            }
                            .contentShape(.capsule)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(item.title)
                    .accessibilityAddTraits(tab == item ? .isSelected : [])
                }
            }
            .padding(5)
            .pyroGlass(in: .capsule)
            .animation(.snappy, value: tab)

            CircleButton(label: "Ask Pyro", isOn: false, action: onPyro) {
                PyroFace()
                    .frame(width: 26, height: 26)
            }
        }
    }
}

/// The three buttons under the menu: settings · Ask Pyro · close.
private struct MenuBar: View {
    var onSettings: () -> Void
    var onPyro: () -> Void
    var onClose: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            CircleButton(label: "Settings", isOn: false, action: onSettings) {
                Image(systemName: "gearshape.fill")
            }
            Button(action: onPyro) {
                HStack(spacing: 10) {
                    PyroFace().frame(width: 24, height: 24)
                    Text("Ask Pyro").font(.headline)
                }
                .padding(.horizontal, 22)
                .frame(height: 54)
                .contentShape(.capsule)
            }
            .buttonStyle(.plain)
            .pyroGlass(in: .capsule)

            CircleButton(label: "Close menu", isOn: false, action: onClose) {
                Image(systemName: "xmark")
            }
        }
    }
}

private struct CircleButton<Content: View>: View {
    var label: String
    var isOn: Bool
    var action: () -> Void
    @ViewBuilder var content: Content

    var body: some View {
        Button(action: action) {
            content
                .font(.system(size: 20, weight: .medium))
                .frame(width: 54, height: 54)
                .background {
                    if isOn { Circle().fill(.primary.opacity(0.08)) }
                }
                .contentShape(.circle)
        }
        .buttonStyle(.plain)
        .pyroGlass(in: .circle)
        .accessibilityLabel(label)
    }
}

/// Pyro's little robot face, drawn with shapes (our own mark).
struct PyroFace: View {
    var body: some View {
        GeometryReader { geo in
            let s = min(geo.size.width, geo.size.height)
            ZStack {
                RoundedRectangle(cornerRadius: s * 0.3)
                    .strokeBorder(.primary, lineWidth: s * 0.1)
                Capsule()
                    .fill(.primary)
                    .frame(width: s * 0.62, height: s * 0.3)
                    .offset(y: -s * 0.04)
                HStack(spacing: s * 0.16) {
                    Capsule().fill(.orange).frame(width: s * 0.09, height: s * 0.16)
                    Capsule().fill(.orange).frame(width: s * 0.09, height: s * 0.16)
                }
                .offset(y: -s * 0.04)
            }
            .frame(width: s, height: s)
        }
        .aspectRatio(1, contentMode: .fit)
        .accessibilityHidden(true)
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

    @ViewBuilder
    func hideNavBar() -> some View {
        #if os(iOS)
        self.toolbar(.hidden, for: .navigationBar)
        #else
        self
        #endif
    }
}

extension Color {
    static let pyroSheet = Color("SheetBackground")
}

#Preview {
    ContentView()
}
