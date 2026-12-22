"use client";

import React from "react";
import {
  OrrenFloatingWidget,
  OrrenProvider,
} from "@westinlet/orren-ui-studio";
import { Package, ShieldCheck, Truck, MapPin } from "lucide-react";
import { SummitShell } from "@/components/summit-shell";
import { SUMMIT_CUSTOMERS, SUMMIT_PRODUCTS } from "@/lib/summit-data";
import {
  GATEWAY_URL,
  SUMMIT_DEFAULT_CONFIG,
  requestEmbedToken,
} from "@/lib/orren-client-config";

const activeCustomer = SUMMIT_CUSTOMERS[0]!;

export default function FloatingChatDemoPage() {
  return (
    <SummitShell title="Web Floating Chat" badge="OrrenFloatingWidget">
      <div className="mx-auto max-w-7xl px-5 py-8">
        <div className="rounded-2xl border border-[#e3dfd5] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#efeae0] pb-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#143d2b]">
                Commercial Fleet Storefront
              </p>
              <h1 className="mt-1 text-2xl font-bold text-[#13211b]">
                Welcome back, {activeCustomer.name}
              </h1>
              <p className="mt-1 text-sm text-[#55665d]">
                {activeCustomer.company} · {activeCustomer.planTier} · Preferred
                hub: {activeCustomer.preferredWarehouse}
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <div className="rounded-xl border border-[#e3dfd5] bg-[#faf8f4] px-3.5 py-2">
                <div className="text-[#55665d]">Active Order</div>
                <div className="font-semibold text-[#13211b]">
                  {activeCustomer.orders[0]!.orderId} · In Transit
                </div>
              </div>
              <div className="rounded-xl border border-[#e3dfd5] bg-[#faf8f4] px-3.5 py-2">
                <div className="text-[#55665d]">Response SLA</div>
                <div className="font-semibold text-[#143d2b]">
                  {activeCustomer.slaResponseHours} Hours
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {SUMMIT_PRODUCTS.map((product) => (
              <div
                key={product.sku}
                className="flex flex-col justify-between rounded-xl border border-[#e3dfd5] bg-[#fcfbf8] p-4"
              >
                <div>
                  <div className="flex items-center justify-between text-[11px] font-medium text-[#55665d]">
                    <span>{product.category}</span>
                    <code>{product.sku}</code>
                  </div>
                  <h2 className="mt-2 text-sm font-semibold text-[#13211b]">
                    {product.name}
                  </h2>
                  <p className="mt-1.5 text-xs text-[#55665d]">
                    {product.specs}
                  </p>
                </div>

                <div className="mt-4 border-t border-[#efeae0] pt-3">
                  <div className="flex items-baseline justify-between">
                    <span className="text-base font-bold text-[#13211b]">
                      ${product.priceUsd}
                    </span>
                    <span className="text-[11px] font-medium text-emerald-800">
                      {product.stock} in stock
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-1.5 text-[11px] text-[#55665d]">
                    <MapPin className="h-3 w-3" />
                    {product.warehouse}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <div className="flex items-center gap-3 rounded-xl border border-[#e3dfd5] bg-white p-4">
              <Truck className="h-5 w-5 text-[#143d2b]" />
              <div className="text-xs">
                <div className="font-semibold text-[#13211b]">
                  Same-Day Freight Dispatch
                </div>
                <div className="text-[#55665d]">
                  Orders placed before 2 PM MT ship same day.
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-xl border border-[#e3dfd5] bg-white p-4">
              <ShieldCheck className="h-5 w-5 text-[#143d2b]" />
              <div className="text-xs">
                <div className="font-semibold text-[#13211b]">
                  Commercial Warranty Desk
                </div>
                <div className="text-[#55665d]">
                  Expedited replacement units for active field teams.
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-xl border border-[#e3dfd5] bg-white p-4">
              <Package className="h-5 w-5 text-[#143d2b]" />
              <div className="text-xs">
                <div className="font-semibold text-[#13211b]">
                  Bulk PO & Net-30 Billing
                </div>
                <div className="text-[#55665d]">
                  Instant volume pricing on 10+ unit fleet orders.
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Floating Chat Widget anchored to bottom-right */}
      <OrrenProvider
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
        config={SUMMIT_DEFAULT_CONFIG}
      >
        <OrrenFloatingWidget defaultOpen={true} />
      </OrrenProvider>
    </SummitShell>
  );
}
