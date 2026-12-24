"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronUp, FileText, Image as ImageIcon, Maximize2, Minimize2, Minus, X } from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import { artifactWidth } from "../../lib/artifact-layout";
import { cn } from "../../lib/utils";
import type { OrrenArtifactDetail } from "../../types";
import { OrrenArtifactPanel } from "../primitives/orren-artifact-panel";
import { OrrenDatabasePanel } from "../primitives/orren-databases";

type Layout = "split" | "expanded" | "minimized";
type Summary = Pick<OrrenArtifactDetail, "_id" | "type" | "title" | "revision">;

function ResizeHandle({ width, change }: { width: number; change: (width: number) => void }) {
  const drag = useRef<{ start: number; width: number; available: number; next: number } | null>(null);
  return (
    <div
      className="orren-split-resizer"
      role="separator"
      aria-label="Artifact width"
      aria-orientation="vertical"
      aria-valuenow={Math.round(width)}
      aria-valuemin={30}
      aria-valuemax={68}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        const dock = e.currentTarget.parentElement!;
        const available = dock.parentElement!.clientWidth;
        if (available > 710) {
          change(artifactWidth(dock.offsetWidth * 100 / available + (e.key === "ArrowLeft" ? 4 : -4), available));
        }
      }}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        const dock = e.currentTarget.parentElement!;
        const shell = dock.parentElement!;
        drag.current = { start: e.clientX, width: dock.offsetWidth, available: shell.clientWidth, next: width };
        e.currentTarget.setPointerCapture(e.pointerId);
        shell.dataset.resizing = "true";
      }}
      onPointerMove={(e) => {
        if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const { width, start, available } = drag.current;
        // Don't re-render the editor or the transcript on every pointer event.
        const next = artifactWidth((width + start - e.clientX) * 100 / available, available);
        drag.current.next = next;
        e.currentTarget.parentElement!.parentElement!.style.setProperty("--orren-panel-width", next + "%");
        e.currentTarget.setAttribute("aria-valuenow", String(Math.round(next)));
      }}
      onLostPointerCapture={(e) => {
        if (drag.current) change(drag.current.next);
        drag.current = null;
        delete e.currentTarget.parentElement!.parentElement!.dataset.resizing;
      }}
    />
  );
}

export function OrrenArtifactLayout({ children, className, composer, footer }: {
  children: React.ReactNode;
  className?: string;
  composer: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const { activeArtifactId, artifactOpenSignal, artifactRefreshSignal, client, config,
    closeArtifact, sendArtifactCommentsToAgent, activeDatabaseId, activeTableId,
    databaseRefreshSignal, closeDatabase } = useOrren();
  const [width, setWidth] = useState(54);
  const [summary, setSummary] = useState<Summary>();
  const [layout, setLayout] = useState<Layout>("split");
  const [leaving, setLeaving] = useState<string | null>(null);
  const restore = useRef<HTMLButtonElement>(null);
  const minimize = useRef<HTMLButtonElement>(null);
  const dock = useRef<HTMLElement>(null);
  const enabled = client && config.behavior.allowArtifacts !== false;
  const dbEnabled = client && config.behavior.allowDatabases !== false;
  const id = enabled ? activeArtifactId : null;
  const dbId = !id && dbEnabled ? activeDatabaseId : null;
  const mountedId = id ?? leaving;
  const hasAnyPanel = Boolean(id || dbId);

  // Preserve editor and composer state across all layouts. Explicit opens, including
  // another click on the same message card, should bring the artifact back.
  useEffect(() => {
    if (id) {
      setLeaving(null);
      setLayout("split");
    }
  }, [id, artifactOpenSignal]);

  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => setLeaving(null), 220);
    return () => clearTimeout(timer);
  }, [leaving]);

  function close() {
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches && layout !== "minimized") {
      setLeaving(id);
    }
    closeArtifact();
  }

  function toggleMinimized() {
    const opening = layout === "minimized";
    setLayout(opening ? "split" : "minimized");
    requestAnimationFrame(() => (opening ? minimize : restore).current?.focus({ preventScroll: true }));
  }

  const expanded = layout === "expanded";
  const details = summary?._id === id ? summary : null;
  const expandLabel = expanded ? "Return to split view" : "Expand artifact";

  return (
    <div
      className={cn("orren-chat-panel-shell", hasAnyPanel && "has-artifact-panel", className)}
      data-panel={hasAnyPanel ? layout : "closed"}
      style={{ "--orren-panel-width": width + "%" } as React.CSSProperties}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !id || e.defaultPrevented || layout === "minimized") return;
        if ((e.target as HTMLElement).closest('input,textarea,[contenteditable="true"],[role="dialog"]')) return;
        if (!expanded && !dock.current?.contains(e.target as Node)) return;
        e.preventDefault();
        if (expanded) setLayout("split");
        else toggleMinimized();
      }}
    >
      <div className="orren-chat-panel">
        {children}
        {id && layout === "minimized" && (
          <div className="orren-artifact-resume">
            <button type="button" ref={restore} onClick={toggleMinimized} title="Restore artifact">
              {details?.type === "image" ? <ImageIcon size={16} /> : <FileText size={16} />}
              <span className="orren-truncate">{details?.title || "Artifact"}</span>
              {details && <small>v{details.revision}</small>}
              <ChevronUp size={16} />
            </button>
            <button className="orren-icon-btn" type="button" aria-label="Close artifact panel" onClick={close}>
              <X size={15} />
            </button>
          </div>
        )}
        {composer}
        {footer}
      </div>
      {enabled && mountedId && (
        <aside className="orren-chat-artifact-dock" aria-label="Artifact" ref={dock}>
          <ResizeHandle width={width} change={setWidth} />
          <OrrenArtifactPanel
            key={mountedId}
            artifactId={mountedId}
            client={client}
            refreshSignal={artifactRefreshSignal}
            onSendCommentsToAgent={sendArtifactCommentsToAgent}
            onClose={close}
            onSummaryChange={setSummary}
            windowControls={
              <>
                <button type="button" className="orren-icon-btn" ref={minimize}
                  onClick={toggleMinimized} title="Minimize to chat" aria-label="Minimize to chat">
                  <Minus size={16} />
                </button>
                <button type="button" className="orren-icon-btn orren-artifact-expand"
                  onClick={() => setLayout(expanded ? "split" : "expanded")}
                  title={expandLabel} aria-label={expandLabel}>
                  {expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                </button>
              </>
            }
          />
        </aside>
      )}
      {dbEnabled && dbId && !mountedId && (
        <aside className="orren-chat-artifact-dock" aria-label="Database" ref={dock}>
          <ResizeHandle width={width} change={setWidth} />
          <OrrenDatabasePanel
            key={dbId}
            client={client}
            databaseId={dbId}
            initialTableId={activeTableId}
            refreshSignal={databaseRefreshSignal}
            onClose={closeDatabase}
          />
        </aside>
      )}
    </div>
  );
}
