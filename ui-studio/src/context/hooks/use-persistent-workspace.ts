import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { deriveAuthIdentityKey } from "@westinlet/orren-core";
import type { OrrenRestClient } from "../../client/orren-client";
import {
  ORREN_SAMPLE_PERSISTENT_PAYLOAD,
  type OrrenDisplayStreamTicket,
  type OrrenPersistentAgentThread,
  type OrrenPersistentListPayload,
  type OrrenSession,
  type OrrenUserComputerStatus,
} from "../../types";

export interface UsePersistentWorkspaceParams {
  mode: "live" | "preview";
  persistentMode: boolean;
  hasLiveCredentials: boolean;
  authToken?: string;
  userId?: string;
  publicEmbedId?: string;
  proxyUrl?: string;
  gatewayUrl?: string;
  organizationId?: string;
  authIdentityKey?: string;
  sessionEpoch?: React.MutableRefObject<number>;
  livePersistentPayload?: OrrenPersistentListPayload | null;
  persistentPayloadRef: React.MutableRefObject<OrrenPersistentListPayload | null>;
  clientRef: React.MutableRefObject<OrrenRestClient | null>;
  sessions: OrrenSession[];
  activeSessionId: string | null;
  effectiveSelectedAgentId: string | null;
  setSelectedAgentId: React.Dispatch<React.SetStateAction<string | null>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  selectSession: (sessionId: string) => Promise<void>;
  refreshActiveSession: () => Promise<void>;
  onSelectPersistentAgent?: (agentId: string, sessionId: string) => void;
}

const EMPTY_COMPUTER: OrrenUserComputerStatus = {
  provisioned: false,
  computerId: null,
  sandboxId: null,
  sandboxStatus: "none",
  pauseAt: null,
  lastActiveAt: null,
  provisionCount: 0,
  displays: [],
};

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

