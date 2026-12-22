# Guide: Injecting Session & Turn-by-Turn Context

> **Source:** [`../web/app/context-injection/page.tsx`](../web/app/context-injection/page.tsx) & [`../web/app/api/orren/embed-token/route.ts`](../web/app/api/orren/embed-token/route.ts)  
> **Live Docs:** [orren.so/docs/demos/context-injection](https://orren.so/docs/demos/context-injection)

Orren separates custom context into **three scopes & trust tiers** so your agent always knows your customer's account state and active screen **without extra tool round-trips** and **without breaking LLM prompt caching**:

1. **Session Context (`sessionContext`, Server-Trusted, max 64 KB):** Stable account/order snapshot staged via `POST /v1/embed/tokens` (`context`) or `POST /v1/sessions`. Injected into the cache-warm system prompt after base instructions and survives context compaction.
2. **Client UI Context (`clientContext` / `getTurnContext`, Client-Reported, max 32 KB):** Live UI state (selected order, open tab, draft cart quantity) attached right before each user turn in an isolated `<client_context>` block that can never overwrite server context.
3. **Turn Context (`turnContext`, Server-Trusted, max 32 KB):** Per-turn authoritative server data sent on `POST /v1/sessions/:id/messages` (demonstrated in [`/custom-rest`](../web/app/custom-rest/page.tsx)).

![Summit Supply Context Injection Demo](../screenshots/web-context-injection.png)

---

## 1. Stage Server-Trusted Session Context on the Backend

```ts
// app/api/orren/embed-token/route.ts
const upstream = await fetch(`${process.env.ORREN_GATEWAY_URL}/v1/embed/tokens`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${process.env.ORREN_API_KEY}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    userId: customer.id,
    agentId: process.env.ORREN_AGENT_ID,
    environment: "production",
    // Staged server-side by Orren — only a compact hash handle enters the JWT!
    // Auto-seeds new sessions and auto-syncs existing sessions whenever the hash changes.
    context: {
      user: {
        name: customer.name,
        company: customer.company,
        planTier: customer.planTier,
        poApprovalLimitUsd: customer.poApprovalLimitUsd,
      },
      recentOrders: customer.orders,
    },
  }),
});
```

---

## 2. Pass Live Turn-by-Turn UI Context in React

```tsx
<OrrenProvider
  gatewayUrl="https://gateway.orren.so"
  getClientToken={() => fetchEmbedToken()}
  // Evaluated lazily right before every send, queue, or steer call:
  getTurnContext={() => ({
    currentRoute: `/portal/${activeTab}`,
    focusedOrder: activeOrder,
    focusedProduct: {
      sku: activeProduct.sku,
      draftCartQty: cartQty,
      estimatedSubtotalUsd: activeProduct.priceUsd * cartQty,
    },
  })}
>
  <OrrenChatPanel />
</OrrenProvider>
```

---

## 3. Update Server Session Context In-Place (Optional)

If server-side account state changes mid-session (for example, a customer upgrades their PO limit), update `sessionContext` without recreating the session:

```ts
await fetch(`${process.env.ORREN_GATEWAY_URL}/v1/sessions/${sessionId}/context`, {
  method: "PATCH",
  headers: {
    Authorization: `Bearer ${process.env.ORREN_API_KEY}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    merge: true,
    context: {
      user: { poApprovalLimitUsd: 25000 },
    },
  }),
});
```

> **Never put secrets in custom context.** Custom context is injected into LLM prompts and visible to org members in `/app/sessions`. Pass API tokens or per-user credentials via `mcpPlaceholders` instead.
