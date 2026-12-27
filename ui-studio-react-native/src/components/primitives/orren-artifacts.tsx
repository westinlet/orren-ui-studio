import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { OrrenNativeClient } from "../../client/orren-native-client";
import { useOptionalOrren } from "../../context/orren-context";
import type {
  OrrenArtifactCardPayload,
  OrrenArtifactDetail,
  OrrenArtifactWorkspace,
} from "../../types";
import { OrrenMarkdown } from "./orren-markdown";

export interface OrrenArtifactCardProps {
  artifact: OrrenArtifactCardPayload;
  onPress?: (artifactId: string) => void;
}

export function OrrenArtifactCard({ artifact, onPress }: OrrenArtifactCardProps) {
  return (
    <Pressable
      onPress={() => onPress?.(artifact.artifactId)}
      style={styles.card}
    >
      <Text style={styles.cardBadge}>
        {artifact.artifactType === "image" ? "IMAGE" : "PAGE"} · v{artifact.revision}
      </Text>
      <Text style={styles.cardTitle} numberOfLines={1}>
        {artifact.title}
      </Text>
      <Text style={styles.cardPath} numberOfLines={1}>
        {artifact.path}
      </Text>
    </Pressable>
  );
}

export interface OrrenArtifactViewerProps {
  artifactId: string;
  client: OrrenNativeClient;
  authIdentityKey?: string;
  onClose?: () => void;
}

function ArtifactCommentsSection({
  comments,
  commentText,
  submitting,
  onChangeCommentText,
  onSubmitComment,
}: {
  comments: OrrenArtifactDetail["comments"];
  commentText: string;
  submitting?: boolean;
  onChangeCommentText: (text: string) => void;
  onSubmitComment: () => void;
}) {
  const roots = comments.filter((c) => !c.parentCommentId);
  return (
    <View style={styles.commentsSection}>
      <Text style={styles.sectionTitle}>Comments ({roots.length})</Text>
      {roots.map((c) => (
        <View key={c._id} style={styles.commentBox}>
          <Text style={styles.commentAuthor}>
            {c.authorName} · {c.status}
          </Text>
          {c.anchor?.quotedText ? (
            <Text style={styles.quote}>“{c.anchor.quotedText}”</Text>
          ) : null}
          <Text style={styles.commentBody}>{c.body}</Text>
        </View>
      ))}
      <View style={styles.commentRow}>
        <TextInput
          value={commentText}
          onChangeText={onChangeCommentText}
          placeholder="Add review comment…"
          style={styles.input}
        />
        <Pressable onPress={onSubmitComment} style={styles.btn}>
          <Text style={styles.btnText}>{submitting ? "Sending…" : "Send"}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function isClientAuthInvalidated(client: OrrenNativeClient): boolean {
  return (
    typeof client.isAuthInvalidated === "function" &&
    client.isAuthInvalidated()
  );
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof Error && err.name === "AbortError") ||
    (typeof err === "object" &&
      err !== null &&
      "name" in err &&
      (err as { name?: unknown }).name === "AbortError")
  );
}

