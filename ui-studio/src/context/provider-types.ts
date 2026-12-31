import type React from "react";
import type {
  CreateSessionOverrides,
  OrrenClientTokenRequestContext,
  OrrenClientTokenResult,
  OrrenRestClient,
} from "../client/orren-client";
import type { OrrenToolCallFormatter } from "../lib/format-tool-call";
import type { OrrenGalleryImage } from "../components/primitives/orren-image-gallery";
import type {
  OrrenAgentInfo,
  OrrenArtifactComment,
  OrrenArtifactDetail,
  OrrenCustomContext,
  OrrenDefaultMidRunBehavior,
  OrrenDisplayStreamTicket,
  OrrenEmbedConfig,
  OrrenEndUserStatus,
  OrrenFeedbackRating,
  OrrenFeedbackRecord,
  OrrenFeedbackScope,
  OrrenFeedbackSource,
  OrrenLimitEventInfo,
  OrrenLiveToolCall,
  OrrenMemoryFileContent,
  OrrenMemoryFileList,
  OrrenMemoryOverview,
  OrrenMemoryScope,
  OrrenMessageQueueState,
  OrrenParticipantOverride,
  OrrenPersistentAgentThread,
  OrrenPersistentAvailableAgent,
  OrrenPersistentListPayload,
  OrrenQueuePauseReason,
  OrrenQueuedMessage,
  OrrenSession,
  OrrenSessionArchiveFilter,
  OrrenStep,
  OrrenTaskPlan,
  OrrenToolApprovalDecision,
  OrrenToolApprovalPreference,
  OrrenToolApprovalRecord,
  OrrenToolApprovalScope,
  OrrenUploadedFile,
  OrrenUserComputerStatus,
  OrrenUserQuestionAnswerItem,
  OrrenUserQuestionRecord,
} from "../types";

export const EMPTY_MESSAGE_QUEUE: OrrenMessageQueueState = {
  paused: false,
  pauseReason: null,
  items: [],
};

export const SESSIONS_PAGE_SIZE = 25;

export interface OrrenProviderProps {
  children: React.ReactNode;
  mode?: "live" | "preview";
  gatewayUrl?: string;
  proxyUrl?: string;
  appOrigin?: string;
  allowedOAuthOrigins?: string[];
  getClientToken?: (
    context?: OrrenClientTokenRequestContext
  ) => Promise<string | OrrenClientTokenResult>;
  authToken?: string;
  publicEmbedId?: string;
  organizationId?: string;
  agentId?: string;
  agents?: OrrenAgentInfo[];
  listSessionsAllAgents?: boolean;
  readOnly?: boolean;
  environment?: string;
  environmentId?: string;
  branchId?: string;
  versionId?: string;
  userId?: string;
  traceparent?: string;
  tracestate?: string;
  getTraceHeaders?: () =>
    | Record<string, string>
    | null
    | undefined
    | Promise<Record<string, string> | null | undefined>;
  initialSessionId?: string;
  initialArtifactId?: string | null;
  liveSessions?: OrrenSession[];
  liveSessionsHasMore?: boolean;
  liveSessionsLoadingMore?: boolean;
  onLoadMoreLiveSessions?: () => void;
  initialTranscript?: { session: OrrenSession; steps: OrrenStep[] };
  config?: Partial<OrrenEmbedConfig>;
  agent?: OrrenParticipantOverride;
  user?: OrrenParticipantOverride;
  className?: string;
  onSessionChange?: (sessionId: string | null) => void;
  onAgentChange?: (agentId: string) => void;
  persistentMode?: boolean;
  livePersistentPayload?: OrrenPersistentListPayload | null;
  onSelectPersistentAgent?: (agentId: string, sessionId: string) => void;
  onGalleryOpenChange?: (open: boolean) => void;
  clientContext?: OrrenCustomContext | null;
  getTurnContext?: () =>
    | OrrenCustomContext
    | null
    | undefined
    | Promise<OrrenCustomContext | null | undefined>;
  sessionContext?: OrrenCustomContext | null;
  turnContext?: OrrenCustomContext | null;
  formatToolCall?: OrrenToolCallFormatter;
  onLimitReached?: (info: OrrenLimitEventInfo) => void;
  onQuotaExceeded?: (info: OrrenLimitEventInfo) => void;
  onRateLimited?: (info: OrrenLimitEventInfo) => void;
  onUserDisabled?: (info: OrrenLimitEventInfo) => void;
  onLimitCtaClick?: (info: OrrenLimitEventInfo) => void;
  renderLimitState?: (info: OrrenLimitEventInfo) => React.ReactNode;
}

export interface OrrenContextValue {
  mode: "live" | "preview";
  authIdentityKey: string;
  trustedOAuthOrigins?: string[];
  hasLiveCredentials: boolean;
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
  refreshActiveSession: (options?: { attachIfRunning?: boolean }) => Promise<void>;
  selectSession: (sessionId: string) => Promise<void>;
  selectAgent: (
    agentId: string,
    target?: {
      environmentId?: string;
      environment?: string;
      branchId?: string;
      versionId?: string;
      targetMode?: "latest";
    }
  ) => Promise<void>;
  createNewSession: (
    overrides?: CreateSessionOverrides
  ) => Promise<OrrenSession | null>;
  beginDraft: () => void;
  sendFirstMessage: (
    text: string,
    files: File[],
    overrides?: CreateSessionOverrides
  ) => Promise<void>;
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
      overrideAccountId?: string;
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
    agentId: string,
    ticketMode?: "watch" | "control"
  ) => Promise<{ ticket: OrrenDisplayStreamTicket; wsUrl: string } | null>;
  filePreviewUrls: Record<string, string>;
  filePreviewErrors: Record<string, boolean>;
  requestFilePreviewUrl: (fileId: string) => Promise<string | null>;
  galleryState: { images: OrrenGalleryImage[]; index: number } | null;
  openImageGallery: (images: OrrenGalleryImage[], initialIndex?: number) => void;
  closeImageGallery: () => void;
  setGalleryIndex: (index: number) => void;
  agentNamesById: Record<string, string>;
  formatToolCall?: OrrenToolCallFormatter;
  client: OrrenRestClient | null;
  activeArtifactId: string | null;
  artifactRefreshSignal: number;
  artifactOpenSignal?: number;
  openArtifact: (artifactId: string) => void;
  closeArtifact: () => void;
  activeDatabaseId: string | null;
  activeTableId: string | null;
  databaseRefreshSignal: number;
  databaseOpenSignal: number;
  openDatabase: (databaseId: string, tableId?: string | null) => void;
  closeDatabase: () => void;
  sendArtifactCommentsToAgent: (payload: {
    artifact: OrrenArtifactDetail;
    comments: OrrenArtifactComment[];
    instruction?: string;
  }) => Promise<void>;
  endUserStatus: OrrenEndUserStatus | null;
  limitError: OrrenLimitEventInfo | null;
  refreshEndUserStatus: () => Promise<OrrenEndUserStatus | null>;
  renderLimitState?: (info: OrrenLimitEventInfo) => React.ReactNode;
  onLimitCtaClick?: (info: OrrenLimitEventInfo) => void;
}
