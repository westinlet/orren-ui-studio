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
  client: OrrenRestClient,
  authIdentityKey: string
): void {
  latestClientAuthIdentity.set(client, authIdentityKey);
}

function isMatchingClientAuthIdentity(
  client: OrrenRestClient,
  expectedAuthIdentityKey: string
): boolean {
  const latest = latestClientAuthIdentity.get(client);
  return latest === undefined || latest === expectedAuthIdentityKey;
}

function isClientAuthInvalidated(client: OrrenRestClient): boolean {
  return (
    typeof client.isAuthInvalidated === "function" &&
    client.isAuthInvalidated()
  );
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

function flushPendingSaveIfSameIdentity(
  pendingSave: React.MutableRefObject<PendingPageSave | null>,
  authIdentityKeyRef: React.MutableRefObject<string>,
  client: OrrenRestClient
): void {
  if (!pendingSave.current) return;
  const queued = pendingSave.current;
  clearTimeout(queued.timer);
  pendingSave.current = null;
  if (isClientAuthInvalidated(client)) return;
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
  client: OrrenRestClient;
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
    mode,
    refreshSignal,
    loadArtifact,
    onSummaryChange,
  } = params;
  const [imageObjectUrl, setImageObjectUrl] = useState<string | null>(null);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const imageReqSeqRef = useRef(0);

  useEffect(() => {
    if (!artifact || !onSummaryChange) return;
    const { _id, title, revision, type } = artifact;
    onSummaryChange({ _id, title, revision, type });
  }, [artifact, onSummaryChange]);

  useEffect(() => {
    if (refreshSignal > 0) void loadArtifact({ silent: true });
  }, [loadArtifact, refreshSignal]);

  useEffect(() => {
    const capturedAuthKey = authIdentityKey;
    const controller = new AbortController();
    void client
      .subscribeArtifactStream(
        artifactId,
        (evt) => {
          if (authIdentityKeyRef.current !== capturedAuthKey) return;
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
  }, [artifactId, authIdentityKey, client, loadArtifact]);

  useEffect(() => {
    if (!artifact || artifact.deletedAt) return;
    const capturedAuthKey = authIdentityKey;
    const presenceMode =
      mode === "review"
        ? "reviewing"
        : artifact.effectiveRole === "owner" ||
            artifact.effectiveRole === "editor"
          ? "editing"
          : "viewing";
    const sendHeartbeat = () => {
      if (authIdentityKeyRef.current !== capturedAuthKey) return;
      void client.heartbeatArtifactPresence(artifact._id, presenceMode);
    };
    sendHeartbeat();
    const timer = setInterval(sendHeartbeat, 12_000);
    return () => clearInterval(timer);
  }, [artifact, authIdentityKey, client, mode]);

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
    void client
      .downloadArtifactImageBlob(artifact._id)
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        if (
          cancelled ||
          imageReqSeqRef.current !== reqSeq ||
          authIdentityKeyRef.current !== capturedAuthKey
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
  }, [artifact, authIdentityKey, client]);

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

function useArtifactPageSave(params: {
  artifact: OrrenArtifactDetail | null;
  authIdentityKey: string;
  authIdentityKeyRef: React.MutableRefObject<string>;
  canEdit: boolean;
  client: OrrenRestClient;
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
}) {
  const {
    artifact,
    authIdentityKey,
    authIdentityKeyRef,
    canEdit,
    client,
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
      if (!targetId) return;
      if (
        isClientAuthInvalidated(client) ||
        authIdentityKeyRef.current !== expectedAuthKey ||
        !isMatchingClientAuthIdentity(client, expectedAuthKey)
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
        !isClientAuthInvalidated(client) &&
        authIdentityKeyRef.current === expectedAuthKey &&
        isMatchingClientAuthIdentity(client, expectedAuthKey);
      const isCurrentTarget = () =>
        activeArtifactIdRef.current === targetId && isCurrentIdentity();
      if (isCurrentTarget()) setSaveState("saving");
      try {
        const res = await client.editArtifactPage(targetId, {
          baseRevision: targetBaseRev,
          content: nextMarkdown,
          summary: options?.summary,
          forceOverwrite: options?.forceOverwrite,
        });
        if (!isCurrentIdentity()) {
          return;
        }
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
      } catch {
        if (isCurrentTarget()) setSaveState("error");
      }
    },
    [
      activeArtifactIdRef,
      artifact,
      authIdentityKeyRef,
      canEdit,
      client,
      dirtyRef,
      latestBaseRevRef,
      latestDraftRef,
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
          isClientAuthInvalidated(client) ||
          authIdentityKeyRef.current !== capturedAuthKey ||
          !isMatchingClientAuthIdentity(client, capturedAuthKey)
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
      flushPendingSaveIfSameIdentity(pendingSave, authIdentityKeyRef, client);
    };
  }, [authIdentityKeyRef, client, pendingSave]);

  return { commitPageSave, handleMarkdownChange };
}

async function persistArtifactTitleChange(params: {
  artifact: OrrenArtifactDetail | null;
  canEdit: boolean;
  isOwner: boolean;
  titleDraft: string;
  client: OrrenRestClient;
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
    authIdentityKeyRef,
    artifactEpochRef,
    latestBaseRevRef,
    setTitleDraft,
    loadArtifact,
    onArtifactChanged,
  } = params;
  if (!artifact || !canEdit) return;
  const trimmed = titleDraft.trim();
  if (!trimmed || trimmed === artifact.title) {
    setTitleDraft(artifact.title);
    return;
  }
  const capturedAuthKey = authIdentityKeyRef.current;
  const epoch = artifactEpochRef.current;
  try {
    if (isOwner) {
      await client.updateArtifactMeta(artifact._id, { title: trimmed });
    } else if (artifact.type === "page") {
      await client.editArtifactPage(artifact._id, {
        baseRevision: latestBaseRevRef.current,
        title: trimmed,
      });
    }
    if (
      authIdentityKeyRef.current !== capturedAuthKey ||
      artifactEpochRef.current !== epoch
    ) {
      return;
    }
    await loadArtifact({ silent: true });
    onArtifactChanged?.();
  } catch {
    if (
      authIdentityKeyRef.current === capturedAuthKey &&
      artifactEpochRef.current === epoch
    ) {
      setTitleDraft(artifact.title);
    }
  }
}

export function useArtifactPanelDocument(params: {
  artifactId: string;
  authIdentityKey: string;
  client: OrrenRestClient;
  onArtifactChanged?: () => void;
}) {
  const { artifactId, authIdentityKey, client, onArtifactChanged } = params;
  const [artifact, setArtifact] = useState<OrrenArtifactDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState("");
  const [markdownDraft, setMarkdownDraft] = useState("");
  const [baseRevision, setBaseRevision] = useState(1);
  const [saveState, setSaveState] = useState<ArtifactSaveState>("idle");
  const [conflictData, setConflictData] =
    useState<OrrenArtifactEditResult | null>(null);

  const dirtyRef = useRef(false);
  const artifactEpochRef = useRef(0);
  const activeArtifactIdRef = useRef(artifactId);
  activeArtifactIdRef.current = artifactId;
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const prevAuthIdentityKeyRef = useRef(authIdentityKey);
  recordArtifactClientAuthIdentity(client, authIdentityKey);
  const pendingSave = useRef<PendingPageSave | null>(null);
  const latestDraftRef = useRef(markdownDraft);
  const latestBaseRevRef = useRef(baseRevision);

  useEffect(() => {
    latestDraftRef.current = markdownDraft;
  }, [markdownDraft]);

  useEffect(() => {
    latestBaseRevRef.current = baseRevision;
  }, [baseRevision]);

  const loadArtifact = useCallback(
    async (options?: { silent?: boolean; forceReplaceDraft?: boolean }) => {
      const epoch = artifactEpochRef.current;
      const requestedId = artifactId;
      const capturedAuthKey = authIdentityKey;
      if (!options?.silent) setLoading(true);
      setError(null);
      try {
        const res = await client.getArtifact(requestedId);
        if (
          artifactEpochRef.current !== epoch ||
          activeArtifactIdRef.current !== requestedId ||
          authIdentityKeyRef.current !== capturedAuthKey
        ) {
          return;
        }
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
        if (
          artifactEpochRef.current !== epoch ||
          activeArtifactIdRef.current !== requestedId ||
          authIdentityKeyRef.current !== capturedAuthKey
        ) {
          return;
        }
        setError(
          err instanceof Error ? err.message : "Failed to load artifact."
        );
      } finally {
        if (
          !options?.silent &&
          artifactEpochRef.current === epoch &&
          activeArtifactIdRef.current === requestedId &&
          authIdentityKeyRef.current === capturedAuthKey
        ) {
          setLoading(false);
        }
      }
    },
    [artifactId, authIdentityKey, client]
  );

  useEffect(() => {
    const identityChanged = prevAuthIdentityKeyRef.current !== authIdentityKey;
    prevAuthIdentityKeyRef.current = authIdentityKey;
    if (identityChanged) {
      // Discard any queued debounced save across identity changes; never flush into a new identity.
      if (pendingSave.current) {
        clearTimeout(pendingSave.current.timer);
        pendingSave.current = null;
      }
      setTitleDraft("");
      setMarkdownDraft("");
      latestDraftRef.current = "";
      setBaseRevision(1);
      latestBaseRevRef.current = 1;
      setError(null);
      setLoading(true);
    } else if (
      pendingSave.current &&
      pendingSave.current.artifactId !== artifactId
    ) {
      const prev = pendingSave.current;
      clearTimeout(prev.timer);
      pendingSave.current = null;
      if (
        !isClientAuthInvalidated(client) &&
        prev.authIdentityKey === authIdentityKeyRef.current &&
        isMatchingClientAuthIdentity(client, prev.authIdentityKey)
      ) {
        prev.flush();
      }
    }
    artifactEpochRef.current += 1;
    dirtyRef.current = false;
    setArtifact(null);
    setConflictData(null);
    setSaveState("idle");
    void loadArtifact({ forceReplaceDraft: true });
  }, [artifactId, authIdentityKey, client, loadArtifact]);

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
  client: OrrenRestClient;
  authIdentityKeyRef: React.MutableRefObject<string>;
  commentReqSeqRef: React.MutableRefObject<number>;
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
  const isStale = (authKey: string, reqSeq: number) =>
    p.authIdentityKeyRef.current !== authKey ||
    p.commentReqSeqRef.current !== reqSeq ||
    isClientAuthInvalidated(p.client);

  const reportIfFresh = (authKey: string, reqSeq: number, err: unknown, fallback: string) => {
    if (isStale(authKey, reqSeq) || isAbortError(err)) return;
    p.setError(err instanceof Error ? err.message : fallback);
  };

  const handleCreateComment = async () => {
    if (!p.artifact || !p.newCommentBody.trim() || isClientAuthInvalidated(p.client)) return;
    const authKey = p.authIdentityKeyRef.current;
    const reqSeq = p.commentReqSeqRef.current;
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
    }
  };

  const handleReplyComment = async (parentId: string) => {
    const body = (p.replyDrafts[parentId] || "").trim();
    if (!p.artifact || !body || isClientAuthInvalidated(p.client)) return;
    const authKey = p.authIdentityKeyRef.current;
    const reqSeq = p.commentReqSeqRef.current;
    try {
      await p.client.createArtifactComment(p.artifact._id, { parentCommentId: parentId, body });
      if (isStale(authKey, reqSeq)) return;
      p.setReplyDrafts((prev) => ({ ...prev, [parentId]: "" }));
      await p.loadArtifact({ silent: true });
    } catch {
      // ignore
    }
  };

  const handleToggleCommentStatus = async (
    commentId: string,
    status: "open" | "addressed" | "resolved"
  ) => {
    if (!p.artifact || isClientAuthInvalidated(p.client)) return;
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
    if (!p.artifact || isClientAuthInvalidated(p.client)) return;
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
    if (
      !p.artifact ||
      !p.onSendCommentsToAgent ||
      targets.length === 0 ||
      isClientAuthInvalidated(p.client)
    ) {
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
  client: OrrenRestClient;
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
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const commentReqSeqRef = useRef(0);

  useEffect(() => {
    commentReqSeqRef.current += 1;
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
    authIdentityKeyRef,
    commentReqSeqRef,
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