function useArtifactViewerMutations(params: {
  artifact: OrrenArtifactDetail | null;
  canEdit: boolean;
  draft: string;
  commentText: string;
  client: OrrenNativeClient;
  designPreviewRef: React.MutableRefObject<boolean>;
  mutationSeqRef: React.MutableRefObject<number>;
  loadedArtifactIdRef: React.MutableRefObject<string | null>;
  authIdentityKeyRef: React.MutableRefObject<string>;
  setSaving: React.Dispatch<React.SetStateAction<boolean>>;
  setSubmitting: React.Dispatch<React.SetStateAction<boolean>>;
  setEditing: React.Dispatch<React.SetStateAction<boolean>>;
  setCommentText: React.Dispatch<React.SetStateAction<string>>;
  setErrorMsg: React.Dispatch<React.SetStateAction<string | null>>;
  load: (options?: { forceResetDraft?: boolean }) => Promise<void>;
}) {
  const {
    artifact,
    canEdit,
    draft,
    commentText,
    client,
    designPreviewRef,
    mutationSeqRef,
    loadedArtifactIdRef,
    authIdentityKeyRef,
    setSaving,
    setSubmitting,
    setEditing,
    setCommentText,
    setErrorMsg,
    load,
  } = params;

  const handleSave = async () => {
    if (
      !artifact ||
      !canEdit ||
      designPreviewRef.current ||
      isClientAuthInvalidated(client)
    ) {
      return;
    }
    const seq = ++mutationSeqRef.current;
    const capturedArtifactId = artifact._id;
    const expectedIdentity = authIdentityKeyRef.current;
    const isMatchingAttempt = () =>
      mutationSeqRef.current === seq &&
      loadedArtifactIdRef.current === capturedArtifactId &&
      authIdentityKeyRef.current === expectedIdentity;
    const isCurrent = () =>
      isMatchingAttempt() &&
      !designPreviewRef.current &&
      !isClientAuthInvalidated(client);
    setSaving(true);
    setSubmitting(false);
    setErrorMsg(null);
    try {
      const res = await client.editArtifactPage(capturedArtifactId, {
        baseRevision: artifact.revision,
        content: draft,
      });
      if (!isCurrent()) return;
      if (res.conflict || res.ok === false) {
        setErrorMsg(
          "This artifact was modified elsewhere. Reload to view the latest revision before saving."
        );
        return;
      }
      setEditing(false);
      await load({ forceResetDraft: true });
    } catch (err) {
      if (!isCurrent() || isAbortError(err)) return;
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to save artifact changes."
      );
    } finally {
      if (isMatchingAttempt()) {
        setSaving(false);
      }
    }
  };

  const handleComment = async () => {
    if (
      !artifact ||
      !commentText.trim() ||
      designPreviewRef.current ||
      isClientAuthInvalidated(client)
    ) {
      return;
    }
    const seq = ++mutationSeqRef.current;
    const capturedArtifactId = artifact._id;
    const expectedIdentity = authIdentityKeyRef.current;
    const isMatchingAttempt = () =>
      mutationSeqRef.current === seq &&
      loadedArtifactIdRef.current === capturedArtifactId &&
      authIdentityKeyRef.current === expectedIdentity;
    const isCurrent = () =>
      isMatchingAttempt() &&
      !designPreviewRef.current &&
      !isClientAuthInvalidated(client);
    setSubmitting(true);
    setSaving(false);
    setErrorMsg(null);
    try {
      await client.createArtifactComment(capturedArtifactId, {
        body: commentText.trim(),
      });
      if (!isCurrent()) return;
      setCommentText("");
      await load();
    } catch (err) {
      if (!isCurrent() || isAbortError(err)) return;
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to post comment."
      );
    } finally {
      if (isMatchingAttempt()) {
        setSubmitting(false);
      }
    }
  };

  return { handleSave, handleComment };
}

