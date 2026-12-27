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

function isClientInvalidated(client: OrrenRestClient | null | undefined): boolean {
  return Boolean(
    client &&
      typeof client.isAuthInvalidated === "function" &&
      client.isAuthInvalidated()
  );
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

function isAuthInvalidated(
  authIdentityKeyRef: React.MutableRefObject<string | undefined>,
  expectedIdentity: string | undefined,
  capturedClient?: OrrenRestClient | null
): boolean {
  return (
    authIdentityKeyRef.current !== expectedIdentity ||
    isClientInvalidated(capturedClient)
  );
}

async function resolveUploadSessionId(
  params: Pick<
    UseMemoryAndFilesParams,
    | "activeSessionId"
    | "persistentMode"
    | "persistentPayloadRef"
    | "effectiveSelectedAgentId"
    | "clientRef"
    | "sessionEpoch"
    | "setActiveSessionId"
    | "createNewSession"
  > & {
    capturedClient: OrrenRestClient;
    authIdentityKeyRef: React.MutableRefObject<string | undefined>;
    expectedIdentity: string | undefined;
    initialEpoch: number;
  }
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
    if (targetAgent && !isClientInvalidated(params.capturedClient)) {
      const opened = await params.capturedClient.openPersistentAgent(targetAgent);
      if (
        isAuthInvalidated(
          params.authIdentityKeyRef,
          params.expectedIdentity,
          params.capturedClient
        ) ||
        params.sessionEpoch.current !== params.initialEpoch
      ) {
        return null;
      }
      params.setActiveSessionId(opened.session._id);
      return opened.session._id;
    }
    return null;
  }
  const created = await params.createNewSession();
  if (
    isAuthInvalidated(
      params.authIdentityKeyRef,
      params.expectedIdentity,
      params.capturedClient
    )
  ) {
    return null;
  }
  return created ? created._id : null;
}

function useSessionFileDeletion(params: {
  mode: "live" | "preview";
  readOnly: boolean;
  activeSessionId: string | null;
  clientRef: React.MutableRefObject<OrrenRestClient | null>;
  sessionEpoch: React.MutableRefObject<number>;
  authIdentityKeyRef: React.MutableRefObject<string | undefined>;
  setPendingAttachments: React.Dispatch<React.SetStateAction<OrrenUploadedFile[]>>;
  setSessionFiles: React.Dispatch<React.SetStateAction<OrrenUploadedFile[]>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
}) {
  const {
    mode,
    readOnly,
    activeSessionId,
    clientRef,
    sessionEpoch,
    authIdentityKeyRef,
    setPendingAttachments,
    setSessionFiles,
    setError,
  } = params;

  const removeAttachment = useCallback(
    async (fileId: string) => {
      const capturedClient = clientRef.current;
      const expectedIdentity = authIdentityKeyRef.current;
      const initialEpoch = sessionEpoch.current;
      const targetSessionId = activeSessionId;
      setPendingAttachments((prev) => prev.filter((f) => f._id !== fileId));
      setSessionFiles((prev) => prev.filter((f) => f._id !== fileId));
      if (
        mode === "live" &&
        targetSessionId &&
        capturedClient &&
        !isAuthInvalidated(authIdentityKeyRef, expectedIdentity, capturedClient)
      ) {
        try {
          await capturedClient.deleteFile(targetSessionId, fileId);
          if (
            isAuthInvalidated(authIdentityKeyRef, expectedIdentity, capturedClient) ||
            sessionEpoch.current !== initialEpoch
          ) {
            return;
          }
        } catch {
          // ignore cleanup failure
        }
      }
    },
    [
      activeSessionId,
      authIdentityKeyRef,
      clientRef,
      mode,
      sessionEpoch,
      setPendingAttachments,
      setSessionFiles,
    ]
  );

  const deleteSessionFile = useCallback(
    async (fileId: string) => {
      if (readOnly) return;
      const capturedClient = clientRef.current;
      const expectedIdentity = authIdentityKeyRef.current;
      const initialEpoch = sessionEpoch.current;
      const targetSessionId = activeSessionId;
      if (
        mode === "live" &&
        (!targetSessionId ||
          !capturedClient ||
          isAuthInvalidated(authIdentityKeyRef, expectedIdentity, capturedClient))
      ) {
        return;
      }
      setSessionFiles((prev) => prev.filter((f) => f._id !== fileId));
      setPendingAttachments((prev) => prev.filter((f) => f._id !== fileId));
      if (mode === "live" && targetSessionId && capturedClient) {
        try {
          await capturedClient.deleteFile(targetSessionId, fileId);
          if (
            isAuthInvalidated(authIdentityKeyRef, expectedIdentity, capturedClient) ||
            sessionEpoch.current !== initialEpoch
          ) {
            return;
          }
        } catch (err) {
          if (
            isAuthInvalidated(authIdentityKeyRef, expectedIdentity, capturedClient) ||
            sessionEpoch.current !== initialEpoch ||
            isAbortError(err)
          ) {
            return;
          }
          setError(err instanceof Error ? err.message : "Failed to delete file.");
        }
      }
    },
    [
      activeSessionId,
      authIdentityKeyRef,
      clientRef,
      mode,
      readOnly,
      sessionEpoch,
      setError,
      setPendingAttachments,
      setSessionFiles,
    ]
  );

  return { removeAttachment, deleteSessionFile };
}

