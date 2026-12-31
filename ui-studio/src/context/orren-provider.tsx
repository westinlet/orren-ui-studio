"use client";

import React, { Fragment, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  createDeclarativeContextStore,
  deriveAuthIdentityKey,
} from "@westinlet/orren-core";
import { OrrenDeclarativeContextRegistry } from "./declarative-context";
import type { CreateSessionOverrides } from "../client/orren-client";
import { OrrenLimitBanner } from "../components/primitives/orren-limit-banner";
import type {
  OrrenArtifactComment,
  OrrenArtifactDetail,
  OrrenDefaultMidRunBehavior,
  OrrenMessageQueueState,
  OrrenSession,
} from "../types";
import { cn } from "../lib/utils";
import { OrrenImageGalleryProvider } from "./orren-image-gallery";
import { OrrenImageGallery } from "../components/primitives/orren-image-gallery";
import type { OrrenContextValue, OrrenProviderProps } from "./provider-types";
import { useCoreProviderState } from "./hooks/use-core-provider-state";
import { useEmbedConfig } from "./hooks/use-embed-config";
import {
  buildArtifactCommentsPrompt,
  useArtifactsState,
} from "./hooks/use-artifacts-state";
import { useDatabasesState } from "./hooks/use-databases-state";
import { usePreviewSimulation } from "./hooks/use-preview-simulation";
import { useSessionStream } from "./hooks/use-session-stream";
import { useSessionsLifecycle } from "./hooks/use-sessions-lifecycle";
import { useMessageQueue } from "./hooks/use-message-queue";
import { useApprovalsAndQuestions } from "./hooks/use-approvals-and-questions";
import { useMemoryAndFiles } from "./hooks/use-memory-and-files";
import { usePersistentWorkspace } from "./hooks/use-persistent-workspace";
import { buildProviderContextValue } from "./hooks/build-provider-value";

export { mergeOrrenConfig } from "./hooks/use-embed-config";
export type { OrrenContextValue, OrrenProviderProps } from "./provider-types";

export const OrrenContext = createContext<OrrenContextValue | null>(null);

function useBridgeRefs() {
  return {
    loadSessionStepsRef: useRef<
      ((sid: string, attach?: boolean, keepInitial?: boolean, forceCheckActiveRun?: boolean) => Promise<void>) | null
    >(null),
    refreshSessionsRef: useRef<(() => Promise<void>) | null>(null),
    createNewSessionRef: useRef<
      ((overrides?: CreateSessionOverrides) => Promise<OrrenSession | null>) | null
    >(null),
    enqueueMessageRef: useRef<
      ((content: string, fileIds?: string[]) => Promise<void>) | null
    >(null),
    updatePreviewQueueRef: useRef<
      ((
        sid: string,
        updater: (prev: OrrenMessageQueueState) => OrrenMessageQueueState
      ) => OrrenMessageQueueState) | null
    >(null),
    runPreviewSimulationRef: useRef<
      ((promptText?: string, newSessionId?: string) => void) | null
    >(null),
    refreshSessionFilesForRef: useRef<(sessionId: string) => Promise<void>>(
      async () => {}
    ),
  };
}

