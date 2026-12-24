"use client";

import React, { useEffect, useRef, useState } from "react";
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

export function OrrenSessionFeedbackPopover({
  className,
}: OrrenSessionFeedbackPopoverProps) {
  const {
    config,
    readOnly,
    activeSession,
    sessionFeedback,
    submittingFeedbackKey,
    submitFeedback,
    deleteFeedback,
  } = useOrren();

  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState<OrrenFeedbackRating | null>(null);
  const [comment, setComment] = useState("");
  const anchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e: MouseEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [open]);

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
    if (!open) {
      setRating(sessionFeedback?.rating ?? null);
      setComment(sessionFeedback?.comment ?? "");
    }
    setOpen((v) => !v);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rating || isLocked || isBusy) return;
    await submitFeedback({
      scope: "session",
      source: "ui_session",
      rating,
      comment: comment.trim() || undefined,
    });
    setOpen(false);
  };

  const handleClear = async () => {
    if (!sessionFeedback || isLocked || isBusy) return;
    await deleteFeedback(sessionFeedback.feedbackId);
    setRating(null);
    setComment("");
    setOpen(false);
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
