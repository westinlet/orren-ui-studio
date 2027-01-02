import React, { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useOrren } from "../../context/orren-provider";
import type { ResolvedOrrenTheme } from "../../theme";
import type { OrrenTaskPlanStep } from "../../types";

function getSummaryText(
  steps: readonly OrrenTaskPlanStep[],
  isStreaming: boolean
): string {
  const active = steps.filter((s) => s.status === "in_progress");
  if (active.length > 0) {
    const first = active[0]!;
    const label = isStreaming ? first.activeForm || first.title : first.title;
    return active.length > 1 ? `${label} (+${active.length - 1})` : label;
  }
  const failed = steps.find((s) => s.status === "failed");
  if (failed) return failed.title;
  const pending = steps.find((s) => s.status === "pending");
  if (pending) return pending.title;
  return "Completed";
}

function getStepGlyph(step: OrrenTaskPlanStep, isStreaming: boolean): {
  glyph: string;
  color: string;
} {
  switch (step.status) {
    case "completed":
      return { glyph: "✓", color: "#10b981" };
    case "in_progress":
      return isStreaming
        ? { glyph: "●", color: "#3b82f6" }
        : { glyph: "⏸", color: "#d97706" };
    case "failed":
      return { glyph: "✕", color: "#ef4444" };
    case "skipped":
      return { glyph: "−", color: "#9ca3af" };
    default:
      return { glyph: "○", color: "#9ca3af" };
  }
}

function TaskPlanHeader({
  theme,
  isStreaming,
  hasInProgress,
  hasFailed,
  allDone,
  doneCount,
  totalCount,
  summaryText,
  expanded,
  onToggle,
  onDismiss,
}: {
  theme: ResolvedOrrenTheme;
  isStreaming: boolean;
  hasInProgress: boolean;
  hasFailed: boolean;
  allDone: boolean;
  doneCount: number;
  totalCount: number;
  summaryText: string;
  expanded: boolean;
  onToggle: () => void;
  onDismiss: () => void;
}) {
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingHorizontal: 12,
        paddingVertical: 8,
        gap: 8,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          flex: 1,
          minWidth: 0,
        }}
      >
        {isStreaming && hasInProgress ? (
          <ActivityIndicator size="small" color={theme.colors.primary} />
        ) : (
          <Text
            style={{
              fontSize: 12,
              fontWeight: "700",
              color: allDone
                ? "#10b981"
                : hasFailed
                  ? "#ef4444"
                  : hasInProgress
                    ? "#d97706"
                    : theme.colors.mutedText,
            }}
          >
            {allDone ? "✓" : hasFailed ? "!" : hasInProgress ? "⏸" : "≡"}
          </Text>
        )}
        <Text
          style={{
            fontSize: 12,
            fontWeight: "600",
            color: theme.colors.text,
          }}
        >
          {doneCount}/{totalCount}
        </Text>
        <Text
          numberOfLines={1}
          style={{
            fontSize: 12,
            color: theme.colors.mutedText,
            flex: 1,
          }}
        >
          {summaryText}
        </Text>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Text style={{ fontSize: 11.5, color: theme.colors.mutedText }}>
          {expanded ? "Hide" : "Show"}
        </Text>
        <Pressable
          onPress={onDismiss}
          accessibilityLabel="Dismiss task plan"
          hitSlop={6}
        >
          <Text style={{ fontSize: 12, color: theme.colors.mutedText }}>
            ✕
          </Text>
        </Pressable>
      </View>
    </Pressable>
  );
}

function TaskPlanStepList({
  steps,
  explanation,
  isStreaming,
  theme,
}: {
  steps: readonly OrrenTaskPlanStep[];
  explanation?: string | null;
  isStreaming: boolean;
  theme: ResolvedOrrenTheme;
}) {
  return (
    <View
      style={{
        borderTopWidth: 1,
        borderTopColor: theme.colors.border,
        backgroundColor: theme.colors.background,
        paddingHorizontal: 12,
        paddingVertical: 8,
        gap: 6,
      }}
    >
      {explanation ? (
        <Text
          style={{
            fontSize: 11.5,
            color: theme.colors.mutedText,
            marginBottom: 2,
          }}
        >
          {explanation}
        </Text>
      ) : null}
      {steps.map((step, idx) => {
        const isStepActive = step.status === "in_progress";
        const isStepDone =
          step.status === "completed" || step.status === "skipped";
        const { glyph, color } = getStepGlyph(step, isStreaming);
        const label =
          isStepActive && isStreaming && step.activeForm
            ? step.activeForm
            : step.title;
        return (
          <View
            key={`${idx}-${step.title}`}
            style={{
              flexDirection: "row",
              alignItems: "flex-start",
              gap: 8,
            }}
          >
            {isStepActive && isStreaming ? (
              <ActivityIndicator
                size="small"
                color={theme.colors.primary}
                style={{ marginTop: 1 }}
              />
            ) : (
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "600",
                  color:
                    isStepActive && isStreaming ? theme.colors.primary : color,
                  width: 14,
                  textAlign: "center",
                }}
              >
                {glyph}
              </Text>
            )}
            <Text
              style={{
                flex: 1,
                fontSize: 12.5,
                fontWeight: isStepActive ? "600" : "400",
                color:
                  step.status === "failed"
                    ? "#ef4444"
                    : isStepDone
                      ? theme.colors.mutedText
                      : theme.colors.text,
                textDecorationLine: isStepDone ? "line-through" : "none",
              }}
            >
              {label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

export function OrrenTaskPlanTray() {
  const { config, taskPlan, isStreaming, activeSessionId, theme } = useOrren();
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
  const summaryText = getSummaryText(steps, isStreaming);

  const borderColor = allDone
    ? "#10b981"
    : hasFailed && !isStreaming
      ? "#ef4444"
      : theme.colors.border;

  return (
    <View
      style={{
        marginHorizontal: 12,
        marginBottom: 6,
        borderRadius: theme.radiusSm,
        borderWidth: 1,
        borderColor,
        backgroundColor: theme.colors.surface,
        overflow: "hidden",
      }}
    >
      <TaskPlanHeader
        theme={theme}
        isStreaming={isStreaming}
        hasInProgress={hasInProgress}
        hasFailed={hasFailed}
        allDone={allDone}
        doneCount={doneCount}
        totalCount={totalCount}
        summaryText={summaryText}
        expanded={expanded}
        onToggle={() => setExpanded((v) => !v)}
        onDismiss={() => {
          setDismissedBySession((prev) => ({
            ...prev,
            [sessionKey]: taskPlan.updatedAt,
          }));
          setExpanded(false);
        }}
      />

      {expanded && (
        <TaskPlanStepList
          steps={steps}
          explanation={taskPlan.explanation}
          isStreaming={isStreaming}
          theme={theme}
        />
      )}
    </View>
  );
}
