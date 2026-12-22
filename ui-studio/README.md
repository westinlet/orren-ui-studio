# `@westinlet/orren-ui-studio`

Composable React UI components, scoped CSS theme tokens, and REST/SSE streaming client for embedding [Orren](https://orren.so) AI agents into any React 18 or 19 web application.

## Install

```bash
pnpm add @westinlet/orren-ui-studio
# or: npm install @westinlet/orren-ui-studio
```

Import the scoped stylesheet once in your app (all rules are scoped under `.orren-ui` so they do not leak into your host styles):

```tsx
import "@westinlet/orren-ui-studio/styles.css";
```

## Quickstart (Server-Minted Client Token)

Never expose your `orren_org_...` API key in browser code. Mint a short-lived `orren_emb_...` client token on your backend via `POST https://gateway.orren.so/v1/embed/tokens` and pass `getClientToken` to `OrrenProvider`:

```tsx
import { OrrenProvider, OrrenChatPanel } from "@westinlet/orren-ui-studio";
import "@westinlet/orren-ui-studio/styles.css";

export function SupportCopilot({ user }: { user: { id: string; name: string } }) {
  return (
    <OrrenProvider
      gatewayUrl="https://gateway.orren.so"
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

## Templates & Composable Primitives

- **Drop-in Templates:** `OrrenChatPanel`, `OrrenAgentWorkspace`, `OrrenPersistentWorkspace`, `OrrenFloatingWidget`
- **Core Primitives:** `OrrenProvider`, `useOrren`, `OrrenSessionList`, `OrrenSessionHeader`, `OrrenMessageList`, `OrrenMessageItem`, `OrrenChatInput`, `OrrenChatStart`, `OrrenMessageQueue`, `OrrenAgentList`
- **Rich Agent UX:** `OrrenMarkdown`, `OrrenReasoningBlock`, `OrrenToolCallCard`, `OrrenToolApprovalCard`, `OrrenToolPermissionsPopover`, `OrrenUserQuestionCard`, `OrrenMcpConnectCard`, `OrrenGeneratedImageCard`, `OrrenImageGallery`, `OrrenSessionFiles`, `OrrenMemoryButton`, `OrrenMemoryDrawer`, `OrrenFeedbackCard`, `OrrenMessageFeedbackBar`, `OrrenSessionFeedbackPopover`, `OrrenTokenBadge`, `OrrenComputerViewer`
- **Client:** `OrrenRestClient` for headless REST/SSE integrations

## Theming

Pass a `config.theme` object to `OrrenProvider` (or choose from `ORREN_THEME_PRESETS`), or override CSS custom properties (`--orren-bg`, `--orren-surface`, `--orren-border`, `--orren-primary`, `--orren-text`, `--orren-radius`, `--orren-font`) on a wrapper element.

## Documentation

Full guides, server token minting examples, and API reference: https://orren.so/docs/embed/web

## License

MIT
