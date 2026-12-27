import type {
  OrrenArtifactComment,
  OrrenArtifactDetail,
  OrrenDefaultMidRunBehavior,
  OrrenSession,
} from "../../types";
import type { OrrenContextValue, OrrenProviderProps } from "../provider-types";
import type { useCoreProviderState } from "./use-core-provider-state";
import type { useEmbedConfig } from "./use-embed-config";
import type { useArtifactsState } from "./use-artifacts-state";
import type { useDatabasesState } from "./use-databases-state";
import type { usePreviewSimulation } from "./use-preview-simulation";
import type { useSessionStream } from "./use-session-stream";
import type { useSessionsLifecycle } from "./use-sessions-lifecycle";
import type { useMessageQueue } from "./use-message-queue";
import type { useApprovalsAndQuestions } from "./use-approvals-and-questions";
import type { useMemoryAndFiles } from "./use-memory-and-files";
import type { usePersistentWorkspace } from "./use-persistent-workspace";

export interface ProviderValueParts {
  props: OrrenProviderProps;
  mode: "live" | "preview";
  authIdentityKey: string;
  readOnly: boolean;
  persistentMode: boolean;
  core: ReturnType<typeof useCoreProviderState>;
  env: ReturnType<typeof useEmbedConfig>;
  artifacts: ReturnType<typeof useArtifactsState>;
  databases: ReturnType<typeof useDatabasesState>;
  previewSim: ReturnType<typeof usePreviewSimulation>;
  stream: ReturnType<typeof useSessionStream>;
  sess: ReturnType<typeof useSessionsLifecycle>;
  queueApi: ReturnType<typeof useMessageQueue>;
  approvals: ReturnType<typeof useApprovalsAndQuestions>;
  memFiles: ReturnType<typeof useMemoryAndFiles>;
  persistent: ReturnType<typeof usePersistentWorkspace>;
  activeSession: OrrenSession | null;
  resolvedAgent: { name: string; avatarUrl?: string };
  resolvedUser: { name: string; avatarUrl?: string };
  isAnonymousUser: boolean;
  agentNamesById: Record<string, string>;
  sendMessageWithOverride: (
    content: string,
    options?: { midRunAction?: OrrenDefaultMidRunBehavior }
  ) => Promise<void>;
  sendArtifactCommentsToAgent: (payload: {
    artifact: OrrenArtifactDetail;
    comments: OrrenArtifactComment[];
    instruction?: string;
  }) => Promise<void>;
}