function useDerivedIdentities(
  props: OrrenProviderProps,
  persistentMode: boolean,
  core: ReturnType<typeof useCoreProviderState>,
  env: ReturnType<typeof useEmbedConfig>,
  sess: ReturnType<typeof useSessionsLifecycle>
) {
  const activeSession = useMemo(() => {
    if (!core.activeSessionId) return null;
    return (
      sess.sessions.find((s) => s._id === core.activeSessionId) ??
      sess.archivedSessions.find((s) => s._id === core.activeSessionId) ??
      (core.activeSessionDoc?._id === core.activeSessionId ? core.activeSessionDoc : null)
    );
  }, [sess.sessions, sess.archivedSessions, core.activeSessionId, core.activeSessionDoc]);

  const resolvedAgent = useMemo(
    () => ({
      name:
        props.agent?.name ||
        (env.config.behavior.allowAgentSelection && env.selectedAgent?.name
          ? env.selectedAgent.name
          : activeSession?.agentName ||
            env.selectedAgent?.name ||
            env.config.identity.agentName ||
            "Assistant"),
      avatarUrl:
        props.agent?.avatarUrl ??
        env.selectedAgent?.avatarUrl ??
        env.config.identity.agentAvatarUrl,
    }),
    [activeSession?.agentName, props.agent, env.config, env.selectedAgent]
  );

  const resolvedUser = useMemo(
    () => ({
      name: persistentMode
        ? "You"
        : props.user?.name || env.config.identity.userName || "You",
      avatarUrl: props.user?.avatarUrl ?? env.config.identity.userAvatarUrl,
    }),
    [persistentMode, props.user, env.config.identity]
  );

  const isAnonymousUser = useMemo(() => {
    if (props.publicEmbedId) return true;
    const uid = core.activeSessionDoc?.userId || props.userId;
    return Boolean(uid && uid.startsWith("anon:"));
  }, [core.activeSessionDoc?.userId, props.publicEmbedId, props.userId]);

  return { activeSession, resolvedAgent, resolvedUser, isAnonymousUser };
}

function useProviderAuthIdentityKey(props: OrrenProviderProps): string {
  return useMemo(
    () =>
      deriveAuthIdentityKey({
        authToken: props.authToken,
        userId: props.userId,
        organizationId: props.organizationId,
        publicEmbedId: props.publicEmbedId,
        proxyUrl: props.proxyUrl,
        gatewayUrl: props.gatewayUrl,
      }),
    [
      props.authToken,
      props.userId,
      props.organizationId,
      props.publicEmbedId,
      props.proxyUrl,
      props.gatewayUrl,
    ]
  );
}

