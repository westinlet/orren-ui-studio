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
          export const useId = () => "id_stub";
          export const createContext = (v) => ({ _v: v });
          export const useContext = (c) => c?._v;
          export const jsx = (type, props, key) => ({ type, props, key });
          export const jsxs = (type, props, key) => ({ type, props, key });
          export const Fragment = (p) => p.children;
          export default { useState, useRef, useMemo, useCallback, useEffect, useSyncExternalStore, useId };
        `,
        loader: "js",
      }));
      b.onResolve({ filter: /^lucide-react$/ }, (a) => ({
        path: a.path,
        namespace: "icons-stub",
      }));
      b.onLoad({ filter: /.*/, namespace: "icons-stub" }, () => ({
        contents: `const I = () => null; export { I as AlertTriangle, I as Archive, I as ArchiveRestore, I as ArrowUp, I as BookmarkPlus, I as Bot, I as Brain, I as Check, I as CheckCircle2, I as ChevronDown, I as ChevronLeft, I as ChevronRight, I as Clock, I as Copy, I as Database, I as Download, I as Edit3, I as EllipsisVertical, I as ExternalLink, I as Eye, I as FileText, I as Filter, I as Folder, I as FolderOpen, I as Globe, I as Hand, I as Hash, I as History, I as Image, I as KeyRound, I as Link2, I as Loader2, I as Maximize2, I as Menu, I as MessageSquare, I as MessageSquareHeart, I as Monitor, I as Paperclip, I as Pause, I as Play, I as Plug, I as Plus, I as RefreshCw, I as RotateCcw, I as Search, I as Share2, I as ShieldCheck, I as Sparkles, I as Table2, I as Tag, I as ThumbsDown, I as ThumbsUp, I as Trash2, I as Upload, I as Users, I as X };`,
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

test("OrrenMcpConnectCard closes popups on identity swap/unmount and strictly validates postMessage source and origin", async () => {
  const rt = createHookRuntime();
  globalThis.__isoMcpStrictHooks = rt.hooks;
  let ctx = {};
  globalThis.__isoMcpStrictCtx = () => ctx;

  const { OrrenMcpConnectCard } = await loadBundledTs(
    ["ui-studio", "src", "components", "primitives", "orren-mcp-connect-card.tsx"],
    [makeStubPlugin("__isoMcpStrictHooks", { "orren-provider$": `export const useOrren = () => globalThis.__isoMcpStrictCtx();` })],
    { jsx: "automatic" }
  );

  const origWindow = globalThis.window;
  const listeners = new Set();
  const popups = [];
  globalThis.window = {
    location: { origin: "https://host.example" },
    screenX: 0,
    screenY: 0,
    outerWidth: 1000,
    outerHeight: 800,
    open: () => {
      const p = { closed: false, closeCalls: 0, close() { this.closed = true; this.closeCalls += 1; } };
      popups.push(p);
      return p;
    },
    addEventListener: (type, fn) => { if (type === "message") listeners.add(fn); },
    removeEventListener: (type, fn) => { if (type === "message") listeners.delete(fn); },
  };
  const dispatchMsg = (event) => { for (const fn of [...listeners]) fn(event); };

  try {
    const connectedServers = [];
    const renderCard = (idKey) => {
      ctx = {
        mode: "live",
        authIdentityKey: idKey,
        client: { isAuthInvalidated: () => false, getTrustedOrigins: () => ["https://oauth.example"] },
        trustedOAuthOrigins: ["https://oauth.example"],
        refreshMcpConnectLink: async () => null,
        refreshActiveSession: async () => {},
      };
      rt.resetCursors();
      const tree = OrrenMcpConnectCard({
        payload: {
          mcpServerId: "srv_1",
          serverName: "Linear",
          connectUrl: "https://oauth.example/api/mcp-oauth/start?token=valid",
          expiresAt: Date.now() + 60_000,
        },
        onConnected: (name) => connectedServers.push(name),
      });
      rt.runEffects();
      return tree;
    };

    // 1. Idle card (no active popup) rejects same-origin postMessage
    let tree = renderCard("user_a");
    dispatchMsg({
      origin: "https://host.example",
      source: { other: true },
      data: { type: "orren:mcp_oauth_connected", mcpServerId: "srv_1" },
    });
    assert.deepEqual(connectedServers, [], "Idle card without active popup must ignore postMessage");

    // 2. Open popup: spoofed source and wrong origin are rejected; matching popup+origin succeeds
    let btn = findElements(tree, (n) => n.type === "button")[0];
    await btn.props.onClick();
    assert.equal(popups.length, 1);
    const popupA = popups[0];

    dispatchMsg({
      origin: "https://oauth.example",
      source: { spoofed: true },
      data: { type: "orren:mcp_oauth_connected", mcpServerId: "srv_1" },
    });
    dispatchMsg({
      origin: "https://host.example",
      source: popupA,
      data: { type: "orren:mcp_oauth_connected", mcpServerId: "srv_1" },
    });
    assert.deepEqual(connectedServers, [], "Spoofed source or non-matching origin must be ignored");

    // 3. Identity swap closes User A's popup and ignores late postMessage from it
    tree = renderCard("user_b");
    assert.equal(popupA.closeCalls, 1, "Auth identity swap must close previous popup");
    dispatchMsg({
      origin: "https://oauth.example",
      source: popupA,
      data: { type: "orren:mcp_oauth_connected", mcpServerId: "srv_1" },
    });
    assert.deepEqual(connectedServers, [], "Late postMessage from previous identity popup must be ignored");

    // 4. User B opens popup -> matching postMessage succeeds -> unmount closes popup
    btn = findElements(tree, (n) => n.type === "button")[0];
    await btn.props.onClick();
    assert.equal(popups.length, 2);
    const popupB = popups[1];
    dispatchMsg({
      origin: "https://oauth.example",
      source: popupB,
      data: { type: "orren:mcp_oauth_connected", mcpServerId: "srv_1" },
    });
    assert.deepEqual(connectedServers, ["Linear"]);
    rt.unmount();
    assert.equal(popupB.closeCalls, 1, "Unmount must close active popup");
  } finally {
    rt.unmount();
    globalThis.window = origWindow;
    delete globalThis.__isoMcpStrictHooks;
    delete globalThis.__isoMcpStrictCtx;
  }
});

test("useSessionsLifecycle never deadlocks pagination flags after superseding refresh, hide, or sessionEpoch bump", async () => {
  const rt = createHookRuntime();
  globalThis.__isoDeadlockHooks = rt.hooks;
  const { useSessionsLifecycle } = await loadBundledTs(
    ["ui-studio", "src", "context", "hooks", "use-sessions-lifecycle.ts"],
    [makeStubPlugin("__isoDeadlockHooks")]
  );

  try {
    let sessions = [];
    const sessionEpoch = { current: 1 };
    const queue = [];
    let callCount = 0;
    const client = {
      isAuthInvalidated: () => false,
      listSessions: () => {
        callCount += 1;
        const d = createDeferred();
        queue.push(d);
        return d.promise;
      },
    };
    const render = (activeSessionId = null) => {
      rt.resetCursors();
      const api = useSessionsLifecycle({
        mode: "live", readOnly: false, persistentMode: false, config: { layout: {} },
        hasLiveCredentials: true, authIdentityKey: "user_a", liveSessionsHasMore: false,
        liveSessionsLoadingMore: false, agents: [], effectiveSelectedAgentId: null,
        activeSessionId, isRunning: false, previewStepsMap: {},
        clientRef: { current: client }, sessionEpoch, sessionContextRef: { current: null },
        previewQueueMapRef: { current: {} }, loadSessionStepsRef: { current: null },
        refreshSessionsRef: { current: null },
        setSelectedAgentId: () => {}, setActiveSessionId: () => {}, setActiveSessionDoc: () => {},
        setActiveAgentVersion: () => {},
        setSessions: (next) => { sessions = typeof next === "function" ? next(sessions) : next; },
        setSteps: () => {}, setPreviewStepsMap: () => {}, setStepsLoading: () => {},
        setPendingApprovals: () => {}, setPendingQuestions: () => {}, setSessionFeedbackList: () => {},
        setPendingAttachments: () => {}, setSessionFiles: () => {}, setPreviewQueueMap: () => {},
        setMessageQueue: () => {}, setError: () => {}, gatewaySessions: sessions,
        resetStreamingState: () => { sessionEpoch.current += 1; },
        attachToRunStream: async () => {}, refreshSessionFilesFor: async () => {},
        resolveOutgoingContexts: async () => ({}), runPreviewSimulation: () => {},
      });
      rt.runEffects();
      return api;
    };

    // Initial refresh returns cursor so loadMoreSessions is enabled
    let api = render();
    queue.shift().resolve({ sessions: [{ _id: "s1" }], nextCursor: "c1", isDone: false });
    await new Promise((r) => setTimeout(r, 0));
    api = render();

    // Start loadMoreSessions, then supersede it with refreshSessions
    const staleMore = api.loadMoreSessions();
    api = render();
    assert.equal(api.effectiveSessionsLoadingMore, true);
    const supersededRefresh = api.refreshSessions();
    api = render();
    assert.equal(api.effectiveSessionsLoadingMore, false, "Superseding refresh must clear loadingMore immediately");
    assert.equal(api.sessionsLoading, true);
    queue.shift().resolve({ sessions: [{ _id: "stale_p2" }], nextCursor: "c2", isDone: false });
    await staleMore;
    queue.shift().resolve({ sessions: [{ _id: "s1_fresh" }], nextCursor: "c_fresh", isDone: false });
    await supersededRefresh;
    api = render();
    assert.equal(api.sessionsLoading, false);
    assert.equal(api.effectiveSessionsLoadingMore, false);

    // Start loadMoreSessions again, then bump sessionEpoch (as selectSession does)
    const epochStaleMore = api.loadMoreSessions();
    api = render();
    assert.equal(api.effectiveSessionsLoadingMore, true);
    sessionEpoch.current += 1;
    api = render("s1_fresh");
    assert.equal(api.effectiveSessionsLoadingMore, false, "Epoch bump must clear loadingMore immediately");
    queue.shift().resolve({ sessions: [{ _id: "stale_epoch" }], nextCursor: null, isDone: true });
    await epochStaleMore;

    // Subsequent loadMoreSessions must NOT be deadlocked
    const beforeCalls = callCount;
    const recoveredMore = api.loadMoreSessions();
    assert.equal(callCount, beforeCalls + 1, "loadMoreSessions must not deadlock after superseded calls");
    queue.shift().resolve({ sessions: [{ _id: "s2_ok" }], nextCursor: null, isDone: true });
    await recoveredMore;

    // Archived pagination: start loadMoreArchivedSessions, then supersede via hideArchivedSessions
    const showProm = api.showArchivedSessions();
    queue.shift().resolve({ sessions: [{ _id: "a1", archivedAt: 1 }], nextCursor: "ac1", isDone: false });
    await showProm;
    api = render("s1_fresh");
    const staleArchMore = api.loadMoreArchivedSessions();
    api = render("s1_fresh");
    assert.equal(api.archivedSessionsLoadingMore, true);
    api.hideArchivedSessions();
    api = render("s1_fresh");
    assert.equal(api.archivedSessionsLoadingMore, false, "hideArchivedSessions must clear archivedSessionsLoadingMore");
    queue.shift().resolve({ sessions: [{ _id: "a_stale", archivedAt: 2 }], nextCursor: null, isDone: true });
    await staleArchMore;
    const archCallsBefore = callCount;
    const nextArchMore = api.loadMoreArchivedSessions();
    assert.equal(callCount, archCallsBefore + 1, "loadMoreArchivedSessions must not deadlock after hide");
    queue.shift().resolve({ sessions: [{ _id: "a2", archivedAt: 3 }], nextCursor: null, isDone: true });
    await nextArchMore;
  } finally {
    rt.unmount();
    delete globalThis.__isoDeadlockHooks;
  }
});

test("Web and RN SSE streaming clients abort and drop late chunks when auth epoch changes mid-stream", async () => {
  const { OrrenRestClient } = await import(pathToFileURL(webDistEsm).href);
  const { OrrenNativeClient } = await loadBundledTs(
    ["ui-studio-react-native", "src", "client", "orren-native-client.ts"],
    [
      {
        name: "rn-attest-sse-stub",
        setup(b) {
          b.onResolve({ filter: /native-attestation/ }, (a) => ({
            path: a.path,
            namespace: "rn-sse-stub",
          }));
          b.onLoad({ filter: /.*/, namespace: "rn-sse-stub" }, () => ({
            contents: `export const createNativeAttestationProvider = () => ({ platform: "ios", ensureDeviceKey: async () => ({ keyId: "k", jkt: "j" }), attest: async () => ({}), signChallenge: async () => "sig", createPoPHeader: async () => "pop" });`,
            loader: "js",
          }));
        },
      },
    ]
  );

  const origFetch = globalThis.fetch;
  const origXhr = globalThis.XMLHttpRequest;
  const enc = new TextEncoder();

  function makeControllableSseResponse() {
    const readDef = createDeferred();
    let cancelled = false;
    const res = {
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "text/event-stream" }),
      body: {
        getReader: () => ({
          read: () => readDef.promise,
          cancel: async () => { cancelled = true; },
          releaseLock: () => {},
        }),
      },
    };
    return { res, readDef, isCancelled: () => cancelled };
  }

  try {
    // 1. Web sendMessageStream: invalidate mid-stream while reader.read() is pending
    const webStream = makeControllableSseResponse();
    globalThis.fetch = async () => webStream.res;
    const webEvents = [];
    const webClient = new OrrenRestClient({ gatewayUrl: "https://gw.example", authToken: "tok_a" });
    const webProm = webClient.sendMessageStream("s1", { content: "hi" }, (e) => webEvents.push(e));
    await new Promise((r) => setTimeout(r, 0));
    webClient.invalidateAuth();
    webStream.readDef.resolve({ done: false, value: enc.encode('data: {"type":"text_delta","delta":"secret"}\n\n') });
    await assert.rejects(webProm, { name: "AbortError" });
    assert.deepEqual(webEvents, [], "Web SSE stream must not deliver events after auth invalidation");
    assert.equal(webStream.isCancelled(), true, "Web SSE reader must be cancelled on auth invalidation");

    // 2. Web sendMessageStream JSON fallback: invalidate while res.json() is pending
    const jsonDef = createDeferred();
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      body: null,
      json: () => jsonDef.promise,
    });
    const webJsonEvents = [];
    const webJsonClient = new OrrenRestClient({ gatewayUrl: "https://gw.example", authToken: "tok_a" });
    const webJsonProm = webJsonClient.sendMessageStream("s1", { content: "hi" }, (e) => webJsonEvents.push(e));
    await new Promise((r) => setTimeout(r, 0));
    webJsonClient.invalidateAuth();
    jsonDef.resolve({ steered: true });
    await assert.rejects(webJsonProm, { name: "AbortError" });
    assert.deepEqual(webJsonEvents, []);

    // 3. Web readSseJsonStream (subscribeArtifactStream): drops stale chunks and cancels reader
    const artStream = makeControllableSseResponse();
    globalThis.fetch = async () => artStream.res;
    const artEvents = [];
    const artClient = new OrrenRestClient({ gatewayUrl: "https://gw.example", authToken: "tok_a" });
    const artProm = artClient.subscribeArtifactStream("a1", (e) => artEvents.push(e));
    await new Promise((r) => setTimeout(r, 0));
    artClient.invalidateAuth();
    artStream.readDef.resolve({ done: false, value: enc.encode('data: {"type":"artifact_updated"}\n\n') });
    await artProm;
    assert.deepEqual(artEvents, []);
    assert.equal(artStream.isCancelled(), true);

    // 4. RN streamSse (fetch ReadableStream fallback): invalidation mid-read cancels & rejects
    delete globalThis.XMLHttpRequest;
    const rnStream = makeControllableSseResponse();
    globalThis.fetch = async () => rnStream.res;
    const rnFetchEvents = [];
    const rnFetchClient = new OrrenNativeClient({ gatewayUrl: "https://gw.example", authToken: "tok_a" });
    const rnFetchProm = rnFetchClient.streamSse("POST", "/sessions/s1/messages", { content: "hi" }, (e) => rnFetchEvents.push(e));
    await new Promise((r) => setTimeout(r, 0));
    rnFetchClient.invalidateAuth();
    rnStream.readDef.resolve({ done: false, value: enc.encode('data: {"type":"text_delta","delta":"secret"}\n\n') });
    await assert.rejects(rnFetchProm, { name: "AbortError" });
    assert.deepEqual(rnFetchEvents, []);
    assert.equal(rnStream.isCancelled(), true);

    // 5. RN streamSse (XHR path): invalidation during XHR progress aborts XHR and rejects with AbortError
    let lastXhr = null;
    globalThis.XMLHttpRequest = class MockXhr {
      constructor() {
        this.status = 200;
        this.readyState = 1;
        this.responseText = "";
        this.aborted = false;
        lastXhr = this;
      }
      open() {}
      setRequestHeader() {}
      getResponseHeader() { return "text/event-stream"; }
      abort() { this.aborted = true; }
      send() {}
    };
    const rnXhrEvents = [];
    const rnXhrClient = new OrrenNativeClient({ gatewayUrl: "https://gw.example", authToken: "tok_a" });
    const rnXhrProm = rnXhrClient.streamSse("POST", "/sessions/s1/messages", { content: "hi" }, (e) => rnXhrEvents.push(e));
    await new Promise((r) => setTimeout(r, 0));
    rnXhrClient.invalidateAuth();
    lastXhr.responseText = 'data: {"type":"text_delta","delta":"leaked"}\n\n';
    lastXhr.onprogress();
    await assert.rejects(rnXhrProm, { name: "AbortError" });
    assert.equal(lastXhr.aborted, true, "Stale XHR stream must abort underlying XHR");
    assert.deepEqual(rnXhrEvents, [], "Stale XHR stream must not emit events");
  } finally {
    globalThis.fetch = origFetch;
    if (origXhr === undefined) delete globalThis.XMLHttpRequest;
    else globalThis.XMLHttpRequest = origXhr;
  }
});

test("OrrenMemoryButton closes drawer and OrrenMemoryDrawer resets saving/savedFlag on authIdentityKey swap", async () => {
  const btnRt = createHookRuntime();
  const drawerRt = createHookRuntime();
  globalThis.__isoMemBtnHooks = btnRt.hooks;
  globalThis.__isoMemDrawerHooks = drawerRt.hooks;

  let memCtx = {};
  globalThis.__isoMemDrawerCtx = () => memCtx;

  const makeDrawerMod = (hookKey) =>
    loadBundledTs(
      ["ui-studio", "src", "components", "primitives", "orren-memory-drawer.tsx"],
      [
        makeStubPlugin(hookKey, {
          "^react-dom$": "export const createPortal = (node) => node;",
          "orren-provider$": "export const useOrren = () => globalThis.__isoMemDrawerCtx();",
          "orren-memory-drawer-parts$":
            "export const MemoryScopeChips = () => null; export const MemoryToolbar = () => null; export const MemoryBody = (props) => ({ type: 'MemoryBody', props });",
        }),
      ],
      { jsx: "automatic" }
    );

  const [{ OrrenMemoryButton }, { OrrenMemoryDrawer }] = await Promise.all([
    makeDrawerMod("__isoMemBtnHooks"),
    makeDrawerMod("__isoMemDrawerHooks"),
  ]);

  const origWindow = globalThis.window;
  globalThis.window = {
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  try {
    const renderBtn = (idKey) => {
      memCtx = {
        authIdentityKey: idKey,
        config: { behavior: { allowMemoryManagement: true } },
        readOnly: false,
        isAnonymousUser: false,
      };
      btnRt.resetCursors();
      const tree = OrrenMemoryButton({});
      btnRt.runEffects();
      return tree;
    };
    let btnTree = renderBtn("user_a");
    findElements(btnTree, (n) => n.type === "button")[0].props.onClick();
    btnTree = renderBtn("user_a");
    assert.equal(findElements(btnTree, (n) => typeof n.type === "function" && n.type.name === "OrrenMemoryDrawer")[0].props.open, true);
    renderBtn("user_b");
    btnTree = renderBtn("user_b");
    assert.equal(findElements(btnTree, (n) => typeof n.type === "function" && n.type.name === "OrrenMemoryDrawer")[0].props.open, false);

    // 2. OrrenMemoryDrawer resets saving & savedFlag when authIdentityKey swaps mid-save
    const writeDef = createDeferred();
    const renderDrawer = (idKey, open = true) => {
      memCtx = {
        authIdentityKey: idKey,
        themeCssVars: {},
        activeSession: null,
        selectedAgentId: null,
        resolvedAgent: { name: "Bot" },
        getMemoryOverview: async () => ({ userMemory: { usedBytes: 1, limitBytes: 100, fileCount: 1, maxFiles: 10, updatedAt: 1 }, agentMemories: [] }),
        listMemoryFiles: async () => ({ scope: "user", files: [{ path: "MEMORY.md", byteSize: 4, lineCount: 1, updatedAt: 1 }], usedBytes: 4, limitBytes: 100, maxFiles: 10 }),
        readMemoryFile: async () => ({ file: { path: "MEMORY.md", content: "hi", byteSize: 2, lineCount: 1, updatedAt: 1 } }),
        writeMemoryFile: () => writeDef.promise,
        deleteMemoryFile: async () => ({ freedBytes: 0 }),
      };
      drawerRt.resetCursors();
      const tree = OrrenMemoryDrawer({ open, onClose: () => {} });
      drawerRt.runEffects();
      return tree;
    };
    renderDrawer("user_a", true);
    await new Promise((r) => setTimeout(r, 10));
    let drawerTree = renderDrawer("user_a", true);
    const bodyEl = findElements(drawerTree, (n) => n.type?.name === "MemoryBody")[0];
    const saveProm = bodyEl.props.onSave();
    drawerTree = renderDrawer("user_a", true);
    assert.equal(findElements(drawerTree, (n) => n.type?.name === "MemoryBody")[0].props.saving, true);

    // Switch identity while save is still pending -> saving must reset to false immediately
    renderDrawer("user_b", true);
    drawerTree = renderDrawer("user_b", true);
    assert.equal(findElements(drawerTree, (n) => n.type?.name === "MemoryBody")[0].props.saving, false);
    writeDef.resolve({ path: "MEMORY.md" });
    await saveProm;
    drawerTree = renderDrawer("user_b", true);
    assert.equal(findElements(drawerTree, (n) => n.type?.name === "MemoryBody")[0].props.saving, false);
    assert.equal(findElements(drawerTree, (n) => n.type?.name === "MemoryBody")[0].props.savedFlag, false);
  } finally {
    btnRt.unmount();
    drawerRt.unmount();
    globalThis.window = origWindow;
    delete globalThis.__isoMemBtnHooks;
    delete globalThis.__isoMemDrawerHooks;
    delete globalThis.__isoMemDrawerCtx;
  }
});

test("RN AuthenticatedImage clears source on dependency change and drops stale effect/retry resolutions", async () => {
  const imgRt = createHookRuntime();
  globalThis.__isoRnImgHooks = imgRt.hooks;
  let rnImgCtx = {};
  globalThis.__isoRnImgCtx = () => rnImgCtx;

  const { OrrenMessageAttachments } = await loadBundledTs(
    ["ui-studio-react-native", "src", "components", "primitives", "orren-image-gallery.tsx"],
    [
      makeStubPlugin("__isoRnImgHooks", {
        "^react-native$":
          `export const ActivityIndicator = "ActivityIndicator"; export const Image = "Image"; export const Modal = "Modal"; export const Pressable = "Pressable"; export const SafeAreaView = "SafeAreaView"; export const ScrollView = "ScrollView"; export const Text = "Text"; export const View = "View";`,
        "orren-provider$": "export const useOrren = () => globalThis.__isoRnImgCtx();",
      }),
    ],
    { jsx: "automatic" }
  );

  try {
    const pending = [];
    let invalidated = false;
    const mockClient = {
      isAuthInvalidated: () => invalidated,
      getAuthenticatedImageSource: (sessionId, fileId) => {
        const d = createDeferred();
        pending.push({ sessionId, fileId, d });
        return d.promise;
      },
    };
    const renderImg = ({ authIdentityKey = "rn_a", sessionId = "s1", fileId = "f1" } = {}) => {
      rnImgCtx = {
        authIdentityKey,
        client: mockClient,
        config: { layout: { imageAttachmentDisplay: "thumbnails" } },
        theme: { radiusSm: 6, colors: { border: "#ddd", surface: "#f5f5f5", mutedText: "#666", text: "#000" } },
        openGallery: () => {},
      };
      const container = OrrenMessageAttachments({
        attachments: [{ fileId, filename: "photo.png", mimeType: "image/png" }],
        sessionId,
      });
      const authImgNode = findElements(
        container,
        (n) => typeof n.type === "function" && n.type.name === "AuthenticatedImage"
      )[0];
      imgRt.resetCursors();
      const tree = authImgNode.type(authImgNode.props);
      imgRt.runEffects();
      return tree;
    };

    // 1. Load initial image for user A
    renderImg({ authIdentityKey: "rn_a", sessionId: "s1", fileId: "f1" });
    assert.equal(pending.length, 1);
    pending.shift().d.resolve({ uri: "https://gw.example/s1/f1", headers: { Authorization: "Bearer a" } });
    await new Promise((r) => setTimeout(r, 0));
    let tree = renderImg({ authIdentityKey: "rn_a", sessionId: "s1", fileId: "f1" });
    assert.equal(tree.type.name || tree.type, "Image");
    assert.equal(tree.props.source.uri, "https://gw.example/s1/f1");

    // 2. Trigger handleImageError retry, then swap authIdentityKey before retry resolves
    tree.props.onError();
    assert.equal(pending.length, 1);
    const staleRetry = pending.shift();
    renderImg({ authIdentityKey: "rn_b", sessionId: "s2", fileId: "f2" });
    tree = renderImg({ authIdentityKey: "rn_b", sessionId: "s2", fileId: "f2" });
    assert.notEqual(tree.type.name || tree.type, "Image", "Source must clear immediately on identity/session change");
    staleRetry.d.resolve({ uri: "https://gw.example/s1/f1-stale", headers: { Authorization: "Bearer a" } });
    await new Promise((r) => setTimeout(r, 0));
    tree = renderImg({ authIdentityKey: "rn_b", sessionId: "s2", fileId: "f2" });
    assert.notEqual(tree.type.name || tree.type, "Image", "Stale retry resolution must be dropped");

    // 3. Switching to undefined sessionId clears source immediately and drops in-flight fetch
    const inFlightB = pending.shift();
    renderImg({ authIdentityKey: "rn_b", sessionId: undefined, fileId: "f2" });
    inFlightB.d.resolve({ uri: "https://gw.example/s2/f2" });
    await new Promise((r) => setTimeout(r, 0));
    tree = renderImg({ authIdentityKey: "rn_b", sessionId: undefined, fileId: "f2" });
    assert.notEqual(tree.type.name || tree.type, "Image", "Clearing sessionId must clear source and ignore stale load");

    // 4. Auth invalidation mid-fetch prevents applying resolved image source
    renderImg({ authIdentityKey: "rn_c", sessionId: "s3", fileId: "f3" });
    const inFlightC = pending.shift();
    invalidated = true;
    inFlightC.d.resolve({ uri: "https://gw.example/s3/f3" });
    await new Promise((r) => setTimeout(r, 0));
    tree = renderImg({ authIdentityKey: "rn_c", sessionId: "s3", fileId: "f3" });
    assert.notEqual(tree.type.name || tree.type, "Image", "Invalidated client must never write image source");
  } finally {
    imgRt.unmount();
    delete globalThis.__isoRnImgHooks;
    delete globalThis.__isoRnImgCtx;
  }
});

test("SSE JSON parser propagates callback errors and RN XHR stream aborts and rejects cleanly", async () => {
  const { parseSseJsonChunk, flushSseJsonBuffer } = await loadBundledTs(
    ["core", "src", "sse.ts"],
    []
  );
  const { OrrenRestClient } = await import(pathToFileURL(webDistEsm).href);
  const { OrrenNativeClient } = await loadBundledTs(
    ["ui-studio-react-native", "src", "client", "orren-native-client.ts"],
    [
      {
        name: "rn-attest-sse-err-stub",
        setup(b) {
          b.onResolve({ filter: /native-attestation/ }, (a) => ({
            path: a.path,
            namespace: "rn-sse-err-stub",
          }));
          b.onLoad({ filter: /.*/, namespace: "rn-sse-err-stub" }, () => ({
            contents: `export const createNativeAttestationProvider = () => ({ platform: "ios", ensureDeviceKey: async () => ({ keyId: "k", jkt: "j" }), attest: async () => ({}), signChallenge: async () => "sig", createPoPHeader: async () => "pop" });`,
            loader: "js",
          }));
        },
      },
    ]
  );

  // 1. parseSseJsonChunk ignores malformed JSON but propagates onEvent exceptions
  const seen = [];
  const buf1 = { value: "" };
  parseSseJsonChunk('data: {broken\n\ndata: {"type":"ok"}\n\n', buf1, (e) => seen.push(e));
  assert.deepEqual(seen, [{ type: "ok" }]);

  const abortErr = new Error("aborted");
  abortErr.name = "AbortError";
  assert.throws(
    () =>
      parseSseJsonChunk('data: {"type":"first"}\n\ndata: {"type":"second"}\n\n', { value: "" }, () => {
        throw abortErr;
      }),
    { name: "AbortError" }
  );
  assert.throws(
    () =>
      flushSseJsonBuffer({ value: 'data: {"type":"tail"}' }, () => {
        throw abortErr;
      }),
    { name: "AbortError" }
  );

  const origFetch = globalThis.fetch;
  const origXhr = globalThis.XMLHttpRequest;
  try {
    // 2. Web SSE: auth invalidation inside first event callback halts second event in same chunk
    const enc = new TextEncoder();
    let reads = 0;
    let cancelled = false;
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "text/event-stream" }),
      body: {
        getReader: () => ({
          read: async () => {
            reads += 1;
            if (reads === 1) {
              return {
                done: false,
                value: enc.encode('data: {"type":"a"}\n\ndata: {"type":"b"}\n\n'),
              };
            }
            return { done: true, value: undefined };
          },
          cancel: async () => { cancelled = true; },
          releaseLock: () => {},
        }),
      },
    });
    const webClient = new OrrenRestClient({ gatewayUrl: "https://gw.example", authToken: "tok_a" });
    const received = [];
    await assert.rejects(
      webClient.sendMessageStream("s1", { content: "hi" }, (ev) => {
        received.push(ev.type);
        webClient.invalidateAuth();
      }),
      { name: "AbortError" }
    );
    assert.deepEqual(received, ["a"]);
    assert.equal(cancelled, true);

    // 3. RN XHR: callback error during onprogress & onload flush aborts XHR and rejects promise
    let lastXhr = null;
    globalThis.XMLHttpRequest = class MockXhr {
      constructor() {
        this.status = 200;
        this.readyState = 3;
        this.responseText = "";
        this.aborted = false;
        lastXhr = this;
      }
      open() {}
      setRequestHeader() {}
      getResponseHeader() { return "text/event-stream"; }
      abort() {
        this.aborted = true;
        this.onabort?.();
      }
      send() {}
    };

    const rnClient1 = new OrrenNativeClient({ gatewayUrl: "https://gw.example", authToken: "tok_a" });
    const p1 = rnClient1.streamSse("POST", "/sessions/s1/messages", { content: "hi" }, () => {
      throw new Error("callback boom");
    });
    await new Promise((r) => setTimeout(r, 0));
    lastXhr.responseText = 'data: {"type":"text_delta","delta":"x"}\n\n';
    lastXhr.onprogress();
    await assert.rejects(p1, { message: "callback boom" });
    assert.equal(lastXhr.aborted, true);

    const rnClient2 = new OrrenNativeClient({ gatewayUrl: "https://gw.example", authToken: "tok_a" });
    const p2 = rnClient2.streamSse("POST", "/sessions/s1/messages", { content: "hi" }, () => {
      throw new Error("flush boom");
    });
    await new Promise((r) => setTimeout(r, 0));
    lastXhr.readyState = 4;
    lastXhr.responseText = 'data: {"type":"tail_only"}';
    lastXhr.onload();
    await assert.rejects(p2, { message: "flush boom" });
    assert.equal(lastXhr.aborted, true);
  } finally {
    globalThis.fetch = origFetch;
    if (origXhr === undefined) delete globalThis.XMLHttpRequest;
    else globalThis.XMLHttpRequest = origXhr;
  }
});

test("OrrenMemoryDrawer aborts stale post-mutation updates across scope switch, close, and overlapping mutations", async () => {
  const drawerRt = createHookRuntime();
  globalThis.__isoMemMutHooks = drawerRt.hooks;
  let memCtx = {};
  globalThis.__isoMemMutCtx = () => memCtx;

  const { OrrenMemoryDrawer } = await loadBundledTs(
    ["ui-studio", "src", "components", "primitives", "orren-memory-drawer.tsx"],
    [
      makeStubPlugin("__isoMemMutHooks", {
        "^react-dom$": "export const createPortal = (node) => node;",
        "orren-provider$": "export const useOrren = () => globalThis.__isoMemMutCtx();",
        "orren-memory-drawer-parts$":
          "export const MemoryScopeChips = (props) => ({ type: 'MemoryScopeChips', props }); export const MemoryToolbar = (props) => ({ type: 'MemoryToolbar', props }); export const MemoryBody = (props) => ({ type: 'MemoryBody', props });",
      }),
    ],
    { jsx: "automatic" }
  );

  const origWindow = globalThis.window;
  globalThis.window = { addEventListener: () => {}, removeEventListener: () => {} };

  try {
    let overviewCalls = 0;
    let listCalls = 0;
    let writeImpl = async () => ({ path: "MEMORY.md" });
    let deleteImpl = async () => ({ freedBytes: 0 });

    const renderDrawer = (open = true) => {
      memCtx = {
        authIdentityKey: "user_a",
        themeCssVars: {},
        activeSession: null,
        selectedAgentId: "ag_1",
        resolvedAgent: { name: "Bot" },
        getMemoryOverview: async () => {
          overviewCalls += 1;
          return {
            userMemory: { usedBytes: 4, limitBytes: 100, fileCount: 1, maxFiles: 10, updatedAt: 1 },
            agentMemories: [],
          };
        },
        listMemoryFiles: async () => {
          listCalls += 1;
          return {
            scope: "user",
            files: [{ path: "MEMORY.md", byteSize: 4, lineCount: 1, updatedAt: 1 }],
            usedBytes: 4,
            limitBytes: 100,
            maxFiles: 10,
          };
        },
        readMemoryFile: async () => ({
          file: { path: "MEMORY.md", content: "hi", byteSize: 2, lineCount: 1, updatedAt: 1 },
        }),
        writeMemoryFile: (arg) => writeImpl(arg),
        deleteMemoryFile: (scope, opts) => deleteImpl(scope, opts),
      };
      drawerRt.resetCursors();
      const tree = OrrenMemoryDrawer({ open, onClose: () => {} });
      drawerRt.runEffects();
      return tree;
    };

    renderDrawer(true);
    await new Promise((r) => setTimeout(r, 10));
    let tree = renderDrawer(true);

    // 1. Scope switch during in-flight save drops stale post-save overview/list refetches
    const saveDef1 = createDeferred();
    writeImpl = () => saveDef1.promise;
    const body1 = findElements(tree, (n) => n.type?.name === "MemoryBody")[0];
    const saveProm1 = body1.props.onSave();
    const chips1 = findElements(tree, (n) => n.type?.name === "MemoryScopeChips")[0];
    await chips1.props.onSelectScope("agent", "ag_1");
    const ovBefore = overviewCalls;
    const listBefore = listCalls;
    saveDef1.resolve({ path: "MEMORY.md" });
    await saveProm1;
    assert.equal(overviewCalls, ovBefore, "Stale save after scope switch must not refetch overview");
    assert.equal(listCalls, listBefore, "Stale save after scope switch must not refetch files");

    // 2. Closing drawer during in-flight create aborts post-create refetches
    tree = renderDrawer(true);
    const toolbar = findElements(tree, (n) => n.type?.name === "MemoryToolbar")[0];
    toolbar.props.onNewPathChange("notes.md");
    tree = renderDrawer(true);
    const createDef = createDeferred();
    writeImpl = () => createDef.promise;
    const createProm = findElements(tree, (n) => n.type?.name === "MemoryToolbar")[0].props.onCreate();
    renderDrawer(false);
    const ovClosed = overviewCalls;
    const listClosed = listCalls;
    createDef.resolve({ path: "notes.md" });
    await createProm;
    assert.equal(overviewCalls, ovClosed, "Closed drawer must not refetch overview after create");
    assert.equal(listCalls, listClosed, "Closed drawer must not refetch files after create");

    // 3. Overlapping delete failure must not clear saving flag owned by newer save
    renderDrawer(true);
    await new Promise((r) => setTimeout(r, 10));
    tree = renderDrawer(true);
    const delDef = createDeferred();
    const saveDef2 = createDeferred();
    deleteImpl = () => delDef.promise;
    writeImpl = () => saveDef2.promise;
    const delProm = findElements(tree, (n) => n.type?.name === "MemoryBody")[0].props.onDeleteFile("MEMORY.md");
    const saveProm2 = findElements(tree, (n) => n.type?.name === "MemoryBody")[0].props.onSave();
    delDef.reject(new Error("stale delete failed"));
    await delProm;
    tree = renderDrawer(true);
    assert.equal(
      findElements(tree, (n) => n.type?.name === "MemoryBody")[0].props.saving,
      true,
      "Stale mutation finally must not clear saving flag of newer mutation"
    );
    assert.equal(
      findElements(tree, (n) => n.props?.className === "orren-memory-error").length,
      0,
      "Stale mutation error must be suppressed"
    );
    saveDef2.resolve({ path: "MEMORY.md" });
    await saveProm2;
    await new Promise((r) => setTimeout(r, 10));
    tree = renderDrawer(true);
    assert.equal(findElements(tree, (n) => n.type?.name === "MemoryBody")[0].props.saving, false);
  } finally {
    drawerRt.unmount();
    globalThis.window = origWindow;
    delete globalThis.__isoMemMutHooks;
    delete globalThis.__isoMemMutCtx;
  }
});

test("useSessionsLifecycle resets cursors on search/filter changes and blocks loadMore during initial refresh", async () => {
  const rt = createHookRuntime();
  globalThis.__isoCursorHooks = rt.hooks;
  const { useSessionsLifecycle } = await loadBundledTs(
    ["ui-studio", "src", "context", "hooks", "use-sessions-lifecycle.ts"],
    [makeStubPlugin("__isoCursorHooks")]
  );

  try {
    let sessions = [];
    const sessionEpoch = { current: 1 };
    const calls = [];
    const client = {
      isAuthInvalidated: () => false,
      listSessions: (args) => {
        const d = createDeferred();
        calls.push({ args, d });
        return d.promise;
      },
    };
    const render = () => {
      rt.resetCursors();
      const api = useSessionsLifecycle({
        mode: "live", readOnly: false, persistentMode: false, config: { layout: {} },
        hasLiveCredentials: true, authIdentityKey: "user_a", liveSessionsHasMore: false,
        liveSessionsLoadingMore: false, agents: [], effectiveSelectedAgentId: null,
        activeSessionId: null, isRunning: false, previewStepsMap: {},
        clientRef: { current: client }, sessionEpoch, sessionContextRef: { current: null },
        previewQueueMapRef: { current: {} }, loadSessionStepsRef: { current: null },
        refreshSessionsRef: { current: null },
        setSelectedAgentId: () => {}, setActiveSessionId: () => {}, setActiveSessionDoc: () => {},
        setActiveAgentVersion: () => {},
        setSessions: (next) => { sessions = typeof next === "function" ? next(sessions) : next; },
        setSteps: () => {}, setPreviewStepsMap: () => {}, setStepsLoading: () => {},
        setPendingApprovals: () => {}, setPendingQuestions: () => {}, setSessionFeedbackList: () => {},
        setPendingAttachments: () => {}, setSessionFiles: () => {}, setPreviewQueueMap: () => {},
        setMessageQueue: () => {}, setError: () => {}, gatewaySessions: sessions,
        resetStreamingState: () => {}, attachToRunStream: async () => {},
        refreshSessionFilesFor: async () => {}, resolveOutgoingContexts: async () => ({}),
        runPreviewSimulation: () => {},
      });
      rt.runEffects();
      return api;
    };

    // Seed active + archived cursors
    let api = render();
    calls.shift().d.resolve({ sessions: [{ _id: "s1" }], nextCursor: "cur_active", isDone: false });
    await new Promise((r) => setTimeout(r, 0));
    api = render();
    const showArch = api.showArchivedSessions();
    calls.shift().d.resolve({ sessions: [{ _id: "a1", archivedAt: 1 }], nextCursor: "cur_arch", isDone: false });
    await showArch;
    api = render();
    assert.equal(api.sessionsHasMore, true);
    assert.equal(api.archivedSessionsHasMore, true);

    // 1. In-flight initial refresh blocks loadMoreSessions and loadMoreArchivedSessions
    const initialRefresh = api.refreshSessions();
    const callsAfterInit = calls.length;
    await api.loadMoreSessions();
    assert.equal(calls.length, callsAfterInit, "loadMoreSessions must bail while initial refresh is active");
    calls.shift().d.resolve({ sessions: [{ _id: "s1b" }], nextCursor: "cur_active_2", isDone: false });
    await initialRefresh;

    const initialArch = api.showArchivedSessions();
    const callsAfterArchInit = calls.length;
    await api.loadMoreArchivedSessions();
    assert.equal(calls.length, callsAfterArchInit, "loadMoreArchivedSessions must bail while initial archived load is active");
    calls.shift().d.resolve({ sessions: [{ _id: "a1b", archivedAt: 2 }], nextCursor: "cur_arch_2", isDone: false });
    await initialArch;
    api = render();
    assert.equal(api.sessionsHasMore, true);
    assert.equal(api.archivedSessionsHasMore, true);

    // 2. Changing sessionSearch immediately clears both active and archived cursors before debounce
    api.setSessionSearch("needle");
    render();
    api = render();
    assert.equal(api.sessionsHasMore, false, "sessionSearch change must immediately clear sessionsHasMore");
    assert.equal(api.archivedSessionsHasMore, false, "sessionSearch change must immediately clear archivedSessionsHasMore");
    const callsBeforeSearchMore = calls.length;
    await api.loadMoreSessions();
    await api.loadMoreArchivedSessions();
    assert.equal(calls.length, callsBeforeSearchMore, "loadMore must not fire with stale cursor during search debounce");

    // 3. Re-seed active cursor, then change sessionArchiveFilter -> clears active cursor immediately
    const refProm = api.refreshSessions();
    calls.shift().d.resolve({ sessions: [{ _id: "s2" }], nextCursor: "cur_filter", isDone: false });
    await refProm;
    api = render();
    assert.equal(api.sessionsHasMore, true);
    api.setSessionArchiveFilter("archived");
    render();
    api = render();
    assert.equal(api.sessionsHasMore, false, "sessionArchiveFilter change must immediately clear sessionsHasMore");
    const callsBeforeFilterMore = calls.length;
    await api.loadMoreSessions();
    assert.equal(calls.length, callsBeforeFilterMore, "loadMoreSessions must not fire with stale cursor after filter change");
  } finally {
    rt.unmount();
    delete globalThis.__isoCursorHooks;
  }
});

test("RN useNativeSessions resets isStreaming immediately on selectSession and startNewSession", async () => {
  const rt = createHookRuntime();
  globalThis.__isoRnStreamHooks = rt.hooks;
  const { useNativeSessions } = await loadBundledTs(
    ["ui-studio-react-native", "src", "context", "hooks", "use-native-sessions.ts"],
    [makeStubPlugin("__isoRnStreamHooks")]
  );

  try {
    let isStreaming = true;
    let activeSessionId = "s_initial";
    const sessionEpochRef = { current: 1 };
    const streamAbortRef = { current: null };
    const abortedControllers = [];
    const client = {
      isAuthInvalidated: () => false,
      getApiBaseUrl: () => "https://gw.example",
      listAgents: async () => [],
      listSessions: async () => [],
      getSession: async (id) => ({
        session: { _id: id, title: "Target" },
        steps: [],
        pendingApprovals: [],
        pendingQuestions: [],
      }),
      createSession: async () => ({ _id: "s_created", title: "New" }),
    };

    const render = () => {
      rt.resetCursors();
      const api = useNativeSessions({
        client,
        authIdentityKey: "rn_user_a",
        config: { layout: { centeredStart: false } },
        designPreview: false,
        isStreaming,
        selectedAgentId: null,
        activeSessionId,
        streamAbortRef,
        sessionEpochRef,
        setAgents: () => {},
        setSelectedAgentId: () => {},
        setActiveSessionId: (next) => {
          activeSessionId = typeof next === "function" ? next(activeSessionId) : next;
        },
        setSteps: () => {},
        setIsStreaming: (next) => {
          isStreaming = typeof next === "function" ? next(isStreaming) : next;
        },
        setError: () => {},
        setPendingApprovals: () => {},
        setPendingQuestions: () => {},
        setQueue: () => {},
        setEditingQueuedItem: () => {},
        reportError: () => {},
      });
      rt.runEffects();
      return api;
    };

    // 1. selectSession aborts active stream, clears streamAbortRef, and resets isStreaming immediately
    const c1 = new AbortController();
    c1.signal.addEventListener("abort", () => abortedControllers.push("c1"));
    streamAbortRef.current = c1;
    isStreaming = true;
    let api = render();
    await api.selectSession("s_next");
    assert.equal(c1.signal.aborted, true);
    assert.equal(streamAbortRef.current, null);
    assert.equal(isStreaming, false);
    assert.equal(activeSessionId, "s_next");

    // 2. startNewSession aborts active stream, clears streamAbortRef, and resets isStreaming immediately
    const c2 = new AbortController();
    c2.signal.addEventListener("abort", () => abortedControllers.push("c2"));
    streamAbortRef.current = c2;
    isStreaming = true;
    api = render();
    await api.startNewSession();
    assert.equal(c2.signal.aborted, true);
    assert.equal(streamAbortRef.current, null);
    assert.equal(isStreaming, false);
    assert.equal(activeSessionId, "s_created");
    assert.deepEqual(abortedControllers, ["c1", "c2"]);
  } finally {
    rt.unmount();
    delete globalThis.__isoRnStreamHooks;
  }
});

test("useSessionsLifecycle invalidates in-flight list requests immediately on search or filter change", async () => {
  const rt = createHookRuntime();
  globalThis.__isoSeqBumpHooks = rt.hooks;
  const { useSessionsLifecycle } = await loadBundledTs(
    ["ui-studio", "src", "context", "hooks", "use-sessions-lifecycle.ts"],
    [makeStubPlugin("__isoSeqBumpHooks")]
  );

  try {
    let sessions = [];
    const sessionEpoch = { current: 1 };
    const calls = [];
    const client = {
      isAuthInvalidated: () => false,
      listSessions: (args) => {
        const d = createDeferred();
        calls.push({ args, d });
        return d.promise;
      },
    };
    const render = () => {
      rt.resetCursors();
      const api = useSessionsLifecycle({
        mode: "live", readOnly: false, persistentMode: false, config: { layout: {} },
        hasLiveCredentials: true, authIdentityKey: "user_a", liveSessionsHasMore: false,
        liveSessionsLoadingMore: false, agents: [], effectiveSelectedAgentId: null,
        activeSessionId: null, isRunning: false, previewStepsMap: {},
        clientRef: { current: client }, sessionEpoch, sessionContextRef: { current: null },
        previewQueueMapRef: { current: {} }, loadSessionStepsRef: { current: null },
        refreshSessionsRef: { current: null },
        setSelectedAgentId: () => {}, setActiveSessionId: () => {}, setActiveSessionDoc: () => {},
        setActiveAgentVersion: () => {},
        setSessions: (next) => { sessions = typeof next === "function" ? next(sessions) : next; },
        setSteps: () => {}, setPreviewStepsMap: () => {}, setStepsLoading: () => {},
        setPendingApprovals: () => {}, setPendingQuestions: () => {}, setSessionFeedbackList: () => {},
        setPendingAttachments: () => {}, setSessionFiles: () => {}, setPreviewQueueMap: () => {},
        setMessageQueue: () => {}, setError: () => {}, gatewaySessions: sessions,
        resetStreamingState: () => {}, attachToRunStream: async () => {},
        refreshSessionFilesFor: async () => {}, resolveOutgoingContexts: async () => ({}),
        runPreviewSimulation: () => {},
      });
      rt.runEffects();
      return api;
    };

    // Mount triggers initial listSessions (still pending) + open archived list (still pending)
    let api = render();
    const staleActiveInit = calls.shift();
    const archProm = api.showArchivedSessions();
    const staleArchivedInit = calls.shift();
    api = render();
    assert.equal(api.sessionsLoading, true);
    assert.equal(api.archivedSessionsLoading, true);

    // Changing sessionSearch bumps both active and archived list sequences and resets loading immediately
    api.setSessionSearch("query");
    render();
    api = render();
    assert.equal(api.sessionsLoading, false);
    assert.equal(api.archivedSessionsLoading, false);

    // Stale responses arriving during debounce must be dropped
    staleActiveInit.d.resolve({ sessions: [{ _id: "stale_active" }], nextCursor: "stale_cur", isDone: false });
    staleArchivedInit.d.resolve({ sessions: [{ _id: "stale_arch", archivedAt: 1 }], nextCursor: "stale_arch_cur", isDone: false });
    await archProm;
    await new Promise((r) => setTimeout(r, 0));
    api = render();
    assert.deepEqual(sessions, [], "Stale active list response must be ignored after search change");
    assert.deepEqual(api.archivedSessions, [], "Stale archived list response must be ignored after search change");
    assert.equal(api.sessionsHasMore, false);
    assert.equal(api.archivedSessionsHasMore, false);

    // Changing sessionArchiveFilter invalidates in-flight active refresh immediately
    const refProm = api.refreshSessions();
    const staleFilterReq = calls.shift();
    api = render();
    assert.equal(api.sessionsLoading, true);
    api.setSessionArchiveFilter("archived");
    render();
    api = render();
    assert.equal(api.sessionsLoading, false);
    staleFilterReq.d.resolve({ sessions: [{ _id: "stale_filter" }], nextCursor: "c_f", isDone: false });
    await refProm;
    api = render();
    assert.deepEqual(sessions, [], "Stale active list response must be ignored after filter change");
  } finally {
    rt.unmount();
    delete globalThis.__isoSeqBumpHooks;
  }
});

test("OrrenMemoryDrawer drops stale or closed loadOverview resolutions and errors", async () => {
  const drawerRt = createHookRuntime();
  globalThis.__isoOverviewHooks = drawerRt.hooks;
  let memCtx = {};
  globalThis.__isoOverviewCtx = () => memCtx;

  const { OrrenMemoryDrawer } = await loadBundledTs(
    ["ui-studio", "src", "components", "primitives", "orren-memory-drawer.tsx"],
    [
      makeStubPlugin("__isoOverviewHooks", {
        "^react-dom$": "export const createPortal = (node) => node;",
        "orren-provider$": "export const useOrren = () => globalThis.__isoOverviewCtx();",
        "orren-memory-drawer-parts$":
          "export const MemoryScopeChips = (props) => ({ type: 'MemoryScopeChips', props }); export const MemoryToolbar = (props) => ({ type: 'MemoryToolbar', props }); export const MemoryBody = (props) => ({ type: 'MemoryBody', props });",
      }),
    ],
    { jsx: "automatic" }
  );

  const origWindow = globalThis.window;
  globalThis.window = { addEventListener: () => {}, removeEventListener: () => {} };

  try {
    const overviewDefs = [];
    const getMemoryOverview = () => {
      const d = createDeferred();
      overviewDefs.push(d);
      return d.promise;
    };
    const listMemoryFiles = async () => ({
      scope: "user",
      files: [],
      usedBytes: 0,
      limitBytes: 100,
      maxFiles: 10,
    });
    const readMemoryFile = async () => ({
      file: { path: "MEMORY.md", content: "", byteSize: 0, lineCount: 0, updatedAt: 1 },
    });
    const writeMemoryFile = async () => ({ path: "MEMORY.md" });
    const deleteMemoryFile = async () => ({ freedBytes: 0 });
    const renderDrawer = (open, idKey = "user_a") => {
      memCtx = {
        authIdentityKey: idKey,
        themeCssVars: {},
        activeSession: null,
        selectedAgentId: null,
        resolvedAgent: { name: "Bot" },
        getMemoryOverview,
        listMemoryFiles,
        readMemoryFile,
        writeMemoryFile,
        deleteMemoryFile,
      };
      drawerRt.resetCursors();
      const tree = OrrenMemoryDrawer({ open, onClose: () => {} });
      drawerRt.runEffects();
      return tree;
    };

    // Open -> close -> reopen: stale first overview rejection/resolution must not clobber newer overview
    renderDrawer(true);
    const firstDef = overviewDefs.shift();
    renderDrawer(false);
    renderDrawer(true);
    const secondDef = overviewDefs.shift();
    let tree = renderDrawer(true);
    assert.equal(findElements(tree, (n) => n.type?.name === "MemoryBody")[0].props.loading, true);

    // Reject stale first overview while second is still pending
    firstDef.reject(new Error("stale overview failure"));
    await new Promise((r) => setTimeout(r, 5));
    tree = renderDrawer(true);
    assert.equal(findElements(tree, (n) => n.props?.className === "orren-memory-error").length, 0);
    assert.equal(
      findElements(tree, (n) => n.type?.name === "MemoryBody")[0].props.loading,
      true,
      "Stale overview finally must not clear loading while newer overview is pending"
    );

    // Resolve newer overview -> populates overview and clears loading
    secondDef.resolve({
      userMemory: { usedBytes: 12, limitBytes: 100, fileCount: 1, maxFiles: 10, updatedAt: 2 },
      agentMemories: [],
    });
    await new Promise((r) => setTimeout(r, 5));
    tree = renderDrawer(true);
    assert.equal(findElements(tree, (n) => n.type?.name === "MemoryBody")[0].props.loading, false);
    assert.equal(
      findElements(tree, (n) => n.type?.name === "MemoryScopeChips")[0].props.overview.userMemory.usedBytes,
      12
    );
  } finally {
    drawerRt.unmount();
    globalThis.window = origWindow;
    delete globalThis.__isoOverviewHooks;
    delete globalThis.__isoOverviewCtx;
  }
});

test("RN OrrenArtifactViewer guards handleSave and handleComment across artifactId switch, identity swap, and unmount", async () => {
  const rt = createHookRuntime();
  globalThis.__isoRnArtHooks = rt.hooks;
  const { OrrenArtifactViewer } = await loadBundledTs(
    ["ui-studio-react-native", "src", "components", "primitives", "orren-artifacts.tsx"],
    [
      makeStubPlugin("__isoRnArtHooks", {
        "^react-native$":
          `export const ActivityIndicator = "ActivityIndicator"; export const Image = "Image"; export const Pressable = "Pressable"; export const ScrollView = "ScrollView"; export const StyleSheet = { create: (s) => s }; export const Text = "Text"; export const TextInput = "TextInput"; export const View = "View";`,
        "orren-context$": "export const useOptionalOrren = () => null;",
        "orren-markdown$": "export const OrrenMarkdown = (props) => ({ type: 'OrrenMarkdown', props });",
      }),
    ],
    { jsx: "automatic" }
  );

  try {
    let getArtifactCalls = [];
    let editDef = createDeferred();
    let commentDef = createDeferred();
    const client = {
      getArtifact: async (id) => {
        getArtifactCalls.push(id);
        return {
          artifact: {
            _id: id,
            title: `Doc ${id}`,
            path: `/${id}.md`,
            type: "page",
            revision: 1,
            markdown: `body ${id}`,
            effectiveRole: "owner",
            comments: [],
          },
        };
      },
      editArtifactPage: () => editDef.promise,
      createArtifactComment: () => commentDef.promise,
    };

    const renderViewer = (artifactId, authIdentityKey = "user_a") => {
      rt.resetCursors();
      const tree = OrrenArtifactViewer({ artifactId, client, authIdentityKey });
      rt.runEffects();
      return tree;
    };

    const findText = (node) =>
      findElements(node, (n) => n.type === "Text")
        .map((t) => (Array.isArray(t.props?.children) ? t.props.children.join("") : String(t.props?.children ?? "")))
        .join(" | ");

    // 1. Load art_1, enter edit mode, start save, then switch to art_2 before save resolves
    renderViewer("art_1");
    await new Promise((r) => setTimeout(r, 5));
    let tree = renderViewer("art_1");
    const editBtn = findElements(tree, (n) => n.type === "Pressable")[0];
    editBtn.props.onPress(); // enter editing mode
    tree = renderViewer("art_1");
    const saveBtn = findElements(tree, (n) => n.type === "Pressable")[0];
    saveBtn.props.onPress(); // start handleSave
    tree = renderViewer("art_1");
    assert.ok(findText(tree).includes("Saving…"));

    // Switch to art_2 while art_1 save is still in flight
    renderViewer("art_2");
    await new Promise((r) => setTimeout(r, 5));
    tree = renderViewer("art_2");
    assert.ok(!findText(tree).includes("Saving…"), "saving flag must reset on artifactId change");
    const loadsBeforeStaleSave = getArtifactCalls.length;
    editDef.reject(new Error("stale save failed"));
    await new Promise((r) => setTimeout(r, 5));
    tree = renderViewer("art_2");
    assert.equal(getArtifactCalls.length, loadsBeforeStaleSave, "Stale save must not trigger reload");
    assert.ok(!findText(tree).includes("stale save failed"), "Stale save error must not render on art_2");

    // 2. Start comment on art_2, then swap authIdentityKey before comment resolves
    const commentsNode = findElements(tree, (n) => typeof n.type === "function" && n.type.name === "ArtifactCommentsSection")[0];
    commentsNode.props.onChangeCommentText("draft comment");
    tree = renderViewer("art_2");
    findElements(tree, (n) => typeof n.type === "function" && n.type.name === "ArtifactCommentsSection")[0].props.onSubmitComment();
    tree = renderViewer("art_2");
    assert.equal(
      findElements(tree, (n) => typeof n.type === "function" && n.type.name === "ArtifactCommentsSection")[0].props.submitting,
      true
    );

    renderViewer("art_2", "user_b");
    await new Promise((r) => setTimeout(r, 5));
    tree = renderViewer("art_2", "user_b");
    assert.equal(
      findElements(tree, (n) => typeof n.type === "function" && n.type.name === "ArtifactCommentsSection")[0].props.submitting,
      false,
      "submitting flag must reset on authIdentityKey change"
    );
    const loadsBeforeStaleComment = getArtifactCalls.length;
    commentDef.resolve({ ok: true });
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(getArtifactCalls.length, loadsBeforeStaleComment, "Stale comment must not reload under new identity");
  } finally {
    rt.unmount();
    delete globalThis.__isoRnArtHooks;
  }
});

test("OrrenDatabaseTableGrid and OrrenDatabasePanel isolate inserts, deletes, and snapshot restores across scope switches", async () => {
  const gridRt = createHookRuntime();
  const panelRt = createHookRuntime();
  globalThis.__isoDbGridHooks = gridRt.hooks;
  globalThis.__isoDbPanelHooks = panelRt.hooks;

  const providerStub = "export const useOptionalOrren = () => ({ authIdentityKey: 'user_a' });";
  const [{ OrrenDatabaseTableGrid }, { OrrenDatabasePanel }] = await Promise.all([
    loadBundledTs(
      ["ui-studio", "src", "components", "primitives", "orren-databases.tsx"],
      [makeStubPlugin("__isoDbGridHooks", { "orren-provider$": providerStub })],
      { jsx: "automatic" }
    ),
    loadBundledTs(
      ["ui-studio", "src", "components", "primitives", "orren-databases.tsx"],
      [makeStubPlugin("__isoDbPanelHooks", { "orren-provider$": providerStub })],
      { jsx: "automatic" }
    ),
  ]);

  try {
    const queryCalls = [];
    let insertDef = createDeferred();
    let deleteDef = createDeferred();
    const gridClient = {
      queryDatabaseTable: async (dbId, tableId) => {
        queryCalls.push(`${dbId}:${tableId}`);
        return { rows: [{ _id: "r1", title: "Alpha" }], rowsReturned: 1, totalCount: 1, hasMore: false };
      },
      insertDatabaseRow: () => insertDef.promise,
      deleteDatabaseRow: () => deleteDef.promise,
    };
    const makeTable = (id) => ({
      _id: id,
      name: id,
      columns: [{ columnId: "c1", name: "title", displayName: "Title", type: "text" }],
      permissions: { insert: true, delete: true },
    });
    const renderGrid = (dbId, tableId, idKey = "user_a") => {
      gridRt.resetCursors();
      const tree = OrrenDatabaseTableGrid({
        client: gridClient,
        databaseId: dbId,
        table: makeTable(tableId),
        authIdentityKey: idKey,
      });
      gridRt.runEffects();
      return tree;
    };

    // 1. Insert started on t1, then switch to t2 -> stale insert resolution/error must not mutate t2 or trigger query
    let gTree = renderGrid("db_1", "t1");
    await new Promise((r) => setTimeout(r, 5));
    gTree = renderGrid("db_1", "t1");
    findElements(gTree, (n) => n.type?.name === "OrrenDatabaseDataGrid")[0].props.onOpenAddRow();
    gTree = renderGrid("db_1", "t1");
    const gridAfterOpen = findElements(gTree, (n) => n.type?.name === "OrrenDatabaseDataGrid")[0];
    const form = findElements(gridAfterOpen.props.topSlot, (n) => n.type?.name === "DatabaseInsertRowForm")[0];
    const insertProm = form.props.onSubmit({ preventDefault() {} });
    renderGrid("db_1", "t2");
    await new Promise((r) => setTimeout(r, 5));
    const queriesBeforeStaleInsert = queryCalls.length;
    insertDef.reject(new Error("stale insert failure"));
    await insertProm;
    gTree = renderGrid("db_1", "t2");
    assert.equal(queryCalls.length, queriesBeforeStaleInsert);
    assert.equal(
      findElements(
        findElements(gTree, (n) => n.type?.name === "OrrenDatabaseDataGrid")[0].props.topSlot,
        (n) => String(n.props?.className ?? "").includes("text-red-500")
      ).length,
      0
    );

    // 2. Delete started on t2, then switch databaseId -> stale delete must not trigger reload or error
    findElements(gTree, (n) => n.type?.name === "OrrenDatabaseDataGrid")[0].props.onDeleteRow("r1");
    renderGrid("db_2", "t2");
    await new Promise((r) => setTimeout(r, 5));
    const queriesBeforeStaleDelete = queryCalls.length;
    deleteDef.reject(new Error("stale delete failure"));
    await new Promise((r) => setTimeout(r, 5));
    gTree = renderGrid("db_2", "t2");
    assert.equal(queryCalls.length, queriesBeforeStaleDelete);
    assert.equal(
      findElements(
        findElements(gTree, (n) => n.type?.name === "OrrenDatabaseDataGrid")[0].props.topSlot,
        (n) => String(n.props?.className ?? "").includes("text-red-500")
      ).length,
      0
    );

    // 3. OrrenDatabasePanel keys OrrenDatabaseTableGrid and guards snapshot restore across databaseId switch
    const getDbCalls = [];
    const restoreDef = createDeferred();
    const panelClient = {
      getDatabase: async (dbId) => {
        getDbCalls.push(dbId);
        return { database: { _id: dbId, name: dbId }, tables: [makeTable(`t_${dbId}`)] };
      },
      subscribeDatabaseStream: async () => {},
      listDatabaseSnapshots: async () => ({
        snapshots: [{ snapshotId: "snap_1", rowCount: 2, reason: "manual" }],
      }),
      restoreDatabaseSnapshot: () => restoreDef.promise,
    };
    const renderPanel = (dbId) => {
      panelRt.resetCursors();
      const tree = OrrenDatabasePanel({ client: panelClient, databaseId: dbId, authIdentityKey: "user_a" });
      panelRt.runEffects();
      return tree;
    };
    renderPanel("db_a");
    await new Promise((r) => setTimeout(r, 5));
    let pTree = renderPanel("db_a");
    const gridEl = findElements(pTree, (n) => n.type?.name === "OrrenDatabaseTableGrid")[0];
    assert.ok(gridEl, "OrrenDatabasePanel should render OrrenDatabaseTableGrid on data tab");
    const snapBtn = findElements(pTree, (n) => n.type === "button" && n.props?.children === "snapshots")[0];
    snapBtn.props.onClick();
    renderPanel("db_a");
    await new Promise((r) => setTimeout(r, 5));
    pTree = renderPanel("db_a");
    findElements(pTree, (n) => n.type?.name === "DatabaseSnapshotsTab")[0].props.onRestore("snap_1");
    renderPanel("db_b");
    await new Promise((r) => setTimeout(r, 5));
    const dbCallsBeforeStaleRestore = getDbCalls.length;
    restoreDef.reject(new Error("stale restore error"));
    await new Promise((r) => setTimeout(r, 5));
    pTree = renderPanel("db_b");
    assert.equal(getDbCalls.length, dbCallsBeforeStaleRestore);
    assert.equal(findElements(pTree, (n) => String(n.props?.className ?? "").includes("text-red-500")).length, 0);
  } finally {
    gridRt.unmount();
    panelRt.unmount();
    delete globalThis.__isoDbGridHooks;
    delete globalThis.__isoDbPanelHooks;
  }
});

test("OrrenMcpConnectCard resets on session/server scope switches and deduplicates postMessage callbacks", async () => {
  const rt = createHookRuntime();
  globalThis.__isoMcpScopeHooks = rt.hooks;
  let ctx = {};
  globalThis.__isoMcpScopeCtx = () => ctx;

  const { OrrenMcpConnectCard } = await loadBundledTs(
    ["ui-studio", "src", "components", "primitives", "orren-mcp-connect-card.tsx"],
    [makeStubPlugin("__isoMcpScopeHooks", { "orren-provider$": "export const useOrren = () => globalThis.__isoMcpScopeCtx();" })],
    { jsx: "automatic" }
  );

  const origWindow = globalThis.window;
  const listeners = new Set();
  const popups = [];
  globalThis.window = {
    location: { origin: "https://host.example" },
    screenX: 0, screenY: 0, outerWidth: 1000, outerHeight: 800,
    open: () => {
      const p = { closed: false, closeCalls: 0, close() { this.closed = true; this.closeCalls += 1; } };
      popups.push(p);
      return p;
    },
    addEventListener: (type, fn) => { if (type === "message") listeners.add(fn); },
    removeEventListener: (type, fn) => { if (type === "message") listeners.delete(fn); },
  };
  const dispatchMsg = (event) => { for (const fn of [...listeners]) fn(event); };

  try {
    const connected = [];
    let refreshSessionCalls = 0;
    const renderCard = ({ activeSessionId = "s1", mcpServerId = "srv_1", refreshFn = async () => null, expiresAt = Date.now() + 60_000 } = {}) => {
      ctx = {
        mode: "live",
        authIdentityKey: "user_a",
        activeSessionId,
        client: { isAuthInvalidated: () => false, getTrustedOrigins: () => ["https://oauth.example"] },
        trustedOAuthOrigins: ["https://oauth.example"],
        refreshMcpConnectLink: refreshFn,
        refreshActiveSession: async () => { refreshSessionCalls += 1; },
      };
      rt.resetCursors();
      const tree = OrrenMcpConnectCard({
        payload: { mcpServerId, serverName: `Srv-${mcpServerId}`, connectUrl: "https://oauth.example/api/mcp-oauth/start?token=valid", expiresAt },
        onConnected: (name) => connected.push(name),
      });
      rt.runEffects();
      return tree;
    };

    // 1. In-flight refresh dropped when activeSessionId changes
    const refreshDef = createDeferred();
    let tree = renderCard({ activeSessionId: "s1", expiresAt: Date.now() - 10_000, refreshFn: () => refreshDef.promise });
    const clickProm = findElements(tree, (n) => n.type === "button")[0].props.onClick();
    renderCard({ activeSessionId: "s2", expiresAt: Date.now() - 10_000, refreshFn: () => refreshDef.promise });
    refreshDef.resolve({ connectUrl: "https://oauth.example/api/mcp-oauth/start?token=fresh" });
    await clickProm;
    assert.equal(popups.length, 0, "Stale refresh after session switch must not open popup");

    // 2. Switching mcpServerId closes active popup and resets authorizing state
    tree = renderCard({ activeSessionId: "s2", mcpServerId: "srv_1" });
    await findElements(tree, (n) => n.type === "button")[0].props.onClick();
    assert.equal(popups.length, 1);
    renderCard({ activeSessionId: "s2", mcpServerId: "srv_2" });
    tree = renderCard({ activeSessionId: "s2", mcpServerId: "srv_2" });
    assert.equal(popups[0].closeCalls, 1, "Switching mcpServerId must close previous popup");
    assert.equal(findElements(tree, (n) => n.type === "button")[0].props.disabled, false);

    // 3. Duplicate postMessage from same popup invokes onConnected and refreshActiveSession only once
    await findElements(tree, (n) => n.type === "button")[0].props.onClick();
    assert.equal(popups.length, 2);
    const activePopup = popups[1];
    dispatchMsg({ origin: "https://oauth.example", source: activePopup, data: { type: "orren:mcp_oauth_connected", mcpServerId: "srv_2" } });
    dispatchMsg({ origin: "https://oauth.example", source: activePopup, data: { type: "orren:mcp_oauth_connected", mcpServerId: "srv_2" } });
    assert.deepEqual(connected, ["Srv-srv_2"]);
    assert.equal(refreshSessionCalls, 1, "Duplicate postMessage must not re-fire refreshActiveSession");
  } finally {
    rt.unmount();
    globalThis.window = origWindow;
    delete globalThis.__isoMcpScopeHooks;
    delete globalThis.__isoMcpScopeCtx;
  }
});

test("Web useSessionsLifecycle and RN useNativeSessions reset search and archiveFilter on authIdentityKey switch without leaking prior query", async () => {
  const webRt = createHookRuntime();
  const rnRt = createHookRuntime();
  globalThis.__isoWebSearchResetHooks = webRt.hooks;
  globalThis.__isoRnSearchResetHooks = rnRt.hooks;

  const [{ useSessionsLifecycle }, { useNativeSessions }] = await Promise.all([
    loadBundledTs(
      ["ui-studio", "src", "context", "hooks", "use-sessions-lifecycle.ts"],
      [makeStubPlugin("__isoWebSearchResetHooks")]
    ),
    loadBundledTs(
      ["ui-studio-react-native", "src", "context", "hooks", "use-native-sessions.ts"],
      [makeStubPlugin("__isoRnSearchResetHooks")]
    ),
  ]);

  try {
    // 1. Web useSessionsLifecycle: switch authIdentityKey while sessionSearch="secret" and filter="archived"
    const webCalls = [];
    const webEpoch = { current: 1 };
    const webClient = {
      isAuthInvalidated: () => false,
      listSessions: async (args) => {
        webCalls.push(args);
        return { sessions: [], nextCursor: null, isDone: true };
      },
    };
    const renderWeb = (idKey) => {
      webRt.resetCursors();
      const api = useSessionsLifecycle({
        mode: "live", readOnly: false, persistentMode: false, config: { layout: {} },
        hasLiveCredentials: true, authIdentityKey: idKey, liveSessionsHasMore: false,
        liveSessionsLoadingMore: false, agents: [], effectiveSelectedAgentId: null,
        activeSessionId: null, isRunning: false, previewStepsMap: {},
        clientRef: { current: webClient }, sessionEpoch: webEpoch, sessionContextRef: { current: null },
        previewQueueMapRef: { current: {} }, loadSessionStepsRef: { current: null },
        refreshSessionsRef: { current: null },
        setSelectedAgentId: () => {}, setActiveSessionId: () => {}, setActiveSessionDoc: () => {},
        setActiveAgentVersion: () => {}, setSessions: () => {}, setSteps: () => {},
        setPreviewStepsMap: () => {}, setStepsLoading: () => {}, setPendingApprovals: () => {},
        setPendingQuestions: () => {}, setSessionFeedbackList: () => {}, setPendingAttachments: () => {},
        setSessionFiles: () => {}, setPreviewQueueMap: () => {}, setMessageQueue: () => {},
        setError: () => {}, gatewaySessions: [], resetStreamingState: () => {},
        attachToRunStream: async () => {}, refreshSessionFilesFor: async () => {},
        resolveOutgoingContexts: async () => ({}), runPreviewSimulation: () => {},
      });
      webRt.runEffects();
      return api;
    };

    let wApi = renderWeb("user_a");
    wApi.setSessionSearch("confidential");
    wApi.setSessionArchiveFilter("archived");
    wApi = renderWeb("user_a");
    assert.equal(wApi.sessionSearch, "confidential");
    assert.equal(wApi.sessionArchiveFilter, "archived");

    webCalls.length = 0;
    wApi = renderWeb("user_b");
    wApi = renderWeb("user_b");
    assert.equal(wApi.sessionSearch, "");
    assert.equal(wApi.sessionArchiveFilter, "active");
    assert.ok(webCalls.length >= 1, "Expected fresh listSessions call for new identity");
    for (const call of webCalls) {
      assert.equal(call.q, undefined, "New identity listSessions must never carry prior search query");
      assert.equal(call.archived, "false", "New identity listSessions must use active archive filter");
    }

    // 2. RN useNativeSessions: switch authIdentityKey while sessionSearch="confidential" and archiveFilter="archived"
    const rnCalls = [];
    const rnEpoch = { current: 1 };
    const rnClient = {
      isAuthInvalidated: () => false,
      getApiBaseUrl: () => "https://gw.example",
      listAgents: async () => [],
      listSessions: async (args) => {
        rnCalls.push(args);
        return [];
      },
    };
    const renderRn = (idKey) => {
      rnRt.resetCursors();
      const api = useNativeSessions({
        client: rnClient, authIdentityKey: idKey, config: { layout: {} },
        designPreview: false, isStreaming: false, selectedAgentId: null,
        activeSessionId: null, streamAbortRef: { current: null }, sessionEpochRef: rnEpoch,
        setAgents: () => {}, setSelectedAgentId: () => {}, setActiveSessionId: () => {},
        setSteps: () => {}, setIsStreaming: () => {}, setError: () => {},
        setPendingApprovals: () => {}, setPendingQuestions: () => {},
        setQueue: () => {}, setEditingQueuedItem: () => {}, reportError: () => {},
      });
      rnRt.runEffects();
      return api;
    };

    let rApi = renderRn("rn_a");
    rApi.setSessionSearch("confidential");
    rApi.setArchiveFilter("archived");
    rApi = renderRn("rn_a");
    assert.equal(rApi.sessionSearch, "confidential");
    assert.equal(rApi.archiveFilter, "archived");

    rnCalls.length = 0;
    rApi = renderRn("rn_b");
    rApi = renderRn("rn_b");
    assert.equal(rApi.sessionSearch, "");
    assert.equal(rApi.archiveFilter, "active");
    assert.ok(rnCalls.length >= 1, "Expected fresh RN listSessions call for new identity");
    for (const call of rnCalls) {
      assert.equal(call.search, undefined, "RN listSessions must never carry prior identity search");
      assert.equal(call.archiveFilter, "active", "RN listSessions must reset archiveFilter to active");
    }
  } finally {
    webRt.unmount();
    rnRt.unmount();
    delete globalThis.__isoWebSearchResetHooks;
    delete globalThis.__isoRnSearchResetHooks;
  }
});

test("OrrenComputerViewer guards connectStream/handleWake and scopes confirmReset across identity and agent swaps", async () => {
  const rt = createHookRuntime();
  globalThis.__isoCvHooks = rt.hooks;
  let ctx = {};
  globalThis.__isoCvCtx = () => ctx;
  const { OrrenComputerViewer } = await loadBundledTs(
    ["ui-studio", "src", "components", "primitives", "orren-computer-viewer.tsx"],
    [makeStubPlugin("__isoCvHooks", { "orren-provider$": "export const useOrren = () => globalThis.__isoCvCtx();" })],
    { jsx: "automatic" }
  );
  const origWs = globalThis.WebSocket;
  const sockets = [];
  class FakeWebSocket {
    static OPEN = 1;
    constructor(url) { this.url = url; this.readyState = 1; this.closed = 0; sockets.push(this); }
    close() { this.closed += 1; }
    send() {}
  }
  globalThis.WebSocket = FakeWebSocket;
  try {
    const ticketCalls = [];
    const wakeDef = createDeferred();
    const renderViewer = (idKey, agentId = "ag_1", runEff = true) => {
      ctx = {
        mode: "live", authIdentityKey: idKey, readOnly: false, computerActionBusy: false,
        persistentComputer: { sandboxStatus: "paused" },
        createDisplayTicket: async (aId) => {
          ticketCalls.push(`${idKey}:${aId}`);
          return { wsUrl: `wss://disp.example/${idKey}/${aId}`, ticket: { displayNumber: 10, sandboxStatus: "running" } };
        },
        wakeComputer: () => wakeDef.promise, pauseComputer: async () => {}, resetComputer: async () => {},
      };
      rt.resetCursors();
      const tree = OrrenComputerViewer({ agentId, agentName: "Agent" });
      if (runEff) rt.runEffects();
      return tree;
    };
    let tree = renderViewer("user_a", "ag_1");
    await new Promise((r) => setTimeout(r, 5));
    findElements(tree, (n) => n.type?.name === "ComputerViewerToolbar")[0].props.onToggleReset();
    tree = renderViewer("user_a", "ag_1");
    assert.equal(findElements(tree, (n) => n.props?.className === "orren-computer-reset-banner").length, 1);
    const tb = findElements(tree, (n) => n.type?.name === "ComputerViewerToolbar")[0];
    const staleReconnect = tb.props.onReconnect;
    const wakeProm = tb.props.onWake();

    // Render-time confirmReset reset on identity switch before effects
    tree = renderViewer("user_b", "ag_1", false);
    assert.equal(findElements(tree, (n) => n.props?.className === "orren-computer-reset-banner").length, 0);
    rt.runEffects();
    await new Promise((r) => setTimeout(r, 5));
    const userBSocket = sockets.at(-1);
    const ticketsBeforeStale = ticketCalls.length;
    await staleReconnect();
    assert.equal(userBSocket.closed, 0, "Stale connectStream must not close new identity WebSocket");
    assert.equal(ticketCalls.length, ticketsBeforeStale);
    wakeDef.resolve();
    await wakeProm;
    assert.equal(ticketCalls.length, ticketsBeforeStale, "Stale handleWake must not reconnect under new identity");
  } finally {
    rt.unmount();
    globalThis.WebSocket = origWs;
    delete globalThis.__isoCvHooks;
    delete globalThis.__isoCvCtx;
  }
});

