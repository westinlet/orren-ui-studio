import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const webDistEsm = path.join(rootDir, "ui-studio", "dist", "index.mjs");

function makeJwt(payload) {
  const b64 = (obj) =>
    Buffer.from(JSON.stringify(obj))
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64(payload)}.sig`;
}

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
  return import(
    `data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`
  );
}

function normalizeChildren(raw) {
  if (raw == null || typeof raw === "boolean") return [];
  if (Array.isArray(raw)) return raw.flatMap(normalizeChildren);
  if (typeof raw === "object" && raw.$$el) return [raw];
  return [];
}

function unmountFiber(fiber) {
  if (!fiber) return;
  for (const child of fiber.children) unmountFiber(child);
  for (const eff of fiber.store.effects) {
    if (eff && typeof eff.cleanup === "function") {
      eff.cleanup();
      eff.cleanup = undefined;
    }
  }
}

function flushEffects(fiber) {
  if (!fiber) return;
  for (const child of fiber.children) flushEffects(child);
  for (const eff of fiber.store.effects) {
    if (eff && eff.pending) {
      eff.pending = false;
      if (typeof eff.cleanup === "function") eff.cleanup();
      eff.cleanup = eff.fn();
    }
  }
}

function createAbortAwareFetch(captured) {
  return (url, init = {}) =>
    new Promise((resolve, reject) => {
      const entry = { url: String(url), signal: init.signal, abortEvents: 0 };
      captured.push(entry);
      if (init.signal) {
        const triggerAbort = () => {
          entry.abortEvents += 1;
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
        };
        if (init.signal.aborted) {
          triggerAbort();
          return;
        }
        init.signal.addEventListener("abort", triggerAbort, { once: true });
      }
      if (String(url).startsWith("file://")) {
        resolve(new Response(new Blob(["abc"]), { status: 200 }));
      } else if (String(url).endsWith("/files/upload-url")) {
        resolve(
          new Response(
            JSON.stringify({
              uploadUrl: "https://storage.example/put",
              uploadToken: "ut_1",
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          )
        );
      }
    });
}

/**
 * Minimal React-compatible key-reconciling tree runtime.
 * Supports Fragment, Context.Provider, function components, useState, useRef,
 * useMemo, useCallback, useEffect (mount + dependency + unmount cleanups),
 * and React's exact (type, key) reconciliation semantics.
 */
function createReconcilingReactRuntime() {
  const FRAGMENT = Symbol.for("test.react.fragment");
  let activeFiber = null;
  const contextValues = new Map();

  const hooks = {
    useState(init) {
      const f = activeFiber;
      const idx = f.sIdx++;
      if (!(idx in f.store.states)) {
        f.store.states[idx] = typeof init === "function" ? init() : init;
      }
      const setState = (next) => {
        f.store.states[idx] =
          typeof next === "function" ? next(f.store.states[idx]) : next;
      };
      return [f.store.states[idx], setState];
    },
    useRef(init) {
      const f = activeFiber;
      const idx = f.rIdx++;
      if (!(idx in f.store.refs)) f.store.refs[idx] = { current: init };
      return f.store.refs[idx];
    },
    useMemo(fn, deps) {
      const f = activeFiber;
      const idx = f.mIdx++;
      const prev = f.store.memos[idx];
      const same =
        prev &&
        deps &&
        prev.deps &&
        deps.length === prev.deps.length &&
        deps.every((d, i) => Object.is(d, prev.deps[i]));
      if (same) return prev.val;
      const val = fn();
      f.store.memos[idx] = { val, deps };
      return val;
    },
    useCallback(fn, deps) {
      return hooks.useMemo(() => fn, deps);
    },
    useEffect(fn, deps) {
      const f = activeFiber;
      const idx = f.eIdx++;
      const prev = f.store.effects[idx];
      const same =
        prev &&
        deps &&
        prev.deps &&
        deps.length === prev.deps.length &&
        deps.every((d, i) => Object.is(d, prev.deps[i]));
      if (!same) {
        f.store.effects[idx] = {
          fn,
          deps,
          cleanup: prev?.cleanup,
          pending: true,
        };
      }
    },
    useContext(ctx) {
      return contextValues.has(ctx) ? contextValues.get(ctx) : ctx._default;
    },
    createContext(defaultValue) {
      const ctx = { _default: defaultValue, Provider: null };
      ctx.Provider = { _isProvider: true, _ctx: ctx };
      return ctx;
    },
    jsx(type, props, key) {
      return { $$el: true, type, props: props ?? {}, key: key ?? null };
    },
    jsxs(type, props, key) {
      return { $$el: true, type, props: props ?? {}, key: key ?? null };
    },
    Fragment: FRAGMENT,
  };

  function reconcileChildren(prevChildren, nextElements) {
    const nextFibers = [];
    const maxLen = Math.max(prevChildren.length, nextElements.length);
    for (let i = 0; i < maxLen; i += 1) {
      const prev = prevChildren[i] ?? null;
      const nextEl = nextElements[i] ?? null;
      if (!nextEl) {
        unmountFiber(prev);
        continue;
      }
      const sameIdentity =
        prev && prev.type === nextEl.type && Object.is(prev.key, nextEl.key);
      if (!sameIdentity && prev) unmountFiber(prev);
      const fiber = sameIdentity
        ? prev
        : {
            type: nextEl.type,
            key: nextEl.key,
            store: { states: [], refs: [], memos: [], effects: [] },
            children: [],
            lastElement: null,
          };
      fiber.lastElement = nextEl;
      renderFiber(fiber, nextEl);
      nextFibers.push(fiber);
    }
    return nextFibers;
  }

  function renderFiber(fiber, element) {
    const { type, props } = element;
    if (type === FRAGMENT || typeof type === "string") {
      fiber.children = reconcileChildren(
        fiber.children,
        normalizeChildren(props.children)
      );
      return;
    }
    if (type && typeof type === "object" && type._isProvider) {
      const hadPrev = contextValues.has(type._ctx);
      const prevVal = contextValues.get(type._ctx);
      contextValues.set(type._ctx, props.value);
      try {
        fiber.children = reconcileChildren(
          fiber.children,
          normalizeChildren(props.children)
        );
      } finally {
        if (hadPrev) contextValues.set(type._ctx, prevVal);
        else contextValues.delete(type._ctx);
      }
      return;
    }
    if (typeof type === "function") {
      const prevActive = activeFiber;
      activeFiber = fiber;
      fiber.sIdx = 0;
      fiber.rIdx = 0;
      fiber.mIdx = 0;
      fiber.eIdx = 0;
      let rendered;
      try {
        rendered = type(props);
      } finally {
        activeFiber = prevActive;
      }
      fiber.children = reconcileChildren(
        fiber.children,
        normalizeChildren(rendered)
      );
    }
  }

  let rootFiber = null;
  return {
    hooks,
    Fragment: FRAGMENT,
    render(element) {
      const [nextRoot] = reconcileChildren(
        rootFiber ? [rootFiber] : [],
        [element]
      );
      rootFiber = nextRoot ?? null;
      flushEffects(rootFiber);
      return rootFiber;
    },
    unmount() {
      unmountFiber(rootFiber);
      rootFiber = null;
    },
  };
}

function makeReconcilerStubPlugin(globalKey, extraVirtual = {}) {
  return {
    name: `reconciler-stub-${globalKey}`,
    setup(b) {
      b.onResolve({ filter: /^react(\/jsx-runtime)?$/ }, (a) => ({
        path: a.path,
        namespace: "react-reconciler",
      }));
      b.onLoad({ filter: /.*/, namespace: "react-reconciler" }, () => ({
        contents: `
          const h = globalThis.${globalKey};
          export const useState = (...a) => h.useState(...a);
          export const useRef = (...a) => h.useRef(...a);
          export const useMemo = (...a) => h.useMemo(...a);
          export const useCallback = (...a) => h.useCallback(...a);
          export const useEffect = (...a) => h.useEffect(...a);
          export const useContext = (...a) => h.useContext(...a);
          export const createContext = (...a) => h.createContext(...a);
          export const jsx = (...a) => h.jsx(...a);
          export const jsxs = (...a) => h.jsxs(...a);
          export const Fragment = h.Fragment;
          export default { useState, useRef, useMemo, useCallback, useEffect, useContext, createContext, Fragment };
        `,
        loader: "js",
      }));
      for (const [pattern, contents] of Object.entries(extraVirtual)) {
        const ns = `virt-${Math.random().toString(36).slice(2, 8)}`;
        b.onResolve({ filter: new RegExp(pattern) }, (a) => ({
          path: a.path,
          namespace: ns,
        }));
        b.onLoad({ filter: /.*/, namespace: ns }, () => ({
          contents,
          loader: "js",
        }));
      }
    },
  };
}

function findFiberByType(fiber, predicate) {
  if (!fiber) return null;
  if (predicate(fiber)) return fiber;
  for (const child of fiber.children) {
    const match = findFiberByType(child, predicate);
    if (match) return match;
  }
  return null;
}

async function loadRnClientMod() {
  return loadBundledTs(
    ["ui-studio-react-native", "src", "client", "orren-native-client.ts"],
    [
      {
        name: "rn-attest-stub",
        setup(b) {
          b.onResolve({ filter: /native-attestation/ }, (a) => ({
            path: a.path,
            namespace: "rn-attest-stub",
          }));
          b.onLoad({ filter: /.*/, namespace: "rn-attest-stub" }, () => ({
            contents: `export const createNativeAttestationProvider = () => ({ platform: "ios", ensureDeviceKey: async () => ({ keyId: "k", jkt: "j" }), attest: async () => ({}), signChallenge: async () => "sig", createPoPHeader: async () => "pop" });`,
            loader: "js",
          }));
        },
      },
    ]
  );
}

test("Web OrrenProvider remounts stateful subtree on authIdentityKey change and preserves mount on routine JWT refresh", async () => {
  const rt = createReconcilingReactRuntime();
  globalThis.__webStructIsoHooks = rt.hooks;
  const galleryMounts = [];
  globalThis.__webStructGallery = (props) => {
    rt.hooks.useEffect(() => {
      galleryMounts.push("mount");
      return () => galleryMounts.push("unmount");
    }, []);
    return props ? null : null;
  };

  const { OrrenProvider } = await loadBundledTs(
    ["ui-studio", "src", "context", "orren-provider.tsx"],
    [
      makeReconcilerStubPlugin("__webStructIsoHooks", {
        "^clsx$": "export const clsx = (...a) => a.filter(Boolean).join(' '); export default clsx;",
        "^tailwind-merge$": "export const twMerge = (s) => s;",
        "orren-limit-banner$": "export const OrrenLimitBanner = () => null;",
        "orren-image-gallery$":
          "export const OrrenImageGalleryProvider = ({ children }) => children; export const OrrenImageGallery = (p) => globalThis.__webStructGallery(p);",
        "use-core-provider-state$":
          "export const useCoreProviderState = () => ({ activeSessionId: null, activeSessionDoc: null, steps: [], pendingQuestions: [], setError: () => {} });",
        "use-embed-config$":
          "export const mergeOrrenConfig = (c) => c; export const useEmbedConfig = () => ({ agents: [], selectedAgent: null, config: { identity: {}, behavior: {}, theme: { mode: 'light' }, limitUi: {} }, cssVars: {}, hardLockoutInfo: null, endUserStatus: null, trustedOAuthOrigins: [] });",
        "use-artifacts-state$":
          "export const buildArtifactCommentsPrompt = () => ''; export const useArtifactsState = () => ({ activeArtifactId: null, activeArtifactIdRef: { current: null }, setActiveArtifactId: () => {}, openArtifact: () => {}, closeArtifact: () => {} });",
        "use-databases-state$":
          "export const useDatabasesState = () => ({ activeDatabaseId: null, activeTableId: null, activeDatabaseIdRef: { current: null }, activeTableIdRef: { current: null }, setActiveDatabaseId: () => {}, setActiveTableId: () => {}, openDatabase: () => {}, closeDatabase: () => {} });",
        "use-preview-simulation$":
          "export const usePreviewSimulation = () => ({ runPreviewSimulation: () => {} });",
        "use-session-stream$":
          "export const useSessionStream = () => ({ attachToRunStream: async () => {}, handleStreamEvent: () => {}, sendMessage: async () => {} });",
        "use-sessions-lifecycle$":
          "export const useSessionsLifecycle = () => ({ sessions: [], archivedSessions: [], createNewSession: async () => null, loadSessionSteps: async () => {}, refreshSessions: async () => {}, selectSession: async () => {}, refreshActiveSession: async () => {} });",
        "use-message-queue$":
          "export const useMessageQueue = () => ({ enqueueMessage: async () => {}, updatePreviewQueue: (s) => s, midRunDefaultOverride: null });",
        "use-approvals-and-questions$":
          "export const useApprovalsAndQuestions = () => ({});",
        "use-memory-and-files$":
          "export const useMemoryAndFiles = () => ({ refreshSessionFilesFor: async () => {}, gallery: {} });",
        "use-persistent-workspace$":
          "export const usePersistentWorkspace = () => ({ effectivePersistentPayload: { started: [], available: [] } });",
        "build-provider-value$":
          "export const buildProviderContextValue = ({ authIdentityKey }) => ({ authIdentityKey });",
      }),
    ],
    { jsx: "automatic" }
  );

  try {
    let mountCount = 0;
    let cleanupCount = 0;
    let latestDraft = "";
    let setLatestDraft = () => {};

    function StatefulDraftChild() {
      const [draft, setDraft] = rt.hooks.useState("");
      latestDraft = draft;
      setLatestDraft = setDraft;
      rt.hooks.useEffect(() => {
        mountCount += 1;
        return () => {
          cleanupCount += 1;
        };
      }, []);
      return null;
    }

    const tokenUserA1 = makeJwt({ sub: "user_a", orgId: "org_1", exp: 1900000100 });
    const tokenUserA2 = makeJwt({ sub: "user_a", orgId: "org_1", exp: 1900009999 });
    const tokenUserB = makeJwt({ sub: "user_b", orgId: "org_1", exp: 1900009999 });

    const renderWithToken = (authToken) =>
      rt.render(
        rt.hooks.jsx(OrrenProvider, {
          gatewayUrl: "https://gw.example",
          authToken,
          children: rt.hooks.jsx(StatefulDraftChild, {}),
        })
      );

    // 1. Initial mount for user_a
    const rootA1 = renderWithToken(tokenUserA1);
    const fragA1 = findFiberByType(rootA1, (f) => f.type === rt.Fragment);
    assert.ok(fragA1 && typeof fragA1.key === "string" && fragA1.key.length > 0);
    assert.equal(mountCount, 1);
    assert.equal(cleanupCount, 0);
    assert.equal(latestDraft, "");

    // Mutate local state inside child
    setLatestDraft("unsaved secret draft for user A");
    renderWithToken(tokenUserA1);
    assert.equal(latestDraft, "unsaved secret draft for user A");
    assert.equal(mountCount, 1);
    assert.equal(cleanupCount, 0);

    // 2. Routine JWT refresh (same user_a / org_1 -> identical authIdentityKey): must NOT remount
    const rootA2 = renderWithToken(tokenUserA2);
    const fragA2 = findFiberByType(rootA2, (f) => f.type === rt.Fragment);
    assert.equal(fragA2.key, fragA1.key, "Routine JWT refresh must keep authIdentityKey stable");
    assert.equal(mountCount, 1, "Routine JWT refresh must not remount stateful child");
    assert.equal(cleanupCount, 0, "Routine JWT refresh must not fire cleanup");
    assert.equal(latestDraft, "unsaved secret draft for user A");

    // 3. Switch identity to user_b -> authIdentityKey changes -> subtree & gallery remount cleanly
    const rootB = renderWithToken(tokenUserB);
    const fragB = findFiberByType(rootB, (f) => f.type === rt.Fragment);
    assert.notEqual(fragB.key, fragA1.key, "Switching user must change authIdentityKey");
    assert.equal(cleanupCount, 1, "Switching authIdentityKey must run child cleanup effect");
    assert.equal(mountCount, 2, "Switching authIdentityKey must remount child fresh");
    assert.equal(latestDraft, "", "Remounted child must start with clean initial state");
    assert.deepEqual(
      galleryMounts,
      ["mount", "unmount", "mount"],
      "OrrenImageGallery must also unmount and remount when authIdentityKey changes"
    );
  } finally {
    rt.unmount();
    delete globalThis.__webStructIsoHooks;
    delete globalThis.__webStructGallery;
  }
});

test("RN OrrenProvider remounts stateful subtree on authIdentityKey change and preserves mount on routine JWT refresh", async () => {
  const rt = createReconcilingReactRuntime();
  globalThis.__rnStructIsoHooks = rt.hooks;

  const { OrrenProvider } = await loadBundledTs(
    ["ui-studio-react-native", "src", "context", "orren-provider.tsx"],
    [
      makeReconcilerStubPlugin("__rnStructIsoHooks", {
        "^react-native$":
          "export const Linking = { openURL: async () => {} }; export const useColorScheme = () => 'light'; export const View = () => null; export const Text = () => null; export const Pressable = () => null;",
        "orren-limit-banner$": "export const OrrenLimitBanner = () => null;",
        "use-native-config-and-limits$":
          "export const useNativeConfigAndLimits = () => ({ client: { isAuthInvalidated: () => false }, config: { layout: {}, identity: {}, behavior: {}, theme: {}, limitUi: {} }, theme: {}, adapters: {}, trustedOAuthOrigins: [], isLoadingConfig: false, endUserStatus: null, limitError: null, hardLockoutInfo: null, refreshEndUserStatus: async () => null, reportError: () => {} });",
        "use-native-sessions$":
          "export const useNativeSessions = () => ({ sessions: [], persistentAgents: [], setSessions: () => {}, loadSessionDetail: async () => {}, refreshSessions: async () => {} });",
        "use-native-stream$":
          "export const useNativeStream = () => ({ sendMessage: async () => {}, attachToRunStream: async () => {}, streamResumedTurn: async () => {}, resolveClientContext: async () => ({}) });",
        "use-native-queue$": "export const useNativeQueue = () => ({});",
        "use-native-interactions$":
          "export const useNativeInteractions = () => ({});",
      }),
    ],
    { jsx: "automatic" }
  );

  try {
    let mountCount = 0;
    let cleanupCount = 0;
    let latestDraft = "";
    let setLatestDraft = () => {};

    function NativeDraftChild() {
      const [draft, setDraft] = rt.hooks.useState("");
      latestDraft = draft;
      setLatestDraft = setDraft;
      rt.hooks.useEffect(() => {
        mountCount += 1;
        return () => {
          cleanupCount += 1;
        };
      }, []);
      return null;
    }

    const tokenUserA1 = makeJwt({ sub: "rn_user_a", orgId: "org_1", exp: 1900000100 });
    const tokenUserA2 = makeJwt({ sub: "rn_user_a", orgId: "org_1", exp: 1900009999 });
    const tokenUserB = makeJwt({ sub: "rn_user_b", orgId: "org_1", exp: 1900009999 });

    const renderWithToken = (authToken) =>
      rt.render(
        rt.hooks.jsx(OrrenProvider, {
          gatewayUrl: "https://gw.example",
          authToken,
          children: rt.hooks.jsx(NativeDraftChild, {}),
        })
      );

    // 1. Initial mount
    const rootA1 = renderWithToken(tokenUserA1);
    const fragA1 = findFiberByType(rootA1, (f) => f.type === rt.Fragment);
    assert.ok(fragA1 && typeof fragA1.key === "string" && fragA1.key.length > 0);
    assert.equal(mountCount, 1);
    assert.equal(cleanupCount, 0);

    setLatestDraft("native user A draft");
    renderWithToken(tokenUserA1);
    assert.equal(latestDraft, "native user A draft");

    // 2. Routine JWT refresh -> preserves mount & state
    const rootA2 = renderWithToken(tokenUserA2);
    const fragA2 = findFiberByType(rootA2, (f) => f.type === rt.Fragment);
    assert.equal(fragA2.key, fragA1.key);
    assert.equal(mountCount, 1);
    assert.equal(cleanupCount, 0);
    assert.equal(latestDraft, "native user A draft");

    // 3. Identity switch -> unmounts & remounts cleanly
    const rootB = renderWithToken(tokenUserB);
    const fragB = findFiberByType(rootB, (f) => f.type === rt.Fragment);
    assert.notEqual(fragB.key, fragA1.key);
    assert.equal(cleanupCount, 1);
    assert.equal(mountCount, 2);
    assert.equal(latestDraft, "");
  } finally {
    rt.unmount();
    delete globalThis.__rnStructIsoHooks;
  }
});

test("Web OrrenRestClient.invalidateAuth immediately aborts in-flight fetch AbortSignals with and without caller signal", async () => {
  const { OrrenRestClient } = await import(pathToFileURL(webDistEsm).href);
  const origFetch = globalThis.fetch;

  try {
    // 1. No caller signal (requestJson)
    const cap1 = [];
    globalThis.fetch = createAbortAwareFetch(cap1);
    const client1 = new OrrenRestClient({
      gatewayUrl: "https://gw.example",
      authToken: "tok_a",
    });
    const req1 = client1.listAgents();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(cap1.length, 1);
    assert.ok(cap1[0].signal instanceof AbortSignal);
    assert.equal(cap1[0].signal.aborted, false);
    client1.invalidateAuth();
    assert.equal(cap1[0].signal.aborted, true, "invalidateAuth must immediately abort fetch signal");
    assert.equal(cap1[0].abortEvents, 1);
    await assert.rejects(req1, { name: "AbortError" });

    // 2. With caller AbortController signal (sendMessageStream)
    const cap2 = [];
    globalThis.fetch = createAbortAwareFetch(cap2);
    const client2 = new OrrenRestClient({
      gatewayUrl: "https://gw.example",
      authToken: "tok_a",
    });
    const callerController = new AbortController();
    const req2 = client2.sendMessageStream(
      "sess_1",
      { content: "hello" },
      () => {},
      callerController.signal
    );
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(cap2.length, 1);
    assert.ok(cap2[0].signal instanceof AbortSignal);
    assert.equal(cap2[0].signal.aborted, false);
    client2.invalidateAuth();
    assert.equal(
      cap2[0].signal.aborted,
      true,
      "invalidateAuth must abort combined signal even when caller provided its own signal"
    );
    assert.equal(cap2[0].abortEvents, 1);
    assert.equal(
      callerController.signal.aborted,
      false,
      "invalidateAuth must not mutate caller AbortController"
    );
    await assert.rejects(req2, { name: "AbortError" });

    // 3. Caller abort still works independently without invalidating auth
    const cap3 = [];
    globalThis.fetch = createAbortAwareFetch(cap3);
    const client3 = new OrrenRestClient({
      gatewayUrl: "https://gw.example",
      authToken: "tok_a",
    });
    const callerOnly = new AbortController();
    const req3 = client3.sendMessageStream(
      "sess_1",
      { content: "hello" },
      () => {},
      callerOnly.signal
    );
    await new Promise((r) => setTimeout(r, 0));
    callerOnly.abort();
    assert.equal(cap3[0].signal.aborted, true);
    assert.equal(client3.isAuthInvalidated(), false);
    await assert.rejects(req3, { name: "AbortError" });

    // 4. Direct storage upload fetch also aborts immediately on invalidateAuth
    const cap4 = [];
    globalThis.fetch = createAbortAwareFetch(cap4);
    const client4 = new OrrenRestClient({
      gatewayUrl: "https://gw.example",
      authToken: "tok_a",
    });
    const upReq = client4.uploadFile(
      "sess_1",
      new File(["payload"], "doc.txt", { type: "text/plain" })
    );
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(cap4.length, 2);
    assert.equal(cap4[1].url, "https://storage.example/put");
    assert.equal(cap4[1].signal.aborted, false);
    client4.invalidateAuth();
    assert.equal(cap4[1].signal.aborted, true);
    assert.equal(cap4[1].abortEvents, 1);
    await assert.rejects(upReq, { name: "AbortError" });
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("RN OrrenNativeClient.invalidateAuth immediately aborts in-flight fetch AbortSignals", async () => {
  const { OrrenNativeClient } = await loadRnClientMod();
  const origFetch = globalThis.fetch;
  const origXhr = globalThis.XMLHttpRequest;

  try {
    // 1. RN requestJson fetch aborts immediately on invalidateAuth
    const cap1 = [];
    globalThis.fetch = createAbortAwareFetch(cap1);
    const rn1 = new OrrenNativeClient({
      gatewayUrl: "https://gw.example",
      authToken: "rn_tok_a",
    });
    const req1 = rn1.listAgents();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(cap1.length, 1);
    assert.ok(cap1[0].signal instanceof AbortSignal);
    assert.equal(cap1[0].signal.aborted, false);
    rn1.invalidateAuth();
    assert.equal(cap1[0].signal.aborted, true);
    assert.equal(cap1[0].abortEvents, 1);
    await assert.rejects(req1, { name: "AbortError" });

    // 2. RN fetchRemoteEmbedConfig & uploadFile aborts immediately on invalidateAuth
    const capCfg = [];
    globalThis.fetch = createAbortAwareFetch(capCfg);
    const rnCfg = new OrrenNativeClient({
      gatewayUrl: "https://gw.example",
      embedId: "emb_1",
    });
    const cfgReq = rnCfg.fetchRemoteEmbedConfig(true);
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(capCfg[0].signal.aborted, false);
    rnCfg.invalidateAuth();
    assert.equal(capCfg[0].signal.aborted, true);
    await assert.rejects(cfgReq, { name: "AbortError" });

    const capUp = [];
    globalThis.fetch = createAbortAwareFetch(capUp);
    const rnUp = new OrrenNativeClient({
      gatewayUrl: "https://gw.example",
      authToken: "rn_tok_a",
    });
    const upReq = rnUp.uploadFile("s1", {
      uri: "file:///photo.png",
      name: "photo.png",
      type: "image/png",
      size: 3,
    });
    await new Promise((r) => setTimeout(r, 10));
    const putEntry = capUp.find((c) => c.url === "https://storage.example/put");
    assert.ok(putEntry, "Expected storage PUT fetch");
    assert.equal(putEntry.signal.aborted, false);
    rnUp.invalidateAuth();
    assert.equal(putEntry.signal.aborted, true);
    await assert.rejects(upReq, { name: "AbortError" });

    // 3. RN streamSse (fetch fallback with caller signal) aborts immediately on invalidateAuth
    delete globalThis.XMLHttpRequest;
    const capStream = [];
    globalThis.fetch = createAbortAwareFetch(capStream);
    const rnStream = new OrrenNativeClient({
      gatewayUrl: "https://gw.example",
      authToken: "rn_tok_a",
    });
    const callerCtrl = new AbortController();
    const streamReq = rnStream.streamSse(
      "POST",
      "/sessions/s1/messages",
      { content: "hi" },
      () => {},
      callerCtrl.signal
    );
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(capStream.length, 1);
    assert.equal(capStream[0].signal.aborted, false);
    rnStream.invalidateAuth();
    assert.equal(capStream[0].signal.aborted, true);
    assert.equal(callerCtrl.signal.aborted, false);
    await assert.rejects(streamReq, { name: "AbortError" });
  } finally {
    globalThis.fetch = origFetch;
    if (origXhr === undefined) delete globalThis.XMLHttpRequest;
    else globalThis.XMLHttpRequest = origXhr;
  }
});

test("RN OrrenNativeClient.invalidateAuth immediately invokes xhr.abort() on XMLHttpRequest streams", async () => {
  const { OrrenNativeClient } = await loadRnClientMod();
  const origXhr = globalThis.XMLHttpRequest;
  const createdXhrs = [];

  globalThis.XMLHttpRequest = class MockXhr {
    constructor() {
      this.status = 200;
      this.readyState = 1;
      this.responseText = "";
      this.abortCount = 0;
      createdXhrs.push(this);
    }
    open() {}
    setRequestHeader() {}
    getResponseHeader() {
      return "text/event-stream";
    }
    abort() {
      this.abortCount += 1;
    }
    send() {}
  };

  try {
    // 1. XHR without caller signal
    const rnXhr1 = new OrrenNativeClient({
      gatewayUrl: "https://gw.example",
      authToken: "rn_tok_a",
    });
    const xhrProm1 = rnXhr1.streamSse(
      "POST",
      "/sessions/s1/messages",
      { content: "hi" },
      () => {}
    );
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(createdXhrs.length, 1);
    assert.equal(createdXhrs[0].abortCount, 0);
    rnXhr1.invalidateAuth();
    assert.equal(
      createdXhrs[0].abortCount,
      1,
      "invalidateAuth must immediately invoke xhr.abort() at the transport layer"
    );
    await assert.rejects(xhrProm1, { name: "AbortError" });

    // 2. XHR with caller signal: invalidateAuth rejects with AbortError without mutating caller
    const rnXhr2 = new OrrenNativeClient({
      gatewayUrl: "https://gw.example",
      authToken: "rn_tok_a",
    });
    const xhrCaller1 = new AbortController();
    const xhrProm2 = rnXhr2.streamSse(
      "POST",
      "/sessions/s1/messages",
      { content: "hi" },
      () => {},
      xhrCaller1.signal
    );
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(createdXhrs.length, 2);
    rnXhr2.invalidateAuth();
    assert.equal(createdXhrs[1].abortCount, 1);
    assert.equal(xhrCaller1.signal.aborted, false);
    await assert.rejects(xhrProm2, { name: "AbortError" });

    // 3. Caller abort calls xhr.abort() and resolves cleanly without invalidating auth
    const rnXhr3 = new OrrenNativeClient({
      gatewayUrl: "https://gw.example",
      authToken: "rn_tok_a",
    });
    const xhrCaller2 = new AbortController();
    const xhrProm3 = rnXhr3.streamSse(
      "POST",
      "/sessions/s1/messages",
      { content: "hi" },
      () => {},
      xhrCaller2.signal
    );
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(createdXhrs.length, 3);
    xhrCaller2.abort();
    assert.equal(createdXhrs[2].abortCount, 1);
    assert.equal(rnXhr3.isAuthInvalidated(), false);
    await xhrProm3;
  } finally {
    if (origXhr === undefined) delete globalThis.XMLHttpRequest;
    else globalThis.XMLHttpRequest = origXhr;
  }
});

test("Web OrrenProvider remounts provider-level state atomically via OrrenProviderInner key", async () => {
  const rt = createReconcilingReactRuntime();
  globalThis.__webInnerIsoHooks = rt.hooks;
  const innerLifecycle = [];
  let setMockSelectedAgent = () => {};
  let setMockLockout = () => {};

  globalThis.__webInnerEmbedHook = () => {
    const [selectedAgentId, setSelectedAgentId] = rt.hooks.useState(null);
    const [hardLockoutInfo, setHardLockoutInfo] = rt.hooks.useState(null);
    setMockSelectedAgent = setSelectedAgentId;
    setMockLockout = setHardLockoutInfo;
    rt.hooks.useEffect(() => {
      innerLifecycle.push("mount");
      return () => innerLifecycle.push("unmount");
    }, []);
    return {
      agents: [],
      selectedAgent: null,
      selectedAgentId,
      setSelectedAgentId,
      effectiveSelectedAgentId: selectedAgentId,
      config: { identity: {}, behavior: {}, theme: { mode: "light" }, limitUi: {} },
      cssVars: {},
      hardLockoutInfo,
      endUserStatus: null,
      trustedOAuthOrigins: [],
      hasLiveCredentials: true,
      clientRef: { current: null },
      sessionContextRef: { current: null },
      resolveOutgoingContexts: async () => ({}),
    };
  };

  const { OrrenProvider, useOrren } = await loadBundledTs(
    ["ui-studio", "src", "context", "orren-provider.tsx"],
    [
      makeReconcilerStubPlugin("__webInnerIsoHooks", {
        "^clsx$": "export const clsx = (...a) => a.filter(Boolean).join(' '); export default clsx;",
        "^tailwind-merge$": "export const twMerge = (s) => s;",
        "orren-limit-banner$": "export const OrrenLimitBanner = () => null;",
        "orren-image-gallery$":
          "export const OrrenImageGalleryProvider = ({ children }) => children; export const OrrenImageGallery = () => null;",
        "use-embed-config$":
          "export const mergeOrrenConfig = (c) => c; export const useEmbedConfig = (...a) => globalThis.__webInnerEmbedHook(...a);",
        "use-artifacts-state$":
          "export const buildArtifactCommentsPrompt = () => ''; export const useArtifactsState = () => ({ activeArtifactId: null, activeArtifactIdRef: { current: null }, setActiveArtifactId: () => {}, openArtifact: () => {}, closeArtifact: () => {} });",
        "use-databases-state$":
          "export const useDatabasesState = () => ({ activeDatabaseId: null, activeTableId: null, activeDatabaseIdRef: { current: null }, activeTableIdRef: { current: null }, setActiveDatabaseId: () => {}, setActiveTableId: () => {}, openDatabase: () => {}, closeDatabase: () => {} });",
        "use-preview-simulation$":
          "export const usePreviewSimulation = () => ({ runPreviewSimulation: () => {} });",
        "use-session-stream$":
          "export const useSessionStream = () => ({ attachToRunStream: async () => {}, handleStreamEvent: () => {}, sendMessage: async () => {} });",
        "use-sessions-lifecycle$":
          "export const useSessionsLifecycle = () => ({ sessions: [], archivedSessions: [], createNewSession: async () => null, loadSessionSteps: async () => {}, refreshSessions: async () => {}, selectSession: async () => {}, refreshActiveSession: async () => {} });",
        "use-message-queue$":
          "export const useMessageQueue = () => ({ enqueueMessage: async () => {}, updatePreviewQueue: (s) => s, midRunDefaultOverride: null });",
        "use-approvals-and-questions$": "export const useApprovalsAndQuestions = () => ({});",
        "use-memory-and-files$":
          "export const useMemoryAndFiles = () => ({ refreshSessionFilesFor: async () => {}, gallery: {} });",
        "use-persistent-workspace$":
          "export const usePersistentWorkspace = () => ({ effectivePersistentPayload: { started: [], available: [] } });",
        "build-provider-value$":
          "export const buildProviderContextValue = ({ authIdentityKey, core, env }) => ({ authIdentityKey, steps: core.steps, setSteps: core.setSteps, activeSessionId: core.activeSessionId, setActiveSessionId: core.setActiveSessionId, activeSessionDoc: core.activeSessionDoc, seed: core.seed, selectedAgentId: env.selectedAgentId, hardLockoutInfo: env.hardLockoutInfo });",
      }),
    ],
    { jsx: "automatic" }
  );

  try {
    let latestCtx = null;
    let lockoutRenderedWith = null;
    function ContextProbe() {
      latestCtx = useOrren();
      return null;
    }

    const tokenA1 = makeJwt({ sub: "user_a", orgId: "org_1", exp: 1900000100 });
    const tokenA2 = makeJwt({ sub: "user_a", orgId: "org_1", exp: 1900009999 });
    const tokenB = makeJwt({ sub: "user_b", orgId: "org_1", exp: 1900009999 });
    const seedTranscriptA = {
      session: { _id: "sess_a", title: "User A Seed" },
      steps: [{ _id: "st_a1", type: "user_message", content: "secret A" }],
    };

    const render = (extraProps) =>
      rt.render(
        rt.hooks.jsx(OrrenProvider, {
          gatewayUrl: "https://gw.example",
          organizationId: "org_1",
          renderLimitState: (info) => {
            lockoutRenderedWith = info;
            return rt.hooks.jsx(ContextProbe, {});
          },
          ...extraProps,
          children: rt.hooks.jsx(ContextProbe, {}),
        })
      );

    // 1. Mount User A with initialTranscript seed and mutate provider-level state
    const rootA1 = render({
      authToken: tokenA1,
      initialSessionId: "sess_a",
      initialTranscript: seedTranscriptA,
    });
    const innerA1 = rootA1.children[0];
    assert.ok(innerA1 && typeof innerA1.key === "string" && innerA1.key.length > 0);
    assert.equal(latestCtx.activeSessionId, "sess_a");
    assert.equal(latestCtx.steps.length, 1);
    assert.equal(latestCtx.seed?.authIdentityKey, latestCtx.authIdentityKey);

    latestCtx.setSteps([{ _id: "st_a2", type: "assistant_message", content: "mutated A" }]);
    latestCtx.setActiveSessionId("sess_a_live");
    setMockSelectedAgent("agent_a");
    setMockLockout({ code: "end_user_quota_exceeded", message: "Locked for A" });
    render({ authToken: tokenA1, initialSessionId: "sess_a", initialTranscript: seedTranscriptA });
    assert.equal(lockoutRenderedWith?.code, "end_user_quota_exceeded");
    assert.equal(latestCtx.activeSessionId, "sess_a_live");
    assert.equal(latestCtx.steps[0]._id, "st_a2");
    assert.equal(latestCtx.selectedAgentId, "agent_a");
    assert.equal(latestCtx.hardLockoutInfo?.code, "end_user_quota_exceeded");

    // 2. Routine JWT refresh keeps OrrenProviderInner mounted and preserves state
    const rootA2 = render({
      authToken: tokenA2,
      initialSessionId: "sess_a",
      initialTranscript: seedTranscriptA,
    });
    assert.equal(rootA2.children[0].key, innerA1.key);
    assert.deepEqual(innerLifecycle, ["mount"]);
    assert.equal(latestCtx.activeSessionId, "sess_a_live");
    assert.equal(latestCtx.selectedAgentId, "agent_a");
    assert.equal(latestCtx.hardLockoutInfo?.code, "end_user_quota_exceeded");

    // 3. Switch to User B -> OrrenProviderInner remounts atomically with zero stale carryover
    lockoutRenderedWith = null;
    const rootB = render({
      authToken: tokenB,
      initialSessionId: "sess_b",
    });
    assert.notEqual(rootB.children[0].key, innerA1.key);
    assert.deepEqual(innerLifecycle, ["mount", "unmount", "mount"]);
    assert.equal(lockoutRenderedWith, null);
    assert.equal(latestCtx.activeSessionId, "sess_b");
    assert.equal(latestCtx.activeSessionDoc, null);
    assert.deepEqual(latestCtx.steps, []);
    assert.equal(latestCtx.seed, undefined);
    assert.equal(latestCtx.selectedAgentId, null);
    assert.equal(latestCtx.hardLockoutInfo, null);
  } finally {
    rt.unmount();
    delete globalThis.__webInnerIsoHooks;
    delete globalThis.__webInnerEmbedHook;
  }
});

test("RN OrrenProvider remounts provider-level state atomically via OrrenProviderInner key", async () => {
  const rt = createReconcilingReactRuntime();
  globalThis.__rnInnerIsoHooks = rt.hooks;
  const innerLifecycle = [];
  let setMockLockout = () => {};
  let capturedSetSteps = () => {};
  let capturedSetSessionId = () => {};

  globalThis.__rnInnerConfigHook = () => {
    const [hardLockoutInfo, setHardLockoutInfo] = rt.hooks.useState(null);
    setMockLockout = setHardLockoutInfo;
    rt.hooks.useEffect(() => {
      innerLifecycle.push("mount");
      return () => innerLifecycle.push("unmount");
    }, []);
    return {
      client: { isAuthInvalidated: () => false },
      config: { layout: {}, identity: {}, behavior: {}, theme: {}, limitUi: {} },
      theme: {},
      adapters: {},
      trustedOAuthOrigins: [],
      isLoadingConfig: false,
      endUserStatus: null,
      limitError: null,
      hardLockoutInfo,
      refreshEndUserStatus: async () => null,
      reportError: () => {},
    };
  };

  globalThis.__rnInnerSessionsHook = (params) => {
    capturedSetSteps = params.setSteps;
    capturedSetSessionId = params.setActiveSessionId;
    return {
      sessions: [],
      persistentAgents: [],
      setSessions: () => {},
      selectAgent: (id) => params.setSelectedAgentId(id),
      loadSessionDetail: async () => {},
      refreshSessions: async () => {},
    };
  };

  const { OrrenProvider, useOrren } = await loadBundledTs(
    ["ui-studio-react-native", "src", "context", "orren-provider.tsx"],
    [
      makeReconcilerStubPlugin("__rnInnerIsoHooks", {
        "^react-native$":
          "export const Linking = { openURL: async () => {} }; export const useColorScheme = () => 'light'; export const View = () => null; export const Text = () => null; export const Pressable = () => null;",
        "orren-limit-banner$": "export const OrrenLimitBanner = () => null;",
        "use-native-config-and-limits$":
          "export const useNativeConfigAndLimits = (...a) => globalThis.__rnInnerConfigHook(...a);",
        "use-native-sessions$":
          "export const useNativeSessions = (...a) => globalThis.__rnInnerSessionsHook(...a);",
        "use-native-stream$":
          "export const useNativeStream = () => ({ sendMessage: async () => {}, attachToRunStream: async () => {}, streamResumedTurn: async () => {}, resolveClientContext: async () => ({}) });",
        "use-native-queue$": "export const useNativeQueue = () => ({});",
        "use-native-interactions$": "export const useNativeInteractions = () => ({});",
      }),
    ],
    { jsx: "automatic" }
  );

  try {
    let latestCtx = null;
    let lockoutRenderedWith = null;
    function NativeProbe() {
      latestCtx = useOrren();
      return null;
    }

    const tokenA1 = makeJwt({ sub: "rn_u1", orgId: "org_1", exp: 1900000100 });
    const tokenA2 = makeJwt({ sub: "rn_u1", orgId: "org_1", exp: 1900009999 });
    const tokenB = makeJwt({ sub: "rn_u2", orgId: "org_1", exp: 1900009999 });

    const render = (extraProps) =>
      rt.render(
        rt.hooks.jsx(OrrenProvider, {
          gatewayUrl: "https://gw.example",
          renderLimitState: (info) => {
            lockoutRenderedWith = info;
            return rt.hooks.jsx(NativeProbe, {});
          },
          ...extraProps,
          children: rt.hooks.jsx(NativeProbe, {}),
        })
      );

    // 1. Mount RN User A and mutate provider-level state
    const rootA1 = render({ authToken: tokenA1, agentId: "default_a", initialSessionId: "rn_s1" });
    const innerA1 = rootA1.children[0];
    assert.ok(innerA1 && typeof innerA1.key === "string" && innerA1.key.length > 0);
    latestCtx.selectAgent("agent_custom_a");
    latestCtx.openGallery({ images: [{ url: "https://img.example/a.png" }], initialIndex: 0 });
    capturedSetSteps([{ _id: "rn_st_1", type: "assistant_message", content: "secret rn A" }]);
    capturedSetSessionId("rn_s1_live");
    setMockLockout({ code: "end_user_disabled", message: "Locked RN A" });
    render({ authToken: tokenA1, agentId: "default_a", initialSessionId: "rn_s1" });
    assert.equal(lockoutRenderedWith?.code, "end_user_disabled");
    assert.equal(latestCtx.selectedAgentId, "agent_custom_a");
    assert.equal(latestCtx.activeSessionId, "rn_s1_live");
    assert.equal(latestCtx.steps.length, 1);
    assert.ok(latestCtx.gallery);
    assert.equal(latestCtx.hardLockoutInfo?.code, "end_user_disabled");

    // 2. Routine JWT refresh preserves RN OrrenProviderInner mount and state
    const rootA2 = render({ authToken: tokenA2, agentId: "default_a", initialSessionId: "rn_s1" });
    assert.equal(rootA2.children[0].key, innerA1.key);
    assert.deepEqual(innerLifecycle, ["mount"]);
    assert.equal(latestCtx.selectedAgentId, "agent_custom_a");
    assert.equal(latestCtx.activeSessionId, "rn_s1_live");
    assert.equal(latestCtx.steps.length, 1);
    assert.equal(latestCtx.hardLockoutInfo?.code, "end_user_disabled");

    // 3. Identity switch remounts RN OrrenProviderInner atomically with clean initial state
    lockoutRenderedWith = null;
    const rootB = render({ authToken: tokenB, agentId: "default_b", initialSessionId: "rn_s2" });
    assert.notEqual(rootB.children[0].key, innerA1.key);
    assert.deepEqual(innerLifecycle, ["mount", "unmount", "mount"]);
    assert.equal(lockoutRenderedWith, null);
    assert.equal(latestCtx.selectedAgentId, "default_b");
    assert.equal(latestCtx.activeSessionId, "rn_s2");
    assert.deepEqual(latestCtx.steps, []);
    assert.equal(latestCtx.gallery, null);
    assert.equal(latestCtx.hardLockoutInfo, null);
  } finally {
    rt.unmount();
    delete globalThis.__rnInnerIsoHooks;
    delete globalThis.__rnInnerConfigHook;
    delete globalThis.__rnInnerSessionsHook;
  }
});

test("Web seed rejects mismatched authIdentityKey within same org and loadSessionSteps clears seeded steps on 403/404", async () => {
  const coreRt = createReconcilingReactRuntime();
  const lifeRt = createReconcilingReactRuntime();
  globalThis.__seedCoreHooks = coreRt.hooks;
  globalThis.__seedLifeHooks = lifeRt.hooks;

  const [{ useCoreProviderState }, { useSessionsLifecycle }, { OrrenApiError }] = await Promise.all([
    loadBundledTs(
      ["ui-studio", "src", "context", "hooks", "use-core-provider-state.ts"],
      [makeReconcilerStubPlugin("__seedCoreHooks")]
    ),
    loadBundledTs(
      ["ui-studio", "src", "context", "hooks", "use-sessions-lifecycle.ts"],
      [makeReconcilerStubPlugin("__seedLifeHooks")]
    ),
    import(pathToFileURL(webDistEsm).href),
  ]);

  try {
    const tokenA = makeJwt({ sub: "user_a", orgId: "org_shared", exp: 1900000100 });
    const tokenB = makeJwt({ sub: "user_b", orgId: "org_shared", exp: 1900000100 });
    const seededTranscript = {
      session: { _id: "sess_shared_id", title: "User A Transcript" },
      steps: [{ _id: "step_secret_a", type: "assistant_message", content: "private A" }],
    };

    // 1. useCoreProviderState binds seed.authIdentityKey
    let capturedCore = null;
    function CoreHost(props) {
      capturedCore = useCoreProviderState(props, props.boundKey);
      return null;
    }
    coreRt.render(
      coreRt.hooks.jsx(CoreHost, {
        mode: "live",
        gatewayUrl: "https://gw.example",
        organizationId: "org_shared",
        authToken: tokenA,
        initialSessionId: "sess_shared_id",
        initialTranscript: seededTranscript,
        boundKey: "identity_a",
      })
    );
    assert.equal(capturedCore.seed?.organizationId, "org_shared");
    assert.equal(capturedCore.seed?.authIdentityKey, "identity_a");
    assert.equal(capturedCore.seed?.transcript, seededTranscript);

    // 2. useSessionsLifecycle rejects seed when organizationId matches but authIdentityKey differs
    let stepsState = [...seededTranscript.steps];
    let docState = seededTranscript.session;
    let errorState = null;
    let getSessionImpl = async () => ({ session: seededTranscript.session, steps: seededTranscript.steps });
    const mockClient = {
      isAuthInvalidated: () => false,
      listSessions: async () => ({ sessions: [], isDone: true, nextCursor: null }),
      getSession: (sid) => getSessionImpl(sid),
      listRuns: async () => ({ runs: [] }),
    };

    let lifeApi = null;
    function LifeHost(props) {
      lifeApi = useSessionsLifecycle({
        mode: "live",
        readOnly: false,
        persistentMode: false,
        config: { layout: {}, identity: {}, behavior: {}, theme: {}, limitUi: {} },
        hasLiveCredentials: true,
        gatewayUrl: "https://gw.example",
        organizationId: "org_shared",
        authToken: props.authToken,
        authIdentityKey: props.authIdentityKey,
        initialSessionId: "sess_shared_id",
        liveSessionsHasMore: false,
        liveSessionsLoadingMore: false,
        seed: capturedCore.seed,
        agents: [],
        effectiveSelectedAgentId: null,
        activeSessionId: "sess_shared_id",
        isRunning: false,
        previewStepsMap: {},
        clientRef: { current: mockClient },
        sessionEpoch: { current: 1 },
        sessionContextRef: { current: null },
        previewQueueMapRef: { current: {} },
        loadSessionStepsRef: { current: null },
        refreshSessionsRef: { current: null },
        setSelectedAgentId: () => {},
        setActiveSessionId: () => {},
        setActiveSessionDoc: (v) => { docState = typeof v === "function" ? v(docState) : v; },
        setActiveAgentVersion: () => {},
        setSessions: () => {},
        setSteps: (v) => { stepsState = typeof v === "function" ? v(stepsState) : v; },
        setPreviewStepsMap: () => {},
        setStepsLoading: () => {},
        setPendingApprovals: () => {},
        setPendingQuestions: () => {},
        setSessionFeedbackList: () => {},
        setPendingAttachments: () => {},
        setSessionFiles: () => {},
        setPreviewQueueMap: () => {},
        setMessageQueue: () => {},
        setError: (v) => { errorState = typeof v === "function" ? v(errorState) : v; },
        gatewaySessions: [],
        resetStreamingState: () => {},
        attachToRunStream: async () => {},
        refreshSessionFilesFor: async () => {},
        resolveOutgoingContexts: async () => ({}),
        runPreviewSimulation: () => {},
      });
      return null;
    }

    // Same org, DIFFERENT authIdentityKey: seed must be rejected (never hydrated)
    getSessionImpl = () => new Promise(() => {});
    lifeRt.render(
      lifeRt.hooks.jsx(LifeHost, { authToken: tokenB, authIdentityKey: "identity_b" })
    );
    assert.deepEqual(stepsState, [], "Mismatched authIdentityKey within same org must reject seeded steps");
    assert.equal(docState, null, "Mismatched authIdentityKey within same org must reject seeded session doc");

    // 3. Matching authIdentityKey hydrates seed, then 403 and 404 clear seeded steps even when keepInitialSteps=true
    for (const status of [403, 404]) {
      stepsState = [...seededTranscript.steps];
      docState = seededTranscript.session;
      errorState = null;
      getSessionImpl = async () => {
        throw new OrrenApiError(`HTTP ${status}`, status);
      };
      lifeRt.render(
        lifeRt.hooks.jsx(LifeHost, { authToken: tokenA, authIdentityKey: "identity_a" })
      );
      await lifeApi.loadSessionSteps("sess_shared_id", true, true);
      assert.deepEqual(
        stepsState,
        [],
        `loadSessionSteps must clear seeded steps on HTTP ${status} even when keepInitialSteps=true`
      );
      assert.equal(
        docState,
        null,
        `loadSessionSteps must clear activeSessionDoc on HTTP ${status} even when keepInitialSteps=true`
      );
      assert.equal(errorState, `HTTP ${status}`);
    }
  } finally {
    coreRt.unmount();
    lifeRt.unmount();
    delete globalThis.__seedCoreHooks;
    delete globalThis.__seedLifeHooks;
  }
});

test("Web OrrenRestClient.updateOptions preserves active streams on routine JWT refresh and aborts on identity switch", async () => {
  const { OrrenRestClient } = await import(pathToFileURL(webDistEsm).href);
  const origFetch = globalThis.fetch;

  const tokenA1 = makeJwt({ sub: "user_1", orgId: "org_1", exp: 1900000100 });
  const tokenA2 = makeJwt({ sub: "user_1", orgId: "org_1", exp: 1900009999 });
  const tokenDiffSub = makeJwt({ sub: "user_2", orgId: "org_1", exp: 1900009999 });
  const tokenDiffOrg = makeJwt({ sub: "user_1", orgId: "org_2", exp: 1900009999 });

  try {
    // 1. Routine same-user JWT refresh keeps active SSE stream alive and uses fresh JWT on next request
    let streamController;
    const authHeaders = [];
    const signals = [];
    globalThis.fetch = async (url, init = {}) => {
      signals.push(init.signal);
      const auth = init.headers instanceof Headers
        ? init.headers.get("Authorization")
        : init.headers?.Authorization;
      authHeaders.push(auth);
      if (String(url).includes("/messages")) {
        const body = new ReadableStream({
          start(ctrl) {
            streamController = ctrl;
          },
        });
        return new Response(body, {
          status: 200,
          headers: { "content-type": "text/event-stream" },
        });
      }
      return new Response(JSON.stringify({ agents: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };

    const client = new OrrenRestClient({
      gatewayUrl: "https://gw.example",
      authToken: tokenA1,
    });
    const received = [];
    const streamProm = client.sendMessageStream(
      "sess_1",
      { content: "hello" },
      (ev) => received.push(ev)
    );
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(signals[0].aborted, false);

    // Rotate JWT for same (sub, orgId) with newer exp
    client.updateOptions({
      gatewayUrl: "https://gw.example",
      authToken: tokenA2,
    });
    assert.equal(
      signals[0].aborted,
      false,
      "Routine same-user JWT refresh must NOT abort active SSE stream"
    );
    streamController.enqueue(
      new TextEncoder().encode('data: {"type":"text_delta","delta":"survived"}\n\n')
    );
    streamController.close();
    await streamProm;
    assert.deepEqual(received, [{ type: "text_delta", delta: "survived" }]);

    // Subsequent request uses the refreshed JWT
    await client.listAgents();
    assert.equal(authHeaders[0], `Bearer ${tokenA1}`);
    assert.equal(authHeaders[1], `Bearer ${tokenA2}`);

    // 2. Switching sub or orgId IMMEDIATELY aborts active stream
    for (const nextToken of [tokenDiffSub, tokenDiffOrg]) {
      const captured = [];
      globalThis.fetch = createAbortAwareFetch(captured);
      const c = new OrrenRestClient({
        gatewayUrl: "https://gw.example",
        authToken: tokenA1,
      });
      const pending = c.sendMessageStream("sess_1", { content: "hi" }, () => {});
      await new Promise((r) => setTimeout(r, 0));
      assert.equal(captured[0].signal.aborted, false);
      c.updateOptions({ gatewayUrl: "https://gw.example", authToken: nextToken });
      assert.equal(
        captured[0].signal.aborted,
        true,
        "Different sub or orgId must immediately abort active Web stream"
      );
      await assert.rejects(pending, { name: "AbortError" });
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("RN OrrenNativeClient.updateOptions preserves active fetch and XHR streams on routine JWT refresh and aborts on identity switch", async () => {
  const { OrrenNativeClient } = await loadRnClientMod();
  const origFetch = globalThis.fetch;
  const origXhr = globalThis.XMLHttpRequest;

  const tokenA1 = makeJwt({ sub: "rn_u1", orgId: "org_1", exp: 1900000100 });
  const tokenA2 = makeJwt({ sub: "rn_u1", orgId: "org_1", exp: 1900009999 });
  const tokenDiffSub = makeJwt({ sub: "rn_u2", orgId: "org_1", exp: 1900009999 });
  const tokenDiffOrg = makeJwt({ sub: "rn_u1", orgId: "org_2", exp: 1900009999 });

  const createdXhrs = [];
  globalThis.XMLHttpRequest = class MockRefreshXhr {
    constructor() {
      this.status = 200;
      this.readyState = 1;
      this.responseText = "";
      this.abortCount = 0;
      this.headers = {};
      createdXhrs.push(this);
    }
    open() {}
    setRequestHeader(k, v) {
      this.headers[k] = v;
    }
    getResponseHeader() {
      return "text/event-stream";
    }
    abort() {
      this.abortCount += 1;
    }
    send() {}
  };

  try {
    // 1. XHR stream survives routine same-user JWT refresh and next request uses fresh token
    const fetchHeaders = [];
    globalThis.fetch = async (_url, init = {}) => {
      const auth = init.headers instanceof Headers
        ? init.headers.get("Authorization")
        : init.headers?.Authorization;
      fetchHeaders.push(auth);
      return new Response(JSON.stringify({ agents: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };

    const rn = new OrrenNativeClient({
      gatewayUrl: "https://gw.example",
      authToken: tokenA1,
    });
    const events = [];
    const xhrProm = rn.streamSse(
      "POST",
      "/sessions/s1/messages",
      { content: "hi" },
      (ev) => events.push(ev)
    );
    await new Promise((r) => setTimeout(r, 0));
    const xhr0 = createdXhrs[0];
    assert.equal(xhr0.abortCount, 0);

    rn.updateOptions({ gatewayUrl: "https://gw.example", authToken: tokenA2 });
    assert.equal(
      xhr0.abortCount,
      0,
      "Routine same-user JWT refresh must NOT abort active RN XHR stream"
    );
    xhr0.responseText = 'data: {"type":"text_delta","delta":"rn_survived"}\n\n';
    xhr0.onprogress?.();
    xhr0.readyState = 4;
    xhr0.onload?.();
    await xhrProm;
    assert.deepEqual(events, [{ type: "text_delta", delta: "rn_survived" }]);

    await rn.listAgents();
    assert.equal(fetchHeaders[0], `Bearer ${tokenA2}`);

    // 2. Different sub or orgId IMMEDIATELY aborts active RN XHR stream
    for (const nextToken of [tokenDiffSub, tokenDiffOrg]) {
      const c = new OrrenNativeClient({
        gatewayUrl: "https://gw.example",
        authToken: tokenA1,
      });
      const beforeCount = createdXhrs.length;
      const pending = c.streamSse("POST", "/sessions/s1/messages", { content: "hi" }, () => {});
      await new Promise((r) => setTimeout(r, 0));
      const activeXhr = createdXhrs[beforeCount];
      assert.equal(activeXhr.abortCount, 0);
      c.updateOptions({ gatewayUrl: "https://gw.example", authToken: nextToken });
      assert.equal(
        activeXhr.abortCount,
        1,
        "Different sub or orgId must immediately abort active RN XHR stream"
      );
      await assert.rejects(pending, { name: "AbortError" });
    }

    // 3. Fetch fallback also survives routine JWT refresh and aborts on different sub
    delete globalThis.XMLHttpRequest;
    const cap = [];
    globalThis.fetch = createAbortAwareFetch(cap);
    const rnFetch = new OrrenNativeClient({
      gatewayUrl: "https://gw.example",
      authToken: tokenA1,
    });
    const fetchStream = rnFetch.streamSse(
      "POST",
      "/sessions/s1/messages",
      { content: "hi" },
      () => {}
    );
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(cap[0].signal.aborted, false);
    rnFetch.updateOptions({ gatewayUrl: "https://gw.example", authToken: tokenA2 });
    assert.equal(
      cap[0].signal.aborted,
      false,
      "Routine same-user JWT refresh must NOT abort active RN fetch stream"
    );
    rnFetch.updateOptions({ gatewayUrl: "https://gw.example", authToken: tokenDiffSub });
    assert.equal(
      cap[0].signal.aborted,
      true,
      "Different sub must immediately abort active RN fetch stream"
    );
    await assert.rejects(fetchStream, { name: "AbortError" });
  } finally {
    globalThis.fetch = origFetch;
    if (origXhr === undefined) delete globalThis.XMLHttpRequest;
    else globalThis.XMLHttpRequest = origXhr;
  }
});

test("Web OrrenRestClient stale-epoch forceRefresh aborts without wiping new identity token cache or minting", async () => {
  const { OrrenRestClient } = await import(pathToFileURL(webDistEsm).href);
  const origFetch = globalThis.fetch;
  const futureExp = Date.now() + 10 * 60 * 1000;
  const tokA = makeJwt({ sub: "user_a", orgId: "org_1", exp: Math.floor(futureExp / 1000) });
  const tokB = makeJwt({ sub: "user_b", orgId: "org_1", exp: Math.floor(futureExp / 1000) });

  try {
    // 1. getClientToken path: Epoch-0 forceRefresh settling after switch to Identity B
    let releaseA;
    const deferredA = new Promise((resolve) => {
      releaseA = resolve;
    });
    let bCalls = 0;
    const clientA = new OrrenRestClient({
      gatewayUrl: "https://gw.example",
      userId: "user_a",
      getClientToken: async () => deferredA,
    });
    const staleForced = clientA.resolveBearerToken(true);
    clientA.updateOptions({
      gatewayUrl: "https://gw.example",
      userId: "user_b",
      getClientToken: async () => {
        bCalls += 1;
        return { token: tokB, expiresAt: futureExp };
      },
    });
    assert.equal(await clientA.resolveBearerToken(false), tokB);
    assert.equal(bCalls, 1);

    releaseA({ token: tokA, expiresAt: futureExp });
    await assert.rejects(staleForced, { name: "AbortError" });
    assert.equal(bCalls, 1, "Stale epoch must not trigger spurious token mint for Identity B");
    assert.equal(
      await clientA.resolveBearerToken(false),
      tokB,
      "Identity B cached token must remain intact"
    );
    assert.equal(bCalls, 1, "Identity B cached token must still be served from cache");

    // 2. publicEmbedId path: aborting fetch (catch path) and delayed fetch (post-response path)
    let embBFetches = 0;
    let releaseSlowEmbA;
    let embAMode = "abort";
    globalThis.fetch = (url, init = {}) => {
      const u = String(url);
      if (u.includes("/embed/public/emb_a/token")) {
        if (embAMode === "abort") {
          return new Promise((_resolve, reject) => {
            const onAbort = () => {
              const err = new Error("Aborted");
              err.name = "AbortError";
              reject(err);
            };
            if (init.signal?.aborted) onAbort();
            else init.signal?.addEventListener("abort", onAbort, { once: true });
          });
        }
        return new Promise((resolve) => {
          releaseSlowEmbA = () =>
            resolve(
              new Response(JSON.stringify({ token: tokA, expiresAt: futureExp }), {
                status: 200,
                headers: { "content-type": "application/json" },
              })
            );
        });
      }
      if (u.includes("/embed/public/emb_b/token")) {
        embBFetches += 1;
        return Promise.resolve(
          new Response(JSON.stringify({ token: tokB, expiresAt: futureExp }), {
            status: 200,
            headers: { "content-type": "application/json" },
          })
        );
      }
      throw new Error(`Unexpected fetch URL: ${u}`);
    };

    // 2a. publicEmbedId catch (err) path when signal aborts on identity switch
    const pubAbortClient = new OrrenRestClient({
      gatewayUrl: "https://gw.example",
      publicEmbedId: "emb_a",
    });
    const stalePubAbort = pubAbortClient.resolveBearerToken(true);
    await new Promise((r) => setTimeout(r, 0));
    pubAbortClient.updateOptions({
      gatewayUrl: "https://gw.example",
      publicEmbedId: "emb_b",
    });
    assert.equal(await pubAbortClient.resolveBearerToken(false), tokB);
    assert.equal(embBFetches, 1);
    await assert.rejects(stalePubAbort, { name: "AbortError" });
    assert.equal(embBFetches, 1, "Aborted publicEmbedId fetch must not trigger mint for Identity B");
    assert.equal(await pubAbortClient.resolveBearerToken(false), tokB);
    assert.equal(embBFetches, 1, "Identity B publicEmbedId cache must remain intact");

    // 2b. publicEmbedId post-response path when fetch resolves after identity switch
    embAMode = "slow";
    embBFetches = 0;
    const pubSlowClient = new OrrenRestClient({
      gatewayUrl: "https://gw.example",
      publicEmbedId: "emb_a",
    });
    const stalePubSlow = pubSlowClient.resolveBearerToken(true);
    await new Promise((r) => setTimeout(r, 0));
    pubSlowClient.updateOptions({
      gatewayUrl: "https://gw.example",
      publicEmbedId: "emb_b",
    });
    assert.equal(await pubSlowClient.resolveBearerToken(false), tokB);
    assert.equal(embBFetches, 1);
    releaseSlowEmbA();
    await assert.rejects(stalePubSlow, { name: "AbortError" });
    assert.equal(embBFetches, 1, "Late publicEmbedId response must not trigger mint for Identity B");
    assert.equal(await pubSlowClient.resolveBearerToken(false), tokB);
    assert.equal(embBFetches, 1, "Identity B publicEmbedId cache must remain intact after late response");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("RN OrrenNativeClient stale-epoch forceRefresh aborts without wiping cache or invoking stale getClientToken after attestation", async () => {
  const { OrrenNativeClient } = await loadRnClientMod();
  const futureExp = Date.now() + 10 * 60 * 1000;
  const rnTokA = makeJwt({ sub: "rn_a", orgId: "org_1", exp: Math.floor(futureExp / 1000) });
  const rnTokB = makeJwt({ sub: "rn_b", orgId: "org_1", exp: Math.floor(futureExp / 1000) });

  // 1. Epoch-0 forceRefresh=true settling after updateOptions switched to Identity B
  let releaseRnA;
  const deferredRnA = new Promise((resolve) => {
    releaseRnA = resolve;
  });
  let bCalls = 0;
  const client = new OrrenNativeClient({
    gatewayUrl: "https://gw.example",
    userId: "rn_a",
    getClientToken: async () => deferredRnA,
  });
  const staleForced = client.resolveAccessToken(true);
  client.updateOptions({
    gatewayUrl: "https://gw.example",
    userId: "rn_b",
    getClientToken: async () => {
      bCalls += 1;
      return { token: rnTokB, expiresAt: futureExp };
    },
  });
  assert.equal(await client.resolveAccessToken(false), rnTokB);
  assert.equal(bCalls, 1);

  releaseRnA({ token: rnTokA, expiresAt: futureExp });
  await assert.rejects(staleForced, { name: "AbortError" });
  assert.equal(bCalls, 1, "Stale epoch must not trigger spurious token mint for Identity B");
  assert.equal(
    await client.resolveAccessToken(false),
    rnTokB,
    "Identity B cached token must remain intact"
  );
  assert.equal(bCalls, 1, "Identity B cached token must still be served from cache");

  // 2. useMobileAttestation=true: identity switch during ensureAttestedDevice never calls stale getClientToken
  let releaseEnsureKey;
  const ensureKeyDeferred = new Promise((resolve) => {
    releaseEnsureKey = resolve;
  });
  let staleGetTokenCalls = 0;
  let nextGetTokenCalls = 0;
  const attestClient = new OrrenNativeClient({
    gatewayUrl: "https://gw.example",
    userId: "rn_att_a",
    embedId: "emb_att_a",
    useMobileAttestation: true,
    storage: {
      getItem: async () => "key_att_a",
      setItem: async () => {},
      removeItem: async () => {},
    },
    attestationProvider: {
      platform: "ios",
      ensureDeviceKey: async () => ensureKeyDeferred,
      attest: async () => ({}),
      signChallenge: async () => "sig",
      createPoPHeader: async () => "pop",
    },
    getClientToken: async () => {
      staleGetTokenCalls += 1;
      return { token: rnTokA, expiresAt: futureExp };
    },
  });

  const staleAttestResolve = attestClient.resolveAccessToken(true);
  await new Promise((r) => setTimeout(r, 0));

  attestClient.updateOptions({
    gatewayUrl: "https://gw.example",
    userId: "rn_att_b",
    embedId: "emb_att_b",
    useMobileAttestation: false,
    getClientToken: async () => {
      nextGetTokenCalls += 1;
      return { token: rnTokB, expiresAt: futureExp };
    },
  });

  assert.equal(await attestClient.resolveAccessToken(false), rnTokB);
  assert.equal(nextGetTokenCalls, 1);

  releaseEnsureKey({ keyId: "key_att_a", jkt: "jkt_att_a" });
  await assert.rejects(staleAttestResolve, { name: "AbortError" });
  assert.equal(
    staleGetTokenCalls,
    0,
    "Stale getClientTokenFn must never be invoked after identity switch during ensureAttestedDevice"
  );
  assert.equal(nextGetTokenCalls, 1);
  assert.equal(await attestClient.resolveAccessToken(false), rnTokB);
  assert.equal(nextGetTokenCalls, 1);
});

function createMockStorage() {
  const store = new Map();
  const calls = { get: [], set: [], remove: [] };
  return {
    store,
    calls,
    adapter: {
      getItem: async (k) => {
        calls.get.push(k);
        return store.has(k) ? store.get(k) : null;
      },
      setItem: async (k, v) => {
        calls.set.push([k, v]);
        store.set(k, v);
      },
      removeItem: async (k) => {
        calls.remove.push(k);
        store.delete(k);
      },
    },
  };
}

test("RN useNativeConfigAndLimits forwards adapters.storage into OrrenNativeClient and persists attestation markers", async () => {
  const rt = createReconcilingReactRuntime();
  globalThis.__rnStorageFwdHooks = rt.hooks;
  const capturedProviderStorages = [];
  globalThis.__rnStorageFwdCreateProvider = (storage) => {
    capturedProviderStorages.push(storage);
    return {
      platform: "ios",
      isSupported: async () => true,
      ensureDeviceKey: async (embedId) => {
        const keyStorageKey = `orren_ios_attest_key_${embedId}`;
        const existing = await storage?.getItem(keyStorageKey);
        if (existing) return { keyId: existing };
        const generated = `key_${embedId}_1`;
        await storage?.setItem(keyStorageKey, generated);
        return { keyId: generated };
      },
      attest: async () => ({ attestationObject: "attest_obj_1" }),
      signChallenge: async () => "sig_1",
      createPoPHeader: async () => "pop_1",
    };
  };

  const origFetch = globalThis.fetch;
  const fetchCalls = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    fetchCalls.push(u);
    if (u.includes("/embed/configs/")) {
      return new Response(JSON.stringify({ config: {}, allowedAgents: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (u.endsWith("/challenge")) {
      return new Response(JSON.stringify({ challenge: "chal_1" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (u.endsWith("/attest")) {
      return new Response(
        JSON.stringify({
          token: "tok_attested_1",
          expiresAt: Date.now() + 300_000,
          keyId: "key_emb_mobile_1_1",
          requirePoP: true,
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    return new Response(JSON.stringify({ allowed: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    const { useNativeConfigAndLimits } = await loadBundledTs(
      ["ui-studio-react-native", "src", "context", "hooks", "use-native-config-and-limits.ts"],
      [
        makeReconcilerStubPlugin("__rnStorageFwdHooks", {
          "^react-native$":
            "export const Linking = { openURL: async () => {} }; export const useColorScheme = () => 'light'; export const Platform = { OS: 'ios', select: (obj) => obj.ios ?? obj.default };",
          "native-attestation$":
            "export const createNativeAttestationProvider = (storage) => globalThis.__rnStorageFwdCreateProvider(storage);",
        }),
      ]
    );

    const adapterStorageA = createMockStorage();
    const adapterStorageB = createMockStorage();
    const explicitClientStorage = createMockStorage();
    let capturedEnv = null;

    function Host(props) {
      capturedEnv = useNativeConfigAndLimits({
        clientOpts: props.clientOpts,
        authIdentityKey: props.authIdentityKey,
        customAdapters: props.customAdapters,
        designPreview: true,
        selectedAgentId: null,
        setAgents: () => {},
        setSelectedAgentId: () => {},
        setError: () => {},
      });
      return null;
    }

    // 1. adapters.storage is forwarded to OrrenNativeClient & createNativeAttestationProvider
    rt.render(
      rt.hooks.jsx(Host, {
        clientOpts: { gatewayUrl: "https://gw.example", mobileEmbedId: "emb_mobile_1" },
        authIdentityKey: "mobile_id_1",
        customAdapters: { storage: adapterStorageA.adapter },
      })
    );
    assert.equal(capturedProviderStorages.length, 1);
    assert.equal(
      capturedProviderStorages[0],
      adapterStorageA.adapter,
      "adapters.storage must be wired into OrrenNativeClient and createNativeAttestationProvider"
    );

    // 2. First attestation persists both keyId and attested marker to adapterStorageA
    const firstAttest = await capturedEnv.client.ensureAttestedDevice();
    assert.equal(firstAttest.keyId, "key_emb_mobile_1_1");
    assert.equal(
      adapterStorageA.store.get("orren_ios_attest_key_emb_mobile_1"),
      "key_emb_mobile_1_1"
    );
    assert.equal(
      adapterStorageA.store.get("orren_attested_ok_emb_mobile_1"),
      "key_emb_mobile_1_1",
      "Attestation marker must be persisted to the forwarded storage adapter"
    );
    assert.equal(
      fetchCalls.filter((u) => u.endsWith("/attest")).length,
      1
    );

    // 3. Simulated cold restart with same adapters.storage skips re-attestation via persisted marker
    rt.unmount();
    rt.render(
      rt.hooks.jsx(Host, {
        clientOpts: { gatewayUrl: "https://gw.example", mobileEmbedId: "emb_mobile_1" },
        authIdentityKey: "mobile_id_1",
        customAdapters: { storage: adapterStorageA.adapter },
      })
    );
    const coldRestartAttest = await capturedEnv.client.ensureAttestedDevice();
    assert.equal(coldRestartAttest.keyId, "key_emb_mobile_1_1");
    assert.equal(
      fetchCalls.filter((u) => u.endsWith("/attest")).length,
      1,
      "Persisted attestation marker must prevent redundant re-attestation after cold restart"
    );

    // 4. Updating adapters.storage propagates to client.updateOptions & createNativeAttestationProvider
    rt.render(
      rt.hooks.jsx(Host, {
        clientOpts: { gatewayUrl: "https://gw.example", mobileEmbedId: "emb_mobile_1" },
        authIdentityKey: "mobile_id_1",
        customAdapters: { storage: adapterStorageB.adapter },
      })
    );
    assert.equal(
      capturedProviderStorages[capturedProviderStorages.length - 1],
      adapterStorageB.adapter,
      "Updating adapters.storage must update the active OrrenNativeClient storage adapter"
    );

    // 5. Explicit clientOpts.storage takes precedence over adapters.storage
    rt.render(
      rt.hooks.jsx(Host, {
        clientOpts: {
          gatewayUrl: "https://gw.example",
          mobileEmbedId: "emb_mobile_1",
          storage: explicitClientStorage.adapter,
        },
        authIdentityKey: "mobile_id_1",
        customAdapters: { storage: adapterStorageB.adapter },
      })
    );
    assert.equal(
      capturedProviderStorages[capturedProviderStorages.length - 1],
      explicitClientStorage.adapter,
      "Explicit clientOpts.storage must take precedence over adapters.storage"
    );
  } finally {
    rt.unmount();
    globalThis.fetch = origFetch;
    delete globalThis.__rnStorageFwdHooks;
    delete globalThis.__rnStorageFwdCreateProvider;
  }
});

test("Standalone OrrenArtifactPanel forwards authIdentityKey to MetaBar, ShareDrawer, and HistoryDrawer", async () => {
  const rt = createReconcilingReactRuntime();
  globalThis.__artPanelFwdHooks = rt.hooks;
  const captured = {
    header: null,
    metaBar: [],
    shareDrawer: [],
    historyDrawer: [],
  };
  globalThis.__artPanelFwdCap = captured;

  const sampleArtifact = {
    _id: "art_1",
    type: "page",
    title: "Design Doc",
    revision: 3,
    markdown: "# Hello",
    path: "/Design Doc",
    folderId: null,
    tags: ["spec"],
    comments: [],
    presence: [],
    shares: [],
    orgShareRole: "none",
    publicAccess: "off",
    publicShareToken: null,
  };
  globalThis.__artPanelFwdArtifact = sampleArtifact;

  const { OrrenArtifactPanel } = await loadBundledTs(
    ["ui-studio", "src", "components", "primitives", "orren-artifact-panel.tsx"],
    [
      makeReconcilerStubPlugin("__artPanelFwdHooks", {
        "^clsx$": "export const clsx = (...a) => a.filter(Boolean).join(' '); export default clsx;",
        "^tailwind-merge$": "export const twMerge = (s) => s;",
        "^lucide-react$": "export const AlertTriangle = () => null; export const Loader2 = () => null;",
        "orren-provider$": "export const useOptionalOrren = () => null;",
        "orren-document-editor$": "export const OrrenDocumentEditor = () => null;",
        "parts/artifact-panel-image$": "export const ArtifactImageView = () => null;",
        "parts/artifact-panel-comments$": "export const ArtifactCommentsSidebar = () => null;",
        "parts/artifact-panel-hooks$": `
          export const useArtifactPanelDocument = () => ({
            artifact: globalThis.__artPanelFwdArtifact,
            loading: false,
            error: null,
            setError: () => {},
            titleDraft: "Design Doc",
            setTitleDraft: () => {},
            handleTitleBlur: async () => {},
            markdownDraft: "# Hello",
            baseRevision: 3,
            canEdit: true,
            canComment: true,
            isOwner: true,
            saveState: "idle",
            conflictData: null,
            latestDraftRef: { current: "# Hello" },
            handleMarkdownChange: () => {},
            commitPageSave: async () => {},
            loadArtifact: async () => {},
          });
          export const useArtifactPanelSyncEffects = () => ({ imageObjectUrl: null });
          export const useArtifactPanelComments = () => ({
            commentFilter: "open",
            setCommentFilter: () => {},
            rootComments: [],
            visibleRootComments: [],
            repliesByParent: new Map(),
            openComments: [],
            addressedComments: [],
            activeCommentId: null,
            setActiveCommentId: () => {},
            pendingAnchor: null,
            setPendingAnchor: () => {},
            newCommentBody: "",
            setNewCommentBody: () => {},
            handleCreateComment: async () => {},
            replyDrafts: {},
            setReplyDrafts: () => {},
            handleReplyComment: async () => {},
            selectedCommentIds: [],
            setSelectedCommentIds: () => {},
            batchInstruction: "",
            setBatchInstruction: () => {},
            sendingToAgent: false,
            handleAcceptAllAddressed: async () => {},
            handleToggleCommentStatus: async () => {},
            handleSendCommentsToAgent: async () => {},
            navigateComment: () => {},
          });
        `,
        "parts/artifact-panel-header$": `
          export const ArtifactPanelHeader = (props) => {
            globalThis.__artPanelFwdCap.header = props;
            return null;
          };
          export const ArtifactPanelMetaBar = (props) => {
            globalThis.__artPanelFwdCap.metaBar.push(props);
            return null;
          };
          export const ArtifactPanelConflictBanner = () => null;
        `,
        "parts/artifact-panel-share$": `
          export const ArtifactPanelShareDrawer = (props) => {
            globalThis.__artPanelFwdCap.shareDrawer.push(props);
            return null;
          };
        `,
        "parts/artifact-panel-history$": `
          export const ArtifactPanelHistoryDrawer = (props) => {
            globalThis.__artPanelFwdCap.historyDrawer.push(props);
            return null;
          };
        `,
      }),
    ],
    { jsx: "automatic" }
  );

  try {
    const mockClient = {
      getArtifactImageUrl: (id) => `https://gw.example/artifacts/${id}/image`,
    };
    const renderPanel = (authIdentityKey) =>
      rt.render(
        rt.hooks.jsx(OrrenArtifactPanel, {
          artifactId: "art_1",
          client: mockClient,
          authIdentityKey,
        })
      );

    // 1. Mount standalone outside OrrenProvider with user A identity
    renderPanel("standalone_user_a");
    assert.ok(captured.header);

    // Open MetaBar (tags), ShareDrawer, and HistoryDrawer one by one
    captured.header.onToggleTags();
    renderPanel("standalone_user_a");
    assert.equal(captured.metaBar.length, 1);
    assert.equal(
      captured.metaBar[0].authIdentityKey,
      "standalone_user_a",
      "ArtifactPanelMetaBar must receive forwarded authIdentityKey"
    );

    captured.header.onToggleShare();
    renderPanel("standalone_user_a");
    assert.equal(captured.shareDrawer.length, 1);
    assert.equal(
      captured.shareDrawer[0].authIdentityKey,
      "standalone_user_a",
      "ArtifactPanelShareDrawer must receive forwarded authIdentityKey"
    );

    captured.header.onToggleHistory();
    renderPanel("standalone_user_a");
    assert.equal(captured.historyDrawer.length, 1);
    assert.equal(
      captured.historyDrawer[0].authIdentityKey,
      "standalone_user_a",
      "ArtifactPanelHistoryDrawer must receive forwarded authIdentityKey"
    );

    // 2. Switching authIdentityKey resets drawers and forwards the new identity when reopened
    renderPanel("standalone_user_b");
    renderPanel("standalone_user_b");
    assert.equal(captured.header.showTags, false);
    assert.equal(captured.header.showShare, false);
    assert.equal(captured.header.showHistory, false);

    captured.header.onToggleTags();
    renderPanel("standalone_user_b");
    assert.equal(
      captured.metaBar[captured.metaBar.length - 1].authIdentityKey,
      "standalone_user_b"
    );

    captured.header.onToggleShare();
    renderPanel("standalone_user_b");
    assert.equal(
      captured.shareDrawer[captured.shareDrawer.length - 1].authIdentityKey,
      "standalone_user_b"
    );

    captured.header.onToggleHistory();
    renderPanel("standalone_user_b");
    assert.equal(
      captured.historyDrawer[captured.historyDrawer.length - 1].authIdentityKey,
      "standalone_user_b"
    );
  } finally {
    rt.unmount();
    delete globalThis.__artPanelFwdHooks;
    delete globalThis.__artPanelFwdCap;
    delete globalThis.__artPanelFwdArtifact;
  }
});

