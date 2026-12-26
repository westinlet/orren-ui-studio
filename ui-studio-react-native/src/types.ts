export type OrrenTemplateId =
  | "agent-workspace"
  | "chat-panel"
  | "floating-widget"
  | "agent-list"
  | "session-list"
  | "message-list"
  | "chat-input"
  | "persistent-workspace"
  | "persistent-agent-list"
  | "artifact-collection";

export type OrrenAuthMode = "authenticated" | "public";
export type OrrenMessageStyle = "bubble" | "flat";
export type OrrenReasoningDisplay = "hidden" | "summary" | "expanded";
export type OrrenToolCallsDisplay = "hidden" | "summary" | "detailed";
export type OrrenSubagentDisplay = "hidden" | "badge" | "detailed";
export type OrrenStreamingMode = "stream" | "wait";
export type OrrenTokenUsageDisplay = "hidden" | "total" | "breakdown";
export type OrrenBorderRadius = "none" | "sm" | "md" | "lg" | "xl";
export type OrrenFontFamily = "system" | "inter" | "geist" | "mono" | "serif";
export type OrrenThemeMode = "light" | "dark" | "auto";
export type OrrenAgentSelectionMode = "input" | "panel" | "both";
export type OrrenSessionArchiveFilter = "active" | "archived" | "all";
export type OrrenImageAttachmentDisplay = "inline" | "thumbnails";
export type OrrenDefaultMidRunBehavior = "queue" | "steer";
export type OrrenQueuePauseReason = "user" | "cancelled" | "error" | "edit";

export interface OrrenAgentInfo {
  _id: string;
  name: string;
  model?: string;
  avatarUrl?: string;
  description?: string;
}

import {
  isSafeExternalUrl as coreIsSafeExternalUrl,
  isSafeMcpConnectUrl as coreIsSafeMcpConnectUrl,
  parseMcpConnectToolResult as coreParseMcpConnectToolResult,
  type OrrenMcpConnectPayload,
} from "@westinlet/orren-core";

export { coreIsSafeExternalUrl as isSafeExternalUrl, type OrrenMcpConnectPayload };

export function isSafeMcpConnectUrl(
  rawUrl: string,
  options?: { allowedOrigins?: string[] }
): boolean {
  return coreIsSafeMcpConnectUrl(rawUrl, {
    allowRelativePath: false,
    allowPreviewHash: false,
    allowedOrigins: options?.allowedOrigins,
  });
}

export function parseMcpConnectToolResult(
  raw: string | undefined,
  toolName?: string,
  options?: { allowedOrigins?: string[] }
): OrrenMcpConnectPayload | null {
  return coreParseMcpConnectToolResult(raw, toolName, {
    allowRelativePath: false,
    allowPreviewHash: false,
    allowedOrigins: options?.allowedOrigins,
  });
}

export interface OrrenThemeColors {
  background: string;
  surface: string;
  border: string;
  primary: string;
  primaryForeground: string;
  text: string;
  mutedText: string;
  userBubbleBg: string;
  userBubbleText: string;
  agentBubbleBg: string;
  agentBubbleText: string;
  toolSurfaceBg: string;
}

export interface OrrenThemeConfig {
  preset?: string;
  mode: OrrenThemeMode;
  radius: OrrenBorderRadius;
  fontFamily: OrrenFontFamily;
  colors: OrrenThemeColors;
}

export interface OrrenLayoutConfig {
  centeredStart?: boolean;
  userMessageStyle: OrrenMessageStyle;
  agentMessageStyle: OrrenMessageStyle;
  imageAttachmentDisplay?: OrrenImageAttachmentDisplay;
  floatingWidgetWidth?: number;
  floatingWidgetHeight?: number;
  showAvatars: boolean;
  showSessionAgentAvatar?: boolean;
  showSessionDate?: boolean;
  showSenderNames: boolean;
  showTimestamps: boolean;
  showHeader: boolean;
  showPoweredBy: boolean;
}

export type OrrenCustomContext = string | Record<string, unknown>;

