import React, { useEffect, useState } from "react";
import {
  Image,
  Modal,
  Pressable,
  SafeAreaView,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useOrren } from "../../context/orren-provider";
import {
  resolveOrrenMidRunConfig,
  type OrrenDefaultMidRunBehavior,
  type OrrenPickedFile,
} from "../../types";
import { OrrenMessageQueue } from "./orren-message-queue";
import { OrrenTaskPlanTray } from "./orren-task-plan-tray";
import { OrrenLimitBanner } from "./orren-limit-banner";

export interface OrrenChatInputProps {
  style?: StyleProp<ViewStyle>;
}

export function OrrenChatInput({ style }: OrrenChatInputProps) {
  const {
    config,
    theme,
    adapters,
    readOnly,
    endUserStatus,
    limitError,
    renderLimitState,
    onLimitCtaClick,
    activeSession,
    unarchiveSession,
    agents,
    selectedAgentId,
    selectAgent,
    isStreaming,
    sendMessage,
    steerRun,
    cancelRun,
    enqueueMessage,
    editingQueuedItem,
    setEditingQueuedItem,
    saveEditedQueuedMessage,
  } = useOrren();

  const [text, setText] = useState("");
  const [pendingFiles, setPendingFiles] = useState<OrrenPickedFile[]>([]);
  const [agentPickerOpen, setAgentPickerOpen] = useState(false);

  const midRun = resolveOrrenMidRunConfig(config.behavior);
  const [midRunAction, setMidRunAction] = useState<OrrenDefaultMidRunBehavior>(
    midRun.defaultMidRunBehavior
  );

  useEffect(() => {
    if (editingQueuedItem) {
      setText(editingQueuedItem.content);
    }
  }, [editingQueuedItem]);

  const isArchived = Boolean(activeSession?.archivedAt);
  const showAgentPicker =
    Boolean(config.behavior.allowAgentSelection) &&
    agents.length > 1 &&
    (config.behavior.agentSelectionMode === "input" ||
      config.behavior.agentSelectionMode === "both" ||
      !config.behavior.agentSelectionMode);

  const selectedAgent = agents.find((a) => a._id === selectedAgentId);

  const handlePickFiles = async () => {
    if (!adapters.pickFiles) return;
    const picked = await adapters.pickFiles();
    if (picked.length > 0) {
      setPendingFiles((prev) => [...prev, ...picked]);
    }
  };

  const handleSubmit = async () => {
    const trimmed = text.trim();
    if (!trimmed && pendingFiles.length === 0) return;

    if (editingQueuedItem) {
      await saveEditedQueuedMessage(editingQueuedItem._id, trimmed);
      setText("");
      return;
    }

    const filesToSend = pendingFiles;
    setText("");
    setPendingFiles([]);

    if (isStreaming) {
      if (
        midRunAction === "steer" &&
        midRun.allowSteer &&
        filesToSend.length === 0
      ) {
        await steerRun(trimmed);
      } else if (midRun.allowMessageQueue) {
        await enqueueMessage(trimmed, filesToSend);
      } else if (midRun.allowSteer && filesToSend.length === 0) {
        await steerRun(trimmed);
      }
      return;
    }

    await sendMessage(trimmed, filesToSend);
  };

  if (readOnly) return null;

  const activeLimitInfo =
    limitError ??
    (endUserStatus && !endUserStatus.allowed && endUserStatus.code
      ? {
          code: endUserStatus.code,
          status: endUserStatus.status,
          message: endUserStatus.message || "Usage limit reached.",
          reason: endUserStatus.reason ?? null,
          readOnly: endUserStatus.readOnly,
          blockReadAccess: endUserStatus.blockReadAccess,
          retryAfterSeconds: endUserStatus.rateLimit?.retryAfterSeconds ?? null,
          quota: endUserStatus.quota,
          rateLimit: endUserStatus.rateLimit ?? null,
          endUserStatus,
        }
      : null);

  if (activeLimitInfo) {
    return renderLimitState ? (
      <>{renderLimitState(activeLimitInfo)}</>
    ) : (
      <OrrenLimitBanner
        status={endUserStatus}
        limitError={activeLimitInfo}
        limitUi={config.limitUi}
        onCtaClick={onLimitCtaClick}
        style={style}
      />
    );
  }

  if (isArchived && activeSession) {
    return (
      <View
        style={[
          {
            padding: 12,
            borderTopWidth: 1,
            borderTopColor: theme.colors.border,
            backgroundColor: theme.colors.surface,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          },
          style,
        ]}
      >
        <Text style={{ fontSize: 13, color: theme.colors.mutedText }}>
          This session is archived.
        </Text>
        <Pressable
          onPress={() => void unarchiveSession(activeSession._id)}
          style={{
            backgroundColor: theme.colors.primary,
            borderRadius: theme.radiusSm,
            paddingHorizontal: 12,
            paddingVertical: 7,
          }}
        >
          <Text
            style={{
              fontSize: 12.5,
              fontWeight: "600",
              color: theme.colors.primaryForeground,
            }}
          >
            Unarchive
          </Text>
        </Pressable>
      </View>
    );
  }

  const canSend =
    Boolean(text.trim() || pendingFiles.length > 0) &&
    (!isStreaming || midRun.allowSteer || midRun.allowMessageQueue || Boolean(editingQueuedItem));

  const primaryButtonLabel = editingQueuedItem
    ? "Save"
    : isStreaming
      ? midRunAction === "steer" && midRun.allowSteer && pendingFiles.length === 0
        ? "Steer"
        : "Queue"
      : "Send";

  return (
    <View style={[{ backgroundColor: theme.colors.background }, style]}>
      <OrrenTaskPlanTray />
      <OrrenMessageQueue />

      {editingQueuedItem && (
        <View
          style={{
            marginHorizontal: 12,
            marginBottom: 6,
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: theme.radiusSm,
            backgroundColor: theme.colors.surface,
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <Text style={{ fontSize: 12, color: theme.colors.primary, fontWeight: "600" }}>
            Editing queued message
          </Text>
          <Pressable
            onPress={() => {
              setEditingQueuedItem(null);
              setText("");
            }}
          >
            <Text style={{ fontSize: 12, color: theme.colors.mutedText }}>Cancel</Text>
          </Pressable>
        </View>
      )}

      {pendingFiles.length > 0 && (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: 8,
            paddingHorizontal: 12,
            paddingBottom: 6,
          }}
        >
          {pendingFiles.map((f, idx) => {
            const isImg = f.type.startsWith("image/");
            return (
              <View
                key={`${f.uri}_${idx}`}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  borderRadius: theme.radiusSm,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface,
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                }}
              >
                {isImg && config.layout.imageAttachmentDisplay === "thumbnails" && (
                  <Image
                    source={{ uri: f.uri }}
                    style={{ width: 28, height: 28, borderRadius: 4 }}
                  />
                )}
                <Text
                  numberOfLines={1}
                  style={{ fontSize: 12, color: theme.colors.text, maxWidth: 120 }}
                >
                  {f.name}
                </Text>
                <Pressable
                  onPress={() =>
                    setPendingFiles((prev) => prev.filter((_, i) => i !== idx))
                  }
                >
                  <Text style={{ fontSize: 12, fontWeight: "700", color: theme.colors.mutedText }}>
                    ×
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      )}

      <View
        style={{
          borderTopWidth: 1,
          borderTopColor: theme.colors.border,
          paddingHorizontal: 12,
          paddingVertical: 10,
          gap: 8,
        }}
      >
        <View
          style={{
            borderRadius: theme.radius,
            borderWidth: 1,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface,
            paddingHorizontal: 12,
            paddingVertical: 8,
            gap: 8,
          }}
        >
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={config.identity.inputPlaceholder}
            placeholderTextColor={theme.colors.mutedText}
            multiline
            style={{
              minHeight: 36,
              maxHeight: 140,
              fontSize: 15,
              lineHeight: 20,
              color: theme.colors.text,
              fontFamily: theme.fontFamily,
            }}
          />

          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              {config.behavior.allowFileUploads && adapters.pickFiles && (
                <Pressable
                  onPress={() => void handlePickFiles()}
                  accessibilityLabel="Attach file"
                  style={{
                    borderRadius: theme.radiusSm,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                  }}
                >
                  <Text style={{ fontSize: 12.5, color: theme.colors.text, fontWeight: "600" }}>
                    + File
                  </Text>
                </Pressable>
              )}

              {showAgentPicker && (
                <Pressable
                  disabled={isStreaming}
                  onPress={() => setAgentPickerOpen(true)}
                  style={{
                    opacity: isStreaming ? 0.5 : 1,
                    borderRadius: theme.radiusSm,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                  }}
                >
                  <Text
                    numberOfLines={1}
                    style={{ fontSize: 12.5, color: theme.colors.text, maxWidth: 130 }}
                  >
                    @{selectedAgent?.name || "Agent"}
                  </Text>
                </Pressable>
              )}
            </View>

            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              {isStreaming && midRun.allowCancel && (
                <Pressable
                  onPress={() => void cancelRun()}
                  accessibilityRole="button"
                  accessibilityLabel="Stop response"
                  style={{
                    borderRadius: theme.radiusSm,
                    borderWidth: 1,
                    borderColor: "#ef4444",
                    paddingHorizontal: 11,
                    paddingVertical: 7,
                  }}
                >
                  <Text style={{ fontSize: 12.5, fontWeight: "600", color: "#ef4444" }}>
                    Stop
                  </Text>
                </Pressable>
              )}

              {isStreaming &&
                !editingQueuedItem &&
                midRun.allowSteer &&
                midRun.allowMessageQueue && (
                  <Pressable
                    onPress={() =>
                      setMidRunAction((m) => (m === "queue" ? "steer" : "queue"))
                    }
                    style={{
                      borderRadius: theme.radiusSm,
                      borderWidth: 1,
                      borderColor: theme.colors.border,
                      paddingHorizontal: 9,
                      paddingVertical: 7,
                    }}
                  >
                    <Text style={{ fontSize: 12, color: theme.colors.mutedText }}>
                      {midRunAction === "queue" ? "Steer?" : "Queue?"}
                    </Text>
                  </Pressable>
                )}

              <Pressable
                disabled={!canSend}
                onPress={() => void handleSubmit()}
                accessibilityRole="button"
                accessibilityLabel={primaryButtonLabel}
                style={{
                  opacity: canSend ? 1 : 0.45,
                  backgroundColor: theme.colors.primary,
                  borderRadius: theme.radiusSm,
                  paddingHorizontal: 14,
                  paddingVertical: 7,
                }}
              >
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: "600",
                    color: theme.colors.primaryForeground,
                  }}
                >
                  {primaryButtonLabel}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>

        {config.layout.showPoweredBy && (
          <Text
            style={{
              fontSize: 11,
              color: theme.colors.mutedText,
              textAlign: "center",
            }}
          >
            Powered by Orren.sh
          </Text>
        )}
      </View>

      <Modal
        visible={agentPickerOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setAgentPickerOpen(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              padding: 16,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.border,
            }}
          >
            <Text style={{ fontSize: 16, fontWeight: "700", color: theme.colors.text }}>
              Select Agent
            </Text>
            <Pressable onPress={() => setAgentPickerOpen(false)}>
              <Text style={{ fontSize: 14, fontWeight: "600", color: theme.colors.primary }}>
                Close
              </Text>
            </Pressable>
          </View>
          <View style={{ padding: 14, gap: 8 }}>
            {agents.map((a) => {
              const active = a._id === selectedAgentId;
              return (
                <Pressable
                  key={a._id}
                  onPress={() => {
                    void selectAgent(a._id);
                    setAgentPickerOpen(false);
                  }}
                  style={{
                    padding: 12,
                    borderRadius: theme.radiusSm,
                    borderWidth: 1,
                    borderColor: active ? theme.colors.primary : theme.colors.border,
                    backgroundColor: theme.colors.surface,
                  }}
                >
                  <Text style={{ fontSize: 14.5, fontWeight: "600", color: theme.colors.text }}>
                    {a.name}
                  </Text>
                  {a.description && (
                    <Text style={{ fontSize: 12.5, color: theme.colors.mutedText, marginTop: 2 }}>
                      {a.description}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        </SafeAreaView>
      </Modal>
    </View>
  );
}
