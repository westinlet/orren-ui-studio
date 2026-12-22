# Summit Supply — Orren UI Studio & API Demos

Complete, runnable, copy-pasteable integration examples showing how SaaS teams embed [Orren](https://orren.so) AI agents across **Web**, **iOS**, **Android**, and **completely custom REST/SSE frontends**.

All demos share a fictional B2B outdoor & industrial supply SaaS theme (**Summit Supply**) with realistic customer accounts (*Maya Lin — Apex Field Ops* and *Devon Brooks — Alpine Trail Guides*), freight orders, SKUs, and a **Summit Support** agent.

> **Interactive Docs Version:** Read these same guides with copyable tabs and architecture diagrams at [orren.so/docs/demos](https://orren.so/docs/demos).

---

## Repository Layout

| Folder | Stack | What It Demonstrates |
| --- | --- | --- |
| [`web/`](./web) | Next.js 15 + React 19 + `@westinlet/orren-ui-studio` | Unified reference backend (`/api/orren/*`) + 11 interactive Web demo routes (Floating Chat, Context Injection, Prepopulated Memory, User Identity, Custom REST/SSE, Persistent vs. Ephemeral, White-Label Primitives, Hosted iFrame, Multi-Agent, Public Widget, File Attachments). |
| [`mobile-ui-studio/`](./mobile-ui-studio) | Expo / React Native (iOS & Android) + `@westinlet/orren-ui-studio-react-native` | Full-screen native chatbox (`OrrenChatPanel`) with server-minted embed tokens and live mobile `clientContext`. |
| [`mobile-custom-rest/`](./mobile-custom-rest) | Expo / React Native (iOS & Android) — **Zero UI Studio SDK** | 100% custom React Native chat interface streaming SSE directly from `/api/orren/sessions/:id/messages` via `XMLHttpRequest`. |
| [`ios-custom-rest-swiftui/`](./ios-custom-rest-swiftui) | Native SwiftUI (iOS 17+) — **Zero JS / Zero SDK** | 100% native SwiftUI iOS app streaming SSE via `URLSession.shared.bytes(for:)` against the Next.js backend. |
| [`guides/`](./guides) | Step-by-step Markdown guides | Deep-dive walkthroughs with copyable code snippets and screenshots for every demo. |

---

## Step 1: Create a Scoped Orren API Token for the Backend

Your Organization Service API Key (`orren_org_...`) stays **strictly on your backend server** (in `web/.env.local`). Never ship it to browsers, iOS binaries, or Android APKs.

1. Sign in to [orren.so](https://orren.so) as an **Organization Admin**.
2. Open **API Keys** (`/app/api-keys`) from the workspace sidebar.
3. Click **Create Service Key** and give it a clear name (for example, `Summit Supply Demo Backend`).
4. Scope the key using least privilege:
   - **Agents:** Select your **Summit Support** agent (and your specialist agent if testing Multi-Agent).
   - **Environments:** Select `production` (or `development` while testing drafts).
   - **Capabilities / Scopes:** Enable **`sessions:read:all`** and **`sessions:write:all`** (this covers minting embed tokens via `POST /v1/embed/tokens`, creating/streaming sessions, updating context, and seeding user memory via `/v1/memory/*`).
5. Copy the `orren_org_...` key immediately (it is only shown once) and paste it into `demos/web/.env.local` as `ORREN_API_KEY`.

---

## Step 2: Set Up the Summit Supply Support Agent (Optional Prompt)

Create an agent named **Summit Support** in Orren (`/app/agents`), deploy it to your target environment (e.g. `production`), enable the built-in **Memory** Platform MCP (`agentMemory: read_write`, `userMemory: read_write`), and paste this concise system prompt:

```markdown
You are Summit Support, the B2B customer operations assistant for Summit Supply (commercial outdoor & expedition gear).

- Use any <session_context>, <turn_context>, <client_context>, and <user_memory> / <agent_memory> provided to answer with exact order IDs, SKUs, warehouses, SLAs, PO approval limits, and shipping preferences.
- Keep answers concise, structured, and helpful for busy field operations buyers.
- Never invent tracking numbers or order details that were not provided in context or memory.
- When a customer asks you to remember a preference, save it using your memory tools.
```

---

## Step 3: Run the Unified Backend & Web Demos

```bash
cd demos/web
cp .env.example .env.local
# Fill in ORREN_API_KEY and ORREN_AGENT_ID in .env.local
pnpm install
pnpm dev
```

Open [http://localhost:3100](http://localhost:3100) to launch all 11 Web demos and keep the server running to power the iOS and Android apps!

---

## Demo & Guide Index

| Demo | Platform | Guide | Source |
| --- | --- | --- | --- |
| **Next.js Reference Backend** (Token Minting, Staged Context, Memory, REST Proxy) | Server | [guides/backend.md](./guides/backend.md) | [`web/app/api/orren/`](./web/app/api/orren) |
| **Web Floating Chat** (`OrrenFloatingWidget`) | Web | [guides/web-floating-chat.md](./guides/web-floating-chat.md) | [`web/app/floating-chat/page.tsx`](./web/app/floating-chat/page.tsx) |
| **iOS & Android Full Chatbox** (`OrrenChatPanel`) | iOS & Android | [guides/mobile-chat.md](./guides/mobile-chat.md) | [`mobile-ui-studio/`](./mobile-ui-studio) |
| **Session & Turn-by-Turn Context Injection** | Web + Backend | [guides/context-injection.md](./guides/context-injection.md) | [`web/app/context-injection/page.tsx`](./web/app/context-injection/page.tsx) |
| **Prepopulated User Memory & Memory Drawer** | Web + Backend | [guides/prepopulated-memory.md](./guides/prepopulated-memory.md) | [`web/app/prepopulated-memory/page.tsx`](./web/app/prepopulated-memory/page.tsx) |
| **User Identity & Account Details** (Name, Avatar, Persona Isolation) | Web + Backend | [guides/user-identity.md](./guides/user-identity.md) | [`web/app/user-identity/page.tsx`](./web/app/user-identity/page.tsx) |
| **Completely Custom UIs via Raw REST/SSE** (Web, React Native & SwiftUI) | Web, iOS & Android | [guides/custom-rest.md](./guides/custom-rest.md) | [`web/app/custom-rest/`](./web/app/custom-rest), [`mobile-custom-rest/`](./mobile-custom-rest), [`ios-custom-rest-swiftui/`](./ios-custom-rest-swiftui) |
| **Persistent ("God") Sessions vs. Ephemeral Sessions** | Web + Backend | [guides/persistent-vs-ephemeral.md](./guides/persistent-vs-ephemeral.md) | [`web/app/persistent-vs-ephemeral/page.tsx`](./web/app/persistent-vs-ephemeral/page.tsx) |
| **White-Label Theming, Hosted iFrame, Multi-Agent, Public Widget & File Attachments** | Web | [guides/advanced-ui-studio.md](./guides/advanced-ui-studio.md) | [`web/app/`](./web/app) |

---

## Security Reminder

- Never prefix `ORREN_API_KEY` with `NEXT_PUBLIC_` or `EXPO_PUBLIC_`.
- In production, replace `personaId` with your real authenticated user session (cookies, JWT, WorkOS, Clerk, Auth0, etc.) before minting `orren_emb_...` tokens or proxying `/v1/sessions/*`.
- Lock down `Access-Control-Allow-Origin` on your backend API routes to your production origins.
