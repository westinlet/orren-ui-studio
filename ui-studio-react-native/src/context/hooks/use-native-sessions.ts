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
  const { client, activeSessionId, sessionEpochRef, reportError } = params;

  const archiveSession = useCallback(
    async (sessionId: string) => {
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
      loadSessionDetail,
      refreshSessions,
      reportError,
      sessionEpochRef,
    ]
  );

  const unarchiveSession = useCallback(
    async (sessionId: string) => {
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
    const capturedClient = client;
    const capturedIdentity = authIdentityKeyRef.current;
    const epoch = ++sessionEpochRef.current;
    const isStale = () =>
      sessionEpochRef.current !== epoch ||
      authIdentityKeyRef.current !== capturedIdentity ||
      isNativeClientInvalidated(capturedClient);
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

  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const reportErrorRef = useRef(reportError);
  reportErrorRef.current = reportError;
  const onSessionChangeRef = useRef(onSessionChange);
  onSessionChangeRef.current = onSessionChange;

  useNativeIdentityReset(params, setSessions, setPersistentAgents);

  const refreshSessions = useCallback(async () => {
    if (designPreview || isNativeClientInvalidated(client)) return;
    const epoch = sessionEpochRef.current;
    const capturedIdentity = authIdentityKeyRef.current;
    const isStale = () =>
      sessionEpochRef.current !== epoch ||
      authIdentityKeyRef.current !== capturedIdentity ||
      isNativeClientInvalidated(client);
    setIsLoadingSessions(true);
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
      if (designPreview || isNativeClientInvalidated(client)) return;
      const epoch = sessionEpochRef.current;
      const capturedIdentity = authIdentityKeyRef.current;
      const isStale = () =>
        sessionEpochRef.current !== epoch ||
        authIdentityKeyRef.current !== capturedIdentity ||
        isNativeClientInvalidated(client);
      setIsLoadingSteps(true);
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
  }, [client, designPreview, sessionEpochRef]);

  const lifecycle = useSessionLifecycleActions(
    params,
    authIdentityKeyRef,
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
