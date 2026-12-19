import React, { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useOrren } from "../../context/orren-provider";
import type { OrrenToolCall, OrrenToolCallsDisplay } from "../../types";

export interface OrrenToolCallCardProps {
  toolCall: OrrenToolCall;
  display?: OrrenToolCallsDisplay;
}

export function OrrenToolCallCard({
  toolCall,
  display,
}: OrrenToolCallCardProps) {
  const { config, theme } = useOrren();
  const mode = display ?? config.behavior.toolCallsDisplay;
  const [open, setOpen] = useState(false);

  if (mode === "hidden") return null;

  const isRunning = toolCall.status === "running";
  const isError = Boolean(toolCall.isError || toolCall.status === "error");
  const canExpand = mode === "detailed";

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
              fontWeight: "600",
              color: theme.colors.text,
              fontFamily: theme.monoFontFamily,
              flex: 1,
            }}
          >
            {toolCall.name}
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
