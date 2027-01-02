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

test("OrrenLimitBanner and OrrenMcpConnectCard catch rejecting and synchronously throwing adapters.openUrl without unhandled rejections", async () => {
  const bannerRt = createReconcilingRuntime();
  globalThis.__rnBannerHooks = bannerRt.hooks;
  let bannerCtx = null;
  globalThis.__rnBannerCtx = () => bannerCtx;

  const mcpRt = createReconcilingRuntime();
  globalThis.__rnMcpHooks = mcpRt.hooks;
  let mcpCtx = null;
  globalThis.__rnMcpCtx = () => mcpCtx;

  const [{ OrrenLimitBanner }, { OrrenMcpConnectCard }] = await Promise.all([
    loadBundledTs(
      ["ui-studio-react-native", "src", "components", "primitives", "orren-limit-banner.tsx"],
      [
        makeRnStubPlugin("__rnBannerHooks", {
          "context/orren-context$": `export const useOrren = () => globalThis.__rnBannerCtx();`,
        }),
      ],
      { jsx: "automatic" }
    ),
    loadBundledTs(
      ["ui-studio-react-native", "src", "components", "primitives", "orren-mcp-connect-card.tsx"],
      [
        makeRnStubPlugin("__rnMcpHooks", {
          "context/orren-provider$": `export const useOrren = () => globalThis.__rnMcpCtx();`,
        }),
      ],
      { jsx: "automatic" }
    ),
  ]);

  try {
    await assertNoUnhandledRejections(async () => {
      const bannerCalls = [];
      const ctaEvents = [];
      let bannerOpenImpl = async (url) => {
        bannerCalls.push(url);
        throw new Error("Async openUrl failure");
      };
      const renderBanner = (ctaUrl = "https://billing.example/upgrade") => {
        bannerCtx = {
          theme: TEST_THEME,
          adapters: { openUrl: (url) => bannerOpenImpl(url) },
        };
        return bannerRt.render(
          bannerRt.hooks.jsx(OrrenLimitBanner, {
            status: {
              code: "end_user_quota_exceeded",
              status: "quota_exceeded",
              message: "Quota reached",
            },
            limitUi: {
              quotaExceededCtaLabel: "Upgrade",
              quotaExceededCtaUrl: ctaUrl,
            },
            onCtaClick: (info) => ctaEvents.push(info.code),
          })
        );
      };

      let bRoot = renderBanner();
      const getBannerBtn = (root) =>
        collectFibers(root, (f) => f.type === "Pressable" && collectText(f).includes("Upgrade"))[0];
      getBannerBtn(bRoot).lastElement.props.onPress();
      await flushAsync();

      bannerOpenImpl = (url) => {
        bannerCalls.push(url);
        throw new Error("Sync openUrl failure");
      };
      bRoot = renderBanner();
      getBannerBtn(bRoot).lastElement.props.onPress();
      await flushAsync();

      bRoot = renderBanner("javascript:alert(1)");
      getBannerBtn(bRoot).lastElement.props.onPress();
      await flushAsync();

      assert.deepEqual(bannerCalls, [
        "https://billing.example/upgrade",
        "https://billing.example/upgrade",
      ]);
      assert.equal(ctaEvents.length, 3);

      const mcpCalls = [];
      let mcpOpenImpl = async (url) => {
        mcpCalls.push(url);
        throw new Error("Async MCP openUrl failure");
      };
      const renderMcp = (connectUrl = "https://oauth.example/api/mcp-oauth/start") => {
        mcpCtx = {
          theme: TEST_THEME,
          trustedOAuthOrigins: ["https://oauth.example"],
          client: { getTrustedOrigins: () => ["https://oauth.example"] },
          adapters: { openUrl: (url) => mcpOpenImpl(url) },
        };
        return mcpRt.render(
          mcpRt.hooks.jsx(OrrenMcpConnectCard, {
            payload: {
              serverName: "Drive",
              connectUrl,
              reason: "Read documents",
            },
          })
        );
      };

      let mRoot = renderMcp();
      const getMcpBtn = (root) =>
        collectFibers(
          root,
          (f) => f.type === "Pressable" && f.lastElement?.props?.accessibilityLabel === "Connect Drive"
        )[0];
      getMcpBtn(mRoot).lastElement.props.onPress();
      await flushAsync();

      mcpOpenImpl = (url) => {
        mcpCalls.push(url);
        throw new Error("Sync MCP openUrl failure");
      };
      mRoot = renderMcp();
      getMcpBtn(mRoot).lastElement.props.onPress();
      await flushAsync();

      mRoot = renderMcp("https://untrusted.example/api/mcp-oauth/start");
      getMcpBtn(mRoot).lastElement.props.onPress();
      await flushAsync();

      assert.deepEqual(mcpCalls, [
        "https://oauth.example/api/mcp-oauth/start",
        "https://oauth.example/api/mcp-oauth/start",
      ]);
    });
  } finally {
    bannerRt.unmount();
    mcpRt.unmount();
    delete globalThis.__rnBannerHooks;
    delete globalThis.__rnBannerCtx;
    delete globalThis.__rnMcpHooks;
    delete globalThis.__rnMcpCtx;
  }
});

