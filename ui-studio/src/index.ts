// Types, defaults & presets
export * from "./types";
export { deriveAuthIdentityKey } from "@westinlet/orren-core";

// Utilities
export {
  cn,
  formatTokens,
  formatTime,
  formatRelativeTime,
  getInitials,
  themeToCssVariables,
} from "./lib/utils";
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

// REST / SSE Client
export {
  OrrenApiError,
  OrrenRestClient,
  isOrrenLimitError,
  type CreateSessionOverrides,
  type OrrenClientTokenRequestContext,
  type OrrenClientTokenResult,
  type OrrenRestClientOptions,
  type OrrenStreamEvent,
} from "./client/orren-client";

// Context Provider & Hook
export {
  OrrenProvider,
  useOrren,
  mergeOrrenConfig,
  type OrrenProviderProps,
  type OrrenContextValue,
} from "./context/orren-provider";
export {
  OrrenContext,
  type OrrenContextProps,
} from "./components/primitives/orren-context";

// Composable Primitives
export {
  EnvironmentIcon,
  EnvironmentSelect,
  environmentKind,
} from "./components/primitives/environment-icon";
export {
  OrrenMarkdown,
  type OrrenMarkdownProps,
} from "./components/primitives/orren-markdown";
export {
  OrrenTokenBadge,
  type OrrenTokenBadgeProps,
} from "./components/primitives/orren-token-badge";
export {
  OrrenReasoningBlock,
  type OrrenReasoningBlockProps,
} from "./components/primitives/orren-reasoning-block";
export {
  OrrenToolCallCard,
  type OrrenToolCallCardProps,
} from "./components/primitives/orren-tool-call-card";
export {
  OrrenToolCallGroup,
  type OrrenToolCallGroupProps,
} from "./components/primitives/orren-tool-call-group";
export {
  OrrenToolApprovalCard,
  type OrrenToolApprovalCardProps,
} from "./components/primitives/orren-tool-approval-card";
export {
  OrrenUserQuestionCard,
  type OrrenUserQuestionCardProps,
} from "./components/primitives/orren-user-question-card";
export {
  OrrenFeedbackCard,
  type OrrenFeedbackCardProps,
} from "./components/primitives/orren-feedback-card";
export {
  OrrenGeneratedImageCard,
  parseGeneratedImagesToolResult,
  type OrrenGeneratedImageCall,
  type OrrenGeneratedImageCardProps,
  type OrrenGeneratedImagesPayload,
  type OrrenGeneratedImageItem,
} from "./components/primitives/orren-generated-image-card";
export {
  OrrenMessageFeedbackBar,
  type OrrenMessageFeedbackBarProps,
} from "./components/primitives/orren-message-feedback-bar";
export {
  OrrenSessionFeedbackPopover,
  type OrrenSessionFeedbackPopoverProps,
} from "./components/primitives/orren-session-feedback-popover";
export {
  OrrenToolPermissionsPopover,
  type OrrenToolPermissionsPopoverProps,
} from "./components/primitives/orren-tool-permissions-popover";
export {
  OrrenMemoryButton,
  OrrenMemoryDrawer,
  type OrrenMemoryButtonProps,
  type OrrenMemoryDrawerProps,
} from "./components/primitives/orren-memory-drawer";
export {
  OrrenLimitBanner,
  type OrrenLimitBannerProps,
} from "./components/primitives/orren-limit-banner";
export {
  OrrenMcpConnectCard,
  type OrrenMcpConnectCardProps,
} from "./components/primitives/orren-mcp-connect-card";
export {
  OrrenSessionFiles,
  type OrrenSessionFilesProps,
} from "./components/primitives/orren-session-files";
export {
  OrrenAgentList,
  type OrrenAgentListProps,
} from "./components/primitives/orren-agent-list";
export {
  OrrenPersistentAgentList,
  type OrrenPersistentAgentListProps,
} from "./components/primitives/orren-persistent-agent-list";
export {
  OrrenComputerViewer,
  type OrrenComputerViewerProps,
} from "./components/primitives/orren-computer-viewer";
export {
  OrrenMessageItem,
  type OrrenMessageItemProps,
  type OrrenToolCallDescriptor,
} from "./components/primitives/orren-message-item";
export { OrrenImageGalleryProvider, useOrrenImageGallery } from "./context/orren-image-gallery";
export {
  OrrenImageGallery,
  OrrenMessageAttachments,
  OrrenImageAttachmentThumb,
  isImageAttachment,
  type OrrenGalleryImage,
  type OrrenImageAttachmentThumbProps,
} from "./components/primitives/orren-image-gallery";
export {
  OrrenMessageList,
  type OrrenMessageListProps,
  type OrrenSystemEventDescriptor,
} from "./components/primitives/orren-message-list";
export {
  OrrenMessageQueue,
  type OrrenMessageQueueProps,
} from "./components/primitives/orren-message-queue";
export {
  OrrenTaskPlanTray,
  type OrrenTaskPlanTrayProps,
} from "./components/primitives/orren-task-plan-tray";
export {
  OrrenArtifactCard,
  type OrrenArtifactCardProps,
} from "./components/primitives/orren-artifact-card";
export {
  OrrenDocumentEditor,
  type OrrenDocumentEditorProps,
} from "./components/primitives/orren-document-editor";
export {
  OrrenArtifactPanel,
  type OrrenArtifactPanelProps,
} from "./components/primitives/orren-artifact-panel";
export {
  OrrenArtifactCollection,
  type OrrenArtifactCollectionProps,
} from "./components/primitives/orren-artifact-collection";
export {
  OrrenDatabaseCard,
  OrrenDatabaseTableGrid,
  OrrenDatabasePanel,
  OrrenDatabaseCollection,
  type OrrenDatabaseCardProps,
  type OrrenDatabaseTableGridProps,
  type OrrenDatabasePanelProps,
  type OrrenDatabaseCollectionProps,
} from "./components/primitives/orren-databases";

