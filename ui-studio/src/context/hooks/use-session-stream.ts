import { useCallback, useRef } from "react";
import {
  isOrrenLimitError,
  type CreateSessionOverrides,
  type OrrenRestClient,
  type OrrenStreamEvent,
} from "../../client/orren-client";
import {
  resolveOrrenMidRunConfig,
  type OrrenCustomContext,
  type OrrenDefaultMidRunBehavior,
  type OrrenEmbedConfig,
  type OrrenEndUserStatus,
  type OrrenLimitEventInfo,
  type OrrenMessageQueueState,
  type OrrenPersistentListPayload,
  type OrrenQueuePauseReason,
  type OrrenSession,
  type OrrenStep,
  type OrrenUploadedFile,
} from "../../types";
import {
  dispatchWebStreamEvent,
  type StreamEventSetters,
} from "./stream-events";

export interface UseSessionStreamParams extends StreamEventSetters {
  mode: "live" | "preview";
  readOnly: boolean;
  persistentMode: boolean;
  config: OrrenEmbedConfig;
  hasLiveCredentials: boolean;
  activeSessionId: string | null;
  activeSessionDoc: OrrenSession | null;
  effectiveSelectedAgentId: string | null;
  stepsLength: number;
  isRunning: boolean;
  pendingAttachments: OrrenUploadedFile[];
  pendingQuestionsCount: number;
  messageQueue: OrrenMessageQueueState;
  midRunDefaultOverride: OrrenDefaultMidRunBehavior | null;
  clientRef: React.MutableRefObject<OrrenRestClient | null>;
  persistentPayloadRef: React.MutableRefObject<OrrenPersistentListPayload | null>;
  activeArtifactIdRef: React.MutableRefObject<string | null>;
  activeDatabaseIdRef: React.MutableRefObject<string | null>;
  activeTableIdRef: React.MutableRefObject<string | null>;
  abortRef: React.MutableRefObject<AbortController | null>;
  sessionEpoch: React.MutableRefObject<number>;
  loadSessionStepsRef: React.MutableRefObject<
    ((sessionId: string, attachIfRunning?: boolean, keepInitialSteps?: boolean) => Promise<void>) | null
  >;
  refreshSessionsRef: React.MutableRefObject<(() => Promise<void>) | null>;
  setActiveSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  setIsRunning: React.Dispatch<React.SetStateAction<boolean>>;
  setPendingAttachments: React.Dispatch<React.SetStateAction<OrrenUploadedFile[]>>;
  setPreviewStepsMap: React.Dispatch<React.SetStateAction<Record<string, OrrenStep[]>>>;
  resetStreamingState: () => void;
  resolveOutgoingContexts: () => Promise<{
    clientContext?: OrrenCustomContext;
    turnContext?: OrrenCustomContext;
  }>;
  emitLimitEvent: (info: OrrenLimitEventInfo) => void;
  refreshEndUserStatus: () => Promise<OrrenEndUserStatus | null>;
  createNewSessionRef: React.MutableRefObject<
    ((overrides?: CreateSessionOverrides) => Promise<OrrenSession | null>) | null
  >;
  enqueueMessageRef: React.MutableRefObject<
    ((content: string, fileIds?: string[]) => Promise<void>) | null
  >;
  updatePreviewQueueRef: React.MutableRefObject<
    ((
      sessionId: string,
      updater: (prev: OrrenMessageQueueState) => OrrenMessageQueueState
    ) => OrrenMessageQueueState) | null
  >;
  runPreviewSimulationRef: React.MutableRefObject<
    ((promptText?: string, newSessionId?: string) => void) | null
  >;
}

function resolveMidRunAction(
  config: OrrenEmbedConfig,
  midRunDefaultOverride: OrrenDefaultMidRunBehavior | null,
  explicit?: OrrenDefaultMidRunBehavior
): OrrenDefaultMidRunBehavior | null {
  const midRun = resolveOrrenMidRunConfig(config.behavior);
  const effectiveDefault: OrrenDefaultMidRunBehavior =
    midRun.allowMessageQueue && midRun.allowSteer
      ? midRunDefaultOverride ?? midRun.defaultMidRunBehavior
      : midRun.allowMessageQueue
        ? "queue"
        : "steer";

  if (explicit === "queue" && midRun.allowMessageQueue) return "queue";
  if (explicit === "steer" && midRun.allowSteer) return "steer";
  if (effectiveDefault === "queue" && midRun.allowMessageQueue) return "queue";
  if (effectiveDefault === "steer" && midRun.allowSteer) return "steer";
  if (midRun.allowMessageQueue) return "queue";
  if (midRun.allowSteer) return "steer";
  return null;
}

