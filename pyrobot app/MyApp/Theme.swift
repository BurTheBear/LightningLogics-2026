import SwiftUI

// MARK: - PyroBot palette
//
// Midnight black backgrounds, electric blue for selection and links, a flame gradient
// (cantaloupe → ember → deep red) for heroes and fire. Red is only for stop / emergency.
// Look: Apple TV (big poster heroes, white capsule buttons, Liquid Glass circles) with a
// little Apple Games (bright gradient category tiles).

extension Color {
    init(hex: UInt32) {
        self.init(.sRGB,
                  red: Double((hex >> 16) & 0xFF) / 255,
                  green: Double((hex >> 8) & 0xFF) / 255,
                  blue: Double(hex & 0xFF) / 255)
    }

    static let night = Color(hex: 0x02070A)      // background
    static let panel = Color(hex: 0x14181C)      // raised surface (Apple TV card grey, a touch warm)
    static let panelHigh = Color(hex: 0x1F252B)  // pressed / selected surface
    static let line = Color.white.opacity(0.10)  // hairline borders

    static let ink = Color(hex: 0xF5F5F7)        // primary text
    static let ink2 = Color(hex: 0xA1A8AE)       // secondary text
    static let ink3 = Color(hex: 0x6E777E)       // muted text

    static let pyroBlue = Color(hex: 0x0297DE)   // primary / selection
    static let pyroOrange = Color(hex: 0xFC734D) // cantaloupe: fire, the blanket
    static let ember = Color(hex: 0xE8452C)      // flame mid
    static let emberDeep = Color(hex: 0x6E1408)  // flame shadow
    static let amber = Color(hex: 0xFFB45E)      // flame tip
    static let stopRed = Color(hex: 0xE5484D)    // stop only
    static let okGreen = Color(hex: 0x3DBE8B)    // "all clear" only
}

enum Radius {
    static let control: CGFloat = 14
    static let card: CGFloat = 22
}

extension LinearGradient {
    /// The Pyro flame, for buttons and tiles.
    @MainActor static let flame = LinearGradient(colors: [.amber, .pyroOrange, .ember],
                                      startPoint: .topLeading, endPoint: .bottomTrailing)
}

// MARK: - Flame backdrop (the "poster" behind every hero)

/// A slowly moving flame mesh that fades into midnight at the bottom.
/// `heat` 0…1: 0 = quiet embers (kitchen clear), 1 = full flame (fire now).
struct FlameBackdrop: View {
    var heat: Double = 0.35
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        TimelineView(.animation(minimumInterval: 1 / 30, paused: reduceMotion)) { context in
            let t = reduceMotion ? 0 : context.date.timeIntervalSinceReferenceDate
            mesh(t: t)
        }
        .overlay {
            // Fade to the page colour so the hero melts into the content below.
            LinearGradient(stops: [
                .init(color: .clear, location: 0.35),
                .init(color: .night.opacity(0.75), location: 0.78),
                .init(color: .night, location: 1),
            ], startPoint: .top, endPoint: .bottom)
        }
        .accessibilityHidden(true)
    }

    private func mesh(t: Double) -> some View {
        let s = { (k: Double) -> Float in Float(sin(t * k) * 0.06) }
        let hot = heat
        return MeshGradient(
            width: 3, height: 3,
            points: [
                [0, 0], [0.5 + s(0.31), 0], [1, 0],
                [0, 0.5 + s(0.23)], [0.5 + s(0.41), 0.45 + s(0.37)], [1, 0.5 + s(0.29)],
                [0, 1], [0.5 + s(0.19), 1], [1, 1],
            ],
            colors: [
                .night, Color.emberDeep.opacity(0.6 + 0.4 * hot), .night,
                Color.emberDeep.opacity(0.9), Color.ember.opacity(0.55 + 0.45 * hot), Color.pyroOrange.opacity(0.35 + 0.5 * hot),
                Color.amber.opacity(0.25 + 0.6 * hot), Color.pyroOrange.opacity(0.7), Color.emberDeep,
            ]
        )
    }
}

// MARK: - Surfaces

