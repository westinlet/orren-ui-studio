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

function resolveFeedbackPrompt(
  requestPrompt: string | undefined,
  feedbackPromptJson: string | null | undefined,
  parsedArgs: Record<string, unknown>
): string {
  if (requestPrompt) return requestPrompt;
  if (feedbackPromptJson) {
    try {
      const p = JSON.parse(feedbackPromptJson) as { prompt?: string };
      if (p.prompt) return p.prompt;
    } catch {}
  }
  if (typeof parsedArgs.prompt === "string" && parsedArgs.prompt.trim()) {
    return parsedArgs.prompt.trim();
  }
  return "How was this conversation?";
}

function resolveFeedbackCategories(
  requestCategories: string[] | undefined,
  feedbackPromptJson: string | null | undefined,
  parsedArgs: Record<string, unknown>
): string[] {
  if (requestCategories?.length) return requestCategories;
  if (feedbackPromptJson) {
    try {
      const p = JSON.parse(feedbackPromptJson) as { categories?: string[] };
      if (Array.isArray(p.categories)) return p.categories;
    } catch {}
  }
  if (Array.isArray(parsedArgs.categories)) {
    return parsedArgs.categories.filter(
      (c): c is string => typeof c === "string"
    );
  }
  return [];
}

interface FeedbackLoggedCardProps {
  rating: OrrenFeedbackRating;
  comment?: string;
  category?: string;
  className?: string;
}

function FeedbackLoggedCard({
  rating,
  comment,
  category,
  className,
}: FeedbackLoggedCardProps) {
  return (
    <div
      className={cn("orren-feedback-card orren-feedback-card-logged", className)}
      data-slot="feedback-submitted-card"
    >
      <div className="orren-feedback-card-header">
        <span
          className={cn(
            "orren-feedback-rating-icon",
            rating === "positive"
              ? "orren-feedback-positive"
              : "orren-feedback-negative"
          )}
        >
          {rating === "positive" ? (
            <ThumbsUp size={13} />
          ) : (
            <ThumbsDown size={13} />
          )}
        </span>
        <span className="orren-feedback-card-title">
          Session feedback recorded
        </span>
        {category && (
          <span className="orren-feedback-category-pill">{category}</span>
        )}
      </div>
      {comment && <p className="orren-feedback-logged-comment">“{comment}”</p>}
    </div>
  );
}

interface SubmittedFeedbackSummary {
  rating: OrrenFeedbackRating;
  comment?: string | null;
  category?: string | null;
}

interface FeedbackSubmittedCardProps {
  feedback: SubmittedFeedbackSummary;
  canEdit: boolean;
  className?: string;
  onEdit: () => void;
}

function FeedbackSubmittedCard({
  feedback,
  canEdit,
  className,
  onEdit,
}: FeedbackSubmittedCardProps) {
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
              feedback.rating === "positive"
                ? "orren-feedback-badge-positive"
                : "orren-feedback-badge-negative"
            )}
          >
            {feedback.rating === "positive" ? (
              <ThumbsUp size={11} />
            ) : (
              <ThumbsDown size={11} />
            )}
            <span>
              {feedback.rating === "positive" ? "Helpful" : "Not helpful"}
            </span>
          </span>
          {canEdit && (
            <button
              type="button"
              className="orren-feedback-edit-btn"
              onClick={onEdit}
            >
              <Pencil size={11} />
              <span>Edit</span>
            </button>
          )}
        </div>
      </div>
      {(feedback.comment || feedback.category) && (
        <div className="orren-feedback-submitted-details">
          {feedback.category && (
            <span className="orren-feedback-category-pill">
              {feedback.category}
            </span>
          )}
          {feedback.comment && (
            <p className="orren-feedback-logged-comment">{feedback.comment}</p>
          )}
        </div>
      )}
    </div>
  );
}

interface FeedbackFormCardProps {
  prompt: string;
  categories: string[];
  rating: OrrenFeedbackRating | null;
  category: string;
  comment: string;
  editing: boolean;
  isBlockingPending: boolean;
  disabled: boolean;
  isBusy: boolean;
  className?: string;
  onRatingChange: (next: OrrenFeedbackRating) => void;
  onToggleCategory: (cat: string) => void;
  onCommentChange: (value: string) => void;
  onCancelEdit: () => void;
  onSkip: () => void;
  onSubmit: () => void;
}