test("Popovers reset open and draft state immediately on authIdentityKey and session swaps", async () => {
  const [fbRt, hdrRt, permRt, listRt] = [createHookRuntime(), createHookRuntime(), createHookRuntime(), createHookRuntime()];
  Object.assign(globalThis, { __isoFbHooks: fbRt.hooks, __isoHdrHooks: hdrRt.hooks, __isoPermHooks: permRt.hooks, __isoListHooks: listRt.hooks });
  let fbCtx = {}, hdrCtx = {}, permCtx = {}, listCtx = {};
  Object.assign(globalThis, { __isoFbCtx: () => fbCtx, __isoHdrCtx: () => hdrCtx, __isoPermCtx: () => permCtx, __isoListCtx: () => listCtx });
  const [origDoc, origWin] = [globalThis.document, globalThis.window];
  globalThis.document = { addEventListener() {}, removeEventListener() {} };
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  const [{ OrrenSessionFeedbackPopover }, { OrrenSessionHeader }, { OrrenToolPermissionsPopover }, { OrrenPersistentAgentList }] = await Promise.all([
    loadBundledTs(["ui-studio", "src", "components", "primitives", "orren-session-feedback-popover.tsx"], [makeStubPlugin("__isoFbHooks", { "orren-provider$": "export const useOrren = () => globalThis.__isoFbCtx();" })], { jsx: "automatic" }),
    loadBundledTs(["ui-studio", "src", "components", "primitives", "orren-session-header.tsx"], [makeStubPlugin("__isoHdrHooks", {
      "orren-provider$": "export const useOrren = () => globalThis.__isoHdrCtx();",
      "orren-token-badge$": "export const OrrenTokenBadge = () => null;", "orren-session-files$": "export const OrrenSessionFiles = () => null;",
      "orren-tool-permissions-popover$": "export const OrrenToolPermissionsPopover = () => null;", "orren-session-feedback-popover$": "export const OrrenSessionFeedbackPopover = () => null;",
      "orren-memory-drawer$": "export const OrrenMemoryButton = () => null;",
    })], { jsx: "automatic" }),
    loadBundledTs(["ui-studio", "src", "components", "primitives", "orren-tool-permissions-popover.tsx"], [makeStubPlugin("__isoPermHooks", { "orren-provider$": "export const useOrren = () => globalThis.__isoPermCtx();" })], { jsx: "automatic" }),
    loadBundledTs(["ui-studio", "src", "components", "primitives", "orren-persistent-agent-list.tsx"], [makeStubPlugin("__isoListHooks", {
      "orren-provider$": "export const useOrren = () => globalThis.__isoListCtx();",
      "orren-persistent-agent-list-parts$": "export const getComputerDisplayState = () => ({ label: 'Running', tone: 'ok' }); export const PersistentAgentPicker = (p) => ({ type: 'Picker', props: p }); export const PersistentAgentRail = () => null; export const PersistentAgentRow = () => null; export const PersistentComputerStatusBar = () => null;",
    })], { jsx: "automatic" }),
  ]);
  try {
    const submitDef = createDeferred();
    const renderFb = (idKey, sessId) => {
      fbCtx = { authIdentityKey: idKey, config: { behavior: { allowSessionFeedback: true } }, readOnly: false, activeSession: { _id: sessId }, sessionFeedback: null, submittingFeedbackKey: null, submitFeedback: () => submitDef.promise, deleteFeedback: async () => {} };
      fbRt.resetCursors(); const t = OrrenSessionFeedbackPopover({}); fbRt.runEffects(); return t;
    };
    let fbTree = renderFb("user_a", "s1");
    findElements(fbTree, (n) => n.type === "button")[0].props.onClick();
    fbTree = renderFb("user_a", "s1");
    const fbForm = findElements(fbTree, (n) => n.type?.name === "SessionFeedbackForm")[0];
    fbForm.props.onSelectRating("positive"); fbForm.props.onChangeComment("User A note");
    fbTree = renderFb("user_a", "s1");
    const submitProm = findElements(fbTree, (n) => n.type?.name === "SessionFeedbackForm")[0].props.onSubmit({ preventDefault() {} });
    fbTree = renderFb("user_b", "s1");
    assert.equal(findElements(fbTree, (n) => n.props?.role === "dialog").length, 0);
    findElements(fbTree, (n) => n.type === "button")[0].props.onClick();
    fbTree = renderFb("user_b", "s1");
    assert.equal(findElements(fbTree, (n) => n.type?.name === "SessionFeedbackForm")[0].props.comment, "");
    submitDef.resolve(); await submitProm;
    fbTree = renderFb("user_b", "s1");
    assert.equal(findElements(fbTree, (n) => n.props?.role === "dialog").length, 1);

    const renderHdr = (idKey) => {
      hdrCtx = { authIdentityKey: idKey, config: { layout: { showHeader: true }, behavior: { allowFileUploads: true, allowArtifacts: false } }, readOnly: false, persistentMode: false, resolvedAgent: { name: "A" }, activeSession: { _id: "s1" }, sessionFiles: [{ _id: "f1" }], isRunning: false, pendingApprovals: [], pendingQuestions: [], archivingSessionId: null, isAnonymousUser: true, client: null, activeArtifactId: null, createNewSession: async () => {}, archiveSession: async () => {}, unarchiveSession: async () => {}, openArtifact: () => {}, closeArtifact: () => {} };
      hdrRt.resetCursors();
      const actionsNode = findElements(OrrenSessionHeader({}), (n) => n.type?.name === "SessionHeaderActions")[0];
      return actionsNode.type(actionsNode.props);
    };
    let hdrTree = renderHdr("user_a");
    findElements(hdrTree, (n) => n.props?.title === "View session files")[0].props.onClick();
    assert.equal(findElements(renderHdr("user_a"), (n) => n.props?.className === "orren-files-popover").length, 1);
    assert.equal(findElements(renderHdr("user_b"), (n) => n.props?.className === "orren-files-popover").length, 0);

    const renderPerm = (idKey) => {
      permCtx = { authIdentityKey: idKey, readOnly: false, isAnonymousUser: false, toolApprovalPreferences: [{ preferenceId: "p1", serverName: "srv", toolName: "t" }], toolApprovalPreferencesLoading: false, revokingPreferenceId: null, refreshToolApprovalPreferences: async () => {}, revokeToolApprovalPreference: async () => {} };
      permRt.resetCursors(); return OrrenToolPermissionsPopover({});
    };
    findElements(renderPerm("user_a"), (n) => n.type === "button")[0].props.onClick();
    assert.equal(findElements(renderPerm("user_a"), (n) => String(n.props?.className ?? "").includes("orren-perms-popover")).length, 1);
    assert.equal(findElements(renderPerm("user_b"), (n) => String(n.props?.className ?? "").includes("orren-perms-popover")).length, 0);

    const renderList = (idKey) => {
      listCtx = { authIdentityKey: idKey, readOnly: false, persistentThreads: [], availablePersistentAgents: [{ agentId: "a1", name: "Alpha" }], persistentComputer: { sandboxStatus: "running" }, persistentLoading: false, openingPersistentAgentId: null, computerActionBusy: false, activePersistentThread: null, openPersistentAgent: async () => {}, hidePersistentAgent: async () => {}, wakeComputer: async () => {}, pauseComputer: async () => {} };
      listRt.resetCursors(); return OrrenPersistentAgentList({});
    };
    findElements(renderList("user_a"), (n) => n.props?.["data-testid"] === "persistent-add-agent-btn")[0].props.onClick();
    findElements(renderList("user_a"), (n) => n.type?.name === "PersistentAgentPicker")[0].props.onQueryChange("secret");
    assert.equal(findElements(renderList("user_a"), (n) => n.type?.name === "PersistentAgentPicker")[0].props.pickerQuery, "secret");
    assert.equal(findElements(renderList("user_b"), (n) => n.type?.name === "PersistentAgentPicker").length, 0);
  } finally {
    fbRt.unmount(); hdrRt.unmount(); permRt.unmount(); listRt.unmount();
    globalThis.document = origDoc; globalThis.window = origWin;
    for (const k of ["__isoFbHooks", "__isoHdrHooks", "__isoPermHooks", "__isoListHooks", "__isoFbCtx", "__isoHdrCtx", "__isoPermCtx", "__isoListCtx"]) delete globalThis[k];
  }
});

