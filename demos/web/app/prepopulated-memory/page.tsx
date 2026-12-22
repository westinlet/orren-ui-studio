"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  OrrenChatPanel,
  OrrenProvider,
} from "@westinlet/orren-ui-studio";
import { Brain, Check, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { SummitShell } from "@/components/summit-shell";
import { SUMMIT_CUSTOMERS } from "@/lib/summit-data";
import {
  GATEWAY_URL,
  SUMMIT_DEFAULT_CONFIG,
  requestEmbedToken,
} from "@/lib/orren-client-config";

const customer = SUMMIT_CUSTOMERS[0]!;

interface MemoryFileItem {
  path: string;
  byteSize: number;
  content: string;
}

export default function PrepopulatedMemoryDemoPage() {
  const [files, setFiles] = useState<MemoryFileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadMemory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/orren/memory?personaId=${encodeURIComponent(customer.id)}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load memory");
      setFiles(data.files ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load memory");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMemory();
  }, [loadMemory]);

  const seedMemory = async () => {
    setSeeding(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/orren/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personaId: customer.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to seed memory");
      setStatusMessage(
        `Seeded ${data.count} memory files (MEMORY.md & preferences.md) for ${customer.name}.`
      );
      await loadMemory();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to seed memory");
    } finally {
      setSeeding(false);
    }
  };

  const clearMemory = async () => {
    setSeeding(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/orren/memory?personaId=${encodeURIComponent(customer.id)}&scope=user`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to clear memory");
      setStatusMessage("Cleared User Memory scope.");
      await loadMemory();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clear memory");
    } finally {
      setSeeding(false);
    }
  };

  return (
    <SummitShell
      title="Prepopulated User Memory"
      badge="PUT /v1/memory/files + OrrenMemoryDrawer"
    >
      <div className="mx-auto grid max-w-7xl gap-6 px-5 py-6 lg:grid-cols-[1fr_1.15fr]">
        {/* Left: Backend Memory Seeder & File Inspector */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#e3dfd5] bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#13211b]">
                <Brain className="h-4 w-4 text-[#143d2b]" />
                Server-Side Memory Prepopulation
              </div>
              <button
                type="button"
                onClick={() => void loadMemory()}
                disabled={loading}
                className="inline-flex items-center gap-1 rounded-lg border border-[#e3dfd5] px-2.5 py-1 text-xs font-medium text-[#55665d] hover:bg-[#faf8f4]"
              >
                <RefreshCw
                  className={`h-3 w-3 ${loading ? "animate-spin" : ""}`}
                />
                Refresh
              </button>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#55665d]">
              Seed durable buyer preferences into Orren&apos;s virtual Markdown
              memory filesystem via <code>PUT /v1/memory/files</code> before{" "}
              <strong>{customer.name}</strong> ever opens chat. Ensure the{" "}
              <strong>Memory</strong> Platform MCP is enabled on your Summit
              Supply agent.
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void seedMemory()}
                disabled={seeding}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#143d2b] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0f2f21] disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {seeding ? "Working..." : "Seed Summit Buyer Memory"}
              </button>
              <button
                type="button"
                onClick={() => void clearMemory()}
                disabled={seeding}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#e3dfd5] bg-white px-3 py-2 text-xs font-medium text-[#55665d] hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear User Memory
              </button>
            </div>

            {statusMessage && (
              <div className="mt-3 flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                <Check className="h-3.5 w-3.5 shrink-0" />
                {statusMessage}
              </div>
            )}
            {error && (
              <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#e3dfd5] bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[#55665d]">
                Stored User Memory Files ({files.length})
              </h2>
              <span className="text-[11px] text-[#55665d]">
                scope: <code>user</code>
              </span>
            </div>

            {files.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-[#d8d3c8] bg-[#faf8f4] p-5 text-center text-xs text-[#55665d]">
                No memory files stored yet for <code>{customer.id}</code>. Click{" "}
                <strong>Seed Summit Buyer Memory</strong> above.
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                {files.map((file) => (
                  <div
                    key={file.path}
                    className="rounded-xl border border-[#efeae0] bg-[#faf8f4] p-3.5"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-[#13211b]">
                      <code>{file.path}</code>
                      <span className="text-[11px] font-normal text-[#55665d]">
                        {file.byteSize} bytes
                      </span>
                    </div>
                    <pre className="mt-2 whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-[#2e4037]">
                      {file.content}
                    </pre>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Chat Panel with Built-In Memory Drawer */}
        <div className="h-[680px] overflow-hidden rounded-2xl border border-[#e3dfd5] bg-white shadow-xs">
          <OrrenProvider
            gatewayUrl={GATEWAY_URL}
            getClientToken={() =>
              requestEmbedToken({
                personaId: customer.id,
                includeServerContext: false,
              })
            }
            user={{ name: customer.name, avatarUrl: customer.avatarUrl }}
            config={{
              ...SUMMIT_DEFAULT_CONFIG,
              behavior: {
                ...SUMMIT_DEFAULT_CONFIG.behavior!,
                allowMemoryManagement: true,
              },
              identity: {
                ...SUMMIT_DEFAULT_CONFIG.identity,
                welcomeTitle: "Memory-Enabled Support",
                welcomeSubtitle:
                  "Seed buyer memory on the left, then ask about shipping or billing preferences — or click Memory in the header to edit live.",
                starterPrompts: [
                  "How should my rush expedition orders be shipped and billed?",
                  "Remember that I prefer SMS alerts 1 hour before freight delivery.",
                ],
              },
            }}
          >
            <OrrenChatPanel className="h-full" />
          </OrrenProvider>
        </div>
      </div>
    </SummitShell>
  );
}
