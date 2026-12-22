"use client";

import React from "react";
import {
  FileText,
  Image as ImageIcon,
  Loader2,
  ArrowUpRight,
  GitMerge,
  Sparkles,
} from "lucide-react";
import { cn } from "../../lib/utils";
import type { OrrenArtifactCardPayload } from "../../types";

export interface OrrenArtifactCardProps {
  artifact?: OrrenArtifactCardPayload | null;
  title?: string;
  artifactType?: "page" | "image";
  path?: string;
  revision?: number;
  status?: "running" | "complete" | "error";
  isActive?: boolean;
  onOpen?: (artifactId: string) => void;
  className?: string;
}

export function OrrenArtifactCard({
  artifact,
  title,
  artifactType,
  path,
  revision,
  status = "complete",
  isActive = false,
  onOpen,
  className,
}: OrrenArtifactCardProps) {
  const resolvedTitle = artifact?.title ?? title ?? "Untitled Page";
  const resolvedType = artifact?.artifactType ?? artifactType ?? "page";
  const resolvedPath = artifact?.path ?? path ?? "";
  const resolvedRev = artifact?.revision ?? revision;
  const artifactId = artifact?.artifactId ?? "";
  const isRunning = status === "running";
  const isImage = resolvedType === "image";

  const statusLabel = isRunning
    ? isImage
      ? "Saving image…"
      : "Updating page…"
    : artifact?.event === "updated"
      ? artifact.merged
        ? `Updated & merged · v${resolvedRev ?? 1}`
        : `Updated · v${resolvedRev ?? 1}`
      : isImage
        ? "Saved Image Artifact"
        : `Created Page · v${resolvedRev ?? 1}`;

  return (
    <button
      type="button"
      className={cn(
        "orren-artifact-card",
        isActive && "orren-artifact-card-active",
        isRunning && "orren-artifact-card-running",
        className
      )}
      disabled={!artifactId || isRunning}
      onClick={() => {
        if (artifactId) onOpen?.(artifactId);
      }}
    >
      <div className="orren-artifact-card-icon">
        {isRunning ? (
          <Loader2 size={16} className="orren-spin" />
        ) : isImage ? (
          <ImageIcon size={16} />
        ) : (
          <FileText size={16} />
        )}
      </div>

      <div className="orren-artifact-card-body">
        <div className="orren-artifact-card-title">{resolvedTitle}</div>
        <div className="orren-artifact-card-meta">
          {artifact?.merged ? (
            <GitMerge size={11} />
          ) : (
            <Sparkles size={11} />
          )}
          <span>{statusLabel}</span>
          {resolvedPath && (
            <>
              <span className="orren-artifact-dot">·</span>
              <span className="orren-artifact-card-path">{resolvedPath}</span>
            </>
          )}
        </div>
      </div>

      {artifactId && !isRunning && (
        <div className="orren-artifact-card-action">
          <span>{isActive ? "Open" : "View"}</span>
          <ArrowUpRight size={14} />
        </div>
      )}
    </button>
  );
}
