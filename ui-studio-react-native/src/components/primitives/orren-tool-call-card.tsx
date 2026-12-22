import React, { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useOrren } from "../../context/orren-provider";
import {
  formatToolCallDisplay,
  type OrrenToolCallDisplayStatus,
  type OrrenToolCallFormatter,
} from "../../lib/format-tool-call";
import type { OrrenToolCall, OrrenToolCallsDisplay } from "../../types";

export interface OrrenToolCallCardProps {
  toolCall: OrrenToolCall;
  display?: OrrenToolCallsDisplay;
  formatToolCall?: OrrenToolCallFormatter;
}

export function OrrenToolCallCard({
  toolCall,
  display,
  formatToolCall: explicitFormatter,
}: OrrenToolCallCardProps) {
  const { config, theme, agentNamesById, formatToolCall: ctxFormatter } =
    useOrren();
  const mode = display ?? config.behavior.toolCallsDisplay;
  const [open, setOpen] = useState(false);

  const isRunning = toolCall.status === "running";
  const isError = Boolean(toolCall.isError || toolCall.status === "error");
  const canExpand = mode === "detailed";

  const displayStatus: OrrenToolCallDisplayStatus = isRunning
    ? "running"
    : isError
      ? "error"
      : "complete";

  const formatted = useMemo(
    () =>
      formatToolCallDisplay(
        {
          toolName: toolCall.name,
          mcpServerName: toolCall.mcpServerName,
          args: toolCall.args,
          result: toolCall.result,
          status: displayStatus,
          agentNamesById,
        },
        explicitFormatter ?? ctxFormatter
      ),
    [
      toolCall.name,
      toolCall.mcpServerName,
      toolCall.args,
      toolCall.result,
      displayStatus,
      agentNamesById,
      explicitFormatter,
      ctxFormatter,
    ]
  );

  if (mode === "hidden") return null;

  return (
    <View
      style={{
        borderRadius: theme.radiusSm,
        borderWidth: 1,
        borderColor: isError ? "#ef4444" : theme.colors.border,
        backgroundColor: theme.colors.toolSurfaceBg,
        overflow: "hidden",
      }}
    >
      <Pressable
        disabled={!canExpand}
        onPress={() => setOpen((v) => !v)}
        accessibilityLabel={formatted.label}
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 10,
          paddingVertical: 7,
          gap: 8,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
          {isRunning ? (
            <ActivityIndicator size="small" color={theme.colors.primary} />
          ) : (
            <View
              style={{
                width: 7,
                height: 7,
                borderRadius: 4,
                backgroundColor: isError ? "#ef4444" : "#10b981",
              }}
            />
          )}
          <Text
            numberOfLines={1}
            style={{
              fontSize: 12.5,
              fontWeight: "500",
              color: theme.colors.text,
              fontFamily: theme.fontFamily,
              flex: 1,
            }}
          >
            {formatted.action}
            {formatted.detail ? (
              <Text style={{ fontWeight: "400", color: theme.colors.mutedText }}>
                {`: ${formatted.detail}`}
              </Text>
            ) : null}
            {formatted.serverLabel ? (
              <Text style={{ fontWeight: "400", color: theme.colors.mutedText }}>
                {` · ${formatted.serverLabel}`}
              </Text>
            ) : null}
          </Text>
        </View>
        {canExpand && (
          <Text style={{ fontSize: 11, color: theme.colors.mutedText }}>
            {open ? "Hide" : "Details"}
          </Text>
        )}
      </Pressable>

      {canExpand && open && (
        <View
          style={{
            borderTopWidth: 1,
            borderTopColor: theme.colors.border,
            padding: 10,
            gap: 8,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={{ fontSize: 11, fontWeight: "600", color: theme.colors.mutedText }}>
              Tool
            </Text>
            <Text
              selectable
              style={{
                fontSize: 11,
                color: theme.colors.mutedText,
                fontFamily: theme.monoFontFamily,
              }}
            >
              {formatted.rawToolName}
            </Text>
          </View>
          {toolCall.args && (
            <View style={{ gap: 4 }}>
              <Text style={{ fontSize: 11, fontWeight: "600", color: theme.colors.mutedText }}>
                Arguments
              </Text>
              <Text
                selectable
                style={{
                  fontSize: 11.5,
                  color: theme.colors.text,
                  fontFamily: theme.monoFontFamily,
                }}
              >
                {JSON.stringify(toolCall.args, null, 2)}
              </Text>
            </View>
          )}
          {toolCall.result !== undefined && (
            <View style={{ gap: 4 }}>
              <Text style={{ fontSize: 11, fontWeight: "600", color: theme.colors.mutedText }}>
                Result
              </Text>
              <Text
                selectable
                style={{
                  fontSize: 11.5,
                  color: isError ? "#ef4444" : theme.colors.text,
                  fontFamily: theme.monoFontFamily,
                }}
              >
                {toolCall.result}
              </Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
}