test("OrrenDatabasePanel preserves tables on initialTableId switch and gates grid/panel state by authIdentityKey at render time", async () => {
  const [panelRt, gridRt] = [createHookRuntime(), createHookRuntime()];
  Object.assign(globalThis, { __isoDbScopePanelHooks: panelRt.hooks, __isoDbScopeGridHooks: gridRt.hooks });
  const providerStub = "export const useOptionalOrren = () => ({ authIdentityKey: 'user_a' });";
  const [{ OrrenDatabasePanel }, { OrrenDatabaseTableGrid }] = await Promise.all([
    loadBundledTs(["ui-studio", "src", "components", "primitives", "orren-databases.tsx"], [makeStubPlugin("__isoDbScopePanelHooks", { "orren-provider$": providerStub })], { jsx: "automatic" }),
    loadBundledTs(["ui-studio", "src", "components", "primitives", "orren-databases.tsx"], [makeStubPlugin("__isoDbScopeGridHooks", { "orren-provider$": providerStub })], { jsx: "automatic" }),
  ]);
  try {
    let getDbCalls = 0;
    const makeTable = (id) => ({ _id: id, name: id, columns: [{ columnId: "c1", name: "title", displayName: "Title", type: "text" }], permissions: { insert: true, delete: true } });
    const client = {
      getDatabase: async (dbId) => { getDbCalls += 1; return { database: { _id: dbId, name: "CRM" }, tables: [makeTable("t1"), makeTable("t2")] }; },
      subscribeDatabaseStream: async () => {},
      queryDatabaseTable: async () => ({ rows: [{ _id: "r1", title: "Secret A" }], rowsReturned: 1, totalCount: 1, hasMore: false }),
    };
    const renderPanel = (idKey, initialTableId, runEff = true) => {
      panelRt.resetCursors(); const t = OrrenDatabasePanel({ client, databaseId: "db_1", initialTableId, authIdentityKey: idKey }); if (runEff) panelRt.runEffects(); return t;
    };
    renderPanel("user_a", "t1");
    await new Promise((r) => setTimeout(r, 5));
    let pTree = renderPanel("user_a", "t1");
    assert.equal(findElements(pTree, (n) => n.type?.name === "OrrenDatabaseTableGrid")[0].key, "user_a:db_1:t1");
    const callsAfterMount = getDbCalls;
    pTree = renderPanel("user_a", "t2");
    pTree = renderPanel("user_a", "t2");
    assert.equal(getDbCalls, callsAfterMount, "Changing initialTableId must not wipe and refetch database");
    assert.equal(findElements(pTree, (n) => n.type?.name === "OrrenDatabaseTableGrid")[0].key, "user_a:db_1:t2");
    assert.equal(findElements(renderPanel("user_b", "t2", false), (n) => n.type?.name === "OrrenDatabaseTableGrid").length, 0);

    const renderGrid = (idKey, runEff = true) => {
      gridRt.resetCursors(); const t = OrrenDatabaseTableGrid({ client, databaseId: "db_1", table: makeTable("t1"), authIdentityKey: idKey }); if (runEff) gridRt.runEffects(); return t;
    };
    renderGrid("user_a");
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(findElements(renderGrid("user_a"), (n) => n.type?.name === "OrrenDatabaseDataGrid")[0].props.rowsResult?.rows.length ?? 0, 1);
    assert.equal(findElements(renderGrid("user_b", false), (n) => n.type?.name === "OrrenDatabaseDataGrid")[0].props.rowsResult?.rows.length ?? 0, 0);
  } finally {
    panelRt.unmount(); gridRt.unmount();
    delete globalThis.__isoDbScopePanelHooks; delete globalThis.__isoDbScopeGridHooks;
  }
});

