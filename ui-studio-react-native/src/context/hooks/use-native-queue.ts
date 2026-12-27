import { useCallback, useRef } from "react";
import type { OrrenNativeClient } from "../../client/orren-native-client";
import type {
  OrrenCustomContext,
  OrrenMessageQueueState,
  OrrenPickedFile,
  OrrenQueuedMessage,
} from "../../types";

export interface UseNativeQueueParams {
  client: OrrenNativeClient;
  authIdentityKey: string;
  designPreview?: boolean;
  sessionEpochRef: React.MutableRefObject<number>;
  activeSessionId: string | null;
  queue: OrrenMessageQueueState;
  setQueue: React.Dispatch<React.SetStateAction<OrrenMessageQueueState>>;
  setEditingQueuedItem: React.Dispatch<React.SetStateAction<OrrenQueuedMessage | null>>;
  sendMessage: (content: string, files?: OrrenPickedFile[]) => Promise<void>;
  attachToRunStream?: (sessionId: string, runId: string) => Promise<void>;
  resolveClientContext: () => Promise<OrrenCustomContext | undefined>;
  reportError: (err: unknown) => void;
}

function isNativeClientInvalidated(client: OrrenNativeClient): boolean {
  return (
    typeof client.isAuthInvalidated === "function" &&
    client.isAuthInvalidated()
  );
}

function isNativeQueueOpStale(
  sessionEpochRef: React.MutableRefObject<number>,
  authIdentityKeyRef: React.MutableRefObject<string>,
  capturedEpoch: number,
  capturedIdentity: string,
  capturedClient: OrrenNativeClient
): boolean {
  return (
    sessionEpochRef.current !== capturedEpoch ||
    authIdentityKeyRef.current !== capturedIdentity ||
    isNativeClientInvalidated(capturedClient)
  );
}

interface NativeQueueGuard {
  client: OrrenNativeClient;
  sessionId: string;
  isStale: () => boolean;
}

function captureNativeQueueGuard(
  client: OrrenNativeClient,
  activeSessionId: string | null,
  sessionEpochRef: React.MutableRefObject<number>,
  authIdentityKeyRef: React.MutableRefObject<string>
): NativeQueueGuard | null {
  if (!activeSessionId) return null;
  const capturedClient = client;
  const capturedSessionId = activeSessionId;
  const capturedEpoch = sessionEpochRef.current;
  const capturedIdentity = authIdentityKeyRef.current;
  const isStale = () =>
    isNativeQueueOpStale(
      sessionEpochRef,
      authIdentityKeyRef,
      capturedEpoch,
      capturedIdentity,
      capturedClient
    );
  if (isStale()) return null;
  return { client: capturedClient, sessionId: capturedSessionId, isStale };
}

function useNativeQueueItemActions(params: {
  client: OrrenNativeClient;
  designPreview: boolean;
  activeSessionId: string | null;
  sessionEpochRef: React.MutableRefObject<number>;
  authIdentityKeyRef: React.MutableRefObject<string>;
  queue: OrrenMessageQueueState;
  setQueue: React.Dispatch<React.SetStateAction<OrrenMessageQueueState>>;
  setEditingQueuedItem: React.Dispatch<React.SetStateAction<OrrenQueuedMessage | null>>;
  reportError: (err: unknown) => void;
}) {
  const {
    client,
    designPreview,
    activeSessionId,
    sessionEpochRef,
    authIdentityKeyRef,
    queue,
    setQueue,
    setEditingQueuedItem,
    reportError,
  } = params;

  const saveEditedQueuedMessage = useCallback(
    async (itemId: string, content: string) => {
      if (designPreview) return;
      const guard = captureNativeQueueGuard(
        client,
        activeSessionId,
        sessionEpochRef,
        authIdentityKeyRef
      );
      if (!guard) return;
      try {
        const res = await guard.client.updateQueuedMessage(
          guard.sessionId,
          itemId,
          content.trim()
        );
        if (guard.isStale()) return;
        setQueue(res.queue);
        setEditingQueuedItem(null);
      } catch (err) {
        if (!guard.isStale()) reportError(err);
      }
    },
    [
      activeSessionId,
      authIdentityKeyRef,
      client,
      designPreview,
      reportError,
      sessionEpochRef,
      setEditingQueuedItem,
      setQueue,
    ]
  );

  const deleteQueuedMessage = useCallback(
    async (itemId: string) => {
      if (designPreview) return;
      const guard = captureNativeQueueGuard(
        client,
        activeSessionId,
        sessionEpochRef,
        authIdentityKeyRef
      );
      if (!guard) return;
      try {
        const res = await guard.client.deleteQueuedMessage(guard.sessionId, itemId);
        if (!guard.isStale()) setQueue(res.queue);
      } catch (err) {
        if (!guard.isStale()) reportError(err);
      }
    },
    [
      activeSessionId,
      authIdentityKeyRef,
      client,
      designPreview,
      reportError,
      sessionEpochRef,
      setQueue,
    ]
  );

  const moveQueuedMessage = useCallback(
    async (itemId: string, direction: "up" | "down") => {
      if (designPreview) return;
      const idx = queue.items.findIndex((i) => i._id === itemId);
      const targetIdx = direction === "up" ? idx - 1 : idx + 1;
      if (idx < 0 || targetIdx < 0 || targetIdx >= queue.items.length) return;
      const guard = captureNativeQueueGuard(
        client,
        activeSessionId,
        sessionEpochRef,
        authIdentityKeyRef
      );
      if (!guard) return;
      const next = [...queue.items];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      try {
        const res = await guard.client.reorderQueue(
          guard.sessionId,
          next.map((i) => i._id)
        );
        if (!guard.isStale()) setQueue(res.queue);
      } catch (err) {
        if (!guard.isStale()) reportError(err);
      }
    },
    [
      activeSessionId,
      authIdentityKeyRef,
      client,
      designPreview,
      queue.items,
      reportError,
      sessionEpochRef,
      setQueue,
    ]
  );

  const clearQueue = useCallback(async () => {
    if (designPreview) return;
    const guard = captureNativeQueueGuard(
      client,
      activeSessionId,
      sessionEpochRef,
      authIdentityKeyRef
    );
    if (!guard) return;
    try {
      const res = await guard.client.clearQueue(guard.sessionId);
      if (!guard.isStale()) setQueue(res.queue);
    } catch (err) {
      if (!guard.isStale()) reportError(err);
    }
  }, [
    activeSessionId,
    authIdentityKeyRef,
    client,
    designPreview,
    reportError,
    sessionEpochRef,
    setQueue,
  ]);

  return {
    saveEditedQueuedMessage,
    deleteQueuedMessage,
    moveQueuedMessage,
    clearQueue,
  };
}

