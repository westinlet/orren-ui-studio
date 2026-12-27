import React, { useEffect, useRef } from "react";
import {
  FlatList,
  Modal,
  Pressable,
  SafeAreaView,
  Text,
  View,
} from "react-native";
import { useOrren } from "../../context/orren-provider";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isClientAuthInvalidated(client: {
  isAuthInvalidated?: () => boolean;
}): boolean {
  return (
    typeof client.isAuthInvalidated === "function" &&
    client.isAuthInvalidated()
  );
}

export function OrrenSessionFiles() {
  const {
    filesModalOpen,
    setFilesModalOpen,
    sessionFiles,
    refreshSessionFiles,
    deleteSessionFile,
    activeSessionId,
    authIdentityKey,
    designPreview,
    client,
    adapters,
    readOnly,
    theme,
  } = useOrren();

  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const activeSessionIdRef = useRef(activeSessionId);
  activeSessionIdRef.current = activeSessionId;
  const designPreviewRef = useRef(designPreview);
  designPreviewRef.current = designPreview;
  const clientRef = useRef(client);
  clientRef.current = client;
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (
      filesModalOpen &&
      activeSessionId &&
      !designPreview &&
      !isClientAuthInvalidated(client)
    ) {
      void refreshSessionFiles();
    }
  }, [activeSessionId, client, designPreview, filesModalOpen, refreshSessionFiles]);

  const handleOpenFile = async (fileId: string, filename: string) => {
    const capturedSessionId = activeSessionIdRef.current;
    const capturedClient = clientRef.current;
    const onDownloadFile = adapters.onDownloadFile;
    if (
      designPreviewRef.current ||
      !capturedSessionId ||
      !onDownloadFile ||
      isClientAuthInvalidated(capturedClient)
    ) {
      return;
    }
    const capturedIdentity = authIdentityKeyRef.current;
    const isStale = () =>
      !isMountedRef.current ||
      designPreviewRef.current ||
      clientRef.current !== capturedClient ||
      authIdentityKeyRef.current !== capturedIdentity ||
      activeSessionIdRef.current !== capturedSessionId ||
      isClientAuthInvalidated(capturedClient);
    try {
      const src = await capturedClient.getAuthenticatedImageSource(
        capturedSessionId,
        fileId
      );
      if (isStale()) return;
      await onDownloadFile({
        fileId,
        filename,
        url: src.uri,
        headers: src.headers,
      });
    } catch {
      // Prevent unhandled promise rejection on failed, aborted, or stale downloads
    }
  };

  return (
    <Modal
      visible={filesModalOpen}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={() => setFilesModalOpen(false)}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 16,
            paddingVertical: 14,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.border,
          }}
        >
          <Text style={{ fontSize: 16, fontWeight: "700", color: theme.colors.text }}>
            Session Files
          </Text>
          <Pressable onPress={() => setFilesModalOpen(false)}>
            <Text style={{ fontSize: 14, fontWeight: "600", color: theme.colors.primary }}>
              Done
            </Text>
          </Pressable>
        </View>

        <FlatList
          data={sessionFiles}
          keyExtractor={(item) => item._id}
          contentContainerStyle={{ padding: 16, gap: 10 }}
          ListEmptyComponent={
            <Text style={{ color: theme.colors.mutedText, textAlign: "center", marginTop: 32 }}>
              No files uploaded in this session yet.
            </Text>
          }
          renderItem={({ item }) => (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                padding: 12,
                borderRadius: theme.radiusSm,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface,
                gap: 12,
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text
                  numberOfLines={1}
                  style={{ fontSize: 14, fontWeight: "600", color: theme.colors.text }}
                >
                  {item.filename}
                </Text>
                <Text style={{ fontSize: 12, color: theme.colors.mutedText }}>
                  {formatBytes(item.sizeBytes)} · {item.mimeType}
                </Text>
              </View>
              <View style={{ flexDirection: "row", gap: 10 }}>
                {adapters.onDownloadFile && activeSessionId && (
                  <Pressable
                    onPress={() => {
                      void handleOpenFile(item._id, item.filename);
                    }}
                  >
                    <Text style={{ fontSize: 12.5, fontWeight: "600", color: theme.colors.primary }}>
                      Open
                    </Text>
                  </Pressable>
                )}
                {!readOnly && (
                  <Pressable onPress={() => void deleteSessionFile(item._id)}>
                    <Text style={{ fontSize: 12.5, fontWeight: "600", color: "#ef4444" }}>
                      Delete
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}
