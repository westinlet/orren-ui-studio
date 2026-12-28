import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const packagesDir = path.resolve(__dirname, "..");

async function loadBuiltWebClient() {
  const modPath = path.join(packagesDir, "ui-studio", "dist", "index.mjs");
  return import(modPath);
}

async function loadBundledHook(relParts) {
  const { build } = await import("esbuild");
  const reactStub = {
    name: "react-hook-stub",
    setup(b) {
      b.onResolve({ filter: /^react$/ }, () => ({
        path: "react",
        namespace: "stub",
      }));
      b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
        contents: `
          export function useRef(init) { return { current: init }; }
          export function useCallback(fn) { return fn; }
        `,
        loader: "js",
      }));
    },
  };
  const built = await build({
    entryPoints: [path.join(packagesDir, ...relParts)],
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    plugins: [reactStub],
  });
  return import(
    `data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`
  );
}

function createSetter(box, key) {
  return (next) => {
    box[key] = typeof next === "function" ? next(box[key]) : next;
  };
}

function createStreamHarness(overrides = {}) {
  const state = {
    steps: overrides.steps ?? [],
    isRunning: overrides.isRunning ?? false,
    isCompacting: false,
    streamingThinking: "",
    streamingText: "",
    liveTools: [],
    pendingApprovals: [],
    pendingQuestions: overrides.pendingQuestions ?? [],
    activeSessionDoc: overrides.activeSessionDoc ?? {
      _id: "sess_1",
      status: "idle",
    },
    sessionFeedbackList: [],
    artifactRefreshSignal: 0,
    activeArtifactId: null,
    databaseRefreshSignal: 0,
    activeDatabaseId: null,
    activeTableId: null,
    messageQueue: { paused: false, pauseReason: null, items: [] },
    editingQueuedMessage: null,
    sessions: [],
    error: null,
    pendingAttachments: overrides.pendingAttachments ?? [],
    activeSessionId: "sess_1",
  };

  const loadCalls = [];
  const params = {
    mode: "live",
    readOnly: false,
    persistentMode: true,
    authIdentityKey: "auth_a",
    config: {
      behavior: {
        allowMessageQueue: true,
        allowSteer: true,
        allowCancel: true,
        defaultMidRunBehavior: "queue",
      },
    },
    hasLiveCredentials: true,
    activeSessionId: state.activeSessionId,
    activeSessionDoc: state.activeSessionDoc,
    effectiveSelectedAgentId: "agent_1",
    stepsLength: state.steps.length,
    isRunning: state.isRunning,
    pendingAttachments: state.pendingAttachments,
    pendingQuestions: state.pendingQuestions,
    pendingQuestionsCount: state.pendingQuestions.length,
    messageQueue: state.messageQueue,
    midRunDefaultOverride: null,
    clientRef: { current: overrides.client },
    persistentPayloadRef: { current: null },
    activeArtifactIdRef: { current: null },
    activeDatabaseIdRef: { current: null },
    activeTableIdRef: { current: null },
    abortRef: { current: null },
    sessionEpoch: { current: 1 },
    pendingNextRunIdRef: { current: null },
    loadSessionStepsRef: {
      current: async (sid, attachIfRunning, keepInitialSteps) => {
        loadCalls.push({ sid, attachIfRunning, keepInitialSteps });
      },
    },
    refreshSessionsRef: { current: async () => {} },
    setActiveSessionId: createSetter(state, "activeSessionId"),
    setIsRunning: createSetter(state, "isRunning"),
    setIsCompacting: createSetter(state, "isCompacting"),
    setStreamingThinking: createSetter(state, "streamingThinking"),
    setStreamingText: createSetter(state, "streamingText"),
    setLiveTools: createSetter(state, "liveTools"),
    setSteps: createSetter(state, "steps"),
    setPendingApprovals: createSetter(state, "pendingApprovals"),
    setPendingQuestions: createSetter(state, "pendingQuestions"),
    setActiveSessionDoc: createSetter(state, "activeSessionDoc"),
    setSessionFeedbackList: createSetter(state, "sessionFeedbackList"),
    setArtifactRefreshSignal: createSetter(state, "artifactRefreshSignal"),
    setActiveArtifactId: createSetter(state, "activeArtifactId"),
    setDatabaseRefreshSignal: createSetter(state, "databaseRefreshSignal"),
    setActiveDatabaseId: createSetter(state, "activeDatabaseId"),
    setActiveTableId: createSetter(state, "activeTableId"),
    setMessageQueue: createSetter(state, "messageQueue"),
    setEditingQueuedMessage: createSetter(state, "editingQueuedMessage"),
    setSessions: createSetter(state, "sessions"),
    setError: createSetter(state, "error"),
    setPendingAttachments: createSetter(state, "pendingAttachments"),
    setPreviewStepsMap: () => {},
    resetStreamingState: () => {},
    resolveOutgoingContexts: async () => ({}),
    emitLimitEvent: () => {},
    refreshEndUserStatus: async () => null,
    createNewSessionRef: { current: null },
    enqueueMessageRef: { current: null },
    updatePreviewQueueRef: { current: null },
    runPreviewSimulationRef: { current: null },
  };
  return { state, params, loadCalls };
}

