"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { diffLines } from "diff";
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  Edit3,
  Eye,
  FileText,
  Folder,
  Globe,
  History,
  Image as ImageIcon,
  Link2,
  Loader2,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Send,
  Share2,
  Sparkles,
  Tag,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { centerReviewTarget, reviewThreads } from "../../lib/artifact-layout";
import { cn } from "../../lib/utils";
import { OrrenDocumentEditor } from "./orren-document-editor";
import type { OrrenRestClient } from "../../client/orren-client";
import type {
  OrrenArtifactComment,
  OrrenArtifactCommentAnchor,
  OrrenArtifactDetail,
  OrrenArtifactEditResult,
  OrrenArtifactFolder,
  OrrenArtifactOrgShareRole,
  OrrenArtifactPublicAccess,
  OrrenArtifactShareRole,
  OrrenArtifactVersion,
} from "../../types";

export interface OrrenArtifactPanelProps {
  artifactId: string;
  client: OrrenRestClient;
  folders?: OrrenArtifactFolder[];
  /** Base origin used for constructing copyable `/s/<token>` public share URLs (defaults to window.location.origin). */
  publicShareOrigin?: string;
  /** Invoked when the user clicks "Send to Agent" for 1 or more Review Mode comments. */
  onSendCommentsToAgent?: (payload: {
    artifact: OrrenArtifactDetail;
    comments: OrrenArtifactComment[];
    instruction?: string;
  }) => Promise<void> | void;
  /** Optional callback to open this artifact in Chat (e.g. from standalone /app/artifacts). */
  onOpenInChat?: (artifactId: string) => void;
  /** Called after deletion/trashing or metadata changes so parent collections refresh. */
  onArtifactChanged?: () => void;
  onClose?: () => void;
  /** Controls supplied by a host that can minimize or expand this panel. */
  windowControls?: React.ReactNode;
  onSummaryChange?: (summary: Pick<OrrenArtifactDetail, "_id" | "type" | "title" | "revision">) => void;
  /** External signal counter bumped when chat SSE receives `artifact_event`. */
  refreshSignal?: number;
  className?: string;
}

