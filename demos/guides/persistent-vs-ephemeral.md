# Guide: Long-Lived Persistent ("God") Sessions vs. Ephemeral Sessions

> **Source:** [`../web/app/persistent-vs-ephemeral/page.tsx`](../web/app/persistent-vs-ephemeral/page.tsx)  
> **Live Docs:** [orren.so/docs/demos/persistent-vs-ephemeral](https://orren.so/docs/demos/persistent-vs-ephemeral)

Orren supports two fundamentally different conversation lifecycles—and lets you pick the right model per workflow:

| Dimension | Long-Lived Persistent ("God") Session | Ephemeral / Ad-Hoc Sessions |
| --- | --- | --- |
| **Cardinality** | Exactly **one** continuous 1:1 thread per `(user, agent)` | Unlimited separate threads (`+ New chat`) per user |
| **Release Tracking** | Dynamically tracks live `production` releases on every turn (seamless upgrades without resetting history) | Pins the exact `agentVersionId` at session creation |
| **Long Context** | Auto-compacts seamlessly over weeks/months into a single continuous relationship | Clean slate per support ticket, quote, or task; independently archivable |
| **Shared Computer** | Optional shared per-user cloud computer with dedicated `DISPLAY=:N` per persistent agent | Per-session sandbox (when Computer tool enabled) |
| **UI Studio Template** | `<OrrenProvider persistentMode>` + `<OrrenPersistentWorkspace />` | `<OrrenProvider>` + `<OrrenAgentWorkspace />` or `<OrrenChatPanel />` |
| **Best For** | Dedicated Account Concierge, Executive Copilot, Ongoing Ops Partner | Per-ticket Support Desk, RMA Claims, Ad-Hoc Research & `@` Multi-Agent Threads |

![Summit Supply Persistent vs Ephemeral Sessions Demo](../screenshots/web-persistent-vs-ephemeral.png)

---

## Enabling Persistent ("God") Sessions

1. On your Saved Setup in Orren UI Studio (or when calling `POST /v1/embed/tokens`), enable **External Persistent Sessions** (`persistent: true`).
2. External persistent users must authenticate with signed `orren_emb_...` tokens (never anonymous public mode) and target `production` (or `staging` only if explicitly allowlisted in Organization Settings).
3. Mount `OrrenProvider` with `persistentMode={true}` and render `<OrrenPersistentWorkspace />`:

```tsx
<OrrenProvider
  gatewayUrl="https://gateway.orren.so"
  persistentMode={true}
  getClientToken={() =>
    requestEmbedToken({
      personaId: customer.id,
      includeServerContext: true,
      persistent: true,
    })
  }
>
  <OrrenPersistentWorkspace agentsTitle="Summit Concierges" />
</OrrenProvider>
```

---

## Ephemeral / Multi-Ticket Sessions

For ticket-based support workflows where customers expect clean-slate threads and archive controls, omit `persistentMode` and render `<OrrenAgentWorkspace />` (optionally with `layout.centeredStart: true` for a clean first-message composer):

```tsx
<OrrenProvider
  gatewayUrl="https://gateway.orren.so"
  getClientToken={() => requestEmbedToken({ personaId: customer.id, persistent: false })}
  config={{ layout: { centeredStart: true } }}
>
  <OrrenAgentWorkspace sidebarTitle="Support Tickets" />
</OrrenProvider>
```
