# Guide: Completely Custom UIs via Raw REST & SSE (Web, React Native & Native SwiftUI)

> **Sources:**  
> - Web React (Zero SDK): [`../web/app/custom-rest/page.tsx`](../web/app/custom-rest/page.tsx)  
> - React Native (Zero SDK): [`../mobile-custom-rest/App.tsx`](../mobile-custom-rest/App.tsx)  
> - Native SwiftUI (Zero JS / Zero SDK): [`../ios-custom-rest-swiftui/Sources/`](../ios-custom-rest-swiftui/Sources)  
> **Live Docs:** [orren.so/docs/demos/custom-rest](https://orren.so/docs/demos/custom-rest)

Orren UI Studio is completely optional. Because Orren's Agent Gateway exposes a clean REST + Server-Sent Events (SSE) API, you can build a **100% custom frontend** in any framework or native language (React, Vue, SwiftUI, Kotlin/Jetpack Compose, Flutter, CLI) backed by your own server routes.

### Web Custom REST/SSE Console (Zero `@westinlet/orren-ui-studio`)

![Summit Supply Custom Web REST UI](../screenshots/web-custom-rest.png)

### Native SwiftUI & Custom React Native (Zero Mobile SDK)

| Native SwiftUI (iOS 17+) | Custom React Native (iOS/Android) |
| :---: | :---: |
| ![Summit Supply Native SwiftUI REST App](../screenshots/ios-swiftui-custom-rest.png) | ![Summit Supply Custom React Native REST App](../screenshots/ios-rn-custom-rest.png) |

---

## 1. Backend Proxy Routes (Shared by Web, RN & SwiftUI)

1. **`POST /api/orren/sessions`** calls `POST ${ORREN_GATEWAY_URL}/v1/sessions` with `Authorization: Bearer ${ORREN_API_KEY}`, passing `agentId`, `environment`, `userId`, and optional server-trusted `context`.
2. **`POST /api/orren/sessions/[sessionId]/messages`** calls `POST ${ORREN_GATEWAY_URL}/v1/sessions/:id/messages` with `{ content, stream: true, turnContext }` and pipes the `text/event-stream` response body straight back to the client.

Every SSE `data:` frame is a JSON object with a `type` discriminator:

- `thinking_delta` (`{ delta }`) — live model reasoning chunks
- `text_delta` (`{ delta }`) — live assistant output tokens
- `tool_start` / `tool_end` (`{ toolCallId, toolName, args, result }`) — live tool execution lifecycle
- `done` / `error` — terminal turn events

---

## 2. Web Client (Standard `fetch` + `ReadableStream`)

```ts
const res = await fetch(`/api/orren/sessions/${sessionId}/messages`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ content: prompt }),
});

const reader = res.body!.getReader();
const decoder = new TextDecoder();
let buffer = "";

while (true) {
  const { value, done } = await reader.read();
  if (done) break;
  buffer += decoder.decode(value, { stream: true });
  const frames = buffer.split("\n\n");
  buffer = frames.pop() ?? "";
  for (const frame of frames) {
    for (const line of frame.split("\n")) {
      if (!line.startsWith("data:")) continue;
      const ev = JSON.parse(line.slice(5).trim());
      if (ev.type === "text_delta" && ev.delta) appendToken(ev.delta);
    }
  }
}
```

---

## 3. Native SwiftUI Client (`URLSession.shared.bytes(for:)`)

```swift
var request = URLRequest(url: backendURL.appendingPathComponent("api/orren/sessions/\(sessionId)/messages"))
request.httpMethod = "POST"
request.setValue("application/json", forHTTPHeaderField: "Content-Type")
request.setValue("text/event-stream", forHTTPHeaderField: "Accept")
request.httpBody = try JSONSerialization.data(withJSONObject: ["content": prompt])

let (bytes, _) = try await URLSession.shared.bytes(for: request)
for try await rawLine in bytes.lines {
    guard rawLine.hasPrefix("data:") else { continue }
    let payload = rawLine.dropFirst(5).trimmingCharacters(in: .whitespaces)
    if let data = payload.data(using: .utf8),
       let ev = try? JSONDecoder().decode(OrrenStreamEvent.self, from: data),
       ev.type == "text_delta", let delta = ev.delta {
        messages[lastIndex].text += delta
    }
}
```

---

## 4. Custom React Native Client (`XMLHttpRequest.onprogress`)

React Native's Hermes runtime does not expose `ReadableStream` on `fetch` by default, so [`../mobile-custom-rest/App.tsx`](../mobile-custom-rest/App.tsx) uses `XMLHttpRequest.onprogress` to slice newly received chunks incrementally with zero polyfills.
