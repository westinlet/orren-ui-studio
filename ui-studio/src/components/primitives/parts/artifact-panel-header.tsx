"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Edit3,
  Eye,
  FileText,
  Folder,
  History,
  Image as ImageIcon,
  MessageSquare,
  RefreshCw,
  Share2,
  Sparkles,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { cn } from "../../../lib/utils";
import { useOptionalOrren } from "../../../context/orren-provider";
import type { OrrenRestClient } from "../../../client/orren-client";
import type {
  OrrenArtifactDetail,
  OrrenArtifactEditResult,
  OrrenArtifactFolder,
} from "../../../types";

export type ArtifactSaveState =
  | "idle"
  | "saving"
  | "saved"
  | "merged"
  | "conflict"
  | "error";

export interface ArtifactPanelHeaderProps {
  artifact: OrrenArtifactDetail;
  titleDraft: string;
  onTitleChange: (next: string) => void;
  onTitleBlur: () => void;
  canEdit: boolean;
  isOwner: boolean;
  saveState: ArtifactSaveState;
  mode: "edit" | "review";
  onSetMode: (mode: "edit" | "review") => void;
  openCommentBadgeCount: number;
  showComments: boolean;
  showHistory: boolean;
  showShare: boolean;
  showTags: boolean;
  onToggleComments: () => void;
  onToggleHistory: () => void;
  onToggleShare: () => void;
  onToggleTags: () => void;
  onOpenInChat?: (artifactId: string) => void;
  windowControls?: React.ReactNode;
  onClose?: () => void;
}

function ArtifactPresenceChips({
  presence,
}: {
  presence: OrrenArtifactDetail["presence"];
}) {
  if (presence.length === 0) return null;
  const agentEditingNow =
    presence.find((p) => p.actorKind === "agent" && p.mode === "editing") ??
    null;

  return (
    <div className="orren-artifact-presence" title="Active collaborators">
      {agentEditingNow && (
        <span className="orren-artifact-agent-live">
          <Bot size={12} />
          <span>{agentEditingNow.actorName} editing</span>
        </span>
      )}
      {presence.slice(0, 4).map((p) => (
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
  );
}

export function ArtifactPanelHeader({
  artifact,
  titleDraft,
  onTitleChange,
  onTitleBlur,
  canEdit,
  isOwner,
  saveState,
  mode,
  onSetMode,
  openCommentBadgeCount,
  showComments,
  showHistory,
  showShare,
  showTags,
  onToggleComments,
  onToggleHistory,
  onToggleShare,
  onToggleTags,
  onOpenInChat,
  windowControls,
  onClose,
}: ArtifactPanelHeaderProps) {
  return (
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
            onChange={(e) => onTitleChange(e.target.value)}
            onBlur={onTitleBlur}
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
          <span className="orren-artifact-save-pill is-merged">Merged edit</span>
        )}
        {saveState === "saved" && (
          <span className="orren-artifact-save-pill is-saved">Saved</span>
        )}
      </div>

      <div className="orren-artifact-panel-controls">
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
              onClick={() => onSetMode("edit")}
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
              onClick={() => onSetMode("review")}
            >
              <MessageSquare size={12} />
              <span>Review</span>
              {openCommentBadgeCount > 0 && (
                <span className="orren-artifact-count-badge">
                  {openCommentBadgeCount}
                </span>
              )}
            </button>
          </div>
        )}

        <ArtifactPresenceChips presence={artifact.presence} />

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
          onClick={onToggleComments}
          title="Review comments"
        >
          <MessageSquare size={14} />
        </button>

        {artifact.type === "page" && (
          <button
            type="button"
            className={cn("orren-icon-btn", showHistory && "is-active")}
            onClick={onToggleHistory}
            title="Version history"
          >
            <History size={14} />
          </button>
        )}

        {isOwner && (
          <button
            type="button"
            className={cn("orren-icon-btn", showShare && "is-active")}
            onClick={onToggleShare}
            title="Share artifact"
          >
            <Share2 size={14} />
          </button>
        )}

        <button
          type="button"
          className={cn("orren-icon-btn", showTags && "is-active")}
          onClick={onToggleTags}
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
  );
}

