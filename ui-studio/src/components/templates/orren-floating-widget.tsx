"use client";

import React, { useState } from "react";
import { MessageSquare, X } from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import { cn } from "../../lib/utils";
import { OrrenChatPanel } from "./orren-chat-panel";

export interface OrrenFloatingWidgetProps {
  className?: string;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** When true, positions relative to parent container (great for previews); otherwise fixed bottom-right. */
  contained?: boolean;
}

export function OrrenFloatingWidget({
  className,
  defaultOpen = true,
  open: controlledOpen,
  onOpenChange,
  contained = false,
}: OrrenFloatingWidgetProps) {
  const { config } = useOrren();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isOpen = controlledOpen ?? uncontrolledOpen;

  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
  };

  return (
    <div
      className={cn(
        "orren-widget-anchor",
        contained && "orren-widget-contained",
        className
      )}
    >
      {isOpen && (
        <div className="orren-widget-popover" role="dialog" aria-label={config.identity.agentName}>
          <OrrenChatPanel
            className="orren-widget-panel"
            headerRightSlot={
              <button
                type="button"
                className="orren-icon-btn"
                onClick={() => setOpen(false)}
                aria-label="Minimize chat"
              >
                <X size={15} />
              </button>
            }
          />
        </div>
      )}

      <button
        type="button"
        className="orren-widget-launcher"
        onClick={() => setOpen(!isOpen)}
        aria-expanded={isOpen}
      >
        {isOpen ? <X size={17} /> : <MessageSquare size={17} />}
        {config.identity.launcherLabel && (
          <span>{isOpen ? "Close" : config.identity.launcherLabel}</span>
        )}
      </button>
    </div>
  );
}
