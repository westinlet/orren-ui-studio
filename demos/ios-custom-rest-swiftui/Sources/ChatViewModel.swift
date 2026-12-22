import Foundation
import SwiftUI

struct ChatMessage: Identifiable, Equatable {
    let id = UUID()
    let role: Role
    var text: String
    var toolNames: [String] = []

    enum Role {
        case user
        case assistant
    }
}

@MainActor
final class ChatViewModel: ObservableObject {
    @Published var messages: [ChatMessage] = []
    @Published var draft: String = ""
    @Published var isStreaming: Bool = false
    @Published var errorMessage: String?
    @Published var focusedOrderId: String = "SS-2026-4812"
    @Published private(set) var sessionId: String?

    private let client: OrrenRestClient

    init() {
        let configured =
            ProcessInfo.processInfo.environment["ORREN_BACKEND_URL"]
            ?? (Bundle.main.object(forInfoDictionaryKey: "ORREN_BACKEND_URL") as? String)
            ?? "http://127.0.0.1:3100"
        self.client = OrrenRestClient(backendBaseURL: URL(string: configured)!)
    }

    func reset() {
        sessionId = nil
        messages = []
        errorMessage = nil
    }

    func send(_ overridePrompt: String? = nil) async {
        let prompt = (overridePrompt ?? draft).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !prompt.isEmpty, !isStreaming else { return }

        errorMessage = nil
        if overridePrompt == nil {
            draft = ""
        }
        isStreaming = true

        messages.append(ChatMessage(role: .user, text: prompt))
        let botMessage = ChatMessage(role: .assistant, text: "")
        messages.append(botMessage)
        let botId = botMessage.id

        do {
            let sid: String
            if let existing = sessionId {
                sid = existing
            } else {
                sid = try await client.createSession()
                sessionId = sid
            }

            let stream = await client.streamMessage(
                sessionId: sid,
                content: prompt,
                focusedOrderId: focusedOrderId
            )

            for try await event in stream {
                guard let idx = messages.firstIndex(where: { $0.id == botId }) else { continue }
                switch event.type {
                case "text_delta":
                    if let delta = event.delta {
                        messages[idx].text += delta
                    }
                case "tool_start":
                    if let tool = event.toolName, !messages[idx].toolNames.contains(tool) {
                        messages[idx].toolNames.append(tool)
                    }
                case "error":
                    errorMessage = event.message ?? event.error ?? "Agent returned an error."
                default:
                    break
                }
            }
        } catch {
            errorMessage = error.localizedDescription
            messages.removeAll { $0.id == botId }
        }

        isStreaming = false
    }
}
