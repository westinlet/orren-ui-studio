import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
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
  return import(
    `data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`
  );
}

function createHookRuntime() {
  const states = [];
  const refs = [];
  const memos = [];
  const effects = [];
  let sIdx = 0;
  let rIdx = 0;
  let mIdx = 0;
  let eIdx = 0;
  const hooks = {
    useState(init) {
      const idx = sIdx++;
      if (!(idx in states)) {
        states[idx] = typeof init === "function" ? init() : init;
      }
      const setState = (next) => {
        states[idx] = typeof next === "function" ? next(states[idx]) : next;
      };
      return [states[idx], setState];
    },
    useRef(init) {
      const idx = rIdx++;
      if (!(idx in refs)) refs[idx] = { current: init };
      return refs[idx];
    },
    useMemo(fn, deps) {
      const idx = mIdx++;
      const prev = memos[idx];
      const same =
        prev &&
        deps &&
        prev.deps &&
        deps.length === prev.deps.length &&
        deps.every((d, i) => Object.is(d, prev.deps[i]));
      if (same) return prev.val;
      const val = fn();
      memos[idx] = { val, deps };
      return val;
    },
    useCallback(fn, deps) {
      return hooks.useMemo(() => fn, deps);
    },
    useEffect(fn, deps) {
      const idx = eIdx++;
      const prev = effects[idx];
      const same =
        prev &&
        deps &&
        prev.deps &&
        deps.length === prev.deps.length &&
        deps.every((d, i) => Object.is(d, prev.deps[i]));
      if (!same) {
        effects[idx] = { fn, deps, cleanup: prev?.cleanup, pending: true };
      }
    },
    useSyncExternalStore(_sub, getSnap) {
      return getSnap();
    },
  };
  return {
    hooks,
    resetCursors() {
      sIdx = 0;
      rIdx = 0;
      mIdx = 0;
      eIdx = 0;
    },
    runEffects() {
      for (const eff of effects) {
        if (eff && eff.pending) {
          eff.pending = false;
          if (typeof eff.cleanup === "function") eff.cleanup();
          eff.cleanup = eff.fn();
        }
      }
    },
    unmount() {
      for (const eff of effects) {
        if (eff && typeof eff.cleanup === "function") {
          eff.cleanup();
          eff.cleanup = undefined;
        }
      }
    },
  };
}

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeStubPlugin(globalKey, extraVirtual = {}) {
  return {
    name: `stub-${globalKey}`,
    setup(b) {
      b.onResolve({ filter: /^react(\/jsx-runtime)?$/ }, (a) => ({
        path: a.path,
        namespace: "react-stub",
      }));
      b.onLoad({ filter: /.*/, namespace: "react-stub" }, () => ({
        contents: `
          const h = globalThis.${globalKey};
          export const useState = (...a) => h.useState(...a);
          export const useRef = (...a) => h.useRef(...a);
          export const useMemo = (...a) => h.useMemo(...a);
          export const useCallback = (...a) => h.useCallback(...a);
          export const useEffect = (...a) => h.useEffect(...a);
          export const useSyncExternalStore = (...a) => h.useSyncExternalStore(...a);
          export const createContext = (v) => ({ _v: v });
          export const useContext = (c) => c?._v;
          export const jsx = (type, props) => ({ type, props });
          export const jsxs = (type, props) => ({ type, props });
          export const Fragment = (p) => p.children;
          export default { useState, useRef, useMemo, useCallback, useEffect, useSyncExternalStore };
        `,
        loader: "js",
      }));
      b.onResolve({ filter: /^lucide-react$/ }, (a) => ({
        path: a.path,
        namespace: "icons-stub",
      }));
      b.onLoad({ filter: /.*/, namespace: "icons-stub" }, () => ({
        contents: `const I = () => null; export { I as AlertTriangle, I as ArrowUp, I as BookmarkPlus, I as Bot, I as Check, I as CheckCircle2, I as ChevronDown, I as ChevronLeft, I as ChevronRight, I as Clock, I as Copy, I as Download, I as Edit3, I as ExternalLink, I as Eye, I as FileText, I as Folder, I as FolderOpen, I as Globe, I as History, I as Image, I as KeyRound, I as Link2, I as Loader2, I as Maximize2, I as MessageSquare, I as Paperclip, I as Plug, I as RefreshCw, I as RotateCcw, I as Search, I as Share2, I as Sparkles, I as Tag, I as Trash2, I as Users, I as X };`,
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

function findElements(node, pred, out = []) {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const item of node) findElements(item, pred, out);
    return out;
  }
  if (pred(node)) out.push(node);
  if (node.props?.children) findElements(node.props.children, pred, out);
  return out;
}

test("Web and RN clients assert auth epoch after fetch and after body parsing", async () => {
  const { OrrenRestClient } = await import(pathToFileURL(webDistEsm).href);
  const { OrrenNativeClient } = await loadBundledTs(
    ["ui-studio-react-native", "src", "client", "orren-native-client.ts"],
    [
      {
        name: "rn-attest-stub",
        setup(b) {
          b.onResolve({ filter: /native-attestation/ }, (a) => ({
            path: a.path,
            namespace: "rn-stub",
          }));
          b.onLoad({ filter: /.*/, namespace: "rn-stub" }, () => ({
            contents: `export const createNativeAttestationProvider = () => ({ platform: "ios", ensureDeviceKey: async () => ({ keyId: "k", jkt: "j" }), attest: async () => ({}), signChallenge: async () => "sig", createPoPHeader: async () => "pop" });`,
            loader: "js",
          }));
        },
      },
    ]
  );

  const origFetch = globalThis.fetch;
  try {
    // Web requestJson: invalidate while fetch pending
    let fetchDef = createDeferred();
    globalThis.fetch = () => fetchDef.promise;
    let webClient = new OrrenRestClient({ gatewayUrl: "https://gw.example", authToken: "tok_a" });
    let p = webClient.listAgents();
    webClient.invalidateAuth();
    fetchDef.resolve(new Response(JSON.stringify({ agents: [] }), { status: 200 }));
    await assert.rejects(p, { name: "AbortError" });

    // Web requestJson: invalidate while res.json() pending
    let bodyDef = createDeferred();
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      statusText: "OK",
      headers: new Headers(),
      json: () => bodyDef.promise,
    });
    webClient = new OrrenRestClient({ gatewayUrl: "https://gw.example", authToken: "tok_a" });
    p = webClient.listAgents();
    await new Promise((r) => setTimeout(r, 0));
    webClient.invalidateAuth();
    bodyDef.resolve({ agents: [{ _id: "ag_secret" }] });
    await assert.rejects(p, { name: "AbortError" });

    // Web downloadFileBlob & downloadArtifactImageBlob: invalidate while res.blob() pending
    for (const invoke of [
      (c) => c.downloadFileBlob("s1", "f1"),
      (c) => c.downloadArtifactImageBlob("a1"),
    ]) {
      const blobDef = createDeferred();
      globalThis.fetch = async () => ({
        ok: true,
        status: 200,
        headers: new Headers(),
        blob: () => blobDef.promise,
      });
      webClient = new OrrenRestClient({ gatewayUrl: "https://gw.example", authToken: "tok_a" });
      p = invoke(webClient);
      await new Promise((r) => setTimeout(r, 0));
      webClient.invalidateAuth();
      blobDef.resolve(new Blob(["secret"]));
      await assert.rejects(p, { name: "AbortError" });
    }

    // Web editArtifactPage: invalidate while res.json() pending
    bodyDef = createDeferred();
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: () => bodyDef.promise,
    });
    webClient = new OrrenRestClient({ gatewayUrl: "https://gw.example", authToken: "tok_a" });
    p = webClient.editArtifactPage("a1", { baseRevision: 1, content: "hi" });
    await new Promise((r) => setTimeout(r, 0));
    webClient.invalidateAuth();
    bodyDef.resolve({ ok: true, revision: 2 });
    await assert.rejects(p, { name: "AbortError" });

    // RN requestJson & editArtifactPage: invalidate while fetch pending & while json() pending
    for (const invoke of [
      (c) => c.listAgents(),
      (c) => c.editArtifactPage("a1", { baseRevision: 1, content: "hi" }),
    ]) {
      fetchDef = createDeferred();
      globalThis.fetch = () => fetchDef.promise;
      let rnClient = new OrrenNativeClient({ gatewayUrl: "https://gw.example", authToken: "tok_a" });
      p = invoke(rnClient);
      rnClient.invalidateAuth();
      fetchDef.resolve(new Response(JSON.stringify({ agents: [], ok: true }), { status: 200 }));
      await assert.rejects(p, { name: "AbortError" });

      bodyDef = createDeferred();
      globalThis.fetch = async () => ({
        ok: true,
        status: 200,
        headers: new Headers(),
        json: () => bodyDef.promise,
      });
      rnClient = new OrrenNativeClient({ gatewayUrl: "https://gw.example", authToken: "tok_a" });
      p = invoke(rnClient);
      await new Promise((r) => setTimeout(r, 0));
      rnClient.invalidateAuth();
      bodyDef.resolve({ agents: [], ok: true });
      await assert.rejects(p, { name: "AbortError" });
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("Artifact drawers guard async callbacks against identity swap and AbortError", async () => {
  const histRt = createHookRuntime();
  const shareRt = createHookRuntime();
  const metaRt = createHookRuntime();
  globalThis.__isoHistHooks = histRt.hooks;
  globalThis.__isoShareHooks = shareRt.hooks;
  globalThis.__isoMetaHooks = metaRt.hooks;

  let currentOrrenCtx = { authIdentityKey: "user_a" };
  globalThis.__isoGetOrrenCtx = () => currentOrrenCtx;

  const providerStub = `export const useOptionalOrren = () => globalThis.__isoGetOrrenCtx(); export const useOrren = () => globalThis.__isoGetOrrenCtx();`;
  const [
    { ArtifactPanelHistoryDrawer },
    { ArtifactPanelShareDrawer },
    { ArtifactPanelMetaBar },
  ] = await Promise.all([
    loadBundledTs(
      ["ui-studio", "src", "components", "primitives", "parts", "artifact-panel-history.tsx"],
      [makeStubPlugin("__isoHistHooks", { "orren-provider$": providerStub, "^diff$": "export const diffLines = () => [];" })],
      { jsx: "automatic" }
    ),
    loadBundledTs(
      ["ui-studio", "src", "components", "primitives", "parts", "artifact-panel-share.tsx"],
      [makeStubPlugin("__isoShareHooks", { "orren-provider$": providerStub })],
      { jsx: "automatic" }
    ),
    loadBundledTs(
      ["ui-studio", "src", "components", "primitives", "parts", "artifact-panel-header.tsx"],
      [makeStubPlugin("__isoMetaHooks", { "orren-provider$": providerStub })],
      { jsx: "automatic" }
    ),
  ]);

  try {
    // 1. ArtifactPanelHistoryDrawer: out-of-order listArtifactVersions
    const v1Def = createDeferred();
    const v2Def = createDeferred();
    let listCall = 0;
    const histCalls = [];
    const histClient = {
      isAuthInvalidated: () => false,
      listArtifactVersions: () => (++listCall === 1 ? v1Def.promise : v2Def.promise),
      restoreArtifactVersion: async () => {},
    };
    const renderHist = (rev, idKey) => {
      currentOrrenCtx = { authIdentityKey: idKey };
      histRt.resetCursors();
      const tree = ArtifactPanelHistoryDrawer({
        artifact: { _id: "art_1", revision: rev, markdown: "cur", title: "Doc" },
        client: histClient,
        canEdit: true,
        onRestored: async () => { histCalls.push("restored"); },
        onClose: () => { histCalls.push("closed"); },
      });
      histRt.runEffects();
      return tree;
    };
    renderHist(2, "user_a");
    renderHist(3, "user_a");
    v2Def.resolve({ versions: [{ _id: "v3", revision: 3, authorName: "B", createdAt: 2, markdown: "new" }] });
    await new Promise((r) => setTimeout(r, 0));
    v1Def.resolve({ versions: [{ _id: "v1", revision: 1, authorName: "A", createdAt: 1, markdown: "old" }] });
    await new Promise((r) => setTimeout(r, 0));
    const tree = renderHist(3, "user_a");
    const verButtons = findElements(tree, (n) => n.type === "button" && n.props?.className?.includes?.("orren-history-item"));
    assert.equal(verButtons.length, 1);
    assert.equal(verButtons[0].props.children[0].props.children[0].props.children[1], 3);

    // 2. ArtifactPanelShareDrawer: identity swap during removeShare suppresses onRefresh & AbortError is caught
    const rmDef = createDeferred();
    let shareRefreshed = 0;
    const shareClient = {
      isAuthInvalidated: () => false,
      removeArtifactShare: () => rmDef.promise,
      setArtifactOrgShareRole: () => {
        const e = new Error("aborted");
        e.name = "AbortError";
        return Promise.reject(e);
      },
    };
    const renderShare = (idKey) => {
      currentOrrenCtx = { authIdentityKey: idKey };
      shareRt.resetCursors();
      const t = ArtifactPanelShareDrawer({
        artifact: {
          _id: "art_1",
          title: "Doc",
          orgShareRole: "none",
          publicAccess: "off",
          shares: [{ _id: "sh_1", granteeUserId: "u2", role: "viewer" }],
        },
        client: shareClient,
        onRefresh: async () => { shareRefreshed += 1; },
        onClose: () => {},
      });
      shareRt.runEffects();
      return t;
    };
    const shareTree = renderShare("user_a");
    const revokeBtn = findElements(shareTree, (n) => n.props?.title === "Revoke access")[0];
    revokeBtn.props.onClick();
    renderShare("user_b");
    rmDef.resolve();
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(shareRefreshed, 0, "Stale removeShare must not call onRefresh after identity swap");
    const orgSelect = findElements(shareTree, (n) => n.type === "select")[0];
    orgSelect.props.onChange({ target: { value: "viewer" } });
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(shareRefreshed, 0);

    // 3. ArtifactPanelMetaBar: identity swap during trash suppresses onArtifactChanged & onClose
    const trashDef = createDeferred();
    const metaCalls = [];
    const metaClient = {
      isAuthInvalidated: () => false,
      trashArtifact: () => trashDef.promise,
    };
    const renderMeta = (idKey) => {
      currentOrrenCtx = { authIdentityKey: idKey };
      metaRt.resetCursors();
      const t = ArtifactPanelMetaBar({
        artifact: { _id: "art_1", folderId: null, path: "/", tags: [] },
        client: metaClient,
        folders: [],
        isOwner: true,
        onRefresh: async () => { metaCalls.push("refresh"); },
        onArtifactChanged: () => { metaCalls.push("changed"); },
        onClose: () => { metaCalls.push("close"); },
      });
      metaRt.runEffects();
      return t;
    };
    const metaTree = renderMeta("user_a");
    const trashBtn = findElements(metaTree, (n) => n.props?.title === "Move to Trash")[0];
    trashBtn.props.onClick();
    renderMeta("user_b");
    trashDef.resolve();
    await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual(metaCalls, [], "Stale trashArtifact must not fire callbacks after identity swap");
  } finally {
    histRt.unmount();
    shareRt.unmount();
    metaRt.unmount();
    for (const k of ["__isoHistHooks", "__isoShareHooks", "__isoMetaHooks", "__isoGetOrrenCtx"]) {
      delete globalThis[k];
    }
  }
});

test("Generated image tile guards save-to-artifact against identity swap and AbortError", async () => {
  const imgRt = createHookRuntime();
  globalThis.__isoImgHooks = imgRt.hooks;

  let currentOrrenCtx = { authIdentityKey: "user_a" };
  globalThis.__isoGetImgOrrenCtx = () => currentOrrenCtx;
  globalThis.__isoGalleryCtx = () => ({
    filePreviewUrls: { f1: "https://cdn.example/img.png" },
    filePreviewErrors: {},
    requestFilePreviewUrl: async () => {},
    openImageGallery: () => {},
  });

  const providerStub = `export const useOptionalOrren = () => globalThis.__isoGetImgOrrenCtx(); export const useOrren = () => globalThis.__isoGetImgOrrenCtx();`;
  const { OrrenGeneratedImageCard } = await loadBundledTs(
    ["ui-studio", "src", "components", "primitives", "orren-generated-image-card.tsx"],
    [
      makeStubPlugin("__isoImgHooks", {
        "orren-provider$": providerStub,
        "orren-image-gallery$": `export const useGalleryContext = () => globalThis.__isoGalleryCtx();`,
      }),
    ],
    { jsx: "automatic" }
  );

  const origWindow = globalThis.window;
  globalThis.window = {
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
    location: { origin: "https://app.example" },
  };
  try {
    const saveDef = createDeferred();
    const openedArtifacts = [];
    const imgClient = {
      isAuthInvalidated: () => false,
      saveSessionImageAsArtifact: () => saveDef.promise,
    };
    const renderCard = (idKey) => {
      currentOrrenCtx = {
        mode: "live",
        authIdentityKey: idKey,
        client: imgClient,
        isAnonymousUser: false,
        activeSessionId: "s1",
        config: { behavior: { allowArtifacts: true } },
        openArtifact: (id) => openedArtifacts.push(id),
      };
      imgRt.resetCursors();
      const card = OrrenGeneratedImageCard({
        toolName: "generate_image",
        result: JSON.stringify({
          type: "orren_generated_images",
          prompt: "cat",
          images: [{ fileId: "f1", virtualPath: "/cat.png", filename: "cat.png", mimeType: "image/png" }],
        }),
      });
      const tileNode = findElements(card, (n) => typeof n.type === "function" && n.type.name === "GeneratedImageTile")[0];
      const tileTree = tileNode.type(tileNode.props);
      imgRt.runEffects();
      return tileTree;
    };
    let tileTree = renderCard("user_a");
    const imgEl = findElements(tileTree, (n) => n.type === "img")[0];
    imgEl.props.onLoad();
    tileTree = renderCard("user_a");
    const actionsNode = findElements(tileTree, (n) => typeof n.type === "function" && n.type.name === "GeneratedImageTileActions")[0];
    actionsNode.props.onSaveOrOpenArtifact({ stopPropagation() {} });
    renderCard("user_b");
    saveDef.resolve({ artifact: { _id: "art_user_a" } });
    await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual(openedArtifacts, [], "Stale image save must not open artifact under new identity");
  } finally {
    imgRt.unmount();
    globalThis.window = origWindow;
    for (const k of ["__isoImgHooks", "__isoGetImgOrrenCtx", "__isoGalleryCtx"]) {
      delete globalThis[k];
    }
  }
});

test("useMemoryAndFiles uploadAttachment clears uploadingFile on draft creation failure and keeps it true across null->created session", async () => {
  const rt = createHookRuntime();
  globalThis.__isoMemHooks = rt.hooks;
  const { useMemoryAndFiles } = await loadBundledTs(
    ["ui-studio", "src", "context", "hooks", "use-memory-and-files.ts"],
    [
      makeStubPlugin("__isoMemHooks", {
        "orren-image-gallery$": `export const useOrrenImageGallery = () => ({ galleryState: null, registerLocalPreviewUrl: () => {} });`,
      }),
    ]
  );

  try {
    let activeSessionId = null;
    const sessionEpoch = { current: 1 };
    let pendingAttachments = [];
    let sessionFiles = [];
    let uploadDef = createDeferred();
    let createMode = "fail";

    const client = {
      isAuthInvalidated: () => false,
      uploadFile: () => uploadDef.promise,
      listFiles: async () => ({ files: [] }),
    };

    const render = (idKey = "user_a") => {
      rt.resetCursors();
      const api = useMemoryAndFiles({
        mode: "live",
        readOnly: false,
        persistentMode: false,
        authIdentityKey: idKey,
        config: { behavior: { allowFileUploads: true } },
        hasLiveCredentials: true,
        activeSessionId,
        effectiveSelectedAgentId: "ag_1",
        resolvedAgentName: "Agent",
        clientRef: { current: client },
        sessionEpoch,
        persistentPayloadRef: { current: null },
        pendingAttachments,
        setPendingAttachments: (fn) => {
          pendingAttachments = typeof fn === "function" ? fn(pendingAttachments) : fn;
        },
        sessionFiles,
        setSessionFiles: (fn) => {
          sessionFiles = typeof fn === "function" ? fn(sessionFiles) : fn;
        },
        setActiveSessionId: (next) => {
          activeSessionId = typeof next === "function" ? next(activeSessionId) : next;
        },
        setError: () => {},
        createNewSession: async () => {
          sessionEpoch.current += 1;
          if (createMode === "fail") return null;
          activeSessionId = "sess_created";
          return { _id: "sess_created" };
        },
      });
      rt.runEffects();
      return api;
    };

    // Case 1: draft createNewSession fails -> uploadingFile clears to false
    let api = render();
    await api.uploadAttachment({ name: "a.txt", type: "text/plain", size: 4 });
    api = render();
    assert.equal(api.uploadingFile, false, "uploadingFile must clear when createNewSession fails");

    // Case 2: draft createNewSession succeeds -> uploadingFile stays true until uploadFile settles
    createMode = "ok";
    activeSessionId = null;
    uploadDef = createDeferred();
    api = render();
    const uploadProm = api.uploadAttachment({ name: "b.txt", type: "text/plain", size: 5 });
    await new Promise((r) => setTimeout(r, 0));
    api = render(); // activeSessionId transitioned null -> "sess_created"
    assert.equal(activeSessionId, "sess_created");
    assert.equal(api.uploadingFile, true, "uploadingFile must stay true after auto-created session transition");
    uploadDef.resolve({ _id: "file_1", filename: "b.txt", mimeType: "text/plain", sizeBytes: 5, status: "ready" });
    await uploadProm;
    api = render();
    assert.equal(api.uploadingFile, false);
    assert.equal(pendingAttachments.length, 1);

    // Case 3: explicit switch away from upload's target session cancels loading and drops result
    uploadDef = createDeferred();
    pendingAttachments = [];
    api = render();
    const staleProm = api.uploadAttachment({ name: "c.txt", type: "text/plain", size: 6 });
    api = render();
    assert.equal(api.uploadingFile, true);
    activeSessionId = "sess_other";
    render();
    api = render();
    assert.equal(api.uploadingFile, false, "switching away from target session must clear uploadingFile");
    uploadDef.resolve({ _id: "file_stale", filename: "c.txt", mimeType: "text/plain", sizeBytes: 6, status: "ready" });
    await staleProm;
    assert.equal(pendingAttachments.length, 0, "stale upload must not append to new session");
  } finally {
    rt.unmount();
    delete globalThis.__isoMemHooks;
  }
});

test("Web and RN composers clear drafts, stashed queued edits, and pending files on authIdentityKey switch", async () => {
  const webInputRt = createHookRuntime();
  const webStartRt = createHookRuntime();
  const rnInputRt = createHookRuntime();
  globalThis.__isoWebInputHooks = webInputRt.hooks;
  globalThis.__isoWebStartHooks = webStartRt.hooks;
  globalThis.__isoRnInputHooks = rnInputRt.hooks;

  let webCtx = {};
  let rnCtx = {};
  globalThis.__isoWebCtx = () => webCtx;
  globalThis.__isoRnCtx = () => rnCtx;

  const [
    { useChatInputController },
    { OrrenChatStart },
    { OrrenChatInput },
  ] = await Promise.all([
    loadBundledTs(
      ["ui-studio", "src", "components", "primitives", "parts", "chat-input-hooks.ts"],
      [makeStubPlugin("__isoWebInputHooks", { "orren-provider$": `export const useOrren = () => globalThis.__isoWebCtx();` })]
    ),
    loadBundledTs(
      ["ui-studio", "src", "components", "primitives", "orren-chat-start.tsx"],
      [makeStubPlugin("__isoWebStartHooks", { "orren-provider$": `export const useOrren = () => globalThis.__isoWebCtx();` })],
      { jsx: "automatic" }
    ),
    loadBundledTs(
      ["ui-studio-react-native", "src", "components", "primitives", "orren-chat-input.tsx"],
      [
        makeStubPlugin("__isoRnInputHooks", {
          "^react-native$": `const C = (p) => ({ type: "RN", props: p }); export { C as Image, C as Modal, C as Pressable, C as SafeAreaView, C as Text, C as TextInput, C as View };`,
          "orren-provider$": `export const useOrren = () => globalThis.__isoRnCtx();`,
          "orren-limit-banner$": `export const OrrenLimitBanner = () => null;`,
          "orren-message-queue$": `export const OrrenMessageQueue = () => null;`,
          "orren-task-plan-tray$": `export const OrrenTaskPlanTray = () => null;`,
        }),
      ],
      { jsx: "automatic" }
    ),
  ]);

  try {
    // 1. Web useChatInputController: never restores User A's stashedDraft after authIdentityKey swap
    const baseWebCtx = {
      authIdentityKey: "user_a",
      config: { behavior: { allowMessageQueue: true, allowSteer: true, allowFileUploads: true }, identity: { inputPlaceholder: "Ask" }, layout: {} },
      readOnly: false, endUserStatus: null, limitError: null, persistentMode: false,
      activeSession: null, archivingSessionId: null, agents: [], isRunning: false,
      pendingApprovals: [], pendingQuestions: [], pendingAttachments: [],
      messageQueue: { paused: false, pauseReason: null, items: [] }, queueBusy: false,
      editingQueuedMessage: null, midRunDefaultOverride: null, setMidRunDefaultOverride: () => {},
      sendMessage: async () => {}, selectAgent: async () => {},
    };
    const renderWebInput = (overrides = {}) => {
      webCtx = { ...baseWebCtx, ...overrides };
      webInputRt.resetCursors();
      const ctrl = useChatInputController({ disabled: false, autoFocus: false });
      webInputRt.runEffects();
      return ctrl;
    };
    let ctrl = renderWebInput();
    ctrl.handleTextChange("User A confidential draft");
    ctrl = renderWebInput();
    assert.equal(ctrl.value, "User A confidential draft");
    // Enter queued-edit mode (stashes "User A confidential draft")
    ctrl = renderWebInput({ editingQueuedMessage: { _id: "q1", content: "queued item", attachments: [] } });
    ctrl = renderWebInput({ editingQueuedMessage: { _id: "q1", content: "queued item", attachments: [] } });
    assert.equal(ctrl.value, "queued item");
    // Switch authIdentityKey while editingQueuedMessage becomes null
    ctrl = renderWebInput({ authIdentityKey: "user_b", editingQueuedMessage: null });
    ctrl = renderWebInput({ authIdentityKey: "user_b", editingQueuedMessage: null });
    assert.equal(ctrl.value, "", "User A stashedDraft must never be restored under User B");

    // 2. Web OrrenChatStart: clears draft, files, query, notice on authIdentityKey switch
    const renderStart = (idKey) => {
      webCtx = {
        authIdentityKey: idKey,
        config: {
          behavior: { allowFileUploads: true, allowAgentSelection: true },
          identity: { welcomeTitle: "", welcomeSubtitle: "", inputPlaceholder: "Ask", starterPrompts: [] },
          layout: { showAvatars: false },
        },
        resolvedAgent: { name: "Bot" },
        agents: [{ _id: "a1", name: "Bot" }, { _id: "a2", name: "Helper" }],
        selectedAgentId: "a1",
        selectAgent: async () => {},
        sendFirstMessage: async () => {},
        sessions: [],
        selectSession: async () => {},
        error: null,
        clearError: () => {},
        openImageGallery: () => {},
      };
      webStartRt.resetCursors();
      const tree = OrrenChatStart({});
      webStartRt.runEffects();
      return tree;
    };
    let startTree = renderStart("user_a");
    const ta = findElements(startTree, (n) => n.type === "textarea")[0];
    ta.props.onChange({ target: { value: "User A start draft", selectionStart: 18 } });
    startTree = renderStart("user_a");
    assert.equal(findElements(startTree, (n) => n.type === "textarea")[0].props.value, "User A start draft");
    startTree = renderStart("user_b");
    startTree = renderStart("user_b");
    assert.equal(findElements(startTree, (n) => n.type === "textarea")[0].props.value, "");

    // 3. RN OrrenChatInput: clears text, pendingFiles, agentPickerOpen on authIdentityKey switch
    const pickDef = createDeferred();
    const renderRnInput = (idKey) => {
      rnCtx = {
        authIdentityKey: idKey,
        config: { behavior: { allowFileUploads: true, allowAgentSelection: true }, identity: { inputPlaceholder: "Ask" }, layout: {} },
        theme: { radius: 8, radiusSm: 6, fontFamily: "System", colors: { background: "#fff", surface: "#f5f5f5", border: "#ddd", text: "#000", mutedText: "#666", primary: "#00f", primaryForeground: "#fff" } },
        adapters: { pickFiles: () => pickDef.promise },
        readOnly: false, endUserStatus: null, limitError: null, activeSession: null,
        unarchiveSession: async () => {}, agents: [{ _id: "a1", name: "A" }, { _id: "a2", name: "B" }],
        selectedAgentId: "a1", selectAgent: async () => {}, isStreaming: false,
        sendMessage: async () => {}, steerRun: async () => {}, cancelRun: async () => {},
        enqueueMessage: async () => {}, editingQueuedItem: null, setEditingQueuedItem: () => {},
        saveEditedQueuedMessage: async () => {},
      };
      rnInputRt.resetCursors();
      const tree = OrrenChatInput({});
      rnInputRt.runEffects();
      return tree;
    };
    let rnTree = renderRnInput("rn_a");
    const box = findElements(rnTree, (n) => typeof n.type === "function" && n.type.name === "ComposerBox")[0];
    box.props.onChangeText("User A native draft");
    box.props.onPickFiles();
    rnTree = renderRnInput("rn_a");
    assert.equal(findElements(rnTree, (n) => typeof n.type === "function" && n.type.name === "ComposerBox")[0].props.text, "User A native draft");
    // Switch auth identity while pickFiles is pending
    rnTree = renderRnInput("rn_b");
    pickDef.resolve([{ uri: "file:///a.png", name: "a.png", type: "image/png" }]);
    await new Promise((r) => setTimeout(r, 5));
    rnTree = renderRnInput("rn_b");
    assert.equal(findElements(rnTree, (n) => typeof n.type === "function" && n.type.name === "ComposerBox")[0].props.text, "");
    assert.equal(findElements(rnTree, (n) => typeof n.type === "function" && n.type.name === "PendingFilesStrip").length, 0);
  } finally {
    webInputRt.unmount();
    webStartRt.unmount();
    rnInputRt.unmount();
    for (const k of ["__isoWebInputHooks", "__isoWebStartHooks", "__isoRnInputHooks", "__isoWebCtx", "__isoRnCtx"]) {
      delete globalThis[k];
    }
  }
});

test("OrrenMcpConnectCard refuses expired URL fallback and guards against identity swaps", async () => {
  const rt = createHookRuntime();
  globalThis.__isoMcpHooks = rt.hooks;
  let ctx = {};
  globalThis.__isoMcpCtx = () => ctx;

  const { OrrenMcpConnectCard } = await loadBundledTs(
    ["ui-studio", "src", "components", "primitives", "orren-mcp-connect-card.tsx"],
    [makeStubPlugin("__isoMcpHooks", { "orren-provider$": `export const useOrren = () => globalThis.__isoMcpCtx();` })],
    { jsx: "automatic" }
  );

  const origWindow = globalThis.window;
  const openedUrls = [];
  globalThis.window = {
    location: { origin: "https://app.example" },
    screenX: 0,
    screenY: 0,
    outerWidth: 1000,
    outerHeight: 800,
    open: (url) => {
      openedUrls.push(url);
      return { closed: false };
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  try {
    // 1. Expired link where refreshMcpConnectLink returns null -> must NOT open expired URL
    const renderCard = (idKey, refreshFn) => {
      ctx = {
        mode: "live",
        authIdentityKey: idKey,
        client: { isAuthInvalidated: () => false, getTrustedOrigins: () => ["https://app.example"] },
        trustedOAuthOrigins: ["https://app.example"],
        refreshMcpConnectLink: refreshFn,
        refreshActiveSession: async () => {},
      };
      rt.resetCursors();
      const tree = OrrenMcpConnectCard({
        payload: {
          mcpServerId: "srv_1",
          serverName: "Linear",
          connectUrl: "https://app.example/api/mcp-oauth/start?token=expired",
          expiresAt: Date.now() - 60_000,
        },
      });
      rt.runEffects();
      return tree;
    };

    let tree = renderCard("user_a", async () => null);
    let btn = findElements(tree, (n) => n.type === "button")[0];
    await btn.props.onClick();
    tree = renderCard("user_a", async () => null);
    assert.deepEqual(openedUrls, [], "Expired connect link must never fall back to opening expired URL");
    const errEl = findElements(tree, (n) => n.props?.className === "orren-mcp-card-error")[0];
    assert.ok(errEl, "Error message should be displayed when refresh returns null");

    // 2. Identity swap during in-flight refresh -> must NOT open popup or set error for User B
    const refreshDef = createDeferred();
    tree = renderCard("user_a", () => refreshDef.promise);
    btn = findElements(tree, (n) => n.type === "button")[0];
    const clickProm = btn.props.onClick();
    renderCard("user_b", () => refreshDef.promise);
    refreshDef.resolve({ connectUrl: "https://app.example/api/mcp-oauth/start?token=fresh_user_a" });
    await clickProm;
    tree = renderCard("user_b", () => refreshDef.promise);
    assert.deepEqual(openedUrls, [], "Stale refresh after identity swap must not open OAuth popup");
    assert.equal(findElements(tree, (n) => n.props?.className === "orren-mcp-card-error").length, 0);
  } finally {
    rt.unmount();
    globalThis.window = origWindow;
    delete globalThis.__isoMcpHooks;
    delete globalThis.__isoMcpCtx;
  }
});

test("Web and RN session list pagination enforce monotonic request sequence and ignore AbortError", async () => {
  const webRt = createHookRuntime();
  const rnRt = createHookRuntime();
  globalThis.__isoWebLifeHooks = webRt.hooks;
  globalThis.__isoRnSessHooks = rnRt.hooks;

  const [{ useSessionsLifecycle }, { useNativeSessions }] = await Promise.all([
    loadBundledTs(
      ["ui-studio", "src", "context", "hooks", "use-sessions-lifecycle.ts"],
      [makeStubPlugin("__isoWebLifeHooks")]
    ),
    loadBundledTs(
      ["ui-studio-react-native", "src", "context", "hooks", "use-native-sessions.ts"],
      [makeStubPlugin("__isoRnSessHooks")]
    ),
  ]);

  try {
    // 1. Web useSessionsLifecycle: older slow refreshSessions cannot overwrite newer response
    const wDef1 = createDeferred();
    const wDef2 = createDeferred();
    let wCall = 0;
    let wSessions = [];
    const wErrors = [];
    const wEpoch = { current: 1 };
    const wClient = {
      isAuthInvalidated: () => false,
      listSessions: () => (++wCall === 1 ? wDef1.promise : wDef2.promise),
    };
    const renderWeb = (idKey = "user_a") => {
      webRt.resetCursors();
      const api = useSessionsLifecycle({
        mode: "live", readOnly: false, persistentMode: false, config: { layout: {} },
        hasLiveCredentials: true, authIdentityKey: idKey, liveSessionsHasMore: false,
        liveSessionsLoadingMore: false, agents: [], effectiveSelectedAgentId: null,
        activeSessionId: null, isRunning: false, previewStepsMap: {},
        clientRef: { current: wClient }, sessionEpoch: wEpoch, sessionContextRef: { current: null },
        previewQueueMapRef: { current: {} }, loadSessionStepsRef: { current: null },
        refreshSessionsRef: { current: null },
        setSelectedAgentId: () => {}, setActiveSessionId: () => {}, setActiveSessionDoc: () => {},
        setActiveAgentVersion: () => {},
        setSessions: (next) => { wSessions = typeof next === "function" ? next(wSessions) : next; },
        setSteps: () => {}, setPreviewStepsMap: () => {}, setStepsLoading: () => {},
        setPendingApprovals: () => {}, setPendingQuestions: () => {}, setSessionFeedbackList: () => {},
        setPendingAttachments: () => {}, setSessionFiles: () => {}, setPreviewQueueMap: () => {},
        setMessageQueue: () => {},
        setError: (e) => { if (e) wErrors.push(e); },
        gatewaySessions: wSessions,
        resetStreamingState: () => {},
        attachToRunStream: async () => {},
        refreshSessionFilesFor: async () => {},
        resolveOutgoingContexts: async () => ({}),
        runPreviewSimulation: () => {},
      });
      webRt.runEffects();
      return api;
    };
    let wApi = renderWeb();
    const p1 = wApi.refreshSessions();
    const p2 = wApi.refreshSessions();
    wDef2.resolve({ sessions: [{ _id: "new_s" }], nextCursor: null, isDone: true });
    await p2;
    wDef1.resolve({ sessions: [{ _id: "old_s" }], nextCursor: null, isDone: true });
    await p1;
    assert.deepEqual(wSessions.map((s) => s._id), ["new_s"]);
    assert.deepEqual(wErrors, []);

    // 2. RN useNativeSessions: older slow listSessions cannot overwrite newer response or clear loading
    const rnDef1 = createDeferred();
    const rnDef2 = createDeferred();
    let rnCall = 0;
    const rnEpoch = { current: 1 };
    const rnErrors = [];
    const rnClient = {
      isAuthInvalidated: () => false,
      getApiBaseUrl: () => "",
      listSessions: () => (++rnCall === 1 ? rnDef1.promise : rnDef2.promise),
    };
    const renderRn = (idKey = "rn_a") => {
      rnRt.resetCursors();
      const api = useNativeSessions({
        client: rnClient, authIdentityKey: idKey, config: { layout: {} },
        designPreview: false, isStreaming: false, selectedAgentId: null,
        activeSessionId: null, streamAbortRef: { current: null }, sessionEpochRef: rnEpoch,
        setAgents: () => {}, setSelectedAgentId: () => {}, setActiveSessionId: () => {},
        setSteps: () => {}, setIsStreaming: () => {}, setError: () => {},
        setPendingApprovals: () => {}, setPendingQuestions: () => {},
        setQueue: () => {}, setEditingQueuedItem: () => {},
        reportError: (e) => rnErrors.push(e),
      });
      rnRt.runEffects();
      return api;
    };
    let rnApi = renderRn();
    const rp1 = rnApi.refreshSessions();
    const rp2 = rnApi.refreshSessions();
    rnApi = renderRn();
    assert.equal(rnApi.isLoadingSessions, true);
    // Older request resolves first with stale results -> must NOT overwrite or clear loading!
    rnDef1.resolve([{ _id: "stale_rn" }]);
    await rp1;
    rnApi = renderRn();
    assert.equal(rnApi.isLoadingSessions, true, "Older request finishing must not clear newer request loading indicator");
    assert.deepEqual(rnApi.sessions, [], "Older request must not write stale sessions");
    rnDef2.resolve([{ _id: "fresh_rn" }]);
    await rp2;
    rnApi = renderRn();
    assert.equal(rnApi.isLoadingSessions, false);
    assert.deepEqual(rnApi.sessions.map((s) => s._id), ["fresh_rn"]);
    assert.deepEqual(rnErrors, []);
  } finally {
    webRt.unmount();
    rnRt.unmount();
    delete globalThis.__isoWebLifeHooks;
    delete globalThis.__isoRnSessHooks;
  }
});
