"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  HelpCircle,
  Loader2,
  MessageSquare,
  SkipForward,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import {
  parseUserQuestionItems,
  type OrrenUserQuestionAnswerItem,
  type OrrenUserQuestionItem,
  type OrrenUserQuestionStatus,
} from "../../types";
import { cn } from "../../lib/utils";

export interface OrrenUserQuestionCardProps {
  questionId?: string;
  toolCallId: string;
  args?: string | Record<string, unknown>;
  result?: string;
  status?: OrrenUserQuestionStatus;
  className?: string;
}

interface ParsedResolvedAnswer {
  questionId?: string;
  question?: string;
  header?: string;
  selectedOptions?: string[];
  otherText?: string;
}

interface ParsedResolvedResult {
  status?: OrrenUserQuestionStatus | "non_interactive_eval";
  answers?: ParsedResolvedAnswer[];
  userMessage?: string;
  message?: string;
}

function parseResolvedResult(raw?: string): ParsedResolvedResult | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ParsedResolvedResult;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function getStatusLabel(status: OrrenUserQuestionStatus): string {
  if (status === "pending") return "Question";
  if (status === "answered") return "Answered";
  if (status === "answered_via_message") return "Replied in chat";
  if (status === "dismissed") return "Skipped";
  return "Cancelled";
}

interface QuestionPendingOptionsProps {
  question: OrrenUserQuestionItem;
  picked: string[];
  otherActive: boolean;
  otherText: string;
  disabled: boolean;
  canQuickSubmitOnEnter: boolean;
  onToggleOption: (q: OrrenUserQuestionItem, label: string) => void;
  onToggleOther: (q: OrrenUserQuestionItem) => void;
  onOtherTextChange: (qId: string, value: string) => void;
  onSubmit: () => void;
}

function QuestionPendingOptions({
  question,
  picked,
  otherActive,
  otherText,
  disabled,
  canQuickSubmitOnEnter,
  onToggleOption,
  onToggleOther,
  onOtherTextChange,
  onSubmit,
}: QuestionPendingOptionsProps) {
  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey && canQuickSubmitOnEnter) {
      e.preventDefault();
      onSubmit();
    }
  };

  return (
    <div className="orren-question-options">
      {question.options.map((opt) => {
        const isSelected = picked.includes(opt.label);
        return (
          <button
            key={opt.label}
            type="button"
            disabled={disabled}
            onClick={() => onToggleOption(question, opt.label)}
            className={cn(
              "orren-question-option",
              isSelected && "orren-question-option-selected"
            )}
            aria-pressed={isSelected}
          >
            <span
              className={cn(
                "orren-question-check",
                question.allowMultiple
                  ? "orren-question-check-box"
                  : "orren-question-check-radio",
                isSelected && "orren-question-check-active"
              )}
              aria-hidden="true"
            >
              {isSelected && <Check size={10} strokeWidth={3} />}
            </span>
            <span className="orren-question-option-content">
              <span className="orren-question-option-label-row">
                <span className="orren-question-option-label">{opt.label}</span>
                {opt.recommended && (
                  <span className="orren-question-recommended-badge">
                    <Sparkles size={10} />
                    Recommended
                  </span>
                )}
              </span>
              {opt.description && (
                <span className="orren-question-option-desc">
                  {opt.description}
                </span>
              )}
            </span>
          </button>
        );
      })}

      {question.options.length > 0 && question.allowOther && (
        <div
          className={cn(
            "orren-question-option orren-question-other-wrap",
            otherActive && "orren-question-option-selected"
          )}
        >
          <button
            type="button"
            disabled={disabled}
            onClick={() => onToggleOther(question)}
            className="orren-question-other-trigger"
            aria-pressed={otherActive}
          >
            <span
              className={cn(
                "orren-question-check",
                question.allowMultiple
                  ? "orren-question-check-box"
                  : "orren-question-check-radio",
                otherActive && "orren-question-check-active"
              )}
              aria-hidden="true"
            >
              {otherActive && <Check size={10} strokeWidth={3} />}
            </span>
            <span className="orren-question-option-label">Other…</span>
          </button>
          {otherActive && (
            <input
              type="text"
              className="orren-question-other-input"
              placeholder="Type your response…"
              value={otherText}
              disabled={disabled}
              onChange={(e) => onOtherTextChange(question.id, e.target.value)}
              onKeyDown={handleInputKeyDown}
              autoFocus
            />
          )}
        </div>
      )}

      {question.options.length === 0 && (
        <input
          type="text"
          className="orren-question-free-input"
          placeholder="Type your answer…"
          value={otherText}
          disabled={disabled}
          onChange={(e) => onOtherTextChange(question.id, e.target.value)}
          onKeyDown={handleInputKeyDown}
        />
      )}
    </div>
  );
}

