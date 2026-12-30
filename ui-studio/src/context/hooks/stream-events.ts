import type { OrrenStreamEvent } from "../../client/orren-client";
import type {
  OrrenFeedbackRecord,
  OrrenLiveToolCall,
  OrrenMessageQueueState,
  OrrenQueuedMessage,
  OrrenSession,
  OrrenStep,
  OrrenToolApprovalRecord,
  OrrenUserQuestionRecord,
} from "../../types";

export interface StreamEventSetters {
  setStreamingThinking: React.Dispatch<React.SetStateAction<string>>;
  setStreamingText: React.Dispatch<React.SetStateAction<string>>;
  setLiveTools: React.Dispatch<React.SetStateAction<OrrenLiveToolCall[]>>;
  setSteps: React.Dispatch<React.SetStateAction<OrrenStep[]>>;
  setPendingApprovals: React.Dispatch<React.SetStateAction<OrrenToolApprovalRecord[]>>;
  setPendingQuestions: React.Dispatch<React.SetStateAction<OrrenUserQuestionRecord[]>>;
  setActiveSessionDoc: React.Dispatch<React.SetStateAction<OrrenSession | null>>;
  setSessionFeedbackList: React.Dispatch<React.SetStateAction<OrrenFeedbackRecord[]>>;
  setArtifactRefreshSignal: React.Dispatch<React.SetStateAction<number>>;
  setActiveArtifactId: React.Dispatch<React.SetStateAction<string | null>>;
  setDatabaseRefreshSignal: React.Dispatch<React.SetStateAction<number>>;
  setActiveDatabaseId: React.Dispatch<React.SetStateAction<string | null>>;
  setActiveTableId: React.Dispatch<React.SetStateAction<string | null>>;
  setMessageQueue: React.Dispatch<React.SetStateAction<OrrenMessageQueueState>>;
  setEditingQueuedMessage: React.Dispatch<React.SetStateAction<OrrenQueuedMessage | null>>;
  setIsCompacting: React.Dispatch<React.SetStateAction<boolean>>;
  setSessions: React.Dispatch<React.SetStateAction<OrrenSession[]>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  pendingNextRunIdRef: React.MutableRefObject<string | null>;
}

