"use client";

import React from "react";
import {
  Bot,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Loader2,
  Send,
  X,
} from "lucide-react";
import { handleCommentTextareaSubmitKeyDown } from "../../../lib/comment-textarea-submit";
import { cn } from "../../../lib/utils";
import type {
  OrrenArtifactComment,
  OrrenArtifactCommentAnchor,
} from "../../../types";

interface ArtifactCommentCardProps {
  comment: OrrenArtifactComment;
  index: number;
  visibleRootComments: OrrenArtifactComment[];
  replies: OrrenArtifactComment[];
  isActive: boolean;
  checked: boolean;
  canComment: boolean;
  hasSendToAgent: boolean;
  sendingToAgent: boolean;
  replyDraft: string;
  onActivate: () => void;
  onToggleChecked: (checked: boolean) => void;
  onNavigate: (id: string, direction: number) => void;
  onSendSingleToAgent: () => void;
  onToggleStatus: (status: "open" | "addressed" | "resolved") => void;
  onReplyDraftChange: (value: string) => void;
  onSubmitReply: () => void;
}

function ArtifactCommentCard({
  comment: c,
  index,
  visibleRootComments,
  replies,
  isActive,
  checked,
  canComment,
  hasSendToAgent,
  sendingToAgent,
  replyDraft,
  onActivate,
  onToggleChecked,
  onNavigate,
  onSendSingleToAgent,
  onToggleStatus,
  onReplyDraftChange,
  onSubmitReply,
}: ArtifactCommentCardProps) {
  return (
    <div
      data-thread={c._id}
      className={cn(
        "orren-comment-card",
        isActive && "is-active",
        `is-${c.status}`
      )}
      onClick={onActivate}
    >
      <div className="orren-comment-card-top">
        <div className="orren-comment-author">
          {c.status === "open" && hasSendToAgent && (
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => {
                e.stopPropagation();
                onToggleChecked(e.target.checked);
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
          <div
            className="orren-comment-navigation"
            role="group"
            aria-label={`Comment ${index + 1} of ${visibleRootComments.length}`}
          >
            {[-1, 1].map((direction) => {
              const target = visibleRootComments[index + direction];
              const label =
                direction < 0 ? "Previous comment" : "Next comment";
              return (
                <button
                  key={direction}
                  type="button"
                  className="orren-icon-btn"
                  data-step={direction}
                  aria-label={label}
                  title={label}
                  aria-disabled={!target}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (target) onNavigate(target._id, direction);
                  }}
                >
                  {direction < 0 ? (
                    <ChevronUp size={15} />
                  ) : (
                    <ChevronDown size={15} />
                  )}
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
          {c.status === "open" && hasSendToAgent && (
            <button
              type="button"
              className="orren-subtle-btn"
              disabled={sendingToAgent}
              onClick={(e) => {
                e.stopPropagation();
                onSendSingleToAgent();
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
                onToggleStatus("resolved");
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
                onToggleStatus("open");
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
            onSubmitReply();
          }}
        >
          <textarea
            rows={1}
            placeholder="Reply…"
            value={replyDraft}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              handleCommentTextareaSubmitKeyDown(e, {
                value: replyDraft,
                onSubmit: onSubmitReply,
              });
            }}
            onChange={(e) => onReplyDraftChange(e.target.value)}
          />
        </form>
      )}
    </div>
  );
}

export interface ArtifactCommentsSidebarProps {
  commentFilter: "open" | "all";
  onSetCommentFilter: (filter: "open" | "all") => void;
  rootComments: OrrenArtifactComment[];
  visibleRootComments: OrrenArtifactComment[];
  repliesByParent: Map<string, OrrenArtifactComment[]>;
  openComments: OrrenArtifactComment[];
  addressedComments: OrrenArtifactComment[];
  activeCommentId: string | null;
  onSetActiveCommentId: (id: string) => void;
  pendingAnchor: OrrenArtifactCommentAnchor | null;
  onClearPendingAnchor: () => void;
  newCommentBody: string;
  onNewCommentBodyChange: (value: string) => void;
  onCreateComment: () => void;
  replyDrafts: Record<string, string>;
  onReplyDraftChange: (parentId: string, value: string) => void;
  onReplyComment: (parentId: string) => void;
  selectedCommentIds: string[];
  onToggleSelectedComment: (commentId: string, checked: boolean) => void;
  batchInstruction: string;
  onBatchInstructionChange: (value: string) => void;
  sendingToAgent: boolean;
  canComment: boolean;
  hasSendToAgent: boolean;
  onAcceptAllAddressed: () => void;
  onToggleCommentStatus: (
    commentId: string,
    status: "open" | "addressed" | "resolved"
  ) => void;
  onSendCommentsToAgent: (targets: OrrenArtifactComment[]) => void;
  onNavigateComment: (id: string, direction?: number) => void;
}

export function ArtifactCommentsSidebar({
  commentFilter,
  onSetCommentFilter,
  rootComments,
  visibleRootComments,
  repliesByParent,
  openComments,
  addressedComments,
  activeCommentId,
  onSetActiveCommentId,
  pendingAnchor,
  onClearPendingAnchor,
  newCommentBody,
  onNewCommentBodyChange,
  onCreateComment,
  replyDrafts,
  onReplyDraftChange,
  onReplyComment,
  selectedCommentIds,
  onToggleSelectedComment,
  batchInstruction,
  onBatchInstructionChange,
  sendingToAgent,
  canComment,
  hasSendToAgent,
  onAcceptAllAddressed,
  onToggleCommentStatus,
  onSendCommentsToAgent,
  onNavigateComment,
}: ArtifactCommentsSidebarProps) {
  const batchTargets =
    selectedCommentIds.length > 0
      ? openComments.filter((c) => selectedCommentIds.includes(c._id))
      : openComments;

  return (
    <aside className="orren-artifact-comments-col">
      <div className="orren-comments-header">
        <div className="orren-comments-tabs">
          <button
            type="button"
            className={cn(commentFilter === "open" && "is-active")}
            onClick={() => onSetCommentFilter("open")}
          >
            Open ({openComments.length + addressedComments.length})
          </button>
          <button
            type="button"
            className={cn(commentFilter === "all" && "is-active")}
            onClick={() => onSetCommentFilter("all")}
          >
            All ({rootComments.length})
          </button>
        </div>
        {addressedComments.length > 0 && canComment && (
          <button
            type="button"
            className="orren-subtle-btn"
            onClick={onAcceptAllAddressed}
            title="Resolve all comments addressed by the agent"
          >
            <CheckCheck size={12} />
            <span>Accept all ({addressedComments.length})</span>
          </button>
        )}
      </div>

      {canComment && (
        <div className="orren-comment-composer">
          {pendingAnchor && (
            <div className="orren-comment-quote-preview">
              <span>“{pendingAnchor.quotedText.slice(0, 120)}”</span>
              <button
                type="button"
                onClick={onClearPendingAnchor}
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
            onKeyDown={(e) => {
              handleCommentTextareaSubmitKeyDown(e, {
                value: newCommentBody,
                onSubmit: onCreateComment,
              });
            }}
            onChange={(e) => onNewCommentBodyChange(e.target.value)}
          />
          <div className="orren-comment-composer-actions">
            <button
              type="button"
              className="orren-primary-btn"
              disabled={!newCommentBody.trim()}
              onClick={onCreateComment}
            >
              Comment
            </button>
          </div>
        </div>
      )}

      <div className="orren-comments-list">
        {visibleRootComments.length === 0 ? (
          <div className="orren-artifact-empty">
            Select text in Review mode to leave inline feedback for your agent
            or teammates.
          </div>
        ) : (
          visibleRootComments.map((c, index) => (
            <ArtifactCommentCard
              key={c._id}
              comment={c}
              index={index}
              visibleRootComments={visibleRootComments}
              replies={repliesByParent.get(c._id) ?? []}
              isActive={activeCommentId === c._id}
              checked={selectedCommentIds.includes(c._id)}
              canComment={canComment}
              hasSendToAgent={hasSendToAgent}
              sendingToAgent={sendingToAgent}
              replyDraft={replyDrafts[c._id] || ""}
              onActivate={() => onSetActiveCommentId(c._id)}
              onToggleChecked={(checked) =>
                onToggleSelectedComment(c._id, checked)
              }
              onNavigate={onNavigateComment}
              onSendSingleToAgent={() => onSendCommentsToAgent([c])}
              onToggleStatus={(status) => onToggleCommentStatus(c._id, status)}
              onReplyDraftChange={(val) => onReplyDraftChange(c._id, val)}
              onSubmitReply={() => onReplyComment(c._id)}
            />
          ))
        )}
      </div>

      {hasSendToAgent && openComments.length > 0 && (
        <div className="orren-comments-batch-bar">
          <input
            type="text"
            placeholder="Optional extra note for the agent…"
            value={batchInstruction}
            onChange={(e) => onBatchInstructionChange(e.target.value)}
          />
          <button
            type="button"
            className="orren-primary-btn"
            disabled={sendingToAgent || batchTargets.length === 0}
            onClick={() => onSendCommentsToAgent(batchTargets)}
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
  );
}
