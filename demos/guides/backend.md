# Guide: Next.js Reference Backend (`/api/orren/*`)

> **Source:** [`../web/app/api/orren/`](../web/app/api/orren)  
> **Live Docs:** [orren.so/docs/demos/backend](https://orren.so/docs/demos/backend)

Your Organization Service API Key (`orren_org_...`) must **never** be exposed to browsers or mobile apps. Instead, your SaaS backend sits between your authenticated end users and Orren's Agent Gateway (`https://gateway.orren.so`).

This Next.js App Router backend powers **all 11 Web demos and all 3 Mobile apps** from a single local server (`http://localhost:3100`).

---

## Routes Included

| Route | Orren Gateway Endpoint | Purpose |
| --- | --- | --- |
| `POST /api/orren/embed-token` | `POST /v1/embed/tokens` | Mint short-lived, user-scoped `orren_emb_...` tokens for UI Studio (Web & React Native), stage server-trusted `context`, and bind `userDisplayName` / `userAvatarUrl`. |
| `GET /api/orren/memory` | `GET /v1/memory`, `GET /v1/memory/files*` | Inspect a user's stored Markdown memory files. |
| `POST /api/orren/memory` | `PUT /v1/memory/files` | Prepopulate `MEMORY.md` and `preferences.md` for a customer before they ever open chat. |
| `DELETE /api/orren/memory` | `DELETE /v1/memory/files?clearAll=true` | Clear a memory scope cleanly. |
| `GET / POST /api/orren/sessions` | `GET / POST /v1/sessions` | List or create sessions directly via `orren_org_...` for custom REST frontends (Web, React Native, SwiftUI). |
| `PATCH /api/orren/sessions/[id]/context` | `PATCH /v1/sessions/:id/context` | Update server-trusted `sessionContext` in-place on an existing session. |
| `POST /api/orren/sessions/[id]/messages` | `POST /v1/sessions/:id/messages` | Stream Server-Sent Events (`text/event-stream`) with optional server-trusted `turnContext`. |

---

## Copyable Embed Token Route Handler

```ts
// app/api/orren/embed-token/route.ts
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  // 1. Authenticate the caller using YOUR app's session (WorkOS, Clerk, Auth0, JWT, cookie)
  const user = await getAuthenticatedCustomer(req);

  // 2. Mint a short-lived, single-user orren_emb_... token from Orren Gateway
  const upstream = await fetch(`${process.env.ORREN_GATEWAY_URL}/v1/embed/tokens`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.ORREN_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      userId: user.id,
      userDisplayName: user.name,
      userAvatarUrl: user.avatarUrl,
      agentId: process.env.ORREN_AGENT_ID,
      environment: process.env.ORREN_ENVIRONMENT ?? "production",
      ttlSeconds: 900,
      // Optional: server-trusted sessionContext staged server-side by Orren (never bloats JWT)
      context: {
        user: {
          name: user.name,
          email: user.email,
          company: user.company,
          planTier: user.planTier,
          poApprovalLimitUsd: user.poApprovalLimitUsd,
        },
      },
    }),
  });

  const data = await upstream.json();
  return NextResponse.json(data, { status: upstream.status });
}
```

---

## Why Two Patterns Exist (Embed Token vs. Raw REST Proxy)

1. **Embed Client Tokens (`POST /v1/embed/tokens`)** — Best when using `@westinlet/orren-ui-studio` or `@westinlet/orren-ui-studio-react-native`. Your backend mints a 15-minute `orren_emb_...` token and the client streams SSE directly from Orren Gateway—zero long-lived streaming load on your own API servers!
2. **Raw REST/SSE Proxy (`/api/orren/sessions/*`)** — Best when building a 100% bespoke UI (Web React, React Native, or Native SwiftUI) or attaching server-trusted `turnContext` on every message turn.
