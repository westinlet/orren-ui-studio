import { useCallback, useRef } from "react";
import type {
  OrrenNativeClient,
  OrrenStreamEvent,
} from "../../client/orren-native-client";
import type {
  OrrenAgentInfo,
  OrrenCustomContext,
  OrrenEmbedConfig,
  OrrenFileAttachment,
  OrrenMessageQueueState,
  OrrenPickedFile,
  OrrenSession,
  OrrenStep,
  OrrenToolApprovalRecord,
  OrrenUserQuestionRecord,
} from "../../types";

interface StreamBuffer {
  text: string;
  reasoning: string;
  toolCalls: NonNullable<OrrenStep["toolCalls"]>;
  usage?: OrrenStep["usage"];
}

export interface UseNativeStreamParams {
  client: OrrenNativeClient;
  config: OrrenEmbedConfig;
  readOnly: boolean;
  designPreview: boolean;
  agents: OrrenAgentInfo[];
  selectedAgentId: string | null;
  activeSessionId: string | null;
  stepsLength: number;
  streamAbortRef: React.MutableRefObject<AbortController | null>;
  sessionEpochRef: React.MutableRefObject<number>;
  clientContext?: OrrenCustomContext | null;
  getTurnContext?: () =>
    | OrrenCustomContext
    | null
    | undefined
    | Promise<OrrenCustomContext | null | undefined>;
  setActiveSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  setSessions: React.Dispatch<React.SetStateAction<OrrenSession[]>>;
  setSteps: React.Dispatch<React.SetStateAction<OrrenStep[]>>;
  setIsStreaming: React.Dispatch<React.SetStateAction<boolean>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  setPendingApprovals: React.Dispatch<React.SetStateAction<OrrenToolApprovalRecord[]>>;
  setPendingQuestions: React.Dispatch<React.SetStateAction<OrrenUserQuestionRecord[]>>;
  setQueue: React.Dispatch<React.SetStateAction<OrrenMessageQueueState>>;
  loadSessionDetail: (sessionId: string) => Promise<void>;
  refreshSessions: () => Promise<void>;
  reportError: (err: unknown) => void;
  onSessionChange?: (session: OrrenSession | null) => void;
}

function applyToolStreamEvent(
  evt: OrrenStreamEvent,
  assistantStepId: string,
  waitMode: boolean,
  bufferedRef: StreamBuffer,
  setSteps: React.Dispatch<React.SetStateAction<OrrenStep[]>>
): boolean {
  if (evt.type === "tool_call_start" || evt.type === "tool_start") {
    const now = Date.now();
    const id = evt.toolCallId || `tc_${now}`;
    bufferedRef.toolCalls = [
      ...bufferedRef.toolCalls.filter((t) => t.id !== id),
      {
        id,
        name: evt.toolName || "tool",
        mcpServerName: evt.mcpServerName,
        args: evt.args,
        startedAt: now,
        status: "running",
      },
    ];
    if (!waitMode) {
      setSteps((prev) =>
        prev.map((s) =>
          s._id === assistantStepId
            ? { ...s, toolCalls: [...bufferedRef.toolCalls] }
            : s
        )
      );
    }
    return true;
  }

  if (
    evt.type === "tool_end" ||
    evt.type === "tool_call_end" ||
    evt.type === "tool_result"
  ) {
    const id = evt.toolCallId || "";
    const finishedAt = Date.now();
    bufferedRef.toolCalls = bufferedRef.toolCalls.map((t) =>
      t.id === id
        ? {
            ...t,
            mcpServerName: evt.mcpServerName ?? t.mcpServerName,
            result: evt.result,
            isError: evt.isError,
            finishedAt,
            durationMs:
              t.startedAt !== undefined
                ? Math.max(0, finishedAt - t.startedAt)
                : t.durationMs,
            status: evt.isError ? "error" : "done",
          }
        : t
    );
    if (!waitMode) {
      setSteps((prev) =>
        prev.map((s) =>
          s._id === assistantStepId
            ? { ...s, toolCalls: [...bufferedRef.toolCalls] }
            : s
        )
      );
    }
    return true;
  }
  return false;
}