interface InflightUploadState {
  seq: number;
  targetSessionId: string | null;
  creatingDraft: boolean;
}

function useUploadAttachment(params: {
  mode: "live" | "preview";
  readOnly: boolean;
  persistentMode: boolean;
  allowFileUploads: boolean;
  hasLiveCredentials: boolean;
  activeSessionId: string | null;
  activeSessionIdRef: React.MutableRefObject<string | null>;
  effectiveSelectedAgentId: string | null;
  clientRef: React.MutableRefObject<OrrenRestClient | null>;
  sessionEpoch: React.MutableRefObject<number>;
  authIdentityKeyRef: React.MutableRefObject<string | undefined>;
  uploadReqSeqRef: React.MutableRefObject<number>;
  inflightUploadRef: React.MutableRefObject<InflightUploadState | null>;
  persistentPayloadRef: React.MutableRefObject<OrrenPersistentListPayload | null>;
  gallery: ReturnType<typeof useOrrenImageGallery>;
  setUploadingFile: React.Dispatch<React.SetStateAction<boolean>>;
  setPendingAttachments: React.Dispatch<React.SetStateAction<OrrenUploadedFile[]>>;
  setSessionFiles: React.Dispatch<React.SetStateAction<OrrenUploadedFile[]>>;
  setActiveSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  createNewSession: (overrides?: CreateSessionOverrides) => Promise<OrrenSession | null>;
}) {
  const {
    mode,
    readOnly,
    persistentMode,
    allowFileUploads,
    hasLiveCredentials,
    activeSessionId,
    activeSessionIdRef,
    effectiveSelectedAgentId,
    clientRef,
    sessionEpoch,
    authIdentityKeyRef,
    uploadReqSeqRef,
    inflightUploadRef,
    persistentPayloadRef,
    gallery,
    setUploadingFile,
    setPendingAttachments,
    setSessionFiles,
    setActiveSessionId,
    setError,
    createNewSession,
  } = params;

  return useCallback(
    async (file: File) => {
      if (readOnly || !allowFileUploads) return;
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
      const capturedClient = clientRef.current;
      if (!capturedClient || !hasLiveCredentials || isClientInvalidated(capturedClient)) {
        return;
      }
      const expectedIdentity = authIdentityKeyRef.current;
      const initialEpoch = sessionEpoch.current;
      const hadActiveSession = Boolean(activeSessionId);
      const reqSeq = ++uploadReqSeqRef.current;
      inflightUploadRef.current = {
        seq: reqSeq,
        targetSessionId: activeSessionId,
        creatingDraft: !hadActiveSession,
      };
      let activeEpoch = initialEpoch;
      let sessionResolved = hadActiveSession;
      setUploadingFile(true);
      setError(null);
      try {
        const sessionId = await resolveUploadSessionId({
          activeSessionId,
          persistentMode,
          persistentPayloadRef,
          effectiveSelectedAgentId,
          clientRef,
          sessionEpoch,
          setActiveSessionId,
          createNewSession,
          capturedClient,
          authIdentityKeyRef,
          expectedIdentity,
          initialEpoch,
        });
        if (
          !sessionId ||
          uploadReqSeqRef.current !== reqSeq ||
          isAuthInvalidated(authIdentityKeyRef, expectedIdentity, capturedClient) ||
          ((hadActiveSession || persistentMode) &&
            sessionEpoch.current !== initialEpoch) ||
          (activeSessionIdRef.current !== null &&
            activeSessionIdRef.current !== sessionId)
        ) {
          return;
        }
        sessionResolved = true;
        if (inflightUploadRef.current?.seq === reqSeq) {
          inflightUploadRef.current = {
            seq: reqSeq,
            targetSessionId: sessionId,
            creatingDraft: false,
          };
        }
        activeEpoch =
          hadActiveSession || persistentMode ? initialEpoch : sessionEpoch.current;
        const uploaded = await capturedClient.uploadFile(sessionId, file);
        if (
          uploadReqSeqRef.current !== reqSeq ||
          isAuthInvalidated(authIdentityKeyRef, expectedIdentity, capturedClient) ||
          sessionEpoch.current !== activeEpoch
        ) {
          return;
        }
        gallery.registerLocalPreviewUrl(uploaded._id, file);
        setPendingAttachments((prev) => [...prev, uploaded]);
        setSessionFiles((prev) => [uploaded, ...prev]);
      } catch (err) {
        if (
          uploadReqSeqRef.current !== reqSeq ||
          isAuthInvalidated(authIdentityKeyRef, expectedIdentity, capturedClient) ||
          (sessionResolved && sessionEpoch.current !== activeEpoch) ||
          isAbortError(err)
        ) {
          return;
        }
        setError(err instanceof Error ? err.message : "Failed to upload file.");
      } finally {
        if (inflightUploadRef.current?.seq === reqSeq) {
          inflightUploadRef.current = null;
        }
        if (
          uploadReqSeqRef.current === reqSeq &&
          !isAuthInvalidated(authIdentityKeyRef, expectedIdentity, capturedClient)
        ) {
          setUploadingFile(false);
        }
      }
    },
    [
      activeSessionId,
      activeSessionIdRef,
      allowFileUploads,
      authIdentityKeyRef,
      clientRef,
      createNewSession,
      effectiveSelectedAgentId,
      gallery,
      hasLiveCredentials,
      inflightUploadRef,
      mode,
      persistentMode,
      persistentPayloadRef,
      readOnly,
      sessionEpoch,
      setActiveSessionId,
      setError,
      setPendingAttachments,
      setSessionFiles,
      setUploadingFile,
      uploadReqSeqRef,
    ]
  );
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
  const activeSessionIdRef = useRef<string | null>(activeSessionId);
  activeSessionIdRef.current = activeSessionId;
  const prevActiveSessionIdRef = useRef<string | null>(activeSessionId);
  const uploadReqSeqRef = useRef(0);
  const inflightUploadRef = useRef<InflightUploadState | null>(null);

  useEffect(() => {
    if (prevAuthIdentityKeyRef.current === authIdentityKey) return;
    prevAuthIdentityKeyRef.current = authIdentityKey;
    uploadReqSeqRef.current += 1;
    inflightUploadRef.current = null;
    setSessionFiles([]);
    setPendingAttachments([]);
    setUploadingFile(false);
  }, [authIdentityKey, setPendingAttachments, setSessionFiles]);

  useEffect(() => {
    const prevSessionId = prevActiveSessionIdRef.current;
    prevActiveSessionIdRef.current = activeSessionId;
    if (prevSessionId === activeSessionId) return;

    const inflight = inflightUploadRef.current;
    if (
      inflight &&
      prevSessionId === null &&
      activeSessionId !== null &&
      (inflight.creatingDraft || inflight.targetSessionId === activeSessionId)
    ) {
      inflight.targetSessionId = activeSessionId;
      return;
    }

    if (!inflight || inflight.targetSessionId !== activeSessionId) {
      uploadReqSeqRef.current += 1;
      inflightUploadRef.current = null;
      setUploadingFile(false);
    }
  }, [activeSessionId]);

  const loadGalleryFile = useCallback(
    async (fileId: string) => {
      const capturedClient = clientRef.current;
      if (!activeSessionId || !capturedClient || isClientInvalidated(capturedClient)) {
        return null;
      }
      return capturedClient.downloadFileBlob(activeSessionId, fileId);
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
      const capturedClient = clientRef.current;
      if (
        mode !== "live" ||
        !capturedClient ||
        !hasLiveCredentials ||
        isClientInvalidated(capturedClient)
      ) {
        setSessionFiles([]);
        return;
      }
      const initialEpoch = sessionEpoch.current;
      const expectedIdentity = authIdentityKeyRef.current;
      try {
        const res = await capturedClient.listFiles(sessionId);
        if (
          sessionEpoch.current !== initialEpoch ||
          isAuthInvalidated(authIdentityKeyRef, expectedIdentity, capturedClient)
        ) {
          return;
        }
        setSessionFiles(res.files ?? []);
      } catch {
        if (
          sessionEpoch.current !== initialEpoch ||
          isAuthInvalidated(authIdentityKeyRef, expectedIdentity, capturedClient)
        ) {
          return;
        }
        setSessionFiles([]);
      }
    },
    [clientRef, hasLiveCredentials, mode, sessionEpoch, setSessionFiles]
  );

  const uploadAttachment = useUploadAttachment({
    mode,
    readOnly,
    persistentMode,
    allowFileUploads: config.behavior.allowFileUploads,
    hasLiveCredentials,
    activeSessionId,
    activeSessionIdRef,
    effectiveSelectedAgentId,
    clientRef,
    sessionEpoch,
    authIdentityKeyRef,
    uploadReqSeqRef,
    inflightUploadRef,
    persistentPayloadRef,
    gallery,
    setUploadingFile,
    setPendingAttachments,
    setSessionFiles,
    setActiveSessionId,
    setError,
    createNewSession,
  });

  const { removeAttachment, deleteSessionFile } = useSessionFileDeletion({
    mode,
    readOnly,
    activeSessionId,
    clientRef,
    sessionEpoch,
    authIdentityKeyRef,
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
