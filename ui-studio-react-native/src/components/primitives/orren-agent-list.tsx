import React from "react";
import {
  FlatList,
  Image,
  Pressable,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useOrren } from "../../context/orren-provider";

export interface OrrenAgentListProps {
  style?: StyleProp<ViewStyle>;
  onSelectAgent?: (agentId: string) => void;
}

export function OrrenAgentList({ style, onSelectAgent }: OrrenAgentListProps) {
  const { agents, selectedAgentId, selectAgent, isStreaming, theme } = useOrren();

  return (
    <View
      style={[
        {
          backgroundColor: theme.colors.surface,
          borderRadius: theme.radius,
          padding: 10,
          gap: 6,
        },
        style,
      ]}
    >
      <Text style={{ fontSize: 13, fontWeight: "700", color: theme.colors.mutedText }}>
        Agents
      </Text>
      <FlatList
        data={agents}
        keyExtractor={(a) => a._id}
        scrollEnabled={false}
        contentContainerStyle={{ gap: 6 }}
        ListEmptyComponent={
          <Text style={{ fontSize: 12.5, color: theme.colors.mutedText }}>
            No agents available.
          </Text>
        }
        renderItem={({ item }) => {
          const active = item._id === selectedAgentId;
          return (
            <Pressable
              disabled={isStreaming}
              onPress={() => {
                void selectAgent(item._id);
                onSelectAgent?.(item._id);
              }}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                padding: 10,
                borderRadius: theme.radiusSm,
                borderWidth: 1,
                borderColor: active ? theme.colors.primary : theme.colors.border,
                backgroundColor: theme.colors.background,
                opacity: isStreaming ? 0.6 : 1,
              }}
            >
              {item.avatarUrl ? (
                <Image
                  source={{ uri: item.avatarUrl }}
                  style={{ width: 28, height: 28, borderRadius: 14 }}
                />
              ) : (
                <View
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    backgroundColor: active
                      ? theme.colors.primary
                      : theme.colors.surface,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "700",
                      color: active
                        ? theme.colors.primaryForeground
                        : theme.colors.text,
                    }}
                  >
                    {item.name.slice(0, 1).toUpperCase()}
                  </Text>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: 14,
                    fontWeight: active ? "700" : "500",
                    color: theme.colors.text,
                  }}
                >
                  {item.name}
                </Text>
                {item.description && (
                  <Text
                    numberOfLines={1}
                    style={{ fontSize: 12, color: theme.colors.mutedText }}
                  >
                    {item.description}
                  </Text>
                )}
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}