interface QuestionResolvedSummaryProps {
  effectiveStatus: OrrenUserQuestionStatus;
  userMessage?: string;
  resolvedAnswer?: ParsedResolvedAnswer;
}

function QuestionResolvedSummary({
  effectiveStatus,
  userMessage,
  resolvedAnswer,
}: QuestionResolvedSummaryProps) {
  return (
    <div className="orren-question-resolved-summary">
      {effectiveStatus === "answered_via_message" ? (
        <span className="orren-question-resolved-chip">
          <MessageSquare size={11} />
          <span>{userMessage || "Replied in chat"}</span>
        </span>
      ) : effectiveStatus === "dismissed" ? (
        <span className="orren-question-resolved-muted">Skipped by user</span>
      ) : effectiveStatus === "cancelled" ? (
        <span className="orren-question-resolved-muted">Cancelled</span>
      ) : resolvedAnswer ? (
        <div className="orren-question-resolved-chips">
          {(resolvedAnswer.selectedOptions ?? []).map((opt) => (
            <span key={opt} className="orren-question-resolved-chip">
              <Check size={11} />
              {opt}
            </span>
          ))}
          {resolvedAnswer.otherText && (
            <span className="orren-question-resolved-chip">
              <MessageSquare size={11} />
              {resolvedAnswer.otherText}
            </span>
          )}
        </div>
      ) : (
        <span className="orren-question-resolved-muted">Submitted</span>
      )}
    </div>
  );
}

interface QuestionCardHeaderProps {
  isPending: boolean;
  effectiveStatus: OrrenUserQuestionStatus;
  questions: OrrenUserQuestionItem[];
}

function QuestionCardHeader({
  isPending,
  effectiveStatus,
  questions,
}: QuestionCardHeaderProps) {
  return (
    <div className="orren-question-card-header">
      <div className="orren-question-card-title-group">
        <span className="orren-question-card-icon" aria-hidden="true">
          {isPending ? (
            <HelpCircle size={14} />
          ) : effectiveStatus === "answered" ||
            effectiveStatus === "answered_via_message" ? (
            <CheckCircle2 size={14} />
          ) : (
            <XCircle size={14} />
          )}
        </span>
        <span className="orren-question-card-title">
          {questions.length > 1
            ? `${questions.length} quick questions`
            : questions[0]?.header || "Quick question"}
        </span>
      </div>
      <span
        className={cn(
          "orren-question-status-pill",
          `orren-question-status-${effectiveStatus}`
        )}
      >
        {getStatusLabel(effectiveStatus)}
      </span>
    </div>
  );
}

interface QuestionCardFooterProps {
  questionCount: number;
  disabled: boolean;
  isResolving: boolean;
  hasAnyAnswer: boolean;
  onSkip: () => void;
  onSubmit: () => void;
}