function makeProviderValueParts({ mode, hasLiveCredentials, client }) {
  const noop = () => {};
  const asyncNoop = async () => {};
  const asyncNull = async () => null;
  return {
    props: {},
    mode,
    authIdentityKey: "user_1",
    readOnly: false,
    persistentMode: false,
    core: {
      activeSessionId: null,
      activeSessionDoc: null,
      activeAgentVersion: null,
      steps: [],
      stepsLoading: false,
      isRunning: false,
      isCompacting: false,
      streamingThinking: "",
      streamingText: "",
      liveTools: [],
      pendingApprovals: [],
      resolvingApprovalId: null,
      pendingQuestions: [],
      resolvingQuestionId: null,
      sessionFeedbackList: [],
      pendingAttachments: [],
      sessionFiles: [],
      messageQueue: { paused: false, pauseReason: null, items: [] },
      editingQueuedMessage: null,
      error: null,
      setError: noop,
    },
    env: {
      hasLiveCredentials,
      config: {},
      agents: [],
      effectiveSelectedAgentId: null,
      selectedAgent: null,
      cssVars: {},
      clientRef: { current: client },
      endUserStatus: null,
      limitError: null,
      refreshEndUserStatus: asyncNull,
    },
    artifacts: {
      activeArtifactId: null,
      artifactRefreshSignal: 0,
      artifactOpenSignal: 0,
      openArtifact: noop,
      closeArtifact: noop,
    },
    databases: {
      activeDatabaseId: null,
      activeTableId: null,
      databaseRefreshSignal: 0,
      databaseOpenSignal: 0,
      openDatabase: noop,
      closeDatabase: noop,
    },
    previewSim: { simulateStream: noop },
    stream: {
      steer: asyncNoop,
      cancel: asyncNoop,
      compactSession: asyncNoop,
      pauseSession: asyncNoop,
      updateMcpPlaceholders: asyncNoop,
      updateCliPlaceholders: asyncNoop,
      updateSessionContext: asyncNoop,
      refreshMcpConnectLink: asyncNull,
    },
    sess: {
      switchingAgent: false,
      sessions: [],
      hasHostList: false,
      sessionsLoading: false,
      sessionsHasMore: false,
      effectiveSessionsLoadingMore: false,
      loadMoreSessions: asyncNoop,
      archivedSessions: [],
      archivedSessionsExpanded: false,
      archivedSessionsLoading: false,
      archivedSessionsLoadingMore: false,
      archivedSessionsHasMore: false,
      showArchivedSessions: asyncNoop,
      hideArchivedSessions: noop,
      loadMoreArchivedSessions: asyncNoop,
      sessionSearch: "",
      setSessionSearch: noop,
      sessionArchiveFilter: "active",
      setSessionArchiveFilter: noop,
      archivingSessionId: null,
      refreshSessions: asyncNoop,
      refreshActiveSession: asyncNoop,
      selectSession: asyncNoop,
      selectAgent: asyncNoop,
      createNewSession: asyncNull,
      beginDraft: noop,
      sendFirstMessage: asyncNoop,
      archiveSession: asyncNull,
      unarchiveSession: asyncNull,
    },
    queueApi: {
      queueBusy: false,
      midRunDefaultOverride: null,
      setMidRunDefaultOverride: noop,
      enqueueMessage: asyncNoop,
      startEditingQueuedMessage: asyncNoop,
      saveEditingQueuedMessage: asyncNoop,
      cancelEditingQueuedMessage: asyncNoop,
      updateQueuedMessage: asyncNoop,
      deleteQueuedMessage: asyncNoop,
      clearMessageQueue: asyncNoop,
      reorderMessageQueue: asyncNoop,
      pauseMessageQueue: asyncNoop,
      resumeMessageQueue: asyncNoop,
      sendQueuedMessageNow: asyncNoop,
    },
    approvals: {
      sessionFeedback: null,
      messageFeedbackByStepId: {},
      submittingFeedbackKey: null,
      toolApprovalPreferences: [],
      toolApprovalPreferencesLoading: false,
      revokingPreferenceId: null,
      resolveToolApproval: asyncNoop,
      resolveUserQuestion: asyncNoop,
      submitFeedback: asyncNull,
      deleteFeedback: asyncNoop,
      refreshToolApprovalPreferences: asyncNoop,
      revokeToolApprovalPreference: asyncNoop,
    },
    memFiles: {
      uploadingFile: false,
      uploadAttachment: asyncNoop,
      removeAttachment: asyncNoop,
      refreshSessionFiles: asyncNoop,
      deleteSessionFile: asyncNoop,
      getMemoryOverview: async () => ({}),
      listMemoryFiles: async () => ({}),
      readMemoryFile: async () => ({}),
      writeMemoryFile: async () => ({}),
      deleteMemoryFile: async () => ({}),
      gallery: {
        downloadSessionFile: asyncNoop,
        filePreviewUrls: {},
        filePreviewErrors: {},
        requestFilePreviewUrl: asyncNull,
        galleryState: null,
        openImageGallery: noop,
        closeImageGallery: noop,
        setGalleryIndex: noop,
      },
    },
    persistent: {
      effectivePersistentPayload: {
        started: [],
        available: [],
        allowedEnvironments: [],
        canSwitchEnvironment: false,
        computer: { status: "stopped" },
      },
      persistentLoading: false,
      openingPersistentAgentId: null,
      computerActionBusy: false,
      activePersistentThread: null,
      computerViewerOpen: false,
      setComputerViewerOpen: noop,
      refreshPersistentAgents: asyncNoop,
      openPersistentAgent: asyncNull,
      switchPersistentEnvironment: asyncNoop,
      hidePersistentAgent: asyncNoop,
      resetPersistentAgent: asyncNull,
      wakeComputer: asyncNoop,
      pauseComputer: asyncNoop,
      resetComputer: asyncNoop,
      createDisplayTicket: asyncNull,
    },
    activeSession: null,
    resolvedAgent: { name: "Assistant" },
    resolvedUser: { name: "User" },
    isAnonymousUser: false,
    agentNamesById: {},
    sendMessageWithOverride: asyncNoop,
    sendArtifactCommentsToAgent: asyncNoop,
  };
}