async function resolveOrOpenLiveSessionId(
  p: UseSessionStreamParams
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
  const created = await p.createNewSessionRef.current?.();
  return created ? created._id : null;
}

async function handlePreviewSendMessage(
  p: UseSessionStreamParams,
  content: string,
  options?: { midRunAction?: OrrenDefaultMidRunBehavior }
): Promise<void> {
  const midRun = resolveOrrenMidRunConfig(p.config.behavior);
  if (p.isRunning) {
    const action = resolveMidRunAction(
      p.config,
      p.midRunDefaultOverride,
      options?.midRunAction
    );
    if (!action) return;
    if (action === "queue") {
      await p.enqueueMessageRef.current?.(content);
      return;
    }
    if (p.pendingAttachments.length > 0) {
      p.setError(
        "File attachments can only be queued — queue this message or remove attachments to steer."
      );
      return;
    }
    p.setSteps((prev) => [
      ...prev,
      {
        _id: `sim_steer_${Date.now()}`,
        sequence: prev.length + 1,
        kind: "steer_message",
        content,
        createdAt: Date.now(),
      },
    ]);
    return;
  }

  if (
    p.messageQueue.paused &&
    p.messageQueue.items.length > 0 &&
    midRun.allowMessageQueue
  ) {
    await p.enqueueMessageRef.current?.(content);
    return;
  }

  p.setPendingAttachments([]);
  p.setSteps((prev) => {
    if (!prev.some((s) => s.questionStatus === "pending")) return prev;
    const next = prev.map((s) =>
      s.questionStatus === "pending"
        ? {
            ...s,
            questionStatus: "answered_via_message" as const,
            toolResult: JSON.stringify({
              status: "answered_via_message",
              userMessage: content,
            }),
          }
        : s
    );
    if (p.activeSessionId) {
      p.setPreviewStepsMap((m) => ({ ...m, [p.activeSessionId!]: next }));
    }
    return next;
  });
  p.runPreviewSimulationRef.current?.(content);
}

async function handleMidRunLiveSend(
  p: UseSessionStreamParams,
  client: OrrenRestClient,
  sessionId: string,
  content: string,
  epoch: number,
  isWaitingForInput: boolean,
  options?: { midRunAction?: OrrenDefaultMidRunBehavior }
): Promise<boolean> {
  if (isWaitingForInput && p.isRunning) {
    p.setPendingQuestions([]);
    p.setSteps((prev) => [
      ...prev.map((s) =>
        s.questionStatus === "pending"
          ? { ...s, questionStatus: "answered_via_message" as const }
          : s
      ),
      {
        _id: `optimistic_user_${Date.now()}`,
        sequence: prev.length + 1,
        kind: "user_message",
        content,
        createdAt: Date.now(),
      },
    ]);
    try {
      const turnCtxs = await p.resolveOutgoingContexts();
      if (p.sessionEpoch.current !== epoch) return true;
      await client.sendMessageAsync(sessionId, content, undefined, turnCtxs);
    } catch (err) {
      if (p.sessionEpoch.current === epoch) {
        p.setError(
          err instanceof Error ? err.message : "Failed to submit message."
        );
      }
    }
    return true;
  }

  if (p.isRunning) {
    const action = resolveMidRunAction(
      p.config,
      p.midRunDefaultOverride,
      options?.midRunAction
    );
    if (!action) return true;
    if (action === "queue") {
      await p.enqueueMessageRef.current?.(content);
      return true;
    }
    if (p.pendingAttachments.length > 0) {
      p.setError(
        "File attachments can only be queued — queue this message or remove attachments to steer."
      );
      return true;
    }
    try {
      const turnCtxs = await p.resolveOutgoingContexts();
      if (p.sessionEpoch.current !== epoch) return true;
      await client.steerSession(sessionId, content, turnCtxs);
      if (p.sessionEpoch.current !== epoch) return true;
      p.setSteps((prev) => [
        ...prev,
        {
          _id: `optimistic_steer_${Date.now()}`,
          sequence: prev.length + 1,
          kind: "steer_message",
          content,
          createdAt: Date.now(),
        },
      ]);
    } catch (err) {
      if (p.sessionEpoch.current === epoch) {
        p.setError(err instanceof Error ? err.message : "Failed to steer agent.");
      }
    }
    return true;
  }

  const midRun = resolveOrrenMidRunConfig(p.config.behavior);
  if (
    !isWaitingForInput &&
    p.messageQueue.paused &&
    p.messageQueue.items.length > 0 &&
    midRun.allowMessageQueue
  ) {
    await p.enqueueMessageRef.current?.(content);
    return true;
  }

  return false;
}

