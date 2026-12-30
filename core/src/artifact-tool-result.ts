export type OrrenCoreArtifactType = "page" | "image";

export interface OrrenArtifactCardPayload {
  type: "orren_artifact";
  event: "created" | "updated" | "comment_replied";
  artifactId: string;
  artifactType: OrrenCoreArtifactType;
  title: string;
  path: string;
  revision: number;
  tags?: string[];
  merged?: boolean;
}

const ARTIFACT_CARD_TOOL_SET = new Set([
  "artifact_create_page",
  "artifact_create",
  "artifact_edit_page",
  "artifact_update",
  "artifact_edit",
  "artifact_save_image",
]);

const ARTIFACT_EDIT_TOOL_SET = new Set([
  "artifact_edit_page",
  "artifact_update",
  "artifact_edit",
]);

export function isArtifactCardToolName(toolName: string | undefined): boolean {
  return typeof toolName === "string" && ARTIFACT_CARD_TOOL_SET.has(toolName);
}

function parseArgsObject(
  args?: string | Record<string, unknown>
): Record<string, unknown> {
  if (!args) return {};
  if (typeof args === "object") return args;
  try {
    const parsed: unknown = JSON.parse(args);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function positiveFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 1
    ? Math.floor(value)
    : null;
}

function extractJsonStringField(raw: string, key: string): string | null {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`"${escapedKey}"\\s*:\\s*("(?:\\\\.|[^"\\\\])*")`);
  const match = pattern.exec(raw);
  if (!match?.[1]) return null;
  try {
    const decoded: unknown = JSON.parse(match[1]);
    return nonEmptyString(decoded);
  } catch {
    return null;
  }
}

function extractJsonNumberField(raw: string, key: string): number | null {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`"${escapedKey}"\\s*:\\s*(\\d+(?:\\.\\d+)?)`);
  const match = pattern.exec(raw);
  if (!match?.[1]) return null;
  const num = Number(match[1]);
  return positiveFiniteNumber(num);
}

function extractFirstHeadingFromMarkdownPrefix(raw: string): string | null {
  const marker = /"markdown"\s*:\s*"/.exec(raw);
  if (!marker) return null;
  const slice = raw.slice(marker.index + marker[0].length, marker.index + marker[0].length + 400);
  const firstLine = slice.split(/\\r\\n|\\n/)[0] ?? "";
  const headingMatch = /^#{1,3}\s+(.+)$/.exec(firstLine.trim());
  if (!headingMatch?.[1]) return null;
  const cleaned = headingMatch[1]
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, "\\")
    .trim();
  return cleaned.length > 0 ? cleaned.slice(0, 120) : null;
}

function parseJsonArtifactResult(
  parsed: Record<string, unknown>,
  toolName: string | undefined,
  argsObj: Record<string, unknown>
): OrrenArtifactCardPayload | null {
  if (parsed.conflict === true || parsed.ok === false) {
    return null;
  }

  const isEditTool = Boolean(toolName && ARTIFACT_EDIT_TOOL_SET.has(toolName));
  const isImageTool = toolName === "artifact_save_image";

  // 1. Canonical `orren_artifact` card payload.
  if (parsed.type === "orren_artifact") {
    const artifactId = nonEmptyString(parsed.artifactId);
    const title = nonEmptyString(parsed.title);
    if (!artifactId || !title) return null;
    const event =
      parsed.event === "updated" || parsed.event === "comment_replied"
        ? parsed.event
        : isEditTool
          ? "updated"
          : "created";
    const artifactType: OrrenCoreArtifactType =
      parsed.artifactType === "image" || isImageTool ? "image" : "page";
    return {
      type: "orren_artifact",
      event,
      artifactId,
      artifactType,
      title,
      path: nonEmptyString(parsed.path) ?? `/${title}`,
      revision: positiveFiniteNumber(parsed.revision) ?? 1,
      tags: Array.isArray(parsed.tags)
        ? parsed.tags.filter((t): t is string => typeof t === "string")
        : undefined,
      merged: Boolean(parsed.merged),
    };
  }

  // 2. Backward-compatible parsing for pre-envelope raw Convex responses
  //    (`serializeArtifactFull` for create/save_image, `editPageCore` for edit).
  const artifactId =
    nonEmptyString(parsed.artifactId) ??
    nonEmptyString(parsed._id) ??
    nonEmptyString(argsObj.artifactId);
  if (!artifactId) return null;

  const hasPositiveArtifactSignal =
    parsed.type === "page" ||
    parsed.type === "image" ||
    parsed.ok === true ||
    (typeof parsed.title === "string" &&
      (typeof parsed.revision === "number" || typeof parsed.path === "string"));
  if (!hasPositiveArtifactSignal) return null;

  const artifactType: OrrenCoreArtifactType =
    parsed.artifactType === "image" || parsed.type === "image" || isImageTool
      ? "image"
      : "page";
  const title =
    nonEmptyString(parsed.title) ??
    nonEmptyString(argsObj.title) ??
    (artifactType === "image" ? "Saved Image" : "Untitled Page");
  const baseRevision = positiveFiniteNumber(argsObj.baseRevision);
  const revision =
    positiveFiniteNumber(parsed.revision) ??
    (isEditTool && baseRevision !== null ? baseRevision + 1 : 1);

  return {
    type: "orren_artifact",
    event:
      parsed.event === "updated" || parsed.event === "comment_replied"
        ? parsed.event
        : isEditTool
          ? "updated"
          : "created",
    artifactId,
    artifactType,
    title,
    path: nonEmptyString(parsed.path) ?? `/${title}`,
    revision,
    tags: Array.isArray(parsed.tags)
      ? parsed.tags.filter((t): t is string => typeof t === "string")
      : undefined,
    merged: Boolean(parsed.merged),
  };
}