function dispatchNativeStreamEvent(
  evt: OrrenStreamEvent,
  assistantStepId: string,
  waitMode: boolean,
  bufferedRef: StreamBuffer,
  params: Pick<
    UseNativeStreamParams,
    | "activeSessionId"
    | "setError"
    | "setPendingApprovals"
    | "setPendingQuestions"
    | "setQueue"
    | "setSessions"
    | "setSteps"
  >
): void {
  const {
    activeSessionId,
    setError,
    setPendingApprovals,
    setPendingQuestions,
    setQueue,
    setSessions,
    setSteps,
  } = params;

  if (evt.type === "text_delta" || evt.type === "content_delta") {
    bufferedRef.text += evt.delta ?? "";
    if (!waitMode) {
      setSteps((prev) =>
        prev.map((s) =>
          s._id === assistantStepId
            ? { ...s, content: bufferedRef.text, isStreaming: true }
            : s
        )
      );
    }
  } else if (evt.type === "thinking_delta" || evt.type === "reasoning_delta") {
    bufferedRef.reasoning += evt.delta ?? "";
    if (!waitMode) {
      setSteps((prev) =>
        prev.map((s) =>
          s._id === assistantStepId
            ? { ...s, reasoning: bufferedRef.reasoning, isStreaming: true }
            : s
        )
      );
    }
  } else if (
    applyToolStreamEvent(evt, assistantStepId, waitMode, bufferedRef, setSteps)
  ) {
    return;
  } else if (evt.type === "tool_approval_required" && evt.approval) {
    const incomingId = evt.approval.approvalId || evt.approval._id;
    setPendingApprovals((prev) => [
      ...prev.filter((a) => (a.approvalId || a._id) !== incomingId),
      evt.approval!,
    ]);
  } else if (evt.type === "tool_approval_resolved") {
    const resolvedId =
      evt.approval?.approvalId || evt.approval?._id || evt.approvalId;
    if (resolvedId) {
      setPendingApprovals((prev) =>
        prev.filter((a) => a._id !== resolvedId && a.approvalId !== resolvedId)
      );
    }
  } else if (evt.type === "user_question_required" && evt.question) {
    const incomingId = evt.question.questionId || evt.question._id;
    setPendingQuestions((prev) => [
      ...prev.filter((q) => (q.questionId || q._id) !== incomingId),
      evt.question!,
    ]);
  } else if (evt.type === "user_question_resolved") {
    const resolvedId =
      evt.question?.questionId || evt.question?._id || evt.questionId;
    if (resolvedId) {
      setPendingQuestions((prev) =>
        prev.filter((q) => q._id !== resolvedId && q.questionId !== resolvedId)
      );
    }
  } else if (evt.type === "session_redirect") {
    // Gateway multi-machine handoff notification — clear transient error cleanly.
    setError(null);
  } else if (evt.type === "mcp_oauth_required") {
    const serverName = evt.serverName ?? evt.mcpServerName ?? "MCP integration";
    if (evt.mcpServerId && evt.connectUrl) {
      const payload = JSON.stringify({
        type: "orren_mcp_oauth_connect",
        status: "awaiting_user_authorization",
        mcpServerId: evt.mcpServerId,
        serverName,
        reason: evt.reason ?? null,
        connectUrl: evt.connectUrl,
        ...(typeof evt.expiresAt === "number" ? { expiresAt: evt.expiresAt } : {}),
      });
      const callId = evt.toolCallId || `mcp_oauth_${evt.mcpServerId}`;
      bufferedRef.toolCalls = [
        ...bufferedRef.toolCalls.filter((t) => t.id !== callId),
        {
          id: callId,
          name: "connect_mcp_server",
          mcpServerName: serverName,
          args: { serverName, ...(evt.reason ? { reason: evt.reason } : {}) },
          result: payload,
          status: "done",
          startedAt: Date.now(),
          finishedAt: Date.now(),
        },
      ];
      setSteps((prev) =>
        prev.map((s) =>
          s._id === assistantStepId
            ? { ...s, toolCalls: [...bufferedRef.toolCalls] }
            : s
        )
      );
    }
  } else if (evt.type === "session_title_updated" && evt.title) {
    const sid = evt.sessionId || activeSessionId;
    setSessions((prev) =>
      prev.map((s) => (s._id === sid ? { ...s, title: evt.title } : s))
    );
  } else if (evt.type === "plan_update") {
    const sid = evt.sessionId || activeSessionId;
    if (sid) {
      setSessions((prev) =>
        prev.map((s) =>
          s._id === sid ? { ...s, taskPlan: evt.taskPlan ?? null } : s
        )
      );
    }
  } else if (evt.type === "queue_updated" && evt.queue) {
    setQueue(evt.queue);
  } else if (evt.type === "usage" && evt.usage) {
    bufferedRef.usage = evt.usage;
  } else if (evt.type === "error" || evt.type === "run_failed") {
    setError(evt.message || "Agent run failed.");
    setSteps((prev) =>
      prev.map((s) =>
        s._id === assistantStepId ? { ...s, isStreaming: false } : s
      )
    );
  } else if (
    evt.type === "done" ||
    evt.type === "turn_end" ||
    evt.type === "turn_complete" ||
    evt.type === "run_completed" ||
    evt.type === "run_cancelled" ||
    evt.type === "cancelled"
  ) {
    setSteps((prev) =>
      prev.map((s) =>
        s._id === assistantStepId
          ? {
              ...s,
              content: bufferedRef.text || s.content,
              reasoning: bufferedRef.reasoning || s.reasoning,
              toolCalls:
                bufferedRef.toolCalls.length > 0
                  ? [...bufferedRef.toolCalls]
                  : s.toolCalls,
              usage: bufferedRef.usage ?? s.usage,
              isStreaming: false,
            }
          : s
      )
    );
  }
}

