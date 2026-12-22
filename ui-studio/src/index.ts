// Types, defaults & presets
export * from "./types";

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
  type OrrenToolCallDisplayStatus,
  type OrrenToolCallIconKind,
  type OrrenToolCallFormatContext,
  type OrrenFormattedToolCall,
  type OrrenToolCallFormatter,
} from "./lib/format-tool-call";

// REST / SSE Client
export {
  OrrenRestClient,
  type CreateSessionOverrides,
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
} from "./components/primitives/orren-message-list";
export {
  OrrenMessageQueue,
  type OrrenMessageQueueProps,
} from "./components/primitives/orren-message-queue";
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
