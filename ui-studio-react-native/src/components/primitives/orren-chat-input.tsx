import React, { useEffect, useRef, useState } from "react";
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
import type { ResolvedOrrenTheme } from "../../theme";
import {
  resolveOrrenMidRunConfig,
  type OrrenAgentInfo,
  type OrrenDefaultMidRunBehavior,
  type OrrenEndUserStatus,
  type OrrenImageAttachmentDisplay,
  type OrrenLimitEventInfo,
  type OrrenPickedFile,
} from "../../types";
import { OrrenLimitBanner } from "./orren-limit-banner";
import { OrrenMessageQueue } from "./orren-message-queue";
import { OrrenTaskPlanTray } from "./orren-task-plan-tray";

export interface OrrenChatInputProps {
  style?: StyleProp<ViewStyle>;
}

type ResolvedMidRunConfig = ReturnType<typeof resolveOrrenMidRunConfig>;

function resolveActiveLimitInfo(
  limitError: OrrenLimitEventInfo | null,
  endUserStatus: OrrenEndUserStatus | null
): OrrenLimitEventInfo | null {
  if (limitError) return limitError;
  if (!endUserStatus || endUserStatus.allowed || !endUserStatus.code) {
    return null;
  }
  return {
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
  };
}

function ArchivedSessionBanner({
  theme,
  style,
  onUnarchive,
}: {
  theme: ResolvedOrrenTheme;
  style?: StyleProp<ViewStyle>;
  onUnarchive: () => void;
}) {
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
        onPress={onUnarchive}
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

function EditingQueuedBanner({
  theme,
  onCancel,
}: {
  theme: ResolvedOrrenTheme;
  onCancel: () => void;
}) {
  return (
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
      <Pressable onPress={onCancel}>
        <Text style={{ fontSize: 12, color: theme.colors.mutedText }}>Cancel</Text>
      </Pressable>
    </View>
  );
}

function PendingFilesStrip({
  files,
  theme,
  imageAttachmentDisplay,
  onRemove,
}: {
  files: OrrenPickedFile[];
  theme: ResolvedOrrenTheme;
  imageAttachmentDisplay?: OrrenImageAttachmentDisplay;
  onRemove: (index: number) => void;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 8,
        paddingHorizontal: 12,
        paddingBottom: 6,
      }}
    >
      {files.map((f, idx) => {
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
            {isImg && imageAttachmentDisplay === "thumbnails" && (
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
            <Pressable onPress={() => onRemove(idx)}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: theme.colors.mutedText }}>
                ×
              </Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

function ComposerToolbar({
  theme,
  showFilePicker,
  showAgentPicker,
  selectedAgentName,
  isStreaming,
  isEditingQueued,
  midRun,
  midRunAction,
  canSend,
  primaryButtonLabel,
  onPickFiles,
  onOpenAgentPicker,
  onCancelRun,
  onToggleMidRunAction,
  onSubmit,
}: {
  theme: ResolvedOrrenTheme;
  showFilePicker: boolean;
  showAgentPicker: boolean;
  selectedAgentName?: string;
  isStreaming: boolean;
  isEditingQueued: boolean;
  midRun: ResolvedMidRunConfig;
  midRunAction: OrrenDefaultMidRunBehavior;
  canSend: boolean;
  primaryButtonLabel: string;
  onPickFiles: () => void;
  onOpenAgentPicker: () => void;
  onCancelRun: () => void;
  onToggleMidRunAction: () => void;
  onSubmit: () => void;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {showFilePicker && (
          <Pressable
            onPress={onPickFiles}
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
            onPress={onOpenAgentPicker}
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
              @{selectedAgentName || "Agent"}
            </Text>
          </Pressable>
        )}
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {isStreaming && midRun.allowCancel && (
          <Pressable
            onPress={onCancelRun}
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
          !isEditingQueued &&
          midRun.allowSteer &&
          midRun.allowMessageQueue && (
            <Pressable
              onPress={onToggleMidRunAction}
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
          onPress={onSubmit}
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
  );
}

function AgentPickerModal({
  visible,
  theme,
  agents,
  selectedAgentId,
  onSelect,
  onClose,
}: {
  visible: boolean;
  theme: ResolvedOrrenTheme;
  agents: OrrenAgentInfo[];
  selectedAgentId: string | null;
  onSelect: (agentId: string) => void;
  onClose: () => void;
}) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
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
          <Pressable onPress={onClose}>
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
                onPress={() => onSelect(a._id)}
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
  );
}

function getPrimaryButtonLabel(
  isEditingQueued: boolean,
  isStreaming: boolean,
  midRunAction: OrrenDefaultMidRunBehavior,
  allowSteer: boolean,
  pendingFilesCount: number
): string {
  if (isEditingQueued) return "Save";
  if (!isStreaming) return "Send";
  return midRunAction === "steer" && allowSteer && pendingFilesCount === 0
    ? "Steer"
    : "Queue";
}

function ComposerBox({
  theme,
  text,
  placeholder,
  showPoweredBy,
  showFilePicker,
  showAgentPicker,
  selectedAgentName,
  isStreaming,
  isEditingQueued,
  midRun,
  midRunAction,
  canSend,
  primaryButtonLabel,
  onChangeText,
  onPickFiles,
  onOpenAgentPicker,
  onCancelRun,
  onToggleMidRunAction,
  onSubmit,
}: {
  theme: ResolvedOrrenTheme;
  text: string;
  placeholder: string;
  showPoweredBy: boolean;
  showFilePicker: boolean;
  showAgentPicker: boolean;
  selectedAgentName?: string;
  isStreaming: boolean;
  isEditingQueued: boolean;
  midRun: ResolvedMidRunConfig;
  midRunAction: OrrenDefaultMidRunBehavior;
  canSend: boolean;
  primaryButtonLabel: string;
  onChangeText: (value: string) => void;
  onPickFiles: () => void;
  onOpenAgentPicker: () => void;
  onCancelRun: () => void;
  onToggleMidRunAction: () => void;
  onSubmit: () => void;
}) {
  return (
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
          onChangeText={onChangeText}
          placeholder={placeholder}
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

        <ComposerToolbar
          theme={theme}
          showFilePicker={showFilePicker}
          showAgentPicker={showAgentPicker}
          selectedAgentName={selectedAgentName}
          isStreaming={isStreaming}
          isEditingQueued={isEditingQueued}
          midRun={midRun}
          midRunAction={midRunAction}
          canSend={canSend}
          primaryButtonLabel={primaryButtonLabel}
          onPickFiles={onPickFiles}
          onOpenAgentPicker={onOpenAgentPicker}
          onCancelRun={onCancelRun}
          onToggleMidRunAction={onToggleMidRunAction}
          onSubmit={onSubmit}
        />
      </View>

      {showPoweredBy && (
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
  );
}

async function safePickFiles(
  pickFiles: (() => Promise<OrrenPickedFile[]>) | undefined
): Promise<OrrenPickedFile[]> {
  if (!pickFiles) return [];
  try {
    const picked = await pickFiles();
    return Array.isArray(picked) ? picked : [];
  } catch {
    // Prevent unhandled promise rejection on canceled or failed file picks
    return [];
  }
}

function shouldShowAgentPicker(
  behavior: { allowAgentSelection?: boolean; agentSelectionMode?: string },
  agentCount: number
): boolean {
  return (
    Boolean(behavior.allowAgentSelection) &&
    agentCount > 1 &&
    (behavior.agentSelectionMode === "input" ||
      behavior.agentSelectionMode === "both" ||
      !behavior.agentSelectionMode)
  );
}

export function OrrenChatInput({ style }: OrrenChatInputProps) {
  const {
    authIdentityKey,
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

  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const prevAuthIdentityKeyRef = useRef(authIdentityKey);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (prevAuthIdentityKeyRef.current === authIdentityKey) return;
    prevAuthIdentityKeyRef.current = authIdentityKey;
    setText("");
    setPendingFiles([]);
    setAgentPickerOpen(false);
    setMidRunAction(midRun.defaultMidRunBehavior);
  }, [authIdentityKey, midRun.defaultMidRunBehavior]);

  useEffect(() => {
    if (editingQueuedItem) setText(editingQueuedItem.content);
  }, [editingQueuedItem]);

  const isArchived = Boolean(activeSession?.archivedAt);
  const showAgentPicker = shouldShowAgentPicker(config.behavior, agents.length);
  const selectedAgent = agents.find((a) => a._id === selectedAgentId);

  const handlePickFiles = async () => {
    const expectedIdentity = authIdentityKeyRef.current;
    const picked = await safePickFiles(adapters.pickFiles);
    if (!isMountedRef.current || authIdentityKeyRef.current !== expectedIdentity) return;
    if (picked.length > 0) setPendingFiles((prev) => [...prev, ...picked]);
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
      if (midRunAction === "steer" && midRun.allowSteer && filesToSend.length === 0) {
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

  const activeLimitInfo = resolveActiveLimitInfo(limitError, endUserStatus);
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
      <ArchivedSessionBanner
        theme={theme}
        style={style}
        onUnarchive={() => void unarchiveSession(activeSession._id)}
      />
    );
  }

  const canSend =
    Boolean(text.trim() || pendingFiles.length > 0) &&
    (!isStreaming || midRun.allowSteer || midRun.allowMessageQueue || Boolean(editingQueuedItem));
  const primaryButtonLabel = getPrimaryButtonLabel(
    Boolean(editingQueuedItem),
    isStreaming,
    midRunAction,
    midRun.allowSteer,
    pendingFiles.length
  );

  return (
    <View style={[{ backgroundColor: theme.colors.background }, style]}>
      <OrrenTaskPlanTray />
      <OrrenMessageQueue />
      {editingQueuedItem && (
        <EditingQueuedBanner
          theme={theme}
          onCancel={() => {
            setEditingQueuedItem(null);
            setText("");
          }}
        />
      )}
      {pendingFiles.length > 0 && (
        <PendingFilesStrip
          files={pendingFiles}
          theme={theme}
          imageAttachmentDisplay={config.layout.imageAttachmentDisplay}
          onRemove={(idx) =>
            setPendingFiles((prev) => prev.filter((_, i) => i !== idx))
          }
        />
      )}
      <ComposerBox
        theme={theme}
        text={text}
        placeholder={config.identity.inputPlaceholder}
        showPoweredBy={config.layout.showPoweredBy}
        showFilePicker={Boolean(config.behavior.allowFileUploads && adapters.pickFiles)}
        showAgentPicker={showAgentPicker}
        selectedAgentName={selectedAgent?.name}
        isStreaming={isStreaming}
        isEditingQueued={Boolean(editingQueuedItem)}
        midRun={midRun}
        midRunAction={midRunAction}
        canSend={canSend}
        primaryButtonLabel={primaryButtonLabel}
        onChangeText={setText}
        onPickFiles={() => void handlePickFiles()}
        onOpenAgentPicker={() => setAgentPickerOpen(true)}
        onCancelRun={() => void cancelRun()}
        onToggleMidRunAction={() =>
          setMidRunAction((m) => (m === "queue" ? "steer" : "queue"))
        }
        onSubmit={() => void handleSubmit()}
      />
      <AgentPickerModal
        visible={agentPickerOpen}
        theme={theme}
        agents={agents}
        selectedAgentId={selectedAgentId}
        onSelect={(agentId) => {
          void selectAgent(agentId);
          setAgentPickerOpen(false);
        }}
        onClose={() => setAgentPickerOpen(false)}
      />
    </View>
  );
}
