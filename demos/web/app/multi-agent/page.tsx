"use client";

import React from "react";
import { OrrenAgentWorkspace, OrrenProvider } from "@westinlet/orren-ui-studio";
import { SummitShell } from "@/components/summit-shell";
import { SUMMIT_CUSTOMERS } from "@/lib/summit-data";
import {
  GATEWAY_URL,
  SUMMIT_DEFAULT_CONFIG,
  requestEmbedToken,
} from "@/lib/orren-client-config";

const customer = SUMMIT_CUSTOMERS[0]!;

export default function MultiAgentDemoPage() {
  return (
    <SummitShell
      title="Multi-Agent Support Workspace"
      badge="OrrenAgentWorkspace + @ Switching"
    >
      <div className="mx-auto max-w-7xl px-5 py-6">
        <div className="h-[680px] overflow-hidden rounded-2xl border border-[#e3dfd5] bg-white shadow-xs">
          <OrrenProvider
            gatewayUrl={GATEWAY_URL}
            listSessionsAllAgents={true}
            getClientToken={() =>
              requestEmbedToken({
                personaId: customer.id,
                includeServerContext: true,
                multiAgent: true,
              })
            }
            user={{ name: customer.name, avatarUrl: customer.avatarUrl }}
            config={{
              ...SUMMIT_DEFAULT_CONFIG,
              behavior: {
                ...SUMMIT_DEFAULT_CONFIG.behavior!,
                allowAgentSelection: true,
                agentSelectionMode: "both",
              },
              identity: {
                ...SUMMIT_DEFAULT_CONFIG.identity,
                welcomeTitle: "Summit Supply Multi-Agent Desk",
                welcomeSubtitle:
                  "Switch between Summit Support and specialists from the sidebar or by typing @ in the composer — full conversation history stays intact.",
                starterPrompts: [
                  "Check my active shipment SS-2026-4812 and tell me which team handles winter freight reroutes.",
                  "I need to open a warranty replacement for 2 damaged expedition packs.",
                ],
              },
            }}
          >
            <OrrenAgentWorkspace
              className="h-full"
              agentsTitle="Summit Specialists"
              sidebarTitle="Support Threads"
            />
          </OrrenProvider>
        </div>
      </div>
    </SummitShell>
  );
}
