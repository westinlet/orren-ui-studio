import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useOrren } from "../../context/orren-provider";
import type { OrrenFileAttachment } from "../../types";

function isImageAttachment(att: OrrenFileAttachment): boolean {
  if (att.mimeType?.startsWith("image/")) return true;
  return /\.(png|jpe?g|webp|gif|heic|heif)$/i.test(att.filename);
}

function isClientAuthInvalidated(client: {
  isAuthInvalidated?: () => boolean;
}): boolean {
  return (
    typeof client.isAuthInvalidated === "function" &&
    client.isAuthInvalidated()
  );
}

function AuthenticatedImage({
  sessionId,
  fileId,
  localUri,
  style,
  resizeMode = "cover",
}: {
  sessionId?: string;
  fileId: string;
  localUri?: string;
  style: Record<string, unknown>;
  resizeMode?: "cover" | "contain";
}) {
  const { client, theme, authIdentityKey, designPreview } = useOrren();
  const [source, setSource] = useState<{
    uri: string;
    headers?: Record<string, string>;
  } | null>(localUri ? { uri: localUri } : null);
  const retriedRef = useRef(false);
  const reqSeqRef = useRef(0);
  const designPreviewRef = useRef(designPreview);
  designPreviewRef.current = designPreview;

  useEffect(() => {
    const seq = ++reqSeqRef.current;
    let cancelled = false;
    retriedRef.current = false;
    if (localUri) {
      setSource({ uri: localUri });
      return () => {
        cancelled = true;
        reqSeqRef.current += 1;
      };
    }
    setSource(null);
    if (designPreview || !sessionId || isClientAuthInvalidated(client)) {
      return () => {
        cancelled = true;
        reqSeqRef.current += 1;
      };
    }
    const capturedClient = client;
    capturedClient
      .getAuthenticatedImageSource(sessionId, fileId)
      .then((src) => {
        if (
          !cancelled &&
          reqSeqRef.current === seq &&
          !designPreviewRef.current &&
          !isClientAuthInvalidated(capturedClient)
        ) {
          setSource(src);
        }
      })
      .catch(() => {
        // ignore
      });
    return () => {
      cancelled = true;
      reqSeqRef.current += 1;
    };
  }, [authIdentityKey, client, designPreview, fileId, localUri, sessionId]);

  const handleImageError = () => {
    if (
      retriedRef.current ||
      localUri ||
      designPreview ||
      !sessionId ||
      isClientAuthInvalidated(client)
    ) {
      return;
    }
    retriedRef.current = true;
    const seq = ++reqSeqRef.current;
    const capturedClient = client;
    capturedClient
      .getAuthenticatedImageSource(sessionId, fileId)
      .then((freshSrc) => {
        if (
          reqSeqRef.current === seq &&
          !designPreviewRef.current &&
          !isClientAuthInvalidated(capturedClient)
        ) {
          setSource(freshSrc);
        }
      })
      .catch(() => {
        // ignore
      });
  };

  if (!source) {
    return (
      <View
        style={[
          style,
          {
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: theme.colors.surface,
          },
        ]}
      >
        <ActivityIndicator size="small" color={theme.colors.mutedText} />
      </View>
    );
  }

  return (
    <Image
      source={source}
      style={style}
      resizeMode={resizeMode}
      onError={handleImageError}
    />
  );
}

