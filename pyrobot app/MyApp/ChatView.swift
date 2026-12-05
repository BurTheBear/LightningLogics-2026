import SwiftUI

struct ChatView: View {
    @Environment(PyroStore.self) private var store
    @State private var draft = ""
    @FocusState private var composerFocused: Bool

    private let suggestions = [
        "Is the kitchen clear?",
        "Stop",
        "Go to the grill",
        "What happened last?",
    ]

    private var canSend: Bool {
        !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !store.isPyroTyping
    }

    var body: some View {
        NavigationStack {
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 12) {
                        ForEach(store.messages) { message in
                            MessageBubble(message: message)
                                .id(message.id)
                                .transition(.asymmetric(
                                    insertion: .scale(scale: 0.85, anchor: message.sender == .user ? .bottomTrailing : .bottomLeading)
                                        .combined(with: .opacity),
                                    removal: .opacity))
                        }
                        if store.isPyroTyping {
                            TypingDots()
                                .padding(.leading, 40)
                                .id("typing")
                                .transition(.opacity.combined(with: .scale(scale: 0.8, anchor: .leading)))
                        }
                        if store.messages.count <= 1 {
                            suggestionList
                        }
                    }
                    .padding(16)
                    .animation(.spring(duration: 0.4, bounce: 0.25), value: store.messages.count)
                    .animation(.easeOut(duration: 0.2), value: store.isPyroTyping)
                }
                .scrollDismissesKeyboard(.interactively)
                .defaultScrollAnchor(.bottom)
                .onChange(of: store.messages.count) {
                    if let last = store.messages.last?.id {
                        withAnimation(.easeOut(duration: 0.2)) { proxy.scrollTo(last, anchor: .bottom) }
                    }
                }
            }
            .safeAreaInset(edge: .bottom) { composer }
            .background(alignment: .top) {
                FlameBackdrop(heat: 0.25)
                    .frame(height: 360)
                    .mask(LinearGradient(colors: [.black, .black.opacity(0.6), .clear], startPoint: .top, endPoint: .bottom))
                    .opacity(0.7)
                    .ignoresSafeArea()
            }
            .pyroScreen("Ask Pyro")
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Button("New chat", systemImage: "square.and.pencil") { store.newChat() }
                        .disabled(store.messages.count <= 1)
                }
            }
        }
    }

    private var suggestionList: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Try asking")
                .font(.footnote)
                .foregroundStyle(Color.ink3)
            ForEach(Array(suggestions.enumerated()), id: \.element) { index, text in
                Button(text) { store.ask(text) }
                    .buttonStyle(.pyro(.quiet, fullWidth: false))
                    .font(.subheadline)
                    .riseIn(delay: 0.1 + Double(index) * 0.06)
            }
        }
        .padding(.top, 8)
    }

    private var composer: some View {
        HStack(alignment: .bottom, spacing: 8) {
            TextField("Ask Pyro", text: $draft,
                      prompt: Text("Ask Pyro").foregroundStyle(Color.ink3), axis: .vertical)
                .lineLimit(1...5)
                .focused($composerFocused)
                .onSubmit(send)
                .foregroundStyle(Color.ink)
                .padding(.horizontal, 18)
                .padding(.vertical, 13)
                .glassEffect(.regular.interactive(), in: .rect(cornerRadius: 24))

            Button(action: send) {
                Image(systemName: "arrow.up")
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundStyle(canSend ? Color.night : Color.ink3)
                    .frame(width: 48, height: 48)
                    .background {
                        if canSend { Circle().fill(LinearGradient.flame) }
                    }
                    .glassEffect(.regular.interactive(), in: .circle)
            }
            .buttonStyle(.plain)
            .disabled(!canSend)
            .accessibilityLabel("Send")
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
    }

    private func send() {
        guard canSend else { return }
        store.ask(draft)
        draft = ""
    }
}

/// Three dots that bounce in turn while Pyro writes a reply.
private struct TypingDots: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        TimelineView(.animation(paused: reduceMotion)) { context in
            let t = context.date.timeIntervalSinceReferenceDate
            HStack(spacing: 5) {
                ForEach(0..<3) { i in
                    Circle()
                        .fill(Color.ink2)
                        .frame(width: 7, height: 7)
                        .offset(y: reduceMotion ? 0 : -3 * max(0, sin(t * 6 - Double(i) * 0.7)))
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 13)
            .background(Color.panel, in: .capsule)
        }
        .accessibilityLabel("Pyro is typing")
    }
}

private struct MessageBubble: View {
    var message: ChatMessage
    private var isUser: Bool { message.sender == .user }

    var body: some View {
        HStack(alignment: .bottom, spacing: 8) {
            if isUser { Spacer(minLength: 48) }
            if !isUser {
                PyroFace()
                    .padding(5)
                    .frame(width: 32, height: 32)
                    .glassEffect(.regular, in: .circle)
            }

            Text(message.text)
                .font(.body)
                .foregroundStyle(isUser ? Color.night : Color.ink)
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .background(isUser ? Color.pyroBlue : Color.panel, in: .rect(cornerRadius: 20))
                .textSelection(.enabled)

            if !isUser { Spacer(minLength: 48) }
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(isUser ? "You" : "Pyro"): \(message.text)")
    }
}

#Preview {
    ChatView().environment(PyroStore())
}