test("OrrenRestClient bounds hanging getClientToken(), clears inflightTokenPromise, and self-heals", async () => {
  const { OrrenRestClient } = await loadBuiltWebClient();
  const origFetch = globalThis.fetch;
  try {
    let attempt = 0;
    const seenAuthHeaders = [];
    globalThis.fetch = async (_url, init) => {
      seenAuthHeaders.push(
        init?.headers?.Authorization ?? init?.headers?.authorization
      );
      return new Response(JSON.stringify({ agents: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const client = new OrrenRestClient({
      gatewayUrl: "https://gw.example",
      tokenResolveTimeoutMs: 35,
      getClientToken: async () => {
        attempt += 1;
        if (attempt === 1) {
          return new Promise(() => {});
        }
        return "recovered_token_abc";
      },
    });

    await assert.rejects(client.listAgents(), { name: "TimeoutError" });
    assert.equal(seenAuthHeaders.length, 0);

    // Subsequent request must not inherit the timed-out inflightTokenPromise
    const res = await client.listAgents();
    assert.deepEqual(res, { agents: [] });
    assert.deepEqual(seenAuthHeaders, ["Bearer recovered_token_abc"]);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("OrrenRestClient forwards forceRefresh on 401 retry and respects caller AbortSignal during token fetch", async () => {
  const { OrrenRestClient } = await loadBuiltWebClient();
  const origFetch = globalThis.fetch;
  try {
    const tokenCalls = [];
    let fetchAttempt = 0;
    globalThis.fetch = async () => {
      fetchAttempt += 1;
      if (fetchAttempt === 1) {
        return new Response(JSON.stringify({ error: "expired" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }
      const enc = new TextEncoder();
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(enc.encode('data: {"type":"turn_complete"}\n\n'));
          controller.close();
        },
      });
      return new Response(body, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      });
    };

    const client = new OrrenRestClient({
      gatewayUrl: "https://gw.example",
      getClientToken: async (ctx) => {
        tokenCalls.push(Boolean(ctx?.forceRefresh));
        return ctx?.forceRefresh ? "refreshed_tok" : "initial_tok";
      },
    });

    const events = [];
    await client.sendMessageStream("sess_1", { content: "hello" }, (ev) => {
      events.push(ev.type);
    });
    assert.deepEqual(tokenCalls, [false, true]);
    assert.deepEqual(events, ["turn_complete"]);

    // Caller AbortSignal aborts even while getClientToken() is still pending
    const abortClient = new OrrenRestClient({
      gatewayUrl: "https://gw.example",
      tokenResolveTimeoutMs: 5_000,
      getClientToken: () => new Promise(() => {}),
    });
    const callerAc = new AbortController();
    const pending = abortClient.sendMessageStream(
      "sess_1",
      { content: "cancel me" },
      () => {},
      callerAc.signal
    );
    callerAc.abort();
    await assert.rejects(pending, { name: "AbortError" });
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("OrrenRestClient times out hanging response headers and stalled SSE streams, while keepalives extend stream", async () => {
  const { OrrenRestClient } = await loadBuiltWebClient();
  const origFetch = globalThis.fetch;
  try {
    // 1. Hanging response headers
    globalThis.fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener(
          "abort",
          () => {
            const err = new Error("Aborted");
            err.name = "AbortError";
            reject(err);
          },
          { once: true }
        );
      });

    const headerTimeoutClient = new OrrenRestClient({
      gatewayUrl: "https://gw.example",
      authToken: "tok_test",
      responseHeadersTimeoutMs: 35,
    });
    await assert.rejects(
      headerTimeoutClient.sendMessageStream("sess_1", { content: "hi" }, () => {}),
      { name: "TimeoutError" }
    );

    // 2. Stalled SSE body (headers arrive, then silence)
    globalThis.fetch = async () => {
      const body = new ReadableStream({
        start() {
          // Never enqueue or close
        },
      });
      return new Response(body, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      });
    };
    const sseTimeoutClient = new OrrenRestClient({
      gatewayUrl: "https://gw.example",
      authToken: "tok_test",
      sseIdleTimeoutMs: 40,
    });
    await assert.rejects(
      sseTimeoutClient.sendMessageStream("sess_1", { content: "hi" }, () => {}),
      { name: "TimeoutError" }
    );

    // 3. Keepalive comments prevent SSE idle timeout
    const enc = new TextEncoder();
    globalThis.fetch = async () => {
      const body = new ReadableStream({
        start(controller) {
          setTimeout(() => controller.enqueue(enc.encode(": keepalive\n\n")), 20);
          setTimeout(() => controller.enqueue(enc.encode(": keepalive\n\n")), 45);
          setTimeout(() => {
            controller.enqueue(
              enc.encode('data: {"type":"text_delta","delta":"ok"}\n\n')
            );
            controller.close();
          }, 70);
        },
      });
      return new Response(body, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      });
    };
    const keepaliveClient = new OrrenRestClient({
      gatewayUrl: "https://gw.example",
      authToken: "tok_test",
      sseIdleTimeoutMs: 45,
    });
    const deltas = [];
    await keepaliveClient.sendMessageStream("sess_1", { content: "hi" }, (ev) => {
      if (ev.delta) deltas.push(ev.delta);
    });
    assert.deepEqual(deltas, ["ok"]);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("useSessionStream rolls back unsent optimistic messages, restores attachments/questions, and reconciles timeouts", async () => {
  const { useSessionStream } = await loadBundledHook([
    "ui-studio",
    "src",
    "context",
    "hooks",
    "use-session-stream.ts",
  ]);

  // 1. Pre-server error removes optimistic user message, restores attachments, and clears isRunning
  const existingStep = {
    _id: "step_old",
    sequence: 1,
    kind: "user_message",
    content: "old",
    createdAt: 1,
  };
  const pendingFile = {
    _id: "file_1",
    filename: "report.pdf",
    mimeType: "application/pdf",
    sizeBytes: 100,
  };
  const h1 = createStreamHarness({
    steps: [existingStep],
    pendingAttachments: [pendingFile],
    client: {
      isAuthInvalidated: () => false,
      sendMessageStream: async () => {
        throw new Error("Gateway unavailable");
      },
    },
  });
  const s1 = useSessionStream(h1.params);
  await s1.sendMessage("lost message");
  assert.deepEqual(h1.state.steps, [existingStep]);
  assert.deepEqual(h1.state.pendingAttachments, [pendingFile]);
  assert.equal(h1.state.isRunning, false);
  assert.equal(h1.state.error, "Gateway unavailable");
  assert.equal(h1.loadCalls.length, 0);

  // 2. TimeoutError removes optimistic step, stops working dots, and reconciles with server
  const h2 = createStreamHarness({
    steps: [existingStep],
    client: {
      isAuthInvalidated: () => false,
      sendMessageStream: async () => {
        const err = new Error("Request timed out");
        err.name = "TimeoutError";
        throw err;
      },
    },
  });
  const s2 = useSessionStream(h2.params);
  await s2.sendMessage("maybe sent");
  assert.deepEqual(h2.state.steps, [existingStep]);
  assert.equal(h2.state.isRunning, false);
  assert.equal(h2.state.error, "Request timed out");
  assert.deepEqual(h2.loadCalls, [
    { sid: "sess_1", attachIfRunning: true, keepInitialSteps: true },
  ]);

  // 3. Mid-stream SSE failure (after server accepted run) keeps step and reconciles/reattaches
  const h3 = createStreamHarness({
    steps: [existingStep],
    client: {
      isAuthInvalidated: () => false,
      sendMessageStream: async (_sid, _payload, onEvent) => {
        onEvent({ type: "run_started", runId: "run_1" });
        const err = new Error("Stream stalled");
        err.name = "TimeoutError";
        throw err;
      },
    },
  });
  const s3 = useSessionStream(h3.params);
  await s3.sendMessage("accepted message");
  assert.equal(h3.state.steps.length, 2);
  assert.equal(h3.state.isRunning, false);
  assert.deepEqual(h3.loadCalls, [
    { sid: "sess_1", attachIfRunning: true, keepInitialSteps: true },
  ]);

  // 4. Waiting-for-input reply failure rolls back optimistic step & restores pendingQuestions
  const pendingQ = {
    questionId: "q_1",
    toolCallId: "tc_1",
    toolName: "ask_user",
    status: "pending",
  };
  const questionStep = {
    _id: "step_q",
    sequence: 1,
    kind: "tool_call",
    toolCallId: "tc_1",
    questionId: "q_1",
    questionStatus: "pending",
    createdAt: 1,
  };
  const h4 = createStreamHarness({
    steps: [questionStep],
    isRunning: true,
    pendingQuestions: [pendingQ],
    activeSessionDoc: { _id: "sess_1", status: "waiting_for_input" },
    client: {
      isAuthInvalidated: () => false,
      sendMessageAsync: async () => {
        throw new Error("Network error");
      },
    },
  });
  const s4 = useSessionStream(h4.params);
  await s4.sendMessage("my answer");
  assert.equal(h4.state.steps.length, 1);
  assert.equal(h4.state.steps[0].questionStatus, "pending");
  assert.deepEqual(h4.state.pendingQuestions, [pendingQ]);
  assert.equal(h4.state.error, "Network error");

  // 5. OrrenMessageList docks error banners outside the scrolled content area
  const msgListSrc = fs.readFileSync(
    path.join(
      packagesDir,
      "ui-studio",
      "src",
      "components",
      "primitives",
      "orren-message-list.tsx"
    ),
    "utf8"
  );
  assert.ok(msgListSrc.includes("orren-error-banner-dock"));
});
