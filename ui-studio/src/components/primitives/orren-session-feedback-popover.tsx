"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  MessageSquareHeart,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import type { OrrenFeedbackRating } from "../../types";
import { cn } from "../../lib/utils";

export interface OrrenSessionFeedbackPopoverProps {
  className?: string;
}

interface SessionFeedbackReadOnlyProps {
  sessionFeedback: ReturnType<typeof useOrren>["sessionFeedback"];
}

function SessionFeedbackReadOnly({
  sessionFeedback,
}: SessionFeedbackReadOnlyProps) {
  return (
    <div className="orren-session-feedback-readonly">
      {sessionFeedback ? (
        <>
          <span
            className={cn(
              "orren-feedback-rating-badge",
              sessionFeedback.rating === "positive"
                ? "orren-feedback-badge-positive"
                : "orren-feedback-badge-negative"
            )}
          >
            {sessionFeedback.rating === "positive" ? (
              <ThumbsUp size={11} />
            ) : (
              <ThumbsDown size={11} />
            )}
            <span>
              {sessionFeedback.rating === "positive"
                ? "Helpful"
                : "Not helpful"}
            </span>
          </span>
          {sessionFeedback.comment && (
            <p className="orren-feedback-logged-comment">
              {sessionFeedback.comment}
            </p>
          )}
        </>
      ) : (
        <p className="orren-question-resolved-muted">
          No session feedback recorded yet.
        </p>
      )}
    </div>
  );
}

interface SessionFeedbackFormProps {
  rating: OrrenFeedbackRating | null;
  comment: string;
  hasExisting: boolean;
  isBusy: boolean;
  onSelectRating: (rating: OrrenFeedbackRating) => void;
  onChangeComment: (value: string) => void;
  onClear: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

function SessionFeedbackForm({
  rating,
  comment,
  hasExisting,
  isBusy,
  onSelectRating,
  onChangeComment,
  onClear,
  onSubmit,
}: SessionFeedbackFormProps) {
  return (
    <form className="orren-session-feedback-form" onSubmit={onSubmit}>
      <div className="orren-feedback-thumb-row">
        <button
          type="button"
          onClick={() => onSelectRating("positive")}
          className={cn(
            "orren-feedback-thumb-btn",
            rating === "positive" && "orren-feedback-thumb-btn-positive"
          )}
          aria-pressed={rating === "positive"}
        >
          <ThumbsUp size={14} />
          <span>Helpful</span>
        </button>
        <button
          type="button"
          onClick={() => onSelectRating("negative")}
          className={cn(
            "orren-feedback-thumb-btn",
            rating === "negative" && "orren-feedback-thumb-btn-negative"
          )}
          aria-pressed={rating === "negative"}
        >
          <ThumbsDown size={14} />
          <span>Not helpful</span>
        </button>
      </div>

      <textarea
        className="orren-feedback-textarea"
        rows={3}
        placeholder="Share feedback on this chat (optional)…"
        value={comment}
        onChange={(e) => onChangeComment(e.target.value)}
      />

      <div className="orren-feedback-card-footer">
        {hasExisting ? (
          <button
            type="button"
            className="orren-question-btn-skip"
            disabled={isBusy}
            onClick={onClear}
          >
            <Trash2 size={12} />
            <span>Remove</span>
          </button>
        ) : (
          <span />
        )}
        <button
          type="submit"
          className="orren-question-btn-submit"
          disabled={!rating || isBusy}
        >
          {isBusy ? (
            <Loader2 size={12} className="orren-spin" />
          ) : (
            <CheckCircle2 size={12} />
          )}
          <span>{hasExisting ? "Update" : "Submit"}</span>
        </button>
      </div>
    </form>
  );
}

function useScopedFeedbackDraft(scopeKey: string) {
  const [draftState, setDraftState] = useState<{
    scopeKey: string;
    open: boolean;
    rating: OrrenFeedbackRating | null;
    comment: string;
  }>(() => ({ scopeKey, open: false, rating: null, comment: "" }));
  const scopeKeyRef = useRef(scopeKey);
  scopeKeyRef.current = scopeKey;

  const isCurrentScope = draftState.scopeKey === scopeKey;
  const open = isCurrentScope ? draftState.open : false;
  const rating = isCurrentScope ? draftState.rating : null;
  const comment = isCurrentScope ? draftState.comment : "";

  const updateDraft = useCallback(
    (
      patch: Partial<{
        open: boolean;
        rating: OrrenFeedbackRating | null;
        comment: string;
      }>
    ) => {
      setDraftState((prev) => {
        const currentScope = scopeKeyRef.current;
        const inScope = prev.scopeKey === currentScope;
        return {
          scopeKey: currentScope,
          open:
            patch.open !== undefined ? patch.open : inScope ? prev.open : false,
          rating:
            patch.rating !== undefined
              ? patch.rating
              : inScope
                ? prev.rating
                : null,
          comment:
            patch.comment !== undefined
              ? patch.comment
              : inScope
                ? prev.comment
                : "",
        };
      });
    },
    []
  );

  const setOpen = useCallback(
    (nextOpen: boolean) => updateDraft({ open: nextOpen }),
    [updateDraft]
  );
  const setRating = useCallback(
    (nextRating: OrrenFeedbackRating | null) =>
      updateDraft({ rating: nextRating }),
    [updateDraft]
  );
  const setComment = useCallback(
    (nextComment: string) => updateDraft({ comment: nextComment }),
    [updateDraft]
  );

  return {
    scopeKeyRef,
    open,
    rating,
    comment,
    setOpen,
    setRating,
    setComment,
    resetDraft: setDraftState,
  };
}

export function OrrenSessionFeedbackPopover({
  className,
}: OrrenSessionFeedbackPopoverProps) {
  const {
    authIdentityKey,
    config,
    readOnly,
    activeSession,
    sessionFeedback,
    submittingFeedbackKey,
    submitFeedback,
    deleteFeedback,
  } = useOrren();

  const scopeKey = `${authIdentityKey}\0${activeSession?._id ?? ""}`;
  const {
    scopeKeyRef,
    open,
    rating,
    comment,
    setOpen,
    setRating,
    setComment,
    resetDraft,
  } = useScopedFeedbackDraft(scopeKey);
  const anchorRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e: MouseEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [open, setOpen]);