async function loadWebDatabasePrimitives(hooksGlobalName, ctxGetterName) {
  return loadBundledTs(
    ["ui-studio", "src", "components", "primitives", "orren-databases.tsx"],
    [
      makeRnStubPlugin(hooksGlobalName, {
        "^lucide-react$": `
          const h = globalThis.${hooksGlobalName};
          const icon = (name) => (props) => h.jsx(name, props);
          export const Database = icon("Database");
          export const Download = icon("Download");
          export const Filter = icon("Filter");
          export const Hash = icon("Hash");
          export const Loader2 = icon("Loader2");
          export const Plus = icon("Plus");
          export const RefreshCw = icon("RefreshCw");
          export const RotateCcw = icon("RotateCcw");
          export const Table2 = icon("Table2");
          export const Trash2 = icon("Trash2");
          export const Upload = icon("Upload");
          export const X = icon("X");
        `,
        "context/orren-provider$": `export const useOptionalOrren = () => globalThis.${ctxGetterName}();`,
      }),
    ],
    { jsx: "automatic" }
  );
}

const SAMPLE_DB_TABLE = {
  _id: "tbl_1",
  name: "items",
  columns: [{ columnId: "c1", name: "title", displayName: "Title", type: "string" }],
  permissions: { insert: true, delete: true },
};

test("Web OrrenDatabaseCollection, OrrenDatabasePanel, and OrrenDatabaseTableGrid issue zero live calls in preview mode or when auth is invalidated", async () => {
  const rt = createReconcilingRuntime();
  globalThis.__webDbGuardHooks = rt.hooks;
  let currentCtx = null;
  globalThis.__webDbGuardCtx = () => currentCtx;

  const {
    OrrenDatabaseCollection,
    OrrenDatabasePanel,
    OrrenDatabaseTableGrid,
  } = await loadWebDatabasePrimitives("__webDbGuardHooks", "__webDbGuardCtx");

  try {
    await assertNoUnhandledRejections(async () => {
      const calls = [];
      let invalidated = false;
      const client = {
        isAuthInvalidated: () => invalidated,
        listDatabases: async () => { calls.push("listDatabases"); return { databases: [] }; },
        getDatabase: async () => { calls.push("getDatabase"); return { database: { _id: "db_1", name: "App" }, tables: [SAMPLE_DB_TABLE] }; },
        subscribeDatabaseStream: async () => { calls.push("subscribeDatabaseStream"); },
        listDatabaseSnapshots: async () => { calls.push("listDatabaseSnapshots"); return { snapshots: [] }; },
        restoreDatabaseSnapshot: async () => { calls.push("restoreDatabaseSnapshot"); },
        queryDatabaseTable: async () => { calls.push("queryDatabaseTable"); return { rows: [], rowsReturned: 0, hasMore: false }; },
        insertDatabaseRow: async () => { calls.push("insertDatabaseRow"); },
        deleteDatabaseRow: async () => { calls.push("deleteDatabaseRow"); },
      };

      const exerciseAll = async (ctxOverride, isInvalidated) => {
        invalidated = isInvalidated;
        currentCtx = { authIdentityKey: "user_1", mode: "live", ...ctxOverride };

        rt.render(rt.hooks.jsx(OrrenDatabaseCollection, { client }));
        await flushAsync();

        let pRoot = rt.render(rt.hooks.jsx(OrrenDatabasePanel, { client, databaseId: "db_1" }));
        const snapTab = collectFibers(pRoot, (f) => f.type === "button" && collectText(f) === "snapshots")[0];
        snapTab.lastElement.props.onClick();
        rt.render(rt.hooks.jsx(OrrenDatabasePanel, { client, databaseId: "db_1" }));
        await flushAsync();

        let gRoot = rt.render(
          rt.hooks.jsx(OrrenDatabaseTableGrid, { client, databaseId: "db_1", table: SAMPLE_DB_TABLE })
        );
        const addBtn = collectFibers(gRoot, (f) => f.type === "button" && collectText(f).includes("Row"))[0];
        addBtn.lastElement.props.onClick();
        gRoot = rt.render(
          rt.hooks.jsx(OrrenDatabaseTableGrid, { client, databaseId: "db_1", table: SAMPLE_DB_TABLE })
        );
        const form = collectFibers(gRoot, (f) => f.type === "form")[0];
        form.lastElement.props.onSubmit({ preventDefault: () => {} });
        await flushAsync();
      };

      await exerciseAll({ mode: "preview" }, false);
      await exerciseAll({ designPreview: true }, false);
      await exerciseAll({ mode: "live", designPreview: false }, true);

      assert.deepEqual(
        calls,
        [],
        "preview mode and invalidated auth must issue zero database queries, streams, or mutations"
      );
    });
  } finally {
    rt.unmount();
    delete globalThis.__webDbGuardHooks;
    delete globalThis.__webDbGuardCtx;
  }
});

