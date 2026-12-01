import SwiftUI

enum AppTab: Hashable, CaseIterable {
    case home, control, events

    var title: String {
        switch self {
        case .home: "Home"
        case .control: "Control"
        case .events: "Events"
        }
    }

    var symbol: String {
        switch self {
        case .home: "house"
        case .control: "dpad"
        case .events: "list.bullet"
        }
    }
}

struct ContentView: View {
    @State private var store = PyroStore()
    @State private var tab: AppTab = .home
    @State private var showPyro = false
    @State private var showSettings = false
    @State private var showPairing = false

    var body: some View {
        Group {
            switch tab {
            case .home: HomeView(tab: $tab, showSettings: $showSettings, showPairing: $showPairing)
            case .control: ControlView(showPairing: $showPairing)
            case .events: EventsView()
            }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            BottomBar(tab: $tab, onPyro: { showPyro = true })
                .padding(.horizontal, 16)
                .padding(.top, 8)
                .padding(.bottom, 4)
                .background(Color.night.ignoresSafeArea(edges: .bottom))
        }
        .overlay(alignment: .top) {
            if let toast = store.toast {
                ToastView(toast: toast)
                    .padding(.horizontal, 16)
                    .padding(.top, 8)
                    .transition(.move(edge: .top).combined(with: .opacity))
                    .onTapGesture { store.toast = nil }
                    .id(toast.id)
            }
        }
        .animation(.easeOut(duration: 0.2), value: store.toast)
        .sheet(isPresented: $showPyro) {
            ChatView()
                .presentationDragIndicator(.visible)
                .overlay(alignment: .top) {
                    // Toasts must show over the chat sheet too.
                    if let toast = store.toast {
                        ToastView(toast: toast).padding(16).id(toast.id)
                    }
                }
        }
        .sheet(isPresented: $showSettings) {
            SettingsView(showPairing: $showPairing)
        }
        .sheet(isPresented: $showPairing) {
            PairingView()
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

// MARK: - Bottom bar

private struct BottomBar: View {
    @Binding var tab: AppTab
    var onPyro: () -> Void

    var body: some View {
        HStack(spacing: 8) {
            HStack(spacing: 4) {
                ForEach(AppTab.allCases, id: \.self) { item in
                    let on = tab == item
                    Button {
                        tab = item
                    } label: {
                        VStack(spacing: 2) {
                            Image(systemName: item.symbol)
                                .font(.system(size: 18, weight: .medium))
                                .frame(height: 22)
                            Text(item.title)
                                .font(.caption2.weight(on ? .semibold : .regular))
                        }
                        .foregroundStyle(on ? Color.pyroBlue : Color.ink3)
                        .frame(maxWidth: .infinity, minHeight: 48)
                        .background(on ? Color.panelHigh : Color.clear, in: .rect(cornerRadius: 12))
                        .contentShape(.rect)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(item.title)
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            .padding(4)
            .background(Color.panel, in: .rect(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Color.line))
            .animation(.easeOut(duration: 0.15), value: tab)

            Button(action: onPyro) {
                PyroFace()
                    .frame(width: 26, height: 26)
                    .frame(width: 56, height: 56)
                    .background(Color.panel, in: .rect(cornerRadius: 16))
                    .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Color.line))
                    .contentShape(.rect)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Ask Pyro")
        }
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
