import { useCallback, useEffect, useRef, useState } from "react";
import type { CreateSessionOverrides, OrrenRestClient } from "../../client/orren-client";
import {
  resolveOrrenMidRunConfig,
  type OrrenCustomContext,
  type OrrenDefaultMidRunBehavior,
  type OrrenEmbedConfig,
  type OrrenMessageQueueState,
  type OrrenPersistentListPayload,
  type OrrenQueuePauseReason,
  type OrrenQueuedMessage,
  type OrrenSession,
  type OrrenStep,
  type OrrenUploadedFile,
} from "../../types";
import { EMPTY_MESSAGE_QUEUE } from "../provider-types";

export interface UseMessageQueueParams {
  mode: "live" | "preview";
  readOnly: boolean;
  persistentMode: boolean;
  config: OrrenEmbedConfig;
  hasLiveCredentials: boolean;
  activeSessionId: string | null;
  effectiveSelectedAgentId: string | null;
  isRunning: boolean;
  pendingAttachments: OrrenUploadedFile[];
  messageQueue: OrrenMessageQueueState;
  editingQueuedMessage: OrrenQueuedMessage | null;
  previewQueueMap: Record<string, OrrenMessageQueueState>;
  previewQueueMapRef: React.MutableRefObject<Record<string, OrrenMessageQueueState>>;
  pausedByEditRef: React.MutableRefObject<boolean>;
  clientRef: React.MutableRefObject<OrrenRestClient | null>;
  persistentPayloadRef: React.MutableRefObject<OrrenPersistentListPayload | null>;
  setActiveSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  setPendingAttachments: React.Dispatch<React.SetStateAction<OrrenUploadedFile[]>>;
  setPreviewQueueMap: React.Dispatch<
    React.SetStateAction<Record<string, OrrenMessageQueueState>>
  >;
  setMessageQueue: React.Dispatch<React.SetStateAction<OrrenMessageQueueState>>;
  setEditingQueuedMessage: React.Dispatch<React.SetStateAction<OrrenQueuedMessage | null>>;
  setSteps: React.Dispatch<React.SetStateAction<OrrenStep[]>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  createNewSession: (overrides?: CreateSessionOverrides) => Promise<OrrenSession | null>;
  loadSessionSteps: (sessionId: string, attachIfRunning?: boolean) => Promise<void>;
  attachToRunStream: (sessionId: string, runId: string) => Promise<void>;
  resolveOutgoingContexts: () => Promise<{
    clientContext?: OrrenCustomContext;
    turnContext?: OrrenCustomContext;
  }>;
  runPreviewSimulation: (promptText?: string, newSessionId?: string) => void;
}

function reorderQueueItems(
  items: OrrenQueuedMessage[],
  itemIds: string[]
): OrrenQueuedMessage[] | null {
  const byId = new Map(items.map((it) => [it._id, it]));
  const reordered = itemIds
    .map((id) => byId.get(id))
    .filter((it): it is OrrenQueuedMessage => Boolean(it))
    .map((it, idx) => ({ ...it, orderIndex: idx }));
  return reordered.length === items.length ? reordered : null;
}