test("Web database primitives suppress AbortError and mid-flight auth invalidation without flashing error banners", async () => {
  const rt = createReconcilingRuntime();
  globalThis.__webDbAbortHooks = rt.hooks;
  let currentCtx = { authIdentityKey: "user_live", mode: "live", designPreview: false };
  globalThis.__webDbAbortCtx = () => currentCtx;

  const {
    OrrenDatabaseCollection,
    OrrenDatabasePanel,
    OrrenDatabaseTableGrid,
  } = await loadWebDatabasePrimitives("__webDbAbortHooks", "__webDbAbortCtx");

  const makeAbortError = () => {
    const err = new Error("Request aborted during auth teardown");
    err.name = "AbortError";
    return err;
  };

  try {
    await assertNoUnhandledRejections(async () => {
      // 1. AbortError rejections across collection, panel, and table grid never flash error banners
      const abortClient = {
        isAuthInvalidated: () => false,
        listDatabases: () => Promise.reject(makeAbortError()),
        getDatabase: () => Promise.reject(makeAbortError()),
        subscribeDatabaseStream: () => Promise.reject(makeAbortError()),
        listDatabaseSnapshots: () => Promise.reject(makeAbortError()),
        restoreDatabaseSnapshot: () => Promise.reject(makeAbortError()),
        queryDatabaseTable: () => Promise.reject(makeAbortError()),
        insertDatabaseRow: () => Promise.reject(makeAbortError()),
        deleteDatabaseRow: () => Promise.reject(makeAbortError()),
      };

      rt.render(rt.hooks.jsx(OrrenDatabaseCollection, { client: abortClient }));
      await flushAsync();
      let cRoot = rt.render(rt.hooks.jsx(OrrenDatabaseCollection, { client: abortClient }));
      assert.ok(!collectText(cRoot).includes("Request aborted"), "Collection must suppress AbortError");

      rt.render(rt.hooks.jsx(OrrenDatabasePanel, { client: abortClient, databaseId: "db_1" }));
      await flushAsync();
      let pRoot = rt.render(rt.hooks.jsx(OrrenDatabasePanel, { client: abortClient, databaseId: "db_1" }));
      assert.ok(!collectText(pRoot).includes("Request aborted"), "Panel getDatabase must suppress AbortError");
      const snapBtn = collectFibers(pRoot, (f) => f.type === "button" && collectText(f) === "snapshots")[0];
      snapBtn.lastElement.props.onClick();
      rt.render(rt.hooks.jsx(OrrenDatabasePanel, { client: abortClient, databaseId: "db_1" }));
      await flushAsync();
      pRoot = rt.render(rt.hooks.jsx(OrrenDatabasePanel, { client: abortClient, databaseId: "db_1" }));
      assert.ok(!collectText(pRoot).includes("Request aborted"), "Panel snapshots must suppress AbortError");

      rt.render(
        rt.hooks.jsx(OrrenDatabaseTableGrid, { client: abortClient, databaseId: "db_1", table: SAMPLE_DB_TABLE })
      );
      await flushAsync();
      let gRoot = rt.render(
        rt.hooks.jsx(OrrenDatabaseTableGrid, { client: abortClient, databaseId: "db_1", table: SAMPLE_DB_TABLE })
      );
      assert.ok(!collectText(gRoot).includes("Request aborted"), "Table grid query must suppress AbortError");

      // 2. Mid-flight auth invalidation suppresses non-abort errors & stale data across all three components
      let invalidated = false;
      const listDef = createDeferred();
      const getDbDef = createDeferred();
      const queryDef = createDeferred();
      const streamEvents = [];
      const midFlightClient = {
        isAuthInvalidated: () => invalidated,
        listDatabases: () => listDef.promise,
        getDatabase: () => getDbDef.promise,
        subscribeDatabaseStream: (_dbId, onEvent) => {
          streamEvents.push(onEvent);
          return new Promise(() => {});
        },
        listDatabaseSnapshots: () => Promise.resolve({ snapshots: [] }),
        restoreDatabaseSnapshot: () => Promise.resolve(),
        queryDatabaseTable: () => queryDef.promise,
        insertDatabaseRow: () => Promise.resolve(),
        deleteDatabaseRow: () => Promise.resolve(),
      };

      rt.render(rt.hooks.jsx(OrrenDatabaseCollection, { client: midFlightClient }));
      invalidated = true;
      listDef.reject(new Error("Unauthorized after logout"));
      await flushAsync();
      cRoot = rt.render(rt.hooks.jsx(OrrenDatabaseCollection, { client: midFlightClient }));
      assert.ok(!collectText(cRoot).includes("Unauthorized after logout"), "Collection must suppress post-invalidation error");

      invalidated = false;
      rt.render(rt.hooks.jsx(OrrenDatabasePanel, { client: midFlightClient, databaseId: "db_2" }));
      assert.equal(streamEvents.length, 1);
      invalidated = true;
      streamEvents[0]();
      getDbDef.reject(new Error("Token revoked"));
      await flushAsync();
      pRoot = rt.render(rt.hooks.jsx(OrrenDatabasePanel, { client: midFlightClient, databaseId: "db_2" }));
      assert.ok(!collectText(pRoot).includes("Token revoked"), "Panel must suppress post-invalidation error");

      invalidated = false;
      rt.render(
        rt.hooks.jsx(OrrenDatabaseTableGrid, { client: midFlightClient, databaseId: "db_2", table: SAMPLE_DB_TABLE })
      );
      invalidated = true;
      queryDef.reject(new Error("Session expired"));
      await flushAsync();
      gRoot = rt.render(
        rt.hooks.jsx(OrrenDatabaseTableGrid, { client: midFlightClient, databaseId: "db_2", table: SAMPLE_DB_TABLE })
      );
      assert.ok(!collectText(gRoot).includes("Session expired"), "Table grid must suppress post-invalidation error");
    });
  } finally {
    rt.unmount();
    delete globalThis.__webDbAbortHooks;
    delete globalThis.__webDbAbortCtx;
  }
});

