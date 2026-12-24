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

export interface OrrenAgentInfo {
  _id: string;
  name: string;
  model?: string;
  avatarUrl?: string;
  description?: string;
}

export interface OrrenMcpConnectPayload {
  type: "orren_mcp_oauth_connect";
  status?: string;
  mcpServerId: string;
  serverName: string;
  description?: string;
  reason?: string | null;
  connectUrl: string;
  expiresAt?: number;
}

export function isSafeMcpConnectUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\x00-\x1f\x7f]/.test(trimmed)) return false;
  if (trimmed === "#sample-oauth-preview") return true;
  if (
    trimmed.startsWith("/api/mcp-oauth/") &&
    !trimmed.startsWith("//") &&
    !trimmed.includes("\\")
  ) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    return parsed.pathname.startsWith("/api/mcp-oauth/");
  } catch {
    return false;
  }
}

export function parseMcpConnectToolResult(
  raw: string | undefined,
  toolName?: string
): OrrenMcpConnectPayload | null {
  if (!raw) return null;
  if (toolName && toolName !== "connect_mcp_server") return null;
  try {
    const parsed = JSON.parse(raw) as Partial<OrrenMcpConnectPayload>;
    if (
      parsed &&
      parsed.type === "orren_mcp_oauth_connect" &&
      typeof parsed.mcpServerId === "string" &&
      typeof parsed.serverName === "string" &&
      typeof parsed.connectUrl === "string" &&
      isSafeMcpConnectUrl(parsed.connectUrl)
    ) {
      return parsed as OrrenMcpConnectPayload;
    }
    return null;
  } catch {
    return null;
  }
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

export type OrrenImageAttachmentDisplay = "inline" | "thumbnails";

export const FLOATING_WIDGET_SIZE_BOUNDS = {
  minWidth: 360,
  maxWidth: 640,
  defaultWidth: 480,
  minHeight: 480,
  maxHeight: 900,
  defaultHeight: 680,
} as const;

export const FLOATING_WIDGET_SIZE_PRESETS = [
  { id: "compact", label: "Compact", width: 400, height: 560 },
  { id: "standard", label: "Standard", width: 480, height: 680 },
  { id: "tall", label: "Tall", width: 480, height: 780 },
] as const;

export function resolveFloatingWidgetSize(
  layout?: Partial<OrrenLayoutConfig>
): {
  width: number;
  height: number;
  popoverWidth: number;
  popoverHeight: number;
} {
  const clamp = (val: number | undefined, min: number, max: number, fallback: number) =>
    typeof val === "number" && Number.isFinite(val)
      ? Math.round(Math.max(min, Math.min(max, val)))
      : fallback;
  const width = clamp(
    layout?.floatingWidgetWidth,
    FLOATING_WIDGET_SIZE_BOUNDS.minWidth,
    FLOATING_WIDGET_SIZE_BOUNDS.maxWidth,
    FLOATING_WIDGET_SIZE_BOUNDS.defaultWidth
  );
  const height = clamp(
    layout?.floatingWidgetHeight,
    FLOATING_WIDGET_SIZE_BOUNDS.minHeight,
    FLOATING_WIDGET_SIZE_BOUNDS.maxHeight,
    FLOATING_WIDGET_SIZE_BOUNDS.defaultHeight
  );
  return {
    width,
    height,
    popoverWidth: Math.max(320, width - 32),
    popoverHeight: Math.max(380, height - 84),
  };
}

export interface OrrenLayoutConfig {
  /** Full Workspace opens with a centered draft beside searchable history. */
  centeredStart?: boolean;
  userMessageStyle: OrrenMessageStyle;
  agentMessageStyle: OrrenMessageStyle;
  /** How uploaded image attachments render on messages and composer: compact filename chips ("inline") or visual thumbnail previews ("thumbnails"). Defaults to "inline". */
  imageAttachmentDisplay?: OrrenImageAttachmentDisplay;
  /** Expanded floating widget width in px (360–640, defaults to 480). */
  floatingWidgetWidth?: number;
  /** Expanded floating widget height in px (480–900, defaults to 680). */
  floatingWidgetHeight?: number;
  showAvatars: boolean;
  showSessionAgentAvatar?: boolean;
  /** Show the relative update time below each session title. Defaults to true. */
  showSessionDate?: boolean;
  showSenderNames: boolean;
  showTimestamps: boolean;
  showHeader: boolean;
  showPoweredBy: boolean;
}

export type OrrenDefaultMidRunBehavior = "queue" | "steer";
export type OrrenQueuePauseReason = "user" | "cancelled" | "error" | "edit";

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

export type OrrenCustomContext = string | Record<string, unknown>;

export interface OrrenBehaviorConfig {
  reasoningDisplay: OrrenReasoningDisplay;
  toolCallsDisplay: OrrenToolCallsDisplay;
  /** Group consecutive per-turn tool calls behind a single collapsed activity tray (defaults to true). */
  groupToolCalls?: boolean;
  /** Visibility of subagent routing & delegation activity (defaults to "hidden"). */
  subagentDisplay?: OrrenSubagentDisplay;
  streamingMode: OrrenStreamingMode;
  tokenUsageDisplay: OrrenTokenUsageDisplay;
  /** Show per-message token/cost badges in message footers (defaults to true; session-level header badge still follows tokenUsageDisplay). */
  showMessageTokenUsage?: boolean;
  allowFileUploads: boolean;
  /** Legacy combined toggle kept for backwards compatibility with saved configs. */
  allowSteerAndCancel: boolean;
  /** Allow stopping/cancelling an active turn (defaults to allowSteerAndCancel). */
  allowCancel?: boolean;
  /** Allow sending mid-run steering notes (defaults to allowSteerAndCancel). */
  allowSteer?: boolean;
  /** Allow queuing follow-up prompts while an agent is responding. */
  allowMessageQueue?: boolean;
  /** Default mid-run send behavior when both steering and queuing are enabled. */
  defaultMidRunBehavior?: OrrenDefaultMidRunBehavior;
  /** Optional inline switcher in composer hint bar allowing local Queue/Steer default flipping (e.g. /app/chat). */
  allowMidRunDefaultToggle?: boolean;
  allowSessionArchive?: boolean;
  showCompactionNotices: boolean;
  allowAgentSelection?: boolean;
  agentSelectionMode?: OrrenAgentSelectionMode;
  allowMessageFeedback?: boolean;
  allowSessionFeedback?: boolean;
  /** Show copy-to-clipboard buttons on user and assistant messages (defaults to true). */
  allowMessageCopy?: boolean;
  /** Show a Memory button and drawer so end users can view, edit, and delete stored User & Agent memory (defaults to true). */
  allowMemoryManagement?: boolean;
  /** Allow client UIs (React/RN SDK props or origin-verified iFrame postMessage) to attach ephemeral `clientContext` on turns (defaults to true for authenticated embeds, false for public embeds). */
  allowClientContext?: boolean;
  /** Show the docked collapsible live task checklist tray above the composer when the agent uses the Task Plan tool (defaults to true). */
  showTaskPlan?: boolean;
  /** Enable the Artifacts side panel, inline artifact cards, and Artifacts picker for authenticated users (defaults to true). */
  allowArtifacts?: boolean;
  /** Enable the Databases side panel, inline database cards, and table browser for authenticated users (defaults to true). */
  allowDatabases?: boolean;
}

export type OrrenDatabaseScope = "personal" | "organization";

export interface OrrenDatabasePermissions {
  read: boolean;
  insert: boolean;
  update: boolean;
  delete: boolean;
  schemaManage: boolean;
  allowSqlQuery: boolean;
}

export interface OrrenDatabaseSummary {
  _id: string;
  name: string;
  slug: string;
  scope: OrrenDatabaseScope;
  description?: string;
  tableCount: number;
  totalStorageBytes: number;
  permissions?: OrrenDatabasePermissions;
  createdAt?: number;
  updatedAt?: number;
}

export interface OrrenDatabaseColumn {
  columnId: string;
  name: string;
  displayName: string;
  description?: string;
  type:
    | "text"
    | "integer"
    | "number"
    | "boolean"
    | "date"
    | "datetime"
    | "select"
    | "multi_select"
    | "json"
    | "url"
    | "email"
    | "reference";
  nullable: boolean;
  unique: boolean;
  options?: string[];
  indexed: boolean;
}

export interface OrrenDatabaseTable {
  _id: string;
  databaseId: string;
  name: string;
  slug: string;
  description?: string;
  schemaVersion: number;
  columns: OrrenDatabaseColumn[];
  rowCountEstimate: number;
  storageBytes: number;
  permissions?: OrrenDatabasePermissions;
}

export interface OrrenDatabaseQueryResult {
  rows: Record<string, unknown>[];
  nextCursor: string | null;
  hasMore: boolean;
  totalCount?: number;
  execMs: number;
  rowsReturned: number;
}

export interface OrrenDatabaseSnapshot {
  snapshotId: string;
  tableId: string;
  tableName: string;
  reason: string;
  rowCount: number;
  storageBytes: number;
  createdAt: number;
  expiresAt: number;
  restoredAt?: number | null;
}

export interface OrrenDatabaseEvent {
  type:
    | "database_created"
    | "database_updated"
    | "database_deleted"
    | "table_created"
    | "table_altered"
    | "table_deleted"
    | "rows_changed"
    | "snapshot_restored"
    | "policy_updated";
  databaseId: string;
  databaseName?: string;
  tableId?: string;
  tableName?: string;
  updatedAt: number;
}

export type OrrenArtifactType = "page" | "image";
export type OrrenArtifactShareRole = "viewer" | "commenter" | "editor";
export type OrrenArtifactOrgShareRole = "none" | OrrenArtifactShareRole;
export type OrrenArtifactPublicAccess = "off" | "view" | "comment" | "edit";
export type OrrenArtifactEffectiveRole = "none" | "viewer" | "commenter" | "editor" | "owner";
export type OrrenArtifactCommentStatus = "open" | "addressed" | "resolved";
export type OrrenArtifactPresenceMode = "viewing" | "editing" | "reviewing";

export interface OrrenArtifactFolder {
  _id: string;
  parentFolderId: string | null;
  name: string;
  path: string;
  deletedAt?: number | null;
  createdAt?: number;
  updatedAt?: number;
}

export interface OrrenArtifactCommentAnchor {
  quotedText: string;
  prefixContext?: string;
  suffixContext?: string;
  lineHint?: number;
}

export interface OrrenArtifactComment {
  _id: string;
  artifactId: string;
  parentCommentId: string | null;
  status: OrrenArtifactCommentStatus;
  anchor: OrrenArtifactCommentAnchor | null;
  revisionAtCreation: number | null;
  body: string;
  authorKind: "user" | "agent" | "guest";
  authorId: string;
  authorName: string;
  resolvedBy: string | null;
  resolvedByName: string | null;
  resolvedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface OrrenArtifactPresence {
  actorKey: string;
  actorKind: "user" | "agent" | "guest";
  actorName: string;
  mode: OrrenArtifactPresenceMode;
  lastSeenAt: number;
}

export interface OrrenArtifactShare {
  _id: string;
  granteeUserId: string;
  granteeEmail: string | null;
  granteeName: string | null;
  role: OrrenArtifactShareRole;
  createdAt: number;
}

export interface OrrenArtifactVersion {
  _id: string;
  revision: number;
  markdown: string;
  byteSize: number;
  lineCount: number;
  authorKind: "user" | "agent" | "guest";
  authorId: string;
  authorName: string;
  summary: string | null;
  createdAt: number;
}

export interface OrrenArtifactSummary {
  _id: string;
  organizationId: string;
  ownerUserId: string;
  ownerUserKind: "internal_user" | "external_user";
  ownerName: string | null;
  ownerEmail: string | null;
  folderId: string | null;
  type: OrrenArtifactType;
  title: string;
  path: string;
  tags: string[];
  revision: number;
  lineCount: number;
  mimeType: string | null;
  width: number | null;
  height: number | null;
  imagePrompt: string | null;
  imageModel: string | null;
  aspectRatio: string | null;
  previewUrl: string | null;
  byteSize: number;
  totalVersionBytes: number;
  orgShareRole: OrrenArtifactOrgShareRole;
  publicAccess: OrrenArtifactPublicAccess;
  publicShareToken: string | null;
  createdByKind: "user" | "agent";
  lastEditedByKind: "user" | "agent" | "guest" | null;
  lastEditedByName: string | null;
  sourceSessionId: string | null;
  sourceAgentId: string | null;
  sourceAgentName: string | null;
  deletedAt: number | null;
  createdAt: number;
  updatedAt: number;
  effectiveRole: OrrenArtifactEffectiveRole;
  snippet?: string;
}

export interface OrrenArtifactDetail extends OrrenArtifactSummary {
  markdown: string | null;
  contentHash: string | null;
  imageUrl: string | null;
  comments: OrrenArtifactComment[];
  presence: OrrenArtifactPresence[];
  shares: OrrenArtifactShare[];
}

export interface OrrenArtifactWorkspace {
  folders: OrrenArtifactFolder[];
  trashedFolders: OrrenArtifactFolder[];
  artifacts: OrrenArtifactSummary[];
  sharedWithMe: OrrenArtifactSummary[];
  trashedArtifacts: OrrenArtifactSummary[];
  tags: Array<{ tag: string; count: number }>;
  usage: {
    usedBytes: number;
    limitBytes: number;
    activeCount: number;
    maxCount: number;
  };
  orgSettings: {
    allowPublicArtifactSharing: boolean;
    maxArtifactBytesPerUser: number;
  };
}

export interface OrrenArtifactConflictHunk {
  baseStartLine: number;
  baseEndLine: number;
  baseText: string;
  currentText: string;
  incomingText: string;
}

export interface OrrenArtifactEditResult {
  ok: boolean;
  conflict: boolean;
  code?: string;
  error?: string;
  merged?: boolean;
  unchanged?: boolean;
  revision?: number;
  markdown?: string;
  title?: string;
  path?: string;
  updatedAt?: number;
  currentRevision?: number;
  currentMarkdown?: string;
  conflicts?: OrrenArtifactConflictHunk[];
  conflictMarkedMarkdown?: string;
}

export interface OrrenArtifactCardPayload {
  type: "orren_artifact";
  event: "created" | "updated" | "comment_replied";
  artifactId: string;
  artifactType: OrrenArtifactType;
  title: string;
  path: string;
  revision: number;
  tags?: string[];
  merged?: boolean;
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
        tags: Array.isArray(parsed.tags) ? parsed.tags : undefined,
        merged: Boolean(parsed.merged),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export type OrrenMemoryScope = "user" | "agent";

export interface OrrenMemoryBucketSummary {
  usedBytes: number;
  limitBytes: number;
  fileCount: number;
  maxFiles: number;
  updatedAt: number | null;
}

export interface OrrenAgentMemoryBucketSummary extends OrrenMemoryBucketSummary {
  agentId: string;
  agentName: string;
  agentImageUrl?: string;
}

export interface OrrenMemoryOverview {
  userMemory: OrrenMemoryBucketSummary;
  agentMemories: OrrenAgentMemoryBucketSummary[];
}

export interface OrrenMemoryFileItem {
  path: string;
  byteSize: number;
  lineCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface OrrenMemoryFileList {
  scope: OrrenMemoryScope;
  agentId: string | null;
  usedBytes: number;
  limitBytes: number;
  fileCount: number;
  maxFiles: number;
  maxFileBytes: number;
  files: OrrenMemoryFileItem[];
}

export interface OrrenMemoryFileContent {
  scope: OrrenMemoryScope;
  agentId: string | null;
  path: string;
  content: string;
  byteSize: number;
  lineCount: number;
  createdAt: number;
  updatedAt: number;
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
  const allowMessageQueue = behavior?.allowMessageQueue ?? false;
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

export interface OrrenThemePreset {
  id: string;
  name: string;
  description: string;
  theme: OrrenThemeConfig;
}

export const ORREN_THEME_PRESETS: OrrenThemePreset[] = [
  {
    id: "stripe-clean",
    name: "Stripe Clean",
    description: "Crisp light surface with indigo accents",
    theme: {
      preset: "stripe-clean",
      mode: "light",
      radius: "lg",
      fontFamily: "inter",
      colors: {
        background: "#ffffff",
        surface: "#f8fafc",
        border: "#e2e8f0",
        primary: "#635bff",
        primaryForeground: "#ffffff",
        text: "#0f172a",
        mutedText: "#64748b",
        userBubbleBg: "#635bff",
        userBubbleText: "#ffffff",
        agentBubbleBg: "#f1f5f9",
        agentBubbleText: "#0f172a",
        toolSurfaceBg: "#f8fafc",
      },
    },
  },
  {
    id: "obsidian-dark",
    name: "Obsidian Dark",
    description: "Deep charcoal canvas with crisp contrast",
    theme: {
      preset: "obsidian-dark",
      mode: "dark",
      radius: "lg",
      fontFamily: "geist",
      colors: {
        background: "#0b0d12",
        surface: "#12161f",
        border: "#222938",
        primary: "#6366f1",
        primaryForeground: "#ffffff",
        text: "#f1f5f9",
        mutedText: "#94a3b8",
        userBubbleBg: "#4f46e5",
        userBubbleText: "#ffffff",
        agentBubbleBg: "#171c27",
        agentBubbleText: "#e2e8f0",
        toolSurfaceBg: "#111622",
      },
    },
  },
  {
    id: "linear-slate",
    name: "Linear Slate",
    description: "Minimal monochrome with sharp borders",
    theme: {
      preset: "linear-slate",
      mode: "dark",
      radius: "md",
      fontFamily: "inter",
      colors: {
        background: "#101114",
        surface: "#17191e",
        border: "#272a33",
        primary: "#e2e8f0",
        primaryForeground: "#0f172a",
        text: "#f8fafc",
        mutedText: "#8b92a5",
        userBubbleBg: "#272b36",
        userBubbleText: "#f8fafc",
        agentBubbleBg: "#17191e",
        agentBubbleText: "#e2e8f0",
        toolSurfaceBg: "#14161b",
      },
    },
  },
  {
    id: "warm-editorial",
    name: "Warm Editorial",
    description: "Paper-toned canvas with terracotta accent",
    theme: {
      preset: "warm-editorial",
      mode: "light",
      radius: "md",
      fontFamily: "serif",
      colors: {
        background: "#fcfaf6",
        surface: "#f5f0e6",
        border: "#e5dccb",
        primary: "#c25e3c",
        primaryForeground: "#ffffff",
        text: "#292524",
        mutedText: "#78716c",
        userBubbleBg: "#292524",
        userBubbleText: "#fafaf9",
        agentBubbleBg: "#f3ede1",
        agentBubbleText: "#292524",
        toolSurfaceBg: "#f7f3eb",
      },
    },
  },
  {
    id: "emerald-saas",
    name: "Emerald SaaS",
    description: "Shopify-inspired clean light UI with emerald primary",
    theme: {
      preset: "emerald-saas",
      mode: "light",
      radius: "lg",
      fontFamily: "system",
      colors: {
        background: "#ffffff",
        surface: "#f6f8f7",
        border: "#dde5e0",
        primary: "#008060",
        primaryForeground: "#ffffff",
        text: "#111827",
        mutedText: "#5f6b66",
        userBubbleBg: "#008060",
        userBubbleText: "#ffffff",
        agentBubbleBg: "#f1f5f3",
        agentBubbleText: "#111827",
        toolSurfaceBg: "#f6faf8",
      },
    },
  },
  {
    id: "fieldguide", name: "Fieldguide", description: "Forest ink on warm paper",
    theme: {
      preset: "fieldguide", mode: "light", radius: "lg", fontFamily: "system",
      colors: {
        background: "#fffcf4", surface: "#fffefa", border: "#d8dfd2",
        primary: "#194637", primaryForeground: "#fffefa", text: "#193d33",
        mutedText: "#475c53", userBubbleBg: "#194637", userBubbleText: "#fffefa",
        agentBubbleBg: "#fffcf4", agentBubbleText: "#193d33", toolSurfaceBg: "#f3f3e9",
      },
    },
  },
];

export const DEFAULT_ORREN_EMBED_CONFIG: OrrenEmbedConfig = {
  theme: ORREN_THEME_PRESETS[0]!.theme,
  layout: {
    userMessageStyle: "bubble",
    agentMessageStyle: "flat",
    imageAttachmentDisplay: "inline",
    showAvatars: true,
    showSessionAgentAvatar: true,
    showSessionDate: true,
    showSenderNames: true,
    showTimestamps: false,
    showHeader: true,
    showPoweredBy: true,
  },
  behavior: {
    reasoningDisplay: "summary",
    toolCallsDisplay: "summary",
    groupToolCalls: true,
    subagentDisplay: "hidden",
    streamingMode: "stream",
    tokenUsageDisplay: "breakdown",
    allowFileUploads: true,
    allowSteerAndCancel: true,
    allowCancel: true,
    allowSteer: true,
    allowMessageQueue: true,
    defaultMidRunBehavior: "queue",
    allowSessionArchive: true,
    showCompactionNotices: true,
    allowAgentSelection: false,
    agentSelectionMode: "input",
    allowMessageFeedback: false,
    allowSessionFeedback: false,
    allowMessageCopy: true,
    allowMemoryManagement: true,
    allowClientContext: true,
    showTaskPlan: true,
    allowArtifacts: true,
    allowDatabases: true,
  },
  identity: {
    agentName: "Orren Assistant",
    agentAvatarUrl: undefined,
    userName: "You",
    userAvatarUrl: undefined,
    welcomeTitle: "How can I help today?",
    welcomeSubtitle:
      "Ask a question, analyze data, or run workflows directly inside your app.",
    inputPlaceholder: "Ask anything…",
    starterPrompts: [
      "Summarize our Q4 revenue highlights",
      "Check open support tickets from today",
      "Draft an onboarding checklist for new customers",
    ],
    launcherLabel: "Ask AI",
  },
};

export type OrrenToolApprovalStatus =
  | "pending"
  | "approved"
  | "denied"
  | "cancelled";

export type OrrenToolApprovalDecision = "approve" | "deny";

export type OrrenToolApprovalScope = "once" | "session" | "always";

export type OrrenToolApprovalResolution =
  | "approved_once"
  | "approved_session"
  | "approved_always"
  | "auto_approved_session"
  | "auto_approved_always"
  | "denied_once"
  | "denied_session"
  | "auto_denied_session"
  | "cancelled";

export interface OrrenToolApprovalRecord {
  _id: string;
  approvalId: string;
  organizationId?: string;
  sessionId: string;
  runId: string;
  agentId: string;
  toolCallId: string;
  toolSource: "mcp" | "computer" | "builtin";
  mcpServerId?: string | null;
  serverName?: string | null;
  toolName: string;
  qualifiedToolName: string;
  toolArgs: string;
  status: OrrenToolApprovalStatus;
  decision?: OrrenToolApprovalDecision | null;
  scope?: OrrenToolApprovalScope | null;
  reason?: string | null;
  decidedAt?: number | null;
  executedAt?: number | null;
  toolResult?: string | null;
  isError?: boolean | null;
  durationMs?: number | null;
  requestedAt: number;
  updatedAt: number;
}

export interface OrrenToolApprovalPreference {
  _id: string;
  preferenceId: string;
  agentId: string;
  agentName?: string | null;
  toolSource: "mcp" | "computer" | "builtin";
  mcpServerId?: string | null;
  serverName: string;
  toolName: string;
  decision: "approve";
  createdAt: number;
  updatedAt: number;
}

export type OrrenUserQuestionKind = "user_question" | "feedback_request";

export type OrrenUserQuestionStatus =
  | "pending"
  | "answered"
  | "answered_via_message"
  | "dismissed"
  | "cancelled";

export interface OrrenUserQuestionOption {
  label: string;
  description?: string;
  recommended?: boolean;
}

export interface OrrenUserQuestionItem {
  id: string;
  header?: string;
  question: string;
  options: OrrenUserQuestionOption[];
  allowMultiple: boolean;
  allowOther: boolean;
}

export interface OrrenUserQuestionAnswerItem {
  questionId: string;
  selectedOptions: string[];
  otherText?: string;
}

export interface OrrenUserQuestionRecord {
  _id: string;
  questionId: string;
  organizationId?: string;
  sessionId: string;
  runId: string;
  agentId: string;
  toolCallId: string;
  toolName: string;
  mcpServerId?: string | null;
  serverName?: string | null;
  kind: OrrenUserQuestionKind;
  questionsJson?: string | null;
  feedbackPromptJson?: string | null;
  status: OrrenUserQuestionStatus;
  answersJson?: string | null;
  freeTextResponse?: string | null;
  feedbackId?: string | null;
  requestedAt: number;
  resolvedAt?: number | null;
  updatedAt: number;
}

export type OrrenFeedbackRating = "positive" | "negative";
export type OrrenFeedbackScope = "session" | "message";
export type OrrenFeedbackSource =
  | "ui_message"
  | "ui_session"
  | "agent_card"
  | "agent_tool";

export interface OrrenFeedbackRecord {
  _id: string;
  feedbackId: string;
  sessionId: string;
  agentId: string;
  agentName?: string;
  scope: OrrenFeedbackScope;
  stepId?: string | null;
  stepIndex?: number | null;
  requestId?: string | null;
  questionId?: string | null;
  source: OrrenFeedbackSource;
  rating: OrrenFeedbackRating;
  comment?: string | null;
  category?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface OrrenFeedbackRequestToolPayload {
  type: "orren_feedback_request";
  requestId: string;
  prompt: string;
  categories: string[];
  waitForResponse: boolean;
  status: "prompted" | "waiting" | "submitted" | "dismissed" | "cancelled";
  questionId?: string;
  feedbackId?: string;
  rating?: OrrenFeedbackRating;
  comment?: string;
  category?: string;
}

export interface OrrenFeedbackSubmittedToolPayload {
  type: "orren_feedback_submitted";
  feedbackId: string;
  rating: OrrenFeedbackRating;
  comment?: string;
  category?: string;
  source: "agent_tool" | "agent_card";
}

export function parseUserQuestionItems(
  raw: string | Record<string, unknown> | undefined | null
): OrrenUserQuestionItem[] {
  if (!raw) return [];
  let obj: unknown = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  let list: unknown[] = [];
  if (Array.isArray(obj)) {
    list = obj;
  } else if (obj && typeof obj === "object") {
    const rec = obj as Record<string, unknown>;
    if (Array.isArray(rec.questions)) {
      list = rec.questions;
    } else if (typeof rec.question === "string") {
      list = [rec];
    }
  }
  const out: OrrenUserQuestionItem[] = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const qText = typeof rec.question === "string" ? rec.question.trim() : "";
    if (!qText) continue;
    const rawOptions = Array.isArray(rec.options) ? rec.options : [];
    const options: OrrenUserQuestionOption[] = [];
    for (const opt of rawOptions) {
      if (typeof opt === "string" && opt.trim()) {
        options.push({ label: opt.trim() });
      } else if (opt && typeof opt === "object") {
        const o = opt as Record<string, unknown>;
        const label = typeof o.label === "string" ? o.label.trim() : "";
        if (!label) continue;
        options.push({
          label,
          ...(typeof o.description === "string" && o.description.trim()
            ? { description: o.description.trim() }
            : {}),
          ...(o.recommended === true ? { recommended: true } : {}),
        });
      }
    }
    out.push({
      id:
        typeof rec.id === "string" && rec.id.trim()
          ? rec.id.trim()
          : `q${out.length + 1}`,
      ...(typeof rec.header === "string" && rec.header.trim()
        ? { header: rec.header.trim() }
        : {}),
      question: qText,
      options,
      allowMultiple: rec.allowMultiple === true || rec.isMultiSelect === true,
      allowOther:
        options.length === 0
          ? true
          : rec.allowOther === undefined
            ? true
            : rec.allowOther !== false,
    });
  }
  return out;
}

export function parseFeedbackRequestToolResult(
  raw: string | Record<string, unknown> | undefined | null
): OrrenFeedbackRequestToolPayload | null {
  if (!raw) return null;
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== "object") return null;
  const rec = parsed as Record<string, unknown>;
  if (rec.type !== "orren_feedback_request") return null;
  return {
    type: "orren_feedback_request",
    requestId: typeof rec.requestId === "string" ? rec.requestId : "",
    prompt:
      typeof rec.prompt === "string" && rec.prompt.trim()
        ? rec.prompt.trim()
        : "How was this conversation?",
    categories: Array.isArray(rec.categories)
      ? rec.categories.filter((c): c is string => typeof c === "string")
      : [],
    waitForResponse: rec.waitForResponse === true,
    status:
      rec.status === "waiting" ||
      rec.status === "submitted" ||
      rec.status === "dismissed" ||
      rec.status === "cancelled"
        ? rec.status
        : "prompted",
    ...(typeof rec.questionId === "string" ? { questionId: rec.questionId } : {}),
    ...(typeof rec.feedbackId === "string" ? { feedbackId: rec.feedbackId } : {}),
    ...(rec.rating === "positive" || rec.rating === "negative"
      ? { rating: rec.rating }
      : {}),
    ...(typeof rec.comment === "string" ? { comment: rec.comment } : {}),
    ...(typeof rec.category === "string" ? { category: rec.category } : {}),
  };
}

export function parseFeedbackSubmittedToolResult(
  raw: string | Record<string, unknown> | undefined | null
): OrrenFeedbackSubmittedToolPayload | null {
  if (!raw) return null;
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== "object") return null;
  const rec = parsed as Record<string, unknown>;
  if (rec.type !== "orren_feedback_submitted") return null;
  if (rec.rating !== "positive" && rec.rating !== "negative") return null;
  return {
    type: "orren_feedback_submitted",
    feedbackId: typeof rec.feedbackId === "string" ? rec.feedbackId : "",
    rating: rec.rating,
    ...(typeof rec.comment === "string" ? { comment: rec.comment } : {}),
    ...(typeof rec.category === "string" ? { category: rec.category } : {}),
    source: rec.source === "agent_card" ? "agent_card" : "agent_tool",
  };
}

export interface OrrenStepAttachment {
  fileId: string;
  filename: string;
  virtualPath?: string;
  mimeType: string;
  kind?: string;
  sizeBytes: number;
  /** Optional local or sample preview URL (used for unsent drafts or Design Preview sample data). */
  previewUrl?: string;
}

export interface OrrenStep {
  _id: string;
  sessionId?: string;
  sequence?: number;
  stepIndex?: number;
  kind:
    | "user_message"
    | "steer_message"
    | "thinking"
    | "tool_call"
    | "assistant_text"
    | "compaction"
    | "system_event";
  content?: string;
  turnContext?: string;
  turnContextFormat?: "json" | "text";
  clientContext?: string;
  clientContextFormat?: "json" | "text";
  toolCallId?: string;
  toolName?: string;
  toolArgs?: string;
  toolResult?: string;
  toolIsError?: boolean;
  isError?: boolean;
  durationMs?: number;
  approvalId?: string;
  approvalStatus?: OrrenToolApprovalStatus;
  approvalScope?: OrrenToolApprovalScope;
  approvalReason?: string;
  approvalResolution?: OrrenToolApprovalResolution;
  questionId?: string;
  questionStatus?: OrrenUserQuestionStatus;
  feedbackRequestId?: string;
  mcpServerId?: string;
  mcpServerName?: string;
  agentId?: string;
  agentName?: string;
  model?: string;
  parentToolCallId?: string;
  delegationMode?: "handoff" | "tool";
  delegationDepth?: number;
  subagentAlias?: string;
  delegatedAgentId?: string;
  delegatedAgentName?: string;
  delegatedVersionNumber?: number;
  delegatedModel?: string;
  delegationReason?: string;
  delegatedTokens?: number;
  delegatedCostUsd?: number;
  inputTokens?: number;
  uncachedInputTokens?: number;
  cachedInputTokens?: number;
  cacheWriteTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  uncachedInputCostUsd?: number;
  cachedInputCostUsd?: number;
  cacheWriteCostUsd?: number;
  outputCostUsd?: number;
  totalCostUsd?: number;
  costSource?: "provider" | "custom" | "catalog" | "unpriced";
  tokensBefore?: number;
  tokensAfter?: number;
  compactionReason?: string;
  attachments?: OrrenStepAttachment[];
  createdAt: number;
}

export interface OrrenSession {
  _id: string;
  title?: string;
  status:
    | "idle"
    | "running"
    | "waiting_for_approval"
    | "waiting_for_input"
    | "paused"
    | "error";
  agentId: string;
  agentName?: string;
  agentAvatarUrl?: string;
  agentVersionId?: string | null;
  agentVersionNumber?: number | null;
  branchId?: string | null;
  branchName?: string | null;
  environmentId?: string | null;
  environmentName?: string | null;
  environmentSlug?: string | null;
  executionMode?: "e2b" | "in_process";
  sandboxStatus?: string;
  userId?: string;
  derivedKeyPrefix?: string;
  mcpPlaceholderKeys?: string[];
  cliPlaceholderKeys?: string[];
  hasSessionContext?: boolean;
  sessionContext?: OrrenCustomContext | null;
  sessionContextFormat?: "json" | "text" | null;
  sessionContextBytes?: number;
  sessionContextUpdatedAt?: number | null;
  taskPlan?: OrrenTaskPlan | null;
  resolvedCliBundles?: Array<{
    cliBundleId: string;
    cliBundleVersionId: string;
    name: string;
    slug: string;
    versionNumber: number;
  }>;
  sessionFileBytes?: number;
  queuePaused?: boolean;
  queuePauseReason?: OrrenQueuePauseReason | null;
  totalInputTokens?: number;
  totalCachedInputTokens?: number;
  totalCacheWriteTokens?: number;
  totalOutputTokens?: number;
  totalTokens?: number;
  totalLlmCalls?: number;
  totalCostUsd?: number;
  totalUncachedInputCostUsd?: number;
  totalCachedInputCostUsd?: number;
  totalCacheWriteCostUsd?: number;
  totalOutputCostUsd?: number;
  stepCount?: number;
  compactionCount?: number;
  archivedAt?: number | null;
  createdAt?: number;
  updatedAt: number;
}

export interface OrrenLiveToolCall {
  toolCallId: string;
  toolName: string;
  args: Record<string, unknown>;
  result?: string;
  isError?: boolean;
  durationMs?: number;
  startedAt?: number;
  finishedAt?: number;
  done: boolean;
  approvalId?: string;
  approvalStatus?: OrrenToolApprovalStatus;
  approvalScope?: OrrenToolApprovalScope;
  approvalReason?: string;
  approvalResolution?: OrrenToolApprovalResolution;
  questionId?: string;
  questionStatus?: OrrenUserQuestionStatus;
  feedbackRequestId?: string;
  mcpServerId?: string;
  mcpServerName?: string;
  delegationMode?: "handoff" | "tool";
  delegationDepth?: number;
  subagentAlias?: string;
  delegatedAgentId?: string;
  delegatedAgentName?: string;
  delegatedVersionNumber?: number;
  delegatedModel?: string;
  delegationReason?: string;
  delegatedTokens?: number;
  delegatedCostUsd?: number;
}

export interface OrrenUploadedFile {
  _id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  status?: string;
  virtualPath?: string;
  createdAt?: number;
}

export interface OrrenTokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export const ORREN_SAMPLE_AGENTS: OrrenAgentInfo[] = [
  {
    _id: "sample_agent_rev",
    name: "Revenue Analyst",
    model: "anthropic/claude-sonnet-4",
    description: "ARR, retention, and CRM pipeline insights",
  },
  {
    _id: "sample_agent_billing",
    name: "Billing Specialist",
    model: "openai/gpt-4.1",
    description: "Invoices, subscriptions, and Stripe webhooks",
  },
  {
    _id: "sample_agent_eng",
    name: "Engineering Copilot",
    model: "anthropic/claude-sonnet-4",
    description: "Codebase triage, PR reviews, and incident debugging",
  },
];

export const ORREN_SAMPLE_SESSIONS: OrrenSession[] = [
  {
    _id: "sample_session_1",
    title: "Q4 Revenue & Churn Breakdown",
    status: "idle",
    agentId: "sample_agent_rev",
    agentName: "Revenue Analyst",
    environmentSlug: "production",
    totalInputTokens: 2840,
    totalOutputTokens: 612,
    totalTokens: 3452,
    stepCount: 6,
    createdAt: Date.now() - 1000 * 60 * 14,
    updatedAt: Date.now() - 1000 * 60 * 2,
  },
  {
    _id: "sample_session_2",
    title: "Enterprise Billing Webhook Audit",
    status: "idle",
    agentId: "sample_agent_billing",
    agentName: "Billing Specialist",
    environmentSlug: "production",
    totalInputTokens: 1920,
    totalOutputTokens: 428,
    totalTokens: 2348,
    stepCount: 3,
    createdAt: Date.now() - 1000 * 60 * 95,
    updatedAt: Date.now() - 1000 * 60 * 48,
  },
  {
    _id: "sample_session_3",
    title: "Customer Onboarding Playbook",
    status: "idle",
    agentId: "sample_agent_eng",
    agentName: "Engineering Copilot",
    environmentSlug: "production",
    totalInputTokens: 1180,
    totalOutputTokens: 310,
    totalTokens: 1490,
    stepCount: 2,
    createdAt: Date.now() - 1000 * 60 * 60 * 6,
    updatedAt: Date.now() - 1000 * 60 * 60 * 5,
  },
];

const sampleBaseTime = Date.now() - 1000 * 60 * 6;

const SAMPLE_IMG_ARR =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0f2537"/><stop offset="100%" stop-color="#176ca0"/></linearGradient></defs><rect width="800" height="500" fill="url(#g)"/><text x="48" y="72" fill="#e2f1fb" font-family="system-ui,sans-serif" font-size="28" font-weight="700">Q4 ARR &amp; Net Retention</text><rect x="64" y="290" width="90" height="140" rx="8" fill="#6ac8a6" opacity="0.75"/><rect x="194" y="240" width="90" height="190" rx="8" fill="#6ac8a6" opacity="0.85"/><rect x="324" y="185" width="90" height="245" rx="8" fill="#8ac8f0"/><rect x="454" y="120" width="90" height="310" rx="8" fill="#cfae6b"/><text x="64" y="460" fill="#a9bfd0" font-family="monospace" font-size="18">Q1</text><text x="194" y="460" fill="#a9bfd0" font-family="monospace" font-size="18">Q2</text><text x="324" y="460" fill="#a9bfd0" font-family="monospace" font-size="18">Q3</text><text x="454" y="460" fill="#e2f1fb" font-family="monospace" font-size="18">Q4 (+31%)</text></svg>`
  );

const SAMPLE_IMG_BOARD =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500"><rect width="800" height="500" fill="#131c26"/><text x="48" y="68" fill="#f5fafd" font-family="system-ui,sans-serif" font-size="26" font-weight="700">Enterprise Renewal Blockers</text><rect x="48" y="106" width="216" height="330" rx="12" fill="#1b2938" stroke="#2d4356"/><rect x="292" y="106" width="216" height="330" rx="12" fill="#1b2938" stroke="#2d4356"/><rect x="536" y="106" width="216" height="330" rx="12" fill="#1b2938" stroke="#2d4356"/><rect x="66" y="150" width="180" height="68" rx="8" fill="#24384c"/><rect x="66" y="234" width="180" height="68" rx="8" fill="#24384c"/><rect x="310" y="150" width="180" height="84" rx="8" fill="#176ca0" opacity="0.55"/><rect x="554" y="150" width="180" height="68" rx="8" fill="#6ac8a6" opacity="0.45"/><text x="68" y="136" fill="#8ac8f0" font-family="monospace" font-size="15">IN REVIEW</text><text x="312" y="136" fill="#cfae6b" font-family="monospace" font-size="15">BLOCKED</text><text x="556" y="136" fill="#6ac8a6" font-family="monospace" font-size="15">READY</text></svg>`
  );

const SAMPLE_IMG_GENERATED =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#141e30"/><stop offset="100%" stop-color="#243b55"/></linearGradient><linearGradient id="sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#f97316"/></linearGradient></defs><rect width="800" height="500" fill="url(#bg)"/><circle cx="560" cy="170" r="78" fill="url(#sun)" opacity="0.92"/><path d="M0 360 L190 210 L350 320 L510 190 L800 370 L800 500 L0 500 Z" fill="#0f172a" opacity="0.88"/><path d="M0 410 L240 290 L460 390 L670 270 L800 350 L800 500 L0 500 Z" fill="#1e293b" opacity="0.92"/></svg>`
  );

