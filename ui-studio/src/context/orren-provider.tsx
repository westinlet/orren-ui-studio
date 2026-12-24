"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  OrrenRestClient,
  isOrrenLimitError,
  type CreateSessionOverrides,
  type OrrenClientTokenResult,
  type OrrenStreamEvent,
} from "../client/orren-client";
import { OrrenLimitBanner } from "../components/primitives/orren-limit-banner";
import {
  DEFAULT_ORREN_EMBED_CONFIG,
  ORREN_SAMPLE_AGENTS,
  ORREN_SAMPLE_PERSISTENT_PAYLOAD,
  ORREN_SAMPLE_QUEUED_MESSAGES,
  ORREN_SAMPLE_TASK_PLAN,
  ORREN_SAMPLE_SESSIONS,
  ORREN_SAMPLE_STEPS_BY_SESSION,
  resolveFloatingWidgetSize,
  resolveOrrenMidRunConfig,
  type OrrenAgentInfo,
  type OrrenCustomContext,
  type OrrenDefaultMidRunBehavior,
  type OrrenDisplayStreamTicket,
  type OrrenEndUserStatus,
  type OrrenEmbedConfig,
  type OrrenFeedbackRating,
  type OrrenFeedbackRecord,
  type OrrenFeedbackScope,
  type OrrenLimitEventInfo,
  type OrrenFeedbackSource,
  type OrrenLiveToolCall,
  type OrrenMemoryFileContent,
  type OrrenMemoryFileList,
  type OrrenMemoryOverview,
  type OrrenMemoryScope,
  type OrrenMessageQueueState,
  type OrrenParticipantOverride,
  type OrrenPersistentAgentThread,
  type OrrenPersistentAvailableAgent,
  type OrrenPersistentListPayload,
  type OrrenQueuedMessage,
  type OrrenQueuePauseReason,
  type OrrenSession,
  type OrrenSessionArchiveFilter,
  type OrrenStep,
  type OrrenTaskPlan,
  type OrrenToolApprovalDecision,
  type OrrenToolApprovalPreference,
  type OrrenToolApprovalRecord,
  type OrrenToolApprovalScope,
  type OrrenUploadedFile,
  type OrrenUserComputerStatus,
  type OrrenUserQuestionAnswerItem,
  type OrrenUserQuestionRecord,
} from "../types";
import { cn, themeToCssVariables } from "../lib/utils";
import type { OrrenToolCallFormatter } from "../lib/format-tool-call";
import { OrrenImageGalleryProvider, useOrrenImageGallery } from "./orren-image-gallery";
import {
  OrrenImageGallery,
  type OrrenGalleryImage,
} from "../components/primitives/orren-image-gallery";

export interface OrrenProviderProps {
  children: React.ReactNode;
  /** "live" talks to the Orren REST/SSE API; "preview" uses interactive sample data + simulated streaming. */
  mode?: "live" | "preview";
  /** Orren Agent Gateway URL (e.g. https://gateway.orren.so). */
  gatewayUrl?: string;
  /** Optional customer backend proxy URL (e.g. /api/orren). */
  proxyUrl?: string;
  /** Server-minted short-lived client token callback (recommended for React apps). */
  getClientToken?: () => Promise<string | OrrenClientTokenResult>;
  /** Direct bearer token (pre-minted `orren_emb_...` client token). */
  authToken?: string;
  /** Opt-in Public/Anonymous widget publicId (`emb_...`). */
  publicEmbedId?: string;
  /** Optional organization ID header (when using multi-org bearer tokens). */
  organizationId?: string;
  /** Optional target agentId / environment / branch / version. */
  agentId?: string;
  /** Optional pre-supplied list of available agents (otherwise fetched automatically via GET /v1/agents in live mode). */
  agents?: OrrenAgentInfo[];
  /** When true, GET /v1/sessions lists across all allowed agents rather than filtering by agentId. */
  listSessionsAllAgents?: boolean;
  /** Disables sending messages, creating sessions, switching agents, and uploading files (e.g., Viewer role). */
  readOnly?: boolean;
  environment?: string;
  environmentId?: string;
  branchId?: string;
  versionId?: string;
  /** Optional end-user ID (when using proxyUrl). */
  userId?: string;
  /** Optional static W3C Trace Context `traceparent` header propagated into Orren runs. */
  traceparent?: string;
  /** Optional static W3C Trace Context `tracestate` header. */
  tracestate?: string;
  /** Optional callback returning W3C Trace Context headers (`traceparent`, `tracestate`) per request. */
  getTraceHeaders?: () =>
    | Record<string, string>
    | null
    | undefined
    | Promise<Record<string, string> | null | undefined>;
  /** Initial sessionId to select automatically. */
  initialSessionId?: string;
  /** Optional initial artifactId to open in the right-side co-authoring panel. */
  initialArtifactId?: string | null;
  /** Optional host subscription to the active, unfiltered session list. */
  liveSessions?: OrrenSession[];
  /** Whether the host subscription has more active sessions available to load. */
  liveSessionsHasMore?: boolean;
  /** Whether the host subscription is currently loading additional active sessions. */
  liveSessionsLoadingMore?: boolean;
  /** Host callback to load the next page of active sessions. */
  onLoadMoreLiveSessions?: () => void;
  /** Server-rendered conversation to show until the gateway attaches. */
  initialTranscript?: { session: OrrenSession; steps: OrrenStep[] };
  /** Full visual, layout, behavior, and identity configuration. */
  config?: Partial<OrrenEmbedConfig>;
  /** Runtime override for agent display name & avatar. */
  agent?: OrrenParticipantOverride;
  /** Runtime override for user display name & avatar. */
  user?: OrrenParticipantOverride;
  /** Optional additional className on the `.orren-ui` root wrapper. */
  className?: string;
  /** Callback invoked when active session changes. */
  onSessionChange?: (sessionId: string | null) => void;
  /** Callback invoked when selected agent changes. */
  onAgentChange?: (agentId: string) => void;
  /** Enables 1:1 persistent agent sessions + shared per-user cloud computer mode. */
  persistentMode?: boolean;
  /** Optional host-pushed persistent agents payload (e.g., reactive sidebar query). */
  livePersistentPayload?: OrrenPersistentListPayload | null;
  /** Optional callback when a user selects/opens a persistent agent in persistent mode. */
  onSelectPersistentAgent?: (agentId: string, sessionId: string) => void;
  /** Optional callback notified whenever the image attachment gallery opens or closes. */
  onGalleryOpenChange?: (open: boolean) => void;
  /** Optional reactive client UI context sent on each turn when `config.behavior.allowClientContext !== false`. */
  clientContext?: OrrenCustomContext | null;
  /** Optional lazy callback returning per-turn client UI context right before each message, queue, or steer call. */
  getTurnContext?: () =>
    | OrrenCustomContext
    | null
    | undefined
    | Promise<OrrenCustomContext | null | undefined>;
  /** Optional server-trusted session context (for server-authenticated or proxy callers). */
  sessionContext?: OrrenCustomContext | null;
  /** Optional server-trusted per-turn context (for server-authenticated or proxy callers). */
  turnContext?: OrrenCustomContext | null;
  /** Optional custom formatter to override default human-readable tool call display labels. */
  formatToolCall?: OrrenToolCallFormatter;
  /** Invoked whenever an end-user limit (quota, rate limit, disabled, or pool cap) is detected or returned by the API. */
  onLimitReached?: (info: OrrenLimitEventInfo) => void;
  /** Invoked specifically when the end user's quota/credits are exhausted. */
  onQuotaExceeded?: (info: OrrenLimitEventInfo) => void;
  /** Invoked specifically when the end user is rate-limited. */
  onRateLimited?: (info: OrrenLimitEventInfo) => void;
  /** Invoked specifically when the end user's account is disabled. */
  onUserDisabled?: (info: OrrenLimitEventInfo) => void;
  /** Invoked when the end user clicks the CTA button inside the default limit banner. */
  onLimitCtaClick?: (info: OrrenLimitEventInfo) => void;
  /** Optional custom renderer replacing the built-in limit/upgrade banner when blocked. */
  renderLimitState?: (info: OrrenLimitEventInfo) => React.ReactNode;
}

export interface OrrenContextValue {
  mode: "live" | "preview";
  readOnly: boolean;
  config: OrrenEmbedConfig;
  agents: OrrenAgentInfo[];
  selectedAgentId: string | null;
  selectedAgent: OrrenAgentInfo | null;
  switchingAgent: boolean;
  resolvedAgent: { name: string; avatarUrl?: string };
  resolvedUser: { name: string; avatarUrl?: string };
  sessions: OrrenSession[];
  sessionsLoading: boolean;
  sessionsHasMore: boolean;
  sessionsLoadingMore: boolean;
  loadMoreSessions: () => Promise<void>;
  archivedSessions: OrrenSession[];
  archivedSessionsExpanded: boolean;
  archivedSessionsLoading: boolean;
  archivedSessionsLoadingMore: boolean;
  archivedSessionsHasMore: boolean;
  showArchivedSessions: () => Promise<void>;
  hideArchivedSessions: () => void;
  loadMoreArchivedSessions: () => Promise<void>;
  sessionSearch: string;
  setSessionSearch: (q: string) => void;
  sessionArchiveFilter: OrrenSessionArchiveFilter;
  setSessionArchiveFilter: (filter: OrrenSessionArchiveFilter) => void;
  archivingSessionId: string | null;
  activeSessionId: string | null;
  activeSession: OrrenSession | null;
  activeAgentVersion: { _id: string; versionNumber: number; model: string } | null;
  steps: OrrenStep[];
  stepsLoading: boolean;
  isRunning: boolean;
  isCompacting: boolean;
  streamingThinking: string;
  streamingText: string;
  liveTools: OrrenLiveToolCall[];
  pendingApprovals: OrrenToolApprovalRecord[];
  resolvingApprovalId: string | null;
  pendingQuestions: OrrenUserQuestionRecord[];
  resolvingQuestionId: string | null;
  sessionFeedbackList: OrrenFeedbackRecord[];
  sessionFeedback: OrrenFeedbackRecord | null;
  messageFeedbackByStepId: Record<string, OrrenFeedbackRecord>;
  submittingFeedbackKey: string | null;
  toolApprovalPreferences: OrrenToolApprovalPreference[];
  toolApprovalPreferencesLoading: boolean;
  revokingPreferenceId: string | null;
  isAnonymousUser: boolean;
  pendingAttachments: OrrenUploadedFile[];
  sessionFiles: OrrenUploadedFile[];
  uploadingFile: boolean;
  taskPlan: OrrenTaskPlan | null;
  messageQueue: OrrenMessageQueueState;
  queueBusy: boolean;
  editingQueuedMessage: OrrenQueuedMessage | null;
  midRunDefaultOverride: OrrenDefaultMidRunBehavior | null;
  setMidRunDefaultOverride: (mode: OrrenDefaultMidRunBehavior | null) => void;
  error: string | null;
  clearError: () => void;
  refreshSessions: () => Promise<void>;
  refreshActiveSession: () => Promise<void>;
  selectSession: (sessionId: string) => Promise<void>;
  selectAgent: (agentId: string) => Promise<void>;
  createNewSession: (
    overrides?: CreateSessionOverrides
  ) => Promise<OrrenSession | null>;
  beginDraft: () => void;
  sendFirstMessage: (text: string, files: File[], overrides?: CreateSessionOverrides) => Promise<void>;
  sendMessage: (
    content: string,
    options?: { midRunAction?: OrrenDefaultMidRunBehavior }
  ) => Promise<void>;
  steer: (content: string) => Promise<void>;
  enqueueMessage: (content: string, fileIds?: string[]) => Promise<void>;
  startEditingQueuedMessage: (item: OrrenQueuedMessage) => Promise<void>;
  saveEditingQueuedMessage: (
    content: string,
    fileIds?: string[]
  ) => Promise<void>;
  cancelEditingQueuedMessage: () => Promise<void>;
  updateQueuedMessage: (
    itemId: string,
    content: string,
    fileIds?: string[]
  ) => Promise<void>;
  deleteQueuedMessage: (itemId: string) => Promise<void>;
  clearMessageQueue: () => Promise<void>;
  reorderMessageQueue: (itemIds: string[]) => Promise<void>;
  pauseMessageQueue: (reason?: OrrenQueuePauseReason) => Promise<void>;
  resumeMessageQueue: () => Promise<void>;
  sendQueuedMessageNow: (itemId: string) => Promise<void>;
  cancel: () => Promise<void>;
  compactSession: (customInstructions?: string) => Promise<void>;
  pauseSession: () => Promise<void>;
  archiveSession: (sessionId: string) => Promise<OrrenSession | null>;
  unarchiveSession: (sessionId: string) => Promise<OrrenSession | null>;
  updateMcpPlaceholders: (
    placeholders: Record<string, string>,
    mode?: "merge" | "replace"
  ) => Promise<void>;
  updateCliPlaceholders: (
    placeholders: Record<string, string>,
    mode?: "merge" | "replace"
  ) => Promise<void>;
  updateSessionContext: (
    context: OrrenCustomContext | null,
    options?: { merge?: boolean }
  ) => Promise<void>;
  refreshMcpConnectLink: (
    mcpServerId: string
  ) => Promise<{ connectUrl: string; expiresAt?: number } | null>;
  uploadAttachment: (file: File) => Promise<void>;
  removeAttachment: (fileId: string) => Promise<void>;
  refreshSessionFiles: () => Promise<void>;
  deleteSessionFile: (fileId: string) => Promise<void>;
  downloadSessionFile: (fileId: string, filename: string) => Promise<void>;
  resolveToolApproval: (
    approvalId: string,
    payload: {
      decision: OrrenToolApprovalDecision;
      scope?: OrrenToolApprovalScope;
      reason?: string;
    }
  ) => Promise<void>;
  resolveUserQuestion: (
    questionId: string,
    payload: {
      action: "answer" | "dismiss";
      answers?: OrrenUserQuestionAnswerItem[];
      feedback?: {
        rating: OrrenFeedbackRating;
        comment?: string;
        category?: string;
      };
    }
  ) => Promise<void>;
  submitFeedback: (payload: {
    scope: OrrenFeedbackScope;
    rating: OrrenFeedbackRating;
    stepId?: string;
    comment?: string;
    category?: string;
    source?: OrrenFeedbackSource;
    requestId?: string;
    questionId?: string;
  }) => Promise<OrrenFeedbackRecord | null>;
  deleteFeedback: (feedbackId: string) => Promise<void>;
  refreshToolApprovalPreferences: () => Promise<void>;
  revokeToolApprovalPreference: (preferenceId: string) => Promise<void>;
  getMemoryOverview: () => Promise<OrrenMemoryOverview>;
  listMemoryFiles: (
    scope: OrrenMemoryScope,
    agentId?: string
  ) => Promise<OrrenMemoryFileList>;
  readMemoryFile: (
    scope: OrrenMemoryScope,
    path: string,
    agentId?: string
  ) => Promise<{ file: OrrenMemoryFileContent }>;
  writeMemoryFile: (payload: {
    scope: OrrenMemoryScope;
    agentId?: string;
    path: string;
    content: string;
  }) => Promise<{
    scope: OrrenMemoryScope;
    agentId: string | null;
    path: string;
    byteSize: number;
    lineCount: number;
    usedBytes: number;
    limitBytes: number;
    fileCount: number;
    maxFiles: number;
    updatedAt: number;
  }>;
  deleteMemoryFile: (
    scope: OrrenMemoryScope,
    options: { path?: string; agentId?: string; clearAll?: boolean }
  ) => Promise<{ deleted?: boolean; deletedCount?: number; freedBytes: number }>;
  simulateStream: () => void;
  /** Persistent 1:1 agent sessions & shared per-user cloud computer API */
  persistentMode: boolean;
  persistentThreads: OrrenPersistentAgentThread[];
  availablePersistentAgents: OrrenPersistentAvailableAgent[];
  persistentAllowedEnvironments: string[];
  persistentCanSwitchEnvironment: boolean;
  persistentComputer: OrrenUserComputerStatus;
  persistentLoading: boolean;
  openingPersistentAgentId: string | null;
  computerActionBusy: boolean;
  activePersistentThread: OrrenPersistentAgentThread | null;
  computerViewerOpen: boolean;
  setComputerViewerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  themeCssVars: React.CSSProperties;
  refreshPersistentAgents: () => Promise<void>;
  openPersistentAgent: (
    agentId: string,
    environment?: string
  ) => Promise<OrrenSession | null>;
  switchPersistentEnvironment: (
    agentId: string,
    environment: string
  ) => Promise<void>;
  hidePersistentAgent: (agentId: string) => Promise<void>;
  resetPersistentAgent: (agentId: string) => Promise<OrrenSession | null>;
  wakeComputer: (agentId?: string) => Promise<void>;
  pauseComputer: () => Promise<void>;
  resetComputer: () => Promise<void>;
  createDisplayTicket: (
    agentId: string
  ) => Promise<{ ticket: OrrenDisplayStreamTicket; wsUrl: string } | null>;
  /** Authenticated image preview URL cache & message-scoped gallery lightbox */
  filePreviewUrls: Record<string, string>;
  filePreviewErrors: Record<string, boolean>;
  requestFilePreviewUrl: (fileId: string) => Promise<string | null>;
  galleryState: { images: OrrenGalleryImage[]; index: number } | null;
  openImageGallery: (images: OrrenGalleryImage[], initialIndex?: number) => void;
  closeImageGallery: () => void;
  setGalleryIndex: (index: number) => void;
  /** Lookup map of known agent IDs to display names (used to enrich tool call labels). */
  agentNamesById: Record<string, string>;
  /** Optional custom formatter for tool call display labels. */
  formatToolCall?: OrrenToolCallFormatter;
  /** Live OrrenRestClient instance (used by Artifacts panel/collection primitives). */
  client: OrrenRestClient | null;
  /** Active artifact currently open in the right-side co-authoring panel. */
  activeArtifactId: string | null;
  /** Counter incremented when chat SSE reports an agent artifact edit or comment reply. */
  artifactRefreshSignal: number;
  /** Explicit opens restore minimized panels without interrupting edits on background refresh. */
  artifactOpenSignal?: number;
  openArtifact: (artifactId: string) => void;
  closeArtifact: () => void;
  /** Active database & table currently open in the right-side Database panel. */
  activeDatabaseId: string | null;
  activeTableId: string | null;
  databaseRefreshSignal: number;
  databaseOpenSignal: number;
  openDatabase: (databaseId: string, tableId?: string | null) => void;
  closeDatabase: () => void;
  sendArtifactCommentsToAgent: (payload: {
    artifact: import("../types").OrrenArtifactDetail;
    comments: import("../types").OrrenArtifactComment[];
    instruction?: string;
  }) => Promise<void>;
  /** Live proactive & reactive end-user quota, rate-limit, and disabled status. */
  endUserStatus: OrrenEndUserStatus | null;
  limitError: OrrenLimitEventInfo | null;
  refreshEndUserStatus: () => Promise<OrrenEndUserStatus | null>;
  renderLimitState?: (info: OrrenLimitEventInfo) => React.ReactNode;
  onLimitCtaClick?: (info: OrrenLimitEventInfo) => void;
}

const OrrenContext = createContext<OrrenContextValue | null>(null);

const EMPTY_MESSAGE_QUEUE: OrrenMessageQueueState = {
  paused: false,
  pauseReason: null,
  items: [],
};