function handleToolAndSubagentEvent(
  ev: OrrenStreamEvent,
  s: StreamEventSetters
): boolean {
  if (ev.type === "tool_start") {
    const now = Date.now();
    s.setLiveTools((prev) => [
      ...prev.filter((t) => t.toolCallId !== ev.toolCallId),
      {
        toolCallId: ev.toolCallId || `tc_${now}`,
        toolName: ev.toolName || "tool",
        args: ev.args || {},
        mcpServerId: ev.mcpServerId,
        mcpServerName: ev.mcpServerName,
        startedAt: now,
        done: false,
      },
    ]);
    return true;
  }

  if (ev.type === "tool_end") {
    const finishedAt = Date.now();
    s.setLiveTools((prev) =>
      prev.map((t) =>
        t.toolCallId === ev.toolCallId
          ? {
              ...t,
              result: ev.result,
              isError: ev.isError,
              durationMs:
                ev.durationMs ??
                (t.startedAt ? Math.max(0, finishedAt - t.startedAt) : t.durationMs),
              finishedAt,
              approvalId: ev.approvalId ?? t.approvalId,
              approvalStatus: ev.approvalStatus ?? t.approvalStatus,
              approvalScope: ev.approvalScope ?? t.approvalScope,
              approvalReason: ev.approvalReason ?? t.approvalReason,
              approvalResolution: ev.approvalResolution ?? t.approvalResolution,
              mcpServerId: ev.mcpServerId ?? t.mcpServerId,
              mcpServerName: ev.mcpServerName ?? t.mcpServerName,
              delegationMode: ev.delegationMode ?? t.delegationMode,
              delegationDepth: ev.delegationDepth ?? t.delegationDepth,
              subagentAlias: ev.subagentAlias ?? t.subagentAlias,
              delegatedAgentId: ev.delegatedAgentId ?? t.delegatedAgentId,
              delegatedAgentName: ev.delegatedAgentName ?? t.delegatedAgentName,
              delegatedVersionNumber:
                ev.delegatedVersionNumber ?? t.delegatedVersionNumber,
              delegatedModel: ev.delegatedModel ?? t.delegatedModel,
              delegationReason: ev.delegationReason ?? t.delegationReason,
              delegatedTokens: ev.delegatedTokens ?? t.delegatedTokens,
              done: true,
            }
          : t
      )
    );
    s.setSteps((prev) =>
      prev.some((st) => st.toolCallId === ev.toolCallId)
        ? prev.map((st) =>
            st.toolCallId === ev.toolCallId
              ? {
                  ...st,
                  toolResult: ev.result ?? st.toolResult,
                  isError: ev.isError ?? st.isError,
                  approvalId: ev.approvalId ?? st.approvalId,
                  approvalStatus: ev.approvalStatus ?? st.approvalStatus,
                  approvalScope: ev.approvalScope ?? st.approvalScope,
                  approvalReason: ev.approvalReason ?? st.approvalReason,
                  approvalResolution: ev.approvalResolution ?? st.approvalResolution,
                  mcpServerId: ev.mcpServerId ?? st.mcpServerId,
                  mcpServerName: ev.mcpServerName ?? st.mcpServerName,
                  delegationMode: ev.delegationMode ?? st.delegationMode,
                  delegationDepth: ev.delegationDepth ?? st.delegationDepth,
                  subagentAlias: ev.subagentAlias ?? st.subagentAlias,
                  delegatedAgentId: ev.delegatedAgentId ?? st.delegatedAgentId,
                  delegatedAgentName: ev.delegatedAgentName ?? st.delegatedAgentName,
                  delegatedVersionNumber:
                    ev.delegatedVersionNumber ?? st.delegatedVersionNumber,
                  delegatedModel: ev.delegatedModel ?? st.delegatedModel,
                  delegationReason: ev.delegationReason ?? st.delegationReason,
                  delegatedTokens: ev.delegatedTokens ?? st.delegatedTokens,
                }
              : st
          )
        : prev
    );
    return true;
  }

  if (ev.type === "subagent_start" && ev.toolCallId) {
    s.setLiveTools((prev) =>
      prev.map((t) =>
        t.toolCallId === ev.toolCallId
          ? {
              ...t,
              delegationMode: "tool",
              delegationDepth: ev.depth ?? t.delegationDepth,
              subagentAlias: ev.alias ?? t.subagentAlias,
              delegatedAgentId: ev.agentId ?? t.delegatedAgentId,
              delegatedAgentName: ev.agentName ?? t.delegatedAgentName,
              delegatedVersionNumber: ev.versionNumber ?? t.delegatedVersionNumber,
              delegatedModel: ev.model ?? t.delegatedModel,
            }
          : t
      )
    );
    return true;
  }

  if (ev.type === "subagent_end" && ev.toolCallId) {
    s.setLiveTools((prev) =>
      prev.map((t) =>
        t.toolCallId === ev.toolCallId
          ? {
              ...t,
              durationMs: ev.durationMs ?? t.durationMs,
              delegatedTokens: ev.totalTokens ?? t.delegatedTokens,
              isError: ev.isError ?? t.isError,
            }
          : t
      )
    );
    return true;
  }

  return false;
}

