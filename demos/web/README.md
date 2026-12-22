# Summit Supply Web Demos & Next.js Backend

Unified Next.js 15 App Router application hosting:

1. **Copyable Orren Reference Backend (`/api/orren/*`):**
   - `POST /api/orren/embed-token` — Mints short-lived `orren_emb_...` client tokens via `POST /v1/embed/tokens`, stages server-trusted `context`, and binds `userDisplayName` / `userAvatarUrl`.
   - `GET | POST | DELETE /api/orren/memory` — Inspects, prepopulates (`PUT /v1/memory/files`), and clears User/Agent memory.
   - `GET | POST /api/orren/sessions` — Creates and lists sessions with server-trusted `sessionContext`.
   - `PATCH /api/orren/sessions/[sessionId]/context` — Updates `sessionContext` in-place.
   - `POST /api/orren/sessions/[sessionId]/messages` — Raw REST + SSE streaming proxy supporting server-trusted `turnContext` (also consumed by the mobile demos).
2. **11 Interactive Web Demo Routes:**
   - `/floating-chat`, `/context-injection`, `/prepopulated-memory`, `/user-identity`, `/custom-rest`, `/persistent-vs-ephemeral`, `/white-label`, `/iframe-embed`, `/multi-agent`, `/public-widget`, `/file-attachments`.

## Quickstart

```bash
cp .env.example .env.local
# Add your ORREN_API_KEY and ORREN_AGENT_ID
pnpm install
pnpm dev
```

Visit [http://localhost:3100](http://localhost:3100). See [../README.md](../README.md) for how to create your scoped Orren API key and [../guides/](../guides) for per-demo walkthroughs.