test("buildProviderContextValue exposes client only in live mode with live credentials", async () => {
  const { buildProviderContextValue } = await loadBundledTs(
    ["ui-studio", "src", "context", "hooks", "build-provider-value.ts"],
    []
  );
  const fakeClient = { id: "live-client" };

  // Preview mode must expose client: null even if credentials/clientRef exist
  const previewWithCreds = buildProviderContextValue(
    makeProviderValueParts({ mode: "preview", hasLiveCredentials: true, client: fakeClient })
  );
  assert.equal(previewWithCreds.client, null);

  const previewWithoutCreds = buildProviderContextValue(
    makeProviderValueParts({ mode: "preview", hasLiveCredentials: false, client: fakeClient })
  );
  assert.equal(previewWithoutCreds.client, null);

  // Live mode without credentials must expose client: null
  const liveWithoutCreds = buildProviderContextValue(
    makeProviderValueParts({ mode: "live", hasLiveCredentials: false, client: fakeClient })
  );
  assert.equal(liveWithoutCreds.client, null);

  // Live mode with credentials must expose the active client instance
  const liveWithCreds = buildProviderContextValue(
    makeProviderValueParts({ mode: "live", hasLiveCredentials: true, client: fakeClient })
  );
  assert.equal(liveWithCreds.client, fakeClient);
});