export const ORREN_SAMPLE_STEPS_BY_SESSION: Record<string, OrrenStep[]> = {
  sample_session_1: [
    {
      _id: "step_1",
      sequence: 1,
      kind: "user_message",
      content:
        "Can you pull our Q4 ARR growth and net dollar retention, and check my Linear board for renewal blockers?",
      attachments: [
        {
          fileId: "sample_file_arr_chart",
          filename: "q4-arr-summary.png",
          mimeType: "image/png",
          kind: "image",
          sizeBytes: 184320,
          previewUrl: SAMPLE_IMG_ARR,
        },
        {
          fileId: "sample_file_board",
          filename: "renewal-blockers-board.png",
          mimeType: "image/png",
          kind: "image",
          sizeBytes: 241664,
          previewUrl: SAMPLE_IMG_BOARD,
        },
      ],
      createdAt: sampleBaseTime,
    },
    {
      _id: "step_2",
      sequence: 2,
      kind: "thinking",
      agentId: "sample_agent_rev",
      agentName: "Revenue Analyst",
      content:
        "The user wants Q4 ARR growth, net dollar retention (NDR), and Linear renewal blockers. I'll query the revenue warehouse first, then request OAuth access to Linear since it isn't connected yet.",
      createdAt: sampleBaseTime + 1500,
    },
    {
      _id: "step_3",
      sequence: 3,
      kind: "tool_call",
      agentId: "sample_agent_rev",
      agentName: "Revenue Analyst",
      toolCallId: "tc_rev_01",
      toolName: "analytics.query_revenue_metrics",
      toolArgs: JSON.stringify(
        { quarter: "2026-Q4", segment: "all", includeNdr: true },
        null,
        2
      ),
      toolResult: JSON.stringify(
        {
          arrUsd: 14820000,
          qoqGrowthPct: 18.4,
          netDollarRetentionPct: 124.2,
          grossChurnPct: 1.9,
        },
        null,
        2
      ),
      isError: false,
      createdAt: sampleBaseTime + 2600,
    },
    {
      _id: "step_4_approval",
      sequence: 4,
      kind: "tool_call",
      agentId: "sample_agent_rev",
      agentName: "Revenue Analyst",
      toolCallId: "tc_appr_01",
      toolName: "mcp__stripe__issue_credit_memo",
      mcpServerId: "sample_mcp_stripe",
      mcpServerName: "stripe",
      approvalId: "sample_appr_1",
      approvalStatus: "pending",
      toolArgs: JSON.stringify(
        {
          customerId: "cus_northstar_8841",
          amountUsd: 1250,
          reason: "Q4 SLA downtime credit (approved in contract)",
        },
        null,
        2
      ),
      isError: false,
      createdAt: sampleBaseTime + 3200,
    },
    {
      _id: "step_4",
      sequence: 5,
      kind: "tool_call",
      agentId: "sample_agent_rev",
      agentName: "Revenue Analyst",
      toolCallId: "tc_oauth_02",
      toolName: "orren_request_mcp_connect",
      toolArgs: JSON.stringify(
        { serverName: "Linear", reason: "Read open renewal blocker issues" },
        null,
        2
      ),
      toolResult: JSON.stringify({
        type: "orren_mcp_oauth_connect",
        status: "authorization_required",
        mcpServerId: "sample_mcp_linear",
        serverName: "Linear",
        description: "Connect your Linear workspace to inspect open issues.",
        reason: "Needed to check open renewal blocker tickets for enterprise accounts.",
        connectUrl: "#sample-oauth-preview",
        expiresAt: Date.now() + 1000 * 60 * 30,
      }),
      isError: false,
      createdAt: sampleBaseTime + 3800,
    },
    {
      _id: "step_5",
      sequence: 5,
      kind: "assistant_text",
      agentId: "sample_agent_rev",
      agentName: "Revenue Analyst",
      content: `Here is your **Q4 performance snapshot**:

- **Ending ARR:** \`$14.82M\` (**+18.4% QoQ**)
- **Net Dollar Retention:** **124.2%** (Gross churn held at **1.9%**)

Connect **Linear** above and I'll automatically pull the open renewal blockers for Northstar Logistics and Vanguard BioLabs.`,
      inputTokens: 2840,
      outputTokens: 612,
      totalTokens: 3452,
      createdAt: sampleBaseTime + 6200,
    },
    {
      _id: "step_5b_gen_image",
      sequence: 5.5,
      kind: "tool_call",
      agentId: "sample_agent_rev",
      agentName: "Revenue Analyst",
      toolCallId: "tc_gen_img_01",
      toolName: "generate_image",
      mcpServerName: "image_generation",
      toolArgs: JSON.stringify({
        prompt: "Minimalist twilight mountain horizon cover illustration for the Q4 board deck",
        aspectRatio: "16:9",
      }),
      toolResult: JSON.stringify({
        type: "orren_generated_images",
        prompt: "Minimalist twilight mountain horizon cover illustration for the Q4 board deck",
        aspectRatio: "16:9",
        model: "openai/gpt-image-2.6-flare",
        modelName: "GPT Image 2.6 Flare",
        images: [
          {
            fileId: "sample_gen_img_1",
            virtualPath: "/generated/q4-cover-horizon.png",
            filename: "q4-cover-horizon.png",
            mimeType: "image/png",
            width: 1600,
            height: 1000,
            sizeBytes: 248320,
            previewUrl: SAMPLE_IMG_GENERATED,
          },
        ],
      }),
      isError: false,
      createdAt: sampleBaseTime + 6600,
    },
    {
      _id: "step_6_question",
      sequence: 6,
      kind: "tool_call",
      agentId: "sample_agent_rev",
      agentName: "Revenue Analyst",
      toolCallId: "tc_question_01",
      toolName: "ask_user",
      mcpServerName: "user_questions",
      questionId: "sample_q_1",
      questionStatus: "pending",
      toolArgs: JSON.stringify({
        questions: [
          {
            id: "q1",
            header: "Report Focus",
            question: "Which breakdown would you like me to prepare next?",
            options: [
              {
                label: "Enterprise renewals at risk",
                description: "Accounts renewing within 60 days with open blockers",
                recommended: true,
              },
              {
                label: "Expansion pipeline by segment",
                description: "Upsell ARR grouped by Mid-Market vs Enterprise",
              },
              {
                label: "Cohort churn trend",
                description: "Monthly gross and net retention over the last 4 quarters",
              },
            ],
            allowMultiple: false,
            allowOther: true,
          },
        ],
      }),
      isError: false,
      createdAt: sampleBaseTime + 6800,
    },
    {
      _id: "step_7_feedback",
      sequence: 7,
      kind: "tool_call",
      agentId: "sample_agent_rev",
      agentName: "Revenue Analyst",
      toolCallId: "tc_fb_01",
      toolName: "request_feedback",
      mcpServerName: "feedback",
      toolArgs: JSON.stringify({
        prompt: "Was this Q4 revenue snapshot helpful?",
        categories: ["Accuracy", "Depth", "Clarity"],
        waitForResponse: false,
      }),
      toolResult: JSON.stringify({
        type: "orren_feedback_request",
        requestId: "tc_fb_01",
        prompt: "Was this Q4 revenue snapshot helpful?",
        categories: ["Accuracy", "Depth", "Clarity"],
        waitForResponse: false,
        status: "prompted",
      }),
      isError: false,
      createdAt: sampleBaseTime + 7200,
    },
  ],
  sample_session_2: [
    {
      _id: "step_s2_1",
      sequence: 1,
      kind: "user_message",
      content: "Check whether any invoice webhooks failed in the last 24 hours.",
      createdAt: sampleBaseTime - 1000 * 60 * 50,
    },
    {
      _id: "step_s2_2",
      sequence: 2,
      kind: "tool_call",
      agentId: "sample_agent_billing",
      agentName: "Billing Specialist",
      toolCallId: "tc_wh_01",
      toolName: "billing.list_webhook_deliveries",
      toolArgs: JSON.stringify({ status: "failed", windowHours: 24 }, null, 2),
      toolResult: JSON.stringify({ failedCount: 0, totalDelivered: 412 }, null, 2),
      isError: false,
      createdAt: sampleBaseTime - 1000 * 60 * 49,
    },
    {
      _id: "step_s2_3",
      sequence: 3,
      kind: "assistant_text",
      agentId: "sample_agent_billing",
      agentName: "Billing Specialist",
      content:
        "All **412** invoice webhook deliveries succeeded over the last 24 hours with **0 failures**.",
      inputTokens: 1920,
      outputTokens: 428,
      totalTokens: 2348,
      createdAt: sampleBaseTime - 1000 * 60 * 48,
    },
  ],
  sample_session_3: [
    {
      _id: "step_s3_1",
      sequence: 1,
      kind: "user_message",
      content: "Outline a 3-step onboarding flow for new API customers.",
      createdAt: sampleBaseTime - 1000 * 60 * 300,
    },
    {
      _id: "step_s3_2",
      sequence: 2,
      kind: "assistant_text",
      agentId: "sample_agent_eng",
      agentName: "Engineering Copilot",
      content: `1. **Provision Scoped Keys:** Issue a production-scoped key restricted to the target agent.
2. **Mint Short-Lived Embed Tokens:** Exchange the server key for a 15-minute user-scoped \`orren_emb_...\` token.
3. **Drop In UI Studio Components:** Mount \`<OrrenChatPanel />\` or the hosted iFrame with Allowed Origins locked down.`,
      inputTokens: 1180,
      outputTokens: 310,
      totalTokens: 1490,
      createdAt: sampleBaseTime - 1000 * 60 * 299,
    },
  ],
};

