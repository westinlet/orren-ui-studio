import { useCallback } from "react";
import type { OrrenNativeClient } from "../../client/orren-native-client";
import type {
  OrrenCustomContext,
  OrrenMessageQueueState,
  OrrenPickedFile,
  OrrenQueuedMessage,
} from "../../types";

export interface UseNativeQueueParams {
  client: OrrenNativeClient;
  activeSessionId: string | null;
  queue: OrrenMessageQueueState;
  setQueue: React.Dispatch<React.SetStateAction<OrrenMessageQueueState>>;
  setEditingQueuedItem: React.Dispatch<React.SetStateAction<OrrenQueuedMessage | null>>;
  sendMessage: (content: string, files?: OrrenPickedFile[]) => Promise<void>;
  attachToRunStream?: (sessionId: string, runId: string) => Promise<void>;
  resolveClientContext: () => Promise<OrrenCustomContext | undefined>;
  reportError: (err: unknown) => void;
}

export function useNativeQueue({
  client,
  activeSessionId,
  queue,
  setQueue,
  setEditingQueuedItem,
  sendMessage,
  attachToRunStream,
  resolveClientContext,
  reportError,
}: UseNativeQueueParams) {
  const enqueueMessage = useCallback(
    async (content: string, files?: OrrenPickedFile[]) => {
      if (!activeSessionId) {
        await sendMessage(content, files);
        return;
      }
      try {
        const fileIds: string[] = [];
        if (files?.length) {
          for (const f of files) {
            const up = await client.uploadFile(activeSessionId, f);
            fileIds.push(up._id);
          }
        }
        const resolvedClientContext = await resolveClientContext();
        const res = await client.enqueueMessage(
          activeSessionId,
          content.trim(),
          fileIds,
          {
            ...(resolvedClientContext !== undefined
              ? { clientContext: resolvedClientContext }
              : {}),
          }
        );
        setQueue(res.queue);
        const dispatchedRunId = res.dispatchedRunId || res.runId;
        if (dispatchedRunId && attachToRunStream) {
          void attachToRunStream(activeSessionId, dispatchedRunId);
        }
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, attachToRunStream, client, reportError, resolveClientContext, sendMessage, setQueue]
  );

  const saveEditedQueuedMessage = useCallback(
    async (itemId: string, content: string) => {
      if (!activeSessionId) return;
      try {
        const res = await client.updateQueuedMessage(
          activeSessionId,
          itemId,
          content.trim()
        );
        setQueue(res.queue);
        setEditingQueuedItem(null);
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, reportError, setEditingQueuedItem, setQueue]
  );

  const deleteQueuedMessage = useCallback(
    async (itemId: string) => {
      if (!activeSessionId) return;
      try {
        const res = await client.deleteQueuedMessage(activeSessionId, itemId);
        setQueue(res.queue);
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, reportError, setQueue]
  );

  const moveQueuedMessage = useCallback(
    async (itemId: string, direction: "up" | "down") => {
      if (!activeSessionId) return;
      const idx = queue.items.findIndex((i) => i._id === itemId);
      if (idx < 0) return;
      const targetIdx = direction === "up" ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= queue.items.length) return;
      const next = [...queue.items];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      try {
        const res = await client.reorderQueue(
          activeSessionId,
          next.map((i) => i._id)
        );
        setQueue(res.queue);
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, queue.items, reportError, setQueue]
  );

  const toggleQueuePaused = useCallback(async () => {
    if (!activeSessionId) return;
    try {
      const res = await client.setQueuePaused(activeSessionId, !queue.paused);
      setQueue(res.queue);
      const dispatchedRunId = res.dispatchedRunId || res.runId;
      if (dispatchedRunId && attachToRunStream) {
        void attachToRunStream(activeSessionId, dispatchedRunId);
      }
    } catch (err) {
      reportError(err);
    }
  }, [activeSessionId, attachToRunStream, client, queue.paused, reportError, setQueue]);

  const clearQueue = useCallback(async () => {
    if (!activeSessionId) return;
    try {
      const res = await client.clearQueue(activeSessionId);
      setQueue(res.queue);
    } catch (err) {
      reportError(err);
    }
  }, [activeSessionId, client, reportError, setQueue]);

  const sendQueuedMessageNow = useCallback(
    async (itemId: string) => {
      if (!activeSessionId) return;
      try {
        const res = await client.sendQueuedMessageNow(activeSessionId, itemId);
        setQueue(res.queue);
        const dispatchedRunId = res.dispatchedRunId || res.runId;
        if (dispatchedRunId && attachToRunStream) {
          void attachToRunStream(activeSessionId, dispatchedRunId);
        }
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, attachToRunStream, client, reportError, setQueue]
  );

  return {
    enqueueMessage,
    saveEditedQueuedMessage,
    deleteQueuedMessage,
    moveQueuedMessage,
    toggleQueuePaused,
    clearQueue,
    sendQueuedMessageNow,
  };
}
