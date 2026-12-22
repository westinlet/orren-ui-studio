import SwiftUI

struct ContentView: View {
    @StateObject private var vm = ChatViewModel()

    private let pine = Color(red: 0.08, green: 0.24, blue: 0.17)
    private let stoneBg = Color(red: 0.96, green: 0.95, blue: 0.93)
    private let amber = Color(red: 0.85, green: 0.47, blue: 0.02)

    private let starters = [
        "What is the ETA and carrier for order SS-2026-4812?",
        "Confirm my Enterprise Fleet SLA and pre-approved PO limit.",
    ]

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                // Focused Order Context Pill Bar
                HStack(spacing: 8) {
                    Image(systemName: "shippingbox.fill")
                        .font(.caption)
                        .foregroundStyle(pine)
                    Text("Order in focus:")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    Picker("Order", selection: $vm.focusedOrderId) {
                        Text("SS-2026-4812").tag("SS-2026-4812")
                        Text("SS-2026-4690").tag("SS-2026-4690")
                    }
                    .pickerStyle(.segmented)
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                .background(stoneBg)

                Divider()

                if vm.messages.isEmpty {
                    emptyState
                } else {
                    ScrollViewReader { proxy in
                        ScrollView {
                            LazyVStack(spacing: 12) {
                                ForEach(vm.messages) { message in
                                    messageRow(message)
                                        .id(message.id)
                                }
                            }
                            .padding(16)
                        }
                        .onChange(of: vm.messages.last?.text) { _, _ in
                            if let last = vm.messages.last {
                                withAnimation(.easeOut(duration: 0.15)) {
                                    proxy.scrollTo(last.id, anchor: .bottom)
                                }
                            }
                        }
                    }
                }

                if let err = vm.errorMessage {
                    Text(err)
                        .font(.caption)
                        .foregroundStyle(.white)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 8)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color.red.opacity(0.85))
                }

                Divider()

                // Native SwiftUI Composer
                HStack(spacing: 10) {
                    TextField("Ask Summit Supply...", text: $vm.draft, axis: .vertical)
                        .lineLimit(1 ... 4)
                        .textFieldStyle(.plain)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .background(stoneBg, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                        .disabled(vm.isStreaming)

                    Button {
                        Task { await vm.send() }
                    } label: {
                        Group {
                            if vm.isStreaming {
                                ProgressView()
                                    .tint(.white)
                            } else {
                                Image(systemName: "arrow.up")
                                    .font(.system(size: 15, weight: .bold))
                                    .foregroundStyle(.white)
                            }
                        }
                        .frame(width: 38, height: 38)
                        .background(pine, in: Circle())
                    }
                    .disabled(vm.isStreaming || vm.draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .background(Color(.systemBackground))
            }
            .navigationTitle("Summit Supply")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .principal) {
                    VStack(spacing: 1) {
                        Text("Summit Supply")
                            .font(.headline)
                        Text("Native SwiftUI · Raw REST/SSE")
                            .font(.caption2.weight(.medium))
                            .foregroundStyle(amber)
                    }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        vm.reset()
                    } label: {
                        Image(systemName: "square.and.pencil")
                            .foregroundStyle(pine)
                    }
                    .accessibilityLabel("New conversation")
                }
            }
            .task {
                if let autoPrompt = ProcessInfo.processInfo.environment["ORREN_INITIAL_PROMPT"],
                   !autoPrompt.isEmpty,
                   vm.messages.isEmpty
                {
                    await vm.send(autoPrompt)
                }
            }
        }
    }

    private var emptyState: some View {
        ScrollView {
            VStack(spacing: 16) {
                Image(systemName: "mountain.2.fill")
                    .font(.system(size: 38))
                    .foregroundStyle(pine)
                    .padding(16)
                    .background(pine.opacity(0.1), in: RoundedRectangle(cornerRadius: 20, style: .continuous))

                Text("100% Native SwiftUI Support")
                    .font(.title3.weight(.bold))

                Text("Streams SSE live via URLSession.bytes from your Next.js backend — zero JavaScript or Orren UI SDK.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 24)

                VStack(spacing: 10) {
                    ForEach(starters, id: \.self) { prompt in
                        Button {
                            Task { await vm.send(prompt) }
                        } label: {
                            HStack {
                                Text(prompt)
                                    .font(.subheadline)
                                    .foregroundStyle(.primary)
                                    .multilineTextAlignment(.leading)
                                Spacer()
                                Image(systemName: "arrow.up.right")
                                    .font(.caption)
                                    .foregroundStyle(pine)
                            }
                            .padding(14)
                            .background(stoneBg, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.top, 6)
                .padding(.horizontal, 16)
            }
            .padding(.top, 44)
        }
    }

    @ViewBuilder
    private func messageRow(_ message: ChatMessage) -> some View {
        HStack {
            if message.role == .user { Spacer(minLength: 42) }

            VStack(alignment: .leading, spacing: 6) {
                if !message.toolNames.isEmpty {
                    HStack(spacing: 6) {
                        ForEach(message.toolNames, id: \.self) { name in
                            Label(name, systemImage: "wrench.and.screwdriver.fill")
                                .font(.caption2.weight(.medium))
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(pine.opacity(0.12), in: Capsule())
                                .foregroundStyle(pine)
                        }
                    }
                }

                renderedText(message.text.isEmpty && vm.isStreaming ? "Thinking..." : message.text)
                    .font(.body)
                    .foregroundStyle(message.role == .user ? .white : .primary)
                    .textSelection(.enabled)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .background(
                message.role == .user ? pine : stoneBg,
                in: RoundedRectangle(cornerRadius: 18, style: .continuous)
            )

            if message.role == .assistant { Spacer(minLength: 42) }
        }
    }

    private func renderedText(_ raw: String) -> Text {
        if let attr = try? AttributedString(
            markdown: raw,
            options: AttributedString.MarkdownParsingOptions(
                interpretedSyntax: .inlineOnlyPreservingWhitespace
            )
        ) {
            return Text(attr)
        }
        return Text(raw)
    }
}