async function executeLiveSendMessage(
  p: UseSessionStreamParams,
  content: string,
  handleStreamEvent: (ev: OrrenStreamEvent) => void,
  attachToRunStream: (sessionId: string, runId: string) => Promise<void>,
  options?: { midRunAction?: OrrenDefaultMidRunBehavior }
): Promise<void> {
  const client = p.clientRef.current;
  if (!client || !p.hasLiveCredentials) {
    p.setError(
      "Not connected to Orren Gateway. Provide an auth token or embed config."
    );
    return;
  }
  const epoch = p.sessionEpoch.current;
  p.setError(null);
  const sessionId = await resolveOrOpenLiveSessionId(p);
  if (!sessionId || p.sessionEpoch.current !== epoch) return;

  const isWaitingForInput =
    p.pendingQuestionsCount > 0 ||
    p.activeSessionDoc?.status === "waiting_for_input";
  if (
    await handleMidRunLiveSend(
      p,
      client,
      sessionId,
      content,
      epoch,
      isWaitingForInput,
      options
    )
  ) {
    return;
  }

  const attachmentsToSend = [...p.pendingAttachments];
  const fileIds = attachmentsToSend.map((f) => f._id);
  p.setPendingAttachments([]);
  p.setSteps((prev) => [
    ...prev,
    {
      _id: `optimistic_user_${Date.now()}`,
      sequence: p.stepsLength + 1,
      kind: "user_message",
      content,
      attachments: attachmentsToSend.map((f) => ({
        fileId: f._id,
        filename: f.filename,
        mimeType: f.mimeType,
        sizeBytes: f.sizeBytes,
        virtualPath: f.virtualPath,
      })),
      createdAt: Date.now(),
    },
  ]);

  p.setIsRunning(true);
  p.setIsCompacting(false);
  p.setStreamingThinking("");
  p.setStreamingText("");
  p.setLiveTools([]);
  p.pendingNextRunIdRef.current = null;

  p.abortRef.current?.abort();
  const controller = new AbortController();
  p.abortRef.current = controller;
  let handoffToQueuedRunId: string | null = null;

  try {
    const turnCtxs = await p.resolveOutgoingContexts();
    if (
      p.sessionEpoch.current !== epoch ||
      p.abortRef.current !== controller ||
      controller.signal.aborted
    ) {
      return;
    }
    await client.sendMessageStream(
      sessionId,
      {
        content,
        fileIds,
        ...turnCtxs,
        activeArtifactId: p.activeArtifactIdRef.current,
        activeDatabaseId: p.activeDatabaseIdRef.current,
        activeTableId: p.activeTableIdRef.current,
      },
      (ev) => {
        if (
          p.sessionEpoch.current !== epoch ||
          p.abortRef.current !== controller ||
          controller.signal.aborted
        ) {
          return;
        }
        handleStreamEvent(ev);
      },
      controller.signal
    );
    if (
      p.sessionEpoch.current !== epoch ||
      p.abortRef.current !== controller ||
      controller.signal.aborted
    ) {
      return;
    }
    handoffToQueuedRunId = p.pendingNextRunIdRef.current;
    p.pendingNextRunIdRef.current = null;
    await p.loadSessionStepsRef.current?.(sessionId, false);
    if (p.sessionEpoch.current !== epoch) return;
    void p.refreshSessionsRef.current?.();
    void p.refreshEndUserStatus();
    if (handoffToQueuedRunId) {
      void attachToRunStream(sessionId, handoffToQueuedRunId);
      return;
    }
  } catch (err) {
    if (
      p.sessionEpoch.current === epoch &&
      p.abortRef.current === controller &&
      !controller.signal.aborted
    ) {
      if (isOrrenLimitError(err)) {
        p.emitLimitEvent(err.limitInfo);
        void p.refreshEndUserStatus();
      } else {
        p.setError(err instanceof Error ? err.message : "Failed to send message.");
      }
    }
  } finally {
    if (!handoffToQueuedRunId && p.abortRef.current === controller) {
      p.setIsRunning(false);
      p.setIsCompacting(false);
      p.setStreamingThinking("");
      p.setStreamingText("");
      p.setLiveTools([]);
      p.abortRef.current = null;
    }
  }
}

