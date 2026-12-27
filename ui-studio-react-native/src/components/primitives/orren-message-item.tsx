import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, Text, View } from "react-native";
import { useOrren } from "../../context/orren-provider";
import type { ResolvedOrrenTheme } from "../../theme";
import {
  parseMcpConnectToolResult,
  type OrrenStep,
  type OrrenToolCall,
} from "../../types";
import { OrrenMessageFeedbackBar } from "./orren-feedback-card";
import { OrrenMessageAttachments } from "./orren-image-gallery";
import { OrrenMarkdown } from "./orren-markdown";
import { OrrenMcpConnectCard } from "./orren-mcp-connect-card";
import { OrrenReasoningBlock } from "./orren-reasoning-block";
import { OrrenTokenBadge } from "./orren-token-badge";
import { OrrenToolCallCard } from "./orren-tool-call-card";
import { OrrenToolCallGroup } from "./orren-tool-call-group";

async function safeCopyToClipboard(
  copyToClipboard: ((text: string) => Promise<void> | void) | undefined,
  text: string
): Promise<boolean> {
  if (!copyToClipboard) return false;
  try {
    await Promise.resolve(copyToClipboard(text));
    return true;
  } catch {
    // Prevent unhandled promise rejection when clipboard access fails
    return false;
  }
}

export interface OrrenMessageItemProps {
  step: OrrenStep;
  renderToolCall?: (toolCall: OrrenToolCall) => React.ReactNode;
}

function Avatar({
  name,
  uri,
  bg,
  fg,
}: {
  name: string;
  uri?: string;
  bg: string;
  fg: string;
}) {
  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={{ width: 28, height: 28, borderRadius: 14 }}
      />
    );
  }
  const initials = (name || "?").trim().slice(0, 1).toUpperCase();
  return (
    <View
      style={{
        width: 28,
        height: 28,
        borderRadius: 14,
        backgroundColor: bg,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ fontSize: 12, fontWeight: "700", color: fg }}>
        {initials}
      </Text>
    </View>
  );
}

function CompactionNotice({
  step,
  theme,
}: {
  step: OrrenStep;
  theme: ResolvedOrrenTheme;
}) {
  return (
    <View
      style={{
        alignSelf: "center",
        paddingHorizontal: 12,
        paddingVertical: 5,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface,
        marginVertical: 4,
      }}
    >
      <Text style={{ fontSize: 11.5, color: theme.colors.mutedText }}>
        Context compacted
        {step.tokensBefore && step.tokensAfter
          ? ` (${step.tokensBefore.toLocaleString()} → ${step.tokensAfter.toLocaleString()} tok)`
          : ""}
      </Text>
    </View>
  );
}

function MessageSenderHeader({
  isUser,
  bubbleMode,
  showAvatars,
  showSenderNames,
  senderName,
  senderAvatar,
  timeLabel,
  theme,
}: {
  isUser: boolean;
  bubbleMode: boolean;
  showAvatars: boolean;
  showSenderNames: boolean;
  senderName: string;
  senderAvatar?: string;
  timeLabel: string | null;
  theme: ResolvedOrrenTheme;
}) {
  return (
    <View
      style={{
        flexDirection: isUser && bubbleMode ? "row-reverse" : "row",
        alignItems: "center",
        gap: 8,
      }}
    >
      {showAvatars && (
        <Avatar
          name={senderName}
          uri={senderAvatar}
          bg={isUser ? theme.colors.primary : theme.colors.surface}
          fg={isUser ? theme.colors.primaryForeground : theme.colors.text}
        />
      )}
      {showSenderNames && (
        <Text
          style={{
            fontSize: 12.5,
            fontWeight: "600",
            color: theme.colors.text,
            fontFamily: theme.fontFamily,
          }}
        >
          {senderName}
        </Text>
      )}
      {timeLabel && (
        <Text style={{ fontSize: 11, color: theme.colors.mutedText }}>
          {timeLabel}
        </Text>
      )}
    </View>
  );
}

function MessageToolCallsSection({
  step,
  groupToolCalls,
  renderToolCall,
}: {
  step: OrrenStep;
  groupToolCalls: boolean;
  renderToolCall?: (toolCall: OrrenToolCall) => React.ReactNode;
}) {
  if (!step.toolCalls) return null;
  const visibleToolCalls = step.toolCalls.filter(
    (tc) => tc.name !== "update_plan"
  );
  if (visibleToolCalls.length === 0) return null;

  return (
    <View style={{ gap: 6 }}>
      {groupToolCalls ? (
        <OrrenToolCallGroup
          toolCalls={visibleToolCalls}
          renderToolCall={renderToolCall}
        />
      ) : (
        visibleToolCalls.map((tc) =>
          renderToolCall ? (
            <React.Fragment key={tc.id}>{renderToolCall(tc)}</React.Fragment>
          ) : (
            <OrrenToolCallCard key={tc.id} toolCall={tc} />
          )
        )
      )}
    </View>
  );
}

