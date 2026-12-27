"use client";

import type React from "react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useOrren } from "../../../context/orren-provider";
import {
  resolveOrrenMidRunConfig,
  type OrrenAgentInfo,
  type OrrenDefaultMidRunBehavior,
  type OrrenQueuedMessageAttachment,
} from "../../../types";
import {
  isMacPlatform,
  readLastMidRunBehavior,
  resolveActiveLimitInfo,
  resolveEffectivePlaceholder,
  subscribeLastMidRunBehavior,
  useChatInputGuideListener,
  useChatInputOutsideClick,
  writeLastMidRunBehavior,
  type ResolvedMidRunConfig,
} from "./chat-input-midrun";

export interface UseChatInputControllerParams {
  placeholder?: string;
  disabled: boolean;
  showAgentPicker?: boolean;
  autoFocus: boolean;
}

function computeChatInputLabels(params: {
  isMac: boolean;
  isEditingQueued: boolean;
  isMidRunCompose: boolean;
  effectiveMidRunDefault: OrrenDefaultMidRunBehavior;
  oppositeMidRunAction: OrrenDefaultMidRunBehavior;
  midRun: ResolvedMidRunConfig;
  willAppendToPausedQueue: boolean;
  isDisabled: boolean;
  queueBusy: boolean;
  value: string;
  effectiveEditAttachmentCount: number;
  pendingAttachmentCount: number;
  canSubmitMidRun: boolean;
  bothMidRunEnabled: boolean;
  sendMenuOpen: boolean;
}) {
  const altKeyLabel = params.isMac ? "⌥Enter" : "Alt+Enter";
  const primaryActionLabel = params.isEditingQueued
    ? "Save queued message"
    : params.isMidRunCompose
      ? params.effectiveMidRunDefault === "queue" &&
        params.midRun.allowMessageQueue
        ? "Queue message"
        : "Steer agent"
      : params.willAppendToPausedQueue
        ? "Add to paused queue"
        : "Send message";
  const oppositeActionLabel =
    params.oppositeMidRunAction === "steer"
      ? `Steer agent (${altKeyLabel})`
      : `Queue message (${altKeyLabel})`;

  const primarySubmitDisabled = params.isEditingQueued
    ? params.isDisabled ||
      params.queueBusy ||
      (!params.value.trim() && params.effectiveEditAttachmentCount === 0)
    : params.isDisabled ||
      (params.isMidRunCompose && !params.canSubmitMidRun) ||
      (!params.value.trim() && params.pendingAttachmentCount === 0);

  const showSplitSendMenu =
    params.isMidRunCompose && params.bothMidRunEnabled && !params.isDisabled;
  const isSendMenuOpen = params.sendMenuOpen && showSplitSendMenu;
  const steerBlockedByAttachments =
    params.oppositeMidRunAction === "steer" &&
    params.pendingAttachmentCount > 0;

  return {
    altKeyLabel,
    primaryActionLabel,
    oppositeActionLabel,
    primarySubmitDisabled,
    showSplitSendMenu,
    isSendMenuOpen,
    steerBlockedByAttachments,
  };
}

