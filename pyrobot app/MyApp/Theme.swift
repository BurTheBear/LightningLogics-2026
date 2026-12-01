import SwiftUI

// MARK: - PyroBot palette (60 / 30 / 10)
//
// 60%  midnight black  #02070A  – every background
// 30%  electric blue   #0297DE  – primary actions, selection, driving
// 10%  cantaloupe      #FC734D  – fire, the blanket, the one thing that matters
// Red is only for stop / emergency.

extension Color {
    init(hex: UInt32) {
        self.init(.sRGB,
                  red: Double((hex >> 16) & 0xFF) / 255,
                  green: Double((hex >> 8) & 0xFF) / 255,
                  blue: Double(hex & 0xFF) / 255)
    }

    static let night = Color(hex: 0x02070A)      // background
    static let panel = Color(hex: 0x0A1218)      // raised surface
    static let panelHigh = Color(hex: 0x111C24)  // pressed / selected surface
    static let line = Color.white.opacity(0.08)  // hairline borders

    static let ink = Color(hex: 0xEEF3F6)        // primary text
    static let ink2 = Color(hex: 0x9AA8B2)       // secondary text
    static let ink3 = Color(hex: 0x66737C)       // muted text

    static let pyroBlue = Color(hex: 0x0297DE)   // primary
    static let pyroOrange = Color(hex: 0xFC734D) // accent
    static let stopRed = Color(hex: 0xE5484D)    // stop only
    static let okGreen = Color(hex: 0x3DBE8B)    // "all clear" only
}

enum Radius {
    static let control: CGFloat = 10
    static let card: CGFloat = 16
}

// MARK: - Surfaces

/// A raised dark panel with a hairline border. The one container used across the app.
struct Panel<Content: View>: View {
    var title: String? = nil
    var padding: CGFloat = 16
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let title {
                Text(title)
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(Color.ink2)
                    .accessibilityAddTraits(.isHeader)
            }
            content
        }
        .padding(padding)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.panel, in: .rect(cornerRadius: Radius.card))
        .overlay(RoundedRectangle(cornerRadius: Radius.card).strokeBorder(Color.line))
    }
}

/// The signature: one fixed-width line that always says what Pyro is doing.
struct StatusLine: View {
    @Environment(PyroStore.self) private var store

    var body: some View {
        HStack(spacing: 8) {
            Circle()
                .fill(store.statusColor)
                .frame(width: 8, height: 8)
            Text(store.statusText)
                .font(.system(.footnote, design: .monospaced))
                .foregroundStyle(Color.ink2)
                .lineLimit(1)
                .contentTransition(.opacity)
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Pyro status: \(store.statusText)")
    }
}

// MARK: - Buttons

struct PyroButtonStyle: ButtonStyle {
    enum Kind { case primary, accent, danger, go, quiet }
    var kind: Kind = .primary
    var fullWidth = true

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.medium))
            .foregroundStyle(foreground)
            .padding(.horizontal, 16)
            .frame(maxWidth: fullWidth ? .infinity : nil, minHeight: 48)
            .background(background(pressed: configuration.isPressed),
                        in: .rect(cornerRadius: Radius.control))
            .overlay {
                if kind == .quiet {
                    RoundedRectangle(cornerRadius: Radius.control).strokeBorder(Color.line)
                }
            }
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }

    private var foreground: Color {
        switch kind {
        case .danger: .white
        case .primary, .accent, .go: Color.night
        case .quiet: .ink
        }
    }

    private func background(pressed: Bool) -> Color {
        let base: Color = switch kind {
        case .primary: .pyroBlue
        case .accent: .pyroOrange
        case .danger: .stopRed
        case .go: .okGreen
        case .quiet: .panelHigh
        }
        return pressed ? base.opacity(0.8) : base
    }
}

extension ButtonStyle where Self == PyroButtonStyle {
    static var pyro: PyroButtonStyle { PyroButtonStyle() }
    static func pyro(_ kind: PyroButtonStyle.Kind, fullWidth: Bool = true) -> PyroButtonStyle {
        PyroButtonStyle(kind: kind, fullWidth: fullWidth)
    }
}

/// A few labelled steps in a row. Replaces stock sliders and segmented pickers.
struct StepPicker<Value: Hashable>: View {
    var options: [(label: String, value: Value)]
    @Binding var selection: Value

    var body: some View {
        HStack(spacing: 4) {
            ForEach(options, id: \.value) { option in
                let on = option.value == selection
                Button {
                    selection = option.value
                } label: {
                    Text(option.label)
                        .font(.subheadline.weight(on ? .semibold : .regular))
                        .foregroundStyle(on ? Color.night : Color.ink2)
                        .frame(maxWidth: .infinity, minHeight: 36)
                        .background(on ? Color.pyroBlue : Color.clear,
                                    in: .rect(cornerRadius: Radius.control - 4))
                        .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(4)
        .background(Color.night, in: .rect(cornerRadius: Radius.control))
        .overlay(RoundedRectangle(cornerRadius: Radius.control).strokeBorder(Color.line))
        .animation(.easeOut(duration: 0.15), value: selection)
        .sensoryFeedback(.selection, trigger: selection)
    }
}

// MARK: - Toast

struct Toast: Equatable, Identifiable {
    let id = UUID()
    var title: String
    var detail: String? = nil
}

struct ToastView: View {
    var toast: Toast

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: "exclamationmark.circle")
                .font(.system(size: 18))
                .foregroundStyle(Color.pyroOrange)
            VStack(alignment: .leading, spacing: 2) {
                Text(toast.title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(Color.ink)
                if let detail = toast.detail {
                    Text(detail)
                        .font(.footnote)
                        .foregroundStyle(Color.ink2)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .background(Color.panelHigh, in: .rect(cornerRadius: Radius.card))
        .overlay(RoundedRectangle(cornerRadius: Radius.card).strokeBorder(Color.line))
        .shadow(color: .black.opacity(0.4), radius: 12, y: 4)
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Screen scaffolding

extension View {
    /// Dark midnight page with a plain title, used by every tab.
    @ViewBuilder
    func pyroScreen(_ title: String) -> some View {
        let base = self
            .scrollContentBackground(.hidden)
            .background(Color.night.ignoresSafeArea())
            .navigationTitle(title)
        #if os(iOS)
        base
            .toolbarBackground(Color.night, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
        #else
        base
        #endif
    }
}