function QuestionCardFooter({
  questionCount,
  disabled,
  isResolving,
  hasAnyAnswer,
  onSkip,
  onSubmit,
}: QuestionCardFooterProps) {
  return (
    <div className="orren-question-card-footer">
      <span className="orren-question-hint">
        Or reply directly in the chat box below
      </span>
      <div className="orren-question-actions">
        <button
          type="button"
          className="orren-question-btn-skip"
          disabled={disabled}
          onClick={onSkip}
        >
          <SkipForward size={12} />
          <span>Skip</span>
        </button>
        <button
          type="button"
          className="orren-question-btn-submit"
          disabled={disabled || !hasAnyAnswer}
          onClick={onSubmit}
        >
          {isResolving ? (
            <Loader2 size={12} className="orren-spin" />
          ) : (
            <Check size={12} />
          )}
          <span>{questionCount > 1 ? "Submit answers" : "Submit"}</span>
        </button>
      </div>
    </div>
  );
}

function useUserQuestionCardState({
  questionId,
  toolCallId,
  args,
  result,
  status: statusProp,
}: Omit<OrrenUserQuestionCardProps, "className">) {
  const {
    readOnly,
    activeSession,
    pendingQuestions,
    resolvingQuestionId,
    resolveUserQuestion,
  } = useOrren();

  const liveRecord = useMemo(
    () =>
      pendingQuestions.find(
        (q) =>
          (questionId && q.questionId === questionId) ||
          q.toolCallId === toolCallId
      ) ?? null,
    [pendingQuestions, questionId, toolCallId]
  );

  const effectiveQuestionId = questionId || liveRecord?.questionId || "";
  const parsedResult = useMemo(() => parseResolvedResult(result), [result]);

  const effectiveStatus: OrrenUserQuestionStatus = useMemo(() => {
    if (liveRecord?.status) return liveRecord.status;
    if (statusProp) return statusProp;
    if (
      parsedResult?.status === "answered" ||
      parsedResult?.status === "answered_via_message" ||
      parsedResult?.status === "dismissed" ||
      parsedResult?.status === "cancelled"
    ) {
      return parsedResult.status;
    }
    return result ? "answered" : "pending";
  }, [liveRecord?.status, statusProp, parsedResult?.status, result]);

  const questions: OrrenUserQuestionItem[] = useMemo(() => {
    if (liveRecord?.questionsJson) {
      const fromLive = parseUserQuestionItems(liveRecord.questionsJson);
      if (fromLive.length > 0) return fromLive;
    }
    return parseUserQuestionItems(args);
  }, [liveRecord?.questionsJson, args]);

  const [selectedByQ, setSelectedByQ] = useState<Record<string, string[]>>({});
  const [otherEnabledByQ, setOtherEnabledByQ] = useState<
    Record<string, boolean>
  >({});
  const [otherTextByQ, setOtherTextByQ] = useState<Record<string, string>>({});

  const isArchived = Boolean(activeSession?.archivedAt);
  const isPending = effectiveStatus === "pending";
  const isResolving = Boolean(
    effectiveQuestionId && resolvingQuestionId === effectiveQuestionId
  );
  const canInteract =
    isPending && !readOnly && !isArchived && Boolean(effectiveQuestionId);

  const toggleOption = (q: OrrenUserQuestionItem, label: string) => {
    if (!canInteract || isResolving) return;
    setSelectedByQ((prev) => {
      const current = prev[q.id] ?? [];
      if (q.allowMultiple) {
        const exists = current.includes(label);
        return {
          ...prev,
          [q.id]: exists
            ? current.filter((x) => x !== label)
            : [...current, label],
        };
      }
      setOtherEnabledByQ((o) => ({ ...o, [q.id]: false }));
      return { ...prev, [q.id]: [label] };
    });
  };

  const toggleOther = (q: OrrenUserQuestionItem) => {
    if (!canInteract || isResolving) return;
    setOtherEnabledByQ((prev) => {
      const next = !prev[q.id];
      if (next && !q.allowMultiple) {
        setSelectedByQ((s) => ({ ...s, [q.id]: [] }));
      }
      return { ...prev, [q.id]: next };
    });
  };

  const hasAnyAnswer = questions.some((q) => {
    const picked = selectedByQ[q.id] ?? [];
    const text = (otherTextByQ[q.id] ?? "").trim();
    if (q.options.length === 0) return text.length > 0;
    return (
      picked.length > 0 || (Boolean(otherEnabledByQ[q.id]) && text.length > 0)
    );
  });

  const handleSubmit = async () => {
    if (!canInteract || isResolving || !hasAnyAnswer) return;
    const answers: OrrenUserQuestionAnswerItem[] = questions.map((q) => {
      const selectedOptions = selectedByQ[q.id] ?? [];
      const rawOther = (otherTextByQ[q.id] ?? "").trim();
      const useOther =
        q.options.length === 0 || Boolean(otherEnabledByQ[q.id]);
      return {
        questionId: q.id,
        selectedOptions,
        ...(useOther && rawOther ? { otherText: rawOther } : {}),
      };
    });
    await resolveUserQuestion(effectiveQuestionId, {
      action: "answer",
      answers,
    });
  };

  const handleSkip = async () => {
    if (!canInteract || isResolving) return;
    await resolveUserQuestion(effectiveQuestionId, { action: "dismiss" });
  };

  return {
    parsedResult,
    effectiveStatus,
    questions,
    selectedByQ,
    otherEnabledByQ,
    otherTextByQ,
    setOtherTextByQ,
    isPending,
    isResolving,
    canInteract,
    hasAnyAnswer,
    toggleOption,
    toggleOther,
    handleSubmit,
    handleSkip,
  };
}

