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
  type OrrenUserQuestionRecord,
} from "../../types";
import {
  dispatchWebStreamEvent,
  type StreamEventSetters,
} from "./stream-events";

export interface UseSessionStreamParams extends StreamEventSetters {
  mode: "live" | "preview";
  readOnly: boolean;
  persistentMode: boolean;
  authIdentityKey?: string;
  config: OrrenEmbedConfig;
  hasLiveCredentials: boolean;
  activeSessionId: string | null;
  activeSessionDoc: OrrenSession | null;
  effectiveSelectedAgentId: string | null;
  stepsLength: number;
  isRunning: boolean;
  pendingAttachments: OrrenUploadedFile[];
  pendingQuestions?: OrrenUserQuestionRecord[];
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
    ((
      sessionId: string,
      attachIfRunning?: boolean,
      keepInitialSteps?: boolean,
      forceCheckActiveRun?: boolean
    ) => Promise<void>) | null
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

function isClientInvalidated(client: OrrenRestClient | null | undefined): boolean {
  return Boolean(
    client &&
      typeof client.isAuthInvalidated === "function" &&
      client.isAuthInvalidated()
  );
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

function isTimeoutError(err: unknown): boolean {
  return err instanceof Error && err.name === "TimeoutError";
}

let optimisticMessageSeq = 0;

function nextOptimisticUserStepId(): string {
  optimisticMessageSeq += 1;
  return `optimistic_user_${Date.now()}_${optimisticMessageSeq}`;
}

interface LiveStreamControlGuard {
  client: OrrenRestClient;
  sessionId: string;
  isStale: () => boolean;
}

function captureStreamControlGuard(
  paramsRef: React.MutableRefObject<UseSessionStreamParams>,
  authIdentityKeyRef: React.MutableRefObject<string | undefined>
): LiveStreamControlGuard | null {
  const p = paramsRef.current;
  const capturedClient = p.clientRef.current;
  const capturedSessionId = p.activeSessionId;
  if (!capturedClient || !capturedSessionId || isClientInvalidated(capturedClient)) {
    return null;
  }
  const capturedEpoch = p.sessionEpoch.current;
  const capturedIdentity = authIdentityKeyRef.current;
  return {
    client: capturedClient,
    sessionId: capturedSessionId,
    isStale: () =>
      paramsRef.current.sessionEpoch.current !== capturedEpoch ||
      authIdentityKeyRef.current !== capturedIdentity ||
      isClientInvalidated(capturedClient),
  };
}

async function resolveOrOpenLiveSessionId(
  p: UseSessionStreamParams,
  capturedClient: OrrenRestClient,
  authIdentityKeyRef: React.MutableRefObject<string | undefined>,
  capturedIdentity: string | undefined,
  initialEpoch: number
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
    if (targetAgent) {
      const opened = await capturedClient.openPersistentAgent(targetAgent);
      if (
        p.sessionEpoch.current !== initialEpoch ||
        isClientInvalidated(capturedClient) ||
        authIdentityKeyRef.current !== capturedIdentity
      ) {
        return null;
      }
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
  isStale: () => boolean,
  isWaitingForInput: boolean,
  options?: { midRunAction?: OrrenDefaultMidRunBehavior }
): Promise<boolean> {
  if (isWaitingForInput && p.isRunning) {
    const prevPendingQuestions = p.pendingQuestions ?? [];
    const optimisticId = nextOptimisticUserStepId();
    const answeredStepIds = new Set<string>();
    p.setPendingQuestions([]);
    p.setSteps((prev) => [
      ...prev.map((s) => {
        if (s.questionStatus === "pending") {
          answeredStepIds.add(s._id);
          return { ...s, questionStatus: "answered_via_message" as const };
        }
        return s;
      }),
      {
        _id: optimisticId,
        sequence: prev.length + 1,
        kind: "user_message",
        content,
        createdAt: Date.now(),
      },
    ]);
    try {
      const turnCtxs = await p.resolveOutgoingContexts();
      if (isStale()) return true;
      await client.sendMessageAsync(sessionId, content, undefined, turnCtxs);
    } catch (err) {
      if (!isStale() && !isAbortError(err)) {
        p.setSteps((prev) =>
          prev
            .filter((s) => s._id !== optimisticId)
            .map((s) =>
              answeredStepIds.has(s._id)
                ? { ...s, questionStatus: "pending" as const }
                : s
            )
        );
        if (prevPendingQuestions.length > 0) {
          p.setPendingQuestions(prevPendingQuestions);
        } else {
          p.setIsRunning(false);
        }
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
      if (isStale()) return true;
      await client.steerSession(sessionId, content, turnCtxs);
      if (isStale()) return true;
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
      if (!isStale() && !isAbortError(err)) {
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
  authIdentityKeyRef: React.MutableRefObject<string | undefined>,
  content: string,
  handleStreamEvent: (ev: OrrenStreamEvent) => void,
  attachToRunStream: (sessionId: string, runId: string) => Promise<void>,
  options?: { midRunAction?: OrrenDefaultMidRunBehavior }
): Promise<void> {
  const capturedClient = p.clientRef.current;
  if (!capturedClient || !p.hasLiveCredentials) {
    p.setError(
      "Not connected to Orren Gateway. Provide an auth token or embed config."
    );
    return;
  }
  if (isClientInvalidated(capturedClient)) return;
  const capturedIdentity = authIdentityKeyRef.current;
  const hadActiveSession = Boolean(p.activeSessionId);
  const initialEpoch = p.sessionEpoch.current;
  p.setError(null);
  let sessionId: string | null = null;
  try {
    sessionId = await resolveOrOpenLiveSessionId(
      p,
      capturedClient,
      authIdentityKeyRef,
      capturedIdentity,
      initialEpoch
    );
  } catch (err) {
    if (
      !isAbortError(err) &&
      !isClientInvalidated(capturedClient) &&
      authIdentityKeyRef.current === capturedIdentity &&
      ((!hadActiveSession && !p.persistentMode) ||
        p.sessionEpoch.current === initialEpoch)
    ) {
      p.setError(err instanceof Error ? err.message : "Failed to open session.");
    }
    return;
  }
  if (
    !sessionId ||
    isClientInvalidated(capturedClient) ||
    authIdentityKeyRef.current !== capturedIdentity ||
    (hadActiveSession && p.sessionEpoch.current !== initialEpoch) ||
    (p.persistentMode && p.sessionEpoch.current !== initialEpoch)
  ) {
    return;
  }
  const epoch =
    hadActiveSession || p.persistentMode ? initialEpoch : p.sessionEpoch.current;
  const isStale = () =>
    p.sessionEpoch.current !== epoch ||
    authIdentityKeyRef.current !== capturedIdentity ||
    isClientInvalidated(capturedClient);

  const isWaitingForInput =
    p.pendingQuestionsCount > 0 ||
    p.activeSessionDoc?.status === "waiting_for_input";
  if (
    await handleMidRunLiveSend(
      p,
      capturedClient,
      sessionId,
      content,
      isStale,
      isWaitingForInput,
      options
    )
  ) {
    return;
  }

  const attachmentsToSend = [...p.pendingAttachments];
  const fileIds = attachmentsToSend.map((f) => f._id);
  const optimisticId = nextOptimisticUserStepId();
  p.setPendingAttachments([]);
  p.setSteps((prev) => [
    ...prev,
    {
      _id: optimisticId,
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
  let receivedServerEvent = false;
  let reconcileAfterTimeout = false;

  try {
    const turnCtxs = await p.resolveOutgoingContexts();
    if (isStale() || p.abortRef.current !== controller || controller.signal.aborted) {
      return;
    }
    await capturedClient.sendMessageStream(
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
        if (isStale() || p.abortRef.current !== controller || controller.signal.aborted) {
          return;
        }
        receivedServerEvent = true;
        handleStreamEvent(ev);
      },
      controller.signal
    );
    if (isStale() || p.abortRef.current !== controller || controller.signal.aborted) {
      return;
    }
    handoffToQueuedRunId = p.pendingNextRunIdRef.current;
    p.pendingNextRunIdRef.current = null;
    await p.loadSessionStepsRef.current?.(sessionId, false);
    if (isStale()) return;
    void p.refreshSessionsRef.current?.();
    void p.refreshEndUserStatus();
    if (handoffToQueuedRunId) {
      void attachToRunStream(sessionId, handoffToQueuedRunId);
      return;
    }
  } catch (err) {
    if (
      !isStale() &&
      !isAbortError(err) &&
      p.abortRef.current === controller &&
      !controller.signal.aborted
    ) {
      if (!receivedServerEvent) {
        p.setSteps((prev) => prev.filter((s) => s._id !== optimisticId));
        if (attachmentsToSend.length > 0) {
          p.setPendingAttachments((prev) =>
            prev.length === 0 ? attachmentsToSend : prev
          );
        }
      }
      if (receivedServerEvent || isTimeoutError(err)) {
        reconcileAfterTimeout = true;
      }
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
      if (reconcileAfterTimeout && !isStale()) {
        void p.loadSessionStepsRef.current?.(sessionId, true, true);
      }
    }
  }
}

function useSessionSettingsControls(
  paramsRef: React.MutableRefObject<UseSessionStreamParams>,
  authIdentityKeyRef: React.MutableRefObject<string | undefined>
) {
  const updateMcpPlaceholders = useCallback(
    async (
      placeholders: Record<string, string>,
      patchMode: "merge" | "replace" = "merge"
    ) => {
      const p = paramsRef.current;
      if (p.readOnly || p.mode !== "live") return;
      const guard = captureStreamControlGuard(paramsRef, authIdentityKeyRef);
      if (!guard) return;
      p.setError(null);
      try {
        await guard.client.updateMcpPlaceholders(
          guard.sessionId,
          placeholders,
          patchMode
        );
        if (guard.isStale()) return;
        await p.loadSessionStepsRef.current?.(guard.sessionId, false);
      } catch (err) {
        if (guard.isStale() || isAbortError(err)) return;
        throw err;
      }
    },
    [authIdentityKeyRef, paramsRef]
  );

  const updateCliPlaceholders = useCallback(
    async (
      placeholders: Record<string, string>,
      patchMode: "merge" | "replace" = "merge"
    ) => {
      const p = paramsRef.current;
      if (p.readOnly || p.mode !== "live") return;
      const guard = captureStreamControlGuard(paramsRef, authIdentityKeyRef);
      if (!guard) return;
      p.setError(null);
      try {
        await guard.client.updateCliPlaceholders(
          guard.sessionId,
          placeholders,
          patchMode
        );
        if (guard.isStale()) return;
        await p.loadSessionStepsRef.current?.(guard.sessionId, false);
      } catch (err) {
        if (guard.isStale() || isAbortError(err)) return;
        throw err;
      }
    },
    [authIdentityKeyRef, paramsRef]
  );

  const updateSessionContext = useCallback(
    async (context: OrrenCustomContext | null, options?: { merge?: boolean }) => {
      const p = paramsRef.current;
      if (p.readOnly || p.mode !== "live") return;
      const guard = captureStreamControlGuard(paramsRef, authIdentityKeyRef);
      if (!guard) return;
      p.setError(null);
      try {
        const res = await guard.client.updateSessionContext(
          guard.sessionId,
          context,
          options
        );
        if (guard.isStale()) return;
        if (res.session) p.setActiveSessionDoc(res.session);
        else await p.loadSessionStepsRef.current?.(guard.sessionId, false);
      } catch (err) {
        if (guard.isStale() || isAbortError(err)) return;
        throw err;
      }
    },
    [authIdentityKeyRef, paramsRef]
  );

  const refreshMcpConnectLink = useCallback(async (mcpServerId: string) => {
    const p = paramsRef.current;
    if (p.mode !== "live") return null;
    const guard = captureStreamControlGuard(paramsRef, authIdentityKeyRef);
    if (!guard) return null;
    try {
      const link = await guard.client.createMcpConnectLink(guard.sessionId, mcpServerId);
      if (guard.isStale()) return null;
      return link;
    } catch (err) {
      if (guard.isStale() || isAbortError(err)) return null;
      throw err;
    }
  }, [authIdentityKeyRef, paramsRef]);

  return {
    updateMcpPlaceholders,
    updateCliPlaceholders,
    updateSessionContext,
    refreshMcpConnectLink,
  };
}

function useSessionControls(
  paramsRef: React.MutableRefObject<UseSessionStreamParams>,
  authIdentityKeyRef: React.MutableRefObject<string | undefined>
) {
  const steer = useCallback(async (content: string) => {
    const p = paramsRef.current;
    const trimmed = content.trim();
    if (p.readOnly || !p.activeSessionId || !trimmed) return;
    if (p.mode === "preview") {
      p.setSteps((prev) => [
        ...prev,
        {
          _id: `sim_steer_${Date.now()}`,
          sequence: prev.length + 1,
          kind: "steer_message",
          content: trimmed,
          createdAt: Date.now(),
        },
      ]);
      return;
    }
    const guard = captureStreamControlGuard(paramsRef, authIdentityKeyRef);
    if (!guard) return;
    try {
      const turnCtxs = await p.resolveOutgoingContexts();
      if (guard.isStale()) return;
      await guard.client.steerSession(guard.sessionId, trimmed, turnCtxs);
    } catch (err) {
      if (!guard.isStale() && !isAbortError(err)) {
        p.setError(err instanceof Error ? err.message : "Failed to steer run.");
      }
    }
  }, [authIdentityKeyRef, paramsRef]);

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
    const capturedEpoch = p.sessionEpoch.current;
    const capturedIdentity = authIdentityKeyRef.current;
    const capturedClient = p.clientRef.current;
    const capturedSessionId = p.activeSessionId;
    const isStale = () =>
      paramsRef.current.sessionEpoch.current !== capturedEpoch ||
      authIdentityKeyRef.current !== capturedIdentity ||
      isClientInvalidated(capturedClient);
    p.abortRef.current?.abort();
    if (capturedSessionId && capturedClient && !isClientInvalidated(capturedClient)) {
      try {
        await capturedClient.cancelSession(capturedSessionId);
        if (isStale()) return;
        await p.loadSessionStepsRef.current?.(capturedSessionId, false);
      } catch (err) {
        if (isStale() || isAbortError(err)) return;
        p.setError(err instanceof Error ? err.message : "Failed to cancel run.");
      }
    }
    if (!isStale()) p.resetStreamingState();
  }, [authIdentityKeyRef, paramsRef]);

  const compactSession = useCallback(async (customInstructions?: string) => {
    const p = paramsRef.current;
    if (p.readOnly || p.mode !== "live") return;
    const guard = captureStreamControlGuard(paramsRef, authIdentityKeyRef);
    if (!guard) return;
    p.setIsCompacting(true);
    p.setError(null);
    try {
      await guard.client.compactSession(guard.sessionId, customInstructions);
      if (guard.isStale()) return;
      await p.loadSessionStepsRef.current?.(guard.sessionId, false);
    } catch (err) {
      if (!guard.isStale() && !isAbortError(err)) {
        p.setError(err instanceof Error ? err.message : "Failed to compact context.");
      }
    } finally {
      if (!guard.isStale()) p.setIsCompacting(false);
    }
  }, [authIdentityKeyRef, paramsRef]);

  const pauseSession = useCallback(async () => {
    const p = paramsRef.current;
    if (p.readOnly || p.mode !== "live") return;
    const guard = captureStreamControlGuard(paramsRef, authIdentityKeyRef);
    if (!guard) return;
    p.setError(null);
    try {
      await guard.client.pauseSession(guard.sessionId);
      if (guard.isStale()) return;
      await p.loadSessionStepsRef.current?.(guard.sessionId, false);
    } catch (err) {
      if (!guard.isStale() && !isAbortError(err)) {
        p.setError(err instanceof Error ? err.message : "Failed to pause sandbox.");
      }
    }
  }, [authIdentityKeyRef, paramsRef]);

  const settingsControls = useSessionSettingsControls(paramsRef, authIdentityKeyRef);

  return {
    steer,
    cancel,
    compactSession,
    pauseSession,
    ...settingsControls,
  };
}

export function useSessionStream(params: UseSessionStreamParams) {
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const authIdentityKeyRef = useRef(params.authIdentityKey);
  authIdentityKeyRef.current = params.authIdentityKey;

  const handleStreamEvent = useCallback((ev: OrrenStreamEvent) => {
    dispatchWebStreamEvent(ev, paramsRef.current);
  }, []);

  const attachToRunStream = useCallback(
    async (sessionId: string, initialRunId: string) => {
      const p = paramsRef.current;
      const capturedClient = p.clientRef.current;
      if (!capturedClient || !p.hasLiveCredentials || isClientInvalidated(capturedClient)) {
        return;
      }
      const epoch = p.sessionEpoch.current;
      const capturedIdentity = authIdentityKeyRef.current;
      const isStale = () =>
        p.sessionEpoch.current !== epoch ||
        authIdentityKeyRef.current !== capturedIdentity ||
        isClientInvalidated(capturedClient);
      let currentRunId: string | null = initialRunId;
      let lastController: AbortController | null = null;
      try {
        while (currentRunId && !isStale()) {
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
          await capturedClient
            .attachRunEventsStream(
              sessionId,
              currentRunId,
              (ev) => {
                if (
                  isStale() ||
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
            isStale()
          ) {
            return;
          }
          const nextRunId = p.pendingNextRunIdRef.current;
          p.pendingNextRunIdRef.current = null;
          await p.loadSessionStepsRef.current?.(sessionId, false);
          if (isStale()) return;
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
        authIdentityKeyRef,
        content,
        handleStreamEvent,
        attachToRunStream,
        options
      );
    },
    [attachToRunStream, handleStreamEvent]
  );

  const controls = useSessionControls(paramsRef, authIdentityKeyRef);

  return {
    handleStreamEvent,
    attachToRunStream,
    sendMessage,
    ...controls,
  };
}
