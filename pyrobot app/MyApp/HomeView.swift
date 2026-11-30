import SwiftUI
import Charts

// MARK: - Stats shown in the dark header

struct DayPoint: Identifiable {
    var day: Date
    var value: Double
    var id: Date { day }
}

enum HomeMetric: String, CaseIterable, Identifiable {
    case alerts = "Alerts"
    case fires = "Fires"
    case smoke = "Smoke"
    case patrol = "Patrol hrs"
    case battery = "Avg battery"

    var id: String { rawValue }

    /// Made-up history until the robot sends real data.
    func series(days: Int) -> [DayPoint] {
        let all: [DayPoint] = (0..<30).map { i in
            let day = Calendar.current.date(byAdding: .day, value: i - 29, to: .now) ?? .now
            return DayPoint(day: day, value: value(on: i))
        }
        return Array(all.suffix(days))
    }

    func summary(days: Int) -> String {
        let values = series(days: days).map(\.value)
        if self == .battery {
            return "\(Int(values.reduce(0, +) / Double(max(values.count, 1))))%"
        }
        return "\(Int(values.reduce(0, +)))"
    }

    private func value(on i: Int) -> Double {
        func noise(_ seed: Double) -> Double {
            let x = sin(Double(i) * 12.9898 + seed) * 43758.5453
            return x - x.rounded(.down)
        }
        let fire: Double = [12, 21].contains(i) ? 1 : 0
        let smoke: Double = noise(3) > 0.72 ? (noise(7) > 0.5 ? 2 : 1) : 0
        switch self {
        case .fires: return fire
        case .smoke: return smoke
        case .alerts: return fire + smoke
        case .patrol: return (6 + noise(11) * 4).rounded()
        case .battery: return (62 + noise(5) * 33).rounded()
        }
    }
}

// MARK: - Home

struct HomeView: View {
    @Environment(PyroStore.self) private var store
    @Binding var tab: AppTab
    @Binding var showSettings: Bool

    @State private var metric: HomeMetric = .alerts
    @State private var days = 30
    @State private var setupDone: Set<String> = ["Pick your stations", "Connect the camera", "Add your chefs", "Charge the robot", "Learn the stop button"]

