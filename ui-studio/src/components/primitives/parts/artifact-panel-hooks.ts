"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import { centerReviewTarget, reviewThreads } from "../../../lib/artifact-layout";
import type { OrrenRestClient } from "../../../client/orren-client";
import type {
  OrrenArtifactComment,
  OrrenArtifactCommentAnchor,
  OrrenArtifactDetail,
  OrrenArtifactEditResult,
} from "../../../types";
import type { ArtifactSaveState } from "./artifact-panel-header";

const latestClientAuthIdentity = new WeakMap<OrrenRestClient, string>();

export function recordArtifactClientAuthIdentity(
  client: OrrenRestClient | null | undefined,
  authIdentityKey: string
): void {
  if (!client) return;
  latestClientAuthIdentity.set(client, authIdentityKey);
}

function isMatchingClientAuthIdentity(
  client: OrrenRestClient | null | undefined,
  expectedAuthIdentityKey: string
): boolean {
  if (!client) return false;
  const latest = latestClientAuthIdentity.get(client);
  return latest === undefined || latest === expectedAuthIdentityKey;
}

export function isClientAuthInvalidated(
  client: OrrenRestClient | null | undefined
): boolean {
  return Boolean(
    client &&
      typeof client.isAuthInvalidated === "function" &&
      client.isAuthInvalidated()
  );
}

export function isAbortError(err: unknown): boolean {
  return (
    (err instanceof Error && err.name === "AbortError") ||
    (typeof err === "object" &&
      err !== null &&
      "name" in err &&
      (err as { name?: unknown }).name === "AbortError")
  );
}

export function isPreviewContext(
  orrenCtx:
    | { mode?: "live" | "preview"; designPreview?: boolean }
    | null
    | undefined
): boolean {
  if (!orrenCtx) return false;
  return orrenCtx.mode === "preview" || Boolean(orrenCtx.designPreview);
}

function flushPendingSaveIfSameIdentity(
  pendingSave: React.MutableRefObject<PendingPageSave | null>,
  authIdentityKeyRef: React.MutableRefObject<string>,
  client: OrrenRestClient | null | undefined,
  designPreviewRef: React.MutableRefObject<boolean>
): void {
  if (!pendingSave.current) return;
  const queued = pendingSave.current;
  clearTimeout(queued.timer);
  pendingSave.current = null;
  if (!client || designPreviewRef.current || isClientAuthInvalidated(client)) return;
  if (
    queued.authIdentityKey === authIdentityKeyRef.current &&
    isMatchingClientAuthIdentity(client, queued.authIdentityKey)
  ) {
    queued.flush();
  }
}

