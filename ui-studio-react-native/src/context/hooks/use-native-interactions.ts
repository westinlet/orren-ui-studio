import { useCallback, useState } from "react";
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

export function useNativeInteractions({
  client,
  activeSessionId,
  designPreview,
  setPendingApprovals,
  setPendingQuestions,
  streamResumedTurn,
  loadSessionDetail,
  reportError,
}: UseNativeInteractionsParams) {
  const [sessionFiles, setSessionFiles] = useState<OrrenUploadedFile[]>([]);
  const [filesModalOpen, setFilesModalOpen] = useState(false);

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

  const refreshSessionFiles = useCallback(async () => {
    if (!activeSessionId || designPreview) return;
    try {
      setSessionFiles(await client.listSessionFiles(activeSessionId));
    } catch (err) {
      reportError(err);
    }
  }, [activeSessionId, client, designPreview, reportError]);

  const deleteSessionFile = useCallback(
    async (fileId: string) => {
      if (!activeSessionId) return;
      try {
        await client.deleteSessionFile(activeSessionId, fileId);
        setSessionFiles((prev) => prev.filter((f) => f._id !== fileId));
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, reportError]
  );

  return {
    sessionFiles,
    filesModalOpen,
    setFilesModalOpen,
    resolveToolApproval,
    answerUserQuestion,
    submitFeedback,
    refreshSessionFiles,
    deleteSessionFile,
  };
}
