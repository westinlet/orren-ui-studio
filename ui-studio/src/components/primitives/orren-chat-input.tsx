"use client";

import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowUp,
  Bot,
  Check,
  ChevronDown,
  CornerDownLeft,
  Image as ImageIcon,
  ListPlus,
  Loader2,
  Paperclip,
  Pencil,
  ShieldAlert,
  Square,
  X,
} from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import {
  resolveOrrenMidRunConfig,
  type OrrenAgentInfo,
  type OrrenDefaultMidRunBehavior,
  type OrrenQueuedMessageAttachment,
} from "../../types";
import { cn } from "../../lib/utils";
import { OrrenMessageQueue } from "./orren-message-queue";
import { OrrenTaskPlanTray } from "./orren-task-plan-tray";
import { OrrenLimitBanner } from "./orren-limit-banner";
import {
  isImageAttachment,
  OrrenImageAttachmentThumb,
  type OrrenGalleryImage,
} from "./orren-image-gallery";

export interface OrrenChatInputProps {
  className?: string;
  placeholder?: string;
  disabled?: boolean;
  /** Override whether the @ agent switcher button/menu is shown in the composer. */
  showAgentPicker?: boolean;
  /** Hide the floating message queue docked above the composer (useful when rendering <OrrenMessageQueue /> separately). */
  hideMessageQueue?: boolean;
  /** Hide the docked collapsible task plan tray above the composer (useful when rendering <OrrenTaskPlanTray /> separately). */
  hideTaskPlan?: boolean;
  /** Focus the composer textarea on mount and when switching sessions. */
  autoFocus?: boolean;
}

function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
}

const LAST_MID_RUN_STORAGE_KEY = "orren:lastMidRunBehavior";
const midRunStorageListeners = new Set<() => void>();

function readLastMidRunBehavior(): OrrenDefaultMidRunBehavior | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LAST_MID_RUN_STORAGE_KEY);
    if (raw === "queue" || raw === "steer") return raw;
  } catch {
    // Ignore storage read errors in sandboxed iframes
  }
  return null;
}

function writeLastMidRunBehavior(mode: OrrenDefaultMidRunBehavior): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LAST_MID_RUN_STORAGE_KEY, mode);
  } catch {
    // Ignore storage write errors in sandboxed iframes
  }
  for (const listener of midRunStorageListeners) {
    listener();
  }
}