export const ORREN_SAMPLE_QUEUED_MESSAGES: OrrenQueuedMessage[] = [
  {
    _id: "sample_queue_1",
    sessionId: "sample_session_1",
    content: "Break down the Enterprise ARR expansion by region and flag accounts up for renewal in Q1.",
    fileIds: [],
    attachments: [],
    orderIndex: 0,
    createdBy: "preview",
    createdAt: sampleBaseTime + 8000,
    updatedAt: sampleBaseTime + 8000,
  },
  {
    _id: "sample_queue_2",
    sessionId: "sample_session_1",
    content: "Draft a 4-bullet executive summary I can paste into our Monday board update.",
    fileIds: [],
    attachments: [],
    orderIndex: 1,
    createdBy: "preview",
    createdAt: sampleBaseTime + 9000,
    updatedAt: sampleBaseTime + 9000,
  },
];

export const ORREN_SAMPLE_TASK_PLAN: OrrenTaskPlan = {
  steps: [
    {
      title: "Query Q4 revenue metrics",
      activeForm: "Querying Q4 revenue metrics",
      status: "completed",
    },
    {
      title: "Compare regional ARR growth",
      activeForm: "Comparing regional ARR growth",
      status: "in_progress",
    },
    {
      title: "Flag Q1 renewal risks",
      activeForm: "Flagging Q1 renewal risks",
      status: "pending",
    },
    {
      title: "Summarize board takeaways",
      activeForm: "Summarizing board takeaways",
      status: "pending",
    },
  ],
  updatedAt: sampleBaseTime + 7500,
};