function parseTruncatedArtifactResult(
  raw: string,
  toolName: string | undefined,
  argsObj: Record<string, unknown>
): OrrenArtifactCardPayload | null {
  if (!toolName || !ARTIFACT_CARD_TOOL_SET.has(toolName)) return null;
  if (!raw.trimStart().startsWith("{")) return null;
  if (/"conflict"\s*:\s*true\b/.test(raw) || /"ok"\s*:\s*false\b/.test(raw)) {
    return null;
  }

  const looksLikeArtifactPayload =
    /"(?:_id|artifactId|markdown|title)"\s*:/.test(raw) ||
    /"conflict"\s*:\s*false\b/.test(raw) ||
    /"ok"\s*:\s*true\b/.test(raw);
  if (!looksLikeArtifactPayload) return null;

  const artifactId =
    extractJsonStringField(raw, "artifactId") ??
    extractJsonStringField(raw, "_id") ??
    nonEmptyString(argsObj.artifactId);
  if (!artifactId) return null;

  const isEditTool = ARTIFACT_EDIT_TOOL_SET.has(toolName);
  const rawType = extractJsonStringField(raw, "artifactType") ?? extractJsonStringField(raw, "type");
  const artifactType: OrrenCoreArtifactType =
    rawType === "image" || toolName === "artifact_save_image" ? "image" : "page";

  const title =
    extractJsonStringField(raw, "title") ??
    nonEmptyString(argsObj.title) ??
    extractFirstHeadingFromMarkdownPrefix(raw) ??
    (artifactType === "image" ? "Saved Image" : "Page");
  const path = extractJsonStringField(raw, "path") ?? "";
  const baseRevision = positiveFiniteNumber(argsObj.baseRevision);
  const revision =
    extractJsonNumberField(raw, "revision") ??
    (isEditTool && baseRevision !== null ? baseRevision + 1 : 1);

  return {
    type: "orren_artifact",
    event: isEditTool ? "updated" : "created",
    artifactId,
    artifactType,
    title,
    path,
    revision,
    merged: /"merged"\s*:\s*true\b/.test(raw),
  };
}

/**
 * Parses an artifact tool call result into a normalized card payload.
 * Accepts canonical `orren_artifact` envelopes as well as legacy raw or
 * truncated Convex mutation responses persisted in earlier sessions.
 */
export function parseArtifactToolResult(
  raw: string | undefined,
  toolName?: string,
  args?: string | Record<string, unknown>
): OrrenArtifactCardPayload | null {
  if (!raw) return null;
  if (toolName && !ARTIFACT_CARD_TOOL_SET.has(toolName)) {
    return null;
  }

  const argsObj = parseArgsObject(args);

  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parseJsonArtifactResult(
        parsed as Record<string, unknown>,
        toolName,
        argsObj
      );
    }
    return null;
  } catch {
    return parseTruncatedArtifactResult(raw, toolName, argsObj);
  }
}
