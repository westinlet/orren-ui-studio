"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  ListChecks,
  Loader2,
  Minus,
  Pause,
  PauseCircle,
  X,
  XCircle,
} from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import type { OrrenTaskPlanStep } from "../../types";
import { cn } from "../../lib/utils";

export interface OrrenTaskPlanTrayProps {
  className?: string;
}

function getCollapsedSummaryText(
  steps: readonly OrrenTaskPlanStep[],
  isRunning: boolean
): string {
  const activeSteps = steps.filter((s) => s.status === "in_progress");
  if (activeSteps.length > 0) {
    const first = activeSteps[0]!;
    const label = isRunning ? first.activeForm || first.title : first.title;
    return activeSteps.length > 1
      ? `${label} (+${activeSteps.length - 1})`
      : label;
  }
  const failedStep = steps.find((s) => s.status === "failed");
  if (failedStep) {
    return failedStep.title;
  }
  const nextPending = steps.find((s) => s.status === "pending");
  if (nextPending) {
    return nextPending.title;
  }
  return "Completed";
}

export function OrrenTaskPlanTray({ className }: OrrenTaskPlanTrayProps) {
  const { config, taskPlan, isRunning, activeSessionId } = useOrren();
  const [expanded, setExpanded] = useState(false);
  const [dismissedBySession, setDismissedBySession] = useState<
    Record<string, number>
  >({});

  if (config.behavior.showTaskPlan === false) return null;
  if (!taskPlan || taskPlan.steps.length === 0) return null;

  const sessionKey = activeSessionId ?? "none";
  if (dismissedBySession[sessionKey] === taskPlan.updatedAt) return null;

  const steps = taskPlan.steps;
  const totalCount = steps.length;
  const doneCount = steps.filter(
    (s) => s.status === "completed" || s.status === "skipped"
  ).length;
  const hasInProgress = steps.some((s) => s.status === "in_progress");
  const hasFailed = steps.some((s) => s.status === "failed");
  const allDone = doneCount === totalCount && !hasFailed;
  const summaryText = getCollapsedSummaryText(steps, isRunning);

  const renderHeaderIcon = () => {
    if (isRunning && hasInProgress) {
      return (
        <Loader2
          size={13}
          className="orren-plan-header-icon orren-plan-icon-active orren-spin"
        />
      );
    }
    if (allDone) {
      return (
        <CheckCircle2
          size={13}
          className="orren-plan-header-icon orren-plan-icon-done"
        />
      );
    }
    if (hasFailed && !isRunning) {
      return (
        <AlertCircle
          size={13}
          className="orren-plan-header-icon orren-plan-icon-failed"
        />
      );
    }
    if (!isRunning && hasInProgress) {
      return (
        <PauseCircle
          size={13}
          className="orren-plan-header-icon orren-plan-icon-paused"
        />
      );
    }
    return <ListChecks size={13} className="orren-plan-header-icon" />;
  };

  const renderStepIcon = (step: OrrenTaskPlanStep) => {
    switch (step.status) {
      case "completed":
        return (
          <span className="orren-plan-step-icon orren-plan-step-icon-done">
            <Check size={11} strokeWidth={2.5} />
          </span>
        );
      case "in_progress":
        return isRunning ? (
          <span className="orren-plan-step-icon orren-plan-step-icon-active">
            <Loader2 size={11} className="orren-spin" />
          </span>
        ) : (
          <span className="orren-plan-step-icon orren-plan-step-icon-paused">
            <Pause size={10} />
          </span>
        );
      case "failed":
        return (
          <span className="orren-plan-step-icon orren-plan-step-icon-failed">
            <XCircle size={12} />
          </span>
        );
      case "skipped":
        return (
          <span className="orren-plan-step-icon orren-plan-step-icon-skipped">
            <Minus size={11} />
          </span>
        );
      default:
        return (
          <span className="orren-plan-step-icon orren-plan-step-icon-pending">
            <Circle size={10} />
          </span>
        );
    }
  };

  return (
    <div
      className={cn(
        "orren-plan-tray",
        allDone && "orren-plan-tray-done",
        hasFailed && !isRunning && "orren-plan-tray-failed",
        className
      )}
      role="region"
      aria-label="Task plan"
    >
      <div className="orren-plan-header">
        <button
          type="button"
          className="orren-plan-toggle-btn"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
        >
          {renderHeaderIcon()}
          <span className="orren-plan-count">
            {doneCount}/{totalCount}
          </span>
          <span className="orren-plan-summary">{summaryText}</span>
        </button>

        <div className="orren-plan-header-actions">
          <button
            type="button"
            className="orren-plan-icon-btn"
            aria-label={expanded ? "Collapse task plan" : "Expand task plan"}
            title={expanded ? "Collapse" : "Expand"}
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
          </button>
          <button
            type="button"
            className="orren-plan-icon-btn"
            aria-label="Dismiss task plan"
            title="Dismiss"
            onClick={() => {
              setDismissedBySession((prev) => ({
                ...prev,
                [sessionKey]: taskPlan.updatedAt,
              }));
              setExpanded(false);
            }}
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="orren-plan-body">
          {taskPlan.explanation && (
            <div className="orren-plan-explanation">{taskPlan.explanation}</div>
          )}
          <div className="orren-plan-list" role="list">
            {steps.map((step, idx) => {
              const isStepActive = step.status === "in_progress";
              const isStepDone =
                step.status === "completed" || step.status === "skipped";
              const label =
                isStepActive && isRunning && step.activeForm
                  ? step.activeForm
                  : step.title;
              return (
                <div
                  key={`${idx}-${step.title}`}
                  role="listitem"
                  className={cn(
                    "orren-plan-step",
                    isStepActive && "orren-plan-step-active",
                    isStepDone && "orren-plan-step-done",
                    step.status === "failed" && "orren-plan-step-failed"
                  )}
                >
                  {renderStepIcon(step)}
                  <span className="orren-plan-step-text">{label}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
