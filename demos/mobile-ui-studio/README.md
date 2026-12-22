# Summit Supply Mobile Chatbox (iOS & Android — UI Studio React Native)

Native iOS and Android full-screen chatbox powered by [`@westinlet/orren-ui-studio-react-native`](../../ui-studio-react-native) (`OrrenProvider` + `OrrenChatPanel`).

## Features Demonstrated

- Full-screen native `OrrenChatPanel` chatbox (larger mobile layout vs. web's floating widget).
- Server-minted `orren_emb_...` embed tokens fetched from your Next.js backend (`POST /api/orren/embed-token`) — zero API keys inside the mobile binary.
- Live mobile `clientContext` updated whenever the user switches the focused Summit Supply order pill.
- Optional OTA design sync via `EXPO_PUBLIC_ORREN_EMBED_ID` and production Apple App Attest / Google Play Integrity support via the Expo config plugin in `app.json`.

## Quickstart

1. Start the Summit Supply backend in [`../web`](../web) on port `3100`:
   ```bash
   cd ../web && pnpm dev
   ```
2. Install and run this Expo app:
   ```bash
   cp .env.example .env.local
   pnpm install
   pnpm ios      # iOS Simulator (automatically calls http://127.0.0.1:3100)
   pnpm android  # Android Emulator (automatically calls http://10.0.2.2:3100)
   ```

See [../guides/mobile-chat.md](../guides/mobile-chat.md) for the complete guide and iOS/Android screenshots.
