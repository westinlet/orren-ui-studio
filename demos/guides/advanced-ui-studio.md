# Guide: Advanced UI Studio Patterns (White-Label, iFrame, Multi-Agent, Public Widget & File Attachments)

> **Source:** [`../web/app/`](../web/app)  
> **Live Docs:** [orren.so/docs/demos/advanced-ui-studio](https://orren.so/docs/demos/advanced-ui-studio)

Five production-ready patterns demonstrating the depth of `@westinlet/orren-ui-studio`.

---

## 1. White-Label Custom Theming & Composable Primitives (`/white-label`)

Compose `OrrenSessionHeader`, `OrrenMessageList`, and `OrrenChatInput` directly to inject custom header badges, action buttons (`useOrren()`), and scoped `.orren-ui` CSS variable palettes (Pine Light, Alpine Night Dark, Trail Amber).

![Summit Supply White-Label Composable UI](../screenshots/web-white-label.png)

```tsx
<OrrenProvider gatewayUrl={GATEWAY_URL} getClientToken={getToken}>
  <div className="flex h-full flex-col">
    <OrrenSessionHeader
      showNewChatButton={false}
      badgesSlot={<span className="badge">Enterprise Fleet</span>}
      rightSlot={<CustomResetButton />}
    />
    <OrrenMessageList className="flex-1 min-h-0" />
    <OrrenChatInput placeholder="Ask your Summit concierge..." />
  </div>
</OrrenProvider>
```

---

## 2. Hosted iFrame Embed + `postMessage` (`/iframe-embed`)

For non-React apps (Vue, Angular, Rails, Shopify, plain HTML), embed `https://orren.so/embed/<publicId>` and push short-lived tokens and live UI context over `window.postMessage` (origin-verified by Orren's `CSP: frame-ancestors` policy).

![Summit Supply Hosted iFrame Embed](../screenshots/web-iframe-embed.png)

```html
<iframe id="orren" src="https://orren.so/embed/emb_your_setup_id" allow="clipboard-write"></iframe>
<script>
  const ORREN_ORIGIN = "https://orren.so";
  const frame = document.getElementById("orren");
  window.addEventListener("message", async (e) => {
    if (e.origin !== ORREN_ORIGIN) return;
    if (e.data?.type === "orren:ready" || e.data?.type === "orren:token_expired") {
      const { token, expiresAt } = await fetch("/api/orren/embed-token", { method: "POST" }).then((r) => r.json());
      frame.contentWindow.postMessage({ type: "orren:auth", token, expiresAt }, ORREN_ORIGIN);
    }
  });
</script>
```

---

## 3. Multi-Agent Support Workspace (`/multi-agent`)

Pass `allowedAgentIds` on `POST /v1/embed/tokens` (or select multiple agents on a Saved Setup), set `listSessionsAllAgents={true}`, and enable `behavior.allowAgentSelection: true` so customers can switch between Summit Support and specialists mid-conversation via `@` mentions or the sidebar agent panel while keeping full transcript history intact.

![Summit Supply Multi-Agent Workspace](../screenshots/web-multi-agent.png)

---

## 4. Public Anonymous Help Widget (`/public-widget`)

Enable Public Mode + explicit Allowed Origins on a Saved Setup in UI Studio, then drop `<OrrenProvider publicEmbedId="emb_..." />` onto any public FAQ or marketing page—**zero backend code required**, protected by origin verification and per-visitor rate limits.

![Summit Supply Public Anonymous Help Widget](../screenshots/web-public-widget.png)

---

## 5. File & Image Attachments + Gallery Lightbox (`/file-attachments`)

Set `behavior.allowFileUploads: true` and `layout.imageAttachmentDisplay: "thumbnails"` so customers can drag-and-drop damaged-shipment photos, PDFs, or packing slips into the composer, see crisp inline thumbnail grids, and click any image to launch the built-in fullscreen gallery lightbox.

![Summit Supply File & Image Attachments Demo](../screenshots/web-file-attachments.png)
