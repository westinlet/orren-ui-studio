import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useOrren } from "../../context/orren-provider";
import type { OrrenTokenUsage, OrrenTokenUsageDisplay } from "../../types";

export interface OrrenTokenBadgeProps {
  usage?: OrrenTokenUsage;
  display?: OrrenTokenUsageDisplay;
}

export function OrrenTokenBadge({ usage, display }: OrrenTokenBadgeProps) {
  const { config, theme } = useOrren();
  const mode = display ?? config.behavior.tokenUsageDisplay;
  const [expanded, setExpanded] = useState(false);

  if (mode === "hidden" || !usage) return null;
  const input = (usage.inputTokens ?? 0) + (usage.cachedInputTokens ?? 0);
  const output = usage.outputTokens ?? 0;
  const total = usage.totalTokens ?? input + output;
  if (!total) return null;

  return (
    <Pressable
      onPress={() => {
        if (mode === "breakdown") setExpanded((v) => !v);
      }}
      style={{
        alignSelf: "flex-start",
        borderRadius: 999,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface,
        paddingHorizontal: 8,
        paddingVertical: 3,
      }}
    >
      <Text
        style={{
          fontSize: 11,
          color: theme.colors.mutedText,
          fontFamily: theme.monoFontFamily,
        }}
      >
        {mode === "breakdown" && expanded
          ? `In ${input.toLocaleString()} · Out ${output.toLocaleString()} · Total ${total.toLocaleString()}`
          : `${total.toLocaleString()} tok`}
      </Text>
    </Pressable>
  );
}
