import { parseArtifactToolResult } from "@westinlet/orren-core";
import type {
  OrrenArtifactSummary,
  OrrenLiveToolCall,
  OrrenStep,
} from "../types";

export type ArtifactPickerScope = "session" | "all";

export interface ArtifactPickerPartition {
  pages: OrrenArtifactSummary[];
  images: OrrenArtifactSummary[];
  shared: OrrenArtifactSummary[];
  sessionTotalCount: number;
  allTotalCount: number;
}

function collectImageArtifactIdsFromResult(
  toolName: string | undefined,
  result: string | undefined,
  out: Set<string>
): void {
  if (toolName !== "generate_image" || typeof result !== "string") return;
  const trimmed = result.trim();
  if (!trimmed.startsWith("{")) return;
  try {
    const parsed = JSON.parse(trimmed) as {
      type?: unknown;
      images?: Array<{ artifactId?: unknown }>;
    };
    if (
      parsed.type !== "orren_generated_images" ||
      !Array.isArray(parsed.images)
    ) {
      return;
    }
    for (const img of parsed.images) {
      if (img && typeof img.artifactId === "string" && img.artifactId.trim()) {
        out.add(img.artifactId.trim());
      }
    }
  } catch {
    // Ignore non-JSON tool output.
  }
}

function collectToolArtifactIds(
  toolName: string | undefined,
  args: string | Record<string, unknown> | undefined,
  result: string | undefined,
  out: Set<string>
): void {
  const parsed = parseArtifactToolResult(result, toolName, args);
  if (parsed?.artifactId) {
    out.add(parsed.artifactId);
  }
  collectImageArtifactIdsFromResult(toolName, result, out);
}

/**
 * Collects every artifact ID referenced in the active chat session's tool steps,
 * live tool calls, or currently open artifact panel.
 */
export function collectSessionReferencedArtifactIds(params: {
  steps?: readonly OrrenStep[];
  liveTools?: readonly OrrenLiveToolCall[];
  activeArtifactId?: string | null;
}): Set<string> {
  const out = new Set<string>();
  if (params.activeArtifactId && params.activeArtifactId.trim()) {
    out.add(params.activeArtifactId.trim());
  }
  if (Array.isArray(params.steps)) {
    for (const step of params.steps) {
      if (step.kind !== "tool_call") continue;
      collectToolArtifactIds(
        step.toolName,
        step.toolArgs,
        step.toolResult,
        out
      );
    }
  }
  if (Array.isArray(params.liveTools)) {
    for (const tool of params.liveTools) {
      collectToolArtifactIds(tool.toolName, tool.args, tool.result, out);
    }
  }
  return out;
}

export function isArtifactInSession(
  artifact: OrrenArtifactSummary,
  activeSessionId: string | null,
  referencedIds: ReadonlySet<string>
): boolean {
  if (referencedIds.has(artifact._id)) return true;
  if (activeSessionId && artifact.sourceSessionId === activeSessionId) {
    return true;
  }
  return false;
}

export function formatArtifactFolder(path: string | null | undefined): string {
  if (!path) return "Root";
  const normalized = path.replace(/^\/+|\/+$/g, "");
  if (!normalized) return "Root";
  const parts = normalized.split("/").filter(Boolean);
  if (parts.length <= 1) return "Root";
  return parts.slice(0, -1).join(" / ");
}

export function formatRelativeArtifactTime(
  updatedAt: number | null | undefined,
  nowMs: number = Date.now()
): string {
  if (typeof updatedAt !== "number" || !Number.isFinite(updatedAt)) return "";
  const diffSec = Math.max(0, Math.floor((nowMs - updatedAt) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return "Yesterday";
  if (diffDay < 7) return `${diffDay}d ago`;
  const d = new Date(updatedAt);
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  return `${months[d.getMonth()] ?? ""} ${d.getDate()}`.trim();
}

export function formatArtifactImageDims(
  artifact: OrrenArtifactSummary
): string | null {
  if (
    typeof artifact.width === "number" &&
    typeof artifact.height === "number" &&
    artifact.width > 0 &&
    artifact.height > 0
  ) {
    return `${artifact.width}×${artifact.height}`;
  }
  if (artifact.aspectRatio && artifact.aspectRatio.trim()) {
    return artifact.aspectRatio.trim();
  }
  return null;
}

function matchesSearchQuery(
  artifact: OrrenArtifactSummary,
  normalizedQuery: string
): boolean {
  if (!normalizedQuery) return true;
  const hay = [
    artifact.title,
    artifact.path,
    artifact.type,
    artifact.snippet,
    artifact.imagePrompt,
    artifact.ownerName,
    Array.isArray(artifact.tags) ? artifact.tags.join(" ") : "",
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return hay.includes(normalizedQuery);
}

function sortByUpdatedDesc(
  a: OrrenArtifactSummary,
  b: OrrenArtifactSummary
): number {
  const ta = typeof a.updatedAt === "number" ? a.updatedAt : 0;
  const tb = typeof b.updatedAt === "number" ? b.updatedAt : 0;
  return tb - ta;
}

/**
 * Partitions personal and shared artifacts into Split-Shelf buckets (Pages, Images, Shared)
 * according to the active scope ("session" | "all") and search query.
 */
export function partitionArtifactsForPicker(params: {
  artifacts: readonly OrrenArtifactSummary[];
  shared: readonly OrrenArtifactSummary[];
  scope: ArtifactPickerScope;
  query: string;
  activeSessionId: string | null;
  referencedIds: ReadonlySet<string>;
}): ArtifactPickerPartition {
  const seenIds = new Set<string>();
  const personalDedup: OrrenArtifactSummary[] = [];
  const sharedDedup: OrrenArtifactSummary[] = [];

  for (const item of params.artifacts) {
    if (!item || seenIds.has(item._id)) continue;
    seenIds.add(item._id);
    personalDedup.push(item);
  }
  for (const item of params.shared) {
    if (!item || seenIds.has(item._id)) continue;
    seenIds.add(item._id);
    sharedDedup.push(item);
  }

  let sessionTotalCount = 0;
  for (const item of personalDedup) {
    if (isArtifactInSession(item, params.activeSessionId, params.referencedIds)) {
      sessionTotalCount += 1;
    }
  }
  for (const item of sharedDedup) {
    if (isArtifactInSession(item, params.activeSessionId, params.referencedIds)) {
      sessionTotalCount += 1;
    }
  }

  const allTotalCount = personalDedup.length + sharedDedup.length;
  const normalizedQuery = params.query.trim().toLowerCase();
  const inScope = (item: OrrenArtifactSummary) =>
    params.scope === "all" ||
    isArtifactInSession(item, params.activeSessionId, params.referencedIds);

  const pages: OrrenArtifactSummary[] = [];
  const images: OrrenArtifactSummary[] = [];
  const shared: OrrenArtifactSummary[] = [];

  for (const item of personalDedup) {
    if (!inScope(item) || !matchesSearchQuery(item, normalizedQuery)) continue;
    if (item.type === "image") {
      images.push(item);
    } else {
      pages.push(item);
    }
  }

  for (const item of sharedDedup) {
    if (!inScope(item) || !matchesSearchQuery(item, normalizedQuery)) continue;
    shared.push(item);
  }

  pages.sort(sortByUpdatedDesc);
  images.sort(sortByUpdatedDesc);
  shared.sort(sortByUpdatedDesc);

  return {
    pages,
    images,
    shared,
    sessionTotalCount,
    allTotalCount,
  };
}
