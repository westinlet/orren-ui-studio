import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  Pressable,
  Text,
  View,
} from "react-native";
import { isDeniedToolApproval } from "@westinlet/orren-core";
import { useOrren } from "../../context/orren-provider";
import {
  computeToolGroupDurationMs,
  formatToolCallDisplay,
  formatToolGroupSummary,
  formatToolWorkDuration,
  type OrrenFormattedToolCall,
  type OrrenToolCallDisplayStatus,
  type OrrenToolCallFormatter,
} from "../../lib/format-tool-call";
import type { ResolvedOrrenTheme } from "../../theme";
import type { OrrenToolCall, OrrenToolCallsDisplay } from "../../types";
import { OrrenToolCallCard } from "./orren-tool-call-card";

export interface OrrenToolCallGroupProps {
  toolCalls: OrrenToolCall[];
  display?: OrrenToolCallsDisplay;
  /** Explicit tool activity override. Omit to follow the individual calls, independent of turn streaming. */
  isActive?: boolean;
  renderToolCall?: (toolCall: OrrenToolCall) => React.ReactNode;
  formatToolCall?: OrrenToolCallFormatter;
}

function formatLiveCounter(count: number, durationMs: number): string {
  const word = count === 1 ? "tool" : "tools";
  const elapsed = formatToolWorkDuration(durationMs);
  if (elapsed && elapsed !== "<1s") {
    return `${count} ${word} · ${elapsed}`;
  }
  return `${count} ${word}`;
}