function useChatInputDerived(params: {
  placeholder?: string;
  disabled: boolean;
  showAgentPicker?: boolean;
  value: string;
  editingAttachments: OrrenQueuedMessageAttachment[];
  mentionQuery: string;
  sendMenuOpen: boolean;
  isMac: boolean;
  lastUsedMidRun: OrrenDefaultMidRunBehavior | null;
}) {
  const orren = useOrren();
  const {
    config, readOnly, endUserStatus, limitError, persistentMode,
    activeSession, archivingSessionId, agents, isRunning,
    pendingApprovals, pendingQuestions, pendingAttachments,
    messageQueue, queueBusy, editingQueuedMessage, midRunDefaultOverride,
  } = orren;

  const midRun = useMemo(
    () => resolveOrrenMidRunConfig(config.behavior),
    [config.behavior]
  );

  const selectionMode = config.behavior.agentSelectionMode ?? "input";
  const agentPickerEnabled =
    !persistentMode &&
    (params.showAgentPicker ??
      (Boolean(config.behavior.allowAgentSelection) &&
        (selectionMode === "input" || selectionMode === "both") &&
        agents.length > 0));

  const isEditingQueued = Boolean(editingQueuedMessage);
  const editingIndex = useMemo(() => {
    if (!editingQueuedMessage) return -1;
    return messageQueue.items.findIndex(
      (item) => item._id === editingQueuedMessage._id
    );
  }, [editingQueuedMessage, messageQueue.items]);

  const isArchived = Boolean(activeSession?.archivedAt);
  const hasPendingApproval =
    pendingApprovals.length > 0 ||
    activeSession?.status === "waiting_for_approval";
  const hasPendingQuestion =
    pendingQuestions.length > 0 ||
    activeSession?.status === "waiting_for_input";
  const archiveEnabled = config.behavior.allowSessionArchive ?? true;
  const isUnarchiving =
    Boolean(activeSession) && archivingSessionId === activeSession?._id;
  const isDisabled =
    params.disabled || readOnly || isArchived || hasPendingApproval;

  const bothMidRunEnabled = midRun.allowMessageQueue && midRun.allowSteer;
  const effectiveMidRunDefault: OrrenDefaultMidRunBehavior = bothMidRunEnabled
    ? midRunDefaultOverride ?? params.lastUsedMidRun ?? "queue"
    : midRun.allowMessageQueue
      ? "queue"
      : "steer";
  const oppositeMidRunAction: OrrenDefaultMidRunBehavior =
    effectiveMidRunDefault === "queue" ? "steer" : "queue";

  const isMidRunCompose =
    isRunning && !hasPendingApproval && !hasPendingQuestion && !isEditingQueued;
  const canSubmitMidRun =
    isMidRunCompose &&
    !isDisabled &&
    (midRun.allowMessageQueue || midRun.allowSteer);

  const willAppendToPausedQueue =
    !isRunning &&
    !isEditingQueued &&
    !hasPendingApproval &&
    !hasPendingQuestion &&
    messageQueue.paused &&
    messageQueue.items.length > 0 &&
    midRun.allowMessageQueue;

  const canCancel =
    (isRunning || hasPendingApproval || hasPendingQuestion) &&
    midRun.allowCancel &&
    !readOnly &&
    !isArchived;

  const canAttachFiles =
    config.behavior.allowFileUploads &&
    !isDisabled &&
    (!isRunning || midRun.allowMessageQueue || isEditingQueued);

  const effectiveAttachmentsForEdit = useMemo(() => {
    if (!isEditingQueued) return [];
    const seen = new Set(params.editingAttachments.map((a) => a.fileId));
    const added: OrrenQueuedMessageAttachment[] = pendingAttachments
      .filter((f) => !seen.has(f._id))
      .map((f) => ({
        fileId: f._id,
        filename: f.filename,
        mimeType: f.mimeType,
        sizeBytes: f.sizeBytes,
        virtualPath: f.virtualPath,
      }));
    return [...params.editingAttachments, ...added];
  }, [isEditingQueued, params.editingAttachments, pendingAttachments]);

  const effectivePlaceholder = resolveEffectivePlaceholder({
    isArchived,
    hasPendingApproval,
    readOnly,
    isEditingQueued,
    hasPendingQuestion,
    placeholder: params.placeholder,
    isMidRunCompose,
    canSubmitMidRun,
    effectiveMidRunDefault,
    midRun,
    willAppendToPausedQueue,
    agentPickerEnabled,
    identityInputPlaceholder: config.identity.inputPlaceholder,
  });

  const filteredAgents = useMemo(() => {
    const q = params.mentionQuery.trim().toLowerCase();
    if (!q) return agents;
    return agents.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        (a.description || "").toLowerCase().includes(q)
    );
  }, [agents, params.mentionQuery]);

  const labels = computeChatInputLabels({
    isMac: params.isMac,
    isEditingQueued,
    isMidRunCompose,
    effectiveMidRunDefault,
    oppositeMidRunAction,
    midRun,
    willAppendToPausedQueue,
    isDisabled,
    queueBusy,
    value: params.value,
    effectiveEditAttachmentCount: effectiveAttachmentsForEdit.length,
    pendingAttachmentCount: pendingAttachments.length,
    canSubmitMidRun,
    bothMidRunEnabled,
    sendMenuOpen: params.sendMenuOpen,
  });

  const showHintBar =
    !isArchived &&
    !hasPendingApproval &&
    !readOnly &&
    !isEditingQueued &&
    willAppendToPausedQueue;

  const activeLimitInfo = useMemo(
    () => resolveActiveLimitInfo(limitError, endUserStatus),
    [endUserStatus, limitError]
  );

  return {
    orren, midRun, agentPickerEnabled, isEditingQueued, editingIndex,
    isArchived, hasPendingApproval, archiveEnabled, isUnarchiving, isDisabled,
    bothMidRunEnabled, effectiveMidRunDefault, oppositeMidRunAction,
    isMidRunCompose, canSubmitMidRun, willAppendToPausedQueue, canCancel,
    canAttachFiles, effectiveAttachmentsForEdit, effectivePlaceholder,
    filteredAgents, showHintBar, activeLimitInfo,
    ...labels,
  };
}

