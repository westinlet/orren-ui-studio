import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { deriveAuthIdentityKey } from "@westinlet/orren-core";
import { OrrenApiError, type OrrenRestClient } from "../../client/orren-client";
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
  seed?: {
    transcript: { session: OrrenSession; steps: OrrenStep[] };
    organizationId?: string;
    authIdentityKey?: string;
  };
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
    ((
      sessionId: string,
      attachIfRunning?: boolean,
      keepInitialSteps?: boolean,
      forceCheckActiveRun?: boolean
    ) => Promise<void>) | null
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

function isSessionAccessOrNotFoundError(err: unknown): boolean {
  if (err instanceof OrrenApiError) {
    return err.status === 401 || err.status === 403 || err.status === 404;
  }
  if (err && typeof err === "object" && "status" in err) {
    const status = (err as { status?: unknown }).status;
    return status === 401 || status === 403 || status === 404;
  }
  return false;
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

interface ListLoadingState {
  authIdentityKey: string;
  epoch: number;
  reqSeq: number;
  mode: "idle" | "initial" | "more";
}

function makeIdleLoadingState(
  authIdentityKey: string,
  epoch: number,
  reqSeq: number
): ListLoadingState {
  return { authIdentityKey, epoch, reqSeq, mode: "idle" };
}

function isListLoadingMode(
  state: ListLoadingState,
  authIdentityKey: string,
  epoch: number,
  reqSeq: number,
  mode: "initial" | "more"
): boolean {
  return (
    state.mode === mode &&
    state.authIdentityKey === authIdentityKey &&
    state.epoch === epoch &&
    state.reqSeq === reqSeq
  );
}

function isListLoadingActive(
  state: ListLoadingState,
  authIdentityKey: string,
  epoch: number,
  reqSeq: number
): boolean {
  return (
    isListLoadingMode(state, authIdentityKey, epoch, reqSeq, "initial") ||
    isListLoadingMode(state, authIdentityKey, epoch, reqSeq, "more")
  );
}

function clearListLoadingIfMatch(
  ref: React.MutableRefObject<ListLoadingState>,
  setState: React.Dispatch<React.SetStateAction<ListLoadingState>>,
  expectedIdentity: string,
  epoch: number,
  reqSeq: number
): void {
  const idle = makeIdleLoadingState(expectedIdentity, epoch, reqSeq);
  if (
    ref.current.authIdentityKey === expectedIdentity &&
    ref.current.epoch === epoch &&
    ref.current.reqSeq === reqSeq
  ) {
    ref.current = idle;
  }
  setState((prev) =>
    prev.authIdentityKey === expectedIdentity &&
    prev.epoch === epoch &&
    prev.reqSeq === reqSeq
      ? idle
      : prev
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
  sessionArchiveFilter: OrrenSessionArchiveFilter,
  archivedSessionsExpanded: boolean,
  activeListSeqRef: React.MutableRefObject<number>,
  archivedListSeqRef: React.MutableRefObject<number>,
  setters: {
    resetActiveLoading: () => void;
    setSessionsNextCursor: React.Dispatch<React.SetStateAction<string | null>>;
    setGatewaySessionsHasMore: React.Dispatch<React.SetStateAction<boolean>>;
    setPreviewActiveLimit: React.Dispatch<React.SetStateAction<number>>;
    setArchivedSessions: React.Dispatch<React.SetStateAction<OrrenSession[]>>;
    setArchivedSessionsExpanded: React.Dispatch<React.SetStateAction<boolean>>;
    resetArchivedLoading: () => void;
    setArchivedNextCursor: React.Dispatch<React.SetStateAction<string | null>>;
    setArchivedSessionsHasMore: React.Dispatch<React.SetStateAction<boolean>>;
    setPreviewArchivedLimit: React.Dispatch<React.SetStateAction<number>>;
    setPreviewAllSessions: React.Dispatch<React.SetStateAction<OrrenSession[]>>;
    setSessionSearch: React.Dispatch<React.SetStateAction<string>>;
    setSessionArchiveFilter: React.Dispatch<React.SetStateAction<OrrenSessionArchiveFilter>>;
    setArchivingSessionId: React.Dispatch<React.SetStateAction<string | null>>;
    setSwitchingAgent: React.Dispatch<React.SetStateAction<boolean>>;
  },
  authIdentityKey: string,
  refreshSessions: (overrides?: {
    q?: string;
    archiveFilter?: OrrenSessionArchiveFilter;
  }) => Promise<void>,
  loadSessionSteps: (
    sessionId: string,
    attachIfRunning?: boolean,
    keepInitialSteps?: boolean
  ) => Promise<void>,
  loadArchivedSessions: (opts?: { append?: boolean }) => Promise<void>
) {
  const prevSearchFilterRef = useRef({
    search: sessionSearch,
    filter: sessionArchiveFilter,
  });

  useEffect(() => {
    const p = paramsRef.current;
    activeListSeqRef.current += 1;
    archivedListSeqRef.current += 1;
    prevSearchFilterRef.current = { search: "", filter: "active" };
    p.resetStreamingState();
    p.setError(null);
    p.setActiveAgentVersion(null);
    p.setSessionFeedbackList([]);
    p.setPendingAttachments([]);
    p.setSessionFiles([]);
    setters.setSessionSearch("");
    setters.setSessionArchiveFilter("active");
    setters.setArchivingSessionId(null);
    setters.setSwitchingAgent(false);
    setters.resetActiveLoading();
    setters.setSessionsNextCursor(null);
    setters.setGatewaySessionsHasMore(false);
    setters.setPreviewActiveLimit(SESSIONS_PAGE_SIZE);
    setters.setArchivedSessions([]);
    setters.setArchivedSessionsExpanded(false);
    setters.resetArchivedLoading();
    setters.setArchivedNextCursor(null);
    setters.setArchivedSessionsHasMore(false);
    setters.setPreviewArchivedLimit(SESSIONS_PAGE_SIZE);
    if (p.mode === "preview") {
      setters.setPreviewAllSessions([...ORREN_SAMPLE_SESSIONS]);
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
      p.seed.authIdentityKey === authIdentityKey &&
      p.seed.transcript?.session._id === p.initialSessionId
        ? p.seed.transcript
        : undefined;
    p.setActiveSessionDoc(initial?.session ?? null);
    p.setSteps(initial?.steps ?? []);
    if (p.hasLiveCredentials) {
      void refreshSessions({ q: "", archiveFilter: "active" });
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

  useEffect(() => {
    const prev = prevSearchFilterRef.current;
    const searchChanged = prev.search !== sessionSearch;
    const filterChanged = prev.filter !== sessionArchiveFilter;
    prevSearchFilterRef.current = {
      search: sessionSearch,
      filter: sessionArchiveFilter,
    };
    if (searchChanged || filterChanged) {
      activeListSeqRef.current += 1;
      setters.resetActiveLoading();
      setters.setSessionsNextCursor(null);
      setters.setGatewaySessionsHasMore(false);
    }
    if (searchChanged) {
      archivedListSeqRef.current += 1;
      setters.resetArchivedLoading();
      setters.setArchivedNextCursor(null);
      setters.setArchivedSessionsHasMore(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionSearch, sessionArchiveFilter]);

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
        setters.resetArchivedLoading();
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
  authIdentityKey: string,
  authIdentityKeyRef: React.MutableRefObject<string>,
  archivedListSeqRef: React.MutableRefObject<number>,
  previewAllSessions: OrrenSession[],
  sessionSearch: string
) {
  const [archivedSessions, setArchivedSessions] = useState<OrrenSession[]>([]);
  const [archivedSessionsExpanded, setArchivedSessionsExpanded] = useState(false);
  const [archivedLoadingState, setArchivedLoadingState] = useState<ListLoadingState>(
    () =>
      makeIdleLoadingState(
        authIdentityKey,
        paramsRef.current.sessionEpoch.current,
        archivedListSeqRef.current
      )
  );
  const archivedLoadingRef = useRef<ListLoadingState>(archivedLoadingState);
  archivedLoadingRef.current = archivedLoadingState;
  const [archivedNextCursor, setArchivedNextCursor] = useState<string | null>(null);
  const [archivedSessionsHasMore, setArchivedSessionsHasMore] = useState(false);
  const [previewArchivedLimit, setPreviewArchivedLimit] = useState(SESSIONS_PAGE_SIZE);

  const resetArchivedLoading = useCallback(() => {
    const idle = makeIdleLoadingState(
      authIdentityKeyRef.current,
      paramsRef.current.sessionEpoch.current,
      archivedListSeqRef.current
    );
    archivedLoadingRef.current = idle;
    setArchivedLoadingState(idle);
  }, [archivedListSeqRef, authIdentityKeyRef, paramsRef]);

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
      const epoch = p.sessionEpoch.current;
      const expectedIdentity = authIdentityKeyRef.current;
      const alreadyLoading = isListLoadingActive(
        archivedLoadingRef.current,
        expectedIdentity,
        epoch,
        archivedListSeqRef.current
      );
      if (append && (!archivedNextCursor || alreadyLoading)) return;
      const reqSeq = ++archivedListSeqRef.current;
      const isStale = () =>
        archivedListSeqRef.current !== reqSeq ||
        p.sessionEpoch.current !== epoch ||
        isAuthInvalidated(authIdentityKeyRef, expectedIdentity, client);
      const nextLoading: ListLoadingState = {
        authIdentityKey: expectedIdentity,
        epoch,
        reqSeq,
        mode: append ? "more" : "initial",
      };
      archivedLoadingRef.current = nextLoading;
      setArchivedLoadingState(nextLoading);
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
          clearListLoadingIfMatch(
            archivedLoadingRef,
            setArchivedLoadingState,
            expectedIdentity,
            epoch,
            reqSeq
          );
        }
      }
    },
    [
      archivedListSeqRef,
      archivedNextCursor,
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
    resetArchivedLoading();
    setArchivedSessionsExpanded(false);
  }, [archivedListSeqRef, resetArchivedLoading]);
  const loadMoreArchivedSessions = useCallback(
    async () => loadArchivedSessions({ append: true }),
    [loadArchivedSessions]
  );

  const currentEpoch = paramsRef.current.sessionEpoch.current;
  const archivedSessionsLoading = isListLoadingMode(
    archivedLoadingState,
    authIdentityKey,
    currentEpoch,
    archivedListSeqRef.current,
    "initial"
  );
  const archivedSessionsLoadingMore = isListLoadingMode(
    archivedLoadingState,
    authIdentityKey,
    currentEpoch,
    archivedListSeqRef.current,
    "more"
  );

  return {
    archivedSessions,
    setArchivedSessions,
    archivedSessionsExpanded,
    setArchivedSessionsExpanded,
    archivedSessionsLoading,
    archivedSessionsLoadingMore,
    resetArchivedLoading,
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
    async (
      sessionId: string,
      attachIfRunning = true,
      keepInitialSteps = false,
      forceCheckActiveRun = false
    ) => {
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
          (forceCheckActiveRun ||
            res.session?.status === "running" ||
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
          if (isSessionAccessOrNotFoundError(err)) {
            p.setSteps([]);
            p.setActiveSessionDoc(null);
            p.setActiveAgentVersion(null);
            p.setPendingApprovals([]);
            p.setPendingQuestions([]);
            p.setSessionFeedbackList([]);
            p.setMessageQueue(EMPTY_MESSAGE_QUEUE);
          }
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

function resolveEffectiveHostList(
  p: UseSessionsLifecycleParams,
  hasHostList: boolean,
  hasOverrides: boolean,
  archiveFilter: OrrenSessionArchiveFilter,
  search: string
): boolean {
  if (!hasOverrides) return hasHostList;
  return (
    p.mode === "live" &&
    archiveFilter === "active" &&
    !search.trim() &&
    p.liveSessions !== undefined
  );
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
    activeLoadingRef: React.MutableRefObject<ListLoadingState>;
    sessionsNextCursor: string | null;
    previewActiveLimit: number;
    setActiveLoadingState: React.Dispatch<React.SetStateAction<ListLoadingState>>;
    setSessionsNextCursor: React.Dispatch<React.SetStateAction<string | null>>;
    setGatewaySessionsHasMore: React.Dispatch<React.SetStateAction<boolean>>;
    setPreviewActiveLimit: React.Dispatch<React.SetStateAction<number>>;
  }
) {
  const {
    activeLoadingRef,
    sessionsNextCursor,
    previewActiveLimit,
    setActiveLoadingState,
    setSessionsNextCursor,
    setGatewaySessionsHasMore,
    setPreviewActiveLimit,
  } = state;

  const refreshSessions = useCallback(
    async (overrides?: { q?: string; archiveFilter?: OrrenSessionArchiveFilter }) => {
      const effectiveSearch = overrides?.q ?? sessionSearch;
      const effectiveArchiveFilter = overrides?.archiveFilter ?? sessionArchiveFilter;
      const p = paramsRef.current;
      if (p.mode === "preview") {
        const filtered = filterPreviewSessions(
          previewAllSessions,
          effectiveArchiveFilter,
          effectiveSearch
        );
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
          hasHostList: resolveEffectiveHostList(
            p,
            hasHostList,
            overrides !== undefined,
            effectiveArchiveFilter,
            effectiveSearch
          ),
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
      const nextLoading: ListLoadingState = { authIdentityKey: expectedIdentity, epoch, reqSeq, mode: "initial" };
      activeLoadingRef.current = nextLoading;
      setActiveLoadingState(nextLoading);
      try {
        const res = await client.listSessions({
          q: effectiveSearch.trim() || undefined,
          archived: toArchivedQueryParam(effectiveArchiveFilter),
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
        if (!isStale()) {
          clearListLoadingIfMatch(activeLoadingRef, setActiveLoadingState, expectedIdentity, epoch, reqSeq);
        }
      }
    },
    [
      activeListSeqRef, activeLoadingRef, authIdentityKeyRef, hasHostList, paramsRef,
      previewActiveLimit, previewAllSessions, sessionArchiveFilter, sessionSearch,
      setActiveLoadingState, setGatewaySessionsHasMore, setSessionsNextCursor,
    ]
  );

  useEffect(() => {
    refreshSessionsRef.current = refreshSessions;
  }, [refreshSessionsRef, refreshSessions]);

  const loadMoreSessions = useCallback(async () => {
    const p = paramsRef.current;
    if (hasHostList) { p.onLoadMoreLiveSessions?.(); return; }
    if (p.mode === "preview") { setPreviewActiveLimit((prev) => prev + SESSIONS_PAGE_SIZE); return; }
    const client = p.clientRef.current;
    const epoch = p.sessionEpoch.current;
    const expectedIdentity = authIdentityKeyRef.current;
    const alreadyLoading = isListLoadingActive(activeLoadingRef.current, expectedIdentity, epoch, activeListSeqRef.current);
    if (
      !client || isClientInvalidated(client) || !sessionsNextCursor || alreadyLoading ||
      !shouldFetchGatewaySessionList({ persistentMode: p.persistentMode, hasClient: true, hasLiveCredentials: p.hasLiveCredentials })
    ) return;
    const reqSeq = ++activeListSeqRef.current;
    const isStale = () =>
      activeListSeqRef.current !== reqSeq ||
      p.sessionEpoch.current !== epoch ||
      isAuthInvalidated(authIdentityKeyRef, expectedIdentity, client);
    const nextLoading: ListLoadingState = { authIdentityKey: expectedIdentity, epoch, reqSeq, mode: "more" };
    activeLoadingRef.current = nextLoading;
    setActiveLoadingState(nextLoading);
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
        clearListLoadingIfMatch(activeLoadingRef, setActiveLoadingState, expectedIdentity, epoch, reqSeq);
      }
    }
  }, [
    activeListSeqRef, activeLoadingRef, authIdentityKeyRef, hasHostList, paramsRef,
    sessionArchiveFilter, sessionSearch, sessionsNextCursor,
    setActiveLoadingState, setGatewaySessionsHasMore, setPreviewActiveLimit, setSessionsNextCursor,
  ]);

  return { refreshSessions, loadMoreSessions };
}

function useResolvedAuthIdentityKey(params: UseSessionsLifecycleParams): string {
  const computed = useMemo(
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
  return params.authIdentityKey ?? computed;
}

function useActiveLoadingSlots(
  authIdentityKey: string,
  authIdentityKeyRef: React.MutableRefObject<string>,
  paramsRef: React.MutableRefObject<UseSessionsLifecycleParams>,
  activeListSeqRef: React.MutableRefObject<number>
) {
  const [activeInitialState, setActiveInitialState] = useState<ListLoadingState>(() =>
    makeIdleLoadingState(
      authIdentityKey,
      paramsRef.current.sessionEpoch.current,
      activeListSeqRef.current
    )
  );
  const [activeMoreState, setActiveMoreState] = useState<ListLoadingState>(() =>
    makeIdleLoadingState(
      authIdentityKey,
      paramsRef.current.sessionEpoch.current,
      activeListSeqRef.current
    )
  );
  const activeLoadingRef = useRef<ListLoadingState>(
    activeMoreState.mode === "more" ? activeMoreState : activeInitialState
  );
  activeLoadingRef.current =
    activeMoreState.mode === "more" ? activeMoreState : activeInitialState;

  const setActiveLoadingState: React.Dispatch<React.SetStateAction<ListLoadingState>> =
    useCallback((next) => {
      const resolved =
        typeof next === "function" ? next(activeLoadingRef.current) : next;
      activeLoadingRef.current = resolved;
      setActiveInitialState(
        resolved.mode === "initial"
          ? resolved
          : makeIdleLoadingState(resolved.authIdentityKey, resolved.epoch, resolved.reqSeq)
      );
      setActiveMoreState(
        resolved.mode === "more"
          ? resolved
          : makeIdleLoadingState(resolved.authIdentityKey, resolved.epoch, resolved.reqSeq)
      );
    }, []);

  const resetActiveLoading = useCallback(() => {
    setActiveLoadingState(
      makeIdleLoadingState(
        authIdentityKeyRef.current,
        paramsRef.current.sessionEpoch.current,
        activeListSeqRef.current
      )
    );
  }, [activeListSeqRef, authIdentityKeyRef, paramsRef, setActiveLoadingState]);

  const currentEpoch = paramsRef.current.sessionEpoch.current;
  const sessionsLoading = isListLoadingMode(
    activeInitialState,
    authIdentityKey,
    currentEpoch,
    activeListSeqRef.current,
    "initial"
  );
  const sessionsLoadingMore = isListLoadingMode(
    activeMoreState,
    authIdentityKey,
    currentEpoch,
    activeListSeqRef.current,
    "more"
  );

  return {
    activeLoadingRef,
    setActiveLoadingState,
    resetActiveLoading,
    sessionsLoading,
    sessionsLoadingMore,
  };
}

function useIdentityScopedSessionFilters(
  authIdentityKey: string,
  authIdentityKeyRef: React.MutableRefObject<string>
) {
  const [searchState, setSearchState] = useState<{
    authIdentityKey: string;
    value: string;
  }>(() => ({ authIdentityKey, value: "" }));
  const [archiveFilterState, setArchiveFilterState] = useState<{
    authIdentityKey: string;
    value: OrrenSessionArchiveFilter;
  }>(() => ({ authIdentityKey, value: "active" }));

  const sessionSearch =
    searchState.authIdentityKey === authIdentityKey ? searchState.value : "";
  const sessionArchiveFilter: OrrenSessionArchiveFilter =
    archiveFilterState.authIdentityKey === authIdentityKey
      ? archiveFilterState.value
      : "active";

  const setSessionSearch = useCallback<React.Dispatch<React.SetStateAction<string>>>(
    (next) => {
      setSearchState((prev) => {
        const currentIdentity = authIdentityKeyRef.current;
        const currentVal = prev.authIdentityKey === currentIdentity ? prev.value : "";
        const resolved = typeof next === "function" ? next(currentVal) : next;
        return { authIdentityKey: currentIdentity, value: resolved };
      });
    },
    [authIdentityKeyRef]
  );

  const setSessionArchiveFilter = useCallback<
    React.Dispatch<React.SetStateAction<OrrenSessionArchiveFilter>>
  >(
    (next) => {
      setArchiveFilterState((prev) => {
        const currentIdentity = authIdentityKeyRef.current;
        const currentVal =
          prev.authIdentityKey === currentIdentity ? prev.value : "active";
        const resolved = typeof next === "function" ? next(currentVal) : next;
        return { authIdentityKey: currentIdentity, value: resolved };
      });
    },
    [authIdentityKeyRef]
  );

  return {
    sessionSearch,
    setSessionSearch,
    sessionArchiveFilter,
    setSessionArchiveFilter,
  };
}

export function useSessionsLifecycle(params: UseSessionsLifecycleParams) {
  const paramsRef = useRef(params);
  paramsRef.current = params;

  const authIdentityKey = useResolvedAuthIdentityKey(params);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const activeListSeqRef = useRef(0);
  const archivedListSeqRef = useRef(0);

  const [previewAllSessions, setPreviewAllSessions] = useState<OrrenSession[]>(() => [
    ...ORREN_SAMPLE_SESSIONS,
  ]);
  const {
    activeLoadingRef,
    setActiveLoadingState,
    resetActiveLoading,
    sessionsLoading,
    sessionsLoadingMore,
  } = useActiveLoadingSlots(
    authIdentityKey,
    authIdentityKeyRef,
    paramsRef,
    activeListSeqRef
  );
  const [sessionsNextCursor, setSessionsNextCursor] = useState<string | null>(null);
  const [gatewaySessionsHasMore, setGatewaySessionsHasMore] = useState(false);
  const [previewActiveLimit, setPreviewActiveLimit] = useState(SESSIONS_PAGE_SIZE);
  const {
    sessionSearch,
    setSessionSearch,
    sessionArchiveFilter,
    setSessionArchiveFilter,
  } = useIdentityScopedSessionFilters(authIdentityKey, authIdentityKeyRef);
  const [archivingSessionId, setArchivingSessionId] = useState<string | null>(null);
  const [switchingAgent, setSwitchingAgent] = useState(false);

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
      activeLoadingRef,
      sessionsNextCursor,
      previewActiveLimit,
      setActiveLoadingState,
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
    authIdentityKey,
    authIdentityKeyRef,
    archivedListSeqRef,
    previewAllSessions,
    sessionSearch
  );

  useEffect(() => {
    setSwitchingAgent(false);
    setArchivingSessionId(null);
    if (activeLoadingRef.current.epoch !== paramsRef.current.sessionEpoch.current) {
      resetActiveLoading();
    }
    archived.resetArchivedLoading();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authIdentityKey, params.activeSessionId]);

  useSessionSyncEffects(
    params,
    paramsRef,
    sessionSearch,
    sessionArchiveFilter,
    archived.archivedSessionsExpanded,
    activeListSeqRef,
    archivedListSeqRef,
    {
      resetActiveLoading,
      setSessionsNextCursor,
      setGatewaySessionsHasMore,
      setPreviewActiveLimit,
      setArchivedSessions: archived.setArchivedSessions,
      setArchivedSessionsExpanded: archived.setArchivedSessionsExpanded,
      resetArchivedLoading: archived.resetArchivedLoading,
      setArchivedNextCursor: archived.setArchivedNextCursor,
      setArchivedSessionsHasMore: archived.setArchivedSessionsHasMore,
      setPreviewArchivedLimit: archived.setPreviewArchivedLimit,
      setPreviewAllSessions,
      setSessionSearch,
      setSessionArchiveFilter,
      setArchivingSessionId,
      setSwitchingAgent,
    },
    authIdentityKey,
    refreshSessions,
    loadSessionSteps,
    archived.loadArchivedSessions
  );

  const refreshActiveSession = useCallback(
    async (options?: { attachIfRunning?: boolean }) => {
      const sid = paramsRef.current.activeSessionId;
      if (!sid) return;
      const attach = options?.attachIfRunning === true;
      await loadSessionSteps(sid, attach, true, attach);
      void refreshSessions();
    },
    [loadSessionSteps, refreshSessions]
  );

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
