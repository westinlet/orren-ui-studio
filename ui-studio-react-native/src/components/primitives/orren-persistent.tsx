import React, { useEffect } from "react";
import { FlatList, Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useOrren } from "../../context/orren-provider";
import { OrrenSessionHeader } from "./orren-session-header";

export interface OrrenPersistentHeaderProps {
  style?: StyleProp<ViewStyle>;
  displayNumber?: number;
  screenOpen?: boolean;
  onToggleScreen?: () => void;
  onOpenDrawer?: () => void;
  showDrawerButton?: boolean;
}

export function OrrenPersistentHeader({
  style,
  displayNumber,
  screenOpen,
  onToggleScreen,
  onOpenDrawer,
  showDrawerButton,
}: OrrenPersistentHeaderProps) {
  const { theme } = useOrren();

  return (
    <OrrenSessionHeader
      style={style}
      onOpenDrawer={onOpenDrawer}
      showDrawerButton={showDrawerButton}
      rightSlot={
        onToggleScreen ? (
          <Pressable
            onPress={onToggleScreen}
            style={{
              borderRadius: theme.radiusSm,
              borderWidth: 1,
              borderColor: screenOpen ? theme.colors.primary : theme.colors.border,
              backgroundColor: screenOpen
                ? theme.colors.primary
                : theme.colors.background,
              paddingHorizontal: 10,
              paddingVertical: 5,
            }}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: "600",
                color: screenOpen
                  ? theme.colors.primaryForeground
                  : theme.colors.text,
              }}
            >
              {displayNumber ? `Display :${displayNumber}` : "Screen"}
            </Text>
          </Pressable>
        ) : null
      }
    />
  );
}

export interface OrrenPersistentAgentListProps {
  style?: StyleProp<ViewStyle>;
  onSelectAgent?: (agentId: string, sessionId?: string) => void;
}

export function OrrenPersistentAgentList({
  style,
  onSelectAgent,
}: OrrenPersistentAgentListProps) {
  const {
    client,
    persistentAgents,
    refreshPersistentAgents,
    selectedAgentId,
    selectAgent,
    selectSession,
    theme,
  } = useOrren();

  useEffect(() => {
    void refreshPersistentAgents();
  }, [refreshPersistentAgents]);

  return (
    <View
      style={[
        {
          flex: 1,
          backgroundColor: theme.colors.surface,
          padding: 12,
          gap: 8,
        },
        style,
      ]}
    >
      <Text style={{ fontSize: 14, fontWeight: "700", color: theme.colors.text }}>
        Persistent Agents
      </Text>
      <FlatList
        data={persistentAgents}
        keyExtractor={(item) => item.agentId}
        contentContainerStyle={{ gap: 8 }}
        ListEmptyComponent={
          <Text style={{ fontSize: 13, color: theme.colors.mutedText }}>
            No persistent agents available.
          </Text>
        }
        renderItem={({ item }) => {
          const active = item.agentId === selectedAgentId;
          return (
            <Pressable
              onPress={() => {
                void (async () => {
                  let targetSessionId = item.sessionId;
                  if (!targetSessionId) {
                    try {
                      const opened = await client.openPersistentAgent(item.agentId);
                      targetSessionId = opened.session._id;
                      void refreshPersistentAgents();
                    } catch {
                      // fall through to selectAgent
                    }
                  }
                  await selectAgent(item.agentId);
                  if (targetSessionId) {
                    await selectSession(targetSessionId);
                  }
                  onSelectAgent?.(item.agentId, targetSessionId);
                })();
              }}
              style={{
                padding: 12,
                borderRadius: theme.radiusSm,
                borderWidth: 1,
                borderColor: active ? theme.colors.primary : theme.colors.border,
                backgroundColor: theme.colors.background,
                gap: 4,
              }}
            >
              <Text style={{ fontSize: 14, fontWeight: "600", color: theme.colors.text }}>
                {item.agentName}
              </Text>
              <Text style={{ fontSize: 12, color: theme.colors.mutedText }}>
                {item.displayNumber ? `Display :${item.displayNumber}` : "Ready"}
                {item.computerStatus ? ` · ${item.computerStatus}` : ""}
              </Text>
            </Pressable>
          );
        }}
      />
    </View>
  );
}
