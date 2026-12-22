"use client";

import React, { useEffect, useRef, useState } from "react";
import { Frame, Send, ShieldCheck } from "lucide-react";
import { SummitShell } from "@/components/summit-shell";
import { SUMMIT_CUSTOMERS, SUMMIT_PRODUCTS } from "@/lib/summit-data";
import { ORREN_APP_ORIGIN, requestEmbedToken } from "@/lib/orren-client-config";

const customer = SUMMIT_CUSTOMERS[0]!;
const IFRAME_EMBED_ID = (
  process.env.NEXT_PUBLIC_ORREN_IFRAME_EMBED_ID || ""
).trim();

export default function IframeEmbedDemoPage() {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [selectedSku, setSelectedSku] = useState(SUMMIT_PRODUCTS[0]!.sku);
  const [eventsLog, setEventsLog] = useState<string[]>([]);

  const pushLog = (line: string) =>
    setEventsLog((prev) =>
      [`${new Date().toLocaleTimeString()} — ${line}`, ...prev].slice(0, 12)
    );

  const sendAuthToIframe = async () => {
    try {
      const { token, expiresAt } = await requestEmbedToken({
        personaId: customer.id,
        embedId: IFRAME_EMBED_ID || undefined,
        includeServerContext: true,
      });
      iframeRef.current?.contentWindow?.postMessage(
        {
          type: "orren:auth",
          token,
          expiresAt,
          user: { name: customer.name, avatarUrl: customer.avatarUrl },
        },
        ORREN_APP_ORIGIN
      );
      pushLog("Sent orren:auth token via postMessage");
    } catch (err) {
      pushLog(
        `Token error: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const sendContextToIframe = (sku: string) => {
    const product =
      SUMMIT_PRODUCTS.find((p) => p.sku === sku) ?? SUMMIT_PRODUCTS[0]!;
    iframeRef.current?.contentWindow?.postMessage(
      {
        type: "orren:context",
        context: {
          currentPage: `/catalog/${product.sku}`,
          product,
        },
      },
      ORREN_APP_ORIGIN
    );
    pushLog(`Sent orren:context for ${product.sku}`);
  };

  useEffect(() => {
    if (!IFRAME_EMBED_ID) return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== ORREN_APP_ORIGIN) return;
      const type = event.data?.type;
      if (type === "orren:ready" || type === "orren:token_expired") {
        pushLog(`Received ${type} from iFrame`);
        void sendAuthToIframe();
      } else if (type === "orren:resize") {
        pushLog(
          `Received orren:resize (${event.data.width}x${event.data.height})`
        );
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const embedUrl = IFRAME_EMBED_ID
    ? `${ORREN_APP_ORIGIN}/embed/${IFRAME_EMBED_ID}`
    : "";

  return (
    <SummitShell
      title="Hosted iFrame Embed + postMessage"
      badge="Non-React / Vanilla HTML"
    >
      <div className="mx-auto grid max-w-7xl gap-6 px-5 py-6 lg:grid-cols-[1fr_1.15fr]">
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#e3dfd5] bg-white p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#13211b]">
              <Frame className="h-4 w-4 text-[#143d2b]" />
              Host Page Controls (postMessage Bridge)
            </div>
            <p className="mt-1.5 text-xs text-[#55665d]">
              Ideal for Rails, Vue, Angular, Shopify, or plain HTML sites.
              Orren enforces <code>CSP: frame-ancestors</code> against your
              Allowed Origins list and accepts short-lived tokens and live UI
              context via <code>window.postMessage</code>.
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void sendAuthToIframe()}
                disabled={!IFRAME_EMBED_ID}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#143d2b] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0f2f21] disabled:opacity-40"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Push orren:auth Token
              </button>
              <button
                type="button"
                onClick={() => sendContextToIframe(selectedSku)}
                disabled={!IFRAME_EMBED_ID}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#e3dfd5] bg-[#faf8f4] px-3 py-2 text-xs font-medium text-[#13211b] disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                Push orren:context
              </button>
            </div>

            <div className="mt-4">
              <label
                htmlFor="iframe-sku"
                className="block text-[11px] font-semibold uppercase tracking-wide text-[#55665d]"
              >
                Product to push via postMessage
              </label>
              <select
                id="iframe-sku"
                value={selectedSku}
                onChange={(e) => {
                  setSelectedSku(e.target.value);
                  if (IFRAME_EMBED_ID) sendContextToIframe(e.target.value);
                }}
                className="mt-1.5 w-full rounded-lg border border-[#e3dfd5] bg-white px-3 py-2 text-xs"
              >
                {SUMMIT_PRODUCTS.map((p) => (
                  <option key={p.sku} value={p.sku}>
                    {p.sku} — {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-2xl border border-[#e3dfd5] bg-[#13211b] p-5 text-xs text-emerald-100">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
              postMessage Event Log
            </div>
            <div className="mt-2 space-y-1 font-mono text-[11px]">
              {eventsLog.length === 0 ? (
                <div className="text-emerald-200/60">
                  Waiting for iFrame events...
                </div>
              ) : (
                eventsLog.map((line, i) => <div key={i}>{line}</div>)
              )}
            </div>
          </div>
        </div>

        <div className="h-[640px] overflow-hidden rounded-2xl border border-[#e3dfd5] bg-white shadow-xs">
          {IFRAME_EMBED_ID ? (
            <iframe
              ref={iframeRef}
              src={embedUrl}
              title="Summit Supply Hosted Orren Embed"
              className="h-full w-full border-0"
              allow="clipboard-write"
              onLoad={() => {
                pushLog("iFrame loaded — sending initial orren:auth");
                void sendAuthToIframe();
                setTimeout(() => {
                  void sendAuthToIframe();
                }, 1000);
              }}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center p-8 text-center">
              <Frame className="h-8 w-8 text-[#143d2b]" />
              <h2 className="mt-3 text-base font-semibold text-[#13211b]">
                Configure NEXT_PUBLIC_ORREN_IFRAME_EMBED_ID
              </h2>
              <p className="mt-1.5 max-w-md text-xs text-[#55665d]">
                Create a Saved Setup in Orren UI Studio, add{" "}
                <code>http://localhost:3100</code> to its Allowed Origins, and
                set <code>NEXT_PUBLIC_ORREN_IFRAME_EMBED_ID=emb_...</code> in{" "}
                <code>.env.local</code> to render the live hosted frame here.
              </p>
            </div>
          )}
        </div>
      </div>
    </SummitShell>
  );
}