function useComputerControls(
  mode: "live" | "preview",
  hasLiveCredentials: boolean,
  clientRef: React.MutableRefObject<OrrenRestClient | null>,
  authIdentityKeyRef: React.MutableRefObject<string>,
  sessionEpoch: React.MutableRefObject<number> | undefined,
  livePersistentPayload: OrrenPersistentListPayload | null | undefined,
  effectiveSandboxStatus: OrrenUserComputerStatus["sandboxStatus"],
  setPreviewPersistentPayload: React.Dispatch<
    React.SetStateAction<OrrenPersistentListPayload>
  >,
  setError: React.Dispatch<React.SetStateAction<string | null>>,
  refreshPersistentAgents: () => Promise<void>
) {
  const [computerActionBusy, setComputerActionBusy] = useState(false);

  const runComputerAction = useCallback(
    async (
      action: (client: OrrenRestClient) => Promise<unknown>,
      fallbackError: string
    ) => {
      const capturedClient = clientRef.current;
      if (!capturedClient || !hasLiveCredentials || isClientInvalidated(capturedClient)) {
        return;
      }
      const capturedIdentity = authIdentityKeyRef.current;
      const capturedEpoch = sessionEpoch?.current;
      const isAuthStale = () =>
        authIdentityKeyRef.current !== capturedIdentity ||
        isClientInvalidated(capturedClient);
      const isStale = () =>
        isAuthStale() ||
        (sessionEpoch !== undefined && sessionEpoch.current !== capturedEpoch);
      setComputerActionBusy(true);
      setError(null);
      try {
        await action(capturedClient);
        if (isStale()) return;
        if (!livePersistentPayload) await refreshPersistentAgents();
      } catch (err) {
        if (!isStale() && !isAbortError(err)) {
          setError(err instanceof Error ? err.message : fallbackError);
        }
      } finally {
        if (!isAuthStale()) setComputerActionBusy(false);
      }
    },
    [
      authIdentityKeyRef,
      clientRef,
      hasLiveCredentials,
      livePersistentPayload,
      refreshPersistentAgents,
      sessionEpoch,
      setError,
    ]
  );

  const wakeComputer = useCallback(
    async (targetAgentId?: string) => {
      if (mode === "preview") {
        setPreviewPersistentPayload((prev) => ({
          ...prev,
          computer: {
            ...prev.computer,
            provisioned: true,
            sandboxStatus: "running",
            pauseAt: Date.now() + 10 * 60 * 1000,
          },
        }));
        return;
      }
      await runComputerAction(
        (client) => client.wakePersistentComputer(targetAgentId),
        "Failed to wake computer."
      );
    },
    [mode, runComputerAction, setPreviewPersistentPayload]
  );

  const pauseComputer = useCallback(async () => {
    if (mode === "preview") {
      setPreviewPersistentPayload((prev) => ({
        ...prev,
        computer: { ...prev.computer, sandboxStatus: "paused", pauseAt: null },
      }));
      return;
    }
    await runComputerAction(
      (client) => client.pausePersistentComputer(),
      "Failed to pause computer."
    );
  }, [mode, runComputerAction, setPreviewPersistentPayload]);

  const resetComputer = useCallback(async () => {
    if (mode === "preview") {
      setPreviewPersistentPayload((prev) => ({
        ...prev,
        computer: {
          ...prev.computer,
          sandboxStatus: "none",
          pauseAt: null,
          provisionCount: prev.computer.provisionCount + 1,
        },
      }));
      return;
    }
    await runComputerAction(
      (client) => client.resetPersistentComputer(),
      "Failed to reset computer."
    );
  }, [mode, runComputerAction, setPreviewPersistentPayload]);

  const createDisplayTicket = useCallback(
    async (
      targetAgentId: string,
      ticketMode: "watch" | "control" = "watch"
    ): Promise<{ ticket: OrrenDisplayStreamTicket; wsUrl: string } | null> => {
      if (mode === "preview") {
        return {
          ticket: {
            ticket: "preview_ticket",
            expiresAt: Date.now() + 120_000,
            computerId: "sample_computer_1",
            displayNumber: 10,
            width: 1280,
            height: 800,
            sandboxStatus: effectiveSandboxStatus,
            mode: ticketMode,
          },
          wsUrl: "",
        };
      }
      const capturedClient = clientRef.current;
      if (!capturedClient || !hasLiveCredentials || isClientInvalidated(capturedClient)) {
        return null;
      }
      const capturedIdentity = authIdentityKeyRef.current;
      const capturedEpoch = sessionEpoch?.current;
      const ticket = await capturedClient.createDisplayStreamTicket(
        targetAgentId,
        ticketMode
      );
      if (
        authIdentityKeyRef.current !== capturedIdentity ||
        isClientInvalidated(capturedClient) ||
        (sessionEpoch !== undefined && sessionEpoch.current !== capturedEpoch)
      ) {
        return null;
      }
      const wsUrl =
        ticket.wsPath && ticket.wsPath.includes("/persistent/computer/vnc")
          ? capturedClient.getVncWsUrlFromPath(ticket.wsPath)
          : capturedClient.getDisplayStreamWsUrl(
              ticket.ticket,
              ticket.mode ?? ticketMode
            );
      return { ticket, wsUrl };
    },
    [authIdentityKeyRef, clientRef, effectiveSandboxStatus, hasLiveCredentials, mode, sessionEpoch]
  );

  return {
    computerActionBusy,
    setComputerActionBusy,
    wakeComputer,
    pauseComputer,
    resetComputer,
    createDisplayTicket,
  };
}