export function useArtifactPanelSyncEffects(params: {
  artifactId: string;
  authIdentityKey: string;
  artifact: OrrenArtifactDetail | null;
  client: OrrenRestClient | null | undefined;
  designPreview?: boolean;
  mode: "edit" | "review";
  refreshSignal: number;
  loadArtifact: (options?: {
    silent?: boolean;
    forceReplaceDraft?: boolean;
  }) => Promise<void>;
  onSummaryChange?: (
    summary: Pick<OrrenArtifactDetail, "_id" | "type" | "title" | "revision">
  ) => void;
}) {
  const {
    artifactId,
    authIdentityKey,
    artifact,
    client,
    designPreview = false,
    mode,
    refreshSignal,
    loadArtifact,
    onSummaryChange,
  } = params;
  const [imageObjectUrl, setImageObjectUrl] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const designPreviewRef = useRef(designPreview);
  designPreviewRef.current = designPreview;
  const onSummaryChangeRef = useRef(onSummaryChange);
  onSummaryChangeRef.current = onSummaryChange;
  const imageReqSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const summaryId = artifact?._id;
  const summaryTitle = artifact?.title;
  const summaryRevision = artifact?.revision;
  const summaryType = artifact?.type;

  useEffect(() => {
    if (
      !summaryId ||
      summaryTitle === undefined ||
      summaryRevision === undefined ||
      !summaryType
    ) {
      return;
    }
    onSummaryChangeRef.current?.({
      _id: summaryId,
      title: summaryTitle,
      revision: summaryRevision,
      type: summaryType,
    });
  }, [summaryId, summaryTitle, summaryRevision, summaryType]);

  useEffect(() => {
    if (
      refreshSignal > 0 &&
      client &&
      !designPreview &&
      !isClientAuthInvalidated(client)
    ) {
      void loadArtifact({ silent: true });
    }
  }, [client, designPreview, loadArtifact, refreshSignal]);

  useEffect(() => {
    if (!client || designPreview || isClientAuthInvalidated(client)) return;
    const capturedAuthKey = authIdentityKey;
    const controller = new AbortController();
    void client
      .subscribeArtifactStream(
        artifactId,
        (evt) => {
          if (
            !mountedRef.current ||
            designPreviewRef.current ||
            authIdentityKeyRef.current !== capturedAuthKey ||
            isClientAuthInvalidated(client)
          ) {
            return;
          }
          const t = String(evt.type || "");
          if (
            t === "artifact_updated" ||
            t === "comment_updated" ||
            t === "presence_updated" ||
            t === "share_updated"
          ) {
            void loadArtifact({ silent: true });
          }
        },
        controller.signal
      )
      .catch(() => {});
    return () => controller.abort();
  }, [artifactId, authIdentityKey, client, designPreview, loadArtifact]);

  useEffect(() => {
    if (
      !artifact ||
      artifact.deletedAt ||
      !client ||
      designPreview ||
      isClientAuthInvalidated(client)
    ) {
      return;
    }
    const capturedAuthKey = authIdentityKey;
    const presenceMode =
      mode === "review"
        ? "reviewing"
        : artifact.effectiveRole === "owner" ||
            artifact.effectiveRole === "editor"
          ? "editing"
          : "viewing";
    const sendHeartbeat = () => {
      if (
        !mountedRef.current ||
        designPreviewRef.current ||
        authIdentityKeyRef.current !== capturedAuthKey ||
        isClientAuthInvalidated(client)
      ) {
        return;
      }
      void client
        .heartbeatArtifactPresence(artifact._id, presenceMode)
        .catch(() => {});
    };
    sendHeartbeat();
    const timer = setInterval(sendHeartbeat, 12_000);
    return () => clearInterval(timer);
  }, [artifact, authIdentityKey, client, designPreview, mode]);

  useEffect(() => {
    const reqSeq = ++imageReqSeqRef.current;
    const capturedAuthKey = authIdentityKey;
    let cancelled = false;
    let revokedUrl: string | null = null;
    if (!artifact || artifact.type !== "image") {
      setImageObjectUrl(null);
      return;
    }
    if (artifact.imageUrl) {
      setImageObjectUrl(artifact.imageUrl);
      return;
    }
    setImageObjectUrl(null);
    if (!client || designPreview || isClientAuthInvalidated(client)) return;
    void client
      .downloadArtifactImageBlob(artifact._id)
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        if (
          cancelled ||
          !mountedRef.current ||
          designPreviewRef.current ||
          imageReqSeqRef.current !== reqSeq ||
          authIdentityKeyRef.current !== capturedAuthKey ||
          isClientAuthInvalidated(client)
        ) {
          URL.revokeObjectURL(url);
          return;
        }
        revokedUrl = url;
        setImageObjectUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [artifact, authIdentityKey, client, designPreview]);

  return { imageObjectUrl };
}

interface PendingPageSave {
  artifactId: string;
  authIdentityKey: string;
  baseRevision: number;
  timer: ReturnType<typeof setTimeout>;
  flush: () => void;
}

function applyArtifactPageSaveResult(params: {
  res: OrrenArtifactEditResult;
  targetId: string;
  nextMarkdown: string;
  dirtyRef: React.MutableRefObject<boolean>;
  latestDraftRef: React.MutableRefObject<string>;
  latestBaseRevRef: React.MutableRefObject<number>;
  setArtifact: React.Dispatch<React.SetStateAction<OrrenArtifactDetail | null>>;
  setMarkdownDraft: React.Dispatch<React.SetStateAction<string>>;
  setBaseRevision: React.Dispatch<React.SetStateAction<number>>;
  setSaveState: React.Dispatch<React.SetStateAction<ArtifactSaveState>>;
  setConflictData: React.Dispatch<
    React.SetStateAction<OrrenArtifactEditResult | null>
  >;
  onArtifactChanged?: () => void;
}) {
  const {
    res,
    targetId,
    nextMarkdown,
    dirtyRef,
    latestDraftRef,
    latestBaseRevRef,
    setArtifact,
    setMarkdownDraft,
    setBaseRevision,
    setSaveState,
    setConflictData,
    onArtifactChanged,
  } = params;
  if (res.conflict) {
    setSaveState("conflict");
    setConflictData(res);
    return;
  }
  setConflictData(null);
  dirtyRef.current = false;
  if (typeof res.revision === "number") {
    setBaseRevision(res.revision);
    latestBaseRevRef.current = res.revision;
  }
  if (res.merged && typeof res.markdown === "string") {
    setMarkdownDraft(res.markdown);
    latestDraftRef.current = res.markdown;
    setSaveState("merged");
  } else {
    setSaveState("saved");
  }
  setArtifact((prev) =>
    prev && prev._id === targetId
      ? {
          ...prev,
          revision: res.revision ?? prev.revision,
          markdown: res.markdown ?? nextMarkdown,
          updatedAt: res.updatedAt ?? Date.now(),
        }
      : prev
  );
  onArtifactChanged?.();
}

function canCommitArtifactPage(
  client: OrrenRestClient | null | undefined,
  designPreview: boolean,
  authIdentityKeyRef: React.MutableRefObject<string>,
  expectedAuthKey: string
): client is OrrenRestClient {
  return (
    Boolean(client) &&
    !designPreview &&
    !isClientAuthInvalidated(client) &&
    authIdentityKeyRef.current === expectedAuthKey &&
    isMatchingClientAuthIdentity(client, expectedAuthKey)
  );
}

interface ArtifactPageSaveParams {
  artifact: OrrenArtifactDetail | null;
  authIdentityKey: string;
  authIdentityKeyRef: React.MutableRefObject<string>;
  canEdit: boolean;
  client: OrrenRestClient | null | undefined;
  designPreviewRef: React.MutableRefObject<boolean>;
  mountedRef: React.MutableRefObject<boolean>;
  activeArtifactIdRef: React.MutableRefObject<string>;
  dirtyRef: React.MutableRefObject<boolean>;
  pendingSave: React.MutableRefObject<PendingPageSave | null>;
  latestDraftRef: React.MutableRefObject<string>;
  latestBaseRevRef: React.MutableRefObject<number>;
  setArtifact: React.Dispatch<React.SetStateAction<OrrenArtifactDetail | null>>;
  setMarkdownDraft: React.Dispatch<React.SetStateAction<string>>;
  setBaseRevision: React.Dispatch<React.SetStateAction<number>>;
  setSaveState: React.Dispatch<React.SetStateAction<ArtifactSaveState>>;
  setConflictData: React.Dispatch<
    React.SetStateAction<OrrenArtifactEditResult | null>
  >;
  onArtifactChanged?: () => void;
}

function useArtifactPageSave(params: ArtifactPageSaveParams) {
  const {
    artifact,
    authIdentityKey,
    authIdentityKeyRef,
    canEdit,
    client,
    designPreviewRef,
    mountedRef,
    activeArtifactIdRef,
    dirtyRef,
    pendingSave,
    latestDraftRef,
    latestBaseRevRef,
    setArtifact,
    setMarkdownDraft,
    setBaseRevision,
    setSaveState,
    setConflictData,
    onArtifactChanged,
  } = params;

  const commitPageSave = useCallback(
    async (
      nextMarkdown: string,
      options?: {
        forceOverwrite?: boolean;
        summary?: string;
        targetArtifactId?: string;
        targetBaseRevision?: number;
        targetAuthIdentityKey?: string;
      }
    ) => {
      const targetId = options?.targetArtifactId ?? artifact?._id;
      const targetBaseRev =
        options?.targetBaseRevision ?? latestBaseRevRef.current;
      const expectedAuthKey =
        options?.targetAuthIdentityKey ?? authIdentityKeyRef.current;
      if (
        !targetId ||
        !canCommitArtifactPage(
          client,
          designPreviewRef.current,
          authIdentityKeyRef,
          expectedAuthKey
        )
      ) {
        return;
      }
      if (
        !options?.targetArtifactId &&
        (!artifact || artifact.type !== "page" || !canEdit)
      ) {
        return;
      }
      const isCurrentIdentity = () =>
        canCommitArtifactPage(
          client,
          designPreviewRef.current,
          authIdentityKeyRef,
          expectedAuthKey
        );
      const isCurrentTarget = () =>
        mountedRef.current &&
        activeArtifactIdRef.current === targetId &&
        isCurrentIdentity();
      if (isCurrentTarget()) setSaveState("saving");
      try {
        const res = await client.editArtifactPage(targetId, {
          baseRevision: targetBaseRev,
          content: nextMarkdown,
          summary: options?.summary,
          forceOverwrite: options?.forceOverwrite,
        });
        if (!isCurrentIdentity()) return;
        if (!isCurrentTarget()) {
          onArtifactChanged?.();
          return;
        }
        applyArtifactPageSaveResult({
          res,
          targetId,
          nextMarkdown,
          dirtyRef,
          latestDraftRef,
          latestBaseRevRef,
          setArtifact,
          setMarkdownDraft,
          setBaseRevision,
          setSaveState,
          setConflictData,
          onArtifactChanged,
        });
      } catch (err) {
        if (isCurrentTarget() && !isAbortError(err)) setSaveState("error");
      }
    },
    [
      activeArtifactIdRef,
      artifact,
      authIdentityKeyRef,
      canEdit,
      client,
      designPreviewRef,
      dirtyRef,
      latestBaseRevRef,
      latestDraftRef,
      mountedRef,
      onArtifactChanged,
      setArtifact,
      setBaseRevision,
      setConflictData,
      setMarkdownDraft,
      setSaveState,
    ]
  );

  const handleMarkdownChange = useCallback(
    (nextMarkdown: string) => {
      if (!artifact || artifact.type !== "page" || !canEdit) return;
      const targetArtifactId = artifact._id;
      const targetBaseRevision = latestBaseRevRef.current;
      const capturedAuthKey = authIdentityKey;
      setMarkdownDraft(nextMarkdown);
      latestDraftRef.current = nextMarkdown;
      dirtyRef.current = true;
      if (pendingSave.current) {
        const prev = pendingSave.current;
        clearTimeout(prev.timer);
        if (prev.authIdentityKey !== capturedAuthKey) {
          pendingSave.current = null;
        } else if (prev.artifactId !== targetArtifactId) {
          pendingSave.current = null;
          prev.flush();
        }
      }
      const flush = () => {
        if (
          pendingSave.current?.artifactId === targetArtifactId &&
          pendingSave.current?.authIdentityKey === capturedAuthKey
        ) {
          pendingSave.current = null;
        }
        if (
          !canCommitArtifactPage(
            client,
            designPreviewRef.current,
            authIdentityKeyRef,
            capturedAuthKey
          )
        ) {
          return;
        }
        void commitPageSave(nextMarkdown, {
          targetArtifactId,
          targetBaseRevision,
          targetAuthIdentityKey: capturedAuthKey,
        });
      };
      pendingSave.current = {
        artifactId: targetArtifactId,
        authIdentityKey: capturedAuthKey,
        baseRevision: targetBaseRevision,
        timer: setTimeout(flush, 650),
        flush,
      };
    },
    [
      artifact,
      authIdentityKey,
      authIdentityKeyRef,
      canEdit,
      client,
      commitPageSave,
      designPreviewRef,
      dirtyRef,
      latestBaseRevRef,
      latestDraftRef,
      pendingSave,
      setMarkdownDraft,
    ]
  );

  useEffect(() => {
    return () => {
      // Flush pending keystrokes on close/switch only while the auth identity still matches.
      flushPendingSaveIfSameIdentity(
        pendingSave,
        authIdentityKeyRef,
        client,
        designPreviewRef
      );
    };
  }, [authIdentityKeyRef, client, designPreviewRef, pendingSave]);

  return { commitPageSave, handleMarkdownChange };
}

async function persistArtifactTitleChange(params: {
  artifact: OrrenArtifactDetail | null;
  canEdit: boolean;
  isOwner: boolean;
  titleDraft: string;
  client: OrrenRestClient | null | undefined;
  designPreviewRef: React.MutableRefObject<boolean>;
  mountedRef: React.MutableRefObject<boolean>;
  authIdentityKeyRef: React.MutableRefObject<string>;
  artifactEpochRef: React.MutableRefObject<number>;
  latestBaseRevRef: React.MutableRefObject<number>;
  setTitleDraft: React.Dispatch<React.SetStateAction<string>>;
  loadArtifact: (options?: {
    silent?: boolean;
    forceReplaceDraft?: boolean;
  }) => Promise<void>;
  onArtifactChanged?: () => void;
}) {
  const {
    artifact,
    canEdit,
    isOwner,
    titleDraft,
    client,
    designPreviewRef,
    mountedRef,
    authIdentityKeyRef,
    artifactEpochRef,
    latestBaseRevRef,
    setTitleDraft,
    loadArtifact,
    onArtifactChanged,
  } = params;
  if (
    !artifact ||
    !canEdit ||
    !client ||
    designPreviewRef.current ||
    isClientAuthInvalidated(client)
  ) {
    return;
  }
  const trimmed = titleDraft.trim();
  if (!trimmed || trimmed === artifact.title) {
    setTitleDraft(artifact.title);
    return;
  }
  const capturedAuthKey = authIdentityKeyRef.current;
  const epoch = artifactEpochRef.current;
  const isStale = () =>
    !mountedRef.current ||
    designPreviewRef.current ||
    isClientAuthInvalidated(client) ||
    authIdentityKeyRef.current !== capturedAuthKey ||
    artifactEpochRef.current !== epoch;
  try {
    if (isOwner) {
      await client.updateArtifactMeta(artifact._id, { title: trimmed });
    } else if (artifact.type === "page") {
      await client.editArtifactPage(artifact._id, {
        baseRevision: latestBaseRevRef.current,
        title: trimmed,
      });
    }
    if (isStale()) return;
    await loadArtifact({ silent: true });
    if (isStale()) return;
    onArtifactChanged?.();
  } catch (err) {
    if (!isStale() && !isAbortError(err)) {
      setTitleDraft(artifact.title);
    }
  }
}

function useArtifactLoader(params: {
  artifactId: string;
  authIdentityKey: string;
  client: OrrenRestClient | null | undefined;
  designPreview: boolean;
  mountedRef: React.MutableRefObject<boolean>;
  dirtyRef: React.MutableRefObject<boolean>;
  artifactEpochRef: React.MutableRefObject<number>;
  activeArtifactIdRef: React.MutableRefObject<string>;
  authIdentityKeyRef: React.MutableRefObject<string>;
  designPreviewRef: React.MutableRefObject<boolean>;
  latestDraftRef: React.MutableRefObject<string>;
  latestBaseRevRef: React.MutableRefObject<number>;
}) {
  const {
    artifactId,
    authIdentityKey,
    client,
    designPreview,
    mountedRef,
    dirtyRef,
    artifactEpochRef,
    activeArtifactIdRef,
    authIdentityKeyRef,
    designPreviewRef,
    latestDraftRef,
    latestBaseRevRef,
  } = params;
  const [artifact, setArtifact] = useState<OrrenArtifactDetail | null>(null);
  const [loading, setLoading] = useState(
    () => Boolean(client) && !designPreview && !isClientAuthInvalidated(client)
  );
  const [error, setError] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState("");
  const [markdownDraft, setMarkdownDraft] = useState("");
  const [baseRevision, setBaseRevision] = useState(1);
  const [conflictData, setConflictData] =
    useState<OrrenArtifactEditResult | null>(null);

  const loadArtifact = useCallback(
    async (options?: { silent?: boolean; forceReplaceDraft?: boolean }) => {
      const epoch = artifactEpochRef.current;
      const requestedId = artifactId;
      const capturedAuthKey = authIdentityKey;
      if (!client || designPreview || isClientAuthInvalidated(client)) {
        if (!options?.silent && mountedRef.current) setLoading(false);
        return;
      }
      const isStale = () =>
        !mountedRef.current ||
        designPreviewRef.current ||
        isClientAuthInvalidated(client) ||
        artifactEpochRef.current !== epoch ||
        activeArtifactIdRef.current !== requestedId ||
        authIdentityKeyRef.current !== capturedAuthKey;
      if (!options?.silent) setLoading(true);
      setError(null);
      try {
        const res = await client.getArtifact(requestedId);
        if (isStale()) return;
        const doc = res.artifact;
        setArtifact(doc);
        if (!dirtyRef.current || options?.forceReplaceDraft) {
          setTitleDraft(doc.title);
          setMarkdownDraft(doc.markdown ?? "");
          latestDraftRef.current = doc.markdown ?? "";
          setBaseRevision(doc.revision);
          latestBaseRevRef.current = doc.revision;
          dirtyRef.current = false;
          setConflictData(null);
        }
      } catch (err) {
        if (isStale() || isAbortError(err)) return;
        setError(
          err instanceof Error ? err.message : "Failed to load artifact."
        );
      } finally {
        if (
          !options?.silent &&
          mountedRef.current &&
          artifactEpochRef.current === epoch &&
          activeArtifactIdRef.current === requestedId &&
          authIdentityKeyRef.current === capturedAuthKey
        ) {
          setLoading(false);
        }
      }
    },
    [
      activeArtifactIdRef,
      artifactEpochRef,
      artifactId,
      authIdentityKey,
      authIdentityKeyRef,
      client,
      designPreview,
      designPreviewRef,
      dirtyRef,
      latestBaseRevRef,
      latestDraftRef,
      mountedRef,
    ]
  );

  const resetForIdentityChange = useCallback((nextLoading: boolean) => {
    setTitleDraft("");
    setMarkdownDraft("");
    setBaseRevision(1);
    setError(null);
    setLoading(nextLoading);
  }, []);

  const clearLoadedArtifact = useCallback(() => {
    setArtifact(null);
    setConflictData(null);
  }, []);

  return {
    artifact,
    setArtifact,
    loading,
    error,
    setError,
    titleDraft,
    setTitleDraft,
    markdownDraft,
    setMarkdownDraft,
    baseRevision,
    setBaseRevision,
    conflictData,
    setConflictData,
    resetForIdentityChange,
    clearLoadedArtifact,
    loadArtifact,
  };
}

export function useArtifactPanelDocument(params: {
  artifactId: string;
  authIdentityKey: string;
  client: OrrenRestClient | null | undefined;
  designPreview?: boolean;
  onArtifactChanged?: () => void;
}) {
  const {
    artifactId,
    authIdentityKey,
    client,
    designPreview = false,
    onArtifactChanged,
  } = params;
  const [saveState, setSaveState] = useState<ArtifactSaveState>("idle");
  const mountedRef = useRef(true);
  const dirtyRef = useRef(false);
  const artifactEpochRef = useRef(0);
  const activeArtifactIdRef = useRef(artifactId);
  activeArtifactIdRef.current = artifactId;
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const designPreviewRef = useRef(designPreview);
  designPreviewRef.current = designPreview;
  const prevAuthIdentityKeyRef = useRef(authIdentityKey);
  recordArtifactClientAuthIdentity(client, authIdentityKey);
  const pendingSave = useRef<PendingPageSave | null>(null);
  const latestDraftRef = useRef("");
  const latestBaseRevRef = useRef(1);

  const {
    artifact,
    setArtifact,
    loading,
    error,
    setError,
    titleDraft,
    setTitleDraft,
    markdownDraft,
    setMarkdownDraft,
    baseRevision,
    setBaseRevision,
    conflictData,
    setConflictData,
    resetForIdentityChange,
    clearLoadedArtifact,
    loadArtifact,
  } = useArtifactLoader({
    artifactId,
    authIdentityKey,
    client,
    designPreview,
    mountedRef,
    dirtyRef,
    artifactEpochRef,
    activeArtifactIdRef,
    authIdentityKeyRef,
    designPreviewRef,
    latestDraftRef,
    latestBaseRevRef,
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      artifactEpochRef.current += 1;
    };
  }, []);

  useEffect(() => {
    latestDraftRef.current = markdownDraft;
  }, [markdownDraft]);

  useEffect(() => {
    latestBaseRevRef.current = baseRevision;
  }, [baseRevision]);

  useEffect(() => {
    const identityChanged = prevAuthIdentityKeyRef.current !== authIdentityKey;
    prevAuthIdentityKeyRef.current = authIdentityKey;
    if (identityChanged) {
      if (pendingSave.current) {
        clearTimeout(pendingSave.current.timer);
        pendingSave.current = null;
      }
      latestDraftRef.current = "";
      latestBaseRevRef.current = 1;
      resetForIdentityChange(
        Boolean(client) && !designPreview && !isClientAuthInvalidated(client)
      );
    } else if (
      pendingSave.current &&
      pendingSave.current.artifactId !== artifactId
    ) {
      flushPendingSaveIfSameIdentity(
        pendingSave,
        authIdentityKeyRef,
        client,
        designPreviewRef
      );
    }
    artifactEpochRef.current += 1;
    dirtyRef.current = false;
    clearLoadedArtifact();
    setSaveState("idle");
    void loadArtifact({ forceReplaceDraft: true });
  }, [
    artifactId,
    authIdentityKey,
    clearLoadedArtifact,
    client,
    designPreview,
    loadArtifact,
    resetForIdentityChange,
  ]);

  const canEdit =
    artifact?.effectiveRole === "owner" || artifact?.effectiveRole === "editor";
  const canComment = canEdit || artifact?.effectiveRole === "commenter";
  const isOwner = artifact?.effectiveRole === "owner";

  const { commitPageSave, handleMarkdownChange } = useArtifactPageSave({
    artifact,
    authIdentityKey,
    authIdentityKeyRef,
    canEdit,
    client,
    designPreviewRef,
    mountedRef,
    activeArtifactIdRef,
    dirtyRef,
    pendingSave,
    latestDraftRef,
    latestBaseRevRef,
    setArtifact,
    setMarkdownDraft,
    setBaseRevision,
    setSaveState,
    setConflictData,
    onArtifactChanged,
  });

  const handleTitleBlur = () =>
    persistArtifactTitleChange({
      artifact,
      canEdit,
      isOwner,
      titleDraft,
      client,
      designPreviewRef,
      mountedRef,
      authIdentityKeyRef,
      artifactEpochRef,
      latestBaseRevRef,
      setTitleDraft,
      loadArtifact,
      onArtifactChanged,
    });

  return {
    artifact,
    loading,
    error,
    setError,
    titleDraft,
    setTitleDraft,
    markdownDraft,
    baseRevision,
    saveState,
    conflictData,
    latestDraftRef,
    canEdit,
    canComment,
    isOwner,
    loadArtifact,
    commitPageSave,
    handleMarkdownChange,
    handleTitleBlur,
  };
}

