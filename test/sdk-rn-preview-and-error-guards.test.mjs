import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushAsync() {
  await new Promise((r) => setTimeout(r, 15));
}

async function assertNoUnhandledRejections(fn) {
  const rejections = [];
  const onUnhandled = (reason) => {
    rejections.push(reason);
  };
  process.on("unhandledRejection", onUnhandled);
  try {
    await fn();
    await flushAsync();
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
  assert.equal(
    rejections.length,
    0,
    `Expected zero unhandled promise rejections, saw: ${rejections.map((r) => String(r)).join("; ")}`
  );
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

function createReconcilingRuntime() {
  const FRAGMENT = Symbol.for("rn.guard.test.fragment");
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
    render(element) {
      const [nextRoot] = reconcileChildren(
        rootFiber ? [rootFiber] : [],
        element ? [element] : []
      );
      rootFiber = nextRoot ?? null;
      flushEffects(rootFiber);
      return rootFiber;
    },
    getRoot() {
      return rootFiber;
    },
    unmount() {
      unmountFiber(rootFiber);
      rootFiber = null;
    },
  };
}

function collectFibers(fiber, predicate, out = []) {
  if (!fiber) return out;
  if (predicate(fiber)) out.push(fiber);
  for (const child of fiber.children) collectFibers(child, predicate, out);
  return out;
}

function collectText(fiber) {
  if (!fiber) return "";
  const props = fiber.lastElement?.props;
  let text = "";
  const walk = (raw) => {
    if (typeof raw === "string" || typeof raw === "number") text += String(raw);
    else if (Array.isArray(raw)) raw.forEach(walk);
  };
  if (props && "children" in props) walk(props.children);
  for (const child of fiber.children) text += collectText(child);
  return text;
}

function makeRnStubPlugin(hooksGlobalName, extraMocks = {}) {
  const reactStub = `
    const h = globalThis.${hooksGlobalName};
    export const useState = (...a) => h.useState(...a);
    export const useRef = (...a) => h.useRef(...a);
    export const useMemo = (...a) => h.useMemo(...a);
    export const useCallback = (...a) => h.useCallback(...a);
    export const useEffect = (...a) => h.useEffect(...a);
    export const useContext = (...a) => h.useContext(...a);
    export const createContext = (...a) => h.createContext(...a);
    export const Fragment = h.Fragment;
    export const jsx = (...a) => h.jsx(...a);
    export const jsxs = (...a) => h.jsxs(...a);
    export default {
      useState, useRef, useMemo, useCallback, useEffect,
      useContext, createContext, Fragment, jsx, jsxs,
    };
  `;
  const rnStub = `
    const h = globalThis.${hooksGlobalName};
    const host = (name) => (props) => h.jsx(name, props);
    export const ActivityIndicator = host("ActivityIndicator");
    export const Image = host("Image");
    export const Modal = host("Modal");
    export const Pressable = host("Pressable");
    export const SafeAreaView = host("SafeAreaView");
    export const ScrollView = host("ScrollView");
    export const Text = host("Text");
    export const TextInput = host("TextInput");
    export const View = host("View");
    export const FlatList = ({ data = [], renderItem, ListEmptyComponent }) => {
      if (!data.length) return ListEmptyComponent ?? null;
      return h.jsx("FlatList", {
        children: data.map((item, index) => renderItem({ item, index })),
      });
    };
    export const Linking = {
      openURL: (url) =>
        globalThis.__rnGuardLinkingOpenUrl
          ? globalThis.__rnGuardLinkingOpenUrl(url)
          : Promise.resolve(),
    };
    export const useColorScheme = () => "light";
    export const Platform = { OS: "ios", select: (o) => o.ios ?? o.default };
    export const NativeModules = {};
  `;
  const compiled = Object.entries(extraMocks).map(([rx, contents]) => ({
    regex: new RegExp(rx),
    contents,
  }));
  return {
    name: "rn-guard-stubs",
    setup(build) {
      build.onResolve(
        { filter: /^react(\/jsx-runtime)?$/ },
        () => ({ path: "react", namespace: "rn-guard" })
      );
      build.onResolve(
        { filter: /^react-native$/ },
        () => ({ path: "react-native", namespace: "rn-guard" })
      );
      for (let i = 0; i < compiled.length; i += 1) {
        build.onResolve({ filter: compiled[i].regex }, () => ({
          path: `mock-${i}`,
          namespace: "rn-guard",
        }));
      }
      build.onLoad({ filter: /.*/, namespace: "rn-guard" }, (args) => {
        if (args.path === "react") return { contents: reactStub, loader: "js" };
        if (args.path === "react-native") return { contents: rnStub, loader: "js" };
        const idx = Number(args.path.slice(5));
        return { contents: compiled[idx].contents, loader: "js" };
      });
    },
  };
}

const TEST_THEME = {
  isDark: false,
  radius: 10,
  radiusSm: 6,
  fontFamily: "System",
  monoFontFamily: "Menlo",
  colors: {
    background: "#ffffff",
    surface: "#f4f4f5",
    border: "#e4e4e7",
    text: "#09090b",
    mutedText: "#71717a",
    primary: "#2563eb",
    primaryForeground: "#ffffff",
    toolSurfaceBg: "#f4f4f5",
  },
};

test("OrrenImageGallery and AuthenticatedImage block live image/download calls in designPreview, when auth is invalidated, and across mid-flight identity switches", async () => {
  const rt = createReconcilingRuntime();
  globalThis.__rnGalleryHooks = rt.hooks;
  let currentCtx = null;
  globalThis.__rnGalleryCtx = () => currentCtx;

  const { OrrenImageGallery } = await loadBundledTs(
    ["ui-studio-react-native", "src", "components", "primitives", "orren-image-gallery.tsx"],
    [
      makeRnStubPlugin("__rnGalleryHooks", {
        "context/orren-provider$": `export const useOrren = () => globalThis.__rnGalleryCtx();`,
      }),
    ],
    { jsx: "automatic" }
  );

  try {
    await assertNoUnhandledRejections(async () => {
      const fetchCalls = [];
      const downloadCalls = [];
      let invalidated = false;
      let nextFetchImpl = async (sessionId, fileId) => {
        fetchCalls.push({ sessionId, fileId });
        return { uri: `https://cdn.example/${sessionId}/${fileId}`, headers: { Authorization: "Bearer tok" } };
      };
      const makeClient = () => ({
        isAuthInvalidated: () => invalidated,
        getAuthenticatedImageSource: (sessionId, fileId) => nextFetchImpl(sessionId, fileId),
      });

      const baseGallery = {
        images: [{ fileId: "f_1", filename: "photo.png", sessionId: "s_1" }],
        initialIndex: 0,
      };

      const renderGallery = (overrides = {}) => {
        currentCtx = {
          gallery: baseGallery,
          closeGallery: () => {},
          client: makeClient(),
          adapters: {
            onDownloadFile: async (info) => {
              downloadCalls.push(info);
            },
          },
          theme: TEST_THEME,
          designPreview: false,
          authIdentityKey: "user_a",
          ...overrides,
        };
        return rt.render(rt.hooks.jsx(OrrenImageGallery, {}));
      };

      const pressDownload = (root) => {
        const pressables = collectFibers(
          root,
          (f) => f.type === "Pressable" && collectText(f).includes("Download")
        );
        assert.equal(pressables.length, 1, "Expected Download button to be rendered");
        pressables[0].lastElement.props.onPress();
      };

      // 1. designPreview: zero getAuthenticatedImageSource & zero onDownloadFile calls
      let root = renderGallery({ designPreview: true });
      pressDownload(root);
      await flushAsync();
      assert.equal(fetchCalls.length, 0, "designPreview must issue zero image source fetches");
      assert.equal(downloadCalls.length, 0, "designPreview must issue zero download calls");

      // 2. isAuthInvalidated(): zero getAuthenticatedImageSource & zero onDownloadFile calls
      invalidated = true;
      root = renderGallery({ designPreview: false });
      pressDownload(root);
      await flushAsync();
      assert.equal(fetchCalls.length, 0, "invalidated client must issue zero image source fetches");
      assert.equal(downloadCalls.length, 0, "invalidated client must issue zero download calls");

      // 3. Mid-flight authIdentityKey switch bails cleanly before invoking onDownloadFile
      invalidated = false;
      const clientA = makeClient();
      const imageDef = createDeferred();
      const downloadDef = createDeferred();
      let callCount = 0;
      nextFetchImpl = (sessionId, fileId) => {
        fetchCalls.push({ sessionId, fileId });
        callCount += 1;
        return callCount === 1 ? imageDef.promise : downloadDef.promise;
      };
      root = renderGallery({ client: clientA, authIdentityKey: "user_a" });
      assert.equal(fetchCalls.length, 1, "AuthenticatedImage should start fetching when active");
      pressDownload(root);
      assert.equal(fetchCalls.length, 2, "handleDownload should start fetching when active");

      // Switch identity before promises resolve
      const clientB = makeClient();
      nextFetchImpl = async () => ({ uri: "https://cdn.example/b", headers: {} });
      renderGallery({ client: clientB, authIdentityKey: "user_b" });
      imageDef.resolve({ uri: "https://cdn.example/stale-img", headers: {} });
      downloadDef.resolve({ uri: "https://cdn.example/stale-dl", headers: {} });
      await flushAsync();
      assert.equal(
        downloadCalls.length,
        0,
        "stale download resolution after authIdentityKey switch must NOT invoke onDownloadFile"
      );

      // 4. Rejections in getAuthenticatedImageSource and onDownloadFile do not leak
      const abortErr = new Error("Aborted");
      abortErr.name = "AbortError";
      nextFetchImpl = () => Promise.reject(abortErr);
      root = renderGallery({ client: makeClient(), authIdentityKey: "user_c" });
      pressDownload(root);
      await flushAsync();

      nextFetchImpl = async (sessionId, fileId) => ({
        uri: `https://cdn.example/${sessionId}/${fileId}`,
        headers: { Authorization: "Bearer ok" },
      });
      root = renderGallery({
        client: makeClient(),
        authIdentityKey: "user_d",
        adapters: {
          onDownloadFile: async (info) => {
            downloadCalls.push(info);
            throw new Error("Disk full");
          },
        },
      });
      pressDownload(root);
      await flushAsync();
      assert.equal(downloadCalls.length, 1, "active non-preview download should reach onDownloadFile");
      assert.equal(downloadCalls[0].fileId, "f_1");
    });
  } finally {
    rt.unmount();
    delete globalThis.__rnGalleryHooks;
    delete globalThis.__rnGalleryCtx;
  }
});

test("OrrenSessionFiles guards Open downloads against designPreview, auth invalidation, identity/session switches, and rejections", async () => {
  const rt = createReconcilingRuntime();
  globalThis.__rnFilesHooks = rt.hooks;
  let currentCtx = null;
  globalThis.__rnFilesCtx = () => currentCtx;

  const { OrrenSessionFiles } = await loadBundledTs(
    ["ui-studio-react-native", "src", "components", "primitives", "orren-session-files.tsx"],
    [
      makeRnStubPlugin("__rnFilesHooks", {
        "context/orren-provider$": `export const useOrren = () => globalThis.__rnFilesCtx();`,
      }),
    ],
    { jsx: "automatic" }
  );

  try {
    await assertNoUnhandledRejections(async () => {
      const fetchCalls = [];
      const downloadCalls = [];
      let refreshCount = 0;
      let invalidated = false;
      let fetchImpl = async (sessionId, fileId) => {
        fetchCalls.push({ sessionId, fileId });
        return { uri: `https://cdn.example/${sessionId}/${fileId}`, headers: { Authorization: "Bearer tok" } };
      };
      const makeClient = () => ({
        isAuthInvalidated: () => invalidated,
        getAuthenticatedImageSource: (sessionId, fileId) => fetchImpl(sessionId, fileId),
      });

      const renderFiles = (overrides = {}) => {
        currentCtx = {
          filesModalOpen: true,
          setFilesModalOpen: () => {},
          sessionFiles: [
            { _id: "file_1", filename: "report.pdf", sizeBytes: 2048, mimeType: "application/pdf" },
          ],
          refreshSessionFiles: async () => {
            refreshCount += 1;
          },
          deleteSessionFile: async () => {},
          activeSessionId: "sess_1",
          authIdentityKey: "user_a",
          designPreview: false,
          client: makeClient(),
          adapters: {
            onDownloadFile: async (info) => {
              downloadCalls.push(info);
            },
          },
          readOnly: false,
          theme: TEST_THEME,
          ...overrides,
        };
        return rt.render(rt.hooks.jsx(OrrenSessionFiles, {}));
      };

      const pressOpen = (root) => {
        const pressables = collectFibers(
          root,
          (f) => f.type === "Pressable" && collectText(f).includes("Open")
        );
        assert.equal(pressables.length, 1, "Expected Open button to be rendered");
        pressables[0].lastElement.props.onPress();
      };

      // 1. designPreview: zero refresh, zero fetch, zero download
      let root = renderFiles({ designPreview: true });
      pressOpen(root);
      await flushAsync();
      assert.equal(refreshCount, 0, "designPreview must not trigger refreshSessionFiles");
      assert.equal(fetchCalls.length, 0, "designPreview must issue zero image/file source fetches");
      assert.equal(downloadCalls.length, 0, "designPreview must issue zero downloads");

      // 2. isAuthInvalidated(): zero refresh, zero fetch, zero download
      invalidated = true;
      root = renderFiles({ designPreview: false });
      pressOpen(root);
      await flushAsync();
      assert.equal(refreshCount, 0, "invalidated client must not trigger refreshSessionFiles");
      assert.equal(fetchCalls.length, 0, "invalidated client must issue zero source fetches");
      assert.equal(downloadCalls.length, 0, "invalidated client must issue zero downloads");

      // 3. Mid-flight authIdentityKey switch bails before onDownloadFile
      invalidated = false;
      const clientA = makeClient();
      const idSwitchDef = createDeferred();
      fetchImpl = (sessionId, fileId) => {
        fetchCalls.push({ sessionId, fileId });
        return idSwitchDef.promise;
      };
      root = renderFiles({ client: clientA, authIdentityKey: "user_a", activeSessionId: "sess_1" });
      pressOpen(root);
      assert.equal(fetchCalls.length, 1);
      renderFiles({ client: makeClient(), authIdentityKey: "user_b", activeSessionId: "sess_1" });
      idSwitchDef.resolve({ uri: "https://cdn.example/stale-id", headers: {} });
      await flushAsync();
      assert.equal(downloadCalls.length, 0, "must not call onDownloadFile after authIdentityKey switch");

      // 4. Mid-flight activeSessionId switch bails before onDownloadFile
      const clientSess = makeClient();
      const sessSwitchDef = createDeferred();
      fetchImpl = (sessionId, fileId) => {
        fetchCalls.push({ sessionId, fileId });
        return sessSwitchDef.promise;
      };
      root = renderFiles({ client: clientSess, authIdentityKey: "user_b", activeSessionId: "sess_1" });
      pressOpen(root);
      assert.equal(fetchCalls.length, 2);
      renderFiles({ client: clientSess, authIdentityKey: "user_b", activeSessionId: "sess_2" });
      sessSwitchDef.resolve({ uri: "https://cdn.example/stale-sess", headers: {} });
      await flushAsync();
      assert.equal(downloadCalls.length, 0, "must not call onDownloadFile after activeSessionId switch");

      // 5. Rejections in fetch or onDownloadFile do not trigger unhandled rejections
      fetchImpl = () => Promise.reject(new Error("Network error"));
      root = renderFiles({ client: makeClient(), authIdentityKey: "user_c", activeSessionId: "sess_3" });
      pressOpen(root);
      await flushAsync();

      fetchImpl = async (sessionId, fileId) => {
        fetchCalls.push({ sessionId, fileId });
        return { uri: `https://cdn.example/${sessionId}/${fileId}`, headers: { Authorization: "Bearer ok" } };
      };
      root = renderFiles({
        client: makeClient(),
        authIdentityKey: "user_d",
        activeSessionId: "sess_4",
        adapters: {
          onDownloadFile: async (info) => {
            downloadCalls.push(info);
            throw new Error("Download handler error");
          },
        },
      });
      pressOpen(root);
      await flushAsync();
      assert.equal(downloadCalls.length, 1);
      assert.equal(downloadCalls[0].filename, "report.pdf");
    });
  } finally {
    rt.unmount();
    delete globalThis.__rnFilesHooks;
    delete globalThis.__rnFilesCtx;
  }
});

test("OrrenChatInput handlePickFiles catches picker rejections without unhandled promise rejections", async () => {
  const rt = createReconcilingRuntime();
  globalThis.__rnChatInputHooks = rt.hooks;
  let currentCtx = null;
  globalThis.__rnChatInputCtx = () => currentCtx;

  const { OrrenChatInput } = await loadBundledTs(
    ["ui-studio-react-native", "src", "components", "primitives", "orren-chat-input.tsx"],
    [
      makeRnStubPlugin("__rnChatInputHooks", {
        "context/orren-provider$": `export const useOrren = () => globalThis.__rnChatInputCtx();`,
        "orren-limit-banner$": `export const OrrenLimitBanner = () => null;`,
        "orren-message-queue$": `export const OrrenMessageQueue = () => null;`,
        "orren-task-plan-tray$": `export const OrrenTaskPlanTray = () => null;`,
      }),
    ],
    { jsx: "automatic" }
  );

  try {
    await assertNoUnhandledRejections(async () => {
      let pickCalls = 0;
      let pickImpl = async () => {
        pickCalls += 1;
        throw new Error("Document picker permission denied");
      };

      const renderInput = () => {
        currentCtx = {
          authIdentityKey: "user_pick",
          config: {
            behavior: { allowFileUploads: true, allowAgentSelection: false },
            identity: { inputPlaceholder: "Message..." },
            layout: { showPoweredBy: false, imageAttachmentDisplay: "inline" },
          },
          theme: TEST_THEME,
          adapters: {
            pickFiles: () => pickImpl(),
          },
          readOnly: false,
          endUserStatus: null,
          limitError: null,
          activeSession: null,
          unarchiveSession: async () => {},
          agents: [],
          selectedAgentId: null,
          selectAgent: async () => {},
          isStreaming: false,
          sendMessage: async () => {},
          steerRun: async () => {},
          cancelRun: async () => {},
          enqueueMessage: async () => {},
          editingQueuedItem: null,
          setEditingQueuedItem: () => {},
          saveEditedQueuedMessage: async () => {},
        };
        return rt.render(rt.hooks.jsx(OrrenChatInput, {}));
      };

      let root = renderInput();
      const attachBtns = collectFibers(
        root,
        (f) => f.type === "Pressable" && f.lastElement?.props?.accessibilityLabel === "Attach file"
      );
      assert.equal(attachBtns.length, 1, "Expected Attach file button");
      attachBtns[0].lastElement.props.onPress();
      await flushAsync();
      assert.equal(pickCalls, 1);

      // Verify state remains clean and subsequent successful pick works
      pickImpl = async () => {
        pickCalls += 1;
        return [{ uri: "file:///doc.txt", name: "doc.txt", type: "text/plain" }];
      };
      attachBtns[0].lastElement.props.onPress();
      await flushAsync();
      root = renderInput();
      assert.equal(pickCalls, 2);
      assert.ok(
        collectText(root).includes("doc.txt"),
        "Successful pick after rejected pick should populate pending files"
      );
    });
  } finally {
    rt.unmount();
    delete globalThis.__rnChatInputHooks;
    delete globalThis.__rnChatInputCtx;
  }
});

test("OrrenMarkdown and useNativeConfigAndLimits catch Linking.openURL and clipboard rejections without unhandled rejections", async () => {
  const mdRt = createReconcilingRuntime();
  globalThis.__rnMdHooks = mdRt.hooks;
  let mdCtx = null;
  globalThis.__rnMdCtx = () => mdCtx;

  const { OrrenMarkdown } = await loadBundledTs(
    ["ui-studio-react-native", "src", "components", "primitives", "orren-markdown.tsx"],
    [
      makeRnStubPlugin("__rnMdHooks", {
        "context/orren-context$": `export const useOptionalOrren = () => globalThis.__rnMdCtx();`,
      }),
    ],
    { jsx: "automatic" }
  );

  const cfgRt = createReconcilingRuntime();
  globalThis.__rnCfgHooks = cfgRt.hooks;
  const { useNativeConfigAndLimits } = await loadBundledTs(
    ["ui-studio-react-native", "src", "context", "hooks", "use-native-config-and-limits.ts"],
    [makeRnStubPlugin("__rnCfgHooks")],
    { jsx: "automatic" }
  );

  try {
    await assertNoUnhandledRejections(async () => {
      const linkingCalls = [];
      globalThis.__rnGuardLinkingOpenUrl = async (url) => {
        linkingCalls.push(url);
        throw new Error("No app can handle URL");
      };

      // 1. OrrenMarkdown without provider uses defaultOpenUrl -> catches Linking.openURL rejection
      mdCtx = null;
      let mdRoot = mdRt.render(
        mdRt.hooks.jsx(OrrenMarkdown, {
          content: "Visit [Example](https://example.com/docs) today.",
        })
      );
      const linkNodes = collectFibers(
        mdRoot,
        (f) => f.type === "Text" && typeof f.lastElement?.props?.onPress === "function"
      );
      assert.equal(linkNodes.length, 1, "Expected clickable markdown link");
      linkNodes[0].lastElement.props.onPress();
      await flushAsync();
      assert.deepEqual(linkingCalls, ["https://example.com/docs"]);

      // 2. OrrenMarkdown with rejecting custom openUrl & copyToClipboard adapters
      const customOpenCalls = [];
      const copyCalls = [];
      mdCtx = {
        theme: TEST_THEME,
        adapters: {
          openUrl: async (url) => {
            customOpenCalls.push(url);
            throw new Error("Custom browser launch failed");
          },
          copyToClipboard: async (text) => {
            copyCalls.push(text);
            throw new Error("Clipboard unavailable");
          },
        },
      };
      mdRoot = mdRt.render(
        mdRt.hooks.jsx(OrrenMarkdown, {
          content: "See [Guide](https://example.com/guide)\n\n```ts\nconst answer = 42;\n```",
        })
      );
      const customLink = collectFibers(
        mdRoot,
        (f) => f.type === "Text" && typeof f.lastElement?.props?.onPress === "function"
      );
      const copyBtn = collectFibers(
        mdRoot,
        (f) => f.type === "Pressable" && collectText(f).includes("Copy")
      );
      assert.equal(customLink.length, 1);
      assert.equal(copyBtn.length, 1);
      customLink[0].lastElement.props.onPress();
      copyBtn[0].lastElement.props.onPress();
      await flushAsync();
      assert.deepEqual(customOpenCalls, ["https://example.com/guide"]);
      assert.deepEqual(copyCalls, ["const answer = 42;"]);

      // Re-render to confirm failed clipboard write did not show false "Copied" state
      mdRoot = mdRt.render(
        mdRt.hooks.jsx(OrrenMarkdown, {
          content: "See [Guide](https://example.com/guide)\n\n```ts\nconst answer = 42;\n```",
        })
      );
      assert.ok(
        !collectText(mdRoot).includes("Copied"),
        "Rejected copyToClipboard must not flip button label to Copied"
      );

      // 3. useNativeConfigAndLimits default adapters.openUrl catches Linking.openURL rejection
      let hookResult = null;
      function Harness() {
        hookResult = useNativeConfigAndLimits({
          clientOpts: { gatewayUrl: "https://gateway.example" },
          authIdentityKey: "user_cfg",
          designPreview: true,
          selectedAgentId: null,
          setAgents: () => {},
          setSelectedAgentId: () => {},
          setError: () => {},
        });
        return null;
      }
      cfgRt.render(cfgRt.hooks.jsx(Harness, {}));
      assert.ok(hookResult?.adapters?.openUrl, "Expected default adapters.openUrl");
      await hookResult.adapters.openUrl("javascript:alert(1)");
      await hookResult.adapters.openUrl("https://example.com/safe");
      assert.deepEqual(linkingCalls, [
        "https://example.com/docs",
        "https://example.com/safe",
      ]);
    });
  } finally {
    mdRt.unmount();
    cfgRt.unmount();
    delete globalThis.__rnMdHooks;
    delete globalThis.__rnMdCtx;
    delete globalThis.__rnCfgHooks;
    delete globalThis.__rnGuardLinkingOpenUrl;
  }
});
