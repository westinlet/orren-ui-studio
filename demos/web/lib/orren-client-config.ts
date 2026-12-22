import type { OrrenEmbedConfig } from "@westinlet/orren-ui-studio";

export const GATEWAY_URL = (
  process.env.NEXT_PUBLIC_ORREN_GATEWAY_URL || "https://gateway.orren.so"
).replace(/\/+$/, "");

export const ORREN_APP_ORIGIN = (
  process.env.NEXT_PUBLIC_ORREN_APP_ORIGIN || "https://orren.so"
).replace(/\/+$/, "");

export interface EmbedTokenResponse {
  token: string;
  expiresAt?: number;
  userId?: string;
  agentId?: string;
  user?: {
    id: string;
    name: string;
    email: string;
    company: string;
    planTier: string;
    avatarUrl: string;
  };
  stagedContextIncluded?: boolean;
  error?: string;
}

export async function requestEmbedToken(options: {
  personaId?: string;
  includeServerContext?: boolean;
  extraContext?: Record<string, unknown>;
  multiAgent?: boolean;
  persistent?: boolean;
  embedId?: string;
} = {}): Promise<EmbedTokenResponse> {
  const res = await fetch("/api/orren/embed-token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(options),
  });
  const data = (await res.json().catch(() => ({}))) as EmbedTokenResponse;
  if (!res.ok || !data.token) {
    throw new Error(data.error || `Token request failed (${res.status})`);
  }
  return data;
}

export const SUMMIT_DEFAULT_CONFIG: OrrenEmbedConfig = {
  theme: {
    mode: "light",
    radius: "lg",
    fontFamily: "system",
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
    floatingWidgetWidth: 440,
    floatingWidgetHeight: 640,
  },
  behavior: {
    reasoningDisplay: "summary",
    toolCallsDisplay: "summary",
    streamingMode: "stream",
    tokenUsageDisplay: "hidden",
    allowFileUploads: true,
    allowSteerAndCancel: true,
    allowCancel: true,
    allowSteer: true,
    allowMessageQueue: true,
    allowSessionArchive: true,
    showCompactionNotices: true,
    allowMessageFeedback: true,
    allowMessageCopy: true,
    allowMemoryManagement: true,
    allowClientContext: true,
  },
  identity: {
    agentName: "Summit Support",
    userName: "You",
    launcherLabel: "Summit Support",
    welcomeTitle: "How can Summit Supply help today?",
    welcomeSubtitle:
      "Ask about order tracking, bulk quotes, warranty claims, or warehouse stock.",
    inputPlaceholder: "Ask Summit Support...",
    starterPrompts: [
      "What is the status of my latest expedition order?",
      "Which hub has the RidgeLine 65L Pack in stock?",
      "How do commercial warranty claims work?",
    ],
  },
};