function useArtifactViewerState(
  artifactId: string,
  client: OrrenNativeClient,
  authIdentityKey: string,
  designPreview: boolean
) {
  const [artifact, setArtifact] = useState<OrrenArtifactDetail | null>(null);
  const [loading, setLoading] = useState(
    () => !designPreview && !isClientAuthInvalidated(client)
  );
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const loadEpochRef = useRef(0);
  const mutationSeqRef = useRef(0);
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const loadedArtifactIdRef = useRef<string | null>(null);
  const prevIdentityRef = useRef(authIdentityKey);
  const prevArtifactIdRef = useRef(artifactId);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const designPreviewRef = useRef(designPreview);
  designPreviewRef.current = designPreview;

  useEffect(() => {
    if (prevIdentityRef.current === authIdentityKey) return;
    prevIdentityRef.current = authIdentityKey;
    loadEpochRef.current += 1;
    mutationSeqRef.current += 1;
    loadedArtifactIdRef.current = null;
    setArtifact(null);
    setEditing(false);
    setSaving(false);
    setSubmitting(false);
    setDraft("");
    setCommentText("");
    setErrorMsg(null);
    setLoading(!designPreviewRef.current && !isClientAuthInvalidated(client));
  }, [authIdentityKey, client]);

  useEffect(() => {
    if (prevArtifactIdRef.current === artifactId) return;
    prevArtifactIdRef.current = artifactId;
    mutationSeqRef.current += 1;
    loadedArtifactIdRef.current = null;
    setSaving(false);
    setSubmitting(false);
    setCommentText("");
    setErrorMsg(null);
  }, [artifactId]);

  const load = useCallback(
    async (options?: { forceResetDraft?: boolean }) => {
      if (designPreview || isClientAuthInvalidated(client)) {
        setLoading(false);
        return;
      }
      const epoch = ++loadEpochRef.current;
      const expectedIdentity = authIdentityKeyRef.current;
      const switchingArtifact = loadedArtifactIdRef.current !== artifactId;
      if (switchingArtifact) {
        setArtifact(null);
        setEditing(false);
        setDraft("");
      }
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await client.getArtifact(artifactId);
        if (
          loadEpochRef.current !== epoch ||
          expectedIdentity !== authIdentityKeyRef.current ||
          designPreviewRef.current ||
          isClientAuthInvalidated(client)
        ) {
          return;
        }
        loadedArtifactIdRef.current = artifactId;
        setArtifact(res.artifact);
        if (switchingArtifact || options?.forceResetDraft || !editingRef.current) {
          setDraft(res.artifact.markdown ?? "");
        }
      } catch (err) {
        if (
          loadEpochRef.current !== epoch ||
          expectedIdentity !== authIdentityKeyRef.current ||
          designPreviewRef.current ||
          isClientAuthInvalidated(client) ||
          isAbortError(err)
        ) {
          return;
        }
        setErrorMsg(
          err instanceof Error ? err.message : "Failed to load artifact."
        );
      } finally {
        if (
          loadEpochRef.current === epoch &&
          expectedIdentity === authIdentityKeyRef.current
        ) {
          setLoading(false);
        }
      }
    },
    [artifactId, client, designPreview]
  );

  useEffect(() => {
    void load({ forceResetDraft: true });
    return () => {
      loadEpochRef.current += 1;
      mutationSeqRef.current += 1;
    };
  }, [authIdentityKey, load]);

  const canEdit =
    artifact?.effectiveRole === "owner" || artifact?.effectiveRole === "editor";

  const { handleSave, handleComment } = useArtifactViewerMutations({
    artifact,
    canEdit,
    draft,
    commentText,
    client,
    designPreviewRef,
    mutationSeqRef,
    loadedArtifactIdRef,
    authIdentityKeyRef,
    setSaving,
    setSubmitting,
    setEditing,
    setCommentText,
    setErrorMsg,
    load,
  });

  return {
    artifact,
    loading,
    editing,
    setEditing,
    draft,
    setDraft,
    saving,
    submitting,
    commentText,
    setCommentText,
    errorMsg,
    canEdit,
    handleSave,
    handleComment,
  };
}