async function executeNativeSend(
  params: UseNativeStreamParams,
  trimmed: string,
  files: OrrenPickedFile[] | undefined,
  resolveClientContext: () => Promise<OrrenCustomContext | undefined>
): Promise<void> {
  const {
    client,
    config,
    agents,
    selectedAgentId,
    activeSessionId,
    stepsLength,
    streamAbortRef,
    sessionEpochRef,
    setActiveSessionId,
    setSessions,
    setSteps,
    setIsStreaming,
    loadSessionDetail,
    refreshSessions,
    onSessionChange,
  } = params;

  const epoch = sessionEpochRef.current;

  let sid = activeSessionId;
  if (!sid) {
    const created = await client.createSession({
      agentId: selectedAgentId ?? undefined,
    });
    if (sessionEpochRef.current !== epoch) return;
    sid = created._id;
    setActiveSessionId(sid);
    setSessions((prev) => [created, ...prev]);
    onSessionChange?.(created);
  }

  const uploadedAttachments: OrrenFileAttachment[] = [];
  const fileIds: string[] = [];
  if (files?.length) {
    for (const file of files) {
      const uploaded = await client.uploadFile(sid, file);
      if (sessionEpochRef.current !== epoch) return;
      fileIds.push(uploaded._id);
      uploadedAttachments.push({
        fileId: uploaded._id,
        filename: uploaded.filename,
        mimeType: uploaded.mimeType,
        sizeBytes: uploaded.sizeBytes,
        localUri: file.uri,
      });
    }
  }

  const assistantStepId = `optimistic_a_${Date.now() + 1}`;
  const activeAgent = agents.find((a) => a._id === selectedAgentId);
  setSteps((prev) => [
    ...prev,
    {
      _id: `optimistic_u_${Date.now()}`,
      stepIndex: stepsLength,
      type: "user",
      content: trimmed,
      attachments:
        uploadedAttachments.length > 0 ? uploadedAttachments : undefined,
      createdAt: Date.now(),
    },
    {
      _id: assistantStepId,
      stepIndex: stepsLength + 1,
      type: "assistant",
      content: "",
      agentId: selectedAgentId ?? undefined,
      agentName: activeAgent?.name,
      agentAvatarUrl: activeAgent?.avatarUrl,
      isStreaming: true,
      createdAt: Date.now(),
    },
  ]);
  setIsStreaming(true);

  streamAbortRef.current?.abort();
  const controller = new AbortController();
  streamAbortRef.current = controller;
  const bufferedRef: StreamBuffer = { text: "", reasoning: "", toolCalls: [] };
  const waitMode = config.behavior.streamingMode === "wait";
  try {
    const resolvedClientContext = await resolveClientContext();
    if (sessionEpochRef.current !== epoch || controller.signal.aborted) return;

    await client.sendMessageStream(
      sid,
      trimmed,
      (evt) => {
        if (sessionEpochRef.current !== epoch || controller.signal.aborted) return;
        dispatchNativeStreamEvent(
          evt,
          assistantStepId,
          waitMode,
          bufferedRef,
          params
        );
      },
      {
        fileIds,
        agentId: selectedAgentId ?? undefined,
        ...(resolvedClientContext !== undefined
          ? { clientContext: resolvedClientContext }
          : {}),
        signal: controller.signal,
      }
    );

    if (sessionEpochRef.current !== epoch || controller.signal.aborted) return;
    await loadSessionDetail(sid);
    void refreshSessions();
  } finally {
    if (streamAbortRef.current === controller) {
      streamAbortRef.current = null;
      setIsStreaming(false);
    }
  }
}

