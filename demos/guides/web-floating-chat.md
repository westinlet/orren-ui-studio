# Guide: Web Floating Chat (`OrrenFloatingWidget`)

> **Source:** [`../web/app/floating-chat/page.tsx`](../web/app/floating-chat/page.tsx)  
> **Live Docs:** [orren.so/docs/demos/web-floating-chat](https://orren.so/docs/demos/web-floating-chat)

Embed a corner launcher and expandable chat popover directly into your SaaS web application using `@westinlet/orren-ui-studio`.

![Summit Supply Web Floating Chat](../screenshots/web-floating-chat.png)

---

## 1. Install the Web SDK

```bash
pnpm add @westinlet/orren-ui-studio
```

Import the scoped stylesheet once in your root layout (`app/globals.css` or `app/layout.tsx`):

```css
@import "@westinlet/orren-ui-studio/styles.css";
```

---

## 2. Mount `OrrenProvider` + `OrrenFloatingWidget`

```tsx
"use client";

import { OrrenFloatingWidget, OrrenProvider } from "@westinlet/orren-ui-studio";

export function SummitStorefrontSupport({ user }: { user: { name: string; avatarUrl?: string } }) {
  return (
    <OrrenProvider
      gatewayUrl={process.env.NEXT_PUBLIC_ORREN_GATEWAY_URL ?? "https://gateway.orren.so"}
      getClientToken={async () => {
        const res = await fetch("/api/orren/embed-token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ includeServerContext: true }),
        });
        if (!res.ok) throw new Error("Unable to mint Orren token");
        return res.json(); // { token, expiresAt }
      }}
      user={{ name: user.name, avatarUrl: user.avatarUrl }}
      config={{
        layout: {
          floatingWidgetWidth: 440,
          floatingWidgetHeight: 640,
          userMessageStyle: "bubble",
          agentMessageStyle: "flat",
          showAvatars: true,
          showSenderNames: true,
          showTimestamps: false,
          showHeader: true,
          showPoweredBy: true,
        },
        identity: {
          agentName: "Summit Support",
          userName: "You",
          launcherLabel: "Summit Support",
          welcomeTitle: "How can Summit Supply help today?",
          welcomeSubtitle: "Ask about order tracking, bulk quotes, or warranty claims.",
          inputPlaceholder: "Ask Summit Support...",
        },
      }}
    >
      <OrrenFloatingWidget defaultOpen={false} />
    </OrrenProvider>
  );
}
```

---

## Key Details

- **Automatic token refresh:** `OrrenProvider` caches the returned `orren_emb_...` token and automatically calls `getClientToken()` before `expiresAt`.
- **Responsive sizing:** `floatingWidgetWidth` (`360–640px`) and `floatingWidgetHeight` (`480–900px`) clamp automatically on smaller browser viewports.
- **Zero CSS conflicts:** All UI Studio styles are scoped inside `.orren-ui` so they never collide with your host application's Tailwind or global CSS.
