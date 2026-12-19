"use client";

import React, { useState } from "react";
import { Check, Loader2, ThumbsDown, ThumbsUp, X } from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import type { OrrenFeedbackRating } from "../../types";
import { cn } from "../../lib/utils";

export interface OrrenMessageFeedbackBarProps {
  stepId: string;
  className?: string;
}

export function OrrenMessageFeedbackBar({
  stepId,
  className,
}: OrrenMessageFeedbackBarProps) {
  const {
    readOnly,
    activeSession,
    messageFeedbackByStepId,
    submittingFeedbackKey,
    submitFeedback,
    deleteFeedback,
  } = useOrren();

  const existing = messageFeedbackByStepId[stepId] ?? null;
  const isArchived = Boolean(activeSession?.archivedAt);
  const isLocked = readOnly || isArchived;
  const isSaving =
    submittingFeedbackKey === `msg:${stepId}` ||
    (existing && submittingFeedbackKey === `del:${existing.feedbackId}`);

  const [commentOpen, setCommentOpen] = useState(false);
  const [draftComment, setDraftComment] = useState("");
  const [savedNotice, setSavedNotice] = useState(false);

  const handleThumbClick = async (rating: OrrenFeedbackRating) => {
    if (isLocked || isSaving) return;
    if (existing && existing.rating === rating) {
      setCommentOpen(false);
      await deleteFeedback(existing.feedbackId);
      return;
    }
    const saved = await submitFeedback({
      scope: "message",
      stepId,
      source: "ui_message",
      rating,
    });
    if (saved) {
      setDraftComment(saved.comment ?? "");
      setCommentOpen(true);
      setSavedNotice(false);
    }
  };

  const handleSaveComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!existing || isLocked || isSaving) return;
    await submitFeedback({
      scope: "message",
      stepId,
      source: "ui_message",
      rating: existing.rating,
      comment: draftComment.trim(),
    });
    setCommentOpen(false);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  if (isLocked) {
    if (!existing) return null;
    return (
      <span
        className={cn(
          "orren-msg-feedback-readonly",
          existing.rating === "positive"
            ? "orren-feedback-positive"
            : "orren-feedback-negative",
          className
        )}
        title={existing.comment || undefined}
      >
        {existing.rating === "positive" ? (
          <ThumbsUp size={12} />
        ) : (
          <ThumbsDown size={12} />
        )}
      </span>
    );
  }

  return (
    <div
      className={cn("orren-msg-feedback-wrap", className)}
      data-slot="message-feedback"
    >
      <div className="orren-msg-feedback-btns">
        <button
          type="button"
          className={cn(
            "orren-msg-feedback-btn",
            existing?.rating === "positive" && "orren-msg-feedback-btn-positive"
          )}
          disabled={Boolean(isSaving)}
          onClick={() => void handleThumbClick("positive")}
          aria-label="Thumbs up"
          aria-pressed={existing?.rating === "positive"}
          title={
            existing?.rating === "positive"
              ? "Remove positive feedback"
              : "Good response"
          }
        >
          <ThumbsUp size={12} />
        </button>
        <button
          type="button"
          className={cn(
            "orren-msg-feedback-btn",
            existing?.rating === "negative" && "orren-msg-feedback-btn-negative"
          )}
          disabled={Boolean(isSaving)}
          onClick={() => void handleThumbClick("negative")}
          aria-label="Thumbs down"
          aria-pressed={existing?.rating === "negative"}
          title={
            existing?.rating === "negative"
              ? "Remove negative feedback"
              : "Poor response"
          }
        >
          <ThumbsDown size={12} />
        </button>
        {savedNotice && (
          <span className="orren-msg-feedback-saved">
            <Check size={11} />
            Saved
          </span>
        )}
      </div>

      {commentOpen && existing && (
        <form
          className="orren-msg-feedback-comment-form"
          onSubmit={(e) => void handleSaveComment(e)}
        >
          <input
            type="text"
            className="orren-msg-feedback-comment-input"
            placeholder={
              existing.rating === "positive"
                ? "What went well? (optional)"
                : "What could be better? (optional)"
            }
            value={draftComment}
            onChange={(e) => setDraftComment(e.target.value)}
            autoFocus
          />
          <button
            type="submit"
            className="orren-msg-feedback-comment-save"
            disabled={Boolean(isSaving)}
          >
            {isSaving ? <Loader2 size={11} className="orren-spin" /> : "Save"}
          </button>
          <button
            type="button"
            className="orren-msg-feedback-comment-close"
            onClick={() => setCommentOpen(false)}
            aria-label="Close comment"
          >
            <X size={12} />
          </button>
        </form>
      )}
    </div>
  );
}