function useQueueMutations(
  paramsRef: React.MutableRefObject<UseMessageQueueParams>,
  setQueueBusy: React.Dispatch<React.SetStateAction<boolean>>,
  updatePreviewQueue: (
    sessionId: string,
    updater: (prev: OrrenMessageQueueState) => OrrenMessageQueueState
  ) => OrrenMessageQueueState,
  resumeMessageQueue: () => Promise<void>
) {
  const updateQueuedMessage = useCallback(
    async (itemId: string, rawContent: string, fileIds?: string[]) => {
      const p = paramsRef.current;
      if (p.readOnly || !p.activeSessionId) return;
      const content = rawContent.trim();
      if (!content && (!fileIds || fileIds.length === 0)) return;
      if (p.mode === "preview") {
        updatePreviewQueue(p.activeSessionId, (prev) => ({
          ...prev,
          items: prev.items.map((item) =>
            item._id === itemId
              ? {
                  ...item,
                  content,
                  ...(fileIds !== undefined
                    ? {
                        fileIds,
                        attachments: item.attachments.filter((a) =>
                          fileIds.includes(a.fileId)
                        ),
                      }
                    : {}),
                  updatedAt: Date.now(),
                }
              : item
          ),
        }));
        return;
      }
      if (!p.clientRef.current || !p.hasLiveCredentials) return;
      setQueueBusy(true);
      try {
        const res = await p.clientRef.current.updateQueuedMessage(
          p.activeSessionId,
          itemId,
          { content, fileIds }
        );
        p.setMessageQueue(res.queue);
      } catch (err) {
        p.setError(
          err instanceof Error ? err.message : "Failed to update queued message."
        );
      } finally {
        setQueueBusy(false);
      }
    },
    [paramsRef, setQueueBusy, updatePreviewQueue]
  );

  const deleteQueuedMessage = useCallback(
    async (itemId: string) => {
      const p = paramsRef.current;
      if (p.readOnly || !p.activeSessionId) return;
      const wasEditingThis = p.editingQueuedMessage?._id === itemId;
      if (wasEditingThis) p.setEditingQueuedMessage(null);
      if (p.mode === "preview") {
        updatePreviewQueue(p.activeSessionId, (prev) => {
          const nextItems = prev.items
            .filter((item) => item._id !== itemId)
            .map((item, idx) => ({ ...item, orderIndex: idx }));
          return {
            paused: nextItems.length === 0 ? false : prev.paused,
            pauseReason: nextItems.length === 0 ? null : prev.pauseReason,
            items: nextItems,
          };
        });
        if (wasEditingThis && p.pausedByEditRef.current) {
          p.pausedByEditRef.current = false;
          await resumeMessageQueue();
        }
        return;
      }
      if (!p.clientRef.current || !p.hasLiveCredentials) return;
      setQueueBusy(true);
      try {
        const res = await p.clientRef.current.deleteQueuedMessage(
          p.activeSessionId,
          itemId
        );
        p.setMessageQueue(res.queue);
        if (wasEditingThis && p.pausedByEditRef.current) {
          p.pausedByEditRef.current = false;
          if (res.queue.items.length > 0) await resumeMessageQueue();
        }
      } catch (err) {
        p.setError(
          err instanceof Error ? err.message : "Failed to delete queued message."
        );
      } finally {
        setQueueBusy(false);
      }
    },
    [paramsRef, resumeMessageQueue, setQueueBusy, updatePreviewQueue]
  );

  const clearMessageQueue = useCallback(async () => {
    const p = paramsRef.current;
    if (p.readOnly || !p.activeSessionId) return;
    p.setEditingQueuedMessage(null);
    p.pausedByEditRef.current = false;
    if (p.mode === "preview") {
      updatePreviewQueue(p.activeSessionId, () => EMPTY_MESSAGE_QUEUE);
      return;
    }
    if (!p.clientRef.current || !p.hasLiveCredentials) return;
    setQueueBusy(true);
    try {
      const res = await p.clientRef.current.clearMessageQueue(p.activeSessionId);
      p.setMessageQueue(res.queue);
    } catch (err) {
      p.setError(
        err instanceof Error ? err.message : "Failed to clear message queue."
      );
    } finally {
      setQueueBusy(false);
    }
  }, [paramsRef, setQueueBusy, updatePreviewQueue]);

  const reorderMessageQueue = useCallback(
    async (itemIds: string[]) => {
      const p = paramsRef.current;
      if (p.readOnly || !p.activeSessionId || itemIds.length === 0) return;
      if (p.mode === "preview") {
        updatePreviewQueue(p.activeSessionId, (prev) => {
          const next = reorderQueueItems(prev.items, itemIds);
          return next ? { ...prev, items: next } : prev;
        });
        return;
      }
      if (!p.clientRef.current || !p.hasLiveCredentials) return;
      p.setMessageQueue((prev) => {
        const next = reorderQueueItems(prev.items, itemIds);
        return next ? { ...prev, items: next } : prev;
      });
      try {
        const res = await p.clientRef.current.reorderMessageQueue(
          p.activeSessionId,
          itemIds
        );
        p.setMessageQueue(res.queue);
      } catch (err) {
        p.setError(err instanceof Error ? err.message : "Failed to reorder queue.");
        const fresh = await p.clientRef.current
          .getMessageQueue(p.activeSessionId)
          .catch(() => null);
        if (fresh?.queue) p.setMessageQueue(fresh.queue);
      }
    },
    [paramsRef, updatePreviewQueue]
  );

  return {
    updateQueuedMessage,
    deleteQueuedMessage,
    clearMessageQueue,
    reorderMessageQueue,
  };
}

