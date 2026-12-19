import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useOrren } from "../../context/orren-provider";
import type { OrrenReasoningDisplay } from "../../types";

export interface OrrenReasoningBlockProps {
  reasoning: string;
  display?: OrrenReasoningDisplay;
}

export function OrrenReasoningBlock({
  reasoning,
  display,
}: OrrenReasoningBlockProps) {
  const { config, theme } = useOrren();
  const mode = display ?? config.behavior.reasoningDisplay;
  const [expanded, setExpanded] = useState(mode === "expanded");

  if (mode === "hidden" || !reasoning.trim()) return null;

  return (
    <View
      style={{
        borderRadius: theme.radiusSm,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.toolSurfaceBg,
        overflow: "hidden",
      }}
    >
      <Pressable
        onPress={() => setExpanded((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel="Toggle reasoning"
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 10,
          paddingVertical: 7,
        }}
      >
        <Text
          style={{
            fontSize: 12,
            fontWeight: "600",
            color: theme.colors.mutedText,
            fontFamily: theme.fontFamily,
          }}
        >
          Reasoning
        </Text>
        <Text style={{ fontSize: 11, color: theme.colors.mutedText }}>
          {expanded ? "Hide" : "Show"}
        </Text>
      </Pressable>
      {expanded && (
        <View
          style={{
            paddingHorizontal: 10,
            paddingBottom: 10,
            borderTopWidth: 1,
            borderTopColor: theme.colors.border,
            paddingTop: 8,
          }}
        >
          <Text
            selectable
            style={{
              fontSize: 12.5,
              lineHeight: 18,
              color: theme.colors.mutedText,
              fontFamily: theme.fontFamily,
            }}
          >
            {reasoning}
          </Text>
        </View>
      )}
    </View>
  );
}
