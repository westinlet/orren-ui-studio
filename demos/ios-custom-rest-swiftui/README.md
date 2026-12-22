# Summit Supply Native SwiftUI iOS Demo (Raw REST/SSE — Zero JS / Zero SDK)

A **100% native SwiftUI** iOS application (iOS 17+) proving that any native mobile client can talk to Orren through your own backend REST/SSE API with zero JavaScript or Orren UI SDK dependencies.

## Architecture

- [`Sources/OrrenRestClient.swift`](./Sources/OrrenRestClient.swift) — Swift `actor` calling `POST /api/orren/sessions` and streaming Server-Sent Events line-by-line via `URLSession.shared.bytes(for:)`.
- [`Sources/ChatViewModel.swift`](./Sources/ChatViewModel.swift) — `@MainActor` state container appending `text_delta` tokens and `tool_start` badges in real time.
- [`Sources/ContentView.swift`](./Sources/ContentView.swift) — Native SwiftUI interface with a focused order picker (`turnContext`), starter prompts, streaming bubbles, and composer.

## Quickstart

1. Start the Summit Supply Next.js backend in [`../web`](../web) on port `3100`.
2. Open `SummitSupplySupport.xcodeproj` in Xcode (or regenerate it with `xcodegen generate` from `project.yml`) and press **Run (`Cmd+R`)** on any iOS 17+ Simulator.
3. To point to a remote backend, update `ORREN_BACKEND_URL` in `project.yml` / `Resources/Info.plist` or set it in the Xcode Run scheme environment variables.

See [../guides/custom-rest.md](../guides/custom-rest.md) for the complete walkthrough and Simulator screenshots.