function useQueueEditAndSendNow(
  paramsRef: React.MutableRefObject<UseMessageQueueParams>,
  setQueueBusy: React.Dispatch<React.SetStateAction<boolean>>,
  updatePreviewQueue: (
    sessionId: string,
    updater: (prev: OrrenMessageQueueState) => OrrenMessageQueueState
  ) => OrrenMessageQueueState,
  pauseMessageQueue: (reason?: OrrenQueuePauseReason) => Promise<void>,
  resumeMessageQueue: () => Promise<void>,
  updateQueuedMessage: (itemId: string, rawContent: string, fileIds?: string[]) => Promise<void>
) {
  const startEditingQueuedMessage = useCallback(
    async (item: OrrenQueuedMessage) => {
      const p = paramsRef.current;
      if (p.readOnly) return;
      p.setEditingQueuedMessage(item);
      if (!p.messageQueue.paused) {
        p.pausedByEditRef.current = true;
        await pauseMessageQueue("edit");
      }
    },
    [paramsRef, pauseMessageQueue]
  );

  const saveEditingQueuedMessage = useCallback(
    async (rawContent: string, fileIds?: string[]) => {
      const p = paramsRef.current;
      const target = p.editingQueuedMessage;
      if (!target) return;
      const shouldResume = p.pausedByEditRef.current;
      p.pausedByEditRef.current = false;
      await updateQueuedMessage(target._id, rawContent, fileIds);
      if (fileIds && fileIds.length > 0) {
        const savedSet = new Set(fileIds);
        p.setPendingAttachments((prev) => prev.filter((f) => !savedSet.has(f._id)));
      }
      p.setEditingQueuedMessage(null);
      if (shouldResume) await resumeMessageQueue();
    },
    [paramsRef, resumeMessageQueue, updateQueuedMessage]
  );

  const cancelEditingQueuedMessage = useCallback(async () => {
    const p = paramsRef.current;
    const shouldResume = p.pausedByEditRef.current;
    p.pausedByEditRef.current = false;
    p.setEditingQueuedMessage(null);
    if (shouldResume) await resumeMessageQueue();
  }, [paramsRef, resumeMessageQueue]);

  const sendQueuedMessageNow = useCallback(
    async (itemId: string) => {
      const p = paramsRef.current;
      if (p.readOnly || !p.activeSessionId) return;
      const targetItem = p.messageQueue.items.find((it) => it._id === itemId);
      if (!targetItem) return;
      const midRun = resolveOrrenMidRunConfig(p.config.behavior);
      if (p.isRunning && !midRun.allowSteer) {
        p.setError("Steering is disabled for this chat.");
        return;
      }
      if (p.isRunning && targetItem.attachments.length > 0) {
        p.setError(
          "Queued messages with file attachments cannot be sent via steering."
        );
        return;
      }
      if (p.editingQueuedMessage?._id === itemId) {
        p.setEditingQueuedMessage(null);
        p.pausedByEditRef.current = false;
      }
      if (p.mode === "preview") {
        updatePreviewQueue(p.activeSessionId, (prev) => {
          const remaining = prev.items
            .filter((it) => it._id !== itemId)
            .map((it, idx) => ({ ...it, orderIndex: idx }));
          return {
            paused: remaining.length === 0 ? false : prev.paused,
            pauseReason: remaining.length === 0 ? null : prev.pauseReason,
            items: remaining,
          };
        });
        if (p.isRunning) {
          p.setSteps((prev) => [
            ...prev,
            {
              _id: `sim_steer_${Date.now()}`,
              sequence: prev.length + 1,
              kind: "steer_message",
              content: targetItem.content,
              createdAt: Date.now(),
            },
          ]);
        } else {
          p.runPreviewSimulation(targetItem.content);
        }
        return;
      }
      if (!p.clientRef.current || !p.hasLiveCredentials) return;
      setQueueBusy(true);
      p.setError(null);
      try {
        const res = await p.clientRef.current.sendQueuedMessageNow(
          p.activeSessionId,
          itemId
        );
        p.setMessageQueue(res.queue);
        if (res.steered) {
          p.setSteps((prev) => [
            ...prev,
            {
              _id: `optimistic_steer_${Date.now()}`,
              sequence: prev.length + 1,
              kind: "steer_message",
              content: targetItem.content,
              createdAt: Date.now(),
            },
          ]);
        } else if (res.dispatchedRunId) {
          await p.loadSessionSteps(p.activeSessionId, false);
          void p.attachToRunStream(p.activeSessionId, res.dispatchedRunId);
        }
      } catch (err) {
        p.setError(
          err instanceof Error
            ? err.message
            : "Failed to send queued message immediately."
        );
      } finally {
        setQueueBusy(false);
      }
    },
    [paramsRef, setQueueBusy, updatePreviewQueue]
  );

  return {
    startEditingQueuedMessage,
    saveEditingQueuedMessage,
    cancelEditingQueuedMessage,
    sendQueuedMessageNow,
  };
}

