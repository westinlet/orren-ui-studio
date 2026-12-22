# Changelog

## 0.1.1

- Enable automated npm Trusted Publishing (OIDC) with provenance attestations on git tag releases.

## 0.1.0

Initial public release of `@westinlet/orren-ui-studio-react-native`:
- Native iOS and Android React Native UI primitives and templates (`OrrenChatPanel`, `OrrenAgentWorkspace`, `OrrenPersistentWorkspace`, `OrrenFloatingWidget`).
- `OrrenNativeClient` with progressive SSE streaming, tool approvals, user questions, feedback, image gallery, and persistent workspaces.
- Built-in Apple App Attest (iOS) and Google Play Integrity + Android Keystore (Android) native modules with Expo Config Plugin and per-request `X-Orren-PoP` signing.
