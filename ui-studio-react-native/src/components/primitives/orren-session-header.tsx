import React from "react";
import { Image, Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useOrren } from "../../context/orren-provider";

export interface OrrenSessionHeaderProps {
  style?: StyleProp<ViewStyle>;
  onOpenDrawer?: () => void;
  showDrawerButton?: boolean;
  rightSlot?: React.ReactNode;
}

export function OrrenSessionHeader({
  style,
  onOpenDrawer,
  showDrawerButton = false,
  rightSlot,
}: OrrenSessionHeaderProps) {
  const {
    config,
    theme,
    agentIdentity,
    activeSession,
    isStreaming,
    startNewSession,
    archiveSession,
    unarchiveSession,
    setFilesModalOpen,
    readOnly,
  } = useOrren();

  if (!config.layout.showHeader) return null;

  const isArchived = Boolean(activeSession?.archivedAt);

  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 14,
          paddingVertical: 10,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
          backgroundColor: theme.colors.surface,
          gap: 10,
        },
        style,
      ]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1, minWidth: 0, overflow: "hidden" }}>
        {showDrawerButton && onOpenDrawer && (
          <Pressable
            onPress={onOpenDrawer}
            accessibilityRole="button"
            accessibilityLabel="Open sessions"
            style={{
              borderRadius: theme.radiusSm,
              borderWidth: 1,
              borderColor: theme.colors.border,
              paddingHorizontal: 9,
              paddingVertical: 5,
            }}
          >
            <Text style={{ fontSize: 13, fontWeight: "700", color: theme.colors.text }}>
              ☰
            </Text>
          </Pressable>
        )}

        {agentIdentity.avatarUrl ? (
          <Image
            source={{ uri: agentIdentity.avatarUrl }}
            style={{ width: 28, height: 28, borderRadius: 14 }}
          />
        ) : (
          <View
            style={{
              width: 28,
              height: 28,
              borderRadius: 14,
              backgroundColor: theme.colors.primary,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: "700",
                color: theme.colors.primaryForeground,
              }}
            >
              {agentIdentity.name.slice(0, 1).toUpperCase()}
            </Text>
          </View>
        )}

        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            numberOfLines={1}
            style={{
              fontSize: 14.5,
              fontWeight: "700",
              color: theme.colors.text,
              fontFamily: theme.fontFamily,
            }}
          >
            {activeSession?.title || agentIdentity.name}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 }}>
            <Text
              numberOfLines={1}
              style={{ fontSize: 11.5, color: theme.colors.mutedText, flexShrink: 1 }}
            >
              {isStreaming ? "Responding..." : isArchived ? "Archived" : agentIdentity.name}
            </Text>
          </View>
        </View>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 0 }}>
        {activeSession && config.behavior.allowFileUploads && (
          <Pressable
            onPress={() => setFilesModalOpen(true)}
            style={{
              borderRadius: theme.radiusSm,
              borderWidth: 1,
              borderColor: theme.colors.border,
              paddingHorizontal: 7,
              paddingVertical: 4,
            }}
          >
            <Text style={{ fontSize: 11, color: theme.colors.text }}>Files</Text>
          </Pressable>
        )}
        {!readOnly && activeSession && config.behavior.allowSessionArchive !== false && (
          <Pressable
            onPress={() =>
              void (isArchived
                ? unarchiveSession(activeSession._id)
                : archiveSession(activeSession._id))
            }
            style={{
              borderRadius: theme.radiusSm,
              borderWidth: 1,
              borderColor: theme.colors.border,
              paddingHorizontal: 7,
              paddingVertical: 4,
            }}
          >
            <Text style={{ fontSize: 11, color: theme.colors.mutedText }}>
              {isArchived ? "Restore" : "Archive"}
            </Text>
          </Pressable>
        )}
        {!readOnly && (
          <Pressable
            onPress={() => void startNewSession()}
            style={{
              borderRadius: theme.radiusSm,
              backgroundColor: theme.colors.primary,
              paddingHorizontal: 8,
              paddingVertical: 4,
            }}
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: "600",
                color: theme.colors.primaryForeground,
              }}
            >
              + New
            </Text>
          </Pressable>
        )}
        {rightSlot}
      </View>
    </View>
  );
}