function buildPreviewPersistentThread(
  avail: OrrenPersistentListPayload["available"][number],
  targetAgentId: string,
  newSessId: string,
  targetEnvironment?: string
): OrrenPersistentAgentThread {
  return {
    threadId: `thread_${targetAgentId}`,
    agentId: targetAgentId,
    sessionId: newSessId,
    agentName: avail.name,
    agentAvatarUrl: avail.avatarUrl,
    model: avail.model,
    trackedEnvironmentSlug: targetEnvironment ?? "production",
    trackedEnvironmentName:
      (targetEnvironment ?? "production") === "production"
        ? "Production"
        : targetEnvironment ?? "Production",
    agentVersionNumber: 1,
    status: "idle",
    computerEnabled: avail.computerEnabled,
    guiToolsEnabled: avail.guiToolsEnabled,
    displayNumber: 12,
    totalTokens: 0,
    lastMessageAt: Date.now(),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    deployedEnvironments: avail.deployedEnvironments,
  };
}

function hidePreviewPersistentThread(
  prev: OrrenPersistentListPayload,
  targetAgentId: string
): OrrenPersistentListPayload {
  const target = prev.started.find((t) => t.agentId === targetAgentId);
  if (!target) return prev;
  return {
    ...prev,
    started: prev.started.filter((t) => t.agentId !== targetAgentId),
    available: [
      ...prev.available,
      {
        agentId: target.agentId,
        name: target.agentName,
        avatarUrl: target.agentAvatarUrl,
        model: target.model,
        computerEnabled: target.computerEnabled,
        guiToolsEnabled: target.guiToolsEnabled,
        deployedEnvironments: target.deployedEnvironments,
      },
    ],
  };
}

function capturePersistentGuard(
  clientRef: React.MutableRefObject<OrrenRestClient | null>,
  hasLiveCredentials: boolean,
  authIdentityKeyRef: React.MutableRefObject<string>,
  sessionEpoch: React.MutableRefObject<number> | undefined
) {
  const capturedClient = clientRef.current;
  if (!capturedClient || !hasLiveCredentials || isClientInvalidated(capturedClient)) {
    return null;
  }
  const capturedIdentity = authIdentityKeyRef.current;
  const capturedEpoch = sessionEpoch?.current;
  const isAuthStale = () =>
    authIdentityKeyRef.current !== capturedIdentity ||
    isClientInvalidated(capturedClient);
  const isStale = () =>
    isAuthStale() ||
    (sessionEpoch !== undefined && sessionEpoch.current !== capturedEpoch);
  return { client: capturedClient, isAuthStale, isStale };
}

function usePersistentEnvAndHide(
  params: UsePersistentWorkspaceParams,
  authIdentityKeyRef: React.MutableRefObject<string>,
  setPreviewPersistentPayload: React.Dispatch<
    React.SetStateAction<OrrenPersistentListPayload>
  >,
  refreshPersistentAgents: () => Promise<void>
) {
  const {
    mode,
    hasLiveCredentials,
    livePersistentPayload,
    clientRef,
    sessionEpoch,
    setError,
    refreshActiveSession,
  } = params;

  const switchPersistentEnvironment = useCallback(
    async (targetAgentId: string, targetEnvironment: string) => {
      if (mode === "preview") {
        setPreviewPersistentPayload((prev) => ({
          ...prev,
          started: prev.started.map((t) =>
            t.agentId === targetAgentId
              ? {
                  ...t,
                  trackedEnvironmentSlug: targetEnvironment,
                  trackedEnvironmentName:
                    targetEnvironment.charAt(0).toUpperCase() +
                    targetEnvironment.slice(1),
                }
              : t
          ),
        }));
        return;
      }
      const guard = capturePersistentGuard(
        clientRef,
        hasLiveCredentials,
        authIdentityKeyRef,
        sessionEpoch
      );
      if (!guard) return;
      setError(null);
      try {
        await guard.client.switchPersistentEnvironment(targetAgentId, targetEnvironment);
        if (guard.isStale()) return;
        if (!livePersistentPayload) await refreshPersistentAgents();
        if (guard.isStale()) return;
        await refreshActiveSession();
      } catch (err) {
        if (!guard.isStale() && !isAbortError(err)) {
          setError(
            err instanceof Error ? err.message : "Failed to switch environment."
          );
        }
      }
    },
    [authIdentityKeyRef, clientRef, hasLiveCredentials, livePersistentPayload, mode, refreshActiveSession, refreshPersistentAgents, sessionEpoch, setError, setPreviewPersistentPayload]
  );

  const hidePersistentAgent = useCallback(
    async (targetAgentId: string) => {
      if (mode === "preview") {
        setPreviewPersistentPayload((prev) =>
          hidePreviewPersistentThread(prev, targetAgentId)
        );
        return;
      }
      const guard = capturePersistentGuard(
        clientRef,
        hasLiveCredentials,
        authIdentityKeyRef,
        sessionEpoch
      );
      if (!guard) return;
      setError(null);
      try {
        await guard.client.hidePersistentAgent(targetAgentId);
        if (guard.isStale()) return;
        if (!livePersistentPayload) await refreshPersistentAgents();
      } catch (err) {
        if (!guard.isStale() && !isAbortError(err)) {
          setError(
            err instanceof Error ? err.message : "Failed to hide persistent agent."
          );
        }
      }
    },
    [authIdentityKeyRef, clientRef, hasLiveCredentials, livePersistentPayload, mode, refreshPersistentAgents, sessionEpoch, setError, setPreviewPersistentPayload]
  );

  return { switchPersistentEnvironment, hidePersistentAgent };
}