export function useScopedProviderPanels(
  authIdentityKey: string,
  initialArtifactId: string | null | undefined,
  rawArtifacts: ReturnType<typeof useArtifactsState>,
  rawDatabases: ReturnType<typeof useDatabasesState>
) {
  const [artifactSelection, setArtifactSelection] = useState<{
    authIdentityKey: string;
    id: string | null;
  }>(() => ({ authIdentityKey, id: initialArtifactId ?? null }));
  const [databaseSelection, setDatabaseSelection] = useState<{
    authIdentityKey: string;
    id: string | null;
    tableId: string | null;
  }>(() => ({ authIdentityKey, id: null, tableId: null }));

  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const prevKeyRef = useRef(authIdentityKey);
  const {
    setActiveArtifactId: rawSetActiveArtifactId,
    openArtifact: rawOpenArtifact,
    closeArtifact: rawCloseArtifact,
  } = rawArtifacts;
  const {
    setActiveDatabaseId: rawSetActiveDatabaseId,
    setActiveTableId: rawSetActiveTableId,
    openDatabase: rawOpenDatabase,
    closeDatabase: rawCloseDatabase,
  } = rawDatabases;

  useEffect(() => {
    if (initialArtifactId) {
      setArtifactSelection({ authIdentityKey: authIdentityKeyRef.current, id: initialArtifactId });
    }
  }, [initialArtifactId]);

  useEffect(() => {
    if (prevKeyRef.current === authIdentityKey) return;
    prevKeyRef.current = authIdentityKey;
    rawArtifacts.setActiveArtifactId(null);
    rawCloseDatabase();
    setArtifactSelection({ authIdentityKey, id: null });
    setDatabaseSelection({ authIdentityKey, id: null, tableId: null });
  }, [authIdentityKey, rawArtifacts, rawCloseDatabase]);

  const activeArtifactId =
    artifactSelection.authIdentityKey === authIdentityKey ? artifactSelection.id : null;
  const activeDatabaseId =
    databaseSelection.authIdentityKey === authIdentityKey ? databaseSelection.id : null;
  const activeTableId =
    databaseSelection.authIdentityKey === authIdentityKey ? databaseSelection.tableId : null;

  rawArtifacts.activeArtifactIdRef.current = activeArtifactId;
  rawDatabases.activeDatabaseIdRef.current = activeDatabaseId;
  rawDatabases.activeTableIdRef.current = activeTableId;

  const setActiveArtifactId = useCallback<React.Dispatch<React.SetStateAction<string | null>>>(
    (next) => {
      const key = authIdentityKeyRef.current;
      setArtifactSelection((prev) => {
        const curr = prev.authIdentityKey === key ? prev.id : null;
        return { authIdentityKey: key, id: typeof next === "function" ? next(curr) : next };
      });
      rawSetActiveArtifactId(next);
    },
    [rawSetActiveArtifactId]
  );

  const openArtifact = useCallback(
    (artifactId: string) => {
      setArtifactSelection({ authIdentityKey: authIdentityKeyRef.current, id: artifactId });
      rawOpenArtifact(artifactId);
    },
    [rawOpenArtifact]
  );

  const closeArtifact = useCallback(() => {
    setArtifactSelection({ authIdentityKey: authIdentityKeyRef.current, id: null });
    rawCloseArtifact();
  }, [rawCloseArtifact]);

  const setActiveDatabaseId = useCallback<React.Dispatch<React.SetStateAction<string | null>>>(
    (next) => {
      const key = authIdentityKeyRef.current;
      setDatabaseSelection((prev) => {
        const same = prev.authIdentityKey === key;
        const resolved = typeof next === "function" ? next(same ? prev.id : null) : next;
        return { authIdentityKey: key, id: resolved, tableId: resolved === null ? null : same ? prev.tableId : null };
      });
      rawSetActiveDatabaseId(next);
    },
    [rawSetActiveDatabaseId]
  );

  const setActiveTableId = useCallback<React.Dispatch<React.SetStateAction<string | null>>>(
    (next) => {
      const key = authIdentityKeyRef.current;
      setDatabaseSelection((prev) => {
        const same = prev.authIdentityKey === key;
        const resolved = typeof next === "function" ? next(same ? prev.tableId : null) : next;
        return { authIdentityKey: key, id: same ? prev.id : null, tableId: resolved };
      });
      rawSetActiveTableId(next);
    },
    [rawSetActiveTableId]
  );

  const openDatabase = useCallback(
    (databaseId: string, tableId?: string | null) => {
      setDatabaseSelection({ authIdentityKey: authIdentityKeyRef.current, id: databaseId, tableId: tableId ?? null });
      rawOpenDatabase(databaseId, tableId);
    },
    [rawOpenDatabase]
  );

  const closeDatabase = useCallback(() => {
    setDatabaseSelection({ authIdentityKey: authIdentityKeyRef.current, id: null, tableId: null });
    rawCloseDatabase();
  }, [rawCloseDatabase]);

  const artifacts = useMemo(
    () => ({ ...rawArtifacts, activeArtifactId, setActiveArtifactId, openArtifact, closeArtifact }),
    [activeArtifactId, closeArtifact, openArtifact, rawArtifacts, setActiveArtifactId]
  );

  const databases = useMemo(
    () => ({ ...rawDatabases, activeDatabaseId, activeTableId, setActiveDatabaseId, setActiveTableId, openDatabase, closeDatabase }),
    [activeDatabaseId, activeTableId, closeDatabase, openDatabase, rawDatabases, setActiveDatabaseId, setActiveTableId]
  );

  return { artifacts, databases };
}

function useAgentNamesById(
  agents: ReturnType<typeof useEmbedConfig>["agents"],
  persistentPayload: ReturnType<typeof usePersistentWorkspace>["effectivePersistentPayload"]
) {
  return useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const a of agents) if (a._id && a.name) map[a._id] = a.name;
    for (const t of persistentPayload.started) {
      if (t.agentId && t.agentName) map[t.agentId] = t.agentName;
    }
    for (const a of persistentPayload.available) {
      if (a.agentId && a.name) map[a.agentId] = a.name;
    }
    return map;
  }, [agents, persistentPayload]);
}