/// A raised dark card (Apple TV "How to Watch" card). The one container used across the app.
struct Panel<Content: View>: View {
    var title: String? = nil
    var padding: CGFloat = 18
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            if let title {
                Text(title)
                    .font(.title3.weight(.bold))
                    .foregroundStyle(Color.ink)
                    .accessibilityAddTraits(.isHeader)
            }
            content
        }
        .padding(padding)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.panel, in: .rect(cornerRadius: Radius.card))
    }
}

/// "Recent events ›" — Apple TV row header.
struct SectionHeader: View {
    var title: String
    var action: (() -> Void)? = nil

    var body: some View {
        Group {
            if let action {
                Button(action: action) { label(chevron: true) }
                    .buttonStyle(.plain)
            } else {
                label(chevron: false)
            }
        }
        .accessibilityAddTraits(.isHeader)
    }

    private func label(chevron: Bool) -> some View {
        HStack(spacing: 4) {
            Text(title)
                .font(.title2.weight(.bold))
                .foregroundStyle(Color.ink)
            if chevron {
                Image(systemName: "chevron.right")
                    .font(.title3.weight(.bold))
                    .foregroundStyle(Color.ink2)
            }
        }
    }
}

/// "Season Finale"-style outlined pill.
struct HeroBadge: View {
    var text: String

    var body: some View {
        Text(text)
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(Color.ink)
            .padding(.horizontal, 12)
            .padding(.vertical, 5)
            .glassEffect(.clear, in: .capsule)
            .overlay(Capsule().strokeBorder(Color.white.opacity(0.22)))
    }
}

/// Poster-style title: heavy, compressed, centred.
struct HeroTitle: View {
    var text: String
    var color: Color = .ink

    var body: some View {
        Text(text)
            .font(.system(size: 46, weight: .black))
            .fontWidth(.compressed)
            .textCase(.uppercase)
            .multilineTextAlignment(.center)
            .foregroundStyle(color)
            .lineLimit(2)
            .minimumScaleFactor(0.6)
            .shadow(color: .black.opacity(0.35), radius: 12, y: 4)
            .contentTransition(.opacity)
    }
}

/// The signature: one line that always says what Pyro is doing ("ready · battery 85% · sim").
struct StatusLine: View {
    @Environment(PyroStore.self) private var store

    var body: some View {
        HStack(spacing: 8) {
            Circle()
                .fill(store.statusColor)
                .frame(width: 8, height: 8)
            Text(store.statusText)
                .font(.subheadline)
                .foregroundStyle(Color.ink2)
                .lineLimit(1)
                .contentTransition(.opacity)
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Pyro status: \(store.statusText)")
    }
}

// MARK: - Buttons

/// Capsule buttons. `.primary` is the Apple TV white "Play" capsule.
struct PyroButtonStyle: ButtonStyle {
    enum Kind { case primary, brand, accent, danger, go, quiet }
    var kind: Kind = .primary
    var fullWidth = true

    func makeBody(configuration: Configuration) -> some View {
        let label = configuration.label
            .font(.headline)
            .foregroundStyle(foreground)
            .padding(.horizontal, 22)
            .frame(maxWidth: fullWidth ? .infinity : nil, minHeight: 52)
            .contentShape(.capsule)

        Group {
            if kind == .quiet {
                label.glassEffect(.regular.interactive(), in: .capsule)
            } else {
                label.background(fill, in: .capsule)
            }
        }
        .scaleEffect(configuration.isPressed ? 0.97 : 1)
        .opacity(configuration.isPressed && kind != .quiet ? 0.85 : 1)
        .animation(.spring(duration: 0.25, bounce: 0.3), value: configuration.isPressed)
    }

    private var foreground: Color {
        switch kind {
        case .danger: .white
        case .primary, .brand, .accent, .go: Color.night
        case .quiet: .ink
        }
    }