function usePersistentThreadMutations(
  params: UsePersistentWorkspaceParams,
  authIdentityKeyRef: React.MutableRefObject<string>,
  previewPersistentPayload: OrrenPersistentListPayload,
  setPreviewPersistentPayload: React.Dispatch<
    React.SetStateAction<OrrenPersistentListPayload>
  >,
  refreshPersistentAgents: () => Promise<void>
) {
  const {
    mode,
    hasLiveCredentials,
    livePersistentPayload,
    clientRef,
    sessionEpoch,
    sessions,
    setSelectedAgentId,
    setError,
    selectSession,
    onSelectPersistentAgent,
  } = params;
  const [openingPersistentAgentId, setOpeningPersistentAgentId] = useState<
    string | null
  >(null);

  const openPersistentAgent = useCallback(
    async (
      targetAgentId: string,
      targetEnvironment?: string
    ): Promise<OrrenSession | null> => {
      if (mode === "preview") {
        const existing = previewPersistentPayload.started.find(
          (t) => t.agentId === targetAgentId
        );
        if (existing) {
          setSelectedAgentId(targetAgentId);
          await selectSession(existing.sessionId);
          onSelectPersistentAgent?.(targetAgentId, existing.sessionId);
          return sessions.find((s) => s._id === existing.sessionId) ?? null;
        }
        const avail = previewPersistentPayload.available.find(
          (a) => a.agentId === targetAgentId
        );
        if (!avail) return null;
        const newSessId = `sample_persistent_${targetAgentId}`;
        const newThread = buildPreviewPersistentThread(
          avail,
          targetAgentId,
          newSessId,
          targetEnvironment
        );
        setPreviewPersistentPayload((prev) => ({
          ...prev,
          started: [newThread, ...prev.started],
          available: prev.available.filter((a) => a.agentId !== targetAgentId),
        }));
        setSelectedAgentId(targetAgentId);
        await selectSession(newSessId);
        onSelectPersistentAgent?.(targetAgentId, newSessId);
        return null;
      }

      const guard = capturePersistentGuard(
        clientRef,
        hasLiveCredentials,
        authIdentityKeyRef,
        sessionEpoch
      );
      if (!guard) return null;
      setOpeningPersistentAgentId(targetAgentId);
      setError(null);
      try {
        const res = await guard.client.openPersistentAgent(
          targetAgentId,
          targetEnvironment
        );
        if (guard.isStale()) return null;
        setSelectedAgentId(targetAgentId);
        await selectSession(res.session._id);
        if (guard.isAuthStale()) return null;
        onSelectPersistentAgent?.(targetAgentId, res.session._id);
        if (!livePersistentPayload) void refreshPersistentAgents();
        return res.session;
      } catch (err) {
        if (!guard.isAuthStale() && !isAbortError(err)) {
          setError(
            err instanceof Error ? err.message : "Failed to open persistent agent."
          );
        }
        return null;
      } finally {
        if (!guard.isAuthStale()) setOpeningPersistentAgentId(null);
      }
    },
    [
      authIdentityKeyRef,
      clientRef,
      hasLiveCredentials,
      livePersistentPayload,
      mode,
      onSelectPersistentAgent,
      previewPersistentPayload,
      refreshPersistentAgents,
      selectSession,
      sessionEpoch,
      sessions,
      setError,
      setPreviewPersistentPayload,
      setSelectedAgentId,
    ]
  );

  const resetPersistentAgent = useCallback(
    async (targetAgentId: string): Promise<OrrenSession | null> => {
      if (mode === "preview") return null;
      const guard = capturePersistentGuard(
        clientRef,
        hasLiveCredentials,
        authIdentityKeyRef,
        sessionEpoch
      );
      if (!guard) return null;
      setOpeningPersistentAgentId(targetAgentId);
      setError(null);
      try {
        const res = await guard.client.resetPersistentAgent(targetAgentId);
        if (guard.isStale()) return null;
        await selectSession(res.session._id);
        if (guard.isAuthStale()) return null;
        onSelectPersistentAgent?.(targetAgentId, res.session._id);
        if (!livePersistentPayload) await refreshPersistentAgents();
        return res.session;
      } catch (err) {
        if (!guard.isAuthStale() && !isAbortError(err)) {
          setError(
            err instanceof Error ? err.message : "Failed to reset persistent thread."
          );
        }
        return null;
      } finally {
        if (!guard.isAuthStale()) setOpeningPersistentAgentId(null);
      }
    },
    [authIdentityKeyRef, clientRef, hasLiveCredentials, livePersistentPayload, mode, onSelectPersistentAgent, refreshPersistentAgents, selectSession, sessionEpoch, setError]
  );

  const envAndHide = usePersistentEnvAndHide(
    params,
    authIdentityKeyRef,
    setPreviewPersistentPayload,
    refreshPersistentAgents
  );

  return {
    openingPersistentAgentId,
    setOpeningPersistentAgentId,
    openPersistentAgent,
    resetPersistentAgent,
    ...envAndHide,
  };
}

