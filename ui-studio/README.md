# `@orren/ui-studio`

Composable, shadcn-inspired React components and REST/SSE client for embedding Orren AI agents into any React application.

## Install

```bash
pnpm add @orren/ui-studio lucide-react
```

Import the scoped stylesheet once in your app:

```tsx
import "@orren/ui-studio/styles.css";
```

## Secure Usage (Server-Minted Client Token)

Never expose your `orren_org_...` API key in client code. Mint a short-lived `orren_emb_...` token on your server via `POST /v1/embed/tokens` and pass `getClientToken` to `OrrenProvider`:

```tsx
import {
  OrrenProvider,
  OrrenChatPanel,
} from "@orren/ui-studio";
import "@orren/ui-studio/styles.css";

export function SupportCopilot({ user }: { user: { id: string; name: string } }) {
  return (
    <OrrenProvider
      gatewayUrl="https://your-orren-gateway.example.com"
      getClientToken={async () => {
        const res = await fetch("/api/orren/embed-token", { method: "POST" });
        const data = await res.json();
        return data.token;
      }}
      user={{ name: user.name }}
    >
      <OrrenChatPanel />
    </OrrenProvider>
  );
}
```