type OrrenProviderInnerProps = OrrenProviderProps & {
  authIdentityKey: string;
};

function OrrenProviderInner(props: OrrenProviderInnerProps) {
  const { authIdentityKey } = props;
  const mode = props.mode ?? "live";
  const readOnly = props.readOnly ?? false;
  const persistentMode = props.persistentMode ?? false;

  const core = useCoreProviderState(props, authIdentityKey);
  const rawArtifacts = useArtifactsState(props.initialArtifactId);
  const rawDatabases = useDatabasesState();
  const { artifacts, databases } = useScopedProviderPanels(
    authIdentityKey,
    props.initialArtifactId,
    rawArtifacts,
    rawDatabases
  );
  const [declarativeContextStore] = useState(createDeclarativeContextStore);
  const env = useEmbedConfig(props, authIdentityKey, declarativeContextStore);
  const refs = useBridgeRefs();

  const previewSim = usePreviewSimulation({
    ...core,
    ...env,
    stepsLength: core.steps.length,
    runPreviewSimulationRef: refs.runPreviewSimulationRef,
  });

  const stream = useSessionStream({
    ...core,
    ...env,
    ...artifacts,
    ...databases,
    ...refs,
    authIdentityKey,
    mode,
    readOnly,
    persistentMode,
    stepsLength: core.steps.length,
    pendingQuestionsCount: core.pendingQuestions.length,
    midRunDefaultOverride: null,
  });

  const sess = useSessionsLifecycle({
    ...core,
    ...env,
    ...refs,
    mode,
    readOnly,
    persistentMode,
    environment: props.environment,
    environmentId: props.environmentId,
    branchId: props.branchId,
    versionId: props.versionId,
    publicEmbedId: props.publicEmbedId,
    authToken: props.authToken,
    userId: props.userId,
    proxyUrl: props.proxyUrl,
    gatewayUrl: props.gatewayUrl,
    organizationId: props.organizationId,
    authIdentityKey,
    initialSessionId: props.initialSessionId,
    liveSessions: props.liveSessions,
    liveSessionsHasMore: props.liveSessionsHasMore ?? false,
    liveSessionsLoadingMore: props.liveSessionsLoadingMore ?? false,
    onLoadMoreLiveSessions: props.onLoadMoreLiveSessions,
    attachToRunStream: stream.attachToRunStream,
    refreshSessionFilesFor: (sid) => refs.refreshSessionFilesForRef.current(sid),
    runPreviewSimulation: previewSim.runPreviewSimulation,
    onSessionChange: props.onSessionChange,
    onAgentChange: props.onAgentChange,
  });
  refs.createNewSessionRef.current = sess.createNewSession;

  const queueApi = useMessageQueue({
    ...core,
    ...env,
    authIdentityKey,
    mode,
    readOnly,
    persistentMode,
    createNewSession: sess.createNewSession,
    loadSessionSteps: sess.loadSessionSteps,
    attachToRunStream: stream.attachToRunStream,
    runPreviewSimulation: previewSim.runPreviewSimulation,
  });
  refs.enqueueMessageRef.current = queueApi.enqueueMessage;
  refs.updatePreviewQueueRef.current = queueApi.updatePreviewQueue;

  const identities = useDerivedIdentities(props, persistentMode, core, env, sess);

  const memFiles = useMemoryAndFiles({
    ...core,
    ...env,
    mode,
    readOnly,
    persistentMode,
    authIdentityKey,
    resolvedAgentName: identities.resolvedAgent.name,
    createNewSession: sess.createNewSession,
    onGalleryOpenChange: props.onGalleryOpenChange,
  });
  refs.refreshSessionFilesForRef.current = memFiles.refreshSessionFilesFor;

  const approvals = useApprovalsAndQuestions({
    ...core,
    ...env,
    mode,
    readOnly,
    authIdentityKey,
    isAnonymousUser: identities.isAnonymousUser,
    handleStreamEvent: stream.handleStreamEvent,
    loadSessionSteps: sess.loadSessionSteps,
    refreshSessions: sess.refreshSessions,
  });

  const persistent = usePersistentWorkspace({
    ...core,
    ...env,
    mode,
    persistentMode,
    authToken: props.authToken,
    userId: props.userId,
    publicEmbedId: props.publicEmbedId,
    proxyUrl: props.proxyUrl,
    gatewayUrl: props.gatewayUrl,
    organizationId: props.organizationId,
    authIdentityKey,
    livePersistentPayload: props.livePersistentPayload,
    sessions: sess.sessions,
    selectSession: sess.selectSession,
    refreshActiveSession: sess.refreshActiveSession,
    onSelectPersistentAgent: props.onSelectPersistentAgent,
  });

  const agentNamesById = useAgentNamesById(
    env.agents,
    persistent.effectivePersistentPayload
  );

  const sendMessageWithOverride = useCallback(
    (content: string, options?: { midRunAction?: OrrenDefaultMidRunBehavior }) =>
      stream.sendMessage(content, {
        midRunAction: options?.midRunAction ?? queueApi.midRunDefaultOverride ?? undefined,
      }),
    [queueApi.midRunDefaultOverride, stream]
  );

  const sendArtifactCommentsToAgent = useCallback(
    async (payload: {
      artifact: OrrenArtifactDetail;
      comments: OrrenArtifactComment[];
      instruction?: string;
    }) => {
      await sendMessageWithOverride(buildArtifactCommentsPrompt(payload));
    },
    [sendMessageWithOverride]
  );

  const value: OrrenContextValue = {
    ...buildProviderContextValue({
      props, mode, authIdentityKey, readOnly, persistentMode, core, env, artifacts, databases,
      previewSim, stream, sess, queueApi, approvals, memFiles, persistent,
      ...identities, agentNamesById, sendMessageWithOverride, sendArtifactCommentsToAgent,
    }),
    trustedOAuthOrigins: env.trustedOAuthOrigins,
  };

  return (
    <OrrenContext.Provider value={value}>
      <OrrenDeclarativeContextRegistry.Provider value={declarativeContextStore}>
        <div
          className={cn("orren-ui", props.className)}
          data-orren-theme={env.config.theme.mode}
          style={env.cssVars}
        >
          <OrrenImageGalleryProvider value={memFiles.gallery}>
            <Fragment key={`content:${authIdentityKey}`}>
              {env.hardLockoutInfo ? (
                props.renderLimitState ? (
                  props.renderLimitState(env.hardLockoutInfo)
                ) : (
                  <OrrenLimitBanner
                    status={env.endUserStatus}
                    limitError={env.hardLockoutInfo}
                    limitUi={env.config.limitUi}
                    fullLockout={true}
                    onCtaClick={props.onLimitCtaClick}
                  />
                )
              ) : (
                props.children
              )}
            </Fragment>
            <OrrenImageGallery key={`gallery:${authIdentityKey}`} />
          </OrrenImageGalleryProvider>
        </div>
      </OrrenDeclarativeContextRegistry.Provider>
    </OrrenContext.Provider>
  );
}

export function OrrenProvider(props: OrrenProviderProps) {
  const authIdentityKey = useProviderAuthIdentityKey(props);
  return (
    <OrrenProviderInner
      key={authIdentityKey}
      {...props}
      authIdentityKey={authIdentityKey}
    />
  );
}

export function useOrren(): OrrenContextValue {
  const ctx = useContext(OrrenContext);
  if (!ctx) throw new Error("useOrren() must be used inside <OrrenProvider>.");
  return ctx;
}

export function useOptionalOrren(): OrrenContextValue | null {
  return useContext(OrrenContext);
}