function useSessionControls(
  paramsRef: React.MutableRefObject<UseSessionStreamParams>
) {
  const steer = useCallback(async (content: string) => {
    const p = paramsRef.current;
    if (p.readOnly || !p.activeSessionId || !content.trim()) return;
    if (p.mode === "preview") {
      p.setSteps((prev) => [
        ...prev,
        {
          _id: `sim_steer_${Date.now()}`,
          sequence: prev.length + 1,
          kind: "steer_message",
          content: content.trim(),
          createdAt: Date.now(),
        },
      ]);
      return;
    }
    if (!p.clientRef.current) return;
    try {
      const turnCtxs = await p.resolveOutgoingContexts();
      await p.clientRef.current.steerSession(
        p.activeSessionId,
        content.trim(),
        turnCtxs
      );
    } catch (err) {
      p.setError(err instanceof Error ? err.message : "Failed to steer run.");
    }
  }, [paramsRef]);

  const cancel = useCallback(async () => {
    const p = paramsRef.current;
    if (p.readOnly) return;
    if (p.mode === "preview") {
      if (p.activeSessionId && p.messageQueue.items.length > 0) {
        p.updatePreviewQueueRef.current?.(p.activeSessionId, (prev) => ({
          ...prev,
          paused: true,
          pauseReason: "cancelled" as OrrenQueuePauseReason,
        }));
      }
      p.resetStreamingState();
      return;
    }
    const epoch = p.sessionEpoch.current;
    p.abortRef.current?.abort();
    if (p.activeSessionId && p.clientRef.current) {
      try {
        await p.clientRef.current.cancelSession(p.activeSessionId);
        if (epoch !== p.sessionEpoch.current) return;
        await p.loadSessionStepsRef.current?.(p.activeSessionId, false);
      } catch (err) {
        if (epoch !== p.sessionEpoch.current) return;
        p.setError(err instanceof Error ? err.message : "Failed to cancel run.");
      }
    }
    if (epoch === p.sessionEpoch.current) p.resetStreamingState();
  }, [paramsRef]);

  const compactSession = useCallback(async (customInstructions?: string) => {
    const p = paramsRef.current;
    if (p.readOnly || !p.activeSessionId || p.mode !== "live" || !p.clientRef.current) {
      return;
    }
    p.setIsCompacting(true);
    p.setError(null);
    try {
      await p.clientRef.current.compactSession(p.activeSessionId, customInstructions);
      await p.loadSessionStepsRef.current?.(p.activeSessionId, false);
    } catch (err) {
      p.setError(err instanceof Error ? err.message : "Failed to compact context.");
    } finally {
      p.setIsCompacting(false);
    }
  }, [paramsRef]);

  const pauseSession = useCallback(async () => {
    const p = paramsRef.current;
    if (p.readOnly || !p.activeSessionId || p.mode !== "live" || !p.clientRef.current) {
      return;
    }
    p.setError(null);
    try {
      await p.clientRef.current.pauseSession(p.activeSessionId);
      await p.loadSessionStepsRef.current?.(p.activeSessionId, false);
    } catch (err) {
      p.setError(err instanceof Error ? err.message : "Failed to pause sandbox.");
    }
  }, [paramsRef]);

  const updateMcpPlaceholders = useCallback(
    async (
      placeholders: Record<string, string>,
      patchMode: "merge" | "replace" = "merge"
    ) => {
      const p = paramsRef.current;
      if (p.readOnly || !p.activeSessionId || p.mode !== "live" || !p.clientRef.current) {
        return;
      }
      p.setError(null);
      await p.clientRef.current.updateMcpPlaceholders(
        p.activeSessionId,
        placeholders,
        patchMode
      );
      await p.loadSessionStepsRef.current?.(p.activeSessionId, false);
    },
    [paramsRef]
  );

  const updateCliPlaceholders = useCallback(
    async (
      placeholders: Record<string, string>,
      patchMode: "merge" | "replace" = "merge"
    ) => {
      const p = paramsRef.current;
      if (p.readOnly || !p.activeSessionId || p.mode !== "live" || !p.clientRef.current) {
        return;
      }
      p.setError(null);
      await p.clientRef.current.updateCliPlaceholders(
        p.activeSessionId,
        placeholders,
        patchMode
      );
      await p.loadSessionStepsRef.current?.(p.activeSessionId, false);
    },
    [paramsRef]
  );

  const updateSessionContext = useCallback(
    async (context: OrrenCustomContext | null, options?: { merge?: boolean }) => {
      const p = paramsRef.current;
      if (p.readOnly || !p.activeSessionId || p.mode !== "live" || !p.clientRef.current) {
        return;
      }
      p.setError(null);
      const res = await p.clientRef.current.updateSessionContext(
        p.activeSessionId,
        context,
        options
      );
      if (res.session) p.setActiveSessionDoc(res.session);
      else await p.loadSessionStepsRef.current?.(p.activeSessionId, false);
    },
    [paramsRef]
  );

  const refreshMcpConnectLink = useCallback(async (mcpServerId: string) => {
    const p = paramsRef.current;
    if (!p.activeSessionId || p.mode !== "live" || !p.clientRef.current) return null;
    return p.clientRef.current.createMcpConnectLink(p.activeSessionId, mcpServerId);
  }, [paramsRef]);

  return {
    steer,
    cancel,
    compactSession,
    pauseSession,
    updateMcpPlaceholders,
    updateCliPlaceholders,
    updateSessionContext,
    refreshMcpConnectLink,
  };
}

