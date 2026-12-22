# Summit Supply Custom React Native UI (Raw REST/SSE — Zero UI Studio SDK)

Demonstrates building a **100% custom React Native UI** on iOS and Android without installing `@westinlet/orren-ui-studio-react-native`.

## How It Works

1. Calls `POST /api/orren/sessions` on your Next.js backend to create a session seeded with server-trusted Summit Supply account context.
2. Streams assistant tokens progressively over `POST /api/orren/sessions/:id/messages` using `XMLHttpRequest.onprogress`, which works cleanly on iOS and Android Hermes with zero streaming polyfills.

## Quickstart

1. Start the Next.js backend in [`../web`](../web) on port `3100`.
2. Run:
   ```bash
   cp .env.example .env.local
   pnpm install
   pnpm ios
   # or: pnpm android
   ```

See [../guides/custom-rest.md](../guides/custom-rest.md) for the full guide and screenshots.
