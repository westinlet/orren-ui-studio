"use client";

import React from "react";
import {
  OrrenFloatingWidget,
  OrrenProvider,
} from "@westinlet/orren-ui-studio";
import { Globe, HelpCircle, ShieldAlert } from "lucide-react";
import { SummitShell } from "@/components/summit-shell";
import { GATEWAY_URL, SUMMIT_DEFAULT_CONFIG } from "@/lib/orren-client-config";

const PUBLIC_EMBED_ID = (
  process.env.NEXT_PUBLIC_ORREN_PUBLIC_EMBED_ID || ""
).trim();

const FAQS = [
  {
    q: "What is Summit Supply's commercial freight cutoff?",
    a: "In-stock orders placed before 2:00 PM Mountain Time dispatch the same business day from Denver West, Salt Lake Central, or Seattle Pacific.",
  },
  {
    q: "How do commercial warranties work for expedition teams?",
    a: "Packs include a lifetime seam & structural guarantee, 4-season tents carry a 5-year commercial field warranty, and headlights include 3-year replacement.",
  },
  {
    q: "How do I open a Net-30 Enterprise Fleet account?",
    a: "Contact sales with your tax-exempt certificate and expected annual gear volume to unlock 2-hour SLA support and pre-approved PO limits.",
  },
];

export default function PublicWidgetDemoPage() {
  return (
    <SummitShell
      title="Public Anonymous Help Widget"
      badge="publicEmbedId (Zero Backend)"
    >
      <div className="mx-auto max-w-5xl px-5 py-8 space-y-6">
        <div className="rounded-2xl border border-[#e3dfd5] bg-white p-6">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#143d2b]">
            <Globe className="h-4 w-4" />
            Logged-Out Public Help Center
          </div>
          <h1 className="mt-2 text-2xl font-bold text-[#13211b]">
            Summit Supply Shipping &amp; Warranty FAQ
          </h1>
          <p className="mt-1.5 text-sm text-[#55665d]">
            This page requires <strong>zero backend code</strong> — the floating
            widget connects directly with <code>publicEmbedId</code>, enforced
            by Orren&apos;s strict <code>Allowed Origins</code> check and
            per-visitor rate limits.
          </p>

          {!PUBLIC_EMBED_ID && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                Set <code>NEXT_PUBLIC_ORREN_PUBLIC_EMBED_ID=emb_...</code> in{" "}
                <code>.env.local</code> after enabling Public Mode and adding{" "}
                <code>http://localhost:3100</code> to Allowed Origins in UI
                Studio.
              </div>
            </div>
          )}

          <div className="mt-6 space-y-3">
            {FAQS.map((item) => (
              <div
                key={item.q}
                className="rounded-xl border border-[#efeae0] bg-[#faf8f4] p-4"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-[#13211b]">
                  <HelpCircle className="h-4 w-4 text-[#143d2b]" />
                  {item.q}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#55665d]">
                  {item.a}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {PUBLIC_EMBED_ID && (
        <OrrenProvider
          gatewayUrl={GATEWAY_URL}
          publicEmbedId={PUBLIC_EMBED_ID}
          config={{
            ...SUMMIT_DEFAULT_CONFIG,
            behavior: {
              ...SUMMIT_DEFAULT_CONFIG.behavior!,
              allowMemoryManagement: false,
              allowFileUploads: false,
            },
            identity: {
              ...SUMMIT_DEFAULT_CONFIG.identity,
              agentName: "Summit Help Center",
              launcherLabel: "Ask FAQ",
              welcomeTitle: "Summit Supply Public Help",
              welcomeSubtitle:
                "Anonymous visitor mode — no sign-in or backend token endpoint required.",
            },
          }}
        >
          <OrrenFloatingWidget defaultOpen={true} />
        </OrrenProvider>
      )}
    </SummitShell>
  );
}
