"use client";

import { useEffect } from "react";
import type { RefObject } from "react";
import {
  resolveOrrenMidRunConfig,
  type OrrenDefaultMidRunBehavior,
  type OrrenEndUserStatus,
  type OrrenLimitEventInfo,
} from "../../../types";

export type ResolvedMidRunConfig = ReturnType<typeof resolveOrrenMidRunConfig>;

export function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
}

const LAST_MID_RUN_STORAGE_KEY = "orren:lastMidRunBehavior";
const midRunStorageListeners = new Set<() => void>();

export function readLastMidRunBehavior(): OrrenDefaultMidRunBehavior | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LAST_MID_RUN_STORAGE_KEY);
    if (raw === "queue" || raw === "steer") return raw;
  } catch {
    // Ignore storage read errors in sandboxed iframes
  }
  return null;
}

export function writeLastMidRunBehavior(mode: OrrenDefaultMidRunBehavior): void {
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

export function subscribeLastMidRunBehavior(callback: () => void): () => void {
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

export function resolveActiveLimitInfo(
  limitError: OrrenLimitEventInfo | null,
  endUserStatus: OrrenEndUserStatus | null
): OrrenLimitEventInfo | null {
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
}

export interface EffectivePlaceholderParams {
  isArchived: boolean;
  hasPendingApproval: boolean;
  readOnly: boolean;
  isEditingQueued: boolean;
  hasPendingQuestion: boolean;
  placeholder?: string;
  isMidRunCompose: boolean;
  canSubmitMidRun: boolean;
  effectiveMidRunDefault: OrrenDefaultMidRunBehavior;
  midRun: ResolvedMidRunConfig;
  willAppendToPausedQueue: boolean;
  agentPickerEnabled: boolean;
  identityInputPlaceholder?: string;
}

export function resolveEffectivePlaceholder(
  params: EffectivePlaceholderParams
): string {
  if (params.isArchived) return "This session is archived and read-only.";
  if (params.hasPendingApproval) {
    return "Respond to the pending tool approval above to continue…";
  }
  if (params.readOnly) return "Read-only access (Viewer)";
  if (params.isEditingQueued) {
    return "Edit queued prompt… (Enter to save, Esc to cancel)";
  }
  if (params.hasPendingQuestion) {
    return "Answer the question above or type a free-text reply…";
  }
  if (params.placeholder) return params.placeholder;
  if (params.isMidRunCompose) {
    if (!params.canSubmitMidRun) return "Wait for the agent to finish…";
    return params.effectiveMidRunDefault === "queue" &&
      params.midRun.allowMessageQueue
      ? "Queue a follow-up message…"
      : "Send a steering note to redirect the agent…";
  }
  if (params.willAppendToPausedQueue) {
    return "Queue is paused — type a prompt to append to the queue…";
  }
  const base = params.identityInputPlaceholder || "Ask anything…";
  return params.agentPickerEnabled ? `${base} (Type @ to switch agent)` : base;
}

export function useChatInputGuideListener(
  textareaRef: RefObject<HTMLTextAreaElement | null>,
  setValue: (next: string) => void
): void {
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
  }, [setValue, textareaRef]);
}

export function useChatInputOutsideClick(params: {
  agentMenuOpen: boolean;
  sendMenuOpen: boolean;
  menuContainerRef: RefObject<HTMLDivElement | null>;
  sendMenuRef: RefObject<HTMLDivElement | null>;
  closeAgentMenu: () => void;
  closeSendMenu: () => void;
}): void {
  const {
    agentMenuOpen,
    sendMenuOpen,
    menuContainerRef,
    sendMenuRef,
    closeAgentMenu,
    closeSendMenu,
  } = params;

  useEffect(() => {
    if (!agentMenuOpen && !sendMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        agentMenuOpen &&
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        closeAgentMenu();
      }
      if (
        sendMenuOpen &&
        sendMenuRef.current &&
        !sendMenuRef.current.contains(e.target as Node)
      ) {
        closeSendMenu();
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    return () => window.removeEventListener("mousedown", onPointerDown);
  }, [
    agentMenuOpen,
    closeAgentMenu,
    closeSendMenu,
    menuContainerRef,
    sendMenuOpen,
    sendMenuRef,
  ]);
}