test("RN OrrenProvider and useNativeSessions scope selectedAgentId to authIdentityKey on first render", async () => {
  const [provRt, sessRt] = [createHookRuntime(), createHookRuntime()];
  const listSessionCalls = [];
  Object.assign(globalThis, { __isoRnProvAgentHooks: provRt.hooks, __isoRnSessAgentHooks: sessRt.hooks, __isoRnProvListCalls: listSessionCalls });
  const [{ OrrenProvider }, { useNativeSessions }] = await Promise.all([
    loadBundledTs(["ui-studio-react-native", "src", "context", "orren-provider.tsx"], [makeStubPlugin("__isoRnProvAgentHooks", {
      "^react-native$": "export const Linking = { openURL: async () => {} }; export const useColorScheme = () => 'light'; export const View = (p) => p; export const Text = (p) => p; export const Pressable = (p) => p;",
      "orren-limit-banner$": "export const OrrenLimitBanner = () => null;",
      "use-native-config-and-limits$": "const client = { isAuthInvalidated: () => false, getApiBaseUrl: () => 'https://gw.example', listAgents: async () => [], listSessions: async (args) => { globalThis.__isoRnProvListCalls.push(args); return []; } }; export const useNativeConfigAndLimits = () => ({ client, config: { layout: {}, identity: {}, behavior: {}, theme: {}, limitUi: {} }, theme: {}, adapters: {}, trustedOAuthOrigins: [], isLoadingConfig: false, endUserStatus: null, limitError: null, hardLockoutInfo: null, refreshEndUserStatus: async () => null, reportError: () => {} });",
      "use-native-stream$": "export const useNativeStream = () => ({ sendMessage: async () => {}, attachToRunStream: async () => {}, streamResumedTurn: async () => {}, resolveClientContext: async () => ({}) });",
      "use-native-queue$": "export const useNativeQueue = () => ({});", "use-native-interactions$": "export const useNativeInteractions = () => ({});",
    })], { jsx: "automatic" }),
    loadBundledTs(["ui-studio-react-native", "src", "context", "hooks", "use-native-sessions.ts"], [makeStubPlugin("__isoRnSessAgentHooks")]),
  ]);
  try {
    const renderProv = (authToken, agentId) => {
      provRt.resetCursors(); const outer = OrrenProvider({ gatewayUrl: "https://gw.example", authToken, agentId, children: null }); const el = typeof outer.type === "function" ? outer.type(outer.props) : outer; provRt.runEffects(); return el.props.value;
    };
    let val = renderProv("tok_a", undefined);
    await val.selectAgent("agent_a");
    assert.equal(renderProv("tok_a", undefined).selectedAgentId, "agent_a");
    listSessionCalls.length = 0;
    val = renderProv("tok_b", "agent_default");
    assert.equal(val.selectedAgentId, "agent_default");
    assert.ok(listSessionCalls.length >= 1);
    for (const call of listSessionCalls) assert.equal(call.agentId, "agent_default");

    const directCalls = [];
    const directClient = { isAuthInvalidated: () => false, getApiBaseUrl: () => "https://gw.example", listAgents: async () => [], listSessions: async (args) => { directCalls.push(args); return []; } };
    const renderDirect = (idKey, selectedAgentId, defaultAgentId) => {
      sessRt.resetCursors();
      const api = useNativeSessions({ client: directClient, authIdentityKey: idKey, defaultAgentId, config: { layout: {} }, designPreview: false, isStreaming: false, selectedAgentId, activeSessionId: null, streamAbortRef: { current: null }, sessionEpochRef: { current: 1 }, setAgents: () => {}, setSelectedAgentId: () => {}, setActiveSessionId: () => {}, setSteps: () => {}, setIsStreaming: () => {}, setError: () => {}, setPendingApprovals: () => {}, setPendingQuestions: () => {}, setQueue: () => {}, setEditingQueuedItem: () => {}, reportError: () => {} });
      sessRt.runEffects(); return api;
    };
    renderDirect("rn_a", "agent_a", undefined);
    directCalls.length = 0;
    renderDirect("rn_b", "agent_a", undefined);
    assert.ok(directCalls.length >= 1);
    assert.equal(directCalls[0].agentId, undefined);
  } finally {
    provRt.unmount(); sessRt.unmount();
    delete globalThis.__isoRnProvAgentHooks; delete globalThis.__isoRnSessAgentHooks; delete globalThis.__isoRnProvListCalls;
  }
});
