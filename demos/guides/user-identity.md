# Guide: Providing User Identity & Account Details

> **Source:** [`../web/app/user-identity/page.tsx`](../web/app/user-identity/page.tsx) & [`../web/app/api/orren/embed-token/route.ts`](../web/app/api/orren/embed-token/route.ts)  
> **Live Docs:** [orren.so/docs/demos/user-identity](https://orren.so/docs/demos/user-identity)

A common question when embedding Orren in a SaaS product is: *"How do I tell Orren who my user is — their name, avatar, company, role, and plan tier — so both the chat UI and the AI agent know them?"*

In Orren, user identity is cleanly split into **two complementary layers**:

1. **UI & Session Isolation Identity (`userId`, `userDisplayName`, `userAvatarUrl`, `<OrrenProvider user={...}>`)** — Isolates all sessions & memory to that exact `userId`, renders the user's name and avatar in the UI and Orren's dashboard (`/app/sessions`, `/app/memory`), and is cryptographically signed in the `orren_emb_...` JWT.
2. **Agent-Readable Account Details (`context: { user: { ... } }` on `POST /v1/embed/tokens`)** — `userDisplayName` is *not* automatically placed into the LLM system prompt. Staging a structured `context.user` payload on `POST /v1/embed/tokens` injects authoritative, tamper-proof user details directly into `<session_context>` so the agent can greet them by name and enforce their SLA, role, and PO limit immediately!

![Summit Supply User Identity & Persona Isolation Demo](../screenshots/web-user-identity.png)

---

## 1. Backend: Sign Identity Claims + Stage `context.user`

```ts
// app/api/orren/embed-token/route.ts
const res = await fetch(`${process.env.ORREN_GATEWAY_URL}/v1/embed/tokens`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${process.env.ORREN_API_KEY}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    // 1. Isolation + UI / Dashboard metadata
    userId: customer.id,
    userDisplayName: customer.name,
    userAvatarUrl: customer.avatarUrl,
    agentId: process.env.ORREN_AGENT_ID,
    environment: "production",

    // 2. Server-trusted user details injected into <session_context> for the LLM
    context: {
      user: {
        id: customer.id,
        name: customer.name,
        email: customer.email,
        role: customer.role,
        company: customer.company,
        planTier: customer.planTier,
        accountManager: customer.accountManager,
        slaResponseHours: customer.slaResponseHours,
        taxExemptId: customer.taxExemptId,
        poApprovalLimitUsd: customer.poApprovalLimitUsd,
      },
    },
  }),
});
```

---

## 2. Frontend: Pass `user` Override & Remount on Account Switch

```tsx
<OrrenProvider
  // Important: key by user.id so switching accounts resets client session state cleanly
  key={activeCustomer.id}
  gatewayUrl="https://gateway.orren.so"
  getClientToken={() =>
    requestEmbedToken({
      personaId: activeCustomer.id,
      includeServerContext: true,
    })
  }
  user={{
    name: activeCustomer.name,
    avatarUrl: activeCustomer.avatarUrl,
  }}
>
  <OrrenAgentWorkspace sidebarTitle={`${activeCustomer.name}'s Conversations`} />
</OrrenProvider>
```

---

## Live Auto-Sync When User Details Change

Whenever a user upgrades their plan or changes their profile in your SaaS app, your next `POST /v1/embed/tokens` call automatically produces a new `contextHash`. Orren detects the hash change on the very next turn and updates `<session_context>` in-place without invalidating prior sessions or exposing server context back to the browser (`GET /v1/sessions*` always strips server context for `orren_emb_...` tokens).