export function OrrenArtifactPanel({
  artifactId,
  client,
  folders = [],
  publicShareOrigin,
  onSendCommentsToAgent,
  onOpenInChat,
  onArtifactChanged,
  onClose,
  windowControls,
  onSummaryChange,
  refreshSignal = 0,
  className,
}: OrrenArtifactPanelProps) {
  const [artifact, setArtifact] = useState<OrrenArtifactDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<"edit" | "review">("edit");
  const [titleDraft, setTitleDraft] = useState("");
  const [markdownDraft, setMarkdownDraft] = useState("");
  const [baseRevision, setBaseRevision] = useState(1);
  const [saveState, setSaveState] = useState<
    "idle" | "saving" | "saved" | "merged" | "conflict" | "error"
  >("idle");
  const [conflictData, setConflictData] = useState<OrrenArtifactEditResult | null>(
    null
  );

  // Sub-panels
  const [showComments, setShowComments] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [showTags, setShowTags] = useState(false);

  // Review comments state
  const [activeCommentId, setActiveCommentId] = useState<string | null>(null);
  const [pendingAnchor, setPendingAnchor] =
    useState<OrrenArtifactCommentAnchor | null>(null);
  const [newCommentBody, setNewCommentBody] = useState("");
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [selectedCommentIds, setSelectedCommentIds] = useState<string[]>([]);
  const [batchInstruction, setBatchInstruction] = useState("");
  const [sendingToAgent, setSendingToAgent] = useState(false);
  const [commentFilter, setCommentFilter] = useState<"open" | "all">("open");
  const bodyRef = useRef<HTMLDivElement>(null);
  const [jump, setJump] = useState<{ id: string; direction?: number } | null>(null);

  // Version history state
  const [versions, setVersions] = useState<OrrenArtifactVersion[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [selectedVersionRev, setSelectedVersionRev] = useState<number | null>(
    null
  );

  // Share state
  const [shareEmail, setShareEmail] = useState("");
  const [shareRole, setShareRole] = useState<OrrenArtifactShareRole>("editor");
  const [shareBusy, setShareBusy] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Tags & move state
  const [tagInput, setTagInput] = useState("");

  // Authenticated image object URL
  const [imageObjectUrl, setImageObjectUrl] = useState<string | null>(null);

  const dirtyRef = useRef(false);
  useEffect(() => {
    if (!artifact || !onSummaryChange) return;
    const { _id, title, revision, type } = artifact;
    onSummaryChange({ _id, title, revision, type });
  }, [artifact, onSummaryChange]);
  const pendingSave = useRef<{ timer: ReturnType<typeof setTimeout>; flush: () => void } | null>(null);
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
        setError(err instanceof Error ? err.message : "Failed to load artifact.");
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
    setShowHistory(false);
    setShowShare(false);
    setPendingAnchor(null);
    setActiveCommentId(null);
    setJump(null);
    setSelectedCommentIds([]);
    void loadArtifact({ forceReplaceDraft: true });
  }, [artifactId, loadArtifact]);

  // Refresh when external chat SSE notifies of agent edits/replies
  useEffect(() => {
    if (refreshSignal > 0) {
      void loadArtifact({ silent: true });
    }
  }, [loadArtifact, refreshSignal]);

  // Live SSE stream for parallel human + agent co-authoring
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

  // Presence heartbeat every 12 seconds
  useEffect(() => {
    if (!artifact || artifact.deletedAt) return;
    const presenceMode =
      mode === "review"
        ? "reviewing"
        : artifact.effectiveRole === "owner" || artifact.effectiveRole === "editor"
          ? "editing"
          : "viewing";
    void client.heartbeatArtifactPresence(artifact._id, presenceMode);
    const timer = setInterval(() => {
      void client.heartbeatArtifactPresence(artifact._id, presenceMode);
    }, 12_000);
    return () => clearInterval(timer);
  }, [artifact, client, mode]);

  // Fetch authenticated image blob for Image Artifacts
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

  const canEdit =
    artifact?.effectiveRole === "owner" || artifact?.effectiveRole === "editor";
  const canComment =
    canEdit || artifact?.effectiveRole === "commenter";
  const isOwner = artifact?.effectiveRole === "owner";

  const commitPageSave = useCallback(
    async (nextMarkdown: string, options?: { forceOverwrite?: boolean; summary?: string }) => {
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

  const { rootComments, visibleRootComments, repliesByParent, openComments, addressedComments } =
    useMemo(() => reviewThreads(artifact?.comments ?? [], commentFilter), [artifact?.comments, commentFilter]);

  function navigateComment(id: string, direction?: number) {
    setActiveCommentId(id);
    setShowComments(true);
    if (direction && artifact?.type === "page") setMode("review");
    setJump({ id, direction });
  }

  // Only explicit navigation scrolls. Incoming edits and presence refreshes
  // must never pull readers away from the passage they're reading.
  useEffect(() => {
    const body = bodyRef.current;
    if (!body || !jump) return;
    const card = body.querySelector<HTMLElement>(".orren-comment-card.is-active");
    if (!card || card.dataset.thread !== jump.id) return;
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
    centerReviewTarget(card.closest(".orren-comments-list"), card, behavior);
    if (jump.direction) {
      const mark = body.querySelector<HTMLElement>(".orren-review-mark-active");
      centerReviewTarget(body.querySelector(".orren-artifact-main-col"), mark, behavior);
      card.querySelector<HTMLButtonElement>('[data-step="' + jump.direction + '"]')?.focus({ preventScroll: true });
    }
  }, [jump]);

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

  // Load version history when opened
  useEffect(() => {
    if (!showHistory || !artifact || artifact.type !== "page") return;
    setLoadingVersions(true);
    void client
      .listArtifactVersions(artifact._id)
      .then((res) => {
        setVersions(res.versions);
        if (res.versions.length > 0 && selectedVersionRev === null) {
          setSelectedVersionRev(res.versions[0].revision);
        }
      })
      .finally(() => setLoadingVersions(false));
  }, [artifact, client, selectedVersionRev, showHistory]);

  const selectedVersion = useMemo(
    () => versions.find((v) => v.revision === selectedVersionRev) ?? null,
    [selectedVersionRev, versions]
  );

  const versionDiff = useMemo(() => {
    if (!selectedVersion || !artifact) return [];
    return diffLines(selectedVersion.markdown, artifact.markdown ?? "");
  }, [artifact, selectedVersion]);

  const handleRestoreVersion = async (rev: number) => {
    if (!artifact) return;
    await client.restoreArtifactVersion(artifact._id, rev);
    await loadArtifact({ forceReplaceDraft: true });
    setShowHistory(false);
    onArtifactChanged?.();
  };

  // Sharing handlers
  const handleAddShare = async () => {
    if (!artifact || !shareEmail.trim()) return;
    setShareBusy(true);
    setShareError(null);
    try {
      await client.upsertArtifactShare(artifact._id, {
        granteeEmail: shareEmail.trim(),
        role: shareRole,
      });
      setShareEmail("");
      await loadArtifact({ silent: true });
    } catch (err) {
      setShareError(err instanceof Error ? err.message : "Failed to share.");
    } finally {
      setShareBusy(false);
    }
  };

  const handleRemoveShare = async (granteeUserId: string) => {
    if (!artifact) return;
    setShareBusy(true);
    try {
      await client.removeArtifactShare(artifact._id, granteeUserId);
      await loadArtifact({ silent: true });
    } finally {
      setShareBusy(false);
    }
  };

  const handleOrgShareChange = async (role: OrrenArtifactOrgShareRole) => {
    if (!artifact) return;
    setShareBusy(true);
    try {
      await client.setArtifactOrgShareRole(artifact._id, role);
      await loadArtifact({ silent: true });
    } finally {
      setShareBusy(false);
    }
  };

  const handlePublicAccessChange = async (
    access: OrrenArtifactPublicAccess,
    rotateToken = false
  ) => {
    if (!artifact) return;
    setShareBusy(true);
    setShareError(null);
    try {
      await client.setArtifactPublicLink(artifact._id, {
        publicAccess: access,
        rotateToken,
      });
      await loadArtifact({ silent: true });
    } catch (err) {
      setShareError(
        err instanceof Error ? err.message : "Failed to update public link."
      );
    } finally {
      setShareBusy(false);
    }
  };

  const publicLinkUrl = useMemo(() => {
    if (!artifact?.publicShareToken) return "";
    const origin =
      publicShareOrigin ||
      (typeof window !== "undefined" ? window.location.origin : "");
    return `${origin}/s/${artifact.publicShareToken}`;
  }, [artifact?.publicShareToken, publicShareOrigin]);

  const handleAddTag = async () => {
    if (!artifact || !tagInput.trim() || !isOwner) return;
    await client.updateArtifactMeta(artifact._id, {
      addTags: [tagInput.trim()],
    });
    setTagInput("");
    await loadArtifact({ silent: true });
    onArtifactChanged?.();
  };

  const handleRemoveTag = async (tag: string) => {
    if (!artifact || !isOwner) return;
    await client.updateArtifactMeta(artifact._id, { removeTags: [tag] });
    await loadArtifact({ silent: true });
    onArtifactChanged?.();
  };

  const handleMoveFolder = async (folderId: string) => {
    if (!artifact || !isOwner) return;
    await client.updateArtifactMeta(artifact._id, {
      folderId: folderId || null,
    });
    await loadArtifact({ silent: true });
    onArtifactChanged?.();
  };

  const handleTrash = async () => {
    if (!artifact || !isOwner) return;
    await client.trashArtifact(artifact._id);
    onArtifactChanged?.();
    onClose?.();
  };

  const agentEditingNow = useMemo(
    () =>
      (artifact?.presence ?? []).find(
        (p) => p.actorKind === "agent" && p.mode === "editing"
      ) ?? null,
    [artifact?.presence]
  );

  if (loading && !artifact) {
    return (
      <div className={cn("orren-artifact-panel orren-artifact-panel-loading", className)}>
        <Loader2 size={20} className="orren-spin" />
        <span>Loading artifact…</span>
        {onClose && <button type="button" className="orren-subtle-btn" onClick={onClose}>Close</button>}
      </div>
    );
  }

  if (error || !artifact) {
    return (
      <div className={cn("orren-artifact-panel orren-artifact-panel-error", className)}>
        <AlertTriangle size={18} />
        <p>{error || "Artifact not found."}</p>
        {onClose && (
          <button type="button" className="orren-subtle-btn" onClick={onClose}>
            Close
          </button>
        )}
      </div>
    );
  }

  const batchTargets =
    selectedCommentIds.length > 0
      ? openComments.filter((c) => selectedCommentIds.includes(c._id))
      : openComments;

  return (
    <div className={cn("orren-artifact-panel", className)}>
      {/* Top Header */}
      <div className="orren-artifact-panel-header">
        <div className="orren-artifact-panel-title-row">
          <div className="orren-artifact-panel-type-icon">
            {artifact.type === "image" ? (
              <ImageIcon size={15} />
            ) : (
              <FileText size={15} />
            )}
          </div>
          {canEdit ? (
            <input
              type="text"
              className="orren-artifact-title-input"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => void handleTitleBlur()}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              }}
              aria-label="Artifact title"
            />
          ) : (
            <h2 className="orren-artifact-title-static">{artifact.title}</h2>
          )}
          <span className="orren-artifact-rev-badge">v{artifact.revision}</span>
          {saveState === "saving" && (
            <span className="orren-artifact-save-pill">Saving…</span>
          )}
          {saveState === "merged" && (
            <span className="orren-artifact-save-pill is-merged">
              Merged edit
            </span>
          )}
          {saveState === "saved" && (
            <span className="orren-artifact-save-pill is-saved">Saved</span>
          )}
        </div>

        <div className="orren-artifact-panel-controls">
          {/* Edit / Review switch for Pages */}
          {artifact.type === "page" && (
            <div className="orren-artifact-mode-switch" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={mode === "edit"}
                className={cn(
                  "orren-artifact-mode-btn",
                  mode === "edit" && "is-active"
                )}
                onClick={() => setMode("edit")}
              >
                {canEdit ? <Edit3 size={12} /> : <Eye size={12} />}
                <span>{canEdit ? "Edit" : "Read"}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "review"}
                className={cn(
                  "orren-artifact-mode-btn",
                  mode === "review" && "is-active"
                )}
                onClick={() => {
                  setMode("review");
                  setShowComments(true);
                }}
              >
                <MessageSquare size={12} />
                <span>Review</span>
                {openComments.length + addressedComments.length > 0 && (
                  <span className="orren-artifact-count-badge">
                    {openComments.length + addressedComments.length}
                  </span>
                )}
              </button>
            </div>
          )}

          {/* Presence avatars */}
          {artifact.presence.length > 0 && (
            <div className="orren-artifact-presence" title="Active collaborators">
              {agentEditingNow && (
                <span className="orren-artifact-agent-live">
                  <Bot size={12} />
                  <span>{agentEditingNow.actorName} editing</span>
                </span>
              )}
              {artifact.presence.slice(0, 4).map((p) => (
                <span
                  key={p.actorKey}
                  className={cn(
                    "orren-artifact-presence-chip",
                    p.actorKind === "agent" && "is-agent"
                  )}
                  title={`${p.actorName} (${p.mode})`}
                >
                  {p.actorKind === "agent" ? (
                    <Bot size={11} />
                  ) : (
                    p.actorName.slice(0, 2).toUpperCase()
                  )}
                </span>
              ))}
            </div>
          )}

          {onOpenInChat && (
            <button
              type="button"
              className="orren-subtle-btn"
              onClick={() => onOpenInChat(artifact._id)}
              title="Open alongside your Agent in Chat"
            >
              <Sparkles size={13} />
              <span>Chat</span>
            </button>
          )}

          <button
            type="button"
            className={cn("orren-icon-btn", showComments && "is-active")}
            onClick={() => {
              setShowComments((v) => !v);
              setShowHistory(false);
              setShowShare(false);
            }}
            title="Review comments"
          >
            <MessageSquare size={14} />
          </button>

          {artifact.type === "page" && (
            <button
              type="button"
              className={cn("orren-icon-btn", showHistory && "is-active")}
              onClick={() => {
                setShowHistory((v) => !v);
                setShowComments(false);
                setShowShare(false);
              }}
              title="Version history"
            >
              <History size={14} />
            </button>
          )}

          {isOwner && (
            <button
              type="button"
              className={cn("orren-icon-btn", showShare && "is-active")}
              onClick={() => {
                setShowShare((v) => !v);
                setShowHistory(false);
                setShowComments(false);
              }}
              title="Share artifact"
            >
              <Share2 size={14} />
            </button>
          )}

          <button
            type="button"
            className={cn("orren-icon-btn", showTags && "is-active")}
            onClick={() => setShowTags((v) => !v)}
            title="Tags & folder"
          >
            <Tag size={14} />
          </button>

          {(windowControls || onClose) && (
            <div className="orren-artifact-window-controls">
              {windowControls}
              {onClose && (
                <button
                  type="button"
                  className="orren-icon-btn"
                  onClick={onClose}
                  aria-label="Close artifact panel"
                  title="Close artifact panel"
                >
                  <X size={15} />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Sub-bar: Path, Tags & Folder Organize */}
      {showTags && (
        <div className="orren-artifact-meta-bar">
          <div className="orren-artifact-meta-row">
            <Folder size={13} />
            {isOwner ? (
              <select
                className="orren-artifact-select"
                value={artifact.folderId ?? ""}
                onChange={(e) => void handleMoveFolder(e.target.value)}
                aria-label="Move to folder"
              >
                <option value="">/ (Root)</option>
                {folders.map((f) => (
                  <option key={f._id} value={f._id}>
                    {f.path}
                  </option>
                ))}
              </select>
            ) : (
              <span className="orren-artifact-path-text">{artifact.path}</span>
            )}
            {isOwner && (
              <button
                type="button"
                className="orren-subtle-btn orren-danger-text"
                onClick={() => void handleTrash()}
                title="Move to Trash"
              >
                <Trash2 size={12} />
                <span>Trash</span>
              </button>
            )}
          </div>
          <div className="orren-artifact-tags-row">
            {artifact.tags.map((t) => (
              <span key={t} className="orren-artifact-tag">
                #{t}
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => void handleRemoveTag(t)}
                    aria-label={`Remove tag ${t}`}
                  >
                    <X size={10} />
                  </button>
                )}
              </span>
            ))}
            {isOwner && (
              <form
                className="orren-artifact-tag-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleAddTag();
                }}
              >
                <input
                  type="text"
                  placeholder="Add tag…"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                />
              </form>
            )}
          </div>
        </div>
      )}

      {/* Conflict Resolver Banner */}
      {conflictData && (
        <div className="orren-artifact-conflict-banner" role="alert">
          <AlertTriangle size={15} />
          <div className="orren-artifact-conflict-copy">
            <strong>Concurrent edit conflict</strong> — another collaborator or
            agent edited the same lines (now at v{conflictData.currentRevision}).
          </div>
          <div className="orren-artifact-conflict-actions">
            <button
              type="button"
              className="orren-subtle-btn"
              onClick={() => void loadArtifact({ forceReplaceDraft: true })}
            >
              <RefreshCw size={12} />
              <span>Reload Latest</span>
            </button>
            <button
              type="button"
              className="orren-primary-btn"
              onClick={() =>
                void commitPageSave(latestDraftRef.current, {
                  forceOverwrite: true,
                })
              }
            >
              Keep Mine
            </button>
          </div>
        </div>
      )}

      {/* Share Popover Drawer */}
      {showShare && isOwner && (
        <div className="orren-artifact-subpanel">
          <div className="orren-artifact-subpanel-head">
            <span>
              <Share2 size={13} /> Share “{artifact.title}”
            </span>
            <button
              type="button"
              className="orren-icon-btn"
              onClick={() => setShowShare(false)}
            >
              <X size={13} />
            </button>
          </div>

          {shareError && (
            <div className="orren-artifact-inline-err">{shareError}</div>
          )}

          {/* Org members */}
          <div className="orren-share-section">
            <label className="orren-share-label">
              <Users size={12} /> Organization access
            </label>
            <select
              className="orren-artifact-select"
              value={artifact.orgShareRole}
              disabled={shareBusy}
              onChange={(e) =>
                void handleOrgShareChange(
                  e.target.value as OrrenArtifactOrgShareRole
                )
              }
            >
              <option value="none">Private (Only invited people)</option>
              <option value="viewer">Anyone in org can view</option>
              <option value="commenter">Anyone in org can comment</option>
              <option value="editor">Anyone in org can edit (with agents)</option>
            </select>
          </div>

          {/* Invite specific collaborator */}
          <div className="orren-share-section">
            <label className="orren-share-label">Invite org member</label>
            <div className="orren-share-invite-row">
              <input
                type="email"
                placeholder="colleague@company.com"
                value={shareEmail}
                onChange={(e) => setShareEmail(e.target.value)}
              />
              <select
                className="orren-artifact-select"
                value={shareRole}
                onChange={(e) =>
                  setShareRole(e.target.value as OrrenArtifactShareRole)
                }
              >
                <option value="viewer">Viewer</option>
                <option value="commenter">Commenter</option>
                <option value="editor">Editor</option>
              </select>
              <button
                type="button"
                className="orren-primary-btn"
                disabled={shareBusy || !shareEmail.trim()}
                onClick={() => void handleAddShare()}
              >
                Invite
              </button>
            </div>

            {artifact.shares.length > 0 && (
              <div className="orren-share-list">
                {artifact.shares.map((s) => (
                  <div key={s._id} className="orren-share-item">
                    <div>
                      <div className="orren-share-name">
                        {s.granteeName || s.granteeEmail || s.granteeUserId}
                      </div>
                      {s.granteeEmail && (
                        <div className="orren-share-email">{s.granteeEmail}</div>
                      )}
                    </div>
                    <div className="orren-share-item-right">
                      <span className="orren-share-role-pill">{s.role}</span>
                      <button
                        type="button"
                        className="orren-icon-btn"
                        onClick={() => void handleRemoveShare(s.granteeUserId)}
                        title="Revoke access"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Public Link */}
          <div className="orren-share-section">
            <label className="orren-share-label">
              <Globe size={12} /> Public link (no login required)
            </label>
            <select
              className="orren-artifact-select"
              value={artifact.publicAccess}
              disabled={shareBusy}
              onChange={(e) =>
                void handlePublicAccessChange(
                  e.target.value as OrrenArtifactPublicAccess
                )
              }
            >
              <option value="off">Off (Private)</option>
              <option value="view">Anyone with link can view</option>
              <option value="comment">Anyone with link can comment</option>
              <option value="edit">Anyone with link can edit</option>
            </select>

            {artifact.publicAccess !== "off" && publicLinkUrl && (
              <div className="orren-public-link-row">
                <input type="text" readOnly value={publicLinkUrl} />
                <button
                  type="button"
                  className="orren-subtle-btn"
                  onClick={() => {
                    void navigator.clipboard?.writeText(publicLinkUrl);
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 1800);
                  }}
                >
                  {copiedLink ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copiedLink ? "Copied" : "Copy"}</span>
                </button>
                <button
                  type="button"
                  className="orren-icon-btn"
                  title="Rotate link token (invalidates old link)"
                  onClick={() =>
                    void handlePublicAccessChange(artifact.publicAccess, true)
                  }
                >
                  <Link2 size={13} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Version History Sub-Panel */}
      {showHistory && artifact.type === "page" && (
        <div className="orren-artifact-subpanel orren-artifact-history-panel">
          <div className="orren-artifact-subpanel-head">
            <span>
              <Clock size={13} /> Version History
            </span>
            <button
              type="button"
              className="orren-icon-btn"
              onClick={() => setShowHistory(false)}
            >
              <X size={13} />
            </button>
          </div>
          {loadingVersions ? (
            <div className="orren-artifact-empty">Loading history…</div>
          ) : (
            <div className="orren-history-split">
              <div className="orren-history-list">
                {versions.map((ver) => (
                  <button
                    key={ver._id}
                    type="button"
                    className={cn(
                      "orren-history-item",
                      selectedVersionRev === ver.revision && "is-active"
                    )}
                    onClick={() => setSelectedVersionRev(ver.revision)}
                  >
                    <div className="orren-history-item-top">
                      <strong>v{ver.revision}</strong>
                      <span>{ver.authorName}</span>
                    </div>
                    {ver.summary && (
                      <div className="orren-history-summary">{ver.summary}</div>
                    )}
                    <div className="orren-history-date">
                      {new Date(ver.createdAt).toLocaleString()}
                    </div>
                  </button>
                ))}
              </div>
              {selectedVersion && (
                <div className="orren-history-diff">
                  <div className="orren-history-diff-head">
                    <span>
                      Diff v{selectedVersion.revision} → current v{artifact.revision}
                    </span>
                    {canEdit && selectedVersion.revision !== artifact.revision && (
                      <button
                        type="button"
                        className="orren-subtle-btn"
                        onClick={() =>
                          void handleRestoreVersion(selectedVersion.revision)
                        }
                      >
                        <RotateCcw size={12} />
                        <span>Restore v{selectedVersion.revision}</span>
                      </button>
                    )}
                  </div>
                  <pre className="orren-diff-pre">
                    {versionDiff.map((part, idx) => (
                      <span
                        key={idx}
                        className={cn(
                          part.added && "orren-diff-add",
                          part.removed && "orren-diff-del"
                        )}
                      >
                        {part.value}
                      </span>
                    ))}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Main Content + Optional Review Comments Column */}
      <div className="orren-artifact-panel-body" ref={bodyRef}>
        <div className="orren-artifact-main-col">
          {artifact.type === "page" ? (
            <OrrenDocumentEditor
              markdown={markdownDraft}
              revision={baseRevision}
              mode={mode}
              canEdit={canEdit}
              canComment={canComment}
              comments={artifact.comments}
              activeCommentId={activeCommentId}
              onChange={handleMarkdownChange}
              onSelectComment={(cid) => navigateComment(cid)}
              onRequestAddComment={(anchor) => {
                setPendingAnchor(anchor);
                setShowComments(true);
              }}
            />
          ) : (
            <div className="orren-artifact-image-view">
              {imageObjectUrl ? (
                <img
                  src={imageObjectUrl}
                  alt={artifact.title}
                  className="orren-artifact-image-full"
                />
              ) : (
                <div className="orren-artifact-empty">Loading image…</div>
              )}
              <div className="orren-artifact-image-meta">
                {artifact.imagePrompt && (
                  <p className="orren-artifact-image-prompt">
                    {artifact.imagePrompt}
                  </p>
                )}
                <div className="orren-artifact-image-specs">
                  {artifact.width && artifact.height && (
                    <span>
                      {artifact.width}×{artifact.height}
                    </span>
                  )}
                  {artifact.imageModel && <span>{artifact.imageModel}</span>}
                  {imageObjectUrl && (
                    <a
                      href={imageObjectUrl}
                      download={`${artifact.title}.png`}
                      className="orren-subtle-btn"
                    >
                      <Download size={12} />
                      <span>Download</span>
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Review Comments Sidebar */}
        {showComments && (
          <aside className="orren-artifact-comments-col">
            <div className="orren-comments-header">
              <div className="orren-comments-tabs">
                <button
                  type="button"
                  className={cn(commentFilter === "open" && "is-active")}
                  onClick={() => setCommentFilter("open")}
                >
                  Open ({openComments.length + addressedComments.length})
                </button>
                <button
                  type="button"
                  className={cn(commentFilter === "all" && "is-active")}
                  onClick={() => setCommentFilter("all")}
                >
                  All ({rootComments.length})
                </button>
              </div>
              {addressedComments.length > 0 && canComment && (
                <button
                  type="button"
                  className="orren-subtle-btn"
                  onClick={() => void handleAcceptAllAddressed()}
                  title="Resolve all comments addressed by the agent"
                >
                  <CheckCheck size={12} />
                  <span>Accept all ({addressedComments.length})</span>
                </button>
              )}
            </div>

            {/* New comment composer */}
            {canComment && (
              <div className="orren-comment-composer">
                {pendingAnchor && (
                  <div className="orren-comment-quote-preview">
                    <span>“{pendingAnchor.quotedText.slice(0, 120)}”</span>
                    <button
                      type="button"
                      onClick={() => setPendingAnchor(null)}
                      aria-label="Clear quote"
                    >
                      <X size={11} />
                    </button>
                  </div>
                )}
                <textarea
                  rows={2}
                  placeholder={
                    pendingAnchor
                      ? "Leave review feedback on this selection…"
                      : "Add a review comment (or select text in Review mode)…"
                  }
                  value={newCommentBody}
                  onChange={(e) => setNewCommentBody(e.target.value)}
                />
                <div className="orren-comment-composer-actions">
                  <button
                    type="button"
                    className="orren-primary-btn"
                    disabled={!newCommentBody.trim()}
                    onClick={() => void handleCreateComment()}
                  >
                    Comment
                  </button>
                </div>
              </div>
            )}

            {/* Threads */}
            <div className="orren-comments-list">
              {visibleRootComments.length === 0 ? (
                <div className="orren-artifact-empty">
                  Select text in Review mode to leave inline feedback for your
                  agent or teammates.
                </div>
              ) : (
                visibleRootComments.map((c, index) => {
                  const replies = repliesByParent.get(c._id) ?? [];
                  const checked = selectedCommentIds.includes(c._id);
                  return (
                    <div
                      key={c._id}
                      data-thread={c._id}
                      className={cn(
                        "orren-comment-card",
                        activeCommentId === c._id && "is-active",
                        `is-${c.status}`
                      )}
                      onClick={() => setActiveCommentId(c._id)}
                    >
                      <div className="orren-comment-card-top">
                        <div className="orren-comment-author">
                          {c.status === "open" && onSendCommentsToAgent && (
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                e.stopPropagation();
                                setSelectedCommentIds((prev) =>
                                  e.target.checked
                                    ? [...prev, c._id]
                                    : prev.filter((id) => id !== c._id)
                                );
                              }}
                              aria-label="Include in batch send to agent"
                            />
                          )}
                          <strong>{c.authorName}</strong>
                        </div>
                        <span className={cn("orren-comment-status", `is-${c.status}`)}>
                          {c.status}
                        </span>
                        {visibleRootComments.length > 1 && (
                          <div className="orren-comment-navigation" role="group"
                            aria-label={`Comment ${index + 1} of ${visibleRootComments.length}`}>
                            {[-1, 1].map((direction) => {
                              const target = visibleRootComments[index + direction];
                              const label = direction < 0 ? "Previous comment" : "Next comment";
                              return (
                                <button key={direction} type="button" className="orren-icon-btn"
                                  data-step={direction} aria-label={label} title={label}
                                  aria-disabled={!target}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    if (target) navigateComment(target._id, direction);
                                  }}>
                                  {direction < 0 ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {c.anchor?.quotedText && (
                        <blockquote className="orren-comment-anchor">
                          “{c.anchor.quotedText}”
                        </blockquote>
                      )}

                      <p className="orren-comment-body">{c.body}</p>

                      {replies.length > 0 && (
                        <div className="orren-comment-replies">
                          {replies.map((r) => (
                            <div key={r._id} className="orren-comment-reply">
                              <div className="orren-comment-reply-head">
                                {r.authorKind === "agent" && <Bot size={11} />}
                                <strong>{r.authorName}</strong>
                              </div>
                              <p>{r.body}</p>
                            </div>
                          ))}
                        </div>
                      )}

                      {canComment && (
                        <div className="orren-comment-actions">
                          {c.status === "open" && onSendCommentsToAgent && (
                            <button
                              type="button"
                              className="orren-subtle-btn"
                              disabled={sendingToAgent}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleSendCommentsToAgent([c]);
                              }}
                            >
                              <Send size={11} />
                              <span>Send to Agent</span>
                            </button>
                          )}
                          {c.status !== "resolved" ? (
                            <button
                              type="button"
                              className="orren-subtle-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleToggleCommentStatus(c._id, "resolved");
                              }}
                            >
                              <Check size={11} />
                              <span>Resolve</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="orren-subtle-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleToggleCommentStatus(c._id, "open");
                              }}
                            >
                              Reopen
                            </button>
                          )}
                        </div>
                      )}

                      {canComment && c.status !== "resolved" && (
                        <form
                          className="orren-comment-reply-form"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleReplyComment(c._id);
                          }}
                        >
                          <input
                            type="text"
                            placeholder="Reply…"
                            value={replyDrafts[c._id] || ""}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({
                                ...prev,
                                [c._id]: e.target.value,
                              }))
                            }
                          />
                        </form>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Batch "Send N comments to Agent" footer bar */}
            {onSendCommentsToAgent && openComments.length > 0 && (
              <div className="orren-comments-batch-bar">
                <input
                  type="text"
                  placeholder="Optional extra note for the agent…"
                  value={batchInstruction}
                  onChange={(e) => setBatchInstruction(e.target.value)}
                />
                <button
                  type="button"
                  className="orren-primary-btn"
                  disabled={sendingToAgent || batchTargets.length === 0}
                  onClick={() => void handleSendCommentsToAgent(batchTargets)}
                >
                  {sendingToAgent ? (
                    <Loader2 size={13} className="orren-spin" />
                  ) : (
                    <Send size={13} />
                  )}
                  <span>
                    Send {batchTargets.length} comment
                    {batchTargets.length === 1 ? "" : "s"} to Agent
                  </span>
                </button>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