test("OrrenMessageItem onCopy catches rejecting and synchronously throwing clipboard adapters without setting copied state or leaking timers", async () => {
  const rt = createReconcilingRuntime();
  globalThis.__rnMsgItemHooks = rt.hooks;
  let currentCtx = null;
  globalThis.__rnMsgItemCtx = () => currentCtx;

  const { OrrenMessageItem } = await loadBundledTs(
    ["ui-studio-react-native", "src", "components", "primitives", "orren-message-item.tsx"],
    [
      makeRnStubPlugin("__rnMsgItemHooks", {
        "context/orren-provider$": `export const useOrren = () => globalThis.__rnMsgItemCtx();`,
        "orren-feedback-card$": `export const OrrenMessageFeedbackBar = () => null;`,
        "orren-image-gallery$": `export const OrrenMessageAttachments = () => null;`,
        "orren-markdown$": `const h = globalThis.__rnMsgItemHooks; export const OrrenMarkdown = ({ content }) => h.jsx("Text", { children: content });`,
        "orren-mcp-connect-card$": `export const OrrenMcpConnectCard = () => null;`,
        "orren-reasoning-block$": `export const OrrenReasoningBlock = () => null;`,
        "orren-token-badge$": `export const OrrenTokenBadge = () => null;`,
        "orren-tool-call-card$": `export const OrrenToolCallCard = () => null;`,
        "orren-tool-call-group$": `export const OrrenToolCallGroup = () => null;`,
      }),
    ],
    { jsx: "automatic" }
  );

  try {
    await assertNoUnhandledRejections(async () => {
      const copyCalls = [];
      let copyImpl = async (text) => {
        copyCalls.push(text);
        throw new Error("Async clipboard rejection");
      };
      const sampleStep = {
        _id: "step_1",
        type: "assistant",
        content: "Hello clipboard",
        createdAt: Date.now(),
        isStreaming: false,
      };
      const renderItem = () => {
        currentCtx = {
          config: {
            behavior: { allowMessageCopy: true, showMessageTokenUsage: false, groupToolCalls: true },
            layout: {
              userMessageStyle: "bubble",
              agentMessageStyle: "flat",
              showAvatars: false,
              showSenderNames: false,
              showTimestamps: false,
            },
          },
          client: { getTrustedOrigins: () => [] },
          trustedOAuthOrigins: [],
          theme: TEST_THEME,
          adapters: { copyToClipboard: (text) => copyImpl(text) },
          activeSessionId: "sess_1",
          agentIdentity: { name: "Assistant" },
          userIdentity: { name: "You" },
        };
        return rt.render(rt.hooks.jsx(OrrenMessageItem, { step: sampleStep }));
      };

      const findCopyBtn = (root) =>
        collectFibers(
          root,
          (f) =>
            f.type === "Pressable" &&
            (collectText(f).includes("Copy") || collectText(f).includes("Copied"))
        )[0];

      // 1. Async rejection: zero unhandled rejections, does not flip to "Copied"
      let root = renderItem();
      findCopyBtn(root).lastElement.props.onPress();
      await flushAsync();
      root = renderItem();
      assert.ok(!collectText(root).includes("Copied"), "Async clipboard rejection must not set copied = true");

      // 2. Synchronous throw: zero unhandled rejections, does not flip to "Copied"
      copyImpl = (text) => {
        copyCalls.push(text);
        throw new Error("Sync clipboard failure");
      };
      root = renderItem();
      findCopyBtn(root).lastElement.props.onPress();
      await flushAsync();
      root = renderItem();
      assert.ok(!collectText(root).includes("Copied"), "Sync clipboard throw must not set copied = true");

      // 3. Deferred resolution after unmount: does not throw or leak timer
      const deferredCopy = createDeferred();
      copyImpl = (text) => {
        copyCalls.push(text);
        return deferredCopy.promise;
      };
      root = renderItem();
      findCopyBtn(root).lastElement.props.onPress();
      rt.unmount();
      deferredCopy.resolve();
      await flushAsync();

      // 4. Successful copy flips to "Copied" and unmount clears reset timer cleanly
      copyImpl = async (text) => {
        copyCalls.push(text);
      };
      root = renderItem();
      findCopyBtn(root).lastElement.props.onPress();
      await flushAsync();
      root = renderItem();
      assert.ok(collectText(root).includes("Copied"), "Successful clipboard write should show Copied");
      rt.unmount();

      assert.deepEqual(copyCalls, [
        "Hello clipboard",
        "Hello clipboard",
        "Hello clipboard",
        "Hello clipboard",
      ]);
    });
  } finally {
    rt.unmount();
    delete globalThis.__rnMsgItemHooks;
    delete globalThis.__rnMsgItemCtx;
  }
});