async function resolveQueueTargetSessionId(
  p: UseMessageQueueParams
): Promise<string | null> {
  if (p.activeSessionId) return p.activeSessionId;
  if (p.persistentMode) {
    const startedList = p.persistentPayloadRef.current?.started ?? [];
    const targetAgent = p.effectiveSelectedAgentId ?? startedList[0]?.agentId;
    const existingThread = startedList.find((t) => t.agentId === targetAgent);
    if (existingThread) {
      p.setActiveSessionId(existingThread.sessionId);
      return existingThread.sessionId;
    }
    if (targetAgent && p.clientRef.current) {
      const opened = await p.clientRef.current.openPersistentAgent(targetAgent);
      p.setActiveSessionId(opened.session._id);
      return opened.session._id;
    }
    return null;
  }
  const created = await p.createNewSession();
  return created ? created._id : null;
}

export function useMessageQueue(params: UseMessageQueueParams) {
  const paramsRef = useRef(params);
  paramsRef.current = params;

  const [queueBusy, setQueueBusy] = useState(false);
  const [midRunDefaultOverride, setMidRunDefaultOverride] =
    useState<OrrenDefaultMidRunBehavior | null>(null);

  useEffect(() => {
    params.previewQueueMapRef.current = params.previewQueueMap;
  }, [params.previewQueueMap, params.previewQueueMapRef]);

  const updatePreviewQueue = useCallback(
    (
      sessionId: string,
      updater: (prev: OrrenMessageQueueState) => OrrenMessageQueueState
    ): OrrenMessageQueueState => {
      const p = paramsRef.current;
      const current = p.previewQueueMapRef.current[sessionId] ?? EMPTY_MESSAGE_QUEUE;
      const next = updater(current);
      p.setPreviewQueueMap((prev) => ({ ...prev, [sessionId]: next }));
      if (sessionId === p.activeSessionId) p.setMessageQueue(next);
      return next;
    },
    []
  );

  const enqueueMessage = useCallback(
    async (rawContent: string, explicitFileIds?: string[]) => {
      const p = paramsRef.current;
      if (p.readOnly) return;
      const content = rawContent.trim();
      const attachmentsToUse =
        explicitFileIds === undefined ? [...p.pendingAttachments] : [];
      const fileIds =
        explicitFileIds !== undefined
          ? explicitFileIds
          : attachmentsToUse.map((f) => f._id);
      if (!content && fileIds.length === 0) return;

      if (p.mode === "preview") {
        const sid = p.activeSessionId ?? "sample_session_1";
        p.setPendingAttachments([]);
        const now = Date.now();
        updatePreviewQueue(sid, (prev) => ({
          ...prev,
          items: [
            ...prev.items,
            {
              _id: `sim_q_${now}_${Math.random().toString(36).slice(2, 6)}`,
              sessionId: sid,
              content,
              fileIds,
              attachments: attachmentsToUse.map((f) => ({
                fileId: f._id,
                filename: f.filename,
                mimeType: f.mimeType,
                sizeBytes: f.sizeBytes,
                virtualPath: f.virtualPath,
              })),
              orderIndex: prev.items.length,
              createdBy: "preview",
              createdAt: now,
              updatedAt: now,
            },
          ],
        }));
        return;
      }

      if (!p.clientRef.current || !p.hasLiveCredentials) {
        p.setError(
          "Not connected to Orren Gateway. Provide an auth token or embed config."
        );
        return;
      }
      p.setError(null);
      const sessionId = await resolveQueueTargetSessionId(p);
      if (!sessionId) return;
      if (explicitFileIds === undefined) p.setPendingAttachments([]);
      setQueueBusy(true);
      try {
        const turnCtxs = await p.resolveOutgoingContexts();
        const res = await p.clientRef.current.enqueueMessage(sessionId, {
          content,
          fileIds: fileIds.length > 0 ? fileIds : undefined,
          ...turnCtxs,
        });
        p.setMessageQueue(res.queue);
        if (res.dispatchedRunId) {
          await p.loadSessionSteps(sessionId, false);
          void p.attachToRunStream(sessionId, res.dispatchedRunId);
        }
      } catch (err) {
        p.setError(err instanceof Error ? err.message : "Failed to queue message.");
      } finally {
        setQueueBusy(false);
      }
    },
    [updatePreviewQueue]
  );

  const pauseMessageQueue = useCallback(
    async (reason: OrrenQueuePauseReason = "user") => {
      const p = paramsRef.current;
      if (p.readOnly || !p.activeSessionId) return;
      if (reason !== "edit") p.pausedByEditRef.current = false;
      if (p.mode === "preview") {
        updatePreviewQueue(p.activeSessionId, (prev) => ({
          ...prev,
          paused: true,
          pauseReason: reason,
        }));
        return;
      }
      if (!p.clientRef.current || !p.hasLiveCredentials) return;
      setQueueBusy(true);
      try {
        const res = await p.clientRef.current.pauseMessageQueue(
          p.activeSessionId,
          reason
        );
        p.setMessageQueue(res.queue);
      } catch (err) {
        p.setError(err instanceof Error ? err.message : "Failed to pause queue.");
      } finally {
        setQueueBusy(false);
      }
    },
    [updatePreviewQueue]
  );

  const resumeMessageQueue = useCallback(async () => {
    const p = paramsRef.current;
    if (p.readOnly || !p.activeSessionId) return;
    p.pausedByEditRef.current = false;
    if (p.mode === "preview") {
      const updated = updatePreviewQueue(p.activeSessionId, (prev) => ({
        ...prev,
        paused: false,
        pauseReason: null,
      }));
      if (!p.isRunning && updated.items.length > 0) {
        const [first, ...rest] = updated.items;
        updatePreviewQueue(p.activeSessionId, () => ({
          paused: false,
          pauseReason: null,
          items: rest.map((it, idx) => ({ ...it, orderIndex: idx })),
        }));
        if (first) p.runPreviewSimulation(first.content);
      }
      return;
    }
    if (!p.clientRef.current || !p.hasLiveCredentials) return;
    setQueueBusy(true);
    try {
      const res = await p.clientRef.current.resumeMessageQueue(p.activeSessionId);
      p.setMessageQueue(res.queue);
      if (res.dispatchedRunId) {
        await p.loadSessionSteps(p.activeSessionId, false);
        void p.attachToRunStream(p.activeSessionId, res.dispatchedRunId);
      }
    } catch (err) {
      p.setError(err instanceof Error ? err.message : "Failed to resume queue.");
    } finally {
      setQueueBusy(false);
    }
  }, [updatePreviewQueue]);

  const mutations = useQueueMutations(
    paramsRef,
    setQueueBusy,
    updatePreviewQueue,
    resumeMessageQueue
  );

  const editAndSend = useQueueEditAndSendNow(
    paramsRef,
    setQueueBusy,
    updatePreviewQueue,
    pauseMessageQueue,
    resumeMessageQueue,
    mutations.updateQueuedMessage
  );

  return {
    queueBusy,
    midRunDefaultOverride,
    setMidRunDefaultOverride,
    updatePreviewQueue,
    enqueueMessage,
    pauseMessageQueue,
    resumeMessageQueue,
    ...editAndSend,
    ...mutations,
  };
}