function useCommentScrollNavigation(
  bodyRef: RefObject<HTMLDivElement | null>,
  jump: { id: string; direction?: number } | null
) {
  // Only explicit navigation scrolls. Incoming edits and presence refreshes
  // must never pull readers away from the passage they're reading.
  useEffect(() => {
    const body = bodyRef.current;
    if (!body || !jump) return;
    const card = body.querySelector<HTMLElement>(".orren-comment-card.is-active");
    if (!card || card.dataset.thread !== jump.id) return;
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)")
      .matches
      ? "instant"
      : "smooth";
    centerReviewTarget(card.closest(".orren-comments-list"), card, behavior);
    if (jump.direction) {
      const mark = body.querySelector<HTMLElement>(".orren-review-mark-active");
      centerReviewTarget(
        body.querySelector(".orren-artifact-main-col"),
        mark,
        behavior
      );
      card
        .querySelector<HTMLButtonElement>('[data-step="' + jump.direction + '"]')
        ?.focus({ preventScroll: true });
    }
  }, [bodyRef, jump]);
}

interface ArtifactCommentActionsParams {
  artifact: OrrenArtifactDetail | null;
  client: OrrenRestClient | null | undefined;
  designPreviewRef: React.MutableRefObject<boolean>;
  mountedRef: React.MutableRefObject<boolean>;
  authIdentityKeyRef: React.MutableRefObject<string>;
  commentReqSeqRef: React.MutableRefObject<number>;
  creatingCommentRef: React.MutableRefObject<boolean>;
  replyingParentIdsRef: React.MutableRefObject<Set<string>>;
  pendingAnchor: OrrenArtifactCommentAnchor | null;
  newCommentBody: string;
  replyDrafts: Record<string, string>;
  batchInstruction: string;
  setNewCommentBody: React.Dispatch<React.SetStateAction<string>>;
  setPendingAnchor: React.Dispatch<React.SetStateAction<OrrenArtifactCommentAnchor | null>>;
  setActiveCommentId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedCommentIds: React.Dispatch<React.SetStateAction<string[]>>;
  setReplyDrafts: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setBatchInstruction: React.Dispatch<React.SetStateAction<string>>;
  setSendingToAgent: React.Dispatch<React.SetStateAction<boolean>>;
  setError: (err: string | null) => void;
  loadArtifact: (options?: { silent?: boolean; forceReplaceDraft?: boolean }) => Promise<void>;
  onSendCommentsToAgent?: (payload: {
    artifact: OrrenArtifactDetail;
    comments: OrrenArtifactComment[];
    instruction?: string;
  }) => Promise<void> | void;
}

