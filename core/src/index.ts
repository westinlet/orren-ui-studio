// Auth identity fingerprinting for provider isolation
export {
  deriveAuthIdentityKey,
  type OrrenAuthIdentityParams,
} from "./auth-identity";

// URL safety & MCP connect validation
export {
  deriveTrustedOAuthOrigins,
  deriveTrustedOrigins,
  isSafeExternalUrl,
  isSafeImageDownloadUrl,
  isSafeMcpConnectUrl,
  parseMcpConnectToolResult,
  type OrrenMcpConnectPayload,
  type OrrenSafeMcpUrlOptions,
  type OrrenTrustedOAuthOriginsParams,
} from "./url-safety";

// Artifact tool call result parsing
export {
  isArtifactCardToolName,
  parseArtifactToolResult,
  type OrrenArtifactCardPayload,
  type OrrenCoreArtifactType,
} from "./artifact-tool-result";

// Database tool call result parsing & per-turn card deduplication
export {
  buildDatabaseMetadataIndex,
  collectSessionDatabaseTables,
  collectTurnDatabaseCards,
  createDatabaseMetadataIndex,
  formatDatabaseCardActionLabel,
  formatTurnDatabaseCardSubtitle,
  isDatabaseCardToolName,
  normalizeDatabaseCardAction,
  type OrrenDatabaseCardAction,
  type OrrenDatabaseCardSummary,
  type OrrenDatabaseMetadataIndex,
  type OrrenDatabaseTableMeta,
  type OrrenDatabaseToolCallLike,
  type OrrenSessionDatabaseTable,
} from "./database-tool-result";

// Shared wire protocol types & limit classification
export {
  ORREN_LIMIT_ERROR_CODES,
  mapLimitCodeToStatus,
  type OrrenCoreLimitErrorCode,
  type OrrenCoreEndUserLimitStatus,
  type OrrenStreamUsage,
  type OrrenSseFrame,
  type OrrenWsFrame,
  type OrrenCoreStreamEvent,
  type OrrenCoreDefaultMidRunBehavior,
  type OrrenCoreQueuePauseReason,
} from "./protocol-types";

// Zero-DOM SSE / WebSocket frame parsers & JWT helper
export {
  createSseFrameParser,
  parseSseJsonChunk,
  flushSseJsonBuffer,
  parseWsFrame,
  decodeJwtPayload,
  decodeJwtExpiryMs,
  type OrrenSseParser,
} from "./sse";

// Headless stream state reducers & collection helpers
export {
  createInitialHeadlessRunState,
  reduceHeadlessStreamEvent,
  upsertById,
  removeById,
  type OrrenHeadlessMcpOauthNotice,
  type OrrenHeadlessToolCall,
  type OrrenHeadlessRunState,
} from "./state";

// Declarative client context store & serialization
export {
  buildDeclarativeContextPayload,
  canonicalStringifyContext,
  createDeclarativeContextStore,
  extractContextTextFromTree,
  mergeDeclarativeClientContexts,
  type OrrenCoreCustomContext,
  type OrrenDeclarativeContextEntry,
  type OrrenDeclarativeContextStore,
} from "./client-context";

// Tool call display formatters & duration helpers
export {
  formatToolCallDisplay,
  humanizeMcpToolName,
  extractDomainFromUrl,
  formatToolWorkDuration,
  computeToolGroupDurationMs,
  formatToolGroupSummary,
  type OrrenToolCallDisplayStatus,
  type OrrenToolCallIconKind,
  type OrrenToolCallFormatContext,
  type OrrenFormattedToolCall,
  type OrrenToolCallFormatter,
  type OrrenToolTimingLike,
} from "./tool-formatters/index";

// Tool approval badge & state classification
export {
  deriveToolApprovalBadge,
  isPendingToolApproval,
  isDeniedToolApproval,
  type OrrenCoreToolApprovalStatus,
  type OrrenCoreToolApprovalScope,
  type OrrenCoreToolApprovalResolution,
  type OrrenToolApprovalBadgeTone,
  type OrrenToolApprovalBadge,
  type OrrenToolApprovalStateLike,
} from "./tool-approval-badge";
