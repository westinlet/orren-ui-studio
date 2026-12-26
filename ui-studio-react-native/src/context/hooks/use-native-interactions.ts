import { useCallback, useState } from "react";
import type { OrrenNativeClient } from "../../client/orren-native-client";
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
  loadSessionDetail?: (sessionId: string) => Promise<void>;
  reportError: (err: unknown) => void;
}

export function useNativeInteractions({
  client,
  activeSessionId,
  designPreview,
  setPendingApprovals,
  setPendingQuestions,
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
        await client.resolveToolApproval(
          activeSessionId,
          approvalId,
          decision,
          scope
        );
        setPendingApprovals((prev) =>
          prev.filter(
            (a) => a._id !== approvalId && a.approvalId !== approvalId
          )
        );
        if (loadSessionDetail) {
          await loadSessionDetail(activeSessionId);
        }
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, loadSessionDetail, reportError, setPendingApprovals]
  );

  const answerUserQuestion = useCallback(
    async (questionId: string, answers: OrrenUserQuestionAnswerItem[]) => {
      if (!activeSessionId) return;
      try {
        await client.answerUserQuestion(activeSessionId, questionId, answers);
        setPendingQuestions((prev) =>
          prev.filter(
            (q) => q._id !== questionId && q.questionId !== questionId
          )
        );
        if (loadSessionDetail) {
          await loadSessionDetail(activeSessionId);
        }
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, loadSessionDetail, reportError, setPendingQuestions]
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