  if (!config.behavior.allowSessionFeedback || !activeSession) {
    return null;
  }

  const isArchived = Boolean(activeSession.archivedAt);
  const isLocked = readOnly || isArchived;
  const isBusy =
    submittingFeedbackKey === "session" ||
    Boolean(
      sessionFeedback &&
        submittingFeedbackKey === `del:${sessionFeedback.feedbackId}`
    );

  const handleOpenToggle = () => {
    const currentScope = scopeKeyRef.current;
    if (!open) {
      resetDraft({
        scopeKey: currentScope,
        open: true,
        rating: sessionFeedback?.rating ?? null,
        comment: sessionFeedback?.comment ?? "",
      });
      return;
    }
    setOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rating || isLocked || isBusy) return;
    const expectedScopeKey = scopeKeyRef.current;
    await submitFeedback({
      scope: "session",
      source: "ui_session",
      rating,
      comment: comment.trim() || undefined,
    });
    if (!mountedRef.current || scopeKeyRef.current !== expectedScopeKey) {
      return;
    }
    setOpen(false);
  };

  const handleClear = async () => {
    if (!sessionFeedback || isLocked || isBusy) return;
    const expectedScopeKey = scopeKeyRef.current;
    await deleteFeedback(sessionFeedback.feedbackId);
    if (!mountedRef.current || scopeKeyRef.current !== expectedScopeKey) {
      return;
    }
    resetDraft({
      scopeKey: expectedScopeKey,
      open: false,
      rating: null,
      comment: "",
    });
  };

  return (
    <div
      ref={anchorRef}
      className={cn("orren-session-feedback-anchor", className)}
      data-slot="session-feedback-popover"
    >
      <button
        type="button"
        className={cn(
          "orren-subtle-btn",
          sessionFeedback?.rating === "positive" &&
            "orren-session-feedback-btn-positive",
          sessionFeedback?.rating === "negative" &&
            "orren-session-feedback-btn-negative"
        )}
        onClick={handleOpenToggle}
        title="Rate this conversation"
        aria-expanded={open}
      >
        {sessionFeedback?.rating === "positive" ? (
          <ThumbsUp size={13} />
        ) : sessionFeedback?.rating === "negative" ? (
          <ThumbsDown size={13} />
        ) : (
          <MessageSquareHeart size={13} />
        )}
        <span>Feedback</span>
      </button>

      {open && (
        <div className="orren-session-feedback-popover" role="dialog" aria-label="Session feedback">
          <div className="orren-session-feedback-popover-header">
            <span className="orren-session-feedback-popover-title">
              Rate this conversation
            </span>
            <button
              type="button"
              className="orren-icon-btn"
              onClick={() => setOpen(false)}
              aria-label="Close"
            >
              <X size={13} />
            </button>
          </div>

          {isLocked ? (
            <SessionFeedbackReadOnly sessionFeedback={sessionFeedback} />
          ) : (
            <SessionFeedbackForm
              rating={rating}
              comment={comment}
              hasExisting={Boolean(sessionFeedback)}
              isBusy={isBusy}
              onSelectRating={setRating}
              onChangeComment={setComment}
              onClear={() => void handleClear()}
              onSubmit={(e) => void handleSubmit(e)}
            />
          )}
        </div>
      )}
    </div>
  );
}