type ChatInputDerived = ReturnType<typeof useChatInputDerived>;

function handleChatInputKeyDown(
  e: React.KeyboardEvent<HTMLTextAreaElement>,
  ctx: {
    sendMenuOpen: boolean;
    agentMenuOpen: boolean;
    mentionQuery: string;
    isEditingQueued: boolean;
    isMidRunCompose: boolean;
    bothMidRunEnabled: boolean;
    oppositeMidRunAction: OrrenDefaultMidRunBehavior;
    filteredAgents: OrrenAgentInfo[];
    closeSendMenu: () => void;
    closeAgentMenu: () => void;
    onCancelQueuedEdit: () => void;
    onSaveQueuedEdit: () => void;
    onSelectAgent: (agent: OrrenAgentInfo) => void;
    onSubmit: (forced?: OrrenDefaultMidRunBehavior) => void;
  }
): void {
  if (e.key === "Escape") {
    if (ctx.sendMenuOpen) {
      e.preventDefault();
      ctx.closeSendMenu();
      return;
    }
    if (ctx.agentMenuOpen) {
      e.preventDefault();
      ctx.closeAgentMenu();
      return;
    }
    if (ctx.isEditingQueued) {
      e.preventDefault();
      ctx.onCancelQueuedEdit();
      return;
    }
  }
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    if (e.altKey) {
      if (ctx.isEditingQueued) {
        ctx.onSaveQueuedEdit();
      } else if (ctx.isMidRunCompose && ctx.bothMidRunEnabled) {
        ctx.onSubmit(ctx.oppositeMidRunAction);
      }
      return;
    }
    if (ctx.agentMenuOpen && ctx.mentionQuery && ctx.filteredAgents.length > 0) {
      ctx.onSelectAgent(ctx.filteredAgents[0]!);
      return;
    }
    ctx.onSubmit();
  }
}

