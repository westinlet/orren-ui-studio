import React from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useOrren } from "../../context/orren-provider";
import type { OrrenSession } from "../../types";

export interface OrrenSessionListProps {
  style?: StyleProp<ViewStyle>;
  showDate?: boolean;
  onSelectSession?: (sessionId: string) => void;
  headerSlot?: React.ReactNode;
}

function formatRelativeDate(ts: number): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60_000));
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString();
}

export function OrrenSessionList({
  style,
  showDate,
  onSelectSession,
  headerSlot,
}: OrrenSessionListProps) {
  const {
    sessions,
    activeSessionId,
    selectSession,
    startNewSession,
    archiveSession,
    unarchiveSession,
    archiveFilter,
    setArchiveFilter,
    sessionSearch,
    setSessionSearch,
    isLoadingSessions,
    config,
    theme,
    readOnly,
  } = useOrren();

  const shouldShowDate = showDate ?? config.layout.showSessionDate ?? true;
  const showAvatar = config.layout.showSessionAgentAvatar !== false;
  const allowArchive = config.behavior.allowSessionArchive !== false && !readOnly;

  const handlePress = async (session: OrrenSession) => {
    await selectSession(session._id);
    onSelectSession?.(session._id);
  };

  return (
    <View
      style={[
        {
          flex: 1,
          backgroundColor: theme.colors.surface,
          borderRightWidth: 1,
          borderRightColor: theme.colors.border,
        },
        style,
      ]}
    >
      <View
        style={{
          padding: 12,
          gap: 8,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Text style={{ fontSize: 15, fontWeight: "700", color: theme.colors.text }}>
            Conversations
          </Text>
          {!readOnly && (
            <Pressable
              onPress={() => {
                void startNewSession();
                onSelectSession?.("");
              }}
              style={{
                backgroundColor: theme.colors.primary,
                borderRadius: theme.radiusSm,
                paddingHorizontal: 10,
                paddingVertical: 5,
              }}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "600",
                  color: theme.colors.primaryForeground,
                }}
              >
                + New
              </Text>
            </Pressable>
          )}
        </View>

        <TextInput
          value={sessionSearch}
          onChangeText={setSessionSearch}
          placeholder="Search conversations..."
          placeholderTextColor={theme.colors.mutedText}
          style={{
            borderRadius: theme.radiusSm,
            borderWidth: 1,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.background,
            color: theme.colors.text,
            paddingHorizontal: 10,
            paddingVertical: 7,
            fontSize: 13.5,
          }}
        />

        {allowArchive && (
          <View style={{ flexDirection: "row", gap: 6 }}>
            {(["active", "archived"] as const).map((tab) => {
              const active = archiveFilter === tab;
              return (
                <Pressable
                  key={tab}
                  onPress={() => setArchiveFilter(tab)}
                  style={{
                    flex: 1,
                    alignItems: "center",
                    paddingVertical: 5,
                    borderRadius: theme.radiusSm,
                    backgroundColor: active
                      ? theme.colors.primary
                      : theme.colors.background,
                    borderWidth: 1,
                    borderColor: active ? theme.colors.primary : theme.colors.border,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "600",
                      color: active
                        ? theme.colors.primaryForeground
                        : theme.colors.mutedText,
                    }}
                  >
                    {tab === "active" ? "Active" : "Archived"}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
        {headerSlot}
      </View>

      {isLoadingSessions && sessions.length === 0 ? (
        <View style={{ padding: 24, alignItems: "center" }}>
          <ActivityIndicator size="small" color={theme.colors.primary} />
        </View>
      ) : (
        <FlatList
          data={sessions}
          keyExtractor={(item) => item._id}
          contentContainerStyle={{ padding: 8, gap: 4 }}
          ListEmptyComponent={
            <Text
              style={{
                textAlign: "center",
                color: theme.colors.mutedText,
                fontSize: 13,
                paddingVertical: 24,
              }}
            >
              No conversations yet.
            </Text>
          }
          renderItem={({ item }) => {
            const selected = item._id === activeSessionId;
            const archived = Boolean(item.archivedAt);
            return (
              <Pressable
                onPress={() => void handlePress(item)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: 10,
                  borderRadius: theme.radiusSm,
                  backgroundColor: selected
                    ? theme.colors.background
                    : "transparent",
                  borderWidth: selected ? 1 : 0,
                  borderColor: theme.colors.border,
                  gap: 10,
                }}
              >
                {showAvatar && (
                  item.agentAvatarUrl ? (
                    <Image
                      source={{ uri: item.agentAvatarUrl }}
                      style={{ width: 26, height: 26, borderRadius: 13 }}
                    />
                  ) : (
                    <View
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: 13,
                        backgroundColor: theme.colors.toolSurfaceBg,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: "700",
                          color: theme.colors.text,
                        }}
                      >
                        {(item.agentName || "A").slice(0, 1).toUpperCase()}
                      </Text>
                    </View>
                  )
                )}

                <View style={{ flex: 1, gap: 2 }}>
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: 13.5,
                      fontWeight: selected ? "700" : "500",
                      color: theme.colors.text,
                    }}
                  >
                    {item.title || "Untitled conversation"}
                  </Text>
                  {shouldShowDate && (
                    <Text style={{ fontSize: 11.5, color: theme.colors.mutedText }}>
                      {formatRelativeDate(item.updatedAt)}
                      {item.status === "running" ? " · Running" : ""}
                    </Text>
                  )}
                </View>

                {allowArchive && (
                  <Pressable
                    onPress={() =>
                      void (archived
                        ? unarchiveSession(item._id)
                        : archiveSession(item._id))
                    }
                    hitSlop={8}
                  >
                    <Text style={{ fontSize: 11, color: theme.colors.mutedText }}>
                      {archived ? "Restore" : "Archive"}
                    </Text>
                  </Pressable>
                )}
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}
