// Types, theme presets & config merging
export * from "./types";
export {
  DEFAULT_ORREN_CONFIG,
  ORREN_THEME_PRESETS,
  mergeOrrenConfig,
  resolveFontFamily,
  resolveNativeTheme,
  type OrrenThemePreset,
  type ResolvedOrrenTheme,
} from "./theme";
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
} from "./lib/format-tool-call";

// Attestation & Proof-of-Possession bridge
export {
  createNativeAttestationProvider,
  sha256Base64Url,
  sha256Bytes,
} from "./attestation/native-attestation";

// REST + progressive SSE client
export {
  OrrenApiError,
  OrrenNativeClient,
  isOrrenLimitError,
  type OrrenClientTokenResult,
  type OrrenNativeClientOptions,
  type OrrenStreamEvent,
} from "./client/orren-native-client";

// Provider & Hook
export {
  OrrenProvider,
  useOrren,
  type OrrenContextValue,
  type OrrenImageGalleryState,
  type OrrenProviderProps,
} from "./context/orren-provider";
export {
  OrrenContext,
  type OrrenContextProps,
} from "./components/primitives/orren-context";

// Primitives
export { OrrenAgentList, type OrrenAgentListProps } from "./components/primitives/orren-agent-list";
export { OrrenChatInput, type OrrenChatInputProps } from "./components/primitives/orren-chat-input";
export { OrrenChatStart } from "./components/primitives/orren-chat-start";
export {
  OrrenFeedbackCard,
  OrrenMessageFeedbackBar,
  type OrrenMessageFeedbackBarProps,
} from "./components/primitives/orren-feedback-card";
export {
  OrrenImageGallery,
  OrrenMessageAttachments,
} from "./components/primitives/orren-image-gallery";
export { OrrenMarkdown } from "./components/primitives/orren-markdown";
export {
  OrrenLimitBanner,
  type OrrenLimitBannerProps,
} from "./components/primitives/orren-limit-banner";
export {
  OrrenMcpConnectCard,
  type OrrenMcpConnectCardProps,
} from "./components/primitives/orren-mcp-connect-card";
export {
  OrrenMessageItem,
  type OrrenMessageItemProps,
} from "./components/primitives/orren-message-item";
export {
  OrrenMessageList,
  type OrrenMessageListProps,
} from "./components/primitives/orren-message-list";
export { OrrenMessageQueue } from "./components/primitives/orren-message-queue";
export { OrrenTaskPlanTray } from "./components/primitives/orren-task-plan-tray";
export {
  OrrenArtifactCard,
  OrrenArtifactViewer,
  OrrenArtifactCollection,
  type OrrenArtifactCardProps,
  type OrrenArtifactViewerProps,
  type OrrenArtifactCollectionProps,
} from "./components/primitives/orren-artifacts";
export {
  OrrenDatabaseCard,
  OrrenDatabaseTableViewer,
  OrrenDatabaseCollection,
  type OrrenDatabaseCardProps,
  type OrrenDatabaseTableViewerProps,
  type OrrenDatabaseCollectionProps,
} from "./components/primitives/orren-databases";
export {
  OrrenPersistentAgentList,
  OrrenPersistentHeader,
  type OrrenPersistentAgentListProps,
  type OrrenPersistentHeaderProps,
} from "./components/primitives/orren-persistent";
export {
  OrrenReasoningBlock,
  type OrrenReasoningBlockProps,
} from "./components/primitives/orren-reasoning-block";
export { OrrenSessionFiles } from "./components/primitives/orren-session-files";
export {
  OrrenSessionHeader,
  type OrrenSessionHeaderProps,
} from "./components/primitives/orren-session-header";
export {
  OrrenSessionList,
  type OrrenSessionListProps,
} from "./components/primitives/orren-session-list";
export {
  OrrenTokenBadge,
  type OrrenTokenBadgeProps,
} from "./components/primitives/orren-token-badge";
export {
  OrrenToolApprovalCard,
  type OrrenToolApprovalCardProps,
} from "./components/primitives/orren-tool-approval-card";
export {
  OrrenToolCallCard,
  type OrrenToolCallCardProps,
} from "./components/primitives/orren-tool-call-card";
export {
  OrrenToolCallGroup,
  type OrrenToolCallGroupProps,
} from "./components/primitives/orren-tool-call-group";
export {
  OrrenUserQuestionCard,
  parseNativeUserQuestions,
  type OrrenUserQuestionCardProps,
} from "./components/primitives/orren-user-question-card";

// Templates
export {
  OrrenAgentWorkspace,
  type OrrenAgentWorkspaceProps,
} from "./components/templates/orren-agent-workspace";
export {
  OrrenChatPanel,
  type OrrenChatPanelProps,
} from "./components/templates/orren-chat-panel";
export {
  OrrenFloatingWidget,
  type OrrenFloatingWidgetProps,
} from "./components/templates/orren-floating-widget";
export {
  OrrenPersistentWorkspace,
  type OrrenPersistentWorkspaceProps,
} from "./components/templates/orren-persistent-workspace";