export function useNativeQueue({
  client,
  authIdentityKey,
  designPreview = false,
  sessionEpochRef,
  activeSessionId,
  queue,
  setQueue,
  setEditingQueuedItem,
  sendMessage,
  attachToRunStream,
  resolveClientContext,
  reportError,
}: UseNativeQueueParams) {
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;

  const enqueueMessage = useCallback(
    async (content: string, files?: OrrenPickedFile[]) => {
      if (designPreview) return;
      if (!activeSessionId) {
        await sendMessage(content, files);
        return;
      }
      const guard = captureNativeQueueGuard(
        client,
        activeSessionId,
        sessionEpochRef,
        authIdentityKeyRef
      );
      if (!guard) return;
      try {
        const fileIds: string[] = [];
        if (files?.length) {
          for (const f of files) {
            if (guard.isStale()) return;
            const up = await guard.client.uploadFile(guard.sessionId, f);
            if (guard.isStale()) return;
            fileIds.push(up._id);
          }
        }
        const resolvedClientContext = await resolveClientContext();
        if (guard.isStale()) return;
        const res = await guard.client.enqueueMessage(
          guard.sessionId,
          content.trim(),
          fileIds,
          resolvedClientContext !== undefined
            ? { clientContext: resolvedClientContext }
            : {}
        );
        if (guard.isStale()) return;
        setQueue(res.queue);
        const dispatchedRunId = res.dispatchedRunId || res.runId;
        if (dispatchedRunId && attachToRunStream) {
          void attachToRunStream(guard.sessionId, dispatchedRunId);
        }
      } catch (err) {
        if (!guard.isStale()) reportError(err);
      }
    },
    [
      activeSessionId,
      attachToRunStream,
      client,
      designPreview,
      reportError,
      resolveClientContext,
      sendMessage,
      sessionEpochRef,
      setQueue,
    ]
  );

  const toggleQueuePaused = useCallback(async () => {
    if (designPreview) return;
    const guard = captureNativeQueueGuard(
      client,
      activeSessionId,
      sessionEpochRef,
      authIdentityKeyRef
    );
    if (!guard) return;
    try {
      const res = await guard.client.setQueuePaused(guard.sessionId, !queue.paused);
      if (guard.isStale()) return;
      setQueue(res.queue);
      const dispatchedRunId = res.dispatchedRunId || res.runId;
      if (dispatchedRunId && attachToRunStream) {
        void attachToRunStream(guard.sessionId, dispatchedRunId);
      }
    } catch (err) {
      if (!guard.isStale()) reportError(err);
    }
  }, [
    activeSessionId,
    attachToRunStream,
    client,
    designPreview,
    queue.paused,
    reportError,
    sessionEpochRef,
    setQueue,
  ]);

  const sendQueuedMessageNow = useCallback(
    async (itemId: string) => {
      if (designPreview) return;
      const guard = captureNativeQueueGuard(
        client,
        activeSessionId,
        sessionEpochRef,
        authIdentityKeyRef
      );
      if (!guard) return;
      try {
        const res = await guard.client.sendQueuedMessageNow(guard.sessionId, itemId);
        if (guard.isStale()) return;
        setQueue(res.queue);
        const dispatchedRunId = res.dispatchedRunId || res.runId;
        if (dispatchedRunId && attachToRunStream) {
          void attachToRunStream(guard.sessionId, dispatchedRunId);
        }
      } catch (err) {
        if (!guard.isStale()) reportError(err);
      }
    },
    [
      activeSessionId,
      attachToRunStream,
      client,
      designPreview,
      reportError,
      sessionEpochRef,
      setQueue,
    ]
  );

  const itemActions = useNativeQueueItemActions({
    client,
    designPreview,
    activeSessionId,
    sessionEpochRef,
    authIdentityKeyRef,
    queue,
    setQueue,
    setEditingQueuedItem,
    reportError,
  });

  return {
    enqueueMessage,
    toggleQueuePaused,
    sendQueuedMessageNow,
    ...itemActions,
  };
}