function MessageActionsFooter({
  step,
  isUser,
  showCopy,
  showMessageTokenUsage,
  copied,
  theme,
  onCopy,
}: {
  step: OrrenStep;
  isUser: boolean;
  showCopy: boolean;
  showMessageTokenUsage: boolean;
  copied: boolean;
  theme: ResolvedOrrenTheme;
  onCopy: () => void;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 8,
      }}
    >
      {showCopy && (
        <Pressable onPress={onCopy}>
          <Text style={{ fontSize: 11.5, color: theme.colors.mutedText }}>
            {copied ? "Copied" : "Copy"}
          </Text>
        </Pressable>
      )}
      {!isUser && showMessageTokenUsage && step.usage && (
        <OrrenTokenBadge usage={step.usage} />
      )}
      {!isUser && <OrrenMessageFeedbackBar stepId={step._id} />}
    </View>
  );
}

export function OrrenMessageItem({
  step,
  renderToolCall,
}: OrrenMessageItemProps) {
  const {
    config,
    client,
    trustedOAuthOrigins,
    theme,
    adapters,
    activeSessionId,
    agentIdentity,
    userIdentity,
  } = useOrren();
  const [copied, setCopied] = useState(false);
  const mountedRef = useRef(true);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  if (step.type === "compaction") {
    if (!config.behavior.showCompactionNotices) return null;
    return <CompactionNotice step={step} theme={theme} />;
  }

  const isUser = step.type === "user";
  const bubbleMode = isUser
    ? config.layout.userMessageStyle === "bubble"
    : config.layout.agentMessageStyle === "bubble";

  const senderName = isUser
    ? userIdentity.name
    : step.agentName || agentIdentity.name;
  const senderAvatar = isUser
    ? userIdentity.avatarUrl
    : step.agentAvatarUrl || agentIdentity.avatarUrl;

  const textColor = bubbleMode
    ? isUser
      ? theme.colors.userBubbleText
      : theme.colors.agentBubbleText
    : theme.colors.text;

  const bubbleBg = isUser
    ? theme.colors.userBubbleBg
    : theme.colors.agentBubbleBg;

  const allowedOrigins = trustedOAuthOrigins ?? client.getTrustedOrigins();
  const mcpCards = (step.toolCalls ?? [])
    .map((tc) => parseMcpConnectToolResult(tc.result, tc.name, { allowedOrigins }))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  const showCopy =
    config.behavior.allowMessageCopy !== false &&
    Boolean(adapters.copyToClipboard) &&
    Boolean(step.content?.trim()) &&
    !step.isStreaming;

  const timeLabel = config.layout.showTimestamps
    ? new Date(step.createdAt).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <View
      style={{
        alignItems: isUser && bubbleMode ? "flex-end" : "flex-start",
        marginVertical: 6,
        gap: 6,
      }}
    >
      {(config.layout.showAvatars ||
        config.layout.showSenderNames ||
        timeLabel) && (
        <MessageSenderHeader
          isUser={isUser}
          bubbleMode={bubbleMode}
          showAvatars={config.layout.showAvatars}
          showSenderNames={config.layout.showSenderNames}
          senderName={senderName}
          senderAvatar={senderAvatar}
          timeLabel={timeLabel}
          theme={theme}
        />
      )}

      <View
        style={{
          maxWidth: isUser && bubbleMode ? "86%" : "100%",
          width: isUser && bubbleMode ? undefined : "100%",
          borderRadius: bubbleMode ? theme.radius : 0,
          backgroundColor: bubbleMode ? bubbleBg : "transparent",
          paddingHorizontal: bubbleMode ? 14 : 0,
          paddingVertical: bubbleMode ? 10 : 0,
          gap: 8,
        }}
      >
        {!isUser && step.reasoning && (
          <OrrenReasoningBlock reasoning={step.reasoning} />
        )}

        {!isUser && (
          <MessageToolCallsSection
            step={step}
            groupToolCalls={config.behavior.groupToolCalls !== false}
            renderToolCall={renderToolCall}
          />
        )}

        {mcpCards.map((payload) => (
          <OrrenMcpConnectCard key={payload.mcpServerId} payload={payload} />
        ))}

        {step.attachments && step.attachments.length > 0 && (
          <OrrenMessageAttachments
            attachments={step.attachments}
            sessionId={activeSessionId ?? undefined}
          />
        )}

        {step.content ? (
          <OrrenMarkdown content={step.content} textColor={textColor} />
        ) : step.isStreaming ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <ActivityIndicator size="small" color={theme.colors.primary} />
            <Text style={{ fontSize: 13, color: theme.colors.mutedText }}>
              {config.behavior.streamingMode === "wait"
                ? "Working..."
                : "Writing..."}
            </Text>
          </View>
        ) : null}
      </View>

      {!step.isStreaming && (
        <MessageActionsFooter
          step={step}
          isUser={isUser}
          showCopy={showCopy}
          showMessageTokenUsage={config.behavior.showMessageTokenUsage !== false}
          copied={copied}
          theme={theme}
          onCopy={() => {
            void (async () => {
              const ok = await safeCopyToClipboard(
                adapters.copyToClipboard,
                step.content ?? ""
              );
              if (!ok || !mountedRef.current) return;
              setCopied(true);
              if (copyTimerRef.current !== null) {
                clearTimeout(copyTimerRef.current);
              }
              copyTimerRef.current = setTimeout(() => {
                copyTimerRef.current = null;
                if (mountedRef.current) setCopied(false);
              }, 1500);
            })();
          }}
        />
      )}
    </View>
  );
}