    private var fill: AnyShapeStyle {
        switch kind {
        case .primary: AnyShapeStyle(Color.ink)
        case .brand: AnyShapeStyle(Color.pyroBlue)
        case .accent: AnyShapeStyle(LinearGradient.flame)
        case .danger: AnyShapeStyle(Color.stopRed)
        case .go: AnyShapeStyle(Color.okGreen)
        case .quiet: AnyShapeStyle(Color.panelHigh)
        }
    }
}

extension ButtonStyle where Self == PyroButtonStyle {
    static var pyro: PyroButtonStyle { PyroButtonStyle() }
    static func pyro(_ kind: PyroButtonStyle.Kind, fullWidth: Bool = true) -> PyroButtonStyle {
        PyroButtonStyle(kind: kind, fullWidth: fullWidth)
    }
}

/// Round Liquid Glass icon button (Apple TV "+" / back / avatar circle).
struct GlassCircleButton: View {
    var systemImage: String
    var label: String
    var size: CGFloat = 52
    var action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.system(size: size * 0.38, weight: .semibold))
                .foregroundStyle(Color.ink)
                .frame(width: size, height: size)
                .contentShape(.circle)
        }
        .buttonStyle(.plain)
        .glassEffect(.regular.interactive(), in: .circle)
        .accessibilityLabel(label)
    }
}

/// A few labelled steps in a row, on a glass track. Replaces stock sliders and segmented pickers.
struct StepPicker<Value: Hashable>: View {
    var options: [(label: String, value: Value)]
    @Binding var selection: Value
    @Namespace private var pill

    var body: some View {
        HStack(spacing: 2) {
            ForEach(options, id: \.value) { option in
                let on = option.value == selection
                Button {
                    selection = option.value
                } label: {
                    Text(option.label)
                        .font(.subheadline.weight(on ? .semibold : .medium))
                        .foregroundStyle(on ? Color.night : Color.ink2)
                        .lineLimit(1)
                        .minimumScaleFactor(0.75)
                        .padding(.horizontal, 4)
                        .frame(maxWidth: .infinity, minHeight: 38)
                        .background {
                            if on {
                                Capsule().fill(Color.ink)
                                    .matchedGeometryEffect(id: "pill", in: pill)
                            }
                        }
                        .contentShape(.capsule)
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(4)
        .glassEffect(.regular, in: .capsule)
        .animation(.spring(duration: 0.3, bounce: 0.2), value: selection)
        .sensoryFeedback(.selection, trigger: selection)
    }
}

/// Apple Games-style category tile: bright gradient, bold label bottom-left, symbol top-right.
struct GradientTile: View {
    var title: String
    var systemImage: String
    var colors: [Color]
    var action: () -> Void
    @State private var taps = 0

    var body: some View {
        Button {
            taps += 1
            action()
        } label: {
            ZStack(alignment: .bottomLeading) {
                LinearGradient(colors: colors, startPoint: .top, endPoint: .bottom)
                Image(systemName: systemImage)
                    .font(.system(size: 30, weight: .semibold))
                    .foregroundStyle(.white.opacity(0.9))
                    .shadow(color: .black.opacity(0.25), radius: 6, y: 3)
                    .symbolEffect(.bounce, value: taps)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
                    .padding(14)
                Text(title)
                    .font(.title3.weight(.bold))
                    .foregroundStyle(.white)
                    .shadow(color: .black.opacity(0.3), radius: 4, y: 1)
                    .padding(14)
            }
            .frame(height: 96)
            .clipShape(.rect(cornerRadius: 18))
            .contentShape(.rect(cornerRadius: 18))
        }
        .buttonStyle(TilePressStyle())
        .sensoryFeedback(.impact(weight: .light), trigger: taps)
    }
}

private struct TilePressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.96 : 1)
            .animation(.spring(duration: 0.25, bounce: 0.3), value: configuration.isPressed)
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
            Image(systemName: "exclamationmark.circle.fill")
                .font(.system(size: 20))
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
        .padding(.horizontal, 18)
        .padding(.vertical, 14)
        .glassEffect(.regular, in: .rect(cornerRadius: Radius.card))
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Screen scaffolding

extension View {
    /// Midnight page with a large bold title (Apple TV style), used by every tab.
    @ViewBuilder
    func pyroScreen(_ title: String) -> some View {
        let base = self
            .scrollContentBackground(.hidden)
            .background(Color.night.ignoresSafeArea())
            .navigationTitle(title)
        #if os(iOS)
        base.toolbarColorScheme(.dark, for: .navigationBar)
        #else
        base
        #endif
    }
}