export function OrrenArtifactViewer({
  artifactId,
  client,
  authIdentityKey: propAuthIdentityKey,
  onClose,
}: OrrenArtifactViewerProps) {
  const orrenCtx = useOptionalOrren();
  const authIdentityKey = propAuthIdentityKey ?? orrenCtx?.authIdentityKey ?? "";
  const designPreview = Boolean(orrenCtx?.designPreview);
  const {
    artifact,
    loading,
    editing,
    setEditing,
    draft,
    setDraft,
    saving,
    submitting,
    commentText,
    setCommentText,
    errorMsg,
    canEdit,
    handleSave,
    handleComment,
  } = useArtifactViewerState(artifactId, client, authIdentityKey, designPreview);

  if (loading && !artifact) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }
  if (!artifact) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>{errorMsg || "Artifact not found."}</Text>
      </View>
    );
  }

  return (
    <View style={styles.viewer}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {artifact.title}
          </Text>
          <Text style={styles.muted}>
            {artifact.path} · v{artifact.revision}
          </Text>
        </View>
        {artifact.type === "page" && canEdit && (
          <Pressable
            onPress={() => (editing ? void handleSave() : setEditing(true))}
            style={styles.btn}
          >
            <Text style={styles.btnText}>
              {saving ? "Saving…" : editing ? "Save" : "Edit"}
            </Text>
          </Pressable>
        )}
        {onClose && (
          <Pressable onPress={onClose} style={styles.btn}>
            <Text style={styles.btnText}>Close</Text>
          </Pressable>
        )}
      </View>

      {errorMsg ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{errorMsg}</Text>
        </View>
      ) : null}

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollInner}>
        {artifact.type === "image" && artifact.imageUrl ? (
          <Image
            source={{ uri: artifact.imageUrl }}
            style={styles.image}
            resizeMode="contain"
          />
        ) : editing ? (
          <TextInput
            value={draft}
            onChangeText={setDraft}
            multiline
            style={styles.textarea}
          />
        ) : (
          <OrrenMarkdown content={artifact.markdown ?? ""} />
        )}

        <ArtifactCommentsSection
          comments={artifact.comments}
          commentText={commentText}
          submitting={submitting}
          onChangeCommentText={setCommentText}
          onSubmitComment={() => void handleComment()}
        />
      </ScrollView>
    </View>
  );
}

export interface OrrenArtifactCollectionProps {
  client: OrrenNativeClient;
  authIdentityKey?: string;
}

