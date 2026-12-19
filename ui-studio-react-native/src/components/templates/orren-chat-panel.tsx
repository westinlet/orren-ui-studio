import React from "react";
import {
  KeyboardAvoidingView,
  Platform,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useOrren } from "../../context/orren-provider";
import type { OrrenToolCall } from "../../types";
import { OrrenChatInput } from "../primitives/orren-chat-input";
import { OrrenMessageList } from "../primitives/orren-message-list";
import { OrrenSessionHeader } from "../primitives/orren-session-header";

export interface OrrenChatPanelProps {
  style?: StyleProp<ViewStyle>;
  hideHeader?: boolean;
  showDrawerButton?: boolean;
  onOpenDrawer?: () => void;
  keyboardVerticalOffset?: number;
  renderToolCall?: (toolCall: OrrenToolCall) => React.ReactNode;
}

export function OrrenChatPanel({
  style,
  hideHeader = false,
  showDrawerButton = false,
  onOpenDrawer,
  keyboardVerticalOffset = 0,
  renderToolCall,
}: OrrenChatPanelProps) {
  const { theme } = useOrren();

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={keyboardVerticalOffset}
      style={[{ flex: 1, backgroundColor: theme.colors.background }, style]}
    >
      {!hideHeader && (
        <OrrenSessionHeader
          showDrawerButton={showDrawerButton}
          onOpenDrawer={onOpenDrawer}
        />
      )}
      <OrrenMessageList renderToolCall={renderToolCall} />
      <OrrenChatInput />
    </KeyboardAvoidingView>
  );
}
