import React, {
  Fragment,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  createDeclarativeContextStore,
  deriveAuthIdentityKey,
} from "@westinlet/orren-core";
import { OrrenLimitBanner } from "../components/primitives/orren-limit-banner";
import { OrrenDeclarativeContextRegistry } from "./declarative-context";
import { OrrenContext, useOptionalOrren, useOrren } from "./orren-context";
import type {
  OrrenAgentInfo,
  OrrenEmbedConfig,
  OrrenMessageQueueState,
  OrrenParticipantOverride,
  OrrenPersistentAgentSummary,
  OrrenQueuedMessage,
  OrrenStep,
  OrrenToolApprovalRecord,
  OrrenUserQuestionRecord,
} from "../types";
import type {
  OrrenContextValue,
  OrrenImageGalleryState,
  OrrenProviderProps,
} from "./provider-types";
import { DESIGN_PREVIEW_STEPS } from "./hooks/normalize-steps";
import { useNativeConfigAndLimits } from "./hooks/use-native-config-and-limits";
import { useNativeSessions } from "./hooks/use-native-sessions";
import { useNativeStream } from "./hooks/use-native-stream";
import { useNativeQueue } from "./hooks/use-native-queue";
import { useNativeInteractions } from "./hooks/use-native-interactions";

export type {
  OrrenContextValue,
  OrrenImageGalleryState,
  OrrenProviderProps,
} from "./provider-types";

export { useOptionalOrren, useOrren };

function buildNativeIdentities(
  agents: OrrenAgentInfo[],
  persistentAgents: OrrenPersistentAgentSummary[],
  selectedAgentId: string | null,
  identity: OrrenEmbedConfig["identity"],
  agentOverride?: OrrenParticipantOverride,
  userOverride?: OrrenParticipantOverride
) {
  const activeAgentObj = agents.find((a) => a._id === selectedAgentId);
  const agentNamesById: Record<string, string> = {};
  for (const a of agents) if (a._id && a.name) agentNamesById[a._id] = a.name;
  for (const p of persistentAgents) {
    if (p.agentId && p.agentName) agentNamesById[p.agentId] = p.agentName;
  }
  return {
    agentIdentity: {
      name:
        agentOverride?.name ||
        activeAgentObj?.name ||
        identity.agentName ||
        "Assistant",
      avatarUrl:
        agentOverride?.avatarUrl ||
        activeAgentObj?.avatarUrl ||
        identity.agentAvatarUrl,
    },
    userIdentity: {
      name: userOverride?.name || identity.userName || "You",
      avatarUrl: userOverride?.avatarUrl || identity.userAvatarUrl,
    },
    agentNamesById,
  };
}

type OrrenProviderInnerProps = OrrenProviderProps & {
  authIdentityKey: string;
};

