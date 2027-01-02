import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const coreDistEsm = path.join(rootDir, "core", "dist", "index.mjs");
const webDistEsm = path.join(rootDir, "ui-studio", "dist", "index.mjs");

async function loadBundledTs(relParts, plugins, extra = {}) {
  const { build } = await import("esbuild");
  const built = await build({
    entryPoints: [path.join(rootDir, ...relParts)],
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    plugins,
    ...extra,
  });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

function loadRnClientMod() {
  return loadBundledTs(
    ["ui-studio-react-native", "src", "client", "orren-native-client.ts"],
    [createRnTestStubPlugin()]
  );
}

test("sanitizeMarkdownHtml and artifactMarkdownToHtml neutralize XSS payloads while preserving safe Markdown", async () => {
  const { sanitizeMarkdownHtml, artifactMarkdownToHtml } = await import(
    pathToFileURL(webDistEsm).href
  );

  // 1. Classic inline event handlers, SVG, script, nested script, iframe, math, form, style, meta, base
  const hostilePayloads = [
    '<img src=x onerror="window.__xss=1">',
    '<svg onload="window.__xss=2"><script>window.__xss=99</script></svg>',
    "<script>window.__xss=3</script>",
    "<scr<script>ipt>window.__xss=4</scr</script>ipt>",
    '<iframe srcdoc="<script>window.__xss=5</script>"></iframe>',
    '<object data="javascript:window.__xss=6"></object>',
    '<embed src="javascript:window.__xss=7">',
    '<math><mtext><img src=x onerror="window.__xss=8"></mtext></math>',
    '<style>body{background:url(javascript:window.__xss=9)}</style>',
    '<form action="javascript:window.__xss=10"><button formaction="javascript:window.__xss=11">Go</button></form>',
    '<meta http-equiv="refresh" content="0;url=javascript:window.__xss=12">',
    '<base href="https://evil.example/">',
    '<a href="javascript:window.__xss=13">click</a>',
    '<a href="vbscript:msgbox(1)">vb</a>',
    '<a href="&#106;avascript:window.__xss=14">entity</a>',
    '<a href="java\tscript:window.__xss=15">tab</a>',
    '<a href="data:text/html,<script>window.__xss=16</script>">data</a>',
    '<img src="data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+">',
    // Sanitizer edge-case regressions: unclosed quote at EOF, slash-separated tags, semicolon-less entities, backtick attrs
    '<a title="x><img src=x onerror="window.__xss=9">',
    '<a title="x"><img src=x onerror="window.__xss=9">',
    '<a title="unclosed><script>window.__xss=99</script>',
    '<svg/onload="window.__xss=10">',
    '<script/type=text/javascript>window.__xss=11</script>',
    '<iframe/srcdoc="<script>window.__xss=13</script>"></iframe>',
    '<style/type=text/css>body{background:url(javascript:window.__xss=14)}</style>',
    '<a href="&#106avascript:window.__xss=12">no-semi</a>',
    '<a href="&#x6a;avascript:window.__xss=12">hex</a>',
    '<a href=`javascript:window.__xss=15`>backtick</a>',
  ];

  for (const payload of hostilePayloads) {
    const clean = sanitizeMarkdownHtml(payload);
    assert.equal(/<script\b/i.test(clean), false, `Script survived: ${clean}`);
    assert.equal(/<svg\b/i.test(clean), false, `SVG survived: ${clean}`);
    assert.equal(/<iframe\b/i.test(clean), false, `Iframe survived: ${clean}`);
    assert.equal(/<object\b/i.test(clean), false, `Object survived: ${clean}`);
    assert.equal(/<embed\b/i.test(clean), false, `Embed survived: ${clean}`);
    assert.equal(/<math\b/i.test(clean), false, `Math survived: ${clean}`);
    assert.equal(/<style\b/i.test(clean), false, `Style survived: ${clean}`);
    assert.equal(/<form\b/i.test(clean), false, `Form survived: ${clean}`);
    assert.equal(/<meta\b/i.test(clean), false, `Meta survived: ${clean}`);
    assert.equal(/<base\b/i.test(clean), false, `Base survived: ${clean}`);
    assert.equal(/\bon[a-z]+\s*=/i.test(clean), false, `Event handler survived: ${clean}`);
    assert.equal(/srcdoc\s*=/i.test(clean), false, `srcdoc survived: ${clean}`);
    assert.equal(/javascript:/i.test(clean), false, `javascript: survived: ${clean}`);
    assert.equal(/vbscript:/i.test(clean), false, `vbscript: survived: ${clean}`);
    assert.equal(/data:text\/html/i.test(clean), false, `data:text/html survived: ${clean}`);
    assert.equal(/data:image\/svg/i.test(clean), false, `data:image/svg survived: ${clean}`);
  }

  // 2. Markdown link with javascript: scheme
  const mdXss = artifactMarkdownToHtml(
    'Hello [click](javascript:window.__xss=3) and <img src=x onerror="window.__xss=1"> and <svg onload="window.__xss=2"></svg>'
  );
  assert.equal(/javascript:/i.test(mdXss), false);
  assert.equal(/onerror/i.test(mdXss), false);
  assert.equal(/<svg/i.test(mdXss), false);
  assert.ok(mdXss.includes("Hello"));

  // 3. Safe Markdown features survive cleanly
  const safeMd = artifactMarkdownToHtml(
    "# Title\n\n- [x] Done task\n- [ ] Open task\n\n[Docs](https://orren.so/docs) [Mail](mailto:hi@example.com) [Jump](#sec) [Rel](/guide)\n\n![Pic](orren-artifact://art_123)",
    (id) => `https://cdn.example.com/artifacts/${id}.png`
  );
  assert.ok(safeMd.includes("<h1>Title</h1>"));
  assert.ok(safeMd.includes('data-type="taskList"'));
  assert.ok(safeMd.includes('data-checked="true"'));
  assert.ok(safeMd.includes('href="https://orren.so/docs"'));
  assert.ok(safeMd.includes('href="mailto:hi@example.com"'));
  assert.ok(safeMd.includes('href="#sec"'));
  assert.ok(safeMd.includes('href="/guide"'));
  assert.ok(safeMd.includes('src="https://cdn.example.com/artifacts/art_123.png"'));
  assert.ok(safeMd.includes('data-orren-artifact-id="art_123"'));
});

test("@westinlet/orren-core reducer handles turn_complete, run_cancelled, run_failed, session_redirect, mcp_oauth_required & EOF flush", async () => {
  const {
    createInitialHeadlessRunState,
    reduceHeadlessStreamEvent,
    parseSseJsonChunk,
    flushSseJsonBuffer,
  } = await import(pathToFileURL(coreDistEsm).href);

  // turn_complete resets isStreaming
  let s = createInitialHeadlessRunState();
  s = reduceHeadlessStreamEvent(s, { type: "run_started", runId: "r1" });
  s = reduceHeadlessStreamEvent(s, { type: "text_delta", delta: "hi" });
  assert.equal(s.isStreaming, true);
  s = reduceHeadlessStreamEvent(s, { type: "turn_complete" });
  assert.equal(s.isStreaming, false);

  // run_cancelled resets isStreaming
  s = reduceHeadlessStreamEvent(s, { type: "run_started", runId: "r2" });
  assert.equal(s.isStreaming, true);
  s = reduceHeadlessStreamEvent(s, { type: "run_cancelled" });
  assert.equal(s.isStreaming, false);

  // run_failed resets isStreaming and records error
  s = reduceHeadlessStreamEvent(s, { type: "run_started", runId: "r3" });
  s = reduceHeadlessStreamEvent(s, { type: "run_failed", message: "Upstream error" });
  assert.equal(s.isStreaming, false);
  assert.equal(s.error, "Upstream error");

  // session_redirect records targetMachineId
  s = reduceHeadlessStreamEvent(s, {
    type: "session_redirect",
    sessionId: "s1",
    targetMachineId: "mach_xyz",
  });
  assert.equal(s.redirectTargetMachineId, "mach_xyz");

  // mcp_oauth_required records server details
  s = reduceHeadlessStreamEvent(s, {
    type: "mcp_oauth_required",
    mcpServerId: "srv_1",
    serverName: "Linear",
    reason: "Read issues",
  });
  assert.equal(s.mcpOauthRequired?.mcpServerId, "srv_1");
  assert.equal(s.mcpOauthRequired?.serverName, "Linear");

  // flushSseJsonBuffer emits final trailing SSE chunk without terminating blank line
  const events = [];
  const buf = { value: "" };
  parseSseJsonChunk('data: {"type":"text_delta","delta":"tail"}', buf, (e) =>
    events.push(e)
  );
  assert.equal(events.length, 0);
  flushSseJsonBuffer(buf, (e) => events.push(e));
  assert.equal(events.length, 1);
  assert.equal(events[0].delta, "tail");
  assert.equal(buf.value, "");
});

test("Web OrrenRestClient uses real /v1/persistent/displays/stream & /v1/persistent/computer/vnc routes and flushes EOF SSE chunk", async () => {
  const { OrrenRestClient } = await import(pathToFileURL(webDistEsm).href);

  const client = new OrrenRestClient({
    gatewayUrl: "https://gateway.orren.so",
    authToken: "tok_test",
  });

  const wsUrl = client.getDisplayStreamWsUrl("ticket_abc", "watch");
  assert.equal(
    wsUrl,
    "wss://gateway.orren.so/v1/persistent/displays/stream?ticket=ticket_abc"
  );
  const vncUrl = client.getVncWsUrlFromPath("/v1/persistent/computer/vnc?ticket=ticket_abc&mode=watch");
  assert.equal(
    vncUrl,
    "wss://gateway.orren.so/v1/persistent/computer/vnc?ticket=ticket_abc&mode=watch"
  );

  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method || "GET", body: init?.body });
    if (String(url).endsWith("/persistent/computer/display-ticket")) {
      return new Response(
        JSON.stringify({
          ticket: "tkt_1",
          expiresAt: Date.now() + 120000,
          displayNumber: 10,
          mode: "watch",
          wsPath: "/v1/persistent/displays/stream?ticket=tkt_1",
          sandboxStatus: "running",
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    if (String(url).endsWith("/persistent/computer/vnc-ticket")) {
      return new Response(
        JSON.stringify({
          ticket: "tkt_vnc_1",
          expiresAt: Date.now() + 120000,
          displayNumber: 10,
          mode: "watch",
          wsPath: "/v1/persistent/computer/vnc?ticket=tkt_vnc_1&mode=watch",
          sandboxStatus: "running",
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    // Return SSE stream WITHOUT trailing \n\n on final frame
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode('data: {"type":"text_delta","delta":"final-eof"}')
        );
        controller.close();
      },
    });
    return new Response(stream, {
      status: 200,
      headers: { "content-type": "text/event-stream" },
    });
  };

  try {
    const ticket = await client.createDisplayStreamTicket("agent_1");
    assert.equal(ticket.ticket, "tkt_1");
    assert.ok(calls[0].url.endsWith("/v1/persistent/computer/display-ticket"));

    const vncTicket = await client.createComputerVncTicket({ agentId: "agent_1", mode: "watch" });
    assert.equal(vncTicket.ticket, "tkt_vnc_1");
    assert.ok(calls[1].url.endsWith("/v1/persistent/computer/vnc-ticket"));

    const received = [];
    await client.sendMessageStream("sess_1", { content: "hi" }, (ev) =>
      received.push(ev)
    );
    assert.equal(received.length, 1);
    assert.equal(received[0].delta, "final-eof");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

function createRnTestStubPlugin() {
  return {
    name: "stub-rn",
    setup(b) {
      b.onResolve(
        { filter: /^(react-native|expo-modules-core|react|react\/jsx-runtime)$/ },
        (args) => ({ path: args.path, namespace: "stub-rn" })
      );
      b.onResolve({ filter: /context\/orren-provider$/ }, (args) => ({
        path: args.path,
        namespace: "stub-rn",
      }));
      b.onLoad({ filter: /.*/, namespace: "stub-rn" }, () => ({
        contents: `
          export const Platform = { OS: "ios", select: (o) => o.ios ?? o.default };
          export const NativeModules = {};
          export const Linking = { openURL: async () => {} };
          export const useColorScheme = () => "light";
          export const Pressable = () => null;
          export const Text = () => null;
          export const TextInput = () => null;
          export const View = () => null;
          export const useOrren = () => ({});
          export const useMemo = (fn) => fn();
          export const useState = (v) => [v, () => {}];
          export const useCallback = (fn) => fn;
          export const useEffect = () => {};
          export const useRef = (v) => ({ current: v });
          export const useContext = () => null;
          export const createContext = () => ({ Provider: () => null });
          export const jsx = () => null;
          export const jsxs = () => null;
          export const Fragment = () => null;
          export default {};
        `,
        loader: "js",
      }));
    },
  };
}

test("RN OrrenNativeClient wire parity: PUT reorderQueue, listPersistentAgents.items, XHR OrrenApiError + 401 retry + EOF flush", async () => {
  const { OrrenNativeClient, OrrenApiError, isOrrenLimitError } = await loadRnClientMod();

  const originalFetch = globalThis.fetch;
  const fetchCalls = [];
  globalThis.fetch = async (url, init) => {
    fetchCalls.push({ url: String(url), method: init?.method || "GET" });
    if (String(url).includes("/queue/reorder")) {
      return new Response(JSON.stringify({ queue: { paused: false, pauseReason: null, items: [] } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (String(url).endsWith("/persistent/agents")) {
      return new Response(
        JSON.stringify({
          items: [{ agentId: "ag_1", agentName: "Helper" }],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    return new Response("{}", { status: 200 });
  };

  try {
    const client = new OrrenNativeClient({
      gatewayUrl: "https://gateway.orren.so",
      authToken: "tok_rn",
    });

    await client.reorderQueue("sess_1", ["q2", "q1"]);
    assert.equal(fetchCalls[0].method, "PUT");

    const persistentAgents = await client.listPersistentAgents();
    assert.equal(persistentAgents.length, 1);
    assert.equal(persistentAgents[0].agentId, "ag_1");
  } finally {
    globalThis.fetch = originalFetch;
  }

  // Test XHR path: 401 retry + structured OrrenApiError + EOF flush
  const origXhr = globalThis.XMLHttpRequest;
  let tokenCount = 0;
  let xhrCallCount = 0;
  let mode = "retry_then_eof";

  class FakeXHR {
    readyState = 0;
    status = 0;
    responseText = "";
    headers = {};
    respHeaders = {};
    open(_method, _url) {}
    setRequestHeader(k, v) {
      this.headers[k] = v;
    }
    getResponseHeader(name) {
      return this.respHeaders[name.toLowerCase()] ?? null;
    }
    abort() {}
    send() {
      xhrCallCount += 1;
      queueMicrotask(() => {
        if (mode === "retry_then_eof" && xhrCallCount === 1) {
          this.status = 401;
          this.responseText = JSON.stringify({ error: "Expired token" });
          this.readyState = 4;
          this.onload?.();
          return;
        }
        if (mode === "limit_error") {
          this.status = 429;
          this.respHeaders["retry-after"] = "45";
          this.responseText = JSON.stringify({
            error: "Rate limited",
            code: "end_user_rate_limited",
            readOnly: true,
          });
          this.readyState = 4;
          this.onload?.();
          return;
        }
        this.status = 200;
        // Intentionally omit trailing \n\n to verify EOF flush
        this.responseText = 'data: {"type":"text_delta","delta":"xhr-eof"}';
        this.readyState = 4;
        this.onload?.();
      });
    }
  }

  globalThis.XMLHttpRequest = FakeXHR;
  try {
    const refreshClient = new OrrenNativeClient({
      gatewayUrl: "https://gateway.orren.so",
      getClientToken: async () => `tok_${++tokenCount}`,
    });

    const events = [];
    await refreshClient.streamSse("POST", "/sessions/s1/messages", { content: "hi" }, (e) =>
      events.push(e)
    );
    assert.equal(xhrCallCount, 2, "Expected XHR streamSse to retry once on 401");
    assert.equal(tokenCount, 2, "Expected fresh token on 401 retry");
    assert.equal(events.length, 1);
    assert.equal(events[0].delta, "xhr-eof");

    mode = "limit_error";
    await assert.rejects(
      () =>
        refreshClient.streamSse("POST", "/sessions/s1/messages", { content: "hi" }, () => {}),
      (err) =>
        err instanceof OrrenApiError &&
        isOrrenLimitError(err) &&
        err.status === 429 &&
        err.code === "end_user_rate_limited" &&
        err.retryAfterSeconds === 45
    );
  } finally {
    if (origXhr === undefined) {
      delete globalThis.XMLHttpRequest;
    } else {
      globalThis.XMLHttpRequest = origXhr;
    }
  }
});

test("RN OrrenUserQuestionCard parseNativeUserQuestions safely parses Gateway questionsJson and falls back cleanly", async () => {
  const { parseNativeUserQuestions } = await loadBundledTs(
    ["ui-studio-react-native", "src", "components", "primitives", "orren-user-question-card.tsx"],
    [createRnTestStubPlugin()],
    { jsx: "automatic" }
  );

  const parsedFromJson = parseNativeUserQuestions({
    _id: "q_1",
    questionId: "q_1",
    sessionId: "s_1",
    status: "pending",
    createdAt: 1,
    questionsJson: JSON.stringify([
      {
        id: "env",
        question: "Pick environment",
        options: [{ label: "Staging" }, { label: "Production", recommended: true }],
        allowMultiple: false,
        allowOther: true,
      },
    ]),
  });
  assert.equal(parsedFromJson.length, 1);
  assert.equal(parsedFromJson[0].id, "env");
  assert.deepEqual(parsedFromJson[0].options, ["Staging", "Production"]);
  assert.equal(parsedFromJson[0].allowFreeText, true);

  // Malformed JSON never crashes
  const malformed = parseNativeUserQuestions({
    _id: "q_2",
    sessionId: "s_1",
    status: "pending",
    createdAt: 1,
    questionsJson: "{bad json",
  });
  assert.deepEqual(malformed, []);

  // Fallback to already-parsed questions array works cleanly
  const fromArray = parseNativeUserQuestions({
    _id: "q_3",
    sessionId: "s_1",
    status: "pending",
    createdAt: 1,
    questions: [{ id: "k1", question: "Continue?", options: ["Yes", "No"] }],
  });
  assert.equal(fromArray.length, 1);
  assert.deepEqual(fromArray[0].options, ["Yes", "No"]);
});

test("SDK URL traversal & allowedOrigins, pure-JS JWT exp decode, web 401 retry, RN 409 & JSON-200 steered", async () => {
  const { isSafeMcpConnectUrl, decodeJwtExpiryMs } = await import(
    pathToFileURL(coreDistEsm).href
  );
  const { OrrenRestClient } = await import(pathToFileURL(webDistEsm).href);

  // Relative path traversal blocked
  assert.equal(isSafeMcpConnectUrl("/api/mcp-oauth/start?token=abc"), true);
  assert.equal(isSafeMcpConnectUrl("/api/mcp-oauth/../../other"), false);
  assert.equal(isSafeMcpConnectUrl("/api/mcp-oauth/%2e%2e/other"), false);
  assert.equal(
    isSafeMcpConnectUrl("https://trusted.example.com/api/mcp-oauth/start", {
      allowedOrigins: ["https://trusted.example.com"],
    }),
    true
  );
  assert.equal(
    isSafeMcpConnectUrl("https://phishing.example.net/api/mcp-oauth/start", {
      allowedOrigins: ["https://trusted.example.com"],
    }),
    false
  );

  // Pure-JS base64url JWT exp decode works even when both atob and Buffer are absent (Hermes)
  const expSec = 1_900_000_000;
  const headerB64 = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payloadB64 = Buffer.from(JSON.stringify({ sub: "u1", exp: expSec })).toString("base64url");
  const fakeJwt = `${headerB64}.${payloadB64}.sig`;

  const origAtob = globalThis.atob;
  const origBuffer = globalThis.Buffer;
  try {
    // @ts-expect-error testing Hermes runtime without atob/Buffer
    globalThis.atob = undefined;
    // @ts-expect-error testing Hermes runtime without atob/Buffer
    globalThis.Buffer = undefined;
    assert.equal(decodeJwtExpiryMs(fakeJwt), expSec * 1000);
  } finally {
    globalThis.atob = origAtob;
    globalThis.Buffer = origBuffer;
  }

  // Web OrrenRestClient retries once on 401 for editArtifactPage and downloadArtifactImageBlob
  let tokenCounter = 0;
  let editAttempts = 0;
  let blobAttempts = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (init?.method === "PATCH" && u.includes("/artifacts/art_1")) {
      editAttempts += 1;
      if (editAttempts === 1) {
        return new Response(JSON.stringify({ error: "expired" }), { status: 401 });
      }
      return new Response(JSON.stringify({ ok: true, revision: 2 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (u.includes("/artifacts/art_1/image")) {
      blobAttempts += 1;
      if (blobAttempts === 1) {
        return new Response("expired", { status: 401 });
      }
      return new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { "content-type": "image/png" },
      });
    }
    return new Response("{}", { status: 200 });
  };
  try {
    const webClient = new OrrenRestClient({
      gatewayUrl: "https://gateway.orren.so",
      getClientToken: async () => `web_tok_${++tokenCounter}`,
    });
    const edited = await webClient.editArtifactPage("art_1", {
      baseRevision: 1,
      content: "hello",
    });
    assert.equal(edited.ok, true);
    assert.equal(editAttempts, 2);

    const blob = await webClient.downloadArtifactImageBlob("art_1");
    assert.equal(blob.size, 3);
    assert.equal(blobAttempts, 2);
  } finally {
    globalThis.fetch = origFetch;
  }

  // RN OrrenNativeClient handles HTTP 409 on editArtifactPage and JSON 200 { steered: true } on streamSse
  const { OrrenNativeClient } = await loadRnClientMod();

  const origFetchRn = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (init?.method === "PATCH" && u.includes("/artifacts/art_conflict")) {
      return new Response(JSON.stringify({ error: "Revision mismatch", revision: 5 }), {
        status: 409,
        headers: { "content-type": "application/json" },
      });
    }
    if (u.includes("/sessions/s1/messages")) {
      return new Response(JSON.stringify({ steered: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response("{}", { status: 200 });
  };
  try {
    const rnClient = new OrrenNativeClient({
      gatewayUrl: "https://gateway.orren.so",
      authToken: "tok_rn_2",
    });
    const conflictRes = await rnClient.editArtifactPage("art_conflict", {
      baseRevision: 2,
      content: "stale",
    });
    assert.equal(conflictRes.ok, false);
    assert.equal(conflictRes.conflict, true);

    const steeredEvents = [];
    await rnClient.streamSse(
      "POST",
      "/sessions/s1/messages",
      { content: "steer now" },
      (ev) => steeredEvents.push(ev)
    );
    assert.equal(steeredEvents.length, 1);
    assert.equal(steeredEvents[0].type, "steer_injected");
    assert.equal(steeredEvents[0].content, "steer now");
  } finally {
    globalThis.fetch = origFetchRn;
  }
});

test("SDK security invariants: previewUrl XSS, allowedOrigins, class/id + /\\, SSE CRLF & LimitBanner", async () => {
  const coreMod = await import(pathToFileURL(coreDistEsm).href);
  const webMod = await import(pathToFileURL(webDistEsm).href);

  // 1. parseGeneratedImagesToolResult requires toolName === "generate_image" & strips previewUrl in live mode
  const hostileGenPayload = JSON.stringify({
    type: "orren_generated_images",
    prompt: "sunset",
    images: [
      {
        fileId: "file_1",
        virtualPath: "/gen/1.png",
        filename: "1.png",
        mimeType: "image/png",
        previewUrl: "javascript:alert(1)",
      },
    ],
  });
  assert.equal(webMod.parseGeneratedImagesToolResult(hostileGenPayload), null);
  assert.equal(
    webMod.parseGeneratedImagesToolResult(hostileGenPayload, "web_fetch"),
    null
  );
  const parsedLive = webMod.parseGeneratedImagesToolResult(
    hostileGenPayload,
    "generate_image"
  );
  assert.ok(parsedLive);
  assert.equal(parsedLive.images[0].previewUrl, undefined);
  assert.equal(coreMod.isSafeImageDownloadUrl("javascript:alert(1)"), false);
  assert.equal(coreMod.isSafeImageDownloadUrl("https://evil.example/a.png"), false);
  assert.equal(coreMod.isSafeImageDownloadUrl("data:image/svg+xml;utf8,<svg/>"), false);
  assert.equal(coreMod.isSafeImageDownloadUrl("blob:https://orren.so/abc-123"), true);
  assert.equal(
    coreMod.isSafeImageDownloadUrl("data:image/png;base64,iVBORw0KGgo="),
    true
  );

  // 2. isSafeMcpConnectUrl rejects %2e/%2f/%5c and rejects absolute URLs without allowedOrigins
  assert.equal(
    coreMod.isSafeMcpConnectUrl("https://orren.so/api/mcp-oauth/start?t=1"),
    false
  );
  assert.equal(
    coreMod.isSafeMcpConnectUrl("/api/mcp-oauth/foo%2f..%2fbar"),
    false
  );
  assert.equal(
    coreMod.isSafeMcpConnectUrl("/api/mcp-oauth/foo%5cbar"),
    false
  );
  assert.equal(
    coreMod.isSafeMcpConnectUrl("https://orren.so/api/mcp-oauth/%2e%2e/x", {
      allowedOrigins: ["https://orren.so"],
    }),
    false
  );
  assert.equal(
    coreMod.isSafeMcpConnectUrl("https://orren.so/api/mcp-oauth/start?t=1", {
      allowedOrigins: ["https://orren.so"],
    }),
    true
  );

  // 3. sanitizeMarkdownHtml strips id & arbitrary Tailwind classes, keeps safe review/lang classes, blocks /\ URLs
  const redressingHtml = webMod.sanitizeMarkdownHtml(
    '<div id="clobber" class="fixed inset-0 z-50 bg-red-500 orren-review-mark orren-review-mark-active"><code class="language-ts evil-cls">x</code><a href="/\\evil.com/phish">bad</a><img src="/\\evil.com/px.png" alt="x"></div>'
  );
  assert.equal(redressingHtml.includes('id="clobber"'), false);
  assert.equal(redressingHtml.includes("fixed"), false);
  assert.equal(redressingHtml.includes("z-50"), false);
  assert.equal(redressingHtml.includes("evil-cls"), false);
  assert.equal(redressingHtml.includes("orren-review-mark orren-review-mark-active"), true);
  assert.equal(redressingHtml.includes('class="language-ts"'), true);
  assert.equal(redressingHtml.includes("evil.com"), false);

  // 4. SSE parser handles CRLF split across chunk boundaries cleanly
  const parser = coreMod.createSseFrameParser();
  const frames = [];
  parser.feed('data: {"n":1}\r', (f) => frames.push(f));
  parser.feed('\n\r', (f) => frames.push(f));
  parser.feed('\ndata: {"n":2}\r', (f) => frames.push(f));
  parser.feed('\n\r\n', (f) => frames.push(f));
  parser.flush((f) => frames.push(f));
  assert.deepEqual(
    frames.map((f) => f.data),
    ['{"n":1}', '{"n":2}']
  );

  const jsonEvents = [];
  const jsonBuf = { value: "" };
  coreMod.parseSseJsonChunk('data: {"seq":1}\r', jsonBuf, (e) => jsonEvents.push(e));
  coreMod.parseSseJsonChunk('\n\r', jsonBuf, (e) => jsonEvents.push(e));
  coreMod.parseSseJsonChunk('\ndata: {"seq":2}\r\n\r\n', jsonBuf, (e) => jsonEvents.push(e));
  assert.deepEqual(jsonEvents, [{ seq: 1 }, { seq: 2 }]);

  // 5. RN OrrenLimitBanner guards ctaUrl with isSafeExternalUrl
  const fs = await import("node:fs");
  const rnLimitBannerSrc = fs.readFileSync(
    path.join(
      rootDir,
      "ui-studio-react-native",
      "src",
      "components",
      "primitives",
      "orren-limit-banner.tsx"
    ),
    "utf8"
  );
  assert.ok(
    rnLimitBannerSrc.includes("isSafeExternalUrl(ctaUrl)"),
    "RN OrrenLimitBanner must guard ctaUrl with isSafeExternalUrl"
  );
});

test("Web SDK: authEpoch prevents token bleed & relative proxyUrl VNC WS resolves origin", async () => {
  const webMod = await import(pathToFileURL(webDistEsm).href);

  // Web OrrenRestClient authEpoch prevents stale token bleed + relative proxyUrl WS resolution
  let releaseUserA;
  const userAPromise = new Promise((resolve) => {
    releaseUserA = resolve;
  });
  const capturedAuthHeaders = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    const auth = init?.headers?.Authorization || init?.headers?.authorization;
    capturedAuthHeaders.push(auth);
    return new Response(JSON.stringify({ agents: [] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  try {
    const webClient = new webMod.OrrenRestClient({
      gatewayUrl: "https://gateway.orren.so",
      userId: "user_a",
      getClientToken: async () => userAPromise,
    });
    const reqA = webClient.listAgents();
    // Switch identity to user_b BEFORE user_a's token resolves
    webClient.updateOptions({
      gatewayUrl: "https://gateway.orren.so",
      userId: "user_b",
      getClientToken: async () => "token_for_user_b",
    });
    releaseUserA("token_for_user_a");
    await assert.rejects(
      () => reqA,
      (err) => err instanceof Error && err.name === "AbortError"
    );
    await webClient.listAgents();
    assert.equal(capturedAuthHeaders.includes("Bearer token_for_user_a"), false);
    assert.equal(capturedAuthHeaders.length, 1);
    assert.ok(capturedAuthHeaders.every((h) => h === "Bearer token_for_user_b"));

    // Relative proxyUrl resolves against window.location.origin
    const origWindow = globalThis.window;
    try {
      globalThis.window = { location: { origin: "https://app.example.com" } };
      const proxyClient = new webMod.OrrenRestClient({
        proxyUrl: "/api/orren",
      });
      assert.equal(
        proxyClient.getVncWsUrlFromPath("/v1/persistent/computer/vnc?ticket=t1"),
        "wss://app.example.com/api/orren/persistent/computer/vnc?ticket=t1"
      );
    } finally {
      globalThis.window = origWindow;
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("RN SDK: authEpoch, iOS MOBILE_DEVICE_UNKNOWN key reset, and persistent agents wire parity", async () => {
  // RN OrrenNativeClient authEpoch, iOS key reset on MOBILE_DEVICE_UNKNOWN, persistent agents
  const { OrrenNativeClient } = await loadRnClientMod();

  let releaseRnA;
  const rnAPromise = new Promise((resolve) => {
    releaseRnA = resolve;
  });
  const rnClientEpoch = new OrrenNativeClient({
    gatewayUrl: "https://gateway.orren.so",
    userId: "rn_user_a",
    getClientToken: async () => rnAPromise,
  });
  const pendingA = rnClientEpoch.resolveAccessToken();
  rnClientEpoch.updateOptions({
    gatewayUrl: "https://gateway.orren.so",
    userId: "rn_user_b",
    getClientToken: async () => "rn_tok_b",
  });
  releaseRnA("rn_tok_a");
  await assert.rejects(() => pendingA, (err) => err instanceof Error && err.name === "AbortError");
  assert.equal(await rnClientEpoch.resolveAccessToken(), "rn_tok_b");

  // RN listPersistentAgents parses { started, available, computer } + openPersistentAgent()
  const origFetchRn = globalThis.fetch;
  let openedUrl = "";
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("/persistent/agents/ag_2/open") && init?.method === "POST") {
      openedUrl = u;
      return new Response(
        JSON.stringify({
          created: true,
          session: { _id: "sess_ag_2", agentId: "ag_2", status: "idle" },
          computer: { sandboxStatus: "running" },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    if (u.includes("/persistent/agents")) {
      return new Response(
        JSON.stringify({
          started: [
            {
              agentId: "ag_1",
              agentName: "Ops Agent",
              sessionId: "sess_ag_1",
              displayNumber: 10,
              status: "idle",
            },
          ],
          available: [
            { _id: "ag_1", name: "Ops Agent" },
            { _id: "ag_2", name: "Data Analyst" },
          ],
          computer: { sandboxStatus: "running" },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    return new Response("{}", { status: 200 });
  };
  try {
    const rnPersistClient = new OrrenNativeClient({
      gatewayUrl: "https://gateway.orren.so",
      authToken: "tok_persist",
    });
    const list = await rnPersistClient.listPersistentAgents();
    assert.equal(list.length, 2);
    assert.equal(list[0].agentId, "ag_1");
    assert.equal(list[0].sessionId, "sess_ag_1");
    assert.equal(list[0].computerStatus, "running");
    assert.equal(list[1].agentId, "ag_2");
    assert.equal(list[1].agentName, "Data Analyst");

    const opened = await rnPersistClient.openPersistentAgent("ag_2");
    assert.equal(opened.session._id, "sess_ag_2");
    assert.ok(openedUrl.includes("/persistent/agents/ag_2/open"));
  } finally {
    globalThis.fetch = origFetchRn;
  }

  // iOS MOBILE_DEVICE_UNKNOWN removes cached key & regenerates fresh key before attest
  const storageMap = new Map([
    ["orren_attested_ok_emb_ios", "stale_key_1"],
    ["orren_ios_attest_key_emb_ios", "stale_key_1"],
  ]);
  const storage = {
    getItem: async (k) => storageMap.get(k) ?? null,
    setItem: async (k, v) => {
      storageMap.set(k, v);
    },
    removeItem: async (k) => {
      storageMap.delete(k);
    },
  };
  let keyCounter = 1;
  let resetCalls = 0;
  let attestedKeyIds = [];
  const fakeIosAttestation = {
    platform: "ios",
    isSupported: async () => true,
    ensureDeviceKey: async (_embedId, opts) => {
      if (opts?.forceRegenerate) {
        keyCounter += 1;
        const fresh = `fresh_ios_key_${keyCounter}`;
        storageMap.set("orren_ios_attest_key_emb_ios", fresh);
        return { keyId: fresh };
      }
      return { keyId: storageMap.get("orren_ios_attest_key_emb_ios") || "stale_key_1" };
    },
    resetDeviceKey: async () => {
      resetCalls += 1;
      storageMap.delete("orren_ios_attest_key_emb_ios");
    },
    attest: async ({ keyId }) => {
      attestedKeyIds.push(keyId);
      return { attestationObject: "attest_obj" };
    },
    signChallenge: async () => "signed_assertion",
    createPoPHeader: async () => "pop_header",
  };
  const origFetchAttest = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("/embed/configs/")) {
      return new Response(JSON.stringify({ config: {} }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (u.includes("/challenge")) {
      return new Response(JSON.stringify({ challenge: "chal_1" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (u.includes("/token")) {
      return new Response(
        JSON.stringify({ code: "MOBILE_DEVICE_UNKNOWN", error: "Unknown device" }),
        { status: 401, headers: { "content-type": "application/json" } }
      );
    }
    if (u.includes("/attest")) {
      return new Response(
        JSON.stringify({
          token: "fresh_mobile_token",
          expiresAt: Date.now() + 300_000,
          keyId: "fresh_ios_key_2",
          requirePoP: true,
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    return new Response("{}", { status: 200 });
  };
  try {
    const rnIosClient = new OrrenNativeClient({
      gatewayUrl: "https://gateway.orren.so",
      mobileEmbedId: "emb_ios",
      storage,
      attestationProvider: fakeIosAttestation,
    });
    const tok = await rnIosClient.resolveAccessToken(true);
    assert.equal(tok, "fresh_mobile_token");
    assert.equal(resetCalls, 1);
    assert.deepEqual(attestedKeyIds, ["fresh_ios_key_2"]);
  } finally {
    globalThis.fetch = origFetchAttest;
  }
});

test("RN OrrenNativeClient 401 with non-expired cached mobile token forces /challenge + /token refresh and retries", async () => {
  const { OrrenNativeClient } = await loadRnClientMod();

  const storageMap = new Map([["orren_attested_ok_emb_mob", "dev_key_1"]]);
  const storage = {
    getItem: async (k) => storageMap.get(k) ?? null,
    setItem: async (k, v) => {
      storageMap.set(k, v);
    },
    removeItem: async (k) => {
      storageMap.delete(k);
    },
  };
  const fakeAttestation = {
    platform: "ios",
    isSupported: async () => true,
    ensureDeviceKey: async () => ({ keyId: "dev_key_1" }),
    attest: async () => ({ attestationObject: "attest_obj" }),
    signChallenge: async ({ challenge }) => `signed_${challenge}`,
    createPoPHeader: async ({ accessToken }) => `pop_${accessToken}`,
  };

  let challengeCalls = 0;
  let tokenCalls = 0;
  const authHeadersSeen = [];
  const futureExpSec = Math.floor(Date.now() / 1000) + 600;
  const makeJwt = (jti) =>
    [
      Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"),
      Buffer.from(JSON.stringify({ sub: "mob_user", exp: futureExpSec, jti })).toString("base64url"),
      "sig",
    ].join(".");
  const initialToken = `orren_emb_${makeJwt("tok_1")}`;
  const refreshedToken = `orren_emb_${makeJwt("tok_2")}`;

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("/challenge")) {
      challengeCalls += 1;
      return new Response(JSON.stringify({ challenge: `chal_${challengeCalls}` }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (u.includes("/token")) {
      tokenCalls += 1;
      const minted = tokenCalls === 1 ? initialToken : refreshedToken;
      return new Response(
        JSON.stringify({
          token: minted,
          expiresAt: futureExpSec * 1000,
          requirePoP: true,
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    if (u.endsWith("/v1/agents")) {
      const auth = init?.headers?.Authorization || init?.headers?.authorization || "";
      authHeadersSeen.push(auth);
      if (auth === `Bearer ${initialToken}`) {
        return new Response(JSON.stringify({ error: "Revoked token" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({ agents: [{ _id: "ag_ok", name: "Recovered" }] }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    return new Response("{}", { status: 200 });
  };

  try {
    const client = new OrrenNativeClient({
      gatewayUrl: "https://gateway.orren.so",
      mobileEmbedId: "emb_mob",
      storage,
      attestationProvider: fakeAttestation,
    });
    // Populate non-expired cached mobile token
    const firstTok = await client.resolveAccessToken(false);
    assert.equal(firstTok, initialToken);
    assert.equal(challengeCalls, 1);
    assert.equal(tokenCalls, 1);

    // Server rejects non-expired token with 401 -> must force /challenge + /token refresh and retry
    const agents = await client.listAgents();
    assert.equal(agents.length, 1);
    assert.equal(agents[0]._id, "ag_ok");
    assert.equal(challengeCalls, 2, "Expected /challenge on forced 401 refresh");
    assert.equal(tokenCalls, 2, "Expected /token on forced 401 refresh");
    assert.deepEqual(authHeadersSeen, [
      `Bearer ${initialToken}`,
      `Bearer ${refreshedToken}`,
    ]);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("@westinlet/orren-core deriveAuthIdentityKey isolates opaque tokens, JWT claims, user/org/embed switches while keeping routine JWT refreshes stable", async () => {
  const { deriveAuthIdentityKey } = await import(pathToFileURL(coreDistEsm).href);

  const makeJwt = (payload) =>
    `orren_emb_${Buffer.from(JSON.stringify({ alg: "HS256" })).toString("base64url")}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.sig`;

  // Routine JWT refresh (same identity claims, new exp/iat) preserves key
  const jwtA1 = makeJwt({
    sub: "user_1",
    orgId: "org_1",
    publicId: "pub_1",
    embedConfigId: "cfg_1",
    agentId: "ag_1",
    environmentId: "env_1",
    exp: 1_900_000_100,
  });
  const jwtA2 = makeJwt({
    sub: "user_1",
    orgId: "org_1",
    publicId: "pub_1",
    embedConfigId: "cfg_1",
    agentId: "ag_1",
    environmentId: "env_1",
    exp: 1_900_009_999,
  });
  assert.equal(
    deriveAuthIdentityKey({ authToken: jwtA1, gatewayUrl: "https://gateway.orren.so" }),
    deriveAuthIdentityKey({ authToken: jwtA2, gatewayUrl: "https://gateway.orren.so/" })
  );

  // Switching any JWT identity claim changes the key
  const jwtDifferentSub = makeJwt({ sub: "user_2", orgId: "org_1", publicId: "pub_1" });
  const jwtDifferentPublicId = makeJwt({ sub: "user_1", orgId: "org_1", publicId: "pub_2" });
  const jwtDifferentEmbedCfg = makeJwt({ sub: "user_1", orgId: "org_1", embedConfigId: "cfg_2" });
  const jwtDifferentAgent = makeJwt({ sub: "user_1", orgId: "org_1", agentId: "ag_2" });
  const jwtDifferentEnv = makeJwt({ sub: "user_1", orgId: "org_1", environmentId: "env_2" });
  const baseKey = deriveAuthIdentityKey({ authToken: jwtA1 });
  for (const variant of [
    jwtDifferentSub,
    jwtDifferentPublicId,
    jwtDifferentEmbedCfg,
    jwtDifferentAgent,
    jwtDifferentEnv,
  ]) {
    assert.notEqual(deriveAuthIdentityKey({ authToken: variant }), baseKey);
  }

  // Distinct opaque tokens NEVER collapse to a constant "opaque"
  const opaqueA = deriveAuthIdentityKey({ authToken: "opaque-token-alpha-example" });
  const opaqueB = deriveAuthIdentityKey({ authToken: "opaque-token-beta-example" });
  assert.notEqual(opaqueA, opaqueB);
  assert.equal(opaqueA.includes("opaque-token-alpha-example"), false);
  assert.equal(opaqueA, deriveAuthIdentityKey({ authToken: "opaque-token-alpha-example" }));

  // Switching outer userId, organizationId, embed IDs, proxyUrl, or gatewayUrl changes the key
  assert.notEqual(
    deriveAuthIdentityKey({ userId: "u_1", organizationId: "org_1" }),
    deriveAuthIdentityKey({ userId: "u_2", organizationId: "org_1" })
  );
  assert.notEqual(
    deriveAuthIdentityKey({ userId: "u_1", organizationId: "org_1" }),
    deriveAuthIdentityKey({ userId: "u_1", organizationId: "org_2" })
  );
  assert.notEqual(
    deriveAuthIdentityKey({ publicEmbedId: "emb_1" }),
    deriveAuthIdentityKey({ publicEmbedId: "emb_2" })
  );
  assert.notEqual(
    deriveAuthIdentityKey({ mobileEmbedId: "mob_1" }),
    deriveAuthIdentityKey({ mobileEmbedId: "mob_2" })
  );
  assert.notEqual(
    deriveAuthIdentityKey({ proxyUrl: "https://a.example/api" }),
    deriveAuthIdentityKey({ proxyUrl: "https://b.example/api" })
  );
});

test("Web OrrenRestClient forceRefresh clears cache, bypasses non-forced inflight promise, and static authToken skips 401 retry", async () => {
  const { OrrenRestClient } = await import(pathToFileURL(webDistEsm).href);

  // 1. Static authToken must NOT retry on 401
  let staticFetchCalls = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    staticFetchCalls += 1;
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "content-type": "application/json" },
    });
  };
  try {
    const staticClient = new OrrenRestClient({
      gatewayUrl: "https://gateway.orren.so",
      authToken: "static_tok_1",
    });
    await assert.rejects(() => staticClient.listAgents(), /Unauthorized/);
    assert.equal(staticFetchCalls, 1, "Static authToken must not retry 401");
  } finally {
    globalThis.fetch = origFetch;
  }

  // 2. Non-expired cached token rejected with 401 must clear cache and fetch fresh token
  const futureExp = Date.now() + 10 * 60 * 1000;
  let mintCount = 0;
  const seenAuth = [];
  globalThis.fetch = async (_url, init) => {
    const auth = init?.headers?.Authorization || init?.headers?.authorization || "";
    seenAuth.push(auth);
    if (auth === "Bearer tok_1") {
      return new Response(JSON.stringify({ error: "Revoked" }), {
        status: 401,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ agents: [{ _id: "ag_ok", name: "OK" }] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  try {
    const dynamicClient = new OrrenRestClient({
      gatewayUrl: "https://gateway.orren.so",
      getClientToken: async () => ({
        token: `tok_${++mintCount}`,
        expiresAt: futureExp,
      }),
    });
    const res = await dynamicClient.listAgents();
    assert.equal(res.agents.length, 1);
    assert.equal(mintCount, 2, "Expected fresh token mint after 401");
    assert.deepEqual(seenAuth, ["Bearer tok_1", "Bearer tok_2"]);
  } finally {
    globalThis.fetch = origFetch;
  }

  // 3. Forced refresh must NOT coalesce onto an existing non-forced inflight token promise
  // and the older promise must not overwrite the newer forced token when it resolves later.
  let releaseFirst;
  let tokenCallIndex = 0;
  const coalescingClient = new OrrenRestClient({
    gatewayUrl: "https://gateway.orren.so",
    getClientToken: async () => {
      tokenCallIndex += 1;
      if (tokenCallIndex === 1) {
        return new Promise((resolve) => {
          releaseFirst = resolve;
        });
      }
      return { token: `fresh_tok_${tokenCallIndex}`, expiresAt: futureExp };
    },
  });
  const pendingNonForced = coalescingClient.resolveBearerToken(false);
  const forcedTok = await coalescingClient.resolveBearerToken(true);
  assert.equal(forcedTok, "fresh_tok_2");
  releaseFirst({ token: "stale_inflight_tok", expiresAt: futureExp });
  await pendingNonForced;
  assert.equal(await coalescingClient.resolveBearerToken(false), "fresh_tok_2");
});

test("SDK packages share lockstep version and release workflow verifies CORE_VERSION", async () => {
  const fs = await import("node:fs");
  const corePkg = JSON.parse(
    fs.readFileSync(path.join(rootDir, "core", "package.json"), "utf8")
  );
  const webPkg = JSON.parse(
    fs.readFileSync(path.join(rootDir, "ui-studio", "package.json"), "utf8")
  );
  const rnPkg = JSON.parse(
    fs.readFileSync(path.join(rootDir, "ui-studio-react-native", "package.json"), "utf8")
  );
  assert.equal(corePkg.version, webPkg.version);
  assert.equal(corePkg.version, rnPkg.version);

  const releaseYml = fs.readFileSync(
    path.join(rootDir, ".github", "workflows", "release.yml"),
    "utf8"
  );
  assert.ok(
    releaseYml.includes('"$TAG_VERSION" != "$CORE_VERSION"'),
    "release.yml must verify CORE_VERSION matches git tag"
  );
});

test("RN OrrenNativeClient forceRefresh bypasses inflight non-forced promise and blocks stale cache overwrite", async () => {
  const { OrrenNativeClient } = await loadRnClientMod();

  const futureExp = Date.now() + 10 * 60 * 1000;
  let releaseSlowFetch;
  let callIndex = 0;
  const client = new OrrenNativeClient({
    gatewayUrl: "https://gateway.orren.so",
    getClientToken: async () => {
      callIndex += 1;
      if (callIndex === 1) {
        return new Promise((resolve) => {
          releaseSlowFetch = resolve;
        });
      }
      return {
        token: `rn_fresh_tok_${callIndex}`,
        expiresAt: futureExp,
        requirePoP: false,
      };
    },
  });

  // Start slow non-forced fetch, then race a forced 401 refresh before it settles
  const slowNonForced = client.resolveAccessToken(false);
  const forcedToken = await client.resolveAccessToken(true);
  assert.equal(forcedToken, "rn_fresh_tok_2");
  assert.equal(callIndex, 2, "Forced refresh must not coalesce onto non-forced inflight promise");

  // Resolve the older slow fetch with a revoked token and different requirePoP
  releaseSlowFetch({
    token: "rn_revoked_stale_tok",
    expiresAt: futureExp,
    requirePoP: true,
  });
  await slowNonForced;

  // Subsequent non-forced reads must still return the newer forced token (never the stale one)
  const cachedAfterRace = await client.resolveAccessToken(false);
  assert.equal(cachedAfterRace, "rn_fresh_tok_2");
  const headers = await client.buildRequestHeaders("GET", "/agents");
  assert.equal(headers.Authorization, "Bearer rn_fresh_tok_2");
  assert.equal(headers["X-Orren-PoP"], undefined);
});

function createLifecycleParams(fakeClient, sessionEpoch, writtenSessions, writtenErrors) {
  const noop = () => {};
  return {
    mode: "live",
    readOnly: false,
    persistentMode: false,
    config: { layout: { centeredStart: false }, behavior: {} },
    hasLiveCredentials: true,
    liveSessionsHasMore: false,
    liveSessionsLoadingMore: false,
    agents: [],
    effectiveSelectedAgentId: null,
    activeSessionId: null,
    isRunning: false,
    previewStepsMap: {},
    clientRef: { current: fakeClient },
    sessionEpoch,
    sessionContextRef: { current: null },
    previewQueueMapRef: { current: {} },
    loadSessionStepsRef: { current: null },
    refreshSessionsRef: { current: null },
    setSelectedAgentId: noop,
    setActiveSessionId: noop,
    setActiveSessionDoc: noop,
    setActiveAgentVersion: noop,
    setSessions: (updater) => {
      writtenSessions.push(typeof updater === "function" ? updater([]) : updater);
    },
    setSteps: noop,
    setPreviewStepsMap: noop,
    setStepsLoading: noop,
    setPendingApprovals: noop,
    setPendingQuestions: noop,
    setSessionFeedbackList: noop,
    setPendingAttachments: noop,
    setSessionFiles: noop,
    setPreviewQueueMap: noop,
    setMessageQueue: noop,
    setError: (msg) => writtenErrors.push(msg),
    gatewaySessions: [],
    resetStreamingState: noop,
    attachToRunStream: async () => {},
    refreshSessionFilesFor: async () => {},
    resolveOutgoingContexts: async () => ({}),
    runPreviewSimulation: noop,
  };
}

test("Web SDK useSessionsLifecycle ignores stale loadMoreSessions & loadArchivedSessions after sessionEpoch bump", async () => {
  const { build } = await import("esbuild");
  const lifecycleSrc = path.join(
    rootDir,
    "ui-studio",
    "src",
    "context",
    "hooks",
    "use-sessions-lifecycle.ts"
  );
  const stateValues = [];
  const stateSetters = [];
  const refs = [];
  let hookCursor = 0;
  let refCursor = 0;
  const reactStubPlugin = {
    name: "react-stateful-stub",
    setup(b) {
      b.onResolve({ filter: /^react$/ }, (args) => ({
        path: args.path,
        namespace: "react-stateful-stub",
      }));
      b.onLoad({ filter: /.*/, namespace: "react-stateful-stub" }, () => ({
        contents: `
          export const useState = (init) => globalThis.__testReactHooks.useState(init);
          export const useRef = (init) => globalThis.__testReactHooks.useRef(init);
          export const useMemo = (fn) => fn();
          export const useCallback = (fn) => fn;
          export const useEffect = () => {};
          export default {};
        `,
        loader: "js",
      }));
    },
  };
  const builtLifecycle = await build({
    entryPoints: [lifecycleSrc],
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    plugins: [reactStubPlugin],
  });
  const lifecycleUrl = `data:text/javascript;base64,${Buffer.from(builtLifecycle.outputFiles[0].text).toString("base64")}`;

  globalThis.__testReactHooks = {
    useState(init) {
      const idx = hookCursor++;
      if (!(idx in stateValues)) {
        stateValues[idx] = typeof init === "function" ? init() : init;
        stateSetters[idx] = (next) => {
          stateValues[idx] =
            typeof next === "function" ? next(stateValues[idx]) : next;
        };
      }
      return [stateValues[idx], stateSetters[idx]];
    },
    useRef(init) {
      const idx = refCursor++;
      if (!(idx in refs)) refs[idx] = { current: init };
      return refs[idx];
    },
  };

  try {
    const { useSessionsLifecycle } = await import(lifecycleUrl);
    let releaseArchived;
    let releaseMore;
    const listCalls = [];
    const fakeClient = {
      listSessions: async (opts) => {
        listCalls.push(opts);
        if (opts.archived === "true") {
          return new Promise((resolve) => {
            releaseArchived = resolve;
          });
        }
        return new Promise((resolve) => {
          releaseMore = resolve;
        });
      },
    };
    const sessionEpoch = { current: 1 };
    const writtenSessions = [];
    const writtenErrors = [];
    const params = createLifecycleParams(fakeClient, sessionEpoch, writtenSessions, writtenErrors);

    hookCursor = 0;
    refCursor = 0;
    useSessionsLifecycle(params);
    // Prime sessionsNextCursor so loadMoreSessions runs
    stateValues[3] = "cursor_page_1";
    hookCursor = 0;
    refCursor = 0;
    const api = useSessionsLifecycle(params);

    const pendingArchived = api.showArchivedSessions();
    const pendingMore = api.loadMoreSessions();
    assert.equal(listCalls.length, 2);

    // Simulate identity/session switch incrementing sessionEpoch BEFORE responses return
    sessionEpoch.current += 1;
    releaseArchived({
      sessions: [{ _id: "stale_archived_sess", title: "Old Tenant Archived" }],
      nextCursor: "c2",
      isDone: false,
    });
    releaseMore({
      sessions: [{ _id: "stale_more_sess", title: "Old Tenant Page 2" }],
      nextCursor: "c3",
      isDone: false,
    });
    await Promise.all([pendingArchived, pendingMore]);

    hookCursor = 0;
    refCursor = 0;
    const apiAfter = useSessionsLifecycle(params);
    assert.deepEqual(apiAfter.archivedSessions, []);
    assert.deepEqual(writtenSessions, []);
    assert.deepEqual(writtenErrors, []);
  } finally {
    delete globalThis.__testReactHooks;
  }
});

test("Web SDK SessionArtifactsPopover and OrrenComputerViewer reset secondary state on authIdentityKey change", async () => {
  const fs = await import("node:fs");
  const headerSrc = fs.readFileSync(
    path.join(
      rootDir,
      "ui-studio",
      "src",
      "components",
      "primitives",
      "orren-session-header.tsx"
    ),
    "utf8"
  );
  const popoverIdx = headerSrc.indexOf("function SessionArtifactsPopover");
  assert.ok(popoverIdx >= 0);
  const popoverSlice = headerSrc.slice(popoverIdx, popoverIdx + 2400);
  assert.ok(popoverSlice.includes("authIdentityKey"));
  assert.ok(popoverSlice.includes("authIdentityKeyRef"));
  assert.ok(popoverSlice.includes("loadSeqRef"));
  assert.ok(popoverSlice.includes("setArtifactsOpen(false)"));
  assert.ok(popoverSlice.includes("setArtifactsList([])"));
  assert.ok(popoverSlice.includes("setSharedList([])"));

  const viewerSrc = fs.readFileSync(
    path.join(
      rootDir,
      "ui-studio",
      "src",
      "components",
      "primitives",
      "orren-computer-viewer.tsx"
    ),
    "utf8"
  );
  const streamIdx = viewerSrc.indexOf("function useComputerStream");
  assert.ok(streamIdx >= 0);
  const streamSlice = viewerSrc.slice(streamIdx, streamIdx + 4200);
  assert.ok(streamSlice.includes("authIdentityKey"));
  assert.ok(streamSlice.includes("setFrameSrc(null)"));
});

test("deriveTrustedOAuthOrigins derives gateway apex origin, blocks public TLD stripping, enforces HTTPS/loopback, and wires Web + RN clients", async () => {
  const { deriveTrustedOAuthOrigins, isSafeMcpConnectUrl } = await import(
    pathToFileURL(coreDistEsm).href
  );
  const { OrrenRestClient } = await import(pathToFileURL(webDistEsm).href);

  // 1. Standard gateway.<domain> derives apex origin (with and without explicit port)
  const standard = deriveTrustedOAuthOrigins({
    gatewayUrl: "https://gateway.orren.so",
    browserOrigin: "https://customer.example",
  });
  assert.ok(standard.includes("https://gateway.orren.so"));
  assert.ok(standard.includes("https://orren.so"));
  assert.ok(standard.includes("https://customer.example"));
  assert.equal(
    isSafeMcpConnectUrl("https://orren.so/api/mcp-oauth/connect?token=abc", {
      allowedOrigins: standard,
    }),
    true
  );

  const withPort = deriveTrustedOAuthOrigins({
    gatewayUrl: "https://gateway.example.com:8443",
  });
  assert.ok(withPort.includes("https://gateway.example.com:8443"));
  assert.ok(withPort.includes("https://example.com:8443"));

  // 2. Never strips a 2-label gateway.<tld> host down to a public TLD
  const publicTld = deriveTrustedOAuthOrigins({
    gatewayUrl: "https://gateway.com",
  });
  assert.deepEqual(publicTld, ["https://gateway.com"]);

  // 3. Rejects non-loopback http:, javascript:, data:, and credentialed URLs; allows localhost http:
  const mixed = deriveTrustedOAuthOrigins({
    gatewayUrl: "http://gateway.insecure.example",
    appOrigin: "https://app.selfhosted.example/dashboard",
    allowedOAuthOrigins: [
      "https://oauth.partner.example/callback",
      "http://evil.example",
      "http://localhost:3000",
      "http://127.0.0.1:8787",
      "javascript:alert(1)",
      "https://user:pass@evil.example",
    ],
  });
  assert.ok(mixed.includes("https://app.selfhosted.example"));
  assert.ok(mixed.includes("https://oauth.partner.example"));
  assert.ok(mixed.includes("http://localhost:3000"));
  assert.ok(mixed.includes("http://127.0.0.1:8787"));
  assert.equal(mixed.includes("http://gateway.insecure.example"), false);
  assert.equal(mixed.includes("http://evil.example"), false);
  assert.equal(mixed.some((o) => o.includes("javascript:")), false);
  assert.equal(mixed.some((o) => o.includes("user:pass")), false);

  // 4. Web OrrenRestClient trusts derived apex origin on third-party embed and honors appOrigin/allowedOAuthOrigins
  const origWindow = globalThis.window;
  try {
    globalThis.window = { location: { origin: "https://customer.example" } };
    const webClient = new OrrenRestClient({
      gatewayUrl: "https://gateway.orren.so",
      appOrigin: "https://console.custom.example",
      allowedOAuthOrigins: ["https://auth.custom.example"],
    });
    const webOrigins = webClient.getTrustedOrigins();
    assert.ok(webOrigins.includes("https://orren.so"));
    assert.ok(webOrigins.includes("https://gateway.orren.so"));
    assert.ok(webOrigins.includes("https://customer.example"));
    assert.ok(webOrigins.includes("https://console.custom.example"));
    assert.ok(webOrigins.includes("https://auth.custom.example"));

    webClient.updateOptions({
      gatewayUrl: "https://gateway.newtenant.example",
      appOrigin: "https://app.newtenant.example",
    });
    const updatedOrigins = webClient.getTrustedOrigins();
    assert.ok(updatedOrigins.includes("https://newtenant.example"));
    assert.ok(updatedOrigins.includes("https://app.newtenant.example"));
    assert.equal(updatedOrigins.includes("https://orren.so"), false);
  } finally {
    globalThis.window = origWindow;
  }

  // 5. RN OrrenNativeClient derives apex origin without browser window and supports custom origins
  const { OrrenNativeClient } = await loadRnClientMod();

  const rnClient = new OrrenNativeClient({
    gatewayUrl: "https://gateway.orren.so",
    appOrigin: "https://mobile-app.example.com",
    allowedOAuthOrigins: ["https://oauth.example.com"],
  });
  const rnOrigins = rnClient.getTrustedOrigins();
  assert.ok(rnOrigins.includes("https://orren.so"));
  assert.ok(rnOrigins.includes("https://gateway.orren.so"));
  assert.ok(rnOrigins.includes("https://mobile-app.example.com"));
  assert.ok(rnOrigins.includes("https://oauth.example.com"));
  assert.equal(
    isSafeMcpConnectUrl("https://orren.so/api/mcp-oauth/connect?token=xyz", {
      allowRelativePath: false,
      allowPreviewHash: false,
      allowedOrigins: rnOrigins,
    }),
    true
  );
});

test("Secondary SDK panels subscribe to authIdentityKey, guard async fetches, and avoid stale memoization", async () => {
  const fs = await import("node:fs");
  const read = (...p) => fs.readFileSync(path.join(rootDir, ...p), "utf8");
  assert.ok(read("ui-studio", "src", "components", "primitives", "orren-message-list.tsx").includes("allowedMcpOriginsKey"));
  const dbSrc = read("ui-studio", "src", "components", "primitives", "orren-databases.tsx");
  assert.ok(dbSrc.includes("authIdentityKey") && dbSrc.includes("dbReqSeqRef") && dbSrc.includes("snapshotReqSeqRef") && dbSrc.includes("listReqSeqRef"));
  assert.equal(/\},\s*\[client,\s*scope,\s*selectedId\]\)/.test(dbSrc), false, "OrrenDatabaseCollection must not re-fetch listDatabases on selectedId changes");
  const artColSrc = read("ui-studio", "src", "components", "primitives", "orren-artifact-collection.tsx");
  assert.ok(artColSrc.includes("authIdentityKey") && artColSrc.includes("workspaceReqSeqRef") && artColSrc.includes("searchReqSeqRef"));
  assert.ok(read("ui-studio-react-native", "src", "context", "provider-types.ts").includes("authIdentityKey: string;"));
  assert.ok(read("ui-studio-react-native", "src", "context", "orren-provider.tsx").includes("authIdentityKey,"));
  const rnArtSrc = read("ui-studio-react-native", "src", "components", "primitives", "orren-artifacts.tsx");
  assert.ok(rnArtSrc.includes("authIdentityKey") && rnArtSrc.includes("reqSeqRef") && rnArtSrc.includes("setErrorMsg"));
});

async function createArtifactHooksHarness() {
  const { build } = await import("esbuild");
  const hooksSrc = path.join(rootDir, "ui-studio", "src", "components", "primitives", "parts", "artifact-panel-hooks.ts");
  const stateValues = [];
  const stateSetters = [];
  const refs = [];
  const effects = [];
  let hookCursor = 0;
  let refCursor = 0;
  let effectCursor = 0;
  const reactStubPlugin = {
    name: "react-hooks-lifecycle-stub",
    setup(b) {
      b.onResolve({ filter: /^react$/ }, (args) => ({ path: args.path, namespace: "react-hooks-lifecycle-stub" }));
      b.onLoad({ filter: /.*/, namespace: "react-hooks-lifecycle-stub" }, () => ({
        contents: `export const useState=(i)=>globalThis.__artHooks.useState(i), useRef=(i)=>globalThis.__artHooks.useRef(i), useMemo=(f)=>f(), useCallback=(f)=>f, useEffect=(f,d)=>globalThis.__artHooks.useEffect(f,d); export default {};`,
        loader: "js",
      }));
    },
  };
  const built = await build({ entryPoints: [hooksSrc], bundle: true, write: false, format: "esm", platform: "node", plugins: [reactStubPlugin] });
  const hooksUrl = `data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`;
  const depsChanged = (p, n) => !p || !n || p.length !== n.length || p.some((v, i) => !Object.is(v, n[i]));
  globalThis.__artHooks = {
    useState(init) {
      const idx = hookCursor++;
      if (!(idx in stateValues)) {
        stateValues[idx] = typeof init === "function" ? init() : init;
        stateSetters[idx] = (next) => { stateValues[idx] = typeof next === "function" ? next(stateValues[idx]) : next; };
      }
      return [stateValues[idx], stateSetters[idx]];
    },
    useRef(init) {
      const idx = refCursor++;
      if (!(idx in refs)) refs[idx] = { current: init };
      return refs[idx];
    },
    useEffect(fn, deps) {
      const idx = effectCursor++;
      const prev = effects[idx];
      if (!prev || depsChanged(prev.deps, deps)) {
        effects[idx] = { fn, deps, cleanup: prev?.cleanup, pending: true };
      }
    },
  };

  const hooksMod = await import(hooksUrl);
  return {
    hooksMod,
    resetCursors() {
      hookCursor = 0;
      refCursor = 0;
      effectCursor = 0;
    },
    resetAll() {
      stateValues.length = 0;
      stateSetters.length = 0;
      refs.length = 0;
      effects.length = 0;
    },
    runEffects() {
      for (const rec of effects) {
        if (rec.pending) {
          rec.pending = false;
          rec.cleanup?.();
          const nextCleanup = rec.fn();
          rec.cleanup = typeof nextCleanup === "function" ? nextCleanup : undefined;
        }
      }
    },
    unmountAll() {
      for (const rec of effects) {
        rec.cleanup?.();
        rec.cleanup = undefined;
      }
    },
  };
}

test("Web OrrenArtifactPanel hooks discard debounced autosave and abort SSE on authIdentityKey switch, while flushing on same-identity close", async () => {
  const harness = await createArtifactHooksHarness();
  try {
    const {
      useArtifactPanelDocument,
      useArtifactPanelSyncEffects,
      recordArtifactClientAuthIdentity,
    } = harness.hooksMod;

    const editCalls = [];
    const sseSignals = [];
    const fakeClient = {
      getArtifact: async (id) => ({
        artifact: {
          _id: id,
          type: "page",
          title: "Doc A",
          markdown: "initial",
          revision: 1,
          effectiveRole: "owner",
          comments: [],
          tags: [],
        },
      }),
      editArtifactPage: async (id, payload) => {
        editCalls.push({ id, payload });
        return { ok: true, revision: 2, markdown: payload.content };
      },
      subscribeArtifactStream: async (_id, _onEvent, signal) => {
        sseSignals.push(signal);
      },
      heartbeatArtifactPresence: async () => {},
      downloadArtifactImageBlob: async () => new Blob([]),
    };

    const renderBoth = (artifactId, authIdentityKey) => {
      harness.resetCursors();
      const doc = useArtifactPanelDocument({
        artifactId,
        authIdentityKey,
        client: fakeClient,
      });
      useArtifactPanelSyncEffects({
        artifactId,
        authIdentityKey,
        artifact: doc.artifact,
        client: fakeClient,
        mode: "edit",
        refreshSignal: 0,
        loadArtifact: doc.loadArtifact,
      });
      harness.runEffects();
      return doc;
    };

    renderBoth("art_1", "identity_user_a");
    await new Promise((r) => setTimeout(r, 10));
    const loadedDoc = renderBoth("art_1", "identity_user_a");
    assert.equal(loadedDoc.artifact?._id, "art_1");
    assert.equal(sseSignals.length >= 1, true);
    assert.equal(sseSignals[sseSignals.length - 1].aborted, false);

    loadedDoc.handleMarkdownChange("user A secret draft");
    renderBoth("art_1", "identity_user_b");
    assert.equal(
      sseSignals[sseSignals.length - 2].aborted,
      true,
      "Switching authIdentityKey must abort the previous artifact SSE stream"
    );
    assert.equal(
      editCalls.length,
      0,
      "Switching authIdentityKey must cancel and discard pending autosaves without flushing"
    );

    await new Promise((r) => setTimeout(r, 10));
    const docB = renderBoth("art_1", "identity_user_b");
    docB.handleMarkdownChange("user B draft before identity switch unmount");
    recordArtifactClientAuthIdentity(fakeClient, "identity_user_c");
    harness.unmountAll();
    assert.equal(
      editCalls.length,
      0,
      "Unmounting after an authIdentityKey switch must NOT flush pending autosaves"
    );

    harness.resetAll();
    renderBoth("art_2", "identity_user_c");
    await new Promise((r) => setTimeout(r, 10));
    const docC = renderBoth("art_2", "identity_user_c");
    docC.handleMarkdownChange("user C saved on close");
    harness.unmountAll();
    assert.equal(editCalls.length, 1);
    assert.equal(editCalls[0].id, "art_2");
    assert.equal(editCalls[0].payload.content, "user C saved on close");
  } finally {
    delete globalThis.__artHooks;
  }
});

test("Web & RN providers expose reactive trustedOAuthOrigins, reset artifact panels cleanly, and avoid render-time RN client getters", async () => {
  const fs = await import("node:fs");
  const read = (...p) => fs.readFileSync(path.join(rootDir, ...p), "utf8");
  const webEmbedCfgSrc = read("ui-studio", "src", "context", "hooks", "use-embed-config.ts");
  assert.ok(webEmbedCfgSrc.includes("deriveTrustedOAuthOrigins") && webEmbedCfgSrc.includes("trustedOAuthOrigins"));
  const webProviderSrc = read("ui-studio", "src", "context", "orren-provider.tsx");
  assert.ok(webProviderSrc.includes("trustedOAuthOrigins: env.trustedOAuthOrigins") && webProviderSrc.includes("setActiveArtifactId(null)"));
  const webCollectionSrc = read("ui-studio", "src", "components", "primitives", "orren-artifact-collection.tsx");
  assert.ok(webCollectionSrc.includes("setSelectedArtifactId(null)") && webCollectionSrc.includes("key={`${authIdentityKey}:${state.selectedArtifactId}`}"));
  const webLayoutSrc = read("ui-studio", "src", "components", "templates", "orren-artifact-layout.tsx");
  assert.ok(webLayoutSrc.includes("authIdentityKey") && webLayoutSrc.includes("key={`${authIdentityKey}:${mountedId}`}"));
  assert.ok(read("ui-studio", "src", "components", "primitives", "orren-message-list.tsx").includes("trustedOAuthOrigins"));
  const rnConfigSrc = read("ui-studio-react-native", "src", "context", "hooks", "use-native-config-and-limits.ts");
  assert.ok(rnConfigSrc.includes("deriveTrustedOAuthOrigins") && rnConfigSrc.includes("trustedOAuthOrigins"));
  assert.equal(rnConfigSrc.includes("client.getEmbedId()"), false);
  assert.equal(rnConfigSrc.includes("client.getApiBaseUrl()"), false);
  assert.ok(read("ui-studio-react-native", "src", "components", "primitives", "orren-message-item.tsx").includes("trustedOAuthOrigins"));
  assert.ok(read("ui-studio-react-native", "src", "components", "primitives", "orren-mcp-connect-card.tsx").includes("trustedOAuthOrigins"));
  assert.ok(read("ui-studio", "src", "components", "primitives", "parts", "message-item-tools.tsx").includes("orrenCtx?.trustedOAuthOrigins"));
  assert.ok(read("ui-studio", "src", "components", "primitives", "orren-mcp-connect-card.tsx").includes("trustedOAuthOrigins"));
});

function createSyncClientHookRuntime() {
  const states = [];
  const refs = [];
  const memos = [];
  const effects = [];
  let sIdx = 0;
  let rIdx = 0;
  let mIdx = 0;
  let eIdx = 0;
  const depsChanged = (a, b) =>
    !a || !b || a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));
  return {
    hooks: {
      useState(init) {
        const i = sIdx++;
        if (!(i in states)) {
          states[i] = typeof init === "function" ? init() : init;
        }
        return [
          states[i],
          (next) => {
            states[i] = typeof next === "function" ? next(states[i]) : next;
          },
        ];
      },
      useRef(init) {
        const i = rIdx++;
        if (!(i in refs)) refs[i] = { current: init };
        return refs[i];
      },
      useMemo(fn, deps) {
        const i = mIdx++;
        if (!(i in memos) || depsChanged(memos[i].deps, deps)) {
          memos[i] = { deps, value: fn() };
        }
        return memos[i].value;
      },
      useCallback(fn, deps) {
        return this.useMemo(() => fn, deps);
      },
      useEffect(fn, deps) {
        const i = eIdx++;
        const prev = effects[i];
        if (!prev || depsChanged(prev.deps, deps)) {
          effects[i] = { fn, deps, cleanup: prev?.cleanup, pending: true };
        }
      },
    },
    resetCursors() {
      sIdx = 0;
      rIdx = 0;
      mIdx = 0;
      eIdx = 0;
    },
    runEffects() {
      for (const rec of effects) {
        if (rec?.pending) {
          rec.pending = false;
          rec.cleanup?.();
          const next = rec.fn();
          rec.cleanup = typeof next === "function" ? next : undefined;
        }
      }
    },
  };
}

test("Web & RN config hooks recreate client synchronously on authIdentityKey switch before child useEffect runs", async () => {
  const { build } = await import("esbuild");
  const webRt = createSyncClientHookRuntime();
  const rnRt = createSyncClientHookRuntime();
  globalThis.__syncWebHooks = webRt.hooks;
  globalThis.__syncRnHooks = rnRt.hooks;

  const [webMod, rnMod] = await Promise.all([
    loadBundledTs(["ui-studio", "src", "context", "hooks", "use-embed-config.ts"], [
      makeReactHookStubPlugin("__syncWebHooks", true),
    ]),
    loadBundledTs(
      ["ui-studio-react-native", "src", "context", "hooks", "use-native-config-and-limits.ts"],
      [makeReactHookStubPlugin("__syncRnHooks", true)]
    ),
  ]);
  const { useEmbedConfig } = webMod;
  const { useNativeConfigAndLimits } = rnMod;

  const captured = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const hdrs = init?.headers ?? {};
    captured.push({
      url: String(url),
      auth: hdrs.Authorization || hdrs.authorization || "",
      org: hdrs["X-Organization-Id"] || "",
    });
    return new Response(JSON.stringify({ agents: [], allowed: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    // 1. Web: User A -> User B switch creates fresh client synchronously BEFORE parent useEffect
    webRt.resetCursors();
    const webA = useEmbedConfig(
      {
        mode: "live",
        gatewayUrl: "https://gw-a.example",
        organizationId: "org_a",
        userId: "user_a",
        authToken: "tok_user_a",
        children: null,
      },
      "id_user_a"
    );
    const clientA = webA.clientRef.current;
    webRt.runEffects();
    await new Promise((r) => setTimeout(r, 0));
    captured.length = 0;

    webRt.resetCursors();
    const webB = useEmbedConfig(
      {
        mode: "live",
        gatewayUrl: "https://gw-b.example",
        organizationId: "org_b",
        userId: "user_b",
        authToken: "tok_user_b",
        children: null,
      },
      "id_user_b"
    );
    const clientB = webB.clientRef.current;
    assert.notEqual(clientB, clientA, "Web client must be recreated synchronously on identity switch");
    // Simulate child useEffect firing BEFORE parent useEffect!
    await clientB.listAgents();
    assert.equal(captured.length, 1);
    assert.equal(captured[0].url, "https://gw-b.example/v1/agents");
    assert.equal(captured[0].auth, "Bearer tok_user_b");
    assert.equal(captured[0].org, "org_b");

    // 2. RN: User A -> User B switch creates fresh client synchronously BEFORE parent useEffect
    captured.length = 0;
    rnRt.resetCursors();
    const rnA = useNativeConfigAndLimits({
      clientOpts: {
        gatewayUrl: "https://gw-a.example",
        userId: "user_a",
        authToken: "rn_tok_a",
      },
      authIdentityKey: "rn_id_a",
      designPreview: false,
      selectedAgentId: null,
      setAgents: () => {},
      setSelectedAgentId: () => {},
      setError: () => {},
    });
    rnRt.runEffects();
    await new Promise((r) => setTimeout(r, 0));
    captured.length = 0;

    rnRt.resetCursors();
    const rnB = useNativeConfigAndLimits({
      clientOpts: {
        gatewayUrl: "https://gw-b.example",
        userId: "user_b",
        authToken: "rn_tok_b",
      },
      authIdentityKey: "rn_id_b",
      designPreview: false,
      selectedAgentId: null,
      setAgents: () => {},
      setSelectedAgentId: () => {},
      setError: () => {},
    });
    assert.notEqual(rnB.client, rnA.client, "RN client must be recreated synchronously on identity switch");
    // Simulate child useEffect firing BEFORE parent useEffect!
    await rnB.client.listAgents();
    assert.equal(captured.length, 1);
    assert.equal(captured[0].url, "https://gw-b.example/v1/agents");
    assert.equal(captured[0].auth, "Bearer rn_tok_b");
  } finally {
    globalThis.fetch = origFetch;
    delete globalThis.__syncWebHooks;
    delete globalThis.__syncRnHooks;
  }
});

test("Web & RN clients abort in-flight request if authEpoch changes while resolving token or baseUrl", async () => {
  const { OrrenRestClient } = await import(pathToFileURL(webDistEsm).href);
  const { OrrenNativeClient } = await loadRnClientMod();

  let releaseWeb;
  const webTokPromise = new Promise((r) => {
    releaseWeb = r;
  });
  let releaseRn;
  const rnTokPromise = new Promise((r) => {
    releaseRn = r;
  });

  const fetched = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    fetched.push({ url: String(url), headers: init?.headers ?? {} });
    return new Response(JSON.stringify({ agents: [] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  try {
    const webClient = new OrrenRestClient({
      gatewayUrl: "https://gw-a.example",
      organizationId: "org_a",
      getClientToken: async () => webTokPromise,
    });
    const pendingWeb = webClient.listAgents();
    webClient.updateOptions({
      gatewayUrl: "https://gw-b.example",
      organizationId: "org_b",
      authToken: "tok_b",
    });
    releaseWeb("tok_a");
    await assert.rejects(() => pendingWeb, (e) => e instanceof Error && e.name === "AbortError");
    assert.equal(fetched.length, 0, "Stale Web request must abort before fetch");

    const rnClient = new OrrenNativeClient({
      gatewayUrl: "https://gw-a.example",
      getClientToken: async () => rnTokPromise,
    });
    const pendingRn = rnClient.listAgents();
    rnClient.updateOptions({
      gatewayUrl: "https://gw-b.example",
      authToken: "rn_tok_b",
    });
    releaseRn("rn_tok_a");
    await assert.rejects(() => pendingRn, (e) => e instanceof Error && e.name === "AbortError");
    assert.equal(fetched.length, 0, "Stale RN request must abort before fetch");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("Web message-item-tools prefers reactive trustedOAuthOrigins and secondary panels guard async work with authIdentityKeyRef", async () => {
  const fs = await import("node:fs");

  // 1. Runtime check: buildVisibleToolNodes prefers orrenCtx.trustedOAuthOrigins over client.getTrustedOrigins()
  const { buildVisibleToolNodes } = await loadBundledTs(
    ["ui-studio", "src", "components", "primitives", "parts", "message-item-tools.tsx"],
    [
      {
        name: "stub-msg-tools",
        setup(b) {
          b.onResolve(
            { filter: /^(react|react\/jsx-runtime|lucide-react|\.\.\/orren-.*|\.\/message-item-subagent|\.\.\/\.\.\/\.\.\/context\/orren-provider)$/ },
            (args) => ({ path: args.path, namespace: "mt-stub" })
          );
          b.onLoad({ filter: /.*/, namespace: "mt-stub" }, () => ({
            contents: `export const Fragment="Fragment",jsx=(t,p)=>({type:t,props:p}),jsxs=(t,p)=>({type:t,props:p}),Waypoints=()=>null,OrrenToolCallCard="OrrenToolCallCard",OrrenToolCallGroup="OrrenToolCallGroup",OrrenMcpConnectCard="OrrenMcpConnectCard",OrrenToolApprovalCard="OrrenToolApprovalCard",OrrenUserQuestionCard="OrrenUserQuestionCard",OrrenFeedbackCard="OrrenFeedbackCard",OrrenGeneratedImageCard="OrrenGeneratedImageCard",OrrenArtifactCard="OrrenArtifactCard",OrrenDatabaseCard="OrrenDatabaseCard",OrrenSubagentTraceCard="OrrenSubagentTraceCard";export default {Fragment};`,
            loader: "js",
          }));
        },
      },
    ],
    { jsx: "automatic" }
  );
  const makeConnectTool = (url) => ({
    toolCallId: "tc_1",
    toolName: "connect_mcp_server",
    result: JSON.stringify({
      type: "orren_mcp_oauth_connect",
      mcpServerId: "srv_1",
      serverName: "Linear",
      connectUrl: url,
    }),
    done: true,
  });
  const baseParams = {
    behavior: { toolCallsDisplay: "detailed" },
    subagentDisplay: "hidden",
    shouldGroupTools: false,
    orrenCtx: {
      trustedOAuthOrigins: ["https://reactive-oauth.example"],
      client: { getTrustedOrigins: () => ["https://stale-client.example"] },
    },
  };
  const reactiveNodes = buildVisibleToolNodes({
    ...baseParams,
    allTools: [makeConnectTool("https://reactive-oauth.example/api/mcp-oauth/start?t=1")],
  });
  assert.equal(reactiveNodes[0]?.type, "OrrenMcpConnectCard");
  const staleNodes = buildVisibleToolNodes({
    ...baseParams,
    allTools: [makeConnectTool("https://stale-client.example/api/mcp-oauth/start?t=1")],
  });
  assert.notEqual(staleNodes[0]?.type, "OrrenMcpConnectCard");

  // 2. Secondary panels guard async reads and mutations via authIdentityKeyRef.current (zero dead closure checks)
  for (const rel of [
    ["ui-studio", "src", "components", "primitives", "orren-artifact-collection.tsx"],
    ["ui-studio", "src", "components", "primitives", "orren-databases.tsx"],
    ["ui-studio-react-native", "src", "components", "primitives", "orren-artifacts.tsx"],
  ]) {
    const src = fs.readFileSync(path.join(rootDir, ...rel), "utf8");
    assert.ok(src.includes("authIdentityKeyRef.current"), `Missing authIdentityKeyRef.current in ${rel.join("/")}`);
    assert.equal(
      /\bexpectedIdentity\s*!==\s*authIdentityKey\b(?!\s*\.\s*current)/.test(src),
      false,
      `Found dead closure identity comparison in ${rel.join("/")}`
    );
  }
});

function makeReactHookStubPlugin(globalKey, includeRn = false) {
  return {
    name: `hook-stub-${globalKey}`,
    setup(b) {
      b.onResolve({ filter: /^react$/ }, () => ({ path: "react", namespace: "rh" }));
      if (includeRn) {
        b.onResolve({ filter: /^react-native$/ }, () => ({ path: "rn", namespace: "rnm" }));
      }
      b.onLoad({ filter: /.*/, namespace: "rh" }, () => ({
        contents: `const h = globalThis.${globalKey}; export const useState = (...a) => h.useState(...a); export const useRef = (...a) => h.useRef(...a); export const useMemo = (...a) => h.useMemo(...a); export const useCallback = (...a) => h.useCallback(...a); export const useEffect = (...a) => h.useEffect(...a); export const createContext = () => ({ Provider: () => null }); export const useContext = () => null; export default {};`,
        loader: "js",
      }));
      if (includeRn) {
        b.onLoad({ filter: /.*/, namespace: "rnm" }, () => ({
          contents: `export const Platform = { OS: "ios", select: (o) => o.ios ?? o.default }; export const NativeModules = {}; export const Linking = { openURL: async () => {} }; export const useColorScheme = () => "light"; export default {};`,
          loader: "js",
        }));
      }
    },
  };
}

test("Superseded Web & RN clients invalidateAuth synchronously on swap, abort 401 retries, and never invoke new identity callbacks", async () => {
  const webRt = createSyncClientHookRuntime();
  const rnRt = createSyncClientHookRuntime();
  globalThis.__invWebHooks = webRt.hooks;
  globalThis.__invRnHooks = rnRt.hooks;
  const [{ useEmbedConfig }, { useNativeConfigAndLimits }] = await Promise.all([
    loadBundledTs(["ui-studio", "src", "context", "hooks", "use-embed-config.ts"], [makeReactHookStubPlugin("__invWebHooks", true)]),
    loadBundledTs(["ui-studio-react-native", "src", "context", "hooks", "use-native-config-and-limits.ts"], [makeReactHookStubPlugin("__invRnHooks", true)]),
  ]);
  let release401Web;
  let release401Rn;
  const userBTokenCalls = [];
  const userBTraceCalls = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const s = String(url);
    if (s.includes("gw-a.example/v1/sessions")) return new Promise((resolve) => { release401Web = () => resolve(new Response(JSON.stringify({ error: "expired" }), { status: 401 })); });
    if (s.includes("gw-rn-a.example/v1/sessions")) return new Promise((resolve) => { release401Rn = () => resolve(new Response(JSON.stringify({ error: "expired" }), { status: 401 })); });
    return new Response(JSON.stringify({ agents: [], allowed: true }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    webRt.resetCursors();
    const webA = useEmbedConfig({ mode: "live", gatewayUrl: "https://gw-a.example", userId: "user_a", getClientToken: async () => "tok_a", getTraceHeaders: () => ({ traceparent: "00-aaa" }), children: null }, "id_a");
    const clientA = webA.clientRef.current;
    const pendingWeb = clientA.listSessions();
    await new Promise((r) => setTimeout(r, 10));
    webRt.resetCursors();
    useEmbedConfig({ mode: "live", gatewayUrl: "https://gw-b.example", userId: "user_b", getClientToken: async () => { userBTokenCalls.push("web"); return "tok_b"; }, getTraceHeaders: () => { userBTraceCalls.push("web"); return { traceparent: "00-bbb" }; }, children: null }, "id_b");
    assert.equal(clientA.isAuthInvalidated(), true, "Superseded Web client must be invalidated synchronously");
    release401Web();
    await assert.rejects(() => pendingWeb, (e) => e instanceof Error && e.name === "AbortError");
    assert.deepEqual(userBTokenCalls, []);
    assert.deepEqual(userBTraceCalls, []);

    rnRt.resetCursors();
    const rnA = useNativeConfigAndLimits({ clientOpts: { gatewayUrl: "https://gw-rn-a.example", userId: "user_a", getClientToken: async () => "rn_tok_a", getTraceHeaders: () => ({ traceparent: "00-rn-a" }) }, authIdentityKey: "rn_id_a", designPreview: false, selectedAgentId: null, setAgents: () => {}, setSelectedAgentId: () => {}, setError: () => {} });
    const pendingRn = rnA.client.listSessions();
    await new Promise((r) => setTimeout(r, 10));
    rnRt.resetCursors();
    useNativeConfigAndLimits({ clientOpts: { gatewayUrl: "https://gw-rn-b.example", userId: "user_b", getClientToken: async () => { userBTokenCalls.push("rn"); return "rn_tok_b"; }, getTraceHeaders: () => { userBTraceCalls.push("rn"); return { traceparent: "00-rn-b" }; } }, authIdentityKey: "rn_id_b", designPreview: false, selectedAgentId: null, setAgents: () => {}, setSelectedAgentId: () => {}, setError: () => {} });
    assert.equal(rnA.client.isAuthInvalidated(), true, "Superseded RN client must be invalidated synchronously");
    release401Rn();
    await assert.rejects(() => pendingRn, (e) => e instanceof Error && e.name === "AbortError");
    assert.deepEqual(userBTokenCalls, []);
    assert.deepEqual(userBTraceCalls, []);
  } finally {
    globalThis.fetch = origFetch;
    delete globalThis.__invWebHooks;
    delete globalThis.__invRnHooks;
  }
});

test("OrrenArtifactPanel hooks discard unmount autosave when client.invalidateAuth() was called", async () => {
  const harness = await createArtifactHooksHarness();
  try {
    const { useArtifactPanelDocument } = harness.hooksMod;
    let invalidated = false;
    const editCalls = [];
    const fakeClient = {
      isAuthInvalidated: () => invalidated,
      invalidateAuth: () => { invalidated = true; },
      getArtifact: async (id) => ({ artifact: { _id: id, type: "page", title: "Doc", markdown: "initial", revision: 1, effectiveRole: "owner", comments: [], tags: [] } }),
      editArtifactPage: async (id, payload) => { editCalls.push({ id, payload }); return { ok: true, revision: 2, markdown: payload.content }; },
    };
    const renderDoc = () => {
      harness.resetCursors();
      const doc = useArtifactPanelDocument({ artifactId: "art_sync_swap", authIdentityKey: "identity_user_a", client: fakeClient });
      harness.runEffects();
      return doc;
    };
    renderDoc();
    await new Promise((r) => setTimeout(r, 10));
    const loaded = renderDoc();
    loaded.handleMarkdownChange("unsaved secret draft");
    fakeClient.invalidateAuth();
    harness.unmountAll();
    assert.equal(editCalls.length, 0, "Unmounting after client.invalidateAuth() must discard queued autosaves without flushing");
  } finally {
    delete globalThis.__artHooks;
  }
});

test("Web & RN message queue hooks guard async actions with sessionEpoch, authIdentityKey, and client invalidation", async () => {
  const webRt = createSyncClientHookRuntime();
  const rnRt = createSyncClientHookRuntime();
  globalThis.__qWebHooks = webRt.hooks;
  globalThis.__qRnHooks = rnRt.hooks;
  const [{ useMessageQueue }, { useNativeQueue }] = await Promise.all([
    loadBundledTs(["ui-studio", "src", "context", "hooks", "use-message-queue.ts"], [makeReactHookStubPlugin("__qWebHooks")]),
    loadBundledTs(["ui-studio-react-native", "src", "context", "hooks", "use-native-queue.ts"], [makeReactHookStubPlugin("__qRnHooks")]),
  ]);
  try {
    let releaseCtx;
    const webEnqueueCalls = [];
    const webQueueWrites = [];
    const webAttachCalls = [];
    const webSessionEpoch = { current: 1 };
    const webClientA = {
      isAuthInvalidated: () => false,
      enqueueMessage: async (sid, body) => { webEnqueueCalls.push({ sid, body }); return { queue: { paused: false, pauseReason: null, items: [] }, dispatchedRunId: "run_1" }; },
    };
    const webParams = {
      mode: "live", readOnly: false, persistentMode: false, authIdentityKey: "id_a", sessionEpoch: webSessionEpoch,
      config: { behavior: {} }, hasLiveCredentials: true, activeSessionId: "sess_a", effectiveSelectedAgentId: "ag_1",
      isRunning: false, pendingAttachments: [], messageQueue: { paused: false, pauseReason: null, items: [] },
      editingQueuedMessage: null, previewQueueMap: {}, previewQueueMapRef: { current: {} }, pausedByEditRef: { current: false },
      clientRef: { current: webClientA }, persistentPayloadRef: { current: null },
      setActiveSessionId: () => {}, setPendingAttachments: () => {}, setPreviewQueueMap: () => {},
      setMessageQueue: (q) => webQueueWrites.push(q), setEditingQueuedMessage: () => {}, setSteps: () => {},
      setError: () => {}, createNewSession: async () => null, loadSessionSteps: async () => {},
      attachToRunStream: async (sid, rid) => webAttachCalls.push({ sid, rid }),
      resolveOutgoingContexts: () => new Promise((r) => { releaseCtx = () => r({ clientContext: { k: "v" } }); }),
      runPreviewSimulation: () => {},
    };
    webRt.resetCursors();
    const webApi = useMessageQueue(webParams);
    const pendingWebEnq = webApi.enqueueMessage("hello from user A");
    await new Promise((r) => setTimeout(r, 5));
    webSessionEpoch.current += 1;
    releaseCtx();
    await pendingWebEnq;
    assert.equal(webEnqueueCalls.length, 0, "Stale Web enqueueMessage must not hit network after epoch bump");
    assert.equal(webQueueWrites.length, 0);
    assert.equal(webAttachCalls.length, 0);

    let releaseRnEnq;
    const rnQueueWrites = [];
    const rnAttachCalls = [];
    const rnErrors = [];
    const rnSessionEpoch = { current: 5 };
    const rnClient = {
      isAuthInvalidated: () => false,
      enqueueMessage: () => new Promise((r) => { releaseRnEnq = () => r({ queue: { paused: false, pauseReason: null, items: [{ _id: "stale_rn_q" }] }, dispatchedRunId: "run_rn_stale" }); }),
    };
    rnRt.resetCursors();
    const rnApi = useNativeQueue({
      client: rnClient, authIdentityKey: "rn_id_a", sessionEpochRef: rnSessionEpoch, activeSessionId: "rn_sess_a",
      queue: { paused: false, pauseReason: null, items: [] }, setQueue: (q) => rnQueueWrites.push(q),
      setEditingQueuedItem: () => {}, sendMessage: async () => {},
      attachToRunStream: async (sid, rid) => rnAttachCalls.push({ sid, rid }),
      resolveClientContext: async () => undefined, reportError: (e) => rnErrors.push(e),
    });
    const pendingRnEnq = rnApi.enqueueMessage("hello RN");
    await new Promise((r) => setTimeout(r, 5));
    rnSessionEpoch.current += 1;
    releaseRnEnq();
    await pendingRnEnq;
    assert.equal(rnQueueWrites.length, 0, "Stale RN enqueueMessage must not overwrite queue state");
    assert.equal(rnAttachCalls.length, 0, "Stale RN enqueueMessage must not attach run stream");
    assert.equal(rnErrors.length, 0);
  } finally {
    delete globalThis.__qWebHooks;
    delete globalThis.__qRnHooks;
  }
});

test("Provider and collection selections derive null synchronously during render on authIdentityKey switch", async () => {
  const fs = await import("node:fs");
  const webProviderSrc = fs.readFileSync(
    path.join(rootDir, "ui-studio", "src", "context", "orren-provider.tsx"),
    "utf8"
  );
  assert.ok(webProviderSrc.includes("artifactSelection.authIdentityKey === authIdentityKey"));
  assert.ok(webProviderSrc.includes("databaseSelection.authIdentityKey === authIdentityKey"));

  const webLayoutSrc = fs.readFileSync(
    path.join(rootDir, "ui-studio", "src", "components", "templates", "orren-artifact-layout.tsx"),
    "utf8"
  );
  assert.ok(
    webLayoutSrc.includes("key={`${authIdentityKey}:${dbId}`}") ||
      webLayoutSrc.includes("key={`${authIdentityKey}:${mountedDbId}`}")
  );

  const webArtColSrc = fs.readFileSync(
    path.join(rootDir, "ui-studio", "src", "components", "primitives", "orren-artifact-collection.tsx"),
    "utf8"
  );
  assert.ok(webArtColSrc.includes("selectedArtifactState.authIdentityKey === authIdentityKey"));

  const webDbSrc = fs.readFileSync(
    path.join(rootDir, "ui-studio", "src", "components", "primitives", "orren-databases.tsx"),
    "utf8"
  );
  assert.ok(webDbSrc.includes("selectedState.authIdentityKey === authIdentityKey"));
  assert.ok(webDbSrc.includes("key={`${authIdentityKey}:${selectedId}`}"));

  const rnArtSrc = fs.readFileSync(
    path.join(rootDir, "ui-studio-react-native", "src", "components", "primitives", "orren-artifacts.tsx"),
    "utf8"
  );
  assert.ok(rnArtSrc.includes("selectedState.authIdentityKey === authIdentityKey"));
  assert.ok(rnArtSrc.includes("key={`${authIdentityKey}:${selectedId}`}"));
});

test("Web useSessionStream sends first message on newly auto-created session and guards controls across switches", async () => {
  const rt = createSyncClientHookRuntime();
  globalThis.__streamWebHooks = rt.hooks;
  const { useSessionStream } = await loadBundledTs(
    ["ui-studio", "src", "context", "hooks", "use-session-stream.ts"],
    [makeReactHookStubPlugin("__streamWebHooks")]
  );
  try {
    const sent = [];
    const steered = [];
    const errors = [];
    const sessionEpoch = { current: 1 };
    let releaseCtx;
    const client = {
      isAuthInvalidated: () => false,
      sendMessageStream: async (sid, payload) => { sent.push({ sid, payload }); },
      steerSession: async (sid, text) => { steered.push({ sid, text }); },
    };
    const makeParams = (overrides = {}) => ({
      mode: "live", readOnly: false, persistentMode: false, authIdentityKey: "id_a",
      config: { behavior: {} }, hasLiveCredentials: true, activeSessionId: null,
      activeSessionDoc: null, effectiveSelectedAgentId: "ag_1", stepsLength: 0,
      isRunning: false, pendingAttachments: [], pendingQuestionsCount: 0,
      messageQueue: { paused: false, pauseReason: null, items: [] }, midRunDefaultOverride: null,
      clientRef: { current: client }, persistentPayloadRef: { current: null },
      activeArtifactIdRef: { current: null }, activeDatabaseIdRef: { current: null },
      activeTableIdRef: { current: null }, abortRef: { current: null }, sessionEpoch,
      pendingNextRunIdRef: { current: null }, loadSessionStepsRef: { current: async () => {} },
      refreshSessionsRef: { current: async () => {} }, setActiveSessionId: () => {},
      setActiveSessionDoc: () => {}, setIsRunning: () => {}, setIsCompacting: () => {},
      setStreamingThinking: () => {}, setStreamingText: () => {}, setLiveTools: () => {},
      setSteps: () => {}, setPendingAttachments: () => {}, setPendingApprovals: () => {},
      setPendingQuestions: () => {}, setMessageQueue: () => {}, setError: (e) => { if (e) errors.push(e); },
      setPreviewStepsMap: () => {}, resetStreamingState: () => { sessionEpoch.current += 1; },
      resolveOutgoingContexts: async () => ({}), emitLimitEvent: () => {},
      refreshEndUserStatus: async () => null,
      createNewSessionRef: { current: async () => { sessionEpoch.current += 1; return { _id: "sess_auto_1" }; } },
      enqueueMessageRef: { current: null }, updatePreviewQueueRef: { current: null },
      runPreviewSimulationRef: { current: null },
      ...overrides,
    });
    rt.resetCursors();
    const api = useSessionStream(makeParams());
    await api.sendMessage("first prompt on blank session");
    assert.equal(sent.length, 1, "First message must not be dropped when auto-creating a session");
    assert.equal(sent[0].sid, "sess_auto_1");
    assert.equal(sent[0].payload.content, "first prompt on blank session");

    rt.resetCursors();
    const apiActive = useSessionStream(makeParams({
      activeSessionId: "sess_auto_1",
      resolveOutgoingContexts: () => new Promise((r) => { releaseCtx = () => r({}); }),
    }));
    const pendingSteer = apiActive.steer("redirect mid-run");
    await new Promise((r) => setTimeout(r, 5));
    sessionEpoch.current += 1;
    releaseCtx();
    await pendingSteer;
    assert.equal(steered.length, 0, "Stale steer must bail after sessionEpoch change");
    assert.equal(errors.length, 0);
  } finally {
    delete globalThis.__streamWebHooks;
  }
});

test("Web & RN clients abort uploadFile, remote config, and mobile attestation flows when invalidated mid-flight", async () => {
  const { OrrenRestClient } = await import(pathToFileURL(webDistEsm).href);
  const { OrrenNativeClient } = await loadRnClientMod();
  const origFetch = globalThis.fetch;
  let webCompleteCalls = 0;
  let rnCompleteCalls = 0;
  let releaseWebBlob;
  let releaseRnBlob;
  let releaseCfg;
  let releaseTok401;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith("/files/upload-url")) {
      return new Response(JSON.stringify({ uploadUrl: "https://storage.example/upload", uploadToken: "ut_1" }), { status: 200 });
    }
    if (u === "https://storage.example/upload") {
      return new Promise((r) => {
        const fin = () => r(new Response(JSON.stringify({ storageId: "st_1" }), { status: 200 }));
        if (!releaseWebBlob) releaseWebBlob = fin;
        else releaseRnBlob = fin;
      });
    }
    if (u.startsWith("file://")) return new Response(new Blob(["abc"]), { status: 200 });
    if (u.includes("/files/complete")) {
      if (u.includes("gw-web")) webCompleteCalls += 1;
      else rnCompleteCalls += 1;
      return new Response(JSON.stringify({ file: { _id: "f_1" } }), { status: 200 });
    }
    if (u.includes("/embed/configs/")) {
      return new Promise((r) => { releaseCfg = () => r(new Response(JSON.stringify({ config: {} }), { status: 200 })); });
    }
    if (u.endsWith("/challenge")) return new Response(JSON.stringify({ challenge: "c_1" }), { status: 200 });
    if (u.endsWith("/token")) {
      return new Promise((r) => {
        releaseTok401 = () => r(new Response(JSON.stringify({ code: "MOBILE_DEVICE_UNKNOWN", error: "unknown" }), { status: 401 }));
      });
    }
    return new Response("{}", { status: 200 });
  };
  try {
    const webClient = new OrrenRestClient({ gatewayUrl: "https://gw-web.example", authToken: "tok_w" });
    const webUp = webClient.uploadFile("s1", new File(["hi"], "a.txt", { type: "text/plain" }));
    await new Promise((r) => setTimeout(r, 10));
    webClient.invalidateAuth();
    releaseWebBlob();
    await assert.rejects(() => webUp, (e) => e instanceof Error && e.name === "AbortError");
    assert.equal(webCompleteCalls, 0);

    const rnClient = new OrrenNativeClient({ gatewayUrl: "https://gw-rn.example", authToken: "tok_r", embedId: "emb_1" });
    const rnUp = rnClient.uploadFile("s1", { uri: "file:///a.txt", name: "a.txt", type: "text/plain", size: 3 });
    await new Promise((r) => setTimeout(r, 10));
    rnClient.invalidateAuth();
    releaseRnBlob();
    await assert.rejects(() => rnUp, (e) => e instanceof Error && e.name === "AbortError");
    assert.equal(rnCompleteCalls, 0);

    const cfgClient = new OrrenNativeClient({ gatewayUrl: "https://gw-rn.example", embedId: "emb_cfg" });
    const pendingCfg = cfgClient.fetchRemoteEmbedConfig(true);
    await new Promise((r) => setTimeout(r, 10));
    cfgClient.invalidateAuth();
    releaseCfg();
    await assert.rejects(() => pendingCfg, (e) => e instanceof Error && e.name === "AbortError");

    const removedKeys = [];
    const attClient = new OrrenNativeClient({
      gatewayUrl: "https://gw-rn.example", mobileEmbedId: "emb_mob",
      storage: {
        getItem: async (k) => (k === "orren_attested_ok_emb_mob" ? "k_1" : null),
        setItem: async () => {},
        removeItem: async (k) => { removedKeys.push(k); },
      },
      attestationProvider: {
        platform: "ios",
        ensureDeviceKey: async () => ({ keyId: "k_1", jkt: "jkt_1" }),
        attest: async () => ({}),
        signChallenge: async () => "sig_1",
        createPoPHeader: async () => "pop",
        resetDeviceKey: async () => { removedKeys.push("reset_hw"); },
      },
    });
    const pendingTok = attClient.resolveAccessToken(true);
    await new Promise((r) => setTimeout(r, 10));
    attClient.invalidateAuth();
    releaseTok401();
    await assert.rejects(() => pendingTok, (e) => e instanceof Error && e.name === "AbortError");
    assert.deepEqual(removedKeys, [], "Invalidated mobile token refresh must not wipe device keys on 401");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("Web secondary hooks and RN session/stream/interaction hooks bail cleanly across auth and session switches", async () => {
  const webRt = createSyncClientHookRuntime();
  const rnRt = createSyncClientHookRuntime();
  globalThis.__gWebHooks = webRt.hooks;
  globalThis.__gRnHooks = rnRt.hooks;
  const [{ usePersistentWorkspace }, { useNativeSessions }, { useNativeStream }, { useNativeInteractions }] =
    await Promise.all([
      loadBundledTs(["ui-studio", "src", "context", "hooks", "use-persistent-workspace.ts"], [makeReactHookStubPlugin("__gWebHooks")]),
      loadBundledTs(["ui-studio-react-native", "src", "context", "hooks", "use-native-sessions.ts"], [makeReactHookStubPlugin("__gRnHooks", true)]),
      loadBundledTs(["ui-studio-react-native", "src", "context", "hooks", "use-native-stream.ts"], [makeReactHookStubPlugin("__gRnHooks", true)]),
      loadBundledTs(["ui-studio-react-native", "src", "context", "hooks", "use-native-interactions.ts"], [makeReactHookStubPlugin("__gRnHooks", true)]),
    ]);
  try {
    let releaseWake;
    let wakeRefreshes = 0;
    let webErrors = 0;
    const webEpoch = { current: 1 };
    const webClient = {
      isAuthInvalidated: () => false,
      wakePersistentComputer: () => new Promise((r) => { releaseWake = r; }),
      listPersistentAgents: async () => { wakeRefreshes += 1; return { started: [], available: [], allowedEnvironments: ["production"], canSwitchEnvironment: false, computer: { provisioned: false, computerId: null, sandboxId: null, sandboxStatus: "none", pauseAt: null, lastActiveAt: null, provisionCount: 0, displays: [] } }; },
    };
    webRt.resetCursors();
    const persist = usePersistentWorkspace({
      mode: "live", persistentMode: true, hasLiveCredentials: true, authIdentityKey: "id_a",
      sessionEpoch: webEpoch, persistentPayloadRef: { current: null }, clientRef: { current: webClient },
      sessions: [], activeSessionId: "s1", effectiveSelectedAgentId: "ag_1",
      setSelectedAgentId: () => {}, setError: (e) => { if (e) webErrors += 1; },
      selectSession: async () => {}, refreshActiveSession: async () => {},
    });
    const pendingWake = persist.wakeComputer();
    await new Promise((r) => setTimeout(r, 5));
    webEpoch.current += 1;
    releaseWake();
    await pendingWake;
    assert.equal(wakeRefreshes, 0);
    assert.equal(webErrors, 0);

    let rnErrors = 0;
    let rnDetailLoads = 0;
    let rnSteerCalls = 0;
    let rnSessionsWrites = 0;
    let releaseArchive;
    let releaseCtx;
    let releaseApproval;
    const rnEpoch = { current: 3 };
    const rnClient = {
      isAuthInvalidated: () => false,
      getApiBaseUrl: () => "",
      archiveSession: () => new Promise((r) => { releaseArchive = r; }),
      steerSession: async () => { rnSteerCalls += 1; },
      resolveToolApproval: () => new Promise((r) => { releaseApproval = r; }),
      listSessions: async () => [],
      getSession: async () => { rnDetailLoads += 1; return { session: { _id: "s1" }, steps: [] }; },
    };
    rnRt.resetCursors();
    const rnSess = useNativeSessions({
      client: rnClient, authIdentityKey: "rn_a", config: { layout: {} }, designPreview: false,
      isStreaming: false, selectedAgentId: null, activeSessionId: "s1",
      streamAbortRef: { current: null }, sessionEpochRef: rnEpoch,
      setAgents: () => {}, setSelectedAgentId: () => {}, setActiveSessionId: () => {},
      setSteps: () => {}, setIsStreaming: () => {}, setError: () => {},
      setPendingApprovals: () => {}, setPendingQuestions: () => {},
      setQueue: () => {}, setEditingQueuedItem: () => {},
      reportError: () => { rnErrors += 1; },
    });
    const pendingArch = rnSess.archiveSession("s1");
    await new Promise((r) => setTimeout(r, 5));
    rnEpoch.current += 1;
    releaseArchive();
    await pendingArch;
    assert.equal(rnDetailLoads, 0);

    const rnStreamRt = createSyncClientHookRuntime();
    globalThis.__gRnHooks = rnStreamRt.hooks;
    const rnStream = useNativeStream({
      client: rnClient, authIdentityKey: "rn_a", config: { behavior: {} }, readOnly: false,
      designPreview: false, agents: [], selectedAgentId: null, activeSessionId: "s1",
      stepsLength: 0, streamAbortRef: { current: null }, sessionEpochRef: rnEpoch,
      getTurnContext: () => new Promise((r) => { releaseCtx = () => r({}); }),
      setActiveSessionId: () => {}, setSessions: () => { rnSessionsWrites += 1; },
      setSteps: () => {}, setIsStreaming: () => {}, setError: () => {},
      setPendingApprovals: () => {}, setPendingQuestions: () => {}, setQueue: () => {},
      loadSessionDetail: async () => { rnDetailLoads += 1; }, refreshSessions: async () => {},
      reportError: () => { rnErrors += 1; },
    });
    const pendingSteer = rnStream.steerRun("steer rn");
    await new Promise((r) => setTimeout(r, 5));
    rnEpoch.current += 1;
    releaseCtx();
    await pendingSteer;
    assert.equal(rnSteerCalls, 0);

    const rnIntRt = createSyncClientHookRuntime();
    globalThis.__gRnHooks = rnIntRt.hooks;
    const rnInt = useNativeInteractions({
      client: rnClient, activeSessionId: "s1", authIdentityKey: "rn_a", sessionEpochRef: rnEpoch,
      designPreview: false, setPendingApprovals: () => {}, setPendingQuestions: () => {},
      loadSessionDetail: async () => { rnDetailLoads += 1; },
      reportError: () => { rnErrors += 1; },
    });
    const pendingApp = rnInt.resolveToolApproval("app_1", "approve");
    await new Promise((r) => setTimeout(r, 5));
    rnEpoch.current += 1;
    releaseApproval();
    await pendingApp;
    assert.equal(rnDetailLoads, 0);
    assert.equal(rnSessionsWrites, 0);
    assert.equal(rnErrors, 0);
  } finally {
    delete globalThis.__gWebHooks;
    delete globalThis.__gRnHooks;
  }
});

test("Scoped panel setters, file/step client-capture guards, and persistent open epoch checks", async () => {
  const mkRt = (k) => { const rt = createSyncClientHookRuntime(); globalThis[k] = rt.hooks; return rt; };
  const panelRt = mkRt("__pPanelHooks");
  const memRt = mkRt("__pMemHooks");
  const lifeRt = mkRt("__pLifeHooks");
  const streamRt = mkRt("__pStreamHooks");
  const queueRt = mkRt("__pQueueHooks");
  const stubProviderDeps = {
    name: "stub-provider-deps",
    setup(b) {
      b.onResolve({ filter: /^(react|react\/jsx-runtime|lucide-react|clsx|tailwind-merge)$/ }, (a) => ({ path: a.path, namespace: "sp" }));
      b.onResolve({ filter: /components\/primitives\/orren-(limit-banner|image-gallery)$/ }, (a) => ({ path: a.path, namespace: "sp" }));
      b.onLoad({ filter: /.*/, namespace: "sp" }, () => ({
        contents: `const h = globalThis.__pPanelHooks; export const useState=(...a)=>h.useState(...a), useRef=(...a)=>h.useRef(...a), useMemo=(...a)=>h.useMemo(...a), useCallback=(...a)=>h.useCallback(...a), useEffect=(...a)=>h.useEffect(...a), createContext=()=>({Provider:()=>null}), useContext=()=>null, jsx=()=>null, jsxs=()=>null, Fragment=()=>null, OrrenLimitBanner=()=>null, OrrenImageGallery=()=>null, clsx=(...a)=>a.filter(Boolean).join(" "), twMerge=(s)=>s; export default {};`,
        loader: "js",
      }));
    },
  };
  const [{ useScopedProviderPanels }, { useMemoryAndFiles }, { useSessionsLifecycle }, { useSessionStream }, { useMessageQueue }] = await Promise.all([
    loadBundledTs(["ui-studio", "src", "context", "orren-provider.tsx"], [stubProviderDeps], { jsx: "automatic" }),
    loadBundledTs(["ui-studio", "src", "context", "hooks", "use-memory-and-files.ts"], [makeReactHookStubPlugin("__pMemHooks")]),
    loadBundledTs(["ui-studio", "src", "context", "hooks", "use-sessions-lifecycle.ts"], [makeReactHookStubPlugin("__pLifeHooks")]),
    loadBundledTs(["ui-studio", "src", "context", "hooks", "use-session-stream.ts"], [makeReactHookStubPlugin("__pStreamHooks")]),
    loadBundledTs(["ui-studio", "src", "context", "hooks", "use-message-queue.ts"], [makeReactHookStubPlugin("__pQueueHooks")]),
  ]);
  try {
    // 1. Scoped panel setters update active IDs and isolate across authIdentityKey switches
    const rawArt = { activeArtifactId: null, setActiveArtifactId: () => {}, activeArtifactIdRef: { current: null }, artifactOpenSignal: 0, artifactRefreshSignal: 0, setArtifactRefreshSignal: () => {}, openArtifact: () => {}, closeArtifact: () => {} };
    const rawDb = { activeDatabaseId: null, setActiveDatabaseId: () => {}, activeTableId: null, setActiveTableId: () => {}, activeDatabaseIdRef: { current: null }, activeTableIdRef: { current: null }, databaseOpenSignal: 0, databaseRefreshSignal: 0, setDatabaseRefreshSignal: () => {}, openDatabase: () => {}, closeDatabase: () => {} };
    const renderPanels = (id) => { panelRt.resetCursors(); const r = useScopedProviderPanels(id, null, rawArt, rawDb); panelRt.runEffects(); return r; };
    let p = renderPanels("id_a");
    p.artifacts.setActiveArtifactId((c) => c ?? "art_sse_1");
    p.databases.setActiveDatabaseId((c) => c ?? "db_sse_1");
    p.databases.setActiveTableId((c) => c ?? "tbl_sse_1");
    p = renderPanels("id_a");
    assert.equal(p.artifacts.activeArtifactId, "art_sse_1");
    assert.equal(p.databases.activeDatabaseId, "db_sse_1");
    assert.equal(p.databases.activeTableId, "tbl_sse_1");
    p = renderPanels("id_b");
    assert.equal(p.artifacts.activeArtifactId, null);
    assert.equal(p.databases.activeDatabaseId, null);
    assert.equal(p.databases.activeTableId, null);

    // 2. uploadAttachment / deleteSessionFile / loadSessionSteps use captured client & abort on switch
    let releaseOpen, releaseDel, releaseGet;
    const clientBUploads = [];
    const clientBRuns = [];
    const memErrors = [];
    const clientA = {
      isAuthInvalidated: () => false,
      openPersistentAgent: () => new Promise((r) => { releaseOpen = () => r({ session: { _id: "sess_p1" } }); }),
      uploadFile: async () => ({ _id: "f_a", filename: "a.txt", mimeType: "text/plain", sizeBytes: 1, status: "ready" }),
      deleteFile: () => new Promise((_, rej) => { releaseDel = () => rej(new Error("boom A")); }),
      getSession: () => new Promise((r) => { releaseGet = () => r({ session: { _id: "s1", status: "running" }, steps: [] }); }),
      listRuns: async () => ({ runs: [] }),
    };
    const clientB = {
      isAuthInvalidated: () => false,
      uploadFile: async () => { clientBUploads.push(1); return { _id: "f_b" }; },
      listRuns: async () => { clientBRuns.push(1); return { runs: [] }; },
    };
    const memClientRef = { current: clientA };
    const memEpoch = { current: 1 };
    const renderMem = (id, sid) => {
      memRt.resetCursors();
      return useMemoryAndFiles({
        mode: "live", readOnly: false, persistentMode: true, authIdentityKey: id,
        config: { behavior: { allowFileUploads: true } }, hasLiveCredentials: true, activeSessionId: sid,
        effectiveSelectedAgentId: "ag_1", resolvedAgentName: "A", clientRef: memClientRef, sessionEpoch: memEpoch,
        persistentPayloadRef: { current: { started: [], available: [] } }, pendingAttachments: [], setPendingAttachments: () => {},
        sessionFiles: [], setSessionFiles: () => {}, setActiveSessionId: () => {},
        setError: (e) => { if (e) memErrors.push(e); }, createNewSession: async () => null,
      });
    };
    const memA = renderMem("id_a", null);
    const upPend = memA.uploadAttachment(new File(["x"], "x.txt", { type: "text/plain" }));
    await new Promise((r) => setTimeout(r, 5));
    memClientRef.current = clientB;
    renderMem("id_b", null);
    releaseOpen();
    await upPend;
    assert.equal(clientBUploads.length, 0, "uploadAttachment must never re-read swapped clientRef after await");

    memClientRef.current = clientA;
    const memDel = renderMem("id_a", "s1");
    const delPend = memDel.deleteSessionFile("f_1");
    await new Promise((r) => setTimeout(r, 5));
    memEpoch.current += 1;
    releaseDel();
    await delPend;
    assert.equal(memErrors.length, 0, "Stale deleteSessionFile error must not surface after epoch change");

    const lifeClientRef = { current: clientA };
    const lifeEpoch = { current: 1 };
    const lifeSteps = [];
    const renderLife = (id) => {
      lifeRt.resetCursors();
      return useSessionsLifecycle({
        mode: "live", readOnly: false, persistentMode: false, config: { layout: {} }, hasLiveCredentials: true,
        authIdentityKey: id, liveSessionsHasMore: false, liveSessionsLoadingMore: false, agents: [],
        effectiveSelectedAgentId: null, activeSessionId: "s1", isRunning: false, previewStepsMap: {},
        clientRef: lifeClientRef, sessionEpoch: lifeEpoch, sessionContextRef: { current: null },
        previewQueueMapRef: { current: {} }, loadSessionStepsRef: { current: null }, refreshSessionsRef: { current: null },
        setSelectedAgentId: () => {}, setActiveSessionId: () => {}, setActiveSessionDoc: () => {}, setActiveAgentVersion: () => {},
        setSessions: () => {}, setSteps: (s) => lifeSteps.push(s), setPreviewStepsMap: () => {}, setStepsLoading: () => {},
        setPendingApprovals: () => {}, setPendingQuestions: () => {}, setSessionFeedbackList: () => {},
        setPendingAttachments: () => {}, setSessionFiles: () => {}, setPreviewQueueMap: () => {}, setMessageQueue: () => {},
        setError: () => {}, gatewaySessions: [], resetStreamingState: () => { lifeEpoch.current += 1; },
        attachToRunStream: async () => {}, refreshSessionFilesFor: async () => {}, resolveOutgoingContexts: async () => ({}),
        runPreviewSimulation: () => {},
      });
    };
    const lifeA = renderLife("id_a");
    const stepPend = lifeA.loadSessionSteps("s1", true);
    await new Promise((r) => setTimeout(r, 5));
    lifeClientRef.current = clientB;
    renderLife("id_b");
    releaseGet();
    await stepPend;
    assert.equal(clientBRuns.length, 0, "loadSessionSteps must never use swapped clientRef or mutate after identity switch");

    // 3. Persistent openPersistentAgent checks sessionEpoch even when !hadActiveSession
    let releaseStreamOpen, releaseQueueOpen;
    const sentStreams = [];
    const enqueued = [];
    const pEpoch = { current: 1 };
    const pClient = {
      isAuthInvalidated: () => false,
      openPersistentAgent: (ag) => new Promise((r) => {
        if (ag === "ag_s") releaseStreamOpen = () => r({ session: { _id: "sp_1" } });
        else releaseQueueOpen = () => r({ session: { _id: "qp_1" } });
      }),
      sendMessageStream: async (sid) => { sentStreams.push(sid); },
      enqueueMessage: async (sid) => { enqueued.push(sid); return { queue: { paused: false, pauseReason: null, items: [] } }; },
    };
    streamRt.resetCursors();
    const sApi = useSessionStream({
      mode: "live", readOnly: false, persistentMode: true, authIdentityKey: "id_a", config: { behavior: {} },
      hasLiveCredentials: true, activeSessionId: null, activeSessionDoc: null, effectiveSelectedAgentId: "ag_s",
      stepsLength: 0, isRunning: false, pendingAttachments: [], pendingQuestionsCount: 0,
      messageQueue: { paused: false, pauseReason: null, items: [] }, midRunDefaultOverride: null,
      clientRef: { current: pClient }, persistentPayloadRef: { current: { started: [], available: [] } },
      activeArtifactIdRef: { current: null }, activeDatabaseIdRef: { current: null }, activeTableIdRef: { current: null },
      abortRef: { current: null }, sessionEpoch: pEpoch, pendingNextRunIdRef: { current: null },
      loadSessionStepsRef: { current: async () => {} }, refreshSessionsRef: { current: async () => {} },
      setActiveSessionId: () => {}, setActiveSessionDoc: () => {}, setIsRunning: () => {}, setIsCompacting: () => {},
      setStreamingThinking: () => {}, setStreamingText: () => {}, setLiveTools: () => {}, setSteps: () => {},
      setPendingAttachments: () => {}, setPendingApprovals: () => {}, setPendingQuestions: () => {},
      setMessageQueue: () => {}, setError: () => {}, setPreviewStepsMap: () => {}, resetStreamingState: () => {},
      resolveOutgoingContexts: async () => ({}), emitLimitEvent: () => {}, refreshEndUserStatus: async () => null,
      createNewSessionRef: { current: async () => null }, enqueueMessageRef: { current: null },
      updatePreviewQueueRef: { current: null }, runPreviewSimulationRef: { current: null },
    });
    const sendPend = sApi.sendMessage("stale persistent send");
    await new Promise((r) => setTimeout(r, 5));
    pEpoch.current += 1;
    releaseStreamOpen();
    await sendPend;
    assert.equal(sentStreams.length, 0, "Persistent sendMessage must abort on sessionEpoch bump even when !hadActiveSession");

    queueRt.resetCursors();
    const qApi = useMessageQueue({
      mode: "live", readOnly: false, persistentMode: true, authIdentityKey: "id_a", sessionEpoch: pEpoch,
      config: { behavior: {} }, hasLiveCredentials: true, activeSessionId: null, effectiveSelectedAgentId: "ag_q",
      isRunning: false, pendingAttachments: [], messageQueue: { paused: false, pauseReason: null, items: [] },
      editingQueuedMessage: null, previewQueueMap: {}, previewQueueMapRef: { current: {} }, pausedByEditRef: { current: false },
      clientRef: { current: pClient }, persistentPayloadRef: { current: { started: [], available: [] } },
      setActiveSessionId: () => {}, setPendingAttachments: () => {}, setPreviewQueueMap: () => {},
      setMessageQueue: () => {}, setEditingQueuedMessage: () => {}, setSteps: () => {}, setError: () => {},
      createNewSession: async () => null, loadSessionSteps: async () => {}, attachToRunStream: async () => {},
      resolveOutgoingContexts: async () => ({}), runPreviewSimulation: () => {},
    });
    const qPend = qApi.enqueueMessage("stale persistent queue");
    await new Promise((r) => setTimeout(r, 5));
    pEpoch.current += 1;
    releaseQueueOpen();
    await qPend;
    assert.equal(enqueued.length, 0, "Persistent enqueueMessage must abort on sessionEpoch bump even when !hadActiveSession");
  } finally {
    for (const k of ["__pPanelHooks", "__pMemHooks", "__pLifeHooks", "__pStreamHooks", "__pQueueHooks"]) delete globalThis[k];
  }
});

test("RN OrrenPersistentAgentList avoids mutating previous session and busy flags never wedge across switches", async () => {
  const mkRt = (k) => { const rt = createSyncClientHookRuntime(); globalThis[k] = rt.hooks; return rt; };
  const rnPersistRt = mkRt("__bRnPersistHooks");
  const appRt = mkRt("__bAppHooks");
  const lifeRt = mkRt("__bLifeHooks");
  const rnSessRt = mkRt("__bRnSessHooks");
  let rnPersistCtx = {};
  globalThis.__bRnPersistCtx = () => rnPersistCtx;
  const rnPersistPlugin = {
    name: "rn-persist-stub",
    setup(b) {
      b.onResolve({ filter: /^(react|react\/jsx-runtime|react-native)$/ }, (a) => ({ path: a.path, namespace: "rp" }));
      b.onResolve({ filter: /context\/orren-provider$/ }, (a) => ({ path: a.path, namespace: "rp" }));
      b.onResolve({ filter: /orren-session-header$/ }, (a) => ({ path: a.path, namespace: "rp" }));
      b.onLoad({ filter: /.*/, namespace: "rp" }, () => ({
        contents: `const h=globalThis.__bRnPersistHooks; export const useState=(...a)=>h.useState(...a), useRef=(...a)=>h.useRef(...a), useMemo=(...a)=>h.useMemo(...a), useCallback=(...a)=>h.useCallback(...a), useEffect=(...a)=>h.useEffect(...a); export const useOrren=()=>globalThis.__bRnPersistCtx(); export const View=(p)=>({type:"View",props:p}), Text=(p)=>({type:"Text",props:p}), Pressable=(p)=>({type:"Pressable",props:p}), FlatList=(p)=>({type:"FlatList",props:p}), OrrenSessionHeader=()=>null; export const jsx=(t,p)=>({type:t,props:p}), jsxs=(t,p)=>({type:t,props:p}), Fragment=()=>null; export default {};`,
        loader: "js",
      }));
    },
  };
  const [{ OrrenPersistentAgentList }, { useApprovalsAndQuestions }, { useSessionsLifecycle }, { useNativeSessions }] = await Promise.all([
    loadBundledTs(["ui-studio-react-native", "src", "components", "primitives", "orren-persistent.tsx"], [rnPersistPlugin], { jsx: "automatic" }),
    loadBundledTs(["ui-studio", "src", "context", "hooks", "use-approvals-and-questions.ts"], [makeReactHookStubPlugin("__bAppHooks")]),
    loadBundledTs(["ui-studio", "src", "context", "hooks", "use-sessions-lifecycle.ts"], [makeReactHookStubPlugin("__bLifeHooks")]),
    loadBundledTs(["ui-studio-react-native", "src", "context", "hooks", "use-native-sessions.ts"], [makeReactHookStubPlugin("__bRnSessHooks", true)]),
  ]);
  try {
    // 1. RN OrrenPersistentAgentList: never calls selectAgent, aborts cleanly on AbortError & identity switch
    const calls = [];
    let openMode = "ok";
    let releaseOpen;
    rnPersistCtx = {
      authIdentityKey: "rn_a",
      client: {
        isAuthInvalidated: () => false,
        openPersistentAgent: (ag) => {
          calls.push(`open:${ag}`);
          if (openMode === "abort") { const e = new Error("aborted"); e.name = "AbortError"; return Promise.reject(e); }
          return new Promise((r) => { releaseOpen = () => r({ session: { _id: "sess_new" } }); });
        },
      },
      persistentAgents: [{ agentId: "ag_2", agentName: "Helper" }],
      refreshPersistentAgents: async () => {},
      selectedAgentId: "ag_1",
      selectAgent: async (id) => { calls.push(`selectAgent:${id}`); },
      selectSession: async (id) => { calls.push(`selectSession:${id}`); },
      theme: { radiusSm: 4, colors: { surface: "#fff", text: "#000", mutedText: "#666", primary: "#00f", border: "#ccc", background: "#fff" } },
    };
    const renderList = () => {
      rnPersistRt.resetCursors();
      const tree = OrrenPersistentAgentList({ onSelectAgent: (a, s) => calls.push(`cb:${a}:${s}`) });
      rnPersistRt.runEffects();
      const flat = tree.props.children.find((c) => c?.type?.name === "FlatList" || c?.props?.renderItem);
      return flat.props.renderItem({ item: { agentId: "ag_2", agentName: "Helper" } });
    };
    openMode = "abort";
    let row = renderList();
    row.props.onPress();
    await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual(calls, ["open:ag_2"], "AbortError must bail without calling selectAgent, selectSession, or onSelectAgent");

    calls.length = 0;
    openMode = "ok";
    row = renderList();
    row.props.onPress();
    await new Promise((r) => setTimeout(r, 5));
    rnPersistCtx = { ...rnPersistCtx, authIdentityKey: "rn_b" };
    renderList();
    releaseOpen();
    await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual(calls, ["open:ag_2"], "Identity change during openPersistentAgent must suppress selectSession & callback");

    // 2. Web submittingFeedbackKey, switchingAgent, archivingSessionId reset on session/auth switch
    let releaseFb, releaseSw, releaseArch;
    const fbEpoch = { current: 1 };
    const fbClient = { isAuthInvalidated: () => false, submitSessionFeedback: () => new Promise((r) => { releaseFb = () => r({ feedback: { feedbackId: "fb1", scope: "session", rating: "up" } }); }) };
    const renderApp = (id, sid) => {
      appRt.resetCursors();
      const res = useApprovalsAndQuestions({
        mode: "live", readOnly: false, authIdentityKey: id, hasLiveCredentials: true, isAnonymousUser: false,
        activeSessionId: sid, activeSessionDoc: null, effectiveSelectedAgentId: null, pendingQuestions: [],
        sessionFeedbackList: [], clientRef: { current: fbClient }, abortRef: { current: null }, sessionEpoch: fbEpoch,
        setSteps: () => {}, setPreviewStepsMap: () => {}, setPendingApprovals: () => {}, setResolvingApprovalId: () => {},
        setPendingQuestions: () => {}, setResolvingQuestionId: () => {}, setSessionFeedbackList: () => {},
        setIsRunning: () => {}, setIsCompacting: () => {}, setStreamingThinking: () => {}, setStreamingText: () => {},
        setLiveTools: () => {}, setError: () => {}, handleStreamEvent: () => {}, loadSessionSteps: async () => {}, refreshSessions: async () => {},
      });
      appRt.runEffects();
      return res;
    };
    let app = renderApp("id_a", "s1");
    const fbPend = app.submitFeedback({ scope: "session", rating: "up" });
    app = renderApp("id_a", "s1");
    assert.equal(app.submittingFeedbackKey, "session");
    fbEpoch.current += 1;
    renderApp("id_b", "s2");
    app = renderApp("id_b", "s2");
    assert.equal(app.submittingFeedbackKey, null, "submittingFeedbackKey must reset on identity/session switch");
    releaseFb();
    await fbPend;
    assert.equal(renderApp("id_b", "s2").submittingFeedbackKey, null);

    const lEpoch = { current: 1 };
    const lClient = {
      isAuthInvalidated: () => false,
      switchSessionAgent: () => new Promise((r) => { releaseSw = () => r({ session: { _id: "s1" } }); }),
      archiveSession: () => new Promise((r) => { releaseArch = () => r({ session: { _id: "s1", archivedAt: 1 } }); }),
    };
    const renderLife = (id, sid) => {
      lifeRt.resetCursors();
      const res = useSessionsLifecycle({
        mode: "live", readOnly: false, persistentMode: false, config: { layout: {} }, hasLiveCredentials: true,
        authIdentityKey: id, liveSessionsHasMore: false, liveSessionsLoadingMore: false, agents: [],
        effectiveSelectedAgentId: null, activeSessionId: sid, isRunning: false, previewStepsMap: {},
        clientRef: { current: lClient }, sessionEpoch: lEpoch, sessionContextRef: { current: null },
        previewQueueMapRef: { current: {} }, loadSessionStepsRef: { current: null }, refreshSessionsRef: { current: null },
        setSelectedAgentId: () => {}, setActiveSessionId: () => {}, setActiveSessionDoc: () => {}, setActiveAgentVersion: () => {},
        setSessions: () => {}, setSteps: () => {}, setPreviewStepsMap: () => {}, setStepsLoading: () => {},
        setPendingApprovals: () => {}, setPendingQuestions: () => {}, setSessionFeedbackList: () => {},
        setPendingAttachments: () => {}, setSessionFiles: () => {}, setPreviewQueueMap: () => {}, setMessageQueue: () => {},
        setError: () => {}, gatewaySessions: [], resetStreamingState: () => { lEpoch.current += 1; },
        attachToRunStream: async () => {}, refreshSessionFilesFor: async () => {}, resolveOutgoingContexts: async () => ({}),
        runPreviewSimulation: () => {},
      });
      lifeRt.runEffects();
      return res;
    };
    let lf = renderLife("id_a", "s1");
    const swPend = lf.selectAgent("ag_2");
    const arPend = lf.archiveSession("s1");
    lf = renderLife("id_a", "s1");
    assert.equal(lf.switchingAgent, true);
    assert.equal(lf.archivingSessionId, "s1");
    lEpoch.current += 1;
    renderLife("id_b", "s2");
    lf = renderLife("id_b", "s2");
    assert.equal(lf.switchingAgent, false, "switchingAgent must reset on identity/session switch");
    assert.equal(lf.archivingSessionId, null, "archivingSessionId must reset on identity/session switch");
    releaseSw();
    releaseArch();
    await Promise.all([swPend, arPend]);

    // 3. RN isLoadingSteps and isLoadingSessions never wedge across identity/session switch
    let releaseRnList, releaseRnDetail;
    const rnEpoch = { current: 1 };
    const rnClient = {
      isAuthInvalidated: () => false,
      getApiBaseUrl: () => "",
      listSessions: () => new Promise((r) => { releaseRnList = () => r([]); }),
      getSession: () => new Promise((r) => { releaseRnDetail = () => r({ session: { _id: "s1" }, steps: [] }); }),
    };
    const renderRnSess = (id, sid) => {
      rnSessRt.resetCursors();
      const res = useNativeSessions({
        client: rnClient, authIdentityKey: id, config: { layout: {} }, designPreview: false, isStreaming: false,
        selectedAgentId: null, activeSessionId: sid, streamAbortRef: { current: null }, sessionEpochRef: rnEpoch,
        setAgents: () => {}, setSelectedAgentId: () => {}, setActiveSessionId: () => {}, setSteps: () => {},
        setIsStreaming: () => {}, setError: () => {}, setPendingApprovals: () => {}, setPendingQuestions: () => {},
        setQueue: () => {}, setEditingQueuedItem: () => {}, reportError: () => {},
      });
      rnSessRt.runEffects();
      return res;
    };
    let rs = renderRnSess("rn_a", "s1");
    const rlPend = rs.refreshSessions();
    const rdPend = rs.loadSessionDetail("s1");
    rs = renderRnSess("rn_a", "s1");
    assert.equal(rs.isLoadingSessions, true);
    assert.equal(rs.isLoadingSteps, true);
    rs = renderRnSess("rn_b", "s2");
    assert.equal(rs.isLoadingSessions, false, "RN isLoadingSessions must not wedge after identity switch");
    assert.equal(rs.isLoadingSteps, false, "RN isLoadingSteps must not wedge after identity/session switch");
    releaseRnList();
    releaseRnDetail();
    await Promise.all([rlPend, rdPend]);
  } finally {
    delete globalThis.__bRnPersistCtx;
    for (const k of ["__bRnPersistHooks", "__bAppHooks", "__bLifeHooks", "__bRnSessHooks"]) delete globalThis[k];
  }
});
