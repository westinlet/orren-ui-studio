import { useCallback, useEffect, useRef, useState } from "react";
import type {
  OrrenNativeClient,
  OrrenStreamEvent,
} from "../../client/orren-native-client";
import type {
  OrrenFeedbackRating,
  OrrenToolApprovalDecision,
  OrrenToolApprovalRecord,
  OrrenToolApprovalScope,
  OrrenUploadedFile,
  OrrenUserQuestionAnswerItem,
  OrrenUserQuestionRecord,
} from "../../types";

export interface UseNativeInteractionsParams {
  client: OrrenNativeClient;
  activeSessionId: string | null;
  authIdentityKey?: string;
  sessionEpochRef: React.MutableRefObject<number>;
  designPreview: boolean;
  setPendingApprovals: React.Dispatch<React.SetStateAction<OrrenToolApprovalRecord[]>>;
  setPendingQuestions: React.Dispatch<React.SetStateAction<OrrenUserQuestionRecord[]>>;
  streamResumedTurn?: (
    sessionId: string,
    runner: (
      onEvent: (evt: OrrenStreamEvent) => void,
      signal: AbortSignal
    ) => Promise<void>
  ) => Promise<void>;
  loadSessionDetail?: (sessionId: string) => Promise<void>;
  reportError: (err: unknown) => void;
}