function OrrenProviderInner(props: OrrenProviderInnerProps) {
  const {
    authIdentityKey,
    config: localConfig,
    agent: agentOverride,
    user: userOverride,
    adapters: customAdapters,
    initialSessionId,
    readOnly = false,
    designPreview = false,
    onSessionChange,
    onError,
    clientContext,
    getTurnContext,
    formatToolCall,
    onLimitReached,
    onQuotaExceeded,
    onRateLimited,
    onUserDisabled,
    onLimitCtaClick,
    renderLimitState,
    children,
    ...clientOpts
  } = props;

  const defaultAgentId = clientOpts.agentId ?? null;
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const defaultAgentIdRef = useRef(defaultAgentId);
  defaultAgentIdRef.current = defaultAgentId;

  const [agents, setAgents] = useState<OrrenAgentInfo[]>([]);
  const [selectedAgentState, setSelectedAgentState] = useState<{
    authIdentityKey: string;
    value: string | null;
  }>(() => ({ authIdentityKey, value: defaultAgentId }));
  const selectedAgentId =
    selectedAgentState.authIdentityKey === authIdentityKey
      ? selectedAgentState.value
      : defaultAgentId;
  const setSelectedAgentId = useCallback<
    React.Dispatch<React.SetStateAction<string | null>>
  >((next) => {
    setSelectedAgentState((prev) => {
      const currentIdentity = authIdentityKeyRef.current;
      const currentVal =
        prev.authIdentityKey === currentIdentity
          ? prev.value
          : defaultAgentIdRef.current;
      const resolved = typeof next === "function" ? next(currentVal) : next;
      return { authIdentityKey: currentIdentity, value: resolved };
    });
  }, []);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(initialSessionId ?? null);
  const [steps, setSteps] = useState<OrrenStep[]>(designPreview ? DESIGN_PREVIEW_STEPS : []);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queue, setQueue] = useState<OrrenMessageQueueState>({ paused: false, pauseReason: null, items: [] });
  const [editingQueuedItem, setEditingQueuedItem] = useState<OrrenQueuedMessage | null>(null);
  const [pendingApprovals, setPendingApprovals] = useState<OrrenToolApprovalRecord[]>([]);
  const [pendingQuestions, setPendingQuestions] = useState<OrrenUserQuestionRecord[]>([]);
  const [gallery, setGallery] = useState<OrrenImageGalleryState | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const sessionEpochRef = useRef(0);

  const env = useNativeConfigAndLimits({
    clientOpts, authIdentityKey, localConfig, customAdapters, designPreview, selectedAgentId,
    setAgents, setSelectedAgentId, setError, onError,
    onLimitReached, onQuotaExceeded, onRateLimited, onUserDisabled,
  });

  const handleIdentityReset = useCallback(() => {
    setGallery(null);
  }, []);

  const sess = useNativeSessions({
    client: env.client, authIdentityKey, initialSessionId,
    defaultAgentId: clientOpts.agentId,
    config: env.config, designPreview, isStreaming,
    selectedAgentId, activeSessionId, streamAbortRef, sessionEpochRef,
    setAgents, setSelectedAgentId, setActiveSessionId, setSteps, setIsStreaming,
    setError, setPendingApprovals, setPendingQuestions, setQueue, setEditingQueuedItem,
    onIdentityReset: handleIdentityReset,
    reportError: env.reportError, onSessionChange,
  });

  const [declarativeContextStore] = useState(() =>
    createDeclarativeContextStore()
  );

  const stream = useNativeStream({
    client: env.client, authIdentityKey, config: env.config, readOnly, designPreview, agents,
    selectedAgentId, activeSessionId, stepsLength: steps.length, streamAbortRef,
    sessionEpochRef,
    clientContext, getTurnContext, declarativeContextStore, setActiveSessionId, setSessions: sess.setSessions,
    setSteps, setIsStreaming, setError, setPendingApprovals, setPendingQuestions,
    setQueue, loadSessionDetail: sess.loadSessionDetail,
    refreshSessions: sess.refreshSessions, reportError: env.reportError, onSessionChange,
  });

  const queueApi = useNativeQueue({
    client: env.client,
    authIdentityKey,
    designPreview,
    sessionEpochRef,
    activeSessionId,
    queue,
    setQueue,
    setEditingQueuedItem,
    sendMessage: stream.sendMessage,
    attachToRunStream: stream.attachToRunStream,
    resolveClientContext: stream.resolveClientContext,
    reportError: env.reportError,
  });

  const interactions = useNativeInteractions({
    client: env.client, activeSessionId, authIdentityKey, sessionEpochRef, designPreview,
    setPendingApprovals, setPendingQuestions,
    streamResumedTurn: stream.streamResumedTurn,
    loadSessionDetail: sess.loadSessionDetail,
    reportError: env.reportError,
  });

  const activeSession = useMemo(
    () => sess.sessions.find((s) => s._id === activeSessionId) ?? null,
    [sess.sessions, activeSessionId]
  );

  const identities = useMemo(
    () =>
      buildNativeIdentities(
        agents, sess.persistentAgents, selectedAgentId,
        env.config.identity, agentOverride, userOverride
      ),
    [agentOverride, agents, env.config.identity, selectedAgentId, sess.persistentAgents, userOverride]
  );

  const value: OrrenContextValue = {
    authIdentityKey,
    ...env, ...sess, ...stream, ...queueApi, ...interactions, ...identities,
    readOnly, designPreview, agents, selectedAgentId, activeSession, activeSessionId,
    steps, isStreaming, error, clearError: () => setError(null),
    taskPlan: activeSession?.taskPlan ?? null, queue, editingQueuedItem, setEditingQueuedItem,
    pendingApprovals, pendingQuestions, gallery, openGallery: setGallery,
    closeGallery: () => setGallery(null), formatToolCall, renderLimitState, onLimitCtaClick,
  };

  return (
    <OrrenContext.Provider value={value}>
      <OrrenDeclarativeContextRegistry.Provider value={declarativeContextStore}>
        <Fragment key={authIdentityKey}>
          {env.hardLockoutInfo ? (
            renderLimitState ? (
              renderLimitState(env.hardLockoutInfo)
            ) : (
              <OrrenLimitBanner
                status={env.endUserStatus}
                limitError={env.hardLockoutInfo}
                limitUi={env.config.limitUi}
                fullLockout={true}
                onCtaClick={onLimitCtaClick}
              />
            )
          ) : (
            children
          )}
        </Fragment>
      </OrrenDeclarativeContextRegistry.Provider>
    </OrrenContext.Provider>
  );
}

export function OrrenProvider(props: OrrenProviderProps) {
  const authIdentityKey = useMemo(
    () =>
      deriveAuthIdentityKey({
        authToken: props.authToken,
        userId: props.userId,
        embedId: props.embedId,
        mobileEmbedId: props.mobileEmbedId,
        proxyUrl: props.proxyUrl,
        gatewayUrl: props.gatewayUrl,
      }),
    [
      props.authToken,
      props.userId,
      props.embedId,
      props.mobileEmbedId,
      props.proxyUrl,
      props.gatewayUrl,
    ]
  );
  return (
    <OrrenProviderInner
      key={authIdentityKey}
      {...props}
      authIdentityKey={authIdentityKey}
    />
  );
}
