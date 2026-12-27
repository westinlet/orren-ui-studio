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

function isNativeClientInvalidated(client: OrrenNativeClient): boolean {
  return (
    typeof client.isAuthInvalidated === "function" &&
    client.isAuthInvalidated()
  );
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

function useNativeArchiveActions(
  params: UseNativeSessionsParams,
  authIdentityKeyRef: React.MutableRefObject<string>,
  refreshSessions: () => Promise<void>,
  loadSessionDetail: (sessionId: string) => Promise<void>
) {
  const {
    client,
    designPreview,
    activeSessionId,
    sessionEpochRef,
    reportError,
  } = params;

  const archiveSession = useCallback(
    async (sessionId: string) => {
      if (designPreview) return;
      const capturedClient = client;
      const capturedEpoch = sessionEpochRef.current;
      const capturedIdentity = authIdentityKeyRef.current;
      if (isNativeClientInvalidated(capturedClient)) return;
      const isStale = () =>
        sessionEpochRef.current !== capturedEpoch ||
        authIdentityKeyRef.current !== capturedIdentity ||
        isNativeClientInvalidated(capturedClient);
      try {
        await capturedClient.archiveSession(sessionId);
        if (isStale()) return;
        await refreshSessions();
        if (isStale()) return;
        if (sessionId === activeSessionId) await loadSessionDetail(sessionId);
      } catch (err) {
        if (!isStale() && !isAbortError(err)) {
          reportError(err);
        }
      }
    },
    [
      activeSessionId,
      authIdentityKeyRef,
      client,
      designPreview,
      loadSessionDetail,
      refreshSessions,
      reportError,
      sessionEpochRef,
    ]
  );

  const unarchiveSession = useCallback(
    async (sessionId: string) => {
      if (designPreview) return;
      const capturedClient = client;
      const capturedEpoch = sessionEpochRef.current;
      const capturedIdentity = authIdentityKeyRef.current;
      if (isNativeClientInvalidated(capturedClient)) return;
      const isStale = () =>
        sessionEpochRef.current !== capturedEpoch ||
        authIdentityKeyRef.current !== capturedIdentity ||
        isNativeClientInvalidated(capturedClient);
      try {
        await capturedClient.unarchiveSession(sessionId);
        if (isStale()) return;
        await refreshSessions();
        if (isStale()) return;
        if (sessionId === activeSessionId) await loadSessionDetail(sessionId);
      } catch (err) {
        if (!isStale() && !isAbortError(err)) {
          reportError(err);
        }
      }
    },
    [
      activeSessionId,
      authIdentityKeyRef,
      client,
      designPreview,
      loadSessionDetail,
      refreshSessions,
      reportError,
      sessionEpochRef,
    ]
  );

  return { archiveSession, unarchiveSession };
}

function useSessionLifecycleActions(
  params: UseNativeSessionsParams,
  authIdentityKeyRef: React.MutableRefObject<string>,
  setSessions: React.Dispatch<React.SetStateAction<OrrenSession[]>>,
  resetLoadingFlags: () => void,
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
    setIsStreaming,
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
      setIsStreaming(false);
      resetLoadingFlags();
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
      resetLoadingFlags,
      sessionEpochRef,
      setActiveSessionId,
      setEditingQueuedItem,
      setError,
      setIsStreaming,
      setPendingApprovals,
      setPendingQuestions,
      setQueue,
      setSteps,
      streamAbortRef,
    ]
  );

  const startNewSession = useCallback(async () => {
    const capturedClient = client;
    const capturedIdentity = authIdentityKeyRef.current;
    const epoch = ++sessionEpochRef.current;
    const isStale = () =>
      sessionEpochRef.current !== epoch ||
      authIdentityKeyRef.current !== capturedIdentity ||
      isNativeClientInvalidated(capturedClient);
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setIsStreaming(false);
    resetLoadingFlags();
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
    if (isNativeClientInvalidated(capturedClient)) return;
    try {
      const created = await capturedClient.createSession({
        agentId: selectedAgentId ?? undefined,
      });
      if (isStale()) return;
      setSessions((prev) => [created, ...prev]);
      setActiveSessionId(created._id);
      setSteps([]);
      onSessionChange?.(created);
    } catch (err) {
      if (isStale() || isAbortError(err)) return;
      reportError(err);
    }
  }, [
    authIdentityKeyRef,
    client,
    config.layout.centeredStart,
    designPreview,
    onSessionChange,
    reportError,
    resetLoadingFlags,
    selectedAgentId,
    sessionEpochRef,
    setActiveSessionId,
    setEditingQueuedItem,
    setError,
    setIsStreaming,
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
      const capturedClient = client;
      const capturedSessionId = activeSessionId;
      const capturedEpoch = sessionEpochRef.current;
      const capturedIdentity = authIdentityKeyRef.current;
      if (isNativeClientInvalidated(capturedClient)) return;
      const isStale = () =>
        sessionEpochRef.current !== capturedEpoch ||
        authIdentityKeyRef.current !== capturedIdentity ||
        isNativeClientInvalidated(capturedClient);
      try {
        const res = await capturedClient.switchSessionAgent(
          capturedSessionId,
          agentId
        );
        if (isStale()) return;
        setSessions((prev) =>
          prev.map((s) => (s._id === res.session._id ? res.session : s))
        );
      } catch (err) {
        if (!isStale() && !isAbortError(err)) {
          reportError(err);
        }
      }
    },
    [
      activeSessionId,
      authIdentityKeyRef,
      client,
      designPreview,
      isStreaming,
      reportError,
      sessionEpochRef,
      setSelectedAgentId,
      setSessions,
    ]
  );

  const archiveActions = useNativeArchiveActions(
    params,
    authIdentityKeyRef,
    refreshSessions,
    loadSessionDetail
  );

  return {
    selectSession,
    startNewSession,
    selectAgent,
    ...archiveActions,
  };
}