function subscribeLastMidRunBehavior(callback: () => void): () => void {
  midRunStorageListeners.add(callback);
  const onStorage = (e: StorageEvent) => {
    if (e.key === LAST_MID_RUN_STORAGE_KEY) callback();
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    midRunStorageListeners.delete(callback);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

export function OrrenChatInput({
  className,
  placeholder,
  disabled = false,
  showAgentPicker,
  hideMessageQueue = false,
  hideTaskPlan = false,
  autoFocus = false,
}: OrrenChatInputProps) {
  const {
    config,
    readOnly,
    endUserStatus,
    limitError,
    renderLimitState,
    onLimitCtaClick,
    persistentMode,
    activeSession,
    archivingSessionId,
    agents,
    selectedAgentId,
    selectedAgent,
    switchingAgent,
    isRunning,
    pendingApprovals,
    pendingQuestions,
    pendingAttachments,
    uploadingFile,
    messageQueue,
    queueBusy,
    editingQueuedMessage,
    midRunDefaultOverride,
    setMidRunDefaultOverride,
    sendMessage,
    saveEditingQueuedMessage,
    cancelEditingQueuedMessage,
    cancel,
    selectAgent,
    unarchiveSession,
    uploadAttachment,
    removeAttachment,
    openImageGallery,
  } = useOrren();

  const [value, setValue] = useState("");
  const [editingAttachments, setEditingAttachments] = useState<
    OrrenQueuedMessageAttachment[]
  >([]);
  const [composerNotice, setComposerNotice] = useState<string | null>(null);
  const [agentMenuOpen, setAgentMenuOpen] = useState(false);
  const [sendMenuOpen, setSendMenuOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState("");
  const [draggingOver, setDraggingOver] = useState(false);
  const isMac = useSyncExternalStore(
    () => () => {},
    isMacPlatform,
    () => false
  );
  const lastUsedMidRun = useSyncExternalStore(
    subscribeLastMidRunBehavior,
    readLastMidRunBehavior,
    () => null
  );

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleGuideInput = (event: Event) => {
      const detail = (
        event as CustomEvent<{ text?: string; focus?: boolean }>
      ).detail;
      if (typeof detail?.text !== "string") return;
      setValue(detail.text);
      if (textareaRef.current) {
        textareaRef.current.style.height = "auto";
        textareaRef.current.style.height = `${Math.min(
          textareaRef.current.scrollHeight,
          140
        )}px`;
        if (detail.focus) {
          textareaRef.current.focus();
        }
      }
    };
    window.addEventListener("orren:guide-set-input", handleGuideInput);
    return () => {
      window.removeEventListener("orren:guide-set-input", handleGuideInput);
    };
  }, []);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const sendMenuRef = useRef<HTMLDivElement | null>(null);
  const [stashedDraft, setStashedDraft] = useState<string | null>(null);
  const [syncedEditingId, setSyncedEditingId] = useState<string | null>(null);

  // Sync composer state when entering, switching, or leaving queued-message edit mode
  const nextEditingId = editingQueuedMessage?._id ?? null;
  if (nextEditingId !== syncedEditingId) {
    setSyncedEditingId(nextEditingId);
    if (nextEditingId && !syncedEditingId) {
      setStashedDraft(value);
      setValue(editingQueuedMessage!.content);
      setEditingAttachments(editingQueuedMessage!.attachments ?? []);
      setComposerNotice(null);
      setAgentMenuOpen(false);
      setMentionQuery("");
    } else if (nextEditingId && syncedEditingId) {
      setValue(editingQueuedMessage!.content);
      setEditingAttachments(editingQueuedMessage!.attachments ?? []);
      setComposerNotice(null);
    } else if (!nextEditingId && syncedEditingId) {
      setValue(stashedDraft ?? "");
      setStashedDraft(null);
      setEditingAttachments([]);
    }
  }

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (nextEditingId) {
      el.focus();
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
      const end = el.value.length;
      el.setSelectionRange(end, end);
    } else {
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
    }
  }, [nextEditingId]);

  const activeSessionId = activeSession?._id;
  const activeSessionArchived = Boolean(activeSession?.archivedAt);

  useEffect(() => {
    if (!autoFocus || disabled || readOnly || activeSessionArchived) return;
    const frame = requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el && !el.disabled) {
        el.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [autoFocus, activeSessionId, activeSessionArchived, disabled, readOnly]);

  const midRun = useMemo(
    () => resolveOrrenMidRunConfig(config.behavior),
    [config.behavior]
  );

  const selectionMode = config.behavior.agentSelectionMode ?? "input";
  const agentPickerEnabled =
    !persistentMode &&
    (showAgentPicker ??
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
  const isDisabled = disabled || readOnly || isArchived || hasPendingApproval;

  const bothMidRunEnabled = midRun.allowMessageQueue && midRun.allowSteer;
  const effectiveMidRunDefault: OrrenDefaultMidRunBehavior = bothMidRunEnabled
    ? midRunDefaultOverride ?? lastUsedMidRun ?? "queue"
    : midRun.allowMessageQueue
      ? "queue"
      : "steer";
  const oppositeMidRunAction: OrrenDefaultMidRunBehavior =
    effectiveMidRunDefault === "queue" ? "steer" : "queue";

  const rememberMidRunAction = (action: OrrenDefaultMidRunBehavior) => {
    setMidRunDefaultOverride(action);
    writeLastMidRunBehavior(action);
  };

  const isMidRunCompose =
    isRunning && !hasPendingApproval && !hasPendingQuestion && !isEditingQueued;
  const canQueueMidRun = isMidRunCompose && midRun.allowMessageQueue && !isDisabled;
  const canSteerMidRun = isMidRunCompose && midRun.allowSteer && !isDisabled;
  const canSubmitMidRun = canQueueMidRun || canSteerMidRun;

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
    const seen = new Set(editingAttachments.map((a) => a.fileId));
    const added: OrrenQueuedMessageAttachment[] = pendingAttachments
      .filter((f) => !seen.has(f._id))
      .map((f) => ({
        fileId: f._id,
        filename: f.filename,
        mimeType: f.mimeType,
        sizeBytes: f.sizeBytes,
        virtualPath: f.virtualPath,
      }));
    return [...editingAttachments, ...added];
  }, [editingAttachments, isEditingQueued, pendingAttachments]);

  const effectivePlaceholder = isArchived
    ? "This session is archived and read-only."
    : hasPendingApproval
      ? "Respond to the pending tool approval above to continue…"
      : readOnly
        ? "Read-only access (Viewer)"
        : isEditingQueued
          ? "Edit queued prompt… (Enter to save, Esc to cancel)"
          : hasPendingQuestion
            ? "Answer the question above or type a free-text reply…"
            : placeholder ||
              (isMidRunCompose
                ? canSubmitMidRun
                  ? effectiveMidRunDefault === "queue" && midRun.allowMessageQueue
                    ? "Queue a follow-up message…"
                    : "Send a steering note to redirect the agent…"
                  : "Wait for the agent to finish…"
                : willAppendToPausedQueue
                  ? "Queue is paused — type a prompt to append to the queue…"
                  : agentPickerEnabled
                    ? `${config.identity.inputPlaceholder || "Ask anything…"} (Type @ to switch agent)`
                    : config.identity.inputPlaceholder || "Ask anything…");

  const filteredAgents = useMemo(() => {
    const q = mentionQuery.trim().toLowerCase();
    if (!q) return agents;
    return agents.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        (a.description || "").toLowerCase().includes(q)
    );
  }, [agents, mentionQuery]);

  // Close popovers on outside click
  useEffect(() => {
    if (!agentMenuOpen && !sendMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        agentMenuOpen &&
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setAgentMenuOpen(false);
        setMentionQuery("");
      }
      if (
        sendMenuOpen &&
        sendMenuRef.current &&
        !sendMenuRef.current.contains(e.target as Node)
      ) {
        setSendMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    return () => window.removeEventListener("mousedown", onPointerDown);
  }, [agentMenuOpen, sendMenuOpen]);

  const handleSelectAgent = async (agent: OrrenAgentInfo) => {
    setAgentMenuOpen(false);
    setMentionQuery("");
    setValue((prev) =>
      prev.replace(/(?:^|\s)@[^\s]*$/, (m) => (m.startsWith(" ") ? " " : ""))
    );
    await selectAgent(agent._id);
    textareaRef.current?.focus();
  };

  const handleTextChange = (next: string) => {
    setValue(next);
    if (composerNotice) setComposerNotice(null);
    if (agentPickerEnabled && !isDisabled && !isRunning && !isEditingQueued) {
      const match = next.match(/(?:^|\s)@([^\s]*)$/);
      if (match) {
        setMentionQuery(match[1] ?? "");
        setAgentMenuOpen(true);
      } else if (mentionQuery) {
        setMentionQuery("");
        setAgentMenuOpen(false);
      }
    }
  };

  const handleSaveQueuedEdit = async () => {
    if (!editingQueuedMessage || isDisabled || queueBusy) return;
    const text = value.trim();
    const fileIds = effectiveAttachmentsForEdit.map((a) => a.fileId);
    if (!text && fileIds.length === 0) return;
    setComposerNotice(null);
    await saveEditingQueuedMessage(text, fileIds);
  };

  const handleCancelQueuedEdit = async () => {
    if (!editingQueuedMessage) return;
    setComposerNotice(null);
    await cancelEditingQueuedMessage();
  };

  const submitWithAction = async (
    forcedMidRunAction?: OrrenDefaultMidRunBehavior
  ) => {
    if (isDisabled) return;
    if (isEditingQueued) {
      await handleSaveQueuedEdit();
      return;
    }

    if (isMidRunCompose) {
      const targetAction = forcedMidRunAction ?? effectiveMidRunDefault;
      if (targetAction === "queue" && !midRun.allowMessageQueue) return;
      if (targetAction === "steer" && !midRun.allowSteer) return;

      const text = value.trim();
      if (!text && pendingAttachments.length === 0) return;

      if (targetAction === "steer" && pendingAttachments.length > 0) {
        setComposerNotice(
          "File attachments can only be queued — click Queue or remove attachments to steer."
        );
        return;
      }

      setComposerNotice(null);
      setValue("");
      setAgentMenuOpen(false);
      setSendMenuOpen(false);
      setMentionQuery("");
      if (textareaRef.current) {
        textareaRef.current.style.height = "auto";
      }
      if (bothMidRunEnabled) {
        rememberMidRunAction(targetAction);
      }
      await sendMessage(text, { midRunAction: targetAction });
      return;
    }

    const text = value.trim();
    if (!text && pendingAttachments.length === 0) return;
    setComposerNotice(null);
    setValue("");
    setAgentMenuOpen(false);
    setMentionQuery("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("orren:guide-message-sent", { detail: { text } })
      );
    }
    await sendMessage(text);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    await submitWithAction();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Escape") {
      if (sendMenuOpen) {
        e.preventDefault();
        setSendMenuOpen(false);
        return;
      }
      if (agentMenuOpen) {
        e.preventDefault();
        setAgentMenuOpen(false);
        setMentionQuery("");
        return;
      }
      if (isEditingQueued) {
        e.preventDefault();
        void handleCancelQueuedEdit();
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      if (e.altKey) {
        e.preventDefault();
        if (isEditingQueued) {
          void handleSaveQueuedEdit();
          return;
        }
        if (isMidRunCompose && bothMidRunEnabled) {
          void submitWithAction(oppositeMidRunAction);
          return;
        }
        return;
      }
      e.preventDefault();
      if (agentMenuOpen && mentionQuery && filteredAgents.length > 0) {
        void handleSelectAgent(filteredAgents[0]!);
        return;
      }
      void submitWithAction();
    }
  };

  const handleFiles = async (files: FileList | File[]) => {
    if (!canAttachFiles) return;
    for (const file of Array.from(files)) {
      await uploadAttachment(file);
    }
  };

  const altKeyLabel = isMac ? "⌥Enter" : "Alt+Enter";
  const primaryActionLabel = isEditingQueued
    ? "Save queued message"
    : isMidRunCompose
      ? effectiveMidRunDefault === "queue" && midRun.allowMessageQueue
        ? "Queue message"
        : "Steer agent"
      : willAppendToPausedQueue
        ? "Add to paused queue"
        : "Send message";
  const oppositeActionLabel =
    oppositeMidRunAction === "steer"
      ? `Steer agent (${altKeyLabel})`
      : `Queue message (${altKeyLabel})`;

  const primarySubmitDisabled = isEditingQueued
    ? isDisabled ||
      queueBusy ||
      (!value.trim() && effectiveAttachmentsForEdit.length === 0)
    : isDisabled ||
      (isMidRunCompose && !canSubmitMidRun) ||
      (!value.trim() && pendingAttachments.length === 0);

  const showSplitSendMenu =
    isMidRunCompose && bothMidRunEnabled && !isDisabled;
  const isSendMenuOpen = sendMenuOpen && showSplitSendMenu;
  const steerBlockedByAttachments =
    oppositeMidRunAction === "steer" && pendingAttachments.length > 0;

  const handleSelectAlternateFromMenu = () => {
    if (steerBlockedByAttachments) {
      setComposerNotice(
        "File attachments can only be queued — click Queue or remove attachments to steer."
      );
      setSendMenuOpen(false);
      return;
    }
    setSendMenuOpen(false);
    const hasDraft = Boolean(value.trim() || pendingAttachments.length > 0);
    if (hasDraft) {
      void submitWithAction(oppositeMidRunAction);
    } else {
      rememberMidRunAction(oppositeMidRunAction);
      textareaRef.current?.focus();
    }
  };

  const showHintBar =
    !isArchived &&
    !hasPendingApproval &&
    !readOnly &&
    !isEditingQueued &&
    willAppendToPausedQueue;

  const activeLimitInfo = useMemo(() => {
    if (limitError) return limitError;
    if (endUserStatus && !endUserStatus.allowed && endUserStatus.code) {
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
    return null;
  }, [endUserStatus, limitError]);

  if (activeLimitInfo) {
    return (
      <div className={cn("orren-composer-wrap", className)}>
        {renderLimitState ? (
          renderLimitState(activeLimitInfo)
        ) : (
          <OrrenLimitBanner
            status={endUserStatus}
            limitError={activeLimitInfo}
            limitUi={config.limitUi}
            onCtaClick={onLimitCtaClick}
          />
        )}
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      onDragOver={(e) => {
        if (!canAttachFiles) return;
        e.preventDefault();
        setDraggingOver(true);
      }}
      onDragLeave={() => setDraggingOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDraggingOver(false);
        if (e.dataTransfer.files?.length) {
          void handleFiles(e.dataTransfer.files);
        }
      }}
      className={cn(
        "orren-composer-wrap",
        draggingOver && "orren-composer-dragging",
        className
      )}
    >
      {hasPendingApproval && !isArchived && (
        <div className="orren-approval-lock-banner" role="status">
          <div className="orren-archived-banner-text">
            <ShieldAlert size={13} />
            <span>
              Tool approval required — approve or deny the request above to
              continue, or click Stop to cancel.
            </span>
          </div>
        </div>
      )}

      {isArchived && activeSession && (
        <div className="orren-archived-banner" role="status">
          <div className="orren-archived-banner-text">
            <Archive size={13} />
            <span>
              This session is archived and read-only. Unarchive it to send new
              messages.
            </span>
          </div>
          {!readOnly && archiveEnabled && (
            <button
              type="button"
              className="orren-archived-banner-btn"
              disabled={isUnarchiving}
              onClick={() => void unarchiveSession(activeSession._id)}
            >
              {isUnarchiving ? (
                <Loader2 size={12} className="orren-spin" />
              ) : (
                <ArchiveRestore size={12} />
              )}
              <span>Unarchive</span>
            </button>
          )}
        </div>
      )}

      {!hideTaskPlan && <OrrenTaskPlanTray />}
      {!hideMessageQueue && <OrrenMessageQueue />}

      {isEditingQueued && editingQueuedMessage && (
        <div className="orren-queue-edit-banner" role="status">
          <div className="orren-queue-edit-banner-left">
            <Pencil size={12} />
            <span>
              Editing queued message
              {editingIndex >= 0 ? ` #${editingIndex + 1}` : ""}
            </span>
            {messageQueue.pauseReason === "edit" && (
              <span className="orren-queue-edit-sub">
                · Queue paused while editing
              </span>
            )}
          </div>
          <div className="orren-queue-edit-banner-actions">
            <button
              type="button"
              className="orren-queue-edit-cancel-btn"
              onClick={() => void handleCancelQueuedEdit()}
            >
              Cancel
            </button>
            <button
              type="button"
              className="orren-queue-edit-save-btn"
              disabled={primarySubmitDisabled}
              onClick={() => void handleSaveQueuedEdit()}
            >
              Save
            </button>
          </div>
        </div>
      )}

      {composerNotice && (
        <div className="orren-composer-notice" role="status">
          <span>{composerNotice}</span>
          <button
            type="button"
            className="orren-composer-notice-close"
            onClick={() => setComposerNotice(null)}
            aria-label="Dismiss notice"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {(() => {
        const activeList: Array<{
          fileId: string;
          filename: string;
          mimeType: string;
          sizeBytes: number;
          onRemove: () => void;
        }> = isEditingQueued
          ? effectiveAttachmentsForEdit.map((file) => ({
              fileId: file.fileId,
              filename: file.filename,
              mimeType: file.mimeType,
              sizeBytes: file.sizeBytes,
              onRemove: () => {
                setEditingAttachments((prev) =>
                  prev.filter((a) => a.fileId !== file.fileId)
                );
                if (pendingAttachments.some((p) => p._id === file.fileId)) {
                  void removeAttachment(file.fileId);
                }
              },
            }))
          : pendingAttachments.map((file) => ({
              fileId: file._id,
              filename: file.filename,
              mimeType: file.mimeType,
              sizeBytes: file.sizeBytes,
              onRemove: () => void removeAttachment(file._id),
            }));

        if (activeList.length === 0) return null;

        const showThumbs =
          (config.layout.imageAttachmentDisplay ?? "inline") === "thumbnails";
        const imageList: OrrenGalleryImage[] = activeList
          .filter((f) => isImageAttachment(f))
          .map((f) => ({
            fileId: f.fileId,
            filename: f.filename,
            mimeType: f.mimeType,
            sizeBytes: f.sizeBytes,
          }));
        const chipList = showThumbs
          ? activeList.filter((f) => !isImageAttachment(f))
          : activeList;

        return (
          <div className="orren-composer-attachments">
            {showThumbs &&
              imageList.map((img, idx) => {
                const entry = activeList.find((f) => f.fileId === img.fileId)!;
                return (
                  <OrrenImageAttachmentThumb
                    key={img.fileId}
                    image={img}
                    size="sm"
                    onOpen={() => openImageGallery(imageList, idx)}
                    onRemove={entry.onRemove}
                  />
                );
              })}
            {chipList.map((file) => {
              const imgIdx = imageList.findIndex(
                (img) => img.fileId === file.fileId
              );
              return (
                <span key={file.fileId} className="orren-attachment-chip">
                  {imgIdx >= 0 ? (
                    <button
                      type="button"
                      className="orren-attachment-chip-trigger"
                      onClick={() => openImageGallery(imageList, imgIdx)}
                      title={`View ${file.filename}`}
                    >
                      <ImageIcon size={11} />
                      <span className="orren-truncate">{file.filename}</span>
                    </button>
                  ) : (
                    <>
                      <Paperclip size={11} />
                      <span className="orren-truncate">{file.filename}</span>
                    </>
                  )}
                  <button
                    type="button"
                    className="orren-attachment-remove"
                    onClick={file.onRemove}
                    aria-label={`Remove ${file.filename}`}
                  >
                    <X size={11} />
                  </button>
                </span>
              );
            })}
          </div>
        );
      })()}

      <div className="orren-composer-relative" ref={menuContainerRef}>
        {agentPickerEnabled && agentMenuOpen && !isEditingQueued && (
          <div className="orren-at-popover" role="listbox" aria-label="Select agent">
            <div className="orren-at-popover-header">
              <span>Switch agent for next turn</span>
            </div>
            <div className="orren-at-popover-list">
              {filteredAgents.length === 0 ? (
                <div className="orren-at-empty">No matching agents</div>
              ) : (
                filteredAgents.map((agent) => {
                  const active = agent._id === selectedAgentId;
                  return (
                    <button
                      key={agent._id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      className={cn(
                        "orren-at-option",
                        active && "orren-at-option-active"
                      )}
                      onClick={() => void handleSelectAgent(agent)}
                    >
                      {config.layout.showAvatars ? (
                        <span className="orren-composer-agent-face" aria-hidden="true">
                          {agent.avatarUrl ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img src={agent.avatarUrl} alt="" />
                          ) : (
                            <Bot size={13} />
                          )}
                        </span>
                      ) : (
                        <Bot size={14} className="orren-at-option-icon" />
                      )}
                      <div className="orren-at-option-text">
                        <div className="orren-at-option-name">{agent.name}</div>
                        {(agent.description || agent.model) && (
                          <div className="orren-at-option-sub">
                            {agent.description || agent.model}
                          </div>
                        )}
                      </div>
                      {active && <Check size={13} className="orren-agent-item-check" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        <div
          className={cn(
            "orren-composer-box",
            isEditingQueued && "orren-composer-editing"
          )}
        >
          <textarea
            ref={textareaRef}
            rows={1}
            autoFocus={autoFocus}
            value={value}
            disabled={isDisabled || (isMidRunCompose && !canSubmitMidRun)}
            onChange={(e) => {
              handleTextChange(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`;
            }}
            onKeyDown={handleKeyDown}
            placeholder={effectivePlaceholder}
            className="orren-composer-textarea"
            data-testid="orren-chat-textarea"
          />

          <div className="orren-composer-footer">
            {agentPickerEnabled && !isEditingQueued && (
              <button
                type="button"
                className={cn(
                  "orren-at-trigger-btn",
                  agentMenuOpen && "orren-at-trigger-active"
                )}
                disabled={isDisabled || isRunning || switchingAgent}
                onClick={() => {
                  setMentionQuery("");
                  setAgentMenuOpen((v) => !v);
                }}
                title="Switch active agent (@)"
                aria-label="Switch active agent"
                aria-expanded={agentMenuOpen}
              >
                {config.layout.showAvatars ? (
                  <span className="orren-composer-agent-face" aria-hidden="true">
                    {switchingAgent ? (
                      <Loader2 size={13} className="orren-spin" />
                    ) : selectedAgent?.avatarUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img src={selectedAgent.avatarUrl} alt="" />
                    ) : (
                      <Bot size={13} />
                    )}
                  </span>
                ) : switchingAgent ? (
                  <Loader2 size={13} className="orren-spin" />
                ) : null}
                <span className="orren-at-trigger-name">
                  {selectedAgent?.name || "Agent"}
                </span>
                <ChevronDown size={13} className="orren-at-trigger-chevron" />
              </button>
            )}

            <div className="orren-composer-actions">
              {config.behavior.allowFileUploads && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    className="orren-sr-only"
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        void handleFiles(e.target.files);
                      }
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    className="orren-composer-tool-btn"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={!canAttachFiles || uploadingFile}
                    title="Attach files"
                    aria-label="Attach files"
                  >
                    {uploadingFile ? (
                      <Loader2 size={17} className="orren-spin" />
                    ) : (
                      <Paperclip size={17} />
                    )}
                  </button>
                </>
              )}

              {isEditingQueued ? (
                <>
                  <button
                    type="button"
                    className="orren-composer-secondary-btn"
                    onClick={() => void handleCancelQueuedEdit()}
                    title="Cancel editing (Esc)"
                    aria-label="Cancel editing queued message"
                  >
                    <X size={15} />
                  </button>
                  <button
                    type="submit"
                    className="orren-send-btn orren-send-btn-editing"
                    disabled={primarySubmitDisabled}
                    title="Save queued message (Enter)"
                    aria-label="Save queued message"
                  >
                    <Check size={15} />
                    <span className="orren-send-btn-label">Save</span>
                  </button>
                </>
              ) : (
                <>
                  {canCancel && (
                    <button
                      type="button"
                      className="orren-stop-btn"
                      onClick={() => void cancel()}
                      title="Stop agent"
                      aria-label="Stop agent"
                    >
                      <Square size={12} fill="currentColor" />
                    </button>
                  )}

                  {showSplitSendMenu ? (
                    <div className="orren-send-split-wrap" ref={sendMenuRef}>
                      {isSendMenuOpen && (
                        <div
                          className="orren-send-menu"
                          role="menu"
                          aria-label="Send options while agent is responding"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            className="orren-send-menu-item"
                            disabled={steerBlockedByAttachments}
                            onClick={handleSelectAlternateFromMenu}
                            title={
                              steerBlockedByAttachments
                                ? "Attachments can only be queued"
                                : oppositeActionLabel
                            }
                          >
                            <span className="orren-send-menu-item-label">
                              {oppositeMidRunAction === "steer" ? (
                                <CornerDownLeft size={13} />
                              ) : (
                                <ListPlus size={13} />
                              )}
                              <span>
                                {oppositeMidRunAction === "steer"
                                  ? "Steer"
                                  : "Queue"}
                              </span>
                            </span>
                            <kbd className="orren-send-menu-kbd">
                              {altKeyLabel}
                            </kbd>
                          </button>
                        </div>
                      )}

                      <div className="orren-send-split">
                        <button
                          type="submit"
                          className="orren-send-split-main"
                          disabled={primarySubmitDisabled}
                          title={`${primaryActionLabel} (Enter)`}
                          aria-label={primaryActionLabel}
                        >
                          {effectiveMidRunDefault === "queue" &&
                          midRun.allowMessageQueue ? (
                            <ListPlus size={15} />
                          ) : (
                            <CornerDownLeft size={14} />
                          )}
                          <span>
                            {effectiveMidRunDefault === "queue"
                              ? "Queue"
                              : "Steer"}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="orren-send-split-toggle"
                          onClick={() => setSendMenuOpen((v) => !v)}
                          aria-label="Choose Queue or Steer"
                          aria-haspopup="menu"
                          aria-expanded={isSendMenuOpen}
                          title="Switch between Queue and Steer"
                        >
                          <ChevronDown size={14} />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="submit"
                      className="orren-send-btn"
                      disabled={primarySubmitDisabled}
                      title={primaryActionLabel}
                      aria-label={primaryActionLabel}
                      data-testid="orren-chat-send-btn"
                    >
                      {isMidRunCompose ? (
                        effectiveMidRunDefault === "queue" &&
                        midRun.allowMessageQueue ? (
                          <>
                            <ListPlus size={15} />
                            <span className="orren-send-btn-label">Queue</span>
                          </>
                        ) : (
                          <>
                            <CornerDownLeft size={14} />
                            <span className="orren-send-btn-label">Steer</span>
                          </>
                        )
                      ) : willAppendToPausedQueue ? (
                        <>
                          <ListPlus size={15} />
                          <span className="orren-send-btn-label">Queue</span>
                        </>
                      ) : (
                        <>
                          <ArrowUp size={16} />
                          <span className="orren-send-btn-label">Send</span>
                        </>
                      )}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {showHintBar && (
        <div className="orren-composer-hint">
          <span className="orren-composer-hint-text">
            Queue is paused · <kbd>Enter</kbd> appends to queue · Click{" "}
            <strong>Resume</strong> above to send
          </span>
        </div>
      )}
    </form>
  );
}
