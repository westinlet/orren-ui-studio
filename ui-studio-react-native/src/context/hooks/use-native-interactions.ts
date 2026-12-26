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
    if (!activeSessionId || designPreview) return;
    const capturedEpoch = sessionEpochRef.current;
    const capturedAuthKey = authIdentityKeyRef.current;
    const capturedSessionId = activeSessionId;
    const isStale = () =>
      sessionEpochRef.current !== capturedEpoch ||
      authIdentityKeyRef.current !== capturedAuthKey ||
      activeSessionIdRef.current !== capturedSessionId;
    try {
      const files = await client.listSessionFiles(capturedSessionId);
      if (isStale()) return;
      setSessionFiles(files);
    } catch (err) {
      if (isStale()) return;
      reportError(err);
    }
  }, [activeSessionId, client, designPreview, reportError, sessionEpochRef]);

  const deleteSessionFile = useCallback(
    async (fileId: string) => {
      if (!activeSessionId) return;
      const capturedEpoch = sessionEpochRef.current;
      const capturedAuthKey = authIdentityKeyRef.current;
      const capturedSessionId = activeSessionId;
      const isStale = () =>
        sessionEpochRef.current !== capturedEpoch ||
        authIdentityKeyRef.current !== capturedAuthKey ||
        activeSessionIdRef.current !== capturedSessionId;
      try {
        await client.deleteSessionFile(capturedSessionId, fileId);
        if (isStale()) return;
        setSessionFiles((prev) => prev.filter((f) => f._id !== fileId));
      } catch (err) {
        if (isStale()) return;
        reportError(err);
      }
    },
    [activeSessionId, client, reportError, sessionEpochRef]
  );

  return {
    sessionFiles,
    filesModalOpen,
    setFilesModalOpen,
    refreshSessionFiles,
    deleteSessionFile,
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
      if (!activeSessionId) return;
      try {
        setPendingApprovals((prev) =>
          prev.filter(
            (a) => a._id !== approvalId && a.approvalId !== approvalId
          )
        );
        if (streamResumedTurn && !designPreview) {
          await streamResumedTurn(activeSessionId, (onEvent, signal) =>
            client.resolveToolApprovalStream(
              activeSessionId,
              approvalId,
              { decision, scope },
              onEvent,
              signal
            )
          );
          return;
        }
        await client.resolveToolApproval(
          activeSessionId,
          approvalId,
          decision,
          scope
        );
        if (loadSessionDetail) {
          await loadSessionDetail(activeSessionId);
        }
      } catch (err) {
        reportError(err);
      }
    },
    [
      activeSessionId,
      client,
      designPreview,
      loadSessionDetail,
      reportError,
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
      if (!activeSessionId) return;
      try {
        setPendingQuestions((prev) =>
          prev.filter(
            (q) => q._id !== questionId && q.questionId !== questionId
          )
        );
        if (streamResumedTurn && !designPreview) {
          await streamResumedTurn(activeSessionId, (onEvent, signal) =>
            client.resolveUserQuestionStream(
              activeSessionId,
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
        await client.answerUserQuestion(
          activeSessionId,
          questionId,
          answers,
          options
        );
        if (loadSessionDetail) {
          await loadSessionDetail(activeSessionId);
        }
      } catch (err) {
        reportError(err);
      }
    },
    [
      activeSessionId,
      client,
      designPreview,
      loadSessionDetail,
      reportError,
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
      if (!activeSessionId || designPreview) return;
      try {
        await client.submitFeedback(activeSessionId, params);
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, designPreview, reportError]
  );

  return {
    ...filesApi,
    resolveToolApproval,
    answerUserQuestion,
    submitFeedback,
  };
}