function useNativeIdentityReset(
  params: UseNativeSessionsParams,
  committedIdentityRef: React.MutableRefObject<string>,
  sessionsListSeqRef: React.MutableRefObject<number>,
  setSessions: React.Dispatch<React.SetStateAction<OrrenSession[]>>,
  setPersistentAgents: React.Dispatch<React.SetStateAction<OrrenPersistentAgentSummary[]>>,
  setSessionSearch: React.Dispatch<React.SetStateAction<string>>,
  setArchiveFilter: React.Dispatch<React.SetStateAction<OrrenSessionArchiveFilter>>,
  resetLoadingFlags: () => void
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

  useEffect(() => {
    if (committedIdentityRef.current === authIdentityKey) return;
    committedIdentityRef.current = authIdentityKey;
    sessionEpochRef.current += 1;
    sessionsListSeqRef.current += 1;
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    resetLoadingFlags();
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
    setSessionSearch("");
    setArchiveFilter("active");
    onIdentityResetRef.current?.();
  }, [
    authIdentityKey,
    committedIdentityRef,
    defaultAgentId,
    designPreview,
    initialSessionId,
    resetLoadingFlags,
    sessionEpochRef,
    sessionsListSeqRef,
    setActiveSessionId,
    setAgents,
    setArchiveFilter,
    setEditingQueuedItem,
    setError,
    setIsStreaming,
    setPendingApprovals,
    setPendingQuestions,
    setPersistentAgents,
    setQueue,
    setSelectedAgentId,
    setSessionSearch,
    setSessions,
    setSteps,
    streamAbortRef,
  ]);
}

