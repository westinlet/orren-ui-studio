import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { OrrenRestClient, OrrenStreamEvent } from "../../client/orren-client";
import type {
  OrrenFeedbackRating,
  OrrenFeedbackRecord,
  OrrenFeedbackScope,
  OrrenFeedbackSource,
  OrrenLiveToolCall,
  OrrenSession,
  OrrenStep,
  OrrenToolApprovalDecision,
  OrrenToolApprovalPreference,
  OrrenToolApprovalRecord,
  OrrenToolApprovalScope,
  OrrenUserQuestionAnswerItem,
  OrrenUserQuestionRecord,
} from "../../types";

export interface UseApprovalsAndQuestionsParams {
  mode: "live" | "preview";
  readOnly: boolean;
  authIdentityKey?: string;
  hasLiveCredentials: boolean;
  isAnonymousUser: boolean;
  activeSessionId: string | null;
  activeSessionDoc: OrrenSession | null;
  effectiveSelectedAgentId: string | null;
  pendingQuestions: OrrenUserQuestionRecord[];
  sessionFeedbackList: OrrenFeedbackRecord[];
  clientRef: React.MutableRefObject<OrrenRestClient | null>;
  abortRef: React.MutableRefObject<AbortController | null>;
  sessionEpoch: React.MutableRefObject<number>;
  setSteps: React.Dispatch<React.SetStateAction<OrrenStep[]>>;
  setPreviewStepsMap: React.Dispatch<React.SetStateAction<Record<string, OrrenStep[]>>>;
  setPendingApprovals: React.Dispatch<React.SetStateAction<OrrenToolApprovalRecord[]>>;
  setResolvingApprovalId: React.Dispatch<React.SetStateAction<string | null>>;
  setPendingQuestions: React.Dispatch<React.SetStateAction<OrrenUserQuestionRecord[]>>;
  setResolvingQuestionId: React.Dispatch<React.SetStateAction<string | null>>;
  setSessionFeedbackList: React.Dispatch<React.SetStateAction<OrrenFeedbackRecord[]>>;
  setIsRunning: React.Dispatch<React.SetStateAction<boolean>>;
  setIsCompacting: React.Dispatch<React.SetStateAction<boolean>>;
  setStreamingThinking: React.Dispatch<React.SetStateAction<string>>;
  setStreamingText: React.Dispatch<React.SetStateAction<string>>;
  setLiveTools: React.Dispatch<React.SetStateAction<OrrenLiveToolCall[]>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  handleStreamEvent: (ev: OrrenStreamEvent) => void;
  loadSessionSteps: (sessionId: string, attachIfRunning?: boolean) => Promise<void>;
  refreshSessions: () => Promise<void>;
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

async function runResumedStream(
  p: UseApprovalsAndQuestionsParams,
  sessionId: string,
  isStale: () => boolean,
  streamFn: (
    onEvent: (ev: OrrenStreamEvent) => void,
    signal: AbortSignal
  ) => Promise<void>
): Promise<boolean> {
  p.abortRef.current?.abort();
  p.setIsRunning(true);
  const controller = new AbortController();
  p.abortRef.current = controller;
  try {
    await streamFn((ev) => {
      if (isStale() || p.abortRef.current !== controller || controller.signal.aborted) {
        return;
      }
      p.handleStreamEvent(ev);
    }, controller.signal);
    if (isStale() || p.abortRef.current !== controller || controller.signal.aborted) {
      return false;
    }
    await p.loadSessionSteps(sessionId, false);
    if (isStale()) return false;
    void p.refreshSessions();
    return true;
  } finally {
    if (p.abortRef.current === controller) {
      p.setIsRunning(false);
      p.setIsCompacting(false);
      p.setStreamingThinking("");
      p.setStreamingText("");
      p.setLiveTools([]);
      p.abortRef.current = null;
    }
  }
}

function applyPreviewToolApproval(
  p: UseApprovalsAndQuestionsParams,
  approvalId: string,
  payload: {
    decision: OrrenToolApprovalDecision;
    scope: OrrenToolApprovalScope;
    reason?: string;
  },
  setToolApprovalPreferences: React.Dispatch<
    React.SetStateAction<OrrenToolApprovalPreference[]>
  >
): void {
  const isApprove = payload.decision === "approve";
  const simulatedResult = isApprove
    ? JSON.stringify(
        {
          creditMemoId: "cm_9f8a21b4",
          customerId: "cus_northstar_8841",
          amountUsd: 1250,
          status: "issued",
        },
        null,
        2
      )
    : `Tool execution denied: the user decided to deny execution of "stripe/issue_credit_memo".${payload.reason?.trim() ? ` User reason: ${payload.reason.trim()}` : ""}`;

  p.setSteps((prev) => {
    const next = prev.map((st) =>
      st.approvalId === approvalId
        ? {
            ...st,
            approvalStatus: (isApprove ? "approved" : "denied") as "approved" | "denied",
            approvalScope: payload.scope,
            approvalReason: payload.reason?.trim() || undefined,
            approvalResolution: (isApprove
              ? payload.scope === "always"
                ? "approved_always"
                : payload.scope === "session"
                  ? "approved_session"
                  : "approved_once"
              : payload.scope === "session"
                ? "denied_session"
                : "denied_once") as OrrenStep["approvalResolution"],
            toolResult: simulatedResult,
            isError: !isApprove,
          }
        : st
    );
    if (p.activeSessionId) {
      p.setPreviewStepsMap((m) => ({ ...m, [p.activeSessionId!]: next }));
    }
    return next;
  });

  if (isApprove && payload.scope === "always") {
    const now = Date.now();
    setToolApprovalPreferences((prev) => [
      ...prev.filter(
        (pref) => !(pref.serverName === "stripe" && pref.toolName === "issue_credit_memo")
      ),
      {
        _id: `sample_pref_${now}`,
        preferenceId: `sample_pref_${now}`,
        agentId: p.activeSessionDoc?.agentId || "sample_agent_rev",
        agentName: p.activeSessionDoc?.agentName || "Revenue Analyst",
        toolSource: "mcp",
        mcpServerId: "sample_mcp_stripe",
        serverName: "stripe",
        toolName: "issue_credit_memo",
        decision: "approve",
        createdAt: now,
        updatedAt: now,
      },
    ]);
  }
}

function useFeedbackActions(
  paramsRef: React.MutableRefObject<UseApprovalsAndQuestionsParams>,
  authIdentityKeyRef: React.MutableRefObject<string | undefined>,
  authIdentityKey: string | undefined,
  activeSessionId: string | null
) {
  const [submittingFeedbackKey, setSubmittingFeedbackKey] = useState<string | null>(
    null
  );

  useEffect(() => {
    setSubmittingFeedbackKey(null);
  }, [authIdentityKey, activeSessionId]);

  const submitFeedback = useCallback(
    async (payload: {
      scope: OrrenFeedbackScope;
      rating: OrrenFeedbackRating;
      stepId?: string;
      comment?: string;
      category?: string;
      source?: OrrenFeedbackSource;
      requestId?: string;
      questionId?: string;
    }): Promise<OrrenFeedbackRecord | null> => {
      const p = paramsRef.current;
      if (p.readOnly) return null;
      const key =
        payload.scope === "message"
          ? `msg:${payload.stepId ?? ""}`
          : payload.questionId
            ? `q:${payload.questionId}`
            : "session";
      const capturedClient = p.clientRef.current;
      const capturedSessionId = p.activeSessionId;
      const capturedEpoch = p.sessionEpoch.current;
      const capturedIdentity = authIdentityKeyRef.current;
      const isStale = () =>
        paramsRef.current.sessionEpoch.current !== capturedEpoch ||
        authIdentityKeyRef.current !== capturedIdentity ||
        isClientInvalidated(capturedClient);
      if (p.mode !== "preview") {
        if (
          !capturedClient ||
          !p.hasLiveCredentials ||
          !capturedSessionId ||
          isClientInvalidated(capturedClient)
        ) {
          return null;
        }
      }
      setSubmittingFeedbackKey(key);
      p.setError(null);
      try {
        if (p.mode === "preview") {
          const now = Date.now();
          const fakeRecord: OrrenFeedbackRecord = {
            _id: `preview_fb_${key}`,
            feedbackId: `preview_fb_${key}`,
            sessionId: p.activeSessionId || "sample_session_1",
            agentId: p.activeSessionDoc?.agentId || "sample_agent_rev",
            agentName: p.activeSessionDoc?.agentName || "Revenue Analyst",
            scope: payload.scope,
            stepId: payload.stepId ?? null,
            requestId: payload.requestId ?? null,
            questionId: payload.questionId ?? null,
            source:
              payload.source ??
              (payload.scope === "message" ? "ui_message" : "ui_session"),
            rating: payload.rating,
            comment: payload.comment?.trim() || null,
            category: payload.category?.trim() || null,
            createdAt: now,
            updatedAt: now,
          };
          p.setSessionFeedbackList((prev) => {
            const withoutMatch = prev.filter((item) =>
              payload.scope === "message"
                ? !(item.scope === "message" && item.stepId === payload.stepId)
                : !(item.scope === "session" && item.source !== "agent_tool")
            );
            return [...withoutMatch, fakeRecord];
          });
          return fakeRecord;
        }

        const isPendingBlocking = Boolean(
          payload.questionId &&
            p.pendingQuestions.some((q) => q.questionId === payload.questionId)
        );
        const hasOpenStream = Boolean(
          p.abortRef.current && !p.abortRef.current.signal.aborted
        );
        if (isPendingBlocking && payload.questionId && !hasOpenStream) {
          p.setPendingQuestions((prev) =>
            prev.filter((q) => q.questionId !== payload.questionId)
          );
          await runResumedStream(p, capturedSessionId!, isStale, (onEvent, signal) =>
            capturedClient!.submitBlockingFeedbackStream(
              capturedSessionId!,
              {
                scope: payload.scope,
                rating: payload.rating,
                comment: payload.comment,
                category: payload.category,
                source: payload.source ?? "agent_card",
                requestId: payload.requestId,
                questionId: payload.questionId!,
              },
              onEvent,
              signal
            )
          );
          return null;
        }

        const res = await capturedClient!.submitSessionFeedback(
          capturedSessionId!,
          payload
        );
        if (isStale()) return null;
        const saved = res.feedback;
        p.setSessionFeedbackList((prev) =>
          prev.some((i) => i.feedbackId === saved.feedbackId)
            ? prev.map((i) => (i.feedbackId === saved.feedbackId ? saved : i))
            : [...prev, saved]
        );
        if (payload.questionId) {
          p.setPendingQuestions((prev) =>
            prev.filter((q) => q.questionId !== payload.questionId)
          );
        }
        return saved;
      } catch (err) {
        if (!isStale() && !isAbortError(err)) {
          p.setError(err instanceof Error ? err.message : "Failed to submit feedback.");
        }
        return null;
      } finally {
        if (!isStale()) setSubmittingFeedbackKey(null);
      }
    },
    [authIdentityKeyRef, paramsRef]
  );

  const deleteFeedback = useCallback(
    async (feedbackId: string) => {
      const p = paramsRef.current;
      if (p.readOnly || !feedbackId) return;
      const capturedClient = p.clientRef.current;
      const capturedSessionId = p.activeSessionId;
      const capturedEpoch = p.sessionEpoch.current;
      const capturedIdentity = authIdentityKeyRef.current;
      const isStale = () =>
        paramsRef.current.sessionEpoch.current !== capturedEpoch ||
        authIdentityKeyRef.current !== capturedIdentity ||
        isClientInvalidated(capturedClient);
      if (p.mode !== "preview") {
        if (
          !capturedClient ||
          !p.hasLiveCredentials ||
          !capturedSessionId ||
          isClientInvalidated(capturedClient)
        ) {
          return;
        }
      }
      setSubmittingFeedbackKey(`del:${feedbackId}`);
      p.setError(null);
      try {
        if (p.mode === "preview") {
          p.setSessionFeedbackList((prev) =>
            prev.filter((i) => i.feedbackId !== feedbackId)
          );
          return;
        }
        await capturedClient!.deleteSessionFeedback(capturedSessionId!, feedbackId);
        if (isStale()) return;
        p.setSessionFeedbackList((prev) =>
          prev.filter((i) => i.feedbackId !== feedbackId)
        );
      } catch (err) {
        if (!isStale() && !isAbortError(err)) {
          p.setError(err instanceof Error ? err.message : "Failed to remove feedback.");
        }
      } finally {
        if (!isStale()) setSubmittingFeedbackKey(null);
      }
    },
    [authIdentityKeyRef, paramsRef]
  );

  return { submittingFeedbackKey, submitFeedback, deleteFeedback };
}

function useApprovalPreferences(
  params: UseApprovalsAndQuestionsParams,
  paramsRef: React.MutableRefObject<UseApprovalsAndQuestionsParams>
) {
  const [toolApprovalPreferences, setToolApprovalPreferences] = useState<
    OrrenToolApprovalPreference[]
  >([]);
  const [toolApprovalPreferencesLoading, setToolApprovalPreferencesLoading] =
    useState(false);
  const [revokingPreferenceId, setRevokingPreferenceId] = useState<string | null>(
    null
  );
  const authIdentityKeyRef = useRef(params.authIdentityKey);
  authIdentityKeyRef.current = params.authIdentityKey;
  const prevAuthIdentityKeyRef = useRef(params.authIdentityKey);

  const refreshToolApprovalPreferences = useCallback(async () => {
    const p = paramsRef.current;
    if (p.mode === "preview") return;
    const capturedClient = p.clientRef.current;
    if (
      !capturedClient ||
      !p.hasLiveCredentials ||
      p.isAnonymousUser ||
      isClientInvalidated(capturedClient)
    ) {
      setToolApprovalPreferences([]);
      setToolApprovalPreferencesLoading(false);
      return;
    }
    const capturedAuthKey = authIdentityKeyRef.current;
    const capturedEpoch = p.sessionEpoch.current;
    setToolApprovalPreferencesLoading(true);
    try {
      const targetAgentId =
        p.activeSessionDoc?.agentId ?? p.effectiveSelectedAgentId ?? undefined;
      const res = await capturedClient.listToolApprovalPreferences(targetAgentId);
      if (
        authIdentityKeyRef.current !== capturedAuthKey ||
        paramsRef.current.sessionEpoch.current !== capturedEpoch ||
        isClientInvalidated(capturedClient) ||
        !paramsRef.current.hasLiveCredentials ||
        paramsRef.current.isAnonymousUser
      ) {
        return;
      }
      setToolApprovalPreferences(res.preferences ?? []);
    } catch {
      // Non-fatal
    } finally {
      if (authIdentityKeyRef.current === capturedAuthKey) {
        setToolApprovalPreferencesLoading(false);
      }
    }
  }, [paramsRef]);

  useEffect(() => {
    if (prevAuthIdentityKeyRef.current !== params.authIdentityKey) {
      prevAuthIdentityKeyRef.current = params.authIdentityKey;
      setToolApprovalPreferences([]);
      setToolApprovalPreferencesLoading(false);
      setRevokingPreferenceId(null);
    }
    if (params.mode !== "live") return;
    if (!params.hasLiveCredentials || params.isAnonymousUser) {
      setToolApprovalPreferences([]);
      setToolApprovalPreferencesLoading(false);
      return;
    }
    void refreshToolApprovalPreferences();
  }, [
    params.authIdentityKey,
    params.mode,
    params.hasLiveCredentials,
    params.isAnonymousUser,
    params.activeSessionDoc?.agentId,
    params.effectiveSelectedAgentId,
    refreshToolApprovalPreferences,
  ]);

  const revokeToolApprovalPreference = useCallback(
    async (preferenceId: string) => {
      const p = paramsRef.current;
      if (p.readOnly || !preferenceId) return;
      const capturedAuthKey = authIdentityKeyRef.current;
      const capturedClient = p.clientRef.current;
      if (p.mode !== "preview") {
        if (!capturedClient || !p.hasLiveCredentials || isClientInvalidated(capturedClient)) {
          return;
        }
      }
      setRevokingPreferenceId(preferenceId);
      p.setError(null);
      try {
        if (p.mode === "preview") {
          setToolApprovalPreferences((prev) =>
            prev.filter((pref) => pref.preferenceId !== preferenceId)
          );
          return;
        }
        await capturedClient!.revokeToolApprovalPreference(preferenceId);
        if (
          authIdentityKeyRef.current !== capturedAuthKey ||
          isClientInvalidated(capturedClient)
        ) {
          return;
        }
        setToolApprovalPreferences((prev) =>
          prev.filter((pref) => pref.preferenceId !== preferenceId)
        );
      } catch (err) {
        if (
          authIdentityKeyRef.current !== capturedAuthKey ||
          isClientInvalidated(capturedClient) ||
          isAbortError(err)
        ) {
          return;
        }
        p.setError(
          err instanceof Error
            ? err.message
            : "Failed to revoke tool approval preference."
        );
      } finally {
        if (authIdentityKeyRef.current === capturedAuthKey) {
          setRevokingPreferenceId(null);
        }
      }
    },
    [paramsRef]
  );

  return {
    toolApprovalPreferences,
    setToolApprovalPreferences,
    toolApprovalPreferencesLoading,
    revokingPreferenceId,
    refreshToolApprovalPreferences,
    revokeToolApprovalPreference,
  };
}

function applyPreviewUserQuestion(
  p: UseApprovalsAndQuestionsParams,
  questionId: string,
  payload: { action: "answer" | "dismiss"; answers?: OrrenUserQuestionAnswerItem[] },
  nextStatus: "dismissed" | "answered"
): void {
  const simulatedResult =
    payload.action === "dismiss"
      ? JSON.stringify({ status: "dismissed" })
      : JSON.stringify({ status: "answered", answers: payload.answers ?? [] });
  p.setSteps((prev) => {
    const next = prev.map((st) =>
      st.questionId === questionId
        ? {
            ...st,
            questionStatus: nextStatus as OrrenStep["questionStatus"],
            toolResult: simulatedResult,
          }
        : st
    );
    if (p.activeSessionId) {
      p.setPreviewStepsMap((m) => ({ ...m, [p.activeSessionId!]: next }));
    }
    return next;
  });
  p.setPendingQuestions((prev) =>
    prev.filter((q) => q.questionId !== questionId)
  );
}

function captureApprovalGuard(
  paramsRef: React.MutableRefObject<UseApprovalsAndQuestionsParams>,
  authIdentityKeyRef: React.MutableRefObject<string | undefined>
) {
  const p = paramsRef.current;
  const capturedClient = p.clientRef.current;
  const capturedSessionId = p.activeSessionId;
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

function applyOptimisticToolApproval(
  p: UseApprovalsAndQuestionsParams,
  approvalId: string,
  decision: OrrenToolApprovalDecision,
  scope: OrrenToolApprovalScope,
  reason?: string
): void {
  const isApprove = decision === "approve";
  const optimisticStatus = isApprove ? "approved" : "denied";
  const optimisticResolution: OrrenStep["approvalResolution"] = isApprove
    ? scope === "always"
      ? "approved_always"
      : scope === "session"
        ? "approved_session"
        : "approved_once"
    : scope === "session"
      ? "denied_session"
      : "denied_once";
  const trimmedReason = reason?.trim() || undefined;
  p.setPendingApprovals((prev) =>
    prev.filter((a) => a.approvalId !== approvalId)
  );
  p.setLiveTools((prev) =>
    prev.map((t) =>
      t.approvalId === approvalId
        ? {
            ...t,
            approvalStatus: optimisticStatus,
            approvalScope: scope,
            approvalReason: trimmedReason,
            approvalResolution: optimisticResolution,
            ...(isApprove ? {} : { isError: true, done: true }),
          }
        : t
    )
  );
  p.setSteps((prev) =>
    prev.map((s) =>
      s.approvalId === approvalId
        ? {
            ...s,
            approvalStatus: optimisticStatus,
            approvalScope: scope,
            approvalReason: trimmedReason,
            approvalResolution: optimisticResolution,
            ...(isApprove ? {} : { isError: true }),
          }
        : s
    )
  );
}

function useApprovalAndQuestionResolvers(
  paramsRef: React.MutableRefObject<UseApprovalsAndQuestionsParams>,
  authIdentityKeyRef: React.MutableRefObject<string | undefined>,
  refreshToolApprovalPreferences: () => Promise<void>,
  setToolApprovalPreferences: React.Dispatch<
    React.SetStateAction<OrrenToolApprovalPreference[]>
  >
) {
  const resolveToolApproval = useCallback(
    async (
      approvalId: string,
      payload: {
        decision: OrrenToolApprovalDecision;
        scope?: OrrenToolApprovalScope;
        reason?: string;
        overrideAccountId?: string;
      }
    ) => {
      const p = paramsRef.current;
      if (p.readOnly || !approvalId) return;
      const guard = captureApprovalGuard(paramsRef, authIdentityKeyRef);
      if (p.mode !== "preview") {
        if (
          !guard.client ||
          !p.hasLiveCredentials ||
          !guard.sessionId ||
          isClientInvalidated(guard.client)
        ) {
          return;
        }
      }
      p.setError(null);
      p.setResolvingApprovalId(approvalId);
      const scope = payload.scope ?? "once";
      try {
        if (p.mode === "preview") {
          applyPreviewToolApproval(
            p,
            approvalId,
            { ...payload, scope },
            setToolApprovalPreferences
          );
          return;
        }

        applyOptimisticToolApproval(
          p,
          approvalId,
          payload.decision,
          scope,
          payload.reason
        );

        const hasOpenStream = Boolean(
          p.abortRef.current && !p.abortRef.current.signal.aborted
        );
        if (hasOpenStream) {
          await guard.client!.resolveApproval(guard.sessionId!, approvalId, {
            decision: payload.decision,
            scope,
            reason: payload.reason,
            ...(payload.overrideAccountId
              ? { overrideAccountId: payload.overrideAccountId }
              : {}),
            async: true,
          });
          if (guard.isStale()) return;
          if (payload.decision === "approve" && scope === "always") {
            void refreshToolApprovalPreferences();
          }
          return;
        }

        const finished = await runResumedStream(
          p,
          guard.sessionId!,
          guard.isStale,
          (onEvent, signal) =>
            guard.client!.resolveApprovalStream(
              guard.sessionId!,
              approvalId,
              {
                decision: payload.decision,
                scope,
                reason: payload.reason,
                ...(payload.overrideAccountId
                  ? { overrideAccountId: payload.overrideAccountId }
                  : {}),
              },
              onEvent,
              signal
            )
        );
        if (!guard.isStale() && finished && payload.decision === "approve" && scope === "always") {
          void refreshToolApprovalPreferences();
        }
      } catch (err) {
        if (!guard.isStale() && !isAbortError(err)) {
          p.setError(
            err instanceof Error ? err.message : "Failed to resolve tool approval."
          );
        }
      } finally {
        if (!guard.isStale()) p.setResolvingApprovalId(null);
      }
    },
    [authIdentityKeyRef, paramsRef, refreshToolApprovalPreferences, setToolApprovalPreferences]
  );

  const resolveUserQuestion = useCallback(
    async (
      questionId: string,
      payload: {
        action: "answer" | "dismiss";
        answers?: OrrenUserQuestionAnswerItem[];
        feedback?: { rating: OrrenFeedbackRating; comment?: string; category?: string };
      }
    ) => {
      const p = paramsRef.current;
      if (p.readOnly || !questionId) return;
      const guard = captureApprovalGuard(paramsRef, authIdentityKeyRef);
      if (p.mode !== "preview") {
        if (
          !guard.client ||
          !p.hasLiveCredentials ||
          !guard.sessionId ||
          isClientInvalidated(guard.client)
        ) {
          return;
        }
      }
      p.setError(null);
      p.setResolvingQuestionId(questionId);
      const nextStatus = payload.action === "dismiss" ? "dismissed" : "answered";
      try {
        if (p.mode === "preview") {
          applyPreviewUserQuestion(p, questionId, payload, nextStatus);
          return;
        }

        p.setPendingQuestions((prev) =>
          prev.filter((q) => q.questionId !== questionId)
        );
        p.setLiveTools((prev) =>
          prev.map((t) =>
            t.questionId === questionId ? { ...t, questionStatus: nextStatus } : t
          )
        );
        p.setSteps((prev) =>
          prev.map((s) =>
            s.questionId === questionId ? { ...s, questionStatus: nextStatus } : s
          )
        );

        const hasOpenStream = Boolean(
          p.abortRef.current && !p.abortRef.current.signal.aborted
        );
        if (hasOpenStream) {
          await guard.client!.resolveQuestion(guard.sessionId!, questionId, {
            ...payload,
            async: true,
          });
          return;
        }
        await runResumedStream(p, guard.sessionId!, guard.isStale, (onEvent, signal) =>
          guard.client!.resolveQuestionStream(
            guard.sessionId!,
            questionId,
            payload,
            onEvent,
            signal
          )
        );
      } catch (err) {
        if (!guard.isStale() && !isAbortError(err)) {
          p.setError(err instanceof Error ? err.message : "Failed to submit response.");
        }
      } finally {
        if (!guard.isStale()) p.setResolvingQuestionId(null);
      }
    },
    [authIdentityKeyRef, paramsRef]
  );

  return { resolveToolApproval, resolveUserQuestion };
}

export function useApprovalsAndQuestions(params: UseApprovalsAndQuestionsParams) {
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const authIdentityKeyRef = useRef(params.authIdentityKey);
  authIdentityKeyRef.current = params.authIdentityKey;

  const {
    toolApprovalPreferences,
    setToolApprovalPreferences,
    toolApprovalPreferencesLoading,
    revokingPreferenceId,
    refreshToolApprovalPreferences,
    revokeToolApprovalPreference,
  } = useApprovalPreferences(params, paramsRef);

  const { resolveToolApproval, resolveUserQuestion } =
    useApprovalAndQuestionResolvers(
      paramsRef,
      authIdentityKeyRef,
      refreshToolApprovalPreferences,
      setToolApprovalPreferences
    );

  const feedback = useFeedbackActions(
    paramsRef,
    authIdentityKeyRef,
    params.authIdentityKey,
    params.activeSessionId
  );

  const sessionFeedback = useMemo(() => {
    const candidates = params.sessionFeedbackList.filter(
      (f) => f.scope === "session" && f.source !== "agent_tool"
    );
    if (candidates.length > 0) return candidates[candidates.length - 1] ?? null;
    const anySession = params.sessionFeedbackList.filter((f) => f.scope === "session");
    return anySession[anySession.length - 1] ?? null;
  }, [params.sessionFeedbackList]);

  const messageFeedbackByStepId = useMemo(() => {
    const map: Record<string, OrrenFeedbackRecord> = {};
    for (const f of params.sessionFeedbackList) {
      if (f.scope === "message" && f.stepId) map[f.stepId] = f;
    }
    return map;
  }, [params.sessionFeedbackList]);

  return {
    toolApprovalPreferences,
    toolApprovalPreferencesLoading,
    revokingPreferenceId,
    refreshToolApprovalPreferences,
    revokeToolApprovalPreference,
    resolveToolApproval,
    resolveUserQuestion,
    sessionFeedback,
    messageFeedbackByStepId,
    ...feedback,
  };
}