function useChatInputHandlers(params: {
  derived: ChatInputDerived;
  value: string;
  setValue: React.Dispatch<React.SetStateAction<string>>;
  setEditingAttachments: React.Dispatch<
    React.SetStateAction<OrrenQueuedMessageAttachment[]>
  >;
  composerNotice: string | null;
  setComposerNotice: React.Dispatch<React.SetStateAction<string | null>>;
  agentMenuOpen: boolean;
  setAgentMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  sendMenuOpen: boolean;
  setSendMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  mentionQuery: string;
  setMentionQuery: React.Dispatch<React.SetStateAction<string>>;
  closeAgentMenu: () => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const {
    derived,
    value,
    setValue,
    setEditingAttachments,
    composerNotice,
    setComposerNotice,
    agentMenuOpen,
    setAgentMenuOpen,
    sendMenuOpen,
    setSendMenuOpen,
    mentionQuery,
    setMentionQuery,
    closeAgentMenu,
    textareaRef,
  } = params;
  const { orren } = derived;

  const rememberMidRunAction = (action: OrrenDefaultMidRunBehavior) => {
    orren.setMidRunDefaultOverride(action);
    writeLastMidRunBehavior(action);
  };

  const handleSelectAgent = async (agent: OrrenAgentInfo) => {
    closeAgentMenu();
    setValue((prev) =>
      prev.replace(/(?:^|\s)@[^\s]*$/, (m) => (m.startsWith(" ") ? " " : ""))
    );
    await orren.selectAgent(agent._id);
    textareaRef.current?.focus();
  };

  const handleTextChange = (next: string) => {
    setValue(next);
    if (composerNotice) setComposerNotice(null);
    if (
      derived.agentPickerEnabled &&
      !derived.isDisabled &&
      !orren.isRunning &&
      !derived.isEditingQueued
    ) {
      const match = next.match(/(?:^|\s)@([^\s]*)$/);
      if (match) {
        setMentionQuery(match[1] ?? "");
        setAgentMenuOpen(true);
      } else if (mentionQuery) {
        closeAgentMenu();
      }
    }
  };

  const handleSaveQueuedEdit = async () => {
    if (!orren.editingQueuedMessage || derived.isDisabled || orren.queueBusy) {
      return;
    }
    const text = value.trim();
    const fileIds = derived.effectiveAttachmentsForEdit.map((a) => a.fileId);
    if (!text && fileIds.length === 0) return;
    setComposerNotice(null);
    await orren.saveEditingQueuedMessage(text, fileIds);
  };

  const handleCancelQueuedEdit = async () => {
    if (!orren.editingQueuedMessage) return;
    setComposerNotice(null);
    await orren.cancelEditingQueuedMessage();
  };

  const submitWithAction = async (
    forcedMidRunAction?: OrrenDefaultMidRunBehavior
  ) => {
    if (derived.isDisabled) return;
    if (derived.isEditingQueued) {
      await handleSaveQueuedEdit();
      return;
    }
    const text = value.trim();
    if (!text && orren.pendingAttachments.length === 0) return;

    if (derived.isMidRunCompose) {
      const targetAction = forcedMidRunAction ?? derived.effectiveMidRunDefault;
      if (targetAction === "queue" && !derived.midRun.allowMessageQueue) return;
      if (targetAction === "steer" && !derived.midRun.allowSteer) return;
      if (targetAction === "steer" && orren.pendingAttachments.length > 0) {
        setComposerNotice(
          "File attachments can only be queued — click Queue or remove attachments to steer."
        );
        return;
      }
      setComposerNotice(null);
      setValue("");
      closeAgentMenu();
      setSendMenuOpen(false);
      if (textareaRef.current) textareaRef.current.style.height = "auto";
      if (derived.bothMidRunEnabled) rememberMidRunAction(targetAction);
      await orren.sendMessage(text, { midRunAction: targetAction });
      return;
    }

    setComposerNotice(null);
    setValue("");
    closeAgentMenu();
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("orren:guide-message-sent", { detail: { text } })
      );
    }
    await orren.sendMessage(text);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    handleChatInputKeyDown(e, {
      sendMenuOpen,
      agentMenuOpen,
      mentionQuery,
      isEditingQueued: derived.isEditingQueued,
      isMidRunCompose: derived.isMidRunCompose,
      bothMidRunEnabled: derived.bothMidRunEnabled,
      oppositeMidRunAction: derived.oppositeMidRunAction,
      filteredAgents: derived.filteredAgents,
      closeSendMenu: () => setSendMenuOpen(false),
      closeAgentMenu,
      onCancelQueuedEdit: () => void handleCancelQueuedEdit(),
      onSaveQueuedEdit: () => void handleSaveQueuedEdit(),
      onSelectAgent: (agent) => void handleSelectAgent(agent),
      onSubmit: (forced) => void submitWithAction(forced),
    });
  };

  const handleFiles = async (files: FileList | File[]) => {
    if (!derived.canAttachFiles) return;
    for (const file of Array.from(files)) {
      await orren.uploadAttachment(file);
    }
  };

  const handleSelectAlternateFromMenu = () => {
    if (derived.steerBlockedByAttachments) {
      setComposerNotice(
        "File attachments can only be queued — click Queue or remove attachments to steer."
      );
      setSendMenuOpen(false);
      return;
    }
    setSendMenuOpen(false);
    const hasDraft = Boolean(value.trim() || orren.pendingAttachments.length > 0);
    if (hasDraft) {
      void submitWithAction(derived.oppositeMidRunAction);
    } else {
      rememberMidRunAction(derived.oppositeMidRunAction);
      textareaRef.current?.focus();
    }
  };

  const handleRemoveEditingAttachment = (fileId: string) => {
    setEditingAttachments((prev) => prev.filter((a) => a.fileId !== fileId));
    if (orren.pendingAttachments.some((p) => p._id === fileId)) {
      void orren.removeAttachment(fileId);
    }
  };

  return {
    handleSelectAgent,
    handleTextChange,
    handleSaveQueuedEdit,
    handleCancelQueuedEdit,
    submitWithAction,
    handleKeyDown,
    handleFiles,
    handleSelectAlternateFromMenu,
    handleRemoveEditingAttachment,
  };
}