export function OrrenUserQuestionCard({
  questionId,
  toolCallId,
  args,
  result,
  status,
  className,
}: OrrenUserQuestionCardProps) {
  const state = useUserQuestionCardState({
    questionId,
    toolCallId,
    args,
    result,
    status,
  });

  return (
    <div
      className={cn(
        "orren-question-card",
        state.isPending && "orren-question-card-pending",
        state.effectiveStatus === "answered" && "orren-question-card-answered",
        (state.effectiveStatus === "dismissed" ||
          state.effectiveStatus === "cancelled") &&
          "orren-question-card-muted",
        className
      )}
      data-slot="user-question-card"
      data-status={state.effectiveStatus}
    >
      <QuestionCardHeader
        isPending={state.isPending}
        effectiveStatus={state.effectiveStatus}
        questions={state.questions}
      />

      <div className="orren-question-card-body">
        {state.questions.map((q, idx) => (
          <div key={q.id} className="orren-question-block">
            <div className="orren-question-prompt-row">
              {state.questions.length > 1 && (
                <span className="orren-question-num">{idx + 1}.</span>
              )}
              {q.header && state.questions.length > 1 && (
                <span className="orren-question-header-tag">{q.header}</span>
              )}
              <p className="orren-question-prompt">{q.question}</p>
            </div>

            {state.isPending ? (
              <QuestionPendingOptions
                question={q}
                picked={state.selectedByQ[q.id] ?? []}
                otherActive={
                  q.options.length === 0 || Boolean(state.otherEnabledByQ[q.id])
                }
                otherText={state.otherTextByQ[q.id] ?? ""}
                disabled={!state.canInteract || state.isResolving}
                canQuickSubmitOnEnter={
                  state.questions.length === 1 && state.hasAnyAnswer
                }
                onToggleOption={state.toggleOption}
                onToggleOther={state.toggleOther}
                onOtherTextChange={(qId, value) =>
                  state.setOtherTextByQ((prev) => ({ ...prev, [qId]: value }))
                }
                onSubmit={() => void state.handleSubmit()}
              />
            ) : (
              <QuestionResolvedSummary
                effectiveStatus={state.effectiveStatus}
                userMessage={state.parsedResult?.userMessage}
                resolvedAnswer={state.parsedResult?.answers?.find(
                  (a) => a.questionId === q.id
                )}
              />
            )}
          </div>
        ))}
      </div>

      {state.isPending && (
        <QuestionCardFooter
          questionCount={state.questions.length}
          disabled={!state.canInteract || state.isResolving}
          isResolving={state.isResolving}
          hasAnyAnswer={state.hasAnyAnswer}
          onSkip={() => void state.handleSkip()}
          onSubmit={() => void state.handleSubmit()}
        />
      )}
    </div>
  );
}
