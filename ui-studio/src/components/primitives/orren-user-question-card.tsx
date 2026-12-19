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

interface ParsedResolvedResult {
  status?: OrrenUserQuestionStatus | "non_interactive_eval";
  answers?: Array<{
    questionId?: string;
    question?: string;
    header?: string;
    selectedOptions?: string[];
    otherText?: string;
  }>;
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

export function OrrenUserQuestionCard({
  questionId,
  toolCallId,
  args,
  result,
  status: statusProp,
  className,
}: OrrenUserQuestionCardProps) {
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
      // Single select: clear "Other" toggle when selecting a preset option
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
    return picked.length > 0 || (Boolean(otherEnabledByQ[q.id]) && text.length > 0);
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
    await resolveUserQuestion(effectiveQuestionId, {
      action: "dismiss",
    });
  };

  const statusLabel =
    effectiveStatus === "pending"
      ? "Question"
      : effectiveStatus === "answered"
        ? "Answered"
        : effectiveStatus === "answered_via_message"
          ? "Replied in chat"
          : effectiveStatus === "dismissed"
            ? "Skipped"
            : "Cancelled";

  return (
    <div
      className={cn(
        "orren-question-card",
        isPending && "orren-question-card-pending",
        effectiveStatus === "answered" && "orren-question-card-answered",
        (effectiveStatus === "dismissed" || effectiveStatus === "cancelled") &&
          "orren-question-card-muted",
        className
      )}
      data-slot="user-question-card"
      data-status={effectiveStatus}
    >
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
          {statusLabel}
        </span>
      </div>

      <div className="orren-question-card-body">
        {questions.map((q, idx) => {
          const picked = selectedByQ[q.id] ?? [];
          const otherActive =
            q.options.length === 0 || Boolean(otherEnabledByQ[q.id]);
          const otherText = otherTextByQ[q.id] ?? "";
          const resolvedAnswer = parsedResult?.answers?.find(
            (a) => a.questionId === q.id
          );

          return (
            <div key={q.id} className="orren-question-block">
              <div className="orren-question-prompt-row">
                {questions.length > 1 && (
                  <span className="orren-question-num">{idx + 1}.</span>
                )}
                {q.header && questions.length > 1 && (
                  <span className="orren-question-header-tag">{q.header}</span>
                )}
                <p className="orren-question-prompt">{q.question}</p>
              </div>

              {isPending ? (
                <div className="orren-question-options">
                  {q.options.map((opt) => {
                    const isSelected = picked.includes(opt.label);
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        disabled={!canInteract || isResolving}
                        onClick={() => toggleOption(q, opt.label)}
                        className={cn(
                          "orren-question-option",
                          isSelected && "orren-question-option-selected"
                        )}
                        aria-pressed={isSelected}
                      >
                        <span
                          className={cn(
                            "orren-question-check",
                            q.allowMultiple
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
                            <span className="orren-question-option-label">
                              {opt.label}
                            </span>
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

                  {q.options.length > 0 && q.allowOther && (
                    <div
                      className={cn(
                        "orren-question-option orren-question-other-wrap",
                        otherActive && "orren-question-option-selected"
                      )}
                    >
                      <button
                        type="button"
                        disabled={!canInteract || isResolving}
                        onClick={() => toggleOther(q)}
                        className="orren-question-other-trigger"
                        aria-pressed={otherActive}
                      >
                        <span
                          className={cn(
                            "orren-question-check",
                            q.allowMultiple
                              ? "orren-question-check-box"
                              : "orren-question-check-radio",
                            otherActive && "orren-question-check-active"
                          )}
                          aria-hidden="true"
                        >
                          {otherActive && <Check size={10} strokeWidth={3} />}
                        </span>
                        <span className="orren-question-option-label">
                          Other…
                        </span>
                      </button>
                      {otherActive && (
                        <input
                          type="text"
                          className="orren-question-other-input"
                          placeholder="Type your response…"
                          value={otherText}
                          disabled={!canInteract || isResolving}
                          onChange={(e) =>
                            setOtherTextByQ((prev) => ({
                              ...prev,
                              [q.id]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (
                              e.key === "Enter" &&
                              !e.shiftKey &&
                              questions.length === 1 &&
                              hasAnyAnswer
                            ) {
                              e.preventDefault();
                              void handleSubmit();
                            }
                          }}
                          autoFocus
                        />
                      )}
                    </div>
                  )}

                  {q.options.length === 0 && (
                    <input
                      type="text"
                      className="orren-question-free-input"
                      placeholder="Type your answer…"
                      value={otherText}
                      disabled={!canInteract || isResolving}
                      onChange={(e) =>
                        setOtherTextByQ((prev) => ({
                          ...prev,
                          [q.id]: e.target.value,
                        }))
                      }
                      onKeyDown={(e) => {
                        if (
                          e.key === "Enter" &&
                          !e.shiftKey &&
                          questions.length === 1 &&
                          hasAnyAnswer
                        ) {
                          e.preventDefault();
                          void handleSubmit();
                        }
                      }}
                    />
                  )}
                </div>
              ) : (
                <div className="orren-question-resolved-summary">
                  {effectiveStatus === "answered_via_message" ? (
                    <span className="orren-question-resolved-chip">
                      <MessageSquare size={11} />
                      <span>
                        {parsedResult?.userMessage || "Replied in chat"}
                      </span>
                    </span>
                  ) : effectiveStatus === "dismissed" ? (
                    <span className="orren-question-resolved-muted">
                      Skipped by user
                    </span>
                  ) : effectiveStatus === "cancelled" ? (
                    <span className="orren-question-resolved-muted">
                      Cancelled
                    </span>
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
                    <span className="orren-question-resolved-muted">
                      Submitted
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {isPending && (
        <div className="orren-question-card-footer">
          <span className="orren-question-hint">
            Or reply directly in the chat box below
          </span>
          <div className="orren-question-actions">
            <button
              type="button"
              className="orren-question-btn-skip"
              disabled={!canInteract || isResolving}
              onClick={() => void handleSkip()}
            >
              <SkipForward size={12} />
              <span>Skip</span>
            </button>
            <button
              type="button"
              className="orren-question-btn-submit"
              disabled={!canInteract || isResolving || !hasAnyAnswer}
              onClick={() => void handleSubmit()}
            >
              {isResolving ? (
                <Loader2 size={12} className="orren-spin" />
              ) : (
                <Check size={12} />
              )}
              <span>
                {questions.length > 1 ? "Submit answers" : "Submit"}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
