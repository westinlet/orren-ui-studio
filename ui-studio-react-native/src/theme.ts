import { Platform } from "react-native";
import type {
  OrrenBorderRadius,
  OrrenDeepPartialConfig,
  OrrenEmbedConfig,
  OrrenFontFamily,
  OrrenThemeColors,
  OrrenThemeConfig,
} from "./types";

export interface OrrenThemePreset {
  id: string;
  name: string;
  description: string;
  theme: OrrenThemeConfig;
}

export const ORREN_THEME_PRESETS: OrrenThemePreset[] = [
  {
    id: "stripe-clean",
    name: "Stripe Clean",
    description: "Crisp light surface with indigo accents",
    theme: {
      preset: "stripe-clean",
      mode: "light",
      radius: "lg",
      fontFamily: "inter",
      colors: {
        background: "#ffffff",
        surface: "#f8fafc",
        border: "#e2e8f0",
        primary: "#635bff",
        primaryForeground: "#ffffff",
        text: "#0f172a",
        mutedText: "#64748b",
        userBubbleBg: "#635bff",
        userBubbleText: "#ffffff",
        agentBubbleBg: "#f1f5f9",
        agentBubbleText: "#0f172a",
        toolSurfaceBg: "#f8fafc",
      },
    },
  },
  {
    id: "obsidian-dark",
    name: "Obsidian Dark",
    description: "Deep charcoal canvas with crisp contrast",
    theme: {
      preset: "obsidian-dark",
      mode: "dark",
      radius: "lg",
      fontFamily: "geist",
      colors: {
        background: "#0b0d12",
        surface: "#12161f",
        border: "#222938",
        primary: "#6366f1",
        primaryForeground: "#ffffff",
        text: "#f1f5f9",
        mutedText: "#94a3b8",
        userBubbleBg: "#4f46e5",
        userBubbleText: "#ffffff",
        agentBubbleBg: "#171c27",
        agentBubbleText: "#e2e8f0",
        toolSurfaceBg: "#111622",
      },
    },
  },
  {
    id: "linear-slate",
    name: "Linear Slate",
    description: "Minimal monochrome with sharp borders",
    theme: {
      preset: "linear-slate",
      mode: "dark",
      radius: "md",
      fontFamily: "inter",
      colors: {
        background: "#101114",
        surface: "#17191e",
        border: "#272a33",
        primary: "#e2e8f0",
        primaryForeground: "#0f172a",
        text: "#f8fafc",
        mutedText: "#8b92a5",
        userBubbleBg: "#272b36",
        userBubbleText: "#f8fafc",
        agentBubbleBg: "#17191e",
        agentBubbleText: "#e2e8f0",
        toolSurfaceBg: "#14161b",
      },
    },
  },
  {
    id: "warm-editorial",
    name: "Warm Editorial",
    description: "Soft paper tone with warm terracotta accents",
    theme: {
      preset: "warm-editorial",
      mode: "light",
      radius: "lg",
      fontFamily: "serif",
      colors: {
        background: "#fcfaf7",
        surface: "#f5f1ea",
        border: "#e6dfd4",
        primary: "#b45309",
        primaryForeground: "#ffffff",
        text: "#1c1917",
        mutedText: "#78716c",
        userBubbleBg: "#1c1917",
        userBubbleText: "#fafaf9",
        agentBubbleBg: "#f5f1ea",
        agentBubbleText: "#1c1917",
        toolSurfaceBg: "#f5f1ea",
      },
    },
  },
  {
    id: "emerald-saas",
    name: "Emerald SaaS",
    description: "Fresh modern canvas with emerald accents",
    theme: {
      preset: "emerald-saas",
      mode: "light",
      radius: "xl",
      fontFamily: "inter",
      colors: {
        background: "#ffffff",
        surface: "#f0fdf4",
        border: "#dcfce7",
        primary: "#059669",
        primaryForeground: "#ffffff",
        text: "#064e3b",
        mutedText: "#6b7280",
        userBubbleBg: "#059669",
        userBubbleText: "#ffffff",
        agentBubbleBg: "#f3f4f6",
        agentBubbleText: "#111827",
        toolSurfaceBg: "#f9fafb",
      },
    },
  },
];