export interface OrrenBehaviorConfig {
  reasoningDisplay: OrrenReasoningDisplay;
  toolCallsDisplay: OrrenToolCallsDisplay;
  /** Group consecutive per-turn tool calls behind a single collapsed activity tray (defaults to true). */
  groupToolCalls?: boolean;
  subagentDisplay?: OrrenSubagentDisplay;
  streamingMode: OrrenStreamingMode;
  tokenUsageDisplay: OrrenTokenUsageDisplay;
  showMessageTokenUsage?: boolean;
  allowFileUploads: boolean;
  allowSteerAndCancel: boolean;
  allowCancel?: boolean;
  allowSteer?: boolean;
  allowMessageQueue?: boolean;
  defaultMidRunBehavior?: OrrenDefaultMidRunBehavior;
  allowMidRunDefaultToggle?: boolean;
  allowSessionArchive?: boolean;
  showCompactionNotices: boolean;
  allowAgentSelection?: boolean;
  agentSelectionMode?: OrrenAgentSelectionMode;
  allowMessageFeedback?: boolean;
  allowSessionFeedback?: boolean;
  allowMemoryManagement?: boolean;
  allowMessageCopy?: boolean;
  allowClientContext?: boolean;
  showTaskPlan?: boolean;
  allowArtifacts?: boolean;
}

export type OrrenArtifactType = "page" | "image";
export type OrrenArtifactEffectiveRole =
  | "none"
  | "viewer"
  | "commenter"
  | "editor"
  | "owner";
export type OrrenArtifactCommentStatus = "open" | "addressed" | "resolved";

export interface OrrenArtifactFolder {
  _id: string;
  parentFolderId: string | null;
  name: string;
  path: string;
}

export interface OrrenArtifactComment {
  _id: string;
  artifactId: string;
  parentCommentId: string | null;
  status: OrrenArtifactCommentStatus;
  anchor: { quotedText: string } | null;
  body: string;
  authorKind: "user" | "agent" | "guest";
  authorName: string;
  createdAt: number;
}

export interface OrrenArtifactSummary {
  _id: string;
  type: OrrenArtifactType;
  title: string;
  path: string;
  tags: string[];
  revision: number;
  previewUrl: string | null;
  byteSize: number;
  updatedAt: number;
  effectiveRole: OrrenArtifactEffectiveRole;
  snippet?: string;
}

export interface OrrenArtifactDetail extends OrrenArtifactSummary {
  markdown: string | null;
  imageUrl: string | null;
  comments: OrrenArtifactComment[];
}

export interface OrrenArtifactWorkspace {
  folders: OrrenArtifactFolder[];
  artifacts: OrrenArtifactSummary[];
  sharedWithMe: OrrenArtifactSummary[];
  trashedArtifacts: OrrenArtifactSummary[];
  tags: Array<{ tag: string; count: number }>;
}

export interface OrrenArtifactCardPayload {
  type: "orren_artifact";
  event: "created" | "updated" | "comment_replied";
  artifactId: string;
  artifactType: OrrenArtifactType;
  title: string;
  path: string;
  revision: number;
}

