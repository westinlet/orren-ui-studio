"use client";

import React, { useState } from "react";
import { Brain, ChevronDown, ChevronRight, Loader2 } from "lucide-react";
import type { OrrenReasoningDisplay } from "../../types";
import { OrrenMarkdown } from "./orren-markdown";
import { cn } from "../../lib/utils";

export interface OrrenReasoningBlockProps {
  content: string;
  display: OrrenReasoningDisplay;
  streaming?: boolean;
  className?: string;
}

export function OrrenReasoningBlock({
  content,
  display,
  streaming = false,
  className,
}: OrrenReasoningBlockProps) {
  const [expanded, setExpanded] = useState(false);
  const isOpen = display === "expanded" ? true : expanded;

  if (display === "hidden" || !content.trim()) return null;

  return (
    <div className={cn("orren-reasoning", className)}>
      <button
        aria-expanded={isOpen}
        type="button"
        className="orren-reasoning-toggle"
        onClick={() => setExpanded((v) => !v)}
        disabled={display === "expanded"}
      >
        <span className="orren-reasoning-title">
          {streaming ? (
            <Loader2 size={13} className="orren-spin" />
          ) : (
            <Brain size={13} />
          )}
          <span>{streaming ? "Thinking…" : "Reasoning"}</span>
        </span>
        {display !== "expanded" &&
          (isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />)}
      </button>
      {isOpen && <div className="orren-reasoning-body"><OrrenMarkdown content={content} /></div>}
    </div>
  );
}
