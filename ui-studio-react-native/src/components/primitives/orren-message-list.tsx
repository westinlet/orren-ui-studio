import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  Text,
  View,
  type FlatListRef,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useOrren } from "../../context/orren-provider";
import type { ResolvedOrrenTheme } from "../../theme";
import type {
  OrrenStep,
  OrrenToolApprovalRecord,
  OrrenToolCall,
  OrrenUserQuestionRecord,
} from "../../types";
import { OrrenImageGallery } from "./orren-image-gallery";
import { OrrenMessageItem } from "./orren-message-item";
import { OrrenSessionFiles } from "./orren-session-files";
import { OrrenToolApprovalCard } from "./orren-tool-approval-card";
import { OrrenUserQuestionCard } from "./orren-user-question-card";

export interface OrrenMessageListProps {
  style?: StyleProp<ViewStyle>;
  renderToolCall?: (toolCall: OrrenToolCall) => React.ReactNode;
}

function MessageListErrorBanner({
  error,
  theme,
  onDismiss,
}: {
  error: string;
  theme: ResolvedOrrenTheme;
  onDismiss: () => void;
}) {
  return (
    <View
      style={{
        marginHorizontal: 14,
        marginTop: 10,
        padding: 10,
        borderRadius: theme.radiusSm,
        borderWidth: 1,
        borderColor: "#ef4444",
        backgroundColor: theme.isDark
          ? "rgba(239,68,68,0.14)"
          : "rgba(239,68,68,0.08)",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
      }}
    >
      <Text style={{ flex: 1, fontSize: 12.5, color: "#ef4444" }}>{error}</Text>
      <Pressable onPress={onDismiss}>
        <Text style={{ fontSize: 12, fontWeight: "700", color: "#ef4444" }}>
          Dismiss
        </Text>
      </Pressable>
    </View>
  );
}

function MessageListEmptyState({
  welcomeTitle,
  welcomeSubtitle,
  starterPrompts,
  readOnly,
  theme,
  onSelectPrompt,
}: {
  welcomeTitle: string;
  welcomeSubtitle: string;
  starterPrompts: string[];
  readOnly: boolean;
  theme: ResolvedOrrenTheme;
  onSelectPrompt: (prompt: string) => void;
}) {
  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 20,
        paddingVertical: 36,
        gap: 10,
      }}
    >
      <Text
        style={{
          fontSize: 19,
          fontWeight: "700",
          color: theme.colors.text,
          textAlign: "center",
          fontFamily: theme.fontFamily,
        }}
      >
        {welcomeTitle}
      </Text>
      {welcomeSubtitle ? (
        <Text
          style={{
            fontSize: 14,
            lineHeight: 20,
            color: theme.colors.mutedText,
            textAlign: "center",
            fontFamily: theme.fontFamily,
          }}
        >
          {welcomeSubtitle}
        </Text>
      ) : null}

      {!readOnly && starterPrompts.length > 0 && (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: 8,
            marginTop: 10,
          }}
        >
          {starterPrompts.map((prompt) => (
            <Pressable
              key={prompt}
              onPress={() => onSelectPrompt(prompt)}
              style={{
                borderRadius: theme.radius,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface,
                paddingHorizontal: 12,
                paddingVertical: 8,
              }}
            >
              <Text
                style={{
                  fontSize: 13,
                  color: theme.colors.text,
                  fontFamily: theme.fontFamily,
                }}
              >
                {prompt}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

function MessageListFooter({
  pendingApprovals,
  pendingQuestions,
}: {
  pendingApprovals: OrrenToolApprovalRecord[];
  pendingQuestions: OrrenUserQuestionRecord[];
}) {
  if (pendingApprovals.length === 0 && pendingQuestions.length === 0) {
    return null;
  }
  return (
    <View style={{ gap: 10, marginTop: 10 }}>
      {pendingApprovals.map((a) => (
        <OrrenToolApprovalCard key={a._id} approval={a} />
      ))}
      {pendingQuestions.map((q) => (
        <OrrenUserQuestionCard key={q._id} record={q} />
      ))}
    </View>
  );
}

export function OrrenMessageList({
  style,
  renderToolCall,
}: OrrenMessageListProps) {
  const {
    steps,
    isLoadingSteps,
    config,
    theme,
    pendingApprovals,
    pendingQuestions,
    error,
    clearError,
    sendMessage,
    readOnly,
  } = useOrren();

  const listRef = useRef<FlatListRef<OrrenStep>>(null);
  const [atBottom, setAtBottom] = useState(true);

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const distanceFromBottom =
      contentSize.height - (contentOffset.y + layoutMeasurement.height);
    setAtBottom(distanceFromBottom < 72);
  };

  const scrollToLatest = () => {
    listRef.current?.scrollToEnd({ animated: true });
    setAtBottom(true);
  };

  return (
    <View style={[{ flex: 1, backgroundColor: theme.colors.background }, style]}>
      {error && (
        <MessageListErrorBanner
          error={error}
          theme={theme}
          onDismiss={clearError}
        />
      )}

      {isLoadingSteps && steps.length === 0 ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator size="small" color={theme.colors.primary} />
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={steps}
          keyExtractor={(item) => item._id}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingVertical: 14,
            flexGrow: 1,
          }}
          keyboardShouldPersistTaps="handled"
          onScroll={handleScroll}
          scrollEventThrottle={16}
          onContentSizeChange={() => {
            if (atBottom && steps.length > 0) {
              listRef.current?.scrollToEnd({ animated: false });
            }
          }}
          renderItem={({ item }) => (
            <OrrenMessageItem step={item} renderToolCall={renderToolCall} />
          )}
          ListEmptyComponent={
            <MessageListEmptyState
              welcomeTitle={config.identity.welcomeTitle}
              welcomeSubtitle={config.identity.welcomeSubtitle}
              starterPrompts={config.identity.starterPrompts}
              readOnly={readOnly}
              theme={theme}
              onSelectPrompt={(prompt) => void sendMessage(prompt)}
            />
          }
          ListFooterComponent={
            <MessageListFooter
              pendingApprovals={pendingApprovals}
              pendingQuestions={pendingQuestions}
            />
          }
        />
      )}

      {!atBottom && steps.length > 0 && (
        <Pressable
          onPress={scrollToLatest}
          accessibilityRole="button"
          accessibilityLabel="Jump to latest message"
          style={{
            position: "absolute",
            right: 16,
            bottom: 12,
            borderRadius: 999,
            borderWidth: 1,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface,
            paddingHorizontal: 12,
            paddingVertical: 7,
          }}
        >
          <Text style={{ fontSize: 12, fontWeight: "600", color: theme.colors.text }}>
            Latest
          </Text>
        </Pressable>
      )}

      <OrrenImageGallery />
      <OrrenSessionFiles />
    </View>
  );
}