test("OrrenSessionHeader handles createArtifactPage rejection cleanly and respects isAuthInvalidated", async () => {
  const rt = createReconcilingReactRuntime();
  globalThis.__sessionHdrHooks = rt.hooks;
  const ctxState = { current: null };
  globalThis.__sessionHdrCtx = ctxState;

  const { OrrenSessionHeader } = await loadBundledTs(
    ["ui-studio", "src", "components", "primitives", "orren-session-header.tsx"],
    [
      makeReconcilerStubPlugin("__sessionHdrHooks", {
        "^clsx$": "export const clsx = (...a) => a.filter(Boolean).join(' '); export default clsx;",
        "^tailwind-merge$": "export const twMerge = (s) => s;",
        "^lucide-react$": `
          const Icon = () => null;
          export const Archive = Icon;
          export const ArchiveRestore = Icon;
          export const EllipsisVertical = Icon;
          export const FileText = Icon;
          export const FolderOpen = Icon;
          export const Image = Icon;
          export const Loader2 = Icon;
          export const Menu = Icon;
          export const Paperclip = Icon;
          export const Plus = Icon;
          export const Search = Icon;
          export const Sparkles = Icon;
          export const Table2 = Icon;
          export const Users = Icon;
          export const X = Icon;
        `,
        "orren-provider$": "export const useOrren = () => globalThis.__sessionHdrCtx.current;",
        "orren-token-badge$": "export const OrrenTokenBadge = () => null;",
        "orren-session-files$": "export const OrrenSessionFiles = () => null;",
        "orren-tool-permissions-popover$": "export const OrrenToolPermissionsPopover = () => null;",
        "orren-session-feedback-popover$": "export const OrrenSessionFeedbackPopover = () => null;",
        "orren-memory-drawer$": "export const OrrenMemoryButton = () => null;",
      }),
    ],
    { jsx: "automatic" }
  );

  function findAllFibers(fiber, predicate, out = []) {
    if (!fiber) return out;
    if (predicate(fiber)) out.push(fiber);
    for (const child of fiber.children) findAllFibers(child, predicate, out);
    return out;
  }

  function hasTextChild(children, needle) {
    if (typeof children === "string") return children.includes(needle);
    if (Array.isArray(children)) return children.some((c) => hasTextChild(c, needle));
    if (children && typeof children === "object" && children.props) {
      return hasTextChild(children.props.children, needle);
    }
    return false;
  }

  try {
    const openedArtifactIds = [];
    let authInvalidated = false;
    let createCalls = 0;
    let createBehavior = async () => ({ artifact: { _id: "art_new_1" } });

    const mockClient = {
      isAuthInvalidated: () => authInvalidated,
      listArtifactsWorkspace: async () => ({ artifacts: [], sharedWithMe: [] }),
      createArtifactPage: async (payload) => {
        createCalls += 1;
        return createBehavior(payload);
      },
    };

    const makeCtx = (clientOverride) => ({
      authIdentityKey: "user_a",
      config: {
        layout: { showHeader: true },
        behavior: {
          allowArtifacts: true,
          allowFileUploads: false,
          allowSessionArchive: false,
          tokenUsageDisplay: "none",
        },
      },
      readOnly: false,
      persistentMode: false,
      resolvedAgent: { name: "Assistant" },
      activeSession: null,
      sessionFiles: [],
      isRunning: false,
      pendingApprovals: [],
      pendingQuestions: [],
      archivingSessionId: null,
      createNewSession: async () => null,
      archiveSession: async () => null,
      unarchiveSession: async () => null,
      isAnonymousUser: false,
      client: clientOverride,
      activeArtifactId: null,
      openArtifact: (id) => openedArtifactIds.push(id),
      closeArtifact: () => {},
    });

    // 1. When client is null (e.g. preview mode), Artifacts button is not rendered
    ctxState.current = makeCtx(null);
    let root = rt.render(rt.hooks.jsx(OrrenSessionHeader, {}));
    const artifactsBtnWhenNull = findAllFibers(
      root,
      (f) => f.type === "button" && f.lastElement?.props?.title === "Open Artifacts side panel"
    );
    assert.equal(artifactsBtnWhenNull.length, 0);

    // 2. Render with live client and open the Artifacts popover
    ctxState.current = makeCtx(mockClient);
    root = rt.render(rt.hooks.jsx(OrrenSessionHeader, {}));
    const artifactsBtn = findAllFibers(
      root,
      (f) => f.type === "button" && f.lastElement?.props?.title === "Open Artifacts side panel"
    )[0];
    assert.ok(artifactsBtn, "Expected Artifacts trigger button when client is present");
    artifactsBtn.lastElement.props.onClick();
    root = rt.render(rt.hooks.jsx(OrrenSessionHeader, {}));

    const getNewPageBtn = () =>
      findAllFibers(
        root,
        (f) => f.type === "button" && hasTextChild(f.lastElement?.props?.children, "New Page")
      )[0];

    // 3. When isAuthInvalidated() is true before click, createArtifactPage is skipped
    authInvalidated = true;
    const newPageBtn1 = getNewPageBtn();
    assert.ok(newPageBtn1, "Expected New Page button inside open popover");
    await newPageBtn1.lastElement.props.onClick();
    assert.equal(createCalls, 0);
    assert.deepEqual(openedArtifactIds, []);

    // 4. When createArtifactPage rejects, handler catches error and does not throw unhandled rejection
    authInvalidated = false;
    createBehavior = async () => {
      throw new Error("Network failure");
    };
    await assert.doesNotReject(() => newPageBtn1.lastElement.props.onClick());
    assert.equal(createCalls, 1);
    assert.deepEqual(openedArtifactIds, []);

    // 5. When auth is invalidated while createArtifactPage is in-flight, openArtifact is skipped
    createBehavior = async () => {
      authInvalidated = true;
      return { artifact: { _id: "art_stale" } };
    };
    await newPageBtn1.lastElement.props.onClick();
    assert.equal(createCalls, 2);
    assert.deepEqual(openedArtifactIds, []);

    // 6. Normal live flow succeeds and opens created artifact
    authInvalidated = false;
    createBehavior = async () => ({ artifact: { _id: "art_ok_1" } });
    await newPageBtn1.lastElement.props.onClick();
    assert.equal(createCalls, 3);
    assert.deepEqual(openedArtifactIds, ["art_ok_1"]);
  } finally {
    rt.unmount();
    delete globalThis.__sessionHdrHooks;
    delete globalThis.__sessionHdrCtx;
  }
});

