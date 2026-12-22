"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Brain,
  Code2,
  Frame,
  Globe,
  Image as ImageIcon,
  Infinity as InfinityIcon,
  Layers,
  MessageSquare,
  Palette,
  Smartphone,
  UserCheck,
  Users,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { SummitShell } from "@/components/summit-shell";

interface HealthState {
  gatewayUrl: string;
  environment: string;
  configured: {
    apiKey: boolean;
    agentId: boolean;
    specialistAgentId: boolean;
    embedId: boolean;
    persistentEmbedId: boolean;
    iframeEmbedId: boolean;
    publicEmbedId: boolean;
  };
}

const WEB_DEMOS = [
  {
    href: "/floating-chat",
    title: "Web Floating Chat",
    tag: "UI Studio",
    icon: MessageSquare,
    summary:
      "Corner launcher & popover powered by OrrenFloatingWidget on the Summit Supply storefront.",
  },
  {
    href: "/context-injection",
    title: "Session & Turn Context Injection",
    tag: "Context",
    icon: Layers,
    summary:
      "Stage server-trusted account data on embed tokens, stream live UI clientContext, and send server turnContext.",
  },
  {
    href: "/prepopulated-memory",
    title: "Prepopulated User Memory",
    tag: "Memory",
    icon: Brain,
    summary:
      "Seed MEMORY.md and preferences.md from your backend via PUT /v1/memory/files and inspect/edit in OrrenMemoryDrawer.",
  },
  {
    href: "/user-identity",
    title: "User Identity & Account Details",
    tag: "Identity",
    icon: UserCheck,
    summary:
      "Pass userDisplayName, userAvatarUrl, and server-trusted context.user with live customer switching and strict session isolation.",
  },
  {
    href: "/custom-rest",
    title: "Custom Web UI via Raw REST/SSE",
    tag: "Zero SDK",
    icon: Code2,
    summary:
      "100% bespoke React chat UI streaming SSE directly from your Next.js backend without @westinlet/orren-ui-studio.",
  },
  {
    href: "/persistent-vs-ephemeral",
    title: "Persistent ('God') vs Ephemeral Sessions",
    tag: "Sessions",
    icon: InfinityIcon,
    summary:
      "Compare a 1:1 continuous OrrenPersistentWorkspace concierge against multi-ticket OrrenAgentWorkspace sessions.",
  },
  {
    href: "/white-label",
    title: "White-Label Theming & Primitives",
    tag: "Composable",
    icon: Palette,
    summary:
      "Compose OrrenSessionHeader, OrrenMessageList, and OrrenChatInput with custom Summit Supply CSS tokens and header slots.",
  },
  {
    href: "/iframe-embed",
    title: "Hosted iFrame + postMessage",
    tag: "Non-React",
    icon: Frame,
    summary:
      "Embed /embed/<publicId> with origin-checked postMessage auth, live UI context updates, and auto-resize.",
  },
  {
    href: "/multi-agent",
    title: "Multi-Agent Workspace",
    tag: "Routing",
    icon: Users,
    summary:
      "Full OrrenAgentWorkspace with searchable session history and live @ mid-session agent switching.",
  },
  {
    href: "/public-widget",
    title: "Public Anonymous Widget",
    tag: "Zero Backend",
    icon: Globe,
    summary:
      "Drop-in publicEmbedId widget for logged-out Help Center visitors, contrasted with authenticated embeds.",
  },
  {
    href: "/file-attachments",
    title: "File & Image Attachments",
    tag: "Multimodal",
    icon: ImageIcon,
    summary:
      "Damaged-shipment photo uploads with inline thumbnail previews and built-in fullscreen gallery lightbox.",
  },
];

export default function DemosHomePage() {
  const [health, setHealth] = useState<HealthState | null>(null);

  useEffect(() => {
    fetch("/api/orren/health")
      .then((r) => r.json())
      .then((data: HealthState) => setHealth(data))
      .catch(() => null);
  }, []);

  const ready = Boolean(health?.configured.apiKey && health?.configured.agentId);

  return (
    <SummitShell>
      <div className="mx-auto max-w-7xl px-5 py-10">
        <div className="rounded-2xl border border-[#e3dfd5] bg-white p-7 shadow-xs">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#e9f2ed] px-3 py-1 text-xs font-semibold text-[#143d2b]">
                Summit Supply Reference Suite
              </div>
              <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#13211b]">
                Embed Orren across Web, iOS, Android & Custom UIs
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#55665d]">
                Copyable Next.js backend routes (<code>/api/orren/*</code>),
                interactive <code>@westinlet/orren-ui-studio</code> demos, and
                raw REST/SSE frontends themed for Summit Supply.
              </p>
            </div>

            <div className="rounded-xl border border-[#e3dfd5] bg-[#faf8f4] px-4 py-3 text-xs">
              <div className="flex items-center gap-2 font-semibold text-[#13211b]">
                {ready ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                ) : (
                  <AlertCircle className="h-4 w-4 text-amber-600" />
                )}
                Backend Status:{" "}
                {ready ? "Connected" : "Configure .env.local to run live"}
              </div>
              {health && (
                <div className="mt-1.5 space-y-0.5 text-[#55665d]">
                  <div>
                    Gateway: <code className="text-[#13211b]">{health.gatewayUrl}</code>
                  </div>
                  <div>
                    Environment:{" "}
                    <code className="text-[#13211b]">{health.environment}</code>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {WEB_DEMOS.map((demo) => {
            const Icon = demo.icon;
            return (
              <Link
                key={demo.href}
                href={demo.href}
                className="group flex flex-col justify-between rounded-2xl border border-[#e3dfd5] bg-white p-5 transition-all hover:border-[#143d2b] hover:shadow-sm"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f4f1ea] text-[#143d2b] group-hover:bg-[#143d2b] group-hover:text-white transition-colors">
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="rounded-full bg-[#f4f1ea] px-2.5 py-0.5 text-[11px] font-medium text-[#55665d]">
                      {demo.tag}
                    </span>
                  </div>
                  <h2 className="mt-4 text-base font-semibold text-[#13211b]">
                    {demo.title}
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#55665d]">
                    {demo.summary}
                  </p>
                </div>

                <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#143d2b]">
                  Open demo
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            );
          })}
        </div>

        <div className="mt-8 rounded-2xl border border-[#e3dfd5] bg-[#143d2b] p-6 text-white">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
                <Smartphone className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-base font-semibold">
                  Mobile Apps Powered by This Same Backend
                </h2>
                <p className="mt-1 text-xs text-emerald-100/90 max-w-2xl">
                  Keep this Next.js server running on port <code>3100</code> to
                  power <code>demos/mobile-ui-studio</code> (iOS &amp; Android
                  full chatbox), <code>demos/mobile-custom-rest</code> (custom
                  React Native REST/SSE), and{" "}
                  <code>demos/ios-custom-rest-swiftui</code> (native SwiftUI
                  REST/SSE).
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </SummitShell>
  );
}