async function executeNativeResumedStream(
  params: UseNativeStreamParams,
  sessionId: string,
  runner: (
    onEvent: (evt: OrrenStreamEvent) => void,
    signal: AbortSignal
  ) => Promise<void>
): Promise<void> {
  const {
    config,
    agents,
    selectedAgentId,
    stepsLength,
    streamAbortRef,
    sessionEpochRef,
    setSteps,
    setIsStreaming,
    loadSessionDetail,
    refreshSessions,
  } = params;

  const epoch = sessionEpochRef.current;
  streamAbortRef.current?.abort();
  const controller = new AbortController();
  streamAbortRef.current = controller;

  const assistantStepId = `optimistic_resume_${Date.now()}`;
  const activeAgent = agents.find((a) => a._id === selectedAgentId);
  const bufferedRef: StreamBuffer = { text: "", reasoning: "", toolCalls: [] };
  const waitMode = config.behavior.streamingMode === "wait";

  setSteps((prev) => [
    ...prev,
    {
      _id: assistantStepId,
      stepIndex: stepsLength,
      type: "assistant",
      content: "",
      agentId: selectedAgentId ?? undefined,
      agentName: activeAgent?.name,
      agentAvatarUrl: activeAgent?.avatarUrl,
      isStreaming: true,
      createdAt: Date.now(),
    },
  ]);
  setIsStreaming(true);

  try {
    await runner((evt) => {
      if (sessionEpochRef.current !== epoch || controller.signal.aborted) return;
      dispatchNativeStreamEvent(
        evt,
        assistantStepId,
        waitMode,
        bufferedRef,
        params
      );
    }, controller.signal);

    if (sessionEpochRef.current !== epoch || controller.signal.aborted) return;
    await loadSessionDetail(sessionId);
    void refreshSessions();
  } finally {
    if (streamAbortRef.current === controller) {
      streamAbortRef.current = null;
      setIsStreaming(false);
    }
  }
}

