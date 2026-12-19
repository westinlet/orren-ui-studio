import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useOrren } from "../../context/orren-provider";

export function OrrenMessageQueue() {
  const {
    queue,
    theme,
    toggleQueuePaused,
    clearQueue,
    moveQueuedMessage,
    sendQueuedMessageNow,
    setEditingQueuedItem,
    deleteQueuedMessage,
  } = useOrren();
  const [expanded, setExpanded] = useState(false);

  if (!queue.items.length) return null;

  return (
    <View
      style={{
        marginHorizontal: 12,
        marginBottom: 6,
        borderRadius: theme.radiusSm,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface,
        overflow: "hidden",
      }}
    >
      <Pressable
        onPress={() => setExpanded((v) => !v)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 12,
          paddingVertical: 8,
        }}
      >
        <Text style={{ fontSize: 12.5, fontWeight: "600", color: theme.colors.text }}>
          Queued ({queue.items.length}){queue.paused ? " · Paused" : ""}
        </Text>
        <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
          <Pressable onPress={() => void toggleQueuePaused()}>
            <Text style={{ fontSize: 12, fontWeight: "600", color: theme.colors.primary }}>
              {queue.paused ? "Resume" : "Pause"}
            </Text>
          </Pressable>
          <Pressable onPress={() => void clearQueue()}>
            <Text style={{ fontSize: 12, color: theme.colors.mutedText }}>Clear</Text>
          </Pressable>
          <Text style={{ fontSize: 11.5, color: theme.colors.mutedText }}>
            {expanded ? "Hide" : "Show"}
          </Text>
        </View>
      </Pressable>

      {expanded && (
        <View
          style={{
            borderTopWidth: 1,
            borderTopColor: theme.colors.border,
            padding: 8,
            gap: 6,
          }}
        >
          {queue.items.map((item, idx) => (
            <View
              key={item._id}
              style={{
                borderRadius: theme.radiusSm,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.background,
                padding: 8,
                gap: 6,
              }}
            >
              <Text
                numberOfLines={2}
                style={{ fontSize: 13, color: theme.colors.text }}
              >
                {item.content}
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                <Pressable onPress={() => void sendQueuedMessageNow(item._id)}>
                  <Text style={{ fontSize: 11.5, fontWeight: "600", color: theme.colors.primary }}>
                    Send now
                  </Text>
                </Pressable>
                <Pressable onPress={() => setEditingQueuedItem(item)}>
                  <Text style={{ fontSize: 11.5, color: theme.colors.text }}>Edit</Text>
                </Pressable>
                {idx > 0 && (
                  <Pressable onPress={() => void moveQueuedMessage(item._id, "up")}>
                    <Text style={{ fontSize: 11.5, color: theme.colors.mutedText }}>Up</Text>
                  </Pressable>
                )}
                {idx < queue.items.length - 1 && (
                  <Pressable onPress={() => void moveQueuedMessage(item._id, "down")}>
                    <Text style={{ fontSize: 11.5, color: theme.colors.mutedText }}>Down</Text>
                  </Pressable>
                )}
                <Pressable onPress={() => void deleteQueuedMessage(item._id)}>
                  <Text style={{ fontSize: 11.5, color: "#ef4444" }}>Delete</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
