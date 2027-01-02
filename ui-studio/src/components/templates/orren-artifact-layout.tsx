"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronUp, Database, FileText, Image as ImageIcon, Maximize2, Minimize2, Minus, X } from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import {
  artifactWidth,
  shouldExpandArtifactForReview,
} from "../../lib/artifact-layout";
import { cn } from "../../lib/utils";
import type { OrrenArtifactDetail } from "../../types";
import { OrrenArtifactPanel } from "../primitives/orren-artifact-panel";
import { recordArtifactClientAuthIdentity } from "../primitives/parts/artifact-panel-hooks";
import {
  OrrenDatabasePanel,
  type OrrenDatabasePanelSummary,
} from "../primitives/orren-databases";

type Layout = "split" | "expanded" | "minimized";
type ArtifactSummary = Pick<OrrenArtifactDetail, "_id" | "type" | "title" | "revision">;

function ResizeHandle({
  width,
  change,
  label = "Artifact width",
}: {
  width: number;
  change: (width: number) => void;
  label?: string;
}) {
  const drag = useRef<{ start: number; width: number; available: number; next: number } | null>(null);
  return (
    <div
      className="orren-split-resizer"
      role="separator"
      aria-label={label}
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

function PanelWindowControls({
  minimizeRef,
  expanded,
  expandLabel,
  onMinimize,
  onToggleExpand,
}: {
  minimizeRef: React.RefObject<HTMLButtonElement | null>;
  expanded: boolean;
  expandLabel: string;
  onMinimize: () => void;
  onToggleExpand: () => void;
}) {
  return (
    <>
      <button
        type="button"
        className="orren-icon-btn"
        ref={minimizeRef}
        onClick={onMinimize}
        title="Minimize to chat"
        aria-label="Minimize to chat"
      >
        <Minus size={16} />
      </button>
      <button
        type="button"
        className="orren-icon-btn orren-artifact-expand"
        onClick={onToggleExpand}
        title={expandLabel}
        aria-label={expandLabel}
      >
        {expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
      </button>
    </>
  );
}

function PanelResumePill({
  restoreRef,
  icon,
  title,
  meta,
  restoreTitle,
  closeLabel,
  onRestore,
  onClose,
}: {
  restoreRef: React.RefObject<HTMLButtonElement | null>;
  icon: React.ReactNode;
  title: string;
  meta?: string;
  restoreTitle: string;
  closeLabel: string;
  onRestore: () => void;
  onClose: () => void;
}) {
  return (
    <div className="orren-artifact-resume">
      <button type="button" ref={restoreRef} onClick={onRestore} title={restoreTitle}>
        {icon}
        <span className="orren-truncate">{title}</span>
        {meta && <small>{meta}</small>}
        <ChevronUp size={16} />
      </button>
      <button className="orren-icon-btn" type="button" aria-label={closeLabel} onClick={onClose}>
        <X size={15} />
      </button>
    </div>
  );
}

function useFloatingDockState(params: {
  authIdentityKey: string;
  id: string | null;
  dbId: string | null;
  artifactOpenSignal: number | undefined;
  databaseOpenSignal: number | undefined;
  closeArtifact: () => void;
  closeDatabase: () => void;
  restoreRef: React.RefObject<HTMLButtonElement | null>;
  minimizeRef: React.RefObject<HTMLButtonElement | null>;
}) {
  const {
    authIdentityKey, id, dbId, artifactOpenSignal, databaseOpenSignal,
    closeArtifact, closeDatabase, restoreRef, minimizeRef,
  } = params;
  const [layout, setLayout] = useState<Layout>("split");
  const [summaryState, setSummaryState] = useState<{
    authIdentityKey: string;
    summary: ArtifactSummary;
  } | null>(null);
  const [dbSummaryState, setDbSummaryState] = useState<{
    authIdentityKey: string;
    summary: OrrenDatabasePanelSummary;
  } | null>(null);
  const [leavingState, setLeavingState] = useState<{
    authIdentityKey: string;
    kind: "artifact" | "database";
    id: string;
  } | null>(null);
  const prevIdentityRef = useRef(authIdentityKey);

  useEffect(() => {
    if (prevIdentityRef.current === authIdentityKey) return;
    prevIdentityRef.current = authIdentityKey;
    setLeavingState(null);
    setSummaryState(null);
    setDbSummaryState(null);
    setLayout("split");
  }, [authIdentityKey]);

  // Preserve editor and composer state across all layouts. Explicit opens, including
  // another click on the same message card, should bring the panel back.
  useEffect(() => {
    if (id) {
      setLeavingState(null);
      setLayout("split");
    }
  }, [id, artifactOpenSignal]);

  useEffect(() => {
    if (dbId && !id) {
      setLeavingState(null);
      setLayout("split");
    }
  }, [dbId, id, databaseOpenSignal]);

  useEffect(() => {
    if (!leavingState) return;
    const timer = setTimeout(() => setLeavingState(null), 220);
    return () => clearTimeout(timer);
  }, [leavingState]);

  const handleSummaryChange = useCallback(
    (nextSummary: ArtifactSummary) => {
      setSummaryState((prev) => {
        if (
          prev &&
          prev.authIdentityKey === authIdentityKey &&
          prev.summary._id === nextSummary._id &&
          prev.summary.title === nextSummary.title &&
          prev.summary.revision === nextSummary.revision &&
          prev.summary.type === nextSummary.type
        ) {
          return prev;
        }
        return { authIdentityKey, summary: nextSummary };
      });
    },
    [authIdentityKey]
  );

  const handleDbSummaryChange = useCallback(
    (nextSummary: OrrenDatabasePanelSummary) => {
      setDbSummaryState((prev) => {
        if (
          prev &&
          prev.authIdentityKey === authIdentityKey &&
          prev.summary.databaseId === nextSummary.databaseId &&
          prev.summary.databaseName === nextSummary.databaseName &&
          prev.summary.tableName === nextSummary.tableName
        ) {
          return prev;
        }
        return { authIdentityKey, summary: nextSummary };
      });
    },
    [authIdentityKey]
  );

  const startLeaving = (kind: "artifact" | "database", targetId: string | null) => {
    if (targetId && !window.matchMedia("(prefers-reduced-motion: reduce)").matches && layout !== "minimized") {
      setLeavingState({ authIdentityKey, kind, id: targetId });
    }
  };

  const closeCurrentArtifact = () => {
    startLeaving("artifact", id);
    closeArtifact();
  };

  const closeCurrentDatabase = () => {
    startLeaving("database", dbId);
    closeDatabase();
  };

  const toggleMinimized = () => {
    const opening = layout === "minimized";
    setLayout(opening ? "split" : "minimized");
    requestAnimationFrame(() => (opening ? minimizeRef : restoreRef).current?.focus({ preventScroll: true }));
  };

  const leaving = leavingState?.authIdentityKey === authIdentityKey ? leavingState : null;
  const summary = summaryState?.authIdentityKey === authIdentityKey ? summaryState.summary : undefined;
  const dbSummary = dbSummaryState?.authIdentityKey === authIdentityKey ? dbSummaryState.summary : undefined;
  const mountedId = id ?? (leaving?.kind === "artifact" ? leaving.id : null);
  const mountedDbId = !mountedId ? (dbId ?? (leaving?.kind === "database" ? leaving.id : null)) : null;

  return {
    layout,
    setLayout,
    details: summary?._id === id ? summary : null,
    dbDetails: dbSummary?.databaseId === dbId ? dbSummary : null,
    mountedId,
    mountedDbId,
    handleSummaryChange,
    handleDbSummaryChange,
    closeCurrentArtifact,
    closeCurrentDatabase,
    toggleMinimized,
  };
}

export function OrrenArtifactLayout({ children, className, composer, footer }: {
  children: React.ReactNode;
  className?: string;
  composer: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const { authIdentityKey, activeArtifactId, artifactOpenSignal, artifactRefreshSignal, client, config,
    closeArtifact, sendArtifactCommentsToAgent, activeDatabaseId, activeTableId,
    databaseOpenSignal, databaseRefreshSignal, closeDatabase } = useOrren();
  const [width, setWidth] = useState(54);
  const restore = useRef<HTMLButtonElement>(null);
  const minimize = useRef<HTMLButtonElement>(null);
  const dock = useRef<HTMLElement>(null);
  if (client) {
    recordArtifactClientAuthIdentity(client, authIdentityKey);
  }
  const enabled = client && config.behavior.allowArtifacts !== false;
  const dbEnabled = client && config.behavior.allowDatabases !== false;
  const id = enabled ? activeArtifactId : null;
  const dbId = !id && dbEnabled ? activeDatabaseId : null;
  const hasAnyPanel = Boolean(id || dbId);

  const {
    layout,
    setLayout,
    details,
    dbDetails,
    mountedId,
    mountedDbId,
    handleSummaryChange,
    handleDbSummaryChange,
    closeCurrentArtifact,
    closeCurrentDatabase,
    toggleMinimized,
  } = useFloatingDockState({
    authIdentityKey,
    id,
    dbId,
    artifactOpenSignal,
    databaseOpenSignal,
    closeArtifact,
    closeDatabase,
    restoreRef: restore,
    minimizeRef: minimize,
  });

  const expanded = layout === "expanded";
  const artifactExpandLabel = expanded ? "Return to split view" : "Expand artifact";
  const dbExpandLabel = expanded ? "Return to split view" : "Expand database";

  const handleRequestExpandForReview = useCallback(() => {
    const dockEl = dock.current;
    const shellEl = dockEl?.parentElement;
    if (!dockEl || !shellEl) return;
    const panelEl = dockEl.querySelector<HTMLElement>(".orren-artifact-panel");
    const panelWidth = panelEl?.offsetWidth ?? dockEl.offsetWidth;
    const shellWidth = shellEl.clientWidth;
    if (
      shouldExpandArtifactForReview({
        layout,
        artifactType: details?.type ?? "page",
        panelWidth,
        shellWidth,
      })
    ) {
      setLayout("expanded");
    }
  }, [details?.type, layout, setLayout]);

  return (
    <div
      className={cn("orren-chat-panel-shell", hasAnyPanel && "has-artifact-panel", className)}
      data-panel={hasAnyPanel ? layout : "closed"}
      style={{ "--orren-panel-width": width + "%" } as React.CSSProperties}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !hasAnyPanel || e.defaultPrevented || layout === "minimized") return;
        if ((e.target as HTMLElement).closest('input,textarea,select,[contenteditable="true"],[role="dialog"]')) return;
        if (!expanded && !dock.current?.contains(e.target as Node)) return;
        e.preventDefault();
        if (expanded) setLayout("split");
        else toggleMinimized();
      }}
    >
      <div className="orren-chat-panel">
        {children}
        {id && layout === "minimized" && (
          <PanelResumePill
            restoreRef={restore}
            icon={details?.type === "image" ? <ImageIcon size={16} /> : <FileText size={16} />}
            title={details?.title || "Artifact"}
            meta={details ? `v${details.revision}` : undefined}
            restoreTitle="Restore artifact"
            closeLabel="Close artifact panel"
            onRestore={toggleMinimized}
            onClose={closeCurrentArtifact}
          />
        )}
        {dbId && !id && layout === "minimized" && (
          <PanelResumePill
            restoreRef={restore}
            icon={<Database size={16} />}
            title={dbDetails?.databaseName || "Database"}
            meta={dbDetails?.tableName}
            restoreTitle="Restore database"
            closeLabel="Close database panel"
            onRestore={toggleMinimized}
            onClose={closeCurrentDatabase}
          />
        )}
        {composer}
        {footer}
      </div>
      {enabled && mountedId && (
        <aside className="orren-chat-artifact-dock" aria-label="Artifact" ref={dock}>
          <ResizeHandle width={width} change={setWidth} label="Artifact width" />
          <OrrenArtifactPanel
            key={`${authIdentityKey}:${mountedId}`}
            artifactId={mountedId}
            authIdentityKey={authIdentityKey}
            client={client}
            refreshSignal={artifactRefreshSignal}
            onSendCommentsToAgent={sendArtifactCommentsToAgent}
            onClose={closeCurrentArtifact}
            onRequestExpand={handleRequestExpandForReview}
            onSummaryChange={handleSummaryChange}
            windowControls={
              <PanelWindowControls
                minimizeRef={minimize}
                expanded={expanded}
                expandLabel={artifactExpandLabel}
                onMinimize={toggleMinimized}
                onToggleExpand={() => setLayout(expanded ? "split" : "expanded")}
              />
            }
          />
        </aside>
      )}
      {dbEnabled && mountedDbId && (
        <aside className="orren-chat-artifact-dock" aria-label="Database" ref={dock}>
          <ResizeHandle width={width} change={setWidth} label="Database width" />
          <OrrenDatabasePanel
            key={`${authIdentityKey}:${mountedDbId}`}
            client={client}
            databaseId={mountedDbId}
            authIdentityKey={authIdentityKey}
            initialTableId={activeTableId}
            refreshSignal={databaseRefreshSignal}
            onClose={closeCurrentDatabase}
            onSummaryChange={handleDbSummaryChange}
            windowControls={
              <PanelWindowControls
                minimizeRef={minimize}
                expanded={expanded}
                expandLabel={dbExpandLabel}
                onMinimize={toggleMinimized}
                onToggleExpand={() => setLayout(expanded ? "split" : "expanded")}
              />
            }
          />
        </aside>
      )}
    </div>
  );
}
