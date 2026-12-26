import { useCallback, useEffect, useRef, useState } from "react";
import type { CreateSessionOverrides, OrrenRestClient } from "../../client/orren-client";
import type {
  OrrenEmbedConfig,
  OrrenMemoryFileContent,
  OrrenMemoryFileList,
  OrrenMemoryOverview,
  OrrenMemoryScope,
  OrrenPersistentListPayload,
  OrrenSession,
  OrrenUploadedFile,
} from "../../types";
import { useOrrenImageGallery } from "../orren-image-gallery";

export interface UseMemoryAndFilesParams {
  mode: "live" | "preview";
  readOnly: boolean;
  persistentMode: boolean;
  authIdentityKey?: string;
  config: OrrenEmbedConfig;
  hasLiveCredentials: boolean;
  activeSessionId: string | null;
  effectiveSelectedAgentId: string | null;
  resolvedAgentName: string;
  clientRef: React.MutableRefObject<OrrenRestClient | null>;
  sessionEpoch: React.MutableRefObject<number>;
  persistentPayloadRef: React.MutableRefObject<OrrenPersistentListPayload | null>;
  pendingAttachments: OrrenUploadedFile[];
  setPendingAttachments: React.Dispatch<React.SetStateAction<OrrenUploadedFile[]>>;
  sessionFiles: OrrenUploadedFile[];
  setSessionFiles: React.Dispatch<React.SetStateAction<OrrenUploadedFile[]>>;
  setActiveSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  createNewSession: (overrides?: CreateSessionOverrides) => Promise<OrrenSession | null>;
  onGalleryOpenChange?: (open: boolean) => void;
}

function useMemoryApi(
  mode: "live" | "preview",
  effectiveSelectedAgentId: string | null,
  resolvedAgentName: string,
  clientRef: React.MutableRefObject<OrrenRestClient | null>
) {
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
      ["MEMORY.md", "# Agent Notes\n\n- Working on Q4 onboarding redesign.\n"],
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
            agentName: resolvedAgentName,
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
    if (!client) throw new Error("Memory client is not initialized.");
    return client.getMemoryOverview();
  }, [clientRef, effectiveSelectedAgentId, mode, resolvedAgentName]);

  const listMemoryFiles = useCallback(
    async (scope: OrrenMemoryScope, agentId?: string): Promise<OrrenMemoryFileList> => {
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
    [clientRef, mode]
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
    [clientRef, mode]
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
        const usedBytes = Array.from(map.values()).reduce((s, c) => s + c.length, 0);
        return {
          scope: payload.scope,
          agentId:
            payload.scope === "agent" ? payload.agentId ?? "preview-agent" : null,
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
    [clientRef, mode]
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
          const bytes = Array.from(map.values()).reduce((s, c) => s + c.length, 0);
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
    [clientRef, mode]
  );

  return {
    getMemoryOverview,
    listMemoryFiles,
    readMemoryFile,
    writeMemoryFile,
    deleteMemoryFile,
  };
}

async function resolveUploadSessionId(
  params: Pick<
    UseMemoryAndFilesParams,
    | "activeSessionId"
    | "persistentMode"
    | "persistentPayloadRef"
    | "effectiveSelectedAgentId"
    | "clientRef"
    | "setActiveSessionId"
    | "createNewSession"
  >
): Promise<string | null> {
  if (params.activeSessionId) return params.activeSessionId;
  if (params.persistentMode) {
    const startedList = params.persistentPayloadRef.current?.started ?? [];
    const targetAgent = params.effectiveSelectedAgentId ?? startedList[0]?.agentId;
    const existingThread = startedList.find((t) => t.agentId === targetAgent);
    if (existingThread) {
      params.setActiveSessionId(existingThread.sessionId);
      return existingThread.sessionId;
    }
    if (targetAgent && params.clientRef.current) {
      const opened = await params.clientRef.current.openPersistentAgent(targetAgent);
      params.setActiveSessionId(opened.session._id);
      return opened.session._id;
    }
    return null;
  }
  const created = await params.createNewSession();
  return created ? created._id : null;
}

function useSessionFileDeletion(params: {
  mode: "live" | "preview";
  readOnly: boolean;
  activeSessionId: string | null;
  clientRef: React.MutableRefObject<OrrenRestClient | null>;
  setPendingAttachments: React.Dispatch<React.SetStateAction<OrrenUploadedFile[]>>;
  setSessionFiles: React.Dispatch<React.SetStateAction<OrrenUploadedFile[]>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
}) {
  const {
    mode,
    readOnly,
    activeSessionId,
    clientRef,
    setPendingAttachments,
    setSessionFiles,
    setError,
  } = params;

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
    [activeSessionId, clientRef, mode, setPendingAttachments, setSessionFiles]
  );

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
    [activeSessionId, clientRef, mode, readOnly, setError, setPendingAttachments, setSessionFiles]
  );

  return { removeAttachment, deleteSessionFile };
}