test("Web ArtifactPanelShareDrawer handleCopyLink catches clipboard rejections without unhandled rejections or false Copied state", async () => {
  const rt = createReconcilingRuntime();
  globalThis.__webShareHooks = rt.hooks;
  globalThis.__webShareCtx = () => ({ authIdentityKey: "user_share" });

  const { ArtifactPanelShareDrawer } = await loadBundledTs(
    ["ui-studio", "src", "components", "primitives", "parts", "artifact-panel-share.tsx"],
    [
      makeRnStubPlugin("__webShareHooks", {
        "^lucide-react$": `
          const h = globalThis.__webShareHooks;
          const icon = (name) => (props) => h.jsx(name, props);
          export const Check = icon("Check");
          export const Copy = icon("Copy");
          export const Globe = icon("Globe");
          export const Link2 = icon("Link2");
          export const Share2 = icon("Share2");
          export const Users = icon("Users");
          export const X = icon("X");
        `,
        "context/orren-provider$": `export const useOptionalOrren = () => globalThis.__webShareCtx();`,
      }),
    ],
    { jsx: "automatic" }
  );

  const origNavDesc = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  try {
    await assertNoUnhandledRejections(async () => {
      const clipboardWrites = [];
      let shouldReject = true;
      Object.defineProperty(globalThis, "navigator", {
        configurable: true,
        value: {
          clipboard: {
            writeText: async (text) => {
              clipboardWrites.push(text);
              if (shouldReject) {
                throw new Error("Permission denied in cross-origin iframe");
              }
            },
          },
        },
      });

      const artifact = {
        _id: "art_share_1",
        title: "Quarterly Plan",
        orgShareRole: "none",
        publicAccess: "view",
        publicShareToken: "tok_public_123",
        shares: [],
      };
      const client = { isAuthInvalidated: () => false };
      const renderDrawer = () =>
        rt.render(
          rt.hooks.jsx(ArtifactPanelShareDrawer, {
            artifact,
            client,
            publicShareOrigin: "https://app.example",
            onRefresh: async () => {},
            onClose: () => {},
          })
        );

      const findCopyButton = (root) =>
        collectFibers(
          root,
          (f) => f.type === "button" && (collectText(f).includes("Copy") || collectText(f).includes("Copied"))
        )[0];

      // 1. Rejecting navigator.clipboard.writeText -> zero unhandled rejection, stays "Copy"
      let root = renderDrawer();
      findCopyButton(root).lastElement.props.onClick();
      await flushAsync();
      root = renderDrawer();
      assert.ok(!collectText(root).includes("Copied"), "Rejected clipboard write must not show Copied");

      // 2. Succeeding navigator.clipboard.writeText -> shows "Copied" and cleans timer on unmount
      shouldReject = false;
      findCopyButton(root).lastElement.props.onClick();
      await flushAsync();
      root = renderDrawer();
      assert.ok(collectText(root).includes("Copied"), "Successful clipboard write should show Copied");
      rt.unmount();

      assert.deepEqual(clipboardWrites, [
        "https://app.example/s/tok_public_123",
        "https://app.example/s/tok_public_123",
      ]);
    });
  } finally {
    rt.unmount();
    if (origNavDesc) Object.defineProperty(globalThis, "navigator", origNavDesc);
    else delete globalThis.navigator;
    delete globalThis.__webShareHooks;
    delete globalThis.__webShareCtx;
  }
});

async function loadWebArtifactPrimitives(hooksGlobalName, ctxGetterName) {
  const lucideStub = `
    const h = globalThis.${hooksGlobalName};
    const icon = (name) => (props) => h.jsx(name, props);
    export const AlertTriangle = icon("AlertTriangle");
    export const Bot = icon("Bot");
    export const Check = icon("Check");
    export const Clock = icon("Clock");
    export const Copy = icon("Copy");
    export const Download = icon("Download");
    export const Edit3 = icon("Edit3");
    export const Eye = icon("Eye");
    export const FileText = icon("FileText");
    export const Folder = icon("Folder");
    export const FolderPlus = icon("FolderPlus");
    export const Globe = icon("Globe");
    export const History = icon("History");
    export const Image = icon("Image");
    export const Link2 = icon("Link2");
    export const Loader2 = icon("Loader2");
    export const MessageSquare = icon("MessageSquare");
    export const Plus = icon("Plus");
    export const RefreshCw = icon("RefreshCw");
    export const RotateCcw = icon("RotateCcw");
    export const Search = icon("Search");
    export const Share2 = icon("Share2");
    export const Sparkles = icon("Sparkles");
    export const Tag = icon("Tag");
    export const Trash2 = icon("Trash2");
    export const Users = icon("Users");
    export const X = icon("X");
  `;
  const [collectionMod, panelMod] = await Promise.all([
    loadBundledTs(
      ["ui-studio", "src", "components", "primitives", "orren-artifact-collection.tsx"],
      [
        makeRnStubPlugin(hooksGlobalName, {
          "^lucide-react$": lucideStub,
          "^diff$": `export const diffLines = () => [];`,
          "context/orren-provider$": `export const useOptionalOrren = () => globalThis.${ctxGetterName}();`,
          "orren-document-editor$": `export const OrrenDocumentEditor = () => null;`,
          "parts/artifact-panel-comments$": `export const ArtifactCommentsSidebar = () => null;`,
        }),
      ],
      { jsx: "automatic" }
    ),
    loadBundledTs(
      ["ui-studio", "src", "components", "primitives", "orren-artifact-panel.tsx"],
      [
        makeRnStubPlugin(hooksGlobalName, {
          "^lucide-react$": lucideStub,
          "^diff$": `export const diffLines = () => [];`,
          "context/orren-provider$": `export const useOptionalOrren = () => globalThis.${ctxGetterName}();`,
          "orren-document-editor$": `export const OrrenDocumentEditor = () => null;`,
          "parts/artifact-panel-comments$": `export const ArtifactCommentsSidebar = () => null;`,
        }),
      ],
      { jsx: "automatic" }
    ),
  ]);
  return {
    OrrenArtifactCollection: collectionMod.OrrenArtifactCollection,
    OrrenArtifactPanel: panelMod.OrrenArtifactPanel,
  };
}

