# Contributing to Orren UI Studio SDKs

Thank you for your interest in contributing to `@westinlet/orren-ui-studio` and `@westinlet/orren-ui-studio-react-native`.

## Local Setup

Requirements: Node.js >= 18 and pnpm.

```bash
pnpm install
pnpm run typecheck
pnpm run build
pnpm run test
```

## Making Changes

1. Fork the repository and create a feature or fix branch from `main`.
2. Keep changes focused and ensure `pnpm run typecheck`, `pnpm run build`, and `pnpm run test` all pass.
3. For web CSS changes in `ui-studio/src/styles.css`, scope all selectors under `.orren-ui` so host app styles remain unaffected.
4. For React Native native code (`ios/` and `android/`), verify changes build cleanly with both Expo (`npx expo prebuild`) and bare React Native.
5. Open a pull request describing the motivation, behavior changes, and testing performed.