test("useArtifactPanelComments guards auth invalidation, unmount cleanup, and catches comment mutation rejections", async () => {
  const rt = createReconcilingReactRuntime();
  globalThis.__artCommentGuardHooks = rt.hooks;
  const { useArtifactPanelComments } = await loadBundledTs(
    ["ui-studio", "src", "components", "primitives", "parts", "artifact-panel-hooks.ts"],
    [makeReconcilerStubPlugin("__artCommentGuardHooks")]
  );

  const makeAbortErr = () => {
    const err = new Error("Aborted");
    err.name = "AbortError";
    return err;
  };

  try {
    let invalidated = false;
    const calls = [];
    const errors = [];
    let loadCalls = 0;
    let createImpl = async () => ({ comment: { _id: "c_new" } });
    let toggleImpl = async () => ({});
    let acceptImpl = async () => ({});
    let sendImpl = async () => {};

    const client = {
      isAuthInvalidated: () => invalidated,
      createArtifactComment: async (...args) => {
        calls.push(["create", ...args]);
        return createImpl(...args);
      },
      updateArtifactCommentStatus: async (...args) => {
        calls.push(["toggle", ...args]);
        return toggleImpl(...args);
      },
      acceptAllAddressedArtifactComments: async (...args) => {
        calls.push(["acceptAll", ...args]);
        return acceptImpl(...args);
      },
    };
    const artifact = { _id: "art_1", type: "page", title: "Spec", revision: 1, comments: [] };
    const sampleComment = { _id: "c_1", status: "open", body: "Fix this", authorName: "Alice" };
    let api = null;

    function Host() {
      api = useArtifactPanelComments({
        artifactId: "art_1",
        authIdentityKey: "user_a",
        artifact,
        client,
        bodyRef: { current: null },
        setShowComments: () => {},
        setMode: () => {},
        setError: (e) => {
          if (e) errors.push(e);
        },
        loadArtifact: async () => {
          loadCalls += 1;
        },
        onSendCommentsToAgent: async (payload) => {
          calls.push(["sendToAgent", payload.comments.length]);
          return sendImpl(payload);
        },
      });
      return null;
    }

    const rerender = () => rt.render(rt.hooks.jsx(Host, {}));
    rerender();
    api.setNewCommentBody("Hello comment");
    api.setReplyDrafts({ c_1: "Reply text" });
    rerender();

    // 1. Pre-invalidated client short-circuits all comment actions before issuing requests
    invalidated = true;
    await api.handleCreateComment();
    await api.handleReplyComment("c_1");
    await api.handleToggleCommentStatus("c_1", "resolved");
    await api.handleAcceptAllAddressed();
    await api.handleSendCommentsToAgent([sampleComment]);
    assert.equal(calls.length, 0);
    assert.equal(errors.length, 0);

    // 2. Normal errors are caught cleanly without unhandled promise rejections and reported via setError
    invalidated = false;
    toggleImpl = async () => { throw new Error("Toggle failed"); };
    acceptImpl = async () => { throw new Error("Accept failed"); };
    sendImpl = async () => { throw new Error("Send failed"); };
    await assert.doesNotReject(() => api.handleToggleCommentStatus("c_1", "resolved"));
    await assert.doesNotReject(() => api.handleAcceptAllAddressed());
    await assert.doesNotReject(() => api.handleSendCommentsToAgent([sampleComment]));
    rerender();
    assert.deepEqual(errors, ["Toggle failed", "Accept failed", "Send failed"]);
    assert.equal(api.sendingToAgent, false);

    // 3. AbortError and in-flight auth invalidation suppress error reporting and state updates
    errors.length = 0;
    createImpl = async () => { throw makeAbortErr(); };
    toggleImpl = async () => { throw makeAbortErr(); };
    acceptImpl = async () => { invalidated = true; throw new Error("Stale accept failure"); };
    sendImpl = async () => { invalidated = true; throw new Error("Stale send failure"); };
    await assert.doesNotReject(() => api.handleCreateComment());
    await assert.doesNotReject(() => api.handleToggleCommentStatus("c_1", "resolved"));
    await assert.doesNotReject(() => api.handleAcceptAllAddressed());
    invalidated = false;
    await assert.doesNotReject(() => api.handleSendCommentsToAgent([sampleComment]));
    assert.deepEqual(errors, []);
    assert.equal(loadCalls, 0);

    // 4. Unmount cleanup bumps commentReqSeqRef so late-resolving/rejecting requests are ignored cleanly
    invalidated = false;
    let resolveCreate;
    let rejectToggle;
    createImpl = () => new Promise((r) => { resolveCreate = () => r({ comment: { _id: "c_late" } }); });
    toggleImpl = () => new Promise((_, rej) => { rejectToggle = () => rej(new Error("Late toggle err")); });
    const pendingCreate = api.handleCreateComment();
    const pendingToggle = api.handleToggleCommentStatus("c_1", "resolved");
    rt.unmount();
    resolveCreate();
    rejectToggle();
    await assert.doesNotReject(() => Promise.all([pendingCreate, pendingToggle]));
    assert.equal(loadCalls, 0, "Unmounted comment request must not trigger loadArtifact");
    assert.deepEqual(errors, [], "Unmounted comment rejection must not report stale error");
  } finally {
    rt.unmount();
    delete globalThis.__artCommentGuardHooks;
  }
});