function handleApprovalAndQuestionEvent(
  ev: OrrenStreamEvent,
  s: StreamEventSetters
): boolean {
  if (ev.type === "tool_approval_required" && ev.approval) {
    const appr = ev.approval;
    s.setPendingApprovals((prev) => [
      ...prev.filter((a) => a.approvalId !== appr.approvalId),
      appr,
    ]);
    s.setActiveSessionDoc((prev) =>
      prev ? { ...prev, status: "waiting_for_approval" } : prev
    );
    s.setLiveTools((prev) => {
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = JSON.parse(appr.toolArgs || "{}") as Record<string, unknown>;
      } catch {}
      if (prev.some((t) => t.toolCallId === appr.toolCallId)) {
        return prev.map((t) =>
          t.toolCallId === appr.toolCallId
            ? {
                ...t,
                approvalId: appr.approvalId,
                approvalStatus: "pending",
                mcpServerId: appr.mcpServerId ?? undefined,
                mcpServerName: appr.serverName ?? undefined,
                done: false,
              }
            : t
        );
      }
      return [
        ...prev,
        {
          toolCallId: appr.toolCallId,
          toolName: appr.qualifiedToolName,
          args: parsedArgs,
          approvalId: appr.approvalId,
          approvalStatus: "pending",
          mcpServerId: appr.mcpServerId ?? undefined,
          mcpServerName: appr.serverName ?? undefined,
          done: false,
        },
      ];
    });
    return true;
  }

  if (ev.type === "tool_approval_resolved" && ev.approval) {
    const appr = ev.approval;
    const isTerminalNonExec =
      appr.status === "denied" || appr.status === "cancelled";
    s.setPendingApprovals((prev) =>
      prev.filter((a) => a.approvalId !== appr.approvalId)
    );
    s.setLiveTools((prev) =>
      prev.map((t) =>
        t.toolCallId === appr.toolCallId
          ? {
              ...t,
              approvalId: appr.approvalId,
              approvalStatus: appr.status,
              approvalScope: appr.scope ?? undefined,
              approvalReason: appr.reason ?? undefined,
              ...(isTerminalNonExec
                ? { done: true, isError: appr.status === "denied" ? true : t.isError }
                : {}),
            }
          : t
      )
    );
    s.setSteps((prev) =>
      prev.some((st) => st.toolCallId === appr.toolCallId || st.approvalId === appr.approvalId)
        ? prev.map((st) =>
            st.toolCallId === appr.toolCallId || st.approvalId === appr.approvalId
              ? {
                  ...st,
                  approvalId: appr.approvalId,
                  approvalStatus: appr.status,
                  approvalScope: appr.scope ?? undefined,
                  approvalReason: appr.reason ?? undefined,
                  ...(appr.status === "denied" ? { isError: true } : {}),
                }
              : st
          )
        : prev
    );
    return true;
  }

  if (ev.type === "user_question_required" && ev.question) {
    const q = ev.question;
    s.setPendingQuestions((prev) => [
      ...prev.filter((item) => item.questionId !== q.questionId),
      q,
    ]);
    s.setActiveSessionDoc((prev) =>
      prev ? { ...prev, status: "waiting_for_input" } : prev
    );
    s.setLiveTools((prev) => {
      let parsedArgs: Record<string, unknown> = {};
      try {
        if (q.kind === "feedback_request" && q.feedbackPromptJson) {
          parsedArgs = JSON.parse(q.feedbackPromptJson) as Record<string, unknown>;
        } else if (q.questionsJson) {
          parsedArgs = { questions: JSON.parse(q.questionsJson) };
        }
      } catch {}
      if (prev.some((t) => t.toolCallId === q.toolCallId)) {
        return prev.map((t) =>
          t.toolCallId === q.toolCallId
            ? { ...t, questionId: q.questionId, questionStatus: "pending", done: false }
            : t
        );
      }
      return [
        ...prev,
        {
          toolCallId: q.toolCallId,
          toolName: q.toolName,
          args: parsedArgs,
          questionId: q.questionId,
          questionStatus: "pending",
          mcpServerId: q.mcpServerId ?? undefined,
          mcpServerName: q.serverName ?? undefined,
          done: false,
        },
      ];
    });
    return true;
  }

  if (ev.type === "user_question_resolved" && ev.question) {
    const q = ev.question;
    s.setPendingQuestions((prev) =>
      prev.filter((item) => item.questionId !== q.questionId)
    );
    s.setLiveTools((prev) =>
      prev.map((t) =>
        t.toolCallId === q.toolCallId
          ? { ...t, questionId: q.questionId, questionStatus: q.status }
          : t
      )
    );
    s.setSteps((prev) =>
      prev.map((st) =>
        st.toolCallId === q.toolCallId || st.questionId === q.questionId
          ? { ...st, questionId: q.questionId, questionStatus: q.status }
          : st
      )
    );
    return true;
  }

  return false;
}

