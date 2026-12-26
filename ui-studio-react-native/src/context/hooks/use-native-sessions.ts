import { useCallback, useEffect, useRef, useState } from "react";
import type { OrrenNativeClient } from "../../client/orren-native-client";
import type {
  OrrenAgentInfo,
  OrrenEmbedConfig,
  OrrenMessageQueueState,
  OrrenPersistentAgentSummary,
  OrrenQueuedMessage,
  OrrenSession,
  OrrenSessionArchiveFilter,
  OrrenStep,
  OrrenToolApprovalRecord,
  OrrenUserQuestionRecord,
} from "../../types";
import { DESIGN_PREVIEW_STEPS, normalizeGatewaySteps } from "./normalize-steps";

export interface UseNativeSessionsParams {
  client: OrrenNativeClient;
  authIdentityKey: string;
  initialSessionId?: string;
  defaultAgentId?: string;
  config: OrrenEmbedConfig;
  designPreview: boolean;
  isStreaming: boolean;
  selectedAgentId: string | null;
  activeSessionId: string | null;
  streamAbortRef: React.MutableRefObject<AbortController | null>;
  sessionEpochRef: React.MutableRefObject<number>;
  setAgents: React.Dispatch<React.SetStateAction<OrrenAgentInfo[]>>;
  setSelectedAgentId: React.Dispatch<React.SetStateAction<string | null>>;
  setActiveSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  setSteps: React.Dispatch<React.SetStateAction<OrrenStep[]>>;
  setIsStreaming: React.Dispatch<React.SetStateAction<boolean>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  setPendingApprovals: React.Dispatch<React.SetStateAction<OrrenToolApprovalRecord[]>>;
  setPendingQuestions: React.Dispatch<React.SetStateAction<OrrenUserQuestionRecord[]>>;
  setQueue: React.Dispatch<React.SetStateAction<OrrenMessageQueueState>>;
  setEditingQueuedItem: React.Dispatch<React.SetStateAction<OrrenQueuedMessage | null>>;
  onIdentityReset?: () => void;
  reportError: (err: unknown) => void;
  onSessionChange?: (session: OrrenSession | null) => void;
}