export function useNativeStream(params: UseNativeStreamParams) {
  const {
    client,
    config,
    readOnly,
    designPreview,
    activeSessionId,
    streamAbortRef,
    clientContext,
    getTurnContext,
    setSteps,
    setIsStreaming,
    setError,
    loadSessionDetail,
    reportError,
  } = params;

  const clientContextRef = useRef(clientContext);
  clientContextRef.current = clientContext;
  const getTurnContextRef = useRef(getTurnContext);
  getTurnContextRef.current = getTurnContext;
  const paramsRef = useRef(params);
  paramsRef.current = params;

  const resolveClientContext = useCallback(async (): Promise<
    OrrenCustomContext | undefined
  > => {
    if (config.behavior.allowClientContext === false) return undefined;
    let resolved = clientContextRef.current;
    if (getTurnContextRef.current) {
      try {
        const dynamicVal = await getTurnContextRef.current();
        if (dynamicVal !== undefined) resolved = dynamicVal;
      } catch {
        // Ignore callback failure
      }
    }
    return resolved !== undefined && resolved !== null ? resolved : undefined;
  }, [config.behavior.allowClientContext]);

  const sendMessage = useCallback(
    async (content: string, files?: OrrenPickedFile[]) => {
      const trimmed = content.trim();
      if ((!trimmed && (!files || files.length === 0)) || readOnly) return;
      setError(null);

      if (designPreview) {
        setSteps((prev) => [
          ...prev,
          {
            _id: `u_${Date.now()}`,
            stepIndex: prev.length,
            type: "user",
            content: trimmed,
            attachments: files?.map((f, idx) => ({
              fileId: `local_${idx}`,
              filename: f.name,
              mimeType: f.type,
              sizeBytes: f.size,
              localUri: f.uri,
            })),
            createdAt: Date.now(),
          },
          {
            _id: `a_${Date.now() + 1}`,
            stepIndex: prev.length + 1,
            type: "assistant",
            content:
              "Preview response: your native React Native SDK is connected and styled!",
            createdAt: Date.now(),
          },
        ]);
        return;
      }

      try {
        await executeNativeSend(paramsRef.current, trimmed, files, resolveClientContext);
      } catch (err) {
        if ((err as { name?: string })?.name !== "AbortError") {
          reportError(err);
        }
      }
    },
    [designPreview, readOnly, reportError, resolveClientContext, setError, setSteps]
  );

  const streamResumedTurn = useCallback(
    async (
      sessionId: string,
      runner: (
        onEvent: (evt: OrrenStreamEvent) => void,
        signal: AbortSignal
      ) => Promise<void>
    ) => {
      if (designPreview) return;
      try {
        await executeNativeResumedStream(paramsRef.current, sessionId, runner);
      } catch (err) {
        if ((err as { name?: string })?.name !== "AbortError") {
          reportError(err);
        }
      }
    },
    [designPreview, reportError]
  );

  const attachToRunStream = useCallback(
    async (sessionId: string, runId: string) => {
      if (designPreview || !sessionId || !runId) return;
      await streamResumedTurn(sessionId, (onEvent, signal) =>
        client.attachRunEventsStream(sessionId, runId, onEvent, signal)
      );
    },
    [client, designPreview, streamResumedTurn]
  );

  const steerRun = useCallback(
    async (content: string) => {
      if (!activeSessionId || !content.trim()) return;
      try {
        const resolvedClientContext = await resolveClientContext();
        await client.steerSession(activeSessionId, content.trim(), {
          ...(resolvedClientContext !== undefined
            ? { clientContext: resolvedClientContext }
            : {}),
        });
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, reportError, resolveClientContext]
  );

  const cancelRun = useCallback(async () => {
    streamAbortRef.current?.abort();
    setIsStreaming(false);
    if (!activeSessionId || designPreview) return;
    try {
      await client.cancelRun(activeSessionId);
      await loadSessionDetail(activeSessionId);
    } catch (err) {
      reportError(err);
    }
  }, [activeSessionId, client, designPreview, loadSessionDetail, reportError, setIsStreaming, streamAbortRef]);

  const simulateStream = useCallback(() => {
    const id = `sim_${Date.now()}`;
    const fullText =
      "Streaming natively in React Native with **zero WebView** and hardware **Proof-of-Possession** security.";
    setIsStreaming(true);
    setSteps((prev) => [
      ...prev,
      {
        _id: id,
        stepIndex: prev.length,
        type: "assistant",
        content: "",
        isStreaming: true,
        createdAt: Date.now(),
      },
    ]);
    let idx = 0;
    const timer = setInterval(() => {
      idx += 4;
      const chunk = fullText.slice(0, idx);
      const done = idx >= fullText.length;
      setSteps((prev) =>
        prev.map((s) =>
          s._id === id ? { ...s, content: chunk, isStreaming: !done } : s
        )
      );
      if (done) {
        clearInterval(timer);
        setIsStreaming(false);
      }
    }, 35);
  }, [setIsStreaming, setSteps]);

  return {
    resolveClientContext,
    sendMessage,
    streamResumedTurn,
    attachToRunStream,
    steerRun,
    cancelRun,
    simulateStream,
  };
}
