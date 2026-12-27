import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { deriveAuthIdentityKey } from "@westinlet/orren-core";
import type { OrrenRestClient } from "../../client/orren-client";
import {
  ORREN_SAMPLE_QUEUED_MESSAGES,
  ORREN_SAMPLE_SESSIONS,
  ORREN_SAMPLE_STEPS_BY_SESSION,
  ORREN_SAMPLE_TASK_PLAN,
  type OrrenAgentInfo,
  type OrrenCustomContext,
  type OrrenEmbedConfig,
  type OrrenFeedbackRecord,
  type OrrenMessageQueueState,
  type OrrenSession,
  type OrrenSessionArchiveFilter,
  type OrrenStep,
  type OrrenToolApprovalRecord,
  type OrrenUploadedFile,
  type OrrenUserQuestionRecord,
} from "../../types";
import { EMPTY_MESSAGE_QUEUE, SESSIONS_PAGE_SIZE } from "../provider-types";
import { shouldFetchGatewaySessionList } from "../../lib/session-lifecycle-guards";
import { useSessionActions } from "./use-session-actions";

export interface UseSessionsLifecycleParams {
  mode: "live" | "preview";
  readOnly: boolean;
  persistentMode: boolean;
  config: OrrenEmbedConfig;
  hasLiveCredentials: boolean;
  environment?: string;
  environmentId?: string;
  branchId?: string;
  versionId?: string;
  publicEmbedId?: string;
  authToken?: string;
  userId?: string;
  proxyUrl?: string;
  gatewayUrl?: string;
  organizationId?: string;
  authIdentityKey?: string;
  initialSessionId?: string;
  liveSessions?: OrrenSession[];
  liveSessionsHasMore: boolean;
  liveSessionsLoadingMore: boolean;
  onLoadMoreLiveSessions?: () => void;
  seed?: { transcript: { session: OrrenSession; steps: OrrenStep[] }; organizationId?: string };
  agents: OrrenAgentInfo[];
  effectiveSelectedAgentId: string | null;
  activeSessionId: string | null;
  isRunning: boolean;
  previewStepsMap: Record<string, OrrenStep[]>;
  clientRef: React.MutableRefObject<OrrenRestClient | null>;
  sessionEpoch: React.MutableRefObject<number>;
  sessionContextRef: React.MutableRefObject<OrrenCustomContext | null | undefined>;
  previewQueueMapRef: React.MutableRefObject<Record<string, OrrenMessageQueueState>>;
  loadSessionStepsRef: React.MutableRefObject<
    ((sessionId: string, attachIfRunning?: boolean, keepInitialSteps?: boolean) => Promise<void>) | null
  >;
  refreshSessionsRef: React.MutableRefObject<(() => Promise<void>) | null>;
  setSelectedAgentId: React.Dispatch<React.SetStateAction<string | null>>;
  setActiveSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  setActiveSessionDoc: React.Dispatch<React.SetStateAction<OrrenSession | null>>;
  setActiveAgentVersion: React.Dispatch<
    React.SetStateAction<{ _id: string; versionNumber: number; model: string } | null>
  >;
  setSessions: React.Dispatch<React.SetStateAction<OrrenSession[]>>;
  setSteps: React.Dispatch<React.SetStateAction<OrrenStep[]>>;
  setPreviewStepsMap: React.Dispatch<React.SetStateAction<Record<string, OrrenStep[]>>>;
  setStepsLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setPendingApprovals: React.Dispatch<React.SetStateAction<OrrenToolApprovalRecord[]>>;
  setPendingQuestions: React.Dispatch<React.SetStateAction<OrrenUserQuestionRecord[]>>;
  setSessionFeedbackList: React.Dispatch<React.SetStateAction<OrrenFeedbackRecord[]>>;
  setPendingAttachments: React.Dispatch<React.SetStateAction<OrrenUploadedFile[]>>;
  setSessionFiles: React.Dispatch<React.SetStateAction<OrrenUploadedFile[]>>;
  setPreviewQueueMap: React.Dispatch<
    React.SetStateAction<Record<string, OrrenMessageQueueState>>
  >;
  setMessageQueue: React.Dispatch<React.SetStateAction<OrrenMessageQueueState>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  gatewaySessions: OrrenSession[];
  resetStreamingState: () => void;
  attachToRunStream: (sessionId: string, runId: string) => Promise<void>;
  refreshSessionFilesFor: (sessionId: string) => Promise<void>;
  resolveOutgoingContexts: () => Promise<{
    clientContext?: OrrenCustomContext;
    turnContext?: OrrenCustomContext;
  }>;
  runPreviewSimulation: (promptText?: string, newSessionId?: string) => void;
  onSessionChange?: (sessionId: string | null) => void;
  onAgentChange?: (agentId: string) => void;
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

function isAuthInvalidated(
  authIdentityKeyRef: React.MutableRefObject<string>,
  expectedIdentity: string,
  capturedClient?: OrrenRestClient | null
): boolean {
  return (
    authIdentityKeyRef.current !== expectedIdentity ||
    isClientInvalidated(capturedClient)
  );
}

function mergeUniqueSessions(
  existing: OrrenSession[],
  incoming: OrrenSession[]
): OrrenSession[] {
  if (incoming.length === 0) return existing;
  const byId = new Map<string, OrrenSession>();
  const order: string[] = [];
  for (const s of existing) {
    if (!byId.has(s._id)) order.push(s._id);
    byId.set(s._id, s);
  }
  for (const s of incoming) {
    if (!byId.has(s._id)) order.push(s._id);
    byId.set(s._id, s);
  }
  return order.map((id) => byId.get(id)!);
}

function useSessionSyncEffects(
  params: UseSessionsLifecycleParams,
  paramsRef: React.MutableRefObject<UseSessionsLifecycleParams>,
  sessionSearch: string,
  archivedSessionsExpanded: boolean,
  activeListSeqRef: React.MutableRefObject<number>,
  archivedListSeqRef: React.MutableRefObject<number>,
  setters: {
    setSessionsLoading: React.Dispatch<React.SetStateAction<boolean>>;
    setSessionsLoadingMore: React.Dispatch<React.SetStateAction<boolean>>;
    setSessionsNextCursor: React.Dispatch<React.SetStateAction<string | null>>;
    setGatewaySessionsHasMore: React.Dispatch<React.SetStateAction<boolean>>;
    setPreviewActiveLimit: React.Dispatch<React.SetStateAction<number>>;
    setArchivedSessions: React.Dispatch<React.SetStateAction<OrrenSession[]>>;
    setArchivedSessionsExpanded: React.Dispatch<React.SetStateAction<boolean>>;
    setArchivedSessionsLoading: React.Dispatch<React.SetStateAction<boolean>>;
    setArchivedSessionsLoadingMore: React.Dispatch<React.SetStateAction<boolean>>;
    setArchivedNextCursor: React.Dispatch<React.SetStateAction<string | null>>;
    setArchivedSessionsHasMore: React.Dispatch<React.SetStateAction<boolean>>;
    setPreviewArchivedLimit: React.Dispatch<React.SetStateAction<number>>;
    setPreviewAllSessions: React.Dispatch<React.SetStateAction<OrrenSession[]>>;
    setSessionArchiveFilter: React.Dispatch<React.SetStateAction<OrrenSessionArchiveFilter>>;
    setArchivingSessionId: React.Dispatch<React.SetStateAction<string | null>>;
    setSwitchingAgent: React.Dispatch<React.SetStateAction<boolean>>;
  },
  authIdentityKey: string,
  refreshSessions: () => Promise<void>,
  loadSessionSteps: (
    sessionId: string,
    attachIfRunning?: boolean,
    keepInitialSteps?: boolean
  ) => Promise<void>,
  loadArchivedSessions: (opts?: { append?: boolean }) => Promise<void>
) {
  useEffect(() => {
    const p = paramsRef.current;
    activeListSeqRef.current += 1;
    archivedListSeqRef.current += 1;
    p.resetStreamingState();
    p.setError(null);
    p.setActiveAgentVersion(null);
    p.setSessionFeedbackList([]);
    p.setPendingAttachments([]);
    p.setSessionFiles([]);
    setters.setArchivingSessionId(null);
    setters.setSwitchingAgent(false);
    setters.setSessionsLoading(false);
    setters.setSessionsLoadingMore(false);
    setters.setSessionsNextCursor(null);
    setters.setGatewaySessionsHasMore(false);
    setters.setPreviewActiveLimit(SESSIONS_PAGE_SIZE);
    setters.setArchivedSessions([]);
    setters.setArchivedSessionsExpanded(false);
    setters.setArchivedSessionsLoading(false);
    setters.setArchivedSessionsLoadingMore(false);
    setters.setArchivedNextCursor(null);
    setters.setArchivedSessionsHasMore(false);
    setters.setPreviewArchivedLimit(SESSIONS_PAGE_SIZE);
    if (p.mode === "preview") {
      setters.setPreviewAllSessions([...ORREN_SAMPLE_SESSIONS]);
      setters.setSessionArchiveFilter("active");
      p.setSessions(ORREN_SAMPLE_SESSIONS.slice(0, SESSIONS_PAGE_SIZE));
      setters.setGatewaySessionsHasMore(ORREN_SAMPLE_SESSIONS.length > SESSIONS_PAGE_SIZE);
      const firstSession =
        p.config.layout.centeredStart && !p.persistentMode
          ? null
          : ORREN_SAMPLE_SESSIONS[0] ?? null;
      const firstId = firstSession?._id ?? null;
      p.setActiveSessionId(firstId);
      p.setActiveSessionDoc(
        firstSession
          ? {
              ...firstSession,
              taskPlan:
                firstSession._id === "sample_session_1" ? ORREN_SAMPLE_TASK_PLAN : null,
            }
          : null
      );
      p.setSteps(firstId ? ORREN_SAMPLE_STEPS_BY_SESSION[firstId] ?? [] : []);
      const initialPreviewQueue: OrrenMessageQueueState = {
        paused: false,
        pauseReason: null,
        items: ORREN_SAMPLE_QUEUED_MESSAGES.map((item) => ({ ...item })),
      };
      p.setPreviewQueueMap({ sample_session_1: initialPreviewQueue });
      p.setMessageQueue(
        firstId === "sample_session_1" ? initialPreviewQueue : EMPTY_MESSAGE_QUEUE
      );
      return;
    }
    p.setSessions([]);
    p.setActiveSessionId(p.initialSessionId ?? null);
    p.setMessageQueue(EMPTY_MESSAGE_QUEUE);
    const initial =
      p.seed &&
      p.seed.organizationId === p.organizationId &&
      p.seed.transcript?.session._id === p.initialSessionId
        ? p.seed.transcript
        : undefined;
    p.setActiveSessionDoc(initial?.session ?? null);
    p.setSteps(initial?.steps ?? []);
    if (p.hasLiveCredentials) {
      void refreshSessions();
      if (p.initialSessionId) {
        void loadSessionSteps(p.initialSessionId, true, Boolean(initial));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    params.mode,
    params.hasLiveCredentials,
    params.environment,
    params.environmentId,
    params.branchId,
    params.versionId,
    params.publicEmbedId,
    authIdentityKey,
    params.proxyUrl,
    params.organizationId,
  ]);

  useEffect(() => {
    const p = paramsRef.current;
    if (
      p.mode !== "live" ||
      !params.initialSessionId ||
      params.initialSessionId === p.activeSessionId
    ) {
      return;
    }
    p.resetStreamingState();
    p.setActiveSessionId(params.initialSessionId);
    if (p.hasLiveCredentials) void loadSessionSteps(params.initialSessionId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.initialSessionId]);

  const archivedExpandedRef = useRef(archivedSessionsExpanded);
  archivedExpandedRef.current = archivedSessionsExpanded;
  const loadArchivedRef = useRef(loadArchivedSessions);
  loadArchivedRef.current = loadArchivedSessions;

  useEffect(() => {
    const t = setTimeout(() => {
      void refreshSessions();
      if (archivedExpandedRef.current) {
        void loadArchivedRef.current({ append: false });
      } else {
        archivedListSeqRef.current += 1;
        setters.setArchivedSessions([]);
        setters.setArchivedNextCursor(null);
        setters.setArchivedSessionsHasMore(false);
      }
    }, 220);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionSearch, refreshSessions]);
}

function useArchivedSessionsList(
  paramsRef: React.MutableRefObject<UseSessionsLifecycleParams>,
  authIdentityKeyRef: React.MutableRefObject<string>,
  archivedListSeqRef: React.MutableRefObject<number>,
  previewAllSessions: OrrenSession[],
  sessionSearch: string
) {
  const [archivedSessions, setArchivedSessions] = useState<OrrenSession[]>([]);
  const [archivedSessionsExpanded, setArchivedSessionsExpanded] = useState(false);
  const [archivedSessionsLoading, setArchivedSessionsLoading] = useState(false);
  const [archivedSessionsLoadingMore, setArchivedSessionsLoadingMore] = useState(false);
  const [archivedNextCursor, setArchivedNextCursor] = useState<string | null>(null);
  const [archivedSessionsHasMore, setArchivedSessionsHasMore] = useState(false);
  const [previewArchivedLimit, setPreviewArchivedLimit] = useState(SESSIONS_PAGE_SIZE);

  const loadArchivedSessions = useCallback(
    async (opts?: { append?: boolean }) => {
      const p = paramsRef.current;
      const append = Boolean(opts?.append);
      if (p.mode === "preview") {
        const q = sessionSearch.trim().toLowerCase();
        const filtered = previewAllSessions.filter(
          (s) => Boolean(s.archivedAt) && (!q || (s.title || "").toLowerCase().includes(q))
        );
        const nextLimit = append
          ? previewArchivedLimit + SESSIONS_PAGE_SIZE
          : SESSIONS_PAGE_SIZE;
        setPreviewArchivedLimit(nextLimit);
        setArchivedSessions(filtered.slice(0, nextLimit));
        setArchivedNextCursor(null);
        setArchivedSessionsHasMore(filtered.length > nextLimit);
        return;
      }
      const client = p.clientRef.current;
      if (
        !client ||
        isClientInvalidated(client) ||
        !shouldFetchGatewaySessionList({
          persistentMode: p.persistentMode,
          hasClient: true,
          hasLiveCredentials: p.hasLiveCredentials,
        })
      ) {
        return;
      }
      if (append && (!archivedNextCursor || archivedSessionsLoadingMore)) return;
      const epoch = p.sessionEpoch.current;
      const expectedIdentity = authIdentityKeyRef.current;
      const reqSeq = ++archivedListSeqRef.current;
      const isStale = () =>
        archivedListSeqRef.current !== reqSeq ||
        p.sessionEpoch.current !== epoch ||
        isAuthInvalidated(authIdentityKeyRef, expectedIdentity, client);
      if (append) {
        setArchivedSessionsLoadingMore(true);
      } else {
        setArchivedSessionsLoading(true);
      }
      try {
        const res = await client.listSessions({
          q: sessionSearch.trim() || undefined,
          archived: "true",
          limit: SESSIONS_PAGE_SIZE,
          cursor: append ? archivedNextCursor : null,
        });
        if (isStale()) return;
        const incoming = res.sessions ?? [];
        setArchivedSessions((prev) =>
          append ? mergeUniqueSessions(prev, incoming) : incoming
        );
        setArchivedNextCursor(res.nextCursor ?? null);
        setArchivedSessionsHasMore(!res.isDone && Boolean(res.nextCursor));
      } catch (err) {
        if (!isStale() && !isAbortError(err)) {
          p.setError(
            err instanceof Error ? err.message : "Failed to load archived sessions."
          );
        }
      } finally {
        if (!isStale()) {
          if (append) setArchivedSessionsLoadingMore(false);
          else setArchivedSessionsLoading(false);
        }
      }
    },
    [
      archivedListSeqRef,
      archivedNextCursor,
      archivedSessionsLoadingMore,
      authIdentityKeyRef,
      paramsRef,
      previewAllSessions,
      previewArchivedLimit,
      sessionSearch,
    ]
  );

  const showArchivedSessions = useCallback(async () => {
    setArchivedSessionsExpanded(true);
    await loadArchivedSessions({ append: false });
  }, [loadArchivedSessions]);

  const hideArchivedSessions = useCallback(() => {
    archivedListSeqRef.current += 1;
    setArchivedSessionsExpanded(false);
  }, [archivedListSeqRef]);
  const loadMoreArchivedSessions = useCallback(
    async () => loadArchivedSessions({ append: true }),
    [loadArchivedSessions]
  );

  return {
    archivedSessions,
    setArchivedSessions,
    archivedSessionsExpanded,
    setArchivedSessionsExpanded,
    archivedSessionsLoading,
    setArchivedSessionsLoading,
    archivedSessionsLoadingMore,
    setArchivedSessionsLoadingMore,
    archivedSessionsHasMore,
    setArchivedNextCursor,
    setArchivedSessionsHasMore,
    setPreviewArchivedLimit,
    loadArchivedSessions,
    showArchivedSessions,
    hideArchivedSessions,
    loadMoreArchivedSessions,
  };
}

function useLoadSessionSteps(
  params: UseSessionsLifecycleParams,
  paramsRef: React.MutableRefObject<UseSessionsLifecycleParams>,
  authIdentityKeyRef: React.MutableRefObject<string>,
  previewAllSessions: OrrenSession[],
  sessionArchiveFilter: OrrenSessionArchiveFilter
) {
  const loadSessionSteps = useCallback(
    async (sessionId: string, attachIfRunning = true, keepInitialSteps = false) => {
      const p = paramsRef.current;
      if (p.mode === "preview") {
        p.setSteps(p.previewStepsMap[sessionId] ?? []);
        const found = previewAllSessions.find((s) => s._id === sessionId) ?? null;
        p.setActiveSessionDoc(
          found
            ? {
                ...found,
                taskPlan:
                  found._id === "sample_session_1" ? ORREN_SAMPLE_TASK_PLAN : null,
              }
            : null
        );
        p.setMessageQueue(p.previewQueueMapRef.current[sessionId] ?? EMPTY_MESSAGE_QUEUE);
        if (found?.agentId) p.setSelectedAgentId(found.agentId);
        return;
      }
      const capturedClient = p.clientRef.current;
      if (
        !capturedClient ||
        !p.hasLiveCredentials ||
        isClientInvalidated(capturedClient)
      ) {
        return;
      }
      const expectedIdentity = authIdentityKeyRef.current;
      const initialEpoch = p.sessionEpoch.current;
      const isStale = () =>
        paramsRef.current.sessionEpoch.current !== initialEpoch ||
        isAuthInvalidated(authIdentityKeyRef, expectedIdentity, capturedClient);
      if (attachIfRunning && !keepInitialSteps) {
        p.setStepsLoading(true);
        p.setSteps([]);
        p.setMessageQueue(EMPTY_MESSAGE_QUEUE);
      }
      try {
        const res = await capturedClient.getSession(sessionId);
        if (isStale()) return;
        p.setSteps(res.steps ?? []);
        p.setActiveAgentVersion(res.agentVersion ?? null);
        p.setActiveSessionDoc(res.session ?? null);
        p.setPendingApprovals(res.pendingApprovals ?? []);
        p.setPendingQuestions(res.pendingQuestions ?? []);
        p.setSessionFeedbackList(res.feedback ?? []);
        p.setMessageQueue(res.queue ?? EMPTY_MESSAGE_QUEUE);
        if (res.session?.agentId) p.setSelectedAgentId(res.session.agentId);
        const isArchived = Boolean(res.session?.archivedAt);
        const matchesFilter =
          sessionArchiveFilter === "all" ||
          (sessionArchiveFilter === "archived" ? isArchived : !isArchived);
        p.setSessions((prev) => {
          if (prev.some((s) => s._id === res.session._id)) {
            return matchesFilter
              ? prev.map((s) => (s._id === res.session._id ? res.session : s))
              : prev.filter((s) => s._id !== res.session._id);
          }
          return matchesFilter ? [res.session, ...prev] : prev;
        });
        void p.refreshSessionFilesFor(sessionId);

        if (
          attachIfRunning &&
          (res.session?.status === "running" ||
            res.session?.status === "waiting_for_approval" ||
            res.session?.status === "waiting_for_input")
        ) {
          const runsRes = await capturedClient.listRuns(sessionId).catch(() => null);
          if (isStale()) return;
          const runningRun = runsRes?.runs?.find(
            (r) =>
              r.status === "running" ||
              r.status === "waiting_for_approval" ||
              r.status === "waiting_for_input"
          );
          if (runningRun) void p.attachToRunStream(sessionId, runningRun._id);
        }
      } catch (err) {
        if (!isStale() && !isAbortError(err)) {
          p.setError(err instanceof Error ? err.message : "Failed to load session.");
        }
      } finally {
        if (attachIfRunning && !isStale()) {
          p.setStepsLoading(false);
        }
      }
    },
    [authIdentityKeyRef, paramsRef, previewAllSessions, sessionArchiveFilter]
  );

  useEffect(() => {
    params.loadSessionStepsRef.current = loadSessionSteps;
  }, [loadSessionSteps, params.loadSessionStepsRef]);

  return loadSessionSteps;
}

function toArchivedQueryParam(
  filter: OrrenSessionArchiveFilter
): "true" | "all" | "false" {
  return filter === "archived" ? "true" : filter === "all" ? "all" : "false";
}

function filterPreviewSessions(
  all: OrrenSession[],
  filter: OrrenSessionArchiveFilter,
  search: string
): OrrenSession[] {
  const q = search.trim().toLowerCase();
  return all.filter((s) => {
    const isArchived = Boolean(s.archivedAt);
    if (filter === "active" && isArchived) return false;
    if (filter === "archived" && !isArchived) return false;
    return !q || (s.title || "").toLowerCase().includes(q);
  });
}

function useActiveSessionsPagination(
  paramsRef: React.MutableRefObject<UseSessionsLifecycleParams>,
  authIdentityKeyRef: React.MutableRefObject<string>,
  activeListSeqRef: React.MutableRefObject<number>,
  refreshSessionsRef: UseSessionsLifecycleParams["refreshSessionsRef"],
  hasHostList: boolean,
  previewAllSessions: OrrenSession[],
  sessionArchiveFilter: OrrenSessionArchiveFilter,
  sessionSearch: string,
  state: {
    sessionsLoadingMore: boolean;
    sessionsNextCursor: string | null;
    previewActiveLimit: number;
    setSessionsLoading: React.Dispatch<React.SetStateAction<boolean>>;
    setSessionsLoadingMore: React.Dispatch<React.SetStateAction<boolean>>;
    setSessionsNextCursor: React.Dispatch<React.SetStateAction<string | null>>;
    setGatewaySessionsHasMore: React.Dispatch<React.SetStateAction<boolean>>;
    setPreviewActiveLimit: React.Dispatch<React.SetStateAction<number>>;
  }
) {
  const {
    sessionsLoadingMore,
    sessionsNextCursor,
    previewActiveLimit,
    setSessionsLoading,
    setSessionsLoadingMore,
    setSessionsNextCursor,
    setGatewaySessionsHasMore,
    setPreviewActiveLimit,
  } = state;

  const refreshSessions = useCallback(async () => {
    const p = paramsRef.current;
    if (p.mode === "preview") {
      const filtered = filterPreviewSessions(previewAllSessions, sessionArchiveFilter, sessionSearch);
      p.setSessions(filtered.slice(0, previewActiveLimit));
      setSessionsNextCursor(null);
      setGatewaySessionsHasMore(filtered.length > previewActiveLimit);
      return;
    }
    const client = p.clientRef.current;
    if (
      !client ||
      isClientInvalidated(client) ||
      !shouldFetchGatewaySessionList({
        persistentMode: p.persistentMode,
        hasHostList,
        hasClient: true,
        hasLiveCredentials: p.hasLiveCredentials,
      })
    ) {
      return;
    }
    const epoch = p.sessionEpoch.current;
    const expectedIdentity = authIdentityKeyRef.current;
    const reqSeq = ++activeListSeqRef.current;
    const isStale = () =>
      activeListSeqRef.current !== reqSeq ||
      p.sessionEpoch.current !== epoch ||
      isAuthInvalidated(authIdentityKeyRef, expectedIdentity, client);
    setSessionsLoading(true);
    try {
      const res = await client.listSessions({
        q: sessionSearch.trim() || undefined,
        archived: toArchivedQueryParam(sessionArchiveFilter),
        limit: SESSIONS_PAGE_SIZE,
      });
      if (isStale()) return;
      p.setSessions(res.sessions ?? []);
      setSessionsNextCursor(res.nextCursor ?? null);
      setGatewaySessionsHasMore(!res.isDone && Boolean(res.nextCursor));
    } catch (err) {
      if (!isStale() && !isAbortError(err)) {
        p.setError(err instanceof Error ? err.message : "Failed to load sessions.");
      }
    } finally {
      if (!isStale()) setSessionsLoading(false);
    }
  }, [
    activeListSeqRef,
    authIdentityKeyRef,
    hasHostList,
    paramsRef,
    previewActiveLimit,
    previewAllSessions,
    sessionArchiveFilter,
    sessionSearch,
    setGatewaySessionsHasMore,
    setSessionsLoading,
    setSessionsNextCursor,
  ]);

  useEffect(() => {
    refreshSessionsRef.current = refreshSessions;
  }, [refreshSessionsRef, refreshSessions]);

  const loadMoreSessions = useCallback(async () => {
    const p = paramsRef.current;
    if (hasHostList) { p.onLoadMoreLiveSessions?.(); return; }
    if (p.mode === "preview") { setPreviewActiveLimit((prev) => prev + SESSIONS_PAGE_SIZE); return; }
    const client = p.clientRef.current;
    if (
      !client ||
      isClientInvalidated(client) ||
      !sessionsNextCursor ||
      sessionsLoadingMore ||
      !shouldFetchGatewaySessionList({
        persistentMode: p.persistentMode, hasClient: true, hasLiveCredentials: p.hasLiveCredentials,
      })
    ) return;
    const epoch = p.sessionEpoch.current;
    const expectedIdentity = authIdentityKeyRef.current;
    const reqSeq = ++activeListSeqRef.current;
    const isStale = () =>
      activeListSeqRef.current !== reqSeq ||
      p.sessionEpoch.current !== epoch ||
      isAuthInvalidated(authIdentityKeyRef, expectedIdentity, client);
    setSessionsLoadingMore(true);
    try {
      const res = await client.listSessions({
        q: sessionSearch.trim() || undefined,
        archived: toArchivedQueryParam(sessionArchiveFilter),
        limit: SESSIONS_PAGE_SIZE,
        cursor: sessionsNextCursor,
      });
      if (isStale()) return;
      p.setSessions((prev) => mergeUniqueSessions(prev, res.sessions ?? []));
      setSessionsNextCursor(res.nextCursor ?? null);
      setGatewaySessionsHasMore(!res.isDone && Boolean(res.nextCursor));
    } catch (err) {
      if (!isStale() && !isAbortError(err)) {
        p.setError(err instanceof Error ? err.message : "Failed to load more sessions.");
      }
    } finally {
      if (!isStale()) {
        setSessionsLoadingMore(false);
      }
    }
  }, [
    activeListSeqRef,
    authIdentityKeyRef,
    hasHostList,
    paramsRef,
    sessionArchiveFilter,
    sessionSearch,
    sessionsLoadingMore,
    sessionsNextCursor,
    setGatewaySessionsHasMore,
    setPreviewActiveLimit,
    setSessionsLoadingMore,
    setSessionsNextCursor,
  ]);

  return { refreshSessions, loadMoreSessions };
}

export function useSessionsLifecycle(params: UseSessionsLifecycleParams) {
  const paramsRef = useRef(params);
  paramsRef.current = params;

  const computedAuthIdentityKey = useMemo(
    () =>
      deriveAuthIdentityKey({
        authToken: params.authToken,
        userId: params.userId,
        organizationId: params.organizationId,
        publicEmbedId: params.publicEmbedId,
        proxyUrl: params.proxyUrl,
        gatewayUrl: params.gatewayUrl,
      }),
    [
      params.authToken,
      params.userId,
      params.organizationId,
      params.publicEmbedId,
      params.proxyUrl,
      params.gatewayUrl,
    ]
  );
  const authIdentityKey = params.authIdentityKey ?? computedAuthIdentityKey;
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const activeListSeqRef = useRef(0);
  const archivedListSeqRef = useRef(0);

  const [previewAllSessions, setPreviewAllSessions] = useState<OrrenSession[]>(() => [
    ...ORREN_SAMPLE_SESSIONS,
  ]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsLoadingMore, setSessionsLoadingMore] = useState(false);
  const [sessionsNextCursor, setSessionsNextCursor] = useState<string | null>(null);
  const [gatewaySessionsHasMore, setGatewaySessionsHasMore] = useState(false);
  const [previewActiveLimit, setPreviewActiveLimit] = useState(SESSIONS_PAGE_SIZE);
  const [sessionSearch, setSessionSearch] = useState("");
  const [sessionArchiveFilter, setSessionArchiveFilter] =
    useState<OrrenSessionArchiveFilter>("active");
  const [archivingSessionId, setArchivingSessionId] = useState<string | null>(null);
  const [switchingAgent, setSwitchingAgent] = useState(false);

  useEffect(() => {
    setSwitchingAgent(false);
    setArchivingSessionId(null);
  }, [authIdentityKey, params.activeSessionId]);

  const hasHostList =
    params.mode === "live" &&
    sessionArchiveFilter === "active" &&
    !sessionSearch.trim() &&
    params.liveSessions !== undefined;
  const { refreshSessions, loadMoreSessions } = useActiveSessionsPagination(
    paramsRef,
    authIdentityKeyRef,
    activeListSeqRef,
    params.refreshSessionsRef,
    hasHostList,
    previewAllSessions,
    sessionArchiveFilter,
    sessionSearch,
    {
      sessionsLoadingMore,
      sessionsNextCursor,
      previewActiveLimit,
      setSessionsLoading,
      setSessionsLoadingMore,
      setSessionsNextCursor,
      setGatewaySessionsHasMore,
      setPreviewActiveLimit,
    }
  );
  const sessions =
    hasHostList && params.liveSessions ? params.liveSessions : params.gatewaySessions;
  const sessionsHasMore = hasHostList
    ? Boolean(params.liveSessionsHasMore)
    : gatewaySessionsHasMore;
  const effectiveSessionsLoadingMore = hasHostList
    ? Boolean(params.liveSessionsLoadingMore)
    : sessionsLoadingMore;

  const loadSessionSteps = useLoadSessionSteps(
    params,
    paramsRef,
    authIdentityKeyRef,
    previewAllSessions,
    sessionArchiveFilter
  );

  const archived = useArchivedSessionsList(
    paramsRef,
    authIdentityKeyRef,
    archivedListSeqRef,
    previewAllSessions,
    sessionSearch
  );

  useSessionSyncEffects(
    params,
    paramsRef,
    sessionSearch,
    archived.archivedSessionsExpanded,
    activeListSeqRef,
    archivedListSeqRef,
    {
      setSessionsLoading,
      setSessionsLoadingMore,
      setSessionsNextCursor,
      setGatewaySessionsHasMore,
      setPreviewActiveLimit,
      setArchivedSessions: archived.setArchivedSessions,
      setArchivedSessionsExpanded: archived.setArchivedSessionsExpanded,
      setArchivedSessionsLoading: archived.setArchivedSessionsLoading,
      setArchivedSessionsLoadingMore: archived.setArchivedSessionsLoadingMore,
      setArchivedNextCursor: archived.setArchivedNextCursor,
      setArchivedSessionsHasMore: archived.setArchivedSessionsHasMore,
      setPreviewArchivedLimit: archived.setPreviewArchivedLimit,
      setPreviewAllSessions,
      setSessionArchiveFilter,
      setArchivingSessionId,
      setSwitchingAgent,
    },
    authIdentityKey,
    refreshSessions,
    loadSessionSteps,
    archived.loadArchivedSessions
  );

  const refreshActiveSession = useCallback(async () => {
    const sid = paramsRef.current.activeSessionId;
    if (!sid) return;
    await loadSessionSteps(sid, false);
    void refreshSessions();
  }, [loadSessionSteps, refreshSessions]);

  const actions = useSessionActions(
    paramsRef,
    {
      sessionArchiveFilter,
      archivedSessionsExpanded: archived.archivedSessionsExpanded,
      setPreviewAllSessions,
      setArchivedSessions: archived.setArchivedSessions,
      setSessionSearch,
      setSessionArchiveFilter,
      setArchivingSessionId,
      setSwitchingAgent,
    },
    loadSessionSteps,
    refreshSessions
  );

  return {
    sessions,
    hasHostList,
    sessionsLoading,
    sessionsHasMore,
    effectiveSessionsLoadingMore,
    archivedSessions: archived.archivedSessions,
    archivedSessionsExpanded: archived.archivedSessionsExpanded,
    archivedSessionsLoading: archived.archivedSessionsLoading,
    archivedSessionsLoadingMore: archived.archivedSessionsLoadingMore,
    archivedSessionsHasMore: archived.archivedSessionsHasMore,
    showArchivedSessions: archived.showArchivedSessions,
    hideArchivedSessions: archived.hideArchivedSessions,
    loadMoreArchivedSessions: archived.loadMoreArchivedSessions,
    sessionSearch,
    setSessionSearch,
    sessionArchiveFilter,
    setSessionArchiveFilter,
    archivingSessionId,
    switchingAgent,
    loadSessionSteps,
    refreshSessions,
    loadMoreSessions,
    refreshActiveSession,
    ...actions,
  };
}
