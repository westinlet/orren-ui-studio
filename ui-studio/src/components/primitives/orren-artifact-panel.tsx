"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { cn } from "../../lib/utils";
import { useOptionalOrren } from "../../context/orren-provider";
import { OrrenDocumentEditor } from "./orren-document-editor";
import type { OrrenRestClient } from "../../client/orren-client";
import type {
  OrrenArtifactComment,
  OrrenArtifactDetail,
  OrrenArtifactFolder,
} from "../../types";
import {
  ArtifactPanelConflictBanner,
  ArtifactPanelHeader,
  ArtifactPanelMetaBar,
} from "./parts/artifact-panel-header";
import { ArtifactPanelShareDrawer } from "./parts/artifact-panel-share";
import { ArtifactPanelHistoryDrawer } from "./parts/artifact-panel-history";
import { ArtifactImageView } from "./parts/artifact-panel-image";
import { ArtifactCommentsSidebar } from "./parts/artifact-panel-comments";
import {
  useArtifactPanelComments,
  useArtifactPanelDocument,
  useArtifactPanelSyncEffects,
} from "./parts/artifact-panel-hooks";

function isPreviewContext(
  orrenCtx: ReturnType<typeof useOptionalOrren>
): boolean {
  if (!orrenCtx) return false;
  return (
    orrenCtx.mode === "preview" ||
    Boolean((orrenCtx as { designPreview?: boolean }).designPreview)
  );
}

export interface OrrenArtifactPanelProps {
  artifactId: string;
  client?: OrrenRestClient | null;
  authIdentityKey?: string;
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
  /** Optional host callback invoked when opening Review / Review comments on a Page benefits from expanding a narrow split panel. */
  onRequestExpand?: () => void;
  onSummaryChange?: (
    summary: Pick<OrrenArtifactDetail, "_id" | "type" | "title" | "revision">
  ) => void;
  /** External signal counter bumped when chat SSE receives `artifact_event`. */
  refreshSignal?: number;
  className?: string;
}

function ArtifactPanelStatusView({
  kind,
  message,
  onClose,
  className,
}: {
  kind: "loading" | "error";
  message: string;
  onClose?: () => void;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "orren-artifact-panel",
        kind === "loading"
          ? "orren-artifact-panel-loading"
          : "orren-artifact-panel-error",
        className
      )}
    >
      {kind === "loading" ? (
        <>
          <Loader2 size={20} className="orren-spin" />
          <span>{message}</span>
        </>
      ) : (
        <>
          <AlertTriangle size={18} />
          <p>{message}</p>
        </>
      )}
      {onClose && (
        <button type="button" className="orren-subtle-btn" onClick={onClose}>
          Close
        </button>
      )}
    </div>
  );
}

function ArtifactPanelBody({
  artifact,
  bodyRef,
  mode,
  doc,
  comments,
  imageObjectUrl,
  resolveArtifactImageUrl,
  showComments,
  hasSendToAgent,
  onOpenComments,
}: {
  artifact: OrrenArtifactDetail;
  bodyRef: React.RefObject<HTMLDivElement | null>;
  mode: "edit" | "review";
  doc: ReturnType<typeof useArtifactPanelDocument>;
  comments: ReturnType<typeof useArtifactPanelComments>;
  imageObjectUrl: string | null;
  resolveArtifactImageUrl: (artifactId: string) => string;
  showComments: boolean;
  hasSendToAgent: boolean;
  onOpenComments: () => void;
}) {
  return (
    <div className="orren-artifact-panel-body" ref={bodyRef}>
      <div className="orren-artifact-main-col">
        {artifact.type === "page" ? (
          <OrrenDocumentEditor
            markdown={doc.markdownDraft}
            revision={doc.baseRevision}
            mode={mode}
            canEdit={doc.canEdit}
            canComment={doc.canComment}
            comments={artifact.comments}
            activeCommentId={comments.activeCommentId}
            resolveArtifactImageUrl={resolveArtifactImageUrl}
            onChange={doc.handleMarkdownChange}
            onSelectComment={(cid) => comments.navigateComment(cid)}
            onRequestAddComment={(anchor) => {
              comments.setPendingAnchor(anchor);
              onOpenComments();
            }}
          />
        ) : (
          <ArtifactImageView
            artifact={artifact}
            imageObjectUrl={imageObjectUrl}
          />
        )}
      </div>

      {showComments && (
        <ArtifactCommentsSidebar
          commentFilter={comments.commentFilter}
          onSetCommentFilter={comments.setCommentFilter}
          rootComments={comments.rootComments}
          visibleRootComments={comments.visibleRootComments}
          repliesByParent={comments.repliesByParent}
          openComments={comments.openComments}
          addressedComments={comments.addressedComments}
          activeCommentId={comments.activeCommentId}
          onSetActiveCommentId={comments.setActiveCommentId}
          pendingAnchor={comments.pendingAnchor}
          onClearPendingAnchor={() => comments.setPendingAnchor(null)}
          newCommentBody={comments.newCommentBody}
          onNewCommentBodyChange={comments.setNewCommentBody}
          onCreateComment={() => void comments.handleCreateComment()}
          replyDrafts={comments.replyDrafts}
          onReplyDraftChange={(parentId, value) =>
            comments.setReplyDrafts((prev) => ({ ...prev, [parentId]: value }))
          }
          onReplyComment={(parentId) =>
            void comments.handleReplyComment(parentId)
          }
          selectedCommentIds={comments.selectedCommentIds}
          onToggleSelectedComment={(commentId, checked) =>
            comments.setSelectedCommentIds((prev) =>
              checked
                ? [...prev, commentId]
                : prev.filter((id) => id !== commentId)
            )
          }
          batchInstruction={comments.batchInstruction}
          onBatchInstructionChange={comments.setBatchInstruction}
          sendingToAgent={comments.sendingToAgent}
          canComment={doc.canComment}
          hasSendToAgent={hasSendToAgent}
          onAcceptAllAddressed={() => void comments.handleAcceptAllAddressed()}
          onToggleCommentStatus={(id, status) =>
            void comments.handleToggleCommentStatus(id, status)
          }
          onSendCommentsToAgent={(targets) =>
            void comments.handleSendCommentsToAgent(targets)
          }
          onNavigateComment={comments.navigateComment}
        />
      )}
    </div>
  );
}

