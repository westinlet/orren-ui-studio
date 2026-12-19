import React from "react";
import { Pressable, Text, View } from "react-native";
import { useOrren } from "../../context/orren-provider";
import { OrrenChatInput } from "./orren-chat-input";

export function OrrenChatStart() {
  const { config, theme, sendMessage, readOnly } = useOrren();

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.colors.background,
        justifyContent: "center",
        paddingHorizontal: 16,
        gap: 16,
      }}
    >
      <View style={{ alignItems: "center", gap: 6, paddingHorizontal: 12 }}>
        <Text
          style={{
            fontSize: 22,
            fontWeight: "700",
            color: theme.colors.text,
            textAlign: "center",
            fontFamily: theme.fontFamily,
          }}
        >
          {config.identity.welcomeTitle}
        </Text>
        {config.identity.welcomeSubtitle ? (
          <Text
            style={{
              fontSize: 14.5,
              color: theme.colors.mutedText,
              textAlign: "center",
              lineHeight: 20,
              fontFamily: theme.fontFamily,
            }}
          >
            {config.identity.welcomeSubtitle}
          </Text>
        ) : null}
      </View>

      <OrrenChatInput />

      {!readOnly && config.identity.starterPrompts.length > 0 && (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: 8,
          }}
        >
          {config.identity.starterPrompts.map((prompt) => (
            <Pressable
              key={prompt}
              onPress={() => void sendMessage(prompt)}
              style={{
                borderRadius: theme.radius,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface,
                paddingHorizontal: 12,
                paddingVertical: 8,
              }}
            >
              <Text style={{ fontSize: 13, color: theme.colors.text }}>
                {prompt}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}
