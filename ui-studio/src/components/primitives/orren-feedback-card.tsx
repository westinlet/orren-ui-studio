"use client";

import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  Pencil,
  SkipForward,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import {
  parseFeedbackRequestToolResult,
  parseFeedbackSubmittedToolResult,
  type OrrenFeedbackRating,
  type OrrenUserQuestionStatus,
} from "../../types";
import { cn } from "../../lib/utils";

export interface OrrenFeedbackCardProps {
  toolCallId: string;
  toolName: string;
  questionId?: string;
  questionStatus?: OrrenUserQuestionStatus;
  args?: string | Record<string, unknown>;
  result?: string;
  className?: string;
}

function parseArgsObject(
  args?: string | Record<string, unknown>
): Record<string, unknown> {
  if (!args) return {};
  if (typeof args === "string") {
    try {
      const p = JSON.parse(args);
      return p && typeof p === "object" ? (p as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return args;
}

export function OrrenFeedbackCard({
  toolCallId,
  toolName,
  questionId,
  questionStatus,
  args,
  result,
  className,
}: OrrenFeedbackCardProps) {
  const {
    readOnly,
    activeSession,
    pendingQuestions,
    sessionFeedback,
    submittingFeedbackKey,
    resolvingQuestionId,
    submitFeedback,
    resolveUserQuestion,
  } = useOrren();

  const submittedPayload = useMemo(
    () => parseFeedbackSubmittedToolResult(result),
    [result]
  );
  const requestPayload = useMemo(
    () => parseFeedbackRequestToolResult(result),
    [result]
  );
  const parsedArgs = useMemo(() => parseArgsObject(args), [args]);

  const liveQuestion = useMemo(
    () =>
      pendingQuestions.find(
        (q) =>
          q.kind === "feedback_request" &&
          ((questionId && q.questionId === questionId) ||
            q.toolCallId === toolCallId)
      ) ?? null,
    [pendingQuestions, questionId, toolCallId]
  );

  const effectiveQuestionId =
    questionId || liveQuestion?.questionId || requestPayload?.questionId || "";
  const isBlockingPending = Boolean(
    liveQuestion?.status === "pending" ||
      (questionStatus === "pending" && effectiveQuestionId)
  );
  const isDismissed =
    questionStatus === "dismissed" ||
    questionStatus === "cancelled" ||
    requestPayload?.status === "dismissed" ||
    requestPayload?.status === "cancelled";

  const prompt = useMemo(() => {
    if (requestPayload?.prompt) return requestPayload.prompt;
    if (liveQuestion?.feedbackPromptJson) {
      try {
        const p = JSON.parse(liveQuestion.feedbackPromptJson) as {
          prompt?: string;
        };
        if (p.prompt) return p.prompt;
      } catch {}
    }
    if (typeof parsedArgs.prompt === "string" && parsedArgs.prompt.trim()) {
      return parsedArgs.prompt.trim();
    }
    return "How was this conversation?";
  }, [requestPayload?.prompt, liveQuestion?.feedbackPromptJson, parsedArgs.prompt]);

  const categories = useMemo(() => {
    if (requestPayload?.categories?.length) return requestPayload.categories;
    if (liveQuestion?.feedbackPromptJson) {
      try {
        const p = JSON.parse(liveQuestion.feedbackPromptJson) as {
          categories?: string[];
        };
        if (Array.isArray(p.categories)) return p.categories;
      } catch {}
    }
    if (Array.isArray(parsedArgs.categories)) {
      return parsedArgs.categories.filter(
        (c): c is string => typeof c === "string"
      );
    }
    return [];
  }, [
    requestPayload?.categories,
    liveQuestion?.feedbackPromptJson,
    parsedArgs.categories,
  ]);

  const isArchived = Boolean(activeSession?.archivedAt);

  const [editing, setEditing] = useState(false);
  const [rating, setRating] = useState<OrrenFeedbackRating | null>(
    requestPayload?.rating ?? sessionFeedback?.rating ?? null
  );
  const [category, setCategory] = useState<string>(
    requestPayload?.category ?? sessionFeedback?.category ?? ""
  );
  const [comment, setComment] = useState<string>(
    requestPayload?.comment ?? sessionFeedback?.comment ?? ""
  );

  // Compact confirmation card for `submit_feedback` tool calls
  if (toolName === "submit_feedback" || submittedPayload) {
    const loggedRating =
      submittedPayload?.rating ??
      (parsedArgs.rating === "negative" ? "negative" : "positive");
    const loggedComment =
      submittedPayload?.comment ??
      (typeof parsedArgs.comment === "string" ? parsedArgs.comment : undefined);
    const loggedCategory =
      submittedPayload?.category ??
      (typeof parsedArgs.category === "string"
        ? parsedArgs.category
        : undefined);
    return (
      <div
        className={cn("orren-feedback-card orren-feedback-card-logged", className)}
        data-slot="feedback-submitted-card"
      >
        <div className="orren-feedback-card-header">
          <span
            className={cn(
              "orren-feedback-rating-icon",
              loggedRating === "positive"
                ? "orren-feedback-positive"
                : "orren-feedback-negative"
            )}
          >
            {loggedRating === "positive" ? (
              <ThumbsUp size={13} />
            ) : (
              <ThumbsDown size={13} />
            )}
          </span>
          <span className="orren-feedback-card-title">
            Session feedback recorded
          </span>
          {loggedCategory && (
            <span className="orren-feedback-category-pill">
              {loggedCategory}
            </span>
          )}
        </div>
        {loggedComment && (
          <p className="orren-feedback-logged-comment">“{loggedComment}”</p>
        )}
      </div>
    );
  }

  const submittedFeedback =
    !isBlockingPending &&
    (sessionFeedback ||
      (requestPayload?.status === "submitted" && requestPayload.rating
        ? {
            rating: requestPayload.rating,
            comment: requestPayload.comment ?? null,
            category: requestPayload.category ?? null,
          }
        : null));

  const isBusy =
    Boolean(
      effectiveQuestionId &&
        (resolvingQuestionId === effectiveQuestionId ||
          submittingFeedbackKey === `q:${effectiveQuestionId}`)
    ) || submittingFeedbackKey === "session";

  const handleSubmit = async () => {
    if (!rating || readOnly || isArchived || isBusy) return;
    await submitFeedback({
      scope: "session",
      rating,
      comment: comment.trim() || undefined,
      category: category || undefined,
      source: "agent_card",
      requestId: toolCallId,
      ...(isBlockingPending && effectiveQuestionId
        ? { questionId: effectiveQuestionId }
        : {}),
    });
    setEditing(false);
  };

  const handleSkip = async () => {
    if (!isBlockingPending || !effectiveQuestionId || readOnly || isArchived) {
      return;
    }
    await resolveUserQuestion(effectiveQuestionId, { action: "dismiss" });
  };

  if (isDismissed && !submittedFeedback) {
    return (
      <div
        className={cn("orren-feedback-card orren-feedback-card-muted", className)}
        data-slot="feedback-card"
      >
        <div className="orren-feedback-card-header">
          <span className="orren-feedback-card-title">{prompt}</span>
          <span className="orren-question-status-pill orren-question-status-dismissed">
            Skipped
          </span>
        </div>
      </div>
    );
  }

  if (submittedFeedback && !editing) {
    return (
      <div
        className={cn("orren-feedback-card orren-feedback-card-done", className)}
        data-slot="feedback-card"
        data-status="submitted"
      >
        <div className="orren-feedback-card-header">
          <div className="orren-feedback-card-title-row">
            <CheckCircle2 size={14} className="orren-feedback-positive" />
            <span className="orren-feedback-card-title">
              Thanks for your feedback!
            </span>
          </div>
          <div className="orren-feedback-card-header-right">
            <span
              className={cn(
                "orren-feedback-rating-badge",
                submittedFeedback.rating === "positive"
                  ? "orren-feedback-badge-positive"
                  : "orren-feedback-badge-negative"
              )}
            >
              {submittedFeedback.rating === "positive" ? (
                <ThumbsUp size={11} />
              ) : (
                <ThumbsDown size={11} />
              )}
              <span>
                {submittedFeedback.rating === "positive"
                  ? "Helpful"
                  : "Not helpful"}
              </span>
            </span>
            {!readOnly && !isArchived && (
              <button
                type="button"
                className="orren-feedback-edit-btn"
                onClick={() => {
                  setRating(submittedFeedback.rating);
                  setComment(submittedFeedback.comment ?? "");
                  setCategory(submittedFeedback.category ?? "");
                  setEditing(true);
                }}
              >
                <Pencil size={11} />
                <span>Edit</span>
              </button>
            )}
          </div>
        </div>
        {(submittedFeedback.comment || submittedFeedback.category) && (
          <div className="orren-feedback-submitted-details">
            {submittedFeedback.category && (
              <span className="orren-feedback-category-pill">
                {submittedFeedback.category}
              </span>
            )}
            {submittedFeedback.comment && (
              <p className="orren-feedback-logged-comment">
                {submittedFeedback.comment}
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "orren-feedback-card",
        isBlockingPending && "orren-feedback-card-pending",
        className
      )}
      data-slot="feedback-card"
      data-status={isBlockingPending ? "waiting" : "prompted"}
    >
      <div className="orren-feedback-card-header">
        <span className="orren-feedback-card-title">{prompt}</span>
        {isBlockingPending && (
          <span className="orren-question-status-pill orren-question-status-pending">
            Feedback requested
          </span>
        )}
      </div>

      <div className="orren-feedback-thumb-row">
        <button
          type="button"
          disabled={readOnly || isArchived || isBusy}
          onClick={() => setRating("positive")}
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
          disabled={readOnly || isArchived || isBusy}
          onClick={() => setRating("negative")}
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

      {categories.length > 0 && (
        <div className="orren-feedback-categories">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              disabled={readOnly || isArchived || isBusy}
              onClick={() => setCategory((prev) => (prev === cat ? "" : cat))}
              className={cn(
                "orren-feedback-cat-chip",
                category === cat && "orren-feedback-cat-chip-active"
              )}
              aria-pressed={category === cat}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      <textarea
        className="orren-feedback-textarea"
        rows={2}
        placeholder="Tell us what went well or what could be improved (optional)…"
        value={comment}
        disabled={readOnly || isArchived || isBusy}
        onChange={(e) => setComment(e.target.value)}
      />

      <div className="orren-feedback-card-footer">
        <div className="orren-feedback-footer-left">
          {editing && (
            <button
              type="button"
              className="orren-question-btn-skip"
              onClick={() => setEditing(false)}
            >
              Cancel
            </button>
          )}
          {isBlockingPending && (
            <button
              type="button"
              className="orren-question-btn-skip"
              disabled={readOnly || isArchived || isBusy}
              onClick={() => void handleSkip()}
            >
              <SkipForward size={12} />
              <span>Skip</span>
            </button>
          )}
        </div>
        <button
          type="button"
          className="orren-question-btn-submit"
          disabled={!rating || readOnly || isArchived || isBusy}
          onClick={() => void handleSubmit()}
        >
          {isBusy ? (
            <Loader2 size={12} className="orren-spin" />
          ) : (
            <CheckCircle2 size={12} />
          )}
          <span>{editing ? "Update feedback" : "Submit feedback"}</span>
        </button>
      </div>
    </div>
  );
}
