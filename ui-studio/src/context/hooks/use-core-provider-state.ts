import { useCallback, useEffect, useRef, useState } from "react";
import { deriveAuthIdentityKey } from "@westinlet/orren-core";
import {
  ORREN_SAMPLE_QUEUED_MESSAGES,
  ORREN_SAMPLE_SESSIONS,
  ORREN_SAMPLE_STEPS_BY_SESSION,
  type OrrenFeedbackRecord,
  type OrrenLiveToolCall,
  type OrrenMessageQueueState,
  type OrrenPersistentListPayload,
  type OrrenQueuedMessage,
  type OrrenSession,
  type OrrenStep,
  type OrrenToolApprovalRecord,
  type OrrenUploadedFile,
  type OrrenUserQuestionRecord,
} from "../../types";
import {
  EMPTY_MESSAGE_QUEUE,
  SESSIONS_PAGE_SIZE,
  type OrrenProviderProps,
} from "../provider-types";

export function useCoreProviderState(
  props: OrrenProviderProps,
  authIdentityKey?: string
) {
  const mode = props.mode ?? "live";
  const resolvedAuthIdentityKey =
    authIdentityKey ??
    deriveAuthIdentityKey({
      authToken: props.authToken,
      userId: props.userId,
      organizationId: props.organizationId,
      publicEmbedId: props.publicEmbedId,
      proxyUrl: props.proxyUrl,
      gatewayUrl: props.gatewayUrl,
    });
  const [seed] = useState(() =>
    mode === "live" &&
    props.initialTranscript &&
    props.initialTranscript.session._id === props.initialSessionId
      ? {
          transcript: props.initialTranscript,
          organizationId: props.organizationId,
          authIdentityKey: resolvedAuthIdentityKey,
        }
      : undefined
  );
  const [gatewaySessions, setSessions] = useState<OrrenSession[]>(() =>
    mode === "preview" ? ORREN_SAMPLE_SESSIONS.slice(0, SESSIONS_PAGE_SIZE) : []
  );
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() =>
    mode === "preview"
      ? ORREN_SAMPLE_SESSIONS[0]?._id ?? null
      : props.initialSessionId ?? null
  );
  const [activeSessionDoc, setActiveSessionDoc] = useState<OrrenSession | null>(() =>
    mode === "preview"
      ? ORREN_SAMPLE_SESSIONS[0] ?? null
      : seed?.transcript?.session ?? null
  );
  const [activeAgentVersion, setActiveAgentVersion] = useState<{
    _id: string;
    versionNumber: number;
    model: string;
  } | null>(null);
  const [steps, setSteps] = useState<OrrenStep[]>(() =>
    mode === "preview"
      ? ORREN_SAMPLE_STEPS_BY_SESSION[ORREN_SAMPLE_SESSIONS[0]!._id] ?? []
      : seed?.transcript?.steps ?? []
  );
  const [previewStepsMap, setPreviewStepsMap] = useState<Record<string, OrrenStep[]>>(
    () => ({ ...ORREN_SAMPLE_STEPS_BY_SESSION })
  );
  const [stepsLoading, setStepsLoading] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [isCompacting, setIsCompacting] = useState(false);
  const [streamingThinking, setStreamingThinking] = useState("");
  const [streamingText, setStreamingText] = useState("");
  const [liveTools, setLiveTools] = useState<OrrenLiveToolCall[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<OrrenToolApprovalRecord[]>([]);
  const [resolvingApprovalId, setResolvingApprovalId] = useState<string | null>(null);
  const [pendingQuestions, setPendingQuestions] = useState<OrrenUserQuestionRecord[]>([]);
  const [resolvingQuestionId, setResolvingQuestionId] = useState<string | null>(null);
  const [sessionFeedbackList, setSessionFeedbackList] = useState<OrrenFeedbackRecord[]>([]);
  const [pendingAttachments, setPendingAttachments] = useState<OrrenUploadedFile[]>([]);
  const [sessionFiles, setSessionFiles] = useState<OrrenUploadedFile[]>([]);
  const [previewQueueMap, setPreviewQueueMap] = useState<
    Record<string, OrrenMessageQueueState>
  >(() => ({
    sample_session_1: {
      paused: false,
      pauseReason: null,
      items: ORREN_SAMPLE_QUEUED_MESSAGES.map((item) => ({ ...item })),
    },
  }));
  const [messageQueue, setMessageQueue] = useState<OrrenMessageQueueState>(() =>
    mode === "preview"
      ? {
          paused: false,
          pauseReason: null,
          items: ORREN_SAMPLE_QUEUED_MESSAGES.map((item) => ({ ...item })),
        }
      : EMPTY_MESSAGE_QUEUE
  );
  const [editingQueuedMessage, setEditingQueuedMessage] =
    useState<OrrenQueuedMessage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const sessionEpoch = useRef(0);
  const simTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const pendingNextRunIdRef = useRef<string | null>(null);
  const pausedByEditRef = useRef(false);
  const previewQueueMapRef = useRef(previewQueueMap);
  const persistentPayloadRef = useRef<OrrenPersistentListPayload | null>(
    props.livePersistentPayload ?? null
  );

  const clearSimTimers = useCallback(() => {
    for (const t of simTimersRef.current) clearTimeout(t);
    simTimersRef.current = [];
  }, []);

  const resetStreamingState = useCallback(() => {
    sessionEpoch.current++;
    setStepsLoading(false);
    abortRef.current?.abort();
    abortRef.current = null;
    clearSimTimers();
    setIsRunning(false);
    setIsCompacting(false);
    setStreamingThinking("");
    setStreamingText("");
    setLiveTools([]);
    setPendingApprovals([]);
    setResolvingApprovalId(null);
    pendingNextRunIdRef.current = null;
    pausedByEditRef.current = false;
    setEditingQueuedMessage(null);
    setPendingQuestions([]);
    setResolvingQuestionId(null);
  }, [clearSimTimers]);

  useEffect(() => {
    const epochRef = sessionEpoch;
    return () => {
      epochRef.current++;
      abortRef.current?.abort();
      clearSimTimers();
    };
  }, [clearSimTimers]);

  return {
    seed,
    gatewaySessions, setSessions,
    activeSessionId, setActiveSessionId,
    activeSessionDoc, setActiveSessionDoc,
    activeAgentVersion, setActiveAgentVersion,
    steps, setSteps,
    previewStepsMap, setPreviewStepsMap,
    stepsLoading, setStepsLoading,
    isRunning, setIsRunning,
    isCompacting, setIsCompacting,
    streamingThinking, setStreamingThinking,
    streamingText, setStreamingText,
    liveTools, setLiveTools,
    pendingApprovals, setPendingApprovals,
    resolvingApprovalId, setResolvingApprovalId,
    pendingQuestions, setPendingQuestions,
    resolvingQuestionId, setResolvingQuestionId,
    sessionFeedbackList, setSessionFeedbackList,
    pendingAttachments, setPendingAttachments,
    sessionFiles, setSessionFiles,
    previewQueueMap, setPreviewQueueMap,
    messageQueue, setMessageQueue,
    editingQueuedMessage, setEditingQueuedMessage,
    error, setError,
    abortRef,
    sessionEpoch,
    simTimersRef,
    pendingNextRunIdRef,
    pausedByEditRef,
    previewQueueMapRef,
    persistentPayloadRef,
    clearSimTimers,
    resetStreamingState,
  };
}