export {
  OrrenDatabaseDataGrid,
  ORREN_DATABASE_FILTER_OPERATORS,
  buildDatabaseWhereClause,
  resolveDatabaseSortColumn,
  type OrrenDatabaseDataGridProps,
  type OrrenDatabaseEditingCell,
  type OrrenDatabaseFilterOperator,
  type OrrenDatabaseFilterRow,
  type OrrenDatabaseGridColumn,
  type OrrenDatabaseGridPermissions,
  type OrrenDatabaseGridRowsResult,
} from "./components/primitives/orren-database-data-grid";
export {
  artifactMarkdownToHtml,
  artifactHtmlToMarkdown,
  sanitizeMarkdownHtml,
} from "./lib/artifact-markdown";
export {
  MARKDOWN_INDENT_SPACES,
  applyMarkdownTextareaIndent,
  handleMarkdownTextareaTabKeyDown,
  type TextareaIndentInput,
  type TextareaIndentResult,
  type MarkdownTextareaLike,
  type MarkdownTextareaKeyEventLike,
} from "./lib/markdown-textarea-indent";
export {
  handleCommentTextareaSubmitKeyDown,
  type CommentTextareaKeyEventLike,
} from "./lib/comment-textarea-submit";
export {
  OrrenChatInput,
  type OrrenChatInputProps,
} from "./components/primitives/orren-chat-input";
export {
  OrrenSessionHeader,
  type OrrenSessionHeaderProps,
} from "./components/primitives/orren-session-header";
export {
  OrrenPersistentHeader,
  type OrrenPersistentHeaderProps,
} from "./components/primitives/orren-persistent-header";
export {
  OrrenSessionList,
  type OrrenSessionListProps,
} from "./components/primitives/orren-session-list";

// Predefined Templates
export {
  OrrenChatPanel,
  type OrrenChatPanelProps,
} from "./components/templates/orren-chat-panel";
export {
  OrrenAgentWorkspace,
  type OrrenAgentWorkspaceProps,
} from "./components/templates/orren-agent-workspace";
export {
  OrrenPersistentWorkspace,
  type OrrenPersistentWorkspaceProps,
} from "./components/templates/orren-persistent-workspace";
export {
  OrrenFloatingWidget,
  type OrrenFloatingWidgetProps,
} from "./components/templates/orren-floating-widget";
