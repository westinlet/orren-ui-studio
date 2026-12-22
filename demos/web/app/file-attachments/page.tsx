"use client";

import React from "react";
import { OrrenChatPanel, OrrenProvider } from "@westinlet/orren-ui-studio";
import { Download, Image as ImageIcon, Paperclip } from "lucide-react";
import { SummitShell } from "@/components/summit-shell";
import { SUMMIT_CUSTOMERS } from "@/lib/summit-data";
import {
  GATEWAY_URL,
  SUMMIT_DEFAULT_CONFIG,
  requestEmbedToken,
} from "@/lib/orren-client-config";

const customer = SUMMIT_CUSTOMERS[0]!;

export default function FileAttachmentsDemoPage() {
  return (
    <SummitShell
      title="File & Image Attachments + Gallery Lightbox"
      badge='imageAttachmentDisplay: "thumbnails"'
    >
      <div className="mx-auto grid max-w-7xl gap-6 px-5 py-6 lg:grid-cols-[0.85fr_1.3fr]">
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#e3dfd5] bg-white p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#13211b]">
              <ImageIcon className="h-4 w-4 text-[#143d2b]" />
              Damaged Shipment Photo Inspection
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#55665d]">
              With <code>behavior.allowFileUploads: true</code> and{" "}
              <code>layout.imageAttachmentDisplay: &quot;thumbnails&quot;</code>
              , customers can drag-and-drop photos, invoices, or packing slips
              directly into the composer, preview thumbnails inline, and click
              any image to open the full-viewport gallery lightbox.
            </p>

            <div className="mt-4 rounded-xl border border-[#efeae0] bg-[#faf8f4] p-4">
              <div className="text-xs font-semibold text-[#13211b]">
                Try it immediately
              </div>
              <p className="mt-1 text-xs text-[#55665d]">
                Download this sample Summit Supply damaged-crate packing photo
                and drag it onto the chat composer on the right.
              </p>
              <a
                href="/sample-damaged-crate.svg"
                download="summit-damaged-crate-SS-2026-4812.svg"
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#143d2b] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0f2f21]"
              >
                <Download className="h-3.5 w-3.5" />
                Download Sample Crate Photo
              </a>
            </div>

            <div className="mt-4 flex items-center gap-2 text-[11px] text-[#55665d]">
              <Paperclip className="h-3.5 w-3.5 text-[#143d2b]" />
              Supports PNG, JPEG, WebP, PDF, CSV, TXT &amp; Markdown uploads.
            </div>
          </div>
        </div>

        <div className="h-[660px] overflow-hidden rounded-2xl border border-[#e3dfd5] bg-white shadow-xs">
          <OrrenProvider
            gatewayUrl={GATEWAY_URL}
            getClientToken={() =>
              requestEmbedToken({
                personaId: customer.id,
                includeServerContext: true,
              })
            }
            user={{ name: customer.name, avatarUrl: customer.avatarUrl }}
            config={{
              ...SUMMIT_DEFAULT_CONFIG,
              layout: {
                ...SUMMIT_DEFAULT_CONFIG.layout!,
                imageAttachmentDisplay: "thumbnails",
              },
              behavior: {
                ...SUMMIT_DEFAULT_CONFIG.behavior!,
                allowFileUploads: true,
              },
              identity: {
                ...SUMMIT_DEFAULT_CONFIG.identity,
                welcomeTitle: "Summit Claims & Damage Desk",
                welcomeSubtitle:
                  "Attach a photo of damaged gear or a PDF packing slip — thumbnails render inline with a click-to-zoom lightbox.",
                starterPrompts: [
                  "I uploaded a photo of our damaged tent crate from order SS-2026-4812 — can you start an expedited replacement?",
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