export function mergeOrrenConfig(
  partial?: Partial<OrrenEmbedConfig>
): OrrenEmbedConfig {
  if (!partial) return DEFAULT_ORREN_EMBED_CONFIG;
  const hasPartialBehavior = Boolean(partial.behavior);
  const legacySteerAndCancel =
    partial.behavior?.allowSteerAndCancel ??
    DEFAULT_ORREN_EMBED_CONFIG.behavior.allowSteerAndCancel;
  return {
    theme: {
      ...DEFAULT_ORREN_EMBED_CONFIG.theme,
      ...(partial.theme ?? {}),
      colors: {
        ...DEFAULT_ORREN_EMBED_CONFIG.theme.colors,
        ...(partial.theme?.colors ?? {}),
      },
    },
    layout: {
      ...DEFAULT_ORREN_EMBED_CONFIG.layout,
      ...(partial.layout ?? {}),
    },
    behavior: {
      ...DEFAULT_ORREN_EMBED_CONFIG.behavior,
      ...(partial.behavior ?? {}),
      allowCancel:
        partial.behavior?.allowCancel ??
        (hasPartialBehavior
          ? legacySteerAndCancel
          : DEFAULT_ORREN_EMBED_CONFIG.behavior.allowCancel),
      allowSteer:
        partial.behavior?.allowSteer ??
        (hasPartialBehavior
          ? legacySteerAndCancel
          : DEFAULT_ORREN_EMBED_CONFIG.behavior.allowSteer),
      allowMessageQueue:
        partial.behavior?.allowMessageQueue ??
        (hasPartialBehavior
          ? false
          : DEFAULT_ORREN_EMBED_CONFIG.behavior.allowMessageQueue),
      defaultMidRunBehavior:
        partial.behavior?.defaultMidRunBehavior ??
        DEFAULT_ORREN_EMBED_CONFIG.behavior.defaultMidRunBehavior,
    },
    identity: {
      ...DEFAULT_ORREN_EMBED_CONFIG.identity,
      ...(partial.identity ?? {}),
    },
    ...(partial.limitUi ? { limitUi: { ...partial.limitUi } } : {}),
  };
}

