import { useCallback, useRef } from "react";
import type { CreateSessionOverrides, OrrenRestClient } from "../../client/orren-client";
import type {
  OrrenSession,
  OrrenSessionArchiveFilter,
  OrrenUploadedFile,
} from "../../types";
import { EMPTY_MESSAGE_QUEUE } from "../provider-types";
import type { UseSessionsLifecycleParams } from "./use-sessions-lifecycle";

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

export interface SessionActionState {
  sessionArchiveFilter: OrrenSessionArchiveFilter;
  archivedSessionsExpanded: boolean;
  setPreviewAllSessions: React.Dispatch<React.SetStateAction<OrrenSession[]>>;
  setArchivedSessions: React.Dispatch<React.SetStateAction<OrrenSession[]>>;
  setSessionSearch: React.Dispatch<React.SetStateAction<string>>;
  setSessionArchiveFilter: React.Dispatch<React.SetStateAction<OrrenSessionArchiveFilter>>;
  setArchivingSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  setSwitchingAgent: React.Dispatch<React.SetStateAction<boolean>>;
}

async function cleanupAbandonedDraftUploads(
  capturedClient: OrrenRestClient,
  sessionId: string,
  uploaded: OrrenUploadedFile[],
  submitting: boolean
): Promise<void> {
  if (isClientInvalidated(capturedClient)) return;
  const unused =
    !submitting ||
    (await capturedClient
      .getSession(sessionId)
      .then(({ steps, session }) => !steps.length && session.status === "idle")
      .catch(() => false));
  if (unused && !isClientInvalidated(capturedClient)) {
    await Promise.allSettled(
      uploaded.map((f) => capturedClient.deleteFile(sessionId, f._id))
    );
  }
}

function captureSessionActionGuard(
  paramsRef: React.MutableRefObject<UseSessionsLifecycleParams>
) {
  const p = paramsRef.current;
  const capturedClient = p.clientRef.current;
  const capturedEpoch = p.sessionEpoch.current;
  const capturedIdentity = p.authIdentityKey;
  return {
    client: capturedClient,
    isStale: () =>
      paramsRef.current.sessionEpoch.current !== capturedEpoch ||
      paramsRef.current.authIdentityKey !== capturedIdentity ||
      isClientInvalidated(capturedClient),
  };
}

function buildPreviewSession(
  overrides: CreateSessionOverrides | undefined,
  targetAgentId: string | undefined,
  targetAgentName: string | undefined
): OrrenSession {
  const now = Date.now();
  return {
    _id: `sample_new_${now}`,
    title: overrides?.title || "New conversation",
    status: "idle",
    agentId: targetAgentId || "sample_agent_rev",
    agentName: targetAgentName || "Assistant",
    environmentSlug: "production",
    totalInputTokens: 0,
    totalOutputTokens: 0,
    totalTokens: 0,
    stepCount: 0,
    createdAt: now,
    updatedAt: now,
  };
}