export function useChatInputController({
  placeholder,
  disabled,
  showAgentPicker,
  autoFocus,
}: UseChatInputControllerParams) {
  const [value, setValue] = useState("");
  const [editingAttachments, setEditingAttachments] = useState<
    OrrenQueuedMessageAttachment[]
  >([]);
  const [composerNotice, setComposerNotice] = useState<string | null>(null);
  const [agentMenuOpen, setAgentMenuOpen] = useState(false);
  const [sendMenuOpen, setSendMenuOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState("");
  const [draggingOver, setDraggingOver] = useState(false);
  const [stashedDraft, setStashedDraft] = useState<string | null>(null);
  const [syncedEditingId, setSyncedEditingId] = useState<string | null>(null);

  const isMac = useSyncExternalStore(() => () => {}, isMacPlatform, () => false);
  const lastUsedMidRun = useSyncExternalStore(
    subscribeLastMidRunBehavior,
    readLastMidRunBehavior,
    () => null
  );

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const sendMenuRef = useRef<HTMLDivElement | null>(null);

  const derived = useChatInputDerived({
    placeholder,
    disabled,
    showAgentPicker,
    value,
    editingAttachments,
    mentionQuery,
    sendMenuOpen,
    isMac,
    lastUsedMidRun,
  });

  const { orren } = derived;
  const authIdentityKey = orren.authIdentityKey;
  const [syncedAuthIdentityKey, setSyncedAuthIdentityKey] = useState(authIdentityKey);
  const prevAuthIdentityKeyRef = useRef(authIdentityKey);
  const nextEditingId = orren.editingQueuedMessage?._id ?? null;

  if (authIdentityKey !== syncedAuthIdentityKey) {
    setSyncedAuthIdentityKey(authIdentityKey);
    setSyncedEditingId(nextEditingId);
    setValue(nextEditingId ? orren.editingQueuedMessage!.content : "");
    setStashedDraft(null);
    setEditingAttachments(
      nextEditingId ? orren.editingQueuedMessage!.attachments ?? [] : []
    );
    setComposerNotice(null);
    setAgentMenuOpen(false);
    setSendMenuOpen(false);
    setMentionQuery("");
    setDraggingOver(false);
  } else if (nextEditingId !== syncedEditingId) {
    setSyncedEditingId(nextEditingId);
    if (nextEditingId && !syncedEditingId) {
      setStashedDraft(value);
      setValue(orren.editingQueuedMessage!.content);
      setEditingAttachments(orren.editingQueuedMessage!.attachments ?? []);
      setComposerNotice(null);
      setAgentMenuOpen(false);
      setMentionQuery("");
    } else if (nextEditingId && syncedEditingId) {
      setValue(orren.editingQueuedMessage!.content);
      setEditingAttachments(orren.editingQueuedMessage!.attachments ?? []);
      setComposerNotice(null);
    } else if (!nextEditingId && syncedEditingId) {
      setValue(stashedDraft ?? "");
      setStashedDraft(null);
      setEditingAttachments([]);
    }
  }

  useEffect(() => {
    if (prevAuthIdentityKeyRef.current === authIdentityKey) return;
    prevAuthIdentityKeyRef.current = authIdentityKey;
    setValue("");
    setStashedDraft(null);
    setEditingAttachments([]);
    setComposerNotice(null);
    setAgentMenuOpen(false);
    setSendMenuOpen(false);
    setMentionQuery("");
    setDraggingOver(false);
    if (textareaRef.current) textareaRef.current.style.height = "auto";
  }, [authIdentityKey]);

  useChatInputGuideListener(textareaRef, setValue);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
    if (nextEditingId) {
      el.focus();
      const end = el.value.length;
      el.setSelectionRange(end, end);
    }
  }, [nextEditingId]);

  const activeSessionId = orren.activeSession?._id;
  const activeSessionArchived = Boolean(orren.activeSession?.archivedAt);
  useEffect(() => {
    if (!autoFocus || disabled || orren.readOnly || activeSessionArchived) return;
    const frame = requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el && !el.disabled) el.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [autoFocus, activeSessionId, activeSessionArchived, disabled, orren.readOnly]);

  const closeAgentMenu = useCallback(() => {
    setAgentMenuOpen(false);
    setMentionQuery("");
  }, []);
  const closeSendMenu = useCallback(() => setSendMenuOpen(false), []);

  useChatInputOutsideClick({
    agentMenuOpen,
    sendMenuOpen,
    menuContainerRef,
    sendMenuRef,
    closeAgentMenu,
    closeSendMenu,
  });

  const handlers = useChatInputHandlers({
    derived,
    value,
    setValue,
    setEditingAttachments,
    composerNotice,
    setComposerNotice,
    agentMenuOpen,
    setAgentMenuOpen,
    sendMenuOpen,
    setSendMenuOpen,
    mentionQuery,
    setMentionQuery,
    closeAgentMenu,
    textareaRef,
  });

  return {
    ...derived,
    ...handlers,
    value,
    composerNotice,
    setComposerNotice,
    agentMenuOpen,
    setAgentMenuOpen,
    setSendMenuOpen,
    setMentionQuery,
    draggingOver,
    setDraggingOver,
    textareaRef,
    fileInputRef,
    menuContainerRef,
    sendMenuRef,
  };
}
