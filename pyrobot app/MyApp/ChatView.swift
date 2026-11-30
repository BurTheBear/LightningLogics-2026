import SwiftUI

struct ChatView: View {
    @Environment(PyroStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var draft = ""
    @FocusState private var composerFocused: Bool

    private let suggestions = [
        "Is the kitchen clear?",
        "Go to the grill",
        "What happened last?",
        "Return to dock",
    ]

    var body: some View {
        NavigationStack {
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(spacing: 12) {
                        ForEach(store.messages) { message in
                            MessageBubble(message: message)
                                .id(message.id)
                        }
                        if store.isPyroTyping {
                            TypingBubble().id("typing")
                        }
                        if store.messages.count <= 1 {
                            SuggestionList(suggestions: suggestions) { store.ask($0) }
                        }
                    }
                    .padding()
                }
                .scrollDismissesKeyboard(.interactively)
                .defaultScrollAnchor(.bottom)
                .onChange(of: store.messages.count) {
                    if let last = store.messages.last?.id {
                        withAnimation { proxy.scrollTo(last, anchor: .bottom) }
                    }
                }
                .onChange(of: store.isPyroTyping) {
                    if store.isPyroTyping { withAnimation { proxy.scrollTo("typing", anchor: .bottom) } }
                }
            }
            .safeAreaInset(edge: .bottom) { composer }
            .navigationTitle("Pyro")
            .inlineTitle()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close", systemImage: "xmark") { dismiss() }
                }
                ToolbarItem(placement: .primaryAction) {
                    Button("New chat", systemImage: "square.and.pencil") { store.newChat() }
                        .disabled(store.messages.count <= 1)
                }
            }
        }
    }

    private var composer: some View {
        HStack(alignment: .bottom, spacing: 8) {
            TextField("Ask Pyro…", text: $draft, axis: .vertical)
                .lineLimit(1...5)
                .focused($composerFocused)
                .onSubmit(send)
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                .pyroGlass(in: .rect(cornerRadius: 22))

            Button(action: send) {
                Image(systemName: "arrow.up")
                    .font(.body.weight(.semibold))
                    .frame(width: 40, height: 40)
            }
            .buttonStyle(.borderedProminent)
            .buttonBorderShape(.circle)
            .disabled(draft.trimmingCharacters(in: .whitespaces).isEmpty || store.isPyroTyping)
            .accessibilityLabel("Send")
        }
        .padding(.horizontal)
        .padding(.vertical, 8)
    }

    private func send() {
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
            if !isUser { PyroAvatar() }

            Text(message.text)
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .foregroundStyle(isUser ? Color.white : Color.primary)
                .background(
                    isUser ? AnyShapeStyle(.tint) : AnyShapeStyle(.background.secondary),
                    in: .rect(cornerRadius: 20)
                )
                .textSelection(.enabled)

            if !isUser { Spacer(minLength: 48) }
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(isUser ? "You" : "Pyro"): \(message.text)")
    }
}

private struct PyroAvatar: View {
    var body: some View {
        Image("PyroLogo")
            .resizable()
            .scaledToFit()
            .foregroundStyle(.white)
            .padding(6)
            .frame(width: 28, height: 28)
            .background(.black, in: .circle)
            .accessibilityHidden(true)
    }
}

private struct TypingBubble: View {
    var body: some View {
        HStack(alignment: .bottom, spacing: 8) {
            PyroAvatar()
            Image(systemName: "ellipsis")
                .font(.title3)
                .symbolEffect(.variableColor.iterative, options: .repeating)
                .foregroundStyle(.secondary)
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
                .background(.background.secondary, in: .rect(cornerRadius: 20))
            Spacer()
        }
        .accessibilityLabel("Pyro is typing")
    }
}

private struct SuggestionList: View {
    var suggestions: [String]
    var onPick: (String) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Try asking")
                .font(.footnote.weight(.semibold))
                .foregroundStyle(.secondary)
            ForEach(suggestions, id: \.self) { text in
                Button(text) { onPick(text) }
                    .buttonStyle(.bordered)
                    .buttonBorderShape(.capsule)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.top, 8)
    }
}

#Preview {
    ChatView().environment(PyroStore())
}