export function usePersistentWorkspace(params: UsePersistentWorkspaceParams) {
  const {
    mode,
    persistentMode,
    hasLiveCredentials,
    authToken,
    userId,
    publicEmbedId,
    proxyUrl,
    gatewayUrl,
    organizationId,
    authIdentityKey: providedAuthIdentityKey,
    livePersistentPayload,
    persistentPayloadRef,
    clientRef,
    activeSessionId,
    effectiveSelectedAgentId,
    setError,
  } = params;

  const computedAuthIdentityKey = useMemo(
    () =>
      deriveAuthIdentityKey({
        authToken,
        userId,
        organizationId,
        publicEmbedId,
        proxyUrl,
        gatewayUrl,
      }),
    [authToken, userId, organizationId, publicEmbedId, proxyUrl, gatewayUrl]
  );
  const authIdentityKey = providedAuthIdentityKey ?? computedAuthIdentityKey;
  const activeIdentityRef = useRef(authIdentityKey);
  activeIdentityRef.current = authIdentityKey;

  const [fetchedPersistentPayload, setFetchedPersistentPayload] =
    useState<OrrenPersistentListPayload | null>(null);
  const [previewPersistentPayload, setPreviewPersistentPayload] =
    useState<OrrenPersistentListPayload>(ORREN_SAMPLE_PERSISTENT_PAYLOAD);
  const [persistentLoading, setPersistentLoading] = useState(false);
  const [computerViewerOpen, setComputerViewerOpen] = useState(false);

  const effectivePersistentPayload = useMemo<OrrenPersistentListPayload>(() => {
    if (mode === "preview") return previewPersistentPayload;
    if (livePersistentPayload) return livePersistentPayload;
    if (fetchedPersistentPayload) return fetchedPersistentPayload;
    return {
      started: [],
      available: [],
      allowedEnvironments: ["production"],
      canSwitchEnvironment: false,
      computer: EMPTY_COMPUTER,
    };
  }, [fetchedPersistentPayload, livePersistentPayload, mode, previewPersistentPayload]);

  useEffect(() => {
    persistentPayloadRef.current = effectivePersistentPayload;
  }, [effectivePersistentPayload, persistentPayloadRef]);

  const refreshPersistentAgents = useCallback(async () => {
    if (mode === "preview" || !hasLiveCredentials) return;
    const capturedClient = clientRef.current;
    if (!capturedClient || isClientInvalidated(capturedClient)) return;
    const identityAtStart = activeIdentityRef.current;
    setPersistentLoading(true);
    try {
      const next = await capturedClient.listPersistentAgents();
      if (
        activeIdentityRef.current !== identityAtStart ||
        isClientInvalidated(capturedClient)
      ) {
        return;
      }
      setFetchedPersistentPayload(next);
    } catch (err) {
      if (
        activeIdentityRef.current === identityAtStart &&
        !isClientInvalidated(capturedClient) &&
        !isAbortError(err)
      ) {
        setError(
          err instanceof Error ? err.message : "Failed to load persistent agents."
        );
      }
    } finally {
      if (activeIdentityRef.current === identityAtStart) {
        setPersistentLoading(false);
      }
    }
  }, [clientRef, hasLiveCredentials, mode, setError]);

  const threadMutations = usePersistentThreadMutations(
    params,
    activeIdentityRef,
    previewPersistentPayload,
    setPreviewPersistentPayload,
    refreshPersistentAgents
  );

  const computer = useComputerControls(
    mode,
    hasLiveCredentials,
    clientRef,
    activeIdentityRef,
    params.sessionEpoch,
    livePersistentPayload,
    effectivePersistentPayload.computer.sandboxStatus,
    setPreviewPersistentPayload,
    setError,
    refreshPersistentAgents
  );

  const { setOpeningPersistentAgentId, ...publicThreadMutations } = threadMutations;
  const { setComputerActionBusy, ...publicComputer } = computer;

  useEffect(() => {
    setFetchedPersistentPayload(null);
    setComputerViewerOpen(false);
    setOpeningPersistentAgentId(null);
    setComputerActionBusy(false);
    if (
      !persistentMode ||
      mode === "preview" ||
      livePersistentPayload ||
      !hasLiveCredentials
    ) {
      return;
    }
    void refreshPersistentAgents();
  }, [
    authIdentityKey,
    hasLiveCredentials,
    livePersistentPayload,
    mode,
    persistentMode,
    refreshPersistentAgents,
    setComputerActionBusy,
    setOpeningPersistentAgentId,
  ]);

  const activePersistentThread = useMemo(() => {
    if (!persistentMode) return null;
    if (activeSessionId) {
      const bySession = effectivePersistentPayload.started.find(
        (t) => t.sessionId === activeSessionId
      );
      if (bySession) return bySession;
    }
    if (effectiveSelectedAgentId) {
      return (
        effectivePersistentPayload.started.find(
          (t) => t.agentId === effectiveSelectedAgentId
        ) ?? null
      );
    }
    return null;
  }, [
    activeSessionId,
    effectivePersistentPayload.started,
    effectiveSelectedAgentId,
    persistentMode,
  ]);

  return {
    effectivePersistentPayload,
    persistentLoading,
    activePersistentThread,
    computerViewerOpen,
    setComputerViewerOpen,
    refreshPersistentAgents,
    ...publicThreadMutations,
    ...publicComputer,
  };
}
