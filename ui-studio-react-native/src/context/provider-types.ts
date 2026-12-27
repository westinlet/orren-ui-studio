import type React from "react";
import type {
  OrrenNativeClient,
  OrrenNativeClientOptions,
} from "../client/orren-native-client";
import type { ResolvedOrrenTheme } from "../theme";
import type { OrrenToolCallFormatter } from "../lib/format-tool-call";
import type {
  OrrenAgentInfo,
  OrrenCustomContext,
  OrrenDeepPartialConfig,
  OrrenEmbedConfig,
  OrrenEndUserStatus,
  OrrenFeedbackRating,
  OrrenLimitEventInfo,
  OrrenMessageQueueState,
  OrrenNativeAdapters,
  OrrenParticipantOverride,
  OrrenPersistentAgentSummary,
  OrrenPickedFile,
  OrrenQueuedMessage,
  OrrenSession,
  OrrenSessionArchiveFilter,
  OrrenStep,
  OrrenTaskPlan,
  OrrenToolApprovalDecision,
  OrrenToolApprovalRecord,
  OrrenToolApprovalScope,
  OrrenUploadedFile,
  OrrenUserQuestionAnswerItem,
  OrrenUserQuestionRecord,
} from "../types";

export interface OrrenImageGalleryState {
  images: Array<{
    fileId: string;
    filename: string;
    localUri?: string;
    sessionId?: string;
  }>;
  initialIndex: number;
}

export interface OrrenContextValue {
  authIdentityKey: string;
  trustedOAuthOrigins: string[];
  client: OrrenNativeClient;
  config: OrrenEmbedConfig;
  theme: ResolvedOrrenTheme;
  adapters: OrrenNativeAdapters;
  readOnly: boolean;
  designPreview: boolean;
  isLoadingConfig: boolean;
  agents: OrrenAgentInfo[];
  selectedAgentId: string | null;
  selectAgent: (agentId: string) => Promise<void>;
  sessions: OrrenSession[];
  activeSession: OrrenSession | null;
  activeSessionId: string | null;
  archiveFilter: OrrenSessionArchiveFilter;
  setArchiveFilter: (filter: OrrenSessionArchiveFilter) => void;
  sessionSearch: string;
  setSessionSearch: (search: string) => void;
  isLoadingSessions: boolean;
  refreshSessions: () => Promise<void>;
  selectSession: (sessionId: string) => Promise<void>;
  startNewSession: () => Promise<void>;
  archiveSession: (sessionId: string) => Promise<void>;
  unarchiveSession: (sessionId: string) => Promise<void>;
  steps: OrrenStep[];
  isLoadingSteps: boolean;
  isStreaming: boolean;
  error: string | null;
  clearError: () => void;
  sendMessage: (content: string, files?: OrrenPickedFile[]) => Promise<void>;
  steerRun: (content: string) => Promise<void>;
  cancelRun: () => Promise<void>;
  taskPlan: OrrenTaskPlan | null;
  queue: OrrenMessageQueueState;
  editingQueuedItem: OrrenQueuedMessage | null;
  setEditingQueuedItem: (item: OrrenQueuedMessage | null) => void;
  enqueueMessage: (content: string, files?: OrrenPickedFile[]) => Promise<void>;
  saveEditedQueuedMessage: (itemId: string, content: string) => Promise<void>;
  deleteQueuedMessage: (itemId: string) => Promise<void>;
  moveQueuedMessage: (itemId: string, direction: "up" | "down") => Promise<void>;
  toggleQueuePaused: () => Promise<void>;
  clearQueue: () => Promise<void>;
  sendQueuedMessageNow: (itemId: string) => Promise<void>;
  pendingApprovals: OrrenToolApprovalRecord[];
  resolveToolApproval: (
    approvalId: string,
    decision: OrrenToolApprovalDecision,
    scope?: OrrenToolApprovalScope
  ) => Promise<void>;
  pendingQuestions: OrrenUserQuestionRecord[];
  answerUserQuestion: (
    questionId: string,
    answers: OrrenUserQuestionAnswerItem[],
    options?: {
      action?: "answer" | "dismiss";
      feedback?: {
        rating: OrrenFeedbackRating;
        comment?: string;
        category?: string;
      };
    }
  ) => Promise<void>;
  submitFeedback: (params: {
    rating: OrrenFeedbackRating;
    stepId?: string;
    comment?: string;
  }) => Promise<void>;
  sessionFiles: OrrenUploadedFile[];
  refreshSessionFiles: () => Promise<void>;
  deleteSessionFile: (fileId: string) => Promise<void>;
  filesModalOpen: boolean;
  setFilesModalOpen: (open: boolean) => void;
  gallery: OrrenImageGalleryState | null;
  openGallery: (state: OrrenImageGalleryState) => void;
  closeGallery: () => void;
  persistentAgents: OrrenPersistentAgentSummary[];
  refreshPersistentAgents: () => Promise<void>;
  agentIdentity: { name: string; avatarUrl?: string };
  userIdentity: { name: string; avatarUrl?: string };
  agentNamesById: Record<string, string>;
  formatToolCall?: OrrenToolCallFormatter;
  simulateStream: () => void;
  endUserStatus: OrrenEndUserStatus | null;
  limitError: OrrenLimitEventInfo | null;
  refreshEndUserStatus: () => Promise<OrrenEndUserStatus | null>;
  renderLimitState?: (info: OrrenLimitEventInfo) => React.ReactNode;
  onLimitCtaClick?: (info: OrrenLimitEventInfo) => void;
}

export interface OrrenProviderProps extends OrrenNativeClientOptions {
  config?: OrrenDeepPartialConfig;
  agent?: OrrenParticipantOverride;
  user?: OrrenParticipantOverride;
  adapters?: OrrenNativeAdapters;
  initialSessionId?: string;
  readOnly?: boolean;
  designPreview?: boolean;
  onSessionChange?: (session: OrrenSession | null) => void;
  onError?: (error: Error) => void;
  clientContext?: OrrenCustomContext | null;
  getTurnContext?: () =>
    | OrrenCustomContext
    | null
    | undefined
    | Promise<OrrenCustomContext | null | undefined>;
  formatToolCall?: OrrenToolCallFormatter;
  onLimitReached?: (info: OrrenLimitEventInfo) => void;
  onQuotaExceeded?: (info: OrrenLimitEventInfo) => void;
  onRateLimited?: (info: OrrenLimitEventInfo) => void;
  onUserDisabled?: (info: OrrenLimitEventInfo) => void;
  onLimitCtaClick?: (info: OrrenLimitEventInfo) => void;
  renderLimitState?: (info: OrrenLimitEventInfo) => React.ReactNode;
  children: React.ReactNode;
}
