# @westinlet/orren-core

Platform-agnostic core primitives shared across Orren Web (`@westinlet/orren-ui-studio`) and React Native (`@westinlet/orren-ui-studio-react-native`) SDKs.

Zero DOM and zero React Native dependencies.

## Features

- **Tool Call Formatters**: Tense-aware human-readable formatting for built-in, Orren Platform, and external MCP tools.
- **URL Safety Validation**: Strict protocol allowlists (`isSafeExternalUrl`, `isSafeMcpConnectUrl`, `parseMcpConnectToolResult`) to prevent DOM XSS and unsafe deep-link execution.
- **SSE & WebSocket Frame Parsing**: Incremental UTF-8/string SSE and WebSocket frame parsers.
- **Headless Stream Reducers**: Pure state transition helpers for streaming assistant responses, reasoning blocks, and tool executions.
- **Shared Protocol Types**: Limit error classification, token usage, and event shapes.