export function OrrenMessageAttachments({
  attachments,
  sessionId,
}: {
  attachments: OrrenFileAttachment[];
  sessionId?: string;
}) {
  const { config, theme, openGallery } = useOrren();
  if (!attachments.length) return null;

  const display = config.layout.imageAttachmentDisplay ?? "inline";
  const imageItems = attachments.filter(isImageAttachment);
  const nonImageItems = attachments.filter((a) => !isImageAttachment(a));

  const openAt = (fileId: string) => {
    const idx = Math.max(
      0,
      imageItems.findIndex((i) => i.fileId === fileId)
    );
    openGallery({
      images: imageItems.map((img) => ({
        fileId: img.fileId,
        filename: img.filename,
        localUri: img.localUri,
        sessionId,
      })),
      initialIndex: idx,
    });
  };

  return (
    <View style={{ gap: 6 }}>
      {imageItems.length > 0 && display === "thumbnails" ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {imageItems.map((img) => (
            <Pressable
              key={img.fileId}
              onPress={() => openAt(img.fileId)}
              style={{
                borderRadius: theme.radiusSm,
                overflow: "hidden",
                borderWidth: 1,
                borderColor: theme.colors.border,
              }}
            >
              <AuthenticatedImage
                sessionId={sessionId}
                fileId={img.fileId}
                localUri={img.localUri}
                style={{ width: 96, height: 96 }}
              />
            </Pressable>
          ))}
        </View>
      ) : (
        imageItems.length > 0 && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {imageItems.map((img) => (
              <Pressable
                key={img.fileId}
                onPress={() => openAt(img.fileId)}
                style={{
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface,
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                }}
              >
                <Text
                  numberOfLines={1}
                  style={{ fontSize: 12, color: theme.colors.text, maxWidth: 180 }}
                >
                  {img.filename}
                </Text>
              </Pressable>
            ))}
          </View>
        )
      )}

      {nonImageItems.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {nonImageItems.map((file) => (
            <View
              key={file.fileId}
              style={{
                borderRadius: 999,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface,
                paddingHorizontal: 10,
                paddingVertical: 5,
              }}
            >
              <Text
                numberOfLines={1}
                style={{ fontSize: 12, color: theme.colors.text, maxWidth: 180 }}
              >
                {file.filename}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

export function OrrenImageGallery() {
  const {
    gallery,
    closeGallery,
    client,
    adapters,
    theme,
    designPreview,
    authIdentityKey,
  } = useOrren();
  const [index, setIndex] = useState(0);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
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
    if (gallery) setIndex(gallery.initialIndex);
  }, [gallery]);

  if (!gallery || gallery.images.length === 0) return null;
  const current = gallery.images[index] ?? gallery.images[0];

  const handleDownload = async () => {
    const onDownloadFile = adapters.onDownloadFile;
    if (
      designPreviewRef.current ||
      !current.sessionId ||
      !onDownloadFile ||
      isClientAuthInvalidated(client)
    ) {
      return;
    }
    const capturedClient = client;
    const capturedIdentity = authIdentityKeyRef.current;
    const capturedSessionId = current.sessionId;
    const capturedFileId = current.fileId;
    const capturedFilename = current.filename;
    const isStale = () =>
      !isMountedRef.current ||
      designPreviewRef.current ||
      clientRef.current !== capturedClient ||
      authIdentityKeyRef.current !== capturedIdentity ||
      isClientAuthInvalidated(capturedClient);
    try {
      const src = await capturedClient.getAuthenticatedImageSource(
        capturedSessionId,
        capturedFileId
      );
      if (isStale()) return;
      await onDownloadFile({
        fileId: capturedFileId,
        filename: capturedFilename,
        url: src.uri,
        headers: src.headers,
      });
    } catch {
      // Prevent unhandled promise rejection on failed, aborted, or stale downloads
    }
  };

  return (
    <Modal
      visible
      transparent={false}
      animationType="fade"
      onRequestClose={closeGallery}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: "#09090b" }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 16,
            paddingVertical: 12,
          }}
        >
          <Text
            numberOfLines={1}
            style={{ color: "#f4f4f5", fontSize: 14, fontWeight: "600", flex: 1 }}
          >
            {current.filename} ({index + 1}/{gallery.images.length})
          </Text>
          <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            {adapters.onDownloadFile && current.sessionId && (
              <Pressable onPress={() => void handleDownload()}>
                <Text style={{ color: "#a5b4fc", fontSize: 13.5, fontWeight: "600" }}>
                  Download
                </Text>
              </Pressable>
            )}
            <Pressable onPress={closeGallery}>
              <Text style={{ color: "#ffffff", fontSize: 14, fontWeight: "700" }}>
                Close
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 16 }}>
          <AuthenticatedImage
            sessionId={current.sessionId}
            fileId={current.fileId}
            localUri={current.localUri}
            style={{ width: "100%", height: "100%" }}
            resizeMode="contain"
          />
        </View>

        {gallery.images.length > 1 && (
          <View style={{ padding: 12, gap: 10 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Pressable
                disabled={index <= 0}
                onPress={() => setIndex((i) => Math.max(0, i - 1))}
                style={{ opacity: index <= 0 ? 0.35 : 1, padding: 8 }}
              >
                <Text style={{ color: "#ffffff", fontWeight: "600" }}>Previous</Text>
              </Pressable>
              <Pressable
                disabled={index >= gallery.images.length - 1}
                onPress={() =>
                  setIndex((i) => Math.min(gallery.images.length - 1, i + 1))
                }
                style={{
                  opacity: index >= gallery.images.length - 1 ? 0.35 : 1,
                  padding: 8,
                }}
              >
                <Text style={{ color: "#ffffff", fontWeight: "600" }}>Next</Text>
              </Pressable>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {gallery.images.map((img, i) => (
                  <Pressable
                    key={img.fileId}
                    onPress={() => setIndex(i)}
                    style={{
                      borderWidth: 2,
                      borderColor:
                        i === index ? theme.colors.primary : "transparent",
                      borderRadius: 6,
                      overflow: "hidden",
                    }}
                  >
                    <AuthenticatedImage
                      sessionId={img.sessionId}
                      fileId={img.fileId}
                      localUri={img.localUri}
                      style={{ width: 52, height: 52 }}
                    />
                  </Pressable>
                ))}
              </View>
            </ScrollView>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}