export function OrrenArtifactCollection({
  client,
  authIdentityKey: propAuthIdentityKey,
}: OrrenArtifactCollectionProps) {
  const orrenCtx = useOptionalOrren();
  const authIdentityKey = propAuthIdentityKey ?? orrenCtx?.authIdentityKey ?? "";
  const designPreview = Boolean(orrenCtx?.designPreview);
  const designPreviewRef = useRef(designPreview);
  designPreviewRef.current = designPreview;
  const [workspace, setWorkspace] = useState<OrrenArtifactWorkspace | null>(null);
  const [loading, setLoading] = useState(
    () => !designPreview && !isClientAuthInvalidated(client)
  );
  const [selectedState, setSelectedState] = useState<{
    authIdentityKey: string;
    id: string | null;
  }>(() => ({ authIdentityKey, id: null }));
  const [tab, setTab] = useState<"mine" | "shared">("mine");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const reqSeqRef = useRef(0);
  const prevIdentityRef = useRef(authIdentityKey);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;

  const selectedId =
    selectedState.authIdentityKey === authIdentityKey
      ? selectedState.id
      : null;

  const setSelectedId = useCallback<
    React.Dispatch<React.SetStateAction<string | null>>
  >((next) => {
    setSelectedState((prev) => {
      const currentIdentity = authIdentityKeyRef.current;
      const currentId =
        prev.authIdentityKey === currentIdentity ? prev.id : null;
      const resolved = typeof next === "function" ? next(currentId) : next;
      return { authIdentityKey: currentIdentity, id: resolved };
    });
  }, []);

  useEffect(() => {
    if (prevIdentityRef.current === authIdentityKey) return;
    prevIdentityRef.current = authIdentityKey;
    reqSeqRef.current += 1;
    setWorkspace(null);
    setSelectedId(null);
    setTab("mine");
    setErrorMsg(null);
    setLoading(!designPreviewRef.current && !isClientAuthInvalidated(client));
  }, [authIdentityKey, client, setSelectedId]);

  const load = useCallback(async () => {
    if (designPreview || isClientAuthInvalidated(client)) {
      setLoading(false);
      return;
    }
    const seq = ++reqSeqRef.current;
    const expectedIdentity = authIdentityKeyRef.current;
    setLoading(true);
    setErrorMsg(null);
    try {
      const ws = await client.listArtifactsWorkspace();
      if (
        reqSeqRef.current !== seq ||
        expectedIdentity !== authIdentityKeyRef.current ||
        designPreviewRef.current ||
        isClientAuthInvalidated(client)
      ) {
        return;
      }
      setWorkspace(ws);
    } catch (err) {
      if (
        reqSeqRef.current !== seq ||
        expectedIdentity !== authIdentityKeyRef.current ||
        designPreviewRef.current ||
        isClientAuthInvalidated(client) ||
        isAbortError(err)
      ) {
        return;
      }
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to load artifacts."
      );
    } finally {
      if (
        reqSeqRef.current === seq &&
        expectedIdentity === authIdentityKeyRef.current
      ) {
        setLoading(false);
      }
    }
  }, [client, designPreview]);

  useEffect(() => {
    void load();
    return () => {
      reqSeqRef.current += 1;
    };
  }, [authIdentityKey, load]);

  if (selectedId) {
    return (
      <OrrenArtifactViewer
        key={`${authIdentityKey}:${selectedId}`}
        artifactId={selectedId}
        client={client}
        authIdentityKey={authIdentityKey}
        onClose={() => {
          setSelectedId(null);
          if (!designPreviewRef.current && !isClientAuthInvalidated(client)) {
            void load();
          }
        }}
      />
    );
  }

  if (loading && !workspace) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  const list =
    tab === "shared"
      ? (workspace?.sharedWithMe ?? [])
      : (workspace?.artifacts ?? []);

  return (
    <View style={styles.viewer}>
      <View style={styles.header}>
        <Pressable
          onPress={() => setTab("mine")}
          style={[styles.btn, tab === "mine" && styles.btnActive]}
        >
          <Text style={styles.btnText}>
            My Artifacts ({workspace?.artifacts.length ?? 0})
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setTab("shared")}
          style={[styles.btn, tab === "shared" && styles.btnActive]}
        >
          <Text style={styles.btnText}>
            Shared ({workspace?.sharedWithMe.length ?? 0})
          </Text>
        </Pressable>
      </View>

      {errorMsg ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{errorMsg}</Text>
        </View>
      ) : null}

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollInner}>
        {list.length === 0 ? (
          <Text style={styles.muted}>No artifacts found.</Text>
        ) : (
          list.map((item) => (
            <Pressable
              key={item._id}
              onPress={() => setSelectedId(item._id)}
              style={styles.card}
            >
              <Text style={styles.cardBadge}>
                {item.type.toUpperCase()} · v{item.revision}
              </Text>
              <Text style={styles.cardTitle}>{item.title}</Text>
              <Text style={styles.cardPath}>{item.path}</Text>
            </Pressable>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 20 },
  viewer: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  headerTitle: { fontSize: 16, fontWeight: "600" },
  scroll: { flex: 1 },
  scrollInner: { padding: 12, gap: 10 },
  card: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    marginVertical: 4,
    gap: 3,
  },
  cardBadge: { fontSize: 10, fontWeight: "700", opacity: 0.65 },
  cardTitle: { fontSize: 14, fontWeight: "600" },
  cardPath: { fontSize: 12, opacity: 0.65 },
  btn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#d1d5db",
  },
  btnActive: { borderColor: "#2563eb" },
  btnText: { fontSize: 12, fontWeight: "600" },
  muted: { fontSize: 12, opacity: 0.65 },
  image: { width: "100%", height: 280, borderRadius: 10 },
  textarea: {
    minHeight: 220,
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 8,
    padding: 10,
    fontSize: 13,
    textAlignVertical: "top",
  },
  commentsSection: { marginTop: 16, gap: 8 },
  sectionTitle: { fontSize: 13, fontWeight: "700" },
  commentBox: {
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    gap: 3,
  },
  commentAuthor: { fontSize: 11, fontWeight: "600", opacity: 0.75 },
  quote: { fontSize: 11, fontStyle: "italic", opacity: 0.7 },
  commentBody: { fontSize: 13 },
  commentRow: { flexDirection: "row", gap: 6, alignItems: "center" },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13,
  },
  errorBanner: {
    backgroundColor: "#fef2f2",
    borderBottomWidth: 1,
    borderBottomColor: "#fecaca",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  errorText: {
    color: "#b91c1c",
    fontSize: 12,
    fontWeight: "500",
  },
});