function useSessionCreateAndDraft(
  paramsRef: React.MutableRefObject<UseSessionsLifecycleParams>,
  stateRef: React.MutableRefObject<SessionActionState>,
  loadSessionSteps: (
    sessionId: string,
    attachIfRunning?: boolean,
    keepInitialSteps?: boolean
  ) => Promise<void>,
  refreshSessions: () => Promise<void>
) {
  const createNewSession = useCallback(
    async (overrides?: CreateSessionOverrides): Promise<OrrenSession | null> => {
      const p = paramsRef.current;
      if (p.readOnly) return null;
      p.resetStreamingState();
      p.setError(null);
      p.setPendingAttachments([]);
      p.setSessionFiles([]);
      const targetAgentId = overrides?.agentId ?? p.effectiveSelectedAgentId ?? undefined;
      const targetAgentInfo = p.agents.find((a) => a._id === targetAgentId);

      if (p.mode === "preview") {
        const created = buildPreviewSession(overrides, targetAgentId, targetAgentInfo?.name);
        stateRef.current.setPreviewAllSessions((prev) => [created, ...prev]);
        stateRef.current.setSessionArchiveFilter("active");
        p.setSessions((prev) => [created, ...prev]);
        p.setPreviewStepsMap((prev) => ({ ...prev, [created._id]: [] }));
        p.setActiveSessionId(created._id);
        p.setActiveSessionDoc(created);
        p.setSteps([]);
        p.setMessageQueue(EMPTY_MESSAGE_QUEUE);
        p.onSessionChange?.(created._id);
        return created;
      }

      const capturedClient = p.clientRef.current;
      if (!capturedClient || !p.hasLiveCredentials) {
        p.setError(
          "Connect an auth token, getClientToken(), proxyUrl, or publicEmbedId first."
        );
        return null;
      }
      if (isClientInvalidated(capturedClient)) return null;
      const epoch = p.sessionEpoch.current;
      const capturedIdentity = p.authIdentityKey;
      const isStale = () =>
        paramsRef.current.sessionEpoch.current !== epoch ||
        paramsRef.current.authIdentityKey !== capturedIdentity ||
        isClientInvalidated(capturedClient);
      try {
        const { session } = await capturedClient.createSession({
          ...overrides,
          ...(overrides?.context === undefined &&
          p.sessionContextRef.current !== undefined &&
          p.sessionContextRef.current !== null
            ? { context: p.sessionContextRef.current }
            : {}),
          agentId: targetAgentId,
        });
        if (isStale()) return null;
        if (stateRef.current.sessionArchiveFilter === "archived") {
          stateRef.current.setSessionArchiveFilter("active");
        } else {
          p.setSessions((prev) => [
            session,
            ...prev.filter((s) => s._id !== session._id),
          ]);
        }
        p.setActiveSessionId(session._id);
        p.setActiveSessionDoc(session);
        if (session.agentId) p.setSelectedAgentId(session.agentId);
        p.setSteps([]);
        p.setActiveAgentVersion(null);
        p.onSessionChange?.(session._id);
        return session;
      } catch (err) {
        if (!isStale() && !isAbortError(err)) {
          p.setError(err instanceof Error ? err.message : "Failed to create session.");
        }
        return null;
      }
    },
    [paramsRef, stateRef]
  );

  const beginDraft = useCallback(() => {
    const p = paramsRef.current;
    if (p.readOnly || p.persistentMode) return;
    p.resetStreamingState();
    stateRef.current.setSwitchingAgent(false);
    stateRef.current.setArchivingSessionId(null);
    p.setActiveSessionId(null);
    p.setActiveSessionDoc(null);
    p.setActiveAgentVersion(null);
    p.setSessionFeedbackList([]);
    p.setSteps([]);
    p.setPendingAttachments([]);
    p.setSessionFiles([]);
    p.setMessageQueue(EMPTY_MESSAGE_QUEUE);
    stateRef.current.setSessionSearch("");
    stateRef.current.setSessionArchiveFilter("active");
    p.setError(null);
    p.onSessionChange?.(null);
  }, [paramsRef, stateRef]);

  const sendFirstMessage = useCallback(
    async (text: string, files: File[], overrides?: CreateSessionOverrides) => {
      const p = paramsRef.current;
      const content = text.trim();
      if (p.readOnly || p.persistentMode || p.activeSessionId || (!content && !files.length)) {
        return;
      }
      if (files.length && !p.config.behavior.allowFileUploads) return;
      const target = { ...overrides, agentId: p.effectiveSelectedAgentId ?? undefined };
      if (p.mode === "preview") {
        const session = await createNewSession({
          ...target,
          title: content.slice(0, 60) || files[0]?.name,
        });
        if (session) {
          p.runPreviewSimulation(
            content || files.map((file) => file.name).join(", "),
            session._id
          );
        }
        return;
      }
      const capturedClient = p.clientRef.current;
      if (!capturedClient || !p.hasLiveCredentials) {
        p.setError("Connect a gateway to send a message.");
        return;
      }
      if (isClientInvalidated(capturedClient)) return;
      const epoch = p.sessionEpoch.current;
      const capturedIdentity = p.authIdentityKey;
      const isStale = () =>
        paramsRef.current.sessionEpoch.current !== epoch ||
        paramsRef.current.authIdentityKey !== capturedIdentity ||
        isClientInvalidated(capturedClient);
      const uploaded: OrrenUploadedFile[] = [];
      let id: string | undefined;
      let submitting = false;
      p.setError(null);
      try {
        const { session } = await capturedClient.createSession({
          ...target,
          ...(p.sessionContextRef.current !== undefined &&
          p.sessionContextRef.current !== null
            ? { context: p.sessionContextRef.current }
            : {}),
        });
        if (isStale()) return;
        id = session._id;
        for (const file of files) {
          if (isStale()) throw new Error("Draft closed");
          uploaded.push(await capturedClient.uploadFile(id, file));
        }
        if (isStale()) throw new Error("Draft closed");
        submitting = true;
        const turnCtxs = await p.resolveOutgoingContexts();
        if (isStale()) return;
        const result = await capturedClient.sendMessageAsync(
          id,
          content,
          uploaded.map((file) => file._id),
          turnCtxs
        );
        if (isStale()) return;
        stateRef.current.setSessionSearch("");
        stateRef.current.setSessionArchiveFilter("active");
        p.setActiveSessionDoc(session);
        p.setActiveSessionId(id);
        p.setSessionFiles(uploaded);
        p.setMessageQueue(EMPTY_MESSAGE_QUEUE);
        p.setSteps([]);
        p.onSessionChange?.(id);
        await loadSessionSteps(id, !result.runId);
        if (isStale()) return;
        if (result.runId) void p.attachToRunStream(id, result.runId);
        void refreshSessions();
      } catch (err) {
        if (id && uploaded.length) {
          await cleanupAbandonedDraftUploads(capturedClient, id, uploaded, submitting);
        }
        if (!isStale() && !isAbortError(err)) {
          p.setError(
            err instanceof Error ? err.message : "Could not start the conversation."
          );
        }
      }
    },
    [createNewSession, loadSessionSteps, paramsRef, refreshSessions, stateRef]
  );

  return { createNewSession, beginDraft, sendFirstMessage };
}

