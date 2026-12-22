"use client";

import React, { useState } from "react";
import {
  OrrenChatInput,
  OrrenMessageList,
  OrrenProvider,
  OrrenSessionHeader,
  useOrren,
} from "@westinlet/orren-ui-studio";
import { Palette, RotateCcw } from "lucide-react";
import { SummitShell } from "@/components/summit-shell";
import { SUMMIT_CUSTOMERS } from "@/lib/summit-data";
import {
  GATEWAY_URL,
  SUMMIT_DEFAULT_CONFIG,
  requestEmbedToken,
} from "@/lib/orren-client-config";

const customer = SUMMIT_CUSTOMERS[0]!;

const THEME_PRESETS = [
  {
    id: "summit-theme-pine",
    label: "Summit Pine (Light)",
    mode: "light" as const,
    colors: {
      background: "#fcfbf8",
      surface: "#f4f1ea",
      border: "#dfd9cc",
      primary: "#143d2b",
      primaryForeground: "#ffffff",
      text: "#13211b",
      mutedText: "#5a6b62",
      userBubbleBg: "#143d2b",
      userBubbleText: "#ffffff",
      agentBubbleBg: "#ffffff",
      agentBubbleText: "#13211b",
      toolSurfaceBg: "#ede9df",
    },
  },
  {
    id: "summit-theme-alpine-dark",
    label: "Alpine Night (Dark)",
    mode: "dark" as const,
    colors: {
      background: "#0f1714",
      surface: "#16221d",
      border: "#263830",
      primary: "#f59e0b",
      primaryForeground: "#131c18",
      text: "#eef4f0",
      mutedText: "#93a89e",
      userBubbleBg: "#d97706",
      userBubbleText: "#ffffff",
      agentBubbleBg: "#1a2923",
      agentBubbleText: "#eef4f0",
      toolSurfaceBg: "#13201b",
    },
  },
  {
    id: "summit-theme-trail-amber",
    label: "Trail Amber (Warm)",
    mode: "light" as const,
    colors: {
      background: "#fffdf9",
      surface: "#fef7eb",
      border: "#f0dfc4",
      primary: "#b45309",
      primaryForeground: "#ffffff",
      text: "#271c10",
      mutedText: "#786048",
      userBubbleBg: "#b45309",
      userBubbleText: "#ffffff",
      agentBubbleBg: "#ffffff",
      agentBubbleText: "#271c10",
      toolSurfaceBg: "#faeedc",
    },
  },
];

function CustomEscalationAction() {
  const { createNewSession, isRunning } = useOrren();
  return (
    <button
      type="button"
      onClick={() => void createNewSession()}
      disabled={isRunning}
      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--orren-border)] px-2.5 py-1 text-xs font-medium hover:opacity-80 disabled:opacity-40"
    >
      <RotateCcw className="h-3 w-3" />
      Fresh Quote
    </button>
  );
}

export default function WhiteLabelDemoPage() {
  const [themeClass, setThemeClass] = useState(THEME_PRESETS[0]!.id);
  const activePreset =
    THEME_PRESETS.find((p) => p.id === themeClass) ?? THEME_PRESETS[0]!;

  return (
    <SummitShell
      title="White-Label Theming & Composable Primitives"
      badge="OrrenSessionHeader + OrrenMessageList + OrrenChatInput"
    >
      <div className="mx-auto max-w-5xl px-5 py-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e3dfd5] bg-white px-5 py-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#13211b]">
            <Palette className="h-4 w-4 text-[#143d2b]" />
            Scoped <code>.orren-ui</code> CSS Variable Presets
          </div>
          <div className="flex flex-wrap gap-2">
            {THEME_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setThemeClass(preset.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  themeClass === preset.id
                    ? "bg-[#143d2b] text-white"
                    : "border border-[#e3dfd5] bg-[#faf8f4] text-[#55665d]"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Composed from individual primitives with scoped CSS variables */}
        <div
          className={`${themeClass} h-[620px] overflow-hidden rounded-2xl border border-[#e3dfd5] shadow-sm`}
        >
          <OrrenProvider
            gatewayUrl={GATEWAY_URL}
            getClientToken={() =>
              requestEmbedToken({
                personaId: customer.id,
                includeServerContext: true,
              })
            }
            user={{ name: customer.name, avatarUrl: customer.avatarUrl }}
            config={{
              ...SUMMIT_DEFAULT_CONFIG,
              theme: {
                ...SUMMIT_DEFAULT_CONFIG.theme!,
                mode: activePreset.mode,
                colors: activePreset.colors,
              },
              layout: {
                ...SUMMIT_DEFAULT_CONFIG.layout!,
                showPoweredBy: false,
              },
              identity: {
                ...SUMMIT_DEFAULT_CONFIG.identity,
                agentName: "Summit Fleet Concierge",
                welcomeTitle: "Custom-Composed White-Label UI",
                welcomeSubtitle:
                  "Built from OrrenSessionHeader, OrrenMessageList, and OrrenChatInput with custom slots and CSS tokens.",
              },
            }}
            className="h-full"
          >
            <div className="flex h-full flex-col bg-[var(--orren-bg)] text-[var(--orren-text)]">
              <OrrenSessionHeader
                showNewChatButton={false}
                badgesSlot={
                  <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                    Enterprise Fleet
                  </span>
                }
                rightSlot={<CustomEscalationAction />}
              />
              <OrrenMessageList className="flex-1 min-h-0" />
              <OrrenChatInput placeholder="Ask your white-labeled Summit concierge..." />
            </div>
          </OrrenProvider>
        </div>
      </div>
    </SummitShell>
  );
}
