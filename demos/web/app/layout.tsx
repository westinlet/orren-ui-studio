import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Summit Supply — Orren UI Studio & API Demos",
  description:
    "Reference SaaS customer portal demonstrating Orren UI Studio, server-minted embed tokens, custom context injection, prepopulated memory, persistent sessions, and raw REST/SSE integrations.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