test("Web OrrenArtifactCollection and OrrenArtifactPanel safely accept null client without WeakMap TypeError and issue zero live calls in preview or invalidated auth", async () => {
  const rt = createReconcilingRuntime();
  globalThis.__webArtGuardHooks = rt.hooks;
  let currentCtx = { authIdentityKey: "user_preview", mode: "preview" };
  globalThis.__webArtGuardCtx = () => currentCtx;

  const { OrrenArtifactCollection, OrrenArtifactPanel } =
    await loadWebArtifactPrimitives("__webArtGuardHooks", "__webArtGuardCtx");

  try {
    await assertNoUnhandledRejections(async () => {
      // 1. Null / undefined client in preview mode must NEVER throw WeakMap TypeError
      assert.doesNotThrow(() => {
        rt.render(rt.hooks.jsx(OrrenArtifactCollection, { client: null }));
        rt.render(rt.hooks.jsx(OrrenArtifactCollection, { client: undefined }));
        rt.render(rt.hooks.jsx(OrrenArtifactPanel, { client: null, artifactId: "art_null" }));
        rt.render(rt.hooks.jsx(OrrenArtifactPanel, { client: undefined, artifactId: "art_null" }));
      });
      await flushAsync();

      // 2. Preview mode & invalidated auth issue zero live calls/streams across both components
      const calls = [];
      let invalidated = false;
      const client = {
        isAuthInvalidated: () => invalidated,
        listArtifactsWorkspace: async () => { calls.push("listArtifactsWorkspace"); return { artifacts: [], sharedWithMe: [], trashedArtifacts: [], folders: [], tags: [] }; },
        searchArtifacts: async () => { calls.push("searchArtifacts"); return { results: [] }; },
        createArtifactPage: async () => { calls.push("createArtifactPage"); return { artifact: { _id: "art_new" } }; },
        createArtifactFolder: async () => { calls.push("createArtifactFolder"); },
        restoreArtifact: async () => { calls.push("restoreArtifact"); },
        trashArtifact: async () => { calls.push("trashArtifact"); },
        emptyArtifactTrash: async () => { calls.push("emptyArtifactTrash"); },
        getArtifact: async () => { calls.push("getArtifact"); return { artifact: { _id: "art_1", type: "page", title: "Doc", revision: 1, markdown: "", comments: [], presence: [], effectiveRole: "owner" } }; },
        subscribeArtifactStream: async () => { calls.push("subscribeArtifactStream"); },
        heartbeatArtifactPresence: async () => { calls.push("heartbeatArtifactPresence"); },
        downloadArtifactImageBlob: async () => { calls.push("downloadArtifactImageBlob"); return new Blob(); },
        getArtifactImageUrl: () => "",
      };

      const exerciseBlocked = async (ctxOverride, isInvalidated) => {
        invalidated = isInvalidated;
        currentCtx = { authIdentityKey: "user_guard", mode: "live", ...ctxOverride };

        let cRoot = rt.render(rt.hooks.jsx(OrrenArtifactCollection, { client }));
        const newPageBtn = collectFibers(cRoot, (f) => f.type === "button" && collectText(f).includes("New Page"))[0];
        newPageBtn?.lastElement.props.onClick();
        await flushAsync();

        rt.render(rt.hooks.jsx(OrrenArtifactPanel, { client, artifactId: "art_1", refreshSignal: 1 }));
        await flushAsync();
      };

      await exerciseBlocked({ mode: "preview" }, false);
      await exerciseBlocked({ designPreview: true }, false);
      await exerciseBlocked({ mode: "live", designPreview: false }, true);

      assert.deepEqual(
        calls,
        [],
        "preview mode and invalidated auth must issue zero artifact queries, streams, heartbeats, or mutations"
      );
    });
  } finally {
    rt.unmount();
    delete globalThis.__webArtGuardHooks;
    delete globalThis.__webArtGuardCtx;
  }
});

test("Web OrrenArtifactCollection and OrrenArtifactPanel suppress AbortError, mid-flight auth invalidation, and post-unmount loadWorkspace reloads", async () => {
  const rt = createReconcilingRuntime();
  globalThis.__webArtAbortHooks = rt.hooks;
  let currentCtx = { authIdentityKey: "user_live", mode: "live", designPreview: false };
  globalThis.__webArtAbortCtx = () => currentCtx;

  const { OrrenArtifactCollection, OrrenArtifactPanel } =
    await loadWebArtifactPrimitives("__webArtAbortHooks", "__webArtAbortCtx");

  const makeAbortError = () => {
    const err = new Error("Request aborted during teardown");
    err.name = "AbortError";
    return err;
  };

  try {
    await assertNoUnhandledRejections(async () => {
      // 1. AbortError rejections never flash error messages
      const abortClient = {
        isAuthInvalidated: () => false,
        listArtifactsWorkspace: () => Promise.reject(makeAbortError()),
        searchArtifacts: () => Promise.reject(makeAbortError()),
        getArtifact: () => Promise.reject(makeAbortError()),
        subscribeArtifactStream: () => Promise.reject(makeAbortError()),
        heartbeatArtifactPresence: () => Promise.reject(makeAbortError()),
        downloadArtifactImageBlob: () => Promise.reject(makeAbortError()),
        getArtifactImageUrl: () => "",
      };

      rt.render(rt.hooks.jsx(OrrenArtifactCollection, { client: abortClient }));
      await flushAsync();
      let cRoot = rt.render(rt.hooks.jsx(OrrenArtifactCollection, { client: abortClient }));
      assert.ok(!collectText(cRoot).includes("Request aborted"), "Collection must suppress AbortError");

      rt.render(rt.hooks.jsx(OrrenArtifactPanel, { client: abortClient, artifactId: "art_abort" }));
      await flushAsync();
      let pRoot = rt.render(rt.hooks.jsx(OrrenArtifactPanel, { client: abortClient, artifactId: "art_abort" }));
      assert.ok(!collectText(pRoot).includes("Request aborted"), "Panel must suppress AbortError");

      // 2. Mid-flight auth invalidation suppresses errors across collection and panel
      let invalidated = false;
      const wsDef = createDeferred();
      const artDef = createDeferred();
      const midClient = {
        isAuthInvalidated: () => invalidated,
        listArtifactsWorkspace: () => wsDef.promise,
        getArtifact: () => artDef.promise,
        subscribeArtifactStream: () => new Promise(() => {}),
        heartbeatArtifactPresence: () => Promise.resolve(),
        downloadArtifactImageBlob: () => Promise.resolve(new Blob()),
        getArtifactImageUrl: () => "",
      };

      rt.render(rt.hooks.jsx(OrrenArtifactCollection, { client: midClient }));
      invalidated = true;
      wsDef.reject(new Error("Unauthorized after logout"));
      await flushAsync();
      cRoot = rt.render(rt.hooks.jsx(OrrenArtifactCollection, { client: midClient }));
      assert.ok(!collectText(cRoot).includes("Unauthorized after logout"), "Collection must suppress post-invalidation error");

      invalidated = false;
      rt.render(rt.hooks.jsx(OrrenArtifactPanel, { client: midClient, artifactId: "art_mid" }));
      invalidated = true;
      artDef.reject(new Error("Session token revoked"));
      await flushAsync();
      pRoot = rt.render(rt.hooks.jsx(OrrenArtifactPanel, { client: midClient, artifactId: "art_mid" }));
      assert.ok(!collectText(pRoot).includes("Session token revoked"), "Panel must suppress post-invalidation error");

      // 3. Unmounting mid-mutation does not trigger follow-up listArtifactsWorkspace() reload
      let workspaceLoads = 0;
      const createDef = createDeferred();
      const unmountClient = {
        isAuthInvalidated: () => false,
        listArtifactsWorkspace: async () => {
          workspaceLoads += 1;
          return { artifacts: [], sharedWithMe: [], trashedArtifacts: [], folders: [], tags: [] };
        },
        createArtifactPage: () => createDef.promise,
      };
      rt.render(rt.hooks.jsx(OrrenArtifactCollection, { client: unmountClient }));
      await flushAsync();
      cRoot = rt.render(rt.hooks.jsx(OrrenArtifactCollection, { client: unmountClient }));
      assert.equal(workspaceLoads, 1, "Initial mount loads workspace once");

      const newPageBtn = collectFibers(cRoot, (f) => f.type === "button" && collectText(f).includes("New Page"))[0];
      assert.ok(newPageBtn, "Expected New Page button");
      newPageBtn.lastElement.props.onClick();
      rt.unmount();
      createDef.resolve({ artifact: { _id: "art_created_after_unmount" } });
      await flushAsync();
      assert.equal(workspaceLoads, 1, "Post-unmount mutation completion must not trigger follow-up loadWorkspace()");
    });
  } finally {
    rt.unmount();
    delete globalThis.__webArtAbortHooks;
    delete globalThis.__webArtAbortCtx;
  }
});

