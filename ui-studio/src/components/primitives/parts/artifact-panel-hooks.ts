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

export function useArtifactPanelSyncEffects(params: {
  artifactId: string;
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
    artifact,
    client,
    mode,
    refreshSignal,
    loadArtifact,
    onSummaryChange,
  } = params;
  const [imageObjectUrl, setImageObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!artifact || !onSummaryChange) return;
    const { _id, title, revision, type } = artifact;
    onSummaryChange({ _id, title, revision, type });
  }, [artifact, onSummaryChange]);

  useEffect(() => {
    if (refreshSignal > 0) void loadArtifact({ silent: true });
  }, [loadArtifact, refreshSignal]);

  useEffect(() => {
    const controller = new AbortController();
    void client
      .subscribeArtifactStream(
        artifactId,
        (evt) => {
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
  }, [artifactId, client, loadArtifact]);

  useEffect(() => {
    if (!artifact || artifact.deletedAt) return;
    const presenceMode =
      mode === "review"
        ? "reviewing"
        : artifact.effectiveRole === "owner" ||
            artifact.effectiveRole === "editor"
          ? "editing"
          : "viewing";
    void client.heartbeatArtifactPresence(artifact._id, presenceMode);
    const timer = setInterval(() => {
      void client.heartbeatArtifactPresence(artifact._id, presenceMode);
    }, 12_000);
    return () => clearInterval(timer);
  }, [artifact, client, mode]);

  useEffect(() => {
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
    void client
      .downloadArtifactImageBlob(artifact._id)
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        if (cancelled) {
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
  }, [artifact, client]);

  return { imageObjectUrl };
}

interface PendingPageSave {
  artifactId: string;
  baseRevision: number;
  timer: ReturnType<typeof setTimeout>;
  flush: () => void;
}

function useArtifactPageSave(params: {
  artifact: OrrenArtifactDetail | null;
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
      }
    ) => {
      const targetId = options?.targetArtifactId ?? artifact?._id;
      const targetBaseRev =
        options?.targetBaseRevision ?? latestBaseRevRef.current;
      if (!targetId) return;
      if (
        !options?.targetArtifactId &&
        (!artifact || artifact.type !== "page" || !canEdit)
      ) {
        return;
      }
      const isCurrentTarget = () => activeArtifactIdRef.current === targetId;
      if (isCurrentTarget()) setSaveState("saving");
      try {
        const res = await client.editArtifactPage(targetId, {
          baseRevision: targetBaseRev,
          content: nextMarkdown,
          summary: options?.summary,
          forceOverwrite: options?.forceOverwrite,
        });
        if (!isCurrentTarget()) {
          onArtifactChanged?.();
          return;
        }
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
      } catch {
        if (isCurrentTarget()) setSaveState("error");
      }
    },
    [
      activeArtifactIdRef,
      artifact,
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
      setMarkdownDraft(nextMarkdown);
      latestDraftRef.current = nextMarkdown;
      dirtyRef.current = true;
      if (pendingSave.current) {
        clearTimeout(pendingSave.current.timer);
        if (pendingSave.current.artifactId !== targetArtifactId) {
          pendingSave.current.flush();
        }
      }
      const flush = () => {
        if (pendingSave.current?.artifactId === targetArtifactId) {
          pendingSave.current = null;
        }
        void commitPageSave(nextMarkdown, {
          targetArtifactId,
          targetBaseRevision,
        });
      };
      pendingSave.current = {
        artifactId: targetArtifactId,
        baseRevision: targetBaseRevision,
        timer: setTimeout(flush, 650),
        flush,
      };
    },
    [
      artifact,
      canEdit,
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
      // A quick close or switch must not cancel the last keystrokes.
      if (pendingSave.current) {
        const queued = pendingSave.current;
        clearTimeout(queued.timer);
        pendingSave.current = null;
        queued.flush();
      }
    };
  }, [pendingSave]);

  return { commitPageSave, handleMarkdownChange };
}