export function buildProviderContextValue(
  p: ProviderValueParts
): OrrenContextValue {
  const {
    props,
    mode,
    readOnly,
    persistentMode,
    core,
    env,
    artifacts,
    databases,
    previewSim,
    stream,
    sess,
    queueApi,
    approvals,
    memFiles,
    persistent,
  } = p;

  return {
    mode,
    authIdentityKey: p.authIdentityKey,
    hasLiveCredentials: env.hasLiveCredentials,
    readOnly,
    config: env.config,
    agents: env.agents,
    agentNamesById: p.agentNamesById,
    formatToolCall: props.formatToolCall,
    selectedAgentId: env.effectiveSelectedAgentId,
    selectedAgent: env.selectedAgent,
    switchingAgent: sess.switchingAgent,
    resolvedAgent: p.resolvedAgent,
    resolvedUser: p.resolvedUser,
    sessions: sess.sessions,
    sessionsLoading: !sess.hasHostList && sess.sessionsLoading,
    sessionsHasMore: sess.sessionsHasMore,
    sessionsLoadingMore: sess.effectiveSessionsLoadingMore,
    loadMoreSessions: sess.loadMoreSessions,
    archivedSessions: sess.archivedSessions,
    archivedSessionsExpanded: sess.archivedSessionsExpanded,
    archivedSessionsLoading: sess.archivedSessionsLoading,
    archivedSessionsLoadingMore: sess.archivedSessionsLoadingMore,
    archivedSessionsHasMore: sess.archivedSessionsHasMore,
    showArchivedSessions: sess.showArchivedSessions,
    hideArchivedSessions: sess.hideArchivedSessions,
    loadMoreArchivedSessions: sess.loadMoreArchivedSessions,
    sessionSearch: sess.sessionSearch,
    setSessionSearch: sess.setSessionSearch,
    sessionArchiveFilter: sess.sessionArchiveFilter,
    setSessionArchiveFilter: sess.setSessionArchiveFilter,
    archivingSessionId: sess.archivingSessionId,
    activeSessionId: core.activeSessionId,
    activeSession: p.activeSession,
    activeAgentVersion: core.activeAgentVersion,
    steps: core.steps,
    stepsLoading: core.stepsLoading,
    isRunning: core.isRunning,
    isCompacting: core.isCompacting,
    streamingThinking: core.streamingThinking,
    streamingText: core.streamingText,
    liveTools: core.liveTools,
    pendingApprovals: core.pendingApprovals,
    resolvingApprovalId: core.resolvingApprovalId,
    pendingQuestions: core.pendingQuestions,
    resolvingQuestionId: core.resolvingQuestionId,
    sessionFeedbackList: core.sessionFeedbackList,
    sessionFeedback: approvals.sessionFeedback,
    messageFeedbackByStepId: approvals.messageFeedbackByStepId,
    submittingFeedbackKey: approvals.submittingFeedbackKey,
    toolApprovalPreferences: approvals.toolApprovalPreferences,
    toolApprovalPreferencesLoading: approvals.toolApprovalPreferencesLoading,
    revokingPreferenceId: approvals.revokingPreferenceId,
    isAnonymousUser: p.isAnonymousUser,
    pendingAttachments: core.pendingAttachments,
    sessionFiles: core.sessionFiles,
    uploadingFile: memFiles.uploadingFile,
    taskPlan: core.activeSessionDoc?.taskPlan ?? null,
    messageQueue: core.messageQueue,
    queueBusy: queueApi.queueBusy,
    editingQueuedMessage: core.editingQueuedMessage,
    midRunDefaultOverride: queueApi.midRunDefaultOverride,
    setMidRunDefaultOverride: queueApi.setMidRunDefaultOverride,
    error: core.error,
    clearError: () => core.setError(null),
    refreshSessions: sess.refreshSessions,
    refreshActiveSession: sess.refreshActiveSession,
    selectSession: sess.selectSession,
    selectAgent: sess.selectAgent,
    createNewSession: sess.createNewSession,
    beginDraft: sess.beginDraft,
    sendFirstMessage: sess.sendFirstMessage,
    sendMessage: p.sendMessageWithOverride,
    steer: stream.steer,
    enqueueMessage: queueApi.enqueueMessage,
    startEditingQueuedMessage: queueApi.startEditingQueuedMessage,
    saveEditingQueuedMessage: queueApi.saveEditingQueuedMessage,
    cancelEditingQueuedMessage: queueApi.cancelEditingQueuedMessage,
    updateQueuedMessage: queueApi.updateQueuedMessage,
    deleteQueuedMessage: queueApi.deleteQueuedMessage,
    clearMessageQueue: queueApi.clearMessageQueue,
    reorderMessageQueue: queueApi.reorderMessageQueue,
    pauseMessageQueue: queueApi.pauseMessageQueue,
    resumeMessageQueue: queueApi.resumeMessageQueue,
    sendQueuedMessageNow: queueApi.sendQueuedMessageNow,
    cancel: stream.cancel,
    compactSession: stream.compactSession,
    pauseSession: stream.pauseSession,
    archiveSession: sess.archiveSession,
    unarchiveSession: sess.unarchiveSession,
    updateMcpPlaceholders: stream.updateMcpPlaceholders,
    updateCliPlaceholders: stream.updateCliPlaceholders,
    updateSessionContext: stream.updateSessionContext,
    refreshMcpConnectLink: stream.refreshMcpConnectLink,
    uploadAttachment: memFiles.uploadAttachment,
    removeAttachment: memFiles.removeAttachment,
    refreshSessionFiles: memFiles.refreshSessionFiles,
    deleteSessionFile: memFiles.deleteSessionFile,
    downloadSessionFile: memFiles.gallery.downloadSessionFile,
    resolveToolApproval: approvals.resolveToolApproval,
    resolveUserQuestion: approvals.resolveUserQuestion,
    submitFeedback: approvals.submitFeedback,
    deleteFeedback: approvals.deleteFeedback,
    refreshToolApprovalPreferences: approvals.refreshToolApprovalPreferences,
    revokeToolApprovalPreference: approvals.revokeToolApprovalPreference,
    getMemoryOverview: memFiles.getMemoryOverview,
    listMemoryFiles: memFiles.listMemoryFiles,
    readMemoryFile: memFiles.readMemoryFile,
    writeMemoryFile: memFiles.writeMemoryFile,
    deleteMemoryFile: memFiles.deleteMemoryFile,
    simulateStream: previewSim.simulateStream,
    persistentMode,
    persistentThreads: persistent.effectivePersistentPayload.started,
    availablePersistentAgents: persistent.effectivePersistentPayload.available,
    persistentAllowedEnvironments:
      persistent.effectivePersistentPayload.allowedEnvironments,
    persistentCanSwitchEnvironment:
      persistent.effectivePersistentPayload.canSwitchEnvironment,
    persistentComputer: persistent.effectivePersistentPayload.computer,
    persistentLoading: persistent.persistentLoading,
    openingPersistentAgentId: persistent.openingPersistentAgentId,
    computerActionBusy: persistent.computerActionBusy,
    activePersistentThread: persistent.activePersistentThread,
    computerViewerOpen: persistent.computerViewerOpen,
    setComputerViewerOpen: persistent.setComputerViewerOpen,
    themeCssVars: env.cssVars,
    refreshPersistentAgents: persistent.refreshPersistentAgents,
    openPersistentAgent: persistent.openPersistentAgent,
    switchPersistentEnvironment: persistent.switchPersistentEnvironment,
    hidePersistentAgent: persistent.hidePersistentAgent,
    resetPersistentAgent: persistent.resetPersistentAgent,
    wakeComputer: persistent.wakeComputer,
    pauseComputer: persistent.pauseComputer,
    resetComputer: persistent.resetComputer,
    createDisplayTicket: persistent.createDisplayTicket,
    filePreviewUrls: memFiles.gallery.filePreviewUrls,
    filePreviewErrors: memFiles.gallery.filePreviewErrors,
    requestFilePreviewUrl: memFiles.gallery.requestFilePreviewUrl,
    galleryState: memFiles.gallery.galleryState,
    openImageGallery: memFiles.gallery.openImageGallery,
    closeImageGallery: memFiles.gallery.closeImageGallery,
    setGalleryIndex: memFiles.gallery.setGalleryIndex,
    client:
      mode === "live" && env.hasLiveCredentials ? env.clientRef.current : null,
    activeArtifactId: artifacts.activeArtifactId,
    artifactRefreshSignal: artifacts.artifactRefreshSignal,
    artifactOpenSignal: artifacts.artifactOpenSignal,
    openArtifact: artifacts.openArtifact,
    closeArtifact: artifacts.closeArtifact,
    activeDatabaseId: databases.activeDatabaseId,
    activeTableId: databases.activeTableId,
    databaseRefreshSignal: databases.databaseRefreshSignal,
    databaseOpenSignal: databases.databaseOpenSignal,
    openDatabase: databases.openDatabase,
    closeDatabase: databases.closeDatabase,
    sendArtifactCommentsToAgent: p.sendArtifactCommentsToAgent,
    endUserStatus: env.endUserStatus,
    limitError: env.limitError,
    refreshEndUserStatus: env.refreshEndUserStatus,
    renderLimitState: props.renderLimitState,
    onLimitCtaClick: props.onLimitCtaClick,
  };
}