function handleSessionMetaEvent(
  ev: OrrenStreamEvent,
  s: StreamEventSetters
): void {
  if (ev.type === "feedback_updated" && ev.feedback) {
    const fb = ev.feedback;
    s.setSessionFeedbackList((prev) =>
      prev.some((item) => item.feedbackId === fb.feedbackId)
        ? prev.map((item) => (item.feedbackId === fb.feedbackId ? fb : item))
        : [...prev, fb]
    );
  } else if (ev.type === "feedback_deleted" && ev.feedbackId) {
    s.setSessionFeedbackList((prev) =>
      prev.filter((item) => item.feedbackId !== ev.feedbackId)
    );
  } else if (ev.type === "session_status" && ev.status) {
    if (Array.isArray(ev.pendingApprovals)) s.setPendingApprovals(ev.pendingApprovals);
    if (Array.isArray(ev.pendingQuestions)) s.setPendingQuestions(ev.pendingQuestions);
    if (
      ev.status === "idle" ||
      ev.status === "running" ||
      ev.status === "waiting_for_approval" ||
      ev.status === "waiting_for_input" ||
      ev.status === "paused" ||
      ev.status === "error"
    ) {
      const nextStatus = ev.status;
      s.setActiveSessionDoc((prev) => (prev ? { ...prev, status: nextStatus } : prev));
    }
  } else if (ev.type === "plan_update") {
    s.setActiveSessionDoc((prev) =>
      prev ? { ...prev, taskPlan: ev.taskPlan ?? null } : prev
    );
  } else if (ev.type === "artifact_event") {
    s.setArtifactRefreshSignal((n) => n + 1);
    const resolvedType = ev.artifactType ?? "page";
    if (
      ev.artifactId &&
      (ev.event === "created" || ev.event === "updated") &&
      resolvedType === "page"
    ) {
      s.setActiveArtifactId((curr) => curr ?? ev.artifactId ?? null);
    }
  } else if (ev.type === "database_event") {
    s.setDatabaseRefreshSignal((n) => n + 1);
    const dbEvt = ev.databaseEvent ?? {
      databaseId: ev.databaseId,
      tableId: ev.tableId,
      type: ev.event,
    };
    if (
      dbEvt.databaseId &&
      (!dbEvt.type ||
        dbEvt.type === "table_created" ||
        dbEvt.type === "table_altered" ||
        dbEvt.type === "rows_changed")
    ) {
      s.setActiveDatabaseId((curr) => curr ?? dbEvt.databaseId ?? null);
      if (dbEvt.tableId) s.setActiveTableId((curr) => curr ?? dbEvt.tableId ?? null);
    }
  } else if (ev.type === "session_redirect") {
    // Multi-machine Gateway handoff notification — clear stale error and let session reload/reattach cleanly.
    s.setError(null);
  } else if (ev.type === "mcp_oauth_required") {
    const serverName = ev.serverName ?? ev.mcpServerName ?? "MCP integration";
    s.setActiveSessionDoc((prev) =>
      prev ? { ...prev, status: "waiting_for_input" } : prev
    );
    if (ev.mcpServerId && ev.connectUrl) {
      const payload = JSON.stringify({
        type: "orren_mcp_oauth_connect",
        status: "awaiting_user_authorization",
        mcpServerId: ev.mcpServerId,
        serverName,
        reason: ev.reason ?? null,
        connectUrl: ev.connectUrl,
        ...(typeof ev.expiresAt === "number" ? { expiresAt: ev.expiresAt } : {}),
      });
      const callId = ev.toolCallId || `mcp_oauth_${ev.mcpServerId}`;
      s.setLiveTools((prev) => [
        ...prev.filter((t) => t.toolCallId !== callId),
        {
          toolCallId: callId,
          toolName: "connect_mcp_server",
          args: { serverName, ...(ev.reason ? { reason: ev.reason } : {}) },
          result: payload,
          mcpServerId: ev.mcpServerId,
          mcpServerName: serverName,
          startedAt: Date.now(),
          done: true,
        },
      ]);
    }
  } else if (ev.type === "run_failed") {
    s.setActiveSessionDoc((prev) =>
      prev ? { ...prev, status: "error" } : prev
    );
    s.setError(ev.message || "Agent run failed.");
  } else if (ev.type === "run_cancelled") {
    s.setActiveSessionDoc((prev) =>
      prev ? { ...prev, status: "idle" } : prev
    );
  } else if (ev.type === "queue_updated" && ev.queue) {
    const nextQueue = ev.queue;
    s.setMessageQueue(nextQueue);
    s.setEditingQueuedMessage((curr) =>
      curr && !nextQueue.items.some((i) => i._id === curr._id) ? null : curr
    );
  } else if (ev.type === "queued_run_started") {
    if (ev.queue) {
      const nextQueue = ev.queue;
      s.setMessageQueue(nextQueue);
      s.setEditingQueuedMessage((curr) =>
        curr && !nextQueue.items.some((i) => i._id === curr._id) ? null : curr
      );
    }
    const nextRunId = ev.nextRunId ?? ev.runId;
    if (nextRunId) s.pendingNextRunIdRef.current = nextRunId;
  } else if (ev.type === "compaction_start") {
    s.setIsCompacting(true);
  } else if (ev.type === "compaction_end") {
    s.setIsCompacting(false);
  } else if (ev.type === "session_title_updated" && ev.title) {
    const nextTitle = ev.title;
    const targetSid = ev.sessionId;
    s.setActiveSessionDoc((prev) =>
      prev && (!targetSid || prev._id === targetSid)
        ? { ...prev, title: nextTitle }
        : prev
    );
    s.setSessions((prev) =>
      prev.map((sess) =>
        !targetSid || sess._id === targetSid ? { ...sess, title: nextTitle } : sess
      )
    );
  } else if (ev.type === "error") {
    s.setError(ev.message || "Agent execution failed.");
  }
}

export function dispatchWebStreamEvent(
  ev: OrrenStreamEvent,
  s: StreamEventSetters
): void {
  if (ev.type === "thinking_delta" && typeof ev.delta === "string") {
    s.setStreamingThinking((prev) => prev + ev.delta);
  } else if (ev.type === "text_delta" && typeof ev.delta === "string") {
    s.setStreamingText((prev) => prev + ev.delta);
  } else if (handleToolAndSubagentEvent(ev, s)) {
    return;
  } else if (handleApprovalAndQuestionEvent(ev, s)) {
    return;
  } else {
    handleSessionMetaEvent(ev, s);
  }
}