export function useArtifactPanelDocument(params: {
  artifactId: string;
  client: OrrenRestClient;
  onArtifactChanged?: () => void;
}) {
  const { artifactId, client, onArtifactChanged } = params;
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
      if (!options?.silent) setLoading(true);
      setError(null);
      try {
        const res = await client.getArtifact(requestedId);
        if (
          artifactEpochRef.current !== epoch ||
          activeArtifactIdRef.current !== requestedId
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
          activeArtifactIdRef.current !== requestedId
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
          activeArtifactIdRef.current === requestedId
        ) {
          setLoading(false);
        }
      }
    },
    [artifactId, client]
  );

  useEffect(() => {
    if (pendingSave.current && pendingSave.current.artifactId !== artifactId) {
      const prev = pendingSave.current;
      clearTimeout(prev.timer);
      pendingSave.current = null;
      prev.flush();
    }
    artifactEpochRef.current += 1;
    dirtyRef.current = false;
    setArtifact(null);
    setConflictData(null);
    setSaveState("idle");
    void loadArtifact({ forceReplaceDraft: true });
  }, [artifactId, loadArtifact]);

  const canEdit =
    artifact?.effectiveRole === "owner" || artifact?.effectiveRole === "editor";
  const canComment = canEdit || artifact?.effectiveRole === "commenter";
  const isOwner = artifact?.effectiveRole === "owner";

  const { commitPageSave, handleMarkdownChange } = useArtifactPageSave({
    artifact,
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

  const handleTitleBlur = async () => {
    if (!artifact || !canEdit) return;
    const trimmed = titleDraft.trim();
    if (!trimmed || trimmed === artifact.title) {
      setTitleDraft(artifact.title);
      return;
    }
    try {
      if (isOwner) {
        await client.updateArtifactMeta(artifact._id, { title: trimmed });
      } else if (artifact.type === "page") {
        await client.editArtifactPage(artifact._id, {
          baseRevision: latestBaseRevRef.current,
          title: trimmed,
        });
      }
      await loadArtifact({ silent: true });
      onArtifactChanged?.();
    } catch {
      setTitleDraft(artifact.title);
    }
  };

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

export function useArtifactPanelComments(params: {
  artifactId: string;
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

  useEffect(() => {
    setPendingAnchor(null);
    setActiveCommentId(null);
    setJump(null);
    setSelectedCommentIds([]);
  }, [artifactId]);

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

  const handleCreateComment = async () => {
    if (!artifact || !newCommentBody.trim()) return;
    try {
      const res = await client.createArtifactComment(artifact._id, {
        body: newCommentBody.trim(),
        anchor: pendingAnchor ?? undefined,
      });
      setNewCommentBody("");
      setPendingAnchor(null);
      setActiveCommentId(res.comment._id);
      setSelectedCommentIds((prev) =>
        prev.includes(res.comment._id) ? prev : [...prev, res.comment._id]
      );
      await loadArtifact({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to post comment.");
    }
  };

  const handleReplyComment = async (parentId: string) => {
    const body = (replyDrafts[parentId] || "").trim();
    if (!artifact || !body) return;
    try {
      await client.createArtifactComment(artifact._id, {
        parentCommentId: parentId,
        body,
      });
      setReplyDrafts((prev) => ({ ...prev, [parentId]: "" }));
      await loadArtifact({ silent: true });
    } catch {
      // ignore
    }
  };

  const handleToggleCommentStatus = async (
    commentId: string,
    status: "open" | "addressed" | "resolved"
  ) => {
    if (!artifact) return;
    await client.updateArtifactCommentStatus(artifact._id, commentId, status);
    setSelectedCommentIds((prev) => prev.filter((id) => id !== commentId));
    await loadArtifact({ silent: true });
  };

  const handleAcceptAllAddressed = async () => {
    if (!artifact) return;
    await client.acceptAllAddressedArtifactComments(artifact._id);
    await loadArtifact({ silent: true });
  };

  const handleSendCommentsToAgent = async (targets: OrrenArtifactComment[]) => {
    if (!artifact || !onSendCommentsToAgent || targets.length === 0) return;
    setSendingToAgent(true);
    try {
      await onSendCommentsToAgent({
        artifact,
        comments: targets,
        instruction: batchInstruction.trim() || undefined,
      });
      setBatchInstruction("");
      setSelectedCommentIds([]);
    } finally {
      setSendingToAgent(false);
    }
  };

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
    handleCreateComment,
    handleReplyComment,
    handleToggleCommentStatus,
    handleAcceptAllAddressed,
    handleSendCommentsToAgent,
  };
}