function isNativeClientInvalidated(client: OrrenNativeClient): boolean {
  return (
    typeof client.isAuthInvalidated === "function" &&
    client.isAuthInvalidated()
  );
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

function useNativeSessionFiles(params: {
  client: OrrenNativeClient;
  activeSessionId: string | null;
  authIdentityKey?: string;
  sessionEpochRef: React.MutableRefObject<number>;
  designPreview: boolean;
  reportError: (err: unknown) => void;
}) {
  const {
    client,
    activeSessionId,
    authIdentityKey,
    sessionEpochRef,
    designPreview,
    reportError,
  } = params;
  const [sessionFiles, setSessionFiles] = useState<OrrenUploadedFile[]>([]);
  const [filesModalOpen, setFilesModalOpen] = useState(false);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const activeSessionIdRef = useRef(activeSessionId);
  activeSessionIdRef.current = activeSessionId;

  useEffect(() => {
    setSessionFiles([]);
    setFilesModalOpen(false);
  }, [authIdentityKey, activeSessionId]);

  const refreshSessionFiles = useCallback(async () => {
    if (!activeSessionId || designPreview || isNativeClientInvalidated(client)) return;
    const capturedEpoch = sessionEpochRef.current;
    const capturedAuthKey = authIdentityKeyRef.current;
    const capturedSessionId = activeSessionId;
    const isStale = () =>
      sessionEpochRef.current !== capturedEpoch ||
      authIdentityKeyRef.current !== capturedAuthKey ||
      activeSessionIdRef.current !== capturedSessionId ||
      isNativeClientInvalidated(client);
    try {
      const files = await client.listSessionFiles(capturedSessionId);
      if (isStale()) return;
      setSessionFiles(files);
    } catch (err) {
      if (isStale() || isAbortError(err)) return;
      reportError(err);
    }
  }, [activeSessionId, client, designPreview, reportError, sessionEpochRef]);

  const deleteSessionFile = useCallback(
    async (fileId: string) => {
      if (designPreview) {
        setSessionFiles((prev) => prev.filter((f) => f._id !== fileId));
        return;
      }
      if (!activeSessionId || isNativeClientInvalidated(client)) return;
      const capturedEpoch = sessionEpochRef.current;
      const capturedAuthKey = authIdentityKeyRef.current;
      const capturedSessionId = activeSessionId;
      const isStale = () =>
        sessionEpochRef.current !== capturedEpoch ||
        authIdentityKeyRef.current !== capturedAuthKey ||
        activeSessionIdRef.current !== capturedSessionId ||
        isNativeClientInvalidated(client);
      try {
        await client.deleteSessionFile(capturedSessionId, fileId);
        if (isStale()) return;
        setSessionFiles((prev) => prev.filter((f) => f._id !== fileId));
      } catch (err) {
        if (isStale() || isAbortError(err)) return;
        reportError(err);
      }
    },
    [activeSessionId, client, designPreview, reportError, sessionEpochRef]
  );

  return {
    sessionFiles,
    filesModalOpen,
    setFilesModalOpen,
    refreshSessionFiles,
    deleteSessionFile,
  };
}

function captureInteractionGuard(
  client: OrrenNativeClient,
  activeSessionId: string | null,
  sessionEpochRef: React.MutableRefObject<number>,
  authIdentityKeyRef: React.MutableRefObject<string | undefined>
) {
  if (!activeSessionId || isNativeClientInvalidated(client)) return null;
  const capturedClient = client;
  const capturedSessionId = activeSessionId;
  const capturedEpoch = sessionEpochRef.current;
  const capturedIdentity = authIdentityKeyRef.current;
  return {
    client: capturedClient,
    sessionId: capturedSessionId,
    isStale: () =>
      sessionEpochRef.current !== capturedEpoch ||
      authIdentityKeyRef.current !== capturedIdentity ||
      isNativeClientInvalidated(capturedClient),
  };
}

export function useNativeInteractions({
  client,
  activeSessionId,
  authIdentityKey,
  sessionEpochRef,
  designPreview,
  setPendingApprovals,
  setPendingQuestions,
  streamResumedTurn,
  loadSessionDetail,
  reportError,
}: UseNativeInteractionsParams) {
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;

  const filesApi = useNativeSessionFiles({
    client,
    activeSessionId,
    authIdentityKey,
    sessionEpochRef,
    designPreview,
    reportError,
  });

  const resolveToolApproval = useCallback(
    async (
      approvalId: string,
      decision: OrrenToolApprovalDecision,
      scope: OrrenToolApprovalScope = "once"
    ) => {
      if (designPreview) {
        setPendingApprovals((prev) =>
          prev.filter((a) => a._id !== approvalId && a.approvalId !== approvalId)
        );
        return;
      }
      const guard = captureInteractionGuard(
        client,
        activeSessionId,
        sessionEpochRef,
        authIdentityKeyRef
      );
      if (!guard) return;
      try {
        setPendingApprovals((prev) =>
          prev.filter((a) => a._id !== approvalId && a.approvalId !== approvalId)
        );
        if (streamResumedTurn) {
          await streamResumedTurn(guard.sessionId, (onEvent, signal) =>
            guard.client.resolveToolApprovalStream(
              guard.sessionId,
              approvalId,
              { decision, scope },
              onEvent,
              signal
            )
          );
          return;
        }
        await guard.client.resolveToolApproval(
          guard.sessionId,
          approvalId,
          decision,
          scope
        );
        if (guard.isStale()) return;
        if (loadSessionDetail) await loadSessionDetail(guard.sessionId);
      } catch (err) {
        if (!guard.isStale() && !isAbortError(err)) reportError(err);
      }
    },
    [
      activeSessionId,
      client,
      designPreview,
      loadSessionDetail,
      reportError,
      sessionEpochRef,
      setPendingApprovals,
      streamResumedTurn,
    ]
  );

  const answerUserQuestion = useCallback(
    async (
      questionId: string,
      answers: OrrenUserQuestionAnswerItem[],
      options?: {
        action?: "answer" | "dismiss";
        feedback?: {
          rating: OrrenFeedbackRating;
          comment?: string;
          category?: string;
        };
      }
    ) => {
      if (designPreview) {
        setPendingQuestions((prev) =>
          prev.filter((q) => q._id !== questionId && q.questionId !== questionId)
        );
        return;
      }
      const guard = captureInteractionGuard(
        client,
        activeSessionId,
        sessionEpochRef,
        authIdentityKeyRef
      );
      if (!guard) return;
      try {
        setPendingQuestions((prev) =>
          prev.filter((q) => q._id !== questionId && q.questionId !== questionId)
        );
        if (streamResumedTurn) {
          await streamResumedTurn(guard.sessionId, (onEvent, signal) =>
            guard.client.resolveUserQuestionStream(
              guard.sessionId,
              questionId,
              {
                action: options?.action ?? "answer",
                ...(options?.feedback
                  ? { feedback: options.feedback }
                  : { answers }),
              },
              onEvent,
              signal
            )
          );
          return;
        }
        await guard.client.answerUserQuestion(
          guard.sessionId,
          questionId,
          answers,
          options
        );
        if (guard.isStale()) return;
        if (loadSessionDetail) await loadSessionDetail(guard.sessionId);
      } catch (err) {
        if (!guard.isStale() && !isAbortError(err)) reportError(err);
      }
    },
    [
      activeSessionId,
      client,
      designPreview,
      loadSessionDetail,
      reportError,
      sessionEpochRef,
      setPendingQuestions,
      streamResumedTurn,
    ]
  );

  const submitFeedback = useCallback(
    async (params: {
      rating: OrrenFeedbackRating;
      stepId?: string;
      comment?: string;
    }) => {
      if (designPreview) return;
      const guard = captureInteractionGuard(
        client,
        activeSessionId,
        sessionEpochRef,
        authIdentityKeyRef
      );
      if (!guard) return;
      try {
        await guard.client.submitFeedback(guard.sessionId, params);
      } catch (err) {
        if (!guard.isStale() && !isAbortError(err)) reportError(err);
      }
    },
    [activeSessionId, client, designPreview, reportError, sessionEpochRef]
  );

  return {
    ...filesApi,
    resolveToolApproval,
    answerUserQuestion,
    submitFeedback,
  };
}