export const DEFAULT_ORREN_CONFIG: OrrenEmbedConfig = {
  theme: ORREN_THEME_PRESETS[0].theme,
  layout: {
    centeredStart: false,
    userMessageStyle: "bubble",
    agentMessageStyle: "flat",
    imageAttachmentDisplay: "thumbnails",
    showAvatars: true,
    showSessionAgentAvatar: true,
    showSessionDate: true,
    showSenderNames: true,
    showTimestamps: false,
    showHeader: true,
    showPoweredBy: true,
  },
  behavior: {
    reasoningDisplay: "summary",
    toolCallsDisplay: "summary",
    groupToolCalls: true,
    subagentDisplay: "badge",
    streamingMode: "stream",
    tokenUsageDisplay: "hidden",
    showMessageTokenUsage: true,
    allowFileUploads: true,
    allowSteerAndCancel: true,
    allowCancel: true,
    allowSteer: true,
    allowMessageQueue: true,
    defaultMidRunBehavior: "queue",
    allowSessionArchive: true,
    showCompactionNotices: true,
    allowAgentSelection: false,
    agentSelectionMode: "input",
    allowMessageFeedback: true,
    allowSessionFeedback: false,
    allowMessageCopy: true,
    showTaskPlan: true,
  },
  identity: {
    agentName: "Assistant",
    userName: "You",
    welcomeTitle: "How can I help today?",
    welcomeSubtitle: "Ask anything to start a conversation.",
    inputPlaceholder: "Message...",
    starterPrompts: [],
    launcherLabel: "Chat",
  },
};

export function mergeOrrenConfig(
  base?: OrrenDeepPartialConfig | null,
  override?: OrrenDeepPartialConfig | null
): OrrenEmbedConfig {
  const applyOne = (
    acc: OrrenEmbedConfig,
    patch?: OrrenDeepPartialConfig | null
  ): OrrenEmbedConfig => {
    if (!patch) return acc;
    return {
      theme: {
        ...acc.theme,
        ...(patch.theme ?? {}),
        colors: {
          ...acc.theme.colors,
          ...(patch.theme?.colors ?? {}),
        },
      },
      layout: {
        ...acc.layout,
        ...(patch.layout ?? {}),
      },
      behavior: {
        ...acc.behavior,
        ...(patch.behavior ?? {}),
      },
      identity: {
        ...acc.identity,
        ...(patch.identity ?? {}),
      },
    };
  };
  return applyOne(applyOne(DEFAULT_ORREN_CONFIG, base), override);
}

export interface ResolvedOrrenTheme {
  isDark: boolean;
  colors: OrrenThemeColors;
  radius: number;
  radiusSm: number;
  radiusLg: number;
  fontFamily?: string;
  monoFontFamily: string;
}

const RADIUS_MAP: Record<OrrenBorderRadius, number> = {
  none: 0,
  sm: 6,
  md: 10,
  lg: 14,
  xl: 20,
};

export function resolveFontFamily(family: OrrenFontFamily): string | undefined {
  if (family === "mono") {
    return Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" });
  }
  if (family === "serif") {
    return Platform.select({ ios: "Georgia", android: "serif", default: "serif" });
  }
  return undefined;
}

export function resolveNativeTheme(
  theme: OrrenThemeConfig,
  systemScheme: "light" | "dark" | null | undefined
): ResolvedOrrenTheme {
  const isDark =
    theme.mode === "dark" || (theme.mode === "auto" && systemScheme === "dark");
  const radius = RADIUS_MAP[theme.radius] ?? 14;

  // If mode === "auto" and system is dark while base preset colors are light, adapt to Obsidian Dark palette
  let colors = theme.colors;
  if (
    theme.mode === "auto" &&
    isDark &&
    theme.colors.background.toLowerCase() === "#ffffff"
  ) {
    colors = ORREN_THEME_PRESETS[1].theme.colors;
  }

  return {
    isDark,
    colors,
    radius,
    radiusSm: Math.max(0, Math.round(radius * 0.65)),
    radiusLg: Math.round(radius * 1.25),
    fontFamily: resolveFontFamily(theme.fontFamily),
    monoFontFamily:
      Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" }) ??
      "monospace",
  };
}