    private let setupSteps = [
        "Pick your stations",
        "Connect the camera",
        "Add your chefs",
        "Charge the robot",
        "Learn the stop button",
        "Connect the robot to Wi-Fi",
        "Test the blanket arm (cold pan)",
        "Run a practice drill",
    ]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 0) {
                    header
                        .environment(\.colorScheme, .dark)
                    sheet
                }
            }
            .background(
                LinearGradient(stops: [.init(color: .black, location: 0.5),
                                       .init(color: .pyroSheet, location: 0.5)],
                               startPoint: .top, endPoint: .bottom)
                .ignoresSafeArea()
            )
            .inlineTitle()
            .darkNavBar()
            .toolbar {
                ToolbarItem(placement: .navigation) {
                    Button { showSettings = true } label: {
                        Text(String(store.role.rawValue.prefix(1)))
                            .font(.headline)
                            .foregroundStyle(.white)
                            .frame(width: 36, height: 36)
                            .background(Color.purple.gradient, in: .circle)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Profile and settings")
                }
                ToolbarItem(placement: .principal) {
                    HStack(spacing: 8) {
                        Image("PyroLogo")
                            .resizable()
                            .scaledToFit()
                            .foregroundStyle(.white)
                            .padding(4)
                            .frame(width: 26, height: 26)
                            .background(Color(white: 0.12), in: .rect(cornerRadius: 7))
                        Text("PyroBot")
                            .font(.headline)
                    }
                }
                ToolbarItem(placement: .primaryAction) {
                    Button("Events", systemImage: "bell") { tab = .events }
                }
            }
        }
    }

    // MARK: Dark header

    private var header: some View {
        VStack(spacing: 18) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    LiveChip(mode: store.mode)
                    ForEach(HomeMetric.allCases) { m in
                        MetricChip(title: m.rawValue, value: m.summary(days: days), isOn: metric == m) {
                            withAnimation(.snappy) { metric = m }
                        }
                    }
                }
                .padding(.horizontal, 16)
            }

            Chart(metric.series(days: days)) { point in
                AreaMark(x: .value("Day", point.day, unit: .day),
                         y: .value(metric.rawValue, point.value))
                    .interpolationMethod(.catmullRom)
                    .foregroundStyle(LinearGradient(colors: [.orange.opacity(0.35), .clear],
                                                    startPoint: .top, endPoint: .bottom))
                LineMark(x: .value("Day", point.day, unit: .day),
                         y: .value(metric.rawValue, point.value))
                    .interpolationMethod(.catmullRom)
                    .foregroundStyle(.orange)
                    .lineStyle(StrokeStyle(lineWidth: 2.5, lineCap: .round))
            }
            .chartXAxis {
                AxisMarks(values: .stride(by: .day, count: days == 30 ? 10 : 2)) { _ in
                    AxisValueLabel(format: .dateTime.month(.abbreviated).day())
                }
            }
            .chartYAxis {
                AxisMarks(position: .leading, values: .automatic(desiredCount: 2)) { _ in
                    AxisGridLine()
                    AxisValueLabel()
                }
            }
            .frame(height: 190)
            .padding(.horizontal, 16)
            .animation(.snappy, value: metric)
            .animation(.snappy, value: days)

            HStack(spacing: 10) {
                Menu {
                    Picker("Range", selection: $days) {
                        Text("Last 7 days").tag(7)
                        Text("Last 30 days").tag(30)
                    }
                } label: {
                    Label("\(days) days", systemImage: "calendar")
                }
                Button("View events", systemImage: "list.bullet.rectangle") { tab = .events }
            }
            .buttonStyle(.bordered)
            .buttonBorderShape(.capsule)
            .tint(.white)
            .padding(.bottom, 24)
        }
        .padding(.top, 8)
        .frame(maxWidth: .infinity)
        .background(Color.black)
    }

    // MARK: White sheet

    private var sheet: some View {
        VStack(alignment: .leading, spacing: 28) {
            Text("\(Text("\(greeting)!").foregroundStyle(.secondary)) Here's your kitchen")
                .font(.title2.weight(.semibold))

            if let alert = store.activeAlert {
                AlertCard(alert: alert, onSafe: store.clearAlert, onControl: { tab = .control })
            } else {
                TipBanner()
            }

            VStack(alignment: .leading, spacing: 10) {
                Text("Get PyroBot ready").font(.title3.weight(.semibold))
                Text("Finish these to keep your kitchen covered")
                    .foregroundStyle(.secondary)
                Text("\(setupDone.count) / \(setupSteps.count) completed")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 6)
                    .overlay(Capsule().strokeBorder(.quaternary))
                Card {
                    ForEach(setupSteps, id: \.self) { step in
                        let done = setupDone.contains(step)
                        CardRow(
                            title: step,
                            icon: done ? "checkmark.circle.fill" : "circle",
                            iconStyle: done ? AnyShapeStyle(.primary) : AnyShapeStyle(.tertiary)
                        ) {
                            withAnimation(.snappy) {
                                if done { setupDone.remove(step) } else { setupDone.insert(step) }
                            }
                        }
                        .sensoryFeedback(.success, trigger: done) { _, new in new }
                        if step != setupSteps.last { Divider().padding(.leading, 52) }
                    }
                }
                .padding(.top, 6)
            }

            VStack(alignment: .leading, spacing: 10) {
                Text("Quick actions").font(.title3.weight(.semibold))
                Card {
                    Menu {
                        ForEach(Zone.allCases) { zone in
                            Button(zone.rawValue, systemImage: zone.symbol) { store.go(to: zone) }
                        }
                    } label: {
                        CardRowLabel(title: "Send Pyro to a station", icon: "location")
                    }
                    .buttonStyle(.plain)
                    Divider().padding(.leading, 52)
                    CardRow(title: "Start patrol", icon: "figure.walk") { store.startPatrol() }
                    Divider().padding(.leading, 52)
                    CardRow(title: "Return to dock", icon: "bolt") { store.dock() }
                    Divider().padding(.leading, 52)
                    CardRow(title: "Test a smoke alert", icon: "smoke") { store.simulateSmokeAlert() }
                }
            }

            VStack(alignment: .leading, spacing: 10) {
                Text("Recent events").font(.title3.weight(.semibold))
                Card {
                    ForEach(store.incidents.prefix(3)) { incident in
                        IncidentRow(incident: incident)
                            .padding(.horizontal, 16)
                            .padding(.vertical, 12)
                        if incident.id != store.incidents.prefix(3).last?.id {
                            Divider().padding(.leading, 56)
                        }
                    }
                }
            }

            Text("PyroBot helps with small, contained fires only. It never replaces your extinguishers, hood system or sprinklers. For a big fire, get everyone out and call 911.")
                .font(.footnote)
                .foregroundStyle(.secondary)
        }
        .padding(20)
        .padding(.top, 8)
        .padding(.bottom, 24)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.pyroSheet,
                    in: UnevenRoundedRectangle(topLeadingRadius: 28, topTrailingRadius: 28))
        .animation(.snappy, value: store.activeAlert?.id)
    }

    private var greeting: String {
        switch Calendar.current.component(.hour, from: .now) {
        case 5..<12: "Good morning"
        case 12..<17: "Good afternoon"
        default: "Good evening"
        }
    }
}

// MARK: - Header pieces

private struct LiveChip: View {
    var mode: RobotMode
    @State private var pulse = false

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Live").font(.subheadline).foregroundStyle(.secondary)
            HStack(spacing: 6) {
                Circle()
                    .fill(mode == .stopped ? Color.red : Color.green)
                    .frame(width: 10, height: 10)
                    .overlay(
                        Circle().stroke(mode == .stopped ? Color.red : Color.green, lineWidth: 2)
                            .scaleEffect(pulse ? 2 : 1)
                            .opacity(pulse ? 0 : 0.8)
                    )
                Text(mode.rawValue)
                    .font(.headline)
                    .lineLimit(1)
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .onAppear {
            withAnimation(.easeOut(duration: 1.4).repeatForever(autoreverses: false)) { pulse = true }
        }
        .accessibilityElement(children: .combine)
    }
}

