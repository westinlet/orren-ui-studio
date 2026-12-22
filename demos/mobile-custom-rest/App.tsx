/**
 * ZERO @westinlet/orren-ui-studio-react-native DEPENDENCY.
 *
 * Demonstrates a 100% bespoke React Native iOS & Android chat interface
 * streaming SSE incrementally via XMLHttpRequest against your Next.js backend
 * (/api/orren/sessions and /api/orren/sessions/:id/messages).
 */

import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { StatusBar as ExpoStatusBar } from "expo-status-bar";

const DEFAULT_HOST = Platform.OS === "android" ? "10.0.2.2" : "127.0.0.1";
const BACKEND_URL = (
  process.env.EXPO_PUBLIC_BACKEND_URL || `http://${DEFAULT_HOST}:3100`
).replace(/\/+$/, "");
const INITIAL_PROMPT = process.env.EXPO_PUBLIC_INITIAL_PROMPT || "";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
}

const STARTERS = [
  "Where is my Summit Supply order SS-2026-4812 right now?",
  "What is my Enterprise Fleet response SLA and PO approval limit?",
];

/**
 * Progressive SSE helper using XMLHttpRequest so token-by-token streaming
 * works natively on Hermes (iOS & Android) with zero polyfills.
 */
function streamSsePost(
  url: string,
  body: Record<string, unknown>,
  onEvent: (event: { type: string; delta?: string; message?: string }) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let seenLength = 0;
    let buffer = "";

    const drainChunk = (chunk: string) => {
      buffer += chunk;
      const frames = buffer.split("\n\n");
      buffer = frames.pop() ?? "";
      for (const frame of frames) {
        for (const line of frame.split("\n")) {
          const clean = line.trim();
          if (!clean.startsWith("data:")) continue;
          const payload = clean.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            onEvent(JSON.parse(payload));
          } catch {
            // Ignore SSE comments/keepalives
          }
        }
      }
    };

    xhr.open("POST", url, true);
    xhr.setRequestHeader("Content-Type", "application/json");
    xhr.setRequestHeader("Accept", "text/event-stream");

    xhr.onprogress = () => {
      const next = xhr.responseText.slice(seenLength);
      seenLength = xhr.responseText.length;
      if (next) drainChunk(next);
    };

    xhr.onload = () => {
      const remainder = xhr.responseText.slice(seenLength);
      if (remainder) drainChunk(remainder);
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(xhr.responseText || `HTTP ${xhr.status}`));
      }
    };

    xhr.onerror = () => reject(new Error("Network error while streaming SSE"));
    xhr.send(JSON.stringify(body));
  });
}