function useArtifactPanelUiState(artifactId: string, authIdentityKey: string) {
  const [mode, setMode] = useState<"edit" | "review">("edit");
  const [showComments, setShowComments] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [showTags, setShowTags] = useState(false);
  const prevIdentityRef = useRef(authIdentityKey);

  useEffect(() => {
    setShowHistory(false);
    setShowShare(false);
  }, [artifactId]);

  useEffect(() => {
    if (prevIdentityRef.current === authIdentityKey) return;
    prevIdentityRef.current = authIdentityKey;
    setMode("edit");
    setShowComments(false);
    setShowHistory(false);
    setShowShare(false);
    setShowTags(false);
  }, [authIdentityKey]);

  return {
    mode,
    setMode,
    showComments,
    setShowComments,
    showHistory,
    setShowHistory,
    showShare,
    setShowShare,
    showTags,
    setShowTags,
  };
}

function ArtifactPanelDrawers({
  artifact,
  authIdentityKey,
  client,
  folders,
  publicShareOrigin,
  doc,
  showTags,
  showShare,
  showHistory,
  setShowShare,
  setShowHistory,
  onArtifactChanged,
  onClose,
}: {
  artifact: OrrenArtifactDetail;
  authIdentityKey: string;
  client: OrrenRestClient;
  folders: OrrenArtifactFolder[];
  publicShareOrigin?: string;
  doc: ReturnType<typeof useArtifactPanelDocument>;
  showTags: boolean;
  showShare: boolean;
  showHistory: boolean;
  setShowShare: React.Dispatch<React.SetStateAction<boolean>>;
  setShowHistory: React.Dispatch<React.SetStateAction<boolean>>;
  onArtifactChanged?: () => void;
  onClose?: () => void;
}) {
  return (
    <>
      {showTags && (
        <ArtifactPanelMetaBar
          artifact={artifact}
          authIdentityKey={authIdentityKey}
          client={client}
          folders={folders}
          isOwner={doc.isOwner}
          onRefresh={() => doc.loadArtifact({ silent: true })}
          onArtifactChanged={onArtifactChanged}
          onClose={onClose}
        />
      )}

      {doc.conflictData && (
        <ArtifactPanelConflictBanner
          conflictData={doc.conflictData}
          onReloadLatest={() => void doc.loadArtifact({ forceReplaceDraft: true })}
          onKeepMine={() =>
            void doc.commitPageSave(doc.latestDraftRef.current, {
              forceOverwrite: true,
            })
          }
        />
      )}

      {showShare && doc.isOwner && (
        <ArtifactPanelShareDrawer
          artifact={artifact}
          authIdentityKey={authIdentityKey}
          client={client}
          publicShareOrigin={publicShareOrigin}
          onRefresh={() => doc.loadArtifact({ silent: true })}
          onClose={() => setShowShare(false)}
        />
      )}

      {showHistory && artifact.type === "page" && (
        <ArtifactPanelHistoryDrawer
          artifact={artifact}
          authIdentityKey={authIdentityKey}
          client={client}
          canEdit={doc.canEdit}
          onRestored={async () => {
            await doc.loadArtifact({ forceReplaceDraft: true });
            onArtifactChanged?.();
          }}
          onClose={() => setShowHistory(false)}
        />
      )}
    </>
  );
}