function isClientInvalidated(client: OrrenRestClient | null | undefined): boolean {
  return Boolean(
    client &&
      typeof client.isAuthInvalidated === "function" &&
      client.isAuthInvalidated()
  );
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

export interface ArtifactPanelMetaBarProps {
  artifact: OrrenArtifactDetail;
  client: OrrenRestClient;
  authIdentityKey?: string;
  folders: OrrenArtifactFolder[];
  isOwner: boolean;
  onRefresh: () => Promise<void>;
  onArtifactChanged?: () => void;
  onClose?: () => void;
}

export function ArtifactPanelMetaBar({
  artifact,
  client,
  authIdentityKey: propAuthIdentityKey,
  folders,
  isOwner,
  onRefresh,
  onArtifactChanged,
  onClose,
}: ArtifactPanelMetaBarProps) {
  const orrenCtx = useOptionalOrren();
  const authIdentityKey = propAuthIdentityKey ?? orrenCtx?.authIdentityKey ?? "";
  const mountedRef = useRef(true);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const clientRef = useRef(client);
  clientRef.current = client;
  const prevAuthIdentityKeyRef = useRef(authIdentityKey);
  const [tagInput, setTagInput] = useState("");

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (prevAuthIdentityKeyRef.current === authIdentityKey) return;
    prevAuthIdentityKeyRef.current = authIdentityKey;
    setTagInput("");
  }, [authIdentityKey]);

  const runOwnerMetaMutation = async (
    mutation: (capturedClient: OrrenRestClient) => Promise<void>,
    options?: {
      beforeRefresh?: () => void;
      skipRefresh?: boolean;
      closeAfter?: boolean;
    }
  ) => {
    if (!isOwner) return;
    const capturedClient = client;
    if (isClientInvalidated(capturedClient)) return;
    const expectedIdentity = authIdentityKeyRef.current;
    const isStale = () =>
      !mountedRef.current ||
      authIdentityKeyRef.current !== expectedIdentity ||
      clientRef.current !== capturedClient ||
      isClientInvalidated(capturedClient);
    try {
      await mutation(capturedClient);
      if (isStale()) return;
      options?.beforeRefresh?.();
      if (!options?.skipRefresh) {
        await onRefresh();
        if (isStale()) return;
      }
      onArtifactChanged?.();
      if (options?.closeAfter) onClose?.();
    } catch (err) {
      if (isStale() || isAbortError(err)) return;
    }
  };

  const handleAddTag = async () => {
    const tag = tagInput.trim();
    if (!tag || !isOwner) return;
    await runOwnerMetaMutation(
      async (capturedClient) => {
        await capturedClient.updateArtifactMeta(artifact._id, {
          addTags: [tag],
        });
      },
      { beforeRefresh: () => setTagInput("") }
    );
  };

  const handleRemoveTag = async (tag: string) => {
    await runOwnerMetaMutation(async (capturedClient) => {
      await capturedClient.updateArtifactMeta(artifact._id, { removeTags: [tag] });
    });
  };

  const handleMoveFolder = async (folderId: string) => {
    await runOwnerMetaMutation(async (capturedClient) => {
      await capturedClient.updateArtifactMeta(artifact._id, {
        folderId: folderId || null,
      });
    });
  };

  const handleTrash = async () => {
    await runOwnerMetaMutation(
      async (capturedClient) => {
        await capturedClient.trashArtifact(artifact._id);
      },
      { skipRefresh: true, closeAfter: true }
    );
  };

  return (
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
  );
}

export function ArtifactPanelConflictBanner({
  conflictData,
  onReloadLatest,
  onKeepMine,
}: {
  conflictData: OrrenArtifactEditResult;
  onReloadLatest: () => void;
  onKeepMine: () => void;
}) {
  return (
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
          onClick={onReloadLatest}
        >
          <RefreshCw size={12} />
          <span>Reload Latest</span>
        </button>
        <button
          type="button"
          className="orren-primary-btn"
          onClick={onKeepMine}
        >
          Keep Mine
        </button>
      </div>
    </div>
  );
}