function useSessionLifecycleActions(
  params: UseNativeSessionsParams,
  setSessions: React.Dispatch<React.SetStateAction<OrrenSession[]>>,
  refreshSessions: () => Promise<void>,
  loadSessionDetail: (sessionId: string) => Promise<void>
) {
  const {
    client,
    config,
    designPreview,
    isStreaming,
    selectedAgentId,
    activeSessionId,
    streamAbortRef,
    sessionEpochRef,
    setSelectedAgentId,
    setActiveSessionId,
    setSteps,
    setError,
    setPendingApprovals,
    setPendingQuestions,
    setQueue,
    setEditingQueuedItem,
    reportError,
    onSessionChange,
  } = params;

  const selectSession = useCallback(
    async (sessionId: string) => {
      sessionEpochRef.current += 1;
      streamAbortRef.current?.abort();
      streamAbortRef.current = null;
      setActiveSessionId(sessionId);
      setSteps([]);
      setPendingApprovals([]);
      setPendingQuestions([]);
      setQueue({ paused: false, pauseReason: null, items: [] });
      setEditingQueuedItem(null);
      setError(null);
      await loadSessionDetail(sessionId);
    },
    [
      loadSessionDetail,
      sessionEpochRef,
      setActiveSessionId,
      setEditingQueuedItem,
      setError,
      setPendingApprovals,
      setPendingQuestions,
      setQueue,
      setSteps,
      streamAbortRef,
    ]
  );

  const startNewSession = useCallback(async () => {
    const epoch = ++sessionEpochRef.current;
    streamAbortRef.current?.abort();
    setError(null);
    setPendingApprovals([]);
    setPendingQuestions([]);
    setQueue({ paused: false, pauseReason: null, items: [] });
    setEditingQueuedItem(null);
    if (config.layout.centeredStart || designPreview) {
      setActiveSessionId(null);
      setSteps([]);
      onSessionChange?.(null);
      return;
    }
    try {
      const created = await client.createSession({
        agentId: selectedAgentId ?? undefined,
      });
      if (sessionEpochRef.current !== epoch) return;
      setSessions((prev) => [created, ...prev]);
      setActiveSessionId(created._id);
      setSteps([]);
      onSessionChange?.(created);
    } catch (err) {
      if (sessionEpochRef.current !== epoch) return;
      reportError(err);
    }
  }, [
    client,
    config.layout.centeredStart,
    designPreview,
    onSessionChange,
    reportError,
    selectedAgentId,
    sessionEpochRef,
    setActiveSessionId,
    setEditingQueuedItem,
    setError,
    setPendingApprovals,
    setPendingQuestions,
    setQueue,
    setSessions,
    setSteps,
    streamAbortRef,
  ]);

  const selectAgent = useCallback(
    async (agentId: string) => {
      setSelectedAgentId(agentId);
      if (designPreview || !activeSessionId || isStreaming) return;
      try {
        const res = await client.switchSessionAgent(activeSessionId, agentId);
        setSessions((prev) =>
          prev.map((s) => (s._id === res.session._id ? res.session : s))
        );
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, designPreview, isStreaming, reportError, setSelectedAgentId, setSessions]
  );

  const archiveSession = useCallback(
    async (sessionId: string) => {
      try {
        await client.archiveSession(sessionId);
        await refreshSessions();
        if (sessionId === activeSessionId) await loadSessionDetail(sessionId);
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, loadSessionDetail, refreshSessions, reportError]
  );

  const unarchiveSession = useCallback(
    async (sessionId: string) => {
      try {
        await client.unarchiveSession(sessionId);
        await refreshSessions();
        if (sessionId === activeSessionId) await loadSessionDetail(sessionId);
      } catch (err) {
        reportError(err);
      }
    },
    [activeSessionId, client, loadSessionDetail, refreshSessions, reportError]
  );

  return {
    selectSession,
    startNewSession,
    selectAgent,
    archiveSession,
    unarchiveSession,
  };
}

function useNativeIdentityReset(
  params: UseNativeSessionsParams,
  setSessions: React.Dispatch<React.SetStateAction<OrrenSession[]>>,
  setPersistentAgents: React.Dispatch<React.SetStateAction<OrrenPersistentAgentSummary[]>>
) {
  const {
    authIdentityKey,
    initialSessionId,
    defaultAgentId,
    designPreview,
    streamAbortRef,
    sessionEpochRef,
    setAgents,
    setSelectedAgentId,
    setActiveSessionId,
    setSteps,
    setIsStreaming,
    setError,
    setPendingApprovals,
    setPendingQuestions,
    setQueue,
    setEditingQueuedItem,
    onIdentityReset,
  } = params;
  const onIdentityResetRef = useRef(onIdentityReset);
  onIdentityResetRef.current = onIdentityReset;
  const prevAuthIdentityKeyRef = useRef(authIdentityKey);

  useEffect(() => {
    if (prevAuthIdentityKeyRef.current === authIdentityKey) return;
    prevAuthIdentityKeyRef.current = authIdentityKey;
    sessionEpochRef.current += 1;
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setIsStreaming(false);
    setError(null);
    setActiveSessionId(initialSessionId ?? null);
    setSteps(designPreview ? DESIGN_PREVIEW_STEPS : []);
    setPendingApprovals([]);
    setPendingQuestions([]);
    setQueue({ paused: false, pauseReason: null, items: [] });
    setEditingQueuedItem(null);
    setAgents([]);
    setSelectedAgentId(defaultAgentId ?? null);
    setSessions([]);
    setPersistentAgents([]);
    onIdentityResetRef.current?.();
  }, [
    authIdentityKey,
    defaultAgentId,
    designPreview,
    initialSessionId,
    sessionEpochRef,
    setActiveSessionId,
    setAgents,
    setEditingQueuedItem,
    setError,
    setIsStreaming,
    setPendingApprovals,
    setPendingQuestions,
    setPersistentAgents,
    setQueue,
    setSelectedAgentId,
    setSessions,
    setSteps,
    streamAbortRef,
  ]);
}

export function useNativeSessions(params: UseNativeSessionsParams) {
  const {
    client,
    authIdentityKey,
    designPreview,
    selectedAgentId,
    sessionEpochRef,
    setAgents,
    setSelectedAgentId,
    setSteps,
    setPendingApprovals,
    setPendingQuestions,
    setQueue,
    reportError,
    onSessionChange,
  } = params;

  const [sessions, setSessions] = useState<OrrenSession[]>([]);
  const [archiveFilter, setArchiveFilter] =
    useState<OrrenSessionArchiveFilter>("active");
  const [sessionSearch, setSessionSearch] = useState("");
  const [isLoadingSessions, setIsLoadingSessions] = useState(false);
  const [isLoadingSteps, setIsLoadingSteps] = useState(false);
  const [persistentAgents, setPersistentAgents] = useState<
    OrrenPersistentAgentSummary[]
  >([]);

  const reportErrorRef = useRef(reportError);
  reportErrorRef.current = reportError;
  const onSessionChangeRef = useRef(onSessionChange);
  onSessionChangeRef.current = onSessionChange;

  useNativeIdentityReset(params, setSessions, setPersistentAgents);

  const refreshSessions = useCallback(async () => {
    if (designPreview) return;
    const epoch = sessionEpochRef.current;
    setIsLoadingSessions(true);
    try {
      const list = await client.listSessions({
        agentId: selectedAgentId ?? undefined,
        search: sessionSearch.trim() || undefined,
        archiveFilter,
      });
      if (sessionEpochRef.current !== epoch) return;
      setSessions(list);
    } catch (err) {
      if (sessionEpochRef.current === epoch) {
        reportErrorRef.current(err);
      }
    } finally {
      if (sessionEpochRef.current === epoch) {
        setIsLoadingSessions(false);
      }
    }
  }, [archiveFilter, client, designPreview, selectedAgentId, sessionEpochRef, sessionSearch]);

  useEffect(() => {
    if (designPreview || !client.getApiBaseUrl()) return;
    const epoch = sessionEpochRef.current;
    let cancelled = false;
    client
      .listAgents()
      .then((list) => {
        if (cancelled || sessionEpochRef.current !== epoch) return;
        setAgents(list);
        if (list.length > 0) {
          setSelectedAgentId((prev) => prev || list[0]._id);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [authIdentityKey, client, designPreview, sessionEpochRef, setAgents, setSelectedAgentId]);

  useEffect(() => {
    if (designPreview || !client.getApiBaseUrl()) return;
    void refreshSessions();
  }, [authIdentityKey, designPreview, client, refreshSessions]);

  const loadSessionDetail = useCallback(
    async (sessionId: string) => {
      if (designPreview) return;
      const epoch = sessionEpochRef.current;
      setIsLoadingSteps(true);
      try {
        const data = await client.getSession(sessionId);
        if (sessionEpochRef.current !== epoch) return;
        setSteps(normalizeGatewaySteps(data.steps ?? []));
        setPendingApprovals(data.pendingApprovals ?? []);
        setPendingQuestions(data.pendingQuestions ?? []);
        if (data.queue) setQueue(data.queue);
        setSessions((prev) =>
          prev.some((s) => s._id === data.session._id)
            ? prev.map((s) => (s._id === data.session._id ? data.session : s))
            : [data.session, ...prev]
        );
        if (data.session.agentId) setSelectedAgentId(data.session.agentId);
        onSessionChangeRef.current?.(data.session);
      } catch (err) {
        if (sessionEpochRef.current !== epoch) return;
        reportErrorRef.current(err);
      } finally {
        if (sessionEpochRef.current === epoch) {
          setIsLoadingSteps(false);
        }
      }
    },
    [
      client,
      designPreview,
      sessionEpochRef,
      setPendingApprovals,
      setPendingQuestions,
      setQueue,
      setSelectedAgentId,
      setSteps,
    ]
  );

  const refreshPersistentAgents = useCallback(async () => {
    if (designPreview) return;
    const epoch = sessionEpochRef.current;
    try {
      const list = await client.listPersistentAgents();
      if (sessionEpochRef.current !== epoch) return;
      setPersistentAgents(list);
    } catch (err) {
      if (sessionEpochRef.current === epoch) {
        reportErrorRef.current(err);
      }
    }
  }, [client, designPreview, sessionEpochRef]);

  const lifecycle = useSessionLifecycleActions(
    params,
    setSessions,
    refreshSessions,
    loadSessionDetail
  );

  return {
    sessions,
    setSessions,
    archiveFilter,
    setArchiveFilter,
    sessionSearch,
    setSessionSearch,
    isLoadingSessions,
    isLoadingSteps,
    persistentAgents,
    setPersistentAgents,
    refreshSessions,
    loadSessionDetail,
    refreshPersistentAgents,
    ...lifecycle,
  };
}
