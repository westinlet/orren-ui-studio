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

function useComputerControls(
  mode: "live" | "preview",
  hasLiveCredentials: boolean,
  clientRef: React.MutableRefObject<OrrenRestClient | null>,
  livePersistentPayload: OrrenPersistentListPayload | null | undefined,
  effectiveSandboxStatus: OrrenUserComputerStatus["sandboxStatus"],
  setPreviewPersistentPayload: React.Dispatch<
    React.SetStateAction<OrrenPersistentListPayload>
  >,
  setError: React.Dispatch<React.SetStateAction<string | null>>,
  refreshPersistentAgents: () => Promise<void>
) {
  const [computerActionBusy, setComputerActionBusy] = useState(false);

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
      const client = clientRef.current;
      if (!client || !hasLiveCredentials) return;
      setComputerActionBusy(true);
      setError(null);
      try {
        await client.wakePersistentComputer(targetAgentId);
        if (!livePersistentPayload) await refreshPersistentAgents();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to wake computer.");
      } finally {
        setComputerActionBusy(false);
      }
    },
    [clientRef, hasLiveCredentials, livePersistentPayload, mode, refreshPersistentAgents, setError, setPreviewPersistentPayload]
  );

  const pauseComputer = useCallback(async () => {
    if (mode === "preview") {
      setPreviewPersistentPayload((prev) => ({
        ...prev,
        computer: { ...prev.computer, sandboxStatus: "paused", pauseAt: null },
      }));
      return;
    }
    const client = clientRef.current;
    if (!client || !hasLiveCredentials) return;
    setComputerActionBusy(true);
    setError(null);
    try {
      await client.pausePersistentComputer();
      if (!livePersistentPayload) await refreshPersistentAgents();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to pause computer.");
    } finally {
      setComputerActionBusy(false);
    }
  }, [clientRef, hasLiveCredentials, livePersistentPayload, mode, refreshPersistentAgents, setError, setPreviewPersistentPayload]);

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
    const client = clientRef.current;
    if (!client || !hasLiveCredentials) return;
    setComputerActionBusy(true);
    setError(null);
    try {
      await client.resetPersistentComputer();
      if (!livePersistentPayload) await refreshPersistentAgents();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reset computer.");
    } finally {
      setComputerActionBusy(false);
    }
  }, [clientRef, hasLiveCredentials, livePersistentPayload, mode, refreshPersistentAgents, setError, setPreviewPersistentPayload]);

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
      const client = clientRef.current;
      if (!client || !hasLiveCredentials) return null;
      const ticket = await client.createDisplayStreamTicket(
        targetAgentId,
        ticketMode
      );
      const wsUrl =
        ticket.wsPath && ticket.wsPath.includes("/persistent/computer/vnc")
          ? client.getVncWsUrlFromPath(ticket.wsPath)
          : client.getDisplayStreamWsUrl(
              ticket.ticket,
              ticket.mode ?? ticketMode
            );
      return { ticket, wsUrl };
    },
    [clientRef, effectiveSandboxStatus, hasLiveCredentials, mode]
  );

  return {
    computerActionBusy,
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

function usePersistentThreadMutations(
  params: UsePersistentWorkspaceParams,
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
    sessions,
    setSelectedAgentId,
    setError,
    selectSession,
    refreshActiveSession,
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

      const client = clientRef.current;
      if (!client || !hasLiveCredentials) return null;
      setOpeningPersistentAgentId(targetAgentId);
      setError(null);
      try {
        const res = await client.openPersistentAgent(
          targetAgentId,
          targetEnvironment
        );
        setSelectedAgentId(targetAgentId);
        await selectSession(res.session._id);
        onSelectPersistentAgent?.(targetAgentId, res.session._id);
        if (!livePersistentPayload) void refreshPersistentAgents();
        return res.session;
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to open persistent agent."
        );
        return null;
      } finally {
        setOpeningPersistentAgentId(null);
      }
    },
    [
      clientRef,
      hasLiveCredentials,
      livePersistentPayload,
      mode,
      onSelectPersistentAgent,
      previewPersistentPayload,
      refreshPersistentAgents,
      selectSession,
      sessions,
      setError,
      setPreviewPersistentPayload,
      setSelectedAgentId,
    ]
  );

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
      const client = clientRef.current;
      if (!client || !hasLiveCredentials) return;
      setError(null);
      try {
        await client.switchPersistentEnvironment(targetAgentId, targetEnvironment);
        if (!livePersistentPayload) await refreshPersistentAgents();
        await refreshActiveSession();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to switch environment."
        );
      }
    },
    [clientRef, hasLiveCredentials, livePersistentPayload, mode, refreshActiveSession, refreshPersistentAgents, setError, setPreviewPersistentPayload]
  );

  const hidePersistentAgent = useCallback(
    async (targetAgentId: string) => {
      if (mode === "preview") {
        setPreviewPersistentPayload((prev) =>
          hidePreviewPersistentThread(prev, targetAgentId)
        );
        return;
      }
      const client = clientRef.current;
      if (!client || !hasLiveCredentials) return;
      setError(null);
      try {
        await client.hidePersistentAgent(targetAgentId);
        if (!livePersistentPayload) await refreshPersistentAgents();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to hide persistent agent."
        );
      }
    },
    [clientRef, hasLiveCredentials, livePersistentPayload, mode, refreshPersistentAgents, setError, setPreviewPersistentPayload]
  );

  const resetPersistentAgent = useCallback(
    async (targetAgentId: string): Promise<OrrenSession | null> => {
      if (mode === "preview") return null;
      const client = clientRef.current;
      if (!client || !hasLiveCredentials) return null;
      setOpeningPersistentAgentId(targetAgentId);
      setError(null);
      try {
        const res = await client.resetPersistentAgent(targetAgentId);
        await selectSession(res.session._id);
        onSelectPersistentAgent?.(targetAgentId, res.session._id);
        if (!livePersistentPayload) await refreshPersistentAgents();
        return res.session;
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to reset persistent thread."
        );
        return null;
      } finally {
        setOpeningPersistentAgentId(null);
      }
    },
    [clientRef, hasLiveCredentials, livePersistentPayload, mode, onSelectPersistentAgent, refreshPersistentAgents, selectSession, setError]
  );

  return {
    openingPersistentAgentId,
    openPersistentAgent,
    switchPersistentEnvironment,
    hidePersistentAgent,
    resetPersistentAgent,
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
    const client = clientRef.current;
    if (!client) return;
    const identityAtStart = activeIdentityRef.current;
    setPersistentLoading(true);
    try {
      const next = await client.listPersistentAgents();
      if (activeIdentityRef.current !== identityAtStart) return;
      setFetchedPersistentPayload(next);
    } catch (err) {
      if (activeIdentityRef.current === identityAtStart) {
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

  useEffect(() => {
    setFetchedPersistentPayload(null);
    setComputerViewerOpen(false);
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
  ]);

  const threadMutations = usePersistentThreadMutations(
    params,
    previewPersistentPayload,
    setPreviewPersistentPayload,
    refreshPersistentAgents
  );

  const computer = useComputerControls(
    mode,
    hasLiveCredentials,
    clientRef,
    livePersistentPayload,
    effectivePersistentPayload.computer.sandboxStatus,
    setPreviewPersistentPayload,
    setError,
    refreshPersistentAgents
  );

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
    ...threadMutations,
    ...computer,
  };
}