function useToolGroupTicker(tickerKey: string) {
  const tickerOpacity = useRef(new Animated.Value(1)).current;
  const tickerTranslateY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    tickerOpacity.setValue(0);
    tickerTranslateY.setValue(5);
    Animated.parallel([
      Animated.timing(tickerOpacity, {
        toValue: 1,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(tickerTranslateY, {
        toValue: 0,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [tickerKey, tickerOpacity, tickerTranslateY]);

  return { tickerOpacity, tickerTranslateY };
}

function ToolCallGroupHeader({
  theme,
  isWorking,
  errorCount,
  expanded,
  featuredFormatted,
  settledSummary,
  liveCounter,
  tickerOpacity,
  tickerTranslateY,
  onToggle,
}: {
  theme: ResolvedOrrenTheme;
  isWorking: boolean;
  errorCount: number;
  expanded: boolean;
  featuredFormatted: OrrenFormattedToolCall | null;
  settledSummary: string;
  liveCounter: string;
  tickerOpacity: Animated.Value;
  tickerTranslateY: Animated.Value;
  onToggle: () => void;
}) {
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      accessibilityLabel={
        isWorking && featuredFormatted ? featuredFormatted.label : settledSummary
      }
      style={{
        flexDirection: "row",
        alignItems: "center",
        alignSelf: "flex-start",
        paddingHorizontal: 2,
        paddingVertical: 4,
        gap: 6,
        maxWidth: "100%",
      }}
    >
      <View
        style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 }}
      >
        {isWorking ? (
          <ActivityIndicator size="small" color={theme.colors.primary} />
        ) : (
          <View
            style={{
              width: 7,
              height: 7,
              borderRadius: 4,
              backgroundColor: errorCount > 0 ? "#ef4444" : "#10b981",
            }}
          />
        )}
        <Animated.View
          style={{
            flexShrink: 1,
            opacity: tickerOpacity,
            transform: [{ translateY: tickerTranslateY }],
          }}
        >
          <Text
            numberOfLines={1}
            style={{
              fontSize: 12.5,
              fontWeight: "500",
              color:
                isWorking || errorCount > 0
                  ? theme.colors.text
                  : theme.colors.mutedText,
              fontFamily: theme.fontFamily,
            }}
          >
            {isWorking && featuredFormatted ? (
              <>
                {featuredFormatted.action}
                {featuredFormatted.detail ? (
                  <Text style={{ fontWeight: "400", color: theme.colors.mutedText }}>
                    {`: ${featuredFormatted.detail}`}
                  </Text>
                ) : null}
                {featuredFormatted.serverLabel ? (
                  <Text style={{ fontWeight: "400", color: theme.colors.mutedText }}>
                    {` · ${featuredFormatted.serverLabel}`}
                  </Text>
                ) : null}
              </>
            ) : (
              settledSummary
            )}
          </Text>
        </Animated.View>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
        {isWorking && (
          <Text style={{ fontSize: 11, color: theme.colors.mutedText }}>
            {liveCounter}
          </Text>
        )}
        <Text style={{ fontSize: 11, color: theme.colors.mutedText }}>
          {expanded ? "▾" : "▸"}
        </Text>
      </View>
    </Pressable>
  );
}

function ToolCallGroupDetails({
  toolCalls,
  mode,
  theme,
  renderToolCall,
  formatToolCall,
}: {
  toolCalls: OrrenToolCall[];
  mode: OrrenToolCallsDisplay;
  theme: ResolvedOrrenTheme;
  renderToolCall?: (toolCall: OrrenToolCall) => React.ReactNode;
  formatToolCall?: OrrenToolCallFormatter;
}) {
  return (
    <View
      style={{
        marginLeft: 6,
        paddingLeft: 10,
        borderLeftWidth: 1.5,
        borderLeftColor: theme.colors.border,
        gap: 6,
      }}
    >
      {toolCalls.map((tc) =>
        renderToolCall ? (
          <React.Fragment key={tc.id}>{renderToolCall(tc)}</React.Fragment>
        ) : (
          <OrrenToolCallCard
            key={tc.id}
            toolCall={tc}
            display={mode}
            formatToolCall={formatToolCall}
          />
        )
      )}
    </View>
  );
}

export function OrrenToolCallGroup({
  toolCalls,
  display,
  isActive = false,
  renderToolCall,
  formatToolCall: explicitFormatter,
}: OrrenToolCallGroupProps) {
  const { config, theme, agentNamesById, formatToolCall: ctxFormatter } =
    useOrren();
  const mode = display ?? config.behavior.toolCallsDisplay;
  const [expanded, setExpanded] = useState(false);

  const hasRunningTool = toolCalls.some((t) => t.status === "running");
  const isWorking = isActive || hasRunningTool;

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    if (!isWorking) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [isWorking]);

  const featuredTool = useMemo(() => {
    for (let i = toolCalls.length - 1; i >= 0; i--) {
      if (toolCalls[i]?.status === "running") return toolCalls[i]!;
    }
    return toolCalls[toolCalls.length - 1];
  }, [toolCalls]);

  const featuredFormatted = useMemo(() => {
    if (!featuredTool) return null;
    const isDenied = isDeniedToolApproval(featuredTool);
    const isErr = Boolean(
      featuredTool.isError || featuredTool.status === "error"
    );
    const status: OrrenToolCallDisplayStatus =
      featuredTool.status === "running"
        ? "running"
        : isDenied
          ? "denied"
          : isErr
            ? "error"
            : "complete";
    return formatToolCallDisplay(
      {
        toolName: featuredTool.name,
        mcpServerName: featuredTool.mcpServerName,
        args: featuredTool.args,
        result: featuredTool.result,
        status,
        agentNamesById,
      },
      explicitFormatter ?? ctxFormatter
    );
  }, [featuredTool, agentNamesById, explicitFormatter, ctxFormatter]);

  const errorCount = useMemo(
    () =>
      toolCalls.reduce(
        (acc, t) =>
          acc +
          (t.isError || t.status === "error" || isDeniedToolApproval(t)
            ? 1
            : 0),
        0
      ),
    [toolCalls]
  );

  const durationMs = useMemo(
    () =>
      computeToolGroupDurationMs(
        toolCalls.map((t) => ({
          durationMs: t.durationMs,
          createdAt: t.createdAt,
          startedAt: t.startedAt,
          finishedAt: t.finishedAt,
          done: t.status !== "running",
        })),
        isWorking ? nowMs : undefined
      ),
    [toolCalls, isWorking, nowMs]
  );

  const tickerKey = isWorking
    ? `live:${featuredTool?.id ?? "none"}:${featuredFormatted?.action ?? ""}`
    : `settled:${toolCalls.length}:${errorCount}`;
  const { tickerOpacity, tickerTranslateY } = useToolGroupTicker(tickerKey);

  if (mode === "hidden" || toolCalls.length === 0) return null;

  const settledSummary = formatToolGroupSummary({
    count: toolCalls.length,
    durationMs,
    errorCount,
  });
  const liveCounter = formatLiveCounter(toolCalls.length, durationMs);

  return (
    <View style={{ gap: 6 }}>
      <ToolCallGroupHeader
        theme={theme}
        isWorking={isWorking}
        errorCount={errorCount}
        expanded={expanded}
        featuredFormatted={featuredFormatted}
        settledSummary={settledSummary}
        liveCounter={liveCounter}
        tickerOpacity={tickerOpacity}
        tickerTranslateY={tickerTranslateY}
        onToggle={() => setExpanded((v) => !v)}
      />

      {expanded && (
        <ToolCallGroupDetails
          toolCalls={toolCalls}
          mode={mode}
          theme={theme}
          renderToolCall={renderToolCall}
          formatToolCall={explicitFormatter}
        />
      )}
    </View>
  );
}