export function OrrenProvider({
  children,
  mode = "live",
  gatewayUrl,
  proxyUrl,
  getClientToken,
  authToken,
  publicEmbedId,
  organizationId,
  agentId,
  agents: suppliedAgents,
  listSessionsAllAgents = false,
  readOnly = false,
  environment,
  environmentId,
  branchId,
  versionId,
  userId,
  traceparent,
  tracestate,
  getTraceHeaders,
  initialSessionId,
  initialArtifactId,
  liveSessions,
  liveSessionsHasMore = false,
  liveSessionsLoadingMore = false,
  onLoadMoreLiveSessions,
  initialTranscript,
  config: partialConfig,
  agent: agentOverride,
  user: userOverride,
  className,
  onSessionChange,
  onAgentChange,
  persistentMode = false,
  livePersistentPayload,
  onSelectPersistentAgent,
  onGalleryOpenChange,
  clientContext,
  getTurnContext,
  sessionContext,
  turnContext,
  formatToolCall,
  onLimitReached,
  onQuotaExceeded,
  onRateLimited,
  onUserDisabled,
  onLimitCtaClick,
  renderLimitState,
}: OrrenProviderProps) {
  const config = useMemo(() => {
    const merged = mergeOrrenConfig(partialConfig);
    if (!persistentMode) return merged;
    return {
      ...merged,
      behavior: {
        ...merged.behavior,
        tokenUsageDisplay: "hidden" as const,
      },
    };
  }, [partialConfig, persistentMode]);

  const clientContextRef = useRef(clientContext);
  clientContextRef.current = clientContext;
  const getTurnContextRef = useRef(getTurnContext);
  getTurnContextRef.current = getTurnContext;
  const sessionContextRef = useRef(sessionContext);
  sessionContextRef.current = sessionContext;
  const turnContextRef = useRef(turnContext);
  turnContextRef.current = turnContext;

  const resolveOutgoingContexts = useCallback(async (): Promise<{
    clientContext?: OrrenCustomContext;
    turnContext?: OrrenCustomContext;
  }> => {
    const out: {
      clientContext?: OrrenCustomContext;
      turnContext?: OrrenCustomContext;
    } = {};
    const allowClient =
      config.behavior.allowClientContext !== undefined
        ? config.behavior.allowClientContext
        : !publicEmbedId;
    if (allowClient) {
      let resolvedClient = clientContextRef.current;
      if (getTurnContextRef.current) {
        try {
          const dynamicVal = await getTurnContextRef.current();
          if (dynamicVal !== undefined) {
            resolvedClient = dynamicVal;
          }
        } catch {
          // Ignore callback errors and fall back to static clientContext
        }
      }
      if (resolvedClient !== undefined && resolvedClient !== null) {
        out.clientContext = resolvedClient;
      }
    }
    const serverTurn = turnContextRef.current;
    if (serverTurn !== undefined && serverTurn !== null) {
      out.turnContext = serverTurn;
    }
    return out;
  }, [config.behavior.allowClientContext, publicEmbedId]);

  const [fetchedAgents, setFetchedAgents] = useState<OrrenAgentInfo[]>([]);
  const agents = useMemo<OrrenAgentInfo[]>(() => {
    if (suppliedAgents && suppliedAgents.length > 0) return suppliedAgents;
    if (mode === "preview") return ORREN_SAMPLE_AGENTS;
    return fetchedAgents;
  }, [fetchedAgents, mode, suppliedAgents]);

  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(
    () => agentId || suppliedAgents?.[0]?._id || (mode === "preview" ? ORREN_SAMPLE_AGENTS[0]!._id : null)
  );
  const [activeArtifactId, setActiveArtifactId] = useState<string | null>(
    () => initialArtifactId ?? null
  );
  const [artifactOpenSignal, setArtifactOpenSignal] = useState(0);
  const [artifactRefreshSignal, setArtifactRefreshSignal] = useState(0);
  const activeArtifactIdRef = useRef<string | null>(activeArtifactId);
  activeArtifactIdRef.current = activeArtifactId;

  const [activeDatabaseId, setActiveDatabaseId] = useState<string | null>(null);
  const [activeTableId, setActiveTableId] = useState<string | null>(null);
  const [databaseOpenSignal, setDatabaseOpenSignal] = useState(0);
  const [databaseRefreshSignal, setDatabaseRefreshSignal] = useState(0);
  const activeDatabaseIdRef = useRef<string | null>(activeDatabaseId);
  activeDatabaseIdRef.current = activeDatabaseId;
  const activeTableIdRef = useRef<string | null>(activeTableId);
  activeTableIdRef.current = activeTableId;

  const openDatabase = useCallback(
    (databaseId: string, tableId?: string | null) => {
      setDatabaseOpenSignal((n) => n + 1);
      setActiveDatabaseId(databaseId);
      setActiveTableId(tableId ?? null);
    },
    []
  );

  const closeDatabase = useCallback(() => {
    setActiveDatabaseId(null);
    setActiveTableId(null);
  }, []);

  useEffect(() => {
    if (initialArtifactId) {
      setActiveArtifactId(initialArtifactId);
    }
  }, [initialArtifactId]);

  const openArtifact = useCallback((artifactId: string) => {
    setArtifactOpenSignal((n) => n + 1);
    setActiveArtifactId(artifactId);
  }, []);

  const closeArtifact = useCallback(() => {
    setActiveArtifactId(null);
  }, []);
  const [switchingAgent, setSwitchingAgent] = useState(false);
  const persistentPayloadRef = useRef<OrrenPersistentListPayload | null>(
    livePersistentPayload ?? null
  );

  const effectiveSelectedAgentId = useMemo(() => {
    if (selectedAgentId && agents.some((a) => a._id === selectedAgentId)) {
      return selectedAgentId;
    }
    if (agentId && agents.some((a) => a._id === agentId)) {
      return agentId;
    }
    return agents[0]?._id ?? agentId ?? null;
  }, [agentId, agents, selectedAgentId]);

  const selectedAgent = useMemo(
    () => agents.find((a) => a._id === effectiveSelectedAgentId) ?? null,
    [agents, effectiveSelectedAgentId]
  );

  const clientRef = useRef<OrrenRestClient | null>(null);
  if (!clientRef.current) {
    clientRef.current = new OrrenRestClient({
      gatewayUrl,
      proxyUrl,
      getClientToken,
      authToken,
      publicEmbedId,
      organizationId,
      agentId: effectiveSelectedAgentId ?? undefined,
      listSessionsAllAgents,
      environment,
      environmentId,
      branchId,
      versionId,
      userId,
      traceparent,
      tracestate,
      getTraceHeaders,
    });
  }

  useEffect(() => {
    clientRef.current?.updateOptions({
      gatewayUrl,
      proxyUrl,
      getClientToken,
      authToken,
      publicEmbedId,
      organizationId,
      agentId: effectiveSelectedAgentId ?? undefined,
      listSessionsAllAgents,
      environment,
      environmentId,
      branchId,
      versionId,
      userId,
      traceparent,
      tracestate,
      getTraceHeaders,
    });
  }, [
    gatewayUrl,
    proxyUrl,
    getClientToken,
    authToken,
    publicEmbedId,
    organizationId,
    effectiveSelectedAgentId,
    listSessionsAllAgents,
    environment,
    environmentId,
    branchId,
    versionId,
    userId,
    traceparent,
    tracestate,
    getTraceHeaders,
  ]);

  const [previewAllSessions, setPreviewAllSessions] = useState<OrrenSession[]>(
    () => [...ORREN_SAMPLE_SESSIONS]
  );
  const [seed] = useState(() =>
    mode === "live" && initialTranscript && initialTranscript.session._id === initialSessionId
      ? { transcript: initialTranscript, organizationId }
      : undefined
  );
  const SESSIONS_PAGE_SIZE = 25;
  const [gatewaySessions, setSessions] = useState<OrrenSession[]>(() =>
    mode === "preview" ? ORREN_SAMPLE_SESSIONS.slice(0, SESSIONS_PAGE_SIZE) : []
  );
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsLoadingMore, setSessionsLoadingMore] = useState(false);
  const [sessionsNextCursor, setSessionsNextCursor] = useState<string | null>(null);
  const [gatewaySessionsHasMore, setGatewaySessionsHasMore] = useState(false);
  const [previewActiveLimit, setPreviewActiveLimit] = useState(SESSIONS_PAGE_SIZE);
  const [archivedSessions, setArchivedSessions] = useState<OrrenSession[]>([]);
  const [archivedSessionsExpanded, setArchivedSessionsExpanded] = useState(false);
  const [archivedSessionsLoading, setArchivedSessionsLoading] = useState(false);
  const [archivedSessionsLoadingMore, setArchivedSessionsLoadingMore] = useState(false);
  const [archivedNextCursor, setArchivedNextCursor] = useState<string | null>(null);
  const [archivedSessionsHasMore, setArchivedSessionsHasMore] = useState(false);
  const [previewArchivedLimit, setPreviewArchivedLimit] = useState(SESSIONS_PAGE_SIZE);
  const [sessionSearch, setSessionSearch] = useState("");
  const [sessionArchiveFilter, setSessionArchiveFilter] =
    useState<OrrenSessionArchiveFilter>("active");
  const hasHostList = mode === "live" && sessionArchiveFilter === "active" && !sessionSearch.trim() && liveSessions !== undefined;
  const sessions = hasHostList && liveSessions ? liveSessions : gatewaySessions;
  const sessionsHasMore = hasHostList ? Boolean(liveSessionsHasMore) : gatewaySessionsHasMore;
  const effectiveSessionsLoadingMore = hasHostList ? Boolean(liveSessionsLoadingMore) : sessionsLoadingMore;
  const [archivingSessionId, setArchivingSessionId] = useState<string | null>(
    null
  );
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() =>
    mode === "preview"
      ? ORREN_SAMPLE_SESSIONS[0]?._id ?? null
      : initialSessionId ?? null
  );
  const [activeSessionDoc, setActiveSessionDoc] = useState<OrrenSession | null>(
    () => (mode === "preview" ? ORREN_SAMPLE_SESSIONS[0] ?? null : seed?.transcript?.session ?? null)
  );
  const [activeAgentVersion, setActiveAgentVersion] = useState<{
    _id: string;
    versionNumber: number;
    model: string;
  } | null>(null);
  const [computerViewerOpen, setComputerViewerOpen] = useState(false);
  const [steps, setSteps] = useState<OrrenStep[]>(() =>
    mode === "preview"
      ? ORREN_SAMPLE_STEPS_BY_SESSION[ORREN_SAMPLE_SESSIONS[0]!._id] ?? []
      : seed?.transcript?.steps ?? []
  );
  const [previewStepsMap, setPreviewStepsMap] = useState<
    Record<string, OrrenStep[]>
  >(() => ({ ...ORREN_SAMPLE_STEPS_BY_SESSION }));
  const [stepsLoading, setStepsLoading] = useState(false);

  const [isRunning, setIsRunning] = useState(false);
  const [isCompacting, setIsCompacting] = useState(false);
  const [streamingThinking, setStreamingThinking] = useState("");
  const [streamingText, setStreamingText] = useState("");
  const [liveTools, setLiveTools] = useState<OrrenLiveToolCall[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<
    OrrenToolApprovalRecord[]
  >([]);
  const [resolvingApprovalId, setResolvingApprovalId] = useState<string | null>(
    null
  );
  const [pendingQuestions, setPendingQuestions] = useState<
    OrrenUserQuestionRecord[]
  >([]);
  const [resolvingQuestionId, setResolvingQuestionId] = useState<string | null>(
    null
  );
  const [sessionFeedbackList, setSessionFeedbackList] = useState<
    OrrenFeedbackRecord[]
  >([]);
  const [submittingFeedbackKey, setSubmittingFeedbackKey] = useState<
    string | null
  >(null);
  const [toolApprovalPreferences, setToolApprovalPreferences] = useState<
    OrrenToolApprovalPreference[]
  >([]);
  const [toolApprovalPreferencesLoading, setToolApprovalPreferencesLoading] =
    useState(false);
  const [revokingPreferenceId, setRevokingPreferenceId] = useState<
    string | null
  >(null);
  const [pendingAttachments, setPendingAttachments] = useState<
    OrrenUploadedFile[]
  >([]);
  const [sessionFiles, setSessionFiles] = useState<OrrenUploadedFile[]>([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [previewQueueMap, setPreviewQueueMap] = useState<
    Record<string, OrrenMessageQueueState>
  >(() => ({
    sample_session_1: {
      paused: false,
      pauseReason: null,
      items: ORREN_SAMPLE_QUEUED_MESSAGES.map((item) => ({ ...item })),
    },
  }));
  const [messageQueue, setMessageQueue] = useState<OrrenMessageQueueState>(() =>
    mode === "preview"
      ? {
          paused: false,
          pauseReason: null,
          items: ORREN_SAMPLE_QUEUED_MESSAGES.map((item) => ({ ...item })),
        }
      : EMPTY_MESSAGE_QUEUE
  );
  const [queueBusy, setQueueBusy] = useState(false);
  const [editingQueuedMessage, setEditingQueuedMessage] =
    useState<OrrenQueuedMessage | null>(null);
  const [midRunDefaultOverride, setMidRunDefaultOverride] =
    useState<OrrenDefaultMidRunBehavior | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [endUserStatus, setEndUserStatus] = useState<OrrenEndUserStatus | null>(
    null
  );
  const [limitError, setLimitError] = useState<OrrenLimitEventInfo | null>(null);

  const onLimitReachedRef = useRef(onLimitReached);
  onLimitReachedRef.current = onLimitReached;
  const onQuotaExceededRef = useRef(onQuotaExceeded);
  onQuotaExceededRef.current = onQuotaExceeded;
  const onRateLimitedRef = useRef(onRateLimited);
  onRateLimitedRef.current = onRateLimited;
  const onUserDisabledRef = useRef(onUserDisabled);
  onUserDisabledRef.current = onUserDisabled;

  const emitLimitEvent = useCallback((info: OrrenLimitEventInfo) => {
    setLimitError(info);
    onLimitReachedRef.current?.(info);
    if (info.code === "end_user_quota_exceeded") {
      onQuotaExceededRef.current?.(info);
    } else if (info.code === "end_user_rate_limited") {
      onRateLimitedRef.current?.(info);
    } else if (info.code === "end_user_disabled") {
      onUserDisabledRef.current?.(info);
    }
  }, []);

  const refreshEndUserStatus = useCallback(async (): Promise<OrrenEndUserStatus | null> => {
    if (mode !== "live" || !clientRef.current) return null;
    try {
      const next = await clientRef.current.getEndUserStatus();
      setEndUserStatus(next);
      if (!next.allowed && next.code) {
        emitLimitEvent({
          code: next.code,
          status: next.status,
          message: next.message || "Usage limit reached.",
          reason: next.reason ?? null,
          readOnly: next.readOnly,
          blockReadAccess: next.blockReadAccess,
          retryAfterSeconds: next.rateLimit?.retryAfterSeconds ?? null,
          quota: next.quota,
          rateLimit: next.rateLimit ?? null,
          endUserStatus: next,
        });
      } else {
        setLimitError(null);
      }
      return next;
    } catch {
      return null;
    }
  }, [emitLimitEvent, mode]);

  useEffect(() => {
    if (mode !== "live") return;
    if (!authToken && !getClientToken && !proxyUrl && !publicEmbedId) return;
    void refreshEndUserStatus();
  }, [authToken, getClientToken, mode, proxyUrl, publicEmbedId, refreshEndUserStatus]);

  const abortRef = useRef<AbortController | null>(null);
  // Invalidate outstanding reads when a different session takes ownership.
  const sessionEpoch = useRef(0);
  const simTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const pendingNextRunIdRef = useRef<string | null>(null);
  const pausedByEditRef = useRef(false);
  const previewQueueMapRef = useRef(previewQueueMap);
  useEffect(() => {
    previewQueueMapRef.current = previewQueueMap;
  }, [previewQueueMap]);
  const runPreviewSimulationRef = useRef<((userPrompt?: string) => void) | null>(null);

  const clearSimTimers = useCallback(() => {
    for (const t of simTimersRef.current) clearTimeout(t);
    simTimersRef.current = [];
  }, []);

  const resetStreamingState = useCallback(() => {
    sessionEpoch.current++;
    setStepsLoading(false);
    abortRef.current?.abort();
    abortRef.current = null;
    clearSimTimers();
    setIsRunning(false);
    setIsCompacting(false);
    setStreamingThinking("");
    setStreamingText("");
    setLiveTools([]);
    setPendingApprovals([]);
    setResolvingApprovalId(null);
    pendingNextRunIdRef.current = null;
    pausedByEditRef.current = false;
    setEditingQueuedMessage(null);
    setPendingQuestions([]);
    setResolvingQuestionId(null);
  }, [clearSimTimers]);

  useEffect(() => {
    return () => {
      sessionEpoch.current++;
      abortRef.current?.abort();
      clearSimTimers();
    };
  }, [clearSimTimers]);

  const hasLiveCredentials = Boolean(
    proxyUrl || getClientToken || authToken || publicEmbedId
  );

  // Auto-fetch available agents in live mode when not explicitly supplied
  useEffect(() => {
    if (mode !== "live" || !hasLiveCredentials) return;
    if (suppliedAgents && suppliedAgents.length > 0) return;
    let cancelled = false;
    void clientRef.current
      ?.listAgents()
      .then((res) => {
        if (!cancelled && Array.isArray(res.agents)) {
          setFetchedAgents(res.agents);
        }
      })
      .catch(() => {
        // Silently ignore if backend proxy does not expose /agents
      });
    return () => {
      cancelled = true;
    };
  }, [hasLiveCredentials, mode, suppliedAgents, authToken, publicEmbedId, proxyUrl, organizationId]);

  const handleStreamEvent = useCallback((ev: OrrenStreamEvent) => {
    if (ev.type === "thinking_delta" && typeof ev.delta === "string") {
      setStreamingThinking((prev) => prev + ev.delta);
    } else if (ev.type === "text_delta" && typeof ev.delta === "string") {
      setStreamingText((prev) => prev + ev.delta);
    } else if (ev.type === "tool_start") {
      const now = Date.now();
      setLiveTools((prev) => [
        ...prev.filter((t) => t.toolCallId !== ev.toolCallId),
        {
          toolCallId: ev.toolCallId || `tc_${now}`,
          toolName: ev.toolName || "tool",
          args: ev.args || {},
          mcpServerId: ev.mcpServerId,
          mcpServerName: ev.mcpServerName,
          startedAt: now,
          done: false,
        },
      ]);
    } else if (ev.type === "tool_end") {
      const finishedAt = Date.now();
      setLiveTools((prev) =>
        prev.map((t) =>
          t.toolCallId === ev.toolCallId
            ? {
                ...t,
                result: ev.result,
                isError: ev.isError,
                durationMs:
                  ev.durationMs ??
                  (t.startedAt ? Math.max(0, finishedAt - t.startedAt) : t.durationMs),
                finishedAt,
                approvalId: ev.approvalId ?? t.approvalId,
                approvalStatus: ev.approvalStatus ?? t.approvalStatus,
                approvalScope: ev.approvalScope ?? t.approvalScope,
                approvalReason: ev.approvalReason ?? t.approvalReason,
                approvalResolution:
                  ev.approvalResolution ?? t.approvalResolution,
                mcpServerId: ev.mcpServerId ?? t.mcpServerId,
                mcpServerName: ev.mcpServerName ?? t.mcpServerName,
                delegationMode: ev.delegationMode ?? t.delegationMode,
                delegationDepth: ev.delegationDepth ?? t.delegationDepth,
                subagentAlias: ev.subagentAlias ?? t.subagentAlias,
                delegatedAgentId: ev.delegatedAgentId ?? t.delegatedAgentId,
                delegatedAgentName: ev.delegatedAgentName ?? t.delegatedAgentName,
                delegatedVersionNumber:
                  ev.delegatedVersionNumber ?? t.delegatedVersionNumber,
                delegatedModel: ev.delegatedModel ?? t.delegatedModel,
                delegationReason: ev.delegationReason ?? t.delegationReason,
                delegatedTokens: ev.delegatedTokens ?? t.delegatedTokens,
                done: true,
              }
            : t
        )
      );
      setSteps((prev) =>
        prev.some((s) => s.toolCallId === ev.toolCallId)
          ? prev.map((s) =>
              s.toolCallId === ev.toolCallId
                ? {
                    ...s,
                    toolResult: ev.result ?? s.toolResult,
                    isError: ev.isError ?? s.isError,
                    approvalId: ev.approvalId ?? s.approvalId,
                    approvalStatus: ev.approvalStatus ?? s.approvalStatus,
                    approvalScope: ev.approvalScope ?? s.approvalScope,
                    approvalReason: ev.approvalReason ?? s.approvalReason,
                    approvalResolution:
                      ev.approvalResolution ?? s.approvalResolution,
                    mcpServerId: ev.mcpServerId ?? s.mcpServerId,
                    mcpServerName: ev.mcpServerName ?? s.mcpServerName,
                    delegationMode: ev.delegationMode ?? s.delegationMode,
                    delegationDepth: ev.delegationDepth ?? s.delegationDepth,
                    subagentAlias: ev.subagentAlias ?? s.subagentAlias,
                    delegatedAgentId: ev.delegatedAgentId ?? s.delegatedAgentId,
                    delegatedAgentName: ev.delegatedAgentName ?? s.delegatedAgentName,
                    delegatedVersionNumber:
                      ev.delegatedVersionNumber ?? s.delegatedVersionNumber,
                    delegatedModel: ev.delegatedModel ?? s.delegatedModel,
                    delegationReason: ev.delegationReason ?? s.delegationReason,
                    delegatedTokens: ev.delegatedTokens ?? s.delegatedTokens,
                  }
                : s
            )
          : prev
      );
    } else if (ev.type === "subagent_start" && ev.toolCallId) {
      setLiveTools((prev) =>
        prev.map((t) =>
          t.toolCallId === ev.toolCallId
            ? {
                ...t,
                delegationMode: "tool",
                delegationDepth: ev.depth ?? t.delegationDepth,
                subagentAlias: ev.alias ?? t.subagentAlias,
                delegatedAgentId: ev.agentId ?? t.delegatedAgentId,
                delegatedAgentName: ev.agentName ?? t.delegatedAgentName,
                delegatedVersionNumber:
                  ev.versionNumber ?? t.delegatedVersionNumber,
                delegatedModel: ev.model ?? t.delegatedModel,
              }
            : t
        )
      );
    } else if (ev.type === "subagent_end" && ev.toolCallId) {
      setLiveTools((prev) =>
        prev.map((t) =>
          t.toolCallId === ev.toolCallId
            ? {
                ...t,
                durationMs: ev.durationMs ?? t.durationMs,
                delegatedTokens: ev.totalTokens ?? t.delegatedTokens,
                isError: ev.isError ?? t.isError,
              }
            : t
        )
      );
    } else if (ev.type === "tool_approval_required" && ev.approval) {
      const appr = ev.approval;
      setPendingApprovals((prev) => [
        ...prev.filter((a) => a.approvalId !== appr.approvalId),
        appr,
      ]);
      setActiveSessionDoc((prev) =>
        prev ? { ...prev, status: "waiting_for_approval" } : prev
      );
      setLiveTools((prev) => {
        const exists = prev.some((t) => t.toolCallId === appr.toolCallId);
        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = JSON.parse(appr.toolArgs || "{}") as Record<
            string,
            unknown
          >;
        } catch {}
        if (exists) {
          return prev.map((t) =>
            t.toolCallId === appr.toolCallId
              ? {
                  ...t,
                  approvalId: appr.approvalId,
                  approvalStatus: "pending",
                  mcpServerId: appr.mcpServerId ?? undefined,
                  mcpServerName: appr.serverName ?? undefined,
                  done: false,
                }
              : t
          );
        }
        return [
          ...prev,
          {
            toolCallId: appr.toolCallId,
            toolName: appr.qualifiedToolName,
            args: parsedArgs,
            approvalId: appr.approvalId,
            approvalStatus: "pending",
            mcpServerId: appr.mcpServerId ?? undefined,
            mcpServerName: appr.serverName ?? undefined,
            done: false,
          },
        ];
      });
    } else if (ev.type === "tool_approval_resolved" && ev.approval) {
      const appr = ev.approval;
      setPendingApprovals((prev) =>
        prev.filter((a) => a.approvalId !== appr.approvalId)
      );
      setLiveTools((prev) =>
        prev.map((t) =>
          t.toolCallId === appr.toolCallId
            ? {
                ...t,
                approvalId: appr.approvalId,
                approvalStatus: appr.status,
                approvalScope: appr.scope ?? undefined,
                approvalReason: appr.reason ?? undefined,
              }
            : t
        )
      );
    } else if (ev.type === "user_question_required" && ev.question) {
      const q = ev.question;
      setPendingQuestions((prev) => [
        ...prev.filter((item) => item.questionId !== q.questionId),
        q,
      ]);
      setActiveSessionDoc((prev) =>
        prev ? { ...prev, status: "waiting_for_input" } : prev
      );
      setLiveTools((prev) => {
        const exists = prev.some((t) => t.toolCallId === q.toolCallId);
        let parsedArgs: Record<string, unknown> = {};
        try {
          if (q.kind === "feedback_request" && q.feedbackPromptJson) {
            parsedArgs = JSON.parse(q.feedbackPromptJson) as Record<string, unknown>;
          } else if (q.questionsJson) {
            parsedArgs = { questions: JSON.parse(q.questionsJson) };
          }
        } catch {}
        if (exists) {
          return prev.map((t) =>
            t.toolCallId === q.toolCallId
              ? {
                  ...t,
                  questionId: q.questionId,
                  questionStatus: "pending",
                  done: false,
                }
              : t
          );
        }
        return [
          ...prev,
          {
            toolCallId: q.toolCallId,
            toolName: q.toolName,
            args: parsedArgs,
            questionId: q.questionId,
            questionStatus: "pending",
            mcpServerId: q.mcpServerId ?? undefined,
            mcpServerName: q.serverName ?? undefined,
            done: false,
          },
        ];
      });
    } else if (ev.type === "user_question_resolved" && ev.question) {
      const q = ev.question;
      setPendingQuestions((prev) =>
        prev.filter((item) => item.questionId !== q.questionId)
      );
      setLiveTools((prev) =>
        prev.map((t) =>
          t.toolCallId === q.toolCallId
            ? {
                ...t,
                questionId: q.questionId,
                questionStatus: q.status,
              }
            : t
        )
      );
      setSteps((prev) =>
        prev.map((s) =>
          s.toolCallId === q.toolCallId || s.questionId === q.questionId
            ? { ...s, questionId: q.questionId, questionStatus: q.status }
            : s
        )
      );
    } else if (ev.type === "feedback_updated" && ev.feedback) {
      const fb = ev.feedback;
      setSessionFeedbackList((prev) => {
        const exists = prev.some((item) => item.feedbackId === fb.feedbackId);
        return exists
          ? prev.map((item) => (item.feedbackId === fb.feedbackId ? fb : item))
          : [...prev, fb];
      });
    } else if (ev.type === "feedback_deleted" && ev.feedbackId) {
      setSessionFeedbackList((prev) =>
        prev.filter((item) => item.feedbackId !== ev.feedbackId)
      );
    } else if (ev.type === "session_status" && ev.status) {
      if (Array.isArray(ev.pendingApprovals)) {
        setPendingApprovals(ev.pendingApprovals);
      }
      if (Array.isArray(ev.pendingQuestions)) {
        setPendingQuestions(ev.pendingQuestions);
      }
      if (
        ev.status === "idle" ||
        ev.status === "running" ||
        ev.status === "waiting_for_approval" ||
        ev.status === "waiting_for_input" ||
        ev.status === "paused" ||
        ev.status === "error"
      ) {
        const nextStatus = ev.status;
        setActiveSessionDoc((prev) =>
          prev ? { ...prev, status: nextStatus } : prev
        );
      }
    } else if (ev.type === "plan_update") {
      const nextPlan = ev.taskPlan ?? null;
      setActiveSessionDoc((prev) =>
        prev ? { ...prev, taskPlan: nextPlan } : prev
      );
    } else if (ev.type === "artifact_event") {
      setArtifactRefreshSignal((n) => n + 1);
      if (
        ev.artifactId &&
        (ev.event === "created" || ev.event === "updated") &&
        ev.artifactType === "page"
      ) {
        setActiveArtifactId((curr) => curr ?? ev.artifactId ?? null);
      }
    } else if ((ev as { type?: string }).type === "database_event") {
      setDatabaseRefreshSignal((n) => n + 1);
      const dbEvt = (ev as {
        databaseEvent?: { databaseId?: string; tableId?: string; type?: string };
      }).databaseEvent;
      if (
        dbEvt?.databaseId &&
        (dbEvt.type === "table_created" ||
          dbEvt.type === "table_altered" ||
          dbEvt.type === "rows_changed")
      ) {
        setActiveDatabaseId((curr) => curr ?? dbEvt.databaseId ?? null);
        if (dbEvt.tableId) {
          setActiveTableId((curr) => curr ?? dbEvt.tableId ?? null);
        }
      }
    } else if (ev.type === "queue_updated" && ev.queue) {
      const nextQueue = ev.queue;
      setMessageQueue(nextQueue);
      setEditingQueuedMessage((curr) =>
        curr && !nextQueue.items.some((i) => i._id === curr._id) ? null : curr
      );
    } else if (ev.type === "queued_run_started") {
      if (ev.queue) {
        const nextQueue = ev.queue;
        setMessageQueue(nextQueue);
        setEditingQueuedMessage((curr) =>
          curr && !nextQueue.items.some((i) => i._id === curr._id) ? null : curr
        );
      }
      const nextRunId = ev.nextRunId ?? ev.runId;
      if (nextRunId) {
        pendingNextRunIdRef.current = nextRunId;
      }
    } else if (ev.type === "compaction_start") {
      setIsCompacting(true);
    } else if (ev.type === "compaction_end") {
      setIsCompacting(false);
    } else if (ev.type === "session_title_updated" && ev.title) {
      const nextTitle = ev.title;
      const targetSid = ev.sessionId;
      setActiveSessionDoc((prev) =>
        prev && (!targetSid || prev._id === targetSid)
          ? { ...prev, title: nextTitle }
          : prev
      );
      setSessions((prev) =>
        prev.map((s) =>
          !targetSid || s._id === targetSid ? { ...s, title: nextTitle } : s
        )
      );
    } else if (ev.type === "error") {
      setError(ev.message || "Agent execution failed.");
    }
  }, []);

  const refreshSessionFilesFor = useCallback(
    async (sessionId: string) => {
      if (mode !== "live" || !clientRef.current || !hasLiveCredentials) {
        setSessionFiles([]);
        return;
      }
      try {
        const res = await clientRef.current.listFiles(sessionId);
        setSessionFiles(res.files ?? []);
      } catch {
        setSessionFiles([]);
      }
    },
    [hasLiveCredentials, mode]
  );

  const loadSessionStepsRef = useRef<
    ((sessionId: string, attachIfRunning?: boolean, keepInitialSteps?: boolean) => Promise<void>) | null
  >(null);
  const refreshSessionsRef = useRef<(() => Promise<void>) | null>(null);

  const attachToRunStream = useCallback(
    async (sessionId: string, initialRunId: string) => {
      if (!clientRef.current || !hasLiveCredentials) return;
      const epoch = sessionEpoch.current;
      let currentRunId: string | null = initialRunId;
      let lastController: AbortController | null = null;

      try {
        while (currentRunId && sessionEpoch.current === epoch) {
          const controller = new AbortController();
          abortRef.current = controller;
          lastController = controller;
          pendingNextRunIdRef.current = null;
          setIsRunning(true);
          setIsCompacting(false);
          setStreamingThinking("");
          setStreamingText("");
          setLiveTools([]);

          await clientRef.current
            .attachRunEventsStream(
              sessionId,
              currentRunId,
              handleStreamEvent,
              controller.signal
            )
            .catch(() => {});

          if (controller.signal.aborted || sessionEpoch.current !== epoch) {
            return;
          }

          const nextRunId = pendingNextRunIdRef.current;
          pendingNextRunIdRef.current = null;
          await loadSessionStepsRef.current?.(sessionId, false);
          void refreshSessionsRef.current?.();
          currentRunId = nextRunId && nextRunId !== currentRunId ? nextRunId : null;
        }
      } finally {
        if (lastController && abortRef.current === lastController) {
          setIsRunning(false);
          setIsCompacting(false);
          setStreamingThinking("");
          setStreamingText("");
          setLiveTools([]);
          abortRef.current = null;
        }
      }
    },
    [handleStreamEvent, hasLiveCredentials]
  );

  const loadSessionSteps = useCallback(
    async (sessionId: string, attachIfRunning = true, keepInitialSteps = false) => {
      if (mode === "preview") {
        setSteps(previewStepsMap[sessionId] ?? []);
        const found = previewAllSessions.find((s) => s._id === sessionId) ?? null;
        setActiveSessionDoc(
          found
            ? {
                ...found,
                taskPlan:
                  found._id === "sample_session_1"
                    ? ORREN_SAMPLE_TASK_PLAN
                    : null,
              }
            : null
        );
        setMessageQueue(previewQueueMapRef.current[sessionId] ?? EMPTY_MESSAGE_QUEUE);
        if (found?.agentId) setSelectedAgentId(found.agentId);
        return;
      }
      if (!clientRef.current || !hasLiveCredentials) return;
      // Completion and metadata refreshes replace the live turn in place.
      const epoch = sessionEpoch.current;
      if (attachIfRunning && !keepInitialSteps) {
        setStepsLoading(true);
        setSteps([]);
        setMessageQueue(EMPTY_MESSAGE_QUEUE);
      }
      try {
        const res = await clientRef.current.getSession(sessionId);
        if (sessionEpoch.current !== epoch) return;
        setSteps(res.steps ?? []);
        setActiveAgentVersion(res.agentVersion ?? null);
        setActiveSessionDoc(res.session ?? null);
        setPendingApprovals(res.pendingApprovals ?? []);
        setPendingQuestions(res.pendingQuestions ?? []);
        setSessionFeedbackList(res.feedback ?? []);
        setMessageQueue(res.queue ?? EMPTY_MESSAGE_QUEUE);
        if (res.session?.agentId) {
          setSelectedAgentId(res.session.agentId);
        }
        const isArchived = Boolean(res.session?.archivedAt);
        const matchesFilter =
          sessionArchiveFilter === "all" ||
          (sessionArchiveFilter === "archived" ? isArchived : !isArchived);
        setSessions((prev) => {
          const exists = prev.some((s) => s._id === res.session._id);
          if (exists) {
            return matchesFilter
              ? prev.map((s) => (s._id === res.session._id ? res.session : s))
              : prev.filter((s) => s._id !== res.session._id);
          }
          return matchesFilter ? [res.session, ...prev] : prev;
        });
        void refreshSessionFilesFor(sessionId);

        // Automatic active-run SSE reattachment when opening/reloading a running or waiting session
        if (
          attachIfRunning &&
          (res.session?.status === "running" ||
            res.session?.status === "waiting_for_approval" ||
            res.session?.status === "waiting_for_input")
        ) {
          const runsRes = await clientRef.current.listRuns(sessionId).catch(() => null);
          if (sessionEpoch.current !== epoch) return;
          const runningRun = runsRes?.runs?.find(
            (r) =>
              r.status === "running" ||
              r.status === "waiting_for_approval" ||
              r.status === "waiting_for_input"
          );
          if (runningRun) {
            void attachToRunStream(sessionId, runningRun._id);
          }
        }
      } catch (err) {
        if (sessionEpoch.current === epoch) {
          setError(err instanceof Error ? err.message : "Failed to load session.");
        }
      } finally {
        if (attachIfRunning && sessionEpoch.current === epoch) setStepsLoading(false);
      }
    },
    [attachToRunStream, hasLiveCredentials, mode, previewAllSessions, previewStepsMap, refreshSessionFilesFor, sessionArchiveFilter]
  );
  useEffect(() => {
    loadSessionStepsRef.current = loadSessionSteps;
  }, [loadSessionSteps]);

  const mergeUniqueSessions = useCallback(
    (existing: OrrenSession[], incoming: OrrenSession[]): OrrenSession[] => {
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
    },
    []
  );

  const refreshSessions = useCallback(async () => {
    if (mode === "preview") {
      const q = sessionSearch.trim().toLowerCase();
      const filtered = previewAllSessions.filter((s) => {
        const isArchived = Boolean(s.archivedAt);
        if (sessionArchiveFilter === "active" && isArchived) return false;
        if (sessionArchiveFilter === "archived" && !isArchived) return false;
        if (q && !(s.title || "").toLowerCase().includes(q)) return false;
        return true;
      });
      setSessions(filtered.slice(0, previewActiveLimit));
      setSessionsNextCursor(null);
      setGatewaySessionsHasMore(filtered.length > previewActiveLimit);
      return;
    }
    if (hasHostList || !clientRef.current || !hasLiveCredentials) return;
    setSessionsLoading(true);
    try {
      const archivedParam =
        sessionArchiveFilter === "archived"
          ? "true"
          : sessionArchiveFilter === "all"
            ? "all"
            : "false";
      const res = await clientRef.current.listSessions({
        q: sessionSearch.trim() || undefined,
        archived: archivedParam,
        limit: SESSIONS_PAGE_SIZE,
      });
      setSessions(res.sessions ?? []);
      setSessionsNextCursor(res.nextCursor ?? null);
      setGatewaySessionsHasMore(!res.isDone && Boolean(res.nextCursor));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load sessions."
      );
    } finally {
      setSessionsLoading(false);
    }
  }, [hasLiveCredentials, mode, previewActiveLimit, previewAllSessions, sessionArchiveFilter, sessionSearch, hasHostList]);
  useEffect(() => {
    refreshSessionsRef.current = refreshSessions;
  }, [refreshSessions]);

  const loadMoreSessions = useCallback(async () => {
    if (hasHostList) {
      onLoadMoreLiveSessions?.();
      return;
    }
    if (mode === "preview") {
      setPreviewActiveLimit((prev) => prev + SESSIONS_PAGE_SIZE);
      return;
    }
    if (!sessionsNextCursor || sessionsLoadingMore || !clientRef.current || !hasLiveCredentials) {
      return;
    }
    setSessionsLoadingMore(true);
    try {
      const archivedParam =
        sessionArchiveFilter === "archived"
          ? "true"
          : sessionArchiveFilter === "all"
            ? "all"
            : "false";
      const res = await clientRef.current.listSessions({
        q: sessionSearch.trim() || undefined,
        archived: archivedParam,
        limit: SESSIONS_PAGE_SIZE,
        cursor: sessionsNextCursor,
      });
      setSessions((prev) => mergeUniqueSessions(prev, res.sessions ?? []));
      setSessionsNextCursor(res.nextCursor ?? null);
      setGatewaySessionsHasMore(!res.isDone && Boolean(res.nextCursor));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load more sessions."
      );
    } finally {
      setSessionsLoadingMore(false);
    }
  }, [
    hasHostList,
    hasLiveCredentials,
    mergeUniqueSessions,
    mode,
    onLoadMoreLiveSessions,
    sessionArchiveFilter,
    sessionSearch,
    sessionsLoadingMore,
    sessionsNextCursor,
  ]);

  const loadArchivedSessions = useCallback(
    async (opts?: { append?: boolean }) => {
      const append = Boolean(opts?.append);
      if (mode === "preview") {
        const q = sessionSearch.trim().toLowerCase();
        const filtered = previewAllSessions.filter((s) => {
          if (!s.archivedAt) return false;
          if (q && !(s.title || "").toLowerCase().includes(q)) return false;
          return true;
        });
        const nextLimit = append
          ? previewArchivedLimit + SESSIONS_PAGE_SIZE
          : SESSIONS_PAGE_SIZE;
        if (append) {
          setPreviewArchivedLimit(nextLimit);
        } else {
          setPreviewArchivedLimit(SESSIONS_PAGE_SIZE);
        }
        setArchivedSessions(filtered.slice(0, nextLimit));
        setArchivedNextCursor(null);
        setArchivedSessionsHasMore(filtered.length > nextLimit);
        return;
      }
      if (!clientRef.current || !hasLiveCredentials) return;
      if (append) {
        if (!archivedNextCursor || archivedSessionsLoadingMore) return;
        setArchivedSessionsLoadingMore(true);
      } else {
        setArchivedSessionsLoading(true);
      }
      try {
        const res = await clientRef.current.listSessions({
          q: sessionSearch.trim() || undefined,
          archived: "true",
          limit: SESSIONS_PAGE_SIZE,
          cursor: append ? archivedNextCursor : null,
        });
        const incoming = res.sessions ?? [];
        setArchivedSessions((prev) =>
          append ? mergeUniqueSessions(prev, incoming) : incoming
        );
        setArchivedNextCursor(res.nextCursor ?? null);
        setArchivedSessionsHasMore(!res.isDone && Boolean(res.nextCursor));
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to load archived sessions."
        );
      } finally {
        if (append) {
          setArchivedSessionsLoadingMore(false);
        } else {
          setArchivedSessionsLoading(false);
        }
      }
    },
    [
      archivedNextCursor,
      archivedSessionsLoadingMore,
      hasLiveCredentials,
      mergeUniqueSessions,
      mode,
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
    setArchivedSessionsExpanded(false);
  }, []);

  const loadMoreArchivedSessions = useCallback(async () => {
    await loadArchivedSessions({ append: true });
  }, [loadArchivedSessions]);

  const refreshActiveSession = useCallback(async () => {
    if (!activeSessionId) return;
    await loadSessionSteps(activeSessionId, false);
    void refreshSessions();
  }, [activeSessionId, loadSessionSteps, refreshSessions]);

  // Reset when switching between preview and live or changing auth/org
  useEffect(() => {
    resetStreamingState();
    setError(null);
    setPendingAttachments([]);
    setSessionFiles([]);
    setSessionsNextCursor(null);
    setGatewaySessionsHasMore(false);
    setPreviewActiveLimit(SESSIONS_PAGE_SIZE);
    setArchivedSessions([]);
    setArchivedSessionsExpanded(false);
    setArchivedNextCursor(null);
    setArchivedSessionsHasMore(false);
    setPreviewArchivedLimit(SESSIONS_PAGE_SIZE);
    if (mode === "preview") {
      setPreviewAllSessions([...ORREN_SAMPLE_SESSIONS]);
      setSessionArchiveFilter("active");
      setSessions(ORREN_SAMPLE_SESSIONS.slice(0, SESSIONS_PAGE_SIZE));
      setGatewaySessionsHasMore(ORREN_SAMPLE_SESSIONS.length > SESSIONS_PAGE_SIZE);
      const firstSession = config.layout.centeredStart && !persistentMode ? null : ORREN_SAMPLE_SESSIONS[0] ?? null;
      const firstId = firstSession?._id ?? null;
      setActiveSessionId(firstId);
      setActiveSessionDoc(
        firstSession
          ? {
              ...firstSession,
              taskPlan:
                firstSession._id === "sample_session_1"
                  ? ORREN_SAMPLE_TASK_PLAN
                  : null,
            }
          : null
      );
      setSteps(firstId ? ORREN_SAMPLE_STEPS_BY_SESSION[firstId] ?? [] : []);
      const initialPreviewQueue: OrrenMessageQueueState = {
        paused: false,
        pauseReason: null,
        items: ORREN_SAMPLE_QUEUED_MESSAGES.map((item) => ({ ...item })),
      };
      setPreviewQueueMap({
        sample_session_1: initialPreviewQueue,
      });
      setMessageQueue(firstId === "sample_session_1" ? initialPreviewQueue : EMPTY_MESSAGE_QUEUE);
      return;
    }
    setSessions([]);
    setActiveSessionId(initialSessionId ?? null);
    setMessageQueue(EMPTY_MESSAGE_QUEUE);
    const initial = seed && seed.organizationId === organizationId &&
      seed.transcript?.session._id === initialSessionId ? seed.transcript : undefined;
    setActiveSessionDoc(initial?.session ?? null);
    setSteps(initial?.steps ?? []);
    if (hasLiveCredentials) {
      void refreshSessions();
      if (initialSessionId) {
        void loadSessionSteps(initialSessionId, true, Boolean(initial));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, environment, environmentId, branchId, versionId, publicEmbedId, authToken, proxyUrl, organizationId]);

  // Sync external initialSessionId changes (e.g. deep-linking via URL ?sessionId=...)
  useEffect(() => {
    if (mode !== "live" || !initialSessionId || initialSessionId === activeSessionId) {
      return;
    }
    resetStreamingState();
    setActiveSessionId(initialSessionId);
    if (hasLiveCredentials) {
      void loadSessionSteps(initialSessionId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSessionId]);

  const archivedSessionsExpandedRef = useRef(archivedSessionsExpanded);
  useEffect(() => {
    archivedSessionsExpandedRef.current = archivedSessionsExpanded;
  }, [archivedSessionsExpanded]);
  const loadArchivedSessionsRef = useRef(loadArchivedSessions);
  useEffect(() => {
    loadArchivedSessionsRef.current = loadArchivedSessions;
  }, [loadArchivedSessions]);

  // Debounced search refresh
  useEffect(() => {
    const t = setTimeout(() => {
      void refreshSessions();
      if (archivedSessionsExpandedRef.current) {
        void loadArchivedSessionsRef.current({ append: false });
      } else {
        setArchivedSessions([]);
        setArchivedNextCursor(null);
        setArchivedSessionsHasMore(false);
      }
    }, 220);
    return () => clearTimeout(t);
  }, [sessionSearch, refreshSessions]);

  const selectSession = useCallback(
    async (sessionId: string) => {
      resetStreamingState();
      setError(null);
      setPendingAttachments([]);
      setActiveSessionId(sessionId);
      onSessionChange?.(sessionId);
      await loadSessionSteps(sessionId);
    },
    [loadSessionSteps, onSessionChange, resetStreamingState]
  );

  const selectAgent = useCallback(
    async (targetAgentId: string) => {
      if (readOnly) return;
      if (!targetAgentId) return;
      setError(null);

      // If no active session yet, simply switch the draft target agent
      if (!activeSessionId) {
        setSelectedAgentId(targetAgentId);
        onAgentChange?.(targetAgentId);
        return;
      }

      if (isRunning) {
        setError("Wait for the current response to finish or stop it before switching agents.");
        return;
      }

      const targetInfo = agents.find((a) => a._id === targetAgentId);
      if (mode === "preview") {
        setSelectedAgentId(targetAgentId);
        onAgentChange?.(targetAgentId);
        setSessions((prev) =>
          prev.map((s) =>
            s._id === activeSessionId
              ? {
                  ...s,
                  agentId: targetAgentId,
                  agentName: targetInfo?.name ?? s.agentName,
                }
              : s
          )
        );
        return;
      }

      if (!clientRef.current || !hasLiveCredentials) return;
      setSwitchingAgent(true);
      try {
        const res = await clientRef.current.switchSessionAgent(activeSessionId, {
          agentId: targetAgentId,
        });
        setSelectedAgentId(targetAgentId);
        onAgentChange?.(targetAgentId);
        if (res.session) {
          setSessions((prev) =>
            prev.map((s) => (s._id === res.session!._id ? res.session! : s))
          );
        }
        await loadSessionSteps(activeSessionId, false);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to switch active agent."
        );
      } finally {
        setSwitchingAgent(false);
      }
    },
    [
      activeSessionId,
      agents,
      hasLiveCredentials,
      isRunning,
      loadSessionSteps,
      mode,
      onAgentChange,
      readOnly,
      steps.length,
    ]
  );

  const createNewSession = useCallback(
    async (
      overrides?: CreateSessionOverrides
    ): Promise<OrrenSession | null> => {
      if (readOnly) return null;
      resetStreamingState();
      setError(null);
      setPendingAttachments([]);
      setSessionFiles([]);

      const targetAgentId =
        overrides?.agentId ?? effectiveSelectedAgentId ?? undefined;
      const targetAgentInfo = agents.find((a) => a._id === targetAgentId);

      if (mode === "preview") {
        const newId = `sample_new_${Date.now()}`;
        const created: OrrenSession = {
          _id: newId,
          title: overrides?.title || "New conversation",
          status: "idle",
          agentId: targetAgentId || "sample_agent_rev",
          agentName: targetAgentInfo?.name || "Assistant",
          environmentSlug: "production",
          totalInputTokens: 0,
          totalOutputTokens: 0,
          totalTokens: 0,
          stepCount: 0,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        setPreviewAllSessions((prev) => [created, ...prev]);
        setSessionArchiveFilter("active");
        setSessions((prev) => [created, ...prev]);
        setPreviewStepsMap((prev) => ({ ...prev, [newId]: [] }));
        setActiveSessionId(newId);
        setActiveSessionDoc(created);
        setSteps([]);
        setMessageQueue(EMPTY_MESSAGE_QUEUE);
        onSessionChange?.(newId);
        return created;
      }

      if (!clientRef.current || !hasLiveCredentials) {
        setError(
          "Connect an auth token, getClientToken(), proxyUrl, or publicEmbedId first."
        );
        return null;
      }

      try {
        const { session } = await clientRef.current.createSession({
          ...overrides,
          ...(overrides?.context === undefined &&
          sessionContextRef.current !== undefined &&
          sessionContextRef.current !== null
            ? { context: sessionContextRef.current }
            : {}),
          agentId: targetAgentId,
        });
        if (sessionArchiveFilter === "archived") {
          setSessionArchiveFilter("active");
        } else {
          setSessions((prev) => [
            session,
            ...prev.filter((s) => s._id !== session._id),
          ]);
        }
        setActiveSessionId(session._id);
        setActiveSessionDoc(session);
        if (session.agentId) setSelectedAgentId(session.agentId);
        setSteps([]);
        setActiveAgentVersion(null);
        onSessionChange?.(session._id);
        return session;
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to create session."
        );
        return null;
      }
    },
    [
      agents,
      effectiveSelectedAgentId,
      hasLiveCredentials,
      mode,
      onSessionChange,
      readOnly,
      resetStreamingState,
      sessionArchiveFilter,
    ]
  );

  const runPreviewSimulation = useCallback(
    (promptText?: string, newSessionId?: string) => {
      clearSimTimers();
      setError(null);

      let targetSessionId = newSessionId ?? activeSessionId;
      if (!targetSessionId) {
        targetSessionId = ORREN_SAMPLE_SESSIONS[0]!._id;
        setActiveSessionId(targetSessionId);
      }

      const activeSpeakerName =
        selectedAgent?.name || config.identity.agentName || "Assistant";
      const activeSpeakerId = selectedAgent?._id || "sample_agent_rev";
      const now = Date.now();
      const userContent =
        promptText?.trim() ||
        "Check our active customer deployments and summarize latency trends.";

      const userStep: OrrenStep = {
        _id: `sim_user_${now}`,
        sequence: steps.length + 1,
        kind: "user_message",
        content: userContent,
        createdAt: now,
      };

      setSteps((prev) => {
        const next = [...prev, userStep];
        setPreviewStepsMap((m) => ({ ...m, [targetSessionId!]: next }));
        return next;
      });
      setIsRunning(true);
      setStreamingThinking("");
      setStreamingText("");
      setLiveTools([]);

      const thinkingChunks = [
        "Analyzing the request and identifying which telemetry tools are needed… ",
        "I'll query deployment health metrics across regions and compare p95 latency against the 7-day baseline.",
      ];
      const textChunks = [
        "All **14 production agent deployments** are healthy.\n\n",
        "- **Global p95 Latency:** `412ms` (**-14%** vs last week)\n",
        "- **Success Rate:** **99.94%** across 48,210 turns\n",
        "- **Top Performing Region:** `us-east-1` (`318ms` median)\n\n",
        "Everything is operating well within your SLA targets.",
      ];

      let delay = 250;
      const schedule = (fn: () => void, ms: number) => {
        delay += ms;
        simTimersRef.current.push(setTimeout(fn, delay));
      };

      for (const chunk of thinkingChunks) {
        schedule(() => setStreamingThinking((p) => p + chunk), 280);
      }

      schedule(() => {
        setLiveTools([
          {
            toolCallId: `sim_tc_${now}`,
            toolName: "telemetry.query_deployments",
            args: { environment: "production", window: "7d", metric: "p95_ms" },
            done: false,
          },
        ]);
      }, 320);

      schedule(() => {
        setLiveTools([
          {
            toolCallId: `sim_tc_${now}`,
            toolName: "telemetry.query_deployments",
            args: { environment: "production", window: "7d", metric: "p95_ms" },
            result: JSON.stringify(
              { activeDeployments: 14, p95Ms: 412, successRatePct: 99.94 },
              null,
              2
            ),
            isError: false,
            done: true,
          },
        ]);
      }, 700);

      for (const chunk of textChunks) {
        schedule(() => setStreamingText((p) => p + chunk), 240);
      }

      schedule(() => {
        const completedThinking: OrrenStep = {
          _id: `sim_think_${now}`,
          sequence: steps.length + 2,
          kind: "thinking",
          agentId: activeSpeakerId,
          agentName: activeSpeakerName,
          content: thinkingChunks.join(""),
          createdAt: Date.now(),
        };
        const completedTool: OrrenStep = {
          _id: `sim_tool_${now}`,
          sequence: steps.length + 3,
          kind: "tool_call",
          agentId: activeSpeakerId,
          agentName: activeSpeakerName,
          toolCallId: `sim_tc_${now}`,
          toolName: "telemetry.query_deployments",
          toolArgs: JSON.stringify(
            { environment: "production", window: "7d", metric: "p95_ms" },
            null,
            2
          ),
          toolResult: JSON.stringify(
            { activeDeployments: 14, p95Ms: 412, successRatePct: 99.94 },
            null,
            2
          ),
          isError: false,
          createdAt: Date.now(),
        };
        const completedAssistant: OrrenStep = {
          _id: `sim_asst_${now}`,
          sequence: steps.length + 4,
          kind: "assistant_text",
          agentId: activeSpeakerId,
          agentName: activeSpeakerName,
          content: textChunks.join(""),
          inputTokens: 1480,
          outputTokens: 214,
          totalTokens: 1694,
          createdAt: Date.now(),
        };

        setSteps((prev) => {
          const next = [
            ...prev,
            completedThinking,
            completedTool,
            completedAssistant,
          ];
          setPreviewStepsMap((m) => ({ ...m, [targetSessionId!]: next }));
          return next;
        });
        setIsRunning(false);
        setStreamingThinking("");
        setStreamingText("");
        setLiveTools([]);

        // Auto-dispatch next queued message in preview mode if queue is active & non-empty
        if (targetSessionId) {
          const currentQueue = previewQueueMapRef.current[targetSessionId];
          if (currentQueue && !currentQueue.paused && currentQueue.items.length > 0) {
            const [nextItem, ...restItems] = currentQueue.items;
            const updatedQueue: OrrenMessageQueueState = {
              paused: false,
              pauseReason: null,
              items: restItems.map((it, idx) => ({ ...it, orderIndex: idx })),
            };
            setPreviewQueueMap((prev) => ({
              ...prev,
              [targetSessionId]: updatedQueue,
            }));
            setMessageQueue(updatedQueue);
            if (nextItem) {
              const t = setTimeout(() => {
                runPreviewSimulationRef.current?.(nextItem.content);
              }, 250);
              simTimersRef.current.push(t);
            }
          }
        }
      }, 300);
    },
    [activeSessionId, clearSimTimers, config.identity.agentName, selectedAgent, steps.length]
  );
  useEffect(() => {
    runPreviewSimulationRef.current = runPreviewSimulation;
  }, [runPreviewSimulation]);

  const beginDraft = useCallback(() => {
    if (readOnly || persistentMode) return;
    resetStreamingState();
    setActiveSessionId(null);
    setActiveSessionDoc(null);
    setActiveAgentVersion(null);
    setSessionFeedbackList([]);
    setSteps([]);
    setPendingAttachments([]);
    setSessionFiles([]);
    setMessageQueue(EMPTY_MESSAGE_QUEUE);
    setSessionSearch("");
    setSessionArchiveFilter("active");
    setError(null);
    onSessionChange?.(null);
  }, [onSessionChange, persistentMode, readOnly, resetStreamingState]);

  // A fresh workspace draft has no server identity. Keep its files in the
  // browser until Send, then bind the entire batch to one new session.
  const sendFirstMessage = useCallback(async (
    text: string, files: File[], overrides?: CreateSessionOverrides
  ) => {
    const content = text.trim();
    if (readOnly || persistentMode || activeSessionId || (!content && !files.length)) return;
    if (files.length && !config.behavior.allowFileUploads) return;
    const target = { ...overrides, agentId: effectiveSelectedAgentId ?? undefined };
    if (mode === "preview") {
      const session = await createNewSession({ ...target, title: content.slice(0, 60) || files[0]?.name });
      if (session) runPreviewSimulation(content || files.map(file => file.name).join(", "), session._id);
      return;
    }
    const client = clientRef.current;
    if (!client || !hasLiveCredentials) {
      setError("Connect a gateway to send a message.");
      return;
    }
    const epoch = sessionEpoch.current;
    const uploaded: OrrenUploadedFile[] = [];
    let id: string | undefined;
    let submitting = false;
    setError(null);
    try {
      const { session } = await client.createSession({
        ...target,
        ...(sessionContextRef.current !== undefined &&
        sessionContextRef.current !== null
          ? { context: sessionContextRef.current }
          : {}),
      });
      id = session._id;
      for (const file of files) {
        if (epoch !== sessionEpoch.current) throw new Error("Draft closed");
        uploaded.push(await client.uploadFile(id, file));
      }
      if (epoch !== sessionEpoch.current) throw new Error("Draft closed");
      submitting = true;
      const turnCtxs = await resolveOutgoingContexts();
      const result = await client.sendMessageAsync(
        id,
        content,
        uploaded.map((file) => file._id),
        turnCtxs
      );
      if (epoch !== sessionEpoch.current) return;
      setSessionSearch("");
      setSessionArchiveFilter("active");
      setActiveSessionDoc(session);
      setActiveSessionId(id);
      setSessionFiles(uploaded);
      setMessageQueue(EMPTY_MESSAGE_QUEUE);
      setSteps([]);
      onSessionChange?.(id);
      // Use the same durable replay as a reopened conversation, including
      // turns that finish before the transcript request completes.
      await loadSessionSteps(id, !result.runId);
      if (epoch !== sessionEpoch.current) return;
      if (result.runId) void attachToRunStream(id, result.runId);
      void refreshSessions();
    } catch (err) {
      // A lost response can still mean a successful send. Only delete files
      // known to be unreferenced, never files from an accepted turn.
      if (id && uploaded.length) {
        const sessionId = id;
        const unused = !submitting || await client.getSession(sessionId)
          .then(({ steps, session }) => !steps.length && session.status === "idle")
          .catch(() => false);
        if (unused) await Promise.allSettled(uploaded.map(f => client.deleteFile(sessionId, f._id)));
      }
      if (epoch === sessionEpoch.current) {
        setError(err instanceof Error ? err.message : "Could not start the conversation.");
      }
    }
  }, [activeSessionId, attachToRunStream, config.behavior.allowFileUploads, createNewSession,
    effectiveSelectedAgentId, hasLiveCredentials, loadSessionSteps, mode, onSessionChange,
    persistentMode, readOnly, refreshSessions, runPreviewSimulation]);

  const simulateStream = useCallback(() => {
    runPreviewSimulation();
  }, [runPreviewSimulation]);

  const updatePreviewQueue = useCallback(
    (
      sessionId: string,
      updater: (prev: OrrenMessageQueueState) => OrrenMessageQueueState
    ): OrrenMessageQueueState => {
      const current = previewQueueMapRef.current[sessionId] ?? EMPTY_MESSAGE_QUEUE;
      const next = updater(current);
      setPreviewQueueMap((prev) => ({ ...prev, [sessionId]: next }));
      if (sessionId === activeSessionId) {
        setMessageQueue(next);
      }
      return next;
    },
    [activeSessionId]
  );

  const enqueueMessage = useCallback(
    async (rawContent: string, explicitFileIds?: string[]) => {
      if (readOnly) return;
      const content = rawContent.trim();
      const attachmentsToUse =
        explicitFileIds === undefined ? [...pendingAttachments] : [];
      const fileIds =
        explicitFileIds !== undefined
          ? explicitFileIds
          : attachmentsToUse.map((f) => f._id);

      if (!content && fileIds.length === 0) return;

      if (mode === "preview") {
        const sid = activeSessionId ?? "sample_session_1";
        setPendingAttachments([]);
        const now = Date.now();
        updatePreviewQueue(sid, (prev) => ({
          ...prev,
          items: [
            ...prev.items,
            {
              _id: `sim_q_${now}_${Math.random().toString(36).slice(2, 6)}`,
              sessionId: sid,
              content,
              fileIds,
              attachments: attachmentsToUse.map((f) => ({
                fileId: f._id,
                filename: f.filename,
                mimeType: f.mimeType,
                sizeBytes: f.sizeBytes,
                virtualPath: f.virtualPath,
              })),
              orderIndex: prev.items.length,
              createdBy: "preview",
              createdAt: now,
              updatedAt: now,
            },
          ],
        }));
        return;
      }

      if (!clientRef.current || !hasLiveCredentials) {
        setError(
          "Not connected to Orren Gateway. Provide an auth token or embed config."
        );
        return;
      }

      setError(null);
      let sessionId = activeSessionId;
      if (!sessionId) {
        if (persistentMode) {
          const startedList = persistentPayloadRef.current?.started ?? [];
          const targetAgent =
            effectiveSelectedAgentId ?? startedList[0]?.agentId;
          const existingThread = startedList.find(
            (t) => t.agentId === targetAgent
          );
          if (existingThread) {
            sessionId = existingThread.sessionId;
            setActiveSessionId(sessionId);
          } else if (targetAgent) {
            const opened = await clientRef.current.openPersistentAgent(targetAgent);
            sessionId = opened.session._id;
            setActiveSessionId(sessionId);
          } else {
            return;
          }
        } else {
          const created = await createNewSession();
          if (!created) return;
          sessionId = created._id;
        }
      }

      if (explicitFileIds === undefined) {
        setPendingAttachments([]);
      }
      setQueueBusy(true);
      try {
        const turnCtxs = await resolveOutgoingContexts();
        const res = await clientRef.current.enqueueMessage(sessionId, {
          content,
          fileIds: fileIds.length > 0 ? fileIds : undefined,
          ...turnCtxs,
        });
        setMessageQueue(res.queue);
        if (res.dispatchedRunId) {
          await loadSessionSteps(sessionId, false);
          void attachToRunStream(sessionId, res.dispatchedRunId);
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to queue message."
        );
      } finally {
        setQueueBusy(false);
      }
    },
    [
      activeSessionId,
      attachToRunStream,
      createNewSession,
      hasLiveCredentials,
      loadSessionSteps,
      mode,
      pendingAttachments,
      readOnly,
      updatePreviewQueue,
    ]
  );

  const pauseMessageQueue = useCallback(
    async (reason: OrrenQueuePauseReason = "user") => {
      if (readOnly || !activeSessionId) return;
      if (reason !== "edit") {
        // Explicit user pause overrides edit-triggered auto-pause tracking
        pausedByEditRef.current = false;
      }
      if (mode === "preview") {
        updatePreviewQueue(activeSessionId, (prev) => ({
          ...prev,
          paused: true,
          pauseReason: reason,
        }));
        return;
      }
      if (!clientRef.current || !hasLiveCredentials) return;
      setQueueBusy(true);
      try {
        const res = await clientRef.current.pauseMessageQueue(
          activeSessionId,
          reason
        );
        setMessageQueue(res.queue);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to pause queue."
        );
      } finally {
        setQueueBusy(false);
      }
    },
    [activeSessionId, hasLiveCredentials, mode, readOnly, updatePreviewQueue]
  );

  const resumeMessageQueue = useCallback(async () => {
    if (readOnly || !activeSessionId) return;
    pausedByEditRef.current = false;
    if (mode === "preview") {
      const updated = updatePreviewQueue(activeSessionId, (prev) => ({
        ...prev,
        paused: false,
        pauseReason: null,
      }));
      if (!isRunning && updated.items.length > 0) {
        const [first, ...rest] = updated.items;
        updatePreviewQueue(activeSessionId, () => ({
          paused: false,
          pauseReason: null,
          items: rest.map((it, idx) => ({ ...it, orderIndex: idx })),
        }));
        if (first) {
          runPreviewSimulation(first.content);
        }
      }
      return;
    }
    if (!clientRef.current || !hasLiveCredentials) return;
    setQueueBusy(true);
    try {
      const res = await clientRef.current.resumeMessageQueue(activeSessionId);
      setMessageQueue(res.queue);
      if (res.dispatchedRunId) {
        await loadSessionSteps(activeSessionId, false);
        void attachToRunStream(activeSessionId, res.dispatchedRunId);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to resume queue."
      );
    } finally {
      setQueueBusy(false);
    }
  }, [
    activeSessionId,
    attachToRunStream,
    hasLiveCredentials,
    isRunning,
    loadSessionSteps,
    mode,
    readOnly,
    runPreviewSimulation,
    updatePreviewQueue,
  ]);

  const updateQueuedMessage = useCallback(
    async (itemId: string, rawContent: string, fileIds?: string[]) => {
      if (readOnly || !activeSessionId) return;
      const content = rawContent.trim();
      if (!content && (!fileIds || fileIds.length === 0)) return;
      if (mode === "preview") {
        updatePreviewQueue(activeSessionId, (prev) => ({
          ...prev,
          items: prev.items.map((item) =>
            item._id === itemId
              ? {
                  ...item,
                  content,
                  ...(fileIds !== undefined
                    ? {
                        fileIds,
                        attachments: item.attachments.filter((a) =>
                          fileIds.includes(a.fileId)
                        ),
                      }
                    : {}),
                  updatedAt: Date.now(),
                }
              : item
          ),
        }));
        return;
      }
      if (!clientRef.current || !hasLiveCredentials) return;
      setQueueBusy(true);
      try {
        const res = await clientRef.current.updateQueuedMessage(
          activeSessionId,
          itemId,
          { content, fileIds }
        );
        setMessageQueue(res.queue);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to update queued message."
        );
      } finally {
        setQueueBusy(false);
      }
    },
    [activeSessionId, hasLiveCredentials, mode, readOnly, updatePreviewQueue]
  );

  const deleteQueuedMessage = useCallback(
    async (itemId: string) => {
      if (readOnly || !activeSessionId) return;
      const wasEditingThis = editingQueuedMessage?._id === itemId;
      if (wasEditingThis) {
        setEditingQueuedMessage(null);
      }
      if (mode === "preview") {
        updatePreviewQueue(activeSessionId, (prev) => {
          const nextItems = prev.items
            .filter((item) => item._id !== itemId)
            .map((item, idx) => ({ ...item, orderIndex: idx }));
          return {
            paused: nextItems.length === 0 ? false : prev.paused,
            pauseReason: nextItems.length === 0 ? null : prev.pauseReason,
            items: nextItems,
          };
        });
        if (wasEditingThis && pausedByEditRef.current) {
          pausedByEditRef.current = false;
          await resumeMessageQueue();
        }
        return;
      }
      if (!clientRef.current || !hasLiveCredentials) return;
      setQueueBusy(true);
      try {
        const res = await clientRef.current.deleteQueuedMessage(
          activeSessionId,
          itemId
        );
        setMessageQueue(res.queue);
        if (wasEditingThis && pausedByEditRef.current) {
          pausedByEditRef.current = false;
          if (res.queue.items.length > 0) {
            await resumeMessageQueue();
          }
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to delete queued message."
        );
      } finally {
        setQueueBusy(false);
      }
    },
    [
      activeSessionId,
      editingQueuedMessage?._id,
      hasLiveCredentials,
      mode,
      readOnly,
      resumeMessageQueue,
      updatePreviewQueue,
    ]
  );

  const clearMessageQueue = useCallback(async () => {
    if (readOnly || !activeSessionId) return;
    setEditingQueuedMessage(null);
    pausedByEditRef.current = false;
    if (mode === "preview") {
      updatePreviewQueue(activeSessionId, () => EMPTY_MESSAGE_QUEUE);
      return;
    }
    if (!clientRef.current || !hasLiveCredentials) return;
    setQueueBusy(true);
    try {
      const res = await clientRef.current.clearMessageQueue(activeSessionId);
      setMessageQueue(res.queue);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to clear message queue."
      );
    } finally {
      setQueueBusy(false);
    }
  }, [activeSessionId, hasLiveCredentials, mode, readOnly, updatePreviewQueue]);

  const reorderMessageQueue = useCallback(
    async (itemIds: string[]) => {
      if (readOnly || !activeSessionId || itemIds.length === 0) return;
      if (mode === "preview") {
        updatePreviewQueue(activeSessionId, (prev) => {
          const byId = new Map(prev.items.map((it) => [it._id, it]));
          const reordered = itemIds
            .map((id) => byId.get(id))
            .filter((it): it is OrrenQueuedMessage => Boolean(it))
            .map((it, idx) => ({ ...it, orderIndex: idx }));
          if (reordered.length !== prev.items.length) return prev;
          return { ...prev, items: reordered };
        });
        return;
      }
      if (!clientRef.current || !hasLiveCredentials) return;
      // Optimistically reorder in UI for smooth drag & arrow feel
      setMessageQueue((prev) => {
        const byId = new Map(prev.items.map((it) => [it._id, it]));
        const reordered = itemIds
          .map((id) => byId.get(id))
          .filter((it): it is OrrenQueuedMessage => Boolean(it))
          .map((it, idx) => ({ ...it, orderIndex: idx }));
        return reordered.length === prev.items.length
          ? { ...prev, items: reordered }
          : prev;
      });
      try {
        const res = await clientRef.current.reorderMessageQueue(
          activeSessionId,
          itemIds
        );
        setMessageQueue(res.queue);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to reorder queue."
        );
        const fresh = await clientRef.current
          .getMessageQueue(activeSessionId)
          .catch(() => null);
        if (fresh?.queue) setMessageQueue(fresh.queue);
      }
    },
    [activeSessionId, hasLiveCredentials, mode, readOnly, updatePreviewQueue]
  );

  const startEditingQueuedMessage = useCallback(
    async (item: OrrenQueuedMessage) => {
      if (readOnly) return;
      setEditingQueuedMessage(item);
      if (!messageQueue.paused) {
        pausedByEditRef.current = true;
        await pauseMessageQueue("edit");
      }
    },
    [messageQueue.paused, pauseMessageQueue, readOnly]
  );

  const saveEditingQueuedMessage = useCallback(
    async (rawContent: string, fileIds?: string[]) => {
      const target = editingQueuedMessage;
      if (!target) return;
      const shouldResume = pausedByEditRef.current;
      pausedByEditRef.current = false;
      await updateQueuedMessage(target._id, rawContent, fileIds);
      if (fileIds && fileIds.length > 0) {
        const savedSet = new Set(fileIds);
        setPendingAttachments((prev) => prev.filter((f) => !savedSet.has(f._id)));
      }
      setEditingQueuedMessage(null);
      if (shouldResume) {
        await resumeMessageQueue();
      }
    },
    [editingQueuedMessage, resumeMessageQueue, updateQueuedMessage]
  );

  const cancelEditingQueuedMessage = useCallback(async () => {
    const shouldResume = pausedByEditRef.current;
    pausedByEditRef.current = false;
    setEditingQueuedMessage(null);
    if (shouldResume) {
      await resumeMessageQueue();
    }
  }, [resumeMessageQueue]);

  const sendQueuedMessageNow = useCallback(
    async (itemId: string) => {
      if (readOnly || !activeSessionId) return;
      const targetItem = messageQueue.items.find((it) => it._id === itemId);
      if (!targetItem) return;
      const midRun = resolveOrrenMidRunConfig(config.behavior);
      if (isRunning && !midRun.allowSteer) {
        setError("Steering is disabled for this chat.");
        return;
      }
      if (isRunning && targetItem.attachments.length > 0) {
        setError(
          "Queued messages with file attachments cannot be sent via steering."
        );
        return;
      }

      if (editingQueuedMessage?._id === itemId) {
        setEditingQueuedMessage(null);
        pausedByEditRef.current = false;
      }

      if (mode === "preview") {
        updatePreviewQueue(activeSessionId, (prev) => {
          const remaining = prev.items
            .filter((it) => it._id !== itemId)
            .map((it, idx) => ({ ...it, orderIndex: idx }));
          return {
            paused: remaining.length === 0 ? false : prev.paused,
            pauseReason: remaining.length === 0 ? null : prev.pauseReason,
            items: remaining,
          };
        });
        if (isRunning) {
          setSteps((prev) => [
            ...prev,
            {
              _id: `sim_steer_${Date.now()}`,
              sequence: prev.length + 1,
              kind: "steer_message",
              content: targetItem.content,
              createdAt: Date.now(),
            },
          ]);
        } else {
          runPreviewSimulation(targetItem.content);
        }
        return;
      }

      if (!clientRef.current || !hasLiveCredentials) return;
      setQueueBusy(true);
      setError(null);
      try {
        const res = await clientRef.current.sendQueuedMessageNow(
          activeSessionId,
          itemId
        );
        setMessageQueue(res.queue);
        if (res.steered) {
          setSteps((prev) => [
            ...prev,
            {
              _id: `optimistic_steer_${Date.now()}`,
              sequence: prev.length + 1,
              kind: "steer_message",
              content: targetItem.content,
              createdAt: Date.now(),
            },
          ]);
        } else if (res.dispatchedRunId) {
          await loadSessionSteps(activeSessionId, false);
          void attachToRunStream(activeSessionId, res.dispatchedRunId);
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to send queued message immediately."
        );
      } finally {
        setQueueBusy(false);
      }
    },
    [
      activeSessionId,
      attachToRunStream,
      config.behavior,
      editingQueuedMessage?._id,
      hasLiveCredentials,
      isRunning,
      loadSessionSteps,
      messageQueue.items,
      mode,
      readOnly,
      runPreviewSimulation,
      updatePreviewQueue,
    ]
  );

  const sendMessage = useCallback(
    async (
      rawContent: string,
      options?: { midRunAction?: OrrenDefaultMidRunBehavior }
    ) => {
      if (readOnly) return;
      const content = rawContent.trim();
      if (!content && pendingAttachments.length === 0) return;

      const midRun = resolveOrrenMidRunConfig(config.behavior);
      const effectiveDefault: OrrenDefaultMidRunBehavior =
        midRun.allowMessageQueue && midRun.allowSteer
          ? midRunDefaultOverride ?? midRun.defaultMidRunBehavior
          : midRun.allowMessageQueue
            ? "queue"
            : "steer";

      const resolveActiveMidRunAction = (): OrrenDefaultMidRunBehavior | null => {
        if (options?.midRunAction === "queue" && midRun.allowMessageQueue) {
          return "queue";
        }
        if (options?.midRunAction === "steer" && midRun.allowSteer) {
          return "steer";
        }
        if (effectiveDefault === "queue" && midRun.allowMessageQueue) {
          return "queue";
        }
        if (effectiveDefault === "steer" && midRun.allowSteer) {
          return "steer";
        }
        if (midRun.allowMessageQueue) return "queue";
        if (midRun.allowSteer) return "steer";
        return null;
      };

      if (mode === "preview") {
        if (isRunning) {
          const action = resolveActiveMidRunAction();
          if (!action) return;
          if (action === "queue") {
            await enqueueMessage(content);
            return;
          }
          if (pendingAttachments.length > 0) {
            setError(
              "File attachments can only be queued — queue this message or remove attachments to steer."
            );
            return;
          }
          setSteps((prev) => [
            ...prev,
            {
              _id: `sim_steer_${Date.now()}`,
              sequence: prev.length + 1,
              kind: "steer_message",
              content,
              createdAt: Date.now(),
            },
          ]);
          return;
        }

        if (
          messageQueue.paused &&
          messageQueue.items.length > 0 &&
          midRun.allowMessageQueue
        ) {
          await enqueueMessage(content);
          return;
        }

        setPendingAttachments([]);
        // In preview mode, sending a message resolves any pending preview question card
        setSteps((prev) => {
          const hasPendingQ = prev.some((s) => s.questionStatus === "pending");
          if (!hasPendingQ) return prev;
          const next = prev.map((s) =>
            s.questionStatus === "pending"
              ? {
                  ...s,
                  questionStatus: "answered_via_message" as const,
                  toolResult: JSON.stringify({
                    status: "answered_via_message",
                    userMessage: content,
                  }),
                }
              : s
          );
          if (activeSessionId) {
            setPreviewStepsMap((m) => ({ ...m, [activeSessionId]: next }));
          }
          return next;
        });
        runPreviewSimulation(content);
        return;
      }

      if (!clientRef.current || !hasLiveCredentials) {
        setError(
          "Not connected to Orren Gateway. Provide an auth token or embed config."
        );
        return;
      }

      setError(null);
      let sessionId = activeSessionId;
      if (!sessionId) {
        if (persistentMode) {
          const startedList = persistentPayloadRef.current?.started ?? [];
          const targetAgent =
            effectiveSelectedAgentId ?? startedList[0]?.agentId;
          const existingThread = startedList.find(
            (t) => t.agentId === targetAgent
          );
          if (existingThread) {
            sessionId = existingThread.sessionId;
            setActiveSessionId(sessionId);
          } else if (targetAgent) {
            const opened = await clientRef.current.openPersistentAgent(targetAgent);
            sessionId = opened.session._id;
            setActiveSessionId(sessionId);
          } else {
            return;
          }
        } else {
          const created = await createNewSession();
          if (!created) return;
          sessionId = created._id;
        }
      }

      const isWaitingForInput =
        pendingQuestions.length > 0 ||
        activeSessionDoc?.status === "waiting_for_input";
      if (isWaitingForInput && isRunning) {
        // Unlocked composer escape hatch while SSE stream is already open:
        // send non-streaming POST /messages so the gateway resolves pending questions & wakes the open SSE stream.
        setPendingQuestions([]);
        setSteps((prev) => [
          ...prev.map((s) =>
            s.questionStatus === "pending"
              ? { ...s, questionStatus: "answered_via_message" as const }
              : s
          ),
          {
            _id: `optimistic_user_${Date.now()}`,
            sequence: prev.length + 1,
            kind: "user_message",
            content,
            createdAt: Date.now(),
          },
        ]);
        try {
          const turnCtxs = await resolveOutgoingContexts();
          await clientRef.current.sendMessageAsync(sessionId, content, undefined, turnCtxs);
        } catch (err) {
          setError(
            err instanceof Error ? err.message : "Failed to submit message."
          );
        }
        return;
      }

      if (isRunning) {
        const action = resolveActiveMidRunAction();
        if (!action) return;
        if (action === "queue") {
          await enqueueMessage(content);
          return;
        }
        if (pendingAttachments.length > 0) {
          setError(
            "File attachments can only be queued — queue this message or remove attachments to steer."
          );
          return;
        }
        try {
          const turnCtxs = await resolveOutgoingContexts();
          await clientRef.current.steerSession(sessionId, content, turnCtxs);
          setSteps((prev) => [
            ...prev,
            {
              _id: `optimistic_steer_${Date.now()}`,
              sequence: prev.length + 1,
              kind: "steer_message",
              content,
              createdAt: Date.now(),
            },
          ]);
        } catch (err) {
          setError(err instanceof Error ? err.message : "Failed to steer agent.");
        }
        return;
      }

      // When idle & queue is paused with existing items, append to preserve prompt order
      if (
        !isWaitingForInput &&
        messageQueue.paused &&
        messageQueue.items.length > 0 &&
        midRun.allowMessageQueue
      ) {
        await enqueueMessage(content);
        return;
      }

      const attachmentsToSend = [...pendingAttachments];
      const fileIds = attachmentsToSend.map((f) => f._id);
      setPendingAttachments([]);

      const optimisticUserStep: OrrenStep = {
        _id: `optimistic_user_${Date.now()}`,
        sequence: steps.length + 1,
        kind: "user_message",
        content,
        attachments: attachmentsToSend.map((f) => ({
          fileId: f._id,
          filename: f.filename,
          mimeType: f.mimeType,
          sizeBytes: f.sizeBytes,
          virtualPath: f.virtualPath,
        })),
        createdAt: Date.now(),
      };
      setSteps((prev) => [...prev, optimisticUserStep]);

      setIsRunning(true);
      setIsCompacting(false);
      setStreamingThinking("");
      setStreamingText("");
      setLiveTools([]);
      pendingNextRunIdRef.current = null;

      const controller = new AbortController();
      abortRef.current = controller;
      let handoffToQueuedRunId: string | null = null;

      try {
        const turnCtxs = await resolveOutgoingContexts();
        await clientRef.current.sendMessageStream(
          sessionId,
          {
            content,
            fileIds,
            ...turnCtxs,
            activeArtifactId: activeArtifactIdRef.current,
            activeDatabaseId: activeDatabaseIdRef.current,
            activeTableId: activeTableIdRef.current,
          },
          handleStreamEvent,
          controller.signal
        );

        if (abortRef.current !== controller || controller.signal.aborted) return;
        handoffToQueuedRunId = pendingNextRunIdRef.current;
        pendingNextRunIdRef.current = null;
        await loadSessionSteps(sessionId, false);
        void refreshSessions();
        void refreshEndUserStatus();
        if (handoffToQueuedRunId) {
          void attachToRunStream(sessionId, handoffToQueuedRunId);
          return;
        }
      } catch (err) {
        if (abortRef.current === controller && !controller.signal.aborted) {
          if (isOrrenLimitError(err)) {
            emitLimitEvent(err.limitInfo);
            void refreshEndUserStatus();
          } else {
            setError(
              err instanceof Error ? err.message : "Failed to send message."
            );
          }
        }
      } finally {
        if (!handoffToQueuedRunId && abortRef.current === controller) {
          setIsRunning(false);
          setIsCompacting(false);
          setStreamingThinking("");
          setStreamingText("");
          setLiveTools([]);
          abortRef.current = null;
        }
      }
    },
    [
      activeSessionDoc?.status,
      activeSessionId,
      attachToRunStream,
      config.behavior,
      createNewSession,
      enqueueMessage,
      handleStreamEvent,
      hasLiveCredentials,
      isRunning,
      loadSessionSteps,
      messageQueue.items.length,
      messageQueue.paused,
      midRunDefaultOverride,
      mode,
      pendingAttachments,
      pendingQuestions.length,
      readOnly,
      refreshSessions,
      runPreviewSimulation,
      steps.length,
    ]
  );

  const steer = useCallback(
    async (content: string) => {
      if (readOnly || !activeSessionId || !content.trim()) return;
      if (mode === "preview") {
        setSteps((prev) => [
          ...prev,
          {
            _id: `sim_steer_${Date.now()}`,
            sequence: prev.length + 1,
            kind: "steer_message",
            content: content.trim(),
            createdAt: Date.now(),
          },
        ]);
        return;
      }
      if (!clientRef.current) return;
      try {
        const turnCtxs = await resolveOutgoingContexts();
        await clientRef.current.steerSession(activeSessionId, content.trim(), turnCtxs);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to steer run.");
      }
    },
    [activeSessionId, mode, readOnly]
  );

  const cancel = useCallback(async () => {
    if (readOnly) return;
    if (mode === "preview") {
      if (activeSessionId && messageQueue.items.length > 0) {
        updatePreviewQueue(activeSessionId, (prev) => ({
          ...prev,
          paused: true,
          pauseReason: "cancelled",
        }));
      }
      resetStreamingState();
      return;
    }
    const epoch = sessionEpoch.current;
    abortRef.current?.abort();
    if (activeSessionId && clientRef.current) {
      try {
        await clientRef.current.cancelSession(activeSessionId);
        if (epoch !== sessionEpoch.current) return;
        await loadSessionSteps(activeSessionId, false);
      } catch (err) {
        if (epoch !== sessionEpoch.current) return;
        setError(err instanceof Error ? err.message : "Failed to cancel run.");
      }
    }
    if (epoch === sessionEpoch.current) resetStreamingState();
  }, [
    activeSessionId,
    loadSessionSteps,
    messageQueue.items.length,
    mode,
    readOnly,
    resetStreamingState,
    updatePreviewQueue,
  ]);

  const compactSession = useCallback(
    async (customInstructions?: string) => {
      if (readOnly || !activeSessionId || mode !== "live" || !clientRef.current) return;
      setIsCompacting(true);
      setError(null);
      try {
        await clientRef.current.compactSession(activeSessionId, customInstructions);
        await loadSessionSteps(activeSessionId, false);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to compact context."
        );
      } finally {
        setIsCompacting(false);
      }
    },
    [activeSessionId, loadSessionSteps, mode, readOnly]
  );

  const pauseSession = useCallback(async () => {
    if (readOnly || !activeSessionId || mode !== "live" || !clientRef.current) return;
    setError(null);
    try {
      await clientRef.current.pauseSession(activeSessionId);
      await loadSessionSteps(activeSessionId, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to pause sandbox.");
    }
  }, [activeSessionId, loadSessionSteps, mode, readOnly]);

  const archiveSession = useCallback(
    async (sessionId: string): Promise<OrrenSession | null> => {
      if (readOnly || !sessionId) return null;
      setError(null);
      setArchivingSessionId(sessionId);
      try {
        if (mode === "preview") {
          const archivedAt = Date.now();
          let updatedSession: OrrenSession | null = null;
          setPreviewAllSessions((prev) =>
            prev.map((s) => {
              if (s._id !== sessionId) return s;
              updatedSession = { ...s, archivedAt: s.archivedAt ?? archivedAt };
              return updatedSession;
            })
          );
          if (updatedSession) {
            if (activeSessionId === sessionId) {
              setActiveSessionDoc(updatedSession);
            }
            setSessions((prev) =>
              sessionArchiveFilter === "active"
                ? prev.filter((s) => s._id !== sessionId)
                : prev.map((s) => (s._id === sessionId ? updatedSession! : s))
            );
            if (archivedSessionsExpanded) {
              setArchivedSessions((prev) => [
                updatedSession!,
                ...prev.filter((s) => s._id !== sessionId),
              ]);
            }
          }
          return updatedSession;
        }
        if (!clientRef.current || !hasLiveCredentials) return null;
        const res = await clientRef.current.archiveSession(sessionId);
        const updated = res.session;
        if (updated) {
          if (activeSessionId === sessionId) {
            setActiveSessionDoc(updated);
          }
          setSessions((prev) =>
            sessionArchiveFilter === "active"
              ? prev.filter((s) => s._id !== sessionId)
              : prev.map((s) => (s._id === sessionId ? updated : s))
          );
          if (archivedSessionsExpanded) {
            setArchivedSessions((prev) => [
              updated,
              ...prev.filter((s) => s._id !== sessionId),
            ]);
          }
        } else if (sessionArchiveFilter === "active") {
          setSessions((prev) => prev.filter((s) => s._id !== sessionId));
        }
        return updated;
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to archive session."
        );
        return null;
      } finally {
        setArchivingSessionId(null);
      }
    },
    [activeSessionId, archivedSessionsExpanded, hasLiveCredentials, mode, readOnly, sessionArchiveFilter]
  );

  const unarchiveSession = useCallback(
    async (sessionId: string): Promise<OrrenSession | null> => {
      if (readOnly || !sessionId) return null;
      setError(null);
      setArchivingSessionId(sessionId);
      try {
        if (mode === "preview") {
          let updatedSession: OrrenSession | null = null;
          setPreviewAllSessions((prev) =>
            prev.map((s) => {
              if (s._id !== sessionId) return s;
              updatedSession = { ...s, archivedAt: null };
              return updatedSession;
            })
          );
          if (updatedSession) {
            if (activeSessionId === sessionId) {
              setActiveSessionDoc(updatedSession);
            }
            setArchivedSessions((prev) => prev.filter((s) => s._id !== sessionId));
            setSessions((prev) => {
              if (sessionArchiveFilter === "archived") {
                return prev.filter((s) => s._id !== sessionId);
              }
              const exists = prev.some((s) => s._id === sessionId);
              return exists
                ? prev.map((s) => (s._id === sessionId ? updatedSession! : s))
                : [updatedSession!, ...prev];
            });
          }
          return updatedSession;
        }
        if (!clientRef.current || !hasLiveCredentials) return null;
        const res = await clientRef.current.unarchiveSession(sessionId);
        const updated = res.session;
        setArchivedSessions((prev) => prev.filter((s) => s._id !== sessionId));
        if (updated) {
          if (activeSessionId === sessionId) {
            setActiveSessionDoc(updated);
          }
          setSessions((prev) => {
            if (sessionArchiveFilter === "archived") {
              return prev.filter((s) => s._id !== sessionId);
            }
            const exists = prev.some((s) => s._id === sessionId);
            return exists
              ? prev.map((s) => (s._id === sessionId ? updated : s))
              : [updated, ...prev];
          });
        } else if (sessionArchiveFilter === "archived") {
          setSessions((prev) => prev.filter((s) => s._id !== sessionId));
        }
        return updated;
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to unarchive session."
        );
        return null;
      } finally {
        setArchivingSessionId(null);
      }
    },
    [activeSessionId, hasLiveCredentials, mode, readOnly, sessionArchiveFilter]
  );

  const updateMcpPlaceholders = useCallback(
    async (
      placeholders: Record<string, string>,
      patchMode: "merge" | "replace" = "merge"
    ) => {
      if (readOnly || !activeSessionId || mode !== "live" || !clientRef.current) return;
      setError(null);
      await clientRef.current.updateMcpPlaceholders(
        activeSessionId,
        placeholders,
        patchMode
      );
      await loadSessionSteps(activeSessionId, false);
    },
    [activeSessionId, loadSessionSteps, mode, readOnly]
  );

  const updateCliPlaceholders = useCallback(
    async (
      placeholders: Record<string, string>,
      patchMode: "merge" | "replace" = "merge"
    ) => {
      if (readOnly || !activeSessionId || mode !== "live" || !clientRef.current) return;
      setError(null);
      await clientRef.current.updateCliPlaceholders(
        activeSessionId,
        placeholders,
        patchMode
      );
      await loadSessionSteps(activeSessionId, false);
    },
    [activeSessionId, loadSessionSteps, mode, readOnly]
  );

  const updateSessionContext = useCallback(
    async (
      context: OrrenCustomContext | null,
      options?: { merge?: boolean }
    ) => {
      if (readOnly || !activeSessionId || mode !== "live" || !clientRef.current) return;
      setError(null);
      const res = await clientRef.current.updateSessionContext(
        activeSessionId,
        context,
        options
      );
      if (res.session) {
        setActiveSessionDoc(res.session);
      } else {
        await loadSessionSteps(activeSessionId, false);
      }
    },
    [activeSessionId, loadSessionSteps, mode, readOnly]
  );

  const refreshMcpConnectLink = useCallback(
    async (mcpServerId: string) => {
      if (!activeSessionId || mode !== "live" || !clientRef.current) return null;
      return clientRef.current.createMcpConnectLink(activeSessionId, mcpServerId);
    },
    [activeSessionId, mode]
  );

  const loadGalleryFile = useCallback(async (fileId: string) => {
    if (!activeSessionId || !clientRef.current) return null;
    return clientRef.current.downloadFileBlob(activeSessionId, fileId);
  }, [activeSessionId]);
  const gallery = useOrrenImageGallery(
    activeSessionId,
    mode === "live" && hasLiveCredentials ? loadGalleryFile : null,
    setError
  );
  const {
    filePreviewUrls, filePreviewErrors, requestFilePreviewUrl, registerLocalPreviewUrl,
    galleryState, openImageGallery, closeImageGallery, setGalleryIndex, downloadSessionFile,
  } = gallery;

  useEffect(() => {
    onGalleryOpenChange?.(Boolean(galleryState));
  }, [galleryState, onGalleryOpenChange]);

  const uploadAttachment = useCallback(
    async (file: File) => {
      if (readOnly || !config.behavior.allowFileUploads) return;
      if (mode === "preview") {
        const fakeId = `sim_file_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const fake: OrrenUploadedFile = {
          _id: fakeId,
          filename: file.name,
          mimeType: file.type || "application/octet-stream",
          sizeBytes: file.size,
          status: "ready",
        };
        registerLocalPreviewUrl(fakeId, file);
        setPendingAttachments((prev) => [...prev, fake]);
        setSessionFiles((prev) => [fake, ...prev]);
        return;
      }
      if (!clientRef.current || !hasLiveCredentials) return;
      setUploadingFile(true);
      setError(null);
      try {
        let sessionId = activeSessionId;
        if (!sessionId) {
          if (persistentMode) {
            const startedList = persistentPayloadRef.current?.started ?? [];
            const targetAgent =
              effectiveSelectedAgentId ?? startedList[0]?.agentId;
            const existingThread = startedList.find(
              (t) => t.agentId === targetAgent
            );
            if (existingThread) {
              sessionId = existingThread.sessionId;
              setActiveSessionId(sessionId);
            } else if (targetAgent) {
              const opened = await clientRef.current.openPersistentAgent(targetAgent);
              sessionId = opened.session._id;
              setActiveSessionId(sessionId);
            } else {
              return;
            }
          } else {
            const created = await createNewSession();
            if (!created) return;
            sessionId = created._id;
          }
        }
        const uploaded = await clientRef.current.uploadFile(sessionId, file);
        registerLocalPreviewUrl(uploaded._id, file);
        setPendingAttachments((prev) => [...prev, uploaded]);
        setSessionFiles((prev) => [uploaded, ...prev]);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to upload file.");
      } finally {
        setUploadingFile(false);
      }
    },
    [
      activeSessionId,
      config.behavior.allowFileUploads,
      createNewSession,
      effectiveSelectedAgentId,
      hasLiveCredentials,
      mode,
      persistentMode,
      readOnly,
      registerLocalPreviewUrl,
    ]
  );

  const removeAttachment = useCallback(
    async (fileId: string) => {
      setPendingAttachments((prev) => prev.filter((f) => f._id !== fileId));
      setSessionFiles((prev) => prev.filter((f) => f._id !== fileId));
      if (mode === "live" && activeSessionId && clientRef.current) {
        try {
          await clientRef.current.deleteFile(activeSessionId, fileId);
        } catch {
          // ignore cleanup failure
        }
      }
    },
    [activeSessionId, mode]
  );

  const refreshSessionFiles = useCallback(async () => {
    if (!activeSessionId) return;
    await refreshSessionFilesFor(activeSessionId);
  }, [activeSessionId, refreshSessionFilesFor]);

  const deleteSessionFile = useCallback(
    async (fileId: string) => {
      if (readOnly) return;
      setSessionFiles((prev) => prev.filter((f) => f._id !== fileId));
      setPendingAttachments((prev) => prev.filter((f) => f._id !== fileId));
      if (mode === "live" && activeSessionId && clientRef.current) {
        try {
          await clientRef.current.deleteFile(activeSessionId, fileId);
        } catch (err) {
          setError(err instanceof Error ? err.message : "Failed to delete file.");
        }
      }
    },
    [activeSessionId, mode, readOnly]
  );

  const activeSession = useMemo(() => {
    if (!activeSessionId) return null;
    const fromList =
      sessions.find((s) => s._id === activeSessionId) ??
      archivedSessions.find((s) => s._id === activeSessionId);
    if (fromList) return fromList;
    if (activeSessionDoc && activeSessionDoc._id === activeSessionId) {
      return activeSessionDoc;
    }
    return null;
  }, [sessions, archivedSessions, activeSessionId, activeSessionDoc]);

  const resolvedAgent = useMemo(
    () => ({
      name:
        agentOverride?.name ||
        (config.behavior.allowAgentSelection && selectedAgent?.name
          ? selectedAgent.name
          : activeSession?.agentName ||
            selectedAgent?.name ||
            config.identity.agentName ||
            "Assistant"),
      avatarUrl:
        agentOverride?.avatarUrl ??
        selectedAgent?.avatarUrl ??
        config.identity.agentAvatarUrl,
    }),
    [
      activeSession?.agentName,
      agentOverride,
      config.behavior.allowAgentSelection,
      config.identity.agentAvatarUrl,
      config.identity.agentName,
      selectedAgent,
    ]
  );

  const resolvedUser = useMemo(
    () => ({
      name: persistentMode
        ? "You"
        : userOverride?.name || config.identity.userName || "You",
      avatarUrl: userOverride?.avatarUrl ?? config.identity.userAvatarUrl,
    }),
    [
      persistentMode,
      userOverride,
      config.identity.userName,
      config.identity.userAvatarUrl,
    ]
  );

  const isAnonymousUser = useMemo(() => {
    if (publicEmbedId) return true;
    const uid = activeSessionDoc?.userId || userId;
    return Boolean(uid && uid.startsWith("anon:"));
  }, [activeSessionDoc?.userId, publicEmbedId, userId]);

  const refreshToolApprovalPreferences = useCallback(async () => {
    if (mode === "preview") return;
    if (!clientRef.current || !hasLiveCredentials || isAnonymousUser) {
      setToolApprovalPreferences([]);
      return;
    }
    setToolApprovalPreferencesLoading(true);
    try {
      const targetAgentId =
        activeSessionDoc?.agentId ?? effectiveSelectedAgentId ?? undefined;
      const res =
        await clientRef.current.listToolApprovalPreferences(targetAgentId);
      setToolApprovalPreferences(res.preferences ?? []);
    } catch {
      // Non-fatal
    } finally {
      setToolApprovalPreferencesLoading(false);
    }
  }, [
    activeSessionDoc?.agentId,
    effectiveSelectedAgentId,
    hasLiveCredentials,
    isAnonymousUser,
    mode,
  ]);

  useEffect(() => {
    if (mode === "live" && hasLiveCredentials && !isAnonymousUser) {
      void refreshToolApprovalPreferences();
    }
  }, [
    mode,
    hasLiveCredentials,
    isAnonymousUser,
    activeSessionDoc?.agentId,
    effectiveSelectedAgentId,
    refreshToolApprovalPreferences,
  ]);

  const revokeToolApprovalPreference = useCallback(
    async (preferenceId: string) => {
      if (readOnly || !preferenceId) return;
      setRevokingPreferenceId(preferenceId);
      setError(null);
      try {
        if (mode === "preview") {
          setToolApprovalPreferences((prev) =>
            prev.filter((p) => p.preferenceId !== preferenceId)
          );
          return;
        }
        if (!clientRef.current || !hasLiveCredentials) return;
        await clientRef.current.revokeToolApprovalPreference(preferenceId);
        setToolApprovalPreferences((prev) =>
          prev.filter((p) => p.preferenceId !== preferenceId)
        );
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to revoke tool approval preference."
        );
      } finally {
        setRevokingPreferenceId(null);
      }
    },
    [hasLiveCredentials, mode, readOnly]
  );

  const resolveToolApproval = useCallback(
    async (
      approvalId: string,
      payload: {
        decision: OrrenToolApprovalDecision;
        scope?: OrrenToolApprovalScope;
        reason?: string;
      }
    ) => {
      if (readOnly || !approvalId) return;
      setError(null);
      setResolvingApprovalId(approvalId);
      const scope = payload.scope ?? "once";
      try {
        if (mode === "preview") {
          const isApprove = payload.decision === "approve";
          const simulatedResult = isApprove
            ? JSON.stringify(
                {
                  creditMemoId: "cm_9f8a21b4",
                  customerId: "cus_northstar_8841",
                  amountUsd: 1250,
                  status: "issued",
                },
                null,
                2
              )
            : `Tool execution denied: the user decided to deny execution of "stripe/issue_credit_memo".${payload.reason?.trim() ? ` User reason: ${payload.reason.trim()}` : ""}`;
          setSteps((prev) => {
            const next = prev.map((st) =>
              st.approvalId === approvalId
                ? {
                    ...st,
                    approvalStatus: (isApprove ? "approved" : "denied") as
                      | "approved"
                      | "denied",
                    approvalScope: scope,
                    approvalReason: payload.reason?.trim() || undefined,
                    approvalResolution: (isApprove
                      ? scope === "always"
                        ? "approved_always"
                        : scope === "session"
                          ? "approved_session"
                          : "approved_once"
                      : scope === "session"
                        ? "denied_session"
                        : "denied_once") as OrrenStep["approvalResolution"],
                    toolResult: simulatedResult,
                    isError: !isApprove,
                  }
                : st
            );
            if (activeSessionId) {
              setPreviewStepsMap((m) => ({ ...m, [activeSessionId]: next }));
            }
            return next;
          });
          if (isApprove && scope === "always") {
            const now = Date.now();
            setToolApprovalPreferences((prev) => [
              ...prev.filter(
                (p) =>
                  !(
                    p.serverName === "stripe" &&
                    p.toolName === "issue_credit_memo"
                  )
              ),
              {
                _id: `sample_pref_${now}`,
                preferenceId: `sample_pref_${now}`,
                agentId: activeSessionDoc?.agentId || "sample_agent_rev",
                agentName: activeSessionDoc?.agentName || "Revenue Analyst",
                toolSource: "mcp",
                mcpServerId: "sample_mcp_stripe",
                serverName: "stripe",
                toolName: "issue_credit_memo",
                decision: "approve",
                createdAt: now,
                updatedAt: now,
              },
            ]);
          }
          return;
        }

        if (!clientRef.current || !hasLiveCredentials || !activeSessionId) return;

        const optimisticStatus =
          payload.decision === "approve" ? "approved" : "denied";
        const applyOptimisticDecision = () => {
          setPendingApprovals((prev) =>
            prev.filter((a) => a.approvalId !== approvalId)
          );
          setLiveTools((prev) =>
            prev.map((t) =>
              t.approvalId === approvalId
                ? {
                    ...t,
                    approvalStatus: optimisticStatus,
                    approvalScope: scope,
                    approvalReason: payload.reason,
                  }
                : t
            )
          );
          setSteps((prev) =>
            prev.map((s) =>
              s.approvalId === approvalId
                ? {
                    ...s,
                    approvalStatus: optimisticStatus,
                    approvalScope: scope,
                    approvalReason: payload.reason,
                  }
                : s
            )
          );
        };

        const hasOpenStream = Boolean(
          abortRef.current && !abortRef.current.signal.aborted
        );
        if (hasOpenStream) {
          applyOptimisticDecision();
          await clientRef.current.resolveApproval(activeSessionId, approvalId, {
            decision: payload.decision,
            scope,
            reason: payload.reason,
            async: true,
          });
          if (payload.decision === "approve" && scope === "always") {
            void refreshToolApprovalPreferences();
          }
          return;
        }

        applyOptimisticDecision();
        setIsRunning(true);
        const controller = new AbortController();
        abortRef.current = controller;
        try {
          await clientRef.current.resolveApprovalStream(
            activeSessionId,
            approvalId,
            {
              decision: payload.decision,
              scope,
              reason: payload.reason,
            },
            handleStreamEvent,
            controller.signal
          );
          if (abortRef.current !== controller || controller.signal.aborted) return;
          await loadSessionSteps(activeSessionId, false);
          void refreshSessions();
          if (payload.decision === "approve" && scope === "always") {
            void refreshToolApprovalPreferences();
          }
        } finally {
          if (abortRef.current === controller) {
            setIsRunning(false);
            setIsCompacting(false);
            setStreamingThinking("");
            setStreamingText("");
            setLiveTools([]);
            abortRef.current = null;
          }
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to resolve tool approval."
        );
      } finally {
        setResolvingApprovalId(null);
      }
    },
    [
      activeSessionDoc?.agentId,
      activeSessionDoc?.agentName,
      activeSessionId,
      handleStreamEvent,
      hasLiveCredentials,
      loadSessionSteps,
      mode,
      readOnly,
      refreshSessions,
      refreshToolApprovalPreferences,
    ]
  );

  const resolveUserQuestion = useCallback(
    async (
      questionId: string,
      payload: {
        action: "answer" | "dismiss";
        answers?: OrrenUserQuestionAnswerItem[];
        feedback?: {
          rating: OrrenFeedbackRating;
          comment?: string;
          category?: string;
        };
      }
    ) => {
      if (readOnly || !questionId) return;
      setError(null);
      setResolvingQuestionId(questionId);
      const nextStatus = payload.action === "dismiss" ? "dismissed" : "answered";
      try {
        if (mode === "preview") {
          const simulatedResult =
            payload.action === "dismiss"
              ? JSON.stringify({ status: "dismissed" })
              : JSON.stringify({
                  status: "answered",
                  answers: payload.answers ?? [],
                });
          setSteps((prev) => {
            const next = prev.map((st) =>
              st.questionId === questionId
                ? {
                    ...st,
                    questionStatus: nextStatus as OrrenStep["questionStatus"],
                    toolResult: simulatedResult,
                  }
                : st
            );
            if (activeSessionId) {
              setPreviewStepsMap((m) => ({ ...m, [activeSessionId]: next }));
            }
            return next;
          });
          setPendingQuestions((prev) =>
            prev.filter((q) => q.questionId !== questionId)
          );
          return;
        }

        if (!clientRef.current || !hasLiveCredentials || !activeSessionId) return;

        const applyOptimistic = () => {
          setPendingQuestions((prev) =>
            prev.filter((q) => q.questionId !== questionId)
          );
          setLiveTools((prev) =>
            prev.map((t) =>
              t.questionId === questionId
                ? { ...t, questionStatus: nextStatus }
                : t
            )
          );
          setSteps((prev) =>
            prev.map((s) =>
              s.questionId === questionId
                ? { ...s, questionStatus: nextStatus }
                : s
            )
          );
        };

        const hasOpenStream = Boolean(
          abortRef.current && !abortRef.current.signal.aborted
        );
        if (hasOpenStream) {
          applyOptimistic();
          await clientRef.current.resolveQuestion(activeSessionId, questionId, {
            ...payload,
            async: true,
          });
          return;
        }

        applyOptimistic();
        setIsRunning(true);
        const controller = new AbortController();
        abortRef.current = controller;
        try {
          await clientRef.current.resolveQuestionStream(
            activeSessionId,
            questionId,
            payload,
            handleStreamEvent,
            controller.signal
          );
          if (abortRef.current !== controller || controller.signal.aborted) return;
          await loadSessionSteps(activeSessionId, false);
          void refreshSessions();
        } finally {
          if (abortRef.current === controller) {
            setIsRunning(false);
            setIsCompacting(false);
            setStreamingThinking("");
            setStreamingText("");
            setLiveTools([]);
            abortRef.current = null;
          }
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to submit response."
        );
      } finally {
        setResolvingQuestionId(null);
      }
    },
    [
      activeSessionId,
      handleStreamEvent,
      hasLiveCredentials,
      loadSessionSteps,
      mode,
      readOnly,
      refreshSessions,
    ]
  );

  const submitFeedback = useCallback(
    async (payload: {
      scope: OrrenFeedbackScope;
      rating: OrrenFeedbackRating;
      stepId?: string;
      comment?: string;
      category?: string;
      source?: OrrenFeedbackSource;
      requestId?: string;
      questionId?: string;
    }): Promise<OrrenFeedbackRecord | null> => {
      if (readOnly) return null;
      const key =
        payload.scope === "message"
          ? `msg:${payload.stepId ?? ""}`
          : payload.questionId
            ? `q:${payload.questionId}`
            : "session";
      setSubmittingFeedbackKey(key);
      setError(null);
      try {
        if (mode === "preview") {
          const now = Date.now();
          const fakeRecord: OrrenFeedbackRecord = {
            _id: `preview_fb_${key}`,
            feedbackId: `preview_fb_${key}`,
            sessionId: activeSessionId || "sample_session_1",
            agentId: activeSessionDoc?.agentId || "sample_agent_rev",
            agentName: activeSessionDoc?.agentName || "Revenue Analyst",
            scope: payload.scope,
            stepId: payload.stepId ?? null,
            requestId: payload.requestId ?? null,
            questionId: payload.questionId ?? null,
            source:
              payload.source ??
              (payload.scope === "message" ? "ui_message" : "ui_session"),
            rating: payload.rating,
            comment: payload.comment?.trim() || null,
            category: payload.category?.trim() || null,
            createdAt: now,
            updatedAt: now,
          };
          setSessionFeedbackList((prev) => {
            const withoutMatch = prev.filter((item) => {
              if (payload.scope === "message") {
                return !(item.scope === "message" && item.stepId === payload.stepId);
              }
              return !(item.scope === "session" && item.source !== "agent_tool");
            });
            return [...withoutMatch, fakeRecord];
          });
          return fakeRecord;
        }

        if (!clientRef.current || !hasLiveCredentials || !activeSessionId) {
          return null;
        }

        // If resolving a blocking feedback request card without an open stream, stream the resume
        const isPendingBlocking = Boolean(
          payload.questionId &&
            pendingQuestions.some((q) => q.questionId === payload.questionId)
        );
        const hasOpenStream = Boolean(
          abortRef.current && !abortRef.current.signal.aborted
        );
        if (isPendingBlocking && payload.questionId && !hasOpenStream) {
          setPendingQuestions((prev) =>
            prev.filter((q) => q.questionId !== payload.questionId)
          );
          setIsRunning(true);
          const controller = new AbortController();
          abortRef.current = controller;
          try {
            await clientRef.current.submitBlockingFeedbackStream(
              activeSessionId,
              {
                scope: payload.scope,
                rating: payload.rating,
                comment: payload.comment,
                category: payload.category,
                source: payload.source ?? "agent_card",
                requestId: payload.requestId,
                questionId: payload.questionId,
              },
              handleStreamEvent,
              controller.signal
            );
            if (abortRef.current !== controller || controller.signal.aborted) {
              return null;
            }
            await loadSessionSteps(activeSessionId, false);
            void refreshSessions();
          } finally {
            if (abortRef.current === controller) {
              setIsRunning(false);
              setIsCompacting(false);
              setStreamingThinking("");
              setStreamingText("");
              setLiveTools([]);
              abortRef.current = null;
            }
          }
          return null;
        }

        const res = await clientRef.current.submitSessionFeedback(
          activeSessionId,
          payload
        );
        const saved = res.feedback;
        setSessionFeedbackList((prev) => {
          const exists = prev.some((i) => i.feedbackId === saved.feedbackId);
          return exists
            ? prev.map((i) => (i.feedbackId === saved.feedbackId ? saved : i))
            : [...prev, saved];
        });
        if (payload.questionId) {
          setPendingQuestions((prev) =>
            prev.filter((q) => q.questionId !== payload.questionId)
          );
        }
        return saved;
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to submit feedback."
        );
        return null;
      } finally {
        setSubmittingFeedbackKey(null);
      }
    },
    [
      activeSessionDoc?.agentId,
      activeSessionDoc?.agentName,
      activeSessionId,
      handleStreamEvent,
      hasLiveCredentials,
      loadSessionSteps,
      mode,
      pendingQuestions,
      readOnly,
      refreshSessions,
    ]
  );

  const deleteFeedback = useCallback(
    async (feedbackId: string) => {
      if (readOnly || !feedbackId) return;
      setSubmittingFeedbackKey(`del:${feedbackId}`);
      setError(null);
      try {
        if (mode === "preview") {
          setSessionFeedbackList((prev) =>
            prev.filter((i) => i.feedbackId !== feedbackId)
          );
          return;
        }
        if (!clientRef.current || !hasLiveCredentials || !activeSessionId) {
          return;
        }
        await clientRef.current.deleteSessionFeedback(activeSessionId, feedbackId);
        setSessionFeedbackList((prev) =>
          prev.filter((i) => i.feedbackId !== feedbackId)
        );
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to remove feedback."
        );
      } finally {
        setSubmittingFeedbackKey(null);
      }
    },
    [activeSessionId, hasLiveCredentials, mode, readOnly]
  );

  const sessionFeedback = useMemo(() => {
    const candidates = sessionFeedbackList.filter(
      (f) => f.scope === "session" && f.source !== "agent_tool"
    );
    if (candidates.length > 0) return candidates[candidates.length - 1] ?? null;
    const anySession = sessionFeedbackList.filter((f) => f.scope === "session");
    return anySession[anySession.length - 1] ?? null;
  }, [sessionFeedbackList]);

  const messageFeedbackByStepId = useMemo(() => {
    const map: Record<string, OrrenFeedbackRecord> = {};
    for (const f of sessionFeedbackList) {
      if (f.scope === "message" && f.stepId) {
        map[f.stepId] = f;
      }
    }
    return map;
  }, [sessionFeedbackList]);

  const cssVars = useMemo(() => {
    const widgetSize = resolveFloatingWidgetSize(config.layout);
    return {
      ...themeToCssVariables(config.theme),
      "--orren-widget-width": `${widgetSize.popoverWidth}px`,
      "--orren-widget-height": `${widgetSize.popoverHeight}px`,
    } as React.CSSProperties;
  }, [config.theme, config.layout]);

  const EMPTY_COMPUTER: OrrenUserComputerStatus = useMemo(
    () => ({
      provisioned: false,
      computerId: null,
      sandboxId: null,
      sandboxStatus: "none",
      pauseAt: null,
      lastActiveAt: null,
      provisionCount: 0,
      displays: [],
    }),
    []
  );

  const [fetchedPersistentPayload, setFetchedPersistentPayload] =
    useState<OrrenPersistentListPayload | null>(null);
  const [previewPersistentPayload, setPreviewPersistentPayload] =
    useState<OrrenPersistentListPayload>(ORREN_SAMPLE_PERSISTENT_PAYLOAD);
  const [persistentLoading, setPersistentLoading] = useState(false);
  const [openingPersistentAgentId, setOpeningPersistentAgentId] = useState<
    string | null
  >(null);
  const [computerActionBusy, setComputerActionBusy] = useState(false);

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
  }, [
    EMPTY_COMPUTER,
    fetchedPersistentPayload,
    livePersistentPayload,
    mode,
    previewPersistentPayload,
  ]);

  useEffect(() => {
    persistentPayloadRef.current = effectivePersistentPayload;
  }, [effectivePersistentPayload]);

  const refreshPersistentAgents = useCallback(async () => {
    if (mode === "preview" || !hasLiveCredentials) return;
    const client = clientRef.current;
    if (!client) return;
    setPersistentLoading(true);
    try {
      const payload = await client.listPersistentAgents();
      setFetchedPersistentPayload(payload);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load persistent agents."
      );
    } finally {
      setPersistentLoading(false);
    }
  }, [hasLiveCredentials, mode]);

  useEffect(() => {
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
    authToken,
    hasLiveCredentials,
    livePersistentPayload,
    mode,
    organizationId,
    persistentMode,
    refreshPersistentAgents,
  ]);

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
          return (
            sessions.find((s) => s._id === existing.sessionId) ?? null
          );
        }
        const avail = previewPersistentPayload.available.find(
          (a) => a.agentId === targetAgentId
        );
        if (!avail) return null;
        const newSessId = `sample_persistent_${targetAgentId}`;
        const newThread: OrrenPersistentAgentThread = {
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
      if (!client) return null;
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
        if (!livePersistentPayload) {
          void refreshPersistentAgents();
        }
        return res.session;
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to open persistent agent."
        );
        return null;
      } finally {
        setOpeningPersistentAgentId(null);
      }
    },
    [
      livePersistentPayload,
      mode,
      onSelectPersistentAgent,
      previewPersistentPayload,
      refreshPersistentAgents,
      selectSession,
      sessions,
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
      if (!client) return;
      setError(null);
      try {
        await client.switchPersistentEnvironment(
          targetAgentId,
          targetEnvironment
        );
        if (!livePersistentPayload) {
          await refreshPersistentAgents();
        }
        await refreshActiveSession();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to switch environment."
        );
      }
    },
    [livePersistentPayload, mode, refreshActiveSession, refreshPersistentAgents]
  );

  const hidePersistentAgent = useCallback(
    async (targetAgentId: string) => {
      if (mode === "preview") {
        setPreviewPersistentPayload((prev) => {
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
        });
        return;
      }
      const client = clientRef.current;
      if (!client) return;
      setError(null);
      try {
        await client.hidePersistentAgent(targetAgentId);
        if (!livePersistentPayload) {
          await refreshPersistentAgents();
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to hide persistent agent."
        );
      }
    },
    [livePersistentPayload, mode, refreshPersistentAgents]
  );

  const resetPersistentAgent = useCallback(
    async (targetAgentId: string): Promise<OrrenSession | null> => {
      if (mode === "preview") {
        return null;
      }
      const client = clientRef.current;
      if (!client) return null;
      setOpeningPersistentAgentId(targetAgentId);
      setError(null);
      try {
        const res = await client.resetPersistentAgent(targetAgentId);
        await selectSession(res.session._id);
        onSelectPersistentAgent?.(targetAgentId, res.session._id);
        if (!livePersistentPayload) {
          await refreshPersistentAgents();
        }
        return res.session;
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to reset persistent thread."
        );
        return null;
      } finally {
        setOpeningPersistentAgentId(null);
      }
    },
    [
      livePersistentPayload,
      mode,
      onSelectPersistentAgent,
      refreshPersistentAgents,
      selectSession,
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
      const client = clientRef.current;
      if (!client) return;
      setComputerActionBusy(true);
      setError(null);
      try {
        await client.wakePersistentComputer(targetAgentId);
        if (!livePersistentPayload) {
          await refreshPersistentAgents();
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to wake computer."
        );
      } finally {
        setComputerActionBusy(false);
      }
    },
    [livePersistentPayload, mode, refreshPersistentAgents]
  );

  const pauseComputer = useCallback(async () => {
    if (mode === "preview") {
      setPreviewPersistentPayload((prev) => ({
        ...prev,
        computer: {
          ...prev.computer,
          sandboxStatus: "paused",
          pauseAt: null,
        },
      }));
      return;
    }
    const client = clientRef.current;
    if (!client) return;
    setComputerActionBusy(true);
    setError(null);
    try {
      await client.pausePersistentComputer();
      if (!livePersistentPayload) {
        await refreshPersistentAgents();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to pause computer."
      );
    } finally {
      setComputerActionBusy(false);
    }
  }, [livePersistentPayload, mode, refreshPersistentAgents]);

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
    if (!client) return;
    setComputerActionBusy(true);
    setError(null);
    try {
      await client.resetPersistentComputer();
      if (!livePersistentPayload) {
        await refreshPersistentAgents();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to reset computer."
      );
    } finally {
      setComputerActionBusy(false);
    }
  }, [livePersistentPayload, mode, refreshPersistentAgents]);

  const createDisplayTicket = useCallback(
    async (
      targetAgentId: string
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
            sandboxStatus: effectivePersistentPayload.computer.sandboxStatus,
          },
          wsUrl: "",
        };
      }
      const client = clientRef.current;
      if (!client) return null;
      const ticket = await client.createDisplayStreamTicket(targetAgentId);
      const wsUrl = client.getDisplayStreamWsUrl(ticket.ticket);
      return { ticket, wsUrl };
    },
    [effectivePersistentPayload.computer.sandboxStatus, mode]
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
      const byAgent = effectivePersistentPayload.started.find(
        (t) => t.agentId === effectiveSelectedAgentId
      );
      if (byAgent) return byAgent;
    }
    return null;
  }, [
    activeSessionId,
    effectivePersistentPayload.started,
    effectiveSelectedAgentId,
    persistentMode,
  ]);

  const previewMemoryRef = useRef<{
    user: Map<string, string>;
    agent: Map<string, string>;
  }>({
    user: new Map([
      [
        "MEMORY.md",
        "# User Preferences\n\n- Prefers concise bullet points with concrete examples.\n- Timezone: America/Los_Angeles.\n",
      ],
    ]),
    agent: new Map([
      [
        "MEMORY.md",
        "# Agent Notes\n\n- Working on Q4 onboarding redesign.\n",
      ],
    ]),
  });

  const getMemoryOverview = useCallback(async (): Promise<OrrenMemoryOverview> => {
    if (mode === "preview") {
      const userFiles = Array.from(previewMemoryRef.current.user.entries());
      const agentFiles = Array.from(previewMemoryRef.current.agent.entries());
      const now = Date.now();
      return {
        userMemory: {
          usedBytes: userFiles.reduce((s, [, c]) => s + c.length, 0),
          limitBytes: 512 * 1024,
          fileCount: userFiles.length,
          maxFiles: 50,
          updatedAt: userFiles.length > 0 ? now : null,
        },
        agentMemories: [
          {
            agentId: effectiveSelectedAgentId || "preview-agent",
            agentName: resolvedAgent.name,
            usedBytes: agentFiles.reduce((s, [, c]) => s + c.length, 0),
            limitBytes: 256 * 1024,
            fileCount: agentFiles.length,
            maxFiles: 50,
            updatedAt: agentFiles.length > 0 ? now : null,
          },
        ],
      };
    }
    const client = clientRef.current;
    if (!client) {
      throw new Error("Memory client is not initialized.");
    }
    return client.getMemoryOverview();
  }, [effectiveSelectedAgentId, mode, resolvedAgent.name]);

  const listMemoryFiles = useCallback(
    async (
      scope: OrrenMemoryScope,
      agentId?: string
    ): Promise<OrrenMemoryFileList> => {
      if (mode === "preview") {
        const map =
          scope === "user"
            ? previewMemoryRef.current.user
            : previewMemoryRef.current.agent;
        const now = Date.now();
        const files = Array.from(map.entries()).map(([p, content]) => ({
          path: p,
          byteSize: content.length,
          lineCount: content.split("\n").length,
          createdAt: now,
          updatedAt: now,
        }));
        return {
          scope,
          agentId: scope === "agent" ? agentId ?? "preview-agent" : null,
          usedBytes: files.reduce((s, f) => s + f.byteSize, 0),
          limitBytes: scope === "user" ? 512 * 1024 : 256 * 1024,
          fileCount: files.length,
          maxFiles: 50,
          maxFileBytes: 64 * 1024,
          files,
        };
      }
      const client = clientRef.current;
      if (!client) throw new Error("Memory client is not initialized.");
      return client.listMemoryFiles(scope, agentId);
    },
    [mode]
  );

  const readMemoryFile = useCallback(
    async (
      scope: OrrenMemoryScope,
      path: string,
      agentId?: string
    ): Promise<{ file: OrrenMemoryFileContent }> => {
      if (mode === "preview") {
        const map =
          scope === "user"
            ? previewMemoryRef.current.user
            : previewMemoryRef.current.agent;
        const content = map.get(path) ?? "";
        const now = Date.now();
        return {
          file: {
            scope,
            agentId: scope === "agent" ? agentId ?? "preview-agent" : null,
            path,
            content,
            byteSize: content.length,
            lineCount: content.split("\n").length,
            createdAt: now,
            updatedAt: now,
          },
        };
      }
      const client = clientRef.current;
      if (!client) throw new Error("Memory client is not initialized.");
      return client.readMemoryFile(scope, path, agentId);
    },
    [mode]
  );

  const writeMemoryFile = useCallback(
    async (payload: {
      scope: OrrenMemoryScope;
      agentId?: string;
      path: string;
      content: string;
    }) => {
      if (mode === "preview") {
        const map =
          payload.scope === "user"
            ? previewMemoryRef.current.user
            : previewMemoryRef.current.agent;
        const cleanPath = payload.path.endsWith(".md")
          ? payload.path
          : `${payload.path}.md`;
        map.set(cleanPath, payload.content);
        const usedBytes = Array.from(map.values()).reduce(
          (s, c) => s + c.length,
          0
        );
        return {
          scope: payload.scope,
          agentId:
            payload.scope === "agent"
              ? payload.agentId ?? "preview-agent"
              : null,
          path: cleanPath,
          byteSize: payload.content.length,
          lineCount: payload.content.split("\n").length,
          usedBytes,
          limitBytes: payload.scope === "user" ? 512 * 1024 : 256 * 1024,
          fileCount: map.size,
          maxFiles: 50,
          updatedAt: Date.now(),
        };
      }
      const client = clientRef.current;
      if (!client) throw new Error("Memory client is not initialized.");
      return client.writeMemoryFile(payload);
    },
    [mode]
  );

  const deleteMemoryFile = useCallback(
    async (
      scope: OrrenMemoryScope,
      options: { path?: string; agentId?: string; clearAll?: boolean }
    ) => {
      if (mode === "preview") {
        const map =
          scope === "user"
            ? previewMemoryRef.current.user
            : previewMemoryRef.current.agent;
        if (options.clearAll) {
          const count = map.size;
          const bytes = Array.from(map.values()).reduce(
            (s, c) => s + c.length,
            0
          );
          map.clear();
          return { deletedCount: count, freedBytes: bytes };
        }
        if (options.path) {
          const prev = map.get(options.path);
          map.delete(options.path);
          return { deleted: Boolean(prev), freedBytes: prev?.length ?? 0 };
        }
        return { deleted: false, freedBytes: 0 };
      }
      const client = clientRef.current;
      if (!client) throw new Error("Memory client is not initialized.");
      return client.deleteMemoryFile(scope, options);
    },
    [mode]
  );

  const agentNamesById = useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const a of agents) {
      if (a._id && a.name) map[a._id] = a.name;
    }
    if (effectivePersistentPayload) {
      for (const t of effectivePersistentPayload.started) {
        if (t.agentId && t.agentName) map[t.agentId] = t.agentName;
      }
      for (const a of effectivePersistentPayload.available) {
        if (a.agentId && a.name) map[a.agentId] = a.name;
      }
    }
    return map;
  }, [agents, effectivePersistentPayload]);

  const value = useMemo<OrrenContextValue>(
    () => ({
      mode,
      readOnly,
      config,
      agents,
      agentNamesById,
      formatToolCall,
      selectedAgentId: effectiveSelectedAgentId,
      selectedAgent,
      switchingAgent,
      resolvedAgent,
      resolvedUser,
      sessions,
      sessionsLoading: !hasHostList && sessionsLoading,
      sessionsHasMore,
      sessionsLoadingMore: effectiveSessionsLoadingMore,
      loadMoreSessions,
      archivedSessions,
      archivedSessionsExpanded,
      archivedSessionsLoading,
      archivedSessionsLoadingMore,
      archivedSessionsHasMore,
      showArchivedSessions,
      hideArchivedSessions,
      loadMoreArchivedSessions,
      sessionSearch,
      setSessionSearch,
      sessionArchiveFilter,
      setSessionArchiveFilter,
      archivingSessionId,
      activeSessionId,
      activeSession,
      activeAgentVersion,
      steps,
      stepsLoading,
      isRunning,
      isCompacting,
      streamingThinking,
      streamingText,
      liveTools,
      pendingApprovals,
      resolvingApprovalId,
      pendingQuestions,
      resolvingQuestionId,
      sessionFeedbackList,
      sessionFeedback,
      messageFeedbackByStepId,
      submittingFeedbackKey,
      toolApprovalPreferences,
      toolApprovalPreferencesLoading,
      revokingPreferenceId,
      isAnonymousUser,
      pendingAttachments,
      sessionFiles,
      uploadingFile,
      taskPlan: activeSessionDoc?.taskPlan ?? null,
      messageQueue,
      queueBusy,
      editingQueuedMessage,
      midRunDefaultOverride,
      setMidRunDefaultOverride,
      error,
      clearError: () => setError(null),
      refreshSessions,
      refreshActiveSession,
      selectSession,
      selectAgent,
      createNewSession,
      beginDraft,
      sendFirstMessage,
      sendMessage,
      steer,
      enqueueMessage,
      startEditingQueuedMessage,
      saveEditingQueuedMessage,
      cancelEditingQueuedMessage,
      updateQueuedMessage,
      deleteQueuedMessage,
      clearMessageQueue,
      reorderMessageQueue,
      pauseMessageQueue,
      resumeMessageQueue,
      sendQueuedMessageNow,
      cancel,
      compactSession,
      pauseSession,
      archiveSession,
      unarchiveSession,
      updateMcpPlaceholders,
      updateCliPlaceholders,
      updateSessionContext,
      refreshMcpConnectLink,
      uploadAttachment,
      removeAttachment,
      refreshSessionFiles,
      deleteSessionFile,
      downloadSessionFile,
      resolveToolApproval,
      resolveUserQuestion,
      submitFeedback,
      deleteFeedback,
      refreshToolApprovalPreferences,
      revokeToolApprovalPreference,
      getMemoryOverview,
      listMemoryFiles,
      readMemoryFile,
      writeMemoryFile,
      deleteMemoryFile,
      simulateStream,
      persistentMode,
      persistentThreads: effectivePersistentPayload.started,
      availablePersistentAgents: effectivePersistentPayload.available,
      persistentAllowedEnvironments:
        effectivePersistentPayload.allowedEnvironments,
      persistentCanSwitchEnvironment:
        effectivePersistentPayload.canSwitchEnvironment,
      persistentComputer: effectivePersistentPayload.computer,
      persistentLoading,
      openingPersistentAgentId,
      computerActionBusy,
      activePersistentThread,
      computerViewerOpen,
      setComputerViewerOpen,
      themeCssVars: cssVars,
      refreshPersistentAgents,
      openPersistentAgent,
      switchPersistentEnvironment,
      hidePersistentAgent,
      resetPersistentAgent,
      wakeComputer,
      pauseComputer,
      resetComputer,
      createDisplayTicket,
      filePreviewUrls,
      filePreviewErrors,
      requestFilePreviewUrl,
      galleryState,
      openImageGallery,
      closeImageGallery,
      setGalleryIndex,
      client: clientRef.current,
      activeArtifactId,
      artifactRefreshSignal,
      artifactOpenSignal,
      openArtifact,
      closeArtifact,
      activeDatabaseId,
      activeTableId,
      databaseRefreshSignal,
      databaseOpenSignal,
      openDatabase,
      closeDatabase,
      sendArtifactCommentsToAgent: async ({ artifact, comments, instruction }) => {
        const lines: string[] = [
          `Please address the following ${comments.length} review comment${comments.length === 1 ? "" : "s"} on the Page **${artifact.title}** (\`artifactId: ${artifact._id}\`, current revision \`v${artifact.revision}\`):`,
          "",
        ];
        comments.forEach((c, idx) => {
          const quotePart = c.anchor?.quotedText
            ? ` (on passage: "${c.anchor.quotedText.slice(0, 200)}")`
            : "";
          lines.push(
            `${idx + 1}. [commentId: ${c._id}]${quotePart} — ${c.authorName}: ${c.body}`
          );
        });
        if (instruction) {
          lines.push("", `Additional note: ${instruction}`);
        }
        lines.push(
          "",
          "Edit the Page with `artifact_edit_page` (using `baseRevision`), then reply to each comment with `artifact_reply_comment` (`markAddressed: true`) explaining what you changed."
        );
        await sendMessage(lines.join("\n"));
      },
      endUserStatus,
      limitError,
      refreshEndUserStatus,
      renderLimitState,
      onLimitCtaClick,
    }),
    [
      mode,
      readOnly,
      config,
      agents,
      effectiveSelectedAgentId,
      selectedAgent,
      switchingAgent,
      resolvedAgent,
      resolvedUser,
      sessions,
      hasHostList,
      sessionsLoading,
      sessionsHasMore,
      effectiveSessionsLoadingMore,
      loadMoreSessions,
      archivedSessions,
      archivedSessionsExpanded,
      archivedSessionsLoading,
      archivedSessionsLoadingMore,
      archivedSessionsHasMore,
      showArchivedSessions,
      hideArchivedSessions,
      loadMoreArchivedSessions,
      sessionSearch,
      sessionArchiveFilter,
      archivingSessionId,
      activeSessionId,
      activeSession,
      activeAgentVersion,
      steps,
      stepsLoading,
      isRunning,
      isCompacting,
      streamingThinking,
      streamingText,
      liveTools,
      pendingApprovals,
      resolvingApprovalId,
      pendingQuestions,
      resolvingQuestionId,
      sessionFeedbackList,
      sessionFeedback,
      messageFeedbackByStepId,
      submittingFeedbackKey,
      toolApprovalPreferences,
      toolApprovalPreferencesLoading,
      revokingPreferenceId,
      isAnonymousUser,
      pendingAttachments,
      sessionFiles,
      uploadingFile,
      activeSessionDoc,
      messageQueue,
      queueBusy,
      editingQueuedMessage,
      midRunDefaultOverride,
      error,
      refreshSessions,
      refreshActiveSession,
      selectSession,
      selectAgent,
      createNewSession,
      beginDraft,
      sendFirstMessage,
      sendMessage,
      steer,
      enqueueMessage,
      startEditingQueuedMessage,
      saveEditingQueuedMessage,
      cancelEditingQueuedMessage,
      updateQueuedMessage,
      deleteQueuedMessage,
      clearMessageQueue,
      reorderMessageQueue,
      pauseMessageQueue,
      resumeMessageQueue,
      sendQueuedMessageNow,
      cancel,
      compactSession,
      pauseSession,
      archiveSession,
      unarchiveSession,
      updateMcpPlaceholders,
      updateCliPlaceholders,
      updateSessionContext,
      refreshMcpConnectLink,
      uploadAttachment,
      removeAttachment,
      refreshSessionFiles,
      deleteSessionFile,
      downloadSessionFile,
      resolveToolApproval,
      resolveUserQuestion,
      submitFeedback,
      deleteFeedback,
      refreshToolApprovalPreferences,
      revokeToolApprovalPreference,
      getMemoryOverview,
      listMemoryFiles,
      readMemoryFile,
      writeMemoryFile,
      deleteMemoryFile,
      simulateStream,
      persistentMode,
      effectivePersistentPayload,
      persistentLoading,
      openingPersistentAgentId,
      computerActionBusy,
      activePersistentThread,
      computerViewerOpen,
      cssVars,
      refreshPersistentAgents,
      openPersistentAgent,
      switchPersistentEnvironment,
      hidePersistentAgent,
      resetPersistentAgent,
      wakeComputer,
      pauseComputer,
      resetComputer,
      createDisplayTicket,
      filePreviewUrls,
      filePreviewErrors,
      requestFilePreviewUrl,
      galleryState,
      openImageGallery,
      closeImageGallery,
      setGalleryIndex,
      agentNamesById,
      formatToolCall,
      activeArtifactId,
      artifactRefreshSignal,
      artifactOpenSignal,
      openArtifact,
      closeArtifact,
      activeDatabaseId,
      activeTableId,
      databaseRefreshSignal,
      databaseOpenSignal,
      openDatabase,
      closeDatabase,
      endUserStatus,
      limitError,
      refreshEndUserStatus,
      renderLimitState,
      onLimitCtaClick,
    ]
  );

  const hardLockoutInfo: OrrenLimitEventInfo | null =
    endUserStatus?.blockReadAccess && endUserStatus.code
      ? {
          code: endUserStatus.code,
          status: endUserStatus.status,
          message:
            endUserStatus.message ||
            "Your account is currently disabled.",
          reason: endUserStatus.reason ?? null,
          readOnly: false,
          blockReadAccess: true,
          quota: endUserStatus.quota,
          rateLimit: endUserStatus.rateLimit ?? null,
          endUserStatus,
        }
      : limitError?.blockReadAccess
        ? limitError
        : null;

  return (
    <OrrenContext.Provider value={value}>
      <div
        className={cn("orren-ui", className)}
        data-orren-theme={config.theme.mode}
        style={cssVars}
      >
        <OrrenImageGalleryProvider value={gallery}>
          {hardLockoutInfo ? (
            renderLimitState ? (
              renderLimitState(hardLockoutInfo)
            ) : (
              <OrrenLimitBanner
                status={endUserStatus}
                limitError={hardLockoutInfo}
                limitUi={config.limitUi}
                fullLockout={true}
                onCtaClick={onLimitCtaClick}
              />
            )
          ) : (
            children
          )}
          <OrrenImageGallery />
        </OrrenImageGalleryProvider>
      </div>
    </OrrenContext.Provider>
  );
}

export function useOrren(): OrrenContextValue {
  const ctx = useContext(OrrenContext);
  if (!ctx) {
    throw new Error("useOrren() must be used inside <OrrenProvider>.");
  }
  return ctx;
}

export function useOptionalOrren(): OrrenContextValue | null {
  return useContext(OrrenContext);
}