export type OrrenSandboxStatus =
  | "none"
  | "starting"
  | "running"
  | "resizing"
  | "paused"
  | "killed";

export interface OrrenUserComputerDisplay {
  agentId: string;
  displayNumber: number;
  width: number;
  height: number;
  lastUsedAt: number;
}

export interface OrrenUserComputerStatus {
  provisioned: boolean;
  computerId: string | null;
  sandboxId: string | null;
  sandboxStatus: OrrenSandboxStatus;
  computerTypeSlug?: string | null;
  computerTypeName?: string | null;
  cpuCount?: number | null;
  memoryMB?: number | null;
  totalComputerMinutes?: number;
  totalComputerCostUsd?: number;
  pauseAt: number | null;
  lastActiveAt: number | null;
  provisionCount: number;
  activeLeases?: number;
  displays: OrrenUserComputerDisplay[];
}

export interface OrrenPersistentAgentThread {
  threadId: string;
  agentId: string;
  sessionId: string;
  agentName: string;
  agentAvatarUrl?: string;
  model?: string;
  trackedEnvironmentSlug: string;
  trackedEnvironmentName: string;
  agentVersionNumber: number;
  status:
    | "idle"
    | "running"
    | "waiting_for_approval"
    | "waiting_for_input"
    | "paused"
    | "error";
  computerEnabled: boolean;
  guiToolsEnabled: boolean;
  displayNumber: number | null;
  totalTokens: number;
  lastMessageAt: number;
  createdAt: number;
  updatedAt: number;
  deployedEnvironments: string[];
}