export function useMemoryAndFiles(params: UseMemoryAndFilesParams) {
  const {
    mode,
    readOnly,
    persistentMode,
    authIdentityKey,
    config,
    hasLiveCredentials,
    activeSessionId,
    effectiveSelectedAgentId,
    resolvedAgentName,
    clientRef,
    sessionEpoch,
    persistentPayloadRef,
    setPendingAttachments,
    setSessionFiles,
    setActiveSessionId,
    setError,
    createNewSession,
    onGalleryOpenChange,
  } = params;

  const [uploadingFile, setUploadingFile] = useState(false);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const prevAuthIdentityKeyRef = useRef(authIdentityKey);

  useEffect(() => {
    if (prevAuthIdentityKeyRef.current === authIdentityKey) return;
    prevAuthIdentityKeyRef.current = authIdentityKey;
    setSessionFiles([]);
    setPendingAttachments([]);
    setUploadingFile(false);
  }, [authIdentityKey, setPendingAttachments, setSessionFiles]);

  const loadGalleryFile = useCallback(
    async (fileId: string) => {
      if (!activeSessionId || !clientRef.current) return null;
      return clientRef.current.downloadFileBlob(activeSessionId, fileId);
    },
    [activeSessionId, clientRef]
  );

  const gallery = useOrrenImageGallery(
    activeSessionId,
    mode === "live" && hasLiveCredentials ? loadGalleryFile : null,
    setError,
    authIdentityKey
  );

  useEffect(() => {
    onGalleryOpenChange?.(Boolean(gallery.galleryState));
  }, [gallery.galleryState, onGalleryOpenChange]);

  const refreshSessionFilesFor = useCallback(
    async (sessionId: string) => {
      if (mode !== "live" || !clientRef.current || !hasLiveCredentials) {
        setSessionFiles([]);
        return;
      }
      const capturedEpoch = sessionEpoch.current;
      const capturedAuthKey = authIdentityKeyRef.current;
      try {
        const res = await clientRef.current.listFiles(sessionId);
        if (
          sessionEpoch.current !== capturedEpoch ||
          authIdentityKeyRef.current !== capturedAuthKey
        ) {
          return;
        }
        setSessionFiles(res.files ?? []);
      } catch {
        if (
          sessionEpoch.current !== capturedEpoch ||
          authIdentityKeyRef.current !== capturedAuthKey
        ) {
          return;
        }
        setSessionFiles([]);
      }
    },
    [clientRef, hasLiveCredentials, mode, sessionEpoch, setSessionFiles]
  );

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
        gallery.registerLocalPreviewUrl(fakeId, file);
        setPendingAttachments((prev) => [...prev, fake]);
        setSessionFiles((prev) => [fake, ...prev]);
        return;
      }
      if (!clientRef.current || !hasLiveCredentials) return;
      const capturedAuthKey = authIdentityKeyRef.current;
      setUploadingFile(true);
      setError(null);
      try {
        const sessionId = await resolveUploadSessionId({
          activeSessionId,
          persistentMode,
          persistentPayloadRef,
          effectiveSelectedAgentId,
          clientRef,
          setActiveSessionId,
          createNewSession,
        });
        if (!sessionId || authIdentityKeyRef.current !== capturedAuthKey) return;
        const uploaded = await clientRef.current.uploadFile(sessionId, file);
        if (authIdentityKeyRef.current !== capturedAuthKey) return;
        gallery.registerLocalPreviewUrl(uploaded._id, file);
        setPendingAttachments((prev) => [...prev, uploaded]);
        setSessionFiles((prev) => [uploaded, ...prev]);
      } catch (err) {
        if (authIdentityKeyRef.current !== capturedAuthKey) return;
        setError(err instanceof Error ? err.message : "Failed to upload file.");
      } finally {
        if (authIdentityKeyRef.current === capturedAuthKey) {
          setUploadingFile(false);
        }
      }
    },
    [
      activeSessionId,
      clientRef,
      config.behavior.allowFileUploads,
      createNewSession,
      effectiveSelectedAgentId,
      gallery,
      hasLiveCredentials,
      mode,
      persistentMode,
      persistentPayloadRef,
      readOnly,
      setActiveSessionId,
      setError,
      setPendingAttachments,
      setSessionFiles,
    ]
  );

  const { removeAttachment, deleteSessionFile } = useSessionFileDeletion({
    mode,
    readOnly,
    activeSessionId,
    clientRef,
    setPendingAttachments,
    setSessionFiles,
    setError,
  });

  const refreshSessionFiles = useCallback(async () => {
    if (!activeSessionId) return;
    await refreshSessionFilesFor(activeSessionId);
  }, [activeSessionId, refreshSessionFilesFor]);

  const memoryApi = useMemoryApi(
    mode,
    effectiveSelectedAgentId,
    resolvedAgentName,
    clientRef
  );

  return {
    gallery,
    uploadingFile,
    refreshSessionFilesFor,
    uploadAttachment,
    removeAttachment,
    refreshSessionFiles,
    deleteSessionFile,
    ...memoryApi,
  };
}
