"use client";

import React, { useCallback, useMemo, useState } from "react";
import { OrrenChatPanel, OrrenProvider } from "@westinlet/orren-ui-studio";
import { Eye, Shield, Sparkles } from "lucide-react";
import { SummitShell } from "@/components/summit-shell";
import {
  SUMMIT_CUSTOMERS,
  SUMMIT_PRODUCTS,
  buildServerSessionContext,
} from "@/lib/summit-data";
import {
  GATEWAY_URL,
  SUMMIT_DEFAULT_CONFIG,
  requestEmbedToken,
} from "@/lib/orren-client-config";

const customer = SUMMIT_CUSTOMERS[0]!;

export default function ContextInjectionDemoPage() {
  const [selectedOrderId, setSelectedOrderId] = useState(
    customer.orders[0]!.orderId
  );
  const [selectedSku, setSelectedSku] = useState(SUMMIT_PRODUCTS[0]!.sku);
  const [cartQty, setCartQty] = useState(5);
  const [activeTab, setActiveTab] = useState<
    "orders" | "catalog" | "warranty"
  >("orders");

  // Server-trusted sessionContext staged automatically on POST /v1/embed/tokens
  const sessionContextPreview = useMemo(
    () => buildServerSessionContext(customer),
    []
  );

  // Ephemeral client UI context evaluated right before every turn via getTurnContext()
  const activeOrder = useMemo(
    () =>
      customer.orders.find((o) => o.orderId === selectedOrderId) ??
      customer.orders[0]!,
    [selectedOrderId]
  );
  const activeProduct = useMemo(
    () =>
      SUMMIT_PRODUCTS.find((p) => p.sku === selectedSku) ?? SUMMIT_PRODUCTS[0]!,
    [selectedSku]
  );

  const liveClientContext = useMemo(
    () => ({
      currentRoute: `/portal/${activeTab}`,
      activeTab,
      focusedOrder: {
        orderId: activeOrder.orderId,
        status: activeOrder.status,
        carrier: activeOrder.carrier,
        eta: activeOrder.eta,
      },
      focusedProduct: {
        sku: activeProduct.sku,
        name: activeProduct.name,
        priceUsd: activeProduct.priceUsd,
        draftCartQty: cartQty,
        estimatedSubtotalUsd: activeProduct.priceUsd * cartQty,
      },
    }),
    [activeOrder, activeProduct, activeTab, cartQty]
  );

  const getTurnContext = useCallback(
    () => liveClientContext,
    [liveClientContext]
  );

  return (
    <SummitShell
      title="Session & Turn-by-Turn Context Injection"
      badge="sessionContext + clientContext"
    >
      <div className="mx-auto grid max-w-7xl gap-6 px-5 py-6 lg:grid-cols-[1.05fr_1fr]">
        {/* Left: Interactive Summit Supply Portal State Controls */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#e3dfd5] bg-white p-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#143d2b]">
              <Eye className="h-4 w-4" />
              Turn-by-Turn UI State (clientContext / getTurnContext)
            </div>
            <p className="mt-1 text-xs text-[#55665d]">
              Click any order, tab, or quantity below, then ask the agent
              &ldquo;What am I looking at right now?&rdquo; — each turn receives
              the live UI state automatically without changing the cached system
              prompt.
            </p>

            <div className="mt-4 flex gap-2">
              {(["orders", "catalog", "warranty"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                    activeTab === tab
                      ? "bg-[#143d2b] text-white"
                      : "border border-[#e3dfd5] bg-[#faf8f4] text-[#55665d]"
                  }`}
                >
                  {tab} view
                </button>
              ))}
            </div>

            <div className="mt-4 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#55665d]">
                Focused Order
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {customer.orders.map((order) => {
                  const selected = order.orderId === selectedOrderId;
                  return (
                    <button
                      key={order.orderId}
                      type="button"
                      onClick={() => setSelectedOrderId(order.orderId)}
                      className={`rounded-xl border p-3 text-left transition-all ${
                        selected
                          ? "border-[#143d2b] bg-[#eff6f2]"
                          : "border-[#e3dfd5] bg-[#fcfbf8] hover:border-[#b7c4bc]"
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span>{order.orderId}</span>
                        <span className="text-[11px] text-[#143d2b]">
                          {order.status}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-[#55665d]">
                        {order.carrier} · ETA {order.eta}
                      </div>
                      <div className="mt-1 text-xs font-semibold">
                        ${order.totalUsd.toLocaleString()}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
              <div>
                <label
                  htmlFor="sku-select"
                  className="block text-[11px] font-semibold uppercase tracking-wide text-[#55665d]"
                >
                  Open Product Page
                </label>
                <select
                  id="sku-select"
                  value={selectedSku}
                  onChange={(e) => setSelectedSku(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#e3dfd5] bg-white px-3 py-2 text-xs font-medium"
                >
                  {SUMMIT_PRODUCTS.map((p) => (
                    <option key={p.sku} value={p.sku}>
                      {p.sku} — {p.name} (${p.priceUsd})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="qty-input"
                  className="block text-[11px] font-semibold uppercase tracking-wide text-[#55665d]"
                >
                  Draft Cart Qty
                </label>
                <input
                  id="qty-input"
                  type="number"
                  min={1}
                  max={100}
                  value={cartQty}
                  onChange={(e) =>
                    setCartQty(Math.max(1, Number(e.target.value) || 1))
                  }
                  className="mt-1.5 w-24 rounded-lg border border-[#e3dfd5] bg-white px-3 py-2 text-xs font-semibold"
                />
              </div>
            </div>

            <div className="mt-4 rounded-xl bg-[#13211b] p-3.5 text-[11px] text-emerald-100">
              <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                <span>Live clientContext sent on next turn</span>
                <Sparkles className="h-3 w-3" />
              </div>
              <pre className="overflow-x-auto leading-relaxed">
                {JSON.stringify(liveClientContext, null, 2)}
              </pre>
            </div>
          </div>

          <div className="rounded-2xl border border-[#e3dfd5] bg-white p-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#143d2b]">
              <Shield className="h-4 w-4" />
              Server-Trusted Session Context (staged via POST /v1/embed/tokens)
            </div>
            <p className="mt-1 text-xs text-[#55665d]">
              Injected once into the cache-warm system prompt. Browsers cannot
              spoof or edit this payload.
            </p>
            <pre className="mt-3 max-h-48 overflow-auto rounded-xl border border-[#efeae0] bg-[#faf8f4] p-3 text-[11px] leading-relaxed text-[#25362e]">
              {JSON.stringify(sessionContextPreview, null, 2)}
            </pre>
          </div>
        </div>

        {/* Right: Embedded Orren Chat Panel */}
        <div className="h-[680px] overflow-hidden rounded-2xl border border-[#e3dfd5] bg-white shadow-xs">
          <OrrenProvider
            gatewayUrl={GATEWAY_URL}
            getClientToken={() =>
              requestEmbedToken({
                personaId: customer.id,
                includeServerContext: true,
              })
            }
            user={{ name: customer.name, avatarUrl: customer.avatarUrl }}
            clientContext={liveClientContext}
            getTurnContext={getTurnContext}
            config={{
              ...SUMMIT_DEFAULT_CONFIG,
              identity: {
                ...SUMMIT_DEFAULT_CONFIG.identity,
                welcomeTitle: "Context-Aware Summit Support",
                welcomeSubtitle:
                  "Try switching orders or changing cart quantity on the left, then ask about what you are viewing.",
                starterPrompts: [
                  "What order and product am I currently looking at, and does my draft cart fit within my PO limit?",
                  "Compare the ETA of my focused order against my SLA tier.",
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