async function loadWebSessionHeader(hooksGlobalName, ctxGetterName) {
  const mod = await loadBundledTs(
    ["ui-studio", "src", "components", "primitives", "orren-session-header.tsx"],
    [
      makeRnStubPlugin(hooksGlobalName, {
        "^lucide-react$": `
          const h = globalThis.${hooksGlobalName};
          const icon = (name) => (props) => h.jsx(name, props);
          export const Archive = icon("Archive");
          export const ArchiveRestore = icon("ArchiveRestore");
          export const EllipsisVertical = icon("EllipsisVertical");
          export const FileText = icon("FileText");
          export const FolderOpen = icon("FolderOpen");
          export const Image = icon("Image");
          export const Loader2 = icon("Loader2");
          export const Menu = icon("Menu");
          export const Paperclip = icon("Paperclip");
          export const Plus = icon("Plus");
          export const Search = icon("Search");
          export const Sparkles = icon("Sparkles");
          export const Table2 = icon("Table2");
          export const Users = icon("Users");
          export const X = icon("X");
        `,
        "context/orren-provider$": `export const useOrren = () => globalThis.${ctxGetterName}();`,
        "orren-token-badge$": `export const OrrenTokenBadge = () => null;`,
        "orren-session-files$": `export const OrrenSessionFiles = () => null;`,
        "orren-tool-permissions-popover$": `export const OrrenToolPermissionsPopover = () => null;`,
        "orren-session-feedback-popover$": `export const OrrenSessionFeedbackPopover = () => null;`,
        "orren-memory-drawer$": `export const OrrenMemoryButton = () => null;`,
      }),
    ],
    { jsx: "automatic" }
  );
  return mod.OrrenSessionHeader;
}