function useSessionArchiveActions(
  paramsRef: React.MutableRefObject<UseSessionsLifecycleParams>,
  stateRef: React.MutableRefObject<SessionActionState>
) {
  const archiveSession = useCallback(
    async (sessionId: string): Promise<OrrenSession | null> => {
      const p = paramsRef.current;
      const st = stateRef.current;
      if (p.readOnly || !sessionId) return null;
      const guard = captureSessionActionGuard(paramsRef);
      if (p.mode !== "preview") {
        if (!guard.client || !p.hasLiveCredentials || isClientInvalidated(guard.client)) {
          return null;
        }
      }
      p.setError(null);
      st.setArchivingSessionId(sessionId);
      try {
        let updated: OrrenSession | null = null;
        if (p.mode === "preview") {
          const archivedAt = Date.now();
          st.setPreviewAllSessions((prev) =>
            prev.map((s) => {
              if (s._id !== sessionId) return s;
              updated = { ...s, archivedAt: s.archivedAt ?? archivedAt };
              return updated;
            })
          );
        } else {
          updated = (await guard.client!.archiveSession(sessionId)).session;
          if (guard.isStale()) return null;
        }
        const curP = paramsRef.current;
        const curSt = stateRef.current;
        if (updated) {
          if (curP.activeSessionId === sessionId) curP.setActiveSessionDoc(updated);
          curP.setSessions((prev) =>
            curSt.sessionArchiveFilter === "active"
              ? prev.filter((s) => s._id !== sessionId)
              : prev.map((s) => (s._id === sessionId ? updated! : s))
          );
          if (curSt.archivedSessionsExpanded) {
            curSt.setArchivedSessions((prev) => [
              updated!,
              ...prev.filter((s) => s._id !== sessionId),
            ]);
          }
        } else if (curSt.sessionArchiveFilter === "active") {
          curP.setSessions((prev) => prev.filter((s) => s._id !== sessionId));
        }
        return updated;
      } catch (err) {
        if (!guard.isStale() && !isAbortError(err)) {
          paramsRef.current.setError(
            err instanceof Error ? err.message : "Failed to archive session."
          );
        }
        return null;
      } finally {
        if (!guard.isStale()) stateRef.current.setArchivingSessionId(null);
      }
    },
    [paramsRef, stateRef]
  );

  const unarchiveSession = useCallback(
    async (sessionId: string): Promise<OrrenSession | null> => {
      const p = paramsRef.current;
      const st = stateRef.current;
      if (p.readOnly || !sessionId) return null;
      const guard = captureSessionActionGuard(paramsRef);
      if (p.mode !== "preview") {
        if (!guard.client || !p.hasLiveCredentials || isClientInvalidated(guard.client)) {
          return null;
        }
      }
      p.setError(null);
      st.setArchivingSessionId(sessionId);
      try {
        let updated: OrrenSession | null = null;
        if (p.mode === "preview") {
          st.setPreviewAllSessions((prev) =>
            prev.map((s) => {
              if (s._id !== sessionId) return s;
              updated = { ...s, archivedAt: null };
              return updated;
            })
          );
        } else {
          updated = (await guard.client!.unarchiveSession(sessionId)).session;
          if (guard.isStale()) return null;
        }
        const curP = paramsRef.current;
        const curSt = stateRef.current;
        curSt.setArchivedSessions((prev) => prev.filter((s) => s._id !== sessionId));
        if (updated) {
          if (curP.activeSessionId === sessionId) curP.setActiveSessionDoc(updated);
          curP.setSessions((prev) => {
            if (curSt.sessionArchiveFilter === "archived") {
              return prev.filter((s) => s._id !== sessionId);
            }
            return prev.some((s) => s._id === sessionId)
              ? prev.map((s) => (s._id === sessionId ? updated! : s))
              : [updated!, ...prev];
          });
        } else if (curSt.sessionArchiveFilter === "archived") {
          curP.setSessions((prev) => prev.filter((s) => s._id !== sessionId));
        }
        return updated;
      } catch (err) {
        if (!guard.isStale() && !isAbortError(err)) {
          paramsRef.current.setError(
            err instanceof Error ? err.message : "Failed to unarchive session."
          );
        }
        return null;
      } finally {
        if (!guard.isStale()) stateRef.current.setArchivingSessionId(null);
      }
    },
    [paramsRef, stateRef]
  );

  return { archiveSession, unarchiveSession };
}