function useNativeSessionQueries(
  params: UseNativeSessionsParams,
  authIdentityKeyRef: React.MutableRefObject<string>,
  sessionsListSeqRef: React.MutableRefObject<number>,
  reportErrorRef: React.MutableRefObject<(err: unknown) => void>,
  onSessionChangeRef: React.MutableRefObject<((session: OrrenSession | null) => void) | undefined>,
  archiveFilter: OrrenSessionArchiveFilter,
  sessionSearch: string,
  setSessions: React.Dispatch<React.SetStateAction<OrrenSession[]>>,
  setPersistentAgents: React.Dispatch<React.SetStateAction<OrrenPersistentAgentSummary[]>>,
  setLoadingSessionsState: React.Dispatch<
    React.SetStateAction<{ authIdentityKey: string; epoch: number; reqSeq: number; loading: boolean }>
  >,
  setLoadingStepsState: React.Dispatch<
    React.SetStateAction<{ authIdentityKey: string; sessionId: string | null; loading: boolean }>
  >
) {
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
  } = params;

  const refreshSessions = useCallback(async () => {
    if (designPreview || isNativeClientInvalidated(client)) return;
    const epoch = sessionEpochRef.current;
    const capturedIdentity = authIdentityKeyRef.current;
    const reqSeq = ++sessionsListSeqRef.current;
    const isStale = () =>
      sessionsListSeqRef.current !== reqSeq ||
      sessionEpochRef.current !== epoch ||
      authIdentityKeyRef.current !== capturedIdentity ||
      isNativeClientInvalidated(client);
    setLoadingSessionsState({
      authIdentityKey: capturedIdentity,
      epoch,
      reqSeq,
      loading: true,
    });
    try {
      const list = await client.listSessions({
        agentId: selectedAgentId ?? undefined,
        search: sessionSearch.trim() || undefined,
        archiveFilter,
      });
      if (isStale()) return;
      setSessions(list);
    } catch (err) {
      if (!isStale() && !isAbortError(err)) {
        reportErrorRef.current(err);
      }
    } finally {
      if (!isStale()) {
        setLoadingSessionsState((prev) =>
          prev.authIdentityKey === capturedIdentity &&
          prev.epoch === epoch &&
          prev.reqSeq === reqSeq
            ? { ...prev, loading: false }
            : prev
        );
      }
    }
  }, [
    archiveFilter,
    authIdentityKeyRef,
    client,
    designPreview,
    reportErrorRef,
    selectedAgentId,
    sessionEpochRef,
    sessionSearch,
    sessionsListSeqRef,
    setLoadingSessionsState,
    setSessions,
  ]);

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
      if (designPreview || isNativeClientInvalidated(client)) return;
      const epoch = sessionEpochRef.current;
      const capturedIdentity = authIdentityKeyRef.current;
      const isStale = () =>
        sessionEpochRef.current !== epoch ||
        authIdentityKeyRef.current !== capturedIdentity ||
        isNativeClientInvalidated(client);
      setLoadingStepsState({
        authIdentityKey: capturedIdentity,
        sessionId,
        loading: true,
      });
      try {
        const data = await client.getSession(sessionId);
        if (isStale()) return;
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
        if (isStale() || isAbortError(err)) return;
        reportErrorRef.current(err);
      } finally {
        if (!isStale()) {
          setLoadingStepsState((prev) =>
            prev.authIdentityKey === capturedIdentity &&
            prev.sessionId === sessionId
              ? { ...prev, loading: false }
              : prev
          );
        }
      }
    },
    [
      authIdentityKeyRef,
      client,
      designPreview,
      onSessionChangeRef,
      reportErrorRef,
      sessionEpochRef,
      setLoadingStepsState,
      setPendingApprovals,
      setPendingQuestions,
      setQueue,
      setSelectedAgentId,
      setSessions,
      setSteps,
    ]
  );

  const refreshPersistentAgents = useCallback(async () => {
    if (designPreview || isNativeClientInvalidated(client)) return;
    const epoch = sessionEpochRef.current;
    const capturedIdentity = authIdentityKeyRef.current;
    const isStale = () =>
      sessionEpochRef.current !== epoch ||
      authIdentityKeyRef.current !== capturedIdentity ||
      isNativeClientInvalidated(client);
    try {
      const list = await client.listPersistentAgents();
      if (isStale()) return;
      setPersistentAgents(list);
    } catch (err) {
      if (!isStale() && !isAbortError(err)) {
        reportErrorRef.current(err);
      }
    }
  }, [authIdentityKeyRef, client, designPreview, reportErrorRef, sessionEpochRef, setPersistentAgents]);

  return { refreshSessions, loadSessionDetail, refreshPersistentAgents };
}

