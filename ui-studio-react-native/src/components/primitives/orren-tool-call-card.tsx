import React, { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import {
  deriveToolApprovalBadge,
  type OrrenToolApprovalBadge,
} from "@westinlet/orren-core";
import { useOrren } from "../../context/orren-provider";
import {
  formatToolCallDisplay,
  type OrrenToolCallDisplayStatus,
  type OrrenToolCallFormatter,
} from "../../lib/format-tool-call";
import type { ResolvedOrrenTheme } from "../../theme";
import type { OrrenToolCall, OrrenToolCallsDisplay } from "../../types";

export interface OrrenToolCallCardProps {
  toolCall: OrrenToolCall;
  display?: OrrenToolCallsDisplay;
  formatToolCall?: OrrenToolCallFormatter;
}

function NativeApprovalBadge({
  badge,
  theme,
}: {
  badge: OrrenToolApprovalBadge;
  theme: ResolvedOrrenTheme;
}) {
  return (
    <View
      style={{
        paddingHorizontal: 6,
        paddingVertical: 1.5,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: badge.isDenied
          ? "rgba(239, 68, 68, 0.35)"
          : badge.isCancelled
            ? theme.colors.border
            : "rgba(16, 185, 129, 0.35)",
        backgroundColor: badge.isDenied
          ? "rgba(239, 68, 68, 0.12)"
          : badge.isCancelled
            ? "rgba(148, 163, 184, 0.14)"
            : "rgba(16, 185, 129, 0.12)",
      }}
    >
      <Text
        style={{
          fontSize: 10,
          fontWeight: "600",
          color: badge.isDenied
            ? "#dc2626"
            : badge.isCancelled
              ? theme.colors.mutedText
              : "#047857",
        }}
      >
        {badge.isApproved ? "✓ " : "⊘ "}
        {badge.label}
      </Text>
    </View>
  );
}

function NativeToolCallDetails({
  toolCall,
  rawToolName,
  isDenied,
  isError,
  theme,
}: {
  toolCall: OrrenToolCall;
  rawToolName: string;
  isDenied: boolean;
  isError: boolean;
  theme: ResolvedOrrenTheme;
}) {
  return (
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
          {rawToolName}
        </Text>
      </View>
      {toolCall.approvalReason ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text style={{ fontSize: 11, fontWeight: "600", color: theme.colors.mutedText }}>
            Reason
          </Text>
          <Text
            selectable
            style={{
              fontSize: 11.5,
              color: theme.colors.text,
              flex: 1,
            }}
          >
            {toolCall.approvalReason}
          </Text>
        </View>
      ) : null}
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
            {isDenied ? "Denial Notice" : isError ? "Error Output" : "Result"}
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
  );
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

  const approvalBadge = deriveToolApprovalBadge(toolCall);
  const isRunning = toolCall.status === "running";
  const isDenied = Boolean(approvalBadge?.isDenied);
  const isError = Boolean(toolCall.isError || toolCall.status === "error" || isDenied);
  const canExpand = mode === "detailed";

  const displayStatus: OrrenToolCallDisplayStatus = isRunning
    ? "running"
    : isDenied
      ? "denied"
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
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          {approvalBadge && (
            <NativeApprovalBadge badge={approvalBadge} theme={theme} />
          )}
          {canExpand && (
            <Text style={{ fontSize: 11, color: theme.colors.mutedText }}>
              {open ? "Hide" : "Details"}
            </Text>
          )}
        </View>
      </Pressable>

      {canExpand && open && (
        <NativeToolCallDetails
          toolCall={toolCall}
          rawToolName={formatted.rawToolName}
          isDenied={isDenied}
          isError={isError}
          theme={theme}
        />
      )}
    </View>
  );
}