function FeedbackFormCard({
  prompt,
  categories,
  rating,
  category,
  comment,
  editing,
  isBlockingPending,
  disabled,
  isBusy,
  className,
  onRatingChange,
  onToggleCategory,
  onCommentChange,
  onCancelEdit,
  onSkip,
  onSubmit,
}: FeedbackFormCardProps) {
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
          disabled={disabled}
          onClick={() => onRatingChange("positive")}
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
          disabled={disabled}
          onClick={() => onRatingChange("negative")}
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
              disabled={disabled}
              onClick={() => onToggleCategory(cat)}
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
        disabled={disabled}
        onChange={(e) => onCommentChange(e.target.value)}
      />

      <div className="orren-feedback-card-footer">
        <div className="orren-feedback-footer-left">
          {editing && (
            <button
              type="button"
              className="orren-question-btn-skip"
              onClick={onCancelEdit}
            >
              Cancel
            </button>
          )}
          {isBlockingPending && (
            <button
              type="button"
              className="orren-question-btn-skip"
              disabled={disabled}
              onClick={onSkip}
            >
              <SkipForward size={12} />
              <span>Skip</span>
            </button>
          )}
        </div>
        <button
          type="button"
          className="orren-question-btn-submit"
          disabled={!rating || disabled}
          onClick={onSubmit}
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

function useFeedbackCardState({
  toolCallId,
  questionId,
  questionStatus,
  args,
  result,
}: Omit<OrrenFeedbackCardProps, "className" | "toolName">) {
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

  const prompt = useMemo(
    () =>
      resolveFeedbackPrompt(
        requestPayload?.prompt,
        liveQuestion?.feedbackPromptJson,
        parsedArgs
      ),
    [requestPayload?.prompt, liveQuestion?.feedbackPromptJson, parsedArgs]
  );

  const categories = useMemo(
    () =>
      resolveFeedbackCategories(
        requestPayload?.categories,
        liveQuestion?.feedbackPromptJson,
        parsedArgs
      ),
    [requestPayload?.categories, liveQuestion?.feedbackPromptJson, parsedArgs]
  );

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

  return {
    readOnly,
    isArchived,
    submittedPayload,
    parsedArgs,
    isBlockingPending,
    isDismissed,
    prompt,
    categories,
    editing,
    setEditing,
    rating,
    setRating,
    category,
    setCategory,
    comment,
    setComment,
    submittedFeedback,
    isBusy,
    handleSubmit,
    handleSkip,
  };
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
  const state = useFeedbackCardState({
    toolCallId,
    questionId,
    questionStatus,
    args,
    result,
  });

  if (toolName === "submit_feedback" || state.submittedPayload) {
    const loggedRating: OrrenFeedbackRating =
      state.submittedPayload?.rating ??
      (state.parsedArgs.rating === "negative" ? "negative" : "positive");
    const loggedComment =
      state.submittedPayload?.comment ??
      (typeof state.parsedArgs.comment === "string"
        ? state.parsedArgs.comment
        : undefined);
    const loggedCategory =
      state.submittedPayload?.category ??
      (typeof state.parsedArgs.category === "string"
        ? state.parsedArgs.category
        : undefined);
    return (
      <FeedbackLoggedCard
        rating={loggedRating}
        comment={loggedComment}
        category={loggedCategory}
        className={className}
      />
    );
  }

  if (state.isDismissed && !state.submittedFeedback) {
    return (
      <div
        className={cn("orren-feedback-card orren-feedback-card-muted", className)}
        data-slot="feedback-card"
      >
        <div className="orren-feedback-card-header">
          <span className="orren-feedback-card-title">{state.prompt}</span>
          <span className="orren-question-status-pill orren-question-status-dismissed">
            Skipped
          </span>
        </div>
      </div>
    );
  }

  if (state.submittedFeedback && !state.editing) {
    const submitted = state.submittedFeedback;
    return (
      <FeedbackSubmittedCard
        feedback={submitted}
        canEdit={!state.readOnly && !state.isArchived}
        className={className}
        onEdit={() => {
          state.setRating(submitted.rating);
          state.setComment(submitted.comment ?? "");
          state.setCategory(submitted.category ?? "");
          state.setEditing(true);
        }}
      />
    );
  }

  return (
    <FeedbackFormCard
      prompt={state.prompt}
      categories={state.categories}
      rating={state.rating}
      category={state.category}
      comment={state.comment}
      editing={state.editing}
      isBlockingPending={state.isBlockingPending}
      disabled={state.readOnly || state.isArchived || state.isBusy}
      isBusy={state.isBusy}
      className={className}
      onRatingChange={state.setRating}
      onToggleCategory={(cat) =>
        state.setCategory((prev) => (prev === cat ? "" : cat))
      }
      onCommentChange={state.setComment}
      onCancelEdit={() => state.setEditing(false)}
      onSkip={() => void state.handleSkip()}
      onSubmit={() => void state.handleSubmit()}
    />
  );
}
