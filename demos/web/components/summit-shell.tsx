"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Mountain, ArrowLeft, ExternalLink } from "lucide-react";

export const DEMO_NAV_ITEMS = [
  { href: "/floating-chat", label: "Floating Chat" },
  { href: "/context-injection", label: "Context Injection" },
  { href: "/prepopulated-memory", label: "Prepopulated Memory" },
  { href: "/user-identity", label: "User Identity" },
  { href: "/custom-rest", label: "Custom REST UI" },
  { href: "/persistent-vs-ephemeral", label: "Persistent vs Ephemeral" },
  { href: "/white-label", label: "White-Label & Primitives" },
  { href: "/iframe-embed", label: "Hosted iFrame" },
  { href: "/multi-agent", label: "Multi-Agent" },
  { href: "/public-widget", label: "Public Widget" },
  { href: "/file-attachments", label: "File Attachments" },
] as const;

export function SummitShell({
  title,
  badge,
  children,
}: {
  title?: string;
  badge?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isHome = pathname === "/";

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f4ef] text-[#13211b]">
      <header className="sticky top-0 z-30 border-b border-[#e3dfd5] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              className="flex items-center gap-2.5 font-semibold tracking-tight text-[#143d2b]"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#143d2b] text-white">
                <Mountain className="h-4 w-4" />
              </span>
              <span className="text-[15px]">Summit Supply</span>
            </Link>

            {!isHome && (
              <>
                <span className="text-[#c5bfb1]">/</span>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="truncate text-sm font-medium text-[#13211b]">
                    {title}
                  </span>
                  {badge && (
                    <span className="hidden sm:inline-flex items-center rounded-full bg-[#e9f2ed] px-2.5 py-0.5 text-[11px] font-medium text-[#143d2b]">
                      {badge}
                    </span>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {!isHome && (
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#e3dfd5] bg-white px-3 py-1.5 text-xs font-medium text-[#13211b] hover:bg-[#f6f4ef]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                All Demos
              </Link>
            )}
            <a
              href="https://orren.so/docs/demos"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#143d2b] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0f2f21]"
            >
              Orren Docs
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        {!isHome && (
          <nav className="border-t border-[#efeae0] bg-[#faf8f4]">
            <div className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-5 py-1.5">
              {DEMO_NAV_ITEMS.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      active
                        ? "bg-[#143d2b] text-white"
                        : "text-[#55665d] hover:bg-[#ece7dc] hover:text-[#13211b]"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1">{children}</main>
    </div>
  );
}