export function parseArtifactToolResult(
  raw: string | undefined,
  toolName?: string
): OrrenArtifactCardPayload | null {
  if (!raw) return null;
  if (
    toolName &&
    toolName !== "artifact_create_page" &&
    toolName !== "artifact_edit_page" &&
    toolName !== "artifact_save_image"
  ) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<OrrenArtifactCardPayload>;
    if (
      parsed &&
      parsed.type === "orren_artifact" &&
      typeof parsed.artifactId === "string" &&
      typeof parsed.title === "string"
    ) {
      return {
        type: "orren_artifact",
        event:
          parsed.event === "updated" || parsed.event === "comment_replied"
            ? parsed.event
            : "created",
        artifactId: parsed.artifactId,
        artifactType: parsed.artifactType === "image" ? "image" : "page",
        title: parsed.title,
        path: typeof parsed.path === "string" ? parsed.path : `/${parsed.title}`,
        revision: typeof parsed.revision === "number" ? parsed.revision : 1,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function resolveOrrenMidRunConfig(
  behavior?: Partial<OrrenBehaviorConfig>
): {
  allowCancel: boolean;
  allowSteer: boolean;
  allowMessageQueue: boolean;
  defaultMidRunBehavior: OrrenDefaultMidRunBehavior;
} {
  const legacy = behavior?.allowSteerAndCancel ?? true;
  const allowCancel = behavior?.allowCancel ?? legacy;
  const allowSteer = behavior?.allowSteer ?? legacy;
  const allowMessageQueue = behavior?.allowMessageQueue ?? true;
  const defaultMidRunBehavior: OrrenDefaultMidRunBehavior =
    behavior?.defaultMidRunBehavior === "steer" ? "steer" : "queue";
  return {
    allowCancel,
    allowSteer,
    allowMessageQueue,
    defaultMidRunBehavior,
  };
}

export interface OrrenIdentityConfig {
  agentName: string;
  agentAvatarUrl?: string;
  userName: string;
  userAvatarUrl?: string;
  welcomeTitle: string;
  welcomeSubtitle: string;
  inputPlaceholder: string;
  starterPrompts: string[];
  launcherLabel?: string;
}

export type OrrenLimitErrorCode =
  | "end_user_disabled"
  | "end_user_quota_exceeded"
  | "end_user_spend_limit_exceeded"
  | "session_cost_limit_exceeded"
  | "end_user_rate_limited"
  | "user_group_limit_exceeded"
  | "external_usage_limit_exceeded"
  | "usage_limit_exceeded"
  | "billing_required";

export interface OrrenLimitUiConfig {
  quotaExceededTitle?: string;
  quotaExceededMessage?: string;
  quotaExceededCtaLabel?: string;
  quotaExceededCtaUrl?: string;
  disabledTitle?: string;
  disabledMessage?: string;
  disabledCtaLabel?: string;
  disabledCtaUrl?: string;
  rateLimitedMessage?: string;
  showRemainingBalance?: boolean;
}

export interface OrrenEndUserStatus {
  userId: string;
  userGroup: string;
  isAnonymous: boolean;
  status:
    | "active"
    | "disabled"
    | "quota_exceeded"
    | "spend_limit_exceeded"
    | "session_cost_limit_exceeded"
    | "rate_limited"
    | "group_limit_exceeded"
    | "global_limit_exceeded";
  allowed: boolean;
  readOnly: boolean;
  blockReadAccess: boolean;
  code: OrrenLimitErrorCode | null;
  reason?: string | null;
  message?: string | null;
  quota: {
    enforced: boolean;
    period?: "daily" | "weekly" | "monthly";
    cycleMode?: "utc_calendar" | "custom";
    percentUsed: number;
    resetsAt?: number | null;
    warningThresholdReached: boolean;
    hasCredits: boolean;
    allowanceRemainingUsd?: number;
    allowanceLimitUsd?: number;
    creditsRemainingUsd?: number;
    totalRemainingUsd?: number;
  };
  rateLimit?: {
    window: "minute" | "hour" | "day" | "concurrency" | "ip_minute" | "ip_day";
    limit: number;
    remaining: number;
    retryAfterSeconds: number;
    resetsAt: number;
  } | null;
}

export interface OrrenLimitEventInfo {
  code: OrrenLimitErrorCode;
  status: OrrenEndUserStatus["status"];
  message: string;
  reason?: string | null;
  readOnly: boolean;
  blockReadAccess: boolean;
  retryAfterSeconds?: number | null;
  quota?: OrrenEndUserStatus["quota"] | null;
  rateLimit?: OrrenEndUserStatus["rateLimit"] | null;
  endUserStatus?: OrrenEndUserStatus | null;
}

export interface OrrenEmbedConfig {
  theme: OrrenThemeConfig;
  layout: OrrenLayoutConfig;
  behavior: OrrenBehaviorConfig;
  identity: OrrenIdentityConfig;
  limitUi?: OrrenLimitUiConfig;
}

export interface OrrenParticipantOverride {
  name?: string;
  avatarUrl?: string;
}

export interface OrrenDeepPartialConfig {
  theme?: Partial<Omit<OrrenThemeConfig, "colors">> & {
    colors?: Partial<OrrenThemeColors>;
  };
  layout?: Partial<OrrenLayoutConfig>;
  behavior?: Partial<OrrenBehaviorConfig>;
  identity?: Partial<OrrenIdentityConfig>;
  limitUi?: Partial<OrrenLimitUiConfig>;
}

export interface OrrenQueuedMessageAttachment {
  fileId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  virtualPath?: string;
}

export interface OrrenQueuedMessage {
  _id: string;
  sessionId: string;
  content: string;
  fileIds: string[];
  attachments: OrrenQueuedMessageAttachment[];
  orderIndex: number;
  createdBy?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface OrrenMessageQueueState {
  paused: boolean;
  pauseReason: OrrenQueuePauseReason | null;
  items: OrrenQueuedMessage[];
}

export type OrrenTaskPlanStepStatus =
  | "pending"
  | "in_progress"
  | "completed"
  | "skipped"
  | "failed";

export interface OrrenTaskPlanStep {
  title: string;
  status: OrrenTaskPlanStepStatus;
  activeForm?: string;
}

export interface OrrenTaskPlan {
  steps: OrrenTaskPlanStep[];
  explanation?: string;
  updatedAt: number;
  runId?: string;
}

export interface OrrenTokenUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  cachedInputTokens?: number;
  costUsd?: number | null;
}

export interface OrrenToolCall {
  id: string;
  name: string;
  mcpServerName?: string;
  args?: Record<string, unknown>;
  result?: string;
  isError?: boolean;
  durationMs?: number;
  createdAt?: number;
  startedAt?: number;
  finishedAt?: number;
  status?: "running" | "done" | "error";
}

export interface OrrenFileAttachment {
  fileId: string;
  filename: string;
  mimeType?: string;
  sizeBytes?: number;
  virtualPath?: string;
  localUri?: string;
}

export interface OrrenUploadedFile {
  _id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  virtualPath?: string;
  createdAt: number;
}

export interface OrrenPickedFile {
  uri: string;
  name: string;
  type: string;
  size?: number;
}

export type OrrenToolApprovalStatus =
  | "pending"
  | "approved"
  | "denied"
  | "expired"
  | "cancelled";

export type OrrenToolApprovalScope = "once" | "session" | "always";
export type OrrenToolApprovalDecision = "approve" | "deny";

export interface OrrenToolApprovalRecord {
  _id: string;
  approvalId?: string;
  sessionId: string;
  toolName: string;
  qualifiedToolName?: string;
  serverName?: string;
  mcpServerName?: string;
  toolArgs?: string | Record<string, unknown>;
  args?: Record<string, unknown>;
  status: OrrenToolApprovalStatus;
  scope?: OrrenToolApprovalScope;
  reason?: string;
  createdAt: number;
}

export type OrrenUserQuestionStatus = "pending" | "answered" | "cancelled";

export interface OrrenUserQuestionOptionObject {
  label: string;
  description?: string;
  recommended?: boolean;
}

export interface OrrenUserQuestionItem {
  id: string;
  question: string;
  options?: Array<string | OrrenUserQuestionOptionObject>;
  multiSelect?: boolean;
  allowMultiple?: boolean;
  allowFreeText?: boolean;
  allowOther?: boolean;
}

export interface OrrenUserQuestionRecord {
  _id: string;
  questionId?: string;
  sessionId: string;
  kind?: "question" | "feedback_request";
  title?: string;
  prompt?: string;
  question?: string;
  description?: string;
  questionsJson?: string;
  questions?: OrrenUserQuestionItem[];
  status: OrrenUserQuestionStatus;
  answers?: OrrenUserQuestionAnswerItem[];
  createdAt: number;
}

export interface OrrenUserQuestionAnswerItem {
  questionId: string;
  selectedOptions?: string[];
  otherText?: string;
  freeText?: string;
}

export type OrrenFeedbackRating = "positive" | "negative";

export interface OrrenFeedbackRecord {
  _id: string;
  sessionId: string;
  stepId?: string;
  rating: OrrenFeedbackRating;
  comment?: string;
  createdAt: number;
}

export interface OrrenStep {
  _id: string;
  stepIndex: number;
  type: "user" | "assistant" | "compaction" | "error" | string;
  content?: string;
  reasoning?: string;
  toolCalls?: OrrenToolCall[];
  attachments?: OrrenFileAttachment[];
  usage?: OrrenTokenUsage;
  agentId?: string;
  agentName?: string;
  agentAvatarUrl?: string;
  createdAt: number;
  tokensBefore?: number;
  tokensAfter?: number;
  isStreaming?: boolean;
}

export interface OrrenSession {
  _id: string;
  agentId: string;
  agentName?: string;
  agentAvatarUrl?: string;
  title?: string;
  status: string;
  archivedAt?: number | null;
  taskPlan?: OrrenTaskPlan | null;
  totalTokens?: number;
  totalInputTokens?: number;
  totalOutputTokens?: number;
  inputTokens?: number;
  outputTokens?: number;
  createdAt: number;
  updatedAt: number;
}

export interface OrrenPersistentAgentSummary {
  agentId: string;
  agentName: string;
  agentAvatarUrl?: string;
  sessionId?: string;
  displayNumber?: number;
  computerStatus?: string;
  status?: string;
  updatedAt?: number;
}

export interface OrrenRemoteEmbedConfigResponse {
  publicId: string;
  name: string;
  template: OrrenTemplateId;
  authMode: OrrenAuthMode;
  publicPaused: boolean;
  allowExternalPersistentSessions?: boolean;
  defaultAgentId: string;
  agentName?: string | null;
  allowedAgents: OrrenAgentInfo[];
  environmentSlug?: string | null;
  mobile?: {
    enabled: boolean;
    paused: boolean;
    requireAttestationForAuthenticated: boolean;
    iosEnabled: boolean;
    androidEnabled: boolean;
    androidCloudProjectNumber?: string;
  };
  config: OrrenDeepPartialConfig;
  updatedAt: number;
}

export interface OrrenStorageAdapter {
  getItem: (key: string) => Promise<string | null> | string | null;
  setItem: (key: string, value: string) => Promise<void> | void;
  removeItem?: (key: string) => Promise<void> | void;
}

export interface OrrenNativeAdapters {
  /** Optional native file/image picker (e.g., wrapping expo-image-picker or expo-document-picker). */
  pickFiles?: () => Promise<OrrenPickedFile[]>;
  /** Optional clipboard writer (e.g., expo-clipboard or @react-native-clipboard/clipboard). */
  copyToClipboard?: (text: string) => Promise<void> | void;
  /** Optional external URL / OAuth opener (defaults to React Native Linking.openURL). */
  openUrl?: (url: string) => Promise<void> | void;
  /** Optional key-value persistence adapter (e.g., AsyncStorage or MMKV) for mobile device keyId caching. */
  storage?: OrrenStorageAdapter;
  /** Optional file download/share handler for session files and image gallery downloads. */
  onDownloadFile?: (file: {
    fileId: string;
    filename: string;
    url: string;
    headers: Record<string, string>;
  }) => Promise<void> | void;
}

export interface OrrenEcP256PublicJwk {
  kty: "EC";
  crv: "P-256";
  x: string;
  y: string;
}

export interface OrrenAttestationProvider {
  platform: "ios" | "android";
  isSupported: () => Promise<boolean>;
  /** Returns or creates a hardware-backed device keyId (and JWK on Android). */
  ensureDeviceKey: (
    embedId: string,
    options?: { forceRegenerate?: boolean }
  ) => Promise<{
    keyId: string;
    jkt?: string;
    publicKeyJwk?: OrrenEcP256PublicJwk;
  }>;
  /** Removes any cached device key for `embedId` so the next attestation generates a fresh key. */
  resetDeviceKey?: (embedId: string) => Promise<void>;
  /** Performs initial hardware attestation bound to a server challenge. */
  attest: (params: {
    embedId: string;
    keyId: string;
    challenge: string;
    jkt?: string;
    androidCloudProjectNumber?: string;
  }) => Promise<{
    attestationObject?: string;
    integrityToken?: string;
    challengeSignature?: string;
    publicKeyJwk?: OrrenEcP256PublicJwk;
  }>;
  /** Produces a hardware assertion/signature over a fresh challenge for token refresh. */
  signChallenge: (params: {
    embedId: string;
    keyId: string;
    challenge: string;
  }) => Promise<string>;
  /** Signs a per-request X-Orren-PoP header binding method, path, iat, jti, and access-token hash. */
  createPoPHeader: (params: {
    embedId: string;
    keyId: string;
    method: string;
    pathname: string;
    accessToken: string;
  }) => Promise<string>;
}
