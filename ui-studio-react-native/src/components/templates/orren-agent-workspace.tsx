import React, { useState } from "react";
import {
  Modal,
  Pressable,
  SafeAreaView,
  Text,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useOrren } from "../../context/orren-provider";
import type { OrrenToolCall } from "../../types";
import { OrrenAgentList } from "../primitives/orren-agent-list";
import { OrrenChatStart } from "../primitives/orren-chat-start";
import { OrrenSessionHeader } from "../primitives/orren-session-header";
import { OrrenSessionList } from "../primitives/orren-session-list";
import { OrrenChatPanel } from "./orren-chat-panel";

export interface OrrenAgentWorkspaceProps {
  style?: StyleProp<ViewStyle>;
  keyboardVerticalOffset?: number;
  renderToolCall?: (toolCall: OrrenToolCall) => React.ReactNode;
}

export function OrrenAgentWorkspace({
  style,
  keyboardVerticalOffset = 0,
  renderToolCall,
}: OrrenAgentWorkspaceProps) {
  const { width } = useWindowDimensions();
  const { config, theme, agents, activeSessionId, steps } = useOrren();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const isTablet = width >= 768;
  const showAgentPanel =
    Boolean(config.behavior.allowAgentSelection) &&
    agents.length > 1 &&
    (config.behavior.agentSelectionMode === "panel" ||
      config.behavior.agentSelectionMode === "both");

  const showCenteredStart =
    Boolean(config.layout.centeredStart) && !activeSessionId && steps.length === 0;

  const sidebarContent = (
    <View style={{ flex: 1 }}>
      {showAgentPanel && (
        <View
          style={{
            padding: 10,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.border,
          }}
        >
          <OrrenAgentList onSelectAgent={() => setDrawerOpen(false)} />
        </View>
      )}
      <OrrenSessionList onSelectSession={() => setDrawerOpen(false)} />
    </View>
  );

  return (
    <View
      style={[
        {
          flex: 1,
          flexDirection: isTablet ? "row" : "column",
          backgroundColor: theme.colors.background,
        },
        style,
      ]}
    >
      {isTablet && <View style={{ width: 280 }}>{sidebarContent}</View>}

      <View style={{ flex: 1 }}>
        {showCenteredStart ? (
          <View style={{ flex: 1 }}>
            <OrrenSessionHeader
              showDrawerButton={!isTablet}
              onOpenDrawer={() => setDrawerOpen(true)}
            />
            <OrrenChatStart />
          </View>
        ) : (
          <OrrenChatPanel
            showDrawerButton={!isTablet}
            onOpenDrawer={() => setDrawerOpen(true)}
            keyboardVerticalOffset={keyboardVerticalOffset}
            renderToolCall={renderToolCall}
          />
        )}
      </View>

      {!isTablet && (
        <Modal
          visible={drawerOpen}
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setDrawerOpen(false)}
        >
          <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.surface }}>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "flex-end",
                paddingHorizontal: 14,
                paddingTop: 10,
              }}
            >
              <Pressable onPress={() => setDrawerOpen(false)}>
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
            {sidebarContent}
          </SafeAreaView>
        </Modal>
      )}
    </View>
  );
}