test("RN designPreview mode short-circuits interactions, stream steering, archive actions, and persistent agent selection", async () => {
  const rt = createReconcilingReactRuntime();
  globalThis.__rnPreviewGuardHooks = rt.hooks;
  const persistentCtx = { current: null };
  globalThis.__rnPreviewPersistentCtx = persistentCtx;

  const [{ useNativeInteractions }, { useNativeStream }, { useNativeSessions }, { OrrenPersistentAgentList }] =
    await Promise.all([
      loadBundledTs(
        ["ui-studio-react-native", "src", "context", "hooks", "use-native-interactions.ts"],
        [makeReconcilerStubPlugin("__rnPreviewGuardHooks")]
      ),
      loadBundledTs(
        ["ui-studio-react-native", "src", "context", "hooks", "use-native-stream.ts"],
        [makeReconcilerStubPlugin("__rnPreviewGuardHooks")]
      ),
      loadBundledTs(
        ["ui-studio-react-native", "src", "context", "hooks", "use-native-sessions.ts"],
        [makeReconcilerStubPlugin("__rnPreviewGuardHooks")]
      ),
      loadBundledTs(
        ["ui-studio-react-native", "src", "components", "primitives", "orren-persistent.tsx"],
        [
          makeReconcilerStubPlugin("__rnPreviewGuardHooks", {
            "^react-native$": `
              const h = globalThis.__rnPreviewGuardHooks;
              export const View = ({ children }) => children ?? null;
              export const Text = () => null;
              export const Pressable = ({ onPress, children }) => h.jsx("pressable", { onPress, children });
              export const FlatList = ({ data = [], renderItem }) => data.map((item, index) => renderItem({ item, index }));
            `,
            "orren-provider$": "export const useOrren = () => globalThis.__rnPreviewPersistentCtx.current;",
            "orren-session-header$": "export const OrrenSessionHeader = () => null;",
          }),
        ],
        { jsx: "automatic" }
      ),
    ]);

  try {
    const netCalls = [];
    const client = {
      isAuthInvalidated: () => false,
      getApiBaseUrl: () => "https://gw.example/v1",
      resolveToolApproval: async () => { netCalls.push("resolveToolApproval"); },
      resolveToolApprovalStream: async () => { netCalls.push("resolveToolApprovalStream"); },
      answerUserQuestion: async () => { netCalls.push("answerUserQuestion"); },
      resolveUserQuestionStream: async () => { netCalls.push("resolveUserQuestionStream"); },
      deleteSessionFile: async () => { netCalls.push("deleteSessionFile"); },
      steerSession: async () => { netCalls.push("steerSession"); },
      archiveSession: async () => { netCalls.push("archiveSession"); },
      unarchiveSession: async () => { netCalls.push("unarchiveSession"); },
      openPersistentAgent: async () => {
        netCalls.push("openPersistentAgent");
        return { session: { _id: "sess_live" } };
      },
    };

    let approvals = [{ _id: "appr_1", approvalId: "appr_1" }];
    let questions = [{ _id: "q_1", questionId: "q_1" }];
    let interactionsApi = null;
    let streamApi = null;
    let sessionsApi = null;

    function HooksHost() {
      const sessionEpochRef = rt.hooks.useRef(1);
      const streamAbortRef = rt.hooks.useRef(null);
      interactionsApi = useNativeInteractions({
        client,
        activeSessionId: "sess_preview",
        authIdentityKey: "preview_user",
        sessionEpochRef,
        designPreview: true,
        setPendingApprovals: (fn) => { approvals = typeof fn === "function" ? fn(approvals) : fn; },
        setPendingQuestions: (fn) => { questions = typeof fn === "function" ? fn(questions) : fn; },
        streamResumedTurn: async () => { netCalls.push("streamResumedTurn"); },
        loadSessionDetail: async () => { netCalls.push("loadSessionDetail"); },
        reportError: (err) => { netCalls.push(`reportError:${String(err)}`); },
      });
      streamApi = useNativeStream({
        client,
        authIdentityKey: "preview_user",
        config: { behavior: { streamingMode: "stream" } },
        readOnly: false,
        designPreview: true,
        agents: [],
        selectedAgentId: null,
        activeSessionId: "sess_preview",
        stepsLength: 0,
        streamAbortRef,
        sessionEpochRef,
        setActiveSessionId: () => {},
        setSessions: () => {},
        setSteps: () => {},
        setIsStreaming: () => {},
        setError: () => {},
        setPendingApprovals: () => {},
        setPendingQuestions: () => {},
        setQueue: () => {},
        loadSessionDetail: async () => { netCalls.push("stream.loadSessionDetail"); },
        refreshSessions: async () => { netCalls.push("stream.refreshSessions"); },
        reportError: (err) => { netCalls.push(`stream.reportError:${String(err)}`); },
      });
      sessionsApi = useNativeSessions({
        client,
        authIdentityKey: "preview_user",
        config: { layout: {} },
        designPreview: true,
        isStreaming: false,
        selectedAgentId: null,
        activeSessionId: "sess_preview",
        streamAbortRef,
        sessionEpochRef,
        setAgents: () => {},
        setSelectedAgentId: () => {},
        setActiveSessionId: () => {},
        setSteps: () => {},
        setIsStreaming: () => {},
        setError: () => {},
        setPendingApprovals: () => {},
        setPendingQuestions: () => {},
        setQueue: () => {},
        setEditingQueuedItem: () => {},
        reportError: (err) => { netCalls.push(`sessions.reportError:${String(err)}`); },
      });
      return null;
    }

    rt.render(rt.hooks.jsx(HooksHost, {}));
    await interactionsApi.resolveToolApproval("appr_1", "approve", "once");
    await interactionsApi.answerUserQuestion("q_1", [{ question: "Q", answer: "A" }]);
    await interactionsApi.deleteSessionFile("file_1");
    await streamApi.steerRun("Redirect run");
    await sessionsApi.archiveSession("sess_preview");
    await sessionsApi.unarchiveSession("sess_preview");
    assert.deepEqual(approvals, [], "resolveToolApproval must update local preview approvals");
    assert.deepEqual(questions, [], "answerUserQuestion must update local preview questions");

    // Verify OrrenPersistentAgentList short-circuits handleSelectPersistentAgent in designPreview mode
    const selectedAgents = [];
    persistentCtx.current = {
      authIdentityKey: "preview_user",
      client,
      designPreview: true,
      persistentAgents: [{ agentId: "agent_p1", agentName: "Helper" }],
      refreshPersistentAgents: async () => {},
      selectedAgentId: null,
      selectSession: async () => { netCalls.push("selectSession"); },
      theme: { radiusSm: 6, colors: { surface: "#fff", text: "#000", mutedText: "#666", primary: "#00f", border: "#ccc", background: "#fff" } },
    };
    const root = rt.render(
      rt.hooks.jsx(OrrenPersistentAgentList, {
        onSelectAgent: (id) => selectedAgents.push(id),
      })
    );
    const pressable = findFiberByType(root, (f) => f.type === "pressable");
    assert.ok(pressable, "Expected persistent agent Pressable item");
    await pressable.lastElement.props.onPress();
    assert.deepEqual(selectedAgents, []);
    assert.deepEqual(netCalls, [], "designPreview mode must issue zero live network calls");
  } finally {
    rt.unmount();
    delete globalThis.__rnPreviewGuardHooks;
    delete globalThis.__rnPreviewPersistentCtx;
  }
});

