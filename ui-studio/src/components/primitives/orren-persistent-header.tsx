"use client";

import React from "react";
import { EnvironmentIcon, EnvironmentSelect } from "./environment-icon";
import { Monitor } from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import { cn } from "../../lib/utils";
import { OrrenSessionHeader } from "./orren-session-header";

export interface OrrenPersistentHeaderProps {
  className?: string;
  /**
   * "bar" renders the standard chat-panel header bar.
   * "embedded" renders borderless and self-themed so it can be placed directly
   * inside a host application's top navigation bar (including via React portals).
   */
  variant?: "bar" | "embedded";
  onToggleSidebar?: () => void;
  showFilesButton?: boolean;
  showScreenButton?: boolean;
  /** Optional controlled override for computer viewer state (defaults to OrrenProvider context). */
  viewerOpen?: boolean;
  onViewerOpenChange?: (open: boolean) => void;
  badgesSlot?: React.ReactNode;
  rightSlot?: React.ReactNode;
}

export function OrrenPersistentHeader({
  className,
  variant = "bar",
  onToggleSidebar,
  showFilesButton = true,
  showScreenButton = true,
  viewerOpen,
  onViewerOpenChange,
  badgesSlot,
  rightSlot,
}: OrrenPersistentHeaderProps) {
  const {
    config,
    themeCssVars,
    activePersistentThread,
    persistentAllowedEnvironments,
    persistentCanSwitchEnvironment,
    switchPersistentEnvironment,
    computerViewerOpen,
    setComputerViewerOpen,
    isRunning,
    readOnly,
  } = useOrren();

  if (!activePersistentThread) return null;

  const isViewerOpen = viewerOpen ?? computerViewerOpen;
  const toggleViewer = () => {
    if (onViewerOpenChange) {
      onViewerOpenChange(!isViewerOpen);
    } else {
      setComputerViewerOpen((prev) => !prev);
    }
  };

  const persistentBadges = (
    <div className="orren-persistent-header-badges">
      {persistentCanSwitchEnvironment && !readOnly ? (
        <EnvironmentSelect
          slug={activePersistentThread.trackedEnvironmentSlug}
          aria-label="Tracked environment"
          className="orren-persistent-env-select"
          value={activePersistentThread.trackedEnvironmentSlug}
          disabled={isRunning}
          onChange={(e) =>
            void switchPersistentEnvironment(
              activePersistentThread.agentId,
              e.target.value
            )
          }
          data-testid="persistent-env-select"
        >
          {persistentAllowedEnvironments.map((slug) => (
            <option key={slug} value={slug}>
              {slug.charAt(0).toUpperCase() + slug.slice(1)}
            </option>
          ))}
        </EnvironmentSelect>
      ) : (
        <span className="orren-persistent-env-pill">
          <EnvironmentIcon slug={activePersistentThread.trackedEnvironmentSlug} size={12} spaced />
          {activePersistentThread.trackedEnvironmentName}
        </span>
      )}
      {activePersistentThread.computerEnabled &&
        activePersistentThread.displayNumber !== null && (
          <span className="orren-persistent-disp-pill">
            Display :{activePersistentThread.displayNumber}
          </span>
        )}
      {badgesSlot}
    </div>
  );

  const persistentActions = (
    <>
      {showScreenButton && activePersistentThread.computerEnabled && (
        <div className="orren-persistent-header-actions">
          <button
            type="button"
            onClick={toggleViewer}
            className={cn(
              "orren-computer-btn",
              isViewerOpen && "orren-computer-btn-active"
            )}
            data-testid="persistent-toggle-screen-btn"
          >
            <Monitor size={13} />
            <span>{isViewerOpen ? "Hide Screen" : "Screen"}</span>
          </button>
        </div>
      )}
      {rightSlot}
    </>
  );

  const header = (
    <OrrenSessionHeader
      variant={variant}
      ignoreLayoutHide={variant === "embedded"}
      onToggleSidebar={onToggleSidebar}
      showNewChatButton={false}
      showFilesButton={showFilesButton}
      badgesSlot={persistentBadges}
      rightSlot={persistentActions}
      className={variant === "bar" ? className : undefined}
    />
  );

  if (variant === "embedded") {
    return (
      <div
        className={cn("orren-ui orren-embedded-root", className)}
        data-orren-theme={config.theme.mode}
        style={themeCssVars}
      >
        {header}
      </div>
    );
  }

  return header;
}
