"use client";

import React, { useState } from "react";
import {
  OrrenAgentWorkspace,
  OrrenPersistentWorkspace,
  OrrenProvider,
} from "@westinlet/orren-ui-studio";
import { Infinity as InfinityIcon, Layers, Check } from "lucide-react";
import { SummitShell } from "@/components/summit-shell";
import { SUMMIT_CUSTOMERS } from "@/lib/summit-data";
import {
  GATEWAY_URL,
  SUMMIT_DEFAULT_CONFIG,
  requestEmbedToken,
} from "@/lib/orren-client-config";

const customer = SUMMIT_CUSTOMERS[0]!;

export default function PersistentVsEphemeralDemoPage() {
  const [mode, setMode] = useState<"persistent" | "ephemeral">("persistent");

  return (
    <SummitShell
      title='Persistent ("God") vs. Ephemeral Sessions'
      badge="OrrenPersistentWorkspace vs OrrenAgentWorkspace"
    >
      <div className="mx-auto max-w-7xl px-5 py-6 space-y-5">
        {/* Interactive Mode Toggle & Architectural Comparison */}
        <div className="grid gap-4 lg:grid-cols-2">
          <button
            type="button"
            onClick={() => setMode("persistent")}
            className={`rounded-2xl border p-5 text-left transition-all ${
              mode === "persistent"
                ? "border-[#143d2b] bg-[#eff6f2] shadow-xs"
                : "border-[#e3dfd5] bg-white hover:border-[#b7c4bc]"
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#13211b]">
                <InfinityIcon className="h-4 w-4 text-[#143d2b]" />
                Long-Lived Persistent (&ldquo;God&rdquo;) Session
              </div>
              <span className="rounded-full bg-[#143d2b] px-2.5 py-0.5 text-[10px] font-semibold text-white">
                persistentMode
              </span>
            </div>
            <ul className="mt-3 space-y-1.5 text-xs text-[#3b4d44]">
              <li className="flex items-start gap-1.5">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#143d2b]" />
                One continuous 1:1 thread per (user, agent) with automatic
                compaction &amp; optional shared cloud computer.
              </li>
              <li className="flex items-start gap-1.5">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#143d2b]" />
                Dynamically tracks live <code>production</code> releases on
                every turn — upgrades take effect without starting a new chat.
              </li>
              <li className="flex items-start gap-1.5">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#143d2b]" />
                Ideal for a dedicated Summit Supply Account Concierge that
                remembers months of fleet purchasing history.
              </li>
            </ul>
          </button>

          <button
            type="button"
            onClick={() => setMode("ephemeral")}
            className={`rounded-2xl border p-5 text-left transition-all ${
              mode === "ephemeral"
                ? "border-[#143d2b] bg-[#eff6f2] shadow-xs"
                : "border-[#e3dfd5] bg-white hover:border-[#b7c4bc]"
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#13211b]">
                <Layers className="h-4 w-4 text-[#b45309]" />
                Ephemeral / Ad-Hoc Sessions
              </div>
              <span className="rounded-full bg-[#f4ece0] px-2.5 py-0.5 text-[10px] font-semibold text-[#9a4607]">
                Standard Sessions
              </span>
            </div>
            <ul className="mt-3 space-y-1.5 text-xs text-[#3b4d44]">
              <li className="flex items-start gap-1.5">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#b45309]" />
                Users spin up unlimited separate threads (+ New chat) per
                support ticket, RMA claim, or quote request.
              </li>
              <li className="flex items-start gap-1.5">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#b45309]" />
                Each session pins its exact agent version at creation and can be
                archived independently once resolved.
              </li>
              <li className="flex items-start gap-1.5">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#b45309]" />
                Supports mid-session <code>@</code> multi-agent switching and
                fresh clean-slate context per ticket.
              </li>
            </ul>
          </button>
        </div>

        {/* Live Workspace Canvas */}
        <div className="h-[620px] overflow-hidden rounded-2xl border border-[#e3dfd5] bg-white shadow-xs">
          {mode === "persistent" ? (
            <OrrenProvider
              key="persistent-mode"
              gatewayUrl={GATEWAY_URL}
              persistentMode={true}
              getClientToken={() =>
                requestEmbedToken({
                  personaId: customer.id,
                  includeServerContext: true,
                  persistent: true,
                })
              }
              user={{ name: customer.name, avatarUrl: customer.avatarUrl }}
              config={{
                ...SUMMIT_DEFAULT_CONFIG,
                identity: {
                  ...SUMMIT_DEFAULT_CONFIG.identity,
                  welcomeTitle: "Your Dedicated Summit Account Concierge",
                  welcomeSubtitle:
                    "One continuous, auto-compacting 1:1 thread tied to your account — always on the latest production release.",
                },
              }}
            >
              <OrrenPersistentWorkspace
                className="h-full"
                agentsTitle="Summit Concierges"
              />
            </OrrenProvider>
          ) : (
            <OrrenProvider
              key="ephemeral-mode"
              gatewayUrl={GATEWAY_URL}
              getClientToken={() =>
                requestEmbedToken({
                  personaId: customer.id,
                  includeServerContext: true,
                  persistent: false,
                })
              }
              user={{ name: customer.name, avatarUrl: customer.avatarUrl }}
              config={{
                ...SUMMIT_DEFAULT_CONFIG,
                layout: {
                  ...SUMMIT_DEFAULT_CONFIG.layout!,
                  centeredStart: true,
                },
                identity: {
                  ...SUMMIT_DEFAULT_CONFIG.identity,
                  welcomeTitle: "Open a New Support Ticket",
                  welcomeSubtitle:
                    "Each conversation is an isolated, archivable session pinned to its launch version.",
                },
              }}
            >
              <OrrenAgentWorkspace
                className="h-full"
                sidebarTitle="Support Tickets"
              />
            </OrrenProvider>
          )}
        </div>
      </div>
    </SummitShell>
  );
}