function createArtifactCommentActions(p: ArtifactCommentActionsParams) {
  const isBlocked = () =>
    !p.mountedRef.current ||
    !p.client ||
    p.designPreviewRef.current ||
    isClientAuthInvalidated(p.client);

  const isStale = (authKey: string, reqSeq: number) =>
    isBlocked() ||
    p.authIdentityKeyRef.current !== authKey ||
    p.commentReqSeqRef.current !== reqSeq;

  const reportIfFresh = (authKey: string, reqSeq: number, err: unknown, fallback: string) => {
    if (isStale(authKey, reqSeq) || isAbortError(err)) return;
    p.setError(err instanceof Error ? err.message : fallback);
  };

  const handleCreateComment = async () => {
    if (
      !p.artifact ||
      !p.newCommentBody.trim() ||
      p.creatingCommentRef.current ||
      isBlocked() ||
      !p.client
    ) {
      return;
    }
    const authKey = p.authIdentityKeyRef.current;
    const reqSeq = p.commentReqSeqRef.current;
    p.creatingCommentRef.current = true;
    try {
      const res = await p.client.createArtifactComment(p.artifact._id, {
        body: p.newCommentBody.trim(),
        anchor: p.pendingAnchor ?? undefined,
      });
      if (isStale(authKey, reqSeq)) return;
      p.setNewCommentBody("");
      p.setPendingAnchor(null);
      p.setActiveCommentId(res.comment._id);
      p.setSelectedCommentIds((prev) =>
        prev.includes(res.comment._id) ? prev : [...prev, res.comment._id]
      );
      await p.loadArtifact({ silent: true });
    } catch (err) {
      reportIfFresh(authKey, reqSeq, err, "Failed to post comment.");
    } finally {
      if (
        p.authIdentityKeyRef.current === authKey &&
        p.commentReqSeqRef.current === reqSeq
      ) {
        p.creatingCommentRef.current = false;
      }
    }
  };

  const handleReplyComment = async (parentId: string) => {
    const body = (p.replyDrafts[parentId] || "").trim();
    if (
      !p.artifact ||
      !body ||
      p.replyingParentIdsRef.current.has(parentId) ||
      isBlocked() ||
      !p.client
    ) {
      return;
    }
    const authKey = p.authIdentityKeyRef.current;
    const reqSeq = p.commentReqSeqRef.current;
    p.replyingParentIdsRef.current.add(parentId);
    try {
      await p.client.createArtifactComment(p.artifact._id, { parentCommentId: parentId, body });
      if (isStale(authKey, reqSeq)) return;
      p.setReplyDrafts((prev) => ({ ...prev, [parentId]: "" }));
      await p.loadArtifact({ silent: true });
    } catch {
      // ignore
    } finally {
      if (
        p.authIdentityKeyRef.current === authKey &&
        p.commentReqSeqRef.current === reqSeq
      ) {
        p.replyingParentIdsRef.current.delete(parentId);
      }
    }
  };

  const handleToggleCommentStatus = async (
    commentId: string,
    status: "open" | "addressed" | "resolved"
  ) => {
    if (!p.artifact || isBlocked() || !p.client) return;
    const authKey = p.authIdentityKeyRef.current;
    const reqSeq = p.commentReqSeqRef.current;
    try {
      await p.client.updateArtifactCommentStatus(p.artifact._id, commentId, status);
      if (isStale(authKey, reqSeq)) return;
      p.setSelectedCommentIds((prev) => prev.filter((id) => id !== commentId));
      await p.loadArtifact({ silent: true });
    } catch (err) {
      reportIfFresh(authKey, reqSeq, err, "Failed to update comments");
    }
  };

  const handleAcceptAllAddressed = async () => {
    if (!p.artifact || isBlocked() || !p.client) return;
    const authKey = p.authIdentityKeyRef.current;
    const reqSeq = p.commentReqSeqRef.current;
    try {
      await p.client.acceptAllAddressedArtifactComments(p.artifact._id);
      if (isStale(authKey, reqSeq)) return;
      await p.loadArtifact({ silent: true });
    } catch (err) {
      reportIfFresh(authKey, reqSeq, err, "Failed to update comments");
    }
  };

  const handleSendCommentsToAgent = async (targets: OrrenArtifactComment[]) => {
    if (!p.artifact || !p.onSendCommentsToAgent || targets.length === 0 || isBlocked()) {
      return;
    }
    const authKey = p.authIdentityKeyRef.current;
    const reqSeq = p.commentReqSeqRef.current;
    p.setSendingToAgent(true);
    try {
      await p.onSendCommentsToAgent({
        artifact: p.artifact,
        comments: targets,
        instruction: p.batchInstruction.trim() || undefined,
      });
      if (isStale(authKey, reqSeq)) return;
      p.setBatchInstruction("");
      p.setSelectedCommentIds([]);
    } catch (err) {
      reportIfFresh(authKey, reqSeq, err, "Failed to update comments");
    } finally {
      if (!isStale(authKey, reqSeq)) p.setSendingToAgent(false);
    }
  };

  return {
    handleCreateComment,
    handleReplyComment,
    handleToggleCommentStatus,
    handleAcceptAllAddressed,
    handleSendCommentsToAgent,
  };
}

