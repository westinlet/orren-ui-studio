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
        revokedUrl = URL.createObjectURL(blob);
        setImageObjectUrl(revokedUrl);
      })
      .catch(() => {});
    return () => {
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [artifact, client]);

  return { imageObjectUrl };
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
  const pendingSave = useRef<{
    timer: ReturnType<typeof setTimeout>;
    flush: () => void;
  } | null>(null);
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
      if (!options?.silent) setLoading(true);
      setError(null);
      try {
        const res = await client.getArtifact(artifactId);
        const doc = res.artifact;
        setArtifact(doc);
        if (!dirtyRef.current || options?.forceReplaceDraft) {
          setTitleDraft(doc.title);
          setMarkdownDraft(doc.markdown ?? "");
          setBaseRevision(doc.revision);
          dirtyRef.current = false;
          setConflictData(null);
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to load artifact."
        );
      } finally {
        if (!options?.silent) setLoading(false);
      }
    },
    [artifactId, client]
  );

  useEffect(() => {
    dirtyRef.current = false;
    setConflictData(null);
    setSaveState("idle");
    void loadArtifact({ forceReplaceDraft: true });
  }, [artifactId, loadArtifact]);

  const canEdit =
    artifact?.effectiveRole === "owner" || artifact?.effectiveRole === "editor";
  const canComment = canEdit || artifact?.effectiveRole === "commenter";
  const isOwner = artifact?.effectiveRole === "owner";

  const commitPageSave = useCallback(
    async (
      nextMarkdown: string,
      options?: { forceOverwrite?: boolean; summary?: string }
    ) => {
      if (!artifact || artifact.type !== "page" || !canEdit) return;
      setSaveState("saving");
      try {
        const res = await client.editArtifactPage(artifact._id, {
          baseRevision: latestBaseRevRef.current,
          content: nextMarkdown,
          summary: options?.summary,
          forceOverwrite: options?.forceOverwrite,
        });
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
          prev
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
        setSaveState("error");
      }
    },
    [artifact, canEdit, client, onArtifactChanged]
  );

  const handleMarkdownChange = useCallback(
    (nextMarkdown: string) => {
      setMarkdownDraft(nextMarkdown);
      latestDraftRef.current = nextMarkdown;
      dirtyRef.current = true;
      if (pendingSave.current) clearTimeout(pendingSave.current.timer);
      const flush = () => {
        pendingSave.current = null;
        void commitPageSave(nextMarkdown);
      };
      pendingSave.current = { timer: setTimeout(flush, 650), flush };
    },
    [commitPageSave]
  );

  useEffect(() => {
    return () => {
      // A quick close or switch must not cancel the last keystrokes.
      if (pendingSave.current) {
        clearTimeout(pendingSave.current.timer);
        pendingSave.current.flush();
      }
    };
  }, []);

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
