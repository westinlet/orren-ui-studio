"use client";

import React, { useState } from "react";
import { OrrenAgentWorkspace, OrrenProvider } from "@westinlet/orren-ui-studio";
import { Building2, ShieldCheck, UserCheck } from "lucide-react";
import { SummitShell } from "@/components/summit-shell";
import {
  SUMMIT_CUSTOMERS,
  buildServerSessionContext,
} from "@/lib/summit-data";
import {
  GATEWAY_URL,
  SUMMIT_DEFAULT_CONFIG,
  requestEmbedToken,
} from "@/lib/orren-client-config";

export default function UserIdentityDemoPage() {
  const [personaId, setPersonaId] = useState(SUMMIT_CUSTOMERS[0]!.id);
  const activeCustomer =
    SUMMIT_CUSTOMERS.find((c) => c.id === personaId) ?? SUMMIT_CUSTOMERS[0]!;

  const userContext = buildServerSessionContext(activeCustomer).user;

  return (
    <SummitShell
      title="User Identity & Account Details"
      badge="userDisplayName + context.user"
    >
      <div className="mx-auto max-w-7xl px-5 py-6 space-y-5">
        {/* Persona Switcher Bar */}
        <div className="rounded-2xl border border-[#e3dfd5] bg-white p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-[#143d2b]">
                <UserCheck className="h-4 w-4" />
                Switch Logged-In SaaS Customer
              </div>
              <p className="mt-1 text-xs text-[#55665d]">
                Each customer gets an isolated <code>userId</code>, display
                name/avatar (UI + token claims), and server-staged{" "}
                <code>context.user</code> so the agent greets them by name and
                enforces their exact SLA and PO limit.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {SUMMIT_CUSTOMERS.map((customer) => {
                const selected = customer.id === activeCustomer.id;
                return (
                  <button
                    key={customer.id}
                    type="button"
                    onClick={() => setPersonaId(customer.id)}
                    className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2 text-left transition-all ${
                      selected
                        ? "border-[#143d2b] bg-[#eff6f2]"
                        : "border-[#e3dfd5] bg-[#faf8f4] hover:border-[#b7c4bc]"
                    }`}
                  >
                    <img
                      src={customer.avatarUrl}
                      alt={customer.name}
                      className="h-8 w-8 rounded-full"
                    />
                    <div>
                      <div className="text-xs font-semibold text-[#13211b]">
                        {customer.name}
                      </div>
                      <div className="text-[11px] text-[#55665d]">
                        {customer.company} · {customer.planTier}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-4 grid gap-3 border-t border-[#efeae0] pt-4 sm:grid-cols-3 text-xs">
            <div className="rounded-xl bg-[#faf8f4] p-3">
              <div className="flex items-center gap-1.5 font-semibold text-[#13211b]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#143d2b]" />
                1. Token Claims (UI &amp; Isolation)
              </div>
              <div className="mt-1.5 space-y-0.5 text-[11px] text-[#55665d]">
                <div>
                  <code>userId</code>: {activeCustomer.id}
                </div>
                <div>
                  <code>userDisplayName</code>: {activeCustomer.name}
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-[#faf8f4] p-3">
              <div className="flex items-center gap-1.5 font-semibold text-[#13211b]">
                <Building2 className="h-3.5 w-3.5 text-[#143d2b]" />
                2. Server-Staged context.user (LLM)
              </div>
              <div className="mt-1.5 space-y-0.5 text-[11px] text-[#55665d]">
                <div>
                  Role: {userContext.role} ({userContext.company})
                </div>
                <div>
                  SLA: {userContext.slaResponseHours}h · PO Limit: $
                  {userContext.poApprovalLimitUsd.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-[#faf8f4] p-3">
              <div className="font-semibold text-[#13211b]">
                3. Account Manager &amp; Hub
              </div>
              <div className="mt-1.5 space-y-0.5 text-[11px] text-[#55665d]">
                <div>AM: {userContext.accountManager}</div>
                <div>
                  Hub: {userContext.preferredWarehouse} · Tax ID:{" "}
                  {userContext.taxExemptId}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Remount OrrenProvider per persona so each user gets a clean isolated session list */}
        <div className="h-[600px] overflow-hidden rounded-2xl border border-[#e3dfd5] bg-white shadow-xs">
          <OrrenProvider
            key={activeCustomer.id}
            gatewayUrl={GATEWAY_URL}
            getClientToken={() =>
              requestEmbedToken({
                personaId: activeCustomer.id,
                includeServerContext: true,
              })
            }
            user={{
              name: activeCustomer.name,
              avatarUrl: activeCustomer.avatarUrl,
            }}
            config={{
              ...SUMMIT_DEFAULT_CONFIG,
              identity: {
                ...SUMMIT_DEFAULT_CONFIG.identity,
                welcomeTitle: `Hi ${activeCustomer.name.split(" ")[0]} — Summit Support is ready`,
                welcomeSubtitle: `Signed in as ${activeCustomer.name} (${activeCustomer.company}). Sessions are isolated per userId.`,
                starterPrompts: [
                  "Who am I, what is my account tier, and who is my account manager?",
                  "What is my pre-approved PO limit and tax-exempt ID?",
                ],
              },
            }}
          >
            <OrrenAgentWorkspace
              className="h-full"
              sidebarTitle={`${activeCustomer.name.split(" ")[0]}'s Conversations`}
            />
          </OrrenProvider>
        </div>
      </div>
    </SummitShell>
  );
}