export function useNativeSessions(params: UseNativeSessionsParams) {
  const {
    authIdentityKey,
    activeSessionId,
    sessionEpochRef,
    reportError,
    onSessionChange,
  } = params;

  const [sessions, setSessions] = useState<OrrenSession[]>([]);
  const [archiveFilterState, setArchiveFilterState] = useState<{
    authIdentityKey: string;
    value: OrrenSessionArchiveFilter;
  }>(() => ({ authIdentityKey, value: "active" }));
  const [searchState, setSearchState] = useState<{
    authIdentityKey: string;
    value: string;
  }>(() => ({ authIdentityKey, value: "" }));
  const [loadingSessionsState, setLoadingSessionsState] = useState<{
    authIdentityKey: string;
    epoch: number;
    reqSeq: number;
    loading: boolean;
  }>(() => ({
    authIdentityKey,
    epoch: sessionEpochRef.current,
    reqSeq: 0,
    loading: false,
  }));
  const [loadingStepsState, setLoadingStepsState] = useState<{
    authIdentityKey: string;
    sessionId: string | null;
    loading: boolean;
  }>(() => ({
    authIdentityKey,
    sessionId: activeSessionId,
    loading: false,
  }));
  const [persistentAgents, setPersistentAgents] = useState<
    OrrenPersistentAgentSummary[]
  >([]);

  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const committedIdentityRef = useRef(authIdentityKey);
  const sessionsListSeqRef = useRef(0);
  const reportErrorRef = useRef(reportError);
  reportErrorRef.current = reportError;
  const onSessionChangeRef = useRef(onSessionChange);
  onSessionChangeRef.current = onSessionChange;

  const effectiveSelectedAgentId =
    committedIdentityRef.current === authIdentityKey
      ? params.selectedAgentId
      : (params.defaultAgentId ?? null);
  const scopedParams: UseNativeSessionsParams =
    effectiveSelectedAgentId === params.selectedAgentId
      ? params
      : { ...params, selectedAgentId: effectiveSelectedAgentId };

  const archiveFilter: OrrenSessionArchiveFilter =
    archiveFilterState.authIdentityKey === authIdentityKey
      ? archiveFilterState.value
      : "active";
  const sessionSearch =
    searchState.authIdentityKey === authIdentityKey ? searchState.value : "";

  const setArchiveFilter = useCallback<
    React.Dispatch<React.SetStateAction<OrrenSessionArchiveFilter>>
  >((next) => {
    setArchiveFilterState((prev) => {
      const currentIdentity = authIdentityKeyRef.current;
      const currentVal =
        prev.authIdentityKey === currentIdentity ? prev.value : "active";
      const resolved = typeof next === "function" ? next(currentVal) : next;
      return { authIdentityKey: currentIdentity, value: resolved };
    });
  }, []);

  const setSessionSearch = useCallback<React.Dispatch<React.SetStateAction<string>>>(
    (next) => {
      setSearchState((prev) => {
        const currentIdentity = authIdentityKeyRef.current;
        const currentVal = prev.authIdentityKey === currentIdentity ? prev.value : "";
        const resolved = typeof next === "function" ? next(currentVal) : next;
        return { authIdentityKey: currentIdentity, value: resolved };
      });
    },
    []
  );

  const resetLoadingFlags = useCallback(() => {
    setLoadingSessionsState({
      authIdentityKey: authIdentityKeyRef.current,
      epoch: sessionEpochRef.current,
      reqSeq: sessionsListSeqRef.current,
      loading: false,
    });
    setLoadingStepsState({
      authIdentityKey: authIdentityKeyRef.current,
      sessionId: null,
      loading: false,
    });
  }, [sessionEpochRef]);

  useNativeIdentityReset(
    scopedParams,
    committedIdentityRef,
    sessionsListSeqRef,
    setSessions,
    setPersistentAgents,
    setSessionSearch,
    setArchiveFilter,
    resetLoadingFlags
  );

  const isLoadingSessions =
    loadingSessionsState.loading &&
    loadingSessionsState.authIdentityKey === authIdentityKey &&
    loadingSessionsState.epoch === sessionEpochRef.current &&
    loadingSessionsState.reqSeq === sessionsListSeqRef.current;
  const isLoadingSteps =
    loadingStepsState.loading &&
    loadingStepsState.authIdentityKey === authIdentityKey &&
    loadingStepsState.sessionId === activeSessionId;

  const { refreshSessions, loadSessionDetail, refreshPersistentAgents } =
    useNativeSessionQueries(
      scopedParams,
      authIdentityKeyRef,
      sessionsListSeqRef,
      reportErrorRef,
      onSessionChangeRef,
      archiveFilter,
      sessionSearch,
      setSessions,
      setPersistentAgents,
      setLoadingSessionsState,
      setLoadingStepsState
    );

  const lifecycle = useSessionLifecycleActions(
    scopedParams,
    authIdentityKeyRef,
    setSessions,
    resetLoadingFlags,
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
