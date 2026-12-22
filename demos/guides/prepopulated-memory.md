# Guide: Prepopulating User Memory & Memory Drawer

> **Source:** [`../web/app/prepopulated-memory/page.tsx`](../web/app/prepopulated-memory/page.tsx) & [`../web/app/api/orren/memory/route.ts`](../web/app/api/orren/memory/route.ts)  
> **Live Docs:** [orren.so/docs/demos/prepopulated-memory](https://orren.so/docs/demos/prepopulated-memory)

Orren ships native, persistent **User Memory** (shared across all memory-enabled agents for a given `userId`) and **Agent Memory** (scoped to `(agentId, userId)`) stored as a virtual Markdown filesystem (`MEMORY.md`, `preferences.md`, etc.).

Your backend can **prepopulate** a customer's memory from your CRM, onboarding form, or database **before they ever start their first conversation**, and embedded users can inspect or edit those files live via `OrrenMemoryDrawer`.

![Summit Supply Prepopulated Memory Demo](../screenshots/web-prepopulated-memory.png)

---

## Prerequisites

1. On your **Summit Support** agent in Orren (`/app/agents`), attach the built-in **Memory** Platform MCP (`userMemory: "read_write"`, `agentMemory: "read_write"`).
2. Deploy that agent version to your target environment.

---

## 1. Prepopulate User Memory from Your Backend

Call `PUT /v1/memory/files` with your server API key (`orren_org_...`) and the end user's `userId`:

```ts
// app/api/orren/memory/route.ts
await fetch(`${process.env.ORREN_GATEWAY_URL}/v1/memory/files`, {
  method: "PUT",
  headers: {
    Authorization: `Bearer ${process.env.ORREN_API_KEY}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    userId: "summit_user_maya_lin",
    scope: "user", // "user" (shared across agents) or "agent" (requires agentId)
    path: "MEMORY.md",
    content: `# Maya Lin — Buyer Profile
- **Company:** Apex Field Ops (Enterprise Fleet, 2-hour SLA)
- **Preferred fulfillment hub:** Denver West Hub
- **Shipping preference:** UPS Freight Priority with liftgate delivery
- **Billing:** Net-30 invoicing, Tax-Exempt ID TX-CO-88412, PO limit $15,000
`,
  }),
});
```

Orren automatically injects `MEMORY.md` (up to `injectPromptMaxBytes`, default 4 KB) plus a manifest of other `.md` files (like `preferences.md`) into `<user_memory>` on every turn, and gives the agent `memory_read`, `memory_search`, `memory_write`, and `memory_edit` tools to keep notes updated.

---

## 2. Expose Self-Service Editing with `OrrenMemoryDrawer`

When `behavior.allowMemoryManagement` is `true` (default for authenticated embeds), `OrrenChatPanel` and `OrrenSessionHeader` automatically show the Memory button that opens `OrrenMemoryDrawer`:

```tsx
import { OrrenChatPanel, OrrenProvider } from "@westinlet/orren-ui-studio";

<OrrenProvider
  gatewayUrl="https://gateway.orren.so"
  getClientToken={() => fetchEmbedToken()}
  config={{
    behavior: {
      allowMemoryManagement: true,
    },
  }}
>
  <OrrenChatPanel />
</OrrenProvider>
```

---

## When to Use Memory vs. Session Context

- **Use Prepopulated Memory (`PUT /v1/memory/files`)** for durable user preferences that persist across every session and agent, and that the user or agent should be able to view and update over time.
- **Use Server-Staged Session Context (`POST /v1/embed/tokens` `context`)** for live, authoritative transactional state (active orders, live entitlements, billing tier) that the browser or LLM should **not** mutate.