export function useSessionStream(params: UseSessionStreamParams) {
  const paramsRef = useRef(params);
  paramsRef.current = params;

  const handleStreamEvent = useCallback((ev: OrrenStreamEvent) => {
    dispatchWebStreamEvent(ev, paramsRef.current);
  }, []);

  const attachToRunStream = useCallback(
    async (sessionId: string, initialRunId: string) => {
      const p = paramsRef.current;
      if (!p.clientRef.current || !p.hasLiveCredentials) return;
      const epoch = p.sessionEpoch.current;
      let currentRunId: string | null = initialRunId;
      let lastController: AbortController | null = null;
      try {
        while (currentRunId && p.sessionEpoch.current === epoch) {
          p.abortRef.current?.abort();
          const controller = new AbortController();
          p.abortRef.current = controller;
          lastController = controller;
          p.pendingNextRunIdRef.current = null;
          p.setIsRunning(true);
          p.setIsCompacting(false);
          p.setStreamingThinking("");
          p.setStreamingText("");
          p.setLiveTools([]);
          await p.clientRef.current
            .attachRunEventsStream(
              sessionId,
              currentRunId,
              (ev) => {
                if (
                  p.sessionEpoch.current !== epoch ||
                  p.abortRef.current !== controller ||
                  controller.signal.aborted
                ) {
                  return;
                }
                handleStreamEvent(ev);
              },
              controller.signal
            )
            .catch(() => {});
          if (
            controller.signal.aborted ||
            p.abortRef.current !== controller ||
            p.sessionEpoch.current !== epoch
          ) {
            return;
          }
          const nextRunId = p.pendingNextRunIdRef.current;
          p.pendingNextRunIdRef.current = null;
          await p.loadSessionStepsRef.current?.(sessionId, false);
          if (p.sessionEpoch.current !== epoch) return;
          void p.refreshSessionsRef.current?.();
          currentRunId = nextRunId && nextRunId !== currentRunId ? nextRunId : null;
        }
      } finally {
        if (lastController && p.abortRef.current === lastController) {
          p.setIsRunning(false);
          p.setIsCompacting(false);
          p.setStreamingThinking("");
          p.setStreamingText("");
          p.setLiveTools([]);
          p.abortRef.current = null;
        }
      }
    },
    [handleStreamEvent]
  );

  const sendMessage = useCallback(
    async (
      rawContent: string,
      options?: { midRunAction?: OrrenDefaultMidRunBehavior }
    ) => {
      const p = paramsRef.current;
      if (p.readOnly) return;
      const content = rawContent.trim();
      if (!content && p.pendingAttachments.length === 0) return;
      if (p.mode === "preview") {
        await handlePreviewSendMessage(p, content, options);
        return;
      }
      await executeLiveSendMessage(
        p,
        content,
        handleStreamEvent,
        attachToRunStream,
        options
      );
    },
    [attachToRunStream, handleStreamEvent]
  );

  const controls = useSessionControls(paramsRef);

  return {
    handleStreamEvent,
    attachToRunStream,
    sendMessage,
    ...controls,
  };
}