test("RN designPreview mode short-circuits useNativeQueue mutations both directly and via OrrenProvider", async () => {
  const rt = createReconcilingReactRuntime();
  globalThis.__rnQueuePreviewHooks = rt.hooks;
  const netCalls = [];
  const mockClient = {
    isAuthInvalidated: () => false,
    getApiBaseUrl: () => "https://gw.example/v1",
    uploadFile: async () => { netCalls.push("uploadFile"); return { _id: "f1" }; },
    enqueueMessage: async () => { netCalls.push("enqueueMessage"); return { queue: { paused: false, pauseReason: null, items: [] } }; },
    setQueuePaused: async () => { netCalls.push("setQueuePaused"); return { queue: { paused: true, pauseReason: null, items: [] } }; },
    sendQueuedMessageNow: async () => { netCalls.push("sendQueuedMessageNow"); return { queue: { paused: false, pauseReason: null, items: [] } }; },
    updateQueuedMessage: async () => { netCalls.push("updateQueuedMessage"); return { queue: { paused: false, pauseReason: null, items: [] } }; },
    deleteQueuedMessage: async () => { netCalls.push("deleteQueuedMessage"); return { queue: { paused: false, pauseReason: null, items: [] } }; },
    reorderQueue: async () => { netCalls.push("reorderQueue"); return { queue: { paused: false, pauseReason: null, items: [] } }; },
    clearQueue: async () => { netCalls.push("clearQueue"); return { queue: { paused: false, pauseReason: null, items: [] } }; },
  };
  globalThis.__rnQueuePreviewClient = mockClient;

  const [{ useNativeQueue }, { OrrenProvider, useOrren }] = await Promise.all([
    loadBundledTs(
      ["ui-studio-react-native", "src", "context", "hooks", "use-native-queue.ts"],
      [makeReconcilerStubPlugin("__rnQueuePreviewHooks")]
    ),
    loadBundledTs(
      ["ui-studio-react-native", "src", "context", "orren-provider.tsx"],
      [
        makeReconcilerStubPlugin("__rnQueuePreviewHooks", {
          "^react-native$":
            "export const Linking = { openURL: async () => {} }; export const useColorScheme = () => 'light'; export const View = () => null; export const Text = () => null; export const Pressable = () => null;",
          "orren-limit-banner$": "export const OrrenLimitBanner = () => null;",
          "use-native-config-and-limits$":
            "export const useNativeConfigAndLimits = () => ({ client: globalThis.__rnQueuePreviewClient, config: { layout: {}, identity: {}, behavior: {}, theme: {}, limitUi: {} }, theme: {}, adapters: {}, trustedOAuthOrigins: [], isLoadingConfig: false, endUserStatus: null, limitError: null, hardLockoutInfo: null, refreshEndUserStatus: async () => null, reportError: () => {} });",
          "use-native-sessions$":
            "export const useNativeSessions = () => ({ sessions: [], persistentAgents: [], setSessions: () => {}, loadSessionDetail: async () => {}, refreshSessions: async () => {} });",
          "use-native-stream$":
            "export const useNativeStream = () => ({ sendMessage: async () => {}, attachToRunStream: async () => {}, streamResumedTurn: async () => {}, resolveClientContext: async () => ({}) });",
          "use-native-interactions$":
            "export const useNativeInteractions = () => ({});",
        }),
      ],
      { jsx: "automatic" }
    ),
  ]);

  try {
    const sampleQueue = {
      paused: false,
      pauseReason: null,
      items: [{ _id: "q1", content: "First" }, { _id: "q2", content: "Second" }],
    };

    // 1. Direct useNativeQueue with designPreview: true
    let directApi = null;
    function DirectQueueHost() {
      const sessionEpochRef = rt.hooks.useRef(1);
      directApi = useNativeQueue({
        client: mockClient,
        authIdentityKey: "preview_user",
        designPreview: true,
        sessionEpochRef,
        activeSessionId: "sess_preview",
        queue: sampleQueue,
        setQueue: () => { netCalls.push("setQueue"); },
        setEditingQueuedItem: () => {},
        sendMessage: async () => { netCalls.push("sendMessage"); },
        attachToRunStream: async () => { netCalls.push("attachToRunStream"); },
        resolveClientContext: async () => ({}),
        reportError: (e) => { netCalls.push(`reportError:${String(e)}`); },
      });
      return null;
    }
    rt.render(rt.hooks.jsx(DirectQueueHost, {}));
    await directApi.enqueueMessage("Queued", [{ uri: "file:///a.txt", name: "a.txt", type: "text/plain", size: 1 }]);
    await directApi.toggleQueuePaused();
    await directApi.sendQueuedMessageNow("q1");
    await directApi.saveEditedQueuedMessage("q1", "Edited");
    await directApi.deleteQueuedMessage("q1");
    await directApi.moveQueuedMessage("q1", "down");
    await directApi.clearQueue();
    assert.deepEqual(netCalls, [], "Direct useNativeQueue in designPreview must make zero network calls");

    // 2. Real OrrenProvider with designPreview={true} wires designPreview into useNativeQueue
    let providerCtx = null;
    function QueueConsumer() {
      providerCtx = useOrren();
      return null;
    }
    rt.render(
      rt.hooks.jsx(OrrenProvider, {
        gatewayUrl: "https://gw.example",
        authToken: makeJwt({ sub: "preview_user", orgId: "org_1", exp: 1900009999 }),
        initialSessionId: "sess_preview",
        designPreview: true,
        children: rt.hooks.jsx(QueueConsumer, {}),
      })
    );
    assert.equal(providerCtx.designPreview, true);
    await providerCtx.enqueueMessage("Queued via provider");
    await providerCtx.toggleQueuePaused();
    await providerCtx.sendQueuedMessageNow("q1");
    await providerCtx.saveEditedQueuedMessage("q1", "Edited");
    await providerCtx.deleteQueuedMessage("q1");
    await providerCtx.moveQueuedMessage("q1", "down");
    await providerCtx.clearQueue();
    assert.deepEqual(
      netCalls,
      [],
      "OrrenProvider with designPreview=true must wire designPreview into useNativeQueue with zero live network calls"
    );
  } finally {
    rt.unmount();
    delete globalThis.__rnQueuePreviewHooks;
    delete globalThis.__rnQueuePreviewClient;
  }
});