export function useSessionActions(
  paramsRef: React.MutableRefObject<UseSessionsLifecycleParams>,
  state: SessionActionState,
  loadSessionSteps: (
    sessionId: string,
    attachIfRunning?: boolean,
    keepInitialSteps?: boolean
  ) => Promise<void>,
  refreshSessions: () => Promise<void>
) {
  const stateRef = useRef(state);
  stateRef.current = state;

  const selectSession = useCallback(
    async (sessionId: string) => {
      const p = paramsRef.current;
      p.resetStreamingState();
      stateRef.current.setSwitchingAgent(false);
      stateRef.current.setArchivingSessionId(null);
      p.setError(null);
      p.setPendingAttachments([]);
      p.setActiveSessionId(sessionId);
      p.onSessionChange?.(sessionId);
      await loadSessionSteps(sessionId);
    },
    [loadSessionSteps, paramsRef]
  );

  const selectAgent = useCallback(
    async (
      targetAgentId: string,
      target?: {
        environmentId?: string;
        environment?: string;
        branchId?: string;
        versionId?: string;
        targetMode?: "latest";
      }
    ) => {
      const p = paramsRef.current;
      if (p.readOnly || !targetAgentId) return;
      p.setError(null);
      if (!p.activeSessionId) {
        p.setSelectedAgentId(targetAgentId);
        p.onAgentChange?.(targetAgentId);
        return;
      }
      if (p.isRunning) {
        p.setError(
          "Wait for the current response to finish or stop it before switching."
        );
        return;
      }
      const targetInfo = p.agents.find((a) => a._id === targetAgentId);
      if (p.mode === "preview") {
        p.setSelectedAgentId(targetAgentId);
        p.onAgentChange?.(targetAgentId);
        p.setSessions((prev) =>
          prev.map((s) =>
            s._id === p.activeSessionId
              ? { ...s, agentId: targetAgentId, agentName: targetInfo?.name ?? s.agentName }
              : s
          )
        );
        return;
      }
      const guard = captureSessionActionGuard(paramsRef);
      if (!guard.client || !p.hasLiveCredentials || isClientInvalidated(guard.client)) {
        return;
      }
      const targetSessionId = p.activeSessionId;
      stateRef.current.setSwitchingAgent(true);
      try {
        const res = await guard.client.switchSessionAgent(targetSessionId, {
          agentId: targetAgentId,
          ...target,
        });
        if (guard.isStale()) return;
        p.setSelectedAgentId(targetAgentId);
        p.onAgentChange?.(targetAgentId);
        if (res.session) {
          p.setActiveSessionDoc(res.session);
          p.setSessions((prev) =>
            prev.map((s) => (s._id === res.session!._id ? res.session! : s))
          );
        }
        await loadSessionSteps(targetSessionId, false);
      } catch (err) {
        if (!guard.isStale() && !isAbortError(err)) {
          p.setError(
            err instanceof Error
              ? err.message
              : target
                ? "Failed to switch session target."
                : "Failed to switch active agent."
          );
        }
      } finally {
        if (!guard.isStale()) {
          stateRef.current.setSwitchingAgent(false);
        }
      }
    },
    [loadSessionSteps, paramsRef]
  );

  const archiveActions = useSessionArchiveActions(paramsRef, stateRef);
  const createDraft = useSessionCreateAndDraft(
    paramsRef,
    stateRef,
    loadSessionSteps,
    refreshSessions
  );

  return {
    selectSession,
    selectAgent,
    ...archiveActions,
    ...createDraft,
  };
}
