"use client";

/**
 * ZERO @westinlet/orren-ui-studio IMPORTS IN THIS FILE.
 *
 * This demo proves your frontend can be 100% custom-built using plain React
 * and standard fetch() SSE streaming against your own Next.js backend
 * (/api/orren/sessions and /api/orren/sessions/:id/messages).
 */

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  CheckCircle2,
  Cpu,
  Loader2,
  Mountain,
  Plus,
  Sparkles,
  Wrench,
} from "lucide-react";
import { SummitShell } from "@/components/summit-shell";
import { SUMMIT_CUSTOMERS } from "@/lib/summit-data";

const customer = SUMMIT_CUSTOMERS[0]!;

interface CustomMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  thinking?: string;
  tools?: Array<{ name: string; done: boolean }>;
}

const STARTER_PROMPTS = [
  "Summarize my active Summit Supply order SS-2026-4812 and tell me when it arrives.",
  "Can I expedite 4 more AlpineBase 4-Season Tents from Denver West Hub within my PO limit?",
  "Draft a short receiving note for my warehouse crew.",
];

function renderInlineBold(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, idx) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <strong key={idx} className="font-semibold text-white">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export default function CustomRestDemoPage() {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<CustomMessage[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [attachTurnContext, setAttachTurnContext] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  async function ensureSession(): Promise<string> {
    if (sessionId) return sessionId;
    const res = await fetch("/api/orren/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        personaId: customer.id,
        title: "Summit Supply Custom REST Thread",
        includeServerContext: true,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || `Failed to create session (${res.status})`);
    }
    const id = data.session?._id || data.sessionId || data._id;
    if (!id) throw new Error("Gateway did not return a session ID.");
    setSessionId(id);
    return id;
  }

  async function sendPrompt(promptText: string) {
    const trimmed = promptText.trim();
    if (!trimmed || streaming) return;

    setError(null);
    setInput("");
    setStreaming(true);

    const userMsgId = `u_${Date.now()}`;
    const assistantMsgId = `a_${Date.now() + 1}`;
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "user", text: trimmed },
      { id: assistantMsgId, role: "assistant", text: "", thinking: "", tools: [] },
    ]);

    try {
      const sid = await ensureSession();
      const res = await fetch(
        `/api/orren/sessions/${encodeURIComponent(sid)}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: trimmed,
            ...(attachTurnContext
              ? {
                  turnContext: {
                    channel: "custom-web-rest-console",
                    serverVerifiedPriority: "enterprise-2h-sla",
                    activeOrderInFocus: customer.orders[0]!.orderId,
                  },
                }
              : {}),
          }),
        }
      );

      if (!res.ok || !res.body) {
        const errText = await res.text().catch(() => "");
        throw new Error(errText || `Stream failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";

        for (const frame of frames) {
          for (const line of frame.split("\n")) {
            const clean = line.trim();
            if (!clean.startsWith("data:")) continue;
            const payload = clean.slice(5).trim();
            if (!payload || payload === "[DONE]") continue;

            try {
              const ev = JSON.parse(payload) as {
                type: string;
                delta?: string;
                toolName?: string;
                message?: string;
                error?: string;
              };

              if (ev.type === "text_delta" && ev.delta) {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantMsgId
                      ? { ...m, text: m.text + ev.delta }
                      : m
                  )
                );
              } else if (ev.type === "thinking_delta" && ev.delta) {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantMsgId
                      ? { ...m, thinking: (m.thinking || "") + ev.delta }
                      : m
                  )
                );
              } else if (ev.type === "tool_start" && ev.toolName) {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          tools: [
                            ...(m.tools || []),
                            { name: ev.toolName!, done: false },
                          ],
                        }
                      : m
                  )
                );
              } else if (ev.type === "tool_end" && ev.toolName) {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          tools: (m.tools || []).map((t) =>
                            t.name === ev.toolName ? { ...t, done: true } : t
                          ),
                        }
                      : m
                  )
                );
              } else if (ev.type === "error") {
                setError(ev.message || ev.error || "Agent returned an error");
              }
            } catch {
              // Ignore non-JSON keepalive comments
            }
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send message");
      setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
    } finally {
      setStreaming(false);
    }
  }

  function resetConversation() {
    setSessionId(null);
    setMessages([]);
    setError(null);
  }

  return (
    <SummitShell title="Custom Web UI via Raw REST/SSE" badge="Zero UI Studio SDK">
      <div className="mx-auto max-w-5xl px-5 py-6">
        <div className="overflow-hidden rounded-3xl border border-[#24352d] bg-[#0f1714] text-[#eef4f0] shadow-lg">
          {/* Bespoke Summit Supply Dark Console Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#22322b] px-6 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                <Mountain className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-sm font-semibold">
                    Summit Supply Dispatch Console
                  </h1>
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    Raw REST + SSE
                  </span>
                </div>
                <div className="text-[11px] text-[#8da399]">
                  {sessionId
                    ? `Session ${sessionId}`
                    : "100% custom React UI — zero @westinlet/orren-ui-studio dependency"}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1.5 text-[11px] text-[#a9bdb3]">
                <input
                  type="checkbox"
                  checked={attachTurnContext}
                  onChange={(e) => setAttachTurnContext(e.target.checked)}
                  className="accent-amber-500"
                />
                Send server turnContext
              </label>
              <button
                type="button"
                onClick={resetConversation}
                className="inline-flex items-center gap-1 rounded-lg border border-[#2a3e35] bg-[#16231d] px-3 py-1.5 text-xs font-medium text-[#d4e2db] hover:bg-[#1e3028]"
              >
                <Plus className="h-3.5 w-3.5" />
                New Thread
              </button>
            </div>
          </div>

          {/* Messages Viewport */}
          <div className="h-[480px] overflow-y-auto px-6 py-5 space-y-4">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#182821] text-amber-400">
                  <Sparkles className="h-5 w-5" />
                </span>
                <h2 className="mt-4 text-base font-semibold">
                  Completely Custom Frontend over Orren&apos;s REST API
                </h2>
                <p className="mt-1.5 max-w-md text-xs text-[#8da399]">
                  Built with standard <code>fetch()</code> and{" "}
                  <code>ReadableStream</code> SSE parsing against{" "}
                  <code>POST /api/orren/sessions/:id/messages</code>.
                </p>
                <div className="mt-5 grid max-w-xl gap-2 sm:grid-cols-1">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendPrompt(prompt)}
                      className="rounded-xl border border-[#253830] bg-[#14201b] px-4 py-2.5 text-left text-xs text-[#d6e4dd] transition-colors hover:border-amber-500/50 hover:bg-[#1a2a23]"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${
                    msg.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      msg.role === "user"
                        ? "bg-amber-600 text-white"
                        : "border border-[#24362e] bg-[#15221c] text-[#eaf2ee]"
                    }`}
                  >
                    {msg.thinking && (
                      <details className="mb-2 rounded-lg bg-[#0e1713] px-3 py-2 text-xs text-[#8da399]">
                        <summary className="flex cursor-pointer items-center gap-1.5 font-medium text-amber-300/90">
                          <Cpu className="h-3.5 w-3.5" />
                          Reasoning trace
                        </summary>
                        <p className="mt-1.5 whitespace-pre-wrap">
                          {msg.thinking}
                        </p>
                      </details>
                    )}

                    {msg.tools && msg.tools.length > 0 && (
                      <div className="mb-2 flex flex-wrap gap-1.5">
                        {msg.tools.map((tool, idx) => (
                          <span
                            key={`${tool.name}-${idx}`}
                            className="inline-flex items-center gap-1 rounded-full bg-[#1e3128] px-2.5 py-0.5 text-[11px] text-emerald-300"
                          >
                            {tool.done ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : (
                              <Wrench className="h-3 w-3 animate-pulse" />
                            )}
                            {tool.name}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="whitespace-pre-wrap">
                      {msg.text
                        ? renderInlineBold(msg.text)
                        : streaming
                          ? "Thinking..."
                          : ""}
                    </div>
                  </div>
                </div>
              ))
            )}
            <div ref={endRef} />
          </div>

          {error && (
            <div className="mx-6 mb-3 rounded-xl border border-red-500/30 bg-red-950/50 px-4 py-2 text-xs text-red-200">
              {error}
            </div>
          )}

          {/* Custom Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendPrompt(input);
            }}
            className="border-t border-[#22322b] bg-[#121d18] p-4"
          >
            <div className="flex items-center gap-2 rounded-2xl border border-[#2a3f36] bg-[#0d1512] px-3 py-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Send a prompt over raw REST + SSE..."
                disabled={streaming}
                className="flex-1 bg-transparent text-sm text-white placeholder-[#6f867b] focus:outline-none"
              />
              <button
                type="submit"
                disabled={streaming || !input.trim()}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500 text-[#131c18] transition-colors hover:bg-amber-400 disabled:opacity-40"
                aria-label="Send message"
              >
                {streaming ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowUp className="h-4 w-4" />
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </SummitShell>
  );
}