export function useArtifactPanelComments(params: {
  artifactId: string;
  authIdentityKey: string;
  artifact: OrrenArtifactDetail | null;
  client: OrrenRestClient | null | undefined;
  designPreview?: boolean;
  bodyRef: RefObject<HTMLDivElement | null>;
  setShowComments: (show: boolean) => void;
  setMode: (mode: "edit" | "review") => void;
  setError: (err: string | null) => void;
  loadArtifact: (options?: {
    silent?: boolean;
    forceReplaceDraft?: boolean;
  }) => Promise<void>;
  onSendCommentsToAgent?: (payload: {
    artifact: OrrenArtifactDetail;
    comments: OrrenArtifactComment[];
    instruction?: string;
  }) => Promise<void> | void;
}) {
  const {
    artifactId,
    authIdentityKey,
    artifact,
    client,
    designPreview = false,
    bodyRef,
    setShowComments,
    setMode,
    setError,
    loadArtifact,
    onSendCommentsToAgent,
  } = params;

  const [activeCommentId, setActiveCommentId] = useState<string | null>(null);
  const [pendingAnchor, setPendingAnchor] =
    useState<OrrenArtifactCommentAnchor | null>(null);
  const [newCommentBody, setNewCommentBody] = useState("");
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [selectedCommentIds, setSelectedCommentIds] = useState<string[]>([]);
  const [batchInstruction, setBatchInstruction] = useState("");
  const [sendingToAgent, setSendingToAgent] = useState(false);
  const [commentFilter, setCommentFilter] = useState<"open" | "all">("open");
  const [jump, setJump] = useState<{ id: string; direction?: number } | null>(
    null
  );
  const mountedRef = useRef(true);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const designPreviewRef = useRef(designPreview);
  designPreviewRef.current = designPreview;
  const commentReqSeqRef = useRef(0);
  const creatingCommentRef = useRef(false);
  const replyingParentIdsRef = useRef(new Set<string>());

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    commentReqSeqRef.current += 1;
    creatingCommentRef.current = false;
    replyingParentIdsRef.current.clear();
    setPendingAnchor(null);
    setActiveCommentId(null);
    setJump(null);
    setSelectedCommentIds([]);
    setNewCommentBody("");
    setReplyDrafts({});
    setBatchInstruction("");
    setSendingToAgent(false);
    setCommentFilter("open");
    return () => {
      commentReqSeqRef.current += 1;
    };
  }, [artifactId, authIdentityKey]);

  const threads = useMemo(
    () => reviewThreads(artifact?.comments ?? [], commentFilter),
    [artifact?.comments, commentFilter]
  );

  const navigateComment = (id: string, direction?: number) => {
    setActiveCommentId(id);
    setShowComments(true);
    if (direction && artifact?.type === "page") setMode("review");
    setJump({ id, direction });
  };

  useCommentScrollNavigation(bodyRef, jump);

  const actions = createArtifactCommentActions({
    artifact,
    client,
    designPreviewRef,
    mountedRef,
    authIdentityKeyRef,
    commentReqSeqRef,
    creatingCommentRef,
    replyingParentIdsRef,
    pendingAnchor,
    newCommentBody,
    replyDrafts,
    batchInstruction,
    setNewCommentBody,
    setPendingAnchor,
    setActiveCommentId,
    setSelectedCommentIds,
    setReplyDrafts,
    setBatchInstruction,
    setSendingToAgent,
    setError,
    loadArtifact,
    onSendCommentsToAgent,
  });

  return {
    ...threads,
    activeCommentId,
    setActiveCommentId,
    pendingAnchor,
    setPendingAnchor,
    newCommentBody,
    setNewCommentBody,
    replyDrafts,
    setReplyDrafts,
    selectedCommentIds,
    setSelectedCommentIds,
    batchInstruction,
    setBatchInstruction,
    sendingToAgent,
    commentFilter,
    setCommentFilter,
    navigateComment,
    ...actions,
  };
}
