import React, { useState } from "react";
import {
  Modal,
  Pressable,
  SafeAreaView,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useOrren } from "../../context/orren-provider";
import type { OrrenToolCall } from "../../types";
import { OrrenChatPanel } from "./orren-chat-panel";

export interface OrrenFloatingWidgetProps {
  launcherLabel?: string;
  buttonStyle?: StyleProp<ViewStyle>;
  renderToolCall?: (toolCall: OrrenToolCall) => React.ReactNode;
}

export function OrrenFloatingWidget({
  launcherLabel,
  buttonStyle,
  renderToolCall,
}: OrrenFloatingWidgetProps) {
  const { config, theme } = useOrren();
  const [open, setOpen] = useState(false);

  const label = launcherLabel || config.identity.launcherLabel || "Chat";

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[
          {
            position: "absolute",
            right: 18,
            bottom: 24,
            borderRadius: 999,
            backgroundColor: theme.colors.primary,
            paddingHorizontal: 18,
            paddingVertical: 13,
            shadowColor: "#000",
            shadowOpacity: 0.2,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 3 },
            elevation: 6,
          },
          buttonStyle,
        ]}
      >
        <Text
          style={{
            fontSize: 14,
            fontWeight: "700",
            color: theme.colors.primaryForeground,
          }}
        >
          {label}
        </Text>
      </Pressable>

      <Modal
        visible={open}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setOpen(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "flex-end",
              paddingHorizontal: 14,
              paddingVertical: 8,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.border,
              backgroundColor: theme.colors.surface,
            }}
          >
            <Pressable onPress={() => setOpen(false)}>
              <Text
                style={{
                  fontSize: 14,
                  fontWeight: "600",
                  color: theme.colors.primary,
                }}
              >
                Close
              </Text>
            </Pressable>
          </View>
          <OrrenChatPanel renderToolCall={renderToolCall} />
        </SafeAreaView>
      </Modal>
    </>
  );
}