test("OrrenMemoryDrawer loadInitialMemoryDrawerContent catches API errors and suppresses AbortError and stale loads", async () => {
  const rt = createReconcilingReactRuntime();
  globalThis.__memInitHooks = rt.hooks;
  const { loadInitialMemoryDrawerContent } = await loadBundledTs(
    ["ui-studio", "src", "components", "primitives", "orren-memory-drawer.tsx"],
    [makeReconcilerStubPlugin("__memInitHooks", {
      "^react-dom$": "export const createPortal = (c) => c;", "^lucide-react$": "export const Brain = () => null; export const X = () => null;",
      "orren-provider$": "export const useOrren = () => ({});", "^clsx$": "export const clsx = (...a) => a.filter(Boolean).join(' '); export default clsx;",
      "orren-memory-drawer-parts$": "export const MemoryBody = () => null; export const MemoryScopeChips = () => null; export const MemoryToolbar = () => null;",
      "^tailwind-merge$": "export const twMerge = (s) => s;",
    })], { jsx: "automatic" }
  );
  try {
    const noop = () => {}; const okRead = async () => ({ file: { path: "a.md", content: "" } }); const okList = async () => ({ files: [{ path: "a.md" }] });
    const run = async (listMemoryFiles, readMemoryFile, staleRef = { current: false }) => {
      const errors = []; const loading = [];
      await assert.doesNotReject(() => loadInitialMemoryDrawerContent({
        isStale: () => staleRef.current, currentAgentId: undefined,
        loadOverview: async () => ({ userMemory: { usedBytes: 0, limitBytes: 100, fileCount: 1, maxFiles: 10, updatedAt: null }, agentMemories: [] }),
        listMemoryFiles, readMemoryFile, setScope: noop, setAgentId: noop, setFileList: noop, setSelectedPath: noop, setActiveFile: noop, setDraft: noop,
        setError: (e) => { if (e !== null) errors.push(e); }, setLoading: (v) => loading.push(v),
      }));
      return { errors, loading };
    };
    const rList = await run(async () => { throw new Error("List failed"); }, okRead);
    assert.deepEqual(rList.errors, ["List failed"]); assert.equal(rList.loading.at(-1), false);
    const rRead = await run(okList, async () => { throw new Error("Read failed"); });
    assert.deepEqual(rRead.errors, ["Read failed"]); assert.equal(rRead.loading.at(-1), false);
    const rA1 = await run(async () => { throw Object.assign(new Error("Aborted"), { name: "AbortError" }); }, okRead);
    const rA2 = await run(okList, async () => { throw { name: "AbortError" }; });
    assert.deepEqual(rA1.errors, []); assert.deepEqual(rA2.errors, []);
    const staleRef = { current: false };
    const rStale = await run(async () => { staleRef.current = true; throw new Error("Late"); }, okRead, staleRef);
    assert.deepEqual(rStale.errors, []); assert.deepEqual(rStale.loading, [true]);
  } finally { delete globalThis.__memInitHooks; }
});

test("RN OrrenArtifactViewer renders page markdown outside OrrenProvider and guards designPreview and auth invalidation", async () => {
  const rt = createReconcilingReactRuntime(); globalThis.__rnArtHooks = rt.hooks;
  const rnStub = `const h = globalThis.__rnArtHooks; export const View = ({ children }) => h.jsx("view", { children }); export const Text = ({ children, onPress }) => h.jsx("text", { children, onPress }); export const Pressable = ({ children, onPress }) => h.jsx("pressable", { children, onPress }); export const ScrollView = ({ children }) => h.jsx("scroll", { children }); export const TextInput = (p) => h.jsx("input", p); export const Image = () => null; export const ActivityIndicator = () => h.jsx("spinner", {}); export const StyleSheet = { create: (s) => s }; export const Linking = { openURL: async () => {} }; export const Platform = { select: (o) => o.default ?? o.ios }; export const useColorScheme = () => "light";`;
  const ctxStub = `const h = globalThis.__rnArtHooks; export const OrrenContext = (globalThis.__rnArtCtx ??= h.createContext(null)); export const useOrren = () => { const c = h.useContext(OrrenContext); if (!c) throw new Error("useOrren must be used inside <OrrenProvider>."); return c; }; export const useOptionalOrren = () => h.useContext(OrrenContext);`;
  const [{ OrrenArtifactViewer, OrrenArtifactCollection }, { OrrenProvider }] = await Promise.all([
    loadBundledTs(["ui-studio-react-native", "src", "components", "primitives", "orren-artifacts.tsx"], [makeReconcilerStubPlugin("__rnArtHooks", { "^react-native$": rnStub, "orren-context$": ctxStub })], { jsx: "automatic" }),
    loadBundledTs(["ui-studio-react-native", "src", "context", "orren-provider.tsx"], [makeReconcilerStubPlugin("__rnArtHooks", {
      "^react-native$": rnStub, "orren-context$": ctxStub, "orren-limit-banner$": "export const OrrenLimitBanner = () => null;",
      "use-native-config-and-limits$": "export const useNativeConfigAndLimits = () => ({ client: { isAuthInvalidated: () => false }, config: { layout: {}, identity: {}, behavior: {}, theme: {}, limitUi: {} }, theme: {}, adapters: {}, trustedOAuthOrigins: [], isLoadingConfig: false, endUserStatus: null, limitError: null, hardLockoutInfo: null, refreshEndUserStatus: async () => null, reportError: () => {} });",
      "use-native-sessions$": "export const useNativeSessions = () => ({ sessions: [], persistentAgents: [], setSessions: () => {}, loadSessionDetail: async () => {}, refreshSessions: async () => {} });",
      "use-native-stream$": "export const useNativeStream = () => ({ sendMessage: async () => {}, attachToRunStream: async () => {}, streamResumedTurn: async () => {}, resolveClientContext: async () => ({}) });",
      "use-native-queue$": "export const useNativeQueue = () => ({});", "use-native-interactions$": "export const useNativeInteractions = () => ({});",
    })], { jsx: "automatic" }),
  ]);
  const textOf = (f, out = []) => { if (!f) return out; const c = f.lastElement?.props?.children; if (typeof c === "string") out.push(c); for (const ch of f.children) textOf(ch, out); return out; };
  try {
    const net = []; let invalidated = false; let failAbort = false;
    const client = {
      isAuthInvalidated: () => invalidated,
      listArtifactsWorkspace: async () => { net.push("list"); if (failAbort) throw Object.assign(new Error("Aborted"), { name: "AbortError" }); return { artifacts: [], sharedWithMe: [] }; },
      getArtifact: async (id) => { net.push(`get:${id}`); if (failAbort) throw Object.assign(new Error("Aborted"), { name: "AbortError" }); return { artifact: { _id: id, type: "page", title: "Spec", path: "/spec.md", revision: 1, effectiveRole: "owner", markdown: "# Hello\n\nBody **bold**", comments: [] } }; },
      editArtifactPage: async () => { net.push("edit"); return { ok: true }; }, createArtifactComment: async () => { net.push("comment"); return { comment: { _id: "c1" } }; },
    };
    rt.render(rt.hooks.jsx(OrrenArtifactViewer, { client, artifactId: "art_1" })); await new Promise((r) => setTimeout(r, 0));
    const txt = textOf(rt.render(rt.hooks.jsx(OrrenArtifactViewer, { client, artifactId: "art_1" }))).join(" ");
    assert.ok(txt.includes("Hello") && txt.includes("bold"), `Expected standalone markdown render, got: ${txt}`); rt.unmount(); net.length = 0;
    rt.render(rt.hooks.jsx(OrrenProvider, { gatewayUrl: "https://gw.example", authToken: makeJwt({ sub: "p", orgId: "o", exp: 1900009999 }), designPreview: true, children: [rt.hooks.jsx(OrrenArtifactCollection, { client }, "c"), rt.hooks.jsx(OrrenArtifactViewer, { client, artifactId: "art_2" }, "v")] }));
    await new Promise((r) => setTimeout(r, 0)); assert.deepEqual(net, [], "designPreview=true must issue zero live requests"); rt.unmount();
    invalidated = true; rt.render(rt.hooks.jsx(rt.Fragment, { children: [rt.hooks.jsx(OrrenArtifactCollection, { client }, "c"), rt.hooks.jsx(OrrenArtifactViewer, { client, artifactId: "art_3" }, "v")] }));
    await new Promise((r) => setTimeout(r, 0)); assert.deepEqual(net, [], "Invalidated client must issue zero live requests"); rt.unmount();
    invalidated = false; failAbort = true; rt.render(rt.hooks.jsx(OrrenArtifactCollection, { client })); await new Promise((r) => setTimeout(r, 0));
    assert.ok(!textOf(rt.render(rt.hooks.jsx(OrrenArtifactCollection, { client }))).join(" ").includes("Aborted"));
  } finally { rt.unmount(); delete globalThis.__rnArtHooks; delete globalThis.__rnArtCtx; }
});