function renderInlineBold(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <Text key={idx} style={{ fontWeight: "700" }}>
        {part.slice(2, -2)}
      </Text>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export default function App() {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const autoSentRef = useRef(false);

  useEffect(() => {
    if (!INITIAL_PROMPT || autoSentRef.current) return;
    autoSentRef.current = true;
    const timer = setTimeout(() => {
      void sendPrompt(INITIAL_PROMPT);
    }, 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function ensureSession(): Promise<string> {
    if (sessionId) return sessionId;
    const res = await fetch(`${BACKEND_URL}/api/orren/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        personaId: "summit_user_maya_lin",
        title: `Summit Custom RN (${Platform.OS})`,
        includeServerContext: true,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || `Create session failed (${res.status})`);
    }
    const id = data.session?._id || data.sessionId || data._id;
    if (!id) throw new Error("Backend returned no session ID.");
    setSessionId(id);
    return id;
  }

  async function sendPrompt(text: string) {
    const trimmed = text.trim();
    if (!trimmed || streaming) return;

    setError(null);
    setDraft("");
    setStreaming(true);

    const userId = `u_${Date.now()}`;
    const botId = `a_${Date.now() + 1}`;
    setMessages((prev) => [
      ...prev,
      { id: userId, role: "user", text: trimmed },
      { id: botId, role: "assistant", text: "" },
    ]);

    try {
      const sid = await ensureSession();
      await streamSsePost(
        `${BACKEND_URL}/api/orren/sessions/${encodeURIComponent(sid)}/messages`,
        {
          content: trimmed,
          turnContext: {
            client: "custom-react-native-rest",
            platform: Platform.OS,
          },
        },
        (ev) => {
          if (ev.type === "text_delta" && ev.delta) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === botId ? { ...m, text: m.text + ev.delta } : m
              )
            );
          } else if (ev.type === "error") {
            setError(ev.message || "Agent returned an error");
          }
        }
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send message");
      setMessages((prev) => prev.filter((m) => m.id !== botId));
    } finally {
      setStreaming(false);
    }
  }

  return (
    <SafeAreaView style={styles.root}>
      <ExpoStatusBar style="light" />
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Summit Dispatch</Text>
          <Text style={styles.subtitle}>
            100% Custom React Native · Raw REST + SSE
          </Text>
        </View>
        <Pressable
          onPress={() => {
            setSessionId(null);
            setMessages([]);
            setError(null);
          }}
          style={styles.resetBtn}
        >
          <Text style={styles.resetBtnText}>New</Text>
        </Pressable>
      </View>

      <KeyboardAvoidingView
        style={styles.body}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {messages.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyBadge}>ZERO UI STUDIO SDK</Text>
            <Text style={styles.emptyTitle}>
              Completely Custom Native UI
            </Text>
            <Text style={styles.emptySub}>
              Streaming live SSE tokens from your Next.js backend into custom
              React Native bubbles.
            </Text>
            <View style={styles.starters}>
              {STARTERS.map((s) => (
                <Pressable
                  key={s}
                  onPress={() => void sendPrompt(s)}
                  style={styles.starterBtn}
                >
                  <Text style={styles.starterText}>{s}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            onContentSizeChange={() => listRef.current?.scrollToEnd()}
            renderItem={({ item }) => (
              <View
                style={[
                  styles.bubble,
                  item.role === "user" ? styles.userBubble : styles.botBubble,
                ]}
              >
                <Text
                  style={[
                    styles.bubbleText,
                    item.role === "user" ? styles.userText : styles.botText,
                  ]}
                >
                  {item.text
                    ? renderInlineBold(item.text)
                    : streaming
                      ? "Thinking..."
                      : ""}
                </Text>
              </View>
            )}
          />
        )}

        {error && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        <View style={styles.composerRow}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Message Summit Supply..."
            placeholderTextColor="#7c9388"
            editable={!streaming}
            style={styles.input}
            onSubmitEditing={() => void sendPrompt(draft)}
            returnKeyType="send"
          />
          <Pressable
            onPress={() => void sendPrompt(draft)}
            disabled={streaming || !draft.trim()}
            style={[
              styles.sendBtn,
              (streaming || !draft.trim()) && styles.sendBtnDisabled,
            ]}
          >
            {streaming ? (
              <ActivityIndicator size="small" color="#111a16" />
            ) : (
              <Text style={styles.sendText}>Send</Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#0e1713",
    paddingTop: Platform.OS === "android" ? StatusBar.currentHeight ?? 24 : 0,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#1f3028",
  },
  title: {
    color: "#f2f7f4",
    fontSize: 17,
    fontWeight: "700",
  },
  subtitle: {
    color: "#8aa397",
    fontSize: 12,
    marginTop: 2,
  },
  resetBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "#192922",
    borderWidth: 1,
    borderColor: "#2a4136",
  },
  resetBtnText: {
    color: "#d8e7df",
    fontSize: 12,
    fontWeight: "600",
  },
  body: {
    flex: 1,
  },
  empty: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  emptyBadge: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(245, 158, 11, 0.16)",
    color: "#fbbf24",
    fontSize: 11,
    fontWeight: "700",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: "hidden",
  },
  emptyTitle: {
    color: "#f2f7f4",
    fontSize: 22,
    fontWeight: "700",
    marginTop: 12,
  },
  emptySub: {
    color: "#8aa397",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
  },
  starters: {
    marginTop: 20,
    gap: 10,
  },
  starterBtn: {
    backgroundColor: "#16241e",
    borderWidth: 1,
    borderColor: "#263b31",
    borderRadius: 14,
    padding: 14,
  },
  starterText: {
    color: "#dceae3",
    fontSize: 13,
    lineHeight: 18,
  },
  listContent: {
    padding: 16,
    gap: 10,
  },
  bubble: {
    maxWidth: "84%",
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  userBubble: {
    alignSelf: "flex-end",
    backgroundColor: "#d97706",
  },
  botBubble: {
    alignSelf: "flex-start",
    backgroundColor: "#16241e",
    borderWidth: 1,
    borderColor: "#253930",
  },
  bubbleText: {
    fontSize: 15,
    lineHeight: 21,
  },
  userText: {
    color: "#ffffff",
  },
  botText: {
    color: "#ebf3ef",
  },
  errorBanner: {
    marginHorizontal: 14,
    marginBottom: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: "#451414",
  },
  errorText: {
    color: "#fecaca",
    fontSize: 12,
  },
  composerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: "#1f3028",
    backgroundColor: "#121e19",
  },
  input: {
    flex: 1,
    backgroundColor: "#0c1411",
    borderWidth: 1,
    borderColor: "#263b31",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: "#ffffff",
    fontSize: 15,
  },
  sendBtn: {
    backgroundColor: "#f59e0b",
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 11,
    minWidth: 64,
    alignItems: "center",
  },
  sendBtnDisabled: {
    opacity: 0.45,
  },
  sendText: {
    color: "#111a16",
    fontWeight: "700",
    fontSize: 14,
  },
});
