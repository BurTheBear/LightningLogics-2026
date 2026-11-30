import SwiftUI

struct ChatView: View {
    @Environment(PyroStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var draft = ""
    @FocusState private var composerFocused: Bool

    private let suggestions = [
        "Is the kitchen clear?",
        "Stop",
        "Go to the grill",
        "What happened last?",
    ]

    private var canSend: Bool {
        !draft.trimmingCharacters(in: .whitespaces).isEmpty && !store.isPyroTyping
    }

    var body: some View {
        NavigationStack {
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 12) {
                        ForEach(store.messages) { message in
                            MessageBubble(message: message)
                                .id(message.id)
                        }
                        if store.isPyroTyping {
                            Text("Pyro is typing")
                                .font(.system(.footnote, design: .monospaced))
                                .foregroundStyle(Color.ink3)
                                .padding(.leading, 36)
                                .id("typing")
                        }
                        if store.messages.count <= 1 {
                            suggestionList
                        }
                    }
                    .padding(16)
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
            .pyroScreen("Pyro")
            .inlineTitle()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                        .tint(Color.ink2)
                }
                ToolbarItem(placement: .primaryAction) {
                    Button("New chat") { store.newChat() }
                        .tint(Color.pyroBlue)
                        .disabled(store.messages.count <= 1)
                }
            }
        }
        .presentationBackground(Color.night)
    }

    private var suggestionList: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Try asking")
                .font(.footnote)
                .foregroundStyle(Color.ink3)
            ForEach(suggestions, id: \.self) { text in
                Button(text) { store.ask(text) }
                    .buttonStyle(.pyro(.quiet, fullWidth: false))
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
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
                .background(Color.panel, in: .rect(cornerRadius: Radius.card))
                .overlay(RoundedRectangle(cornerRadius: Radius.card).strokeBorder(Color.line))

            Button(action: send) {
                Image(systemName: "arrow.up")
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundStyle(canSend ? Color.white : Color.ink3)
                    .frame(width: 44, height: 44)
                    .background(canSend ? Color.pyroBlue : Color.panelHigh, in: .rect(cornerRadius: 12))
            }
            .buttonStyle(.plain)
            .disabled(!canSend)
            .accessibilityLabel("Send")
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .background(Color.night)
    }

    private func send() {
        guard canSend else { return }
        store.ask(draft)
        draft = ""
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
                    .padding(4)
                    .frame(width: 28, height: 28)
                    .background(Color.panel, in: .rect(cornerRadius: 8))
            }

            Text(message.text)
                .font(.body)
                .foregroundStyle(isUser ? Color.white : Color.ink)
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .background(isUser ? Color.pyroBlue : Color.panel, in: .rect(cornerRadius: Radius.card))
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
