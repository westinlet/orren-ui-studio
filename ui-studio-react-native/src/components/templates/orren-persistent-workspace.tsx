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
import {
  OrrenPersistentAgentList,
  OrrenPersistentHeader,
} from "../primitives/orren-persistent";
import { OrrenChatPanel } from "./orren-chat-panel";

export interface OrrenPersistentWorkspaceProps {
  style?: StyleProp<ViewStyle>;
  hideHeader?: boolean;
  /** Optional custom renderer for the agent's live computer screen (e.g. using react-native-webview). */
  renderComputerViewer?: () => React.ReactNode;
  renderToolCall?: (toolCall: OrrenToolCall) => React.ReactNode;
}

export function OrrenPersistentWorkspace({
  style,
  hideHeader = false,
  renderComputerViewer,
  renderToolCall,
}: OrrenPersistentWorkspaceProps) {
  const { width } = useWindowDimensions();
  const { theme, persistentAgents, selectedAgentId } = useOrren();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [screenOpen, setScreenOpen] = useState(false);

  const isTablet = width >= 768;
  const current = persistentAgents.find((a) => a.agentId === selectedAgentId);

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
      {isTablet && (
        <View style={{ width: 260 }}>
          <OrrenPersistentAgentList />
        </View>
      )}

      <View style={{ flex: 1 }}>
        {!hideHeader && (
          <OrrenPersistentHeader
            displayNumber={current?.displayNumber}
            screenOpen={screenOpen}
            onToggleScreen={
              renderComputerViewer ? () => setScreenOpen((v) => !v) : undefined
            }
            showDrawerButton={!isTablet}
            onOpenDrawer={() => setDrawerOpen(true)}
          />
        )}

        {screenOpen && renderComputerViewer ? (
          <View style={{ flex: 1 }}>{renderComputerViewer()}</View>
        ) : (
          <OrrenChatPanel hideHeader renderToolCall={renderToolCall} />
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
            <OrrenPersistentAgentList
              onSelectAgent={() => setDrawerOpen(false)}
            />
          </SafeAreaView>
        </Modal>
      )}
    </View>
  );
}