export function OrrenArtifactPanel({
  artifactId,
  client,
  authIdentityKey: propAuthIdentityKey,
  folders = [],
  publicShareOrigin,
  onSendCommentsToAgent,
  onOpenInChat,
  onArtifactChanged,
  onClose,
  windowControls,
  onRequestExpand,
  onSummaryChange,
  refreshSignal = 0,
  className,
}: OrrenArtifactPanelProps) {
  const orrenCtx = useOptionalOrren();
  const authIdentityKey = propAuthIdentityKey ?? orrenCtx?.authIdentityKey ?? "";
  const designPreview = isPreviewContext(orrenCtx);
  const {
    mode,
    setMode,
    showComments,
    setShowComments,
    showHistory,
    setShowHistory,
    showShare,
    setShowShare,
    showTags,
    setShowTags,
  } = useArtifactPanelUiState(artifactId, authIdentityKey);
  const bodyRef = useRef<HTMLDivElement>(null);

  const doc = useArtifactPanelDocument({
    artifactId,
    authIdentityKey,
    client,
    designPreview,
    onArtifactChanged,
  });

  const { imageObjectUrl } = useArtifactPanelSyncEffects({
    artifactId,
    authIdentityKey,
    artifact: doc.artifact,
    client,
    designPreview,
    mode,
    refreshSignal,
    loadArtifact: doc.loadArtifact,
    onSummaryChange,
  });

  const comments = useArtifactPanelComments({
    artifactId,
    authIdentityKey,
    artifact: doc.artifact,
    client,
    designPreview,
    bodyRef,
    setShowComments,
    setMode,
    setError: doc.setError,
    loadArtifact: doc.loadArtifact,
    onSendCommentsToAgent,
  });

  const resolveArtifactImageUrl = useCallback(
    (id: string) => (client ? client.getArtifactImageUrl(id) : ""),
    [client]
  );

  if (doc.loading && !doc.artifact) {
    return (
      <ArtifactPanelStatusView
        kind="loading"
        message="Loading artifact…"
        onClose={onClose}
        className={className}
      />
    );
  }

  if (doc.error || !doc.artifact) {
    return (
      <ArtifactPanelStatusView
        kind="error"
        message={doc.error || "Artifact not found."}
        onClose={onClose}
        className={className}
      />
    );
  }

  const { artifact } = doc;

  return (
    <div className={cn("orren-artifact-panel", className)}>
      <ArtifactPanelHeader
        artifact={artifact}
        titleDraft={doc.titleDraft}
        onTitleChange={doc.setTitleDraft}
        onTitleBlur={() => void doc.handleTitleBlur()}
        canEdit={doc.canEdit}
        isOwner={doc.isOwner}
        saveState={doc.saveState}
        mode={mode}
        onSetMode={(nextMode) => {
          setMode(nextMode);
          if (nextMode === "review") {
            setShowComments(true);
            if (artifact.type === "page") onRequestExpand?.();
          }
        }}
        openCommentBadgeCount={
          comments.openComments.length + comments.addressedComments.length
        }
        showComments={showComments}
        showHistory={showHistory}
        showShare={showShare}
        showTags={showTags}
        onToggleComments={() => {
          const opening = !showComments;
          setShowComments(opening);
          setShowHistory(false);
          setShowShare(false);
          if (opening && artifact.type === "page") onRequestExpand?.();
        }}
        onToggleHistory={() => {
          setShowHistory((v) => !v);
          setShowComments(false);
          setShowShare(false);
        }}
        onToggleShare={() => {
          setShowShare((v) => !v);
          setShowHistory(false);
          setShowComments(false);
        }}
        onToggleTags={() => setShowTags((v) => !v)}
        onOpenInChat={onOpenInChat}
        windowControls={windowControls}
        onClose={onClose}
      />

      {client && (
        <ArtifactPanelDrawers
          artifact={artifact}
          authIdentityKey={authIdentityKey}
          client={client}
          folders={folders}
          publicShareOrigin={publicShareOrigin}
          doc={doc}
          showTags={showTags}
          showShare={showShare}
          showHistory={showHistory}
          setShowShare={setShowShare}
          setShowHistory={setShowHistory}
          onArtifactChanged={onArtifactChanged}
          onClose={onClose}
        />
      )}

      <ArtifactPanelBody
        artifact={artifact}
        bodyRef={bodyRef}
        mode={mode}
        doc={doc}
        comments={comments}
        imageObjectUrl={imageObjectUrl}
        resolveArtifactImageUrl={resolveArtifactImageUrl}
        showComments={showComments}
        hasSendToAgent={Boolean(onSendCommentsToAgent)}
        onOpenComments={() => {
          setShowComments(true);
          if (artifact.type === "page") onRequestExpand?.();
        }}
      />
    </div>
  );
}