export interface OrrenPersistentAvailableAgent {
  agentId: string;
  name: string;
  avatarUrl?: string;
  model?: string;
  computerEnabled: boolean;
  guiToolsEnabled: boolean;
  deployedEnvironments: string[];
}

export interface OrrenPersistentListPayload {
  started: OrrenPersistentAgentThread[];
  available: OrrenPersistentAvailableAgent[];
  allowedEnvironments: string[];
  canSwitchEnvironment: boolean;
  computer: OrrenUserComputerStatus;
}

export interface OrrenDisplayStreamTicket {
  ticket: string;
  expiresAt: number;
  computerId: string;
  displayNumber: number;
  width: number;
  height: number;
  sandboxStatus: OrrenSandboxStatus;
}

export const ORREN_SAMPLE_PERSISTENT_PAYLOAD: OrrenPersistentListPayload = {
  started: [
    {
      threadId: "sample_thread_rev",
      agentId: "sample_agent_rev",
      sessionId: "sample_session_1",
      agentName: "Revenue Analyst",
      model: "anthropic/claude-sonnet-4.5",
      trackedEnvironmentSlug: "production",
      trackedEnvironmentName: "Production",
      agentVersionNumber: 12,
      status: "idle",
      computerEnabled: true,
      guiToolsEnabled: true,
      displayNumber: 10,
      totalTokens: 14820,
      lastMessageAt: sampleBaseTime + 7200,
      createdAt: sampleBaseTime - 1000 * 60 * 60 * 48,
      updatedAt: sampleBaseTime + 7200,
      deployedEnvironments: ["production", "staging", "development"],
    },
    {
      threadId: "sample_thread_billing",
      agentId: "sample_agent_billing",
      sessionId: "sample_session_2",
      agentName: "Billing Specialist",
      model: "openai/gpt-5.2",
      trackedEnvironmentSlug: "production",
      trackedEnvironmentName: "Production",
      agentVersionNumber: 7,
      status: "idle",
      computerEnabled: true,
      guiToolsEnabled: true,
      displayNumber: 11,
      totalTokens: 2348,
      lastMessageAt: sampleBaseTime - 1000 * 60 * 48,
      createdAt: sampleBaseTime - 1000 * 60 * 60 * 72,
      updatedAt: sampleBaseTime - 1000 * 60 * 48,
      deployedEnvironments: ["production", "development"],
    },
  ],
  available: [
    {
      agentId: "sample_agent_eng",
      name: "Engineering Copilot",
      model: "anthropic/claude-sonnet-4.5",
      computerEnabled: true,
      guiToolsEnabled: true,
      deployedEnvironments: ["production", "staging", "development"],
    },
  ],
  allowedEnvironments: ["production", "staging", "development"],
  canSwitchEnvironment: true,
  computer: {
    provisioned: true,
    computerId: "sample_computer_1",
    sandboxId: "sbx_preview_demo",
    sandboxStatus: "running",
    pauseAt: sampleBaseTime + 10 * 60 * 1000,
    lastActiveAt: sampleBaseTime,
    provisionCount: 1,
    activeLeases: 1,
    displays: [
      {
        agentId: "sample_agent_rev",
        displayNumber: 10,
        width: 1280,
        height: 800,
        lastUsedAt: sampleBaseTime,
      },
      {
        agentId: "sample_agent_billing",
        displayNumber: 11,
        width: 1280,
        height: 800,
        lastUsedAt: sampleBaseTime - 1000 * 60 * 48,
      },
    ],
  },
};
