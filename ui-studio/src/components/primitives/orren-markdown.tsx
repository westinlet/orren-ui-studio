"use client";

import React, { useState } from "react";
import { Check, Copy, X } from "lucide-react";
import { cn, copyTextToClipboard } from "../../lib/utils";
import { renderBlocks, streamingTail } from "./parts/markdown-blocks";

export function MessageCopy({
  text,
  code = false,
  label: customLabel,
}: {
  text: string;
  code?: boolean;
  label?: string;
}) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  React.useEffect(() => {
    if (status === "idle") return;
    const timeout = setTimeout(() => setStatus("idle"), 1800);
    return () => clearTimeout(timeout);
  }, [status]);
  const label =
    status === "copied"
      ? "Copied"
      : status === "failed"
        ? "Copy failed"
        : customLabel ?? (code ? "Copy code" : "Copy answer");
  return (
    <button
      type="button"
      className={code ? "orren-code-copy" : "orren-copy-answer"}
      data-status={status}
      aria-label={label}
      title={label}
      onClick={async () => {
        const ok = await copyTextToClipboard(text);
        setStatus(ok ? "copied" : "failed");
      }}
    >
      {status === "copied" ? (
        <Check size={13} />
      ) : status === "failed" ? (
        <X size={13} />
      ) : (
        <Copy size={13} />
      )}
      <span
        aria-live="polite"
        className={!code ? "orren-sr-only" : undefined}
      >
        {code ? (status === "idle" ? "Copy" : label) : status === "idle" ? "" : label}
      </span>
    </button>
  );
}

const CodeBlock = React.memo(function CodeBlock({
  code,
  lang,
}: {
  code: string;
  lang?: string;
}) {
  return (
    <div className="orren-code-block">
      <div className="orren-code-header">
        <span className="orren-code-lang">{lang || "code"}</span>
        <MessageCopy text={code} code />
      </div>
      <pre className="orren-code-pre">
        <code>{code}</code>
      </pre>
    </div>
  );
});

export interface OrrenMarkdownProps {
  streaming?: boolean;
  content: string;
  className?: string;
}

const renderMarkdownCodeBlock = (code: string, lang: string, key: number) => (
  <CodeBlock key={key} code={code} lang={lang} />
);

export const OrrenMarkdown = React.memo(function OrrenMarkdown({
  content,
  className,
  streaming,
}: OrrenMarkdownProps) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  if (streaming) streamingTail(lines);
  const blocks = renderBlocks(lines, streaming, renderMarkdownCodeBlock);

  return <div className={cn("orren-md", className)}>{blocks}</div>;
});