test("Web SessionArtifactsPopover blocks live calls in preview or invalidated auth and discards stale mid-flight or post-unmount resolutions", async () => {
  const rt = createReconcilingRuntime();
  let stateWriteCount = 0;
  const origUseState = rt.hooks.useState;
  rt.hooks.useState = (init) => {
    const [val, setVal] = origUseState(init);
    return [
      val,
      (next) => {
        stateWriteCount += 1;
        return setVal(next);
      },
    ];
  };
  globalThis.__webHeaderArtHooks = rt.hooks;
  let currentCtx = null;
  globalThis.__webHeaderArtCtx = () => currentCtx;

  const OrrenSessionHeader = await loadWebSessionHeader(
    "__webHeaderArtHooks",
    "__webHeaderArtCtx"
  );

  try {
    await assertNoUnhandledRejections(async () => {
      const openedIds = [];
      let invalidated = false;
      let listCalls = 0;
      let createCalls = 0;
      let listImpl = async () => {
        listCalls += 1;
        return {
          artifacts: [{ _id: "art_live", type: "page", title: "Live Spec", revision: 2 }],
          sharedWithMe: [],
        };
      };
      let createImpl = async () => {
        createCalls += 1;
        return { artifact: { _id: "art_created" } };
      };
      const makeClient = () => ({
        isAuthInvalidated: () => invalidated,
        invalidateAuth: () => {
          invalidated = true;
        },
        listArtifactsWorkspace: () => listImpl(),
        createArtifactPage: (payload) => createImpl(payload),
      });
      const renderHeader = (overrides = {}) => {
        currentCtx = {
          authIdentityKey: "user_hdr",
          mode: "live",
          config: {
            layout: { showHeader: true },
            behavior: { allowArtifacts: true, allowFileUploads: false, allowSessionArchive: false, tokenUsageDisplay: "none" },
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
          client: makeClient(),
          activeArtifactId: null,
          openArtifact: (id) => openedIds.push(id),
          closeArtifact: () => {},
          ...overrides,
        };
        return rt.render(rt.hooks.jsx(OrrenSessionHeader, {}));
      };
      const findTrigger = (root) =>
        collectFibers(root, (f) => f.type === "button" && f.lastElement?.props?.title === "Open Artifacts side panel")[0];
      const findNewPageBtn = (root) =>
        collectFibers(root, (f) => f.type === "button" && collectText(f).includes("New Page"))[0];

      // 1. mode: "preview" -> zero listArtifactsWorkspace and zero createArtifactPage calls
      let root = renderHeader({ mode: "preview" });
      findTrigger(root).lastElement.props.onClick();
      root = renderHeader({ mode: "preview" });
      findNewPageBtn(root).lastElement.props.onClick();
      await flushAsync();
      assert.equal(listCalls, 0, "preview mode must issue zero listArtifactsWorkspace calls");
      assert.equal(createCalls, 0, "preview mode must issue zero createArtifactPage calls");

      // 2. isAuthInvalidated() === true -> zero listArtifactsWorkspace and zero createArtifactPage calls
      rt.unmount();
      invalidated = true;
      root = renderHeader({ mode: "live" });
      findTrigger(root).lastElement.props.onClick();
      root = renderHeader({ mode: "live" });
      findNewPageBtn(root).lastElement.props.onClick();
      await flushAsync();
      assert.equal(listCalls, 0, "invalidated client must issue zero listArtifactsWorkspace calls");
      assert.equal(createCalls, 0, "invalidated client must issue zero createArtifactPage calls");

      // 3. Mid-flight client.invalidateAuth() discards stale listArtifactsWorkspace and createArtifactPage resolutions
      rt.unmount();
      invalidated = false;
      const midListDef = createDeferred();
      const midCreateDef = createDeferred();
      listImpl = () => {
        listCalls += 1;
        return midListDef.promise;
      };
      createImpl = () => {
        createCalls += 1;
        return midCreateDef.promise;
      };
      const midClient = makeClient();
      root = renderHeader({ client: midClient });
      findTrigger(root).lastElement.props.onClick();
      root = renderHeader({ client: midClient });
      findNewPageBtn(root).lastElement.props.onClick();
      assert.equal(listCalls, 1);
      assert.equal(createCalls, 1);

      midClient.invalidateAuth();
      const writesAfterInvalidate = stateWriteCount;
      midListDef.resolve({
        artifacts: [{ _id: "art_stale", type: "page", title: "Stale Workspace Doc", revision: 1 }],
        sharedWithMe: [{ _id: "art_shared", type: "page", title: "Stale Shared Doc", revision: 1, effectiveRole: "viewer" }],
      });
      midCreateDef.resolve({ artifact: { _id: "art_stale_created" } });
      await flushAsync();
      assert.equal(stateWriteCount, writesAfterInvalidate, "mid-flight auth invalidation must skip all state writes");
      root = renderHeader({ client: midClient });
      assert.ok(!collectText(root).includes("Stale Workspace Doc"), "stale artifact title must not render after auth invalidation");
      assert.ok(!collectText(root).includes("Stale Shared Doc"), "stale shared artifact title must not render after auth invalidation");
      assert.deepEqual(openedIds, [], "mid-flight auth invalidation must not open created artifact");

      // 4. Unmounting before resolution discards stale listArtifactsWorkspace & createArtifactPage resolutions
      rt.unmount();
      invalidated = false;
      const unmountListDef = createDeferred();
      const unmountCreateDef = createDeferred();
      listImpl = () => {
        listCalls += 1;
        return unmountListDef.promise;
      };
      createImpl = () => {
        createCalls += 1;
        return unmountCreateDef.promise;
      };
      const unmountClient = makeClient();
      root = renderHeader({ client: unmountClient });
      findTrigger(root).lastElement.props.onClick();
      root = renderHeader({ client: unmountClient });
      findNewPageBtn(root).lastElement.props.onClick();
      rt.unmount();
      const writesAfterUnmount = stateWriteCount;
      unmountListDef.resolve({
        artifacts: [{ _id: "art_unmount", type: "page", title: "Post-Unmount Doc", revision: 1 }],
        sharedWithMe: [],
      });
      unmountCreateDef.resolve({ artifact: { _id: "art_unmount_created" } });
      await flushAsync();
      assert.equal(stateWriteCount, writesAfterUnmount, "post-unmount resolutions must skip all state writes");
      assert.deepEqual(openedIds, [], "post-unmount createArtifactPage resolution must not open artifact");

      // 5. Active live mode loads and renders artifacts normally
      invalidated = false;
      listImpl = async () => {
        listCalls += 1;
        return {
          artifacts: [{ _id: "art_live", type: "page", title: "Live Spec", revision: 2 }],
          sharedWithMe: [],
        };
      };
      const liveClient = makeClient();
      root = renderHeader({ client: liveClient });
      findTrigger(root).lastElement.props.onClick();
      await flushAsync();
      root = renderHeader({ client: liveClient });
      assert.ok(collectText(root).includes("Live Spec"), "active live mode should render loaded artifact");
    });
  } finally {
    rt.unmount();
    delete globalThis.__webHeaderArtHooks;
    delete globalThis.__webHeaderArtCtx;
  }
});
