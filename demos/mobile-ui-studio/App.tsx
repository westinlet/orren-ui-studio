import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { StatusBar as ExpoStatusBar } from "expo-status-bar";
import {
  OrrenChatPanel,
  OrrenProvider,
  useOrren,
  type OrrenDeepPartialConfig,
} from "@westinlet/orren-ui-studio-react-native";

const DEFAULT_HOST = Platform.OS === "android" ? "10.0.2.2" : "127.0.0.1";
const BACKEND_URL = (
  process.env.EXPO_PUBLIC_BACKEND_URL || `http://${DEFAULT_HOST}:3100`
).replace(/\/+$/, "");
const GATEWAY_URL = (
  process.env.EXPO_PUBLIC_ORREN_GATEWAY_URL || "https://gateway.orren.so"
).replace(/\/+$/, "");
const EMBED_ID = process.env.EXPO_PUBLIC_ORREN_EMBED_ID || undefined;
const INITIAL_PROMPT = process.env.EXPO_PUBLIC_INITIAL_PROMPT || "";

function OptionalInitialPrompt() {
  const { sendMessage, isLoadingConfig, agents, steps, isStreaming } =
    useOrren();
  const sentRef = useRef(false);

  useEffect(() => {
    if (!INITIAL_PROMPT || sentRef.current || isLoadingConfig || isStreaming) {
      return;
    }
    if (agents.length === 0 || steps.length > 0) return;
    const timer = setTimeout(() => {
      if (sentRef.current) return;
      sentRef.current = true;
      void sendMessage(INITIAL_PROMPT);
    }, 600);
    return () => clearTimeout(timer);
  }, [agents.length, isLoadingConfig, isStreaming, sendMessage, steps.length]);

  return null;
}

const ACTIVE_ORDERS = [
  { id: "SS-2026-4812", label: "SS-2026-4812 · In Transit", eta: "Dec 23" },
  { id: "SS-2026-4690", label: "SS-2026-4690 · Delivered", eta: "Dec 08" },
] as const;

const SUMMIT_NATIVE_CONFIG: OrrenDeepPartialConfig = {
  theme: {
    mode: "light",
    radius: "lg",
    colors: {
      background: "#ffffff",
      surface: "#f7f5f0",
      border: "#e3dfd5",
      primary: "#143d2b",
      primaryForeground: "#ffffff",
      text: "#13211b",
      mutedText: "#5a6b62",
      userBubbleBg: "#143d2b",
      userBubbleText: "#ffffff",
      agentBubbleBg: "#f5f3ee",
      agentBubbleText: "#13211b",
      toolSurfaceBg: "#efeae0",
    },
  },
  layout: {
    userMessageStyle: "bubble",
    agentMessageStyle: "flat",
    showAvatars: true,
    showSenderNames: true,
    showTimestamps: false,
    showHeader: true,
    showPoweredBy: true,
  },
  behavior: {
    reasoningDisplay: "summary",
    toolCallsDisplay: "summary",
    streamingMode: "stream",
    tokenUsageDisplay: "hidden",
    allowClientContext: true,
  },
  identity: {
    agentName: "Summit Support",
    userName: "Maya Lin",
    welcomeTitle: "Summit Supply Mobile Desk",
    welcomeSubtitle:
      "Full-screen native chatbox powered by @westinlet/orren-ui-studio-react-native.",
    inputPlaceholder: "Ask about orders, freight, or gear...",
    starterPrompts: [
      "What is the status of my focused order?",
      "Check if my Denver West Hub rush order fits my PO limit.",
    ],
  },
};

export default function App() {
  const [focusedOrderId, setFocusedOrderId] = useState<string>(
    ACTIVE_ORDERS[0].id
  );

  const clientContext = useMemo(
    () => ({
      clientSurface: Platform.OS === "ios" ? "ios-app" : "android-app",
      focusedOrderId,
      screen: "OrderSupportChat",
    }),
    [focusedOrderId]
  );

  return (
    <SafeAreaView style={styles.root}>
      <ExpoStatusBar style="light" />

      {/* Summit Supply Branded Mobile Top Bar */}
      <View style={styles.brandBar}>
        <View style={{ flex: 1, marginRight: 10 }}>
          <Text style={styles.brandTitle} numberOfLines={1}>
            Summit Supply
          </Text>
          <Text style={styles.brandSub} numberOfLines={1}>
            Maya Lin · Apex Field Ops ({Platform.OS === "ios" ? "iOS" : "Android"})
          </Text>
        </View>
        <View style={styles.pillBadge}>
          <Text style={styles.pillBadgeText}>UI Studio</Text>
        </View>
      </View>

      {/* Interactive Order Strip — feeds live clientContext into OrrenProvider */}
      <View style={styles.orderStripWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.orderStrip}
        >
          {ACTIVE_ORDERS.map((order) => {
            const active = order.id === focusedOrderId;
            return (
              <Pressable
                key={order.id}
                onPress={() => setFocusedOrderId(order.id)}
                style={[styles.orderChip, active && styles.orderChipActive]}
              >
                <Text
                  style={[
                    styles.orderChipText,
                    active && styles.orderChipTextActive,
                  ]}
                >
                  {order.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Full-Screen Bigger Chatbox (OrrenChatPanel) */}
      <View style={styles.chatContainer}>
        <OrrenProvider
          gatewayUrl={GATEWAY_URL}
          embedId={EMBED_ID}
          getClientToken={async ({ mobileDeviceKeyId } = {}) => {
            const res = await fetch(`${BACKEND_URL}/api/orren/embed-token`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                personaId: "summit_user_maya_lin",
                includeServerContext: true,
                mobileDeviceKeyId,
              }),
            });
            const data = await res.json();
            if (!res.ok || !data.token) {
              throw new Error(
                data.error || `Token endpoint returned HTTP ${res.status}`
              );
            }
            return { token: data.token, expiresAt: data.expiresAt };
          }}
          user={{ name: "Maya Lin" }}
          clientContext={clientContext}
          config={SUMMIT_NATIVE_CONFIG}
        >
          <OptionalInitialPrompt />
          <OrrenChatPanel />
        </OrrenProvider>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#143d2b",
    paddingTop: Platform.OS === "android" ? StatusBar.currentHeight ?? 24 : 0,
  },
  brandBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#143d2b",
  },
  brandTitle: {
    color: "#ffffff",
    fontSize: 17,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  brandSub: {
    color: "#c6dfd2",
    fontSize: 12,
    marginTop: 2,
  },
  pillBadge: {
    backgroundColor: "rgba(255,255,255,0.16)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pillBadgeText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "600",
  },
  orderStripWrap: {
    backgroundColor: "#f6f4ef",
    borderBottomWidth: 1,
    borderBottomColor: "#e3dfd5",
  },
  orderStrip: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  orderChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#dcd7cb",
  },
  orderChipActive: {
    backgroundColor: "#143d2b",
    borderColor: "#143d2b",
  },
  orderChipText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#3f5047",
  },
  orderChipTextActive: {
    color: "#ffffff",
  },
  chatContainer: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
});
