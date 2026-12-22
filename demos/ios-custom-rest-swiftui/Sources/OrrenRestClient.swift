import Foundation

struct OrrenStreamEvent: Decodable {
    let type: String
    let delta: String?
    let toolName: String?
    let message: String?
    let error: String?
}

private struct CreateSessionResponse: Decodable {
    struct SessionObj: Decodable {
        let _id: String
    }
    let session: SessionObj?
    let sessionId: String?
    let _id: String?
    let error: String?

    var resolvedId: String? {
        session?._id ?? sessionId ?? _id
    }
}

/// Minimal Swift client talking strictly to YOUR backend (/api/orren/sessions/*).
/// Your Orren Organization API Key (`orren_org_...`) never enters the iOS binary.
actor OrrenRestClient {
    let backendBaseURL: URL

    init(backendBaseURL: URL) {
        self.backendBaseURL = backendBaseURL
    }

    func createSession(personaId: String = "summit_user_maya_lin") async throws -> String {
        let url = backendBaseURL.appendingPathComponent("api/orren/sessions")
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let payload: [String: Any] = [
            "personaId": personaId,
            "title": "Summit Supply SwiftUI Support",
            "includeServerContext": true,
        ]
        request.httpBody = try JSONSerialization.data(withJSONObject: payload)

        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse else {
            throw URLError(.badServerResponse)
        }
        let decoded = try? JSONDecoder().decode(CreateSessionResponse.self, from: data)
        guard (200 ..< 300).contains(http.statusCode), let id = decoded?.resolvedId else {
            let errMsg = decoded?.error ?? String(data: data, encoding: .utf8) ?? "HTTP \(http.statusCode)"
            throw NSError(domain: "OrrenRestClient", code: http.statusCode, userInfo: [NSLocalizedDescriptionKey: errMsg])
        }
        return id
    }

    func streamMessage(
        sessionId: String,
        content: String,
        focusedOrderId: String
    ) -> AsyncThrowingStream<OrrenStreamEvent, Error> {
        AsyncThrowingStream { continuation in
            let task = Task {
                do {
                    let url = backendBaseURL
                        .appendingPathComponent("api/orren/sessions")
                        .appendingPathComponent(sessionId)
                        .appendingPathComponent("messages")
                    var request = URLRequest(url: url)
                    request.httpMethod = "POST"
                    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                    request.setValue("text/event-stream", forHTTPHeaderField: "Accept")
                    let body: [String: Any] = [
                        "content": content,
                        "turnContext": [
                            "client": "native-swiftui-ios",
                            "focusedOrderId": focusedOrderId,
                        ],
                    ]
                    request.httpBody = try JSONSerialization.data(withJSONObject: body)

                    let (bytes, response) = try await URLSession.shared.bytes(for: request)
                    guard let http = response as? HTTPURLResponse, (200 ..< 300).contains(http.statusCode) else {
                        throw URLError(.badServerResponse)
                    }

                    let decoder = JSONDecoder()
                    for try await rawLine in bytes.lines {
                        let line = rawLine.trimmingCharacters(in: .whitespacesAndNewlines)
                        guard line.hasPrefix("data:") else { continue }
                        let payload = line.dropFirst(5).trimmingCharacters(in: .whitespaces)
                        if payload.isEmpty || payload == "[DONE]" { continue }
                        if let data = payload.data(using: .utf8),
                           let event = try? decoder.decode(OrrenStreamEvent.self, from: data)
                        {
                            continuation.yield(event)
                        }
                    }
                    continuation.finish()
                } catch {
                    continuation.finish(throwing: error)
                }
            }
            continuation.onTermination = { _ in task.cancel() }
        }
    }
}