private struct MetricChip: View {
    var title: String
    var value: String
    var isOn: Bool
    var action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 4) {
                Text(title).font(.subheadline).foregroundStyle(.secondary)
                Text(value).font(.title2.weight(.semibold)).monospacedDigit()
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .background {
                if isOn {
                    RoundedRectangle(cornerRadius: 16)
                        .fill(Color(white: 0.15))
                        .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Color(white: 0.25)))
                }
            }
            .contentShape(.rect(cornerRadius: 16))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isOn ? .isSelected : [])
    }
}

// MARK: - Sheet pieces

private struct TipBanner: View {
    var body: some View {
        HStack(spacing: 14) {
            Image(systemName: "lightbulb")
                .font(.title2.weight(.semibold))
                .foregroundStyle(.white)
                .frame(width: 44, height: 44)
                .background(.white.opacity(0.18), in: .rect(cornerRadius: 12))
            VStack(alignment: .leading, spacing: 2) {
                Text("Pyro tip | Friday rush").font(.headline)
                Text("Fryers smoke most from 6–8 pm. Pyro will patrol there more.")
                    .font(.subheadline)
                    .opacity(0.9)
            }
            Spacer(minLength: 0)
        }
        .foregroundStyle(.white)
        .padding(16)
        .background(
            LinearGradient(colors: [Color(red: 1, green: 0.45, blue: 0.1), Color(red: 0.86, green: 0.2, blue: 0.1)],
                           startPoint: .topLeading, endPoint: .bottomTrailing),
            in: .rect(cornerRadius: 20)
        )
        .accessibilityElement(children: .combine)
    }
}

private struct AlertCard: View {
    var alert: Incident
    var onSafe: () -> Void
    var onControl: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label {
                VStack(alignment: .leading, spacing: 2) {
                    Text("\(alert.kind.rawValue) at the \(alert.zone.rawValue)").font(.headline)
                    Text(alert.note).font(.subheadline).foregroundStyle(.secondary)
                }
            } icon: {
                Image(systemName: alert.symbol).foregroundStyle(alert.tint)
            }
            HStack {
                Button("Mark as safe", systemImage: "checkmark", action: onSafe)
                    .buttonStyle(.borderedProminent)
                Button("Controls", systemImage: "gamecontroller", action: onControl)
                    .buttonStyle(.bordered)
            }
            .buttonBorderShape(.capsule)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.orange.opacity(0.12), in: .rect(cornerRadius: 20))
        .overlay(RoundedRectangle(cornerRadius: 20).strokeBorder(.orange.opacity(0.4)))
    }
}

/// White rounded box with a thin border, like a grouped list.
struct Card<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        VStack(spacing: 0) { content }
            .background(Color.pyroSheet, in: .rect(cornerRadius: 18))
            .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(.quaternary))
    }
}

struct CardRow: View {
    var title: String
    var icon: String
    var iconStyle = AnyShapeStyle(.primary)
    var action: () -> Void

    var body: some View {
        Button(action: action) {
            CardRowLabel(title: title, icon: icon, iconStyle: iconStyle)
        }
        .buttonStyle(.plain)
    }
}

struct CardRowLabel: View {
    var title: String
    var icon: String
    var iconStyle = AnyShapeStyle(.primary)

    var body: some View {
        HStack(spacing: 14) {
            Image(systemName: icon)
                .font(.title3)
                .foregroundStyle(iconStyle)
                .frame(width: 26)
            Text(title)
                .font(.body)
                .foregroundStyle(.primary)
                .multilineTextAlignment(.leading)
            Spacer(minLength: 8)
            Image(systemName: "chevron.right")
                .font(.footnote.weight(.semibold))
                .foregroundStyle(.tertiary)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 14)
        .contentShape(.rect)
    }
}

struct IncidentRow: View {
    var incident: Incident

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            Image(systemName: incident.symbol)
                .font(.title3)
                .foregroundStyle(incident.tint)
                .frame(width: 26)
            VStack(alignment: .leading, spacing: 2) {
                HStack {
                    Text("\(incident.kind.rawValue) · \(incident.zone.rawValue)")
                        .font(.headline)
                    Spacer()
                    Text(incident.date, format: .relative(presentation: .named))
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Text(incident.note)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
        }
    }
}

extension View {
    /// Black nav bar with white status bar text on iPhone, like the dark header.
    @ViewBuilder
    func darkNavBar() -> some View {
        #if os(iOS)
        self
            .toolbarBackground(Color.black, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
        #else
        self
        #endif
    }
}

#Preview {
    HomeView(tab: .constant(.home), showSettings: .constant(false))
        .environment(PyroStore())
}
